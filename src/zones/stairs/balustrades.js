// ============================================================================
//  Carved Lotus-Post Balustrades (望柱 & 栏板) + Broken/Collapsed Sections
//  (owner: @stairs)
//  Flanks both sides of the Great Stair at x = ±31.2 with intact carved lotus
//  posts, sloped & flat pierced balustrade panels, leaning/broken stumps, and
//  fallen stone balustrade debris on outer treads. Total: 5 draw calls.
// ============================================================================
import * as THREE from 'three';
import { mulberry32 } from './profile.js';
import { mergeSafe, makeBox } from './geomUtils.js';
import { enhanceStairsMaterial } from './v2MatEnhance.js';

/**
 * Sculpt a classic Chinese carved stone lotus-finial balustrade post (莲花望柱).
 * Origin at bottom center of plinth (y = 0), total height ~2.75 m.
 */
function createLotusPostGeometry() {
  const parts = [];

  // Moulded square plinth base
  parts.push(makeBox(0.96, 0.24, 0.96, 0, 0.12, 0));
  parts.push(makeBox(0.82, 0.18, 0.82, 0, 0.33, 0));

  // Chamfered octagonal column shaft (height 1.55m, open-ended for triangle savings)
  const shaft = new THREE.CylinderGeometry(0.34, 0.36, 1.55, 8, 1, true);
  shaft.translate(0, 0.42 + 0.775, 0);
  parts.push(shaft);

  // Subtle carved square abacus neck collar
  parts.push(makeBox(0.82, 0.14, 0.82, 0, 2.02, 0));

  // Sculpted double-lotus finial (覆莲 + 仰莲 + 莲蕾宝珠) via compact 6-seg Lathe
  const lotusPts = [
    new THREE.Vector2(0.02, 2.09),
    new THREE.Vector2(0.42, 2.18), // inverted lotus rim
    new THREE.Vector2(0.28, 2.27), // lotus waist
    new THREE.Vector2(0.45, 2.38), // upward lotus petal lip
    new THREE.Vector2(0.27, 2.56), // bud base
    new THREE.Vector2(0.30, 2.68), // lotus bud swell
    new THREE.Vector2(0.14, 2.84),
    new THREE.Vector2(0.01, 2.96),
  ];
  const finial = new THREE.LatheGeometry(lotusPts, 6);
  parts.push(finial);

  // 4 cardinal petal ribs encircling the upward lotus bowl
  for (let p = 0; p < 4; p++) {
    const a = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
    parts.push(
      makeBox(0.13, 0.26, 0.13, Math.cos(a) * 0.37, 2.36, Math.sin(a) * 0.37, 0, -a, 0.22)
    );
  }

  return mergeSafe(parts);
}

/**
 * Create a jagged fractured stump of a collapsed lotus post (~0.85 m high).
 */
function createBrokenPostGeometry() {
  const parts = [];
  parts.push(makeBox(0.96, 0.24, 0.96, 0, 0.12, 0));
  parts.push(makeBox(0.82, 0.18, 0.82, 0, 0.33, 0));

  // Sheared shaft with slanted jagged top
  const shaft = new THREE.CylinderGeometry(0.33, 0.36, 0.72, 8, 2);
  shaft.translate(0, 0.42 + 0.36, 0);
  const pos = shaft.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0.85) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Diagonal fracture plane + jagged edge
      pos.setY(i, y + x * 0.55 - z * 0.4 + Math.sin(x * 14 + z * 11) * 0.08);
    }
  }
  shaft.computeVertexNormals();
  parts.push(shaft);
  return mergeSafe(parts);
}

/**
 * Build a carved balustrade rail bay spanning Z in [-bayRun/2, +bayRun/2].
 * If `tanSlope != 0`, vertices are vertically sheared by `y += (-z) * tanSlope`
 * so vertical carved balusters remain plumb while rails follow the flight slope!
 */
