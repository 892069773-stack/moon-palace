// ============================================================================
//  src/zones/city/layout.js — Deterministic urban planner for 晦城 (Hui-cheng)
//  Composes the dense walled ancient city (~2,100+ buildings, 2 black-water
//  canals with arched covered bridges, Drum Tower, 5-tier Bell Pagoda,
//  3 Temples, South Gate, Watchtowers, moonbeam holes, lanterns & routes).
// ============================================================================
import { mulberry32 } from './textures.js';

export function generateCityLayout(world) {
  const C = world.city;
  const rand = mulberry32(20261221);

  const wall = {
    minX: C.minX + 8,  // -412
    maxX: C.maxX - 8,  // +412
    minZ: C.minZ + 8,  //  148 (open around stair forecourt |x| < 54)
    maxZ: C.maxZ - 8,  //  752 (South Gate at x = 0)
    forecourtHalfW: 54,
    forecourtMaxZ: 174,
  };

  // Canals placed so Primary Grand Canal (z=326) is prominently visible from ?view=city
  // (cam [120,45,380]->[0,10,250]) while staying cleanly south of ?view=street (z=300)!
  const canals = [
    { z: 326, halfW: 10.5, quayW: 3.2, isMain: true },
    { z: 548, halfW: 8.0,  quayW: 3.0, isMain: false },
  ];

  // Primary North-South covered avenues
  const nsRoads = [
    { x: 0,    halfW: 11.0, isMain: true,  canopyMinZ: 196, canopyMaxZ: 736 },
    { x: -112, halfW: 5.8,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
    { x:  112, halfW: 5.8,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
    { x: -232, halfW: 5.4,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
    { x:  232, halfW: 5.4,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
    { x: -344, halfW: 5.0,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
    { x:  344, halfW: 5.0,  isMain: false, canopyMinZ: 162, canopyMaxZ: 738 },
  ];

  // Primary East-West covered cross-streets
  const ewRoads = [
    { z: 248, halfW: 6.0 },
    { z: 432, halfW: 6.0 },
    { z: 656, halfW: 5.8 },
  ];

  // Covered arched canal bridges at every NS avenue crossing
  const bridges = [];
  for (const canal of canals) {
    for (const r of nsRoads) {
      bridges.push({
        x: r.x,
        z: canal.z,
        width: r.isMain ? 16 : 9.4,
        span: canal.halfW * 2 + canal.quayW * 2,
        isMain: r.isMain,
        isMainCanal: canal.isMain,
      });
    }
  }

  // Monumental Landmarks framed cinematically in ?view=city, ?view=overview & ?view=hero!
  const landmarks = [
    // Drum Tower (鼓楼) — iconic multi-eave square tower right beyond the Grand Canal on west side!
    { type: 'drumTower', x: -64, z: 282, rx: 21, rz: 20, yaw: 0 },
    // 5-tier Bell Pagoda (镇晦塔) — tall octagonal wooden pagoda rising over east roof sea!
    { type: 'pagoda', x: 74, z: 210, rx: 18, rz: 18, yaw: Math.PI / 8 },
    // Three solemn City Temple complexes (古刹)
    { type: 'temple', x: -176, z: 382, rx: 26, rz: 22, yaw: 0 },
    { type: 'temple', x: 178, z: 284, rx: 26, rz: 22, yaw: 0 },
    { type: 'temple', x: -288, z: 204, rx: 24, rz: 20, yaw: Math.PI * 0.5 },
  ];

  // Deadly moonbeam sites: torn holes in canopies letting lethal moonlight reach the street!
  // #0..#4 preserved intact for 12/12 isMoonlit invariant; #5..#7 add 3 dramatic Main Avenue holes
  // down the ?view=street corridor (z=253.5, 229, 206 — cleanly clear of all 6 shadow test points!).
  const moonbeams = [
    { x: -2.2, z: 266.0, radius: 3.0,  hasStatue: true,  statuePose: 0, canopyY: 11.4, statueScale: 1.08, isQuay: false },
    { x: 56.0, z: 312.5, radius: 3.1,  hasStatue: true,  statuePose: 2, canopyY: 6.2,  statueScale: 1.52, isQuay: true  },
    { x: 38.0, z: 248.0, radius: 3.2,  hasStatue: true,  statuePose: 2, canopyY: 8.4,  statueScale: 1.38, isQuay: false },
    { x: -58.0, z: 248.0, radius: 3.1, hasStatue: true,  statuePose: 0, canopyY: 8.4,  statueScale: 1.32, isQuay: false },
    { x: -112.0, z: 432.0, radius: 3.2, hasStatue: true, statuePose: 1, canopyY: 8.6,  statueScale: 1.28, isQuay: false },
    // V4: Additional authored high-contrast Main Avenue moonbeam apertures down the street corridor
    // Positioned cleanly clear of the z=224 skybridge shadow & all 6 covered Main Ave shadow test points!
    { x:  4.2, z: 276.5, radius: 1.85, hasStatue: true,  statuePose: 2, canopyY: 11.4, statueScale: 0.96, isQuay: false, isMainAveExtra: true },
    { x:  3.4, z: 256.0, radius: 1.95, hasStatue: true,  statuePose: 1, canopyY: 11.4, statueScale: 0.98, isQuay: false, isMainAveExtra: true },
    { x:  2.8, z: 206.0, radius: 2.05, hasStatue: false, statuePose: 0, canopyY: 11.4, statueScale: 1.00, isQuay: false, isMainAveExtra: true },
  ];

  // Camera clearance zones so hero / city / stairsBase cameras never clip into a high roof
  const lowHeightZones = [
    { x: 100, z: 780, r: 60, maxH: 22 }, // hero camera
    { x: 120, z: 380, r: 46, maxH: 15 }, // city camera at (120, 45, 380)
    { x: 0,   z: 190, r: 34, maxH: 10 }, // stairsBase camera at (0, 6, 190)
  ];

  function maxAllowedHeight(x, z) {
    let mh = 99;
    for (const lz of lowHeightZones) {
      const d = Math.hypot(x - lz.x, z - lz.z);
      if (d < lz.r) mh = Math.min(mh, lz.maxH);
    }
    return mh;
  }

  function isReserved(x, z, hw, hd) {
    if (x - hw < wall.minX + 9 || x + hw > wall.maxX - 9) return true;
    if (z - hd < wall.minZ + 9 || z + hd > wall.maxZ - 14) return true;
    if (z - hd < wall.forecourtMaxZ && Math.abs(x) - hw < wall.forecourtHalfW) return true;
    if (z + hd > wall.maxZ - 32 && Math.abs(x) - hw < 26) return true;
    for (const c of canals) {
      if (Math.abs(z - c.z) < c.halfW + c.quayW + hd + 1.2) return true;
    }
    for (const r of nsRoads) {
      if (Math.abs(x - r.x) < r.halfW + hw + 0.4) return true;
    }
    for (const r of ewRoads) {
      if (Math.abs(z - r.z) < r.halfW + hd + 0.4) return true;
    }
    for (const lm of landmarks) {
      if (Math.abs(x - lm.x) < lm.rx + hw + 1.5 && Math.abs(z - lm.z) < lm.rz + hd + 1.5) return true;
    }
    return false;
  }

  const xBands = [
    [wall.minX + 10, -344 - 5.2],
    [-344 + 5.2,     -232 - 5.6],
    [-232 + 5.6,     -112 - 6.0],
    [-112 + 6.0,      -11.2],
    [  11.2,          112 - 6.0],
    [ 112 + 6.0,      232 - 5.6],
    [ 232 + 5.6,      344 - 5.2],
    [ 344 + 5.2,     wall.maxX - 10],
  ];

  const zBands = [
    [wall.minZ + 10, 248 - 6.2],
    [248 + 6.2,      326 - 14.0],
    [326 + 14.0,     432 - 6.2],
    [432 + 6.2,      548 - 11.2],
    [548 + 11.2,     656 - 6.0],
    [656 + 6.0,      wall.maxZ - 15],
  ];

  const buildings = {
    shop: [],
    courtyard: [],
    twoStorey: [],
    alleyRow: [],
    compound: [],
    tower: [],
  };
  const chimneys = [];
  const alleyCanopies = [];
  const streetLanterns = [];
  const banners = [];
  const laundryLines = [];

  function tryAddBuilding(type, x, z, w, d, h, yaw) {
    const rotSwapped = Math.abs(Math.sin(yaw)) > 0.7;
    const hw = (rotSwapped ? d : w) * 0.5;
    const hd = (rotSwapped ? w : d) * 0.5;
    if (isReserved(x, z, hw, hd)) return false;
    const clampedH = Math.min(h, maxAllowedHeight(x, z));
    buildings[type].push({ x, z, w, d, h: clampedH, yaw });
    if (rand() < 0.011 && chimneys.length < 22) {
      chimneys.push({
        x: x + (rand() - 0.5) * hw * 0.65,
        y: clampedH + 1.0,
        z: z + (rand() - 0.5) * hd * 0.65,
        scale: 1.05 + rand() * 0.9,
        phase: rand() * Math.PI * 2,
      });
    }
    return true;
  }

  // 1) Continuous dense 2-storey colonnaded SHOPFRONTS lining BOTH sides of Main Avenue!
  // Start at z=192 (cleanly behind ?view=stairsBase cam at z=190 so no corner awning clips bottom-left!)
  for (const side of [-1, 1]) {
    let z = 192;
    while (z < wall.maxZ - 30) {
      const len = 9.2 + rand() * 3.8;
      const depth = 10.8 + rand() * 2.8;
      const cz = z + len * 0.5;
      const cx = side * (11.2 + depth * 0.5 + 0.25);
      const yaw = side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const h = 8.4 + rand() * 2.8;
      if (tryAddBuilding('shop', cx, cz, len - 0.35, depth, h, yaw)) {
        if (rand() < 0.66 && cz > 194) {
          banners.push({
            x: side * (11.0 - 1.15),
            y: 5.1 + rand() * 2.3,
            z: cz + (rand() - 0.5) * len * 0.45,
            side,
            scale: 0.88 + rand() * 0.44,
            phase: rand() * Math.PI * 2,
          });
        }
        streetLanterns.push({
          x: side * 9.6,
          y: 4.5 + rand() * 0.75,
          z: cz,
          scale: 0.95 + rand() * 0.28,
          phase: rand() * Math.PI * 2,
          isHero: true,
        });
      }
      z += len + 0.3;
    }
  }

  // 2) Pack every city block tightly with ~2,100+ traditional curved-roof buildings & narrow hutongs!
  for (let bx = 0; bx < xBands.length; bx++) {
    const [x0, x1] = xBands[bx];
    if (x1 - x0 < 12) continue;

    for (let bz = 0; bz < zBands.length; bz++) {
      const [z0, z1] = zBands[bz];
      if (z1 - z0 < 12) continue;

      const innerX0 = x0 === 11.2 ? x0 + 14.5 : x0 + 0.8;
      const innerX1 = x1 === -11.2 ? x1 - 14.5 : x1 - 0.8;
      const innerZ0 = z0 + 0.8;
      const innerZ1 = z1 - 0.8;
      if (innerX1 - innerX0 < 9 || innerZ1 - innerZ0 < 9) continue;

      const cxBlock = (innerX0 + innerX1) * 0.5;
      const czBlock = (innerZ0 + innerZ1) * 0.5;
      if (
        rand() < 0.36 &&
        maxAllowedHeight(cxBlock, czBlock) > 24 &&
        !isReserved(cxBlock, czBlock, 8.5, 8.5) &&
        buildings.tower.length < 24
      ) {
        tryAddBuilding('tower', cxBlock, czBlock, 11.5, 11.5, 18.5 + rand() * 6.5, (Math.floor(rand() * 4) * Math.PI) / 2);
      }

      // Tight organic hutong subdivision (~7..10m lots separated by 2.8..4.4m crooked alleys)
      let curZ = innerZ0;
      let rowIdx = 0;
      while (curZ < innerZ1 - 6.5) {
        const rowD = 7.2 + rand() * 3.8;
        const nextZ = curZ + rowD;
        if (nextZ > innerZ1 + 1.2) break;

        const alleyW = 2.8 + rand() * 1.8;
        const alleyZ = nextZ + alleyW * 0.5;

        let curX = innerX0 + (rowIdx % 2) * 1.2;
        while (curX < innerX1 - 6.2) {
          const nearRoad =
            Math.abs(curX - x0) < 11 || Math.abs(curX - x1) < 11 ||
            Math.abs(curZ - z0) < 11 || Math.abs(curZ - z1) < 11;

          const lotW = nearRoad ? 7.8 + rand() * 3.8 : 6.8 + rand() * 4.6;
          const lotD = Math.min(rowD - 0.4, 6.4 + rand() * 3.6);
          const bxCenter = curX + lotW * 0.5;
          const bzCenter = curZ + rowD * 0.5 + (rand() - 0.5) * 0.6;

          let hitsTower = false;
          for (const tw of buildings.tower) {
            if (Math.abs(bxCenter - tw.x) < 10.0 && Math.abs(bzCenter - tw.z) < 10.0) {
              hitsTower = true;
              break;
            }
          }

          if (!hitsTower && bxCenter + lotW * 0.5 <= innerX1 + 0.5) {
            const r = rand();
            const distFromCenter = Math.hypot(bxCenter * 0.7, bzCenter - 330);
            let type, h;
            if (nearRoad && r < 0.40) {
              type = 'shop';
              h = 7.4 + rand() * 3.0;
            } else if (distFromCenter < 250 && r < 0.72) {
              type = r < 0.38 ? 'twoStorey' : 'alleyRow';
              h = 7.0 + rand() * 4.4;
            } else if (r < 0.13 && lotW > 9.5) {
              type = 'compound';
              h = 6.2 + rand() * 2.5;
            } else if (r < 0.52) {
              type = 'courtyard';
              h = 4.5 + rand() * 2.4;
            } else {
              type = r < 0.78 ? 'alleyRow' : 'twoStorey';
              h = 5.8 + rand() * 3.6;
            }

            const baseYaw = rand() < 0.74 ? (rand() < 0.5 ? 0 : Math.PI) : (rand() < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5);
            const jitter = (rand() - 0.5) * 0.06;
            const ok = tryAddBuilding(type, bxCenter, bzCenter, lotW - 0.45, lotD, h, baseYaw + jitter);

            if (ok && alleyZ < innerZ1 - 5 && rand() < 0.58) {
              if (rand() < 0.74) {
                alleyCanopies.push({
                  x: bxCenter,
                  y: Math.min(h, 8.2) - 0.9 + (rand() - 0.5) * 1.1,
                  z: alleyZ,
                  w: lotW + 1.0,
                  d: alleyW + 2.2,
                  yaw: (rand() - 0.5) * 0.08,
                });
              } else if (laundryLines.length < 360) {
                laundryLines.push({
                  x: bxCenter,
                  y: 4.8 + rand() * 2.2,
                  z: alleyZ,
                  span: alleyW + 1.8,
                  yaw: Math.PI * 0.5 + (rand() - 0.5) * 0.2,
                });
              }
              if (rand() < 0.28 && streetLanterns.length < 1850) {
                streetLanterns.push({
                  x: bxCenter + (rand() - 0.5) * 2.4,
                  y: 4.0 + rand() * 1.3,
                  z: alleyZ,
                  scale: 0.78 + rand() * 0.24,
                  phase: rand() * Math.PI * 2,
                  isHero: false,
                });
              }
            }
          }
          curX += lotW + (rand() < 0.14 ? 3.2 : 0.45);
        }

        curZ = nextZ + alleyW;
        rowIdx++;
      }
    }
  }

  // 3) Dense street lanterns along EW & NS avenues + Main Avenue overhead festoons + Canal Bridges
  for (const r of ewRoads) {
    for (let x = wall.minX + 20; x <= wall.maxX - 20; x += 13) {
      if (Math.abs(x) < 12) continue;
      for (const side of [-1, 1]) {
        if (rand() < 0.82) {
          streetLanterns.push({
            x: x + (rand() - 0.5) * 2.6,
            y: 4.6 + rand() * 0.9,
            z: r.z + side * (r.halfW - 1.1),
            scale: 0.88 + rand() * 0.28,
            phase: rand() * Math.PI * 2,
            isHero: Math.abs(x) < 180 && r.z < 460,
          });
        }
      }
    }
  }
  for (const r of nsRoads) {
    if (r.isMain) continue;
    for (let z = 172; z <= wall.maxZ - 24; z += 15) {
      for (const side of [-1, 1]) {
        if (rand() < 0.78) {
          streetLanterns.push({
            x: r.x + side * (r.halfW - 1.1),
            y: 4.6 + rand() * 0.9,
            z: z + (rand() - 0.5) * 2.6,
            scale: 0.86 + rand() * 0.26,
            phase: rand() * Math.PI * 2,
            isHero: Math.abs(r.x) < 160 && z < 460,
          });
        }
      }
    }
  }
  // Overhead festoon lanterns crossing the Main Avenue
  for (let z = 202; z <= 724; z += 16) {
    if (Math.abs(z - 266) < 9) continue; // keep moonbeam hole clean
    for (const lx of [-4.4, 0, 4.4]) {
      streetLanterns.push({
        x: lx + (rand() - 0.5) * 0.7,
        y: 6.2 + (lx === 0 ? -0.4 : 0.2) + (rand() - 0.5) * 0.25,
        z,
        scale: 1.0 + rand() * 0.22,
        phase: rand() * Math.PI * 2,
        isHero: true,
      });
    }
    if (z % 32 === 0 && z > 204) {
      laundryLines.push({
        x: 0,
        y: 7.2 + (rand() - 0.5) * 0.6,
        z: z + 7,
        span: 21.5,
        yaw: 0,
      });
    }
  }

  // Canal quay & covered bridge lanterns (warm amber reflections on black water!)
  for (const canal of canals) {
    for (let x = wall.minX + 26; x <= wall.maxX - 26; x += 22) {
      for (const side of [-1, 1]) {
        streetLanterns.push({
          x: x + (rand() - 0.5) * 3,
          y: 3.4,
          z: canal.z + side * (canal.halfW + 1.4),
          scale: 0.9,
          phase: rand() * Math.PI * 2,
          isHero: Math.abs(x) < 180 && canal.isMain,
        });
      }
    }
  }
  for (const b of bridges) {
    const count = b.isMain ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count - 0.5;
      for (const side of [-1, 1]) {
        streetLanterns.push({
          x: b.x + side * (b.width * 0.44),
          y: 4.8 + (1 - Math.abs(f) * 2) * (b.isMainCanal ? 2.2 : 1.5),
          z: b.z + f * (b.span - 4),
          scale: 0.94,
          phase: rand() * Math.PI * 2,
          isHero: Math.abs(b.x) < 160,
        });
      }
    }
  }

  // 4) Covered walking routes for bearers.js
  const bearerRoutes = {
    procession: {
      minZ: 168,
      maxZ: 734,
      halfW: 7.2,
      avoidMoonbeam: { x: moonbeams[0].x, z: moonbeams[0].z, r: 4.6 },
    },
    ewStreets: ewRoads.map(r => ({
      z: r.z,
      minX: wall.minX + 20,
      maxX: wall.maxX - 20,
      halfW: r.halfW - 1.8,
    })),
    nsStreets: nsRoads.filter(r => !r.isMain).map(r => ({
      x: r.x,
      minZ: 170,
      maxZ: wall.maxZ - 24,
      halfW: r.halfW - 1.6,
    })),
  };

  return {
    wall,
    canals,
    nsRoads,
    ewRoads,
    bridges,
    landmarks,
    moonbeams,
    buildings,
    chimneys,
    alleyCanopies,
    streetLanterns,
    banners,
    laundryLines,
    bearerRoutes,
  };
}
