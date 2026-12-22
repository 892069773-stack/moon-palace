// Drifting silver osmanthus (桂花) motes — GPU-wrapped Points volume around camera.
// Falls gently downward from the moon direction with delicate 4-petal glint shapes.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createOsmanthusMotes(THREE, moonDir) {
  const COUNT = 2200;
  const BOX = new THREE.Vector3(160, 100, 160);
  const rng = mulberry32(884217);

  const offsets = new Float32Array(COUNT * 3);
  const seeds = new Float32Array(COUNT * 4); // size, speed, phase, isBlossom

  for (let i = 0; i < COUNT; i++) {
    offsets[i * 3] = rng() * BOX.x;
    offsets[i * 3 + 1] = rng() * BOX.y;
    offsets[i * 3 + 2] = rng() * BOX.z;

    seeds[i * 4] = 1.6 + Math.pow(rng(), 2.2) * 4.2;     // size
    seeds[i * 4 + 1] = 0.55 + rng() * 0.9;               // fall speed multiplier
    seeds[i * 4 + 2] = rng() * Math.PI * 2;              // phase
    seeds[i * 4 + 3] = rng() > 0.55 ? 1.0 : 0.0;         // 1 = 4-petal osmanthus silhouette, 0 = fine silver dust mote
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  // Drift direction: falling slowly downward & away from the moon
  const drift = moonDir.clone().normalize().multiplyScalar(-1);
  drift.y = -Math.abs(drift.y) * 1.15 - 0.35;
  drift.normalize().multiplyScalar(2.4); // ~2.4 m/s gentle snowfall pace

  const uniforms = {
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uDrift: { value: drift },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>

      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      uniform vec3 uDrift;
      uniform float uPixelRatio;

      varying float vAlpha;
      varying float vSpin;
      varying float vBlossom;
      varying float vGlint;

      void main() {
        float size = aSeed.x;
        float speed = aSeed.y;
        float phase = aSeed.z;
        vBlossom = aSeed.w;

        // World-wrapping position around camera
        vec3 base = position + uDrift * (uTime * speed);
        // Gentle lateral breeze flutter
        base.x += sin(uTime * 0.45 * speed + phase) * 2.8;
        base.z += cos(uTime * 0.38 * speed + phase * 1.3) * 2.4;

        vec3 rel = mod(base - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 worldPos = uCamPos + rel;

        // Fade softly at box boundary AND very close to camera lens
        vec3 edgeDist = (uBox * 0.5 - abs(rel)) / (uBox * 0.16);
        float boxFade = clamp(min(edgeDist.x, min(edgeDist.y, edgeDist.z)), 0.0, 1.0);
        float camDist = length(rel);
        float nearFade = smoothstep(6.0, 22.0, camDist);

        // Occasional silver moonlight catch / shimmer as petals tumble
        float tumble = sin(uTime * 1.8 * speed + phase * 2.1);
        vGlint = 0.60 + 0.50 * pow(max(0.0, tumble), 4.0);
        vAlpha = boxFade * nearFade * (0.20 + 0.26 * vBlossom);
        vSpin = uTime * (0.6 + 0.5 * speed) + phase;

        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float projSize = (size * 85.0 * uPixelRatio) / max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(projSize, 1.0, 7.5);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      varying float vAlpha;
      varying float vSpin;
      varying float vBlossom;
      varying float vGlint;

      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Rotate sprite for gentle tumbling petal feel
        float c = cos(vSpin), s = sin(vSpin);
        vec2 q = mat2(c, -s, s, c) * p;

        // 4-petal osmanthus silhouette (桂花四瓣) vs soft silver dust orb
        float ang = atan(q.y, q.x);
        float petalR = 0.52 + 0.36 * abs(cos(ang * 2.0));
        float petalMask = smoothstep(petalR, petalR * 0.35, r);
        float dustMask = exp(-r * r * 5.2);

        float shape = mix(dustMask, petalMask, vBlossom);
        float a = shape * vAlpha;
        if (a < 0.005) discard;

        // Pale moonlight silver with faint icy-pearl osmanthus glint
        vec3 col = mix(vec3(0.68, 0.80, 1.0), vec3(0.95, 0.98, 1.08), vGlint * 0.5) * vGlint;
        gl_FragColor = vec4(col * a, a);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'osmanthusMotes';
  points.frustumCulled = false;
  points.renderOrder = 20;

  return {
    mesh: points,
    update(t, cameraPos) {
      uniforms.uTime.value = t;
      uniforms.uCamPos.value.copy(cameraPos);
    },
  };
}
