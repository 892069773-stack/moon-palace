// ============================================================================
//  src/zones/palace/podium.js — Triple White-Marble 须弥座 (Sumeru Podium),
//  carved balustrades (望柱 / 栏板 / 螭首 dragon waterspouts), dragon-carved
//  imperial ramp (丹陛御路), flanking stairs, and Moon Goddess fore-terrace.
// ============================================================================
import * as THREE from 'three';
import { makeScaledBox, makeExtrudedPoly, regularPolyXZ, composeMatrix } from './geo.js';

// Deterministic spatial micro-hash for centuries-old marble settling & weathering diversity
function bayHash(x, y, z, salt = 0) {
  const s = Math.sin(x * 12.9898 + y * 4.1414 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Add a carved white-marble balustrade run along a line segment from (x0,z0) to (x1,z1)
 * at base height y, skipping any intervals listed in `gaps` (each [t0, t1] in distance along segment).
 * `outwardYaw` is the angle in Y pointing outward from the terrace edge (for Chishou spouts).
 */
export function addBalustradeRun(batcher, inst, x0, z0, x1, z1, y, gaps = [], opts = {}) {
  const {
    postSpacing = 3.2,
    height = 1.48,
    addChishou = true,
    chishouY = y - 0.55,
    outwardDir = null, // { nx, nz } outward unit normal for Chishou spouts
  } = opts;

  const dx = x1 - x0, dz = z1 - z0;
  const totalLen = Math.hypot(dx, dz);
  if (totalLen < 0.8) return;
  const ux = dx / totalLen, uz = dz / totalLen;
  const segYaw = Math.atan2(dx, dz);

  // Convert gaps into solid sub-segments [a, b]
  const sortedGaps = [...gaps].sort((a, b) => a[0] - b[0]);
  const segments = [];
  let cursor = 0;
  for (const [ga, gb] of sortedGaps) {
    const a = Math.max(0, Math.min(totalLen, ga));
    const b = Math.max(0, Math.min(totalLen, gb));
    if (a > cursor + 0.6) segments.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (totalLen > cursor + 0.6) segments.push([cursor, totalLen]);

  const chishouYaw = outwardDir ? Math.atan2(outwardDir.nx, outwardDir.nz) : segYaw + Math.PI / 2;

  for (const [sa, sb] of segments) {
    const len = sb - sa;
    const bays = Math.max(1, Math.round(len / postSpacing));
    const step = len / bays;
    const midD = (sa + sb) * 0.5;
    const mx = x0 + ux * midD, mz = z0 + uz * midD;

    const useV2BalPanel = Boolean(opts.v2 && opts.v2.has('balustrade_panel'));

    if (!useV2BalPanel) {
      // Procedural fallback: bottom curb (地栿) & continuous top handrail (寻杖)
      batcher.addBox('marble', 0.48, 0.26, len, mx, y + 0.13, mz, { occluder: false, castShadow: false }, { ry: segYaw }, 0.25);
      batcher.addBox('marble', 0.34, 0.18, len, mx, y + height, mz, { occluder: false, castShadow: false }, { ry: segYaw }, 0.25);
    }

    // Individual carved relief panels (栏板) & instanced cloud-lotus posts (望柱)
    for (let i = 0; i <= bays; i++) {
      const d = sa + i * step;
      const px = x0 + ux * d, pz = z0 + uz * d;
      // Subtle centuries-old settling micro-imperfections (breaks sterile CAD uniformity, zero gaps!)
      const h1 = bayHash(px, y, pz, 1) - 0.5;
      const h2 = bayHash(px, y, pz, 2) - 0.5;
      const h3 = bayHash(px, y, pz, 3) - 0.5;
      inst.addTRS('post', px, y, pz, h1 * 0.028, segYaw + h2 * 0.045, h3 * 0.028, 1.0 + h2 * 0.025, 0.96 + h1 * 0.032, 1.0 + h3 * 0.025);

      // Dragon-head waterspouts (螭首) protruding proudly past the Sumeru cornice overhang!
      if (addChishou && outwardDir && (i % 2 === 1)) {
        inst.addTRS(
          'chishou',
          px + outwardDir.nx * 0.62,
          chishouY + h3 * 0.02,
          pz + outwardDir.nz * 0.62,
          h1 * 0.025, chishouYaw + h2 * 0.035, h3 * 0.02, 1.04, 1.04 + h1 * 0.03, 1.04
        );
      }

      if (i < bays) {
        const pm = sa + (i + 0.5) * step;
        const bx = x0 + ux * pm, bz = z0 + uz * pm;
        if (useV2BalPanel) {
          // V2 Blender-sculpted carved balustrade panel + 净瓶 balusters + 寻杖 handrail + 地栿 curb!
          // Authored 3.0 m along local X -> rotate segYaw + PI/2 so X runs along the balustrade!
          const bh1 = bayHash(bx, y, bz, 4) - 0.5;
          const bh2 = bayHash(bx, y, bz, 5) - 0.5;
          const sx = Math.max(0.2, (step - 0.16) / 3.0);
          inst.addTRS('balPanel', bx, y + bh1 * 0.015, bz, bh2 * 0.012, segYaw + Math.PI / 2, bh1 * 0.010, sx, 0.98 + bh2 * 0.022, 1.0);
        } else {
          const panelLen = Math.max(0.4, step - 0.36);
          const gPanel = new THREE.BoxGeometry(0.18, height - 0.36, panelLen);
          batcher.add('marbleCarved', gPanel, { x: bx, y: y + 0.24 + (height - 0.36) * 0.5, z: bz, ry: segYaw }, {
            occluder: false, castShadow: false, receiveShadow: true,
          });
          gPanel.dispose();
        }
      }
    }
  }
}

/**
 * Add a stepped 5-profile Sumeru (须弥座) rectangular block from y0 to y1.
 * Includes base plinth, lower molding, recessed waist (束腰) with carved pilasters,
 * upper molding, and overhanging cornice cap!
 */
export function addSumeruBlock(batcher, cx, cz, width, depth, y0, y1, opts = {}) {
  const { occluder = true, embedBottom = 0.8, pilasterSpacing = 5.2, inst = null, v2 = null, edgeGaps = null } = opts;
  const h = y1 - y0;

  // V2 Blender-sculpted double-lotus & 壶门 carved Sumeru wall bays clad all 4 faces!
  if (inst && v2 && v2.has('sumeru_wall')) {
    // Solid inner marble core (occluder + flush top terrace deck slab + embedded skirt)
    const coreH = h + embedBottom;
    batcher.addBox('marble', width - 0.12, coreH, depth - 0.12, cx, y1 - coreH * 0.5, cz, { occluder }, null, 0.10);
    // Clean projecting top marble coping lip overhanging the deep recessed tier shadow band!
    batcher.addBox('marble', width + 0.56, 0.24, depth + 0.56, cx, y1 - 0.12, cz, { occluder: false, castShadow: false }, null, 0.10);
    // Four carved corner masonry piers (角柱) sealing every outer corner cleanly!
    const hw = width * 0.5, hd = depth * 0.5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        batcher.addBox('marble', 0.94, h, 0.94, cx + sx * (hw + 0.08), y0 + h * 0.5, cz + sz * (hd + 0.08), { occluder: false, castShadow: false }, null, 0.14);
        batcher.addBox('marbleShadow', 1.18, 0.48, 1.18, cx + sx * (hw + 0.08), y1 - 0.48, cz + sz * (hd + 0.08), { occluder: false, castShadow: false }, null, 0.18);
      }
    }

    const sy = h / 5.0; // sumeru_wall authored at 6.0 m wide × 5.0 m tall, relief facing +Z!
    const tileEdge = (x0, z0, x1, z1, outYaw, gaps = []) => {
      const dx = x1 - x0, dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const ux = dx / len, uz = dz / len;
      const nx = Math.sin(outYaw), nz = Math.cos(outYaw);
      const sortedGaps = [...gaps].sort((a, b) => a[0] - b[0]);
      const segs = [];
      let cur = 0;
      for (const [ga, gb] of sortedGaps) {
        const a = Math.max(0, Math.min(len, ga));
        const b = Math.max(0, Math.min(len, gb));
        if (a > cur + 0.8) segs.push([cur, a]);
        cur = Math.max(cur, b);
      }
      if (len > cur + 0.8) segs.push([cur, len]);

      for (const [sa, sb] of segs) {
        const segLen = sb - sa;
        const segMid = (sa + sb) * 0.5;
        const smx = x0 + ux * segMid;
        const smz = z0 + uz * segMid;
        // V4.5 Monograph-Crisp Tier Shadow Reveal Bands (merges into marbleShadow -> +0 draws!):
        // 1. Narrow grounded base-contact shadow band at tier foot (y = y0)
        batcher.addBox('marbleShadow', segLen + 0.16, 0.48, 0.58, smx + nx * 0.16, y0 + 0.24, smz + nz * 0.16, { occluder: false, castShadow: false }, { ry: outYaw }, 0.16);
        // 2. Deep narrow recessed shadow reveal immediately under projecting top coping lip (y = y1 - 0.48)
        batcher.addBox('marbleShadow', segLen + 0.22, 0.48, 0.72, smx + nx * 0.24, y1 - 0.48, smz + nz * 0.24, { occluder: false, castShadow: false }, { ry: outYaw }, 0.16);
        // 3. Crisp bright beveled marble edge bead framing the top cornice lip directly above the shadow band!
        batcher.addBox('marble', segLen + 0.28, 0.22, 0.84, smx + nx * 0.30, y1 - 0.11, smz + nz * 0.30, { occluder: false, castShadow: false }, { ry: outYaw }, 0.14);

        const bays = Math.max(1, Math.round(segLen / 6.0));
        const bayLen = segLen / bays;
        const sx = (bayLen + 0.04) / 6.0;
        for (let i = 0; i < bays; i++) {
          const d = sa + (i + 0.5) * bayLen;
          const px = x0 + ux * d;
          const pz = z0 + uz * d;
          inst.addTRS('sumeruWall', px, y0, pz, 0, outYaw, 0, sx, sy, 1.0);
        }
      }
    };
    tileEdge(cx - hw, cz + hd, cx + hw, cz + hd, 0,            edgeGaps?.south || []); // South (+Z)
    tileEdge(cx + hw, cz - hd, cx - hw, cz - hd, Math.PI,      edgeGaps?.north || []); // North (-Z)
    tileEdge(cx + hw, cz + hd, cx + hw, cz - hd, Math.PI / 2,  edgeGaps?.east  || []); // East (+X)
    tileEdge(cx - hw, cz - hd, cx - hw, cz + hd, -Math.PI / 2, edgeGaps?.west  || []); // West (-X)
    return;
  }

  const baseH = h * 0.16;
  const lowMldH = h * 0.11;
  const waistH = h * 0.44;
  const upMldH = h * 0.12;
  const capH = h * 0.17;

  // Solid embedded base plinth (圭角)
  const plinthH = baseH + embedBottom;
  batcher.addBox('marble', width + 1.1, plinthH, depth + 1.1, cx, y0 + baseH - plinthH * 0.5, cz, { occluder }, null, 0.12);

  // Lower lotus molding (下枭)
  const yLow = y0 + baseH;
  batcher.addBox('marble', width + 0.55, lowMldH, depth + 0.55, cx, yLow + lowMldH * 0.5, cz, { occluder: false }, null, 0.14);

  // Recessed Sumeru waist (束腰) — darker contrast catches dramatic shadow under cornice!
  const yWaist = yLow + lowMldH;
  batcher.addBox('marbleShadow', width - 0.45, waistH, depth - 0.45, cx, yWaist + waistH * 0.5, cz, { occluder }, null, 0.16);

  // Carved vertical relief pilasters (间柱) rhythmically articulating the recessed waist
  const pilW = 0.55, pilD = 0.38;
  const nx = Math.max(2, Math.floor(width / pilasterSpacing));
  for (let i = 0; i <= nx; i++) {
    const px = cx - width * 0.5 + (i / nx) * width;
    for (const sgn of [-1, 1]) {
      batcher.addBox('marble', pilW, waistH + 0.08, pilD, px, yWaist + waistH * 0.5, cz + sgn * (depth * 0.5 - 0.15), { occluder: false }, null, 0.25);
    }
  }
  const nz = Math.max(2, Math.floor(depth / pilasterSpacing));
  for (let j = 1; j < nz; j++) {
    const pz = cz - depth * 0.5 + (j / nz) * depth;
    for (const sgn of [-1, 1]) {
      batcher.addBox('marble', pilD, waistH + 0.08, pilW, cx + sgn * (width * 0.5 - 0.15), yWaist + waistH * 0.5, pz, { occluder: false }, null, 0.25);
    }
  }

  // Upper lotus molding (上枭)
  const yUp = yWaist + waistH;
  batcher.addBox('marble', width + 0.55, upMldH, depth + 0.55, cx, yUp + upMldH * 0.5, cz, { occluder: false }, null, 0.14);

  // Top overhanging cornice deck (上枋)
  const yCap = yUp + upMldH;
  batcher.addBox('marble', width + 1.25, capH, depth + 1.25, cx, yCap + capH * 0.5, cz, { occluder }, null, 0.10);
}

/**
 * Add an imperial marble staircase descending along a cardinal axis, with optional
 * central dragon-carved ramp (丹陛御路) and sloped marble cheek walls (垂带) + posts.
 *
 * dir: 'S' (+Z descending), 'N' (-Z descending), 'E' (+X descending), 'W' (-X descending)
 */
export function addMarbleStair(batcher, inst, spec) {
  const {
    cx, cz,           // top edge center of stair
    width,            // total outer width (including cheek walls)
    yTop, yBot,       // top deck height -> bottom landing height
    run,              // horizontal length from top edge to bottom toe
    dir = 'S',
    stepCount = 34,
    hasDragonRamp = false,
    rampWidth = 9.4,
    cheekWidth = 1.05,
  } = spec;

  // Direction vector from top -> bottom
  let dx = 0, dz = 0;
  if (dir === 'S') dz = 1;
  else if (dir === 'N') dz = -1;
  else if (dir === 'E') dx = 1;
  else if (dir === 'W') dx = -1;

  const yaw = Math.atan2(dx, dz); // local +Z points down the stair
  const rise = yTop - yBot;
  const stepRise = rise / stepCount;
  const stepTread = run / stepCount;
  const slopeAng = Math.atan2(rise, run);
  const slopeLen = Math.hypot(rise, run);

  // Helper to place local stair box (lx across width, ly vertical, lz distance down stair from top edge)
  const placeLocal = (matKey, w, h, d, lx, ly, lz, rx = 0, opts = { occluder: false }) => {
    const wx = cx + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
    const wz = cz - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
    batcher.addBox(matKey, w, h, d, wx, ly, wz, opts, { rx, ry: yaw }, 0.15);
  };

  // Solid sloped stone foundation core beneath the stairs (prevents seeing gaps underneath!)
  const coreGeo = new THREE.BufferGeometry();
  const hw = width * 0.5;
  // Wedge prism in local space: x in [-hw, hw], z in [0, run], y from yBot-0.6 to sloping line
  const v = [
    // Right face (+hw)
    hw, yBot - 0.6, 0,   hw, yBot - 0.6, run,  hw, yTop - 0.25, 0,
    // Left face (-hw)
    -hw, yBot - 0.6, 0,  -hw, yTop - 0.25, 0,  -hw, yBot - 0.6, run,
    // Sloped underside/deck support
    -hw, yTop - 0.25, 0,  hw, yTop - 0.25, 0,  hw, yBot - 0.1, run,
    -hw, yTop - 0.25, 0,  hw, yBot - 0.1, run, -hw, yBot - 0.1, run,
    // Back vertical face (z=0)
    -hw, yBot - 0.6, 0,   hw, yBot - 0.6, 0,   hw, yTop - 0.25, 0,
    -hw, yBot - 0.6, 0,   hw, yTop - 0.25, 0,  -hw, yTop - 0.25, 0,
  ];
  coreGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  coreGeo.computeVertexNormals();
  batcher.add('marble', coreGeo, { x: cx, y: 0, z: cz, ry: yaw }, { occluder: true, castShadow: true, receiveShadow: true });
  coreGeo.dispose();

  // Outer carved cheek-walls (垂带) + sloped handrails + stepped finial posts (望柱)
  const outerCheekX = width * 0.5 - cheekWidth * 0.5;
  for (const sgn of [-1, 1]) {
    const lx = sgn * outerCheekX;
    // Sloped solid marble cheek-wall rising ~1.15m above stair pitch
    placeLocal('marble', cheekWidth, 1.55, slopeLen + 0.8, lx, (yTop + yBot) * 0.5 + 0.35, run * 0.5, slopeAng);
    // Decorative top handrail cap along cheek-wall
    placeLocal('marbleShadow', cheekWidth + 0.16, 0.24, slopeLen + 0.9, lx, (yTop + yBot) * 0.5 + 1.18, run * 0.5, slopeAng);

    // Finial posts (望柱) along sloped cheek-wall (top, tiers, and bottom landing!)
    const postStops = [0.02, 0.33, 0.66, 0.98];
    for (const frac of postStops) {
      const lz = frac * run;
      const py = THREE.MathUtils.lerp(yTop, yBot, frac) + 0.45;
      const wx = cx + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
      const wz = cz - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
      inst.addTRS('post', wx, py, wz, 0, yaw, 0, 1.05, 1.05, 1.05);
    }
  }

  // Stepped marble treads
  const innerSpan = width - cheekWidth * 2;
  if (hasDragonRamp) {
    // Inner dragon-ramp curb rails flanking the central carved dragon slab
    const curbW = 0.72;
    const rampHalf = rampWidth * 0.5;
    for (const sgn of [-1, 1]) {
      const lx = sgn * (rampHalf + curbW * 0.5);
      placeLocal('marble', curbW, 1.10, slopeLen + 0.5, lx, (yTop + yBot) * 0.5 + 0.25, run * 0.5, slopeAng);
      // Small ceremonial posts at top & bottom of dragon ramp
      for (const frac of [0.02, 0.98]) {
        const lz = frac * run;
        const py = THREE.MathUtils.lerp(yTop, yBot, frac) + 0.20;
        const wx = cx + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
        const wz = cz - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
        inst.addTRS('post', wx, py, wz, 0, yaw, 0, 0.88, 0.88, 0.88);
      }
    }

    // THE IMPERIAL DRAGON-CARVED RAMP (丹陛御路, #109 #2):
    // Clean 1024×2048 Sobel normal-mapped Hanbaiyu marble dragon-and-cloud monolith framed in
    // real 3D carved marble border moldings & stepped corner reliefs (zero low-poly spider/beetle spikes!)
    const wx = cx + Math.sin(yaw) * (run * 0.5);
    const wz = cz + Math.cos(yaw) * (run * 0.5);
    const slabGeo = new THREE.BoxGeometry(rampWidth, 0.64, slopeLen + 0.22);
    batcher.add('dragonRamp', slabGeo, { x: wx, y: (yTop + yBot) * 0.5 + 0.16, z: wz, rx: slopeAng, ry: yaw }, {
      occluder: false, castShadow: true, receiveShadow: true,
    });
    slabGeo.dispose();

    // Real 3D beveled carved marble perimeter frame rails & stepped key-fret moldings framing the relief field!
    const frH = 0.22, frW = 0.54;
    const midY = (yTop + yBot) * 0.5 + 0.49;
    const normLiftY = Math.cos(slopeAng) * 0.08;
    const normLiftZ = Math.sin(slopeAng) * 0.08;
    for (const sgn of [-1, 1]) {
      // Side carved marble border rails
      placeLocal('marble', frW, frH, slopeLen + 0.22, sgn * (rampWidth * 0.5 - frW * 0.5), midY + normLiftY, run * 0.5 + normLiftZ, slopeAng);
      // Inner recessed shadow fillet
      placeLocal('marbleShadow', 0.14, 0.14, slopeLen - 0.8, sgn * (rampWidth * 0.5 - frW - 0.12), midY + normLiftY - 0.04, run * 0.5 + normLiftZ, slopeAng);
    }
    // Top & bottom carved marble threshold border rails (clean flush cap at podium lip & stair foot)
    for (const frac of [0.025, 0.975]) {
      const lz = frac * run;
      const py = THREE.MathUtils.lerp(yTop, yBot, frac) + 0.44;
      placeLocal('marble', rampWidth - 0.04, frH, 0.56, 0, py, lz, slopeAng);
    }

    // Left and right flanking steps either side of the dragon ramp (with subtle recessed riser shadow fillet!)
    const stairSideW = (innerSpan - rampWidth - curbW * 2) * 0.5;
    const sideOffset = rampHalf + curbW + stairSideW * 0.5;
    for (let i = 0; i < stepCount; i++) {
      const sy = yTop - (i + 0.5) * stepRise;
      const sz = (i + 0.5) * stepTread;
      for (const sgn of [-1, 1]) {
        placeLocal('marble', stairSideW, stepRise * 0.42, stepTread + 0.16, sgn * sideOffset, sy + stepRise * 0.29, sz);
        placeLocal('marbleShadow', stairSideW - 0.04, stepRise * 0.62, stepTread + 0.04, sgn * sideOffset, sy - stepRise * 0.19, sz - 0.04);
      }
    }
  } else {
    // Full-width marble steps with crisp riser shadow contrast
    for (let i = 0; i < stepCount; i++) {
      const sy = yTop - (i + 0.5) * stepRise;
      const sz = (i + 0.5) * stepTread;
      placeLocal('marble', innerSpan, stepRise * 0.42, stepTread + 0.16, 0, sy + stepRise * 0.29, sz);
      placeLocal('marbleShadow', innerSpan - 0.04, stepRise * 0.62, stepTread + 0.04, 0, sy - stepRise * 0.19, sz - 0.04);
    }
  }
}

/**
 * Build a ceremonial tall bronze lunar tripod censer (御前宝鼎) for the outer
 * fore-terrace wings (kept far away from actors).
 */
function addBronzeCenser(batcher, x, y, z) {
  // White marble octagonal pedestal
  const ped = makeExtrudedPoly(regularPolyXZ(8, 2.2, Math.PI / 8, x, z), y, y + 1.35, 0.25);
  batcher.add('marble', ped, null, { occluder: false, castShadow: true, receiveShadow: true });
  ped.dispose();

  // Three curved bronze legs + belly cauldron + tall twin ceremonial handles + pierced lid
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const leg = new THREE.CylinderGeometry(0.18, 0.26, 1.35, 8);
    batcher.add('bronze', leg, { x: x + Math.cos(a) * 0.95, y: y + 1.95, z: z + Math.sin(a) * 0.95 });
    leg.dispose();
  }
  const bowlPts = [
    new THREE.Vector2(0.0, 2.30),
    new THREE.Vector2(1.25, 2.45),
    new THREE.Vector2(1.55, 3.05),
    new THREE.Vector2(1.38, 3.65),
    new THREE.Vector2(1.52, 3.85),
    new THREE.Vector2(1.15, 3.92),
    new THREE.Vector2(1.05, 4.55),
    new THREE.Vector2(0.45, 4.95),
    new THREE.Vector2(0.18, 5.35),
    new THREE.Vector2(0.0, 5.55),
  ];
  const bowl = new THREE.LatheGeometry(bowlPts, 14);
  batcher.add('bronze', bowl, { x, y, z }, { occluder: false, castShadow: true, receiveShadow: true });
  bowl.dispose();

  // Twin vertical imperial ears (鼎耳)
  for (const sgn of [-1, 1]) {
    batcher.addBox('bronze', 0.22, 1.15, 0.42, x + sgn * 1.48, y + 4.10, z, { occluder: false });
  }
}

