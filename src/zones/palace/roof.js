// ============================================================================
//  src/zones/palace/roof.js — Museum-grade procedural Tang/Nara curved roof
//  builder for 广寒宫:
//    • 庑殿顶 (Curved Hipped Roof) & 重檐庑殿顶 (Double-Eave Skirt + Upper Roof)
//    • Concave 举折 (Juzhe) catenary slope + upturned 翼角 (flying corners)
//    • Solid soffit underside + fascia trim (never paper-thin from below!)
//    • 3D extruded curved 筒瓦 (barrel tile) ribs + instanced 瓦当 eave discs
//    • 正脊 main ridge, 垂脊 curved hip ridges, sculpted 鸱吻 chiwen ends,
//      instanced 脊兽 ridge beasts, and instanced exposed underside rafters
//    • Curved octagonal roofs & eave skirts for the rear 5-story pagoda
// ============================================================================
import * as THREE from 'three';
import { composeMatrix } from './geo.js';

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();

/**
 * Evaluate a point on one rectangular curved hipped roof surface.
 * side: 0=+Z (south), 1=-Z (north), 2=+X (east), 3=-X (west)
 * u in [-1, 1] along edge width; v in [0, 1] from top ridge (0) to eave tip (1).
 *
 * All four slopes share the exact same corner curve at |u| = 1 so the 4 hip
 * ridges join seamlessly with zero cracks and soar outward into winged 翼角!
 */
export function evalHipRoofPoint(spec, side, u, v, out = new THREE.Vector3()) {
  const {
    cx = 0, cz = 0,
    topHalfX, topHalfZ,     // half-extents at v=0 (ridge: topHalfZ=0 for full hip roof; >0 for lower eave skirt!)
    eaveHalfX, eaveHalfZ,   // half-extents at v=1 (before corner flare)
    topY, eaveY,
    sagExp = 1.62,          // >1 gives authentic concave Tang catenary swoop
    cornerLift = 2.4,       // vertical upturned wing lift at |u|=1, v=1
    cornerFlare = 1.6,      // outward diagonal wing flare at |u|=1, v=1
    ridgeSaddle = 0.0,      // optional slight dip at ridge center
  } = spec;

  const s = Math.abs(u);
  const sLift = Math.pow(s, 2.35);
  const sFlare = Math.pow(s, 2.85);
  const vLift = Math.pow(v, 1.72);
  const vFlare = Math.pow(v, 2.15);

  const hx = THREE.MathUtils.lerp(topHalfX, eaveHalfX, v) + cornerFlare * sFlare * vFlare;
  const hz = THREE.MathUtils.lerp(topHalfZ, eaveHalfZ, v) + cornerFlare * sFlare * vFlare;

  // Concave Tang 举折 sag profile + subtle ridge saddle + soaring corner lift
  const hDrop = topY - eaveY;
  const baseY = eaveY + hDrop * Math.pow(1 - v, sagExp);
  const lift = cornerLift * sLift * vLift;
  const saddle = ridgeSaddle * (1 - v) * (1 - s * s);
  const y = baseY + lift - saddle;

  let lx = 0, lz = 0;
  if (side === 0) {         // South (+Z)
    lx = u * hx;
    lz = hz;
  } else if (side === 1) {  // North (-Z)
    lx = -u * hx;
    lz = -hz;
  } else if (side === 2) {  // East (+X)
    lx = hx;
    lz = -u * hz;
  } else {                  // West (-X)
    lx = -hx;
    lz = u * hz;
  }
  return out.set(cx + lx, y, cz + lz);
}

/**
 * Push a quad (p00, p10, p11, p01) into position/uv arrays.
 */
function pushQuad(pos, uvs, a, b, c, d, ua, va, ub, vb, uc, vc, ud, vd) {
  pos.push(
    a.x, a.y, a.z,  b.x, b.y, b.z,  c.x, c.y, c.z,
    a.x, a.y, a.z,  c.x, c.y, c.z,  d.x, d.y, d.z
  );
  uvs.push(
    ua, va,  ub, vb,  uc, vc,
    ua, va,  uc, vc,  ud, vd
  );
}

