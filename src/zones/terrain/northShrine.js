// Sacred North Peak Terraces & Lone Mountain Shrine / Ancient Lunar Stele Silhouette (z < -1020).
// Crowns the terraced sacred peak behind 广寒宫 (summit x=185, z=-1235, y=396m) so the northern
// horizon in ?view=overview, ?view=hero, and ?view=plaza rises with poetic Tang sanctuary depth!
// Only 2 draw calls total (weathered granite stonework + glazed dark curved shrine roof), 0 PointLights.

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTerrainHeight } from './noise.js';

function pushGeo(arr, geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  g.computeVertexNormals();
  arr.push(g);
}

// Build a curved Tang upturned hip-gable pavilion roof (four concave swept eaves + ridge finial)
function buildCurvedShrineRoof(THREE, halfW, halfD, baseY, peakH) {
  const parts = [];
  const segU = 10, segV = 8;

  // Build 4 concave curved roof slopes meeting at a short top ridge
  const ridgeHalf = halfW * 0.28;
  const buildSlope = (p00, p10, p01, p11) => {
    const positions = [];
    const indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = eave, 1 = ridge
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const b0 = p00.clone().lerp(p10, u);
        const t0 = p01.clone().lerp(p11, u);
        const p = b0.lerp(t0, v);
        // Classic concave Tang roof curve (举折) + upturned eave corners (翼角)
        const sag = -Math.sin(v * Math.PI) * peakH * 0.18;
        const cornerLift = Math.pow(Math.abs(u * 2 - 1), 2.4) * (1 - v) * 2.2;
        p.y += sag + cornerLift;
        positions.push(p.x, p.y, p.z);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    pushGeo(parts, geo);
    geo.dispose();
  };

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const y0 = baseY, y1 = baseY + peakH;
  const sw = V(-halfW, y0, halfD), se = V(halfW, y0, halfD);
  const nw = V(-halfW, y0, -halfD), ne = V(halfW, y0, -halfD);
  const rw = V(-ridgeHalf, y1, 0), re = V(ridgeHalf, y1, 0);

  buildSlope(sw, se, rw, re); // south slope
  buildSlope(ne, nw, re, rw); // north slope
  buildSlope(se, ne, re, re); // east hip
  buildSlope(nw, sw, rw, rw); // west hip

  // Ridge beam + upturned finials + spire orb
  const ridge = new THREE.BoxGeometry(ridgeHalf * 2.1, 0.75, 0.75);
  ridge.translate(0, y1 + 0.3, 0);
  pushGeo(parts, ridge);

  const spire = new THREE.ConeGeometry(0.45, 3.2, 6);
  spire.translate(0, y1 + 2.0, 0);
  pushGeo(parts, spire);

  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged;
}

