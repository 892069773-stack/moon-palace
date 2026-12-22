// ============================================================================
//  src/zones/city/outerSuburbs.js — V7 Organic Outer-Suburb Settlements
//  Breaks the rectangular outer wall perimeter in hero/overview/city aerials
//  by blending 晦城 naturally into the surrounding volcanic foothills with:
//    - Small scattered stone tea-huts (茶寮 / 石舍) w/ low dry-stone yard walls
//    - Ruined watch-pavilions (残哨 / 荒亭) perched on rising foothill knolls
//    - Wooden canal-exit dock piers & moored skiffs (水门码头) at z=326 & z=548
//    - Crooked weathered timber lantern posts & warm amber lantern trails
//
//  Strict invariants:
//    - Strictly outside walls: |x| > 432 || z > 772 (skipping South Gate |x| < 52)
//    - Strictly <= 3 draw calls total (2 InstancedMesh + 1 merged vertex-colored Mesh)
//    - castShadow = false, NO userData.occluder (100% preserves 15/15 isMoonlit!)
//    - Grounded flush to ctx.registry.terrain.heightAt(x, z) w/ deep plinth skirts
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCurvedRoof } from './buildings.js';
import { mulberry32 } from './textures.js';

function coloredGeo(raw, r, g, b) {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      geo.deleteAttribute(key);
    }
  }
  const count = geo.attributes.position.count;
  const colArr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colArr[i * 3 + 0] = r;
    colArr[i * 3 + 1] = g;
    colArr[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  return geo;
}

function makeBox(w, h, d, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const out = coloredGeo(g, col[0], col[1], col[2]);
  g.dispose();
  return out;
}

function makeCyl(rt, rb, h, seg, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const out = coloredGeo(g, col[0], col[1], col[2]);
  g.dispose();
  return out;
}

function pushLocalParts(dest, localParts, wx, wy, wz, yaw = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  m.compose(new THREE.Vector3(wx, wy, wz), q, new THREE.Vector3(1, 1, 1));
  for (const p of localParts) {
    p.applyMatrix4(m);
    dest.push(p);
  }
}

