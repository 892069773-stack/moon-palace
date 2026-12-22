// ============================================================================
//  src/zones/plaza/textures.js — Procedural textures, PRNG & geometry helpers
//  Owner: @plaza  |  100% procedural (Canvas + noise), zero external assets.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Deterministic PRNG (Mulberry32)
export function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D tileable value noise + FBM
function hash2(ix, iy, p) {
  const x = ((ix % p) + p) % p;
  const y = ((iy % p) + p) % p;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u, v, period) {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, period);
  const b = hash2(ix + 1, iy, period);
  const c = hash2(ix, iy + 1, period);
  const d = hash2(ix + 1, iy + 1, period);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function tileFbm(u, v, basePeriod = 8, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0, p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, p) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

// Safe geometry normalization & merge (guarantees matching non-indexed pos/norm/uv)
export function safeMerge(geoms) {
  const list = [];
  for (const raw of geoms) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip any mismatched extra attributes
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  if (!merged) throw new Error('plaza safeMerge failed');
  return merged;
}

// Helper to configure repeating canvas textures cleanly
function makeRepeatTex(canvas, repeatX, repeatY, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 1. Courtyard Flagstone Texture Set (varied irregular slab sizes & tones,
//    darker solemn lunar stone ~25% deeper, rich wet-vs-matte roughness contrast)
// ---------------------------------------------------------------------------
export function createFlagstoneTextures(repeatX = 16, repeatY = 21) {
  const size = 1024;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cRgh = document.createElement('canvas'); cRgh.width = cRgh.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxR = cRgh.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  // Deep recessed wet/frosted stone mortar joints
  ctxC.fillStyle = '#1f2633'; ctxC.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#ececec'; ctxR.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#141414'; ctxB.fillRect(0, 0, size, size);

  const rng = createRng(90421);
  // Irregular varied course heights (NOT uniform rows!) normalized to exact 1024px
  const rowWeights = [0.78, 1.28, 0.92, 1.36, 0.72, 1.18, 0.86, 1.12];
  const rwSum = rowWeights.reduce((a, b) => a + b, 0);
  const joint = 6;

  let yCur = 0;
  for (let r = 0; r < rowWeights.length; r++) {
    const rowH = (r === rowWeights.length - 1) ? (size - yCur) : Math.round((rowWeights[r] / rwSum) * size);
    const y0 = yCur;
    yCur += rowH;

    // Vary 3 to 6 unequal slabs per course with wide width diversity
    const cols = 3 + Math.floor(rng() * 4);
    const weights = [];
    let wSum = 0;
    for (let c = 0; c < cols; c++) {
      const w = 0.55 + rng() * 0.95;
      weights.push(w); wSum += w;
    }
    const rowOffset = -Math.round(rng() * size * 0.65);

    for (let pass = 0; pass < 2; pass++) {
      let x = rowOffset + pass * size;
      for (let c = 0; c < cols; c++) {
        const w = (weights[c] / wSum) * size;
        if (x + w >= 0 && x <= size) {
          const slabRng = createRng(r * 1301 + c * 277 + 43);
          // Darker overall (~25-30% deeper) with bold per-slab tonal variation (dark slate to cool limestone)
          const baseShade = 94 + Math.floor(slabRng() * 54); // 94..148 (previously ~137..167)
          const coolShift = 8 + Math.floor(slabRng() * 18);
          const rC = Math.max(48, Math.min(182, baseShade - 6 + Math.floor((slabRng() - 0.5) * 12)));
          const gC = Math.max(54, Math.min(190, baseShade + 1));
          const bC = Math.max(66, Math.min(208, baseShade + coolShift));

          const sx = x + joint * 0.5;
          const sy = y0 + joint * 0.5;
          const sw = Math.max(8, w - joint);
          const sh = Math.max(8, rowH - joint);

          // Hand-dressed subtle tonal slope across each stone block
          const grad = ctxC.createLinearGradient(sx, sy, sx + sw, sy + sh);
          grad.addColorStop(0, `rgb(${rC + 9},${gC + 10},${bC + 12})`);
          grad.addColorStop(1, `rgb(${Math.max(30, rC - 12)},${Math.max(34, gC - 11)},${Math.max(42, bC - 8)})`);
          ctxC.fillStyle = grad;
          ctxC.fillRect(sx, sy, sw, sh);

          // Subtle weathered moonlit chamfer highlight along top/left edges
          ctxC.strokeStyle = `rgba(195, 214, 240, ${0.10 + slabRng() * 0.12})`;
          ctxC.lineWidth = 1.6;
          ctxC.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);

          // Occasional subtle subdivided stone patch (breaks visual rhythm even further!)
          if (sw > 180 && sh > 110 && slabRng() > 0.62) {
            const splitX = sx + sw * (0.35 + slabRng() * 0.30);
            ctxC.fillStyle = '#202735';
            ctxC.fillRect(splitX - 2, sy, 4, sh);
            ctxB.fillStyle = '#181818';
            ctxB.fillRect(splitX - 2, sy, 4, sh);
          }

          // Wide wet-vs-matte roughness contrast per slab (0.20..0.66 -> 52..168) for crisp wet sheen
          const rVal = 52 + Math.floor(slabRng() * 114);
          ctxR.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
          ctxR.fillRect(sx, sy, sw, sh);

          // Beveled bump height per slab (slight height jitter between adjacent stones)
          const bVal = 162 + Math.floor(slabRng() * 68);
          ctxB.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
          ctxB.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);
          ctxB.strokeStyle = `rgb(102,102,102)`;
          ctxB.lineWidth = 3;
          ctxB.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);

          // Weathering hairline cracks & chipped stone edges
          if (slabRng() > 0.35) {
            ctxC.strokeStyle = 'rgba(28, 36, 50, 0.45)';
            ctxC.lineWidth = 1.3;
            ctxB.strokeStyle = 'rgba(48, 48, 48, 0.78)';
            ctxB.lineWidth = 1.3;
            const cx0 = sx + slabRng() * sw;
            const cy0 = sy + slabRng() * sh;
            ctxC.beginPath(); ctxB.beginPath();
            ctxC.moveTo(cx0, cy0); ctxB.moveTo(cx0, cy0);
            let px = cx0, py = cy0;
            for (let k = 0; k < 5; k++) {
              px += (slabRng() - 0.5) * sw * 0.36;
              py += (slabRng() - 0.5) * sh * 0.44;
              ctxC.lineTo(px, py); ctxB.lineTo(px, py);
            }
            ctxC.stroke(); ctxB.stroke();
          }
        }
        x += w;
      }
    }
  }

  // Pixel-level mineral grain, organic damp weathering & faint hoarfrost veins
  const imgC = ctxC.getImageData(0, 0, size, size);
  const imgR = ctxR.getImageData(0, 0, size, size);
  const imgB = ctxB.getImageData(0, 0, size, size);
  const dC = imgC.data, dR = imgR.data, dB = imgB.data;

  const gSize = 256;
  const fbmGrid = new Float32Array(gSize * gSize);
  const frostGrid = new Float32Array(gSize * gSize);
  for (let gy = 0; gy < gSize; gy++) {
    const v = gy / gSize;
    for (let gx = 0; gx < gSize; gx++) {
      const u = gx / gSize;
      fbmGrid[gy * gSize + gx] = tileFbm(u, v, 8, 4);
      frostGrid[gy * gSize + gx] = tileFbm(u + 0.37, v + 0.61, 16, 3);
    }
  }

  for (let y = 0; y < size; y++) {
    const gy = (y >> 2);
    for (let x = 0; x < size; x++) {
      const gx = (x >> 2);
      const idx = (y * size + x) * 4;
      const n = fbmGrid[gy * gSize + gx];
      const f = frostGrid[gy * gSize + gx];
      const fine = (((x * 1664525 + y * 1013904223) >>> 24) / 255 - 0.5) * 18;

      const delta = (n - 0.5) * 40 + fine;
      const isJoint = dB[idx] < 92;
      const frostAmt = isJoint
        ? Math.max(0, (f - 0.52) * 1.1)
        : Math.max(0, (f - 0.72) * 0.85);

      dC[idx]     = Math.max(0, Math.min(255, dC[idx]     + delta + frostAmt * 48));
      dC[idx + 1] = Math.max(0, Math.min(255, dC[idx + 1] + delta + frostAmt * 58));
      dC[idx + 2] = Math.max(0, Math.min(255, dC[idx + 2] + delta + frostAmt * 74));

      // Strong wet-sheen variation (damp streaks glossy, frost patches matte)
      const rDelta = (0.5 - n) * 68 + frostAmt * 55 + fine * 0.6;
      dR[idx] = dR[idx + 1] = dR[idx + 2] = Math.max(32, Math.min(242, dR[idx] + rDelta));

      const bDelta = (n - 0.5) * 38 + fine * 0.9;
      dB[idx] = dB[idx + 1] = dB[idx + 2] = Math.max(0, Math.min(255, dB[idx] + bDelta));
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: makeRepeatTex(cCol, repeatX, repeatY, true),
    roughnessMap: makeRepeatTex(cRgh, repeatX, repeatY, false),
    bumpMap: makeRepeatTex(cBmp, repeatX, repeatY, false),
  };
}

