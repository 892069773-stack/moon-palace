// ============================================================================
//  Optional Tripo GLB Swap Loader for Petrified Statues (owner: @stairs)
//  If public/models/petrified_*.glb exist (e.g. petrified_1.glb, petrified_2.glb),
//  loads and merges their mesh geometry into normalized stone-statue geometries
//  grounded at y=0, returning `{ index, name, geometry }[]`.
//  When absent, returns [] silently with ZERO 404 console errors (Vite glob).
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { publicUrl } from '../../config/publicUrl.js';
import { mergeSafe } from '../../zones/stairs/geomUtils.js';

const glbModules = import.meta.glob('/public/models/petrified_*.glb', {
  query: '?url',
  import: 'default',
});

/**
 * Attempt to load any dropped Tripo GLB models matching public/models/petrified_*.glb.
 * Returns array of `{ poseNumber, geometry }` (empty if none exist or on error).
 */
export async function loadOptionalPetrifiedGLBs() {
  const entries = Object.entries(glbModules).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return [];

  const loader = new GLTFLoader();
  const results = [];

  for (const [key, getUrl] of entries) {
    try {
      const rawUrl = await getUrl();
      const url = typeof rawUrl === 'string' && rawUrl.startsWith('/public/')
        ? publicUrl(rawUrl.slice('/public/'.length))
        : rawUrl;
      const gltf = await loader.loadAsync(url);

      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          const g = obj.geometry.clone();
          g.applyMatrix4(obj.matrixWorld);
          parts.push(g);
        }
      });

      if (parts.length > 0) {
        const merged = mergeSafe(parts, { includeColor: true });
        merged.computeBoundingBox();
        const box = merged.boundingBox;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        // Auto-normalize to ~1.85m human scale and ground cleanly at y=-0.02
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 1.85 / maxDim;
        merged.translate(-center.x, -box.min.y, -center.z);
        merged.scale(scale, scale, scale);
        merged.translate(0, -0.02, 0);
        if (!merged.getAttribute('normal')) merged.computeVertexNormals();

        const numMatch = key.match(/petrified_(\d+)\.glb$/i);
        const poseNumber = numMatch ? parseInt(numMatch[1], 10) : null;
        results.push({ poseNumber, geometry: merged });
      }
    } catch {
      // Fall back silently to procedural SDF poses per contract
    }
  }

  return results;
}
