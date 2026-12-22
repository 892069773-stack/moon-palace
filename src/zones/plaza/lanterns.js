// ============================================================================
//  src/zones/plaza/lanterns.js — Two rows of 28 ~7.2 m tall palace/石灯籠
//  hybrid lanterns (x=±46, z=-335..-595 every 20 m), instanced, cold moon-fire
//  with individual slow flicker, atmospheric glow halos, & max 4 real PointLights.
//  Owner: @plaza
// ============================================================================
import * as THREE from 'three';
import {
  createGraniteTextures,
  createBronzeTextures,
  createGlowSpriteTexture,
  safeMerge,
} from './textures.js';
import { PLAZA_TOP_Y } from './ground.js';

// Build a curved hexagonal palace roof (攒尖顶) with genuinely concave slopes
// and upturned corner eaves (翘角) — NOT a straight cone.
function createCurvedHexRoofGeometry(yBase, height, rBottom, rTop) {
  const sides = 6;
  const uSegs = 4; // subdivisions across each of the 6 faces
  const vSegs = 8; // subdivisions from eave tip (0) to roof crown (1)

  const positions = [];
  const uvs = [];
  const indices = [];

  const evalPoint = (sideIdx, u, v) => {
    const a0 = (sideIdx / sides) * Math.PI * 2;
    const a1 = ((sideIdx + 1) / sides) * Math.PI * 2;
    // Concave radial sweep from eave (v=0) up to apex crown (v=1)
    const rProfile = rTop + (rBottom - rTop) * Math.pow(1.0 - v, 0.72);
    // Corner factor: 1 at corner vertices (u=0 or u=1), 0 at face midpoint (u=0.5)
    const cornerness = Math.pow(Math.abs(u * 2.0 - 1.0), 2.2);
    const eaveWeight = Math.pow(1.0 - v, 2.3);
    // Upturned corner eave flare (翘角)
    const flareR = cornerness * eaveWeight * 0.24;
    const upturnY = cornerness * eaveWeight * 0.36;

    // Linear interpolation along the hexagonal face edge at radius rProfile
    const x0 = Math.cos(a0) * rProfile, z0 = Math.sin(a0) * rProfile;
    const x1 = Math.cos(a1) * rProfile, z1 = Math.sin(a1) * rProfile;
    let x = x0 + (x1 - x0) * u;
    let z = z0 + (z1 - z0) * u;
    const len = Math.hypot(x, z) || 1;
    x += (x / len) * flareR;
    z += (z / len) * flareR;

    // Concave roof pitch profile + corner upturn
    const y = yBase + height * Math.pow(v, 1.52) + upturnY;
    return [x, y, z];
  };

  let vOffset = 0;
  for (let s = 0; s < sides; s++) {
    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs;
      for (let iu = 0; iu <= uSegs; iu++) {
        const u = iu / uSegs;
        const [x, y, z] = evalPoint(s, u, v);
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }
    const stride = uSegs + 1;
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = vOffset + iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // Outward-facing winding
        indices.push(a, c, b, b, c, d);
      }
    }
    vOffset += (vSegs + 1) * stride;
  }

  // Add subtle underside eave soffit ring so looking upward from the plaza never sees holes
  const soffitBase = vOffset;
  const rInner = rBottom * 0.56;
  for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * Math.PI * 2;
    const a1 = ((s + 1) / sides) * Math.PI * 2;
    const [ex0, ey0, ez0] = evalPoint(s, 0, 0);
    const [ex1, ey1, ez1] = evalPoint(s, 1, 0);
    const ix0 = Math.cos(a0) * rInner, iz0 = Math.sin(a0) * rInner;
    const ix1 = Math.cos(a1) * rInner, iz1 = Math.sin(a1) * rInner;
    const base = positions.length / 3;
    positions.push(
      ex0, ey0 - 0.04, ez0,
      ex1, ey1 - 0.04, ez1,
      ix0, yBase - 0.06, iz0,
      ix1, yBase - 0.06, iz1
    );
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Build curved bronze hip ribs along all 6 upturned roof ridges + hanging chime tips
function createBronzeRoofTrims(yBase, height, rBottom, rTop) {
  const parts = [];
  const sides = 6;
  for (let s = 0; s < sides; s++) {
    const angle = (s / sides) * Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const v = i / 8;
      const rProfile = rTop + (rBottom - rTop) * Math.pow(1.0 - v, 0.72);
      const eaveWeight = Math.pow(1.0 - v, 2.3);
      const r = rProfile + eaveWeight * 0.28;
      const y = yBase + height * Math.pow(v, 1.52) + eaveWeight * 0.39 + 0.035;
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const rib = new THREE.TubeGeometry(curve, 10, 0.042, 5, false);
    parts.push(rib);

    // Upturned bronze horn tip + delicate hanging bronze drop-chime at each corner eave
    const tip = pts[0];
    const finial = new THREE.ConeGeometry(0.055, 0.22, 5);
    finial.translate(tip.x, tip.y + 0.07, tip.z);
    parts.push(finial);

    const drop = new THREE.CylinderGeometry(0.015, 0.05, 0.24, 5);
    drop.translate(tip.x * 0.98, tip.y - 0.16, tip.z * 0.98);
    parts.push(drop);
  }
  return parts;
}

