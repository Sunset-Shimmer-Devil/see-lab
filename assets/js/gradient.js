/* ============================================================
   看见 SEE LAB — 梯度下降交互实验
   依赖 shared site.js（window.Site），无第三方库。
   ============================================================ */
(function () {
  "use strict";

  const Site = window.Site;
  if (!Site) return;

  const clamp = Site.clamp;
  const reducedMotion = Site.reducedMotion;

  /* ----------------------------------------------------------
     1. 数学地形
     ---------------------------------------------------------- */
  const X_MIN = -4;
  const X_MAX = 4;
  const Y_MIN = -3;
  const Y_MAX = 3;
  const A = 0.15;
  const B = 0.8;
  const K = 1.7;
  const C = 3;
  const CONTOUR_BANDS = 26;

  function loss(x, y) {
    return A * (x * x + y * y) + B * Math.sin(K * x) * Math.cos(K * y) + C;
  }

  function gradient(x, y) {
    return [
      2 * A * x + B * K * Math.cos(K * x) * Math.cos(K * y),
      2 * A * y - B * K * Math.sin(K * x) * Math.sin(K * y),
    ];
  }

  function gradNorm(x, y) {
    const g = gradient(x, y);
    return Math.hypot(g[0], g[1]);
  }

  function findGlobalMin() {
    let bx = 0;
    let by = 0;
    let bv = Infinity;
    const N = 160;
    const M = 120;
    for (let i = 0; i <= N; i += 1) {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / N;
      for (let j = 0; j <= M; j += 1) {
        const y = Y_MIN + ((Y_MAX - Y_MIN) * j) / M;
        const v = loss(x, y);
        if (v < bv) {
          bv = v;
          bx = x;
          by = y;
        }
      }
    }
    let x = bx;
    let y = by;
    for (let k = 0; k < 400; k += 1) {
      const g = gradient(x, y);
      x -= 0.02 * g[0];
      y -= 0.02 * g[1];
    }
    return { x: x, y: y, loss: loss(x, y) };
  }

  function sampleRange() {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i <= 40; i += 1) {
      const x = X_MIN + ((X_MAX - X_MIN) * i) / 40;
      for (let j = 0; j <= 30; j += 1) {
        const y = Y_MIN + ((Y_MAX - Y_MIN) * j) / 30;
        const v = loss(x, y);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    return { lo: lo, hi: hi };
  }

  const GLOBAL_MIN = findGlobalMin();
  const SAMPLE = sampleRange();
  const LOSS_LO = Math.min(GLOBAL_MIN.loss, SAMPLE.lo);
  const LOSS_HI = Math.max(SAMPLE.hi, LOSS_LO + 1);
  const LOSS_RANGE = LOSS_HI - LOSS_LO;
  const CONTOUR_STEP = LOSS_RANGE / CONTOUR_BANDS;

  /* ----------------------------------------------------------
     2. 常量与状态
     ---------------------------------------------------------- */
  const DEFAULT_START = { x: 3.2, y: 2.4 };
  const DEFAULT_LR = 0.18;
  const MIN_LR = 0.02;
  const MAX_LR = 0.85;
  const MAX_STEPS = 300;
  const STEP_INTERVAL = 0.09;
  const CONVERGE_GRAD = 0.012;
  const DIVERGE_LOSS = 1e4;
  const TAU = Math.PI * 2;

  const STATUS_META = {
    idle: { label: "待训练", cls: "" },
    descending: { label: "下降中", cls: "" },
    converged: { label: "已收敛", cls: "is-good" },
    oscillating: { label: "震荡中", cls: "is-warn" },
    diverged: { label: "发散了", cls: "is-bad" },
    capped: { label: "未收敛", cls: "is-warn" },
  };

  const state = {
    start: { x: DEFAULT_START.x, y: DEFAULT_START.y },
    path: [{ x: DEFAULT_START.x, y: DEFAULT_START.y }],
    step: 0,
    history: [loss(DEFAULT_START.x, DEFAULT_START.y)],
    lr: DEFAULT_LR,
    status: "idle",
    oscillating: false,
    view: null,
    size: null,
    hover: null,
  };

  let autoRunning = false;
  let acc = 0;
  let phase = 0;
  let terrainCache = null;
  let chartState = null;

  /* ----------------------------------------------------------
     3. DOM
     ---------------------------------------------------------- */
  const canvas = document.getElementById("terrainCanvas");
  const chartCanvas = document.getElementById("lossChart");
  const fallback = document.getElementById("canvasFallback");
  if (!canvas || !chartCanvas) return;

  const probe = document.createElement("canvas");
  const ctxOK = !!(probe.getContext && probe.getContext("2d"));

  const ui = {
    lr: document.getElementById("lr"),
    lrValue: document.getElementById("lrValue"),
    lrBand: document.getElementById("lrBand"),
    stepOut: document.getElementById("stepOut"),
    lossOut: document.getElementById("lossOut"),
    lrOut: document.getElementById("lrOut"),
    gradOut: document.getElementById("gradOut"),
    statusPill: document.getElementById("statusPill"),
    statusDetail: document.getElementById("statusDetail"),
    autoBtn: document.getElementById("autoBtn"),
    autoLabel: document.getElementById("autoLabel"),
    stepBtn: document.getElementById("stepBtn"),
    resetBtn: document.getElementById("resetBtn"),
  };

  function disableLab() {
    if (fallback) fallback.hidden = false;
    canvas.style.display = "none";
    const wrap = document.getElementById("lossChartWrap");
    if (wrap) wrap.style.display = "none";
    if (ui.lr) ui.lr.disabled = true;
    if (ui.stepBtn) ui.stepBtn.disabled = true;
    if (ui.autoBtn) ui.autoBtn.disabled = true;
    if (ui.resetBtn) ui.resetBtn.disabled = true;
    if (ui.lrBand) ui.lrBand.textContent = "当前环境不支持 Canvas 2D";
  }

  if (!ctxOK) {
    disableLab();
    return;
  }

  /* ----------------------------------------------------------
     4. 小工具
     ---------------------------------------------------------- */
  function monoFont(size) {
    return '500 ' + size + 'px "SFMono-Regular", "SF Mono", Menlo, Consolas, monospace';
  }

  function fmt(v, digits) {
    if (!Number.isFinite(v)) return "—";
    return v.toFixed(digits == null ? 2 : digits);
  }

  function fmtLoss(v) {
    if (!Number.isFinite(v)) return "—";
    if (v >= 1000) return v.toExponential(1);
    return v.toFixed(2);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  function makeView(w, h) {
    const s = Math.min(w / (X_MAX - X_MIN), h / (Y_MAX - Y_MIN));
    return {
      s: s,
      ox: (w - (X_MAX - X_MIN) * s) / 2,
      oy: (h - (Y_MAX - Y_MIN) * s) / 2,
      w: w,
      h: h,
    };
  }

  function toScreen(x, y, view) {
    return [view.ox + (x - X_MIN) * view.s, view.oy + (Y_MAX - y) * view.s];
  }

  function toMath(px, py, view) {
    return [X_MIN + (px - view.ox) / view.s, Y_MAX - (py - view.oy) / view.s];
  }

  function currentPoint() {
    return state.path[state.path.length - 1];
  }

  function currentLoss() {
    const cur = currentPoint();
    return loss(cur.x, cur.y);
  }

  function distanceToValley() {
    const cur = currentPoint();
    return Math.hypot(cur.x - GLOBAL_MIN.x, cur.y - GLOBAL_MIN.y);
  }

  function lrBandFor(lr) {
    if (lr < 0.1) {
      return { key: "small", text: "步子太小 — 下山变成慢动作，几十步的活拖到两三百步" };
    }
    if (lr < 0.62) {
      return { key: "good", text: "合适 — 速度与稳定兼顾，几十步内滑进谷底" };
    }
    return { key: "large", text: "步长偏大 — 容易在谷底两侧来回横跳，过大则发散" };
  }

  /* ----------------------------------------------------------
     5. 地形绘制（缓存）
     ---------------------------------------------------------- */
  const RAMP = [
    [0.0, [5, 10, 16]],
    [0.16, [8, 24, 33]],
    [0.34, [16, 30, 51]],
    [0.52, [38, 34, 78]],
    [0.7, [80, 48, 100]],
    [0.86, [132, 62, 104]],
    [1.0, [190, 92, 110]],
  ];

  function rampColor(u) {
    const t = clamp(u, 0, 1);
    for (let i = 1; i < RAMP.length; i += 1) {
      if (t <= RAMP[i][0] || i === RAMP.length - 1) {
        const a = RAMP[i - 1];
        const b = RAMP[i];
        const span = b[0] - a[0] || 1;
        const k = (t - a[0]) / span;
        return [
          a[1][0] + (b[1][0] - a[1][0]) * k,
          a[1][1] + (b[1][1] - a[1][1]) * k,
          a[1][2] + (b[1][2] - a[1][2]) * k,
        ];
      }
    }
    return [190, 92, 110];
  }

  const LIGHT = (function () {
    const x = -0.5;
    const y = 0.6;
    const z = 0.62;
    const len = Math.hypot(x, y, z);
    return [x / len, y / len, z / len];
  })();
  const AMBIENT = 0.92;

  function buildTerrain(w, h, dpr) {
    const key = w + "x" + h + "x" + dpr;
    if (terrainCache && terrainCache.key === key) return terrainCache;

    const view = makeView(w, h);
    const target = 520000;
    const cell = Math.max(1, Math.ceil(Math.sqrt((w * h) / target)));
    const gw = Math.max(2, Math.ceil(w / cell));
    const gh = Math.max(2, Math.ceil(h / cell));
    const vals = new Float32Array(gw * gh);
    const stepX = w / gw;
    const stepY = h / gh;
    const mathStepX = stepX / view.s;
    const mathStepY = stepY / view.s;

    for (let j = 0; j < gh; j += 1) {
      const py = (j + 0.5) * stepY;
      const y = Y_MAX - (py - view.oy) / view.s;
      const row = j * gw;
      for (let i = 0; i < gw; i += 1) {
        const px = (i + 0.5) * stepX;
        const x = X_MIN + (px - view.ox) / view.s;
        vals[row + i] = loss(x, y);
      }
    }

    const heat = document.createElement("canvas");
    heat.width = gw;
    heat.height = gh;
    const hctx = heat.getContext("2d");
    if (!hctx) {
      terrainCache = { key: key, layer: heat, view: view, w: w, h: h, dpr: dpr };
      return terrainCache;
    }
    const img = hctx.createImageData(gw, gh);
    const data = img.data;

    for (let j = 0; j < gh; j += 1) {
      const row = j * gw;
      for (let i = 0; i < gw; i += 1) {
        const idx = row + i;
        const v = vals[idx];
        const t = clamp((v - LOSS_LO) / LOSS_RANGE, 0, 1);
        const rgb = rampColor(Math.pow(t, 0.82));

        let gx = 0;
        let gy = 0;
        if (i === 0) gx = (vals[idx + 1] - vals[idx]) / mathStepX;
        else if (i === gw - 1) gx = (vals[idx] - vals[idx - 1]) / mathStepX;
        else gx = (vals[idx + 1] - vals[idx - 1]) / (2 * mathStepX);
        if (j === 0) gy = (vals[idx] - vals[idx + gw]) / mathStepY;
        else if (j === gh - 1) gy = (vals[idx - gw] - vals[idx]) / mathStepY;
        else gy = (vals[idx - gw] - vals[idx + gw]) / (2 * mathStepY);

        const nx = -gx;
        const ny = -gy;
        const inv = 1 / Math.hypot(nx, ny, 1);
        const ndl = (nx * LIGHT[0] + ny * LIGHT[1] + LIGHT[2]) * inv;
        const shade = clamp(AMBIENT + 0.62 * (ndl - LIGHT[2]), 0.62, 1.28);

        let r = rgb[0] * shade;
        let g = rgb[1] * shade;
        let b = rgb[2] * shade;

        const band = Math.floor((v - LOSS_LO) / CONTOUR_STEP);
        let contour = false;
        if (i > 0 && Math.floor((vals[idx - 1] - LOSS_LO) / CONTOUR_STEP) !== band) contour = true;
        if (!contour && j > 0 && Math.floor((vals[idx - gw] - LOSS_LO) / CONTOUR_STEP) !== band) contour = true;

        if (contour) {
          const major = band % 5 === 0;
          const mix = major ? 0.5 : 0.27;
          const cr = major ? 206 : 172;
          const cg = major ? 196 : 168;
          const cb = major ? 255 : 240;
          r = r * (1 - mix) + cr * mix;
          g = g * (1 - mix) + cg * mix;
          b = b * (1 - mix) + cb * mix;
        }

        const o = idx * 4;
        data[o] = r > 255 ? 255 : r;
        data[o + 1] = g > 255 ? 255 : g;
        data[o + 2] = b > 255 ? 255 : b;
        data[o + 3] = 255;
      }
    }
    hctx.putImageData(img, 0, 0);

    const layer = document.createElement("canvas");
    layer.width = Math.max(1, Math.round(w * dpr));
    layer.height = Math.max(1, Math.round(h * dpr));
    const lctx = layer.getContext("2d");
    if (lctx) {
      lctx.imageSmoothingEnabled = true;
      lctx.drawImage(heat, 0, 0, layer.width, layer.height);
      const vg = lctx.createRadialGradient(
        layer.width * 0.5,
        layer.height * 0.46,
        Math.min(layer.width, layer.height) * 0.1,
        layer.width * 0.5,
        layer.height * 0.5,
        Math.max(layer.width, layer.height) * 0.72
      );
      vg.addColorStop(0, "rgba(5,7,12,0)");
      vg.addColorStop(0.7, "rgba(5,7,12,0.1)");
      vg.addColorStop(1, "rgba(5,7,12,0.58)");
      lctx.fillStyle = vg;
      lctx.fillRect(0, 0, layer.width, layer.height);
    }

    terrainCache = { key: key, layer: layer, view: view, w: w, h: h, dpr: dpr };
    return terrainCache;
  }

  /* ----------------------------------------------------------
     6. 画面叠层
     ---------------------------------------------------------- */
  function drawAxes(ctx, view) {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(148,163,184,0.07)";
    const x0 = view.ox + (0 - X_MIN) * view.s;
    const y0 = view.oy + (Y_MAX - 0) * view.s;
    ctx.beginPath();
    ctx.moveTo(x0, view.oy);
    ctx.lineTo(x0, view.oy + (Y_MAX - Y_MIN) * view.s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(view.ox, y0);
    ctx.lineTo(view.ox + (X_MAX - X_MIN) * view.s, y0);
    ctx.stroke();
    ctx.restore();
  }

  function drawValley(ctx, view) {
    const p = toScreen(GLOBAL_MIN.x, GLOBAL_MIN.y, view);
    ctx.save();
    ctx.strokeStyle = "rgba(52,211,153,0.7)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p[0] - 6, p[1]);
    ctx.lineTo(p[0] + 6, p[1]);
    ctx.moveTo(p[0], p[1] - 6);
    ctx.lineTo(p[0], p[1] + 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p[0], p[1], 3.4, 0, TAU);
    ctx.fillStyle = "rgba(52,211,153,0.22)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p[0], p[1], 1.6, 0, TAU);
    ctx.fillStyle = "rgba(52,211,153,0.95)";
    ctx.fill();
    ctx.fillStyle = "rgba(52,211,153,0.82)";
    ctx.font = monoFont(9);
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("谷底 " + fmtLoss(GLOBAL_MIN.loss), p[0] + 8, p[1] - 5);
    ctx.restore();
  }

  function drawStart(ctx, view) {
    const p = toScreen(state.start.x, state.start.y, view);
    const origin = state.step === 0;
    ctx.save();
    ctx.strokeStyle = "rgba(251,191,36,0.9)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(p[0], p[1], origin ? 6 : 5, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p[0], p[1], 1.6, 0, TAU);
    ctx.fillStyle = "rgba(251,191,36,0.95)";
    ctx.fill();
    if (origin) {
      const flipX = p[0] > view.w - 64;
      const belowY = p[1] < 28;
      ctx.fillStyle = "rgba(251,191,36,0.92)";
      ctx.font = monoFont(9);
      ctx.textAlign = flipX ? "right" : "left";
      ctx.textBaseline = "middle";
      ctx.fillText("起点", p[0] + (flipX ? -10 : 10), p[1] + (belowY ? 16 : -12));
    }
    ctx.restore();
  }

  function drawPath(ctx, view) {
    const path = state.path;
    if (path.length < 2) return;
    const pts = [];
    for (let i = 0; i < path.length; i += 1) pts.push(toScreen(path[i].x, path[i].y, view));

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    if (!reducedMotion) {
      ctx.shadowColor = "rgba(167,139,250,0.8)";
      ctx.shadowBlur = 14;
    }
    ctx.strokeStyle = "rgba(167,139,250,0.3)";
    ctx.lineWidth = 5.5;
    ctx.stroke();

    if (!reducedMotion) ctx.shadowBlur = 7;
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 2;
    ctx.stroke();

    const count = path.length;
    const gap = count > 90 ? 4 : count > 40 ? 2 : 1;
    for (let i = 0; i < count - 1; i += gap) {
      const alpha = 0.12 + 0.38 * (i / Math.max(1, count - 1));
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], 1.6, 0, TAU);
      ctx.fillStyle = "rgba(196,181,253," + alpha.toFixed(3) + ")";
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCurrent(ctx, view) {
    if (state.step === 0) return;
    const cur = currentPoint();
    const p = toScreen(cur.x, cur.y, view);
    const pulse = autoRunning && !reducedMotion ? 1 + 0.28 * Math.sin(phase * 5) : 1;
    ctx.save();
    if (!reducedMotion) {
      ctx.shadowColor = "rgba(196,181,253,0.9)";
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(p[0], p[1], 3.8, 0, TAU);
    ctx.fillStyle = "#f5f3ff";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 8.5 * pulse, 0, TAU);
    ctx.strokeStyle = "rgba(196,181,253,0.38)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function drawArrow(ctx, view) {
    const cur = currentPoint();
    const p = toScreen(cur.x, cur.y, view);
    const g = gradient(cur.x, cur.y);
    const n = Math.hypot(g[0], g[1]);

    ctx.save();
    if (n < 0.02) {
      ctx.fillStyle = "rgba(94,234,212,0.85)";
      ctx.font = monoFont(9);
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("∇L ≈ 0", p[0], p[1] - 12);
      ctx.restore();
      return;
    }

    const ux = -g[0] / n;
    const uy = -g[1] / n;
    const dx = ux;
    const dy = -uy;
    const len = 24 + Math.min(22, n * 11);
    const tipX = p[0] + dx * len;
    const tipY = p[1] + dy * len;
    const angle = Math.atan2(dy, dx);
    const head = 7;

    ctx.strokeStyle = "rgba(94,234,212,0.95)";
    ctx.fillStyle = "rgba(94,234,212,0.95)";
    ctx.lineWidth = 1.8;
    if (!reducedMotion) {
      ctx.shadowColor = "rgba(94,234,212,0.7)";
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.42) * head, tipY - Math.sin(angle - 0.42) * head);
    ctx.lineTo(tipX - Math.cos(angle + 0.42) * head, tipY - Math.sin(angle + 0.42) * head);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = monoFont(9);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(94,234,212,0.85)";
    ctx.fillText("−∇L", tipX + dx * 7, tipY + dy * 7 + 3);
    ctx.restore();
  }

  function drawHover(ctx, view) {
    if (!state.hover) return;
    const hx = state.hover.x;
    const hy = state.hover.y;
    if (hx < X_MIN || hx > X_MAX || hy < Y_MIN || hy > Y_MAX) return;
    const p = toScreen(hx, hy, view);

    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(148,163,184,0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p[0] - 7, p[1]);
    ctx.lineTo(p[0] + 7, p[1]);
    ctx.moveTo(p[0], p[1] - 7);
    ctx.lineTo(p[0], p[1] + 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(p[0], p[1], 2.6, 0, TAU);
    ctx.strokeStyle = "rgba(243,247,252,0.6)";
    ctx.stroke();

    const text = "x " + fmt(hx) + " · y " + fmt(hy) + " · L " + fmtLoss(loss(hx, hy));
    ctx.font = monoFont(9.5);
    const tw = ctx.measureText(text).width;
    const pad = 7;
    let bx = p[0] + 12;
    let by = p[1] - 30;
    if (bx + tw + pad * 2 > view.w - 4) bx = p[0] - tw - pad * 2 - 12;
    if (by < 4) by = p[1] + 12;
    ctx.fillStyle = "rgba(6,8,13,0.88)";
    ctx.strokeStyle = "rgba(148,163,184,0.28)";
    ctx.lineWidth = 1;
    roundRect(ctx, bx, by, tw + pad * 2, 20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(243,247,252,0.92)";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + pad, by + 10.5);
    ctx.restore();
  }

  function draw() {
    if (!state.size || !state.size.ctx) return;
    const size = state.size;
    const w = size.width;
    const h = size.height;
    const dpr = size.dpr;
    if (!terrainCache || terrainCache.w !== w || terrainCache.h !== h || terrainCache.dpr !== dpr) {
      const built = buildTerrain(w, h, dpr);
      state.view = built.view;
    }
    const view = state.view;
    const ctx = size.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(terrainCache.layer, 0, 0, w, h);
    drawAxes(ctx, view);
    drawValley(ctx, view);
    drawStart(ctx, view);
    drawPath(ctx, view);
    drawCurrent(ctx, view);
    drawArrow(ctx, view);
    drawHover(ctx, view);
  }

  /* ----------------------------------------------------------
     7. 损失曲线
     ---------------------------------------------------------- */
  function drawChart() {
    if (!chartState) return;
    const ctx = chartState.ctx;
    const w = chartState.width;
    const h = chartState.height;
    ctx.clearRect(0, 0, w, h);

    const padL = 34;
    const padR = 12;
    const padT = 26;
    const padB = 17;
    const iw = w - padL - padR;
    const ih = h - padT - padB;
    if (iw < 20 || ih < 20) return;

    const hist = state.history;
    let loV = LOSS_LO;
    let hiV = LOSS_LO + 1;
    for (let i = 0; i < hist.length; i += 1) {
      const v = hist[i];
      if (!Number.isFinite(v)) continue;
      if (v < loV) loV = v;
      if (v > hiV) hiV = v;
    }
    let yLo = Math.log10(Math.max(loV, 1e-4));
    let yHi = Math.log10(Math.max(hiV, 1e-4));
    if (yHi - yLo < 0.22) {
      const mid = (yHi + yLo) / 2;
      yLo = mid - 0.11;
      yHi = mid + 0.11;
    }
    const yPad = (yHi - yLo) * 0.08;
    yLo -= yPad;
    yHi += yPad;

    const xMax = Math.max(60, Math.min(MAX_STEPS, Math.ceil((state.step + 1) / 50) * 50));
    const X = function (i) {
      return padL + (i / xMax) * iw;
    };
    const Y = function (v) {
      const t = (Math.log10(Math.max(v, 1e-4)) - yLo) / (yHi - yLo);
      return padT + (1 - clamp(t, 0, 1)) * ih;
    };

    ctx.save();
    ctx.strokeStyle = "rgba(148,163,184,0.12)";
    ctx.lineWidth = 1;
    ctx.font = monoFont(7.5);
    ctx.fillStyle = "rgba(148,163,184,0.55)";
    ctx.textBaseline = "middle";
    for (let r = 0; r <= 3; r += 1) {
      const gy = padT + (ih * r) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + iw, gy);
      ctx.stroke();
      if (r > 0) {
        const val = Math.pow(10, yHi - ((yHi - yLo) * r) / 3);
        ctx.textAlign = "right";
        ctx.fillText(fmt(val, val >= 10 ? 1 : 2), padL - 5, gy);
      }
    }
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("0", padL, padT + ih + 4);
    ctx.textAlign = "center";
    ctx.fillText(String(Math.round(xMax / 2)), padL + iw / 2, padT + ih + 4);
    ctx.textAlign = "right";
    ctx.fillText(xMax + " 步", padL + iw, padT + ih + 4);
    ctx.restore();

    const gyMin = Y(GLOBAL_MIN.loss);
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(52,211,153,0.4)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, gyMin);
    ctx.lineTo(padL + iw, gyMin);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(52,211,153,0.72)";
    ctx.font = monoFont(7.5);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("谷底 " + fmtLoss(GLOBAL_MIN.loss), padL + iw, gyMin - 2);
    ctx.restore();

    const fill = ctx.createLinearGradient(0, padT, 0, padT + ih);
    fill.addColorStop(0, "rgba(167,139,250,0.26)");
    fill.addColorStop(1, "rgba(167,139,250,0.02)");
    ctx.beginPath();
    ctx.moveTo(X(0), Y(hist[0]));
    for (let i = 1; i < hist.length; i += 1) ctx.lineTo(X(i), Y(hist[i]));
    ctx.lineTo(X(hist.length - 1), padT + ih);
    ctx.lineTo(X(0), padT + ih);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(X(0), Y(hist[0]));
    for (let i = 1; i < hist.length; i += 1) ctx.lineTo(X(i), Y(hist[i]));
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    if (!reducedMotion) {
      ctx.shadowColor = "rgba(167,139,250,0.55)";
      ctx.shadowBlur = 6;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    const lastX = X(hist.length - 1);
    const lastY = Y(hist[hist.length - 1]);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 2.6, 0, TAU);
    ctx.fillStyle = "#f5f3ff";
    ctx.fill();
  }

  /* ----------------------------------------------------------
     8. 训练逻辑
     ---------------------------------------------------------- */
  function isOscillating() {
    const hist = state.history;
    if (hist.length < 15) return false;
    const recent = hist.slice(-15);
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < recent.length; i += 1) {
      if (recent[i] < mn) mn = recent[i];
      if (recent[i] > mx) mx = recent[i];
    }
    if (mx - mn < 0.002) return false;
    let flips = 0;
    let prev = 0;
    for (let i = 1; i < recent.length; i += 1) {
      const d = recent[i] - recent[i - 1];
      if (i > 1 && prev * d < 0) flips += 1;
      prev = d;
    }
    return flips >= 6;
  }

  function deriveStatus(x, y) {
    const v = loss(x, y);
    if (!Number.isFinite(v) || Math.abs(x) > 15 || Math.abs(y) > 15 || v > DIVERGE_LOSS) {
      return "diverged";
    }
    if (gradNorm(x, y) < CONVERGE_GRAD) return "converged";
    if (state.step >= MAX_STEPS) return "capped";
    if (state.oscillating) return "oscillating";
    if (isOscillating()) {
      state.oscillating = true;
      return "oscillating";
    }
    return "descending";
  }

  function stepOnce() {
    if (state.step >= MAX_STEPS) return;
    const cur = currentPoint();
    const g = gradient(cur.x, cur.y);
    const nx = cur.x - state.lr * g[0];
    const ny = cur.y - state.lr * g[1];
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      state.status = "diverged";
      updateAll();
      stopAuto();
      return;
    }
    state.path.push({ x: nx, y: ny });
    state.step += 1;
    state.history.push(loss(nx, ny));
    state.status = deriveStatus(nx, ny);
    updateAll();
    if (state.status === "converged" || state.status === "diverged" || state.status === "capped") {
      stopAuto();
    }
  }

  function resetPath() {
    state.path = [{ x: state.start.x, y: state.start.y }];
    state.step = 0;
    state.history = [loss(state.start.x, state.start.y)];
    state.status = "idle";
    state.oscillating = false;
    updateAll();
  }

  function setStart(x, y) {
    state.start = {
      x: clamp(x, X_MIN + 0.02, X_MAX - 0.02),
      y: clamp(y, Y_MIN + 0.02, Y_MAX - 0.02),
    };
    state.hover = null;
    stopAuto();
    resetPath();
  }

  function startAuto() {
    if (autoRunning) return;
    if (state.status === "converged" || state.status === "capped" || state.status === "diverged") {
      resetPath();
    }
    autoRunning = true;
    acc = 0;
    updateAutoButton();
    loop.start();
  }

  function stopAuto() {
    if (!autoRunning) return;
    autoRunning = false;
    loop.stop();
    updateAutoButton();
    draw();
  }

  /* ----------------------------------------------------------
     9. UI 同步
     ---------------------------------------------------------- */
  function statusDetailText() {
    const cur = currentPoint();
    const d = distanceToValley();
    if (state.status === "descending") {
      return "第 " + state.step + " 步 · 沿负梯度下滑，损失 " + fmtLoss(currentLoss());
    }
    if (state.status === "converged") {
      if (d < 0.35) return "抵达全局谷底 · 距谷底 " + d.toFixed(2);
      return "停在局部谷底 · 距全局谷底 " + d.toFixed(2) + "，换个起点试试";
    }
    if (state.status === "oscillating") {
      return "步长太大，点在谷底两侧来回横跳，暂时无法收敛";
    }
    if (state.status === "diverged") {
      return "数值失控，训练已自动停止";
    }
    if (state.status === "capped") {
      return MAX_STEPS + " 步内没有收敛，试试更小的学习率或换个起点";
    }
    return "点击画布选一个起点，或按方向键微调";
  }

  function updateReadouts() {
    if (!ui.stepOut) return;
    const cur = currentPoint();
    const l = loss(cur.x, cur.y);
    const g = gradNorm(cur.x, cur.y);
    ui.stepOut.innerHTML = state.step + "<small>/" + MAX_STEPS + "</small>";
    ui.lossOut.textContent = fmtLoss(l);
    ui.lrOut.textContent = state.lr.toFixed(2);
    ui.gradOut.textContent = Number.isFinite(g) ? g.toFixed(2) : "—";
  }

  function updateStatus() {
    const meta = STATUS_META[state.status] || STATUS_META.idle;
    if (ui.statusPill) {
      if (ui.statusPill.textContent !== meta.label) ui.statusPill.textContent = meta.label;
      ui.statusPill.classList.remove("is-good", "is-warn", "is-bad");
      if (meta.cls) ui.statusPill.classList.add(meta.cls);
    }
    if (ui.statusDetail) ui.statusDetail.textContent = statusDetailText();
  }

  function updateAria() {
    const cur = currentPoint();
    const meta = STATUS_META[state.status] || STATUS_META.idle;
    canvas.setAttribute(
      "aria-label",
      "梯度下降损失地形。起点 x=" + fmt(state.start.x) + "，y=" + fmt(state.start.y) +
        "；已训练 " + state.step + " 步，当前损失 " + fmtLoss(loss(cur.x, cur.y)) +
        "，状态：" + meta.label + "。点击画布设置起点；方向键微调，回车单步。"
    );
    if (chartCanvas) {
      chartCanvas.setAttribute(
        "aria-label",
        "损失随迭代步数变化的曲线，纵轴为对数刻度。当前第 " + state.step +
          " 步，损失 " + fmtLoss(loss(cur.x, cur.y)) + "。"
      );
    }
  }

  function updateLrUI() {
    if (!ui.lr || !ui.lrValue || !ui.lrBand) return;
    ui.lrValue.textContent = state.lr.toFixed(2);
    const pct = ((state.lr - MIN_LR) / (MAX_LR - MIN_LR)) * 100;
    ui.lr.style.setProperty("--fill", pct.toFixed(2) + "%");
    const band = lrBandFor(state.lr);
    ui.lrBand.textContent = band.text;
    ui.lrBand.classList.toggle("is-good", band.key === "good");
    ui.lrBand.classList.toggle("is-warn", band.key !== "good");
    if (ui.lrOut) ui.lrOut.textContent = state.lr.toFixed(2);
  }

  function updateAutoButton() {
    if (!ui.autoBtn) return;
    ui.autoBtn.classList.toggle("is-running", autoRunning);
    ui.autoBtn.setAttribute("aria-pressed", String(autoRunning));
    if (ui.autoLabel) ui.autoLabel.textContent = autoRunning ? "暂停训练" : "自动训练";
  }

  function updateAll() {
    updateReadouts();
    updateStatus();
    updateAria();
    drawChart();
    draw();
  }

  /* ----------------------------------------------------------
     10. 动画循环
     ---------------------------------------------------------- */
  const loop = Site.createLoop(function (dt) {
    phase += dt;
    if (autoRunning) {
      acc += dt;
      let guard = 0;
      while (autoRunning && acc >= STEP_INTERVAL && guard < 6) {
        acc -= STEP_INTERVAL;
        guard += 1;
        stepOnce();
      }
    }
    draw();
  });

  /* ----------------------------------------------------------
     11. 尺寸同步
     ---------------------------------------------------------- */
  Site.autoCanvas(canvas, function (size) {
    state.size = size;
    const cache = buildTerrain(size.width, size.height, size.dpr);
    state.view = cache.view;
    draw();
  });

  Site.autoCanvas(chartCanvas, function (size) {
    chartState = size;
    drawChart();
  });

  /* ----------------------------------------------------------
     12. 交互
     ---------------------------------------------------------- */
  if (ui.lr) {
    ui.lr.addEventListener("input", function () {
      state.lr = clamp(parseFloat(ui.lr.value) || DEFAULT_LR, MIN_LR, MAX_LR);
      state.oscillating = false;
      updateLrUI();
      draw();
    });
  }

  if (ui.stepBtn) {
    ui.stepBtn.addEventListener("click", function () {
      stopAuto();
      if (state.status === "converged" || state.status === "capped" || state.status === "diverged") {
        resetPath();
      }
      stepOnce();
    });
  }

  if (ui.autoBtn) {
    ui.autoBtn.addEventListener("click", function () {
      if (autoRunning) {
        stopAuto();
      } else {
        startAuto();
      }
    });
  }

  if (ui.resetBtn) {
    ui.resetBtn.addEventListener("click", function () {
      stopAuto();
      state.start = { x: DEFAULT_START.x, y: DEFAULT_START.y };
      resetPath();
    });
  }

  canvas.addEventListener("click", function (event) {
    if (!state.view) return;
    const rect = canvas.getBoundingClientRect();
    const math = toMath(event.clientX - rect.left, event.clientY - rect.top, state.view);
    if (
      math[0] < X_MIN - 0.2 ||
      math[0] > X_MAX + 0.2 ||
      math[1] < Y_MIN - 0.2 ||
      math[1] > Y_MAX + 0.2
    ) {
      return;
    }
    setStart(math[0], math[1]);
  });

  canvas.addEventListener("pointermove", function (event) {
    if (event.pointerType === "touch" || !state.view) return;
    const rect = canvas.getBoundingClientRect();
    const math = toMath(event.clientX - rect.left, event.clientY - rect.top, state.view);
    if (math[0] < X_MIN || math[0] > X_MAX || math[1] < Y_MIN || math[1] > Y_MAX) {
      if (state.hover) {
        state.hover = null;
        draw();
      }
      return;
    }
    state.hover = { x: math[0], y: math[1] };
    draw();
  });

  canvas.addEventListener("pointerleave", function () {
    if (!state.hover) return;
    state.hover = null;
    draw();
  });

  canvas.addEventListener("keydown", function (event) {
    const nudge = 0.2;
    let dx = 0;
    let dy = 0;
    if (event.key === "ArrowLeft") dx = -nudge;
    else if (event.key === "ArrowRight") dx = nudge;
    else if (event.key === "ArrowUp") dy = nudge;
    else if (event.key === "ArrowDown") dy = -nudge;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      stopAuto();
      if (state.status === "converged" || state.status === "capped" || state.status === "diverged") {
        resetPath();
      }
      stepOnce();
      return;
    } else {
      return;
    }
    event.preventDefault();
    setStart(state.start.x + dx, state.start.y + dy);
  });

  /* ----------------------------------------------------------
     13. 初始化
     ---------------------------------------------------------- */
  if (ui.lr) {
    ui.lr.value = String(DEFAULT_LR);
  }
  updateLrUI();
  updateAutoButton();
  updateReadouts();
  updateStatus();
  updateAria();
})();
