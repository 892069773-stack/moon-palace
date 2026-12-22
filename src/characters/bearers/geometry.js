// ============================================================================
//  src/characters/bearers/geometry.js — Sculpted procedural hooded lantern bearer
//  (挑灯人) with distinct belted cloak silhouette, draped shoulder cape, pointed
//  deep hood, extended carrying arm, prominent arched bamboo pole, and ribbed
//  warm paper lantern + optional silent public/models/bearer.glb loader override.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BEARER_GLB_GLOB = import.meta.glob('../../public/models/bearer.glb', {
  query: '?url',
  import: 'default',
});

function normalizeAndMerge(geos) {
  const clean = [];
  for (const raw of geos) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    clean.push(g);
  }
  const merged = mergeGeometries(clean, false);
  for (const g of clean) g.dispose();
  return merged;
}

async function tryLoadBearerGLB() {
  try {
    const keys = Object.keys(BEARER_GLB_GLOB);
    if (!keys.length) return null;
    const url = await BEARER_GLB_GLOB[keys[0]]();
    if (!url) return null;

    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);

    const geos = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(obj => {
      if (obj.isMesh && obj.geometry) {
        const g = obj.geometry.clone();
        g.applyMatrix4(obj.matrixWorld);
        geos.push(g);
      }
    });
    if (!geos.length) return null;

    const merged = normalizeAndMerge(geos);
    geos.forEach(g => g.dispose());
    merged.computeBoundingBox();
    const bb = merged.boundingBox;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bb.getSize(size);
    bb.getCenter(center);

    merged.translate(-center.x, -bb.min.y, -center.z);
    const scale = 1.78 / Math.max(0.01, size.y);
    merged.scale(scale, scale, scale);
    return merged;
  } catch {
    return null;
  }
}

/**
 * R1-P1-04 upgraded humanoid hooded silhouette (facing +Z, height ~1.82m, feet at y=0):
 * Clearly articulated waist cinch, flared lower robe with mid-stride hem split,
 * broad overhanging layered shoulder cape (斗篷), narrowed neck collar, dramatic deep
 * pointed hood cowl (尖顶兜帽), and visibly extended right sleeved arm holding pole out!
 */
