// ============================================================================
//  14+ Crisp Slender Human SDF-Sculpted Petrified Climber Poses (owner: @stairs)
//  Tuned per #62 for unmistakable HUMAN legibility at 3–40+ m:
//   - Tight smooth-min k = 0.03–0.05 m + 1 gentle Taubin pass (NO seal/goat blobs!)
//   - Slender anatomical limbs with crisp elbows/knees, distinct NECK & HEAD,
//     clear negative space between arms & torso, splayed reaching fingers
//   - Separate thin sculpted open-front HOOD SHELL with dark recessed face cavity
//     & thin draped cloak/robe folds merged cleanly into 1 BufferGeometry/pose!
//
//  Local pose coordinates:
//    -Z = uphill (toward moon/palace), +Z = downhill, +Y = up, y=0 = ground.
// ============================================================================
import * as THREE from 'three';
import { mergeSafe, prepGeometry, makeLimbBetween } from '../../zones/stairs/geomUtils.js';
import { bakeSculptedSDF, sdfCapsule } from './sdfSculpt.js';

const DEG = Math.PI / 180;

function makeNode(localPos, rotDeg = [0, 0, 0], parent = null) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rotDeg[0] * DEG, rotDeg[1] * DEG, rotDeg[2] * DEG, 'XYZ')
  );
  m.compose(new THREE.Vector3(...localPos), q, new THREE.Vector3(1, 1, 1));
  if (parent) m.premultiply(parent);
  return m;
}

function worldPt(mat, x = 0, y = 0, z = 0) {
  return new THREE.Vector3(x, y, z).applyMatrix4(mat);
}

/**
 * Build a thin open-front pilgrim hood shell wrapping around the back/crown/cheeks
 * of the sculpted head, with a DARK shadowed inner cavity framing the face (#62.2).
 */
function buildThinHoodShell(headM, chestM, s) {
  const parts = [];
  // Open-front arched hood shell (theta sweeps 225° around back & sides, open at -Z face!)
  // SphereGeometry phiStart=0 is +X, phi=PI/2 is -Z (front face), phi=PI is -X, phi=3PI/2 is +Z (back)
  // Leave front opening around phi = PI/2 ± 0.95 rad -> start at PI/2 + 0.92, length = 2PI - 1.84
  const cowlOuter = new THREE.SphereGeometry(0.145 * s, 9, 6, Math.PI * 0.5 + 0.92, Math.PI * 2 - 1.84, 0.08, Math.PI * 0.84);
  cowlOuter.scale(0.95, 1.15, 1.18);
  cowlOuter.translate(0, 0.02 * s, 0.025 * s);
  cowlOuter.applyMatrix4(headM);
  parts.push(prepGeometry(cowlOuter, { color: 0xeaeef5, includeColor: true }));

  // Dark inner lining of the hood so the face sits inside a genuine shadow recess!
  const cowlInner = new THREE.SphereGeometry(0.132 * s, 8, 5, Math.PI * 0.5 + 0.88, Math.PI * 2 - 1.76, 0.12, Math.PI * 0.80);
  cowlInner.scale(-0.95, 1.12, 1.14); // Inverted X flips normals inward into the face cavity!
  cowlInner.translate(0, 0.02 * s, 0.025 * s);
  cowlInner.applyMatrix4(headM);
  parts.push(prepGeometry(cowlInner, { color: 0x222630, includeColor: true }));

  // Pointed trailing cowl tail draping down onto nape/shoulders
  const hoodBack = worldPt(headM, 0, 0.04 * s, 0.12 * s);
  const hoodPeak = worldPt(headM, 0, -0.02 * s, 0.25 * s);
  const napeAnchor = worldPt(chestM, 0, 0.03 * s, 0.10 * s);
  parts.push(prepGeometry(makeLimbBetween(hoodBack, hoodPeak, 0.095 * s, 0.028 * s, 6, 1, false), { color: 0xe6ebf3, includeColor: true }));
  parts.push(prepGeometry(makeLimbBetween(hoodPeak, napeAnchor, 0.055 * s, 0.115 * s, 6, 1, false), { color: 0xdce2ec, includeColor: true }));

  return parts;
}

/**
 * Build a thin, graceful pleated stone cloak shell anchored tightly behind the shoulders
 * (never hiding outstretched arms, slender neck, head, or splayed legs!).
 */
