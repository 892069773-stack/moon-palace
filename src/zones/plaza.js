// ============================================================================
//  src/zones/plaza.js — 月台广场 (The Moon Plaza)
//  Owner: @plaza  |  Mood: 冷清、肃穆、孤寂 — vast, immaculate, empty moonlit
//  stone courtyard framed by two rows of 7.2 m palace/石灯籠 hybrid lanterns,
//  mirror-still reflecting pool (月池), ancient 月桂 osmanthus tree with 吴刚's
//  axe, jade-rabbit mortar statue (玉兔捣药), bronze incense burner with cold
//  smoke column, and cliff-edge white-marble balustrades.
// ============================================================================
import { buildGround, PLAZA_TOP_Y } from './plaza/ground.js';
import { buildLanterns } from './plaza/lanterns.js';
import { buildPool, POOL_BOUNDS } from './plaza/pool.js';
import { buildOsmanthusTree, TREE_POS } from './plaza/tree.js';
import { buildProps, RABBIT_POS, BURNER_POS } from './plaza/props.js';
import { buildPlazaMicroDetail } from './plaza/microDetail.js';

export async function build(ctx) {
  const { THREE, moonDir } = ctx;
  const group = new THREE.Group();
  group.name = 'plaza';

  // Shared reactive uniforms animated every frame across ground, lanterns, pool, tree & smoke
  const sharedUniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: moonDir.clone().normalize() },
  };

  // 1. Flagstone courtyard paving, central imperial walkway, shader lantern pools & balustrades
  const [ground, lanterns] = await Promise.all([
    buildGround(ctx, sharedUniforms),
    buildLanterns(ctx, sharedUniforms),
  ]);
  group.add(ground.group, lanterns.group);

  // 2. Mirror-still reflecting pool (月池) on the axis with custom Fresnel lunar Reflector
  // 3. Ancient 月桂 osmanthus tree + 吴刚's axe, Jade-rabbit statue, & Bronze Boshan burner
  const [pool, tree, props] = await Promise.all([
    buildPool(ctx, sharedUniforms, ground.marbleMat, {
      v2FlagsGroup: ground.v2FlagsGroup,
      balustradeLod: ground.balustradeLod,
    }),
    buildOsmanthusTree(ctx, sharedUniforms, ground.marbleMat, lanterns.bronzeTex),
    buildProps(ctx, sharedUniforms, ground.marbleMat, lanterns.bronzeTex),
  ]);
  const microDetail = buildPlazaMicroDetail(ctx);
  group.add(pool.group, tree.group, props.group, microDetail.group);

  function update(dt, t) {
    sharedUniforms.uTime.value = t;
    ground.updateLOD(ctx.camera);
    pool.updateLOD(ctx.camera);
    lanterns.updateLOD(ctx.camera);
    microDetail.updateLOD(ctx.camera);
    pool.update(dt, t);
    lanterns.update(dt, t);
    tree.update(dt, t);
    props.update(dt, t);
  }

  return {
    group,
    update,
    api: {
      topY: PLAZA_TOP_Y,
      poolBounds: POOL_BOUNDS,
      treePos: TREE_POS,
      rabbitPos: RABBIT_POS,
      burnerPos: BURNER_POS,
      lanternCount: lanterns.count,
      triggerPetalGust: (s = 1.2) => tree.triggerPetalGust?.(s),
      walkColliders: {
        rects: [
          {
            id: 'moon_pool',
            minX: POOL_BOUNDS.halfW * -1 - 0.35,
            maxX: POOL_BOUNDS.halfW + 0.35,
            minZ: POOL_BOUNDS.zNorth - 0.35,
            maxZ: POOL_BOUNDS.zSouth + 0.35,
          },
        ],
        circles: [
          { id: 'osmanthus_tree', x: TREE_POS.x, z: TREE_POS.z, r: 3.1 },
          { id: 'jade_rabbit', x: RABBIT_POS.x, z: RABBIT_POS.z, r: 4.8 },
          { id: 'bronze_burner', x: BURNER_POS.x, z: BURNER_POS.z, r: 3.2 },
        ],
      },
    },
  };
}
