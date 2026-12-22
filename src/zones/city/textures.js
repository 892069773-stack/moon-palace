// ============================================================================
//  src/zones/city/textures.js — Procedural canvas textures & seeded PRNG
// ============================================================================
import * as THREE from 'three';
import { publicUrl } from '../../config/publicUrl.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finishTex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Blue-black glazed clay roof tiles (青瓦 / 筒瓦) with subtle moonlit ridge sheen.
 * Tuned so curved roofs still read as rich dark-indigo tiles even inside mountain shadow!
 */
function createRoofTileTextures() {
  const W = 512, H = 512;
  const [cCol, gCol] = makeCanvas(W, H);
  const [cBump, gBump] = makeCanvas(W, H);
  const rand = mulberry32(101);

  gCol.fillStyle = '#1d263a';
  gCol.fillRect(0, 0, W, H);
  gBump.fillStyle = '#404040';
  gBump.fillRect(0, 0, W, H);

  const cols = 16;
  const rows = 20;
  const cw = W / cols;
  const rh = H / rows;

  for (let i = 0; i < cols; i++) {
    const x = i * cw;
    const grad = gCol.createLinearGradient(x, 0, x + cw, 0);
    grad.addColorStop(0.0, '#121826');
    grad.addColorStop(0.25, '#25314a');
    grad.addColorStop(0.55, '#344466');
    grad.addColorStop(0.82, '#1f293e');
    grad.addColorStop(1.0, '#101522');
    gCol.fillStyle = grad;
    gCol.fillRect(x, 0, cw, H);

    const bGrad = gBump.createLinearGradient(x, 0, x + cw, 0);
    bGrad.addColorStop(0.0, '#181818');
    bGrad.addColorStop(0.35, '#8a8a8a');
    bGrad.addColorStop(0.55, '#efefef');
    bGrad.addColorStop(0.8, '#666666');
    bGrad.addColorStop(1.0, '#181818');
    gBump.fillStyle = bGrad;
    gBump.fillRect(x, 0, cw, H);
  }

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    for (let i = 0; i < cols; i++) {
      const shade = (rand() - 0.5) * 18;
      const v = Math.max(12, Math.min(64, Math.round(34 + shade)));
      gCol.fillStyle = `rgba(${v}, ${v + 8}, ${v + 24}, 0.24)`;
      gCol.fillRect(i * cw + 1, y + 1, cw - 2, rh - 3);
    }
    gCol.fillStyle = 'rgba(5, 8, 16, 0.72)';
    gCol.fillRect(0, y + rh - 3, W, 3);
    gCol.fillStyle = 'rgba(165, 190, 235, 0.22)';
    gCol.fillRect(0, y, W, 2);

    gBump.fillStyle = '#101010';
    gBump.fillRect(0, y + rh - 3, W, 3);
    gBump.fillStyle = '#ffffff';
    gBump.fillRect(0, y, W, 2);
  }

  for (let k = 0; k < 1400; k++) {
    const x = rand() * W, y = rand() * H;
    const a = 0.04 + rand() * 0.07;
    gCol.fillStyle = `rgba(175, 198, 240, ${a.toFixed(3)})`;
    gCol.fillRect(x, y, 2, 2);
  }

  return {
    map: finishTex(cCol, 2, 2, true),
    bumpMap: finishTex(cBump, 2, 2, false),
  };
}

/**
 * Ancient Chinese timber-and-plaster facade texture + delicate warm AMBER-GOLD lattice windows.
 * Sparse lit windows (1 upper bay, 1 subtle ground doorway glow) so the city reads as dim & hushed,
 * with warm amber seams rather than neon red checkerboards!
 */
