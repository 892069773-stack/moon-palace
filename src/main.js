// ============================================================================
//  main.js — engine shell, loading screen, quality presets & module registry
//  Owner: coordinator ONLY. Workers never edit this file.
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { WORLD, VIEWS, MOON_DIR } from './config/world.js';

const params = new URLSearchParams(location.search);
const ONLY = params.get('only') ? params.get('only').split(',') : null; // ?only=palace,plaza,sky
const SHOT = params.has('shot');                                         // ?shot  → hide UI for screenshots
if (SHOT) document.body.classList.add('shot');

// ---------------------------------------------------------------- loading UI
const loaderEl = document.getElementById('gh-loader');
const progFillEl = document.getElementById('gh-prog-fill');
const progLabelEl = document.getElementById('gh-prog-label');
const progPctEl = document.getElementById('gh-prog-pct');
let displayedPct = 4;

const MODULE_LABELS = {
  sky: '绘苍穹月海与星轨…',
  terrain: '塑群峰玄武岩与云海…',
  stairs: '筑登月四百级石阶…',
  petrified: '刻石阶石化朝圣者…',
  plaza: '铺月台镜池与桂影…',
  palace: '立广寒重檐琉璃宫…',
  city: '点亮晦城千盏夜灯…',
  bearers: '唤幽城提灯夜行客…',
  deities: '迎月神与广寒仙子…',
  gameplay: '启寒月石化契约…',
  audio: '调宫商月夜风声…',
};

function setLoaderProgress(pct, label) {
  if (SHOT || !loaderEl) return;
  const clamped = Math.max(displayedPct, Math.min(100, Math.round(pct)));
  displayedPct = clamped;
  if (progFillEl) progFillEl.style.width = `${clamped}%`;
  if (progPctEl) progPctEl.textContent = `${clamped}%`;
  if (label && progLabelEl) progLabelEl.textContent = label;
}

function dismissLoader() {
  if (!loaderEl) return;
  setLoaderProgress(100, '踏入广寒…');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      loaderEl.classList.add('done');
      setTimeout(() => loaderEl.remove(), 950);
    });
  });
}

// ---------------------------------------------------------------- quality presets
// /00-sandwich Retina Sharpness Lock: prioritize razor-crisp Retina clarity
// (NEVER drop effective DPR below 1.25 on Retina displays) and disable blurry
// half-res SSR ground ghosts while keeping smooth M4 frame rates.
const MIN_EFFECTIVE_DPR = 1.25;
const MAX_EFFECTIVE_DPR = 2.0;

const QUALITY_PRESETS = {
  smooth: {
    id: 'smooth',
    label: '流畅',
    maxPixels: 2.20e6,
    dprCap: 1.5,
    minDpr: 1.25,
    minResScale: 1.0,
    targetFpsLow: 46,
    targetFpsHigh: 56,
    enableSsr: false,
    enableGtao: false,
    enableShafts: false,
    enableTraa: false,
    reflectorInterval: 4,
  },
  balanced: {
    id: 'balanced',
    label: '均衡',
    maxPixels: 3.80e6,
    dprCap: 1.75,
    minDpr: 1.25,
    minResScale: 1.0,
    targetFpsLow: 36,
    targetFpsHigh: 52,
    enableSsr: false,
    enableGtao: true,
    enableShafts: true,
    enableTraa: true,
    reflectorInterval: 2,
  },
  ultra: {
    id: 'ultra',
    label: '极致',
    maxPixels: 6.20e6,
    dprCap: 2.0,
    minDpr: 1.5,
    minResScale: 1.0,
    targetFpsLow: 30,
    targetFpsHigh: 50,
    enableSsr: false,
    enableGtao: true,
    enableShafts: true,
    enableTraa: true,
    reflectorInterval: 1,
  },
};

function resolveInitialQuality() {
  const qParam = (params.get('quality') || '').toLowerCase();
  if (QUALITY_PRESETS[qParam]) return qParam;
  if (SHOT || params.has('dpr')) return 'ultra';
  try {
    const saved = localStorage.getItem('moon_palace_quality');
    if (saved && QUALITY_PRESETS[saved]) return saved;
  } catch {}
  return 'balanced';
}

let currentQualityId = resolveInitialQuality();
let qualityConfig = QUALITY_PRESETS[currentQualityId];

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: true,
});
const DPR_FORCED = params.has('dpr');
const EXPLICIT_MAX_PIXELS = parseFloat(params.get('maxpix')) || 0;
let resScale = 1;

