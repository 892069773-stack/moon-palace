// ============================================================================
//  Geometry Merging & Sculpting Helpers (owner: @stairs)
//  Ensures every BufferGeometry has matching attributes before merging so
//  BufferGeometryUtils.mergeGeometries never fails or leaks draw calls.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Normalize a BufferGeometry into non-indexed form with position, normal, uv,
 * and optional vertex color (RGB) filled to `color` (default white).
 */
export function prepGeometry(geom, { color = null, includeColor = false } = {}) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();

  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    const uvs = new Float32Array(count * 2);
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    for (let i = 0; i < count; i++) {
      const nx = Math.abs(nrm.getX(i));
      const ny = Math.abs(nrm.getY(i));
      const nz = Math.abs(nrm.getZ(i));
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (ny >= nx && ny >= nz) {
        uvs[i * 2] = px * 0.25;
        uvs[i * 2 + 1] = pz * 0.25;
      } else if (nx >= nz) {
        uvs[i * 2] = pz * 0.25;
        uvs[i * 2 + 1] = py * 0.25;
      } else {
        uvs[i * 2] = px * 0.25;
        uvs[i * 2 + 1] = py * 0.25;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  if (includeColor) {
    if (!g.getAttribute('color')) {
      const c = color ? new THREE.Color(color) : new THREE.Color(1, 1, 1);
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    } else if (color) {
      const c = new THREE.Color(color);
      const colAttr = g.getAttribute('color');
      for (let i = 0; i < count; i++) {
        colAttr.setXYZ(i, colAttr.getX(i) * c.r, colAttr.getY(i) * c.g, colAttr.getZ(i) * c.b);
      }
    }
  } else if (g.getAttribute('color')) {
    g.deleteAttribute('color');
  }

  // Strip any stray attributes (tangent, etc.)
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && (!includeColor || name !== 'color')) {
      g.deleteAttribute(name);
    }
  }
  return g;
}

/**
 * Safely merge an array of BufferGeometries, disposing temporaries.
 */
export function mergeSafe(geoms, { includeColor = false } = {}) {
  const prepped = [];
  for (let i = 0; i < geoms.length; i++) {
    if (!geoms[i]) continue;
    prepped.push(prepGeometry(geoms[i], { includeColor }));
    geoms[i].dispose();
  }
  if (prepped.length === 0) return new THREE.BufferGeometry();
  const merged = mergeGeometries(prepped, false);
  for (const p of prepped) p.dispose();
  return merged;
}

/**
 * Create a transformed box geometry helper.
 */
export function makeBox(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = [1, 1, 1]) {
  const g = new THREE.BoxGeometry(w, h, d, segs[0], segs[1], segs[2]);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/**
 * Create a tapered cylinder between two 3D points (great for limbs, struts, curls).
 */
export function makeLimbBetween(pA, pB, rA, rB, radialSegs = 8, heightSegs = 1, openEnded = false) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-4) return new THREE.SphereGeometry(Math.max(rA, rB), Math.max(4, radialSegs), 4);
  const g = new THREE.CylinderGeometry(rB, rA, len, radialSegs, heightSegs, openEnded);
  const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/**
 * Build a curved East Asian hipped roof surface (庑殿顶) with true sagging catenary
 * eaves and upturned 翼角 corner tips — never a straight cone or pyramid!
 */
