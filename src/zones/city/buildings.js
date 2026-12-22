// ============================================================================
//  src/zones/city/buildings.js — V2 Blender PBR Instanced City Kit + V1 Fallback
//  Supports baked V2 GLB assets (`shopfront`, `house_courtyard`, `house_twostorey`,
//  `house_alley`, `house_compound`, `pavilion_tower`, `gate_tower`) with per-instance
//  emissive window modulation (`aWinEmit`) & spatial quadrant culling, falling back
//  silently to procedural geometry for any GLB not yet present.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildInstancedCityAsset } from './assets.js';

/**
 * Safely normalizes & merges an array of BufferGeometries.
 */
export function mergeNormalized(geos) {
  const valid = [];
  for (const raw of geos) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip extra attributes so mergeGeometries never rejects mismatches
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    valid.push(g);
  }
  if (!valid.length) return null;
  const merged = mergeGeometries(valid, false);
  for (const g of valid) g.dispose();
  return merged;
}

function box(w, h, d, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function cyl(rt, rb, h, seg, x = 0, y = 0, z = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return g;
}

/**
 * Concave curved Chinese roof (gable or hipped) with upturned corners (翼角),
 * closed underside soffit, and roof ridge beam.
 * Origin: eave base sits at y = 0; rises to y = ridgeH.
 */
export function createCurvedRoof({
  width,
  depth,
  ridgeH,
  style = 'hip',     // 'gable' | 'hip'
  cornerLift = 0.28, // upturned eave corner height
  curvePower = 1.62, // concave swoop exponent
  segX = 6,
  segZ = 5,
  thick = 0.14,
  doubleShell = true,
}) {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const ridgeHalfX = style === 'hip' ? Math.max(0.05, hw - hd * 0.62) : hw;

  function evalRoofPoint(u, v) {
    // u in [-1, 1] along width, v in [-1, 1] along depth
    const ax = Math.abs(u);
    const az = Math.abs(v);
    let x = u * hw;
    let z = v * hd;
    let t; // 0 at ridge, 1 at eave perimeter
    if (style === 'hip') {
      const tx = Math.max(0, (Math.abs(x) - ridgeHalfX) / Math.max(0.01, hw - ridgeHalfX));
      t = Math.max(tx, az);
    } else {
      t = az;
    }
    // Concave catenary drop from ridge to eaves
    let y = ridgeH * Math.pow(Math.max(0, 1 - t), curvePower);

    // Upturned corners (飞檐翘角) + slight outward flare at the 4 corners
    const cx = Math.max(0, (ax - 0.52) / 0.48);
    const cz = Math.max(0, (az - 0.52) / 0.48);
    const corner = Math.pow(cx * cz, 1.25);
    y += corner * cornerLift;
    const flare = corner * (0.045 * Math.min(width, depth));
    x += Math.sign(u) * flare;
    z += Math.sign(v) * flare;
    return [x, y, z];
  }

  // Build top & bottom grids for solid double-sided silhouette without backface holes
  const nx = segX * 2;
  const nz = segZ * 2;
  const positions = [];
  const uvs = [];
  const indices = [];

  const gridTop = (ix, iz) => iz * (nx + 1) + ix;
  const vertCountTop = (nx + 1) * (nz + 1);
  const gridBot = (ix, iz) => vertCountTop + iz * (nx + 1) + ix;

  const passes = doubleShell ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
    const dy = pass === 0 ? 0 : -thick;
    for (let iz = 0; iz <= nz; iz++) {
      const v = (iz / nz) * 2 - 1;
      for (let ix = 0; ix <= nx; ix++) {
        const u = (ix / nx) * 2 - 1;
        const [x, y, z] = evalRoofPoint(u, v);
        positions.push(x, y + dy, z);
        uvs.push((u * 0.5 + 0.5) * (width / 4.2), (v * 0.5 + 0.5) * (depth / 4.2));
      }
    }
  }

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = gridTop(ix, iz);
      const b = gridTop(ix + 1, iz);
      const c = gridTop(ix, iz + 1);
      const d = gridTop(ix + 1, iz + 1);
      indices.push(a, c, b, b, c, d);

      if (doubleShell) {
        const a2 = gridBot(ix, iz);
        const b2 = gridBot(ix + 1, iz);
        const c2 = gridBot(ix, iz + 1);
        const d2 = gridBot(ix + 1, iz + 1);
        indices.push(a2, b2, c2, b2, d2, c2);
      }
    }
  }

  if (doubleShell) {
    // Stitch perimeter eave thickness edge
    for (let ix = 0; ix < nx; ix++) {
      indices.push(gridTop(ix, 0), gridTop(ix + 1, 0), gridBot(ix, 0));
      indices.push(gridTop(ix + 1, 0), gridBot(ix + 1, 0), gridBot(ix, 0));
      indices.push(gridTop(ix, nz), gridBot(ix, nz), gridTop(ix + 1, nz));
      indices.push(gridTop(ix + 1, nz), gridBot(ix, nz), gridBot(ix + 1, nz));
    }
    for (let iz = 0; iz < nz; iz++) {
      indices.push(gridTop(0, iz), gridBot(0, iz), gridTop(0, iz + 1));
      indices.push(gridTop(0, iz + 1), gridBot(0, iz), gridBot(0, iz + 1));
      indices.push(gridTop(nx, iz), gridTop(nx, iz + 1), gridBot(nx, iz));
      indices.push(gridTop(nx, iz + 1), gridBot(nx, iz + 1), gridBot(nx, iz));
    }
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roofGeo.setIndex(indices);
  roofGeo.computeVertexNormals();

  // Ridge beam (正脊) + subtle upturned ridge tips
  const parts = [roofGeo];
  const ridgeLen = ridgeHalfX * 2 + 0.16;
  const ridgeThick = Math.max(0.14, Math.min(0.45, ridgeH * 0.14));
  parts.push(box(ridgeLen, ridgeThick, ridgeThick * 0.8, 0, ridgeH + ridgeThick * 0.35, 0));
  for (const s of [-1, 1]) {
    parts.push(box(ridgeThick * 0.9, ridgeThick * 1.9, ridgeThick * 0.85, s * (ridgeLen * 0.5 - ridgeThick * 0.25), ridgeH + ridgeThick * 0.9, 0));
  }

  // Gable end triangular walls for gable roofs so they never look hollow
  if (style === 'gable') {
    const gableParts = [];
    for (const s of [-1, 1]) {
      const gx = s * (hw * 0.86);
      const tri = new THREE.BufferGeometry();
      const verts = s > 0
        ? [gx, -0.05, -hd * 0.82, gx, -0.05, hd * 0.82, gx, ridgeH * 0.92, 0]
        : [gx, -0.05, hd * 0.82, gx, -0.05, -hd * 0.82, gx, ridgeH * 0.92, 0];
      tri.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      tri.computeVertexNormals();
      gableParts.push(tri);
    }
    return {
      roof: mergeNormalized(parts),
      gable: mergeNormalized(gableParts),
    };
  }

  return {
    roof: mergeNormalized(parts),
    gable: null,
  };
}

