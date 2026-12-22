// ============================================================================
//  src/characters/deities.js — 月之女神 (Moon Goddess) & 月神 (Moon God)
//  Owner: @story
//
//  Round 2 AAA sculpture & lighting pass (addresses #26 & R1-P1-05):
//  - Moon Goddess: defined human Tang silhouette (shoulders/neck/waist/arms
//    holding the 披帛 ribbon, slender pleated column gown — not a cone),
//    readable porcelain face & crescent crown, real 3D shading with low
//    self-illumination and directional moon-side rim + 1 PointLight key.
//  - Moon God: monumental seated figure (~6.4m on ~9.2m stele throne), majestic
//    冕冠 crown & 玉旒 veil, carved ring-holed celadon-jade 玉璧 (emissive <=0.2),
//    and analytical key-light shading from the 玉璧 illuminating god + throne
//    relief inside the dark hall (0 extra PointLights).
//  - Silent Tripo GLB swap preserving ribbon FX & breathing aura.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tryLoadGLB, loadZoneAsset } from '../systems/models.js';
import { publicUrl } from '../config/publicUrl.js';

// ----------------------------------------------------------------------------
// Procedural Textures (silk, porcelain face, carved celadon jade, throne stone)
// ----------------------------------------------------------------------------
function createSilkTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = w; colCanvas.height = h;
  const c = colCanvas.getContext('2d');

  // Crisp pure white silk bodice shading subtly to pale silver-ice blue toward hem
  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#fbfdff');
  grad.addColorStop(0.48, '#f0f5fc');
  grad.addColorStop(0.84, '#d9e7f8');
  grad.addColorStop(1.0, '#c2d7f0');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);

  // Fine woven silk sheen threads
  c.strokeStyle = 'rgba(255,255,255,0.18)';
  c.lineWidth = 1;
  for (let y = 0; y < h; y += 3) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
  }
  c.strokeStyle = 'rgba(130,165,210,0.09)';
  for (let x = 0; x < w; x += 4) {
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
  }

  // Subtle Tang cloud-scroll brocade border near hem
  c.strokeStyle = 'rgba(255,255,255,0.58)';
  c.lineWidth = 2.0;
  for (let row = 0; row < 2; row++) {
    const baseY = h * (0.86 + row * 0.055);
    c.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const wave = Math.sin((x / w) * Math.PI * 16 + row * 1.4) * 6.0
                 + Math.cos((x / w) * Math.PI * 32) * 2.0;
      if (x === 0) c.moveTo(x, baseY + wave);
      else c.lineTo(x, baseY + wave);
    }
    c.stroke();
  }

  // Fine vertical silk-pleat bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256; bumpCanvas.height = 256;
  const b = bumpCanvas.getContext('2d');
  b.fillStyle = '#808080';
  b.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const v = 120 + Math.round(Math.sin(x * 0.45) * 18);
    b.fillStyle = `rgb(${v},${v},${v})`;
    b.fillRect(x, 0, 1, 256);
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 3);

  // Gossamer feathered edge-alpha texture for translucent outer sleeves & pooling veil
  // Eliminates sharp vertical dark clip seams on her outer cloak (R5-P1-03)!
  const aCanvas = document.createElement('canvas');
  aCanvas.width = 256; aCanvas.height = 256;
  const ag = aCanvas.getContext('2d');
  const aImg = ag.createImageData(256, 256);
  for (let py = 0; py < 256; py++) {
    const v = py / 255; // ribbon width coordinate (0..1)
    const edgeV = Math.min(1, v / 0.18) * Math.min(1, (1 - v) / 0.18);
    const smoothV = edgeV * edgeV * (3 - 2 * edgeV);
    for (let px = 0; px < 256; px++) {
      const u = px / 255; // ribbon length coordinate (0..1)
      const tipU = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / 0.14);
      const smoothU = tipU * tipU * (3 - 2 * tipU);
      const a = Math.round(smoothV * smoothU * 255);
      const idx = (py * 256 + px) * 4;
      aImg.data[idx] = aImg.data[idx + 1] = aImg.data[idx + 2] = a;
      aImg.data[idx + 3] = 255;
    }
  }
  ag.putImageData(aImg, 0, 0);
  const gauzeAlphaMap = new THREE.CanvasTexture(aCanvas);

  return { map, bumpMap, gauzeAlphaMap };
}

