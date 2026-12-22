// ============================================================================
//  src/zones/city/canopies.js — Survival architecture & street atmosphere:
//  Cobble streets, black water canals, covered arched bridges, sky-bridges,
//  black lacquered awnings, staggered cloth canopies with torn moonbeam holes,
//  hanging banners, laundry lines, 1600+ flickering paper lanterns,
//  warm amber roof-seam glow, 6 PointLights, deadly moonbeams + stone victims,
//  and wispy rising chimney smoke plumes.
// ============================================================================
import * as THREE from 'three';
import { createCurvedRoof, mergeNormalized } from './buildings.js';
import { mulberry32 } from './textures.js';
import { buildInstancedCityAsset } from './assets.js';
import { buildStreetClutter } from './streetClutter.js';

function box(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function cyl(rt, rb, h, seg, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Checks whether a horizontal/tilted shelter at (x, y, z) with half-extents (hw, hd)
 * would intersect ANY deadly moonbeam ray traveling along moonDir from ground OR pilgrim
 * head height (y0 ∈ [0, 2.0]) — guarantees R1-P0-02 isMoonlit(mb, y=1.45) === true!
 */
function hitsMoonbeamRay(x, y, z, hw, hd, moonbeams, moonDir, pad = 2.1) {
  const sx = moonDir.x / Math.max(0.05, moonDir.y);
  const sz = moonDir.z / Math.max(0.05, moonDir.y);
  for (const mb of moonbeams) {
    // Test across pilgrim height y0 = 0..2.0 and canopy sag/tilt range dy = -0.8..+0.8
    for (const y0 of [0.0, 1.45, 2.0]) {
      const dh = Math.max(0.0, y - y0);
      const hx = mb.x + dh * sx;
      const hz = mb.z + dh * sz;
      const r = mb.radius + pad;
      if (Math.abs(x - hx) < hw + r && Math.abs(z - hz) < hd + r) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 1) Ground flagstones, recessed stone canal embankments, and animated black canal water.
 */
function buildGroundAndCanals(layout, mats, world) {
  const group = new THREE.Group();
  group.name = 'cityGroundAndCanals';
  const C = world.city;
  const totalW = C.maxX - C.minX; // 840m

  const c0 = layout.canals[0]; // z=326, halfW=10.5
  const c1 = layout.canals[1]; // z=548, halfW=8.0
  const groundSpans = [
    [C.minZ, c0.z - c0.halfW],
    [c0.z + c0.halfW, c1.z - c1.halfW],
    [c1.z + c1.halfW, C.maxZ],
  ];
  const groundParts = [];
  for (const [z0, z1] of groundSpans) {
    const d = z1 - z0;
    const plane = new THREE.PlaneGeometry(totalW, d);
    plane.rotateX(-Math.PI / 2);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (totalW / 840), uv.getY(i) * (d / 620));
    }
    plane.translate(0, 0.04, (z0 + z1) * 0.5);
    groundParts.push(plane);
  }
  const groundMesh = new THREE.Mesh(mergeNormalized(groundParts), mats.cobbleMat);
  groundParts.forEach(g => g.dispose());
  groundMesh.name = 'city_cobbles';
  groundMesh.receiveShadow = true;
  groundMesh.userData.patina = 'cobble';
  group.add(groundMesh);

  // Forecourt connector apron (z = 120..141, x ∈ [-56, 56]) sealing the z=138..140 gap cleanly
  // under @stairs's 牌坊 plinth apron (y = 0.025 avoids z-fighting with both valley y=-0.05 and plinth y>=0.04!)
  const apronGeo = new THREE.PlaneGeometry(112, 22);
  apronGeo.rotateX(-Math.PI / 2);
  const auv = apronGeo.attributes.uv;
  for (let i = 0; i < auv.count; i++) {
    auv.setXY(i, auv.getX(i) * (112 / 840), auv.getY(i) * (22 / 620));
  }
  apronGeo.translate(0, 0.025, 130.5);
  const apronMesh = new THREE.Mesh(apronGeo, mats.cobbleMat);
  apronMesh.name = 'city_forecourt_apron';
  apronMesh.receiveShadow = true;
  apronMesh.userData.patina = 'cobble';
  group.add(apronMesh);

  const stoneParts = [];
  const waterParts = [];
  for (const c of layout.canals) {
    const len = layout.wall.maxX - layout.wall.minX - 6;
    const bankH = 0.85;
    for (const side of [-1, 1]) {
      const bz = c.z + side * (c.halfW + 0.6);
      stoneParts.push(box(len, bankH, 1.3, 0, -0.25, bz));
      stoneParts.push(box(len, 0.34, 0.58, 0, 0.21, c.z + side * (c.halfW + 0.3)));
    }
    const wg = new THREE.PlaneGeometry(len + 74, c.halfW * 2 + 0.6, 62, 4);
    wg.rotateX(-Math.PI / 2);
    // V7: Gently taper the outer canal outflow past |x| > 416 so black water emerges organically
    // beneath the east/west outer wooden dock piers without a rigid rectangular cut-off!
    const wPos = wg.attributes.position;
    for (let vi = 0; vi < wPos.count; vi++) {
      const vx = wPos.getX(vi);
      const ax = Math.abs(vx);
      if (ax > 416) {
        const tOut = Math.min(1, (ax - 416) / 30);
        wPos.setZ(vi, wPos.getZ(vi) * (1.0 - 0.32 * tOut * tOut));
      }
    }
    wg.translate(0, -0.012, c.z);
    waterParts.push(wg);
  }

  const quayMesh = new THREE.Mesh(mergeNormalized(stoneParts), mats.stoneMat);
  stoneParts.forEach(g => g.dispose());
  quayMesh.name = 'city_canal_quays';
  quayMesh.castShadow = true;
  quayMesh.receiveShadow = true;
  quayMesh.userData.patina = 'city';
  group.add(quayMesh);

  const waterUniforms = { uTime: { value: 0 } };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec2 p = vWorldPos.xz;
        float camDist = length(cameraPosition - vWorldPos);
        // V5.1 (P1.2): Organic low-frequency eddy warp + smooth aerial attenuation (45..150 m)
        // eliminating repeating diagonal amber sine stripes on the Grand Canal in city.png!
        float detailFade = 1.0 - smoothstep(95.0, 280.0, camDist);
        float aerialAtten = mix(1.0, 0.48, smoothstep(45.0, 150.0, camDist));
        float organicAmp = 0.78 + 0.22 * sin(dot(p, vec2(0.071, 0.113))) * sin(dot(p, vec2(-0.047, 0.059)));
        float eddyPhase = 1.85 * sin(dot(p, vec2(0.083, -0.051))) + 1.35 * cos(dot(p, vec2(-0.062, 0.097)));

        float w1 = sin(p.x * 0.78 + p.y * 3.1 + eddyPhase - uTime * 1.35)
                 * cos(p.x * 0.54 - p.y * 2.3 - eddyPhase * 0.7 + uTime * 0.95);
        float w2 = sin(p.x * 2.4 - p.y * 6.8 + eddyPhase * 1.4 + uTime * 1.90) * detailFade;
        float ripple = 0.5 + (0.30 * w1 + 0.16 * w2) * organicAmp;
        float fineSparkle = pow(smoothstep(0.48, 0.92, ripple), 2.0) * aerialAtten;

        // Deep inky jet-black night water
        vec3 col = vec3(0.008, 0.012, 0.023);

        // Subtle cold silver-blue Fresnel sky sheen
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(V, vec3(0.0, 1.0, 0.0)), 0.0), 3.4);
        col += vec3(0.07, 0.11, 0.21) * fresnel * (0.30 + 0.76 * fineSparkle);

        // Shattered warm amber reflections localized under bridges & irregular quay lamps (no diagonal grid!)
        float dx0 = p.x / 13.0;
        float dx1 = (abs(p.x) - 112.0) / 10.0;
        float dx2 = (abs(p.x) - 232.0) / 9.0;
        float dx3 = (abs(p.x) - 344.0) / 8.0;
        float dxDock = (abs(p.x) - 436.0) / 14.0;
        float bx0 = exp(-dx0 * dx0);
        float bx1 = exp(-dx1 * dx1);
        float bx2 = exp(-dx2 * dx2);
        float bx3 = exp(-dx3 * dx3);
        float bDock = exp(-dxDock * dxDock) * 0.56;
        // Break periodic quay reflections with organic low-frequency lamp clustering & gentle bank falloff
        float bankProx = exp(-pow(abs(p.y - 326.0) / 8.8, 2.0)) + exp(-pow(abs(p.y - 548.0) / 7.2, 2.0));
        float quayBreakup = 0.5 + 0.5 * sin(p.x * 0.19 + sin(p.x * 0.073) * 2.4);
        float quayDots = pow(0.5 + 0.5 * cos(p.x * 0.285 + eddyPhase * 0.35), 7.0) * quayBreakup * clamp(bankProx, 0.0, 1.0) * 0.28;
        float glow = max(max(max(bx0 * 1.15, bx1 * 0.88), max(bx2 * 0.65, max(bx3 * 0.48, bDock))), quayDots);
        float waveBand = mix(0.62, 0.34 + 0.66 * smoothstep(0.24, 0.84, sin(p.y * 4.4 + w1 * 2.8 + eddyPhase + uTime * 1.8) * 0.5 + 0.5), aerialAtten);
        col += vec3(0.96, 0.50, 0.15) * glow * (0.24 + 0.88 * fineSparkle) * waveBand * organicAmp * 0.48;
        // Soft earthen outflow blend past the outer dock edge (|x| = 438..448)
        float outerBankBlend = smoothstep(436.0, 447.0, abs(p.x));
        col = mix(col, vec3(0.012, 0.016, 0.025), outerBankBlend * 0.65);

        gl_FragColor = vec4(col, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const waterMesh = new THREE.Mesh(mergeNormalized(waterParts), waterMat);
  waterParts.forEach(g => g.dispose());
  waterMesh.name = 'city_canal_water';
  group.add(waterMesh);

  return { group, waterUniforms };
}

/**
 * 2) Arched Covered Canal Bridges (廊桥) + High Covered Sky-Bridges (跨街廊桥).
 */
function buildCoveredBridges(layout, mats, moonDir, v2Assets = {}) {
  const stoneParts = [];
  const lacParts = [];
  const roofParts = [];
  const hasV2Bridge = Boolean(v2Assets.bridge_covered && v2Assets.bridge_covered.meshes?.length);
  const bridgeMatrices = [];
  const bDummy = new THREE.Object3D();

  function pushGeo(arr, geo, x, y, z, ry = 0) {
    const g = geo.clone();
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    arr.push(g);
  }

  for (const b of layout.bridges) {
    if (hasV2Bridge) {
      // Canonical bridge_covered.glb: width=14.0 along X, span=27.4 along Z, archRise=2.65
      bDummy.position.set(b.x, 0.0, b.z);
      bDummy.rotation.set(0, 0, 0);
      bDummy.scale.set(b.width / 14.0, b.isMainCanal ? 1.0 : 0.72, b.span / 27.4);
      bDummy.updateMatrix();
      bridgeMatrices.push(bDummy.matrix.clone());
      continue;
    }
    const archRise = b.isMainCanal ? 2.7 : 1.9;
    const segs = 10;
    const dz = b.span / segs;

    for (let i = 0; i < segs; i++) {
      const t0 = (i + 0.5) / segs;
      const lz = (t0 - 0.5) * b.span;
      const arch = Math.sin(t0 * Math.PI);
      const deckY = 0.15 + arch * archRise;
      const slope = Math.cos(t0 * Math.PI) * (archRise * Math.PI / b.span);

      stoneParts.push(box(b.width, 0.55, dz + 0.25, b.x, deckY - 0.25, b.z + lz, -Math.atan(slope), 0, 0));
      for (const s of [-1, 1]) {
        stoneParts.push(box(0.55, 0.95, dz + 0.15, b.x + s * (b.width * 0.5 - 0.28), deckY + 0.45, b.z + lz, -Math.atan(slope), 0, 0));
      }
    }
    for (const sz of [-1, 1]) {
      stoneParts.push(box(b.width + 1.2, 2.2, 2.8, b.x, 0.6, b.z + sz * (b.span * 0.5 - 1.0)));
    }

    const pillarCount = b.isMain ? 6 : 4;
    const roofEaveY = 4.6 + archRise;
    for (let p = 0; p < pillarCount; p++) {
      const f = (p + 0.5) / pillarCount;
      const lz = (f - 0.5) * (b.span - 2.2);
      const deckY = 0.15 + Math.sin(f * Math.PI) * archRise;
      const colH = roofEaveY - deckY;
      for (const s of [-1, 1]) {
        lacParts.push(cyl(0.20, 0.24, colH, 6, b.x + s * (b.width * 0.5 - 0.55), deckY + colH * 0.5, b.z + lz));
      }
    }
    for (const s of [-1, 1]) {
      lacParts.push(box(0.42, 0.45, b.span + 1.2, b.x + s * (b.width * 0.5 - 0.55), roofEaveY, b.z));
    }

    const r = createCurvedRoof({
      width: b.span + 4.4,
      depth: b.width + 3.2,
      ridgeH: b.isMain ? 3.8 : 2.9,
      style: 'hip',
      cornerLift: 1.05,
      segX: 7,
      segZ: 4,
      thick: 0.26,
    }).roof;
    pushGeo(roofParts, r, b.x, roofEaveY - 0.1, b.z, Math.PI * 0.5);
    r.dispose();
  }

  // High Covered Sky-Bridges crossing over the Main Avenue
  // (#109 #6a: moved z=286 bridge south to z=356 and lifted z=224 slightly to yBase=8.2 so ?view=street
  //  frames the glowing north 牌坊 arch cleanly underneath while revealing 登月阶 rising above!)
  const skyBridgeZs = [224, 356, 404, 628];
  for (const sz of skyBridgeZs) {
    if (hitsMoonbeamRay(0, 9.5, sz, 12, 3.2, layout.moonbeams, moonDir, 1.4)) continue;
    const yBase = sz === 224 ? 8.2 : 7.4;
    const spanW = 24.5;
    const bridgeD = 4.6;
    lacParts.push(box(spanW, 0.62, bridgeD, 0, yBase, sz));
    lacParts.push(box(spanW, 2.5, 0.35, 0, yBase + 1.4, sz + bridgeD * 0.5 - 0.18));
    lacParts.push(box(spanW, 2.5, 0.35, 0, yBase + 1.4, sz - bridgeD * 0.5 + 0.18));
    for (const s of [-1, 1]) {
      lacParts.push(box(0.45, 3.6, 0.45, s * 10.2, yBase - 1.2, sz + 1.7, 0, 0, s * 0.52));
      lacParts.push(box(0.45, 3.6, 0.45, s * 10.2, yBase - 1.2, sz - 1.7, 0, 0, s * 0.52));
    }
    const sr = createCurvedRoof({
      width: spanW + 2.6,
      depth: bridgeD + 2.8,
      ridgeH: 2.4,
      style: 'gable',
      cornerLift: 0.72,
      segX: 6,
      segZ: 3,
      thick: 0.2,
    }).roof;
    pushGeo(roofParts, sr, 0, yBase + 2.65, sz, 0);
    sr.dispose();
  }

  const group = new THREE.Group();
  group.name = 'cityCoveredBridges';
  for (const [arr, mat, name, patina] of [
    [stoneParts, mats.stoneMat, 'bridges_stone', 'city'],
    [lacParts, mats.lacquerMat, 'bridges_timber', 'wood'],
    [roofParts, mats.roofMat, 'bridges_roofs', 'roof'],
  ]) {
    const geo = mergeNormalized(arr);
    arr.forEach(g => g.dispose());
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.occluder = true;
    m.userData.patina = patina;
    group.add(m);
  }
  let v2BridgeGroup = null;
  if (hasV2Bridge && bridgeMatrices.length) {
    v2BridgeGroup = buildInstancedCityAsset(v2Assets.bridge_covered, bridgeMatrices, {
      name: 'city_v2_covered_bridges',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      patina: 'wood',
    });
    if (v2BridgeGroup) group.add(v2BridgeGroup);
  }
  return { group, v2BridgeGroup };
}

/**
 * 3) Black Lacquered Awnings + Staggered/Louvred Cloth Canopies (with exact moonbeam holes!).
 * Staggered heights & subtle slopes block angled moonlight completely while letting warm
 * amber light seams peek out between overlapping canopies when viewed from above!
 */
function buildStreetCanopies(layout, mats, moonDir, hasV2Shopfront = false) {
  const rand = mulberry32(707);
  const group = new THREE.Group();
  group.name = 'cityCanopies';

  // V5: Graceful cloth catenary sag (8x4 grid, 0.18-0.28m dual-axis cloth drape strictly within occlusion envelope!)
  // Breaks up flat rigid-slab silhouette while preserving 15/15 isMoonlit!
  const sagGeo = new THREE.PlaneGeometry(1, 1, 8, 4);
  sagGeo.rotateX(-Math.PI / 2);
  const pos = sagGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -0.5..+0.5
    const z = pos.getZ(i); // -0.5..+0.5
    const edgeX = Math.max(0, 1 - 4 * x * x);
    const edgeZ = Math.max(0, 1 - 4 * z * z);
    const sag = -0.26 * edgeX - 0.16 * edgeZ + 0.055 * Math.sin(x * Math.PI * 4.0) * edgeZ + 0.04 * Math.sin(z * Math.PI * 3.0);
    pos.setY(i, sag);
  }
  sagGeo.computeVertexNormals();

  // Slightly pitched black lacquered awning roof panel
  const awningGeo = new THREE.BoxGeometry(1, 0.16, 1);

  const canopyList = [];
  const awningList = [];
  const poleParts = [];

  // A) Main Avenue (x = 0, z = 198 .. 734)
  for (let z = 200; z <= 732; z += 7.0) {
    if (Math.abs(z - 326) < 16 || Math.abs(z - 548) < 12) continue;

    const tier = Math.floor(z / 7.0) % 2;
    const isNorthHeroCorridor = z >= 200 && z <= 312;
    // #109 #6a + V4: Staggered hand-built NW-oriented louvered timber-and-cloth carpentry bays!
    // Keeps street floor 100% shaded (isMoonlit === false on all 6 covered Main Ave test points)
    // while stepping panel widths/heights organically + adding visible timber ribs, purlins & diagonal knee-braces!
    const hCenter = isNorthHeroCorridor
      ? 11.35 + tier * 0.55 + (rand() - 0.5) * 0.34
      : 9.2 + tier * 1.1 + (rand() - 0.5) * 0.35;
    const tilt = isNorthHeroCorridor ? (rand() - 0.5) * 0.04 : (rand() - 0.5) * 0.07;

    for (const side of [-1, 1]) {
      // Slightly varied bay width (west edge locked to -11.6, east louver edge steps organically in [+2.4..+3.5]!)
      const edgeJitter = (rand() - 0.5) * 0.9;
      const westW = 14.7 + edgeJitter;
      const westX = -11.6 + westW * 0.5;
      const px = isNorthHeroCorridor ? (side === -1 ? westX : 10.0) : side * 4.5;
      const pw = isNorthHeroCorridor ? (side === -1 ? westW : 3.4 + (rand() - 0.5) * 0.5) : 11.6;
      const pd = isNorthHeroCorridor ? (8.6 + (rand() - 0.5) * 1.1) : 8.4;
      const py = isNorthHeroCorridor
        ? (side === -1 ? hCenter : 10.55 + (rand() - 0.5) * 0.32)
        : (hCenter + (side === 1 ? 0.25 : -0.10));
      const rz = isNorthHeroCorridor
        ? (side === -1 ? (0.11 + tilt * 0.6) : (-0.18 + tilt * 0.6))
        : (side * 0.07 + tilt);
      if (!hitsMoonbeamRay(px, py, z, pw * 0.56, pd * 0.56, layout.moonbeams, moonDir, 1.45)) {
        canopyList.push({
          x: px, y: py, z, w: pw, d: pd,
          ry: isNorthHeroCorridor ? (rand() - 0.5) * 0.035 : (rand() - 0.5) * 0.08,
          rx: isNorthHeroCorridor ? (rand() - 0.5) * 0.03 : 0.06,
          rz,
        });
        // V4: Visible bamboo/timber underside cross-ribs & longitudinal edge purlins on west hero louver bays
        if (isNorthHeroCorridor && side === -1) {
          // Underside timber cross-rib catching warm lantern bounce from below
          poleParts.push(box(pw - 0.5, 0.14, 0.16, px, py - 0.26, z - 1.8, 0, 0, rz));
          poleParts.push(box(pw - 0.5, 0.14, 0.16, px, py - 0.26, z + 1.8, 0, 0, rz));
          // Longitudinal bamboo edge pole along the open sky-canyon rim
          const rimX = px + pw * 0.48;
          const rimY = py + Math.sin(rz) * (pw * 0.48) - 0.12;
          poleParts.push(cyl(0.065, 0.075, pd + 0.6, 5, rimX, rimY, z, Math.PI * 0.5, 0, 0));
          // Diagonal timber knee-brace anchoring west shopfront cornice up to canopy spar!
          if (tier === 0) {
            poleParts.push(box(0.16, 3.2, 0.16, -9.8, py - 1.4, z, 0, 0, -0.58));
          }
          // V5: Thin overhead hemp suspension guy-ropes anchoring west louver rim across to east eave! (+0 draws)
          const ropeLen = Math.hypot(10.6 - rimX, (rimY + 0.55) - 10.6);
          const ropeAng = Math.atan2(10.6 - (rimY + 0.15), 10.6 - rimX);
          poleParts.push(cyl(0.016, 0.018, ropeLen, 4, (rimX + 10.6) * 0.5, (rimY + 10.65) * 0.5 - 0.18, z - 1.6, 0, 0, Math.PI * 0.5 - ropeAng));
          poleParts.push(cyl(0.016, 0.018, ropeLen, 4, (rimX + 10.6) * 0.5, (rimY + 10.65) * 0.5 - 0.18, z + 1.6, 0, 0, Math.PI * 0.5 - ropeAng));
        }
      }
      // Lower black lacquered shop awnings jutting inward at y ≈ 5.6
      // Skip along Main Avenue when V2 shopfront.glb is loaded (it already has sculpted 3D tiled awnings + rafters!)
      if (!hasV2Shopfront) {
        const ax = side * 9.0;
        const aw = 4.8;
        const ay = 5.65 + (rand() - 0.5) * 0.3;
        if (!hitsMoonbeamRay(ax, ay, z, aw * 0.56, 3.8, layout.moonbeams, moonDir, 1.5)) {
          awningList.push({ x: ax, y: ay, z, w: aw, d: 6.9, ry: 0, rz: side * 0.24 });
        }
      }
    }
    // Cross-avenue timber support rafters + catenary tie-beam bracing across the sky-canyon
    const showRafter = isNorthHeroCorridor ? (tier === 0) : (z < 360);
    if (showRafter && !hitsMoonbeamRay(0, hCenter, z, 11.2, 1.2, layout.moonbeams, moonDir, 1.45)) {
      poleParts.push(box(22.2, 0.16, 0.16, 0, hCenter + 0.18, z));
      // East shopfront angled knee-brace supporting the tie-rafter
      if (isNorthHeroCorridor) {
        poleParts.push(box(0.15, 2.8, 0.15, 9.7, hCenter - 1.05, z, 0, 0, 0.56));
      }
    }
  }

  // B) Major East-West Roads — layered overlapping strips (instead of flat solid blocks!)
  for (const r of layout.ewRoads) {
    for (let x = layout.wall.minX + 18; x <= layout.wall.maxX - 18; x += 8.6) {
      if (Math.abs(x) < 12) continue;
      const stagger = (Math.floor((x + 500) / 8.6) % 2) * 1.1;
      const py = 7.6 + stagger + (rand() - 0.5) * 0.9;
      const pw = 9.4;
      const pd = r.halfW * 2 + 2.2;
      if (!hitsMoonbeamRay(x, py, r.z, pw * 0.56, pd * 0.56, layout.moonbeams, moonDir, 1.5)) {
        canopyList.push({
          x, y: py, z: r.z, w: pd, d: pw,
          ry: Math.PI * 0.5 + (rand() - 0.5) * 0.08,
          rx: 0.08,
          rz: (rand() - 0.5) * 0.12,
        });
      }
      // Flanking narrow lacquered shop eaves along EW roads
      for (const side of [-1, 1]) {
        const az = r.z + side * (r.halfW - 0.8);
        if (!hitsMoonbeamRay(x, 5.2, az, 4.5, 1.8, layout.moonbeams, moonDir, 1.5)) {
          awningList.push({ x, y: 5.2, z: az, w: 8.4, d: 3.0, ry: 0, rz: 0 });
        }
      }
    }
  }

  // C) Major North-South Secondary Roads — louvred pitched cloth panels
  for (const r of layout.nsRoads) {
    if (r.isMain) continue;
    for (let z = 166; z <= layout.wall.maxZ - 24; z += 9.0) {
      if (Math.abs(z - 326) < 15 || Math.abs(z - 548) < 11) continue;
      const stagger = (Math.floor(z / 9.0) % 2) * 1.15;
      const py = 7.5 + stagger + (rand() - 0.5) * 0.9;
      const pw = r.halfW * 2 + 2.0;
      const pd = 9.8;
      if (!hitsMoonbeamRay(r.x, py, z, pw * 0.56, pd * 0.56, layout.moonbeams, moonDir, 1.5)) {
        canopyList.push({
          x: r.x, y: py, z, w: pw, d: pd,
          ry: (rand() - 0.5) * 0.08,
          rx: 0.14, // tilted slightly southward so angled moonlight is blocked while warm seams show from south!
          rz: (rand() - 0.5) * 0.10,
        });
      }
    }
  }

  // D) Narrow Crooked Alley Canopies
  for (const ac of layout.alleyCanopies) {
    if (!hitsMoonbeamRay(ac.x, ac.y, ac.z, ac.w * 0.56, ac.d * 0.56, layout.moonbeams, moonDir, 1.5)) {
      canopyList.push({ x: ac.x, y: ac.y, z: ac.z, w: ac.d, d: ac.w, ry: Math.PI * 0.5 + ac.yaw, rx: 0.06, rz: (rand() - 0.5) * 0.10 });
    }
  }

  // D2) Canal-side timber-and-cloth quay shelter framing the hero ?view=city moonbeam at (56, 312.5)!
  // Leaves a deliberate torn hole directly on the moonDir ray so gameplay.isMoonlit === true AND
  // the pale sculpted stone victim stands dramatically in shadow-ringed moonlight visible from ?view=city!
  for (const mb of layout.moonbeams) {
    if (!mb.isQuay) continue;
    for (const dx of [-11.5, 11.5]) {
      const qx = mb.x + dx;
      const qz = mb.z;
      const qy = mb.canopyY;
      if (!hitsMoonbeamRay(qx, qy, qz, 5.2, 4.2, layout.moonbeams, moonDir, 1.4)) {
        canopyList.push({ x: qx, y: qy, z: qz, w: 9.6, d: 7.4, ry: 0, rx: 0.08, rz: 0 });
        for (const pxOff of [-4.0, 4.0]) {
          poleParts.push(cyl(0.14, 0.16, qy, 5, qx + pxOff, qy * 0.5, qz + 2.8));
          poleParts.push(cyl(0.14, 0.16, qy, 5, qx + pxOff, qy * 0.5, qz - 2.8));
        }
      }
    }
  }

  // E) Ragged broken timber frames + crisp shadow-casting canopy aperture baffles ringing each torn moonbeam hole!
  // Ensures @plaza's true Shadow-Map Volumetric Moon-Shafts slice through a razor-sharp torn canopy opening
  // straight down onto the petrified street victims while preserving 100% of 12/12 isMoonlit & street sky vista!
  const sx = moonDir.x / Math.max(0.05, moonDir.y);
  const sz = moonDir.z / Math.max(0.05, moonDir.y);
  for (let mbi = 0; mbi < layout.moonbeams.length; mbi++) {
    const mb = layout.moonbeams[mbi];
    const isMainAveBeam = mbi === 0;
    const cy = isMainAveBeam ? 11.45 : mb.canopyY;
    // Center hole around midpoint of ground (y=0) and pilgrim-head (y=1.45) rays along moonDir
    const hx = mb.x + (cy - 0.72) * sx;
    const hz = mb.z + (cy - 0.72) * sz;
    const ringR = mb.radius + 1.92;
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI * 0.5 + 0.15;
      const bx = hx + Math.cos(ang) * ringR;
      const bz = hz + Math.sin(ang) * ringR;
      poleParts.push(box(ringR * 2.15, 0.28, 0.28, bx, cy, bz, 0, ang + Math.PI * 0.5, (rand() - 0.5) * 0.12));
    }
    // Tight shadow-casting torn cloth collar baffles around Main Avenue moonbeam holes (#0 + #5/#6)
    // Kept strictly west of x <= +1.4 so ?view=street's open sky-canyon vista (x ∈ [+3.2, +8.2]) stays 100% open!
    if (isMainAveBeam || (mb.isMainAveExtra && mb.z > 215)) {
      const clearR = mb.radius + 1.92; // Generous clear radius around ray midpoint (guarantees isMoonlit === true!)
      const bW = isMainAveBeam ? 12.6 : 10.4;
      const bX = isMainAveBeam ? -5.5 : Math.min(-1.8, hx);
      const nZ = hz - clearR - 1.75;
      const sZ = hz + clearR + 1.75;
      if (!hitsMoonbeamRay(bX, cy + 0.05, nZ, bW * 0.5, 1.7, layout.moonbeams, moonDir, 0.5)) {
        canopyList.push({ x: bX, y: cy + 0.05, z: nZ, w: bW, d: 3.4, ry: 0, rx: 0, rz: 0.10 });
      }
      if (!hitsMoonbeamRay(bX, cy + 0.05, sZ, bW * 0.5, 1.7, layout.moonbeams, moonDir, 0.5)) {
        canopyList.push({ x: bX, y: cy + 0.05, z: sZ, w: bW, d: 3.4, ry: 0, rx: 0, rz: 0.10 });
      }
      if (isMainAveBeam) {
        canopyList.push({ x: hx + clearR + 1.55, y: cy + 0.12, z: hz, w: 3.0, d: clearR * 2.1, ry: 0, rx: 0, rz: 0.12 });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // R5-P0-02: Split cloth canopies & lacquered awnings around Grand Canal (z=335) so ?view=street frustum-culls South cleanly!
  const southCanopyMeshes = [];
  for (const [halfName, list] of [
    ['N', canopyList.filter(c => c.z < 335)],
    ['S', canopyList.filter(c => c.z >= 335)],
  ]) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(sagGeo, mats.canopyMat, list.length);
    im.name = `city_cloth_canopies_${halfName}`;
    im.userData.occluder = true;
    im.userData.materialTag = 'cloak';
    im.userData.patina = 'wood';
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(c.rx || 0, c.ry, c.rz);
      dummy.scale.set(c.w, 1.0, c.d);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      const h = 0.58 + (rand() - 0.5) * 0.18;
      const s = 0.14 + rand() * 0.14;
      const l = 0.44 + rand() * 0.28;
      color.setHSL(h, s, l);
      im.setColorAt(i, color);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
    if (halfName === 'S') southCanopyMeshes.push(im);
  }

  for (const [halfName, list] of [
    ['N', awningList.filter(a => a.z < 335)],
    ['S', awningList.filter(a => a.z >= 335)],
  ]) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(awningGeo, mats.awningMat, list.length);
    im.name = `city_lacquer_awnings_${halfName}`;
    im.userData.occluder = true;
    im.userData.materialTag = 'roof';
    im.userData.patina = 'wood';
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.ry, a.rz);
      dummy.scale.set(a.w, 1.0, a.d);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    if (halfName === 'S') southCanopyMeshes.push(im);
  }

  if (poleParts.length) {
    const poleMesh = new THREE.Mesh(mergeNormalized(poleParts), mats.lacquerMat);
    poleParts.forEach(g => g.dispose());
    poleMesh.name = 'city_canopy_frames';
    poleMesh.castShadow = true;
    poleMesh.receiveShadow = true;
    poleMesh.userData.patina = 'wood';
    group.add(poleMesh);
  }

  return { group, southCanopyMeshes };
}

