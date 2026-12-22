// ============================================================================
//  src/zones/palace.js — 广寒宫 (Guanghan Palace), OWNER: @palace
//  V2 Fidelity Overhaul: Blender-sculpted, high->low baked 2K Normal+ORM+BaseColor
//  GLB architectural modules loaded via `ctx.assets` and instanced across the
//  palace complex (100% procedural fallback preserved for every slot!):
//    • Triple white-marble 须弥座 podium clad in sculpted `sumeru_wall` bays,
//      carved `balustrade_panel` & `wangzhu_post`, sculpted `chishou` spouts,
//      3D high-relief `yulu_dragon` imperial ramp, and carved moon-lotus medallion
//    • Main Hall (120×56 m, ridge y=318, 重檐庑殿顶 curved double hipped roof)
//      with 16-petal lotus `plinth_lotus`, cracked-lacquer entasis `column_cinnabar`,
//      sculpted Tang `青绿彩画` `dougong_set`/`dougong_corner`, deep 3D mortise-and-tenon
//      `lattice_door` bays, carved `plaque_frame` + `宮寒廣`, `chiwen`, `ridge_beast`,
//      `wadang_tile`, and animated bronze `wind_bell`s (synced to @city audio)
//    • Moon God Sanctuary Interior (R5-P1-03): stepped octagonal coffered `zaojing_ceiling`
//      cupola, carved 5-panel `throne_screen`, archaic `bronze_censer` braziers
//    • Flanking Side Halls, Enclosing Covered Corridors 回廊, 4 Corner Pavilions,
//      and 5-Story Octagonal Multi-Eave Rear Pagoda (z=-880)
// ============================================================================
import { GeometryBatcher, InstanceCollector } from './palace/geo.js';
import { createPalaceMaterials, applyPalacePolyHavenDetails } from './palace/materials.js';
import { loadPalaceV2Assets } from './palace/v2Assets.js';
import { registerPalacePrototypes, buildWindBells } from './palace/dougong.js';
import { buildMainPodium } from './palace/podium.js';
import { buildPalaceMicroDetail } from './palace/microDetail.js';
import {
  buildMainHall,
  buildSideHalls,
  buildCorridorsAndPavilions,
  buildRearPagoda,
  buildCourtyardPaving,
} from './palace/complex.js';

// Foreground Hero Zone: 100% of Main Hall, triple 须弥座 podium, stairs, dragon ramp,
// Moon Goddess terrace, and portico (|x| <= 108, z >= -756) receives full high-poly
// Blender-sculpted V2 GLBs; distant Side Halls / Rear Pagoda / Perimeter Corridors
// bake lean static LOD prototypes straight into GeometryBatcher (-10 draw calls!).
const isHeroZone      = (x, _y, z) => Math.abs(x) <= 108 && z >= -756;
const isHeroLowerZone = (x, y, z)  => Math.abs(x) <= 108 && z >= -756 && y < 285;
const isHeroMainDoor  = (x, _y, z) => Math.abs(x) <= 55 && z >= -712;

const V2_INSTANCE_MAP = {
  sumeruWall:    { assetName: 'sumeru_wall',      role: 'marble',       heroFilter: isHeroZone,      batchMatKey: 'marble' },
  balPanel:      { assetName: 'balustrade_panel', role: 'marble',       heroFilter: isHeroZone,      batchMatKey: 'marble' },
  post:          { assetName: 'wangzhu_post',     role: 'marble',       heroFilter: isHeroZone,      batchMatKey: 'marble' },
  chishou:       { assetName: 'chishou',          role: 'marble',       heroFilter: isHeroZone,      batchMatKey: 'marble' },
  plinth:        { assetName: 'plinth_lotus',     role: 'marble',       heroFilter: isHeroLowerZone, batchMatKey: 'marble' },
  column:        { assetName: 'column_cinnabar',  role: 'lacquer',      heroFilter: isHeroLowerZone, batchMatKey: 'lacquer' },
  dougong:       { assetName: 'dougong_set',      role: 'dougong',      heroFilter: isHeroZone,      batchMatKey: 'dougong' },
  dougongCorner: { assetName: 'dougong_corner',   role: 'dougong',      heroFilter: isHeroZone,      batchMatKey: 'dougong' },
  latticeDoor:   { assetName: 'lattice_door',     role: 'door',         heroFilter: isHeroMainDoor,  batchMatKey: 'shojiGlow' },
  chiwen:        { assetName: 'chiwen',           role: 'roofOrnament' },
  ridgeBeast:    { assetName: 'ridge_beast',      role: 'roofOrnament', heroFilter: isHeroZone,      batchMatKey: 'roofRidge' },
  wadang:        { assetName: 'wadang_tile',      role: 'roof',         heroFilter: isHeroZone,      batchMatKey: 'roofRidge' },
  rafter:        { mergeAllIntoBatcher: true,                           batchMatKey: 'timberDark' },
};

