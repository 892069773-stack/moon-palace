// ============================================================================
//  src/fx/patina.js — V4 World-Space Patina, Hoarfrost, Poly Haven Detail
//  Maps & 3D Voxel Irradiance Probe GI (Data3DTexture)
//  Owner: @plaza  |  Wave A §2–§3 / #155
//
//  Three.js r188 WebGL2 note: MeshStandardMaterial & MeshPhysicalMaterial
//  already compile as GLSL3 (#version 300 es) natively — never overwrite
//  mat.glslVersion; declare `uniform highp sampler3D` and sample via `texture()`.
// ============================================================================
import * as THREE from 'three';
import { publicUrl } from '../config/publicUrl.js';
import { buildMoonPalaceProbeVolumes, PROBE_RGBM_RANGE } from './giProbes.js';

const DETAIL_SLOTS = ['granite', 'marble', 'cliff', 'roof', 'wood', 'cobble', 'moss_rock'];

// V4 Category presets (Wave A §1 calibration: reduced marble mottling 0.045,
// crisp cavity & edge-wear statue treatment, distinct stone/wood/tile/metal response):
const CATEGORY_PROFILES = {
  granite: { slot: 'granite',   macroScale: 0.055, detailScale: 0.50, macroAmp: 0.12, crackAmp: 0.28, roughAmp: 0.14, normalAmp: 0.28, frostAmp: 0.20, rimAmp: 0.05, giScale: 1.00 },
  marble:  { slot: 'marble',    macroScale: 0.052, detailScale: 0.48, macroAmp: 0.045, crackAmp: 0.13, roughAmp: 0.10, normalAmp: 0.17, frostAmp: 0.16, rimAmp: 0.07, giScale: 1.08 },
  wood:    { slot: 'wood',      macroScale: 0.085, detailScale: 0.55, macroAmp: 0.12, crackAmp: 0.18, roughAmp: 0.14, normalAmp: 0.22, frostAmp: 0.05, rimAmp: 0.04, giScale: 1.22 },
  tile:    { slot: 'roof',      macroScale: 0.060, detailScale: 0.48, macroAmp: 0.09, crackAmp: 0.14, roughAmp: 0.15, normalAmp: 0.16, frostAmp: 0.24, rimAmp: 0.09, giScale: 0.92 },
  roof:    { slot: 'roof',      macroScale: 0.060, detailScale: 0.48, macroAmp: 0.09, crackAmp: 0.14, roughAmp: 0.15, normalAmp: 0.16, frostAmp: 0.22, rimAmp: 0.08, giScale: 0.92 },
  cliff:   { slot: 'cliff',     macroScale: 0.024, detailScale: 0.22, macroAmp: 0.16, crackAmp: 0.24, roughAmp: 0.12, normalAmp: 0.24, frostAmp: 0.20, rimAmp: 0.05, giScale: 0.85 },
  statue:  { slot: 'moss_rock', macroScale: 0.160, detailScale: 0.92, macroAmp: 0.075, crackAmp: 0.34, roughAmp: 0.15, normalAmp: 0.28, frostAmp: 0.24, rimAmp: 0.11, giScale: 1.02 },
  city:    { slot: 'cliff',     macroScale: 0.080, detailScale: 0.52, macroAmp: 0.13, crackAmp: 0.24, roughAmp: 0.15, normalAmp: 0.20, frostAmp: 0.03, rimAmp: 0.03, giScale: 1.35 },
  cobble:  { slot: 'cobble',    macroScale: 0.090, detailScale: 0.60, macroAmp: 0.12, crackAmp: 0.22, roughAmp: 0.16, normalAmp: 0.24, frostAmp: 0.04, rimAmp: 0.04, giScale: 1.20 },
  metal:   { slot: null,        macroScale: 0.140, detailScale: 0.90, macroAmp: 0.08, crackAmp: 0.08, roughAmp: 0.14, normalAmp: 0.10, frostAmp: 0.12, rimAmp: 0.12, giScale: 1.00 },
};

let _patinaNoiseTex = null;
let _dummyWhiteTex = null;
let _dummyFlatNorTex = null;
let _dummyProbe3DTex = null;
let _detailLoadPromise = null;
let _probeVolumes = null;

// Shared reactive probe uniforms (bound to all patched materials so late registration updates live!)
const _probeUniforms = {
  cityTex: { value: null },
  palaceTex: { value: null },
  cityMin: { value: new THREE.Vector3(-420, 0, 115) },
  cityMax: { value: new THREE.Vector3(420, 52, 760) },
  cityInvExtent: { value: new THREE.Vector3(1 / 840, 1 / 52, 1 / 645) },
  cityNZ: { value: 48.0 },
  palaceMin: { value: new THREE.Vector3(-260, 232, -1000) },
  palaceMax: { value: new THREE.Vector3(260, 330, -255) },
  palaceInvExtent: { value: new THREE.Vector3(1 / 520, 1 / 98, 1 / 745) },
  palaceNZ: { value: 48.0 },
  rgbmRange: { value: PROBE_RGBM_RANGE },
  hasProbes: { value: 0.0 },
};