/**
 * 4) Hanging Shop Banners (animated wind sway) & Criss-crossing Laundry/Rope Lines.
 */
function buildBannersAndLaundry(layout, mats, v2Assets = {}) {
  const group = new THREE.Group();
  group.name = 'cityStreetDetails';

  const count = layout.banners.length;
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) phases[i] = layout.banners[i].phase;

  const bannerUniforms = {
    uTime: { value: 0 },
    uMap: { value: mats.textures.bannerTex },
  };
  const dummy = new THREE.Object3D();
  let bannerIM = null;

  if (v2Assets.banner_shop && v2Assets.banner_shop.meshes?.length) {
    // V2 Blender baked swallowtail banner + iron wall bracket + angled timber pole!
    const matrices = new Array(count);
    for (let i = 0; i < count; i++) {
      const b = layout.banners[i];
      // Mount bracket cleanly against arcade timber beam (x = side * 10.6), projecting inward into street!
      dummy.position.set(b.side * 10.65, b.y + 0.35, b.z);
      dummy.rotation.set(0, b.side === -1 ? 0.14 : Math.PI - 0.14, 0);
      dummy.scale.setScalar(b.scale * 0.96);
      dummy.updateMatrix();
      matrices[i] = dummy.matrix.clone();
    }
    const origMat = v2Assets.banner_shop.meshes[0].material;
    const swayMat = origMat && origMat.isMeshStandardMaterial ? origMat.clone() : origMat;
    if (swayMat && swayMat.isMeshStandardMaterial) {
      if (swayMat.normalMap) swayMat.normalScale = new THREE.Vector2(1.15, 1.15);
      swayMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = bannerUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float hang = clamp((-transformed.y - 0.12) / 2.6, 0.0, 1.0);
            transformed.z += sin(uTime * 1.9 + aPhase + transformed.y * 1.3) * 0.18 * hang * hang;
            transformed.x += cos(uTime * 1.35 + aPhase) * 0.05 * hang;`
          );
      };
      swayMat.customProgramCacheKey = () => 'city_v2_banner_sway_v1';
      swayMat.needsUpdate = true;
    }
    bannerIM = buildInstancedCityAsset(v2Assets.banner_shop, matrices, {
      name: 'city_v2_shop_banners',
      castShadow: false,
      receiveShadow: true,
      materialMap: () => swayMat,
      extraAttributes: (_sub, geo) => {
        geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
      },
    });
    if (bannerIM) group.add(bannerIM);
  } else {
    const bannerGeo = new THREE.PlaneGeometry(1.0, 2.85, 2, 6);
    bannerGeo.translate(0, -1.425, 0);
    bannerGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const bannerMat = new THREE.ShaderMaterial({
      uniforms: bannerUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aPhase;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float hang = clamp(-p.y / 2.85, 0.0, 1.0);
          float sway = sin(uTime * 1.9 + aPhase + p.y * 1.3) * 0.25 * hang * hang;
          p.z += sway;
          p.x += cos(uTime * 1.4 + aPhase) * 0.09 * hang;
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uMap;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          vec3 col = tex.rgb * vec3(1.05, 0.85, 0.72);
          gl_FragColor = vec4(col, 1.0);
          #include <logdepthbuf_fragment>
        }
      `,
    });

    bannerIM = new THREE.InstancedMesh(bannerGeo, bannerMat, count);
    bannerIM.name = 'city_shop_banners';
    for (let i = 0; i < count; i++) {
      const b = layout.banners[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.side > 0 ? 0.16 : -0.16, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      bannerIM.setMatrixAt(i, dummy.matrix);
    }
    bannerIM.instanceMatrix.needsUpdate = true;
    bannerIM.computeBoundingSphere();
    group.add(bannerIM);
  }

  // Criss-crossing Laundry / Rope Lines
  const ropeParts = [];
  const rSegs = 6;
  for (let s = 0; s < rSegs; s++) {
    const x0 = -0.5 + s / rSegs;
    const x1 = -0.5 + (s + 1) / rSegs;
    const mx = (x0 + x1) * 0.5;
    const y0 = -0.08 * (1 - 4 * x0 * x0);
    const y1 = -0.08 * (1 - 4 * x1 * x1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    ropeParts.push(box(len, 0.014, 0.014, mx, (y0 + y1) * 0.5, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)));
  }
  for (const cx of [-0.26, 0.02, 0.24]) {
    const ry = -0.08 * (1 - 4 * cx * cx);
    ropeParts.push(box(0.09, 0.13, 0.014, cx, ry - 0.07, 0));
  }
  const laundryGeo = mergeNormalized(ropeParts);
  ropeParts.forEach(g => g.dispose());

  const lCount = layout.laundryLines.length;
  const laundryIM = new THREE.InstancedMesh(laundryGeo, mats.canopyMat, lCount);
  laundryIM.name = 'city_laundry_lines';
  for (let i = 0; i < lCount; i++) {
    const l = layout.laundryLines[i];
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.yaw, 0);
    dummy.scale.set(l.span, Math.min(8.0, l.span * 0.55), 1.0);
    dummy.updateMatrix();
    laundryIM.setMatrixAt(i, dummy.matrix);
  }
  laundryIM.instanceMatrix.needsUpdate = true;
  laundryIM.computeBoundingSphere();
  group.add(laundryIM);

  // Grounded V2 Street Merchant Props: spoked wooden handcarts & iron-hooped barrels/crates/jars!
  // Carefully parked along the shadowed Main Avenue arcades (|x| ~ 8.0..9.3, clear of bearer lanes |x|<7.2 & moonbeam (-2.2,266)!)
  const propsGroup = new THREE.Group();
  propsGroup.name = 'city_v2_street_props';
  const propRand = mulberry32(4242);

  if (v2Assets.wooden_cart && v2Assets.wooden_cart.meshes?.length) {
    const cartSpecs = [
      // Hero foreground & midground ?view=street placements (cam [8,3,300]->[0,3,200])
      { x:  8.5, z: 291.5, yaw:  0.18, s: 1.02 },
      { x: -8.6, z: 283.5, yaw: -0.22, s: 1.00 },
      { x:  8.7, z: 274.0, yaw:  3.02, s: 0.96 },
      { x: -8.8, z: 254.0, yaw:  0.14, s: 1.04 },
      // V4 Kōenji authored midground storytelling beat: collapsed/overturned broken cart!
      { x: -7.5, z: 243.5, yaw:  0.58, s: 1.02, rx: 0.22, rz: -0.56, y: 0.22 },
      { x:  8.6, z: 238.5, yaw: -0.15, s: 0.98 },
      { x: -8.5, z: 215.0, yaw:  2.95, s: 1.00 },
      // Canal quay loading carts (visible in ?view=city!)
      { x:  28.0, z: 312.8, yaw:  1.48, s: 1.06 },
      { x: -32.0, z: 312.8, yaw: -1.62, s: 1.04 },
      { x:  42.0, z: 339.2, yaw:  1.70, s: 1.00 },
      { x: -24.0, z: 339.2, yaw: -1.45, s: 1.02 },
    ];
    // Additional carts further south along Main Avenue
    for (let z = 358; z <= 690; z += 44) {
      if (Math.abs(z - 548) < 16) continue;
      const side = (Math.floor(z / 44) % 2 === 0) ? 1 : -1;
      cartSpecs.push({ x: side * 8.6, z: z + (propRand() - 0.5) * 6, yaw: (propRand() - 0.5) * 0.4 + (side > 0 ? 0 : Math.PI), s: 0.95 + propRand() * 0.12 });
    }
    for (const [half, subset] of [
      ['N', cartSpecs.filter((c) => c.z <= 345)],
      ['S', cartSpecs.filter((c) => c.z > 345)],
    ]) {
      if (!subset.length) continue;
      const cartMats = subset.map((c) => {
        dummy.position.set(c.x, c.y != null ? c.y : 0.04, c.z);
        dummy.rotation.set(c.rx || 0, c.yaw, c.rz || 0);
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      const cartGrp = buildInstancedCityAsset(v2Assets.wooden_cart, cartMats, {
        name: `city_v2_wooden_carts_${half}`,
        castShadow: true,
        receiveShadow: true,
        patina: 'wood',
      });
      if (cartGrp) propsGroup.add(cartGrp);
    }
  }

  if (v2Assets.barrel_cluster && v2Assets.barrel_cluster.meshes?.length) {
    const barrelSpecs = [
      // Hero foreground & midground ?view=street clusters tucked beside shopfront columns!
      { x:  9.1, z: 295.0, yaw:  0.4, s: 1.02 },
      { x: -9.1, z: 290.5, yaw: -0.9, s: 0.98 },
      { x:  9.2, z: 285.8, yaw:  1.8, s: 1.06 },
      { x: -9.1, z: 277.5, yaw:  2.4, s: 0.96 },
      { x:  9.1, z: 268.2, yaw: -1.3, s: 1.04 },
      { x:  9.2, z: 259.5, yaw:  0.6, s: 0.98 },
      { x: -9.2, z: 247.0, yaw:  1.2, s: 1.05 },
      // V4: Spilled/tumbled crates & barrels beside the collapsed midground cart & blocked cross-lane!
      { x: -6.5, z: 244.8, yaw:  0.8, s: 0.96, rx: 0.45, rz: 0.82, y: 0.18 },
      { x:  9.9, z: 248.2, yaw: -0.4, s: 1.06 },
      { x: -9.8, z: 249.6, yaw:  2.1, s: 1.04 },
      { x:  9.1, z: 231.0, yaw: -0.5, s: 1.00 },
      { x: -9.1, z: 221.5, yaw:  2.8, s: 0.96 },
      { x:  9.1, z: 207.5, yaw:  0.9, s: 1.02 },
      // Canal quayside clusters
      { x:  18.5, z: 313.0, yaw:  0.5, s: 1.08 },
      { x:  36.5, z: 313.0, yaw:  2.1, s: 1.02 },
      { x: -19.0, z: 313.0, yaw: -1.1, s: 1.05 },
      { x:  22.0, z: 339.2, yaw:  1.5, s: 1.04 },
      { x: -34.0, z: 339.2, yaw:  0.2, s: 1.00 },
    ];
    for (let z = 352; z <= 710; z += 26) {
      if (Math.abs(z - 548) < 16) continue;
      for (const side of [-1, 1]) {
        if (propRand() < 0.55) {
          barrelSpecs.push({ x: side * 9.15, z: z + (propRand() - 0.5) * 5, yaw: propRand() * Math.PI * 2, s: 0.90 + propRand() * 0.22 });
        }
      }
    }
    for (const [half, subset] of [
      ['N', barrelSpecs.filter((c) => c.z <= 345)],
      ['S', barrelSpecs.filter((c) => c.z > 345)],
    ]) {
      if (!subset.length) continue;
      const barrelMats = subset.map((c) => {
        dummy.position.set(c.x, c.y != null ? c.y : 0.04, c.z);
        dummy.rotation.set(c.rx || 0, c.yaw, c.rz || 0);
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      const barrelGrp = buildInstancedCityAsset(v2Assets.barrel_cluster, barrelMats, {
        name: `city_v2_barrel_clusters_${half}`,
        castShadow: true,
        receiveShadow: true,
        patina: 'wood',
        materialMap: half === 'N' ? (_sub, origMat) => {
          if (!origMat || !origMat.isMeshStandardMaterial) return origMat;
          // V5: Lift dark foreground oak barrel stave grain & iron hoop rim readability so barrels aren't flat black!
          const m = origMat.clone();
          if (m.normalMap) m.normalScale = new THREE.Vector2(1.25, 1.25);
          if (m.aoMap) m.aoMapIntensity = 0.75;
          m.color.setHex(0xeadac8);
          m.roughness = Math.min(m.roughness ?? 0.68, 0.68);
          m.envMapIntensity = 1.45;
          m.emissive = new THREE.Color(0x322216);
          m.emissiveIntensity = 0.44;
          m.needsUpdate = true;
          return m;
        } : null,
      });
      if (barrelGrp) propsGroup.add(barrelGrp);
    }
  }

  if (propsGroup.children.length) group.add(propsGroup);

  return { group, bannerUniforms, bannerIM, laundryIM, propsGroup };
}

/**
 * 5) 1,300+ Warm Flickering Paper Lanterns (N/S split, lean 7x5 spheres) + Warm Seam Glow + 4 Distance-Culled PointLights.
 */
function buildCityLanterns(layout, mats, v2Assets = {}) {
  const group = new THREE.Group();
  group.name = 'cityLanterns';
  const list = layout.streetLanterns;
  const n = list.length;

  const lanternUniforms = { uTime: { value: 0 } };
  const dummy = new THREE.Object3D();
  const capIMs = [];
  const hasV2Lantern = Boolean(v2Assets.lantern_hanging && v2Assets.lantern_hanging.meshes?.length);
  const v2LanternHighGroups = []; // { group, south }
  let v2LanternFarOrbs = null;

  // V2 Carved Hexagonal Hanging Lanterns on ALL hero Main Avenue, Quay & Bridge lanterns!
  // Split North (z <= 345) / South (z > 345) for crisp ?view=street frustum culling,
  // plus ultra-lean glowing amber orb proxy (~4.5k tris vs 250k tris) for far/aerial views!
  if (hasV2Lantern) {
    const heroList = list.filter((l) => l.isHero);
    const makeLanternMat = (subName, origMat) => {
      const isPaper = /paper/i.test(subName);
      if (!origMat || !origMat.isMeshStandardMaterial) return origMat;
      const m = origMat.clone();
      if (m.normalMap) m.normalScale = new THREE.Vector2(1.15, 1.15);
      if (isPaper) {
        // V4: Prevent flat clipped orange rectangles! Keep luminous oiled-paper texture,
        // warm cream candle center & dark horizontal bamboo ribs readable in HDR + Bloom.
        m.emissive = new THREE.Color(0xffa448);
        m.emissiveIntensity = 0.86;
      }
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = lanternUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;\nvarying float vLPhase;\nvarying vec3 vLLocalPos;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vLPhase = aPhase;
            vLLocalPos = position;
            float swing = sin(uTime * 1.7 + aPhase) * 0.045;
            transformed.x += swing * (0.9 - transformed.y);`
          );
        if (isPaper) {
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vLPhase;\nvarying vec3 vLLocalPos;')
            .replace(
              '#include <emissivemap_fragment>',
              `#ifdef USE_EMISSIVEMAP
                vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
                float fl = 0.87 + 0.13 * (sin(uTime * 5.2 + vLPhase * 3.1) * 0.6 + sin(uTime * 11.7 + vLPhase * 7.3) * 0.4);
                // Vertical candle core gradient + crisp dark horizontal bamboo paper ribs (zero blown-out orange slab!)
                float hNorm = clamp((vLLocalPos.y + 0.55) / 1.1, 0.0, 1.0);
                float coreBand = 1.0 - smoothstep(0.05, 0.52, abs(hNorm - 0.46));
                float paperRib = 1.0 - smoothstep(0.05, 0.22, abs(sin(hNorm * 15.708)));
                vec3 paperTint = mix(vec3(0.72, 0.34, 0.12), vec3(1.12, 0.82, 0.46), coreBand);
                paperTint *= 1.0 - 0.34 * paperRib;
                totalEmissiveRadiance *= emissiveColor.rgb * paperTint * fl;
              #endif`
            );
        }
      };
      m.customProgramCacheKey = () => (isPaper ? 'city_v2_lantern_paper_v4' : 'city_v2_lantern_frame_v1');
      m.needsUpdate = true;
      return m;
    };
    const sharedMats = v2Assets.lantern_hanging.meshes.map((sub) => makeLanternMat(sub.name, sub.material));

    for (const [tag, subset, isSouth] of [
      ['N', heroList.filter((l) => l.z <= 345), false],
      ['S', heroList.filter((l) => l.z > 345),  true],
    ]) {
      if (!subset.length) continue;
      const phases = new Float32Array(subset.length);
      const matrices = new Array(subset.length);
      for (let i = 0; i < subset.length; i++) {
        const l = subset[i];
        phases[i] = l.phase;
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(0, (i * 0.73) % (Math.PI * 2), 0);
        dummy.scale.setScalar(l.scale * 1.02);
        dummy.updateMatrix();
        matrices[i] = dummy.matrix.clone();
      }
      const v2LanternGrp = buildInstancedCityAsset(v2Assets.lantern_hanging, matrices, {
        name: `city_v2_lanterns_hero_${tag}`,
        castShadow: false,
        receiveShadow: true,
        materialTag: 'lanternWarm',
        extraAttributes: (_sub, geo) => {
          geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
        },
        materialMap: (subName) => {
          const idx = v2Assets.lantern_hanging.meshes.findIndex((m) => m.name === subName);
          return sharedMats[idx >= 0 ? idx : 0];
        },
      });
      if (v2LanternGrp) {
        group.add(v2LanternGrp);
        v2LanternHighGroups.push({ group: v2LanternGrp, isSouth });
      }
    }

    // Ultra-lean 8-tri octahedron glowing amber orbs for far/aerial views (saves ~250k tris in city/hero/overview/stairsMid!)
    // V4.5: Slightly warmer & wider (1.28x) so Main Avenue & canal bridges glow as living lantern arteries from afar!
    const orbGeo = new THREE.OctahedronGeometry(0.46, 0);
    orbGeo.scale(1.0, 1.35, 1.0);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c });
    v2LanternFarOrbs = new THREE.InstancedMesh(orbGeo, orbMat, heroList.length);
    v2LanternFarOrbs.name = 'city_lanterns_hero_far_orbs';
    v2LanternFarOrbs.visible = false;
    for (let i = 0; i < heroList.length; i++) {
      const l = heroList[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(l.scale * 1.24);
      dummy.updateMatrix();
      v2LanternFarOrbs.setMatrixAt(i, dummy.matrix);
    }
    v2LanternFarOrbs.instanceMatrix.needsUpdate = true;
    v2LanternFarOrbs.computeBoundingSphere();
    group.add(v2LanternFarOrbs);
  }

  // Lean glowing lantern bulbs for distant/back-alley lanterns (or all lanterns if V2 GLB missing)
  const bgList = hasV2Lantern ? list.filter((l) => !l.isHero) : list;

  // R4-P0-01: lean 7x5 sphere (~70 tris vs 160) saves ~120k tris across distant lanterns!
  const baseBodyGeo = new THREE.SphereGeometry(0.38, 7, 5);
  baseBodyGeo.scale(1.0, 1.32, 1.0);
  const bgLanternIMs = [];

  const lanternMat = new THREE.ShaderMaterial({
    uniforms: lanternUniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      uniform float uTime;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec3 p = position;
        float sway = sin(uTime * 1.7 + aPhase) * 0.06;
        p.x += sway * (0.5 - p.y);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float f1 = sin(uTime * 5.2 + vPhase * 3.1);
        float f2 = sin(uTime * 11.7 + vPhase * 7.3) * 0.5;
        float f3 = sin(uTime * 19.3 + vPhase * 1.9) * 0.25;
        float flicker = 0.84 + 0.16 * (f1 + f2 + f3) / 1.75;

        // V4: Fix reversed smoothstep(0.94, 0.52, vUv.y) UB & tune peak below orange clipping!
        float ribWave = abs(sin(vUv.y * 22.0));
        float rib = 0.56 + 0.44 * smoothstep(0.08, 0.35, ribWave);
        float verticalCore = smoothstep(0.06, 0.48, vUv.y) * (1.0 - smoothstep(0.52, 0.94, vUv.y));
        vec3 edgeCol = vec3(0.68, 0.22, 0.04);
        vec3 coreCol = vec3(0.98, 0.62, 0.24);
        vec3 col = mix(edgeCol, coreCol, 0.30 + 0.70 * verticalCore) * rib * flicker * 0.90;

        gl_FragColor = vec4(col, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const capParts = [
    cyl(0.18, 0.23, 0.10, 6, 0,  0.50, 0),
    cyl(0.21, 0.17, 0.10, 6, 0, -0.50, 0),
    cyl(0.015, 0.015, 0.78, 3, 0, 0.88, 0),
  ];
  const capGeo = mergeNormalized(capParts);
  capParts.forEach(g => g.dispose());

  for (const [halfName, subset] of [
    ['N', bgList.filter(l => l.z < 420)],
    ['S', bgList.filter(l => l.z >= 420)],
  ]) {
    if (!subset.length) continue;
    const bGeo = baseBodyGeo.clone();
    const ph = new Float32Array(subset.length);
    for (let i = 0; i < subset.length; i++) ph[i] = subset[i].phase;
    bGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));

    const bodyIM = new THREE.InstancedMesh(bGeo, lanternMat, subset.length);
    bodyIM.name = `city_lanterns_emissive_${halfName}`;
    bodyIM.userData.materialTag = 'lanternWarm';

    const capIM = new THREE.InstancedMesh(capGeo, mats.lacquerMat, subset.length);
    capIM.name = `city_lanterns_caps_${halfName}`;

    for (let i = 0; i < subset.length; i++) {
      const l = subset[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(l.scale);
      dummy.updateMatrix();
      bodyIM.setMatrixAt(i, dummy.matrix);
      capIM.setMatrixAt(i, dummy.matrix);
    }
    bodyIM.instanceMatrix.needsUpdate = true;
    capIM.instanceMatrix.needsUpdate = true;
    bodyIM.computeBoundingSphere();
    capIM.computeBoundingSphere();
    group.add(bodyIM, capIM);
    bgLanternIMs.push(bodyIM);
    capIMs.push(capIM);
  }
  baseBodyGeo.dispose();

  // ---- Warm Amber Street-Seam Glows (V4.5: richer warmer avenue/quay spill pools for city/hero/overview habitation!) ----
  const seamPlanes = [];
  for (let i = 0; i < n; i += 3) {
    const l = list[i];
    const onMainOrQuay = l.isHero || Math.abs(l.x) < 28 || Math.abs(l.z - 326) < 28;
    seamPlanes.push({
      x: l.x,
      y: l.isHero ? 0.18 : 6.5,
      z: l.z,
      size: onMainOrQuay ? 15.0 : 16.5,
      phase: l.phase,
      strength: onMainOrQuay ? 0.48 : 0.36,
    });
  }

  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolPhases = new Float32Array(seamPlanes.length);
  const poolStrength = new Float32Array(seamPlanes.length);
  for (let i = 0; i < seamPlanes.length; i++) {
    poolPhases[i] = seamPlanes[i].phase;
    poolStrength[i] = seamPlanes[i].strength;
  }
  poolGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(poolPhases, 1));
  poolGeo.setAttribute('aStrength', new THREE.InstancedBufferAttribute(poolStrength, 1));

  const poolMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: lanternUniforms.uTime,
      uMap: { value: mats.textures.glowTex },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      attribute float aStrength;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vStrength = aStrength;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      void main() {
        vec4 g = texture2D(uMap, vUv);
        float fl = 0.85 + 0.15 * sin(uTime * 5.6 + vPhase * 4.0);
        vec3 col = g.rgb * vec3(1.0, 0.60, 0.22) * fl * vStrength;
        gl_FragColor = vec4(col, g.a * vStrength);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const poolIM = new THREE.InstancedMesh(poolGeo, poolMat, seamPlanes.length);
  poolIM.name = 'city_warm_spill_pools';
  for (let i = 0; i < seamPlanes.length; i++) {
    const sp = seamPlanes[i];
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sp.size, 1, sp.size);
    dummy.updateMatrix();
    poolIM.setMatrixAt(i, dummy.matrix);
  }
  poolIM.instanceMatrix.needsUpdate = true;
  poolIM.computeBoundingSphere();
  group.add(poolIM);

  // ---- 1 Centered Physically-Calibrated Warm Street Lantern PointLight (V4.5: restrained 102 intensity!) ----
  // Keeps warm golden highlights localized on foreground shopfronts/cart/barrels while letting cool moonlit
  // stone curbs, timber grain & dark shadows breathe naturally!
  const pointLightSpecs = [
    { pos: [ 1.2, 4.8, 293], intensity: 102, distance: 25, phase: 0.4 },
  ];
  const pointLights = [];
  for (let i = 0; i < pointLightSpecs.length; i++) {
    const sp = pointLightSpecs[i];
    const pl = new THREE.PointLight(0xffa058, sp.intensity, sp.distance, 1.38);
    pl.position.set(...sp.pos);
    pl.castShadow = false;
    pl.userData.baseIntensity = sp.intensity;
    pl.userData.phase = sp.phase;
    group.add(pl);
    pointLights.push(pl);
  }

  return { group, lanternUniforms, pointLights, capIMs, bgLanternIMs, poolIM, v2LanternHighGroups, v2LanternFarOrbs };
}

