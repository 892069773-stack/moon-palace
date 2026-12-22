// Subtle drifting nocturnal valley mist pooling in the twin chasms & outer valley basin.
// Resolves R3-P1-02: heavily attenuated & darkened over the city core (x∈[-420,420], z∈[140,760])
// so east & west halves of 晦城 read cohesively dark with warm amber seams in ?view=stairsMid.

export function createValleyMist(THREE, visualMoonDir) {
  const group = new THREE.Group();
  group.name = 'valleyMist';

  const mDir = visualMoonDir.clone().normalize();
  const uniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: mDir },
  };

  const makeLayer = (yHeight, scale, opacity, speedSign) => {
    const geo = new THREE.PlaneGeometry(2400, 1800, 1, 1);
    geo.rotateX(-Math.PI * 0.5);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uTime: uniforms.uTime,
        uMoonDir: uniforms.uMoonDir,
        uScale: { value: scale },
        uOpacity: { value: opacity },
        uSpeed: { value: speedSign },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>

        uniform float uTime;
        uniform vec3 uMoonDir;
        uniform float uScale;
        uniform float uOpacity;
        uniform float uSpeed;

        varying vec3 vWorldPos;
        varying vec2 vUv;

        float mHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float mNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
            mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float mFbm(vec2 p) {
          float v = 0.0, a = 0.5;
          mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            v += a * mNoise(p);
            p = r * p * 2.03 + vec2(7.3, 11.1);
            a *= 0.5;
          }
          return v * 1.14;
        }

        void main() {
          vec2 uv = vWorldPos.xz * uScale + vec2(uTime * 0.011 * uSpeed, uTime * 0.004);
          float w = mFbm(uv * 0.7 + vec2(2.3, 1.1));
          float n = mFbm(uv + vec2(w * 1.0, -w * 0.65));
          float cloud = smoothstep(0.38, 0.82, n);

          vec2 edge = vUv * 2.0 - 1.0;
          float radial = smoothstep(1.0, 0.30, length(edge));

          // Keep street & pilgrim views completely clear
          float camDist = length(vWorldPos - cameraPosition);
          float nearFade = smoothstep(45.0, 200.0, camDist);
          float elevFade = smoothstep(-2.0, 30.0, abs(cameraPosition.y - vWorldPos.y));

          // Attenuate strongly over the interior of 晦城 so city roofs stay dark & crisp in stairsMid (R3-P1-02)
          vec2 cityRel = abs(vWorldPos.xz - vec2(0.0, 450.0)) - vec2(400.0, 310.0);
          float cityDist = length(max(cityRel, vec2(0.0))) + min(max(cityRel.x, cityRel.y), 0.0);
          float cityMask = mix(0.28, 1.0, smoothstep(-60.0, 140.0, cityDist));

          // Slightly thinner right at the stair forecourt opening
          float gateClear = smoothstep(25.0, 150.0, length(vWorldPos.xz - vec2(0.0, 135.0)));

          float a = cloud * radial * nearFade * (0.25 + 0.75 * elevFade) * cityMask * (0.45 + 0.55 * gateClear) * uOpacity;
          if (a < 0.003) discard;

          vec3 vDir = normalize(vWorldPos - cameraPosition);
          float mGlow = pow(max(dot(vDir, normalize(uMoonDir)), 0.0), 4.5);
          // Deep hushed nocturnal indigo mist (never bright washed grey!)
          vec3 col = mix(vec3(0.024, 0.044, 0.088), vec3(0.115, 0.175, 0.295), mGlow * 0.60 + cloud * 0.20);

          gl_FragColor = vec4(col, a);
          #include <logdepthbuf_fragment>
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yHeight, 340);
    mesh.renderOrder = 5;
    return mesh;
  };

  group.add(
    makeLayer(14, 0.0022, 0.16, 1.0),
    makeLayer(32, 0.0015, 0.11, -0.7)
  );

  return {
    group,
    update(t) {
      uniforms.uTime.value = t;
    },
  };
}
