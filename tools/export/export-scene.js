/**
 * Live Three.js Scene -> GLB + Sidecar Metadata Exporter
 * =======================================================
 * Evaluate in the running page (http://127.0.0.1:5173) via Chrome DevTools:
 *
 *   (await import('/tools/export/export-scene.js')).exportScene()
 *
 * Or trigger automatically on import:
 *   await import('/tools/export/export-scene.js?autorun=1')
 *
 * Outputs (via Vite dev middleware POST /__export):
 *   - exports/scene.glb        Binary glTF 2.0 (onlyVisible, EXT_mesh_gpu_instancing,
 *                              ShaderMaterial baked to MeshStandardMaterial fallback)
 *   - exports/scene.meta.json  Views, moon lightDir + visualDir, palette, lights,
 *                              world layout boxes, and per-mesh / per-material PBR tags
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const CORE_TAGS = [
  'stone',
  'marble',
  'roof',
  'lacquer',
  'lanternCold',
  'lanternWarm',
  'moon',
  'cloak',
];

function hexStr(colorLike, fallback = '#808080') {
  if (colorLike == null) return fallback;
  if (colorLike instanceof THREE.Color) {
    const c = colorLike.clone();
    c.r = Math.max(0, Math.min(1, c.r));
    c.g = Math.max(0, Math.min(1, c.g));
    c.b = Math.max(0, Math.min(1, c.b));
    return '#' + c.getHexString();
  }
  if (typeof colorLike === 'number') return '#' + new THREE.Color(colorLike).getHexString();
  if (typeof colorLike === 'string') return colorLike.startsWith('#') ? colorLike : '#' + colorLike;
  return fallback;
}

function toColor(val) {
  if (!val) return null;
  if (val instanceof THREE.Color) return val.clone();
  if (val instanceof THREE.Vector3) return new THREE.Color(val.x, val.y, val.z);
  if (val instanceof THREE.Vector4) return new THREE.Color(val.x, val.y, val.z);
  if (typeof val === 'number' || typeof val === 'string') {
    let glbBuffer = null;
  let sidecar = null;
  let metaJson = '';

  try {
      return new THREE.Color(val);
    } catch {
      return null;
    }
  }
  if (Array.isArray(val) && val.length >= 3) {
    return new THREE.Color(val[0], val[1], val[2]);
  }
  return null;
}

function toSrgb(c) {
  const out = { r: 0, g: 0, b: 0 };
  if (c instanceof THREE.Color) {
    c.getRGB(out, THREE.SRGBColorSpace);
  }
  return out;
}

function luminance(c) {
  const s = toSrgb(c);
  return 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b;
}

function getZoneName(obj, scene) {
  let cur = obj;
  while (cur && cur.parent && cur.parent !== scene) {
    cur = cur.parent;
  }
  return (cur && cur.name) || 'root';
}

function getHierarchyNames(obj, scene) {
  const parts = [];
  let cur = obj;
  while (cur && cur !== scene) {
    if (cur.name) parts.push(cur.name);
    cur = cur.parent;
  }
  return parts.join('/').toLowerCase();
}

function isExportableTexture(tex) {
  if (!tex || !tex.isTexture) return false;
  if (tex.isRenderTargetTexture || tex.isDepthTexture || tex.isCubeTexture) return false;
  if (tex.isDataTexture) {
    // GLTFExporter can only reliably serialize unsigned byte RGBA/RGB textures via canvas
    if (tex.type !== THREE.UnsignedByteType) return false;
  }
  const img = tex.image;
  if (!img) return false;
  const w = img.width || img.videoWidth || 0;
  const h = img.height || img.videoHeight || 0;
  return w > 0 && h > 0;
}

/**
 * Extract color / emissive / roughness / map from a ShaderMaterial's uniforms
 * and produce a GLTFExporter-compatible MeshStandardMaterial fallback.
 */
function bakeShaderMaterialFallback(mat, hintName = '') {
  const u = mat.uniforms || {};

  const pickColor = (keys) => {
    for (const k of keys) {
      if (u[k] && u[k].value !== undefined) {
        const c = toColor(u[k].value);
        if (c) return c;
      }
    }
    return null;
  };

  const pickNumber = (keys, fallback) => {
    for (const k of keys) {
      if (u[k] && typeof u[k].value === 'number' && Number.isFinite(u[k].value)) {
        return u[k].value;
      }
    }
    return fallback;
  };

  const pickTexture = (keys) => {
    for (const k of keys) {
      if (u[k] && isExportableTexture(u[k].value)) return u[k].value;
    }
    return null;
  };

  const baseColor =
    pickColor([
      'uColor', 'color', 'uBaseColor', 'baseColor', 'uDiffuse', 'diffuse',
      'uTint', 'tint', 'uColorA', 'uColor1', 'uCoreColor', 'uColdCore', 'uColdEdge', 'uWarmCore',
      'uTopColor', 'uWaterColor', 'uStoneColor', 'uGroundColor', 'uAlbedo', 'uWarmColor', 'uColdColor',
    ]) || new THREE.Color(0x7c8492);

  const emissiveColor =
    pickColor([
      'uEmissive', 'emissive', 'uGlowColor', 'glowColor', 'uFlameColor', 'uCoreColor',
      'uColdCore', 'uWarmCore', 'uMoonColor', 'uLightColor', 'uAuraColor', 'uBeamColor', 'uRimColor',
    ]) || new THREE.Color(0x000000);

  let emissiveIntensity = pickNumber(
    ['uEmissiveIntensity', 'emissiveIntensity', 'uGlow', 'uGlowIntensity', 'uStrength'],
    emissiveColor.getHex() !== 0 ? 1.5 : 0.0
  );

  // If the shader looks like a moon or lantern glow with only uColor and no explicit emissive
  const low = `${hintName} ${mat.name || ''}`.toLowerCase();
  if (
    emissiveColor.getHex() === 0 &&
    (/moon|lantern|flame|fire|glow|aura|blossom|paper|screen/.test(low) ||
      mat.blending === THREE.AdditiveBlending)
  ) {
    emissiveColor.copy(baseColor);
    emissiveIntensity = Math.max(emissiveIntensity, 2.0);
  }

  const roughness = THREE.MathUtils.clamp(pickNumber(['uRoughness', 'roughness'], 0.8), 0.04, 1.0);
  const metalness = THREE.MathUtils.clamp(pickNumber(['uMetalness', 'metalness'], 0.0), 0.0, 1.0);
  const opacity = THREE.MathUtils.clamp(pickNumber(['uOpacity', 'opacity', 'uAlpha'], mat.opacity ?? 1.0), 0.0, 1.0);
  const map = pickTexture(['uMap', 'map', 'uTexture', 'uTex', 'uDiffuseMap', 'tDiffuse']);

  const std = new THREE.MeshStandardMaterial({
    name: mat.name || 'BakedShaderFallback',
    color: baseColor,
    emissive: emissiveColor,
    emissiveIntensity,
    roughness,
    metalness,
    map: map || null,
    opacity,
    transparent: Boolean(mat.transparent || opacity < 0.99),
    side: mat.side,
    vertexColors: Boolean(mat.vertexColors),
  });
  std.userData = { ...(mat.userData || {}), bakedFromShader: true };
  return std;
}

