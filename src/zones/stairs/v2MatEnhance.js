// ============================================================================
//  V2 PBR Material Lighting & Procedural Granite/Bronze Enhancer
//  (owner: @stairs)
//  1) Adds physically grounded directional southern forecourt + night-sky
//     bounce fill BEFORE `#include <aomap_fragment>` so backlit reliefs
//     (牌坊, 登月阶 plaque, Tang guardian lions) read crisply while keeping
//     deep baked AO crevices.
//  2) `proceduralGranite: true`: replaces Voronoi-era baked BaseColor on
//     early-baked pillars/drums/balustrades with clean 3D world-space dressed
//     Tang granite (crystalline feldspar grain + rain streaks + subtle moss
//     tucked only in crevices), zero comic-book Voronoi wireframe!
//  3) `proceduralBronze: true`: replaces uniform olive-green paint on the
//     1-minute clock with rich dark aged patinated Tang cast bronze
//     (#2b302a base, burnished antique bronze highlights, matte verdigris
//     tucked only in cast recesses, metalness ~0.55, roughness ~0.42).
// ============================================================================
import * as THREE from 'three';

/**
 * Enhance a cloned V2 GLB MeshStandardMaterial for nocturnal backlit moonlight.
 * @param {THREE.MeshStandardMaterial} mat
 * @param {object} opts
 */
