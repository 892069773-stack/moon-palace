// ============================================================================
//  src/zones/stairs.js — The Great Stair 登月阶 (owner: @stairs)
//  V2 Upgrade: Preloads Blender-authored, Cycles-baked PBR GLB assets via
//  `ctx.assets` (steps, carved balustrades, ≥28k Tang guardian lions + Sumeru
//  pedestal, 5-bay 牌坊 gate modules, and cast-bronze 1-minute clock), with
//  seamless V1 procedural fallbacks if any GLB is absent.
// ============================================================================
import { buildStairProfile } from './stairs/profile.js';
import { createStairMaterials } from './stairs/textures.js';
import { buildStepsAndStructure } from './stairs/steps.js';
import { buildBalustrades } from './stairs/balustrades.js';
import { buildGuardianLions } from './stairs/guardians.js';
import { buildPaifangGate } from './stairs/paifang.js';
import { buildMinuteClock } from './stairs/clock.js';
import { buildStairMicroDebris } from './stairs/microDebris.js';
import { buildStairSpindrift } from './stairs/spindrift.js';

const V2_STAIRS_ASSETS = [
  'stairs/step_block_0',
  'stairs/step_block_1',
  'stairs/step_block_2',
  'stairs/step_block_3',
  'stairs/step_block_4',
  'stairs/step_block_5',
  'stairs/balustrade_post',
  'stairs/balustrade_post_broken',
  'stairs/balustrade_panel',
  'stairs/balustrade_panel_sloped',
  'stairs/guardian_pedestal',
  'stairs/guardian_lion_east',
  'stairs/guardian_lion_west',
  'stairs/paifang_pillar_drum',
  'stairs/paifang_pillar_shaft',
  'stairs/paifang_beam_center',
  'stairs/paifang_beam_side',
  'stairs/paifang_roof_center',
  'stairs/paifang_roof_side',
  'stairs/paifang_plaque',
  'stairs/clock_base',
  'stairs/clock_frame',
  'stairs/clock_gimbal',
];

