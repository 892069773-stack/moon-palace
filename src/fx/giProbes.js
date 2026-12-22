// ============================================================================
//  src/fx/giProbes.js — V4 Boot-Computed 3D Voxel Irradiance Probe Volumes
//  Owner: @plaza  |  Wave A §3 / #155
//
//  Builds two deterministic RGBA8 RGBM (range = 4.0) THREE.Data3DTexture
//  volumes synchronously at boot (<120 ms on M4, 2.32 MiB total VRAM, ZERO
//  mipmaps, ZERO raycasting, ZERO scene traversal, ZERO hot-loop allocs):
//    1) City volume (晦城):        48 x 20 x (48*6=288)  [1.106 MB]
//       worldMin = (-420, 0, 115), worldMax = (420, 52, 760)
//    2) Palace/Plaza volume (广寒): 48 x 24 x (48*6=288)  [1.327 MB]
//       worldMin = (-260, 232, -1000), worldMax = (260, 330, -255)
//
//  Each voxel stores 6 directional indirect-diffuse irradiances (+X,-X,+Y,-Y,
//  +Z,-Z) packed as 6 contiguous Z segments (physicalZ = face * NZ + iz).
// ============================================================================
import * as THREE from 'three';

export const PROBE_RGBM_RANGE = 4.0;

const FOUR_PI = Math.PI * 4.0;
const INV_255 = 1.0 / 255.0;

// Shared direct-light / sky indirect bounce radiance constants (linear HDR, indirect-only!)
const SKY_BOUNCE_R = 0.004 * Math.PI;
const SKY_BOUNCE_G = 0.009 * Math.PI;
const SKY_BOUNCE_B = 0.025 * Math.PI;

const MOON_BOUNCE_R = 0.038;
const MOON_BOUNCE_G = 0.060;
const MOON_BOUNCE_B = 0.118;

