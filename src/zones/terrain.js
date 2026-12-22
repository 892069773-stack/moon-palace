// OWNER: @env — Sculpted basalt cliffs, mountain plateau, rock-spine causeway over twin chasms,
// carved cliff niches, frozen moonlit ice cascade, 云海 sea of clouds, frost-dusted gnarled pines,
// terraced sacred north peak with lone shrine/stele, and ink-wash distant mountain ranges.
// Contract: export async function build(ctx) -> { group, update(dt,t), api }

import { createTriplanarRockMaterial } from './terrain/rockMaterial.js';
import { createLandscapeMeshes } from './terrain/landscape.js';
import { createBasaltCliffs } from './terrain/cliffs.js';
import { createTerrainDetails } from './terrain/details.js';
import { createFarMountainRanges } from './terrain/farRanges.js';
import { createCloudSea } from './terrain/cloudSea.js';
import { createMountainPines } from './terrain/pines.js';
import { createNorthPeakShrine } from './terrain/northShrine.js';
import { getTerrainHeight } from './terrain/noise.js';
import { publicUrl } from '../config/publicUrl.js';

// Safe zero-404-spam optional image texture loader for V2/V3 terrain & Poly Haven CC0 PBR maps
async function loadOptionalTerrainTexture(THREE, url, isSRGB, maxAniso, repeat = false) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!ctype.startsWith('image/')) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });
    URL.revokeObjectURL(objUrl);
    const tex = new THREE.Texture(img);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    const wrap = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    tex.anisotropy = maxAniso;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

