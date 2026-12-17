/* ============================================================
   看见 SEE LAB — shared site runtime
   No dependencies. Exposes window.Site.
   ============================================================ */
(function () {
  "use strict";

  const body = document.body;
  const root = body.dataset.root || "";
  const page = body.dataset.page || "home";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const pages = [
    { key: "home", label: "首页", path: "index.html" },
    { key: "fourier", label: "傅里叶变换", path: "topics/fourier.html" },
    { key: "relativity", label: "时间膨胀", path: "topics/relativity.html" },
    { key: "gradient", label: "梯度下降", path: "topics/gradient.html" },
  ];

  const href = (p) => root + p;

  function brandMarkup() {
    return `
      <span class="brand-mark" aria-hidden="true"></span>
      <span class="brand-text">
        <span class="brand-name">看见</span>
        <span class="brand-sub">SEE LAB</span>
      </span>`;
  }

  function buildHeader() {
    const host = document.querySelector("[data-site-header]");
    if (!host) return null;

    const links = pages
      .map(
        (p) => `<a class="nav-link${p.key === page ? " is-active" : ""}" href="${href(
          p.path
        )}"${p.key === page ? ' aria-current="page"' : ""}>${p.label}</a>`
      )
      .join("");

    host.outerHTML = `
      <a class="skip-link" href="#main">跳到主要内容</a>
      <header class="site-header" data-header>
        <div class="shell header-inner">
          <a class="brand" href="${href("index.html")}" aria-label="看见 SEE LAB 首页">${brandMarkup()}</a>
          <nav class="site-nav" id="site-nav" aria-label="主导航">${links}</nav>
          <div class="header-actions">
            <a class="header-cta" href="${href("index.html#topics")}">
              进入实验室
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>
            </a>
            <button class="menu-toggle" type="button" aria-label="打开导航菜单" aria-expanded="false" aria-controls="site-nav">
              <span></span><span></span><span></span>
            </button>
          </div>
        </div>
        <div class="scroll-progress" aria-hidden="true"></div>
      </header>`;

    return host;
  }

  function buildFooter() {
    const host = document.querySelector("[data-site-footer]");
    if (!host) return;

    const topicLinks = pages
      .filter((p) => p.key !== "home")
      .map((p) => `<a href="${href(p.path)}">${p.label}</a>`)
      .join("");

    host.outerHTML = `
      <footer class="site-footer">
        <div class="shell">
          <div class="footer-top">
            <div class="footer-brand">
              <a class="brand" href="${href("index.html")}" aria-label="看见 SEE LAB 首页">${brandMarkup()}</a>
              <p>一间把抽象知识做成可动手实验的线上实验室。用 Canvas 与直觉，替代死记硬背。</p>
            </div>
            <div class="footer-cols">
              <div class="footer-col">
                <h4>实验</h4>
                ${topicLinks}
              </div>
              <div class="footer-col">
                <h4>站点</h4>
                <a href="${href("index.html")}">首页</a>
                <a href="${href("index.html#why")}">设计理念</a>
                <a href="${href("index.html#topics")}">全部主题</a>
              </div>
              <div class="footer-col">
                <h4>技术</h4>
                <a href="https://developer.mozilla.org/zh-CN/docs/Web/API/Canvas_API" target="_blank" rel="noopener noreferrer">Canvas API</a>
                <a href="${href("index.html#why")}">无插件 · 无追踪</a>
              </div>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© <span data-year>2026</span> 看见 SEE LAB · 交互知识实验室</span>
            <span>MADE FOR CURIOSITY — 用好奇心驱动</span>
          </div>
        </div>
      </footer>`;

    document.querySelectorAll("[data-year]").forEach((el) => {
      el.textContent = String(new Date().getFullYear());
    });
  }

  function setupMenu() {
    const toggle = document.querySelector(".menu-toggle");
    const nav = document.querySelector(".site-nav");
    if (!toggle || !nav) return;

    const setOpen = (open) => {
      body.classList.toggle("menu-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "关闭导航菜单" : "打开导航菜单");
      if (open) {
        const first = nav.querySelector("a");
        if (first) first.focus({ preventScroll: true });
      }
    };

    toggle.addEventListener("click", () => setOpen(!body.classList.contains("menu-open")));
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && body.classList.contains("menu-open")) {
        setOpen(false);
        toggle.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 900) setOpen(false);
    });
  }

  function setupScroll() {
    const header = document.querySelector("[data-header]");
    const progress = document.querySelector(".scroll-progress");

    const onScroll = () => {
      const y = window.scrollY || window.pageYOffset;
      if (header) header.classList.toggle("is-scrolled", y > 12);
      if (progress) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const value = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
        progress.style.setProperty("--progress", value.toFixed(4));
      }
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
  }

  function setupReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length) return;

    if (reducedMotion || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );

    items.forEach((el) => observer.observe(el));
  }

  function setupToc() {
    const links = Array.from(document.querySelectorAll(".toc a[href^='#']"));
    if (!links.length || !("IntersectionObserver" in window)) return;

    const sections = links
      .map((link) => document.getElementById(link.getAttribute("href").slice(1)))
      .filter(Boolean);

    if (!sections.length) return;

    const map = new Map();
    links.forEach((link) => map.set(link.getAttribute("href").slice(1), link));

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        links.forEach((link) => link.classList.remove("is-active"));
        const active = map.get(visible.target.id);
        if (active) active.classList.add("is-active");
      },
      { rootMargin: "-18% 0px -62% 0px", threshold: [0, 0.2, 0.5] }
    );

    sections.forEach((section) => observer.observe(section));
  }

  /* ----------------------------------------------------------
     Canvas helpers
     ---------------------------------------------------------- */

  function fitCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: cssW, height: cssH, dpr };
  }

  /**
   * Keep a canvas backing store in sync with its CSS box.
   * onResize receives ({ctx,width,height,dpr}); it is called initially and on resize.
   */
  function autoCanvas(canvas, onResize) {
    let raf = 0;
    let lastW = 0;
    let lastH = 0;

    const run = () => {
      raf = 0;
      const state = fitCanvas(canvas);
      if (state.width === lastW && state.height === lastH) return;
      lastW = state.width;
      lastH = state.height;
      if (typeof onResize === "function") onResize(state);
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };

    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(schedule);
      ro.observe(canvas);
    }
    window.addEventListener("resize", schedule, { passive: true });
    schedule();

    return { refresh: schedule };
  }

  function createLoop(callback) {
    let raf = 0;
    let last = 0;

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      callback(dt, now / 1000);
    };

    return {
      start() {
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      },
      stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      },
      get running() {
        return Boolean(raf);
      },
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function format(value, digits) {
    return new Intl.NumberFormat("zh-CN", {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits == null ? 2 : digits,
    }).format(value);
  }

  function onVisible(element, callback, options) {
    if (!("IntersectionObserver" in window)) {
      callback(true);
      return null;
    }
    const observer = new IntersectionObserver(
      (entries) => callback(entries[0].isIntersecting, entries[0]),
      options || { threshold: 0.12 }
    );
    observer.observe(element);
    return observer;
  }

  function setupButtons() {
    document.querySelectorAll("[data-scroll-to]").forEach((button) => {
      button.addEventListener("click", () => {
        const target = document.querySelector(button.dataset.scrollTo);
        if (target) target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
      });
    });
  }

  buildHeader();
  buildFooter();
  setupMenu();
  setupScroll();
  setupReveal();
  setupToc();
  setupButtons();

  window.Site = {
    root,
    page,
    reducedMotion,
    href,
    pages,
    fitCanvas,
    autoCanvas,
    createLoop,
    clamp,
    lerp,
    format,
    onVisible,
  };
})();