/**
 * Decide whether an object is a real-time sky/FX card/volume (sky dome, halo billboard,
 * additive god-ray cone, cloud card, particle plane) that should be skipped so Cycles
 * replaces it with true physical sky, moon disc, and volumetric fog.
 */
function shouldSkipFxObject(obj, mat, zone, hierName) {
  if (obj.userData?.exportSkip || obj.userData?.isSkyDome || obj.userData?.isGodRay || obj.userData?.isHalo) {
    return 'userData';
  }
  if (obj.isPoints || obj.isSprite || obj.isLine || obj.isLineSegments) {
    return 'nonMesh';
  }
  const low = `${hierName} ${(mat && mat.name) || ''}`.toLowerCase();

  // Never skip the moon disc itself — tag it as 'moon' so Blender knows its reference
  const isMoonDisc =
    zone === 'sky' &&
    (/moon(disc|mesh|sphere|body)?\b/.test(low) || obj === window.__ctx?.registry?.sky?.moonMesh) &&
    !/halo|ring|glow|ray|beam|cloud|mote|star/.test(low);
  if (isMoonDisc) return null;

  // Sky-zone FX objects (sky dome, starfield, cloud bands, halo rings, god rays, osmanthus motes)
  if (zone === 'sky') {
    if (/skydome|skybox|sky_dome|star|halo|ring|cloud|mote|osmanthus|godray|god_ray|beam|ray|fog|mist|atmosphere/.test(low)) {
      return 'skyFx';
    }
    if (mat && (mat.blending === THREE.AdditiveBlending || (mat.transparent && mat.depthWrite === false))) {
      return 'skyTransparentFx';
    }
    // Huge enclosing sphere/box in sky zone (radius > 2000) that isn't the moon is a sky dome
    if (obj.geometry) {
      if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
      const r = (obj.geometry.boundingSphere?.radius || 0) * Math.max(obj.scale.x, obj.scale.y, obj.scale.z);
      if (r > 2000) return 'skyDomeSphere';
    }
  }

  // Terrain / valley mist sheets (transparent ShaderMaterial horizontal planes over valley)
  if (zone === 'terrain' && mat && (mat.isShaderMaterial || mat.isRawShaderMaterial) && mat.transparent) {
    return 'terrainMistPlane';
  }

  // Elsewhere: additive light shafts / god-ray cones / billboard glow sprites / smoke cards / fake light spill decals
  if (mat && mat.blending === THREE.AdditiveBlending && /ray|beam|shaft|halo|aura|glow|smoke|mist|fog|sprite|spill|pool/.test(low)) {
    return 'additiveFx';
  }
  if (/godray|god_ray|moonbeam|lightshaft|light_shaft|moon_shafts|hall_moon_shafts|cloudsea|cloud_sea|spindrift|wind_ribbon|contactao|contact_ao|shadowblob|shadow_blob|fogplane|mistplane|billboard|chimney_smoke|smoke_column|incense_smoke|sanctum_smoke|warm_spill|spill_pool|glow_halo/.test(low)) {
    return 'namedFx';
  }
  // Unnamed transparent ShaderMaterial smoke columns (e.g. plaza incense burner smoke)
  if ((zone === 'plaza' || zone === 'city') && mat && (mat.isShaderMaterial || mat.isRawShaderMaterial) && mat.transparent && !/water|pool|lantern|flame|fire|blossom/.test(low)) {
    return 'transparentShaderFx';
  }

  return null;
}

/**
 * Classify a mesh + material into one of the semantic poster material tags:
 *   stone | marble | roof | lacquer | lanternCold | lanternWarm | moon | cloak
 * plus an optional fine-grained `subtag` (terrain, stair, petrified, water, foliage, metal, paper, wood, deity, city).
 */
