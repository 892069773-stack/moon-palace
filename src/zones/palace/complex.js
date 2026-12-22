// ============================================================================
//  src/zones/palace/complex.js — Architectural modules of 广寒宫:
//    • Main Hall (广寒正殿, 120×56 m, 重檐庑殿顶 double curved hipped roof,
//      ridge y=318, 11×5 column grid, 斗拱, glowing lattice screens, plaque,
//      and Moon God Throne Dais at world.actors.moonGod [0, 258, -700])
//    • Two Flanking Side Halls (东配殿 / 西配殿, curved 庑殿顶 roofs, podiums)
//    • Enclosing Covered Corridors (回廊) wrapping the plaza's far north end
//      & entire palace sanctuary + Four 2-story Corner Pavilions (角楼)
//    • Tall 5-Story Octagonal Multi-Eave Pagoda (广寒观月塔 at z=-880)
//    • Palace courtyard paving & axial marble walkways (flush at y=240.06)
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeScaledBox, makeExtrudedPoly, regularPolyXZ, composeMatrix, normalizeGeo } from './geo.js';
import { addCurvedHipRoof, addCurvedPolyRoof } from './roof.js';
import { addSumeruBlock, addBalustradeRun, addMarbleStair } from './podium.js';

/**
 * Place a faded-cinnabar Tang column + optional carved white-marble lotus plinth.
 */
function addColumn(inst, x, yBase, z, totalH, diameter = 1.45, plinthH = 1.25) {
  if (plinthH > 0.05) {
    const pScale = diameter / 1.0;
    inst.addTRS('plinth', x, yBase, z, 0, 0, 0, pScale * 0.92, plinthH, pScale * 0.92);
  }
  const shaftH = Math.max(0.5, totalH - plinthH * 0.92);
  inst.addTRS('column', x, yBase + plinthH * 0.92, z, 0, 0, 0, diameter, shaftH, diameter);
}

/**
 * Place a ring of Tang 斗拱 (Dougong) brackets around a rectangular eave beam
 * (column-top + inter-column brackets + 4 corner 45° 转角铺作 brackets).
 */
function addDougongRing(inst, cx, cz, halfW, halfD, y, xs, zs, scale = 1.0) {
  // 4 corners (转角铺作)
  inst.addTRS('dougongCorner', cx + halfW, y, cz + halfD, 0, 0, 0, scale, scale, scale);             // SE (+X,+Z)
  inst.addTRS('dougongCorner', cx - halfW, y, cz + halfD, 0, -Math.PI / 2, 0, scale, scale, scale); // SW (-X,+Z)
  inst.addTRS('dougongCorner', cx - halfW, y, cz - halfD, 0, Math.PI, 0, scale, scale, scale);      // NW (-X,-Z)
  inst.addTRS('dougongCorner', cx + halfW, y, cz - halfD, 0, Math.PI / 2, 0, scale, scale, scale);  // NE (+X,-Z)

  // South (+Z, ry=0) & North (-Z, ry=PI) straight brackets (at columns + mid-bays!)
  for (let i = 0; i < xs.length; i++) {
    const x = cx + xs[i];
    if (i > 0 && i < xs.length - 1) {
      inst.addTRS('dougong', x, y, cz + halfD, 0, 0, 0, scale, scale, scale);
      inst.addTRS('dougong', x, y, cz - halfD, 0, Math.PI, 0, scale, scale, scale);
    }
    if (i < xs.length - 1) {
      const mx = cx + (xs[i] + xs[i + 1]) * 0.5;
      inst.addTRS('dougong', mx, y, cz + halfD, 0, 0, 0, scale * 0.92, scale * 0.95, scale * 0.92);
      inst.addTRS('dougong', mx, y, cz - halfD, 0, Math.PI, 0, scale * 0.92, scale * 0.95, scale * 0.92);
    }
  }

  // East (+X, ry=PI/2) & West (-X, ry=-PI/2) straight brackets
  for (let j = 0; j < zs.length; j++) {
    const z = cz + zs[j];
    if (j > 0 && j < zs.length - 1) {
      inst.addTRS('dougong', cx + halfW, y, z, 0, Math.PI / 2, 0, scale, scale, scale);
      inst.addTRS('dougong', cx - halfW, y, z, 0, -Math.PI / 2, 0, scale, scale, scale);
    }
    if (j < zs.length - 1) {
      const mz = cz + (zs[j] + zs[j + 1]) * 0.5;
      inst.addTRS('dougong', cx + halfW, y, mz, 0, Math.PI / 2, 0, scale * 0.92, scale * 0.95, scale * 0.92);
      inst.addTRS('dougong', cx - halfW, y, mz, 0, -Math.PI / 2, 0, scale * 0.92, scale * 0.95, scale * 0.92);
    }
  }
}

/**
 * Add an architrave / lintel timber beam frame (阑额 + 普拍枋) wrapping a rectangular colonnade.
 */
function addBeamFrame(batcher, cx, cz, halfW, halfD, y, beamH = 1.6, beamThick = 1.35) {
  const fullW = halfW * 2 + beamThick;
  const fullD = halfD * 2 + beamThick;
  // South & North beams
  batcher.addBox('lacquer', fullW, beamH, beamThick, cx, y, cz + halfD, { occluder: false });
  batcher.addBox('lacquer', fullW, beamH, beamThick, cx, y, cz - halfD, { occluder: false });
  // East & West beams
  batcher.addBox('lacquer', beamThick, beamH, fullD, cx + halfW, y, cz, { occluder: false });
  batcher.addBox('lacquer', beamThick, beamH, fullD, cx - halfW, y, cz, { occluder: false });
  // Upper wider cap timber (普拍枋) supporting the dougong ring
  const capY = y + beamH * 0.5 + 0.22;
  batcher.addBox('dougong', fullW + 0.5, 0.44, beamThick + 0.55, cx, capY, cz + halfD, { occluder: false });
  batcher.addBox('dougong', fullW + 0.5, 0.44, beamThick + 0.55, cx, capY, cz - halfD, { occluder: false });
  batcher.addBox('dougong', beamThick + 0.55, 0.44, fullD + 0.5, cx + halfW, capY, cz, { occluder: false });
  batcher.addBox('dougong', beamThick + 0.55, 0.44, fullD + 0.5, cx - halfW, capY, cz, { occluder: false });
}

/**
 * Add a Tang facade wall bay: white plaster surround + recessed glowing cold
 * lattice door/window screen (shojiGlow) framed in faded cinnabar timber.
 */
function addFacadeBay(batcher, x, y0, z, width, height, ry = 0, opts = {}) {
  const { screenFracW = 0.72, screenFracH = 0.72, wallThick = 0.9, solid = false, inst = null, v2 = null } = opts;
  const gWall = makeScaledBox(width, height, wallThick, 0.14);
  if (solid) {
    batcher.add('plaster', gWall, { x, y: y0 + height * 0.5, z, ry }, { occluder: true });
    gWall.dispose();
    return;
  }
  gWall.dispose();

  // Solid upper transom plaster wall (above window/door)
  const scrH = height * screenFracH;
  const topH = height - scrH;
  if (topH > 0.3) {
    batcher.addBox('plaster', width, topH, wallThick, x, y0 + scrH + topH * 0.5, z, { occluder: true }, { ry }, 0.15);
  }
  // Flanking plaster piers left/right of lattice screen
  const scrW = width * screenFracW;
  const sideW = (width - scrW) * 0.5;
  if (sideW > 0.25) {
    for (const sgn of [-1, 1]) {
      const lx = sgn * (scrW * 0.5 + sideW * 0.5);
      const wx = x + Math.cos(ry) * lx;
      const wz = z - Math.sin(ry) * lx;
      batcher.addBox('plaster', sideW, scrH, wallThick, wx, y0 + scrH * 0.5, wz, { occluder: true }, { ry }, 0.15);
    }
  }
  // V2 deep 3D mortise-and-tenon carved lattice door bay (`lattice_door.glb`: 4.0×8.0 m) when available!
  if (inst && v2 && v2.has('lattice_door')) {
    inst.addTRS('latticeDoor', x, y0 + 0.30, z, 0, ry, 0, scrW / 4.0, (scrH - 0.30) / 8.0, 1.0);
    // Keep lightweight invisible/thin occluder backing behind door for petrification raycast!
    batcher.addBox('marbleShadow', scrW, 0.30, wallThick + 0.32, x, y0 + 0.15, z, { occluder: false }, { ry });
  } else {
    // Procedural fallback: glowing translucent cold-moonlight paper lattice screen
    const scrGeo = new THREE.BoxGeometry(scrW, scrH, wallThick * 0.45);
    batcher.add('shojiGlow', scrGeo, { x, y: y0 + scrH * 0.5, z, ry }, { occluder: true, castShadow: false, receiveShadow: true });
    scrGeo.dispose();
  }

  // Lacquer horizontal lintel & threshold framing
  batcher.addBox('lacquer', width, 0.55, wallThick + 0.28, x, y0 + scrH, z, { occluder: false }, { ry });
  batcher.addBox('marbleShadow', width, 0.35, wallThick + 0.32, x, y0 + 0.175, z, { occluder: false }, { ry });
}