// Serene porcelain Tang celestial face texture mapped onto SphereGeometry UV
// Note: SphereGeometry seam u=0.5 faces -X, u=0.75 faces -Z (our local forward!).
function createPorcelainFaceTexture() {
  const w = 512, h = 256;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');

  // Luminous pale porcelain base
  g.fillStyle = '#eef3fa';
  g.fillRect(0, 0, w, h);

  // Subtle cool cheek/temple shading around face center (u = 0.75 -> x = 384, v = 0.5 -> y = 128)
  const cx = w * 0.75;
  const cy = h * 0.50;

  // Soft cheekbone moonlight highlight
  const faceGlow = g.createRadialGradient(cx, cy - 4, 4, cx, cy, 52);
  faceGlow.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  faceGlow.addColorStop(0.65, 'rgba(225, 236, 250, 0.12)');
  faceGlow.addColorStop(1.0, 'rgba(180, 198, 224, 0.28)');
  g.fillStyle = faceGlow;
  g.fillRect(cx - 70, cy - 60, 140, 120);

  // Delicate Tang willow-leaf eyebrows (远山眉) & serene downcast eyes
  // Wider classical spacing & crisp noble contrast so features read in ?view=goddess
  g.strokeStyle = 'rgba(26, 36, 58, 0.82)';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + s * 8, cy - 19);
    g.quadraticCurveTo(cx + s * 22, cy - 26, cx + s * 36, cy - 17);
    g.stroke();
  }

  for (const s of [-1, 1]) {
    const sock = g.createRadialGradient(cx + s * 20, cy - 6, 1, cx + s * 20, cy - 6, 13);
    sock.addColorStop(0, 'rgba(118, 142, 178, 0.34)');
    sock.addColorStop(1, 'rgba(118, 142, 178, 0)');
    g.fillStyle = sock;
    g.beginPath(); g.arc(cx + s * 20, cy - 6, 13, 0, Math.PI * 2); g.fill();

    // Calm half-lowered almond upper lid
    g.strokeStyle = 'rgba(18, 26, 46, 0.90)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(cx + s * 10, cy - 5);
    g.quadraticCurveTo(cx + s * 20, cy - 11, cx + s * 31, cy - 5);
    g.stroke();

    // Dark-indigo iris gazing serenely down
    g.fillStyle = 'rgba(22, 32, 58, 0.84)';
    g.beginPath();
    g.ellipse(cx + s * 20, cy - 4.5, 4.0, 2.8, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Subtle nose bridge & nostril shade
  g.strokeStyle = 'rgba(130, 152, 184, 0.52)';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(cx - 4.5, cy + 10);
  g.quadraticCurveTo(cx, cy + 13.5, cx + 4.5, cy + 10);
  g.stroke();

  // Restrained pale cold-plum Tang lips
  g.fillStyle = 'rgba(148, 122, 146, 0.62)';
  g.beginPath();
  g.moveTo(cx - 10, cy + 24);
  g.quadraticCurveTo(cx - 3.5, cy + 20, cx, cy + 22);
  g.quadraticCurveTo(cx + 3.5, cy + 20, cx + 10, cy + 24);
  g.quadraticCurveTo(cx, cy + 29, cx - 10, cy + 24);
  g.fill();

  // Subtle classical forehead lunar mark (花钿)
  g.strokeStyle = 'rgba(130, 185, 240, 0.72)';
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(cx, cy - 31, 4.2, Math.PI * 0.15, Math.PI * 0.85, false);
  g.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Carved celadon-jade texture for the Moon God's 玉璧 bi-disc
function createCeladonJadeTexture() {
  const s = 256;
  const cv = document.createElement('canvas');
  cv.width = s; cv.height = s;
  const g = cv.getContext('2d');
  g.fillStyle = '#89b4ad';
  g.fillRect(0, 0, s, s);

  // Subtle mottled ancient celadon jade marbling
  let seed = 731;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 600; i++) {
    const x = rand() * s, y = rand() * s, r = 3 + rand() * 14;
    g.fillStyle = rand() > 0.5 ? 'rgba(195,232,224,0.12)' : 'rgba(54,84,86,0.14)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Incised archaic grain-spiral (谷纹) dots
  g.strokeStyle = 'rgba(42, 68, 72, 0.36)';
  g.lineWidth = 1.4;
  for (let y = 16; y < s; y += 24) {
    for (let x = 16; x < s; x += 24) {
      g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 1.5); g.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createAncientStoneTexture() {
  const s = 512;
  const cv = document.createElement('canvas');
  cv.width = s; cv.height = s;
  const g = cv.getContext('2d');
  g.fillStyle = '#364156';
  g.fillRect(0, 0, s, s);

  let seed = 419;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 2600; i++) {
    const x = rand() * s, y = rand() * s;
    const r = 1 + rand() * 8;
    const lum = 44 + Math.floor(rand() * 38);
    g.fillStyle = `rgba(${lum}, ${lum + 8}, ${lum + 20}, 0.16)`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Archaic engraved geometric bands
  g.strokeStyle = 'rgba(175,205,238,0.18)';
  g.lineWidth = 1.6;
  for (let y = 32; y < s; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function prepForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(geos) {
  const prepped = geos.map(prepForMerge);
  const merged = mergeGeometries(prepped, false);
  prepped.forEach((g) => g.dispose());
  return merged;
}

// ----------------------------------------------------------------------------
// Shader Helpers (onBeforeCompile keeps shadows + PBR + logdepthbuf intact)
// ----------------------------------------------------------------------------

/**
 * Tight directional moon-side rim shader (for Moon Goddess):
 * Adds crisp silver-white highlight ONLY on the moon-facing silhouette rim,
 * keeping real 3D shadow depth on the opposite side (no flat ambient glow!).
 */
function addDirectionalMoonRim(material, moonDirWorld, {
  rimColor = 0xdceeff,
  rimStrength = 0.62,
  rimPower = 2.6,
  hemFlutter = false,
  plazaBounce = 0.0,
  iceSheen = 0.0,
} = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: moonDirWorld.clone().normalize() },
    uRimColor: { value: new THREE.Color(rimColor) },
    uRimStrength: { value: rimStrength },
    uRimPower: { value: rimPower },
    uPlazaBounce: { value: plazaBounce },
    uIceSheen: { value: iceSheen },
    uEclipse: { value: 0 },
  };

  material.customProgramCacheKey = () =>
    `story_moon_rim_${hemFlutter ? 'hem' : 'std'}_${iceSheen > 0 ? 'sheen' : 'plain'}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uMoonDir = uniforms.uMoonDir;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    shader.uniforms.uPlazaBounce = uniforms.uPlazaBounce;
    shader.uniforms.uIceSheen = uniforms.uIceSheen;
    shader.uniforms.uEclipse = uniforms.uEclipse;

    shader.vertexShader =
      `uniform float uTime;\nvarying vec3 vWorldNorm;\n` + shader.vertexShader;

    if (hemFlutter) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float hemWeight = smoothstep(1.45, 0.05, position.y);
         transformed.x += sin(uTime * 1.05 + position.z * 2.4 + position.y * 1.8) * 0.028 * hemWeight;
         transformed.z += cos(uTime * 0.88 + position.x * 2.6) * 0.024 * hemWeight;
        `
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      `uniform vec3 uMoonDir;\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\nuniform float uPlazaBounce;\nuniform float uIceSheen;\nuniform float uEclipse;\nvarying vec3 vWorldNorm;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        vec3 wN = normalize(vWorldNorm);
        float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uRimPower);
        // Razor-sharp outer grazing Fresnel catchlight along moonlit silk & hair silhouette
        float sharpRim = pow(1.0 - ndotv, uRimPower * 1.85);
        float moonMask = smoothstep(-0.15, 0.85, dot(wN, uMoonDir));
        vec3 activeRimCol = mix(uRimColor, vec3(1.00, 0.42, 0.28), uEclipse * 0.85);
        gl_FragColor.rgb += activeRimCol * (fresnel + sharpRim * 0.46) * (0.15 + 0.85 * moonMask) * uRimStrength;

        // Subtle pearlescent iridescent ice-silk sheen across draped Tang robes (V3 #141)
        if (uIceSheen > 0.001) {
          float iridPhase = clamp(0.5 + 0.5 * sin(ndotv * 6.5 + wN.y * 4.2 + wN.x * 3.1), 0.0, 1.0);
          vec3 icePearl = mix(vec3(0.76, 0.94, 1.00), vec3(0.90, 0.84, 1.00), iridPhase);
          vec3 bloodPearl = mix(vec3(1.00, 0.56, 0.42), vec3(0.86, 0.34, 0.44), iridPhase);
          vec3 sheenCol = mix(icePearl, bloodPearl, uEclipse * 0.85);
          float sheenBand = pow(1.0 - ndotv, 1.55) * (0.28 + 0.72 * moonMask);
          gl_FragColor.rgb += sheenCol * sheenBand * uIceSheen;
        }

        // Subtle reflected marble bounce from moonlit south plaza (+Z world) onto front silk folds
        if (uPlazaBounce > 0.001) {
          float southFace = smoothstep(-0.25, 0.92, wN.z);
          float hemiFold = 0.55 + 0.45 * clamp(wN.x * -0.35 - wN.y * 0.35 + 0.5, 0.0, 1.0);
          vec3 bounceCol = mix(vec3(0.76, 0.85, 0.98), vec3(0.68, 0.26, 0.20), uEclipse * 0.88);
          gl_FragColor.rgb += diffuseColor.rgb * bounceCol * southFace * hemiFold * uPlazaBounce;
        }
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Analytical point-key illumination emanating from the Moon God's carved 玉璧
 * plus subtle warm bronze brazier flank glow (0 extra real PointLights!) —
 * lights god + throne relief with realistic directional falloff and slow ~9.2s breathing.
 */
function addOrbKeyLightShader(material, orbWorldPos, {
  keyColor = 0xb8e2e8,
  keyStrength = 1.45,
  rimStrength = 0.28,
  brazierPositions = null,
  brazierStrength = 0.42,
} = {}) {
  const bL = brazierPositions?.[0] ? brazierPositions[0].clone() : orbWorldPos.clone().add(new THREE.Vector3(-4.35, -1.4, 3.55));
  const bR = brazierPositions?.[1] ? brazierPositions[1].clone() : orbWorldPos.clone().add(new THREE.Vector3( 4.35, -1.4, 3.55));
  const uniforms = {
    uOrbPos: { value: orbWorldPos.clone() },
    uOrbColor: { value: new THREE.Color(keyColor) },
    uOrbIntensity: { value: keyStrength },
    uRimStrength: { value: rimStrength },
    uBrazierL: { value: bL },
    uBrazierR: { value: bR },
    uBrazierIntensity: { value: brazierPositions ? brazierStrength : 0.0 },
    uEclipse: { value: 0 },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOrbPos = uniforms.uOrbPos;
    shader.uniforms.uOrbColor = uniforms.uOrbColor;
    shader.uniforms.uOrbIntensity = uniforms.uOrbIntensity;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uBrazierL = uniforms.uBrazierL;
    shader.uniforms.uBrazierR = uniforms.uBrazierR;
    shader.uniforms.uBrazierIntensity = uniforms.uBrazierIntensity;
    shader.uniforms.uEclipse = uniforms.uEclipse;

    shader.vertexShader =
      `varying vec3 vGodWorldPos;\nvarying vec3 vGodWorldNorm;\n` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vec4 gwp = modelMatrix * vec4(transformed, 1.0);
       vGodWorldPos = gwp.xyz;
       vGodWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      `uniform vec3 uOrbPos;\nuniform vec3 uOrbColor;\nuniform float uOrbIntensity;\nuniform float uRimStrength;\nuniform vec3 uBrazierL;\nuniform vec3 uBrazierR;\nuniform float uBrazierIntensity;\nuniform float uEclipse;\nvarying vec3 vGodWorldPos;\nvarying vec3 vGodWorldNorm;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 toOrb = uOrbPos - vGodWorldPos;
        float dist = length(toOrb);
        vec3 L = toOrb / max(dist, 0.001);
        vec3 N = normalize(vGodWorldNorm);
        // Wrap diffuse so chiseled robes, brow, beard & throne reliefs model cleanly
        float ndl = clamp((dot(N, L) + 0.25) / 1.25, 0.0, 1.0);
        float atten = 1.0 / (1.0 + 0.075 * dist * dist);
        // Subtle grazing rim so monumental crown & throne stele outline separates from hall darkness
        float rim = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.5);
        vec3 orbKey = uOrbColor * (ndl * atten * uOrbIntensity + rim * uRimStrength * (0.45 + 0.55 * atten));
        gl_FragColor.rgb += orbKey * (diffuseColor.rgb * 0.72 + 0.28);

        // Warm bronze-brazier flanking glow contrasting against cold central celadon 玉璧 (0 extra PointLights!)
        if (uBrazierIntensity > 0.001) {
          vec3 toBL = uBrazierL - vGodWorldPos;
          float dBL = length(toBL);
          float ndlBL = clamp((dot(N, toBL / max(dBL, 0.001)) + 0.28) / 1.28, 0.0, 1.0);
          float attBL = 1.0 / (2.6 + 0.052 * dBL * dBL);

          vec3 toBR = uBrazierR - vGodWorldPos;
          float dBR = length(toBR);
          float ndlBR = clamp((dot(N, toBR / max(dBR, 0.001)) + 0.28) / 1.28, 0.0, 1.0);
          float attBR = 1.0 / (2.6 + 0.052 * dBR * dBR);

          vec3 brazierCol = vec3(1.00, 0.52, 0.22) * (1.0 + 0.18 * uEclipse);
          gl_FragColor.rgb += brazierCol * (ndlBL * attBL + ndlBR * attBR) * uBrazierIntensity * (diffuseColor.rgb * 0.82 + 0.18);
        }
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Strip blank/unpopulated textures from V2 GLB materials so pure-JS object-space
 * PBR shaders and Three.js vertex normals drive full albedo/roughness/metalness cleanly.
 */
function stripBlankGLBMaps(mat) {
  mat.map = null;
  mat.normalMap = null;
  mat.aoMap = null;
  mat.roughnessMap = null;
  mat.metalnessMap = null;
  mat.emissiveMap = null;
  mat.color.setHex(0xffffff);
  mat.roughness = 0.52;
  mat.metalness = 0.02;
  mat.emissive.setHex(0x000000);
  mat.emissiveIntensity = 1.0;
  mat.needsUpdate = true;
}

/**
 * V4/V5 Moon Goddess baked 1024px PBR material setup (`story/moon_goddess_v4.glb`):
 * Preserves baked BaseColor / OpenGL Normal / ORM (AO + Roughness + Metalness) / Emissive!
 * Adds bespoke V5 `applyMoonGoddessV4Shader` for subtle warm-neutral ivory facial modeling
 * (cheek/nose/jaw directional depth + lower chalkiness) and crisper silk fold contrast on
 * her 云肩 mantle & wide sleeves, plus restrained directional moon rim & Blood Moon sync.
 */
function prepareMoonGoddessV4Material(mat, moonDirWorld, { heightScale = 1.0 } = {}) {
  mat.color.setHex(0xffffff);
  mat.roughness = mat.roughnessMap ? 1.0 : 0.61;
  mat.metalness = mat.metalnessMap ? 1.0 : 0.02;
  mat.transparent = false;
  mat.opacity = 1.0;
  mat.depthWrite = true;
  mat.side = THREE.FrontSide;
  if (mat.aoMap) mat.aoMapIntensity = 0.94;
  if (mat.normalScale) mat.normalScale.set(1.14, 1.14);
  if (mat.emissiveMap) {
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0.62;
  } else {
    mat.emissive.setHex(0x07101c);
    mat.emissiveIntensity = 0.030;
  }
  mat.userData = { ...(mat.userData || {}), skipPatina: true };
  mat.needsUpdate = true;

  const uniforms = {
    uMoonDir: { value: moonDirWorld.clone().normalize() },
    uRimColor: { value: new THREE.Color(0xd9eaff) },
    uRimStrength: { value: 0.34 },
    uRimPower: { value: 2.85 },
    uPlazaBounce: { value: 0.055 },
    uIceSheen: { value: 0.055 },
    uEclipse: { value: 0 },
    uHeightScale: { value: heightScale },
  };

  mat.customProgramCacheKey = () => 'story_moon_goddess_v5_pbr_portrait_scaled';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = uniforms.uMoonDir;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    shader.uniforms.uPlazaBounce = uniforms.uPlazaBounce;
    shader.uniforms.uIceSheen = uniforms.uIceSheen;
    shader.uniforms.uEclipse = uniforms.uEclipse;
    shader.uniforms.uHeightScale = uniforms.uHeightScale;

    shader.vertexShader =
      `uniform float uHeightScale;\nvarying vec3 vObjPos;\nvarying vec3 vObjNorm;\nvarying vec3 vWorldNorm;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vObjPos = position * uHeightScale;
       vObjNorm = normalize(objectNormal);
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      `uniform vec3 uMoonDir;
       uniform vec3 uRimColor;
       uniform float uRimStrength;
       uniform float uRimPower;
       uniform float uPlazaBounce;
       uniform float uIceSheen;
       uniform float uEclipse;
       varying vec3 vObjPos;
       varying vec3 vObjNorm;
       varying vec3 vWorldNorm;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       {
         vec3 oN = normalize(vObjNorm);
         float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
         // Strictly excludes ink-obsidian hair (luma < 0.14) and dark indigo brocade trim
         float paleMask = smoothstep(0.14, 0.34, luma);

         // 1) Warm-neutral ivory facial & neck sculptural modeling (removes flat chalkiness!)
         float headBand = smoothstep(2.94, 3.04, vObjPos.y) * smoothstep(3.44, 3.34, vObjPos.y)
                        * smoothstep(-0.02, -0.09, vObjPos.z) * paleMask;
         if (headBand > 0.005) {
           // Gentle 3/4 portrait key direction matching moonlit side (+X local = -X world)
           vec3 faceKey = normalize(vec3(0.56, 0.38, -0.74));
           float ndl = dot(oN, faceKey);
           // Sculptural cheek/nose/jaw contrast with luminous ivory shadow fill (never muddy!)
           float planeContrast = mix(0.88, 1.08, smoothstep(-0.35, 0.85, ndl));
           // Subtle sub-mental chin & upper neck hollow shade for crisp jawline read
           float jawShade = 1.0 - 0.13 * smoothstep(3.09, 2.98, vObjPos.y) * smoothstep(0.05, -0.45, oN.y);
           // Warm-neutral porcelain ivory shift (curbs cold blue-white chalkiness!)
           vec3 ivoryTint = mix(vec3(1.05, 1.00, 0.945), vec3(1.06, 0.92, 0.88), uEclipse * 0.55);
           // Soft translucent rosy-ivory cheek subsurface glow along light terminator
           float termBand = smoothstep(-0.18, 0.42, ndl) * smoothstep(0.92, 0.30, ndl);
           vec3 subsurf = vec3(0.042, 0.019, 0.018) * termBand * (1.0 - uEclipse * 0.35);
           // Gentle warm-ivory bounce into shaded cheek/neck so portrait stays serene & ethereal
           vec3 shadowFill = mix(vec3(0.030, 0.032, 0.038), vec3(0.034, 0.018, 0.020), uEclipse * 0.7) * (1.0 - smoothstep(-0.2, 0.5, ndl));
           vec3 sculpted = diffuseColor.rgb * ivoryTint * planeContrast * jawShade + subsurf + shadowFill;
           diffuseColor.rgb = mix(diffuseColor.rgb, sculpted, headBand * 0.76);
         }

         // 2) Crisper silk drapery fold relief on 云肩 mantle, wide 广袖 sleeves & pleated skirt
         float robeBand = smoothstep(3.02, 2.90, vObjPos.y) * paleMask;
         if (robeBand > 0.005) {
           vec3 robeKey = normalize(vec3(0.46, 0.54, -0.70));
           float rNdl = dot(oN, robeKey);
           // Deepen recessed mantle/sleeve valleys subtly & preserve crisp moonlight silk ridges
           float valleyDepth = mix(0.84, 1.07, smoothstep(-0.45, 0.78, rNdl));
           // Gentle cool-indigo crease undertone in downward-facing sleeve & collar undercuts
           float underFold = smoothstep(0.18, -0.58, oN.y);
           vec3 foldTint = mix(vec3(1.0), vec3(0.84, 0.89, 0.98), underFold * 0.45);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * valleyDepth * foldTint, robeBand * 0.78);
         }
       }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        vec3 wN = normalize(vWorldNorm);
        float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uRimPower);
        float sharpRim = pow(1.0 - ndotv, uRimPower * 1.85);
        float moonMask = smoothstep(-0.15, 0.85, dot(wN, uMoonDir));
        // Keep grazing rim slightly softer on front porcelain face so facial planes never wash out
        float faceRimAtten = 1.0 - 0.38 * smoothstep(2.96, 3.08, vObjPos.y) * smoothstep(3.42, 3.30, vObjPos.y) * smoothstep(-0.04, -0.10, vObjPos.z);
        vec3 activeRimCol = mix(uRimColor, vec3(1.00, 0.42, 0.28), uEclipse * 0.85);
        gl_FragColor.rgb += activeRimCol * (fresnel + sharpRim * 0.44) * (0.15 + 0.85 * moonMask) * uRimStrength * faceRimAtten;

        if (uIceSheen > 0.001) {
          float iridPhase = clamp(0.5 + 0.5 * sin(ndotv * 6.5 + wN.y * 4.2 + wN.x * 3.1), 0.0, 1.0);
          vec3 icePearl = mix(vec3(0.76, 0.94, 1.00), vec3(0.90, 0.84, 1.00), iridPhase);
          vec3 bloodPearl = mix(vec3(1.00, 0.56, 0.42), vec3(0.86, 0.34, 0.44), iridPhase);
          vec3 sheenCol = mix(icePearl, bloodPearl, uEclipse * 0.85);
          float sheenBand = pow(1.0 - ndotv, 1.55) * (0.28 + 0.72 * moonMask);
          gl_FragColor.rgb += sheenCol * sheenBand * uIceSheen * faceRimAtten;
        }

        if (uPlazaBounce > 0.001) {
          float southFace = smoothstep(-0.25, 0.92, wN.z);
          float hemiFold = 0.55 + 0.45 * clamp(wN.x * -0.35 - wN.y * 0.35 + 0.5, 0.0, 1.0);
          vec3 bounceCol = mix(vec3(0.76, 0.85, 0.98), vec3(0.68, 0.26, 0.20), uEclipse * 0.88);
          gl_FragColor.rgb += diffuseColor.rgb * bounceCol * southFace * hemiFold * uPlazaBounce;
        }
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Rich pure-JS object-space PBR shader for sculpted 32k-tri `moon_goddess_v2.glb`:
 * - Icy luminous moon-white Tang pleated silk gown (齐胸襦裙) shading to pale
 *   glacier silver-blue across the 3.4m sweeping court train (metalness 0.02, roughness 0.48-0.62)
 * - Scalloped brocade cloud-collar (云肩) & front silk sashes (绶带) + celadon 玉佩 pendant
 * - Pale moon-porcelain face with exact 3D-aligned willow brows (远山眉), serene downcast
 *   almond eyes, azure lunar forehead mark (花钿), & pale cold-plum lips + sculpted hands
 * - Glossy ink-black Tang coiffure (高云髻 + 云鬓 + 長发如瀑) with silver moonlight rim
 * - Gleaming silver filigree upturned crescent diadem & carved celadon-jade hairpin (玉簪)
 */
// Compact 3D organic value-noise FBM GLSL snippet (eliminates sin*cos grid checkerboards!)
const GLSL_ORGANIC_NOISE = /* glsl */ `
float _h31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float _vn3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(_h31(i), _h31(i + vec3(1,0,0)), f.x),
        mix(_h31(i + vec3(0,1,0)), _h31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(_h31(i + vec3(0,0,1)), _h31(i + vec3(1,0,1)), f.x),
        mix(_h31(i + vec3(0,1,1)), _h31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
float _fbm3(vec3 p) {
  return _vn3(p) * 0.55 + _vn3(p * 2.13 + 7.1) * 0.30 + _vn3(p * 4.47 + 13.7) * 0.15;
}
`;

/**
 * Pure-JS object-space PBR shader for 4.2k-tri `goddess_crown.glb`:
 * Gleaming silver filigree upturned crescent diadem & 如意云头 cloud finial +
 * carved celadon-jade crescent pearls, asymmetric hairpin shaft (玉簪) & hanging droplet!
 */
function applyGoddessCrownV2Shader(mat, moonDirWorld) {
  stripBlankGLBMaps(mat);
  mat.roughness = 0.20;
  mat.metalness = 0.78;
  mat.customProgramCacheKey = () => 'story_v2_goddess_crown_pbr_v2';

  const uniforms = {
    uMoonDir: { value: moonDirWorld.clone().normalize() },
    uEclipse: { value: 0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = uniforms.uMoonDir;
    shader.uniforms.uEclipse = uniforms.uEclipse;
    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vWorldNorm;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n vObjPos = position;\n`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>\n vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);\n`
    );
    shader.fragmentShader =
      `uniform vec3 uMoonDir;\nuniform float uEclipse;\nvarying vec3 vObjPos;\nvarying vec3 vWorldNorm;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       // Default: gleaming chased moon-silver filigree crescent & 如意云头 cloud finial
       vec3 _cCol = vec3(0.90, 0.95, 1.00);
       float _cRgh = 0.18;
       float _cMet = 0.78;
       vec3 _cEmi = vec3(0.06, 0.11, 0.18);

       // 7 celadon-jade pearls nestled in the upturned crescent cradle (baked node Z ~ +0.14, Y ~ +0.115)
       float _dr = length(vec2(vObjPos.x, vObjPos.y - 0.115));
       bool _isPearl = (vObjPos.z < 0.14 && abs(_dr - 0.146) < 0.018);
       // Carved celadon-jade hairpin shaft (玉簪) & hanging droplet (z > +0.22, excluding silver cloud finial)
       bool _isPinJade = (vObjPos.z > 0.22 && !(vObjPos.x < -0.215 && vObjPos.y > 0.085));
       if (_isPearl || _isPinJade) {
         _cCol = vec3(0.46, 0.80, 0.76);
         _cRgh = 0.24;
         _cMet = 0.10;
         _cEmi = vec3(0.04, 0.09, 0.09);
       }
       diffuseColor.rgb = _cCol;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>\n roughnessFactor = _cRgh;\n`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>\n metalnessFactor = _cMet;\n`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n totalEmissiveRadiance += mix(_cEmi, _cEmi * vec3(1.45, 0.62, 0.48), uEclipse * 0.75);\n`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        float ndotv = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.0) + pow(1.0 - ndotv, 4.2) * 0.45;
        float moonMask = smoothstep(-0.2, 0.85, dot(normalize(vWorldNorm), uMoonDir));
        vec3 rimC = mix(vec3(0.92, 0.97, 1.00), vec3(1.00, 0.48, 0.32), uEclipse * 0.85);
        gl_FragColor.rgb += rimC * fresnel * (0.25 + 0.75 * moonMask) * 0.62;
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

function applyMoonGoddessV2Shader(mat, moonDirWorld) {
  stripBlankGLBMaps(mat);
  mat.roughness = 0.54;
  mat.metalness = 0.02;
  mat.customProgramCacheKey = () => 'story_v2_moon_goddess_pbr_v2';

  const uniforms = {
    uMoonDir: { value: moonDirWorld.clone().normalize() },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = uniforms.uMoonDir;

    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\nvarying vec3 vWorldNorm;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vObjPos = position;
       vObjNorm = normalize(objectNormal);
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      GLSL_ORGANIC_NOISE +
      `uniform vec3 uMoonDir;
       varying vec3 vObjPos;
       varying vec3 vObjNorm;
       varying vec3 vWorldNorm;

       void evalMoonGoddessV2(vec3 p, vec3 n, out vec3 col, out float rgh, out float met, out vec3 emi, out float fillScale) {
         // 1) Base: icy luminous moon-white Tang silk gown fading gently to pale glacier silver-blue on lower train
         float hT = clamp(p.y / 2.72, 0.0, 1.0);
         vec3 hemSilk = vec3(0.68, 0.78, 0.91);
         vec3 topSilk = vec3(0.88, 0.92, 0.98);
         col = mix(hemSilk, topSilk, smoothstep(0.0, 0.85, hT));
         // Sculpted vertical pleat fold contrast so every gown fold & floor ripple reads crisply!
         float foldShade = 0.84 + 0.16 * clamp(dot(n, normalize(vec3(-0.35, 0.45, 0.82))) * 0.5 + 0.5, 0.0, 1.0);
         col *= foldShade;
         rgh = mix(0.64, 0.50, hT);
         met = 0.02;
         emi = vec3(0.0);
         fillScale = 1.0;

         // Subtle organic woven silk sheen & Tang cloud-scroll silver brocade hem border
         float grain = (_fbm3(p * 18.0) - 0.5) * 0.04;
         col += grain;
         float hemBand = smoothstep(0.28, 0.14, p.y) * smoothstep(0.01, 0.05, p.y);
         float scrollWave = smoothstep(0.42, 0.82, sin(atan(p.z, p.x) * 18.0 + p.y * 28.0) * 0.5 + 0.5);
         col = mix(col, vec3(0.84, 0.91, 0.98), hemBand * scrollWave * 0.35);

         // High-waisted brocade sash band & twin draped front ribbons (绶带)
         float rXZ = length(p.xz);
         bool isSash = (p.y > 2.24 && p.y < 2.39 && rXZ < 0.31)
                    || (p.z < -0.205 && abs(p.x) < 0.23 && p.y > 0.12 && p.y < 2.34);
         if (isSash) {
           col = vec3(0.72, 0.83, 0.95) * foldShade;
           rgh = 0.44;
           met = 0.08;
         }

         // Carved celadon-jade annular waist pendant (玉佩)
         if (length(p - vec3(0.0, 2.154, -0.238)) < 0.076) {
           col = vec3(0.42, 0.74, 0.72);
           rgh = 0.28;
           met = 0.08;
           emi = vec3(0.03, 0.07, 0.07);
         }

         // 2) Porcelain neck, collarbone décolletage & sculpted hands/fingers
         bool isNeckChest = (p.y > 2.70 && p.y < 3.06 && rXZ < 0.215 && p.z < 0.085);
         bool isHandR = (p.x < -0.53 && p.y > 2.06 && p.y < 2.38 && p.z < -0.23);
         bool isHandL = (p.x > -0.02 && p.x < 0.30 && p.y > 2.14 && p.y < 2.42 && p.z < -0.23);
         if (isNeckChest || isHandR || isHandL) {
           col = vec3(0.88, 0.91, 0.96);
           rgh = 0.46;
           met = 0.02;
           fillScale = 0.55;
         }

         // 3) Glossy ink-black Tang coiffure (高云髻 + 云鬓 + seamless waterfall back hair 长发如瀑)
         float uH = clamp((3.28 - p.y) / 2.04, 0.0, 1.0);
         float zSheet = 0.12 + uH * 0.34;
         float halfW = 0.5 * (0.30 + sin(uH * 2.67) * 0.20) * (1.0 - pow(uH, 3.0) * 0.45);
         // Wide-enough Z band behind spine so cloud-collar back dip never pokes white through waterfall hair!
         bool isWaterfall = (p.y > 1.20 && p.y < 3.38 && abs(p.x) < halfW + 0.022 && p.z > zSheet - 0.14 && p.z < zSheet + 0.14 && n.z > -0.25);
         // Keep temple locks strictly above the white cloud-collar shoulder ledge (no black triangles on shoulders!)
         bool isTempleLock = (p.y > 2.86 && p.y < 3.34 && abs(p.x) > 0.112 && abs(p.x) < 0.228 && p.z > -0.085 && p.z < 0.22)
                          || (p.y > 2.36 && p.y <= 2.86 && abs(p.x) > 0.125 && abs(p.x) < 0.225 && p.z > 0.055 && p.z < 0.22);
         bool isCrownHair = (p.y >= 3.02);
         if (isWaterfall || isTempleLock || isCrownHair) {
           float strand = _fbm3(vec3(p.x * 55.0, p.y * 5.0, p.z * 35.0));
           col = mix(vec3(0.018, 0.028, 0.058), vec3(0.068, 0.098, 0.165), strand);
           rgh = 0.30;
           met = 0.14;
           fillScale = 0.45;
         }

         // 4) Serene Porcelain Tang Face (exact local coords aligned to 3D sculpted eyelids/brows/lips!)
         vec3 ph = p - vec3(0.0, 3.204, -0.03);
         float py = ph.y - ph.z * 0.0799;
         float pz = ph.z + ph.y * 0.0799;
         float hairline = 0.098 + 0.016 * cos(ph.x * 16.0);
         if (pz < -0.032 && py > -0.22 && py < hairline && abs(ph.x) < 0.136) {
           // Subtle sculpted cheek & orbital porcelain contour so features read gracefully at close-up
           float cheekShade = 0.90 + 0.10 * clamp(-n.z * 0.7 + 0.3, 0.0, 1.0);
           col = vec3(0.88, 0.91, 0.96) * cheekShade;
           rgh = 0.46;
           met = 0.02;
           fillScale = 0.40;
           if (pz < -0.065) {
             float ax = abs(ph.x);
             // Soft orbital shadow beneath brow ridge
             float orbD = length(vec2((ax - 0.055) / 0.038, (py - 0.015) / 0.026));
             col = mix(col, vec3(0.72, 0.78, 0.88), smoothstep(1.0, 0.15, orbD) * 0.32);
             // Delicate Willow-leaf eyebrows (远山眉)
             float bx = (ax - 0.056) / 0.036;
             float browY = 0.044 + 0.010 * (1.0 - bx * bx) - 0.005 * bx;
             if (abs(bx) < 1.0) {
               float bw = smoothstep(0.0068, 0.0012, abs(py - browY)) * (1.0 - bx * bx * 0.65);
               col = mix(col, vec3(0.09, 0.13, 0.24), bw * 0.84);
             }
             // Calm half-lowered almond upper lash line & downcast indigo iris
             float ex = (ax - 0.055) / 0.028;
             float lidY = 0.016 - 0.004 * (ex * ex);
             if (abs(ex) < 1.0) {
               float ew = smoothstep(0.0064, 0.001, abs(py - lidY)) * (1.0 - ex * ex * 0.45);
               col = mix(col, vec3(0.05, 0.08, 0.16), ew * 0.92);
             }
             float irisD = length(vec2((ax - 0.055) / 0.012, (py - 0.008) / 0.009));
             col = mix(col, vec3(0.06, 0.10, 0.22), smoothstep(1.0, 0.2, irisD) * 0.90);
             // Restrained cold-rose Tang lips
             float lx = 1.0 - pow(ph.x / 0.036, 2.0);
             float ly = 1.0 - pow((py + 0.095) / 0.015, 2.0);
             if (lx > 0.0 && ly > 0.0) {
               col = mix(col, vec3(0.58, 0.40, 0.50), lx * ly * 0.74);
             }
             // Azure lunar crescent forehead mark (月牙花钿)
             float hd = abs(length(vec2(ph.x, py - 0.078)) - 0.013);
             if (py < 0.081) {
               col = mix(col, vec3(0.38, 0.72, 0.96), smoothstep(0.0042, 0.0008, hd) * 0.82);
             }
           }
         }

         // 5) Gleaming Silver Filigree Upturned Crescent Crown (新月凤冠) & Carved Jade Hairpin (玉簪)
         bool isDiadem = (p.y > 3.38 && p.z < -0.092);
         bool isHairpin = (p.y > 3.40 && p.y < 3.68 && abs(p.x) > 0.125 && p.z > -0.04 && p.z < 0.18);
         if (isDiadem) {
           float dr = length(vec2(p.x, p.y - 3.559));
           if (abs(dr - 0.146) < 0.017 && p.z < -0.142) {
             col = vec3(0.48, 0.80, 0.76);
             rgh = 0.26;
             met = 0.12;
             emi = vec3(0.04, 0.08, 0.08);
           } else {
             col = vec3(0.86, 0.93, 0.99);
             rgh = 0.22;
             met = 0.72;
             emi = vec3(0.05, 0.09, 0.14);
           }
           fillScale = 0.65;
         } else if (isHairpin) {
           if (p.x < -0.215 && p.y > 3.53) {
             col = vec3(0.86, 0.93, 0.99);
             rgh = 0.22;
             met = 0.74;
             emi = vec3(0.04, 0.07, 0.12);
           } else {
             col = vec3(0.46, 0.78, 0.74);
             rgh = 0.26;
             met = 0.10;
             emi = vec3(0.03, 0.07, 0.07);
           }
           fillScale = 0.65;
         }
       }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec3 _mgCol; float _mgRgh; float _mgMet; vec3 _mgEmi; float _mgFill;
       evalMoonGoddessV2(vObjPos, normalize(vObjNorm), _mgCol, _mgRgh, _mgMet, _mgEmi, _mgFill);
       diffuseColor.rgb = _mgCol;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = _mgRgh;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       metalnessFactor = _mgMet;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += _mgEmi;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        vec3 wN = normalize(vWorldNorm);
        float fresnel = pow(clamp(1.0 - abs(dot(nView, vDir)), 0.0, 1.0), 2.35);
        float moonMask = smoothstep(-0.18, 0.85, dot(wN, uMoonDir));
        // Crisp directional silver moonlight rim carving her silhouette against the night sky
        gl_FragColor.rgb += vec3(0.88, 0.95, 1.00) * fresnel * (0.18 + 0.82 * moonMask) * 0.56 * _mgFill;
        // Restrained moon-sky dome & marble courtyard wrap fill (icy luminous white WITHOUT blowing out pleats!)
        float skyDome = 0.42 + 0.58 * smoothstep(-0.35, 0.88, wN.y);
        float southBounce = smoothstep(-0.25, 0.92, wN.z);
        gl_FragColor.rgb += diffuseColor.rgb * vec3(0.76, 0.86, 1.00) * (0.13 * skyDome + 0.14 * southBounce) * _mgFill;
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Pure-JS object-space PBR + analytical 玉璧 key-light shader for sculpted 32k-tri `moon_god_v2.glb`:
 * - Ancient carved slate-indigo constellation robes (玄端衮服) with organic 3D stone FBM grain
 * - Chiseled celadon-marble visage, elongated sacred ears, 5-lock fluted beard & sculpted hands
 *   with museum-grade Tang stone-Buddha chiaroscuro (zero bloom blowout!)
 * - Imperial obsidian-lacquer & chased-silver 冕冠 crown, upturned crescent finial & celadon 玉旒
 */
function applyMoonGodV2Shader(mat, orbWorldPos, brazierPositions) {
  stripBlankGLBMaps(mat);
  mat.roughness = 0.68;
  mat.metalness = 0.08;
  mat.customProgramCacheKey = () => 'story_v2_moon_god_pbr_v5';

  const bL = brazierPositions[0].clone();
  const bR = brazierPositions[1].clone();
  const uniforms = {
    uOrbPos: { value: orbWorldPos.clone() },
    uOrbColor: { value: new THREE.Color(0xa6dce6) },
    uOrbIntensity: { value: 0.64 },
    uRimStrength: { value: 0.33 },
    uBrazierL: { value: bL },
    uBrazierR: { value: bR },
    uBrazierIntensity: { value: 0.94 },
    uEclipse: { value: 0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOrbPos = uniforms.uOrbPos;
    shader.uniforms.uOrbColor = uniforms.uOrbColor;
    shader.uniforms.uOrbIntensity = uniforms.uOrbIntensity;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uBrazierL = uniforms.uBrazierL;
    shader.uniforms.uBrazierR = uniforms.uBrazierR;
    shader.uniforms.uBrazierIntensity = uniforms.uBrazierIntensity;
    shader.uniforms.uEclipse = uniforms.uEclipse;

    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\nvarying vec3 vGodWorldPos;\nvarying vec3 vGodWorldNorm;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vObjPos = position;
       vObjNorm = normalize(objectNormal);
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vGodWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vGodWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      GLSL_ORGANIC_NOISE +
      `uniform vec3 uOrbPos;
       uniform vec3 uOrbColor;
       uniform float uOrbIntensity;
       uniform float uRimStrength;
       uniform vec3 uBrazierL;
       uniform vec3 uBrazierR;
       uniform float uBrazierIntensity;
       uniform float uEclipse;
       varying vec3 vObjPos;
       varying vec3 vObjNorm;
       varying vec3 vGodWorldPos;
       varying vec3 vGodWorldNorm;

       void evalMoonGodV2(vec3 p, vec3 n, out vec3 col, out float rgh, out float met) {
         // Authentic organic ancient carved stone grain (ZERO checkerboard!)
         float grain = (_fbm3(p * 4.5) - 0.5) * 0.14 + (_fbm3(p * 19.0) - 0.5) * 0.06;
         // 1) Base: monumental nocturnal indigo-obsidian imperial robes (玄端衮服)
         //    Rich midnight indigo-obsidian lets carved silver-jade trim, pale marble visage & 玉璧 pop cleanly!
         float ridge = clamp(n.y * 0.35 - n.z * 0.35 + 0.5, 0.0, 1.0);
         col = mix(vec3(0.022, 0.036, 0.082), vec3(0.068, 0.105, 0.195), ridge) + grain * 0.26;
         rgh = 0.66;
         met = 0.12;

         // Crossed V-collar 交领 lapels, 玉带 belt & 蔽膝 constellation apron trim
         bool isBelt = (p.y > 3.16 && p.y < 3.46 && p.z < -0.52);
         bool isApron = (abs(p.x) < 0.48 && p.z < -0.92 && p.y > 1.24 && p.y < 3.28);
         float lapelDist = abs(abs(p.x) - (p.y - 3.65) * 0.36);
         bool isLapel = (p.y > 3.62 && p.y < 5.38 && p.z < -0.32 && abs(p.x) < 0.74 && lapelDist < 0.24);
         if (isBelt || isApron || isLapel) {
           col = vec3(0.14, 0.23, 0.35) + grain * 0.22;
           rgh = 0.46;
           met = 0.36;
         }
         // Crisp chased silver-celadon embroidery piping & cloud-fret highlights along V-collar lapels!
         if (isLapel) {
           float edgePipe = smoothstep(0.036, 0.012, abs(lapelDist - 0.205))
                          + smoothstep(0.028, 0.010, abs(lapelDist - 0.032)) * 0.85;
           float fret = (0.5 + 0.5 * sin(p.y * 26.0 + abs(p.x) * 18.0))
                      * (0.5 + 0.5 * cos(p.y * 13.0 - abs(p.x) * 24.0))
                      * smoothstep(0.18, 0.12, lapelDist) * smoothstep(0.04, 0.08, lapelDist);
           float trimW = clamp(edgePipe + fret * 0.55, 0.0, 1.0);
           if (trimW > 0.08) {
             vec3 silverEmb = mix(vec3(0.46, 0.74, 0.76), vec3(0.76, 0.86, 0.94), clamp(edgePipe, 0.0, 1.0));
             col = mix(col, silverEmb, trimW * 0.86);
             rgh = mix(rgh, 0.26, trimW);
             met = mix(met, 0.72, trimW);
           }
         }
         // Chased silver-celadon wide sleeve cuff embroidery borders framing forearms near 玉璧!
         bool isSleeveZone = (p.y > 3.18 && p.y < 4.24 && p.z < -0.54 && abs(p.x) > 0.70 && abs(p.x) < 1.24);
         if (isSleeveZone) {
           float cuffBand1 = smoothstep(0.042, 0.012, abs(abs(p.x) - 0.86));
           float cuffBand2 = smoothstep(0.036, 0.012, abs(abs(p.x) - 1.02)) * 0.78;
           float cuffScroll = (0.5 + 0.5 * sin(p.y * 22.0 + p.z * 16.0))
                            * smoothstep(0.09, 0.02, abs(abs(p.x) - 0.94));
           float cuffW = clamp(cuffBand1 + cuffBand2 + cuffScroll * 0.52, 0.0, 1.0);
           if (cuffW > 0.08) {
             vec3 cuffCol = mix(vec3(0.42, 0.72, 0.74), vec3(0.74, 0.85, 0.94), clamp(cuffBand1 + cuffBand2, 0.0, 1.0));
             col = mix(col, cuffCol, cuffW * 0.82);
             rgh = mix(rgh, 0.28, cuffW);
             met = mix(met, 0.68, cuffW);
           }
         }
         // Subtle chased silver-celadon shoulder seam piping catching overhead sanctuary moonlight
         if (p.y > 4.62 && p.y < 5.18 && abs(p.x) > 0.76 && abs(p.x) < 1.50 && n.y > 0.34) {
           float shPipe = smoothstep(0.055, 0.014, abs(p.z + 0.02 + (abs(p.x) - 0.95) * 0.18));
           if (shPipe > 0.1) {
             col = mix(col, vec3(0.54, 0.72, 0.84), shPipe * 0.55);
             rgh = mix(rgh, 0.32, shPipe * 0.6);
             met = mix(met, 0.58, shPipe * 0.6);
           }
         }
         // Raised antique-silver constellation crescent & 7 stars on 蔽膝 apron
         if (isApron && p.z < -1.21) {
           col = vec3(0.72, 0.82, 0.92);
           rgh = 0.26;
           met = 0.74;
         }
         // Carved jade belt plaques (玉带)
         if (isBelt && p.z < -0.84 && abs(p.x) < 0.96) {
           col = vec3(0.36, 0.66, 0.64);
           rgh = 0.28;
           met = 0.14;
         }
         // Upturned-toe dark lacquer cloud boots (云头履)
         if (p.y < 1.50 && p.z < -0.88 && abs(p.x) > 0.44) {
           col = vec3(0.08, 0.11, 0.18);
           rgh = 0.46;
           met = 0.20;
         }

         // 2) Colossal sculpted stone-jade hands cradling 玉璧
         if (p.y > 3.45 && p.y < 3.96 && abs(p.x) > 0.44 && abs(p.x) < 0.86 && p.z < -0.84) {
           col = vec3(0.48, 0.56, 0.65) + grain * 0.32;
           rgh = 0.50;
           met = 0.05;
         }

         // 3) Chiseled Ancient Celadon-Marble Visage, Ears & 5-Lock Imperial Beard
         // Sharpened sculptural brow, orbital, aquiline nose bridge, cheek & beard-flute contrast!
         bool isHeadBeard = (p.y >= 5.50 && p.y < 6.08 && abs(p.x) < 0.46 && p.z < 0.58)
                         || (p.y >= 6.08 && p.y < 6.24 && abs(p.x) < 0.36 && p.z < 0.04)
                         || (p.y > 4.78 && p.y < 5.50 && abs(p.x) < 0.23 && p.z < -0.02);
         if (isHeadBeard) {
           vec3 fh = p - vec3(0.0, 5.90, 0.26);
           // Deep solemn Tang stone-Buddha orbital, brow-undercut, nasal flank, mouth & beard-flute relief
           float cavity = 1.0;
           float ridgeLift = 0.0;
           if (fh.z < -0.10) {
             // Deep orbital eye hollows
             float eyeD = length(vec2((abs(fh.x) - 0.145) / 0.112, (fh.y - 0.024) / 0.074));
             cavity *= 1.0 - 0.72 * smoothstep(1.0, 0.14, eyeD);
             // Razor-crisp shadowed meditative eye slits
             float slitD = length(vec2((abs(fh.x) - 0.145) / 0.078, (fh.y - 0.018) / 0.013));
             cavity *= 1.0 - 0.72 * smoothstep(1.0, 0.08, slitD);
             // Shaded nasal side slopes + crisp highlighted aquiline bridge & brow crest
             float noseSide = length(vec2((abs(fh.x) - 0.062) / 0.036, (fh.y + 0.070) / 0.105));
             cavity *= 1.0 - 0.42 * smoothstep(1.0, 0.18, noseSide);
             float noseRidge = length(vec2(fh.x / 0.034, (fh.y + 0.055) / 0.115));
             ridgeLift += 0.22 * smoothstep(1.0, 0.15, noseRidge);
             float browRidge = length(vec2((abs(fh.x) - 0.135) / 0.110, (fh.y - 0.095) / 0.028));
             ridgeLift += 0.20 * smoothstep(1.0, 0.15, browRidge);
             // Crisp nose undercut & nasolabial crease
             float noseUnder = length(vec2(fh.x / 0.085, (fh.y + 0.175) / 0.036));
             cavity *= 1.0 - 0.58 * smoothstep(1.0, 0.10, noseUnder);
             // Crisp solemn mouth parting line & sculpted lower lip shadow
             float mouthD = length(vec2(fh.x / 0.132, (fh.y + 0.264) / 0.018));
             cavity *= 1.0 - 0.68 * smoothstep(1.0, 0.08, mouthD);
             // Subtle cheekbone plane highlight
             float cheekHigh = length(vec2((abs(fh.x) - 0.215) / 0.085, (fh.y + 0.075) / 0.068));
             ridgeLift += 0.14 * smoothstep(1.0, 0.20, cheekHigh);
           }
           // Deeply carved 5-lock imperial beard flutes & mustache separation below chin (p.y < 5.60)
           if (p.y < 5.60 && p.z < -0.02) {
             float flute = 0.36 + 0.64 * pow(abs(cos((p.x / 0.075) * 3.14159)), 0.85);
             cavity *= flute;
           }
           // Strong chiseled facial normal relief separating face crisply from dark stele throne
           float sculptMod = 0.50 + 0.50 * clamp(dot(n, normalize(vec3(0.22, 0.36, -0.90))) * 0.5 + 0.5, 0.0, 1.0);
           float reliefVal = clamp(cavity * sculptMod + ridgeLift, 0.0, 1.0);
           col = mix(vec3(0.14, 0.20, 0.29), vec3(0.72, 0.79, 0.86), reliefVal) + grain * 0.26;
           rgh = mix(0.78, 0.40, reliefVal);
           met = 0.06;
         }

         // 4) Monumental Imperial 冕冠 Crown (冠武 + 冕板 + Silver Crescent Finial + 玉笄 + 玉旒)
         if (p.y >= 6.02 && !(p.y < 6.24 && p.z < -0.04 && abs(p.x) < 0.36)) {
           col = vec3(0.10, 0.14, 0.22) + grain * 0.25;
           rgh = 0.44;
           met = 0.24;
           bool isSilverTrim = (p.y > 6.60)
                            || (p.y > 6.46 && p.y < 6.64 && (abs(p.x) > 0.72 || p.z < -0.56 || p.z > 1.12));
           if (isSilverTrim) {
             col = vec3(0.66, 0.76, 0.86);
             rgh = 0.28;
             met = 0.74;
           }
           bool isPearl = length(p - vec3(0.0, 7.10, 0.28)) < 0.20;
           bool isWingPin = (p.y > 6.20 && p.y < 6.50 && abs(p.x) > 0.44);
           bool isYuliu = (p.z < -0.50 && p.y > 5.72 && p.y < 6.50);
           if (isPearl || isWingPin || isYuliu) {
             col = vec3(0.38, 0.68, 0.66);
             rgh = 0.28;
             met = 0.12;
           }
         }
         if ((p.z < -0.50 && p.y > 5.72 && p.y < 6.50) || (abs(p.x) < 0.10 && p.z < -0.08 && p.y > 6.06 && p.y < 6.26)) {
           col = vec3(0.40, 0.70, 0.68);
           rgh = 0.28;
           met = 0.12;
         }
       }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec3 _gCol; float _gRgh; float _gMet;
       evalMoonGodV2(vObjPos, normalize(vObjNorm), _gCol, _gRgh, _gMet);
       diffuseColor.rgb = _gCol;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = _gRgh;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       metalnessFactor = _gMet;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 toOrb = uOrbPos - vGodWorldPos;
        float dist = length(toOrb);
        vec3 L = toOrb / max(dist, 0.001);
        vec3 N = normalize(vGodWorldNorm);
        float ndl = clamp((dot(N, L) + 0.18) / 1.18, 0.0, 1.0);
        // Smooth inverse-square falloff with minimum radius so hands/chest right beside 玉璧 NEVER blow out!
        float atten = 1.0 / (0.85 + 0.095 * dist * dist);
        float ndotv = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 2.7) + pow(1.0 - ndotv, 4.6) * 0.35;
        vec3 orbKey = uOrbColor * (ndl * atten * uOrbIntensity + rim * uRimStrength * (0.35 + 0.65 * atten));
        gl_FragColor.rgb += orbKey * diffuseColor.rgb * 1.15;

        // Warm inner-sanctum bronze brazier flank glow contrasting against cold central celadon 玉璧 (0 extra PointLights!)
        // Masked subtly toward outer shoulders & flanks so central jade/hands stay cool celadon!
        float flankBias = 0.35 + 0.65 * smoothstep(0.28, 1.35, abs(vObjPos.x));
        vec3 toBL = uBrazierL - vGodWorldPos;
        float dBL = length(toBL);
        float ndlBL = clamp((dot(N, toBL / max(dBL, 0.001)) + 0.26) / 1.26, 0.0, 1.0);
        float attBL = 1.0 / (2.2 + 0.042 * dBL * dBL);

        vec3 toBR = uBrazierR - vGodWorldPos;
        float dBR = length(toBR);
        float ndlBR = clamp((dot(N, toBR / max(dBR, 0.001)) + 0.26) / 1.26, 0.0, 1.0);
        float attBR = 1.0 / (2.2 + 0.042 * dBR * dBR);

        float warmSum = (ndlBL * attBL + ndlBR * attBR) * uBrazierIntensity * flankBias * (1.0 + 0.24 * uEclipse);
        vec3 warmBrazier = vec3(1.04, 0.45, 0.15) * (warmSum + rim * 0.24 * (attBL + attBR) * flankBias);
        gl_FragColor.rgb += min(warmBrazier * (diffuseColor.rgb * 0.52 + vec3(0.012, 0.008, 0.005)), vec3(0.28, 0.14, 0.06));

        vec3 hallAmb = mix(vec3(0.058, 0.088, 0.152), vec3(0.090, 0.056, 0.082), uEclipse * 0.75);
        gl_FragColor.rgb += diffuseColor.rgb * hallAmb;
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Pure-JS object-space PBR + analytical 玉璧 key-light shader for 28k-tri `moon_throne.glb`:
 * Carved obsidian-granite stone (organic 3D FBM grain) + burnished celadon-silver 太阴月轮 inlays!
 */
function applyMoonThroneV2Shader(mat, orbWorldPos, brazierPositions) {
  stripBlankGLBMaps(mat);
  mat.roughness = 0.74;
  mat.metalness = 0.08;
  mat.customProgramCacheKey = () => 'story_v2_moon_throne_pbr_v3';

  const uniforms = {
    uOrbPos: { value: orbWorldPos.clone() },
    uOrbColor: { value: new THREE.Color(0x98d0de) },
    uOrbIntensity: { value: 0.68 },
    uRimStrength: { value: 0.18 },
    uBrazierL: { value: brazierPositions[0].clone() },
    uBrazierR: { value: brazierPositions[1].clone() },
    uBrazierIntensity: { value: 1.25 },
    uEclipse: { value: 0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOrbPos = uniforms.uOrbPos;
    shader.uniforms.uOrbColor = uniforms.uOrbColor;
    shader.uniforms.uOrbIntensity = uniforms.uOrbIntensity;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uBrazierL = uniforms.uBrazierL;
    shader.uniforms.uBrazierR = uniforms.uBrazierR;
    shader.uniforms.uBrazierIntensity = uniforms.uBrazierIntensity;
    shader.uniforms.uEclipse = uniforms.uEclipse;

    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\nvarying vec3 vGodWorldPos;\nvarying vec3 vGodWorldNorm;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vObjPos = position;
       vObjNorm = normalize(objectNormal);
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vGodWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vGodWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      GLSL_ORGANIC_NOISE +
      `uniform vec3 uOrbPos;
       uniform vec3 uOrbColor;
       uniform float uOrbIntensity;
       uniform float uRimStrength;
       uniform vec3 uBrazierL;
       uniform vec3 uBrazierR;
       uniform float uBrazierIntensity;
       uniform float uEclipse;
       varying vec3 vObjPos;
       varying vec3 vObjNorm;
       varying vec3 vGodWorldPos;
       varying vec3 vGodWorldNorm;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float _tGrain = (_fbm3(vObjPos * 2.8) - 0.5) * 0.14 + (_fbm3(vObjPos * 14.0) - 0.5) * 0.06;
       vec3 _tCol = mix(vec3(0.08, 0.11, 0.17), vec3(0.20, 0.26, 0.36), clamp(vObjNorm.y * 0.45 + 0.55, 0.0, 1.0)) + _tGrain * 0.65;
       float _tRgh = 0.76;
       float _tMet = 0.08;
       // Burnished celadon-silver 太阴月轮 Lunar Calendar Wheel rings & 12 phase medallions
       float _wR = length(vec2(vObjPos.x, vObjPos.y - 5.75));
       bool _isWheelInlay = (vObjPos.z > 1.32 && vObjPos.z < 1.54) && ((_wR > 1.30 && _wR < 1.43) || (_wR > 1.50 && _wR < 1.88));
       bool _isPillarRing = (abs(vObjPos.x) > 1.86 && vObjPos.z > 1.15)
                         && (abs(vObjPos.y - 2.2) < 0.12 || abs(vObjPos.y - 4.2) < 0.12 || abs(vObjPos.y - 6.2) < 0.12 || abs(vObjPos.y - 7.75) < 0.12);
       bool _isFrontInlay = (vObjPos.z < -0.84 && vObjPos.y > 1.52 && vObjPos.y < 2.40) || (abs(vObjPos.x) > 1.52 && vObjPos.y > 3.64 && vObjPos.y < 3.80);
       bool _isPearlFinial = (vObjPos.y > 9.56);
       if (_isWheelInlay || _isPillarRing || _isFrontInlay || _isPearlFinial) {
         _tCol = vec3(0.42, 0.56, 0.64) + _tGrain * 0.35;
         _tRgh = 0.36;
         _tMet = 0.54;
       }
       diffuseColor.rgb *= _tCol;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = _tRgh;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       metalnessFactor = _tMet;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 toOrb = uOrbPos - vGodWorldPos;
        float dist = length(toOrb);
        vec3 L = toOrb / max(dist, 0.001);
        vec3 N = normalize(vGodWorldNorm);
        float ndl = clamp((dot(N, L) + 0.18) / 1.18, 0.0, 1.0);
        float atten = 1.0 / (0.80 + 0.085 * dist * dist);
        float rim = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.7);
        vec3 orbKey = uOrbColor * (ndl * atten * uOrbIntensity + rim * uRimStrength * (0.35 + 0.65 * atten));
        // Prevent doorway moonlight + orb stacking from clipping top of front armrests
        float topClamp = 1.0 - smoothstep(0.65, 0.95, N.y) * 0.35;
        gl_FragColor.rgb += min(orbKey * diffuseColor.rgb * 1.05 * topClamp, vec3(0.45));

        // Warm bronze brazier firelight grazing the throne dais steps, armrests & flanking pillars
        vec3 toBL = uBrazierL - vGodWorldPos;
        float dBL = length(toBL);
        float ndlBL = clamp((dot(N, toBL / max(dBL, 0.001)) + 0.24) / 1.24, 0.0, 1.0);
        float attBL = 1.0 / (2.3 + 0.044 * dBL * dBL);

        vec3 toBR = uBrazierR - vGodWorldPos;
        float dBR = length(toBR);
        float ndlBR = clamp((dot(N, toBR / max(dBR, 0.001)) + 0.24) / 1.24, 0.0, 1.0);
        float attBR = 1.0 / (2.3 + 0.044 * dBR * dBR);

        vec3 warmBrazier = vec3(1.06, 0.45, 0.15) * (ndlBL * attBL + ndlBR * attBR) * uBrazierIntensity * topClamp * (1.0 + 0.24 * uEclipse);
        gl_FragColor.rgb += min(warmBrazier * (diffuseColor.rgb * 0.85 + 0.15), vec3(0.40, 0.20, 0.08));

        vec3 hallAmb = mix(vec3(0.062, 0.088, 0.142), vec3(0.095, 0.058, 0.082), uEclipse * 0.75);
        gl_FragColor.rgb += diffuseColor.rgb * hallAmb;
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

/**
 * Pure-JS object-space PBR shader for 7.5k-tri `sanctuary_brazier.glb` (博山香炉):
 * Organic verdigris-bronze patina + warm glowing bronze-incense charcoal embers
 * casting subtle amber firelight up through the sculpted openwork lid (0 extra PointLights!).
 */
function applySanctuaryBrazierV2Shader(mat, orbWorldPos) {
  stripBlankGLBMaps(mat);
  mat.roughness = 0.46;
  mat.metalness = 0.66;
  mat.customProgramCacheKey = () => 'story_v2_brazier_pbr_v3';

  const uniforms = {
    uOrbPos: { value: orbWorldPos.clone() },
    uOrbColor: { value: new THREE.Color(0x90c8dc) },
    uOrbIntensity: { value: 0.72 },
    uRimStrength: { value: 0.24 },
    uTime: { value: 0 },
    uEclipse: { value: 0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOrbPos = uniforms.uOrbPos;
    shader.uniforms.uOrbColor = uniforms.uOrbColor;
    shader.uniforms.uOrbIntensity = uniforms.uOrbIntensity;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uEclipse = uniforms.uEclipse;

    shader.vertexShader =
      `varying vec3 vObjPos;\nvarying vec3 vObjNorm;\nvarying vec3 vGodWorldPos;\nvarying vec3 vGodWorldNorm;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vObjPos = position;
       vObjNorm = normalize(objectNormal);
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vGodWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vGodWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader =
      GLSL_ORGANIC_NOISE +
      `uniform vec3 uOrbPos;
       uniform vec3 uOrbColor;
       uniform float uOrbIntensity;
       uniform float uRimStrength;
       uniform float uTime;
       uniform float uEclipse;
       varying vec3 vObjPos;
       varying vec3 vObjNorm;
       varying vec3 vGodWorldPos;
       varying vec3 vGodWorldNorm;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float _bPat = _fbm3(vObjPos * 5.2);
       float _bFine = (_fbm3(vObjPos * 22.0) - 0.5) * 0.08;
       // Rich antique dark-cast Tang bronze with warm patina & subtle verdigris in recesses
       vec3 _bCol = mix(vec3(0.08, 0.07, 0.06), vec3(0.24, 0.20, 0.14), _bPat) + _bFine * 0.7;
       float _bRgh = mix(0.50, 0.30, _bPat);
       float _bMet = 0.72;
       vec3 _bEmi = vec3(0.0);
       float _emberPulse = 0.86 + 0.14 * sin(uTime * 1.45 + vObjPos.x * 3.0 + vObjPos.z * 2.5);
       float _eclipseBoost = 1.0 + 0.22 * uEclipse;
       // Warm glowing inner-sanctum incense charcoal ember bed (vObjNorm.y > 0.38 excludes bronze struts)
       if (vObjPos.y > 2.18 && vObjPos.y < 2.46 && length(vObjPos.xz) < 0.56 && vObjNorm.y > 0.38) {
         float _ec = 1.0 - clamp(length(vObjPos.xz) / 0.56, 0.0, 1.0);
         float _coalNoise = _fbm3(vObjPos * 16.0);
         _bCol = mix(vec3(0.30, 0.09, 0.03), vec3(0.95, 0.42, 0.14), _ec * (0.65 + 0.35 * _coalNoise));
         _bRgh = 0.64;
         _bMet = 0.04;
         _bEmi = mix(vec3(0.45, 0.14, 0.04), vec3(1.18, 0.46, 0.13), _ec * (0.6 + 0.4 * _coalNoise)) * _emberPulse * _eclipseBoost;
       } else if (vObjPos.y > 2.26 && vObjPos.y < 3.24 && length(vObjPos.xz) < 0.80) {
         // Warm copper firelight reflected up onto the carved openwork bronze lid & rim
         float _lidGlow = smoothstep(3.24, 2.34, vObjPos.y) * smoothstep(0.80, 0.20, length(vObjPos.xz));
         float _downCatch = clamp(-vObjNorm.y * 0.65 + 0.58, 0.0, 1.0);
         _bEmi = vec3(0.68, 0.25, 0.07) * _lidGlow * _downCatch * 0.52 * _emberPulse * _eclipseBoost;
       }
       diffuseColor.rgb *= _bCol;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = _bRgh;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
       metalnessFactor = _bMet;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += _bEmi;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      {
        vec3 toOrb = uOrbPos - vGodWorldPos;
        float dist = length(toOrb);
        vec3 L = toOrb / max(dist, 0.001);
        vec3 N = normalize(vGodWorldNorm);
        float ndl = clamp((dot(N, L) + 0.18) / 1.18, 0.0, 1.0);
        float atten = 1.0 / (0.85 + 0.075 * dist * dist);
        float rim = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.5);
        vec3 orbKey = uOrbColor * (ndl * atten * uOrbIntensity + rim * uRimStrength);
        gl_FragColor.rgb += orbKey * diffuseColor.rgb * 1.05;
        // Warm local rim kiss on bronze shoulders & tripod legs from its own glowing coals
        float bowlDist = length(vObjPos - vec3(0.0, 2.36, 0.0));
        float selfWarm = 1.0 / (1.0 + 0.85 * bowlDist * bowlDist);
        gl_FragColor.rgb += vec3(0.85, 0.38, 0.14) * selfWarm * (0.28 + rim * 0.42) * diffuseColor.rgb * (1.0 + 0.2 * uEclipse);
        gl_FragColor.rgb += diffuseColor.rgb * vec3(0.11, 0.13, 0.17);
      }
      #include <dithering_fragment>
      `
    );
  };
  return uniforms;
}

// ----------------------------------------------------------------------------
// Custom Ribbon Geometry along 3D CatmullRomCurve3 (animated 披帛)
// ----------------------------------------------------------------------------
function buildRibbonGeometry(points, widthProfile, segLen = 96, segW = 4) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const frames = curve.computeFrenetFrames(segLen, false);

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const p = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const prevSide = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i <= segLen; i++) {
    const u = i / segLen;
    curve.getPointAt(u, p);
    const tangent = frames.tangents[i];

    side.crossVectors(tangent, upRef);
    if (side.lengthSq() < 1e-4) side.copy(prevSide);
    else side.normalize();
    if (i > 0 && side.dot(prevSide) < 0) side.negate();

    const twist = Math.sin(u * Math.PI * 2.4) * 0.36;
    norm.crossVectors(side, tangent).normalize();
    const cosT = Math.cos(twist), sinT = Math.sin(twist);
    const rx = side.x * cosT + norm.x * sinT;
    const ry = side.y * cosT + norm.y * sinT;
    const rz = side.z * cosT + norm.z * sinT;
    side.set(rx, ry, rz).normalize();
    norm.crossVectors(side, tangent).normalize();
    prevSide.copy(side);

    const halfW = widthProfile(u) * 0.5;
    for (let j = 0; j <= segW; j++) {
      const v = j / segW;
      const offset = (v - 0.5) * 2.0 * halfW;
      positions.push(
        p.x + side.x * offset,
        p.y + side.y * offset,
        p.z + side.z * offset
      );
      normals.push(norm.x, norm.y, norm.z);
      uvs.push(u, v);
    }
  }

  const stride = segW + 1;
  for (let i = 0; i < segLen; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createPiboMaterial(moonDirWorld, phaseOffset = 0, opacity = 0.72) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: phaseOffset },
      uOpacity: { value: opacity },
      uRoughness: { value: 0.55 },
      uEclipse: { value: 0 },
      uMoonDir: { value: moonDirWorld.clone().normalize() },
      uColorLit: { value: new THREE.Color(0xc2d8df) },
      uColorShadow: { value: new THREE.Color(0x536985) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Restrained silky mountain-wind drift along delicate tapered 披帛 ribbons
        float freeT = smoothstep(0.06, 0.45, uv.x);
        float tipT = pow(uv.x, 1.35);
        float amp = 0.018 + freeT * 0.080 + tipT * 0.055;

        float t = uTime * 1.25 + uPhase;
        float wave1 = sin(uv.x * 8.5 - t) * 0.34;
        float wave2 = cos(uv.x * 15.0 - t * 1.25 + uv.y * 2.2) * 0.10;
        float flutter = sin(uv.x * 23.0 - t * 2.0 + uv.y * 3.14) * 0.018 * tipT;

        pos.x += (wave1 + wave2) * amp * 0.52;
        pos.y += (sin(uv.x * 8.5 - t * 0.95) * 0.46 + flutter) * amp * 0.46;
        pos.z -= (abs(wave1) * 0.25 + tipT * 0.22) * amp * 0.55;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform float uOpacity;
      uniform float uRoughness;
      uniform float uEclipse;
      uniform vec3 uMoonDir;
      uniform vec3 uColorLit;
      uniform vec3 uColorShadow;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        #include <logdepthbuf_fragment>

        float edgeMask = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        float tipMask  = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndotv = abs(dot(N, V));
        float fresnel = pow(1.0 - ndotv, 1.85);
        float moonShade = 0.42 + 0.58 * abs(dot(N, uMoonDir));
        float borderGlow = smoothstep(0.34, 0.46, abs(vUv.y - 0.5));

        vec3 litC = mix(uColorLit, vec3(1.00, 0.68, 0.56), uEclipse * 0.88);
        vec3 shdC = mix(uColorShadow, vec3(0.46, 0.14, 0.16), uEclipse * 0.88);
        vec3 irid = mix(vec3(0.84, 0.96, 1.00), vec3(1.00, 0.52, 0.40), uEclipse * 0.85);
        vec3 col = mix(shdC, litC, moonShade * 0.65 + fresnel * 0.62 + borderGlow * 0.35);
        col += irid * fresnel * borderGlow * 0.18;
        col *= 0.96 + 0.035 * sin(vUv.x * 22.0 - uTime * 1.4);

        float satinResponse = mix(0.92, 0.68, uRoughness);
        float alpha = uOpacity * edgeMask * tipMask * (0.34 + 0.34 * fresnel + borderGlow * 0.12) * satinResponse;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
  });
}

// Whisper-thin lunar nimbus & soft mist aura (logdepthbuf compliant)
function createHaloMaterial(colorHex = 0xcfe8ff, opacity = 0.24, mode = 'nimbus') {
  const modeId = mode === 'mist' ? 1.0 : mode === 'god' ? 2.0 : 0.0;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uMode: { value: modeId },
    },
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
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uMode;
      varying vec2 vUv;

      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);

        float mask = 0.0;
        if (uMode > 0.5 && uMode < 1.5) {
          mask = exp(-r * r * 4.2) * smoothstep(1.0, 0.3, r);
        } else if (uMode > 1.5) {
          // Ancient Moon God slow breathing lunar halo behind throne backrest
          float core = exp(-r * r * 3.5) * 0.42;
          float rim = exp(-pow((r - 0.72) * 32.0, 2.0)) * 0.65;
          float breath = 0.38 + 0.62 * (0.5 + 0.5 * sin(uTime * 0.68));
          mask = (core + rim) * smoothstep(1.0, 0.80, r) * breath;
        } else {
          // Restrained hairline nimbus behind Moon Goddess head
          float core = exp(-r * r * 4.2) * 0.30;
          float hairline = exp(-pow((r - 0.76) * 48.0, 2.0)) * 0.48;
          float shimmer = 0.92 + 0.08 * sin(a * 4.0 + uTime * 0.55);
          mask = (core + hairline * shimmer) * smoothstep(1.0, 0.82, r);
        }

        float alpha = mask * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor * 1.1, alpha);
      }
    `,
  });
}

function createAuraMotes(count = 56, radius = 2.1, height = 4.3) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  let s = 1337;
  const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  for (let i = 0; i < count; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 0.45 + Math.pow(rand(), 0.75) * radius;
    positions[i * 3 + 0] = Math.cos(ang) * rad;
    positions[i * 3 + 1] = rand() * height;
    positions[i * 3 + 2] = Math.sin(ang) * rad;
    seeds[i * 3 + 0] = rand() * Math.PI * 2;
    seeds[i * 3 + 1] = 0.35 + rand() * 0.65;
    seeds[i * 3 + 2] = 0.5 + rand() * 1.1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height * 0.5, 0), Math.max(radius, height) + 1.5);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uHeight: { value: height },
      uColor: { value: new THREE.Color(0xe0f2ff) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uHeight;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float cycle = fract(p.y / uHeight + uTime * 0.042 * aSeed.y);
        p.y = cycle * uHeight;
        float drift = uTime * 0.42 * aSeed.y + aSeed.x;
        p.x += sin(drift) * 0.16;
        p.z += cos(drift * 0.85) * 0.16;

        vAlpha = sin(cycle * 3.14159) * (0.45 + 0.55 * sin(uTime * 1.7 + aSeed.x * 3.0));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((20.0 * aSeed.z) / max(-mv.z, 1.0), 1.5, 7.5);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uColor;
      varying float vAlpha;

      void main() {
        #include <logdepthbuf_fragment>
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float glow = exp(-d * d * 4.5) * smoothstep(1.0, 0.2, d);
        float a = glow * vAlpha * 0.58;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor * 1.25, a);
      }
    `,
  });

  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = true;
  return { pts, mat };
}

