// ============================================================================
//  src/characters/petrified.js — Petrified Climbers (owner: @stairs)
//  ~445 instanced statues (~535 stone bodies including 2- & 3-figure chains!)
//  across all 14 anguished §5 poses + 3-figure human chains + 3 crumbled
//  broken-limb/headless variants: weathered granite/limestone with ±15% tone
//  variation, world-space lichen & rain streaks, contact-AO grounding decals,
//  exact wear-dip + nosing grounding (zero floating!), subtle random sink &
//  slope lean, and EXACTLY ONE "last one" reaching onto the top plaza edge.
// ============================================================================
import { buildStairProfile, mulberry32 } from '../zones/stairs/profile.js';
import { enhanceStairsMaterial } from '../zones/stairs/v2MatEnhance.js';
import { createPetrifiedMaterials } from './petrified/materials.js';
import { buildAllPetrifiedPoses, createDroppedLanternGeometry } from './petrified/poses.js';
import { loadOptionalPetrifiedGLBs } from './petrified/glbLoader.js';

const EXTRA_DYNAMIC_SLOTS = 32;

export async function build(ctx) {
  const { THREE, world, registry } = ctx;
  const group = new THREE.Group();
  group.name = 'petrified';

  const stairsApi = registry.stairs && registry.stairs.profile
    ? registry.stairs
    : (() => {
        const p = buildStairProfile(world);
        return { heightAt: p.heightAt, smoothHeightAt: p.smoothHeightAt, surfaceAt: p.surfaceAt, profile: p };
      })();
  const profile = stairsApi.profile;

  const mats = createPetrifiedMaterials();
  const poses = buildAllPetrifiedPoses();

  // Priority 1: Optional Tripo GLB swap (`public/models/petrified_*.glb`)
  const tripoSwapped = new Set();
  try {
    const glbEntries = await loadOptionalPetrifiedGLBs();
    if (glbEntries.length > 0) {
      if (glbEntries.length >= 8) {
        for (let i = 0; i < poses.length; i++) {
          if (poses[i].isLastOne && !glbEntries.some((g) => g.poseNumber === 14)) continue;
          poses[i].geometry.dispose();
          poses[i].geometry = glbEntries[i % glbEntries.length].geometry.clone();
          tripoSwapped.add(i);
        }
      } else {
        for (let k = 0; k < glbEntries.length; k++) {
          const item = glbEntries[k];
          const targetIdx =
            item.poseNumber && item.poseNumber >= 1 && item.poseNumber <= poses.length
              ? item.poseNumber - 1
              : k;
          poses[targetIdx].geometry.dispose();
          poses[targetIdx].geometry = item.geometry.clone();
          poses[targetIdx].slopeAlign = Math.min(poses[targetIdx].slopeAlign, 0.35);
          poses[targetIdx].weight = Math.max(poses[targetIdx].weight, 1.8);
          tripoSwapped.add(targetIdx);
        }
      }
    }
  } catch {
    // Silent fallback to continuous weathered R5 SDF poses
  }

  // Priority 2: Pompeii-Cast Sculpted Hero GLBs (`public/assets/stairs/petrified_hero_0..4.glb`)
  // - `petrified_hero_0` (14k tris): The Last One reaching across step 400 onto Moon Plaza edge!
  // - `petrified_hero_1..4` (10.5–13.5k tris): Pooled across ALL prime foreground & landing
  //   showcase zones (shadow-line surge, lower Flight 0, Landings 1 & 2 beside lions / stairsMid,
  //   and upper summit approach) in just 4 InstancedMeshes, while distant mid-flight crowd slots
  //   stay on lean 1.8k-tri R5 organic SDF sculpts to keep scene tris well below 12M!
  const pompeiiHeroes = {};
  if (ctx.assets?.preload) {
    const heroIds = [
      'stairs/petrified_hero_0',
      'stairs/petrified_hero_1',
      'stairs/petrified_hero_2',
      'stairs/petrified_hero_3',
      'stairs/petrified_hero_4',
    ];
    const loaded = await ctx.assets.preload(heroIds);
    for (let h = 0; h <= 4; h++) {
      const asset = loaded[heroIds[h]];
      if (!asset?.meshes?.length) continue;
      const sub = asset.meshes[0];
      const heroMat = sub.material.clone();
      heroMat.vertexColors = false;
      enhanceStairsMaterial(heroMat, {
        colorRGB: [1.06, 1.11, 1.20],
        aoMapIntensity: 0.84,
        normalScale: 1.30,
        envMapIntensity: 1.14,
        bounceColor: [0.14, 0.19, 0.28],
        rimColor: [0.32, 0.40, 0.56],
        petrificationVein: true,
        cacheTag: 'petrified_pompeii_v45',
      });
      pompeiiHeroes[h] = { geometry: sub.geometry, material: heroMat };
    }

    // Hero 0 directly replaces The Last One (unless overridden by Tripo pose 14)
    const lastIdx = poses.findIndex((p) => p.isLastOne);
    if (lastIdx >= 0 && pompeiiHeroes[0] && !tripoSwapped.has(lastIdx)) {
      poses[lastIdx].geometry.dispose();
      poses[lastIdx].geometry = pompeiiHeroes[0].geometry;
      poses[lastIdx].v2Material = pompeiiHeroes[0].material;
    }
  }

  // ---- Weighted pose pool (excludes pose #14 'the_last_one') ----
  const spawnableIdx = [];
  const cumWeights = [];
  let totalWeight = 0;
  for (let i = 0; i < poses.length; i++) {
    if (poses[i].isLastOne || poses[i].weight <= 0) continue;
    totalWeight += poses[i].weight;
    spawnableIdx.push(i);
    cumWeights.push(totalWeight);
  }

  // ---- V4 Elevation-Driven Pose Families (~55% collapsed/kneeling, ~25% crawling/dragging,
  //      ~15% upright reaching, ~5% exceptional hero pairs) ----
  const idxByName = (name) => poses.findIndex((p) => p.name === name);
  const familyCollapsed = [
    idxByName('kneeling_arms_up'),
    idxByName('curled_under_cloak'),
    idxByName('praying_prostrate'),
    idxByName('fallen_back_shielding'),
    idxByName('screaming_hands_face'),
    idxByName('crumbled_kneeling_armless'),
    idxByName('crumbled_headless_kneeling'),
  ].filter((i) => i >= 0);
  const familyCrawling = [
    idxByName('crawling_all_fours'),
    idxByName('dragging_another'),
    idxByName('crumbled_crawling_broken'),
    idxByName('human_chain_pulling'),
  ].filter((i) => i >= 0);
  const familyUpright = [
    idxByName('clawing_upward'),
    idxByName('half_standing_hand_knee'),
    idxByName('reaching_back_down'),
    idxByName('sprinting_cloak_streaming'),
  ].filter((i) => i >= 0);
  const familyHeroPairs = [
    idxByName('mother_lifting_child'),
    idxByName('pushing_other_up'),
  ].filter((i) => i >= 0);

  const rng = mulberry32(20260715);
  const pickFrom = (arr) => arr[Math.floor(rng() * arr.length)] ?? 0;
  const pickPoseIndex = (altFrac, preferFlat = false) => {
    const r = rng();
    // High altitude (Flights 2–3): overwhelmingly exhausted crawlers & collapsed bodies!
    if (altFrac > 0.55) {
      if (r < 0.52) return pickFrom(familyCollapsed);
      if (r < 0.90) return pickFrom(familyCrawling);
      return pickFrom(familyUpright);
    }
    // Flights 0–1 & landings: exact V4 ratios ~55% collapsed/kneeling, ~25% crawling, ~15% upright, ~5% hero pairs
    const crawlShare = preferFlat ? 0.30 : 0.25;
    const collapseShare = preferFlat ? 0.52 : 0.55;
    if (r < collapseShare) return pickFrom(familyCollapsed);
    if (r < collapseShare + crawlShare) return pickFrom(familyCrawling);
    if (r < 0.95) return pickFrom(familyUpright);
    return pickFrom(familyHeroPairs);
  };

  // Exact matching wear-lane dip of steps.js so statues in the worn center never hover!
  const stepWearDip = (x) => {
    const nx = x / profile.halfWidth;
    return 0.068 * Math.exp(-nx * nx * 4.2);
  };

  /**
   * Compute rock-solid grounded Y for a statue at (x, z) on a flight or landing/base:
   * - Upright/kneeling poses sit on flat tread minus exact wear-dip minus 2.5–4.5 cm sink.
   * - Prone/crawling/chain poses spanning 2–3 risers sit on the diagonal nosing line
   *   `smoothHeightAt(z)` minus wear-dip minus sink so torso & limbs NEVER float!
   */
  const groundedY = (pose, x, z, isOnFlight) => {
    // V5 Rock-Solid Grounding: seat feet/knees/elbows solidly into granite treads (-0.068..-0.088 m)
    // and seat prone/crawling figures directly INTO the nosing slope (-0.075 m below smoothHeightAt)!
    const sink = isOnFlight ? (0.068 + rng() * 0.020) : (0.040 + rng() * 0.022);
    if (!isOnFlight) {
      return stairsApi.heightAt(x, z) - sink;
    }
    const dip = stepWearDip(x);
    if (pose.slopeAlign > 0.5) {
      // Prone/sloped body grips solidly INTO the granite step nosing line (zero hovering over treads!)
      const smY = stairsApi.smoothHeightAt ? stairsApi.smoothHeightAt(z) : stairsApi.heightAt(x, z) - 0.28;
      return smY - 0.075 - dip - sink * 0.65;
    }
    return stairsApi.heightAt(x, z) - dip - sink;
  };

  // ---- Spatial hashing grid ----
  const occupied = new Map();
  const cellKey = (cx, cz) => `${cx},${cz}`;
  const isClear = (x, z, minDist) => {
    const cx = Math.floor(x / 2.4);
    const cz = Math.floor(z / 2.4);
    const d2 = minDist * minDist;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = occupied.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const ddx = x - p.x;
          const ddz = z - p.z;
          if (ddx * ddx + ddz * ddz < d2) return false;
        }
      }
    }
    return true;
  };
  const markOccupied = (x, z) => {
    const cx = Math.floor(x / 2.4);
    const cz = Math.floor(z / 2.4);
    const k = cellKey(cx, cz);
    if (!occupied.has(k)) occupied.set(k, []);
    occupied.get(k).push({ x, z });
  };

  const placementsByPose = Array.from({ length: poses.length }, () => []);
  const contactDecals = [];
  const droppedLanterns = [];
  const crumbledShards = [];

  const registerPlacement = (poseIdx, x, y, z, yaw, pitch, roll, scale, toneBoost = 0, isOnFlight = false) => {
    const pose = poses[poseIdx];
    placementsByPose[poseIdx].push({ x, y, z, yaw, pitch, roll, scale, toneBoost, isOnFlight });
    markOccupied(x, z);

    // Contact-AO darkening blob right on the stone beneath EVERY statue (tightened so no dark black bars stick out on treads!)
    const aoScaleX = (pose.isChain ? 1.35 : (poseIdx >= 5 && poseIdx <= 7) ? 1.18 : 0.96) * scale;
    const aoScaleZ = (pose.isChain ? 2.15 : pose.slopeAlign > 0.5 ? 1.40 : 0.94) * scale;
    const aoPitch = isOnFlight && pose.slopeAlign > 0.5 ? profile.flightSlope : 0;
    contactDecals.push({
      x,
      y: y + 0.032,
      z,
      yaw,
      pitch: aoPitch,
      sx: aoScaleX,
      sz: aoScaleZ,
    });

    // Extinguished dropped pole-lanterns near fallen climbers (subtler scale & weathered tone — zero black spots!)
    if (droppedLanterns.length < 48 && rng() < 0.12) {
      const lx = x + (rng() < 0.5 ? -1 : 1) * (0.75 + rng() * 0.65);
      const lz = z + (rng() - 0.5) * 0.45;
      if (Math.abs(lx) < profile.innerHalfWidth - 1.5) {
        const ly = stairsApi.heightAt(lx, lz) - (isOnFlight ? stepWearDip(lx) : 0);
        droppedLanterns.push({
          x: lx,
          y: ly + 0.01,
          z: lz,
          ry: rng() * Math.PI * 2,
          scale: 0.72 + rng() * 0.22,
        });
      }
    }

    // Broken-off stone heads, severed hands & limb rubble clustered around crumbled statues (#67.1)
    if (pose.isCrumbled) {
      const nShards = pose.isHeadless ? 4 : 3;
      for (let k = 0; k < nShards; k++) {
        const sx = x + (rng() - 0.5) * 1.15;
        const sz = z + (rng() - 0.5) * 0.95;
        const sy = stairsApi.heightAt(sx, sz) - (isOnFlight ? stepWearDip(sx) : 0);
        crumbledShards.push({
          x: sx,
          y: sy + 0.05,
          z: sz,
          rx: rng() * 3,
          ry: rng() * 3,
          rz: rng() * 3,
          // First chunk on headless statue is larger (~0.24m severed stone head block!)
          scale: (k === 0 && pose.isHeadless) ? 1.55 : (0.65 + rng() * 0.85),
        });
      }
    }
  };

  // 3 distinct human body-scale tiers (slight/average/tall) breaking mechanical crowd uniformity
  const heroScale = () => {
    const t = rng();
    if (t < 0.28) return 0.98 + rng() * 0.10;
    if (t < 0.78) return 1.12 + rng() * 0.12;
    return 1.24 + rng() * 0.12;
  };

  // ---- 0. V5 Central 牌坊 Archway Hero Silhouettes (visible framed right through central bay in stairsBase.png!) ----
  const F0 = profile.flights[0];
  let motherAndChildPosition = new THREE.Vector3(3.1, 4.8, 112.5);
  const gateArchwayHeroes = [
    // Kneeling arms raised to the moon right inside central bay vista (step 5, x=-2.8)
    { poseName: 'kneeling_arms_up',     stepIdx: 5,  x: -2.8, yaw:  0.14, scale: 1.40, forceHero: 2 },
    // Mother lifting child desperate upward right of center (step 8, x=+3.1)
    { poseName: 'mother_lifting_child', stepIdx: 8,  x:  3.1, yaw: -0.18, scale: 1.38, forceHero: 3 },
    // Clawing upward silhouette just past the lethal shadow line (step 2, x=+0.4)
    { poseName: 'clawing_upward',       stepIdx: 2,  x:  0.4, yaw:  0.08, scale: 1.36, forceHero: 1 },
    // Crawling survivor reaching past step 12 in central doorway axis (step 12, x=-0.6)
    { poseName: 'crawling_all_fours',   stepIdx: 12, x: -0.6, yaw: -0.10, scale: 1.36, forceHero: 4 },
  ];
  for (const gh of gateArchwayHeroes) {
    const pIdx = idxByName(gh.poseName);
    if (pIdx < 0) continue;
    const step = profile.steps[F0.firstStepIndex + gh.stepIdx];
    const pose = poses[pIdx];
    const gz = step.zMid - 0.14;
    const gy = groundedY(pose, gh.x, gz, true);
    if (gh.poseName === 'mother_lifting_child') {
      motherAndChildPosition = new THREE.Vector3(gh.x, gy, gz);
    }
    const gPitch = pose.slopeAlign > 0.5 ? pose.slopeAlign * F0.slope : 0.04;
    registerPlacement(pIdx, gh.x, gy, gz, gh.yaw, gPitch, 0, gh.scale, 0.08, true);
    const arr = placementsByPose[pIdx];
    if (arr.length > 0) arr[arr.length - 1].forcePompeiiHeroId = gh.forceHero;
  }

  // ---- 1. Shadow-Line Surge (just outside the gate shadow & flanking 禁月碑 steles, z in [120.4, 125.5]) ----
  for (let attempt = 0; attempt < 110 && placementsByPose.reduce((a, b) => a + b.length, 0) < 26; attempt++) {
    const x = (rng() - 0.5) * 44;
    const z = 120.5 + rng() * 5.0;
    // Keep clear of twin 「禁月碑」 warning steles at x = ±12.6, z = 124.8!
    if (Math.abs(Math.abs(x) - 12.6) < 2.2 && z > 122.6) continue;
    const poseIdx = pickPoseIndex(0.0, false);
    const pose = poses[poseIdx];
    const minDist = pose.isChain ? 3.2 : (poseIdx >= 5 && poseIdx <= 7) ? 2.5 : 1.65;
    if (!isClear(x, z, minDist)) continue;
    const y = groundedY(pose, x, z, false);
    registerPlacement(poseIdx, x, y, z, (rng() - 0.5) * 0.62, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.06, heroScale(), 0.0, false);
  }

  // ---- 2. Deliberate Tragic Pile-Up Clusters & Human Chains on Flights 0 & 1 ----
  const chainPoseIdx = poses.findIndex((p) => p.isChain);
  const clusterHotspots = [
    { x: -6, z: 98,  rX: 7, rZ: 6, count: 14, flight: 0 },
    { x:  8, z: 82,  rX: 8, rZ: 7, count: 16, flight: 0 },
    { x: -2, z: 54,  rX: 9, rZ: 7, count: 16, flight: 0 },
    { x: -8, z: 33,  rX: 7, rZ: 5, count: 12, flight: 0 },
    { x:  7, z: 32,  rX: 7, rZ: 5, count: 12, flight: 0 },
    { x:  4, z: -26, rX: 9, rZ: 8, count: 14, flight: 1 },
    { x: -9, z: -42, rX: 8, rZ: 7, count: 12, flight: 1 },
    { x:  2, z: -6,  rX: 9, rZ: 7, count: 14, flight: 1 },
  ];

  for (const c of clusterHotspots) {
    const F = profile.flights[c.flight];
    if (chainPoseIdx >= 0 && isClear(c.x, c.z, 2.8)) {
      const chainPose = poses[chainPoseIdx];
      const yC = groundedY(chainPose, c.x, c.z, true);
      registerPlacement(
        chainPoseIdx,
        c.x,
        yC,
        c.z,
        (rng() - 0.5) * 0.35,
        chainPose.slopeAlign * F.slope,
        (rng() - 0.5) * 0.05,
        heroScale(),
        0.02,
        true
      );
    }
    let placed = 0;
    for (let attempt = 0; attempt < c.count * 8 && placed < c.count; attempt++) {
      const x = Math.max(-27.5, Math.min(27.5, c.x + (rng() + rng() - 1) * c.rX));
      const rawZ = Math.max(F.zTop + 1.0, Math.min(F.zBottom - 1.0, c.z + (rng() + rng() - 1) * c.rZ));
      const surf = stairsApi.surfaceAt(rawZ);
      const altFrac = (surf.y || 0) / profile.topY;
      const poseIdx = pickPoseIndex(altFrac, true);
      const pose = poses[poseIdx];
      // Tuck upright/kneeling flight figures safely toward back of 1.05m tread so toes/robes never overhang noses!
      const z = surf.step ? (pose.slopeAlign > 0.5 ? surf.step.zMid : surf.step.zMid - 0.14) : rawZ;
      const minDist = pose.isChain ? 3.2 : (poseIdx >= 5 && poseIdx <= 7) ? 2.3 : 1.40;
      if (!isClear(x, z, minDist)) continue;

      const y = groundedY(pose, x, z, true);
      // Slight lean into the uphill slope (+0.05..0.11 rad for upright poses!) (#67.4)
      const slopeLean = pose.slopeAlign > 0.5
        ? pose.slopeAlign * F.slope + (rng() - 0.5) * 0.04
        : 0.05 + rng() * 0.07;
      registerPlacement(
        poseIdx,
        x,
        y,
        z,
        (rng() - 0.5) * 0.55,
        slopeLean,
        (rng() - 0.5) * 0.08,
        heroScale(),
        altFrac * 0.05,
        true
      );
      placed++;
    }
  }

  // ---- 3. Nonuniform Elevation-Driven Progression (dense Flights 0-1 -> thinned crawlers Flight 2 ->
  //         sparse solitary survivors Flight 3 -> clean 22-step summit stage framing The Last One!) ----
  const flightQuotas = [106, 52, 22, 7];
  for (let f = 0; f < profile.flights.length; f++) {
    const F = profile.flights[f];
    const quota = flightQuotas[f];
    let placed = 0;
    // Leave steps 378..400 completely clear so The Last One commands the Moon Plaza threshold alone!
    const maxStepLocal = f === 3 ? F.stepCount - 22 : F.stepCount - 1;

    for (let attempt = 0; attempt < quota * 12 && placed < quota; attempt++) {
      const biasPow = f === 0 ? 1.15 : f === 2 ? 1.55 : f === 3 ? 2.1 : 1.28;
      const u = Math.pow(rng(), biasPow);
      const localStep = Math.min(maxStepLocal, Math.floor(u * (maxStepLocal + 1)));
      const step = profile.steps[F.firstStepIndex + localStep];
      const altFrac = step.yTop / profile.topY;

      const rNorm = rng() + rng() - 1.0;
      const x = rNorm * (profile.innerHalfWidth - 2.6);
      const poseIdx = pickPoseIndex(altFrac, f <= 1);
      const pose = poses[poseIdx];
      const z = (pose.slopeAlign > 0.5 ? step.zMid - 0.04 : step.zMid - 0.14) + (rng() - 0.5) * 0.06;
      const minDist = pose.isChain ? 3.4 : (poseIdx >= 5 && poseIdx <= 7) ? 2.6 : 1.75 + altFrac * 2.2;
      if (!isClear(x, z, minDist)) continue;

      const y = groundedY(pose, x, z, true);
      const slopeLean = pose.slopeAlign > 0.5
        ? pose.slopeAlign * F.slope + (rng() - 0.5) * 0.04
        : 0.05 + rng() * 0.07;
      registerPlacement(
        poseIdx,
        x,
        y,
        z,
        (rng() - 0.5) * 0.56,
        slopeLean,
        (rng() - 0.5) * 0.08,
        heroScale(),
        altFrac * 0.06,
        true
      );
      placed++;
    }
  }

  // ---- 4. Nonuniform Three Landings (dense L1 -> dramatic focal clusters L2 -> sparse 5 survivors L3) ----
  const landingQuotas = [44, 18, 5];
  const landingVignettes = [1, 6, 12, 11, 2, 8, 9, 17]; // collapsed/kneeling/crawling/mother-child/headless
  for (let l = 0; l < profile.landings.length; l++) {
    const L = profile.landings[l];
    const quota = landingQuotas[l];
    let placed = 0;
    const altFrac = L.y / profile.topY;

    const seeds = l === 0
      ? [
          { cx: -7.5, cz: L.zFront - 4.0 },
          { cx:  6.5, cz: L.zCenter - 1.2 },
        ]
      : l === 1
        ? [
            { cx: -8.5, cz: L.zFront - 3.6 },
            { cx:  9.2, cz: L.zBack + 4.4 },
          ]
        : [{ cx: -3.5, cz: L.zCenter + 1.0 }];

    for (let attempt = 0; attempt < quota * 10 && placed < quota; attempt++) {
      let x, z;
      if (rng() < 0.72) {
        const sd = seeds[Math.floor(rng() * seeds.length)];
        x = Math.max(-18.6, Math.min(18.6, sd.cx + (rng() + rng() - 1) * 6.8));
        z = Math.max(L.zBack + 1.8, Math.min(L.zFront - 1.4, sd.cz + (rng() + rng() - 1) * 4.2));
      } else {
        x = (rng() - 0.5) * 36.8;
        z = L.zBack + 1.8 + rng() * (L.depth - 3.6);
      }

      const poseIdx = rng() < 0.62
        ? landingVignettes[Math.floor(rng() * landingVignettes.length)]
        : pickPoseIndex(altFrac, false);
      const pose = poses[poseIdx];
      if (!pose || pose.isChain) continue;
      const minDist = (poseIdx >= 5 && poseIdx <= 7) ? 2.4 : 1.60 + l * 0.45;
      if (!isClear(x, z, minDist)) continue;

      const y = groundedY(pose, x, z, false);
      registerPlacement(
        poseIdx,
        x,
        y,
        z,
        (rng() - 0.5) * 0.85,
        (rng() - 0.5) * 0.05,
        (rng() - 0.5) * 0.06,
        heroScale(),
        altFrac * 0.06,
        false
      );
      placed++;
    }
  }

  // ---- 5. THE LAST ONE (Pose #14) — Solitary Summit Climax clutching the Moon Plaza Marble Lip! ----
  // Left hand hooks cleanly OVER the plaza lip (z < -300.1), right palm & forearm press directly
  // onto the marble rim, knees & draped robe compress against steps 398-399 with dark contact AO!
  const lastOnePoseIdx = poses.findIndex((p) => p.isLastOne);
  const lastOneIsPompeii = Boolean(poses[lastOnePoseIdx]?.v2Material);
  const lastOnePos = lastOneIsPompeii
    ? new THREE.Vector3(-2.1, profile.topY - 0.48, profile.topZ + 0.46)
    : new THREE.Vector3(-2.1, profile.topY - 0.64, profile.topZ + 0.94);
  registerPlacement(
    lastOnePoseIdx,
    lastOnePos.x,
    lastOnePos.y,
    lastOnePos.z,
    0.06,
    lastOneIsPompeii ? 0.19 : 0.50,
    0.02,
    1.30,
    0.06,
    true
  );
  // Extra compressed hand/forearm contact-AO shadow directly on the Moon Plaza marble rim under The Last One!
  contactDecals.push({
    x: lastOnePos.x - 0.24,
    y: profile.topY + 0.075,
    z: profile.topZ - 0.14,
    yaw: 0.08,
    pitch: 0,
    sx: 1.55,
    sz: 1.15,
  });

  // Showcase Hero Selection (capped strictly to <=20 true foreground showcase slots across
  // stair-foot front row, Landing 1 beside guardian lions, and Landing 2 foreground of stairsMid)
  // so stairsBase stays <= 5.8M tris / >= 48 fps while Pompeii casts star up close!
  const heroZoneSlot = (z) => {
    if (z >= 112.0 && z <= 125.5) return 'foot';      // Front-row shadow-line & first 8 steps!
    if (z <= 28.0 && z >= 12.0) return 'landing1';    // Landing 1 (y=60) foreground beside lions!
    if (z <= -82.0 && z >= -98.0) return 'landing2';  // Landing 2 (y=120) foreground of stairsMid!
    return null;
  };
  const HERO_ZONE_CAPS = { foot: 7, landing1: 5, landing2: 4 };
  const heroZoneUsed = { foot: 0, landing1: 0, landing2: 0 };
  const heroZonePerTypeCap = { foot: 2, landing1: 2, landing2: 2 };
  const heroZonePerTypeUsed = {
    foot: { 1: 0, 2: 0, 3: 0, 4: 0 },
    landing1: { 1: 0, 2: 0, 3: 0, 4: 0 },
    landing2: { 1: 0, 2: 0, 3: 0, 4: 0 },
  };

  // Only swap the 4 matching core archetypes into Pompeii hero casts (keep chains, pairs,
  // crumbled headless/broken ruins, fallen shielders & curled figures on their unique silhouettes!)
  const poseToPompeiiHeroId = (pose) => {
    const n = pose.name || '';
    if (n === 'clawing_upward' || n === 'half_standing_hand_knee') return 1;
    if (n === 'kneeling_arms_up' || n === 'screaming_hands_face') return 2;
    if (n === 'mother_lifting_child') return 3;
    if (n === 'crawling_all_fours' || n === 'praying_prostrate') return 4;
    return 0;
  };

  // ---- Build InstancedMeshes (The Last One + <=22 Pompeii showcase heroes + 17 varied crowd IMs) ----
  const poseMeshes = new Array(poses.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let totalCount = 0;

  const fillInstances = (mesh, list) => {
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(it.pitch, it.yaw, it.roll);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // V4.5 Richer per-instance stone luminance/weathering variety (0.68..1.08!) + cool-slate/lichen/ash drift
      const tier = rng();
      const baseV = tier < 0.30
        ? (0.68 + rng() * 0.12)   // Rain-darkened deep weathered slate-granite
        : tier < 0.72
          ? (0.82 + rng() * 0.12) // Mid weathered ash-granite
          : (0.95 + rng() * 0.12); // Pale frost-bleached moonlit limestone-granite
      const v = Math.min(1.08, baseV + (it.toneBoost || 0));
      const mossTint = rng() < 0.34 ? (0.045 + rng() * 0.065) : 0;
      const warmAsh = (rng() - 0.5) * 0.06;
      color.setRGB(
        v - mossTint * 0.85 + warmAsh,
        v + mossTint * 0.32 + warmAsh * 0.45,
        v - mossTint * 0.18 + 0.035 - warmAsh
      );
      mesh.setColorAt(i, color);
    }
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  const hasPompeiiPool = Boolean(pompeiiHeroes[1] && pompeiiHeroes[2] && pompeiiHeroes[3] && pompeiiHeroes[4]);
  const heroPoolLists = { 1: [], 2: [], 3: [], 4: [] };

  for (let p = 0; p < poses.length; p++) {
    const list = placementsByPose[p];
    const pose = poses[p];
    const hId = hasPompeiiPool && !pose.isLastOne && !tripoSwapped.has(p) ? poseToPompeiiHeroId(pose) : 0;

    if (hId > 0) {
      const crowdList = [];
      for (const it of list) {
        const zone = heroZoneSlot(it.z);
        const canPromote =
          Boolean(it.forcePompeiiHeroId) ||
          (zone &&
            Math.abs(it.x) < 16.5 &&
            heroZoneUsed[zone] < HERO_ZONE_CAPS[zone] &&
            heroZonePerTypeUsed[zone][hId] < heroZonePerTypeCap[zone]);

        if (canPromote) {
          if (zone) {
            heroZoneUsed[zone]++;
            heroZonePerTypeUsed[zone][hId]++;
          }
          const onF = Boolean(it.isOnFlight);
          // Tuck upright flight heroes safely toward back of 1.05m tread so knees/robe NEVER overhang a riser!
          const surf = onF && stairsApi.surfaceAt ? stairsApi.surfaceAt(it.z) : null;
          const safeZ = onF && surf?.step && (hId === 2 || hId === 3) ? surf.step.zMid - 0.24 : it.z;
          const heroPitch =
            hId === 4
              ? (onF ? 0.36 : 0.02)
              : hId === 1
                ? (onF ? 0.16 : 0.02)
                : (rng() - 0.5) * 0.04;
          const heroY =
            onF && hId === 4
              ? (stairsApi.smoothHeightAt ? stairsApi.smoothHeightAt(safeZ) : stairsApi.heightAt(it.x, safeZ) - 0.25) -
                stepWearDip(it.x) -
                0.095
              : stairsApi.heightAt(it.x, safeZ) - (onF ? stepWearDip(it.x) : 0) - (onF && (hId === 2 || hId === 3) ? 0.115 : 0.085);
          heroPoolLists[hId].push({
            ...it,
            z: safeZ,
            y: heroY,
            pitch: heroPitch,
          });
        } else {
          crowdList.push(it);
        }
      }

      if (crowdList.length > 0) {
        const capacity = crowdList.length + EXTRA_DYNAMIC_SLOTS;
        const crowdMesh = new THREE.InstancedMesh(pose.geometry, mats.stoneMat, capacity);
        crowdMesh.name = `petrified_${pose.name}`;
        crowdMesh.userData.patina = 'statue';
        crowdMesh.castShadow = true;
        crowdMesh.receiveShadow = false;
        crowdMesh.frustumCulled = true;
        fillInstances(crowdMesh, crowdList);
        group.add(crowdMesh);
        poseMeshes[p] = { mesh: crowdMesh, capacity, pose };
      }
      totalCount += list.length;
    } else {
      const capacity = Math.max(1, list.length) + EXTRA_DYNAMIC_SLOTS;
      const poseMat = pose.v2Material || mats.stoneMat;
      const mesh = new THREE.InstancedMesh(pose.geometry, poseMat, capacity);
      mesh.name = `petrified_${pose.name}`;
      mesh.userData.patina = 'statue';
      mesh.castShadow = true;
      mesh.receiveShadow = Boolean(pose.v2Material);
      mesh.frustumCulled = true;
      fillInstances(mesh, list);
      group.add(mesh);

      poseMeshes[p] = { mesh, capacity, pose };
      totalCount += list.length;
    }
  }

  // Create the 4 pooled sculpted Pompeii-cast Hero InstancedMeshes (`petrified_hero_1..4`, <=22 total!)
  if (hasPompeiiPool) {
    const heroIMs = {};
    for (let h = 1; h <= 4; h++) {
      const hList = heroPoolLists[h];
      const hCap = Math.max(1, hList.length) + EXTRA_DYNAMIC_SLOTS;
      const hMesh = new THREE.InstancedMesh(pompeiiHeroes[h].geometry, pompeiiHeroes[h].material, hCap);
      hMesh.name = `petrified_pompeii_hero_${h}`;
      hMesh.userData.patina = 'statue';
      hMesh.castShadow = true;
      hMesh.receiveShadow = true;
      hMesh.frustumCulled = true;
      fillInstances(hMesh, hList);
      group.add(hMesh);
      heroIMs[h] = { mesh: hMesh, capacity: hCap };
    }
    for (let p = 0; p < poses.length; p++) {
      if (!poseMeshes[p]) {
        const hId = poseToPompeiiHeroId(poses[p]) || 2;
        poseMeshes[p] = { mesh: heroIMs[hId].mesh, capacity: heroIMs[hId].capacity, pose: poses[p] };
      }
    }
  }

  // ---- Contact-AO Grounding Decal Blobs Under EVERY Statue (1 draw call! #67.3) ----
  const aoCapacity = contactDecals.length + EXTRA_DYNAMIC_SLOTS * 4;
  const aoGeom = new THREE.PlaneGeometry(1.65, 1.65);
  aoGeom.rotateX(-Math.PI * 0.5);
  const aoMesh = new THREE.InstancedMesh(aoGeom, mats.contactAOMat, aoCapacity);
  aoMesh.name = 'petrifiedContactAO';
  aoMesh.castShadow = false;
  aoMesh.receiveShadow = false;
  aoMesh.frustumCulled = true;

  for (let i = 0; i < contactDecals.length; i++) {
    const d = contactDecals[i];
    dummy.position.set(d.x, d.y, d.z);
    dummy.rotation.order = 'YXZ';
    dummy.rotation.set(d.pitch, d.yaw, 0);
    dummy.scale.set(d.sx, 1, d.sz);
    dummy.updateMatrix();
    aoMesh.setMatrixAt(i, dummy.matrix);
  }
  aoMesh.count = contactDecals.length;
  aoMesh.instanceMatrix.needsUpdate = true;
  aoMesh.computeBoundingSphere();
  group.add(aoMesh);

  // ---- Extinguished Dropped Pole-Lanterns (1 draw call, no shadow cast) ----
  if (droppedLanterns.length > 0) {
    const lanternGeom = createDroppedLanternGeometry();
    const lanternMesh = new THREE.InstancedMesh(lanternGeom, mats.deadLanternMat, droppedLanterns.length);
    lanternMesh.name = 'droppedExtinguishedLanterns';
    lanternMesh.castShadow = false;
    lanternMesh.receiveShadow = true;
    for (let i = 0; i < droppedLanterns.length; i++) {
      const l = droppedLanterns[i];
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(0, l.ry, 0);
      dummy.scale.setScalar(l.scale);
      dummy.updateMatrix();
      lanternMesh.setMatrixAt(i, dummy.matrix);
    }
    lanternMesh.instanceMatrix.needsUpdate = true;
    lanternMesh.computeBoundingSphere();
    group.add(lanternMesh);
  }

  // ---- Crumbled Broken Hands, Heads & Limb Stone Fragments (1 draw call, weathered cool-grey granite — zero black spots!) ----
  if (crumbledShards.length > 0) {
    const rawShard = new THREE.DodecahedronGeometry(0.15, 0);
    rawShard.scale(1.18, 0.72, 0.96);
    rawShard.computeVertexNormals();
    const shardMesh = new THREE.InstancedMesh(rawShard, mats.shardMat || mats.stoneMat, crumbledShards.length);
    shardMesh.name = 'crumbledStatueFragments';
    shardMesh.userData.patina = 'statue';
    shardMesh.castShadow = false;
    shardMesh.receiveShadow = true;
    for (let i = 0; i < crumbledShards.length; i++) {
      const s = crumbledShards[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.rx, s.ry, s.rz);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      shardMesh.setMatrixAt(i, dummy.matrix);
      const sv = 0.82 + rng() * 0.24;
      color.setRGB(sv * 0.94, sv * 0.98, sv * 1.04);
      shardMesh.setColorAt(i, color);
    }
    shardMesh.instanceMatrix.needsUpdate = true;
    if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;
    shardMesh.computeBoundingSphere();
    group.add(shardMesh);
  }

  // ---- Dynamic API: turn a petrified player into a permanent new statue! ----
  const api = {
    poseCount: 14,
    count: totalCount,
    lastOnePosition: lastOnePos,
    motherAndChildPosition,

    addStatue(position, yaw = 0, poseIndex = 1) {
      let px, py, pz;
      if (Array.isArray(position)) {
        [px, py, pz] = position;
      } else if (position && typeof position.x === 'number') {
        px = position.x;
        py = position.y;
        pz = position.z;
      } else {
        return null;
      }

      const idx = Math.abs(Math.floor(poseIndex ?? 1)) % 14;
      const entry = poseMeshes[idx];
      const surf = stairsApi.surfaceAt ? stairsApi.surfaceAt(pz) : { type: 'base', slope: 0 };
      const isOnFlight = surf.type === 'step';

      if (typeof py !== 'number' || Number.isNaN(py)) {
        py = groundedY(entry.pose, px, pz, isOnFlight);
      } else {
        py -= 0.03; // Embed slightly into stone
      }

      const pitch = entry.pose.slopeAlign > 0.5
        ? entry.pose.slopeAlign * (surf.slope || 0)
        : (isOnFlight ? 0.06 : 0);

      dummy.position.set(px, py, pz);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(pitch, yaw || 0, 0);
      dummy.scale.setScalar(1.22);
      dummy.updateMatrix();

      if (entry.mesh.count < entry.capacity) {
        const slot = entry.mesh.count;
        entry.mesh.setMatrixAt(slot, dummy.matrix);
        color.setRGB(1.04, 1.06, 1.12);
        entry.mesh.setColorAt(slot, color);
        entry.mesh.count = slot + 1;
        entry.mesh.instanceMatrix.needsUpdate = true;
        if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
        entry.mesh.computeBoundingSphere();
      } else {
        const m = new THREE.Mesh(entry.pose.geometry, entry.pose.v2Material || mats.stoneMat);
        m.position.copy(dummy.position);
        m.rotation.copy(dummy.rotation);
        m.scale.copy(dummy.scale);
        m.castShadow = true;
        m.receiveShadow = Boolean(entry.pose.v2Material);
        group.add(m);
      }

      // Add matching contact-AO grounding decal under the newly petrified player!
      if (aoMesh.count < aoCapacity) {
        const aSlot = aoMesh.count;
        dummy.position.set(px, py + 0.045, pz);
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(isOnFlight && entry.pose.slopeAlign > 0.5 ? (surf.slope || 0) : 0, yaw || 0, 0);
        dummy.scale.set(1.4, 1, 1.4);
        dummy.updateMatrix();
        aoMesh.setMatrixAt(aSlot, dummy.matrix);
        aoMesh.count = aSlot + 1;
        aoMesh.instanceMatrix.needsUpdate = true;
        aoMesh.computeBoundingSphere();
      }

      if (typeof ctx.requestShadowUpdate === 'function') ctx.requestShadowUpdate();

      api.count += 1;
      return { index: api.count - 1, poseIndex: idx, position: [px, py, pz], yaw };
    },
  };

  let shadowWarmed = false;
  const tmpCamDir = new THREE.Vector3();

  return {
    group,
    update() {
      if (shadowWarmed && ctx.camera) {
        const p = ctx.camera.position;
        ctx.camera.getWorldDirection(tmpCamDir);
        const behindPlateau = p.y > 220 && p.z <= -305 && tmpCamDir.z < -0.22;
        const inCityStreet = p.y < 18 && p.z > 242;
        // Hide sub-pixel/occluded petrified climbers from city/street/hero/overview/plaza/palace!
        group.visible = !behindPlateau && !inCityStreet && p.z <= 260 && p.z >= -350;
      }
      shadowWarmed = true;
    },
    api,
  };
}
