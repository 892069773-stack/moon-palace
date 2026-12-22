// ============================================================================
//  src/systems/eclipse.js — 「月蚀 · 血月降临」 Dynamic Lunar Eclipse Spectacle
//  Owner: @story (V3 Photorealism Wave #141)
//
//  Smooth 2.5s transition between Full Moon (eclipse = 0) and Blood Moon
//  Totality (eclipse = 1):
//    - Shifts sky.moonLight, heroMoonLight, bounceLight, hemi, ambient & fog
//      from cold silver-blue into eerie dim crimson-copper blood moonlight
//    - Renders a sky-locked advancing Earth umbra + molten crimson Blood Moon
//      veil and ember eclipse corona aligned 1:1 over sky.moonMesh (0 draw calls
//      when eclipse === 0!)
//    - Calls ctx.post?.setEclipseFactor?.(f) & ctx.registry.deities?.setEclipse?.(f)
//    - Pauses Pilgrim Mode's 60s petrification timer during totality (f > 0.7)
//    - Supports E hotkey, minimal HUD pill, and ?eclipse=1 URL flag (default 0)
// ============================================================================
import * as THREE from 'three';

const TRANSITION_SECONDS = 2.5;

const ECLIPSE_MOON_COLOR = new THREE.Color(0xff5a36);
const ECLIPSE_HERO_COLOR = new THREE.Color(0xff643c);
const ECLIPSE_BOUNCE_COLOR = new THREE.Color(0x7c2c24);
const ECLIPSE_HEMI_SKY = new THREE.Color(0x280c14);
const ECLIPSE_HEMI_GROUND = new THREE.Color(0x050204);
const ECLIPSE_AMBIENT_COLOR = new THREE.Color(0x18060a);
const ECLIPSE_FOG_COLOR = new THREE.Color(0x0e0408);