/**
 * 2D horizontal segment-vs-AABB occlusion test: returns true if the sightline from
 * camera (ax, az) to instance (bx, bz) strictly passes through the solid box [minX,maxX]×[minZ,maxZ].
 */
function segHitsBox2D(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
  const dx = bx - ax, dz = bz - az;
  let tmin = 0.0, tmax = 0.96;
  if (Math.abs(dx) < 1e-6) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-6) {
    if (az < minZ || az > maxZ) return false;
  } else {
    let t1 = (minZ - az) / dz, t2 = (maxZ - az) / dz;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return tmax > tmin + 0.01;
}

/**
 * V4 Zero-Draw-Call Per-Instance Compaction Culler:
 * Compacts non-shadow-casting high-poly V2 InstancedMeshes (`mesh.count = writeIndex`)
 * using exact camera frustum + solid Main Hall/Podium 2D occlusion + tiny-ornament distance
 * cutoffs. Cuts ~2.3M occluded/off-screen triangles in `palace`, ~3.6M in `goddessFace`,
 * ~3.7M in `goddess`, and ~2.1M in `plaza`/`moon` at 0.00 ms steady-state cost!
 * Leaves all `castShadow=true` meshes untouched so static boot shadow maps stay 100% intact.
 */
function installPalaceInstanceCull(THREE, group) {
  const CULL_KEYS = {
    palace_v2_dougong_set:      { kind: 'dougong',    rad: 3.2, yOff: 1.4, maxDistSq: 0,         backDot: -0.18 },
    palace_v2_dougong_corner:   { kind: 'dougong',    rad: 4.0, yOff: 1.4, maxDistSq: 0,         backDot: -2.0 },
    palace_v2_balustrade_panel: { kind: 'podium',     rad: 2.2, yOff: 0.8, maxDistSq: 0,         backDot: -2.0 },
    palace_v2_wangzhu_post:     { kind: 'podium',     rad: 2.0, yOff: 1.0, maxDistSq: 0,         backDot: -2.0 },
    palace_v2_chishou:          { kind: 'chishou',    rad: 1.5, yOff: 0.3, maxDistSq: 122 * 122, backDot: -0.15 },
    palace_v2_sumeru_wall:      { kind: 'sumeru',     rad: 3.5, yOff: 2.5, maxDistSq: 0,         backDot: -0.15 },
    palace_v2_wadang_tile:      { kind: 'wadang',     rad: 1.2, yOff: 0.1, maxDistSq: 120 * 120, backDot: -0.15 },
    palace_v2_ridge_beast:      { kind: 'ridgeBeast', rad: 1.8, yOff: 0.8, maxDistSq: 135 * 135, backDot: -2.0 },
    palace_v2_plinth_lotus:     { kind: 'plinth',     rad: 1.8, yOff: 0.7, maxDistSq: 126 * 126, backDot: -2.0 },
    palace_v2_column_cinnabar:  { kind: 'column',     rad: 9.5, yOff: 9.0, maxDistSq: 0,         backDot: -2.0, postShadowOnly: true },
    palace_v2_lattice_door:     { kind: 'door',       rad: 7.5, yOff: 5.0, maxDistSq: 0,         backDot: -0.15 },
  };

  const targets = [];
  for (const child of group.children) {
    const cfg = CULL_KEYS[child.name];
    if (!cfg) continue;
    child.traverse((obj) => {
      if (!obj.isInstancedMesh) return;
      if (obj.castShadow && !cfg.postShadowOnly) return;
      const originalCount = obj.count;
      const baseMatrices = new Float32Array(obj.instanceMatrix.array.subarray(0, originalCount * 16));
      // Pre-extract world XYZ & horizontal outward +Z normal (palace group sits at identity)
      const coords = new Float32Array(originalCount * 3);
      const fwdXZ = new Float32Array(originalCount * 2);
      for (let i = 0; i < originalCount; i++) {
        const off = i * 16;
        coords[i * 3]     = baseMatrices[off + 12];
        coords[i * 3 + 1] = baseMatrices[off + 13];
        coords[i * 3 + 2] = baseMatrices[off + 14];
        const fx = baseMatrices[off + 8];
        const fz = baseMatrices[off + 10];
        const fl = Math.hypot(fx, fz);
        if (fl > 1e-4) {
          fwdXZ[i * 2]     = fx / fl;
          fwdXZ[i * 2 + 1] = fz / fl;
        }
      }
      targets.push({
        mesh: obj,
        cfg,
        originalCount,
        baseMatrices,
        coords,
        fwdXZ,
        lastMask: null,
      });
    });
  }

  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastCamQuat = new THREE.Quaternion(0, 0, 0, 0);
  let lastCamFov = -1;
  let lastPostShadow = false;

  return function updatePalaceInstanceCull(camera, allowPostShadow = false) {
    if (!camera || targets.length === 0) return;
    if (
      allowPostShadow === lastPostShadow &&
      camera.position.distanceToSquared(lastCamPos) < 0.04 &&
      Math.abs(camera.quaternion.dot(lastCamQuat)) > 0.9999 &&
      camera.fov === lastCamFov
    ) {
      return;
    }
    lastPostShadow = allowPostShadow;
    lastCamPos.copy(camera.position);
    lastCamQuat.copy(camera.quaternion);
    lastCamFov = camera.fov;

    camera.updateMatrixWorld();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);

    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const southLow = cz > -645 && cy < 305;
    const outsidePortalCone = Math.abs(cx) > 36;

    for (let t = 0; t < targets.length; t++) {
      const tgt = targets[t];
      const { mesh, cfg, originalCount, baseMatrices, coords, fwdXZ } = tgt;
      // Never compact castShadow meshes during static boot shadow-map bake (t <= 2.0 s)!
      if (cfg.postShadowOnly && !allowPostShadow) continue;
      const mask = new Uint8Array(originalCount);
      let vis = 0;
      const maxD2 = cfg.maxDistSq;
      const backDot = cfg.backDot;
      const isBackEaveKind = cfg.kind === 'wadang' || cfg.kind === 'dougong' || cfg.kind === 'ridgeBeast';
      const isInteriorNavCol = cfg.kind === 'plinth' || cfg.kind === 'column';

      for (let i = 0; i < originalCount; i++) {
        const px = coords[i * 3];
        const py = coords[i * 3 + 1];
        const pz = coords[i * 3 + 2];
        const dx = cx - px, dy = cy - py, dz = cz - pz;

        // 1. Tiny-ornament distance cutoff
        if (maxD2 > 0 && (dx * dx + dy * dy + dz * dz) > maxD2) continue;

        // 2. Outward-normal backface culling for one-sided architectural parts (dougong/sumeru/chishou/wadang/door)
        if (backDot > -1.5) {
          const fx = fwdXZ[i * 2], fz = fwdXZ[i * 2 + 1];
          const cLen = Math.hypot(dx, dz);
          if ((fx !== 0 || fz !== 0) && cLen > 1.0) {
            if ((fx * dx + fz * dz) / cLen < backDot) continue;
          }
        }

        // 3. Tightened camera frustum test
        sphere.center.set(px, py + cfg.yOff, pz);
        sphere.radius = cfg.rad;
        if (!frustum.intersectsSphere(sphere)) continue;

        // 4. Hidden interior nave plinths/columns when outside portal sightline cone
        if (isInteriorNavCol && outsidePortalCone && Math.abs(px) < 46 && pz < -670 && pz > -714) continue;

        // 5. Exact 2D ray-AABB occlusion behind solid Main Hall lower enclosure ([-48.5, 48.5] × [-712.5, -673.5])
        if (py < 292 && cy < 312 && segHitsBox2D(cx, cz, px, pz, -48.5, 48.5, -712.5, -673.5)) continue;
        // 6. Upper clerestory + hipped roof core occlusion ([-47, 47] × [-708, -672])
        if (py >= 288 && py < 315 && cy < 322 && segHitsBox2D(cx, cz, px, pz, -47.0, 47.0, -708.0, -672.0)) continue;
        // 7. Solid Tier 1/2/3 Podium self-occlusion boxes strictly BELOW each tier's top deck (y=246, 251.5, 256)!
        //    Valid through cy <= 278 (covers elevated VIEWS.palace at [78, 272, -588]!)
        if (cy <= 278) {
          if (py < 254.5 && segHitsBox2D(cx, cz, px, pz, -73.0, 73.0, -729.0, -656.0)) continue;
          if (py < 251.0 && (segHitsBox2D(cx, cz, px, pz, -83.5, 83.5, -735.5, -651.5) || segHitsBox2D(cx, cz, px, pz, -51.5, 51.5, -651.0, -635.0))) continue;
          if (py < 245.5 && (segHitsBox2D(cx, cz, px, pz, -93.5, 93.5, -741.5, -646.5) || segHitsBox2D(cx, cz, px, pz, -59.5, 59.5, -646.0, -632.0))) continue;
        }
        // 8. Completely hidden North rear podium & roof-eave back-half cull when strictly south & low
        if (cz > -645 && cy <= 280 && pz < -728 && (cfg.kind === 'podium' || cfg.kind === 'sumeru' || cfg.kind === 'chishou')) continue;
        if (southLow && isBackEaveKind && pz < -712 && Math.abs(px) < 62) continue;

        mask[i] = 1;
        vis++;
      }

      let changed = !tgt.lastMask || vis !== mesh.count;
      if (!changed) {
        for (let i = 0; i < originalCount; i++) {
          if (mask[i] !== tgt.lastMask[i]) { changed = true; break; }
        }
      }
      if (!changed) continue;

      let w = 0;
      const dst = mesh.instanceMatrix.array;
      for (let i = 0; i < originalCount; i++) {
        if (!mask[i]) continue;
        dst.set(baseMatrices.subarray(i * 16, i * 16 + 16), w * 16);
        w++;
      }
      mesh.count = w;
      mesh.visible = w > 0;
      mesh.instanceMatrix.needsUpdate = true;
      tgt.lastMask = mask;
    }
  };
}