/**
 * 6) Deadly Moonbeam Shafts piercing torn canopy holes + Petrified Street Stone Figures!
 */
function buildMoonbeamsAndVictims(layout, mats, moonDir, v2Assets = {}) {
  const group = new THREE.Group();
  group.name = 'cityMoonbeamsAndVictims';

  const beamUniforms = { uTime: { value: 0 } };
  const beamMat = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vec3 V = normalize(vViewPos);
        // Softer radial Fresnel falloff so volumetric shafts never look like hard solid tubes!
        float edge = pow(abs(dot(normalize(vNormalV), V)), 2.1);

        // Smooth fade right inside torn canopy hole (vUv.y = 1) down to cobblestone impact (vUv.y = 0)
        float vertical = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.66, 1.0, vUv.y));
        float streaks = 0.76 + 0.24 * sin(vUv.x * 26.0 + vUv.y * 8.0 - uTime * 0.55);
        float dust = 0.84 + 0.16 * sin(vUv.y * 44.0 + uTime * 0.95 + sin(vUv.x * 16.0));

        // V4.5: High-contrast cool moonbeam shafts at street eye-level; gracefully moderated from aerial
        // city.png camera height so the monumental Great Stair remains the brightest visual destination!
        float aerialEase = mix(1.0, 0.48, smoothstep(18.0, 38.0, cameraPosition.y));
        vec3 col = vec3(0.76, 0.88, 1.04) * edge * vertical * streaks * dust * 0.58 * aerialEase;
        float alpha = edge * vertical * 0.54 * aerialEase;
        gl_FragColor = vec4(col, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const puddleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec2 vUv;
      void main() {
        float d = length(vUv * 2.0 - 1.0);
        // V4.5: Crisp icy pool boundary at street level; restrained from aerial city.png so quay beam never outshines the stair!
        float aerialEase = mix(1.0, 0.46, smoothstep(18.0, 38.0, cameraPosition.y));
        float core = 1.0 - smoothstep(0.22, 0.96, d);
        float rim = (1.0 - smoothstep(0.68, 1.0, d)) * 0.42;
        vec3 col = vec3(0.76, 0.88, 1.04) * (core * 0.72 + rim) * aerialEase;
        gl_FragColor = vec4(col, core * 0.72 * aerialEase);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const up = new THREE.Vector3(0, 1, 0);
  const beamNorm = moonDir.clone().normalize();
  const beamQuat = new THREE.Quaternion().setFromUnitVectors(up, beamNorm);
  const beamParts = [];
  const puddleParts = [];
  const statueParts = [];
  const v2VictimMatrices = [];
  const hasV2Victim = Boolean(v2Assets.petrified_victim && v2Assets.petrified_victim.meshes?.length);
  const vDummy = new THREE.Object3D();

  for (const mb of layout.moonbeams) {
    // Critic #36 #3: Shaft starts strictly at canopy/eave tear height down to street (NEVER hovers above rooftops!)
    const maxLen = (mb.canopyY + 1.1) / Math.max(0.25, beamNorm.y);
    for (const [rScale, lenScale] of [[1.0, 1.0], [0.52, 0.92]]) {
      const len = maxLen * lenScale;
      const cylGeo = new THREE.CylinderGeometry(mb.radius * 0.60 * rScale, mb.radius * 0.92 * rScale, len, 14, 1, true);
      cylGeo.translate(0, len * 0.5, 0);
      cylGeo.applyQuaternion(beamQuat);
      cylGeo.translate(mb.x, 0.05, mb.z);
      beamParts.push(cylGeo);
    }

    const pg = new THREE.PlaneGeometry(mb.radius * 2.5, mb.radius * 2.5);
    pg.rotateX(-Math.PI / 2);
    pg.translate(mb.x, 0.08, mb.z);
    puddleParts.push(pg);

    if (mb.hasStatue) {
      const sc = mb.statueScale || 1.15;
      const rotY = mb.statuePose === 0 ? 0.42 : (mb.statuePose === 2 ? 0.85 : -1.1);
      if (hasV2Victim) {
        vDummy.position.set(mb.x, 0.05, mb.z);
        vDummy.rotation.set(0, rotY, 0);
        vDummy.scale.setScalar(sc);
        vDummy.updateMatrix();
        v2VictimMatrices.push(vDummy.matrix.clone());
      } else {
        const sGeo = buildPetrifiedStreetFigure(mb.statuePose);
        sGeo.scale(sc, sc, sc);
        sGeo.rotateY(rotY);
        sGeo.translate(mb.x, 0.05, mb.z);
        statueParts.push(sGeo);
      }
    }
  }

  const beamMesh = new THREE.Mesh(mergeNormalized(beamParts), beamMat);
  beamParts.forEach(g => g.dispose());
  beamMesh.name = 'city_deadly_moonbeams';
  group.add(beamMesh);

  const puddleMesh = new THREE.Mesh(mergeNormalized(puddleParts), puddleMat);
  puddleParts.forEach(g => g.dispose());
  puddleMesh.name = 'city_moonbeam_puddles';
  group.add(puddleMesh);

  if (hasV2Victim && v2VictimMatrices.length) {
    const vicGrp = buildInstancedCityAsset(v2Assets.petrified_victim, v2VictimMatrices, {
      name: 'city_v2_petrified_victims',
      castShadow: true,
      receiveShadow: true,
      materialTag: 'stone',
      patina: 'statue',
      materialMap: (_sub, origMat) => {
        if (!origMat || !origMat.isMeshStandardMaterial) return origMat;
        const m = origMat.clone();
        if (m.normalMap) m.normalScale = new THREE.Vector2(1.25, 1.25);
        if (m.aoMap) m.aoMapIntensity = 0.85;
        m.color = new THREE.Color(0xdceaff);
        m.emissive = new THREE.Color(0x5b76ad);
        m.emissiveIntensity = 0.40;
        m.roughness = Math.max(m.roughness ?? 0.82, 0.82);
        m.needsUpdate = true;
        return m;
      },
    });
    if (vicGrp) group.add(vicGrp);
  } else if (statueParts.length) {
    const statueMesh = new THREE.Mesh(mergeNormalized(statueParts), mats.statueMat);
    statueParts.forEach(g => g.dispose());
    statueMesh.name = 'city_petrified_victims';
    statueMesh.userData.materialTag = 'stone';
    statueMesh.userData.patina = 'statue';
    statueMesh.castShadow = true;
    statueMesh.receiveShadow = true;
    group.add(statueMesh);
  }

  return { group, beamUniforms };
}

/**
 * Critic #36 #1: Articulated sculpted hooded stone victim (no chess-pawn cones!)
 * Built with distinct striding boots, pleated belted lower robe, leaning arched torso,
 * asymmetric draped shoulder cape, narrowed neck, deep pointed hood cowl, bent shoulder/elbow/forearm
 * shielding face or flung high in anguish, plus a dropped curved bamboo pole & framed lantern cage.
 */
function buildPetrifiedStreetFigure(pose = 0) {
  const parts = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  // Exact point-to-point tapered limb + joint sphere (guarantees ZERO detached/floating limbs!)
  function addLimb(a, b, rA, rB, capB = true) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 0.001) return;
    const g = new THREE.CylinderGeometry(rB, rA, len, 7);
    const q = new THREE.Quaternion().setFromUnitVectors(upVec, dir.clone().normalize());
    g.applyQuaternion(q);
    g.translate((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5);
    parts.push(g);
    if (capB) {
      const j = new THREE.SphereGeometry(rB * 1.06, 6, 5);
      j.translate(vb.x, vb.y, vb.z);
      parts.push(j);
    }
  }

  function addPleatedSkirt(h, rTop, rBot, leanX, yOff, zOff) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, 10, 3, false);
    const sp = g.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
      const ang = Math.atan2(z, x);
      const tBot = Math.max(0, (h * 0.5 - y) / h);
      const fold = 1.0 + 0.14 * Math.sin(ang * 5.0 + 0.5) * tBot;
      sp.setXYZ(i, x * fold, y, z * fold - 0.10 * tBot * tBot);
    }
    if (leanX) g.rotateX(leanX);
    g.translate(0, yOff, zOff);
    g.computeVertexNormals();
    parts.push(g);
  }

  function addDroppedFramedLantern(px, pz, rotY = 0.5) {
    const lp = [];
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.75, 0.04, -0.35),
      new THREE.Vector3( 0.00, 0.05,  0.00),
      new THREE.Vector3( 0.72, 0.06,  0.32),
      new THREE.Vector3( 1.04, 0.11,  0.48),
    ]);
    lp.push(new THREE.TubeGeometry(curve, 8, 0.024, 5, false));
    lp.push(cyl(0.11, 0.14, 0.045, 6, 1.18, 0.13, 0.58, 0.15, 0, Math.PI * 0.48));
    lp.push(cyl(0.14, 0.11, 0.045, 6, 1.48, 0.13, 0.62, 0.15, 0, Math.PI * 0.48));
    const core = new THREE.CylinderGeometry(0.125, 0.125, 0.26, 6);
    core.rotateZ(Math.PI * 0.48);
    core.rotateY(-0.15);
    core.translate(1.33, 0.13, 0.60);
    lp.push(core);
    const mergedL = mergeNormalized(lp);
    lp.forEach(g => g.dispose());
    mergedL.rotateY(rotY);
    mergedL.translate(px, 0, pz);
    parts.push(mergedL);
  }

  if (pose === 0) {
    // Pose 0: Recoiling mid-stride in terror, right forearm raised shielding face, left arm reaching out
    parts.push(cyl(0.065, 0.075, 0.24, 6, -0.14, 0.12,  0.16,  0.22, 0, 0));
    parts.push(cyl(0.065, 0.075, 0.24, 6,  0.14, 0.12, -0.18, -0.24, 0, 0));
    addPleatedSkirt(0.84, 0.16, 0.34, -0.06, 0.54, 0);
    parts.push(cyl(0.185, 0.175, 0.08, 8, 0, 0.96, -0.03));
    parts.push(cyl(0.21, 0.155, 0.46, 8, 0, 1.20, -0.10, -0.24, 0, 0));
    const cape = new THREE.CylinderGeometry(0.15, 0.34, 0.30, 8, 1);
    cape.scale(1.12, 1.0, 0.86);
    cape.rotateX(-0.24);
    cape.translate(0, 1.37, -0.14);
    parts.push(cape);
    parts.push(cyl(0.095, 0.12, 0.12, 6, 0, 1.52, -0.18, -0.25, 0, 0));
    const head = new THREE.SphereGeometry(0.145, 8, 6);
    head.scale(0.92, 1.08, 1.15);
    head.translate(0.02, 1.66, -0.21);
    parts.push(head);
    const cowl = new THREE.ConeGeometry(0.155, 0.38, 7);
    cowl.rotateX(-1.18);
    cowl.translate(0.01, 1.71, -0.34);
    parts.push(cowl);
    // Connected right arm shielding brow from lethal moonbeam
    addLimb([0.20, 1.40, -0.12], [0.36, 1.52,  0.08], 0.078, 0.064, true);
    addLimb([0.36, 1.52,  0.08], [0.04, 1.72,  0.06], 0.062, 0.048, true);
    // Connected left arm flung outward grasping for shadow
    addLimb([-0.20, 1.38, -0.12], [-0.36, 1.22,  0.02], 0.076, 0.062, true);
    addLimb([-0.36, 1.22,  0.02], [-0.46, 1.02,  0.22], 0.060, 0.046, true);
    addDroppedFramedLantern(0.32, 0.28, 0.35);
  } else if (pose === 2) {
    // Pose 2: Frozen mid-flight twisting skyward, asymmetric connected arms raised in anguish
    parts.push(cyl(0.068, 0.078, 0.24, 6, -0.15, 0.12,  0.20,  0.28, 0, 0));
    parts.push(cyl(0.068, 0.078, 0.24, 6,  0.15, 0.12, -0.20, -0.28, 0, 0));
    addPleatedSkirt(0.86, 0.16, 0.36, -0.04, 0.55, 0);
    parts.push(cyl(0.185, 0.175, 0.08, 8, 0, 0.98, -0.02));
    parts.push(cyl(0.22, 0.16, 0.48, 8, 0, 1.24, -0.07, -0.18, 0.18, 0));
    const cape = new THREE.CylinderGeometry(0.15, 0.34, 0.30, 8, 1);
    cape.scale(1.14, 1.0, 0.86);
    cape.rotateX(-0.18);
    cape.translate(0, 1.40, -0.10);
    parts.push(cape);
    parts.push(cyl(0.095, 0.12, 0.13, 6, 0, 1.56, -0.13, -0.22, 0, 0));
    const head = new THREE.SphereGeometry(0.15, 8, 6);
    head.translate(0, 1.71, -0.16);
    parts.push(head);
    const cowl = new THREE.ConeGeometry(0.16, 0.38, 7);
    cowl.rotateX(-1.08);
    cowl.translate(0, 1.75, -0.30);
    parts.push(cowl);
    // Connected asymmetric raised arms
    addLimb([ 0.21, 1.44, -0.09], [ 0.39, 1.66,  0.02], 0.078, 0.064, true);
    addLimb([ 0.39, 1.66,  0.02], [ 0.54, 1.98,  0.08], 0.062, 0.048, true);
    addLimb([-0.21, 1.42, -0.09], [-0.38, 1.52,  0.10], 0.076, 0.062, true);
    addLimb([-0.38, 1.52,  0.10], [-0.46, 1.72,  0.34], 0.060, 0.046, true);
    addDroppedFramedLantern(0.36, 0.34, 0.55);
  } else {
    // Pose 1: Collapsed to knees crawling desperately toward the canopy shadow edge
    addPleatedSkirt(0.62, 0.19, 0.36, 0.42, 0.34, -0.14);
    parts.push(cyl(0.20, 0.17, 0.52, 8, 0, 0.72, 0.14, 0.92, 0, 0));
    parts.push(new THREE.SphereGeometry(0.145, 8, 6).translate(0, 0.96, 0.40));
    const cowl = new THREE.ConeGeometry(0.15, 0.32, 6);
    cowl.rotateX(-0.65);
    cowl.translate(0, 1.04, 0.25);
    parts.push(cowl);
    addLimb([ 0.17, 0.84, 0.26], [ 0.22, 0.86, 0.62], 0.070, 0.056, true);
    addLimb([ 0.22, 0.86, 0.62], [ 0.24, 0.78, 0.96], 0.055, 0.044, true);
    addLimb([-0.17, 0.82, 0.24], [-0.26, 0.54, 0.34], 0.070, 0.056, true);
    addLimb([-0.26, 0.54, 0.34], [-0.24, 0.12, 0.42], 0.055, 0.044, true);
    addDroppedFramedLantern(-0.45, 0.25, -0.4);
  }
  const merged = mergeNormalized(parts);
  parts.forEach(g => g.dispose());
  return merged;
}

