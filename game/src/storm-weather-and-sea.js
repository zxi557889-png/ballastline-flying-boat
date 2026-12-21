// Weather you can fly against: gusting wind, storm cells with updraft cores
// that only a ballast-heavy boat can punch through, rain, hail and sea state.

import { makeSeededRandom, clampValue, distance2d, fractalNoise2d } from './seeded-random-and-noise.js';

export function buildStormCells(seed, front, count = 7) {
  const rng = makeSeededRandom(seed ^ 0x57a11);
  return Array.from({ length: count }, (_, i) => ({
    id: i, x: rng.range(-5200, 5200), y: rng.range(-5200, 5200),
    radiusM: rng.range(700, 1500),
    updraftMs: (4 + front.windKmh * 0.22) * rng.range(0.7, 1.35),
    hail: front.id === 'hail' || (front.rain > 0.7 && rng.chance(0.4)),
    lightningPhase: rng.range(0, 9),
  }));
}

// Sample the air at the plane: wind, gusts (deterministic in time), the
// strongest updraft core nearby, and whether hail is chewing the hull.
export function sampleWeatherAt(front, windHeadingDeg, cells, plane, timeSec) {
  const gustWave = Math.sin(timeSec * 0.9 + plane.x * 0.001) * 0.5
    + Math.sin(timeSec * 2.7 + plane.y * 0.0016) * 0.5;
  let updraftMs = 0, inHail = false, nearestCellM = Infinity;
  for (const cell of cells) {
    const d = distance2d(plane.x, plane.y, cell.x, cell.y);
    nearestCellM = Math.min(nearestCellM, d);
    if (d < cell.radiusM) {
      const core = 1 - d / cell.radiusM;
      updraftMs = Math.max(updraftMs, cell.updraftMs * core * core);
      if (cell.hail && plane.altitudeM > 120) inHail = true;
    }
  }
  const turbulence = clampValue(front.gustKmh / 46, 0, 1)
    * (0.6 + 0.4 * Math.sin(timeSec * 5.1 + plane.altitudeM * 0.02));
  return {
    windKmh: front.windKmh + gustWave * front.gustKmh * 0.45,
    windHeadingDeg, gustKmh: front.gustKmh, updraftMs, inHail,
    turbulence, nearestCellM, rain: front.rain, seaState: front.seaState,
  };
}

export function seaSwellHeightM(x, y, timeSec, seaState) {
  return (fractalNoise2d(x * 0.004 + timeSec * 0.05, y * 0.004, 991, 3) - 0.5)
    * (1.2 + seaState * 4.6);
}

export function weatherBriefingLine(front, windHeadingDeg) {
  return `${front.name} · wind ${front.windKmh} km/h from ${String(windHeadingDeg).padStart(3, '0')}°`
    + ` · gusts ${front.gustKmh} · sea state ${Math.round(front.seaState * 9)}`;
}
