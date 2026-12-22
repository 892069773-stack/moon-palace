// ============================================================================
//  src/systems/pilgrim.js — V2 First-Person Immersive Pilgrim Controller
//  Owner: @story
//
//  Upgrades:
//    - Seamless Act I spawn inside 晦城 lantern-lit Main Avenue (or gate shadow
//      on quick restart / test), full walkable continuity across:
//        晦城 arched bridges (city.groundYAt) → 牌坊 → 400 steps (stairs.heightAt)
//        → Moon Plaza (pool & prop colliders) → Triple Podium stairs →
//        Grand Open Main Hall Portal (z=-672) → Moon God Sanctum (z=-693.5)!
//    - Sub-stepped collision push-out using real zone-registered walkColliders
//    - Tactile First-Person Actions:
//        * Raise Lantern (Hold Right-Click / V): lifts pole-lantern, widens
//          warm aura & lunar resonance range (0 extra PointLights!)
//        * Gather Cloak / Shelter (Hold C / Ctrl): lowers stance, draws cloak
//          hood/hem shadow to slow moonlight petrification by 35%
//        * Kindle Landing Shadow Sanctuaries (at 3 Great Stair landings)
//    - Surface-aware procedural footsteps + frost cracks + heartbeat audio
//    - Persistent stone-self statues across pilgrimages
//    - Single-slot camera arbitration (driven by gameplay.js, never fighting cinematics)
// ============================================================================
import * as THREE from 'three';
import { loadZoneAsset } from './models.js';

const PETRIFY_SECONDS = 60.0;
const EYE_HEIGHT_STAND = 1.72;
const EYE_HEIGHT_CROUCH = 1.24;
const WALK_SPEED = 4.6;
const HURRY_SPEED = 7.2;
const CROUCH_SPEED_MUL = 0.62;
const CROUCH_PETRIFY_RATE = 0.65; // -35% petrification rate when hunkered beneath cloak
const PLAYER_RADIUS = 0.42;

// ----------------------------------------------------------------------------
// Subtle procedural heartbeat synthesizer (unlocked only on user gesture)
// ----------------------------------------------------------------------------
function createHeartbeatAudio() {
  let audioCtx = null;
  let lastBeatTime = 0;

  function ensureContext() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch {
      return null;
    }
    return audioCtx;
  }

  function thump(ctx, time, freq, gainPeak, dur) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(24, time + dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  return {
    unlock() {
      ensureContext();
    },
    tick(nowSec, ratio) {
      if (!audioCtx || audioCtx.state !== 'running') return 0;
      if (ratio < 0.20) return 0;
      const interval = THREE.MathUtils.lerp(1.04, 0.58, ratio);
      const elapsed = nowSec - lastBeatTime;
      if (elapsed >= interval) {
        lastBeatTime = nowSec;
        const vol = THREE.MathUtils.clamp((ratio - 0.18) * 0.25, 0.02, 0.22);
        const t = audioCtx.currentTime;
        thump(audioCtx, t, 56, vol, 0.16);
        thump(audioCtx, t + 0.17, 46, vol * 0.72, 0.14);
      }
      const phase = (nowSec - lastBeatTime) / interval;
      const lub = Math.exp(-Math.pow((phase - 0.04) * 14, 2));
      const dub = Math.exp(-Math.pow((phase - 0.20) * 16, 2)) * 0.65;
      return Math.min(1, lub + dub);
    },
  };
}

// ----------------------------------------------------------------------------
// First-person handheld pole-lantern & cloaked sleeve / cloak-shelter rig
// ----------------------------------------------------------------------------
function buildHandheldLanternRig() {
  const rig = new THREE.Group();
  rig.name = 'pilgrim_lantern_rig';
  rig.visible = false;

  const armPivot = new THREE.Group();
  armPivot.position.set(0.42, -0.44, -0.58);
  armPivot.scale.setScalar(0.80);
  rig.add(armPivot);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x221812, roughness: 0.88, metalness: 0.04 });
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0x10141e, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide });
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xffa048,
    emissive: new THREE.Color(0xff7e24),
    emissiveIntensity: 0.85,
    roughness: 0.72,
    transparent: true,
    opacity: 0.94,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x1e1814, roughness: 0.62, metalness: 0.55 });

  // Cloaked cowl hood rim placed safely BEYOND camera near plane (z = -0.68 > near 0.5!)
  const cloakRimGeo = new THREE.PlaneGeometry(1.55, 0.44, 8, 2);
  const posAttr = cloakRimGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    // Gentle hood arch curving down slightly at left & right temples
    posAttr.setY(i, posAttr.getY(i) - px * px * 0.14);
    posAttr.setZ(i, -px * px * 0.10);
  }
  cloakRimGeo.computeVertexNormals();
  const cloakRim = new THREE.Mesh(cloakRimGeo, cloakMat);
  cloakRim.position.set(0.0, 0.52, -0.68);
  cloakRim.rotation.x = 0.28;
  cloakRim.visible = false;
  rig.add(cloakRim);

  // Dark cloaked forearm & sleeve cuff entering from lower-right
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.125, 0.52, 10), cloakMat);
  sleeve.rotation.x = Math.PI * 0.42;
  sleeve.rotation.z = -0.32;
  sleeve.position.set(0.14, -0.18, 0.22);
  armPivot.add(sleeve);

  const procPoleGroup = new THREE.Group();
  const poleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.08, -0.26, 0.20),
    new THREE.Vector3(0.02, 0.02, -0.05),
    new THREE.Vector3(-0.02, 0.24, -0.34),
    new THREE.Vector3(-0.02, 0.29, -0.52),
  ]);
  const pole = new THREE.Mesh(new THREE.TubeGeometry(poleCurve, 14, 0.014, 7, false), woodMat);
  procPoleGroup.add(pole);
  armPivot.add(procPoleGroup);

  const lanternPendulum = new THREE.Group();
  lanternPendulum.position.set(-0.02, 0.29, -0.52);
  armPivot.add(lanternPendulum);

  const procLanternGroup = new THREE.Group();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5), woodMat);
  cord.position.y = -0.055;
  procLanternGroup.add(cord);

  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, 0.035, 8), bronzeMat);
  capTop.position.y = -0.12;
  procLanternGroup.add(capTop);

  const bodyGeo = new THREE.SphereGeometry(0.095, 12, 10);
  bodyGeo.scale(0.85, 1.25, 0.85);
  const lanternBody = new THREE.Mesh(bodyGeo, paperMat);
  lanternBody.position.y = -0.24;
  procLanternGroup.add(lanternBody);

  for (const ry of [-0.17, -0.215, -0.265, -0.31]) {
    const r = (ry === -0.215 || ry === -0.265) ? 0.083 : 0.072;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0055, 6, 18), bronzeMat);
    rib.rotation.x = Math.PI * 0.5;
    rib.position.y = ry;
    procLanternGroup.add(rib);
  }

  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.032, 0.03, 8), bronzeMat);
  capBot.position.y = -0.36;
  procLanternGroup.add(capBot);

  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.11, 6), cloakMat);
  tassel.rotation.x = Math.PI;
  tassel.position.y = -0.43;
  procLanternGroup.add(tassel);

  lanternPendulum.add(procLanternGroup);

  // Real PointLight #2 (of 2 story budget): warm handheld lantern (intensity 0 outside pilgrim mode)
  // Offset slightly forward (-0.22) so nearby granite steps catch rich amber while bamboo pole never clips hot!
  const lanternLight = new THREE.PointLight(0xff9038, 0, 26, 1.42);
  lanternLight.position.set(0, -0.24, -0.22);
  lanternPendulum.add(lanternLight);

  rig.traverse((o) => { o.userData.ignoreOccluder = true; });
  const emissiveTargets = [paperMat];

  return {
    rig,
    armPivot,
    lanternPendulum,
    lanternLight,
    cloakRim,
    emissiveTargets,
    swapPoleAsset(poleAsset) {
      if (!poleAsset) return;
      poleAsset.traverse((o) => {
        o.userData.ignoreOccluder = true;
        if (o.isMesh) o.castShadow = false;
      });
      armPivot.remove(procPoleGroup);
      armPivot.add(poleAsset);
    },
    swapLanternAsset(lanternAsset) {
      if (!lanternAsset) return;
      lanternAsset.traverse((o) => {
        o.userData.ignoreOccluder = true;
        if (o.isMesh) {
          o.castShadow = false;
          if (o.material) emissiveTargets.push(o.material);
        }
      });
      lanternPendulum.remove(procLanternGroup);
      lanternPendulum.add(lanternAsset);
    },
  };
}