function createFacadeTextures() {
  const W = 512, H = 512;
  const [cCol, gCol] = makeCanvas(W, H);
  const [cEmi, gEmi] = makeCanvas(W, H);
  const [cBump, gBump] = makeCanvas(W, H);
  const rand = mulberry32(202);

  gCol.fillStyle = '#2d303c';
  gCol.fillRect(0, 0, W, H);
  gEmi.fillStyle = '#000000';
  gEmi.fillRect(0, 0, W, H);
  gBump.fillStyle = '#707070';
  gBump.fillRect(0, 0, W, H);

  for (let i = 0; i < 420; i++) {
    const x = rand() * W, y = rand() * H, r = 8 + rand() * 34;
    const v = 28 + Math.floor(rand() * 28);
    gCol.fillStyle = `rgba(${v}, ${v + 2}, ${v + 8}, 0.16)`;
    gCol.beginPath();
    gCol.arc(x, y, r, 0, Math.PI * 2);
    gCol.fill();
  }

  const beamColor = '#1c1616';
  const lacquerAccent = '#381e1c';

  // Stone base plinth
  gCol.fillStyle = '#383c48';
  gCol.fillRect(0, H - 56, W, 56);
  gBump.fillStyle = '#909090';
  gBump.fillRect(0, H - 56, W, 56);

  for (const by of [0, 18, 240, 260, H - 62]) {
    gCol.fillStyle = by === 240 ? lacquerAccent : beamColor;
    gCol.fillRect(0, by, W, 20);
    gBump.fillStyle = '#c0c0c0';
    gBump.fillRect(0, by, W, 20);
  }

  const bays = 4;
  const bw = W / bays;
  for (let b = 0; b < bays; b++) {
    const x0 = b * bw;
    gCol.fillStyle = lacquerAccent;
    gCol.fillRect(x0, 0, 14, H);
    gCol.fillRect(x0 + bw - 8, 0, 8, H);
    gBump.fillStyle = '#d0d0d0';
    gBump.fillRect(x0, 0, 14, H);

    // Upper storey recessed wooden lattice window — smaller, varied dim paper-lamp leak
    const wx = x0 + 30, wy = 78, ww = bw - 56, wh = 86;
    const upperLit = b === 1;
    gCol.fillStyle = upperLit ? '#3a2b1d' : '#151720';
    gCol.fillRect(wx, wy, ww, wh);
    gBump.fillStyle = '#303030';
    gBump.fillRect(wx, wy, ww, wh);

    if (upperLit) {
      // Soft recessed paper-lamp amber glow (dim & organic, never flat orange grid)
      const wg = gEmi.createRadialGradient(
        wx + ww * 0.45, wy + wh * 0.62, 3,
        wx + ww * 0.5, wy + wh * 0.52, ww * 0.62
      );
      wg.addColorStop(0.0, '#ffd89a');
      wg.addColorStop(0.50, '#b87634');
      wg.addColorStop(1.0, '#180c04');
      gEmi.fillStyle = wg;
      gEmi.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
    }

    // Thick aged wooden lattice mullions
    gCol.strokeStyle = '#181211';
    gCol.lineWidth = 5;
    gEmi.strokeStyle = '#000000';
    gEmi.lineWidth = 6;
    gCol.strokeRect(wx, wy, ww, wh);
    for (let gx = 1; gx < 3; gx++) {
      const px = wx + (ww * gx) / 3;
      gCol.beginPath(); gCol.moveTo(px, wy); gCol.lineTo(px, wy + wh); gCol.stroke();
      gEmi.beginPath(); gEmi.moveTo(px, wy); gEmi.lineTo(px, wy + wh); gEmi.stroke();
    }
    for (let gy = 1; gy < 3; gy++) {
      const py = wy + (wh * gy) / 3;
      gCol.beginPath(); gCol.moveTo(wx, py); gCol.lineTo(wx + ww, py); gCol.stroke();
      gEmi.beginPath(); gEmi.moveTo(wx, py); gEmi.lineTo(wx + ww, py); gEmi.stroke();
    }

    // Ground floor shuttered doorway — only thin warm transom/crack leak on bay 2
    const dx = x0 + 22, dy = 294, dw = bw - 38, dh = 150;
    const lowerLit = b === 2;
    gCol.fillStyle = lowerLit ? '#3a2718' : '#191514';
    gCol.fillRect(dx, dy, dw, dh);
    if (lowerLit) {
      const lg = gEmi.createLinearGradient(dx, dy, dx, dy + dh * 0.36);
      lg.addColorStop(0.0, '#ffd088');
      lg.addColorStop(0.65, '#9e6226');
      lg.addColorStop(1.0, '#120802');
      gEmi.fillStyle = lg;
      gEmi.fillRect(dx + 6, dy + 6, dw - 12, dh * 0.30);
    }
    for (let px = dx; px <= dx + dw; px += 14) {
      gCol.fillStyle = '#100d0d';
      gCol.fillRect(px, dy, 3, dh);
      gEmi.fillStyle = '#000000';
      gEmi.fillRect(px, dy, 4, dh);
    }
    gCol.fillStyle = '#161110';
    gCol.fillRect(dx, dy + dh * 0.38, dw, 10);
    gEmi.fillStyle = '#000000';
    gEmi.fillRect(dx, dy + dh * 0.38, dw, 14);
  }

  return {
    map: finishTex(cCol, 1, 1, true),
    emissiveMap: finishTex(cEmi, 1, 1, true),
    bumpMap: finishTex(cBump, 1, 1, false),
  };
}

function createStoneWallTextures() {
  const W = 512, H = 512;
  const [cCol, gCol] = makeCanvas(W, H);
  const [cBump, gBump] = makeCanvas(W, H);
  const rand = mulberry32(303);

  gCol.fillStyle = '#252a36';
  gCol.fillRect(0, 0, W, H);
  gBump.fillStyle = '#252525';
  gBump.fillRect(0, 0, W, H);

  const rows = 16;
  const rh = H / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 8;
    const cw = W / cols;
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset;
      const y = r * rh;
      const tone = 44 + Math.floor(rand() * 28);
      gCol.fillStyle = `rgb(${tone}, ${tone + 5}, ${tone + 15})`;
      gCol.fillRect(x + 2, y + 2, cw - 4, rh - 4);

      const bTone = 120 + Math.floor(rand() * 80);
      gBump.fillStyle = `rgb(${bTone}, ${bTone}, ${bTone})`;
      gBump.fillRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }
  for (let s = 0; s < 40; s++) {
    const x = rand() * W;
    const w = 4 + rand() * 14;
    const g = gCol.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(8, 10, 16, 0.32)');
    g.addColorStop(0.6, 'rgba(10, 14, 18, 0.10)');
    g.addColorStop(1, 'rgba(8, 10, 16, 0.38)');
    gCol.fillStyle = g;
    gCol.fillRect(x, 0, w, H);
  }

  return {
    map: finishTex(cCol, 2, 1, true),
    bumpMap: finishTex(cBump, 2, 1, false),
  };
}

