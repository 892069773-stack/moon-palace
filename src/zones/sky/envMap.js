// V3 Real-Scan Night-Sky HDRI + Aligned Moon Peak PMREM Environment Map (PLAN_V3 #135).
// Loads Poly Haven CC0 `/textures/pbr/night_sky.hdr` (dikhololo_night, 1K equirectangular HDR)
// via Three.js HDRLoader (zero deprecation warnings), cools stray warm ground pollution into
// our nocturnal obsidian-indigo palette, composites physically aligned HDR lunar specular peaks
// along `lightDir` & `visualDir` + subtle south-below white-marble courtyard bounce, and compiles
// into a single ~4 MB PMREM cubemap (disposing the source HDR buffer immediately).

import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { publicUrl } from '../../config/publicUrl.js';

async function loadRealNightHDR(THREE, url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 64) return null;
    const loader = new HDRLoader();
    loader.setDataType(THREE.FloatType);
    const parsed = loader.parse(buf);
    if (!parsed || !parsed.data || !parsed.width || !parsed.height) return null;
    return parsed; // { width, height, data: Float32Array, flipY: true }
  } catch {
    return null;
  }
}

export async function createNightEnvMap(THREE, renderer, lightDir, visualDir) {
  const lDir = lightDir.clone().normalize();
  const vDir = (visualDir || lightDir).clone().normalize();
  const dir = new THREE.Vector3();

  // Attempt to load real Poly Haven CC0 1K night-sky HDRI (silent fallback to procedural if missing)
  const parsedHdr = await loadRealNightHDR(THREE, publicUrl('/textures/pbr/night_sky.hdr'));

  const W = parsedHdr ? parsedHdr.width : 256;
  const H = parsedHdr ? parsedHdr.height : 128;
  const data = new Float32Array(W * H * 4);
  const src = parsedHdr ? parsedHdr.data : null;
  // HDRLoader returns top-to-bottom scanlines with flipY=true -> row 0 is zenith (+PI/2) when flipY=true!
  // We write our output DataTexture with flipY=false so row 0 = bottom (-PI/2), row H-1 = top (+PI/2).
  const srcFlipY = parsedHdr ? Boolean(parsedHdr.flipY) : false;

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H; // 0 = nadir (-PI/2), 1 = zenith (+PI/2)
    const phi = (v - 0.5) * Math.PI;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    const srcY = srcFlipY ? (H - 1 - y) : y;

    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const theta = (u - 0.5) * Math.PI * 2;
      dir.set(Math.cos(theta) * cosPhi, sinPhi, Math.sin(theta) * cosPhi);

      let r = 0, g = 0, b = 0;

      // 1) Real photographic CC0 night-sky HDRI base (starry sky variation, horizon atmospheric glow,
      //    and subtle real-world sky luminance structure for realistic reflections on tiles/bronze/water!)
      if (src) {
        const sIdx = (srcY * W + x) * 4;
        const sr = Math.min(src[sIdx], 12.0);
        const sg = Math.min(src[sIdx + 1], 12.0);
        const sb = Math.min(src[sIdx + 2], 12.0);
        // Extract real HDR luminance & cool into lunar silver-indigo (removes any warm earth/sodium bias)
        const lum = sr * 0.2126 + sg * 0.7152 + sb * 0.0722;
        if (sinPhi >= 0) {
          // Preserve photographic sky contrast & subtle star/horizon luminance breakup
          const hdrGain = 1.65;
          const coolR = (sr * 0.25 + lum * 0.75) * 0.72;
          const coolG = (sg * 0.35 + lum * 0.65) * 0.90;
          const coolB = (sb * 0.45 + lum * 0.55) * 1.38;
          const hT = Math.pow(sinPhi, 0.45);
          // Blend photographic HDR detail over our calibrated nocturnal zenith/horizon gradient
          r = coolR * hdrGain + (0.11 * (1 - hT) + 0.020 * hT);
          g = coolG * hdrGain + (0.18 * (1 - hT) + 0.040 * hT);
          b = coolB * hdrGain + (0.33 * (1 - hT) + 0.095 * hT);
        } else {
          // Ground hemisphere: dark obsidian ground + subtle south-below white-marble courtyard bounce
          const downT = Math.min(1, -sinPhi * 2.2);
          const southBounce = Math.pow(Math.max(0, dir.z), 1.6) * (1 - downT * 0.55);
          r = lum * 0.14 + 0.012 + 0.075 * southBounce;
          g = lum * 0.18 + 0.018 + 0.110 * southBounce;
          b = lum * 0.26 + 0.032 + 0.180 * southBounce;
        }
      } else {
        // Pure procedural fallback
        if (sinPhi >= 0) {
          const hT = Math.pow(sinPhi, 0.45);
          r = 0.14 * (1 - hT) + 0.025 * hT;
          g = 0.22 * (1 - hT) + 0.048 * hT;
          b = 0.38 * (1 - hT) + 0.110 * hT;
        } else {
          const downT = Math.min(1, -sinPhi * 2.2);
          const southBounce = Math.pow(Math.max(0, dir.z), 1.6) * (1 - downT * 0.55);
          r = 0.015 + 0.085 * southBounce;
          g = 0.022 + 0.120 * southBounce;
          b = 0.040 + 0.195 * southBounce;
        }
      }

      // 2) Physically aligned HDR moonlight specular highlight lobe along lightDir
      //    (drives razor-crisp glazed tile, wet basalt, bronze patina & marble reflections!)
      const dotL = Math.max(0, dir.dot(lDir));
      const moonKeySpec =
        Math.pow(dotL, 128.0) * 22.0 +
        Math.pow(dotL, 18.0) * 2.6 +
        Math.pow(dotL, 3.5) * 0.32;
      r += 0.86 * moonKeySpec;
      g += 0.92 * moonKeySpec;
      b += 1.08 * moonKeySpec;

      // 3) Secondary visual-moon horizon glow lobe (catches low grazing reflections on water & roof eaves)
      const dotV = Math.max(0, dir.dot(vDir));
      const visualGlow = Math.pow(dotV, 42.0) * 5.2 + Math.pow(dotV, 6.5) * 0.42;
      r += 0.78 * visualGlow;
      g += 0.88 * visualGlow;
      b += 1.06 * visualGlow;

      const idx = (y * W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.flipY = false;
  hdrTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(hdrTex);

  // Dispose intermediate equirectangular texture immediately so only the ~4 MB PMREM cubemap stays in VRAM
  hdrTex.dispose();
  pmrem.dispose();

  return envRT;
}
