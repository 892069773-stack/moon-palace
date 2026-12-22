// ============================================================================
//  Monumental One-Minute Moon-Sand / Water Clock (月漏 · 一刻漏) at the Gate
//  (owner: @stairs)
//  Measures EXACTLY 60 seconds: visibly draining upper silver moon-sand cone,
//  shimmering falling stream, rising lower mound, orbiting 60-second dial bead,
//  and a self-inverting bronze gimbal flip at the end of every minute!
//  Zero real PointLights (cold moonlight emissive only). Total: 7 draw calls.
// ============================================================================
import * as THREE from 'three';
import { mergeSafe, makeBox, makeLimbBetween } from './geomUtils.js';
import { enhanceStairsMaterial } from './v2MatEnhance.js';

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function buildMinuteClock(profile, mats, assets = null) {
  const group = new THREE.Group();
  group.name = 'minuteClock';

  // Positioned just south-west of the central bay of the 牌坊 gate:
  // clearly visible on the left-midground in ?view=stairsBase and right beside
  // the pilgrim spawn in the gate shadow sanctuary!
  group.position.set(-14.6, 0, 134.8);

  const pivotY = 4.45; // Center waist of the hourglass gimbal
  const dialR = 2.62;

  const baseAsset = assets?.get?.('stairs/clock_base') || null;
  const frameAsset = assets?.get?.('stairs/clock_frame') || null;
  const gimbalAsset = assets?.get?.('stairs/clock_gimbal') || null;

  // ---- 1. Carved Octagonal Stone Pedestal & Water-Catch Basin (1 draw call) ----
  if (baseAsset) {
    const baseV2 = assets.clone(baseAsset, {
      name: 'clockStoneBaseV2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: (m) => enhanceStairsMaterial(m, {
        colorRGB: [1.26, 1.32, 1.42],
        aoMapIntensity: 0.62,
        normalScale: 1.15,
        envMapIntensity: 1.35,
        bounceColor: [0.22, 0.28, 0.38],
        rimColor: [0.22, 0.28, 0.38],
        cacheTag: 'clock_stone',
      }),
      materialTag: 'stone',
    });
    if (baseV2) group.add(baseV2);
  } else {
    const baseGeoms = [];
    const step1 = new THREE.CylinderGeometry(2.85, 3.15, 0.45, 8);
    step1.translate(0, 0.225, 0);
    baseGeoms.push(step1);

    const step2 = new THREE.CylinderGeometry(2.35, 2.55, 0.55, 8);
    step2.translate(0, 0.725, 0);
    baseGeoms.push(step2);

    const rim = new THREE.TorusGeometry(2.15, 0.22, 6, 16);
    rim.rotateX(Math.PI * 0.5);
    rim.translate(0, 1.15, 0);
    baseGeoms.push(rim);

    const centerDisc = new THREE.CylinderGeometry(2.1, 2.1, 0.16, 16);
    centerDisc.translate(0, 1.04, 0);
    baseGeoms.push(centerDisc);

    const baseMesh = new THREE.Mesh(mergeSafe(baseGeoms), mats.paifangMat || mats.carvedMat);
    baseMesh.name = 'clockStoneBase';
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    baseMesh.userData.occluder = true;
    group.add(baseMesh);
  }

  // Dark patinated ancient Tang cast bronze (#2b302a, metalness ~0.55, roughness ~0.42,
  // envMapIntensity 1.45, subtle concave verdigris + burnished bronze highlights — zero plastic!)
  const bronzeEnhancer = (m) => enhanceStairsMaterial(m, {
    colorRGB: [1.0, 1.0, 1.0],
    aoMapIntensity: 0.78,
    normalScale: 0.85,
    envMapIntensity: 1.45,
    bounceColor: [0.16, 0.20, 0.24],
    rimColor: [0.24, 0.28, 0.28],
    stripMap: true,
    proceduralBronze: true,
    roughnessOverride: 0.42,
    metalnessOverride: 0.55,
    cacheTag: 'clock_bronze_patina',
  });

  // ---- 2. Ancient Patinated Bronze Frame, 60-Tick Dial Ring & Canopy (1 draw call) ----
  if (frameAsset) {
    const frameV2 = assets.clone(frameAsset, {
      name: 'clockBronzeFrameV2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: bronzeEnhancer,
      materialTag: 'bronze',
    });
    if (frameV2) group.add(frameV2);
  } else {
    const frameGeoms = [];

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const p0 = new THREE.Vector3(Math.cos(a) * 1.95, 1.15, Math.sin(a) * 1.95);
      const p1 = new THREE.Vector3(Math.cos(a) * 2.38, 3.1, Math.sin(a) * 2.38);
      const p2 = new THREE.Vector3(Math.cos(a) * 2.38, 5.8, Math.sin(a) * 2.38);
      const p3 = new THREE.Vector3(Math.cos(a) * 1.85, 7.55, Math.sin(a) * 1.85);
      frameGeoms.push(makeLimbBetween(p0, p1, 0.18, 0.15, 7));
      frameGeoms.push(makeLimbBetween(p1, p2, 0.15, 0.15, 7));
      frameGeoms.push(makeLimbBetween(p2, p3, 0.15, 0.14, 7));
      const collar = new THREE.TorusGeometry(0.22, 0.05, 5, 10);
      collar.rotateX(Math.PI * 0.5);
      collar.translate(p1.x, p1.y, p1.z);
      frameGeoms.push(collar);
    }

    for (const s of [-1, 1]) {
      frameGeoms.push(makeLimbBetween(
        new THREE.Vector3(s * 2.35, pivotY, 0),
        new THREE.Vector3(s * 1.65, pivotY, 0),
        0.13, 0.13, 8
      ));
    }

    const dialRing = new THREE.TorusGeometry(dialR, 0.11, 8, 48);
    dialRing.translate(0, pivotY, 0);
    frameGeoms.push(dialRing);

    for (let s = 0; s < 60; s++) {
      const a = (s / 60) * Math.PI * 2;
      const isMajor = s % 5 === 0;
      const len = isMajor ? 0.34 : 0.16;
      const thick = isMajor ? 0.08 : 0.04;
      const rMid = dialR + len * 0.45;
      const tick = makeBox(thick, len, 0.12, Math.sin(a) * rMid, pivotY + Math.cos(a) * rMid, 0, 0, 0, -a);
      frameGeoms.push(tick);
    }

    const capRing = new THREE.TorusGeometry(1.88, 0.14, 7, 24);
    capRing.rotateX(Math.PI * 0.5);
    capRing.translate(0, 7.55, 0);
    frameGeoms.push(capRing);
    const canopy = new THREE.ConeGeometry(2.15, 0.95, 8);
    canopy.translate(0, 8.05, 0);
    frameGeoms.push(canopy);
    const finial = new THREE.SphereGeometry(0.28, 8, 6);
    finial.scale(0.8, 1.4, 0.8);
    finial.translate(0, 8.75, 0);
    frameGeoms.push(finial);

    const frameMesh = new THREE.Mesh(mergeSafe(frameGeoms), mats.bronzeMat);
    frameMesh.name = 'clockBronzeFrame';
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    frameMesh.userData.occluder = true;
    group.add(frameMesh);
  }

  // ---- 3. Rotating Gimbal + Double-Bulb Frosted Crystal Hourglass ----
  const gimbal = new THREE.Group();
  gimbal.name = 'clockGimbal';
  gimbal.position.set(0, pivotY, 0);
  group.add(gimbal);

  // Gimbal bronze cradles (1 draw call; castShadow=false per static shadow map rule #25!)
  if (gimbalAsset) {
    const gimbalV2 = assets.clone(gimbalAsset, {
      name: 'clockGimbalBronzeV2',
      castShadow: false,
      receiveShadow: true,
      onMaterial: bronzeEnhancer,
      materialTag: 'bronze',
    });
    if (gimbalV2) gimbal.add(gimbalV2);
  } else {
    const cradleGeoms = [];
    const topCap = new THREE.CylinderGeometry(1.52, 1.56, 0.2, 16);
    topCap.translate(0, 2.38, 0);
    cradleGeoms.push(topCap);
    const botCap = new THREE.CylinderGeometry(1.56, 1.52, 0.2, 16);
    botCap.translate(0, -2.38, 0);
    cradleGeoms.push(botCap);
    const waistCollar = new THREE.TorusGeometry(0.32, 0.08, 7, 16);
    waistCollar.rotateX(Math.PI * 0.5);
    cradleGeoms.push(waistCollar);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      cradleGeoms.push(makeLimbBetween(
        new THREE.Vector3(Math.cos(a) * 1.48, -2.35, Math.sin(a) * 1.48),
        new THREE.Vector3(Math.cos(a) * 1.48, 2.35, Math.sin(a) * 1.48),
        0.06, 0.06, 6
      ));
    }
    const cradleMesh = new THREE.Mesh(mergeSafe(cradleGeoms), mats.bronzeMat);
    cradleMesh.castShadow = false;
    gimbal.add(cradleMesh);
  }

  // Double-bulb translucent moon-crystal vessel via LatheGeometry (1 draw call)
  const glassProfile = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 (bottom) to 1 (top)
    const y = -2.28 + t * 4.56;
    const ny = Math.abs(y) / 2.28; // 0 at waist, 1 at ends
    // Smooth hourglass pinch curve
    const r = 0.20 + 1.24 * Math.pow(Math.sin(ny * Math.PI * 0.88), 0.72);
    glassProfile.push(new THREE.Vector2(r, y));
  }
  const glassGeom = new THREE.LatheGeometry(glassProfile, 20);
  // Subtle smoked frosted crystal (avoid MeshPhysicalMaterial.transmission extra pass!)
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9bb2cf,
    emissive: new THREE.Color(0x18263b),
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.28,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glassMesh = new THREE.Mesh(glassGeom, glassMat);
  glassMesh.name = 'clockCrystalBulbs';
  gimbal.add(glassMesh);

  // Softly shaded granular pale-silver moon-sand material (NOT unshaded neon cyan!)
  const sandMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e4,
    map: mats.sandGrainTex ? mats.sandGrainTex.map : null,
    normalMap: mats.sandGrainTex ? mats.sandGrainTex.normalMap : null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    emissive: new THREE.Color(0x5a7ca8),
    emissiveIntensity: 0.68,
    roughness: 0.92,
    metalness: 0.04,
  });

  // Upper draining moon-sand with organic concave funnel meniscus & curved bulb shoulder
  const upperProfile = [
    new THREE.Vector2(0.06, 0.00), // narrow neck drain point
    new THREE.Vector2(0.32, 0.26),
    new THREE.Vector2(0.76, 0.72),
    new THREE.Vector2(1.06, 1.24),
    new THREE.Vector2(1.16, 1.66),
    new THREE.Vector2(1.10, 1.88), // outer wall meniscus
    new THREE.Vector2(0.72, 1.78), // concave top surface dipping toward funnel
    new THREE.Vector2(0.28, 1.56),
    new THREE.Vector2(0.04, 1.42), // central vortex dimple
  ];
  const upperSandGeom = new THREE.LatheGeometry(upperProfile, 18);
  const upperSand = new THREE.Mesh(upperSandGeom, sandMat);
  upperSand.name = 'clockUpperSand';
  upperSand.position.y = 0.06;
  gimbal.add(upperSand);

  // Lower growing sand dune mound with natural repose curve & soft rounded crest
  const lowerProfile = [
    new THREE.Vector2(1.18, 0.00), // base resting on bottom cradle
    new THREE.Vector2(1.16, 0.30),
    new THREE.Vector2(0.96, 0.68),
    new THREE.Vector2(0.66, 1.12),
    new THREE.Vector2(0.34, 1.54),
    new THREE.Vector2(0.14, 1.78),
    new THREE.Vector2(0.01, 1.86), // soft rounded sand-pile peak
  ];
  const lowerSandGeom = new THREE.LatheGeometry(lowerProfile, 18);
  const lowerSand = new THREE.Mesh(lowerSandGeom, sandMat);
  lowerSand.name = 'clockLowerSand';
  lowerSand.position.y = -2.22;
  gimbal.add(lowerSand);

  // Delicate glistening thread of falling moon-sand pouring from waist into lower mound
  const streamGeom = new THREE.CylinderGeometry(0.036, 0.056, 2.25, 6);
  streamGeom.translate(0, -1.125, 0);
  const streamMat = new THREE.MeshBasicMaterial({
    color: 0xc4d8f2,
    transparent: true,
    opacity: 0.64,
  });
  const streamMesh = new THREE.Mesh(streamGeom, streamMat);
  streamMesh.name = 'clockFallingStream';
  gimbal.add(streamMesh);

  // ---- 4. Orbiting 60-Second Luminous Marker Bead on Outer Dial Ring (1 draw call) ----
  const beadGeom = new THREE.OctahedronGeometry(0.20, 1);
  const beadMat = new THREE.MeshStandardMaterial({
    color: 0xd8e6f8,
    emissive: new THREE.Color(0x7fa8d8),
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });
  const dialBead = new THREE.Mesh(beadGeom, beadMat);
  dialBead.name = 'clockSecondBead';
  group.add(dialBead);

  // ---- Animation: Exact 60.0-Second Cycle ----
  // Start offset at 22s so initial screenshots immediately show mid-flow sand,
  // upper cone, shimmering falling stream, and growing lower mound!
  const INITIAL_OFFSET_SEC = 22.0;
  const FLOW_DURATION = 57.5;
  const FLIP_DURATION = 2.5;

  function update(dt, t) {
    const cycle = (t + INITIAL_OFFSET_SEC) % 60.0;

    // Orbit the 60-second luminous bead clockwise around the bronze celestial ring
    const dialAngle = (cycle / 60.0) * Math.PI * 2;
    dialBead.position.set(
      Math.sin(dialAngle) * dialR,
      pivotY + Math.cos(dialAngle) * dialR,
      0.12
    );
    dialBead.rotation.z = -dialAngle;

    // Pulse subtly faster in the final 10 seconds of the minute (petrification warning!)
    const urgency = cycle > 50 ? 1 + 0.35 * Math.sin(t * 9.0) : 1 + 0.1 * Math.sin(t * 2.5);
    beadMat.emissiveIntensity = 1.0 * urgency;

    if (cycle < FLOW_DURATION) {
      // Draining phase: 0 -> 1 over 57.5 seconds
      const p = cycle / FLOW_DURATION;
      const rem = Math.max(0.001, 1 - p);
      // Volume of a cone scales as h^3, so use cube-root for realistic height curve!
      const hUpper = Math.cbrt(rem);
      const hLower = Math.cbrt(Math.max(0.001, p));

      gimbal.rotation.z = 0;

      upperSand.visible = rem > 0.006;
      upperSand.scale.set(0.35 + 0.65 * hUpper, hUpper, 0.35 + 0.65 * hUpper);

      lowerSand.visible = p > 0.004;
      lowerSand.scale.set(0.35 + 0.65 * hLower, hLower, 0.35 + 0.65 * hLower);

      // Falling stream stretches from waist (0) down to the rising crest of the lower mound
      const moundCrestY = -2.22 + hLower * 1.95;
      const streamLen = Math.max(0.08, -moundCrestY);
      streamMesh.visible = true;
      const shimmer = 0.85 + 0.18 * Math.sin(t * 28.0) + 0.12 * Math.cos(t * 43.0);
      streamMesh.scale.set(shimmer, streamLen / 2.25, shimmer);
      streamMat.opacity = 0.78 + 0.2 * Math.sin(t * 19.0);
    } else {
      // Ceremonial 180-degree gimbal inversion at the top of every minute (57.5 -> 60s)
      const fp = (cycle - FLOW_DURATION) / FLIP_DURATION;
      gimbal.rotation.z = easeInOutCubic(fp) * Math.PI;
      upperSand.visible = false;
      lowerSand.visible = true;
      lowerSand.scale.set(1, 1, 1);
      streamMesh.visible = false;
    }
  }

  // Initialize pose immediately for frame 0
  update(0, 0);

  return { group, update };
}