// ---------------------------------------------------------------------------
// Deterministic AABB Occluders & Clustered Emitters
// Aligned strictly to src/config/world.js contracts (zero scene traversal!)
// ---------------------------------------------------------------------------
function buildCitySceneData() {
  // Each box: [minX, minY, minZ, maxX, maxY, maxZ, opacity0..1]
  const boxes = [];

  // 1) Continuous shrouded Main Avenue canopy roofs (y in [10.5, 15.5], x in [-18, 18])
  //    with 5 intentional open moonbeam apertures (around z = 212, 266, 336, 430, 530)
  //    so moonlight physically penetrates the probe grid at lethal moonbeam holes!
  const canopySpans = [
    [164, 206],
    [220, 258],
    [275, 328],
    [346, 420],
    [438, 520],
    [540, 725],
  ];
  for (const [z0, z1] of canopySpans) {
    boxes.push([-17.5, 10.5, z0, 17.5, 15.2, z1, 0.96]);
  }

  // 2) Dense shrouded residential & shopfront masonry quarters flanking Main Avenue
  //    (split by cross-streets at z = 244, 368, 492, 616 so alleys carry directional bounce!)
  const blockSpans = [
    [168, 236],
    [252, 360],
    [376, 484],
    [500, 608],
    [624, 738],
  ];
  for (const [z0, z1] of blockSpans) {
    // Inner shopfront rows framing Main Avenue (x = ±14..±58)
    boxes.push([-58, 0, z0, -14.5, 13.5, z1, 0.92]);
    boxes.push([ 14.5, 0, z0, 58, 13.5, z1, 0.92]);
    // Mid residential city blocks & shrouded alley canopies
    boxes.push([-195, 0, z0, -72, 13.0, z1, 0.85]);
    boxes.push([  72, 0, z0, 195, 13.0, z1, 0.85]);
    // Outer city wards
    boxes.push([-380, 0, z0, -212, 12.5, z1, 0.78]);
    boxes.push([ 212, 0, z0,  380, 12.5, z1, 0.78]);
  }

  // 3) North City Curtain Wall & Flanking Gatehouse Towers (opening at |x| <= 16)
  boxes.push([-405, 0, 148, -17, 17.0, 166, 1.0]);
  boxes.push([  17, 0, 148, 405, 17.0, 166, 1.0]);
  boxes.push([-38, 0, 144, -17, 27.0, 174, 1.0]);
  boxes.push([ 17, 0, 144,  38, 27.0, 174, 1.0]);

  // 4) East / West / South City Perimeter Walls & Tall Corner Pagodas
  boxes.push([-418, 0, 150, -396, 17.0, 755, 0.95]);
  boxes.push([ 396, 0, 150,  418, 17.0, 755, 0.95]);
  boxes.push([-410, 0, 738,  410, 17.0, 758, 0.95]);
  boxes.push([-145, 0, 310, -125, 34.0, 332, 0.90]);
  boxes.push([ 125, 0, 430,  145, 34.0, 452, 0.90]);

  // Clustered warm amber city emitters (strictly <= 24 total: 22 clusters)
  // Format: [x, y, z, r, g, b, power, radius]
  const emitters = [
    // 10 Main Avenue warm lantern clusters (casts rich warm lower-alley bounce!)
    [-10.5, 5.2, 185, 1.0, 0.34, 0.080, 560, 4.2],
    [ 10.5, 5.2, 200, 1.0, 0.34, 0.080, 560, 4.2],
    [-10.5, 5.2, 245, 1.0, 0.33, 0.078, 620, 4.5],
    [ 10.5, 5.2, 268, 1.0, 0.33, 0.078, 640, 4.5],
    [-10.5, 5.2, 305, 1.0, 0.32, 0.076, 620, 4.5],
    [ 10.5, 5.2, 340, 1.0, 0.32, 0.076, 580, 4.8],
    [-10.5, 5.2, 395, 1.0, 0.31, 0.074, 560, 5.0],
    [ 10.5, 5.2, 455, 1.0, 0.31, 0.074, 540, 5.2],
    [  0.0, 5.4, 540, 1.0, 0.31, 0.074, 620, 6.0],
    [  0.0, 5.4, 650, 1.0, 0.31, 0.074, 580, 6.5],
    // 12 Secondary side-lane & ward clusters (gives subtle warm pockets in hero/city views)
    [ -68, 4.8, 244, 1.0, 0.31, 0.075, 480, 6.0],
    [  68, 4.8, 244, 1.0, 0.31, 0.075, 480, 6.0],
    [ -68, 4.8, 368, 1.0, 0.31, 0.075, 480, 6.0],
    [  68, 4.8, 368, 1.0, 0.31, 0.075, 480, 6.0],
    [ -68, 4.8, 492, 1.0, 0.31, 0.075, 460, 6.5],
    [  68, 4.8, 492, 1.0, 0.31, 0.075, 460, 6.5],
    [-165, 4.8, 290, 1.0, 0.30, 0.072, 460, 7.0],
    [ 165, 4.8, 290, 1.0, 0.30, 0.072, 460, 7.0],
    [-165, 4.8, 490, 1.0, 0.30, 0.072, 440, 7.5],
    [ 165, 4.8, 490, 1.0, 0.30, 0.072, 440, 7.5],
    [-280, 4.8, 380, 1.0, 0.30, 0.072, 440, 8.0],
    [ 280, 4.8, 380, 1.0, 0.30, 0.072, 440, 8.0],
  ];

  return { boxes, emitters };
}