// ============================================================================
//  1. MAIN HALL (广寒正殿) — x=0, z=-690, 120×56 m, ridge y=318
// ============================================================================
export function buildMainHall(batcher, inst, bellAnchors, world, v2 = null, targetGroup = null) {
  const M = world.palace.mainHall; // { x: 0, z: -690, width: 120, depth: 56, ridgeY: 318 }
  const cx = M.x, cz = M.z;
  const yFloor = world.palace.podiumTopY; // 256.0
  const halfW = M.width * 0.5;  // 60
  const halfD = M.depth * 0.5;  // 28

  // 11-bay × 5-bay Tang imperial column grid (central bay = 13 m wide!)
  const colXs = [-60, -51, -41, -30.5, -19.5, -6.5, 6.5, 19.5, 30.5, 41, 51, 60];
  const colZs = [-28, -18, -6, 6, 18, 28]; // relative to cz = -690 (so +28 = z=-662 front, -28 = z=-718 rear)

  const lowerColH = 18.6; // y = 256.0 -> 274.6
  // Outer perimeter colonnade (檐柱)
  for (let i = 0; i < colXs.length; i++) {
    for (let j = 0; j < colZs.length; j++) {
      const isOuter = (i === 0 || i === colXs.length - 1 || j === 0 || j === colZs.length - 1);
      if (isOuter) {
        addColumn(inst, cx + colXs[i], yFloor, cz + colZs[j], lowerColH, 1.55, 1.35);
      }
    }
  }

  // Interior hypostyle nave columns (金柱) — rising tall to support upper story,
  // deliberately keeping a massive open sanctuary (> 9 m radius!) around Moon God [0, 258, -700]!
  const innerXs = [-41, -19.5, 19.5, 41];
  const innerZs = [-18, -6, 6, 18];
  for (const ix of innerXs) {
    for (const iz of innerZs) {
      addColumn(inst, cx + ix, yFloor, cz + iz, lowerColH + 14.0, 1.65, 1.45);
    }
  }

  // Recessed interior hall enclosure walls (at z = cz+18 front verandah, z = cz-24 rear, x = ±51 sides)
  const frontWallZ = cz + 18.0; // z = -672 (10 m shadowed front verandah!)
  const rearWallZ = cz - 24.5;  // z = -714.5
  const sideWallX = 51.0;

  // Front facade bays between x = -51 and +51 (with grand OPEN central ceremonial portal!)
  const frontBayXs = [-51, -41, -30.5, -19.5, -6.5, 6.5, 19.5, 30.5, 41, 51];
  for (let i = 0; i < frontBayXs.length - 1; i++) {
    const x0 = frontBayXs[i], x1 = frontBayXs[i + 1];
    const bw = x1 - x0, bx = cx + (x0 + x1) * 0.5;
    if (Math.abs(bx) < 1.0) {
      // CENTRAL IMPERIAL PORTAL: wide-open entrance revealing the Moon God on his throne dais!
      // Upper transom wall + glowing transom lattice above 12.5 m doorway
      batcher.addBox('plaster', bw, 5.2, 1.0, bx, yFloor + 16.0, frontWallZ, { occluder: true }, null, 0.14);
      batcher.addBox('lacquer', bw + 0.8, 0.9, 1.3, bx, yFloor + 13.2, frontWallZ, { occluder: false });
      // Monumental ornate double lattice palace doors swung wide open (65° inward!)
      for (const sgn of [-1, 1]) {
        const doorW = 4.2, doorH = 12.6;
        const hingeX = bx + sgn * (bw * 0.5 - 0.35);
        const angle = sgn * 1.12; // swung open inward (-Z)
        const dcx = hingeX - sgn * Math.cos(angle) * (doorW * 0.5);
        const dcz = frontWallZ - Math.sin(Math.abs(angle)) * (doorW * 0.5);
        if (v2 && v2.has('lattice_door')) {
          inst.addTRS('latticeDoor', dcx, yFloor, dcz, 0, -angle, 0, doorW / 4.0, doorH / 8.0, 1.0);
        } else {
          const dg = new THREE.BoxGeometry(doorW, doorH, 0.38);
          batcher.add('shojiGlow', dg, { x: dcx, y: yFloor + doorH * 0.5, z: dcz, ry: -angle }, { occluder: false });
          dg.dispose();
        }
      }
    } else {
      // Glowing Tang lattice doors & windows (deep 3D mortise-and-tenon V2 GLBs!)
      addFacadeBay(batcher, bx, yFloor, frontWallZ, bw, lowerColH, 0, {
        screenFracW: 0.76, screenFracH: 0.74, wallThick: 1.0, inst, v2,
      });
    }
  }

  // Rear solid-with-windows facade wall (z = -714.5)
  for (let i = 0; i < frontBayXs.length - 1; i++) {
    const x0 = frontBayXs[i], x1 = frontBayXs[i + 1];
    const bw = x1 - x0, bx = cx + (x0 + x1) * 0.5;
    const isCenter = Math.abs(bx) < 15;
    addFacadeBay(batcher, bx, yFloor, rearWallZ, bw, lowerColH, Math.PI, {
      solid: isCenter, screenFracW: 0.62, screenFracH: 0.58, wallThick: 1.1, inst, v2,
    });
  }

  // East & West side enclosure walls (x = ±51, from rearWallZ to frontWallZ)
  const sideZs = [-24.5, -14, -3, 7.5, 18.0];
  for (const sgn of [-1, 1]) {
    for (let j = 0; j < sideZs.length - 1; j++) {
      const z0 = sideZs[j], z1 = sideZs[j + 1];
      const bd = z1 - z0, bz = cz + (z0 + z1) * 0.5;
      addFacadeBay(batcher, cx + sgn * sideWallX, yFloor, bz, bd, lowerColH, sgn > 0 ? Math.PI / 2 : -Math.PI / 2, {
        screenFracW: 0.66, screenFracH: 0.64, wallThick: 1.0, inst, v2,
      });
    }
  }

  // Beveled carved marble verandah threshold curbs & portico flagstones (for 100%-px close-up [16,257,-646]->[6,258,-674]!)
  batcher.addBox('marble', 120.0, 0.14, 1.15, cx, yFloor + 0.07, cz + 28.0, { occluder: false, castShadow: false }, null, 0.20);
  batcher.addBox('marbleShadow', 104.0, 0.10, 0.85, cx, yFloor + 0.05, frontWallZ + 0.9, { occluder: false, castShadow: false }, null, 0.22);
  // Coffered verandah + hall ceiling deck (split cleanly around central 18×18 m Zaojing cupola well!)
  const ceilY = yFloor + lowerColH + 1.2;
  if (v2 && v2.has('zaojing_ceiling') && targetGroup) {
    // 4 ceiling slabs framing the open 18×18 m coffered 藻井 dome right above the Moon God (0, -695)!
    batcher.addBox('timberDark', 52.0, 0.9, 57.6, cx - 35.0, ceilY, cz, { occluder: true, castShadow: false });
    batcher.addBox('timberDark', 52.0, 0.9, 57.6, cx + 35.0, ceilY, cz, { occluder: true, castShadow: false });
    batcher.addBox('timberDark', 18.2, 0.9, 25.0, cx, ceilY, cz + 16.5, { occluder: true, castShadow: false });
    batcher.addBox('timberDark', 18.2, 0.9, 15.0, cx, ceilY, cz - 21.5, { occluder: true, castShadow: false });
    // Sculpted imperial coffered octagonal 藻井 dome ceiling directly over the Moon God sanctuary (R5-P1-03!)
    v2.addHero(targetGroup, 'zaojing_ceiling', 'interior_dougong', { x: cx, y: ceilY - 0.55, z: -695.0 }, {
      castShadow: false, receiveShadow: true, occluder: true,
    });
  } else {
    batcher.addBox('timberDark', 121.6, 0.9, 57.6, cx, ceilY, cz, { occluder: true, castShadow: false });
  }

  // DARK SANCTUARY INTERIOR FLOOR (HONED STONE SLABS + RECESSED BORDERS), WALL LINING & PROPS (R5-P1-03!)
  batcher.addBox('courtyard', 101.4, 0.10, 42.2, cx, yFloor + 0.05, cz - 3.2, {
    occluder: false, castShadow: false, receiveShadow: true,
  }, null, 0.12);
  // Honed dark sanctuary flagstone grid with recessed carved marble axial borders framing the Moon God nave!
  for (const sgn of [-1, 1]) {
    // Longitudinal honed marble nave runner curbs (x = ±4.8 & ±10.6, z = -673 .. -693)
    batcher.addBox('interiorMarble', 0.42, 0.055, 21.0, cx + sgn * 4.8,  yFloor + 0.115, -683.2, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.25);
    batcher.addBox('interiorMarble', 0.36, 0.055, 36.0, cx + sgn * 11.2, yFloor + 0.115, -691.5, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.25);
    batcher.addBox('interiorMarble', 0.36, 0.055, 36.0, cx + sgn * 18.2, yFloor + 0.115, -691.5, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.25);
  }
  // Transverse recessed stone slab divider strips across the ceremonial aisle
  for (const bz of [-674.5, -679.5, -684.5, -689.5, -694.0]) {
    batcher.addBox('interiorMarble', 22.8, 0.045, 0.32, cx, yFloor + 0.112, bz, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.28);
  }
  // Slightly raised honed axial dark-granite ceremonial runner paving leading up to the throne steps
  batcher.addBox('courtyard', 9.0, 0.04, 19.6, cx, yFloor + 0.115, -683.4, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.18);

  batcher.addBox('timberDark', 100.8, lowerColH, 0.24, cx, yFloor + lowerColH * 0.5, rearWallZ + 0.68, {
    occluder: false, castShadow: false, receiveShadow: true,
  }, null, 0.14);
  // Carved timber interior wall pilasters + transverse ceiling beams framing the Zaojing dome well!
  for (const bx of [-30.5, -19.5, -9.2, 9.2, 19.5, 30.5]) {
    batcher.addBox('lacquer', 0.92, lowerColH, 0.92, cx + bx, yFloor + lowerColH * 0.5, rearWallZ + 1.0, { occluder: false, castShadow: false });
  }
  for (const bz of [-678, -686.0, -704.0]) {
    batcher.addBox('dougong', 100.0, 0.95, 0.85, cx, yFloor + lowerColH - 0.4, bz, { occluder: false, castShadow: false });
  }
  // Sculpted tall imperial bronze sanctuary incense stands flanking the Moon God nave (1 InstancedMesh draw!)
  if (v2 && v2.has('bronze_censer') && targetGroup) {
    const intCenserMats = [];
    for (const sgn of [-1, 1]) {
      for (const bz of [-684, -698]) {
        // Low honed octagonal marble floor plinth anchoring each sanctuary incense stand
        batcher.addBox('interiorMarble', 2.4, 0.28, 2.4, sgn * 12.6, yFloor + 0.22, bz, { occluder: false, castShadow: false, receiveShadow: true }, null, 0.30);
        intCenserMats.push(composeMatrix(sgn * 12.6, yFloor + 0.34, bz, 0, 0, 0, 0.66, 0.72, 0.66));
      }
    }
    v2.addInstanced(targetGroup, 'bronze_censer', intCenserMats, 'bronze', {
      name: 'palace_v2_interior_censer', castShadow: false, receiveShadow: true,
    });
  }

  // Faint volumetric moonlight shafts streaming through the grand hall portal & transom (merged into 1 draw!)
  if (targetGroup) {
    const shaftUniforms = { uTime: { value: 0 } };
    const shaftMat = new THREE.ShaderMaterial({
      name: 'palace_hall_moon_shafts',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: shaftUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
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
        varying vec3 vNormalW;
        varying vec3 vViewW;
        void main() {
          #include <logdepthbuf_fragment>
          // Soft horizontal beam profile + gentle top-to-floor atmospheric fade
          float horiz = sin(vUv.x * 3.14159265);
          horiz = pow(max(0.0, horiz), 1.85);
          float vert = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
          // Subtly dappled vertical ray striations + slow moonlit dust drift
          float rays = 0.78 + 0.22 * sin(vUv.x * 19.0 + vUv.y * 2.5) * cos(vUv.x * 11.0 - uTime * 0.12);
          float mote = 0.90 + 0.10 * sin(vUv.y * 28.0 - uTime * 0.28 + vUv.x * 9.0);
          // Edge-angle grazing fade so crossing quads never show hard paper planes!
          float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewW))), 0.65);
          float alpha = horiz * vert * rays * mote * facing * 0.056;
          vec3 col = mix(vec3(0.68, 0.80, 0.98), vec3(0.86, 0.92, 1.0), vUv.y);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    shaftMat.userData.patina = false;
    shaftMat.userData.skipPatina = true;
    const shaftSpecs = [
      // Three slanted volumetric silver moonbeam curtains spilling from the open south portal inward (-Z)
      { x:  0.0, y: yFloor + 7.2, z: -682.2, w: 10.6, h: 19.5, rx:  0.58, ry:  0.00 },
      { x: -3.2, y: yFloor + 6.8, z: -681.5, w:  6.4, h: 18.2, rx:  0.54, ry:  0.22 },
      { x:  3.2, y: yFloor + 6.8, z: -681.5, w:  6.4, h: 18.2, rx:  0.54, ry: -0.22 },
    ];
    const shaftGeos = [];
    for (const s of shaftSpecs) {
      const g = normalizeGeo(new THREE.PlaneGeometry(s.w, s.h));
      g.applyMatrix4(composeMatrix(s.x, s.y, s.z, s.rx, s.ry, 0));
      shaftGeos.push(g);
    }
    const mergedShaft = mergeGeometries(shaftGeos, false);
    for (const g of shaftGeos) g.dispose();
    mergedShaft.computeBoundingSphere();
    const shaftMesh = new THREE.Mesh(mergedShaft, shaftMat);
    shaftMesh.name = 'palace_hall_moon_shafts';
    shaftMesh.renderOrder = 2;
    shaftMesh.userData.patina = false;
    shaftMesh.userData.skipPatina = true;
    shaftMesh.userData.shaftUniforms = shaftUniforms;
    targetGroup.add(shaftMesh);

    // V7 Soft warm-amber-to-celadon sanctum spill pool hugging the Main Hall portico threshold floor
    // (1 draw, 2 tris, log-depth native, castShadow=false — grounds doorway & lattice interior glow!)
    const spillMat = new THREE.ShaderMaterial({
      name: 'palace_v7_portal_spill_mat',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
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
        varying vec2 vUv;
        void main() {
          #include <logdepthbuf_fragment>
          // After rotateX(-PI/2), vUv.y = 1 at doorway threshold (-Z) and 0 at outer portico (+Z)
          float distFromDoor = 1.0 - vUv.y;
          float lx = (vUv.x - 0.5) * 2.0; // -1..+1 across x in [-26, +26]
          // Primary warm amber-celadon doorway spill directly in front of the open central portal
          float dC = lx / 0.24;
          float dL = (lx + 0.50) / 0.18;
          float dR = (lx - 0.50) / 0.18;
          float falloff = max(1.0 - distFromDoor, 1e-4);
          float doorCore = exp(-(dC * dC)) * pow(falloff, 1.85);
          // Softer flanking warm-celadon lattice door leakage across inner bays (|x| = 8..22)
          float latL = exp(-(dL * dL));
          float latR = exp(-(dR * dR));
          float latticeSpill = (latL + latR) * pow(falloff, 2.4) * 0.45;
          float fadeEdge = smoothstep(0.0, 0.08, distFromDoor) * smoothstep(1.0, 0.12, distFromDoor);
          float energy = (doorCore + latticeSpill) * fadeEdge;
          vec3 warmCol = vec3(0.86, 0.56, 0.29);
          vec3 celCol  = vec3(0.44, 0.72, 0.84);
          vec3 col = mix(warmCol, celCol, smoothstep(0.12, 0.78, distFromDoor + abs(lx) * 0.45));
          float alpha = energy * 0.16;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    spillMat.userData.patina = false;
    spillMat.userData.skipPatina = true;
    const spillGeo = new THREE.PlaneGeometry(52.0, 11.2);
    spillGeo.rotateX(-Math.PI / 2);
    const spillMesh = new THREE.Mesh(spillGeo, spillMat);
    spillMesh.name = 'palace_v7_portal_spill';
    spillMesh.position.set(cx, yFloor + 0.045, frontWallZ + 5.5);
    spillMesh.renderOrder = 3;
    spillMesh.castShadow = false;
    spillMesh.receiveShadow = false;
    spillMesh.userData.patina = false;
    spillMesh.userData.skipPatina = true;
    targetGroup.add(spillMesh);
  }

  // ---- MOON GOD THRONE DAIS at world.actors.moonGod ([0, 258, -700]) --------
  // Top deck sits at EXACT y = 258.0; completely clear >6.5 m radius around [0, 258, -700]!
  // Uses un-emissive interiorMarble so doorway moon shafts & the Moon God's orb sculpt it dramatically!
  const [tx, ty, tz] = world.actors.moonGod.pos; // [0, 258, -700]
  // Lower stepped stone throne plinth (y = 256.0 -> 257.0)
  batcher.addBox('interiorMarble', 14.0, 0.35, 11.4, tx, yFloor + 0.18, tz, { occluder: false, castShadow: false });
  batcher.addBox('courtyard',      13.2, 0.40, 10.6, tx, yFloor + 0.55, tz, { occluder: false, castShadow: false });
  batcher.addBox('interiorMarble', 14.2, 0.26, 11.6, tx, yFloor + 0.88, tz, { occluder: false, castShadow: true });
  // Upper stepped throne dais (y = 257.0 -> 258.0, flat top at EXACT y = 258.0!)
  batcher.addBox('interiorMarble', 11.0, 0.30, 9.0, tx, yFloor + 1.15, tz, { occluder: false, castShadow: false });
  batcher.addBox('courtyard',      10.2, 0.44, 8.2, tx, yFloor + 1.52, tz, { occluder: false, castShadow: false });
  batcher.addBox('interiorMarble', 11.2, 0.26, 9.2, tx, ty - 0.13, tz, { occluder: false, castShadow: true });
  // Pale moonlight-jade inlaid top deck plate sitting cleanly on y = 258.0 (zero z-fighting!)
  batcher.addBox('throneJade', 8.8, 0.08, 6.8, tx, ty + 0.04, tz, { occluder: false, castShadow: false, receiveShadow: true });
  // Broad ceremonial front steps rising from y=256 to y=258 at z = tz + 4.3 .. tz + 7.2
  for (let s = 0; s < 5; s++) {
    const sh = 2.0 / 5;
    batcher.addBox('interiorMarble', 6.8, sh, 0.68, tx, yFloor + (s + 0.5) * sh, tz + 6.9 - s * 0.55, { occluder: false, castShadow: false });
  }
  // Monumental 5-panel Imperial Carved Lacquer Folding Screen (屏风) behind Moon God dais (R5-P1-03!)
  const scrZ = tz - 9.2;
  if (v2 && v2.has('throne_screen') && targetGroup) {
    v2.addHero(targetGroup, 'throne_screen', 'throne_screen', { x: tx, y: yFloor + 0.05, z: scrZ }, {
      castShadow: false, receiveShadow: true, occluder: false,
    });
  } else {
    const screenPanels = [
      { dx: -6.4, dz: 1.4, w: 3.0, h: 9.6, ry: 0.32 },
      { dx: -3.4, dz: 0.3, w: 3.2, h: 10.8, ry: 0.12 },
      { dx:  0.0, dz: 0.0, w: 3.8, h: 11.8, ry: 0.0 },
      { dx:  3.4, dz: 0.3, w: 3.2, h: 10.8, ry: -0.12 },
      { dx:  6.4, dz: 1.4, w: 3.0, h: 9.6, ry: -0.32 },
    ];
    for (const p of screenPanels) {
      batcher.addBox('throneScreen', p.w, p.h, 0.42, tx + p.dx, yFloor + p.h * 0.5, scrZ + p.dz, { occluder: false, castShadow: false }, { ry: p.ry });
      for (const sgn of [-1, 1]) {
        const lx = sgn * (p.w * 0.5);
        const wx = tx + p.dx + Math.cos(p.ry) * lx;
        const wz = scrZ + p.dz - Math.sin(p.ry) * lx;
        batcher.addBox('interiorMarble', 0.18, p.h + 0.1, 0.50, wx, yFloor + p.h * 0.5, wz, { occluder: false, castShadow: false }, { ry: p.ry });
      }
      batcher.addBox('interiorMarble', p.w + 0.2, 0.22, 0.50, tx + p.dx, yFloor + p.h + 0.08, scrZ + p.dz, { occluder: false, castShadow: false }, { ry: p.ry });
    }
    const haloRing = new THREE.TorusGeometry(1.72, 0.09, 8, 24);
    batcher.add('interiorMarble', haloRing, { x: tx, y: yFloor + 7.4, z: scrZ + 0.26 }, { occluder: false, castShadow: false });
    haloRing.dispose();
  }

  // ---- LOWER ARCHITRAVE, LOWER 斗拱 BRACKETS, & LOWER EAVE SKIRT (下檐) ----
  const lowBeamY = yFloor + lowerColH + 0.8; // 275.4
  addBeamFrame(batcher, cx, cz, halfW, halfD, lowBeamY, 1.7, 1.45);

  const lowDougongY = lowBeamY + 1.25; // 276.65
  addDougongRing(inst, cx, cz, halfW, halfD, lowDougongY, colXs, colZs, 1.48);

  // Lower curved overhanging eave skirt (下檐) — inner top hugs upper clerestory tightly with zero gaps!
  const lowerRoofSpec = {
    cx, cz,
    topHalfX: 49.8, topHalfZ: 19.2,
    eaveHalfX: 69.5, eaveHalfZ: 36.8,
    topY: 289.2, eaveY: 279.8,
    sagExp: 1.55,
    cornerLift: 2.35,
    cornerFlare: 1.85,
    thickness: 0.72,
    uSegs: 20, vSegs: 8,
    tileSpacing: 1.75,
    rafterSpacing: 1.65,
    rafterInset: 8.5,
    hipHeight: 0.88, hipWidth: 0.52,
    hasMainRidge: false,
    beastCount: 5,
    occluder: true,
  };
  const lowerCorners = addCurvedHipRoof(batcher, inst, lowerRoofSpec);
  for (const pos of lowerCorners) bellAnchors.push({ pos, scale: 1.25 });

  // ---- UPPER CLERESTORY STORY (上檐柱 / 暗层, y = 288.0 .. 295.4) ----------
  const upHalfW = 50.5, upHalfD = 19.8;
  const upFloorY = 288.0;
  const upStoryH = 7.4;
  // Dark flashing gutter collar sealing the lower-roof-to-clerestory junction cleanly (prevents seam glare bar!)
  batcher.addBox('timberDark', upHalfW * 2 + 1.4, 0.95, upHalfD * 2 + 1.4, cx, upFloorY + 1.15, cz, { occluder: false, castShadow: false });

  // Solid core clerestory box + plaster panels + subtle high glowing lattice windows
  batcher.addBox('plaster', upHalfW * 2 - 1.2, upStoryH, upHalfD * 2 - 1.2, cx, upFloorY + upStoryH * 0.5, cz, { occluder: true }, null, 0.12);
  // Clerestory perimeter columns & glowing high frieze windows (skip hidden plinths tucked in gutter -> -78k tris!)
  const upXs = [-50.5, -40, -29.5, -19, -8.5, 0, 8.5, 19, 29.5, 40, 50.5];
  const upZs = [-19.8, -10, 0, 10, 19.8];
  for (let i = 0; i < upXs.length; i++) {
    for (const sgn of [-1, 1]) {
      addColumn(inst, cx + upXs[i], upFloorY + 1.05, cz + sgn * (upHalfD - 0.22), upStoryH - 1.05, 1.14, 0);
    }
    if (i < upXs.length - 1) {
      const mx = cx + (upXs[i] + upXs[i + 1]) * 0.5;
      const bw = upXs[i + 1] - upXs[i];
      // Clerestory glowing cold windows along South & North
      if (Math.abs(mx) > 5.5) {
        const wg = new THREE.BoxGeometry(bw * 0.62, upStoryH * 0.52, 0.45);
        batcher.add('shojiGlow', wg, { x: mx, y: upFloorY + upStoryH * 0.52, z: cz + upHalfD - 0.3 }, { occluder: false });
        batcher.add('shojiGlow', wg, { x: mx, y: upFloorY + upStoryH * 0.52, z: cz - upHalfD + 0.3 }, { occluder: false });
        wg.dispose();
      }
    }
  }
  for (let j = 1; j < upZs.length - 1; j++) {
    for (const sgn of [-1, 1]) {
      addColumn(inst, cx + sgn * (upHalfW - 0.22), upFloorY + 1.05, cz + upZs[j], upStoryH - 1.05, 1.14, 0);
    }
  }

  // IMPERIAL PLAQUE ("宮 寒 廣" classical right-to-left order) hanging beneath the upper front eave!
  // V2 sculpted carved dragon-cloud imperial plaque frame (`plaque_frame.glb`) + front-only calligraphy face!
  const plX = cx, plY = upFloorY + 4.0, plZ = cz + upHalfD + 0.85, plRx = 0.14;
  if (v2 && v2.has('plaque_frame') && targetGroup) {
    v2.addHero(targetGroup, 'plaque_frame', 'plaque_frame', { x: plX, y: plY, z: plZ, rx: plRx }, {
      castShadow: false, receiveShadow: true,
    });
  } else {
    batcher.addBox('throneScreen', 9.9, 4.9, 0.42, plX, plY, plZ, { occluder: false, castShadow: false }, { rx: plRx });
  }
  const plaqueFace = new THREE.PlaneGeometry(8.8, 3.9);
  batcher.add('plaque', plaqueFace, {
    x: plX,
    y: plY - Math.sin(plRx) * 0.16,
    z: plZ + Math.cos(plRx) * 0.16,
    rx: plRx,
  }, { occluder: false, castShadow: false });
  plaqueFace.dispose();

  // ---- UPPER ARCHITRAVE, UPPER 斗拱, & UPPER MAIN CURVED HIPPED ROOF (上檐) -
  const upBeamY = upFloorY + upStoryH + 0.6; // 296.0
  addBeamFrame(batcher, cx, cz, upHalfW, upHalfD, upBeamY, 1.45, 1.25);

  const upDougongY = upBeamY + 1.05; // 297.05
  addDougongRing(inst, cx, cz, upHalfW, upHalfD, upDougongY, upXs, upZs, 1.32);

  // Soaring Upper Main Hipped Roof (重檐庑殿顶, ridgeY = 318.0!)
  const upperRoofSpec = {
    cx, cz,
    topHalfX: 33.0, topHalfZ: 0.0,
    eaveHalfX: 61.5, eaveHalfZ: 29.8,
    topY: M.ridgeY, // exact 318.0!
    eaveY: 297.4,
    sagExp: 1.68,
    cornerLift: 3.15,
    cornerFlare: 2.15,
    ridgeSaddle: 0.35,
    thickness: 0.78,
    uSegs: 26, vSegs: 14,
    tileSpacing: 1.65,
    rafterSpacing: 1.55,
    rafterInset: 9.0,
    ridgeHeight: 1.85, ridgeWidth: 0.88,
    hipHeight: 1.02, hipWidth: 0.56,
    hasMainRidge: true,
    chiwenHeight: 4.5,
    beastCount: 9,
    occluder: true,
    v2,
  };
  const upperCorners = addCurvedHipRoof(batcher, inst, upperRoofSpec);
  for (const pos of upperCorners) bellAnchors.push({ pos, scale: 1.35 });

  return { lowerRoofSpec, upperRoofSpec };
}

// ============================================================================
//  2. TWO FLANKING SIDE HALLS (东配殿 · 蟾宫东阁 & 西配殿 · 桂华西阁)
// ============================================================================
export function buildSideHalls(batcher, inst, bellAnchors, world, v2 = null) {
  const baseY = world.palace.baseY; // 240
  const groundTopY = baseY + 0.06;
  const podiumTop = 246.0;

  for (const sgn of [-1, 1]) {
    const cx = sgn * 152;
    const cz = -715;
    const podW = 62, podD = 42;

    // 1-Tier White-Marble 须弥座 Podium (y = 240 -> 246)
    const shHalfW = podW * 0.5, shHalfD = podD * 0.5;
    const shEdgeGaps = {
      south: [[shHalfW - 5.6, shHalfW + 5.6]],
    };
    if (sgn > 0) shEdgeGaps.west = [[shHalfD - 4.6, shHalfD + 4.6]];
    else shEdgeGaps.east = [[shHalfD - 4.6, shHalfD + 4.6]];
    addSumeruBlock(batcher, cx, cz, podW, podD, baseY, podiumTop, {
      occluder: true, embedBottom: 1.0, pilasterSpacing: 4.8, inst, v2, edgeGaps: shEdgeGaps,
    });

    // Marble balustrades around side hall podium
    const inset = 0.55;
    const x0 = cx - podW * 0.5 + inset, x1 = cx + podW * 0.5 - inset;
    const z0 = cz - podD * 0.5 + inset, z1 = cz + podD * 0.5 - inset;
    const fLen = x1 - x0;
    addBalustradeRun(batcher, inst, x0, z1, x1, z1, podiumTop, [[fLen * 0.5 - 6.2, fLen * 0.5 + 6.2]], { outwardDir: { nx: 0, nz: 1 }, v2 });
    addBalustradeRun(batcher, inst, x0, z0, x1, z0, podiumTop, [], { outwardDir: { nx: 0, nz: -1 }, v2 });
    const sLen = z1 - z0;
    const innerGap = [[sLen * 0.5 - 5.2, sLen * 0.5 + 5.2]];
    addBalustradeRun(batcher, inst, x1, z1, x1, z0, podiumTop, sgn < 0 ? innerGap : [], { outwardDir: { nx: 1, nz: 0 }, v2 });
    addBalustradeRun(batcher, inst, x0, z1, x0, z0, podiumTop, sgn > 0 ? innerGap : [], { outwardDir: { nx: -1, nz: 0 }, v2 });

    // South ceremonial stair & inward stair toward Main Hall
    addMarbleStair(batcher, inst, {
      cx, cz: cz + podD * 0.5,
      width: 11.8, yTop: podiumTop, yBot: groundTopY, run: 9.5, dir: 'S', stepCount: 16, cheekWidth: 0.78,
    });
    addMarbleStair(batcher, inst, {
      cx: cx - sgn * (podW * 0.5), cz,
      width: 9.8, yTop: podiumTop, yBot: groundTopY, run: 9.5, dir: sgn > 0 ? 'W' : 'E', stepCount: 16, cheekWidth: 0.74,
    });

    // Side Hall 7-bay × 3-bay timber structure (50 m wide × 28 m deep)
    const halfW = 25.0, halfD = 14.0;
    const xs = [-25, -18, -10.5, -3.5, 3.5, 10.5, 18, 25];
    const zs = [-14, -5, 5, 14];
    const colH = 13.5;

    for (let i = 0; i < xs.length; i++) {
      for (let j = 0; j < zs.length; j++) {
        if (i === 0 || i === xs.length - 1 || j === 0 || j === zs.length - 1) {
          addColumn(inst, cx + xs[i], podiumTop, cz + zs[j], colH, 1.15, 0.95);
        }
      }
    }

    // Recessed facade walls with glowing Tang lattice doors & windows
    const wHalfW = 21.0, wHalfD = 10.2;
    const wallXs = [-21, -14, -7, 0, 7, 14, 21];
    for (let i = 0; i < wallXs.length - 1; i++) {
      const bx = cx + (wallXs[i] + wallXs[i + 1]) * 0.5;
      const bw = wallXs[i + 1] - wallXs[i];
      addFacadeBay(batcher, bx, podiumTop, cz + wHalfD, bw, colH, 0, { screenFracW: 0.72, screenFracH: 0.70, wallThick: 0.85, inst, v2 });
      addFacadeBay(batcher, bx, podiumTop, cz - wHalfD, bw, colH, Math.PI, { solid: i === 2 || i === 3, screenFracW: 0.55, screenFracH: 0.55, wallThick: 0.85, inst, v2 });
    }
    const wallZs = [-10.2, -3.4, 3.4, 10.2];
    for (const sideSgn of [-1, 1]) {
      for (let j = 0; j < wallZs.length - 1; j++) {
        const bz = cz + (wallZs[j] + wallZs[j + 1]) * 0.5;
        const bd = wallZs[j + 1] - wallZs[j];
        addFacadeBay(batcher, cx + sideSgn * wHalfW, podiumTop, bz, bd, colH, sideSgn > 0 ? Math.PI / 2 : -Math.PI / 2, {
          screenFracW: 0.65, screenFracH: 0.62, wallThick: 0.85, inst, v2,
        });
      }
    }

    // Beams + 斗拱 brackets
    const beamY = podiumTop + colH + 0.65; // 260.15
    addBeamFrame(batcher, cx, cz, halfW, halfD, beamY, 1.3, 1.1);
    addDougongRing(inst, cx, cz, halfW, halfD, beamY + 0.95, xs, zs, 1.12);

    // Sweeping Curved Hipped Roof (庑殿顶) with upturned winged eaves, chiwen & ridge beasts!
    const corners = addCurvedHipRoof(batcher, inst, {
      cx, cz,
      topHalfX: 16.5, topHalfZ: 0.0,
      eaveHalfX: 31.8, eaveHalfZ: 20.5,
      topY: 284.5, eaveY: 261.8,
      sagExp: 1.62,
      cornerLift: 2.25,
      cornerFlare: 1.55,
      thickness: 0.60,
      uSegs: 18, vSegs: 11,
      tileSpacing: 1.75,
      rafterSpacing: 1.65,
      rafterInset: 6.5,
      ridgeHeight: 1.35, ridgeWidth: 0.68,
      hipHeight: 0.78, hipWidth: 0.44,
      hasMainRidge: true,
      chiwenHeight: 3.1,
      beastCount: 7,
      occluder: true,
      v2,
    });
    for (const pos of corners) bellAnchors.push({ pos, scale: 1.05 });
  }
}

// ============================================================================
//  3. ENCLOSING COVERED CORRIDORS (回廊) & FOUR CORNER PAVILIONS (角楼)
// ============================================================================
function addCorridorRun(batcher, inst, x0, z0, x1, z1, baseY, opts = {}) {
  const {
    width = 8.4,
    baseH = 2.4,
    colH = 7.8,
    bayTarget = 7.2,
    outerWallSide = 0, // +1 or -1 for solid plaster + lattice outer wall on one side (0 = open both sides!)
  } = opts;

  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 2) return;
  const yaw = Math.atan2(dx, dz); // local +Z along corridor length, local +X perpendicular
  const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
  const ux = dx / len, uz = dz / len;
  const nx = Math.cos(yaw), nz = -Math.sin(yaw); // local +X unit vector

  // Low white-marble corridor podium base (y = 240 -> 242.4)
  batcher.addBox('marble', width + 1.2, baseH + 0.8, len, mx, baseY + baseH * 0.5 - 0.4, mz, { occluder: true }, { ry: yaw }, 0.14);
  batcher.addBox('marbleShadow', width + 0.4, baseH * 0.35, len, mx, baseY + baseH * 0.45, mz, { occluder: false }, { ry: yaw }, 0.16);

  const deckY = baseY + baseH;
  const colHalfW = width * 0.5 - 0.65;
  const bays = Math.max(2, Math.round(len / bayTarget));
  const step = len / bays;

  // Twin colonnades + top lintel beams + instanced 斗拱 brackets along both eaves
  for (let i = 0; i <= bays; i++) {
    const d = i * step;
    const px = x0 + ux * d, pz = z0 + uz * d;
    for (const sgn of [-1, 1]) {
      const cx = px + nx * (sgn * colHalfW);
      const cz = pz + nz * (sgn * colHalfW);
      addColumn(inst, cx, deckY, cz, colH, 0.72, 0.58);
      // Dougong bracket projecting outward on both corridor eaves
      const brYaw = yaw + (sgn > 0 ? Math.PI / 2 : -Math.PI / 2);
      inst.addTRS('dougong', cx, deckY + colH + 0.55, cz, 0, brYaw, 0, 0.64, 0.64, 0.64);
    }

    // Optional outer Tang white-plaster wall with cold glowing round/lattice windows!
    if (outerWallSide !== 0 && i < bays) {
      const dm = (i + 0.5) * step;
      const wx = x0 + ux * dm + nx * (outerWallSide * (colHalfW - 0.1));
      const wz = z0 + uz * dm + nz * (outerWallSide * (colHalfW - 0.1));
      const wallYaw = yaw + Math.PI / 2;
      addFacadeBay(batcher, wx, deckY, wz, step - 0.15, colH, wallYaw, {
        solid: i % 2 === 1,
        screenFracW: 0.48,
        screenFracH: 0.46,
        wallThick: 0.55,
      });
    }
  }

  // Longitudinal timber eaves beams + central ceiling tie
  for (const sgn of [-1, 1]) {
    batcher.addBox('lacquer', 0.68, 0.85, len, mx + nx * sgn * colHalfW, deckY + colH + 0.35, mz + nz * sgn * colHalfW, { occluder: false }, { ry: yaw });
  }
  batcher.addBox('timberDark', width - 0.4, 0.45, len, mx, deckY + colH + 0.85, mz, { occluder: true }, { ry: yaw });

  // Curved dual-slope Tang corridor roof (built from curved concave cross-section profile!)
  const eaveHalfW = width * 0.5 + 2.4;
  const eaveY = deckY + colH + 1.35;
  const ridgeY = eaveY + 4.4;
  const vSegs = 6;
  const thick = 0.38;
  const topPos = [], topUv = [], botPos = [], botUv = [];

  const pushQ = (arr, uArr, a, b, c, d, ua, va, ub, vb, uc, vc, ud, vd) => {
    arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    uArr.push(ua, va, ub, vb, uc, vc, ua, va, uc, vc, ud, vd);
  };

  for (const sgn of [-1, 1]) {
    const pts0 = [], pts1 = [];
    for (let k = 0; k <= vSegs; k++) {
      const v = k / vSegs;
      const lx = sgn * (v * eaveHalfW);
      const ly = eaveY + (ridgeY - eaveY) * Math.pow(1 - v, 1.55);
      pts0.push(new THREE.Vector3(x0 + nx * lx, ly, z0 + nz * lx));
      pts1.push(new THREE.Vector3(x1 + nx * lx, ly, z1 + nz * lx));
    }
    for (let k = 0; k < vSegs; k++) {
      const a = pts0[k], b = pts0[k + 1], c = pts1[k + 1], d = pts1[k];
      const sv0 = (k / vSegs) * 1.6, sv1 = ((k + 1) / vSegs) * 1.6;
      const su = len * 0.16;
      if (sgn > 0) {
        pushQ(topPos, topUv, a, d, c, b, 0, sv0, su, sv0, su, sv1, 0, sv1);
        pushQ(botPos, botUv,
          a.clone().setY(a.y - thick), b.clone().setY(b.y - thick),
          c.clone().setY(c.y - thick), d.clone().setY(d.y - thick),
          0, sv0, 0, sv1, su, sv1, su, sv0
        );
      } else {
        pushQ(topPos, topUv, a, b, c, d, 0, sv0, 0, sv1, su, sv1, su, sv0);
        pushQ(botPos, botUv,
          a.clone().setY(a.y - thick), d.clone().setY(d.y - thick),
          c.clone().setY(c.y - thick), b.clone().setY(b.y - thick),
          0, sv0, su, sv0, su, sv1, 0, sv1
        );
      }
    }
  }

  const mk = (p, u) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.computeVertexNormals();
    return g;
  };
  const gTop = mk(topPos, topUv);
  batcher.add('roofTile', gTop, null, { occluder: true, castShadow: true, receiveShadow: true });
  gTop.dispose();
  const gBot = mk(botPos, botUv);
  batcher.add('timberDark', gBot, null, { occluder: false, castShadow: false, receiveShadow: true });
  gBot.dispose();

  // Continuous glazed corridor main ridge beam (正脊)
  batcher.addBox('roofRidge', 0.62, 0.85, len + 0.4, mx, ridgeY + 0.35, mz, { occluder: false }, { ry: yaw });
}

