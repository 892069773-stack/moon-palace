// Signature terrain details (PLAN.md §2):
// 1) Ancient cliff-cut carved niches & weathered relief statues (摩崖石刻/佛龛)
//    flanking the stair gorge walls (outside |x| >= 37, never intruding stair [-32,32]).
// 2) Frozen moonlit waterfall / glacial ice cascade (冰瀑) down the eastern cliff drop.

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTerrainHeight, westMoonlightCeiling } from './noise.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build a single monumental Tang-style cliff-carved niche + weathered seated relief figure
// Local frame: faces +Z, width ~7m, height ~11.5m, depth ~2.6m
function buildCarvedNicheParts(THREE) {
  const frameParts = [];
  const reliefParts = [];

  const pushPart = (arr, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    arr.push(g);
  };

  // Back wall & rock surround slab (embeds into basalt cliff)
  const back = new THREE.BoxGeometry(7.6, 11.8, 2.0);
  back.translate(0, 5.9, -1.2);
  pushPart(frameParts, back);

  // Flanking carved pilasters (left & right jambs)
  for (const s of [-1, 1]) {
    const jamb = new THREE.BoxGeometry(1.15, 8.6, 1.5);
    jamb.translate(s * 2.9, 4.9, 0.35);
    pushPart(frameParts, jamb);

    // Pilaster capital
    const cap = new THREE.BoxGeometry(1.5, 0.65, 1.75);
    cap.translate(s * 2.9, 9.35, 0.45);
    pushPart(frameParts, cap);
  }

  // Pointed Tang / Northern-Wei stepped arch lintel & cornice canopy
  const archSegs = 9;
  for (let i = 0; i < archSegs; i++) {
    const t = i / (archSegs - 1); // 0..1
    const ang = t * Math.PI;
    const ax = Math.cos(ang) * 2.75;
    const ay = 9.1 + Math.sin(ang) * 2.15 + (1 - Math.abs(t - 0.5) * 2) * 0.45; // gentle ogee point
    const block = new THREE.BoxGeometry(1.15, 0.9, 1.65);
    block.rotateZ(ang - Math.PI * 0.5);
    block.translate(ax, ay, 0.45);
    pushPart(frameParts, block);
  }

  // Stepped lotus-petal altar sill ledge at bottom
  const sill1 = new THREE.BoxGeometry(8.2, 0.9, 2.3);
  sill1.translate(0, 0.45, 0.55);
  pushPart(frameParts, sill1);
  const sill2 = new THREE.BoxGeometry(6.8, 0.65, 1.9);
  sill2.translate(0, 1.2, 0.35);
  pushPart(frameParts, sill2);

  // ---- Weathered carved seated moon-guardian / celestial relief inside the alcove ----
  // Lotus pedestal
  const ped = new THREE.CylinderGeometry(1.55, 1.85, 1.0, 10);
  ped.translate(0, 2.0, 0.1);
  pushPart(reliefParts, ped);

  // Cross-legged seated lower robe mass
  const lap = new THREE.CylinderGeometry(1.25, 1.65, 1.5, 9);
  lap.scale(1.1, 1.0, 0.65);
  lap.translate(0, 3.1, 0.15);
  pushPart(reliefParts, lap);

  // Robed torso
  const torso = new THREE.CylinderGeometry(0.75, 1.15, 2.6, 8);
  torso.scale(1.0, 1.0, 0.62);
  torso.translate(0, 4.9, 0.08);
  pushPart(reliefParts, torso);

  // Shoulders & draped sleeves
  const shoulders = new THREE.BoxGeometry(2.4, 0.9, 0.95);
  shoulders.translate(0, 5.9, 0.12);
  pushPart(reliefParts, shoulders);

  // Head + high chignon crown
  const head = new THREE.DodecahedronGeometry(0.68, 1);
  head.scale(0.88, 1.08, 0.85);
  head.translate(0, 7.05, 0.18);
  pushPart(reliefParts, head);

  const crown = new THREE.ConeGeometry(0.42, 0.85, 6);
  crown.translate(0, 7.9, 0.14);
  pushPart(reliefParts, crown);

  // Carved stone mandorla halo disc behind the relief head
  const mandorla = new THREE.CylinderGeometry(1.85, 1.85, 0.25, 14);
  mandorla.rotateX(Math.PI * 0.5);
  mandorla.scale(0.92, 1.18, 1.0);
  mandorla.translate(0, 6.4, -0.22);
  pushPart(reliefParts, mandorla);

  const frameGeo = mergeGeometries(frameParts, false);
  const reliefGeo = mergeGeometries(reliefParts, false);
  frameParts.forEach((g) => g.dispose());
  reliefParts.forEach((g) => g.dispose());

  return { frameGeo, reliefGeo };
}