function buildPalaceSceneData() {
  const boxes = [];

  // 1) 3-tier white-marble 须弥座 podium (y = 240..256)
  boxes.push([-118, 238, -745, 118, 255.5, -632, 0.98]);

  // 2) Main Hall (广寒宫) walls (leaving interior hollow at x∈[-44,44], y∈[256,280], z∈[-710,-672]
  //    so Moon God sanctum receives soft warm bronze brazier + cool front portal bounce!)
  boxes.push([-62, 256, -720, -45, 286, -662, 0.96]); // West wall
  boxes.push([ 45, 256, -720,  62, 286, -662, 0.96]); // East wall
  boxes.push([-62, 256, -722,  62, 286, -708, 0.96]); // North rear wall
  // Overhanging double-eave tiled roof mass (starts at y=287 so 斗拱 brackets beneath receive
  // crisp upward marble terrace bounce while upper roof tiles stay cleanly occluded from above!)
  boxes.push([-74, 287, -730,  74, 318, -650, 0.98]);

  // 3) East & West Side Pavilions & Cloister Galleries
  boxes.push([-178, 244, -716, -104, 290, -644, 0.92]);
  boxes.push([ 104, 244, -716,  178, 290, -644, 0.92]);
  boxes.push([-208, 243, -674,  -68, 266, -650, 0.85]);
  boxes.push([  68, 243, -674,  208, 266, -650, 0.85]);

  // 4) Corner Watch Pavilions & Rear Palace Halls
  boxes.push([-238, 242, -682, -204, 284, -638, 0.90]);
  boxes.push([ 204, 242, -682,  238, 284, -638, 0.90]);
  boxes.push([ -95, 246, -910,   95, 296, -795, 0.92]);

  // 5) Ancient 月桂 Osmanthus Tree trunk & dense canopy mass (soft partial occlusion)
  boxes.push([  62, 240, -482,   92, 268, -448, 0.58]);

  // 8 Palace/Plaza indirect bounce emitters (<= 8 total!)
  // Format: [x, y, z, r, g, b, power, radius]
  const emitters = [
    // Moon Pool cool cyan-silver mirror bounce illuminating south plaza & flanking lanterns
    [  0.0, 241.5, -425.0, 0.34, 0.58, 0.96, 2200, 18.0],
    // Pale marble upper podium & fore-terrace upward bounce (lifts Palace 斗拱 & eave soffits!)
    [  0.0, 256.5, -650.0, 0.50, 0.70, 1.00, 4800, 18.0],
    // 4 Cold moon-fire plaza lantern row clusters
    [-46.0, 245.2, -395.0, 0.50, 0.78, 1.00, 1100, 10.0],
    [ 46.0, 245.2, -395.0, 0.50, 0.78, 1.00, 1100, 10.0],
    [-46.0, 245.2, -535.0, 0.50, 0.78, 1.00, 1100, 10.0],
    [ 46.0, 245.2, -535.0, 0.50, 0.78, 1.00, 1100, 10.0],
    // 2 Warm bronze brazier sanctum emitters inside Main Hall flanking the Moon God
    [-16.0, 261.5, -692.0, 0.96, 0.42, 0.14,  480,  4.0],
    [ 16.0, 261.5, -692.0, 0.96, 0.42, 0.14,  480,  4.0],
  ];

  return { boxes, emitters };
}