export function enhanceStairsMaterial(mat, opts = {}) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;

  const {
    colorRGB = [1.28, 1.33, 1.44],
    aoMapIntensity = 0.62,
    normalScale = 1.15,
    envMapIntensity = 1.35,
    bounceColor = [0.22, 0.28, 0.40],
    rimColor = [0.22, 0.28, 0.40],
    plaqueGlyphLift = 0.0,
    proceduralGranite = false,
    proceduralBronze = false,
    stepRelief = false,
    eaveWeathering = false,
    warmLimestone = false,
    paifangRoof = false,
    lionStone = false,
    petrificationVein = false,
    stripMap = false,
    roughnessOverride = null,
    metalnessOverride = null,
    cacheTag = 'stone',
  } = opts;

  if (stripMap) {
    mat.map = null;
  }
  if (proceduralBronze) {
    // Strip baked ORM roughness/metalness if it skewed too bright/dielectric so our
    // calibrated dark aged bronze metalness (~0.55) & roughness (~0.42) stay exact,
    // while keeping the GLB's baked aoMap intact!
    mat.roughnessMap = null;
    mat.metalnessMap = null;
    mat.roughness = roughnessOverride ?? 0.42;
    mat.metalness = metalnessOverride ?? 0.55;
  } else {
    if (roughnessOverride !== null) mat.roughness = roughnessOverride;
    if (metalnessOverride !== null) mat.metalness = metalnessOverride;
  }

  mat.color.setRGB(colorRGB[0], colorRGB[1], colorRGB[2]);
  if (mat.aoMap) mat.aoMapIntensity = aoMapIntensity;
  if (mat.normalMap && mat.normalScale) {
    if (Array.isArray(normalScale)) mat.normalScale.set(normalScale[0], normalScale[1]);
    else mat.normalScale.set(normalScale, normalScale);
  }
  mat.envMapIntensity = envMapIntensity;

  const uBounce = new THREE.Vector3(...bounceColor);
  const uRim = new THREE.Vector3(...rimColor);
  const needsWorldPos =
    proceduralGranite || proceduralBronze || stepRelief || eaveWeathering || lionStone || petrificationVein;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uStBounceCol = { value: uBounce };
    shader.uniforms.uStRimCol = { value: uRim };
    shader.uniforms.uStPlaqueLift = { value: plaqueGlyphLift };

    if (needsWorldPos) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vStWorldPos;\nvarying vec3 vStLocalPos;\nvarying vec3 vStWorldNorm;'
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          {
            vStLocalPos = transformed;
            vec4 stWp = vec4( transformed, 1.0 );
            vec3 stN = objectNormal;
            #ifdef USE_INSTANCING
              stWp = instanceMatrix * stWp;
              stN = mat3( instanceMatrix ) * stN;
            #endif
            stWp = modelMatrix * stWp;
            vStWorldPos = stWp.xyz;
            vStWorldNorm = normalize( mat3( modelMatrix ) * stN );
          }`
        );
    }

    const noiseGLSL = needsWorldPos
      ? `varying vec3 vStWorldPos;
        varying vec3 vStLocalPos;
        varying vec3 vStWorldNorm;
        float stHash3(vec3 p) {
          p = fract(p * vec3(443.8975, 397.2973, 491.1871));
          p += dot(p, p.yxz + 19.19);
          return fract((p.x + p.y) * p.z);
        }
        float stNoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(stHash3(i), stHash3(i + vec3(1,0,0)), f.x),
                mix(stHash3(i + vec3(0,1,0)), stHash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(stHash3(i + vec3(0,0,1)), stHash3(i + vec3(1,0,1)), f.x),
                mix(stHash3(i + vec3(0,1,1)), stHash3(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }
        float stFbm3(vec3 p) {
          float v = 0.0;
          v += 0.54 * stNoise3(p);
          v += 0.28 * stNoise3(p * 2.13 + vec3(7.1, 3.4, 5.2));
          v += 0.18 * stNoise3(p * 4.57 + vec3(1.9, 8.7, 2.3));
          return v;
        }`
      : '';

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uStBounceCol;
      uniform vec3 uStRimCol;
      uniform float uStPlaqueLift;
      ${noiseGLSL}`
    );

    if (proceduralGranite) {
      // Clean dressed weathered Tang granite (crystalline speckle + subtle weathering + faint moss in crevices)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 gp = vStWorldPos;
          float macro = stFbm3(gp * 0.42);
          float grain = stNoise3(gp * 9.5);
          float fineSpeck = stNoise3(gp * 26.0);
          float streak = stFbm3(vec3(gp.x * 1.9, gp.y * 0.24, gp.z * 1.9));
          // Linear granite tone calibrated cleanly: warm weathered limestone (#8c8a88..#989693) when warmLimestone=true,
          // else cool dressed Tang granite matching guardian pedestals & balustrades
          vec3 baseStone = ${warmLimestone ? 'vec3(0.255, 0.244, 0.232)' : 'vec3(0.215, 0.230, 0.258)'};
          float shade = 0.78 + macro * 0.34 + (grain - 0.5) * 0.14 + (fineSpeck - 0.5) * 0.10 - streak * 0.12;
          vec3 colG = baseStone * shade;
          ${warmLimestone ? 'colG *= mix(vec3(1.06, 1.02, 0.96), vec3(0.95, 0.99, 1.06), smoothstep(0.35, 0.85, vStWorldNorm.y));' : ''}
          // Faint muted moss strictly in damp patches
          float moss = smoothstep(0.68, 0.90, macro * 0.65 + streak * 0.45) * 0.22;
          colG = mix(colG, vec3(0.055, 0.088, 0.072), moss);
          diffuseColor.rgb *= colG;
        }`
      );
    } else if (proceduralBronze) {
      // Rich dark aged patinated Tang cast bronze (#2b302a base, burnished bronze highs, matte verdigris crevices)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 bp = vStWorldPos;
            float pat = stFbm3(bp * 1.65);
            float castGrain = stNoise3(bp * 16.0);
            float micro = stNoise3(bp * 36.0);
            float aoVal = 1.0;
            #ifdef USE_AOMAP
              aoVal = texture2D( aoMap, vAoMapUv ).r;
            #endif
            // Deep antique dark bronze (#2b302a linear) with warm burnished wear & crevice verdigris
            vec3 darkBronze = vec3(0.050, 0.056, 0.048);
            vec3 burnished = vec3(0.21, 0.175, 0.112);
            vec3 verdigris = vec3(0.048, 0.115, 0.096);
            float wearMask = smoothstep(0.42, 0.84, aoVal) * smoothstep(0.28, 0.70, pat);
            float verdMask = (1.0 - smoothstep(0.24, 0.76, aoVal)) * (0.45 + 0.55 * pat);
            vec3 bCol = mix(darkBronze, burnished, wearMask * 0.72);
            bCol = mix(bCol, verdigris, verdMask * 0.72);
            bCol *= 0.88 + (castGrain - 0.5) * 0.22 + (micro - 0.5) * 0.12;
            diffuseColor.rgb *= bCol;
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          {
            float aoB = 1.0;
            #ifdef USE_AOMAP
              aoB = texture2D( aoMap, vAoMapUv ).r;
            #endif
            float gR = stNoise3(vStWorldPos * 14.0);
            // Worn metallic bronze edges ~0.32, oxidized verdigris crevices ~0.64 (average ~0.42!)
            roughnessFactor = clamp(mix(0.64, 0.31, smoothstep(0.28, 0.84, aoB)) + (gR - 0.5) * 0.12, 0.24, 0.78);
          }`
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          {
            float aoM = 1.0;
            #ifdef USE_AOMAP
              aoM = texture2D( aoMap, vAoMapUv ).r;
            #endif
            // Exposed bronze metallic ~0.66, matte verdigris crevices ~0.26 (average ~0.55!)
            metalnessFactor = clamp(mix(0.24, 0.68, smoothstep(0.25, 0.82, aoM)), 0.18, 0.75);
          }`
        );
    }

    if (stepRelief) {
      // V4 Physical Step Readability: dark riser-underside occlusion + moonlit bevelled nosing
      // highlight + chipped edge wear + directional tread roughness polish!
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 sp = vStWorldPos;
            vec3 sl = vStLocalPos;
            vec3 swn = normalize(vStWorldNorm);
            float chipN = stFbm3(sp * 2.8);
            float fineG = stNoise3(sp * 16.0);

            // 1. Dark riser-underside occlusion & back-tread corner crease (carves every single step!)
            float isRiser = smoothstep(0.25, 0.78, swn.z);
            float isTread = smoothstep(0.45, 0.88, swn.y);
            float riserBottomAO = mix(0.42, 1.0, smoothstep(-0.66, -0.14, sl.y));
            float treadBackAO = mix(0.56, 1.0, smoothstep(-1.14, -0.76, sl.z));
            float stepAO = mix(1.0, riserBottomAO, isRiser) * mix(1.0, treadBackAO, isTread);

            // 2. Moonlit bevelled tread-nosing lip highlight + chipped edge wear!
            float nosingBand = smoothstep(-0.19, 0.01, sl.y) * smoothstep(-0.28, -0.02, sl.z);
            float chipBreakup = smoothstep(0.26, 0.76, chipN);
            float nosingLift = nosingBand * (0.14 + 0.22 * chipBreakup);

            // 3. Subtle worn center-lane silver polish + stone dust accumulation in outer corners
            float dust = smoothstep(0.60, 0.86, chipN) * (1.0 - smoothstep(-0.55, -0.95, -abs(sl.z))) * 0.10;
            diffuseColor.rgb *= stepAO * (0.92 + (fineG - 0.5) * 0.14 - dust);
            diffuseColor.rgb += vec3(0.11, 0.125, 0.155) * nosingLift;
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          {
            vec3 slR = vStLocalPos;
            float rChip = stNoise3(vStWorldPos * 3.4);
            float wearNosing = smoothstep(-0.18, 0.01, slR.y) * smoothstep(-0.34, -0.02, slR.z);
            float lanePolish = exp(-pow(vStWorldPos.x / 22.0, 2.0) * 1.8) * 0.10;
            roughnessFactor = clamp(roughnessFactor - wearNosing * 0.18 - lanePolish + (rChip - 0.5) * 0.14, 0.46, 0.94);
          }`
        );
    }

    if (eaveWeathering) {
      // V4 Paifang Gate Weathering: under-eave soot/rain grime, ground-splash darkening,
      // deeper recessed relief contrast & worn bevel highlights (kills uniform pale blue-white!)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 ep = vStWorldPos;
            vec3 ewn = normalize(vStWorldNorm);
            float rainStr = stFbm3(vec3(ep.x * 1.4, ep.y * 0.28, ep.z * 1.4));
            float edgeChip = stNoise3(ep * 6.5);
            float aoE = 1.0;
            #ifdef USE_AOMAP
              aoE = texture2D( aoMap, vAoMapUv ).r;
            #endif
            // Under-eave dark grime & soot tucked beneath downward-facing lintels/brackets/roof eaves
            float underEave = 1.0 - smoothstep(-0.55, 0.25, ewn.y);
            // Damp mossy splash grime near ground plinths (y < 2.9m)
            float baseGrime = (1.0 - smoothstep(0.0, 2.9, ep.y)) * (0.45 + 0.55 * rainStr);
            // Deepen carved relief shadows while lifting exposed moonlit chiselled ridges
            float recessDark = mix(${warmLimestone ? '0.46' : '0.52'}, 1.08, smoothstep(0.20, 0.84, aoE));
            float eaveAmp = ${paifangRoof ? '0.48' : '0.32'};
            float stain = underEave * (eaveAmp + 0.26 * rainStr) + baseGrime * 0.34;
            diffuseColor.rgb *= recessDark * (1.0 - stain) * (0.93 + (edgeChip - 0.5) * 0.14);
            ${warmLimestone ? `
            // V5 Warmer weathered aged-limestone undertones (#8c8a88..#989693) on beams/plinths vs cool moonlit nosing ridges!
            float moonRidge = smoothstep(0.45, 0.88, aoE) * smoothstep(0.25, 0.85, ewn.y);
            float warmVein = stFbm3(ep * 0.55 + vec3(2.1, 0.8, 3.7));
            vec3 warmTint = mix(vec3(1.10, 1.04, 0.94), vec3(1.03, 1.00, 0.95), warmVein);
            diffuseColor.rgb *= mix(warmTint, vec3(0.96, 1.01, 1.10), moonRidge * 0.72);
            diffuseColor.rgb += vec3(0.055, 0.062, 0.075) * moonRidge * smoothstep(0.32, 0.78, edgeChip);` : ''}
            // Faint cold lichen strictly in damp lower plinth crevices
            float eMoss = baseGrime * (1.0 - smoothstep(0.30, 0.72, aoE)) * 0.38;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.095, 0.08), eMoss);
          }`
        );
    }

    if (lionStone) {
      // V4 Guardian Lion Sculpted Tang Granite: chiselled tool-mark grain, occluded stone cavities
      // (deep cool-slate recessed mouth/eyes rather than flat black), directional edge wear!
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 lp = vStWorldPos;
            vec3 lwn = normalize(vStWorldNorm);
            float chisel = stNoise3(lp * 22.0);
            float microTooth = stNoise3(lp * 48.0);
            float streakL = stFbm3(vec3(lp.x * 2.2, lp.y * 0.45, lp.z * 2.2));
            float aoL = 1.0;
            #ifdef USE_AOMAP
              aoL = texture2D( aoMap, vAoMapUv ).r;
            #endif
            // V4.5 Deep chiselled Tang granite cavity contrast (mouth, eye sockets, under brow & spiral mane grooves!)
            float cavityNorm = smoothstep(0.14, 0.86, aoL);
            float cavityContrast = mix(0.20, 1.18, pow(cavityNorm, 1.38));
            float edgeWear = smoothstep(0.54, 0.88, aoL) * smoothstep(0.08, 0.78, lwn.y + 0.35 * lwn.z);
            diffuseColor.rgb *= cavityContrast * (0.88 + (chisel - 0.5) * 0.20 + (microTooth - 0.5) * 0.12 - streakL * 0.12);
            // Crisp moonlit chiselled brow/fang/mane edge wear + deep occluded dark-slate cavity floor
            diffuseColor.rgb += vec3(0.11, 0.125, 0.15) * edgeWear;
            diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.009, 0.012, 0.018));
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          {
            float aoLR = 1.0;
            #ifdef USE_AOMAP
              aoLR = texture2D( aoMap, vAoMapUv ).r;
            #endif
            float toothR = stNoise3(vStWorldPos * 26.0);
            // Polished moon-worn carved ridges (~0.62), gritty chisel crevices (~0.95)
            roughnessFactor = clamp(mix(0.95, 0.62, smoothstep(0.24, 0.84, aoLR)) + (toothR - 0.5) * 0.10, 0.52, 0.97);
          }`
        );
    }

    if (petrificationVein) {
      // V4 Partial-Petrification Mineral-Growth Shader: fine brittle hairline cracks + delicate
      // crystalline mineral veining concentrated at feet/hem & reaching hands/fingers (subtle, never zebra-marbled!)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 pp = vStWorldPos;
            vec3 pl = vStLocalPos;
            float crackF = abs(stFbm3(pp * 14.5) - 0.5) * 2.0;
            float fineCrack = 1.0 - smoothstep(0.008, 0.042, crackF);
            float veinF = abs(stFbm3(pp * 11.2 + vec3(4.3, 1.7, 2.9)) - 0.5) * 2.0;
            float mineralVein = 1.0 - smoothstep(0.008, 0.046, veinF);
            float grainP = stNoise3(pp * 30.0);
            float macroP = stFbm3(pp * 2.4);

            // Directional calcification front: strongest at base/knees (y < 0.48) AND outer fingers/hands
            float baseCalc = 1.0 - smoothstep(0.14, 0.72, pl.y);
            float limbReach = smoothstep(0.32, 0.76, length(pl.xz));
            float calcMask = clamp(max(baseCalc * 0.80, limbReach * 0.92) + (macroP - 0.5) * 0.16, 0.0, 1.0);

            // Weathered charcoal-ash torso smoothly calcifying to pale lunar limestone at hands & hem
            vec3 torsoTint = diffuseColor.rgb * vec3(0.84, 0.87, 0.92);
            vec3 calcTint = diffuseColor.rgb * vec3(1.12, 1.16, 1.24);
            vec3 outCol = mix(torsoTint, calcTint, calcMask);

            // Subtle frost-mineral veins strictly along calcified joints/extremities + hairline stone fractures
            outCol = mix(outCol, vec3(0.66, 0.74, 0.86), mineralVein * (0.04 + 0.18 * calcMask));
            outCol *= (1.0 - fineCrack * (0.16 + 0.18 * calcMask));
            // Ground contact-shadow darkening right where knees/robes compress into steps
            float baseContact = mix(0.60, 1.0, smoothstep(0.0, 0.26, pl.y));
            diffuseColor.rgb = outCol * baseContact * (0.93 + (grainP - 0.5) * 0.12);
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          {
            float baseR = 1.0 - smoothstep(0.18, 0.88, vStLocalPos.y);
            float limbR = smoothstep(0.26, 0.72, length(vStLocalPos.xz));
            float cMask = clamp(max(baseR * 0.85, limbR * 0.90), 0.0, 1.0);
            // Calcified crystal-quartz extremities catch crisper moonlight (~0.62) vs matte ash torso (~0.92)
            roughnessFactor = clamp(mix(0.92, 0.62, cMask), 0.54, 0.96);
          }`
        );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        vec3 stWN = normalize( transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ) );
        float stSouthBounce = clamp( dot( stWN, normalize( vec3( 0.16, 0.42, 0.89 ) ) ) * 0.5 + 0.5, 0.0, 1.0 );
        float stUpBounce = clamp( stWN.y * 0.5 + 0.5, 0.0, 1.0 );
        float stRim = pow( 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 ), 2.35 );

        // Multiplied by diffuseColor.rgb and injected BEFORE aomap_fragment so crevices stay dark!
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uStBounceCol * ( 0.30 + 0.55 * stSouthBounce + 0.15 * stUpBounce );
        reflectedLight.indirectSpecular += uStRimCol * stRim * ( 0.45 + 0.55 * stUpBounce ) * ( 1.0 - material.roughness * 0.45 );

        if ( uStPlaqueLift > 0.01 ) {
          float glyphMask = smoothstep( 0.26, 0.56, diffuseColor.r );
          // Deepen dark carved slate tablet cavity behind bright chiselled pale-silver 「登月阶」 glyphs!
          reflectedLight.directDiffuse *= mix( 0.55, 1.08, glyphMask );
          reflectedLight.indirectDiffuse *= mix( 0.48, 1.05, glyphMask );
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 0.54, 0.64, 0.80 ) * glyphMask * uStPlaqueLift * ( 0.55 + 0.45 * stSouthBounce );
        }
      }`
    );
  };

  mat.customProgramCacheKey = () =>
    `stairs_v5_${cacheTag}_${proceduralGranite ? 'g' : ''}${proceduralBronze ? 'b' : ''}${stepRelief ? 's' : ''}${eaveWeathering ? 'e' : ''}${warmLimestone ? 'w' : ''}${paifangRoof ? 'r' : ''}${lionStone ? 'l' : ''}${petrificationVein ? 'p' : ''}_${plaqueGlyphLift > 0 ? 1 : 0}`;
  mat.needsUpdate = true;
  return mat;
}