// ----------------------------------------------------------------------------
// Fitted Tang Celestial Pearl-Tassel Side Chains (步摇流苏珠帘 — V5 #187)
// Replaces the protruding fabric sheet completely with delicate antique-silver
// & luminous celadon pearl-tassel strands draping gracefully from the outer
// edges of her crescent tiara to temple clasps and down along her temples &
// cheekbones — leaving her sculpted porcelain face, lips & jawline unobstructed!
// ----------------------------------------------------------------------------
function buildGoddessFaceVeil() {
  const veilGroup = new THREE.Group();
  veilGroup.name = 'moonGoddess_buyaoTassels';

  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd4e2f0,
    roughness: 0.24,
    metalness: 0.82,
    emissive: new THREE.Color(0x22364e),
    emissiveIntensity: 0.24,
  });
  silverMat.userData = { skipPatina: true };

  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xb6e8e0,
    roughness: 0.20,
    metalness: 0.22,
    emissive: new THREE.Color(0x286860),
    emissiveIntensity: 0.42,
  });
  pearlMat.userData = { skipPatina: true };

  // Shared micro-geometries for ultra-lean draw calls
  const beadGeo = new THREE.SphereGeometry(0.0040, 8, 6);
  const dropGeo = new THREE.SphereGeometry(0.0054, 10, 8);
  dropGeo.scale(0.84, 1.85, 0.84);
  const capGeo = new THREE.ConeGeometry(0.0056, 0.010, 8);
  const claspGeo = new THREE.OctahedronGeometry(0.0092, 1);
  claspGeo.scale(0.75, 1.15, 0.65);

  const staticSilverParts = [];
  const staticPearlParts = [];
  const swayingStrands = [];

  for (const side of [-1, 1]) {
    // 1) Fitted curved antique-silver hair-clasp chain hugging snugly along her cranial hair curve
    //    from the lower side of the crescent tiara down to the temple clasp (ZERO floating wire in air!)
    const tiaraAnchor = new THREE.Vector3(side * 0.104, 3.516, -0.094);
    const templeClasp = new THREE.Vector3(side * 0.144, 3.318, -0.084);
    const swagCurve = new THREE.CatmullRomCurve3([
      tiaraAnchor,
      new THREE.Vector3(side * 0.120, 3.448, -0.088),
      new THREE.Vector3(side * 0.138, 3.382, -0.086),
      templeClasp,
    ]);
    staticSilverParts.push(new THREE.TubeGeometry(swagCurve, 12, 0.0015, 6, false));

    // Tiny chased antique-silver floral rosette & luminous celadon gem mounted snugly on temple hair
    const claspG = claspGeo.clone();
    claspG.translate(templeClasp.x, templeClasp.y, templeClasp.z);
    staticSilverParts.push(claspG);

    const claspGem = beadGeo.clone();
    claspGem.scale(1.30, 1.30, 1.12);
    claspGem.translate(templeClasp.x + side * 0.003, templeClasp.y, templeClasp.z - 0.004);
    staticPearlParts.push(claspGem);

    // 4 dainty celadon & silver pearls nestled along the hair-hugging tiara-to-temple chain
    for (let k = 1; k <= 4; k++) {
      const pt = swagCurve.getPoint(k / 5);
      const b = beadGeo.clone();
      b.scale(0.88, 0.88, 0.88);
      b.translate(pt.x, pt.y, pt.z);
      if (k % 2 === 0) staticPearlParts.push(b);
      else staticSilverParts.push(b);
    }

    // 2) Three tiered fitted pearl-tassel strands (三缕步摇流苏) draping snugly alongside her temples
    //    & cheek wisps — leaving her sculpted porcelain face, lips & jawline 100% clean & framed!
    const strandSpecs = [
      { ax: side * 0.140, ay: 3.316, az: -0.092, len: 0.165, dx: side * 0.006, dz: 0.010, beads: 5, phase: 0.0 },
      { ax: side * 0.148, ay: 3.312, az: -0.076, len: 0.240, dx: side * 0.008, dz: 0.012, beads: 7, phase: 0.7 },
      { ax: side * 0.156, ay: 3.306, az: -0.058, len: 0.305, dx: side * 0.010, dz: 0.014, beads: 9, phase: 1.4 },
    ];

    for (let si = 0; si < strandSpecs.length; si++) {
      const s = strandSpecs[si];
      const pivot = new THREE.Group();
      pivot.position.set(s.ax, s.ay, s.az);

      const sSilver = [];
      const sPearl = [];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(s.dx * 0.55, -s.len * 0.35, s.dz * 0.45),
        new THREE.Vector3(s.dx * 0.90, -s.len * 0.72, s.dz * 0.85),
        new THREE.Vector3(s.dx, -s.len, s.dz),
      ]);
      sSilver.push(new THREE.TubeGeometry(curve, 10, 0.0012, 6, false));

      for (let bi = 1; bi <= s.beads; bi++) {
        const t = bi / (s.beads + 1);
        const pt = curve.getPoint(t);
        const b = beadGeo.clone();
        const sc = bi === s.beads ? 1.12 : (bi % 2 === 0 ? 0.96 : 0.76);
        b.scale(sc, sc, sc);
        b.translate(pt.x, pt.y, pt.z);
        if (bi % 2 === 0 || bi === s.beads) sPearl.push(b);
        else sSilver.push(b);
      }

      // Chased antique-silver bell cap + luminous celadon jade teardrop finial at strand tip
      const tip = curve.getPoint(1.0);
      const cap = capGeo.clone();
      cap.translate(tip.x, tip.y - 0.003, tip.z);
      sSilver.push(cap);

      const drop = dropGeo.clone();
      const dScale = si === 2 ? 1.12 : si === 1 ? 1.0 : 0.86;
      drop.scale(dScale, dScale, dScale);
      drop.translate(tip.x, tip.y - 0.014 * dScale, tip.z);
      sPearl.push(drop);

      const silverMesh = new THREE.Mesh(safeMerge(sSilver), silverMat);
      const pearlMesh = new THREE.Mesh(safeMerge(sPearl), pearlMat);
      pivot.add(silverMesh, pearlMesh);
      veilGroup.add(pivot);
      swayingStrands.push({ pivot, side, phase: s.phase + (side > 0 ? 1.1 : 0.0), amp: 0.022 + si * 0.007 });
    }
  }

  const staticSilverMesh = new THREE.Mesh(safeMerge(staticSilverParts), silverMat);
  const staticPearlMesh = new THREE.Mesh(safeMerge(staticPearlParts), pearlMat);
  veilGroup.add(staticSilverMesh, staticPearlMesh);

  beadGeo.dispose();
  dropGeo.dispose();
  capGeo.dispose();
  claspGeo.dispose();

  const fullSilverEmit = new THREE.Color(0x162436);
  const bloodSilverEmit = new THREE.Color(0x3a1816);
  const fullPearlEmit = new THREE.Color(0x205852);
  const bloodPearlEmit = new THREE.Color(0x662c26);

  return {
    group: veilGroup,
    setEclipse(f) {
      const v = THREE.MathUtils.clamp(Number(f) || 0, 0, 1);
      silverMat.emissive.copy(fullSilverEmit).lerp(bloodSilverEmit, v);
      pearlMat.emissive.copy(fullPearlEmit).lerp(bloodPearlEmit, v);
    },
    update(t) {
      for (let i = 0; i < swayingStrands.length; i++) {
        const s = swayingStrands[i];
        s.pivot.rotation.z = Math.sin(t * 1.18 + s.phase) * s.amp;
        s.pivot.rotation.x = Math.cos(t * 0.92 + s.phase * 1.3) * (s.amp * 0.72);
      }
    },
  };
}