export async function build(ctx) {
  const { THREE, world, assets, renderer } = ctx;
  const g = new THREE.Group();
  g.name = 'terrain';

  const lightDir = world.moon.dir.clone().normalize();
  const visualDir = (world.moon.visualDir || world.moon.dir).clone().normalize();
  const maxAniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);

  // Preload ALL V2 Blender baked-PBR env GLBs + near-terrain macro maps + V3 Poly Haven CC0 cliff/moss scans
  const [
    bakedNormal, bakedOrm, bakedAlbedo,
    cliffDiff, cliffNor, cliffRough,
    mossDiff, mossNor, mossRough,
  ] = await Promise.all([
    loadOptionalTerrainTexture(THREE, publicUrl('/assets/env/terrain_4k_normal.png'), false, maxAniso, false),
    loadOptionalTerrainTexture(THREE, publicUrl('/assets/env/terrain_4k_orm.png'), false, maxAniso, false),
    loadOptionalTerrainTexture(THREE, publicUrl('/assets/env/terrain_4k_albedo.png'), true, maxAniso, false),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/cliff/diff.webp'), true, maxAniso, true),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/cliff/nor.webp'), false, maxAniso, true),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/cliff/rough.webp'), false, maxAniso, true),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/moss_rock/diff.webp'), true, maxAniso, true),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/moss_rock/nor.webp'), false, maxAniso, true),
    loadOptionalTerrainTexture(THREE, publicUrl('/textures/pbr/moss_rock/rough.webp'), false, maxAniso, true),
    assets?.preload?.([
      'env/basalt_column_cluster',
      'env/cliff_ledge',
      'env/basalt_boulder',
      'env/carved_cliff_niche',
      'env/pine_welcoming',
      'env/pine_crag',
      'env/pine_bonsai',
      'env/north_shrine',
    ]),
  ]);

  const bakedMaps = (bakedNormal && bakedOrm && bakedAlbedo)
    ? { normal: bakedNormal, orm: bakedOrm, albedo: bakedAlbedo }
    : null;
  const scanMaps = (cliffDiff && cliffNor && cliffRough && mossDiff && mossNor && mossRough)
    ? {
        cliff: { diff: cliffDiff, nor: cliffNor, rough: cliffRough },
        moss: { diff: mossDiff, nor: mossNor, rough: mossRough },
      }
    : null;

  // Shared dark volcanic basalt material (V3/V4 Poly Haven CC0 real-scan triplanar + near-terrain macro maps + rim)
  const rockMat = createTriplanarRockMaterial(THREE, {
    baseColor: 0x10141c,
    roughness: 0.86,
    metalness: 0.05,
    flatShading: false,
    bakedMaps,
    scanMaps,
    moonDir: lightDir,
  });
  const cliffMat = createTriplanarRockMaterial(THREE, {
    baseColor: 0x121620,
    roughness: 0.72,
    metalness: 0.08,
    flatShading: true,
    scanMaps,
    moonDir: lightDir,
  });

  // 1) Continuous sculpted mountain massif, rock-spine causeway, twin chasms & valley floor (2 calls)
  const landscape = createLandscapeMeshes(THREE, rockMat);
  g.add(landscape.group);

  // 2) Sharp hexagonal columnar-joint basalt cliffs, stratified ledges & boulders (3 calls via V2 GLBs)
  const cliffs = createBasaltCliffs(THREE, cliffMat, assets);
  g.add(cliffs.group);

  // 3) Monumental plateau cliff carved niches/reliefs (V2 GLB) + frozen moonlit ice cascade (2 calls)
  const details = createTerrainDetails(THREE, cliffMat, lightDir, assets);
  g.add(details.group);

  // 4) Layered Chinese ink-wash distant mountain silhouettes (4 calls)
  const farRanges = createFarMountainRanges(THREE, visualDir);
  g.add(farRanges.group);

  // 5) V4 3-Layer Animated Valley & Chasm Sea of Clouds (云海, 3 calls, eclipse-reactive!)
  const cloudSea = createCloudSea(THREE, lightDir, visualDir);
  g.add(cloudSea.group);

  // 6) Huangshan 迎客松 gnarled mountain pines (V2 GLBs: baked bark + alpha-tested botanical pine-needle cards!)
  const pines = createMountainPines(THREE, assets);
  g.add(pines.group);

  // 7) Terraced Sacred North Peak + sculpted lone Tang shrine & ancient moon stele (V2 GLB)
  const northShrine = createNorthPeakShrine(THREE, assets);
  g.add(northShrine.group);

  // Ensure static 4K shadow maps refresh once V2 Blender cliff/niche meshes mount
  ctx.requestShadowUpdate?.(2);

  // Occlusion-aware terrain visibility LOD:
  // (a) On plateau facing north (plaza/palace/goddessFace/moon): chasm basalt columns, ledges,
  //     chasm boulders, carved stair-gorge niches, east waterfall & chasm clouds sit strictly behind
  //     the cliff rim and out of sight (~1.05M tris saved!).
  // (b) Inside enclosed Lower City street tunnel (?view=street): overhead canopies & north wall
  //     occlude cliff props, pines, north shrine & cloud sea (~1.25M tris & 16 calls saved!).
  const _camDir = new THREE.Vector3();

  return {
    group: g,
    update(dt, t) {
      cloudSea.update(t);
      const cam = ctx.camera;
      if (cam && !ctx.renderer?.shadowMap?.needsUpdate) {
        const p = cam.position;
        cam.getWorldDirection(_camDir);
        const plateauLookingNorth = p.y > 215 && p.z < -305 && _camDir.z < -0.22;
        const insideStreetTunnel = p.y < 14 && Math.abs(p.x) < 22 && p.z >= 195 && p.z <= 318;

        const hideChasm = plateauLookingNorth || insideStreetTunnel;
        cliffs.chasmGroup.visible = !hideChasm;
        details.group.visible = !hideChasm;
        cloudSea.chasmMesh.visible = !hideChasm;
        // Hide valley sea of clouds when looking north on plateau or deep inside street tunnel
        cloudSea.valleyMesh.visible = !plateauLookingNorth && !insideStreetTunnel;

        cliffs.rimGroup.visible = !insideStreetTunnel;
        cloudSea.outerMesh.visible = !insideStreetTunnel;
        pines.group.visible = !insideStreetTunnel;
        northShrine.group.visible = !insideStreetTunnel;
      }
    },
    api: {
      heightAt: getTerrainHeight,
      setEclipseFactor(f) {
        const v = Math.max(0, Math.min(1, Number(f) || 0));
        cloudSea.setEclipse(v);
        farRanges.setEclipse(v);
        if (rockMat.userData?.v4Uniforms) rockMat.userData.v4Uniforms.uEclipse.value = v;
        if (cliffMat.userData?.v4Uniforms) cliffMat.userData.v4Uniforms.uEclipse.value = v;
      },
    },
  };
}
