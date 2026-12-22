// ============================================================================
//  src/zones/plaza/ground.js — Pale flagstone paving, central imperial walkway,
//  shader-baked flickering lantern pools + frost sheen, & cliff-edge balustrade
//  Owner: @plaza
// ============================================================================
import * as THREE from 'three';
import {
  createFlagstoneTextures,
  createImperialWalkwayTextures,
  createMarbleTextures,
  safeMerge,
} from './textures.js';

export const PLAZA_TOP_Y = 240.06; // 6 cm proud of terrain plateau y=240.0 (zero z-fighting)

// Inject macro moonlit wet sheen, hoarfrost micro-sparkle, prop grounding AO,
// and exact flickering cold-blue light pools for all 28 lanterns into stone materials.
function patchPlazaFloorMaterial(mat, uniforms, isWalkway = false) {
  // Wave C4 unclipped plaza stone reflectance & roughness calibration:
  // keeps bevelled flagstone joints & marble relief crisp without blowing out to white!
  if (!isWalkway) {
    mat.color.setHex(0xa8b4c6);
    mat.roughness = 0.66;
  } else {
    mat.color.setHex(0xb4c0d2);
    mat.roughness = 0.62;
  }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uMoonDir = uniforms.uMoonDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPlazaWPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 plazaWorldPos = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
         plazaWorldPos = instanceMatrix * plazaWorldPos;
         #endif
         vPlazaWPos = (modelMatrix * plazaWorldPos).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform vec3 uMoonDir;
         varying vec3 vPlazaWPos;

         float pHash(vec2 p) {
           p = fract(p * vec2(123.34, 456.21));
           p += dot(p, p + 45.32);
           return fract(p.x * p.y);
         }
         float pNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
             mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }
         float pFbm(vec2 p) {
           float v = 0.0, a = 0.5;
           for (int i = 0; i < 3; i++) {
             v += a * pNoise(p);
             p *= 2.07;
             a *= 0.5;
           }
           return v;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Multi-scale world-space tonal weathering + non-repeating stone variation (~25% darker solemn mood)
         float macroN = pFbm(vPlazaWPos.xz * 0.014);
         float medN   = pFbm(vPlazaWPos.xz * 0.048 + vec2(5.7, 2.3));
         float frostN = pFbm(vPlazaWPos.xz * 0.065 + vec2(11.3, 4.7));
         float edgeFrost = smoothstep(86.0, 128.0, abs(vPlazaWPos.x)) * 0.38
                         + smoothstep(-320.0, -300.0, vPlazaWPos.z) * 0.22;
         float frostMask = clamp((frostN - 0.62) * 1.35 + edgeFrost * 0.38, 0.0, 0.48);

         // World-space irregular block-tint overlay breaks up any tile periodicity across 260x330m
         // Slightly deeper solemn stone albedo so palace podium & cold #bfe3ff lantern pools read with rich contrast
         float worldBlockRnd = pHash(floor(vPlazaWPos.xz * vec2(0.24, 0.19)));
         float toneVar = (0.64 + macroN * 0.26) * (0.90 + medN * 0.20) * (0.92 + worldBlockRnd * 0.16);
         diffuseColor.rgb *= toneVar;
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.68, 0.82), frostMask * 0.24);

         // Subtle architectural AO around the hero props & cliff balustrades
         float dTree = length(vPlazaWPos.xz - vec2(78.0, -465.0));
         float dRabbit = length(vPlazaWPos.xz - vec2(-68.0, -445.0));
         float dBurner = length(vPlazaWPos.xz - vec2(0.0, -530.0));
         float propAO = 1.0
           - 0.38 * exp(-dTree * dTree / 220.0)
           - 0.32 * exp(-dRabbit * dRabbit / 46.0)
           - 0.34 * exp(-dBurner * dBurner / 48.0);
         diffuseColor.rgb *= propAO;

         // Damp ice/hoarfrost specular sheen patches near the Moon Pool rim & around all 28 lantern plinths
         vec2 poolDelta = max(abs(vPlazaWPos.xz - vec2(0.0, -425.0)) - vec2(18.5, 71.5), vec2(0.0));
         float poolEdgeDist = length(poolDelta);
         float poolIceMask = smoothstep(8.5, 0.4, poolEdgeDist) * smoothstep(0.32, 0.68, macroN * 0.6 + medN * 0.4);
         float lxIce = (vPlazaWPos.x < 0.0) ? -46.0 : 46.0;
         float izIce = clamp(floor((-335.0 - vPlazaWPos.z) / 20.0 + 0.5), 0.0, 13.0);
         float dLantern = length(vPlazaWPos.xz - vec2(lxIce, -335.0 - izIce * 20.0));
         float lanternIceMask = smoothstep(6.2, 1.4, dLantern) * smoothstep(0.36, 0.72, medN);
         float icePatch = clamp(poolIceMask * 0.75 + lanternIceMask * 0.55, 0.0, 0.85);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.78, 0.94), icePatch * 0.22);

         // Whisper-soft lunar petal sheen under the ancient osmanthus crown
         float petalGlow = exp(-dTree * dTree / 240.0) * smoothstep(3.5, 9.0, dTree);
         diffuseColor.rgb += vec3(0.03, 0.05, 0.08) * petalGlow;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         // Wave C4 unclipped damp stone roughness clamped cleanly to [0.56, 0.78]
         float wetPatch = smoothstep(0.42, 0.78, pFbm(vPlazaWPos.xz * 0.024 + vec2(3.1, 7.4)));
         float wetMicro = smoothstep(0.48, 0.82, pFbm(vPlazaWPos.xz * 0.095 + vec2(9.2, 1.8)));
         float wetAmt = clamp(wetPatch * 0.56 + wetMicro * 0.24, 0.0, 0.72);
         roughnessFactor = mix(roughnessFactor, ${isWalkway ? '0.58' : '0.62'}, wetAmt * 0.62);
         roughnessFactor = clamp(roughnessFactor + frostMask * 0.14 - icePatch * 0.16, 0.56, 0.78);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // Analytic cold blue-white moon-fire light pools from the 28 plaza lanterns
         // Grid: x = ±46, z = -335 - iz * 20 (iz = 0..13)
         float lx = (vPlazaWPos.x < 0.0) ? -46.0 : 46.0;
         float fz = (-335.0 - vPlazaWPos.z) / 20.0;
         float iz0 = clamp(floor(fz), 0.0, 13.0);
         float iz1 = clamp(iz0 + 1.0, 0.0, 13.0);
         float sideIdx = (lx < 0.0) ? 0.0 : 14.0;
         float poolSum = 0.0;

         for (int k = 0; k < 2; k++) {
           float iz = (k == 0) ? iz0 : iz1;
           if (k == 1 && iz == iz0) continue;
           float lz = -335.0 - iz * 20.0;
           float dx = vPlazaWPos.x - lx;
           float dz = vPlazaWPos.z - lz;
           float d2 = dx * dx + dz * dz;
           // Match individual slow lantern flicker & V4 varied intensity / 2 dimmed failing lanterns (idx 5 & 20)
           float idx = sideIdx + iz;
           float ph = idx * 2.371 + 0.5;
           float isFail = (abs(idx - 5.0) < 0.5 || abs(idx - 20.0) < 0.5) ? 1.0 : 0.0;
           float varInt = mix(0.78 + 0.40 * abs(sin((idx + 1.0) * 43.758)), 0.28, isFail);
           float flk = (0.88
             + 0.08 * sin(uTime * (0.72 + mod(idx * 0.17, 0.45)) + ph)
             + 0.04 * sin(uTime * 1.93 + ph * 1.7)) * varInt;
           float falloff = exp(-d2 / 145.0) * 0.16 + exp(-d2 / 38.0) * 0.16;
           poolSum += falloff * flk;
         }

         // Wet flagstones catch soft cold blue-white (#bfe3ff) lantern pools around all 28 lanterns
         float wetness = clamp(1.0 - roughnessFactor, 0.0, 1.0);
         float sheenBoost = 0.88 + wetness * 0.42;
         totalEmissiveRadiance += vec3(0.42, 0.70, 1.00) * poolSum * sheenBoost * ${isWalkway ? '0.44' : '0.62'};

         // Restrained moonlit grazing sheen across damp stone slabs (never clips highlights!)
         vec3 wView = normalize(cameraPosition - vPlazaWPos);
         vec3 wHalf = normalize(normalize(uMoonDir) + wView);
         float wetSpec = pow(max(wHalf.y, 0.0), mix(10.0, 24.0, wetness)) * wetness * wetness;
         totalEmissiveRadiance += vec3(0.20, 0.30, 0.48) * wetSpec * 0.045;

         // Whisper-faint crystalline frost micro-sparkle (true tiny pinprick glints, no square tiles)
         vec2 sparkGrid = vPlazaWPos.xz * 7.5;
         vec2 sparkCell = floor(sparkGrid);
         vec2 sparkLocal = fract(sparkGrid) - 0.5;
         float sparkRnd = pHash(sparkCell);
         float sparkDot = smoothstep(0.16, 0.0, length(sparkLocal));
         float spark = step(0.972, sparkRnd) * sparkDot * (0.45 + 0.55 * sin(uTime * 1.1 + sparkRnd * 62.0));
         totalEmissiveRadiance += vec3(0.58, 0.76, 1.0) * spark * (0.09 + frostMask * 0.32);`
      );
  };
  mat.customProgramCacheKey = () => `plaza-floor-v2-${isWalkway ? 'walk' : 'flag'}`;
}

// ---------------------------------------------------------------------------
// Low Marble Balustrade along Cliff Edges (V2 Baked GLB Instanced + Fallback)
// ---------------------------------------------------------------------------
async function buildCliffBalustrades(ctx, P, marbleTex) {
  const group = new THREE.Group();
  group.name = 'plaza-balustrades';
  group.userData.patina = 'marble';

  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xdce5f2,
    map: marbleTex.map,
    bumpMap: marbleTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.56,
    metalness: 0.04,
    envMapIntensity: 0.58,
  });

  const [postAsset, bayAsset, pierAsset] = await Promise.all([
    ctx.assets?.load?.('plaza/balustrade_post') ?? null,
    ctx.assets?.load?.('plaza/balustrade_bay') ?? null,
    ctx.assets?.load?.('plaza/balustrade_pier') ?? null,
  ]);

  // Define the 4 cliff-edge balustrade runs strictly inside plaza box x∈[-130,130], z∈[-300,-620]
  // Clears @stairs top balustrades (x=±31.2) cleanly by placing plaza terminal piers at x=±33.6, z=-301.0
  const runs = [
    { x0: -129.2, z0: -301.0, x1: -33.6, z1: -301.0 },
    { x0: 33.6, z0: -301.0, x1: 129.2, z1: -301.0 },
    { x0: -129.2, z0: -301.0, x1: -129.2, z1: -620.0 },
    { x0: 129.2, z0: -301.0, x1: 129.2, z1: -620.0 },
  ];

  const postMatrices = [];
  const bayMatrices = [];
  const bayMatricesV2 = [];
  const dummy = new THREE.Object3D();
  const seenPosts = new Set();

  for (const run of runs) {
    const dx = run.x1 - run.x0;
    const dz = run.z1 - run.z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const numBays = Math.max(1, Math.round(len / 6.0));
    const bayLen = len / numBays;

    for (let i = 0; i <= numBays; i++) {
      const t = i / numBays;
      const px = run.x0 + dx * t;
      const pz = run.z0 + dz * t;
      const key = `${Math.round(px * 2)},${Math.round(pz * 2)}`;
      if (!seenPosts.has(key)) {
        seenPosts.add(key);
        dummy.position.set(px, PLAZA_TOP_Y, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());
      }
      if (i < numBays) {
        const mx = run.x0 + dx * ((i + 0.5) / numBays);
        const mz = run.z0 + dz * ((i + 0.5) / numBays);
        dummy.position.set(mx, PLAZA_TOP_Y, mz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(bayLen - 0.36, 1, 1);
        dummy.updateMatrix();
        bayMatrices.push(dummy.matrix.clone());

        // V2 balustrade_bay.glb has canonical span 5.6 m along X
        dummy.scale.set((bayLen - 0.36) / 5.6, 1, 1);
        dummy.updateMatrix();
        bayMatricesV2.push(dummy.matrix.clone());
      }
    }
  }

  // High-detail V2 balustrade group vs cheap distant LOD rail silhouette (saves ~770k tris from below plateau!)
  const v2DetailGroup = new THREE.Group();
  v2DetailGroup.name = 'plaza-balustrades-v2-detail';
  const lodGroup = new THREE.Group();
  lodGroup.name = 'plaza-balustrades-lod';
  lodGroup.visible = false;

  // Cheap distant LOD silhouette (~3k tris total) shown only when camera is far below plateau
  const lodPostGeo = new THREE.BoxGeometry(0.48, 1.52, 0.48);
  lodPostGeo.translate(0, 0.76, 0);
  const lodPostsIM = new THREE.InstancedMesh(lodPostGeo, marbleMat, postMatrices.length);
  lodPostsIM.castShadow = false;
  lodPostsIM.receiveShadow = true;
  postMatrices.forEach((m, i) => lodPostsIM.setMatrixAt(i, m));
  lodPostsIM.instanceMatrix.needsUpdate = true;
  lodPostsIM.computeBoundingSphere();

  const lodBayGeo = new THREE.BoxGeometry(1.0, 1.24, 0.34);
  lodBayGeo.translate(0, 0.62, 0);
  const lodBaysIM = new THREE.InstancedMesh(lodBayGeo, marbleMat, bayMatrices.length);
  lodBaysIM.castShadow = false;
  lodBaysIM.receiveShadow = true;
  bayMatrices.forEach((m, i) => lodBaysIM.setMatrixAt(i, m));
  lodBaysIM.instanceMatrix.needsUpdate = true;
  lodBaysIM.computeBoundingSphere();
  lodGroup.add(lodPostsIM, lodBaysIM);

  // Posts (望柱)
  if (postAsset && ctx.assets?.instanced) {
    const v2Posts = ctx.assets.instanced(postAsset, postMatrices, {
      name: 'plaza_balustrade_posts_v2',
      castShadow: false,
      receiveShadow: true,
      aoMapIntensity: 1.0,
      normalScale: 1.05,
      envMapIntensity: 0.62,
    });
    if (v2Posts) v2DetailGroup.add(v2Posts);
  } else {
    const postParts = [];
    const pBase = new THREE.BoxGeometry(0.62, 0.24, 0.62); pBase.translate(0, 0.12, 0); postParts.push(pBase);
    const pShaft = new THREE.BoxGeometry(0.42, 1.04, 0.42); pShaft.translate(0, 0.76, 0); postParts.push(pShaft);
    const pNeck = new THREE.BoxGeometry(0.54, 0.12, 0.54); pNeck.translate(0, 1.32, 0); postParts.push(pNeck);
    const pLotus = new THREE.CylinderGeometry(0.18, 0.28, 0.18, 8); pLotus.translate(0, 1.46, 0); postParts.push(pLotus);
    const pBud = new THREE.SphereGeometry(0.16, 8, 6); pBud.scale(1, 1.25, 1); pBud.translate(0, 1.62, 0); postParts.push(pBud);
    const postsIM = new THREE.InstancedMesh(safeMerge(postParts), marbleMat, postMatrices.length);
    postsIM.castShadow = false;
    postsIM.receiveShadow = true;
    postMatrices.forEach((m, i) => postsIM.setMatrixAt(i, m));
    postsIM.instanceMatrix.needsUpdate = true;
    postsIM.computeBoundingSphere();
    v2DetailGroup.add(postsIM);
  }

  // Carved Bay Panels (华板 + 宝瓶 + 寻杖)
  if (bayAsset && ctx.assets?.instanced) {
    const v2Bays = ctx.assets.instanced(bayAsset, bayMatricesV2, {
      name: 'plaza_balustrade_bays_v2',
      castShadow: false,
      receiveShadow: true,
      aoMapIntensity: 1.0,
      normalScale: 1.05,
      envMapIntensity: 0.62,
    });
    if (v2Bays) v2DetailGroup.add(v2Bays);
  } else {
    const bayParts = [];
    const bCurb = new THREE.BoxGeometry(1.0, 0.22, 0.46); bCurb.translate(0, 0.11, 0); bayParts.push(bCurb);
    const bLowRail = new THREE.BoxGeometry(1.0, 0.10, 0.26); bLowRail.translate(0, 0.34, 0); bayParts.push(bLowRail);
    const bPanel = new THREE.BoxGeometry(0.92, 0.48, 0.12); bPanel.translate(0, 0.62, 0); bayParts.push(bPanel);
    const bMoldTop = new THREE.BoxGeometry(0.86, 0.06, 0.18); bMoldTop.translate(0, 0.84, 0); bayParts.push(bMoldTop);
    const bMoldBot = new THREE.BoxGeometry(0.86, 0.06, 0.18); bMoldBot.translate(0, 0.40, 0); bayParts.push(bMoldBot);
    const bUpRail = new THREE.BoxGeometry(1.0, 0.11, 0.26); bUpRail.translate(0, 1.02, 0); bayParts.push(bUpRail);
    const bHandrail = new THREE.BoxGeometry(1.0, 0.14, 0.36); bHandrail.translate(0, 1.18, 0); bayParts.push(bHandrail);
    for (const mx of [-0.24, 0.24]) {
      const mul = new THREE.BoxGeometry(0.05, 0.20, 0.16); mul.translate(mx, 0.94, 0); bayParts.push(mul);
    }
    const baysIM = new THREE.InstancedMesh(safeMerge(bayParts), marbleMat, bayMatrices.length);
    baysIM.castShadow = false;
    baysIM.receiveShadow = true;
    bayMatrices.forEach((m, i) => baysIM.setMatrixAt(i, m));
    baysIM.instanceMatrix.needsUpdate = true;
    baysIM.computeBoundingSphere();
    v2DetailGroup.add(baysIM);
  }
  group.add(v2DetailGroup, lodGroup);

  // Four Ceremonial Arrival & Corner Pillars strictly inside plaza box & clearing @stairs at x=±31.2
  const pierCoords = [
    [-33.6, -301.0],
    [33.6, -301.0],
    [-129.2, -301.0],
    [129.2, -301.0],
  ];
  const pierMatrices = pierCoords.map(([x, z], i) => {
    const s = i < 2 ? 1.0 : 0.82;
    dummy.position.set(x, PLAZA_TOP_Y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });

  if (pierAsset && ctx.assets?.instanced) {
    const v2Piers = ctx.assets.instanced(pierAsset, pierMatrices, {
      name: 'plaza_balustrade_piers_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.0,
      normalScale: 1.05,
      envMapIntensity: 0.65,
    });
    if (v2Piers) group.add(v2Piers);
  } else {
    const pierParts = [];
    const base1 = new THREE.BoxGeometry(1.4, 0.45, 1.4); base1.translate(0, 0.225, 0); pierParts.push(base1);
    const base2 = new THREE.BoxGeometry(1.12, 0.35, 1.12); base2.translate(0, 0.625, 0); pierParts.push(base2);
    const shaft = new THREE.CylinderGeometry(0.36, 0.42, 2.2, 8); shaft.translate(0, 1.9, 0); pierParts.push(shaft);
    const cloudCap = new THREE.BoxGeometry(0.96, 0.22, 0.96); cloudCap.translate(0, 3.08, 0); pierParts.push(cloudCap);
    const lotus = new THREE.CylinderGeometry(0.28, 0.44, 0.28, 8); lotus.translate(0, 3.33, 0); pierParts.push(lotus);
    const pearl = new THREE.SphereGeometry(0.25, 10, 8); pearl.scale(1, 1.32, 1); pearl.translate(0, 3.66, 0); pierParts.push(pearl);
    const piersIM = new THREE.InstancedMesh(safeMerge(pierParts), marbleMat, 4);
    piersIM.castShadow = true;
    piersIM.receiveShadow = true;
    piersIM.userData.occluder = true;
    pierMatrices.forEach((m, i) => piersIM.setMatrixAt(i, m));
    piersIM.instanceMatrix.needsUpdate = true;
    piersIM.computeBoundingSphere();
    group.add(piersIM);
  }

  return { group, marbleMat, v2DetailGroup, lodGroup };
}

// ---------------------------------------------------------------------------
// Main Ground Builder
// ---------------------------------------------------------------------------
export async function buildGround(ctx, sharedUniforms) {
  const { world } = ctx;
  const P = world.plaza;
  const group = new THREE.Group();
  group.name = 'plaza-ground';

  const width = P.maxX - P.minX; // 260
  const depth = P.z0 - P.z1;     // 330 (-300 to -630)
  const midZ = (P.z0 + P.z1) / 2; // -465
  const hw = P.pathHalfWidth; // 16

  // Load V2 3D bevelled flagstone tile set & imperial walkway slabs in parallel
  const [fA, fB, fC, fD, impAsset] = await Promise.all([
    ctx.assets?.load?.('plaza/flagstone_a') ?? null,
    ctx.assets?.load?.('plaza/flagstone_b') ?? null,
    ctx.assets?.load?.('plaza/flagstone_c') ?? null,
    ctx.assets?.load?.('plaza/flagstone_d') ?? null,
    ctx.assets?.load?.('plaza/imperial_slab') ?? null,
  ]);
  const flagAssets = [fA, fB, fC, fD].filter(Boolean);
  const useV2Flags = flagAssets.length > 0;

  // 1. Main Courtyard Flagstone Slab (dark mortar underlay when V2 3D tiles visible + cheap textured LOD slab for far/low cameras!)
  const flagTex = createFlagstoneTextures(16, 21);
  const mortarMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.30,
  });
  const flagLodMat = new THREE.MeshStandardMaterial({
    color: 0x8d9bb0,
    map: flagTex.map,
    roughnessMap: flagTex.roughnessMap,
    bumpMap: flagTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.34,
  });
  patchPlazaFloorMaterial(flagLodMat, sharedUniforms, false);

  // Courtyard top deck (BoxGeometry gives crisp cliff-edge stone thickness on south/east/west faces)
  const deckGeo = new THREE.BoxGeometry(width, 1.0, depth);
  const deckMesh = new THREE.Mesh(deckGeo, useV2Flags ? mortarMat : flagLodMat);
  // Drop sub-deck 3 cm below PLAZA_TOP_Y when 3D bevelled flagstone tiles sit atop (zero z-fighting!)
  deckMesh.position.set(0, PLAZA_TOP_Y - (useV2Flags ? 0.53 : 0.50), midZ);
  deckMesh.receiveShadow = true;
  deckMesh.castShadow = false;
  group.add(deckMesh);

  // Container for all high-detail V2 3D bevelled flagstone & imperial walkway tiles (484k tris total)
  // Hidden automatically when camera is below plateau (hero/city/street/stairsBase) AND during Reflector pass!
  const v2FlagsGroup = new THREE.Group();
  v2FlagsGroup.name = 'plaza-v2-flags';
  group.add(v2FlagsGroup);

  // V2 3D Bevelled & Chipped Flagstone Tile Courtyard (4 non-repeating variants × 4 rotations)
  if (useV2Flags) {
    const dummy = new THREE.Object3D();
    const buckets = flagAssets.map(() => []);
    const nRows = 41; // 330 / 41 = 8.0488 m
    const tileD = depth / nRows;
    const scaleZ = tileD / 8.0;
    const wingCols = 14; // 114 / 14 = 8.1429 m
    const wingW = (P.maxX - hw) / wingCols;
    const scaleX = wingW / 8.0;

    const tileHash = (ix, iz) => {
      let h = (ix * 374761393 + iz * 668265263) ^ 0x5bd1e995;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return (h ^ (h >>> 16)) >>> 0;
    };

    for (let iz = 0; iz < nRows; iz++) {
      const cz = P.z0 - (iz + 0.5) * tileD;
      for (const side of [-1, 1]) {
        for (let ic = 0; ic < wingCols; ic++) {
          const cx = side * (hw + (ic + 0.5) * wingW);
          // All wing tiles sit outside |x| >= 16 (and the pool coping/promenade covers |x|<=26.5, z∈[-350,-500]),
          // so never skip edge tiles near z=-350/-500 (prevents dark uncovered cutout rectangles!)

          const h = tileHash(side > 0 ? ic + 20 : -ic - 1, iz);
          const vIdx = h % flagAssets.length;
          const rot90 = ((h >>> 4) & 3) * (Math.PI * 0.5);
          dummy.position.set(cx, PLAZA_TOP_Y - 0.030, cz);
          dummy.rotation.set(0, rot90, 0);
          // When rotated 90°/270°, swap scaleX/scaleZ so tiles stitch airtight!
          const oddRot = ((h >>> 4) & 1) === 1;
          dummy.scale.set(oddRot ? scaleZ : scaleX, 1.0, oddRot ? scaleX : scaleZ);
          dummy.updateMatrix();
          buckets[vIdx].push(dummy.matrix.clone());
        }
      }
    }

    flagAssets.forEach((asset, idx) => {
      if (buckets[idx].length === 0) return;
      const tileGroup = ctx.assets.instanced(asset, buckets[idx], {
        name: `plaza_flagstone_v2_${idx}`,
        castShadow: false,
        receiveShadow: true,
        aoMapIntensity: 1.0,
        normalScale: 0.92,
        envMapIntensity: 0.30,
        onMaterial: (mat) => {
          mat.userData = { ...(mat.userData || {}), patina: 'granite' };
          patchPlazaFloorMaterial(mat, sharedUniforms, false);
        },
      });
      if (tileGroup) v2FlagsGroup.add(tileGroup);
    });
  }

  // Subtle carved cliff-edge overhang molding along south/west/east perimeter (grounds the terrace)
  const marbleTex = createMarbleTextures();
  const corniceMat = new THREE.MeshStandardMaterial({
    color: 0xc2cde0,
    map: marbleTex.map,
    bumpMap: marbleTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.62,
    metalness: 0.04,
    envMapIntensity: 0.52,
  });

  const corniceParts = [];
  const cSW = new THREE.BoxGeometry(97.0, 1.35, 1.0); cSW.translate(-81.5, PLAZA_TOP_Y - 0.62, -300.5); corniceParts.push(cSW);
  const cSE = new THREE.BoxGeometry(97.0, 1.35, 1.0); cSE.translate(81.5, PLAZA_TOP_Y - 0.62, -300.5); corniceParts.push(cSE);
  const cW = new THREE.BoxGeometry(1.0, 1.35, 326); cW.translate(-129.5, PLAZA_TOP_Y - 0.62, -463); corniceParts.push(cW);
  const cE = new THREE.BoxGeometry(1.0, 1.35, 326); cE.translate(129.5, PLAZA_TOP_Y - 0.62, -463); corniceParts.push(cE);
  const corniceMesh = new THREE.Mesh(safeMerge(corniceParts), corniceMat);
  corniceMesh.receiveShadow = true;
  group.add(corniceMesh);

  // 2. Central Imperial Walkway (pathHalfWidth = 16 -> width 32 m) in finer white jade-marble stone
  const walkTex = createImperialWalkwayTextures(1, 1);
  const walkMat = new THREE.MeshStandardMaterial({
    color: 0xb0bdd4,
    map: walkTex.map,
    roughnessMap: walkTex.roughnessMap,
    bumpMap: walkTex.bumpMap,
    bumpScale: 0.045,
    roughness: 0.56,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });
  walkMat.userData = { patina: 'granite' };
  patchPlazaFloorMaterial(walkMat, sharedUniforms, true);

  const walkY = PLAZA_TOP_Y + 0.035; // 3.5 cm proud of flagstones, crisp beveled imperial path
  const walkParts = [];
  const addWalkRect = (x0, x1, z0, z1, h = 0.07) => {
    const w = x1 - x0;
    const d = z0 - z1;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + cx) / 13.0, (pos.getZ(i) + cz) / 13.0);
    }
    g.translate(cx, walkY - h * 0.5, cz);
    walkParts.push(g);
  };

  let walkLodMesh = null;
  if (impAsset && ctx.assets?.instanced) {
    // V2 3D bevelled white-stone imperial slabs on south & north ceremonial runways (4 exact 8m cols!)
    const impMatrices = [];
    const dummy = new THREE.Object3D();
    const addImperialSpan = (zStart, zEnd, nRows) => {
      const span = zStart - zEnd;
      const rowD = span / nRows;
      const scZ = rowD / 8.0;
      for (let iz = 0; iz < nRows; iz++) {
        const cz = zStart - (iz + 0.5) * rowD;
        for (let ix = 0; ix < 4; ix++) {
          const cx = -12.0 + ix * 8.0;
          const flip = ((ix + iz) & 1) === 1 ? Math.PI : 0;
          dummy.position.set(cx, PLAZA_TOP_Y + 0.004, cz);
          dummy.rotation.set(0, flip, 0);
          dummy.scale.set(1.0, 1.0, scZ);
          dummy.updateMatrix();
          impMatrices.push(dummy.matrix.clone());
        }
      }
    };
    addImperialSpan(-300.0, -352.0, 6);  // south runway (52 m)
    addImperialSpan(-498.0, -630.0, 16); // north runway (132 m)

    const impGroup = ctx.assets.instanced(impAsset, impMatrices, {
      name: 'plaza_imperial_walk_v2',
      castShadow: false,
      receiveShadow: true,
      aoMapIntensity: 0.95,
      normalScale: 1.05,
      envMapIntensity: 0.42,
      onMaterial: (mat) => {
        mat.userData = { ...(mat.userData || {}), patina: 'marble' };
        patchPlazaFloorMaterial(mat, sharedUniforms, true);
      },
    });
    if (impGroup) v2FlagsGroup.add(impGroup);

    // Cheap 24-tri imperial runway LOD slab shown only when camera is below plateau
    const lodWalkParts = [];
    const addLodWalk = (x0, x1, z0, z1) => {
      const w = x1 - x0, d = z0 - z1;
      const g = new THREE.BoxGeometry(w, 0.07, d);
      const uv = g.attributes.uv, pos = g.attributes.position;
      const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + cx) / 13.0, (pos.getZ(i) + cz) / 13.0);
      g.translate(cx, walkY - 0.035, cz);
      lodWalkParts.push(g);
    };
    addLodWalk(-hw, hw, -300.0, -352.0);
    addLodWalk(-hw, hw, -498.0, -630.0);
    walkLodMesh = new THREE.Mesh(safeMerge(lodWalkParts), walkMat);
    walkLodMesh.receiveShadow = true;
    walkLodMesh.visible = false;
    group.add(walkLodMesh);
  } else {
    addWalkRect(-hw, hw, -300.0, -352.0);
    addWalkRect(-hw, hw, -498.0, -630.0);
  }

  // Flanking white-marble promenades beside the reflecting pool & side ribbons into palace flanking stairs
  addWalkRect(-26.5, -19.8, -350.0, -500.0);
  addWalkRect(19.8, 26.5, -350.0, -500.0);
  addWalkRect(-26.5, 26.5, -350.0, -353.5);
  addWalkRect(-26.5, 26.5, -496.5, -500.0);
  addWalkRect(-44.0, -34.0, -595.0, -630.0, 0.055);
  addWalkRect(34.0, 44.0, -595.0, -630.0, 0.055);

  const walkMesh = new THREE.Mesh(safeMerge(walkParts), walkMat);
  walkMesh.receiveShadow = true;
  group.add(walkMesh);

  // 3. Subtle beveled dark-grey granite inlay borders flanking the central walkway
  const borderMat = new THREE.MeshStandardMaterial({
    color: 0x525d70,
    roughness: 0.62,
    metalness: 0.06,
    envMapIntensity: 0.45,
  });
  borderMat.userData = { patina: 'granite' };
  const borderParts = [];
  const addBorder = (x, z0, z1, w = 0.65) => {
    const g = new THREE.BoxGeometry(w, 0.085, z0 - z1);
    g.translate(x, PLAZA_TOP_Y + 0.042, (z0 + z1) * 0.5);
    borderParts.push(g);
  };
  for (const s of [-1, 1]) {
    addBorder(s * (hw + 0.32), -300.0, -350.0);
    addBorder(s * (hw + 0.32), -500.0, -622.0);
    addBorder(s * 26.82, -350.0, -500.0);
  }
  const borderMesh = new THREE.Mesh(safeMerge(borderParts), borderMat);
  borderMesh.receiveShadow = true;
  group.add(borderMesh);

  // 4. Low Marble Cliff-Edge Balustrades
  const balustrades = await buildCliffBalustrades(ctx, P, marbleTex);
  group.add(balustrades.group);

  // Distance & pitch LOD switcher: when camera is down below the cliff plateau (hero/city/street/stairsBase)
  // OR pitching steeply upward at the moon (?view=moon), swap sub-pixel 3D bevelled flagstones & carved
  // balustrade detail (~1.26M tris) for the cheap textured ground deck & low-poly rail silhouettes!
  const _camDir = new THREE.Vector3();
  let lastLowLod = null;
  function updateLOD(camera) {
    if (!camera) return;
    camera.getWorldDirection(_camDir);
    const isFarBelow = (camera.position.y < 190 && camera.position.z > -100) || camera.position.z > 200;
    const isSteepUp = _camDir.y > 0.30 && camera.position.y < 252;
    const useLowDetail = isFarBelow || isSteepUp;
    if (useLowDetail === lastLowLod) return;
    lastLowLod = useLowDetail;

    if (useV2Flags) {
      v2FlagsGroup.visible = !useLowDetail;
      deckMesh.material = useLowDetail ? flagLodMat : mortarMat;
      deckMesh.position.y = PLAZA_TOP_Y - (useLowDetail ? 0.50 : 0.53);
      if (walkLodMesh) walkLodMesh.visible = useLowDetail;
    }
    balustrades.v2DetailGroup.visible = !useLowDetail;
    balustrades.lodGroup.visible = useLowDetail;
  }

  return {
    group,
    marbleTex,
    marbleMat: balustrades.marbleMat,
    v2FlagsGroup,
    balustradeLod: { v2DetailGroup: balustrades.v2DetailGroup, lodGroup: balustrades.lodGroup },
    updateLOD,
  };
}
