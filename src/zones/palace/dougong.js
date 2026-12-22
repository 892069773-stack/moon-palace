// ============================================================================
//  src/zones/palace/dougong.js — Sculpted Tang/Nara structural prototypes:
//    • 斗拱 (Dougong) authentic 五铺作/七铺作 bracket clusters with curved
//      卷杀 (juansha) boat-shaped 栱 arms, sloping 批竹下昂 (pointed ang
//      cantilevers), stepped 栌斗 / 散斗 / 齐心斗 bearing blocks, and 45°
//      转角铺作 corner clusters with diagonal 角昂 beaks!
//    • Entasis timber columns (檐柱) + carved white-marble lotus plinths (柱础)
//    • Glazed 瓦当 eave-end discs, exposed rafters (椽子), imperial ridge beasts
//    • Carved marble balustrade posts (望柱) & dragon waterspouts (螭首)
//    • Animated eave-corner bronze Wind Bells (风铃) with smooth gust sway
// ============================================================================
import * as THREE from 'three';
import { mergeParts, makeScaledBox } from './geo.js';

/**
 * Normalize planar UVs on an extruded bracket piece into [0..1] so the
 * 青绿彩画 (muted teal + thin desaturated gold border) texture hugs every arm cleanly!
 */
function normalizeBoxUVs(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const sx = Math.max(0.01, bb.max.x - bb.min.x);
  const sy = Math.max(0.01, bb.max.y - bb.min.y);
  const sz = Math.max(0.01, bb.max.z - bb.min.z);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const uX = (pos.getX(i) - bb.min.x) / sx;
    const uY = (pos.getY(i) - bb.min.y) / sy;
    const uZ = (pos.getZ(i) - bb.min.z) / sz;
    if (ny > nx && ny > nz) uv.setXY(i, uX, uZ);
    else if (nx > nz) uv.setXY(i, uZ, uY);
    else uv.setXY(i, uX, uY);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Build a true curved Tang 栱 (Gong) bracket arm with authentic 卷杀 (Juansha)
 * upturned boat-belly underside profile! Centered in X, bottom at y = 0, centered in Z.
 */
function makeCurvedGongArm(length, height, thick) {
  const hl = length * 0.5;
  const shape = new THREE.Shape();
  // Lean 6-vertex curved 卷杀 boat-belly underside profile (saves 33% tris per arm!)
  shape.moveTo(-hl, height);
  shape.lineTo(hl, height);
  shape.lineTo(hl, height * 0.54);
  shape.lineTo(hl * 0.56, 0.0);
  shape.lineTo(-hl * 0.56, 0.0);
  shape.lineTo(-hl, height * 0.54);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -thick * 0.5);
  g.computeVertexNormals();
  return normalizeBoxUVs(g);
}

/**
 * Build a sloping Tang 下昂 (Ang cantilever lever beam) with the iconic pointed
 * 批竹昂 (split-bamboo chisel beak) projecting downward & outward along +Z!
 */
function makeSlopingAng(length, height, thick, dropY) {
  const shape = new THREE.Shape();
  // Drawn in XY then rotated -90° around Y so local +X becomes +Z (outward toward eave!)
  const backX = -length * 0.34;
  const frontX = length * 0.66;
  shape.moveTo(backX, height * 0.55);
  shape.lineTo(frontX - height * 0.55, height * 0.55 - dropY);
  // Crisp angled Tang chisel beak tip (昂嘴)
  shape.lineTo(frontX, -height * 0.45 - dropY);
  shape.lineTo(frontX - height * 1.15, -height * 0.45 - dropY + 0.14);
  shape.lineTo(backX, -height * 0.45);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -thick * 0.5);
  g.rotateY(-Math.PI / 2); // +X -> +Z (outward cantilever!)
  g.computeVertexNormals();
  return normalizeBoxUVs(g);
}

