// ============================================================================
//  Procedural Stone, Granite, Carved Relief & Plaque Textures (owner: @stairs)
//  100% procedural Canvas2D PBR maps — zero external assets.
// ============================================================================
import * as THREE from 'three';

function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbmTile(u, v, basePeriod, octaves, seed) {
  let val = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    val += amp * tileableValueNoise(u, v, p, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return val / norm;
}

function heightToNormalCanvas(heightBuf, size, strength = 2.6) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const at = (x, y) => heightBuf[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeRepeatTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered grey stair granite with block joints, cracks, crystal grain,
 * rainwater streaks, and cold dark moss tucked strictly inside crevices.
 */
export function createGraniteTextures({
  size = 512,
  baseRGB = [138, 141, 148],
  jointCols = 4,
  jointRows = 4,
  mossInCracks = 0.55,
  seed = 101,
  repeat = [1, 1],
} = {}) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const heightBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Multi-scale granite mineral grain + blotchy weathering
      const macro = fbmTile(u, v, 4, 4, seed);
      const mid = fbmTile(u, v, 16, 3, seed + 17);
      const grain = tileableValueNoise(u, v, 96, seed + 53);
      const streak = fbmTile(u * 3.0, v * 0.4, 8, 3, seed + 89);

      // Ashlar block joint lines (subtle staggered stone masonry)
      const row = Math.floor(v * jointRows);
      const rowFrac = (v * jointRows) - row;
      const offsetU = (u + (row % 2) * 0.5 / jointCols) % 1;
      const colFrac = (offsetU * jointCols) % 1;

      const distEdgeH = Math.min(rowFrac, 1 - rowFrac);
      const distEdgeV = Math.min(colFrac, 1 - colFrac);
      const jointMaskH = distEdgeH < 0.025 ? 1 - distEdgeH / 0.025 : 0;
      const jointMaskV = distEdgeV < 0.02 ? 1 - distEdgeV / 0.02 : 0;
      const joint = Math.max(jointMaskH, jointMaskV);

      // Hairline fracture cracks via ridged noise
      const crackRaw = Math.abs(fbmTile(u, v, 6, 4, seed + 131) - 0.5) * 2;
      const crack = crackRaw < 0.045 ? (1 - crackRaw / 0.045) * 0.85 : 0;

      // Per-block tone variance
      const colIdx = Math.floor(offsetU * jointCols);
      const blockVar = (hash2(colIdx, row, seed + 211) - 0.5) * 0.14;

      // Moss lives ONLY in joints & cracks, muted cold-slate olive
      const mossNoise = fbmTile(u, v, 10, 3, seed + 307);
      const crevice = Math.max(joint, crack * 0.85);
      const moss = Math.max(0, Math.min(1, crevice * mossInCracks * (0.4 + mossNoise * 1.2)));

      // Height for normal map
      const h =
        0.55 +
        (macro - 0.5) * 0.25 +
        (mid - 0.5) * 0.18 +
        (grain - 0.5) * 0.08 -
        joint * 0.34 -
        crack * 0.24;
      heightBuf[y * size + x] = h;

      // Albedo RGB
      const shade = 0.84 + (macro - 0.5) * 0.24 + (grain - 0.5) * 0.12 - streak * 0.08 + blockVar;
      const ao = 1 - joint * 0.42 - crack * 0.32;

      let r = baseRGB[0] * shade * ao;
      let g = baseRGB[1] * shade * ao;
      let b = baseRGB[2] * shade * ao;

      // Blend cold moonlit moss in cracks (#384a3d)
      if (moss > 0.01) {
        r = r * (1 - moss) + 52 * moss;
        g = g * (1 - moss) + 74 * moss;
        b = b * (1 - moss) + 62 * moss;
      }

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aImg.data[idx + 3] = 255;

      // Roughness: crisp granite quartz facet contrast (0.52..0.78 on worn slabs, rough in joints/moss!)
      const rough = Math.max(
        0.52,
        Math.min(0.95, 0.66 + (0.5 - mid) * 0.24 + (0.5 - macro) * 0.14 + joint * 0.18 + moss * 0.16)
      );
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightToNormalCanvas(heightBuf, size, 3.0);

  return {
    map: makeRepeatTex(albedoCanvas, repeat[0], repeat[1], true),
    normalMap: makeRepeatTex(normalCanvas, repeat[0], repeat[1], false),
    roughnessMap: makeRepeatTex(roughCanvas, repeat[0], repeat[1], false),
  };
}

/**
 * Carved stone relief plaque texture for the monumental 5-bay 牌坊 gate:
 * 「登 月 阶」 carved into ancient weathered granite with raised cloud-scroll border.
 */
export function createPaifangPlaqueTextures(text = '登 月 阶') {
  const w = 512;
  const h = 256;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d');

  // Weathered pale stone tablet face
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#969ca8');
  grad.addColorStop(0.5, '#8a909b');
  grad.addColorStop(1, '#797e88');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stone grain speckles
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 1, 77) * w;
    const y = hash2(i, 2, 77) * h;
    const v = 105 + Math.floor(hash2(i, 3, 77) * 55);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.22)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Double carved traditional key-fret border
  ctx.strokeStyle = '#585e6a';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.strokeStyle = '#aeb6c4';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // Subtle corner ruyi motifs
  for (const cx of [38, w - 38]) {
    for (const cy of [38, h - 38]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#626875';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // Deeply chiselled calligraphic characters (dark recessed shadow + pale moonlit bevel)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 104px "Songti SC", "STSong", "SimSun", Georgia, serif';
  // Bottom-right lit bevel
  ctx.fillStyle = 'rgba(210, 222, 240, 0.55)';
  ctx.fillText(text, w * 0.5 + 3, h * 0.53 + 3);
  // Deep carved recess
  ctx.fillStyle = '#333945';
  ctx.fillText(text, w * 0.5, h * 0.53);

  // Normal/bump canvas derived from carved mask
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, w, h);
  bCtx.strokeStyle = '#ffffff';
  bCtx.lineWidth = 10;
  bCtx.strokeRect(18, 18, w - 36, h - 36);
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.font = 'bold 104px "Songti SC", "STSong", "SimSun", Georgia, serif';
  bCtx.fillStyle = '#202020';
  bCtx.fillText(text, w * 0.5, h * 0.53);

  // Subtle emissive mask strictly for the carved stone letters so 「登月阶」 reads softly in shadow
  const emisCanvas = document.createElement('canvas');
  emisCanvas.width = w;
  emisCanvas.height = h;
  const eCtx = emisCanvas.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  eCtx.strokeStyle = '#405470';
  eCtx.lineWidth = 4;
  eCtx.strokeRect(24, 24, w - 48, h - 48);
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  eCtx.font = 'bold 104px "Songti SC", "STSong", "SimSun", Georgia, serif';
  eCtx.fillStyle = '#8aa8d0';
  eCtx.fillText(text, w * 0.5, h * 0.53);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emisCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, bumpMap, emissiveMap };
}