// ---------------------------------------------------------------------------
// 2. Central Imperial Walkway Texture Set (staggered ashlar weathered white
//    stone — ~25% deeper & richer variation than v1, wet moonlit polish)
// ---------------------------------------------------------------------------
export function createImperialWalkwayTextures(repeatX = 1, repeatY = 1) {
  const size = 512;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cRgh = document.createElement('canvas'); cRgh.width = cRgh.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxR = cRgh.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  // Deep fine mortar
  ctxC.fillStyle = '#475266'; ctxC.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#d4d4d4'; ctxR.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#3c3c3c'; ctxB.fillRect(0, 0, size, size);

  const rng = createRng(44109);
  // Staggered running-bond courses with varied row heights (breaks sterile grid look!)
  const rowWeights = [0.90, 1.24, 0.82, 1.18, 0.96, 1.10];
  const rwSum = rowWeights.reduce((a, b) => a + b, 0);
  const gap = 3.5;

  let yCur = 0;
  for (let r = 0; r < rowWeights.length; r++) {
    const rh = (r === rowWeights.length - 1) ? (size - yCur) : Math.round((rowWeights[r] / rwSum) * size);
    const y0 = yCur;
    yCur += rh;

    const cols = (r % 2 === 0) ? 3 : 4;
    const wts = [];
    let wSum = 0;
    for (let c = 0; c < cols; c++) { const w = 0.72 + rng() * 0.56; wts.push(w); wSum += w; }
    const xOff = -Math.round(((r * 0.37) % 1.0) * size * 0.55);

    for (let pass = 0; pass < 2; pass++) {
      let x = xOff + pass * size;
      for (let c = 0; c < cols; c++) {
        const cw = (wts[c] / wSum) * size;
        if (x + cw >= 0 && x <= size) {
          const sRng = createRng(r * 733 + c * 149 + 9);
          // Deeper solemn pale marble (142..182 instead of glaring 205..225) with per-slab tone diversity
          const shade = 144 + Math.floor(sRng() * 38);
          const sx = x + gap * 0.5;
          const sy = y0 + gap * 0.5;
          const sw = Math.max(6, cw - gap);
          const sh = Math.max(6, rh - gap);

          const grad = ctxC.createLinearGradient(sx, sy, sx + sw, sy + sh);
          grad.addColorStop(0, `rgb(${shade + 5},${shade + 9},${Math.min(255, shade + 18)})`);
          grad.addColorStop(1, `rgb(${shade - 10},${shade - 6},${Math.min(255, shade + 6)})`);
          ctxC.fillStyle = grad;
          ctxC.fillRect(sx, sy, sw, sh);

          // Delicate marble veining & mineral flecks
          ctxC.strokeStyle = `rgba(98, 114, 140, ${0.18 + sRng() * 0.16})`;
          ctxC.lineWidth = 1.3;
          for (let v = 0; v < 2; v++) {
            ctxC.beginPath();
            let vx = sx + sRng() * sw, vy = sy;
            ctxC.moveTo(vx, vy);
            for (let k = 1; k <= 4; k++) {
              vx += (sRng() - 0.5) * 32;
              vy = sy + (k / 4) * sh;
              ctxC.lineTo(vx, vy);
            }
            ctxC.stroke();
          }

          // Polished wet-sheen imperial stone roughness (0.18..0.44 -> 46..112)
          const rv = 46 + Math.floor(sRng() * 64);
          ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
          ctxR.fillRect(sx, sy, sw, sh);

          const bv = 192 + Math.floor(sRng() * 42);
          ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
          ctxB.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
        }
        x += cw;
      }
    }
  }

  return {
    map: makeRepeatTex(cCol, repeatX, repeatY, true),
    roughnessMap: makeRepeatTex(cRgh, repeatX, repeatY, false),
    bumpMap: makeRepeatTex(cBmp, repeatX, repeatY, false),
  };
}