function buildProceduralCloakBody() {
  const parts = [];

  // Critic #36 #5: Lean radial segments (~340 tris/bearer -> ~135k total for 384 bearers!) preserving full articulated silhouette
  // 1) Lower robe skirt (cinched waist at y=0.98, flared flowing folds)
  const skirtGeo = new THREE.CylinderGeometry(0.16, 0.34, 0.96, 8, 2, false);
  const sp = skirtGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const ang = Math.atan2(z, x);
    const tBot = Math.max(0, (0.48 - y) / 0.96);
    const pleat = 1.0 + 0.12 * Math.sin(ang * 4.0) * tBot;
    const trailZ = -0.11 * tBot * tBot;
    sp.setXYZ(i, x * pleat, y + 0.52, z * pleat + trailZ);
  }
  skirtGeo.computeVertexNormals();
  parts.push(skirtGeo);

  // Subtle dark boots peeking out mid-stride beneath robe hem
  const leftBoot = new THREE.CylinderGeometry(0.055, 0.065, 0.18, 5);
  leftBoot.translate(-0.10, 0.09, 0.08);
  const rightBoot = new THREE.CylinderGeometry(0.055, 0.065, 0.18, 5);
  rightBoot.translate(0.10, 0.09, -0.07);
  parts.push(leftBoot, rightBoot);

  // 2) Cinched torso & waist sash
  const torso = new THREE.CylinderGeometry(0.21, 0.155, 0.44, 7, 1);
  torso.scale(1.12, 1.0, 0.84);
  torso.translate(0, 1.18, 0.01);
  parts.push(torso);

  const belt = new THREE.CylinderGeometry(0.185, 0.185, 0.08, 7);
  belt.scale(1.08, 1.0, 0.88);
  belt.translate(0, 0.98, 0.01);
  parts.push(belt);

  // 3) Broad overhanging draped shoulder cape / mantle
  const mantle = new THREE.CylinderGeometry(0.15, 0.38, 0.34, 8, 1, false);
  const mp = mantle.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
    const ang = Math.atan2(z, x);
    const edge = Math.max(0, (0.17 - y) / 0.34);
    const wave = 1.0 + 0.09 * Math.cos(ang * 4.0) * edge;
    mp.setXYZ(i, x * 1.14 * wave, y + 1.33, z * 0.88 * wave - edge * 0.06);
  }
  mantle.computeVertexNormals();
  parts.push(mantle);

  // 4) Distinct narrowed collar neck
  const neck = new THREE.CylinderGeometry(0.10, 0.13, 0.14, 5);
  neck.translate(0, 1.50, 0.02);
  parts.push(neck);

  // 5) Deep sculpted pointed hood cowl
  const hoodMain = new THREE.SphereGeometry(0.165, 6, 5);
  hoodMain.scale(0.92, 1.12, 1.24);
  hoodMain.translate(0, 1.67, 0.05);
  parts.push(hoodMain);

  const hoodTail = new THREE.ConeGeometry(0.155, 0.38, 5);
  hoodTail.rotateX(-1.12);
  hoodTail.translate(0, 1.72, -0.10);
  parts.push(hoodTail);

  const hoodVisor = new THREE.ConeGeometry(0.165, 0.20, 5);
  hoodVisor.rotateX(1.38);
  hoodVisor.translate(0, 1.66, 0.16);
  parts.push(hoodVisor);

  // 6) Extended right sleeved arm gripping the bamboo pole
  const upperArm = new THREE.CylinderGeometry(0.068, 0.088, 0.36, 5);
  upperArm.rotateZ(-0.68);
  upperArm.rotateX(0.32);
  upperArm.translate(0.28, 1.32, 0.10);
  parts.push(upperArm);

  const forearm = new THREE.CylinderGeometry(0.055, 0.082, 0.34, 5);
  forearm.rotateX(1.22);
  forearm.rotateZ(-0.28);
  forearm.translate(0.42, 1.24, 0.32);
  parts.push(forearm);

  const leftSleeve = new THREE.CylinderGeometry(0.065, 0.105, 0.48, 5);
  leftSleeve.rotateZ(0.26);
  leftSleeve.rotateX(0.12);
  leftSleeve.translate(-0.26, 1.16, 0.03);
  parts.push(leftSleeve);

  const merged = normalizeAndMerge(parts);
  parts.forEach(g => g.dispose());
  return merged;
}

// Pole extends distinctly OUT to the right-forward so pole + hanging lantern separate cleanly
export const POLE_TIP = new THREE.Vector3(0.76, 2.26, 1.00);

function buildPoleGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 0.88, -0.12),
    new THREE.Vector3(0.44, 1.24,  0.38),
    new THREE.Vector3(0.60, 1.98,  0.76),
    new THREE.Vector3(0.72, 2.34,  0.94),
    POLE_TIP.clone(),
  ]);
  return new THREE.TubeGeometry(curve, 6, 0.034, 4, false);
}

function buildHangingLanternGeometries() {
  const cord = new THREE.CylinderGeometry(0.011, 0.011, 0.28, 3);
  cord.translate(0, -0.14, 0);
  const topCap = new THREE.CylinderGeometry(0.11, 0.145, 0.055, 6);
  topCap.translate(0, -0.29, 0);
  const botCap = new THREE.CylinderGeometry(0.14, 0.105, 0.055, 6);
  botCap.translate(0, -0.73, 0);
  const tassel = new THREE.CylinderGeometry(0.020, 0.042, 0.19, 4);
  tassel.translate(0, -0.84, 0);

  const capsGeo = normalizeAndMerge([cord, topCap, botCap, tassel]);
  [cord, topCap, botCap, tassel].forEach(g => g.dispose());

  // Ribbed barrel-ovoid Chinese paper lantern centered at y = -0.51
  const paperGeo = new THREE.SphereGeometry(0.185, 6, 5);
  paperGeo.scale(0.95, 1.28, 0.95);
  paperGeo.translate(0, -0.51, 0);

  return { capsGeo, paperGeo };
}

export async function createBearerGeometries() {
  const glbBody = await tryLoadBearerGLB();
  const bodyGeo = glbBody || buildProceduralCloakBody();
  const poleGeo = buildPoleGeometry();
  const { capsGeo, paperGeo } = buildHangingLanternGeometries();

  return {
    bodyGeo,
    poleGeo,
    capsGeo,
    paperGeo,
    usedGLB: Boolean(glbBody),
  };
}