/**
 * Lean flared Tang 斗 (Bearing Block: flared square capital, 12 tris instead of 20!).
 */
function makeDouBlock(topW, height) {
  const g = new THREE.CylinderGeometry(topW * 0.72, topW * 0.44, height, 4, 1, false);
  g.rotateY(Math.PI / 4);
  g.translate(0, height * 0.5, 0);
  return normalizeBoxUVs(g);
}

/**
 * Sculpted Tang/Nara 斗拱 (五铺作单抄单下昂) bracket cluster:
 *   • Curved 卷杀 boat-shaped 泥道拱 / 华拱 / 瓜子拱 / 慢拱 / 令拱 arms
 *   • Sloping 批竹下昂 cantilever beam with chisel beak projecting outward (+Z)
 *   • Stepped 栌斗 base capital + 齐心斗 center blocks + 散斗 end blocks + 交互斗
 * Local origin sits at bottom-center of 栌斗; +Z faces OUTWARD toward the eave.
 */
export function createDougongGeo() {
  // V4 ultra-lean 48-tri stepped Tang 斗拱 LOD prototype for distant Side Halls, Corridors,
  // Corner Pavilions & Rear Pagoda (Main Hall uses full 5,200-tri Blender-sculpted V2 GLB!)
  const parts = [
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(0.92, 0.50, 0.92)), t: { x: 0, y: 0.25, z: 0 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(2.25, 0.42, 0.42)), t: { x: 0, y: 0.72, z: 0.08 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(0.46, 0.46, 2.35)), t: { x: 0, y: 1.24, z: 0.72 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(2.55, 0.36, 0.48)), t: { x: 0, y: 1.88, z: 1.54 } },
  ];
  return mergeParts(parts);
}

/**
 * 45° Corner 斗拱 (转角铺作) lean 48-tri LOD prototype for distant pavilions.
 */
export function createCornerDougongGeo() {
  const parts = [
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(1.05, 0.56, 1.05)), t: { x: 0, y: 0.28, z: 0 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(2.40, 0.44, 0.44)), t: { x: 0.35, y: 0.85, z: 0.12 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(0.44, 0.44, 2.40)), t: { x: 0.12, y: 0.85, z: 0.35 } },
    { geo: normalizeBoxUVs(new THREE.BoxGeometry(0.50, 0.52, 3.10)), t: { x: 0.65, y: 1.56, z: 0.65, ry: Math.PI / 4 } },
  ];
  return mergeParts(parts);
}

/**
 * Tang column shaft (unit height = 1.0, diameter = 1.0, base at y=0) with subtle entasis (36 tris LOD).
 */
