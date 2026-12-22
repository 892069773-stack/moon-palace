// ============================================================================
//  src/characters/bearers.js — 380+ Hooded Cloaked Lantern Bearers (挑灯人)
//  OWNER: @city
//  Module contract: export async function build(ctx) -> { group, update(dt,t), api }
//  Budget: ≤ 60 draw calls (uses only 5 draw calls for all 380 animated bearers!)
// ============================================================================
import { createBearerGeometries, POLE_TIP } from './bearers/geometry.js';
import { mulberry32 } from '../zones/city/textures.js';
import { loadCityAsset } from '../zones/city/assets.js';

function createSoftHaloTexture(THREE) {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0.0, 'rgba(255, 224, 165, 0.96)');
  grad.addColorStop(0.32, 'rgba(255, 156, 66, 0.52)');
  grad.addColorStop(0.72, 'rgba(218, 92, 24, 0.14)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function build(ctx) {
  const { THREE, camera, world, registry } = ctx;
  const group = new THREE.Group();
  group.name = 'bearers';
  const rand = mulberry32(991042);

  const cityApi = registry.city || {};
  const groundYAt = cityApi.groundYAt || (() => world.city.groundY + 0.04);
  const routes = cityApi.bearerRoutes || {
    procession: { minZ: 168, maxZ: 734, halfW: 7.2, avoidMoonbeam: { x: -2.2, z: 266, r: 4.6 } },
    ewStreets: [
      { z: 248, minX: -390, maxX: 390, halfW: 4.2 },
      { z: 432, minX: -390, maxX: 390, halfW: 4.2 },
      { z: 656, minX: -390, maxX: 390, halfW: 3.8 },
    ],
    nsStreets: [
      { x: -112, minZ: 170, maxZ: 726, halfW: 4.2 },
      { x:  112, minZ: 170, maxZ: 726, halfW: 4.2 },
      { x: -232, minZ: 170, maxZ: 726, halfW: 3.8 },
      { x:  232, minZ: 170, maxZ: 726, halfW: 3.8 },
      { x: -344, minZ: 170, maxZ: 726, halfW: 3.4 },
      { x:  344, minZ: 170, maxZ: 726, halfW: 3.4 },
    ],
  };

  const { bodyGeo: procBodyGeo, poleGeo, capsGeo: procCapsGeo, paperGeo: procPaperGeo, usedGLB } = await createBearerGeometries();
  // Top priority: Tripo public/models/bearer.glb if dropped by user; otherwise sculpted V2 bearer_cloaked.glb + carved hexagonal lantern_hanging.glb!
  const [v2Bearer, v2Lantern] = await Promise.all([
    usedGLB ? null : loadCityAsset(ctx, 'bearer_cloaked'),
    loadCityAsset(ctx, 'lantern_hanging'),
  ]);

  let bodyGeo = procBodyGeo;
  let bodyMat = null;
  if (!usedGLB && v2Bearer && v2Bearer.meshes?.length) {
    bodyGeo = v2Bearer.meshes[0].geometry;
    const rawM = v2Bearer.meshes[0].material;
    if (rawM && rawM.isMeshStandardMaterial) {
      bodyMat = rawM.clone();
      if (bodyMat.normalMap) bodyMat.normalScale = new THREE.Vector2(1.25, 1.25);
      if (bodyMat.aoMap) bodyMat.aoMapIntensity = 0.85;
      bodyMat.color.setHex(0x8894b0);
      bodyMat.envMapIntensity = 1.15;
      bodyMat.emissive = new THREE.Color(0x0c1018);
      bodyMat.emissiveIntensity = 0.22;
      bodyMat.needsUpdate = true;
    }
  }

  let capsGeo = procCapsGeo;
  let paperGeo = procPaperGeo;
  let v2FrameMat = null;
  if (v2Lantern && v2Lantern.meshes?.length >= 2) {
    const frameSub = v2Lantern.meshes.find((m) => /frame/i.test(m.name)) || v2Lantern.meshes[0];
    const paperSub = v2Lantern.meshes.find((m) => /paper/i.test(m.name)) || v2Lantern.meshes[1];
    // Scale & offset carved hexagonal lantern to hang cleanly beneath POLE_TIP (y = -0.51 center)
    const fGeo = frameSub.geometry.clone();
    fGeo.scale(0.54, 0.54, 0.54);
    fGeo.translate(0, -0.54, 0);
    capsGeo = fGeo;

    const pGeo = paperSub.geometry.clone();
    pGeo.scale(0.54, 0.54, 0.54);
    pGeo.translate(0, -0.54, 0);
    paperGeo = pGeo;

    if (frameSub.material && frameSub.material.isMeshStandardMaterial) {
      v2FrameMat = frameSub.material.clone();
      v2FrameMat.emissive = new THREE.Color(0x22130b);
      v2FrameMat.emissiveIntensity = 0.35;
      v2FrameMat.needsUpdate = true;
    }
  }

  const agents = [];
  const proc = routes.procession;

  // V4: Avoid ALL Main Avenue moonbeams (hero #0 plus #5..#7) so living citizens visibly weave around every lethal hole!
  const aveMoonbeams = (cityApi.moonbeams || [])
    .filter((mb) => Math.abs(mb.x) < 10.5 && mb.z >= 190 && mb.z <= 320)
    .map((mb) => ({ x: mb.x, z: mb.z, r: (mb.radius || 2.5) + 1.45 }));
  if (!aveMoonbeams.length && proc.avoidMoonbeam) {
    aveMoonbeams.push(proc.avoidMoonbeam);
  }

  // Helper generating varied organic build/posture profiles (breaks identical triangular cone silhouettes!)
  function makeBuild(role = 'walk') {
    if (role === 'kneel') {
      // Kneeling / crouching citizen pausing beneath a hanging lantern or peering fearfully at a moonbeam edge!
      return {
        sx: 1.06 + rand() * 0.20,
        sy: 0.66 + rand() * 0.10,
        sz: 1.10 + rand() * 0.20,
        basePitch: 0.30 + rand() * 0.16,
        yDrop: 0.08,
        polePitch: -0.22 + (rand() - 0.5) * 0.16,
      };
    }
    if (role === 'hunched') {
      return {
        sx: 0.84 + rand() * 0.20,
        sy: 0.84 + rand() * 0.14,
        sz: 0.94 + rand() * 0.22,
        basePitch: 0.17 + rand() * 0.14,
        yDrop: 0.045,
        polePitch: -0.10 + (rand() - 0.5) * 0.18,
      };
    }
    if (role === 'broad') {
      return {
        sx: 1.08 + rand() * 0.18,
        sy: 0.98 + rand() * 0.15,
        sz: 1.04 + rand() * 0.16,
        basePitch: 0.03 + rand() * 0.06,
        yDrop: 0.035,
        polePitch: 0.04 + (rand() - 0.5) * 0.14,
      };
    }
    return {
      sx: 0.86 + rand() * 0.26,
      sy: 0.90 + rand() * 0.22,
      sz: 0.88 + rand() * 0.24,
      basePitch: 0.04 + rand() * 0.10,
      yDrop: 0.035,
      polePitch: (rand() - 0.5) * 0.22,
    };
  }

  // 1) Authored foreground/midground storytelling clusters & kneeling/cowering citizens along Main Avenue!
  // Replaces mechanical uniform lanes with huddled pairs, cautious stragglers, and kneeling figures under lanterns.
  const heroProcession = [
    // Foreground huddled pair & lone hurried strider ahead of ?view=street [8,3,300]
    { x:  3.1, z: 289.4, role: 'broad',   speed: 0.68 },
    { x:  1.4, z: 287.2, role: 'hunched', speed: 0.66 },
    { x:  4.9, z: 283.2, role: 'walk',    speed: 0.88 },
    { x: -2.4, z: 282.8, role: 'hunched', speed: 0.62 },
    // Midground cluster veering right around hero moonbeam (-2.2, 266)
    { x:  2.8, z: 277.8, role: 'broad',   speed: 0.74 },
    { x:  4.2, z: 276.4, role: 'walk',    speed: 0.72 },
    { x:  5.4, z: 273.5, role: 'hunched', speed: 0.65 },
    { x:  3.4, z: 263.0, role: 'walk',    speed: 0.82 },
    // Kneeling / cowering stationary citizens under shopfront lanterns & moonbeam edges (waveA §1 street #5!)
    { x:  7.8, z: 288.0, role: 'kneel',   speed: 0.0, yaw: -Math.PI * 0.65 },
    { x:  1.9, z: 270.4, role: 'kneel',   speed: 0.0, yaw: -2.45 }, // Cowering outside hero moonbeam chalk ring!
    { x: -7.5, z: 261.2, role: 'kneel',   speed: 0.0, yaw:  1.15 }, // Huddled beneath west arcade lantern!
    { x:  7.6, z: 249.5, role: 'kneel',   speed: 0.0, yaw: -1.35 }, // Kneeling beside roadside shrine / open shutter!
    { x: -6.8, z: 234.0, role: 'kneel',   speed: 0.0, yaw:  0.85 },
    { x:  7.4, z: 212.5, role: 'hunched', speed: 0.0, yaw: -2.10 },
  ];
  for (let i = 0; i < heroProcession.length; i++) {
    const h = heroProcession[i];
    const b = makeBuild(h.role);
    const isStatic = h.speed <= 0.01;
    agents.push({
      kind: isStatic ? 'watcher' : 'procession',
      x: h.x,
      baseLane: h.x,
      z: h.z,
      dir: -1,
      speed: h.speed,
      minPos: proc.minZ,
      maxPos: proc.maxZ,
      scale: b.sy,
      sx: b.sx,
      sy: b.sy,
      sz: b.sz,
      basePitch: b.basePitch,
      yDrop: b.yDrop,
      polePitch: b.polePitch,
      phase: rand() * Math.PI * 2,
      strideFreq: isStatic ? (0.75 + rand() * 0.35) : (2.15 + rand() * 0.55),
      yaw: h.yaw != null ? h.yaw : Math.PI,
    });
  }

  // 2) 134 solemn clustered procession bearers stretching along the covered Main Avenue toward the stair gate
  for (let i = 0; i < 134; i++) {
    // Organic cluster grouping: pair/triple citizens naturally instead of uniform grid spacing
    const clusterAnchor = i < 48
      ? 188 + Math.floor(i / 3) * 6.4 + (rand() - 0.5) * 3.8
      : proc.minZ + rand() * (proc.maxZ - proc.minZ);
    const zStart = THREE.MathUtils.clamp(clusterAnchor + (rand() - 0.5) * 2.6, proc.minZ, proc.maxZ);
    const clusterSide = (Math.floor(i / 3) % 3 === 0) ? -1 : 1;
    const lane = THREE.MathUtils.clamp(
      clusterSide * (1.2 + rand() * 5.2) + (rand() - 0.5) * 2.2,
      -proc.halfW * 0.92,
      proc.halfW * 0.92
    );
    const roleRoll = rand();
    const b = makeBuild(roleRoll < 0.28 ? 'hunched' : (roleRoll < 0.52 ? 'broad' : 'walk'));
    agents.push({
      kind: 'procession',
      x: lane,
      baseLane: lane,
      z: zStart,
      dir: -1,
      speed: 0.68 + rand() * 0.48,
      minPos: proc.minZ,
      maxPos: proc.maxZ,
      scale: b.sy,
      sx: b.sx,
      sy: b.sy,
      sz: b.sz,
      basePitch: b.basePitch,
      yDrop: b.yDrop,
      polePitch: b.polePitch,
      phase: rand() * Math.PI * 2,
      strideFreq: 2.1 + rand() * 0.65,
      yaw: Math.PI,
    });
  }

  // 3) 16 solemn cloaked watchers paused in shadow at the forecourt mouth gazing up at 登月阶
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const b = makeBuild(i % 4 === 0 ? 'kneel' : (i % 3 === 0 ? 'hunched' : 'broad'));
    agents.push({
      kind: 'watcher',
      x: side * (9.5 + rand() * 14.0),
      z: 168 + rand() * 24.0,
      yaw: Math.PI + (rand() - 0.5) * 0.35 - side * 0.15,
      speed: 0,
      scale: b.sy,
      sx: b.sx,
      sy: b.sy,
      sz: b.sz,
      basePitch: b.basePitch,
      yDrop: b.yDrop,
      polePitch: b.polePitch,
      phase: rand() * Math.PI * 2,
      strideFreq: 0.8 + rand() * 0.3,
    });
  }
  const mainAveCount = agents.length; // 164 Main Avenue procession + clustered/kneeling watchers

  // 4) 110 East-West covered street walkers
  for (let i = 0; i < 110; i++) {
    const st = routes.ewStreets[i % routes.ewStreets.length];
    const dir = rand() < 0.5 ? 1 : -1;
    const b = makeBuild(rand() < 0.3 ? 'hunched' : 'walk');
    agents.push({
      kind: 'ew',
      x: st.minX + rand() * (st.maxX - st.minX),
      z: st.z + (rand() - 0.5) * st.halfW * 1.7,
      dir,
      speed: 0.78 + rand() * 0.55,
      minPos: st.minX,
      maxPos: st.maxX,
      scale: b.sy,
      sx: b.sx,
      sy: b.sy,
      sz: b.sz,
      basePitch: b.basePitch,
      yDrop: b.yDrop,
      polePitch: b.polePitch,
      phase: rand() * Math.PI * 2,
      strideFreq: 2.3 + rand() * 0.65,
      yaw: dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
    });
  }

  // 5) 110 North-South covered street walkers
  for (let i = 0; i < 110; i++) {
    const st = routes.nsStreets[i % routes.nsStreets.length];
    const dir = rand() < 0.5 ? 1 : -1;
    const b = makeBuild(rand() < 0.3 ? 'hunched' : 'walk');
    agents.push({
      kind: 'ns',
      x: st.x + (rand() - 0.5) * st.halfW * 1.7,
      z: st.minZ + rand() * (st.maxZ - st.minZ),
      dir,
      speed: 0.78 + rand() * 0.55,
      minPos: st.minZ,
      maxPos: st.maxZ,
      scale: b.sy,
      sx: b.sx,
      sy: b.sy,
      sz: b.sz,
      basePitch: b.basePitch,
      yDrop: b.yDrop,
      polePitch: b.polePitch,
      phase: rand() * Math.PI * 2,
      strideFreq: 2.3 + rand() * 0.65,
      yaw: dir > 0 ? 0 : Math.PI,
    });
  }

  const count = agents.length; // 384

  // Dark indigo-slate heavy cloak with subtle shoulder/fold definition under warm lantern light
  const cloakMat = bodyMat || new THREE.MeshStandardMaterial({
    color: 0x353e56,
    emissive: new THREE.Color(0x18110c),
    emissiveIntensity: 0.42,
    roughness: 0.80,
    metalness: 0.06,
  });

  // Warm lantern-lit lacquered bamboo carrying pole & dark lantern collars (clearly legible in ?view=street!)
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x6b492c,
    emissive: new THREE.Color(0x201006),
    emissiveIntensity: 0.42,
    roughness: 0.62,
    metalness: 0.06,
  });

  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) phases[i] = agents[i].phase;
  paperGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

  const lanternUniforms = { uTime: { value: 0 } };
  const paperLanternMat = new THREE.ShaderMaterial({
    uniforms: lanternUniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      uniform float uTime;
      varying vec2 vUv;
      varying float vPhase;

      void main() {
        // V4 (waveC2 §2): Fixes reversed smoothstep(0.92, 0.50, vUv.y) UB & 1.24 orange clipping!
        float flicker =
          0.88 +
          0.07 * sin(uTime * 6.4 + vPhase * 3.7) +
          0.05 * sin(uTime * 14.2 + vPhase * 5.1);

        // Warm oiled paper: luminous cream-amber candle core fading smoothly to rich burnt-amber edges
        vec2 q = (vUv - vec2(0.5)) * vec2(1.0, 1.25);
        float center = 1.0 - smoothstep(0.04, 0.58, length(q));
        vec3 paper = mix(
          vec3(0.30, 0.070, 0.018),
          vec3(0.96, 0.50, 0.16),
          center
        );
        // Subtle inner candle flame filament highlight (stays safely under HDR bloom clipping!)
        float flame = 1.0 - smoothstep(0.0, 0.24, length(vUv - vec2(0.5, 0.44)));
        paper = mix(paper, vec3(1.02, 0.74, 0.36), flame * 0.42);

        // Dark vertical & horizontal bamboo ribs
        float vRib = 1.0 - smoothstep(0.045, 0.20, abs(sin(vUv.x * 18.849556)));
        float hRib = 1.0 - smoothstep(0.04, 0.16, abs(sin(vUv.y * 12.56637)));
        paper *= 1.0 - 0.48 * vRib - 0.22 * hRib;

        // Darker lacquered timber frame border at UV perimeter
        float edgeDistance = min(
          min(vUv.x, 1.0 - vUv.x),
          min(vUv.y, 1.0 - vUv.y)
        );
        float frame = 1.0 - smoothstep(0.012, 0.075, edgeDistance);
        paper = mix(paper, vec3(0.075, 0.025, 0.010), frame);

        // Output linear HDR (post.js performs ACES tonemapping + sRGB encoding cleanly at final composite)
        gl_FragColor = vec4(paper * flicker * 0.88, 1.0);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const haloGeo = new THREE.PlaneGeometry(1.55, 1.55);
  haloGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const haloTex = createSoftHaloTexture(THREE);
  const haloMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: lanternUniforms.uTime,
      uMap: { value: haloTex },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec4 mvCenter = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy;
        gl_Position = projectionMatrix * mvCenter;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vec4 g = texture2D(uMap, vUv);
        float f = 0.84 + 0.16 * sin(uTime * 6.4 + vPhase * 3.7);
        gl_FragColor = vec4(g.rgb * vec3(1.0, 0.54, 0.16) * f * 0.36, g.a * 0.36);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const bodyIM = new THREE.InstancedMesh(bodyGeo, cloakMat, count);
  const poleIM = new THREE.InstancedMesh(poleGeo, poleMat, count);
  const capsIM = new THREE.InstancedMesh(capsGeo, v2FrameMat || poleMat, count);
  const paperIM = new THREE.InstancedMesh(paperGeo, paperLanternMat, count);
  const haloIM = new THREE.InstancedMesh(haloGeo, haloMat, count);

  bodyIM.name = 'bearers_cloaks';
  bodyIM.userData.materialTag = 'cloak';
  bodyIM.userData.skipPatina = true;
  if (cloakMat && cloakMat.userData) cloakMat.userData.skipPatina = true;
  poleIM.name = 'bearers_poles';
  poleIM.userData.patina = 'wood';
  capsIM.name = 'bearers_lantern_caps';
  capsIM.userData.patina = 'wood';
  paperIM.name = 'bearers_lanterns';
  paperIM.userData.materialTag = 'lanternWarm';
  haloIM.name = 'bearers_lantern_halos';

  bodyIM.receiveShadow = true;
  // #98: Enable proper frustum culling + city-wide bounding sphere on all bearer InstancedMeshes!
  const citySphere = new THREE.Sphere(new THREE.Vector3(0, 3, 450), 475);
  for (const im of [bodyIM, poleIM, capsIM, paperIM, haloIM]) {
    im.frustumCulled = true;
    im.boundingSphere = citySphere.clone();
  }

  const tint = new THREE.Color();
  const cloakPalettes = [
    [0.82, 0.88, 1.02], // Deep indigo-slate
    [0.72, 0.75, 0.84], // Soot charcoal
    [0.94, 0.78, 0.74], // Weathered dark oxblood-brown
    [0.76, 0.84, 0.82], // Dark pine-slate
    [0.88, 0.86, 0.90], // Ash monastic grey
  ];
  for (let i = 0; i < count; i++) {
    const r = rand();
    if (bodyMat) {
      const pal = cloakPalettes[i % cloakPalettes.length];
      const l = 0.76 + r * 0.34;
      tint.setRGB(l * pal[0], l * pal[1], l * pal[2]);
    } else {
      tint.setHSL(0.61 + (r - 0.5) * 0.14, 0.16 + rand() * 0.14, 0.72 + rand() * 0.42);
    }
    bodyIM.setColorAt(i, tint);
  }
  if (bodyIM.instanceColor) bodyIM.instanceColor.needsUpdate = true;

  group.add(bodyIM, poleIM, capsIM, paperIM, haloIM);

  const bodyObj = new THREE.Object3D();
  const lanternObj = new THREE.Object3D();
  const haloObj = new THREE.Object3D();
  const tipWorld = new THREE.Vector3();
  const mbAvoid = proc.avoidMoonbeam;

  let frameTick = 0;
  let pendingDt = 0;
  let _lastT = 0;
  const _camDir = new THREE.Vector3();
  function updateInstances(dt, t) {
    _lastT = t;
    lanternUniforms.uTime.value = t;

    // #98 + #110: Hide distant sub-pixel bearers from high/far views (hero, overview, stairsMid, plaza, palace, goddess, moon)
    // AND when at stairsBase facing north away from the city (cam.z <= 196 && dir.z < -0.5)!
    const camP = camera.position;
    camera.getWorldDirection(_camDir);
    const facingAwayAtGate = camP.z <= 196 && _camDir.z < -0.5;
    const farFromCity = camP.y > 110 || camP.z < 60 || facingAwayAtGate;
    if (farFromCity && t > 0.01) {
      group.visible = false;
      return;
    }
    group.visible = true;

    // R5-P0-02: Inside enclosed Main Avenue street tunnel, only render/update the 164 Main Avenue procession bearers
    // (the 220 EW/NS side-street bearers are walled off behind solid 2-storey shopfronts -> saves 57% CPU + GPU!)
    const inStreetTunnel = camP.y < 15 && Math.abs(camP.x) < 22 && camP.z > 195 && camP.z < 330;
    const activeCount = inStreetTunnel ? mainAveCount : count;
    bodyIM.count = activeCount;
    poleIM.count = activeCount;
    capsIM.count = activeCount;
    paperIM.count = activeCount;
    haloIM.count = activeCount;

    // Hide heavy 600k-tri bearer bodies + thin poles/caps from aerial ?view=city (y >= 32)
    // while keeping glowing moving lantern procession (paperIM + haloIM, ~18k tris) alive along the dark streets!
    const nearStreet = camP.y < 32 && camP.z > 110;
    bodyIM.visible = nearStreet;
    poleIM.visible = nearStreet;
    capsIM.visible = nearStreet;
    pendingDt += dt;
    frameTick++;
    if (!nearStreet && t > 0.01 && (frameTick & 1) === 1) return;
    const stepDt = pendingDt;
    pendingDt = 0;

    for (let i = 0; i < activeCount; i++) {
      const a = agents[i];

      let yaw = a.yaw;
      if (a.kind === 'procession') {
        a.z += a.dir * a.speed * stepDt;
        if (a.z < a.minPos) a.z = a.maxPos;

        let targetX = a.baseLane;
        for (let m = 0; m < aveMoonbeams.length; m++) {
          const mb = aveMoonbeams[m];
          const dz = a.z - mb.z;
          const dx = targetX - mb.x;
          if (Math.abs(dz) < 11.5 && Math.abs(dx) < mb.r + 1.1) {
            const prox = Math.cos((dz / 11.5) * Math.PI * 0.5);
            const pushDir = dx >= -0.35 ? 1 : -1;
            const safeX = THREE.MathUtils.clamp(mb.x + pushDir * (mb.r + 1.35), -7.6, 7.6);
            targetX = THREE.MathUtils.lerp(targetX, safeX, prox * prox);
          }
        }
        const prevX = a.x;
        a.x += (targetX - a.x) * Math.min(1, stepDt * 3.0);
        const vx = stepDt > 0.0001 ? (a.x - prevX) / stepDt : 0;
        yaw = Math.atan2(vx, a.dir * a.speed);
      } else if (a.kind === 'ew') {
        a.x += a.dir * a.speed * stepDt;
        if (a.x > a.maxPos) a.x = a.minPos;
        else if (a.x < a.minPos) a.x = a.maxPos;
      } else if (a.kind === 'ns') {
        a.z += a.dir * a.speed * stepDt;
        if (a.z > a.maxPos) a.z = a.minPos;
        else if (a.z < a.minPos) a.z = a.maxPos;
      }

      const gy = groundYAt(a.x, a.z);
      const isMoving = a.speed > 0.01;
      const stride = t * a.strideFreq + a.phase;

      const bob = isMoving ? Math.abs(Math.sin(stride)) * 0.055 * a.scale : Math.sin(stride) * 0.006;
      const roll = isMoving ? Math.sin(stride) * 0.045 : Math.sin(stride * 0.7) * 0.015;
      const pitch = (a.basePitch || 0.045) + (isMoving ? Math.cos(stride * 2.0) * 0.022 : Math.sin(stride * 0.9) * 0.014);

      bodyObj.position.set(a.x, gy + bob - (a.yDrop || 0.035), a.z);
      bodyObj.rotation.set(pitch, yaw, roll, 'YXZ');
      // Anisotropic build/cloak-width variation (breaks identical cone silhouette across crowd!)
      bodyObj.scale.set(a.sx || a.scale, a.sy || a.scale, a.sz || a.scale);
      bodyObj.updateMatrix();

      bodyIM.setMatrixAt(i, bodyObj.matrix);

      // Vary carrying pole angle slightly per citizen so held lanterns stagger organically in height!
      if (a.polePitch) {
        bodyObj.rotation.x += a.polePitch;
        bodyObj.updateMatrix();
      }
      poleIM.setMatrixAt(i, bodyObj.matrix);

      tipWorld.copy(POLE_TIP).applyMatrix4(bodyObj.matrix);

      const swingPitch = (isMoving ? Math.sin(stride * 2.0 - 0.9) * 0.12 : 0) + Math.sin(t * 1.5 + a.phase) * 0.05;
      const swingRoll = (isMoving ? Math.cos(stride - 0.6) * 0.15 : 0) + Math.cos(t * 1.2 + a.phase * 1.3) * 0.06;

      lanternObj.position.copy(tipWorld);
      lanternObj.rotation.set(swingPitch, yaw, swingRoll, 'YXZ');
      lanternObj.scale.setScalar(a.scale);
      lanternObj.updateMatrix();

      capsIM.setMatrixAt(i, lanternObj.matrix);
      paperIM.setMatrixAt(i, lanternObj.matrix);

      // Halo centered right on the paper lantern bulb (offset -0.51 along lantern local -Y)
      haloObj.position.set(
        tipWorld.x - Math.sin(swingRoll) * 0.51 * a.scale,
        tipWorld.y - 0.51 * a.scale,
        tipWorld.z + Math.sin(swingPitch) * 0.51 * a.scale
      );
      haloObj.rotation.set(0, 0, 0);
      haloObj.scale.setScalar(a.scale);
      haloObj.updateMatrix();
      haloIM.setMatrixAt(i, haloObj.matrix);
    }

    bodyIM.instanceMatrix.needsUpdate = true;
    poleIM.instanceMatrix.needsUpdate = true;
    capsIM.instanceMatrix.needsUpdate = true;
    paperIM.instanceMatrix.needsUpdate = true;
    haloIM.instanceMatrix.needsUpdate = true;
  }

  updateInstances(0, 0);
  ctx.events?.addEventListener('view', () => updateInstances(0, Math.max(0.02, _lastT)));
  // Compute tight bounding sphere after initial matrix upload (and override with city-wide safe sphere for moving agents)
  for (const im of [bodyIM, poleIM, capsIM, paperIM, haloIM]) {
    im.computeBoundingSphere();
    im.boundingSphere = citySphere.clone();
  }

  return {
    group,
    update: updateInstances,
    api: {
      count,
      usedGLB: Boolean(usedGLB || v2Bearer),
      usedV2Lantern: Boolean(v2Lantern),
    },
  };
}