// Build the Frozen Moonlit Ice Cascade (冰瀑) draping naturally over the eastern basalt cliff
// Positioned at x ∈ [162, 196], hugging the actual cliff heightfield closely (ZERO protruding lower shelf,
// ZERO wavy zebra striping, ZERO floating blob mounds — closes R5-P1-02!).
function createFrozenCascade(THREE, moonDir) {
  const group = new THREE.Group();
  group.name = 'frozenCascade';
  const rng = mulberry32(99104);

  const iceParts = [];
  const pushIce = (geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    iceParts.push(g);
  };

  // Sample the exact east cliff face Z profile down x=178 so the frozen ice ribbon hugs the basalt rock!
  const findCliffZAt = (x, targetY) => {
    for (let z = -312; z <= 30; z += 2) {
      if (getTerrainHeight(x, z) <= targetY) return z + 1.4;
    }
    return -240;
  };

  // Build one continuous high-resolution sculpted vertical glacial curtain draping directly onto the cliff slope
  const segX = 24;
  const segY = 38;
  const sheet = new THREE.PlaneGeometry(1, 1, segX, segY);
  const sp = sheet.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const u = sp.getX(i) * 2.0; // -1..1 across width
    const v = sp.getY(i) + 0.5; // 0 (bottom) .. 1 (top cliff lip)
    const y = 4.0 + v * 231.5; // y ∈ [4..235.5], cleanly below plateau rim (239.85)
    // Gentle organic width taper: narrow rock cleft at top (11m) -> graceful fan mid/lower (22m) -> tucked foot (14m)
    const halfW = 5.5 + Math.sin(v * Math.PI * 0.85) * 6.0 + (1.0 - v) * 2.2;
    const meander = Math.sin(v * 4.2 + 0.7) * 1.8;
    const x = 178.0 + meander + u * halfW;

    // Conform directly to underlying basalt cliff face (edges tuck slightly INTO the basalt so zero hard floating borders!)
    const rockZ = findCliffZAt(x, y);
    const edgePin = 1.0 - Math.pow(Math.abs(u), 2.2);
    // Fine vertical icicle organ-fluting (irregular frequencies — zero zebra waves!)
    const flute =
      (Math.sin(x * 1.35 + 0.4) * 0.55 + Math.cos(x * 2.9 - 1.1) * 0.30 + Math.sin(x * 5.2 + v * 1.2) * 0.16) *
      edgePin;
    const z = rockZ + edgePin * 2.4 - (1.0 - edgePin) * 2.2 + flute;
    sp.setXYZ(i, x, y, z);
  }
  pushIce(sheet);

  // Delicate hanging vertical glacial icicle curtains tucked along natural cliff ledges
  for (let i = 0; i < 42; i++) {
    const vFrac = 0.12 + rng() * 0.82;
    const yTop = 8.0 + vFrac * 224.0;
    const halfW = 4.5 + Math.sin(vFrac * Math.PI * 0.85) * 5.5;
    const u = (rng() * 2 - 1) * 0.85;
    const x = 178.0 + Math.sin(vFrac * 4.2 + 0.7) * 1.8 + u * halfW;
    const zPos = findCliffZAt(x, yTop) + 1.8 + rng() * 1.2;
    const h = 10.0 + rng() * 24.0;
    const rTop = 0.28 + rng() * 0.58;
    const rBot = 0.04 + rng() * 0.12;
    const icicle = new THREE.CylinderGeometry(rTop, rBot, h, 6, 1);
    icicle.translate(x, Math.max(2.0, yTop - h * 0.5), zPos);
    pushIce(icicle);
  }

  const mergedIce = mergeGeometries(iceParts, false);
  iceParts.forEach((g) => g.dispose());

  // Restrained dark-glacial crystalline ice shader: pure organic 2D fBM frozen vertical flow veins
  // (ZERO periodic sin() zebra stripes!), subtle moonlit Fresnel glisten, smoothly fading into dark cliff base.
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0x3a5274,
    roughness: 0.24,
    metalness: 0.16,
    emissive: 0x07101f,
    emissiveIntensity: 0.32,
  });

  iceMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = { value: moonDir.clone().normalize() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vIceWp;\nvarying vec3 vIceWn;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vIceWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vIceWn = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uMoonDir;
        varying vec3 vIceWp;
        varying vec3 vIceWn;
        float iceHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float iceNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(iceHash(i), iceHash(i + vec2(1.0, 0.0)), f.x),
            mix(iceHash(i + vec2(0.0, 1.0)), iceHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Stretched vertical organic crystalline ice veins (zero wavy zebra bars!)
        float v1 = iceNoise(vec2(vIceWp.x * 0.42, vIceWp.y * 0.038));
        float v2 = iceNoise(vec2(vIceWp.x * 1.15 + v1 * 1.2, vIceWp.y * 0.11));
        float vein = smoothstep(0.32, 0.86, v1 * 0.55 + v2 * 0.45);
        float footFade = smoothstep(4.0, 42.0, vIceWp.y);
        vec3 deepIce = vec3(0.055, 0.095, 0.165);
        vec3 frostIce = vec3(0.24, 0.35, 0.52);
        diffuseColor.rgb = mix(vec3(0.02, 0.03, 0.05), mix(deepIce, frostIce, vein * 0.68), footFade);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 iceV = normalize(cameraPosition - vIceWp);
        vec3 iceN = normalize(vIceWn);
        float fres = pow(1.0 - max(dot(iceN, iceV), 0.0), 3.2);
        float heightFade = smoothstep(10.0, 220.0, vIceWp.y);
        float glint = smoothstep(0.62, 0.92, iceNoise(vec2(vIceWp.x * 0.85, vIceWp.y * 0.08)));
        totalEmissiveRadiance += vec3(0.11, 0.19, 0.34) * (fres * 0.48 + glint * 0.14) * heightFade;`
      );
  };
  iceMat.customProgramCacheKey = () => 'glacial-ice-cascade-v5';

  const iceMesh = new THREE.Mesh(mergedIce, iceMat);
  iceMesh.name = 'frozenIceCascadeMesh';
  iceMesh.castShadow = false;
  iceMesh.receiveShadow = true;
  iceMesh.userData.materialTag = 'ice';
  group.add(iceMesh);

  return group;
}

export function createTerrainDetails(THREE, rockMat, moonDir, assets = null) {
  const group = new THREE.Group();
  group.name = 'terrainDetails';

  // 1) Monumental Yungang/Longmen-style cliff-carved niches & weathered guardian reliefs (摩崖石刻)
  //    Carved directly into the sheer terraced plateau cliff face flanking the stair top
  //    (z ≈ -290..-265, |x| ∈ [56, 132], facing south +Z toward the stair & city; strictly
  //    below plateau lip y<=232 and strictly respecting westMoonlightCeiling -> ZERO stair shadow!)
  const findCliffFaceZ = (x, targetY) => {
    for (let z = -310; z <= -120; z += 4) {
      if (getTerrainHeight(x, z) <= targetY) return z + 5.0;
    }
    return -278;
  };

  const placements = [];
  const xPairs = [62, 96, 128];
  const yTiers = [125, 182];
  for (const ax of xPairs) {
    for (const ty of yTiers) {
      for (const side of [-1, 1]) {
        const x = side * ax;
        const z = findCliffFaceZ(x, ty);
        const ceil = westMoonlightCeiling(x, z, 10.0);
        if (ty + 18 > ceil) continue;
        placements.push({
          x,
          y: ty,
          z,
          ry: side * -0.14, // angle slightly inward toward the stair axis
          scale: 1.35 + ((ax % 31) / 31) * 0.25,
        });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const nicheMatrices = placements.map((p) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });

  // V2 sculpted Blender Yungang carved cliff niche GLB via ctx.assets (with procedural fallback!)
  const v2Niches = assets?.instanced?.('env/carved_cliff_niche', nicheMatrices, {
    name: 'cliffCarvedNiches',
    castShadow: false,
    receiveShadow: true,
    occluder: false,
    materialTag: 'stone',
    normalScale: 1.25,
    aoMapIntensity: 1.25,
    envMapIntensity: 0.70,
  });

  if (v2Niches) {
    v2Niches.traverse((o) => { if (o.isMesh) o.userData.patina = 'cliff'; });
    group.add(v2Niches);
  } else {
    const { frameGeo, reliefGeo } = buildCarvedNicheParts(THREE);
    const reliefMat = new THREE.MeshStandardMaterial({
      color: 0x5c6475,
      roughness: 0.72,
      metalness: 0.10,
    });
    const frameIM = new THREE.InstancedMesh(frameGeo, rockMat, nicheMatrices.length);
    const reliefIM = new THREE.InstancedMesh(reliefGeo, reliefMat, nicheMatrices.length);
    frameIM.name = 'cliffCarvedNiches';
    reliefIM.name = 'cliffCarvedReliefs';
    for (let i = 0; i < nicheMatrices.length; i++) {
      frameIM.setMatrixAt(i, nicheMatrices[i]);
      reliefIM.setMatrixAt(i, nicheMatrices[i]);
    }
    frameIM.instanceMatrix.needsUpdate = true;
    reliefIM.instanceMatrix.needsUpdate = true;
    frameIM.computeBoundingSphere();
    reliefIM.computeBoundingSphere();
    frameIM.castShadow = false;
    frameIM.receiveShadow = true;
    reliefIM.castShadow = false;
    reliefIM.receiveShadow = true;
    frameIM.userData.occluder = false;
    frameIM.userData.materialTag = 'stone';
    reliefIM.userData.materialTag = 'stone';
    group.add(frameIM, reliefIM);
  }

  // 2) Frozen moonlit waterfall / ice cascade on the eastern cliff face
  const cascade = createFrozenCascade(THREE, moonDir);
  group.add(cascade);

  return { group };
}