/**
 * 2-Story Square Corner Pavilion (角楼) anchoring the 4 corners of the enclosing 回廊.
 */
function addCornerPavilion(batcher, inst, bellAnchors, cx, cz, baseY, v2 = null) {
  const podTop = baseY + 4.4;
  addSumeruBlock(batcher, cx, cz, 22, 22, baseY, podTop, { occluder: true, embedBottom: 1.0, pilasterSpacing: 4.4, inst, v2 });

  // Lower story (16×16 m, height 9.5 m)
  const hw1 = 8.2, h1 = 9.5;
  const xs1 = [-8.2, -2.8, 2.8, 8.2];
  for (let i = 0; i < xs1.length; i++) {
    for (let j = 0; j < xs1.length; j++) {
      if (i === 0 || i === 3 || j === 0 || j === 3) {
        addColumn(inst, cx + xs1[i], podTop, cz + xs1[j], h1, 0.92, 0.72);
      }
    }
  }
  // Core plaster/lattice walls on lower story
  batcher.addBox('plaster', 12.6, h1, 12.6, cx, podTop + h1 * 0.5, cz, { occluder: true }, null, 0.14);
  for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const wg = new THREE.BoxGeometry(7.2, 6.2, 0.35);
    const wx = cx + Math.sin(ry) * 6.35;
    const wz = cz + Math.cos(ry) * 6.35;
    batcher.add('shojiGlow', wg, { x: wx, y: podTop + 4.0, z: wz, ry }, { occluder: false });
    wg.dispose();
  }

  addBeamFrame(batcher, cx, cz, hw1, hw1, podTop + h1 + 0.45, 1.0, 0.9);
  addDougongRing(inst, cx, cz, hw1, hw1, podTop + h1 + 1.1, xs1, xs1, 0.85);

  // Lower curved skirt roof
  const c1 = addCurvedHipRoof(batcher, inst, {
    cx, cz,
    topHalfX: 6.5, topHalfZ: 6.5,
    eaveHalfX: 12.6, eaveHalfZ: 12.6,
    topY: podTop + h1 + 5.8, eaveY: podTop + h1 + 2.2,
    sagExp: 1.55, cornerLift: 1.75, cornerFlare: 1.25,
    thickness: 0.45, uSegs: 10, vSegs: 6,
    tileSpacing: 1.95, addRafters: false, addWadang: false, beastCount: 3, hasMainRidge: false,
  });
  for (const pos of c1) bellAnchors.push({ pos, scale: 0.82 });

  // Upper story (12×12 m, height 6.8 m) + glowing lattice gallery
  const y2 = podTop + h1 + 5.0;
  const hw2 = 6.0, h2 = 6.8;
  const xs2 = [-6.0, 0, 6.0];
  for (const ix of xs2) {
    for (const iz of xs2) {
      if (ix !== 0 || iz !== 0) addColumn(inst, cx + ix, y2, cz + iz, h2, 0.76, 0.45);
    }
  }
  batcher.addBox('plaster', 10.0, h2, 10.0, cx, y2 + h2 * 0.5, cz, { occluder: true }, null, 0.14);
  for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const wg = new THREE.BoxGeometry(6.8, 4.4, 0.35);
    batcher.add('shojiGlow', wg, { x: cx + Math.sin(ry) * 5.08, y: y2 + 3.6, z: cz + Math.cos(ry) * 5.08, ry }, { occluder: false });
    wg.dispose();
  }
  addBeamFrame(batcher, cx, cz, hw2, hw2, y2 + h2 + 0.35, 0.85, 0.78);
  addDougongRing(inst, cx, cz, hw2, hw2, y2 + h2 + 0.9, xs2, xs2, 0.76);

  // Upper curved pyramidal hipped roof (攒尖顶) + bronze finial spire
  const topRoofY = y2 + h2 + 12.2;
  const c2 = addCurvedHipRoof(batcher, inst, {
    cx, cz,
    topHalfX: 0.4, topHalfZ: 0.0,
    eaveHalfX: 11.2, eaveHalfZ: 11.2,
    topY: topRoofY, eaveY: y2 + h2 + 1.6,
    sagExp: 1.65, cornerLift: 2.1, cornerFlare: 1.4,
    thickness: 0.48, uSegs: 10, vSegs: 8,
    tileSpacing: 1.95, addRafters: false, addWadang: false,
    hipHeight: 0.65, hipWidth: 0.38,
    hasMainRidge: false, beastCount: 5,
  });
  for (const pos of c2) bellAnchors.push({ pos, scale: 0.88 });

  // Bronze lotus finial (宝顶) atop each corner pavilion
  const spirePts = [
    new THREE.Vector2(1.05, 0.0), new THREE.Vector2(0.75, 0.6),
    new THREE.Vector2(0.28, 1.4), new THREE.Vector2(0.42, 2.3),
    new THREE.Vector2(0.14, 3.6), new THREE.Vector2(0.0, 4.4),
  ];
  const sp = new THREE.LatheGeometry(spirePts, 10);
  batcher.add('bronze', sp, { x: cx, y: topRoofY - 0.1, z: cz }, { occluder: false });
  sp.dispose();
}

