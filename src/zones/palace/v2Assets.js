// ============================================================================
//  src/zones/palace/v2Assets.js — V2 Blender-authored baked-PBR GLB Asset
//  loader & material calibration layer for 广寒宫 (via ctx.assets).
//  Preserves every baked Normal + ORM (AO/Roughness/Metallic) + BaseColor
//  texture while layering subtle moonlit plaza bounce & bloom-safe glaze.
// ============================================================================
import * as THREE from 'three';
import { applyDirectionalPlazaBounce, applyGlazedCeramicSheen } from './materials.js';

export const PALACE_ASSET_IDS = [
  // Batch 1 — Triple White-Marble Podium Heroes (yulu_dragon uses 1024×2048 carved marble normal-map + 3D framed monolith!)
  'palace/sumeru_wall',
  'palace/balustrade_panel',
  'palace/wangzhu_post',
  'palace/chishou',
  // Batch 2 — Portico Columns, Plinths, Tang 斗拱, 3D Lattice Doors & Plaque Frame
  'palace/plinth_lotus',
  'palace/column_cinnabar',
  'palace/dougong_set',
  'palace/dougong_corner',
  'palace/lattice_door',
  'palace/plaque_frame',
  // Batch 3 — Roof Sculptures & Moon God Sanctuary Interior (R5-P1-03)
  'palace/chiwen',
  'palace/ridge_beast',
  'palace/wadang_tile',
  'palace/wind_bell',
  'palace/zaojing_ceiling',
  'palace/throne_screen',
  'palace/bronze_censer',
];

/**
 * Calibrate a baked GLB MeshStandardMaterial for our cold backlit moonlit scene
 * without losing its baked normalMap, aoMap (ORM.R), roughnessMap (ORM.G),
 * metalnessMap (ORM.B), or BaseColor texture.
 */