/**
 * Weathered carved Tang granite warning stele texture (禁月碑 · 逾影即石)
 * flanking the lethal shadow line at the foot of 登月阶 (z ≈ 124.8).
 */
export function createWarningSteleTextures() {
  const w = 256;
  const h = 512;
  const colC = document.createElement('canvas');
  colC.width = w;
  colC.height = h;
  const ctx = colC.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#a4aebe');
  grad.addColorStop(0.65, '#8690a0');
  grad.addColorStop(1, '#525c64');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 1800; i++) {
    const x = hash2(i, 1, 907) * w;
    const y = hash2(i, 2, 907) * h;
    const v = 76 + Math.floor(hash2(i, 3, 907) * 64);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = 'rgba(22,26,34,0.68)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, 95);
  ctx.lineTo(88, 162);
  ctx.lineTo(74, 238);
  ctx.moveTo(212, 310);
  ctx.lineTo(156, 382);
  ctx.stroke();

  ctx.strokeStyle = '#383f4c';
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 18, w - 32, h - 36);
  ctx.strokeStyle = '#9aa4b4';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 26, w - 48, h - 52);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainGlyphs = ['禁', '月', '碑'];
  ctx.font = 'bold 64px "Songti SC", "STSong", "SimSun", Georgia, serif';
  for (let i = 0; i < mainGlyphs.length; i++) {
    const gy = 104 + i * 86;
    ctx.fillStyle = 'rgba(216, 228, 246, 0.50)';
    ctx.fillText(mainGlyphs[i], w * 0.5 + 2, gy + 2);
    ctx.fillStyle = '#161b24';
    ctx.fillText(mainGlyphs[i], w * 0.5, gy);
  }
  ctx.font = 'bold 28px "Songti SC", "STSong", "SimSun", Georgia, serif';
  const sub = '逾影即石';
  ctx.fillStyle = 'rgba(205, 220, 240, 0.42)';
  ctx.fillText(sub, w * 0.5 + 1, 396 + 1);
  ctx.fillStyle = '#1b222c';
  ctx.fillText(sub, w * 0.5, 396);

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, w, h);
  bCtx.strokeStyle = '#3c3c3c';
  bCtx.lineWidth = 8;
  bCtx.strokeRect(16, 18, w - 32, h - 36);
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillStyle = '#161616';
  bCtx.font = 'bold 64px "Songti SC", "STSong", "SimSun", Georgia, serif';
  for (let i = 0; i < mainGlyphs.length; i++) {
    bCtx.fillText(mainGlyphs[i], w * 0.5, 104 + i * 86);
  }
  bCtx.font = 'bold 28px "Songti SC", "STSong", "SimSun", Georgia, serif';
  bCtx.fillText(sub, w * 0.5, 396);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.anisotropy = 4;
  return { map, bumpMap };
}

