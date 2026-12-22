// ============================================================================
//  src/fx/post.js — V4 Steam-AAA Post-Processing Pipeline (Wave B2 / #155)
//  Owner: @plaza
//
//  Contract: export async function createPost(ctx)
//    -> { render(dt, t), setSize(w, h), setPixelRatio(pr), setEclipseFactor(f), applyPatina(root), dispose() }
//
//  Render Graph:
//    1) 1 jittered HDR scene render -> `sceneRT` (8-frame Halton sequence, cleanly restored!)
//    2) Full-res temporal resolve (`TaaResolveShader`, RGB=HDR, A=raw log depth) -> `taaHistoryA/B`
//    3) ~0.35x crepuscular moon corona rays (skipped when moon behind camera)
//    4) ~0.35x true shadow-map volumetric moon-shafts (GLSL3 sampler2DShadow) + 9-tap bilateral blur
//    5) 0.5x Horizon GTAO + 13-tap depth-aware bilateral denoise
//    6) 0.5x Wet-Surface SSR (12 coarse + 4 binary refine) + 5-tap blur (skipped on high aerial views)
//    7) 3-mip Karis/Tent Dual-Filter Bloom (5 passes, uBloomStrength = 0.21)
//    8) Single FinalCompositePass -> screen (SSR + Luma-Weighted CAS + GTAO + fog + shafts + bloom
//       + ACESFilmic + sRGB + nocturnal chiaroscuro / eclipse grade + vignette + film grain)
// ============================================================================
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import {
  HalfResGodRayShader,
  VolumetricMoonShaftsShader,
  VolumetricBilateralBlurShader,
  HalfResGtaoShader,
  GtaoBilateralBlurShader,
  BloomPrefilterShader,
  BloomDownsampleShader,
  BloomUpsampleShader,
  FinalCompositeShader,
  TaaResolveShader,
  HalfResSsrShader,
  SsrBlurShader,
} from './shaders.js';
import { applyPatinaToScene, setPatinaEclipse } from './patina.js';
import { probeWebGPUReadiness } from './webgpuCheck.js';

const HALTON8 = [
  [ 0.000000, -0.166667],
  [-0.250000,  0.166667],
  [ 0.250000, -0.388889],
  [-0.375000, -0.055556],
  [ 0.125000,  0.277778],
  [-0.125000, -0.277778],
  [ 0.375000,  0.055556],
  [-0.437500,  0.388889],
];

