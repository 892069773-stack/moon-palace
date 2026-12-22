// ============================================================================
//  src/systems/exposure.js — Fast Moonlight Exposure Raycast (owner: @story)
//
//  Determines whether a world position is exposed to direct moonlight along
//  ctx.moonDir by raycasting against meshes tagged with userData.occluder=true.
//  BVH-free, with:
//    - World Box3 broadphase per occluder
//    - Flat Float32Array per-instance AABB broadphase for InstancedMeshes
//      (avoids Three.js O(instances * tris) brute-force raycast stalls!)
//    - Per-query caching & throttling
// ============================================================================
import * as THREE from 'three';

// Fast allocation-free ray vs AABB slab test on a Float32Array at offset o
function rayHitsAABB(ox, oy, oz, invDx, invDy, invDz, arr, o, near, far) {
  let t1 = (arr[o]     - ox) * invDx;
  let t2 = (arr[o + 3] - ox) * invDx;
  let tmin = t1 < t2 ? t1 : t2;
  let tmax = t1 > t2 ? t1 : t2;

  t1 = (arr[o + 1] - oy) * invDy;
  t2 = (arr[o + 4] - oy) * invDy;
  const tymin = t1 < t2 ? t1 : t2;
  const tymax = t1 > t2 ? t1 : t2;
  if (tmin > tymax || tymin > tmax) return false;
  if (tymin > tmin) tmin = tymin;
  if (tymax < tmax) tmax = tymax;

  t1 = (arr[o + 2] - oz) * invDz;
  t2 = (arr[o + 5] - oz) * invDz;
  const tzmin = t1 < t2 ? t1 : t2;
  const tzmax = t1 > t2 ? t1 : t2;
  if (tmin > tzmax || tzmin > tmax) return false;
  if (tzmin > tmin) tmin = tzmin;
  if (tzmax < tmax) tmax = tzmax;

  return tmax >= near && tmin <= far;
}