// ---------------------------------------------------------------------------
// 3. White Carved Marble Texture (balustrades, pool coping, plinths)
// ---------------------------------------------------------------------------
export function createMarbleTextures() {
  const size = 512;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dC = imgC.data, dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = tileFbm(u, v, 6, 4);
      const vein = Math.sin((u * 4.0 + v * 2.0 + n1 * 2.8) * Math.PI * 2.0);
      const veinMask = Math.pow(Math.abs(vein), 0.35);
      const base = 204 + veinMask * 26 + (n1 - 0.5) * 18;
      const idx = (y * size + x) * 4;
      dC[idx]     = Math.min(255, base - 4);
      dC[idx + 1] = Math.min(255, base + 2);
      dC[idx + 2] = Math.min(255, base + 12);
      dC[idx + 3] = 255;

      const b = Math.max(0, Math.min(255, 160 + (n1 - 0.5) * 70 + veinMask * 20));
      dB[idx] = dB[idx + 1] = dB[idx + 2] = b;
      dB[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: makeRepeatTex(cCol, 2, 2, true),
    bumpMap: makeRepeatTex(cBmp, 2, 2, false),
  };
}

// ---------------------------------------------------------------------------
// 4. Weathered Granite & Patinated Bronze Textures (lanterns & incense burner)
// ---------------------------------------------------------------------------
export function createGraniteTextures() {
  const size = 512;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxB = cBmp.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dC = imgC.data, dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = tileFbm(u, v, 10, 4);
      const speckle = (((x * 1664525 + y * 1013904223) >>> 24) / 255 - 0.5) * 28;
      const g = Math.max(45, Math.min(220, 128 + (n - 0.5) * 58 + speckle));
      const idx = (y * size + x) * 4;
      dC[idx]     = g - 5;
      dC[idx + 1] = g;
      dC[idx + 2] = Math.min(255, g + 10);
      dC[idx + 3] = 255;
      const b = Math.max(0, Math.min(255, 128 + (n - 0.5) * 110 + speckle * 1.4));
      dB[idx] = dB[idx + 1] = dB[idx + 2] = b;
      dB[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: makeRepeatTex(cCol, 2, 2, true),
    bumpMap: makeRepeatTex(cBmp, 2, 2, false),
  };
}

