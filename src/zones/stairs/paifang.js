// ============================================================================
//  Monumental 5-Bay Stone 牌坊 Gate at the Foot of the Great Stair
//  (owner: @stairs)
//  Five-bay, six-pillar stone memorial archway (五间六柱石牌坊) at z = 128.
//  Its broad curved stone eaves & heavy lintels cast the legendary SHADOW LINE
//  — the last safe sanctuary before stepping into the lethal moonlight!
//  All solid meshes carry userData.occluder = true. Total: 4 draw calls.
// ============================================================================
import * as THREE from 'three';
import { mergeSafe, makeBox, makeCurvedStoneRoof } from './geomUtils.js';
import { enhanceStairsMaterial } from './v2MatEnhance.js';

/**
 * Add a pair of carved traditional Drum-Stones (抱鼓石) bracing front & back
 * of a monumental 牌坊 pillar at (px, zCenter).
 */
function addDrumStones(geoms, px, zCenter, scale = 1.0) {
  for (const dir of [-1, 1]) {
    const zBase = zCenter + dir * (1.55 * scale);
    // Stepped stone plinth
    geoms.push(makeBox(1.35 * scale, 0.65 * scale, 2.5 * scale, px, 0.325 * scale, zBase));
    geoms.push(makeBox(1.15 * scale, 0.35 * scale, 2.2 * scale, px, 0.82 * scale, zBase));
    // Vertical stone buttress slab connecting drum to pillar
    geoms.push(makeBox(0.85 * scale, 2.2 * scale, 1.15 * scale, px, 1.85 * scale, zCenter + dir * (1.05 * scale)));
    // Sculpted circular drum disc (石鼓)
    const drum = new THREE.CylinderGeometry(0.95 * scale, 0.95 * scale, 0.72 * scale, 12);
    drum.rotateZ(Math.PI * 0.5);
    drum.translate(px, 1.92 * scale, zCenter + dir * (1.85 * scale));
    geoms.push(drum);
    // Decorative scroll collar & small seated finial lion atop the drum
    geoms.push(makeBox(0.65 * scale, 0.55 * scale, 0.85 * scale, px, 3.05 * scale, zCenter + dir * (1.72 * scale)));
    const finial = new THREE.SphereGeometry(0.36 * scale, 7, 6);
    finial.scale(0.85, 1.15, 1.0);
    finial.translate(px, 3.55 * scale, zCenter + dir * (1.82 * scale));
    geoms.push(finial);
  }
}

/**
 * Add a stylized stone 斗拱 (dougong) bracket cluster beneath a 牌坊 eave beam.
 */
function addStoneDougongRow(geoms, xStart, xEnd, yBase, zCenter, count, depthScale = 1.0) {
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = xStart + (xEnd - xStart) * t;
    // Lower cap block (坐斗)
    geoms.push(makeBox(0.65, 0.35, 1.25 * depthScale, x, yBase + 0.18, zCenter));
    // Stepped cantilevered bracket arms (华拱) projecting north & south
    geoms.push(makeBox(0.45, 0.36, 2.25 * depthScale, x, yBase + 0.52, zCenter));
    geoms.push(makeBox(0.55, 0.38, 3.25 * depthScale, x, yBase + 0.88, zCenter));
    // Transverse lintel blocks (泥道拱)
    geoms.push(makeBox(1.35, 0.30, 0.55, x, yBase + 0.52, zCenter - 0.85 * depthScale));
    geoms.push(makeBox(1.35, 0.30, 0.55, x, yBase + 0.52, zCenter + 0.85 * depthScale));
  }
}

/**
 * Add carved spandrel brace brackets (雀替) tucked under beam-pillar corners.
 */
