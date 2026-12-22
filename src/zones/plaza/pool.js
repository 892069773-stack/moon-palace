// ============================================================================
//  src/zones/plaza/pool.js — Mirror-Still Reflecting Pool (月池) on the axis
//  Uses Three.js Reflector with a custom lunar-mirror shader (logdepthbuf + fog
//  + Schlick Fresnel + whisper-still concentric ripples + moonlight glint) and
//  smart distance/zone culling to keep frame rate high and draw calls lean.
//  Owner: @plaza
// ============================================================================
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { safeMerge } from './textures.js';
import { PLAZA_TOP_Y } from './ground.js';

// Pool footprint on the imperial axis:
// x ∈ [-18, 18] (36 m wide), z ∈ [-354, -496] (142 m long), chamfer = 4.5 m
// Geometrically calibrated so from ?view=plaza ([0,250,-310]), the ENTIRE
// 广寒宫 palace from podium (y=256) to ridge (y=318) reflects top-to-bottom!
export const POOL_BOUNDS = {
  halfW: 18.0,
  zNorth: -496.0,
  zSouth: -354.0,
  chamfer: 4.5,
  centerZ: -425.0,
  halfL: 71.0,
  waterY: PLAZA_TOP_Y + 0.20,
};

function makeChamferedRectPoints(hw, hl, ch) {
  // Ordered counter-clockwise in 2D (x, y) where +y maps to -z after rotateX(-PI/2)
  return [
    [-hw + ch, -hl],
    [ hw - ch, -hl],
    [ hw,      -hl + ch],
    [ hw,       hl - ch],
    [ hw - ch,  hl],
    [-hw + ch,  hl],
    [-hw,       hl - ch],
    [-hw,      -hl + ch],
  ];
}

function createChamferedWaterGeometry(hw, hl, ch) {
  const pts = makeChamferedRectPoints(hw, hl, ch);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

function mutePoolCoping(root) {
  const materialCopies = new Map();

  function getMutedMaterial(source) {
    if (!source?.isMeshStandardMaterial) return source;
    if (materialCopies.has(source)) return materialCopies.get(source);

    const mat = source.clone();
    const previousCompile = source.onBeforeCompile;
    const previousKey = typeof source.customProgramCacheKey === 'function'
      ? source.customProgramCacheKey()
      : '';

    mat.onBeforeCompile = function (shader, renderer) {
      if (typeof previousCompile === 'function') {
        previousCompile.call(this, shader, renderer);
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `outgoingLight *= 0.88;
         #include <opaque_fragment>`
      );
    };

    mat.customProgramCacheKey = () => `${previousKey}|pool-coping-radiance-v5-088`;
    mat.needsUpdate = true;

    materialCopies.set(source, mat);
    return mat;
  }

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    obj.material = Array.isArray(obj.material)
      ? obj.material.map(getMutedMaterial)
      : getMutedMaterial(obj.material);
  });
}

