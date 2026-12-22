// ============================================================================
//  src/ui/hud.js — Minimal Song-Typeface HUD & Petrification Overlay
//  Owner: @story
//
//  Aesthetic: 冷清、肃穆、孤寂 — restrained ink-wash translucency, hairline
//  silver borders, vertical Song title 广寒, quiet key hints, and progressive
//  procedural frost + stone cracks + heartbeat vignette during Pilgrim Mode.
//  Automatically hidden when ?shot is set (body.shot #ui { display: none }).
// ============================================================================

const VIEW_LABELS = [
  ['hero', '远望'],
  ['city', '晦城'],
  ['stairsBase', '牌坊'],
  ['stairsMid', '登月阶'],
  ['plaza', '月台'],
  ['palace', '广寒宫'],
  ['goddess', '女神'],
  ['sanctum', '月神'],
  ['moon', '寒月'],
];

const QUALITY_LABELS = [
  ['smooth', '流畅'],
  ['balanced', '均衡'],
  ['ultra', '极致'],
];

// Organic pixel-level crystalline frost rime border (R5-P2-01 — zero schematic twigs!)
// Generates realistic frosted-window ice-crystal ridges, irregular feathery rime creep,
// and delicate refractive ice-facet sparkle via fast 2D value-noise FBM + ridged Voronoi.
function drawFrostBorder(canvas) {
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);
  const g = canvas.getContext('2d');
  const img = g.createImageData(w, h);
  const data = img.data;

  // Fast deterministic 2D hash & smooth value noise
  const hash2 = (ix, iy) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => (
    vnoise(x, y) * 0.52 +
    vnoise(x * 2.13 + 7.1, y * 2.13 + 3.4) * 0.28 +
    vnoise(x * 4.41 + 19.3, y * 4.41 + 11.7) * 0.14 +
    vnoise(x * 9.17 + 31.0, y * 9.17 + 23.2) * 0.06
  );
  // Ridged ice-crystal veins (sharp frost grain like real window frost)
  const iceRidge = (x, y) => {
    const n1 = 1.0 - Math.abs(vnoise(x, y) * 2.0 - 1.0);
    const n2 = 1.0 - Math.abs(vnoise(x * 2.4 + 5.2, y * 2.4 - 8.1) * 2.0 - 1.0);
    const n3 = 1.0 - Math.abs(vnoise(x * 5.6 - 12.0, y * 5.6 + 4.7) * 2.0 - 1.0);
    return Math.pow(n1, 2.2) * 0.50 + Math.pow(n2, 2.6) * 0.34 + Math.pow(n3, 3.0) * 0.16;
  };

  for (let py = 0; py < h; py++) {
    const ny = (py / h) * 2.0 - 1.0; // -1..1
    for (let px = 0; px < w; px++) {
      const nx = (px / w) * 2.0 - 1.0;

      // Elliptical edge proximity (corners creep deeper than mid-edges)
      const edgeDist = Math.hypot(nx * 0.94, ny * 1.04);
      const boxEdge = Math.max(Math.abs(nx), Math.abs(ny));
      const baseMask = edgeDist * 0.68 + boxEdge * 0.42;

      // Domain-warped crystalline coordinates for natural feathery frost tongues
      const wx = px * 0.018;
      const wy = py * 0.018;
      const warpX = fbm(wx, wy) * 1.65;
      const warpY = fbm(wx + 11.4, wy + 6.7) * 1.65;

      const creep = fbm(wx * 1.35 + warpX * 0.65, wy * 1.35 + warpY * 0.65);
      const ridge = iceRidge(wx * 2.6 + warpX * 0.9, wy * 2.6 + warpY * 0.9);
      // Sharp crystalline ice-vein needle filaments branching along frost rime edges
      const needle = Math.pow(iceRidge(wx * 6.4 - warpY * 0.75, wy * 6.4 + warpX * 0.75), 1.85);
      const micro = vnoise(px * 0.16 + warpX * 2.0, py * 0.16 + warpY * 2.0);

      // Irregular frosted front edge: soft translucent rime + crisp ice-crystal lace & fine crystalline veins
      const frostField = baseMask + (creep - 0.46) * 0.48 + (ridge - 0.36) * 0.24 + needle * 0.10;
      const haze = Math.max(0, Math.min(1, (frostField - 0.68) / 0.54));
      const crystals = Math.max(0, Math.min(1, (frostField - 0.76) / 0.36)) * (0.40 + 0.46 * ridge + 0.36 * needle);
      const glint = (micro > 0.81 && frostField > 0.77) ? (micro - 0.81) * 4.2 : 0.0;

      const alpha = Math.max(0, Math.min(1, haze * haze * 0.56 + crystals * 0.64 + glint * 0.48));
      const idx = (py * w + px) * 4;
      // Pale glacial silver-blue rime with bright crisp diamond-ice crystal vein highlights
      const bright = Math.min(1, 0.76 + ridge * 0.22 + needle * 0.26 + glint * 0.42);
      data[idx]     = Math.min(255, Math.round(192 + bright * 62));
      data[idx + 1] = Math.min(255, Math.round(215 + bright * 40));
      data[idx + 2] = Math.min(255, Math.round(242 + bright * 13));
      data[idx + 3] = Math.round(alpha * 238);
    }
  }
  g.putImageData(img, 0, 0);
}