export async function buildLanterns(ctx, sharedUniforms) {
  const { world } = ctx;
  const P = world.plaza;
  const group = new THREE.Group();
  group.name = 'plaza-lanterns';

  // Compute exact 28 lantern coordinates from world.plaza contract
  const positions = [];
  for (const x of P.lanternRowsX) {
    for (let z = P.lanternFirstZ; z >= P.lanternLastZ; z -= P.lanternSpacing) {
      positions.push({ x, z });
    }
  }
  const count = positions.length; // 28

  const graniteTex = createGraniteTextures();
  const bronzeTex = createBronzeTextures();

  // Try V2 Blender high->low baked lantern GLB (carved lotus petals, pierced 3D bronze firebox,
  // concave 筒瓦 tiled canopy w/ hanging chimes + 2K Normal & ORM maps); fall back smoothly if absent
  const lanternAsset = await ctx.assets?.load?.('plaza/lantern');

  const dummy = new THREE.Object3D();
  const lanternMatrices = [];
  const haloCoords = new Float32Array(count * 3);
  const haloIdxs = new Float32Array(count);
  // Per-lantern V4 state: (baseIntensity, phaseOffset, speedMul, failFlag)
  // Asymmetric dimmed/frost-encrusted failing lanterns at indices 5 (-46,-435) & 20 (+46,-455)
  const lanternStates = new Float32Array(count * 4);
  const FAILING_INDICES = new Set([5, 20]);

  positions.forEach(({ x, z }, i) => {
    // Deterministic, zero-allocation per-instance imperfections (Wave C4):
    // ±8 cm translation, ±3° lean, ±1.5° yaw — keeps strict row contract while breaking CGI perfection!
    const jx = 0.08 * Math.sin((i + 1) * 12.9898);
    const jz = 0.08 * Math.sin((i + 1) * 78.233);
    const tiltX = THREE.MathUtils.degToRad(3.0) * Math.sin((i + 1) * 39.346);
    const tiltZ = THREE.MathUtils.degToRad(3.0) * Math.sin((i + 1) * 11.135);
    const yaw = Math.PI / 6 + THREE.MathUtils.degToRad(1.5) * Math.sin((i + 1) * 4.123);

    dummy.position.set(x + jx, PLAZA_TOP_Y, z + jz);
    dummy.rotation.set(tiltX, yaw, tiltZ);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lanternMatrices.push(dummy.matrix.clone());

    haloCoords[i * 3] = x + jx;
    haloCoords[i * 3 + 1] = PLAZA_TOP_Y + 4.86;
    haloCoords[i * 3 + 2] = z + jz;
    haloIdxs[i] = i;

    const isFail = FAILING_INDICES.has(i) ? 1.0 : 0.0;
    const h0 = Math.abs(Math.sin((i + 1) * 43.758));
    const h1 = Math.abs(Math.sin((i + 1) * 91.137));
    const baseInt = isFail > 0.5 ? (0.26 + h0 * 0.08) : (0.78 + h0 * 0.40);
    const phaseOff = i * 2.371 + h1 * 6.283;
    const speedMul = isFail > 0.5 ? (2.3 + h0 * 0.9) : (0.72 + (i * 0.17) % 0.45);
    lanternStates[i * 4 + 0] = baseInt;
    lanternStates[i * 4 + 1] = phaseOff;
    lanternStates[i * 4 + 2] = speedMul;
    lanternStates[i * 4 + 3] = isFail;
  });

  let v2LanternGroup = null;
  let lodLanternIM = null;
  if (lanternAsset) {
    v2LanternGroup = ctx.assets.instanced(lanternAsset, lanternMatrices, {
      name: 'plaza_lantern_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.05,
      normalScale: 1.05,
      envMapIntensity: 0.72,
    });
    if (v2LanternGroup) {
      v2LanternGroup.userData.patina = 'granite';
      group.add(v2LanternGroup);
    }

    // Lightweight distant pillar silhouette (~16 tris × 28 = 448 tris vs 246k tris!)
    // Shown alongside the glowing panes & halos when camera is >600 m away (hero/overview/city/street)
    const lodGeo = new THREE.CylinderGeometry(0.45, 0.78, 6.2, 6);
    lodGeo.translate(0, 3.1, 0);
    const lodMat = new THREE.MeshStandardMaterial({ color: 0x3b4658, roughness: 0.85, metalness: 0.1 });
    lodLanternIM = new THREE.InstancedMesh(lodGeo, lodMat, count);
    lodLanternIM.castShadow = false;
    lodLanternIM.receiveShadow = false;
    lodLanternIM.visible = false;
    lanternMatrices.forEach((m, i) => lodLanternIM.setMatrixAt(i, m));
    lodLanternIM.instanceMatrix.needsUpdate = true;
    lodLanternIM.computeBoundingSphere();
    group.add(lodLanternIM);
  } else {
    // Procedural fallback if V2 GLB not yet baked
    const stoneParts = [];
    const sBase1 = new THREE.CylinderGeometry(1.52, 1.66, 0.38, 6); sBase1.translate(0, 0.19, 0); stoneParts.push(sBase1);
    const sBase2 = new THREE.CylinderGeometry(1.22, 1.38, 0.34, 6); sBase2.translate(0, 0.55, 0); stoneParts.push(sBase2);
    const sLotusLow = new THREE.CylinderGeometry(0.76, 1.12, 0.36, 6); sLotusLow.translate(0, 0.90, 0); stoneParts.push(sLotusLow);
    const sCollarLow = new THREE.CylinderGeometry(0.56, 0.62, 0.16, 6); sCollarLow.translate(0, 1.16, 0); stoneParts.push(sCollarLow);

    const sShaftBot = new THREE.CylinderGeometry(0.41, 0.47, 1.08, 6); sShaftBot.translate(0, 1.78, 0); stoneParts.push(sShaftBot);
    const sRing = new THREE.CylinderGeometry(0.52, 0.52, 0.18, 6); sRing.translate(0, 2.38, 0); stoneParts.push(sRing);
    const sShaftTop = new THREE.CylinderGeometry(0.37, 0.41, 1.04, 6); sShaftTop.translate(0, 2.98, 0); stoneParts.push(sShaftTop);

    const sMidWaist = new THREE.CylinderGeometry(0.72, 0.44, 0.28, 6); sMidWaist.translate(0, 3.64, 0); stoneParts.push(sMidWaist);
    const sMidLotus = new THREE.CylinderGeometry(1.10, 0.78, 0.30, 6); sMidLotus.translate(0, 3.93, 0); stoneParts.push(sMidLotus);
    const sMidDeck = new THREE.CylinderGeometry(1.06, 1.08, 0.14, 6); sMidDeck.translate(0, 4.14, 0); stoneParts.push(sMidDeck);

    const sRoof = createCurvedHexRoofGeometry(5.52, 1.02, 1.48, 0.24);
    stoneParts.push(sRoof);

    const stoneGeo = safeMerge(stoneParts);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xbac7dc,
      map: graniteTex.map,
      bumpMap: graniteTex.bumpMap,
      bumpScale: 0.055,
      roughness: 0.72,
      metalness: 0.06,
    });
    stoneMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float lRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.8);
         totalEmissiveRadiance += vec3(0.18, 0.28, 0.44) * lRim;`
      );
    };
    stoneMat.customProgramCacheKey = () => 'plaza-lantern-stone';

    const bronzeParts = [];
    const bSillLow = new THREE.CylinderGeometry(0.84, 0.88, 0.12, 6); bSillLow.translate(0, 4.26, 0); bronzeParts.push(bSillLow);
    const bSillUp = new THREE.CylinderGeometry(0.92, 0.84, 0.14, 6); bSillUp.translate(0, 5.45, 0); bronzeParts.push(bSillUp);

    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const cx = Math.cos(a) * 0.76;
      const cz = Math.sin(a) * 0.76;
      const mullion = new THREE.CylinderGeometry(0.055, 0.065, 1.24, 6);
      mullion.translate(cx, 4.86, cz);
      bronzeParts.push(mullion);

      const brk = new THREE.BoxGeometry(0.28, 0.12, 0.08);
      brk.rotateY(-a);
      brk.translate(Math.cos(a) * 0.86, 5.36, Math.sin(a) * 0.86);
      bronzeParts.push(brk);

      const am = ((s + 0.5) / 6) * Math.PI * 2;
      const mx = Math.cos(am) * 0.67;
      const mz = Math.sin(am) * 0.67;
      const muntin = new THREE.BoxGeometry(0.035, 1.12, 0.035);
      muntin.rotateY(-am);
      muntin.translate(mx, 4.86, mz);
      bronzeParts.push(muntin);
    }
    const bBelt = new THREE.TorusGeometry(0.71, 0.028, 5, 6);
    bBelt.rotateX(Math.PI / 2);
    bBelt.translate(0, 4.86, 0);
    bronzeParts.push(bBelt);
    bronzeParts.push(...createBronzeRoofTrims(5.52, 1.02, 1.48, 0.24));

    const bCrown = new THREE.CylinderGeometry(0.32, 0.42, 0.14, 6); bCrown.translate(0, 6.58, 0); bronzeParts.push(bCrown);
    const bCup = new THREE.CylinderGeometry(0.24, 0.14, 0.16, 8); bCup.translate(0, 6.72, 0); bronzeParts.push(bCup);
    const bPearl = new THREE.SphereGeometry(0.20, 10, 8); bPearl.scale(1, 1.38, 1); bPearl.translate(0, 7.00, 0); bronzeParts.push(bPearl);
    const bSpire = new THREE.ConeGeometry(0.055, 0.24, 6); bSpire.translate(0, 7.26, 0); bronzeParts.push(bSpire);

    const bronzeGeo = safeMerge(bronzeParts);
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x4d5d6e,
      map: bronzeTex.map,
      bumpMap: bronzeTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.42,
      metalness: 0.72,
    });

    const stoneIM = new THREE.InstancedMesh(stoneGeo, stoneMat, count);
    stoneIM.castShadow = true;
    stoneIM.receiveShadow = true;
    stoneIM.userData.occluder = true;

    const bronzeIM = new THREE.InstancedMesh(bronzeGeo, bronzeMat, count);
    bronzeIM.castShadow = false;
    bronzeIM.receiveShadow = true;

    lanternMatrices.forEach((m, i) => {
      stoneIM.setMatrixAt(i, m);
      bronzeIM.setMatrixAt(i, m);
    });
    stoneIM.instanceMatrix.needsUpdate = true;
    bronzeIM.instanceMatrix.needsUpdate = true;
    stoneIM.computeBoundingSphere();
    bronzeIM.computeBoundingSphere();
    group.add(stoneIM, bronzeIM);
  }

  // -------------------------------------------------------------------------
  // 3. Glowing Frosted Moon-Paper Hexagonal Firebox Panes (Bloom-ready HDR)
  //    Per-instance slow individual flicker matching ground light pools!
  // -------------------------------------------------------------------------
  const paneGeo = new THREE.CylinderGeometry(0.61, 0.59, 1.12, 6, 1, false);
  if (lanternAsset) paneGeo.rotateY(Math.PI / 6); // align vertices with Blender hex cage corners
  paneGeo.translate(0, 4.86, 0);

  const idxAttr = new Float32Array(count);
  for (let i = 0; i < count; i++) idxAttr[i] = i;
  paneGeo.setAttribute('aLanternIdx', new THREE.InstancedBufferAttribute(idxAttr, 1));
  paneGeo.setAttribute('aLanternState', new THREE.InstancedBufferAttribute(lanternStates, 4));

  const paneMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: sharedUniforms.uTime,
        uColdCore: { value: new THREE.Color(0xf4fbff) },
        uColdEdge: { value: new THREE.Color(0x88ccff) },
      },
    ]),
    fog: true,
    vertexShader: /* glsl */ `
      attribute float aLanternIdx;
      attribute vec4 aLanternState;
      varying vec2 vUv;
      varying float vIdx;
      varying float vLocalY;
      varying vec4 vState;
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = uv;
        vIdx = aLanternIdx;
        vLocalY = (position.y - 4.29) / 1.14;
        vState = aLanternState;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColdCore;
      uniform vec3 uColdEdge;
      varying vec2 vUv;
      varying float vIdx;
      varying float vLocalY;
      varying vec4 vState;
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        // Per-lantern varied intensity, asynchronous flicker & frost-encrusted failing sputter!
        float baseInt = vState.x;
        float ph = vState.y;
        float freq = vState.z;
        float isFail = vState.w;

        float flk = 0.88
          + 0.08 * sin(uTime * freq + ph)
          + 0.04 * sin(uTime * 1.93 + ph * 1.7);
        // Failing lanterns sputter nervously with frosted dim blue-slate panes
        float sputter = mix(1.0, 0.45 + 0.55 * step(0.28, fract(sin(floor(uTime * 3.5 + ph) * 12.9898) * 43758.5)), isFail);

        float centerMask = clamp(1.0 - abs(vLocalY - 0.48) * 1.32, 0.0, 1.0);
        float sway = 0.94 + 0.06 * sin(vLocalY * 9.0 - uTime * 2.4 + ph);

        vec3 col = mix(uColdEdge, uColdCore, pow(centerMask, 0.72));
        col = mix(col, vec3(0.46, 0.64, 0.82), isFail * 0.62);
        vec3 hdr = col * (1.28 + centerMask * 1.45) * baseInt * flk * sputter * sway;
        gl_FragColor = vec4(hdr, 1.0);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  // -------------------------------------------------------------------------
  // 4. Inner Floating Cold Moon-Flame Core (subtle pure-white bloom spark)
  // -------------------------------------------------------------------------
  const flameGeo = new THREE.OctahedronGeometry(0.24, 1);
  flameGeo.scale(0.85, 1.95, 0.85);
  flameGeo.translate(0, 4.86, 0);
  flameGeo.setAttribute('aLanternIdx', new THREE.InstancedBufferAttribute(idxAttr, 1));
  flameGeo.setAttribute('aLanternState', new THREE.InstancedBufferAttribute(lanternStates, 4));

  const flameMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
    },
    vertexShader: /* glsl */ `
      attribute float aLanternIdx;
      attribute vec4 aLanternState;
      uniform float uTime;
      varying float vIdx;
      varying vec4 vState;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vIdx = aLanternIdx;
        vState = aLanternState;
        float ph = aLanternState.y;
        vec3 p = position;
        float h = clamp((p.y - 4.4) / 0.9, 0.0, 1.0);
        p.x += sin(uTime * 1.6 + ph + h * 3.0) * 0.035 * h;
        p.z += cos(uTime * 1.3 + ph + h * 3.0) * 0.035 * h;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vIdx;
      varying vec4 vState;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        float ph = vState.y;
        float flk = 0.90 + 0.10 * sin(uTime * vState.z + ph);
        float dim = mix(vState.x, vState.x * 0.55, vState.w);
        gl_FragColor = vec4(vec3(2.5, 3.3, 4.2) * flk * dim, 1.0);
      }
    `,
  });

  const paneIM = new THREE.InstancedMesh(paneGeo, paneMat, count);
  paneIM.castShadow = false;
  const flameIM = new THREE.InstancedMesh(flameGeo, flameMat, count);
  flameIM.castShadow = false;

  lanternMatrices.forEach((m, i) => {
    paneIM.setMatrixAt(i, m);
    flameIM.setMatrixAt(i, m);
  });

  paneIM.instanceMatrix.needsUpdate = true;
  flameIM.instanceMatrix.needsUpdate = true;
  paneIM.computeBoundingSphere();
  flameIM.computeBoundingSphere();

  // -------------------------------------------------------------------------
  // 5. Soft Cold Atmospheric Glow Halos (1 single Points draw call!)
  // -------------------------------------------------------------------------
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloCoords, 3));
  haloGeo.setAttribute('aLanternIdx', new THREE.BufferAttribute(haloIdxs, 1));
  haloGeo.setAttribute('aLanternState', new THREE.BufferAttribute(lanternStates, 4));
  const glowTex = createGlowSpriteTexture();

  const haloMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: sharedUniforms.uTime,
        uMap: { value: glowTex },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
    ]),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    vertexShader: /* glsl */ `
      attribute float aLanternIdx;
      attribute vec4 aLanternState;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFlicker;
      varying float vFail;
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      void main() {
        float baseInt = aLanternState.x;
        float ph = aLanternState.y;
        float freq = aLanternState.z;
        vFail = aLanternState.w;
        float flk = 0.86 + 0.10 * sin(uTime * freq + ph) + 0.04 * sin(uTime * 1.93 + ph * 1.7);
        vFlicker = flk * baseInt;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(-mvPosition.z, 4.0);
        float sizeScale = mix(0.75 + 0.32 * baseInt, 0.45, vFail);
        gl_PointSize = clamp((3400.0 * sizeScale * uPixelRatio) / dist, 10.0, 205.0);
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vFlicker;
      varying float vFail;
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec4 tex = texture2D(uMap, gl_PointCoord);
        vec3 baseTint = mix(vec3(0.56, 0.84, 1.0), vec3(0.42, 0.62, 0.84), vFail);
        vec3 col = tex.rgb * baseTint * vFlicker * 0.66;
        gl_FragColor = vec4(col, tex.a * mix(0.58, 0.28, vFail));
        #include <fog_fragment>
      }
    `,
  });
  haloGeo.computeBoundingSphere();
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.frustumCulled = true;

  // -------------------------------------------------------------------------
  // 6. Real PointLights — strictly 4 max (per PLAN.md §4 Rule #4!)
  //    Balanced intensity + physical decay=2.0 to avoid harsh wet-floor glare hotspots
  // -------------------------------------------------------------------------
  const lightSpecs = [
    { x: -46, z: -375, base: 20, phase: 0.9 },
    { x:  46, z: -435, base: 22, phase: 2.4 },
    { x: -46, z: -515, base: 20, phase: 4.1 },
    { x:  46, z: -575, base: 22, phase: 5.3 },
  ];
  const pointLights = [];
  for (const spec of lightSpecs) {
    const pl = new THREE.PointLight(0xaad8ff, spec.base, 54, 1.85);
    pl.position.set(spec.x, PLAZA_TOP_Y + 5.1, spec.z);
    pl.castShadow = false; // only moon DirectionalLight casts shadows
    group.add(pl);
    pointLights.push({ light: pl, base: spec.base, phase: spec.phase });
  }

  group.add(paneIM, flameIM, halos);

  let lastFarLod = null;
  function updateLOD(camera) {
    if (!camera || !v2LanternGroup) return;
    const isFar = (camera.position.y < 190 && camera.position.z > -100) || camera.position.z > 200;
    if (isFar === lastFarLod) return;
    lastFarLod = isFar;
    v2LanternGroup.visible = !isFar;
    if (lodLanternIM) lodLanternIM.visible = isFar;
  }

  function update(dt, t) {
    for (let i = 0; i < pointLights.length; i++) {
      const p = pointLights[i];
      p.light.intensity = p.base * (0.90 + 0.08 * Math.sin(t * (0.78 + i * 0.11) + p.phase));
    }
  }

  return { group, update, updateLOD, graniteTex, bronzeTex, count };
}
