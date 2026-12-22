// ============================================================================
//  src/zones/plaza/microDetail.js — V3 Centimeter-Scale Moon Plaza Micro-Detail
//  Owner: @plaza  |  <= 3 InstancedMesh draws, castShadow=false, distance-culled:
//    1) Frosted marble & granite spall chips tucked tight into the Moon Pool
//       coping curb seam and around the 28 lantern plinth bases.
//    2) Fallen silver-gold osmanthus twigs & blossom clusters (vertex-colored
//       dark wood + pale petals) nestled around the ancient 月桂 tree roots.
//    3) Bronze censer incense-ash drifts & weathered stone chips around the
//       博山大鼎 octagonal dais & south arrival piers.
// ============================================================================
import * as THREE from 'three';
import { createRng, safeMerge } from './textures.js';
import { PLAZA_TOP_Y } from './ground.js';
import { POOL_BOUNDS } from './pool.js';
import { TREE_POS } from './tree.js';
import { BURNER_POS } from './props.js';

function paintVertexColor(geo, hex) {
  const col = new THREE.Color(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function createCurbStoneChipCluster() {
  // 3 low-profile bevelled stone spall chips & frost-rimmed granite crumbs (NO disc base, NO spikes!)
  const parts = [];
  const specs = [
    [0.0, 0.0, 0.095, 1.45, 0.28, 1.05, 0.3],
    [0.13, 0.06, 0.062, 1.30, 0.24, 0.90, 1.4],
    [-0.09, 0.08, 0.048, 1.15, 0.26, 0.85, 2.5],
  ];
  for (const [ox, oz, r, sx, sy, sz, rot] of specs) {
    const g = new THREE.DodecahedronGeometry(r, 0);
    g.scale(sx, sy, sz);
    g.rotateY(rot);
    g.translate(ox, r * sy * 0.55, oz);
    parts.push(g);
  }
  const merged = safeMerge(parts);
  merged.computeVertexNormals();
  return merged;
}

function createFallenTwigGeometry() {
  const parts = [];
  // Slender gnarled dark-bark osmanthus twig + forked micro-sprig
  const stem = new THREE.CylinderGeometry(0.011, 0.018, 0.54, 5);
  stem.rotateZ(Math.PI * 0.49);
  stem.translate(0, 0.016, 0);
  parts.push(paintVertexColor(stem, 0x423d48));

  const fork = new THREE.CylinderGeometry(0.008, 0.012, 0.24, 4);
  fork.rotateZ(Math.PI * 0.48);
  fork.rotateY(0.68);
  fork.translate(0.11, 0.018, 0.08);
  parts.push(paintVertexColor(fork, 0x4b4552));

  // Delicate tiny fallen osmanthus blossom clusters in pale silver-gold
  for (const [bx, bz, r] of [[0.22, 0.02, 0.040], [0.17, 0.14, 0.034], [-0.12, -0.04, 0.030], [0.04, -0.06, 0.026]]) {
    const tuft = new THREE.DodecahedronGeometry(r, 0);
    tuft.scale(1.25, 0.38, 1.10);
    tuft.translate(bx, 0.020, bz);
    parts.push(paintVertexColor(tuft, 0xd8dfe8));
  }
  return safeMerge(parts);
}

function createAshChipGeometry() {
  // Low irregular weathered stone chip / wind-swept incense ash mound
  const g = new THREE.DodecahedronGeometry(0.11, 0);
  g.scale(1.65, 0.24, 1.30);
  g.translate(0, 0.014, 0);
  g.computeVertexNormals();
  return g;
}

export function buildPlazaMicroDetail(ctx) {
  const { world } = ctx;
  const P = world.plaza;
  const rng = createRng(90421);

  const group = new THREE.Group();
  group.name = 'plaza-v3-microdetail';
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  // -------------------------------------------------------------------------
  // 1. Frosted Marble & Granite Spall Chips (tucked tight along Pool Curb & Lantern Plinths)
  // -------------------------------------------------------------------------
  const chipCurbMatrices = [];
  const chipCurbColors = [];

  // Tucked tight against the Moon Pool outer coping curb apron (0.10..0.55 m from curb edge!)
  for (let i = 0; i < 64; i++) {
    const edge = i % 4;
    let x = 0, z = 0;
    if (edge === 0) {
      x = (rng() - 0.5) * 32.0;
      z = POOL_BOUNDS.zSouth + 1.55 + rng() * 0.55;
    } else if (edge === 1) {
      x = (rng() - 0.5) * 32.0;
      z = POOL_BOUNDS.zNorth - 1.55 - rng() * 0.55;
    } else if (edge === 2) {
      x = -POOL_BOUNDS.halfW - 1.55 - rng() * 0.55;
      z = POOL_BOUNDS.zNorth + 2.0 + rng() * (POOL_BOUNDS.zSouth - POOL_BOUNDS.zNorth - 4.0);
    } else {
      x = POOL_BOUNDS.halfW + 1.55 + rng() * 0.55;
      z = POOL_BOUNDS.zNorth + 2.0 + rng() * (POOL_BOUNDS.zSouth - POOL_BOUNDS.zNorth - 4.0);
    }
    dummy.position.set(x, PLAZA_TOP_Y + 0.028, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const s = 0.65 + rng() * 0.85;
    dummy.scale.set(s * (0.85 + rng() * 0.35), 0.70 + rng() * 0.45, s * (0.85 + rng() * 0.35));
    dummy.updateMatrix();
    chipCurbMatrices.push(dummy.matrix.clone());
    cTmp.setHSL(0.60 + (rng() - 0.5) * 0.02, 0.12, 0.50 + rng() * 0.16);
    chipCurbColors.push(cTmp.clone());
  }

  // Tucked right against all 28 lantern plinth stone bases (3 micro chip clusters per lantern)
  for (const lx of P.lanternRowsX) {
    for (let lz = P.lanternFirstZ; lz >= P.lanternLastZ; lz -= P.lanternSpacing) {
      for (let k = 0; k < 3; k++) {
        const a = rng() * Math.PI * 2;
        const r = 1.48 + rng() * 0.65;
        dummy.position.set(lx + Math.cos(a) * r, PLAZA_TOP_Y + 0.004, lz + Math.sin(a) * r);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        const s = 0.55 + rng() * 0.80;
        dummy.scale.set(s, 0.65 + rng() * 0.45, s);
        dummy.updateMatrix();
        chipCurbMatrices.push(dummy.matrix.clone());
        cTmp.setHSL(0.60 + (rng() - 0.5) * 0.02, 0.11, 0.46 + rng() * 0.18);
        chipCurbColors.push(cTmp.clone());
      }
    }
  }

  const curbChipMat = new THREE.MeshStandardMaterial({
    color: 0xa4b0c4,
    roughness: 0.54,
    metalness: 0.04,
    envMapIntensity: 0.52,
  });
  curbChipMat.userData = { patina: 'granite' };

  const curbChipIM = new THREE.InstancedMesh(createCurbStoneChipCluster(), curbChipMat, chipCurbMatrices.length);
  curbChipIM.name = 'plaza_micro_curb_chips';
  curbChipIM.castShadow = false;
  curbChipIM.receiveShadow = true;
  chipCurbMatrices.forEach((m, i) => {
    curbChipIM.setMatrixAt(i, m);
    curbChipIM.setColorAt(i, chipCurbColors[i]);
  });
  curbChipIM.instanceMatrix.needsUpdate = true;
  if (curbChipIM.instanceColor) curbChipIM.instanceColor.needsUpdate = true;
  curbChipIM.computeBoundingBox();
  curbChipIM.computeBoundingSphere();

  // -------------------------------------------------------------------------
  // 2. Fallen Silver-Gold Osmanthus Twigs & Blossom Clusters around 月桂 Tree
  // -------------------------------------------------------------------------
  const TWIG_COUNT = 96;
  const twigMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: 0x5c708a,
    emissiveIntensity: 0.14,
    roughness: 0.72,
    metalness: 0.02,
  });
  twigMat.userData = { skipPatina: true };

  const twigIM = new THREE.InstancedMesh(createFallenTwigGeometry(), twigMat, TWIG_COUNT);
  twigIM.name = 'plaza_micro_osmanthus_twigs';
  twigIM.castShadow = false;
  twigIM.receiveShadow = true;
  for (let i = 0; i < TWIG_COUNT; i++) {
    const a = rng() * Math.PI * 2;
    const r = 7.4 + Math.pow(rng(), 0.72) * 14.5;
    const tx = TREE_POS.x + Math.cos(a) * r - 1.5;
    const tz = TREE_POS.z + Math.sin(a) * r + 0.5;
    dummy.position.set(tx, PLAZA_TOP_Y + 0.008, tz);
    dummy.rotation.set((rng() - 0.5) * 0.10, rng() * Math.PI * 2, (rng() - 0.5) * 0.10);
    const s = 0.72 + rng() * 0.90;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    twigIM.setMatrixAt(i, dummy.matrix);
    cTmp.setHSL(0.11 + rng() * 0.04, 0.08 + rng() * 0.10, 0.76 + rng() * 0.16);
    twigIM.setColorAt(i, cTmp);
  }
  twigIM.instanceMatrix.needsUpdate = true;
  if (twigIM.instanceColor) twigIM.instanceColor.needsUpdate = true;
  twigIM.computeBoundingBox();
  twigIM.computeBoundingSphere();

  // -------------------------------------------------------------------------
  // 3. Censer Incense Ash Drifts & Weathered Stone Chips (Burner Dais + Piers)
  // -------------------------------------------------------------------------
  const chipMatrices = [];
  const chipColors = [];

  // Pale incense ash drifts leeward (east) & around the bronze burner dais
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2;
    const isEastDrift = i < 28;
    const r = isEastDrift ? (5.2 + rng() * 4.5) : (4.85 + rng() * 2.2);
    const cx = BURNER_POS.x + (isEastDrift ? Math.abs(Math.cos(a)) * r : Math.cos(a) * r);
    const cz = BURNER_POS.z + Math.sin(a) * r;
    dummy.position.set(cx, PLAZA_TOP_Y + 0.022, cz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const s = isEastDrift ? (1.0 + rng() * 1.2) : (0.60 + rng() * 0.80);
    dummy.scale.set(s * 1.35, 0.25 + rng() * 0.22, s);
    dummy.updateMatrix();
    chipMatrices.push(dummy.matrix.clone());
    cTmp.setHSL(0.60, 0.07, 0.48 + rng() * 0.16);
    chipColors.push(cTmp.clone());
  }

  // Spalled weathered marble & granite chips flanking the south arrival piers
  const pierAnchors = [[-33.6, -301.8], [33.6, -301.8], [-46, -335], [46, -335]];
  for (const [ax, az] of pierAnchors) {
    for (let k = 0; k < 12; k++) {
      const a = rng() * Math.PI * 2;
      const r = 0.90 + rng() * 1.65;
      dummy.position.set(ax + Math.cos(a) * r, PLAZA_TOP_Y + 0.008, az + Math.sin(a) * r);
      dummy.rotation.set(rng() * 0.3, rng() * Math.PI * 2, rng() * 0.3);
      const s = 0.40 + rng() * 0.72;
      dummy.scale.set(s, s * (0.48 + rng() * 0.42), s);
      dummy.updateMatrix();
      chipMatrices.push(dummy.matrix.clone());
      cTmp.setHSL(0.60, 0.09, 0.40 + rng() * 0.20);
      chipColors.push(cTmp.clone());
    }
  }

  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x9da9bc,
    roughness: 0.86,
    metalness: 0.02,
  });
  chipMat.userData = { skipPatina: true };

  const chipIM = new THREE.InstancedMesh(createAshChipGeometry(), chipMat, chipMatrices.length);
  chipIM.name = 'plaza_micro_ash_chips';
  chipIM.castShadow = false;
  chipIM.receiveShadow = true;
  chipMatrices.forEach((m, i) => {
    chipIM.setMatrixAt(i, m);
    chipIM.setColorAt(i, chipColors[i]);
  });
  chipIM.instanceMatrix.needsUpdate = true;
  if (chipIM.instanceColor) chipIM.instanceColor.needsUpdate = true;
  chipIM.computeBoundingBox();
  chipIM.computeBoundingSphere();

  group.add(curbChipIM, twigIM, chipIM);

  // Distance & steep-up LOD: zero cost outside the plaza plateau!
  const _camDir = new THREE.Vector3();
  let lastHidden = null;
  function updateLOD(camera) {
    if (!camera) return;
    camera.getWorldDirection(_camDir);
    const hide = (camera.position.y < 190 && camera.position.z > -100)
      || camera.position.z > 200
      || (_camDir.y > 0.30 && camera.position.y < 252);
    if (hide === lastHidden) return;
    lastHidden = hide;
    group.visible = !hide;
  }

  return { group, updateLOD };
}
