// ============================================================================
//  src/zones/palace/microDetail.js — V3 Centimeter-Scale Palace Foreground
//  Dressing & Animated Translucent Silk Portal Curtains (纱幔):
//    • InstancedMesh 1: Moonlit frost-rime crystal clusters along podium stairs,
//      balustrade plinth bases & column lotus plinths (z = -620 .. -664)
//    • InstancedMesh 2: Weathered Hanbaiyu marble chips & spalled stone shards
//      at stair toes, balustrade curbs & portico verandah edges
//    • InstancedMesh 3: Wind-drifted pale silver-gold fallen osmanthus petals
//      around fore-terrace bronze censers & Main Hall threshold (z = -645 .. -676)
//    • InstancedMesh 4: Silver-grey incense ash mounds & scattered drifts around
//      both fore-terrace & 4 interior sanctuary bronze tripod censers
//    • Animated translucent pale-silver silk doorway curtains (纱幔) framing the
//      Main Hall portal (central 7.8 m wide open sightline to Moon God intact!)
//  Total budget: +4 InstancedMesh draws + 1 curtain draw, castShadow=false,
//  distance-culled cleanly at dist > 280 m & during Moon Pool reflections.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { normalizeGeo } from './geo.js';
import { evalHipRoofPoint } from './roof.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Multi-faceted asymmetric hexagonal hoarfrost crystal cluster (32 tris).
 */