/**
 * Concave curved octagonal roof tier for the 5-tier Bell Pagoda (镇晦塔).
 */
function createOctagonalCurvedRoof(innerR, outerR, height, cornerLift = 0.75) {
  const sides = 8;
  const rings = 5;
  const pos = [];
  const uv = [];
  const idx = [];

  for (let r = 0; r <= rings; r++) {
    const t = r / rings; // 0 = top inner, 1 = outer eave
    const rad = THREE.MathUtils.lerp(innerR, outerR, t);
    const yBase = height * Math.pow(1 - t, 1.72);
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      // Corners sit at vertices s; slight flare & lift at eave corners
      const cornerFlare = Math.pow(t, 2.2) * (outerR * 0.08);
      const lift = Math.pow(t, 2.6) * cornerLift;
      pos.push(Math.cos(ang) * (rad + cornerFlare), yBase + lift, Math.sin(ang) * (rad + cornerFlare));
      uv.push(s * 0.6, t * 2.0);
    }
  }
  const stride = sides + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Top + bottom double faces
      idx.push(a, b, c, b, d, c);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Build unit-normalized (width=1, depth=1, height=1) prototype geometry buckets
 * for each of the 6 instanced residential/commercial building kit types.
 * Each returns { wallGeo, roofGeo, trimGeo } scaled to 1x1x1 so InstancedMesh scales cleanly.
 */
function buildKitPrototypes() {
  const protos = {};

  // ---- Type 1: Courtyard House (单层硬山民居) ----
  {
    const wallParts = [box(0.92, 0.66, 0.86, 0, 0.35, 0)];
    const trimParts = [
      box(0.98, 0.08, 0.94, 0, 0.04, 0), // stone plinth
      box(0.045, 0.62, 0.045, -0.44, 0.34, 0.46),
      box(0.045, 0.62, 0.045,  0.00, 0.34, 0.46),
      box(0.045, 0.62, 0.045,  0.44, 0.34, 0.46),
      box(0.94,  0.05, 0.06,   0,    0.64, 0.46),
    ];
    const { roof, gable } = createCurvedRoof({
      width: 1.18, depth: 1.24, ridgeH: 0.36, style: 'gable', cornerLift: 0.06, segX: 3, segZ: 2, doubleShell: false,
    });
    roof.translate(0, 0.65, 0.03);
    if (gable) { gable.translate(0, 0.65, 0.03); wallParts.push(gable); }
    protos.courtyard = {
      wall: mergeNormalized(wallParts),
      roof,
      trim: mergeNormalized(trimParts),
    };
  }

  // ---- Type 2: Two-Storey Timber House (二层重檐楼) ----
  {
    const wallParts = [
      box(0.92, 0.44, 0.88, 0, 0.24, 0),
      box(0.84, 0.32, 0.80, 0, 0.62, 0),
    ];
    const trimParts = [
      box(0.98, 0.05, 0.94, 0, 0.025, 0),
      box(0.94, 0.05, 0.04, 0, 0.52,  0.45),
      box(0.94, 0.05, 0.04, 0, 0.52, -0.45),
    ];
    const lowerEave = createCurvedRoof({
      width: 1.14, depth: 1.16, ridgeH: 0.12, style: 'hip', cornerLift: 0.045, segX: 2, segZ: 2, doubleShell: false,
    }).roof;
    lowerEave.translate(0, 0.42, 0);

    const topRoof = createCurvedRoof({
      width: 1.16, depth: 1.14, ridgeH: 0.28, style: 'hip', cornerLift: 0.075, segX: 3, segZ: 2, doubleShell: false,
    }).roof;
    topRoof.translate(0, 0.74, 0);

    protos.twoStorey = {
      wall: mergeNormalized(wallParts),
      roof: mergeNormalized([lowerEave, topRoof]),
      trim: mergeNormalized(trimParts),
    };
  }

  // ---- Type 3: Colonnaded Street Shopfront (骑楼商铺 + 深黑漆挑檐) ----
  {
    const wallParts = [
      box(0.96, 0.46, 0.76, 0, 0.24, -0.10),
      box(0.96, 0.32, 0.90, 0, 0.62, -0.02),
    ];
    const trimParts = [
      box(1.00, 0.04, 0.96, 0, 0.02, -0.02),
      box(0.055, 0.48, 0.055, -0.44, 0.24, 0.43),
      box(0.055, 0.48, 0.055, -0.15, 0.24, 0.43),
      box(0.055, 0.48, 0.055,  0.15, 0.24, 0.43),
      box(0.055, 0.48, 0.055,  0.44, 0.24, 0.43),
      box(0.98,  0.05, 0.07,   0,    0.47, 0.43),
      (() => {
        const g = box(1.04, 0.035, 0.38, 0, 0, 0);
        g.rotateX(0.28);
        g.translate(0, 0.43, 0.59);
        return g;
      })(),
    ];
    const mainRoof = createCurvedRoof({
      width: 1.14, depth: 1.24, ridgeH: 0.27, style: 'gable', cornerLift: 0.06, segX: 3, segZ: 2, doubleShell: false,
    });
    mainRoof.roof.translate(0, 0.75, 0.04);
    if (mainRoof.gable) { mainRoof.gable.translate(0, 0.75, 0.04); wallParts.push(mainRoof.gable); }

    protos.shop = {
      wall: mergeNormalized(wallParts),
      roof: mainRoof.roof,
      trim: mergeNormalized(trimParts),
    };
  }

  // ---- Type 4: Narrow Alley Row-House (窄巷重屋, extra-wide eaves over alleys) ----
  {
    const wallParts = [box(0.94, 0.72, 0.84, 0, 0.37, 0)];
    const trimParts = [
      box(0.98, 0.05, 0.90, 0, 0.025, 0),
      box(0.94, 0.045, 0.06, 0, 0.68,  0.45),
      box(0.94, 0.045, 0.06, 0, 0.68, -0.45),
    ];
    const { roof, gable } = createCurvedRoof({
      width: 1.12, depth: 1.38, ridgeH: 0.30, style: 'gable', cornerLift: 0.055, segX: 3, segZ: 2, doubleShell: false,
    });
    roof.translate(0, 0.70, 0);
    if (gable) { gable.translate(0, 0.70, 0); wallParts.push(gable); }
    protos.alleyRow = {
      wall: mergeNormalized(wallParts),
      roof,
      trim: mergeNormalized(trimParts),
    };
  }

  // ---- Type 5: Courtyard Compound Hall (四合院大宅正房) ----
  {
    const wallParts = [
      box(0.90, 0.62, 0.82, 0, 0.34, 0),
      box(0.06, 0.36, 0.45, -0.46, 0.18, 0.55),
      box(0.06, 0.36, 0.45,  0.46, 0.18, 0.55),
    ];
    const trimParts = [
      box(1.00, 0.08, 0.94, 0, 0.04, 0),
      box(0.04, 0.58, 0.04, -0.38, 0.33, 0.45),
      box(0.04, 0.58, 0.04,  0.38, 0.33, 0.45),
    ];
    const roof = createCurvedRoof({
      width: 1.24, depth: 1.22, ridgeH: 0.38, style: 'hip', cornerLift: 0.095, segX: 3, segZ: 3, doubleShell: false,
    }).roof;
    roof.translate(0, 0.63, 0);

    protos.compound = {
      wall: mergeNormalized(wallParts),
      roof,
      trim: mergeNormalized(trimParts),
    };
  }

  // ---- Type 6: 3-Storey Wooden Pavilion Tower (三层飞檐阁) ----
  {
    const wallParts = [
      box(0.84, 0.34, 0.84, 0, 0.19, 0),
      box(0.70, 0.26, 0.70, 0, 0.49, 0),
      box(0.54, 0.20, 0.54, 0, 0.72, 0),
    ];
    const trimParts = [
      box(0.96, 0.08, 0.96, 0, 0.04, 0),
      cyl(0.012, 0.035, 0.14, 6, 0, 1.04, 0),
    ];
    const r1 = createCurvedRoof({ width: 1.18, depth: 1.18, ridgeH: 0.10, style: 'hip', cornerLift: 0.055, segX: 3, segZ: 3, thick: 0.02 }).roof;
    r1.translate(0, 0.33, 0);
    const r2 = createCurvedRoof({ width: 1.02, depth: 1.02, ridgeH: 0.09, style: 'hip', cornerLift: 0.055, segX: 3, segZ: 3, thick: 0.02 }).roof;
    r2.translate(0, 0.59, 0);
    const r3 = createCurvedRoof({ width: 0.90, depth: 0.90, ridgeH: 0.21, style: 'hip', cornerLift: 0.075, segX: 3, segZ: 3, thick: 0.025 }).roof;
    r3.translate(0, 0.80, 0);

    protos.tower = {
      wall: mergeNormalized(wallParts),
      roof: mergeNormalized([r1, r2, r3]),
      trim: mergeNormalized(trimParts),
    };
  }

  return protos;
}