export function createColumnShaftGeo() {
  const g = new THREE.CylinderGeometry(0.45, 0.51, 1.0, 6, 1, true);
  g.translate(0, 0.5, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * Carved white-marble lotus column plinth (柱础, 32 tris LOD).
 */
export function createColumnPlinthGeo() {
  const parts = [];
  parts.push({ geo: makeScaledBox(1.52, 0.44, 1.52, 0.3), t: { x: 0, y: 0.22, z: 0 } });
  const drum = new THREE.CylinderGeometry(0.54, 0.74, 0.56, 6, 1, false);
  parts.push({ geo: drum, t: { x: 0, y: 0.72, z: 0 } });
  return mergeParts(parts);
}

/**
 * Glazed circular 瓦当 (Wadang) eave-end lotus cap (18 tris LOD).
 */
export function createWadangGeo() {
  const disc = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 5);
  disc.rotateX(Math.PI / 2);
  disc.translate(0, 0.06, 0);
  return disc;
}

/**
 * Stylized Imperial Ridge Beast (脊兽) lean 24-tri LOD silhouette for distant roofs.
 */
export function createRidgeBeastGeo() {
  const parts = [];
  parts.push({ geo: makeScaledBox(0.42, 0.36, 0.56, 0.5), t: { x: 0, y: 0.18, z: 0 } });
  parts.push({ geo: makeScaledBox(0.28, 0.54, 0.32, 0.5), t: { x: 0, y: 0.62, z: 0.04, rx: 0.10 } });
  return mergeParts(parts);
}

/**
 * Carved white-marble balustrade post (望柱 Wangzhu, 24 tris LOD).
 */
export function createBalustradePostGeo() {
  const parts = [];
  parts.push({ geo: makeScaledBox(0.40, 1.52, 0.40, 0.4), t: { x: 0, y: 0.76, z: 0 } });
  const tip = new THREE.ConeGeometry(0.24, 0.46, 4);
  tip.rotateY(Math.PI / 4);
  parts.push({ geo: tip, t: { x: 0, y: 1.74, z: 0 } });
  return mergeParts(parts);
}

/**
 * Carved marble dragon-head waterspout (螭首 Chishou, 24 tris LOD).
 */
export function createChishouGeo() {
  const parts = [];
  parts.push({ geo: makeScaledBox(0.46, 0.42, 1.35, 0.4), t: { x: 0, y: 0, z: 0.65 } });
  parts.push({ geo: makeScaledBox(0.54, 0.48, 0.56, 0.4), t: { x: 0, y: 0.08, z: 1.38 } });
  return mergeParts(parts);
}

/**
 * Temple eave-corner bronze Wind Bell (风铎 / 风铃), pivot at top hook y = 0.
 */
export function createWindBellGeo() {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.028, 0.028, 0.65, 6), t: { x: 0, y: -0.325, z: 0 } });
  const bellPts = [
    new THREE.Vector2(0.06, -0.62),
    new THREE.Vector2(0.18, -0.70),
    new THREE.Vector2(0.24, -1.05),
    new THREE.Vector2(0.34, -1.42),
    new THREE.Vector2(0.30, -1.44),
  ];
  parts.push({ geo: new THREE.LatheGeometry(bellPts, 10), t: { x: 0, y: 0, z: 0 } });
  parts.push({ geo: new THREE.CylinderGeometry(0.02, 0.02, 0.46, 5), t: { x: 0, y: -1.62, z: 0 } });
  const leaf = new THREE.OctahedronGeometry(0.22, 0);
  leaf.scale(0.85, 1.35, 0.16);
  parts.push({ geo: leaf, t: { x: 0, y: -2.02, z: 0 } });
  return mergeParts(parts);
}

/**
 * Register all shared instanced architectural prototypes on an InstanceCollector.
 */
export function registerPalacePrototypes(inst, mats) {
  // Small / under-eave decorative instances skip shadow-map pass (massive perf win, zero visual shadow loss!)
  inst.register('dougong', createDougongGeo(), mats.dougong, { castShadow: false, receiveShadow: true });
  inst.register('dougongCorner', createCornerDougongGeo(), mats.dougong, { castShadow: false, receiveShadow: true });
  inst.register('column', createColumnShaftGeo(), mats.lacquer, { castShadow: true, receiveShadow: true });
  inst.register('plinth', createColumnPlinthGeo(), mats.marble, { castShadow: false, receiveShadow: true });
  inst.register('rafter', makeScaledBox(1, 1, 1, 0.3), mats.timberDark, { castShadow: false, receiveShadow: true });
  inst.register('wadang', createWadangGeo(), mats.roofRidge, { castShadow: false, receiveShadow: true });
  inst.register('ridgeBeast', createRidgeBeastGeo(), mats.roofRidge, { castShadow: false, receiveShadow: true });
  inst.register('post', createBalustradePostGeo(), mats.marble, { castShadow: false, receiveShadow: true });
  inst.register('chishou', createChishouGeo(), mats.marble, { castShadow: false, receiveShadow: true });
  // Additional V2-swapped instanced asset slots (sumeruWall sits flush on watertight castShadow marble core!)
  inst.register('sumeruWall', makeScaledBox(6, 5, 0.4, 0.2), mats.marble, { castShadow: false, receiveShadow: true });
  inst.register('balPanel', makeScaledBox(3, 1.5, 0.2, 0.2), mats.marbleCarved, { castShadow: false, receiveShadow: true });
  inst.register('latticeDoor', makeScaledBox(4, 8, 0.25, 0.2), mats.shojiGlow, { castShadow: false, receiveShadow: true });
  inst.register('chiwen', makeScaledBox(1.5, 4.2, 0.8, 0.2), mats.roofRidge, { castShadow: true, receiveShadow: true });
}