/**
 * Build the complete 3-tier white-marble 须弥座 podium for the Main Hall of 广寒宫:
 *   • Tier 1: y = 240.0 .. 246.0 (front fore-terrace face at z = -630)
 *   • Tier 2: y = 246.0 .. 251.5 (front fore-terrace face at z = -633)
 *   • Tier 3: y = 251.5 .. 256.0 (front fore-terrace face at z = -636; Moon Goddess at [0, 256, -640])
 *   • Grand axial stair + dragon ramp 御路 descending to z = -620 (flush with @plaza walkway)
 *   • Flanking front stairs, east/west stairs, rear north stair
 *   • Full carved marble balustrades & dragon-head waterspouts on all 3 tiers
 */
export function buildMainPodium(batcher, inst, world, v2 = null, targetGroup = null) {
  const baseY = world.palace.baseY; // 240
  const groundTopY = baseY + 0.06;  // 240.06 flush with @plaza flagstones

  // Three progressive tiers of the convex 凸-plan 须弥座 podium
  const tiers = [
    {
      y0: baseY, y1: 246.0,
      mainMinX: -96, mainMaxX: 96, mainMinZ: -744, mainMaxZ: -644,
      foreMinX: -62, foreMaxX: 62, foreMaxZ: -630, // exact podiumFrontZ!
    },
    {
      y0: 246.0, y1: 251.5,
      mainMinX: -86, mainMaxX: 86, mainMinZ: -738, mainMaxZ: -649,
      foreMinX: -54, foreMaxX: 54, foreMaxZ: -633,
    },
    {
      y0: 251.5, y1: 256.0,
      mainMinX: -76, mainMaxX: 76, mainMinZ: -732, mainMaxZ: -654,
      foreMinX: -46, foreMaxX: 46, foreMaxZ: -636, // 4 m south of Moon Goddess (z=-640)
    },
  ];

  for (let ti = 0; ti < tiers.length; ti++) {
    const t = tiers[ti];
    const mainW = t.mainMaxX - t.mainMinX;
    const mainD = t.mainMaxZ - t.mainMinZ;
    const mainCz = (t.mainMinZ + t.mainMaxZ) * 0.5;
    // Skip buried seam behind fore-terrace + stair openings so cornice never bleeds into steps!
    const mS = (x) => x - t.mainMinX;
    const mN = (x) => t.mainMaxX - x;
    const mE = (z) => t.mainMaxZ - z;
    const mW = (z) => z - t.mainMinZ;
    addSumeruBlock(batcher, 0, mainCz, mainW, mainD, t.y0, t.y1, {
      occluder: true,
      embedBottom: ti === 0 ? 1.2 : 0.4,
      pilasterSpacing: 5.4,
      inst, v2,
      edgeGaps: {
        south: [[mS(t.foreMinX + 0.5), mS(t.foreMaxX - 0.5)]],
        north: [[mN(11.6), mN(-11.6)]],
        east:  [[mE(-683.6), mE(-696.4)]],
        west:  [[mW(-696.4), mW(-683.6)]],
      },
    });

    // Projecting front fore-terrace (月台 / 丹陛)
    const foreW = t.foreMaxX - t.foreMinX;
    const foreD = t.foreMaxZ - t.mainMaxZ;
    const foreCz = (t.mainMaxZ + t.foreMaxZ) * 0.5;
    const fS = (x) => x - t.foreMinX;
    addSumeruBlock(batcher, 0, foreCz, foreW, foreD + 1.2, t.y0, t.y1, {
      occluder: true,
      embedBottom: ti === 0 ? 1.2 : 0.4,
      pilasterSpacing: 5.0,
      inst, v2,
      edgeGaps: {
        south: [
          [fS(-43.6), fS(-34.4)],
          [fS(-15.0), fS(15.0)],
          [fS(34.4),  fS(43.6)],
        ],
        north: [[0, foreW]], // completely buried inside main terrace!
      },
    });

    // ---- Carved Marble Balustrades wrapping EVERY edge of this tier! --------
    const yBal = t.y1;
    const inset = 0.55;
    const fZ = t.foreMaxZ - inset;
    const fMinX = t.foreMinX + inset, fMaxX = t.foreMaxX - inset;
    const mMinX = t.mainMinX + inset, mMaxX = t.mainMaxX - inset;
    const mMinZ = t.mainMinZ + inset, mMaxZ = t.mainMaxZ - inset;

    // 1. Fore-terrace Front Edge (South, +Z outward)
    const xToT = (x) => x - fMinX;
    addBalustradeRun(batcher, inst, fMinX, fZ, fMaxX, fZ, yBal, [
      [xToT(-44.4), xToT(-33.6)],
      [xToT(-16.0), xToT(16.0)],
      [xToT(33.6),  xToT(44.4)],
    ], { outwardDir: { nx: 0, nz: 1 }, v2 });

    // 2. Fore-terrace East & West return flanks
    addBalustradeRun(batcher, inst, fMaxX, fZ, fMaxX, mMaxZ, yBal, [], { outwardDir: { nx: 1, nz: 0 }, v2 });
    addBalustradeRun(batcher, inst, fMinX, mMaxZ, fMinX, fZ, yBal, [], { outwardDir: { nx: -1, nz: 0 }, v2 });

    // 3. Main terrace South wings (east & west of fore-terrace)
    addBalustradeRun(batcher, inst, fMaxX, mMaxZ, mMaxX, mMaxZ, yBal, [], { outwardDir: { nx: 0, nz: 1 }, v2 });
    addBalustradeRun(batcher, inst, mMinX, mMaxZ, fMinX, mMaxZ, yBal, [], { outwardDir: { nx: 0, nz: 1 }, v2 });

    // 4. Main terrace East & West sides
    const zToT_E = (z) => mMaxZ - z;
    addBalustradeRun(batcher, inst, mMaxX, mMaxZ, mMaxX, mMinZ, yBal, [
      [zToT_E(-683), zToT_E(-697)],
    ], { outwardDir: { nx: 1, nz: 0 }, v2 });
    addBalustradeRun(batcher, inst, mMinX, mMaxZ, mMinX, mMinZ, yBal, [
      [zToT_E(-683), zToT_E(-697)],
    ], { outwardDir: { nx: -1, nz: 0 }, v2 });

    // 5. Main terrace North rear edge
    const xToT_N = (x) => x - mMinX;
    addBalustradeRun(batcher, inst, mMinX, mMinZ, mMaxX, mMinZ, yBal, [
      [xToT_N(-12.6), xToT_N(12.6)],
    ], { outwardDir: { nx: 0, nz: -1 }, v2 });
  }

  // ---- GRAND STAIRCASES & IMPERIAL DRAGON RAMP (御路) ----------------------
  addMarbleStair(batcher, inst, {
    cx: 0, cz: -636.0,
    width: 31.2,
    yTop: 256.0, yBot: groundTopY,
    run: 16.0,
    dir: 'S',
    stepCount: 38,
    hasDragonRamp: true,
    rampWidth: 9.4,
    cheekWidth: 1.15,
    v2, targetGroup,
  });

  for (const sgn of [-1, 1]) {
    addMarbleStair(batcher, inst, {
      cx: sgn * 39.0, cz: -636.0,
      width: 10.2,
      yTop: 256.0, yBot: groundTopY,
      run: 16.0,
      dir: 'S',
      stepCount: 36,
      hasDragonRamp: false,
      cheekWidth: 0.88,
    });
  }

  addMarbleStair(batcher, inst, {
    cx: 0, cz: -732.0,
    width: 24.4,
    yTop: 256.0, yBot: groundTopY,
    run: 22.0,
    dir: 'N',
    stepCount: 38,
    hasDragonRamp: true,
    rampWidth: 6.4,
    cheekWidth: 1.0,
    v2, targetGroup,
  });

  for (const sgn of [-1, 1]) {
    addMarbleStair(batcher, inst, {
      cx: sgn * 76.0, cz: -690.0,
      width: 13.6,
      yTop: 256.0, yBot: groundTopY,
      run: 24.0,
      dir: sgn > 0 ? 'E' : 'W',
      stepCount: 36,
      hasDragonRamp: false,
      cheekWidth: 0.9,
    });
  }

  // ---- MOON GODDESS CEREMONIAL CARVED WHITE-MARBLE MOON MEDALLION (#59) ----
  const [gx, gy, gz] = world.actors.moonGoddess.pos; // [0, 256, -640]
  const medGeo = new THREE.CylinderGeometry(5.0, 5.2, 0.04, 32);
  const mPos = medGeo.attributes.position, mUv = medGeo.attributes.uv;
  for (let i = 0; i < mPos.count; i++) {
    mUv.setXY(i, 0.5 + mPos.getX(i) / 10.2, 0.5 + mPos.getZ(i) / 10.2);
  }
  mUv.needsUpdate = true;
  batcher.add('marbleMedallion', medGeo, { x: gx, y: gy + 0.022, z: gz }, {
    occluder: false, castShadow: false, receiveShadow: true,
  });
  medGeo.dispose();

  // ---- PAIR OF BRONZE LUNAR CENSERS ON OUTER FORE-TERRACE WINGS (1 InstancedMesh draw!) ----
  if (v2 && v2.has('bronze_censer') && targetGroup) {
    v2.addInstanced(targetGroup, 'bronze_censer', [
      composeMatrix(-34, 256.0, -645),
      composeMatrix( 34, 256.0, -645),
    ], 'bronze', { name: 'palace_v2_hero_bronze_censer', castShadow: true, receiveShadow: true });
  } else {
    addBronzeCenser(batcher, -34, 256.0, -645);
    addBronzeCenser(batcher,  34, 256.0, -645);
  }
}