function buildThinCloakShell(pLSh, pRSh, backPt, drift, length, flare, s) {
  const segU = 5;
  const segV = 5;
  const thick = 0.038 * s;

  const topSpan = new THREE.Vector3().subVectors(pRSh, pLSh);
  const rightDir = topSpan.clone().normalize();
  const shoulderW = Math.max(0.28 * s, topSpan.length() * 0.76);
  const topMid = new THREE.Vector3().addVectors(pLSh, pRSh).multiplyScalar(0.5);
  const backOffset = new THREE.Vector3().subVectors(backPt, topMid);
  if (backOffset.lengthSq() < 1e-4) backOffset.set(0, 0, 0.08 * s);
  else backOffset.normalize().multiplyScalar(0.08 * s);

  const flowDir = new THREE.Vector3(...drift).normalize();
  const outNormal = new THREE.Vector3().crossVectors(flowDir, rightDir);
  if (outNormal.lengthSq() < 1e-4) outNormal.set(0, 0.3, 1);
  outNormal.normalize();
  if (outNormal.dot(backOffset) < 0) outNormal.negate();

  const triCross = new THREE.Vector3().crossVectors(rightDir, flowDir);
  const flipWinding = triCross.dot(outNormal) < 0;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const halfW = shoulderW * 0.5 * (1 + Math.pow(v, 0.85) * (flare - 1));
    // Soft drape hugging the spine at v=0, curving gracefully down onto treads/knees without hanging tabs!
    const arch = Math.sin(v * Math.PI) * 0.028 * s;
    const gravityDrop = Math.pow(v, 1.55) * 0.18 * s;
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (2 * iu) / segU;
      // Deeper organic fabric folds + irregular tattered hem ripple
      const pleat = (Math.cos(u * Math.PI * 2.0) * 0.024 + Math.sin(u * Math.PI * 3.0 + v * 2.0) * 0.010) * s * (0.15 + 0.85 * v);
      const wrapBack = (1 - u * u) * 0.048 * s * (1 - v * 0.35);
      // Anchor top collar (v=0) solidly INSIDE the shoulder/spine so it never floats!
      const spineClear = (0.01 + 0.048 * Math.sin(v * Math.PI * 0.7)) * s;

      const p = topMid
        .clone()
        .addScaledVector(rightDir, u * halfW)
        .addScaledVector(flowDir, v * length * 0.84 * s * (1 - 0.16 * v))
        .addScaledVector(outNormal, spineClear + arch + pleat + wrapBack);
      p.y -= gravityDrop;
      // Organic slightly uneven hem edge
      if (iv === segV) p.y += Math.sin(u * 4.5) * 0.03 * s;
      positions.push(p.x, p.y, p.z);
      uvs.push(iu / segU, v);
    }
  }

  const layerVerts = (segU + 1) * (segV + 1);
  for (let i = 0; i < layerVerts; i++) {
    positions.push(
      positions[i * 3] - outNormal.x * thick,
      positions[i * 3 + 1] - outNormal.y * thick,
      positions[i * 3 + 2] - outNormal.z * thick
    );
    uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu, b = a + 1, c = a + stride, d = c + 1;
      const a2 = a + layerVerts, b2 = b + layerVerts, c2 = c + layerVerts, d2 = d + layerVerts;
      if (!flipWinding) {
        indices.push(a, b, c, b, d, c);
        indices.push(a2, c2, b2, b2, c2, d2);
      } else {
        indices.push(a, c, b, b, c, d);
        indices.push(a2, b2, c2, b2, d2, c2);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const prepped = prepGeometry(g, { color: 0xe6ebf4, includeColor: true });
  prepped.userData.isCloak = true;
  return prepped;
}

/**
 * Append crisp, slender human SDF primitives (tight k = 0.03–0.05 m) AND
 * thin crisp detail meshes (splayed reaching fingers, thin open-front hood with
 * dark face cavity, graceful thin draped cloak) into `prims` & `extras`.
 */
function addSlenderHuman(prims, extras, spec) {
  const s = spec.scale ?? 1.0;

  // True slender human proportions (gaunt ancient pilgrim — clear negative space!)
  const pelvisW = 0.125 * s;
  const shoulderW = 0.215 * s;
  const torsoLower = 0.26 * s;
  const torsoUpper = 0.30 * s;
  const neckLen = 0.135 * s; // Clear distinct NECK!
  const upperArmLen = 0.33 * s;
  const forearmLen = 0.31 * s;
  const thighLen = 0.45 * s;
  const shinLen = 0.44 * s;
  const missing = spec.missingLimb || null;

  const pelvisM = makeNode(spec.pelvis || [0, 0.92 * s, 0], spec.pelvisRot || [0, 0, 0]);
  const spineM = makeNode([0, torsoLower, 0], spec.spine || [0, 0, 0], pelvisM);
  const chestM = makeNode([0, torsoUpper, 0], spec.chest || [0, 0, 0], spineM);
  const neckM = makeNode([0, neckLen, 0], spec.neck || [0, 0, 0], chestM);
  const headM = makeNode([0, 0.115 * s, 0], spec.head || [0, 0, 0], neckM);

  const lShM = makeNode([-shoulderW, -0.02 * s, 0], spec.lShoulder || [0, 0, 22], chestM);
  const lElM = makeNode([0, -upperArmLen, 0], spec.lElbow || [24, 0, 0], lShM);
  const rShM = makeNode([shoulderW, -0.02 * s, 0], spec.rShoulder || [0, 0, -22], chestM);
  const rElM = makeNode([0, -upperArmLen, 0], spec.rElbow || [24, 0, 0], rShM);

  const lHipM = makeNode([-pelvisW, -0.04 * s, 0], spec.lHip || [0, 0, 6], pelvisM);
  const lKneeM = makeNode([0, -thighLen, 0], spec.lKnee || [-12, 0, 0], lHipM);
  const rHipM = makeNode([pelvisW, -0.04 * s, 0], spec.rHip || [0, 0, -6], pelvisM);
  const rKneeM = makeNode([0, -thighLen, 0], spec.rKnee || [-12, 0, 0], rHipM);

  const pPelvis = worldPt(pelvisM);
  const pSpine = worldPt(spineM);
  const pChest = worldPt(chestM);
  const pNeck = worldPt(neckM);
  const pLSh = worldPt(lShM);
  const pRSh = worldPt(rShM);

  // ---- 1. Slender Torso, Tapered Waist & Defined Ribcage (tight k = 0.04–0.05 m!) ----
  prims.push(sdfCapsule(pPelvis, pSpine, 0.135 * s, 0.112 * s, 0.048 * s, 0.7));
  prims.push(sdfCapsule(pSpine, pChest, 0.112 * s, 0.155 * s, 0.052 * s, 0.7));
  // Collarbone/shoulder bridge (slender, crisp!)
  prims.push(sdfCapsule(pLSh, pRSh, 0.088 * s, 0.088 * s, 0.048 * s, 0.6));

  // Subtle tapered robe waist-skirt wrapping pelvis (tight enough that legs stay distinct!)
  if (spec.robeSkirt !== false) {
    const skirtDir = worldPt(pelvisM, 0, -0.26 * s, 0.04 * s);
    prims.push(sdfCapsule(pPelvis, skirtDir, 0.145 * s, 0.185 * s, 0.065 * s, 1.0));
  }

  // ---- 2. Distinct SLENDER NECK + Crisp Sculpted HEAD (k = 0.028 m!) ----
  prims.push(sdfCapsule(pChest, pNeck, 0.066 * s, 0.056 * s, 0.032 * s, 0.1));
  if (missing !== 'head') {
    const pHeadTop = worldPt(headM, 0, 0.085 * s, 0.01 * s);
    const pChin = worldPt(headM, 0, -0.075 * s, -0.05 * s);
    prims.push(sdfCapsule(pChin, pHeadTop, 0.072 * s, 0.102 * s, 0.032 * s, 0.0));

    if (spec.hooded) {
      // Separate thin sculpted hood shell with dark face cavity (NO swollen helmet!)
      extras.push(...buildThinHoodShell(headM, chestM, s));
    }
  }

  // ---- 3. Slender Articulated Arms (k = 0.032 m) + Crisp Splayed Fingers! ----
  const addArm = (shM, elM, sideTag) => {
    if (missing === `${sideTag}Arm`) return;
    const pS = worldPt(shM);
    const pE = worldPt(elM);
    prims.push(sdfCapsule(pS, pE, 0.066 * s, 0.055 * s, 0.036 * s, 0.35));
    if (missing === `${sideTag}Forearm`) return;

    const pW = worldPt(elM, 0, -forearmLen, 0);
    const pPalm = worldPt(elM, 0, -forearmLen - 0.085 * s, -0.01 * s);
    prims.push(sdfCapsule(pE, pW, 0.054 * s, 0.045 * s, 0.030 * s, 0.2));
    prims.push(sdfCapsule(pW, pPalm, 0.052 * s, 0.048 * s, 0.028 * s, 0.0));

    // Organic curled clawed stone fingers (2-segment curved grasp — zero pitchfork sticks! #70.1)
    if (spec.splayedHands) {
      const fOffsets = [-0.036, 0.0, 0.036];
      for (const fx of fOffsets) {
        // Thicker knuckle base blended into palm, curling inward/downward (-Z/+Z palm curl)
        const pKnuckle = worldPt(elM, fx * 0.75 * s, -forearmLen - 0.075 * s, -0.01 * s);
        const pMid = worldPt(elM, fx * 1.05 * s, -forearmLen - 0.135 * s, -0.035 * s);
        const pTip = worldPt(elM, fx * 1.12 * s, -forearmLen - 0.175 * s, -0.078 * s);
        extras.push(
          prepGeometry(makeLimbBetween(pKnuckle, pMid, 0.024 * s, 0.018 * s, 4, 1, false), {
            color: 0xeef2f8,
            includeColor: true,
          })
        );
        extras.push(
          prepGeometry(makeLimbBetween(pMid, pTip, 0.018 * s, 0.013 * s, 4, 1, false), {
            color: 0xe6ebf3,
            includeColor: true,
          })
        );
      }
      // Curled grasping thumb opposable inward
      const tSide = sideTag === 'l' ? 1 : -1;
      const tBase = worldPt(elM, tSide * 0.038 * s, -forearmLen - 0.04 * s, -0.015 * s);
      const tTip = worldPt(elM, tSide * 0.068 * s, -forearmLen - 0.115 * s, -0.062 * s);
      extras.push(
        prepGeometry(makeLimbBetween(tBase, tTip, 0.023 * s, 0.014 * s, 4, 1, false), {
          color: 0xeaeef5,
          includeColor: true,
        })
      );
    }
  };
  addArm(lShM, lElM, 'l');
  addArm(rShM, rElM, 'r');

  // ---- 4. Slender Legs, Crisp Knees & Grounded Feet (k = 0.034 m) ----
  const addLeg = (hipM, kneeM) => {
    const pH = worldPt(hipM);
    const pK = worldPt(kneeM);
    const pA = worldPt(kneeM, 0, -shinLen, 0);
    const pToe = worldPt(kneeM, 0, -shinLen - 0.025 * s, -0.185 * s);
    prims.push(sdfCapsule(pH, pK, 0.088 * s, 0.068 * s, 0.042 * s, 0.3));
    prims.push(sdfCapsule(pK, pA, 0.066 * s, 0.050 * s, 0.032 * s, 0.2));
    prims.push(sdfCapsule(pA, pToe, 0.052 * s, 0.045 * s, 0.028 * s, 0.0));
  };
  addLeg(lHipM, lKneeM);
  addLeg(rHipM, rKneeM);

  // ---- 5. Graceful Thin Draped Cloak Shell (zero negative-space clogging!) ----
  if (spec.cloak) {
    const backPt = worldPt(chestM, 0, -0.02 * s, 0.12 * s);
    extras.push(
      buildThinCloakShell(
        pLSh,
        pRSh,
        backPt,
        spec.cloak.drift || [0, -0.84, 0.54],
        spec.cloak.len ?? 0.95,
        spec.cloak.flare ?? 1.32,
        s
      )
    );
  }
}

function finalizePose(bodyGeom, extras, isSloped = false) {
  // V5 Grounding Fix: anchor y=0 STRICTLY to the sculpted human body's feet/knees/torso
  // (NEVER let a dangling cloak tip push the body 25cm into mid-air!), and clamp every cloak
  // vertex cleanly to the tread/slope plane so zero vertical cape tabs hang over step noses
  // even after sloped poses tilt +33° uphill!
  bodyGeom.computeBoundingBox();
  const bodyMinY = bodyGeom.boundingBox.min.y;
  for (const ex of extras) {
    if (!ex?.userData?.isCloak) continue;
    const pos = ex.getAttribute('position');
    let clamped = false;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const slopeRise = isSloped ? Math.max(0, pz) * 0.48 : 0.0;
      const cloakFloorY = bodyMinY + 0.04 + slopeRise;
      if (py < cloakFloorY) {
        const deficit = cloakFloorY - py;
        pos.setY(i, cloakFloorY);
        pos.setZ(i, pz + Math.min(0.10, deficit * 0.18));
        clamped = true;
      }
    }
    if (clamped) {
      pos.needsUpdate = true;
      ex.computeVertexNormals();
    }
  }
  const parts = [prepGeometry(bodyGeom, { color: 0xffffff, includeColor: true }), ...extras];
  const merged = mergeSafe(parts, { includeColor: true });
  bodyGeom.dispose();
  merged.translate(0, -bodyMinY - 0.03, 0);
  return merged;
}

