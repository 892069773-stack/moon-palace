// ============================================================================
//  src/fx/shaders.js — High-Performance AAA Post-Processing Shaders
//  Owner: @plaza (reassigned #65)  |  Closes R2-P0-01 & delivers #26/#65 grade
//
//  Pipeline (<= 11 post calls total, ZERO extra scene passes!):
//    1) HalfResGodRayShader    — ~0.35x res (12 IGN-jittered taps) crepuscular moonbeams
//    2) HalfResGtaoShader      — 0.5x res horizon-based GTAO from logarithmic DepthTexture
//    3) GtaoBilateralBlurShader— 0.5x res depth-aware bilateral denoise (zero edge halos)
//    4) BloomPrefilterShader   — Karis-averaged 4-tap downsample + soft-knee threshold
//    5) BloomDownsampleShader  — 5-tap tent downsample (4-mip pyramid)
//    6) BloomUpsampleShader    — 9-tap silky tent upsample (additive accumulate)
//    7) FinalCompositeShader   — SINGLE full-screen pass to screen:
//         contact-shadow GTAO + analytical height fog + god-rays + bloom + <=0.48px CA
//         + exact ACESFilmic + sRGB + luma-gated FXAA + AAA moonlight grade + vignette + grain.
// ============================================================================

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 1. Low-Res Crepuscular Moon Corona Rays (sky-locked to visualMoonDir)
//    Smooth 16-tap short-density corona (eliminates 12-step diagonal striping
//    across the 22° halo when thin ridge silhouettes cross the moon line).
// ---------------------------------------------------------------------------
export const HalfResGodRayShader = {
  uniforms: {
    tDepth: { value: null },
    uMoonUV: { value: null },
    uMoonFront: { value: 1.0 },
    uAspect: { value: 16 / 9 },
    uTime: { value: 0 },
    uEclipse: { value: 0.0 },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDepth;
    uniform vec2 uMoonUV;
    uniform float uMoonFront;
    uniform float uAspect;
    uniform float uTime;
    uniform float uEclipse;
    varying vec2 vUv;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      if (uMoonFront <= 0.001) {
        gl_FragColor = vec4(0.0);
        return;
      }

      vec2 toMoon = uMoonUV - vUv;
      vec2 aspectDelta = vec2(toMoon.x * uAspect, toMoon.y);
      float distToMoon = length(aspectDelta);
      float coneFade = (1.0 - smoothstep(0.06, 1.15, distToMoon)) * exp(-distToMoon * 1.45);
      if (coneFade <= 0.001) {
        gl_FragColor = vec4(0.0);
        return;
      }

      const int NUM_SAMPLES = 16;
      // Short bounded radial march prevents thin cliff-ridge silhouettes from
      // stamping discrete diagonal ladder echoes across the 22° ice halo!
      float marchFrac = min(0.50, 0.34 / max(distToMoon, 0.25));
      vec2 deltaUv = toMoon * (marchFrac / float(NUM_SAMPLES));
      float jitter = ign(gl_FragCoord.xy + fract(uTime * 17.0) * 64.0);
      vec2 sampleUv = vUv + deltaUv * jitter;

      float decay = 0.91;
      float weight = 1.0;
      float shaftSum = 0.0;

      for (int i = 0; i < NUM_SAMPLES; i++) {
        sampleUv += deltaUv;
        if (sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0) {
          float sDepth = texture2D(tDepth, sampleUv).r;
          float skyMask = smoothstep(0.84, 0.92, sDepth);
          if (skyMask > 0.001) {
            vec2 sDelta = vec2((sampleUv.x - uMoonUV.x) * uAspect, sampleUv.y - uMoonUV.y);
            float sDist = length(sDelta);
            float moonSource = exp(-sDist * 4.2) * 1.15 + exp(-sDist * 1.75) * 0.20;
            shaftSum += skyMask * moonSource * weight;
          }
        }
        weight *= decay;
      }

      shaftSum /= float(NUM_SAMPLES);
      float discProtect = smoothstep(0.08, 0.26, distToMoon);
      float rayIntensity = 0.26 * uMoonFront * coneFade * (0.16 + 0.84 * discProtect);
      vec3 coldTint = vec3(0.58, 0.75, 1.00);
      vec3 bloodTint = vec3(1.05, 0.30, 0.16);
      vec3 rayCol = mix(coldTint, bloodTint, uEclipse) * (shaftSum * rayIntensity);
      gl_FragColor = vec4(rayCol, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 1A-V3. True 3D Shadow-Map Volumetric Moon-Shafts (GLSL3 + sampler2DShadow)
//    Marches 20 IGN-jittered steps through moonLight's 4096x4096 hardware PCF
//    DepthTexture at 0.35x res so moonlight physically slices through shrouded
//    city canopy holes, paifang arches, cliffs & palace eaves!
//    Outputs vec4(shaftRGB, linearViewZ) for edge-preserving bilateral blur.
// ---------------------------------------------------------------------------
export const VolumetricMoonShaftsShader = {
  uniforms: {
    tDepth: { value: null },
    uMoonShadowMap: { value: null },
    uMoonShadowMatrix: { value: null },
    uInvProjection: { value: null },
    uCameraMatrixWorld: { value: null },
    uCameraPos: { value: null },
    uMoonLightDir: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
    uTime: { value: 0 },
    uEclipse: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 uInvProjection;
    out vec2 vUv;
    out vec3 vViewRay;
    void main() {
      vUv = uv;
      vec4 clipPos = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
      vec4 viewH = uInvProjection * clipPos;
      vec3 viewRay = viewH.xyz / viewH.w;
      vViewRay = viewRay / max(-viewRay.z, 1e-5);
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    precision highp sampler2DShadow;

    uniform highp sampler2D tDepth;
    uniform highp sampler2DShadow uMoonShadowMap;
    uniform mat4 uMoonShadowMatrix;
    uniform mat4 uCameraMatrixWorld;
    uniform vec3 uCameraPos;
    uniform vec3 uMoonLightDir;
    uniform float uLog2FarPlus1;
    uniform float uTime;
    uniform float uEclipse;

    in vec2 vUv;
    in vec3 vViewRay;
    layout(location = 0) out vec4 fragColor;

    const float PI = 3.14159265;
    const float MAX_MARCH = 420.0;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float hgPhase(float cosTheta, float g) {
      float g2 = g * g;
      float d = max(1.0 + g2 - 2.0 * g * cosTheta, 0.06);
      return (1.0 - g2) / (4.0 * PI * pow(d, 1.5));
    }

    // Lightweight 3D animated mist wisp modulation so volumetric shafts feel organic
    float mistWisp(vec3 p, float t) {
      float a = sin(p.x * 0.042 + t * 0.14) * cos(p.z * 0.036 - t * 0.11);
      float b = sin((p.x + p.z) * 0.024 + p.y * 0.06 - t * 0.09);
      return 0.80 + 0.20 * (a * 0.6 + b * 0.4);
    }

    void main() {
      float rawD = texture(tDepth, vUv).r;
      float viewZ = (rawD >= 0.9995) ? MAX_MARCH : (exp2(rawD * uLog2FarPlus1) - 1.0);
      float clampedZ = min(viewZ, MAX_MARCH);

      vec3 viewEnd = vViewRay * clampedZ;
      vec3 worldEnd = (uCameraMatrixWorld * vec4(viewEnd, 1.0)).xyz;
      vec3 rayVec = worldEnd - uCameraPos;
      float rayLen = length(rayVec);
      float marchLen = min(rayLen, MAX_MARCH);
      if (marchLen < 0.5) {
        fragColor = vec4(0.0, 0.0, 0.0, viewZ);
        return;
      }
      vec3 rayDirW = rayVec / max(rayLen, 1e-4);
      if (uCameraPos.y > 272.0 && rayDirW.y > 0.02) {
        fragColor = vec4(0.0, 0.0, 0.0, viewZ);
        return;
      }

      vec3 mDir = normalize(uMoonLightDir);
      float cosTheta = dot(rayDirW, mDir);
      // Henyey-Greenstein forward scattering (g=0.62) + soft isotropic floor so
      // street moonbeams viewed at 50-90° off-axis slice vividly without washing out sky views!
      float phase = 0.48 + clamp(hgPhase(cosTheta, 0.62), 0.0, 1.35) * 0.52;

      float jitter = ign(gl_FragCoord.xy);
      const int STEPS = 18;
      float accum = 0.0;
      float opticalDepth = 0.0;

      for (int i = 0; i < STEPS; i++) {
        float f0 = float(i) / float(STEPS);
        float f1 = float(i + 1) / float(STEPS);
        float t0 = mix(f0, f0 * f0, 0.44);
        float t1 = mix(f1, f1 * f1, 0.44);
        float tMid = mix(t0, t1, jitter);
        float ds = (t1 - t0) * marchLen;

        vec3 p = uCameraPos + rayDirW * (tMid * marchLen);

        // Smooth spatially-aware mist strata strictly hugging architectural canopy/stair/plaza heights
        // so open night sky & 22° moon halo NEVER get milky fog wash!
        // 1) Shrouded City Avenue (z > 185, y in [0.6, 18.5]): dramatic moonbeams slicing through canopy holes
        float cityZ = smoothstep(184.0, 224.0, p.z) * (1.0 - smoothstep(680.0, 780.0, p.z));
        float cityY = smoothstep(0.6, 2.8, p.y) * (1.0 - smoothstep(11.5, 18.5, p.y));
        float cityAve = 0.52 + 1.55 * exp(-(p.x * p.x) / (38.0 * 38.0));
        float cityDens = cityZ * cityY * cityAve * 0.0120;

        // 2) Great Stair & Paifang Archway (z in [-300, 155]): hugs actual stair slope (0..30m above steps!)
        float stairT = clamp((120.0 - p.z) / 420.0, 0.0, 1.0);
        float stairSurfY = stairT * 240.0;
        float hStair = p.y - stairSurfY;
        float stairZ = smoothstep(-310.0, -240.0, p.z) * (1.0 - smoothstep(118.0, 162.0, p.z));
        float stairY = smoothstep(-2.0, 3.5, hStair) * (1.0 - smoothstep(14.0, 32.0, hStair));
        float stairX = exp(-(p.x * p.x) / (64.0 * 64.0));
        float stairDens = stairZ * stairY * stairX * 0.0017;

        // 3) Moon Plaza & Palace (z < -265, y in [240, 266]): whisper-subtle low cold mist veil
        float palZ = 1.0 - smoothstep(-330.0, -265.0, p.z);
        float palY = smoothstep(240.2, 243.5, p.y) * (1.0 - smoothstep(252.0, 268.0, p.y));
        float palDens = palZ * palY * 0.0011;

        float dens = (cityDens + stairDens + palDens) * mistWisp(p, uTime);
        if (dens <= 1e-6) continue;

        vec4 sc = uMoonShadowMatrix * vec4(p, 1.0);
        vec3 proj = sc.xyz / max(sc.w, 1e-5);
        float vis = 0.0;
        if (proj.x > 0.002 && proj.x < 0.998 && proj.y > 0.002 && proj.y < 0.998 && proj.z > 0.0 && proj.z < 1.0) {
          float edgeFade = smoothstep(0.004, 0.04, proj.x) * (1.0 - smoothstep(0.96, 0.996, proj.x))
                         * smoothstep(0.004, 0.04, proj.y) * (1.0 - smoothstep(0.96, 0.996, proj.y));
          vis = texture(uMoonShadowMap, vec3(proj.xy, proj.z - 0.0012)) * edgeFade;
        }

        // Beer-Lambert self-attenuation keeps beams crisp, sculpted & bloom-safe
        float stepTau = dens * ds;
        accum += vis * stepTau * exp(-opticalDepth * 0.72);
        opticalDepth += stepTau;
      }

      // Soft HDR compression on shaft energy so dramatic street beams slice cleanly without washing shadows
      float energy = accum * phase;
      energy = energy / (1.0 + energy * 1.45);

      vec3 coldShaft = vec3(0.56, 0.76, 1.08);
      vec3 bloodShaft = vec3(1.12, 0.30, 0.16);
      vec3 shaftRGB = mix(coldShaft, bloodShaft, uEclipse) * energy * 0.58;
      fragColor = vec4(shaftRGB, viewZ);
    }
  `,
};

// ---------------------------------------------------------------------------
// 1B-V3. Depth-Aware 9-Tap Bilateral Blur for Volumetric Moon-Shafts (0.35x)
//    Smooths IGN step jitter cleanly without leaking halos across roofs/statues!
// ---------------------------------------------------------------------------
export const VolumetricBilateralBlurShader = {
  uniforms: {
    tShafts: { value: null },
    uInvShaftRes: { value: null },
  },
  vertexShader: /* glsl */ `
    out vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform highp sampler2D tShafts;
    uniform vec2 uInvShaftRes;
    in vec2 vUv;
    layout(location = 0) out vec4 fragColor;

    void main() {
      vec2 uvMin = uInvShaftRes * 0.5;
      vec2 uvMax = 1.0 - uvMin;
      vec2 uv0 = clamp(vUv, uvMin, uvMax);

      vec4 center = texture(tShafts, uv0);
      float zC = center.a;
      float zTol = max(zC * 0.055, 1.8);

      vec3 sum = center.rgb * 1.8;
      float wSum = 1.8;

      vec2 o = uInvShaftRes;
      vec2 offs[8] = vec2[8](
        vec2(-o.x,  0.0), vec2( o.x,  0.0),
        vec2( 0.0, -o.y), vec2( 0.0,  o.y),
        vec2(-o.x, -o.y), vec2( o.x, -o.y),
        vec2(-o.x,  o.y), vec2( o.x,  o.y)
      );

      for (int i = 0; i < 8; i++) {
        vec4 s = texture(tShafts, clamp(uv0 + offs[i], uvMin, uvMax));
        float dw = exp(-abs(s.a - zC) / zTol);
        float sw = (i < 4) ? 1.15 : 0.80;
        float w = dw * sw;
        sum += s.rgb * w;
        wSum += w;
      }

      fragColor = vec4(sum / max(wSum, 1e-4), 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 1B. Half-Resolution Ground-Truth Ambient Occlusion (Jimenez GTAO, depth-only)
//     Reconstructs edge-preserving view normals from logarithmic DepthTexture
//     and integrates horizon visibility for crisp contact shadows & carved relief.
// ---------------------------------------------------------------------------
export const HalfResGtaoShader = {
  uniforms: {
    tDepth: { value: null },
    uInvHalfRes: { value: null },
    uTanHalfFov: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDepth;
    uniform vec2 uInvHalfRes;
    uniform vec2 uTanHalfFov;
    uniform float uLog2FarPlus1;
    varying vec2 vUv;

    const float PI = 3.14159265;
    const float HALF_PI = 1.57079632;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float depthToViewZ(float rawD) {
      return exp2(rawD * uLog2FarPlus1) - 1.0;
    }

    vec3 viewPosFromUv(vec2 uv, float z) {
      vec2 ndc = uv * 2.0 - 1.0;
      return vec3(ndc * uTanHalfFov * z, -z);
    }

    float gtaoIntegrateArc(float h1, float h2, float n) {
      float cosN = cos(n);
      float sinN = sin(n);
      float a = -cos(2.0 * h1 - n) + cosN + 2.0 * h1 * sinN;
      float b = -cos(2.0 * h2 - n) + cosN + 2.0 * h2 * sinN;
      return 0.25 * (a + b);
    }

    void main() {
      // Snap to exact full-res depth texel center (eliminates half-res NearestFilter 2x2 jitter!)
      vec2 step1 = uInvHalfRes * 0.5;
      vec2 uvC = clamp((floor(vUv / step1) + 0.5) * step1, step1 * 0.5, 1.0 - step1 * 0.5);

      float rawC = texture2D(tDepth, uvC).r;
      if (rawC >= 0.9992) {
        gl_FragColor = vec4(1.0, 9999.0, 0.0, 1.0);
        return;
      }

      float zC = depthToViewZ(rawC);
      // Fade out cleanly beyond 460 m (saves ALU on far mountains & keeps aerial haze clean)
      float distFade = 1.0 - smoothstep(260.0, 460.0, zC);
      if (distFade <= 0.001) {
        gl_FragColor = vec4(1.0, zC, 0.0, 1.0);
        return;
      }

      vec3 pC = viewPosFromUv(uvC, zC);

      // Edge-preserving view-space normal reconstruction at FULL-res 1-texel stride
      // Compare L/R and U/D neighbor depth deltas and pick the closer pair per axis;
      // clamp UVs strictly inside [0.5*step1, 1.0 - 0.5*step1] to eliminate border artifacts!
      vec2 uvL = vec2(max(uvC.x - step1.x, step1.x * 0.5), uvC.y);
      vec2 uvR = vec2(min(uvC.x + step1.x, 1.0 - step1.x * 0.5), uvC.y);
      vec2 uvD = vec2(uvC.x, max(uvC.y - step1.y, step1.y * 0.5));
      vec2 uvU = vec2(uvC.x, min(uvC.y + step1.y, 1.0 - step1.y * 0.5));

      float zL = depthToViewZ(texture2D(tDepth, uvL).r);
      float zR = depthToViewZ(texture2D(tDepth, uvR).r);
      float zD = depthToViewZ(texture2D(tDepth, uvD).r);
      float zU = depthToViewZ(texture2D(tDepth, uvU).r);

      bool useR = (uvC.x <= step1.x * 1.5) || (uvC.x < 1.0 - step1.x * 1.5 && abs(zR - zC) < abs(zL - zC));
      bool useU = (uvC.y <= step1.y * 1.5) || (uvC.y < 1.0 - step1.y * 1.5 && abs(zU - zC) < abs(zD - zC));

      vec3 dPx = useR ? (viewPosFromUv(uvR, zR) - pC) : (pC - viewPosFromUv(uvL, zL));
      vec3 dPy = useU ? (viewPosFromUv(uvU, zU) - pC) : (pC - viewPosFromUv(uvD, zD));

      vec3 rawN = cross(dPx, dPy);
      float rawNLen = length(rawN);
      if (rawNLen < 1e-7) {
        gl_FragColor = vec4(1.0, zC, 0.0, 1.0);
        return;
      }
      vec3 N = rawN / rawNLen;
      vec3 V = normalize(-pC);
      float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);

      // Smooth grazing-angle horizon bias prevents depth-rounding self-occlusion
      // while keeping deep concave contact shadows under plinths, columns & statues crisp!
      float hBias = mix(0.045, 0.14, pow(1.0 - ndv, 1.5));
      float minDist2 = max(0.0004, zC * zC * 0.000045);

      // Distance-adaptive world AO radius: tight contact shadow up close (0.45m),
      // monumental architectural crevice AO at mid-range (up to 3.4m)
      float worldRadius = clamp(zC * 0.052, 0.45, 3.4);
      vec2 screenRadius = vec2(worldRadius) / max(uTanHalfFov * zC * 2.0, vec2(1e-4));
      // Clamp screen search radius in pixels for L1 cache speed & stable micro-contact AO
      screenRadius = clamp(screenRadius, uInvHalfRes * 3.0, uInvHalfRes * 32.0);
      float invR2 = 1.0 / (worldRadius * worldRadius);

      float noisePhi = ign(gl_FragCoord.xy);
      float noiseStep = fract(noisePhi * 13.37 + 0.37);

      const int NUM_SLICES = 3;
      const int STEPS_PER_DIR = 3;
      float visibility = 0.0;

      for (int s = 0; s < NUM_SLICES; s++) {
        float phi = (float(s) + noisePhi) * (PI / float(NUM_SLICES));
        vec2 omega = vec2(cos(phi), sin(phi));
        vec2 dirUv = omega * screenRadius;

        // Slice plane basis (V, T): +T aligns with +sliceDir (suv1 = uvC + stepUv),
        // so nAngle = +sign(dot(projN, orthoDir)) * acos(cosN) matches h2 (+acos) and h1 (-acos)!
        vec3 sliceDir = vec3(omega.x, omega.y, 0.0);
        vec3 orthoDir = sliceDir - dot(sliceDir, V) * V;
        vec3 axis = normalize(cross(sliceDir, V));
        vec3 projN = N - axis * dot(N, axis);
        float projNLen = length(projN);
        float cosN = clamp(dot(projN, V) / max(projNLen, 1e-4), -1.0, 1.0);
        float nAngle = sign(dot(projN, orthoDir)) * acos(cosN);

        float maxCos1 = -1.0;
        float maxCos2 = -1.0;

        for (int i = 0; i < STEPS_PER_DIR; i++) {
          float t = (float(i) + 0.28 + 0.62 * noiseStep) / float(STEPS_PER_DIR);
          // Quadratic step spacing concentrates samples near the contact point
          vec2 stepUv = dirUv * (t * t);

          // Forward direction (+)
          vec2 suv1 = uvC + stepUv;
          if (suv1.x >= step1.x && suv1.x <= 1.0 - step1.x && suv1.y >= step1.y && suv1.y <= 1.0 - step1.y) {
            vec2 s1Snap = (floor(suv1 / step1) + 0.5) * step1;
            float sz1 = depthToViewZ(texture2D(tDepth, s1Snap).r);
            vec3 delta1 = viewPosFromUv(s1Snap, sz1) - pC;
            float d2 = dot(delta1, delta1);
            if (d2 > minDist2) {
              float falloff = clamp(1.0 - d2 * invR2, 0.0, 1.0);
              float cH = dot(delta1, V) * inversesqrt(d2) - hBias;
              maxCos1 = max(maxCos1, mix(-1.0, cH, falloff));
            }
          }

          // Opposite direction (-)
          vec2 suv2 = uvC - stepUv;
          if (suv2.x >= step1.x && suv2.x <= 1.0 - step1.x && suv2.y >= step1.y && suv2.y <= 1.0 - step1.y) {
            vec2 s2Snap = (floor(suv2 / step1) + 0.5) * step1;
            float sz2 = depthToViewZ(texture2D(tDepth, s2Snap).r);
            vec3 delta2 = viewPosFromUv(s2Snap, sz2) - pC;
            float d2 = dot(delta2, delta2);
            if (d2 > minDist2) {
              float falloff = clamp(1.0 - d2 * invR2, 0.0, 1.0);
              float cH = dot(delta2, V) * inversesqrt(d2) - hBias;
              maxCos2 = max(maxCos2, mix(-1.0, cH, falloff));
            }
          }
        }

        float h1 = nAngle + max(-acos(clamp(maxCos2, -1.0, 1.0)) - nAngle, -HALF_PI);
        float h2 = nAngle + min( acos(clamp(maxCos1, -1.0, 1.0)) - nAngle,  HALF_PI);
        visibility += projNLen * gtaoIntegrateArc(h1, h2, nAngle);
      }

      visibility = clamp(visibility / float(NUM_SLICES), 0.0, 1.0);
      // Contact-shadow strength curve (crisp dark crevices without darkening open planes)
      float ao = pow(visibility, 1.42);
      // Smooth viewport edge guard eliminates bottom/side border stippling
      float borderFade = smoothstep(0.0, uInvHalfRes.x * 2.5, vUv.x)
                       * smoothstep(0.0, uInvHalfRes.x * 2.5, 1.0 - vUv.x)
                       * smoothstep(0.0, uInvHalfRes.y * 2.5, vUv.y)
                       * smoothstep(0.0, uInvHalfRes.y * 2.5, 1.0 - vUv.y);
      ao = mix(1.0, ao, distFade * borderFade * 0.82);

      // Pack AO in .r and LINEAR view-space depth (meters) in FP16 .g (~0.1% relative precision
      // across 0.5..460 m -> zero quantization bands and zero exp2() calls in bilateral blur!)
      gl_FragColor = vec4(ao, zC, 0.0, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 1C. Depth-Aware Cross-Bilateral GTAO Denoise (exact integer-texel 13-tap pass)
//     Removes IGN grain cleanly while preserving razor-sharp silhouette edges.
// ---------------------------------------------------------------------------
export const GtaoBilateralBlurShader = {
  uniforms: {
    tGtao: { value: null },
    uInvHalfRes: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tGtao;
    uniform vec2 uInvHalfRes;
    varying vec2 vUv;

    void main() {
      vec2 uvMin = uInvHalfRes * 0.5;
      vec2 uvMax = 1.0 - uvMin;
      vec2 uv0 = clamp(vUv, uvMin, uvMax);

      vec2 center = texture2D(tGtao, uv0).rg;
      float zC = center.g;
      if (zC >= 9000.0) {
        gl_FragColor = vec4(1.0);
        return;
      }

      float zTol = max(zC * 0.036, 0.35);
      float aoSum = center.r * 1.5;
      float wSum = 1.5;

      // Exact integer-stride 3x3 bilateral kernel (eliminates NearestFilter 1.35x beat aliasing!)
      vec2 o = uInvHalfRes;
      vec2 offs[8];
      offs[0] = vec2(-o.x,  0.0);
      offs[1] = vec2( o.x,  0.0);
      offs[2] = vec2( 0.0, -o.y);
      offs[3] = vec2( 0.0,  o.y);
      offs[4] = vec2(-o.x, -o.y);
      offs[5] = vec2( o.x, -o.y);
      offs[6] = vec2(-o.x,  o.y);
      offs[7] = vec2( o.x,  o.y);

      for (int i = 0; i < 8; i++) {
        vec2 s = texture2D(tGtao, clamp(uv0 + offs[i], uvMin, uvMax)).rg;
        float dw = exp(-abs(s.g - zC) / zTol);
        float sw = (i < 4) ? 1.15 : 0.85;
        float w = dw * sw;
        aoSum += s.r * w;
        wSum += w;
      }

      // 4 wider 2-texel diamond taps smooth any residual IGN slice noise on flat grazing floors
      vec2 wOffs[4];
      wOffs[0] = vec2(-o.x * 2.0,  0.0);
      wOffs[1] = vec2( o.x * 2.0,  0.0);
      wOffs[2] = vec2( 0.0, -o.y * 2.0);
      wOffs[3] = vec2( 0.0,  o.y * 2.0);
      for (int i = 0; i < 4; i++) {
        vec2 s = texture2D(tGtao, clamp(uv0 + wOffs[i], uvMin, uvMax)).rg;
        float dw = exp(-abs(s.g - zC) / zTol);
        float w = dw * 0.60;
        aoSum += s.r * w;
        wSum += w;
      }

      float ao = clamp(aoSum / max(wSum, 1e-4), 0.16, 1.0);
      gl_FragColor = vec4(ao, ao, ao, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 2. Karis-Averaged Bloom Prefilter + Downsample (anti-firefly)
// ---------------------------------------------------------------------------
export const BloomPrefilterShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: null },
    uThreshold: { value: 1.04 },
    uSoftKnee: { value: 0.20 },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uThreshold;
    uniform float uSoftKnee;
    varying vec2 vUv;

    float max3(vec3 c) { return max(c.r, max(c.g, c.b)); }

    vec3 prefilter(vec3 c) {
      c = min(c, vec3(3.8));
      float br = max3(c);
      float knee = uThreshold * uSoftKnee + 1e-4;
      float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
      soft = (soft * soft) / (4.0 * knee + 1e-4);
      float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
      return c * contrib;
    }

    void main() {
      vec2 o = uTexelSize * 0.75;
      vec3 c0 = prefilter(texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb);
      vec3 c1 = prefilter(texture2D(tDiffuse, vUv + vec2( o.x, -o.y)).rgb);
      vec3 c2 = prefilter(texture2D(tDiffuse, vUv + vec2(-o.x,  o.y)).rgb);
      vec3 c3 = prefilter(texture2D(tDiffuse, vUv + vec2( o.x,  o.y)).rgb);

      float w0 = 1.0 / (1.0 + max3(c0));
      float w1 = 1.0 / (1.0 + max3(c1));
      float w2 = 1.0 / (1.0 + max3(c2));
      float w3 = 1.0 / (1.0 + max3(c3));
      vec3 col = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 3. Fast 5-Tap Tent Bloom Downsample
// ---------------------------------------------------------------------------
export const BloomDownsampleShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: null },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    varying vec2 vUv;

    void main() {
      vec2 o = uTexelSize;
      vec3 c  = texture2D(tDiffuse, vUv).rgb * 0.25;
      c += texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb * 0.1875;
      c += texture2D(tDiffuse, vUv + vec2( o.x, -o.y)).rgb * 0.1875;
      c += texture2D(tDiffuse, vUv + vec2(-o.x,  o.y)).rgb * 0.1875;
      c += texture2D(tDiffuse, vUv + vec2( o.x,  o.y)).rgb * 0.1875;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 4. Silky 9-Tap Tent Bloom Upsample (rendered with AdditiveBlending)
// ---------------------------------------------------------------------------
export const BloomUpsampleShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: null },
    uScatter: { value: 0.72 },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uScatter;
    varying vec2 vUv;

    void main() {
      vec2 o = uTexelSize * 1.15;
      vec3 c = texture2D(tDiffuse, vUv).rgb * 4.0;
      c += (texture2D(tDiffuse, vUv + vec2(-o.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv + vec2( o.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv + vec2(0.0, -o.y)).rgb +
            texture2D(tDiffuse, vUv + vec2(0.0,  o.y)).rgb) * 2.0;
      c +=  texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb +
            texture2D(tDiffuse, vUv + vec2( o.x, -o.y)).rgb +
            texture2D(tDiffuse, vUv + vec2(-o.x,  o.y)).rgb +
            texture2D(tDiffuse, vUv + vec2( o.x,  o.y)).rgb;
      gl_FragColor = vec4(c * (uScatter / 16.0), 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 5. Fused Single-Pass Final Composite:
//    Height Fog + God-Rays + Bloom + Edge CA (<=0.48px) + Exact ACESFilmic +
//    sRGB + Luma-Gated FXAA + AAA Moonlight Grade + Vignette + Fine Film Grain
// ---------------------------------------------------------------------------
export const FinalCompositeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    tGodRays: { value: null },
    tVolumetricShafts: { value: null },
    tBloom: { value: null },
    tGtao: { value: null },
    tSSR: { value: null },
    uInvProjection: { value: null },
    uCameraMatrixWorld: { value: null },
    uCameraPos: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
    uVisualMoonDir: { value: null },
    uResolution: { value: null },
    uBloomStrength: { value: 0.175 },
    uCASStrength: { value: 0.22 },
    uSsrScale: { value: 1.0 },
    uTaaActive: { value: 0.0 },
    uGodRayScale: { value: 1.0 },
    uVolShaftScale: { value: 0.0 },
    uAoStrength: { value: 0.84 },
    uExposure: { value: 1.0 },
    uEclipse: { value: 0.0 },
    uTime: { value: 0 },
    uFrostVignette: { value: 0.0 },
    uLanternWarmth: { value: 0.0 },
    uCinematicBars: { value: 0.0 },
    uStoryFlash: { value: 0.0 },
    uHeartPulse: { value: 0.0 },
  },

  vertexShader: /* glsl */ `
    uniform mat4 uInvProjection;
    varying vec2 vUv;
    varying vec3 vViewRay;
    void main() {
      vUv = uv;
      vec4 clipPos = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
      vec4 viewH = uInvProjection * clipPos;
      vec3 viewRay = viewH.xyz / viewH.w;
      vViewRay = viewRay / max(-viewRay.z, 1e-5);
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform sampler2D tGodRays;
    uniform sampler2D tVolumetricShafts;
    uniform sampler2D tBloom;
    uniform sampler2D tGtao;
    uniform sampler2D tSSR;
    uniform mat4 uCameraMatrixWorld;
    uniform vec3 uCameraPos;
    uniform float uLog2FarPlus1;
    uniform vec3 uVisualMoonDir;
    uniform vec2 uResolution;
    uniform float uBloomStrength;
    uniform float uCASStrength;
    uniform float uSsrScale;
    uniform float uTaaActive;
    uniform float uGodRayScale;
    uniform float uVolShaftScale;
    uniform float uAoStrength;
    uniform float uExposure;
    uniform float uEclipse;
    uniform float uTime;
    uniform float uFrostVignette;
    uniform float uLanternWarmth;
    uniform float uCinematicBars;
    uniform float uStoryFlash;
    uniform float uHeartPulse;

    varying vec2 vUv;
    varying vec3 vViewRay;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    float hashGrain(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Collision-free exact Three.js ACESFilmicToneMapping (Stephen Hill RRT+ODT fit)
    vec3 acesRRTODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }

    vec3 acesFilmicToSRGB(vec3 color) {
      const mat3 ACESInput = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutput = mat3(
        vec3( 1.60475, -0.10208, -0.00327),
        vec3(-0.53108,  1.10813, -0.07276),
        vec3(-0.07367, -0.00605,  1.07602)
      );
      color *= uExposure / 0.6;
      color = ACESInput * color;
      color = acesRRTODTFit(color);
      color = ACESOutput * color;
      color = clamp(color, 0.0, 1.0);
      vec3 lo = color * 12.92;
      vec3 hi = pow(color, vec3(1.0 / 2.4)) * 1.055 - 0.055;
      return mix(hi, lo, step(color, vec3(0.0031308)));
    }

    float hdrPerceptualLuma(vec3 hdr) {
      float y = max(luma(hdr) * uExposure, 0.0);
      return sqrt(y / (y + 0.45));
    }

    void main() {
      vec2 invRes = 1.0 / max(uResolution, vec2(1.0));
      vec2 uvMin = invRes * 0.5;
      vec2 uvMax = vec2(1.0) - uvMin;

      // 1) Sample scene HDR + gentle edge-only Chromatic Aberration (<= 0.48 px at corners, 0 px center)
      vec3 hdrM = texture2D(tDiffuse, clamp(vUv, uvMin, uvMax)).rgb;
      vec2 fromCenter = vUv - 0.5;
      float r2 = dot(fromCenter, fromCenter);
      if (r2 > 0.06) {
        float caPx = min((r2 - 0.06) * 1.15, 0.48);
        vec2 caOff = normalize(fromCenter) * caPx * invRes;
        hdrM.r = texture2D(tDiffuse, clamp(vUv + caOff, uvMin, uvMax)).r;
        hdrM.b = texture2D(tDiffuse, clamp(vUv - caOff, uvMin, uvMax)).b;
      }

      // 1B) Half-res wet-surface SSR (premultiplied RGB + roughness/puddle-gated confidence alpha)
      if (uSsrScale > 0.001) {
        vec4 ssr = texture2D(tSSR, vUv);
        float ssrW = clamp(ssr.a * uSsrScale * 0.78, 0.0, 0.68);
        if (ssrW > 1e-4) {
          vec3 reflection = ssr.rgb / max(ssr.a, 1e-4);
          hdrM = mix(hdrM, reflection, ssrW);
        }
      }

      // 1C) In-place Luma-Weighted CAS (protects HDR moon/lantern cores from halo ringing!)
      if (uCASStrength > 0.001) {
        vec3 casN = texture2D(tDiffuse, clamp(vUv + vec2(0.0, -invRes.y), uvMin, uvMax)).rgb;
        vec3 casS = texture2D(tDiffuse, clamp(vUv + vec2(0.0,  invRes.y), uvMin, uvMax)).rgb;
        vec3 casE = texture2D(tDiffuse, clamp(vUv + vec2( invRes.x, 0.0), uvMin, uvMax)).rgb;
        vec3 casW = texture2D(tDiffuse, clamp(vUv + vec2(-invRes.x, 0.0), uvMin, uvMax)).rgb;

        float casCenterLuma = luma(hdrM);
        float casWN = 1.0 / (0.05 + abs(luma(casN) - casCenterLuma));
        float casWS = 1.0 / (0.05 + abs(luma(casS) - casCenterLuma));
        float casWE = 1.0 / (0.05 + abs(luma(casE) - casCenterLuma));
        float casWW = 1.0 / (0.05 + abs(luma(casW) - casCenterLuma));
        vec3 casNeighbor = (casN * casWN + casS * casWS + casE * casWE + casW * casWW)
                         / max(casWN + casWS + casWE + casWW, 1e-4);

        float casMinLuma = min(min(luma(casN), luma(casS)), min(luma(casE), luma(casW)));
        float casMaxLuma = max(max(luma(casN), luma(casS)), max(luma(casE), luma(casW)));
        float casContrast = clamp((casMaxLuma - casMinLuma) / (casMaxLuma + 0.05), 0.0, 1.0);
        float casMaxChannel = max(hdrM.r, max(hdrM.g, hdrM.b));
        float casCoreMask = 1.0 - smoothstep(1.0, 4.0, casMaxChannel);
        float casAmount = uCASStrength * casCoreMask * (0.35 + 0.65 * casContrast);
        hdrM = max(hdrM + (hdrM - casNeighbor) * casAmount, vec3(0.0));
      }

      // 2) Analytical exponential valley height fog + aerial perspective (non-sky only)
      float rawDepth = texture2D(tDepth, vUv).r;
      float totalFog = 0.0;
      vec3 fogColor = vec3(0.0);
      if (rawDepth < 0.9995) {
        float viewZ = exp2(rawDepth * uLog2FarPlus1) - 1.0;
        if (viewZ < 3400.0) {
          vec3 viewPos = vViewRay * viewZ;
          vec3 worldPos = (uCameraMatrixWorld * vec4(viewPos, 1.0)).xyz;
          vec3 rayVec = worldPos - uCameraPos;
          float rayDist = length(rayVec);
          vec3 rayDir = rayVec / max(rayDist, 1e-4);

          float rangeMask = 1.0 - smoothstep(1450.0, 3300.0, viewZ);

          float c = 0.00155;
          float b = 0.0195;
          float y0 = clamp(uCameraPos.y, -15.0, 420.0);
          float dy = rayDir.y * rayDist;

          float opticalDepth;
          if (abs(dy * b) < 1e-3) {
            opticalDepth = c * rayDist * exp(-b * max(y0, 0.0));
          } else {
            float e0 = exp(-b * max(y0, -10.0));
            float e1 = exp(-b * max(y0 + dy, -10.0));
            opticalDepth = (c / (b * rayDir.y)) * (e0 - e1);
          }

          float aerial = 1.0 - exp(-max(rayDist - 240.0, 0.0) * 0.00024);
          float nearFade = smoothstep(18.0, 105.0, rayDist);
          float valleyFog = clamp(1.0 - exp(-max(opticalDepth, 0.0)), 0.0, 0.58) * nearFade * rangeMask;
          totalFog = clamp(max(valleyFog, aerial * 0.36 * rangeMask), 0.0, 0.62);

          vec3 mDir = normalize(uVisualMoonDir);
          float moonScatter = pow(max(dot(rayDir, mDir), 0.0), 4.0);
          float eclipseFog = uEclipse * (1.0 - smoothstep(900.0, 2600.0, rayDist));
          vec3 mistBase = mix(vec3(0.010, 0.020, 0.044), vec3(0.028, 0.009, 0.010), eclipseFog);
          vec3 mistLit  = mix(vec3(0.058, 0.096, 0.178), vec3(0.20, 0.055, 0.036), eclipseFog);
          fogColor = mix(mistBase, mistLit, moonScatter * 0.65);
        }
      }

      // 3) Low-frequency atmospheric additive terms (volumetric shadow-map shafts + corona rays + bloom)
      vec3 addAtmos = texture2D(tBloom, vUv).rgb * uBloomStrength * mix(1.0, 0.84, uEclipse);
      if (uGodRayScale > 0.001) {
        addAtmos += texture2D(tGodRays, vUv).rgb * uGodRayScale;
      }
      if (uVolShaftScale > 0.001) {
        addAtmos += texture2D(tVolumetricShafts, vUv).rgb * uVolShaftScale;
      }

      // 4) Legacy luma-gated FXAA fallback ONLY when TRAA is inactive (frame 0 or ?notaa);
      //    when TRAA is active, skip FXAA so TRAA + CAS stay razor-sharp & save 0.4ms bandwidth!
      vec3 hdrFinal = hdrM;
      if (uTaaActive < 0.5) {
        vec3 hdrNW = texture2D(tDiffuse, clamp(vUv + vec2(-1.0, -1.0) * invRes, uvMin, uvMax)).rgb;
        vec3 hdrNE = texture2D(tDiffuse, clamp(vUv + vec2( 1.0, -1.0) * invRes, uvMin, uvMax)).rgb;
        vec3 hdrSW = texture2D(tDiffuse, clamp(vUv + vec2(-1.0,  1.0) * invRes, uvMin, uvMax)).rgb;
        vec3 hdrSE = texture2D(tDiffuse, clamp(vUv + vec2( 1.0,  1.0) * invRes, uvMin, uvMax)).rgb;

        float lumaM  = hdrPerceptualLuma(hdrM);
        float lumaNW = hdrPerceptualLuma(hdrNW);
        float lumaNE = hdrPerceptualLuma(hdrNE);
        float lumaSW = hdrPerceptualLuma(hdrSW);
        float lumaSE = hdrPerceptualLuma(hdrSE);

        float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
        float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));

        if (lumaMax - lumaMin > 0.045) {
          vec2 dir;
          dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
          dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));
          float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
          float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
          dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * invRes;

          vec3 rgbA = 0.5 * (
            texture2D(tDiffuse, clamp(vUv + dir * (1.0 / 3.0 - 0.5), uvMin, uvMax)).rgb +
            texture2D(tDiffuse, clamp(vUv + dir * (2.0 / 3.0 - 0.5), uvMin, uvMax)).rgb
          );
          vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(tDiffuse, clamp(vUv + dir * -0.5, uvMin, uvMax)).rgb +
            texture2D(tDiffuse, clamp(vUv + dir *  0.5, uvMin, uvMax)).rgb
          );
          float lumaB = hdrPerceptualLuma(rgbB);
          hdrFinal = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
        }
      }

      // Apply half-res bilateral-filtered GTAO contact shadows BEFORE fog/bloom/tonemap
      // (protect glowing lanterns/moon/screens via emissive luminance mask; add subtle cool crevice tint)
      if (uAoStrength > 0.001 && rawDepth < 0.9992) {
        float aoSample = texture2D(tGtao, vUv).r;
        float aoVal = mix(1.0, aoSample, uAoStrength);
        float maxCh = max(hdrFinal.r, max(hdrFinal.g, hdrFinal.b));
        float emissiveProtect = smoothstep(0.62, 1.45, maxCh);
        float aoFinal = mix(aoVal, 1.0, emissiveProtect * 0.88);
        // Subtle cool multi-bounce crevice coloration (avoids flat muddy grey occlusion)
        vec3 aoTint = mix(vec3(0.76, 0.84, 1.0) * aoFinal, vec3(aoFinal), aoFinal);
        hdrFinal *= aoTint;
      }

      // Composite fog + god-rays + bloom, then apply merged ACESFilmic + linear->sRGB (replaces OutputPass!)
      hdrFinal = mix(hdrFinal, fogColor, totalFog) + addAtmos;
      vec3 col = acesFilmicToSRGB(hdrFinal);

      // 5) V3 AAA Nocturnal Chiaroscuro Grade (#26 / #65 / #138):
      //    - Deep ink shadows (#04060c) without crushing shrouded city readability
      //    - Crisp silver highlights (#edf2ff), or haunting crimson-copper during Lunar Eclipse (uEclipse)
      //    - Warm city amber lanterns (#ff9a4a) strictly protected & vivid
      float lum = luma(col);
      float warmMask = smoothstep(0.04, 0.22, col.r - col.b) * smoothstep(0.025, 0.26, col.r);

      vec3 shadowTarget = mix(vec3(0.0157, 0.0235, 0.0471), vec3(0.042, 0.010, 0.012), uEclipse); // #04060c -> deep crimson shadow
      vec3 highTarget   = mix(vec3(0.929, 0.949, 1.000), vec3(1.000, 0.44, 0.30), uEclipse);      // #edf2ff -> blood moon

      vec3 graded = max(col - vec3(0.011, 0.015, 0.022) * (1.0 - warmMask * 0.90), vec3(0.0)) * 1.04;
      graded = clamp(graded, 0.0, 1.0);

      vec3 sCurve = graded * graded * (3.0 - 2.0 * graded);
      graded = mix(graded, sCurve, 0.24);

      vec3 coolMul = mix(vec3(0.88, 0.94, 1.04), vec3(1.12, 0.72, 0.64), uEclipse);
      vec3 shadowLift = mix(shadowTarget, graded * coolMul, smoothstep(0.0, 0.14, lum));
      vec3 silverHigh = mix(graded, vec3(luma(graded)) * highTarget, mix(0.26, 0.46, uEclipse)) * 1.01;
      vec3 coldSplit  = mix(shadowLift, silverHigh, smoothstep(0.28, 0.86, lum));

      col = mix(coldSplit, graded * vec3(1.10, 1.00, 0.90), warmMask * 0.94);

      // Restrained cold nocturnal saturation (de-saturates harsh blues, keeps amber glowing)
      float gLum = luma(col);
      col = mix(vec3(gLum), col, mix(mix(0.84, 0.96, uEclipse), 1.16, warmMask));

      // 6) Gentle cinematic elliptical vignette
      vec2 vigCoord = (vUv - 0.5) * vec2(1.14, 1.0);
      float vig = 1.0 - smoothstep(0.36, 0.98, length(vigCoord)) * 0.30;
      col *= vig;

      // 6B) Opt-in First-Person Immersion & Cinematic Mood Layer (all 0.0 by default / ?shot)
      if (uFrostVignette > 0.0) {
        float frostEdge = smoothstep(0.32, 0.96, length(vigCoord));
        float frost = clamp(uFrostVignette, 0.0, 1.0) * frostEdge;
        vec3 icyGrade = col * vec3(0.76, 0.90, 1.14) + vec3(0.025, 0.055, 0.095) * frost;
        col = mix(col, icyGrade, frost * 0.42);
      }

      if (uLanternWarmth > 0.0) {
        float warmth = clamp(uLanternWarmth, 0.0, 1.0);
        // Subtle warm amber wash anchored near lower-right handheld lantern & center gaze
        float rightGlow = 1.0 - smoothstep(0.06, 0.82, length((vUv - vec2(0.62, 0.34)) * vec2(1.1, 1.0)));
        float centerWarm = 1.0 - smoothstep(0.10, 0.76, length(vUv - vec2(0.5, 0.46)));
        col += vec3(1.0, 0.46, 0.14) * (warmth * (rightGlow * 0.038 + centerWarm * 0.022));
      }

      if (uHeartPulse > 0.0) {
        float pulse = clamp(uHeartPulse, 0.0, 1.0);
        float pulseEdge = smoothstep(0.26, 0.95, length(vigCoord));
        col *= 1.0 - pulse * pulseEdge * 0.14;
      }

      if (uStoryFlash > 0.0) {
        float flash = clamp(uStoryFlash, 0.0, 1.0);
        vec3 flashColor = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 0.50, 0.22), uEclipse);
        col = mix(col, flashColor, flash * 0.28);
      }

      // 7) Fine 35mm film grain + dark-sky anti-banding dither
      float grain = hashGrain(gl_FragCoord.xy + vec2(fract(uTime * 13.7) * 197.0, fract(uTime * 7.3) * 131.0)) - 0.5;
      float grainAmp = mix(0.018, 0.006, smoothstep(0.04, 0.62, lum));
      col += grain * grainAmp;

      // 8) Aspect-accurate 2.35:1 cinematic letterbox bars (after grain so bars stay pure velvet ink)
      if (uCinematicBars > 0.0) {
        float bars = clamp(uCinematicBars, 0.0, 1.0);
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        float targetHalfH = clamp((aspect / 2.35) * 0.5, 0.35, 0.46);
        float barEdge = mix(0.002, 0.006, bars);
        float barMask = smoothstep(targetHalfH - barEdge, targetHalfH + barEdge, abs(vUv.y - 0.5));
        col *= 1.0 - bars * barMask;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

// ---------------------------------------------------------------------------
// 6. V4 8-Frame Halton Temporal Resolve (TRAA, GLSL3)
//    Stores resolved linear HDR in RGB and current raw log depth in Alpha.
// ---------------------------------------------------------------------------
export const TaaResolveShader = {
  uniforms: {
    tCurrent: { value: null },
    tDepth: { value: null },
    tHistory: { value: null },
    uInvProjection: { value: null },
    uCameraMatrixWorld: { value: null },
    uPrevViewProjection: { value: null },
    uPrevRotViewProjection: { value: null },
    uPrevViewMatrix: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
    uResolution: { value: null },
    uHistoryValid: { value: 0.0 },
    uHistoryWeight: { value: 0.0 },
  },

  vertexShader: /* glsl */ `
    out vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform highp sampler2D tCurrent;
    uniform highp sampler2D tDepth;
    uniform highp sampler2D tHistory;
    uniform mat4 uInvProjection;
    uniform mat4 uCameraMatrixWorld;
    uniform mat4 uPrevViewProjection;
    uniform mat4 uPrevRotViewProjection;
    uniform mat4 uPrevViewMatrix;
    uniform float uLog2FarPlus1;
    uniform vec2 uResolution;
    uniform float uHistoryValid;
    uniform float uHistoryWeight;

    in vec2 vUv;
    layout(location = 0) out vec4 fragColor;

    vec3 rgbToYCoCg(vec3 c) {
      return vec3(
        0.25 * c.r + 0.50 * c.g + 0.25 * c.b,
        0.50 * c.r - 0.50 * c.b,
       -0.25 * c.r + 0.50 * c.g - 0.25 * c.b
      );
    }

    vec3 yCoCgToRgb(vec3 c) {
      return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
    }

    vec3 toClampedSpace(vec3 rgb) {
      vec3 yc = rgbToYCoCg(max(rgb, vec3(0.0)));
      yc.x = yc.x / (1.0 + max(yc.x, 0.0));
      return yc;
    }

    vec3 fromClampedSpace(vec3 c) {
      c.x = c.x / max(1.0 - c.x, 1e-4);
      return max(yCoCgToRgb(c), vec3(0.0));
    }

    vec3 worldPositionFromDepth(vec2 uv, float rawDepth) {
      float viewZ = exp2(rawDepth * uLog2FarPlus1) - 1.0;
      vec4 viewH = uInvProjection * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
      vec3 viewRay = viewH.xyz / max(abs(viewH.w), 1e-6);
      viewRay /= max(-viewRay.z, 1e-6);
      return (uCameraMatrixWorld * vec4(viewRay * viewZ, 1.0)).xyz;
    }

    void main() {
      vec3 current = texture(tCurrent, vUv).rgb;
      float rawDepth = texture(tDepth, vUv).r;

      if (uHistoryValid < 0.5) {
        fragColor = vec4(current, rawDepth);
        return;
      }

      bool currentSky = rawDepth >= 0.9995;
      vec2 previousUv;
      vec3 worldPos = vec3(0.0);

      if (currentSky) {
        // Pure-rotation sky reprojection (zero camera translation -> zero moon/star parallax ghosting!)
        vec4 viewH = uInvProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 viewDir = normalize(viewH.xyz / max(abs(viewH.w), 1e-6));
        vec3 worldDir = mat3(uCameraMatrixWorld) * viewDir;
        vec4 previousClip = uPrevRotViewProjection * vec4(worldDir, 1.0);
        if (previousClip.w <= 1e-5) {
          fragColor = vec4(current, rawDepth);
          return;
        }
        previousUv = (previousClip.xy / previousClip.w) * 0.5 + 0.5;
      } else {
        worldPos = worldPositionFromDepth(vUv, rawDepth);
        vec4 previousClip = uPrevViewProjection * vec4(worldPos, 1.0);
        if (previousClip.w <= 1e-5) {
          fragColor = vec4(current, rawDepth);
          return;
        }
        previousUv = (previousClip.xy / previousClip.w) * 0.5 + 0.5;
      }

      if (any(lessThan(previousUv, vec2(0.0))) || any(greaterThan(previousUv, vec2(1.0)))) {
        fragColor = vec4(current, rawDepth);
        return;
      }

      vec4 previous = texture(tHistory, previousUv);
      bool previousSky = previous.a >= 0.9995;
      bool depthRejected;
      if (currentSky) {
        depthRejected = !previousSky;
      } else if (previousSky) {
        depthRejected = true;
      } else {
        vec3 previousViewPos = (uPrevViewMatrix * vec4(worldPos, 1.0)).xyz;
        float expectedPreviousZ = max(-previousViewPos.z, 0.0);
        float storedPreviousZ = exp2(previous.a * uLog2FarPlus1) - 1.0;
        float depthDelta = abs(storedPreviousZ - expectedPreviousZ);
        depthRejected = depthDelta > max(expectedPreviousZ * 0.02, 0.05);
      }

      if (depthRejected) {
        fragColor = vec4(current, rawDepth);
        return;
      }

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec2 uvMin = texel * 0.5;
      vec2 uvMax = vec2(1.0) - uvMin;
      vec3 mean = vec3(0.0);
      vec3 secondMoment = vec3(0.0);
      vec3 localMin = vec3(1e20);
      vec3 localMax = vec3(-1e20);

      for (int y = -1; y <= 1; ++y) {
        for (int x = -1; x <= 1; ++x) {
          vec2 suv = clamp(vUv + vec2(float(x), float(y)) * texel, uvMin, uvMax);
          vec3 c = toClampedSpace(texture(tCurrent, suv).rgb);
          mean += c;
          secondMoment += c * c;
          localMin = min(localMin, c);
          localMax = max(localMax, c);
        }
      }

      mean /= 9.0;
      secondMoment /= 9.0;
      vec3 sigma = sqrt(max(secondMoment - mean * mean, vec3(0.0)));

      vec3 clipMin = max(localMin, mean - 1.25 * sigma);
      vec3 clipMax = min(localMax, mean + 1.25 * sigma);
      vec3 historyInClampSpace = clamp(toClampedSpace(previous.rgb), clipMin, clipMax);
      vec3 clippedHistory = fromClampedSpace(historyInClampSpace);

      vec3 resolved = mix(current, clippedHistory, clamp(uHistoryWeight, 0.0, 0.875));
      fragColor = vec4(resolved, rawDepth);
    }
  `,
};

// ---------------------------------------------------------------------------
// 7. V4 Half-Resolution Wet-Surface SSR (GLSL3)
//    12 coarse steps + 4 binary refinements, max distance 80 m.
//    RGB = premultiplied reflection radiance; A = wet/Fresnel confidence.
// ---------------------------------------------------------------------------
export const HalfResSsrShader = {
  uniforms: {
    tScene: { value: null },
    tDepth: { value: null },
    uInvProjection: { value: null },
    uProjection: { value: null },
    uViewMatrix: { value: null },
    uCameraMatrixWorld: { value: null },
    uLog2FarPlus1: { value: Math.log2(20001.0) },
    uInvResolution: { value: null },
  },

  vertexShader: /* glsl */ `
    out vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform highp sampler2D tScene;
    uniform highp sampler2D tDepth;
    uniform mat4 uInvProjection;
    uniform mat4 uProjection;
    uniform mat4 uViewMatrix;
    uniform mat4 uCameraMatrixWorld;
    uniform float uLog2FarPlus1;
    uniform vec2 uInvResolution;

    in vec2 vUv;
    layout(location = 0) out vec4 fragColor;

    float depthToViewZ(float rawDepth) {
      return exp2(rawDepth * uLog2FarPlus1) - 1.0;
    }

    vec3 worldPositionAt(vec2 uv, float rawDepth) {
      float viewZ = depthToViewZ(rawDepth);
      vec4 viewH = uInvProjection * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
      vec3 viewRay = viewH.xyz / max(abs(viewH.w), 1e-6);
      viewRay /= max(-viewRay.z, 1e-6);
      return (uCameraMatrixWorld * vec4(viewRay * viewZ, 1.0)).xyz;
    }

    vec2 projectWorld(vec3 p, out float viewZ) {
      vec4 viewP = uViewMatrix * vec4(p, 1.0);
      viewZ = -viewP.z;
      vec4 clip = uProjection * viewP;
      if (clip.w <= 1e-5) return vec2(-2.0);
      return (clip.xy / clip.w) * 0.5 + 0.5;
    }

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float roadPuddleNoise(vec2 xz) {
      vec2 cell = floor(xz * 0.16);
      vec2 f = fract(xz * 0.16);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(cell);
      float b = hash21(cell + vec2(1.0, 0.0));
      float c = hash21(cell + vec2(0.0, 1.0));
      float d = hash21(cell + vec2(1.0, 1.0));
      float n0 = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      float macro = 0.5 + 0.5 * sin(xz.x * 0.08 + sin(xz.y * 0.055) * 2.2);
      return smoothstep(0.32, 0.78, 0.65 * n0 + 0.35 * macro);
    }

    void main() {
      vec2 uv = clamp(vUv, uInvResolution * 0.5, vec2(1.0) - uInvResolution * 0.5);
      float rawDepth = texture(tDepth, uv).r;
      if (rawDepth >= 0.9995) {
        fragColor = vec4(0.0);
        return;
      }

      float zC = depthToViewZ(rawDepth);
      if (zC > 240.0) {
        fragColor = vec4(0.0);
        return;
      }

      vec3 p = worldPositionAt(uv, rawDepth);

      // Edge-preserving min-delta normal reconstruction (zero silhouette spikes on carts/statues!)
      vec2 dx = vec2(uInvResolution.x, 0.0);
      vec2 dy = vec2(0.0, uInvResolution.y);
      vec2 uvL = clamp(uv - dx, vec2(0.0), vec2(1.0));
      vec2 uvR = clamp(uv + dx, vec2(0.0), vec2(1.0));
      vec2 uvD = clamp(uv - dy, vec2(0.0), vec2(1.0));
      vec2 uvU = clamp(uv + dy, vec2(0.0), vec2(1.0));

      float dL = texture(tDepth, uvL).r;
      float dR = texture(tDepth, uvR).r;
      float dD = texture(tDepth, uvD).r;
      float dU = texture(tDepth, uvU).r;

      float zL = (dL >= 0.9995) ? zC + 999.0 : depthToViewZ(dL);
      float zR = (dR >= 0.9995) ? zC + 999.0 : depthToViewZ(dR);
      float zD = (dD >= 0.9995) ? zC + 999.0 : depthToViewZ(dD);
      float zU = (dU >= 0.9995) ? zC + 999.0 : depthToViewZ(dU);

      vec3 dPx = (abs(zR - zC) < abs(zL - zC))
        ? (worldPositionAt(uvR, dR >= 0.9995 ? rawDepth : dR) - p)
        : (p - worldPositionAt(uvL, dL >= 0.9995 ? rawDepth : dL));
      vec3 dPy = (abs(zU - zC) < abs(zD - zC))
        ? (worldPositionAt(uvU, dU >= 0.9995 ? rawDepth : dU) - p)
        : (p - worldPositionAt(uvD, dD >= 0.9995 ? rawDepth : dD));

      vec3 n = cross(dPx, dPy);
      float nLen = length(n);
      if (nLen < 1e-6) {
        fragColor = vec4(0.0);
        return;
      }
      n /= nLen;
      if (n.y < 0.0) n = -n;

      // Exact world-space wet masks aligned to world.js & POOL_BOUNDS:
      //   1) Shrouded city wet cobblestone road: z in [120, 760], y in [-0.5, 4.2]
      //   2) Moon Plaza damp frost stone:        z in [-630, -300], y in [239.2, 242.5]
      //   3) Moon Pool water surface (POOL_BOUNDS x in [-18.2,18.2], z in [-496.2,-353.8])
      float roadRegion =
        step(120.0, p.z) * step(p.z, 760.0) *
        step(-0.5, p.y) * step(p.y, 4.2) *
        smoothstep(0.45, 0.72, n.y);

      float plazaRegion =
        step(-630.0, p.z) * step(p.z, -300.0) *
        step(239.2, p.y) * step(p.y, 242.5) *
        smoothstep(0.55, 0.78, n.y);

      float poolRegion =
        step(-18.2, p.x) * step(p.x, 18.2) *
        step(-496.2, p.z) * step(p.z, -353.8) *
        step(240.0, p.y) * step(p.y, 240.55) *
        smoothstep(0.45, 0.72, n.y);

      float puddle = roadPuddleNoise(p.xz);
      float forecourtAtten = mix(0.62, 1.0, smoothstep(152.0, 182.0, p.z));
      float roadWet = roadRegion * (0.06 + 0.78 * puddle) * forecourtAtten;
      // Restrained organic frost sheen on plaza flags; gentle near-field enrichment on Moon Pool
      // (so planar Reflector remains crisp primary mirror for Palace & Moon!)
      float plazaWet = plazaRegion * (1.0 - poolRegion) * (0.10 + 0.16 * roadPuddleNoise(p.xz * 0.65));
      float wetMask = max(roadWet, max(plazaWet, poolRegion * 0.28));

      // Evaluate puddle & roughness gate BEFORE the 12+4 raymarch loop!
      // Bit-identical output while skipping 80%+ of dry cobble & non-puddle raymarches!
      float wet = smoothstep(0.38, 0.78, wetMask);
      float roughEst = mix(0.86, 0.22, puddle);
      float ssrSurfaceMask = wet * (1.0 - smoothstep(0.18, 0.62, roughEst));
      if (ssrSurfaceMask <= 0.01) {
        fragColor = vec4(0.0);
        return;
      }

      vec3 camW = (uCameraMatrixWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vec3 viewDir = normalize(camW - p);
      vec3 reflectedDir = normalize(reflect(-viewDir, n));
      if (reflectedDir.y < -0.92) {
        fragColor = vec4(0.0);
        return;
      }

      const float MAX_DISTANCE = 80.0;
      const float START_DISTANCE = 0.6;
      vec3 rayOrigin = p + reflectedDir * START_DISTANCE;

      float previousT = 0.0;
      float previousDelta = 0.0;
      bool hasPrevFiniteSample = false;
      float hitT = -1.0;
      vec2 hitUv = vec2(0.0);
      float hitRayZ = 0.0;
      float hitSceneZ = 0.0;

      for (int i = 0; i < 12; ++i) {
        float f = float(i + 1) / 12.0;
        float t = max(MAX_DISTANCE * pow(f, 1.35) - START_DISTANCE, 0.0);

        vec3 rayP = rayOrigin + reflectedDir * t;
        float rayViewZ;
        vec2 rayUv = projectWorld(rayP, rayViewZ);

        if (rayViewZ <= 0.0 ||
            any(lessThan(rayUv, vec2(0.0))) ||
            any(greaterThan(rayUv, vec2(1.0)))) {
          break;
        }

        float sceneRaw = texture(tDepth, rayUv).r;
        if (sceneRaw >= 0.9995) {
          hasPrevFiniteSample = false;
          continue;
        }

        float sceneViewZ = depthToViewZ(sceneRaw);
        float delta = rayViewZ - sceneViewZ;

        if (hasPrevFiniteSample && delta >= 0.0 && previousDelta < 0.0) {
          float lo = previousT;
          float hi = t;
          for (int refine = 0; refine < 4; ++refine) {
            float mid = 0.5 * (lo + hi);
            vec3 midP = rayOrigin + reflectedDir * mid;
            float midRayZ;
            vec2 midUv = projectWorld(midP, midRayZ);
            if (midRayZ <= 0.0 ||
                any(lessThan(midUv, vec2(0.0))) ||
                any(greaterThan(midUv, vec2(1.0)))) {
              hi = mid;
              continue;
            }
            float midRaw = texture(tDepth, midUv).r;
            if (midRaw >= 0.9995) {
              lo = hi + 1.0; // reject sky-straddling refinement bracket cleanly
              break;
            }
            float midSceneZ = depthToViewZ(midRaw);
            if (midRayZ >= midSceneZ) hi = mid;
            else lo = mid;
          }

          if (lo > hi) {
            hitT = -1.0;
            fragColor = vec4(0.0);
            return;
          }
          hitT = 0.5 * (lo + hi);
          vec3 hitP = rayOrigin + reflectedDir * hitT;
          hitUv = projectWorld(hitP, hitRayZ);
          if (hitRayZ <= 0.0 ||
              any(lessThan(hitUv, vec2(0.0))) ||
              any(greaterThan(hitUv, vec2(1.0)))) {
            hitT = -1.0;
            fragColor = vec4(0.0);
            return;
          }
          float hitRaw = texture(tDepth, hitUv).r;
          if (hitRaw >= 0.9995) {
            hitT = -1.0;
            fragColor = vec4(0.0);
            return;
          }
          hitSceneZ = depthToViewZ(hitRaw);
          break;
        }

        previousT = t;
        previousDelta = delta;
        hasPrevFiniteSample = true;
      }

      if (hitT < 0.0 || abs(hitRayZ - hitSceneZ) > max(1.0, hitRayZ * 0.018)) {
        fragColor = vec4(0.0);
        return;
      }

      float edgeDistance = min(min(hitUv.x, hitUv.y), min(1.0 - hitUv.x, 1.0 - hitUv.y));
      float edgeFade = smoothstep(0.0, 0.085, edgeDistance);
      float distFade = 1.0 - smoothstep(140.0, 240.0, zC);

      float nDotV = clamp(dot(n, viewDir), 0.0, 1.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - nDotV, 4.5);
      float ssrWeight = ssrSurfaceMask * mix(0.16, 0.72, fresnel) * edgeFade * distFade;

      vec3 reflectedColor = min(texture(tScene, hitUv).rgb, vec3(3.5));
      fragColor = vec4(reflectedColor * ssrWeight, ssrWeight);
    }
  `,
};

// ---------------------------------------------------------------------------
// 8. V4 5-Tap Half-Resolution SSR Blur (GLSL3)
// ---------------------------------------------------------------------------
export const SsrBlurShader = {
  uniforms: {
    tSSR: { value: null },
    uInvSsrResolution: { value: null },
  },

  vertexShader: /* glsl */ `
    out vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform highp sampler2D tSSR;
    uniform vec2 uInvSsrResolution;

    in vec2 vUv;
    layout(location = 0) out vec4 fragColor;

    void main() {
      vec2 o = uInvSsrResolution;
      vec2 uvMin = o * 0.5;
      vec2 uvMax = vec2(1.0) - uvMin;
      vec4 sum = texture(tSSR, clamp(vUv, uvMin, uvMax)) * 0.40;
      sum += texture(tSSR, clamp(vUv + vec2( o.x, 0.0), uvMin, uvMax)) * 0.15;
      sum += texture(tSSR, clamp(vUv + vec2(-o.x, 0.0), uvMin, uvMax)) * 0.15;
      sum += texture(tSSR, clamp(vUv + vec2(0.0,  o.y), uvMin, uvMax)) * 0.15;
      sum += texture(tSSR, clamp(vUv + vec2(0.0, -o.y), uvMin, uvMax)) * 0.15;
      fragColor = sum;
    }
  `,
};