// Shared per-slot uniform holders updated live when async Poly Haven WebPs decode
const _slotUniforms = {};
for (const slot of DETAIL_SLOTS) {
  _slotUniforms[slot] = {
    nor: { value: null },
    rough: { value: null },
    hasNor: { value: 0.0 },
    hasRough: { value: 0.0 },
  };
}

// Shared reactive eclipse uniform (0 = full cold moon, 1 = blood moon eclipse)
const _sharedEclipse = { value: 0.0 };

export function setPatinaEclipse(f) {
  _sharedEclipse.value = Math.max(0, Math.min(1, Number(f) || 0));
}

function getDummyTextures() {
  if (!_dummyWhiteTex) {
    const d1 = new Uint8Array([255, 255, 255, 255]);
    _dummyWhiteTex = new THREE.DataTexture(d1, 1, 1, THREE.RGBAFormat);
    _dummyWhiteTex.colorSpace = THREE.NoColorSpace;
    _dummyWhiteTex.needsUpdate = true;

    const d2 = new Uint8Array([128, 128, 255, 255]);
    _dummyFlatNorTex = new THREE.DataTexture(d2, 1, 1, THREE.RGBAFormat);
    _dummyFlatNorTex.colorSpace = THREE.NoColorSpace;
    _dummyFlatNorTex.needsUpdate = true;

    const d3 = new Uint8Array([0, 0, 0, 1]);
    _dummyProbe3DTex = new THREE.Data3DTexture(d3, 1, 1, 1);
    _dummyProbe3DTex.format = THREE.RGBAFormat;
    _dummyProbe3DTex.type = THREE.UnsignedByteType;
    _dummyProbe3DTex.generateMipmaps = false;
    _dummyProbe3DTex.minFilter = THREE.LinearFilter;
    _dummyProbe3DTex.magFilter = THREE.LinearFilter;
    _dummyProbe3DTex.colorSpace = THREE.NoColorSpace;
    _dummyProbe3DTex.needsUpdate = true;
  }
  return { white: _dummyWhiteTex, flatNor: _dummyFlatNorTex, probe3D: _dummyProbe3DTex };
}

let _probeUnsubscribe = null;

export function setPatinaProbeVolumes(probeVolumes) {
  if (_probeUnsubscribe) {
    _probeUnsubscribe();
    _probeUnsubscribe = null;
  }
  _probeVolumes = probeVolumes || null;
  if (_probeVolumes && _probeVolumes.city && _probeVolumes.palace) {
    const { city, palace } = _probeVolumes;
    _probeUniforms.cityTex.value = city.texture;
    _probeUniforms.palaceTex.value = palace.texture;
    _probeUniforms.cityMin.value.copy(city.min);
    _probeUniforms.cityMax.value.copy(city.max);
    _probeUniforms.cityInvExtent.value.copy(city.invExtent);
    _probeUniforms.cityNZ.value = city.nz || 48.0;
    _probeUniforms.palaceMin.value.copy(palace.min);
    _probeUniforms.palaceMax.value.copy(palace.max);
    _probeUniforms.palaceInvExtent.value.copy(palace.invExtent);
    _probeUniforms.palaceNZ.value = palace.nz || 48.0;
    _probeUniforms.rgbmRange.value = _probeVolumes.rgbmRange || PROBE_RGBM_RANGE;
    _probeUniforms.hasProbes.value = 1.0;

    if (typeof _probeVolumes.onDispose === 'function') {
      const boundRef = _probeVolumes;
      _probeUnsubscribe = boundRef.onDispose(() => {
        if (_probeVolumes === boundRef) setPatinaProbeVolumes(null);
      });
    }
  } else {
    const dummies = getDummyTextures();
    _probeUniforms.cityTex.value = dummies.probe3D;
    _probeUniforms.palaceTex.value = dummies.probe3D;
    _probeUniforms.hasProbes.value = 0.0;
  }
}

export function getPatinaProbeVolumes() {
  return _probeVolumes;
}

// Deterministic fast PRNG for reproducible weathering & branching cracks
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTileableNoiseGrid(size, rng) {
  const g = new Float32Array(size * size);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  return g;
}

