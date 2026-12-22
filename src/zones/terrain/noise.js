// Deterministic procedural noise & single-source-of-truth terrain heightfield
// for "广寒 · 月下宫殿" — Rock-Spine Causeway over Twin Basalt Chasms (per #31 & #32).
//
// Core layout & lore invariants enforced analytically:
// 1. Stair rides a monumental sheer rock spine (|x|<=35, z∈[-300,120]); ground FALLS AWAY
//    on both sides into deep dark basalt chasms (|x| 40->155), then terraced canyon walls outside.
// 2. Exact MOON_DIR (-0.426, 0.669, -0.609) light-ray ceiling enforced for ALL terrain west of
//    the stair so 100% of stair treads are moonlit (zero terrain shadow on the stair!).
// 3. Nothing inside x∈[-300,300], z∈[-300,140] rises above stairSlopeY(z) + 4 m (open hero sightline).
// 4. Plateau front lip (z≈-300) carved into natural stepped basalt terraces & promontories (not straight).
// 5. Strict flat pads for city (y=-0.05), plaza/palace (y=239.85), and clean summit cut (z=-303) under Last One.

export function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, z * freq);
    norm += amp;
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx + 17.3;
    z = nz + 9.7;
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum / norm;
}

export function ridged2D(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2D(x * freq, z * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.max(0.15, Math.min(1.0, n * 1.6));
    sum += n * amp;
    norm += amp;
    const nx = x * 0.82 + z * 0.57;
    const nz = -x * 0.57 + z * 0.82;
    x = nx + 11.4;
    z = nz - 6.8;
    freq *= 2.08;
    amp *= 0.5;
  }
  return sum / norm;
}

export function boxSDF(x, z, minX, maxX, minZ, maxZ) {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const hx = (maxX - minX) * 0.5;
  const hz = (maxZ - minZ) * 0.5;
  const dx = Math.abs(x - cx) - hx;
  const dz = Math.abs(z - cz) - hz;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}

// Exact piecewise continuous elevation of the Great Stair (matching src/zones/stairs/profile.js:
// 4 flights of 91.5 m run / 60 m rise separated by 3 flat 18 m landings at y = 60, 120, 180).
// Eliminates terrain poking through Landing 2 (z∈[-99,-81]) and Landing 3 (z∈[-208.5,-190.5])!
export function stairSlopeY(z) {
  if (z >= 120) return 0;
  if (z <= -300) return 240;
  if (z >= 28.5)   return ((120.0 - z) / 91.5) * 60.0;          // Flight 0: 0 -> 60
  if (z >= 10.5)   return 60.0;                                 // Landing 1: flat y = 60
  if (z >= -81.0)  return 60.0 + ((10.5 - z) / 91.5) * 60.0;    // Flight 1: 60 -> 120
  if (z >= -99.0)  return 120.0;                                // Landing 2: flat y = 120
  if (z >= -190.5) return 120.0 + ((-99.0 - z) / 91.5) * 60.0;  // Flight 2: 120 -> 180
  if (z >= -208.5) return 180.0;                                // Landing 3: flat y = 180
  return 180.0 + ((-208.5 - z) / 91.5) * 60.0;                  // Flight 3: 180 -> 240
}

// Exact MOON_DIR light-line ceiling for ANY rock west of the stair (x < -31.5).
// MOON_DIR = dirFrom(42°, 35° W of N) ≈ (-0.4263, 0.6691, -0.6088).
// Returns maximum safe terrain height at (x, z) that guarantees ZERO shadow on any stair tread.
export function westMoonlightCeiling(x, z, margin = 7.0) {
  if (x >= -31.5) return 1e9;
  const t = (-31.5 - x) / 0.4263;
  const zSource = z + 0.6088 * t;
  if (zSource < -302 || zSource > 122) return 1e9;
  return stairSlopeY(zSource) + 0.6691 * t - margin;
}