export function buildCorridorsAndPavilions(batcher, inst, bellAnchors, world, v2 = null) {
  const baseY = world.palace.baseY; // 240
  const perimX = 218;
  const southZ = -638; // roof south eave reaches ~-631.4 -> strictly north of z=-630!
  const northZ = -964; // roof north eave reaches ~-970.6 -> strictly south of z=-1000!

  // 1. South Wing Corridors wrapping the Moon Plaza's north boundary!
  addCorridorRun(batcher, inst, -208, southZ, -96, southZ, baseY, { outerWallSide: 0 });
  addCorridorRun(batcher, inst, 96, southZ, 208, southZ, baseY, { outerWallSide: 0 });

  // 2. East & West Enclosing Perimeter Corridors (x = ±218, z = -648 .. -954)
  addCorridorRun(batcher, inst, -perimX, northZ + 10, -perimX, southZ - 10, baseY, { outerWallSide: -1 });
  addCorridorRun(batcher, inst,  perimX, southZ - 10,  perimX, northZ + 10, baseY, { outerWallSide: -1 });

  // 3. North Rear Enclosing Corridor behind the Pagoda (z = -964)
  addCorridorRun(batcher, inst, -208, northZ, 208, northZ, baseY, { outerWallSide: -1 });

  // 4. Inner Cross-Galleries (穿廊) connecting Main Hall → Side Halls → Outer Corridors
  for (const sgn of [-1, 1]) {
    addCorridorRun(batcher, inst, sgn * 96, -715, sgn * 121, -715, baseY, { width: 7.4, outerWallSide: 0 });
    addCorridorRun(batcher, inst, sgn * 183, -715, sgn * 213, -715, baseY, { width: 7.4, outerWallSide: 0 });
  }

  // 5. Four 2-Story Corner Pavilions (角楼)
  for (const sx of [-1, 1]) {
    for (const sz of [southZ, northZ]) {
      addCornerPavilion(batcher, inst, bellAnchors, sx * perimX, sz, baseY, v2);
    }
  }
}