function sampleTileable(grid, period, u, v) {
  const x = ((u * period) % period + period) % period;
  const y = ((v * period) % period + period) % period;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const v00 = grid[y0 * period + x0];
  const v10 = grid[y0 * period + x1];
  const v01 = grid[y1 * period + x0];
  const v11 = grid[y1 * period + x1];
  return (v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy;
}

/**
 * Generates a tileable 1024x1024 RGBA patina noise texture:
 *   R = smooth multi-octave tileable fBm weathering blotches
 *   G = recursive branching stone/plaster cracks
 *   B = fine mineral grain & hoarfrost sparkle noise
 *   A = grime & roughness breakup mask
 */
export function createPatinaNoiseTexture() {
  if (_patinaNoiseTex) return _patinaNoiseTex;

  const SIZE = 1024;
  const rng = mulberry32(0x47485041);

  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = SIZE;
  crackCanvas.height = SIZE;
  const cctx = crackCanvas.getContext('2d');
  cctx.fillStyle = '#000000';
  cctx.fillRect(0, 0, SIZE, SIZE);
  cctx.lineCap = 'round';
  cctx.lineJoin = 'round';

  const drawWrappedSeg = (x0, y0, x1, y1, width, alpha) => {
    cctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    cctx.lineWidth = width;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const ax = x0 + ox * SIZE, ay = y0 + oy * SIZE;
        const bx = x1 + ox * SIZE, by = y1 + oy * SIZE;
        if (Math.max(ax, bx) < -8 || Math.min(ax, bx) > SIZE + 8) continue;
        if (Math.max(ay, by) < -8 || Math.min(ay, by) > SIZE + 8) continue;
        cctx.beginPath();
        cctx.moveTo(ax, ay);
        cctx.lineTo(bx, by);
        cctx.stroke();
      }
    }
  };

  const traceCrack = (x, y, angle, steps, width, alpha, depth) => {
    let cx = x, cy = y, a = angle;
    for (let s = 0; s < steps; s++) {
      const segLen = 5.0 + rng() * 9.5;
      a += (rng() - 0.5) * 0.55;
      const nx = cx + Math.cos(a) * segLen;
      const ny = cy + Math.sin(a) * segLen;
      const taper = 1.0 - (s / steps) * 0.72;
      drawWrappedSeg(cx, cy, nx, ny, Math.max(0.55, width * taper), alpha * taper);
      if (depth < 2 && s > 2 && s < steps - 3 && rng() < 0.19) {
        const forkDir = a + (rng() < 0.5 ? 1 : -1) * (0.42 + rng() * 0.58);
        traceCrack(nx, ny, forkDir, Math.max(5, Math.floor((steps - s) * 0.65)), width * 0.58, alpha * 0.72, depth + 1);
      }
      cx = ((nx % SIZE) + SIZE) % SIZE;
      cy = ((ny % SIZE) + SIZE) % SIZE;
    }
  };

  for (let i = 0; i < 72; i++) {
    traceCrack(
      rng() * SIZE,
      rng() * SIZE,
      rng() * Math.PI * 2,
      14 + Math.floor(rng() * 24),
      1.35 + rng() * 1.45,
      0.55 + rng() * 0.42,
      0
    );
  }
  const crackData = cctx.getImageData(0, 0, SIZE, SIZE).data;

  const g8 = makeTileableNoiseGrid(8, rng);
  const g16 = makeTileableNoiseGrid(16, rng);
  const g32 = makeTileableNoiseGrid(32, rng);
  const g64 = makeTileableNoiseGrid(64, rng);
  const g128 = makeTileableNoiseGrid(128, rng);

  const rgba = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const n8 = sampleTileable(g8, 8, u, v);
      const n16 = sampleTileable(g16, 16, u, v);
      const n32 = sampleTileable(g32, 32, u, v);
      const n64 = sampleTileable(g64, 64, u, v);
      const n128 = sampleTileable(g128, 128, u, v);

      const fbm = n8 * 0.44 + n16 * 0.26 + n32 * 0.15 + n64 * 0.09 + n128 * 0.06;
      const idx = (y * SIZE + x) * 4;
      const crack = crackData[idx];
      const hiGrain = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
      const sparkle = n128 * 0.48 + hiGrain * 0.52;
      const grime = sampleTileable(g16, 16, u + 0.37, v + 0.61) * 0.52
        + sampleTileable(g64, 64, u + 0.19, v + 0.43) * 0.32
        + n128 * 0.16;

      rgba[idx]     = Math.max(0, Math.min(255, Math.round(fbm * 255)));
      rgba[idx + 1] = crack;
      rgba[idx + 2] = Math.max(0, Math.min(255, Math.round(sparkle * 255)));
      rgba[idx + 3] = Math.max(0, Math.min(255, Math.round(grime * 255)));
    }
  }

  const tex = new THREE.DataTexture(rgba, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.name = 'MoonPalace.patinaNoise1K';
  _patinaNoiseTex = tex;
  return tex;
}