export async function build(ctx) {
  const { THREE, world, assets } = ctx;
  const group = new THREE.Group();
  group.name = 'stairs';

  // Preload all available V2 Blender PBR GLBs in parallel (missing ones resolve null silently)
  if (assets?.preload) {
    await assets.preload(V2_STAIRS_ASSETS);
  }

  const profile = buildStairProfile(world);
  const mats = createStairMaterials(world);

  // 1. 400 weathered instanced steps, 3 landings, solid under-stair core, cheek walls & moss
  const stepsGroup = buildStepsAndStructure(profile, mats, assets);
  group.add(stepsGroup);

  // 2. Carved lotus-post balustrades flanking both sides + collapsed sections & debris
  const balGroup = buildBalustrades(profile, mats, assets);
  group.add(balGroup);

  // 3. Three pairs of colossal Tang stone guardian lions facing DOWN on y=60/120/180 landings
  const guardGroup = buildGuardianLions(profile, mats, assets);
  group.add(guardGroup);

  // 4. Monumental 5-bay stone 牌坊 gate at the foot (z=128; shadow line = last safe place)
  const paifangGroup = buildPaifangGate(profile, mats, assets);
  group.add(paifangGroup);

  // 5. Giant animated one-minute water/sand clock at the gate
  const clock = buildMinuteClock(profile, mats, assets);
  group.add(clock.group);

  // 6. V3 centimeter-scale stair-foot micro-detail (granite chips, fallen prayer ribbons & frost scatter)
  const microDebris = buildStairMicroDebris(profile);
  group.add(microDebris);

  // 7. V4 wind-skimming moonlit frost/snow spindrift ribbons across the 400 steps (1 draw, log-depth native)
  const spindrift = buildStairSpindrift(profile);
  group.add(spindrift.mesh);

  // 7. V3 Patina Tagging (`userData.patina`) for shared `src/fx/patina.js` world-space cracks,
  //    upward moonlit hoarfrost glint & warm-city-to-cool-moon stair canyon indirect bounce!
  const tagPatina = (root, category, filter = null) => {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (filter && !filter(obj)) return;
      obj.userData.patina = category;
    });
  };
  const hasNameInChain = (obj, re) => {
    let cur = obj;
    while (cur && cur !== group) {
      if (re.test(cur.name || '')) return true;
      cur = cur.parent;
    }
    return false;
  };
  tagPatina(stepsGroup, 'granite', (o) => o.name !== 'stepCrackMoss');
  tagPatina(balGroup, 'granite');
  tagPatina(guardGroup, 'statue', (o) => o.name !== 'guardianLionContactAO');
  tagPatina(paifangGroup, 'granite');
  paifangGroup.traverse((o) => {
    if (o.isMesh && hasNameInChain(o, /roof/i)) o.userData.patina = 'tile';
  });
  clock.group.traverse((o) => {
    if (!o.isMesh) return;
    if (hasNameInChain(o, /stoneBase|clock_base/i)) {
      o.userData.patina = 'granite';
    } else if (hasNameInChain(o, /frame|gimbal|bronze|clock_frame|clock_gimbal/i)) {
      o.userData.patina = 'metal';
    }
  });
  microDebris.traverse((o) => {
    if (o.isMesh && o.name === 'stairFootStoneChips') o.userData.patina = 'granite';
  });

  let shadowWarmed = false;
  const tmpCamDir = new THREE.Vector3();

  return {
    group,
    update(dt, t) {
      clock.update(dt, t);
      spindrift.update(dt, t);
      // Let static shadow map capture frame 0 cleanly, then apply per-flight & plateau/street/far-view LOD
      if (shadowWarmed && ctx.camera) {
        const p = ctx.camera.position;
        ctx.camera.getWorldDirection(tmpCamDir);
        // On plateau looking north (plaza, palace, goddessFace, moon): stairs are behind cliff!
        const behindPlateau = p.y > 220 && p.z <= -305 && tmpCamDir.z < -0.22;
        const inCityStreet = p.y < 18 && p.z > 242;
        const atSummitFacingNorth = p.y > 220 && p.z < -280 && tmpCamDir.z < -0.22;
        if (behindPlateau) {
          group.visible = false;
        } else {
          group.visible = true;
          stepsGroup.userData.updateLOD?.(ctx.camera);
          balGroup.userData.updateLOD?.(ctx.camera);
          guardGroup.userData.updateLOD?.(ctx.camera);
          microDebris.userData.updateLOD?.(ctx.camera);
          spindrift.updateLOD(ctx.camera);
          paifangGroup.visible = !atSummitFacingNorth && p.z >= -340;
          clock.group.visible = !inCityStreet && !atSummitFacingNorth && p.z >= -240 && p.z <= 420;
        }
      }
      shadowWarmed = true;
    },
    api: {
      heightAt: profile.heightAt,
      smoothHeightAt: profile.smoothHeightAt,
      surfaceAt: profile.surfaceAt,
      stepCount: profile.stepCount,
      landingZ: profile.landingZ,
      landings: profile.landings,
      flights: profile.flights,
      steps: profile.steps,
      sanctuaries: profile.landings.map((l, idx) => ({
        id: `landing_sanctuary_${idx + 1}`,
        index: idx,
        position: new THREE.Vector3(0, l.y, l.zCenter),
        lionPositions: [
          new THREE.Vector3(-24.4, l.y, l.zCenter),
          new THREE.Vector3(24.4, l.y, l.zCenter),
        ],
        radius: 9.5,
        duration: 18.0,
      })),
      walkColliders: {
        circles: [
          { id: 'minute_clock', x: -14.6, z: 134.8, r: 3.1 },
          ...[-31, -20, -9, 9, 20, 31].map((px, i) => ({ id: `paifang_pillar_${i}`, x: px, z: 128.0, r: 1.45 })),
          ...profile.landings.flatMap((l, idx) => [
            { id: `lion_w_${idx}`, x: -24.4, z: l.zCenter, r: 3.4 },
            { id: `lion_e_${idx}`, x: 24.4,  z: l.zCenter, r: 3.4 },
          ]),
        ],
      },
      profile,
      gateZ: 128.0,
      setEclipseFactor: (f) => spindrift.setEclipseFactor(f),
    },
  };
}
