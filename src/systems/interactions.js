// ============================================================================
//  src/systems/interactions.js — Diegetic 3D World Interaction, Gaze Resonance,
//  Landing Shadow-Shelter Embers & Cinematic Dialogue/Ending Camera Driver
//
//  Strict Budgets:
//    - 0 extra PointLights (pure custom GLSL emissive + bloom)
//    - <= 2 InstancedMesh draw calls total (strictly 0 when ?shot is active!)
//    - Full logarithmicDepthBuffer support on every custom ShaderMaterial
// ============================================================================
import * as THREE from 'three';

const MAX_ANCHORS = 32;

function buildResonanceBeaconMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLanternRaised: { value: 0 },
      uEclipse: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 aState; // x = alpha(0..1), y = kind(0=echo,1=warm,2=deity,3=sanctuary), z = visited(0/1), w = focus(0..1)
      uniform float uTime;
      varying vec2 vUv;
      varying vec4 vState;
      void main() {
        vUv = uv;
        vState = aState;
        // Billboard toward camera around instance origin
        vec4 mvCenter = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float scale = mix(0.82, 1.24, aState.w) * (1.0 + 0.08 * sin(uTime * 2.4 + aState.y * 1.7));
        mvCenter.xy += position.xy * scale;
        gl_Position = projectionMatrix * mvCenter;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform float uLanternRaised;
      uniform float uEclipse;
      varying vec2 vUv;
      varying vec4 vState;

      void main() {
        float vis = vState.x;
        if (vis <= 0.004) discard;

        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);

        // Delicate concentric lunar halo + fine orbiting dust sparks (strict GLSL-safe math!)
        float core = exp(-r * 7.5) * (0.36 + 0.42 * vState.w);
        float ringR = 0.50 + 0.04 * sin(uTime * 1.9);
        float qRing = (r - ringR) * 18.0;
        float ring = exp(-qRing * qRing) * (0.16 + 0.34 * vState.w + 0.18 * uLanternRaised);

        // 4 subtle drifting lunar-dust motes orbiting softly
        float motes = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float a = uTime * (0.55 + fi * 0.14) + fi * 1.570796;
          float mr = 0.34 + 0.22 * sin(uTime * 0.9 + fi * 2.1);
          vec2 mp = vec2(cos(a), sin(a)) * mr;
          motes += exp(-length(p - mp) * 16.0) * 0.65;
        }

        // Subtle angular shimmer along halo
        float arc = 0.72 + 0.28 * sin(ang * 3.0 - uTime * 1.3);

        // Palette by anchor kind: 0=cold moon silver, 1=warm city lantern amber, 2=celadon jade deity, 3=shelter ember
        vec3 colEcho = mix(vec3(0.76, 0.89, 1.00), vec3(1.00, 0.56, 0.42), uEclipse * 0.65);
        vec3 colWarm = vec3(1.00, 0.68, 0.32);
        vec3 colDeity = mix(vec3(0.66, 0.94, 0.92), vec3(1.00, 0.58, 0.44), uEclipse * 0.45);
        vec3 colSanc = vec3(1.00, 0.54, 0.24);

        vec3 baseCol = colEcho;
        if (vState.y > 2.5) baseCol = colSanc;
        else if (vState.y > 1.5) baseCol = colDeity;
        else if (vState.y > 0.5) baseCol = colWarm;

        // Visited echoes dim respectfully into quiet celadon-silver embers
        float visitedMul = mix(1.0, 0.42, vState.z);
        float intensity = (core + ring * arc + motes * 0.55) * vis * visitedMul * (0.68 + 0.45 * vState.w);

        gl_FragColor = vec4(baseCol * intensity, intensity);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

function buildSanctuaryEmberMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aCharge; // 0 = dormant ember, 1 = kindled protective dome aura
      uniform float uTime;
      varying vec2 vUv;
      varying float vCharge;
      void main() {
        vUv = uv;
        vCharge = aCharge;
        vec3 pos = position;
        float breathe = 1.0 + 0.06 * sin(uTime * 2.2) + aCharge * 0.45;
        pos.xz *= breathe;
        pos.y *= (1.0 + aCharge * 0.35);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      varying float vCharge;
      void main() {
        // Soft rising warm protective veil around kindled landing sanctuary (strict monotonic smoothstep!)
        float hFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.18, 1.0, vUv.y));
        float wisp = 0.65 + 0.35 * sin(vUv.x * 18.85 + uTime * 1.4) * cos(vUv.y * 9.0 - uTime * 2.1);
        float alpha = hFade * wisp * mix(0.045, 0.24, vCharge);
        if (alpha <= 0.004) discard;
        vec3 col = mix(vec3(0.95, 0.52, 0.20), vec3(1.0, 0.72, 0.38), vCharge);
        gl_FragColor = vec4(col * alpha, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function createInteractions(ctx, hooks = {}) {
  const { camera, params } = ctx;
  const isShot = Boolean(params?.has('shot'));
  const group = new THREE.Group();
  group.name = 'world_interactions';
  if (isShot) group.visible = false;

  const anchors = [];
  const visited = new Set();
  const kindledSanctuaries = new Map(); // id -> expireTime

  // ---- 1. Single InstancedMesh for all world resonance beacons (1 draw call) ----
  const beaconGeo = new THREE.PlaneGeometry(0.72, 0.72);
  const stateData = new Float32Array(MAX_ANCHORS * 4);
  const stateAttr = new THREE.InstancedBufferAttribute(stateData, 4);
  beaconGeo.setAttribute('aState', stateAttr);
  const beaconMat = buildResonanceBeaconMaterial();
  const beaconIM = new THREE.InstancedMesh(beaconGeo, beaconMat, MAX_ANCHORS);
  beaconIM.name = 'lunar_resonance_beacons';
  beaconIM.frustumCulled = false;
  beaconIM.count = 0;
  beaconIM.userData.ignoreOccluder = true;
  if (!isShot) group.add(beaconIM);

  // ---- 2. Single InstancedMesh for 3 Landing Shadow-Shelter Aura Veils (1 draw call) ----
  const sanctGeo = new THREE.CylinderGeometry(5.8, 6.6, 5.2, 24, 1, true);
  sanctGeo.translate(0, 2.6, 0);
  const chargeData = new Float32Array(3);
  const chargeAttr = new THREE.InstancedBufferAttribute(chargeData, 1);
  sanctGeo.setAttribute('aCharge', chargeAttr);
  const sanctMat = buildSanctuaryEmberMaterial();
  const sanctIM = new THREE.InstancedMesh(sanctGeo, sanctMat, 3);
  sanctIM.name = 'landing_sanctuary_veils';
  sanctIM.frustumCulled = false;
  sanctIM.count = 0;
  sanctIM.userData.ignoreOccluder = true;
  if (!isShot) group.add(sanctIM);

  const dummy = new THREE.Object3D();
  let sanctuariesSynced = false;

  function syncSanctuaries() {
    if (isShot || sanctuariesSynced) return;
    const list = ctx.registry?.stairs?.sanctuaries;
    if (!list || !list.length) return;
    const n = Math.min(3, list.length);
    for (let i = 0; i < n; i++) {
      const s = list[i];
      dummy.position.set(s.position.x, s.position.y + 0.05, s.position.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sanctIM.setMatrixAt(i, dummy.matrix);
      chargeData[i] = 0.0;
    }
    sanctIM.count = n;
    sanctIM.instanceMatrix.needsUpdate = true;
    chargeAttr.needsUpdate = true;
    sanctuariesSynced = true;
  }

  function kindCode(kind) {
    if (kind === 'warm') return 1;
    if (kind === 'deity') return 2;
    if (kind === 'sanctuary') return 3;
    return 0;
  }

  function setAnchors(list = []) {
    anchors.length = 0;
    const n = Math.min(MAX_ANCHORS, list.length);
    for (let i = 0; i < n; i++) {
      const a = list[i];
      const pos = Array.isArray(a.pos)
        ? new THREE.Vector3(a.pos[0], a.pos[1], a.pos[2])
        : a.pos.clone();
      anchors.push({
        ...a,
        pos,
        beaconPos: a.beaconOffset
          ? pos.clone().add(new THREE.Vector3(...a.beaconOffset))
          : pos.clone().add(new THREE.Vector3(0, 1.35, 0)),
        maxDist: a.maxDist ?? 6.5,
        gazeDot: a.gazeDot ?? 0.78,
        kindNum: kindCode(a.kind),
        focusBlend: 0,
      });
      dummy.position.copy(anchors[i].beaconPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      beaconIM.setMatrixAt(i, dummy.matrix);
    }
    beaconIM.count = isShot ? 0 : n;
    beaconIM.instanceMatrix.needsUpdate = true;
  }

  // ---- Gaze / Proximity Targeting + 10Hz Lightweight Occlusion Check ----
  let focusedAnchor = null;
  let nearestHintAnchor = null;
  const tmpCamPos = new THREE.Vector3();
  const tmpCamDir = new THREE.Vector3();
  const tmpToAnchor = new THREE.Vector3();
  const tmpRayDir = new THREE.Vector3();
  const gazeRaycaster = new THREE.Raycaster();
  gazeRaycaster.firstHitOnly = true;
  let lastOcclCheckTime = -1;
  let lastOcclAnchorId = null;
  let lastOcclBlocked = false;

  function isLineOfSightBlocked(origin, targetPos, dist) {
    if (dist < 1.6) return false;
    // Check solid palace Main Hall front wall (z=-672) separating terrace from Moon God sanctum!
    if ((origin.z > -671.5 && targetPos.z < -672.5) || (origin.z < -672.5 && targetPos.z > -671.5)) {
      const tWall = (-672.0 - origin.z) / (targetPos.z - origin.z);
      const hitX = origin.x + (targetPos.x - origin.x) * tWall;
      if (Math.abs(hitX) > 5.6) return true;
    }
    // Check solid outer hall walls (|x|=51)
    if (typeof hooks.checkOccluders === 'function') {
      tmpRayDir.subVectors(targetPos, origin).multiplyScalar(1 / dist);
      return hooks.checkOccluders(origin, tmpRayDir, Math.max(0.1, dist - 0.85));
    }
    return false;
  }

  // ---- Smooth Cinematic Camera Focus Driver (dialogue / endings) ----
  const cin = {
    active: false,
    releasing: false,
    elapsed: 0,
    duration: 1.4,
    barsTarget: 0,
    barsValue: 0,
    flashValue: 0,
    startPos: new THREE.Vector3(),
    startQuat: new THREE.Quaternion(),
    startFov: 66,
    targetPos: new THREE.Vector3(),
    lookTarget: new THREE.Vector3(),
    targetFov: 48,
    orbitSpec: null, // optional slow cinematic ending drift { center, radius, height, speed, look }
    onReleaseDone: null,
  };
  const tmpMat = new THREE.Matrix4();
  const tmpTargetQuat = new THREE.Quaternion();
  const tmpUp = new THREE.Vector3(0, 1, 0);

  function startCinematic({
    camPos,
    lookAt,
    fov = 48,
    duration = 1.35,
    bars = 1.0,
    orbitSpec = null,
  }) {
    if (isShot) return;
    cin.active = true;
    cin.releasing = false;
    cin.elapsed = 0;
    cin.duration = Math.max(0.25, duration);
    cin.barsTarget = bars;
    cin.startPos.copy(camera.position);
    cin.startQuat.copy(camera.quaternion);
    cin.startFov = camera.fov;
    cin.targetPos.copy(camPos);
    cin.lookTarget.copy(lookAt);
    cin.targetFov = fov;
    cin.orbitSpec = orbitSpec;
    hooks.onCinematicChange?.(true);
  }

  function endCinematic(returnPos, returnQuat, returnFov = 66, onDone = null) {
    if (!cin.active) {
      onDone?.();
      return;
    }
    cin.releasing = true;
    cin.elapsed = 0;
    cin.duration = 0.85;
    cin.barsTarget = 0.0;
    cin.orbitSpec = null;
    cin.startPos.copy(camera.position);
    cin.startQuat.copy(camera.quaternion);
    cin.startFov = camera.fov;
    cin.targetPos.copy(returnPos || camera.position);
    if (returnQuat) {
      tmpTargetQuat.copy(returnQuat);
      cin._returnQuat = returnQuat.clone();
    } else {
      cin._returnQuat = null;
    }
    cin.targetFov = returnFov;
    cin.onReleaseDone = onDone;
  }

  function abortCinematicImmediate() {
    cin.active = false;
    cin.releasing = false;
    cin.barsTarget = 0;
    cin.barsValue = 0;
    cin.flashValue = 0;
    cin.orbitSpec = null;
    cin.onReleaseDone = null;
    hooks.onCinematicChange?.(false);
  }

  function triggerStoryFlash(strength = 0.85) {
    if (isShot) return;
    cin.flashValue = Math.max(cin.flashValue, THREE.MathUtils.clamp(strength, 0, 1));
  }

  function updateCinematicCamera(dt, t) {
    if (!cin.active) return;
    cin.elapsed += dt;
    const u = THREE.MathUtils.clamp(cin.elapsed / cin.duration, 0, 1);
    const ease = u * u * (3 - 2 * u);

    if (cin.releasing) {
      camera.position.lerpVectors(cin.startPos, cin.targetPos, ease);
      if (cin._returnQuat) {
        camera.quaternion.slerpQuaternions(cin.startQuat, cin._returnQuat, ease);
      }
      camera.fov = THREE.MathUtils.lerp(cin.startFov, cin.targetFov, ease);
      camera.updateProjectionMatrix();
      if (u >= 1) {
        cin.active = false;
        cin.releasing = false;
        const cb = cin.onReleaseDone;
        cin.onReleaseDone = null;
        hooks.onCinematicChange?.(false);
        cb?.();
      }
      return;
    }

    if (cin.orbitSpec && u >= 1) {
      const o = cin.orbitSpec;
      const ot = cin.elapsed - cin.duration;
      const ang = (o.startAngle ?? 0) + ot * (o.speed ?? 0.08);
      const r = o.radius ?? 14;
      camera.position.set(
        o.center.x + Math.sin(ang) * r,
        o.center.y + (o.height ?? 3.5) + Math.sin(ot * 0.35) * 0.35,
        o.center.z + Math.cos(ang) * r
      );
      camera.lookAt(o.look);
      return;
    }

    // Gentle living breathing drift during dialogue focus
    const breatheY = Math.sin(t * 0.85) * 0.04 * ease;
    const breatheX = Math.cos(t * 0.55) * 0.03 * ease;
    camera.position.lerpVectors(cin.startPos, cin.targetPos, ease);
    camera.position.x += breatheX;
    camera.position.y += breatheY;

    tmpMat.lookAt(camera.position, cin.lookTarget, tmpUp);
    tmpTargetQuat.setFromRotationMatrix(tmpMat);
    camera.quaternion.slerpQuaternions(cin.startQuat, tmpTargetQuat, ease);
    camera.fov = THREE.MathUtils.lerp(cin.startFov, cin.targetFov, ease);
    camera.updateProjectionMatrix();
  }

  function kindleSanctuary(sanctuaryId, nowSec, duration = 20.0) {
    kindledSanctuaries.set(sanctuaryId, nowSec + duration);
  }

  function update(dt, t) {
    if (isShot) return;
    syncSanctuaries();

    const player = hooks.getPlayer?.();
    const isPilgrim = Boolean(player && player.active && !player.petrified);
    const lanternBoost = player?.lanternRaised ? 1.0 : 0.0;
    const eclipseVal = ctx.registry?.gameplay?.eclipse ?? 0.0;

    beaconMat.uniforms.uTime.value = t;
    beaconMat.uniforms.uLanternRaised.value = THREE.MathUtils.lerp(
      beaconMat.uniforms.uLanternRaised.value,
      lanternBoost,
      Math.min(1, dt * 6)
    );
    beaconMat.uniforms.uEclipse.value = eclipseVal;
    sanctMat.uniforms.uTime.value = t;

    // Smooth cinematic letterbox bars & story flash decay
    cin.barsValue = THREE.MathUtils.lerp(cin.barsValue, cin.barsTarget, Math.min(1, dt * 4.5));
    if (cin.barsValue < 0.002 && cin.barsTarget === 0) cin.barsValue = 0;
    cin.flashValue = Math.max(0, cin.flashValue - dt * 0.72);

    // Update 3 Landing sanctuary aura domes
    if (sanctuariesSynced) {
      const list = ctx.registry?.stairs?.sanctuaries || [];
      let anyVisible = false;
      for (let i = 0; i < Math.min(3, list.length); i++) {
        const exp = kindledSanctuaries.get(list[i].id) || 0;
        const activeRem = Math.max(0, exp - t);
        const targetCharge = activeRem > 0 ? Math.min(1, activeRem / 4.0) : (isPilgrim ? 0.14 : 0.0);
        chargeData[i] = THREE.MathUtils.lerp(chargeData[i], targetCharge, Math.min(1, dt * 3.5));
        if (chargeData[i] > 0.01) anyVisible = true;
      }
      sanctIM.visible = isPilgrim && anyVisible;
      chargeAttr.needsUpdate = true;
    }

    // Hide beacons when not in first-person or during cinematics so views stay immaculate
    beaconIM.visible = isPilgrim && !cin.active;
    if (!isPilgrim || cin.active) {
      focusedAnchor = null;
      nearestHintAnchor = null;
      hooks.onFocusChange?.(null, null);
      return;
    }

    camera.getWorldPosition(tmpCamPos);
    camera.getWorldDirection(tmpCamDir);

    let best = null;
    let bestScore = -Infinity;
    let nearest = null;
    let nearestDist = Infinity;

    const revealRadius = 26 + lanternBoost * 24;

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const locked = typeof hooks.isAnchorUnlocked === 'function' ? !hooks.isAnchorUnlocked(a) : false;
      if (locked) {
        stateData[i * 4] = 0;
        continue;
      }

      tmpToAnchor.subVectors(a.beaconPos, tmpCamPos);
      const dist = tmpToAnchor.length();
      const invD = dist > 1e-4 ? 1 / dist : 0;
      const dot = (tmpToAnchor.x * tmpCamDir.x + tmpToAnchor.y * tmpCamDir.y + tmpToAnchor.z * tmpCamDir.z) * invD;

      const isVisited = visited.has(a.id);
      // Visibility fades gently by distance so far vistas stay 100% pure architecture
      const maxVisDist = a.kind === 'deity' ? 48 : revealRadius;
      const distFade = 1.0 - THREE.MathUtils.smoothstep(dist, 6.0, maxVisDist);
      const alpha = distFade * (isVisited ? (0.45 + 0.35 * lanternBoost) : 1.0);

      if (dist < nearestDist && !isVisited && dist < 85) {
        nearestDist = dist;
        nearest = a;
      }

      const effMaxDist = a.maxDist + lanternBoost * 2.2;
      const inRange = dist <= effMaxDist;
      const inCone = dot >= a.gazeDot || (dist < 2.6 && dot > 0.35);
      if (inRange && inCone) {
        const score = dot * 2.0 - (dist / effMaxDist) * 0.9 + (isVisited ? -0.15 : 0.25);
        if (score > bestScore) {
          bestScore = score;
          best = a;
        }
      }

      const targetFocus = best === a ? 1.0 : 0.0;
      a.focusBlend = THREE.MathUtils.lerp(a.focusBlend, targetFocus, Math.min(1, dt * 8));

      const o = i * 4;
      stateData[o]     = alpha;
      stateData[o + 1] = a.kindNum;
      stateData[o + 2] = isVisited ? 1.0 : 0.0;
      stateData[o + 3] = a.focusBlend;
    }

    // 10Hz lightweight occlusion guard on winning candidate (never stalls per-frame!)
    if (best) {
      const distBest = tmpCamPos.distanceTo(best.beaconPos);
      if (best.id !== lastOcclAnchorId || t - lastOcclCheckTime > 0.10) {
        lastOcclCheckTime = t;
        lastOcclAnchorId = best.id;
        lastOcclBlocked = isLineOfSightBlocked(tmpCamPos, best.beaconPos, distBest);
      }
      if (lastOcclBlocked) best = null;
    } else {
      lastOcclAnchorId = null;
      lastOcclBlocked = false;
    }

    // Re-set exact focusBlend for winning anchor
    for (let i = 0; i < anchors.length; i++) {
      stateData[i * 4 + 3] = anchors[i] === best ? Math.max(anchors[i].focusBlend, 0.85) : anchors[i].focusBlend * 0.5;
    }
    stateAttr.needsUpdate = true;

    focusedAnchor = best;
    nearestHintAnchor = nearest;
    hooks.onFocusChange?.(focusedAnchor, nearestHintAnchor);
  }

  function interact() {
    if (isShot || cin.active || !focusedAnchor) return false;
    camera.getWorldPosition(tmpCamPos);
    const dist = tmpCamPos.distanceTo(focusedAnchor.beaconPos);
    if (isLineOfSightBlocked(tmpCamPos, focusedAnchor.beaconPos, dist)) return false;
    visited.add(focusedAnchor.id);
    hooks.onInteract?.(focusedAnchor);
    return true;
  }

  function markVisited(id) {
    visited.add(id);
  }

  function dispose() {
    beaconGeo.dispose();
    beaconMat.dispose();
    sanctGeo.dispose();
    sanctMat.dispose();
  }

  return {
    group,
    setAnchors,
    update,
    interact,
    markVisited,
    kindleSanctuary,
    startCinematic,
    endCinematic,
    abortCinematicImmediate,
    updateCinematicCamera,
    triggerStoryFlash,
    dispose,
    get focusedAnchor() { return focusedAnchor; },
    get isCinematic() { return cin.active; },
    get barsValue() { return cin.barsValue; },
    get flashValue() { return cin.flashValue; },
    get visitedCount() { return visited.size; },
    get visitedIds() { return Array.from(visited); },
  };
}
