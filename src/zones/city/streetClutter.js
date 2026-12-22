// ============================================================================
//  src/zones/city/streetClutter.js — V3 Centimeter-Scale Shrouded-City Clutter
//  OWNER: @city
//  Strictly 4 InstancedMesh draw calls (castShadow = false, distance-culled to
//  streetClose) adding Kōenji-level 1.6m human eye-height storytelling along
//  晦城's Main Avenue (z ∈ [155, 345]):
//    1) city_v3_hazard_markers  — charred wooden stakes & cross-rails ringing deadly moonbeams
//    2) city_v3_street_debris   — chalk warning ring stones, wet planks, broken tiles & chips
//    3) city_v3_fallen_lanterns — overturned hexagonal lanterns & dropped bamboo poles
//    4) city_v3_tattered_strips — wind-fluttering torn canopy strips & stake warning ribbons
// ============================================================================
import * as THREE from 'three';
import { mergeNormalized } from './buildings.js';
import { mulberry32 } from './textures.js';

function box(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cyl(rt, rb, h, seg, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * 1) Charred wooden hazard stake with tapered point, iron collar & angled warning plank.
 */
function createHazardStakeGeometry() {
  const parts = [
    // Tapered timber post driven into cobble joints (y = -0.06..0.96)
    cyl(0.052, 0.068, 1.02, 6, 0, 0.45, 0),
    // Pointed top bevel
    cyl(0.012, 0.052, 0.13, 6, 0, 1.02, 0),
    // Weathered warning board / talisman plaque lashed near top
    box(0.38, 0.16, 0.038, 0.03, 0.74, 0.058, 0.04, 0.06, -0.06),
    // Rope/iron binding collar
    box(0.13, 0.045, 0.13, 0, 0.74, 0),
    // Slanted timber brace strut
    cyl(0.018, 0.024, 0.26, 5, 0.09, 0.52, 0, 0, 0, -1.16),
  ];
  const geo = mergeNormalized(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * 2) Low bevelled slab/plank/shard primitive (scaled & tinted per instance into
 *    chalk warning stones, wet timber planks, broken curved roof tiles & masonry chips).
 */
function createDebrisShardGeometry() {
  const parts = [
    box(1.0, 0.16, 0.42, 0, 0.08, 0),
    // Subtle bevelled upper crown for realistic catch-lights at 1.6m grazing angle
    box(0.86, 0.06, 0.32, 0, 0.18, 0),
  ];
  const geo = mergeNormalized(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * 3) Overturned/crushed hexagonal wooden street lantern + snapped bamboo carrying pole.
 *    Origin sits at ground y = 0; lies naturally on its side on the wet cobbles.
 */
function createFallenLanternGeometry() {
  const parts = [];
  // Snapped curved bamboo pole lying flat along X (x = -0.82..+0.55)
  parts.push(cyl(0.018, 0.024, 1.12, 5, -0.22, 0.035, 0.04, 0.04, 0.14, Math.PI * 0.5 - 0.05));
  parts.push(cyl(0.014, 0.018, 0.42, 5, 0.46, 0.065, -0.03, 0.06, -0.28, Math.PI * 0.5 - 0.18));

  // Overturned hexagonal lantern frame lying near pole tip (x ≈ 0.34, y ≈ 0.16)
  const lx = 0.32, ly = 0.16, lz = 0.18;
  // Top & bottom hexagonal wooden collars
  parts.push(cyl(0.14, 0.16, 0.05, 6, lx - 0.15, ly, lz, 0, 0.2, Math.PI * 0.5 + 0.16));
  parts.push(cyl(0.15, 0.13, 0.05, 6, lx + 0.17, ly - 0.04, lz + 0.04, 0, 0.2, Math.PI * 0.5 + 0.16));
  // 6 wooden cage ribs along lantern body
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const ry = Math.sin(a) * 0.125;
    const rz = Math.cos(a) * 0.125;
    parts.push(box(0.32, 0.018, 0.018, lx + 0.01, ly - 0.02 + ry, lz + 0.02 + rz, 0, 0.18, -0.16));
  }
  // Torn paper inner core (slightly dented)
  parts.push(cyl(0.105, 0.115, 0.27, 6, lx + 0.01, ly - 0.02, lz + 0.02, 0, 0.2, Math.PI * 0.5 + 0.16));
  // V5: Quiet abandoned traveler's wrapped wooden lacquer parcel resting beside dropped lantern (+0 draws!)
  parts.push(box(0.28, 0.13, 0.20, -0.34, 0.065, -0.22, 0.04, 0.42, -0.06));
  parts.push(box(0.29, 0.03, 0.04, -0.34, 0.072, -0.22, 0.04, 0.42, -0.06));

  const geo = mergeNormalized(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * 4) Hanging tattered cloth strip (anchored at y = 0, hangs down to y = -1.0)
 *    with subdivisions for smooth vertex wind flutter.
 */
function createTatteredStripGeometry() {
  const geo = new THREE.PlaneGeometry(0.34, 1.0, 1, 5);
  geo.translate(0, -0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); // 0 at top -> -1 at frayed tip
    const t = -y;
    const taper = 1.0 - t * 0.55;
    const notch = t > 0.72 ? Math.sin(t * 14.0) * 0.04 : 0;
    pos.setX(i, pos.getX(i) * taper + notch);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 5) Roadside carved stone lantern shrine (土地龛 / 街边石龛) with stepped plinth,
 *    recessed incense chamber, flanking niche pillars & miniature gabled tile roof.
 */
function createRoadsideShrineGeometry() {
  const parts = [
    // Stepped granite base plinth (y = 0..0.42)
    box(0.96, 0.20, 0.78, 0, 0.10, 0),
    box(0.82, 0.24, 0.66, 0, 0.32, 0),
    // Recessed altar body & back wall (open front along +Z!)
    box(0.76, 0.92, 0.16, 0, 0.88, -0.22),
    box(0.14, 0.92, 0.56, -0.31, 0.88, 0.0),
    box(0.14, 0.92, 0.56,  0.31, 0.88, 0.0),
    // Offering table ledge + tiny stone incense bowl
    box(0.74, 0.08, 0.44, 0, 0.50, 0.10),
    cyl(0.09, 0.07, 0.12, 6, 0, 0.60, 0.12),
    // Eave lintel & miniature pitched stone gable roof
    box(1.08, 0.10, 0.88, 0, 1.38, 0.02),
    box(1.16, 0.14, 0.54, 0, 1.54, -0.18,  0.46, 0, 0),
    box(1.16, 0.14, 0.54, 0, 1.54,  0.22, -0.46, 0, 0),
    box(1.18, 0.12, 0.14, 0, 1.72,  0.02), // Roof ridge
  ];
  const geo = mergeNormalized(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * 6) Partially-open sliding timber shopfront shutter frame & warm backlit shoji screen
 *    (recessed cleanly behind Main Avenue colonnade piers for Kōenji street life!).
 */
function createOpenShutterFrameGeometry() {
  const parts = [
    // Left & right stacked open folding lattice shutter wings angled outward!
    box(0.64, 2.35, 0.07, -1.02, 1.18, 0.24, 0,  0.52, 0),
    box(0.64, 2.35, 0.07,  1.02, 1.18, 0.24, 0, -0.52, 0),
    // Top transom beam & lower wooden threshold step
    box(2.38, 0.16, 0.18, 0, 2.40, 0.02),
    box(2.34, 0.12, 0.34, 0, 0.06, 0.12),
    // Vertical mullion lattice bars across the warm shoji screen
    box(0.05, 2.28, 0.05, -0.44, 1.18, 0.02),
    box(0.05, 2.28, 0.05,  0.00, 1.18, 0.02),
    box(0.05, 2.28, 0.05,  0.44, 1.18, 0.02),
    box(1.56, 0.05, 0.05,  0.00, 0.72, 0.02),
    box(1.56, 0.05, 0.05,  0.00, 1.56, 0.02),
  ];
  const geo = mergeNormalized(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * Builds all centimeter-scale V3/V4 street storytelling InstancedMeshes for 晦城
 * (strictly distance-culled to streetClose — 0 draws in city/hero/overview/plaza!).
 */
export function buildStreetClutter(layout, mats, moonDir) {
  const rand = mulberry32(20260303);
  const group = new THREE.Group();
  group.name = 'cityV3StreetClutter';

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const mainMoonbeam = layout.moonbeams[0]; // (-2.2, 266.0, r=3.0)
  const nearMoonbeams = layout.moonbeams.filter((mb) => mb.z >= 155 && mb.z <= 345);

  // =========================================================================
  // 1) Wooden Hazard Stakes & Side-Alley Barricade Posts (`city_v3_hazard_markers`)
  // =========================================================================
  const stakeSpecs = [];
  for (const mb of nearMoonbeams) {
    const nStakes = mb === mainMoonbeam ? 9 : (mb.isMainAveExtra ? 5 : 6);
    const ringR = mb.radius + 0.68;
    for (let i = 0; i < nStakes; i++) {
      const ang = (i / nStakes) * Math.PI * 2 + (rand() - 0.5) * 0.24;
      // Keep a narrow visual gap on the camera-facing side of the hero victim so cu_victim stays crystal-clear!
      if (mb === mainMoonbeam && Math.cos(ang - 0.78) > 0.86) continue;
      const r = ringR + (rand() - 0.5) * 0.26;
      const sx = mb.x + Math.cos(ang) * r;
      const sz = mb.z + Math.sin(ang) * r;
      stakeSpecs.push({
        x: sx,
        y: 0.04,
        z: sz,
        rx: (rand() - 0.5) * 0.22,
        ry: -ang + Math.PI * 0.5 + (rand() - 0.5) * 0.35,
        rz: (rand() - 0.5) * 0.20,
        scale: 0.86 + rand() * 0.30,
        tint: (mb === mainMoonbeam || mb.isMainAveExtra) && i % 2 === 0 ? 0x8a5b46 : 0x5c4b40,
      });
    }
  }
  // V4: Blocked EW cross-lane barricade stakes at z = 248 (x ≈ ±10.4) warning travelers of side-street moonbeams!
  for (const side of [-1, 1]) {
    for (const dz of [-3.2, -1.1, 1.2, 3.1]) {
      stakeSpecs.push({
        x: side * (10.3 + (rand() - 0.5) * 0.5),
        y: 0.04,
        z: 248.0 + dz,
        rx: (rand() - 0.5) * 0.26,
        ry: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
        rz: (rand() - 0.5) * 0.18,
        scale: 0.96 + rand() * 0.24,
        tint: 0x6f4c3a,
      });
    }
  }

  const stakeGeo = createHazardStakeGeometry();
  const stakeIM = new THREE.InstancedMesh(stakeGeo, mats.weatheredWoodMat, Math.max(1, stakeSpecs.length));
  stakeIM.name = 'city_v3_hazard_markers';
  stakeIM.castShadow = false;
  stakeIM.receiveShadow = true;
  stakeIM.userData.patina = 'wood';
  for (let i = 0; i < stakeSpecs.length; i++) {
    const s = stakeSpecs[i];
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.rx, s.ry, s.rz);
    dummy.scale.setScalar(s.scale);
    dummy.updateMatrix();
    stakeIM.setMatrixAt(i, dummy.matrix);
    color.setHex(s.tint);
    stakeIM.setColorAt(i, color);
  }
  stakeIM.instanceMatrix.needsUpdate = true;
  if (stakeIM.instanceColor) stakeIM.instanceColor.needsUpdate = true;
  stakeIM.computeBoundingSphere();
  group.add(stakeIM);

  // =========================================================================
  // 2) Chalk Warning Stones + Wet Planks + Broken Tiles (`city_v3_street_debris`)
  // =========================================================================
  const debrisSpecs = [];

  // 2a) Organic lime-chalked perimeter warning stones circling each deadly moonbeam!
  for (const mb of nearMoonbeams) {
    const nStones = mb === mainMoonbeam ? 22 : 14;
    const ringR = mb.radius + 0.42;
    for (let i = 0; i < nStones; i++) {
      const ang = (i / nStones) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      const r = ringR + (rand() - 0.5) * 0.28;
      debrisSpecs.push({
        x: mb.x + Math.cos(ang) * r,
        y: 0.036,
        z: mb.z + Math.sin(ang) * r,
        rx: (rand() - 0.5) * 0.14,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.14,
        sx: 0.22 + rand() * 0.20,
        sy: 0.22 + rand() * 0.24,
        sz: 0.34 + rand() * 0.28,
        tint: i % 3 === 0 ? 0xc2d0e4 : (i % 3 === 1 ? 0xa5b4ca : 0xdae4f4),
      });
    }
  }

  // 2b) Scattered wet timber gutter planks & drainage trench boards along Main Avenue (z ∈ [165..310])
  const heroPlanks = [
    [ 8.2, 294.2,  0.14, 1.55, 0.22, 0.55],
    [ 7.7, 289.8, -0.32, 1.28, 0.18, 0.44],
    [-8.3, 287.4,  0.22, 1.42, 0.20, 0.50],
    [ 8.4, 279.6,  0.08, 1.65, 0.20, 0.48],
    [-7.9, 273.0, -0.45, 1.18, 0.18, 0.46],
    [ 8.1, 265.2,  0.28, 1.38, 0.20, 0.44],
    [-8.4, 258.6,  0.10, 1.52, 0.22, 0.52],
    // V4: Spilled broken planks & cargo debris scattered around the collapsed midground cart (-7.5, 243.5)!
    [-6.1, 244.4,  0.72, 1.48, 0.22, 0.46],
    [-6.8, 242.1, -0.58, 1.32, 0.20, 0.42],
    [-8.4, 245.9,  1.15, 1.18, 0.18, 0.44],
    [ 8.3, 245.0, -0.18, 1.48, 0.20, 0.46],
    [-8.1, 232.0,  0.34, 1.36, 0.18, 0.48],
    [ 8.0, 212.5, -0.12, 1.44, 0.20, 0.46],
    [-7.8, 198.0,  0.26, 1.38, 0.20, 0.46],
  ];
  for (const [px, pz, ry, sx, sy, sz] of heroPlanks) {
    debrisSpecs.push({
      x: px, y: 0.04, z: pz, rx: 0, ry, rz: (rand() - 0.5) * 0.04,
      sx, sy, sz,
      tint: 0x3b2c23, // Dark water-soaked timber plank
    });
  }

  // 2c) Broken blue-black clay roof tiles, stone spall chips & gutter leaves along shopfront curbs & moonbeam rims
  for (let i = 0; i < 110; i++) {
    const inHero = i < 64;
    const side = i % 2 === 0 ? 1 : -1;
    const z = inHero
      ? 258 + rand() * 44 // Concentrated in ?view=street 1.6m human foreground sightline!
      : 162 + rand() * 145;
    const isNearCurb = rand() < 0.78;
    const x = isNearCurb
      ? side * (7.2 + rand() * 2.5)
      : (rand() - 0.5) * 14.0;
    // Don't clutter directly inside the clean moonbeam statue footprint
    if (Math.hypot(x - mainMoonbeam.x, z - mainMoonbeam.z) < 2.1) continue;

    const kind = rand();
    if (kind < 0.48) {
      // Broken curved slate roof tile shard
      debrisSpecs.push({
        x, y: 0.042, z,
        rx: (rand() - 0.5) * 0.24, ry: rand() * Math.PI * 2, rz: (rand() - 0.5) * 0.22,
        sx: 0.24 + rand() * 0.20, sy: 0.18 + rand() * 0.12, sz: 0.34 + rand() * 0.22,
        tint: 0x263148,
      });
    } else if (kind < 0.78) {
      // Damp fallen stone chip / curb pebble
      debrisSpecs.push({
        x, y: 0.04, z,
        rx: (rand() - 0.5) * 0.3, ry: rand() * Math.PI * 2, rz: (rand() - 0.5) * 0.3,
        sx: 0.16 + rand() * 0.20, sy: 0.24 + rand() * 0.18, sz: 0.24 + rand() * 0.20,
        tint: 0x4b5365,
      });
    } else {
      // Damp dark amber/ochre fallen leaf cluster drifting along puddle rims
      debrisSpecs.push({
        x, y: 0.036, z,
        rx: 0, ry: rand() * Math.PI * 2, rz: 0,
        sx: 0.14 + rand() * 0.14, sy: 0.06, sz: 0.18 + rand() * 0.14,
        tint: 0x5c3c22,
      });
    }
  }

  const debrisGeo = createDebrisShardGeometry();
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42, // Damp night rain-sheen catching warm amber street reflections
    metalness: 0.04,
    envMapIntensity: 1.15,
  });
  debrisMat.userData.patina = 'cobble';
  const debrisIM = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisSpecs.length);
  debrisIM.name = 'city_v3_street_debris';
  debrisIM.castShadow = false;
  debrisIM.receiveShadow = true;
  debrisIM.userData.patina = 'cobble';
  for (let i = 0; i < debrisSpecs.length; i++) {
    const d = debrisSpecs[i];
    dummy.position.set(d.x, d.y, d.z);
    dummy.rotation.set(d.rx, d.ry, d.rz);
    dummy.scale.set(d.sx, d.sy, d.sz);
    dummy.updateMatrix();
    debrisIM.setMatrixAt(i, dummy.matrix);
    color.setHex(d.tint);
    debrisIM.setColorAt(i, color);
  }
  debrisIM.instanceMatrix.needsUpdate = true;
  if (debrisIM.instanceColor) debrisIM.instanceColor.needsUpdate = true;
  debrisIM.computeBoundingSphere();
  group.add(debrisIM);

  // =========================================================================
  // 3) Overturned Fallen Lanterns & Dropped Poles (`city_v3_fallen_lanterns`)
  // =========================================================================
  const fallenSpecs = [
    // Right outside the chalk warning ring of hero moonbeam (-2.2, 266) — dropped in panic!
    { x:  1.45, z: 268.9, ry:  0.65, scale: 1.06, tint: 0x6b472d },
    { x: -5.35, z: 263.4, ry: -1.85, scale: 0.98, tint: 0x593a26 },
    // V4: Beside additional midground Main Avenue moonbeams & collapsed cart (-7.5, 243.5)!
    { x:  1.85, z: 278.4, ry: -0.95, scale: 0.98, tint: 0x6b462d },
    { x:  1.15, z: 258.2, ry:  1.15, scale: 1.00, tint: 0x68442c },
    { x: -6.10, z: 245.6, ry: -0.62, scale: 1.04, tint: 0x704a30 },
    // Foreground roadside near handcart & barrels (1.6m eye-height storytelling!)
    { x:  7.25, z: 292.6, ry:  2.25, scale: 1.02, tint: 0x70492e },
    { x: -7.60, z: 281.2, ry:  0.95, scale: 0.95, tint: 0x5c3c26 },
    { x:  7.85, z: 256.8, ry: -0.75, scale: 1.00, tint: 0x62402a },
    { x: -7.50, z: 234.5, ry:  1.55, scale: 0.96, tint: 0x583824 },
    { x:  6.90, z: 205.0, ry: -2.40, scale: 1.04, tint: 0x64412a },
    // Beside the quay moonbeam (56, 312.5)
    { x: 52.20, z: 311.4, ry:  0.40, scale: 1.12, tint: 0x66442c },
    { x: 59.60, z: 314.2, ry: -1.40, scale: 1.08, tint: 0x5c3d28 },
  ];

  const fallenGeo = createFallenLanternGeometry();
  const fallenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x2e1306), // Subtle dying-ember warmth on dropped wooden lanterns
    emissiveIntensity: 0.42,
    roughness: 0.56,
    metalness: 0.06,
  });
  fallenMat.userData.patina = 'wood';
  const fallenIM = new THREE.InstancedMesh(fallenGeo, fallenMat, fallenSpecs.length);
  fallenIM.name = 'city_v3_fallen_lanterns';
  fallenIM.castShadow = false;
  fallenIM.receiveShadow = true;
  fallenIM.userData.patina = 'wood';
  for (let i = 0; i < fallenSpecs.length; i++) {
    const f = fallenSpecs[i];
    dummy.position.set(f.x, 0.04, f.z);
    dummy.rotation.set(0, f.ry, 0);
    dummy.scale.setScalar(f.scale);
    dummy.updateMatrix();
    fallenIM.setMatrixAt(i, dummy.matrix);
    color.setHex(f.tint);
    fallenIM.setColorAt(i, color);
  }
  fallenIM.instanceMatrix.needsUpdate = true;
  if (fallenIM.instanceColor) fallenIM.instanceColor.needsUpdate = true;
  fallenIM.computeBoundingSphere();
  group.add(fallenIM);

  // =========================================================================
  // 4) Swaying Tattered Canopy Cloth Strips & Hazard Ribbons (`city_v3_tattered_strips`)
  // =========================================================================
  const stripSpecs = [];
  const sxDir = moonDir.x / Math.max(0.05, moonDir.y);
  const szDir = moonDir.z / Math.max(0.05, moonDir.y);

  // 4a) Torn frayed dark canopy strips hanging along the west louver hem (x ≈ +2.9, y ≈ 11.7)
  //     framing the sky-canyon vista subtly in the cold mountain draft!
  for (let z = 208; z <= 306; z += 11.5) {
    if (Math.abs(z - 256) < 8) continue;
    stripSpecs.push({
      x: 2.85 + (rand() - 0.5) * 0.45,
      y: 11.75 + (rand() - 0.5) * 0.35,
      z: z + (rand() - 0.5) * 2.4,
      ry: (rand() - 0.5) * 0.9,
      sx: 0.42 + rand() * 0.32,
      sy: 0.72 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      tint: 0x1a2030, // Dark frayed oiled cloth
    });
  }

  // 4b) Ragged canopy strips dangling around the torn rim of the hero Main Avenue moonbeam hole!
  const holeY = 11.4;
  const hx = mainMoonbeam.x + (holeY - 0.7) * sxDir;
  const hz = mainMoonbeam.z + (holeY - 0.7) * szDir;
  const holeR = mainMoonbeam.radius + 1.95;
  for (let k = 0; k < 10; k++) {
    const ang = (k / 10) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    stripSpecs.push({
      x: hx + Math.cos(ang) * holeR,
      y: holeY - 0.08,
      z: hz + Math.sin(ang) * holeR,
      ry: ang + Math.PI * 0.5,
      sx: 0.72 + rand() * 0.52,
      sy: 0.95 + rand() * 0.95,
      phase: rand() * Math.PI * 2,
      tint: 0x22293d,
    });
  }

  // 4c) Faded crimson-ochre warning cloth strips tied onto the ground-level hazard stakes!
  for (let i = 0; i < stakeSpecs.length; i++) {
    if (i % 2 !== 0 && i > 7) continue;
    const s = stakeSpecs[i];
    stripSpecs.push({
      x: s.x,
      y: 0.92 * s.scale,
      z: s.z,
      ry: s.ry + 0.4,
      sx: 0.32 + rand() * 0.14,
      sy: 0.48 + rand() * 0.24,
      phase: rand() * Math.PI * 2,
      tint: i % 3 === 0 ? 0x8f3422 : 0x6b281c, // Weathered vermilion warning cloth
    });
  }

  const stripGeo = createTatteredStripGeometry();
  const stripPhases = new Float32Array(stripSpecs.length);
  for (let i = 0; i < stripSpecs.length; i++) stripPhases[i] = stripSpecs[i].phase;
  stripGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(stripPhases, 1));

  const clutterUniforms = { uTime: { value: 0 } };
  const stripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x160a06),
    emissiveIntensity: 0.35,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  stripMat.userData.skipPatina = true;
  stripMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clutterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hang = clamp(-transformed.y, 0.0, 1.0);
        float gust = sin(uTime * 2.4 + aPhase + transformed.y * 4.5) * 0.22
                   + sin(uTime * 5.3 + aPhase * 1.7 + transformed.y * 8.0) * 0.07;
        transformed.z += gust * hang * hang;
        transformed.x += cos(uTime * 1.8 + aPhase) * 0.06 * hang;`
      );
  };
  stripMat.customProgramCacheKey = () => 'city_v3_tattered_strip_v1';

  const stripIM = new THREE.InstancedMesh(stripGeo, stripMat, stripSpecs.length);
  stripIM.name = 'city_v3_tattered_strips';
  stripIM.castShadow = false;
  stripIM.receiveShadow = true;
  for (let i = 0; i < stripSpecs.length; i++) {
    const st = stripSpecs[i];
    dummy.position.set(st.x, st.y, st.z);
    dummy.rotation.set(0, st.ry, 0);
    dummy.scale.set(st.sx, st.sy, 1.0);
    dummy.updateMatrix();
    stripIM.setMatrixAt(i, dummy.matrix);
    color.setHex(st.tint);
    stripIM.setColorAt(i, color);
  }
  stripIM.instanceMatrix.needsUpdate = true;
  if (stripIM.instanceColor) stripIM.instanceColor.needsUpdate = true;
  stripIM.computeBoundingSphere();
  group.add(stripIM);

  // =========================================================================
  // 5) V4 Roadside Stone Lantern Shrines (土地龛) & Partially-Open Shop Shutters
  // =========================================================================
  const shrineSpecs = [
    { x:  9.18, z: 277.2, ry: -Math.PI * 0.5, s: 1.05 }, // Mid-foreground east arcade shrine
    { x: -9.18, z: 257.2, ry:  Math.PI * 0.5, s: 1.02 }, // Midground west shrine near moonbeam
    { x:  9.18, z: 226.4, ry: -Math.PI * 0.5, s: 1.04 }, // Deep avenue shrine before sky-bridge
  ];
  const shutterSpecs = [
    // Partially-open wooden shop shutters seated flush inside the recessed shopfront doorway plane
    // (|x| = 12.05, cleanly behind the arcade colonnade columns at |x| = 10.8!)
    { x:  12.05, z: 285.8, ry: -Math.PI * 0.5, s: 1.0 },
    { x: -12.05, z: 271.5, ry:  Math.PI * 0.5, s: 1.0 },
    { x:  12.05, z: 251.0, ry: -Math.PI * 0.5, s: 1.0 },
    { x: -12.05, z: 236.2, ry:  Math.PI * 0.5, s: 1.0 },
    { x:  12.05, z: 214.5, ry: -Math.PI * 0.5, s: 1.0 },
  ];

  // Merge all 3 stone shrines + 5 shutter timber frames cleanly into 2 lean static meshes (1 stone, 1 wood) -> 0 per-frame cost!
  const shrineGeoBase = createRoadsideShrineGeometry();
  const shrineParts = shrineSpecs.map((sh) => {
    const g = shrineGeoBase.clone();
    g.scale(sh.s, sh.s, sh.s);
    g.rotateY(sh.ry);
    g.translate(sh.x, 0.04, sh.z);
    return g;
  });
  shrineGeoBase.dispose();
  const shrineMesh = new THREE.Mesh(mergeNormalized(shrineParts), mats.stoneMat);
  shrineParts.forEach((g) => g.dispose());
  shrineMesh.name = 'city_v4_roadside_shrines';
  shrineMesh.castShadow = false;
  shrineMesh.receiveShadow = true;
  shrineMesh.userData.patina = 'city';
  group.add(shrineMesh);

  const shutterGeoBase = createOpenShutterFrameGeometry();
  const shutterParts = shutterSpecs.map((sh) => {
    const g = shutterGeoBase.clone();
    g.scale(sh.s, sh.s, sh.s);
    g.rotateY(sh.ry);
    g.translate(sh.x, 0.06, sh.z);
    return g;
  });
  shutterGeoBase.dispose();
  const shutterMesh = new THREE.Mesh(mergeNormalized(shutterParts), mats.weatheredWoodMat);
  shutterParts.forEach((g) => g.dispose());
  shutterMesh.name = 'city_v4_open_shutters';
  shutterMesh.castShadow = false;
  shutterMesh.receiveShadow = true;
  shutterMesh.userData.patina = 'wood';
  group.add(shutterMesh);

  // =========================================================================
  // 6) Warm Backlit Interior Shoji Panels + Shrine Votive Candles (`city_v4_shoji_glow`)
  // =========================================================================
  const glowParts = [];
  for (const sh of shutterSpecs) {
    const p = new THREE.PlaneGeometry(1.52, 2.24);
    p.rotateY(sh.ry);
    // Offset slightly recessed behind the open timber lattice frame (toward building interior)
    const nx = sh.x + (sh.x > 0 ? 0.06 : -0.06);
    p.translate(nx, 1.22, sh.z);
    glowParts.push(p);
  }
  for (const sh of shrineSpecs) {
    // Warm flickering votive oil-lamp niche glow inside each carved roadside stone shrine
    const p = new THREE.PlaneGeometry(0.46, 0.62);
    p.rotateY(sh.ry);
    const nx = sh.x + (sh.x > 0 ? -0.10 : 0.10);
    p.translate(nx, 0.92 * sh.s, sh.z);
    glowParts.push(p);
  }
  const shojiGlowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: clutterUniforms.uTime },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWPos;
      void main() {
        float phase = fract(sin(dot(floor(vWPos.xz * 0.25), vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
        float fl = 0.88 + 0.12 * sin(uTime * 4.4 + phase) * cos(uTime * 7.1 + phase * 1.3);
        // Warm interior candlelit oiled-paper shoji gradient (soft cream center, deeper shadow at top/edges — zero blowout!)
        vec2 q = (vUv - vec2(0.5, 0.42)) * vec2(1.1, 1.3);
        float core = 1.0 - smoothstep(0.08, 0.72, length(q));
        float gridX = 1.0 - smoothstep(0.03, 0.11, abs(sin(vUv.x * 12.566)));
        float gridY = 1.0 - smoothstep(0.03, 0.11, abs(sin(vUv.y * 15.708)));
        vec3 paper = mix(vec3(0.24, 0.09, 0.025), vec3(0.86, 0.46, 0.16), core);
        paper *= 1.0 - 0.42 * max(gridX, gridY);
        gl_FragColor = vec4(paper * fl * 0.85, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });
  const shojiGlowMesh = new THREE.Mesh(mergeNormalized(glowParts), shojiGlowMat);
  glowParts.forEach((g) => g.dispose());
  shojiGlowMesh.name = 'city_v4_shoji_glow';
  shojiGlowMesh.userData.skipPatina = true;
  group.add(shojiGlowMesh);

  return { group, clutterUniforms };
}
