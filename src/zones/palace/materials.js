// ============================================================================
//  src/zones/palace/materials.js — Authentic Moonlit Tang/Nara Palette for 广寒宫:
//    • White jade marble (汉白玉) + dragon-carved 御路 relief
//    • Dusty weathered Tang cinnabar timber (#5e3434 chalky grey-violet in moonlight)
//    • Muted 青绿彩画 (mineral dark teal-green + hair-thin desaturated gold borders)
//      for layered 斗拱 bracket sets
//    • Off-white chalky Tang plaster (白壁)
//    • Faint silver-white (#cfdcff) translucent rice-paper lattice screens with
//      mullion shadows & subtle parchment panel variation (never neon blue)
//    • Blue-black glazed ceramic roof tiles with thin 筒瓦 moon-glaze highlight
//      lines & rim-lit curved ridges/翼角 tips (bloom-safe!)
//    • Classical right-to-left "宮 寒 廣" plaque (front-only, un-mirrored)
//    • Dark un-emissive cathedral sanctuary interior materials
// ============================================================================
import * as THREE from 'three';
import { publicUrl } from '../../config/publicUrl.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeTex(canvas, { repeatX = 1, repeatY = 1, srgb = true, aniso = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

// ---- 1. White Jade Marble (汉白玉) ------------------------------------------
function createMarbleTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const cCtx = col.getContext('2d');
  const bCtx = bump.getContext('2d');
  const rng = mulberry32(104729);

  cCtx.fillStyle = '#dfe6ee';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rng() * size, y = rng() * size;
    const r = 10 + rng() * 54;
    const g = cCtx.createRadialGradient(x, y, 0, x, y, r);
    const cool = rng() > 0.5 ? 'rgba(182, 198, 220, 0.09)' : 'rgba(246, 249, 255, 0.11)';
    g.addColorStop(0, cool);
    g.addColorStop(1, 'rgba(220,230,242,0)');
    cCtx.fillStyle = g;
    cCtx.beginPath(); cCtx.arc(x, y, r, 0, Math.PI * 2); cCtx.fill();
  }

  for (let v = 0; v < 26; v++) {
    let x = rng() * size, y = rng() * size;
    let ang = rng() * Math.PI * 2;
    cCtx.strokeStyle = `rgba(145, 162, 188, ${0.07 + rng() * 0.11})`;
    cCtx.lineWidth = 0.6 + rng() * 1.8;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    for (let s = 0; s < 18; s++) {
      ang += (rng() - 0.5) * 0.7;
      x += Math.cos(ang) * 14;
      y += Math.sin(ang) * 14;
      cCtx.lineTo(x, y);
    }
    cCtx.stroke();
  }

  const rows = 4;
  const rowH = size / rows;
  cCtx.strokeStyle = 'rgba(92, 108, 130, 0.34)';
  cCtx.lineWidth = 2;
  bCtx.strokeStyle = '#555555';
  bCtx.lineWidth = 3;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    cCtx.beginPath(); cCtx.moveTo(0, y); cCtx.lineTo(size, y); cCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();
    const cols = 2;
    const offset = (r % 2) * (size / (cols * 2));
    for (let k = 0; k < cols; k++) {
      const x = (k * (size / cols) + offset) % size;
      cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x, y + rowH); cCtx.stroke();
      bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x, y + rowH); bCtx.stroke();
      const shade = (rng() - 0.5) * 14;
      cCtx.fillStyle = shade > 0
        ? `rgba(245,250,255,${shade / 255})`
        : `rgba(120,138,162,${-shade / 255})`;
      cCtx.fillRect(x + 2, y + 2, size / cols - 4, rowH - 4);
    }
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

// ---- 2. Carved Marble Relief (须弥座束腰 / 汉白玉栏板) -----------------------
function createCarvedMarbleTextures() {
  const w = 512, h = 256;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');

  c.fillStyle = '#dce4ee'; c.fillRect(0, 0, w, h);
  b.fillStyle = '#909090'; b.fillRect(0, 0, w, h);

  c.strokeStyle = '#9aa8bc'; c.lineWidth = 10; c.strokeRect(14, 14, w - 28, h - 28);
  b.strokeStyle = '#f2f2f2'; b.lineWidth = 10; b.strokeRect(14, 14, w - 28, h - 28);
  c.fillStyle = '#bcc8d8'; c.fillRect(26, 26, w - 52, h - 52);
  b.fillStyle = '#4a4a4a'; b.fillRect(26, 26, w - 52, h - 52);

  const drawScroll = (ctx, stroke, lw) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    const cx = w / 2, cy = h / 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 34, cy + Math.sin(a) * 26, 24, 12, a, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.stroke();
    for (const s of [-1, 1]) {
      for (const dx of [108, 178]) {
        const px = cx + s * dx;
        ctx.beginPath(); ctx.arc(px, cy, 32, 0, Math.PI * 1.55); ctx.stroke();
        ctx.beginPath(); ctx.arc(px - s * 14, cy - 16, 18, 0, Math.PI * 1.4); ctx.stroke();
        ctx.beginPath(); ctx.arc(px + s * 12, cy + 18, 15, 0, Math.PI * 1.4); ctx.stroke();
      }
    }
  };
  drawScroll(c, '#eef3fa', 7);
  drawScroll(c, '#8b99ae', 2);
  drawScroll(b, '#ffffff', 9);

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