/**
 * Build a swept ribbon / extruded polygonal tube along a 3D polyline (for ridges,
 * curved hip ridges 垂脊, and 3D 筒瓦 barrel tile ribs).
 */
function buildSweptRidgeGeo(pts, halfW, height, uvLenScale = 0.25) {
  const pos = [];
  const uvs = [];
  let accLen = 0;
  const n = pts.length;
  const right = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  const dir = new THREE.Vector3();

  // Compute cross-section rings: 4-point trapezoidal crown (base-L, top-L, top-R, base-R)
  const rings = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (i < n - 1) dir.subVectors(pts[i + 1], p);
    else dir.subVectors(p, pts[i - 1]);
    const segLen = i > 0 ? pts[i].distanceTo(pts[i - 1]) : 0;
    accLen += segLen;
    dir.normalize();
    right.crossVectors(dir, _up);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    upVec.crossVectors(right, dir).normalize();
    if (upVec.y < 0) upVec.negate();

    const bl = p.clone().addScaledVector(right, -halfW).addScaledVector(upVec, -height * 0.15);
    const tl = p.clone().addScaledVector(right, -halfW * 0.58).addScaledVector(upVec, height);
    const tr = p.clone().addScaledVector(right, halfW * 0.58).addScaledVector(upVec, height);
    const br = p.clone().addScaledVector(right, halfW).addScaledVector(upVec, -height * 0.15);
    rings.push({ pts: [bl, tl, tr, br], v: accLen * uvLenScale });
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let k = 0; k < 3; k++) {
      const a = r0.pts[k], b = r1.pts[k], c = r1.pts[k + 1], d = r0.pts[k + 1];
      pushQuad(pos, uvs, a, d, c, b, k / 3, r0.v, (k + 1) / 3, r0.v, (k + 1) / 3, r1.v, k / 3, r1.v);
    }
  }
  // End caps
  for (const idx of [0, n - 1]) {
    const r = rings[idx].pts;
    if (idx === 0) {
      pushQuad(pos, uvs, r[0], r[1], r[2], r[3], 0, 0, 0, 1, 1, 1, 1, 0);
    } else {
      pushQuad(pos, uvs, r[3], r[2], r[1], r[0], 0, 0, 0, 1, 1, 1, 1, 0);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Build a sculpted Tang 鸱吻 (Chiwen — sweeping dragon-fish tail ridge finial).
 * Built symmetrically around local origin (base at y=0, tail curls inward along +X*dirX).
 */
export function buildChiwenGeo(height = 4.2, dirX = 1) {
  const s = height / 4.2;
  const shape = new THREE.Shape();
  // Classic Tang/Nara soaring crescent-owl-tail (鸱尾 / 鸱吻) silhouette
  shape.moveTo(-0.55 * s, 0);
  shape.lineTo(0.85 * s, 0);
  shape.bezierCurveTo(1.25 * s, 0.8 * s, 1.35 * s, 2.2 * s, 0.85 * s, 3.65 * s);
  shape.bezierCurveTo(0.55 * s, 4.35 * s, -0.35 * s, 4.30 * s, -0.78 * s, 3.55 * s);
  shape.bezierCurveTo(-0.98 * s, 3.15 * s, -0.45 * s, 2.95 * s, -0.15 * s, 3.18 * s);
  shape.bezierCurveTo(0.28 * s, 3.05 * s, 0.35 * s, 2.15 * s, -0.15 * s, 1.45 * s);
  shape.bezierCurveTo(-0.62 * s, 0.95 * s, -0.78 * s, 0.45 * s, -0.55 * s, 0);

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72 * s,
    bevelEnabled: true,
    bevelThickness: 0.14 * s,
    bevelSize: 0.12 * s,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -0.36 * s);
  if (dirX < 0) {
    // Rotate 180 around Y so tail curves inward toward the ridge center
    g.rotateY(Math.PI);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Build a complete curved rectangular hipped roof (or lower double-eave skirt)
 * into the GeometryBatcher & InstanceCollector.
 * Returns an array of the 4 upturned corner tip positions (for hanging wind bells!).
 */
export function addCurvedHipRoof(batcher, inst, spec) {
  const {
    cx = 0, cz = 0,
    topHalfX, topHalfZ = 0,
    eaveHalfX, eaveHalfZ,
    topY, eaveY,
    thickness = 0.65,
    uSegs = 22,
    vSegs = 12,
    tileSpacing = 1.65,     // spacing of 3D extruded 筒瓦 barrel tile ribs
    rafterSpacing = 1.45,   // spacing of underside exposed rafters
    rafterInset = 5.5,      // how far inward rafters reach under the eave
    ridgeHeight = 1.45,
    ridgeWidth = 0.75,
    hipHeight = 0.85,
    hipWidth = 0.48,
    hasMainRidge = true,
    chiwenHeight = 3.8,
    beastCount = 7,         // number of imperial ridge beasts per hip corner
    addRafters = true,
    addTileRibs = true,
    addWadang = true,
    occluder = true,
    uvTileScale = 0.16,
  } = spec;

  const isSkirt = topHalfZ > 0.1;
  const topPos = [], topUv = [];
  const botPos = [], botUv = [];
  const fasPos = [], fasUv = [];
  const ribPos = [], ribUv = [];

  // 1. Build 4 curved roof slopes + underside soffit + eave fascia edge
  for (let side = 0; side < 4; side++) {
    const isNS = side < 2;
    const edgeSpan = (isNS ? eaveHalfX : eaveHalfZ) * 2;
    const slopeLen = Math.hypot(
      isNS ? (eaveHalfZ - topHalfZ) : (eaveHalfX - topHalfX),
      topY - eaveY
    );
    const localUSegs = Math.max(8, Math.round(uSegs * (isNS ? 1 : Math.max(0.45, eaveHalfZ / eaveHalfX))));

    // Evaluate vertex grid
    const grid = [];
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const row = [];
      for (let i = 0; i <= localUSegs; i++) {
        const u = -1 + (2 * i) / localUSegs;
        row.push(evalHipRoofPoint(spec, side, u, v, new THREE.Vector3()));
      }
      grid.push(row);
    }

    // Quads for top tile surface & underside timber soffit
    for (let j = 0; j < vSegs; j++) {
      const v0 = j / vSegs, v1 = (j + 1) / vSegs;
      for (let i = 0; i < localUSegs; i++) {
        const u0 = i / localUSegs, u1 = (i + 1) / localUSegs;
        const p00 = grid[j][i];
        const p10 = grid[j][i + 1];
        const p11 = grid[j + 1][i + 1];
        const p01 = grid[j + 1][i];

        // Top surface (outward-upward normal: p00 -> p01 -> p11 -> p10)
        // Wait: check winding for side 0 (+Z):
        // p00 (left-top) -> p01 (left-eave, +Z) -> p11 (right-eave, +X,+Z) -> p10 (right-top, +X)
        // (p01-p00) x (p11-p00) = (+Z, -Y) x (+X, -Y) = (+Y, +Z)! YES! Outward +Y/+Z normal!
        const su0 = u0 * edgeSpan * uvTileScale;
        const su1 = u1 * edgeSpan * uvTileScale;
        const sv0 = v0 * slopeLen * uvTileScale;
        const sv1 = v1 * slopeLen * uvTileScale;
        pushQuad(topPos, topUv, p00, p01, p11, p10, su0, sv0, su0, sv1, su1, sv1, su1, sv0);

        // Underside soffit (offset down by thickness, reversed winding so normal points down)
        _v0.copy(p00).y -= thickness;
        _v1.copy(p01).y -= thickness;
        _v2.copy(p11).y -= thickness;
        _v3.copy(p10).y -= thickness;
        pushQuad(botPos, botUv, _v0, _v3, _v2, _v1, su0, sv0, su1, sv0, su1, sv1, su0, sv1);
      }
    }

    // Outer eave fascia lip (connects top eave j=vSegs to bottom eave j=vSegs)
    for (let i = 0; i < localUSegs; i++) {
      const a = grid[vSegs][i];
      const b = grid[vSegs][i + 1];
      _v0.copy(a).y -= thickness;
      _v1.copy(b).y -= thickness;
      pushQuad(fasPos, fasUv, a, _v0, _v1, b, i / localUSegs, 1, i / localUSegs, 0, (i + 1) / localUSegs, 0, (i + 1) / localUSegs, 1);
    }

    // 2. 3D Extruded Curved Barrel Tile Ribs (筒瓦) & Instanced 瓦当 Eave Discs
    const ribCount = Math.max(4, Math.floor(edgeSpan / tileSpacing));
    const ribHalfW = Math.min(0.24, tileSpacing * 0.14);
    const ribH = Math.min(0.26, tileSpacing * 0.15);
    const ribVSegs = 6;

    for (let r = 1; r < ribCount; r++) {
      const u = -1 + (2 * r) / ribCount;
      // Avoid cramming right on top of the hip ridge
      if (Math.abs(u) > 0.965) continue;

      if (addTileRibs) {
        // Compute rib points down the curved slope
        const pts = [];
        const startV = isSkirt ? 0.04 : (Math.abs(u) > 0.01 ? 0.03 : 0.03);
        for (let k = 0; k <= ribVSegs; k++) {
          const vv = startV + (1 - startV) * (k / ribVSegs);
          pts.push(evalHipRoofPoint(spec, side, u, vv, new THREE.Vector3()));
        }
        // Build lightweight 2-face tented rib directly into ribPos (super low poly, crisp specular catch!)
        const right = new THREE.Vector3();
        const dir = new THREE.Vector3();
        for (let k = 0; k < ribVSegs; k++) {
          const p0 = pts[k], p1 = pts[k + 1];
          dir.subVectors(p1, p0).normalize();
          right.crossVectors(_up, dir).normalize();
          const l0 = _v0.copy(p0).addScaledVector(right, -ribHalfW);
          const t0 = _v1.copy(p0).setY(p0.y + ribH);
          const r0 = _v2.copy(p0).addScaledVector(right, ribHalfW);
          const l1 = _v3.copy(p1).addScaledVector(right, -ribHalfW);
          const t1 = _t1.copy(p1).setY(p1.y + ribH);
          const r1 = _t2.copy(p1).addScaledVector(right, ribHalfW);
          // Left flank & right flank of curved barrel tile rib
          pushQuad(ribPos, ribUv, l0, l1, t1, t0, 0, k, 0, k + 1, 0.5, k + 1, 0.5, k);
          pushQuad(ribPos, ribUv, t0, t1, r1, r0, 0.5, k, 0.5, k + 1, 1, k + 1, 1, k);
        }
      }

      // Circular 瓦当 (wadang) eave-end lotus cap at the eave tip of each barrel rib
      if (addWadang && inst) {
        const tip = evalHipRoofPoint(spec, side, u, 1.0, _v0);
        const prev = evalHipRoofPoint(spec, side, u, 0.90, _v1);
        _t1.subVectors(tip, prev).normalize(); // outward slope direction
        // Orient disc facing outward along the slope tangent
        _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _t1);
        const sc = Math.max(0.75, tileSpacing * 0.52);
        _s.set(sc, sc, sc);
        _v2.copy(tip).addScaledVector(_up, 0.08);
        _m.compose(_v2, _q, _s);
        inst.add('wadang', _m);
      }
    }

    // 3. Exposed Underside Eave Rafters (椽子) tucked cleanly beneath the soffit (never poking through tiles!)
    if (addRafters && inst) {
      const rafterCount = Math.max(4, Math.floor(edgeSpan / rafterSpacing));
      const vStart = Math.max(0.42, 1.0 - rafterInset / Math.max(slopeLen, 1));
      for (let r = 1; r < rafterCount; r++) {
        const u = -1 + (2 * r) / rafterCount;
        if (Math.abs(u) > 0.94) continue;
        const pInner = evalHipRoofPoint(spec, side, u, vStart, _v0);
        const pOuter = evalHipRoofPoint(spec, side, u, 0.95, _v1);
        pInner.y -= thickness + 0.30;
        pOuter.y -= thickness + 0.24;
        const mid = _v2.addVectors(pInner, pOuter).multiplyScalar(0.5);
        const len = pInner.distanceTo(pOuter);
        _t1.subVectors(pOuter, pInner).normalize();
        _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _t1);
        _s.set(0.20, 0.24, len);
        _m.compose(mid, _q, _s);
        inst.add('rafter', _m);
      }
    }
  }

  // Commit merged roof shell geometries to batcher
  const makeGeo = (p, u) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.computeVertexNormals();
    return g;
  };

  const gTop = makeGeo(topPos, topUv);
  batcher.add('roofTile', gTop, null, { occluder, castShadow: true, receiveShadow: true });
  gTop.dispose();

  const gBot = makeGeo(botPos, botUv);
  batcher.add('timberDark', gBot, null, { occluder: false, castShadow: false, receiveShadow: true });
  gBot.dispose();

  const gFas = makeGeo(fasPos, fasUv);
  batcher.add('roofRidge', gFas, null, { occluder: false, castShadow: true, receiveShadow: true });
  gFas.dispose();

  if (ribPos.length > 0) {
    const gRib = makeGeo(ribPos, ribUv);
    batcher.add('roofRidge', gRib, null, { occluder: false, castShadow: false, receiveShadow: true });
    gRib.dispose();
  }

  // 4. Main Ridge (正脊) + Sculpted Chiwen (鸱吻) at both ends
  if (hasMainRidge && !isSkirt && topHalfX > 0.5) {
    const ridgePts = [];
    const rSegs = 10;
    for (let i = 0; i <= rSegs; i++) {
      const u = -1 + (2 * i) / rSegs;
      ridgePts.push(evalHipRoofPoint(spec, 0, u, 0, new THREE.Vector3()));
    }
    const gMainRidge = buildSweptRidgeGeo(ridgePts, ridgeWidth, ridgeHeight);
    batcher.add('roofRidge', gMainRidge, null, { occluder, castShadow: true, receiveShadow: true });
    gMainRidge.dispose();

    // Sculpted Chiwen finials at both ends of main ridge (uses V2 Blender GLB when available!)
    if (chiwenHeight > 0.5) {
      const useV2Chiwen = Boolean(spec.v2 && spec.v2.has('chiwen') && inst);
      for (const sgn of [-1, 1]) {
        const endPt = evalHipRoofPoint(spec, 0, sgn, 0, new THREE.Vector3());
        if (useV2Chiwen) {
          // chiwen.glb authored 4.2 m tall with head biting -X (inward for east end sgn=+1); ry=PI for west end!
          const sc = chiwenHeight / 4.2;
          inst.addTRS('chiwen', endPt.x, endPt.y + ridgeHeight * 0.65, endPt.z, 0, sgn > 0 ? 0 : Math.PI, 0, sc, sc, sc);
        } else {
          const gChi = buildChiwenGeo(chiwenHeight, -sgn);
          batcher.add('roofRidge', gChi, { x: endPt.x, y: endPt.y + ridgeHeight * 0.72, z: endPt.z }, {
            occluder: false, castShadow: true, receiveShadow: true,
          });
          gChi.dispose();
        }
      }
    }
  }

  // 5. Four Curved Hip Ridges (垂脊) + Imperial Ridge Beasts (脊兽) + Corner Tip Capture
  const corners = [];
  // Four corners correspond to side 0 u=+1 (+X,+Z), side 0 u=-1 (-X,+Z),
  // side 1 u=+1 (-X,-Z), side 1 u=-1 (+X,-Z)
  const cornerDefs = [
    [0, 1],  // SE (+X, +Z)
    [0, -1], // SW (-X, +Z)
    [1, -1], // NE (+X, -Z)
    [1, 1],  // NW (-X, -Z)
  ];

  for (const [side, uCorner] of cornerDefs) {
    const hipPts = [];
    const hSegs = 14;
    for (let k = 0; k <= hSegs; k++) {
      const v = k / hSegs;
      hipPts.push(evalHipRoofPoint(spec, side, uCorner, v, new THREE.Vector3()));
    }
    const gHip = buildSweptRidgeGeo(hipPts, hipWidth, hipHeight);
    batcher.add('roofRidge', gHip, null, { occluder: false, castShadow: true, receiveShadow: true });
    gHip.dispose();

    // Record exact eave corner tip (slightly inset & below fascia for hanging wind bell!)
    const tip = hipPts[hipPts.length - 1].clone();
    const prev = hipPts[hipPts.length - 2];
    const dir = tip.clone().sub(prev).normalize();
    corners.push(tip.clone().addScaledVector(dir, -0.35).add(new THREE.Vector3(0, -thickness - 0.1, 0)));

    // Place imperial ridge beasts (脊兽) marching down the lower curved hip ridge!
    if (beastCount > 0 && inst) {
      for (let b = 0; b < beastCount; b++) {
        const frac = beastCount === 1 ? 0.88 : (0.64 + (b / (beastCount - 1)) * 0.30);
        const p = evalHipRoofPoint(spec, side, uCorner, frac, _v0);
        const pNext = evalHipRoofPoint(spec, side, uCorner, Math.min(1, frac + 0.03), _v1);
        _t1.subVectors(pNext, p);
        const yaw = Math.atan2(_t1.x, _t1.z);
        // Lead immortal slightly taller, trailing beasts step cleanly in size
        const sc = (0.72 + (b === beastCount - 1 ? 0.25 : (b / beastCount) * 0.16)) * (hipHeight / 0.85);
        inst.addTRS('ridgeBeast', p.x, p.y + hipHeight * 0.92, p.z, 0, yaw, 0, sc, sc, sc);
      }
    }
  }

  return corners;
}