function createFrostClusterGeo() {
  const parts = [];
  const specs = [
    { r: 0.042, h: 0.16, rx:  0.14, rz:  0.08, x:  0.00, z:  0.00 },
    { r: 0.032, h: 0.12, rx: -0.32, rz:  0.26, x:  0.04, z:  0.02 },
    { r: 0.028, h: 0.10, rx:  0.28, rz: -0.38, x: -0.04, z:  0.03 },
    { r: 0.024, h: 0.08, rx: -0.45, rz: -0.22, x:  0.01, z: -0.04 },
  ];
  for (const s of specs) {
    const g = new THREE.ConeGeometry(s.r, s.h, 5, 1, false);
    g.translate(0, s.h * 0.45, 0);
    g.rotateX(s.rx);
    g.rotateZ(s.rz);
    g.translate(s.x, 0, s.z);
    parts.push(normalizeGeo(g));
    g.dispose();
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Angular weathered Hanbaiyu marble chip / spalled stone shard (16 tris).
 */
function createMarbleChipGeo() {
  const g = new THREE.DodecahedronGeometry(0.085, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Flatten underside so chips seat solidly on steps & curbs without rolling
    const ny = y < 0 ? y * 0.30 : y * 0.55;
    const nx = x * (1.28 + 0.18 * Math.sin(z * 14.0));
    const nz = z * (0.92 + 0.15 * Math.cos(x * 12.0));
    pos.setXYZ(i, nx, ny + 0.024, nz);
  }
  g.computeVertexNormals();
  return normalizeGeo(g);
}

/**
 * Delicate slightly cupped 4-petal fallen osmanthus blossom cluster (8 tris).
 */
function createOsmanthusPetalGeo() {
  const g = new THREE.PlaneGeometry(0.085, 0.085, 2, 2);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    // Gentle cupped petal curl lifting outer corners 1.2 cm off the marble
    pos.setY(i, 0.008 + r * r * 3.8);
  }
  g.computeVertexNormals();
  return normalizeGeo(g);
}

/**
 * Low scalloped incense ash drift mound (14 tris).
 */
function createAshDriftGeo() {
  const g = new THREE.ConeGeometry(0.28, 0.07, 7, 1, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const stretch = 1.0 + 0.28 * Math.sin(Math.atan2(z, x) * 2.0);
    pos.setXYZ(i, x * stretch, Math.max(0, y + 0.032), z * (1.15 - 0.18 * stretch));
  }
  g.computeVertexNormals();
  return normalizeGeo(g);
}

/**
 * Multi-spire crystalline hanging eave icicle cluster (冰凌, 15 tris).
 * Pivot sits at top anchor (y = 0); needles taper downward along -Y!
 */
function createEaveIcicleGeo() {
  const parts = [];
  const needles = [
    { r: 0.058, h: 1.00, x:  0.00, z:  0.00 },
    { r: 0.036, h: 0.62, x:  0.07, z:  0.02 },
    { r: 0.030, h: 0.48, x: -0.06, z: -0.02 },
  ];
  for (const n of needles) {
    const g = new THREE.ConeGeometry(n.r, n.h, 4, 1, false);
    g.rotateX(Math.PI);
    g.translate(n.x, -n.h * 0.5, n.z);
    parts.push(normalizeGeo(g));
    g.dispose();
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Build crystalline roof-eave icicles (冰凌) hanging beneath the exact curved
 * Main Hall lower & upper 瓦当 drip-tiles (1 InstancedMesh draw, castShadow=false,
 * distance-culled cleanly at > 200 m!).
 */
function buildEaveIcicles(parent, roofSpecs, rng) {
  if (!roofSpecs?.lowerRoofSpec || !roofSpecs?.upperRoofSpec) return null;
  const mats = [];
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const pt = new THREE.Vector3();

  const populateSpec = (spec, sides, stepU, minLen, maxLen, thickY) => {
    for (const side of sides) {
      for (let u = -0.95; u <= 0.95; u += stepU) {
        // Organic irregular icicle rhythm — skip ~22% of drip-tiles so clusters look hand-grown!
        if (rng() < 0.22) continue;
        evalHipRoofPoint(spec, side, u, 1.0, pt);
        // Cluster lengths peak slightly near corners & drip valleys
        const len = minLen + rng() * (maxLen - minLen) * (0.75 + 0.45 * Math.abs(u));
        const rad = 0.85 + rng() * 0.55;
        p.set(pt.x, pt.y - thickY + 0.06, pt.z);
        e.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
        q.setFromEuler(e);
        s.set(rad, len, rad);
        m.compose(p, q, s);
        mats.push(m.clone());
      }
    }
  };

  // South (0), East (2), and West (3) curved Main Hall eaves (skip unseen North back eave!)
  populateSpec(roofSpecs.lowerRoofSpec, [0, 2, 3], 0.044, 0.55, 1.35, roofSpecs.lowerRoofSpec.thickness || 0.72);
  populateSpec(roofSpecs.upperRoofSpec, [0, 2, 3], 0.052, 0.48, 1.15, roofSpecs.upperRoofSpec.thickness || 0.78);

  const geo = createEaveIcicleGeo();
  const mat = new THREE.MeshStandardMaterial({
    name: 'palace_v4_eave_icicles_mat',
    color: 0xd8f0ff,
    emissive: new THREE.Color(0x4a76a6),
    emissiveIntensity: 0.28,
    roughness: 0.10,
    metalness: 0.16,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.88,
  });
  mat.userData.patina = false;
  mat.userData.skipPatina = true;

  const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
  mesh.name = 'palace_v4_eave_icicles';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.patina = false;
  mesh.userData.skipPatina = true;
  for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

/**
 * Build slow-drifting translucent interior incense smoke planes behind the Main Hall
 * doorway silk curtains & above the interior sanctuary bronze braziers (1 InstancedMesh draw,
 * logarithmicDepthBuffer + USE_INSTANCING native, warm-amber low -> cool celadon high!).
 */
function buildSanctumIncenseSmoke(parent) {
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    name: 'palace_v4_sanctum_smoke_mat',
    uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vNormalW;
      varying vec3 vViewW;
      void main() {
        vUv = uv;
        vec4 lp = vec4(position, 1.0);
        vec3 n = normal;
        vPhase = 0.0;
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
          n = mat3(instanceMatrix) * n;
          vPhase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.23;
        #endif
        vec4 wp = modelMatrix * lp;
        vNormalW = normalize(mat3(modelMatrix) * n);
        vViewW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vNormalW;
      varying vec3 vViewW;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        #include <logdepthbuf_fragment>
        float t = uTime * 0.14 + vPhase;
        float drift = 0.075 * sin(t * 1.1 + vUv.y * 5.2) + 0.035 * cos(t * 1.7 - vUv.y * 8.4);
        float halfW = 0.12 + 0.11 * vUv.y;
        float lat = abs(vUv.x - 0.5 - drift);
        float plume = 1.0 - smoothstep(halfW, halfW + 0.22, lat);
        float vMask = smoothstep(0.02, 0.18, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));

        vec2 np = vec2(vUv.x * 5.5 + drift * 2.2, vUv.y * 4.2 - uTime * 0.09 + vPhase);
        float fbm = vnoise(np) * 0.65 + vnoise(np * 2.15 + vec2(3.1, -1.7)) * 0.35;
        float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewW))), 0.45);
        float alpha = plume * vMask * (0.38 + 0.62 * fbm) * facing * 0.26;
        if (alpha < 0.004) discard;

        // Warm amber brazier glow low -> cool moonlit celadon incense mist high!
        vec3 warmAmber = vec3(0.82, 0.50, 0.26);
        vec3 coolCeladon = vec3(0.46, 0.70, 0.84);
        vec3 col = mix(warmAmber, coolCeladon, smoothstep(0.08, 0.78, vUv.y));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.patina = false;
  mat.userData.skipPatina = true;

  // 6 layered incense smoke plumes framing the open portal behind silk curtains & rising from interior censers
  // (keeps central x ∈ [-2.2, +2.2] clear so the seated Moon God face & orb read cleanly!)
  const specs = [
    // Soft doorway veil wisps right behind the silver silk curtains
    { x: -3.5, y: 256.4, z: -676.8, w: 3.8, h: 9.6, ry:  0.18 },
    { x:  3.5, y: 256.4, z: -677.2, w: 3.8, h: 9.2, ry: -0.18 },
    // Rising incense columns from the 2 front interior bronze censers (x = ±12.6, z = -684)
    { x: -12.6, y: 258.5, z: -684.0, w: 4.4, h: 11.5, ry:  0.24 },
    { x:  12.6, y: 258.5, z: -684.0, w: 4.4, h: 11.5, ry: -0.24 },
    // Flanking ethereal incense veils framing the Moon God throne dais (z = -694)
    { x: -5.2, y: 257.2, z: -694.5, w: 4.2, h: 10.6, ry:  0.14 },
    { x:  5.2, y: 257.2, z: -694.5, w: 4.2, h: 10.6, ry: -0.14 },
  ];

  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geo, mat, specs.length);
  mesh.name = 'palace_v4_sanctum_smoke';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 5;
  mesh.userData.patina = false;
  mesh.userData.skipPatina = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    dummy.position.set(sp.x, sp.y + sp.h * 0.5, sp.z);
    dummy.rotation.set(0, sp.ry, 0);
    dummy.scale.set(sp.w, sp.h, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  parent.add(mesh);

  return { mesh, uniforms };
}