async function fetchTextureSilent(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html') || ctype.includes('text/plain')) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const tex = new THREE.Texture(bitmap);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

/**
 * Loads shared Poly Haven CC0 scanned normal & ARM roughness detail maps
 * (`/textures/pbr/<slot>/{nor,rough}.webp`; GLB/procedural albedo maps remain
 * primary color drivers so each zone retains its bespoke hand-authored palette).
 */
export function loadSharedDetailMaps() {
  if (_detailLoadPromise) return _detailLoadPromise;

  const dummies = getDummyTextures();
  for (const slot of DETAIL_SLOTS) {
    if (!_slotUniforms[slot].nor.value) _slotUniforms[slot].nor.value = dummies.flatNor;
    if (!_slotUniforms[slot].rough.value) _slotUniforms[slot].rough.value = dummies.white;
  }

  _detailLoadPromise = (async () => {
    const out = {};
    await Promise.all(
      DETAIL_SLOTS.map(async (slot) => {
        const [nor, rough] = await Promise.all([
          fetchTextureSilent(publicUrl(`/textures/pbr/${slot}/nor.webp`)),
          fetchTextureSilent(publicUrl(`/textures/pbr/${slot}/rough.webp`)),
        ]);
        if (nor) {
          nor.name = `PBR.${slot}.nor`;
          _slotUniforms[slot].nor.value = nor;
          _slotUniforms[slot].hasNor.value = 1.0;
        }
        if (rough) {
          rough.name = `PBR.${slot}.rough`;
          _slotUniforms[slot].rough.value = rough;
          _slotUniforms[slot].hasRough.value = 1.0;
        }
        out[slot] = { nor, rough };
      })
    );
    return out;
  })();

  return _detailLoadPromise;
}

/**
 * Injects V4 world-space weathering, branching cracks, distance-LOD Poly Haven
 * scanned micro-detail, moonlit upward hoarfrost, and 6-face 3D Voxel Irradiance
 * Probe GI into any MeshStandardMaterial / MeshPhysicalMaterial.
 */
export function applyMoonPalacePatina(mat, opts = {}) {
  if (!mat || (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial)) return mat;
  if (mat.userData?.__moonPatinaApplied || mat.userData?.skipPatina || mat.userData?.patina === false) return mat;
  if (mat.transparent && !(mat.alphaTest > 0.05)) return mat;

  const category = (opts.category && CATEGORY_PROFILES[opts.category]) ? opts.category : 'granite';
  const prof = CATEGORY_PROFILES[category];
  const scaleMul = opts.scale ?? 1.0;
  const strengthMul = opts.strength ?? 1.0;

  const noiseTex = createPatinaNoiseTexture();
  const dummies = getDummyTextures();
  if (!_probeUniforms.cityTex.value) _probeUniforms.cityTex.value = dummies.probe3D;
  if (!_probeUniforms.palaceTex.value) _probeUniforms.palaceTex.value = dummies.probe3D;

  const slotRef = prof.slot ? _slotUniforms[prof.slot] : null;
  if (slotRef) {
    if (!slotRef.nor.value) slotRef.nor.value = dummies.flatNor;
    if (!slotRef.rough.value) slotRef.rough.value = dummies.white;
  }

  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  const pParams1 = new THREE.Vector4(
    prof.macroScale * scaleMul,
    prof.detailScale * scaleMul,
    prof.macroAmp * strengthMul,
    prof.crackAmp * strengthMul
  );
  const pParams2 = new THREE.Vector4(
    prof.roughAmp * strengthMul,
    prof.normalAmp * strengthMul,
    prof.frostAmp * strengthMul,
    prof.rimAmp * strengthMul
  );
  const pGiScale = prof.giScale * (opts.giScale ?? 1.0);
  const isStatue = category === 'statue' ? 1.0 : 0.0;

  mat.customProgramCacheKey = () => {
    const baseKey = typeof prevCacheKey === 'function' ? prevCacheKey.call(mat) : '';
    return `${baseKey}|moonPatinaV4:${category}`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile.call(mat, shader, renderer);
    }

    shader.uniforms.uPatinaNoise = { value: noiseTex };
    shader.uniforms.uPatinaDetailNor = slotRef ? slotRef.nor : { value: dummies.flatNor };
    shader.uniforms.uPatinaDetailRough = slotRef ? slotRef.rough : { value: dummies.white };
    shader.uniforms.uPatinaHasNor = slotRef ? slotRef.hasNor : { value: 0.0 };
    shader.uniforms.uPatinaHasRough = slotRef ? slotRef.hasRough : { value: 0.0 };
    shader.uniforms.uPatinaParams1 = { value: pParams1 };
    shader.uniforms.uPatinaParams2 = { value: pParams2 };
    shader.uniforms.uPatinaGiScale = { value: pGiScale };
    shader.uniforms.uPatinaIsStatue = { value: isStatue };
    shader.uniforms.uPatinaEclipse = _sharedEclipse;

    // V4 3D Voxel Irradiance Probe Volumes
    shader.uniforms.uCityProbe = _probeUniforms.cityTex;
    shader.uniforms.uPalaceProbe = _probeUniforms.palaceTex;
    shader.uniforms.uCityProbeMin = _probeUniforms.cityMin;
    shader.uniforms.uCityProbeMax = _probeUniforms.cityMax;
    shader.uniforms.uCityProbeInvExtent = _probeUniforms.cityInvExtent;
    shader.uniforms.uCityProbeNZ = _probeUniforms.cityNZ;
    shader.uniforms.uPalaceProbeMin = _probeUniforms.palaceMin;
    shader.uniforms.uPalaceProbeMax = _probeUniforms.palaceMax;
    shader.uniforms.uPalaceProbeInvExtent = _probeUniforms.palaceInvExtent;
    shader.uniforms.uPalaceProbeNZ = _probeUniforms.palaceNZ;
    shader.uniforms.uProbeRGBMRange = _probeUniforms.rgbmRange;
    shader.uniforms.uHasProbes = _probeUniforms.hasProbes;

    // --- Vertex shader: unconditional world pos + non-uniform-scale-safe world normal ---
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPatinaWPos;
         varying vec3 vPatinaWNrm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         {
           vec3 pLocPos = transformed;
           vec3 pLocNrm = objectNormal;
           #ifdef USE_INSTANCING
             vec3 pIS2 = vec3(
               dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz),
               dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz),
               dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)
             );
             pLocNrm = mat3(instanceMatrix) * (pLocNrm / max(pIS2, vec3(1e-6)));
             vec4 pWPos = modelMatrix * (instanceMatrix * vec4(pLocPos, 1.0));
           #else
             vec4 pWPos = modelMatrix * vec4(pLocPos, 1.0);
           #endif
           vec3 pMS2 = vec3(
             dot(modelMatrix[0].xyz, modelMatrix[0].xyz),
             dot(modelMatrix[1].xyz, modelMatrix[1].xyz),
             dot(modelMatrix[2].xyz, modelMatrix[2].xyz)
           );
           vPatinaWPos = pWPos.xyz;
           vPatinaWNrm = normalize(mat3(modelMatrix) * (pLocNrm / max(pMS2, vec3(1e-6))));
         }`
      );

    // --- Fragment shader: V4 distance-LOD patina + 6-face 3D Voxel Irradiance Probe GI ---
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uPatinaNoise;
         uniform sampler2D uPatinaDetailNor;
         uniform sampler2D uPatinaDetailRough;
         uniform float uPatinaHasNor;
         uniform float uPatinaHasRough;
         uniform vec4 uPatinaParams1; // x:macroScale y:detailScale z:macroAmp w:crackAmp
         uniform vec4 uPatinaParams2; // x:roughAmp   y:normalAmp   z:frostAmp w:rimAmp
         uniform float uPatinaGiScale;
         uniform float uPatinaIsStatue;
         uniform float uPatinaEclipse;

         uniform highp sampler3D uCityProbe;
         uniform highp sampler3D uPalaceProbe;
         uniform vec3 uCityProbeMin;
         uniform vec3 uCityProbeMax;
         uniform vec3 uCityProbeInvExtent;
         uniform float uCityProbeNZ;
         uniform vec3 uPalaceProbeMin;
         uniform vec3 uPalaceProbeMax;
         uniform vec3 uPalaceProbeInvExtent;
         uniform float uPalaceProbeNZ;
         uniform float uProbeRGBMRange;
         uniform float uHasProbes;

         varying vec3 vPatinaWPos;
         varying vec3 vPatinaWNrm;

         vec3 patinaTriWeights(vec3 wn) {
           vec3 w = pow(abs(wn), vec3(4.0));
           return w / max(w.x + w.y + w.z, 1e-4);
         }

         vec4 patinaSampleTri(sampler2D tex, vec3 p, vec3 tw, float sc) {
           return texture2D(tex, p.zy * sc) * tw.x
                + texture2D(tex, p.xz * sc) * tw.y
                + texture2D(tex, p.xy * sc) * tw.z;
         }

         vec2 patinaDomUV(vec3 p, vec3 wn) {
           vec3 a = abs(wn);
           return (a.y >= a.x && a.y >= a.z) ? p.xz : ((a.x >= a.z) ? p.zy : p.xy);
         }

         float probeFaceZ(float face, float logicalZ, float logicalNZ) {
           float z = clamp(logicalZ, 0.5 / logicalNZ, 1.0 - 0.5 / logicalNZ);
           return (face + z) / 6.0;
         }

         vec3 decodeProbeRGBM(vec4 val) {
           return val.rgb * val.a * uProbeRGBMRange;
         }

         vec3 sampleProbeVolume(highp sampler3D vol, vec3 q, float logicalNZ, vec3 n) {
           // Exact 3-face signed-axis directional irradiance lookup (tokyo-platform formula):
           // cuts sampler3D fetches in half (6 -> 3) with identical smooth normal-squared blending!
           vec2 qxy = clamp(q.xy, vec2(0.01), vec2(0.99));
           vec3 n2 = n * n;
           float wSum = max(n2.x + n2.y + n2.z, 1e-4);
           float fx = (n.x >= 0.0) ? 0.0 : 1.0;
           float fy = (n.y >= 0.0) ? 2.0 : 3.0;
           float fz = (n.z >= 0.0) ? 4.0 : 5.0;
           vec3 cX = decodeProbeRGBM(texture(vol, vec3(qxy, probeFaceZ(fx, q.z, logicalNZ))));
           vec3 cY = decodeProbeRGBM(texture(vol, vec3(qxy, probeFaceZ(fy, q.z, logicalNZ))));
           vec3 cZ = decodeProbeRGBM(texture(vol, vec3(qxy, probeFaceZ(fz, q.z, logicalNZ))));
           return (cX * n2.x + cY * n2.y + cZ * n2.z) / wSum;
         }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float pViewDist = length(vViewPosition);
         vec3 pWN = normalize(vPatinaWNrm);
         vec3 pTW = patinaTriWeights(pWN);
         vec2 pDUV = patinaDomUV(vPatinaWPos, pWN);

         // V4 Fragment Distance LOD (Wave A §2.7):
         //   < 90m: full triplanar macro | >= 90m: fast single dominant-axis fetch
         vec4 pMac = (pViewDist < 90.0)
           ? patinaSampleTri(uPatinaNoise, vPatinaWPos, pTW, uPatinaParams1.x)
           : texture2D(uPatinaNoise, pDUV * uPatinaParams1.x);
         vec4 pFine = (pViewDist < 140.0)
           ? texture2D(uPatinaNoise, pDUV * (uPatinaParams1.x * 3.7))
           : pMac;
         vec4 pDetailARM = (uPatinaHasRough > 0.5 && pViewDist < 160.0)
           ? texture2D(uPatinaDetailRough, pDUV * uPatinaParams1.y)
           : vec4(1.0, 0.55, 0.0, 1.0);

         // Macro weathering + branching cracks + Poly Haven cavity AO (mottling-free on marble!)
         float pWeath = (pMac.r - 0.5) * 2.0 * uPatinaParams1.z;
         float pCrack = clamp(pMac.g * 0.70 + pFine.g * 0.45, 0.0, 1.0) * uPatinaParams1.w;
         float pDetailAO = mix(1.0, mix(0.84, 1.04, pDetailARM.r), uPatinaHasRough * 0.72);
         // Extra carved cavity contrast & directional pale edge wear on stone statues (lions/climbers)
         float pStatueWear = uPatinaIsStatue * smoothstep(0.32, 0.85, pWN.y) * smoothstep(0.42, 0.78, pFine.b) * 0.14;
         float pStatueCavity = mix(1.0, mix(0.76, 1.05, pDetailARM.r), uPatinaIsStatue * uPatinaHasRough);
         diffuseColor.rgb *= clamp(1.0 + pWeath, 0.80, 1.20) * (1.0 - pCrack * 0.54) * pDetailAO * pStatueCavity;
         diffuseColor.rgb += vec3(0.16, 0.20, 0.26) * pStatueWear;

         // Fixed non-reversed moonlit zone mask (Wave A §2.1 — strictly edge0 < edge1!)
         float pUpperPlateau = smoothstep(180.0, 238.0, vPatinaWPos.y);
         float pHighWorld    = 1.0 - smoothstep(110.0, 145.0, vPatinaWPos.z);
         float pMoonZone     = max(pUpperPlateau, pHighWorld);
         float pUpMask       = smoothstep(0.45, 0.85, pWN.y);
         float pFrostNoise   = smoothstep(0.46, 0.84, pMac.r * 0.55 + pFine.b * 0.45);
         float pFrost        = pMoonZone * pUpMask * pFrostNoise * uPatinaParams2.z;
         vec3 pFrostCol      = mix(vec3(0.74, 0.83, 0.96), vec3(0.70, 0.44, 0.38), uPatinaEclipse);
         diffuseColor.rgb    = mix(diffuseColor.rgb, max(diffuseColor.rgb, pFrostCol * 0.82), pFrost * 0.36);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         {
           float pRBreak = (pMac.a - 0.5) * 2.0 * uPatinaParams2.x;
           float pScanR = (pDetailARM.g - 0.52) * (uPatinaHasRough * uPatinaParams2.x * 1.15);
           roughnessFactor = clamp(roughnessFactor + pRBreak + pScanR + pCrack * 0.24 - pFrost * 0.12, 0.18, 0.96);
         }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         if (uPatinaParams2.y > 0.001 && pViewDist < 160.0) {
           // V4 Distance LOD: <90m full triplanar normal, 90..160m single dominant fetch, >160m skipped!
           float pNearFade = 1.0 - smoothstep(22.0, 160.0, pViewDist);
           if (pNearFade > 0.01) {
             vec3 pPerturbW = vec3(0.0);
             if (uPatinaHasNor > 0.5) {
               if (pViewDist < 90.0) {
                 vec3 nX = texture2D(uPatinaDetailNor, vPatinaWPos.zy * uPatinaParams1.y).xyz * 2.0 - 1.0;
                 vec3 nY = texture2D(uPatinaDetailNor, vPatinaWPos.xz * uPatinaParams1.y).xyz * 2.0 - 1.0;
                 vec3 nZ = texture2D(uPatinaDetailNor, vPatinaWPos.xy * uPatinaParams1.y).xyz * 2.0 - 1.0;
                 pPerturbW = (vec3(0.0, nX.y, nX.x) * pTW.x
                            + vec3(nY.x, 0.0, nY.y) * pTW.y
                            + vec3(nZ.x, nZ.y, 0.0) * pTW.z) * uPatinaParams2.y;
               } else {
                 vec3 nD = texture2D(uPatinaDetailNor, pDUV * uPatinaParams1.y).xyz * 2.0 - 1.0;
                 vec3 an = abs(pWN);
                 pPerturbW = ((an.y >= an.x && an.y >= an.z)
                   ? vec3(nD.x, 0.0, nD.y)
                   : ((an.x >= an.z) ? vec3(0.0, nD.y, nD.x) : vec3(nD.x, nD.y, 0.0))) * uPatinaParams2.y;
               }
             } else {
               float gA = (pFine.b - 0.5) * 0.28 + pFine.g * 0.42;
               pPerturbW = vec3(gA, 0.0, (pMac.a - 0.5) * 0.22) * uPatinaParams2.y;
             }
             vec3 pPerturbV = mat3(viewMatrix) * (pPerturbW * pNearFade);
             normal = normalize(normal + pPerturbV);
           }
         }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         {
           // V4 3D Voxel Irradiance Probe GI (replaces old analytical bounceGI cleanly!)
           vec3 pW = vPatinaWPos;
           vec3 pN = normalize(vPatinaWNrm);
           vec3 pProbeGI = vec3(0.0);

           if (uHasProbes > 0.5) {
             if (all(greaterThanEqual(pW, uCityProbeMin)) && all(lessThanEqual(pW, uCityProbeMax))) {
               vec3 qCity = clamp((pW - uCityProbeMin) * uCityProbeInvExtent, vec3(0.0), vec3(1.0));
               // Smooth border feathering prevents any visible box cutoff at volume edges
               vec3 fLo = smoothstep(vec3(0.0), vec3(0.025, 0.02, 0.025), qCity);
               vec3 fHi = 1.0 - smoothstep(vec3(0.975, 0.90, 0.975), vec3(1.0), qCity);
               float cEdge = fLo.x * fLo.z * fHi.x * fHi.y * fHi.z;
               vec3 cGI = sampleProbeVolume(uCityProbe, qCity, uCityProbeNZ, pN);
               // Preserve warm amber city lanterns during Lunar Eclipse!
               pProbeGI += cGI * cEdge * 2.15;
             }

             if (all(greaterThanEqual(pW, uPalaceProbeMin)) && all(lessThanEqual(pW, uPalaceProbeMax))) {
               vec3 qPal = clamp((pW - uPalaceProbeMin) * uPalaceProbeInvExtent, vec3(0.0), vec3(1.0));
               vec3 fLo = smoothstep(vec3(0.0), vec3(0.03, 0.02, 0.02), qPal);
               vec3 fHi = 1.0 - smoothstep(vec3(0.97, 0.92, 0.95), vec3(1.0), qPal);
               float pEdge = fLo.x * fLo.z * fHi.x * fHi.y * fHi.z;
               vec3 palGI = sampleProbeVolume(uPalaceProbe, qPal, uPalaceProbeNZ, pN);
               vec3 eclipsePalTint = mix(vec3(1.0), vec3(1.42, 0.44, 0.34), uPatinaEclipse);
               pProbeGI += palGI * eclipsePalTint * pEdge * 1.95;
             }
           }

           // Subtle moonlit grazing Fresnel rim on moonlit surfaces (crisp silhouette separation)
           vec3 pV = normalize(vViewPosition);
           float pFres = pow(1.0 - clamp(dot(normal, pV), 0.0, 1.0), 3.4);
           float pRimMask = pMoonZone * smoothstep(-0.15, 0.55, pN.y);
           vec3 pRimCol = mix(vec3(0.42, 0.58, 0.88), vec3(0.75, 0.28, 0.18), uPatinaEclipse);
           reflectedLight.indirectDiffuse += pProbeGI * diffuseColor.rgb * (0.31830989 * uPatinaGiScale);
           reflectedLight.indirectSpecular += pRimCol * (pFres * pRimMask * uPatinaParams2.w);
         }`
      );
  };

  // Mutate mat.userData in place (preserving object identity) ONLY AFTER shader hooks install cleanly
  if (!mat.userData || typeof mat.userData !== 'object') mat.userData = {};
  mat.userData.__moonPatinaApplied = true;
  mat.userData.patinaCategory = category;

  mat.needsUpdate = true;
  return mat;
}