/**
 * Evaluate a point on one face of a curved octagonal roof (for the rear pagoda
 * & octagonal pavilions).
 * face in 0..sides-1, u in [-1, 1] across the face, v in [0, 1] top -> eave.
 */
export function evalPolyRoofPoint(spec, face, u, v, out = new THREE.Vector3()) {
  const {
    cx = 0, cz = 0,
    sides = 8,
    angleOffset = Math.PI / 8,
    topRadius = 0,
    eaveRadius = 18,
    topY = 300,
    eaveY = 290,
    sagExp = 1.65,
    cornerLift = 1.9,
    cornerFlare = 1.35,
  } = spec;

  const a0 = angleOffset + (face / sides) * Math.PI * 2;
  const a1 = angleOffset + ((face + 1) / sides) * Math.PI * 2;
  const s = Math.abs(u);
  const sLift = Math.pow(s, 2.2);
  const sFlare = Math.pow(s, 2.7);
  const vLift = Math.pow(v, 1.7);
  const vFlare = Math.pow(v, 2.1);

  const r = THREE.MathUtils.lerp(topRadius, eaveRadius, v) + cornerFlare * sFlare * vFlare;
  // Linear interpolation along the polygon chord between corner a0 (u=-1) and a1 (u=+1)
  const t = (u + 1) * 0.5;
  const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r;
  const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
  const lx = THREE.MathUtils.lerp(x0, x1, t);
  const lz = THREE.MathUtils.lerp(z0, z1, t);

  const y = eaveY + (topY - eaveY) * Math.pow(1 - v, sagExp) + cornerLift * sLift * vLift;
  return out.set(cx + lx, y, cz + lz);
}

