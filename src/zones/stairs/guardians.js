// ============================================================================
//  Colossal SDF-Sculpted Tang Stone Guardian Lions (石狻猊 / 石狮) Facing DOWN
//  (owner: @stairs)
//  3 pairs placed on the 3 landings (y = 60, 120, 180) at x = ±24.4, facing
//  down-slope (+Z). Sculpted via smooth-union SDF + Surface Nets + Taubin
//  smoothing so haunches, proud chest, forelegs, snarling jaws, brow ridge,
//  and sweeping fluted mane fuse into ONE monolithic ancient Tang granite
//  sculpture — ZERO detached bubble spheres and ZERO orthogonal bricks!
//  Total: 3 draw calls (~19k tris across all 6 colossal lions!).
// ============================================================================
import * as THREE from 'three';
import { mergeSafe, makeBox } from './geomUtils.js';
import { bakeSculptedSDF, sdfCapsule, sdfSphere, sdfEllipsoid } from '../../characters/petrified/sdfSculpt.js';
import { enhanceStairsMaterial } from './v2MatEnhance.js';

/**
 * Tiered Chinese 须弥座 (Sumeru pedestal) supporting each colossal lion.
 * Origin at bottom center (y = 0), top surface at y = 3.1 m.
 */
function createSumeruPedestalGeometry() {
  const parts = [];
  parts.push(makeBox(5.8, 0.55, 7.6, 0, 0.275, 0));
  parts.push(makeBox(5.2, 0.42, 7.0, 0, 0.76, 0));
  parts.push(makeBox(4.7, 0.26, 6.4, 0, 1.10, 0));
  parts.push(makeBox(4.1, 1.05, 5.7, 0, 1.75, 0));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(makeBox(0.55, 1.05, 0.55, sx * 2.05, 1.75, sz * 2.85));
    }
    parts.push(makeBox(0.18, 0.75, 1.6, sx * 2.08, 1.75, 0));
  }
  parts.push(makeBox(4.8, 0.28, 6.5, 0, 2.41, 0));
  parts.push(makeBox(5.4, 0.42, 7.2, 0, 2.76, 0));
  parts.push(makeBox(5.0, 0.14, 6.8, 0, 3.03, 0));
  return mergeSafe(parts);
}

/**
 * Sculpt ONE monumental seated Tang Chinese Stone Guardian Lion (~7.5 m tall)
 * via smooth-union SDF + Surface Nets + granite erosion sculpting.
 * Local coordinates: y = 0 sits cleanly atop Sumeru pedestal, faces +Z (down-slope).
 */
