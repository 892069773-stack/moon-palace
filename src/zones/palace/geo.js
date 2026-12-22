// ============================================================================
//  src/zones/palace/geo.js — Geometry normalization, per-material batching,
//  and InstancedMesh collection for 广寒宫 (ultra-low draw calls).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/**
 * Normalize any BufferGeometry into a merge-safe non-indexed geometry with
 * consistent attributes: position, normal, uv.
 */
export function normalizeGeo(src) {
  let g = src.index ? src.toNonIndexed() : src.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  g.clearGroups();
  return g;
}

/**
 * Create a BoxGeometry with world-scale planar UVs so stone/wood/tile textures
 * have uniform texel density regardless of box dimensions.
 */
export function makeScaledBox(w, h, d, uvScale = 0.12) {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (ny > nx && ny > nz) {
      uv.setXY(i, x * uvScale, z * uvScale);
    } else if (nx > nz) {
      uv.setXY(i, z * uvScale, y * uvScale);
    } else {
      uv.setXY(i, x * uvScale, y * uvScale);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * Compose a transform Matrix4 from position, Euler rotation, and scale.
 */
export function composeMatrix(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _p.set(x, y, z);
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

/**
 * Build a solid prism from a 2D polygon footprint (CCW in XZ) extruded vertically
 * between y0 and y1, with clean world-scaled UVs and crisp flat normals.
 */
export function makeExtrudedPoly(ptsXZ, y0, y1, uvScale = 0.1) {
  const n = ptsXZ.length;
  const positions = [];
  const uvs = [];

  // Side walls (2 triangles per edge)
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ptsXZ[i];
    const [x1, z1] = ptsXZ[(i + 1) % n];
    const len = Math.hypot(x1 - x0, z1 - z0);
    // Outward winding for CCW in XZ when looking down (+Y up):
    // Wait: in Three.js (+X right, +Y up, +Z toward viewer),
    // if pts go CCW in (x, -z) i.e. standard math angle increasing -> x=cos, z=-sin
    // Let's keep explicit outward check via signed area in XZ!
    positions.push(
      x0, y0, z0,  x1, y0, z1,  x1, y1, z1,
      x0, y0, z0,  x1, y1, z1,  x0, y1, z0
    );
    uvs.push(
      0, y0 * uvScale,  len * uvScale, y0 * uvScale,  len * uvScale, y1 * uvScale,
      0, y0 * uvScale,  len * uvScale, y1 * uvScale,  0, y1 * uvScale
    );
  }

  // Fan triangulation for convex top & bottom caps
  const cx = ptsXZ.reduce((a, p) => a + p[0], 0) / n;
  const cz = ptsXZ.reduce((a, p) => a + p[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ptsXZ[i];
    const [x1, z1] = ptsXZ[(i + 1) % n];
    // Top cap (+Y normal)
    positions.push(cx, y1, cz,  x0, y1, z0,  x1, y1, z1);
    uvs.push(cx * uvScale, cz * uvScale, x0 * uvScale, z0 * uvScale, x1 * uvScale, z1 * uvScale);
    // Bottom cap (-Y normal)
    positions.push(cx, y0, cz,  x1, y0, z1,  x0, y0, z0);
    uvs.push(cx * uvScale, cz * uvScale, x1 * uvScale, z1 * uvScale, x0 * uvScale, z0 * uvScale);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Helper to create a regular polygon point list (ordered for outward normals
 * in makeExtrudedPoly: clockwise in (x, z), i.e. CCW when viewed from +Y).
 */
export function regularPolyXZ(sides, radius, angleOffset = 0, cx = 0, cz = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = angleOffset - (i / sides) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
  }
  return pts;
}

/**
 * GeometryBatcher collects geometries bucketed by (materialKey, flags) and
 * emits ONE merged THREE.Mesh per bucket. Keeps draw calls tiny!
 */
export class GeometryBatcher {
  constructor(materials) {
    this.materials = materials;
    this.buckets = new Map();
  }

  add(matKey, geo, transform = null, opts = {}) {
    const { occluder = false, castShadow = true, receiveShadow = true } = opts;
    // Shadows are static (baked once at boot), so unify castShadow/receiveShadow into ONE
    // merged draw per material (keeping occluder unified on solid architectural materials)!
    const unifiedOcc =
      matKey === 'marble' ||
      matKey === 'marbleShadow' ||
      matKey === 'roofTile' ||
      matKey === 'roofRidge' ||
      matKey === 'plaster' ||
      matKey === 'timberDark';
    const occFlag = unifiedOcc ? 1 : (occluder ? 1 : 0);
    const key = `${matKey}|${occFlag}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { matKey, occluder: Boolean(occluder), castShadow: Boolean(castShadow), receiveShadow: Boolean(receiveShadow), geos: [] };
      this.buckets.set(key, bucket);
    } else {
      if (occluder) bucket.occluder = true;
      if (castShadow) bucket.castShadow = true;
      if (receiveShadow) bucket.receiveShadow = true;
    }
    const g = normalizeGeo(geo);
    if (transform) {
      if (transform instanceof THREE.Matrix4) {
        g.applyMatrix4(transform);
      } else {
        const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = transform;
        _p.set(x, y, z);
        _e.set(rx, ry, rz, 'YXZ');
        _q.setFromEuler(_e);
        _s.set(sx, sy, sz);
        _m.compose(_p, _q, _s);
        g.applyMatrix4(_m);
      }
    }
    bucket.geos.push(g);
  }

  addBox(matKey, w, h, d, x, y, z, opts = {}, rot = null, uvScale = 0.12) {
    const g = makeScaledBox(w, h, d, uvScale);
    const t = rot ? { x, y, z, ...rot } : { x, y, z };
    this.add(matKey, g, t, opts);
    g.dispose();
  }

  build(targetGroup, namePrefix = 'palace') {
    const meshes = [];
    for (const [, b] of this.buckets) {
      if (!b.geos.length) continue;
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mat = this.materials[b.matKey];
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${namePrefix}_${b.matKey}${b.occluder ? '_occ' : ''}`;
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      if (b.occluder) mesh.userData.occluder = true;
      if (mat?.userData?.patina) mesh.userData.patina = mat.userData.patina;
      targetGroup.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

/**
 * InstanceCollector accumulates transform matrices for repeated architectural
 * parts (columns, dougong brackets, marble posts, tiles, ridge beasts, bells).
 */
export class InstanceCollector {
  constructor() {
    this.groups = new Map();
  }

  register(key, geo, mat, opts = {}) {
    if (this.groups.has(key)) return;
    this.groups.set(key, {
      geo: normalizeGeo(geo),
      mat,
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
      occluder: opts.occluder ?? false,
      matrices: [],
    });
  }

  add(key, matrix) {
    const grp = this.groups.get(key);
    if (!grp) throw new Error(`InstanceCollector: unknown key ${key}`);
    grp.matrices.push(matrix.clone());
  }

  addTRS(key, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.add(key, composeMatrix(x, y, z, rx, ry, rz, sx, sy, sz));
  }

  /**
   * Build InstancedMeshes, automatically swapping any registered key that has a
   * matching V2 Blender-authored GLB in `v2Map` (`key -> { assetName, role, heroFilter? }`)!
   * When `heroFilter(x, y, z)` is provided, foreground hero instances receive the
   * full sculpted Blender V2 GLB while far-complex instances use the lean procedural
   * LOD prototype — cutting triangle load ~5× while keeping 100% hero fidelity
   * AND enabling tight bounding-sphere frustum culling!
   */
  build(targetGroup, v2 = null, v2Map = null, batcher = null) {
    const result = {};
    for (const [key, grp] of this.groups) {
      const count = grp.matrices.length;
      if (count === 0) {
        grp.geo.dispose();
        continue;
      }
      const mapping = v2 && v2Map ? v2Map[key] : null;
      // Static tiny repeated boxes (like underside rafters) can merge directly into batcher (-1 draw!)
      if (mapping && mapping.mergeAllIntoBatcher && batcher) {
        for (let i = 0; i < count; i++) {
          batcher.add(mapping.batchMatKey, grp.geo, grp.matrices[i], {
            occluder: grp.occluder,
            castShadow: grp.castShadow,
            receiveShadow: grp.receiveShadow,
          });
        }
        grp.geo.dispose();
        continue;
      }
      if (mapping && mapping.assetName && v2.has(mapping.assetName)) {
        if (typeof mapping.heroFilter === 'function') {
          const heroMats = [];
          const farMats = [];
          for (let i = 0; i < count; i++) {
            const m = grp.matrices[i];
            const te = m.elements;
            if (mapping.heroFilter(te[12], te[13], te[14])) heroMats.push(m);
            else farMats.push(m);
          }
          if (heroMats.length > 0) {
            const instGrp = v2.addInstanced(targetGroup, mapping.assetName, heroMats, mapping.role, {
              castShadow: grp.castShadow,
              receiveShadow: grp.receiveShadow,
              occluder: grp.occluder,
            });
            if (instGrp) result[key] = instGrp;
          }
          if (farMats.length > 0) {
            if (batcher && mapping.batchMatKey) {
              // V4: Bake lean static far-LOD instances straight into shared GeometryBatcher (-10 draw calls!)
              for (let i = 0; i < farMats.length; i++) {
                batcher.add(mapping.batchMatKey, grp.geo, farMats[i], {
                  occluder: grp.occluder,
                  castShadow: grp.castShadow,
                  receiveShadow: grp.receiveShadow,
                });
              }
              grp.geo.dispose();
            } else {
              const farMesh = new THREE.InstancedMesh(grp.geo, grp.mat, farMats.length);
              farMesh.name = `palace_lod_${key}`;
              farMesh.castShadow = grp.castShadow;
              farMesh.receiveShadow = grp.receiveShadow;
              if (grp.occluder) farMesh.userData.occluder = true;
              if (grp.mat?.userData?.patina) farMesh.userData.patina = grp.mat.userData.patina;
              for (let i = 0; i < farMats.length; i++) farMesh.setMatrixAt(i, farMats[i]);
              farMesh.instanceMatrix.needsUpdate = true;
              farMesh.computeBoundingBox();
              farMesh.computeBoundingSphere();
              targetGroup.add(farMesh);
              result[`${key}_lod`] = farMesh;
            }
          } else {
            grp.geo.dispose();
          }
          continue;
        }
        const instGrp = v2.addInstanced(targetGroup, mapping.assetName, grp.matrices, mapping.role, {
          castShadow: grp.castShadow,
          receiveShadow: grp.receiveShadow,
          occluder: grp.occluder,
        });
        grp.geo.dispose();
        if (instGrp) {
          result[key] = instGrp;
          continue;
        }
      }
      const inst = new THREE.InstancedMesh(grp.geo, grp.mat, count);
      inst.name = `palace_inst_${key}`;
      if (grp.mat?.userData?.patina) inst.userData.patina = grp.mat.userData.patina;
      for (let i = 0; i < count; i++) {
        inst.setMatrixAt(i, grp.matrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = grp.castShadow;
      inst.receiveShadow = grp.receiveShadow;
      if (grp.occluder) inst.userData.occluder = true;
      inst.computeBoundingSphere();
      targetGroup.add(inst);
      result[key] = inst;
    }
    this.groups.clear();
    return result;
  }
}

/**
 * Merge a list of local sub-geometries (with optional transforms) into a single
 * reusable prototype BufferGeometry (e.g. one dougong bracket, one column capital).
 */
export function mergeParts(parts) {
  const normalized = [];
  for (const p of parts) {
    const g = normalizeGeo(p.geo);
    if (p.m) {
      g.applyMatrix4(p.m);
    } else if (p.t) {
      const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = p.t;
      g.applyMatrix4(composeMatrix(x, y, z, rx, ry, rz, sx, sy, sz));
    }
    normalized.push(g);
    if (p.dispose !== false) p.geo.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}
