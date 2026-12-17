#!/usr/bin/env node
/**
 * Minimal Chrome DevTools Protocol driver (no external dependencies).
 *
 * Usage:
 *   node tools/cdp.mjs shot <url> <out.png> [width] [height] [full]
 *   node tools/cdp.mjs inspect <url> [width] [height]
 *   node tools/cdp.mjs eval <url> "<expression>" [width] [height]
 */

import { spawn } from "node:child_process";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launch() {
  const userDataDir = path.join(tmpdir(), `see-lab-cdp-${process.pid}`);
  await mkdir(userDataDir, { recursive: true });
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
      "--no-sandbox",
      "--disable-gpu-sandbox",
      "--disable-crash-reporter",
      "--disable-breakpad",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );

  let stderr = "";
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${stderr}`)), 15000);
    chrome.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    chrome.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}):\n${stderr}`));
    });
  });

  const port = new URL(wsUrl).port;
  return { chrome, userDataDir, port };
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.errors = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      }
      if (message.method) {
        const handlers = this.handlers.get(message.method) || [];
        handlers.forEach((fn) => fn(message.params));
        if (message.method === "Runtime.exceptionThrown") {
          const details = message.params.exceptionDetails;
          this.errors.push(
            details.exception?.description ||
              details.text ||
              "Unknown exception"
          );
        }
        if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
          this.errors.push(message.params.entry.text);
        }
      }
    });
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 30000);
    });
  }
}

async function openPage(port, url) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!response.ok) throw new Error(`Cannot create target: ${response.status}`);
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");

  const loaded = new Promise((resolve) => cdp.on("Page.loadEventFired", resolve));
  await cdp.send("Page.navigate", { url });
  await Promise.race([loaded, sleep(12000)]);
  await sleep(1200);
  return cdp;
}

async function viewport(cdp, width, height) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 700,
    screenWidth: width,
    screenHeight: height,
  });
  await cdp.send("Page.reload", { ignoreCache: true });
  await sleep(500);
  // Let CSS animations / canvas rAF advance in headless without waiting in real time.
  await cdp
    .send("Emulation.setVirtualTimePolicy", {
      policy: "pauseIfNetworkFetchesPending",
      budget: 6000,
      maxVirtualTimeTaskStarvationCount: 10000,
    })
    .catch(() => {});
  await sleep(1200);
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function screenshot(cdp, out, width, height, full) {
  let clip;
  let captureHeight = height;
  if (full) {
    const metrics = await cdp.send("Page.getLayoutMetrics");
    const size = metrics.cssContentSize;
    captureHeight = Math.ceil(size.height);
    clip = { x: 0, y: 0, width, height: captureHeight, scale: 1 };
  }
  const result = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: Boolean(full),
    ...(clip ? { clip } : {}),
  });
  await mkdir(path.dirname(path.resolve(out)), { recursive: true });
  await writeFile(out, Buffer.from(result.data, "base64"));
  return { out, width, height: captureHeight, bytes: Buffer.from(result.data, "base64").length };
}

async function main() {
  const args = process.argv.slice(2);
  const [command, url] = args;
  if (!command || !url) {
    console.error("Usage: node tools/cdp.mjs <shot|inspect|eval> <url> [arg] [width] [height] [full]");
    process.exit(1);
  }

  let arg;
  let width;
  let height;
  let full;

  if (command === "shot") {
    arg = args[2];
    width = Number(args[3] || 1440);
    height = Number(args[4] || 1000);
    full = args[5] === "full";
  } else if (command === "eval") {
    arg = args[2];
    width = Number(args[3] || 390);
    height = Number(args[4] || 844);
  } else {
    width = Number(args[2] || 390);
    height = Number(args[3] || 844);
  }

  const { chrome, userDataDir, port } = await launch();
  let cdp;
  try {
    cdp = await openPage(port, url);
    await viewport(cdp, width, height);

    if (command === "eval") {
      const value = await evaluate(cdp, arg);
      console.log(JSON.stringify(value, null, 2));
    } else if (command === "shot") {
      const info = await screenshot(cdp, arg, width, height, full);
      console.log(JSON.stringify({ ...info, errors: cdp.errors }, null, 2));
    } else if (command === "inspect") {
      const report = await evaluate(
        cdp,
        `(() => {
          const rect = (selector) => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), display: s.display, overflowX: s.overflowX };
          };
          const overflowing = [];
          document.querySelectorAll("body *").forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width > 1 && (r.right > innerWidth + 1 || r.left < -1)) {
              overflowing.push({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 80), x: +r.x.toFixed(0), right: +r.right.toFixed(0), w: +r.width.toFixed(0) });
            }
          });
          return {
            title: document.title,
            viewport: { innerWidth, innerHeight, dpr: devicePixelRatio },
            document: { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, bodyScrollWidth: document.body.scrollWidth },
            header: rect(".site-header"),
            menuToggle: rect(".menu-toggle"),
            hero: rect(".hero-copy"),
            heroTitle: rect(".hero-title"),
            heroActions: rect(".hero-actions"),
            overflowing: overflowing.slice(0, 25),
          };
        })()`
      );
      console.log(JSON.stringify({ ...report, errors: cdp.errors }, null, 2));
    }
  } finally {
    try {
      if (cdp) cdp.ws.close();
    } catch {}
    chrome.kill("SIGKILL");
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
