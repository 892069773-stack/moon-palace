// V4 Layered Diagonal Parallax High-Altitude Altostratus & Cirrus Wisps (#156).
// Replaces uniform horizontal bands with two angled counter-drifting cloud strata creating real
// sky depth in front of the moon (radius 5400: inside moon 6000, outside far mountains <=4400).

export function createClouds(THREE, moonDir) {
  const group = new THREE.Group();
  group.name = 'cloudBands';

  const geo = new THREE.SphereGeometry(5400, 64, 32, 0, Math.PI * 2, 0.04, Math.PI * 0.48);

  const uniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: moonDir.clone().normalize() },
    uEclipse: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      uniform float uTime;
      uniform vec3 uMoonDir;
      uniform float uEclipse;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbmCloud3(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.84, 0.54, -0.54, 0.84);
        for (int i = 0; i < 3; i++) {
          v += a * noise2(p);
          p = rot * p * 2.08 + vec2(11.3, 7.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.03) discard;

        // 3-altitude curved sky plane projection -> genuine parallax depth between lower altostratus,
        // mid cirrus wisps, and high-altitude silver-indigo feathered cirrus veils (#221)!
        vec2 uvHigh   = d.xz / (d.y + 0.34);
        vec2 uvLow    = d.xz / (d.y + 0.21);
        vec2 uvCirrus = d.xz / (d.y + 0.56);

        // Asymmetric diagonal rotation matrices (-26 deg mid, +22 deg low, -38 deg upper feathered veils)
        // Eliminates any horizontal haze stripe beneath the moon in hero.png & moon.png!
        mat2 rotHigh   = mat2(0.8988, -0.4384,  0.4384, 0.8988);
        mat2 rotLow    = mat2(0.9272,  0.3746, -0.3746, 0.9272);
        mat2 rotCirrus = mat2(0.7880, -0.6157,  0.6157, 0.7880);

        vec2 pHigh   = (rotHigh   * uvHigh)   * vec2(0.72, 2.05) + vec2(uTime * 0.011, uTime * 0.004);
        vec2 pLow    = (rotLow    * uvLow)    * vec2(0.54, 1.35) + vec2(uTime * 0.0055, -uTime * 0.0022) + vec2(4.7, -3.1);
        vec2 pCirrus = (rotCirrus * uvCirrus) * vec2(0.78, 3.80) + vec2(uTime * 0.014, uTime * 0.006) + vec2(-5.4, 2.4);

        // Domain-warped organic filaments (breaks any regular streak look)
        float wHigh   = noise2(pHigh * 0.85 + vec2(2.1, -1.4));
        float wLow    = noise2(pLow * 0.70 + vec2(-3.2, 2.5));
        float wCirrus = noise2(pCirrus * 0.55 + vec2(3.9, 1.8));
        float fHigh   = fbmCloud3(pHigh   + vec2(wHigh * 1.15, -wHigh * 0.65));
        float fLow    = fbmCloud3(pLow    + vec2(wLow * 1.35,   wLow * 0.72));
        // Feathered mares'-tail cirrus veil with fine translucent combed filaments
        float fCirrus = fbmCloud3(pCirrus + vec2(wCirrus * 2.05, -wCirrus * 0.65));
        float cFiber  = fbmCloud3(pCirrus * vec2(1.65, 2.95) + vec2(-wCirrus * 1.1, fCirrus * 1.65));

        // Patchy envelopes open deep star-filled pockets between sweeping wispy cloud veils
        float envHigh   = smoothstep(0.28, 0.76, noise2(uvHigh * 0.38 + vec2(1.4, 2.2)));
        float envLow    = smoothstep(0.32, 0.80, noise2(uvLow * 0.28 - vec2(2.6, 0.9)));
        float envCirrus = smoothstep(0.22, 0.72, noise2(uvCirrus * 0.42 + vec2(-1.6, 3.2)));

        float dHigh   = smoothstep(0.39, 0.74, fHigh) * (0.38 + 0.62 * envHigh);
        float dLow    = smoothstep(0.43, 0.80, fLow) * (0.32 + 0.68 * envLow) * 0.64;
        // Delicate high-altitude silver-indigo cirrus veil sweeping gracefully across upper sky (d.y > 0.18)
        float upperSkyMask = smoothstep(0.14, 0.30, d.y) * (1.0 - smoothstep(0.72, 0.99, d.y));
        float cirrusComb = smoothstep(0.36, 0.72, fCirrus) * (0.48 + 0.52 * smoothstep(0.30, 0.72, cFiber));
        float dCirrus = cirrusComb * (0.36 + 0.64 * envCirrus) * upperSkyMask * 0.78;

        float baseDensity = clamp(dHigh + dLow * (1.0 - dHigh * 0.42), 0.0, 1.0);
        float horizonFade = smoothstep(0.07, 0.27, d.y);
        float zenithFade  = 1.0 - smoothstep(0.60, 0.99, d.y);
        baseDensity *= horizonFade * (0.48 + 0.52 * zenithFade);

        float density = clamp(baseDensity + dCirrus * (1.0 - baseDensity * 0.48), 0.0, 1.0);
        if (density < 0.004) discard;

        // Moon forward scattering, 22-deg lunar halo catch on feathered cirrus, & disc protection!
        vec3 mDir = normalize(uMoonDir);
        float mDot = clamp(dot(d, mDir), -1.0, 1.0);
        float mPos = max(mDot, 0.0);
        float moonAngle = acos(mDot);
        float discProtect = 1.0 - 0.68 * smoothstep(0.986, 0.996, mPos);
        float silverEdge  = pow(mPos, 11.0);
        float silverCore  = pow(mPos, 44.0);
        float wideScatter = pow(mPos, 3.2);
        // Subtle translucent ice-crystal shimmer where upper cirrus veils graze the 22° halo (~0.384 rad)
        float haloCatch   = exp(-pow((moonAngle - 0.384) / 0.19, 2.0)) * 0.85 + pow(mPos, 4.2) * 0.55;

        float thinness = exp(-density * 2.1);

        vec3 darkCloud  = mix(vec3(0.012, 0.022, 0.048), vec3(0.016, 0.008, 0.016), uEclipse);
        vec3 litCloud   = mix(vec3(0.15, 0.23, 0.40),    vec3(0.13, 0.038, 0.034),  uEclipse);
        vec3 silverRim  = mix(vec3(0.84, 0.94, 1.12),    vec3(0.58, 0.17, 0.10),    uEclipse);
        vec3 cirrusVeil = mix(vec3(0.40, 0.56, 0.88),    vec3(0.38, 0.11, 0.075),   uEclipse);

        // Separate high wispy cirrus scatter from slightly deeper lower altostratus tone for depth
        float layerMix = clamp(dHigh / max(dHigh + dLow, 1e-4), 0.0, 1.0);
        vec3 col = mix(darkCloud * 0.85, litCloud, wideScatter * (0.64 + 0.24 * layerMix) + thinness * 0.22);
        col += silverRim * (silverEdge * (0.34 + 0.66 * thinness) + silverCore * 0.68 * thinness) * (0.72 + 0.28 * layerMix);

        // Layer delicate silver-indigo feathered cirrus sheen softly catching the lunar halo
        float cirrusW = clamp(dCirrus / max(density, 1e-4), 0.0, 1.0);
        vec3 cirrusCol = mix(darkCloud * 1.30, cirrusVeil, clamp(0.34 + haloCatch * 0.66, 0.0, 1.0));
        col = mix(col, cirrusCol + silverRim * haloCatch * 0.24 * thinness, cirrusW * 0.84);

        // Interleaved gradient noise dither (+/- 0.8/255) guarantees zero 8-bit banding on gossamer veils!
        float cDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        col = max(col + vec3(cDither * (1.6 / 255.0)), vec3(0.0));

        float alpha = clamp((baseDensity * 0.62 + dCirrus * 0.52) * discProtect, 0.0, 0.70);
        gl_FragColor = vec4(col, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'cloudCanopy';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  return {
    group,
    setEclipse(f) {
      uniforms.uEclipse.value = Math.max(0, Math.min(1, Number(f) || 0));
    },
    update(t, cameraPos) {
      uniforms.uTime.value = t;
      dome.position.copy(cameraPos);
    },
  };
}
