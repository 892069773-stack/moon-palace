// ============================================================================
//  src/systems/models.js — Safe GLB / Tripo Model Loader (owner: @story)
//  Uses GLTFLoader + DRACOLoader (local decoder) + MeshoptDecoder.
//  Silently returns null when a model is absent (including Vite SPA HTML
//  fallback), auto-scales to targetHeight, and grounds cleanly on y = 0.
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { publicUrl } from '../config/publicUrl.js';

let sharedLoader = null;

function getLoader() {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  try {
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch {
    // Optional meshopt decoder
  }
  try {
    const draco = new DRACOLoader();
    // Point only to local files (never external CDN per PLAN.md rules)
    const devPath = '/node_modules/three/examples/jsm/libs/draco/gltf/';
    draco.setDecoderPath(import.meta.env?.DEV ? devPath : publicUrl('draco/'));
    loader.setDRACOLoader(draco);
  } catch {
    // Optional draco decoder
  }
  sharedLoader = loader;
  return loader;
}

function isValidGLB(buffer) {
  if (!buffer || buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  // Magic 'glTF' in little-endian = 0x46546C67
  return view.getUint32(0, true) === 0x46546c67;
}

/**
 * Attempt to load a GLB from public/models/... with completely silent fallback.
 * @param {string} url e.g. '/models/moon_goddess.glb'
 * @param {object} [opts]
 * @param {number} [opts.targetHeight] Uniformly scale so height === targetHeight
 * @param {number} [opts.rotateY=0] Local Y rotation applied before centering/grounding
 * @param {boolean} [opts.castShadow=true]
 * @param {boolean} [opts.receiveShadow=true]
 * @param {(mat: THREE.Material, mesh: THREE.Mesh) => void} [opts.onMaterial]
 * @returns {Promise<{ root: THREE.Group, gltf: any, animations: THREE.AnimationClip[], size: THREE.Vector3 } | null>}
 */
export async function tryLoadGLB(url, opts = {}) {
  const {
    targetHeight = 0,
    rotateY = 0,
    castShadow = true,
    receiveShadow = true,
    onMaterial = null,
  } = opts;

  const resolvedUrl = /^(?:https?:|blob:|data:|\.\.?\/)/.test(url) ? url : publicUrl(url);
  let buffer;
  try {
    const res = await fetch(resolvedUrl, { cache: 'no-cache' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // Vite dev server may serve index.html (200 OK) for missing files
    if (ct.includes('text/html')) return null;
    buffer = await res.arrayBuffer();
  } catch {
    return null;
  }

  const isGltfJson = resolvedUrl.toLowerCase().endsWith('.gltf');
  if (!isGltfJson && !isValidGLB(buffer)) return null;

  try {
    const loader = getLoader();
    const basePath = resolvedUrl.slice(0, resolvedUrl.lastIndexOf('/') + 1);
    const gltf = await loader.parseAsync(buffer, basePath);
    if (!gltf || !gltf.scene) return null;

    const model = gltf.scene;
    if (rotateY) model.rotation.y += rotateY;
    model.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (targetHeight > 0 && size.y > 1e-4) {
      const scale = targetHeight / size.y;
      model.scale.multiplyScalar(scale);
      model.updateMatrixWorld(true);
    }

    // Recompute bounds and ground on y = 0, centered horizontally at x = 0, z = 0
    box.setFromObject(model);
    const center = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    model.position.x -= center.x;
    model.position.y -= box.min.y;
    model.position.z -= center.z;
    model.updateMatrixWorld(true);

    model.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
      if (onMaterial && obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => onMaterial(m, obj));
        } else {
          onMaterial(obj.material, obj);
        }
      }
    });

    const root = new THREE.Group();
    root.name = `glb:${url.split('/').pop()}`;
    root.add(model);

    return {
      root,
      gltf,
      animations: gltf.animations || [],
      size,
    };
  } catch {
    return null;
  }
}

/**
 * Silently load a GLB preserving its exact authored origin, scale, and orientation
 * (no bounding-box re-centering or grounding). Used as fallback when ctx.assets is unavailable.
 */
async function tryLoadRawGLB(url) {
  let buffer;
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('text/plain')) return null;
    buffer = await res.arrayBuffer();
  } catch {
    return null;
  }
  if (!isValidGLB(buffer)) return null;
  try {
    const loader = getLoader();
    const basePath = url.slice(0, url.lastIndexOf('/') + 1);
    const gltf = await loader.parseAsync(buffer, basePath);
    return gltf?.scene || null;
  } catch {
    return null;
  }
}

/**
 * Load a V2 Blender-authored PBR zone asset (e.g. 'story/moon_throne').
 * Prefers ctx.assets.load + ctx.assets.clone (owned by @blender per PLAN_V2.md §2)
 * when available, and falls back directly to tryLoadRawGLB('/assets/<name>.glb')
 * preserving exact authored pivots, scale, and orientation.
 */
export async function loadZoneAsset(ctx, name, opts = {}) {
  const { castShadow = true, receiveShadow = true, onMaterial = null } = opts;

  if (ctx?.assets && typeof ctx.assets.load === 'function') {
    try {
      const cached = await ctx.assets.load(name);
      if (cached && typeof ctx.assets.clone === 'function') {
        return ctx.assets.clone(cached, {
          castShadow,
          receiveShadow,
          onMaterial: onMaterial
            ? (mat, sub) => onMaterial(mat, sub)
            : undefined,
        });
      }
      if (cached && cached.scene) {
        const sceneObj = cached.scene.clone(true);
        sceneObj.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = castShadow;
          obj.receiveShadow = receiveShadow;
          if (obj.material) {
            const apply = (m) => {
              const mc = m.clone();
              if (mc.aoMap) {
                if (!obj.geometry?.attributes?.uv1) mc.aoMap.channel = 0;
                mc.aoMapIntensity = 1.0;
              }
              if (onMaterial) onMaterial(mc, obj);
              return mc;
            };
            obj.material = Array.isArray(obj.material)
              ? obj.material.map(apply)
              : apply(obj.material);
          }
        });
        const group = new THREE.Group();
        group.name = `asset:${name}`;
        group.add(sceneObj);
        return group;
      }
    } catch {
      // Fall through to raw GLB loader
    }
  }

  let sceneObj = await tryLoadRawGLB(publicUrl(`assets/${name}.glb`));
  if (!sceneObj && import.meta.env?.DEV) {
    // Vite 8 dev watcher ignores `**/public/assets/**`, so newly baked GLBs added after
    // server startup aren't in the static public index until restart; fall back silently
    // to `/public/assets/...` in DEV (while `vite build` serves `./assets/...` natively).
    sceneObj = await tryLoadRawGLB(`/public/assets/${name}.glb`);
  }
  if (!sceneObj) return null;

  sceneObj.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;
    if (obj.material) {
      const apply = (m) => {
        const mc = m.clone();
        if (mc.aoMap) {
          if (!obj.geometry?.attributes?.uv1) mc.aoMap.channel = 0;
          mc.aoMapIntensity = 1.0;
        }
        if (onMaterial) onMaterial(mc, obj);
        return mc;
      };
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(apply)
        : apply(obj.material);
    }
  });

  const group = new THREE.Group();
  group.name = `asset:${name}`;
  group.add(sceneObj);
  return group;
}