function classifyMaterial(obj, mat, zone, hierName, ctx) {
  const low = `${hierName} ${mat.name || ''}`.toLowerCase();
  let customKey = '';
  let glbBuffer = null;
  let sidecar = null;
  let metaJson = '';

  try {
    if (typeof mat.customProgramCacheKey === 'function') {
      customKey = String(mat.customProgramCacheKey() || '');
    }
  } catch {}

  // 0. V2 onBeforeCompile material calibrations (preserve JS look-dev fixes in Cycles!)
  if (customKey.includes('palace_clean_hanbaiyu')) {
    return { tag: 'marble', subtag: 'cleanHanbaiyu', stripAlbedoMap: true };
  }
  if (customKey.includes('palace_dusty_cinnabar')) {
    return { tag: 'lacquer', subtag: 'dustyCinnabar' };
  }
  if (customKey.includes('stairs_v2_clock_bronze')) {
    return { tag: 'lacquer', subtag: 'bronze' };
  }

  // 1. Explicit tag override (including V2 'dougong' & 'bronze' subtags)
  const explicit = obj.userData?.materialTag || mat.userData?.materialTag;
  const emHexCheck = mat.emissive instanceof THREE.Color ? mat.emissive.getHex() : 0;
  if (explicit === 'lanternWarm' && (/frame|cage|cap|hook|bracket/.test(low) || (emHexCheck === 0 && !mat.isMeshBasicMaterial && !mat.userData?.bakedFromShader))) {
    return { tag: 'lacquer', subtag: 'bronze' };
  }
  if (explicit === 'dougong') {
    return { tag: 'lacquer', subtag: 'dougong' };
  }
  if (explicit === 'bronze') {
    return { tag: 'lacquer', subtag: 'bronze' };
  }
  if (explicit && CORE_TAGS.includes(explicit)) {
    return { tag: explicit, subtag: obj.userData?.materialSubtag || zone };
  }

  // 1a. Warm candlelit city shopfront shoji interiors, roadside shrines & V7 outer-suburb lanterns
  if (zone === 'city' && /suburb_lantern/.test(low)) {
    return { tag: 'lanternWarm', subtag: 'cityLantern' };
  }
  if (zone === 'city' && /shoji|shrine_glow|votive/.test(low)) {
    return { tag: 'lanternWarm', subtag: 'cityShoji' };
  }

  // 1b. V2 Plaza carved stone+bronze lantern bodies (preserve ORM metallic+roughness+normal!)
  if (zone === 'plaza' && /plaza_lantern_v2/.test(low)) {
    return { tag: 'stone', subtag: 'plazaLanternBody' };
  }

  // 1c. V4 Wet cobblestone city streets & forecourt apron (for Cycles puddle-reflection street poster!)
  if (obj.userData?.patina === 'cobble' || /city_cobbles|city_forecourt_apron/.test(low)) {
    return { tag: 'stone', subtag: 'wetStreet' };
  }
  const baseColor = mat.color instanceof THREE.Color ? mat.color.clone() : new THREE.Color(0x808080);
  const emColor = mat.emissive instanceof THREE.Color ? mat.emissive.clone() : new THREE.Color(0x000000);
  const baseSrgb = toSrgb(baseColor);
  const emSrgb = toSrgb(emColor);
  const emIntensity = typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0;
  const isBasic = Boolean(mat.isMeshBasicMaterial);
  const emLum = (0.2126 * emSrgb.r + 0.7152 * emSrgb.g + 0.0722 * emSrgb.b) * Math.max(emIntensity, 0);
  const baseLum = 0.2126 * baseSrgb.r + 0.7152 * baseSrgb.g + 0.0722 * baseSrgb.b;

  // 2. Moon disc
  if (
    obj === ctx?.registry?.sky?.moonMesh ||
    (zone === 'sky' && !/halo|cloud|star|ray|mote/.test(low)) ||
    /\bmoon_?disc\b|\bmoon_?mesh\b|\bmoon_?sphere\b/.test(low)
  ) {
    return { tag: 'moon', subtag: 'moon' };
  }

  // 2b. Palace translucent paper screens (shojiGlow / lattice screens) -> faint cold silver-blue palaceScreen
  if (zone === 'palace' && /shoji|screen|window|paper|lattice/.test(low) && !/throne/.test(low)) {
    return { tag: 'lanternCold', subtag: 'palaceScreen' };
  }

  // 3. Emissive / self-lit surfaces -> lanternWarm vs lanternCold
  // Exclude structural architecture (which often uses small fake-bounce emissive in Three.js)
  // and building walls with emissiveMap (handled as stone/cityWall with preserved emissiveMap).
  const hasEmMap = isExportableTexture(mat.emissiveMap);
  const isStructuralNonBulb =
    /_walls?\b|_caps?\b|_posts?\b|_frames?\b|_poles?\b|_pillars?\b|_base\b|_roofs?\b|_trim\b|lacquer|dougong|column|bracket|timber|plaster|marble|podium|rafter|courtyard|plinth|chishou|ridge|wadang|tile|stone|cliff|terrain/.test(low);
  const isRealEmitter = emLum > 0.14 || isBasic || Boolean(mat.userData?.bakedFromShader);
  const glowSrgb = !hasEmMap && !isStructuralNonBulb && (emLum > 0.18 ? emSrgb : isBasic && baseLum > 0.45 ? baseSrgb : null);
  const namedGlow = !hasEmMap && !isStructuralNonBulb && isRealEmitter && /lantern|flame|fire|glow|lamp|wick|ember|blossom|aura/.test(low);
  if (glowSrgb || namedGlow) {
    const c = glowSrgb || (emColor.getHex() !== 0 ? emSrgb : baseSrgb);
    const isWarm = c.r > c.b * 1.25 && c.r > 0.45 && c.g > c.b * 0.9;
    const isCold = c.b >= c.r * 0.9 || /cold|moon|plaza|jade|blossom|aura|ice/.test(low);
    if (isWarm || (/warm|amber|city|bearer|orange/.test(low) && !isCold)) {
      return { tag: 'lanternWarm', subtag: zone === 'bearers' ? 'bearerLantern' : 'cityLantern' };
    }
    if (/screen|window|paper|shoji/.test(low) && zone === 'palace') {
      return { tag: 'lanternCold', subtag: 'palaceScreen' };
    }
    if (/blossom|flower|osmanthus/.test(low)) {
      return { tag: 'lanternCold', subtag: 'osmanthusBlossom' };
    }
    if (zone === 'deities' && mat.transparent && (mat.opacity ?? 1) < 0.9) {
      return { tag: 'lanternCold', subtag: 'deityAura' };
    }
    return { tag: 'lanternCold', subtag: zone === 'plaza' ? 'plazaLantern' : zone };
  }

  // 4. Water (reflecting pool / canal) vs frozen mountain waterfall cascade / eave icicles / frost
  const isWaterStruct = /quay|cobble|coping|curb|rim|bridge|wall|marble|pillar|post/.test(low);
  const isPalePoolCoping = zone === 'plaza' && /pool/.test(low) && !mat.userData?.bakedFromShader && baseLum > 0.65;
  if (/cascade|waterfall|icicle|micro_frost|hoarfrost/.test(low) && !isWaterStruct) {
    return { tag: 'marble', subtag: 'iceCascade' };
  }
  if (/water|pool|canal|pond|mirror/.test(low) && !isWaterStruct && !isPalePoolCoping) {
    return { tag: 'stone', subtag: 'water' };
  }
  if (isPalePoolCoping) {
    return { tag: 'marble', subtag: 'plazaTrim' };
  }
  // Crystal/glass elements (e.g. hourglass bulbs)
  if (/crystal|glass|bulb/.test(low) && mat.transparent) {
    return { tag: 'marble', subtag: 'glass' };
  }

  // 4b. Petrified climbers (check BEFORE cloak so petrified robes stay calcified stone!)
  if (zone === 'petrified' || /petrif|climber/.test(low)) {
    return { tag: 'stone', subtag: 'petrified' };
  }

  // 5. Cloaks / cloth / canopies / robes / ribbons / curtains / bearers / deities
  if (/cloak|robe|hood|cloth|canopy|awning|banner|laundry|ribbon|silk|garment|sleeve|drape|curtain/.test(low)) {
    const sub = zone === 'deities' ? 'deityRobe' : zone === 'city' ? 'cityCanopy' : zone === 'palace' ? 'palaceCurtain' : 'cloak';
    return { tag: 'cloak', subtag: sub };
  }
  if (zone === 'bearers') {
    return { tag: 'cloak', subtag: 'bearerCloak' };
  }
  if (zone === 'deities') {
    if (/throne|pedestal|seat|base/.test(low)) return { tag: 'marble', subtag: 'throne' };
    return { tag: 'cloak', subtag: 'deityRobe' };
  }

  // 6. Roof tiles / eaves / ridges
  if (/roof|tile|eave|ridge|chiwen|finial|pagoda_roof|shingle/.test(low)) {
    return { tag: 'roof', subtag: zone === 'city' ? 'cityRoof' : 'palaceRoof' };
  }

  // 7. Lacquer / cinnabar columns / brackets / beams / woodwork
  if (/dougong|bracket/.test(low)) {
    return { tag: 'lacquer', subtag: 'dougong' };
  }
  if (/lacquer|cinnabar|column|pillar|beam|lintel|rafter|corridor_col|door/.test(low)) {
    return { tag: 'lacquer', subtag: zone };
  }
  // sRGB color match for cinnabar lacquer (#5a1414 -> r=0.353, g=0.078, b=0.078)
  if (baseSrgb.r > 0.22 && baseSrgb.r > baseSrgb.g * 1.7 && baseSrgb.r > baseSrgb.b * 1.7) {
    return { tag: 'lacquer', subtag: zone };
  }

  // 8. Marble / jade-white podium / balustrades / dragon ramp
  if (/marble|jade|podium|sumeru|xumi|balustrade|railing|ramp|dragon|yulu|rabbit|mortar/.test(low)) {
    return { tag: 'marble', subtag: zone };
  }

  // 9. Bronze / metal props (incense burner, axe, wind bells, minute clock bronze frame/gimbal)
  if (/bronze|burner|censer|bell|axe|metal|iron|copper|gold|crown|hairpin/.test(low) || (/clock/.test(low) && !/stone|base|glass|bulb|sand|water/.test(low))) {
    return { tag: 'lacquer', subtag: 'bronze' };
  }

  // 10. Osmanthus tree & cliff-ledge pines (迎客松) bark / foliage
  if (/tree|trunk|branch|bough|bark|foliage|leaf|leaves|pine|needle|osmanthus|guishu/.test(low)) {
    return { tag: 'roof', subtag: 'foliage' };
  }
  // Sacred peak shrine / stele in terrain zone -> weathered marble/stone monument (not dark basalt!)
  if (zone === 'terrain' && /shrine|stele|monument|altar|pavilion/.test(low)) {
    return { tag: 'stone', subtag: 'gate' };
  }

  // 11. Zone + sRGB luminance fallbacks
  if (zone === 'palace') {
    if (baseLum > 0.65) return { tag: 'marble', subtag: 'palacePodium' };
    if (baseLum < 0.26) return { tag: 'roof', subtag: 'palaceRoof' };
    return { tag: 'marble', subtag: 'palaceTrim' };
  }

  if (zone === 'petrified' || /petrif|statue|climber|figure/.test(low)) {
    return { tag: 'stone', subtag: 'petrified' };
  }

  if (zone === 'stairs') {
    if (/guardian|lion|suanni/.test(low)) return { tag: 'stone', subtag: 'guardian' };
    if (/gate|paifang|arch/.test(low)) return { tag: 'stone', subtag: 'gate' };
    return { tag: 'stone', subtag: 'stair' };
  }

  if (zone === 'plaza') {
    if (baseLum > 0.68) return { tag: 'marble', subtag: 'plazaTrim' };
    return { tag: 'stone', subtag: 'plaza' };
  }

  if (zone === 'terrain') {
    return { tag: 'stone', subtag: 'terrain' };
  }

  if (zone === 'city') {
    if (baseLum < 0.20) return { tag: 'roof', subtag: 'cityBuilding' };
    return { tag: 'stone', subtag: 'cityWall' };
  }

  // Final color-only fallback
  if (baseLum > 0.72) return { tag: 'marble', subtag: zone };
  if (baseLum < 0.18) return { tag: 'roof', subtag: zone };
  return { tag: 'stone', subtag: zone };
}

