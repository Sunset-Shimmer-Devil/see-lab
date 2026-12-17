/* ============================================================
   看见 SEE LAB — 傅里叶变换 · 交互实验
   依赖 window.Site（fitCanvas / autoCanvas / createLoop /
   onVisible / reducedMotion）。全部原生实现，无第三方库。
   ============================================================ */
(function () {
  "use strict";

  const Site = window.Site;
  if (!Site) return;

  const PI = Math.PI;
  const TAU = PI * 2;
  const MONO = '"SFMono-Regular", "SF Mono", Menlo, Consolas, monospace';
  const font = (size) => size + "px " + MONO;

  /* ----------------------------------------------------------
     三种波形的级数与理想函数
     ---------------------------------------------------------- */

  const WAVES = {
    square: {
      name: "方波",
      en: "SQUARE",
      series(N) {
        const out = [];
        for (let i = 0; i < N; i++) {
          const n = 2 * i + 1;
          out.push({ n: n, amp: 4 / (PI * n) });
        }
        return out;
      },
      ideal(t) {
        const s = Math.sin(t);
        if (Math.abs(s) < 1e-9) return 0; // 跳变点取中点
        return s > 0 ? 1 : -1;
      },
      idealDraw(t) {
        return Math.sin(t) >= 0 ? 1 : -1;
      },
      formula(N) {
        const top = 2 * N - 1;
        return "f(t) = 4/π · Σ sin(kωt)/k，" + (top === 1 ? "k = 1" : "k = 1, 3, …, " + top);
      },
    },

    sawtooth: {
      name: "锯齿波",
      en: "SAWTOOTH",
      series(N) {
        const out = [];
        for (let n = 1; n <= N; n++) {
          out.push({ n: n, amp: ((2 / PI) * (n % 2 === 1 ? 1 : -1)) / n });
        }
        return out;
      },
      ideal(t) {
        const u = ((t % TAU) + TAU) % TAU;
        if (Math.abs(u - PI) < 1e-9) return 0;
        return (u > PI ? u - TAU : u) / PI;
      },
      idealDraw(t) {
        const u = ((t % TAU) + TAU) % TAU;
        return (u > PI ? u - TAU : u) / PI;
      },
      formula(N) {
        return (
          "f(t) = 2/π · Σ (−1)ⁿ⁺¹ sin(nωt)/n，" +
          (N === 1 ? "n = 1" : "n = 1 … " + N)
        );
      },
    },

    triangle: {
      name: "三角波",
      en: "TRIANGLE",
      series(N) {
        const out = [];
        for (let i = 0; i < N; i++) {
          const n = 2 * i + 1;
          out.push({
            n: n,
            amp: ((8 / (PI * PI)) * (i % 2 === 0 ? 1 : -1)) / (n * n),
          });
        }
        return out;
      },
      ideal(t) {
        const u = ((t % TAU) + TAU) % TAU;
        if (u <= PI / 2) return (2 * u) / PI;
        if (u <= (3 * PI) / 2) return 2 - (2 * u) / PI;
        return (2 * u) / PI - 4;
      },
      idealDraw(t) {
        return this.ideal(t);
      },
      formula(N) {
        const top = 2 * N - 1;
        return (
          "f(t) = 8/π² · Σ (−1)^((k−1)/2) sin(kωt)/k²，" +
          (top === 1 ? "k = 1" : "k = 1, 3, …, " + top)
        );
      },
    },
  };

  /* ----------------------------------------------------------
     状态与 DOM
     ---------------------------------------------------------- */

  const canvas = document.getElementById("fourier-canvas");
  if (!canvas) return;

  const frame = document.getElementById("fourier-frame");
  const slider = document.getElementById("harmonic-count");
  const out = document.getElementById("harmonic-out");
  const waveGroup = document.getElementById("waveform-group");
  const waveButtons = Array.prototype.slice.call(
    document.querySelectorAll("#waveform-group [data-wave]")
  );
  const playBtn = document.getElementById("toggle-play");
  const playLabel = document.getElementById("toggle-play-label");
  const soundBtn = document.getElementById("toggle-sound");
  const soundLabel = document.getElementById("toggle-sound-label");
  const labStatus = document.getElementById("lab-status");
  const stageMeta = document.getElementById("lab-stage-meta");
  const rCount = document.getElementById("r-count");
  const rRmse = document.getElementById("r-rmse");
  const rWave = document.getElementById("r-wave");
  const rTop = document.getElementById("r-top");
  const rFormula = document.getElementById("r-formula");
  const note = document.querySelector(".lab-note");

  const state = {
    wave: "square",
    N: 15,
    phase: 0,
    playing: !Site.reducedMotion,
    sound: false,
    terms: [],
    maxN: 1,
    rmse: 0,
  };

  if (Site.reducedMotion) state.phase = 0.9;

  /* ----------------------------------------------------------
     级数计算
     ---------------------------------------------------------- */

  function synthAt(t) {
    let y = 0;
    for (let i = 0; i < state.terms.length; i++) {
      const term = state.terms[i];
      y += term.amp * Math.sin(term.n * t);
    }
    return y;
  }

  function chainAt(t) {
    let x = 0;
    let y = 0;
    for (let i = 0; i < state.terms.length; i++) {
      const term = state.terms[i];
      const angle = term.n * t;
      x += term.amp * Math.cos(angle);
      y += term.amp * Math.sin(angle);
    }
    return { x: x, y: y };
  }

  function computeRMSE() {
    // 解析式：MSE = 理想波形功率 − 有限项之和的功率（傅里叶系数已是最优投影）
    const idealPower = state.wave === "square" ? 1 : 1 / 3;
    let partial = 0;
    for (let i = 0; i < state.terms.length; i++) {
      const amp = state.terms[i].amp;
      partial += 0.5 * amp * amp;
    }
    const mse = Math.max(0, idealPower - partial);
    return Math.sqrt(mse) * 100;
  }

  /* ----------------------------------------------------------
     画布
     ---------------------------------------------------------- */

  let view = { ctx: null, width: 0, height: 0, dpr: 1 };
  let epiScale = null;
  let lastDrawTime = 0;

  function drawBackdrop(ctx, W, H) {
    const radius = Math.max(W, H) * 0.62;
    const g = ctx.createRadialGradient(W * 0.3, H * 0.34, 0, W * 0.3, H * 0.34, radius);
    g.addColorStop(0, "rgba(94, 234, 212, 0.055)");
    g.addColorStop(0.55, "rgba(167, 139, 250, 0.025)");
    g.addColorStop(1, "rgba(6, 8, 13, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function label(ctx, text, x, y, align, color) {
    ctx.font = font(8.5);
    ctx.fillStyle = color || "rgba(148, 163, 184, 0.62)";
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y);
  }

  function draw() {
    const ctx = view.ctx;
    if (!ctx || view.width < 2 || view.height < 2) return;

    const W = view.width;
    const H = view.height;
    const nowMs = performance.now();
    const dt = lastDrawTime ? Math.min(0.1, (nowMs - lastDrawTime) / 1000) : 0.016;
    lastDrawTime = nowMs;

    ctx.clearRect(0, 0, W, H);
    drawBackdrop(ctx, W, H);

    const stacked = W < 600;
    const pad = Math.max(10, Math.round(W * 0.016));
    let epi;
    let wave;

    if (stacked) {
      epi = { x: pad, y: 30, w: W - pad * 2, h: H * 0.48 };
      wave = { x: pad, y: H * 0.63, w: W - pad * 2, h: H * 0.34 };
    } else {
      const split = Math.round(W * 0.46);
      epi = { x: pad, y: 30, w: split - pad * 2.4, h: H - 46 };
      wave = { x: split + 2, y: 30, w: W - split - pad - 6, h: H - 46 };
    }

    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (stacked) {
      const y = Math.round(H * 0.6) + 0.5;
      ctx.moveTo(pad, y);
      ctx.lineTo(W - pad, y);
    } else {
      const x = Math.round(W * 0.46) + 0.5;
      ctx.moveTo(x, 18);
      ctx.lineTo(x, H - 14);
    }
    ctx.stroke();
    ctx.restore();

    drawEpicycles(ctx, epi, dt);
    drawWave(ctx, wave);
  }

  function drawEpicycles(ctx, rect, dt) {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const avail = Math.max(14, Math.min(rect.w, rect.h) / 2 - 19);

    const sumAbs =
      state.terms.reduce(function (s, t) {
        return s + Math.abs(t.amp);
      }, 0) || 1;
    const target = avail / Math.max(1.12, sumAbs * 1.02);

    if (epiScale === null || !state.playing || Site.reducedMotion) {
      epiScale = target;
    } else {
      epiScale += (target - epiScale) * Math.min(1, dt * 9);
    }

    label(
      ctx,
      "本轮叠加 · EPICYCLES",
      rect.x + 2,
      rect.y - 8,
      "left",
      "rgba(148, 163, 184, 0.7)"
    );
    const value = synthAt(state.phase);
    label(
      ctx,
      "f(t) = " + (value >= 0 ? "+" : "−") + Math.abs(value).toFixed(2),
      rect.x + rect.w - 2,
      rect.y - 8,
      "right",
      "rgba(94, 234, 212, 0.85)"
    );

    // 圆本轮只在本区域内绘制，超出部分裁掉，避免侵入波形区
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8);
    ctx.clip();

    // 中心微光
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, avail * 1.15);
    glow.addColorStop(0, "rgba(94, 234, 212, 0.1)");
    glow.addColorStop(0.6, "rgba(94, 234, 212, 0.03)");
    glow.addColorStop(1, "rgba(94, 234, 212, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

    // 坐标十字
    ctx.strokeStyle = "rgba(148, 163, 184, 0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - avail, cy);
    ctx.lineTo(cx + avail, cy);
    ctx.moveTo(cx, cy - avail);
    ctx.lineTo(cx, cy + avail);
    ctx.stroke();

    // 链条轨迹
    const span = 1.15;
    const steps = 48;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const tt = state.phase - span + (span * i) / steps;
      const p = chainAt(tt);
      const x = cx + p.x * epiScale;
      const y = cy - p.y * epiScale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(94, 234, 212, 0.42)";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // 圆本轮链条（颜色由青到紫渐变，第 1 项最亮）
    let px = cx;
    let py = cy;
    const count = state.terms.length;
    for (let i = 0; i < count; i++) {
      const term = state.terms[i];
      const radius = Math.abs(term.amp) * epiScale;
      const angle = term.n * state.phase;
      const nx = px + term.amp * epiScale * Math.cos(angle);
      const ny = py - term.amp * epiScale * Math.sin(angle);
      const frac = count > 1 ? i / (count - 1) : 0;
      const r = Math.round(94 + (167 - 94) * frac);
      const g = Math.round(234 + (139 - 234) * frac);
      const b = Math.round(212 + (250 - 212) * frac);
      const alpha = Math.max(0.1, 0.44 - i * 0.014);

      ctx.beginPath();
      ctx.arc(px, py, radius, 0, TAU);
      ctx.strokeStyle = "rgba(" + r + "," + g + "," + b + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = i === 0 ? 1.2 : 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.strokeStyle = "rgba(167, 139, 250, 0.34)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(nx, ny, 1.5, 0, TAU);
      ctx.fillStyle = "rgba(199, 210, 223, 0.5)";
      ctx.fill();

      px = nx;
      py = ny;
    }

    // 末端亮点
    ctx.beginPath();
    ctx.arc(px, py, 3.4, 0, TAU);
    ctx.fillStyle = "#5eead4";
    ctx.shadowColor = "rgba(94, 234, 212, 0.9)";
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;

    // 末端高度参考线
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = "rgba(94, 234, 212, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rect.x, py);
    ctx.lineTo(rect.x + rect.w, py);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();

    // 图注
    label(
      ctx,
      "半径 = 振幅 · 转速 = k × 基频",
      rect.x + 2,
      rect.y + rect.h - 2,
      "left",
      "rgba(148, 163, 184, 0.45)"
    );
  }

  function drawWave(ctx, rect) {
    const def = WAVES[state.wave];

    label(
      ctx,
      "合成波形 · SYNTHESIS",
      rect.x + 2,
      rect.y - 8,
      "left",
      "rgba(148, 163, 184, 0.7)"
    );
    label(
      ctx,
      def.name + " · " + def.en,
      rect.x + rect.w - 2,
      rect.y - 8,
      "right",
      "rgba(94, 234, 212, 0.8)"
    );

    const left = rect.x + 28;
    const right = rect.x + rect.w - 6;
    const top = rect.y + 10;
    const bottom = rect.y + rect.h - 20;
    const plotW = right - left;
    const plotH = bottom - top;
    if (plotW < 40 || plotH < 36) return;

    const mid = top + plotH / 2;
    const peak = (plotH / 2) * 0.86;
    const xOf = (t) => left + (t / TAU) * plotW;
    const yOf = (v) => mid - v * peak;

    // 网格
    ctx.save();
    ctx.lineWidth = 1;
    const hVals = [1, 0.5, 0, -0.5, -1];
    for (let i = 0; i < hVals.length; i++) {
      const v = hVals[i];
      const y = yOf(v);
      ctx.strokeStyle =
        v === 0 ? "rgba(148, 163, 184, 0.2)" : "rgba(148, 163, 184, 0.075)";
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    for (let i = 0; i <= 4; i++) {
      const x = xOf((i / 4) * TAU);
      ctx.strokeStyle =
        i === 0 || i === 4 ? "rgba(148, 163, 184, 0.16)" : "rgba(148, 163, 184, 0.07)";
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }

    // y 轴刻度
    ctx.font = font(8);
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("1", left - 7, yOf(1));
    ctx.fillText("0", left - 7, yOf(0));
    ctx.fillText("−1", left - 7, yOf(-1));

    // x 轴刻度
    ctx.textBaseline = "top";
    const ticks =
      plotW > 300
        ? [[0, "0"], [PI / 2, "π/2"], [PI, "π"], [(3 * PI) / 2, "3π/2"], [TAU, "2π"]]
        : [[0, "0"], [PI, "π"], [TAU, "2π"]];
    for (let i = 0; i < ticks.length; i++) {
      let x = xOf(ticks[i][0]);
      if (x < left + 8) {
        x = left;
        ctx.textAlign = "left";
      } else if (x > right - 8) {
        x = right;
        ctx.textAlign = "right";
      } else {
        ctx.textAlign = "center";
      }
      ctx.fillText(ticks[i][1], x, bottom + 6);
    }
    ctx.restore();

    const NSTEP = Math.min(360, Math.max(120, Math.round(plotW)));

    // 理想波形（虚线）
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= NSTEP; i++) {
      const t = (i / NSTEP) * TAU;
      const x = xOf(t);
      const y = yOf(def.idealDraw(t));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(251, 191, 36, 0.48)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 合成波形采样（复用给暗线与亮线）
    const points = new Array(NSTEP + 1);
    for (let i = 0; i <= NSTEP; i++) {
      const t = (i / NSTEP) * TAU;
      points[i] = [xOf(t), yOf(synthAt(t))];
    }

    // 完整曲线（暗）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.strokeStyle = "rgba(94, 234, 212, 0.24)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    // 已推进部分（亮，带辉光）
    const progress = Site.clamp(state.phase / TAU, 0.004, 1);
    const segEnd = Math.max(2, Math.round(NSTEP * progress));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i <= segEnd; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(94, 234, 212, 0.85)";
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();

    // 当前相位竖线
    const phaseX = xOf(state.phase);
    ctx.save();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = "rgba(167, 139, 250, 0.38)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(phaseX, top);
    ctx.lineTo(phaseX, bottom);
    ctx.stroke();
    ctx.restore();

    // 当前相位点
    const currentY = yOf(synthAt(state.phase));
    ctx.save();
    ctx.beginPath();
    ctx.arc(phaseX, currentY, 4.2, 0, TAU);
    ctx.fillStyle = "#a78bfa";
    ctx.shadowColor = "rgba(167, 139, 250, 0.95)";
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(phaseX, currentY, 1.6, 0, TAU);
    ctx.fillStyle = "#f8fafc";
    ctx.shadowBlur = 0;
    ctx.fill();
    ctx.restore();

    // 右上角小读数
    label(
      ctx,
      "RMSE " + state.rmse.toFixed(2) + "%",
      right,
      top + 2,
      "right",
      "rgba(148, 163, 184, 0.55)"
    );
  }

  /* ----------------------------------------------------------
     读数与控件同步
     ---------------------------------------------------------- */

  function syncReadouts() {
    const def = WAVES[state.wave];
    if (out) out.textContent = String(state.N);
    if (rCount) rCount.textContent = String(state.N);
    if (rRmse) rRmse.textContent = state.rmse.toFixed(2);
    if (rWave) rWave.textContent = def.name;
    if (rTop) rTop.textContent = "n = " + state.maxN;
    if (rFormula) rFormula.textContent = def.formula(state.N);
    if (stageMeta) stageMeta.textContent = "N = " + state.N + " · " + def.name;

    if (slider) {
      slider.value = String(state.N);
      slider.style.setProperty(
        "--fill",
        (((state.N - 1) / 30) * 100).toFixed(2) + "%"
      );
      slider.setAttribute("aria-valuetext", state.N + " 项谐波");
    }

    waveButtons.forEach(function (btn) {
      const active = btn.dataset.wave === state.wave;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.tabIndex = active ? 0 : -1;
    });
  }

  function syncPlayUI() {
    if (playBtn) playBtn.setAttribute("aria-pressed", String(state.playing));
    if (playLabel) playLabel.textContent = state.playing ? "暂停动画" : "继续动画";
    if (labStatus) {
      labStatus.textContent = state.playing ? "运行中 · LIVE" : "已暂停 · PAUSED";
      labStatus.style.color = state.playing ? "" : "var(--muted)";
    }
  }

  function syncSoundUI() {
    if (soundBtn) soundBtn.setAttribute("aria-pressed", String(state.sound));
    if (soundBtn) soundBtn.classList.toggle("is-primary", state.sound);
    if (soundLabel) soundLabel.textContent = state.sound ? "停止试听" : "试听音色";
  }

  /* ----------------------------------------------------------
     重建（切换波形或谐波数）
     ---------------------------------------------------------- */

  function rebuild() {
    const def = WAVES[state.wave];
    state.terms = def.series(state.N);
    state.maxN = state.terms.reduce(function (max, t) {
      return Math.max(max, t.n);
    }, 1);
    state.rmse = computeRMSE();
    epiScale = null;
    syncReadouts();
    draw();
  }

  /* ----------------------------------------------------------
     循环与可见性
     ---------------------------------------------------------- */

  const loop = Site.createLoop(function (dt) {
    state.phase = (state.phase + dt * 1.15) % TAU;
    draw();
  });

  let inView = false;

  function syncLoop() {
    if (inView && state.playing) loop.start();
    else {
      loop.stop();
      draw();
    }
  }

  if (frame) {
    Site.onVisible(
      frame,
      function (visible) {
        inView = visible;
        syncLoop();
      },
      { threshold: 0.05 }
    );
  } else {
    inView = true;
    syncLoop();
  }

  canvas.addEventListener("resize", function () {
    draw();
  });

  /* ----------------------------------------------------------
     试听：Web Audio 合成 A4（440Hz）
     ---------------------------------------------------------- */

  let audioCtx = null;
  let audioGroup = null;

  function getAudioContext() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx || audioCtx.state === "closed") {
      try {
        audioCtx = new AC();
      } catch (err) {
        return null;
      }
    }
    return audioCtx;
  }

  function playSound() {
    const ctx = getAudioContext();
    if (!ctx) {
      if (soundBtn) {
        soundBtn.disabled = true;
        soundBtn.setAttribute("aria-disabled", "true");
      }
      if (soundLabel) soundLabel.textContent = "音频不可用";
      if (note) {
        note.textContent = "当前浏览器不支持 Web Audio，试听功能不可用；动画与读数不受影响。";
      }
      return;
    }

    stopSound();
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.2, now + 0.04);
    master.gain.setValueAtTime(0.2, now + 1.2);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.62);
    master.connect(ctx.destination);

    const sumAbs =
      state.terms.reduce(function (s, t) {
        return s + Math.abs(t.amp);
      }, 0) || 1;
    const oscs = [];
    const highest = Math.min(18000, ctx.sampleRate / 2 - 300);

    for (let i = 0; i < state.terms.length; i++) {
      const term = state.terms[i];
      const freq = 440 * term.n;
      if (freq > highest) continue;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime((Math.abs(term.amp) / sumAbs) * 0.9, now);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 1.66);
      oscs.push(osc);
    }

    audioGroup = {
      master: master,
      oscs: oscs,
      timer: window.setTimeout(function () {
        stopSound();
      }, 1660),
    };
    state.sound = true;
    syncSoundUI();
  }

  function stopSound() {
    if (!audioGroup) return;
    const group = audioGroup;
    audioGroup = null;
    window.clearTimeout(group.timer);

    try {
      if (audioCtx) {
        group.master.gain.cancelScheduledValues(audioCtx.currentTime);
        group.master.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.02);
      }
    } catch (err) {
      /* 忽略已关闭的上下文 */
    }

    window.setTimeout(function () {
      group.oscs.forEach(function (osc) {
        try {
          osc.stop();
        } catch (err) {
          /* 已停止 */
        }
      });
      try {
        group.master.disconnect();
      } catch (err) {
        /* 已断开 */
      }
    }, 120);

    state.sound = false;
    syncSoundUI();
  }

  /* ----------------------------------------------------------
     事件
     ---------------------------------------------------------- */

  if (slider) {
    slider.addEventListener("input", function () {
      const next = Number(slider.value);
      if (!Number.isFinite(next) || next === state.N) return;
      state.N = next;
      rebuild();
    });
    // 拖动时若动画暂停，也持续重绘
    slider.addEventListener("change", function () {
      draw();
    });
  }

  function selectWave(key) {
    if (!WAVES[key] || key === state.wave) return;
    state.wave = key;
    rebuild();
  }

  waveButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectWave(btn.dataset.wave);
    });
  });

  if (waveGroup) {
    waveGroup.addEventListener("keydown", function (event) {
      const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
      if (keys.indexOf(event.key) === -1) return;
      const current = waveButtons.findIndex(function (btn) {
        return btn.dataset.wave === state.wave;
      });
      let next = current;
      if (event.key === "ArrowLeft") next = current <= 0 ? waveButtons.length - 1 : current - 1;
      if (event.key === "ArrowRight") next = current >= waveButtons.length - 1 ? 0 : current + 1;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = waveButtons.length - 1;
      event.preventDefault();
      const target = waveButtons[next];
      if (target) {
        selectWave(target.dataset.wave);
        target.focus();
      }
    });
  }

  if (playBtn) {
    playBtn.addEventListener("click", function () {
      state.playing = !state.playing;
      if (!state.playing) stopSound();
      syncPlayUI();
      syncLoop();
    });
  }

  if (soundBtn) {
    soundBtn.addEventListener("click", function () {
      if (state.sound) stopSound();
      else playSound();
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopSound();
  });

  window.addEventListener("pagehide", function () {
    stopSound();
    loop.stop();
  });

  /* ----------------------------------------------------------
     启动
     ---------------------------------------------------------- */

  Site.autoCanvas(canvas, function (next) {
    view = next;
    draw();
  });

  rebuild();
  syncPlayUI();
  syncSoundUI();
})();