const SKIP_ROOT_NAMES = new Set(['sky', 'plaza-pool', 'cloudSea']);

function inferCategory(obj, mat) {
  if (obj.userData?.patina && CATEGORY_PROFILES[obj.userData.patina]) return obj.userData.patina;
  if (mat.userData?.patina && CATEGORY_PROFILES[mat.userData.patina]) return mat.userData.patina;

  let cur = obj.parent;
  let zoneName = '';
  while (cur) {
    if (cur.userData?.patina && CATEGORY_PROFILES[cur.userData.patina]) return cur.userData.patina;
    if (cur.parent && cur.parent.isScene) zoneName = (cur.name || '').toLowerCase();
    cur = cur.parent;
  }

  const nm = `${obj.name || ''} ${mat.name || ''}`.toLowerCase();
  if (nm.includes('bronze') || nm.includes('metal') || nm.includes('burner') || nm.includes('censer') || nm.includes('clock') || nm.includes('axe') || nm.includes('bell')) return 'metal';
  if (nm.includes('marble') || nm.includes('balustrade') || nm.includes('sumeru') || nm.includes('wangzhu') || nm.includes('yulu') || nm.includes('coping') || nm.includes('imperial') || nm.includes('plinth') || nm.includes('throne')) return 'marble';
  if (nm.includes('roof') || nm.includes('tile') || nm.includes('wadang') || nm.includes('chiwen') || nm.includes('ridge')) return 'tile';
  if (nm.includes('wood') || nm.includes('column') || nm.includes('dougong') || nm.includes('door') || nm.includes('lattice') || nm.includes('cart') || nm.includes('barrel') || nm.includes('shop') || nm.includes('bark') || nm.includes('osmanthus') || nm.includes('tree')) return 'wood';
  if (nm.includes('cobble') || nm.includes('street') || nm.includes('avenue') || nm.includes('road')) return 'cobble';
  if (nm.includes('petrified') || nm.includes('statue') || nm.includes('lion') || nm.includes('rabbit') || nm.includes('victim') || nm.includes('guardian')) return 'statue';
  if (nm.includes('cliff') || nm.includes('basalt') || nm.includes('terrain') || nm.includes('mountain') || nm.includes('rock') || nm.includes('boulder')) return 'cliff';
  if (nm.includes('flagstone') || nm.includes('granite') || nm.includes('step') || nm.includes('stair') || nm.includes('paifang') || nm.includes('lantern')) return 'granite';

  if (zoneName === 'palace') return 'marble';
  if (zoneName === 'plaza') return 'granite';
  if (zoneName === 'stairs') return 'granite';
  if (zoneName === 'petrified') return 'statue';
  if (zoneName === 'city') return 'city';
  if (zoneName === 'terrain') return 'cliff';
  return null;
}

