/**
 * V2 Runtime Asset Library (`ctx.assets`) — 广寒 · 月下宫殿
 * =========================================================
 * Loads Blender-authored, baked-PBR GLBs from `public/assets/<zone>/<asset>.glb`
 * (cached, Meshopt-enabled, zero 404 console spam on missing assets) and builds
 * properly culled, bounding-sphere-computed `InstancedMesh` groups or hero clones.
 *
 * API (PLAN_V2 §2):
 *   const a  = await ctx.assets.load('palace/column_a');
 *   // -> { id, scene, meshes: [{ geometry, material, name }], bbox, size, triangles } | null
 *
 *   const im = ctx.assets.instanced('palace/column_a', matrices, { castShadow: true });
 *   // -> THREE.Group of InstancedMeshes (one per sub-mesh), or null if asset unavailable
 *
 *   const im2 = await ctx.assets.instancedAsync('palace/column_a', matrices, opts);
 *   const hero = ctx.assets.clone('plaza/burner_a', { castShadow: true });
 *   await ctx.assets.preload(['palace/column_a', 'palace/dougong_a']);
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { publicUrl } from '../config/publicUrl.js';

const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian

function normalizeId(rawId) {
  return String(rawId || '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/^assets\//, '')
    .replace(/\.glb$/i, '');
}

function configureTexture(tex, maxAniso) {
  if (!tex || !tex.isTexture) return;
  if (maxAniso > 1) tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
}

function enhanceMaterial(mat, geo, maxAniso) {
  if (!mat) return new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8 });

  configureTexture(mat.map, maxAniso);
  configureTexture(mat.normalMap, maxAniso);
  configureTexture(mat.roughnessMap, maxAniso);
  configureTexture(mat.metalnessMap, maxAniso);
  configureTexture(mat.aoMap, maxAniso);
  configureTexture(mat.emissiveMap, maxAniso);

  if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
    if (mat.normalMap) {
      mat.normalScale ||= new THREE.Vector2(1, 1);
      if (mat.normalScale.x === 0 && mat.normalScale.y === 0) mat.normalScale.set(1, 1);
    }
    if (mat.aoMap) {
      // Three.js r151+ uses tex.channel (default 0 for glTF texCoord:0); guard against missing uv1
      if (!geo.attributes.uv1 && mat.aoMap.channel !== 0) {
        mat.aoMap.channel = 0;
      }
      if (mat.aoMapIntensity === undefined || mat.aoMapIntensity === 0) {
        mat.aoMapIntensity = 1.0;
      }
    }
    mat.needsUpdate = true;
  }
  return mat;
}

function maybeOverrideMaterial(baseMat, subMesh, index, opts) {
  const needsClone =
    opts.normalScale !== undefined ||
    opts.aoMapIntensity !== undefined ||
    opts.envMapIntensity !== undefined ||
    opts.roughness !== undefined ||
    opts.metalness !== undefined ||
    opts.color !== undefined ||
    opts.emissive !== undefined ||
    opts.emissiveIntensity !== undefined ||
    opts.side !== undefined ||
    typeof opts.onMaterial === 'function';

  if (!needsClone) return baseMat;

  const mat = baseMat.clone();
  if (opts.normalScale !== undefined && mat.normalScale) {
    if (Array.isArray(opts.normalScale)) mat.normalScale.set(opts.normalScale[0], opts.normalScale[1]);
    else mat.normalScale.set(opts.normalScale, opts.normalScale);
  }
  if (opts.aoMapIntensity !== undefined) mat.aoMapIntensity = opts.aoMapIntensity;
  if (opts.envMapIntensity !== undefined) mat.envMapIntensity = opts.envMapIntensity;
  if (opts.roughness !== undefined) mat.roughness = opts.roughness;
  if (opts.metalness !== undefined) mat.metalness = opts.metalness;
  if (opts.color !== undefined) mat.color.set(opts.color);
  if (opts.emissive !== undefined && mat.emissive) mat.emissive.set(opts.emissive);
  if (opts.emissiveIntensity !== undefined) mat.emissiveIntensity = opts.emissiveIntensity;
  if (opts.side !== undefined) mat.side = opts.side;
  if (opts.materialTag) mat.userData = { ...(mat.userData || {}), materialTag: opts.materialTag };
  if (opts.materialSubtag) mat.userData = { ...(mat.userData || {}), materialSubtag: opts.materialSubtag };
  if (typeof opts.onMaterial === 'function') opts.onMaterial(mat, subMesh, index);
  mat.needsUpdate = true;
  return mat;
}

function getMatrixCount(matrices) {
  if (!matrices) return 0;
  if (matrices instanceof Float32Array) return Math.floor(matrices.length / 16);
  if (Array.isArray(matrices)) return matrices.length;
  return 0;
}

function writeMatricesToInstancedMesh(im, matrices) {
  const count = im.count;
  if (matrices instanceof Float32Array) {
    im.instanceMatrix.array.set(matrices.subarray(0, count * 16));
  } else {
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3(1, 1, 1);
    const tmpE = new THREE.Euler();

    for (let i = 0; i < count; i++) {
      const entry = matrices[i];
      if (entry instanceof THREE.Matrix4) {
        im.setMatrixAt(i, entry);
      } else if (entry && typeof entry === 'object') {
        if (entry.position) {
          Array.isArray(entry.position) ? tmpP.set(...entry.position) : tmpP.copy(entry.position);
        } else {
          tmpP.set(0, 0, 0);
        }
        if (entry.quaternion) {
          Array.isArray(entry.quaternion) ? tmpQ.set(...entry.quaternion) : tmpQ.copy(entry.quaternion);
        } else if (entry.rotation) {
          Array.isArray(entry.rotation) ? tmpE.set(...entry.rotation) : tmpE.copy(entry.rotation);
          tmpQ.setFromEuler(tmpE);
        } else {
          tmpQ.identity();
        }
        if (entry.scale !== undefined) {
          if (typeof entry.scale === 'number') tmpS.setScalar(entry.scale);
          else if (Array.isArray(entry.scale)) tmpS.set(...entry.scale);
          else tmpS.copy(entry.scale);
        } else {
          tmpS.set(1, 1, 1);
        }
        tmpM.compose(tmpP, tmpQ, tmpS);
        im.setMatrixAt(i, tmpM);
      }
    }
  }
  im.instanceMatrix.needsUpdate = true;
}

export async function createAssetLibrary(ctx) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const maxAniso = Math.min(8, ctx?.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
  const cache = new Map();    // cleanId -> asset | null
  const pending = new Map();  // cleanId -> Promise<asset | null>
  const seenIds = new Set();  // unique requested asset IDs for live loading bar
  const settledIds = new Set();

  function emitProgress(id, ok) {
    if (!settledIds.has(id)) {
      settledIds.add(id);
      ctx?.events?.dispatchEvent(
        new CustomEvent('assetProgress', {
          detail: {
            id,
            loaded: settledIds.size,
            total: Math.max(seenIds.size, settledIds.size),
            ok: Boolean(ok),
          },
        }),
      );
    }
  }

  async function load(rawId) {
    const id = normalizeId(rawId);
    if (!id) return null;
    if (cache.has(id)) return cache.get(id);
    if (pending.has(id)) return pending.get(id);

    seenIds.add(id);
    const url = publicUrl(`/assets/${id}.glb`);
    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          cache.set(id, null);
          return null;
        }
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        if (ctype.includes('text/html') || ctype.includes('text/plain')) {
          // Vite SPA fallback for missing public asset — fail silently without error spam
          cache.set(id, null);
          return null;
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 12 || new DataView(buf).getUint32(0, true) !== GLB_MAGIC) {
          cache.set(id, null);
          return null;
        }

        const dirPath = url.slice(0, url.lastIndexOf('/') + 1);
        const gltf = await loader.parseAsync(buf, dirPath);
        gltf.scene.updateMatrixWorld(true);

        const meshes = [];
        const bbox = new THREE.Box3();
        let triangles = 0;

        gltf.scene.traverse((child) => {
          if (!child.isMesh || !child.geometry) return;
          const geo = child.geometry.clone();
          geo.applyMatrix4(child.matrixWorld);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          geo.computeBoundingBox();
          geo.computeBoundingSphere();

          const rawMat = Array.isArray(child.material) ? child.material[0] : child.material;
          const mat = enhanceMaterial(rawMat, geo, maxAniso);

          if (geo.boundingBox) bbox.union(geo.boundingBox);
          const triCount = geo.index
            ? Math.floor(geo.index.count / 3)
            : Math.floor((geo.attributes.position?.count || 0) / 3);
          triangles += triCount;

          meshes.push({
            name: child.name || `${id}_mesh_${meshes.length}`,
            geometry: geo,
            material: mat,
            triangles: triCount,
          });
        });

        if (meshes.length === 0) {
          cache.set(id, null);
          return null;
        }

        const size = new THREE.Vector3();
        bbox.getSize(size);

        const asset = {
          id,
          url,
          scene: gltf.scene,
          meshes,
          bbox,
          size,
          triangles,
        };
        cache.set(id, asset);
        return asset;
      } catch (err) {
        console.warn(`[assets] Failed loading ${url}:`, err);
        cache.set(id, null);
        return null;
      } finally {
        pending.delete(id);
        emitProgress(id, cache.get(id) !== null);
      }
    })();

    pending.set(id, promise);
    return promise;
  }

  function resolveSync(idOrAsset) {
    if (!idOrAsset) return null;
    if (typeof idOrAsset === 'string') {
      return cache.get(normalizeId(idOrAsset)) || null;
    }
    return idOrAsset.meshes ? idOrAsset : null;
  }

  function instanced(idOrAsset, matrices, opts = {}) {
    const asset = resolveSync(idOrAsset);
    if (!asset) return null;

    const count = getMatrixCount(matrices);
    if (count <= 0) return null;

    const group = new THREE.Group();
    group.name = opts.name || `asset_inst_${asset.id.replace(/\//g, '_')}`;

    const castShadow = opts.castShadow ?? true;
    const receiveShadow = opts.receiveShadow ?? true;
    const frustumCulled = opts.frustumCulled ?? true;
    const occluder = Boolean(opts.occluder);
    const colors = opts.colors || null;
    const tmpColor = new THREE.Color();

    asset.meshes.forEach((sub, idx) => {
      const mat = maybeOverrideMaterial(sub.material, sub, idx, opts);
      const im = new THREE.InstancedMesh(sub.geometry, mat, count);
      im.name = `${group.name}_${sub.name}`;
      im.castShadow = castShadow;
      im.receiveShadow = receiveShadow;
      im.frustumCulled = frustumCulled;
      if (occluder) im.userData.occluder = true;
      if (opts.materialTag) im.userData.materialTag = opts.materialTag;
      if (opts.materialSubtag) im.userData.materialSubtag = opts.materialSubtag;

      writeMatricesToInstancedMesh(im, matrices);

      if (colors && colors.length > 0) {
        for (let i = 0; i < count; i++) {
          const c = colors[i % colors.length];
          if (c instanceof THREE.Color) tmpColor.copy(c);
          else tmpColor.set(c);
          im.setColorAt(i, tmpColor);
        }
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }

      // Compute exact world bounding box & sphere for frustum culling (#25)
      im.computeBoundingBox();
      im.computeBoundingSphere();

      group.add(im);
    });

    return group;
  }

  async function instancedAsync(id, matrices, opts = {}) {
    const asset = await load(id);
    if (!asset) return null;
    return instanced(asset, matrices, opts);
  }

  function clone(idOrAsset, opts = {}) {
    const asset = resolveSync(idOrAsset);
    if (!asset) return null;

    const group = new THREE.Group();
    group.name = opts.name || `asset_${asset.id.replace(/\//g, '_')}`;
    const castShadow = opts.castShadow ?? true;
    const receiveShadow = opts.receiveShadow ?? true;
    const occluder = Boolean(opts.occluder);

    asset.meshes.forEach((sub, idx) => {
      const mat = maybeOverrideMaterial(sub.material, sub, idx, opts);
      const mesh = new THREE.Mesh(sub.geometry, mat);
      mesh.name = `${group.name}_${sub.name}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      if (occluder) mesh.userData.occluder = true;
      if (opts.materialTag) mesh.userData.materialTag = opts.materialTag;
      if (opts.materialSubtag) mesh.userData.materialSubtag = opts.materialSubtag;
      group.add(mesh);
    });
    return group;
  }

  async function preload(ids = []) {
    for (const rawId of ids) {
      const id = normalizeId(rawId);
      if (id) seenIds.add(id);
    }
    const results = await Promise.all(ids.map((id) => load(id)));
    return Object.fromEntries(ids.map((id, i) => [normalizeId(id), results[i]]));
  }

  return {
    load,
    instanced,
    instancedAsync,
    clone,
    preload,
    get(id) {
      return cache.get(normalizeId(id)) || null;
    },
    has(id) {
      return Boolean(cache.get(normalizeId(id)));
    },
    list() {
      return [...cache.entries()].filter(([, v]) => v !== null).map(([k]) => k);
    },
  };
}
