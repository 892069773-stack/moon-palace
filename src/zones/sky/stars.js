// 28,000+ twinkling stars + Milky Way dense star band (1 GPU Points draw call).
// Stars sit behind the moon (r = 12500) so the moon cleanly occludes them.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStars(THREE, moonDir) {
  const COUNT = 28000;
  const RADIUS = 12500;
  const rng = mulberry32(20260915);

  const positions = new Float32Array(COUNT * 3);
  const colors = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const speeds = new Float32Array(COUNT);

  // Match Milky Way galactic plane from skyDome.js
  const galNormal = new THREE.Vector3(0.62, 0.36, -0.695).normalize();
  const galU = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), galNormal).normalize();
  const galV = new THREE.Vector3().crossVectors(galNormal, galU).normalize();

  const dir = new THREE.Vector3();
  const mDir = moonDir.clone().normalize();

  for (let i = 0; i < COUNT; i++) {
    const inMilkyWay = i >= 14500;
    if (!inMilkyWay) {
      // Uniform upper-hemisphere (+ slight below horizon) distribution
      const u = rng();
      const v = rng();
      const theta = u * Math.PI * 2;
      const y = -0.08 + 1.08 * v;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      dir.set(Math.cos(theta) * r, y, Math.sin(theta) * r).normalize();
    } else {
      // Concentrated Gaussian band along galactic plane
      const lon = rng() * Math.PI * 2;
      // Box-Muller Gaussian latitude
      const g = Math.sqrt(-2 * Math.log(Math.max(1e-5, rng()))) * Math.cos(2 * Math.PI * rng());
      const lat = g * 0.15;
      const cLat = Math.cos(lat);
      dir
        .copy(galU).multiplyScalar(Math.cos(lon) * cLat)
        .addScaledVector(galV, Math.sin(lon) * cLat)
        .addScaledVector(galNormal, Math.sin(lat))
        .normalize();
      if (dir.y < -0.05) dir.y = Math.abs(dir.y);
    }

    positions[i * 3] = dir.x * RADIUS;
    positions[i * 3 + 1] = dir.y * RADIUS;
    positions[i * 3 + 2] = dir.z * RADIUS;

    // Realistic astronomical magnitude hierarchy (#156):
    //   - ~140 prominent navigational anchor stars (first-magnitude beacons w/ Airy cross glint)
    //   - ~4,200 mid-tier constellation stars
    //   - ~23,600 faint dusty Milky Way & deep-field pinpoints (eliminates uniform regular look!)
    const mag = rng();
    const isAnchor = !inMilkyWay && mag > 0.9905;
    const isMedium = !isAnchor && mag > 0.84;
    const baseSize = isAnchor
      ? 3.3 + Math.pow(rng(), 1.6) * 2.1
      : isMedium
        ? 1.7 + Math.pow(rng(), 2.0) * 1.15
        : inMilkyWay
          ? 0.75 + Math.pow(mag, 3.6) * 1.15
          : 0.80 + Math.pow(mag, 3.8) * 1.25;
    sizes[i] = baseSize;

    // Realistic stellar blackbody spectrum tuned to nocturnal palette (B/A ice-blue, F silver, rare K pale gold)
    const tint = rng();
    let r = 0.78, g = 0.87, b = 1.0;
    if (tint < 0.34) {
      r = 0.62; g = 0.80; b = 1.08; // Hot B-type icy blue
    } else if (tint < 0.80) {
      r = 0.88; g = 0.93; b = 1.03; // Crisp A/F silver-white
    } else if (tint < 0.94) {
      r = 1.00; g = 0.95; b = 0.86; // Warm F/G pale champagne
    } else {
      r = 1.05; g = 0.84; b = 0.68; // Rare K-type pale amber-gold anchor star
    }

    // Steep true astronomical brightness curve (bright anchors stand out unmistakably over dusty field!)
    const lum = isAnchor
      ? 1.85 + rng() * 0.65
      : isMedium
        ? 0.88 + Math.pow(rng(), 1.35) * 0.55
        : (0.18 + Math.pow(mag, 2.6) * 0.56) * (inMilkyWay ? 0.78 : 0.92);
    // Slightly dim stars right beside the moon (additional shader suppression too)
    const moonDot = dir.dot(mDir);
    const glare = 1.0 - 0.85 * Math.pow(Math.max(0, moonDot), 18.0);

    colors[i * 3] = r * lum * glare;
    colors[i * 3 + 1] = g * lum * glare;
    colors[i * 3 + 2] = b * lum * glare;

    phases[i] = rng() * Math.PI * 2;
    speeds[i] = 0.6 + rng() * 2.8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uMoonDir: { value: mDir },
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

      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uMoonDir;

      varying vec3 vColor;
      varying float vBright;

      void main() {
        vec3 d = normalize(position);
        // Atmospheric scintillation (twinkle) stronger near horizon, gentler at zenith
        float horizonBoost = mix(1.0, 0.35, smoothstep(0.05, 0.6, d.y));
        float tw = 0.72 + 0.28 * sin(uTime * aSpeed + aPhase) * cos(uTime * aSpeed * 0.63 + aPhase * 1.7);
        float twinkle = mix(1.0, tw, 0.55 + 0.45 * horizonBoost);

        // Horizon extinction
        float ext = smoothstep(0.0, 0.16, d.y);
        // Glare fade near moon disc (radius ~6.2° => cos ~0.994)
        float mDot = dot(d, normalize(uMoonDir));
        float moonFade = 1.0 - smoothstep(0.955, 0.992, mDot);

        vColor = aColor * twinkle * ext * moonFade;
        vBright = step(2.8, aSize);

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aSize * uPixelRatio * (0.88 + 0.12 * twinkle), 1.0, 6.2);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      varying vec3 vColor;
      varying float vBright;

      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;

        // Razor-crisp circular Airy pinpoint (zero square sprite artifacts!)
        float radialFade = smoothstep(1.0, 0.15, r2);
        float core = exp(-r2 * 13.0) * radialFade;
        float spikes = (exp(-abs(p.x) * 16.0) * exp(-abs(p.y) * 4.5) +
                        exp(-abs(p.y) * 16.0) * exp(-abs(p.x) * 4.5)) * 0.28 * vBright * radialFade;
        float alpha = clamp(core + spikes, 0.0, 1.0);

        gl_FragColor = vec4(vColor * alpha, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'starfield';
  points.renderOrder = -90;
  points.frustumCulled = false;

  return {
    mesh: points,
    update(t, cameraPos) {
      uniforms.uTime.value = t;
      points.position.copy(cameraPos);
    },
  };
}
