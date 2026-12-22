// ============================================================================
//  Procedural Weathered Petrified Stone Material + Contact-AO Decal Material
//  (owner: @stairs)
//  Ancient porous limestone/granite (NOT porcelain): deep cracks, roughness ~0.9,
//  world-space dark lichen/moss blotches on upward faces & crevices, vertical
//  rain-streak darkening down backs, base-contact AO gradient, and a restrained
//  moon-directional Fresnel rim (~40% lower than r4 per #67).
// ============================================================================
import * as THREE from 'three';

function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileValueNoise(u, v, period, seed) {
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

function fbm(u, v, period, octaves, seed) {
  let val = 0;
  let amp = 0.5;
  let norm = 0;
  let p = period;
  for (let o = 0; o < octaves; o++) {
    val += amp * tileValueNoise(u, v, p, seed + o * 47);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return val / norm;
}

function crackEdgeField(u, v, cells, seed) {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let d1 = 99;
  let d2 = 99;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ((ix + dx) % cells + cells) % cells;
      const cy = ((iy + dy) % cells + cells) % cells;
      const px = ix + dx + 0.15 + 0.7 * hash2(cx, cy, seed);
      const py = iy + dy + 0.15 + 0.7 * hash2(cx, cy, seed + 13);
      const dist = Math.hypot(gx - px, gy - py);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return d2 - d1;
}

/**
 * Create a soft organic contact-AO / wet-stone stain decal texture placed under
 * every petrified statue so feet, knees & draped hems visually anchor to treads.
 */
function createContactAOTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const n = fbm(x / size, y / size, 5, 3, 911);
      // Soft radial falloff roughened organically like ancient lichen/grime contact shadow
      const warpedR = r + (n - 0.5) * 0.22;
      const alpha = Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - warpedR), 1.45) * 0.90));
      const idx = (y * size + x) * 4;
      img.data[idx] = 5;
      img.data[idx + 1] = 8;
      img.data[idx + 2] = 12;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createPetrifiedMaterials() {
  const size = 512;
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

      const macro = fbm(u, v, 5, 4, 501);
      const micro = fbm(u, v, 24, 3, 613);
      const pores = tileValueNoise(u, v, 112, 709);

      // Prominent weathered fracture cracks (darker crevices!)
      const warpU = (u + (macro - 0.5) * 0.09 + 1) % 1;
      const warpV = (v + (micro - 0.5) * 0.07 + 1) % 1;
      const edgeBig = crackEdgeField(warpU, warpV, 6, 811);
      const edgeFine = crackEdgeField(warpU, warpV, 15, 919);

      const crackBig = edgeBig < 0.055 ? (1 - edgeBig / 0.055) : 0;
      const crackFine = edgeFine < 0.038 ? (1 - edgeFine / 0.038) * 0.72 : 0;
      const crack = Math.max(crackBig, crackFine);

      // Vertical rainwater staining streaks baked at texture scale too
      const streak = fbm(u * 4.5, v * 0.55, 8, 3, 1217);
      const streakDark = Math.max(0, (streak - 0.54) * 1.45);

      // Dark olive-slate crustose lichen blotches concentrated near cracks & pits
      const lichenBase = fbm(u, v, 7, 4, 1021);
      const lichenEdge = fbm(u, v, 24, 2, 1103);
      const lichenMask = Math.max(
        0,
        Math.min(1, (lichenBase - 0.53 + crack * 0.22) * 3.8 * (0.45 + lichenEdge * 0.9))
      );

      // Pitted granite/limestone surface elevation
      const h =
        0.55 +
        (macro - 0.5) * 0.28 +
        (micro - 0.5) * 0.22 +
        (pores - 0.5) * 0.14 -
        crack * 0.48 +
        lichenMask * 0.05;
      heightBuf[y * size + x] = h;

      // Weathered pale ash-granite (matte, mottled, never smooth porcelain!)
      const shade = 0.84 + (macro - 0.5) * 0.26 + (pores - 0.5) * 0.14 - streakDark * 0.28;
      const crackAO = 1 - crack * 0.64;

      let r = 216 * shade * crackAO;
      let g = 220 * shade * crackAO;
      let b = 226 * shade * crackAO;

      // Dark cold lichen & crevice moss blotches (#4e5f55)
      if (lichenMask > 0.01) {
        const lm = lichenMask * 0.58;
        r = r * (1 - lm) + 74 * lm;
        g = g * (1 - lm) + 92 * lm;
        b = b * (1 - lm) + 82 * lm;
      }

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aImg.data[idx + 3] = 255;

      // Very matte porous stone roughness (0.84..0.99 — zero porcelain gloss!)
      const rough = Math.max(0.82, Math.min(0.99, 0.90 + crack * 0.08 + lichenMask * 0.08 + (0.5 - pores) * 0.09));
      const rv = Math.round(rough * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const at = (x, y) => heightBuf[((y + size) % size) * size + ((x + size) % size)];
  const strength = 4.4;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.4, 2.4);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fc,
    map: makeTex(albedoCanvas, true),
    normalMap: makeTex(normalCanvas, false),
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: makeTex(roughCanvas, false),
    roughness: 0.90,
    metalness: 0.02,
    vertexColors: true,
    // Harmonized moonlight bounce floor so distant crowd blends smoothly with Pompeii hero GLBs
    emissive: new THREE.Color(0x28354b),
    emissiveIntensity: 0.22,
  });

  // World-space procedural weathering: unique per-statue lichen/moss blotches on
  // upward-facing shoulders/heads, vertical rain-streak darkening down backs,
  // base contact-AO darkening near treads, and restrained moon-directional rim (~40% lower!).
  stoneMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPetWorldNormal;
        varying vec3 vPetWorldPos;
        varying vec3 vPetLocalPos;
        varying float vPetLocalY;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vPetLocalPos = position;
        vPetLocalY = position.y;
        vec3 petN = objectNormal;
        vec4 petW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          petN = mat3(instanceMatrix) * petN;
          petW = instanceMatrix * petW;
        #endif
        petW = modelMatrix * petW;
        vPetWorldPos = petW.xyz;
        vPetWorldNormal = normalize(mat3(modelMatrix) * petN);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPetWorldNormal;
        varying vec3 vPetWorldPos;
        varying vec3 vPetLocalPos;
        varying float vPetLocalY;
        float petHash3(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float petNoise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(petHash3(i + vec3(0,0,0)), petHash3(i + vec3(1,0,0)), f.x),
                mix(petHash3(i + vec3(0,1,0)), petHash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(petHash3(i + vec3(0,0,1)), petHash3(i + vec3(1,0,1)), f.x),
                mix(petHash3(i + vec3(0,1,1)), petHash3(i + vec3(1,1,1)), f.x), f.y),
            f.z);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 petWp = vPetWorldPos;
          vec3 petWn = normalize(vPetWorldNormal);

          // 1. Unique world-space dark lichen & moss blotches on upward-facing surfaces & hollows
          float lNoise = petNoise3(petWp * 2.1) * 0.65 + petNoise3(petWp * 5.8) * 0.35;
          float upFace = smoothstep(0.25, 0.85, petWn.y);
          float lichenBlotch = smoothstep(0.56, 0.78, lNoise + upFace * 0.18) * (0.35 + 0.65 * upFace);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.22, 0.19), lichenBlotch * 0.62);

          // 2. Vertical rain-streak darkening running down backs & draped cloaks
          float rainPattern = petNoise3(vec3(petWp.x * 7.5, petWp.y * 0.85, petWp.z * 7.5));
          float backSide = smoothstep(-0.2, 0.75, petWn.z) * (1.0 - abs(petWn.y) * 0.6);
          float rainStreak = smoothstep(0.50, 0.82, rainPattern) * (0.40 + 0.60 * backSide);
          diffuseColor.rgb *= (1.0 - rainStreak * 0.34);

          // 3. Subtle directional partial-petrification mineral-growth veins & hairline fracture cracks
          float crackF = abs(petNoise3(petWp * 13.5) - 0.5) * 2.0;
          float fineCrack = 1.0 - smoothstep(0.010, 0.052, crackF);
          float veinF = abs(petNoise3(petWp * 10.0 + vec3(3.1, 1.4, 2.7)) - 0.5) * 2.0;
          float mineralVein = 1.0 - smoothstep(0.010, 0.054, veinF);
          float baseCalc = 1.0 - smoothstep(0.14, 0.74, vPetLocalY);
          float limbReach = smoothstep(0.30, 0.74, length(vPetLocalPos.xz));
          float calcMask = clamp(max(baseCalc * 0.80, limbReach * 0.88), 0.0, 1.0);
          diffuseColor.rgb *= mix(vec3(0.84, 0.87, 0.92), vec3(1.12, 1.16, 1.22), calcMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.74, 0.86), mineralVein * (0.04 + 0.16 * calcMask));
          diffuseColor.rgb *= (1.0 - fineCrack * (0.16 + 0.16 * calcMask));

          // 4. Porous stone mottling + deep compressed ground contact-AO darkening near treads
          float blotch = petNoise3(petWp * 1.45);
          diffuseColor.rgb *= (0.86 + blotch * 0.24);
          float baseAO = mix(0.50, 1.0, smoothstep(0.0, 0.36, vPetLocalY));
          diffuseColor.rgb *= baseAO;
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 pN = normalize(vPetWorldNormal);
          vec3 pV = normalize(vViewPosition);
          float pNdotV = clamp(abs(dot(normalize(normal), pV)), 0.0, 1.0);
          // V4.5 Crisp silver-blue backlight silhouette rim separating petrified bodies cleanly from step risers!
          float pRim = pow(1.0 - pNdotV, 2.20);
          float moonSide = smoothstep(-0.25, 0.80, dot(pN, vec3(-0.426, 0.669, -0.609)));
          float pUp = smoothstep(0.02, 0.88, pN.y);
          vec3 lunarRim = vec3(0.76, 0.86, 1.00) * (pRim * (0.19 + 0.24 * moonSide + 0.11 * pUp) + pUp * 0.048);
          #ifdef USE_COLOR
            lunarRim *= mix(vec3(0.82), vColor.rgb, 0.72);
          #endif
          gl_FragColor.rgb += lunarRim;
        }
        #include <dithering_fragment>`
      );
  };
  stoneMat.customProgramCacheKey = () => 'petrified_weathered_stone_v45b';

  // Soft dark contact-AO grounding decal material placed beneath every statue (subtle, never harsh black bars!)
  const contactAOMat = new THREE.MeshBasicMaterial({
    map: createContactAOTexture(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Extinguished dropped lantern material (weathered stone-dusted pewter/ash — NEVER pitch-black blobs!)
  const deadLanternMat = new THREE.MeshStandardMaterial({
    color: 0x8490a2,
    roughness: 0.84,
    metalness: 0.08,
    emissive: new THREE.Color(0x222e40),
    emissiveIntensity: 0.24,
  });

  // Dedicated weathered cool-grey granite shard material for crumbled statue fragments (#5e6a7c..#7a8698)
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0x768498,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0x202a3a),
    emissiveIntensity: 0.22,
  });

  return { stoneMat, contactAOMat, deadLanternMat, shardMat };
}
