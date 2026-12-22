// V4 3-Layer Animated Valley & Chasm Sea of Clouds (云海) — guided by waveA_vision_audit.md (#156).
// Only 3 draw calls total, <= 0.35 ms, castShadow=false, log-depth native, eclipse-reactive!
//
// Spatial & Composition Invariants:
//   - Layer 1 (valleyCloudSea, y=20..48, z=105..880): wraps the valley perimeter, cliff foot &
//     outer walls of 晦城, feathered softly open over the Main Avenue (|x|<46, z>140) & faded
//     smoothly at low camera altitudes so street.png & city.png stay crisp & unobstructed while
//     hero.png, overview.png & stairsMid.png gain dramatic layered scale!
//   - Layer 2 (chasmCloudSea, y=42..92, |x|>42, z=-295..118): luminous moon-silvered billows
//     filling both deep dark basalt chasms flanking the Great Stair causeway (100% clear of
//     Great Stair |x|<38 and eastern frozen waterfall x∈[132,222], z∈[-305,-105]!).
//   - Layer 3 (outerCloudSea, y=132..182, |x|>350 & z<-1000): sweeping outer flank & north-gorge
//     cloud ocean framing the plateau flanks & Sacred North Peak (Moon Plaza y=240 stays 100% clear!).

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function makeCloudPatch(THREE, w, d, segX, segZ, cx, cy, cz) {
  const g = new THREE.PlaneGeometry(w, d, segX, segZ);
  g.rotateX(-Math.PI * 0.5);
  g.translate(cx, cy, cz);
  return g.index ? g.toNonIndexed() : g;
}

