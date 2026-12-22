// Frost-dusted gnarled mountain pines (迎客松 style, 3 instanced procedural variants).
// Cling to basalt cliff ledges, plateau rim flanks, outer chasm crags, and the sacred north peak.
// Strictly clears stair, plaza, palace, city boxes AND respects westMoonlightCeiling (0 stair shadows!).
// Total budget: 6 InstancedMesh draw calls (3 bark + 3 needle canopies), ~110 trees, castShadow=false.

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTerrainHeight, boxSDF, stairSlopeY, westMoonlightCeiling } from './noise.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build tapered crooked wood limb from a polyline of control points
function buildBranchTube(THREE, pts, rStart, rEnd, radialSegs = 5) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const steps = Math.max(4, pts.length * 2);
  const frames = curve.computeFrenetFrames(steps, false);

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = rStart + (rEnd - rStart) * Math.pow(t, 0.8);

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      positions.push(
        c.x + (N.x * ca + B.x * sa) * r,
        c.y + (N.y * ca + B.y * sa) * r,
        c.z + (N.z * ca + B.z * sa) * r
      );
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const out = geo.toNonIndexed();
  out.computeVertexNormals();
  geo.dispose();
  return out;
}

// Build layered flat-tiered Chinese ink-painting pine needle cloud-pad (lean 80 tris/pad!)
function buildNeedlePad(THREE, cx, cy, cz, rx, ry, rz, rng) {
  const parts = [];
  const subCount = 4;
  for (let i = 0; i < subCount; i++) {
    const ang = (i / subCount) * Math.PI * 2 + rng() * 0.7;
    const dist = i === 0 ? 0 : (0.34 + rng() * 0.32);
    const ox = Math.cos(ang) * rx * dist;
    const oz = Math.sin(ang) * rz * dist;
    const oy = (rng() - 0.35) * ry * 0.45;
    const s = i === 0 ? 0.76 : (0.50 + rng() * 0.24);

    // Low-poly angular faceted tufts read sharply like traditional Chinese ink-brush pine clusters
    // while saving ~150k triangles scene-wide!
    const g = new THREE.IcosahedronGeometry(1.0, 0);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      if (y < 0) y *= 0.45;
      const jag = 0.84 + 0.30 * Math.abs(Math.sin(x * 4.3 + z * 3.1) * Math.cos(z * 4.7 - y * 2.5));
      pos.setXYZ(k, x * rx * s * jag + cx + ox, y * ry * s * jag + cy + oy, z * rz * s * jag + cz + oz);
    }
    const out = g.index ? g.toNonIndexed() : g;
    out.computeVertexNormals();
    parts.push(out);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// Build 3 distinct 迎客松 pine variants: [0] sweeping cliff-leaner, [1] tall twisted crag pine, [2] gnarled bonsai rim pine
function buildPineVariant(THREE, variantIdx) {
  const rng = mulberry32(71001 + variantIdx * 997);
  const barkParts = [];
  const leafParts = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  if (variantIdx === 0) {
    // Variant 0: Classic sweeping 迎客松 leaning boldly outward along +X over the cliff abyss!
    const trunkPts = [
      V(-0.6, -1.5, 0.0),
      V(0.0, 0.4, 0.1),
      V(1.1, 2.8, -0.3),
      V(2.8, 5.2, 0.2),
      V(4.6, 6.8, -0.2),
      V(6.2, 7.6, 0.1),
    ];
    barkParts.push(buildBranchTube(THREE, trunkPts, 0.58, 0.14, 6));
    // Exposed clawing cliff roots
    barkParts.push(buildBranchTube(THREE, [V(0.0, 0.3, 0.1), V(-1.4, -0.3, 0.9), V(-2.3, -1.6, 1.3)], 0.30, 0.08, 5));
    barkParts.push(buildBranchTube(THREE, [V(0.0, 0.2, 0.0), V(-1.3, -0.5, -1.0), V(-2.1, -1.8, -1.4)], 0.28, 0.08, 5));

    // Iconic outstretched horizontal welcoming boughs + tiered needle pads
    const boughs = [
      { pts: [V(2.0, 4.1, -0.1), V(4.6, 4.4, 1.3), V(7.4, 4.1, 1.9)], pad: [7.2, 4.5, 1.9, 3.2, 1.0, 2.3] },
      { pts: [V(3.2, 5.5, 0.1), V(5.4, 5.8, -1.4), V(7.8, 5.6, -2.0)], pad: [7.4, 6.0, -1.9, 2.9, 0.95, 2.2] },
      { pts: [V(2.2, 4.5, 0.0), V(0.5, 5.6, -0.9), V(-0.9, 6.1, -1.3)], pad: [-0.8, 6.5, -1.2, 2.5, 0.9, 2.0] },
      { pts: [V(4.6, 6.8, -0.2), V(6.6, 7.6, 0.6), V(8.5, 7.5, 0.8)], pad: [7.8, 8.0, 0.5, 3.4, 1.1, 2.5] },
    ];
    for (const b of boughs) {
      barkParts.push(buildBranchTube(THREE, b.pts, 0.22, 0.06, 5));
      leafParts.push(buildNeedlePad(THREE, ...b.pad, rng));
    }
    // Crown needle cushion
    leafParts.push(buildNeedlePad(THREE, 5.2, 8.4, -0.2, 3.6, 1.15, 2.8, rng));
  } else if (variantIdx === 1) {
    // Variant 1: Tall asymmetric wind-carved crag pine (twin forked upper canopy)
    const trunkPts = [
      V(0.0, -1.6, 0.0),
      V(0.2, 1.5, 0.2),
      V(-0.6, 4.6, -0.3),
      V(0.4, 7.8, 0.1),
      V(1.2, 10.6, -0.2),
    ];
    barkParts.push(buildBranchTube(THREE, trunkPts, 0.62, 0.15, 6));
    barkParts.push(buildBranchTube(THREE, [V(-0.4, 4.4, -0.2), V(-2.4, 6.2, 0.8), V(-3.8, 7.1, 1.2)], 0.28, 0.08, 5));

    const boughs = [
      { pts: [V(-0.3, 5.2, -0.2), V(2.1, 5.9, 1.2), V(4.0, 5.8, 1.6)], pad: [3.8, 6.2, 1.6, 2.9, 0.95, 2.3] },
      { pts: [V(0.1, 7.2, 0.0), V(-2.2, 7.9, -1.4), V(-4.2, 8.2, -1.8)], pad: [-4.0, 8.6, -1.7, 3.0, 1.0, 2.4] },
      { pts: [V(0.7, 9.0, 0.0), V(2.8, 9.5, -1.0), V(4.6, 9.4, -1.3)], pad: [4.3, 9.9, -1.2, 2.8, 0.95, 2.2] },
    ];
    for (const b of boughs) {
      barkParts.push(buildBranchTube(THREE, b.pts, 0.23, 0.06, 5));
      leafParts.push(buildNeedlePad(THREE, ...b.pad, rng));
    }
    leafParts.push(buildNeedlePad(THREE, -3.5, 7.6, 1.2, 2.6, 0.95, 2.1, rng));
    leafParts.push(buildNeedlePad(THREE, 1.4, 11.4, -0.1, 3.8, 1.25, 3.1, rng));
  } else {
    // Variant 2: Low gnarled wind-bent plateau-rim bonsai pine
    const trunkPts = [
      V(0.0, -1.4, 0.0),
      V(0.7, 0.9, 0.3),
      V(2.1, 2.3, -0.2),
      V(3.3, 3.9, 0.3),
      V(2.8, 5.4, 0.1),
    ];
    barkParts.push(buildBranchTube(THREE, trunkPts, 0.50, 0.12, 6));
    const boughs = [
      { pts: [V(1.6, 2.0, -0.1), V(3.8, 2.4, -1.1), V(5.4, 2.2, -1.4)], pad: [5.1, 2.7, -1.3, 2.6, 0.85, 2.0] },
      { pts: [V(2.9, 3.6, 0.2), V(4.7, 4.1, 1.2), V(6.1, 4.0, 1.5)], pad: [5.7, 4.5, 1.4, 2.5, 0.85, 2.0] },
      { pts: [V(2.6, 4.4, 0.1), V(0.8, 4.9, 0.9), V(-0.6, 5.0, 1.1)], pad: [-0.5, 5.4, 1.0, 2.4, 0.85, 1.9] },
    ];
    for (const b of boughs) {
      barkParts.push(buildBranchTube(THREE, b.pts, 0.20, 0.06, 5));
      leafParts.push(buildNeedlePad(THREE, ...b.pad, rng));
    }
    leafParts.push(buildNeedlePad(THREE, 2.9, 6.0, 0.1, 3.1, 1.05, 2.5, rng));
  }

  const barkGeo = mergeGeometries(barkParts, false);
  const leafGeo = mergeGeometries(leafParts, false);
  barkParts.forEach((g) => g.dispose());
  leafParts.forEach((g) => g.dispose());
  return { barkGeo, leafGeo };
}

// Frost-dusted pine needle shader: deep midnight evergreen pine underneath, delicate silver-blue
// hoarfrost rime ONLY on upward-facing moonlit needle crowns (restrained — never white snow blobs!)
function createFrostPineLeafMaterial(THREE) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x16282e,
    roughness: 0.88,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPineWp;\nvarying vec3 vPineWn;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 pWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pWp = instanceMatrix * pWp;
        #endif
        pWp = modelMatrix * pWp;
        vPineWp = pWp.xyz;
        vec3 pWn = objectNormal;
        #ifdef USE_INSTANCING
          pWn = mat3(instanceMatrix) * pWn;
        #endif
        vPineWn = normalize(mat3(modelMatrix) * pWn);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPineWp;
        varying vec3 vPineWn;
        float pineHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 pN = normalize(vPineWn);
        // Fine pine-needle stipple texture in world space
        float stipple = pineHash(floor(vPineWp.xz * 2.8 + vPineWp.y * 1.7));
        vec3 deepPine  = vec3(0.022, 0.048, 0.056);
        vec3 midPine   = vec3(0.045, 0.088, 0.098);
        vec3 hoarfrost = vec3(0.28, 0.36, 0.48); // restrained cool lunar hoarfrost dusting
        vec3 col = mix(deepPine, midPine, stipple * 0.85);
        // Dust ONLY upward-facing needle crowns with fine silver frost
        float topFrost = smoothstep(0.42, 0.90, pN.y) * smoothstep(0.25, 0.85, stipple);
        col = mix(col, hoarfrost, topFrost * 0.58);
        diffuseColor.rgb = col;`
      );
  };
  mat.customProgramCacheKey = () => 'frost-pine-needles-v1';
  return mat;
}

export function createMountainPines(THREE, assets = null) {
  const group = new THREE.Group();
  group.name = 'mountainPines';
  const rng = mulberry32(825513);

  const perVariant = [[], [], []];
  const dummy = new THREE.Object3D();

  const tryPlace = (x, z, yaw, scale, variantIdx) => {
    // Strictly clear ALL architectural & city boxes!
    if (boxSDF(x, z, -138, 138, -636, -296) < 4) return;
    if (boxSDF(x, z, -274, 274, -1016, -624) < 6) return;
    if (boxSDF(x, z, -440, 440, 120, 785) < 12) return;
    if (Math.abs(x) < 44 && z > -310 && z < 135) return;

    const y = getTerrainHeight(x, z);
    if (y < 18) return; // stay above valley floor & chasm abyss!

    const treeTop = y + 12.5 * scale;
    // Enforce coordinator #31 west moonlight ceiling so ZERO pines EVER shadow the stair!
    if (x < -30 && treeTop > westMoonlightCeiling(x, z, 10.0)) return;
    // Enforce coordinator #31 hero framing ceiling inside [-300,300] x [-300,140]
    if (Math.abs(x) <= 300 && z >= -300 && z <= 140 && treeTop > stairSlopeY(z) + 5.0) return;

    dummy.position.set(x, y - 0.6 * scale, z);
    dummy.rotation.set((rng() - 0.5) * 0.12, yaw, (rng() - 0.5) * 0.10);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    perVariant[variantIdx].push(dummy.matrix.clone());
  };

  // 1) Hero 迎客松 pines clinging right along the plateau cliff rim flanking the plaza & frozen waterfall!
  for (const side of [-1, 1]) {
    const spots = [
      [168, -308], [156, -322], [210, -306], [238, -315], [272, -330],
      [148, -370], [162, -430], [154, -495], [168, -565], [195, -608],
      [284, -645], [298, -710], [288, -790], [305, -875], [292, -960],
      [330, -450], [345, -540], [360, -680], [375, -820], [350, -940],
    ];
    for (const [ax, z] of spots) {
      const x = side * (ax + (rng() - 0.5) * 14);
      const zj = z + (rng() - 0.5) * 16;
      // Orient cliff-leaning variant 0 outward toward the stair chasm / south vista!
      const yaw = side > 0 ? Math.PI * 0.65 + (rng() - 0.5) * 0.8 : -Math.PI * 0.35 + (rng() - 0.5) * 0.8;
      const vIdx = ax < 220 ? (rng() > 0.35 ? 0 : 2) : Math.floor(rng() * 3);
      tryPlace(x, zj, yaw, 1.35 + rng() * 0.95, vIdx);
    }
  }

  // 2) Dramatic cliff-edge pines clinging to outer chasm crags (strictly below stair height & light line!)
  for (let i = 0; i < 36; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = side * (175 + rng() * 210);
    const z = -265 + rng() * 320;
    const yaw = side > 0 ? Math.PI + (rng() - 0.5) * 1.1 : (rng() - 0.5) * 1.1;
    tryPlace(x, z, yaw, 1.2 + rng() * 0.9, i % 3);
  }

  // 3) Ancient gnarled pines crowning the terraced Sacred North Peak & shrine path (z < -1025)!
  const northSpots = [
    [164, -1225, 0, 1.85], [206, -1242, 0, 1.75], [182, -1258, 1, 1.65],
    [135, -1185, 2, 1.6],  [225, -1195, 1, 1.8],  [105, -1135, 0, 1.7],
    [160, -1120, 1, 1.65], [248, -1140, 2, 1.75], [75, -1075, 2, 1.55],
    [210, -1065, 1, 1.6],  [290, -1095, 0, 1.8],  [-295, -1060, 1, 1.8],
    [-330, -1130, 0, 1.9], [-360, -1210, 1, 1.85],[-250, -1045, 2, 1.6],
  ];
  for (const [x, z, vIdx, sc] of northSpots) {
    tryPlace(x, z, rng() * Math.PI * 2, sc, vIdx);
  }

  // V2 Blender baked-PBR Huangshan pine GLBs (real scaly bark + alpha-tested botanical pine-needle sprig cards!)
  const assetIds = ['env/pine_welcoming', 'env/pine_crag', 'env/pine_bonsai'];
  let fallbackMats = null;

  for (let idx = 0; idx < 3; idx++) {
    const mats = perVariant[idx];
    if (mats.length === 0) continue;

    const v2Pine = assets?.instanced?.(assetIds[idx], mats, {
      name: `cliffPine_${idx}`,
      castShadow: false,
      receiveShadow: true,
      occluder: false,
      materialTag: 'foliage',
      onMaterial(mat, sub) {
        const isNeedle = /needle/i.test(sub.name) || /needle/i.test(mat.name || '') || mat.alphaTest > 0 || mat.transparent;
        if (isNeedle) {
          mat.transparent = false;
          mat.alphaTest = 0.42;
          mat.side = THREE.DoubleSide;
          mat.depthWrite = true;
          mat.envMapIntensity = 0.55;
        } else {
          mat.envMapIntensity = 0.60;
        }
      },
    });

    if (v2Pine) {
      group.add(v2Pine);
      continue;
    }

    // Procedural fallback if Blender pine GLB not yet baked
    if (!fallbackMats) {
      fallbackMats = {
        bark: new THREE.MeshStandardMaterial({ color: 0x1e2028, roughness: 0.94, metalness: 0.02 }),
        leaf: createFrostPineLeafMaterial(THREE),
      };
    }
    const { barkGeo, leafGeo } = buildPineVariant(THREE, idx % 3);
    const barkIM = new THREE.InstancedMesh(barkGeo, fallbackMats.bark, mats.length);
    const leafIM = new THREE.InstancedMesh(leafGeo, fallbackMats.leaf, mats.length);
    barkIM.name = `cliffPineBark_${idx}`;
    leafIM.name = `cliffPineNeedles_${idx}`;

    for (let i = 0; i < mats.length; i++) {
      barkIM.setMatrixAt(i, mats[i]);
      leafIM.setMatrixAt(i, mats[i]);
    }
    barkIM.instanceMatrix.needsUpdate = true;
    leafIM.instanceMatrix.needsUpdate = true;
    barkIM.computeBoundingSphere();
    leafIM.computeBoundingSphere();
    barkIM.castShadow = false;
    barkIM.receiveShadow = true;
    leafIM.castShadow = false;
    leafIM.receiveShadow = true;
    barkIM.userData.materialTag = 'wood';
    leafIM.userData.materialTag = 'foliage';
    group.add(barkIM, leafIM);
  }

  return { group };
}