function shouldSkipObject(obj) {
  if (!obj || !obj.isMesh) return true;
  if (obj.userData?.skipPatina || obj.userData?.patina === false) return true;
  let cur = obj;
  while (cur) {
    const nm = (cur.name || '').toLowerCase();
    if (SKIP_ROOT_NAMES.has(cur.name) || nm.includes('water') || nm.includes('reflector') || nm.includes('smoke') || nm.includes('halo') || nm.includes('mist') || nm.includes('cloud') || nm.includes('moon') || nm.includes('curtain') || nm.includes('ribbon') || nm.includes('petal') || nm.includes('blossom') || nm.includes('leaf') || nm.includes('foliage') || nm.includes('pine') || nm.includes('shoji') || nm.includes('paper')) {
      return true;
    }
    if (cur.userData?.skipPatina || cur.userData?.patina === false) return true;
    cur = cur.parent;
  }
  return false;
}

const _inFlightPatinaSweeps = new WeakMap();

/**
 * Automatically builds & binds both 3D voxel irradiance probe volumes (if not
 * already registered), loads Poly Haven scanned detail maps, and applies V4
 * world-space patina + probe GI to all eligible materials in the scene.
 * Deduplicates concurrent sweeps on the same root while honoring late spawns.
 */
export async function applyPatinaToScene(scene, ctx = null) {
  if (!scene) return 0;

  const existing = _inFlightPatinaSweeps.get(scene);
  if (existing) {
    existing.rerun = true;
    return existing.promise;
  }

  const state = { rerun: false, promise: null };
  state.promise = (async () => {
    let totalCount = 0;
    try {
      do {
        state.rerun = false;

        if (!_probeVolumes) {
          const probes = buildMoonPalaceProbeVolumes(ctx);
          setPatinaProbeVolumes(probes);
          if (ctx) ctx.giProbes = probes;
        }

        await loadSharedDetailMaps();

        scene.traverse((obj) => {
          if (shouldSkipObject(obj)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat || (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial)) continue;
            if (mat.userData?.__moonPatinaApplied || mat.userData?.skipPatina || mat.userData?.patina === false) continue;
            if (mat.transparent && !(mat.alphaTest > 0.05)) continue;
            if (mat.emissiveIntensity > 0.65) continue;
            const mn = (mat.name || '').toLowerCase();
            if (mn.includes('silk') || mn.includes('gauze') || mn.includes('hair') || mn.includes('skin') || mn.includes('eye') || mn.includes('shoji') || mn.includes('flame') || mn.includes('glow') || mn.includes('curtain')) {
              continue;
            }

            const category = inferCategory(obj, mat);
            if (!category) continue;
            applyMoonPalacePatina(mat, { category });
            totalCount++;
          }
        });
      } while (state.rerun);
      return totalCount;
    } finally {
      if (_inFlightPatinaSweeps.get(scene) === state) {
        _inFlightPatinaSweeps.delete(scene);
      }
    }
  })();

  _inFlightPatinaSweeps.set(scene, state);
  return state.promise;
}