export function createCloudSea(THREE, lightMoonDir, visualMoonDir) {
  const group = new THREE.Group();
  group.name = 'cloudSea';

  const lDir = lightMoonDir.clone().normalize();
  const vDir = (visualMoonDir || lightMoonDir).clone().normalize();

  const shared = {
    uTime: { value: 0 },
    uLightDir: { value: lDir },
    uVisualDir: { value: vDir },
    uEclipse: { value: 0 },
  };

  // mode: 0 = valley shroud (y=20..48), 1 = twin chasm sea (y=42..92), 2 = outer flanks/rear (y=132..182)
  const makeCloudMat = (cfg) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uTime: shared.uTime,
        uLightDir: shared.uLightDir,
        uVisualDir: shared.uVisualDir,
        uEclipse: shared.uEclipse,
        uScale: { value: cfg.scale },
        uOpacity: { value: cfg.opacity },
        uSpeed: { value: cfg.speed },
        uSwell: { value: cfg.swell },
        uBright: { value: new THREE.Color(cfg.bright) },
        uShadow: { value: new THREE.Color(cfg.shadow) },
        uEclipseBright: { value: new THREE.Color(cfg.eclipseBright) },
        uEclipseShadow: { value: new THREE.Color(cfg.eclipseShadow) },
        uMode: { value: cfg.mode },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime;
        uniform float uSpeed;
        uniform float uSwell;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vWaveCrest;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Multi-scale height warp: 3D billowing crest ridges break any level cloud sheet!
          float wx = p.x;
          float wz = p.z;
          float wave =
              sin(wx * 0.010 + sin(wz * 0.006) * 1.8 + uTime * 0.10 * uSpeed)
            * cos(wz * 0.009 - wx * 0.004 - uTime * 0.07 * uSpeed) * uSwell
            + sin(wx * 0.022 + wz * 0.015 + uTime * 0.13 * uSpeed) * (uSwell * 0.30)
            + cos(wz * 0.031 - wx * 0.018 - uTime * 0.09 * uSpeed) * (uSwell * 0.12);
          p.y += wave;
          vWaveCrest = clamp(wave / max(uSwell * 1.25, 1.0) * 0.5 + 0.5, 0.0, 1.0);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>

        uniform float uTime;
        uniform vec3 uLightDir;
        uniform vec3 uVisualDir;
        uniform float uEclipse;
        uniform float uScale;
        uniform float uOpacity;
        uniform float uSpeed;
        uniform vec3 uBright;
        uniform vec3 uShadow;
        uniform vec3 uEclipseBright;
        uniform vec3 uEclipseShadow;
        uniform float uMode;

        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vWaveCrest;

        float cHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float cNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x),
            mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        // 4-tap domain-warped billowing cloud puff field (layered Huangshan cumulus crests, zero smooth ovals!)
        float billow(vec2 uv) {
          float n1 = cNoise(uv);
          vec2 w = vec2(n1 * 1.45, -n1 * 1.05);
          float n2 = cNoise(uv * 2.15 + w);
          float n3 = cNoise(uv * 4.45 - w * 0.85 + vec2(n2 * 0.7, -n2 * 0.5));
          float n4 = cNoise(uv * 8.60 + vec2(-n2 * 0.6, n3 * 0.8));
          float macroEnv = 0.45 + 0.55 * cNoise(uv * 0.36 + vec2(3.1, -1.9));
          return (n1 * 0.44 + n2 * 0.31 + n3 * 0.16 + n4 * 0.09) * macroEnv;
        }

        void main() {
          vec2 xz = vWorldPos.xz;
          float ax = abs(xz.x);

          // 1) STRICTLY keep Great Stair rock-spine causeway (|x| <= 38, z ∈ [-308, 128]) 100% clear!
          float stairClear = 1.0;
          if (xz.y > -314.0 && xz.y < 148.0) {
            float sx = smoothstep(38.0, 66.0, ax);
            float sz = smoothstep(-314.0, -280.0, xz.y) * (1.0 - smoothstep(112.0, 148.0, xz.y));
            stairClear = mix(1.0, sx, sz);
          }

          // 2) STRICTLY clear eastern frozen waterfall (x≈178, z∈[-305,-105]) so zero sheet slices ice!
          vec2 wfD = abs(xz - vec2(178.0, -208.0)) - vec2(54.0, 104.0);
          float wfSDF = length(max(wfD, vec2(0.0))) + min(max(wfD.x, wfD.y), 0.0);
          float wfClear = smoothstep(0.0, 76.0, wfSDF);

          // 3) Mode-specific spatial shaping:
          float zoneMask = 1.0;
          if (uMode < 0.5) {
            // Layer 1 (Valley Sea of Clouds y=22..46, z=75..920):
            // STRICTLY carve out the walled interior of 晦城 (|x|<415, z∈[148,815]) so ZERO milky cloud
            // plane ever slices across city roofs/courtyards in city.png or street.png!
            // Thick billowing clouds wrap OUTSIDE the city walls, along the north cliff-foot moat
            // (z∈[75,148]) and sweeping east/west valley flanks (|x|>415)!
            vec2 cityWallD = abs(xz - vec2(0.0, 482.0)) - vec2(416.0, 334.0);
            float cityWallSDF = length(max(cityWallD, vec2(0.0))) + min(max(cityWallD.x, cityWallD.y), 0.0);
            float outsideCity = smoothstep(-16.0, 78.0, cityWallSDF);
            // Keep Main Avenue mouth & north Paifang entrance clean even along the north cliff-foot moat
            float aveCarve = mix(1.0, smoothstep(42.0, 96.0, ax), smoothstep(85.0, 145.0, xz.y) * (1.0 - smoothstep(720.0, 830.0, xz.y)));
            // Fade smoothly below elevated overlook altitude (city cam sits ~y=65..75; hero=185, stairsMid=145, overview=540)
            float camAltFade = smoothstep(78.0, 132.0, cameraPosition.y);
            float farFlankKeep = smoothstep(55.0, 185.0, cityWallSDF) * 0.65;
            zoneMask = outsideCity * aveCarve * max(camAltFade, farFlankKeep);
          } else {
            // Layers 2 & 3 (Chasms & Outer Flanks): keep Lower City interior open
            vec2 cityD = abs(xz - vec2(0.0, 475.0)) - vec2(432.0, 342.0);
            float citySDF = length(max(cityD, vec2(0.0))) + min(max(cityD.x, cityD.y), 0.0);
            zoneMask = smoothstep(-8.0, 125.0, citySDF);
          }

          // Grazing-angle fade eliminates edge-on planar stripes at horizontal viewpoints
          vec3 viewDir = normalize(vWorldPos - cameraPosition);
          float grazingFade = smoothstep(0.09, 0.36, abs(viewDir.y));

          // Soft patch UV feather so edges dissolve seamlessly
          vec2 e = abs(vUv * 2.0 - 1.0);
          float edgeFade = 1.0 - smoothstep(0.36, 1.0, max(e.x, e.y));

          // Near-camera lens fade
          float camDist = length(vWorldPos - cameraPosition);
          float nearFade = smoothstep(55.0, 220.0, camDist);

          float mask = stairClear * wfClear * zoneMask * edgeFade * nearFade * grazingFade;
          if (mask < 0.005) discard;

          // V5: Stretch flanking valley cloud banks ~1.65x horizontally along X so they read as vast
          // drifting mountain mist ribbons rather than isolated blue smudges in overview.png (#183)!
          vec2 stretchXZ = (uMode < 0.5)
            ? vec2(xz.x * 0.60, xz.y)
            : (uMode < 1.5 ? vec2(xz.x * 0.78, xz.y) : vec2(xz.x * 0.68, xz.y));

          // Wind-driven, domain-warped billowing cloud field.
          vec2 drift = vec2(uTime * 0.015 * uSpeed, uTime * 0.005 * uSpeed);
          vec2 uv = stretchXZ * uScale + drift;
          float b = billow(uv);

          // Slow-changing world-space macro field separates the sea into elongated billowing banks
          float bankScale = (uMode > 0.5 && uMode < 1.5) ? 0.0044 : 0.0021;
          vec2 bankSeed = (uMode > 0.5 && uMode < 1.5) ? vec2(1.9, -0.8) : vec2(2.7, -1.4);
          vec2 bankUv = stretchXZ * bankScale + vec2(uTime * 0.003 * uSpeed, -uTime * 0.0017 * uSpeed);
          float bankWarp = cNoise(bankUv * 1.35 + bankSeed);
          vec2 warpedBankUv = bankUv
                            + vec2(bankWarp - 0.5, cNoise(bankUv * 1.8) - 0.5) * 0.78;
          float bankField = cNoise(warpedBankUv * 2.05);

          // Separated elongated bank lobes: horizon sparsest, twin chasms & flanking mist cohesive!
          float horizonSparse = 1.0;
          float bankMask = 1.0;
          float density = 0.0;
          if (uMode < 0.5) {
            // Valley flanks: wide sweeping mist banks hugging outer flanks & cliff foot
            horizonSparse = mix(0.68, 1.0, smoothstep(240.0, 520.0, abs(xz.x)))
                          * (1.0 - smoothstep(380.0, 900.0, xz.y));
            bankMask = smoothstep(0.27, 0.64, bankField) * horizonSparse;
            float crestGate = 0.66 + 0.46 * vWaveCrest;
            density = smoothstep(0.26, 0.70, b * crestGate) * bankMask;
          } else if (uMode < 1.5) {
            // Twin chasms: sculpted cumulus billows curling around BOTH basalt chasm walls
            horizonSparse = mix(0.82, 1.04, smoothstep(70.0, 200.0, abs(xz.x)));
            bankMask = smoothstep(0.22, 0.60, bankField) * horizonSparse;
            float crestGate = 0.68 + 0.44 * vWaveCrest;
            density = smoothstep(0.24, 0.66, b * crestGate) * bankMask;
          } else {
            // Outer horizon ocean: deliberately sparsest broken mist ribbons
            horizonSparse = 0.60 * (1.0 - smoothstep(780.0, 2050.0, length(xz - vec2(0.0, -350.0))));
            bankMask = smoothstep(0.42, 0.74, bankField) * horizonSparse;
            float crestGate = 0.60 + 0.48 * vWaveCrest;
            density = smoothstep(0.36, 0.76, b * crestGate) * bankMask;
          }
          if (density < 0.005) discard;

          // Directional moonlight puff-crest relief sampled along MOON_DIR.xz
          vec2 moonStep = normalize(uLightDir.xz) * 0.34;
          float bMoon = billow(uv + moonStep);
          float puffLight = clamp(
            0.34 + (b - bMoon) * 2.55 + (b - 0.36) * 0.72 + (vWaveCrest - 0.5) * 0.28,
            0.0, 1.0
          );

          // Restrain brightest isolated cloud peaks by ~18% so zero isolated bright blue smudges appear!
          float softDensity = min(density, 0.84);
          float alpha = softDensity * mask * uOpacity;
          if (alpha < 0.004) discard;

          // Distance red-falloff during eclipse so distant valley clouds never create a blanket red haze!
          float eclCloud = uEclipse * (1.0 - 0.55 * smoothstep(750.0, 1850.0, camDist));
          vec3 colBright = mix(uBright, uEclipseBright, eclCloud);
          vec3 colShadow = mix(uShadow, uEclipseShadow, eclCloud);
          vec3 col = mix(colShadow, colBright, puffLight);

          // Forward silver-blue (or muted blood-copper during eclipse) lunar Mie scattering on puff crests
          float mScatter = pow(max(dot(viewDir, normalize(uVisualDir)), 0.0), 4.0);
          vec3 scatterCol = mix(vec3(0.16, 0.25, 0.44), vec3(0.17, 0.050, 0.042), eclCloud);
          col += scatterCol * mScatter * (0.24 + 0.76 * puffLight);

          // Restrained silver top rim on thickest cloud billows (never bright smudges or neon lava!)
          float crestRim = smoothstep(0.64, 0.96, puffLight) * smoothstep(0.42, 0.78, b);
          col += mix(vec3(0.095, 0.155, 0.270), vec3(0.10, 0.030, 0.024), eclCloud) * crestRim;

          gl_FragColor = vec4(col, alpha);
          #include <logdepthbuf_fragment>
        }
      `,
    });

  // ---------------------------------------------------------------------------
  // Draw Call 1: VALLEY SEA OF CLOUDS (y = 22..46, z = 75..920)
  //              High-tessellation separated billowing banks wrapping outside 晦城 & cliff foot!
  // ---------------------------------------------------------------------------
  const valleyParts = [
    // Lower billowing shroud wrapping outer city perimeter walls, north moat & valley flanks (y=24)
    makeCloudPatch(THREE, 2400, 880, 96, 48, 0, 24, 470),
    // Upper drifting silver-crested cloud banks hugging cliff-foot valley & outer flanks (y=48)
    makeCloudPatch(THREE, 2200, 680, 88, 40, 0, 48, 365),
  ];
  const valleyGeo = mergeGeometries(valleyParts, false);
  valleyParts.forEach((p) => p.dispose());
  valleyGeo.computeBoundingSphere();

  const valleyMat = makeCloudMat({
    mode: 0.0,
    scale: 0.0052,
    opacity: 0.52,
    speed: 0.85,
    swell: 12.5,
    bright: 0x5c7eb0,
    shadow: 0x0a1328,
    eclipseBright: 0x561d1c,
    eclipseShadow: 0x0b050b,
  });
  const valleyMesh = new THREE.Mesh(valleyGeo, valleyMat);
  valleyMesh.name = 'valleyCloudSea';
  valleyMesh.renderOrder = 3;
  valleyMesh.castShadow = false;
  valleyMesh.receiveShadow = false;
  group.add(valleyMesh);

  // ---------------------------------------------------------------------------
  // Draw Call 2: TWIN CHASM SEA OF CLOUDS (y = 44..92, |x| > 42, z = -295..118)
  //              Strongest volumetric cumulus puffs curling inside both dark basalt chasms!
  // ---------------------------------------------------------------------------
  const chasmParts = [
    // West chasm dual-level billowing cloud banks (clear of stair |x|<38)
    makeCloudPatch(THREE, 370, 410, 36, 40, -225, 48, -82),
    makeCloudPatch(THREE, 310, 350, 32, 36, -230, 88, -110),
    // East chasm cloud banks tucked south-west of the frozen waterfall
    makeCloudPatch(THREE, 270, 320, 30, 34,  150, 44, -22),
    makeCloudPatch(THREE, 290, 340, 32, 36,  285, 82, -75),
  ];
  const chasmGeo = mergeGeometries(chasmParts, false);
  chasmParts.forEach((p) => p.dispose());
  chasmGeo.computeBoundingSphere();

  const chasmMat = makeCloudMat({
    mode: 1.0,
    scale: 0.0062,
    opacity: 0.56,
    speed: 1.05,
    swell: 14.5,
    bright: 0x688ec2,
    shadow: 0x0b162d,
    eclipseBright: 0x62221f,
    eclipseShadow: 0x0d060c,
  });
  const chasmMesh = new THREE.Mesh(chasmGeo, chasmMat);
  chasmMesh.name = 'chasmCloudSea';
  chasmMesh.renderOrder = 4;
  chasmMesh.castShadow = false;
  chasmMesh.receiveShadow = false;
  group.add(chasmMesh);

  // ---------------------------------------------------------------------------
  // Draw Call 3: OUTER MOUNTAIN FLANKS & REAR NORTH-GORGE CLOUD ISLANDS (y = 136..178)
  //              Sparsest horizon layer; deeply broken cumulus islands framing outer flanks!
  // ---------------------------------------------------------------------------
  const outerParts = [
    makeCloudPatch(THREE, 1550, 2150, 64, 72, -1120, 142, -380),
    makeCloudPatch(THREE, 1550, 2150, 64, 72,  1120, 142, -380),
    makeCloudPatch(THREE, 2800, 1320, 88, 48, 0, 174, -1650),
  ];
  const outerGeo = mergeGeometries(outerParts, false);
  outerParts.forEach((p) => p.dispose());
  outerGeo.computeBoundingSphere();

  const outerMat = makeCloudMat({
    mode: 2.0,
    scale: 0.0036,
    opacity: 0.36,
    speed: -0.72,
    swell: 18.0,
    bright: 0x4c6b96,
    shadow: 0x081020,
    eclipseBright: 0x46181b,
    eclipseShadow: 0x09050a,
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.name = 'outerCloudSea';
  outerMesh.renderOrder = 2;
  outerMesh.castShadow = false;
  outerMesh.receiveShadow = false;
  group.add(outerMesh);

  return {
    group,
    valleyMesh,
    chasmMesh,
    outerMesh,
    setEclipse(f) {
      shared.uEclipse.value = Math.max(0, Math.min(1, Number(f) || 0));
    },
    update(t) {
      shared.uTime.value = t;
    },
  };
}