// Delicate crystalline ice-vein sparkles along the screen border (shimmers gently during Pilgrim Mode!)
function drawFrostSparkles(canvas) {
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);

  let seed = 9187;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // Hair-thin crystalline frost vein needles reaching softly inward from the frame edge
  for (let i = 0; i < 42; i++) {
    const edge = i % 4;
    let x, y, ang;
    if (edge === 0) { x = rand() * w; y = rand() * 14; ang = Math.PI * 0.5 + (rand() - 0.5) * 0.85; }
    else if (edge === 1) { x = rand() * w; y = h - rand() * 14; ang = -Math.PI * 0.5 + (rand() - 0.5) * 0.85; }
    else if (edge === 2) { x = rand() * 16; y = rand() * h; ang = (rand() - 0.5) * 0.85; }
    else { x = w - rand() * 16; y = rand() * h; ang = Math.PI + (rand() - 0.5) * 0.85; }

    let cx = x, cy = y, ca = ang;
    const segs = 4 + Math.floor(rand() * 5);
    for (let s = 0; s < segs; s++) {
      const len = 7 + rand() * 11;
      ca += (rand() - 0.5) * 0.42;
      const nx = cx + Math.cos(ca) * len;
      const ny = cy + Math.sin(ca) * len;
      const fade = (1 - s / segs) * 0.36;
      g.strokeStyle = `rgba(224, 242, 255, ${fade.toFixed(3)})`;
      g.lineWidth = Math.max(0.45, (1 - s / segs) * 1.15);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(nx, ny); g.stroke();
      // Fine 60-degree hexagonal ice-crystal side barb
      if (rand() < 0.65) {
        const side = rand() < 0.5 ? 1 : -1;
        const ba = ca + side * 1.047;
        const bl = len * (0.38 + rand() * 0.34);
        g.strokeStyle = `rgba(235, 248, 255, ${(fade * 0.72).toFixed(3)})`;
        g.lineWidth = 0.5;
        g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(ba) * bl, ny + Math.sin(ba) * bl); g.stroke();
      }
      cx = nx; cy = ny;
    }
  }

  // Crisp 4-point diamond ice-facet micro-sparkles clustered in the outer frost rim
  for (let i = 0; i < 210; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const nx = (px / w) * 2 - 1;
    const ny = (py / h) * 2 - 1;
    const edgeProx = Math.hypot(nx * 0.94, ny * 1.04) * 0.68 + Math.max(Math.abs(nx), Math.abs(ny)) * 0.42;
    if (edgeProx < 0.74) continue;
    const strength = Math.min(1, (edgeProx - 0.74) / 0.46) * (0.45 + rand() * 0.55);
    const arm = 1.6 + rand() * 3.8;

    const halo = g.createRadialGradient(px, py, 0, px, py, arm * 1.35);
    halo.addColorStop(0.0, `rgba(245, 252, 255, ${(strength * 0.92).toFixed(3)})`);
    halo.addColorStop(0.35, `rgba(196, 232, 255, ${(strength * 0.46).toFixed(3)})`);
    halo.addColorStop(1.0, 'rgba(180, 224, 255, 0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(px, py, arm * 1.35, 0, Math.PI * 2); g.fill();

    g.strokeStyle = `rgba(255, 255, 255, ${(strength * 0.85).toFixed(3)})`;
    g.lineWidth = 0.65;
    g.beginPath();
    g.moveTo(px - arm, py); g.lineTo(px + arm, py);
    g.moveTo(px, py - arm); g.lineTo(px, py + arm);
    g.stroke();
  }
}

