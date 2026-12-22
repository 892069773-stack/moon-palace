// V3 Real-Scan Poly Haven CC0 Triplanar Volcanic Basalt & Altitude Hoarfrost Strata Material (#135):
// Combines:
//   1) Real photo-scanned CC0 `cliff` (`cliff_side`) + `moss_rock` (`lichen_rock`) PBR maps
//      via fast World-Space Triplanar Projection (skipping inactive axes with bw < 0.08 -> 60 FPS!)
//      and true Tangent-to-World Normal Blending (killing all procedural blur on cliffs & causeway!).
//   2) Near-terrain macro baked PBR maps (`terrain_4k_{albedo,normal,orm}.png`) over
//      X ∈ [-900, 900], Z ∈ [-1300, 600] for macro HBAO, canyon crevices & geological strata.
//   3) World-space low-frequency breakup + altitude lunar hoarfrost strata (寒霜岩层) on high crags.
//   4) Strictly matte flat valley/plateau roughness (0.85..0.96 -> ZERO cow-spots, preserving R4-P1-01!);
//      crisp wet obsidian mineral sheen ONLY on near steep rock fractures.

export function createTriplanarRockMaterial(THREE, opts = {}) {
  const {
    baseColor = 0x10141c,
    roughness = 0.86,
    metalness = 0.05,
    flatShading = false,
    bakedMaps = null, // optional { normal, orm, albedo } near-terrain macro maps
    scanMaps = null,  // optional { cliff: { diff, nor, rough }, moss: { diff, nor, rough } } Poly Haven CC0 scans
    moonDir = null,   // MOON_DIR for controlled grazing cliff rim & eclipse response
  } = opts;

  const hasBaked = Boolean(bakedMaps && bakedMaps.normal && bakedMaps.orm && bakedMaps.albedo);
  const hasScans = Boolean(
    scanMaps &&
    scanMaps.cliff?.diff && scanMaps.cliff?.nor && scanMaps.cliff?.rough &&
    scanMaps.moss?.diff && scanMaps.moss?.nor && scanMaps.moss?.rough
  );

  const sharedUniforms = {
    uMoonLightDir: { value: (moonDir ? moonDir.clone() : new THREE.Vector3(-0.426, 0.669, -0.609)).normalize() },
    uEclipse: { value: 0 },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness,
    metalness,
    flatShading,
  });
  mat.userData.v4Uniforms = sharedUniforms;

  const previousRockCompile = mat.onBeforeCompile;
  const previousRockKey = mat.customProgramCacheKey();

  mat.onBeforeCompile = function (shader, renderer) {
    previousRockCompile.call(this, shader, renderer);
    shader.uniforms.uMoonLightDir = sharedUniforms.uMoonLightDir;
    shader.uniforms.uEclipse = sharedUniforms.uEclipse;
    if (hasBaked) {
      shader.uniforms.uTerrainNormal4K = { value: bakedMaps.normal };
      shader.uniforms.uTerrainOrm4K = { value: bakedMaps.orm };
      shader.uniforms.uTerrainAlbedo4K = { value: bakedMaps.albedo };
    }
    if (hasScans) {
      shader.uniforms.uCliffDiff = { value: scanMaps.cliff.diff };
      shader.uniforms.uCliffNor = { value: scanMaps.cliff.nor };
      shader.uniforms.uCliffArm = { value: scanMaps.cliff.rough };
      shader.uniforms.uMossDiff = { value: scanMaps.moss.diff };
      shader.uniforms.uMossNor = { value: scanMaps.moss.nor };
      shader.uniforms.uMossArm = { value: scanMaps.moss.rough };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 triWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          triWp = instanceMatrix * triWp;
        #endif
        triWp = modelMatrix * triWp;
        vTriWorldPos = triWp.xyz;
        vec3 triWn = objectNormal;

        #ifdef USE_INSTANCING
          mat3 triIM = mat3(instanceMatrix);

          triWn /= max(vec3(
            dot(triIM[0], triIM[0]),
            dot(triIM[1], triIM[1]),
            dot(triIM[2], triIM[2])
          ), vec3(1e-12));

          triWn = triIM * triWn;
        #endif

        mat3 triMM = mat3(modelMatrix);

        triWn /= max(vec3(
          dot(triMM[0], triMM[0]),
          dot(triMM[1], triMM[1]),
          dot(triMM[2], triMM[2])
        ), vec3(1e-12));

        vTriWorldNormal = normalize(triMM * triWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;
        uniform vec3 uMoonLightDir;
        uniform float uEclipse;
        ${hasBaked ? `
        uniform sampler2D uTerrainNormal4K;
        uniform sampler2D uTerrainOrm4K;
        uniform sampler2D uTerrainAlbedo4K;
        ` : ''}
        ${hasScans ? `
        uniform sampler2D uCliffDiff;
        uniform sampler2D uCliffNor;
        uniform sampler2D uCliffArm;
        uniform sampler2D uMossDiff;
        uniform sampler2D uMossNor;
        uniform sampler2D uMossArm;
        ` : ''}

        float triHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float triNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = triHash(i);
          float b = triHash(i + vec2(1.0, 0.0));
          float c = triHash(i + vec2(0.0, 1.0));
          float d = triHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        // V5.1 — Organic Non-Periodic Directional Volcanic Basalt Geology + Footprint LOD (#199):
        // Uses footprint-dependent LOD fade to cleanly attenuate horizontal bedding contacts & fine
        // splinters at large pixel footprints (hero/city steep peaks -> ZERO horizontal cadence!)
        // while keeping non-periodic chiseled volcanic rock dihedrals crisp at all distances!
        // Returns:
        // x = macro angular rock relief height in meters (drives screen-space cotangent normals)
        // y = fracture cavity / crevice mask
        // z = exposed fractured bedding-contact lip
        // w = rock-mass mineral variation
        vec4 triBasaltGeology(vec3 p, float lodFade) {
          // Multi-scale domain warp & geological fold distortion
          float warpA = triNoise(p.xz * 0.0085 + vec2(4.9, 2.4));
          float warpB = triNoise(p.xz * 0.0220 + vec2(7.1, 8.3));
          float warpY = triNoise(vec2(p.x * 0.011 - p.z * 0.009, p.y * 0.014));
          // Discrete fault-block vertical offset breaks continuous horizontal contour rings!
          float faultShift = (triNoise(p.xz * 0.0055 + vec2(-3.1, 6.2)) - 0.5) * 26.0;

          float bedY = p.y
                     + p.x * 0.115
                     - p.z * 0.082
                     + (warpA - 0.5) * 16.5
                     + (warpB - 0.5) * 4.8
                     + faultShift;

          // Contact k = 16.5*k + jitter(k), jitter ∈ [-4.25, 4.25) -> vertical interval in [8, 25] m.
          float k = floor(bedY / 16.5 + 0.5);
          float jitter = (triHash(vec2(k, 41.73)) - 0.5) * 8.5;
          float contact = bedY - k * 16.5 - jitter;

          float bedPixel = max(fwidth(bedY), 0.04);
          float bedAA = min(bedPixel * 0.65, 1.35);
          // Footprint-LOD strictly kills periodic horizontal bedding cadence at hero/city mountain distances!
          float beddingLod = (1.0 - lodFade * 0.96) * (1.0 - smoothstep(1.4, 4.5, bedPixel));

          // Gate bedding seams organically so contacts emerge on close-range exposed ledges only
          float strataPresence = smoothstep(0.28, 0.80, triNoise(vec2(p.x * 0.014 + p.z * 0.011, p.y * 0.016) + vec2(warpA * 1.4, -warpB)));

          float seam = (1.0 - smoothstep(0.16, 0.88 + bedAA, abs(contact))) * beddingLod * strataPresence;
          float lip  = (1.0 - smoothstep(0.14, 1.10 + bedAA, abs(contact - 1.15))) * beddingLod * strataPresence;

          float bedIndex = k - (1.0 - step(0.0, contact));
          float mineral = mix(warpY, triHash(vec2(bedIndex, 73.19)), 0.55 * beddingLod);

          // 3-scale NON-PERIODIC angular ridged volcanic rock cleavage facets (chiseled crags, ZERO grid!):
          vec2 q1 = vec2(
             p.x * 0.0145 + p.z * 0.0090 + p.y * 0.0042,
            -p.x * 0.0082 + p.z * 0.0165 + p.y * 0.0102
          ) + vec2((warpA - 0.5) * 1.55, (warpY - 0.5) * 1.35);
          float r1 = 1.0 - abs(triNoise(q1) * 2.0 - 1.0); // macro 55-80 m cliff dihedral ribs

          vec2 q2 = vec2(
             p.x * 0.034 - p.z * 0.023 + p.y * 0.015,
             p.x * 0.020 + p.z * 0.036 - p.y * 0.020
          ) + vec2((warpB - 0.5) * 1.35, (warpA - 0.5) * 1.20) + vec2(11.3, -7.8);
          float r2 = 1.0 - abs(triNoise(q2) * 2.0 - 1.0); // medium 22-34 m fractured basalt planes

          vec2 q3 = vec2(
            -p.x * 0.068 + p.z * 0.049 + p.y * 0.034,
             p.x * 0.052 + p.z * 0.064 + p.y * 0.028
          ) + vec2((warpY - 0.5) * 1.1, (warpB - 0.5) * 1.1) + vec2(-19.4, 14.2);
          float r3 = 1.0 - abs(triNoise(q3) * 2.0 - 1.0); // fine 10-16 m rock splinters

          // Distance & footprint anti-aliasing per fracture scale
          float vis2 = (1.0 - smoothstep(0.18, 0.55, max(length(fwidth(q2)), 0.001))) * (1.0 - lodFade * 0.35);
          float vis3 = (1.0 - smoothstep(0.16, 0.48, max(length(fwidth(q3)), 0.001))) * (1.0 - lodFade * 0.85);

          // Sharp angular cliff ridges (r^1.55) & incised diagonal rock cracks (1 - r)
          float crag1 = pow(r1, 1.55);
          float crag2 = pow(r2, 1.65) * vis2;
          float crag3 = pow(r3, 1.75) * vis3;

          float crack1 = smoothstep(0.84, 0.99, 1.0 - r1) * 0.52;
          float crack2 = smoothstep(0.80, 0.98, 1.0 - r2) * 0.48 * vis2;

          float cavity = clamp(seam * 0.58 + crack1 + crack2, 0.0, 1.0);

          float relief =
              (crag1 - 0.35) * 4.40
            + (crag2 - 0.35) * 2.05
            + (crag3 - 0.35) * 0.90
            - seam * 0.36
            + lip * 0.20;

          return vec4(relief, cavity, lip, mineral);
        }

        float basaltFace(vec2 uv, float isSide) {
          if (isSide > 0.5) {
            float colFrac = fract(uv.x * 0.34);
            float jointGroove = smoothstep(0.0, 0.10, colFrac) * (1.0 - smoothstep(0.90, 1.0, colFrac));
            float stria = triNoise(vec2(uv.x * 1.8, uv.y * 0.12));
            float micro = 1.0 - abs(triNoise(uv * 0.18) * 2.0 - 1.0);
            return (0.28 + 0.42 * stria + 0.30 * micro * micro) * (0.42 + 0.58 * jointGroove);
          }
          float n1 = 1.0 - abs(triNoise(uv * 0.055) * 2.0 - 1.0);
          float n2 = triNoise(uv * 0.19 + vec2(n1 * 1.1));
          return n1 * n1 * 0.52 + n2 * 0.48;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vTriWorldNormal);
        vec3 bw = pow(abs(wn), vec3(5.0));
        bw /= max(bw.x + bw.y + bw.z, 1e-4);

        float triCamDist = length(cameraPosition - vTriWorldPos);
        float triDistFade = 1.0 - smoothstep(130.0, 920.0, triCamDist);

        // Low-frequency world-space breakup (oblique & domain-warped — ZERO horizontal cadence!)
        float macroBreak = triNoise(vTriWorldPos.xz * 0.011 + vec2(3.7, -2.1));
        float strataBreak = triNoise(vec2(
          vTriWorldPos.x * 0.014 - vTriWorldPos.y * 0.012 + macroBreak * 1.4,
          vTriWorldPos.z * 0.014 + vTriWorldPos.y * 0.009 - macroBreak * 1.1
        ));
        float steepCliff = 1.0 - smoothstep(0.30, 0.70, abs(wn.y));

        // V5 — Keep geological facets alive through hero/overview distances.
        // Do not tie these to the near-field scanned-normal fade.
        float geoSlope = 1.0 - smoothstep(0.48, 0.89, abs(wn.y));

        float geoAltitude = smoothstep(
          8.0, 48.0, vTriWorldPos.y
        );

        float geoDistance = 1.0 - smoothstep(
          1550.0, 3300.0, triCamDist
        );

        float geoMask = geoSlope * geoAltitude * geoDistance;

        // Evaluate derivatives & pixel footprint unconditionally outside divergent branches (#199).
        vec3 geoDx = dFdx(vTriWorldPos);
        vec3 geoDy = dFdy(vTriWorldPos);
        float rockFootprint = max(length(geoDx), length(geoDy));
        float lodFade = smoothstep(0.30, 1.20, rockFootprint);

        vec4 geoData = triBasaltGeology(vTriWorldPos, lodFade);

        float geoCavity = geoData.y * geoMask;
        float geoLip = geoData.z * geoMask;
        float geoMineral = (geoData.w - 0.5) * geoMask;

        float geoHx = dFdx(geoData.x);
        float geoHy = dFdy(geoData.x);

        vec3 geoR1 = cross(geoDy, wn);
        vec3 geoR2 = cross(wn, geoDx);

        float geoDet = dot(geoDx, geoR1);

        vec3 geoGradient = sign(geoDet)
                         * (geoHx * geoR1 + geoHy * geoR2)
                         / max(abs(geoDet), 1e-7);

        // Bound extreme grazing-angle derivatives.
        geoGradient /= max(1.0, length(geoGradient) / 0.65);

        float rockVal = 0.0;
        float scanAO = 1.0;
        float scanRough = 0.88;
        float frostMask = 0.0;
        vec3 scanWorldPerturb = vec3(0.0);

        ${hasScans ? `
        // Real Poly Haven CC0 scanned rock triplanar sampling (skipping inactive axes for 60 FPS!)
        // cliff_side on sheer vertical cliffs (~18m tiling) + lichen_rock on crags/slopes (~11m tiling)
        float mossMix = clamp((1.0 - steepCliff * 0.72) * (0.35 + 0.65 * macroBreak), 0.12, 0.88);
        vec3 cDiffSum = vec3(0.0);
        vec3 mDiffSum = vec3(0.0);
        vec2 cArmSum = vec2(0.0);
        vec2 mArmSum = vec2(0.0);
        float cScale = 0.052;
        float mScale = 0.088;

        if (bw.x > 0.08) {
          vec2 uvC = vTriWorldPos.zy * cScale;
          vec2 uvM = vTriWorldPos.zy * mScale;
          cDiffSum += texture2D(uCliffDiff, uvC).rgb * bw.x;
          mDiffSum += texture2D(uMossDiff, uvM).rgb * bw.x;
          cArmSum  += texture2D(uCliffArm, uvC).rg * bw.x;
          mArmSum  += texture2D(uMossArm, uvM).rg * bw.x;
          if (triDistFade > 0.02) {
            vec2 ntC = texture2D(uCliffNor, uvC).rg * 2.0 - 1.0;
            vec2 ntM = texture2D(uMossNor, uvM).rg * 2.0 - 1.0;
            vec2 nt = mix(ntC, ntM, mossMix);
            scanWorldPerturb += vec3(0.0, nt.y, nt.x) * bw.x;
          }
        }
        if (bw.y > 0.08) {
          vec2 uvC = vTriWorldPos.xz * cScale;
          vec2 uvM = vTriWorldPos.xz * mScale;
          cDiffSum += texture2D(uCliffDiff, uvC).rgb * bw.y;
          mDiffSum += texture2D(uMossDiff, uvM).rgb * bw.y;
          cArmSum  += texture2D(uCliffArm, uvC).rg * bw.y;
          mArmSum  += texture2D(uMossArm, uvM).rg * bw.y;
          if (triDistFade > 0.02) {
            vec2 ntC = texture2D(uCliffNor, uvC).rg * 2.0 - 1.0;
            vec2 ntM = texture2D(uMossNor, uvM).rg * 2.0 - 1.0;
            vec2 nt = mix(ntC, ntM, mossMix);
            scanWorldPerturb += vec3(nt.x, 0.0, nt.y) * bw.y;
          }
        }
        if (bw.z > 0.08) {
          vec2 uvC = vTriWorldPos.xy * cScale;
          vec2 uvM = vTriWorldPos.xy * mScale;
          cDiffSum += texture2D(uCliffDiff, uvC).rgb * bw.z;
          mDiffSum += texture2D(uMossDiff, uvM).rgb * bw.z;
          cArmSum  += texture2D(uCliffArm, uvC).rg * bw.z;
          mArmSum  += texture2D(uMossArm, uvM).rg * bw.z;
          if (triDistFade > 0.02) {
            vec2 ntC = texture2D(uCliffNor, uvC).rg * 2.0 - 1.0;
            vec2 ntM = texture2D(uMossNor, uvM).rg * 2.0 - 1.0;
            vec2 nt = mix(ntC, ntM, mossMix);
            scanWorldPerturb += vec3(nt.x, nt.y, 0.0) * bw.z;
          }
        }

        // Extract rich photogrammetric luminance & crevice micro-contrast (re-graded into cold volcanic basalt!)
        float cLuma = dot(cDiffSum, vec3(0.299, 0.587, 0.114));
        float mLuma = dot(mDiffSum, vec3(0.299, 0.587, 0.114));
        // Stretch scanned dynamic range cleanly for crisp dark basalt fracture separation
        float cNorm = clamp((cLuma - 0.04) * 2.6, 0.0, 1.0);
        float mNorm = clamp((mLuma - 0.02) * 3.1, 0.0, 1.0);
        // V5.1 Footprint-LOD anti-tiling (#199): at large pixel footprints (hero/city steep peaks),
        // smoothly dissolve periodic 11–19 m tiled scan albedo/AO/normals into non-periodic macro
        // volcanic geology (kills residual horizontal cliff_side AO/albedo banding completely!)
        float macroTone = clamp(0.30 + 0.28 * macroBreak + 0.20 * geoData.w, 0.0, 1.0);
        cNorm = mix(cNorm, macroTone, lodFade * 0.90);
        mNorm = mix(mNorm, macroTone, lodFade * 0.85);
        rockVal = mix(cNorm, mNorm, mossMix);
        // Preserve authentic dark volcanic basalt mean AO (~0.42) so far peaks stay dramatic obsidian-slate!
        scanAO = mix(mix(cArmSum.r, mArmSum.r, mossMix), 0.36 + 0.22 * macroBreak, lodFade * 0.92);
        scanRough = mix(mix(cArmSum.g, mArmSum.g, mossMix), 0.88, lodFade * 0.65);
        scanWorldPerturb *= (1.0 - lodFade * 0.88);

        // Lichen/mineral bright speckles in moss_rock naturally drive altitude hoarfrost strata!
        float lichenBright = smoothstep(0.32, 0.78, mNorm);
        // High-altitude frost strata (y > 246m crags + subtle ledge frost along upper cliff steps y > 135m)
        float highPeakFrost = smoothstep(248.0, 340.0, vTriWorldPos.y) * smoothstep(0.45, 0.85, wn.y);
        float strataFrost = smoothstep(130.0, 232.0, vTriWorldPos.y) * smoothstep(0.62, 0.90, wn.y) * smoothstep(0.50, 0.86, strataBreak) * 0.48;
        // Keep flat plaza/palace pads strictly frost-free (pads sit at y=239.85, |x|<275, z∈[-1015,-298])
        float inPad = step(abs(vTriWorldPos.x), 275.0) * step(-1015.0, vTriWorldPos.z) * step(vTriWorldPos.z, -296.0) * step(236.0, vTriWorldPos.y) * step(vTriWorldPos.y, 244.0);
        frostMask = clamp((highPeakFrost + strataFrost) * (0.45 + 0.55 * lichenBright) * (1.0 - inPad), 0.0, 0.72);
        ` : `
        if (bw.x > 0.08) rockVal += basaltFace(vTriWorldPos.zy, 1.0) * bw.x;
        if (bw.y > 0.08) rockVal += basaltFace(vTriWorldPos.xz, 0.0) * bw.y;
        if (bw.z > 0.08) rockVal += basaltFace(vTriWorldPos.xy, 1.0) * bw.z;
        `}

        // Deep cohesive volcanic black obsidian/slate basalt (cold nocturnal range; zero warm orange rock!)
        vec3 colCrevice = vec3(0.008, 0.011, 0.018);
        vec3 colBasalt  = vec3(0.024, 0.031, 0.045);
        vec3 colEdge    = vec3(0.056, 0.068, 0.092);
        vec3 colFrost   = vec3(0.24, 0.30, 0.42); // restrained cold lunar hoarfrost rime on high ridges

        vec3 rockCol = mix(colCrevice, colBasalt, smoothstep(0.14, 0.60, rockVal));
        rockCol = mix(rockCol, colEdge, smoothstep(0.60, 0.94, rockVal) * (0.65 + 0.35 * steepCliff));
        // Macro crevice occlusion from real scanned ARM R-channel
        rockCol *= (0.58 + 0.42 * scanAO);
        // World-space low-frequency tonal variation (kills long-range repetition!)
        rockCol *= (0.82 + 0.34 * macroBreak);
        // Dust upper crag ledges & ridges with delicate hoarfrost strata
        rockCol = mix(rockCol, colFrost, frostMask * 0.52);

        float valleyDark = 1.0 - smoothstep(-5.0, 50.0, vTriWorldPos.y);
        rockCol *= mix(1.0, 0.56, valleyDark);

        float bakedW = 0.0;
        vec2 bakedUv = vec2(0.0);
        vec3 bakedOrm = vec3(1.0, 0.90, 0.04);
        ${hasBaked ? `
        bakedUv = vec2((vTriWorldPos.x + 900.0) / 1800.0, (vTriWorldPos.z + 1300.0) / 1900.0);
        float edgeX = smoothstep(0.0, 0.07, bakedUv.x) * (1.0 - smoothstep(0.93, 1.0, bakedUv.x));
        float edgeZ = smoothstep(0.0, 0.07, bakedUv.y) * (1.0 - smoothstep(0.93, 1.0, bakedUv.y));
        bakedW = edgeX * edgeZ;
        if (bakedW > 0.002) {
          vec3 alb4k = texture2D(uTerrainAlbedo4K, bakedUv).rgb;
          bakedOrm = texture2D(uTerrainOrm4K, bakedUv).rgb;
          // Fuse macro geological albedo with crisp real-scanned rock micro-structure
          vec3 blended4k = mix(alb4k * (0.62 + 0.72 * rockVal), rockCol, 0.52);
          rockCol = mix(rockCol, blended4k, bakedW * 0.85);
          // Apply raytraced near-terrain HBAO + crevice darkening cleanly
          rockCol *= mix(1.0, 0.46 + 0.54 * bakedOrm.r, bakedW);
        }
        ` : ''}

        // Apply after baked-map blending so broad baked albedo cannot
        // wash out the geological contact lines.
        rockCol *= 1.0 - geoCavity * 0.48;

        rockCol *= 1.0 + geoMineral * 0.22;

        rockCol += vec3(0.007, 0.010, 0.016) * geoLip;

        diffuseColor.rgb = rockCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Flat valley/plateau strictly matte (0.85..0.96 -> ZERO cow-spots!); wet sheen ONLY on steep cliffs
        float cliffSheen = steepCliff * smoothstep(0.46, 0.88, rockVal) * triDistFade;
        float baseMatte = mix(0.95, 0.85, clamp(1.0 - scanRough * 0.65 + rockVal * 0.35, 0.0, 1.0));
        float procRough = clamp(mix(baseMatte, 0.46, cliffSheen) + (1.0 - triDistFade) * 0.10, 0.46, 0.97);
        // Subtle crisp frost glint on high crags without breaking flat ground matteness
        procRough = mix(procRough, 0.68, frostMask * 0.55 * triDistFade);
        // V7: Distance-surviving glacial volcanic ridge specular catch on high alpine peaks (y > 155 m,
        // strictly broken by non-periodic geoCavity/geoData.w -> zero horizontal striping, zero flat-pad lift!)
        float alpineGlint = smoothstep(155.0, 315.0, vTriWorldPos.y)
                          * smoothstep(0.30, 0.84, wn.y)
                          * (0.42 + 0.58 * geoData.w)
                          * (1.0 - geoCavity * 0.85)
                          * geoDistance;
        procRough = mix(procRough, 0.50, clamp(alpineGlint * 0.62, 0.0, 0.62));
        roughnessFactor = mix(procRough, clamp(mix(bakedOrm.g, procRough, 0.48), 0.46, 0.97), bakedW * 0.80);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 finalWorldN = normalize(vTriWorldNormal);
        ${hasBaked ? `
        if (bakedW > 0.002) {
          vec3 n4k = normalize(texture2D(uTerrainNormal4K, bakedUv).rgb * 2.0 - 1.0);
          float topMix = smoothstep(0.18, 0.52, abs(finalWorldN.y));
          finalWorldN = normalize(mix(finalWorldN, n4k, bakedW * topMix * 0.72));
        }
        ` : ''}
        ${hasScans ? `
        if (triDistFade > 0.02) {
          // Real photo-scanned triplanar tangent-to-world rock normal detail (zero procedural noise blur!)
          float scanNrmStr = mix(0.55, 0.95, steepCliff) * triDistFade;
          finalWorldN = normalize(finalWorldN + scanWorldPerturb * scanNrmStr);
        }
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(finalWorldN, 0.0)).xyz), 0.85));
        ` : `
        if (triDistFade > 0.02) {
          vec3 triDpDx = dFdx(vTriWorldPos);
          vec3 triDpDy = dFdy(vTriWorldPos);
          float triDhDx = dFdx(rockVal);
          float triDhDy = dFdy(rockVal);
          vec3 triGeoN = normalize(vTriWorldNormal);
          vec3 triR1 = cross(triDpDy, triGeoN);
          vec3 triR2 = cross(triGeoN, triDpDx);
          float triDet = dot(triDpDx, triR1);
          if (abs(triDet) > 1e-6) {
            vec3 triGrad = sign(triDet) * (triDhDx * triR1 + triDhDy * triR2);
            vec3 worldBumped = normalize(abs(triDet) * triGeoN - triGrad * (1.35 * triDistFade));
            normal = normalize(mix(normal, normalize((viewMatrix * vec4(worldBumped, 0.0)).xyz), 0.48 * triDistFade));
          }
        }
        `}

        // V5 — Shared organic macro fracture orientation (survives hero/overview distances!).
        vec3 geoDelta = geoGradient * (0.68 * geoMask);

        finalWorldN = normalize(finalWorldN - geoDelta);

        vec3 geoDeltaV = (
          viewMatrix * vec4(geoDelta, 0.0)
        ).xyz;

        normal = normalize(normal - geoDeltaV);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // V5 Sculpted Grazing Cliff Rim, Directional Fractured Basalt Relief & Eclipse Distance Falloff (#183):
        // Calibrated in linear radiance for ACES Filmic: breaks smooth mountain ribbons into fractured
        // geological facets while attenuating distant eclipse red spill so lower city & stair retain crisp contrast!
        vec3 rimV = normalize(cameraPosition - vTriWorldPos);
        float cliffFres = pow(
          1.0 - clamp(dot(finalWorldN, rimV), 0.0, 1.0),
          2.35
        );
        float moonSide = smoothstep(-0.22, 0.78, dot(finalWorldN, uMoonLightDir));
        // Raking oblique basalt ribs & upturned strata ledges catch lunar sky & cloud-sea bounce on south faces
        float facetRib = smoothstep(0.08, 0.68, abs(finalWorldN.x)) * 0.82 + smoothstep(0.0, 0.58, finalWorldN.y) * 0.62;
        float fractureHigh = smoothstep(0.22, 0.82, rockVal) * (0.48 + 0.52 * strataBreak);
        float ridgeElev = smoothstep(10.0, 145.0, vTriWorldPos.y);
        float creviceMask = pow(clamp(scanAO, 0.0, 1.0), 1.30) * mix(1.0, pow(clamp(bakedOrm.r, 0.0, 1.0), 1.22), bakedW);
        // Distance red-falloff during eclipse (preserves crisp cool-dark silhouettes far from the moon!)
        float eclLocal = uEclipse * (1.0 - 0.65 * smoothstep(520.0, 1450.0, triCamDist));
        // Crisp cool-silver nocturnal basalt rim on exposed cliff ribs (restrained blood-copper nearby on eclipse)
        vec3 rimColFull = vec3(0.185, 0.275, 0.445);
        vec3 rimColEcl  = vec3(0.205, 0.058, 0.048);
        vec3 rimCol = mix(rimColFull, rimColEcl, eclLocal);
        float cliffForm = steepCliff * ridgeElev * creviceMask;
        // Also gently sculpt high-contrast ridge crests flanking the lower city (y > 22m, steep slope)
        float ridgeCrest = smoothstep(0.55, 0.92, rockVal) * smoothstep(0.35, 0.82, finalWorldN.y) * smoothstep(24.0, 180.0, vTriWorldPos.y) * creviceMask * 0.35;
        float rimEnergy = (
            cliffFres * 0.48
          + moonSide * 0.29
          + facetRib * fractureHigh * 0.91
        ) * cliffForm + ridgeCrest;

        rimEnergy *= 1.0 - geoCavity * 0.56;

        // Restrained exposure of fractured ridges to lunar sky bounce.
        float geoRake = smoothstep(
          -0.12,
           0.68,
           dot(
             finalWorldN,
             normalize(vec3(-0.48, 0.69, 0.54))
           )
        );

        float geoExposure =
            geoMask
          * creviceMask
          * (1.0 - geoCavity * 0.74)
          * (0.30 + 0.70 * geoRake);

        rimEnergy += geoExposure * 0.072;
        rimEnergy += geoLip * geoRake * 0.075;

        // V7: Crisp broken alpine crest rim along high mountain silhouettes (y > 165 m, non-periodic!)
        // Gives hero.png & overview.png razor-crisp volcanic peak depth without brightening valleys.
        float alpinePeak = smoothstep(165.0, 325.0, vTriWorldPos.y)
                         * smoothstep(-0.08, 0.72, dot(finalWorldN, uMoonLightDir))
                         * pow(1.0 - clamp(dot(finalWorldN, rimV), 0.0, 1.0), 2.10)
                         * (1.0 - geoCavity * 0.84)
                         * (0.48 + 0.52 * geoData.w)
                         * geoDistance;
        vec3 alpineRimCol = mix(vec3(0.24, 0.36, 0.58), vec3(0.26, 0.075, 0.056), eclLocal);

        // Subtle cool valley-mist upward bounce along steep lower cliff skirts (y < 78m, 0 on flat city pad!)
        float lowMistSep = (1.0 - smoothstep(12.0, 78.0, vTriWorldPos.y)) * steepCliff * creviceMask * (0.45 + 0.55 * fractureHigh);
        vec3 lowMistCol = mix(vec3(0.062, 0.108, 0.205), vec3(0.055, 0.022, 0.032), eclLocal);
        totalEmissiveRadiance += rimCol * rimEnergy * (0.84 + 0.14 * eclLocal)
                               + alpineRimCol * alpinePeak * 0.36
                               + lowMistCol * lowMistSep * 0.64;`
      );
  };

  mat.customProgramCacheKey = () =>
    `${previousRockKey}|triplanar-v7-alpine-depth-${baseColor}-${flatShading}-${hasBaked ? '4k' : 'no4k'}-${hasScans ? 'ph' : 'proc'}`;
  return mat;
}