function bakeSinglePose(spec, { voxelSize = 0.069, seed = 1, sloped = false } = {}) {
  const prims = [];
  const extras = [];
  addSlenderHuman(prims, extras, spec);
  const body = bakeSculptedSDF(prims, {
    voxelSize,
    smoothIters: 1, // 1 gentle Taubin pass keeps crisp elbows, knees, neck & head!
    foldStrength: 0.011,
    erosionStrength: 0.008,
    seed,
  });
  const isSloped = sloped || (spec.pelvisRot && Math.abs(spec.pelvisRot[0]) >= 50);
  return finalizePose(body, extras, isSloped);
}

function bakeMultiPose(specs, { voxelSize = 0.078, seed = 1, sloped = false } = {}) {
  const prims = [];
  const extras = [];
  for (const sp of specs) addSlenderHuman(prims, extras, sp);
  const body = bakeSculptedSDF(prims, {
    voxelSize,
    smoothIters: 1,
    foldStrength: 0.011,
    erosionStrength: 0.008,
    seed,
  });
  const isSloped = sloped || specs.some((sp) => sp.pelvisRot && Math.abs(sp.pelvisRot[0]) >= 50);
  return finalizePose(body, extras, isSloped);
}

/**
 * Build ALL 14 canonical poses from PLAN.md §5 with crisp slender human SDF
 * silhouettes + splayed fingers + thin open-front hoods + 3-figure human chain
 * + 2 crumbled variants.
 */