/**
 * Animated InstancedMesh for all eave-corner Wind Bells (风铃), castShadow=false (#25).
 * Automatically uses V2 Blender-sculpted `wind_bell.glb` when available!
 */
export function buildWindBells(anchors, mat, targetGroup, v2 = null, world = null) {
  if (!anchors.length) return () => {};
  let geo = null;
  let useMat = mat;
  const v2Bell = v2 ? v2.get('wind_bell') : null;
  if (v2Bell && v2Bell.meshes && v2Bell.meshes.length > 0) {
    geo = v2Bell.meshes[0].geometry;
    // Clone & tune baked aged-bronze material cleanly via v2Assets material calibration
    const baseM = v2Bell.meshes[0].material.clone();
    if (baseM.normalMap) baseM.normalScale?.set(1.25, 1.25);
    if (baseM.aoMap) baseM.aoMapIntensity = 1.15;
    baseM.color.setHex(0xb8ccd6);
    baseM.metalness = 0.48;
    baseM.roughness = 0.36;
    baseM.envMapIntensity = 1.65;
    baseM.emissive = new THREE.Color(0x243642);
    if (baseM.map) baseM.emissiveMap = baseM.map;
    baseM.emissiveIntensity = 0.18;
    baseM.userData = { ...(baseM.userData || {}), materialTag: 'bronze', patina: 'metal' };
    baseM.needsUpdate = true;
    useMat = baseM;
  } else {
    geo = createWindBellGeo();
  }
  const mesh = new THREE.InstancedMesh(geo, useMat, anchors.length);
  mesh.name = 'palace_wind_bells';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.patina = 'metal';

  const meta = anchors.map((a, i) => ({
    pos: a.pos.clone(),
    scale: a.scale ?? 1.0,
    phase: (i * 1.6180339) % (Math.PI * 2),
    freq: 1.05 + ((i * 37) % 100) * 0.0045,
    yaw: ((i * 73) % 360) * (Math.PI / 180),
  }));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const s = new THREE.Vector3();

  const state = { gust: 0.68, avgSwing: 0, peak: false, count: meta.length };
  let prevGust = 0.68;

  function updateBells(_dt, t) {
    const gust = 0.68 + 0.32 * Math.sin(t * 0.37) + 0.16 * Math.sin(t * 0.83 + 1.2);
    state.gust = gust;
    state.peak = prevGust <= 0.92 && gust > 0.92;
    prevGust = gust;
    let sumSwing = 0;
    for (let i = 0; i < meta.length; i++) {
      const b = meta[i];
      const swingX = Math.sin(t * b.freq + b.phase) * 0.14 * gust;
      const swingZ = Math.cos(t * b.freq * 0.78 + b.phase * 1.3) * 0.09 * gust;
      sumSwing += Math.abs(swingX) + Math.abs(swingZ);
      e.set(swingX, b.yaw, swingZ, 'YXZ');
      q.setFromEuler(e);
      s.setScalar(b.scale);
      m.compose(b.pos, q, s);
      mesh.setMatrixAt(i, m);
    }
    state.avgSwing = sumSwing / meta.length;
    mesh.instanceMatrix.needsUpdate = true;
  }

  updateBells(0, 0);
  mesh.computeBoundingSphere();
  targetGroup.add(mesh);
  updateBells.state = state;
  return updateBells;
}
