// ============================================================================
//  src/zones/city.js — 晦城 (Hui-cheng, "the City of the Dim") — V2 PBR Edition
//  OWNER: @city
//  Module contract: export async function build(ctx) -> { group, update(dt,t), api }
// ============================================================================
import { createCityMaterials, upgradeCityMaterialsWithPolyHaven } from './city/textures.js';
import { generateCityLayout } from './city/layout.js';
import { buildCityBuildings } from './city/buildings.js';
import { buildCityAtmosphere } from './city/canopies.js';
import { buildOuterSuburbs } from './city/outerSuburbs.js';
import { loadCityAssetBatch } from './city/assets.js';

const V2_CITY_ASSETS = [
  'shopfront',
  'lantern_hanging',
  'banner_shop',
  'wooden_cart',
  'barrel_cluster',
  'house_courtyard',
  'house_twostorey',
  'bridge_covered',
  'gate_tower',
  'petrified_victim',
];

export async function build(ctx) {
  const { THREE, camera, world, moonDir } = ctx;
  const group = new THREE.Group();
  group.name = 'city';

  const mats = createCityMaterials(THREE);
  const layout = generateCityLayout(world);

  // Load all available V2 Blender baked GLB assets + V3 Poly Haven CC0 PBR maps concurrently!
  const [v2Assets] = await Promise.all([
    loadCityAssetBatch(ctx, V2_CITY_ASSETS),
    upgradeCityMaterialsWithPolyHaven(mats, THREE),
  ]);
  const loadedV2 = Object.entries(v2Assets).filter(([, v]) => Boolean(v)).map(([k]) => k);
  if (loadedV2.length) {
    console.log(`[city] V2 baked GLBs active (${loadedV2.length}/${V2_CITY_ASSETS.length}): ${loadedV2.join(', ')}`);
  }

  // 1) Spatially partitioned (6-cell) instanced buildings (V2 GLBs + far curved-roof proxy LOD) + Landmarks & City Walls
  const { group: buildingsGroup, totalBuildings, trimMeshes, detailCells, farProxyGroups } = buildCityBuildings(layout, mats, v2Assets);
  group.add(buildingsGroup);

  // 2) Streets, canals, covered bridges (V2), canopies, banners (V2), lanterns (V2), street props (V2), PointLights, moonbeams & smoke
  const { group: atmosphereGroup, update: updateAtmo } = buildCityAtmosphere(layout, mats, world, moonDir, camera, v2Assets);
  group.add(atmosphereGroup);

  // 3) V7 Organic outer-suburb settlements outside E/W/S walls (<=3 draw calls, castShadow=false, 0 isMoonlit impact!)
  const terrainHeightAt = ctx.registry?.terrain?.heightAt;
  const suburbs = buildOuterSuburbs(layout, mats, terrainHeightAt);
  group.add(suburbs.group);

  if (loadedV2.length && typeof ctx.requestShadowUpdate === 'function') {
    ctx.requestShadowUpdate(2);
  }

  // #98 + R5-P0-02 + V4 (`waveC2_city_koenji.md` §1): Camera-distance LOD switching:
  //   - Street-level near city (camY < 32 && camZ >= 60): 100% FULL V2 Blender GLB detail (street, Pilgrim, close-ups)
  //   - Street tunnel (camY < 14 && |camX| < 22 && camZ in 195..318): FULL V2 along Main Avenue North,
  //     hide walled-off outer blocks & far-south blocks behind camera
  //   - Mid-height city overview (camY ∈ [32..110], camZ >= 60 — e.g. ?view=city [120,45,380]) AND
  //     high/far views (camY > 110 || camZ < 60 || facingAwayAtGate): swap 2,100 V2 residential blocks
  //     to curved dark-roof proxies (-3.6M tris -> city <= 3.6M tris, >= 48 fps!) while keeping V2 bridges,
  //     gate towers, Drum Tower, Pagoda, Temples, canopies & moonbeams fully visible!
  const _camDir = new THREE.Vector3();
  let _lastT = 0;
  function update(dt, t) {
    _lastT = t;
    updateAtmo(dt, t);
    suburbs.uniforms.uTime.value = t;
    const camP = camera.position;
    camera.getWorldDirection(_camDir);
    const facingAwayAtGate = camP.z <= 196 && _camDir.z < -0.5;
    const cityOverviewLod = camP.y >= 32 && camP.y <= 110 && camP.z >= 60;
    const isFar = cityOverviewLod || camP.y > 110 || camP.z < 60 || facingAwayAtGate;
    const inStreetTunnel = !isFar && camP.y < 14 && camP.z > 195 && camP.z < 318 && Math.abs(camP.x) < 22;
    const farPlateau = camP.y > 180 && camP.z < -200;
    suburbs.group.visible = !inStreetTunnel && !farPlateau;

    const showFineTrim = !isFar && !inStreetTunnel && camP.y < 32 && camP.z > 130;
    for (let i = 0; i < trimMeshes.length; i++) {
      trimMeshes[i].visible = showFineTrim;
    }

    for (let i = 0; i < farProxyGroups.length; i++) {
      const fp = farProxyGroups[i];
      // Show proxy on far/cityOverview views (all types), OR for non-shop background houses during enclosed street tunnel!
      fp.group.visible = isFar || (inStreetTunnel && !fp.isShop);
    }

    for (let i = 0; i < detailCells.length; i++) {
      const c = detailCells[i];
      if (isFar && c.isV2) {
        c.group.visible = false;
      } else if (inStreetTunnel) {
        // Inside enclosed Main Avenue corridor: keep 100% FULL V2 shopfronts along Main Ave North,
        // swap behind-shopfront residential blocks to curved-roof proxy (zero gaps, -350k tris!)
        c.group.visible = c.isShop && !c.isSide && !c.isSouth;
      } else {
        c.group.visible = true;
      }
    }
  }

  // V5: Synchronously update LOD visibility on frame 1 of every view teleport (eliminates 1-frame stale city->street overlap!)
  ctx.events?.addEventListener('view', () => update(0, _lastT));
  update(0, 0);

  // Helper returning walkable surface Y (including curved stone arch over canals)
  function groundYAt(x, z) {
    for (let i = 0; i < layout.bridges.length; i++) {
      const b = layout.bridges[i];
      const halfSpan = b.span * 0.5;
      const dz = z - b.z;
      if (Math.abs(dz) <= halfSpan && Math.abs(x - b.x) <= b.width * 0.55) {
        const t = (dz + halfSpan) / b.span; // 0..1
        const archRise = b.isMainCanal ? 2.6 : 1.8;
        return 0.15 + Math.sin(t * Math.PI) * archRise;
      }
    }
    return world.city.groundY + 0.04;
  }

  return {
    group,
    update,
    api: {
      groundYAt,
      bearerRoutes: layout.bearerRoutes,
      moonbeams: layout.moonbeams,
      bridges: layout.bridges,
      buildingCount: totalBuildings,
      lanternCount: layout.streetLanterns.length,
      outerSuburbs: suburbs.stats,
      v2AssetsLoaded: loadedV2,
    },
  };
}
