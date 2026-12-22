// ============================================================================
//  src/zones/stairs/spindrift.js — V4 Wind-Skimming Moonlit Frost Spindrift
//  (owner: @stairs)
//  GPU vertex-animated ghostly silver-blue frost/snow spindrift ribbons drifting
//  diagonally across all 400 steps of 登月阶 (Ghost of Tsushima wind life!).
//  - Strictly 1 InstancedMesh draw call, castShadow=false, depthWrite=false
//  - Full logarithmic-depth support (`logdepthbuf_*`)
//  - Synced to eclipse factor (`setEclipseFactor(f)`) + distance/plateau culled
// ============================================================================
import * as THREE from 'three';
import { mulberry32 } from './profile.js';

export function buildStairSpindrift(profile) {
  const RIBBON_COUNT = 64;
  const rng = mulberry32(20260404);

  // Tapered multi-segment curved strip (local X = flow length [-0.5..+0.5], Z = cross width)
  const segX = 8;
  const segZ = 1;
  const geom = new THREE.PlaneGeometry(1.0, 1.0, segX, segZ);
  geom.rotateX(-Math.PI * 0.5);

  const posAttr = geom.getAttribute('position');
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i); // [-0.5, 0.5]
    const z = posAttr.getZ(i); // [-0.5, 0.5]
    // Feather width gracefully at both leading & trailing tips
    const u = x + 0.5;
    const taper = Math.sin(u * Math.PI);
    const archY = Math.sin(u * Math.PI) * 0.14;
    posAttr.setXYZ(i, x, archY, z * (0.25 + 0.75 * taper));
  }
  geom.computeVertexNormals();

  // Per-instance attributes for asynchronous wind sweep & organic wave curl
  const aPhase = new Float32Array(RIBBON_COUNT);
  const aSpeed = new Float32Array(RIBBON_COUNT);
  const aAmp = new Float32Array(RIBBON_COUNT);
  const aSpan = new Float32Array(RIBBON_COUNT);

  const uniforms = {
    uTime: { value: 0 },
    uEclipse: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aAmp;
      attribute float aSpan;
      uniform float uTime;
      varying vec2 vUv;
      varying float vLife;
      varying float vFade;

      void main() {
        vUv = uv;
        // Smooth cyclic downwind drift across the stair width (-X -> +X, angled slightly down-slope)
        float cyc = fract(aPhase + uTime * aSpeed);
        vLife = sin(cyc * 3.14159265);
        float drift = (cyc - 0.5) * aSpan;

        vec3 p = position;
        float u = uv.x;
        // Organic horizontal S-whirl + gentle vertical draft billowing just off stone risers
        float wave = sin(u * 6.28318 * 1.4 - uTime * (1.8 + aSpeed * 4.0) + aPhase * 12.0);
        float wave2 = cos(u * 6.28318 * 2.3 + uTime * 1.3 + aPhase * 7.0);
        p.x += drift;
        p.z += wave * aAmp + wave2 * aAmp * 0.35;
        p.y += (0.5 + 0.5 * wave) * (0.28 + aAmp * 0.25) + cyc * 0.35;

        vec4 wp = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;

        vec4 mvPosition = viewMatrix * wp;
        // Fade gently when extremely close to camera so ribbons never pop in front of the lens
        float camDist = length(mvPosition.xyz);
        vFade = smoothstep(5.0, 22.0, camDist) * (1.0 - smoothstep(420.0, 760.0, camDist));

        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform float uEclipse;
      varying vec2 vUv;
      varying float vLife;
      varying float vFade;

      void main() {
        #include <logdepthbuf_fragment>
        // Feathered elliptical core with wispy longitudinal streaks
        float along = sin(vUv.x * 3.14159265);
        float across = sin(vUv.y * 3.14159265);
        float wisp = 0.62 + 0.38 * sin(vUv.x * 18.0 - uTime * 2.6 + vUv.y * 5.0);
        float mask = pow(max(0.0, along), 1.35) * pow(max(0.0, across), 1.85) * wisp * vLife * vFade;

        if (mask < 0.004) discard;

        // Cold silver-blue moonlit frost spindrift -> eerie copper-ash veil during lunar eclipse
        vec3 moonCol = vec3(0.56, 0.70, 0.94);
        vec3 eclipseCol = vec3(0.76, 0.34, 0.22);
        vec3 col = mix(moonCol, eclipseCol, clamp(uEclipse, 0.0, 1.0));
        gl_FragColor = vec4(col * mask * 0.24, mask * 0.24);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geom, mat, RIBBON_COUNT);
  mesh.name = 'stairMoonlitSpindrift';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false; // Span covers entire stair axis; LOD handles visibility cleanly
  mesh.userData.patina = false;
  mesh.userData.skipPatina = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < RIBBON_COUNT; i++) {
    // Distribute from paifang foot (z = 124) all the way up to Moon Plaza edge (z = -300)
    const frac = i / (RIBBON_COUNT - 1);
    const z = 124.0 - frac * 424.0 + (rng() - 0.5) * 6.0;
    const surf = profile.surfaceAt(z);
    const baseY = profile.heightAt(0, z);
    const isFlight = surf.type === 'step';
    const slope = isFlight ? (surf.flight?.slope ?? profile.flightSlope) : 0.0;

    // Slight diagonal cross-wind yaw (-14°..+8° across the stair)
    const x = (rng() - 0.5) * 34.0;
    const hOff = 0.24 + rng() * 1.45;
    const len = 10.5 + rng() * 16.0;
    const width = 0.65 + rng() * 1.35;

    dummy.position.set(x, baseY + hOff, z);
    dummy.rotation.order = 'YXZ';
    dummy.rotation.set(slope * 0.85, -0.22 + (rng() - 0.5) * 0.24, (rng() - 0.5) * 0.08);
    dummy.scale.set(len, 1.0, width);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    aPhase[i] = rng();
    aSpeed[i] = 0.045 + rng() * 0.065;
    aAmp[i] = 0.14 + rng() * 0.28;
    aSpan[i] = 1.6 + rng() * 2.2;
  }
  mesh.instanceMatrix.needsUpdate = true;

  geom.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
  geom.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(aSpeed, 1));
  geom.setAttribute('aAmp', new THREE.InstancedBufferAttribute(aAmp, 1));
  geom.setAttribute('aSpan', new THREE.InstancedBufferAttribute(aSpan, 1));

  return {
    mesh,
    update(dt, t) {
      uniforms.uTime.value = typeof t === 'number' ? t : uniforms.uTime.value + (dt || 0.016);
    },
    setEclipseFactor(f) {
      uniforms.uEclipse.value = Math.max(0, Math.min(1, Number(f) || 0));
    },
    updateLOD(camera) {
      if (!camera) return;
      const p = camera.position;
      const inCityStreet = p.y < 18 && p.z > 242;
      mesh.visible = !inCityStreet && p.z >= -340 && p.z <= 820;
    },
  };
}