// Procedural stone fracture crack veins creeping inward from borders
function drawStoneCracks(canvas) {
  const w = (canvas.width = 960);
  const h = (canvas.height = 540);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);

  let seed = 4729;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  function drawCrack(x, y, angle, steps, width, branchBudget) {
    let cx = x, cy = y, ca = angle;
    for (let s = 0; s < steps; s++) {
      const seg = 11 + rand() * 16;
      ca += (rand() - 0.5) * 0.52;
      const nx = cx + Math.cos(ca) * seg;
      const ny = cy + Math.sin(ca) * seg;
      const taper = (1 - s / steps) * width;

      // Subtle moonlit silver bevel highlight beside dark granite fissure
      g.strokeStyle = 'rgba(215, 232, 255, 0.28)';
      g.lineWidth = taper + 1.1;
      g.beginPath(); g.moveTo(cx + 1, cy + 1); g.lineTo(nx + 1, ny + 1); g.stroke();

      g.strokeStyle = 'rgba(10, 14, 24, 0.78)';
      g.lineWidth = Math.max(0.6, taper);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(nx, ny); g.stroke();

      if (branchBudget > 0 && rand() < 0.28 && s > 1) {
        const fork = ca + (rand() < 0.5 ? 1 : -1) * (0.45 + rand() * 0.55);
        drawCrack(nx, ny, fork, Math.max(3, Math.floor((steps - s) * 0.65)), taper * 0.72, branchBudget - 1);
      }
      cx = nx; cy = ny;
    }
  }

  const origins = [
    [0, 0, 0.65], [w, 0, Math.PI - 0.65], [0, h, -0.65], [w, h, -Math.PI + 0.65],
    [w * 0.24, 0, 1.35], [w * 0.76, 0, 1.78],
    [w * 0.28, h, -1.38], [w * 0.72, h, -1.75],
    [0, h * 0.42, 0.12], [w, h * 0.56, Math.PI - 0.14],
  ];
  for (const [ox, oy, ang] of origins) {
    drawCrack(ox, oy, ang, 12, 2.4, 2);
  }
}