export async function createPost(ctx) {
  const { THREE, scene, camera, renderer, world, params, events } = ctx;

  const moonLightDir = world.moon.dir.clone().normalize();
  const visualMoonDir = (world.moon.visualDir || world.moon.dir).clone().normalize();
  const moonDistance = world.moon.distance;
  const allowTraaParam = !(params && params.has('notaa'));
  const forcedDprVal = params && params.has('dpr') ? parseFloat(params.get('dpr')) || 1 : 0;

  let qEnableTraa = ctx.qualityConfig?.enableTraa !== false;
  let qEnableSsr = ctx.qualityConfig?.enableSsr !== false;
  let qEnableGtao = ctx.qualityConfig?.enableGtao !== false;
  let qEnableShafts = ctx.qualityConfig?.enableShafts !== false;

  // Read-only WebGPU / TSL readiness telemetry (zero impact on 60 fps WebGL2 path)
  probeWebGPUReadiness(ctx);

  // Idempotent, deduplicated V4 patina + 3D voxel irradiance probe hook
  let patinaSweepPromise = null;
  let postDisposed = false;
  const runPatinaSweep = (root = scene) => {
    if (postDisposed) return Promise.resolve(0);
    if (root === scene && patinaSweepPromise) return patinaSweepPromise;
    const p = applyPatinaToScene(root, ctx).finally(() => {
      if (root === scene && patinaSweepPromise === p) patinaSweepPromise = null;
    });
    if (root === scene) patinaSweepPromise = p;
    return p;
  };
  const onPetrify = () => { runPatinaSweep(scene); };
  runPatinaSweep(scene);
  events?.addEventListener?.('petrify', onPetrify);

  // Keep scene/history buffers at the renderer's effective DPR. Do not silently
  // downscale a Retina canvas to a 2880x1800 internal render target.
  const MAX_RT_W = Infinity;
  const MAX_RT_H = Infinity;

  const initSize = renderer.getSize(new THREE.Vector2());
  let curW = Math.max(1, initSize.x);
  let curH = Math.max(1, initSize.y);
  let curPR = renderer.getPixelRatio();
  let rtW = 1;
  let rtH = 1;

  function computeRtDims(w, h, pr) {
    let pw = Math.max(1, Math.round(w * pr));
    let ph = Math.max(1, Math.round(h * pr));
    if (pw > MAX_RT_W || ph > MAX_RT_H) {
      const scale = Math.min(MAX_RT_W / pw, MAX_RT_H / ph);
      pw = Math.max(1, Math.round(pw * scale));
      ph = Math.max(1, Math.round(ph * scale));
    }
    return [pw, ph];
  }

  [rtW, rtH] = computeRtDims(curW, curH, curPR);

  const makeDepthTex = (w, h) => {
    const depth = new THREE.DepthTexture(w, h);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    depth.wrapS = THREE.ClampToEdgeWrapping;
    depth.wrapT = THREE.ClampToEdgeWrapping;
    return depth;
  };

  const makeColorRT = (w, h, name, filter = THREE.LinearFilter) => {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: filter,
      magFilter: filter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
    rt.texture.name = name;
    rt.texture.colorSpace = THREE.NoColorSpace;
    rt.texture.generateMipmaps = false;
    rt.texture.wrapS = THREE.ClampToEdgeWrapping;
    rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  };

  // -------------------------------------------------------------------------
  // 1. Scene HDR + Three.js Logarithmic DepthTexture
  // -------------------------------------------------------------------------
  const sceneRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: true,
    stencilBuffer: false,
    depthTexture: makeDepthTex(rtW, rtH),
  });
  sceneRT.texture.name = 'Post.sceneHDR';
  sceneRT.texture.generateMipmaps = false;
  sceneRT.texture.wrapS = THREE.ClampToEdgeWrapping;
  sceneRT.texture.wrapT = THREE.ClampToEdgeWrapping;

  // Ping-pong TAA history targets: RGB = resolved linear HDR, A = raw log depth
  const taaHistoryA = makeColorRT(rtW, rtH, 'Post.taaHistoryA');
  const taaHistoryB = makeColorRT(rtW, rtH, 'Post.taaHistoryB');
  let taaReadIndex = 0;
  let historyValid = false;
  let historyFrames = 0;
  let haltonIndex = 0;

  // -------------------------------------------------------------------------
  // 2. Low-Res God-Rays & Shadow-Map Volumetric Moon-Shafts (0.35x)
  // -------------------------------------------------------------------------
  let shaftW = Math.max(128, Math.round(rtW * 0.35));
  let shaftH = Math.max(72, Math.round(rtH * 0.35));
  const godRayRT = makeColorRT(shaftW, shaftH, 'Post.godRaysLow');
  const shaftRT = makeColorRT(shaftW, shaftH, 'Post.volShaftsRaw', THREE.NearestFilter);
  const shaftBlurRT = makeColorRT(shaftW, shaftH, 'Post.volShaftsBlur');

  // -------------------------------------------------------------------------
  // 3. Half-Res GTAO & Half-Res Wet-Surface SSR (0.5x)
  // -------------------------------------------------------------------------
  let halfW = Math.max(128, Math.round(rtW * 0.5));
  let halfH = Math.max(72, Math.round(rtH * 0.5));
  const gtaoRT = makeColorRT(halfW, halfH, 'Post.gtaoRawHalf', THREE.NearestFilter);
  const gtaoBlurRT = makeColorRT(halfW, halfH, 'Post.gtaoBlurHalf');

  let ssrW = halfW;
  let ssrH = halfH;
  const ssrRT = makeColorRT(ssrW, ssrH, 'Post.ssrRawHalf', THREE.NearestFilter);
  const ssrBlurRT = makeColorRT(ssrW, ssrH, 'Post.ssrBlurHalf');

  // -------------------------------------------------------------------------
  // 4. 3-Mip Karis/Tent Dual-Filter Bloom (5 passes: 1 prefilter + 2 down + 2 up)
  // -------------------------------------------------------------------------
  const BLOOM_MIPS = 3;
  const bloomRTs = [];
  const makeBloomDims = (w, h) => {
    const dims = [];
    let bw = Math.max(64, Math.round(w * 0.375));
    let bh = Math.max(36, Math.round(h * 0.375));
    for (let i = 0; i < BLOOM_MIPS; i++) {
      dims.push([bw, bh]);
      bw = Math.max(16, Math.round(bw * 0.5));
      bh = Math.max(16, Math.round(bh * 0.5));
    }
    return dims;
  };
  for (const [bw, bh] of makeBloomDims(rtW, rtH)) {
    bloomRTs.push(makeColorRT(bw, bh, `Post.bloomMip${bloomRTs.length}`));
  }

  // -------------------------------------------------------------------------
  // 5. Shader Materials
  // -------------------------------------------------------------------------
  const rayUniforms = THREE.UniformsUtils.clone(HalfResGodRayShader.uniforms);
  rayUniforms.tDepth.value = sceneRT.depthTexture;
  rayUniforms.uMoonUV.value = new THREE.Vector2(0.5, 0.5);
  const rayMat = new THREE.ShaderMaterial({
    uniforms: rayUniforms,
    vertexShader: HalfResGodRayShader.vertexShader,
    fragmentShader: HalfResGodRayShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const shaftUniforms = THREE.UniformsUtils.clone(VolumetricMoonShaftsShader.uniforms);
  shaftUniforms.tDepth.value = sceneRT.depthTexture;
  shaftUniforms.uMoonShadowMap.value = null;
  shaftUniforms.uMoonShadowMatrix.value = new THREE.Matrix4();
  shaftUniforms.uInvProjection.value = new THREE.Matrix4();
  shaftUniforms.uCameraMatrixWorld.value = new THREE.Matrix4();
  shaftUniforms.uCameraPos.value = new THREE.Vector3();
  shaftUniforms.uMoonLightDir.value = moonLightDir.clone();
  const shaftMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: shaftUniforms,
    vertexShader: VolumetricMoonShaftsShader.vertexShader,
    fragmentShader: VolumetricMoonShaftsShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const shaftBlurUniforms = THREE.UniformsUtils.clone(VolumetricBilateralBlurShader.uniforms);
  shaftBlurUniforms.tShafts.value = shaftRT.texture;
  shaftBlurUniforms.uInvShaftRes.value = new THREE.Vector2(1 / shaftW, 1 / shaftH);
  const shaftBlurMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: shaftBlurUniforms,
    vertexShader: VolumetricBilateralBlurShader.vertexShader,
    fragmentShader: VolumetricBilateralBlurShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const gtaoUniforms = THREE.UniformsUtils.clone(HalfResGtaoShader.uniforms);
  gtaoUniforms.tDepth.value = sceneRT.depthTexture;
  gtaoUniforms.uInvHalfRes.value = new THREE.Vector2(1 / halfW, 1 / halfH);
  gtaoUniforms.uTanHalfFov.value = new THREE.Vector2(1, 1);
  const gtaoMat = new THREE.ShaderMaterial({
    uniforms: gtaoUniforms,
    vertexShader: HalfResGtaoShader.vertexShader,
    fragmentShader: HalfResGtaoShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const gtaoBlurUniforms = THREE.UniformsUtils.clone(GtaoBilateralBlurShader.uniforms);
  gtaoBlurUniforms.tGtao.value = gtaoRT.texture;
  gtaoBlurUniforms.uInvHalfRes.value = new THREE.Vector2(1 / halfW, 1 / halfH);
  const gtaoBlurMat = new THREE.ShaderMaterial({
    uniforms: gtaoBlurUniforms,
    vertexShader: GtaoBilateralBlurShader.vertexShader,
    fragmentShader: GtaoBilateralBlurShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const taaUniforms = THREE.UniformsUtils.clone(TaaResolveShader.uniforms);
  taaUniforms.tCurrent.value = sceneRT.texture;
  taaUniforms.tDepth.value = sceneRT.depthTexture;
  taaUniforms.tHistory.value = taaHistoryA.texture;
  taaUniforms.uInvProjection.value = new THREE.Matrix4();
  taaUniforms.uCameraMatrixWorld.value = new THREE.Matrix4();
  taaUniforms.uPrevViewProjection.value = new THREE.Matrix4();
  taaUniforms.uPrevRotViewProjection.value = new THREE.Matrix4();
  taaUniforms.uPrevViewMatrix.value = new THREE.Matrix4();
  taaUniforms.uResolution.value = new THREE.Vector2(rtW, rtH);
  const taaMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: taaUniforms,
    vertexShader: TaaResolveShader.vertexShader,
    fragmentShader: TaaResolveShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const ssrUniforms = THREE.UniformsUtils.clone(HalfResSsrShader.uniforms);
  ssrUniforms.tScene.value = taaHistoryA.texture;
  ssrUniforms.tDepth.value = sceneRT.depthTexture;
  ssrUniforms.uInvProjection.value = new THREE.Matrix4();
  ssrUniforms.uProjection.value = new THREE.Matrix4();
  ssrUniforms.uViewMatrix.value = new THREE.Matrix4();
  ssrUniforms.uCameraMatrixWorld.value = new THREE.Matrix4();
  ssrUniforms.uInvResolution.value = new THREE.Vector2(1 / rtW, 1 / rtH);
  const ssrMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: ssrUniforms,
    vertexShader: HalfResSsrShader.vertexShader,
    fragmentShader: HalfResSsrShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const ssrBlurUniforms = THREE.UniformsUtils.clone(SsrBlurShader.uniforms);
  ssrBlurUniforms.tSSR.value = ssrRT.texture;
  ssrBlurUniforms.uInvSsrResolution.value = new THREE.Vector2(1 / ssrW, 1 / ssrH);
  const ssrBlurMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: ssrBlurUniforms,
    vertexShader: SsrBlurShader.vertexShader,
    fragmentShader: SsrBlurShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const prefilterUniforms = THREE.UniformsUtils.clone(BloomPrefilterShader.uniforms);
  prefilterUniforms.tDiffuse.value = sceneRT.texture;
  prefilterUniforms.uTexelSize.value = new THREE.Vector2(1 / rtW, 1 / rtH);
  const prefilterMat = new THREE.ShaderMaterial({
    uniforms: prefilterUniforms,
    vertexShader: BloomPrefilterShader.vertexShader,
    fragmentShader: BloomPrefilterShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const downUniforms = THREE.UniformsUtils.clone(BloomDownsampleShader.uniforms);
  downUniforms.uTexelSize.value = new THREE.Vector2(1, 1);
  const downMat = new THREE.ShaderMaterial({
    uniforms: downUniforms,
    vertexShader: BloomDownsampleShader.vertexShader,
    fragmentShader: BloomDownsampleShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const upUniforms = THREE.UniformsUtils.clone(BloomUpsampleShader.uniforms);
  upUniforms.uTexelSize.value = new THREE.Vector2(1, 1);
  upUniforms.uScatter.value = 0.72;
  const upMat = new THREE.ShaderMaterial({
    uniforms: upUniforms,
    vertexShader: BloomUpsampleShader.vertexShader,
    fragmentShader: BloomUpsampleShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    transparent: true,
    toneMapped: false,
  });

  const finalUniforms = THREE.UniformsUtils.clone(FinalCompositeShader.uniforms);
  finalUniforms.tDiffuse.value = sceneRT.texture;
  finalUniforms.tDepth.value = sceneRT.depthTexture;
  finalUniforms.tGodRays.value = godRayRT.texture;
  finalUniforms.tVolumetricShafts.value = shaftBlurRT.texture;
  finalUniforms.tBloom.value = bloomRTs[0].texture;
  finalUniforms.tGtao.value = gtaoBlurRT.texture;
  finalUniforms.tSSR.value = ssrBlurRT.texture;
  finalUniforms.uInvProjection.value = new THREE.Matrix4();
  finalUniforms.uCameraMatrixWorld.value = new THREE.Matrix4();
  finalUniforms.uCameraPos.value = new THREE.Vector3();
  finalUniforms.uVisualMoonDir.value = visualMoonDir.clone();
  finalUniforms.uResolution.value = new THREE.Vector2(rtW, rtH);
  finalUniforms.uBloomStrength.value = 0.175;
  finalUniforms.uCASStrength.value = qEnableTraa ? 0.36 : 0.18;
  finalUniforms.uSsrScale.value = 1.0;
  finalUniforms.uTaaActive.value = 0.0;
  finalUniforms.uGodRayScale.value = 1.0;
  finalUniforms.uVolShaftScale.value = 0.0;
  finalUniforms.uAoStrength.value = qEnableGtao ? 0.84 : 0.0;
  finalUniforms.uEclipse.value = 0.0;
  finalUniforms.uExposure.value = renderer.toneMappingExposure ?? 1.0;
  const immersionUniformNames = [
    'uFrostVignette',
    'uLanternWarmth',
    'uCinematicBars',
    'uStoryFlash',
    'uHeartPulse',
  ];
  for (const name of immersionUniformNames) {
    finalUniforms[name].value = 0.0;
  }

  const finalMat = new THREE.ShaderMaterial({
    uniforms: finalUniforms,
    vertexShader: FinalCompositeShader.vertexShader,
    fragmentShader: FinalCompositeShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const fsQuad = new FullScreenQuad(finalMat);

  const tmpCamForward = new THREE.Vector3();
  const tmpCamWorld = new THREE.Vector3();
  const tmpMoonWorld = new THREE.Vector3();
  const tmpMoonNdc = new THREE.Vector3();
  const previousCameraPosition = new THREE.Vector3();
  const previousCameraForward = new THREE.Vector3();
  let havePreviousCamera = false;

  const currentViewProjection = new THREE.Matrix4();
  const currentRotViewMatrix = new THREE.Matrix4();
  const currentRotViewProjection = new THREE.Matrix4();
  const previousViewProjection = new THREE.Matrix4();
  const previousRotViewProjection = new THREE.Matrix4();
  const previousViewMatrix = new THREE.Matrix4();
  const originalProjection = new THREE.Matrix4();
  const originalProjectionInverse = new THREE.Matrix4();
  const jitteredProjection = new THREE.Matrix4();
  const jitteredProjectionInverse = new THREE.Matrix4();

  let eclipseFactor = 0.0;

  function invalidateHistory() {
    historyValid = false;
    historyFrames = 0;
    taaReadIndex = 0;
    haltonIndex = 0;
    taaUniforms.uHistoryValid.value = 0.0;
  }

  function resizeTargetsIfNeeded() {
    const [newW, newH] = computeRtDims(curW, curH, curPR);
    if (newW === rtW && newH === rtH) return;

    rtW = newW;
    rtH = newH;

    sceneRT.setSize(rtW, rtH);
    taaHistoryA.setSize(rtW, rtH);
    taaHistoryB.setSize(rtW, rtH);
    invalidateHistory();

    rayUniforms.tDepth.value = sceneRT.depthTexture;
    shaftUniforms.tDepth.value = sceneRT.depthTexture;
    gtaoUniforms.tDepth.value = sceneRT.depthTexture;
    taaUniforms.tCurrent.value = sceneRT.texture;
    taaUniforms.tDepth.value = sceneRT.depthTexture;
    ssrUniforms.tDepth.value = sceneRT.depthTexture;
    finalUniforms.tDepth.value = sceneRT.depthTexture;

    shaftW = Math.max(128, Math.round(rtW * 0.35));
    shaftH = Math.max(72, Math.round(rtH * 0.35));
    godRayRT.setSize(shaftW, shaftH);
    shaftRT.setSize(shaftW, shaftH);
    shaftBlurRT.setSize(shaftW, shaftH);
    shaftBlurUniforms.uInvShaftRes.value.set(1 / shaftW, 1 / shaftH);

    halfW = Math.max(128, Math.round(rtW * 0.5));
    halfH = Math.max(72, Math.round(rtH * 0.5));
    gtaoRT.setSize(halfW, halfH);
    gtaoBlurRT.setSize(halfW, halfH);
    gtaoUniforms.uInvHalfRes.value.set(1 / halfW, 1 / halfH);
    gtaoBlurUniforms.uInvHalfRes.value.set(1 / halfW, 1 / halfH);

    ssrW = halfW;
    ssrH = halfH;
    ssrRT.setSize(ssrW, ssrH);
    ssrBlurRT.setSize(ssrW, ssrH);
    ssrUniforms.uInvResolution.value.set(1 / rtW, 1 / rtH);
    ssrBlurUniforms.uInvSsrResolution.value.set(1 / ssrW, 1 / ssrH);

    const bDims = makeBloomDims(rtW, rtH);
    for (let i = 0; i < BLOOM_MIPS; i++) {
      bloomRTs[i].setSize(bDims[i][0], bDims[i][1]);
    }

    prefilterUniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
    taaUniforms.uResolution.value.set(rtW, rtH);
    finalUniforms.uResolution.value.set(rtW, rtH);
  }

  return {
    setPixelRatio(pr) {
      curPR = Math.max(0.5, pr);
      resizeTargetsIfNeeded();
    },

    setSize(w, h) {
      curW = Math.max(1, w);
      curH = Math.max(1, h);
      resizeTargetsIfNeeded();
    },

    setEclipseFactor(f) {
      eclipseFactor = Math.max(0, Math.min(1, Number(f) || 0));
      rayUniforms.uEclipse.value = eclipseFactor;
      shaftUniforms.uEclipse.value = eclipseFactor;
      finalUniforms.uEclipse.value = eclipseFactor;
      setPatinaEclipse(eclipseFactor);
    },

    setImmersion(values = {}) {
      if (params?.has('shot')) return;
      for (const name of immersionUniformNames) {
        if (Number.isFinite(values[name])) {
          finalUniforms[name].value = THREE.MathUtils.clamp(values[name], 0, 1);
        }
      }
    },

    applyPatina(root) {
      return runPatinaSweep(root || scene);
    },

    setQuality(preset) {
      if (!preset || typeof preset !== 'object') return;
      const prevTraa = qEnableTraa;
      qEnableTraa = preset.enableTraa !== false;
      qEnableSsr = preset.enableSsr !== false;
      qEnableGtao = preset.enableGtao !== false;
      qEnableShafts = preset.enableShafts !== false;
      if (qEnableTraa !== prevTraa) {
        invalidateHistory();
      }
      finalUniforms.uAoStrength.value = qEnableGtao ? 0.84 : 0.0;
      finalUniforms.uCASStrength.value = qEnableTraa ? 0.36 : 0.18;
      if (!qEnableShafts) finalUniforms.uVolShaftScale.value = 0.0;
      if (!qEnableSsr) finalUniforms.uSsrScale.value = 0.0;
    },

    resetHistory: invalidateHistory,
    get rtWidth() { return rtW; },
    get rtHeight() { return rtH; },

    render(dt, t) {
      const oldAutoClear = renderer.autoClear;
      const oldTarget = renderer.getRenderTarget();
      const oldQuadMat = fsQuad.material;

      try {
        const taaEnabled = allowTraaParam && qEnableTraa;
        camera.updateMatrixWorld(true);
        tmpCamWorld.setFromMatrixPosition(camera.matrixWorld);
        camera.getWorldDirection(tmpCamForward);

        let resetHistory = !historyValid;
        let camMove = 0;
        let camDot = 1;
        if (taaEnabled && havePreviousCamera) {
          camMove = tmpCamWorld.distanceTo(previousCameraPosition);
          camDot = Math.min(1, Math.max(-1, tmpCamForward.dot(previousCameraForward)));
          // Reprojected history is not reliable during ordinary WASD/mouse movement.
          // Reset immediately rather than accumulating a visibly smeared trail.
          if (camMove > 0.001 || camDot < 0.99999) {
            resetHistory = true;
          }
        }
        if (resetHistory) {
          invalidateHistory();
        }

        originalProjection.copy(camera.projectionMatrix);
        originalProjectionInverse.copy(camera.projectionMatrixInverse);

        if (taaEnabled) {
          const jitter = HALTON8[haltonIndex & 7];
          const e = camera.projectionMatrix.elements;
          const jx = (2.0 * jitter[0]) / rtW;
          const jy = (2.0 * jitter[1]) / rtH;

          if (camera.isPerspectiveCamera) {
            e[8] += jx;
            e[9] += jy;
          } else {
            e[12] += jx;
            e[13] += jy;
          }
          camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        }

        jitteredProjection.copy(camera.projectionMatrix);
        jitteredProjectionInverse.copy(camera.projectionMatrixInverse);
        // CRITICAL: Use UNJITTERED projection matrices for TRAA velocity reprojection!
        // Using jittered VP causes previousUv != vUv even when stationary, recursively bilinear-blurring every frame.
        currentViewProjection.multiplyMatrices(originalProjection, camera.matrixWorldInverse);
        // Rotation-only unjittered view-projection (zero translation) for sharp sky reprojection!
        currentRotViewMatrix.copy(camera.matrixWorldInverse);
        currentRotViewMatrix.elements[12] = 0;
        currentRotViewMatrix.elements[13] = 0;
        currentRotViewMatrix.elements[14] = 0;
        currentRotViewProjection.multiplyMatrices(originalProjection, currentRotViewMatrix);

        const log2Far = Math.log2(camera.far + 1.0);
        const resolvedTargetIndex = 1 - taaReadIndex;
        const resolvedTarget = resolvedTargetIndex === 0 ? taaHistoryA : taaHistoryB;

        // 1) Exactly one jittered HDR scene render
        renderer.autoClear = true;
        renderer.setRenderTarget(sceneRT);
        try {
          renderer.render(scene, camera);
        } finally {
          camera.projectionMatrix.copy(originalProjection);
          camera.projectionMatrixInverse.copy(originalProjectionInverse);
        }

        // 2) 8-Frame Halton TRAA resolve (unjittered reprojection + motion-adaptive weight -> zero temporal smear!)
        let resolvedTexture = sceneRT.texture;
        let taaActiveNow = 0.0;
        if (taaEnabled) {
          taaUniforms.tCurrent.value = sceneRT.texture;
          taaUniforms.tDepth.value = sceneRT.depthTexture;
          taaUniforms.tHistory.value = taaReadIndex === 0 ? taaHistoryA.texture : taaHistoryB.texture;
          taaUniforms.uInvProjection.value.copy(originalProjectionInverse);
          taaUniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);
          taaUniforms.uPrevViewProjection.value.copy(previousViewProjection);
          taaUniforms.uPrevRotViewProjection.value.copy(previousRotViewProjection);
          taaUniforms.uPrevViewMatrix.value.copy(previousViewMatrix);
          taaUniforms.uLog2FarPlus1.value = log2Far;
          taaUniforms.uResolution.value.set(rtW, rtH);
          taaUniforms.uHistoryValid.value = historyValid ? 1.0 : 0.0;
          // No accumulation while moving. A reset frame resolves from current scene only.
          const moving = camMove > 0.001 || camDot < 0.99999;
          taaUniforms.uHistoryWeight.value =
            historyValid && !moving
              ? Math.min(historyFrames / (historyFrames + 1.0), 0.35)
              : 0.0;

          fsQuad.material = taaMat;
          renderer.autoClear = false;
          renderer.setRenderTarget(resolvedTarget);
          fsQuad.render(renderer);

          taaActiveNow = historyValid ? 1.0 : 0.0;
          taaReadIndex = resolvedTargetIndex;
          resolvedTexture = resolvedTarget.texture;
          historyValid = true;
          historyFrames = Math.min(historyFrames + 1, 8);
          haltonIndex = (haltonIndex + 1) & 7;

          previousViewProjection.copy(currentViewProjection);
          previousRotViewProjection.copy(currentRotViewProjection);
          previousViewMatrix.copy(camera.matrixWorldInverse);
        } else {
          historyValid = false;
          historyFrames = 0;
        }

        previousCameraPosition.copy(tmpCamWorld);
        previousCameraForward.copy(tmpCamForward);
        havePreviousCamera = true;

        finalUniforms.tDiffuse.value = resolvedTexture;
        finalUniforms.uTaaActive.value = taaActiveNow;
        finalUniforms.uInvProjection.value.copy(jitteredProjectionInverse);
        finalUniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);
        finalUniforms.uCameraPos.value.copy(tmpCamWorld);
        finalUniforms.uLog2FarPlus1.value = log2Far;
        finalUniforms.uExposure.value = renderer.toneMappingExposure ?? 1.0;
        finalUniforms.uTime.value = t;

        const aspect = curW / Math.max(curH, 1);
        rayUniforms.uAspect.value = aspect;
        rayUniforms.uTime.value = t;

        const frontDot = tmpCamForward.dot(visualMoonDir);
        const smoothFront = Math.max(0, Math.min(1, (frontDot - 0.18) / 0.35));
        rayUniforms.uMoonFront.value = smoothFront;

        renderer.autoClear = false;

        // 3) Low-res crepuscular moon corona rays (skipped when moon is behind camera)
        if (smoothFront > 0.001) {
          tmpMoonWorld.copy(tmpCamWorld).addScaledVector(visualMoonDir, moonDistance);
          tmpMoonNdc.copy(tmpMoonWorld).project(camera);
          rayUniforms.uMoonUV.value.set(tmpMoonNdc.x * 0.5 + 0.5, tmpMoonNdc.y * 0.5 + 0.5);
          finalUniforms.uGodRayScale.value = 1.0;

          fsQuad.material = rayMat;
          renderer.setRenderTarget(godRayRT);
          fsQuad.render(renderer);
        } else {
          finalUniforms.uGodRayScale.value = 0.0;
        }

        // 4) True 3D Shadow-Map Volumetric Moon-Shafts + 9-tap bilateral blur (0.35x)
        //    Cleanly skipped when disabled by quality preset or close inside/facing palace doorway
        const moonLight = ctx.registry?.sky?.moonLight;
        const moonShadowTex = moonLight?.shadow?.map?.depthTexture || null;
        const skipShaftsInSanctum = tmpCamWorld.z < -630 && tmpCamForward.z < -0.2;
        if (qEnableShafts && moonShadowTex && !skipShaftsInSanctum) {
          shaftUniforms.uMoonShadowMap.value = moonShadowTex;
          shaftUniforms.uMoonShadowMatrix.value.copy(moonLight.shadow.matrix);
          shaftUniforms.uInvProjection.value.copy(jitteredProjectionInverse);
          shaftUniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);
          shaftUniforms.uCameraPos.value.copy(tmpCamWorld);
          shaftUniforms.uLog2FarPlus1.value = log2Far;
          shaftUniforms.uTime.value = t;

          fsQuad.material = shaftMat;
          renderer.setRenderTarget(shaftRT);
          fsQuad.render(renderer);

          fsQuad.material = shaftBlurMat;
          renderer.setRenderTarget(shaftBlurRT);
          fsQuad.render(renderer);
          finalUniforms.uVolShaftScale.value = 1.0;
        } else {
          finalUniforms.uVolShaftScale.value = 0.0;
        }

        // 5) Half-res Horizon GTAO + 13-tap bilateral denoise (0.5x; skipped in smooth preset)
        if (qEnableGtao) {
          const projE = originalProjection.elements;
          gtaoUniforms.uTanHalfFov.value.set(
            1.0 / Math.max(projE[0], 1e-4),
            1.0 / Math.max(projE[5], 1e-4)
          );
          gtaoUniforms.uLog2FarPlus1.value = log2Far;

          fsQuad.material = gtaoMat;
          renderer.setRenderTarget(gtaoRT);
          fsQuad.render(renderer);

          gtaoBlurUniforms.uLog2FarPlus1.value = log2Far;
          fsQuad.material = gtaoBlurMat;
          renderer.setRenderTarget(gtaoBlurRT);
          fsQuad.render(renderer);
          finalUniforms.uAoStrength.value = 0.84;
        } else {
          finalUniforms.uAoStrength.value = 0.0;
        }

        // 6) Half-res Wet-Surface SSR + 5-tap blur (skipped in smooth preset or when no wet road visible)
        const isHighAerial = tmpCamWorld.y > 265 && tmpCamWorld.z > 200;
        const isSteepSky = tmpCamForward.y > 0.35;
        const isPastPlazaFacingPalace = tmpCamWorld.z < -612 && tmpCamForward.z < 0.15;
        const isAbovePlazaLookingUp = tmpCamWorld.y > 246 && tmpCamForward.y > -0.02;
        const isOnPlateauNoRoad = tmpCamWorld.y > 245 && tmpCamWorld.z < -120;
        const isOnDryStairs = tmpCamWorld.y > 12 && tmpCamWorld.y < 235 && tmpCamWorld.z <= 122 && tmpCamWorld.z >= -302;
        if (qEnableSsr && !isHighAerial && !isSteepSky && !isPastPlazaFacingPalace && !isAbovePlazaLookingUp && !isOnPlateauNoRoad && !isOnDryStairs) {
          ssrUniforms.tScene.value = resolvedTexture;
          ssrUniforms.tDepth.value = sceneRT.depthTexture;
          ssrUniforms.uInvProjection.value.copy(jitteredProjectionInverse);
          ssrUniforms.uProjection.value.copy(jitteredProjection);
          ssrUniforms.uViewMatrix.value.copy(camera.matrixWorldInverse);
          ssrUniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);
          ssrUniforms.uLog2FarPlus1.value = log2Far;
          ssrUniforms.uInvResolution.value.set(1 / rtW, 1 / rtH);

          fsQuad.material = ssrMat;
          renderer.setRenderTarget(ssrRT);
          fsQuad.render(renderer);

          fsQuad.material = ssrBlurMat;
          renderer.setRenderTarget(ssrBlurRT);
          fsQuad.render(renderer);
          finalUniforms.uSsrScale.value = 1.0;
        } else {
          finalUniforms.uSsrScale.value = 0.0;
        }

        // 7) 3-Mip Karis/Tent Dual-Filter Bloom (5 passes: 1 prefilter + 2 down + 2 up)
        prefilterUniforms.tDiffuse.value = resolvedTexture;
        prefilterUniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);

        fsQuad.material = prefilterMat;
        renderer.setRenderTarget(bloomRTs[0]);
        fsQuad.render(renderer);

        fsQuad.material = downMat;
        for (let i = 1; i < BLOOM_MIPS; i++) {
          const src = bloomRTs[i - 1];
          downUniforms.tDiffuse.value = src.texture;
          downUniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
          renderer.setRenderTarget(bloomRTs[i]);
          fsQuad.render(renderer);
        }

        fsQuad.material = upMat;
        for (let i = BLOOM_MIPS - 1; i >= 1; i--) {
          const src = bloomRTs[i];
          const dst = bloomRTs[i - 1];
          upUniforms.tDiffuse.value = src.texture;
          upUniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
          upUniforms.uScatter.value = i === 1 ? 0.68 : 0.78;
          renderer.setRenderTarget(dst);
          fsQuad.render(renderer);
        }

        // 8) Single FinalComposite pass straight to screen
        finalUniforms.tBloom.value = bloomRTs[0].texture;
        finalUniforms.tGtao.value = gtaoBlurRT.texture;
        finalUniforms.tSSR.value = ssrBlurRT.texture;

        fsQuad.material = finalMat;
        renderer.setRenderTarget(null);
        fsQuad.render(renderer);
      } finally {
        fsQuad.material = oldQuadMat;
        camera.projectionMatrix.copy(originalProjection);
        camera.projectionMatrixInverse.copy(originalProjectionInverse);
        renderer.setRenderTarget(oldTarget);
        renderer.autoClear = oldAutoClear;
      }
    },

    dispose() {
      postDisposed = true;
      events?.removeEventListener?.('petrify', onPetrify);
      patinaSweepPromise = null;

      sceneRT.dispose();
      taaHistoryA.dispose();
      taaHistoryB.dispose();
      godRayRT.dispose();
      shaftRT.dispose();
      shaftBlurRT.dispose();
      gtaoRT.dispose();
      gtaoBlurRT.dispose();
      ssrRT.dispose();
      ssrBlurRT.dispose();
      for (const rt of bloomRTs) rt.dispose();

      rayMat.dispose();
      shaftMat.dispose();
      shaftBlurMat.dispose();
      gtaoMat.dispose();
      gtaoBlurMat.dispose();
      taaMat.dispose();
      ssrMat.dispose();
      ssrBlurMat.dispose();
      prefilterMat.dispose();
      downMat.dispose();
      upMat.dispose();
      finalMat.dispose();
      fsQuad.dispose();
    },
  };
}