/**
 * Shared material bundle for the Great Stairway complex.
 */
export function createStairMaterials(world) {
  // Deeper weathered grey granite on steps & landings so pale calcified statues pop cleanly!
  const stepTex = createGraniteTextures({
    size: 512,
    baseRGB: [104, 109, 118],
    jointCols: 5,
    jointRows: 2,
    mossInCracks: 0.65,
    seed: 101,
    repeat: [5, 1],
  });

  const landingTex = createGraniteTextures({
    size: 512,
    baseRGB: [112, 117, 126],
    jointCols: 4,
    jointRows: 4,
    mossInCracks: 0.48,
    seed: 202,
    repeat: [6, 3],
  });

  const carvedTex = createGraniteTextures({
    size: 512,
    baseRGB: [176, 182, 192],
    jointCols: 3,
    jointRows: 3,
    mossInCracks: 0.28,
    seed: 303,
    repeat: [2, 2],
  });

  const darkWallTex = createGraniteTextures({
    size: 512,
    baseRGB: [98, 102, 112],
    jointCols: 4,
    jointRows: 6,
    mossInCracks: 0.72,
    seed: 404,
    repeat: [4, 4],
  });

  const stepMat = new THREE.MeshStandardMaterial({
    map: stepTex.map,
    normalMap: stepTex.normalMap,
    normalScale: new THREE.Vector2(1.22, 1.22),
    roughnessMap: stepTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 1.18,
    vertexColors: true,
  });

  const landingMat = new THREE.MeshStandardMaterial({
    map: landingTex.map,
    normalMap: landingTex.normalMap,
    normalScale: new THREE.Vector2(1.08, 1.08),
    roughnessMap: landingTex.roughnessMap,
    roughness: 0.80,
    metalness: 0.04,
    envMapIntensity: 1.08,
  });
  // V5 Distance-Aware Landing Harmonizer:
  // Up close (<220m: stairsMid, cu_lion_east, walking), landings preserve full carved stone contrast.
  // From far views (hero/overview >280m), flat horizontal landings catch 3x more direct+specular moonlight
  // than sloped step flights — smoothly harmonize their diffuse+roughness so the 400-step cascade reads
  // as one continuous monumental granite ribbon instead of harsh bright/dark horizontal bands!
  landingMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLandWorldPos;\nvarying vec3 vLandWorldNorm;'
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        {
          vec4 lWp = modelMatrix * vec4( transformed, 1.0 );
          vLandWorldPos = lWp.xyz;
          vLandWorldNorm = normalize( mat3( modelMatrix ) * objectNormal );
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLandWorldPos;\nvarying vec3 vLandWorldNorm;'
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float landDist = distance( cameraPosition, vLandWorldPos );
          float landFar = smoothstep( 260.0, 560.0, landDist );
          float isFlatTop = smoothstep( 0.65, 0.95, vLandWorldNorm.y );
          float isAboveBase = smoothstep( 10.0, 40.0, vLandWorldPos.y );
          // Match flat landing top luminance smoothly to adjacent sloped granite step flights at distance!
          diffuseColor.rgb *= mix( 1.0, 0.54, landFar * isFlatTop * isAboveBase );
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float landDistR = distance( cameraPosition, vLandWorldPos );
          float landFarR = smoothstep( 260.0, 560.0, landDistR );
          float isFlatTopR = smoothstep( 0.65, 0.95, vLandWorldNorm.y );
          float isAboveBaseR = smoothstep( 10.0, 40.0, vLandWorldPos.y );
          // Eliminate far-view PMREM moon-disc specular flash across Landing 1 while keeping close-up quartz polish!
          roughnessFactor = mix( roughnessFactor, 0.96, landFarR * isFlatTopR * isAboveBaseR );
        }`
      );
  };
  landingMat.customProgramCacheKey = () => 'stairs_landing_harmonized_v5';

  const paifangTex = createGraniteTextures({
    size: 512,
    baseRGB: [194, 200, 212],
    jointCols: 3,
    jointRows: 3,
    mossInCracks: 0.22,
    seed: 353,
    repeat: [2, 2],
  });

  const carvedMat = new THREE.MeshStandardMaterial({
    map: carvedTex.map,
    normalMap: carvedTex.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: carvedTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
    // Subtle sky-bounce so backlit +Z faces (guardian lions, balustrades) retain sculptural form
    emissive: new THREE.Color(0x1f2b40),
    emissiveIntensity: 0.24,
  });

  // Dedicated paler weathered granite for the backlit 5-bay 牌坊 gate & clock pedestal
  const paifangMat = new THREE.MeshStandardMaterial({
    map: paifangTex.map,
    normalMap: paifangTex.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: paifangTex.roughnessMap,
    roughness: 0.80,
    metalness: 0.05,
    emissive: new THREE.Color(0x2b3a54),
    emissiveIntensity: 0.34,
  });

  const darkWallMat = new THREE.MeshStandardMaterial({
    map: darkWallTex.map,
    normalMap: darkWallTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: darkWallTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.03,
  });

  const roofTileMat = new THREE.MeshStandardMaterial({
    color: 0x525b6e,
    map: carvedTex.map,
    normalMap: carvedTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.72,
    metalness: 0.14,
    emissive: new THREE.Color(0x1b2538),
    emissiveIntensity: 0.28,
  });

  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c26,
    roughness: 0.97,
    metalness: 0.0,
    normalMap: darkWallTex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });

  const plaqueTex = createPaifangPlaqueTextures('登 月 阶');
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex.map,
    bumpMap: plaqueTex.bumpMap,
    bumpScale: 0.16,
    emissive: new THREE.Color(0x88a8d4),
    emissiveMap: plaqueTex.emissiveMap,
    emissiveIntensity: 0.65,
    roughness: 0.76,
    metalness: 0.05,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x768f8b,
    roughness: 0.38,
    metalness: 0.56,
    emissive: new THREE.Color(0x213040),
    emissiveIntensity: 0.38,
    normalMap: carvedTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });

  const steleTex = createWarningSteleTextures();
  const warningSteleMat = new THREE.MeshStandardMaterial({
    map: steleTex.map,
    bumpMap: steleTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.80,
    metalness: 0.04,
    emissive: new THREE.Color(0x28364c),
    emissiveIntensity: 0.30,
  });

  return {
    stepMat,
    landingMat,
    carvedMat,
    paifangMat,
    darkWallMat,
    roofTileMat,
    mossMat,
    plaqueMat,
    warningSteleMat,
    bronzeMat,
    sandGrainTex: carvedTex,
  };
}
