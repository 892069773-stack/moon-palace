// ============================================================================
//  Chunky Dressed Granite Block Steps, Landings, Cheek Walls & Crack Moss
//  (owner: @stairs)
//  400 giant steps built from 8 InstancedMesh variants (8 draw calls total!),
//  each step composed of ~18 discrete 2.4–4.2 m chunky stone masonry blocks
//  with physical chamfered block seams, rounded worn bullnose nosings, deep
//  worn center-lane dip, per-block height/protrusion jitter, chips & moss.
// ============================================================================
import * as THREE from 'three';
import { mulberry32 } from './profile.js';
import { mergeSafe, makeBox } from './geomUtils.js';
import { enhanceStairsMaterial } from './v2MatEnhance.js';

/**
 * Create a properly mipmapped, anti-aliased horizontal granite step-band texture
 * for the Distance-LOD flight decks (>320 m away). Eliminates sub-pixel Nyquist
 * moiré (the curved parabolic beat-frequency arc on Flight 2 in hero.png!) while
 * saving 2.3M triangles in far views!
 */
function createStepLodMaterial() {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // V5 Harmonized stepped granite rhythm so the 64m-wide 400-step monument reads
  // as one continuous monumental granite ribbon from hero.png (700m away!) without dark conveyor flatness
  ctx.fillStyle = '#2d3544';
  ctx.fillRect(0, 0, w, h);

  // 20 crisp anti-aliased granite step bands per tile (repeated 5.0x = 100 steps per flight)
  const bands = 20;
  const bh = h / bands;
  for (let b = 0; b < bands; b++) {
    const y0 = b * bh;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + bh);
    // Deep riser underside occlusion -> crisp sunlit silver bullnose lip -> weathered granite tread
    g.addColorStop(0.00, '#161c26');
    g.addColorStop(0.22, '#242c3b');
    g.addColorStop(0.38, '#96a5be'); // sharp moonlit bevelled tread nosing highlight!
    g.addColorStop(0.50, '#728097');
    g.addColorStop(0.78, '#4e586a');
    g.addColorStop(1.00, '#1d2431'); // dark tread-back crease into next riser!
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, w, bh);

    // Staggered chunky masonry block joints & chipped edge variance along X
    const offset = (b % 2) * 44;
    for (let x = -44; x < w; x += 88) {
      const hash = Math.sin(b * 37.3 + x * 12.7) * 43758.5453;
      const frac = hash - Math.floor(hash);
      const alpha = (frac - 0.5) * 0.22;
      ctx.fillStyle = alpha > 0 ? `rgba(218,228,246,${alpha.toFixed(3)})` : `rgba(14,18,28,${(-alpha).toFixed(3)})`;
      ctx.fillRect(x + offset, y0 + bh * 0.34, 84, bh * 0.62);
      // Dark vertical block joint seam
      ctx.fillStyle = 'rgba(12, 16, 24, 0.38)';
      ctx.fillRect(x + offset, y0, 3, bh);
    }
  }

  // Flanking carved stone drainage channels (排水石槽) + central worn pilgrim path
  const laneGrad = ctx.createLinearGradient(0, 0, w, 0);
  laneGrad.addColorStop(0.00, 'rgba(10, 14, 22, 0.58)');
  laneGrad.addColorStop(0.03, 'rgba(10, 14, 22, 0.48)');
  laneGrad.addColorStop(0.05, 'rgba(176, 190, 214, 0.24)'); // inner drainage curb highlight
  laneGrad.addColorStop(0.24, 'rgba(16, 20, 28, 0.03)');
  laneGrad.addColorStop(0.50, 'rgba(196, 210, 232, 0.18)');
  laneGrad.addColorStop(0.76, 'rgba(16, 20, 28, 0.03)');
  laneGrad.addColorStop(0.95, 'rgba(176, 190, 214, 0.24)');
  laneGrad.addColorStop(0.97, 'rgba(10, 14, 22, 0.48)');
  laneGrad.addColorStop(1.00, 'rgba(10, 14, 22, 0.58)');
  ctx.fillStyle = laneGrad;
  ctx.fillRect(0, 0, w, h);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 5.0); // 20 * 5 = 100 exact steps per flight, cleanly mipmapped!
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 16;
  map.needsUpdate = true;

  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.74,
    metalness: 0.04,
    envMapIntensity: 1.18,
    emissive: new THREE.Color(0x182336),
    emissiveIntensity: 0.24,
  });
}

