// True Giant's-Causeway hexagonal columnar-joint basalt cliffs & causeway spine piers!
// Sharp flat-shaded hexagonal basalt prisms packed on an authentic honeycomb lattice with
// stepped fractured crowns (zero lumpy clay blobs, zero spikes).
// Strictly enforces BOTH:
//   - Stair spine flanks stay BELOW stairSlopeY(z) - 1.0 (monumental viaduct over twin chasms!)
//   - Exact westMoonlightCeiling(x, z) so ZERO cliff column EVER shadows ANY stair tread!

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTerrainHeight, stairSlopeY, westMoonlightCeiling } from './noise.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build a crisp packed honeycomb cluster of 11 stepped hexagonal basalt columns
// (unit horizontal footprint radius <= 0.98, unit max height = 1.0, sharp flat-shaded facets!)
function buildColumnarBasaltClusterGeo(THREE) {
  const parts = [];
  const colR = 0.27;
  const dx = colR * Math.sqrt(3) * 0.96;
  const dz = colR * 1.5 * 0.96;

  // Authentic hexagonal honeycomb lattice coordinates + stepped broken volcanic heights
  const lattice = [
    // [gx, gz, heightFrac, bevelTiltX, bevelTiltZ]
    [ 0.0,  0.0, 1.00,  0.04, -0.03],
    [ 1.0,  0.0, 0.86, -0.05,  0.02],
    [-1.0,  0.0, 0.91,  0.03,  0.05],
    [ 0.5,  1.0, 0.74,  0.02, -0.04],
    [-0.5,  1.0, 0.80, -0.04, -0.02],
    [ 0.5, -1.0, 0.88, -0.03,  0.04],
    [-0.5, -1.0, 0.77,  0.05,  0.03],
    [ 1.5,  1.0, 0.56,  0.03, -0.05],
    [-1.5,  1.0, 0.62, -0.04,  0.03],
    [ 1.5, -1.0, 0.68, -0.02, -0.04],
    [-1.5, -1.0, 0.52,  0.04,  0.02],
  ];

  for (const [gx, gz, h, bx, bz] of lattice) {
    const cx = gx * dx;
    const cz = gz * dz;
    // Slightly flared hexagonal basalt shaft with clean fractured top bevel
    const g = new THREE.CylinderGeometry(colR * 0.95, colR * 1.03, h, 6, 1, false);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      // Slight cleaved tilt on top hexagonal face
      if (y > 0) {
        y += x * bx + z * bz;
      }
      x += cx;
      z += cz;
      // Strict radial clamp <= 0.98
      const r = Math.hypot(x, z);
      if (r > 0.98) {
        const s = 0.98 / r;
        x *= s;
        z *= s;
      }
      pos.setXYZ(i, x, Math.min(1.0, y + h * 0.5), z);
    }
    const nonIdx = g.index ? g.toNonIndexed() : g;
    // Flat normals on non-indexed triangles give crisp razor-sharp basalt hexagonal facets!
    nonIdx.computeVertexNormals();
    parts.push(nonIdx);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// Sharp angular fractured basalt scree/slab boulder
function buildBasaltSlabGeo(THREE) {
  const g = new THREE.CylinderGeometry(0.68, 0.94, 0.85, 6, 1, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    pos.setXYZ(i, x, y + (y > 0 ? x * 0.22 - z * 0.14 : 0), z);
  }
  const out = g.index ? g.toNonIndexed() : g;
  out.computeVertexNormals();
  return out;
}

export function createBasaltCliffs(THREE, cliffMat, assets = null) {
  const group = new THREE.Group();
  group.name = 'basaltCliffs';
  const rng = mulberry32(417923);

  const dummy = new THREE.Object3D();
  const columnMatrices = [];
  const ledgeMatrices = [];
  const chasmBoulderMatrices = [];
  const rimBoulderMatrices = [];

  const placeIn = (arr, x, z, desiredTopY, baseY, rx, rz, ry) => {
    const maxR = Math.max(rx, rz);
    let topY = desiredTopY;
    // Strictly enforce west moonlight ceiling across the column's full footprint!
    if (x + maxR < -31.5 || x - maxR < -31.5) {
      const ceil1 = westMoonlightCeiling(x - maxR, z - maxR, 9.0);
      const ceil2 = westMoonlightCeiling(x + maxR, z + maxR, 9.0);
      const ceil3 = westMoonlightCeiling(x, z, 9.0);
      topY = Math.min(topY, ceil1, ceil2, ceil3);
    }
    // Strictly enforce coordinator #31 rule: inside x∈[-300,300], z∈[-300,140] <= stairSlopeY(z) + 3.5
    if (Math.abs(x) <= 305 && z >= -300 && z <= 140) {
      topY = Math.min(topY, stairSlopeY(z) + (Math.abs(x) < 42 ? -1.5 : 3.0));
    }
    const h = topY - baseY;
    if (h < 10) return;
    dummy.position.set(x, baseY, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(rx, h, rz);
    dummy.updateMatrix();
    arr.push(dummy.matrix.clone());
  };

  // 1) MONUMENTAL COLUMNAR BASALT VIADUCT PIERS supporting the stair rock spine above the twin chasms!
  //    Tucked right along |x| ∈ [36..52], ALWAYS strictly BELOW stairSlopeY(z) - 1.5 so the
  //    stair sits atop a sheer organ-pipe basalt ridge dropping into dark abyss on BOTH sides!
  for (const side of [-1, 1]) {
    for (let z = 102; z >= -290; z -= 16) {
      const sy = stairSlopeY(z);
      const rx = 8.5 + rng() * 5.0;
      const rz = 9.5 + rng() * 5.5;
      // Inner edge kisses the stair rock spine cleanly (|x| >= 34.5) while never invading treads [-32,32]
      const x = side * (34.8 + rx * 0.85 + rng() * 4.0);
      const topY = sy - 2.2 - rng() * 4.5;
      const baseY = -22;
      placeIn(columnMatrices, x, z + (rng() - 0.5) * 4, topY, baseY, rx, rz, rng() * Math.PI * 2);

      // Stepped lower organ-pipe basalt buttress shoulder dropping deeper into the chasm
      if (sy > 42 && rng() > 0.25) {
        const rx2 = 10 + rng() * 7;
        const x2 = side * (46 + rx2 * 0.7 + rng() * 14);
        const topY2 = sy * (0.45 + rng() * 0.35);
        placeIn(ledgeMatrices, x2, z + (rng() - 0.5) * 8, topY2, -24, rx2, rx2 * (0.85 + rng() * 0.3), rng() * Math.PI * 2);
      }
    }
  }

  // 2) SHEER TERRACED COLUMNAR BASALT PLATEAU PRECIPICE (z ≈ -298..-230, |x| ∈ [48, 420])
  //    Tucked snugly BELOW the sculpted plateau rim (<= 231.5 m!) so ZERO tooth-like battlements
  //    or sky-hole notches poke above the horizon in ?view=stairsBase (closes R5-P1-02!).
  for (const side of [-1, 1]) {
    for (let ax = 54; ax <= 420; ax += 20) {
      const x = side * (ax + (rng() - 0.5) * 6);
      let rimZ = -295;
      for (let zTest = -320; zTest <= -160; zTest += 8) {
        if (getTerrainHeight(x, zTest) < 228) {
          rimZ = zTest;
          break;
        }
      }

      // Behind eastern frozen waterfall (x ∈ [154..204]): keep basalt cliff tucked recessed BEHIND the cascade
      // Behind carved cliff niches (|x| ≈ 62, 96, 128): recess basalt columns 14m north so Yungang niches stand proud!
      const inWaterfall = side > 0 && ax > 152 && ax < 206;
      const nearNiche = Math.abs(ax - 62) < 16 || Math.abs(ax - 96) < 16 || Math.abs(ax - 128) < 16;
      const zOff = (inWaterfall || nearNiche) ? -16 : 0;

      // Upper sheer hexagonal precipice tier tucked cleanly below continuous plateau crest (<= 231.5m)
      const w1 = 22 + rng() * 10;
      const d1 = 18 + rng() * 8;
      placeIn(columnMatrices, x, rimZ - 2 + zOff, 231.5 - rng() * 10, -20, w1, d1, rng() * Math.PI * 2);

      // Lower stepped terraced basalt ledge buttress stepping forward into the chasm
      if (!inWaterfall && !nearNiche) {
        const w2 = 24 + rng() * 12;
        const top2 = 116 + rng() * 62;
        placeIn(ledgeMatrices, x + (rng() - 0.5) * 10, rimZ + 18 + rng() * 14, top2, -22, w2, w2 * 0.9, rng() * Math.PI * 2);
      }
    }
  }

  // 2b) V4.5 PLATEAU-LIP SILHOUETTE BREAKUP & CRAG APRON (#172):
  //     Anchors the Moon Plaza marble terrace into a rugged volcanic cliff-backed summit in
  //     overview.png & hero.png instead of reading as a straight flat slab!
  //     - Strictly EXCLUDES |x| < 44 (zero intrusion on Great Stair or stair lip!)
  //     - Strictly EXCLUDES eastern waterfall corridor (x ∈ [150, 208], z ∈ [-306, -120])
  //     - Strictly enforces westMoonlightCeiling(..., 9.0) -> 100.0% stair moonlight preserved!
  //     - Front-lip crags stay <= 239.0m so zero jagged teeth poke into stairsBase sky (R5-P1-02!).
  //     (Merged directly into existing V2 GLB InstancedMeshes -> +0 extra draw calls!)
  for (const side of [-1, 1]) {
    // (a) Irregular protruding upper basalt buttresses hugging right beneath the z=-300 plaza lip
    const lipXs = [50, 68, 86, 108, 128, 146, 218, 248, 282];
    for (let idx = 0; idx < lipXs.length; idx++) {
      const ax = lipXs[idx] + (rng() - 0.5) * 7;
      // Skip eastern waterfall directly (side>0, x∈[150..208])
      if (side > 0 && ax > 148 && ax < 210) continue;
      const x = side * ax;
      // Alternating jutting promontories & recessed coves break the ruler-straight z=-300 wall!
      const jut = (idx % 2 === 0 ? 1 : -1) * (10 + rng() * 14);
      const z = -290 + jut + (rng() - 0.5) * 6;
      const w = 16 + rng() * 11;
      const d = 14 + rng() * 10;
      const topY = 236.2 + rng() * 2.6; // hugs plaza underside cleanly (<= 238.8m)
      placeIn(ledgeMatrices, x, z, topY, 138 - rng() * 38, w, d, rng() * Math.PI * 2);

      // Stepped secondary lower crag shelf jutting further south to cast deep overhang separation
      const z2 = z + 18 + rng() * 14;
      const top2 = 178 + rng() * 34;
      placeIn(columnMatrices, x + side * (rng() - 0.3) * 8, z2, top2, 40, w * 0.85, d * 0.9, rng() * Math.PI * 2);

      // Grounded rocky promontory shelf tucked snugly into the cliff rim beneath z=-300
      // (castShadow=false -> 0% stair shadow; deeply seated so zero boulder floats in city.png!)
      if (ax >= 60) {
        const shelfS = 7.0 + rng() * 5.8;
        const shelfZ = -298.5 + Math.max(0, jut * 0.35) + rng() * 4.5;
        const shelfY = 234.8 - rng() * 2.8;
        dummy.position.set(x, shelfY - shelfS * 0.62, shelfZ);
        dummy.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
        dummy.scale.set(shelfS * 1.45, shelfS * 0.62, shelfS * 1.25);
        dummy.updateMatrix();
        rimBoulderMatrices.push(dummy.matrix.clone());
      }
    }

    // (b) Sculpted basalt crag apron hugging right outside the EAST & WEST flanks of Moon Plaza
    //     (inner face strictly >= 133.0m so ZERO rock ever clips the |x|<=130 white marble curb!)
    for (let z = -306; z >= -620; z -= 24) {
      const s = 8.5 + rng() * 7.5;
      const waveOff = (Math.sin(z * 0.032 + side * 1.1) * 0.5 + 0.5) * 14;
      const ax = 133.5 + s * 1.28 + waveOff + rng() * 10;
      const x = side * ax;
      // Gently rise from the plaza curb into rugged flanking volcanic crag shoulders
      const topH = 240.5 + rng() * 9.5 * Math.min(1, (ax - 138) / 34);
      // Enforce west moonlight ceiling on every west-side shoulder rock too!
      let finalTop = topH;
      if (x - s < -31.5) {
        finalTop = Math.min(finalTop, westMoonlightCeiling(x - s, z - s, 9.0), westMoonlightCeiling(x, z, 9.0));
      }
      if (finalTop < 236) continue;
      dummy.position.set(x, finalTop - s * 0.62, z + (rng() - 0.5) * 8);
      dummy.rotation.set((rng() - 0.5) * 0.28, rng() * Math.PI * 2, (rng() - 0.5) * 0.28);
      dummy.scale.set(s * 1.35, s * 0.78, s * 1.25);
      dummy.updateMatrix();
      rimBoulderMatrices.push(dummy.matrix.clone());
    }
  }

  // 3) OUTER CHASM CANYON WALLS (|x| ∈ [185, 360], z ∈ [-240, 90])
  //    Broad fused basalt bastions strictly below stair height & light line!
  for (const side of [-1, 1]) {
    for (let z = 75; z >= -225; z -= 36) {
      const sy = stairSlopeY(z);
      const ax = 205 + rng() * 125;
      const x = side * ax;
      const w = 28 + rng() * 16;
      const topY = Math.min(sy * 0.72 + 6, 198) * (0.65 + rng() * 0.32);
      placeIn(ledgeMatrices, x, z + (rng() - 0.5) * 12, topY, -24, w, w * 0.92, rng() * Math.PI * 2);
    }
  }

  // 4) Fractured volcanic basalt boulders in chasm floor, cliff bases & plateau rim flanks (no shadow casting per #25)
  for (let i = 0; i < 110; i++) {
    const side = rng() > 0.5 ? 1 : -1;
    const x = side * (46 + rng() * 260);
    const z = -270 + rng() * 365;
    // Keep boulders away from the waterfall base so nothing floats in front of the cascade
    if (side > 0 && x > 145 && x < 215 && z < -110) continue;
    const y = getTerrainHeight(x, z);
    const s = 2.6 + Math.pow(rng(), 1.55) * 8.2;
    dummy.position.set(x, y - s * 0.28, z);
    dummy.rotation.set((rng() - 0.5) * 0.55, rng() * Math.PI * 2, (rng() - 0.5) * 0.55);
    dummy.scale.set(s * (0.9 + rng() * 0.4), s * (0.65 + rng() * 0.65), s * (0.9 + rng() * 0.4));
    dummy.updateMatrix();
    chasmBoulderMatrices.push(dummy.matrix.clone());
  }

  // 4b) V5 CITY PERIMETER GEOLOGICAL INTEGRATION (#183):
  //     Organic clustered basalt talus spurs & deeply grounded rocky foothill abutments tucked
  //     strictly OUTSIDE the outer east, west & south city walls (|x| > 426 || z > 768) —
  //     replaces regular dotted rows with 7 natural fused bedrock clusters (+0 draws, castShadow=false!).
  const perimeterClusters = [
    // [centerX, centerZ, count, spreadX, spreadZ]
    [-446, 215, 5, 22, 38],
    [-454, 470, 5, 26, 46],
    [-448, 705, 5, 24, 40],
    [ 448, 240, 5, 24, 42],
    [ 454, 515, 5, 26, 48],
    [ 446, 730, 5, 22, 38],
    [-255, 792, 4, 42, 20],
    [ 265, 795, 4, 42, 20],
  ];
  for (const [cx, cz, cnt, spX, spZ] of perimeterClusters) {
    for (let j = 0; j < cnt; j++) {
      const s = (j === 0 ? 9.5 : 4.2 + rng() * 5.8);
      let x = cx + (rng() - 0.5) * spX;
      let z = cz + (rng() - 0.5) * spZ;
      // Enforce strict outer clearance outside city box (|x| > 425 || z > 768)
      if (Math.abs(x) < 426 + s * 1.1 && z < 768 + s * 1.1) {
        if (Math.abs(cx) > 400) x = Math.sign(cx) * (428 + s * 1.15 + rng() * 14);
        else z = 770 + s * 1.15 + rng() * 14;
      }
      const y = getTerrainHeight(x, z);
      // Deeply grounded retaining bedrock profile (flat wide dark talus, never floating spheres!)
      dummy.position.set(x, y - s * 0.54, z);
      dummy.rotation.set((rng() - 0.5) * 0.20, rng() * Math.PI * 2, (rng() - 0.5) * 0.20);
      dummy.scale.set(s * (1.55 + rng() * 0.65), s * (0.36 + rng() * 0.22), s * (1.35 + rng() * 0.55));
      dummy.updateMatrix();
      chasmBoulderMatrices.push(dummy.matrix.clone());
    }
  }

  // 5) Hero foreground boulders along the outer plateau rim flanks (visible close-up from plaza/palace/goddess!)
  const rimSpots = [
    [-148, -310], [-162, -335], [-152, -390], [-168, -455], [-158, -525], [-174, -595],
    [ 146, -312], [ 162, -345], [ 152, -405], [ 168, -475], [ 156, -545], [ 178, -605],
    [-286, -650], [-294, -735], [-288, -830], [-298, -930],
    [ 286, -660], [ 296, -745], [ 288, -840], [ 296, -940],
  ];
  for (const [rxp, rzp] of rimSpots) {
    const x = rxp + (rng() - 0.5) * 8;
    const z = rzp + (rng() - 0.5) * 10;
    const y = getTerrainHeight(x, z);
    const s = 3.2 + rng() * 4.8;
    dummy.position.set(x, y - s * 0.35, z);
    dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
    dummy.scale.set(s * 1.15, s * 0.72, s * 1.05);
    dummy.updateMatrix();
    rimBoulderMatrices.push(dummy.matrix.clone());
  }

  const chasmGroup = new THREE.Group();
  chasmGroup.name = 'chasmBasaltCliffs';
  const rimGroup = new THREE.Group();
  rimGroup.name = 'plateauRimBoulders';

  // V2 Blender baked-PBR GLB instancing via ctx.assets (with full procedural fallback if missing!)
  // All InstancedMeshes keep frustumCulled=true + tight bounding spheres (computed in ctx.assets.instanced).
  const v2Cols = assets?.instanced?.('env/basalt_column_cluster', columnMatrices, {
    name: 'columnarBasaltCliffs',
    castShadow: true,
    receiveShadow: true,
    frustumCulled: true,
    occluder: true,
    materialTag: 'stone',
    normalScale: 1.15,
    aoMapIntensity: 1.15,
    envMapIntensity: 0.55,
  });

  const v2Ledges = assets?.instanced?.('env/cliff_ledge', ledgeMatrices, {
    name: 'stratifiedCliffLedges',
    castShadow: true,
    receiveShadow: true,
    frustumCulled: true,
    occluder: true,
    materialTag: 'stone',
    normalScale: 1.15,
    aoMapIntensity: 1.15,
    envMapIntensity: 0.45,
  });

  const v2ChasmBoulders = assets?.instanced?.('env/basalt_boulder', chasmBoulderMatrices, {
    name: 'basaltChasmBoulders',
    castShadow: false,
    receiveShadow: true,
    frustumCulled: true,
    occluder: false,
    materialTag: 'stone',
    normalScale: 1.15,
    aoMapIntensity: 1.15,
    envMapIntensity: 0.45,
  });

  const v2RimBoulders = assets?.instanced?.('env/basalt_boulder', rimBoulderMatrices, {
    name: 'basaltRimBoulders',
    castShadow: false,
    receiveShadow: true,
    frustumCulled: true,
    occluder: false,
    materialTag: 'stone',
    normalScale: 1.15,
    aoMapIntensity: 1.15,
    envMapIntensity: 0.62,
  });

  if (v2Cols) {
    v2Cols.traverse((o) => { if (o.isMesh) o.userData.patina = 'cliff'; });
    chasmGroup.add(v2Cols);
  } else {
    const colClusterGeo = buildColumnarBasaltClusterGeo(THREE);
    const allCol = v2Ledges ? columnMatrices : columnMatrices.concat(ledgeMatrices);
    const colIM = new THREE.InstancedMesh(colClusterGeo, cliffMat, allCol.length);
    colIM.name = 'columnarBasaltCliffs';
    for (let i = 0; i < allCol.length; i++) colIM.setMatrixAt(i, allCol[i]);
    colIM.instanceMatrix.needsUpdate = true;
    colIM.computeBoundingBox();
    colIM.computeBoundingSphere();
    colIM.frustumCulled = true;
    colIM.castShadow = true;
    colIM.receiveShadow = true;
    colIM.userData.occluder = true;
    colIM.userData.materialTag = 'stone';
    chasmGroup.add(colIM);
  }

  if (v2Ledges) {
    v2Ledges.traverse((o) => { if (o.isMesh) o.userData.patina = 'cliff'; });
    chasmGroup.add(v2Ledges);
  } else if (v2Cols && ledgeMatrices.length > 0) {
    const colClusterGeo = buildColumnarBasaltClusterGeo(THREE);
    const lIM = new THREE.InstancedMesh(colClusterGeo, cliffMat, ledgeMatrices.length);
    lIM.name = 'stratifiedCliffLedgesFallback';
    for (let i = 0; i < ledgeMatrices.length; i++) lIM.setMatrixAt(i, ledgeMatrices[i]);
    lIM.instanceMatrix.needsUpdate = true;
    lIM.computeBoundingBox();
    lIM.computeBoundingSphere();
    lIM.frustumCulled = true;
    lIM.castShadow = true;
    lIM.receiveShadow = true;
    lIM.userData.occluder = true;
    lIM.userData.materialTag = 'stone';
    chasmGroup.add(lIM);
  }

  if (v2ChasmBoulders) {
    v2ChasmBoulders.traverse((o) => { if (o.isMesh) o.userData.patina = 'cliff'; });
    chasmGroup.add(v2ChasmBoulders);
  } else {
    const slabGeo = buildBasaltSlabGeo(THREE);
    const slabIM = new THREE.InstancedMesh(slabGeo, cliffMat, chasmBoulderMatrices.length);
    slabIM.name = 'basaltChasmSlabs';
    for (let i = 0; i < chasmBoulderMatrices.length; i++) slabIM.setMatrixAt(i, chasmBoulderMatrices[i]);
    slabIM.instanceMatrix.needsUpdate = true;
    slabIM.computeBoundingBox();
    slabIM.computeBoundingSphere();
    slabIM.frustumCulled = true;
    slabIM.castShadow = false;
    slabIM.receiveShadow = true;
    slabIM.userData.materialTag = 'stone';
    chasmGroup.add(slabIM);
  }

  if (v2RimBoulders) {
    v2RimBoulders.traverse((o) => { if (o.isMesh) o.userData.patina = 'cliff'; });
    rimGroup.add(v2RimBoulders);
  } else if (rimBoulderMatrices.length > 0) {
    const slabGeo = buildBasaltSlabGeo(THREE);
    const rimIM = new THREE.InstancedMesh(slabGeo, cliffMat, rimBoulderMatrices.length);
    rimIM.name = 'basaltRimSlabs';
    for (let i = 0; i < rimBoulderMatrices.length; i++) rimIM.setMatrixAt(i, rimBoulderMatrices[i]);
    rimIM.instanceMatrix.needsUpdate = true;
    rimIM.computeBoundingBox();
    rimIM.computeBoundingSphere();
    rimIM.frustumCulled = true;
    rimIM.castShadow = false;
    rimIM.receiveShadow = true;
    rimIM.userData.materialTag = 'stone';
    rimGroup.add(rimIM);
  }

  group.add(chasmGroup, rimGroup);
  return { group, chasmGroup, rimGroup };
}
