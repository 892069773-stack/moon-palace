// ============================================================================
//  src/zones/plaza/props.js — Solemn Hero Courtyard Props:
//  1) Jade-Rabbit Stone Mortar Statue (玉兔捣药石像) at x=-68, z=-445
//  2) Huge Bronze Incense Burner (青铜博山大鼎) on the axis at x=0, z=-530
//     with a thin, ghostly cold smoke column rising in moonlight.
//  Owner: @plaza
// ============================================================================
import * as THREE from 'three';
import { safeMerge } from './textures.js';
import { PLAZA_TOP_Y } from './ground.js';

export const RABBIT_POS = { x: -68, z: -445 };
export const BURNER_POS = { x: 0, z: -530 };

// ---------------------------------------------------------------------------
// 1. Jade-Rabbit Stone Mortar Statue (玉兔捣药石像, total height ~7.2 m)
//    Carved celadon-white moonstone with delicate lunar rim sheen.
// ---------------------------------------------------------------------------
function buildJadeRabbitStatue(ctx, marbleMat, moonDir, rabbitAsset) {
  const group = new THREE.Group();
  group.name = 'plaza-jade-rabbit';
  group.position.set(RABBIT_POS.x, PLAZA_TOP_Y, RABBIT_POS.z);
  group.rotation.y = 0.56; // turned solemnly inward toward the imperial axis & moonlight
  group.scale.setScalar(1.12); // monumental temple-courtyard presence matching the 7.2 m lanterns

  const baseY = 1.65;

  if (rabbitAsset && ctx.assets?.clone) {
    const v2Rabbit = ctx.assets.clone(rabbitAsset, {
      name: 'plaza_jade_rabbit_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.0,
      normalScale: 1.05,
      envMapIntensity: 0.72,
    });
    if (v2Rabbit) {
      v2Rabbit.userData.patina = 'statue';
      group.add(v2Rabbit);
    }
  } else {
  // A. Stepped Circular Moon-Jade Plinth (h = 1.65 m)
  const plinthProfile = [
    new THREE.Vector2(0.00, 0.00),
    new THREE.Vector2(4.65, 0.00),
    new THREE.Vector2(4.65, 0.28),
    new THREE.Vector2(4.15, 0.34),
    new THREE.Vector2(4.15, 0.62),
    new THREE.Vector2(3.55, 0.72),
    new THREE.Vector2(3.35, 1.05),
    new THREE.Vector2(3.72, 1.38), // flaring carved lotus waist
    new THREE.Vector2(3.58, 1.62),
    new THREE.Vector2(3.15, 1.65),
    new THREE.Vector2(0.00, 1.65),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthProfile, 16);
  const plinthMesh = new THREE.Mesh(plinthGeo, marbleMat);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  plinthMesh.userData.occluder = true;
  group.add(plinthMesh);

  // B. Celadon-White Carved Jade-Stone Material (directional moonlight carves real stone planes, zero holographic flat glow!)
  const jadeMat = new THREE.MeshStandardMaterial({
    color: 0xcfdbe8,
    roughness: 0.42,
    metalness: 0.05,
  });
  jadeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = { value: moonDir.clone() };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uMoonDir;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 vN = normalize(normal);
         vec3 vV = normalize(vViewPosition);
         float rim = pow(1.0 - max(dot(vN, vV), 0.0), 3.4);
         float topMask = smoothstep(-0.2, 0.7, vN.y);
         totalEmissiveRadiance += vec3(0.30, 0.46, 0.68) * rim * (0.08 + 0.16 * topMask);`
      );
  };
  jadeMat.customProgramCacheKey = () => 'plaza-celadon-jade';

  const statueParts = [];

  // -- Stone Alchemy Mortar (玉臼) standing in front at z = +1.18 --
  const mortarProfile = [
    new THREE.Vector2(0.00, 0.00),
    new THREE.Vector2(0.95, 0.00),
    new THREE.Vector2(0.86, 0.24),
    new THREE.Vector2(0.56, 0.68), // classical hourglass waist
    new THREE.Vector2(0.68, 1.18),
    new THREE.Vector2(1.04, 1.88), // wide carved chalice rim
    new THREE.Vector2(1.00, 2.08),
    new THREE.Vector2(0.82, 2.08),
    new THREE.Vector2(0.68, 1.56), // inner mortar hollow
    new THREE.Vector2(0.00, 1.52),
  ];
  const mortarGeo = new THREE.LatheGeometry(mortarProfile, 16);
  mortarGeo.translate(0, baseY, 1.18);
  statueParts.push(mortarGeo);

  // Decorative carved ring collar around the mortar waist
  const mortarRing = new THREE.TorusGeometry(0.64, 0.075, 6, 16);
  mortarRing.rotateX(Math.PI / 2);
  mortarRing.translate(0, baseY + 0.84, 1.18);
  statueParts.push(mortarRing);

  // -- Sculpted Upright Crouching Jade Rabbit (玉兔) at z = -0.52 --
  // Lower crouching haunches & seated stone base
  const haunch = new THREE.SphereGeometry(1.18, 14, 10);
  haunch.scale(1.08, 0.92, 1.24);
  haunch.translate(0, baseY + 0.96, -0.72);
  statueParts.push(haunch);

  // Folded hind thighs & stone paws resting solidly on pedestal
  for (const s of [-1, 1]) {
    const thigh = new THREE.SphereGeometry(0.68, 10, 8);
    thigh.scale(0.62, 0.85, 1.22);
    thigh.rotateY(s * 0.22);
    thigh.translate(s * 0.94, baseY + 0.68, -0.58);
    statueParts.push(thigh);

    const foot = new THREE.CapsuleGeometry(0.24, 0.72, 5, 8);
    foot.rotateX(Math.PI / 2);
    foot.rotateY(s * 0.25);
    foot.translate(s * 0.88, baseY + 0.22, -0.05);
    statueParts.push(foot);
  }

  // Fluffy rounded tail at rear
  const tail = new THREE.SphereGeometry(0.46, 10, 8);
  tail.translate(0, baseY + 0.76, -1.96);
  statueParts.push(tail);

  // Arched slender upright spine / torso leaning forward solemnly toward mortar
  const torsoCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, baseY + 0.95, -0.78),
    new THREE.Vector3(0, baseY + 1.88, -0.62),
    new THREE.Vector3(0, baseY + 2.75, -0.28),
    new THREE.Vector3(0, baseY + 3.25, -0.02),
  ]);
  // Sweep torso with sculpted spheres/capsules for smooth organic Tang stone-carving silhouette
  const torsoMid = new THREE.SphereGeometry(0.95, 14, 10);
  torsoMid.scale(0.92, 1.38, 1.02);
  torsoMid.rotateX(0.24);
  torsoMid.translate(0, baseY + 2.02, -0.52);
  statueParts.push(torsoMid);

  const chest = new THREE.SphereGeometry(0.76, 12, 10);
  chest.scale(0.92, 1.08, 0.96);
  chest.translate(0, baseY + 2.90, -0.18);
  statueParts.push(chest);

  // Subtle carved celestial robe/ribbon sash looping gracefully around shoulders
  const sashPts = [
    new THREE.Vector3(-0.78, baseY + 2.75, -0.12),
    new THREE.Vector3(-0.98, baseY + 1.75, -0.78),
    new THREE.Vector3( 0.00, baseY + 1.45, -1.35),
    new THREE.Vector3( 0.98, baseY + 1.75, -0.78),
    new THREE.Vector3( 0.78, baseY + 2.75, -0.12),
  ];
  const sashGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sashPts), 16, 0.14, 6, false);
  statueParts.push(sashGeo);

  // Graceful sculpted Rabbit Head tilted tenderly downward toward the mortar
  const head = new THREE.SphereGeometry(0.64, 14, 10);
  head.scale(0.88, 0.94, 1.18);
  head.rotateX(0.32);
  head.translate(0, baseY + 3.62, 0.08);
  statueParts.push(head);

  const snout = new THREE.SphereGeometry(0.34, 10, 8);
  snout.scale(0.92, 0.78, 1.15);
  snout.translate(0, baseY + 3.38, 0.68);
  statueParts.push(snout);

  // TWO ICONIC LONG SWEEPING EARS arching back toward the moon (reaching ~7.25m total height!)
  for (const s of [-1, 1]) {
    const earPts = [
      new THREE.Vector3(s * 0.24, baseY + 3.98, -0.04),
      new THREE.Vector3(s * 0.44, baseY + 4.78, -0.42),
      new THREE.Vector3(s * 0.54, baseY + 5.38, -0.92),
      new THREE.Vector3(s * 0.56, baseY + 5.64, -1.32),
    ];
    const earCurve = new THREE.CatmullRomCurve3(earPts);
    const earTube = new THREE.TubeGeometry(earCurve, 12, 0.21, 7, false);
    // Taper tip gently and flatten blade slightly for graceful sculpted rabbit ears
    const ep = earTube.attributes.position;
    for (let k = 0; k < ep.count; k++) {
      const vy = ep.getY(k);
      const t = Math.max(0, Math.min(1, (vy - (baseY + 3.98)) / 1.66));
      const cPt = earCurve.getPointAt(t);
      const scaleW = 1.0 - t * 0.58;
      const scaleT = (1.0 - t * 0.65) * 0.55;
      ep.setXYZ(
        k,
        cPt.x + (ep.getX(k) - cPt.x) * scaleT,
        cPt.y + (ep.getY(k) - cPt.y) * scaleW,
        cPt.z + (ep.getZ(k) - cPt.z) * scaleW
      );
    }
    earTube.computeVertexNormals();
    statueParts.push(earTube);
  }

  // Sculpted Forelimbs reaching forward to hold the Jade Pestle
  for (const s of [-1, 1]) {
    const armPts = [
      new THREE.Vector3(s * 0.62, baseY + 2.92, -0.14),
      new THREE.Vector3(s * 0.66, baseY + 2.46,  0.48),
      new THREE.Vector3(s * 0.22, baseY + 2.52,  0.96),
    ];
    const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(armPts), 8, 0.20, 7, false);
    statueParts.push(arm);
    const paw = new THREE.SphereGeometry(0.21, 8, 6);
    paw.translate(s * 0.16, baseY + 2.52 + (s > 0 ? 0.24 : -0.10), 1.04);
    statueParts.push(paw);
  }

  // Long Slender Jade Pestle (玉杵) held between both forepaws, plunging into the mortar
  const pestleGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.05, 10);
  pestleGeo.rotateX(-0.24);
  pestleGeo.translate(0, baseY + 2.66, 1.04);
  statueParts.push(pestleGeo);
  const pestleKnob = new THREE.SphereGeometry(0.17, 8, 6);
  pestleKnob.translate(0, baseY + 4.14, 0.68);
  statueParts.push(pestleKnob);

  const statueMesh = new THREE.Mesh(safeMerge(statueParts), jadeMat);
  statueMesh.castShadow = true;
  statueMesh.receiveShadow = true;
  statueMesh.userData.occluder = true;
  group.add(statueMesh);
  }

  // Softly luminous silver-blue lunar elixir powder inside the stone mortar
  const elixirGeo = new THREE.CircleGeometry(0.76, 14);
  elixirGeo.rotateX(-Math.PI / 2);
  const elixirMat = new THREE.MeshStandardMaterial({
    color: 0xdff2ff,
    emissive: 0xaad8ff,
    emissiveIntensity: 1.55,
    roughness: 0.35,
  });
  const elixirMesh = new THREE.Mesh(elixirGeo, elixirMat);
  elixirMesh.position.set(0, baseY + 1.84, 1.18);
  group.add(elixirMesh);

  return { group, elixirMat };
}

// ---------------------------------------------------------------------------
// 2. Huge Ancient Bronze Incense Burner (青铜博山大鼎 / 巨型铜香炉)
//    Centered on the imperial axis at x=0, z=-530, with a thin cold smoke column.
// ---------------------------------------------------------------------------
function buildBronzeIncenseBurner(ctx, sharedUniforms, marbleMat, bronzeTex, burnerAsset) {
  const group = new THREE.Group();
  group.name = 'plaza-incense-burner';
  group.position.set(BURNER_POS.x, PLAZA_TOP_Y + 0.035, BURNER_POS.z);

  const baseY = 0.96;

  if (burnerAsset && ctx.assets?.clone) {
    const v2Burner = ctx.assets.clone(burnerAsset, {
      name: 'plaza_burner_v2',
      castShadow: true,
      receiveShadow: true,
      occluder: true,
      aoMapIntensity: 1.08,
      normalScale: 1.1,
      envMapIntensity: 0.85,
    });
    if (v2Burner) {
      v2Burner.userData.patina = 'metal';
      group.add(v2Burner);
    }
  } else {
  // A. Octagonal Stepped White-Marble Ceremonial Dais (h = 0.96 m)
  const daisParts = [];
  const d1 = new THREE.CylinderGeometry(4.85, 5.15, 0.34, 8); d1.translate(0, 0.17, 0); daisParts.push(d1);
  const d2 = new THREE.CylinderGeometry(4.15, 4.35, 0.32, 8); d2.translate(0, 0.50, 0); daisParts.push(d2);
  const d3 = new THREE.CylinderGeometry(3.55, 3.72, 0.30, 8); d3.translate(0, 0.81, 0); daisParts.push(d3);
  const daisMesh = new THREE.Mesh(safeMerge(daisParts), marbleMat);
  daisMesh.castShadow = true;
  daisMesh.receiveShadow = true;
  daisMesh.userData.occluder = true;
  group.add(daisMesh);

  // B. Colossal Cast-Bronze Tripod Cauldron (y = 0.96..6.15 m)
  const bronzeParts = [];

  // 3 sturdy archaic cast-bronze tripod pillar/hoof legs (重鼎柱足 — grounded monumental Shang/Tang silhouette)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
    const fx = Math.cos(a), fz = Math.sin(a);
    const pad = new THREE.CylinderGeometry(0.66, 0.78, 0.26, 8);
    pad.translate(fx * 1.88, baseY + 0.13, fz * 1.88);
    bronzeParts.push(pad);

    // Stout tapered cast-bronze pillar leg with flared taotie shoulder & collared rings
    const hoof = new THREE.CylinderGeometry(0.42, 0.56, 0.45, 8);
    hoof.translate(fx * 1.86, baseY + 0.46, fz * 1.86);
    bronzeParts.push(hoof);

    const shaft = new THREE.CylinderGeometry(0.52, 0.38, 1.15, 8);
    shaft.translate(fx * 1.78, baseY + 1.22, fz * 1.78);
    bronzeParts.push(shaft);

    const collar = new THREE.CylinderGeometry(0.62, 0.60, 0.22, 8);
    collar.translate(fx * 1.74, baseY + 1.72, fz * 1.74);
    bronzeParts.push(collar);

    const shoulder = new THREE.CylinderGeometry(0.64, 0.50, 0.42, 8);
    shoulder.translate(fx * 1.62, baseY + 1.98, fz * 1.62);
    bronzeParts.push(shoulder);
  }

  // Deep swelling archaic bronze cauldron belly (LatheGeometry)
  const bellyProfile = [
    new THREE.Vector2(0.00, 1.38),
    new THREE.Vector2(1.42, 1.44),
    new THREE.Vector2(2.08, 1.85),
    new THREE.Vector2(2.38, 2.48), // maximum swelling belly
    new THREE.Vector2(2.26, 3.08),
    new THREE.Vector2(1.94, 3.38), // constricted neck
    new THREE.Vector2(2.44, 3.58), // broad archaic rim flange
    new THREE.Vector2(2.44, 3.74),
    new THREE.Vector2(1.88, 3.74),
    new THREE.Vector2(1.75, 3.22),
    new THREE.Vector2(0.00, 3.15),
  ];
  const bellyGeo = new THREE.LatheGeometry(bellyProfile, 24);
  bellyGeo.translate(0, baseY, 0);
  bronzeParts.push(bellyGeo);

  // Raised archaic bronze collar bands + 12 perimeter ritual bosses
  const band1 = new THREE.TorusGeometry(2.38, 0.08, 6, 24);
  band1.rotateX(Math.PI / 2); band1.translate(0, baseY + 2.48, 0); bronzeParts.push(band1);
  const band2 = new THREE.TorusGeometry(2.14, 0.07, 6, 24);
  band2.rotateX(Math.PI / 2); band2.translate(0, baseY + 3.18, 0); bronzeParts.push(band2);
  for (let b = 0; b < 12; b++) {
    const a = (b / 12) * Math.PI * 2;
    const boss = new THREE.SphereGeometry(0.14, 6, 5);
    boss.translate(Math.cos(a) * 2.34, baseY + 2.82, Math.sin(a) * 2.34);
    bronzeParts.push(boss);
  }

  // Two monumental soaring curved upright ritual ears (冲天耳) on east & west sides
  for (const s of [-1, 1]) {
    const earPts = [
      new THREE.Vector3(s * 2.10, baseY + 3.55, 0),
      new THREE.Vector3(s * 2.66, baseY + 4.18, 0),
      new THREE.Vector3(s * 2.48, baseY + 4.88, 0),
      new THREE.Vector3(s * 1.98, baseY + 4.78, 0),
      new THREE.Vector3(s * 1.92, baseY + 3.68, 0),
    ];
    const earLoop = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(earPts), 14, 0.16, 7, false);
    bronzeParts.push(earLoop);
  }

  // Pierced Boshan (博山) layered mountain-peak openwork bronze dome crown
  const lidBase = new THREE.TorusGeometry(1.78, 0.12, 6, 20);
  lidBase.rotateX(Math.PI / 2); lidBase.translate(0, baseY + 3.78, 0); bronzeParts.push(lidBase);
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2;
    const archPts = [
      new THREE.Vector3(Math.cos(a) * 1.72, baseY + 3.80, Math.sin(a) * 1.72),
      new THREE.Vector3(Math.cos(a) * 1.24, baseY + 4.46, Math.sin(a) * 1.24),
      new THREE.Vector3(Math.cos(a) * 0.42, baseY + 4.88, Math.sin(a) * 0.42),
    ];
    const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 7, 0.11, 5, false);
    bronzeParts.push(rib);
  }
  const lidCrown = new THREE.CylinderGeometry(0.32, 0.56, 0.42, 8);
  lidCrown.translate(0, baseY + 4.94, 0); bronzeParts.push(lidCrown);
  const lidPeak = new THREE.ConeGeometry(0.24, 0.48, 8);
  lidPeak.translate(0, baseY + 5.36, 0); bronzeParts.push(lidPeak);

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x455464,
    map: bronzeTex.map,
    bumpMap: bronzeTex.bumpMap,
    bumpScale: 0.055,
    roughness: 0.38,
    metalness: 0.78,
  });
  bronzeMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float cRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 2.4);
       totalEmissiveRadiance += vec3(0.24, 0.38, 0.58) * cRim;`
    );
  };
  bronzeMat.customProgramCacheKey = () => 'plaza-censer-bronze';

  const bronzeMesh = new THREE.Mesh(safeMerge(bronzeParts), bronzeMat);
  bronzeMesh.castShadow = true;
  bronzeMesh.receiveShadow = true;
  bronzeMesh.userData.occluder = true;
  group.add(bronzeMesh);
  }

  // C. Subtle Recessed Cold Ember Seams inside the pierced Boshan lid (dimmed so lid reads as dark bronze openwork)
  const emberGeo = new THREE.CylinderGeometry(1.02, 1.18, 0.32, 12);
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x7aa4d4,
    emissive: 0x6ba8e8,
    emissiveIntensity: 0.62,
    roughness: 0.6,
  });
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0, baseY + 3.68, 0);
  emberMesh.castShadow = false;
  group.add(emberMesh);

  // D. Whisper-Thin Cold Smoke Column drifting gently east so it never bisects the Moon Goddess on x=0
  const smokeHeight = 20.0;
  const smokeGeo = new THREE.CylinderGeometry(1.05, 0.24, smokeHeight, 14, 24, true);
  smokeGeo.translate(0, baseY + 4.35 + smokeHeight * 0.5, 0);

  const smokeMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: sharedUniforms.uTime,
        uSmokeColor: { value: new THREE.Color(0x9ec0e6) },
      },
    ]),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = uv;
        float h = uv.y; // 0 at burner lid -> 1 at top of smoke plume
        vec3 p = position;
        // Gentle cold lunar breeze curving smoke softly eastward off the x=0 goddess sightline
        float curl = h * h;
        p.x += sin(h * 5.2 - uTime * 0.55) * 0.38 * h + curl * 2.85;
        p.z += cos(h * 4.4 - uTime * 0.48) * 0.35 * h + curl * 0.55;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSmokeColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>

      float sHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float sNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
          mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float sFbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * sNoise(p);
          p = p * 2.05 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        #include <logdepthbuf_fragment>
        float h = vUv.y;
        // Seamless wrap around cylinder using sin/cos of angle
        float ang = vUv.x * 6.2831853;
        vec2 nCoord = vec2(cos(ang) * 1.15 + sin(ang) * 0.85, h * 4.2 - uTime * 0.34);
        float wisp1 = sFbm(nCoord * 1.4);
        float wisp2 = sFbm(nCoord * 2.6 + vec2(3.1, -uTime * 0.22));
        float wisps = smoothstep(0.36, 0.86, wisp1 * 0.65 + wisp2 * 0.45);

        // Soft core-centric silhouette (fades out cleanly at grazing edges so no hard cylinder rim!)
        float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float edgeFade = pow(facing, 1.85);

        // Smooth fade in directly from inside the pierced Boshan dome vents and dissolve aloft
        float vertFade = smoothstep(0.0, 0.10, h) * pow(1.0 - smoothstep(0.14, 1.0, h), 1.45);

        float alpha = wisps * edgeFade * vertFade * 0.22;
        if (alpha < 0.005) discard;

        vec3 col = uSmokeColor * (0.78 + 0.28 * (1.0 - h));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
  smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false;
  smokeMesh.renderOrder = 2;
  group.add(smokeMesh);

  return { group, emberMat };
}

export async function buildProps(ctx, sharedUniforms, marbleMat, bronzeTex) {
  const group = new THREE.Group();
  group.name = 'plaza-props';

  const [rabbitAsset, burnerAsset] = await Promise.all([
    ctx.assets?.load?.('plaza/jade_rabbit') ?? null,
    ctx.assets?.load?.('plaza/burner') ?? null,
  ]);

  const rabbit = buildJadeRabbitStatue(ctx, marbleMat, ctx.moonDir, rabbitAsset);
  const burner = buildBronzeIncenseBurner(ctx, sharedUniforms, marbleMat, bronzeTex, burnerAsset);

  group.add(rabbit.group, burner.group);

  function update(dt, t) {
    rabbit.elixirMat.emissiveIntensity = 1.05 + 0.18 * Math.sin(t * 0.85);
    burner.emberMat.emissiveIntensity = 0.58 + 0.12 * Math.sin(t * 1.15 + 1.4);
  }

  return { group, update };
}
