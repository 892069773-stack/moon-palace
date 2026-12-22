// ============================================================================
//  src/zones/city/assets.js — V2 Blender GLB Asset Loader & Instancer for 晦城
//  Uses ctx.assets.load('city/<name>') (owner: @blender) when available, with
//  a seamless GLTFLoader fallback to /assets/city/<name>.glb and silent null
//  return if missing so procedural V1 fallback never breaks.
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { publicUrl } from '../../config/publicUrl.js';

const _localCache = new Map();
let _fallbackLoader = null;

function extractAssetRecord(scene) {
  scene.updateMatrixWorld(true);
  const meshes = [];
  const bbox = new THREE.Box3();
  const invRoot = scene.matrixWorld.clone().invert();

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const geo = obj.geometry.clone();
    // Bake node local->root transform directly into geometry so InstancedMesh matrices stay pure!
    const rel = invRoot.clone().multiply(obj.matrixWorld);
    if (!rel.equals(new THREE.Matrix4())) {
      geo.applyMatrix4(rel);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    if (geo.boundingBox) bbox.union(geo.boundingBox);

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat && mat.isMeshStandardMaterial) {
      // Ensure baked PBR maps read cleanly under night moonlight + GTAO + PMREM
      if (mat.aoMap && mat.aoMapIntensity == null) mat.aoMapIntensity = 0.92;
      if (mat.normalMap) mat.normalScale = new THREE.Vector2(1.2, 1.2);
      mat.envMapIntensity = 1.25;
      // Subtle ambient lantern bounce floor on non-emissive street props so dark timber/iron never crushes to #000!
      if (!mat.emissiveMap) {
        mat.emissive = new THREE.Color(0x151110);
        mat.emissiveIntensity = 0.18;
      }
      mat.needsUpdate = true;
    }
    meshes.push({
      name: obj.name || `mesh_${meshes.length}`,
      geometry: geo,
      material: mat,
    });
  });

  if (!meshes.length) return null;
  const size = new THREE.Vector3();
  bbox.getSize(size);
  return { scene, meshes, bbox, size };
}

/**
 * Loads `city/<assetName>` via ctx.assets (preferred) or direct GLTFLoader fallback.
 * Returns { scene, meshes:[{name, geometry, material}], bbox, size } or null.
 */
export async function loadCityAsset(ctx, assetName) {
  const key = `city/${assetName}`;
  if (_localCache.has(key)) return _localCache.get(key);

  const p = (async () => {
    // 1) Preferred shared pipeline: ctx.assets.load('city/<name>')
    if (ctx?.assets && typeof ctx.assets.load === 'function') {
      try {
        const res = await ctx.assets.load(key);
        if (res && res.meshes && res.meshes.length) {
          const bbox = res.bbox || new THREE.Box3();
          const size = new THREE.Vector3();
          bbox.getSize(size);
          return { ...res, bbox, size };
        }
      } catch {
        // Fall through to local loader
      }
    }

    // 2) Fallback while ctx.assets stub is active: load directly from /assets/city/<name>.glb
    try {
      if (!_fallbackLoader) _fallbackLoader = new GLTFLoader();
      const url = publicUrl(`assets/${key}.glb`);
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) return null;
      const gltf = await _fallbackLoader.loadAsync(url);
      return extractAssetRecord(gltf.scene);
    } catch {
      return null;
    }
  })();

  _localCache.set(key, p);
  return p;
}

/**
 * Loads a map of city assets concurrently. Missing assets resolve to null cleanly.
 */
export async function loadCityAssetBatch(ctx, names) {
  const entries = await Promise.all(
    names.map(async (n) => [n, await loadCityAsset(ctx, n)])
  );
  return Object.fromEntries(entries);
}

/**
 * Builds a Group of InstancedMeshes (one per sub-mesh of `asset`) with tight bounding spheres,
 * optional per-instance tinting, optional material override per sub-mesh name, and occluder tagging.
 */
export function buildInstancedCityAsset(asset, matrices, opts = {}) {
  if (!asset || !asset.meshes || !asset.meshes.length || !matrices || !matrices.length) return null;
  const {
    name = 'city_asset',
    castShadow = false,
    receiveShadow = true,
    occluder = false,
    materialTag = null,
    patina = null,
    colors = null,
    materialMap = null, // optional (submeshName, origMat) => THREE.Material
    extraAttributes = null, // optional (submeshName, geo) => void
    ambientLift = true,
  } = opts;

  const group = new THREE.Group();
  group.name = name;
  const n = matrices.length;

  for (let mi = 0; mi < asset.meshes.length; mi++) {
    const sub = asset.meshes[mi];
    const geo = extraAttributes ? sub.geometry.clone() : sub.geometry;
    if (extraAttributes) extraAttributes(sub.name, geo);

    let mat = sub.material;
    if (materialMap) {
      const mapped = materialMap(sub.name, mat);
      if (mapped) mat = mapped;
    } else if (ambientLift && mat && mat.isMeshStandardMaterial) {
      mat = mat.clone();
      if (mat.normalMap) mat.normalScale = new THREE.Vector2(1.2, 1.2);
      if (mat.aoMap) mat.aoMapIntensity = 0.88;
      mat.envMapIntensity = 1.25;
      if (!mat.emissiveMap) {
        mat.emissive = new THREE.Color(0x181412);
        mat.emissiveIntensity = 0.22;
      }
      mat.needsUpdate = true;
    }

    const im = new THREE.InstancedMesh(geo, mat, n);
    im.name = `${name}_${sub.name || mi}`;
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    if (occluder) im.userData.occluder = true;
    if (materialTag) im.userData.materialTag = materialTag;
    if (patina) {
      im.userData.patina = patina;
      if (mat && mat.userData && !mat.userData.patina) mat.userData.patina = patina;
    }

    for (let i = 0; i < n; i++) {
      im.setMatrixAt(i, matrices[i]);
      if (colors && colors[i]) im.setColorAt(i, colors[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  return group;
}