export function createBronzeTextures() {
  const size = 512;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxB = cBmp.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dC = imgC.data, dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = tileFbm(u, v, 8, 4);
      const patina = Math.max(0, (n - 0.54) * 2.4);
      // Dark ancient slate-bronze with subtle cool celadon verdigris patina
      const r = 42 + patina * 28 + (n - 0.5) * 16;
      const g = 50 + patina * 58 + (n - 0.5) * 18;
      const b = 56 + patina * 56 + (n - 0.5) * 20;
      const idx = (y * size + x) * 4;
      dC[idx]     = Math.max(18, Math.min(180, r));
      dC[idx + 1] = Math.max(22, Math.min(195, g));
      dC[idx + 2] = Math.max(26, Math.min(205, b));
      dC[idx + 3] = 255;

      // Subtle archaic horizontal meander relief lines in bump
      const band = Math.sin(v * Math.PI * 16.0) * 0.5 + 0.5;
      const fret = (Math.sin(u * Math.PI * 32.0) * Math.sin(v * Math.PI * 32.0) > 0.25) ? 24 : 0;
      const bv = Math.max(0, Math.min(255, 115 + (n - 0.5) * 80 + band * 26 + fret));
      dB[idx] = dB[idx + 1] = dB[idx + 2] = bv;
      dB[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: makeRepeatTex(cCol, 2, 2, true),
    bumpMap: makeRepeatTex(cBmp, 2, 2, false),
  };
}