/**
 * Build unique monumental landmarks (merged cleanly into 4 meshes by material:
 * stone, wall, lacquer, roof — only 4 draw calls for ALL landmarks + city walls!).
 */
function buildLandmarksAndWalls(layout, mats, v2Assets = {}) {
  const stoneParts = [];
  const wallParts = [];
  const lacquerParts = [];
  const roofParts = [];
  const watchtowerMatrices = [];
  const hasV2GateTower = Boolean(v2Assets.gate_tower && v2Assets.gate_tower.meshes?.length);
  const wtDummy = new THREE.Object3D();

  // Helper: add transformed copy of geometry into bucket
  function pushGeo(arr, geo, x = 0, y = 0, z = 0, ry = 0) {
    if (!geo) return;
    const g = geo.clone();
    if (ry) g.rotateY(ry);
    if (x || y || z) g.translate(x, y, z);
    arr.push(g);
  }

  // ---- 1) DRUM TOWER (鼓楼) — massive stone platform + vaulted arch + 2-tier drum hall ----
  for (const lm of layout.landmarks) {
    if (lm.type === 'drumTower') {
      const { x, z } = lm;
      if (hasV2GateTower) {
        // Instance sculpted V2 ashlar bastion + double-eave colonnaded timber hall onto Drum Tower!
        wtDummy.position.set(x, 0.0, z);
        wtDummy.rotation.set(0, lm.yaw || 0, 0);
        wtDummy.scale.set(1.52, 1.04, 1.34);
        wtDummy.updateMatrix();
        watchtowerMatrices.push(wtDummy.matrix.clone());
        continue;
      }
      // High battered stone base with arched pass-through look
      stoneParts.push(box(32, 9.5, 28, x, 4.75, z));
      stoneParts.push(box(34, 1.4, 30, x, 0.7, z));
      // Parapet around stone terrace
      stoneParts.push(box(32.6, 1.5, 0.9, x, 10.2, z + 13.8));
      stoneParts.push(box(32.6, 1.5, 0.9, x, 10.2, z - 13.8));
      stoneParts.push(box(0.9, 1.5, 28.6, x + 15.8, 10.2, z));
      stoneParts.push(box(0.9, 1.5, 28.6, x - 15.8, 10.2, z));
      // Timber 2-tier Drum Hall
      wallParts.push(box(24, 8.2, 20, x, 13.6, z));
      wallParts.push(box(19, 6.2, 15, x, 21.0, z));
      // Colonade pillars around gallery
      for (let ix = -11; ix <= 11; ix += 5.5) {
        for (const iz of [-11, 11]) {
          lacquerParts.push(cyl(0.42, 0.48, 8.2, 6, x + ix, 13.6, z + iz));
        }
      }
      // Double curved hipped eaves
      const r1 = createCurvedRoof({ width: 32, depth: 27, ridgeH: 4.5, style: 'hip', cornerLift: 1.8, segX: 7, segZ: 6, thick: 0.45 }).roof;
      pushGeo(roofParts, r1, x, 17.5, z);
      const r2 = createCurvedRoof({ width: 27, depth: 22, ridgeH: 8.2, style: 'hip', cornerLift: 2.3, segX: 8, segZ: 6, thick: 0.45 }).roof;
      pushGeo(roofParts, r2, x, 24.0, z);
      r1.dispose(); r2.dispose();
    }

    // ---- 2) 5-TIER BELL PAGODA (镇晦塔) ----
    if (lm.type === 'pagoda') {
      const { x, z } = lm;
      // Two-tier octagonal stone plinth
      stoneParts.push(cyl(14.5, 16.0, 3.2, 8, x, 1.6, z));
      stoneParts.push(cyl(12.2, 13.2, 2.6, 8, x, 4.5, z));

      let curY = 5.8;
      const tiers = 5;
      for (let t = 0; t < tiers; t++) {
        const shrink = 1 - t * 0.145;
        const bodyR = 8.4 * shrink;
        const tierH = 6.2 * (1 - t * 0.08);
        const eaveR = bodyR + 4.4 * (1 - t * 0.1);

        wallParts.push(cyl(bodyR * 0.96, bodyR, tierH, 8, x, curY + tierH * 0.5, z));
        // Timber gallery cornice
        lacquerParts.push(cyl(bodyR + 0.7, bodyR + 0.3, 0.65, 8, x, curY + tierH - 0.3, z));
        // Octagonal sweeping curved roof tier
        const octRoof = createOctagonalCurvedRoof(bodyR * 0.72, eaveR, t === tiers - 1 ? 5.6 : 2.9, 1.15 * shrink);
        pushGeo(roofParts, octRoof, x, curY + tierH - 0.4, z);
        octRoof.dispose();
        curY += tierH + (t === tiers - 1 ? 5.2 : 0.6);
      }
      // Tall bronze spire finial (塔刹)
      lacquerParts.push(cyl(0.15, 0.85, 7.5, 8, x, curY + 3.2, z));
    }

    // ---- 3) CITY TEMPLE COMPLEX (古刹大殿) ----
    if (lm.type === 'temple') {
      const { x, z, yaw } = lm;
      const tmpStone = [], tmpWall = [], tmpLac = [], tmpRoof = [];
      // Stepped stone terrace
      tmpStone.push(box(38, 2.6, 26, 0, 1.3, 0));
      tmpStone.push(box(41, 1.2, 29, 0, 0.6, 0));
      // Courtyard perimeter walls with entrance gap
      tmpStone.push(box(46, 4.0, 1.4, 0, 2.0, -18));
      tmpStone.push(box(1.4, 4.0, 36, -23, 2.0, 0));
      tmpStone.push(box(1.4, 4.0, 36,  23, 2.0, 0));
      tmpStone.push(box(16,  4.0, 1.4, -15, 2.0, 18));
      tmpStone.push(box(16,  4.0, 1.4,  15, 2.0, 18));
      // Main solemn hall
      tmpWall.push(box(30, 8.5, 17, 0, 6.8, -1));
      // Front columns
      for (let ix = -14; ix <= 14; ix += 4.66) {
        tmpLac.push(cyl(0.38, 0.42, 8.5, 6, ix, 6.8, 8.5));
      }
      // Double curved temple roof
      const r1 = createCurvedRoof({ width: 39, depth: 25, ridgeH: 3.4, style: 'hip', cornerLift: 1.6, segX: 7, segZ: 5, thick: 0.4 }).roof;
      r1.translate(0, 10.6, -0.5);
      tmpRoof.push(r1);
      const r2 = createCurvedRoof({ width: 33, depth: 19, ridgeH: 7.4, style: 'hip', cornerLift: 2.1, segX: 7, segZ: 5, thick: 0.4 }).roof;
      r2.translate(0, 14.5, -0.5);
      tmpRoof.push(r2);

      // Transform into world
      for (const g of tmpStone) pushGeo(stoneParts, g, x, 0, z, yaw);
      for (const g of tmpWall) pushGeo(wallParts, g, x, 0, z, yaw);
      for (const g of tmpLac) pushGeo(lacquerParts, g, x, 0, z, yaw);
      for (const g of tmpRoof) pushGeo(roofParts, g, x, 0, z, yaw);
      tmpStone.concat(tmpWall, tmpLac, tmpRoof).forEach(g => g.dispose());
    }
  }

  // ---- 4) ENCLOSING CITY WALLS (城墙), CRENELLATIONS, WATCHTOWERS (角楼), SOUTH GATE (南城门) ----
  const W = layout.wall;
  const wallH = 12.5;
  const wallT = 6.5;

  function addWallRun(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 2) return;
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const ang = Math.atan2(dx, dz); // local +Z along wall length
    // Main rampart mass (wider base + upper walkway)
    const base = box(wallT + 1.8, wallH * 0.45, len, 0, wallH * 0.225, 0);
    const upper = box(wallT, wallH * 0.55, len, 0, wallH * 0.725, 0);
    // Outer crenellation parapet + merlons (垛口)
    const para = box(1.1, 1.3, len, -wallT * 0.5 + 0.55, wallH + 0.65, 0);
    const parts = [base, upper, para];
    const merlonStep = 4.5;
    const nMerlons = Math.floor(len / merlonStep);
    for (let i = 0; i < nMerlons; i++) {
      const lz = -len * 0.5 + (i + 0.5) * merlonStep;
      parts.push(box(1.1, 1.1, 2.2, -wallT * 0.5 + 0.55, wallH + 1.8, lz));
    }
    for (const p of parts) {
      pushGeo(stoneParts, p, mx, 0, mz, ang);
      p.dispose();
    }
  }

  // West wall (outer face -X), East wall (outer face +X)
  addWallRun(W.minX, W.minZ, W.minX, W.maxZ);
  addWallRun(W.maxX, W.maxZ, W.maxX, W.minZ);
  // North wall flanking the open stair forecourt (|x| > forecourtHalfW = 54)
  addWallRun(W.minX, W.minZ, -W.forecourtHalfW, W.minZ);
  addWallRun(W.forecourtHalfW, W.minZ, W.maxX, W.minZ);
  // South wall flanking South Gate (|x| > 16)
  addWallRun(W.maxX, W.maxZ, 16, W.maxZ);
  addWallRun(-16, W.maxZ, W.minX, W.maxZ);

  // Corner & Bastion Watchtowers (角楼 & 敌台)
  function addWatchtower(wx, wz, big = false, yaw = 0) {
    if (hasV2GateTower) {
      // Canonical gate_tower.glb is 20m x 20m bastion (y=0 base), big=1.0, mid-wall bastion=0.72x0.75x0.68
      wtDummy.position.set(wx, 0.0, wz);
      wtDummy.rotation.set(0, yaw, 0);
      wtDummy.scale.set(big ? 1.0 : 0.72, big ? 1.0 : 0.78, big ? 1.0 : 0.68);
      wtDummy.updateMatrix();
      watchtowerMatrices.push(wtDummy.matrix.clone());
      return;
    }
    const bw = big ? 20 : 14;
    const bd = big ? 20 : 13;
    const bh = wallH + (big ? 2.5 : 1.0);
    const tS = [], tW = [], tL = [], tR = [];
    tS.push(box(bw, bh, bd, 0, bh * 0.5, 0));
    tW.push(box(bw * 0.78, big ? 7.5 : 5.4, bd * 0.78, 0, bh + (big ? 3.75 : 2.7), 0));
    const r1 = createCurvedRoof({
      width: bw * 1.18, depth: bd * 1.18, ridgeH: big ? 3.4 : 4.2, style: 'hip', cornerLift: 1.5, segX: 5, segZ: 5, thick: 0.35,
    }).roof;
    r1.translate(0, bh + (big ? 7.0 : 5.2), 0);
    tR.push(r1);
    if (big) {
      tW.push(box(bw * 0.56, 4.6, bd * 0.56, 0, bh + 10.6, 0));
      const r2 = createCurvedRoof({
        width: bw * 0.92, depth: bd * 0.92, ridgeH: 5.4, style: 'hip', cornerLift: 1.7, segX: 5, segZ: 5, thick: 0.35,
      }).roof;
      r2.translate(0, bh + 12.8, 0);
      tR.push(r2);
    }
    tL.push(box(bw * 0.84, 0.6, bd * 0.84, 0, bh + 0.3, 0));
    for (const g of tS) pushGeo(stoneParts, g, wx, 0, wz, yaw);
    for (const g of tW) pushGeo(wallParts, g, wx, 0, wz, yaw);
    for (const g of tL) pushGeo(lacquerParts, g, wx, 0, wz, yaw);
    for (const g of tR) pushGeo(roofParts, g, wx, 0, wz, yaw);
    tS.concat(tW, tL, tR).forEach(g => g.dispose());
  }

  // 4 Grand Corner Watchtowers
  addWatchtower(W.minX, W.minZ, true, 0);
  addWatchtower(W.maxX, W.minZ, true, 0);
  addWatchtower(W.minX, W.maxZ, true, 0);
  addWatchtower(W.maxX, W.maxZ, true, 0);

  // Forecourt flanking Gate Towers (frame the transition from 晦城 to the stair forecourt!)
  addWatchtower(-W.forecourtHalfW, W.minZ, true, 0);
  addWatchtower( W.forecourtHalfW, W.minZ, true, 0);

  // Mid-wall bastions along East, West, North, South walls
  for (const bz of [310, 515, 650]) {
    addWatchtower(W.minX, bz, false, Math.PI * 0.5);
    addWatchtower(W.maxX, bz, false, Math.PI * 0.5);
  }
  for (const bx of [-235, 235]) {
    addWatchtower(bx, W.minZ, false, 0);
    addWatchtower(bx, W.maxZ, false, 0);
  }

  // ---- 5) MONUMENTAL SOUTH GATE (南城门楼) at x=0, z=W.maxZ ----
  {
    const gx = 0, gz = W.maxZ;
    // Left & right massive piers flanking the 16m vaulted avenue portal
    stoneParts.push(box(14, 15.5, 16, gx - 15, 7.75, gz));
    stoneParts.push(box(14, 15.5, 16, gx + 15, 7.75, gz));
    // Arch bridge lintel over the gate opening (y = 9.5 .. 15.5 so procession fits underneath!)
    stoneParts.push(box(18, 6.2, 16, gx, 12.6, gz));
    // Grand double-eave gatehouse hall astride the rampart
    wallParts.push(box(38, 7.8, 13, gx, 19.4, gz));
    wallParts.push(box(30, 5.4, 10, gx, 26.0, gz));
    for (let ix = -16; ix <= 16; ix += 4) {
      lacquerParts.push(cyl(0.36, 0.4, 7.8, 6, gx + ix, 19.4, gz + 7.2));
      lacquerParts.push(cyl(0.36, 0.4, 7.8, 6, gx + ix, 19.4, gz - 7.2));
    }
    const gr1 = createCurvedRoof({ width: 46, depth: 20, ridgeH: 3.6, style: 'hip', cornerLift: 2.0, segX: 8, segZ: 5, thick: 0.45 }).roof;
    pushGeo(roofParts, gr1, gx, 23.0, gz);
    const gr2 = createCurvedRoof({ width: 38, depth: 16, ridgeH: 7.2, style: 'hip', cornerLift: 2.4, segX: 8, segZ: 5, thick: 0.45 }).roof;
    pushGeo(roofParts, gr2, gx, 28.4, gz);
    gr1.dispose(); gr2.dispose();
  }

  const group = new THREE.Group();
  group.name = 'cityLandmarksAndWalls';

  const specs = [
    [stoneParts, mats.stoneMat, 'landmarks_stone', true, 'city'],
    [wallParts, mats.wallMat, 'landmarks_walls', true, 'city'],
    [lacquerParts, mats.lacquerMat, 'landmarks_lacquer', true, 'wood'],
    [roofParts, mats.roofMat, 'landmarks_roofs', true, 'roof'],
  ];

  for (const [arr, mat, name, occluder, patina] of specs) {
    const geo = mergeNormalized(arr);
    arr.forEach(g => g.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (occluder) mesh.userData.occluder = true;
    if (patina) mesh.userData.patina = patina;
    group.add(mesh);
  }

  // V2 Blender baked Watchtowers & Forecourt Gate Towers (16 monumental bastions!)
  if (hasV2GateTower && watchtowerMatrices.length) {
    const wtGroup = buildInstancedCityAsset(v2Assets.gate_tower, watchtowerMatrices, {
      name: 'city_v2_gate_towers',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      patina: 'city',
    });
    if (wtGroup) group.add(wtGroup);
  }

  return group;
}