// ----------------------------------------------------------------------------
// Procedural Moon Goddess (月之女神) — ~3.55m tall, local forward = -Z
// Clear articulated human silhouette (neck/shoulders/waist/arms holding ribbon,
// slender pleated column skirt with deep shadow folds), shaded white (not flat glow!).
// ----------------------------------------------------------------------------
function buildProceduralMoonGoddess(silkTex, faceTex, moonDirWorld) {
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'moonGoddess_procedural';

  // Low self-illumination + crisp silver-white moon-side rim so her over-the-shoulder
  // silhouette, draped shoulders, and long pooling podium train read as icy radiant silk!
  const robeMat = new THREE.MeshStandardMaterial({
    map: silkTex.map,
    bumpMap: silkTex.bumpMap,
    bumpScale: 0.024,
    color: 0xedf3fc,
    roughness: 0.52,
    metalness: 0.02,
    emissive: new THREE.Color(0x6e90bd),
    emissiveIntensity: 0.09,
  });
  const robeUniforms = addDirectionalMoonRim(robeMat, moonDirWorld, {
    rimColor: 0xeef6ff,
    rimStrength: 0.58,
    rimPower: 2.55,
    hemFlutter: true,
    plazaBounce: 0.10,
    iceSheen: 0.14,
  });

  const sashSilkMat = new THREE.MeshStandardMaterial({
    color: 0xdceafb,
    roughness: 0.42,
    metalness: 0.02,
    emissive: new THREE.Color(0x5c82b4),
    emissiveIntensity: 0.08,
    alphaMap: silkTex.gauzeAlphaMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.74,
    side: THREE.DoubleSide,
  });
  const sashUniforms = addDirectionalMoonRim(sashSilkMat, moonDirWorld, {
    rimColor: 0xe8f4ff,
    rimStrength: 0.86,
    rimPower: 2.15,
    plazaBounce: 0.24,
    iceSheen: 0.22,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    color: 0xfbfdff,
    roughness: 0.42,
    metalness: 0.02,
    emissive: new THREE.Color(0x9ab5d8),
    emissiveIntensity: 0.08,
  });
  const faceUniforms = addDirectionalMoonRim(faceMat, moonDirWorld, {
    rimColor: 0xd9e8f6,
    rimStrength: 0.32,
    rimPower: 2.65,
    plazaBounce: 0.07,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fd,
    roughness: 0.44,
    metalness: 0.02,
    emissive: new THREE.Color(0x92aecf),
    emissiveIntensity: 0.07,
  });
  const skinUniforms = addDirectionalMoonRim(skinMat, moonDirWorld, { rimColor: 0xe6f2ff, rimStrength: 0.64, rimPower: 2.2, plazaBounce: 0.24 });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x0d1322,
    roughness: 0.28,
    metalness: 0.30,
    emissive: new THREE.Color(0x0b1528),
    emissiveIntensity: 0.02,
    side: THREE.DoubleSide,
  });
  const hairUniforms = addDirectionalMoonRim(hairMat, moonDirWorld, { rimColor: 0xc8e6ff, rimStrength: 1.32, rimPower: 2.15 });

  const silverJadeMat = new THREE.MeshStandardMaterial({
    color: 0xf0f7ff,
    roughness: 0.18,
    metalness: 0.82,
    emissive: new THREE.Color(0x9ac8f8),
    emissiveIntensity: 0.26,
  });

  // 1) Slender Human Tang Figure & Pleated Column 齐胸襦裙 (NO cone flare!)
  // Defined bust -> narrow high waist -> gentle hip curve -> tall vertical pleated drape
  const bodyProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.49, 0.01), // slender graceful column hem (NOT wide cone!)
    new THREE.Vector2(0.44, 0.32),
    new THREE.Vector2(0.39, 0.90),
    new THREE.Vector2(0.35, 1.48),
    new THREE.Vector2(0.33, 1.88), // hip curve
    new THREE.Vector2(0.24, 2.18), // distinct slender waist
    new THREE.Vector2(0.21, 2.32), // cinched high-waist 齐胸 sash indentation
    new THREE.Vector2(0.26, 2.54), // sculpted bust/bodice
    new THREE.Vector2(0.24, 2.68), // upper chest
    new THREE.Vector2(0.14, 2.76), // collarbone ledge
  ];
  const skirtGeo = new THREE.LatheGeometry(bodyProfile, 60);
  const posAttr = skirtGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);

    // Realistic human elliptical torso/hip cross-section (wider across X, slimmer in Z)
    if (y > 1.35) {
      const t = THREE.MathUtils.clamp((y - 1.35) / 1.3, 0, 1);
      x *= 1.0 + 0.16 * t;
      z *= 1.0 - 0.24 * t;
    }

    // Smooth sculpted bodice above waist; graceful vertical shadow-catching silk pleats BELOW high waist!
    // (Note: THREE.MathUtils.smoothstep requires min < max!)
    const skirtWeight = 1.0 - THREE.MathUtils.smoothstep(y, 0.25, 2.24);
    const pleatAmp = skirtWeight * 0.044;
    const pleat = Math.sin(ang * 14 + y * 0.45) * pleatAmp
                + Math.sin(ang * 28) * pleatAmp * 0.22;
    if (r > 0.04) {
      x += (x / r) * pleat;
      z += (z / r) * pleat;
    }

    // Dramatic long court silk train pooling behind her on the marble podium (+Z local -> North toward over-the-shoulder camera!)
    const hemT = Math.pow(THREE.MathUtils.clamp(1.0 - y / 1.75, 0, 1), 1.65);
    if (z > -0.05) {
      const backWeight = THREE.MathUtils.smoothstep(z, -0.05, 0.34);
      const trainSweep = hemT * backWeight;
      z += trainSweep * 2.95;
      // Graceful S-curve fan & ripple where the long silk pools onto the marble floor
      x *= 1.0 + trainSweep * 0.95;
      x += Math.pow(trainSweep, 1.4) * 0.42;
      if (y < 0.25) {
        y = Math.max(0.015, y + Math.sin(ang * 10 + z * 2.2) * 0.035 * trainSweep);
      }
    }

    posAttr.setXYZ(i, x, y, z);
  }
  skirtGeo.computeVertexNormals();

  const robeParts = [skirtGeo];

  // Seamless draped Tang shoulder mantle (云肩/披肩) bridging neck, shoulders & upper arms
  // so silhouette from behind & 3/4 side is pure continuous sloped silk with zero shoulder/elbow balls!
  const shoulderDrape = new THREE.LatheGeometry([
    new THREE.Vector2(0.11, 2.86),
    new THREE.Vector2(0.28, 2.78),
    new THREE.Vector2(0.41, 2.66),
    new THREE.Vector2(0.42, 2.50),
    new THREE.Vector2(0.32, 2.34),
  ], 36);
  shoulderDrape.scale(1.16, 1.0, 0.80);
  shoulderDrape.translate(0, 0, 0.01);
  robeParts.push(shoulderDrape);

  // Articulated arms emerging smoothly from inside the draped shoulder mantle (zero bare caps!)
  const rightArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, 2.60, 0.005),
    new THREE.Vector3(-0.42, 2.30, -0.06),
    new THREE.Vector3(-0.55, 2.10, -0.22),
    new THREE.Vector3(-0.62, 2.18, -0.34),
  ]);
  const leftArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 2.60, 0.005),
    new THREE.Vector3(0.41, 2.32, -0.02),
    new THREE.Vector3(0.35, 2.16, -0.20),
    new THREE.Vector3(0.16, 2.26, -0.32),
  ]);
  robeParts.push(new THREE.TubeGeometry(rightArmCurve, 18, 0.072, 12, false));
  robeParts.push(new THREE.TubeGeometry(leftArmCurve, 18, 0.072, 12, false));

  const robeMesh = new THREE.Mesh(safeMerge(robeParts), robeMat);
  robeMesh.castShadow = true;
  robeMesh.receiveShadow = true;
  robeMesh.userData.materialTag = 'marble';
  bodyGroup.add(robeMesh);

  // 2) Flowing translucent wide Tang sleeves (大袖衫) & sweeping multi-fold court train veil pooling on podium
  const gauzeParts = [];

  // Right wide sleeve billowing slightly forward toward the stair (-Z)
  gauzeParts.push(buildRibbonGeometry([
    new THREE.Vector3(-0.46, 2.26, -0.08),
    new THREE.Vector3(-0.56, 1.78, -0.24),
    new THREE.Vector3(-0.64, 1.24, -0.32),
    new THREE.Vector3(-0.74, 0.72, -0.48),
  ], (u) => 0.18 + u * 0.30, 20, 3));

  // Left wide sleeve billowing slightly forward toward the stair (-Z)
  gauzeParts.push(buildRibbonGeometry([
    new THREE.Vector3(0.42, 2.26, -0.08),
    new THREE.Vector3(0.48, 1.76, -0.22),
    new THREE.Vector3(0.54, 1.22, -0.30),
    new THREE.Vector3(0.64, 0.68, -0.44),
  ], (u) => 0.18 + u * 0.30, 20, 3));

  // Twin slender vertical front silk sash ribbons (绶带)
  for (const side of [-1, 1]) {
    gauzeParts.push(buildRibbonGeometry([
      new THREE.Vector3(side * 0.06, 2.30, -0.22),
      new THREE.Vector3(side * 0.08, 1.66, -0.30),
      new THREE.Vector3(side * 0.11, 0.92, -0.37),
      new THREE.Vector3(side * 0.14, 0.18, -0.44),
    ], (u) => 0.062 + u * 0.032, 18, 2));
  }

  // Sweeping outer translucent silk court cape & long train pooling 3.6m across the marble behind her (+Z),
  // kept cleanly underneath her cascading waterfall back hair above y=1.4m so hair drapes outside the cloak!
  gauzeParts.push(buildRibbonGeometry([
    new THREE.Vector3(0.0,  2.66, 0.10),
    new THREE.Vector3(0.04, 1.96, 0.24),
    new THREE.Vector3(0.12, 1.12, 0.78),
    new THREE.Vector3(0.24, 0.24, 1.88),
    new THREE.Vector3(0.38, 0.05, 2.98),
    new THREE.Vector3(0.55, 0.03, 3.85),
  ], (u) => 0.42 + u * 1.44, 34, 6));

  const gauzeMesh = new THREE.Mesh(safeMerge(gauzeParts), sashSilkMat);
  gauzeMesh.receiveShadow = true;
  bodyGroup.add(gauzeMesh);

  // 3) Serene Porcelain Face (dedicated UV-mapped mesh for crisp readable features!)
  const headGeo = new THREE.SphereGeometry(0.182, 32, 24);
  headGeo.scale(0.84, 1.12, 0.92);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    if (y < 0) {
      const chinT = Math.abs(y) / 0.205;
      x *= 1.0 - chinT * 0.34;
      if (z < 0) z *= 1.0 + chinT * 0.06;
    }
    // Refined nose bridge along local -Z
    if (z < -0.105 && Math.abs(x) < 0.030 && y > -0.055 && y < 0.045) {
      z -= (1.0 - Math.abs(x) / 0.030) * 0.025;
    }
    // Delicate cheekbones & calm brow arch
    if (z < -0.09 && Math.abs(x) < 0.10 && y > 0.032 && y < 0.072) {
      z -= Math.cos((x / 0.10) * Math.PI * 0.5) * 0.012;
    }
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.rotation.x = -0.08; // gently gazing down the stair
  headMesh.position.set(0, 3.20, -0.03);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  bodyGroup.add(headMesh);

  // Porcelain neck, upper collarbone chest (齐胸襦裙 décolletage), & poised hands
  const skinParts = [];
  const neck = new THREE.CylinderGeometry(0.062, 0.078, 0.32, 16);
  neck.translate(0, 2.93, -0.02);
  skinParts.push(neck);

  // Delicate bare collarbone/upper-chest blend above the high-waisted bodice
  const chestSkin = new THREE.SphereGeometry(0.165, 20, 14);
  chestSkin.scale(1.08, 0.52, 0.56);
  chestSkin.translate(0, 2.74, -0.025);
  skinParts.push(chestSkin);

  // Right poised hand (local -X) lightly grazing/holding the floating 披帛 ribbon
  const rWrist = new THREE.CylinderGeometry(0.034, 0.042, 0.14, 10);
  rWrist.rotateZ(0.42);
  rWrist.rotateX(-0.55);
  rWrist.translate(-0.61, 2.15, -0.32);
  skinParts.push(rWrist);

  const rHand = new THREE.SphereGeometry(0.044, 12, 10);
  rHand.scale(0.62, 1.38, 0.45);
  rHand.rotateZ(0.35);
  rHand.rotateX(-0.35);
  rHand.translate(-0.64, 2.22, -0.37);
  skinParts.push(rHand);

  // Left poised hand (local +X) gracefully raised near waist/chest
  const lWrist = new THREE.CylinderGeometry(0.034, 0.042, 0.14, 10);
  lWrist.rotateZ(-0.68);
  lWrist.rotateX(-0.35);
  lWrist.translate(0.20, 2.24, -0.30);
  skinParts.push(lWrist);

  const lHand = new THREE.SphereGeometry(0.044, 12, 10);
  lHand.scale(0.62, 1.35, 0.45);
  lHand.rotateZ(-0.55);
  lHand.translate(0.13, 2.29, -0.34);
  skinParts.push(lHand);

  const skinMesh = new THREE.Mesh(safeMerge(skinParts), skinMat);
  skinMesh.castShadow = true;
  skinMesh.receiveShadow = true;
  bodyGroup.add(skinMesh);

  // 4) Regal Classical Tang Swept Coiffure (云髻 — fuller natural hair mass, NO mouse-ear loops!)
  const hairParts = [];
  const hairCap = new THREE.SphereGeometry(0.198, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.68);
  hairCap.scale(0.95, 1.10, 1.04);
  hairCap.rotateX(0.34);
  hairCap.translate(0, 3.24, 0.015);
  hairParts.push(hairCap);

  // Soft sculpted side-swept hair volume framing her temples & jawline gracefully
  for (const side of [-1, 1]) {
    const temple = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.135, 3.30, -0.05),
      new THREE.Vector3(side * 0.175, 3.14, -0.01),
      new THREE.Vector3(side * 0.165, 2.95, 0.05),
      new THREE.Vector3(side * 0.195, 2.66, 0.13),
    ]);
    hairParts.push(new THREE.TubeGeometry(temple, 14, 0.044, 8, false));

    // Soft voluminous side chignon swell (云鬓)
    const cheekSwell = new THREE.SphereGeometry(0.088, 12, 10);
    cheekSwell.scale(0.75, 1.25, 1.05);
    cheekSwell.translate(side * 0.145, 3.28, 0.04);
    hairParts.push(cheekSwell);
  }

  // Tall noble classical Tang high topknot (高云髻) sweeping slightly asymmetrically backward
  const chignonBase = new THREE.SphereGeometry(0.135, 18, 14);
  chignonBase.scale(0.92, 1.32, 0.96);
  chignonBase.rotateX(0.18);
  chignonBase.translate(0.01, 3.47, 0.04);
  hairParts.push(chignonBase);

  const chignonCrest = new THREE.SphereGeometry(0.105, 16, 12);
  chignonCrest.scale(0.88, 1.28, 0.85);
  chignonCrest.rotateZ(-0.18);
  chignonCrest.rotateX(0.26);
  chignonCrest.translate(0.03, 3.60, 0.08);
  hairParts.push(chignonCrest);

  // Sleek continuous sculpted cascading back hair sheet (长发如瀑 — seamless flowing ink-silk mass resting cleanly OVER her outer cloak!)
  const hairSheetGeo = buildRibbonGeometry([
    new THREE.Vector3(0.0,  3.28, 0.13),
    new THREE.Vector3(0.0,  2.86, 0.27),
    new THREE.Vector3(0.01, 2.34, 0.35),
    new THREE.Vector3(0.02, 1.82, 0.44),
    new THREE.Vector3(0.04, 1.42, 0.56),
  ], (u) => {
    // Broad graceful volume across shoulders tapering softly to a feathered hem
    const shoulderFull = 0.28 + Math.sin(u * Math.PI * 0.85) * 0.18;
    const tipTaper = 1.0 - Math.pow(u, 3.2) * 0.48;
    return shoulderFull * tipTaper;
  }, 28, 12);
  // Sculpt gentle thickness & soft longitudinal silk waves across the hair sheet
  const hsp = hairSheetGeo.attributes.position;
  const hsu = hairSheetGeo.attributes.uv;
  for (let i = 0; i < hsp.count; i++) {
    const u = hsu.getX(i), v = hsu.getY(i);
    const edgeCurve = Math.sin(v * Math.PI); // thicker & domed along spine center
    // Longitudinal raised locks catching cool moonlight rim from plaza OTS distance
    const strandRipple =
      Math.sin(v * Math.PI * 11.0 + u * 1.8) * 0.024 * edgeCurve +
      Math.sin(v * Math.PI * 19.0 - u * 2.6) * 0.008 * edgeCurve;
    // Slight forward wrap near shoulders + smooth crown thickness
    const zPush = edgeCurve * 0.075 + strandRipple;
    const yDip = (1.0 - edgeCurve) * 0.04 * u;
    hsp.setXYZ(i, hsp.getX(i), hsp.getY(i) - yDip, hsp.getZ(i) + zPush);
  }
  hairSheetGeo.computeVertexNormals();
  hairParts.push(hairSheetGeo);

  const hairMesh = new THREE.Mesh(safeMerge(hairParts), hairMat);
  hairMesh.castShadow = true;
  bodyGroup.add(hairMesh);

  // 5) Gleaming Upturned Silver Crescent Moon Diadem, Hairpin (swappable w/ V2 goddess_crown.glb!) & Waist Belt
  const headOrnamentParts = [];

  const crescentShape = new THREE.Shape();
  const rOut = 0.155;
  const rIn = 0.135;
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(-Math.PI * 0.12, -Math.PI * 0.88, i / steps);
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) crescentShape.moveTo(x, y);
    else crescentShape.lineTo(x, y);
  }
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(-Math.PI * 0.88, -Math.PI * 0.12, i / steps);
    const x = Math.cos(a) * rIn;
    const y = Math.sin(a) * rIn + 0.052;
    crescentShape.lineTo(x, y);
  }
  crescentShape.closePath();

  const crescentGeo = new THREE.ExtrudeGeometry(crescentShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  crescentGeo.translate(0, 3.55, -0.155);
  headOrnamentParts.push(crescentGeo);

  // Single regal asymmetric low-angle Tang jade-silver hairpin (玉簪) piercing her 云髻 (@critic #49.2)
  const mainPin = new THREE.CylinderGeometry(0.006, 0.011, 0.44, 8);
  mainPin.rotateZ(1.24);
  mainPin.rotateY(0.18);
  mainPin.translate(-0.02, 3.50, 0.07);
  headOrnamentParts.push(mainPin);

  const pinFinial = new THREE.SphereGeometry(0.026, 10, 8);
  pinFinial.scale(1.25, 0.9, 0.9);
  pinFinial.translate(-0.23, 3.57, 0.04);
  headOrnamentParts.push(pinFinial);

  const pinDrop = new THREE.ConeGeometry(0.014, 0.09, 8);
  pinDrop.rotateX(Math.PI);
  pinDrop.translate(-0.23, 3.50, 0.04);
  headOrnamentParts.push(pinDrop);

  const headOrnamentMesh = new THREE.Mesh(safeMerge(headOrnamentParts), silverJadeMat);
  bodyGroup.add(headOrnamentMesh);

  // Cinched silver high-waist belt & carved jade pendant
  const waistOrnamentParts = [];
  const belt = new THREE.TorusGeometry(0.215, 0.018, 10, 36);
  belt.rotateX(Math.PI * 0.5);
  belt.scale(1.16, 1.0, 0.80);
  belt.translate(0, 2.31, -0.01);
  waistOrnamentParts.push(belt);

  const jadePendant = new THREE.TorusGeometry(0.048, 0.013, 8, 20);
  jadePendant.translate(0, 2.15, -0.215);
  waistOrnamentParts.push(jadePendant);

  const ornamentMesh = new THREE.Mesh(safeMerge(waistOrnamentParts), silverJadeMat);
  bodyGroup.add(ornamentMesh);

  return {
    bodyGroup,
    robeUniforms,
    rimUniforms: [robeUniforms, sashUniforms, faceUniforms, skinUniforms, hairUniforms],
    headOrnamentMesh,
  };
}