/**
 * Create one chunky multi-block granite masonry step variant spanning [-width/2, +width/2].
 * Local coordinates:
 *   x in [-width/2, +width/2]
 *   y in [-stepH, 0]   (top walkable tread at y = 0, rounded front bullnose)
 *   z in [-depth, 0]   (front riser face at z = 0, receding into -Z)
 */
function createWeatheredStepVariant(width, riser, depth, variantSeed) {
  const rng = mulberry32(variantSeed);
  const stepH = riser + 0.08;
  const halfW = width * 0.5;

  // Partition full 61.6m width into chunky 2.3–4.1m quarried granite blocks (staggered per variant!)
  const cuts = [-halfW];
  let cursor = -halfW;
  while (cursor < halfW - 3.6) {
    const bw = 2.3 + rng() * 1.8; // 2.3m – 4.1m chunky stone blocks
    cursor = Math.min(halfW, cursor + bw);
    if (halfW - cursor < 1.9) cursor = halfW;
    cuts.push(cursor);
  }
  if (cuts[cuts.length - 1] < halfW) cuts.push(halfW);

  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  // 5-vertex rounded worn bullnose profile in (y, z):
  // P0 bottom riser -> P1 upper riser -> P2 worn bullnose curve -> P3 top front -> P4 top back
  const baseProfile = [
    { y: -stepH, z: 0.00, v: 0.00, shade: 0.66 }, // bottom riser crease (dark AO)
    { y: -0.15,  z: 0.00, v: 0.34, shade: 0.92 }, // riser face just below bullnose
    { y: -0.045, z: -0.055, v: 0.44, shade: 1.09 }, // rounded worn nosing lip (catches moonlight!)
    { y:  0.00,  z: -0.16, v: 0.54, shade: 1.04 }, // top tread front
    { y:  0.00,  z: -depth, v: 1.00, shade: 0.78 }, // top tread back crease (dark AO)
  ];

  let vOffset = 0;

  for (let b = 0; b < cuts.length - 1; b++) {
    const x0 = cuts[b];
    const x1 = cuts[b + 1];
    const bw = x1 - x0;
    const xMid = (x0 + x1) * 0.5;
    const nx = xMid / halfW;

    // Noticeable worn saddle-dip along the central pilgrim lane (<= 0.07m)
    const wearLane = Math.exp(-nx * nx * 4.2);
    const laneDip = -wearLane * 0.068;

    // Per-block chunky hand-laid settlement: height jitter, front protrusion, subtle roll tilt
    const blockDy = (rng() - 0.5) * 0.048;
    const blockDz = (rng() - 0.5) * 0.075;
    const blockTilt = (rng() - 0.5) * 0.011;

    // 28% of blocks have a chipped / spalled front corner!
    const chipSide = rng() < 0.28 ? (rng() < 0.5 ? -1 : 1) : 0;
    const chipDepth = chipSide ? 0.08 + rng() * 0.09 : 0;

    // Individual granite block albedo & cool/warm variance
    const blockTone = 0.78 + rng() * 0.30;
    const blockCool = (rng() - 0.5) * 0.05;
    const edgeDamp = Math.max(0, (Math.abs(nx) - 0.68) / 0.32);

    // 4 X-stations per block create deep, unmistakable chamfered stone block joints
    // without leaving see-through gaps (adjacent seam edges touch tightly at x0/x1)
    const bevelW = Math.min(0.14, bw * 0.14);
    const xStations = [
      { x: x0,          isSeam: true,  side: -1 },
      { x: x0 + bevelW, isSeam: false, side: -1 },
      { x: x1 - bevelW, isSeam: false, side:  1 },
      { x: x1,          isSeam: true,  side:  1 },
    ];

    for (let ix = 0; ix < 4; ix++) {
      const st = xStations[ix];
      const localX = st.x - xMid;
      // Smooth local lane dip evaluated at each X station so wear trough flows cleanly
      const stNx = st.x / halfW;
      const stWear = Math.exp(-stNx * stNx * 4.2);
      const stDip = -stWear * 0.068;

      for (let ip = 0; ip < baseProfile.length; ip++) {
        const pt = baseProfile[ip];
        let y = pt.y + blockDy + localX * blockTilt;
        let z = pt.z + blockDz;

        // Apply worn central saddle dip to top & bullnose vertices
        if (ip >= 1) {
          const dipW = ip === 1 ? 0.55 : 1.0;
          y += stDip * dipW;
          // Slightly rounder bullnose wear in the heavy center lane
          if (ip === 2) {
            y -= stWear * 0.02;
            z -= stWear * 0.025;
          }
        }

        // Deep chamfered stone block seam groove at x0 & x1 (never opens holes into void)
        if (st.isSeam) {
          if (ip >= 1) y -= 0.032;
          if (ip <= 3) z -= 0.038;
        }

        // Chipped front nosing corner on selected blocks
        if (chipSide !== 0 && st.side === chipSide && (ip === 2 || ip === 3)) {
          const mult = st.isSeam ? 1.0 : 0.65;
          y -= chipDepth * mult;
          z -= chipDepth * 1.15 * mult;
        }

        positions.push(st.x, y, z);
        uvs.push((st.x + halfW) * 0.16, pt.v);

        // Per-vertex colour: strong dark mortar seams + moss tint + worn bright nosings
        let r = blockTone * pt.shade - blockCool;
        let g = blockTone * pt.shade;
        let b = blockTone * pt.shade + blockCool * 1.4;

        // Slightly polished silver sheen in worn center lane
        if (ip >= 2 && ip <= 3) {
          r += stWear * 0.07;
          g += stWear * 0.07;
          b += stWear * 0.09;
        }
        // Dark mortar joint + subtle crack moss at every block seam
        if (st.isSeam) {
          r *= 0.44;
          g *= 0.52;
          b *= 0.48;
        }
        // Outer flank damp darkening
        if (edgeDamp > 0) {
          r *= 1 - edgeDamp * 0.24;
          g *= 1 - edgeDamp * 0.13;
          b *= 1 - edgeDamp * 0.19;
        }

        colors.push(
          Math.max(0.22, Math.min(1.2, r)),
          Math.max(0.22, Math.min(1.2, g)),
          Math.max(0.22, Math.min(1.2, b))
        );
      }
    }

    // Build triangle strips across the 4 X-stations x 5 profile points
    // Note: advancing ix increases +X, advancing ip goes bottom-front -> top-back (+Y / -Z),
    // so (a, c, b) faces outward (+Z on front riser, +Y on top tread)!
    const pStride = baseProfile.length;
    for (let ix = 0; ix < 3; ix++) {
      for (let ip = 0; ip < pStride - 1; ip++) {
        const a = vOffset + ix * pStride + ip;
        const b = a + 1;
        const c = a + pStride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    vOffset += 4 * pStride;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Build the 400 giant steps, 3 landings, ceremonial base apron, solid under-stair
 * foundation core, flanking cheek walls, crack moss, and loose weathered rubble.
 */
export function buildStepsAndStructure(profile, mats, assets = null) {
  const group = new THREE.Group();
  group.name = 'stepsAndStructure';

  const rng = mulberry32(42077);
  const stepWidth = profile.innerHalfWidth * 2 + 0.4; // 61.6 m, tucks cleanly into cheek walls
  const halfW = stepWidth * 0.5;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // ---- 1. 400 Giant Steps: V2 Blender-baked Granite Block Variants (or V1 procedural fallback) ----
  const v2StepAssets = [];
  if (assets?.get) {
    for (let k = 0; k < 6; k++) {
      const a = assets.get(`stairs/step_block_${k}`);
      if (a) v2StepAssets.push(a);
    }
  }

  const flightLodRecords = [];

  if (v2StepAssets.length > 0) {
    // Partition steps into 4 spatial flights × N variants (≤24 InstancedMeshes) for tight frustum
    // culling AND per-flight Distance LOD (eliminates sub-pixel Nyquist moiré in hero.png and
    // saves ~2.3M tris when viewing from city/street/hero/palace!).
    const nVar = v2StepAssets.length;
    const buckets = Array.from({ length: 4 }, () =>
      Array.from({ length: nVar }, () => ({ matrices: [], colors: [] }))
    );

    for (let i = 0; i < profile.steps.length; i++) {
      const s = profile.steps[i];
      const fIdx = Math.min(3, Math.max(0, s.flightIndex ?? Math.floor(i / 100)));
      const altFrac = s.yTop / profile.topY;

      // Running-bond staggered masonry cuts across [-halfW, +halfW]
      const cuts = [-halfW];
      let cursor = -halfW;
      const firstW = (i % 2 === 0 ? 3.2 : 4.9) + (rng() - 0.5) * 0.7;
      cursor = Math.min(halfW, cursor + firstW);
      cuts.push(cursor);
      while (cursor < halfW - 4.2) {
        const bw = 4.0 + rng() * 1.35;
        cursor = Math.min(halfW, cursor + bw);
        if (halfW - cursor < 2.6) cursor = halfW;
        cuts.push(cursor);
      }
      if (cuts[cuts.length - 1] < halfW) cuts.push(halfW);

      for (let b = 0; b < cuts.length - 1; b++) {
        const x0 = cuts[b];
        const x1 = cuts[b + 1];
        const bw = x1 - x0;
        const xMid = (x0 + x1) * 0.5;
        const nx = xMid / halfW;

        const wearLane = Math.exp(-nx * nx * 4.2);
        const laneDip = -wearLane * 0.068;

        const dy = (rng() - 0.5) * 0.032;
        const dz = (rng() - 0.5) * 0.052;
        const rx = (rng() - 0.5) * 0.005;
        const ry = (rng() - 0.5) * 0.003;
        const rz = (rng() - 0.5) * 0.006;

        dummy.position.set(xMid, s.yTop + laneDip + dy, s.zFront + dz);
        dummy.rotation.set(rx, ry, rz);
        dummy.scale.set((bw + 0.025) / 4.0, 1.0, 1.0);
        dummy.updateMatrix();

        const vIdx = (i * 3 + b * 2 + Math.floor(rng() * nVar)) % nVar;
        const bucket = buckets[fIdx][vIdx];
        bucket.matrices.push(dummy.matrix.clone());

        const edgeDamp = Math.max(0, (Math.abs(nx) - 0.68) / 0.32);
        const tone = (0.88 + altFrac * 0.14 + (rng() - 0.5) * 0.16) * (1.0 - edgeDamp * 0.14);
        const cool = (rng() - 0.5) * 0.04;
        bucket.colors.push(new THREE.Color(
          tone - cool + wearLane * 0.05,
          tone + wearLane * 0.05,
          tone + cool * 1.4 + altFrac * 0.03 + wearLane * 0.06
        ));
      }
    }

    const lodMat = createStepLodMaterial();

    for (let f = 0; f < 4; f++) {
      const F = profile.flights[f];
      const v2Group = new THREE.Group();
      v2Group.name = `stepsV2_flight_${f}`;
      for (let v = 0; v < nVar; v++) {
        const b = buckets[f][v];
        if (b.matrices.length === 0) continue;
        const inst = assets.instanced(v2StepAssets[v], b.matrices, {
          name: `stepsV2_f${f}_v${v}`,
          castShadow: true,
          receiveShadow: true,
          occluder: true,
          frustumCulled: true,
          colors: b.colors,
          onMaterial: (m) => enhanceStairsMaterial(m, {
            colorRGB: [1.22, 1.26, 1.35],
            aoMapIntensity: 0.78,
            normalScale: 1.24,
            envMapIntensity: f === 0 ? 1.24 : 1.12,
            roughnessOverride: f === 0 ? 0.76 : 0.84,
            bounceColor: [0.13, 0.17, 0.25],
            rimColor: [0.12, 0.16, 0.24],
            stepRelief: true,
            cacheTag: f === 0 ? 'step_lower_v4' : 'step_v4',
          }),
          materialTag: 'stone',
        });
        if (inst) v2Group.add(inst);
      }
      group.add(v2Group);

      // Mipmapped 2-triangle anti-aliased sloped flight deck for distance > 320m
      const deckLen = Math.hypot(F.runLen, F.yEnd - F.yStart);
      const deckGeo = new THREE.PlaneGeometry(stepWidth, deckLen);
      deckGeo.rotateX(-Math.PI * 0.5 + F.slope);
      const lodMesh = new THREE.Mesh(deckGeo, lodMat);
      lodMesh.name = `stepsLOD_flight_${f}`;
      lodMesh.position.set(0, (F.yStart + F.yEnd) * 0.5 + 0.18, (F.zBottom + F.zTop) * 0.5);
      lodMesh.castShadow = true;
      lodMesh.receiveShadow = true;
      lodMesh.visible = false;
      group.add(lodMesh);

      flightLodRecords.push({
        v2Group,
        lodMesh,
        center: new THREE.Vector3(0, (F.yStart + F.yEnd) * 0.5, (F.zBottom + F.zTop) * 0.5),
      });
    }
  } else {
    // V1 Procedural Fallback: 400 Giant Steps via 8 Chunky Block-Masonry Variants (8 draw calls)
    const NUM_VARIANTS = 8;
    const variantSteps = Array.from({ length: NUM_VARIANTS }, () => []);
    for (let i = 0; i < profile.steps.length; i++) {
      const v = (i + Math.floor(rng() * (NUM_VARIANTS - 1))) % NUM_VARIANTS;
      variantSteps[v].push(profile.steps[i]);
    }

    for (let v = 0; v < NUM_VARIANTS; v++) {
      const list = variantSteps[v];
      if (list.length === 0) continue;
      const geom = createWeatheredStepVariant(stepWidth, profile.riser, profile.slabDepth, 900 + v * 37);
      const mesh = new THREE.InstancedMesh(geom, mats.stepMat, list.length);
      mesh.name = `stepsVariant_${v}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.occluder = true;

      for (let j = 0; j < list.length; j++) {
        const s = list[j];
        dummy.position.set(0, s.yTop, s.zFront);
        dummy.rotation.set(
          (rng() - 0.5) * 0.002,
          (rng() - 0.5) * 0.0008,
          (rng() - 0.5) * 0.0014
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(j, dummy.matrix);

        const altFrac = s.yTop / profile.topY;
        const tone = 0.86 + altFrac * 0.14 + (rng() - 0.5) * 0.10;
        const cool = (rng() - 0.5) * 0.035;
        col.setRGB(tone - cool, tone, tone + cool * 1.4 + altFrac * 0.03);
        mesh.setColorAt(j, col);
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }

  // ---- 2. Landings (y=60, 120, 180) + Base Stone Apron (1 merged draw call) ----
  const landingGeoms = [];
  for (const L of profile.landings) {
    const slabH = 1.6;
    landingGeoms.push(
      makeBox(profile.width - 1.2, slabH, L.depth + 0.6, 0, L.y - slabH * 0.5, L.zCenter)
    );
    // Subtle carved octagonal moon-compass border inlay (proud 2.5cm, zero z-fighting)
    const ringSegs = 16;
    const ringR = 5.6;
    for (let k = 0; k < ringSegs; k++) {
      const a0 = (k / ringSegs) * Math.PI * 2;
      const a1 = ((k + 1) / ringSegs) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const segLen = 2 * ringR * Math.sin(Math.PI / ringSegs);
      landingGeoms.push(
        makeBox(segLen, 0.06, 0.45, Math.cos(am) * ringR, L.y + 0.025, L.zCenter + Math.sin(am) * ringR, 0, -am + Math.PI * 0.5, 0)
      );
    }
  }

  // Ceremonial stone apron at the stair foot (z in [120, 138], top at y = 0.02)
  landingGeoms.push(makeBox(72, 0.4, 18, 0, -0.18, 129));
  // Threshold curb stones along the shadow line at z ≈ 133.5
  landingGeoms.push(makeBox(68, 0.08, 0.7, 0, 0.02, 133.5));

  // Flush granite summit threshold coping seamlessly bridging step 400 (y=240.0, z=-299.09..-300.0)
  // directly into @plaza's paving (y=240.06, z=-300) with zero gap or trench!
  landingGeoms.push(makeBox(profile.width - 1.2, 0.72, 1.05, 0, profile.topY - 0.31, profile.topZ - 0.05));

  const landingMesh = new THREE.Mesh(mergeSafe(landingGeoms), mats.landingMat);
  landingMesh.name = 'stairLandings';
  landingMesh.castShadow = true;
  landingMesh.receiveShadow = true;
  landingMesh.userData.occluder = true;
  group.add(landingMesh);

  // ---- 3. Solid Under-Stair Core & Flanking Cheek Walls (1 merged draw call) ----
  const wallGeoms = [];
  const foundationBottom = -16;

  for (const F of profile.flights) {
    const chunks = 8;
    const dz = F.runLen / chunks;
    const dy = (F.yEnd - F.yStart) / chunks;
    for (let c = 0; c < chunks; c++) {
      const topY = F.yStart + c * dy - 0.3;
      const h = Math.max(2, topY - foundationBottom);
      const zc = F.zBottom - (c + 0.5) * dz;
      wallGeoms.push(makeBox(profile.width + 0.4, h, dz + 0.6, 0, foundationBottom + h * 0.5, zc));
    }
  }
  for (const L of profile.landings) {
    const h = L.y - 1.2 - foundationBottom;
    wallGeoms.push(makeBox(profile.width + 0.8, h, L.depth + 0.8, 0, foundationBottom + h * 0.5, L.zCenter));
  }

  for (const side of [-1, 1]) {
    const wallX = side * profile.balustradeX;
    const wallW = 1.65;

    for (const F of profile.flights) {
      const len = Math.hypot(F.runLen, F.yEnd - F.yStart);
      const midY = (F.yStart + F.yEnd) * 0.5;
      const midZ = (F.zBottom + F.zTop) * 0.5;
      wallGeoms.push(makeBox(wallW, 2.2, len + 0.8, wallX, midY - 0.55, midZ, F.slope, 0, 0));
      wallGeoms.push(makeBox(wallW + 0.24, 0.36, len + 0.6, wallX, midY + 0.65, midZ, F.slope, 0, 0));

      // Carved longitudinal stone drainage channels (排水石槽) flanking the treads along each flight!
      // Raised inner granite curb lip + sunken wet drainage channel bed running seamlessly beside cheek wall.
      const chanX = side * (profile.innerHalfWidth - 0.42);
      const curbX = side * (profile.innerHalfWidth - 0.92);
      wallGeoms.push(makeBox(0.68, 0.36, len + 0.4, chanX, midY + 0.04, midZ, F.slope, 0, 0));
      wallGeoms.push(makeBox(0.28, 0.46, len + 0.4, curbX, midY + 0.24, midZ, F.slope, 0, 0));

      const piers = 4;
      for (let p = 1; p <= piers; p++) {
        const t = p / (piers + 1);
        const pz = F.zBottom - t * F.runLen;
        const py = F.yStart + t * (F.yEnd - F.yStart);
        const ph = py - foundationBottom;
        wallGeoms.push(
          makeBox(2.2, ph, 2.6, side * (profile.halfWidth - 1.1), foundationBottom + ph * 0.5, pz)
        );
      }
    }

    for (const L of profile.landings) {
      wallGeoms.push(makeBox(wallW, 2.4, L.depth + 1.2, wallX, L.y - 0.7, L.zCenter));
      wallGeoms.push(makeBox(wallW + 0.28, 0.38, L.depth + 1.0, wallX, L.y + 0.58, L.zCenter));
    }

    wallGeoms.push(makeBox(2.4, 14, 3.0, side * profile.balustradeX, 234, profile.topZ + 0.8));
    wallGeoms.push(makeBox(2.2, 1.8, 5.5, side * profile.balustradeX, 0.5, profile.baseZ + 2.4));
  }

  const coreMesh = new THREE.Mesh(mergeSafe(wallGeoms), mats.darkWallMat);
  coreMesh.name = 'stairCoreAndCheekWalls';
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  coreMesh.userData.occluder = true;
  group.add(coreMesh);

  // ---- 4. Moss Tufts Strictly Inside Step Crevices & Wall Cracks (1 InstancedMesh) ----
  const mossGeom = new THREE.OctahedronGeometry(0.16, 0);
  mossGeom.scale(2.8, 0.24, 0.62);
  const MOSS_COUNT = 640;
  const mossMesh = new THREE.InstancedMesh(mossGeom, mats.mossMat, MOSS_COUNT);
  mossMesh.name = 'stepCrackMoss';
  mossMesh.receiveShadow = true;
  mossMesh.castShadow = false;

  const mossCol = new THREE.Color();
  for (let i = 0; i < MOSS_COUNT; i++) {
    const u = Math.pow(rng(), 1.35);
    const stepIdx = Math.min(profile.steps.length - 1, Math.floor(u * profile.steps.length));
    const s = profile.steps[stepIdx];
    const nearEdge = rng() < 0.68;
    let mx;
    if (nearEdge) {
      const side = rng() < 0.5 ? -1 : 1;
      mx = side * (profile.innerHalfWidth - 0.5 - rng() * 8.5);
    } else {
      mx = (rng() - 0.5) * (profile.innerHalfWidth * 1.85);
    }
    dummy.position.set(mx, s.yTop + 0.01, s.zBack + 0.06);
    dummy.rotation.set(0, (rng() - 0.5) * 0.2, 0);
    dummy.scale.set(0.55 + rng() * 1.4, 0.45 + rng() * 0.65, 0.55 + rng() * 0.8);
    dummy.updateMatrix();
    mossMesh.setMatrixAt(i, dummy.matrix);

    const shade = 0.72 + rng() * 0.45;
    mossCol.setRGB(shade * 0.85, shade, shade * 0.9);
    mossMesh.setColorAt(i, mossCol);
  }
  mossMesh.instanceMatrix.needsUpdate = true;
  if (mossMesh.instanceColor) mossMesh.instanceColor.needsUpdate = true;
  mossMesh.computeBoundingSphere();
  group.add(mossMesh);

  // ---- 5. Weathered Fallen Stone Chips & Rubble Along Outer Treads ----
  // Only render low-poly procedural octahedron pebbles when V2 sculpted step blocks aren't loaded!
  if (v2StepAssets.length === 0) {
    const rubbleGeom = new THREE.OctahedronGeometry(0.26, 0);
    rubbleGeom.scale(1.3, 0.7, 1.0);
    const RUBBLE_COUNT = 110;
    const rubbleMesh = new THREE.InstancedMesh(rubbleGeom, mats.carvedMat, RUBBLE_COUNT);
    rubbleMesh.name = 'stairRubble';
    rubbleMesh.castShadow = false;
    rubbleMesh.receiveShadow = true;

    for (let i = 0; i < RUBBLE_COUNT; i++) {
      const stepIdx = Math.floor(rng() * profile.steps.length);
      const s = profile.steps[stepIdx];
      const side = rng() < 0.5 ? -1 : 1;
      const rx = side * (profile.innerHalfWidth - 0.8 - rng() * 6.0);
      dummy.position.set(rx, s.yTop + 0.10, s.zMid + (rng() - 0.5) * 0.35);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      const sc = 0.45 + rng() * 1.15;
      dummy.scale.set(sc, sc * (0.6 + rng() * 0.5), sc);
      dummy.updateMatrix();
      rubbleMesh.setMatrixAt(i, dummy.matrix);
    }
    rubbleMesh.instanceMatrix.needsUpdate = true;
    rubbleMesh.computeBoundingSphere();
    group.add(rubbleMesh);
  }

  // Per-flight distance LOD updater: hides sub-pixel 3D step monoliths at >325 m, inside
  // enclosed city streets (cam.y < 18 && cam.z > 242), or behind summit camera looking north!
  const tmpDir = new THREE.Vector3();
  group.userData.updateLOD = (camera) => {
    if (!camera || flightLodRecords.length === 0) return;
    const p = camera.position;
    camera.getWorldDirection(tmpDir);
    const inCityStreet = p.y < 18 && p.z > 242;
    const farAway = inCityStreet || p.z > 240 || p.z < -360;
    const atSummitFacingNorth = p.y > 220 && p.z < -280 && tmpDir.z < -0.22;
    for (let i = 0; i < flightLodRecords.length; i++) {
      const rec = flightLodRecords[i];
      const dist = p.distanceTo(rec.center);
      // At summit facing north (e.g. cu_last_one), keep Flight 3 full 3D and drop behind-camera Flights 0..2!
      const showHigh = !farAway && dist < 325 && (!atSummitFacingNorth || i === 3);
      rec.v2Group.visible = showHigh;
      rec.lodMesh.visible = !showHigh && (!atSummitFacingNorth || i === 3);
    }
  };

  return group;
}