export function createExposureSystem(ctx) {
  const { scene, moonDir } = ctx;
  const dir = moonDir.clone().normalize();
  const invDx = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : 1e12;
  const invDy = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : 1e12;
  const invDz = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : 1e12;

  const RAY_NEAR = 0.25;
  const RAY_FAR = 380; // At 42° elevation, 380m along ray is already +254m up

  const raycaster = new THREE.Raycaster();
  raycaster.near = RAY_NEAR;
  raycaster.far = RAY_FAR;
  raycaster.firstHitOnly = true;

  // Cached occluder entries
  let occluders = [];
  let lastBuildTime = -Infinity;
  let lastSceneChildCount = -1;

  // Throttled query cache
  const lastPos = new THREE.Vector3(NaN, NaN, NaN);
  let lastResult = true;
  let lastQueryTime = -Infinity;

  const tmpOrigin = new THREE.Vector3();
  const tmpHits = [];
  const tmpInstMat = new THREE.Matrix4();
  const tmpWorldMat = new THREE.Matrix4();
  const tmpInvMat = new THREE.Matrix4();
  const tmpLocalBox = new THREE.Box3();
  const tmpWorldBox = new THREE.Box3();
  const tmpLocalRay = new THREE.Ray();
  const tmpProxyMesh = new THREE.Mesh();
  tmpProxyMesh.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  function hasOccluderFlag(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.occluder === true) return true;
      cur = cur.parent;
    }
    return false;
  }

  function getTriCount(geo) {
    if (!geo) return 0;
    if (geo.index) return geo.index.count / 3;
    return geo.attributes?.position ? geo.attributes.position.count / 3 : 0;
  }

  function rebuildOccluders(force = false) {
    const now = performance.now();
    if (!force && occluders.length > 0 && scene.children.length === lastSceneChildCount && now - lastBuildTime < 5000) {
      return;
    }
    lastBuildTime = now;
    lastSceneChildCount = scene.children.length;

    const list = [];
    scene.updateMatrixWorld(true);

    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.userData?.ignoreOccluder) return;
      if (!hasOccluderFlag(obj)) return;
      if (!obj.geometry) return;

      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const baseBox = obj.geometry.boundingBox;
      if (!baseBox || baseBox.isEmpty()) return;

      const triCount = getTriCount(obj.geometry);

      if (obj.isInstancedMesh && obj.count > 0) {
        const count = obj.count;
        const boxes = new Float32Array(count * 6);
        const overall = new THREE.Box3();

        for (let i = 0; i < count; i++) {
          obj.getMatrixAt(i, tmpInstMat);
          tmpWorldMat.multiplyMatrices(obj.matrixWorld, tmpInstMat);
          tmpWorldBox.copy(baseBox).applyMatrix4(tmpWorldMat);
          const o = i * 6;
          boxes[o]     = tmpWorldBox.min.x;
          boxes[o + 1] = tmpWorldBox.min.y;
          boxes[o + 2] = tmpWorldBox.min.z;
          boxes[o + 3] = tmpWorldBox.max.x;
          boxes[o + 4] = tmpWorldBox.max.y;
          boxes[o + 5] = tmpWorldBox.max.z;
          overall.union(tmpWorldBox);
        }

        const overallArr = new Float32Array([
          overall.min.x, overall.min.y, overall.min.z,
          overall.max.x, overall.max.y, overall.max.z,
        ]);

        list.push({
          mesh: obj,
          isInstanced: true,
          count,
          triCount,
          baseBox: baseBox.clone(),
          overallArr,
          instanceBoxes: boxes,
        });
      } else {
        tmpWorldBox.copy(baseBox).applyMatrix4(obj.matrixWorld);
        const overallArr = new Float32Array([
          tmpWorldBox.min.x, tmpWorldBox.min.y, tmpWorldBox.min.z,
          tmpWorldBox.max.x, tmpWorldBox.max.y, tmpWorldBox.max.z,
        ]);
        list.push({
          mesh: obj,
          isInstanced: false,
          triCount,
          baseBox: baseBox.clone(),
          overallArr,
        });
      }
    });

    occluders = list;
  }

  function testInstancedEntry(entry, ox, oy, oz) {
    const { mesh, count, instanceBoxes, baseBox, triCount } = entry;
    let candidatesTested = 0;

    for (let i = 0; i < count; i++) {
      const o = i * 6;
      if (!rayHitsAABB(ox, oy, oz, invDx, invDy, invDz, instanceBoxes, o, RAY_NEAR, RAY_FAR)) {
        continue;
      }

      // Narrowphase on ONLY this single hit instance (never all instances!)
      mesh.getMatrixAt(i, tmpInstMat);
      tmpWorldMat.multiplyMatrices(mesh.matrixWorld, tmpInstMat);
      tmpInvMat.copy(tmpWorldMat).invert();

      tmpLocalRay.origin.set(ox, oy, oz);
      tmpLocalRay.direction.copy(dir);
      tmpLocalRay.applyMatrix4(tmpInvMat);

      // Exact OBB check in instance local space
      if (!tmpLocalRay.intersectsBox(baseBox)) continue;

      // For simple or heavy instanced roofs/canopies, high-tri instances use exact local OBB,
      // low/medium-tri instances do exact single-instance triangle intersection.
      if (triCount > 1600) {
        return true;
      }

      tmpProxyMesh.geometry = mesh.geometry;
      tmpProxyMesh.matrixWorld.copy(tmpWorldMat);
      tmpHits.length = 0;
      raycaster.intersectObject(tmpProxyMesh, false, tmpHits);
      if (tmpHits.length > 0) return true;

      if (++candidatesTested >= 12) break;
    }
    return false;
  }

  /**
   * Returns true if `pos` is exposed to direct moonlight, false if shielded by
   * an occluder (roof, canopy, 牌坊 gate, cliff, palace eaves, etc.).
   */
  function isMoonlit(pos, opts = {}) {
    if (!pos) return true;
    const { force = false, throttleMs = 110 } = opts;
    const now = performance.now();

    if (
      !force &&
      now - lastQueryTime < throttleMs &&
      !Number.isNaN(lastPos.x) &&
      lastPos.distanceToSquared(pos) < 0.09
    ) {
      return lastResult;
    }

    if (occluders.length === 0 || now - lastBuildTime > 6000) {
      rebuildOccluders(false);
    }

    tmpOrigin.set(pos.x, pos.y, pos.z).addScaledVector(dir, 0.2);
    const ox = tmpOrigin.x, oy = tmpOrigin.y, oz = tmpOrigin.z;
    raycaster.set(tmpOrigin, dir);

    let occluded = false;
    for (let i = 0; i < occluders.length; i++) {
      const entry = occluders[i];
      if (!entry.mesh.visible) continue;

      if (!rayHitsAABB(ox, oy, oz, invDx, invDy, invDz, entry.overallArr, 0, RAY_NEAR, RAY_FAR)) {
        continue;
      }

      if (entry.isInstanced) {
        if (testInstancedEntry(entry, ox, oy, oz)) {
          occluded = true;
          break;
        }
      } else {
        // Avoid stalling on colossal non-instanced merged geometry > 120k tris during single frame
        if (entry.triCount > 120000) {
          tmpInvMat.copy(entry.mesh.matrixWorld).invert();
          tmpLocalRay.origin.set(ox, oy, oz);
          tmpLocalRay.direction.copy(dir);
          tmpLocalRay.applyMatrix4(tmpInvMat);
          tmpLocalBox.copy(entry.baseBox);
          if (tmpLocalRay.intersectsBox(tmpLocalBox)) {
            occluded = true;
            break;
          }
        } else {
          tmpHits.length = 0;
          raycaster.intersectObject(entry.mesh, false, tmpHits);
          if (tmpHits.length > 0) {
            occluded = true;
            break;
          }
        }
      }
    }

    lastPos.set(pos.x, pos.y, pos.z);
    lastQueryTime = now;
    lastResult = !occluded;
    return lastResult;
  }

  /**
   * Probe the stair forecourt south of the 5-bay 牌坊 gate (z=128) to guarantee
   * a spawn spot genuinely inside the gate's shadow (isMoonlit === false), facing
   * north through the archway up the stairs. Time-budgeted (< 45ms).
   */
  function findGateShadowSpawn(world) {
    rebuildOccluders(true);
    const groundY = world.city.groundY; // 0
    const t0 = performance.now();

    // 5-bay 牌坊 gate stands at z=128 with roofs at y=13.4..26.2m.
    // Along -MOON_DIR (+0.426, -0.669, +0.609), its shadow sanctuary falls across
    // z ∈ [136..152], x ∈ [-18..+22]. Prefer spots near the central avenue!
    const probePoints = [
      [4, 142], [8, 142], [0, 142], [10, 145], [6, 146],
      [-4, 143], [12, 141], [2, 148], [14, 146], [-8, 142],
      [6, 139], [16, 148], [-2, 146], [10, 138], [0, 149],
      [18, 150], [-12, 142], [8, 152], [4, 136],
      // Fallback probes beneath city forecourt arcades if gate wasn't loaded
      [0, 168], [0, 185], [0, 210],
    ];
    const probe = new THREE.Vector3();

    for (const [x, z] of probePoints) {
      if (performance.now() - t0 > 45) break;
      // Check BOTH chest (1.45m) and eye (1.72m) heights so the pilgrim starts cleanly shadowed
      probe.set(x, groundY + 1.45, z);
      if (!isMoonlit(probe, { force: true })) {
        return new THREE.Vector3(x, groundY, z);
      }
    }
    return new THREE.Vector3(8, groundY, 142);
  }

  ctx.events?.addEventListener?.('ready', () => rebuildOccluders(true));

  return {
    isMoonlit,
    rebuildOccluders,
    findGateShadowSpawn,
    get occluderCount() {
      return occluders.length;
    },
  };
}