// Soft grounded podium contact AO decal beneath Moon Goddess hem & pooling train
// Uses NormalBlending (zero hard disc edge!) + polygonOffset so it never Z-fights the marble medallion.
function buildGoddessHemContactDecal() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx2d = canvas.getContext('2d');
  const gradient = ctx2d.createRadialGradient(
    size * 0.5, size * 0.5, 0,
    size * 0.5, size * 0.5, size * 0.5
  );
  gradient.addColorStop(0.00, 'rgba(8, 15, 32, 0.48)');
  gradient.addColorStop(0.36, 'rgba(12, 22, 44, 0.28)');
  gradient.addColorStop(0.70, 'rgba(16, 28, 52, 0.09)');
  gradient.addColorStop(1.00, 'rgba(16, 28, 52, 0.00)');

  ctx2d.fillStyle = gradient;
  ctx2d.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;

  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
  material.userData = { skipPatina: true };

  const decal = new THREE.Mesh(new THREE.CircleGeometry(1.18, 48), material);
  decal.name = 'moonGoddess_hemContactDecal';
  decal.rotation.x = -Math.PI * 0.5;
  decal.position.set(0.06, 0.012, 0.58);
  decal.scale.set(1.25, 1.88, 1.0);
  decal.renderOrder = 1;
  return decal;
}