function createGuardianLionGeometry(isMale) {
  const prims = [];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---- 1. Seated Haunches, Folded Thighs & Planted Rear Paws ----
  prims.push(sdfEllipsoid(v(0, 1.45, -1.28), 1.55, 1.42, 1.78, 0.45, 0.2));
  for (const s of [-1, 1]) {
    // Muscular folded haunch & tucked shin
    prims.push(sdfCapsule(v(s * 1.18, 1.85, -1.55), v(s * 1.46, 0.95, -0.82), 0.88, 0.72, 0.42, 0.2));
    prims.push(sdfCapsule(v(s * 1.46, 0.95, -0.82), v(s * 1.42, 0.42, 0.05), 0.56, 0.50, 0.30, 0.1));
    // Broad grounded rear paw
    prims.push(sdfCapsule(v(s * 1.42, 0.38, -0.05), v(s * 1.42, 0.32, 0.65), 0.52, 0.46, 0.22, 0.0));
  }

  // ---- 2. Sweeping Arched Back, Proud Imperial Chest & Collar Bell ----
  prims.push(sdfCapsule(v(0, 1.65, -1.12), v(0, 3.85, 0.58), 1.32, 1.66, 0.55, 0.3));
  prims.push(sdfEllipsoid(v(0, 3.92, 0.92), 1.68, 1.62, 1.48, 0.45, 0.3));
  // Broad muscular shoulder caps
  for (const s of [-1, 1]) {
    prims.push(sdfEllipsoid(v(s * 1.38, 4.18, 0.78), 0.92, 1.05, 0.98, 0.42, 0.3));
  }
  // Carved hanging chest medallion bell (铜铃)
  prims.push(sdfSphere(v(0, 3.32, 2.28), 0.44, 0.24, 0.4));

  // ---- 3. Powerful Forelegs, Clawed Paws & Brocade Orb / Cub ----
  for (const s of [-1, 1]) {
    const isOrbPaw = isMale && s === -1;
    const isRaisedPaw = !isMale && s === 1;

    const pSh = v(s * 1.38, 4.02, 0.85);
    const pEl = v(s * 1.54, 2.38, 0.80);
    const pWr = isOrbPaw
      ? v(s * 1.24, 1.52, 1.92)
      : isRaisedPaw
        ? v(s * 1.28, 1.28, 1.88)
        : v(s * 1.32, 0.56, 1.84);

    prims.push(sdfCapsule(pSh, pEl, 0.68, 0.56, 0.38, 0.2));
    prims.push(sdfCapsule(pEl, pWr, 0.55, 0.48, 0.32, 0.2));
    // Swept Tang elbow flame-tuft fin fused cleanly behind elbow
    prims.push(sdfCapsule(v(s * 1.62, 2.48, 0.55), v(s * 1.72, 1.88, -0.05), 0.42, 0.24, 0.28, 0.9));

    // Heavy clawed front paw
    const pawTip = v(pWr.x, Math.max(0.32, pWr.y - 0.16), pWr.z + 0.65);
    prims.push(sdfCapsule(pWr, pawTip, 0.54, 0.48, 0.24, 0.0));

    if (isOrbPaw) {
      // Carved brocade sphere (绣球) fused firmly under paw & pedestal
      prims.push(sdfSphere(v(pWr.x, 0.78, 2.15), 0.78, 0.16, 0.5));
    } else if (isRaisedPaw) {
      // Crouching stone guardian cub sculpted beneath west lion's raised paw
      prims.push(sdfCapsule(v(pWr.x + 0.15, 0.48, 1.85), v(pWr.x - 0.38, 0.64, 2.45), 0.52, 0.42, 0.22, 0.3));
    }
  }

  // ---- 4. Sculpted Tang Lion Head, Roaring Maw & Flowing Carved Mane ----
  // Slight inward turn + fierce downward tilt glaring down the staircase
  const headTurn = isMale ? -0.14 : 0.14;
  const headMat = new THREE.Matrix4().compose(
    v(0, 5.26, 1.10),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.28, headTurn, 0, 'YXZ')),
    v(1, 1, 1)
  );
  const hPt = (x, y, z) => v(x, y, z).applyMatrix4(headMat);

  // Thick muscular neck pillar fusing chest into cranium
  prims.push(sdfCapsule(hPt(0, -0.85, -0.45), hPt(0, 0.55, 0.08), 1.32, 1.18, 0.48, 0.4));

  // Broad monumental feline cranium + chiselled brow ridge overhang
  prims.push(sdfEllipsoid(hPt(0, 0.62, 0.12), 1.24, 1.16, 1.24, 0.38, 0.1));
  prims.push(sdfCapsule(hPt(-0.92, 1.12, 1.08), hPt(0.92, 1.12, 1.08), 0.38, 0.38, 0.28, 0.0));

  // Recessed fierce eye sockets carved beneath the overhanging brow!
  for (const s of [-1, 1]) {
    prims.push(sdfSphere(hPt(s * 0.54, 0.78, 1.28), 0.30, 0.14, 0, true));
    // Strong carved cheekbone jowl & swept feline ear
    prims.push(sdfCapsule(hPt(s * 0.68, 0.28, 0.96), hPt(s * 1.02, 0.36, 0.45), 0.48, 0.46, 0.28, 0.1));
    prims.push(sdfCapsule(hPt(s * 0.96, 1.26, 0.05), hPt(s * 1.34, 1.72, -0.35), 0.34, 0.20, 0.24, 0.1));
  }

  // Broad feline snout, flared nostrils & open roaring lower jaw
  prims.push(sdfCapsule(hPt(-0.42, 0.34, 1.46), hPt(0.42, 0.34, 1.46), 0.52, 0.52, 0.28, 0.0));
  prims.push(sdfSphere(hPt(0, 0.52, 1.84), 0.36, 0.22, 0.0));
  // Open roaring mouth cavity subtraction + heavy chin/beard jaw below!
  prims.push(sdfSphere(hPt(0, -0.05, 1.72), 0.46, 0.16, 0, true));
  prims.push(sdfCapsule(hPt(-0.36, -0.52, 1.32), hPt(0.36, -0.52, 1.32), 0.42, 0.42, 0.25, 0.1));
  prims.push(sdfCapsule(hPt(0, -0.58, 1.38), hPt(0, -1.04, 1.15), 0.42, 0.28, 0.26, 0.9));

  // Flowing sculpted Tang mane-shawl (continuous sweeping mane locks fused around
  // crown, cheeks, nape & shoulders with carved stone-fold ridges — ZERO spheres/bricks!)
  const maneLocks = 10;
  for (let k = 0; k < maneLocks; k++) {
    const a = -Math.PI * 0.18 + (Math.PI * 1.36 * k) / (maneLocks - 1);
    const pRoot = hPt(Math.cos(a) * 1.12, Math.sin(a) * 1.05 + 0.58, 0.08);
    const pTip = hPt(Math.cos(a) * 1.56, Math.sin(a) * 1.28 + 0.05, -1.18);
    prims.push(sdfCapsule(pRoot, pTip, 0.48, 0.36, 0.36, 1.0));
  }
  // Dorsal mane ridge crest cascading smoothly down upper spine
  prims.push(sdfCapsule(hPt(0, 1.62, -0.15), hPt(0, 0.48, -1.78), 0.56, 0.48, 0.38, 1.0));

  // ---- 5. Sweeping S-Curved Carved Flame Tail ----
  const tailPts = [
    v(0, 1.35, -2.55),
    v(0.16, 2.08, -2.85),
    v(0.28, 3.08, -2.42),
    v(0.08, 3.98, -1.72),
    v(0, 4.65, -1.15),
  ];
  for (let i = 0; i < tailPts.length - 1; i++) {
    prims.push(sdfCapsule(tailPts[i], tailPts[i + 1], 0.36 - i * 0.02, 0.33 - i * 0.02, 0.26, 0.8));
  }
  prims.push(sdfCapsule(v(0, 4.48, -1.25), v(0, 5.15, -1.05), 0.48, 0.28, 0.26, 1.0));

  // Bake into ONE monolithic Tang granite sculpture (~3.2k tris, crisp carved folds & erosion!)
  const geom = bakeSculptedSDF(prims, {
    voxelSize: 0.24,
    smoothIters: 3,
    foldStrength: 0.075,
    erosionStrength: 0.038,
    seed: isMale ? 701 : 709,
  });

  // Ground cleanly onto pedestal top (y = 0)
  geom.computeBoundingBox();
  geom.translate(0, -geom.boundingBox.min.y - 0.06, 0);
  return geom;
}