export function tuneV2Material(mat, role, world, fallbackMats = null) {
  if (!mat) return mat;
  // Preserve separate translucent silver-white rice-paper sub-mesh on lattice_door.glb!
  if (mat.name && mat.name.includes('shoji_paper') && fallbackMats?.shojiGlow) {
    // Reuse a dedicated paper material with restrained silver-white #cfdcff aged parchment glow
    return fallbackMats.shojiPaperV2 || fallbackMats.shojiGlow;
  }

  const m = mat.clone();
  const moonDir = world.moon.dir;

  if (m.normalMap) {
    m.normalScale ||= new THREE.Vector2(1, 1);
  }
  if (m.aoMap) {
    m.aoMapIntensity = 1.15;
  }
  m.envMapIntensity = 1.05;

  if (role === 'marble' || role === 'yulu') {
    if (m.normalScale) m.normalScale.set(role === 'yulu' ? 1.45 : 1.35, role === 'yulu' ? 1.45 : 1.35);
    // V7 cold rough sculpted Hanbaiyu white marble with seeded per-bay mineral weathering,
    // frost-patina drift & per-bay roughness diversity (breaks repeated balustrade/sumeru uniformity!)
    if (m.aoMap) m.aoMapIntensity = 1.02;
    m.color.setHex(0xa8b4c4);
    m.roughness = 0.68;
    m.metalness = 0.02;
    m.envMapIntensity = 0.68;
    m.emissive = new THREE.Color(0x1b2638);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.09;
    const prevMarbleCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevMarbleCompile) prevMarbleCompile(shader);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPalaMarbWPos;
           varying float vPalaBaySeed;
           varying float vPalaBaySeed2;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 _pmWp = vec4(transformed, 1.0);
           vec3 _pmInstAnchor = vec3(0.0);
           #ifdef USE_INSTANCING
             _pmInstAnchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
             _pmWp = instanceMatrix * _pmWp;
           #else
             _pmInstAnchor = floor((modelMatrix * _pmWp).xyz * 0.30);
           #endif
           _pmWp = modelMatrix * _pmWp;
           vPalaMarbWPos = _pmWp.xyz;
           vec2 _pmKey = floor(_pmInstAnchor.xz * 0.55 + 0.5) + vec2(floor(_pmInstAnchor.y * 0.30) * 7.3, floor(_pmInstAnchor.y * 0.30) * 13.1);
           vPalaBaySeed = fract(sin(dot(_pmKey, vec2(127.1, 311.7))) * 43758.5453);
           vPalaBaySeed2 = fract(sin(dot(_pmKey + vec2(19.3, 5.7), vec2(269.5, 183.3))) * 43758.5453);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPalaMarbWPos;
           varying float vPalaBaySeed;
           varying float vPalaBaySeed2;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           {
             // Clean unclipped Hanbaiyu marble tone + seeded per-bay mineral age & frost-patina diversity!
             float mLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             vec3 coolSlate = vec3(0.45, 0.50, 0.59);
             vec3 paleJade  = vec3(0.51, 0.55, 0.63);
             vec3 agedIvory = vec3(0.55, 0.56, 0.61);
             vec3 bayBase = vPalaBaySeed < 0.5
               ? mix(coolSlate, paleJade, vPalaBaySeed * 2.0)
               : mix(paleJade, agedIvory, (vPalaBaySeed - 0.5) * 2.0);
             float bayVal = 0.87 + 0.22 * vPalaBaySeed2;
             // Subtle vertical rainwater/mineral runoff streaks breaking identical bays across tiers
             float streakWave = sin(vPalaMarbWPos.x * 1.45 + vPalaMarbWPos.z * 1.35 + vPalaBaySeed * 6.28)
                              * cos(vPalaMarbWPos.x * 0.52 - vPalaMarbWPos.z * 0.68 + vPalaBaySeed2 * 4.7);
             float runoffStreak = smoothstep(0.28, 0.85, streakWave * 0.5 + 0.5) * (0.35 + 0.65 * vPalaBaySeed);
             // Delicate per-bay frost-rime accumulation along upper carved ledges
             float localTierY = fract((vPalaMarbWPos.y - 240.0) * 0.18);
             float frostLedge = smoothstep(0.62, 0.96, localTierY) * smoothstep(0.32, 0.86, vPalaBaySeed2 * 0.7 + 0.3 * sin(vPalaMarbWPos.x * 0.22 + vPalaMarbWPos.z * 0.19));
             vec3 cleanMarble = mix(bayBase, vec3(mLuma * 0.80, mLuma * 0.84, mLuma * 0.90), 0.24) * bayVal;
             cleanMarble *= (1.0 - runoffStreak * 0.13);
             cleanMarble = mix(cleanMarble, vec3(0.68, 0.76, 0.88), frostLedge * 0.22);
             diffuseColor.rgb = cleanMarble;
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           // Per-bay surface age roughness breakup so adjacent balustrade/sumeru bays reflect moonlight uniquely!
           roughnessFactor = clamp(roughnessFactor + (vPalaBaySeed - 0.5) * 0.22 - (vPalaBaySeed2 - 0.5) * 0.08, 0.46, 0.90);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 _wNorm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            float _plazaB = 0.32 + 0.68 * clamp(dot(_wNorm, normalize(vec3(0.32, -0.14, 0.94))) * 0.56 + 0.44, 0.0, 1.0);
            float _topMute = 1.0 - 0.34 * smoothstep(0.60, 0.94, _wNorm.y);
            totalEmissiveRadiance *= _plazaB * _topMute * (0.86 + 0.26 * vPalaBaySeed2);
          }`
        );
    };
    m.customProgramCacheKey = () => `palace_clean_hanbaiyu_v7_${role}`;
    m.userData = { ...(m.userData || {}), materialTag: 'marble', patina: 'marble' };
  } else if (role === 'lacquer' || role === 'door') {
    // Authentic cold moonlit weathered Tang dusty cinnabar (#5e3639, matte-organic roughness 0.72 + crisp moon rim!)
    if (m.normalScale) m.normalScale.set(1.30, 1.30);
    if (m.aoMap) m.aoMapIntensity = 0.88;
    m.color.setHex(0xffffff);
    m.roughness = 0.72;
    m.metalness = 0.02;
    m.envMapIntensity = 0.74;
    m.emissive = new THREE.Color(0x000000);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.0;
    const bounceGain = role === 'door' ? 0.34 : 0.36;
    const rimGain = role === 'door' ? 0.06 : 0.14;
    const prevCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevCompile) prevCompile(shader);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vCinnWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec3 cObjN = objectNormal;
           #ifdef USE_INSTANCING
             cObjN = mat3(instanceMatrix) * cObjN;
           #endif
           vCinnWorldNormal = normalize(mat3(modelMatrix) * cObjN);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vCinnWorldNormal;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           // Desaturate baked crimson lacquer into ancient dusty moonlit Tang cinnabar (#5e3639)
           float cLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           vec3 dustyCinn = mix(diffuseColor.rgb, vec3(cLuma), 0.62) * vec3(0.76, 0.64, 0.68);
           diffuseColor.rgb = dustyCinn;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Cool silver-grey plaza courtyard bounce + restrained moon-side column rim separating colonnade rhythm!
           vec3 cWn = normalize(vCinnWorldNormal);
           vec3 cVd = normalize(vViewPosition);
           float cSouth = smoothstep(-0.35, 0.85, cWn.z * 0.72 + cWn.y * 0.38 + 0.18);
           float cRim = pow(1.0 - max(dot(normalize(normal), cVd), 0.0), 2.8)
                      * smoothstep(-0.25, 0.70, dot(cWn, normalize(vec3(-0.35, 0.20, 0.91))));
           totalEmissiveRadiance += diffuseColor.rgb * vec3(0.86, 0.90, 1.06) * (${bounceGain.toFixed(2)} * (0.36 + 0.64 * cSouth))
                                  + vec3(0.38, 0.48, 0.64) * (cRim * ${rimGain.toFixed(2)});`
        );
    };
    m.customProgramCacheKey = () => `palace_dusty_cinnabar_v45_${role}`;
    m.userData = { ...(m.userData || {}), materialTag: 'lacquer', patina: 'wood' };
  } else if (role === 'dougong' || role === 'interior_dougong') {
    // V4.5: Subdued antique Tang mineral teal-slate (#233338–#2f4749) + oxidized aged-bronze accents
    // + directional cool moon-side rim & upward marble terrace return so every bracket arm reads crisply under eaves!
    if (m.normalScale) m.normalScale.set(1.42, 1.42);
    if (m.aoMap) m.aoMapIntensity = 1.15;
    m.color.setHex(0xffffff);
    m.roughness = 0.62;
    m.metalness = 0.10;
    m.envMapIntensity = 1.05;
    m.emissive = new THREE.Color(role === 'interior_dougong' ? 0x22363e : 0x1e3038);
    m.emissiveMap = null;
    m.emissiveIntensity = role === 'interior_dougong' ? 0.28 : 0.26;
    const isInt = role === 'interior_dougong';
    const prevDgCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevDgCompile) prevDgCompile(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           {
             float dLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             // Preserve warm antique-gold border lines in baked texture as muted oxidized temple bronze
             float goldHint = smoothstep(0.05, 0.22, diffuseColor.r - diffuseColor.b * 0.90);
             vec3 slateTeal = vec3(${isInt ? '0.26, 0.37, 0.40' : '0.23, 0.33, 0.36'}) * (0.58 + 0.92 * dLuma);
             vec3 agedBronze = vec3(0.62, 0.54, 0.40) * (0.68 + 0.52 * dLuma);
             diffuseColor.rgb = mix(slateTeal, agedBronze, goldHint * 0.80);
           }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           {
             vec3 _wNorm = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
             vec3 _vDir = normalize(vViewPosition);
             float _ndv = max(dot(normalize(normal), _vDir), 0.0);
             float _fres = pow(1.0 - _ndv, 2.35);
             float _moonFace = smoothstep(-0.40, 0.72, dot(_wNorm, normalize(vec3(-0.34, -0.26, 0.90))));
             float _underBounce = 0.38 + 0.62 * clamp(-_wNorm.y * 0.52 + _wNorm.z * 0.56 + 0.34, 0.0, 1.0);
             // Crisp cool moon-rim along protruding bracket arms & underside ang beaks without lifting base albedo!
             vec3 _coolRim = vec3(0.46, 0.60, 0.78) * (_fres * (0.14 + 0.30 * _moonFace) + 0.06 * max(-_wNorm.y, 0.0));
             totalEmissiveRadiance = totalEmissiveRadiance * _underBounce + _coolRim;
           }`
        );
    };
    m.customProgramCacheKey = () => `palace_antique_dougong_v45_${role}`;
    m.userData = { ...(m.userData || {}), materialTag: 'dougong', patina: 'wood' };
  } else if (role === 'plaque_frame') {
    // V4: Restrained oxidized imperial temple bronze frame (replaces bright green plaque border!)
    if (m.normalScale) m.normalScale.set(1.25, 1.25);
    if (m.aoMap) m.aoMapIntensity = 1.05;
    m.color.setHex(0xffffff);
    m.roughness = 0.46;
    m.metalness = 0.36;
    m.envMapIntensity = 1.20;
    m.emissive = new THREE.Color(0x1f1910);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.13;
    const prevPfCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevPfCompile) prevPfCompile(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         {
           float pLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           diffuseColor.rgb = vec3(0.56, 0.48, 0.37) * (0.62 + 0.72 * pLuma);
         }`
      );
    };
    m.customProgramCacheKey = () => 'palace_plaque_bronze_v4b';
    m.userData = { ...(m.userData || {}), materialTag: 'bronze', patina: 'metal' };
  } else if (role === 'throne_screen') {
    // V4: Deep nocturnal obsidian-indigo & oxidized bronze carved sanctuary screen
    // (eliminates mossy green behind the Moon God so his silver-jade silhouette reads with noble contrast!)
    if (m.normalScale) m.normalScale.set(1.40, 1.40);
    if (m.aoMap) m.aoMapIntensity = 1.05;
    m.color.setHex(0xffffff);
    m.roughness = 0.54;
    m.metalness = 0.14;
    m.envMapIntensity = 0.90;
    m.emissive = new THREE.Color(0x121d2b);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.11;
    const prevTsCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevTsCompile) prevTsCompile(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         {
           float tLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           float goldLine = smoothstep(0.08, 0.25, diffuseColor.r - diffuseColor.b * 0.9);
           vec3 darkLacquer = vec3(0.13, 0.18, 0.24) * (0.52 + 0.92 * tLuma);
           vec3 bronzeInlay = vec3(0.48, 0.42, 0.32) * (0.65 + 0.55 * tLuma);
           diffuseColor.rgb = mix(darkLacquer, bronzeInlay, goldLine * 0.78);
         }`
      );
    };
    m.customProgramCacheKey = () => 'palace_throne_screen_v4';
    m.userData = { ...(m.userData || {}), materialTag: 'dougong', patina: 'wood' };
  } else if (role === 'roofOrnament') {
    // V4: Dark glazed wet slate-ceramic chiwen & ridge beasts with subtle oxidized bronze relief (zero green plastic!)
    if (m.normalScale) m.normalScale.set(1.25, 1.25);
    if (m.aoMap) m.aoMapIntensity = 1.0;
    m.color.setHex(0xffffff);
    m.roughness = 0.34;
    m.metalness = 0.16;
    m.envMapIntensity = 1.18;
    m.emissive = new THREE.Color(0x0b1522);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.08;
    const prevRoCompile = m.onBeforeCompile;
    m.onBeforeCompile = (shader) => {
      if (prevRoCompile) prevRoCompile(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         {
           float rLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
           diffuseColor.rgb = vec3(0.16, 0.22, 0.27) * (0.58 + 0.86 * rLuma);
         }`
      );
    };
    m.customProgramCacheKey = () => 'palace_roof_ornament_v4';
    m.userData = { ...(m.userData || {}), materialTag: 'roof', patina: 'tile' };
  } else if (role === 'roof') {
    // Wet-frost nocturnal glazed ceramic wadang drip-tiles catching night HDRI!
    if (m.normalScale) m.normalScale.set(1.25, 1.25);
    if (m.aoMap) m.aoMapIntensity = 0.88;
    m.color.setHex(0x647690);
    m.roughness = 0.36;
    m.metalness = 0.12;
    m.emissive = new THREE.Color(0x0d1828);
    if (m.map) m.emissiveMap = m.map;
    m.emissiveIntensity = 0.09;
    m.envMapIntensity = 1.05;
    applyGlazedCeramicSheen(m, moonDir, { rimStrength: 0.18, specStrength: 0.12 });
    m.userData = { ...(m.userData || {}), materialTag: 'roof', patina: 'tile' };
  } else if (role === 'bronze') {
    // Weathered temple bronze with luminous cool verdigris-silver patina catching night HDRI!
    if (m.normalScale) m.normalScale.set(1.30, 1.30);
    if (m.aoMap) m.aoMapIntensity = 0.84;
    m.color.setHex(0xb8ccd6);
    m.metalness = 0.46;
    m.roughness = 0.38;
    m.envMapIntensity = 1.65;
    m.emissive = new THREE.Color(0x283a46);
    m.emissiveMap = null;
    m.emissiveIntensity = 0.14;
    applyDirectionalPlazaBounce(m, 0.78, 0.44);
    m.userData = { ...(m.userData || {}), materialTag: 'bronze', patina: 'metal' };
  }

  m.needsUpdate = true;
  return m;
}

