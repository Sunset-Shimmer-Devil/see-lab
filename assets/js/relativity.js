/* ============================================================
   看见 SEE LAB — 相对论光钟实验
   ============================================================ */
(function () {
  "use strict";

  const Site = window.Site;
  const canvas = document.getElementById("relativity-canvas");
  if (!canvas) return;

  const BETA_MAX = 0.995;
  const TICK = 2; // 一个完整往返对应的固有秒数
  const COLORS = {
    rest: [94, 234, 212],
    moving: [251, 191, 36],
    rose: [251, 113, 133],
    text: [199, 210, 223],
    faint: [101, 117, 140],
  };

  const betaInput = document.getElementById("beta");
  const betaValue = document.getElementById("beta-value");
  const gammaReadout = document.getElementById("gamma-readout");
  const rateReadout = document.getElementById("rate-readout");
  const groundReadout = document.getElementById("ground-readout");
  const properReadout = document.getElementById("proper-readout");
  const statusPill = document.getElementById("time-status");
  const toggleButton = document.getElementById("toggle-play");
  const resetButton = document.getElementById("reset-clock");
  const presetButtons = Array.from(document.querySelectorAll("[data-beta]"));
  const gammaCanvas = document.getElementById("gamma-chart");

  let state = null;
  let chartState = null;
  let beta = 0.8;
  let gamma = 1 / Math.sqrt(1 - beta * beta);
  let playing = !Site.reducedMotion;
  let visible = true;
  let elapsed = 0;
  let trail = [];
  let lastWrap = 0;
  let lastReadoutKey = "";

  const clamp = Site.clamp;

  function rgba(rgb, alpha) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function setBeta(value, resetTime) {
    beta = clamp(Number(value) || 0, 0, BETA_MAX);
    gamma = 1 / Math.sqrt(1 - beta * beta);

    betaInput.value = String(beta);
    betaInput.style.setProperty("--fill", `${(beta / BETA_MAX) * 100}%`);
    betaValue.textContent = beta.toFixed(3);
    gammaReadout.textContent = gamma.toFixed(gamma < 10 ? 3 : 2);

    const rate = 100 / gamma;
    rateReadout.innerHTML = `${rate.toFixed(1)}<small>%</small>`;

    presetButtons.forEach((button) => {
      const active = Math.abs(Number(button.dataset.beta) - beta) < 0.0005;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (resetTime) {
      elapsed = 0;
      trail = [];
      lastWrap = 0;
    }

    updateReadouts(true);
    updateStatus();
    updateCanvasLabel();
    draw();
    drawGammaChart();

    if (state) {
      seedTrailIfNeeded();
    }
  }

  function updateReadouts(force) {
    const key = `${elapsed.toFixed(1)}-${gamma.toFixed(3)}`;
    if (!force && key === lastReadoutKey) return;
    lastReadoutKey = key;
    groundReadout.innerHTML = `${elapsed.toFixed(1)}<small>s</small>`;
    properReadout.innerHTML = `${(elapsed / gamma).toFixed(1)}<small>s</small>`;
  }

  function updateStatus() {
    const rate = 100 / gamma;
    if (beta === 0) {
      statusPill.textContent = "时间流速 100% · 两座钟完全同步";
      statusPill.className = "status-pill is-good";
    } else {
      statusPill.textContent = `时间流速 ${rate.toFixed(1)}% · 动钟慢了 ${(100 - rate).toFixed(1)}%`;
      statusPill.className = "status-pill";
    }
  }

  function updateCanvasLabel() {
    canvas.setAttribute(
      "aria-label",
      `两座光钟的实时动画。左侧为静止光钟，右侧为以光速 ${(beta * 100).toFixed(
        1
      )}% 运动的光钟。洛伦兹因子 γ 为 ${gamma.toFixed(
        2
      )}，运动光钟的时间流速为静止参考系的 ${(100 / gamma).toFixed(1)}%。`
    );
  }

  function updatePlayButton() {
    toggleButton.innerHTML = playing
      ? `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg><span>暂停</span>`
      : `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>播放</span>`;
    toggleButton.setAttribute("aria-pressed", String(playing));
  }

  /* ----------------------------------------------------------
     Geometry
     ---------------------------------------------------------- */

  function getLayout(width, height) {
    const pad = Math.max(12, Math.min(22, width * 0.03));
    const headerH = 46;
    const stacked = width < 640;
    let left;
    let right;

    if (stacked) {
      const gap = 12;
      const available = height - headerH - pad * 2 - gap;
      left = { x: pad, y: headerH, w: width - pad * 2, h: available * 0.44 };
      right = { x: pad, y: headerH + left.h + gap, w: width - pad * 2, h: available * 0.56 };
    } else {
      const gap = Math.max(12, width * 0.022);
      const leftW = (width - pad * 2 - gap) * 0.42;
      left = { x: pad, y: headerH, w: leftW, h: height - headerH - pad };
      right = { x: pad + leftW + gap, y: headerH, w: width - pad * 2 - leftW - gap, h: height - headerH - pad };
    }

    return { pad, headerH, stacked, left, right };
  }

  function panelMetrics(panel) {
    const mirrorTop = panel.y + (panel.h < 220 ? 48 : 58);
    const mirrorBottom = panel.y + panel.h - (panel.h < 220 ? 30 : 36);
    const mirrorW = Math.min(panel.w * 0.46, panel.h < 220 ? 120 : 160);
    return { mirrorTop, mirrorBottom, mirrorW };
  }

  function shipXAt(panel, t) {
    const start = panel.x + panel.w * 0.2;
    const range = panel.w * 0.64;
    if (beta <= 0.0001) return panel.x + panel.w * 0.32;
    const distance = 18 * t;
    return start + (distance % range);
  }

  function shipWrapAt(panel, t) {
    const range = panel.w * 0.64;
    if (beta <= 0.0001) return 0;
    return Math.floor((18 * t) / range);
  }

  function photonProgress(phase) {
    const p = phase % 1;
    return p < 0.5 ? p * 2 : (1 - p) * 2;
  }

  /* ----------------------------------------------------------
     Painting
     ---------------------------------------------------------- */

  const stars = [];
  let starsSeed = 7;
  function random() {
    starsSeed = (starsSeed * 9301 + 49297) % 233280;
    return starsSeed / 233280;
  }
  for (let i = 0; i < 42; i += 1) {
    stars.push({ x: random(), y: random(), r: random() * 1.2 + 0.25, a: random() * 0.3 + 0.06 });
  }

  function drawBackdrop(ctx, w, h, t) {
    ctx.clearRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.5, h * 0.35, 0, w * 0.5, h * 0.35, Math.max(w, h) * 0.8);
    glow.addColorStop(0, "rgba(251, 191, 36, 0.055)");
    glow.addColorStop(0.55, "rgba(251, 191, 36, 0.012)");
    glow.addColorStop(1, "rgba(6, 8, 13, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    for (const star of stars) {
      const twinkle = 0.7 + Math.sin(t * 0.8 + star.x * 12) * 0.3;
      ctx.fillStyle = `rgba(226, 232, 240, ${star.a * twinkle})`;
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  function drawPanel(ctx, panel, options) {
    const { mirrorTop, mirrorBottom, mirrorW } = panelMetrics(panel);
    const color = options.color;
    const center = options.centerX;

    // panel surface
    ctx.save();
    roundRectPath(ctx, panel.x, panel.y, panel.w, panel.h, 12);
    ctx.fillStyle = options.moving ? "rgba(251, 191, 36, 0.035)" : "rgba(148, 163, 184, 0.028)";
    ctx.fill();
    ctx.strokeStyle = options.moving ? "rgba(251, 191, 36, 0.2)" : "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // panel labels
    ctx.save();
    ctx.font = "9px 'SFMono-Regular', Menlo, monospace";
    ctx.fillStyle = rgba(color, 0.82);
    ctx.fillText(options.title, panel.x + 14, panel.y + 18);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(148, 163, 184, 0.48)";
    ctx.fillText(options.subtitle, panel.x + panel.w - 14, panel.y + 18);
    ctx.restore();

    // clock rails
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    ctx.moveTo(center - mirrorW * 0.5, mirrorTop);
    ctx.lineTo(center - mirrorW * 0.5, mirrorBottom);
    ctx.moveTo(center + mirrorW * 0.5, mirrorTop);
    ctx.lineTo(center + mirrorW * 0.5, mirrorBottom);
    ctx.stroke();
    ctx.setLineDash([]);

    // reference vertical path (the "straight" route)
    ctx.strokeStyle = options.moving ? "rgba(251, 191, 36, 0.12)" : "rgba(94, 234, 212, 0.25)";
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(center, mirrorBottom);
    ctx.lineTo(center, mirrorTop);
    ctx.stroke();
    ctx.setLineDash([]);

    // mirrors
    ctx.strokeStyle = rgba(color, 0.88);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.shadowColor = rgba(color, 0.42);
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(center - mirrorW / 2, mirrorTop);
    ctx.lineTo(center + mirrorW / 2, mirrorTop);
    ctx.moveTo(center - mirrorW / 2, mirrorBottom);
    ctx.lineTo(center + mirrorW / 2, mirrorBottom);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // mirror end caps
    ctx.fillStyle = rgba(color, 0.55);
    [-1, 1].forEach((side) => {
      [mirrorTop, mirrorBottom].forEach((y) => {
        ctx.beginPath();
        ctx.arc(center + (mirrorW / 2) * side, y, 2, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    ctx.restore();

    // photon
    const photonY = mirrorBottom + (mirrorTop - mirrorBottom) * options.progress;
    const glow = ctx.createRadialGradient(center, photonY, 0, center, photonY, 22);
    glow.addColorStop(0, "rgba(255, 255, 245, 0.98)");
    glow.addColorStop(0.2, rgba(color, 0.7));
    glow.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center, photonY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fffdf2";
    ctx.beginPath();
    ctx.arc(center, photonY, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // tick counter
    ctx.save();
    ctx.font = "9px 'SFMono-Regular', Menlo, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.5)";
    ctx.fillText(`TICKS ${options.ticks}`, panel.x + 14, panel.y + panel.h - 13);
    ctx.textAlign = "right";
    ctx.fillStyle = rgba(color, 0.66);
    ctx.fillText(options.timeLabel, panel.x + panel.w - 14, panel.y + panel.h - 13);
    ctx.restore();
  }

  function drawMovingTrail(ctx, panel) {
    if (trail.length < 2) return;
    const color = COLORS.moving;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = 1; i < trail.length; i += 1) {
      const a = trail[i - 1];
      const b = trail[i];
      const alpha = (i / trail.length) * 0.55;
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = 1 + (i / trail.length) * 1.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    if (!state) return;
    const { ctx, width: w, height: h } = state;
    if (!w || !h) return;

    const layout = getLayout(w, h);
    const restPanel = layout.left;
    const movePanel = layout.right;
    const restMetrics = panelMetrics(restPanel);
    const moveMetrics = panelMetrics(movePanel);

    const restPhase = (elapsed / TICK) % 1;
    const movingPhase = (elapsed / gamma / TICK) % 1;
    const restProgress = photonProgress(restPhase);
    const movingProgress = photonProgress(movingPhase);

    const shipX = shipXAt(movePanel, elapsed);
    const wrap = shipWrapAt(movePanel, elapsed);
    if (wrap !== lastWrap) {
      trail = [];
      lastWrap = wrap;
    }

    drawBackdrop(ctx, w, h, elapsed);

    // header annotation
    ctx.save();
    ctx.font = "9px 'SFMono-Regular', Menlo, monospace";
    if (w > 520) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.42)";
      ctx.fillText("SAME LIGHT · DIFFERENT PATH", layout.pad, 22);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(251, 191, 36, 0.56)";
    ctx.fillText(`β ${beta.toFixed(3)}  /  γ ${gamma.toFixed(2)}`, w - layout.pad, 22);
    ctx.restore();

    // draw trail behind the moving clock
    drawMovingTrail(ctx, movePanel);

    const restCenter = restPanel.x + restPanel.w * 0.5;
    const moveCenter = shipX;

    drawPanel(ctx, restPanel, {
      moving: false,
      color: COLORS.rest,
      centerX: restCenter,
      progress: restProgress,
      title: "静止光钟",
      subtitle: "GROUND FRAME",
      ticks: Math.floor(elapsed / TICK),
      timeLabel: `t ${elapsed.toFixed(1)}s`,
    });

    drawPanel(ctx, movePanel, {
      moving: true,
      color: COLORS.moving,
      centerX: moveCenter,
      progress: movingProgress,
      title: "运动光钟",
      subtitle: "GROUND VIEW",
      ticks: Math.floor(elapsed / gamma / TICK),
      timeLabel: `τ ${(elapsed / gamma).toFixed(1)}s`,
    });

    // motion arrow under moving clock
    ctx.save();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.5)";
    ctx.fillStyle = "rgba(251, 191, 36, 0.65)";
    ctx.lineWidth = 1.2;
    const arrowY = moveMetrics.mirrorBottom + 16;
    const arrowStart = moveCenter - 18;
    const arrowEnd = moveCenter + 18;
    ctx.beginPath();
    ctx.moveTo(arrowStart, arrowY);
    ctx.lineTo(arrowEnd, arrowY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(arrowEnd, arrowY);
    ctx.lineTo(arrowEnd - 5, arrowY - 3.5);
    ctx.lineTo(arrowEnd - 5, arrowY + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.font = "8px 'SFMono-Regular', Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText("v →", moveCenter, arrowY + 15);
    ctx.restore();

    // visual separator on stacked layout
    if (layout.stacked) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
      ctx.beginPath();
      ctx.moveTo(layout.pad, restPanel.y + restPanel.h + 6);
      ctx.lineTo(w - layout.pad, restPanel.y + restPanel.h + 6);
      ctx.stroke();
    }

    updateReadouts(false);
  }

  function seedTrailIfNeeded() {
    if (!state || playing || trail.length > 1) return;
    if (elapsed <= 0.2) return;
    const layout = getLayout(state.width, state.height);
    const panel = layout.right;
    const range = panel.w * 0.64;
    const maxT = beta <= 0.0001 ? 0 : Math.min(elapsed, range / 18);
    const steps = 96;
    trail = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = (i / steps) * maxT;
      const { mirrorTop, mirrorBottom } = panelMetrics(panel);
      const phase = (t / gamma / TICK) % 1;
      const progress = photonProgress(phase);
      trail.push({
        x: shipXAt(panel, t),
        y: mirrorBottom + (mirrorTop - mirrorBottom) * progress,
      });
    }
    if (trail.length > 1) draw();
  }

  /* ----------------------------------------------------------
     Gamma chart
     ---------------------------------------------------------- */

  function drawGammaChart() {
    if (!chartState) return;
    const { ctx, width: w, height: h } = chartState;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);

    const padL = 26;
    const padR = 10;
    const padT = 18;
    const padB = 16;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxGamma = 10.2;

    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
    ctx.lineWidth = 1;
    [1, 4, 7, 10].forEach((value) => {
      const y = padT + plotH - ((value - 1) / (maxGamma - 1)) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillStyle = "rgba(148, 163, 184, 0.42)";
      ctx.font = "7px 'SFMono-Regular', Menlo, monospace";
      ctx.textAlign = "right";
      ctx.fillText(String(value), padL - 4, y + 2.5);
    });
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(148, 163, 184, 0.42)";
    ctx.fillText("β 0", padL, h - 4);
    ctx.textAlign = "right";
    ctx.fillText("1", w - padR, h - 4);
    ctx.restore();

    // curve
    ctx.save();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const steps = 100;
    for (let i = 0; i <= steps; i += 1) {
      const b = (i / steps) * (BETA_MAX + 0.004);
      const g = 1 / Math.sqrt(1 - Math.min(b, 0.999) ** 2);
      const x = padL + (b / 1) * plotW;
      const y = padT + plotH - ((Math.min(g, maxGamma) - 1) / (maxGamma - 1)) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // marker
    const markerX = padL + Math.min(beta, 1) * plotW;
    const markerY = padT + plotH - ((Math.min(gamma, maxGamma) - 1) / (maxGamma - 1)) * plotH;
    ctx.save();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.28)";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(markerX, padT);
    ctx.lineTo(markerX, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    const glow = ctx.createRadialGradient(markerX, markerY, 0, markerX, markerY, 8);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(0.3, "rgba(251,191,36,0.8)");
    glow.addColorStop(1, "rgba(251,191,36,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(markerX, markerY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(markerX, markerY, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ----------------------------------------------------------
     Lifecycle & controls
     ---------------------------------------------------------- */

  const loop = Site.createLoop((dt) => {
    if (!playing) return;
    elapsed += dt;
    if (state) {
      const layout = getLayout(state.width, state.height);
      const { mirrorTop, mirrorBottom } = panelMetrics(layout.right);
      const phase = (elapsed / gamma / TICK) % 1;
      const progress = photonProgress(phase);
      trail.push({
        x: shipXAt(layout.right, elapsed),
        y: mirrorBottom + (mirrorTop - mirrorBottom) * progress,
      });
      if (trail.length > 700) trail.shift();
      draw();
    }
  });

  // Start / stop is managed by visibility and play state.
  function syncLoop() {
    if (playing && visible) loop.start();
    else loop.stop();
  }

  Site.autoCanvas(canvas, (metrics) => {
    state = metrics;
    trail = [];
    lastWrap = 0;
    // Seed from current time so resizing while paused keeps a visible path.
    draw();
    seedTrailIfNeeded();
  });

  if (gammaCanvas) {
    Site.autoCanvas(gammaCanvas, (metrics) => {
      chartState = metrics;
      drawGammaChart();
    });
  }

  betaInput.addEventListener("input", () => {
    setBeta(betaInput.value, true);
    seedTrailIfNeeded();
  });

  presetButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setBeta(button.dataset.beta, true);
      seedTrailIfNeeded();
    });
  });

  toggleButton.addEventListener("click", () => {
    playing = !playing;
    updatePlayButton();
    if (playing) {
      syncLoop();
      draw();
    } else {
      loop.stop();
      seedTrailIfNeeded();
      draw();
    }
  });

  resetButton.addEventListener("click", () => {
    elapsed = 0;
    trail = [];
    lastWrap = 0;
    draw();
    updateReadouts(true);
  });

  Site.onVisible(canvas, (isVisible) => {
    visible = isVisible;
    if (visible) syncLoop();
    else loop.stop();
  });

  // Defaults
  setBeta(beta, true);
  updatePlayButton();
  if (Site.reducedMotion) {
    elapsed = 3.4;
    seedTrailIfNeeded();
    draw();
    updateReadouts(true);
  } else {
    syncLoop();
  }

  window.addEventListener("resize", () => {
    trail = [];
    lastWrap = 0;
    draw();
  });
})();
