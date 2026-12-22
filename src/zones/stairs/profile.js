// ============================================================================
//  Stair Profile & Exact Surface Height Math (owner: @stairs)
//  Single source of truth shared by steps, landings, balustrades, guardians,
//  petrified climbers, and gameplay first-person walking via api.heightAt(x,z).
// ============================================================================

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildStairProfile(world) {
  const S = world.stairs;
  const baseZ = S.baseZ; // 120
  const baseY = S.baseY; // 0
  const topZ = S.topZ;   // -300
  const topY = S.topY;   // 240
  const width = S.width; // 64 (x in [-32, +32])
  const halfWidth = width * 0.5; // 32
  const innerHalfWidth = halfWidth - 1.4; // 30.6 walkable clear width inside balustrades
  const balustradeX = halfWidth - 0.8;    // ±31.2 centerline of balustrades

  const riser = S.riser; // 0.6
  const totalRise = topY - baseY; // 240
  const totalRun = baseZ - topZ;  // 420
  const stepCount = Math.round(totalRise / riser); // 400 exact

  const landingsY = S.landingsY || [60, 120, 180];
  const landingCount = landingsY.length; // 3
  const landingDepth = 18.0; // ~18 m flat landings per world.js

  // 4 flights separated by 3 landings
  const totalFlightRun = totalRun - landingCount * landingDepth; // 420 - 54 = 366
  const stepRun = totalFlightRun / stepCount; // 0.915 m horizontal pitch
  // Physical granite slab depth >= world.stairs.tread (1.05 m), overlapping 0.135 m
  // behind the next riser so weathered edges never open gaps into void.
  const slabDepth = Math.max(S.tread || 1.05, stepRun + 0.135);
  const flightSlope = Math.atan2(riser, stepRun); // ~0.5804 rad (~33.25 deg)

  const flights = [];
  const landings = [];
  const steps = [];

  // Build ordered elevation milestones: [0, 60, 120, 180, 240]
  const levels = [baseY, ...landingsY, topY];
  let cursorZ = baseZ;
  let globalStepIndex = 0;

  for (let f = 0; f < levels.length - 1; f++) {
    const yStart = levels[f];
    const yEnd = levels[f + 1];
    const nSteps = Math.round((yEnd - yStart) / riser);
    const runLen = nSteps * stepRun;
    const zBottom = cursorZ;
    const zTop = cursorZ - runLen;

    flights.push({
      index: f,
      yStart,
      yEnd,
      zBottom,
      zTop,
      stepCount: nSteps,
      firstStepIndex: globalStepIndex,
      runLen,
      slope: flightSlope,
    });

    for (let k = 0; k < nSteps; k++) {
      const zFront = zBottom - k * stepRun;
      const zBack = zFront - stepRun;
      const yTop = yStart + (k + 1) * riser;
      const yBottom = yStart + k * riser;
      steps.push({
        index: globalStepIndex,
        flightIndex: f,
        localIndex: k,
        zFront,
        zBack,
        zMid: (zFront + zBack) * 0.5,
        yBottom,
        yTop,
      });
      globalStepIndex++;
    }

    cursorZ = zTop;

    if (f < landingCount) {
      const zFront = cursorZ;
      const zBack = cursorZ - landingDepth;
      landings.push({
        index: f,
        y: yEnd,
        zFront,
        zBack,
        zCenter: (zFront + zBack) * 0.5,
        depth: landingDepth,
      });
      cursorZ = zBack;
    }
  }

  const landingZ = landings.map((l) => l.zCenter);

  /**
   * Exact walkable surface height at world (x, z).
   * Returns true discrete step top on flights, exact landing Y on landings,
   * baseY south of z=120, and topY north of z=-300.
   */
  function heightAt(x, z) {
    if (z >= baseZ) return baseY;
    if (z <= topZ) return topY;

    // Check landings first (only 3)
    for (let i = 0; i < landings.length; i++) {
      const L = landings[i];
      if (z <= L.zFront && z >= L.zBack) {
        return L.y;
      }
    }

    // Check flights (only 4)
    for (let i = 0; i < flights.length; i++) {
      const F = flights[i];
      if (z <= F.zBottom && z >= F.zTop) {
        const d = F.zBottom - z;
        // Exact discrete step height matching visible tread surface
        const k = Math.min(F.stepCount, Math.max(0, Math.ceil(d / stepRun)));
        return F.yStart + k * riser;
      }
    }

    // Smooth fallback if floating point hits a boundary seam
    const t = Math.max(0, Math.min(1, (baseZ - z) / totalRun));
    return baseY + t * totalRise;
  }

  /**
   * Continuous sloped height along flights (useful for angling railings & prone climbers).
   */
  function smoothHeightAt(z) {
    if (z >= baseZ) return baseY;
    if (z <= topZ) return topY;
    for (let i = 0; i < landings.length; i++) {
      const L = landings[i];
      if (z <= L.zFront && z >= L.zBack) return L.y;
    }
    for (let i = 0; i < flights.length; i++) {
      const F = flights[i];
      if (z <= F.zBottom && z >= F.zTop) {
        const t = (F.zBottom - z) / F.runLen;
        return F.yStart + t * (F.yEnd - F.yStart);
      }
    }
    return baseY;
  }

  /**
   * Detailed surface lookup for placing props & petrified climbers cleanly on treads.
   */
  function surfaceAt(z) {
    if (z >= baseZ) return { type: 'base', y: baseY, slope: 0 };
    if (z <= topZ) return { type: 'top', y: topY, slope: 0 };
    for (let i = 0; i < landings.length; i++) {
      const L = landings[i];
      if (z <= L.zFront && z >= L.zBack) {
        return { type: 'landing', y: L.y, slope: 0, landing: L, landingIndex: i };
      }
    }
    for (let i = 0; i < flights.length; i++) {
      const F = flights[i];
      if (z <= F.zBottom && z >= F.zTop) {
        const d = F.zBottom - z;
        const k = Math.min(F.stepCount - 1, Math.max(0, Math.floor(d / stepRun)));
        const step = steps[F.firstStepIndex + k];
        return {
          type: 'step',
          y: step.yTop,
          slope: flightSlope,
          step,
          flight: F,
          flightIndex: i,
        };
      }
    }
    return { type: 'base', y: baseY, slope: 0 };
  }

  return {
    baseZ,
    baseY,
    topZ,
    topY,
    width,
    halfWidth,
    innerHalfWidth,
    balustradeX,
    riser,
    stepRun,
    slabDepth,
    stepCount,
    landingDepth,
    flightSlope,
    flights,
    landings,
    landingZ,
    steps,
    heightAt,
    smoothHeightAt,
    surfaceAt,
  };
}