export function buildAllPetrifiedPoses() {
  const poses = [];

  // 1. Clawing upward, flat on steps, one arm stretched FAR high & ahead, head raised!
  poses.push({
    id: 1,
    name: 'clawing_upward',
    slopeAlign: 1.0,
    weight: 1.65,
    geometry: bakeSinglePose({
      pelvis: [0, 0.22, 0.55],
      pelvisRot: [-80, 0, 6],
      spine: [-4, 6, 0],
      chest: [26, -8, 0],
      head: [66, 0, 0], // Head strained high toward moon!
      lShoulder: [168, 0, 26], // Arm separated cleanly from head, clawing far ahead!
      lElbow: [14, 0, 0],
      rShoulder: [92, 0, -56], // Right elbow flared wide outward (clear negative space!)
      rElbow: [74, 0, 0],
      lHip: [8, 0, 14],
      lKnee: [-18, 0, 0],
      rHip: [34, 0, -24],
      rKnee: [-62, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0.22, -0.25, 0.94], len: 0.78, flare: 1.25 },
    }, { seed: 11 }),
  });

  // 2. Kneeling, torso twisted asymmetrically, staggered arms reaching HIGH to the moon!
  poses.push({
    id: 2,
    name: 'kneeling_arms_up',
    slopeAlign: 0.0,
    weight: 1.7,
    geometry: bakeSinglePose({
      pelvis: [0, 0.56, 0],
      pelvisRot: [16, -12, 6],
      spine: [16, -10, -4],
      chest: [22, -14, 6],
      head: [56, -12, 10], // Face upturned straight toward the moon!
      lShoulder: [168, 8, 28], // Left arm reaching VERY HIGH with crisp negative space
      lElbow: [16, 0, -8],
      rShoulder: [132, -12, -46], // Staggered lower/wider right arm
      rElbow: [42, 0, 14],
      lHip: [86, 0, 16],
      lKnee: [-126, 0, 0],
      rHip: [74, 0, -18],
      rKnee: [-114, 0, 0],
      splayedHands: true,
      hooded: false,
      cloak: { drift: [0.14, -0.84, 0.52], len: 1.02, flare: 1.38 },
    }, { seed: 22 }),
  });

  // 3. Crawling desperately on all fours, head lifting slightly, wide limbs!
  poses.push({
    id: 3,
    name: 'crawling_all_fours',
    slopeAlign: 0.92,
    weight: 1.45,
    geometry: bakeSinglePose({
      pelvis: [0, 0.46, 0.42],
      pelvisRot: [-72, 0, 0],
      spine: [-10, 0, 0],
      chest: [6, 0, 0],
      head: [18, 0, 0], // Distinct head clear of shoulders
      lShoulder: [118, 0, 32], // Reaching far forward onto upper step
      lElbow: [18, 0, 0],
      rShoulder: [76, 0, -38],
      rElbow: [42, 0, 0],
      lHip: [82, 0, 16],
      lKnee: [-104, 0, 0],
      rHip: [44, 0, -18],
      rKnee: [-82, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [-0.22, -0.40, 0.89], len: 0.72, flare: 1.22 },
    }, { seed: 33 }),
  });

  // 4. Half-standing deep lunging stride, hand braced on knee, other arm flung HIGH!
  poses.push({
    id: 4,
    name: 'half_standing_hand_knee',
    slopeAlign: 0.0,
    weight: 1.25,
    geometry: bakeSinglePose({
      pelvis: [0, 0.78, 0],
      pelvisRot: [-32, 8, 0],
      spine: [-14, 0, 0],
      chest: [-4, -10, 0],
      head: [46, 0, 0],
      lShoulder: [52, 0, 18],
      lElbow: [28, 0, -16],
      rShoulder: [148, 0, -40], // Arm flung high into sky for dramatic 40m silhouette!
      rElbow: [20, 0, 0],
      lHip: [84, 0, 12],
      lKnee: [-90, 0, 0],
      rHip: [-36, 0, -12],
      rKnee: [-22, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0.08, -0.62, 0.78], len: 1.05, flare: 1.38 },
    }, { seed: 44 }),
  });

  // 5. Fallen backward across steps, one arm shielding eyes, other flung wide!
  poses.push({
    id: 5,
    name: 'fallen_back_shielding',
    slopeAlign: 0.95,
    weight: 1.2,
    geometry: bakeSinglePose({
      pelvis: [0, 0.25, 0.12],
      pelvisRot: [64, 12, 10],
      spine: [18, 0, 0],
      chest: [16, -12, 0],
      head: [-22, -24, 14],
      lShoulder: [138, 18, 34], // Arm raised clearly above face shielding eyes!
      lElbow: [88, 0, -28],
      rShoulder: [22, 0, -68], // Right arm flung wide out to the side
      rElbow: [22, 0, 0],
      lHip: [52, 0, 20],
      lKnee: [-76, 0, 0],
      rHip: [18, 0, -26],
      rKnee: [-26, 0, 0],
      splayedHands: true,
      hooded: false,
      cloak: { drift: [-0.14, -0.52, 0.84], len: 0.88, flare: 1.32 },
    }, { seed: 55 }),
  });

  // 6. Two figures: dragging a collapsed companion upward by the wrist!
  poses.push({
    id: 6,
    name: 'dragging_another',
    slopeAlign: 0.85,
    weight: 0.9,
    geometry: bakeMultiPose([
      {
        pelvis: [0, 0.74, -0.58],
        pelvisRot: [-38, -26, 0],
        spine: [-14, -18, 0],
        chest: [-6, -22, 0],
        head: [30, 34, 0],
        lShoulder: [132, 0, 34],
        lElbow: [24, 0, 0],
        rShoulder: [-52, -18, -22],
        rElbow: [18, 0, 0],
        lHip: [68, 0, 14],
        lKnee: [-76, 0, 0],
        rHip: [-36, 0, -12],
        rKnee: [-24, 0, 0],
        splayedHands: true,
        hooded: true,
        cloak: { drift: [0.12, -0.60, 0.79], len: 0.92, flare: 1.32 },
      },
      {
        pelvis: [0.24, 0.22, 0.95],
        pelvisRot: [-82, 10, -16],
        spine: [-4, 0, 0],
        chest: [14, 0, 0],
        head: [12, 24, 16],
        lShoulder: [164, 0, 10],
        lElbow: [10, 0, 0],
        rShoulder: [36, 0, -60],
        rElbow: [28, 0, 0],
        lHip: [6, 0, 14],
        lKnee: [-16, 0, 0],
        rHip: [18, 0, -16],
        rKnee: [-32, 0, 0],
        splayedHands: true,
        hooded: false,
      },
    ], { voxelSize: 0.080, seed: 66 }),
  });

  // 7. Two figures: mother kneeling arched back, lifting child HIGH overhead!
  poses.push({
    id: 7,
    name: 'mother_lifting_child',
    slopeAlign: 0.0,
    weight: 0.85,
    geometry: bakeMultiPose([
      {
        pelvis: [0, 0.56, 0],
        pelvisRot: [10, 0, 0],
        spine: [14, 0, 0],
        chest: [14, 0, 0],
        head: [48, 0, 0],
        lShoulder: [160, 0, 22],
        lElbow: [18, 0, -10],
        rShoulder: [160, 0, -22],
        rElbow: [18, 0, 10],
        lHip: [86, 0, 16],
        lKnee: [-126, 0, 0],
        rHip: [78, 0, -16],
        rKnee: [-118, 0, 0],
        hooded: false,
        cloak: { drift: [0, -0.84, 0.54], len: 1.08, flare: 1.45 },
      },
      {
        scale: 0.56,
        pelvis: [0, 1.76, -0.18],
        pelvisRot: [-14, 0, 0],
        spine: [6, 0, 0],
        chest: [14, 0, 0],
        head: [36, 0, 0],
        lShoulder: [158, 0, 40],
        lElbow: [14, 0, 0],
        rShoulder: [160, 0, -40],
        rElbow: [14, 0, 0],
        lHip: [34, 0, 18],
        lKnee: [-48, 0, 0],
        rHip: [22, 0, -16],
        rKnee: [-36, 0, 0],
        splayedHands: true,
        hooded: false,
        robeSkirt: false,
      },
    ], { voxelSize: 0.076, seed: 77 }),
  });

  // 8. Two figures: lower climber pushing upper companion high up the steps!
  poses.push({
    id: 8,
    name: 'pushing_other_up',
    slopeAlign: 0.82,
    weight: 0.9,
    geometry: bakeMultiPose([
      {
        pelvis: [0, 0.72, 0.64],
        pelvisRot: [-42, 0, 0],
        spine: [-14, 0, 0],
        chest: [12, 0, 0],
        head: [36, 0, 0],
        lShoulder: [128, 0, 22],
        lElbow: [22, 0, -8],
        rShoulder: [128, 0, -22],
        rElbow: [22, 0, 8],
        lHip: [72, 0, 14],
        lKnee: [-82, 0, 0],
        rHip: [-34, 0, -14],
        rKnee: [-18, 0, 0],
        hooded: true,
        cloak: { drift: [0, -0.64, 0.76], len: 0.94, flare: 1.32 },
      },
      {
        pelvis: [0, 1.12, -0.38],
        pelvisRot: [-48, 0, 0],
        spine: [-8, 0, 0],
        chest: [18, 0, 0],
        head: [48, 0, 0],
        lShoulder: [166, 0, 30],
        lElbow: [14, 0, 0],
        rShoulder: [148, 0, -38],
        rElbow: [32, 0, 0],
        lHip: [82, 0, 14],
        lKnee: [-98, 0, 0],
        rHip: [8, 0, -14],
        rKnee: [-38, 0, 0],
        splayedHands: true,
        hooded: false,
        cloak: { drift: [0, -0.50, 0.86], len: 0.86, flare: 1.28 },
      },
    ], { voxelSize: 0.080, seed: 88 }),
  });

  // 9. Curled tightly in a stone huddle under a thin hooded cloak
  poses.push({
    id: 9,
    name: 'curled_under_cloak',
    slopeAlign: 0.0,
    weight: 0.85,
    geometry: bakeSinglePose({
      pelvis: [0, 0.34, 0],
      pelvisRot: [-36, 0, 14],
      spine: [-40, 0, 0],
      chest: [-32, 0, 0],
      head: [-34, 0, 0],
      lShoulder: [66, 20, -18],
      lElbow: [108, 0, -24],
      rShoulder: [66, -20, 18],
      rElbow: [108, 0, 24],
      lHip: [122, 0, 14],
      lKnee: [-136, 0, 0],
      rHip: [118, 0, -14],
      rKnee: [-132, 0, 0],
      hooded: true,
      cloak: { drift: [0, -0.72, 0.68], len: 1.0, flare: 1.55 },
    }, { seed: 99 }),
  });

  // 10. Twisted sharply reaching FAR back down-slope toward someone behind!
  poses.push({
    id: 10,
    name: 'reaching_back_down',
    slopeAlign: 0.0,
    weight: 1.1,
    geometry: bakeSinglePose({
      pelvis: [0, 0.78, 0],
      pelvisRot: [-16, 48, 0],
      spine: [-8, 38, 0],
      chest: [-6, 42, 0],
      head: [-10, 48, 0],
      lShoulder: [122, 0, 36], // Uphill arm reaching high for balance
      lElbow: [32, 0, 0],
      rShoulder: [-88, -24, -48], // Downhill arm flung WIDE & FAR back!
      rElbow: [10, 0, 0],
      lHip: [68, 0, 14],
      lKnee: [-74, 0, 0],
      rHip: [-26, 0, -18],
      rKnee: [-24, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [-0.24, -0.68, 0.69], len: 0.98, flare: 1.38 },
    }, { seed: 110 }),
  });

  // 11. Sprinting wildly upward, leaning steeply, wide arms, cloak streaming behind!
  poses.push({
    id: 11,
    name: 'sprinting_cloak_streaming',
    slopeAlign: 0.0,
    weight: 1.15,
    geometry: bakeSinglePose({
      pelvis: [0, 0.84, 0],
      pelvisRot: [-38, 0, 0],
      spine: [-14, 0, 0],
      chest: [-4, 0, 0],
      head: [44, 0, 0],
      lShoulder: [142, 0, 28],
      lElbow: [46, 0, 0],
      rShoulder: [-68, 0, -32],
      rElbow: [52, 0, 0],
      lHip: [84, 0, 10],
      lKnee: [-76, 0, 0],
      rHip: [-52, 0, -10],
      rKnee: [-58, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0, -0.30, 0.95], len: 1.10, flare: 1.38 },
    }, { seed: 121 }),
  });

  // 12. Praying prostrate (五体投地), slender body stretched flat, arms flung wide ahead!
  poses.push({
    id: 12,
    name: 'praying_prostrate',
    slopeAlign: 0.95,
    weight: 1.25,
    geometry: bakeSinglePose({
      pelvis: [0, 0.28, 0.45],
      pelvisRot: [-84, 0, 0],
      spine: [-6, 0, 0],
      chest: [2, 0, 0],
      head: [-8, 0, 0],
      lShoulder: [168, 0, 30], // Wide V-arms separated cleanly from head!
      lElbow: [8, 0, 0],
      rShoulder: [168, 0, -30],
      rElbow: [8, 0, 0],
      lHip: [74, 0, 12],
      lKnee: [-128, 0, 0],
      rHip: [74, 0, -12],
      rKnee: [-128, 0, 0],
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0, -0.14, 0.99], len: 0.96, flare: 1.42 },
    }, { seed: 132 }),
  });

  // 13. Screaming, spine arched asymmetrically, wide winged elbows clutching face!
  poses.push({
    id: 13,
    name: 'screaming_hands_face',
    slopeAlign: 0.0,
    weight: 1.35,
    geometry: bakeSinglePose({
      pelvis: [0, 0.62, 0],
      pelvisRot: [22, 14, -8],
      spine: [20, 10, 6],
      chest: [18, 12, -4],
      head: [58, 10, -12],
      lShoulder: [130, 22, 42], // Wide separated elbows framing distinct head/neck!
      lElbow: [116, 0, -40],
      rShoulder: [102, -28, -56],
      rElbow: [108, 0, 42],
      lHip: [78, 0, 18],
      lKnee: [-118, 0, 0],
      rHip: [60, 0, -20],
      rKnee: [-98, 0, 0],
      splayedHands: true,
      hooded: false,
      cloak: { drift: [-0.14, -0.84, 0.52], len: 1.02, flare: 1.38 },
    }, { seed: 143 }),
  });

  // 14. THE LAST ONE (high-res hero slender SDF sculpt, voxelSize 0.044):
  //     Pure sculpted human form stretched across steps 398-400 (no floating shawl scrap! #70.2),
  //     curled clawed stone fingers pressing directly onto the Moon Plaza threshold!
  poses.push({
    id: 14,
    name: 'the_last_one',
    slopeAlign: 0.52,
    weight: 0.0,
    isLastOne: true,
    geometry: bakeSinglePose({
      scale: 1.14,
      pelvis: [0, 0.22, 0.65],
      pelvisRot: [-82, 0, 5],
      spine: [-2, 0, 0],
      chest: [20, -6, 0],
      head: [58, -8, 0],
      lShoulder: [172, 0, 14], // Outstretched arm with curled stone fingers gripping plaza lip!
      lElbow: [5, 0, 0],
      rShoulder: [66, 0, -52],
      rElbow: [74, 0, 0],
      lHip: [8, 0, 14],
      lKnee: [-14, 0, 0],
      rHip: [22, 0, -24],
      rKnee: [-48, 0, 0],
      splayedHands: true,
      hooded: false,
      robeSkirt: true,
    }, { voxelSize: 0.044, seed: 154 }),
  });

  // 15. BONUS: 3-Figure Human Chain pulling each other up the giant steps!
  poses.push({
    id: 15,
    name: 'human_chain_pulling',
    slopeAlign: 0.92,
    weight: 0.55,
    isChain: true,
    geometry: bakeMultiPose([
      {
        pelvis: [-0.15, 0.26, -1.25],
        pelvisRot: [-78, -10, 6],
        spine: [-6, 0, 0],
        chest: [22, -10, 0],
        head: [58, 0, 0],
        lShoulder: [168, 0, 22],
        lElbow: [10, 0, 0],
        rShoulder: [-56, -12, -26],
        rElbow: [16, 0, 0],
        lHip: [16, 0, 14],
        lKnee: [-32, 0, 0],
        rHip: [24, 0, -16],
        rKnee: [-42, 0, 0],
        splayedHands: true,
        hooded: true,
      },
      {
        pelvis: [0.08, 0.52, 0.05],
        pelvisRot: [-62, 10, -4],
        spine: [-10, 0, 0],
        chest: [14, 8, 0],
        head: [38, -12, 0],
        lShoulder: [158, 0, 14],
        lElbow: [12, 0, 0],
        rShoulder: [-64, -16, -24],
        rElbow: [14, 0, 0],
        lHip: [74, 0, 12],
        lKnee: [-92, 0, 0],
        rHip: [-18, 0, -14],
        rKnee: [-36, 0, 0],
        hooded: false,
        cloak: { drift: [0.08, -0.45, 0.89], len: 0.85, flare: 1.28 },
      },
      {
        pelvis: [0.28, 0.22, 1.38],
        pelvisRot: [-78, 12, -14],
        spine: [-4, 0, 0],
        chest: [14, 0, 0],
        head: [34, 18, 12],
        lShoulder: [162, 0, 12],
        lElbow: [10, 0, 0],
        rShoulder: [32, 0, -58],
        rElbow: [28, 0, 0],
        lHip: [12, 0, 14],
        lKnee: [-24, 0, 0],
        rHip: [16, 0, -18],
        rKnee: [-32, 0, 0],
        splayedHands: true,
        hooded: false,
      },
    ], { voxelSize: 0.086, seed: 165 }),
  });

  // 16, 17 & 18. Crumbled / Broken-Off Hands, Forearms & Headless Weathered Variants (#67.1)
  poses.push({
    id: 16,
    name: 'crumbled_kneeling_armless',
    slopeAlign: 0.0,
    weight: 0.55,
    isCrumbled: true,
    geometry: bakeSinglePose({
      pelvis: [0, 0.56, 0],
      pelvisRot: [16, 0, 8],
      spine: [14, 0, 0],
      chest: [18, 0, 0],
      head: [48, 0, 0],
      lShoulder: [158, 0, 34],
      lElbow: [18, 0, 0],
      rShoulder: [138, 0, -40],
      rElbow: [16, 0, 0],
      missingLimb: 'rForearm', // Broken forearm/hand crumbled away
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0, -0.84, 0.54], len: 0.98, flare: 1.38 },
    }, { seed: 176 }),
  });

  poses.push({
    id: 17,
    name: 'crumbled_crawling_broken',
    slopeAlign: 0.92,
    weight: 0.45,
    isCrumbled: true,
    geometry: bakeSinglePose({
      pelvis: [0, 0.44, 0.36],
      pelvisRot: [-74, 0, -8],
      spine: [-8, 0, 0],
      chest: [14, 0, 0],
      head: [38, 0, 0],
      lShoulder: [148, 0, 24],
      lElbow: [18, 0, 0],
      rShoulder: [72, 0, -38],
      rElbow: [45, 0, 0],
      lHip: [60, 0, 12],
      lKnee: [-86, 0, 0],
      rHip: [42, 0, -12],
      rKnee: [-76, 0, 0],
      missingLimb: 'lArm',
      splayedHands: true,
      hooded: true,
      cloak: { drift: [0, -0.35, 0.94], len: 0.80, flare: 1.25 },
    }, { seed: 187 }),
  });

  // Headless weathered kneeling torso (severed stone head rubble sits at its feet!)
  poses.push({
    id: 18,
    name: 'crumbled_headless_kneeling',
    slopeAlign: 0.0,
    weight: 0.45,
    isCrumbled: true,
    isHeadless: true,
    geometry: bakeSinglePose({
      pelvis: [0, 0.56, 0],
      pelvisRot: [12, -10, 6],
      spine: [12, 0, 0],
      chest: [14, -8, 0],
      lShoulder: [146, 0, 32],
      lElbow: [26, 0, 0],
      rShoulder: [92, 0, -46],
      rElbow: [48, 0, 0],
      lHip: [84, 0, 14],
      lKnee: [-122, 0, 0],
      rHip: [76, 0, -14],
      rKnee: [-116, 0, 0],
      missingLimb: 'head',
      splayedHands: true,
      hooded: false,
      cloak: { drift: [0.1, -0.85, 0.52], len: 0.96, flare: 1.38 },
    }, { seed: 198 }),
  });

  return poses;
}

/**
 * Create a single merged extinguished dropped pole-lantern (挑灯 fallen on treads).
 */
export function createDroppedLanternGeometry() {
  const parts = [];
  parts.push(makeLimbBetween(
    new THREE.Vector3(-0.75, 0.04, 0.08),
    new THREE.Vector3(0.72, 0.06, -0.05),
    0.028, 0.024, 5, 1, false
  ));
  parts.push(makeLimbBetween(
    new THREE.Vector3(0.72, 0.06, -0.05),
    new THREE.Vector3(0.84, 0.14, 0.06),
    0.018, 0.014, 4, 1, false
  ));
  const body = new THREE.CylinderGeometry(0.15, 0.14, 0.36, 6);
  body.rotateZ(Math.PI * 0.47);
  body.rotateY(0.45);
  body.translate(0.96, 0.15, 0.14);
  parts.push(body);
  return mergeSafe(parts);
}