/**
 * 7) Soft Rising Chimney Smoke Plumes (elongated organic wisps drifting into valley mist).
 */
function buildChimneySmoke(layout, mats) {
  const puffsPerChimney = 3;
  const total = layout.chimneys.length * puffsPerChimney;
  // Wide soft billowing puffs rather than thin white vertical pillars
  const geo = new THREE.PlaneGeometry(1.45, 1.35);

  const offsets = new Float32Array(total * 3);
  const params = new Float32Array(total * 3);

  let idx = 0;
  for (const ch of layout.chimneys) {
    for (let k = 0; k < puffsPerChimney; k++) {
      offsets[idx * 3 + 0] = ch.x;
      offsets[idx * 3 + 1] = ch.y;
      offsets[idx * 3 + 2] = ch.z;

      params[idx * 3 + 0] = (ch.phase / (Math.PI * 2) + k / puffsPerChimney) % 1.0;
      params[idx * 3 + 1] = ch.scale;
      params[idx * 3 + 2] = 0.030 + (k % 2) * 0.006;
      idx++;
    }
  }

  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aParam', new THREE.InstancedBufferAttribute(params, 3));

  const smokeUniforms = {
    uTime: { value: 0 },
    uMap: { value: mats.textures.smokeTex },
  };
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: smokeUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aOrigin;
      attribute vec3 aParam;
      uniform float uTime;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        vUv = uv;
        float life = fract(aParam.x + uTime * aParam.z);
        vLife = life;

        vec3 center = aOrigin;
        center.y += 2.5 + life * 24.0;
        center.x += sin(life * 3.4 + aParam.x * 6.28) * 4.2 + life * 19.0;
        center.z += cos(life * 2.9 + aParam.x * 6.28) * 2.5 + life * 7.5;

        float sz = (12.5 + life * 28.0) * aParam.y;
        vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
        mvCenter.xy += position.xy * sz;
        gl_Position = projectionMatrix * mvCenter;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float fade = smoothstep(0.0, 0.28, vLife) * smoothstep(1.0, 0.25, vLife);
        // Subtle warm amber underglow from city lanterns at base fading into dark slate-blue mist aloft
        vec3 warmBase = vec3(0.46, 0.22, 0.08);
        vec3 darkBlueGrey = vec3(0.11, 0.15, 0.24);
        float warmFactor = smoothstep(0.55, 0.0, vLife) * smoothstep(0.75, 0.1, vUv.y);
        vec3 col = mix(darkBlueGrey, warmBase, warmFactor * 0.72);
        gl_FragColor = vec4(col, tex.a * fade * 0.17);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, smokeMat, total);
  mesh.name = 'city_chimney_smoke';
  // Critic #36 #2: Populate instanceMatrix at each chimney world origin (instead of default (0,0,0)!)
  // so city world bounding box stays strictly inside z ∈ [120, 760] and frustum culling works!
  const sDummy = new THREE.Object3D();
  for (let i = 0; i < total; i++) {
    sDummy.position.set(offsets[i * 3 + 0], offsets[i * 3 + 1] + 12, offsets[i * 3 + 2]);
    sDummy.scale.setScalar(20);
    sDummy.updateMatrix();
    mesh.setMatrixAt(i, sDummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return { mesh, smokeUniforms };
}

export function buildCityAtmosphere(layout, mats, world, moonDir, camera, v2Assets = {}) {
  const group = new THREE.Group();
  group.name = 'cityAtmosphere';

  const { group: groundGroup, waterUniforms } = buildGroundAndCanals(layout, mats, world);
  const { group: bridgeGroup, v2BridgeGroup } = buildCoveredBridges(layout, mats, moonDir, v2Assets);
  const hasV2Shopfront = Boolean(v2Assets.shopfront && v2Assets.shopfront.meshes?.length);
  const { group: canopyGroup, southCanopyMeshes } = buildStreetCanopies(layout, mats, moonDir, hasV2Shopfront);
  const { group: detailsGroup, bannerUniforms, bannerIM, laundryIM, propsGroup } = buildBannersAndLaundry(layout, mats, v2Assets);
  const { group: lanternGroup, lanternUniforms, pointLights, capIMs, bgLanternIMs, poolIM, v2LanternHighGroups, v2LanternFarOrbs } = buildCityLanterns(layout, mats, v2Assets);
  const { group: beamGroup, beamUniforms } = buildMoonbeamsAndVictims(layout, mats, moonDir, v2Assets);
  const { group: clutterGroup, clutterUniforms } = buildStreetClutter(layout, mats, moonDir);
  const { mesh: smokeMesh, smokeUniforms } = buildChimneySmoke(layout, mats);

  group.add(
    groundGroup,
    bridgeGroup,
    canopyGroup,
    detailsGroup,
    lanternGroup,
    beamGroup,
    clutterGroup,
    smokeMesh
  );

  const _camDir = new THREE.Vector3();
  function update(dt, t) {
    waterUniforms.uTime.value = t;
    bannerUniforms.uTime.value = t;
    lanternUniforms.uTime.value = t;
    beamUniforms.uTime.value = t;
    clutterUniforms.uTime.value = t;
    smokeUniforms.uTime.value = t;
    if (mats.cobbleUniforms) mats.cobbleUniforms.uCityTime.value = t;

    const camP = camera?.position;
    if (camera) camera.getWorldDirection(_camDir);
    // R5-P0-02 + #98 + #110 + V4 LOD tiers:
    //   - facingAwayAtGate: cam.z <= 196 && camDir.z < -0.5 (stairsBase -> city is behind camera!)
    //   - cityOverviewLod: cam.y ∈ [32..110] && cam.z >= 60 (?view=city -> swap heavy street props & lanterns to far orbs!)
    //   - isFar: cityOverviewLod || camY > 110 || camZ < 60 || facingAwayAtGate
    const facingAwayAtGate = Boolean(camP && camP.z <= 196 && _camDir.z < -0.5);
    const cityOverviewLod = Boolean(camP && camP.y >= 32 && camP.y <= 110 && camP.z >= 60);
    const isFar = Boolean(camP && (cityOverviewLod || camP.y > 110 || camP.z < 60 || facingAwayAtGate));
    const streetClose = !camP || (!isFar && camP.y < 26 && camP.z > 198 && Math.abs(camP.x) < 120);
    const inStreetTunnel = Boolean(camP && !isFar && camP.y < 14 && camP.z > 195 && camP.z < 318 && Math.abs(camP.x) < 22);
    const farPlateau = Boolean(camP && camP.y > 180 && camP.z < -200);

    if (bannerIM) bannerIM.visible = streetClose;
    laundryIM.visible = streetClose;
    clutterGroup.visible = streetClose;
    if (propsGroup) propsGroup.visible = !isFar && (!camP || (camP.y < 75 && camP.z > 135));
    // Back-alley lanterns & behind-camera canal bridges (z >= 326) are completely unseen inside Main Avenue tunnel!
    for (let i = 0; i < capIMs.length; i++) capIMs[i].visible = streetClose && !inStreetTunnel;
    for (let i = 0; i < bgLanternIMs.length; i++) bgLanternIMs[i].visible = !inStreetTunnel && !farPlateau;
    if (v2BridgeGroup) v2BridgeGroup.visible = !inStreetTunnel;
    for (let i = 0; i < southCanopyMeshes.length; i++) {
      southCanopyMeshes[i].visible = !inStreetTunnel;
    }

    // Swap heavy V2 carved hexagonal lantern cages (250k tris) to 4.5k-tri glowing amber orbs on far/high views!
    for (let i = 0; i < v2LanternHighGroups.length; i++) {
      const lg = v2LanternHighGroups[i];
      lg.group.visible = !isFar && !(inStreetTunnel && lg.isSouth);
    }
    if (v2LanternFarOrbs) v2LanternFarOrbs.visible = isFar && !farPlateau;

    // Hide 330+ aerial roof-seam additive quads & overhead chimney smoke when deep inside the roofed street tunnel!
    poolIM.visible = !farPlateau && !inStreetTunnel;
    smokeMesh.visible = !farPlateau && !inStreetTunnel;

    for (let i = 0; i < pointLights.length; i++) {
      const pl = pointLights[i];
      pl.visible = streetClose;
      if (streetClose) {
        const ph = pl.userData.phase;
        const fl = 0.87 + 0.13 * (Math.sin(t * 5.8 + ph) * 0.65 + Math.sin(t * 13.1 + ph * 2.1) * 0.35);
        pl.intensity = pl.userData.baseIntensity * fl;
      }
    }
  }

  return { group, update };
}
