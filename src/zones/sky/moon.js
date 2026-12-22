// Colossal procedural full moon with artistic Near-Side maria (月海), multi-scale
// craters, bright Tycho-like ejecta rays, limb darkening, and layered soft corona.

export function createMoon(THREE, moonCfg, initialCamPos) {
  const group = new THREE.Group();
  group.name = 'moonGroup';

  const visualDir = (moonCfg.visualDir || moonCfg.dir).clone().normalize();
  const distance = moonCfg.distance;
  const radius = moonCfg.radius;
  const moonPos = (initialCamPos ? initialCamPos.clone() : new THREE.Vector3()).addScaledVector(visualDir, distance);

  // 1) High-res sphere for the moon disc with procedural crater/maria shader
  const moonGeo = new THREE.SphereGeometry(radius, 96, 64);

  const moonUniforms = {
    uMoonPos: { value: moonPos.clone() },
    uLightDir: { value: new THREE.Vector3(-0.32, 0.25, 0.91).normalize() }, // subtle grazing relief on face
    uTime: { value: 0 },
    uEclipse: { value: 0 },
  };

  const moonMat = new THREE.ShaderMaterial({
    uniforms: moonUniforms,
    fog: false,
    depthWrite: true,
    depthTest: true,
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
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      uniform float uTime;
      uniform float uEclipse;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // 3D hash & gradient/value noise
      vec3 hash33(vec3 p) {
        p = vec3(
          dot(p, vec3(127.1, 311.7, 74.7)),
          dot(p, vec3(269.5, 183.3, 246.1)),
          dot(p, vec3(113.5, 271.9, 124.6))
        );
        return fract(sin(p) * 43758.5453123);
      }

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float vnoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i + vec3(0,0,0));
        float n100 = hash31(i + vec3(1,0,0));
        float n010 = hash31(i + vec3(0,1,0));
        float n110 = hash31(i + vec3(1,1,0));
        float n001 = hash31(i + vec3(0,0,1));
        float n101 = hash31(i + vec3(1,0,1));
        float n011 = hash31(i + vec3(0,1,1));
        float n111 = hash31(i + vec3(1,1,1));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * vnoise(p);
          p = p * 2.05 + vec3(17.3, 9.1, 11.7);
          a *= 0.5;
        }
        return v;
      }

      // Procedural impact crater layer via 3D cellular Voronoi
      // returns vec2(craterHeight, ejectaBright)
      vec2 craterLayer(vec3 p, float scale, float depthAmp) {
        vec3 sp = p * scale;
        vec3 ip = floor(sp);
        vec3 fp = fract(sp);

        float minD = 8.0;
        float cellRand = 0.0;
        for (int z = -1; z <= 1; z++) {
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec3 nb = vec3(float(x), float(y), float(z));
              vec3 rnd = hash33(ip + nb);
              vec3 pt = nb + 0.15 + 0.70 * rnd;
              float d = length(pt - fp);
              if (d < minD) {
                minD = d;
                cellRand = rnd.x;
              }
            }
          }
        }

        // Only some cells hold prominent craters
        float craterAct = smoothstep(0.28, 0.42, cellRand);
        float r = mix(0.22, 0.44, fract(cellRand * 19.37));
        float x = minD / r;

        // Bowl depression + raised crater rim + gentle outer ejecta skirt
        float bowl = smoothstep(0.0, 0.88, x);
        float depress = -(1.0 - bowl * bowl) * 0.72;
        float rim = exp(-pow((x - 0.96) / 0.18, 2.0)) * 0.42;
        float peak = exp(-pow(x / 0.14, 2.0)) * 0.16 * step(0.68, cellRand);
        float h = (depress + rim + peak) * craterAct * depthAmp;

        float ejecta = exp(-pow((x - 1.05) / 0.35, 2.0)) * craterAct * smoothstep(0.55, 0.95, cellRand);
        return vec2(h, ejecta);
      }

      // Artistic lunar maria (inspired by real Near Side: Imbrium, Serenitatis, Tranquillitatis, Procellarum, Crisium)
      float mariaField(vec3 q) {
        // Domain-warp sphere coords for irregular basalt basin shorelines
        vec3 warp = vec3(
          fbm(q * 3.1 + vec3(2.1, 0.4, 1.2)),
          fbm(q * 3.1 + vec3(5.3, 3.7, -2.4)),
          fbm(q * 3.1 + vec3(-1.8, 4.9, 3.3))
        ) - 0.5;
        vec3 p = normalize(q + warp * 0.24);

        float m = 0.0;
        // Mare Imbrium (upper-left)
        m = max(m, smoothstep(0.52, 0.18, length(p - normalize(vec3(-0.34, 0.36, 0.87)))));
        // Oceanus Procellarum (left sprawling dark sea)
        m = max(m, smoothstep(0.62, 0.22, length(p - normalize(vec3(-0.56, 0.06, 0.82)))) * 0.92);
        // Mare Serenitatis (upper-center-right)
        m = max(m, smoothstep(0.36, 0.12, length(p - normalize(vec3(0.18, 0.34, 0.92)))) * 0.95);
        // Mare Tranquillitatis (right-mid)
        m = max(m, smoothstep(0.42, 0.14, length(p - normalize(vec3(0.42, 0.12, 0.90)))) * 0.95);
        // Mare Fecunditatis & Nectaris (lower-right)
        m = max(m, smoothstep(0.32, 0.10, length(p - normalize(vec3(0.48, -0.18, 0.86)))) * 0.80);
        // Mare Nubium (lower-left-center)
        m = max(m, smoothstep(0.38, 0.14, length(p - normalize(vec3(-0.24, -0.26, 0.93)))) * 0.72);
        // Mare Crisium (isolated oval near east limb)
        m = max(m, smoothstep(0.20, 0.07, length(p - normalize(vec3(0.72, 0.26, 0.64)))) * 0.90);
        // Mare Frigoris (far north narrow band)
        m = max(m, smoothstep(0.25, 0.08, length(p - normalize(vec3(-0.08, 0.62, 0.78)))) * 0.68);

        // Fine shoreline breakup
        float detail = fbm(p * 11.0);
        return clamp(m * (0.76 + 0.42 * detail) - 0.08, 0.0, 1.0);
      }

      // Tycho-style bright southern crater with radial rays
      float tychoRays(vec3 p) {
        vec3 center = normalize(vec3(-0.14, -0.58, 0.80));
        float dist = length(p - center);
        vec3 tangent = p - center * dot(p, center);
        float ang = atan(tangent.y, tangent.x);
        float rayNoise =
          0.5 + 0.5 * sin(ang * 9.0 + 1.2) * cos(ang * 5.0 - 0.7)
          + 0.35 * sin(ang * 23.0 + fbm(p * 8.0) * 3.0);
        float rays = pow(clamp(rayNoise, 0.0, 1.0), 3.2) * exp(-dist * 2.4) * smoothstep(0.03, 0.10, dist);
        float core = exp(-pow(dist / 0.055, 2.0)) * 0.65;
        return clamp(rays * 0.55 + core, 0.0, 0.85);
      }

      void main() {
        vec3 p = normalize(vLocalPos);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);

        // Compute maria mask (dark ancient basalt seas vs bright anorthosite highlands)
        float maria = mariaField(p);

        // Multi-scale craters (stronger in bright highlands, sparser in smoother maria)
        float highlandFactor = 1.0 - 0.55 * maria;
        vec2 cLarge  = craterLayer(p, 4.5, 0.55 * highlandFactor);
        vec2 cMed    = craterLayer(p, 11.5, 0.38 * highlandFactor);
        vec2 cSmall  = craterLayer(p, 26.0, 0.22);
        float micro  = fbm(p * 42.0) - 0.5;

        float elev = cLarge.x + cMed.x + cSmall.x + micro * 0.16;
        float ejecta = (cLarge.y * 0.65 + cMed.y * 0.45 + cSmall.y * 0.25) * highlandFactor;
        float rays = tychoRays(p);

        // Screen-space derivatives for crisp crater rim relief shading
        vec3 dPdx = dFdx(vWorldPos);
        vec3 dPdy = dFdy(vWorldPos);
        float dHdx = dFdx(elev);
        float dHdy = dFdy(elev);
        vec3 r1 = cross(dPdy, N);
        vec3 r2 = cross(N, dPdx);
        float det = dot(dPdx, r1);
        vec3 surfGrad = sign(det) * (dHdx * r1 + dHdy * r2);
        vec3 bumpedN = normalize(abs(det) * N - surfGrad * 0.18);

        // Subtle directional relief so craters read tactile even on a full moon
        vec3 reliefLight = normalize(viewDir + vec3(-0.38, 0.28, 0.08));
        float relief = 0.70 + 0.42 * clamp(dot(bumpedN, reliefLight), 0.0, 1.0);

        // Lunar surface albedo: crisp silver-blue highlands vs dramatic dark basalt maria
        vec3 colHighland = vec3(0.95, 0.98, 1.04);
        vec3 colMaria    = vec3(0.26, 0.32, 0.44);
        vec3 colMariaDeep= vec3(0.17, 0.21, 0.32);

        float mariaVar = fbm(p * 7.5 + vec3(4.0));
        vec3 mariaCol = mix(colMariaDeep, colMaria, mariaVar);
        vec3 albedo = mix(colHighland, mariaCol, maria);

        // Bright ejecta rims, highland dust, and Tycho rays
        albedo += vec3(0.18, 0.21, 0.26) * ejecta;
        albedo += vec3(0.24, 0.27, 0.32) * rays;
        // Crisp darker crater floors & bright walls
        albedo *= 0.90 + 0.26 * clamp(elev * 1.6, -0.5, 0.5);

        // Crisp optical limb darkening (tighter outermost edge so moon bloom stays razor sharp!)
        float ndotv = clamp(dot(N, viewDir), 0.0, 1.0);
        float limbDark = mix(0.50, 1.0, pow(ndotv, 0.46));
        float limbEdgeSoft = smoothstep(0.0, 0.055, ndotv);

        // Final HDR luminance tuned for ACES + UnrealBloomPass:
        // Dark maria (~0.25-0.52) stay deeply legible, bright highlands (~1.05-1.22) kiss bloom cleanly
        vec3 color = albedo * relief * limbDark * 1.06;

        // Subtle icy atmospheric scattering rim along the outermost limb
        float rimGlow = pow(1.0 - ndotv, 4.2) * limbEdgeSoft;
        color += mix(vec3(0.22, 0.36, 0.62), vec3(0.75, 0.16, 0.05), uEclipse) * rimGlow * (0.24 + 0.36 * uEclipse);

        // Blood-moon lunar eclipse (月蚀 · 血月降临): Earth umbra shadow sweeps across disc with deep copper-crimson scatter
        if (uEclipse > 0.001) {
          float umbra = smoothstep(-0.35, 0.85, p.x * 0.7 + p.y * 0.55 + (1.0 - uEclipse) * 1.35);
          vec3 bloodTint = vec3(0.88, 0.18, 0.07) * (0.48 + 0.52 * umbra) + vec3(0.18, 0.02, 0.01) * (1.0 - umbra);
          color = mix(color, color * bloodTint * 1.25, uEclipse);
        }

        // Crisp anti-aliased limb edge
        color *= mix(0.82, 1.0, limbEdgeSoft);

        gl_FragColor = vec4(color, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'moonDisc';
  moonMesh.position.copy(moonPos);
  // Orient local +Z face of the sphere straight back along -visualDir so maria stay
  // rock-steady regardless of camera motion.
  moonMesh.lookAt(moonPos.clone().addScaledVector(visualDir, -1000));
  // Slight poetic roll so maria compose beautifully above the palace
  moonMesh.rotateZ(0.22);
  moonMesh.frustumCulled = false;
  group.add(moonMesh);

  // 2) Soft additive atmospheric corona billboard right behind the moon disc
  const haloSize = radius * 7.5;
  const haloGeo = new THREE.PlaneGeometry(haloSize, haloSize);
  const haloUniforms = {
    uTime: { value: 0 },
    uEclipse: { value: 0 },
  };
  const haloMat = new THREE.ShaderMaterial({
    uniforms: haloUniforms,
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
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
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
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Moon disc sits at r ≈ 1 / 3.75 ≈ 0.267 — keep corona strictly outside disc limb
        float discR = 0.267;
        float d = max(r - discR * 0.98, 0.0);

        // Refined, restrained nocturnal lunar corona (preserves abyssal night sky!)
        float inner = exp(-d * 18.0) * 0.36;
        float mid   = exp(-d * 5.8)  * 0.14;
        float outer = exp(-d * 2.2)  * 0.04;

        // Subtle organic atmospheric corona irregularity + IGN dither (zero banding in moon.png!)
        float ang = atan(p.y, p.x);
        float shimmer = 0.90 + 0.10 * sin(ang * 5.0 + uTime * 0.14) * cos(ang * 3.0 - uTime * 0.09);
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;

        // Smooth fade to zero before quad boundary
        float edgeMask = smoothstep(1.0, 0.48, r);

        vec3 colFull =
          vec3(0.76, 0.86, 1.02) * inner +
          vec3(0.34, 0.50, 0.80) * mid +
          vec3(0.14, 0.24, 0.46) * outer;
        vec3 colBlood =
          vec3(0.95, 0.26, 0.11) * inner +
          vec3(0.55, 0.11, 0.05) * mid +
          vec3(0.22, 0.04, 0.03) * outer;
        vec3 col = mix(colFull, colBlood, uEclipse);

        col = max(col * shimmer * edgeMask + vec3(dither * (2.2 / 255.0)) * edgeMask, vec3(0.0));
        gl_FragColor = vec4(col, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.name = 'moonCorona';
  // Slightly behind moon disc along visualDir (sky-locked to camera)
  const haloDist = distance + radius * 0.65;
  haloMesh.position.copy(initialCamPos ? initialCamPos : new THREE.Vector3()).addScaledVector(visualDir, haloDist);
  haloMesh.renderOrder = -20;
  haloMesh.frustumCulled = false;
  group.add(haloMesh);

  return {
    group,
    moonMesh,
    setEclipse(f) {
      const v = Math.max(0, Math.min(1, Number(f) || 0));
      moonUniforms.uEclipse.value = v;
      haloUniforms.uEclipse.value = v;
    },
    update(t, camera) {
      moonUniforms.uTime.value = t;
      haloUniforms.uTime.value = t;
      // Sky-lock moon disc & corona to camera at infinity along visualDir
      moonMesh.position.copy(camera.position).addScaledVector(visualDir, distance);
      moonUniforms.uMoonPos.value.copy(moonMesh.position);
      haloMesh.position.copy(camera.position).addScaledVector(visualDir, haloDist);
      // Keep corona billboard cleanly facing the camera
      haloMesh.quaternion.copy(camera.quaternion);
    },
  };
}