function targetPixelRatio() {
  const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
  if (DPR_FORCED) {
    return Math.min(MAX_EFFECTIVE_DPR, Math.max(0.5, parseFloat(params.get('dpr')) || 1));
  }
  const maxPix = EXPLICIT_MAX_PIXELS || qualityConfig.maxPixels;
  const cap = Math.sqrt(maxPix / Math.max(1, innerWidth * innerHeight));
  const requested = Math.min(nativeDpr, qualityConfig.dprCap, cap) * resScale;
  // Never drop below 1.25 DPR on Retina displays (prioritize crispness over pixel budget)
  const floorDpr = Math.min(nativeDpr, qualityConfig.minDpr || MIN_EFFECTIVE_DPR);
  return Math.min(MAX_EFFECTIVE_DPR, Math.max(floorDpr, requested));
}
renderer.setPixelRatio(targetPixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The moon never moves → shadow maps are STATIC.
renderer.shadowMap.autoUpdate = false;
let shadowFramesLeft = 0;
renderer.info.autoReset = false;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(WORLD.palette.sky);
scene.fog = new THREE.FogExp2(WORLD.palette.fog, 0.00035);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 20000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxDistance = 6000;

function setView(name) {
  const v = VIEWS[name]; if (!v) return console.warn('unknown view', name, Object.keys(VIEWS));
  camera.position.set(...v.pos);
  controls.target.set(...v.target);
  camera.fov = v.fov ?? 55; camera.updateProjectionMatrix();
  controls.update();
  ctx.events.dispatchEvent(new CustomEvent('view', { detail: name }));
}

function setQuality(id) {
  const preset = QUALITY_PRESETS[id];
  if (!preset) return;
  currentQualityId = id;
  qualityConfig = preset;
  resScale = 1;
  ctx.quality = id;
  ctx.qualityConfig = preset;
  try { localStorage.setItem('moon_palace_quality', id); } catch {}
  ctx.post?.setQuality?.(preset);
  applyResolution();
  ctx.events.dispatchEvent(new CustomEvent('quality', { detail: preset }));
}

// ---------------------------------------------------------------- shared ctx
const ctx = {
  THREE, scene, camera, renderer, controls,
  world: WORLD, views: VIEWS, moonDir: MOON_DIR, params,
  registry: {},              // name -> module.api   e.g. ctx.registry.stairs.heightAt(x,z)
  events: new EventTarget(), // 'ready', 'view', 'petrify', 'quality', 'assetProgress', ...
  ui: document.getElementById('ui'),
  quality: currentQualityId,
  qualityConfig,
  qualityPresets: QUALITY_PRESETS,
  setQuality,
  setView,
  cameraDriver: null,
  requestShadowUpdate(frames = 2) { shadowFramesLeft = Math.max(shadowFramesLeft, frames); },
};

// ---------------------------------------------------------------- modules
const MODULES = [
  ['sky',       () => import('./zones/sky.js')],          // @env
  ['terrain',   () => import('./zones/terrain.js')],      // @env
  ['stairs',    () => import('./zones/stairs.js')],       // @stairs
  ['petrified', () => import('./characters/petrified.js')], // @stairs
  ['plaza',     () => import('./zones/plaza.js')],        // @plaza
  ['palace',    () => import('./zones/palace.js')],       // @palace
  ['city',      () => import('./zones/city.js')],         // @city
  ['bearers',   () => import('./characters/bearers.js')], // @city
  ['deities',   () => import('./characters/deities.js')], // @story
  ['gameplay',  () => import('./systems/gameplay.js')],   // @story
  ['audio',     () => import('./audio/soundscape.js')],   // @city
];

const updaters = [];
const bootEl = document.getElementById('boot');
const bootLog = [];
function log(s) { bootLog.push(s); bootEl.textContent = bootLog.slice(-14).join('\n'); console.log('[boot]', s); }

// Live asset download sub-progress hook (dispatched by src/assets/loader.js)
ctx.events.addEventListener('assetProgress', (ev) => {
  const d = ev?.detail;
  if (!d || displayedPct >= 88) return;
  const frac = d.total > 0 ? Math.min(1, d.loaded / Math.max(d.total, 72)) : 0;
  setLoaderProgress(12 + frac * 70, `载入月宫典藏模型 (${d.loaded}/${Math.max(d.total, d.loaded)})…`);
});

async function boot() {
  setView(params.get('view') || 'hero');
  setLoaderProgress(6, '开启月宫资源库…');

  // Asset library (owner: @blender)
  try {
    const m = await import('./assets/loader.js');
    if (typeof m.createAssetLibrary === 'function') ctx.assets = await m.createAssetLibrary(ctx);
  } catch (e) { console.warn('[assets] loader unavailable', e); }
  ctx.assets ||= { async load() { return null; }, instanced() { return null; } };

  const activeModules = MODULES.filter(([name]) => !ONLY || ONLY.includes(name));
  const totalMods = Math.max(1, activeModules.length);

  for (let i = 0; i < activeModules.length; i++) {
    const [name, load] = activeModules[i];
    const basePct = 10 + (i / totalMods) * 72;
    setLoaderProgress(basePct, MODULE_LABELS[name] || `构建 ${name}…`);
    const t0 = performance.now();
    try {
      const mod = await load();
      if (typeof mod.build !== 'function') { log(`· ${name}: (stub)`); continue; }
      const inst = (await mod.build(ctx)) || {};
      if (inst.group) { inst.group.name ||= name; scene.add(inst.group); }
      if (inst.update) updaters.push([name, inst.update]);
      ctx.registry[name] = inst.api || {};
      log(`✓ ${name}  ${(performance.now() - t0).toFixed(0)}ms`);
    } catch (e) {
      console.error(`[module ${name}] failed`, e);
      log(`✗ ${name}: ${e.message}`);
    }
  }

  // V3 World-Space Patina, Hoarfrost, Poly Haven Detail & Dual-Zone Indirect Bounce GI (owned by @plaza)
  setLoaderProgress(85, '烘焙三维月光场与风化材质…');
  try {
    const pm = await import('./fx/patina.js');
    if (typeof pm.applyPatinaToScene === 'function') {
      await pm.applyPatinaToScene(scene, ctx);
      log('✓ patina (V3 world-space weathering + dual-zone GI)');
    }
    ctx.patina = pm;
  } catch (e) {
    if (!String(e?.message || '').includes('Failed to fetch dynamically imported module')) {
      console.warn('[patina] skipped', e);
    }
  }

  // Post-processing (owned by @plaza). Falls back to plain render.
  setLoaderProgress(91, '配置后处理光影管线…');
  let post = null;
  try {
    const m = await import('./fx/post.js');
    if (typeof m.createPost === 'function') post = await m.createPost(ctx);
  } catch (e) { console.error('[post] failed', e); log(`✗ post: ${e.message}`); }
  ctx.post = post;
  ctx.post?.setQuality?.(qualityConfig);

  // Pre-warm WebGL shaders BEFORE dismissing the loading screen (kills first-orbit stutter!)
  if (!SHOT) {
    setLoaderProgress(96, '预热实时着色器…');
    try {
      if (typeof renderer.compileAsync === 'function') {
        await renderer.compileAsync(scene, camera);
      } else {
        renderer.compile(scene, camera);
      }
    } catch (e) { console.warn('[compileAsync] fallback', e); }
  }

  ctx.events.dispatchEvent(new Event('ready'));
  ctx.requestShadowUpdate(3);
  setTimeout(() => ctx.requestShadowUpdate(2), 1500);
  log('ready');
  if (!params.has('debug')) bootEl.style.display = 'none';

  const clock = new THREE.Clock();
  const stats = { fps: 0, calls: 0, triangles: 0, frames: 0, acc: 0, quality: currentQualityId };
  window.__stats = stats;
  let bootedFrames = 0;
  let slowTicks = 0;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    renderer.info.reset();
    if (ctx.cameraDriver) ctx.cameraDriver.update(dt, t); else controls.update();
    for (const [name, fn] of updaters) {
      try { fn(dt, t); } catch (e) { console.error(`[update ${name}]`, e); }
    }
    if (shadowFramesLeft > 0) { renderer.shadowMap.needsUpdate = true; shadowFramesLeft--; }
    if (post) post.render(dt, t); else renderer.render(scene, camera);

    if (bootedFrames === 1) dismissLoader();
    bootedFrames++;

    stats.frames++; stats.acc += dt;
    if (stats.acc >= 0.75) {
      stats.fps = Math.round(stats.frames / stats.acc); stats.frames = 0; stats.acc = 0;
      stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
      stats.pixelRatio = +renderer.getPixelRatio().toFixed(3);
      stats.resScale = +resScale.toFixed(2);
      stats.quality = currentQualityId;
      // Dynamic scaling must NEVER drop below the Retina crispness floor (minResScale = 1.0)
      if (!DPR_FORCED && !SHOT && t > 6.0) {
        if (stats.fps < qualityConfig.targetFpsLow && resScale > qualityConfig.minResScale) {
          slowTicks++;
          if (slowTicks >= 3) {
            slowTicks = 0;
            resScale = Math.max(qualityConfig.minResScale, +(resScale - 0.04).toFixed(3));
            applyResolution();
          }
        } else {
          slowTicks = 0;
          if (stats.fps > qualityConfig.targetFpsHigh && resScale < 1) {
            resScale = Math.min(1, +(resScale + 0.04).toFixed(3));
            applyResolution();
          }
        }
      }
    }
  });
}

function applyResolution() {
  const pr = targetPixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  ctx.post?.setPixelRatio?.(pr);
  ctx.post?.setSize?.(innerWidth, innerHeight);
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  applyResolution();
});

// Debug handles for verifiers / devtools
window.__ctx = ctx; window.__scene = scene; window.__setView = setView; window.__setQuality = setQuality; window.THREE = THREE;
boot();