function createCobbleTextures() {
  const W = 512, H = 512;
  const [cCol, gCol] = makeCanvas(W, H);
  const [cBump, gBump] = makeCanvas(W, H);
  const [cRough, gRough] = makeCanvas(W, H);
  const rand = mulberry32(404);

  gCol.fillStyle = '#151924';
  gCol.fillRect(0, 0, W, H);
  gBump.fillStyle = '#383838';
  gBump.fillRect(0, 0, W, H);
  gRough.fillStyle = '#c4c4c4';
  gRough.fillRect(0, 0, W, H);

  // Finer coursed ancient granite flagstones with subtle natural variation (no giant checkerboard contrast!)
  const rows = 20, cols = 10;
  const rh = H / rows, cw = W / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.48) + (rand() - 0.5) * 4;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off;
      const y = r * rh;
      const v = 30 + Math.floor(rand() * 11);
      gCol.fillStyle = `rgb(${v}, ${v + 4}, ${v + 12})`;
      gCol.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);

      const bv = 148 + Math.floor(rand() * 44);
      gBump.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      gBump.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);

      const rv = 135 + Math.floor(rand() * 45);
      gRough.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      gRough.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
    }
  }
  // Subtle damp stone weathering speckles
  for (let k = 0; k < 600; k++) {
    const x = rand() * W, y = rand() * H, r = 2 + rand() * 8;
    gCol.fillStyle = 'rgba(18, 22, 34, 0.14)';
    gCol.beginPath(); gCol.arc(x, y, r, 0, Math.PI * 2); gCol.fill();
  }

  return {
    map: finishTex(cCol, 112, 84, true),
    bumpMap: finishTex(cBump, 112, 84, false),
    roughnessMap: finishTex(cRough, 112, 84, false),
  };
}

function createCanopyTexture() {
  // V4: 512x512 hand-stitched oiled cloth panels + visible bamboo/timber cross-battens + rope lashings + bump!
  const W = 512, H = 512;
  const [c, g] = makeCanvas(W, H);
  const [cB, gB] = makeCanvas(W, H);
  const rand = mulberry32(505);

  g.fillStyle = '#222634';
  g.fillRect(0, 0, W, H);
  gB.fillStyle = '#5a5a5a';
  gB.fillRect(0, 0, W, H);

  // Stitched patched oiled-canvas strips with weathered warm-brown / dark-indigo value separation
  const strips = 6;
  const sw = W / strips;
  const tones = ['#272c3d', '#332928', '#1f2534', '#392e28', '#242a3a', '#2e272a'];
  for (let i = 0; i < strips; i++) {
    g.fillStyle = tones[i % tones.length];
    g.fillRect(i * sw, 0, sw - 3, H);
    // Heavy double-stitched tarred canvas seam
    g.fillStyle = '#0d1018';
    g.fillRect(i * sw + sw - 4, 0, 4, H);
    g.fillStyle = 'rgba(185, 145, 102, 0.20)';
    for (let sy = 4; sy < H; sy += 14) {
      g.fillRect(i * sw + sw - 7, sy, 3, 6);
    }
    gB.fillStyle = '#222222';
    gB.fillRect(i * sw + sw - 4, 0, 4, H);
  }

  // Cross-running bamboo purlin ribs & timber battens (breaks up flat black slab into authentic carpentry!)
  const ribs = 7;
  const rh = H / ribs;
  for (let r = 0; r < ribs; r++) {
    const ry = Math.round(r * rh);
    g.fillStyle = '#181312';
    g.fillRect(0, ry, W, 11);
    g.fillStyle = 'rgba(148, 104, 68, 0.34)'; // Warm lantern-catching underside bamboo highlight
    g.fillRect(0, ry + 3, W, 3);
    gB.fillStyle = '#efefef';
    gB.fillRect(0, ry, W, 11);
    // Hemp rope lashing knots at rib/seam crossings
    for (let i = 0; i < strips; i++) {
      g.fillStyle = 'rgba(170, 134, 92, 0.42)';
      g.fillRect(i * sw + sw - 10, ry - 2, 12, 14);
      gB.fillStyle = '#ffffff';
      gB.fillRect(i * sw + sw - 9, ry - 1, 10, 12);
    }
  }

  // Woven linen warp/weft grain
  g.strokeStyle = 'rgba(210, 218, 240, 0.055)';
  g.lineWidth = 1;
  for (let y = 0; y < H; y += 5) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  for (let x = 0; x < W; x += 8) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  }

  // Hand-sewn rectangular repair patches with contrasting weathered tones
  for (let p = 0; p < 18; p++) {
    const x = rand() * (W - 64), y = rand() * (H - 54);
    const pw = 32 + rand() * 58, ph = 26 + rand() * 48;
    const warm = rand() < 0.48;
    g.fillStyle = warm
      ? `rgba(${56 + Math.floor(rand() * 26)}, ${42 + Math.floor(rand() * 18)}, ${34 + Math.floor(rand() * 16)}, 0.56)`
      : `rgba(${28 + Math.floor(rand() * 24)}, ${34 + Math.floor(rand() * 24)}, ${48 + Math.floor(rand() * 26)}, 0.54)`;
    g.fillRect(x, y, pw, ph);
    g.strokeStyle = 'rgba(10, 12, 18, 0.65)';
    g.lineWidth = 2;
    g.strokeRect(x, y, pw, ph);
    gB.fillStyle = '#929292';
    gB.fillRect(x, y, pw, ph);
  }

  return {
    map: finishTex(c, 1, 1, true),
    bumpMap: finishTex(cB, 1, 1, false),
  };
}