function createBalustradeBayGeometry(bayRun, tanSlope) {
  const parts = [];
  const innerSpan = bayRun - 0.62; // Clears post shafts cleanly

  // Base sill beam (地栿)
  parts.push(makeBox(0.56, 0.26, innerSpan, 0, 0.16, 0));

  // Bottom waist panel (下枋 + 华板)
  parts.push(makeBox(0.28, 0.78, innerSpan, 0, 0.68, 0));

  // Recessed carved cloud-relief frame strips on both sides of waist panel
  parts.push(makeBox(0.38, 0.14, innerSpan, 0, 1.12, 0));
  parts.push(makeBox(0.38, 0.12, innerSpan, 0, 0.34, 0));

  // Pierced upper gallery balusters (云拱 / 宝瓶 balusters between waist & handrail)
  const balCount = Math.max(3, Math.round(innerSpan / 0.85));
  for (let b = 0; b < balCount; b++) {
    const z = -innerSpan * 0.42 + (innerSpan * 0.84 * b) / Math.max(1, balCount - 1);
    parts.push(makeBox(0.24, 0.48, 0.22, 0, 1.42, z));
  }

  // Moulded top handrail (寻杖)
  parts.push(makeBox(0.52, 0.24, innerSpan + 0.14, 0, 1.72, 0));
  parts.push(makeBox(0.40, 0.12, innerSpan + 0.1, 0, 1.88, 0));

  const merged = mergeSafe(parts);
  if (Math.abs(tanSlope) > 1e-5) {
    const pos = merged.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      pos.setY(i, pos.getY(i) + (-z) * tanSlope);
    }
    merged.computeVertexNormals();
  }
  return merged;
}

/**
 * Fallen balustrade debris fragment (broken lotus head + shattered handrail block).
 */
function createFallenDebrisGeometry() {
  const parts = [];
  // Broken rail slab lying sideways
  parts.push(makeBox(1.9, 0.36, 0.62, 0, 0.18, 0, 0.08, 0.25, 0.12));
  // Toppled lotus-post shaft & bud nearby
  const toppled = new THREE.CylinderGeometry(0.28, 0.33, 1.35, 8);
  toppled.rotateZ(Math.PI * 0.48);
  toppled.rotateY(0.55);
  toppled.translate(0.4, 0.3, 0.95);
  parts.push(toppled);
  // Broken finial sphere/bud
  const bud = new THREE.DodecahedronGeometry(0.34, 0);
  bud.scale(1.0, 1.3, 1.0);
  bud.translate(-0.75, 0.28, 0.68);
  parts.push(bud);
  return mergeSafe(parts);
}