// ---- Helper: Sobel height-to-tangent-normal converter for crisp stone reliefs ----
function heightCanvasToNormalCanvas(heightCanvas, strength = 2.6) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const outCanvas = makeCanvas(w, h);
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const lum = (x, y) => {
    const cx = x < 0 ? 0 : (x >= w ? w - 1 : x);
    const cy = y < 0 ? 0 : (y >= h ? h - 1 : y);
    return src[(cy * w + cx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = lum(x - 1, y - 1), t = lum(x, y - 1), tr = lum(x + 1, y - 1);
      const l  = lum(x - 1, y),                        r  = lum(x + 1, y);
      const bl = lum(x - 1, y + 1), b = lum(x, y + 1), br = lum(x + 1, y + 1);
      const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength;
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      dst[idx]     = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((( dy * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((( dz * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

// ---- 3. High-Res Carved Hanbaiyu Dragon Ramp (丹陛御路, 1024×2048 + Normal Map!) ----
function createDragonRampTextures() {
  const w = 1024, h = 2048;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rng = mulberry32(88421);

  // Clean luminous Hanbaiyu marble slab ground (matches podium stairs & terrace seamlessly!)
  c.fillStyle = '#dde4ee'; c.fillRect(0, 0, w, h);
  b.fillStyle = '#3c3c3c'; b.fillRect(0, 0, w, h);

  // Subtle pale marble veining across slab
  for (let i = 0; i < 240; i++) {
    const vx = rng() * w, vy = rng() * h, vr = 24 + rng() * 90;
    const g = c.createRadialGradient(vx, vy, 0, vx, vy, vr);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(248,252,255,0.10)' : 'rgba(176,192,216,0.08)');
    g.addColorStop(1, 'rgba(220,230,242,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(vx, vy, vr, 0, Math.PI * 2); c.fill();
  }

  // Double-stepped carved stone outer border & key-fret (回纹) frame
  c.strokeStyle = '#f0f5fc'; c.lineWidth = 44; c.strokeRect(36, 36, w - 72, h - 72);
  b.strokeStyle = '#dcdcdc'; b.lineWidth = 44; b.strokeRect(36, 36, w - 72, h - 72);
  c.strokeStyle = '#9aa9be'; c.lineWidth = 10; c.strokeRect(72, 72, w - 144, h - 144);
  b.strokeStyle = '#242424'; b.lineWidth = 12; b.strokeRect(72, 72, w - 144, h - 144);
  c.strokeStyle = '#eef4fb'; c.lineWidth = 12; c.strokeRect(88, 88, w - 176, h - 176);
  b.strokeStyle = '#c8c8c8'; b.lineWidth = 14; b.strokeRect(88, 88, w - 176, h - 176);

  // Carved key-fret (回纹) meander lugs around entire perimeter
  c.strokeStyle = '#9aa8bd'; c.lineWidth = 4;
  b.strokeStyle = '#f2f2f2'; b.lineWidth = 6;
  for (let y = 96; y < h - 96; y += 56) {
    for (const x of [24, w - 56]) {
      c.strokeRect(x, y, 32, 34); c.strokeRect(x + 8, y + 8, 16, 18);
      b.strokeRect(x, y, 32, 34); b.strokeRect(x + 8, y + 8, 16, 18);
    }
  }
  for (let x = 96; x < w - 96; x += 56) {
    for (const y of [24, h - 56]) {
      c.strokeRect(x, y, 34, 32); c.strokeRect(x + 8, y + 8, 18, 16);
      b.strokeRect(x, y, 34, 32); b.strokeRect(x + 8, y + 8, 18, 16);
    }
  }

  // Helper: draw authentic carved Chinese ruyi cloud scroll cluster (祥云 — graceful linked spirals!)
  const drawRuyiCloud = (ctx, cx, cy, sc, flip, fill, stroke, shadowMode) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip * sc, sc);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = fill; ctx.strokeStyle = stroke;
    ctx.lineWidth = shadowMode ? 12 : 7;
    // Main cloud lobe trio
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.arc(46, -14, 30, 0, Math.PI * 2);
    ctx.arc(-44, 14, 28, 0, Math.PI * 2);
    ctx.fill();
    // Trailing S-scroll cloud ribbon tail
    ctx.beginPath();
    ctx.moveTo(64, -8);
    ctx.bezierCurveTo(110, -28, 130, 26, 86, 36);
    ctx.bezierCurveTo(54, 42, 46, 16, 70, 12);
    ctx.stroke();
    // Inner carved spiral groove
    ctx.lineWidth = shadowMode ? 9 : 5;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0.3, Math.PI * 1.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(46, -14, 15, 0.1, Math.PI * 1.65); ctx.stroke();
    ctx.restore();
  };

  const drawRelief = (ctx, fill, stroke, shadowMode) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. BOTTOM: LAYERED 海水江崖 SURGING WAVES & TRIPLE SACRED PEAKS (y = 1600..1940)
    ctx.strokeStyle = stroke;
    ctx.lineWidth = shadowMode ? 16 : 9;
    for (let row = 0; row < 6; row++) {
      const yy = h - 115 - row * 48;
      const offset = (row % 2) * 52;
      for (let x = 96 - offset; x < w - 96; x += 104) {
        ctx.fillStyle = fill;
        ctx.beginPath(); ctx.arc(x + 52, yy, 52, Math.PI, 0); ctx.fill(); ctx.stroke();
        // Concentric inner carved wave arc
        ctx.lineWidth = shadowMode ? 10 : 5;
        ctx.beginPath(); ctx.arc(x + 52, yy, 32, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        ctx.lineWidth = shadowMode ? 16 : 9;
      }
    }
    // Triple sculpted rounded sacred peaks (三山) rising from waves
    ctx.fillStyle = fill;
    ctx.lineWidth = shadowMode ? 14 : 8;
    const peaks = [
      [w * 0.5, h - 385, 88, 150],
      [w * 0.5 - 134, h - 310, 72, 108],
      [w * 0.5 + 134, h - 310, 72, 108],
    ];
    for (const [px, py, rx, ry] of peaks) {
      ctx.beginPath();
      ctx.ellipse(px, py + ry * 0.35, rx, ry, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Carved rock vertical striation lines
      ctx.lineWidth = shadowMode ? 9 : 4;
      for (const ox of [-rx * 0.35, 0, rx * 0.35]) {
        ctx.beginPath();
        ctx.moveTo(px + ox, py - ry * 0.35);
        ctx.lineTo(px + ox * 1.15, py + ry * 0.32);
        ctx.stroke();
      }
      ctx.lineWidth = shadowMode ? 14 : 8;
    }

    // 2. GRACEFUL SYMMETRICAL 祥云 CLOUD SCROLLS framing the entire relief field
    const cloudSpots = [
      [230, 300, 0.95,  1], [w - 230, 300, 0.95, -1],
      [210, 680, 1.10,  1], [w - 210, 740, 1.10, -1],
      [225, 1120, 1.05, 1], [w - 225, 1180, 1.05, -1],
      [235, 1490, 0.92, 1], [w - 235, 1460, 0.92, -1],
    ];
    for (const [cx, cy, sc, fl] of cloudSpots) {
      drawRuyiCloud(ctx, cx, cy, sc, fl, fill, stroke, shadowMode);
    }

    // 3. TOP: AUTHENTIC CARVED IMPERIAL FULL-MOON PEARL MEDALLION (宝珠 / 捧月, y = 265)
    //    Concentric carved stone halo rings + delicate lotus-petal collar + 3 sweeping upward cloud wisps (ZERO spider legs!)
    const mx = w * 0.5, my = 270;
    // Outer concentric carved cloud halo rings
    ctx.strokeStyle = stroke;
    ctx.lineWidth = shadowMode ? 12 : 6;
    ctx.beginPath(); ctx.arc(mx, my, 108, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(mx, my, 82, 0, Math.PI * 2); ctx.stroke();
    // 12 delicate carved lotus-petal scallops around the pearl ring
    ctx.fillStyle = fill;
    ctx.lineWidth = shadowMode ? 8 : 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(mx + Math.cos(a) * 94, my + Math.sin(a) * 94);
      ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Smooth luminous carved central Moon Pearl disc
    ctx.fillStyle = fill;
    ctx.lineWidth = shadowMode ? 12 : 6;
    ctx.beginPath(); ctx.arc(mx, my, 64, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Delicate inner concentric moon-ring groove
    ctx.lineWidth = shadowMode ? 6 : 3;
    ctx.beginPath(); ctx.arc(mx, my, 42, 0, Math.PI * 2); ctx.stroke();

    // 4. COILED ASCENDING IMPERIAL TANG DRAGON (y = 460 -> 1580)
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const t = i / 64;
      const py = 460 + t * 1120;
      const px = w * 0.5 + Math.sin(t * Math.PI * 3.15) * (225 * (1 - 0.18 * t));
      const rad = 52 * (0.45 + 0.65 * Math.sin(Math.min(1, (1 - t) * 1.15) * Math.PI * 0.85));
      pts.push([px, py, rad]);
    }
    // Sculpted sinuous body outline + tapered volume
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0, r0] = pts[i];
      const [x1, y1] = pts[i + 1];
      ctx.strokeStyle = fill;
      ctx.lineWidth = r0 * (shadowMode ? 2.15 : 1.92);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    // Crisp overlapping carved fish-dragon scale chevron ribs & serrated dorsal ridge!
    ctx.strokeStyle = stroke;
    ctx.lineWidth = shadowMode ? 9 : 5;
    for (let i = 2; i < pts.length - 3; i++) {
      const [x, y, r] = pts[i];
      const [nx, ny] = pts[i + 1];
      const ang = Math.atan2(ny - y, nx - x);
      const px = -Math.sin(ang), py = Math.cos(ang);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.82, ang - 1.15, ang + 1.15);
      ctx.stroke();
      if (i % 2 === 0) {
        // Carved dorsal spine crest
        ctx.beginPath();
        ctx.moveTo(x + px * r * 0.85, y + py * r * 0.85);
        ctx.lineTo(x + px * r * 1.32, y + py * r * 1.32);
        ctx.stroke();
      }
    }

    // Sculpted Horned Tang Imperial Dragon Head facing UP toward the Moon Pearl (y = 465)!
    const hx = w * 0.5, hy = 468;
    ctx.fillStyle = fill; ctx.strokeStyle = stroke;
    ctx.lineWidth = shadowMode ? 12 : 6;
    // Main cranium, flared cheek mane, and broad curled snout
    ctx.beginPath(); ctx.ellipse(hx, hy, 82, 64, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(hx, hy - 48, 56, 36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (const s of [-1, 1]) {
      // Sculpted brow ridge & fierce eye
      ctx.beginPath(); ctx.ellipse(hx + s * 36, hy - 14, 18, 12, -s * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Sweeping branched Tang stag antlers (鹿角) curving gracefully backward & outward
      ctx.strokeStyle = fill; ctx.lineWidth = shadowMode ? 22 : 16;
      ctx.beginPath(); ctx.moveTo(hx + s * 34, hy + 14); ctx.bezierCurveTo(hx + s * 105, hy + 46, hx + s * 155, hy + 10, hx + s * 185, hy - 34); ctx.stroke();
      ctx.strokeStyle = stroke; ctx.lineWidth = shadowMode ? 8 : 4;
      ctx.beginPath(); ctx.moveTo(hx + s * 34, hy + 14); ctx.bezierCurveTo(hx + s * 105, hy + 46, hx + s * 155, hy + 10, hx + s * 185, hy - 34); ctx.stroke();
      // Flowing curled whiskers framing the pearl below
      ctx.strokeStyle = fill; ctx.lineWidth = shadowMode ? 14 : 10;
      ctx.beginPath(); ctx.moveTo(hx + s * 46, hy - 54); ctx.bezierCurveTo(hx + s * 130, hy - 74, hx + s * 175, hy - 22, hx + s * 152, hy + 12); ctx.stroke();
    }

    // Four muscular coiled legs & 5-clawed imperial talons grasping the clouds
    const claws = [[330, 645, -1], [690, 740, 1], [315, 1135, -1], [705, 1245, 1]];
    for (const [cx, cy, s] of claws) {
      ctx.strokeStyle = fill; ctx.lineWidth = shadowMode ? 32 : 24;
      ctx.beginPath(); ctx.moveTo(cx - s * 88, cy + 16); ctx.quadraticCurveTo(cx - s * 36, cy - 28, cx, cy - 16); ctx.stroke();
      ctx.strokeStyle = stroke; ctx.lineWidth = shadowMode ? 8 : 4;
      ctx.beginPath(); ctx.moveTo(cx - s * 88, cy + 16); ctx.quadraticCurveTo(cx - s * 36, cy - 28, cx, cy - 16); ctx.stroke();
      ctx.strokeStyle = fill; ctx.lineWidth = shadowMode ? 14 : 10;
      for (let f = -2; f <= 2; f++) {
        const fa = (s > 0 ? 0 : Math.PI) + f * 0.34;
        ctx.beginPath(); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx + Math.cos(fa) * 52, cy - 16 + Math.sin(fa) * 52); ctx.stroke();
      }
    }
  };

  // Recessed field background + carved undercut shadow + luminous moon-caught bevel + high-res heightfield!
  c.fillStyle = '#d4dde9'; c.fillRect(94, 94, w - 188, h - 188);
  c.save(); c.translate(7, 10);
  drawRelief(c, 'rgba(92, 108, 134, 0.52)', 'rgba(74, 90, 116, 0.62)', true);
  c.restore();
  c.save(); c.translate(-4, -4);
  drawRelief(c, '#ffffff', '#e8f0fa', false);
  c.restore();
  drawRelief(c, '#edf3fa', '#a8b7cc', false);

  // Heightfield -> crisp blurred Sobel tangent Normal Map!
  drawRelief(b, '#efefef', '#989898', true);
  const normCanvas = heightCanvasToNormalCanvas(bump, 2.4);

  return {
    map: finalizeTex(col, { srgb: true, aniso: 8 }),
    normalMap: finalizeTex(normCanvas, { srgb: false, aniso: 8 }),
    bumpMap: finalizeTex(bump, { srgb: false, aniso: 8 }),
  };
}

// ---- 4. Blue-Black Glazed Ceramic Roof Tiles (琉璃筒瓦 / 板瓦 with crisp crown sheen!) ----
function createRoofTileTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const sheen = makeCanvas(size, size); // dedicated thin barrel-crown glaze line map!
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const r = rough.getContext('2d');
  const sh = sheen.getContext('2d');
  const rng = mulberry32(44201);

  const cols = 16;
  const colW = size / cols;
  const rows = 16;
  const rowH = size / rows;

  for (let i = 0; i < cols; i++) {
    const x0 = i * colW;
    // Deep blue-black ceramic pan (板瓦) rising to a sleek blue-indigo 筒瓦 barrel crown
    const gc = c.createLinearGradient(x0, 0, x0 + colW, 0);
    gc.addColorStop(0.00, '#0a0f1c');
    gc.addColorStop(0.30, '#131c30');
    gc.addColorStop(0.49, '#1f2e4a');
    gc.addColorStop(0.55, '#33486e'); // thin moonlit glazed ridge along 筒瓦 crown
    gc.addColorStop(0.65, '#19243d');
    gc.addColorStop(1.00, '#090d18');
    c.fillStyle = gc;
    c.fillRect(x0, 0, colW, size);

    // Sharp rounded barrel bump profile so directional moonlight grazes each rib
    const gb = b.createLinearGradient(x0, 0, x0 + colW, 0);
    gb.addColorStop(0.00, '#141414');
    gb.addColorStop(0.25, '#4c4c4c');
    gb.addColorStop(0.54, '#ffffff');
    gb.addColorStop(0.80, '#4c4c4c');
    gb.addColorStop(1.00, '#141414');
    b.fillStyle = gb;
    b.fillRect(x0, 0, colW, size);

    // Anti-aliased satin-glazed crown (0.64), rougher mortar trough (0.90) — eliminates chevron moiré at 300 m (#109 #5b)!
    const gr = r.createLinearGradient(x0, 0, x0 + colW, 0);
    gr.addColorStop(0.00, '#e6e6e6');
    gr.addColorStop(0.34, '#c2c2c2');
    gr.addColorStop(0.54, '#a2a2a2');
    gr.addColorStop(0.74, '#c2c2c2');
    gr.addColorStop(1.00, '#e6e6e6');
    r.fillStyle = gr;
    r.fillRect(x0, 0, colW, size);

    // Broad, anti-aliased ceramic sheen along barrel crown (no 2px sharp spike that aliases into white chevrons!)
    const gs = sh.createLinearGradient(x0, 0, x0 + colW, 0);
    gs.addColorStop(0.00, '#070b14');
    gs.addColorStop(0.32, '#131d32');
    gs.addColorStop(0.52, '#3a5278');
    gs.addColorStop(0.72, '#131d32');
    gs.addColorStop(1.00, '#070b14');
    sh.fillStyle = gs;
    sh.fillRect(x0, 0, colW, size);
  }

  for (let j = 0; j < rows; j++) {
    const y = j * rowH;
    c.fillStyle = 'rgba(6, 9, 16, 0.44)';
    c.fillRect(0, y, size, 3);
    c.fillStyle = 'rgba(155, 180, 220, 0.08)';
    c.fillRect(0, y + 3, size, 3);

    b.fillStyle = '#383838';
    b.fillRect(0, y, size, 3);
    b.fillStyle = '#b4b4b4';
    b.fillRect(0, y + 3, size, 3);

    sh.fillStyle = 'rgba(6, 9, 18, 0.50)';
    sh.fillRect(0, y, size, 3);
    sh.fillStyle = 'rgba(110, 140, 190, 0.10)';
    sh.fillRect(0, y + 3, size, 3);

    for (let i = 0; i < cols; i++) {
      // V7 per-tile ceramic glaze & weathering variety (breaks uniform horizontal specular bands!)
      const tileR = rng();
      const v = (tileR - 0.5) * 0.24;
      c.fillStyle = v > 0 ? `rgba(115, 148, 198, ${v})` : `rgba(5, 8, 16, ${-v})`;
      c.fillRect(i * colW, y + 3, colW, rowH - 3);
      // Individual aged matte / frost-dusted tiles vs intact glossy ceramic tiles in roughnessMap
      const rMod = rng();
      if (rMod > 0.52) {
        r.fillStyle = `rgba(246, 246, 246, ${0.18 + (rMod - 0.52) * 0.72})`;
        r.fillRect(i * colW, y + 2, colW, rowH - 2);
        sh.fillStyle = `rgba(4, 7, 14, ${0.28 + (rMod - 0.52) * 0.65})`;
        sh.fillRect(i * colW, y + 2, colW, rowH - 2);
      } else if (rMod < 0.22) {
        r.fillStyle = `rgba(112, 112, 112, ${0.25 + (0.22 - rMod) * 0.9})`;
        r.fillRect(i * colW, y + 3, colW, rowH - 3);
      }
    }
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
    roughnessMap: finalizeTex(rough, { srgb: false }),
    sheenMap: finalizeTex(sheen, { srgb: true }),
  };
}

// ---- 5. Dusty Weathered Tang Cinnabar Timber (#5e3434 chalky wood grain) ----
function createLacquerTextures() {
  const size = 256;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rng = mulberry32(8191);

  // Dusty faded cinnabar (≈#5e3434) with muted chalky mineral weathering
  c.fillStyle = '#5e3436';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const t = rng();
    c.fillStyle = t > 0.5
      ? `rgba(116, 86, 88, ${0.14 + rng() * 0.14})` // chalky dusty grain
      : `rgba(46, 26, 29, ${0.14 + rng() * 0.16})`;
    c.fillRect(x, 0, 2, size);
    const bv = Math.floor(110 + (rng() - 0.5) * 44);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, 0, 2, size);
  }
  // Chalky age/mineral dust mottling (eliminates "fresh theme-park red paint" look!)
  for (let i = 0; i < 48; i++) {
    c.fillStyle = `rgba(155, 152, 164, ${0.04 + rng() * 0.06})`;
    c.fillRect(rng() * size, rng() * size, 12 + rng() * 44, 6 + rng() * 24);
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

// ---- 6. Antique Tang Mineral Teal-Slate Polychrome (#233338–#2f4749 + Aged Bronze Edges) ----
function createDougongPolychromeTextures() {
  const size = 256;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rng = mulberry32(31337);

  // Deep antique mineral teal-slate base (dark glazed slate-teal, zero plastic green!)
  c.fillStyle = '#24353a';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#888888';
  b.fillRect(0, 0, size, size);

  // Subtle weathered mineral pigment brushwork
  for (let i = 0; i < 90; i++) {
    c.fillStyle = rng() > 0.45
      ? `rgba(47, 71, 73, ${0.12 + rng() * 0.14})`
      : `rgba(22, 33, 38, ${0.16 + rng() * 0.14})`;
    c.fillRect(rng() * size, rng() * size, 14 + rng() * 50, 8 + rng() * 28);
  }

  // Dark slate outer recess border
  c.strokeStyle = '#141f24';
  c.lineWidth = 14;
  c.strokeRect(7, 7, size - 14, size - 14);

  // Restrained oxidized antique-bronze edge pin-stripe
  c.strokeStyle = '#7e7055';
  c.lineWidth = 4;
  c.strokeRect(18, 18, size - 36, size - 36);
  b.strokeStyle = '#d8d8d8';
  b.lineWidth = 5;
  b.strokeRect(18, 18, size - 36, size - 36);

  // Subtle inner weathered teal scroll band
  c.strokeStyle = '#2d4548';
  c.lineWidth = 5;
  c.strokeRect(28, 28, size - 56, size - 56);

  // Delicate aged-bronze horizontal center molding line
  c.strokeStyle = 'rgba(138, 122, 92, 0.48)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(24, size * 0.5); c.lineTo(size - 24, size * 0.5);
  c.stroke();

  // Subtle dusty chalk wash
  c.fillStyle = 'rgba(148, 160, 172, 0.06)';
  c.fillRect(0, 0, size, size);

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

// ---- 7. Chalky Off-White Tang Plaster (白壁) --------------------------------
function createPlasterTextures() {
  const size = 256;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const rng = mulberry32(65521);

  // Authentic dusty lime-chalk off-white (never navy!)
  c.fillStyle = '#dddcd8';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#909090';
  b.fillRect(0, 0, size, size);

  for (let i = 0; i < 360; i++) {
    const x = rng() * size, y = rng() * size, r = 6 + rng() * 34;
    c.fillStyle = rng() > 0.5
      ? `rgba(240, 240, 236, ${0.06 + rng() * 0.08})`
      : `rgba(168, 170, 176, ${0.06 + rng() * 0.08})`;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    const bv = Math.floor(132 + (rng() - 0.5) * 32);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(x, y, 3, 3);
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

// ---- 8. Restrained Silver-White Rice-Paper Lattice Screens (#cfdcff + mullion shadows + subtle panel variety!) ----
function createLatticeScreenTexture() {
  const w = 512, h = 512; // 2 side-by-side bays with subtle per-pane warmth/dimness variation!
  const col = makeCanvas(w, h);
  const em = makeCanvas(w, h);
  const c = col.getContext('2d');
  const e = em.getContext('2d');
  const rng = mulberry32(2026);

  const waistY = Math.floor(h * 0.72);
  const transY = Math.floor(waistY * 0.24);

  // Draw two distinct lattice leaves side-by-side (left leaf + right leaf)
  const leafW = w / 2;
  const colsPerLeaf = 5;
  const rowsMain = 6;

  // Fill dark dusty lacquer frame background
  c.fillStyle = '#332022'; c.fillRect(0, 0, w, h);
  e.fillStyle = '#000000'; e.fillRect(0, 0, w, h);

  for (let leaf = 0; leaf < 2; leaf++) {
    const ox = leaf * leafW;
    const innerX = ox + 12, innerW = leafW - 24;

    // Paint individual rice-paper panes: warm candle/brazier amber low (#c88b52) -> cool moonlit celadon high (#8ab2cc)!
    const drawPane = (px, py, pw, ph) => {
      const r = rng();
      const vFrac = Math.max(0, Math.min(1, (py + ph * 0.5) / waistY)); // 0=top (cool), 1=bottom near braziers (warm)
      const dim = 0.72 + rng() * 0.24;
      const warmMix = Math.min(1, Math.pow(vFrac, 1.15) * 0.92 + (r < 0.22 ? 0.15 : 0.0));
      const rr = Math.round((138 * (1 - warmMix) + 200 * warmMix) * dim);
      const gg = Math.round((178 * (1 - warmMix) + 144 * warmMix) * dim);
      const bb = Math.round((204 * (1 - warmMix) + 86 * warmMix) * dim);

      // Soft inner glow gradient (darker near mullions -> realistic paper-mullion occlusion!)
      const cx = px + pw * 0.5, cy = py + ph * 0.5;
      const rad = Math.max(pw, ph) * 0.85;
      const cg = c.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      cg.addColorStop(0, `rgb(${rr}, ${gg}, ${bb})`);
      cg.addColorStop(1, `rgb(${Math.round(rr * 0.62)}, ${Math.round(gg * 0.62)}, ${Math.round(bb * 0.64)})`);
      c.fillStyle = cg;
      c.fillRect(px, py, pw, ph);

      const eg = e.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
      eg.addColorStop(0, `rgb(${rr}, ${gg}, ${bb})`);
      eg.addColorStop(0.75, `rgb(${Math.round(rr * 0.62)}, ${Math.round(gg * 0.62)}, ${Math.round(bb * 0.64)})`);
      eg.addColorStop(1, `rgb(${Math.round(rr * 0.30)}, ${Math.round(gg * 0.30)}, ${Math.round(bb * 0.32)})`);
      e.fillStyle = eg;
      e.fillRect(px, py, pw, ph);

      // Subtle darker mullion cast-shadow inset on every pane edge
      c.strokeStyle = 'rgba(20, 16, 22, 0.46)';
      c.lineWidth = 3;
      c.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);
      e.strokeStyle = 'rgba(0, 0, 0, 0.66)';
      e.lineWidth = 4;
      e.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    };

    // Upper transom panes
    const tw = innerW / colsPerLeaf;
    for (let i = 0; i < colsPerLeaf; i++) {
      drawPane(innerX + i * tw + 2, 14, tw - 4, transY - 18);
    }

    // Main vertical Tang mullion panes (直棂)
    const mh = (waistY - 10 - (transY + 6)) / rowsMain;
    for (let j = 0; j < rowsMain; j++) {
      for (let i = 0; i < colsPerLeaf; i++) {
        drawPane(innerX + i * tw + 2, transY + 6 + j * mh + 2, tw - 4, mh - 4);
      }
    }

    // Lower solid dusty-cinnabar waist panel (裙板) with recessed dark-teal inlay frame
    c.fillStyle = '#3d2426';
    c.fillRect(innerX, waistY + 6, innerW, h - waistY - 16);
    c.strokeStyle = '#5c3c3e';
    c.lineWidth = 4;
    c.strokeRect(innerX + 12, waistY + 18, innerW - 24, h - waistY - 40);
    e.fillStyle = '#000000';
    e.fillRect(ox, waistY, leafW, h - waistY);

    // Crisp dark-timber lattice mullions + upper diamond transom fretwork
    const drawMullions = (ctx, style) => {
      ctx.fillStyle = style;
      ctx.fillRect(ox, 0, 12, h);
      ctx.fillRect(ox + leafW - 12, 0, 12, h);
      ctx.fillRect(ox, 0, leafW, 14);
      ctx.fillRect(ox, transY - 4, leafW, 10);
      ctx.fillRect(ox, waistY - 8, leafW, 14);
      for (let i = 1; i < colsPerLeaf; i++) {
        ctx.fillRect(innerX + i * tw - 2.5, 12, 5, waistY - 18);
      }
      for (let j = 1; j < rowsMain; j++) {
        ctx.fillRect(innerX, transY + 6 + j * mh - 2, innerW, 4);
      }
      ctx.strokeStyle = style;
      ctx.lineWidth = 3.5;
      for (let i = 0; i < colsPerLeaf; i++) {
        const x0 = innerX + i * tw, x1 = x0 + tw, mx = (x0 + x1) * 0.5;
        ctx.beginPath();
        ctx.moveTo(mx, 14); ctx.lineTo(x1, (14 + transY - 4) * 0.5);
        ctx.lineTo(mx, transY - 4); ctx.lineTo(x0, (14 + transY - 4) * 0.5);
        ctx.closePath(); ctx.stroke();
      }
    };
    drawMullions(c, '#291a1c');
    drawMullions(e, '#000000');
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    emissiveMap: finalizeTex(em, { srgb: true }),
  };
}

// ---- 9. Imperial Plaque Texture — Classical Right-to-Left "宮  寒  廣" (reads 廣寒宮 R→L!) ----
function createPlaqueTexture() {
  const w = 512, h = 256;
  const col = makeCanvas(w, h);
  const em = makeCanvas(w, h);
  const c = col.getContext('2d');
  const e = em.getContext('2d');

  // Deep midnight-indigo lacquer plaque framed in muted desaturated antique-gold/silver
  c.fillStyle = '#0d1422'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#9c9274'; c.lineWidth = 14; c.strokeRect(12, 12, w - 24, h - 24);
  c.strokeStyle = '#4e5868'; c.lineWidth = 4; c.strokeRect(26, 26, w - 52, h - 52);

  e.fillStyle = '#000000'; e.fillRect(0, 0, w, h);
  e.strokeStyle = '#3a3830'; e.lineWidth = 6; e.strokeRect(12, 12, w - 24, h - 24);

  c.fillStyle = '#9c9274';
  for (const [x, y] of [[32, 32], [w - 50, 32], [32, h - 50], [w - 50, h - 50]]) {
    c.fillRect(x, y, 16, 16);
  }

  // Classical Tang/Imperial RIGHT-TO-LEFT order: "宮  寒  廣" drawn left-to-right (un-mirrored upright glyphs!)
  const font = 'bold 112px "Songti SC", "STSong", "Noto Serif CJK SC", "PingFang SC", serif';
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#dce4f0';
  c.fillText('宮  寒  廣', w / 2, h / 2 + 6);

  e.font = font;
  e.textAlign = 'center';
  e.textBaseline = 'middle';
  e.fillStyle = '#8fa4c2';
  e.fillText('宮  寒  廣', w / 2, h / 2 + 6);

  return {
    map: finalizeTex(col, { srgb: true }),
    emissiveMap: finalizeTex(em, { srgb: true }),
  };
}

// ---- 10. Darker Irregular Ashlar Slate Courtyard Flagstones (no bright graph-paper grid!) ----
function createCourtyardTexture() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const r = rough.getContext('2d');
  const rng = mulberry32(99173);

  c.fillStyle = '#3a4252'; c.fillRect(0, 0, size, size);
  b.fillStyle = '#505050'; b.fillRect(0, 0, size, size);
  r.fillStyle = '#c8c8c8'; r.fillRect(0, 0, size, size);

  // Varied staggered ashlar stone courses (unequal row heights & slab widths -> authentic dark slate!)
  const courseHeights = [68, 52, 84, 58, 76, 48, 72, 54]; // sums to 512
  let y = 0;
  for (let row = 0; row < courseHeights.length; row++) {
    const ch = courseHeights[row];
    let x = -((row * 67) % 90);
    while (x < size) {
      const cw = 64 + Math.floor(rng() * 76);
      const shade = Math.floor(78 + (rng() - 0.5) * 34); // ~35% darker than before so marble podiums POP!
      const coolB = Math.floor(rng() * 12);
      c.fillStyle = `rgb(${shade - 6}, ${shade}, ${shade + 10 + coolB})`;
      c.fillRect(x + 2, y + 2, cw - 4, ch - 4);
      // Subtle mineral clouding inside slab
      c.fillStyle = rng() > 0.5 ? 'rgba(180,196,220,0.05)' : 'rgba(12,16,26,0.08)';
      c.fillRect(x + 6, y + 6, cw * 0.55, ch * 0.6);

      const bv = Math.floor(155 + (rng() - 0.5) * 44);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x + 2, y + 2, cw - 4, ch - 4);

      // Damp sheen variation per stone slab
      const rv = Math.floor(110 + rng() * 90);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x + 2, y + 2, cw - 4, ch - 4);

      x += cw;
    }
    y += ch;
  }

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
    roughnessMap: finalizeTex(rough, { srgb: false }),
  };
}

// ---- 10b. Carved Pale White-Marble Moon-Lotus Medallion (under Moon Goddess at [0,256,-640]) ----
function createMoonMedallionTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const c = col.getContext('2d');
  const b = bump.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5;

  // Luminous pale Hanbaiyu white jade-marble base (never reads as a dark hole!)
  c.fillStyle = '#e6ecf4'; c.fillRect(0, 0, size, size);
  b.fillStyle = '#a8a8a8'; b.fillRect(0, 0, size, size);

  // Subtle concentric carved stone rings & radial lotus-petal moon-phase relief
  const drawRings = (ctx, stroke, lw, rList) => {
    ctx.strokeStyle = stroke; ctx.lineWidth = lw;
    for (const r of rList) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
  };
  drawRings(c, '#a8b7cc', 5, [242, 224, 174, 162, 92]);
  drawRings(c, '#f6f9ff', 4, [238, 220, 170, 158, 88]);
  drawRings(b, '#484848', 6, [242, 224, 174, 162, 92]);
  drawRings(b, '#ffffff', 6, [236, 218, 168, 156, 86]);

  // 16 carved pale-marble lotus petals radiating between r=92 and r=158
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const px = cx + Math.cos(a) * 124, py = cy + Math.sin(a) * 124;
    c.save(); c.translate(px, py); c.rotate(a);
    c.fillStyle = '#eef3fa'; c.strokeStyle = '#9eacc2'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 30, 14, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.restore();

    b.save(); b.translate(px, py); b.rotate(a);
    b.fillStyle = '#e8e8e8'; b.strokeStyle = '#555555'; b.lineWidth = 4;
    b.beginPath(); b.ellipse(0, 0, 30, 14, 0, 0, Math.PI * 2); b.fill(); b.stroke();
    b.restore();
  }

  // 8 stylized carved cloud scrolls + crescent-moon motifs in outer band (r=198)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = cx + Math.cos(a) * 198, py = cy + Math.sin(a) * 198;
    c.strokeStyle = '#9aa9bf'; c.lineWidth = 4;
    c.beginPath(); c.arc(px, py, 16, a - 1.2, a + 1.2); c.stroke();
    c.strokeStyle = '#f8fbff'; c.lineWidth = 3;
    c.beginPath(); c.arc(px - 2, py - 2, 16, a - 1.2, a + 1.2); c.stroke();

    b.strokeStyle = '#ffffff'; b.lineWidth = 6;
    b.beginPath(); b.arc(px, py, 16, a - 1.2, a + 1.2); b.stroke();
  }

  // Center smooth full-moon disc with delicate silver-white rim
  c.fillStyle = '#f2f6fc';
  c.beginPath(); c.arc(cx, cy, 80, 0, Math.PI * 2); c.fill();
  b.fillStyle = '#e0e0e0';
  b.beginPath(); b.arc(cx, cy, 80, 0, Math.PI * 2); b.fill();

  return {
    map: finalizeTex(col, { srgb: true }),
    bumpMap: finalizeTex(bump, { srgb: false }),
  };
}

/**
 * Normal-aware directional south-plaza lunar bounce (world-space, InstancedMesh & bump-map safe,
 * compatible with logarithmicDepthBuffer). Optional `topMute` gently curbs icy flat-top glare
 * on marble terrace slabs while optional `eaveRim` carves cool moon-side silhouette edges on
 * dark under-eave 斗拱 brackets and exposed timber rafters!
 */
export function applyDirectionalPlazaBounce(mat, strength = 0.75, floor = 0.26, opts = {}) {
  const span = 1.0 - floor;
  const topMute = opts.topMute ?? 0.0;
  const eaveRim = opts.eaveRim ?? 0.0;
  const stoneBreakup = opts.stoneBreakup ?? 0.0;
  mat.onBeforeCompile = (shader) => {
    if (stoneBreakup > 0.001) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPalaStoneWPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 _psWp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             _psWp = instanceMatrix * _psWp;
           #endif
           _psWp = modelMatrix * _psWp;
           vPalaStoneWPos = _psWp.xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPalaStoneWPos;
           float palaHash21(vec2 p) {
             p = fract(p * vec2(127.1, 311.7));
             p += dot(p, p + 34.53);
             return fract(p.x * p.y);
           }`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           {
             // V7 seeded stone-slab & terrace weathering variation (breaks CAD marble uniformity!)
             vec2 _slabId = floor(vPalaStoneWPos.xz * 0.28 + vec2(0.0, floor(vPalaStoneWPos.y * 0.35) * 1.7));
             float _slabH = palaHash21(_slabId);
             float _drift = 0.5 + 0.5 * sin(vPalaStoneWPos.x * 0.14 + sin(vPalaStoneWPos.z * 0.11) * 1.9);
             float _frostBand = smoothstep(0.55, 0.92, _drift * 0.65 + _slabH * 0.35);
             vec3 _slabTint = mix(vec3(0.91, 0.94, 0.99), vec3(1.04, 1.03, 0.99), _slabH);
             float _slabVal = mix(1.0, (0.90 + 0.17 * _slabH) * (0.94 + 0.10 * _drift), ${stoneBreakup.toFixed(2)});
             diffuseColor.rgb = diffuseColor.rgb * _slabTint * _slabVal;
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, 1.08, 1.15), _frostBand * ${(stoneBreakup * 0.24).toFixed(2)});
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           {
             vec2 _rId = floor(vPalaStoneWPos.xz * 0.28 + vec2(0.0, floor(vPalaStoneWPos.y * 0.35) * 1.7));
             float _rH = palaHash21(_rId + vec2(9.2, 4.7));
             roughnessFactor = clamp(roughnessFactor + (_rH - 0.5) * ${(stoneBreakup * 0.22).toFixed(2)}, 0.42, 0.92);
           }`
        );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 _wNorm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float _plazaB = ${floor.toFixed(2)} + ${span.toFixed(2)} * clamp(dot(_wNorm, normalize(vec3(0.32, -0.14, 0.94))) * 0.56 + 0.44, 0.0, 1.0);
        float _skyF = ${(floor + 0.06).toFixed(2)} + ${(1.0 - floor - 0.06).toFixed(2)} * clamp(_wNorm.y * 0.5 + 0.5, 0.0, 1.0);
        float _tMute = 1.0 - ${topMute.toFixed(2)} * smoothstep(0.62, 0.94, _wNorm.y);
        totalEmissiveRadiance *= mix(_skyF, _plazaB, ${strength.toFixed(2)}) * _tMute;
        ${eaveRim > 0.001 ? `
        vec3 _vDir = normalize(vViewPosition);
        float _fres = pow(1.0 - max(dot(normalize(normal), _vDir), 0.0), 2.55);
        float _mSide = smoothstep(-0.38, 0.72, dot(_wNorm, normalize(vec3(-0.34, -0.28, 0.90))));
        float _downBounce = max(-_wNorm.y, 0.0) * 0.12;
        totalEmissiveRadiance += vec3(0.42, 0.56, 0.74) * ((_fres * (0.24 + 0.76 * _mSide) + _downBounce) * ${eaveRim.toFixed(2)});
        ` : ''}
      }`
    );
    if (topMute > 0.001) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 _wNTop = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float _flatCap = smoothstep(0.68, 0.96, _wNTop.y);
          // Restrain icy top-terrace glare so recessed tier shadows & carved reliefs lead the value hierarchy!
          reflectedLight.directDiffuse *= (1.0 - ${(topMute * 0.45).toFixed(2)} * _flatCap);
          reflectedLight.directSpecular *= (1.0 - ${(topMute * 0.75).toFixed(2)} * _flatCap);
        }`
      );
    }
  };
  mat.customProgramCacheKey = () => `palace_bounce_v7_${strength.toFixed(2)}_${floor.toFixed(2)}_${topMute.toFixed(2)}_${eaveRim.toFixed(2)}_${stoneBreakup.toFixed(2)}`;
  return mat;
}