// Build carved stepped white-marble coping rim around the octagonal-chamfered pool
// Uses V2 Blender high->low baked modular coping & corner lotus bosses when available!
async function buildPoolCoping(ctx, marbleMat) {
  const { halfW, halfL, chamfer, centerZ } = POOL_BOUNDS;
  const [straightAsset, cornerAsset] = await Promise.all([
    ctx.assets?.load?.('plaza/pool_coping_straight') ?? null,
    ctx.assets?.load?.('plaza/pool_coping_corner') ?? null,
  ]);

  if (straightAsset && cornerAsset && ctx.assets?.instanced) {
    const copingGroup = new THREE.Group();
    copingGroup.name = 'plaza_pool_coping_v2';
    copingGroup.userData.patina = 'marble';

    // 8 pool edge vertices ordered CCW in (x, z) so water is on -Z_local, plaza is on +Z_local
    const verts = [
      [-halfW + chamfer, centerZ + halfL], // 0: SW
      [ halfW - chamfer, centerZ + halfL], // 1: SE
      [ halfW,           centerZ + halfL - chamfer], // 2: ES
      [ halfW,           centerZ - halfL + chamfer], // 3: EN
      [ halfW - chamfer, centerZ - halfL], // 4: NE
      [-halfW + chamfer, centerZ - halfL], // 5: NW
      [-halfW,           centerZ - halfL + chamfer], // 6: WN
      [-halfW,           centerZ + halfL - chamfer], // 7: WS
    ];

    const straightMatrices = [];
    const cornerMatrices = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < verts.length; i++) {
      const [x0, z0] = verts[i];
      const [x1, z1] = verts[(i + 1) % verts.length];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const edgeLen = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dz, dx);

      // Subdivide straight edges into ~7.5m modules (canonical GLB length = 8.0m)
      // Overlap miter ends slightly so outer apron meets seamlessly inside each corner pier!
      const nSegs = Math.max(1, Math.round(edgeLen / 7.5));
      const padTotal = edgeLen > 12 ? 0.92 : 1.08;
      const segSpan = (edgeLen + padTotal) / nSegs;
      const ux = dx / edgeLen;
      const uz = dz / edgeLen;
      const sx0 = x0 - ux * (padTotal * 0.5);
      const sz0 = z0 - uz * (padTotal * 0.5);

      for (let s = 0; s < nSegs; s++) {
        const cx = sx0 + ux * ((s + 0.5) * segSpan);
        const cz = sz0 + uz * ((s + 0.5) * segSpan);
        dummy.position.set(cx, PLAZA_TOP_Y, cz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(segSpan / 8.0, 1.0, 1.0);
        dummy.updateMatrix();
        straightMatrices.push(dummy.matrix.clone());
      }

      // Corner lotus finial pier centered on the miter bisector of vertex i
      const [xp, zp] = verts[(i + verts.length - 1) % verts.length];
      const dpx = x0 - xp, dpz = z0 - zp;
      const lp = Math.hypot(dpx, dpz) || 1;
      // Outward normals of incoming & outgoing edges (right-hand normal of CCW edge in XZ)
      const npX = -dpz / lp, npZ = dpx / lp;
      const nnX = -dz / edgeLen, nnZ = dx / edgeLen;
      const bx = npX + nnX, bz = npZ + nnZ;
      const bl = Math.hypot(bx, bz) || 1;
      const outX = bx / bl, outZ = bz / bl;

      dummy.position.set(x0 + outX * 0.68, PLAZA_TOP_Y, z0 + outZ * 0.68);
      dummy.rotation.set(0, Math.atan2(outX, outZ), 0);
      dummy.scale.set(1.0, 1.0, 1.0);
      dummy.updateMatrix();
      cornerMatrices.push(dummy.matrix.clone());
    }

    const straights = ctx.assets.instanced(straightAsset, straightMatrices, {
      name: 'pool_coping_straights',
      castShadow: false,
      receiveShadow: true,
      aoMapIntensity: 1.0,
      normalScale: 1.08,
      envMapIntensity: 0.60,
    });
    const corners = ctx.assets.instanced(cornerAsset, cornerMatrices, {
      name: 'pool_coping_corners',
      castShadow: true,
      receiveShadow: true,
      aoMapIntensity: 1.0,
      normalScale: 1.08,
      envMapIntensity: 0.65,
    });
    if (straights) copingGroup.add(straights);
    if (corners) copingGroup.add(corners);
    return copingGroup;
  }

  // Procedural fallback if V2 pool coping GLBs not yet baked
  const inner = makeChamferedRectPoints(halfW - 0.12, halfL - 0.12, chamfer - 0.08);
  const parts = [];

  const addRingLayer = (offsetIn, width, h, yBottom) => {
    const outerPts = makeChamferedRectPoints(
      halfW + offsetIn + width,
      halfL + offsetIn + width,
      chamfer + (offsetIn + width) * 0.42
    );
    const innerPts = makeChamferedRectPoints(
      halfW + offsetIn,
      halfL + offsetIn,
      chamfer + offsetIn * 0.42
    );

    const shape = new THREE.Shape();
    shape.moveTo(outerPts[0][0], outerPts[0][1]);
    for (let i = 1; i < outerPts.length; i++) shape.lineTo(outerPts[i][0], outerPts[i][1]);
    shape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(innerPts[0][0], innerPts[0][1]);
    for (let i = 1; i < innerPts.length; i++) hole.lineTo(innerPts[i][0], innerPts[i][1]);
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, steps: 1 });
    // Rotate so shape X->X, shape Y->-Z, extrusion +Z -> +Y
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, yBottom, centerZ);
    parts.push(geo);
  };

  // Lower outer apron step (y = 240.06..240.20)
  addRingLayer(0.0, 2.15, 0.14, PLAZA_TOP_Y);
  // Main carved coping slab overhanging water edge by 0.18m (casts crisp dark waterline shadow)
  addRingLayer(-0.18, 1.55, 0.16, PLAZA_TOP_Y + 0.14);
  // Crisp top beveled molding lip (y = 240.30..240.36)
  addRingLayer(0.05, 1.05, 0.06, PLAZA_TOP_Y + 0.30);

  // Subtle carved lotus corner bosses at the 8 chamfer corners
  for (const [px, py] of inner) {
    // World Z = centerZ - py (matching rotateX(-PI/2))
    const wx = px * 1.045;
    const wz = centerZ - py * 1.015;
    const bossBase = new THREE.BoxGeometry(0.86, 0.38, 0.86);
    bossBase.translate(wx, PLAZA_TOP_Y + 0.19, wz);
    parts.push(bossBase);
    const bossCap = new THREE.CylinderGeometry(0.24, 0.38, 0.16, 8);
    bossCap.translate(wx, PLAZA_TOP_Y + 0.45, wz);
    parts.push(bossCap);
  }

  const mesh = new THREE.Mesh(safeMerge(parts), marbleMat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// Custom Lunar Mirror Shader for Reflector
const LunarMirrorShader = {
  name: 'LunarMirrorShader',
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      color: { value: new THREE.Color(0x9fb8d8) },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-0.185, 0.454, -0.872).normalize() },
      uPlanarActive: { value: 1.0 },
      uPoolCenter: { value: new THREE.Vector2(0.0, POOL_BOUNDS.centerZ) },
      uPoolHalfSize: { value: new THREE.Vector2(POOL_BOUNDS.halfW, POOL_BOUNDS.halfL) },
    },
  ]),
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflUv;
    varying vec3 vWorldPos;
    #include <common>
    #include <fog_pars_vertex>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vReflUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      #include <logdepthbuf_vertex>
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec3 uMoonDir;
    uniform float uPlanarActive;
    uniform vec2 uPoolCenter;
    uniform vec2 uPoolHalfSize;

    varying vec4 vReflUv;
    varying vec3 vWorldPos;

    #include <common>
    #include <fog_pars_fragment>
    #include <logdepthbuf_pars_fragment>

    // V5 — Wind-driven, dual-scale lunar mirror.
    // Larger wave packets preserve the palace silhouette; capillary ripples fragment lunar highlights.
    vec2 rippleGradient(vec2 p, float t, out float glitter) {
      vec2 q = p - uPoolCenter;

      float windA =
          q.x * 0.31
        + q.y * 0.78
        - t * 0.74
        + sin(q.x * 0.17 + q.y * 0.083 + t * 0.21) * 1.25;

      float windB =
         -q.x * 0.52
        + q.y * 1.08
        - t * 0.91
        + cos(q.x * 0.13 - q.y * 0.16 + t * 0.16) * 0.90;

      float packet = 0.5 + 0.5 * sin(
          q.x * 0.41
        - q.y * 0.23
        + sin(q.y * 0.15 + t * 0.32) * 1.55
        + t * 0.39
      );

      vec2 largeWave =
          vec2( 0.37, 0.93) * cos(windA) * 0.0068
        + vec2(-0.43, 0.90) * sin(windB) * 0.0048;

      float capA =
          q.x * 2.85
        + q.y * 5.10
        - t * 2.08
        + sin(windA) * 0.76;

      float capB =
         -q.x * 4.15
        + q.y * 7.35
        - t * 2.72
        + cos(windB) * 0.63;

      float aaA = 1.0 - smoothstep(1.40, 3.10, fwidth(capA));
      float aaB = 1.0 - smoothstep(1.40, 3.10, fwidth(capB));

      vec2 capillary =
          vec2( 0.49, 0.87) * cos(capA) * 0.0052 * aaA
        + vec2(-0.50, 0.86) * sin(capB) * 0.0038 * aaB;

      float glintA = 0.5 + 0.5 * cos(windA + 0.65 * sin(windB));
      float glintB = 0.5 + 0.5 * cos(capA);

      glitter = smoothstep(
        0.27,
        0.88,
        glintA * 0.67 + mix(0.50, glintB, aaA) * 0.33
      );
      glitter *= 0.40 + 0.60 * packet;

      return largeWave + capillary * (0.42 + 0.58 * packet);
    }

    void main() {
      #include <logdepthbuf_fragment>

      vec2 localP = vWorldPos.xz - uPoolCenter;
      float lunarGlitter = 0.0;
      vec2 rGrad = rippleGradient(vWorldPos.xz, uTime, lunarGlitter);
      vec3 N = normalize(vec3(-rGrad.x, 1.0, -rGrad.y));
      vec3 V = normalize(cameraPosition - vWorldPos);
      float NoV = max(dot(N, V), 0.001);

      // Preserve vivid sky/palace/moon reflection from plaza camera while keeping trough deep obsidian
      float fresnel = mix(0.48, 0.99, pow(1.0 - NoV, 2.05));

      // Edge distance for crisp coping shadow, meniscus darkening & crystalline ice-crust rime
      vec2 edgeDist = uPoolHalfSize - abs(localP);
      float dEdge = min(edgeDist.x, edgeDist.y);
      float edgeAO = smoothstep(0.0, 1.15, dEdge);

      // Planar reflection sample preserving crisp reflected palace roof silhouette
      vec3 reflCol;
      if (uPlanarActive > 0.5) {
        vec4 uvP = vReflUv;
        uvP.xy += rGrad * uvP.w * 0.082;
        reflCol = texture2DProj(tDiffuse, uvP).rgb;
        // Gentle HDR shoulder keeps reflected cratered moon, palace eaves & cold lanterns vivid!
        reflCol = reflCol / (vec3(1.0) + reflCol * 0.18);
        reflCol *= mix(vec3(0.84, 0.89, 0.97), vec3(0.97, 0.99, 1.00), fresnel);
      } else {
        // Luminous analytic night-sky & moon reflection fallback (never a dead black hole!)
        vec3 R = reflect(-V, N);
        float skyGrad = smoothstep(0.0, 0.55, max(R.y, 0.0));
        reflCol = mix(vec3(0.11, 0.16, 0.27), vec3(0.04, 0.06, 0.13), skyGrad);
      }

      // Deep obsidian-jade mirror water body + faint submerged lunar ring medallion at center
      vec3 deepWater = vec3(0.012, 0.020, 0.040);
      float radCenter = length(localP);
      float moonMedallion = (1.0 - smoothstep(10.2, 11.0, radCenter)) * smoothstep(8.8, 9.6, radCenter)
                          + (1.0 - smoothstep(4.8, 5.4, radCenter)) * smoothstep(3.8, 4.4, radCenter);
      deepWater += vec3(0.045, 0.070, 0.115) * moonMedallion * (1.0 - fresnel);

      vec3 col = mix(deepWater, reflCol, fresnel);

      // V5 — View-dependent, wind-fragmented lunar shimmer (no artificial axial light column!)
      vec3 L = normalize(uMoonDir);
      vec3 moonReflection = normalize(reflect(-V, N));
      vec3 moonError = moonReflection - L;
      float angularError2 = dot(moonError, moonError);

      float lunarBroad = exp(-angularError2 * 27.0);
      float lunarCore  = exp(-angularError2 * 92.0);
      float lunarPacket = mix(0.055, 1.0, lunarGlitter);
      float lunarEnvelope = lunarBroad * 0.68 + lunarCore * 0.32;
      float lunarShimmer = lunarEnvelope * lunarPacket * fresnel * smoothstep(0.15, 1.90, dEdge);
      float lunarEnergy = mix(0.145, 0.074, clamp(uPlanarActive, 0.0, 1.0));
      col += vec3(0.70, 0.82, 1.00) * lunarShimmer * lunarEnergy;

      // Crystalline thin ice-crust rime hugging the inner stone coping rim (muted x0.88 to match coping!)
      float iceJagged = sin(vWorldPos.x * 1.45 + vWorldPos.z * 0.85) * 0.34
                      + sin(vWorldPos.x * 3.7 - vWorldPos.z * 2.9) * 0.18
                      + cos(vWorldPos.x * 7.2 + vWorldPos.z * 6.4) * 0.09;
      float iceReach = 0.72 + clamp(iceJagged, -0.32, 0.56);
      float iceCrust = 1.0 - smoothstep(iceReach * 0.55, iceReach, dEdge);
      float iceCrystals = 0.55 + 0.45 * sin(vWorldPos.x * 11.5 - vWorldPos.z * 9.8);
      float iceLip = smoothstep(iceReach * 0.45, iceReach * 0.78, dEdge) * (1.0 - smoothstep(iceReach * 0.78, iceReach * 1.04, dEdge));
      vec3 iceCol = mix(vec3(0.46, 0.60, 0.80), vec3(0.76, 0.86, 0.98), iceCrystals * 0.65 + fresnel * 0.35);
      col = mix(col, iceCol * 0.88, iceCrust * 0.46);
      col += vec3(0.62, 0.78, 0.98) * 0.88 * (iceLip * 0.18 + (1.0 - smoothstep(0.0, 0.45, dEdge)) * 0.07);

      // Subtle coping-edge shadow & bloom-safe highlight rolloff
      col *= mix(0.54, 1.0, edgeAO);
      vec3 over = max(col - vec3(0.78), vec3(0.0));
      col = min(col, vec3(0.78)) + over / (vec3(1.0) + over * 2.4);

      gl_FragColor = vec4(col, 1.0);

      #include <fog_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

const HIDDEN_IN_REFLECTION = new Set(['city', 'bearers', 'stairs', 'petrified', 'terrain']);

export async function buildPool(ctx, sharedUniforms, marbleMat, lodRefs = null) {
  const v2FlagsGroup = lodRefs?.v2FlagsGroup ?? null;
  const balustradeLod = lodRefs?.balustradeLod ?? null;
  const group = new THREE.Group();
  group.name = 'plaza-pool';

  // 1. Carved stepped white-marble coping rim (V2 Blender baked GLB or procedural fallback),
  //    isolated & muted x0.88 in linear outgoing radiance so coping never rivals the lanterns
  const coping = await buildPoolCoping(ctx, marbleMat);
  mutePoolCoping(coping);
  group.add(coping);

  // 2. Dark obsidian-stone shallow basin floor just below water plane
  const floorGeo = createChamferedWaterGeometry(
    POOL_BOUNDS.halfW,
    POOL_BOUNDS.halfL,
    POOL_BOUNDS.chamfer
  );
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x0a101b,
    roughness: 0.75,
    metalness: 0.1,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, PLAZA_TOP_Y + 0.05, POOL_BOUNDS.centerZ);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // 3. Mirror-still planar Reflector surface (512x512 crisp eaves reflection; heavy zones & sky Points culled)
  const waterGeo = createChamferedWaterGeometry(
    POOL_BOUNDS.halfW + 0.05,
    POOL_BOUNDS.halfL + 0.05,
    POOL_BOUNDS.chamfer
  );
  const reflector = new Reflector(waterGeo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    color: 0x9fb8d8,
    shader: LunarMirrorShader,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, POOL_BOUNDS.waterY, POOL_BOUNDS.centerZ);
  reflector.material.fog = true;
  reflector.material.uniforms.uTime = sharedUniforms.uTime;
  reflector.material.uniforms.uMoonDir.value.copy(ctx.world.moon.visualDir || ctx.moonDir);

  // Smart performance guard around Reflector.onBeforeRender:
  // - Skip reflection pass entirely when camera is below pool, far (>460m), OR pool AABB is outside camera frustum (?view=moon, ?view=goddess, etc.)
  // - Temporarily hide distant/heavy zones + sky Points (30k stars/motes) during reflection pass
  const origOnBeforeRender = reflector.onBeforeRender.bind(reflector);
  const poolCenter = new THREE.Vector3(0, POOL_BOUNDS.waterY, POOL_BOUNDS.centerZ);
  const poolBox = new THREE.Box3(
    new THREE.Vector3(-POOL_BOUNDS.halfW - 0.5, POOL_BOUNDS.waterY - 0.5, POOL_BOUNDS.zNorth - 0.5),
    new THREE.Vector3(POOL_BOUNDS.halfW + 0.5, POOL_BOUNDS.waterY + 0.5, POOL_BOUNDS.zSouth + 0.5)
  );
  const frustum = new THREE.Frustum();
  const projScreenMat = new THREE.Matrix4();
  const reflCamDir = new THREE.Vector3();
  const lastReflCamPos = new THREE.Vector3();
  const lastReflCamDir = new THREE.Vector3(0, 0, -1);
  let lastReflFov = -1;
  let lastReflAspect = -1;
  let hasRenderedReflection = false;
  let wasPlanarActive = false;
  let framesSinceReflection = 0;
  let forceNextReflection = true;
  let isRenderingReflection = false;
  let floatingBlossomsIM = null;

  const markReflectionDirty = () => { forceNextReflection = true; };
  ctx.events?.addEventListener?.('view', markReflectionDirty);
  ctx.events?.addEventListener?.('petrify', markReflectionDirty);

  reflector.onBeforeRender = function (renderer, scene, camera, geometry, material, renderGroup) {
    if (isRenderingReflection) return;
    const camY = camera.position.y;
    const distSq = camera.position.distanceToSquared(poolCenter);
    // Active within 210 m of pool center; immediately skip when past plaza facing away from pool
    // (goddessFace, sanctum, palace) or below/far (>210m)
    camera.getWorldDirection(reflCamDir);
    if (camY < PLAZA_TOP_Y + 0.15 || distSq > 210 * 210 || (camera.position.z < -615 && reflCamDir.z < 0.10)) {
      reflector.material.uniforms.uPlanarActive.value = 0.0;
      wasPlanarActive = false;
      return;
    }

    // Strict frustum check so ?view=moon (looking up) or facing away never triggers a reflection render
    projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMat);
    if (!frustum.intersectsBox(poolBox)) {
      reflector.material.uniforms.uPlanarActive.value = 0.0;
      wasPlanarActive = false;
      return;
    }

    reflector.material.uniforms.uPlanarActive.value = 1.0;

    // Quality-preset Reflector throttling:
    //   ultra / ?shot -> interval = 1 (render every frame, zero change!)
    //   balanced (3) / smooth (4) -> reuse cached 512^2 planar reflection & matched textureMatrix
    //   unless N frames elapsed OR camera moved/rotated/zoomed past epsilon!
    const rawInterval = ctx?.qualityConfig?.reflectorInterval;
    const interval = Number.isFinite(rawInterval) ? Math.max(1, Math.round(rawInterval)) : 1;
    if (interval > 1 && hasRenderedReflection && wasPlanarActive && !forceNextReflection) {
      framesSinceReflection++;
      const posMoved = camera.position.distanceToSquared(lastReflCamPos) > 0.0064; // > 8 cm
      const dirRotated = reflCamDir.dot(lastReflCamDir) < 0.99992;                 // > ~0.72 deg
      const fovChanged = Math.abs((camera.fov ?? 55) - lastReflFov) > 0.01;
      const aspectChanged = Math.abs((camera.aspect ?? 1.77) - lastReflAspect) > 0.005;
      if (framesSinceReflection < interval && !posMoved && !dirRotated && !fovChanged && !aspectChanged) {
        return;
      }
    }

    wasPlanarActive = true;
    forceNextReflection = false;
    framesSinceReflection = 0;
    lastReflCamPos.copy(camera.position);
    lastReflCamDir.copy(reflCamDir);
    lastReflFov = camera.fov ?? 55;
    lastReflAspect = camera.aspect ?? 1.77;
    hasRenderedReflection = true;
    const saved = [];
    // 1. Hide flat 3D flagstone tiles & floating water blossoms during planar reflection pass
    if (v2FlagsGroup && v2FlagsGroup.visible) {
      saved.push(v2FlagsGroup);
      v2FlagsGroup.visible = false;
    }
    if (floatingBlossomsIM && floatingBlossomsIM.visible) {
      saved.push(floatingBlossomsIM);
      floatingBlossomsIM.visible = false;
    }
    // 2. Swap high-poly cliff balustrade detail (~774k tris) to coarse rail proxy during reflection pass
    let swappedBalustrade = false;
    let prevBalLodVisible = false;
    if (balustradeLod && balustradeLod.v2DetailGroup && balustradeLod.v2DetailGroup.visible) {
      swappedBalustrade = true;
      prevBalLodVisible = Boolean(balustradeLod.lodGroup?.visible);
      balustradeLod.v2DetailGroup.visible = false;
      if (balustradeLod.lodGroup) balustradeLod.lodGroup.visible = true;
    }
    for (const child of scene.children) {
      if (!child || !child.visible) continue;
      if (HIDDEN_IN_REFLECTION.has(child.name)) {
        saved.push(child);
        child.visible = false;
      } else if (child.name === 'sky') {
        // Hide 30k+ star/mote Points inside sky during planar reflection pass
        for (const sc of child.children) {
          if (sc && sc.isPoints && sc.visible) {
            saved.push(sc);
            sc.visible = false;
          }
        }
      }
    }
    // 3. Notify @palace to temporarily hide sub-pixel dougong/balustrade/wadang/door details (~3.6M tris)
    const palaceReflLod = ctx?.registry?.palace?.setReflectionLod;
    if (typeof palaceReflLod === 'function') palaceReflLod(true);
    isRenderingReflection = true;
    try {
      origOnBeforeRender(renderer, scene, camera, geometry, material, renderGroup);
    } finally {
      isRenderingReflection = false;
      if (typeof palaceReflLod === 'function') palaceReflLod(false);
      if (swappedBalustrade) {
        balustradeLod.v2DetailGroup.visible = true;
        if (balustradeLod.lodGroup) balustradeLod.lodGroup.visible = prevBalLodVisible;
      }
      for (const child of saved) child.visible = true;
    }
  };

  group.add(reflector);

  // 4. ~60 Instanced Drifting Pale-Gold Osmanthus Blossoms on the Water Mirror (+1 draw, castShadow=false)
  const petalParts = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const p = new THREE.CircleGeometry(0.078, 4);
    p.scale(0.72, 1.25, 1.0);
    p.rotateX(-Math.PI / 2 + 0.10);
    p.rotateY(a);
    p.translate(Math.cos(a) * 0.052, 0.008, Math.sin(a) * 0.052);
    petalParts.push(p);
  }
  const floatingGeo = safeMerge(petalParts);
  const floatingMat = new THREE.MeshStandardMaterial({
    color: 0xf0e6ce,
    emissive: 0xc2b898,
    emissiveIntensity: 0.45,
    roughness: 0.48,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  floatingMat.userData = { skipPatina: true };

  const FLOAT_COUNT = 60;
  floatingBlossomsIM = new THREE.InstancedMesh(floatingGeo, floatingMat, FLOAT_COUNT);
  floatingBlossomsIM.name = 'plaza_pool_floating_blossoms';
  floatingBlossomsIM.castShadow = false;
  floatingBlossomsIM.receiveShadow = false;

  const floatData = [];
  const fDummy = new THREE.Object3D();
  const fCol = new THREE.Color();
  const hashF = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  for (let i = 0; i < FLOAT_COUNT; i++) {
    // Cluster gently toward east/south-east side (downwind from ancient 月桂 tree!) & pool edges
    const biasEast = hashF(i * 3.1 + 1.0) < 0.65 ? 1 : -1;
    const u = hashF(i * 7.3 + 2.0);
    const v = hashF(i * 11.7 + 3.0);
    const x = biasEast > 0
      ? (2.0 + Math.pow(u, 0.72) * (POOL_BOUNDS.halfW - 4.2))
      : (-1.0 - Math.pow(u, 1.15) * (POOL_BOUNDS.halfW - 4.2));
    const z = POOL_BOUNDS.zNorth + 6.5 + v * (POOL_BOUNDS.zSouth - POOL_BOUNDS.zNorth - 13.0);
    const s = 0.85 + hashF(i * 13.9 + 4.0) * 1.15;
    floatData.push({
      bx: x,
      bz: z,
      phase: hashF(i * 17.3 + 5.0) * Math.PI * 2,
      speed: 0.22 + hashF(i * 19.1 + 6.0) * 0.35,
      ampX: 0.35 + hashF(i * 23.7 + 7.0) * 0.65,
      ampZ: 0.40 + hashF(i * 29.3 + 8.0) * 0.75,
      yaw0: hashF(i * 31.1 + 9.0) * Math.PI * 2,
      scale: s,
    });
    fCol.setHSL(0.12 + (hashF(i * 37.0) - 0.5) * 0.04, 0.30, 0.78 + hashF(i * 41.0) * 0.16);
    floatingBlossomsIM.setColorAt(i, fCol);
  }
  if (floatingBlossomsIM.instanceColor) floatingBlossomsIM.instanceColor.needsUpdate = true;

  function update(dt, t) {
    if (!floatingBlossomsIM.visible) return;
    const wy = POOL_BOUNDS.waterY + 0.016;
    for (let i = 0; i < FLOAT_COUNT; i++) {
      const d = floatData[i];
      const px = d.bx + Math.sin(t * d.speed + d.phase) * d.ampX;
      const pz = d.bz + Math.cos(t * d.speed * 0.82 + d.phase) * d.ampZ;
      fDummy.position.set(px, wy, pz);
      fDummy.rotation.set(0, d.yaw0 + t * 0.14 * (i % 2 === 0 ? 1 : -1), 0);
      fDummy.scale.setScalar(d.scale);
      fDummy.updateMatrix();
      floatingBlossomsIM.setMatrixAt(i, fDummy.matrix);
    }
    floatingBlossomsIM.instanceMatrix.needsUpdate = true;
  }
  update(0.016, 0);
  floatingBlossomsIM.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, POOL_BOUNDS.waterY, POOL_BOUNDS.centerZ),
    76
  );
  group.add(floatingBlossomsIM);

  // Hide 40cm tall pool coping & floating blossoms when camera is far south, below plateau, or pitching steeply up (?view=moon)
  const _camDir = new THREE.Vector3();
  function updateLOD(camera) {
    if (!camera) return;
    camera.getWorldDirection(_camDir);
    const isFarBelow = (camera.position.y < 190 && camera.position.z > -100) || camera.position.z > 200;
    const isSteepUp = _camDir.y > 0.30 && camera.position.y < 252;
    const hideDetail = isFarBelow || isSteepUp;
    coping.visible = !hideDetail;
    floatingBlossomsIM.visible = !hideDetail;
  }

  return { group, reflector, update, updateLOD };
}