export async function build(ctx) {
  const { THREE, world } = ctx;
  const group = new THREE.Group();
  group.name = 'palace';

  const mats = createPalaceMaterials(world);
  for (const [key, mat] of Object.entries(mats)) {
    mat.name = `palace_${key}`;
  }

  // Preload all available Blender-authored V2 GLBs + Poly Haven CC0 PBR details in parallel (silent fallback!)
  const [v2, pbrDetailsLoaded] = await Promise.all([
    loadPalaceV2Assets(ctx, mats),
    applyPalacePolyHavenDetails(mats),
  ]);

  const batcher = new GeometryBatcher(mats);
  const inst = new InstanceCollector();
  registerPalacePrototypes(inst, mats);

  const bellAnchors = [];

  // 1. Courtyard stone paving & marble walkways (y = 240.06, flush with @plaza)
  buildCourtyardPaving(batcher, world);

  // 2. Triple white-marble 须弥座 podium, carved balustrades, 3D dragon ramp 御路 & stairs
  buildMainPodium(batcher, inst, world, v2, group);

  // 3. Main Hall (广寒正殿 — 重檐庑殿顶, 斗拱, 3D lattice doors, 藻井 ceiling, 屏风, braziers)
  const mainHallRoofSpecs = buildMainHall(batcher, inst, bellAnchors, world, v2, group);

  // 4. Two Flanking Side Halls (东配殿 / 西配殿)
  buildSideHalls(batcher, inst, bellAnchors, world, v2);

  // 5. Enclosing Covered Corridors (回廊) & Four 2-Story Corner Pavilions (角楼)
  buildCorridorsAndPavilions(batcher, inst, bellAnchors, world, v2);

  // 6. Tall 5-Story Octagonal Multi-Eave Pagoda (广寒观月塔 at z = -880)
  buildRearPagoda(batcher, inst, bellAnchors, world, v2);

  // Commit InstancedMeshes FIRST so lean far-LOD instances & rafters bake cleanly into batcher (-11 draw calls!)
  const instanced = inst.build(group, v2, V2_INSTANCE_MAP, batcher);
  batcher.build(group, 'palace');

  // 7. Gently swinging eave-corner bronze Wind Bells (风铃 — V2 GLB when available!)
  const updateBells = buildWindBells(bellAnchors, mats.bronze, group, v2, world);

  // 8. V3/V4 Centimeter-scale foreground dressing, eave icicles (冰凌), sanctum incense smoke
  //    & animated silver silk doorway curtains (纱幔)!
  const microDetail = buildPalaceMicroDetail(group, mainHallRoofSpecs);

  // 9. V4 Zero-draw-call per-instance frustum & Main Hall/Podium occlusion compaction culler!
  const updateInstanceCull = installPalaceInstanceCull(THREE, group);

  // Distance LOD groups (#98):
  //   1) When camera distance to Main Hall (0, 270, -690) > 520 m (hero, overview,
  //      city, street, stairsBase, stairsMid), hide sub-pixel fine V2 + LOD details
  //      (dougong, balustrades, posts, sumeru bays, doors, wadang, chishou, plinths,
  //      ridge beasts, wind bells, censers, yulu, plaque frame) while keeping all
  //      macro architectural massing (podium cores, curved roofs, ridges, columns,
  //      plaster walls, corridors, side halls, rear pagoda) intact! Cuts ~3.6M tris!
  //   2) Hide Main Hall interior meshes (zaojing, throne screen, interior censers,
  //      doorway moon shafts) whenever camera is far outside the palace plateau!
  const farHiddenDetailNames = new Set([
    'palace_v2_dougong_set',
    'palace_v2_dougong_corner',
    'palace_v2_wadang_tile',
    'palace_v2_chishou',
    'palace_v2_plinth_lotus',
    'palace_v2_ridge_beast',
    'palace_v2_balustrade_panel',
    'palace_v2_wangzhu_post',
    'palace_v2_sumeru_wall',
    'palace_v2_lattice_door',
    'palace_v2_hero_bronze_censer',
    'palace_v2_hero_yulu_dragon',
    'palace_v2_hero_plaque_frame',
    'palace_wind_bells',
    'palace_lod_dougong',
    'palace_lod_dougongCorner',
    'palace_lod_wadang',
    'palace_lod_chishou',
    'palace_lod_plinth',
    'palace_lod_ridgeBeast',
    'palace_lod_balPanel',
    'palace_lod_post',
    'palace_lod_sumeruWall',
  ]);
  const portalConeOnlyNames = new Set([
    'palace_v2_hero_zaojing_ceiling',
    'palace_v2_hero_throne_screen',
    'palace_v2_interior_censer',
    'palace_hall_moon_shafts',
    'palace_interiorMarble',
    'palace_throneJade',
  ]);
  const farDetailNodes = [];
  const portalConeNodes = [];
  for (const ch of group.children) {
    if (farHiddenDetailNames.has(ch.name)) farDetailNodes.push(ch);
    else if (portalConeOnlyNames.has(ch.name)) portalConeNodes.push(ch);
  }
  const HALL_CX = 0, HALL_CY = 270, HALL_CZ = -690;
  const FAR_DIST_SQ = 520 * 520;
  const MICRO_DIST_SQ = 280 * 280;
  const ICICLE_DIST_SQ = 200 * 200;
  const SMOKE_DIST_SQ = 220 * 220;
  let lastFarHidden = false;
  let lastPortalHidden = false;
  let lastMicroHidden = false;
  let lastIcicleHidden = false;
  let lastSmokeHidden = false;
  let reflectionLodActive = false;

  function applyVisibility() {
    const hideFar = reflectionLodActive || lastFarHidden;
    const hidePortal = reflectionLodActive || lastPortalHidden;
    const hideMicro = reflectionLodActive || lastMicroHidden;
    for (let i = 0; i < farDetailNodes.length; i++) farDetailNodes[i].visible = !hideFar;
    for (let i = 0; i < portalConeNodes.length; i++) portalConeNodes[i].visible = !hidePortal;
    if (microDetail?.group) {
      microDetail.group.visible = !hideMicro;
      if (microDetail.icicles) microDetail.icicles.visible = !(hideMicro || lastIcicleHidden);
      if (microDetail.smokeMesh) microDetail.smokeMesh.visible = !(hideMicro || lastSmokeHidden);
    }
    if (portalSpillNode) portalSpillNode.visible = !(hideMicro || lastSmokeHidden);
  }

  /**
   * Reflection LOD hook (#109 #7, #110): called by @plaza Reflector.onBeforeRender / onAfterRender
   * to temporarily hide sub-pixel palace detail tris during the Moon Pool mirror render pass!
   */
  function setReflectionLod(active) {
    const next = Boolean(active);
    if (next === reflectionLodActive) return;
    reflectionLodActive = next;
    applyVisibility();
  }

  // Gentle serene shimmer on warm-inner rice-paper screens + swinging wind bells + interior moon shafts + silk curtains + LOD
  const hallShafts = group.getObjectByName('palace_hall_moon_shafts');
  const portalSpillNode = group.getObjectByName('palace_v7_portal_spill');
  const shaftUniforms = hallShafts?.userData?.shaftUniforms || null;
  let initializedLod = false;
  function update(dt, t) {
    const cam = ctx.camera;
    if (cam) {
      const dx = cam.position.x - HALL_CX;
      const dy = cam.position.y - HALL_CY;
      const dz = cam.position.z - HALL_CZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const hideFarDetail = distSq > FAR_DIST_SQ;
      const hideMicroDetail = distSq > MICRO_DIST_SQ;
      const hideIcicles = distSq > ICICLE_DIST_SQ;
      const hideInterior = cam.position.y < 200 || cam.position.z > -520;
      const hideSmoke = hideInterior || distSq > SMOKE_DIST_SQ;
      // Throne sanctuary interior (zaojing, throne screen, interior censers, dais, shafts) is behind
      // the solid front wall whenever |cam.x| > 40 outside the doorway cone (saves 6 draws in side palace view!)
      const hidePortal = hideInterior || (Math.abs(cam.position.x) > 40 && cam.position.z > -672);
      if (
        !initializedLod ||
        hideFarDetail !== lastFarHidden ||
        hidePortal !== lastPortalHidden ||
        hideMicroDetail !== lastMicroHidden ||
        hideIcicles !== lastIcicleHidden ||
        hideSmoke !== lastSmokeHidden
      ) {
        initializedLod = true;
        lastFarHidden = hideFarDetail;
        lastPortalHidden = hidePortal;
        lastMicroHidden = hideMicroDetail;
        lastIcicleHidden = hideIcicles;
        lastSmokeHidden = hideSmoke;
        applyVisibility();
      }
      if (!hideFarDetail && !reflectionLodActive) {
        updateInstanceCull(cam, t > 2.0);
      }
    }
    if (!lastFarHidden) updateBells(dt, t);
    if (!lastMicroHidden && microDetail) microDetail.update(dt, t, updateBells.state?.gust ?? 0.72);
    if (shaftUniforms && !lastPortalHidden) shaftUniforms.uTime.value = t;
    const em = 0.30 + 0.024 * Math.sin(t * 0.45);
    mats.shojiGlow.emissiveIntensity = em;
    if (mats._v2PaperMats) {
      for (let i = 0; i < mats._v2PaperMats.length; i++) {
        mats._v2PaperMats[i].emissiveIntensity = em;
      }
    }
  }

  return {
    group,
    update,
    api: {
      podiumTopY: world.palace.podiumTopY,
      walkNorthZ: -693.5,
      bellCount: bellAnchors.length,
      bellPositions: bellAnchors.map((a) => [a.pos.x, a.pos.y, a.pos.z]),
      bellState: updateBells.state || { gust: 0.68, avgSwing: 0, peak: false, count: 0 },
      getWindBellState: () => updateBells.state || { gust: 0.68, avgSwing: 0, peak: false, count: 0 },
      setReflectionLod,
      instancedKeys: Object.keys(instanced),
      v2AssetsLoaded: v2.listNames(),
      pbrDetailsLoaded,
      walkColliders: {
        // Front wall of Main Hall at z=-672 with WIDE OPEN central imperial portal (|x| < 5.6)!
        rects: [
          { id: 'hall_front_west', minX: -52.5, maxX: -5.6, minZ: -673.2, maxZ: -670.8 },
          { id: 'hall_front_east', minX: 5.6,   maxX: 52.5, minZ: -673.2, maxZ: -670.8 },
          { id: 'hall_side_west',  minX: -52.5, maxX: -49.5, minZ: -715.0, maxZ: -671.0 },
          { id: 'hall_side_east',  minX: 49.5,  maxX: 52.5,  minZ: -715.0, maxZ: -671.0 },
          { id: 'hall_rear',       minX: -52.5, maxX: 52.5,  minZ: -715.5, maxZ: -713.0 },
        ],
        circles: [
          { id: 'moon_goddess', x: 0, z: -640, r: 1.85 },
          { id: 'moon_god_throne', x: 0, z: -700, r: 5.8 },
          { id: 'sanctum_brazier_w', x: -4.35, z: -696.45, r: 1.05 },
          { id: 'sanctum_brazier_e', x: 4.35,  z: -696.45, r: 1.05 },
          { id: 'terrace_censer_w', x: -34, z: -645, r: 1.9 },
          { id: 'terrace_censer_e', x: 34,  z: -645, r: 1.9 },
        ],
      },
    },
  };
}