// ----------------------------------------------------------------------------
// Moon Goddess Celestial FX (kept even if Tripo GLB or V4 GLB replaces body!)
// Delicate tapered wind-swayed silk 披帛 ribbons (5-8cm primary, 4-6cm secondary)
// + restrained cold frost motes + 1 PointLight key (within <= 2 story budget).
// ----------------------------------------------------------------------------
function buildMoonGoddessFX(moonDirWorld) {
  const fxGroup = new THREE.Group();
  fxGroup.name = 'moonGoddess_fx';

  const ribbonLeftPts = [
    new THREE.Vector3(-0.22, 2.76,  0.18),
    new THREE.Vector3( 0.18, 2.78,  0.20),
    new THREE.Vector3( 0.42, 2.52, -0.16),
    new THREE.Vector3( 0.78, 2.60, -0.88),
    new THREE.Vector3( 1.18, 2.74, -1.78),
    new THREE.Vector3( 1.56, 2.58, -2.72),
  ];

  const ribbonRightPts = [
    new THREE.Vector3( 0.16, 2.72,  0.16),
    new THREE.Vector3(-0.24, 2.66,  0.08),
    new THREE.Vector3(-0.50, 2.40, -0.26),
    new THREE.Vector3(-0.34, 2.26, -0.88),
    new THREE.Vector3( 0.04, 2.20, -1.68),
    new THREE.Vector3( 0.46, 2.04, -2.48),
  ];

  const piboMat1 = createPiboMaterial(moonDirWorld, 0.0, 0.68);
  const piboMat2 = createPiboMaterial(moonDirWorld, 1.8, 0.54);

  const pibo1 = new THREE.Mesh(
    buildRibbonGeometry(ribbonLeftPts, (u) => 0.056 + 0.032 * Math.sin(u * Math.PI * 0.90), 72, 3),
    piboMat1
  );
  const pibo2 = new THREE.Mesh(
    buildRibbonGeometry(ribbonRightPts, (u) => 0.046 + 0.026 * Math.sin(u * Math.PI * 0.88), 64, 3),
    piboMat2
  );
  pibo1.name = 'moonGoddess_pibo_primary';
  pibo2.name = 'moonGoddess_pibo_secondary';
  pibo1.renderOrder = 3;
  pibo2.renderOrder = 3;
  fxGroup.add(pibo1, pibo2);

  const motes = createAuraMotes(30, 1.65, 3.85);
  fxGroup.add(motes.pts);

  // Real PointLight #1 (of 2 story budget): restrained 3/4 moon-side Rembrandt key
  // (local +X = world -X moon side) sculpting facial planes, silk folds & 步摇 silver tassels!
  const auraLight = new THREE.PointLight(0xd2e2f2, 0.88, 8.2, 1.88);
  auraLight.position.set(0.76, 3.42, -0.92);
  fxGroup.add(auraLight);

  const auraFullCol = new THREE.Color(0xd2e2f2);
  const auraBloodCol = new THREE.Color(0xff7e62);
  const moteFullCol = new THREE.Color(0xdceeff);
  const moteBloodCol = new THREE.Color(0xff9074);
  let eclipseF = 0;

  return {
    fxGroup,
    setEclipse(f) {
      eclipseF = THREE.MathUtils.clamp(Number(f) || 0, 0, 1);
      piboMat1.uniforms.uEclipse.value = eclipseF;
      piboMat2.uniforms.uEclipse.value = eclipseF;
      motes.mat.uniforms.uColor.value.copy(moteFullCol).lerp(moteBloodCol, eclipseF);
      auraLight.color.copy(auraFullCol).lerp(auraBloodCol, eclipseF);
    },
    update(t) {
      piboMat1.uniforms.uTime.value = t;
      piboMat2.uniforms.uTime.value = t;
      motes.mat.uniforms.uTime.value = t;
      auraLight.intensity = (0.86 + Math.sin(t * 0.9) * 0.04) * (1.0 - eclipseF * 0.24);
    },
  };
}

// ----------------------------------------------------------------------------
// Monumental Moon God (月神) — ~6.4m seated figure on ~9.2m carved stele throne
// Addresses #26 & R1-P1-05:
//   - Bigger colossal presence on dais, unmistakable imperial 冕冠 crown silhouette
//   - Carved ring-holed celadon-jade 玉璧 (emissiveIntensity <= 0.20, NOT a white bulb!)
//   - Analytical key-light shader radiating from the 玉璧 illuminates god + throne
//     screen relief in deep hall darkness (0 extra PointLights!)
// ----------------------------------------------------------------------------
function buildMoonGodThrone(stoneTex, orbWorldPos, brazierPositions) {
  const throneGroup = new THREE.Group();
  throneGroup.name = 'moonGod_throne';
  throneGroup.userData.patina = 'marble';

  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x4b5870,
    roughness: 0.66,
    metalness: 0.20,
    emissive: new THREE.Color(0x101828),
    emissiveIntensity: 0.14,
  });
  const throneOrbLight = addOrbKeyLightShader(darkStoneMat, orbWorldPos, {
    keyColor: 0x9cd2de,
    keyStrength: 1.55,
    rimStrength: 0.34,
    brazierPositions,
    brazierStrength: 0.85,
  });

  const trimJadeMat = new THREE.MeshStandardMaterial({
    color: 0x9ec4cc,
    roughness: 0.32,
    metalness: 0.42,
    emissive: new THREE.Color(0x669cb2),
    emissiveIntensity: 0.22,
  });
  const trimOrbLight = addOrbKeyLightShader(trimJadeMat, orbWorldPos, {
    keyColor: 0xbce6ee,
    keyStrength: 1.35,
    rimStrength: 0.25,
    brazierPositions,
    brazierStrength: 0.55,
  });

  const stoneParts = [];

  // Monumental stepped dark-obsidian throne dais (stays within 5.4m footprint < 6m clear space)
  const step1 = new THREE.BoxGeometry(5.2, 0.50, 4.4);
  step1.translate(0, 0.25, 0.15);
  stoneParts.push(step1);

  const step2 = new THREE.BoxGeometry(4.3, 0.54, 3.6);
  step2.translate(0, 0.77, 0.20);
  stoneParts.push(step2);

  // Heavy throne seat
  const seat = new THREE.BoxGeometry(3.2, 1.55, 2.5);
  seat.translate(0, 1.80, 0.42);
  stoneParts.push(seat);

  // Massive carved armrests with cloud-scroll volutes
  for (const side of [-1, 1]) {
    const armWall = new THREE.BoxGeometry(0.56, 2.05, 2.75);
    armWall.translate(side * 1.76, 2.50, 0.36);
    stoneParts.push(armWall);

    const armCap = new THREE.BoxGeometry(0.74, 0.28, 2.95);
    armCap.translate(side * 1.76, 3.62, 0.32);
    stoneParts.push(armCap);

    const volute = new THREE.CylinderGeometry(0.28, 0.28, 0.76, 14);
    volute.rotateZ(Math.PI * 0.5);
    volute.translate(side * 1.76, 3.58, -1.14);
    stoneParts.push(volute);
  }

  // Towering monumental carved stele screen (~9.2m tall) — readable inside the dark hall!
  const backLower = new THREE.BoxGeometry(4.4, 6.7, 0.68);
  backLower.translate(0, 4.38, 1.76);
  stoneParts.push(backLower);

  const backUpper = new THREE.BoxGeometry(3.3, 1.55, 0.60);
  backUpper.translate(0, 8.10, 1.76);
  stoneParts.push(backUpper);

  // Stepped archaic imperial gable crest atop throne screen
  const backCrest = new THREE.BoxGeometry(2.1, 0.65, 0.52);
  backCrest.translate(0, 9.05, 1.76);
  stoneParts.push(backCrest);

  // Flanking carved pillar posts & projecting horizontal relief cornices (catch orb key light!)
  for (const side of [-1, 1]) {
    const pillar = new THREE.BoxGeometry(0.46, 7.6, 0.88);
    pillar.translate(side * 2.18, 4.75, 1.72);
    stoneParts.push(pillar);
  }
  const cornice1 = new THREE.BoxGeometry(4.9, 0.26, 0.96);
  cornice1.translate(0, 7.62, 1.66);
  stoneParts.push(cornice1);

  const throneMesh = new THREE.Mesh(safeMerge(stoneParts), darkStoneMat);
  throneMesh.castShadow = true;
  throneMesh.receiveShadow = true;
  throneMesh.userData.patina = 'marble';
  throneGroup.add(throneMesh);

  // Inlaid carved lunar phase relief rings & radiating carved rays on throne backrest
  const trimParts = [];
  const outerRing = new THREE.TorusGeometry(1.88, 0.072, 10, 56);
  outerRing.translate(0, 5.75, 1.38);
  trimParts.push(outerRing);

  const midRing = new THREE.TorusGeometry(1.42, 0.042, 8, 48);
  midRing.translate(0, 5.75, 1.38);
  trimParts.push(midRing);

  // 12 carved lunar phase relief nodules & fine radial relief spokes
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const dot = new THREE.SphereGeometry(0.082, 10, 8);
    dot.translate(Math.cos(ang) * 1.65, 5.75 + Math.sin(ang) * 1.65, 1.36);
    trimParts.push(dot);

    const spoke = new THREE.BoxGeometry(0.045, 0.42, 0.05);
    spoke.rotateZ(ang - Math.PI * 0.5);
    spoke.translate(Math.cos(ang) * 1.65, 5.75 + Math.sin(ang) * 1.65, 1.40);
    trimParts.push(spoke);
  }

  const trimMesh = new THREE.Mesh(safeMerge(trimParts), trimJadeMat);
  throneGroup.add(trimMesh);

  return { throneGroup, trimJadeMat, throneOrbLight, trimOrbLight };
}