/**
 * Place 3 pairs of colossal Tang stone guardian lions on landings y = 60, 120, 180.
 */
export function buildGuardianLions(profile, mats, assets = null) {
  const group = new THREE.Group();
  group.name = 'guardianLions';

  const landings = profile.landings;
  const pedHeight = 3.1;
  const lionX = 24.4;

  const pedAsset = assets?.get?.('stairs/guardian_pedestal') || null;
  const eastAsset = assets?.get?.('stairs/guardian_lion_east') || null;
  const westAsset = assets?.get?.('stairs/guardian_lion_west') || null;

  const pedMatrices = [];
  const pedColors = [];
  const eastMatrices = [];
  const eastColors = [];
  const westMatrices = [];
  const westColors = [];

  const dummy = new THREE.Object3D();
  for (let i = 0; i < landings.length; i++) {
    const L = landings[i];
    const zPos = L.zCenter + 1.4;
    const v = 0.94 + i * 0.04;
    const c = new THREE.Color(v, v, v * 1.03);

    // West side (female guardian w/ crouching cub)
    dummy.position.set(-lionX, L.y, zPos);
    dummy.rotation.set(0, 0.10, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    pedMatrices.push(dummy.matrix.clone());
    pedColors.push(c);

    dummy.position.set(-lionX, L.y + pedHeight, zPos);
    dummy.updateMatrix();
    westMatrices.push(dummy.matrix.clone());
    westColors.push(c);

    // East side (male guardian w/ carved brocade orb)
    dummy.position.set(lionX, L.y, zPos);
    dummy.rotation.set(0, -0.10, 0);
    dummy.updateMatrix();
    pedMatrices.push(dummy.matrix.clone());
    pedColors.push(c);

    dummy.position.set(lionX, L.y + pedHeight, zPos);
    dummy.updateMatrix();
    eastMatrices.push(dummy.matrix.clone());
    eastColors.push(c);
  }

  const instOpts = (name, colors, isLionSculpt = false) => ({
    name,
    castShadow: true,
    receiveShadow: true,
    occluder: true,
    colors,
    onMaterial: (m) => enhanceStairsMaterial(m, {
      colorRGB: isLionSculpt ? [1.22, 1.26, 1.36] : [1.16, 1.21, 1.30],
      aoMapIntensity: isLionSculpt ? 0.94 : 0.78,
      normalScale: isLionSculpt ? 1.42 : 1.18,
      envMapIntensity: isLionSculpt ? 1.16 : 1.12,
      bounceColor: isLionSculpt ? [0.15, 0.20, 0.30] : [0.19, 0.25, 0.36],
      rimColor: [0.24, 0.30, 0.44],
      lionStone: isLionSculpt,
      eaveWeathering: !isLionSculpt,
      cacheTag: isLionSculpt ? 'guardian_lion_v45' : 'guardian_ped_v45',
    }),
    materialTag: 'stone',
  });

  if (pedAsset) {
    const inst = assets.instanced(pedAsset, pedMatrices, instOpts('guardianPedestalsV2', pedColors, false));
    if (inst) group.add(inst);
  } else {
    const pedMesh = new THREE.InstancedMesh(createSumeruPedestalGeometry(), mats.carvedMat, pedMatrices.length);
    pedMesh.name = 'guardianPedestals';
    pedMesh.castShadow = true;
    pedMesh.receiveShadow = true;
    pedMesh.userData.occluder = true;
    pedMatrices.forEach((m, i) => { pedMesh.setMatrixAt(i, m); pedMesh.setColorAt(i, pedColors[i]); });
    pedMesh.instanceMatrix.needsUpdate = true;
    if (pedMesh.instanceColor) pedMesh.instanceColor.needsUpdate = true;
    pedMesh.computeBoundingSphere();
    group.add(pedMesh);
  }

  if (eastAsset) {
    const inst = assets.instanced(eastAsset, eastMatrices, instOpts('guardianLionsEastV2', eastColors, true));
    if (inst) group.add(inst);
  } else {
    const eastMesh = new THREE.InstancedMesh(createGuardianLionGeometry(true), mats.carvedMat, eastMatrices.length);
    eastMesh.name = 'guardianLionsEast';
    eastMesh.castShadow = true;
    eastMesh.receiveShadow = true;
    eastMesh.userData.occluder = true;
    eastMatrices.forEach((m, i) => { eastMesh.setMatrixAt(i, m); eastMesh.setColorAt(i, eastColors[i]); });
    eastMesh.instanceMatrix.needsUpdate = true;
    if (eastMesh.instanceColor) eastMesh.instanceColor.needsUpdate = true;
    eastMesh.computeBoundingSphere();
    group.add(eastMesh);
  }

  if (westAsset) {
    const inst = assets.instanced(westAsset, westMatrices, instOpts('guardianLionsWestV2', westColors, true));
    if (inst) group.add(inst);
  } else {
    const westMesh = new THREE.InstancedMesh(createGuardianLionGeometry(false), mats.carvedMat, westMatrices.length);
    westMesh.name = 'guardianLionsWest';
    westMesh.castShadow = true;
    westMesh.receiveShadow = true;
    westMesh.userData.occluder = true;
    westMatrices.forEach((m, i) => { westMesh.setMatrixAt(i, m); westMesh.setColorAt(i, westColors[i]); });
    westMesh.instanceMatrix.needsUpdate = true;
    if (westMesh.instanceColor) westMesh.instanceColor.needsUpdate = true;
    westMesh.computeBoundingSphere();
    group.add(westMesh);
  }

  // Contact-AO shadow pad directly beneath all 6 colossal lions' paws & haunches on Sumeru pedestals (1 draw!)
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 128;
  padCanvas.height = 128;
  const pCtx = padCanvas.getContext('2d');
  const pGrad = pCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
  pGrad.addColorStop(0.0, 'rgba(6, 9, 14, 0.88)');
  pGrad.addColorStop(0.62, 'rgba(8, 12, 18, 0.62)');
  pGrad.addColorStop(1.0, 'rgba(8, 12, 18, 0.0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 128, 128);
  const padTex = new THREE.CanvasTexture(padCanvas);
  const padGeom = new THREE.PlaneGeometry(4.4, 5.8);
  padGeom.rotateX(-Math.PI * 0.5);
  const padMat = new THREE.MeshBasicMaterial({
    map: padTex,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const padIM = new THREE.InstancedMesh(padGeom, padMat, pedMatrices.length);
  padIM.name = 'guardianLionContactAO';
  padIM.castShadow = false;
  padIM.receiveShadow = false;
  padIM.userData.patina = false;
  padIM.userData.skipPatina = true;
  const padDummy = new THREE.Object3D();
  for (let i = 0; i < landings.length; i++) {
    const L = landings[i];
    const zPos = L.zCenter + 1.4;
    padDummy.position.set(-lionX, L.y + pedHeight + 0.025, zPos + 0.15);
    padDummy.rotation.set(0, 0.10, 0);
    padDummy.updateMatrix();
    padIM.setMatrixAt(i * 2, padDummy.matrix);
    padDummy.position.set(lionX, L.y + pedHeight + 0.025, zPos + 0.15);
    padDummy.rotation.set(0, -0.10, 0);
    padDummy.updateMatrix();
    padIM.setMatrixAt(i * 2 + 1, padDummy.matrix);
  }
  padIM.instanceMatrix.needsUpdate = true;
  padIM.computeBoundingSphere();
  group.add(padIM);

  group.userData.updateLOD = (camera) => {
    if (!camera) return;
    const p = camera.position;
    const inCityStreet = p.y < 18 && p.z > 242;
    group.visible = !inCityStreet && p.z <= 480 && p.z >= -350;
  };

  return group;
}