function createBannerTexture() {
  const W = 128, H = 256;
  const [c, g] = makeCanvas(W, H);

  g.fillStyle = '#4e201b';
  g.fillRect(0, 0, W, H);

  g.strokeStyle = '#1e1010';
  g.lineWidth = 10;
  g.strokeRect(8, 8, W - 16, H - 16);

  g.strokeStyle = 'rgba(218, 165, 95, 0.58)';
  g.lineWidth = 3;
  g.strokeRect(18, 18, W - 36, H - 36);

  g.fillStyle = 'rgba(232, 182, 114, 0.72)';
  g.fillRect(46, 48, 36, 8);
  g.fillRect(60, 42, 8, 52);
  g.fillRect(40, 68, 48, 7);
  g.fillRect(44, 90, 40, 7);

  g.strokeStyle = 'rgba(232, 182, 114, 0.65)';
  g.lineWidth = 6;
  g.strokeRect(42, 124, 44, 42);
  g.fillRect(42, 142, 44, 6);

  g.fillRect(48, 188, 32, 7);
  g.fillRect(40, 206, 48, 7);

  const tex = finishTex(c, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createSoftGlowTexture() {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0.0, 'rgba(255, 222, 162, 1.0)');
  grad.addColorStop(0.25, 'rgba(255, 160, 74, 0.68)');
  grad.addColorStop(0.58, 'rgba(225, 108, 34, 0.24)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tall wispy billowing chimney smoke plume texture (soft & organic, never dotty!).
 */
function createSmokeTexture() {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  const rand = mulberry32(606);
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const x = S * 0.5 + Math.sin(t * 5.2 + rand() * 1.4) * (16 + t * 28);
    const y = S * (0.86 - t * 0.72);
    const r = 24 + t * 44 + rand() * 14;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0.0, 'rgba(176, 198, 232, 0.14)');
    grad.addColorStop(0.5, 'rgba(128, 150, 188, 0.06)');
    grad.addColorStop(1.0, 'rgba(70, 88, 120, 0.0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityMaterials(THREE_NS = THREE) {
  const roofTex = createRoofTileTextures();
  const facadeTex = createFacadeTextures();
  const stoneTex = createStoneWallTextures();
  const cobbleTex = createCobbleTextures();
  const canopyTexSet = createCanopyTexture();
  const canopyTex = canopyTexSet.map;
  const canopyBump = canopyTexSet.bumpMap;
  const bannerTex = createBannerTexture();
  const glowTex = createSoftGlowTexture();
  const smokeTex = createSmokeTexture();

  // Blue-black curved glazed tiles — V4.5: deep dark indigo-slate with crisp cool moonlit ridge/eave
  // edge separation so 2,100 curved roofs read individually in city.png, hero.png & overview.png!
  const roofMat = new THREE_NS.MeshStandardMaterial({
    color: 0x242f48,
    map: roofTex.map,
    bumpMap: roofTex.bumpMap,
    bumpScale: 0.34,
    emissive: new THREE_NS.Color(0x090f1f),
    emissiveIntensity: 0.46,
    roughness: 0.74,
    metalness: 0.04,
    side: THREE_NS.DoubleSide,
  });
  roofMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoofWNorm;\nvarying float vRoofSeed;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec3 rNormL = objectNormal;
        vRoofSeed = 0.5;
        #ifdef USE_INSTANCING
          rNormL = mat3(instanceMatrix) * rNormL;
          vRoofSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        vRoofWNorm = normalize(mat3(modelMatrix) * rNormL);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoofWNorm;\nvarying float vRoofSeed;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // V5: Per-building seeded slate roof albedo variation (0.90..1.06) breaking uniform grid in city.png!
        diffuseColor.rgb *= mix(0.90, 1.06, vRoofSeed);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // V5: Per-building seeded roof roughness variation (±0.06)
        roughnessFactor = clamp(roughnessFactor + (vRoofSeed - 0.5) * 0.12, 0.52, 0.92);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // V4.5 + V5: Crisp cool silver-blue moonlit ridge/eave rim separation (±10% per roof)
        vec3 rN = normalize(normal);
        vec3 rV = normalize(vViewPosition);
        float rFres = pow(1.0 - max(dot(rN, rV), 0.0), 2.7);
        float rUp = smoothstep(0.22, 0.88, vRoofWNorm.y);
        float rMoonSide = 0.45 + 0.55 * clamp(dot(normalize(vRoofWNorm), normalize(vec3(-0.426, 0.669, -0.609))), 0.0, 1.0);
        float rVar = mix(0.90, 1.10, vRoofSeed);
        reflectedLight.indirectSpecular += vec3(0.14, 0.20, 0.34) * rFres * rUp * rMoonSide * rVar * 0.92;`
      );
  };
  roofMat.customProgramCacheKey = () => 'city_roof_ridge_rim_v5';

  const ridgeMat = new THREE_NS.MeshStandardMaterial({
    color: 0x253048,
    emissive: new THREE_NS.Color(0x080d1a),
    emissiveIntensity: 0.40,
    roughness: 0.78,
    metalness: 0.03,
  });

  // Main building walls — weathered timber & plaster with per-instance varied warm amber paper-lamp leaks
  const wallMat = new THREE_NS.MeshStandardMaterial({
    color: 0x9aa4b8,
    map: facadeTex.map,
    bumpMap: facadeTex.bumpMap,
    bumpScale: 0.22,
    emissive: new THREE_NS.Color(0xff9a4a),
    emissiveMap: facadeTex.emissiveMap,
    emissiveIntensity: 0.56,
    roughness: 0.90,
    metalness: 0.02,
  });

  // Instanced wall material variant with per-instance aWinEmit (x: intensity 0..1, y: bay UV shift)
  // V4.5: Lifted emissiveIntensity so selective warm shoji window specks convey living habitation in city/hero/overview!
  const instancedWallMat = wallMat.clone();
  instancedWallMat.emissive = new THREE_NS.Color(0xffa44c);
  instancedWallMat.emissiveIntensity = 1.24;
  instancedWallMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aWinEmit;
        varying vec2 vWinEmit;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWinEmit = aWinEmit;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vWinEmit;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
          vec2 eUv = vec2(fract(vEmissiveMapUv.x + vWinEmit.y), vEmissiveMapUv.y);
          vec4 emissiveColor = texture2D( emissiveMap, eUv );
          totalEmissiveRadiance *= emissiveColor.rgb * vWinEmit.x;
        #endif`
      );
  };
  instancedWallMat.customProgramCacheKey = () => 'city_instanced_wall_win_v1';

  // Dark lacquered timber — R3-P2-01: darkened & rougher so exposed corner shop eaves in ?view=stairsBase stay dark!
  const lacquerMat = new THREE_NS.MeshStandardMaterial({
    color: 0x281716,
    emissive: new THREE_NS.Color(0x090505),
    emissiveIntensity: 0.35,
    roughness: 0.78,
    metalness: 0.03,
  });

  // Black lacquered awnings — R3-P2-01: deep matte charcoal lacquer, zero pale-grey grazing patch!
  const awningMat = new THREE_NS.MeshStandardMaterial({
    color: 0x121620,
    map: canopyTex,
    emissive: new THREE_NS.Color(0x080605),
    emissiveIntensity: 0.28,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Stone masonry (city walls, watchtower bases, plinths, canal quays, bridges)
  const stoneMat = new THREE_NS.MeshStandardMaterial({
    color: 0x6b7488,
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.30,
    emissive: new THREE_NS.Color(0x080c16),
    emissiveIntensity: 0.36,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Cobblestone ground — V3 Kōenji-level rain-slicked dark granite flagstones with Poly Haven PBR
  // upgrade + procedural puddle roughness pockets (0.08–0.18), damp albedo darkening, flattened
  // water normals, glowing amber lantern reflection streaks & cold silver moonbeam mirror glare!
  const cobbleUniforms = { uCityTime: { value: 0 } };
  const cobbleMat = new THREE_NS.MeshStandardMaterial({
    color: 0x3b4458,
    map: cobbleTex.map,
    bumpMap: cobbleTex.bumpMap,
    bumpScale: 0.22,
    roughnessMap: cobbleTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.62,
  });
  cobbleMat.userData.patina = 'cobble';
  cobbleMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCityTime = cobbleUniforms.uCityTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCityCobbleWPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cityCobbleWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cityCobbleWp = instanceMatrix * cityCobbleWp;
        #endif
        cityCobbleWp = modelMatrix * cityCobbleWp;
        vCityCobbleWPos = cityCobbleWp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCityTime;
        varying vec3 vCityCobbleWPos;

        float cityPuddleHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float cityPuddleNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(cityPuddleHash(i), cityPuddleHash(i + vec2(1.0, 0.0)), f.x),
            mix(cityPuddleHash(i + vec2(0.0, 1.0)), cityPuddleHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float cityPuddleFbm(vec2 p) {
          float v = 0.0;
          v += 0.56 * cityPuddleNoise(p);
          v += 0.28 * cityPuddleNoise(p * 2.13 + vec2(7.4, 3.1));
          v += 0.16 * cityPuddleNoise(p * 4.51 + vec2(1.9, 11.7));
          return v;
        }
        // V5 (waveD4b §3B) — Meter-calibrated [dampness, standing water, moonbeam influence].
        vec3 cityEvalWetness(vec2 xz) {
          float aveZone =
              (1.0 - smoothstep(11.5, 21.0, abs(xz.x)))
            * smoothstep(138.0, 154.0, xz.y)
            * (1.0 - smoothstep(355.0, 388.0, xz.y));

          float forecourtZone =
              (1.0 - smoothstep(34.0, 54.0, abs(xz.x)))
            * smoothstep(122.0, 134.0, xz.y)
            * (1.0 - smoothstep(152.0, 172.0, xz.y))
            * 0.55;

          float quayZone =
              (1.0 - smoothstep(62.0, 90.0, abs(xz.x)))
            * smoothstep(304.0, 310.0, xz.y)
            * (1.0 - smoothstep(314.0, 322.0, xz.y))
            * 0.85;

          float zone = clamp(
            max(max(aveZone, forecourtZone), quayZone),
            0.0,
            1.0
          );

          vec2 warp = vec2(
            cityPuddleNoise(xz * 0.045 + vec2(1.4, 6.2)),
            cityPuddleNoise(xz * 0.045 + vec2(8.3, 2.7))
          ) * 2.2;

          float dryMacro = cityPuddleFbm(
            xz * vec2(0.032, 0.028)
            + warp
            + vec2(3.7, 9.2)
          );

          float macroWetGate = smoothstep(0.38, 0.68, dryMacro);

          float nMacro = cityPuddleFbm(xz * vec2(0.11, 0.085) + vec2(2.3, 5.1));
          float nMed   = cityPuddleFbm(xz * vec2(0.28, 0.24) + vec2(9.1, 1.7));

          // Small irregularities break long, airbrushed boundaries.
          float nEdge = cityPuddleNoise(xz * vec2(1.18, 1.42) + vec2(17.2, 6.6));

          float rutA = (abs(xz.x) - 5.2) / 2.4;
          float rutB = (abs(xz.x) - 1.4) / 2.0;
          float rutBias = 0.12 * exp(-rutA * rutA) + 0.08 * exp(-rutB * rutB);

          // Preserve all verified moonbeam coordinates.
          vec2 mbD0 = xz - vec2(-2.2, 266.0);
          vec2 mbD1 = xz - vec2(56.0, 312.5);
          vec2 mbD5 = xz - vec2(4.2, 276.5);
          vec2 mbD6 = xz - vec2(3.4, 256.0);
          vec2 mbD7 = xz - vec2(2.8, 206.0);

          float mb0 = exp(-dot(mbD0, mbD0) / 22.0);
          float mb1 = exp(-dot(mbD1, mbD1) / 24.0);
          float mb5 = exp(-dot(mbD5, mbD5) / 12.0);
          float mb6 = exp(-dot(mbD6, mbD6) / 13.0);
          float mb7 = exp(-dot(mbD7, mbD7) / 12.0);

          float mbPool = clamp(max(max(max(mb0, mb1), max(mb5, mb6)), mb7), 0.0, 1.0);

          float wetField =
              (nMacro * 0.65 + nMed * 0.35 + rutBias)
              * (0.44 + 0.70 * macroWetGate)
            + mbPool * 0.34
            + (nEdge - 0.5) * 0.034;

          // Move zone attenuation into contour field rather than multiplying final wetness by soft gradient.
          // Slightly tighter threshold (0.726) breaks puddles into natural cobblestone pools instead of a huge foreground slab!
          float poolField = wetField * sqrt(zone) - 0.726;

          // Moonbeam water is also thresholded, not a broad Gaussian opacity.
          float beamField = (mbPool - 0.54) * 0.45 + (nEdge - 0.5) * 0.025;

          float field = max(poolField, beamField);

          // Recover ∇F in world XZ from screen-space derivatives (first-order signed-distance in meters).
          // V7 (waveH1 B.3 #1): Preserve signed Jacobian determinant + near-singular grazing fallback.
          vec2 dx = dFdx(xz);
          vec2 dy = dFdy(xz);
          float fx = dFdx(field);
          float fy = dFdy(field);
          float det = dx.x * dy.y - dx.y * dy.x;
          float absDet = abs(det);
          float safeDet = (absDet < 1e-10) ? (det < 0.0 ? -1e-10 : 1e-10) : det;
          vec2 grad = vec2(
            fx * dy.y - fy * dx.y,
            fy * dx.x - fx * dy.x
          ) / safeDet;

          float jacAreaRef = max(1e-8, 1e-5 * (dot(dx, dx) + dot(dy, dy)));
          float jacValid = smoothstep(jacAreaRef * 0.25, jacAreaRef, absDet);
          float fallbackSlope = max((abs(fx) + abs(fy)) / max(length(dx) + length(dy), 1e-4), 0.06);
          float fieldSlope = max(mix(fallbackSlope, min(length(grad), 8.0), jacValid), 0.012);
          float signedDistanceM = field / fieldSlope;
          float pixelWidthM = (abs(fx) + abs(fy)) / fieldSlope;

          // Crisp capillary-crevice puddle transition (~0.11-0.18 m dry->damp->water), antialiased at distance.
          float halfWidth = max(0.052, min(pixelWidthM * 0.50, 0.45));

          float damp = smoothstep(-0.075 - halfWidth, -0.075 + halfWidth, signedDistanceM);
          float puddle = smoothstep(0.055 - halfWidth, 0.055 + halfWidth, signedDistanceM);

          return vec3(damp, puddle, mbPool);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 cityWet = cityEvalWetness(vCityCobbleWPos.xz);
        float cityStoneVariation = cityPuddleFbm(vCityCobbleWPos.xz * 0.055 + vec2(4.2, 8.9));
        // Restrained large-scale stone variation independent of wetness.
        float cityMacroTint = 0.92 + 0.14 * cityStoneVariation;
        diffuseColor.rgb *= cityMacroTint;
        // V5 + V5.2 (P1.3): Crisp wet stone darkening + obsidian standing-water core masking cobble outlines!
        float cityWetDiffuse = mix(0.62, 0.72, cityStoneVariation);
        float cityDampFactor = mix(1.0, 0.86, cityWet.x);
        float cityDiffuseFactor = mix(cityDampFactor, cityWetDiffuse, cityWet.y);
        diffuseColor.rgb *= cityDiffuseFactor;
        float wCoreMap = smoothstep(0.45, 0.92, cityWet.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.019, 0.028), wCoreMap * 0.72);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // V5 + V5.2 (P1.3): Dry 0.62-0.78, Damp 0.36-0.48, Standing-water mirror core 0.055-0.080!
        float cityRoughSample = clamp(roughnessFactor / max(roughness, 0.001), 0.0, 1.0);
        float cityStoneR = smoothstep(0.32, 0.90, cityRoughSample);
        float cityDryR   = mix(0.62, 0.78, cityStoneR);
        float cityDampR  = mix(0.36, 0.48, cityStoneR);
        float cityWaterR = mix(0.12, 0.20, cityStoneR);
        roughnessFactor = mix(cityDryR, cityDampR, cityWet.x);
        roughnessFactor = mix(roughnessFactor, cityWaterR, cityWet.y);
        float wCoreR = smoothstep(0.45, 0.92, cityWet.y);
        roughnessFactor = mix(roughnessFactor, mix(0.080, 0.055, cityStoneR), wCoreR);`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        // V5.2 (P1.3): Capture view-space geometric water-plane normal before cobble normal-map perturbation
        vec3 mpGeoN = normal;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (cityWet.y > 0.01) {
          // V5.2 (P1.3): Flatten cobble normal-map toward coherent geometric flat water mirror inside puddle cores!
          vec2 rp = vCityCobbleWPos.xz;
          float ripX = sin(rp.x * 9.5 + rp.y * 6.2 + uCityTime * 2.1) * 0.007;
          float ripZ = cos(rp.x * 7.8 - rp.y * 10.4 - uCityTime * 1.7) * 0.007;
          vec3 ripV = (viewMatrix * vec4(ripX, 0.0, ripZ, 0.0)).xyz;
          float wCore = smoothstep(0.45, 0.92, cityWet.y);
          normal = normalize(mix(normal, normalize(mpGeoN + ripV), wCore * 0.95));
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Night-rain water: suppress raw environment/direct-light mirror energy first.
        // This applies in open forecourt and moonbeam zones too; roof shadow is not
        // a valid proxy for water exposure.
        float wCoreL = smoothstep(0.45, 0.92, cityWet.y);
        float waterMask = cityWet.y;
        float fres = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 5.0);

        // Deep indigo base reflection; never leave the raw HDR environment at full strength.
        reflectedLight.indirectSpecular *= mix(1.0, 0.10, waterMask);
        reflectedLight.directSpecular   *= mix(1.0, 0.12, waterMask);
        reflectedLight.indirectDiffuse  *= mix(1.0, 0.48, waterMask);

        // Retain the existing canopy attenuation for non-water road shading.
        float roofedShadow = (1.0 - smoothstep(9.0, 13.5, abs(vCityCobbleWPos.x)))
                           * smoothstep(192.0, 210.0, vCityCobbleWPos.z)
                           * (1.0 - smoothstep(305.0, 322.0, vCityCobbleWPos.z))
                           * (1.0 - smoothstep(0.10, 0.55, cityWet.z));
        reflectedLight.indirectSpecular *= mix(1.0, 0.24, roofedShadow * (1.0 - waterMask));
        reflectedLight.indirectDiffuse  *= mix(1.0, 0.64, roofedShadow * (1.0 - waterMask));

        float curbCool = smoothstep(3.5, 9.2, abs(vCityCobbleWPos.x))
                       * (1.0 - cityWet.y) * roofedShadow;
        reflectedLight.indirectDiffuse += vec3(0.018, 0.028, 0.060) * curbCool;

        if (cityWet.x > 0.01) {
          vec3 wp = vCityCobbleWPos;
          float mirrorMask = cityWet.y * (0.10 + 0.90 * fres);

          // Restrained indigo/blue grazing sheen, not a white specular fill.
          reflectedLight.indirectSpecular += vec3(0.018, 0.032, 0.095)
                                           * mirrorMask * (0.16 + 0.42 * fres);

          // Small, dim amber streaks only on the avenue; never flood-fill puddles.
          float aveSpan = (1.0 - smoothstep(9.5, 13.5, abs(wp.x)))
                        * smoothstep(188.0, 206.0, wp.z)
                        * (1.0 - smoothstep(306.0, 325.0, wp.z));
          if (aveSpan > 0.001) {
            float sideDistance = (abs(wp.x) - 8.6) / 1.9;
            float sideRow = exp(-sideDistance * sideDistance);
            float zBead = 0.28 + 0.72 * pow(0.5 + 0.5 * cos(wp.z * 0.56 - 0.8), 3.0);
            float procDistance = (wp.x - 1.4) / 2.6;
            float procBand = exp(-procDistance * procDistance) * 0.34;
            float shimmer = 0.62 + 0.38 * cityPuddleNoise(
              vec2(wp.x * 2.2, wp.z * 1.1) + vec2(0.0, -uCityTime * 0.45)
            );
            float flicker = 0.92 + 0.08 * sin(uCityTime * 4.8 + wp.z * 0.31);
            float amber = (sideRow * zBead * 0.85 + procBand * 0.55)
                        * aveSpan * shimmer * flicker;
            reflectedLight.directSpecular += vec3(0.20, 0.075, 0.018)
                                           * amber * mirrorMask * 0.12;
          }

          // Moonbeam is a cool, low-energy reflection—not a white emissive patch.
          float moonShimmer = 0.82 + 0.18 * sin(wp.x * 7.2 - wp.z * 6.4 + uCityTime * 1.4);
          reflectedLight.indirectSpecular += vec3(0.035, 0.060, 0.14)
                                           * cityWet.z * mirrorMask * moonShimmer * 0.20;
        }`
      );
  };
  cobbleMat.customProgramCacheKey = () => 'city_wet_cobble_v8';

  // Weathered timber material for V3 street clutter (hazard stakes, wet gutter planks, fallen poles)
  // Upgraded asynchronously with Poly Haven CC0 wood_planks_grey when available!
  const weatheredWoodMat = new THREE_NS.MeshStandardMaterial({
    color: 0x5c4c40,
    roughness: 0.74,
    metalness: 0.04,
    envMapIntensity: 1.1,
  });

  // Oiled cloth canopies — V4.5 hand-stitched carpentry texture + cool-moon underside rib legibility!
  const canopyMat = new THREE_NS.MeshStandardMaterial({
    color: 0x30384c,
    map: canopyTex,
    bumpMap: canopyBump,
    bumpScale: 0.24,
    emissive: new THREE_NS.Color(0x11121a),
    emissiveIntensity: 0.38,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE_NS.DoubleSide,
  });

  // Petrified street stone figure — carved moon-bleached granite (stone bump + realistic rim, not glowing hologram!)
  const statueMat = new THREE_NS.MeshStandardMaterial({
    color: 0xdce5f4,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.16,
    emissive: new THREE_NS.Color(0x4b5f88),
    emissiveIntensity: 0.30,
    roughness: 0.84,
    metalness: 0.04,
  });

  // Tag all shared city materials for @plaza's src/fx/patina.js auto-injection!
  roofMat.userData.patina = 'roof';
  ridgeMat.userData.patina = 'roof';
  wallMat.userData.patina = 'city';
  instancedWallMat.userData.patina = 'city';
  stoneMat.userData.patina = 'city';
  lacquerMat.userData.patina = 'wood';
  awningMat.userData.patina = 'wood';
  weatheredWoodMat.userData.patina = 'wood';
  canopyMat.userData.patina = 'wood';
  statueMat.userData.patina = 'statue';

  return {
    roofMat,
    ridgeMat,
    wallMat,
    instancedWallMat,
    lacquerMat,
    awningMat,
    stoneMat,
    cobbleMat,
    weatheredWoodMat,
    canopyMat,
    statueMat,
    cobbleUniforms,
    textures: {
      bannerTex,
      glowTex,
      smokeTex,
      canopyTex,
    },
  };
}

/**
 * V3 Photorealism Wave: Safely upgrades city cobblestone & weathered clutter wood
 * with @env's Poly Haven CC0 real-scanned PBR kits (`/textures/pbr/{cobble,wood}/`).
 * Silent graceful fallback to procedural canvas textures if files are absent (0 errors).
 */
export async function upgradeCityMaterialsWithPolyHaven(mats, THREE_NS = THREE) {
  const loader = new THREE_NS.TextureLoader();

  async function loadPbrTex(url, repeatX, repeatY, srgb) {
    const resolved = publicUrl(url);
    const head = await fetch(resolved, { method: 'HEAD' });
    if (!head.ok) return null;
    const tex = await loader.loadAsync(resolved);
    tex.wrapS = THREE_NS.RepeatWrapping;
    tex.wrapT = THREE_NS.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.colorSpace = srgb ? THREE_NS.SRGBColorSpace : THREE_NS.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 1) Poly Haven `cobblestone_floor_001` -> Main Avenue & Forecourt dark wet flagstones
  try {
    const [diff, nor, rough] = await Promise.all([
      loadPbrTex('/textures/pbr/cobble/diff.webp', 262, 194, true),
      loadPbrTex('/textures/pbr/cobble/nor.webp', 262, 194, false),
      loadPbrTex('/textures/pbr/cobble/rough.webp', 262, 194, false),
    ]);
    if (diff && nor && rough && mats.cobbleMat) {
      mats.cobbleMat.map = diff;
      mats.cobbleMat.bumpMap = null;
      mats.cobbleMat.normalMap = nor;
      mats.cobbleMat.normalScale = new THREE_NS.Vector2(1.28, 1.28);
      // Note: Poly Haven ARM rough.webp carries Roughness in .g (keep off aoMap!)
      mats.cobbleMat.roughnessMap = rough;
      mats.cobbleMat.roughness = 0.92;
      mats.cobbleMat.color.setHex(0x3a4358);
      mats.cobbleMat.needsUpdate = true;
    }
  } catch {
    // Keep procedural cobbleTex silently
  }

  // 2) Poly Haven `wood_planks_grey` -> V3 street clutter hazard stakes & wet planks
  try {
    const [diff, nor, rough] = await Promise.all([
      loadPbrTex('/textures/pbr/wood/diff.webp', 1, 1, true),
      loadPbrTex('/textures/pbr/wood/nor.webp', 1, 1, false),
      loadPbrTex('/textures/pbr/wood/rough.webp', 1, 1, false),
    ]);
    if (diff && nor && rough && mats.weatheredWoodMat) {
      mats.weatheredWoodMat.map = diff;
      mats.weatheredWoodMat.normalMap = nor;
      mats.weatheredWoodMat.normalScale = new THREE_NS.Vector2(1.15, 1.15);
      mats.weatheredWoodMat.roughnessMap = rough;
      mats.weatheredWoodMat.roughness = 0.76;
      mats.weatheredWoodMat.color.setHex(0x74655a);
      mats.weatheredWoodMat.needsUpdate = true;
    }
  } catch {
    // Keep fallback wood color silently
  }
}