// Canonical (W, H, D) meter dimensions of each V2 Blender city kit asset (matches build_*.py!)
const V2_KIT_SPEC = {
  shop:      { key: 'shopfront',       w: 10.0, h: 9.6,  d: 11.0 },
  courtyard: { key: 'house_courtyard', w: 8.6,  h: 5.8,  d: 8.0  },
  twoStorey: { key: 'house_twostorey', w: 9.2,  h: 9.6,  d: 8.8  },
  alleyRow:  { key: 'house_alley',     w: 8.2,  h: 7.6,  d: 7.8  },
  compound:  { key: 'house_compound',  w: 11.4, h: 7.8,  d: 10.2 },
  tower:     { key: 'pavilion_tower',  w: 11.5, h: 21.0, d: 11.5 },
};

/**
 * Clones a V2 baked MeshStandardMaterial and injects a lean per-instance `aWinEmit`
 * emissive intensity multiplier so 2,100 buildings have organic warm-window variety!
 */
function makeInstancedV2BuildingMat(origMat, tag) {
  if (!origMat || !origMat.isMeshStandardMaterial) return origMat;
  const mat = origMat.clone();
  // Ensure baked PBR normal/AO/emissive maps pop clearly under night moonlight + PMREM + GTAO
  if (mat.normalMap) mat.normalScale = new THREE.Vector2(1.25, 1.25);
  if (mat.aoMap) mat.aoMapIntensity = 0.85;
  mat.envMapIntensity = 1.3;
  const isShopMat = String(tag).startsWith('shop_');
  if (mat.emissiveMap) {
    mat.emissive = new THREE.Color(0xffad54);
    mat.emissiveIntensity = 1.75;
  }
  if (mat.emissiveMap || isShopMat) {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          ${mat.emissiveMap ? 'attribute float aWinEmit;\nvarying float vWinEmit;' : ''}
          ${isShopMat ? 'varying vec3 vShopWPos;' : ''}`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          ${mat.emissiveMap ? 'vWinEmit = aWinEmit;' : ''}`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          ${isShopMat ? `
          vec4 shopWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            shopWp = instanceMatrix * shopWp;
          #endif
          vShopWPos = (modelMatrix * shopWp).xyz;` : ''}`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          ${mat.emissiveMap ? 'varying float vWinEmit;' : ''}
          ${isShopMat ? 'varying vec3 vShopWPos;' : ''}`
        );
      if (mat.emissiveMap) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#ifdef USE_EMISSIVEMAP
            vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
            totalEmissiveRadiance *= emissiveColor.rgb * vWinEmit;
          #endif`
        );
      }
      if (isShopMat) {
        // V5: Subtle lower 0..38 cm column-base damp abrasion, rain splash & pale lime-salt weathering on street shopfronts!
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float baseSplash = 1.0 - smoothstep(0.05, 0.42, vShopWPos.y);
            float baseGrain = fract(sin(dot(floor(vShopWPos.xz * 7.5), vec2(12.9898, 78.233))) * 43758.5453);
            float saltRim = smoothstep(0.10, 0.22, vShopWPos.y) * (1.0 - smoothstep(0.24, 0.38, vShopWPos.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.64 + 0.16 * baseGrain), baseSplash * 0.72);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.48, 0.52), saltRim * (0.14 + 0.12 * baseGrain));`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            float baseWearR = 1.0 - smoothstep(0.05, 0.42, vShopWPos.y);
            roughnessFactor = mix(roughnessFactor, 0.88, baseWearR * 0.65);`
          );
      }
    };
    mat.customProgramCacheKey = () => `city_v5_bldg_${tag}`;
  }
  mat.needsUpdate = true;
  return mat;
}