function buildProceduralMoonGod(stoneTex, jadeTex, orbWorldPos) {
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'moonGod_procedural';

  const robeMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x5c6d86,
    roughness: 0.62,
    metalness: 0.14,
    emissive: new THREE.Color(0x132036),
    emissiveIntensity: 0.12,
  });
  const robeOrbLight = addOrbKeyLightShader(robeMat, orbWorldPos, {
    keyColor: 0xaadbe6,
    keyStrength: 1.75,
    rimStrength: 0.36,
  });

  const paleJadeMat = new THREE.MeshStandardMaterial({
    color: 0xd4e2f0,
    roughness: 0.42,
    metalness: 0.10,
    emissive: new THREE.Color(0x283e5c),
    emissiveIntensity: 0.14,
  });
  const jadeOrbLight = addOrbKeyLightShader(paleJadeMat, orbWorldPos, {
    keyColor: 0xc2eaf0,
    keyStrength: 1.95,
    rimStrength: 0.42,
  });

  // Carved ring-holed celadon-jade 玉璧 — restrained emissiveIntensity <= 0.20 (per R1-P1-05!)
  const biDiscMat = new THREE.MeshStandardMaterial({
    map: jadeTex,
    color: 0xa4d0c8,
    roughness: 0.28,
    metalness: 0.18,
    emissive: new THREE.Color(0x7cc8c4),
    emissiveIntensity: 0.16,
  });

  // Crown silver trim & hanging jade bead veil (玉旒)
  const crownTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4e8f8,
    roughness: 0.26,
    metalness: 0.62,
    emissive: new THREE.Color(0x74a8d8),
    emissiveIntensity: 0.28,
  });
  const crownOrbLight = addOrbKeyLightShader(crownTrimMat, orbWorldPos, {
    keyColor: 0xc8ecff,
    keyStrength: 1.5,
    rimStrength: 0.48,
  });

  const robeParts = [];

  // Monumental seated lower robes cascading in deep carved architectural folds
  const lowerRobe = new THREE.CylinderGeometry(1.06, 1.68, 2.75, 36, 12);
  const lp = lowerRobe.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    let x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i);
    const ang = Math.atan2(z, x);
    const lapT = THREE.MathUtils.smoothstep(y, -0.45, 1.25);
    const fold = Math.sin(ang * 14) * 0.08 + Math.cos(ang * 7) * 0.04;
    x *= 1.18;
    z *= 0.92;
    if (z < 0) z -= lapT * 0.68 * (0.65 + 0.35 * Math.cos(x * 1.2));
    x += Math.cos(ang) * fold;
    z += Math.sin(ang) * fold;
    lp.setXYZ(i, x, y, z);
  }
  lowerRobe.computeVertexNormals();
  lowerRobe.translate(0, 2.25, -0.14);
  robeParts.push(lowerRobe);

  // Unified sculpted monumental torso + sloped imperial shoulders (NO flat-topped barrel cylinder!)
  const torsoAndShoulders = new THREE.LatheGeometry([
    new THREE.Vector2(1.18, 2.90),
    new THREE.Vector2(1.26, 3.65),
    new THREE.Vector2(1.48, 4.30),
    new THREE.Vector2(1.52, 4.74), // broad imposing imperial shoulders
    new THREE.Vector2(1.24, 5.04), // natural sloped shoulder trapezius
    new THREE.Vector2(0.76, 5.26), // high imperial collar base
    new THREE.Vector2(0.38, 5.38), // snug collar around neck
  ], 32);
  torsoAndShoulders.scale(1.12, 1.0, 0.74);
  torsoAndShoulders.translate(0, 0, 0.36);
  robeParts.push(torsoAndShoulders);

  // Layered V-shaped crossed ceremonial robe lapels (交领) framing chest & neck (@critic #29.1)
  for (const side of [-1, 1]) {
    const lapelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.42, 5.34, 0.08),
      new THREE.Vector3(side * 0.56, 4.86, -0.48),
      new THREE.Vector3(side * 0.16, 4.24, -0.68),
      new THREE.Vector3(-side * 0.18, 3.74, -0.74),
    ]);
    robeParts.push(new THREE.TubeGeometry(lapelCurve, 14, 0.125, 8, false));
  }

  // Broad draped ceremonial knees beneath lower robes
  for (const side of [-1, 1]) {
    const kneeDrape = new THREE.SphereGeometry(0.66, 16, 14);
    kneeDrape.scale(0.95, 1.12, 1.15);
    kneeDrape.translate(side * 0.78, 2.86, -0.74);
    robeParts.push(kneeDrape);
  }

  // Heavy draped sleeves arching forward to cradle the carved celadon 玉璧
  for (const side of [-1, 1]) {
    const sleeveCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.24, 4.88, 0.28),
      new THREE.Vector3(side * 1.62, 4.30, 0.06),
      new THREE.Vector3(side * 1.50, 3.74, -0.46),
      new THREE.Vector3(side * 0.78, 3.68, -0.96),
    ]);
    robeParts.push(new THREE.TubeGeometry(sleeveCurve, 20, 0.34, 12, false));
  }

  // Ceremonial front apron panel (蔽膝) cascading vertically between knees
  const apron = new THREE.BoxGeometry(0.76, 2.15, 0.16);
  apron.rotateX(-0.08);
  apron.translate(0, 2.18, -1.16);
  robeParts.push(apron);

  // Separate procedural crown cap & mortarboard so V2 moon_god_head_crown.glb swaps cleanly!
  const procCapParts = [];
  const crownCap = new THREE.CylinderGeometry(0.46, 0.49, 0.52, 18);
  crownCap.translate(0, 6.20, 0.26);
  procCapParts.push(crownCap);

  const crownBoard = new THREE.BoxGeometry(1.52, 0.10, 1.84);
  crownBoard.rotateX(0.04);
  crownBoard.translate(0, 6.50, 0.20);
  procCapParts.push(crownBoard);

  const robeMesh = new THREE.Mesh(safeMerge(robeParts), robeMat);
  robeMesh.castShadow = true;
  robeMesh.receiveShadow = true;
  bodyGroup.add(robeMesh);

  const procHeadCrownGroup = new THREE.Group();
  const procCapMesh = new THREE.Mesh(safeMerge(procCapParts), robeMat);
  procCapMesh.castShadow = true;
  procHeadCrownGroup.add(procCapMesh);

  // Sculpted hands cradling 玉璧 (kept alongside body)
  const handParts = [];
  for (const side of [-1, 1]) {
    const hand = new THREE.BoxGeometry(0.32, 0.24, 0.44);
    hand.rotateY(side * -0.35);
    hand.translate(side * 0.62, 3.66, -1.06);
    handParts.push(hand);
  }
  const handsMesh = new THREE.Mesh(safeMerge(handParts), paleJadeMat);
  handsMesh.castShadow = true;
  bodyGroup.add(handsMesh);

  // Procedural fallback face & beard (replaced cleanly when V2 moon_god_head_crown.glb loads!)
  const jadeParts = [];
  const neck = new THREE.CylinderGeometry(0.28, 0.35, 0.50, 14);
  neck.translate(0, 5.36, 0.32);
  jadeParts.push(neck);

  const head = new THREE.SphereGeometry(0.48, 22, 18);
  head.scale(0.84, 1.18, 0.94);
  const ghp = head.attributes.position;
  for (let i = 0; i < ghp.count; i++) {
    let x = ghp.getX(i), y = ghp.getY(i), z = ghp.getZ(i);
    if (z < -0.26 && Math.abs(x) < 0.08 && y > -0.14 && y < 0.12) {
      z -= (1.0 - Math.abs(x) / 0.08) * 0.08;
    }
    if (z < -0.24 && Math.abs(x) < 0.28 && y > 0.08 && y < 0.22) {
      z -= Math.cos((x / 0.28) * Math.PI * 0.5) * 0.055;
    }
    ghp.setXYZ(i, x, y, z);
  }
  head.computeVertexNormals();
  head.rotateX(-0.07);
  head.translate(0, 5.92, 0.26);
  jadeParts.push(head);

  const beard = new THREE.ConeGeometry(0.28, 0.95, 12);
  beard.rotateX(Math.PI);
  beard.scale(0.85, 1.0, 0.52);
  beard.translate(0, 5.20, -0.08);
  jadeParts.push(beard);

  const jadeMesh = new THREE.Mesh(safeMerge(jadeParts), paleJadeMat);
  jadeMesh.castShadow = true;
  procHeadCrownGroup.add(jadeMesh);

  // --------------------------------------------------------------------------
  // Carved Ring-Holed Celadon-Jade 玉璧 (bi-disc) — NOT a bright white bulb!
  // Extruded annular disc with true open central perforation + beveled carved rim.
  // --------------------------------------------------------------------------
  const biShape = new THREE.Shape();
  biShape.absarc(0, 0, 0.58, 0, Math.PI * 2, false);
  const biHole = new THREE.Path();
  biHole.absarc(0, 0, 0.21, 0, Math.PI * 2, true); // unmistakable open central ring hole!
  biShape.holes.push(biHole);

  const biGeo = new THREE.ExtrudeGeometry(biShape, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 2,
    curveSegments: 36,
  });
  biGeo.center();
  biGeo.rotateX(-0.16); // slightly tilted upward so face & ceiling catch its celadon aura
  biGeo.translate(0, 3.74, -1.12);

  const biDiscMesh = new THREE.Mesh(biGeo, biDiscMat);
  biDiscMesh.name = 'moonGod_yubi';
  bodyGroup.add(biDiscMesh);

  // Majestic Imperial Lunar Crown Finial & 9 Hanging Jade Bead Strands (玉旒)
  const crownParts = [];
  // Front & rear imperial silver crown edge molding
  const rimF = new THREE.BoxGeometry(1.52, 0.045, 0.06);
  rimF.translate(0, 6.50, -0.71);
  crownParts.push(rimF);

  const rimB = new THREE.BoxGeometry(1.52, 0.045, 0.06);
  rimB.translate(0, 6.56, 1.10);
  crownParts.push(rimB);

  // Finer translucent jade 玉旒 bead veil framing his chiseled brow/temples (not thick bars!)
  for (let i = -4; i <= 4; i++) {
    // Part slightly across center brow so his austere eyes/nose read clearly!
    const xOff = i * 0.155;
    const len = Math.abs(i) <= 1 ? 0.34 : 0.56;
    const strand = new THREE.CylinderGeometry(0.007, 0.007, len, 6);
    strand.translate(xOff, 6.46 - len * 0.5, -0.68);
    crownParts.push(strand);
    const bead = new THREE.SphereGeometry(0.022, 8, 6);
    bead.translate(xOff, 6.46 - len, -0.68);
    crownParts.push(bead);
  }

  // Towering monumental crescent-and-flanked-horn imperial finial silhouette atop 冕板
  const crownCrescent = new THREE.TorusGeometry(0.46, 0.055, 10, 28, Math.PI * 1.15);
  crownCrescent.rotateZ(Math.PI * 0.925); // horns sweeping boldly upward!
  crownCrescent.translate(0, 7.12, 0.16);
  crownParts.push(crownCrescent);

  // Flanking imperial winged hair-clasps (冠簪) widening the crown silhouette dramatically
  for (const side of [-1, 1]) {
    const wing = new THREE.CylinderGeometry(0.018, 0.034, 0.85, 8);
    wing.rotateZ(side * 1.25);
    wing.translate(side * 0.86, 6.32, 0.22);
    crownParts.push(wing);
  }

  const crownMesh = new THREE.Mesh(safeMerge(crownParts), crownTrimMat);
  procHeadCrownGroup.add(crownMesh);
  bodyGroup.add(procHeadCrownGroup);

  return {
    bodyGroup,
    procHeadCrownGroup,
    biDiscMesh,
    biDiscMat,
    crownTrimMat,
    robeOrbLight,
    jadeOrbLight,
    crownOrbLight,
  };
}

// ----------------------------------------------------------------------------
// V4 Moon God Sanctum Overhaul (#160):
// Deep matte obsidian rear altar silhouette + flanking pilasters + volumetric
// Fresnel vertical sanctuary moonbeam cone + layered rising incense smoke wisps
// (0 extra PointLights, 100% logdepthbuf compliant).
// ----------------------------------------------------------------------------
function buildMoonGodSanctumOverhaul() {
  const sanOverhaul = new THREE.Group();
  sanOverhaul.name = 'moonGod_sanctum_overhaul';

  const altarMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color(0x02040a),
    emissiveIntensity: 0.10,
  });

  const altarParts = [];
  const rearPanel = new THREE.BoxGeometry(5.8, 8.8, 0.44);
  rearPanel.translate(0, 4.55, 2.58);
  altarParts.push(rearPanel);

  for (const side of [-1, 1]) {
    const pillar = new THREE.BoxGeometry(0.54, 9.0, 0.74);
    pillar.translate(side * 2.88, 4.65, 2.22);
    altarParts.push(pillar);
  }
  const altarStep = new THREE.BoxGeometry(5.0, 0.32, 1.35);
  altarStep.translate(0, 0.18, 1.36);
  altarParts.push(altarStep);

  const altarMesh = new THREE.Mesh(safeMerge(altarParts), altarMat);
  altarMesh.name = 'moonGod_rearAltar';
  altarMesh.castShadow = true;
  altarMesh.receiveShadow = true;
  altarMesh.userData.patina = 'marble';
  sanOverhaul.add(altarMesh);

  // Volumetric vertical sanctuary moonbeam shaft (open cone with Fresnel edge fade — readable from every angle!)
  const beamMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uEclipse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform float uEclipse;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        #include <logdepthbuf_fragment>
        // Soft center-weighted volumetric cone falloff (zero hard cylinder edges!)
        float facing = pow(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 1.75);
        float vertical = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float dust = 0.86 + 0.14 * sin(vUv.y * 14.0 - uTime * 0.45 + vUv.x * 12.566);
        float pulse = 0.94 + 0.06 * sin(uTime * 0.42);
        float alpha = facing * vertical * dust * pulse * 0.072;
        if (alpha < 0.002) discard;
        vec3 col = mix(vec3(0.46, 0.72, 0.95), vec3(0.86, 0.28, 0.16), uEclipse * 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // Twin narrow flanking volumetric moonbeam shafts framing the throne symmetrically
  // at |x| = 3.55 (kept strictly OFF the Moon God's face, crown & torso centerline!)
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.54, 8.6, 16, 1, true),
      beamMaterial
    );
    beam.name = `moonGod_flankingMoonbeam_${side}`;
    beam.position.set(side * 3.55, 4.65, 0.35);
    beam.rotation.z = side * 0.035;
    beam.renderOrder = 1;
    sanOverhaul.add(beam);
  }

  // Layered translucent incense smoke wisps rising inside the dark sanctum steps
  const smokeMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uEclipse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 5.0 - uTime * 0.72) * 0.055 * uv.y;
        p.z += cos(uv.y * 4.0 - uTime * 0.51) * 0.025 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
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
        #include <logdepthbuf_fragment>
        float edge = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
        float rise = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.20, vUv.y);
        float wave = 0.72 + 0.28 * sin(vUv.y * 12.0 - uTime * 0.72 + vUv.x * 5.0);
        vec3 warm = vec3(1.00, 0.42, 0.14);
        vec3 cool = mix(vec3(0.47, 0.74, 0.93), vec3(0.84, 0.32, 0.22), uEclipse * 0.75);
        vec3 col = mix(warm, cool, smoothstep(0.08, 0.62, vUv.y));
        float alpha = edge * rise * wave * 0.095;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const wisps = [];
  for (const x of [-3.65, 3.65]) {
    for (const z of [-2.65, -2.10]) {
      const wisp = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.7, 1, 18), smokeMaterial);
      wisp.position.set(x, 2.58, z);
      wisp.rotation.y = x < 0 ? 0.24 : -0.24;
      wisp.renderOrder = 3;
      sanOverhaul.add(wisp);
      wisps.push(wisp);
    }
  }

  return {
    group: sanOverhaul,
    setEclipse(f) {
      const v = THREE.MathUtils.clamp(Number(f) || 0, 0, 1);
      beamMaterial.uniforms.uEclipse.value = v;
      smokeMaterial.uniforms.uEclipse.value = v;
    },
    update(t) {
      beamMaterial.uniforms.uTime.value = t;
      smokeMaterial.uniforms.uTime.value = t;
      for (let i = 0; i < wisps.length; i++) {
        wisps[i].rotation.z = Math.sin(t * 0.30 + i * 1.7) * 0.032;
      }
    },
  };
}

