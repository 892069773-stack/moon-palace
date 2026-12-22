// Layered distant mountain silhouettes in Song/Tang ink-wash depth (水墨远山).
// 4 smooth, sweeping concentric mountain ranges (1750m -> 4350m, inside cloud dome 5400m).
// Pure atmospheric depth gradation from ink-charcoal near ranges to misty horizon slate.

import { ridged2D, fbm2D } from './noise.js';

export function createFarMountainRanges(THREE, visualMoonDir) {
  const group = new THREE.Group();
  group.name = 'farMountainRanges';

  const mDir = visualMoonDir.clone().normalize();
  const eclipseUniform = { value: 0 };

  // Progressive atmospheric perspective: darker crisp near range -> softer misty distant ranges
  const layers = [
    { radius: 1750, baseY: -50, peakH: 340, seed: 2.3,  ink: 0x091122, mist: 0x152544, freq: 1.85 },
    { radius: 2500, baseY: -60, peakH: 480, seed: 13.7, ink: 0x0e1a32, mist: 0x1e335a, freq: 1.55 },
    { radius: 3350, baseY: -70, peakH: 630, seed: 29.1, ink: 0x152645, mist: 0x284372, freq: 1.30 },
    { radius: 4300, baseY: -90, peakH: 790, seed: 47.5, ink: 0x1d3258, mist: 0x335388, freq: 1.10 },
  ];

  layers.forEach((cfg, idx) => {
    // High angular resolution (420 segs) with crisp Song-painting serrated micro-crags (R3-P2-01)
    const segs = 420;
    const rows = 8;
    const positions = new Float32Array((segs + 1) * (rows + 1) * 3);
    const ridgeFactor = new Float32Array((segs + 1) * (rows + 1));

    let p = 0, rIdx = 0;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const ang = u * Math.PI * 2;
        const dirX = Math.sin(ang);
        const dirZ = -Math.cos(ang); // ang=0 is due North (-Z, behind palace)

        // Open a poetic mountain valley saddle directly behind the palace & moon
        const northAlign = Math.max(0, -dirZ);
        const palaceNotch = 1.0 - 0.58 * Math.pow(northAlign, 12.0);

        const nx = dirX * cfg.freq + cfg.seed;
        const nz = dirZ * cfg.freq - cfg.seed * 0.65;
        // Blend broad rolling massifs + sharp ridged crests + serrated telephoto micro-crags
        const broad = fbm2D(nx, nz, 4);
        const crest = ridged2D(nx * 1.45 + 3.7, nz * 1.45 - 2.1, 4);
        const fine = ridged2D(nx * 4.4 + 8.1, nz * 4.4 + 1.4, 3);
        const silhouette = broad * 0.48 + crest * 0.36 + fine * 0.16;

        const peakY = cfg.baseY + (0.20 + 0.80 * Math.pow(silhouette, 1.15)) * cfg.peakH * palaceNotch;
        const radJitter = cfg.radius * (0.96 + 0.08 * broad);
        const y = cfg.baseY + (peakY - cfg.baseY) * v;

        positions[p++] = dirX * radJitter;
        positions[p++] = y;
        positions[p++] = dirZ * radJitter - 200;
        ridgeFactor[rIdx++] = v;
      }
    }

    const indices = new Uint32Array(segs * rows * 6);
    let k = 0;
    const stride = segs + 1;
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices[k++] = a;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = d;
        indices[k++] = c;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aRidge', new THREE.BufferAttribute(ridgeFactor, 1));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    // Single-sided FrontSide (inward-facing winding) halves far-range overdraw (4 rings instead of 8!)
    const mat = new THREE.ShaderMaterial({
      side: THREE.FrontSide,
      fog: false,
      uniforms: {
        uInkColor: { value: new THREE.Color(cfg.ink) },
        uMistColor: { value: new THREE.Color(cfg.mist) },
        uMoonDir: { value: mDir },
        uLayerT: { value: idx / (layers.length - 1) },
        uEclipse: eclipseUniform,
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aRidge;
        varying float vRidge;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vRidge = aRidge;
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

        uniform vec3 uInkColor;
        uniform vec3 uMistColor;
        uniform vec3 uMoonDir;
        uniform float uLayerT;
        uniform float uEclipse;

        varying float vRidge;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        void main() {
          vec3 viewDir = normalize(vWorldPos - cameraPosition);
          vec3 N = normalize(vWorldNormal);
          vec3 mDir = normalize(uMoonDir);

          // Pure Song-dynasty ink-wash (水墨) layered atmospheric perspective:
          // Deep quiet ink silhouette near summit, smoothly dissolving into cool valley mist at base.
          // V4.5 Eclipse distance red-falloff (#172): distant ranges stay dark obsidian-plum silhouettes
          // with crimson scatter localized strictly to the lunar veil behind the Blood Moon!
          float eclFarAtten = uEclipse * (1.0 - 0.52 * uLayerT);
          vec3 inkCol  = mix(uInkColor,  vec3(0.015 + 0.014 * uLayerT, 0.007 + 0.006 * uLayerT, 0.014 + 0.012 * uLayerT), uEclipse);
          vec3 mistCol = mix(uMistColor, vec3(0.044 + 0.028 * uLayerT, 0.015 + 0.010 * uLayerT, 0.024 + 0.016 * uLayerT), eclFarAtten);
          float baseMist = smoothstep(0.78, 0.0, vRidge) * smoothstep(420.0, -30.0, vWorldPos.y);
          float ndl = max(dot(N, mDir), 0.0);
          vec3 col = mix(inkCol * (0.88 + 0.24 * ndl), mistCol, baseMist * (0.72 + 0.22 * uLayerT));

          // Atmospheric moon-scatter veil behind ridges aligned with the moon (localized crimson on eclipse!)
          float moonVeil = pow(max(dot(viewDir, mDir), 0.0), 6.0) * (0.16 + 0.36 * uLayerT);
          vec3 veilCol = mix(vec3(0.22, 0.34, 0.56), vec3(0.26, 0.068, 0.052), uEclipse);
          col = mix(col, veilCol, moonVeil * 0.44);

          // Progressive distance aerial perspective separating every mountain band (cool dark plum on eclipse!)
          vec3 hazeCol = mix(vec3(0.048, 0.082, 0.148), vec3(0.036, 0.014, 0.026), uEclipse);
          col = mix(col, hazeCol, uLayerT * 0.28);

          gl_FragColor = vec4(col, 1.0);
          #include <logdepthbuf_fragment>
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `farRange_${idx}`;
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  return {
    group,
    setEclipse(f) {
      eclipseUniform.value = Math.max(0, Math.min(1, Number(f) || 0));
    },
  };
}
