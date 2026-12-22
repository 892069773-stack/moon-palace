// ============================================================================
//  src/systems/tour.js — Synchronized Timed-Keyframe Cinematic Tour (owner: @story)
//
//  Choreography (per #45):
//    city streets -> 5-bay 牌坊 stair gate -> up the stair through statues ->
//    plaza lantern rows -> medium-distance orbit from Goddess's side to behind
//    her -> over-the-shoulder gaze down empty plaza to stair & distant city
//    glow -> crane rise over palace eaves tilting skyward to the colossal moon.
//
//  Uses synchronized keyframe-time Catmull-Rom evaluation (NEVER mismatched
//  arc-length getPointAt on separate pos/look curves!) so pos & look stay 100%
//  locked in sync across every shot. Auto-starts after 20s idle unless ?shot.
// ============================================================================
import * as THREE from 'three';

const TOUR_DURATION = 68.0; // seconds per full cinematic sweep
const IDLE_AUTO_SECONDS = 20.0;

const CHAPTERS = [
  { u0: 0.00, u1: 0.16, title: '晦城', sub: '屋檐遮月 · 挑灯夜行' },
  { u0: 0.16, u1: 0.27, title: '影界', sub: '牌坊之下 · 最后一寸暗影' },
  { u0: 0.27, u1: 0.50, title: '登月阶', sub: '月照一分 · 化为寒石' },
  { u0: 0.50, u1: 0.67, title: '月台', sub: '寒灯双列 · 寂静无尘' },
  { u0: 0.67, u1: 0.79, title: '广寒', sub: '月之女神 · 临台独望' },
  { u0: 0.79, u1: 0.89, title: '俯瞰', sub: '千阶石影 · 远城微火' },
  { u0: 0.89, u1: 1.01, title: '寒月', sub: '一样月光 · 千古孤明' },
];

// Smooth cubic Catmull-Rom interpolation between synchronized timed keyframes
function catmullRomVec3(p0, p1, p2, p3, t, out) {
  const t2 = t * t;
  const t3 = t2 * t;
  out.set(
    0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
  );
  return out;
}