function smoothstep01(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Sky-locked Blood Moon Umbra Veil & Crimson Eclipse Corona (strictly hidden
 * when eclipse <= 0.002 so Full Moon default incurs 0 draw calls & 0 pixel change).
 */
function buildBloodMoonOverlay(world) {
  const visualDir = (world.moon.visualDir || world.moon.dir).clone().normalize();
  const distance = world.moon.distance;
  const radius = world.moon.radius;

  const overlayGroup = new THREE.Group();
  overlayGroup.name = 'lunar_eclipse_overlay';
  overlayGroup.visible = false;

  // 1) Advancing Earth Umbra & Crimson-Copper Blood Moon veil tightly hugging sky.moonMesh
  const veilGeo = new THREE.SphereGeometry(radius * 1.006, 64, 48);
  const veilUniforms = {
    uEclipse: { value: 0 },
    uTime: { value: 0 },
  };
  const veilMat = new THREE.ShaderMaterial({
    uniforms: veilUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uEclipse;
      uniform float uTime;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        #include <logdepthbuf_fragment>
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float limbEdge = smoothstep(0.0, 0.14, ndotv);

        // Curved Earth umbra sweeps diagonally from lower-left across the lunar face as uEclipse 0 -> 1
        vec2 discXY = vLocalPos.xy;
        vec2 umbraCenter = mix(vec2(-1.65, -1.35), vec2(0.18, 0.12), uEclipse);
        float umbraRadius = mix(0.95, 1.85, uEclipse);
        float dUmbra = length(discXY - umbraCenter);
        float umbraMask = smoothstep(umbraRadius + 0.28, umbraRadius - 0.22, dUmbra) * smoothstep(0.0, 0.15, uEclipse);

        // Fiery Rayleigh-scattered copper-orange penumbra edge kissing the shadow boundary
        float penumbraEdge = exp(-pow((dUmbra - umbraRadius) / 0.22, 2.0)) * smoothstep(0.02, 0.20, uEclipse) * (1.0 - smoothstep(0.82, 1.0, uEclipse) * 0.65);

        // Blood Moon totality palette: dark velvety crimson core -> molten copper-scarlet limb
        float rimGlow = pow(1.0 - ndotv, 2.4) * limbEdge;
        vec3 bloodCore = vec3(0.32, 0.045, 0.028);
        vec3 bloodMid  = vec3(0.76, 0.145, 0.055);
        vec3 fieryRim  = vec3(1.25, 0.36, 0.11);

        vec3 col = mix(bloodCore, bloodMid, smoothstep(0.15, 0.85, 1.0 - ndotv * 0.55));
        col += fieryRim * (rimGlow * 0.82 + penumbraEdge * 0.72);
        // Subtle slow atmospheric shimmer along the blood-red limb
        col *= 0.96 + 0.04 * sin(uTime * 0.9 + discXY.x * 5.0);

        float alpha = clamp((umbraMask * 0.84 + penumbraEdge * 0.35) * limbEdge, 0.0, 0.90);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.name = 'bloodMoonVeil';
  veilMesh.frustumCulled = false;
  veilMesh.renderOrder = -10;
  overlayGroup.add(veilMesh);

  // 2) Additive crimson-copper eclipse corona billboard directly behind the moon disc
  const coronaSize = radius * 7.8;
  const coronaGeo = new THREE.PlaneGeometry(coronaSize, coronaSize);
  const coronaUniforms = {
    uEclipse: { value: 0 },
    uTime: { value: 0 },
  };
  const coronaMat = new THREE.ShaderMaterial({
    uniforms: coronaUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uEclipse;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float discR = 0.256;
        float d = max(r - discR * 0.96, 0.0);
        float inner = exp(-d * 16.0) * 0.58;
        float mid   = exp(-d * 5.2)  * 0.24;
        float outer = exp(-d * 2.0)  * 0.08;
        float ang = atan(p.y, p.x);
        float shimmer = 0.92 + 0.08 * sin(ang * 5.0 + uTime * 0.25) * cos(ang * 3.0 - uTime * 0.18);
        float edgeMask = smoothstep(1.0, 0.52, r);

        vec3 col =
          vec3(1.10, 0.32, 0.12) * inner +
          vec3(0.68, 0.14, 0.07) * mid +
          vec3(0.32, 0.06, 0.05) * outer;
        col *= shimmer * edgeMask * uEclipse;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.name = 'bloodMoonCorona';
  coronaMesh.frustumCulled = false;
  coronaMesh.renderOrder = -19;
  overlayGroup.add(coronaMesh);

  const tmpLook = new THREE.Vector3();
  const coronaDist = distance + radius * 0.52;

  return {
    overlayGroup,
    update(eclipse, t, camera, moonMesh) {
      const active = eclipse > 0.002;
      overlayGroup.visible = active;
      if (!active) return;

      veilUniforms.uEclipse.value = eclipse;
      veilUniforms.uTime.value = t;
      coronaUniforms.uEclipse.value = eclipse;
      coronaUniforms.uTime.value = t;

      if (moonMesh) {
        veilMesh.position.copy(moonMesh.position);
        veilMesh.quaternion.copy(moonMesh.quaternion);
      } else {
        veilMesh.position.copy(camera.position).addScaledVector(visualDir, distance);
        tmpLook.copy(veilMesh.position).addScaledVector(visualDir, -1000);
        veilMesh.lookAt(tmpLook);
        veilMesh.rotateZ(0.22);
      }
      coronaMesh.position.copy(camera.position).addScaledVector(visualDir, coronaDist);
      coronaMesh.quaternion.copy(camera.quaternion);
    },
  };
}

export function createEclipseController(ctx, hud) {
  const { scene, camera, world } = ctx;
  const overlay = buildBloodMoonOverlay(world);

  let target = 0;   // 0 = Full Moon, 1 = Blood Moon Eclipse
  let rawT = 0;     // linear transition progress [0..1]
  let factor = 0;   // smoothed cubic factor [0..1]
  let lastApplied = -1;

  // Lazily captured baseline scene light & fog state (preserves @env's exact calibration!)
  let baseline = null;

  function captureBaseline() {
    if (baseline) return baseline;
    const sky = ctx.registry?.sky || {};
    const moonLight = sky.moonLight || scene.getObjectByName('moonLight') || null;
    const heroMoonLight = sky.heroMoonLight || scene.getObjectByName('heroMoonLight') || null;
    const bounceLight = scene.getObjectByName('courtyardBounceFill') || null;
    const hemi = scene.getObjectByName('nightHemi') || null;
    const ambient = scene.getObjectByName('nightAmbient') || null;

    if (!moonLight && !heroMoonLight) return null;

    baseline = {
      moonLight,
      moonColor: moonLight ? moonLight.color.clone() : new THREE.Color(0xdfe8ff),
      moonIntensity: moonLight ? moonLight.intensity : 1.5,

      heroMoonLight,
      heroColor: heroMoonLight ? heroMoonLight.color.clone() : new THREE.Color(0xe4ecff),
      heroIntensity: heroMoonLight ? heroMoonLight.intensity : 1.1,

      bounceLight,
      bounceColor: bounceLight ? bounceLight.color.clone() : new THREE.Color(0x567ab4),
      bounceIntensity: bounceLight ? bounceLight.intensity : 0.44,

      hemi,
      hemiSky: hemi ? hemi.color.clone() : new THREE.Color(0x203258),
      hemiGround: hemi ? hemi.groundColor.clone() : new THREE.Color(0x03050a),
      hemiIntensity: hemi ? hemi.intensity : 0.20,

      ambient,
      ambientColor: ambient ? ambient.color.clone() : new THREE.Color(0x0a1020),
      ambientIntensity: ambient ? ambient.intensity : 0.04,

      fogColor: scene.fog ? scene.fog.color.clone() : new THREE.Color(world.palette.fog),
      envIntensity: typeof scene.environmentIntensity === 'number' ? scene.environmentIntensity : 0.52,
    };
    return baseline;
  }

  function applyVisuals(f) {
    const base = captureBaseline();
    if (base) {
      if (base.moonLight) {
        base.moonLight.color.copy(base.moonColor).lerp(ECLIPSE_MOON_COLOR, f);
        base.moonLight.intensity = THREE.MathUtils.lerp(base.moonIntensity, base.moonIntensity * 0.62, f);
      }
      if (base.heroMoonLight) {
        base.heroMoonLight.color.copy(base.heroColor).lerp(ECLIPSE_HERO_COLOR, f);
        base.heroMoonLight.intensity = THREE.MathUtils.lerp(base.heroIntensity, base.heroIntensity * 0.58, f);
      }
      if (base.bounceLight) {
        base.bounceLight.color.copy(base.bounceColor).lerp(ECLIPSE_BOUNCE_COLOR, f);
        base.bounceLight.intensity = THREE.MathUtils.lerp(base.bounceIntensity, base.bounceIntensity * 0.65, f);
      }
      if (base.hemi) {
        base.hemi.color.copy(base.hemiSky).lerp(ECLIPSE_HEMI_SKY, f);
        base.hemi.groundColor.copy(base.hemiGround).lerp(ECLIPSE_HEMI_GROUND, f);
        base.hemi.intensity = THREE.MathUtils.lerp(base.hemiIntensity, base.hemiIntensity * 0.80, f);
      }
      if (base.ambient) {
        base.ambient.color.copy(base.ambientColor).lerp(ECLIPSE_AMBIENT_COLOR, f);
        base.ambient.intensity = THREE.MathUtils.lerp(base.ambientIntensity, base.ambientIntensity * 0.85, f);
      }
      if (scene.fog) {
        scene.fog.color.copy(base.fogColor).lerp(ECLIPSE_FOG_COLOR, f);
      }
      if (typeof scene.environmentIntensity === 'number') {
        scene.environmentIntensity = THREE.MathUtils.lerp(base.envIntensity, base.envIntensity * 0.68, f);
      }
    }

    // Drive @env's native skyDome + procedural crater/maria Blood Moon + corona when present
    const sky = ctx.registry?.sky;
    if (typeof sky?.setEclipseFactor === 'function') {
      sky.setEclipseFactor(f);
    } else if (sky?.moonMesh?.material?.uniforms?.uEclipse) {
      sky.moonMesh.material.uniforms.uEclipse.value = f;
    }

    // Notify scene-wide patina GI (@plaza), post volumetric moon-shafts (@plaza), & deities (@story)
    ctx.patina?.setPatinaEclipse?.(f);
    ctx.post?.setEclipseFactor?.(f);
    ctx.registry?.deities?.setEclipse?.(f);
    lastApplied = f;
  }

  function setEclipse(nextTarget, instant = false) {
    const clamped = nextTarget ? 1 : 0;
    const changed = clamped !== target;
    target = clamped;
    if (instant) {
      rawT = target;
      factor = target;
      applyVisuals(factor);
    }
    hud?.setEclipse?.(target === 1, !instant && changed);
    if (changed && !instant) {
      ctx.registry?.audio?.triggerBell?.(target === 1 ? 0.58 : 0.36);
    }
  }

  function toggle() {
    setEclipse(target === 1 ? 0 : 1, false);
  }

  function update(dt, t) {
    if (rawT !== target) {
      const step = Math.min(0.1, Math.max(0.001, dt)) / TRANSITION_SECONDS;
      if (rawT < target) rawT = Math.min(target, rawT + step);
      else rawT = Math.max(target, rawT - step);
      factor = smoothstep01(rawT);
      applyVisuals(factor);
    } else if (factor > 0 && lastApplied !== factor) {
      applyVisuals(factor);
    }

    // Only show fallback blood-moon overlay when sky.setEclipseFactor isn't available;
    // when @env's native sky.setEclipseFactor exists, keep overlay hidden (0 overdraw, crisp maria!).
    const hasNativeSkyEclipse = typeof ctx.registry?.sky?.setEclipseFactor === 'function';
    overlay.update(hasNativeSkyEclipse ? 0 : factor, t, camera, ctx.registry?.sky?.moonMesh || null);
  }

  return {
    group: overlay.overlayGroup,
    toggle,
    setEclipse,
    update,
    get factor() { return factor; },
    get target() { return target; },
    get isTotality() { return factor > 0.7; },
  };
}