/**
 * Build a curved polygonal (octagonal) pagoda roof / eave skirt with soaring
 * upturned corners, curved hip ridges, ridge beasts, barrel ribs, wadang discs,
 * and underside soffit. Returns the 8 corner tip positions for wind bells!
 */
export function addCurvedPolyRoof(batcher, inst, spec) {
  const {
    sides = 8,
    uSegs = 8,
    vSegs = 10,
    thickness = 0.52,
    hipHeight = 0.65,
    hipWidth = 0.36,
    tileSpacing = 1.45,
    beastCount = 4,
    addWadang = true,
    occluder = true,
    uvTileScale = 0.16,
  } = spec;

  const topPos = [], topUv = [];
  const botPos = [], botUv = [];
  const fasPos = [], fasUv = [];
  const ribPos = [], ribUv = [];

  const chordLen = 2 * spec.eaveRadius * Math.sin(Math.PI / sides);
  const slopeLen = Math.hypot(spec.eaveRadius - (spec.topRadius || 0), spec.topY - spec.eaveY);

  for (let f = 0; f < sides; f++) {
    const grid = [];
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const row = [];
      for (let i = 0; i <= uSegs; i++) {
        const u = -1 + (2 * i) / uSegs;
        row.push(evalPolyRoofPoint(spec, f, u, v, new THREE.Vector3()));
      }
      grid.push(row);
    }

    for (let j = 0; j < vSegs; j++) {
      const v0 = j / vSegs, v1 = (j + 1) / vSegs;
      for (let i = 0; i < uSegs; i++) {
        const u0 = i / uSegs, u1 = (i + 1) / uSegs;
        const p00 = grid[j][i], p10 = grid[j][i + 1], p11 = grid[j + 1][i + 1], p01 = grid[j + 1][i];
        const su0 = u0 * chordLen * uvTileScale, su1 = u1 * chordLen * uvTileScale;
        const sv0 = v0 * slopeLen * uvTileScale, sv1 = v1 * slopeLen * uvTileScale;
        // Angle increases CW in (X,Z) looking from +Y -> outward normal is (p10-p00) x (p01-p00)
        // Check: a0=0 (+X), a1=pi/4 (+X,+Z): p10-p00 is (+Z,-X), p01-p00 is (+X,-Y) -> cross is (+Y, +X, +Z)!
        pushQuad(topPos, topUv, p00, p10, p11, p01, su0, sv0, su1, sv0, su1, sv1, su0, sv1);

        _v0.copy(p00).y -= thickness;
        _v1.copy(p10).y -= thickness;
        _v2.copy(p11).y -= thickness;
        _v3.copy(p01).y -= thickness;
        pushQuad(botPos, botUv, _v0, _v3, _v2, _v1, su0, sv0, su0, sv1, su1, sv1, su1, sv0);
      }
    }

    // Eave fascia
    for (let i = 0; i < uSegs; i++) {
      const a = grid[vSegs][i], b = grid[vSegs][i + 1];
      _v0.copy(a).y -= thickness;
      _v1.copy(b).y -= thickness;
      pushQuad(fasPos, fasUv, a, b, _v1, _v0, i / uSegs, 1, (i + 1) / uSegs, 1, (i + 1) / uSegs, 0, i / uSegs, 0);
    }

    // Barrel tile ribs + wadang caps
    const ribCount = Math.max(4, Math.floor(chordLen / tileSpacing));
    const ribHalfW = 0.16, ribH = 0.18;
    for (let r = 1; r < ribCount; r++) {
      const u = -1 + (2 * r) / ribCount;
      if (Math.abs(u) > 0.94) continue;
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        pts.push(evalPolyRoofPoint(spec, f, u, 0.08 + 0.92 * (k / 5), new THREE.Vector3()));
      }
      const right = new THREE.Vector3(), dir = new THREE.Vector3();
      for (let k = 0; k < 5; k++) {
        const p0 = pts[k], p1 = pts[k + 1];
        dir.subVectors(p1, p0).normalize();
        right.crossVectors(_up, dir).normalize();
        const l0 = _v0.copy(p0).addScaledVector(right, -ribHalfW);
        const t0 = _v1.copy(p0).setY(p0.y + ribH);
        const r0 = _v2.copy(p0).addScaledVector(right, ribHalfW);
        const l1 = _v3.copy(p1).addScaledVector(right, -ribHalfW);
        const t1 = _t1.copy(p1).setY(p1.y + ribH);
        const r1 = _t2.copy(p1).addScaledVector(right, ribHalfW);
        pushQuad(ribPos, ribUv, l0, l1, t1, t0, 0, k, 0, k + 1, 0.5, k + 1, 0.5, k);
        pushQuad(ribPos, ribUv, t0, t1, r1, r0, 0.5, k, 0.5, k + 1, 1, k + 1, 1, k);
      }
      if (addWadang && inst) {
        const tip = evalPolyRoofPoint(spec, f, u, 1.0, _v0);
        const prev = evalPolyRoofPoint(spec, f, u, 0.88, _v1);
        _t1.subVectors(tip, prev).normalize();
        _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _t1);
        _s.set(0.65, 0.65, 0.65);
        _v2.copy(tip).addScaledVector(_up, 0.06);
        _m.compose(_v2, _q, _s);
        inst.add('wadang', _m);
      }
    }
  }

  const makeGeo = (p, u) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.computeVertexNormals();
    return g;
  };
  const gTop = makeGeo(topPos, topUv);
  batcher.add('roofTile', gTop, null, { occluder, castShadow: true, receiveShadow: true });
  gTop.dispose();

  const gBot = makeGeo(botPos, botUv);
  batcher.add('timberDark', gBot, null, { occluder: false, castShadow: false, receiveShadow: true });
  gBot.dispose();

  const gFas = makeGeo(fasPos, fasUv);
  batcher.add('roofRidge', gFas, null, { occluder: false, castShadow: true, receiveShadow: true });
  gFas.dispose();

  if (ribPos.length) {
    const gRib = makeGeo(ribPos, ribUv);
    batcher.add('roofRidge', gRib, null, { occluder: false, castShadow: false, receiveShadow: true });
    gRib.dispose();
  }

  // Curved octagonal hip ridges + ridge beasts + corner wind-bell anchor tips
  const corners = [];
  for (let f = 0; f < sides; f++) {
    const hipPts = [];
    for (let k = 0; k <= 10; k++) {
      hipPts.push(evalPolyRoofPoint(spec, f, -1, k / 10, new THREE.Vector3()));
    }
    const gHip = buildSweptRidgeGeo(hipPts, hipWidth, hipHeight);
    batcher.add('roofRidge', gHip, null, { occluder: false, castShadow: true, receiveShadow: true });
    gHip.dispose();

    const tip = hipPts[hipPts.length - 1].clone();
    const prev = hipPts[hipPts.length - 2];
    const dir = tip.clone().sub(prev).normalize();
    corners.push(tip.clone().addScaledVector(dir, -0.28).add(new THREE.Vector3(0, -thickness - 0.1, 0)));

    if (beastCount > 0 && inst) {
      for (let b = 0; b < beastCount; b++) {
        const frac = 0.62 + (b / Math.max(1, beastCount - 1)) * 0.30;
        const p = evalPolyRoofPoint(spec, f, -1, frac, _v0);
        const pNext = evalPolyRoofPoint(spec, f, -1, Math.min(1, frac + 0.04), _v1);
        _t1.subVectors(pNext, p);
        const yaw = Math.atan2(_t1.x, _t1.z);
        const sc = 0.58 + (b === beastCount - 1 ? 0.18 : 0.06);
        inst.addTRS('ridgeBeast', p.x, p.y + hipHeight * 0.9, p.z, 0, yaw, 0, sc, sc, sc);
      }
    }
  }

  return corners;
}