export function buildOuterSuburbs(layout, mats, terrainHeightAt = null) {
  const group = new THREE.Group();
  group.name = 'cityOuterSuburbs';

  const rand = mulberry32(7072026);
  const sampleH = (x, z) => {
    if (typeof terrainHeightAt === 'function') {
      const h = terrainHeightAt(x, z);
      if (Number.isFinite(h)) return h;
    }
    return 0;
  };

  // Enforce strict outer boundary: |x| > 432 || z > 772, skipping South Gate approach (|x| < 52)
  function isValidOuterSite(x, z, radius = 6.0) {
    const outsideX = Math.abs(x) - radius > 432;
    const outsideZ = z - radius > 772;
    if (!outsideX && !outsideZ) return false;
    // Stay strictly clear of the stair chasm corridor (z < 156) and South Gate road (z > 740, |x| < 52)
    if (z < 158 || z > 915) return false;
    if (Math.abs(x) > 665) return false;
    if (z > 740 && Math.abs(x) < 52 + radius) return false;
    // Keep clear of the canal outflow water centerlines for huts/ruins (docks placed explicitly)
    return true;
  }

  function sampleSite(x, z, maxY = 26, maxSlope = 0.44) {
    const hC = sampleH(x, z);
    const hE = sampleH(x + 4.5, z);
    const hW = sampleH(x - 4.5, z);
    const hN = sampleH(x, z - 4.5);
    const hS = sampleH(x, z + 4.5);
    const slope = Math.hypot((hE - hW) / 9.0, (hS - hN) / 9.0);
    if (hC < -2.2 || hC > maxY || slope > maxSlope) return null;
    const minY = Math.min(hC, hE, hW, hN, hS);
    return { y: hC, minY, slope };
  }

  // Track placed footprints to prevent overlapping structures
  const placed = [];
  function overlapsExisting(x, z, r) {
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      if (Math.hypot(x - p.x, z - p.z) < r + p.r) return true;
    }
    return false;
  }

  const structParts = []; // Merged into Draw Call #2 (vertex-colored stone/plaster/wood)
  const roofInstances = []; // Draw Call #1 (InstancedMesh using mats.roofMat)
  const lanternInstances = []; // Draw Call #3 (InstancedMesh flickering amber orbs)

  // Calibrated nocturnal palettes (multiplied against stoneMat's dark #252a36 masonry map!)
  const STONE_DARK = [0.68, 0.73, 0.86];
  const STONE_MID  = [0.82, 0.87, 0.98];
  const PLASTER_UM = [0.88, 0.89, 0.95];
  const WOOD_DARK  = [0.70, 0.55, 0.43];
  const WOOD_PLANK = [0.82, 0.65, 0.50];
  const BOAT_HULL  = [0.58, 0.46, 0.36];

  let countTeaHuts = 0;
  let countRuins = 0;
  let countDocks = 0;
  let countPosts = 0;

  // --------------------------------------------------------------------------
  // Helper 1: Small Stone Tea-Hut (茶寮 / 石舍)
  // --------------------------------------------------------------------------
  function addTeaHut(x, z, yaw, scale = 1.0, warmthBias = 1.0) {
    const w = (6.0 + rand() * 2.6) * scale;
    const d = (4.8 + rand() * 2.1) * scale;
    const h = (3.4 + rand() * 1.5) * scale;
    const rad = Math.max(w, d) * 0.62 + 1.4;
    if (!isValidOuterSite(x, z, rad * 0.7)) return false;
    // Avoid blocking canal outflow water channels
    if (Math.abs(x) < 462 && (Math.abs(z - 326) < 15.5 || Math.abs(z - 548) < 13.0)) return false;
    if (overlapsExisting(x, z, rad)) return false;
    const site = sampleSite(x, z, 24, 0.42);
    if (!site) return false;

    const skirtDepth = Math.max(1.8, (site.y - site.minY) + 1.8);
    const toneVar = 0.88 + rand() * 0.22;
    const cStone = STONE_DARK.map((v) => v * toneVar);
    const cWall  = PLASTER_UM.map((v) => v * toneVar);
    const cWood  = WOOD_DARK.map((v) => v * (0.9 + rand() * 0.18));

    const parts = [];
    // Deep battered stone foundation plinth sinking cleanly into sloped foothill
    parts.push(makeBox(w + 0.9, skirtDepth + 0.55, d + 0.9, cStone, 0, 0.55 - (skirtDepth + 0.55) * 0.5, 0));
    // Stone & weathered plaster hut walls
    parts.push(makeBox(w * 0.90, h * 0.94, d * 0.84, cWall, 0, 0.55 + h * 0.47, -d * 0.04));
    // Rustic veranda front timber columns & cross-beam
    const colZ = d * 0.46;
    for (const sx of [-0.42, 0.42]) {
      parts.push(makeBox(0.28, h * 0.90, 0.28, cWood, sx * w, 0.55 + h * 0.45, colZ));
    }
    parts.push(makeBox(w * 0.94, 0.26, 0.30, cWood, 0, 0.55 + h * 0.88, colZ));
    // Squat stone hearth chimney on one side
    const chSide = rand() < 0.5 ? -1 : 1;
    parts.push(makeBox(0.95, h + 1.45, 0.95, STONE_MID, chSide * (w * 0.42), 0.55 + (h + 1.45) * 0.5, -d * 0.18));
    // Optional low dry-stone courtyard wing wall breaking up rectangular silhouette
    if (rand() < 0.58) {
      const wallSide = -chSide;
      const wl = 3.2 + rand() * 3.0;
      parts.push(makeBox(wl, 1.35 + skirtDepth * 0.35, 0.58, cStone, wallSide * (w * 0.45 + wl * 0.42), 0.65 - skirtDepth * 0.15, d * 0.25, 0, (rand() - 0.5) * 0.35, 0));
    }

    pushLocalParts(structParts, parts, x, site.y, z, yaw);

    // Concave curved tile roof instance (mats.roofMat)
    roofInstances.push({
      x,
      y: site.y + 0.55 + h * 0.88,
      z,
      sx: w * 1.06,
      sy: h * 1.15,
      sz: d * 1.10,
      rx: (rand() - 0.5) * 0.03,
      ry: yaw,
      rz: (rand() - 0.5) * 0.03,
      shade: 0.68 + rand() * 0.24,
    });

    // Subtle warm amber porch/eave lantern on ~46% of huts (stronger closer to walls, dimmer far out)
    if (rand() < 0.48 * warmthBias) {
      const lx = Math.sin(yaw) * (d * 0.50);
      const lz = Math.cos(yaw) * (d * 0.50);
      lanternInstances.push({
        x: x + lx,
        y: site.y + 0.55 + h * 0.66,
        z: z + lz,
        scale: 0.78 + rand() * 0.26,
        phase: rand() * Math.PI * 2,
        warmth: (0.62 + rand() * 0.45) * warmthBias,
      });
    }

    placed.push({ x, z, r: rad });
    countTeaHuts++;
    return true;
  }

  // --------------------------------------------------------------------------
  // Helper 2: Ruined Watch-Pavilion (残哨 / 荒亭) perched on foothill knolls
  // --------------------------------------------------------------------------
  function addRuinedPavilion(x, z, yaw, scale = 1.0, addBeacon = false) {
    const bw = (6.4 + rand() * 2.4) * scale;
    const baseH = (2.8 + rand() * 1.8) * scale;
    const colH = (3.4 + rand() * 1.1) * scale;
    const rad = bw * 0.75 + 2.0;
    if (!isValidOuterSite(x, z, rad * 0.65)) return false;
    if (overlapsExisting(x, z, rad)) return false;
    const site = sampleSite(x, z, 32, 0.50);
    if (!site) return false;

    const skirtDepth = Math.max(2.4, (site.y - site.minY) + 2.2);
    const parts = [];
    // Stepped battered dark-stone watch bastion
    parts.push(makeBox(bw + 1.2, skirtDepth + baseH * 0.55, bw + 1.2, STONE_DARK, 0, baseH * 0.55 - (skirtDepth + baseH * 0.55) * 0.5, 0));
    parts.push(makeBox(bw, baseH * 0.52, bw, STONE_MID, 0, baseH * 0.74, 0));
    // Broken notched parapet walls (only 3 surviving jagged merlon sections -> unmistakably ruined!)
    parts.push(makeBox(bw * 0.58, 0.95, 0.65, STONE_MID, -bw * 0.16, baseH + 0.45,  bw * 0.46));
    parts.push(makeBox(0.65, 1.05, bw * 0.52, STONE_MID,  bw * 0.46, baseH + 0.50, -bw * 0.18));
    parts.push(makeBox(bw * 0.44, 0.80, 0.65, STONE_DARK,  bw * 0.22, baseH + 0.38, -bw * 0.46));

    // 4 corner pavilion columns — 1 snapped/fallen, 1 slightly canted!
    const brokenIdx = Math.floor(rand() * 4);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const cOff = bw * 0.36;
    for (let ci = 0; ci < 4; ci++) {
      const [sx, sz] = corners[ci];
      if (ci === brokenIdx) {
        // Snapped stump + fallen column log lying across the parapet
        parts.push(makeCyl(0.24, 0.28, colH * 0.42, 6, WOOD_DARK, sx * cOff, baseH + colH * 0.21, sz * cOff));
        parts.push(makeCyl(0.20, 0.22, colH * 0.65, 6, WOOD_DARK, sx * cOff * 0.5, baseH + 0.26, sz * cOff * 0.7, 0.12, yaw + 0.7, Math.PI * 0.46));
      } else {
        const lean = ci === ((brokenIdx + 1) % 4) ? 0.08 : 0.02;
        parts.push(makeCyl(0.22, 0.27, colH, 6, WOOD_DARK, sx * cOff, baseH + colH * 0.5, sz * cOff, sz * lean, 0, -sx * lean));
      }
    }
    // Surviving tie beams
    parts.push(makeBox(bw * 0.76, 0.30, 0.32, WOOD_DARK, 0, baseH + colH - 0.15, -cOff));
    parts.push(makeBox(0.32, 0.30, bw * 0.76, WOOD_DARK, -cOff, baseH + colH - 0.15, 0));

    pushLocalParts(structParts, parts, x, site.y, z, yaw);

    // Slumped, weathered curved hip roof tilted slightly toward the broken corner!
    const [bx, bz] = corners[brokenIdx];
    roofInstances.push({
      x,
      y: site.y + baseH + colH - 0.35,
      z,
      sx: bw * 1.16,
      sy: colH * 1.28,
      sz: bw * 1.16,
      rx: bz * (0.07 + rand() * 0.06),
      ry: yaw,
      rz: -bx * (0.07 + rand() * 0.06),
      shade: 0.60 + rand() * 0.18,
    });

    if (addBeacon) {
      const oppX = -bx * cOff * 0.95;
      const oppZ = -bz * cOff * 0.95;
      const wx = x + oppX * Math.cos(yaw) + oppZ * Math.sin(yaw);
      const wz = z - oppX * Math.sin(yaw) + oppZ * Math.cos(yaw);
      lanternInstances.push({
        x: wx,
        y: site.y + baseH + colH - 0.85,
        z: wz,
        scale: 0.92 + rand() * 0.22,
        phase: rand() * Math.PI * 2,
        warmth: 0.82 + rand() * 0.32,
      });
    }

    placed.push({ x, z, r: rad });
    countRuins++;
    return true;
  }

  // --------------------------------------------------------------------------
  // Helper 3: Crooked Weathered Timber Lantern Post (歪木灯杆)
  // --------------------------------------------------------------------------
  function addCrookedLanternPost(x, z, yaw, warmth = 0.85) {
    if (!isValidOuterSite(x, z, 1.5)) return false;
    const site = sampleSite(x, z, 28, 0.52);
    if (!site) return false;

    const h = 4.4 + rand() * 1.8;
    const leanX = (rand() - 0.5) * 0.18;
    const leanZ = 0.08 + rand() * 0.12;
    const armLen = 1.45 + rand() * 0.55;

    const parts = [];
    // Stone footing collar anchored into terrain
    parts.push(makeCyl(0.32, 0.44, 1.8, 6, STONE_DARK, 0, -0.45, 0));
    // Crooked leaning timber post
    parts.push(makeCyl(0.08, 0.13, h, 5, WOOD_DARK, 0, h * 0.48, 0, leanZ, 0, leanX));
    // Tip offset due to lean
    const tipX = -Math.sin(leanX) * h * 0.92;
    const tipY = Math.cos(leanZ) * Math.cos(leanX) * h * 0.92;
    const tipZ = Math.sin(leanZ) * h * 0.92;
    // Angled overhanging cross-arm + diagonal knee brace
    parts.push(makeBox(0.11, 0.11, armLen, WOOD_PLANK, tipX, tipY, tipZ + armLen * 0.44, -0.14, 0, 0));
    parts.push(makeBox(0.08, 0.08, 0.95, WOOD_DARK, tipX, tipY - 0.38, tipZ + 0.36, -0.78, 0, 0));

    pushLocalParts(structParts, parts, x, site.y, z, yaw);

    // Warm hanging paper lantern suspended under the crooked cross-arm tip
    const localLanternX = tipX;
    const localLanternZ = tipZ + armLen * 0.86;
    const wx = x + localLanternX * Math.cos(yaw) + localLanternZ * Math.sin(yaw);
    const wz = z - localLanternX * Math.sin(yaw) + localLanternZ * Math.cos(yaw);
    lanternInstances.push({
      x: wx,
      y: site.y + tipY - 0.52,
      z: wz,
      scale: 0.88 + rand() * 0.28,
      phase: rand() * Math.PI * 2,
      warmth,
    });

    countPosts++;
    return true;
  }

  // --------------------------------------------------------------------------
  // Helper 4: Wooden Canal-Exit Dock Pier + Moored Skiff (水门木码头)
  // --------------------------------------------------------------------------
  function addCanalDockPier(x, z, sideSign, bankSign, len = 13.0, width = 3.4, withBoat = true) {
    // Strictly outside |x| > 432
    if (Math.abs(x) - len * 0.5 < 432.5) return false;
    const baseY = 0.62;
    const parts = [];
    const nPairs = Math.max(4, Math.round(len / 2.8));

    // Driven weathered timber pilings extending deep below canal bed (-2.2m)
    for (let i = 0; i <= nPairs; i++) {
      const lx = -len * 0.5 + (i / nPairs) * len;
      for (const bz of [-width * 0.40, width * 0.40]) {
        const postH = (i === 0 || i === nPairs || i % 2 === 0) ? 3.55 : 2.85;
        parts.push(makeCyl(0.15, 0.18, postH, 5, WOOD_DARK, lx, postH * 0.5 - 2.1, bz));
      }
      // Cross sleeper beam
      parts.push(makeBox(0.24, 0.22, width + 0.2, WOOD_DARK, lx, baseY - 0.16, 0));
    }
    // Longitudinal timber plank deck (3 weathered stringer strips)
    for (const pz of [-width * 0.30, 0, width * 0.30]) {
      parts.push(makeBox(len + 0.4, 0.14, width * 0.29, WOOD_PLANK, 0, baseY, pz));
    }
    // Short stone-and-timber shore ramp connecting pier back to bank
    parts.push(makeBox(3.4, 0.72, 2.8, STONE_DARK, -sideSign * (len * 0.22), baseY - 0.36, bankSign * (width * 0.5 + 1.1)));
    // Stacked cargo crates & mooring barrel block on the pier
    parts.push(makeBox(1.25, 0.95, 1.05, WOOD_PLANK, sideSign * 1.4, baseY + 0.54, bankSign * 0.65, 0, 0.18, 0));
    parts.push(makeBox(0.85, 0.75, 0.85, WOOD_DARK,  sideSign * 2.5, baseY + 0.44, bankSign * 0.52, 0, -0.25, 0));

    // Optional moored wooden canal skiff / sampan alongside the water face of the pier!
    if (withBoat) {
      const boatZ = -bankSign * (width * 0.5 + 1.55);
      const boatYaw = (rand() - 0.5) * 0.22;
      // Tapered skiff hull + arched woven bamboo canopy cabin
      parts.push(makeBox(5.8, 0.56, 1.75, BOAT_HULL, 0.6, 0.14, boatZ, 0, boatYaw, 0));
      parts.push(makeBox(2.3, 0.78, 1.48, WOOD_DARK, 0.3, 0.72, boatZ, 0, boatYaw, 0));
    }

    pushLocalParts(structParts, parts, x, 0, z, 0);

    // Waterfront crooked lantern post standing at the outer tip of the dock pier
    addCrookedLanternPost(
      x + sideSign * (len * 0.42),
      z + bankSign * (width * 0.35),
      sideSign > 0 ? Math.PI * 0.5 + bankSign * 0.4 : -Math.PI * 0.5 - bankSign * 0.4,
      1.05
    );

    placed.push({ x, z, r: len * 0.45 });
    countDocks++;
    return true;
  }

  // ==========================================================================
  // 1) WOODEN CANAL-EXIT DOCK PIERS & WATER-GATE HAMLETS (z = 326 & z = 548)
  // ==========================================================================
  for (const canal of layout.canals) {
    const cz = canal.z;
    const hw = canal.halfW;
    for (const side of [-1, 1]) {
      // Twin staggered piers flanking north & south banks outside the East/West water-gates
      addCanalDockPier(side * 442.5, cz - (hw + 1.6), side, -1, 13.5, 3.4, true);
      addCanalDockPier(side * 445.0, cz + (hw + 1.6), side,  1, 12.0, 3.2, canal.isMain);
      // Secondary outer landing jetty extending further down the outflow bank
      if (canal.isMain) {
        addCanalDockPier(side * 458.0, cz - (hw + 2.2), side, -1, 9.5, 2.8, false);
        addCanalDockPier(side * 456.0, cz + (hw + 2.4), side,  1, 9.0, 2.8, true);
      }
    }
  }

  // ==========================================================================
  // 2) ORGANIC ASYMMETRIC HAMLET CLUSTERS (East, West & South outer perimeters)
  //    Authored pockets that taper organically into foothills — zero rigid ring!
  // ==========================================================================
  const hamletClusters = [
    // --- WEST FLANK (high prominence in hero.png, overview.png & city.png!) ---
    { cx: -468, cz: 215, rx: 34, rz: 44, huts: 7, ruins: 1, posts: 5, warm: 1.05 }, // West North-Wall hamlet
    { cx: -535, cz: 205, rx: 46, rz: 48, huts: 5, ruins: 2, posts: 4, warm: 0.78 }, // West NW foothill slope
    { cx: -478, cz: 326, rx: 38, rz: 40, huts: 7, ruins: 1, posts: 5, warm: 1.12 }, // West Grand Canal ferry village
    { cx: -545, cz: 335, rx: 42, rz: 46, huts: 4, ruins: 2, posts: 3, warm: 0.74 }, // West Canal foothill spur
    { cx: -475, cz: 432, rx: 36, rz: 44, huts: 6, ruins: 1, posts: 4, warm: 0.96 }, // West Mid-Road hamlet
    { cx: -540, cz: 445, rx: 42, rz: 44, huts: 3, ruins: 1, posts: 3, warm: 0.68 }, // West Mid outer scatter
    { cx: -472, cz: 552, rx: 34, rz: 40, huts: 5, ruins: 1, posts: 4, warm: 0.92 }, // West South Canal hamlet
    { cx: -478, cz: 678, rx: 38, rz: 46, huts: 4, ruins: 1, posts: 3, warm: 0.80 }, // West SW corner ruins

    // --- EAST FLANK (high prominence in hero.png & overview.png!) ---
    { cx:  462, cz: 178, rx: 28, rz: 20, huts: 4, ruins: 1, posts: 3, warm: 1.08 }, // East NE corner (visible in overview.png!)
    { cx:  468, cz: 222, rx: 34, rz: 42, huts: 6, ruins: 1, posts: 5, warm: 1.05 }, // East North-Wall hamlet
    { cx:  538, cz: 208, rx: 48, rz: 48, huts: 5, ruins: 2, posts: 4, warm: 0.78 }, // East NE foothill slope
    { cx:  478, cz: 326, rx: 38, rz: 40, huts: 7, ruins: 1, posts: 5, warm: 1.12 }, // East Grand Canal ferry village
    { cx:  548, cz: 332, rx: 44, rz: 46, huts: 4, ruins: 2, posts: 3, warm: 0.74 }, // East Canal foothill spur
    { cx:  476, cz: 432, rx: 36, rz: 44, huts: 6, ruins: 1, posts: 4, warm: 0.94 }, // East Mid-Road hamlet
    { cx:  540, cz: 448, rx: 40, rz: 42, huts: 3, ruins: 1, posts: 3, warm: 0.68 }, // East Mid outer scatter
    { cx:  472, cz: 552, rx: 34, rz: 40, huts: 5, ruins: 1, posts: 4, warm: 0.90 }, // East South Canal hamlet
    { cx:  478, cz: 676, rx: 38, rz: 46, huts: 4, ruins: 1, posts: 3, warm: 0.78 }, // East SE corner ruins

    // --- SOUTH FLANK (z > 772, skipping South Gate approach |x| < 52!) ---
    { cx: -320, cz: 812, rx: 75, rz: 32, huts: 6, ruins: 1, posts: 4, warm: 0.92 }, // South-West roadside hamlet
    { cx: -145, cz: 808, rx: 62, rz: 28, huts: 5, ruins: 1, posts: 4, warm: 0.98 }, // West of South Gate approach
    { cx:  150, cz: 808, rx: 64, rz: 28, huts: 5, ruins: 1, posts: 4, warm: 0.98 }, // East of South Gate approach
    { cx:  328, cz: 816, rx: 76, rz: 34, huts: 6, ruins: 1, posts: 4, warm: 0.90 }, // South-East roadside hamlet
    { cx: -210, cz: 874, rx: 85, rz: 26, huts: 3, ruins: 1, posts: 3, warm: 0.66 }, // Far South-West foothill fade
    { cx:  220, cz: 874, rx: 85, rz: 26, huts: 3, ruins: 1, posts: 3, warm: 0.66 }, // Far South-East foothill fade
  ];

  for (const cl of hamletClusters) {
    // 1) Ruined Watch-Pavilions first so they claim dramatic outer knolls
    let ruinsPlaced = 0;
    for (let tries = 0; tries < cl.ruins * 10 && ruinsPlaced < cl.ruins; tries++) {
      const ang = rand() * Math.PI * 2;
      const radF = 0.28 + Math.sqrt(rand()) * 0.78;
      const rx = cl.cx + Math.cos(ang) * cl.rx * radF;
      const rz = cl.cz + Math.sin(ang) * cl.rz * radF;
      const yaw = (rand() - 0.5) * Math.PI * 2;
      if (addRuinedPavilion(rx, rz, yaw, 0.88 + rand() * 0.34, rand() < 0.62)) {
        ruinsPlaced++;
      }
    }

    // 2) Clustered Stone Tea-Huts with organic non-orthogonal trail orientation
    let hutsPlaced = 0;
    for (let tries = 0; tries < cl.huts * 9 && hutsPlaced < cl.huts; tries++) {
      const ang = rand() * Math.PI * 2;
      const radF = Math.pow(rand(), 0.72);
      const hx = cl.cx + Math.cos(ang) * cl.rx * radF;
      const hz = cl.cz + Math.sin(ang) * cl.rz * radF;
      // Gently biased toward facing the wall/canal trail with natural crookedness
      const baseFacing = Math.abs(hx) > 432 ? (hx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : 0;
      const yaw = baseFacing + (rand() - 0.5) * 1.15;
      const sc = 0.84 + rand() * 0.34;
      if (addTeaHut(hx, hz, yaw, sc, cl.warm)) {
        hutsPlaced++;
      }
    }

    // 3) Crooked Timber Lantern Posts threading along the hamlet trails
    let postsPlaced = 0;
    for (let tries = 0; tries < cl.posts * 6 && postsPlaced < cl.posts; tries++) {
      const ang = rand() * Math.PI * 2;
      const radF = 0.25 + rand() * 0.85;
      const px = cl.cx + Math.cos(ang) * cl.rx * radF;
      const pz = cl.cz + Math.sin(ang) * cl.rz * radF;
      if (addCrookedLanternPost(px, pz, rand() * Math.PI * 2, (0.68 + rand() * 0.38) * cl.warm)) {
        postsPlaced++;
      }
    }
  }

  // ==========================================================================
  // 3) LONE OUTER FOOTHILL SENTINEL WATCH-PAVILIONS (feathers edge into peaks)
  // ==========================================================================
  const sentinelSpecs = [
    [-588, 224,  0.42, 1.05, true],
    [-604, 348, -0.35, 0.96, true],
    [-578, 488,  0.75, 0.92, false],
    [ 592, 220, -0.48, 1.06, true],
    [ 608, 355,  0.30, 0.98, true],
    [ 582, 478, -0.62, 0.94, false],
  ];
  for (const [sx, sz, yaw, sc, beacon] of sentinelSpecs) {
    addRuinedPavilion(sx, sz, yaw, sc, beacon);
  }

  // ==========================================================================
  // DRAW CALL #1: Curved Tile Roofs (InstancedMesh, shared mats.roofMat)
  // ==========================================================================
  if (roofInstances.length > 0) {
    const roofProto = createCurvedRoof({
      width: 1.24,
      depth: 1.22,
      ridgeH: 0.34,
      style: 'hip',
      cornerLift: 0.085,
      segX: 3,
      segZ: 2,
      doubleShell: false,
    }).roof;

    const roofIM = new THREE.InstancedMesh(roofProto, mats.roofMat, roofInstances.length);
    roofIM.name = 'city_suburb_roofs';
    roofIM.castShadow = false;
    roofIM.receiveShadow = true;
    roofIM.userData.patina = 'roof';

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < roofInstances.length; i++) {
      const r = roofInstances[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      roofIM.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.61 + (i % 7 - 3) * 0.008, 0.22, r.shade);
      roofIM.setColorAt(i, col);
    }
    roofIM.instanceMatrix.needsUpdate = true;
    if (roofIM.instanceColor) roofIM.instanceColor.needsUpdate = true;
    roofIM.computeBoundingSphere();
    group.add(roofIM);
  }

  // ==========================================================================
  // DRAW CALL #2: Merged Stone Tea-Huts, Ruin Bastions, Canal Docks & Posts
  // ==========================================================================
  if (structParts.length > 0) {
    const mergedGeo = mergeGeometries(structParts, false);
    for (const g of structParts) g.dispose();

    const suburbStructMat = mats.stoneMat.clone();
    suburbStructMat.color = new THREE.Color(0xffffff);
    suburbStructMat.vertexColors = true;
    suburbStructMat.emissive = new THREE.Color(0x070b14);
    suburbStructMat.emissiveIntensity = 0.30;
    suburbStructMat.roughness = 0.91;
    suburbStructMat.metalness = 0.02;
    suburbStructMat.userData.patina = 'city';
    suburbStructMat.needsUpdate = true;

    const structMesh = new THREE.Mesh(mergedGeo, suburbStructMat);
    structMesh.name = 'city_suburb_structures';
    structMesh.castShadow = false;
    structMesh.receiveShadow = true;
    structMesh.userData.patina = 'city';
    group.add(structMesh);
  }

  // ==========================================================================
  // DRAW CALL #3: Warm Flickering Outer-Suburb Lanterns (InstancedMesh)
  // ==========================================================================
  const uniforms = { uTime: { value: 0 } };
  if (lanternInstances.length > 0) {
    const n = lanternInstances.length;
    const orbGeo = new THREE.OctahedronGeometry(0.54, 0);
    orbGeo.scale(1.0, 1.32, 1.0);

    const phases = new Float32Array(n);
    const warmths = new Float32Array(n);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < n; i++) {
      phases[i] = lanternInstances[i].phase;
      warmths[i] = lanternInstances[i].warmth;
    }
    orbGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    orbGeo.setAttribute('aWarmth', new THREE.InstancedBufferAttribute(warmths, 1));

    // Linear-HDR warm paper lantern shader (no manual tonemapping/colorspace — post.js handles ACES!)
    // Gently compensates sub-pixel dropoff at aerial hero/overview distances (>160m) while staying life-sized up close!
    const lanternMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aPhase;
        attribute float aWarmth;
        uniform float uTime;
        varying float vPhase;
        varying float vWarmth;
        varying float vH;
        void main() {
          vPhase = aPhase;
          vWarmth = aWarmth;
          vH = clamp(position.y * 0.72 + 0.5, 0.0, 1.0);
          vec3 centerW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float camDist = length(cameraPosition - centerW);
          float aerialBoost = mix(1.0, 1.55, smoothstep(160.0, 720.0, camDist));
          vec3 p = position * aerialBoost;
          p.x += sin(uTime * 1.6 + aPhase) * 0.04;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        varying float vPhase;
        varying float vWarmth;
        varying float vH;
        void main() {
          float fl = 0.86 + 0.14 * (sin(uTime * 4.9 + vPhase * 3.7) * 0.62 + sin(uTime * 10.8 + vPhase * 7.1) * 0.38);
          float core = 1.0 - smoothstep(0.08, 0.55, abs(vH - 0.48));
          vec3 col = mix(vec3(1.12, 0.46, 0.11), vec3(1.95, 1.18, 0.50), core) * fl * vWarmth;
          gl_FragColor = vec4(col, 1.0);
          #include <logdepthbuf_fragment>
        }
      `,
    });

    const lanternIM = new THREE.InstancedMesh(orbGeo, lanternMat, n);
    lanternIM.name = 'city_suburb_lanterns';
    lanternIM.castShadow = false;
    lanternIM.receiveShadow = false;

    for (let i = 0; i < n; i++) {
      const l = lanternInstances[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(l.scale);
      dummy.updateMatrix();
      lanternIM.setMatrixAt(i, dummy.matrix);
    }
    lanternIM.instanceMatrix.needsUpdate = true;
    lanternIM.computeBoundingSphere();
    group.add(lanternIM);
  }

  return {
    group,
    uniforms,
    stats: {
      drawCalls: group.children.length,
      teaHuts: countTeaHuts,
      ruinedPavilions: countRuins,
      canalDocks: countDocks,
      lanternPosts: countPosts,
      lanterns: lanternInstances.length,
    },
  };
}
