/* ============================================================
   看见 SEE LAB — home visualisations
   Hero orbital field · three card previews · manifesto flower
   ============================================================ */
(function () {
  "use strict";

  const Site = window.Site;
  const reduced = Site.reducedMotion;
  const TAU = Math.PI * 2;

  /* ----------------------------------------------------------
     Colour helpers
     ---------------------------------------------------------- */

  function rgba(rgb, alpha) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }

  const COLORS = {
    cyan: [94, 234, 212],
    sky: [125, 211, 252],
    violet: [167, 139, 250],
    amber: [251, 191, 36],
  };

  function rotate3d(point, ax, ay) {
    const cy = Math.cos(ay);
    const sy = Math.sin(ay);
    const cx = Math.cos(ax);
    const sx = Math.sin(ax);

    const x1 = point.x * cy - point.z * sy;
    const z1 = point.x * sy + point.z * cy;
    const y1 = point.y * cx - z1 * sx;
    const z2 = point.y * sx + z1 * cx;

    return { x: x1, y: y1, z: z2 };
  }

  function project(point, cx, cy, radius) {
    const depth = 1 / (1 - point.z * 0.28);
    return {
      x: cx + point.x * radius * depth,
      y: cy + point.y * radius * depth,
      z: point.z,
      depth,
    };
  }

  /* ----------------------------------------------------------
     Hero orbital field
     ---------------------------------------------------------- */

  const heroCanvas = document.getElementById("hero-canvas");
  let heroState = null;
  let heroVisible = true;
  const heroPointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const RING_COUNT = 12;
  const RING_POINTS = 26;

  function drawHero(time) {
    if (!heroState) return;
    const { ctx, width: w, height: h } = heroState;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.51;
    const radius = Math.min(w, h) * 0.29;
    const ay = time * 0.16 + heroPointer.x * 0.42;
    const ax = -0.22 + heroPointer.y * 0.28;

    const rings = [];
    for (let i = 0; i < RING_COUNT; i += 1) {
      const lat = -Math.PI / 2 + ((i + 0.5) / RING_COUNT) * Math.PI;
      const points = [];
      const baseRadius = Math.cos(lat);
      for (let j = 0; j < RING_POINTS; j += 1) {
        const lon = (j / RING_POINTS) * TAU;
        const p = rotate3d(
          {
            x: Math.cos(lon) * baseRadius,
            y: Math.sin(lat),
            z: Math.sin(lon) * baseRadius,
          },
          ax,
          ay
        );
        points.push(project(p, cx, cy, radius));
      }
      rings.push(points);
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    // latitude lines
    for (let i = 0; i < RING_COUNT; i += 1) {
      const points = rings[i];
      const baseColor = i < 4 ? COLORS.violet : i > 8 ? COLORS.sky : COLORS.cyan;
      for (let j = 0; j < RING_POINTS; j += 1) {
        const a = points[j];
        const b = points[(j + 1) % RING_POINTS];
        const depth = (a.z + b.z) * 0.5;
        const alpha = 0.035 + Math.max(0, depth + 0.35) * 0.16;
        ctx.strokeStyle = rgba(baseColor, alpha);
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // longitude-ish connections
    for (let i = 0; i < RING_COUNT - 1; i += 1) {
      for (let j = 0; j < RING_POINTS; j += 2) {
        const a = rings[i][j];
        const b = rings[i + 1][j];
        const depth = (a.z + b.z) * 0.5;
        ctx.strokeStyle = rgba(COLORS.sky, 0.018 + Math.max(0, depth + 0.4) * 0.07);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // nodes
    for (let i = 0; i < RING_COUNT; i += 1) {
      const points = rings[i];
      for (let j = 0; j < RING_POINTS; j += 2) {
        const p = points[j];
        if (p.z < -0.55) continue;
        const baseColor = (i + j) % 7 === 0 ? COLORS.violet : COLORS.cyan;
        const alpha = 0.16 + Math.max(0, p.z + 0.4) * 0.72;
        ctx.fillStyle = rgba(baseColor, alpha);
        const size = 0.7 + p.depth * 0.7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, TAU);
        ctx.fill();
      }
    }

    // orbit rings
    const orbits = [
      { radius: 1.24, tiltX: 1.17, tiltY: 0.32, color: COLORS.cyan, speed: 0.22, phase: 0.2, width: 1 },
      { radius: 1.46, tiltX: -0.42, tiltY: 1.18, color: COLORS.violet, speed: -0.16, phase: 2.2, width: 0.9 },
      { radius: 1.7, tiltX: 1.38, tiltY: -0.5, color: COLORS.amber, speed: 0.1, phase: 4.0, width: 0.7 },
    ];

    orbits.forEach((orbit) => {
      const segments = 110;
      let prev = null;
      for (let i = 0; i <= segments; i += 1) {
        const u = (i / segments) * TAU;
        const raw = {
          x: Math.cos(u) * orbit.radius,
          y: Math.sin(u) * orbit.radius * 0.22,
          z: Math.sin(u) * orbit.radius,
        };
        const tilted = rotate3d(raw, orbit.tiltX, orbit.tiltY);
        const rotated = rotate3d(tilted, ax, ay);
        const p = project(rotated, cx, cy, radius);
        if (prev) {
          const depth = (prev.z + p.z) * 0.5;
          const alpha = 0.035 + Math.max(0, depth + 0.5) * 0.18;
          ctx.strokeStyle = rgba(orbit.color, alpha);
          ctx.lineWidth = orbit.width;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        prev = p;
      }

      const particleU = time * orbit.speed + orbit.phase;
      for (let k = 0; k < 12; k += 1) {
        const u = particleU - k * 0.035;
        const raw = {
          x: Math.cos(u) * orbit.radius,
          y: Math.sin(u) * orbit.radius * 0.22,
          z: Math.sin(u) * orbit.radius,
        };
        const tilted = rotate3d(raw, orbit.tiltX, orbit.tiltY);
        const rotated = rotate3d(tilted, ax, ay);
        const p = project(rotated, cx, cy, radius);
        const alpha = (1 - k / 12) * 0.6;
        ctx.fillStyle = rgba(orbit.color, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6 - k * 0.15, 0, TAU);
        ctx.fill();
      }

      const pointU = particleU;
      const raw = {
        x: Math.cos(pointU) * orbit.radius,
        y: Math.sin(pointU) * orbit.radius * 0.22,
        z: Math.sin(pointU) * orbit.radius,
      };
      const tilted = rotate3d(raw, orbit.tiltX, orbit.tiltY);
      const rotated = rotate3d(tilted, ax, ay);
      const p = project(rotated, cx, cy, radius);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 14);
      glow.addColorStop(0, rgba(orbit.color, 0.95));
      glow.addColorStop(0.3, rgba(orbit.color, 0.35));
      glow.addColorStop(1, rgba(orbit.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, TAU);
      ctx.fill();
    });

    // central glow
    const pulse = 1 + Math.sin(time * 1.4) * 0.06;
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.5 * pulse);
    core.addColorStop(0, "rgba(233, 255, 251, 0.95)");
    core.addColorStop(0.08, "rgba(148, 255, 238, 0.55)");
    core.addColorStop(0.3, "rgba(94, 234, 212, 0.15)");
    core.addColorStop(1, "rgba(94, 234, 212, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.5 * pulse, 0, TAU);
    ctx.fill();

    // small tick marks around the core
    ctx.strokeStyle = "rgba(148, 255, 238, 0.28)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * TAU + time * 0.04;
      const inner = radius * 0.16;
      const outer = radius * (i % 6 === 0 ? 0.2 : 0.18);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }

    ctx.restore();

    // technical corner labels
    ctx.save();
    ctx.font = "9px 'SFMono-Regular', Menlo, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.46)";
    ctx.letterSpacing = "1px";
    ctx.fillText("FIELD // ACTIVE", 18, h - 20);
    ctx.textAlign = "right";
    ctx.fillText("03 NODES ONLINE", w - 18, h - 20);
    ctx.restore();
  }

  if (heroCanvas) {
    Site.autoCanvas(heroCanvas, (state) => {
      heroState = state;
      if (reduced) drawHero(2.2);
    });

    const visual = heroCanvas.closest(".hero-visual");
    if (visual && !reduced) {
      visual.addEventListener(
        "pointermove",
        (event) => {
          const rect = visual.getBoundingClientRect();
          heroPointer.tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
          heroPointer.ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
        },
        { passive: true }
      );
      visual.addEventListener("pointerleave", () => {
        heroPointer.tx = 0;
        heroPointer.ty = 0;
      });
    }
  }

  /* ----------------------------------------------------------
     Preview helpers
     ---------------------------------------------------------- */

  const previews = [];

  function registerPreview(canvas, kind) {
    const item = { canvas, kind, state: null, visible: false, time: 0 };
    Site.autoCanvas(canvas, (state) => {
      item.state = state;
      drawPreview(item, item.time, true);
    });
    Site.onVisible(canvas, (visible) => {
      item.visible = visible;
    });
    previews.push(item);
  }

  function getPreviewContext(item) {
    if (!item.state) return null;
    const { ctx, width, height } = item.state;
    if (!width || !height) return null;
    return { ctx, w: width, h: height };
  }

  function previewBackground(ctx, w, h, color) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.38, 0, w * 0.5, h * 0.38, Math.max(w, h) * 0.8);
    grad.addColorStop(0, rgba(color, 0.085));
    grad.addColorStop(0.55, rgba(color, 0.022));
    grad.addColorStop(1, "rgba(6, 8, 13, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.075)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = 1; i < 6; i += 1) {
      const x = (w / 6) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  function label(ctx, text, x, y, color, align) {
    ctx.save();
    ctx.font = "8px 'SFMono-Regular', Menlo, monospace";
    ctx.fillStyle = color || "rgba(148, 163, 184, 0.55)";
    ctx.textAlign = align || "left";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  /* ----------------------------------------------------------
     Preview: Fourier
     ---------------------------------------------------------- */

  function squareWave(x) {
    return Math.sin(x) >= 0 ? 1 : -1;
  }

  function fourierSum(x, terms) {
    let sum = 0;
    for (let n = 1; n <= terms; n += 2) {
      sum += Math.sin(n * x) / n;
    }
    return (4 / Math.PI) * sum;
  }

  function drawFourierPreview(item, time) {
    const view = getPreviewContext(item);
    if (!view) return;
    const { ctx, w, h } = view;

    previewBackground(ctx, w, h, COLORS.cyan);

    const padX = Math.max(20, w * 0.07);
    const midY = h * 0.54;
    const amp = h * 0.23;
    const phase = time * 0.55;
    const samples = 240;

    // target square wave
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= samples; i += 1) {
      const x = (i / samples) * TAU;
      const px = padX + (i / samples) * (w - padX * 2);
      const py = midY - squareWave(x - phase) * amp * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // partial sum
    ctx.save();
    ctx.strokeStyle = rgba(COLORS.cyan, 0.94);
    ctx.lineWidth = 1.6;
    ctx.shadowColor = rgba(COLORS.cyan, 0.55);
    ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i <= samples; i += 1) {
      const x = (i / samples) * TAU;
      const px = padX + (i / samples) * (w - padX * 2);
      const py = midY - fourierSum(x - phase, 7) * amp * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // scan dot: fixed sampling column, moving wave underneath
    const dotRatio = 0.82;
    const dotX = padX + dotRatio * (w - padX * 2);
    const dotY = midY - fourierSum(dotRatio * TAU - phase, 7) * amp * 0.72;
    const glow = ctx.createRadialGradient(dotX, dotY, 0, dotX, dotY, 12);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(0.25, rgba(COLORS.cyan, 0.5));
    glow.addColorStop(1, rgba(COLORS.cyan, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 12, 0, TAU);
    ctx.fill();

    label(ctx, "SQUARE WAVE · 7 TERMS", padX, h - 14, "rgba(94, 234, 212, 0.65)");
    label(ctx, "t →", w - padX, h - 14, "rgba(148, 163, 184, 0.5)", "right");
  }

  /* ----------------------------------------------------------
     Preview: Relativity
     ---------------------------------------------------------- */

  function drawRelativityPreview(item, time) {
    const view = getPreviewContext(item);
    if (!view) return;
    const { ctx, w, h } = view;

    previewBackground(ctx, w, h, COLORS.amber);

    const panelW = (w - 36) / 2;
    const baseY = h * 0.72;
    const topY = h * 0.3;
    const mirrorW = Math.min(58, panelW * 0.64);

    const drawClock = (cx, isMoving, phase) => {
      const drift = isMoving ? Math.sin(phase * 0.9) * 12 : 0;
      const x = cx + drift;

      // mirrors
      ctx.strokeStyle = isMoving ? rgba(COLORS.amber, 0.78) : rgba(COLORS.cyan, 0.68);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      [baseY, topY].forEach((y, index) => {
        ctx.beginPath();
        ctx.moveTo(x - mirrorW / 2, y + (index ? 1.5 : -1.5));
        ctx.lineTo(x + mirrorW / 2, y + (index ? 1.5 : -1.5));
        ctx.stroke();
      });

      // clock side rails
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(x - mirrorW * 0.33, topY);
      ctx.lineTo(x - mirrorW * 0.33, baseY);
      ctx.moveTo(x + mirrorW * 0.33, topY);
      ctx.lineTo(x + mirrorW * 0.33, baseY);
      ctx.stroke();
      ctx.setLineDash([]);

      const pathColor = isMoving ? COLORS.amber : COLORS.cyan;
      const travel = isMoving ? 1.42 : 1.0;
      const cycle = time * 0.85 + phase;
      const local = (cycle % 2) * 1;
      const progress = local <= 1 ? local : 2 - local;
      const eased = 0.5 - Math.cos(progress * Math.PI) * 0.5;
      const lightY = baseY + (topY - baseY) * eased;
      const lightX = isMoving
        ? x - mirrorW * 0.35 + mirrorW * 0.7 * eased
        : x;

      // trail
      if (isMoving) {
        const startX = x - mirrorW * 0.35;
        const endX = x + mirrorW * 0.35;
        const grad = ctx.createLinearGradient(startX, baseY, endX, topY);
        grad.addColorStop(0, rgba(COLORS.amber, 0.05));
        grad.addColorStop(1, rgba(COLORS.amber, 0.55));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(startX, baseY);
        ctx.lineTo(endX, topY);
        ctx.stroke();

        // return leg ghost
        ctx.strokeStyle = "rgba(251, 191, 36, 0.12)";
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(endX, topY);
        ctx.lineTo(startX + (endX - startX) * 1.65, baseY);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const grad = ctx.createLinearGradient(0, baseY, 0, topY);
        grad.addColorStop(0, rgba(COLORS.cyan, 0.06));
        grad.addColorStop(1, rgba(COLORS.cyan, 0.5));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x, topY);
        ctx.stroke();
      }

      // photon
      const glow = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, 11);
      glow.addColorStop(0, "#fffdf5");
      glow.addColorStop(0.25, rgba(pathColor, 0.7));
      glow.addColorStop(1, rgba(pathColor, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lightX, lightY, 11, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fffef7";
      ctx.beginPath();
      ctx.arc(lightX, lightY, 1.8, 0, TAU);
      ctx.fill();

      label(
        ctx,
        isMoving ? "0.90 c" : "0.00 c",
        x,
        h - 14,
        isMoving ? "rgba(251, 191, 36, 0.7)" : "rgba(94, 234, 212, 0.7)",
        "center"
      );
    };

    drawClock(w * 0.26, false, 0);
    drawClock(w * 0.72, true, 0.35);

    label(ctx, "REST FRAME", 16, 18, "rgba(148, 163, 184, 0.48)");
    label(ctx, "MOVING FRAME", w - 16, 18, "rgba(251, 191, 36, 0.58)", "right");
  }

  /* ----------------------------------------------------------
     Preview: Gradient
     ---------------------------------------------------------- */

  const gradPreviewCache = new WeakMap();

  function loss(x, y) {
    return 0.15 * (x * x + y * y) + 0.8 * Math.sin(1.7 * x) * Math.cos(1.7 * y) + 3;
  }

  function gradient(x, y) {
    return {
      x: 0.3 * x + 1.36 * Math.cos(1.7 * x) * Math.cos(1.7 * y),
      y: 0.3 * y - 1.36 * Math.sin(1.7 * x) * Math.sin(1.7 * y),
    };
  }

  function buildGradientTexture(w, h) {
    const tw = 220;
    const th = 132;
    const off = document.createElement("canvas");
    off.width = tw;
    off.height = th;
    const ctx = off.getContext("2d");
    const image = ctx.createImageData(tw, th);

    const rangeX = 8;
    const rangeY = 6;
    let min = Infinity;
    let max = -Infinity;
    const values = new Float32Array(tw * th);

    for (let y = 0; y < th; y += 1) {
      for (let x = 0; x < tw; x += 1) {
        const mx = (x / (tw - 1) - 0.5) * rangeX;
        const my = (0.5 - y / (th - 1)) * rangeY;
        const value = loss(mx, my);
        values[y * tw + x] = value;
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }

    const stops = [
      [0, [6, 35, 42]],
      [0.3, [9, 91, 88]],
      [0.55, [22, 65, 92]],
      [0.8, [48, 40, 92]],
      [1, [43, 28, 62]],
    ];

    const ramp = (t) => {
      for (let i = 1; i < stops.length; i += 1) {
        if (t <= stops[i][0]) {
          const a = stops[i - 1];
          const b = stops[i];
          const k = (t - a[0]) / (b[0] - a[0] || 1);
          return [
            Math.round(a[1][0] + (b[1][0] - a[1][0]) * k),
            Math.round(a[1][1] + (b[1][1] - a[1][1]) * k),
            Math.round(a[1][2] + (b[1][2] - a[1][2]) * k),
          ];
        }
      }
      return stops[stops.length - 1][1];
    };

    for (let i = 0; i < tw * th; i += 1) {
      const t = Math.min(1, Math.max(0, (values[i] - min) / (max - min)));
      const color = ramp(t);
      image.data[i * 4] = color[0];
      image.data[i * 4 + 1] = color[1];
      image.data[i * 4 + 2] = color[2];
      image.data[i * 4 + 3] = 255;
    }

    ctx.putImageData(image, 0, 0);

    // contours via quantised bands + neighbour check
    const bands = new Int16Array(tw * th);
    for (let i = 0; i < tw * th; i += 1) {
      bands[i] = Math.floor(((values[i] - min) / (max - min)) * 18);
    }
    const contour = ctx.getImageData(0, 0, tw, th);
    for (let y = 0; y < th; y += 1) {
      for (let x = 0; x < tw; x += 1) {
        const i = y * tw + x;
        const b = bands[i];
        const right = x < tw - 1 ? bands[i + 1] : b;
        const down = y < th - 1 ? bands[i + tw] : b;
        if (b !== right || b !== down) {
          contour.data[i * 4] = 205;
          contour.data[i * 4 + 1] = 230;
          contour.data[i * 4 + 2] = 240;
          contour.data[i * 4 + 3] = 150;
        }
      }
    }
    ctx.putImageData(contour, 0, 0);
    return off;
  }

  function buildGradientPath() {
    let x = 3.1;
    let y = 2.35;
    const points = [{ x, y }];
    for (let i = 0; i < 38; i += 1) {
      const g = gradient(x, y);
      x -= 0.17 * g.x;
      y -= 0.17 * g.y;
      x = Math.max(-4, Math.min(4, x));
      y = Math.max(-3, Math.min(3, y));
      points.push({ x, y });
    }
    return points;
  }

  let gradPath = null;

  function drawGradientPreview(item, time) {
    const view = getPreviewContext(item);
    if (!view) return;
    const { ctx, w, h } = view;

    if (!gradPreviewCache.has(item.canvas)) {
      gradPreviewCache.set(item.canvas, buildGradientTexture(w, h));
    }
    if (!gradPath) gradPath = buildGradientPath();

    const texture = gradPreviewCache.get(item.canvas);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(texture, 0, 0, w, h);

    // vignette
    const vignette = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.75);
    vignette.addColorStop(0, "rgba(6,8,13,0)");
    vignette.addColorStop(1, "rgba(6,8,13,0.62)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    const pad = 16;
    const toCanvas = (p) => ({
      x: pad + ((p.x + 4) / 8) * (w - pad * 2),
      y: pad + ((3 - p.y) / 6) * (h - pad * 2),
    });

    const cycle = 9 + (time * 0.9) % 10;
    const maxIndex = Math.min(gradPath.length - 1, Math.floor(cycle));
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(196, 181, 253, 0.85)";
    ctx.lineWidth = 1.4;
    ctx.shadowColor = "rgba(167, 139, 250, 0.5)";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = 0; i <= maxIndex; i += 1) {
      const p = toCanvas(gradPath[i]);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i <= maxIndex; i += 2) {
      const p = toCanvas(gradPath[i]);
      ctx.fillStyle = "rgba(196, 181, 253, 0.35)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.5, 0, TAU);
      ctx.fill();
    }

    const current = toCanvas(gradPath[maxIndex]);
    const glow = ctx.createRadialGradient(current.x, current.y, 0, current.x, current.y, 12);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(0.3, "rgba(196,181,253,0.6)");
    glow.addColorStop(1, "rgba(167,139,250,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(current.x, current.y, 12, 0, TAU);
    ctx.fill();

    label(ctx, "∇L ↓", 16, 18, "rgba(196, 181, 253, 0.75)");
    label(ctx, "LOSS", w - 16, h - 14, "rgba(148, 163, 184, 0.45)", "right");
  }

  function drawPreview(item, time, force) {
    if (!item.state) return;
    if (item.kind === "fourier") drawFourierPreview(item, time);
    else if (item.kind === "relativity") drawRelativityPreview(item, time);
    else if (item.kind === "gradient") drawGradientPreview(item, time);
  }

  document.querySelectorAll("[data-preview]").forEach((canvas) => {
    registerPreview(canvas, canvas.dataset.preview);
  });

  /* ----------------------------------------------------------
     Manifesto — interference flower
     ---------------------------------------------------------- */

  const manifestoCanvas = document.getElementById("manifesto-canvas");
  let manifestoState = null;
  let manifestoVisible = false;

  function drawManifesto(time) {
    if (!manifestoState) return;
    const { ctx, width: w, height: h } = manifestoState;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const R = Math.min(w, h) * 0.37;

    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.35);
    glow.addColorStop(0, "rgba(94, 234, 212, 0.11)");
    glow.addColorStop(0.5, "rgba(167, 139, 250, 0.05)");
    glow.addColorStop(1, "rgba(6, 8, 13, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(cx, cy);

    const curves = [
      { freq: 5, speed: 0.5, amp: 0.17, color: COLORS.cyan, width: 1.3, phase: 0 },
      { freq: 8, speed: -0.37, amp: 0.11, color: COLORS.violet, width: 1, phase: 1.2 },
      { freq: 3, speed: 0.24, amp: 0.22, color: COLORS.sky, width: 0.8, phase: 2.4 },
    ];

    curves.forEach((curve) => {
      ctx.beginPath();
      const steps = 240;
      for (let i = 0; i <= steps; i += 1) {
        const theta = (i / steps) * TAU;
        const r =
          R *
          (0.72 +
            curve.amp * Math.sin(curve.freq * theta + time * curve.speed + curve.phase) +
            0.05 * Math.sin(2 * theta - time * 0.2));
        const x = Math.cos(theta) * r;
        const y = Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = rgba(curve.color, 0.36);
      ctx.lineWidth = curve.width;
      ctx.shadowColor = rgba(curve.color, 0.4);
      ctx.shadowBlur = 12;
      ctx.stroke();
    });

    // particles on the outer curve
    for (let i = 0; i < 26; i += 1) {
      const theta = (i / 26) * TAU + time * 0.08;
      const r = R * (0.72 + 0.17 * Math.sin(5 * theta + time * 0.5) + 0.05 * Math.sin(2 * theta));
      const x = Math.cos(theta) * r;
      const y = Math.sin(theta) * r;
      ctx.fillStyle = i % 3 === 0 ? rgba(COLORS.violet, 0.7) : rgba(COLORS.cyan, 0.55);
      ctx.beginPath();
      ctx.arc(x, y, i % 3 === 0 ? 2.2 : 1.2, 0, TAU);
      ctx.fill();
    }

    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
    core.addColorStop(0, "rgba(255,255,255,0.8)");
    core.addColorStop(0.18, "rgba(94,234,212,0.35)");
    core.addColorStop(1, "rgba(94,234,212,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.42, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  if (manifestoCanvas) {
    Site.autoCanvas(manifestoCanvas, (state) => {
      manifestoState = state;
      if (reduced) drawManifesto(1.4);
    });
    Site.onVisible(manifestoCanvas, (visible) => {
      manifestoVisible = visible;
    });
  }

  if (heroCanvas) {
    Site.onVisible(heroCanvas, (visible) => {
      heroVisible = visible;
    });
  }

  /* ----------------------------------------------------------
     Ticker duplication
     ---------------------------------------------------------- */

  const ticker = document.getElementById("ticker-track");
  if (ticker) {
    ticker.innerHTML += ticker.innerHTML;
  }

  /* ----------------------------------------------------------
     Main loop
     ---------------------------------------------------------- */

  if (!reduced) {
    const loop = Site.createLoop((dt) => {
      heroPointer.x += (heroPointer.tx - heroPointer.x) * Math.min(1, dt * 5);
      heroPointer.y += (heroPointer.ty - heroPointer.y) * Math.min(1, dt * 5);

      const now = performance.now() / 1000;
      if (heroState && heroVisible) drawHero(now);

      previews.forEach((item) => {
        if (!item.visible) return;
        item.time += dt;
        drawPreview(item, item.time);
      });

      if (manifestoState && manifestoVisible) drawManifesto(now);
    });

    loop.start();
  }
})();