// ============================================================================
//  4. TALL 5-STORY OCTAGONAL MULTI-EAVE PAGODA (广寒观月塔, x=0, z=-880)
// ============================================================================
export function buildRearPagoda(batcher, inst, bellAnchors, world, v2 = null) {
  const cx = 0, cz = -880;
  const baseY = world.palace.baseY; // 240
  const groundTopY = baseY + 0.06;
  const sides = 8;
  const angOff = Math.PI / 8; // flat faces aligned with N/S/E/W cardinal axes!

  // ---- 2-Tier Octagonal White-Marble 须弥座 Base (y = 240 -> 252) -----------
  const addOctSumeru = (r, y0, y1) => {
    const h = y1 - y0;
    const gBase = makeExtrudedPoly(regularPolyXZ(sides, r + 0.9, angOff, cx, cz), y0 - 0.8, y0 + h * 0.25, 0.14);
    batcher.add('marble', gBase, null, { occluder: true }); gBase.dispose();
    const gWaist = makeExtrudedPoly(regularPolyXZ(sides, r - 0.3, angOff, cx, cz), y0 + h * 0.25, y0 + h * 0.78, 0.16);
    batcher.add('marbleShadow', gWaist, null, { occluder: true }); gWaist.dispose();
    const gCap = makeExtrudedPoly(regularPolyXZ(sides, r + 1.0, angOff, cx, cz), y0 + h * 0.78, y1, 0.12);
    batcher.add('marble', gCap, null, { occluder: true }); gCap.dispose();

    // Octagonal carved balustrades (leaving openings on cardinal faces 0,2,4,6 for 4 stairs!)
    const pts = regularPolyXZ(sides, r + 0.35, angOff, cx, cz);
    for (let i = 0; i < sides; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[(i + 1) % sides];
      const mx = (ax + bx) * 0.5 - cx, mz = (az + bz) * 0.5 - cz;
      const mLen = Math.hypot(mx, mz);
      const isCardinal = Math.abs(mx) < 1.0 || Math.abs(mz) < 1.0;
      const eLen = Math.hypot(bx - ax, bz - az);
      addBalustradeRun(batcher, inst, ax, az, bx, bz, y1,
        isCardinal ? [[eLen * 0.5 - 4.4, eLen * 0.5 + 4.4]] : [],
        { postSpacing: 3.1, outwardDir: { nx: mx / mLen, nz: mz / mLen }, v2 }
      );
    }
  };

  addOctSumeru(27.5, baseY, 246.5);
  addOctSumeru(22.0, 246.5, 252.0);

  // 4 Cardinal Octagonal Base Staircases (S, N, E, W)
  const apothem2 = 22.0 * Math.cos(Math.PI / 8); // ~20.32 m from center to flat face
  addMarbleStair(batcher, inst, { cx, cz: cz + apothem2, width: 8.4, yTop: 252.0, yBot: groundTopY, run: 16.0, dir: 'S', stepCount: 28, cheekWidth: 0.7 });
  addMarbleStair(batcher, inst, { cx, cz: cz - apothem2, width: 8.4, yTop: 252.0, yBot: groundTopY, run: 16.0, dir: 'N', stepCount: 28, cheekWidth: 0.7 });
  addMarbleStair(batcher, inst, { cx: cx + apothem2, cz, width: 8.4, yTop: 252.0, yBot: groundTopY, run: 16.0, dir: 'E', stepCount: 28, cheekWidth: 0.7 });
  addMarbleStair(batcher, inst, { cx: cx - apothem2, cz, width: 8.4, yTop: 252.0, yBot: groundTopY, run: 16.0, dir: 'W', stepCount: 28, cheekWidth: 0.7 });

  // ---- 5 Tapered Octagonal Stories (y = 252 -> 368 + bronze spire -> 385) ---
  const stories = [
    { y0: 252.0, h: 26.0, rWall: 16.8, rEave: 24.4, rTop: 14.5, roofTopY: 283.5, roofEaveY: 275.5, lift: 2.3, flare: 1.5, isTop: false },
    { y0: 278.0, h: 24.0, rWall: 14.6, rEave: 21.6, rTop: 12.6, roofTopY: 307.2, roofEaveY: 299.6, lift: 2.1, flare: 1.4, isTop: false },
    { y0: 302.0, h: 22.0, rWall: 12.6, rEave: 19.0, rTop: 10.8, roofTopY: 329.0, roofEaveY: 321.8, lift: 1.9, flare: 1.3, isTop: false },
    { y0: 324.0, h: 20.0, rWall: 10.7, rEave: 16.5, rTop: 9.0,  roofTopY: 348.5, roofEaveY: 342.0, lift: 1.8, flare: 1.2, isTop: false },
    { y0: 344.0, h: 11.5, rWall: 8.9,  rEave: 14.8, rTop: 0.0,  roofTopY: 369.5, roofEaveY: 353.8, lift: 2.2, flare: 1.5, isTop: true  },
  ];

  for (let si = 0; si < stories.length; si++) {
    const st = stories[si];
    // Octagonal Tang plaster core shaft
    const gShaft = makeExtrudedPoly(regularPolyXZ(sides, st.rWall, angOff, cx, cz), st.y0, st.y0 + st.h, 0.14);
    batcher.add('plaster', gShaft, null, { occluder: true, castShadow: true, receiveShadow: true });
    gShaft.dispose();

    // Wooden encircling balcony deck (平座) on stories 2..5
    if (si > 0) {
      const gBal = makeExtrudedPoly(regularPolyXZ(sides, st.rWall + 2.0, angOff, cx, cz), st.y0 + 1.5, st.y0 + 2.5, 0.2);
      batcher.add('lacquer', gBal, null, { occluder: false }); gBal.dispose();
      // Subtle balcony rail bars on each of the 8 faces
      const bPts = regularPolyXZ(sides, st.rWall + 1.8, angOff, cx, cz);
      for (let f = 0; f < sides; f++) {
        const [ax, az] = bPts[f], [bx, bz] = bPts[(f + 1) % sides];
        const fLen = Math.hypot(bx - ax, bz - az);
        const fYaw = Math.atan2(bx - ax, bz - az);
        batcher.addBox('lacquer', 0.26, 0.24, fLen, (ax + bx) * 0.5, st.y0 + 3.9, (az + bz) * 0.5, { occluder: false }, { ry: fYaw });
      }
    }

    // 8 corner cinnabar columns + 8 corner/face 斗拱 brackets + 8 tall glowing lattice windows!
    const colR = st.rWall + 0.35;
    const colD = 0.95 - si * 0.08;
    const brScale = 0.95 - si * 0.08;
    for (let f = 0; f < sides; f++) {
      const a0 = angOff + (f / sides) * Math.PI * 2;
      const a1 = angOff + ((f + 1) / sides) * Math.PI * 2;
      const aMid = (a0 + a1) * 0.5;

      // Corner column & outward-pointing 斗拱
      const kx = cx + Math.cos(a0) * colR;
      const kz = cz + Math.sin(a0) * colR;
      addColumn(inst, kx, st.y0, kz, st.h - 1.2, colD, si === 0 ? 0.9 : 0.45);
      const outYawCorner = Math.atan2(Math.cos(a0), Math.sin(a0));
      inst.addTRS('dougong', kx, st.y0 + st.h - 2.6, kz, 0, outYawCorner, 0, brScale, brScale, brScale);

      // Mid-face 斗拱 bracket & tall glowing cold lattice window (shojiGlow)
      const faceDist = st.rWall * Math.cos(Math.PI / sides);
      const fx = cx + Math.cos(aMid) * (faceDist + 0.18);
      const fz = cz + Math.sin(aMid) * (faceDist + 0.18);
      const outYawFace = Math.atan2(Math.cos(aMid), Math.sin(aMid));
      inst.addTRS('dougong', fx, st.y0 + st.h - 2.6, fz, 0, outYawFace, 0, brScale * 0.9, brScale * 0.9, brScale * 0.9);

      const chordW = 2 * st.rWall * Math.sin(Math.PI / sides);
      const winW = chordW * 0.46;
      const winH = (st.isTop ? st.h * 0.58 : st.h * 0.52);
      const winY = st.y0 + (si > 0 ? 4.4 : 2.2) + winH * 0.5;
      const wg = new THREE.BoxGeometry(winW, winH, 0.35);
      batcher.add('shojiGlow', wg, { x: fx, y: winY, z: fz, ry: outYawFace }, { occluder: false });
      wg.dispose();
    }

    // Sweeping Curved Octagonal Upturned Eave Roof (addCurvedPolyRoof)
    const corners = addCurvedPolyRoof(batcher, inst, {
      cx, cz,
      sides,
      angleOffset: angOff,
      topRadius: st.rTop,
      eaveRadius: st.rEave,
      topY: st.roofTopY,
      eaveY: st.roofEaveY,
      sagExp: st.isTop ? 1.72 : 1.58,
      cornerLift: st.lift,
      cornerFlare: st.flare,
      thickness: 0.52,
      uSegs: 8, vSegs: st.isTop ? 12 : 8,
      hipHeight: 0.68 - si * 0.04,
      hipWidth: 0.38 - si * 0.02,
      tileSpacing: 1.55,
      beastCount: st.isTop ? 5 : 3,
      occluder: true,
    });
    for (const pos of corners) bellAnchors.push({ pos, scale: 0.95 - si * 0.06 });
  }

  // ---- MONUMENTAL BRONZE LUNAR PAGODA SPIRE (塔刹, y = 369 -> 386) ----------
  const spireBaseY = 369.0;
  // Carved lotus pedestal (覆盆 / 露盘) + central spire mast
  const basePts = [
    new THREE.Vector2(2.6, 0.0), new THREE.Vector2(2.2, 1.0),
    new THREE.Vector2(1.4, 2.2), new THREE.Vector2(0.55, 3.2),
    new THREE.Vector2(0.32, 15.8), new THREE.Vector2(0.0, 17.2),
  ];
  const mast = new THREE.LatheGeometry(basePts, 12);
  batcher.add('bronze', mast, { x: cx, y: spireBaseY, z: cz }, { occluder: false });
  mast.dispose();

  // 9 Heavenly Rings (九重相轮) ascending the spire
  for (let r = 0; r < 9; r++) {
    const ry = spireBaseY + 3.6 + r * 0.95;
    const rad = 1.55 - r * 0.11;
    const torus = new THREE.TorusGeometry(rad, 0.16, 8, 16);
    torus.rotateX(Math.PI / 2);
    batcher.add('bronze', torus, { x: cx, y: ry, z: cz }, { occluder: false });
    torus.dispose();
  }

  // Glowing Pale-Jade Lunar Orb Finial (月华宝珠) at summit (y = 385.5)
  const orb = new THREE.SphereGeometry(0.95, 14, 10);
  batcher.add('throneJade', orb, { x: cx, y: spireBaseY + 16.5, z: cz }, { occluder: false });
  orb.dispose();
}