// ----------------------------------------------------------------------------
// Sanctuary Interior Ceremonial Banners (宝幢) & Cold Incense Wisps (R5-P1-03)
// Frames the Moon God's throne dais inside the dark hall alongside the twin
// Blender-authored archaic bronze tripod braziers (0 extra PointLights!).
// ----------------------------------------------------------------------------
function buildSanctuaryBannersAndSmoke(silkTex, orbWorldPos, brazierPositions) {
  const sanGroup = new THREE.Group();
  sanGroup.name = 'moonGod_sanctuary_props';

  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0x243248,
    map: silkTex.map,
    alphaMap: silkTex.gauzeAlphaMap,
    roughness: 0.76,
    metalness: 0.05,
    emissive: new THREE.Color(0x0c1626),
    emissiveIntensity: 0.06,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
    side: THREE.DoubleSide,
  });
  const bannerOrbLight = addOrbKeyLightShader(bannerMat, orbWorldPos, {
    keyColor: 0x8cc2d8,
    keyStrength: 0.42,
    rimStrength: 0.14,
    brazierPositions,
    brazierStrength: 0.44,
  });

  const rodMat = new THREE.MeshStandardMaterial({
    color: 0x2d2a28,
    roughness: 0.45,
    metalness: 0.68,
  });

  const banners = [];
  for (const side of [-1, 1]) {
    // Tall ceremonial hanging sanctuary silk banners (宝幢) framing throne at x=±5.8, z=+0.5
    const bx = side * 5.65;
    const bz = 0.65;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 8), rodMat);
    rod.rotation.z = Math.PI * 0.5;
    rod.position.set(bx, 9.2, bz);
    sanGroup.add(rod);

    const cloth = new THREE.Mesh(
      buildRibbonGeometry([
        new THREE.Vector3(bx, 9.15, bz),
        new THREE.Vector3(bx, 6.60, bz - 0.06),
        new THREE.Vector3(bx, 3.80, bz + 0.04),
        new THREE.Vector3(bx, 1.25, bz - 0.08),
      ], () => 1.05, 24, 4),
      bannerMat
    );
    cloth.renderOrder = 2;
    sanGroup.add(cloth);
    banners.push({ mesh: cloth, phase: side * 1.4 });
  }

  // Thin rising cold lunar incense smoke wisps above twin flanking braziers at (±4.3, 3.35, -3.5)
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x9ec8e8) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float drift = sin(uv.y * 5.2 - uTime * 0.75 + p.x) * 0.16 * uv.y;
        p.x += drift;
        p.z += cos(uv.y * 4.1 - uTime * 0.62) * 0.10 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        #include <logdepthbuf_fragment>
        float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float vert = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float wisp = 0.6 + 0.4 * sin(vUv.y * 11.0 - uTime * 1.1 + vUv.x * 6.0);
        float a = edge * vert * wisp * 0.20;
        if (a < 0.005) discard;
        // Warm amber incense glow right above the bronze braziers cooling into lunar mist aloft
        vec3 col = mix(vec3(0.98, 0.54, 0.24), uColor, smoothstep(0.0, 0.52, vUv.y));
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  for (const side of [-1, 1]) {
    for (const rotY of [0, Math.PI * 0.5]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 5.2, 4, 16), smokeMat);
      plane.position.set(side * 4.35, 3.25 + 2.6, -3.55);
      plane.rotation.y = rotY;
      plane.renderOrder = 3;
      sanGroup.add(plane);
    }
  }

  return {
    sanGroup,
    bannerOrbLight,
    update(t) {
      smokeMat.uniforms.uTime.value = t;
      for (const b of banners) {
        b.mesh.rotation.x = Math.sin(t * 0.55 + b.phase) * 0.016;
      }
    },
  };
}

// ----------------------------------------------------------------------------
// Main module entry
// ----------------------------------------------------------------------------
export async function build(ctx) {
  const { world, moonDir } = ctx;
  const group = new THREE.Group();
  group.name = 'deities';

  const silkTex = createSilkTextures();
  const faceTex = createPorcelainFaceTexture();
  const jadeTex = createCeladonJadeTexture();
  const stoneTex = createAncientStoneTexture();
  const mixers = [];

  // ==========================================================================
  // 1. MOON GODDESS (月之女神) — front edge of palace podium, gazing down stair
  // ==========================================================================
  const goddessActor = world.actors.moonGoddess;
  const goddessRoot = new THREE.Group();
  goddessRoot.name = 'moonGoddess';
  goddessRoot.position.set(...goddessActor.pos);
  goddessRoot.rotation.y = goddessActor.facing ?? Math.PI;

  const goddessFX = buildMoonGoddessFX(moonDir);
  goddessRoot.add(goddessFX.fxGroup);

  const goddessFaceVeil = buildGoddessFaceVeil();
  goddessRoot.add(goddessFaceVeil.group);

  const procGoddess = buildProceduralMoonGoddess(silkTex, faceTex, moonDir);
  let goddessBody = procGoddess.bodyGroup;
  goddessRoot.add(goddessBody);

  // Priority order for Moon Goddess:
  //   1) User Tripo override: publicUrl('models/moon_goddess.glb')
  //   2) V5 Blender-sculpted 32k-tri baked 1024px PBR hero GLB (1.72m -> scaled to 3.74m podium stature)
  //   3) V4 Blender-sculpted 25k-tri baked 1024px PBR hero GLB fallback
  //   4) Procedural fallback + story/goddess_crown.glb
  let hasV2GoddessCrown = false;
  let loadedStoryGoddessV5 = null;
  let loadedStoryGoddessV4 = null;
  const eclipseUniforms = [...procGoddess.rimUniforms];
  const brazierTimeUniforms = [];

  const loadedGoddess = await tryLoadGLB(publicUrl('models/moon_goddess.glb'), {
    targetHeight: 3.5,
    rotateY: 0, // matches prep_tripo.py convention: face forward -Z
    castShadow: true,
    receiveShadow: true,
  });

  if (!loadedGoddess) {
    const v5HeightScale = 3.74 / 1.72;
    loadedStoryGoddessV5 = await loadZoneAsset(ctx, 'story/moon_goddess_v5', {
      castShadow: true,
      receiveShadow: true,
      onMaterial(mat) {
        const u = prepareMoonGoddessV4Material(mat, moonDir, { heightScale: v5HeightScale });
        eclipseUniforms.push(u);
      },
    });
    if (loadedStoryGoddessV5) {
      loadedStoryGoddessV5.updateMatrixWorld(true);
      const b5 = new THREE.Box3().setFromObject(loadedStoryGoddessV5);
      const sz5 = new THREE.Vector3();
      b5.getSize(sz5);
      if (sz5.y > 0.2 && sz5.y < 2.4) {
        const s = 3.74 / sz5.y;
        loadedStoryGoddessV5.scale.multiplyScalar(s);
        loadedStoryGoddessV5.updateMatrixWorld(true);
        b5.setFromObject(loadedStoryGoddessV5);
      }
      loadedStoryGoddessV5.position.y -= b5.min.y;
    } else {
      loadedStoryGoddessV4 = await loadZoneAsset(ctx, 'story/moon_goddess_v4', {
        castShadow: true,
        receiveShadow: true,
        onMaterial(mat) {
          const u = prepareMoonGoddessV4Material(mat, moonDir, { heightScale: 1.0 });
          eclipseUniforms.push(u);
        },
      });
    }
  }

  if (loadedGoddess) {
    // Priority 1: user override
    goddessRoot.remove(goddessBody);
    goddessBody = loadedGoddess.root;
    goddessRoot.add(goddessBody);
    ctx.requestShadowUpdate?.();
    if (loadedGoddess.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(goddessBody);
      mixer.clipAction(loadedGoddess.animations[0]).play();
      mixers.push(mixer);
    }
  } else if (loadedStoryGoddessV5) {
    // Priority 2: V5 Blender-sculpted 32k-tri 1024px PBR Moon Goddess (3D eyes/brows/lips + 18 locks + lotus hand!)
    goddessRoot.remove(goddessBody);
    goddessBody = loadedStoryGoddessV5;
    goddessBody.name = 'moonGoddess_v5';
    goddessRoot.add(goddessBody);
    ctx.requestShadowUpdate?.();
  } else if (loadedStoryGoddessV4) {
    // Priority 3: V4 Blender-sculpted 25k-tri baked 1024px PBR Moon Goddess fallback
    goddessRoot.remove(goddessBody);
    goddessBody = loadedStoryGoddessV4;
    goddessBody.name = 'moonGoddess_v4';
    goddessRoot.add(goddessBody);
    ctx.requestShadowUpdate?.();
  } else {
    // Priority 3: procedural fallback + V2 filigree crown swap
    const v2GoddessCrown = await loadZoneAsset(ctx, 'story/goddess_crown', {
      castShadow: true,
      receiveShadow: true,
      onMaterial(mat) {
        const cu = applyGoddessCrownV2Shader(mat, moonDir);
        eclipseUniforms.push(cu);
      },
    });
    if (v2GoddessCrown && procGoddess.headOrnamentMesh) {
      v2GoddessCrown.position.set(0, 3.47, -0.27);
      goddessBody.remove(procGoddess.headOrnamentMesh);
      goddessBody.add(v2GoddessCrown);
      hasV2GoddessCrown = true;
    }
  }

  // Soft grounded hem contact shadow decal anchoring her silk train onto the marble medallion
  goddessRoot.add(buildGoddessHemContactDecal());
  group.add(goddessRoot);

  // ==========================================================================
  // 2. MOON GOD (月神) — colossal seated ancient figure on V2 baked 2K throne
  // ==========================================================================
  const godActor = world.actors.moonGod;
  const godRoot = new THREE.Group();
  godRoot.name = 'moonGod';
  godRoot.position.set(...godActor.pos);
  godRoot.rotation.y = godActor.facing ?? Math.PI;
  godRoot.updateMatrixWorld(true);

  const sanctumOverhaul = buildMoonGodSanctumOverhaul();
  godRoot.add(sanctumOverhaul.group);

  // World position of carved celadon 玉璧 + twin flanking bronze braziers (0 extra PointLights!)
  const orbWorldPos = new THREE.Vector3(0, 3.74, -1.28).applyMatrix4(godRoot.matrixWorld);
  const brazierPositions = [
    new THREE.Vector3(-4.35, 2.35, -3.55).applyMatrix4(godRoot.matrixWorld),
    new THREE.Vector3( 4.35, 2.35, -3.55).applyMatrix4(godRoot.matrixWorld),
  ];
  const orbKeyUniforms = [];

  // Procedural fallback throne, replaced seamlessly by V2 Blender-baked moon_throne.glb!
  const { throneGroup, trimJadeMat, throneOrbLight, trimOrbLight } = buildMoonGodThrone(stoneTex, orbWorldPos, brazierPositions);
  orbKeyUniforms.push([throneOrbLight, 1.55], [trimOrbLight, 1.35]);
  eclipseUniforms.push(throneOrbLight, trimOrbLight);

  const v2Throne = await loadZoneAsset(ctx, 'story/moon_throne', {
    castShadow: true,
    receiveShadow: true,
    onMaterial(mat) {
      const u = applyMoonThroneV2Shader(mat, orbWorldPos, brazierPositions);
      orbKeyUniforms.push([u, 0.68]);
      eclipseUniforms.push(u);
    },
  });
  if (v2Throne) {
    v2Throne.userData.patina = 'marble';
    v2Throne.traverse((o) => { if (o.isMesh) o.userData.patina = 'marble'; });
    godRoot.add(v2Throne);
  } else {
    godRoot.add(throneGroup);
  }

  // Subtle slow-breathing lunar halo disc behind throne backrest (kept restrained so face reads crisp!)
  const godHaloMat = createHaloMaterial(0x98d0e4, 0.16, 'god');
  const godHalo = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), godHaloMat);
  godHalo.position.set(0, 5.75, 1.24);
  godHalo.renderOrder = 2;
  godRoot.add(godHalo);

  const procGod = buildProceduralMoonGod(stoneTex, jadeTex, orbWorldPos);
  orbKeyUniforms.push(
    [procGod.robeOrbLight, 1.75],
    [procGod.jadeOrbLight, 1.95],
    [procGod.crownOrbLight, 1.50]
  );
  let godBody = procGod.bodyGroup;
  godRoot.add(godBody);

  // Swap V2 Blender-sculpted Moon God GLB (32k tris, seated Tang/Han emperor on moon_throne.glb)
  // Priority: 1) User Tripo public/models/moon_god.glb  2) Blender V2 story/moon_god_v2 + story/moon_yubi  3) Procedural + V2 head/yubi
  let hasV2God = false;
  const v2GodBody = await loadZoneAsset(ctx, 'story/moon_god_v2', {
    castShadow: true,
    receiveShadow: true,
    onMaterial(mat) {
      const u = applyMoonGodV2Shader(mat, orbWorldPos, brazierPositions);
      orbKeyUniforms.push([u, 0.62]);
      eclipseUniforms.push(u);
    },
  });
  if (v2GodBody) {
    godRoot.remove(godBody);
    godBody = new THREE.Group();
    godBody.name = 'moonGod_v2_assembly';
    godBody.add(v2GodBody);
    godRoot.add(godBody);
    hasV2God = true;
  } else {
    // Fallback: swap V2 Blender-sculpted ancient chiseled visage + beard + imperial 冕冠 onto procedural body
    const v2GodHead = await loadZoneAsset(ctx, 'story/moon_god_head_crown', {
      castShadow: true,
      receiveShadow: true,
      onMaterial(mat) {
        stripBlankGLBMaps(mat);
        mat.color.setHex(0xb8c8d8);
        mat.roughness = 0.48;
        mat.metalness = 0.08;
        const u = addOrbKeyLightShader(mat, orbWorldPos, {
          keyColor: 0xbce6ee,
          keyStrength: 2.05,
          rimStrength: 0.44,
        });
        orbKeyUniforms.push([u, 2.05]);
      },
    });
    if (v2GodHead && procGod.procHeadCrownGroup) {
      v2GodHead.position.set(0, 5.12, 0.26);
      godBody.remove(procGod.procHeadCrownGroup);
      godBody.add(v2GodHead);
    }
  }

  // Swap V2 Blender-sculpted carved celadon-jade 玉璧 bi-disc (8k tris, 48 sculpted 谷纹 bosses!)
  const yubiEmissiveMats = [procGod.biDiscMat];
  const v2Yubi = await loadZoneAsset(ctx, 'story/moon_yubi', {
    castShadow: true,
    receiveShadow: true,
    onMaterial(mat) {
      stripBlankGLBMaps(mat);
      mat.map = jadeTex;
      mat.color.setHex(0x96d2ca);
      mat.roughness = 0.26;
      mat.metalness = 0.08;
      mat.emissive.setHex(0x62b8b0);
      mat.emissiveIntensity = 0.14;
      yubiEmissiveMats.push(mat);
      const u = addOrbKeyLightShader(mat, orbWorldPos, {
        keyColor: 0xaee8e0,
        keyStrength: 1.25,
        rimStrength: 0.35,
      });
      orbKeyUniforms.push([u, 1.25]);
    },
  });
  if (v2Yubi) {
    v2Yubi.position.set(0, 3.74, -1.12);
    v2Yubi.rotation.x = -0.16;
    if (!hasV2God && procGod.biDiscMesh) {
      godBody.remove(procGod.biDiscMesh);
    }
    godBody.add(v2Yubi);
  } else if (hasV2God && procGod.biDiscMesh) {
    godBody.add(procGod.biDiscMesh);
  }

  // Sanctuary interior flanking props (R5-P1-03): twin Blender-sculpted bronze tripod braziers + banners + incense
  const sanctuary = buildSanctuaryBannersAndSmoke(silkTex, orbWorldPos, brazierPositions);
  orbKeyUniforms.push([sanctuary.bannerOrbLight, 0.42]);
  eclipseUniforms.push(sanctuary.bannerOrbLight);
  godRoot.add(sanctuary.sanGroup);

  const v2Brazier = await loadZoneAsset(ctx, 'story/sanctuary_brazier', {
    castShadow: true,
    receiveShadow: true,
    onMaterial(mat) {
      const u = applySanctuaryBrazierV2Shader(mat, orbWorldPos);
      orbKeyUniforms.push([u, 0.72]);
      eclipseUniforms.push(u);
      brazierTimeUniforms.push(u);
    },
  });
  if (v2Brazier) {
    for (const side of [-1, 1]) {
      const b = side === -1 ? v2Brazier : v2Brazier.clone(true);
      b.userData.patina = 'metal';
      b.traverse((o) => { if (o.isMesh) o.userData.patina = 'metal'; });
      b.position.set(side * 4.35, 0.0, -3.55);
      b.rotation.y = side * 0.42;
      sanctuary.sanGroup.add(b);
    }
  }

  const loadedGod = await tryLoadGLB(publicUrl('models/moon_god.glb'), {
    targetHeight: 6.2,
    rotateY: 0,
    castShadow: true,
    receiveShadow: true,
  });
  if (loadedGod) {
    godRoot.remove(godBody);
    loadedGod.root.position.y = 1.04;
    godBody = loadedGod.root;
    godRoot.add(godBody);
    ctx.requestShadowUpdate?.();
    if (loadedGod.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(godBody);
      mixer.clipAction(loadedGod.animations[0]).play();
      mixers.push(mixer);
    }
  }
  group.add(godRoot);
  if (v2Throne || hasV2God || hasV2GoddessCrown || v2Yubi || v2Brazier) {
    ctx.requestShadowUpdate?.();
  }

  function setEclipse(factor) {
    const f = Math.max(0, Math.min(1, Number(factor) || 0));
    goddessFX.setEclipse(f);
    goddessFaceVeil.setEclipse(f);
    sanctumOverhaul.setEclipse(f);
    for (let i = 0; i < eclipseUniforms.length; i++) {
      if (eclipseUniforms[i]?.uEclipse) eclipseUniforms[i].uEclipse.value = f;
    }
  }

  // ==========================================================================
  // Update loop
  // ==========================================================================
  function update(dt, t) {
    goddessFX.update(t);
    goddessFaceVeil.update(t);
    procGoddess.robeUniforms.uTime.value = t;
    // Keep sculpted V5/V4 Moon Goddess feet firmly grounded on the podium marble medallion
    goddessBody.position.y = (loadedStoryGoddessV5 || loadedStoryGoddessV4) ? 0 : Math.sin(t * 0.85) * 0.010;
    sanctuary.update(t);
    sanctumOverhaul.update(t);
    for (let i = 0; i < brazierTimeUniforms.length; i++) {
      brazierTimeUniforms[i].uTime.value = t;
    }

    // Moon God: ancient, utterly still, slow ~9.2s breathing radiance from 玉璧
    const breath = 0.5 + 0.5 * Math.sin(t * 0.68);
    godHaloMat.uniforms.uTime.value = t;
    // Keep 玉璧 emissive restrained <= 0.20 per R1-P1-05 (never a blown-out spotlight!)
    const yubiEmit = 0.10 + breath * 0.09;
    for (let i = 0; i < yubiEmissiveMats.length; i++) {
      yubiEmissiveMats[i].emissiveIntensity = yubiEmit;
    }
    trimJadeMat.emissiveIntensity = 0.14 + breath * 0.18;
    procGod.crownTrimMat.emissiveIntensity = 0.16 + breath * 0.20;

    // Analytical 玉璧 key-light breathes smoothly across god, V2 throne stele & sanctuary braziers/banners
    const keyPulse = 0.72 + breath * 0.52;
    for (let i = 0; i < orbKeyUniforms.length; i++) {
      orbKeyUniforms[i][0].uOrbIntensity.value = orbKeyUniforms[i][1] * keyPulse;
    }

    for (let i = 0; i < mixers.length; i++) {
      mixers[i].update(dt);
    }
  }

  return {
    group,
    update,
    api: {
      moonGoddess: goddessRoot,
      moonGod: godRoot,
      goddessPos: new THREE.Vector3(...goddessActor.pos),
      godPos: new THREE.Vector3(...godActor.pos),
      setEclipse,
    },
  };
}