function addSpandrels(geoms, xLeft, xRight, yUnderBeam, zCenter, span = 1.9, drop = 1.45) {
  for (const [xEdge, dir] of [[xLeft, 1], [xRight, -1]]) {
    geoms.push(makeBox(span, 0.42, 0.82, xEdge + dir * (span * 0.5), yUnderBeam - 0.21, zCenter));
    geoms.push(makeBox(span * 0.68, 0.42, 0.72, xEdge + dir * (span * 0.34), yUnderBeam - 0.62, zCenter));
    geoms.push(makeBox(span * 0.38, drop - 0.82, 0.62, xEdge + dir * (span * 0.19), yUnderBeam - 0.82 - (drop - 0.82) * 0.5, zCenter));
  }
}

export function buildPaifangGate(profile, mats, assets = null) {
  const group = new THREE.Group();
  group.name = 'paifangGate';

  // Gate centerline at z = 128 (8 m south of step 1 at z = 120).
  // Broad roofs at y=13..26m cast the dark shadow sanctuary across z ≈ 133..152 on the forecourt!
  const zGate = 128.0;

  // 6 Monumental Pillars forming 5 bays:
  // Central bay: 18m (-9..+9), Inner bays: 11m (±9..±20), Outer bays: 11m (±20..±31)
  const pillars = [
    { x: -31, w: 1.55, h: 14.6, drumScale: 0.92 },
    { x: -20, w: 1.75, h: 18.6, drumScale: 1.05 },
    { x: -9,  w: 2.05, h: 22.8, drumScale: 1.22 },
    { x:  9,  w: 2.05, h: 22.8, drumScale: 1.22 },
    { x:  20, w: 1.75, h: 18.6, drumScale: 1.05 },
    { x:  31, w: 1.55, h: 14.6, drumScale: 0.92 },
  ];

  // ---- V2 Blender-baked 5-Bay Paifang Assembly (when all 6 modular GLBs exist) ----
  const drumA = assets?.get?.('stairs/paifang_pillar_drum') || null;
  const shaftA = assets?.get?.('stairs/paifang_pillar_shaft') || null;
  const beamCA = assets?.get?.('stairs/paifang_beam_center') || null;
  const beamSA = assets?.get?.('stairs/paifang_beam_side') || null;
  const roofCA = assets?.get?.('stairs/paifang_roof_center') || null;
  const roofSA = assets?.get?.('stairs/paifang_roof_side') || null;

  if (drumA && shaftA && beamCA && beamSA && roofCA && roofSA) {
    // V5 Material Hierarchy on the 5-Bay Paifang Gate:
    // 1) Warm weathered aged limestone-granite on plinths/drums/columns & carved beams (#8c8a88..#989693)
    // 2) Darker slate-charcoal stone-tile roofs with deep darkened eave undersides & moonlit silver ridges
    // 3) Deeply recessed dark slate memorial plaque framing luminous silver 「登月阶」 calligraphy
    const pillarStoneOpts = (name) => ({
      name,
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: (m) => enhanceStairsMaterial(m, {
        colorRGB: [1.24, 1.21, 1.18],
        aoMapIntensity: 0.90,
        normalScale: 0.46,
        envMapIntensity: 1.16,
        bounceColor: [0.22, 0.22, 0.24],
        rimColor: [0.22, 0.30, 0.44],
        stripMap: true,
        proceduralGranite: true,
        warmLimestone: true,
        eaveWeathering: true,
        roughnessOverride: 0.84,
        metalnessOverride: 0.04,
        cacheTag: 'paifang_pillar_v5',
      }),
      materialTag: 'stone',
    });
    const stoneOpts = (name) => ({
      name,
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: (m) => enhanceStairsMaterial(m, {
        colorRGB: [1.24, 1.21, 1.17],
        aoMapIntensity: 0.96,
        normalScale: 1.38,
        envMapIntensity: 1.18,
        bounceColor: [0.21, 0.21, 0.23],
        rimColor: [0.24, 0.32, 0.46],
        warmLimestone: true,
        eaveWeathering: true,
        cacheTag: 'paifang_stone_v5',
      }),
      materialTag: 'stone',
    });
    const roofOpts = (name) => ({
      name,
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      onMaterial: (m) => enhanceStairsMaterial(m, {
        colorRGB: [0.80, 0.86, 1.00],
        aoMapIntensity: 0.92,
        normalScale: 1.32,
        envMapIntensity: 1.58,
        roughnessOverride: 0.64,
        bounceColor: [0.10, 0.14, 0.22],
        rimColor: [0.32, 0.42, 0.58],
        paifangRoof: true,
        eaveWeathering: true,
        cacheTag: 'paifang_roof_v5',
      }),
      materialTag: 'tile',
    });

    // 1. Six sculpted 抱鼓石 drum-stone bases (uniformly scaled — zero drum squash!)
    const drumInst = assets.instanced(
      drumA,
      pillars.map((p) => ({ position: [p.x, 0, zGate], scale: p.drumScale })),
      pillarStoneOpts('paifangDrumsV2')
    );
    if (drumInst) group.add(drumInst);

    // 2. Six fluted octagonal Tang column shafts + capitals
    const shaftInst = assets.instanced(
      shaftA,
      pillars.map((p) => ({ position: [p.x, 0, zGate], scale: [p.w / 2.05, p.h / 22.8, p.w / 2.05] })),
      pillarStoneOpts('paifangShaftsV2')
    );
    if (shaftInst) group.add(shaftInst);

    // 3. Central grand bay architrave + 雀替 + 花板 + plaque frame + 9 Tang 斗拱 clusters
    const beamC = assets.clone(beamCA, stoneOpts('paifangBeamCenterV2'));
    if (beamC) {
      beamC.position.set(0, 12.2, zGate);
      group.add(beamC);
    }

    // 4. Four side bay architrave assemblies (2 inner 次间 + 2 outer 梢间)
    const sideBeamInst = assets.instanced(
      beamSA,
      [
        { position: [-14.5, 9.8, zGate], scale: [1, 1, 1] },
        { position: [14.5, 9.8, zGate], scale: [1, 1, 1] },
        { position: [-25.5, 8.0, zGate], scale: [1, 5.4 / 6.6, 0.92] },
        { position: [25.5, 8.0, zGate], scale: [1, 5.4 / 6.6, 0.92] },
      ],
      stoneOpts('paifangBeamsSideV2')
    );
    if (sideBeamInst) group.add(sideBeamInst);

    // 5. Central concave curved Tang 庑殿顶 tile roof w/ 筒瓦/瓦当/鸱吻
    const roofC = assets.clone(roofCA, roofOpts('paifangRoofCenterV2'));
    if (roofC) {
      roofC.position.set(0, 20.4, zGate);
      group.add(roofC);
    }

    // 6. Four side curved stone-tile roofs
    const sideRoofInst = assets.instanced(
      roofSA,
      [
        { position: [-14.5, 16.4, zGate], scale: [1, 1, 1] },
        { position: [14.5, 16.4, zGate], scale: [1, 1, 1] },
        { position: [-25.5, 13.4, zGate], scale: [13.8 / 14.4, 3.4 / 4.1, 8.8 / 9.6] },
        { position: [25.5, 13.4, zGate], scale: [13.8 / 14.4, 3.4 / 4.1, 8.8 / 9.6] },
      ],
      roofOpts('paifangRoofsSideV2')
    );
    if (sideRoofInst) group.add(sideRoofInst);

    // 7. Flanking weathered boundary stone steles + twin carved 「禁月碑」 warning steles at shadow line (z ≈ 124.8)
    const steleGeoms = [];
    for (const s of [-1, 1]) {
      const sx = s * 34.8;
      steleGeoms.push(makeBox(1.8, 0.55, 1.4, sx, 0.275, zGate + 4.5));
      steleGeoms.push(makeBox(1.25, 3.1, 0.45, sx, 2.05, zGate + 4.5));
      steleGeoms.push(makeBox(1.55, 0.42, 0.72, sx, 3.72, zGate + 4.5));

      // Twin Tang carved warning steles (禁月碑) flanking the central bay shadow-line threshold!
      const wx = s * 12.6;
      const wz = 124.8;
      // Stepped carved plinth + lotus collar + flared dragon-cap roof
      steleGeoms.push(makeBox(1.95, 0.42, 1.35, wx, 0.21, wz));
      steleGeoms.push(makeBox(1.55, 0.36, 1.05, wx, 0.60, wz));
      steleGeoms.push(makeBox(1.18, 2.95, 0.42, wx, 2.24, wz));
      steleGeoms.push(makeBox(1.48, 0.28, 0.68, wx, 3.84, wz));
      steleGeoms.push(makeBox(1.18, 0.38, 0.52, wx, 4.14, wz));
    }
    const steleMesh = new THREE.Mesh(mergeSafe(steleGeoms), mats.carvedMat || mats.paifangMat);
    steleMesh.name = 'paifangBoundaryAndWarningSteles';
    steleMesh.castShadow = true;
    steleMesh.receiveShadow = true;
    steleMesh.userData.occluder = true;
    group.add(steleMesh);

    // Inscribed front/back stone tablets on the twin 「禁月碑 · 逾影即石」 warning steles (1 draw call!)
    if (mats.warningSteleMat) {
      const faceGeoms = [];
      for (const s of [-1, 1]) {
        const wx = s * 12.6;
        const wz = 124.8;
        const fSouth = new THREE.PlaneGeometry(1.06, 2.68);
        fSouth.translate(wx, 2.24, wz + 0.22);
        faceGeoms.push(fSouth);
        const fNorth = new THREE.PlaneGeometry(1.06, 2.68);
        fNorth.rotateY(Math.PI);
        fNorth.translate(wx, 2.24, wz - 0.22);
        faceGeoms.push(fNorth);
      }
      const faceMesh = new THREE.Mesh(mergeSafe(faceGeoms), mats.warningSteleMat);
      faceMesh.name = 'warningSteleInscriptions';
      faceMesh.castShadow = false;
      faceMesh.receiveShadow = true;
      group.add(faceMesh);
    }

    // 8. 3D Carved Stone Memorial Plaque 「登 月 阶」 (Blender-baked 2K relief GLB, V1 fallback)
    const plaqueA = assets?.get?.('stairs/paifang_plaque') || null;
    if (plaqueA) {
      const plaqueV2 = assets.clone(plaqueA, {
        name: 'paifangPlaqueV2',
        castShadow: true,
        receiveShadow: true,
        occluder: true,
        onMaterial: (m) => enhanceStairsMaterial(m, {
          colorRGB: [1.30, 1.34, 1.44],
          aoMapIntensity: 0.72,
          normalScale: 1.28,
          envMapIntensity: 1.45,
          bounceColor: [0.22, 0.28, 0.40],
          rimColor: [0.26, 0.34, 0.50],
          plaqueGlyphLift: 1.12,
          cacheTag: 'paifang_plaque_v5',
        }),
        materialTag: 'stone',
      });
      if (plaqueV2) {
        plaqueV2.position.set(0, 17.75, zGate);
        group.add(plaqueV2);
      }
    } else {
      const plaqueGeom = new THREE.BoxGeometry(6.8, 2.7, 0.26);
      const plaqueMesh = new THREE.Mesh(plaqueGeom, mats.plaqueMat);
      plaqueMesh.name = 'paifangPlaque';
      plaqueMesh.position.set(0, 17.75, zGate + 0.72);
      plaqueMesh.castShadow = true;
      plaqueMesh.receiveShadow = true;
      plaqueMesh.userData.occluder = true;
      group.add(plaqueMesh);
    }

    return group;
  }

  const pillarGeoms = [];
  const lintelGeoms = [];
  const roofGeoms = [];

  // ---- 1. Six Massive Granite Pillars + 12 Drum-Stones (抱鼓石) ----
  for (const p of pillars) {
    // Broad stepped base pedestal
    pillarGeoms.push(makeBox(p.w + 1.1, 0.75, p.w + 1.1, p.x, 0.375, zGate));
    pillarGeoms.push(makeBox(p.w + 0.55, 0.55, p.w + 0.55, p.x, 1.02, zGate));

    // Main chamfered square/octagonal granite shaft
    const shaft = new THREE.CylinderGeometry(p.w * 0.56, p.w * 0.62, p.h - 1.3, 8);
    shaft.rotateY(Math.PI / 8);
    shaft.translate(p.x, 1.3 + (p.h - 1.3) * 0.5, zGate);
    pillarGeoms.push(shaft);

    // Carved capital neck rings near pillar top
    pillarGeoms.push(makeBox(p.w + 0.45, 0.45, p.w + 0.45, p.x, p.h - 1.4, zGate));
    pillarGeoms.push(makeBox(p.w + 0.65, 0.40, p.w + 0.65, p.x, p.h - 0.4, zGate));

    // Drum-stones front & back
    addDrumStones(pillarGeoms, p.x, zGate, p.drumScale);
  }

  // ---- 2. Five Graduated Archway Bays: Beams, Transoms, Brackets & Curved Roofs ----
  const bays = [
    // Central grand bay (明间) — wide 18m span, towering curved stone roof
    {
      xL: -9, xR: 9,
      yLower: 12.2, yUpper: 15.6, yEave: 20.4,
      roofW: 23.5, roofD: 11.4, roofH: 5.8, ridgeW: 13.8, cornerLift: 1.25,
      dougongCount: 9, dougongDepth: 1.4,
      isCentral: true,
    },
    // West & East inner side bays (次间)
    {
      xL: -20, xR: -9,
      yLower: 9.8, yUpper: 12.8, yEave: 16.4,
      roofW: 14.4, roofD: 9.6, roofH: 4.1, ridgeW: 7.4, cornerLift: 0.92,
      dougongCount: 6, dougongDepth: 1.15,
      isCentral: false,
    },
    {
      xL: 9, xR: 20,
      yLower: 9.8, yUpper: 12.8, yEave: 16.4,
      roofW: 14.4, roofD: 9.6, roofH: 4.1, ridgeW: 7.4, cornerLift: 0.92,
      dougongCount: 6, dougongDepth: 1.15,
      isCentral: false,
    },
    // West & East outer flank bays (梢间)
    {
      xL: -31, xR: -20,
      yLower: 8.0, yUpper: 10.6, yEave: 13.4,
      roofW: 13.8, roofD: 8.8, roofH: 3.4, ridgeW: 6.8, cornerLift: 0.80,
      dougongCount: 5, dougongDepth: 1.0,
      isCentral: false,
    },
    {
      xL: 20, xR: 31,
      yLower: 8.0, yUpper: 10.6, yEave: 13.4,
      roofW: 13.8, roofD: 8.8, roofH: 3.4, ridgeW: 6.8, cornerLift: 0.80,
      dougongCount: 5, dougongDepth: 1.0,
      isCentral: false,
    },
  ];

  for (const b of bays) {
    const xMid = (b.xL + b.xR) * 0.5;
    const span = b.xR - b.xL;

    // Lower heavy stone architrave beam (大额枋) + protective drip ledge
    lintelGeoms.push(makeBox(span, 1.35, 1.55, xMid, b.yLower, zGate));
    lintelGeoms.push(makeBox(span + 0.2, 0.32, 2.25, xMid, b.yLower + 0.78, zGate));
    addSpandrels(lintelGeoms, b.xL + 0.95, b.xR - 0.95, b.yLower - 0.65, zGate, b.isCentral ? 2.5 : 1.7, b.isCentral ? 1.85 : 1.35);

    // Carved transom panel (花板) between lower & upper lintels
    const transH = b.yUpper - b.yLower - 1.3;
    const transY = (b.yLower + b.yUpper) * 0.5;
    lintelGeoms.push(makeBox(span - 1.2, transH, 0.95, xMid, transY, zGate));
    // Vertical carved transom mullions creating deep moonlight relief shadows
    const mullionCount = b.isCentral ? 8 : 5;
    for (let m = 1; m < mullionCount; m++) {
      const mx = b.xL + (span * m) / mullionCount;
      lintelGeoms.push(makeBox(0.32, transH + 0.1, 1.32, mx, transY, zGate));
    }

    // Upper crossbeam (小额枋)
    lintelGeoms.push(makeBox(span, 1.15, 1.65, xMid, b.yUpper, zGate));

    // Upper frieze / plaque register beneath the dougong brackets
    const friezeH = b.yEave - b.yUpper - 1.55;
    if (friezeH > 0.3) {
      const friezeY = b.yUpper + 0.55 + friezeH * 0.5;
      if (b.isCentral) {
        // Flanking carved cloud panels framing the central stone 「登月阶」 plaque
        lintelGeoms.push(makeBox(4.4, friezeH, 1.15, -5.8, friezeY, zGate));
        lintelGeoms.push(makeBox(4.4, friezeH, 1.15, 5.8, friezeY, zGate));
        // Heavy carved stone frame housing the plaque
        lintelGeoms.push(makeBox(7.8, friezeH + 0.35, 1.35, 0, friezeY, zGate));
      } else {
        lintelGeoms.push(makeBox(span - 1.6, friezeH, 1.15, xMid, friezeY, zGate));
      }
    }

    // Tiered stone 斗拱 bracket sets supporting the curved eave
    addStoneDougongRow(
      lintelGeoms,
      b.xL + 1.1,
      b.xR - 1.1,
      b.yEave - 1.15,
      zGate,
      b.dougongCount,
      b.dougongDepth
    );

    // Deep-overhanging curved stone hipped roof (庑殿顶) with upturned 翼角
    const roof = makeCurvedStoneRoof({
      width: b.roofW,
      depth: b.roofD,
      height: b.roofH,
      ridgeWidth: b.ridgeW,
      cornerLift: b.cornerLift,
      segsU: b.isCentral ? 20 : 14,
      segsV: 10,
    });
    roof.translate(xMid, b.yEave, zGate);
    roofGeoms.push(roof);
  }

  // Flanking weathered boundary stone steles marking the outer shadow-line threshold
  for (const s of [-1, 1]) {
    const sx = s * 34.8;
    pillarGeoms.push(makeBox(1.8, 0.55, 1.4, sx, 0.275, zGate + 4.5));
    pillarGeoms.push(makeBox(1.25, 3.1, 0.45, sx, 2.05, zGate + 4.5));
    pillarGeoms.push(makeBox(1.55, 0.42, 0.72, sx, 3.72, zGate + 4.5));
  }

  // ---- Merge into 3 structural meshes + 1 plaque mesh (4 draw calls total!) ----
  const gateStone = mats.paifangMat || mats.carvedMat;
  const pillarMesh = new THREE.Mesh(mergeSafe(pillarGeoms), gateStone);
  pillarMesh.name = 'paifangPillars';
  pillarMesh.castShadow = true;
  pillarMesh.receiveShadow = true;
  pillarMesh.userData.occluder = true;
  group.add(pillarMesh);

  const lintelMesh = new THREE.Mesh(mergeSafe(lintelGeoms), gateStone);
  lintelMesh.name = 'paifangLintelsAndBrackets';
  lintelMesh.castShadow = true;
  lintelMesh.receiveShadow = true;
  lintelMesh.userData.occluder = true;
  group.add(lintelMesh);

  const roofMesh = new THREE.Mesh(mergeSafe(roofGeoms), mats.roofTileMat);
  roofMesh.name = 'paifangCurvedRoofs';
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  roofMesh.userData.occluder = true;
  group.add(roofMesh);

  // Carved Stone Name Plaque 「登 月 阶」 facing both south (+Z) and north (-Z)
  const plaqueGeom = new THREE.BoxGeometry(6.8, 2.7, 0.26);
  const plaqueMesh = new THREE.Mesh(plaqueGeom, mats.plaqueMat);
  plaqueMesh.name = 'paifangPlaque';
  plaqueMesh.position.set(0, 17.75, zGate + 0.65);
  plaqueMesh.castShadow = true;
  plaqueMesh.receiveShadow = true;
  plaqueMesh.userData.occluder = true;
  group.add(plaqueMesh);

  return group;
}