/**
 * Builds ultra-lean dark-roof + warm-window proxy geometries (~44 tris/building) for far/aerial
 * views (hero, overview, stairsMid, goddess) so 1,500 V2-backed buildings drop from ~3.7M -> ~0.07M tris!
 */
function buildFarProxyPrototypes() {
  const proxies = {};
  const specs = {
    shop:      { w: 0.96, h: 0.75, d: 0.90, rw: 1.16, rd: 1.26, rh: 0.27, style: 'gable' },
    courtyard: { w: 0.92, h: 0.66, d: 0.86, rw: 1.18, rd: 1.24, rh: 0.36, style: 'gable' },
    twoStorey: { w: 0.92, h: 0.74, d: 0.88, rw: 1.16, rd: 1.16, rh: 0.28, style: 'hip'   },
    alleyRow:  { w: 0.94, h: 0.72, d: 0.84, rw: 1.12, rd: 1.38, rh: 0.30, style: 'gable' },
    compound:  { w: 0.90, h: 0.64, d: 0.82, rw: 1.24, rd: 1.22, rh: 0.38, style: 'hip'   },
    tower:     { w: 0.82, h: 0.82, d: 0.82, rw: 1.14, rd: 1.14, rh: 0.22, style: 'hip'   },
  };
  for (const [k, s] of Object.entries(specs)) {
    const wall = box(s.w, s.h, s.d, 0, s.h * 0.5, 0);
    const roof = createCurvedRoof({
      width: s.rw, depth: s.rd, ridgeH: s.rh, style: s.style,
      cornerLift: 0.06, segX: 2, segZ: 1, doubleShell: false,
    }).roof;
    roof.translate(0, s.h - 0.01, 0);
    proxies[k] = { wall, roof };
  }
  return proxies;
}