// ---------------------------------------------------------------------------
// 5. Ancient Osmanthus Bark Texture (silvered fissured wood + pale lichen)
// ---------------------------------------------------------------------------
export function createBarkTextures() {
  const size = 512;
  const cCol = document.createElement('canvas'); cCol.width = cCol.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxB = cBmp.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dC = imgC.data, dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Stretched vertical fissures
      const warp = tileFbm(u, v, 4, 3) * 0.14;
      const ridge = tileFbm(u + warp, v * 0.25, 16, 4);
      const fissure = Math.pow(ridge, 1.45);
      const frost = Math.max(0, (tileFbm(u + 0.2, v + 0.5, 12, 3) - 0.62) * 2.2);
      const base = 46 + fissure * 68 + frost * 62;
      const idx = (y * size + x) * 4;
      dC[idx]     = Math.min(220, base - 3);
      dC[idx + 1] = Math.min(228, base + 2);
      dC[idx + 2] = Math.min(240, base + 14);
      dC[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, fissure * 240));
      dB[idx] = dB[idx + 1] = dB[idx + 2] = bv;
      dB[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: makeRepeatTex(cCol, 2, 4, true),
    bumpMap: makeRepeatTex(cBmp, 2, 4, false),
  };
}

// ---------------------------------------------------------------------------
// 6. Soft Glow Sprite Texture (lantern atmospheric halo)
// ---------------------------------------------------------------------------
export function createGlowSpriteTexture() {
  const size = 256;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(235, 248, 255, 1.0)');
  g.addColorStop(0.22, 'rgba(182, 224, 255, 0.58)');
  g.addColorStop(0.55, 'rgba(118, 178, 240, 0.16)');
  g.addColorStop(1.0, 'rgba(80, 130, 210, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 7. Botanical Translucent Osmanthus Blossom Sprig Texture (512x512 RGBA)
//    Soft airy cluster of dozens of delicate 4-petal 桂花 florets with misty
//    translucent glow — eliminates flat white polygon cutout look!
// ---------------------------------------------------------------------------
export function createOsmanthusBlossomSpriteTexture() {
  const size = 512;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rng = createRng(55219);
  const cx = size * 0.5, cy = size * 0.5;

  // Ultra-soft misty lunar blossom bloom bed (pale silver-ivory mist, never neon blue)
  const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.44);
  bg.addColorStop(0.0, 'rgba(205, 214, 224, 0.20)');
  bg.addColorStop(0.45, 'rgba(182, 196, 214, 0.10)');
  bg.addColorStop(1.0, 'rgba(150, 168, 192, 0.0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Delicate dark-silver branching flower stems radiating organically
  ctx.strokeStyle = 'rgba(42, 58, 78, 0.55)';
  ctx.lineCap = 'round';
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const len = 75 + rng() * 115;
    ctx.lineWidth = 2.2 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + 0.25) * len * 0.55,
      cy + Math.sin(a + 0.25) * len * 0.55,
      cx + Math.cos(a) * len,
      cy + Math.sin(a) * len
    );
    ctx.stroke();
  }

  // A few dainty translucent silver-slate baby laurel leaves tucked beneath florets
  for (let l = 0; l < 16; l++) {
    const a = rng() * Math.PI * 2;
    const r = 30 + Math.sqrt(rng()) * 145;
    const lx = cx + Math.cos(a) * r;
    const ly = cy + Math.sin(a) * r;
    const ang = a + (rng() - 0.5) * 1.1;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.fillStyle = `rgba(38, 56, 78, ${0.42 + rng() * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18 + rng() * 12, 6 + rng() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Paint ~58 tiny, delicate 4-petal 桂花 osmanthus blossoms in airy organic sub-clusters
  for (let f = 0; f < 58; f++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.72) * (size * 0.40);
    const fx = cx + Math.cos(a) * r;
    const fy = cy + Math.sin(a) * r;
    const edgeFade = 1.0 - Math.max(0, (r / (size * 0.42) - 0.55) / 0.45);
    const pSize = (8.5 + rng() * 11.5) * (0.65 + 0.35 * edgeFade);
    const alpha = (0.38 + rng() * 0.52) * (0.45 + 0.55 * edgeFade);
    const rot = rng() * Math.PI * 2;

    // Soft tiny halo around each individual blossom
    const halo = ctx.createRadialGradient(fx, fy, 1, fx, fy, pSize * 2.1);
    halo.addColorStop(0, `rgba(222, 228, 236, ${alpha * 0.34})`);
    halo.addColorStop(1, 'rgba(185, 200, 218, 0.0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(fx, fy, pSize * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // 4 delicate rounded petals per 桂花 floret (pale lunar silver-ivory with subtle cream heart)
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(rot);
    const tintR = 214 + Math.floor(rng() * 24);
    const tintG = 216 + Math.floor(rng() * 24);
    const tintB = 212 + Math.floor(rng() * 26);
    ctx.fillStyle = `rgba(${tintR}, ${tintG}, ${tintB}, ${alpha})`;
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 2);
      ctx.beginPath();
      ctx.ellipse(pSize * 0.62, 0, pSize * 0.62, pSize * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Tiny frosty-cream flower heart
    ctx.fillStyle = `rgba(242, 238, 224, ${Math.min(1, alpha * 1.15)})`;
    ctx.beginPath();
    ctx.arc(0, 0, pSize * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 8. Moonlit Evergreen Laurel Foliage Sprig Texture (512x512 RGBA)
//    Feathery botanical leaf cluster silhouette for the dark under-canopy.
// ---------------------------------------------------------------------------
export function createLaurelLeafSpriteTexture() {
  const size = 512;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rng = createRng(88317);
  const cx = size * 0.5, cy = size * 0.5;

  // Fine branching woody twigs
  ctx.strokeStyle = 'rgba(26, 36, 48, 0.85)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const len = 110 + rng() * 80;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }

  // ~44 overlapping elongated pointed laurel leaves
  for (let i = 0; i < 44; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.65) * 165;
    const lx = cx + Math.cos(a) * r;
    const ly = cy + Math.sin(a) * r;
    const ang = a + (rng() - 0.5) * 0.9;
    const len = 34 + rng() * 28;
    const wid = 11 + rng() * 9;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    const shade = 34 + Math.floor(rng() * 34);
    const grad = ctx.createLinearGradient(-len * 0.6, 0, len * 0.6, 0);
    grad.addColorStop(0, `rgba(${shade - 6}, ${shade + 8}, ${shade + 22}, 0.96)`);
    grad.addColorStop(1, `rgba(${shade + 14}, ${shade + 32}, ${shade + 50}, 0.92)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-len * 0.6, 0);
    ctx.quadraticCurveTo(0, -wid, len * 0.65, 0);
    ctx.quadraticCurveTo(0, wid, -len * 0.6, 0);
    ctx.fill();

    // Subtle moonlit center midrib vein
    ctx.strokeStyle = `rgba(${shade + 42}, ${shade + 62}, ${shade + 84}, 0.38)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.lineTo(len * 0.5, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