function buildFallbackPetrifiedPilgrim() {
  const g = new THREE.Group();
  g.name = 'player_petrified_statue';
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d929c, roughness: 0.92, metalness: 0.04 });

  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.38, 12), stoneMat);
  cloak.scale.set(0.95, 1.0, 1.15);
  cloak.rotation.x = -0.24;
  cloak.position.set(0, 0.68, 0.06);
  cloak.castShadow = cloak.receiveShadow = true;
  g.add(cloak);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), stoneMat);
  hood.scale.set(0.9, 1.15, 1.05);
  hood.position.set(0, 1.44, -0.14);
  hood.castShadow = true;
  g.add(hood);

  const armUp = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.56, 6, 8), stoneMat);
  armUp.rotation.x = 0.68;
  armUp.rotation.z = -0.22;
  armUp.position.set(0.22, 1.56, -0.44);
  armUp.castShadow = true;
  g.add(armUp);

  const armDown = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.48, 6, 8), stoneMat);
  armDown.rotation.x = -0.45;
  armDown.rotation.z = 0.35;
  armDown.position.set(-0.28, 0.88, -0.34);
  armDown.castShadow = true;
  g.add(armDown);

  return g;
}

// Shared geometries/materials for dropped extinguished lanterns (zero per-death leaks!)
const sharedDroppedDarkMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.9 });
const sharedDroppedAshMat = new THREE.MeshStandardMaterial({ color: 0x5c626e, roughness: 0.88 });
const sharedDroppedPoleGeo = new THREE.CylinderGeometry(0.012, 0.015, 1.05, 6);
const sharedDroppedBodyGeo = new THREE.SphereGeometry(0.095, 10, 8);
sharedDroppedBodyGeo.scale(0.85, 1.2, 0.85);
const MAX_DROPPED_LANTERNS = 8;

function buildDroppedLantern() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(sharedDroppedPoleGeo, sharedDroppedDarkMat);
  pole.rotation.z = Math.PI * 0.5;
  pole.rotation.y = 0.42;
  pole.position.set(0.55, 0.04, -0.18);
  g.add(pole);

  const lantern = new THREE.Mesh(sharedDroppedBodyGeo, sharedDroppedAshMat);
  lantern.rotation.z = Math.PI * 0.42;
  lantern.position.set(1.06, 0.09, -0.38);
  g.add(lantern);

  g.traverse((o) => { o.userData.ignoreOccluder = true; });
  return g;
}

function pushOutOfRect(p, r) {
  const minX = r.minX - PLAYER_RADIUS;
  const maxX = r.maxX + PLAYER_RADIUS;
  const minZ = r.minZ - PLAYER_RADIUS;
  const maxZ = r.maxZ + PLAYER_RADIUS;
  if (p.x <= minX || p.x >= maxX || p.z <= minZ || p.z >= maxZ) return;

  const dl = p.x - minX;
  const dr = maxX - p.x;
  const dn = p.z - minZ;
  const ds = maxZ - p.z;
  const m = Math.min(dl, dr, dn, ds);
  if (m === dl) p.x = minX;
  else if (m === dr) p.x = maxX;
  else if (m === dn) p.z = minZ;
  else p.z = maxZ;
}

function pushOutOfCircle(p, c) {
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const minR = c.r + PLAYER_RADIUS;
  const d2 = dx * dx + dz * dz;
  if (d2 >= minR * minR) return;
  const invD = d2 > 1e-8 ? 1 / Math.sqrt(d2) : 0;
  const nx = invD ? dx * invD : -1;
  const nz = invD ? dz * invD : 0;
  p.x = c.x + nx * minR;
  p.z = c.z + nz * minR;
}