/**
 * Glazed ceramic lunar sheen + silver rim highlight + V7 world-space frost/weathering
 * specular breakup for blue-black glazed roof tiles, curved ridges, and 瓦当 caps!
 * Breaks uniform continuous specular bands across curved roofs into organic nocturnal
 * patches of weathered matte ceramic, frost-rime drift, and wet obsidian glaze.
 */
export function applyGlazedCeramicSheen(mat, moonDir, { rimStrength = 0.42, specStrength = 0.38 } = {}) {
  const md = moonDir.clone().normalize();
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPalaRoofWPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 _prWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           _prWp = instanceMatrix * _prWp;
         #endif
         _prWp = modelMatrix * _prWp;
         vPalaRoofWPos = _prWp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPalaRoofWPos;
         float palaRoofHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 41.27);
           return fract(p.x * p.y);
         }
         float palaRoofNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(palaRoofHash(i), palaRoofHash(i + vec2(1.0, 0.0)), f.x),
             mix(palaRoofHash(i + vec2(0.0, 1.0)), palaRoofHash(i + vec2(1.0, 1.0)), f.x),
             f.y
           );
         }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // V7 multi-scale non-periodic ceramic weathering, frost-drift & per-course tile breakup!
        vec2 _rfXZ = vPalaRoofWPos.xz;
        float _rfMacro = palaRoofNoise(_rfXZ * 0.055 + vec2(1.3, -2.7)) * 0.62
                       + palaRoofNoise(_rfXZ * 0.145 + vec2(-4.1, 3.2)) * 0.38;
        float _rfCourse = palaRoofHash(vec2(floor(_rfXZ.x * 0.62), floor(_rfXZ.y * 0.45) + floor(vPalaRoofWPos.y * 0.35)));
        float _rfWeather = smoothstep(0.30, 0.78, _rfMacro * 0.72 + _rfCourse * 0.28);
        float _rfFrost = smoothstep(0.56, 0.88, palaRoofNoise(_rfXZ * 0.11 + vec2(7.4, -1.9)) * 0.70 + _rfMacro * 0.30);
        // Subtle aged mineral soot in weathered troughs + pale hoarfrost dusting on windward crests
        diffuseColor.rgb *= mix(0.82, 1.12, _rfCourse * 0.45 + (1.0 - _rfWeather) * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.45, 0.58), _rfFrost * 0.24);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Break continuous horizontal specular ribbon into varied matte-weathered vs satin-glazed ceramic zones!
        roughnessFactor = clamp(roughnessFactor + _rfWeather * 0.30 + (_rfCourse - 0.5) * 0.16 + _rfFrost * 0.14, 0.24, 0.90);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 _wNorm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 _vDir = normalize(vViewPosition);
          vec3 _wView = normalize((vec4(_vDir, 0.0) * viewMatrix).xyz);
          vec3 _mDir = vec3(${md.x.toFixed(4)}, ${md.y.toFixed(4)}, ${md.z.toFixed(4)});
          float _ndotv = max(dot(normalize(normal), _vDir), 0.0);
          float _fresnel = pow(1.0 - _ndotv, 3.2);
          float _upMask = smoothstep(-0.10, 0.65, _wNorm.y);
          vec3 _hMoon = normalize(_mDir + _wView);
          vec3 _hSky  = normalize(normalize(vec3(-0.12, 0.85, 0.50)) + _wView);
          float _glazeIntact = mix(0.36, 1.16, (1.0 - _rfWeather * 0.72) * (0.72 + 0.52 * _rfCourse));
          float _glazeSpec = (pow(max(dot(_wNorm, _hMoon), 0.0), 14.0) * 0.42
                           + pow(max(dot(_wNorm, _hSky), 0.0), 12.0) * 0.26) * _glazeIntact;
          float _sheen = min(0.18, _fresnel * _upMask * ${rimStrength.toFixed(2)} * (0.72 + 0.48 * _glazeIntact) + _glazeSpec * ${specStrength.toFixed(2)});
          totalEmissiveRadiance = totalEmissiveRadiance * (0.45 + 0.55 * _upMask) * (0.70 + 0.48 * _glazeIntact)
                                + vec3(0.50, 0.64, 0.88) * _sheen;
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Modulate & soft-compress direct + HDRI specular with organic ceramic glaze breakup (zero uniform specular band!)
        float _rfSpecGain = mix(0.34, 1.14, (1.0 - _rfWeather * 0.74) * (0.68 + 0.56 * _rfCourse));
        reflectedLight.directSpecular *= _rfSpecGain;
        reflectedLight.indirectSpecular *= mix(0.54, 1.08, 1.0 - _rfWeather * 0.65);
        reflectedLight.directSpecular = reflectedLight.directSpecular / (vec3(1.0) + reflectedLight.directSpecular * 3.8);
        reflectedLight.indirectSpecular = reflectedLight.indirectSpecular / (vec3(1.0) + reflectedLight.indirectSpecular * 2.35);`
      );
  };
  mat.customProgramCacheKey = () => `palace_glaze_v7_${rimStrength.toFixed(2)}_${specStrength.toFixed(2)}`;
  return mat;
}

/**
 * Create the complete shared material library for 广寒宫.
 */
export function createPalaceMaterials(world) {
  const marbleTex = createMarbleTextures();
  const carvedTex = createCarvedMarbleTextures();
  const dragonTex = createDragonRampTextures();
  const roofTex = createRoofTileTextures();
  const lacquerTex = createLacquerTextures();
  const dougongTex = createDougongPolychromeTextures();
  const plasterTex = createPlasterTextures();
  const latticeTex = createLatticeScreenTexture();
  const plaqueTex = createPlaqueTexture();
  const courtTex = createCourtyardTexture();
  const medallionTex = createMoonMedallionTextures();

  const pal = world.palette;
  const moonDir = world.moon.dir;

  const mats = {
    // V7 Cold rough Hanbaiyu white jade-marble podium, steps, plinths, balustrades (seeded slab breakup + muted glare!)
    marble: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xa4b0c2,
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.18,
      emissive: new THREE.Color(0x1b2638),
      emissiveMap: marbleTex.map,
      emissiveIntensity: 0.10,
      roughness: 0.68,
      metalness: 0.02,
      envMapIntensity: 0.64,
    }), 0.76, 0.26, { topMute: 0.36, stoneBreakup: 0.68 }),

    // Carved white-marble moon-lotus medallion under Moon Goddess (#acb8ca — crisp lotus carving, never clipped!)
    marbleMedallion: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xacb8ca,
      map: medallionTex.map,
      bumpMap: medallionTex.bumpMap,
      bumpScale: 0.44,
      emissive: new THREE.Color(0x223044),
      emissiveMap: medallionTex.map,
      emissiveIntensity: 0.12,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.68,
    }), 0.65, 0.34, { topMute: 0.24 }),

    // Carved Sumeru waist & balustrade panels
    marbleCarved: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xa8b4c6,
      map: carvedTex.map,
      bumpMap: carvedTex.bumpMap,
      bumpScale: 0.46,
      emissive: new THREE.Color(0x1e2a3e),
      emissiveMap: carvedTex.map,
      emissiveIntensity: 0.10,
      roughness: 0.64,
      metalness: 0.02,
      envMapIntensity: 0.66,
    }), 0.78, 0.26, { stoneBreakup: 0.75 }),

    // Deep recessed Sumeru tier-lip shadow band (束腰 / 阴线) — monograph-crisp 3-tier shadow hierarchy!
    marbleShadow: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0x3b475c,
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.22,
      emissive: new THREE.Color(0x090e18),
      emissiveIntensity: 0.03,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.42,
    }), 0.65, 0.18),

    // Dragon-carved imperial ramp (丹陛御路 — 1024×2048 Hanbaiyu marble + deep crisp Sobel relief!)
    dragonRamp: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xaab6c8,
      map: dragonTex.map,
      normalMap: dragonTex.normalMap,
      normalScale: new THREE.Vector2(2.05, 2.05),
      emissive: new THREE.Color(0x1e2c42),
      emissiveMap: dragonTex.map,
      emissiveIntensity: 0.11,
      roughness: 0.58,
      metalness: 0.03,
      envMapIntensity: 0.74,
    }), 0.76, 0.28, { topMute: 0.20 }),

    // Palace dark staggered ashlar slate courtyard pavement (with damp specular sheen so marble podiums POP!)
    courtyard: new THREE.MeshStandardMaterial({
      color: 0x707d92,
      map: courtTex.map,
      bumpMap: courtTex.bumpMap,
      bumpScale: 0.22,
      roughnessMap: courtTex.roughnessMap,
      roughness: 0.56,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),

    // Imperial blue-black glazed ceramic roof tiles (deep nocturnal obsidian glaze even from elevated y=272 view!)
    roofTile: applyGlazedCeramicSheen(new THREE.MeshStandardMaterial({
      color: 0x6a7c9c,
      map: roofTex.map,
      bumpMap: roofTex.bumpMap,
      bumpScale: 0.14,
      roughnessMap: roofTex.roughnessMap,
      roughness: 0.36,
      metalness: 0.12,
      envMapIntensity: 0.58,
      emissive: new THREE.Color(0x142038),
      emissiveMap: roofTex.sheenMap,
      emissiveIntensity: 0.06,
    }), moonDir, { rimStrength: 0.12, specStrength: 0.07 }),

    // Glazed ridges, 3D 筒瓦 ribs, 瓦当 caps, chiwen, ridge beasts (anti-aliased dark glazed slate ceramic!)
    roofRidge: applyGlazedCeramicSheen(new THREE.MeshStandardMaterial({
      color: 0x182438,
      emissive: new THREE.Color(0x121e34),
      emissiveIntensity: 0.08,
      roughness: 0.56,
      metalness: 0.12,
      envMapIntensity: 0.48,
    }), moonDir, { rimStrength: 0.16, specStrength: 0.08 }),

    // Dusty faded Tang cinnabar columns & beams (matte-organic #5e3639, roughness 0.72!)
    lacquer: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0x908086,
      map: lacquerTex.map,
      bumpMap: lacquerTex.bumpMap,
      bumpScale: 0.18,
      emissive: new THREE.Color(0x4a4048),
      emissiveMap: lacquerTex.map,
      emissiveIntensity: 0.38,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.62,
    }), 0.74, 0.34),

    // Layered 斗拱 brackets — Deep antique mineral teal-slate + cool moon-side rim (zero plastic green!)
    dougong: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xa4b6ba,
      map: dougongTex.map,
      bumpMap: dougongTex.bumpMap,
      bumpScale: 0.24,
      emissive: new THREE.Color(0x1e3038),
      emissiveMap: null,
      emissiveIntensity: 0.22,
      roughness: 0.64,
      metalness: 0.09,
      envMapIntensity: 0.98,
    }), 0.74, 0.36, { eaveRim: 0.24 }),

    // Under-eave rafters & soffit (deep shadowed Tang cedar catching @plaza's 1.75× voxel GI bounce + subtle rim!)
    timberDark: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0x262025,
      map: lacquerTex.map,
      bumpMap: lacquerTex.bumpMap,
      bumpScale: 0.14,
      emissive: new THREE.Color(0x101620),
      emissiveIntensity: 0.12,
      roughness: 0.78,
      metalness: 0.03,
      envMapIntensity: 0.55,
    }), 0.72, 0.32, { eaveRim: 0.10 }),

    // Authentic Tang off-white chalky plaster walls (白壁 — calm unclipped lunar chalk!)
    plaster: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0xbcc2ca,
      map: plasterTex.map,
      bumpMap: plasterTex.bumpMap,
      bumpScale: 0.10,
      emissive: new THREE.Color(0x2c3442),
      emissiveMap: plasterTex.map,
      emissiveIntensity: 0.14,
      roughness: 0.92,
      metalness: 0.01,
      envMapIntensity: 0.72,
    }), 0.74, 0.30),

    // V7 Warm-celadon sanctum glow behind clerestory & Side Hall lattice screens (per-bay spatial hierarchy!)
    shojiGlow: (() => {
      const m = new THREE.MeshStandardMaterial({
        color: 0xc4ccd6,
        map: latticeTex.map,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: latticeTex.emissiveMap,
        emissiveIntensity: 0.30,
        roughness: 0.76,
        metalness: 0.01,
      });
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vPalaShojiWPos;`
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             vec4 _psjWp = vec4(transformed, 1.0);
             #ifdef USE_INSTANCING
               _psjWp = instanceMatrix * _psjWp;
             #endif
             _psjWp = modelMatrix * _psjWp;
             vPalaShojiWPos = _psjWp.xyz;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vPalaShojiWPos;`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               // Per-bay spatial warmth hierarchy: central Main Hall sanctuary bays glow richer warm-celadon,
               // outer/side wings taper into hushed silver-celadon moonlight with organic bay-to-bay variance!
               float _bayIdx = floor(vPalaShojiWPos.x * 0.11 + 0.5) + floor(vPalaShojiWPos.z * 0.09) * 3.1;
               float _baySeed = fract(sin(_bayIdx * 91.37 + floor(vPalaShojiWPos.y * 0.08) * 17.3) * 43758.5453);
               float _sanctumProx = (1.0 - smoothstep(8.0, 48.0, abs(vPalaShojiWPos.x)))
                                  * smoothstep(-745.0, -700.0, vPalaShojiWPos.z);
               float _yLow = 1.0 - smoothstep(288.5, 294.5, vPalaShojiWPos.y);
               vec3 _warmCel = mix(vec3(0.60, 0.80, 0.90), vec3(0.95, 0.70, 0.44), clamp(_sanctumProx * (0.45 + 0.45 * _yLow) + _baySeed * 0.18, 0.0, 1.0));
               float _bayGain = (0.72 + 0.46 * _baySeed) * (0.85 + 0.42 * _sanctumProx);
               totalEmissiveRadiance *= _warmCel * _bayGain;
             }`
          );
      };
      m.customProgramCacheKey = () => 'palace_shoji_glow_v7';
      return m;
    })(),

    // Imperial plaque ("宮 寒 廣" right-to-left classical order — front-only plane, un-mirrored!)
    plaque: new THREE.MeshStandardMaterial({
      color: 0xdce4f0,
      map: plaqueTex.map,
      emissive: new THREE.Color(0xa6b8d2),
      emissiveMap: plaqueTex.emissiveMap,
      emissiveIntensity: 0.42,
      roughness: 0.48,
      metalness: 0.12,
    }),

    // Aged cold moonlight bronze (wind bells, pagoda finial spire, ceremonial censers)
    bronze: applyDirectionalPlazaBounce(new THREE.MeshStandardMaterial({
      color: 0x768696,
      emissive: new THREE.Color(0x222e3c),
      emissiveIntensity: 0.16,
      roughness: 0.40,
      metalness: 0.56,
      envMapIntensity: 1.50,
    }), 0.65),

    // Throne dais jade-obsidian inlay (restrained inside dark hall)
    throneJade: new THREE.MeshStandardMaterial({
      color: 0x8ea8c2,
      emissive: new THREE.Color(0x263e5a),
      emissiveIntensity: 0.16,
      roughness: 0.36,
      metalness: 0.10,
    }),

    // Dark imperial lacquer screen behind Moon God throne
    throneScreen: new THREE.MeshStandardMaterial({
      color: 0x181c2b,
      emissive: new THREE.Color(0x0c111d),
      emissiveIntensity: 0.08,
      roughness: 0.44,
      metalness: 0.18,
    }),

    // Main Hall dark honed obsidian-slate interior floor (ZERO emissive!)
    interiorFloor: new THREE.MeshStandardMaterial({
      color: 0x2c3648,
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.10,
      roughness: 0.38,
      metalness: 0.12,
    }),

    // Main Hall dark interior wall lining (ZERO emissive!)
    interiorWall: new THREE.MeshStandardMaterial({
      color: 0x1c2232,
      map: plasterTex.map,
      roughness: 0.88,
      metalness: 0.02,
    }),

    // Un-emissive cool carved stone for interior throne dais steps
    interiorMarble: new THREE.MeshStandardMaterial({
      color: 0xa4b2c6,
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.16,
      roughness: 0.58,
      metalness: 0.04,
    }),
  };

  // Explicit V3 patina category tags (#139) so src/fx/patina.js auto-injects
  // world-space weathering cracks, upward hoarfrost, and cool courtyard GI bounce!
  const PATINA_TAGS = {
    marble:          'marble',
    marbleMedallion: 'marble',
    marbleCarved:    'marble',
    marbleShadow:    'marble',
    dragonRamp:      'marble',
    interiorMarble:  'marble',
    throneJade:      'marble',
    plaster:         'marble',
    interiorWall:    'marble',
    courtyard:       'granite',
    interiorFloor:   'granite',
    roofTile:        'tile',
    roofRidge:       'tile',
    lacquer:         'wood',
    dougong:         'wood',
    timberDark:      'wood',
    throneScreen:    'wood',
    bronze:          'metal',
    shojiGlow:       false,
    plaque:          false,
  };
  for (const [key, tag] of Object.entries(PATINA_TAGS)) {
    if (mats[key]) {
      mats[key].userData = { ...(mats[key].userData || {}), patina: tag };
      if (tag === false) mats[key].userData.skipPatina = true;
    }
  }
  return mats;
}

