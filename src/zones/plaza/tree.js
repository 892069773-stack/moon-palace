// ============================================================================
//  src/zones/plaza/tree.js — Giant Ancient 月桂 Osmanthus Tree (off-axis at
//  x=+78, z=-465) with gnarled procedural trunk & branches, pale glowing
//  blossom clusters, falling petals, and 吴刚's giant axe embedded in the trunk.
//  Owner: @plaza
// ============================================================================
import * as THREE from 'three';
import {
  createRng,
  createBarkTextures,
  createOsmanthusBlossomSpriteTexture,
  createLaurelLeafSpriteTexture,
  safeMerge,
} from './textures.js';
import { PLAZA_TOP_Y } from './ground.js';

export const TREE_POS = { x: 78, z: -465 };

// Custom tapered, gnarled, fluted tube geometry along a CatmullRomCurve3
// Uses parallel-transport frames (zero Frenet inflection pinches/flips!)
function createTaperedBranchGeometry(points, rStart, rEnd, tubularSegs, radialSegs, fluteAmp = 0.08, twistTurns = 0.6) {
  const curve = new THREE.CatmullRomCurve3(points);
  const tangents = [];
  for (let i = 0; i <= tubularSegs; i++) tangents.push(curve.getTangentAt(i / tubularSegs).normalize());

  // Twist-free parallel-transport frame along the branch spine
  const normals = [];
  const binormals = [];
  const initUp = Math.abs(tangents[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  let N = new THREE.Vector3().crossVectors(tangents[0], initUp).normalize();
  let B = new THREE.Vector3().crossVectors(tangents[0], N).normalize();
  normals.push(N.clone());
  binormals.push(B.clone());
  const rotAxis = new THREE.Vector3();
  const qStep = new THREE.Quaternion();
  for (let i = 1; i <= tubularSegs; i++) {
    rotAxis.crossVectors(tangents[i - 1], tangents[i]);
    const sinA = rotAxis.length();
    if (sinA > 1e-5) {
      rotAxis.divideScalar(sinA);
      const angle = Math.acos(Math.max(-1, Math.min(1, tangents[i - 1].dot(tangents[i]))));
      qStep.setFromAxisAngle(rotAxis, angle);
      N = N.clone().applyQuaternion(qStep).normalize();
    } else {
      N = N.clone();
    }
    B = new THREE.Vector3().crossVectors(tangents[i], N).normalize();
    normals.push(N);
    binormals.push(B);
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const center = curve.getPointAt(t);
    const nVec = normals[i];
    const bVec = binormals[i];
    // Natural organic flare at base + smooth taper + gentle gnarled burl swelling
    const flare = Math.pow(Math.max(0, 1.0 - t * 3.5), 2.0) * 0.35 * rStart;
    const knot = 1.0 + 0.09 * Math.sin(t * Math.PI * 3.0 + rStart * 4.0) * Math.sin(t * Math.PI);
    const baseR = (rStart * (1 - t) + rEnd * t) * knot + flare;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const flute = 1.0
        + fluteAmp * Math.sin(theta * 5.0 + t * Math.PI * 2 * twistTurns)
        + fluteAmp * 0.45 * Math.cos(theta * 3.0 - t * Math.PI * 2.5);
      const r = baseR * flute;

      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const vx = center.x + r * (cos * nVec.x + sin * bVec.x);
      const vy = center.y + r * (cos * nVec.y + sin * bVec.y);
      const vz = center.z + r * (cos * nVec.z + sin * bVec.z);

      positions.push(vx, vy, vz);
      uvs.push(u * 2.0, t * 4.0);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Crossed 3-plane botanical sprig geometry (6 tris total! Full 3D volume from every angle, zero polygon facets)
function createBotanicalSprigGeometry(size = 1.65) {
  const parts = [];
  // 2 crossed vertical-tilted cards + 1 horizontal crown card -> soft volumetric blossom/leaf cluster
  const p1 = new THREE.PlaneGeometry(size, size * 0.86);
  p1.rotateX(0.18);
  parts.push(p1);

  const p2 = new THREE.PlaneGeometry(size, size * 0.86);
  p2.rotateY(Math.PI / 3);
  p2.rotateZ(-0.14);
  parts.push(p2);

  const p3 = new THREE.PlaneGeometry(size, size * 0.92);
  p3.rotateX(-Math.PI / 2 + 0.22);
  p3.rotateY(Math.PI / 6);
  p3.translate(0, size * 0.14, 0);
  parts.push(p3);

  return safeMerge(parts);
}

// Delicate sculpted 4-petal 桂花 (osmanthus blossom) geometry for drifting falling petals
function createOsmanthusPetalGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const petal = new THREE.CircleGeometry(0.058, 4);
    petal.scale(0.68, 1.32, 1.0);
    petal.rotateX(-Math.PI / 2 + 0.18);
    petal.rotateY(a);
    petal.translate(Math.cos(a) * 0.042, 0, Math.sin(a) * 0.042);
    parts.push(petal);
  }
  return safeMerge(parts);
}

// Build 吴刚's colossal crescent moon battle-axe deeply wedged into the tree trunk
function buildWuGangAxe(ctx, bronzeTex, axeAsset) {
  const axeGroup = new THREE.Group();
  axeGroup.name = 'wugang-axe';

  if (axeAsset && ctx.assets?.clone) {
    const v2Axe = ctx.assets.clone(axeAsset, {
      name: 'plaza_wugang_axe_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.05,
      normalScale: 1.1,
      envMapIntensity: 0.90,
    });
    if (v2Axe) {
      v2Axe.userData.patina = 'metal';
      axeGroup.add(v2Axe);
    }
  } else {
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x56677c,
    map: bronzeTex.map,
    bumpMap: bronzeTex.bumpMap,
    bumpScale: 0.045,
    roughness: 0.36,
    metalness: 0.78,
  });
  darkIronMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float aRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.4);
       totalEmissiveRadiance += vec3(0.28, 0.44, 0.68) * aRim;`
    );
  };
  darkIronMat.customProgramCacheKey = () => 'plaza-axe-iron';

  const steelEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xdff0ff,
    emissive: 0x88c4ff,
    emissiveIntensity: 0.52,
    roughness: 0.16,
    metalness: 0.94,
  });

  // Axe local frame: origin (0,0,0) = center of blade socket;
  // +X = cutting edge buried into trunk; -Y = long shaft extending outward
  const bodyParts = [];

  // 1. Massive forged crescent axe head (archaic Chinese 巨斧 / 月牙钺 silhouette)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.32, 0.34);
  bladeShape.quadraticCurveTo(0.45, 0.56, 1.18, 1.18);  // upper swept crescent horn
  bladeShape.quadraticCurveTo(1.52, 0.0, 1.18, -1.18);  // wide convex chopping belly
  bladeShape.quadraticCurveTo(0.45, -0.56, -0.32, -0.34); // lower swept crescent horn
  bladeShape.closePath();

  const bladeMain = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  bladeMain.translate(0, 0, -0.12);
  bodyParts.push(bladeMain);

  // Heavy bronze socket collar + rear counter-spike
  const socket = new THREE.CylinderGeometry(0.27, 0.29, 0.86, 8);
  socket.translate(-0.22, 0, 0);
  bodyParts.push(socket);

  const backSpike = new THREE.ConeGeometry(0.18, 0.78, 6);
  backSpike.rotateZ(Math.PI / 2);
  backSpike.translate(-0.76, 0, 0);
  bodyParts.push(backSpike);

  // 2. Colossal gently curved ancient shaft (~6.8 m long extending downward along -Y)
  const shaftPts = [
    new THREE.Vector3(-0.22,  0.82, 0),
    new THREE.Vector3(-0.22, -0.40, 0),
    new THREE.Vector3(-0.34, -2.20, 0),
    new THREE.Vector3(-0.26, -4.40, 0),
    new THREE.Vector3(-0.08, -6.20, 0),
  ];
  const shaft = createTaperedBranchGeometry(shaftPts, 0.17, 0.14, 14, 8, 0.03, 0.2);
  bodyParts.push(shaft);

  // Decorative cast-bronze reinforcement grip bands & heavy pommel ring
  for (const hy of [-1.2, -3.2, -5.0, -5.9]) {
    const band = new THREE.CylinderGeometry(0.20, 0.20, 0.18, 8);
    band.translate(-0.28 + (hy < -4 ? 0.14 : 0), hy, 0);
    bodyParts.push(band);
  }
  const pommel = new THREE.SphereGeometry(0.24, 8, 6);
  pommel.translate(-0.06, -6.32, 0);
  bodyParts.push(pommel);
  const pommelRing = new THREE.TorusGeometry(0.26, 0.045, 6, 12);
  pommelRing.translate(-0.06, -6.68, 0);
  bodyParts.push(pommelRing);

  // Top finial cap above axe eye
  const topCap = new THREE.ConeGeometry(0.21, 0.45, 6);
  topCap.translate(-0.22, 1.02, 0);
  bodyParts.push(topCap);

  const bodyMesh = new THREE.Mesh(safeMerge(bodyParts), darkIronMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.occluder = true;

  // 3. Gleaming moonlit sharpened crescent cutting edge along the blade front
  const edgeShape = new THREE.Shape();
  edgeShape.moveTo(0.92, 1.02);
  edgeShape.quadraticCurveTo(1.30, 0.0, 0.92, -1.02);
  edgeShape.lineTo(1.22, -1.24);
  edgeShape.quadraticCurveTo(1.62, 0.0, 1.22, 1.24);
  edgeShape.closePath();
  const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  edgeGeo.translate(0, 0, -0.04);
  const edgeMesh = new THREE.Mesh(edgeGeo, steelEdgeMat);
  edgeMesh.castShadow = false;

  axeGroup.add(bodyMesh, edgeMesh);
  }

  // Position axe so its gleaming forged crescent blade + lunar-steel edge is prominently visible
  // biting deeply into the sculpted trunk chop notch, with the banded ironwood shaft clear of the curb!
  axeGroup.position.set(-2.68, 5.28, 1.32);
  axeGroup.rotation.set(0.06, -0.36, -0.70);
  axeGroup.scale.setScalar(1.08);

  return axeGroup;
}

// ---------------------------------------------------------------------------
// Main Ancient Osmanthus Tree Builder
// ---------------------------------------------------------------------------
export async function buildOsmanthusTree(ctx, sharedUniforms, marbleMat, bronzeTex) {
  const rng = createRng(77183);
  const group = new THREE.Group();
  group.name = 'plaza-osmanthus-tree';
  group.position.set(TREE_POS.x, PLAZA_TOP_Y, TREE_POS.z);

  const [treeAsset, axeAsset] = await Promise.all([
    ctx.assets?.load?.('plaza/osmanthus_tree') ?? null,
    ctx.assets?.load?.('plaza/wugang_axe') ?? null,
  ]);

  // 1. Low Circular Carved Marble Tree Curb & Moon-Rockery Plinth
  const curbParts = [];
  const outerCurb = new THREE.CylinderGeometry(7.2, 7.6, 0.48, 16, 1, true);
  outerCurb.translate(0, 0.24, 0);
  const topRing = new THREE.RingGeometry(6.35, 7.25, 16);
  topRing.rotateX(-Math.PI / 2);
  topRing.translate(0, 0.48, 0);
  const innerCurb = new THREE.CylinderGeometry(6.35, 6.35, 0.48, 16, 1, true);
  innerCurb.scale(-1, 1, 1); // inward-facing normals
  innerCurb.translate(0, 0.24, 0);
  curbParts.push(outerCurb, topRing, innerCurb);
  const curbMesh = new THREE.Mesh(safeMerge(curbParts), marbleMat);
  curbMesh.castShadow = false;
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // Frosty earth mound + 5 sculptural Taihu garden rocks cradling the ancient roots
  const rockParts = [];
  const mound = new THREE.SphereGeometry(6.45, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.45);
  mound.scale(1, 0.16, 1);
  mound.translate(0, 0.05, 0);
  rockParts.push(mound);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const dist = 3.8 + rng() * 1.9;
    const rk = new THREE.IcosahedronGeometry(0.95 + rng() * 0.65, 3);
    const p = rk.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k);
      const n = 0.82
        + 0.18 * Math.sin(vx * 2.6 + vy * 2.1 + i * 1.7)
        + 0.10 * Math.cos(vz * 3.8 - vx * 2.9 + i);
      p.setXYZ(k, vx * n * 1.22, vy * n * 0.68, vz * n * 1.04);
    }
    rk.computeVertexNormals();
    rk.translate(Math.cos(a) * dist, 0.48, Math.sin(a) * dist);
    rockParts.push(rk);
  }
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x3b4557,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });
  const rockMesh = new THREE.Mesh(safeMerge(rockParts), rockMat);
  rockMesh.receiveShadow = true;
  rockMesh.castShadow = false;
  group.add(rockMesh);

  // 2. Ancient Gnarled Trunk, Buttress Roots & Sweeping Bonsai-Crooked Boughs
  //    Always compute exact deterministic canopyNodes so wispy botanical sprigs hug Blender boughs identically!
  const woodParts = [];
  const canopyNodes = []; // { pos: Vector3, radius: number }
  const useV2Tree = Boolean(treeAsset && ctx.assets?.clone);

  // Main deeply gnarled twisting trunk leaning asymmetrically west/plaza-ward
  const trunkPts = [
    new THREE.Vector3( 0.0, -0.3,  0.0),
    new THREE.Vector3(-0.25, 2.8,  0.42),
    new THREE.Vector3(-1.45, 5.8,  0.88),
    new THREE.Vector3(-2.65, 8.6,  0.18),
    new THREE.Vector3(-2.15, 11.4, -0.58),
    new THREE.Vector3(-2.78, 13.4, -0.15),
  ];
  if (!useV2Tree) woodParts.push(createTaperedBranchGeometry(trunkPts, 2.32, 1.06, 20, 12, 0.14, 1.15));

  // 6 dramatic surface buttress roots gripping the rockery mound
  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    const len = 4.6 + rng() * 1.6;
    const ry0 = 2.4 + rng() * 0.6;
    if (!useV2Tree) {
      const rootPts = [
        new THREE.Vector3(Math.cos(a) * 1.0, ry0, Math.sin(a) * 1.0),
        new THREE.Vector3(Math.cos(a) * (len * 0.45), 1.05, Math.sin(a) * (len * 0.45)),
        new THREE.Vector3(Math.cos(a + 0.14) * (len * 0.80), 0.42, Math.sin(a + 0.14) * (len * 0.80)),
        new THREE.Vector3(Math.cos(a + 0.20) * len, -0.15, Math.sin(a + 0.20) * len),
      ];
      woodParts.push(createTaperedBranchGeometry(rootPts, 0.78, 0.18, 10, 7, 0.08, 0.4));
    }
  }

  // 6 gnarled Tang-painting primary boughs + 2 windswept upper-plaza canopy shelves
  const boughSpecs = [
    { startY: 8.6,  dir: new THREE.Vector3(-1.00, 0.24,  0.22), len: 20.6, r0: 0.96, droop: 0.18, crook:  1.15 },
    { startY: 11.2, dir: new THREE.Vector3(-0.78, 0.72, -0.54), len: 18.8, r0: 0.90, droop: -0.05, crook: -1.10 },
    { startY: 12.6, dir: new THREE.Vector3(-0.24, 0.96,  0.14), len: 16.8, r0: 0.88, droop: -0.08, crook:  0.90 },
    { startY: 9.6,  dir: new THREE.Vector3(-0.46, 0.42,  0.86), len: 17.4, r0: 0.84, droop: 0.16, crook: -0.95 },
    { startY: 10.6, dir: new THREE.Vector3( 0.95, 0.50,  0.16), len: 17.0, r0: 0.85, droop: 0.12, crook:  1.10 },
    { startY: 11.4, dir: new THREE.Vector3( 0.64, 0.62, -0.78), len: 16.4, r0: 0.80, droop: 0.06, crook: -0.85 },
  ];

  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
  const upVec = new THREE.Vector3(0, 1, 0);
  for (const spec of boughSpecs) {
    const startT = Math.min(0.98, Math.max(0.50, spec.startY / 13.4));
    const p0 = trunkCurve.getPointAt(startT);
    const dir = spec.dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(dir, upVec).normalize();

    const p1 = p0.clone().addScaledVector(dir, spec.len * 0.25).addScaledVector(side, spec.crook * 0.95);
    p1.y += 1.45;
    const p2 = p0.clone().addScaledVector(dir, spec.len * 0.52).addScaledVector(side, -spec.crook * 0.85);
    p2.y += 0.85 - spec.droop * 1.4;
    const p3 = p0.clone().addScaledVector(dir, spec.len * 0.78).addScaledVector(side, spec.crook * 0.75);
    p3.y += 1.15 - spec.droop * 3.2;
    const p4 = p0.clone().addScaledVector(dir, spec.len).addScaledVector(side, -spec.crook * 0.35);
    p4.y -= spec.droop * 4.0;

    const bPts = [p0, p1, p2, p3, p4];
    if (!useV2Tree) woodParts.push(createTaperedBranchGeometry(bPts, spec.r0, spec.r0 * 0.22, 16, 7, 0.11, 0.85));
    canopyNodes.push({ pos: p4.clone(), radius: 4.5 });
    canopyNodes.push({ pos: p3.clone().add(new THREE.Vector3(0, 1.0, 0)), radius: 4.1 });

    const limbCurve = new THREE.CatmullRomCurve3(bPts);
    for (let s = 0; s < 3; s++) {
      const st = 0.38 + s * 0.26;
      const sp0 = limbCurve.getPointAt(st);
      const sideAngle = Math.atan2(dir.z, dir.x) + (s - 1) * 0.82 + (rng() - 0.5) * 0.38;
      const sLen = 5.4 + rng() * 4.2;
      const sDir = new THREE.Vector3(Math.cos(sideAngle), 0.18 + rng() * 0.36, Math.sin(sideAngle)).normalize();
      const sp1 = sp0.clone().addScaledVector(sDir, sLen * 0.48);
      sp1.y += 1.15; sp1.x += (rng() - 0.5) * 1.5; sp1.z += (rng() - 0.5) * 1.5;
      const sp2 = sp0.clone().addScaledVector(sDir, sLen);
      if (!useV2Tree) woodParts.push(createTaperedBranchGeometry([sp0, sp1, sp2], spec.r0 * 0.42, 0.10, 8, 5, 0.07, 0.4));
      canopyNodes.push({ pos: sp2.clone(), radius: 3.4 + rng() * 1.4 });
      canopyNodes.push({ pos: sp1.clone().add(new THREE.Vector3(0, 0.8, 0)), radius: 2.9 });

      for (let tw = 0; tw < 2; tw++) {
        const ta = sideAngle + (tw === 0 ? -0.65 : 0.65);
        const tLen = 2.8 + rng() * 2.2;
        const tp1 = sp2.clone().add(new THREE.Vector3(Math.cos(ta) * tLen, 0.4 + rng() * 1.2, Math.sin(ta) * tLen));
        if (!useV2Tree) woodParts.push(createTaperedBranchGeometry([sp2, tp1], 0.13, 0.04, 4, 4, 0.0, 0.0));
        canopyNodes.push({ pos: tp1, radius: 2.5 + rng() * 0.9 });
      }
    }
  }

  if (useV2Tree) {
    const v2Tree = ctx.assets.clone(treeAsset, {
      name: 'plaza_osmanthus_tree_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.05,
      normalScale: 1.2,
      envMapIntensity: 0.55,
    });
    if (v2Tree) {
      v2Tree.userData.patina = 'wood';
      group.add(v2Tree);
    }
  } else {
    const barkTex = createBarkTextures();
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8bd,
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.16,
      roughness: 0.82,
      metalness: 0.05,
    });
    barkMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float bRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.5);
         totalEmissiveRadiance += vec3(0.16, 0.24, 0.38) * bRim;`
      );
    };
    barkMat.customProgramCacheKey = () => 'plaza-osmanthus-bark';

    const trunkMesh = new THREE.Mesh(safeMerge(woodParts), barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkMesh.userData.occluder = true;
    group.add(trunkMesh);
  }

  // 3. Glowing Lunar-Sap Chop Wound (伐桂伤痕) where Wu Gang's axe bites the trunk
  const woundGeo = new THREE.CylinderGeometry(0.18, 0.44, 2.05, 6);
  woundGeo.scale(1.0, 1.0, 0.45);
  const woundMat = new THREE.MeshStandardMaterial({
    color: 0xdff2ff,
    emissive: 0x9ad4ff,
    emissiveIntensity: 1.55,
    roughness: 0.3,
  });
  const woundMesh = new THREE.Mesh(woundGeo, woundMat);
  woundMesh.position.set(-1.72, 4.62, 0.88);
  woundMesh.rotation.set(0.10, -0.36, -0.32);
  group.add(woundMesh);

  // 4. 吴刚's Giant Axe embedded in the trunk
  const axeGroup = buildWuGangAxe(ctx, bronzeTex, axeAsset);
  group.add(axeGroup);

  // 5. Layered Botanical Canopy: Feathery Evergreen Laurel Sprigs + Soft Translucent
  //    Multi-Floret Osmanthus Blossom Clusters (dimmed ~40%, zero flat paper cutouts!)
  const leafSprigGeo = createBotanicalSprigGeometry(2.55);
  const blossomSprigGeo = createBotanicalSprigGeometry(1.95);
  const leafSpriteTex = createLaurelLeafSpriteTexture();
  const blossomSpriteTex = createOsmanthusBlossomSpriteTexture();

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x2c4058,
    map: leafSpriteTex,
    alphaTest: 0.32,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
         vec3 lPos = instanceMatrix[3].xyz;
         transformed.x += sin(uTime * 0.85 + lPos.x * 0.22 + lPos.z * 0.2) * 0.08;
         #endif`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float fRim = pow(1.0 - max(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.2);
       totalEmissiveRadiance += vec3(0.08, 0.14, 0.24) * fRim;`
    );
  };
  leafMat.customProgramCacheKey = () => 'plaza-osmanthus-leaf-sprig';

  // Delicate low-luminance pale moon-gold/silver osmanthus florets so dark gnarled limbs read cleanly through!
  const blossomMat = new THREE.MeshStandardMaterial({
    color: 0xbab6aa,
    map: blossomSpriteTex,
    emissive: 0x777568,
    emissiveMap: blossomSpriteTex,
    emissiveIntensity: 0.20,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    roughness: 0.58,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  // Gentle nocturnal breeze sway + subtle lunar backlight translucency
  blossomMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
         vec3 iPos = instanceMatrix[3].xyz;
         float sway = sin(uTime * 0.9 + iPos.x * 0.25 + iPos.z * 0.22) * 0.14;
         transformed.x += sway;
         transformed.y += cos(uTime * 0.7 + iPos.z * 0.3) * 0.06;
         #endif`
      );
  };
  blossomMat.customProgramCacheKey = () => 'plaza-osmanthus-blossom-sprig';

  const leafMatrices = [];
  const leafColors = [];
  const blossomMatrices = [];
  const blossomColors = [];

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  for (const node of canopyNodes) {
    // Rich dark botanical laurel foliage pads under & inside the boughs
    const nLeaf = Math.max(6, Math.round(node.radius * 3.4));
    for (let i = 0; i < nLeaf; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * node.radius * 1.08;
      const ox = Math.cos(a) * dist;
      const oz = Math.sin(a) * dist;
      const oy = (rng() - 0.58) * node.radius * 0.58;
      dummy.position.set(node.pos.x + ox, node.pos.y + oy, node.pos.z + oz);
      dummy.rotation.set((rng() - 0.5) * 0.85, rng() * Math.PI * 2, (rng() - 0.5) * 0.85);
      const sc = (0.72 + rng() * 0.75) * (node.radius / 3.4);
      dummy.scale.set(sc * 1.12, sc * 0.86, sc * 1.12);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());
      cTmp.setHSL(0.58 + (rng() - 0.5) * 0.04, 0.26, 0.20 + rng() * 0.12);
      leafColors.push(cTmp.clone());
    }

    // Smaller, varied-density, airy 桂花 blossom clusters letting dark ancient branches read clearly through
    const nBlos = Math.max(5, Math.round(node.radius * 3.8));
    for (let i = 0; i < nBlos; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * node.radius * 1.12;
      const ox = Math.cos(a) * dist;
      const oz = Math.sin(a) * dist;
      const oy = (rng() * 0.78 - 0.14) * node.radius * 0.68;
      dummy.position.set(node.pos.x + ox, node.pos.y + oy, node.pos.z + oz);
      dummy.rotation.set((rng() - 0.5) * 1.05, rng() * Math.PI * 2, (rng() - 0.5) * 1.05);
      const sc = (0.42 + rng() * 0.48) * (node.radius / 3.4);
      dummy.scale.set(sc * 1.1, sc * 0.92, sc * 1.1);
      dummy.updateMatrix();
      blossomMatrices.push(dummy.matrix.clone());
      cTmp.setHSL(0.125 + (rng() - 0.5) * 0.045, 0.10 + rng() * 0.12, 0.43 + rng() * 0.18);
      blossomColors.push(cTmp.clone());
    }
  }

  const leafIM = new THREE.InstancedMesh(leafSprigGeo, leafMat, leafMatrices.length);
  leafIM.castShadow = true;
  leafIM.receiveShadow = true;
  leafIM.userData.occluder = true;
  leafMatrices.forEach((m, i) => { leafIM.setMatrixAt(i, m); leafIM.setColorAt(i, leafColors[i]); });
  leafIM.instanceMatrix.needsUpdate = true;
  if (leafIM.instanceColor) leafIM.instanceColor.needsUpdate = true;
  leafIM.computeBoundingSphere();

  const blossomIM = new THREE.InstancedMesh(blossomSprigGeo, blossomMat, blossomMatrices.length);
  blossomIM.castShadow = false;
  blossomIM.receiveShadow = false;
  blossomIM.renderOrder = 1;
  blossomMatrices.forEach((m, i) => { blossomIM.setMatrixAt(i, m); blossomIM.setColorAt(i, blossomColors[i]); });
  blossomIM.instanceMatrix.needsUpdate = true;
  if (blossomIM.instanceColor) blossomIM.instanceColor.needsUpdate = true;
  blossomIM.computeBoundingSphere();

  group.add(leafIM, blossomIM);

  // 6. Delicate Drifting Falling Osmanthus Petals (飘落桂花瓣) + Subtle Ground Petal Drift
  const petalGeo = createOsmanthusPetalGeometry();
  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff,
    emissive: 0xaad2ff,
    emissiveIntensity: 0.72,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const groundPetalMat = new THREE.MeshStandardMaterial({
    color: 0xdceafb,
    emissive: 0x8ebde8,
    emissiveIntensity: 0.42,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  const FALL_COUNT = 220;
  const fallIM = new THREE.InstancedMesh(petalGeo, petalMat, FALL_COUNT);
  fallIM.castShadow = false;
  fallIM.receiveShadow = false;
  const fallData = [];
  for (let i = 0; i < FALL_COUNT; i++) {
    const a = rng() * Math.PI * 2;
    const r = 3.0 + Math.sqrt(rng()) * 17.5;
    fallData.push({
      bx: Math.cos(a) * r - 2.0,
      bz: Math.sin(a) * r,
      startY: 11.0 + rng() * 17.5,
      y: rng() * 27.0,
      fallSpeed: 0.75 + rng() * 0.95,
      driftX: -0.65 - rng() * 0.55, // gentle drift west toward the plaza & pool
      driftZ: 0.25 + (rng() - 0.5) * 0.45,
      swayAmp: 0.8 + rng() * 1.4,
      swayFreq: 0.55 + rng() * 0.65,
      phase: rng() * Math.PI * 2,
      scale: 0.85 + rng() * 0.85,
    });
  }

  // Fallen delicate petals resting quietly around the tree base & eastern flagstones
  const GROUND_PETALS = 200;
  const groundPetalIM = new THREE.InstancedMesh(petalGeo, groundPetalMat, GROUND_PETALS);
  groundPetalIM.castShadow = false;
  groundPetalIM.receiveShadow = true;
  for (let i = 0; i < GROUND_PETALS; i++) {
    const a = rng() * Math.PI * 2;
    const r = 6.9 + Math.pow(rng(), 0.75) * 14.5;
    dummy.position.set(Math.cos(a) * r - 2.2, 0.035, Math.sin(a) * r + 0.8);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const s = 0.75 + rng() * 0.85;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    groundPetalIM.setMatrixAt(i, dummy.matrix);
  }
  groundPetalIM.instanceMatrix.needsUpdate = true;
  groundPetalIM.computeBoundingSphere();

  group.add(fallIM, groundPetalIM);

  // Per-frame animation for falling petals & faint lunar-sap pulse
  let gustBoost = 0;
  function triggerPetalGust(strength = 1.0) {
    gustBoost = Math.max(gustBoost, Math.min(2.2, strength));
  }

  function update(dt, t) {
    if (gustBoost > 0.001) gustBoost = Math.max(0, gustBoost - dt * 0.42);
    woundMat.emissiveIntensity = 1.45 + 0.28 * Math.sin(t * 1.2) + gustBoost * 1.35;
    const speedMul = 1.0 + gustBoost * 2.1;
    for (let i = 0; i < FALL_COUNT; i++) {
      const p = fallData[i];
      p.y -= p.fallSpeed * speedMul * dt;
      if (p.y < 0.08) {
        p.y = p.startY;
      }
      const progress = Math.max(0, p.startY - p.y);
      const px = p.bx + p.driftX * progress * 0.55 + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp;
      const pz = p.bz + p.driftZ * progress * 0.55 + Math.cos(t * p.swayFreq * 0.82 + p.phase) * p.swayAmp * 0.8;
      dummy.position.set(px, p.y, pz);
      dummy.rotation.set(
        t * 0.9 + p.phase,
        t * 0.7 + p.phase * 1.3,
        Math.sin(t * 1.1 + p.phase) * 0.8
      );
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      fallIM.setMatrixAt(i, dummy.matrix);
    }
    fallIM.instanceMatrix.needsUpdate = true;
  }

  // Run one initial tick and compute generous bounding sphere for moving petals
  update(0.016, 0);
  fallIM.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, 14, 0), 34);

  return { group, update, triggerPetalGust };
}