export function createNorthPeakShrine(THREE, assets = null) {
  const group = new THREE.Group();
  group.name = 'northPeakShrine';

  const SX = 185;
  const SZ = -1235;
  const SY = getTerrainHeight(SX, SZ); // ≈ 396.0 m

  // V2 sculpted Blender 孤月亭 + 古月碑 GLB via ctx.assets (with procedural fallback!)
  const v2Shrine = assets?.clone?.('env/north_shrine', {
    name: 'northPeakShrineGLB',
    castShadow: false,
    receiveShadow: true,
    materialTag: 'stone',
    normalScale: 1.15,
    aoMapIntensity: 1.2,
    envMapIntensity: 0.72,
  });
  if (v2Shrine) {
    v2Shrine.position.set(SX, SY, SZ);
    group.add(v2Shrine);
    return { group };
  }

  const stoneParts = [];
  const roofParts = [];

  // 1) Summit 2-tier Stone Platform deeply rooted into the mountain peak (ZERO floating terrace boxes
  //    sticking out of the lower slope — closes R5-P1-02 bright polygonal cutout in ?view=palace!)
  const plat1 = new THREE.CylinderGeometry(15.5, 22.0, 14.0, 8);
  plat1.rotateY(Math.PI / 8);
  plat1.translate(SX, SY - 3.0, SZ);
  pushGeo(stoneParts, plat1);

  const plat2 = new THREE.CylinderGeometry(11.8, 13.4, 2.4, 8);
  plat2.rotateY(Math.PI / 8);
  plat2.translate(SX, SY + 4.8, SZ);
  pushGeo(stoneParts, plat2);

  // 3) Lone Ancient Mountain Shrine Pavilion (孤月亭) — 4 stout stone pillars + double curved roof
  const baseTop = SY + 5.9;
  const colPositions = [
    [-4.2, -3.4], [4.2, -3.4], [-4.2, 3.4], [4.2, 3.4],
  ];
  for (const [cx, cz] of colPositions) {
    const col = new THREE.CylinderGeometry(0.46, 0.56, 8.6, 8);
    col.translate(SX + cx, baseTop + 4.3, SZ + cz);
    pushGeo(stoneParts, col);
  }

  // Carved stone altar slab + inner silhouette tablet inside pavilion
  const altar = new THREE.BoxGeometry(4.2, 2.6, 2.4);
  altar.translate(SX, baseTop + 1.3, SZ);
  pushGeo(stoneParts, altar);

  const innerTablet = new THREE.BoxGeometry(1.8, 5.6, 0.55);
  innerTablet.translate(SX, baseTop + 4.8, SZ - 0.2);
  pushGeo(stoneParts, innerTablet);

  // Lower & upper curved sweeping Tang eaves for an iconic mountain-crest silhouette!
  const lowerRoof = buildCurvedShrineRoof(THREE, 8.8, 7.6, baseTop + 8.0, 4.4);
  lowerRoof.translate(SX, 0, SZ);
  roofParts.push(lowerRoof);

  const upperRoof = buildCurvedShrineRoof(THREE, 6.2, 5.2, baseTop + 11.4, 5.0);
  upperRoof.translate(SX, 0, SZ);
  roofParts.push(upperRoof);

  // 4) Towering Lone Carved Moon Stele (古月碑) standing prominently beside the shrine on the ridge brow
  const stX = SX - 18.5;
  const stZ = SZ + 12.0;
  const stY = getTerrainHeight(stX, stZ);

  const steleBase = new THREE.BoxGeometry(5.6, 2.6, 4.0);
  steleBase.rotateY(0.28);
  steleBase.translate(stX, stY + 0.8, stZ);
  pushGeo(stoneParts, steleBase);

  const steleBody = new THREE.BoxGeometry(3.4, 14.5, 1.35);
  steleBody.rotateY(0.28);
  steleBody.translate(stX, stY + 9.0, stZ);
  pushGeo(stoneParts, steleBody);

  // Carved arched dragon-cap crown atop the stele
  const steleCap = new THREE.CylinderGeometry(2.1, 2.2, 1.7, 8);
  steleCap.rotateZ(Math.PI * 0.5);
  steleCap.rotateY(0.28);
  steleCap.scale(1.0, 0.85, 0.72);
  steleCap.translate(stX, stY + 16.5, stZ);
  pushGeo(stoneParts, steleCap);

  const stoneGeo = mergeGeometries(stoneParts, false);
  const roofGeo = mergeGeometries(roofParts, false);
  stoneParts.forEach((g) => g.dispose());
  roofParts.forEach((g) => g.dispose());
  stoneGeo.computeBoundingSphere();
  roofGeo.computeBoundingSphere();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7b8598,
    roughness: 0.86,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x1a2234,
    roughness: 0.44,
    metalness: 0.12,
  });

  const stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
  stoneMesh.name = 'northShrineStonework';
  stoneMesh.castShadow = false;
  stoneMesh.receiveShadow = true;
  stoneMesh.userData.materialTag = 'stone';

  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.name = 'northShrineRoof';
  roofMesh.castShadow = false;
  roofMesh.receiveShadow = true;
  roofMesh.userData.materialTag = 'roof';

  group.add(stoneMesh, roofMesh);
  return { group };
}