export function buildBalustrades(profile, mats, assets = null) {
  const group = new THREE.Group();
  group.name = 'balustrades';

  const rng = mulberry32(88317);
  const tanSlope = Math.tan(profile.flightSlope); // 0.6 / 0.915 = 0.6557

  const intactPosts = [];
  const brokenPosts = [];
  const flightBays = [];
  const landingBays = [];
  const fallenDebris = [];

  // Pre-chosen dramatic collapsed balustrade zones (flightIndex, side (-1=W,+1=E), bayStart, bayEnd)
  // Carefully placed so both stairsBase and stairsMid showcase ruined sections!
  const collapseZones = [
    { flight: 0, side: -1, b0: 4, b1: 6 },   // West Flight 0 lower-mid (visible from stairsBase!)
    { flight: 0, side: +1, b0: 11, b1: 13 }, // East Flight 0 upper-mid
    { flight: 1, side: -1, b0: 3, b1: 5 },   // West Flight 1 lower (visible from stairsMid!)
    { flight: 1, side: +1, b0: 9, b1: 12 },  // East Flight 1 mid (right below stairsMid camera!)
    { flight: 2, side: -1, b0: 6, b1: 8 },   // West Flight 2
    { flight: 2, side: +1, b0: 13, b1: 15 }, // East Flight 2
    { flight: 3, side: -1, b0: 4, b1: 6 },   // West Flight 3
    { flight: 3, side: +1, b0: 11, b1: 12 }, // East Flight 3 near top
  ];

  const isCollapsedBay = (flightIdx, side, bayIdx) =>
    collapseZones.some(
      (z) => z.flight === flightIdx && z.side === side && bayIdx >= z.b0 && bayIdx <= z.b1
    );

  const isCollapsedPost = (flightIdx, side, postIdx) =>
    collapseZones.some(
      (z) => z.flight === flightIdx && z.side === side && postIdx > z.b0 && postIdx <= z.b1
    );

  const isEdgeOfCollapsePost = (flightIdx, side, postIdx) =>
    collapseZones.some(
      (z) => z.flight === flightIdx && z.side === side && (postIdx === z.b0 || postIdx === z.b1 + 1)
    );

  const FLIGHT_BAYS = 18; // 91.5 / 18 = 5.083 m bay run
  const flightBayRun = profile.flights[0].runLen / FLIGHT_BAYS;

  const LANDING_BAYS = 4; // 18 / 4 = 4.5 m bay run
  const landingBayRun = profile.landingDepth / LANDING_BAYS;

  for (const side of [-1, 1]) {
    const x = side * profile.balustradeX;

    // ---- Flights ----
    for (let f = 0; f < profile.flights.length; f++) {
      const F = profile.flights[f];

      // Posts 0..FLIGHT_BAYS along flight
      for (let p = 0; p <= FLIGHT_BAYS; p++) {
        // Avoid duplicating landing transition posts (let landings place end posts except f===0 p===0 and f===3 p===FLIGHT_BAYS)
        if (p === 0 && f > 0) continue;
        if (p === FLIGHT_BAYS && f < profile.flights.length - 1) continue;

        const z = F.zBottom - p * flightBayRun;
        const y = F.yStart + (p / FLIGHT_BAYS) * (F.yEnd - F.yStart) + 0.72;
        const isGrandCorner = p === 0 || p === FLIGHT_BAYS;

        if (!isGrandCorner && isCollapsedPost(f, side, p)) {
          brokenPosts.push({
            x,
            y,
            z,
            rx: (rng() - 0.5) * 0.12,
            ry: rng() * Math.PI * 2,
            rz: -side * (0.08 + rng() * 0.14),
            scale: 1.0,
          });
        } else {
          const leaning = !isGrandCorner && isEdgeOfCollapsePost(f, side, p);
          intactPosts.push({
            x,
            y,
            z,
            rx: leaning ? (rng() - 0.5) * 0.16 : (rng() - 0.5) * 0.025,
            ry: side < 0 ? 0 : Math.PI,
            rz: leaning ? -side * (0.1 + rng() * 0.16) : (rng() - 0.5) * 0.025,
            scale: isGrandCorner ? 1.24 : 1.0,
          });
        }
      }

      // Rail bays 0..FLIGHT_BAYS-1
      for (let b = 0; b < FLIGHT_BAYS; b++) {
        const zMid = F.zBottom - (b + 0.5) * flightBayRun;
        const yMid = F.yStart + ((b + 0.5) / FLIGHT_BAYS) * (F.yEnd - F.yStart) + 0.72;

        if (isCollapsedBay(f, side, b)) {
          // Place fallen stone debris right inside the outer stair edge
          const dx = side * (profile.innerHalfWidth - 1.2 - rng() * 2.2);
          const dy = profile.heightAt(dx, zMid);
          fallenDebris.push({
            x: dx,
            y: dy,
            z: zMid + (rng() - 0.5) * 1.4,
            ry: rng() * Math.PI * 2,
            scale: 0.9 + rng() * 0.35,
          });
        } else {
          flightBays.push({ x, y: yMid, z: zMid });
        }
      }
    }

    // ---- Landings ----
    for (let l = 0; l < profile.landings.length; l++) {
      const L = profile.landings[l];
      for (let p = 0; p <= LANDING_BAYS; p++) {
        const z = L.zFront - p * landingBayRun;
        const isCorner = p === 0 || p === LANDING_BAYS;
        intactPosts.push({
          x,
          y: L.y + 0.72,
          z,
          rx: (rng() - 0.5) * 0.02,
          ry: side < 0 ? 0 : Math.PI,
          rz: (rng() - 0.5) * 0.02,
          scale: isCorner ? 1.28 : 1.04,
        });
      }
      for (let b = 0; b < LANDING_BAYS; b++) {
        const zMid = L.zFront - (b + 0.5) * landingBayRun;
        landingBays.push({ x, y: L.y + 0.72, z: zMid });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const postAsset = assets?.get?.('stairs/balustrade_post') || null;
  const brokenAsset = assets?.get?.('stairs/balustrade_post_broken') || null;
  const slopedAsset = assets?.get?.('stairs/balustrade_panel_sloped') || null;
  const flatAsset = assets?.get?.('stairs/balustrade_panel') || null;

  const v2HighGroup = new THREE.Group();
  v2HighGroup.name = 'balustradesHighV2';
  group.add(v2HighGroup);

  // Clean 3D procedural Tang granite (removes pre-fix comic Voronoi BaseColor wireframe while
  // keeping all sculpted double-lotus petals, 华板 cloud medallions & baked concave AO!)
  const balMatEnhancer = (m) => enhanceStairsMaterial(m, {
    colorRGB: [1.32, 1.36, 1.46],
    aoMapIntensity: 0.66,
    normalScale: 0.38,
    envMapIntensity: 1.20,
    bounceColor: [0.18, 0.24, 0.34],
    rimColor: [0.18, 0.24, 0.34],
    stripMap: true,
    proceduralGranite: true,
    roughnessOverride: 0.84,
    metalnessOverride: 0.04,
    cacheTag: 'balustrade_clean',
  });

  // 1. Intact Lotus Posts (1 draw call)
  if (postAsset) {
    const matsList = [];
    const colsList = [];
    for (let i = 0; i < intactPosts.length; i++) {
      const p = intactPosts[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      matsList.push(dummy.matrix.clone());
      const v = 0.90 + rng() * 0.16;
      colsList.push(new THREE.Color(v, v, v * 1.03));
    }
    const inst = assets.instanced(postAsset, matsList, {
      name: 'lotusPostsV2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      colors: colsList,
      onMaterial: balMatEnhancer,
      materialTag: 'stone',
    });
    if (inst) v2HighGroup.add(inst);
  } else {
    const postMesh = new THREE.InstancedMesh(createLotusPostGeometry(), mats.carvedMat, intactPosts.length);
    postMesh.name = 'lotusPosts';
    postMesh.castShadow = true;
    postMesh.receiveShadow = true;
    for (let i = 0; i < intactPosts.length; i++) {
      const p = intactPosts[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i, dummy.matrix);
      const v = 0.9 + rng() * 0.15;
      tint.setRGB(v, v, v * 1.03);
      postMesh.setColorAt(i, tint);
    }
    postMesh.instanceMatrix.needsUpdate = true;
    if (postMesh.instanceColor) postMesh.instanceColor.needsUpdate = true;
    postMesh.computeBoundingSphere();
    v2HighGroup.add(postMesh);
  }

  // 2. Broken Post Stumps (1 draw call)
  if (brokenPosts.length > 0) {
    if (brokenAsset) {
      const matsList = brokenPosts.map((p) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      const inst = assets.instanced(brokenAsset, matsList, {
        name: 'brokenLotusPostsV2',
        castShadow: false,
        receiveShadow: true,
        onMaterial: balMatEnhancer,
        materialTag: 'stone',
      });
      if (inst) v2HighGroup.add(inst);
    } else {
      const stumpMesh = new THREE.InstancedMesh(createBrokenPostGeometry(), mats.carvedMat, brokenPosts.length);
      stumpMesh.name = 'brokenLotusPosts';
      stumpMesh.castShadow = false;
      stumpMesh.receiveShadow = true;
      for (let i = 0; i < brokenPosts.length; i++) {
        const p = brokenPosts[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        stumpMesh.setMatrixAt(i, dummy.matrix);
      }
      stumpMesh.instanceMatrix.needsUpdate = true;
      stumpMesh.computeBoundingSphere();
      v2HighGroup.add(stumpMesh);
    }
  }

  // 3. Sloped Flight Rail Bays (1 draw call)
  if (slopedAsset) {
    const matsList = [];
    const colsList = [];
    for (let i = 0; i < flightBays.length; i++) {
      const b = flightBays[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      matsList.push(dummy.matrix.clone());
      const v = 0.88 + rng() * 0.16;
      colsList.push(new THREE.Color(v, v, v * 1.02));
    }
    const inst = assets.instanced(slopedAsset, matsList, {
      name: 'flightBalustradeBaysV2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      colors: colsList,
      onMaterial: balMatEnhancer,
      materialTag: 'stone',
    });
    if (inst) v2HighGroup.add(inst);
  } else {
    const flightBayMesh = new THREE.InstancedMesh(
      createBalustradeBayGeometry(flightBayRun, tanSlope),
      mats.carvedMat,
      flightBays.length
    );
    flightBayMesh.name = 'flightBalustradeBays';
    flightBayMesh.castShadow = true;
    flightBayMesh.receiveShadow = true;
    for (let i = 0; i < flightBays.length; i++) {
      const b = flightBays[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flightBayMesh.setMatrixAt(i, dummy.matrix);
      const v = 0.88 + rng() * 0.16;
      tint.setRGB(v, v, v * 1.02);
      flightBayMesh.setColorAt(i, tint);
    }
    flightBayMesh.instanceMatrix.needsUpdate = true;
    if (flightBayMesh.instanceColor) flightBayMesh.instanceColor.needsUpdate = true;
    flightBayMesh.computeBoundingSphere();
    v2HighGroup.add(flightBayMesh);
  }

  // 4. Flat Landing Rail Bays (1 draw call)
  if (flatAsset) {
    const matsList = landingBays.map((b) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    });
    const inst = assets.instanced(flatAsset, matsList, {
      name: 'landingBalustradeBaysV2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: balMatEnhancer,
      materialTag: 'stone',
    });
    if (inst) v2HighGroup.add(inst);
  } else {
    const landingBayMesh = new THREE.InstancedMesh(
      createBalustradeBayGeometry(landingBayRun, 0),
      mats.carvedMat,
      landingBays.length
    );
    landingBayMesh.name = 'landingBalustradeBays';
    landingBayMesh.castShadow = true;
    landingBayMesh.receiveShadow = true;
    for (let i = 0; i < landingBays.length; i++) {
      const b = landingBays[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      landingBayMesh.setMatrixAt(i, dummy.matrix);
    }
    landingBayMesh.instanceMatrix.needsUpdate = true;
    landingBayMesh.computeBoundingSphere();
    v2HighGroup.add(landingBayMesh);
  }

  // Cheap 1-draw-call Silhouette LOD Rail (~168 tris total) for far views (hero/city/street/palace)
  const lodParts = [];
  for (const side of [-1, 1]) {
    const x = side * profile.balustradeX;
    for (const F of profile.flights) {
      const len = Math.hypot(F.runLen, F.yEnd - F.yStart);
      lodParts.push(makeBox(0.56, 1.85, len, x, (F.yStart + F.yEnd) * 0.5 + 1.65, (F.zBottom + F.zTop) * 0.5, F.slope, 0, 0));
    }
    for (const L of profile.landings) {
      lodParts.push(makeBox(0.56, 1.85, L.depth, x, L.y + 1.65, L.zCenter));
    }
  }
  const balLodMesh = new THREE.Mesh(mergeSafe(lodParts), mats.carvedMat);
  balLodMesh.name = 'balustradesLOD';
  balLodMesh.castShadow = false;
  balLodMesh.receiveShadow = true;
  balLodMesh.visible = false;
  group.add(balLodMesh);

  group.userData.updateLOD = (camera) => {
    if (!camera) return;
    const p = camera.position;
    const inCityStreet = p.y < 18 && p.z > 242;
    const showHigh = !inCityStreet && p.z <= 260 && p.z >= -345;
    v2HighGroup.visible = showHigh;
    balLodMesh.visible = !showHigh;
  };

  // 5. Fallen Collapsed Balustrade Debris (1 draw call)
  if (fallenDebris.length > 0) {
    const debrisMesh = new THREE.InstancedMesh(
      createFallenDebrisGeometry(),
      mats.carvedMat,
      fallenDebris.length
    );
    debrisMesh.name = 'collapsedBalustradeDebris';
    debrisMesh.castShadow = false;
    debrisMesh.receiveShadow = true;
    for (let i = 0; i < fallenDebris.length; i++) {
      const d = fallenDebris[i];
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, d.ry, 0);
      dummy.scale.setScalar(d.scale);
      dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, dummy.matrix);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;
    debrisMesh.computeBoundingSphere();
    group.add(debrisMesh);
  }

  return group;
}