// ----------------------------------------------------------------------------
// Main V2 Pilgrim Mode Controller
// ----------------------------------------------------------------------------
export function createPilgrimController(ctx, exposureSys, hud, callbacks = {}) {
  const { camera, controls, world, renderer } = ctx;

  const group = new THREE.Group();
  group.name = 'pilgrim_system';

  const lanternRig = buildHandheldLanternRig();
  group.add(lanternRig.rig);

  function applyPilgrimPoleV2Shader(mat) {
    mat.map = mat.normalMap = mat.aoMap = mat.roughnessMap = mat.metalnessMap = mat.emissiveMap = null;
    mat.color.setHex(0xffffff);
    mat.roughness = 0.58;
    mat.metalness = 0.04;
    mat.customProgramCacheKey = () => 'story_v2_pilgrim_pole_pbr_v1';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec3 vObjPos;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vObjPos = position;\n`);
      shader.fragmentShader = `varying vec3 vObjPos;\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float _bGrain = sin(vObjPos.z * 90.0 + vObjPos.y * 55.0) * 0.024;
         vec3 _pCol = vec3(0.16, 0.10, 0.065) + _bGrain;
         float _pRgh = 0.72;
         float _pMet = 0.03;
         if (vObjPos.z > -0.10 && vObjPos.z < 0.16) {
           _pCol = vec3(0.24, 0.18, 0.12) + sin(vObjPos.z * 260.0) * 0.02;
           _pRgh = 0.92; _pMet = 0.0;
         }
         if (vObjPos.z < -0.44) {
           _pCol = vec3(0.16, 0.12, 0.09);
           _pRgh = 0.44; _pMet = 0.68;
         }
         diffuseColor.rgb = _pCol;
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = _pRgh;\n`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = _pMet;\n`);
    };
    mat.needsUpdate = true;
  }

  function applyPilgrimLanternV2Shader(mat) {
    mat.map = mat.normalMap = mat.aoMap = mat.roughnessMap = mat.metalnessMap = mat.emissiveMap = null;
    mat.color.setHex(0xffffff);
    mat.roughness = 0.62;
    mat.metalness = 0.04;
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 1.25;
    mat.customProgramCacheKey = () => 'story_v2_pilgrim_lantern_pbr_v1';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec3 vObjPos;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vObjPos = position;\n`);
      shader.fragmentShader = `varying vec3 vObjPos;\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float _lR = length(vObjPos.xz);
         float _fib = sin(vObjPos.y * 240.0 + vObjPos.x * 180.0) * 0.04;
         vec3 _lCol = vec3(0.22, 0.18, 0.14);
         float _lRgh = 0.40;
         float _lMet = 0.72;
         vec3 _lEmiMask = vec3(0.0);
         float _bellyR = 0.082 + 0.008 * sin(clamp((vObjPos.y + 0.35) / 0.21, 0.0, 1.0) * 3.14159);
         if (vObjPos.y < -0.144 && vObjPos.y > -0.348 && _lR < _bellyR) {
           float _core = 1.0 - clamp(abs(vObjPos.y + 0.245) / 0.115, 0.0, 1.0);
           vec3 _paper = mix(vec3(0.62, 0.30, 0.09), vec3(1.00, 0.66, 0.26), _core) + _fib;
           _lCol = _paper; _lRgh = 0.76; _lMet = 0.0;
           _lEmiMask = _paper * (0.45 + 0.75 * _core);
         } else if (vObjPos.y < -0.394) {
           _lCol = vec3(0.28, 0.09, 0.08); _lRgh = 0.86; _lMet = 0.0;
         }
         diffuseColor.rgb = _lCol;
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = _lRgh;\n`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = _lMet;\n`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance *= _lEmiMask;\n`);
    };
    mat.needsUpdate = true;
  }

  let v2LanternTemplate = null;
  Promise.all([
    loadZoneAsset(ctx, 'story/pilgrim_pole', { castShadow: false, receiveShadow: true, onMaterial: applyPilgrimPoleV2Shader }),
    loadZoneAsset(ctx, 'story/pilgrim_lantern', { castShadow: false, receiveShadow: true, onMaterial: applyPilgrimLanternV2Shader }),
  ]).then(([poleAsset, lanternAsset]) => {
    if (poleAsset) lanternRig.swapPoleAsset(poleAsset);
    if (lanternAsset) {
      v2LanternTemplate = lanternAsset.clone(true);
      lanternRig.swapLanternAsset(lanternAsset);
    }
  }).catch(() => {});

  const statuesGroup = new THREE.Group();
  statuesGroup.name = 'pilgrim_petrified_statues';
  group.add(statuesGroup);

  const heartbeatAudio = createHeartbeatAudio();

  // State
  let active = false;
  let petrified = false;
  let inputSuppressed = false;
  let exposure = 0;
  let moonlit = false;
  let petrifyElapsed = 0;
  let petrifyCount = 0;
  let petrifyBars = 0;
  let lastAudioDuck = 0;
  let lastCrackRatio = 0;
  const droppedLanternList = [];

  // Tactile first-person actions
  let lanternRaised = false;
  let lanternBlend = 0;
  let crouching = false;
  let crouchBlend = 0;
  let currentEyeH = EYE_HEIGHT_STAND;
  let footstepAcc = 0;
  let lastZoneTag = 'city';
  let elapsedClock = 0;

  const pos = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0.08;
  let walkPhase = 0;
  let smoothSpeed = 0;
  let swayX = 0, swayZ = 0;

  const savedCamPos = new THREE.Vector3();
  const savedTarget = new THREE.Vector3();
  let savedFov = 55;

  const frozenPos = new THREE.Vector3();
  let frozenYaw = 0;
  const pullStartPos = new THREE.Vector3();
  const pullLookAt = new THREE.Vector3();

  const keys = new Set();
  let pointerLocked = false;
  let dragging = false;
  let lastMouseX = 0, lastMouseY = 0;

  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpMove = new THREE.Vector3();
  const tmpDelta = new THREE.Vector3();
  const tmpStep = new THREE.Vector3();
  const tmpCheckPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // --------------------------------------------------------------------------
  // Walkable surface height (city bridges -> stairs -> plaza -> podium -> hall)
  // --------------------------------------------------------------------------
  function groundHeightAt(x, z) {
    const S = world.stairs;
    const P = world.plaza;
    const H = world.palace;

    if (z > S.baseZ) {
      const cityY = ctx.registry.city?.groundYAt?.(x, z);
      return Number.isFinite(cityY) ? cityY : world.city.groundY;
    }
    if (z >= S.topZ) {
      const h = ctx.registry.stairs?.heightAt?.(x, z);
      if (Number.isFinite(h)) return h;
      const run = S.baseZ - S.topZ;
      const t = THREE.MathUtils.clamp((S.baseZ - z) / run, 0, 1);
      return S.baseY + t * (S.topY - S.baseY);
    }
    // Moon Plaza flat surface
    if (z >= H.podiumFrontZ + 10) {
      return P.y;
    }
    // Triple marble podium front staircases ONLY within real stair X footprints!
    // Central grand staircase: |x| <= 15.6; flanking east/west stairs: |x| in [33.9, 44.1]
    if (z >= H.podiumFrontZ - 6) {
      const onPodiumStair = Math.abs(x) <= 15.8 || (Math.abs(x) >= 33.8 && Math.abs(x) <= 44.2);
      if (onPodiumStair) {
        const t = THREE.MathUtils.clamp((H.podiumFrontZ + 10 - z) / 16, 0, 1);
        return THREE.MathUtils.lerp(P.y, H.podiumTopY, t);
      }
      // Outside the 3 stairs, south of the podium retaining wall stays at plaza level (colliders block wall entry!)
      return P.y;
    }
    // Top of marble podium & interior of Main Hall (raised dais lip near throne)
    if (z < -694) return H.podiumTopY + 0.25;
    return H.podiumTopY;
  }

  function surfaceKindAt(x, z) {
    const S = world.stairs;
    const H = world.palace;
    if (z > S.baseZ) {
      const cy = ctx.registry.city?.groundYAt?.(x, z);
      if (Number.isFinite(cy) && cy > 0.35) return 'bridge';
      return 'cobble';
    }
    if (z >= S.topZ) return 'granite';
    if (z <= -672) return 'sanctum';
    if (z <= H.podiumFrontZ + 10) return 'marble';
    return 'marble';
  }

  function zoneTagAt(x, z) {
    if (z > 152) return 'city';
    if (z > 118) return 'gate';
    if (z >= -300) return 'stairs';
    if (z >= -618) return 'plaza';
    if (z >= -671) return 'terrace';
    return 'sanctum';
  }

  function resolveZoneColliders(p) {
    const stairsCol = ctx.registry.stairs?.walkColliders;
    const plazaCol = ctx.registry.plaza?.walkColliders;
    const palaceCol = ctx.registry.palace?.walkColliders;

    if (p.z > 118 && p.z < 145 && stairsCol?.circles) {
      for (const c of stairsCol.circles) pushOutOfCircle(p, c);
    } else if (p.z <= 120 && p.z >= -300 && stairsCol?.circles) {
      for (const c of stairsCol.circles) pushOutOfCircle(p, c);
    }

    if (p.z < -298 && p.z > -625 && plazaCol) {
      if (plazaCol.rects) for (const r of plazaCol.rects) pushOutOfRect(p, r);
      if (plazaCol.circles) for (const c of plazaCol.circles) pushOutOfCircle(p, c);
    }

    if (p.z <= -622 && palaceCol) {
      if (palaceCol.rects) for (const r of palaceCol.rects) pushOutOfRect(p, r);
      if (palaceCol.circles) for (const c of palaceCol.circles) pushOutOfCircle(p, c);
    }

    // Prevent climbing up sheer podium retaining wall outside the 3 real marble staircases!
    if (p.z < -620 && p.z > -636.4 && p.y < world.palace.podiumTopY - 1.2) {
      const inCentralStair = Math.abs(p.x) <= 15.6;
      const inFlankStair = Math.abs(p.x) >= 34.0 && Math.abs(p.x) <= 44.0;
      if (!inCentralStair && !inFlankStair) {
        p.z = -620.0;
      }
    }
  }

  function clampWalkBounds(p) {
    const S = world.stairs;
    const P = world.plaza;
    const C = world.city;
    const walkNorthZ = ctx.registry.palace?.walkNorthZ ?? -693.5;

    p.z = THREE.MathUtils.clamp(p.z, walkNorthZ, C.maxZ - 24);

    if (p.z <= S.baseZ + 1 && p.z >= S.topZ - 1) {
      const halfW = S.width * 0.5 - 1.7;
      p.x = THREE.MathUtils.clamp(p.x, -halfW, halfW);
    } else if (p.z < -671.5) {
      // Inside Main Hall Sanctum
      p.x = THREE.MathUtils.clamp(p.x, -48.0, 48.0);
    } else if (p.z < -634) {
      // On upper marble fore-terrace & verandah
      p.x = THREE.MathUtils.clamp(p.x, -44.0, 44.0);
    } else if (p.z < S.topZ - 1) {
      p.x = THREE.MathUtils.clamp(p.x, P.minX + 5, P.maxX - 5);
    } else {
      // Continuous city bounds (no discontinuous mid-street X-snap!)
      p.x = THREE.MathUtils.clamp(p.x, C.minX + 12, C.maxX - 12);
    }

    resolveZoneColliders(p);
  }

  function moveWithCollision(deltaVec) {
    const dist = deltaVec.length();
    if (dist < 1e-6) return;
    const steps = Math.max(1, Math.ceil(dist / 0.25));
    tmpStep.copy(deltaVec).multiplyScalar(1 / steps);
    for (let i = 0; i < steps; i++) {
      pos.add(tmpStep);
      clampWalkBounds(pos);
    }
  }

  function clearCanvasFilter() {
    if (renderer.domElement.style.filter) renderer.domElement.style.filter = '';
  }

  function spawnPlayerStatue(worldPos, facingYaw) {
    const groundY = groundHeightAt(worldPos.x, worldPos.z);
    const statuePos = new THREE.Vector3(worldPos.x, groundY, worldPos.z);

    // Cap dropped extinguished lanterns cleanly to MAX_DROPPED_LANTERNS (zero unbounded growth!)
    if (droppedLanternList.length >= MAX_DROPPED_LANTERNS) {
      const oldest = droppedLanternList.shift();
      if (oldest) statuesGroup.remove(oldest);
    }
    const dropped = buildDroppedLantern();
    dropped.position.copy(statuePos);
    dropped.rotation.y = facingYaw;
    statuesGroup.add(dropped);
    droppedLanternList.push(dropped);

    let usedRegistry = false;
    if (typeof ctx.registry.petrified?.addStatue === 'function') {
      try {
        const poseCount = ctx.registry.petrified.poseCount || 14;
        const poseIndex = Math.min(1, poseCount - 1);
        const res = ctx.registry.petrified.addStatue(statuePos.clone(), facingYaw, poseIndex);
        usedRegistry = res !== false;
      } catch (e) {
        console.warn('[pilgrim] petrified.addStatue threw, using fallback statue:', e);
        usedRegistry = false;
      }
    }

    if (!usedRegistry) {
      const statue = buildFallbackPetrifiedPilgrim();
      statue.position.copy(statuePos);
      statue.rotation.y = facingYaw;
      statuesGroup.add(statue);
      ctx.requestShadowUpdate?.();
    }

    ctx.events?.dispatchEvent?.(
      new CustomEvent('petrify', { detail: { position: statuePos.clone(), yaw: facingYaw, count: petrifyCount } })
    );
  }

  function triggerPetrify() {
    if (!active || petrified) return;
    petrified = true;
    petrifyCount += 1;
    exposure = PETRIFY_SECONDS;
    petrifyElapsed = 0;

    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }

    frozenPos.copy(pos);
    frozenYaw = yaw;
    pullStartPos.copy(camera.position);
    pullLookAt.set(pos.x, pos.y + 1.05, pos.z);

    lanternRig.lanternLight.intensity = 0;
    lanternRig.rig.visible = false;

    spawnPlayerStatue(frozenPos, frozenYaw);
    lastAudioDuck = 0.35;
    ctx.registry.audio?.duck?.(0.35, 0.35);
    ctx.registry.audio?.playFrostCrack?.(1.0);
    ctx.registry.audio?.triggerBell?.(0.78);
    clearCanvasFilter();
    hud?.setPetrified?.(true, petrifyCount);
    callbacks.onPetrified?.(petrifyCount, frozenPos.clone());
  }

  function reduceExposure(amount = 24.0) {
    exposure = Math.max(0, exposure - amount);
  }

  // Called every frame by gameplay.js's single camera arbiter
  function updateCamera(dt, t) {
    if (!active) return;

    if (petrified) {
      petrifyElapsed += dt;
      const u = THREE.MathUtils.clamp(petrifyElapsed / 8.5, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3);
      petrifyBars = THREE.MathUtils.clamp(ease * 0.88, 0, 0.88);

      const backDist = THREE.MathUtils.lerp(0.6, 8.8, ease);
      const sideDist = THREE.MathUtils.lerp(0.2, 3.6, ease);
      const lift = THREE.MathUtils.lerp(EYE_HEIGHT_STAND, 4.4, ease);

      const sinY = Math.sin(frozenYaw);
      const cosY = Math.cos(frozenYaw);
      const targetX = frozenPos.x + sinY * backDist + cosY * sideDist;
      const targetZ = frozenPos.z + cosY * backDist - sinY * sideDist;
      const groundBehind = groundHeightAt(targetX, targetZ);
      const targetY = Math.max(frozenPos.y + lift, groundBehind + 1.4);

      camera.position.set(
        THREE.MathUtils.lerp(pullStartPos.x, targetX, ease),
        THREE.MathUtils.lerp(pullStartPos.y, targetY, ease),
        THREE.MathUtils.lerp(pullStartPos.z, targetZ, ease)
      );
      camera.lookAt(pullLookAt.x, pullLookAt.y + ease * 0.4, pullLookAt.z);

      ctx.post?.setImmersion?.({
        uFrostVignette: 0.92,
        uLanternWarmth: 0.0,
        uHeartPulse: 0.0,
      });

      hud?.updatePilgrim?.({
        active: true,
        moonlit: true,
        exposure: PETRIFY_SECONDS,
        ratio: 1,
        pulse: 0,
        petrified: true,
        pointerLocked: false,
      });
      return;
    }

    // Smooth action transitions
    const targetLantern = (!inputSuppressed && lanternRaised) ? 1.0 : 0.0;
    const targetCrouch = (!inputSuppressed && crouching) ? 1.0 : 0.0;
    lanternBlend = THREE.MathUtils.lerp(lanternBlend, targetLantern, Math.min(1, dt * 8));
    crouchBlend = THREE.MathUtils.lerp(crouchBlend, targetCrouch, Math.min(1, dt * 8));
    currentEyeH = THREE.MathUtils.lerp(EYE_HEIGHT_STAND, EYE_HEIGHT_CROUCH, crouchBlend);

    // Keyboard turn fallback (Q)
    if (!inputSuppressed && keys.has('KeyQ')) {
      yaw += 1.65 * dt;
    }

    tmpForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    tmpRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    tmpMove.set(0, 0, 0);

    if (!inputSuppressed) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) tmpMove.add(tmpForward);
      if (keys.has('KeyS') || keys.has('ArrowDown')) tmpMove.sub(tmpForward);
      if (keys.has('KeyD') || keys.has('ArrowRight')) tmpMove.add(tmpRight);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) tmpMove.sub(tmpRight);
    }

    const ratio = THREE.MathUtils.clamp(exposure / PETRIFY_SECONDS, 0, 1);
    const stiffFactor = 1.0 - 0.58 * THREE.MathUtils.smoothstep(ratio, 0.48, 0.98);
    const baseSpeed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? HURRY_SPEED : WALK_SPEED;
    const crouchMul = THREE.MathUtils.lerp(1.0, CROUCH_SPEED_MUL, crouchBlend);

    let movingSpeed = 0;
    if (tmpMove.lengthSq() > 1e-4) {
      tmpMove.normalize();
      const onStairs = pos.z <= world.stairs.baseZ && pos.z >= world.stairs.topZ;
      const uphill = onStairs && tmpMove.z < -0.1 ? 0.84 : 1.0;
      movingSpeed = baseSpeed * stiffFactor * uphill * crouchMul;
      tmpDelta.copy(tmpMove).multiplyScalar(movingSpeed * dt);
      moveWithCollision(tmpDelta);
    }

    const targetY = groundHeightAt(pos.x, pos.z);
    pos.y = THREE.MathUtils.lerp(pos.y, targetY, Math.min(1, dt * 14));

    // Organic zone transition notification
    const zTag = zoneTagAt(pos.x, pos.z);
    if (zTag !== lastZoneTag) {
      lastZoneTag = zTag;
      callbacks.onZoneChange?.(zTag, pos.clone());
    }

    // Walk bob, subtle breathing & surface-aware footsteps
    smoothSpeed = THREE.MathUtils.lerp(smoothSpeed, movingSpeed, Math.min(1, dt * 8));
    const bobFreq = 6.2;
    if (smoothSpeed > 0.25) {
      const stepDelta = dt * bobFreq * (smoothSpeed / WALK_SPEED);
      walkPhase += stepDelta;
      footstepAcc += stepDelta;
      if (footstepAcc >= Math.PI) {
        footstepAcc -= Math.PI;
        const surf = surfaceKindAt(pos.x, pos.z);
        const stepVol = THREE.MathUtils.clamp((smoothSpeed / HURRY_SPEED) * (1 - crouchBlend * 0.35), 0.28, 0.95);
        ctx.registry.audio?.playFootstep?.(surf, stepVol);
      }
    } else {
      footstepAcc = Math.min(footstepAcc, 0.6);
    }

    const moveNorm = Math.min(1, smoothSpeed / WALK_SPEED);
    const breathY = Math.sin(t * 1.45) * 0.011 * (1 - moveNorm * 0.6);
    const bobY = Math.sin(walkPhase) * 0.052 * moveNorm + breathY;
    const bobX = Math.cos(walkPhase * 0.5) * 0.024 * moveNorm;

    const eclipsePaused = Boolean(callbacks.isEclipseTotality?.());
    const sanctuaryRem = Math.max(0, callbacks.getSanctuaryRemaining?.() ?? 0);
    const sanctuaryProtected = sanctuaryRem > 0;
    const inSanctum = pos.z < -672;

    // Subtle cold-tremor in final 10s before petrification
    const tremorT = (!eclipsePaused && !sanctuaryProtected && exposure > PETRIFY_SECONDS - 10)
      ? THREE.MathUtils.clamp((exposure - (PETRIFY_SECONDS - 10)) / 10, 0, 1)
      : 0;
    const tremorAmp = tremorT * tremorT;
    const tremorPitch = tremorAmp * 0.0042 * (Math.sin(t * 27.3) + 0.55 * Math.cos(t * 43.1));
    const tremorYaw   = tremorAmp * 0.0034 * (Math.cos(t * 31.7) + 0.50 * Math.sin(t * 47.9));
    const tremorRoll  = tremorAmp * 0.0055 * Math.sin(t * 23.5);

    // Subtle dynamic FOV: widens slightly while sprinting, narrows slightly while raising lantern to inspect
    const sprintBoost = (smoothSpeed > WALK_SPEED + 0.6) ? 2.6 : 0.0;
    const targetFov = 66 + sprintBoost - lanternBlend * 3.5;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 5));
      camera.updateProjectionMatrix();
    }

    camera.position.set(pos.x, pos.y + currentEyeH + bobY, pos.z);
    tmpEuler.set(pitch + tremorPitch, yaw + tremorYaw, tremorRoll, 'YXZ');
    camera.quaternion.setFromEuler(tmpEuler);

    // Attach lantern & cloak viewmodel to camera smoothly
    lanternRig.rig.visible = !inputSuppressed;
    lanternRig.rig.position.copy(camera.position);
    lanternRig.rig.quaternion.copy(camera.quaternion);

    // Cloak hood brim lowers visibly beyond camera near-plane (z = -0.68 > near 0.5) when hunkered (C/Ctrl)
    lanternRig.cloakRim.visible = crouchBlend > 0.04 && !inputSuppressed;
    lanternRig.cloakRim.position.set(0.0, THREE.MathUtils.lerp(0.56, 0.34, crouchBlend), -0.68);

    swayX = THREE.MathUtils.lerp(swayX, bobX * 1.4, Math.min(1, dt * 6));
    swayZ = THREE.MathUtils.lerp(swayZ, Math.sin(walkPhase) * 0.06, Math.min(1, dt * 6));
    const rattle = tremorAmp * 0.032 * Math.sin(t * 34.0);

    // Compact corner framing (never steals attention from street vista); lifts gently on Raise Lantern
    const armX = THREE.MathUtils.lerp(0.42, 0.25, lanternBlend) + swayX;
    const armY = THREE.MathUtils.lerp(-0.44, -0.22, lanternBlend) - crouchBlend * 0.06 + bobY * 0.65;
    const armZ = THREE.MathUtils.lerp(-0.58, -0.76, lanternBlend);
    lanternRig.armPivot.position.set(armX, armY, armZ);
    lanternRig.armPivot.rotation.x = lanternBlend * 0.16 - crouchBlend * 0.12;
    lanternRig.lanternPendulum.rotation.z = Math.sin(t * 1.8) * 0.045 + swayX * 3.8 + rattle;
    lanternRig.lanternPendulum.rotation.x = Math.cos(t * 1.4) * 0.035 + swayZ * 2.2 - lanternBlend * 0.14;

    const flicker = 0.88 + 0.12 * Math.sin(t * 9.3) * Math.cos(t * 4.7);
    const fadeOut = (eclipsePaused || sanctuaryProtected) ? 1.0 : (1.0 - THREE.MathUtils.smoothstep(ratio, 0.88, 1.0));
    const raisedMul = 1.0 + lanternBlend * 0.44;
    lanternRig.lanternLight.intensity = 6.2 * raisedMul * flicker * fadeOut;
    lanternRig.lanternLight.distance = THREE.MathUtils.lerp(24, 34, lanternBlend);
    const emVal = (0.68 + 0.16 * flicker) * (1.0 + lanternBlend * 0.28) * (0.22 + 0.78 * fadeOut);
    for (let i = 0; i < lanternRig.emissiveTargets.length; i++) {
      lanternRig.emissiveTargets[i].emissiveIntensity = emVal;
    }

    // Moonlight raycast at pilgrim chest/head level (strictly honest geometry raycast!)
    tmpCheckPos.set(pos.x, pos.y + (crouchBlend > 0.5 ? 1.05 : 1.45), pos.z);
    moonlit = exposureSys.isMoonlit(tmpCheckPos);

    // Note: Moon Plaza & Palace terrace are sacred ground once you survive the 400-step trial
    // (the Goddess's gaze stays the curse on the Moon Plaza — part of the story revelation!).
    const onSacredPlateau = pos.z <= world.stairs.topZ - 2;

    if (eclipsePaused || sanctuaryProtected || inSanctum || onSacredPlateau) {
      if (sanctuaryProtected || inSanctum || onSacredPlateau) {
        exposure = Math.max(0, exposure - dt * 2.4);
      }
    } else if (moonlit && !inputSuppressed) {
      const rate = THREE.MathUtils.lerp(1.0, CROUCH_PETRIFY_RATE, crouchBlend);
      exposure = Math.min(PETRIFY_SECONDS, exposure + dt * rate);
    } else if (!moonlit) {
      exposure = Math.max(0, exposure - dt * 1.8);
    }

    const newRatio = THREE.MathUtils.clamp(exposure / PETRIFY_SECONDS, 0, 1);

    // Subtle crystalline frost crack audio cues crossing 45%, 70%, 88%
    if (!eclipsePaused && !sanctuaryProtected && moonlit) {
      for (const th of [0.45, 0.70, 0.88]) {
        if (lastCrackRatio < th && newRatio >= th) {
          ctx.registry.audio?.playFrostCrack?.(th);
        }
      }
    }
    lastCrackRatio = newRatio;

    const pulse = (eclipsePaused || sanctuaryProtected || onSacredPlateau) ? 0 : heartbeatAudio.tick(t, newRatio);
    const duckAmt = (eclipsePaused || sanctuaryProtected || onSacredPlateau)
      ? 0
      : THREE.MathUtils.smoothstep(newRatio, 0.22, 0.92) * 0.70;
    if (Math.abs(duckAmt - lastAudioDuck) > 0.015 || (duckAmt === 0 && lastAudioDuck !== 0)) {
      lastAudioDuck = duckAmt;
      ctx.registry.audio?.duck?.(duckAmt);
    }

    // Drive GPU post-processing mood uniforms (zero when ?shot!)
    const lanternWarmAura = (pos.z > 130 ? 0.55 : 0.28) + lanternBlend * 0.45;
    ctx.post?.setImmersion?.({
      uFrostVignette: Math.pow(newRatio, 0.9),
      uLanternWarmth: lanternWarmAura * fadeOut * (1.0 - newRatio * 0.65),
      uHeartPulse: pulse * Math.max(0, newRatio - 0.18),
    });

    hud?.updatePilgrim?.({
      active: true,
      moonlit,
      eclipsePaused,
      sanctuaryRem,
      onSacredPlateau,
      crouching: crouchBlend > 0.5,
      lanternRaised: lanternBlend > 0.5,
      exposure,
      ratio: newRatio,
      pulse,
      time: t,
      petrified: false,
      pointerLocked,
      altitude: Math.max(0, Math.round(pos.y)),
      zoneTag: zTag,
    });

    if (!eclipsePaused && !sanctuaryProtected && !onSacredPlateau && !inSanctum && exposure >= PETRIFY_SECONDS) {
      triggerPetrify();
    }
  }

  // Input listeners
  function onKeyDown(e) {
    if (!active) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    keys.add(e.code);
    if (e.code === 'KeyV' && !lanternRaised) {
      lanternRaised = true;
      ctx.registry.audio?.playLanternAction?.(true);
    }
    if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
      crouching = true;
    }
    if (e.code === 'KeyR' && petrified) {
      e.preventDefault();
      enter({ spawnMode: 'gate', restart: true });
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code === 'KeyV') {
      if (lanternRaised) ctx.registry.audio?.playLanternAction?.(false);
      lanternRaised = false;
    }
    if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
      crouching = false;
    }
  }
  function isInteractiveUiTarget(target) {
    if (!target || target === renderer.domElement) return false;
    return Boolean(
      target.closest?.(
        'button, a, input, textarea, select, summary, details, .yi-journal, .yi-epilogue, .yi-gate, .gh-controls, .gh-views, .gh-petrified-card'
      )
    );
  }

  let lastPointerUnlockAt = 0;

  function requestLookLock() {
    if (!active || petrified || inputSuppressed) return;
    heartbeatAudio.unlock();
    ctx.registry.audio?.unlock?.();
    if (!pointerLocked && renderer.domElement.requestPointerLock) {
      try {
        const maybePromise = renderer.domElement.requestPointerLock();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Fallback drag look remains active
      }
    }
  }

  function onMouseMove(e) {
    if (!active || petrified || inputSuppressed) return;
    const sens = 0.0022;
    if (pointerLocked) {
      yaw -= e.movementX * sens;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * sens, -1.24, 1.34);
    } else if (dragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      yaw -= dx * sens * 1.45;
      pitch = THREE.MathUtils.clamp(pitch - dy * sens * 1.45, -1.24, 1.34);
    }
  }
  function onMouseDown(e) {
    if (!active || petrified || inputSuppressed) return;
    if (isInteractiveUiTarget(e.target)) return;
    heartbeatAudio.unlock();
    ctx.registry.audio?.unlock?.();

    if (e.button === 2) {
      // Right-click hold: raise pole-lantern to illuminate echoes & wet cobbles!
      if (!lanternRaised) ctx.registry.audio?.playLanternAction?.(true);
      lanternRaised = true;
      return;
    }

    if (e.button !== 0) return;

    dragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    requestLookLock();
  }
  function onMouseUp(e) {
    if (e.button === 2) {
      if (lanternRaised) ctx.registry.audio?.playLanternAction?.(false);
      lanternRaised = false;
    }
    dragging = false;
  }
  function onContextMenu(e) {
    if (active && !isInteractiveUiTarget(e.target)) {
      e.preventDefault();
    }
  }
  function onPointerLockChange() {
    const wasLocked = pointerLocked;
    pointerLocked = document.pointerLockElement === renderer.domElement;
    if (wasLocked && !pointerLocked) {
      lastPointerUnlockAt = performance.now();
    }
  }
  function onWindowBlur() {
    dragging = false;
    keys.clear();
    lanternRaised = false;
    crouching = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  /**
   * Enter first-person Pilgrim mode.
   * Supports legacy signature `enter(true)` AND rich options `{ spawnMode: 'street' | 'gate' | 'custom', pos, yaw, pitch }`.
   */
  function enter(arg = false) {
    const opts = typeof arg === 'object' && arg !== null
      ? arg
      : { restart: Boolean(arg), spawnMode: arg ? 'gate' : 'gate' };

    if (!active) {
      callbacks.onBeforeEnter?.();
      savedCamPos.copy(camera.position);
      savedTarget.copy(controls.target);
      savedFov = camera.fov;
    }

    active = true;
    petrified = false;
    petrifyBars = 0;
    inputSuppressed = false;
    exposure = 0;
    lastCrackRatio = 0;
    petrifyElapsed = 0;
    lanternRaised = false;
    crouching = false;
    keys.clear();

    if (opts.spawnMode === 'street') {
      // Act I Story Opening: inside the lantern-lit covered Main Avenue of 晦城,
      // looking north along the wet obsidian cobbles & hooded procession toward the moonbeams!
      pos.set(2.4, groundHeightAt(2.4, 293.5), 293.5);
      yaw = 0.04;
      pitch = 0.05;
    } else if (opts.spawnMode === 'custom' && opts.pos) {
      pos.set(opts.pos[0], groundHeightAt(opts.pos[0], opts.pos[2]), opts.pos[2]);
      yaw = opts.yaw ?? 0;
      pitch = opts.pitch ?? 0.1;
    } else {
      // Gate shadow sanctuary (preserves exact V5.2 invariant: gp.moonlit === false on enterPilgrim()!)
      const spawn = exposureSys.findGateShadowSpawn(world);
      pos.set(spawn.x, groundHeightAt(spawn.x, spawn.z), spawn.z);
      yaw = Math.atan2(-pos.x, Math.max(8, pos.z - 110));
      pitch = 0.16;
    }

    tmpCheckPos.set(pos.x, pos.y + 1.45, pos.z);
    moonlit = exposureSys.isMoonlit(tmpCheckPos, { force: true });
    lastZoneTag = zoneTagAt(pos.x, pos.z);

    controls.enabled = false;
    camera.fov = 66;
    camera.updateProjectionMatrix();
    camera.position.set(pos.x, pos.y + EYE_HEIGHT_STAND, pos.z);
    tmpEuler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(tmpEuler);

    lanternRig.rig.visible = true;
    lanternRig.lanternLight.intensity = 7.4;

    clearCanvasFilter();
    hud?.setMode?.('pilgrim');
    hud?.setPetrified?.(false);
    hud?.updatePilgrim?.({
      active: true,
      moonlit,
      exposure: 0,
      ratio: 0,
      pulse: 0,
      petrified: false,
      pointerLocked: false,
      altitude: Math.max(0, Math.round(pos.y)),
      zoneTag: lastZoneTag,
    });
    callbacks.onEntered?.(opts.spawnMode || 'gate', pos.clone());
  }

  function exit(restorePreviousView = true) {
    if (!active) return;
    active = false;
    petrified = false;
    inputSuppressed = false;
    lanternRaised = false;
    crouching = false;
    keys.clear();
    dragging = false;

    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }

    lanternRig.rig.visible = false;
    lanternRig.lanternLight.intensity = 0;
    if (lastAudioDuck !== 0) {
      lastAudioDuck = 0;
      ctx.registry.audio?.duck?.(0);
    }
    ctx.post?.setImmersion?.({
      uFrostVignette: 0,
      uLanternWarmth: 0,
      uHeartPulse: 0,
      uCinematicBars: 0,
      uStoryFlash: 0,
    });
    clearCanvasFilter();

    controls.enabled = true;
    if (restorePreviousView) {
      camera.fov = savedFov;
      camera.updateProjectionMatrix();
      camera.position.copy(savedCamPos);
      controls.target.copy(savedTarget);
      controls.update();
    } else {
      camera.fov = 55;
      camera.updateProjectionMatrix();
      const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      controls.target.copy(camera.position).addScaledVector(lookDir, 35);
      controls.update();
    }

    hud?.setMode?.('free');
    hud?.setPetrified?.(false);
    hud?.updatePilgrim?.({ active: false, moonlit: false, exposure: 0, ratio: 0, pulse: 0, petrified: false });
    callbacks.onExited?.();
  }

  function setPosition(x, z, facingYaw = 0, viewPitch = 0.14) {
    pos.set(x, groundHeightAt(x, z), z);
    yaw = facingYaw;
    pitch = viewPitch;
    const zTag = zoneTagAt(pos.x, pos.z);
    if (zTag !== lastZoneTag) {
      lastZoneTag = zTag;
      callbacks.onZoneChange?.(zTag, pos.clone());
    }
    if (active) {
      camera.position.set(pos.x, pos.y + currentEyeH, pos.z);
      tmpEuler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(tmpEuler);
      tmpCheckPos.set(pos.x, pos.y + 1.45, pos.z);
      moonlit = exposureSys.isMoonlit(tmpCheckPos, { force: true });
    }
  }

  function setExposure(seconds) {
    exposure = THREE.MathUtils.clamp(seconds, 0, PETRIFY_SECONDS);
    const ratio = exposure / PETRIFY_SECONDS;
    if (active) {
      hud?.updatePilgrim?.({
        active: true,
        moonlit: true,
        exposure,
        ratio,
        pulse: ratio > 0.25 ? 0.55 : 0,
        petrified,
        pointerLocked,
      });
      if (exposure >= PETRIFY_SECONDS && !petrified) {
        triggerPetrify();
      }
    }
  }

  function setInputSuppressed(flag) {
    inputSuppressed = Boolean(flag);
    if (inputSuppressed) {
      keys.clear();
      dragging = false;
      lanternRig.rig.visible = false;
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else if (active && !petrified) {
      lanternRig.rig.visible = true;
    }
  }

  function getCameraReturnPose() {
    const p = new THREE.Vector3(pos.x, pos.y + currentEyeH, pos.z);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    return { pos: p, quat: q, fov: 66 };
  }

  function getInteractionState() {
    return {
      active,
      petrified,
      pos: pos.clone(),
      yaw,
      pitch,
      lanternRaised: lanternBlend > 0.35,
      crouching: crouchBlend > 0.35,
      moonlit,
      exposure,
      zoneTag: lastZoneTag,
    };
  }

  return {
    group,
    enter,
    exit,
    toggle() {
      if (active) exit(true);
      else enter({ spawnMode: 'gate' });
    },
    updateCamera,
    triggerPetrify,
    reduceExposure,
    setPosition,
    setExposure,
    setInputSuppressed,
    requestLookLock,
    getCameraReturnPose,
    getInteractionState,
    groundHeightAt,
    get isActive() { return active; },
    get isPetrified() { return petrified; },
    get lastPointerUnlockAt() { return lastPointerUnlockAt; },
    get petrifyBars() { return petrified ? petrifyBars : 0; },
    get exposure() { return exposure; },
    get moonlit() { return moonlit; },
    get petrifyCount() { return petrifyCount; },
    get pos() { return pos; },
  };
}