/**
 * Preload all available Palace V2 GLBs in parallel via `ctx.assets`.
 * Returns a clean helper object; any missing GLB resolves silently to `null`
 * so procedural fallbacks remain 100% intact.
 */
export async function loadPalaceV2Assets(ctx, fallbackMats) {
  const lib = ctx.assets;
  const loaded = {};
  if (lib && typeof lib.preload === 'function') {
    const map = await lib.preload(PALACE_ASSET_IDS);
    for (const [k, v] of Object.entries(map)) {
      if (v) loaded[k.replace(/^palace\//, '')] = v;
    }
  } else if (lib && typeof lib.load === 'function') {
    await Promise.all(
      PALACE_ASSET_IDS.map(async (id) => {
        const a = await lib.load(id);
        if (a) loaded[id.replace(/^palace\//, '')] = a;
      })
    );
  }

  // Pure-JS geometry fix for zaojing_ceiling: strip any flat bottom-cap triangles spanning
  // across the open central octagonal cupola well (|x|,|z| < 4.35, y in 0.60..1.05) so the
  // stepped octagonal coffered dome, 16 gilded ribs, and central orb open cleanly overhead!
  if (loaded.zaojing_ceiling?.meshes) {
    for (const sub of loaded.zaojing_ceiling.meshes) {
      const geo = sub.geometry;
      const pos = geo?.attributes?.position;
      if (!pos) continue;
      const idx = geo.index;
      if (idx) {
        const arr = idx.array;
        const kept = [];
        for (let i = 0; i < arr.length; i += 3) {
          const a = arr[i], b = arr[i + 1], c = arr[i + 2];
          const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
          const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
          const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
          const maxDy = Math.max(
            Math.abs(pos.getY(a) - cy),
            Math.abs(pos.getY(b) - cy),
            Math.abs(pos.getY(c) - cy)
          );
          if (Math.abs(cx) < 4.55 && Math.abs(cz) < 4.55 && cy > 0.62 && cy < 0.92 && maxDy < 0.08) {
            continue;
          }
          kept.push(a, b, c);
        }
        if (kept.length !== arr.length) {
          geo.setIndex(kept);
          geo.computeBoundingBox();
          geo.computeBoundingSphere();
        }
      }
    }
  }

  // V4 warm-inner sanctum depth: aged rice-paper lattice backing with subtle fiber grain
  // + world-space vertical gradient (restrained warm candle/brazier amber #c88b52 low -> cool celadon #8ab2cc high!)
  const paperCanvas = document.createElement('canvas');
  paperCanvas.width = 256; paperCanvas.height = 256;
  const pCtx = paperCanvas.getContext('2d');
  pCtx.fillStyle = '#c8cfd6';
  pCtx.fillRect(0, 0, 256, 256);
  // Subtle rice-paper fibers & faint aged parchment mottling
  let seed = 7731;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 190; i++) {
    pCtx.fillStyle = rnd() > 0.42 ? 'rgba(232,238,246,0.10)' : 'rgba(154,142,126,0.14)';
    pCtx.fillRect(rnd() * 256, rnd() * 256, 10 + rnd() * 34, 10 + rnd() * 44);
  }
  const paperTex = new THREE.CanvasTexture(paperCanvas);
  paperTex.colorSpace = THREE.SRGBColorSpace;
  fallbackMats.shojiPaperV2 = new THREE.MeshStandardMaterial({
    name: 'palace_shoji_paper_v2',
    color: 0xd0d6de,
    map: paperTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: paperTex,
    emissiveIntensity: 0.31,
    roughness: 0.78,
    metalness: 0.0,
  });
  fallbackMats.shojiPaperV2.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPaperWPos;
         varying float vPaperBaySeed;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 pWp = vec4(transformed, 1.0);
         vec3 pAnchor = vec3(0.0);
         #ifdef USE_INSTANCING
           pAnchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           pWp = instanceMatrix * pWp;
         #endif
         pWp = modelMatrix * pWp;
         vPaperWPos = pWp.xyz;
         vPaperBaySeed = fract(sin(dot(floor(pAnchor.xz * 0.25 + 0.5), vec2(127.1, 311.7))) * 43758.5453);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPaperWPos;
         varying float vPaperBaySeed;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         {
           // V7 enriched warm-celadon interior sanctum spill behind Main Hall lattice doors:
           // Inner sanctuary bays (|x| < 26, flanking the braziers & Moon God) radiate rich warm
           // candlelit amber-gold low (#d89452) blending smoothly upward into luminous celadon (#8ac2d8),
           // tapering gracefully across outer wing & side bays with organic per-bay glow hierarchy!
           float hFrac = smoothstep(257.2, 267.4, vPaperWPos.y);
           float innerSanctum = 1.0 - smoothstep(7.0, 36.0, abs(vPaperWPos.x));
           float sideHallFade = smoothstep(-712.0, -674.0, vPaperWPos.z);
           float brazierD = (abs(vPaperWPos.x) - 13.5) / 11.5;
           float brazierPull = exp(-(brazierD * brazierD)) * (1.0 - hFrac * 0.72);
           float bayMod = 0.72 + 0.44 * vPaperBaySeed;
           float paneBreath = 0.90 + 0.10 * sin(vPaperWPos.x * 0.58 + vPaperWPos.y * 0.42);

           vec3 warmAmber   = vec3(0.86, 0.57, 0.31); // warm candlelit brazier gold-amber (#db914f)
           vec3 celadonMid  = vec3(0.56, 0.76, 0.79); // luminous Tang celadon jade
           vec3 coolMoon    = vec3(0.50, 0.69, 0.83); // hushed cold silver-celadon (#80b0d4)

           float warmWeight = clamp((1.0 - hFrac) * (0.58 + 0.42 * innerSanctum) * sideHallFade + brazierPull * 0.34, 0.0, 1.0);
           vec3 grad = mix(mix(coolMoon, celadonMid, 0.52 + 0.48 * innerSanctum), warmAmber, pow(max(warmWeight, 1e-4), 1.15));
           float intensityLift = (0.76 + 0.62 * innerSanctum * sideHallFade + 0.30 * brazierPull) * bayMod * paneBreath;

           diffuseColor.rgb *= mix(vec3(0.86, 0.90, 0.95), grad * 1.18, 0.58);
           totalEmissiveRadiance *= grad * intensityLift;
         }`
      );
  };
  fallbackMats.shojiPaperV2.customProgramCacheKey = () => 'palace_shoji_paper_warm_v7';
  fallbackMats.shojiPaperV2.userData.patina = false;
  fallbackMats.shojiPaperV2.userData.skipPatina = true;

  fallbackMats._v2PaperMats = [];
  const world = ctx.world;

  function applyOnMaterial(m, sub, role) {
    const tuned = tuneV2Material(sub.material, role, world, fallbackMats);
    if (sub.material?.name?.includes('shoji_paper')) {
      fallbackMats._v2PaperMats.push(m);
    }
    Object.assign(m, {
      color: tuned.color,
      map: tuned.map,
      normalMap: tuned.normalMap,
      normalScale: tuned.normalScale,
      aoMap: tuned.aoMap,
      aoMapIntensity: tuned.aoMapIntensity,
      roughnessMap: tuned.roughnessMap,
      metalnessMap: tuned.metalnessMap,
      roughness: tuned.roughness,
      metalness: tuned.metalness,
      emissive: tuned.emissive,
      emissiveMap: tuned.emissiveMap,
      emissiveIntensity: tuned.emissiveIntensity,
      envMapIntensity: tuned.envMapIntensity,
      onBeforeCompile: tuned.onBeforeCompile,
      customProgramCacheKey: tuned.customProgramCacheKey,
      userData: tuned.userData,
    });
    m.needsUpdate = true;
  }

  return {
    loaded,
    has(name) {
      return Boolean(loaded[name]);
    },
    get(name) {
      return loaded[name] || null;
    },
    listNames() {
      return Object.keys(loaded);
    },
    /**
     * Build a tuned InstancedMesh Group for asset `name` using `ctx.assets.instanced`.
     */
    addInstanced(targetGroup, name, matrices, role, opts = {}) {
      const asset = loaded[name];
      if (!asset || !matrices || matrices.length === 0) return null;
      const grp = lib.instanced(asset, matrices, {
        name: opts.name || `palace_v2_${name}`,
        castShadow: opts.castShadow ?? false,
        receiveShadow: opts.receiveShadow ?? true,
        occluder: opts.occluder ?? false,
        onMaterial: (m, sub) => applyOnMaterial(m, sub, role),
      });
      if (grp) {
        grp.traverse((ch) => {
          if (ch.isMesh && ch.material?.userData) {
            if (ch.material.userData.patina !== undefined) ch.userData.patina = ch.material.userData.patina;
            if (ch.material.userData.skipPatina) ch.userData.skipPatina = true;
          }
        });
        targetGroup.add(grp);
      }
      return grp;
    },
    /**
     * Clone a single hero V2 GLB mesh group, position/orient/scale it, and add to `targetGroup`.
     */
    addHero(targetGroup, name, role, transform = {}, opts = {}) {
      const asset = loaded[name];
      if (!asset) return null;
      const grp = lib.clone(asset, {
        name: opts.name || `palace_v2_hero_${name}`,
        castShadow: opts.castShadow ?? true,
        receiveShadow: opts.receiveShadow ?? true,
        occluder: opts.occluder ?? false,
        onMaterial: (m, sub) => applyOnMaterial(m, sub, role),
      });
      if (!grp) return null;
      grp.traverse((ch) => {
        if (ch.isMesh && ch.material?.userData?.patina) {
          ch.userData.patina = ch.material.userData.patina;
        }
      });
      const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = transform;
      grp.position.set(x, y, z);
      grp.rotation.set(rx, ry, rz, 'YXZ');
      grp.scale.set(sx, sy, sz);
      targetGroup.add(grp);
      return grp;
    },
  };
}