// ============================================================================
//  5. PALACE COURTYARD PAVING & IMPERIAL WALKWAYS (flush at y = 240.06!)
// ============================================================================
export function buildCourtyardPaving(batcher, world) {
  const baseY = world.palace.baseY; // 240
  const topY = baseY + 0.06;        // 240.06 — matches @plaza flagstones seamlessly!

  // Expansive palace sanctuary pavement covering x ∈ [-248, +248], z ∈ [-630, -985]
  // Starts strictly at z = -630.0 (zero overlap or z-fighting with @plaza south of -630!)
  const courtD = 355;
  const courtCz = -630 - courtD * 0.5; // -807.5
  batcher.addBox('courtyard', 496, 1.06, courtD, 0, topY - 0.53, courtCz, {
    occluder: false, castShadow: false, receiveShadow: true,
  }, null, 0.045);

  // White-marble ceremonial axial walkway (御道) from Main Hall rear stair (z=-754) to Pagoda South stair (z=-844)
  batcher.addBox('marble', 18.0, 0.18, 96.0, 0, topY + 0.07, -798, {
    occluder: false, castShadow: false, receiveShadow: true,
  }, null, 0.10);
  // Subtle marble curb edges along rear axial walkway
  for (const sgn of [-1, 1]) {
    batcher.addBox('marbleShadow', 0.85, 0.28, 96.0, sgn * 9.4, topY + 0.12, -798, { occluder: false }, null, 0.18);
  }

  // Subtle marble framing paths connecting Main Hall E/W stairs to Side Halls
  for (const sgn of [-1, 1]) {
    batcher.addBox('marble', 30.0, 0.16, 12.0, sgn * 108, topY + 0.06, -690, {
      occluder: false, castShadow: false, receiveShadow: true,
    }, null, 0.10);
  }

  // Subtle octagonal ceremonial white-marble frame tightly hugging the Rear Pagoda podium
  // (dark slate courtyard surrounds it cleanly so the white marble 须弥座 podium pops!)
  const octRingOuter = makeExtrudedPoly(regularPolyXZ(8, 36.5, Math.PI / 8, 0, -880), topY, topY + 0.10, 0.10);
  batcher.add('marble', octRingOuter, null, { occluder: false, castShadow: false, receiveShadow: true });
  octRingOuter.dispose();
  const octRingInner = makeExtrudedPoly(regularPolyXZ(8, 32.5, Math.PI / 8, 0, -880), topY + 0.02, topY + 0.13, 0.12);
  batcher.add('courtyard', octRingInner, null, { occluder: false, castShadow: false, receiveShadow: true });
  octRingInner.dispose();
}
