// OWNER: @env — Sky, colossal procedural moon, starfield, silver clouds,
// drifting osmanthus motes, and moonlit shadow-casting lighting rig.
// Contract: export async function build(ctx) -> { group, update(dt,t), api: { moonLight, moonMesh } }

import { createSkyDome } from './sky/skyDome.js';
import { createMoon } from './sky/moon.js';
import { createStars } from './sky/stars.js';
import { createClouds } from './sky/clouds.js';
import { createOsmanthusMotes } from './sky/motes.js';
import { createNightEnvMap } from './sky/envMap.js';

export async function build(ctx) {
  const { THREE, scene, camera, renderer, world, events } = ctx;
  const g = new THREE.Group();
  g.name = 'sky';

  const m = world.moon;
  const lightDir = m.dir.clone().normalize();
  const visualDir = (m.visualDir || m.dir).clone().normalize();

  // Slightly dial back base scene Exp2 fog so high plateau/palace stay razor sharp;
  // rich height-based valley mist is layered in terrain shaders + post.js.
  if (scene.fog) {
    scene.fog.color.setHex(world.palette.fog);
    scene.fog.density = 0.00016;
  }

  // 1) Night sky dome (gradient + Milky Way + moon Mie glow + 22° ice halo ring)
  const skyDome = createSkyDome(THREE, visualDir);
  g.add(skyDome.mesh);

  // 2) 28,000 twinkling stars + Milky Way star band
  const stars = createStars(THREE, visualDir);
  g.add(stars.mesh);

  // 3) Colossal procedural moon + layered corona (sky-locked along visualDir)
  const moon = createMoon(THREE, m, camera.position);
  g.add(moon.group);

  // 4) Slow thin cirrus/altostratus cloud bands crossing in front of the moon
  const clouds = createClouds(THREE, visualDir);
  g.add(clouds.group);

  // 5) Drifting silver osmanthus motes around camera
  const motes = createOsmanthusMotes(THREE, visualDir);
  g.add(motes.mesh);

  // 5b) V3 Real CC0 Night-Sky HDRI + Aligned Moon Peak PMREM Environment Map (#135, #143)
  //     Loads `/textures/pbr/night_sky.hdr` (dikhololo_night) blended with aligned HDR moon peaks
  //     for real photographic reflections on glazed tiles, bronze, wet marble & basalt!
  const envRT = await createNightEnvMap(THREE, renderer, lightDir, visualDir);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.48;

  // 6) Dual-Cascade Static Shadow Rig + V3 Chiaroscuro Calibration (#143):
  //    Tighter contrast paired with spatially-aware Dual-Zone Indirect Bounce GI (`patina.js`)
  //    and true Shadow-Map Volumetric Moon-Shafts (`post.js`) — deep ink shadows + crisp silver key!
  //    (a) Wide world DirectionalLight covering city + full stair + cliffs + plaza + palace (4096×4096)
  const moonLight = new THREE.DirectionalLight(m.color, 1.75);
  moonLight.name = 'moonLight';
  const shadowTarget = new THREE.Vector3(0, 140, -260);
  moonLight.target.position.copy(shadowTarget);
  moonLight.position.copy(shadowTarget).addScaledVector(lightDir, 1750);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(4096, 4096);
  Object.assign(moonLight.shadow.camera, {
    left: -660,
    right: 660,
    top: 660,
    bottom: -580,
    near: 400,
    far: 3100,
  });
  moonLight.shadow.bias = -0.00048;
  moonLight.shadow.normalBias = 0.32;
  moonLight.shadow.radius = 1.8;

  //    (b) Tight Hero-Area Static Shadow Cascade (stair top + Moon Plaza + 广寒宫, ~700m cone, 4096×4096
  //        ≈ 0.17 m/texel!). Uses a far narrow-cone SpotLight along lightDir so it delivers near-parallel
  //        ultra-sharp hero shadows while leaking ZERO unshadowed light into the dark lower city!
  //        Tight near/far [1900..2900] (matching light.distance=2900) doubles perspective depth precision.
  const heroTarget = new THREE.Vector3(0, 255, -585);
  const heroMoonLight = new THREE.SpotLight(0xe4ecff, 1.05, 2900, 0.185, 0.58, 0);
  heroMoonLight.name = 'heroMoonLight';
  heroMoonLight.target.position.copy(heroTarget);
  heroMoonLight.position.copy(heroTarget).addScaledVector(lightDir, 2400);
  heroMoonLight.castShadow = true;
  heroMoonLight.shadow.mapSize.set(4096, 4096);
  heroMoonLight.shadow.camera.near = 1900;
  heroMoonLight.shadow.camera.far = 2900;
  heroMoonLight.shadow.camera.fov = 21.5;
  heroMoonLight.shadow.bias = -0.00045;
  heroMoonLight.shadow.normalBias = 0.24;
  heroMoonLight.shadow.radius = 1.4;

  // Low-angle cool cloud-sea & marble-courtyard bounce fill (carves physical relief into south-facing
  // basalt column clusters & carved cliff niches while staying strictly cool nocturnal!)
  const bounceLight = new THREE.DirectionalLight(0x4d6ea8, 0.34);
  bounceLight.name = 'courtyardBounceFill';
  bounceLight.position.set(220, 55, 760);
  bounceLight.target.position.set(0, 220, -480);
  bounceLight.castShadow = false;

  // Deep ink-shadow hemisphere & minimal ambient floor (#143 Chiaroscuro discipline!)
  const hemi = new THREE.HemisphereLight(0x203258, 0x03050a, 0.15);
  hemi.name = 'nightHemi';

  const ambient = new THREE.AmbientLight(0x0a1020, 0.025);
  ambient.name = 'nightAmbient';

  g.add(
    moonLight, moonLight.target,
    heroMoonLight, heroMoonLight.target,
    bounceLight, bounceLight.target,
    hemi, ambient
  );

  // Use coordinator's static shadow controller (ctx.requestShadowUpdate) — never re-enable autoUpdate.
  const refreshShadows = () => {
    if (typeof ctx.requestShadowUpdate === 'function') ctx.requestShadowUpdate(2);
    else renderer.shadowMap.needsUpdate = true;
  };
  events?.addEventListener('petrify', refreshShadows);

  // Store calibrated baseline Full-Moon colors/intensities for real V4 Blood-Moon Eclipse lighting (#156)
  const baseMoonCol = moonLight.color.clone();
  const baseHeroCol = heroMoonLight.color.clone();
  const baseBounceCol = bounceLight.color.clone();
  const baseHemiSky = hemi.color.clone();
  const baseHemiGnd = hemi.groundColor.clone();
  const baseAmbCol = ambient.color.clone();
  const baseFogCol = new THREE.Color(world.palette.fog);

  const eclMoonCol = new THREE.Color(0xff643c);
  const eclHeroCol = new THREE.Color(0xff7248);
  const eclBounceCol = new THREE.Color(0x523448); // restrained cool-plum bounce (no red blanket!)
  const eclHemiSky = new THREE.Color(0x261a30);   // cool obsidian-indigo shadow fill preserves dark city/stair silhouettes!
  const eclHemiGnd = new THREE.Color(0x06040a);
  const eclAmbCol = new THREE.Color(0x0e0916);
  const eclFogCol = new THREE.Color(0x0c0712);    // deep nocturnal fog kills uniform distant red haze!

  return {
    group: g,
    update(dt, t) {
      skyDome.update(t, camera.position);
      stars.update(t, camera.position);
      moon.update(t, camera);
      clouds.update(t, camera.position);
      motes.update(t, camera.position);
    },
    api: {
      moonLight,
      heroMoonLight,
      moonMesh: moon.moonMesh,
      envMap: envRT.texture,
      updateShadows: refreshShadows,
      setEclipseFactor(rawF) {
        const f = Math.max(0, Math.min(1, Number(rawF) || 0));
        // Real V4.5 eclipse lighting (#172): vivid copper-crimson direct moon key on stair/palace/ridges
        // paired with crisp dark cool-indigo ambient/fog so lower city & stair keep dramatic silhouette
        // contrast without a uniform red blanket haze (100% stair moonlight preserved!).
        moonLight.color.copy(baseMoonCol).lerp(eclMoonCol, f);
        moonLight.intensity = THREE.MathUtils.lerp(1.75, 1.56, f);

        heroMoonLight.color.copy(baseHeroCol).lerp(eclHeroCol, f);
        heroMoonLight.intensity = THREE.MathUtils.lerp(1.05, 0.94, f);

        bounceLight.color.copy(baseBounceCol).lerp(eclBounceCol, f);
        bounceLight.intensity = THREE.MathUtils.lerp(0.34, 0.28, f);

        hemi.color.copy(baseHemiSky).lerp(eclHemiSky, f);
        hemi.groundColor.copy(baseHemiGnd).lerp(eclHemiGnd, f);
        hemi.intensity = THREE.MathUtils.lerp(0.15, 0.20, f);

        ambient.color.copy(baseAmbCol).lerp(eclAmbCol, f);
        ambient.intensity = THREE.MathUtils.lerp(0.025, 0.034, f);

        if (scene.fog) {
          scene.fog.color.copy(baseFogCol).lerp(eclFogCol, f);
          scene.fog.density = THREE.MathUtils.lerp(0.00016, 0.000125, f);
        }
        scene.environmentIntensity = THREE.MathUtils.lerp(0.48, 0.40, f);

        skyDome.setEclipse(f);
        moon.setEclipse(f);
        clouds.setEclipse(f);
        ctx.registry?.terrain?.setEclipseFactor?.(f);
      },
    },
  };
}