export function getTerrainHeight(x, z) {
  const ax = Math.abs(x);

  // 1) Carved, terraced natural plateau lip (z ≈ -300) breaking the ruler-straight wall!
  //    In front of the plaza (|x| <= 135), the cliff face steps down from z=-298 in jagged
  //    carved basalt amphitheater coves & promontories; outside |x| > 135, deep canyon
  //    re-entrants & sweeping terraced basalt headlands break the horizontal rim organically.
  const coveWave =
    Math.sin(x * 0.011 + 0.8) * 44.0 +
    Math.cos(x * 0.023 - 0.5) * 24.0 +
    (fbm2D(x * 0.0055, z * 0.0055, 4) - 0.5) * 72.0;

  const outsidePlazaX = smoothstep(132, 230, ax);
  // Keep cliff rim right behind z=-298 across plaza front; carve organic coves outside plaza
  const cliffRimZ = -298 + outsidePlazaX * (-28 + coveWave * 0.9) + (1 - outsidePlazaX) * Math.max(-6, coveWave * 0.14);

  const southOfRim = z - cliffRimZ;
  let baseH;
  if (southOfRim <= 0) {
    baseH = 240;
  } else {
    // Sheer fractured plateau precipice dropping steeply into the twin chasms!
    // Steep near the top lip (~85-130m horizontal drop), flaring into terraced canyon shelves further out
    const spur = ridged2D(x * 0.010 + 1.7, z * 0.007 - 0.9, 4);
    const chasmZone = smoothstep(32, 55, ax) * (1.0 - smoothstep(145, 250, ax));
    // Inside the twin chasms (|x| 40..155), plateau drops SUPER steeply into a deep dark abyss!
    const dropSpan = lerp(210, 92, chasmZone) + spur * lerp(75, 22, chasmZone);
    const t = Math.min(1, southOfRim / dropSpan);
    // Crisp basalt precipice with 2 irregular fractured rock benches (no uniform sin banding!)
    const precipice = Math.pow(1 - t, 1.85);
    baseH = 240 * precipice;
    const bench1 = smoothstep(0.18, 0.30, t) * (1 - smoothstep(0.32, 0.48, t)) * 18 * spur;
    const bench2 = smoothstep(0.50, 0.62, t) * (1 - smoothstep(0.64, 0.78, t)) * 14 * (1 - spur * 0.5);
    baseH += (bench1 + bench2) * (1 - chasmZone * 0.55);
    baseH = Math.min(baseH, 240);
  }

  // 2) MONUMENTAL STAIR ROCK SPINE + TWIN DARK CHASMS (z ∈ [-298, 124])
  //    - |x| <= 34.5: solid basalt spine carrying the stair (y = stairSlopeY(z) - 3.0)
  //    - |x| 34.5 -> 44: sheer precipice walls plunging down off BOTH sides of the stair!
  //    - |x| 44 -> 150: deep dark basalt chasms plunging to y ≈ -16..-2 m (rising back to y=0 at z>=120)
  //    - |x| 155 -> 300: outer terraced basalt canyon walls rising gently yet strictly <= stairSlopeY(z) + 2!
  if (z > -304 && z < 148) {
    const sy = stairSlopeY(z);
    const zInRun = smoothstep(142, 108, z) * smoothstep(-304, -276, z);

    // Rock spine directly beneath & framing the stair viaduct (5.0 m below exact piecewise surface!)
    const spineMask = (1.0 - smoothstep(33.5, 43.0, ax)) * smoothstep(130, 114, z) * smoothstep(-304, -296, z);
    const spineH = Math.max(-0.15, sy - 5.0);

    // Twin chasms on BOTH sides of the stair spine (|x| ∈ [42, 165], z ∈ [-245, 115])
    const chasmX = smoothstep(38.0, 56.0, ax) * (1.0 - smoothstep(138.0, 215.0, ax));
    const chasmZ = smoothstep(126, 75, z) * smoothstep(-288, -210, z);
    const chasmMask = chasmX * chasmZ;
    if (chasmMask > 0.001) {
      // Plunge down into a dark fractured volcanic abyss below valley floor (-18..+4 m)
      const abyssFloor = -16.0 + fbm2D(x * 0.025, z * 0.025, 3) * 18.0;
      baseH = lerp(baseH, abyssFloor, chasmMask * 0.95);
    }

    // Outer canyon flanks beyond the chasms (|x| ∈ [175, 340], z ∈ [-275, 120]):
    // Sculpted basalt terraces rising dramatically yet ALWAYS staying below stair height & light line!
    const outerWallX = smoothstep(168, 265, ax) * (1.0 - smoothstep(360, 480, ax));
    if (outerWallX > 0.001 && zInRun > 0.001) {
      const crag = ridged2D(x * 0.009 + 2.4, z * 0.009 - 1.1, 4);
      const wallTarget = Math.min(sy * 0.82 + 12, 215) * (0.55 + 0.45 * crag);
      baseH = Math.max(baseH, wallTarget * outerWallX * zInRun);
    }

    // Fuse solid rock spine cleanly beneath the stair
    if (spineMask > 0.001) {
      baseH = lerp(baseH, spineH, spineMask);
    }
  }

  // 3) Tall dramatic mountain peaks ONLY outside |x| > 360 OR north of z < -1030!
  //    North of the palace (z < -1020), terrain rises in sculpted basalt terraces up to a
  //    Sacred North Peak (centered at x≈185, z≈-1235, y≈395m) crowned by a lone shrine/stele,
  //    plus a stepped western framing ridge (x≈-340, z≈-1250), keeping the moon corridor clear!
  const farFlankMask = smoothstep(355, 570, ax) * smoothstep(110, -240, z);
  const farNorthMask = smoothstep(-1035, -1260, z) * smoothstep(175, 420, ax);
  const peakMask = Math.max(farFlankMask, farNorthMask);

  if (peakMask > 0.001) {
    const rPeak = ridged2D(x * 0.0021 + 2.7, z * 0.0021 - 1.9, 5);
    const cragMid = ridged2D(x * 0.0068 - 4.1, z * 0.0068 + 3.2, 4);
    const mDetail = fbm2D(x * 0.015, z * 0.015, 3) - 0.5;
    baseH += (Math.pow(rPeak, 1.32) * 235 + cragMid * 46 + mDetail * 24) * peakMask;
  }

  // Terraced Sacred North Peak rising behind-east of 广寒宫 (z < -1020, summit x=185, z=-1235)
  if (z < -1010) {
    const dPeak = Math.hypot((x - 185) * 0.85, (z + 1235) * 1.0);
    const northRise = smoothstep(-1015, -1095, z);
    const peakEnvelope = Math.exp(-(dPeak * dPeak) / (2.0 * 175.0 * 175.0)) * northRise;
    if (peakEnvelope > 0.001) {
      // 3 distinct carved mountain terrace steps ascending toward the sacred summit
      const rawStep = peakEnvelope * 158.0;
      const terraced = rawStep + Math.sin(rawStep * 0.125) * 4.5;
      const crag = (ridged2D(x * 0.012 + 5.1, z * 0.012 - 2.3, 3) - 0.4) * 22.0 * (1.0 - smoothstep(26, 0, dPeak));
      baseH = Math.max(baseH, 240.0 + terraced + crag);
      // Small flat summit sanctuary pad (radius ~16 m) for the lone shrine & stele at (185, -1235)
      const padMask = 1.0 - smoothstep(11, 24, dPeak);
      if (padMask > 0) {
        baseH = lerp(baseH, 396.0, padMask);
      }
    }

    // Secondary misty chasm valley far behind the moon corridor (x ∈ [-210, 40], z < -1080)
    // so the sacred peak rises dramatically beside a cloud-filled gorge behind the pagoda!
    const moonValleyX = smoothstep(-270, -140, x) * (1.0 - smoothstep(-10, 80, x));
    const moonValleyZ = smoothstep(-1050, -1280, z);
    baseH -= moonValleyX * moonValleyZ * 125.0;
  }

  // 4) Valley perimeter foothills cradling 晦城 outside city box
  const cityDist = boxSDF(x, z, -445, 445, 130, 790);
  const gateDist = boxSDF(x, z, -90, 90, 112, 170);
  const valleyPadDist = Math.min(cityDist, gateDist);

  if (z > 40 && valleyPadDist > 0) {
    const hillMask = smoothstep(35, 340, valleyPadDist) * smoothstep(40, 240, z);
    const hill = Math.pow(ridged2D(x * 0.002 - 4.2, z * 0.002 + 2.8, 4), 1.35) * 145;
    const foothillDetail = (fbm2D(x * 0.007, z * 0.007, 3) - 0.45) * 26;
    baseH = Math.max(baseH, (hill + foothillDetail) * hillMask);
  }

  // Subtle fractured surface relief (zero smooth clay blobs)
  const microRock = (ridged2D(x * 0.026, z * 0.026, 2) - 0.45) * 4.5;
  let h = baseH + microRock;

  // 5) HARD COORDINATOR INVARIANTS (#31):

  // (a) Nothing inside x ∈ [-300, 300], z ∈ [-300, 140] may rise above stairSlopeY(z) + 4 m!
  //     (And outside the stair spine |x| > 38, stays strictly below stairSlopeY(z)!)
  if (ax <= 330 && z >= -300 && z <= 140) {
    const boxBlend = 1.0 - smoothstep(300, 330, ax);
    const maxAllowed = stairSlopeY(z) + (ax < 38 ? 0.0 : 3.5);
    h = lerp(h, Math.min(h, maxAllowed), boxBlend);
  }

  // (b) EXACT WEST-FLANK MOONLIGHT CEILING: guarantees 100.0% of the stair is moonlit!
  //     V5.1: Carves organic craggy ravines strictly DOWNWARD below moonCeil so clamped west peaks
  //     never form a flat geometric planar ramp while strictly preserving h <= moonCeil everywhere!
  const moonCeil = westMoonlightCeiling(x, z, 7.5);
  if (h > moonCeil - 32.0) {
    const clampT = smoothstep(moonCeil - 32.0, moonCeil + 18.0, h);
    const ceilCrag = (1.0 - ridged2D(x * 0.0068 + 1.9, z * 0.0068 - 2.3, 4)) * 38.0 * clampT;
    h = Math.min(h, moonCeil) - ceilCrag;
  }

  // (c) Flat city valley floor & stair forecourt at y = -0.05
  const flatValleyMask = 1.0 - smoothstep(0, 42, valleyPadDist);
  if (flatValleyMask > 0) {
    h = lerp(h, -0.05, flatValleyMask);
  }

  // (d) Flat plateau pad under plaza & palace at y = 239.85
  const exactPlaza = boxSDF(x, z, -134, 134, -633, -303);
  const exactPalace = boxSDF(x, z, -268, 268, -1010, -629);
  const exactPad = Math.min(exactPlaza, exactPalace);
  const flatPlateauMask = 1.0 - smoothstep(0, 24, exactPad);
  if (flatPlateauMask > 0) {
    h = lerp(h, 239.85, flatPlateauMask);
  }

  // Keep plateau apron outside plaza/palace smoothly near y=240 inside |x|<345
  const plateauKeepClear = Math.min(
    boxSDF(x, z, -142, 142, -636, -296),
    boxSDF(x, z, -276, 276, -1018, -626)
  );
  if (plateauKeepClear > 0 && ax < 350 && z < -300 && z > -1030) {
    const apronMask = (1.0 - smoothstep(260, 350, ax)) * smoothstep(-300, -340, z) * smoothstep(-1030, -980, z);
    h = lerp(h, Math.min(h, 243.0), apronMask);
  }

  // (e) Carved stair cut channel: x ∈ [-35.0, 35.0], z ∈ [-303, 124]
  //     Pushed 3 m north (cutZ to -307/-302.5 per @stairs #32!) so steps 398-400 under
  //     The Last One at z ∈ [-297, -300] have ZERO terrain poking through!
  if (z >= -307 && z <= 128 && ax < 42) {
    const cutX = 1.0 - smoothstep(34.5, 39.0, ax);
    const cutZ = smoothstep(-307.0, -302.0, z) * smoothstep(128.0, 118.0, z);
    const cutMask = cutX * cutZ;
    if (cutMask > 0) {
      const underStair = Math.max(-0.15, stairSlopeY(z) - 5.5);
      h = lerp(h, underStair, cutMask);
    }
  }

  return h;
}