/**
 * Creates spatially partitioned (6-cell W/Center/E x N/S split at Grand Canal z=335) instanced
 * buildings with 100% V2 Blender GLBs near the city AND ultra-lean dark-roof proxy LOD from
 * high/distant views (hero, overview, stairsMid, goddess), plus merged landmarks & V2 gate towers.
 */
export function buildCityBuildings(layout, mats, v2Assets = {}) {
  const group = new THREE.Group();
  group.name = 'cityBuildings';

  let protos = null; // built lazily only if any building type falls back to V1
  let farProxies = null;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const trimMeshes = [];
  // Detailed cell records for O(1) LOD switching in city.update():
  // each entry: { group, isV2, isSide, isSouth, isShop }
  const detailCells = [];
  const farProxyGroups = [];
  let totalBuildings = 0;

  // 6 spatial cells split around Grand Canal (z=335) so ?view=street (camZ=300 looking north)
  // frustum-culls and hides ALL south cells cleanly behind the camera!
  const QUAD_SPLIT_Z = 335;
  const cellDefs = [
    { tag: 'NW', test: (b) => b.x < -52 && b.z < QUAD_SPLIT_Z,           side: true,  south: false },
    { tag: 'NC', test: (b) => Math.abs(b.x) <= 52 && b.z < QUAD_SPLIT_Z, side: false, south: false },
    { tag: 'NE', test: (b) => b.x > 52 && b.z < QUAD_SPLIT_Z,            side: true,  south: false },
    { tag: 'SW', test: (b) => b.x < -52 && b.z >= QUAD_SPLIT_Z,          side: true,  south: true  },
    { tag: 'SC', test: (b) => Math.abs(b.x) <= 52 && b.z >= QUAD_SPLIT_Z,side: false, south: true  },
    { tag: 'SE', test: (b) => b.x > 52 && b.z >= QUAD_SPLIT_Z,           side: true,  south: true  },
  ];

  const v2MatCache = new Map();

  for (const [type, list] of Object.entries(layout.buildings)) {
    if (!list.length) continue;
    totalBuildings += list.length;

    const spec = V2_KIT_SPEC[type];
    const v2Asset = spec ? v2Assets[spec.key] : null;
    const useV2 = Boolean(v2Asset && v2Asset.meshes?.length);

    const buckets = type === 'tower'
      ? [{ tag: 'all', items: list, side: false, south: false }]
      : cellDefs
          .map((cd) => ({ tag: cd.tag, items: list.filter(cd.test), side: cd.side, south: cd.south }))
          .filter((bk) => bk.items.length > 0);

    const castsBigShadow = type === 'tower' || type === 'shop';

    if (useV2) {
      if (!v2MatCache.has(type)) {
        v2MatCache.set(type, v2Asset.meshes.map((m, idx) => makeInstancedV2BuildingMat(m.material, `${type}_${idx}`)));
      }
      const matList = v2MatCache.get(type);

      // A) High-detail V2 Blender GLB cells (100% active near city: street, city, stairsBase, Pilgrim!)
      for (const { tag, items, side, south } of buckets) {
        const n = items.length;
        const matrices = new Array(n);
        const colors = new Array(n);
        const winEmit = new Float32Array(n);

        for (let i = 0; i < n; i++) {
          const b = items[i];
          dummy.position.set(b.x, 0.04, b.z);
          dummy.rotation.set(0, b.yaw, 0);
          dummy.scale.set(b.w / spec.w, b.h / spec.h, b.d / spec.d);
          dummy.updateMatrix();
          matrices[i] = dummy.matrix.clone();

          const h1 = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233 + i * 0.37) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(b.x * 39.346 + b.z * 11.135 + i * 1.13) * 24634.6345) % 1;
          const nearMainAve = Math.abs(b.x) < 28;
          if (type === 'shop' && nearMainAve) {
            winEmit[i] = h1 < 0.25 ? 0.12 : (0.55 + h2 * 0.75);
          } else if (type === 'tower') {
            winEmit[i] = 0.65 + h2 * 0.55;
          } else {
            winEmit[i] = h1 < 0.52 ? 0.0 : (0.28 + h2 * 0.72);
          }

          const lum = 0.84 + h1 * 0.24;
          colors[i] = new THREE.Color(lum * (0.96 + h2 * 0.08), lum * (0.97 + h2 * 0.05), lum * (1.02 - h2 * 0.04));
        }

        const cellGrp = buildInstancedCityAsset(v2Asset, matrices, {
          name: `city_v2_${type}_${tag}`,
          castShadow: castsBigShadow && !side,
          receiveShadow: true,
          occluder: true,
          patina: (type === 'shop' || type === 'tower') ? 'wood' : 'city',
          colors,
          materialMap: (_subName, _orig) => matList[0],
          extraAttributes: (_subName, geo) => {
            geo.setAttribute('aWinEmit', new THREE.InstancedBufferAttribute(winEmit, 1));
          },
        });
        if (cellGrp) {
          group.add(cellGrp);
          detailCells.push({ group: cellGrp, isV2: true, isSide: side, isSouth: south, isShop: type === 'shop' });
        }
      }

      // B) Ultra-lean curved-roof proxy (~44 tris/bldg) for high/distant views (hero, overview, stairsMid, goddess!)
      if (!farProxies) farProxies = buildFarProxyPrototypes();
      const fp = farProxies[type];
      if (fp) {
        const n = list.length;
        const winEmitArr = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          const b = list[i];
          const h1 = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233 + i * 0.37) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(b.x * 39.346 + b.z * 11.135 + i * 1.13) * 24634.6345) % 1;
          // V4.5: Richer selective warm paper-window specks concentrated along Main Ave, Grand Canal & cross-roads
          // so city.png, hero.png & overview.png immediately read as an inhabited shrouded ancient city!
          const nearArtery = Math.abs(b.x) < 34 || Math.abs(b.z - 326) < 34 || Math.abs(b.z - 248) < 22 || Math.abs(b.z - 432) < 22;
          if (type === 'tower') {
            winEmitArr[i * 2 + 0] = 0.55 + h2 * 0.55;
          } else if (nearArtery) {
            winEmitArr[i * 2 + 0] = h1 < 0.28 ? 0.0 : (0.42 + h2 * 0.78);
          } else {
            winEmitArr[i * 2 + 0] = h1 < 0.48 ? 0.0 : (0.28 + h2 * 0.62);
          }
          winEmitArr[i * 2 + 1] = Math.floor(h2 * 4) * 0.25;
        }
        const pWallGeo = fp.wall.clone();
        pWallGeo.setAttribute('aWinEmit', new THREE.InstancedBufferAttribute(winEmitArr, 2));
        const pWallIM = new THREE.InstancedMesh(pWallGeo, mats.instancedWallMat || mats.wallMat, n);
        const pRoofIM = new THREE.InstancedMesh(fp.roof, mats.roofMat, n);
        pWallIM.name = `city_proxy_${type}_walls`;
        pRoofIM.name = `city_proxy_${type}_roofs`;
        pWallIM.userData.occluder = true;
        pRoofIM.userData.occluder = true;
        pWallIM.userData.patina = 'city';
        pRoofIM.userData.patina = 'roof';
        pWallIM.castShadow = false;
        pRoofIM.castShadow = false;
        pWallIM.receiveShadow = true;
        pRoofIM.receiveShadow = true;

        for (let i = 0; i < n; i++) {
          const b = list[i];
          dummy.position.set(b.x, 0.04, b.z);
          dummy.rotation.set(0, b.yaw, 0);
          dummy.scale.set(b.w, b.h, b.d);
          dummy.updateMatrix();
          pWallIM.setMatrixAt(i, dummy.matrix);
          pRoofIM.setMatrixAt(i, dummy.matrix);
          const hHash = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233)) % 1;
          color.setHSL(0.61 + (hHash - 0.5) * 0.04, 0.22, 0.72 + (hHash - 0.5) * 0.20);
          pRoofIM.setColorAt(i, color);
          color.setHSL(0.60 + (hHash - 0.5) * 0.06, 0.10, 0.76 + (hHash - 0.5) * 0.22);
          pWallIM.setColorAt(i, color);
        }
        pWallIM.instanceMatrix.needsUpdate = true;
        pRoofIM.instanceMatrix.needsUpdate = true;
        pWallIM.computeBoundingSphere();
        pRoofIM.computeBoundingSphere();
        if (pRoofIM.instanceColor) pRoofIM.instanceColor.needsUpdate = true;
        if (pWallIM.instanceColor) pWallIM.instanceColor.needsUpdate = true;

        const proxyWrap = new THREE.Group();
        proxyWrap.name = `city_proxy_${type}`;
        proxyWrap.visible = false; // toggled on from far/high views or behind-shopfront street tunnel
        proxyWrap.add(pWallIM, pRoofIM);
        group.add(proxyWrap);
        farProxyGroups.push({ group: proxyWrap, isShop: type === 'shop' });
      }
      continue;
    }

    // ---- Silent V1 Procedural Fallback (if V2 GLB not yet generated) ----
    if (!protos) protos = buildKitPrototypes();
    const proto = protos[type];
    for (const { tag, items, side, south } of buckets) {
      const n = items.length;
      const winEmitArr = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const b = items[i];
        const h1 = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233 + i * 0.37) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(b.x * 39.346 + b.z * 11.135 + i * 1.13) * 24634.6345) % 1;
        const nearMainAve = Math.abs(b.x) < 28;
        let emit = 0.0;
        if (type === 'shop' && nearMainAve) {
          emit = h1 < 0.42 ? 0.0 : (0.28 + h2 * 0.62);
        } else if (type === 'tower') {
          emit = 0.35 + h2 * 0.45;
        } else {
          emit = h1 < 0.68 ? 0.0 : (h1 < 0.90 ? 0.16 + h2 * 0.28 : 0.45 + h2 * 0.42);
        }
        winEmitArr[i * 2 + 0] = emit;
        winEmitArr[i * 2 + 1] = Math.floor(h2 * 4) * 0.25;
      }

      const wallGeo = proto.wall.clone();
      wallGeo.setAttribute('aWinEmit', new THREE.InstancedBufferAttribute(winEmitArr, 2));

      const wallIM = new THREE.InstancedMesh(wallGeo, mats.instancedWallMat || mats.wallMat, n);
      const roofIM = new THREE.InstancedMesh(proto.roof, mats.roofMat, n);
      const trimIM = new THREE.InstancedMesh(proto.trim, mats.lacquerMat, n);

      wallIM.name = `city_${type}_${tag}_walls`;
      roofIM.name = `city_${type}_${tag}_roofs`;
      trimIM.name = `city_${type}_${tag}_trim`;

      wallIM.userData.occluder = true;
      roofIM.userData.occluder = true;
      trimIM.userData.occluder = true;
      wallIM.userData.patina = 'city';
      roofIM.userData.patina = 'roof';
      trimIM.userData.patina = 'wood';

      wallIM.castShadow = castsBigShadow && !side;
      roofIM.castShadow = castsBigShadow && !side;
      trimIM.castShadow = false;
      wallIM.receiveShadow = true;
      roofIM.receiveShadow = true;
      trimIM.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const b = items[i];
        dummy.position.set(b.x, 0.04, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        wallIM.setMatrixAt(i, dummy.matrix);
        roofIM.setMatrixAt(i, dummy.matrix);
        trimIM.setMatrixAt(i, dummy.matrix);

        const hHash = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233)) % 1;
        color.setHSL(0.61 + (hHash - 0.5) * 0.04, 0.22, 0.72 + (hHash - 0.5) * 0.22);
        roofIM.setColorAt(i, color);
        color.setHSL(0.60 + (hHash - 0.5) * 0.06, 0.10, 0.78 + (hHash - 0.5) * 0.24);
        wallIM.setColorAt(i, color);
      }

      wallIM.instanceMatrix.needsUpdate = true;
      roofIM.instanceMatrix.needsUpdate = true;
      trimIM.instanceMatrix.needsUpdate = true;
      wallIM.computeBoundingSphere();
      roofIM.computeBoundingSphere();
      trimIM.computeBoundingSphere();
      if (roofIM.instanceColor) roofIM.instanceColor.needsUpdate = true;
      if (wallIM.instanceColor) wallIM.instanceColor.needsUpdate = true;

      const wrap = new THREE.Group();
      wrap.add(wallIM, roofIM, trimIM);
      group.add(wrap);
      detailCells.push({ group: wrap, isV2: false, isSide: side, isSouth: south, isShop: type === 'shop' });
      if (type !== 'shop' && type !== 'tower') trimMeshes.push(trimIM);
    }
  }

  group.add(buildLandmarksAndWalls(layout, mats, v2Assets));

  return { group, totalBuildings, trimMeshes, detailCells, farProxyGroups };
}