/**
 * Ensure a standard/basic/phong/lambert material is clean and safe for GLTFExporter,
 * stripping non-exportable maps (e.g., Float DataTextures or RenderTarget textures).
 */
function cloneCleanExportMaterial(mat, exportName, bakedFromShader) {
  let out;
  if (mat.isShaderMaterial || mat.isRawShaderMaterial) {
    out = bakeShaderMaterialFallback(mat, exportName);
    out.name = exportName;
    return out;
  }

  if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
    out = new THREE.MeshStandardMaterial({
      name: exportName,
      color: mat.color ? mat.color.clone() : new THREE.Color(0x808080),
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: mat.emissiveIntensity ?? 1.0,
      roughness: mat.roughness ?? 0.8,
      metalness: mat.metalness ?? 0.0,
      opacity: mat.opacity ?? 1.0,
      transparent: Boolean(mat.transparent),
      alphaTest: mat.alphaTest ?? 0,
      side: mat.side,
      vertexColors: Boolean(mat.vertexColors),
      map: isExportableTexture(mat.map) ? mat.map : null,
      normalMap: isExportableTexture(mat.normalMap) ? mat.normalMap : null,
      roughnessMap: isExportableTexture(mat.roughnessMap) ? mat.roughnessMap : null,
      metalnessMap: isExportableTexture(mat.metalnessMap) ? mat.metalnessMap : null,
      aoMap: isExportableTexture(mat.aoMap) ? mat.aoMap : null,
      emissiveMap: isExportableTexture(mat.emissiveMap) ? mat.emissiveMap : null,
    });
  } else {
    // MeshBasicMaterial / MeshLambertMaterial / MeshPhongMaterial / MeshToonMaterial
    const baseCol = mat.color ? mat.color.clone() : new THREE.Color(0x808080);
    const emCol = mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000);
    const isBasic = Boolean(mat.isMeshBasicMaterial);
    out = new THREE.MeshStandardMaterial({
      name: exportName,
      color: baseCol,
      emissive: isBasic && emCol.getHex() === 0 ? baseCol.clone() : emCol,
      emissiveIntensity: isBasic ? 1.5 : (mat.emissiveIntensity ?? 1.0),
      roughness: 0.75,
      metalness: 0.0,
      opacity: mat.opacity ?? 1.0,
      transparent: Boolean(mat.transparent),
      alphaTest: mat.alphaTest ?? 0,
      side: mat.side,
      vertexColors: Boolean(mat.vertexColors),
      map: isExportableTexture(mat.map) ? mat.map : null,
    });
  }
  out.userData = { ...(mat.userData || {}), bakedFromShader: Boolean(bakedFromShader) };
  return out;
}