export function makeCurvedStoneRoof({
  width,
  depth,
  height,
  ridgeWidth,
  eaveFlare = 0.28,
  cornerLift = 0.7,
  segsU = 18,
  segsV = 10,
}) {
  const geoms = [];
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const halfR = ridgeWidth * 0.5;

  // Build roof as a dense parametric grid over (u in [-1,1], v in [-1,1])
  // with smooth hip profile + catenary concave sag + upturned corner tips.
  const nx = segsU;
  const nz = segsV;
  const positions = [];
  const uvs = [];
  const indices = [];

  const evalRoof = (u, v) => {
    const au = Math.abs(u);
    const av = Math.abs(v);
    // Distance from central ridge segment: x in [-halfR, halfR], z = 0
    const xBase = u * halfW;
    const zBase = v * halfD;
    // Normalized hip parameter s in [0 (on ridge), 1 (on outer eave)]
    const sx = halfW > halfR ? Math.max(0, (Math.abs(xBase) - halfR) / (halfW - halfR)) : 0;
    const sz = av;
    const s = Math.min(1, Math.max(sx, sz));

    // Classic concave East Asian roof curve (举折): steep near ridge, gentle sweep at eaves
    const curve = Math.pow(1 - s, 1.55);
    // Upturned 翼角 corner sweep strongest where both |u| and |v| approach 1
    const cornerFactor = Math.pow(au, 3.0) * Math.pow(av, 2.2);
    const y = height * curve + cornerLift * cornerFactor;

    // Slight flare outward at the eave corners
    const flare = 1 + eaveFlare * 0.14 * cornerFactor;
    return [xBase * flare, y, zBase * flare];
  };

  for (let iz = 0; iz <= nz; iz++) {
    const v = -1 + (2 * iz) / nz;
    for (let ix = 0; ix <= nx; ix++) {
      const u = -1 + (2 * ix) / nx;
      const [x, y, z] = evalRoof(u, v);
      positions.push(x, y, z);
      uvs.push(ix / nx * (width * 0.3), iz / nz * (depth * 0.3));
    }
  }

  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Add solid thickness underside (offset down by 0.45m) so roof looks carved from thick stone
  const topVertCount = positions.length / 3;
  const thick = 0.48;
  for (let i = 0; i < topVertCount; i++) {
    positions.push(positions[i * 3], positions[i * 3 + 1] - thick, positions[i * 3 + 2]);
    uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
  }
  // Underside triangles (reversed winding)
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = topVertCount + iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Stitch perimeter fascia border
  const stitchEdge = (ring) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const t0 = ring[i];
      const t1 = ring[i + 1];
      const b0 = t0 + topVertCount;
      const b1 = t1 + topVertCount;
      indices.push(t0, b0, t1, t1, b0, b1);
    }
  };
  const north = [], south = [], west = [], east = [];
  for (let ix = 0; ix <= nx; ix++) north.push(ix);
  for (let ix = nx; ix >= 0; ix--) south.push(nz * stride + ix);
  for (let iz = nz; iz >= 0; iz--) west.push(iz * stride);
  for (let iz = 0; iz <= nz; iz++) east.push(iz * stride + nx);
  stitchEdge(north);
  stitchEdge(east);
  stitchEdge(south);
  stitchEdge(west);

  const roofSurf = new THREE.BufferGeometry();
  roofSurf.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roofSurf.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roofSurf.setIndex(indices);
  roofSurf.computeVertexNormals();
  geoms.push(roofSurf);

  // Carved stone tile ribs (筒瓦) running down north/south slopes
  const ribCount = Math.max(8, Math.round(width / 0.95));
  for (let i = 1; i < ribCount; i++) {
    const u = -0.94 + (1.88 * i) / ribCount;
    for (const side of [-1, 1]) {
      const p0 = evalRoof(u, side * 0.06);
      const p1 = evalRoof(u, side * 0.98);
      const rib = makeLimbBetween(
        new THREE.Vector3(p0[0], p0[1] + 0.08, p0[2]),
        new THREE.Vector3(p1[0], p1[1] + 0.08, p1[2]),
        0.09,
        0.11,
        5,
        1
      );
      geoms.push(rib);
    }
  }

  // Main ridge beam (正脊) + upturned Chiwen finials (鸱吻)
  geoms.push(makeBox(ridgeWidth + 0.6, 0.72, 0.56, 0, height + 0.3, 0));
  for (const s of [-1, 1]) {
    geoms.push(makeBox(0.55, 1.35, 0.62, s * (halfR + 0.15), height + 0.9, 0, 0, 0, -s * 0.18));
    geoms.push(makeBox(0.75, 0.45, 0.55, s * (halfR - 0.15), height + 1.45, 0, 0, 0, s * 0.25));
  }

  // 4 Hip ridges (垂脊) from ridge ends down to corner tips
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const rEnd = new THREE.Vector3(sx * halfR, height + 0.2, 0);
      const cTip = evalRoof(sx, sz);
      const midU = sx * (halfR / halfW + (1 - halfR / halfW) * 0.55);
      const midPt = evalRoof(midU, sz * 0.55);
      const mVec = new THREE.Vector3(midPt[0], midPt[1] + 0.18, midPt[2]);
      const cVec = new THREE.Vector3(cTip[0], cTip[1] + 0.18, cTip[2]);
      geoms.push(makeLimbBetween(rEnd, mVec, 0.22, 0.2, 5, 1));
      geoms.push(makeLimbBetween(mVec, cVec, 0.2, 0.16, 5, 1));
    }
  }

  return mergeSafe(geoms);
}
