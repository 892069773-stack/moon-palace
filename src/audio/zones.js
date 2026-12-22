// ============================================================================
//  src/audio/zones.js — Spatial zone mix evaluator from world.js layout boxes
//  Computes smooth continuous weights for:
//    city, street, canal, stair, plaza, palace, altitude, and moonLook.
// ============================================================================
import * as THREE from 'three';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Signed distance outside an axis-aligned box (0 when inside).
 */
function boxDist(px, py, pz, minX, maxX, minY, maxY, minZ, maxZ) {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dy = py < minY ? minY - py : py > maxY ? py - maxY : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return Math.hypot(dx, dy, dz);
}

const _camDir = new THREE.Vector3();
const _moonVisual = new THREE.Vector3();

export function createZoneEvaluator(world) {
  const C = world.city;
  const S = world.stairs;
  const P = world.plaza;
  const Pal = world.palace;
  const moonVis = (world.moon.visualDir || world.moon.dir).clone().normalize();

  // Canal Z lines matching city layout (z = 326 primary canal, z = 548 secondary canal)
  const canalZs = [326, 548];

  const out = {
    city: 0,
    street: 0,
    canal: 0,
    stair: 0,
    plaza: 0,
    palace: 0,
    altitude: 0,
    moonLook: 0,
    dominant: 'valley',
  };

  return function evaluate(camera) {
    const p = camera.position;
    const px = p.x, py = p.y, pz = p.z;

    // 1) Altitude normalized 0 (valley floor) .. 1 (high plateau & above)
    out.altitude = clamp01(py / Math.max(1, P.y + 40));

    // 2) City zone weight (world.city box x∈[-420,420], z∈[140,760], y∈[0,55])
    const dCity = boxDist(px, py, pz, C.minX, C.maxX, -10, 55, C.minZ, C.maxZ);
    out.city = 1 - smoothstep(0, 145, dCity);

    // Intimate street level inside covered city streets (z >= 196 where canopies start!)
    const dStreet = boxDist(px, py, pz, C.minX + 10, C.maxX - 10, -2, 16, C.minZ + 56, C.maxZ - 12);
    out.street = 1 - smoothstep(0, 34, dStreet);

    // Canal proximity (shimmering black water lapping along z=326 and z=548)
    const inCityX = 1 - smoothstep(0, 45, Math.max(0, Math.abs(px) - 410));
    const dCanalZ = Math.min(Math.abs(pz - canalZs[0]), Math.abs(pz - canalZs[1]));
    const dCanal = Math.hypot(Math.max(0, dCanalZ - 12), Math.max(0, py - 18));
    out.canal = inCityX * (1 - smoothstep(0, 85, dCanal));

    // 3) Great Stair zone weight (world.stairs x∈[-32,32], z∈[-300,120], y∈[0,240])
    const dStair = boxDist(px, py, pz, -S.width * 0.75, S.width * 0.75, S.baseY, S.topY + 25, S.topZ + 15, S.baseZ + 25);
    out.stair = 1 - smoothstep(0, 120, dStair);

    // 4) Moon Plaza + Palace plateau zone (y >= 220, z <= -285)
    const zMinPlateau = Math.min(P.z1, Pal.maxZ); // -1000
    const dPlaza = boxDist(px, py, pz, P.minX - 60, P.maxX + 60, P.y - 18, P.y + 120, zMinPlateau, P.z0 + 18);
    out.plaza = 1 - smoothstep(0, 110, dPlaza);

    // Palace proximity (strongest around 广寒宫 & courtyard eaves for chimes & deep temple bell)
    const dPalace = boxDist(px, py, pz, Pal.minX, Pal.maxX, Pal.baseY - 15, Pal.baseY + 150, Pal.maxZ, Pal.minZ + 80);
    out.palace = 1 - smoothstep(0, 260, dPalace);

    // Dampen stair weight cleanly once standing solidly on the silent plaza
    out.stair *= (1 - out.plaza * 0.85);

    // 5) Looking directly toward the giant Moon (tight cone + suppressed under covered city roofs!)
    camera.getWorldDirection(_camDir);
    _moonVisual.copy(moonVis);
    const dotMoon = _camDir.dot(_moonVisual);
    const elevFactor = smoothstep(0.06, 0.24, _camDir.y); // must actually look UP toward the moon!
    out.moonLook = smoothstep(0.88, 0.985, dotMoon) * (0.25 + 0.75 * elevFactor) * (1 - out.street * 0.9);

    // Dominant label for diagnostics
    if (out.plaza >= 0.5) out.dominant = out.palace >= 0.6 ? 'palace' : 'plaza';
    else if (out.city >= 0.45) out.dominant = out.street >= 0.5 ? 'street' : 'city';
    else if (out.stair >= 0.4) out.dominant = 'stair';
    else out.dominant = 'vista';

    return out;
  };
}
