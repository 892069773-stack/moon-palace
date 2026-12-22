// Night sky dome: vertical deep-indigo gradient, Milky Way silver band,
// moon atmospheric Mie glow, and delicate 22° ice-crystal moon halo (月晕).

export function createSkyDome(THREE, moonDir) {
  const geo = new THREE.SphereGeometry(14500, 64, 36);

  const uniforms = {
    uMoonDir: { value: moonDir.clone().normalize() },
    uTime: { value: 0 },
    uEclipse: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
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

      uniform vec3 uMoonDir;
      uniform float uTime;
      uniform float uEclipse;
      varying vec3 vDir;

      // Fast 3D value noise for Milky Way dust lanes & subtle high airglow
      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float vnoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);
        float nxy0 = mix(nx00, nx10, f.y);
        float nxy1 = mix(nx01, nx11, f.y);
        return mix(nxy0, nxy1, f.z);
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.07 + vec3(13.1, 7.7, 5.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        vec3 mDir = normalize(uMoonDir);
        float elev = d.y;

        // 1) Base nocturnal gradient: true abyssal black-blue zenith -> deep indigo -> misty horizon
        //    (V4.5 eclipse stays deep obsidian-indigo away from the moon so red glow localizes tightly!)
        vec3 colZenith  = mix(vec3(0.003, 0.005, 0.014), vec3(0.004, 0.003, 0.010), uEclipse);
        vec3 colMid     = mix(vec3(0.009, 0.017, 0.042), vec3(0.012, 0.006, 0.018), uEclipse);
        vec3 colHorizon = mix(vec3(0.028, 0.052, 0.102), vec3(0.024, 0.010, 0.022), uEclipse);
        vec3 colNadir   = mix(vec3(0.008, 0.014, 0.028), vec3(0.008, 0.004, 0.010), uEclipse);

        float hUp = clamp(elev, 0.0, 1.0);
        vec3 sky = mix(colHorizon, colMid, pow(hUp, 0.38));
        sky = mix(sky, colZenith, smoothstep(0.16, 0.80, hUp));
        if (elev < 0.0) {
          sky = mix(colHorizon, colNadir, smoothstep(0.0, -0.25, elev));
        }

        // Subtle northern horizon cold glow behind palace
        float northGlow = pow(max(0.0, -d.z), 2.4) * exp(-abs(elev - 0.04) * 8.5);
        sky += vec3(0.018, 0.032, 0.062) * northGlow;

        // 2) Faint Milky Way (银河) sweeping diagonally across the high sky
        // Galactic plane normal tilted so it arcs gracefully across upper-right sky
        vec3 galNormal = normalize(vec3(0.62, 0.36, -0.695));
        float galDist = abs(dot(d, galNormal));
        float galBand = exp(-galDist * galDist * 26.0);
        float galCore = exp(-galDist * galDist * 110.0);

        float moonCos = clamp(dot(d, mDir), -1.0, 1.0);
        float moonAngle = acos(moonCos);
        // Suppress Milky Way right inside the bright moon glare
        float glareSuppress = smoothstep(0.18, 0.55, moonAngle);
        float horizonFade = smoothstep(0.02, 0.25, elev);

        // Early-out 3D fbm noise when outside Milky Way band or below horizon (cuts skyDome ALU ~15x!)
        float galWeight = (galBand * 0.55 + galCore * 0.45) * glareSuppress * horizonFade;
        if (galWeight > 0.006) {
          float mwNoise = fbm3(d * 5.2 + vec3(1.4, -0.8, 2.1));
          float dustRift = fbm3(d * 11.0 + vec3(5.2, 2.3, -1.7));
          float dustMask = smoothstep(0.38, 0.68, dustRift);
          vec3 mwColor = mix(vec3(0.045, 0.075, 0.135), vec3(0.095, 0.135, 0.215), mwNoise);
          float mwStrength = galWeight * (0.45 + 0.75 * mwNoise) * (1.0 - 0.52 * dustMask);
          sky += mwColor * mwStrength * 0.42;
        }

        // 3) Restrained atmospheric moon glow (Mie forward scatter — tight blazing crimson around disc
        //    on eclipse while outer sky stays deep dark nocturnal obsidian -> zero uniform red wash!)
        float tightGlow = exp(-moonAngle * 6.8);
        float midGlow   = exp(-moonAngle * 3.0);
        float wideGlow  = exp(-moonAngle * 1.15);
        vec3 glowTightCol = mix(vec3(0.15, 0.24, 0.40), vec3(0.38, 0.095, 0.045), uEclipse);
        vec3 glowMidCol   = mix(vec3(0.058, 0.096, 0.185), vec3(0.145, 0.036, 0.024), uEclipse);
        vec3 glowWideCol  = mix(vec3(0.018, 0.034, 0.068), vec3(0.032, 0.009, 0.014), uEclipse);
        sky += glowTightCol * tightGlow * 0.34;
        sky += glowMidCol   * midGlow   * 0.17;
        sky += glowWideCol  * wideGlow  * 0.11;

        // 4) V4 Organic Broken 22-degree lunar ice-crystal halo (月晕 — #156):
        //    Truly broken wispy ice-cirrus arcs (clear gaps dipping near 0, glowing upper tangent &
        //    asymmetric side arcs) — ZERO geometric 360-degree circle!
        float haloHorizon = smoothstep(0.03, 0.26, elev);
        if (abs(moonAngle - 0.384) < 0.11 && haloHorizon > 0.002) {
          vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), mDir));
          vec3 mUp = cross(mDir, mRight);
          vec3 local = vec3(dot(d, mRight), dot(d, mUp), dot(d, mDir));
          vec2 localDir = normalize(local.xy + vec2(1e-5));
          float azim = atan(localDir.y, localDir.x);

          // Organic cirrus distortion warps radius & breaks the halo cleanly into drifting wisps
          float warpN = fbm3(d * 3.8 + vec3(uTime * 0.004, 1.7, -0.9)) - 0.5;
          float cirrusCloud = fbm3(d * 5.6 + vec3(-uTime * 0.005, 3.1, 2.4));
          float cirrusFine  = fbm3(d * 11.5 + vec3(uTime * 0.007, -1.8, 4.2));
          float r22 = 0.384 + warpN * 0.028;
          float delta22 = moonAngle - r22;
          float width22 = (delta22 < 0.0 ? 0.013 : 0.038) * (0.70 + 0.85 * cirrusCloud);
          float ring22 = exp(-(delta22 * delta22) / (2.0 * width22 * width22));

          // Strong azimuthal cirrus gating opens genuine dark gaps along the ring!
          float azimWave = 0.5 + 0.5 * sin(azim * 2.0 - 0.65) * cos(azim * 3.0 + 1.15);
          float cirrusGate = smoothstep(0.35, 0.78, cirrusCloud * 0.72 + cirrusFine * 0.28);
          float upperArc = pow(max(0.0, localDir.y), 2.8) * (0.45 + 0.55 * cirrusCloud) * 0.72;
          float parhelia = pow(abs(localDir.x), 3.6) * smoothstep(-0.15, 0.35, localDir.y) * smoothstep(0.32, 0.75, cirrusCloud) * 0.38;
          float ringStrength = (cirrusGate * (0.12 + 0.88 * azimWave) * 0.62 + upperArc + parhelia) * ring22;

          vec3 haloIce = mix(vec3(0.42, 0.55, 0.74), vec3(0.22, 0.40, 0.74), smoothstep(-0.015, 0.036, delta22));
          vec3 haloTint = mix(haloIce, vec3(0.55, 0.16, 0.09), uEclipse);
          sky += haloTint * ringStrength * 0.052 * haloHorizon * (1.0 - 0.30 * uEclipse);

          // Delicate upper tangent ice shimmer crowning the organic broken halo
          float topArc = exp(-pow(delta22 - 0.008, 2.0) / 0.00055) * pow(max(0.0, localDir.y), 6.5);
          sky += mix(vec3(0.38, 0.54, 0.82), vec3(0.48, 0.14, 0.08), uEclipse) * topArc * (0.35 + 0.65 * cirrusCloud) * 0.044 * haloHorizon;
        }

        // Subtle atmospheric horizon haze band blending into valley mist
        float mistBand = exp(-abs(elev) * 15.0);
        vec3 horizonMistCol = mix(vec3(0.034, 0.060, 0.114), vec3(0.024, 0.009, 0.018), uEclipse);
        sky = mix(sky, horizonMistCol, mistBand * 0.34);

        // Interleaved gradient noise dither (+/- 1.25/255) eliminates 8-bit sky/corona banding in moon.png!
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        sky += vec3(dither * (2.5 / 255.0));

        gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyDome';
  // Render AFTER all opaque geometry (city, terrain, cliffs, palace, moon) so depth buffer rejects occluded sky pixels!
  mesh.renderOrder = 100;
  mesh.frustumCulled = false;

  return {
    mesh,
    setEclipse(f) {
      uniforms.uEclipse.value = Math.max(0, Math.min(1, Number(f) || 0));
    },
    update(t, cameraPos) {
      uniforms.uTime.value = t;
      mesh.position.copy(cameraPos);
    },
  };
}