/**
 * Safely load a Poly Haven CC0 WebP texture (`public/textures/pbr/<slot>/<file>.webp`)
 * without console 404 or SPA-fallback errors; returns `null` cleanly if unavailable.
 */
async function loadOptionalWebp(url, { srgb = false, repeatX = 1, repeatY = 1, aniso = 8 } = {}) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!ctype.includes('image')) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const tex = new THREE.Texture(bitmap);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

/**
 * V3 (#139): Wire real photo-scanned Poly Haven CC0 PBR detail maps
 * (`/textures/pbr/{marble,roof,wood,granite}/{nor,rough}.webp`) onto large flat
 * palace marble terraces, curved roof slopes, weathered timber beams, and courtyard
 * flagstones with 100% silent fallback if files are absent.
 */
export async function applyPalacePolyHavenDetails(mats) {
  const [
    marbleNor, marbleRough,
    woodNor, woodRough,
    graniteNor, graniteRough,
  ] = await Promise.all([
    loadOptionalWebp(publicUrl('/textures/pbr/marble/nor.webp'),   { repeatX: 2, repeatY: 2 }),
    loadOptionalWebp(publicUrl('/textures/pbr/marble/rough.webp'), { repeatX: 2, repeatY: 2 }),
    loadOptionalWebp(publicUrl('/textures/pbr/wood/nor.webp'),     { repeatX: 2, repeatY: 2 }),
    loadOptionalWebp(publicUrl('/textures/pbr/wood/rough.webp'),   { repeatX: 2, repeatY: 2 }),
    loadOptionalWebp(publicUrl('/textures/pbr/granite/nor.webp'),  { repeatX: 2, repeatY: 2 }),
    loadOptionalWebp(publicUrl('/textures/pbr/granite/rough.webp'),{ repeatX: 2, repeatY: 2 }),
  ]);

  const loaded = [];
  if (marbleNor || marbleRough) {
    for (const k of ['marble', 'marbleShadow', 'interiorMarble']) {
      const m = mats[k];
      if (!m) continue;
      if (marbleNor) {
        m.bumpMap = null;
        m.normalMap = marbleNor;
        m.normalScale = new THREE.Vector2(0.45, 0.45);
      }
      if (marbleRough) {
        m.roughnessMap = marbleRough;
        m.roughness = k === 'marbleShadow' ? 0.88 : 0.70;
      }
      m.needsUpdate = true;
    }
    loaded.push('marble');
  }
  if ((woodNor || woodRough) && mats.lacquer) {
    if (woodNor) {
      mats.lacquer.bumpMap = null;
      mats.lacquer.normalMap = woodNor;
      mats.lacquer.normalScale = new THREE.Vector2(0.55, 0.55);
    }
    if (woodRough) {
      mats.lacquer.roughnessMap = woodRough;
      mats.lacquer.roughness = 0.72;
    }
    mats.lacquer.needsUpdate = true;
    loaded.push('wood');
  }
  if (graniteNor || graniteRough) {
    for (const k of ['courtyard', 'interiorFloor']) {
      const m = mats[k];
      if (!m) continue;
      if (graniteNor) {
        m.bumpMap = null;
        m.normalMap = graniteNor;
        m.normalScale = new THREE.Vector2(k === 'interiorFloor' ? 0.30 : 0.48, k === 'interiorFloor' ? 0.30 : 0.48);
      }
      if (graniteRough) {
        m.roughnessMap = graniteRough;
        m.roughness = k === 'interiorFloor' ? 0.38 : 0.62;
      }
      m.needsUpdate = true;
    }
    loaded.push('granite');
  }
  return loaded;
}
