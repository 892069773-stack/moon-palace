// Continuous sculpted basalt mountain massif + valley basin geometry.
// Uses a non-uniform stretched grid so vertices are super dense along the stair gorge
// & plateau rim (~4-6m spacing) and smoothly wider in outer mountain flanks (2 draw calls total).

import { getTerrainHeight } from './noise.js';

// Non-uniform 1D axis sampler concentrating vertices around hero zones
function buildAxis(segments, minVal, maxVal, warpFn) {
  const arr = new Float32Array(segments + 1);
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    arr[i] = warpFn(u, minVal, maxVal);
  }
  return arr;
}

function createDisplacedGrid(THREE, xs, zs, heightFn, skipCellFn = null) {
  const nx = xs.length;
  const nz = zs.length;
  const count = nx * nz;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  let p = 0, uv = 0;
  for (let iz = 0; iz < nz; iz++) {
    const z = zs[iz];
    for (let ix = 0; ix < nx; ix++) {
      const x = xs[ix];
      const y = heightFn(x, z);
      positions[p++] = x;
      positions[p++] = y;
      positions[p++] = z;
      uvs[uv++] = ix / (nx - 1);
      uvs[uv++] = iz / (nz - 1);
    }
  }

  const indexList = [];
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      if (skipCellFn && skipCellFn(xs[ix], xs[ix + 1], zs[iz], zs[iz + 1])) continue;
      const a = iz * nx + ix;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indexList.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indexList), 1));
  geo.computeVertexNormals();
  return geo;
}

export function createLandscapeMeshes(THREE, rockMat) {
  const group = new THREE.Group();
  group.name = 'landscape';

  // 1) Hero Mountain, Plateau, Cliff Escarpment & Near Valley Mesh (184x184 => 67k tris,
  //    gentler outer warp 2.10 so flanking peaks beside palace in plazaTele/moon stay razor-craggy!)
  const xsHero = buildAxis(184, -1350, 1350, (u) => {
    const s = u * 2 - 1;
    const sign = Math.sign(s);
    const a = Math.abs(s);
    return sign * (a * 420 + Math.pow(a, 2.10) * 930);
  });

  const zsHero = buildAxis(184, -1450, 1050, (u) => {
    const s = u * 2 - 1;
    const center = -180;
    const sign = Math.sign(s);
    const a = Math.abs(s);
    const span = s < 0 ? 1270 : 1230;
    return center + sign * (a * 460 + Math.pow(a, 2.05) * (span - 460));
  });

  const heroGeo = createDisplacedGrid(THREE, xsHero, zsHero, getTerrainHeight);
  const heroMesh = new THREE.Mesh(heroGeo, rockMat);
  heroMesh.name = 'mountainMassif';
  heroMesh.castShadow = true;
  heroMesh.receiveShadow = true;
  heroMesh.userData.occluder = true;
  heroMesh.userData.materialTag = 'stone';
  heroMesh.userData.patina = false; // already runs V3 real-scan triplanar PBR + hoarfrost strata
  group.add(heroMesh);

  // 2) Outer Basin Skirt Ring strictly inside farRange_0 (radius 1750 centered at z=-200)
  //    Smoothly plunges below y=-75m before reaching farRange_0 so ZERO distant terrain EVER pokes
  //    up behind farRange_0's dark ink-wash ridge (closes R5-P1-01 stairsMid horizon oval!), and
  //    physically cuts out all interior cells inside mountainMassif for zero hidden overdraw!
  const xsOuter = buildAxis(56, -1850, 1850, (u, a, b) => a + (b - a) * u);
  const zsOuter = buildAxis(56, -1950, 1550, (u, a, b) => a + (b - a) * u);
  const outerGeo = createDisplacedGrid(
    THREE,
    xsOuter,
    zsOuter,
    (x, z) => {
      const insideHero = Math.abs(x) < 1260 && z > -1360 && z < 980;
      let h = getTerrainHeight(x, z);
      if (insideHero) h -= 18.0;
      // Smoothly drop skirt below farRange_0 baseY (-50) as we approach farRange_0 radius (1750)
      const rFar = Math.hypot(x, z + 200);
      if (rFar > 1380) {
        const tDrop = Math.min(1, (rFar - 1380) / 300);
        const s = tDrop * tDrop * (3 - 2 * tDrop);
        h = h * (1 - s) + (-85.0) * s;
      }
      return h;
    },
    (x0, x1, z0, z1) => x0 > -1220 && x1 < 1220 && z0 > -1320 && z1 < 940
  );

  const outerMesh = new THREE.Mesh(outerGeo, rockMat);
  outerMesh.name = 'outerBasinTerrain';
  outerMesh.castShadow = false;
  outerMesh.receiveShadow = true;
  outerMesh.userData.materialTag = 'stone';
  outerMesh.userData.patina = false;
  group.add(outerMesh);

  return { group, heroMesh };
}
