// The archipelago: seeded island chains, wrecks, life rafts, fires, ships and
// the objective rings of the current sortie, all placed in world metres.

import { makeSeededRandom, degreesToRadians, distance2d } from './seeded-random-and-noise.js';

export function buildArchipelago(seed, chainName) {
  const rng = makeSeededRandom(seed ^ 0x15a9d);
  const islands = Array.from({ length: 26 }, (_, i) => {
    const angle = rng.range(0, Math.PI * 2), dist = i === 0 ? 0 : rng.range(900, 6400);
    return {
      id: i, x: Math.sin(angle) * dist, y: -Math.cos(angle) * dist,
      radiusM: rng.range(260, 880), peakM: rng.range(38, 230),
      palms: rng.int(6, 26), lighthouse: i % 7 === 3, village: i % 5 === 2,
      name: i === 0 ? 'Home Lagoon' : `${chainName.split(' ')[0]} ${i}`,
      hueShift: rng.range(-14, 14),
    };
  });
  const wrecks = Array.from({ length: 9 }, (_, i) => ({
    id: i, x: rng.range(-4800, 4800), y: rng.range(-4800, 4800),
    cargo: rng.pick(['copper ingots', 'teak beams', 'brass bells', 'spice crates', 'engine blocks', 'pearl safes']),
    value: rng.int(40, 190), headingDeg: rng.int(0, 359),
  }));
  const rafts = Array.from({ length: 6 }, (_, i) => ({
    id: i, x: rng.range(-4200, 4200), y: rng.range(-4200, 4200), souls: rng.int(2, 9),
  }));
  const ships = Array.from({ length: 7 }, (_, i) => ({
    id: i, x: rng.range(-5600, 5600), y: rng.range(-5600, 5600),
    headingDeg: rng.int(0, 359), speedKmh: rng.range(9, 24),
    name: rng.pick(['MV Brine', 'SS Lantern', 'MV Kestrel', 'SS Vesper', 'MV Saltwife', 'SS Gullwing', 'MV Iron Bell']),
  }));
  const fires = Array.from({ length: 5 }, (_, i) => {
    const isle = islands[2 + (i * 4) % (islands.length - 2)];
    return { id: i, x: isle.x + rng.range(-160, 160), y: isle.y + rng.range(-160, 160), intensity: rng.range(0.5, 1) };
  });
  return { islands, wrecks, rafts, ships, fires, homeStripHeadingDeg: 20 };
}

// Turn the mission's objective chain into world positions marching away from
// home and curling back, so a sortie is a tour of the chain, not a straight line.
export function placeObjectivesInWorld(mission) {
  let x = 0, y = 0;
  return mission.objectives.map((objective) => {
    if (objective.type === 'land') return { ...objective, x: 0, y: 260, altitudeM: 0 };
    const step = 1150;
    x += Math.sin(degreesToRadians(objective.headingDeg)) * step;
    y += -Math.cos(degreesToRadians(objective.headingDeg)) * step;
    return { ...objective, x, y };
  });
}

export function objectiveDistanceM(plane, objective) {
  if (!objective) return 0;
  return Math.round(distance2d(plane.x, plane.y, objective.x, objective.y));
}

export function bearingToObjectiveDeg(plane, objective) {
  if (!objective) return plane.headingDeg;
  const deg = Math.atan2(objective.x - plane.x, -(objective.y - plane.y)) * 180 / Math.PI;
  return ((deg % 360) + 360) % 360;
}

// Has the current objective been satisfied this frame? Each kind checks the
// ballast state it is about — gates want weight, climbs want lightness.
export function checkObjectiveComplete(plane, objective, weather) {
  if (!objective || objective.done) return false;
  const dist = distance2d(plane.x, plane.y, objective.x, objective.y);
  switch (objective.type) {
    case 'scoop': return plane.ballastLitres >= objective.amount;
    case 'dump': return plane.ballastLitres <= objective.amount && plane.verticalSpeedMs > 1.5;
    case 'climb': return plane.altitudeM >= objective.amount;
    case 'gate': return dist < objective.radiusM && Math.abs(plane.altitudeM - objective.altitudeM) < 85;
    case 'salvage': return dist < 150 && plane.altitudeM < 70 && plane.speedKmh < 210;
    case 'douse': return dist < 220 && plane.dumping && plane.ballastLitres > 40;
    case 'drop': return dist < 180 && plane.altitudeM > 60 && plane.altitudeM < 340;
    case 'seed': return dist < 420 && plane.altitudeM > 380;
    case 'photo': return dist < 520 && plane.altitudeM > 300;
    case 'land': return dist < 420 && plane.altitudeM <= 2 && plane.speedKmh < 150;
    default: return false;
  }
}

export function objectiveHint(plane, objective) {
  if (!objective) return 'Sortie complete — bring her home.';
  const hints = {
    scoop: 'Hold S low over the sea (under 26 m) to scoop ballast.',
    dump: 'Hold X to dump ballast, then climb light.',
    gate: 'Heavy boats punch through storm updrafts. Light ones get tossed.',
    salvage: 'Slow below 210 km/h and low over the wreck to winch.',
    douse: 'Arrive heavy, hold X over the fire to douse it.',
    drop: 'Cross the raft between 60 m and 340 m to drop supplies.',
    seed: 'Climb above 380 m into the cloud bank to seed it.',
    photo: 'Get within 520 m, above 300 m, for the storm photograph.',
    climb: 'Dump ballast and climb — light boats rise like corks.',
    land: 'Dump ballast, line up on 020°, sink gently onto the lagoon.',
  };
  return hints[objective.type] || '';
}