async function postExport(filename, body, contentType) {
  // Stream large binary ArrayBuffers in 4 MB chunks so headless Chrome never hits
  // >64 MB single-IPC fetch throttling while WebGL RAF is active.
  if (body instanceof ArrayBuffer && body.byteLength > 4 * 1024 * 1024) {
    const CHUNK = 4 * 1024 * 1024;
    const total = body.byteLength;
    const nChunks = Math.ceil(total / CHUNK);
    let lastRes = null;
    for (let offset = 0, ci = 1; offset < total; offset += CHUNK, ci++) {
      const ct0 = performance.now();
      const end = Math.min(offset + CHUNK, total);
      const slice = body.slice(offset, end);
      const append = offset > 0 ? '&append=1' : '';
      const res = await fetch(`/__export?name=${encodeURIComponent(filename)}${append}`, {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'X-Export-Name': filename,
        },
        body: slice,
      });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(`POST /__export?name=${filename}${append} failed (${res.status}): ${text}`);
      }
      lastRes = JSON.parse(text);
      if (ci === 1 || ci === nChunks || ci % 5 === 0) {
        console.log(`[export-scene] chunk ${ci}/${nChunks} (${(end / 1048576).toFixed(1)}/${(total / 1048576).toFixed(1)} MB) in ${Math.round(performance.now() - ct0)}ms`);
      }
    }
    return { ...(lastRes || {}), bytes: total };
  }

  const res = await fetch(`/__export?name=${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      'X-Export-Name': filename,
    },
    body,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`POST /__export?name=${filename} failed (${res.status}): ${text}`);
  }
  return JSON.parse(text);
}

/**
 * Export the current live Three.js scene (`window.__scene` & `window.__ctx`)
 * to `exports/<glbName>` and `exports/<metaName>`.
 */
export async function exportScene(options = {}) {
  const {
    glbName = 'scene.glb',
    metaName = 'scene.meta.json',
    onlyVisible = true,
    maxTextureSize = 1024,
    includeTextures = true,
    stopLoop = false,
    keepCityLanterns = false,
  } = options;

  const scene = window.__scene;
  const ctx = window.__ctx;
  if (!scene || !ctx) {
    throw new Error('Live scene not found (expected window.__scene and window.__ctx).');
  }
  if (stopLoop && ctx.renderer?.setAnimationLoop) {
    ctx.renderer.setAnimationLoop(null);
  }

  const t0 = performance.now();
  scene.updateMatrixWorld(true);

  const restorations = [];
  const attrRestorations = [];
  const cleanedGeometries = new Set();
  const tempMaterialsToDispose = [];
  const materialCache = new Map();
  const materialsMeta = {};
  const meshesMeta = {};
  const lightsMeta = [];
  const tagCounts = {};
  let matCounter = 0;
  let meshCounter = 0;
  let totalMeshes = 0;
  let instancedMeshes = 0;
  let totalInstances = 0;
  let bakedShaderMaterials = 0;
  let skippedFxObjects = 0;

  const worldPos = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const bbox = new THREE.Box3();
  const bboxCenter = new THREE.Vector3();

  // Helper to get or create a deduplicated tagged export material
  function resolveTaggedExportMat(obj, rawMat, zone, hierName) {
    const isShader = Boolean(rawMat && (rawMat.isShaderMaterial || rawMat.isRawShaderMaterial));
    const workingMat = isShader ? bakeShaderMaterialFallback(rawMat, hierName) : rawMat;
    if (isShader) {
      bakedShaderMaterials++;
      tempMaterialsToDispose.push(workingMat);
    }

    const { tag, subtag, stripAlbedoMap } = classifyMaterial(obj, workingMat, zone, hierName, ctx);
    tagCounts[tag] = (tagCounts[tag] || 0) + 1;

    const colHex = hexStr(workingMat.color, '#808080');
    const emHex = hexStr(workingMat.emissive, '#000000');
    const emInt = Number((workingMat.emissiveIntensity ?? 0).toFixed(3));
    const rough = Number((workingMat.roughness ?? 0.8).toFixed(3));
    const metal = Number((workingMat.metalness ?? 0.0).toFixed(3));
    const opac = Number((workingMat.opacity ?? 1.0).toFixed(3));
    const hasMap = includeTextures && !stripAlbedoMap && isExportableTexture(workingMat.map);
    const hasNormMap = includeTextures && isExportableTexture(workingMat.normalMap);
    const hasRoughMap = includeTextures && isExportableTexture(workingMat.roughnessMap);
    const hasMetalMap = includeTextures && isExportableTexture(workingMat.metalnessMap);
    const hasAoMap = includeTextures && isExportableTexture(workingMat.aoMap);
    const hasEmMap = includeTextures && isExportableTexture(workingMat.emissiveMap);
    const mapUuid = hasMap ? workingMat.map.uuid : 'nomap';
    const normUuid = hasNormMap ? workingMat.normalMap.uuid : 'nonorm';
    const roughUuid = hasRoughMap ? workingMat.roughnessMap.uuid : 'norough';
    const metalUuid = hasMetalMap ? workingMat.metalnessMap.uuid : 'nometal';
    const aoUuid = hasAoMap ? workingMat.aoMap.uuid : 'noao';
    const emMapUuid = hasEmMap ? workingMat.emissiveMap.uuid : 'noemmap';
    const vcol = Boolean(workingMat.vertexColors);
    const side = workingMat.side ?? THREE.FrontSide;

    const cacheKey = `${tag}|${subtag}|${colHex}|${emHex}|${emInt}|${rough}|${metal}|${opac}|${vcol}|${side}|${mapUuid}|${normUuid}|${roughUuid}|${metalUuid}|${aoUuid}|${emMapUuid}`;
    if (materialCache.has(cacheKey)) {
      return { exportMat: materialCache.get(cacheKey), tag, subtag };
    }

    const exportName = `MP__${tag}__${subtag}__${++matCounter}`;
    const exportMat = cloneCleanExportMaterial(workingMat, exportName, isShader);
    if (stripAlbedoMap) {
      exportMat.map = null;
    }
    if (!includeTextures) {
      exportMat.map = null;
      exportMat.normalMap = null;
      exportMat.roughnessMap = null;
      exportMat.metalnessMap = null;
      exportMat.aoMap = null;
      exportMat.emissiveMap = null;
    }

    tempMaterialsToDispose.push(exportMat);
    materialCache.set(cacheKey, exportMat);

    materialsMeta[exportName] = {
      tag,
      subtag,
      zone,
      color: hexStr(exportMat.color, '#808080'),
      emissive: hexStr(exportMat.emissive, '#000000'),
      emissiveIntensity: Number((exportMat.emissiveIntensity ?? 0).toFixed(3)),
      roughness: Number((exportMat.roughness ?? 0.8).toFixed(3)),
      metalness: Number((exportMat.metalness ?? 0.0).toFixed(3)),
      opacity: Number((exportMat.opacity ?? 1.0).toFixed(3)),
      transparent: Boolean(exportMat.transparent),
      alphaTest: Number((exportMat.alphaTest ?? 0).toFixed(3)),
      vertexColors: Boolean(exportMat.vertexColors),
      hasBaseMap: Boolean(exportMat.map),
      hasNormalMap: Boolean(exportMat.normalMap),
      hasRoughnessMap: Boolean(exportMat.roughnessMap),
      hasMetalnessMap: Boolean(exportMat.metalnessMap),
      hasAoMap: Boolean(exportMat.aoMap),
      hasEmissiveMap: Boolean(exportMat.emissiveMap),
      bakedFromShader: isShader,
    };

    return { exportMat, tag, subtag };
  }

  let glbBuffer = null;
  let sidecar = null;
  let metaJson = '';

  try {
    // Optionally keep distant glowing 晦城 street lantern avenues visible when exporting
    // high-altitude south-facing views (e.g. stairsMid cand_a6 at y=242, z=-302).
    if (keepCityLanterns) {
      scene.traverse((o) => {
        const n = (o.name || '').toLowerCase();
        if (/city_lanterns_hero_far_orbs|city_lanterns_emissive_|city_suburb_/.test(n)) {
          let cur = o;
          while (cur && cur !== scene) {
            if (!cur.visible) {
              restorations.push({ obj: cur, prop: 'visible', val: cur.visible });
              cur.visible = true;
            }
            cur = cur.parent;
          }
        }
      });
    }

    const visit = (obj) => {
      if (onlyVisible && !obj.visible) return;

      // Record scene lights for Cycles reference
      if (obj.isLight) {
        obj.getWorldPosition(worldPos);
        const info = {
          type: obj.type,
          name: obj.name || obj.type,
          zone: getZoneName(obj, scene),
          color: hexStr(obj.color, '#ffffff'),
          intensity: obj.intensity ?? 1.0,
          position: [worldPos.x, worldPos.y, worldPos.z],
        };
        if (obj.isHemisphereLight) {
          info.groundColor = hexStr(obj.groundColor, '#05060a');
        }
        if (obj.target) {
          obj.target.getWorldPosition(targetPos);
          info.target = [targetPos.x, targetPos.y, targetPos.z];
        }
        if (obj.isPointLight || obj.isSpotLight) {
          info.distance = obj.distance ?? 0;
          info.decay = obj.decay ?? 2;
        }
        lightsMeta.push(info);
        return;
      }

      // Skip non-mesh renderables (Points, Sprite, Line) so GLTFExporter doesn't emit junk
      if (obj.isPoints || obj.isSprite || obj.isLine || obj.isLineSegments) {
        restorations.push({ obj, prop: 'visible', val: obj.visible });
        obj.visible = false;
        skippedFxObjects++;
        return;
      }

      if (!obj.isMesh) return;

      const zone = getZoneName(obj, scene);
      const hierName = getHierarchyNames(obj, scene);

      // Skip empty geometry or empty InstancedMesh (prevents invalid glTF accessors)
      const posAttr = obj.geometry?.attributes?.position;
      if (!posAttr || posAttr.count === 0 || (obj.isInstancedMesh && (!obj.count || obj.count <= 0))) {
        restorations.push({ obj, prop: 'visible', val: obj.visible });
        obj.visible = false;
        skippedFxObjects++;
        return;
      }

      const firstMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const skipReason = shouldSkipFxObject(obj, firstMat, zone, hierName);
      if (skipReason) {
        restorations.push({ obj, prop: 'visible', val: obj.visible });
        obj.visible = false;
        skippedFxObjects++;
        return;
      }

      // Strip InstancedBufferAttributes or vertex attributes whose count != POSITION.count
      // (glTF 2.0 requires every primitive attribute accessor to match POSITION count;
      // Three.js GLTFExporter otherwise emits them and crashes Blender's glTF importer).
      if (!cleanedGeometries.has(obj.geometry)) {
        cleanedGeometries.add(obj.geometry);
        const attrs = obj.geometry.attributes;
        const posCount = posAttr.count;
        for (const key of Object.keys(attrs)) {
          if (key === 'position') continue;
          const attr = attrs[key];
          if (!attr || attr.isInstancedBufferAttribute || attr.count !== posCount) {
            attrRestorations.push({ geometry: obj.geometry, key, attr });
            delete attrs[key];
          }
        }
      }

      // Assign a guaranteed unique deterministic node name for sidecar lookup
      const origName = obj.name;
      const exportNodeName = `mp_${zone}_${++meshCounter}${origName ? '_' + origName.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) : ''}`;
      restorations.push({ obj, prop: 'name', val: origName });
      obj.name = exportNodeName;

      // Swap material(s) to tagged GLTFExporter-safe MeshStandardMaterial(s)
      const origMat = obj.material;
      restorations.push({ obj, prop: 'material', val: origMat });

      const matNames = [];
      let primaryTag = 'stone';
      let primarySubtag = zone;

      if (Array.isArray(origMat)) {
        const swapped = origMat.map((m, idx) => {
          const r = resolveTaggedExportMat(obj, m || new THREE.MeshStandardMaterial(), zone, hierName);
          if (idx === 0) {
            primaryTag = r.tag;
            primarySubtag = r.subtag;
          }
          matNames.push(r.exportMat.name);
          return r.exportMat;
        });
        obj.material = swapped;
      } else {
        const r = resolveTaggedExportMat(obj, origMat || new THREE.MeshStandardMaterial(), zone, hierName);
        primaryTag = r.tag;
        primarySubtag = r.subtag;
        matNames.push(r.exportMat.name);
        obj.material = r.exportMat;
      }

      // Compute approximate world center
      let centerArr = [0, 0, 0];
      let glbBuffer = null;
  let sidecar = null;
  let metaJson = '';

  try {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) {
          bbox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
          bbox.getCenter(bboxCenter);
          centerArr = [
            Number(bboxCenter.x.toFixed(2)),
            Number(bboxCenter.y.toFixed(2)),
            Number(bboxCenter.z.toFixed(2)),
          ];
        }
      } catch {
        obj.getWorldPosition(worldPos);
        centerArr = [Number(worldPos.x.toFixed(2)), Number(worldPos.y.toFixed(2)), Number(worldPos.z.toFixed(2))];
      }

      totalMeshes++;
      if (obj.isInstancedMesh) {
        instancedMeshes++;
        totalInstances += obj.count;
      }

      meshesMeta[exportNodeName] = {
        zone,
        originalName: origName || '',
        type: obj.isInstancedMesh ? 'InstancedMesh' : 'Mesh',
        instanceCount: obj.isInstancedMesh ? obj.count : 1,
        tag: primaryTag,
        subtag: primarySubtag,
        materialNames: matNames,
        worldCenter: centerArr,
        isOccluder: Boolean(obj.userData?.occluder),
      };
    };
    if (onlyVisible) {
      scene.traverseVisible(visit);
    } else {
      scene.traverse(visit);
    }

    // Run Three.js GLTFExporter (binary GLB, onlyVisible, EXT_mesh_gpu_instancing automatic for InstancedMesh)
    console.log(`[export-scene] Calling GLTFExporter.parseAsync (${totalMeshes} meshes, ${Object.keys(materialsMeta).length} mats)...`);
    const exporter = new GLTFExporter();
    glbBuffer = await exporter.parseAsync(scene, {
      binary: true,
      onlyVisible,
      maxTextureSize,
    });
    console.log(`[export-scene] GLTFExporter done in ${Math.round(performance.now() - t0)}ms (${(glbBuffer.byteLength / 1048576).toFixed(1)} MB)`);

    if (!(glbBuffer instanceof ArrayBuffer)) {
      throw new Error('GLTFExporter did not return a binary ArrayBuffer.');
    }

    // Build sidecar JSON
    const world = ctx.world || {};
    const moonCfg = world.moon || {};
    const lightDirVec = (moonCfg.dir || ctx.moonDir || new THREE.Vector3(-0.426, 0.669, -0.609)).clone().normalize();
    const visualDirVec = (moonCfg.visualDir || lightDirVec).clone().normalize();

    const viewsCopy = {};
    for (const [k, v] of Object.entries(ctx.views || {})) {
      viewsCopy[k] = {
        pos: [...v.pos],
        target: [...v.target],
        fov: v.fov ?? 55,
      };
    }
    // Dedicated telephoto poster camera framing palace + twin lantern rows + mirror pool
    if (!viewsCopy.plazaTele) {
      viewsCopy.plazaTele = {
        pos: [0, 250, -310],
        target: [0, 300, -690],
        fov: 28,
      };
    }

    const paletteHex = {};
    for (const [k, v] of Object.entries(world.palette || {})) {
      paletteHex[k] = hexStr(v);
    }

    sidecar = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      sourceUrl: location.href,
      coordinateSystem: { up: 'Y', forward: '-Z', units: 'meters' },
      views: viewsCopy,
      activeCamera: {
        pos: ctx.camera ? [ctx.camera.position.x, ctx.camera.position.y, ctx.camera.position.z] : [0, 0, 0],
        target: ctx.controls?.target
          ? [ctx.controls.target.x, ctx.controls.target.y, ctx.controls.target.z]
          : [0, 0, -1],
        fov: ctx.camera?.fov ?? 55,
      },
      moon: {
        lightDir: [lightDirVec.x, lightDirVec.y, lightDirVec.z],
        visualDir: [visualDirVec.x, visualDirVec.y, visualDirVec.z],
        distance: moonCfg.distance ?? 6000,
        radius: moonCfg.radius ?? 650,
        color: hexStr(moonCfg.color, '#dfe8ff'),
        lightIntensity: moonCfg.lightIntensity ?? 2.2,
      },
      palette: paletteHex,
      worldBoxes: {
        city: world.city || null,
        stairs: world.stairs || null,
        plaza: world.plaza || null,
        palace: world.palace || null,
        terrain: world.terrain || null,
        actors: world.actors || null,
      },
      lights: lightsMeta,
      materials: materialsMeta,
      meshes: meshesMeta,
      stats: {
        totalMeshes,
        instancedMeshes,
        totalInstances,
        uniqueExportMaterials: Object.keys(materialsMeta).length,
        bakedShaderMaterials,
        skippedFxObjects,
        tagCounts,
        glbBytes: glbBuffer.byteLength,
        exportMs: Math.round(performance.now() - t0),
      },
    };

    metaJson = JSON.stringify(sidecar, null, 2);
  } finally {
    // Restore stripped geometry attributes & live scene BEFORE uploading (prevents WebGL from
    // ever trying to compile/render the temporary export materials during network transfer!)
    for (let i = attrRestorations.length - 1; i >= 0; i--) {
      const a = attrRestorations[i];
      a.geometry.attributes[a.key] = a.attr;
    }
    for (let i = restorations.length - 1; i >= 0; i--) {
      const r = restorations[i];
      r.obj[r.prop] = r.val;
    }
    for (const m of tempMaterialsToDispose) {
      m.dispose();
    }
  }

  // POST binary GLB (chunked) then JSON sidecar to Vite dev middleware /__export
  const glbRes = await postExport(glbName, glbBuffer, 'model/gltf-binary');
  const metaRes = await postExport(metaName, metaJson, 'application/json');

  const summary = {
    ok: true,
    glb: glbRes,
    meta: metaRes,
    stats: sidecar.stats,
  };
  console.log('[export-scene] Export complete:', summary);
  return summary;
}

window.__exportScene = exportScene;
export default exportScene;

// Optional ?autorun=1 support for one-line dynamic import
if (import.meta.url && new URL(import.meta.url).searchParams.get('autorun') === '1') {
  window.__lastExportPromise = exportScene();
}