export function createHUD(ctx, handlers) {
  const root = ctx.ui;
  if (!root) {
    return {
      setMode() {},
      setEclipse() {},
      setPetrified() {},
      updatePilgrim() {},
      setTourCaption() {},
      toggleVisible() {},
    };
  }

  // Inject scoped CSS once
  const styleId = 'gh-hud-style';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      .gh-hud {
        position: fixed; inset: 0; pointer-events: none;
        font-family: "Songti SC", "STSong", "Noto Serif SC", "SimSun", serif;
        color: rgba(220, 232, 248, 0.86);
        user-select: none;
        transition: opacity .5s ease;
      }
      .gh-hud.gh-hidden .gh-chrome { opacity: 0; pointer-events: none; }

      /* Fullscreen petrification FX layers */
      .gh-fx-layer {
        position: fixed; inset: 0; width: 100%; height: 100%;
        pointer-events: none; opacity: 0;
        transition: opacity .25s ease;
      }
      .gh-desat {
        background: #808080;
        mix-blend-mode: saturation;
      }
      .gh-vignette {
        background: radial-gradient(ellipse at center,
          rgba(12, 22, 42, 0) 38%,
          rgba(16, 28, 52, 0.45) 78%,
          rgba(170, 208, 245, 0.34) 100%);
      }
      .gh-frost { mix-blend-mode: screen; transform-origin: center; }
      .gh-frost-sparkle { mix-blend-mode: screen; transform-origin: center; transition: opacity .12s linear; }
      .gh-cracks { mix-blend-mode: normal; }

      /* Vertical classical title — top right */
      .gh-title-block {
        position: fixed; top: 34px; right: 34px;
        display: flex; flex-direction: row-reverse; align-items: flex-start; gap: 10px;
        pointer-events: none;
        text-shadow: 0 2px 18px rgba(4, 10, 24, 0.85);
      }
      .gh-title-main {
        writing-mode: vertical-rl;
        font-size: 32px; letter-spacing: 0.38em; font-weight: 400;
        color: rgba(235, 244, 255, 0.92);
        line-height: 1;
      }
      .gh-title-rule {
        width: 1px; height: 68px; margin-top: 4px;
        background: linear-gradient(to bottom, rgba(200,224,255,0.55), rgba(200,224,255,0.04));
      }
      .gh-title-sub {
        writing-mode: vertical-rl;
        font-size: 12px; letter-spacing: 0.42em;
        color: rgba(186, 206, 232, 0.62);
        padding-top: 4px;
      }

      /* Quiet bottom-left mode controls & key hints */
      .gh-controls {
        position: fixed; left: 28px; bottom: 26px;
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        pointer-events: auto;
      }
      .gh-btn {
        appearance: none; background: rgba(8, 14, 28, 0.42);
        border: 1px solid rgba(190, 214, 245, 0.20);
        color: rgba(214, 228, 248, 0.82);
        font-family: inherit; font-size: 13px; letter-spacing: 0.16em;
        padding: 6px 13px; border-radius: 2px; cursor: pointer;
        backdrop-filter: blur(6px);
        transition: border-color .25s, color .25s, background .25s;
        display: inline-flex; align-items: center; gap: 7px;
      }
      .gh-btn:hover {
        border-color: rgba(215, 236, 255, 0.55);
        color: #f0f6ff;
        background: rgba(18, 30, 54, 0.62);
      }
      .gh-btn.active {
        border-color: rgba(195, 226, 255, 0.72);
        background: rgba(34, 58, 96, 0.56);
        color: #f4f9ff;
        box-shadow: 0 0 18px rgba(160, 208, 255, 0.16);
      }
      .gh-btn.eclipse-active {
        border-color: rgba(235, 112, 82, 0.74);
        background: rgba(68, 18, 18, 0.60);
        color: #ffdfd4;
        box-shadow: 0 0 18px rgba(215, 72, 46, 0.24);
      }
      .gh-key {
        font-size: 10px; letter-spacing: 0.06em; opacity: 0.58;
        border: 1px solid rgba(200, 222, 248, 0.25);
        padding: 1px 4px; border-radius: 2px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }

      /* Sleek segmented performance quality pill (流畅 / 均衡 / 极致) */
      .gh-quality {
        display: inline-flex; align-items: center; gap: 2px;
        background: rgba(8, 14, 28, 0.42);
        border: 1px solid rgba(190, 214, 245, 0.20);
        padding: 3px 4px; border-radius: 2px;
        backdrop-filter: blur(6px);
      }
      .gh-qual-btn {
        appearance: none; background: transparent; border: 1px solid transparent;
        color: rgba(192, 210, 236, 0.62);
        font-family: inherit; font-size: 11px; letter-spacing: 0.14em;
        padding: 3px 7px; border-radius: 2px; cursor: pointer;
        transition: color .2s, background .2s, border-color .2s;
      }
      .gh-qual-btn:hover { color: rgba(238, 246, 255, 0.92); }
      .gh-qual-btn.active {
        color: #f4f9ff;
        background: rgba(34, 58, 96, 0.58);
        border-color: rgba(195, 226, 255, 0.48);
      }

      /* Quiet bottom-right view presets */
      .gh-views {
        position: fixed; right: 28px; bottom: 26px;
        display: flex; align-items: center; gap: 2px;
        pointer-events: auto;
        background: rgba(7, 13, 26, 0.36);
        border: 1px solid rgba(185, 210, 242, 0.14);
        padding: 4px 6px; border-radius: 2px;
        backdrop-filter: blur(5px);
      }
      .gh-view-btn {
        appearance: none; background: transparent; border: none;
        color: rgba(192, 210, 236, 0.62);
        font-family: inherit; font-size: 12px; letter-spacing: 0.12em;
        padding: 4px 8px; cursor: pointer;
        transition: color .2s;
      }
      .gh-view-btn:hover, .gh-view-btn.active {
        color: rgba(238, 246, 255, 0.96);
      }

      /* Poetic chapter subtitle during cinematic tour */
      .gh-tour-caption {
        position: fixed; left: 50%; bottom: 86px; transform: translateX(-50%);
        text-align: center; pointer-events: none;
        opacity: 0; transition: opacity .9s ease;
        text-shadow: 0 2px 16px rgba(4, 9, 20, 0.92);
      }
      .gh-tour-caption.show { opacity: 1; }
      .gh-tour-title {
        font-size: 20px; letter-spacing: 0.45em; padding-left: 0.45em;
        color: rgba(234, 244, 255, 0.9);
      }
      .gh-tour-sub {
        margin-top: 6px; font-size: 12px; letter-spacing: 0.32em; padding-left: 0.32em;
        color: rgba(184, 206, 234, 0.66);
      }

      /* Pilgrim subtle exposure indicator — top-left */
      .gh-pilgrim-status {
        position: fixed; top: 28px; left: 28px;
        display: flex; align-items: center; gap: 14px;
        padding: 9px 16px 9px 11px; border-radius: 3px;
        background: rgba(6, 10, 20, 0.56);
        border: 1px solid rgba(190, 214, 245, 0.18);
        backdrop-filter: blur(6px);
        opacity: 0; pointer-events: none;
        transition: opacity .45s ease;
      }
      .gh-pilgrim-status.show { opacity: 1; }
      .gh-lunar-ring { width: 44px; height: 44px; overflow: visible; }
      .gh-lunar-ring circle { fill: none; stroke-linecap: round; }
      .gh-lunar-track { stroke: rgba(190, 214, 245, 0.18); stroke-width: 1.5; }
      .gh-lunar-arc {
        stroke: #cfe7ff; stroke-width: 2;
        transform: rotate(-90deg); transform-origin: 22px 22px;
        transition: stroke .35s;
      }
      .gh-pilgrim-text { line-height: 1.55; text-shadow: 0 1px 10px rgba(4, 10, 22, 0.9); }
      .gh-pilgrim-state { font-size: 14px; letter-spacing: 0.24em; }
      .gh-pilgrim-state.safe { color: rgba(255, 198, 138, 0.88); }
      .gh-pilgrim-state.lit  { color: rgba(212, 234, 255, 0.95); }
      .gh-pilgrim-state.eclipse { color: rgba(246, 162, 126, 0.95); }
      .gh-pilgrim-hint { font-size: 11px; letter-spacing: 0.14em; color: rgba(180, 200, 228, 0.62); }

      /* Quiet poetic Lunar Eclipse announcement banner — top center */
      .gh-eclipse-toast {
        position: fixed; left: 50%; top: 34px;
        transform: translateX(-50%) translateY(-6px);
        text-align: center; pointer-events: none;
        padding: 10px 26px; border-radius: 3px;
        background: radial-gradient(ellipse at center, rgba(16, 4, 6, 0.64) 0%, rgba(16, 4, 6, 0) 78%);
        opacity: 0; transition: opacity .95s ease, transform .95s ease;
        text-shadow: 0 2px 14px rgba(4, 1, 2, 0.98), 0 0 26px rgba(10, 2, 4, 0.95);
      }
      .gh-eclipse-toast.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
      .gh-eclipse-title {
        font-size: 20px; letter-spacing: 0.46em; padding-left: 0.46em;
        color: rgba(255, 214, 198, 0.94);
      }
      .gh-eclipse-sub {
        margin-top: 6px; font-size: 12px; letter-spacing: 0.30em; padding-left: 0.30em;
        color: rgba(234, 158, 132, 0.78);
      }
      .gh-eclipse-toast.restored .gh-eclipse-title { color: rgba(226, 240, 255, 0.92); }
      .gh-eclipse-toast.restored .gh-eclipse-sub { color: rgba(180, 206, 236, 0.72); }

      /* Petrification climax epigraph */
      .gh-petrified-card {
        position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
        text-align: center; opacity: 0; pointer-events: none;
        transition: opacity 0.2s ease;
        text-shadow: 0 3px 28px rgba(4, 9, 20, 0.95);
      }
      .gh-petrified-card.show {
        opacity: 1; pointer-events: auto;
        transition: opacity 1.8s ease;
      }
      .gh-petrified-verse {
        font-size: 28px; letter-spacing: 0.48em; padding-left: 0.48em;
        color: rgba(235, 244, 255, 0.92);
      }
      .gh-petrified-sub {
        margin-top: 12px; font-size: 13px; letter-spacing: 0.28em;
        color: rgba(186, 208, 234, 0.72);
      }
      .gh-petrified-actions {
        margin-top: 26px; display: inline-flex; gap: 14px;
      }

      @media (max-width: 820px) {
        .gh-views { display: none; }
        .gh-title-main { font-size: 24px; }
      }
    `;
    document.head.appendChild(style);
  }

  // Build DOM inside #ui
  const wrap = document.createElement('div');
  wrap.className = 'gh-hud';

  // Petrification FX layers
  const desatEl = document.createElement('div');
  desatEl.className = 'gh-fx-layer gh-desat';

  const vignetteEl = document.createElement('div');
  vignetteEl.className = 'gh-fx-layer gh-vignette';

  const frostCanvas = document.createElement('canvas');
  frostCanvas.className = 'gh-fx-layer gh-frost';

  const frostSparkleCanvas = document.createElement('canvas');
  frostSparkleCanvas.className = 'gh-fx-layer gh-frost-sparkle';

  const cracksCanvas = document.createElement('canvas');
  cracksCanvas.className = 'gh-fx-layer gh-cracks';

  if (!ctx.params.has('shot')) {
    drawFrostBorder(frostCanvas);
    drawFrostSparkles(frostSparkleCanvas);
    drawStoneCracks(cracksCanvas);
  }

  wrap.append(desatEl, vignetteEl, frostCanvas, frostSparkleCanvas, cracksCanvas);

  // Vertical title (top-right)
  const titleBlock = document.createElement('div');
  titleBlock.className = 'gh-title-block gh-chrome';
  titleBlock.innerHTML = `
    <div class="gh-title-main">广寒</div>
    <div class="gh-title-rule"></div>
    <div class="gh-title-sub">月下宫殿</div>
  `;
  wrap.appendChild(titleBlock);

  // Pilgrim lunar exposure indicator (top-left)
  const RING_R = 18;
  const RING_C = 2 * Math.PI * RING_R;
  const pilgrimStatus = document.createElement('div');
  pilgrimStatus.className = 'gh-pilgrim-status';
  pilgrimStatus.innerHTML = `
    <svg class="gh-lunar-ring" viewBox="0 0 44 44">
      <circle class="gh-lunar-track" cx="22" cy="22" r="${RING_R}" />
      <circle class="gh-lunar-arc" cx="22" cy="22" r="${RING_R}"
        stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}" />
    </svg>
    <div class="gh-pilgrim-text">
      <div class="gh-pilgrim-state safe">影中 · 暂安</div>
      <div class="gh-pilgrim-hint">WASD 行走 · 点击锁定视角 · ESC 退出</div>
    </div>
  `;
  const lunarArc = pilgrimStatus.querySelector('.gh-lunar-arc');
  const pilgrimStateEl = pilgrimStatus.querySelector('.gh-pilgrim-state');
  const pilgrimHintEl = pilgrimStatus.querySelector('.gh-pilgrim-hint');
  wrap.appendChild(pilgrimStatus);

  // Quiet Lunar Eclipse poetic toast (top-center, hidden on ?shot or H)
  const eclipseToast = document.createElement('div');
  eclipseToast.className = 'gh-eclipse-toast gh-chrome';
  eclipseToast.innerHTML = `<div class="gh-eclipse-title"></div><div class="gh-eclipse-sub"></div>`;
  const eclipseTitleEl = eclipseToast.querySelector('.gh-eclipse-title');
  const eclipseSubEl = eclipseToast.querySelector('.gh-eclipse-sub');
  wrap.appendChild(eclipseToast);

  // Tour poetic subtitle (bottom-center)
  const tourCaption = document.createElement('div');
  tourCaption.className = 'gh-tour-caption gh-chrome';
  tourCaption.innerHTML = `<div class="gh-tour-title"></div><div class="gh-tour-sub"></div>`;
  const tourTitleEl = tourCaption.querySelector('.gh-tour-title');
  const tourSubEl = tourCaption.querySelector('.gh-tour-sub');
  wrap.appendChild(tourCaption);

  // Petrification climax card
  const petrifiedCard = document.createElement('div');
  petrifiedCard.className = 'gh-petrified-card';
  petrifiedCard.innerHTML = `
    <div class="gh-petrified-verse">月满一分 · 化为寒石</div>
    <div class="gh-petrified-sub">阶上又多一尊望月之人</div>
    <div class="gh-petrified-actions">
      <button class="gh-btn" data-act="restart"><span class="gh-key">R</span>再登月阶</button>
      <button class="gh-btn" data-act="exit"><span class="gh-key">ESC</span>自由观览</button>
    </div>
  `;
  petrifiedCard.querySelector('[data-act="restart"]').addEventListener('click', () => handlers.onRestartPilgrim?.());
  petrifiedCard.querySelector('[data-act="exit"]').addEventListener('click', () => handlers.onExitPilgrim?.());
  wrap.appendChild(petrifiedCard);

  // Bottom-left mode bar
  const controlsBar = document.createElement('div');
  controlsBar.className = 'gh-controls gh-chrome';

  const btnPilgrim = document.createElement('button');
  btnPilgrim.className = 'gh-btn';
  btnPilgrim.innerHTML = `<span class="gh-key">P</span>朝圣`;
  btnPilgrim.addEventListener('click', () => handlers.onTogglePilgrim?.());

  const btnTour = document.createElement('button');
  btnTour.className = 'gh-btn';
  btnTour.innerHTML = `<span class="gh-key">T</span>巡游`;
  btnTour.addEventListener('click', () => handlers.onToggleTour?.());

  const btnEclipse = document.createElement('button');
  btnEclipse.className = 'gh-btn';
  btnEclipse.innerHTML = `<span class="gh-key">E</span>月蚀`;
  btnEclipse.addEventListener('click', () => handlers.onToggleEclipse?.());

  const btnHide = document.createElement('button');
  btnHide.className = 'gh-btn';
  btnHide.innerHTML = `<span class="gh-key">H</span>藏境`;
  btnHide.addEventListener('click', () => toggleVisible());

  // Compact segmented performance quality selector (流畅 / 均衡 / 极致)
  const qualityBar = document.createElement('div');
  qualityBar.className = 'gh-quality';
  qualityBar.title = '画质与帧率档位';
  const qualityButtons = new Map();
  for (const [id, label] of QUALITY_LABELS) {
    const qb = document.createElement('button');
    qb.className = 'gh-qual-btn';
    qb.textContent = label;
    qb.addEventListener('click', () => ctx.setQuality?.(id));
    qualityBar.appendChild(qb);
    qualityButtons.set(id, qb);
  }
  function setActiveQuality(id) {
    for (const [k, btn] of qualityButtons) {
      btn.classList.toggle('active', k === id);
    }
  }
  setActiveQuality(ctx.quality || 'balanced');
  ctx.events?.addEventListener?.('quality', (e) => {
    const qid = typeof e.detail === 'string' ? e.detail : e.detail?.id;
    if (qid) setActiveQuality(qid);
  });

  controlsBar.append(btnPilgrim, btnTour, btnEclipse, btnHide, qualityBar);
  wrap.appendChild(controlsBar);

  // Bottom-right quiet view links
  const viewsBar = document.createElement('div');
  viewsBar.className = 'gh-views gh-chrome';
  const viewButtons = new Map();
  for (const [key, label] of VIEW_LABELS) {
    const b = document.createElement('button');
    b.className = 'gh-view-btn';
    b.textContent = label;
    b.addEventListener('click', () => handlers.onSelectView?.(key));
    viewsBar.appendChild(b);
    viewButtons.set(key, b);
  }
  wrap.appendChild(viewsBar);

  root.innerHTML = '';
  root.appendChild(wrap);

  let hidden = false;
  function toggleVisible(force) {
    hidden = typeof force === 'boolean' ? force : !hidden;
    wrap.classList.toggle('gh-hidden', hidden);
  }

  function setActiveView(name) {
    for (const [k, btn] of viewButtons) {
      btn.classList.toggle('active', k === name);
    }
  }
  setActiveView(ctx.params.get('view') || 'hero');
  ctx.events?.addEventListener?.('view', (e) => setActiveView(e.detail));

  function setMode(mode) {
    btnPilgrim.classList.toggle('active', mode === 'pilgrim');
    btnTour.classList.toggle('active', mode === 'tour');
    if (mode !== 'tour') tourCaption.classList.remove('show');
    if (mode !== 'pilgrim') {
      pilgrimStatus.classList.remove('show');
      desatEl.style.opacity = '0';
      vignetteEl.style.opacity = '0';
      frostCanvas.style.opacity = '0';
      frostSparkleCanvas.style.opacity = '0';
      cracksCanvas.style.opacity = '0';
    }
  }

  let eclipseToastTimer = null;
  function setEclipse(active, announce = false) {
    const isEclipse = Boolean(active);
    btnEclipse.classList.toggle('eclipse-active', isEclipse);
    btnEclipse.innerHTML = isEclipse
      ? `<span class="gh-key">E</span>血月`
      : `<span class="gh-key">E</span>月蚀`;

    if (announce && !ctx.params.has('shot')) {
      eclipseToast.classList.toggle('restored', !isEclipse);
      if (isEclipse) {
        eclipseTitleEl.textContent = '月蚀 · 血月降临';
        eclipseSubEl.textContent = '暗城之人唯一可直视天阶之时';
      } else {
        eclipseTitleEl.textContent = '月蚀已褪 · 复归寒华';
        eclipseSubEl.textContent = '清辉重临 · 石化之咒再启';
      }
      eclipseToast.classList.add('show');
      clearTimeout(eclipseToastTimer);
      eclipseToastTimer = setTimeout(() => {
        eclipseToast.classList.remove('show');
      }, 4200);
    }
  }

  function setTourCaption(title, sub) {
    if (!title) {
      tourCaption.classList.remove('show');
      return;
    }
    tourTitleEl.textContent = title;
    tourSubEl.textContent = sub || '';
    tourCaption.classList.add('show');
  }

  function setPetrified(isPetrified, count = 1) {
    if (isPetrified && count > 1) {
      const subEl = petrifiedCard.querySelector('.gh-petrified-sub');
      if (subEl) subEl.textContent = `阶上已添第 ${count} 尊你的石像 · 仍朝着月亮`;
    }
    petrifiedCard.classList.toggle('show', Boolean(isPetrified));
  }

  function updatePilgrim({
    active,
    moonlit,
    eclipsePaused = false,
    exposure = 0,
    ratio = 0,
    pulse = 0,
    time = 0,
    petrified = false,
    pointerLocked = false,
  }) {
    if (!active) {
      pilgrimStatus.classList.remove('show');
      desatEl.style.opacity = '0';
      vignetteEl.style.opacity = '0';
      frostCanvas.style.opacity = '0';
      frostSparkleCanvas.style.opacity = '0';
      cracksCanvas.style.opacity = '0';
      return;
    }

    pilgrimStatus.classList.toggle('show', !petrified);

    // Smooth desaturation without harsh canvas CSS filter stacking
    const desatOpacity = petrified ? 0.78 : Math.min(0.76, Math.max(0, (ratio - 0.16) / 0.82) * 0.76);
    desatEl.style.opacity = desatOpacity.toFixed(3);

    // Subtle lunar arc fill
    const offset = RING_C * (1 - Math.max(0, Math.min(1, ratio)));
    lunarArc.setAttribute('stroke-dashoffset', offset.toFixed(2));
    lunarArc.style.stroke = eclipsePaused ? '#e87a58' : (moonlit ? '#d8eeff' : '#e6a86a');

    const sec = Math.floor(exposure);
    if (eclipsePaused) {
      pilgrimStateEl.className = 'gh-pilgrim-state eclipse';
      pilgrimStateEl.textContent = sec > 0 ? `月蚀掩华 · 石化暂歇 (${sec}s)` : '月蚀掩华 · 石化暂歇';
    } else if (moonlit) {
      pilgrimStateEl.className = 'gh-pilgrim-state lit';
      pilgrimStateEl.textContent = sec > 0 ? `月照 · ${sec}s / 60s` : '月照 · 寒侵';
    } else {
      pilgrimStateEl.className = 'gh-pilgrim-state safe';
      pilgrimStateEl.textContent = sec > 0 ? `影中 · 寒退 (${sec}s)` : '影中 · 暂安';
    }

    if (eclipsePaused) {
      pilgrimHintEl.textContent = '暗城之人唯一可直视天阶之时 · 按 E 复归满月';
    } else {
      pilgrimHintEl.textContent = pointerLocked
        ? 'WASD 登阶 · Shift 疾行 · E 月蚀 · ESC 释鼠/退出'
        : 'WASD 登阶 · 点击画面锁定视角（或拖拽） · E 月蚀 · P 退出';
    }

    // Progressive frost creeping inward from screen edges + heartbeat pulse
    const frostOpacity = petrified
      ? 0.85
      : Math.min(0.95, Math.pow(ratio, 0.85) * 0.92 + pulse * 0.14 * ratio);
    const frostScale = 1.12 - ratio * 0.12 - pulse * 0.014 * ratio;
    frostCanvas.style.opacity = frostOpacity.toFixed(3);
    frostCanvas.style.transform = `scale(${frostScale.toFixed(4)})`;

    // Crystalline vein micro-sparkles shimmering softly across the encroaching frost
    const sparkleRamp = petrified ? 0.62 : Math.max(0, (ratio - 0.05) / 0.95);
    const shimmer = 0.56 + 0.44 * (0.5 + 0.5 * Math.sin(time * 2.8)) * (0.68 + 0.32 * Math.cos(time * 4.7));
    const eclipseCalm = eclipsePaused ? 0.52 : 1.0;
    const sparkleOpacity = Math.min(0.92, sparkleRamp * (0.76 + pulse * 0.24) * shimmer * eclipseCalm);
    frostSparkleCanvas.style.opacity = sparkleOpacity.toFixed(3);
    frostSparkleCanvas.style.transform = `scale(${frostScale.toFixed(4)})`;

    // Heartbeat & cold vignette
    const vigOpacity = petrified
      ? 0.85
      : Math.min(1.0, ratio * 0.72 + pulse * 0.28 * Math.max(0, ratio - 0.15));
    vignetteEl.style.opacity = vigOpacity.toFixed(3);

    // Stone fracture cracks emerge past ~42% exposure
    const crackT = Math.max(0, Math.min(1, (ratio - 0.42) / 0.56));
    const crackOpacity = petrified ? 0.88 : Math.pow(crackT, 1.15) * 0.9;
    cracksCanvas.style.opacity = crackOpacity.toFixed(3);
  }

  return {
    setMode,
    setEclipse,
    setPetrified,
    updatePilgrim,
    setTourCaption,
    toggleVisible,
  };
}