// ---------------------------------------------------------------------------
// Core Zero-Allocation Voxel Irradiance Volume Baker
// ---------------------------------------------------------------------------
function bakeProbeVolume(spec, moonDirX, moonDirY, moonDirZ) {
  const {
    name,
    nx, ny, nz,
    minX, minY, minZ,
    maxX, maxY, maxZ,
    rhoR, rhoG, rhoB,
    boxes,
    emitters,
  } = spec;

  const extX = maxX - minX;
  const extY = maxY - minY;
  const extZ = maxZ - minZ;
  const cellX = extX / nx;
  const cellY = extY / ny;
  const cellZ = extZ / nz;
  const invCellX = nx / extX;
  const invCellY = ny / extY;
  const invCellZ = nz / extZ;
  const minCell = Math.min(cellX, cellY, cellZ);

  // 1) Rasterize simplified AABBs into Uint8Array occupancy grid (0..255)
  const sliceXY = nx * ny;
  const occ = new Uint8Array(sliceXY * nz);
  for (let b = 0; b < boxes.length; b++) {
    const box = boxes[b];
    const x0 = Math.max(0, Math.floor((box[0] - minX) * invCellX));
    const y0 = Math.max(0, Math.floor((box[1] - minY) * invCellY));
    const z0 = Math.max(0, Math.floor((box[2] - minZ) * invCellZ));
    const x1 = Math.min(nx - 1, Math.floor((box[3] - minX) * invCellX));
    const y1 = Math.min(ny - 1, Math.floor((box[4] - minY) * invCellY));
    const z1 = Math.min(nz - 1, Math.floor((box[5] - minZ) * invCellZ));
    const opByte = Math.max(0, Math.min(255, Math.round(box[6] * 255)));

    for (let iz = z0; iz <= z1; iz++) {
      const zBase = iz * sliceXY;
      for (let iy = y0; iy <= y1; iy++) {
        const rowBase = zBase + iy * nx;
        for (let ix = x0; ix <= x1; ix++) {
          const idx = rowBase + ix;
          if (opByte > occ[idx]) occ[idx] = opByte;
        }
      }
    }
  }

  // 2) Flatten emitters into typed arrays & precompute 2 nearest emitters per (ix, iz) column!
  //    (Guarantees strictly <= 2 local emitter visibility rays per voxel -> <25ms boot!)
  const nEmit = emitters.length;
  const ex = new Float32Array(nEmit);
  const ey = new Float32Array(nEmit);
  const ez = new Float32Array(nEmit);
  const er = new Float32Array(nEmit);
  const eg = new Float32Array(nEmit);
  const eb = new Float32Array(nEmit);
  const epow = new Float32Array(nEmit);
  const erad2 = new Float32Array(nEmit);
  for (let i = 0; i < nEmit; i++) {
    const e = emitters[i];
    ex[i] = e[0]; ey[i] = e[1]; ez[i] = e[2];
    er[i] = e[3]; eg[i] = e[4]; eb[i] = e[5];
    epow[i] = e[6] / FOUR_PI;
    erad2[i] = e[7] * e[7];
  }

  const colEmit0 = new Int16Array(nx * nz);
  const colEmit1 = new Int16Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const pz = minZ + (iz + 0.5) * cellZ;
    const colRow = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      const px = minX + (ix + 0.5) * cellX;
      let best0 = -1, best1 = -1;
      let score0 = -1, score1 = -1;
      for (let e = 0; e < nEmit; e++) {
        const dx = ex[e] - px;
        const dz = ez[e] - pz;
        const sc = epow[e] / (dx * dx + dz * dz + erad2[e] + 16.0);
        if (sc > score0) {
          score1 = score0; best1 = best0;
          score0 = sc; best0 = e;
        } else if (sc > score1) {
          score1 = sc; best1 = e;
        }
      }
      colEmit0[colRow + ix] = best0;
      colEmit1[colRow + ix] = best1;
    }
  }

  // Fixed-step grid transmittance march V(a, b) = exp(-opticalDepth), zero allocations!
  const marchVisibility = (ax, ay, az, bx, by, bz) => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-4) return 1.0;

    let steps = Math.ceil((len / minCell) * 0.35);
    if (steps < 4) steps = 4;
    else if (steps > 12) steps = 12;

    const invSteps = 1.0 / steps;
    const stepMul = (len * invSteps) * 0.085 * INV_255;
    let optDepth = 0.0;

    // Start at j = 1 so a surface voxel never self-occludes its own exterior hemisphere
    for (let j = 1; j <= steps; j++) {
      const frac = j * invSteps;
      const qx = ax + dx * frac;
      const qy = ay + dy * frac;
      const qz = az + dz * frac;

      const cx = Math.floor((qx - minX) * invCellX);
      if (cx < 0 || cx >= nx) break;
      const cy = Math.floor((qy - minY) * invCellY);
      if (cy < 0 || cy >= ny) break;
      const cz = Math.floor((qz - minZ) * invCellZ);
      if (cz < 0 || cz >= nz) break;

      const o = occ[cz * sliceXY + cy * nx + cx];
      if (o > 0) {
        optDepth += o * stepMul;
        if (optDepth > 3.35) return 0.0; // exp(-3.35) < 0.035 early-out
      }
    }
    return Math.exp(-optDepth);
  };

  // Precomputed directional weights for moon ray across the 6 cardinal faces
  const mXP = moonDirX > 0 ? moonDirX : 0;
  const mXN = moonDirX < 0 ? -moonDirX : 0;
  const mYP = moonDirY > 0 ? moonDirY : 0;
  const mYN = moonDirY < 0 ? -moonDirY : 0;
  const mZP = moonDirZ > 0 ? moonDirZ : 0;
  const mZN = moonDirZ < 0 ? -moonDirZ : 0;

  // Allocate final packed 3D texture RGBA8 buffer: width=nx, height=ny, depth=nz*6
  const depth = nz * 6;
  const data = new Uint8Array(nx * ny * depth * 4);
  const faceStrideBytes = sliceXY * nz * 4;

  // Scratch 6-face accumulators (reused across all voxels, zero GC!)
  const accR = new Float32Array(6);
  const accG = new Float32Array(6);
  const accB = new Float32Array(6);

  for (let iz = 0; iz < nz; iz++) {
    const pz = minZ + (iz + 0.5) * cellZ;
    const zSliceOff = iz * sliceXY;
    const colRow = iz * nx;

    for (let iy = 0; iy < ny; iy++) {
      const py = minY + (iy + 0.5) * cellY;
      const yRowOff = zSliceOff + iy * nx;

      for (let ix = 0; ix < nx; ix++) {
        const px = minX + (ix + 0.5) * cellX;

        // 1) Indirect Moon bounce & Sky hemisphere bounce
        const vMoon = marchVisibility(
          px, py, pz,
          px + moonDirX * 240.0, py + moonDirY * 240.0, pz + moonDirZ * 240.0
        );
        const vSky = marchVisibility(px, py, pz, px, py + 180.0, pz);

        const mr = MOON_BOUNCE_R * vMoon;
        const mg = MOON_BOUNCE_G * vMoon;
        const mb = MOON_BOUNCE_B * vMoon;

        accR[0] = mr * mXP; accG[0] = mg * mXP; accB[0] = mb * mXP;
        accR[1] = mr * mXN; accG[1] = mg * mXN; accB[1] = mb * mXN;
        accR[2] = mr * mYP + SKY_BOUNCE_R * vSky;
        accG[2] = mg * mYP + SKY_BOUNCE_G * vSky;
        accB[2] = mb * mYP + SKY_BOUNCE_B * vSky;
        // Ground-reflected upward bounce onto downward-facing (-Y) eaves & 斗拱 soffits
        // Targeted boost inside Main Hall eave/dougong zone (y=256..296, z=-720..-640) only!
        const isPalaceVolume = name === 'GIProbe.Palace48x24x288';
        const inEaveBounceZone =
          isPalaceVolume &&
          py >= 256.0 && py <= 296.0 &&
          pz >= -720.0 && pz <= -640.0;
        const soffitBoost = inEaveBounceZone ? 1.75 : 1.0;
        const gBounce = (vMoon * 0.58 + vSky * 0.34) * soffitBoost;
        accR[3] = mr * mYN + MOON_BOUNCE_R * gBounce;
        accG[3] = mg * mYN + MOON_BOUNCE_G * gBounce;
        accB[3] = mb * mYN + MOON_BOUNCE_B * gBounce;
        accR[4] = mr * mZP; accG[4] = mg * mZP; accB[4] = mb * mZP;
        accR[5] = mr * mZN; accG[5] = mg * mZN; accB[5] = mb * mZN;

        // 2) Top-2 local clustered emitters for this column
        const colIdx = colRow + ix;
        for (let k = 0; k < 2; k++) {
          const ei = k === 0 ? colEmit0[colIdx] : colEmit1[colIdx];
          if (ei < 0) continue;
          const rx = ex[ei] - px;
          const ry = ey[ei] - py;
          const rz = ez[ei] - pz;
          const d2 = rx * rx + ry * ry + rz * rz;
          const atten = epow[ei] / (d2 + erad2[ei]);
          if (atten < 0.0025) continue;

          const vis = marchVisibility(px, py, pz, ex[ei], ey[ei], ez[ei]);
          if (vis <= 0.001) continue;

          const d = Math.sqrt(d2 + 1e-6);
          const lx = rx / d;
          const ly = ry / d;
          const lz = rz / d;
          const irrR = er[ei] * atten * vis;
          const irrG = eg[ei] * atten * vis;
          const irrB = eb[ei] * atten * vis;

          if (lx > 0) { accR[0] += irrR * lx; accG[0] += irrG * lx; accB[0] += irrB * lx; }
          else if (lx < 0) { accR[1] -= irrR * lx; accG[1] -= irrG * lx; accB[1] -= irrB * lx; }
          if (ly > 0) { accR[2] += irrR * ly; accG[2] += irrG * ly; accB[2] += irrB * ly; }
          else if (ly < 0) { accR[3] -= irrR * ly; accG[3] -= irrG * ly; accB[3] -= irrB * ly; }
          if (lz > 0) { accR[4] += irrR * lz; accG[4] += irrG * lz; accB[4] += irrB * lz; }
          else if (lz < 0) { accR[5] -= irrR * lz; accG[5] -= irrG * lz; accB[5] -= irrB * lz; }
        }

        // 3) Multiply by zone bounce albedo rho & encode RGBM (range = 4.0) into 6 Z-segments
        const voxelByteOff = (yRowOff + ix) * 4;
        for (let f = 0; f < 6; f++) {
          const rLin = accR[f] * rhoR;
          const gLin = accG[f] * rhoG;
          const bLin = accB[f] * rhoB;

          const maxC = Math.max(rLin, gLin, bLin);
          let mByte = Math.ceil((maxC / PROBE_RGBM_RANGE) * 255.0);
          if (mByte < 1) mByte = 1;
          else if (mByte > 255) mByte = 255;

          const scale = 255.0 / ((mByte * INV_255) * PROBE_RGBM_RANGE);
          let rb = Math.round(rLin * scale);
          let gb = Math.round(gLin * scale);
          let bb = Math.round(bLin * scale);
          if (rb > 255) rb = 255;
          if (gb > 255) gb = 255;
          if (bb > 255) bb = 255;

          const dst = f * faceStrideBytes + voxelByteOff;
          data[dst]     = rb;
          data[dst + 1] = gb;
          data[dst + 2] = bb;
          data[dst + 3] = mByte;
        }
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, nx, ny, depth);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.unpackAlignment = 1;
  tex.name = name;
  tex.needsUpdate = true;

  return {
    texture: tex,
    min: new THREE.Vector3(minX, minY, minZ),
    max: new THREE.Vector3(maxX, maxY, maxZ),
    invExtent: new THREE.Vector3(1.0 / extX, 1.0 / extY, 1.0 / extZ),
    grid: [nx, ny, nz],
    nz,
    byteLength: data.byteLength,
  };
}

let _cachedVolumes = null;

/**
 * Synchronously builds (and caches) both 3D voxel irradiance probe volumes:
 *   - City (晦城):        48 × 20 × 288 RGBA8 RGBM (1.106 MiB)
 *   - Palace/Plaza (广寒): 48 × 24 × 288 RGBA8 RGBM (1.327 MiB)
 * Combined GPU storage: 2,433,024 bytes = 2.32 MiB (zero mipmaps).
 */
export function buildMoonPalaceProbeVolumes(ctx = null) {
  if (_cachedVolumes) return _cachedVolumes;

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mDir = ctx?.world?.moon?.dir || ctx?.moonDir;
  let mx = -0.426, my = 0.669, mz = -0.609;
  if (mDir) {
    const len = Math.hypot(mDir.x, mDir.y, mDir.z) || 1;
    mx = mDir.x / len; my = mDir.y / len; mz = mDir.z / len;
  }

  const cityData = buildCitySceneData();
  const palaceData = buildPalaceSceneData();

  const city = bakeProbeVolume(
    {
      name: 'GIProbe.City48x20x288',
      nx: 48, ny: 20, nz: 48,
      minX: -420, minY: 0, minZ: 115,
      maxX:  420, maxY: 52, maxZ: 760,
      rhoR: 0.28, rhoG: 0.31, rhoB: 0.36,
      boxes: cityData.boxes,
      emitters: cityData.emitters,
    },
    mx, my, mz
  );

  const palace = bakeProbeVolume(
    {
      name: 'GIProbe.Palace48x24x288',
      nx: 48, ny: 24, nz: 48,
      minX: -260, minY: 232, minZ: -1000,
      maxX:  260, maxY: 330, maxZ: -255,
      rhoR: 0.42, rhoG: 0.48, rhoB: 0.60,
      boxes: palaceData.boxes,
      emitters: palaceData.emitters,
    },
    mx, my, mz
  );

  const bootMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const vramBytes = city.byteLength + palace.byteLength;

  const disposeListeners = new Set();
  let disposed = false;

  _cachedVolumes = {
    city,
    palace,
    rgbmRange: PROBE_RGBM_RANGE,
    bootMs: Math.round(bootMs * 100) / 100,
    vramBytes,
    vramMiB: Math.round((vramBytes / (1024 * 1024)) * 1000) / 1000,
    onDispose(fn) {
      if (typeof fn !== 'function') return () => {};
      if (disposed) {
        fn();
        return () => {};
      }
      disposeListeners.add(fn);
      return () => { disposeListeners.delete(fn); };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      // Unbind all consumer uniform refs (e.g. patina.js) BEFORE destroying GPU Data3DTextures
      for (const fn of disposeListeners) {
        try { fn(); } catch { /* ignore listener errors during teardown */ }
      }
      disposeListeners.clear();
      city.texture.dispose();
      palace.texture.dispose();
      _cachedVolumes = null;
      if (typeof window !== 'undefined' && window.__giProbes) {
        window.__giProbes = null;
      }
    },
  };

  if (typeof window !== 'undefined') {
    window.__giProbes = {
      bootMs: _cachedVolumes.bootMs,
      vramBytes,
      vramMiB: _cachedVolumes.vramMiB,
      cityGrid: city.grid,
      palaceGrid: palace.grid,
    };
  }

  return _cachedVolumes;
}
