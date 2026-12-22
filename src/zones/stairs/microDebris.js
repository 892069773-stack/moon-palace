// ============================================================================
//  src/zones/stairs/microDebris.js — V3 Stair-Foot Centimeter-Scale Micro-Detail
//  (owner: @stairs)
//  Adds 3 ultra-lightweight InstancedMeshes (ZERO extra textures, castShadow=false):
//   1) Weathered spalled granite chips & broken stair-edge rubble near the 牌坊
//      plinths, shadow line, lower Flight 0 treads & collapsed balustrade bases.
//   2) Fallen weathered votive silk prayer ribbons (祈福帛带) half-buried in
//      step crevices along the stair foot & Flight 0 risers.
//   3) Moonlit hoarfrost / rime-ice crystal clusters catching cold silver glints
//      along the shadow-line paving cracks & lower granite steps.
// ============================================================================
import * as THREE from 'three';
import { mulberry32 } from './profile.js';

function buildSpalledChipGeometry() {
  const g = new THREE.DodecahedronGeometry(0.10, 0);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hash = Math.sin(x * 41.3 + y * 29.7 + z * 53.1);
    // Keep all positive radial factors so winding & outward normals are 100% intact (zero black faces!)
    const sx = 1.15 + hash * 0.20;
    const sy = 0.42 + Math.abs(hash) * 0.18;
    const sz = 0.94 - hash * 0.16;
    pos.setXYZ(i, x * sx, Math.max(-0.04, y * sy), z * sz);
  }
  g.computeVertexNormals();
  return g;
}

function buildPrayerRibbonGeometry() {
  // Subtle crumpled curved silk strip resting flat on stone with lifted wind-curled tip
  const g = new THREE.PlaneGeometry(0.11, 0.62, 2, 7);
  g.rotateX(-Math.PI * 0.5);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = (z + 0.31) / 0.62;
    const waveX = Math.sin(t * 5.2) * 0.055;
    const curlY = 0.012 + Math.sin(t * Math.PI) * 0.018 + Math.pow(Math.max(0, t - 0.65), 2) * 0.14;
    pos.setXYZ(i, x + waveX, curlY, z);
  }
  g.computeVertexNormals();
  return g;
}

function buildFrostClusterGeometry() {
  // Low, flat crystalline frost patch / rime shard catching moonlight specular glints
  const g = new THREE.CylinderGeometry(0.08, 0.24, 0.032, 6, 1);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 37.0 + z * 49.0);
    pos.setXYZ(i, x * (1.0 + n * 0.32), Math.max(0.0, y + 0.016), z * (1.0 - n * 0.28));
  }
  g.computeVertexNormals();
  return g;
}