/**
 * Build softly billowing translucent pale-silver silk palace doorway curtains (纱幔)
 * framing the Main Hall portal (z = -671.55, x ∈ [-6.5, +6.5], y = 256.3..268.8).
 * Keeps the central 7.8 m (x ∈ [-3.9, +3.9]) wide open so Moon God sightline is 100% clear!
 */
function buildPortalSilkCurtains(parent) {
  // Hang cleanly just in front of the swung-open central portal hinges (frontWallZ = -672.0)
  // so the draped sheer silver silk frames the doorway clearly while keeping central x ∈ [-3.5, +3.5] wide open!
  const portalZ = -670.85;
  const topY = 268.95;
  const height = 12.15; // hangs down to y = 256.80

  const panels = [];
  // Left & Right swept-back sheer silk panels (gathered gracefully via imperial tie-back curve!)
  for (const sgn of [-1, 1]) {
    const segX = 14, segY = 24;
    const width = 3.05;
    const g = new THREE.PlaneGeometry(width, height, segX, segY);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i); // 0..1 across width
      const v = uv.getY(i); // 0=bottom hem, 1=top lintel anchor
      // Outer edge hugs doorway jamb (x = sgn * 6.30); inner edge sweeps gracefully outward
      // toward x = sgn * 3.45 at top/bottom and pulls gracefully back at waist tie-back (v ≈ 0.44)!
      const fromOuter = sgn < 0 ? u : (1.0 - u); // 0 at jamb, 1 at inner free edge
      const tiePull = Math.exp(-Math.pow((v - 0.44) / 0.24, 2.0)) * 0.46;
      const effSpan = width * (1.0 - tiePull * fromOuter);
      const wx = sgn * (6.30 - fromOuter * effSpan);
      const wy = topY - (1.0 - v) * height;
      // Soft vertical silk pleat folds + gentle billowing belly toward portico (+Z)
      const pleat = Math.sin(fromOuter * Math.PI * 6.0) * 0.11 * (0.28 + 0.72 * (1.0 - v));
      const belly = Math.sin((1.0 - v) * Math.PI) * fromOuter * 0.34;
      const wz = portalZ + pleat + belly;
      pos.setXYZ(i, wx, wy, wz);
      uv.setXY(i, fromOuter, v);
    }
    g.computeVertexNormals();
    panels.push(normalizeGeo(g));
    g.dispose();
  }

  // Delicate upper scalloped translucent silk valance drape (门帘幔头) along top lintel (y = 266.8..269.0)
  {
    const valW = 12.6, valH = 2.05;
    const g = new THREE.PlaneGeometry(valW, valH, 28, 6);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const wx = (u - 0.5) * valW;
      // Graceful catenary arch higher in the center so central Moon God doorway & zaojing stay 100% open!
      const archLift = Math.sin(u * Math.PI) * 0.85 * (1.0 - v);
      const wy = topY - (1.0 - v) * valH + archLift;
      const pleat = Math.sin(u * Math.PI * 14.0) * 0.07 * (1.0 - v);
      pos.setXYZ(i, wx, wy, portalZ + 0.14 + pleat);
      uv.setXY(i, 0.35 + 0.65 * Math.abs(u - 0.5) * 2.0, 0.50 + 0.50 * v);
    }
    g.computeVertexNormals();
    panels.push(normalizeGeo(g));
    g.dispose();
  }

  const merged = mergeGeometries(panels, false);
  for (const p of panels) p.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uGust: { value: 0.72 },
  };

  // Procedural woven translucent silver-silk alpha & sheen texture (pleats + feathered hem + tie-back)
  const cTex = document.createElement('canvas');
  cTex.width = 256; cTex.height = 256;
  const g2 = cTex.getContext('2d');
  for (let y = 0; y < 256; y++) {
    const v = 1.0 - y / 255; // 1=top, 0=bottom hem
    for (let x = 0; x < 256; x++) {
      const u = x / 255; // 0=jamb, 1=inner free edge
      const pleat = 0.76 + 0.24 * Math.sin(u * Math.PI * 12.0);
      const weave = 0.92 + 0.08 * Math.sin(x * 1.4) * Math.cos(y * 1.6);
      const hemTrim = (v < 0.06 ? 0.35 : 0.0) + (u > 0.92 ? 0.28 : 0.0);
      const tieBand = Math.exp(-Math.pow((v - 0.44) / 0.028, 2.0)) * 0.42;
      const edgeFade = Math.min(1, v / 0.035) * Math.min(1, (1 - u) / 0.045);
      const a = Math.max(0, Math.min(1, (0.42 * pleat * weave + hemTrim + tieBand) * edgeFade));
      const cVal = Math.round(a * 255);
      g2.fillStyle = `rgb(${cVal},${cVal},${cVal})`;
      g2.fillRect(x, y, 1, 1);
    }
  }
  const silkAlpha = new THREE.CanvasTexture(cTex);
  silkAlpha.needsUpdate = true;

  // Use MeshStandardMaterial (100% logarithmicDepthBuffer + HDRI + fog compatible!) w/ vertex breeze sway!
  const mat = new THREE.MeshStandardMaterial({
    name: 'palace_portal_silk_curtains',
    color: 0xc2d0e4,
    emissive: new THREE.Color(0x6e8cb8),
    emissiveIntensity: 0.30,
    alphaMap: silkAlpha,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    roughness: 0.44,
    metalness: 0.04,
    envMapIntensity: 1.05,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCurtainTime = uniforms.uTime;
    shader.uniforms.uCurtainGust = uniforms.uGust;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uCurtainTime;
         uniform float uCurtainGust;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         {
           float freeY = pow(max(0.0, 1.0 - uv.y), 1.35);
           float freeEdge = 0.28 + 0.72 * uv.x;
           float sway = freeY * freeEdge * uCurtainGust;
           float wZ = sin(uCurtainTime * 1.15 + transformed.y * 0.42 + transformed.x * 0.35) * 0.44
                    + cos(uCurtainTime * 1.92 - transformed.y * 0.78 + transformed.x * 0.55) * 0.16;
           float wX = cos(uCurtainTime * 0.88 + transformed.y * 0.36) * 0.20 * sign(transformed.x);
           transformed.z += wZ * sway;
           transformed.x += wX * sway;
         }`
      );
  };
  mat.customProgramCacheKey = () => 'palace_portal_silk_curtains_v2';
  mat.userData.patina = false;
  mat.userData.skipPatina = true;

  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'palace_portal_curtains';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 4;
  mesh.userData.patina = false;
  mesh.userData.skipPatina = true;
  parent.add(mesh);

  return { mesh, uniforms };
}

/**
 * Populate centimeter-scale Palace foreground dressing, V4 eave icicles (冰凌),
 * translucent interior incense smoke & animated silk doorway curtains.
 * Returns `{ group, icicles, smokeMesh, update(dt, t, gust) }` for distance-culling & animation.
 */
export function buildPalaceMicroDetail(targetGroup, roofSpecs = null) {
  const microGroup = new THREE.Group();
  microGroup.name = 'palace_v3_micro_detail';

  const rng = mulberry32(20261222);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();

  // ---- 1. MOONLIT FROST-RIME CRYSTAL CLUSTERS (z = -620 .. -664) ------------
  const frostMats = [];
  const pushFrost = (x, y, z, scale = 1.0) => {
    p.set(x, y, z);
    e.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.18);
    q.setFromEuler(e);
    const sx = scale * (0.75 + rng() * 0.65);
    const sy = scale * (0.72 + rng() * 0.78);
    s.set(sx, sy, sx);
    m.compose(p, q, s);
    frostMats.push(m.clone());
  };

  // Along central stair & dragon ramp step-tread corners (seated cleanly ON step treads beside curb, glistening hoarfrost!)
  for (let i = 0; i < 64; i++) {
    const stepIdx = Math.floor(rng() * 38);
    const frac = (stepIdx + 0.5) / 38;
    const z = -636.0 + frac * 16.0;
    const y = THREE.MathUtils.lerp(256.0, 240.06, frac);
    const sgn = rng() > 0.5 ? 1 : -1;
    // Dragon ramp inner curb ends at |x| = 5.42; outer cheek starts at |x| = 14.45
    const xAbs = rng() > 0.32 ? (5.58 + rng() * 0.95) : (13.45 + rng() * 0.85);
    pushFrost(sgn * xAbs, y + 0.02, z + (rng() - 0.5) * 0.14, 1.65 + rng() * 1.15);
  }
  // Along flanking stairs (x ≈ ±39, z = -620..-636)
  for (let i = 0; i < 22; i++) {
    const stepIdx = Math.floor(rng() * 36);
    const frac = (stepIdx + 0.5) / 36;
    const z = -636.0 + frac * 16.0;
    const y = THREE.MathUtils.lerp(256.0, 240.06, frac);
    const side = rng() > 0.5 ? 1 : -1;
    const edge = rng() > 0.5 ? 3.85 : -3.85;
    pushFrost(side * 39.0 + edge + (rng() - 0.5) * 0.35, y + 0.02, z, 1.25 + rng() * 0.70);
  }
  // Along Tier 1, 2, 3 balustrade plinth bases (z = -630.5, -633.5, -636.5) & fore-terrace flanks
  const tierEdges = [
    { y: 246.02, z: -630.65, minX: -61, maxX: 61, n: 34 },
    { y: 251.52, z: -633.65, minX: -53, maxX: 53, n: 34 },
    { y: 256.02, z: -636.65, minX: -45, maxX: 45, n: 36 },
  ];
  for (const te of tierEdges) {
    for (let i = 0; i < te.n; i++) {
      const x = THREE.MathUtils.lerp(te.minX, te.maxX, rng());
      // Skip stair openings
      if (Math.abs(x) < 16.2 || (Math.abs(x) > 33.4 && Math.abs(x) < 44.6)) continue;
      pushFrost(x, te.y, te.z + (rng() - 0.5) * 0.55, 0.90 + rng() * 0.70);
    }
  }
  // Around front portico lotus column plinths (z = -662, y = 256.02)
  const porticoColXs = [-51, -41, -30.5, -19.5, -6.5, 6.5, 19.5, 30.5, 41, 51];
  for (const cx of porticoColXs) {
    for (let k = 0; k < 3; k++) {
      const a = rng() * Math.PI * 2;
      const r = 0.88 + rng() * 0.42;
      pushFrost(cx + Math.cos(a) * r, 256.02, -662.0 + Math.sin(a) * r, 0.75 + rng() * 0.55);
    }
  }

  const frostGeo = createFrostClusterGeo();
  const frostMat = new THREE.MeshStandardMaterial({
    name: 'palace_micro_frost_mat',
    color: 0xdcecff,
    emissive: new THREE.Color(0x6e98c8),
    emissiveIntensity: 0.34,
    roughness: 0.16,
    metalness: 0.12,
    envMapIntensity: 1.75,
  });
  frostMat.userData.patina = false;
  frostMat.userData.skipPatina = true;
  const frostIM = new THREE.InstancedMesh(frostGeo, frostMat, frostMats.length);
  frostIM.name = 'palace_micro_frost';
  frostIM.castShadow = false;
  frostIM.receiveShadow = true;
  frostIM.userData.patina = false;
  frostIM.userData.skipPatina = true;
  for (let i = 0; i < frostMats.length; i++) frostIM.setMatrixAt(i, frostMats[i]);
  frostIM.instanceMatrix.needsUpdate = true;
  frostIM.computeBoundingBox();
  frostIM.computeBoundingSphere();
  microGroup.add(frostIM);

  // ---- 2. WEATHERED HANBAIYU MARBLE CHIPS + CENSER INCENSE ASH DRIFTS (merged into 1 InstancedMesh draw!) ----
  const stoneAshMats = [];
  const stoneAshCols = [];
  const pushChip = (x, y, z, scale = 1.0) => {
    p.set(x, y, z);
    e.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    q.setFromEuler(e);
    s.set(scale * (0.7 + rng() * 0.9), scale * (0.55 + rng() * 0.7), scale * (0.7 + rng() * 0.9));
    m.compose(p, q, s);
    stoneAshMats.push(m.clone());
    col.setHex(0xb8c2d2);
    stoneAshCols.push(col.clone());
  };
  const pushAsh = (x, y, z, sx = 1.0, sy = 1.0) => {
    p.set(x, y, z);
    e.set(0, rng() * Math.PI * 2, 0);
    q.setFromEuler(e);
    // Broad flat scalloped incense ash drift profile
    s.set(sx * (2.2 + rng() * 1.6), sy * (0.34 + rng() * 0.30), sx * (2.2 + rng() * 1.6));
    m.compose(p, q, s);
    stoneAshMats.push(m.clone());
    col.setHex(0x8892a0);
    stoneAshCols.push(col.clone());
  };

  // Foot of podium stairs & Tier 1 walls (z = -619.5 .. -629.5, y = 240.06)
  for (let i = 0; i < 65; i++) {
    const x = (rng() - 0.5) * 116;
    const z = -619.8 - rng() * 9.5;
    if (Math.abs(x) < 15.8 && z < -620.4) continue;
    if (Math.abs(Math.abs(x) - 39.0) < 5.3 && z < -620.4) continue;
    pushChip(x, 240.06, z, 0.85 + rng() * 1.15);
  }
  // Along Tier 2 & Tier 3 balustrade corners and fore-terrace wings (keep Moon Goddess medallion r > 6.4 m clean!)
  for (let i = 0; i < 95; i++) {
    const x = (rng() - 0.5) * 90;
    const z = -636.6 - rng() * 24.5;
    if (Math.hypot(x, z + 640.0) < 6.4) continue;
    if (Math.abs(x) < 5.5 && z < -658) continue;
    pushChip(x, 256.01, z, 0.65 + rng() * 0.95);
  }
  // Around the 2 exterior fore-terrace bronze tripod censers (x = ±34, z = -645)
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const r = 1.85 + rng() * 2.2;
      pushAsh(sgn * 34.0 + Math.cos(a) * r, 256.01, -645.0 + Math.sin(a) * r, 1.15, 0.9);
    }
  }
  // Around the 4 Main Hall interior bronze incense stands (x = ±12.6, z = -684 & -698)
  for (const sgn of [-1, 1]) {
    for (const bz of [-684, -698]) {
      for (let i = 0; i < 8; i++) {
        const a = rng() * Math.PI * 2;
        const r = 1.25 + rng() * 1.45;
        pushAsh(sgn * 12.6 + Math.cos(a) * r, 256.11, bz + Math.sin(a) * r, 0.85, 0.75);
      }
    }
  }
  // Thin ash & dust wisps tucked into the grand doorway threshold corners
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      pushAsh(sgn * (4.8 + rng() * 2.4), 256.02, -671.6 + (rng() - 0.5) * 1.8, 0.95, 0.55);
    }
  }

  const chipGeo = createMarbleChipGeo();
  const stoneAshMat = new THREE.MeshStandardMaterial({
    name: 'palace_micro_stone_ash_mat',
    color: 0xffffff,
    emissive: new THREE.Color(0x1c2636),
    emissiveIntensity: 0.10,
    roughness: 0.82,
    metalness: 0.02,
  });
  stoneAshMat.userData.patina = 'marble';
  const stoneAshIM = new THREE.InstancedMesh(chipGeo, stoneAshMat, stoneAshMats.length);
  stoneAshIM.name = 'palace_micro_stone_ash';
  stoneAshIM.castShadow = false;
  stoneAshIM.receiveShadow = true;
  stoneAshIM.userData.patina = 'marble';
  for (let i = 0; i < stoneAshMats.length; i++) {
    stoneAshIM.setMatrixAt(i, stoneAshMats[i]);
    stoneAshIM.setColorAt(i, stoneAshCols[i]);
  }
  stoneAshIM.instanceMatrix.needsUpdate = true;
  if (stoneAshIM.instanceColor) stoneAshIM.instanceColor.needsUpdate = true;
  stoneAshIM.computeBoundingBox();
  stoneAshIM.computeBoundingSphere();
  microGroup.add(stoneAshIM);

  // ---- 3. WIND-DRIFTED FALLEN OSMANTHUS PETALS (z = -640 .. -676) ------------
  const petalMats = [];
  const petalCols = [];
  const pushPetal = (x, y, z, scale = 1.0) => {
    p.set(x, y, z);
    e.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
    q.setFromEuler(e);
    const sc = scale * (0.75 + rng() * 0.85);
    s.set(sc, sc, sc);
    m.compose(p, q, s);
    petalMats.push(m.clone());
    // Pale moonlit silver-gold osmanthus blossom tones
    col.setHSL(0.13 + rng() * 0.04, 0.24 + rng() * 0.14, 0.72 + rng() * 0.16);
    petalCols.push(col.clone());
  };

  // Drifts around East & West fore-terrace bronze tripod censers (x = ±34, z = -645)
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 42; i++) {
      const a = rng() * Math.PI * 2;
      const r = 1.8 + Math.pow(rng(), 0.65) * 7.5;
      pushPetal(sgn * 34.0 + Math.cos(a) * r, 256.02, -645.0 + Math.sin(a) * r, 1.0);
    }
  }
  // Swept across Main Hall portico verandah & grand doorway threshold (z = -652 .. -676)
  for (let i = 0; i < 145; i++) {
    const x = (rng() - 0.5) * 64.0;
    const z = -651.5 - rng() * 24.0;
    const y = z < -672.0 ? 256.13 : 256.02;
    pushPetal(x, y, z, 0.95);
  }

  const petalGeo = createOsmanthusPetalGeo();
  const petalMat = new THREE.MeshStandardMaterial({
    name: 'palace_micro_petals_mat',
    color: 0xffffff,
    emissive: new THREE.Color(0x4a4e46),
    emissiveIntensity: 0.18,
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  petalMat.userData.patina = false;
  petalMat.userData.skipPatina = true;
  const petalIM = new THREE.InstancedMesh(petalGeo, petalMat, petalMats.length);
  petalIM.name = 'palace_micro_petals';
  petalIM.castShadow = false;
  petalIM.receiveShadow = true;
  petalIM.userData.patina = false;
  petalIM.userData.skipPatina = true;
  for (let i = 0; i < petalMats.length; i++) {
    petalIM.setMatrixAt(i, petalMats[i]);
    petalIM.setColorAt(i, petalCols[i]);
  }
  petalIM.instanceMatrix.needsUpdate = true;
  if (petalIM.instanceColor) petalIM.instanceColor.needsUpdate = true;
  petalIM.computeBoundingBox();
  petalIM.computeBoundingSphere();
  microGroup.add(petalIM);

  // ---- 4. ANIMATED TRANSLUCENT SILVER SILK PORTAL CURTAINS (纱幔) ------------
  const curtains = buildPortalSilkCurtains(microGroup);

  // ---- 5. V4 CRYSTALLINE ROOF-EAVE ICICLES (冰凌, culled > 200 m) ------------
  const icicles = buildEaveIcicles(microGroup, roofSpecs, rng);

  // ---- 6. V4 SLOW-DRIFTING INTERIOR INCENSE SMOKE (warm-low -> celadon-high) -
  const smoke = buildSanctumIncenseSmoke(microGroup);

  targetGroup.add(microGroup);

  return {
    group: microGroup,
    icicles,
    smokeMesh: smoke.mesh,
    update(_dt, t, gust = 0.72) {
      if (!microGroup.visible) return;
      curtains.uniforms.uTime.value = t;
      curtains.uniforms.uGust.value = gust;
      if (smoke.mesh.visible) smoke.uniforms.uTime.value = t;
    },
  };
}