export function createTourController(ctx, hud, callbacks = {}) {
  const { camera, controls, world, params, renderer } = ctx;
  const isShot = params.has('shot');
  const gPos = new THREE.Vector3(...world.actors.moonGoddess.pos);
  const moonVisualDir = (world.moon.visualDir || ctx.moonDir).clone().normalize();

  // Synchronized keyframes { u, pos, look, fov }
  // Frontal goddess distance kept >= 14m; orbits side -> behind -> over-the-shoulder -> moon!
  const keyframes = [
    // 1. City streets — dim roofed main avenue
    { u: 0.00, pos: [3.5,   5.8,  410], look: [0.0,   5.5,  260], fov: 62 },
    { u: 0.08, pos: [-2.0,  5.2,  305], look: [0.0,   7.5,  165], fov: 60 },
    { u: 0.15, pos: [3.5,   6.8,  212], look: [0.0,  22.0,  112], fov: 58 },
    // 2. Forecourt & 5-bay 牌坊 gate
    { u: 0.21, pos: [9.0,  10.5,  154], look: [0.0,  42.0,   68], fov: 58 },
    { u: 0.27, pos: [0.0,  15.0,  114], look: [0.0,  80.0,  -20], fov: 56 },
    // 3. Ascending the colossal stair through petrified climbers
    { u: 0.34, pos: [-14.0, 46.0,  56], look: [4.0,  76.0,    5], fov: 56 },
    { u: 0.40, pos: [15.0,  96.0, -24], look: [-6.0, 128.0, -95], fov: 56 },
    { u: 0.46, pos: [-13.0,152.0,-120], look: [4.0, 184.0, -198], fov: 56 },
    { u: 0.51, pos: [10.0, 208.0,-220], look: [0.0, 248.0, -325], fov: 56 },
    // 4. Vast empty Moon Plaza between twin cold lantern rows
    { u: 0.56, pos: [0.0,  248.0,-298], look: [0.0, 264.0, -565], fov: 55 },
    { u: 0.62, pos: [-9.0, 250.0,-415], look: [0.0, 268.0, -645], fov: 54 },
    { u: 0.67, pos: [11.0, 253.5,-545], look: [0.0, 266.0, -665], fov: 52 },
    // 5. Medium-distance orbit (>=14m) from Goddess's side smoothly around behind her
    { u: 0.72, pos: [15.0, 259.5,-624], look: [gPos.x, gPos.y + 2.1, gPos.z], fov: 46 }, // 22m 3/4 side
    { u: 0.76, pos: [14.0, 260.4,-641], look: [gPos.x, gPos.y + 2.0, gPos.z + 1.2], fov: 46 }, // 14m profile
    { u: 0.80, pos: [3.2,  260.2,-650], look: [gPos.x + 1.2, gPos.y + 1.2, gPos.z + 40.0], fov: 44 }, // behind train
    // 6. Iconic over-the-shoulder hero beat (mirrors VIEWS.goddess): Goddess fills ~65% height on left third,
    //    ribbons stream into the empty plaza as twin lantern rows converge toward the stair & distant city glow
    { u: 0.84, pos: [-2.6, 258.95,-648.0], look: [3.2, 241.0, -300.0], fov: 42 },
    { u: 0.88, pos: [-2.8, 259.30,-647.8], look: [3.4, 224.0, -120.0], fov: 43 },
    // 7. Sweeping crane rise clear of palace eaves & tilt up to colossal moon
    { u: 0.93, pos: [-16.0,286.0,-612], look: [-10.0,318.0, -690], fov: 50 },
    { u: 1.00, pos: [0.0,  312.0,-576], look: [-45.0,395.0, -920], fov: 52 },
  ].map((k) => ({
    u: k.u,
    pos: new THREE.Vector3(...k.pos),
    look: new THREE.Vector3(...k.look),
    fov: k.fov,
  }));

  let active = false;
  let elapsed = 0;
  let idleTime = 0;
  let autoCancelledOnce = false;
  let lastChapterTitle = '';

  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpMoonTarget = new THREE.Vector3();

  function sampleKeyframes(u) {
    const n = keyframes.length;
    // Find segment [i, i+1] containing u
    let i = 0;
    while (i < n - 2 && u >= keyframes[i + 1].u) i++;

    const k1 = keyframes[i];
    const k2 = keyframes[i + 1];
    const k0 = keyframes[Math.max(0, i - 1)];
    const k3 = keyframes[Math.min(n - 1, i + 2)];

    const span = Math.max(1e-5, k2.u - k1.u);
    const localT = THREE.MathUtils.clamp((u - k1.u) / span, 0, 1);

    catmullRomVec3(k0.pos, k1.pos, k2.pos, k3.pos, localT, tmpPos);
    catmullRomVec3(k0.look, k1.look, k2.look, k3.look, localT, tmpLook);
    const fov = THREE.MathUtils.lerp(k1.fov, k2.fov, localT * localT * (3 - 2 * localT));
    return fov;
  }

  function applyTourAt(rawU) {
    const u = ((rawU % 1) + 1) % 1;
    const targetFov = sampleKeyframes(u);

    // Safety floor clearance above stairs so camera never clips steps/landings
    if (tmpPos.z <= world.stairs.baseZ && tmpPos.z >= world.stairs.topZ) {
      const h = ctx.registry.stairs?.heightAt?.(tmpPos.x, tmpPos.z);
      if (Number.isFinite(h)) {
        tmpPos.y = Math.max(tmpPos.y, h + 3.2);
      }
    }

    // Final leg (u >= 0.92): tilt smoothly skyward to the sky-locked giant Moon disc above palace eaves!
    if (u > 0.92) {
      const tiltT = THREE.MathUtils.clamp((u - 0.92) / 0.065, 0, 1);
      const easeTilt = tiltT * tiltT * (3 - 2 * tiltT);
      tmpMoonTarget.copy(tmpPos).addScaledVector(moonVisualDir, 1800);
      tmpLook.lerp(tmpMoonTarget, easeTilt);
    }

    camera.fov = targetFov;
    camera.updateProjectionMatrix();
    camera.position.copy(tmpPos);
    camera.lookAt(tmpLook);

    const chapter = CHAPTERS.find((c) => u >= c.u0 && u < c.u1) || CHAPTERS[CHAPTERS.length - 1];
    if (chapter.title !== lastChapterTitle) {
      lastChapterTitle = chapter.title;
      hud?.setTourCaption?.(chapter.title, chapter.sub);
    }
  }

  const cameraDriver = {
    update(dt) {
      if (!active) return;
      elapsed += dt;
      const rawU = (elapsed / TOUR_DURATION) % 1.0;
      applyTourAt(rawU);
    },
  };

  function start(startProgress = 0) {
    callbacks.onBeforeStart?.();
    active = true;
    elapsed = startProgress * TOUR_DURATION;
    lastChapterTitle = '';
    controls.enabled = false;
    ctx.cameraDriver = cameraDriver;
    applyTourAt(startProgress);
    hud?.setMode?.('tour');
  }

  function stop() {
    if (!active) return;
    active = false;
    idleTime = 0;
    lastChapterTitle = '';

    if (ctx.cameraDriver === cameraDriver) {
      ctx.cameraDriver = null;
    }
    controls.enabled = true;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    controls.target.copy(camera.position).addScaledVector(dir, 60);
    controls.update();

    hud?.setTourCaption?.('', '');
    hud?.setMode?.('free');
  }

  function setProgress(u) {
    if (!active) start(u);
    else {
      elapsed = THREE.MathUtils.clamp(u, 0, 0.9999) * TOUR_DURATION;
      applyTourAt(elapsed / TOUR_DURATION);
    }
  }

  function onUserActivity(e) {
    idleTime = 0;
    if (active && e && (e.type === 'wheel' || (e.type === 'pointerdown' && e.target === renderer.domElement))) {
      stop();
    }
  }

  window.addEventListener('pointerdown', onUserActivity, { passive: true });
  window.addEventListener('wheel', onUserActivity, { passive: true });
  window.addEventListener('keydown', () => { idleTime = 0; }, { passive: true });
  window.addEventListener('touchstart', onUserActivity, { passive: true });

  ctx.events?.addEventListener?.('view', () => {
    idleTime = 0;
    if (active) stop();
  });

  function tickIdle(dt, isOtherModeActive) {
    if (isShot || active || isOtherModeActive || ctx.cameraDriver) {
      idleTime = 0;
      return;
    }
    if (autoCancelledOnce) return;
    idleTime += dt;
    if (idleTime >= IDLE_AUTO_SECONDS) {
      idleTime = 0;
      start(0);
    }
  }

  return {
    start,
    stop,
    toggle() {
      if (active) {
        autoCancelledOnce = true;
        stop();
      } else {
        autoCancelledOnce = false;
        start(0);
      }
    },
    setProgress,
    tickIdle,
    get isActive() { return active; },
    get progress() { return (elapsed / TOUR_DURATION) % 1.0; },
  };
}