export function buildStairMicroDebris(profile) {
  const group = new THREE.Group();
  group.name = 'stairsMicroDebris';
  const rng = mulberry32(20261222);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // ---- 1. Weathered Broken Granite Stone Chips & Spalled Riser Rubble (1 draw call) ----
  const chipPlacements = [];
  // Cluster around paifang bases (z ~ 125..131), shadow-line apron (z ~ 120..126),
  // lower Flight 0 step corners (z ~ 74..120), and Landing 1 balustrade edges (z ~ 10..29)
  const addChip = (x, z, scaleMin, scaleMax, isStep = false) => {
    const y = profile.heightAt(x, z);
    const s = scaleMin + rng() * (scaleMax - scaleMin);
    chipPlacements.push({
      x,
      y: y + (isStep ? 0.012 : 0.015),
      z,
      rx: (rng() - 0.5) * 0.35,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.35,
      sx: s * (0.8 + rng() * 0.7),
      sy: s * (0.55 + rng() * 0.65),
      sz: s * (0.8 + rng() * 0.6),
    });
  };

  // Paifang plinth rubble (6 pillars across x = ±4.6, ±16.8, ±28.4)
  for (const px of [-28.4, -16.8, -4.6, 4.6, 16.8, 28.4]) {
    for (let k = 0; k < 10; k++) {
      const a = rng() * Math.PI * 2;
      const r = 1.2 + rng() * 2.4;
      addChip(px + Math.cos(a) * r, 128.0 + Math.sin(a) * r, 0.55, 1.55);
    }
  }
  // Shadow-line & stair-foot apron scatter (z in [120.2, 126.5])
  for (let k = 0; k < 48; k++) {
    addChip((rng() - 0.5) * 56.0, 120.2 + rng() * 6.3, 0.45, 1.35);
  }
  // Flight 0 spalled riser chips near balustrade margins & worn center (steps 0..44)
  const F0 = profile.flights[0];
  for (let k = 0; k < 76; k++) {
    const step = profile.steps[F0.firstStepIndex + Math.floor(rng() * 46)];
    const nearEdge = rng() < 0.65;
    const x = nearEdge
      ? (rng() < 0.5 ? -1 : 1) * (profile.innerHalfWidth - 0.5 - rng() * 6.5)
      : (rng() - 0.5) * 44.0;
    const z = step.zMid + (rng() - 0.5) * 0.68;
    addChip(x, z, 0.40, 1.20, true);
  }
  // Landing 1 pedestal & balustrade foot spall
  const L1 = profile.landings[0];
  for (let k = 0; k < 28; k++) {
    const side = rng() < 0.5 ? -1 : 1;
    addChip(side * (16.5 + rng() * 11.0), L1.zBack + 1.0 + rng() * (L1.depth - 2.0), 0.50, 1.40);
  }

  const chipGeom = buildSpalledChipGeometry();
  // Natural weathered cool-grey granite (#5e6a7c..#7a8698) with subtle cool fill so chips never read as black dots!
  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x7a889c,
    roughness: 0.84,
    metalness: 0.03,
    emissive: new THREE.Color(0x222d3e),
    emissiveIntensity: 0.24,
  });
  const chipIM = new THREE.InstancedMesh(chipGeom, chipMat, chipPlacements.length);
  chipIM.name = 'stairFootStoneChips';
  chipIM.castShadow = false;
  chipIM.receiveShadow = true;
  for (let i = 0; i < chipPlacements.length; i++) {
    const c = chipPlacements[i];
    dummy.position.set(c.x, c.y, c.z);
    dummy.rotation.set(c.rx, c.ry, c.rz);
    dummy.scale.set(c.sx, c.sy, c.sz);
    dummy.updateMatrix();
    chipIM.setMatrixAt(i, dummy.matrix);
    // Natural cool-grey granite range (#5e6a7c..#7a8698) — zero dark/black spots!
    const v = 0.80 + rng() * 0.28;
    const moss = rng() < 0.20 ? 0.05 : 0;
    color.setRGB(v - moss, v + moss * 0.35, v + 0.04 - moss * 0.2);
    chipIM.setColorAt(i, color);
  }
  chipIM.instanceMatrix.needsUpdate = true;
  if (chipIM.instanceColor) chipIM.instanceColor.needsUpdate = true;
  chipIM.computeBoundingSphere();
  group.add(chipIM);

  // ---- 2. Fallen Weathered Votive Prayer Ribbons (祈福帛带, 1 draw call) ----
  const ribbonGeom = buildPrayerRibbonGeometry();
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xc4cedc,
    roughness: 0.92,
    metalness: 0.0,
    emissive: new THREE.Color(0x1f2a3c),
    emissiveIntensity: 0.20,
    side: THREE.DoubleSide,
  });
  const ribbonCount = 56;
  const ribbonIM = new THREE.InstancedMesh(ribbonGeom, ribbonMat, ribbonCount);
  ribbonIM.name = 'fallenPrayerRibbons';
  ribbonIM.castShadow = false;
  ribbonIM.receiveShadow = true;
  for (let i = 0; i < ribbonCount; i++) {
    let x, z;
    if (i < 30) {
      // Dropped near the paifang gate shadow line & clock base
      x = (rng() - 0.5) * 46.0;
      z = 120.4 + rng() * 9.5;
    } else {
      // Caught in crevices of Flight 0 steps 0..38
      const step = profile.steps[F0.firstStepIndex + Math.floor(rng() * 38)];
      x = (rng() - 0.5) * 48.0;
      z = step.zMid + (rng() - 0.5) * 0.45;
    }
    const y = profile.heightAt(x, z) + 0.014;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.80 + rng() * 0.55;
    dummy.scale.set(sc, 1, sc * (0.85 + rng() * 0.45));
    dummy.updateMatrix();
    ribbonIM.setMatrixAt(i, dummy.matrix);
    // Moon-bleached linen / dusty faded rose-parchment hues (never dark smudges in riser shadow!)
    if (rng() < 0.35) {
      color.setRGB(0.84 + rng() * 0.12, 0.72 + rng() * 0.10, 0.72 + rng() * 0.10);
    } else {
      const b = 0.78 + rng() * 0.20;
      color.setRGB(b * 0.96, b * 0.97, b);
    }
    ribbonIM.setColorAt(i, color);
  }
  ribbonIM.instanceMatrix.needsUpdate = true;
  if (ribbonIM.instanceColor) ribbonIM.instanceColor.needsUpdate = true;
  ribbonIM.computeBoundingSphere();
  group.add(ribbonIM);

  // ---- 3. Moonlit Hoarfrost / Rime-Ice Scatter along Shadow Line & Lower Treads (1 draw call) ----
  const frostGeom = buildFrostClusterGeometry();
  const frostMat = new THREE.MeshStandardMaterial({
    color: 0xc2d4ee,
    roughness: 0.32,
    metalness: 0.06,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const frostCount = 132;
  const frostIM = new THREE.InstancedMesh(frostGeom, frostMat, frostCount);
  frostIM.name = 'stairFootFrostScatter';
  frostIM.castShadow = false;
  frostIM.receiveShadow = true;
  for (let i = 0; i < frostCount; i++) {
    let x, z;
    if (i < 58) {
      // Heavy frost line right outside the paifang gate shadow boundary!
      x = (rng() - 0.5) * 58.0;
      z = 119.5 + rng() * 8.0;
    } else {
      // Frost dusting across Flight 0 lower treads & Landing 1
      const step = profile.steps[F0.firstStepIndex + Math.floor(rng() * 52)];
      x = (rng() - 0.5) * 56.0;
      z = step.zMid + (rng() - 0.5) * 0.65;
    }
    const y = profile.heightAt(x, z) + 0.008;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sx = 0.85 + rng() * 2.2;
    const sz = 0.75 + rng() * 1.9;
    dummy.scale.set(sx, 0.7 + rng() * 0.7, sz);
    dummy.updateMatrix();
    frostIM.setMatrixAt(i, dummy.matrix);
    const fv = 0.82 + rng() * 0.18;
    color.setRGB(fv * 0.90, fv * 0.95, fv);
    frostIM.setColorAt(i, color);
  }
  frostIM.instanceMatrix.needsUpdate = true;
  if (frostIM.instanceColor) frostIM.instanceColor.needsUpdate = true;
  frostIM.computeBoundingSphere();
  group.add(frostIM);

  group.userData.updateLOD = (camera) => {
    const p = camera.position;
    // Only visible when within stair-foot / mid-stair viewing distance (zero cost from overview/hero/palace!)
    group.visible = p.z > -160 && p.z < 260 && p.y < 170;
  };

  return group;
}
