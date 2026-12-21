// The BALLASTLINE fleet: six flying boats that genuinely fly differently, and
// thirty-six refit packages (six stations, six grades each) that re-tune mass,
// ballast capacity, hull toughness and handling before every sortie.

export const FLYING_BOATS = [
  { id: 'tern',   name: 'TERN',   fullName: 'Tern K-2 harbour runabout', colour: '#ffd34d', accent: '#c33d2e',
    massKg: 1180, engineKw: 210, wingArea: 24, ballastLitres: 420, hullPlates: 100, agility: 1.25,
    stallKmh: 74, cruiseKmh: 168, scoopRate: 260, blurb: 'Feather-light trainer. Scoops fast, forgives everything.' },
  { id: 'gannet', name: 'GANNET', fullName: 'Gannet S-5 salvage boat', colour: '#f2f5f7', accent: '#14708c',
    massKg: 1720, engineKw: 340, wingArea: 31, ballastLitres: 700, hullPlates: 120, agility: 1.0,
    stallKmh: 86, cruiseKmh: 196, scoopRate: 300, blurb: 'The company workhorse. Balanced ballast, honest trim.' },
  { id: 'petrel', name: 'PETREL', fullName: 'Petrel X-9 storm runner', colour: '#9fd8e8', accent: '#243b6b',
    massKg: 1490, engineKw: 430, wingArea: 27, ballastLitres: 560, hullPlates: 105, agility: 1.18,
    stallKmh: 94, cruiseKmh: 238, scoopRate: 240, blurb: 'Fast and twitchy. Built to punch through storm gates.' },
  { id: 'albatross', name: 'ALBATROSS', fullName: 'Albatross L-7 long-haul boat', colour: '#e8e0cc', accent: '#7a5a21',
    massKg: 2610, engineKw: 520, wingArea: 46, ballastLitres: 1150, hullPlates: 150, agility: 0.78,
    stallKmh: 82, cruiseKmh: 204, scoopRate: 380, blurb: 'A flying cistern. Carries a lake, turns like one too.' },
  { id: 'skua',   name: 'SKUA',   fullName: 'Skua R-4 reef raider', colour: '#ffb37a', accent: '#5d2e6e',
    massKg: 1340, engineKw: 365, wingArea: 25, ballastLitres: 480, hullPlates: 95, agility: 1.34,
    stallKmh: 90, cruiseKmh: 222, scoopRate: 285, blurb: 'Knife-edge agility for reef gaps and wreck fields.' },
  { id: 'cormorant', name: 'CORMORANT', fullName: 'Cormorant D-6 deep-salvage boat', colour: '#b7e3c8', accent: '#14532d',
    massKg: 2050, engineKw: 455, wingArea: 38, ballastLitres: 920, hullPlates: 165, agility: 0.88,
    stallKmh: 80, cruiseKmh: 188, scoopRate: 345, blurb: 'Armoured hull, huge tanks. Shrugs off debris strikes.' },
];

const REFIT_STATIONS = [
  { station: 'Ballast tanks', grades: ['Canvas bladders', 'Riveted saddle tanks', 'Baffled keel tanks', 'Twin pressurised tanks', 'Titanium drop tanks', 'Abyssal ballast spine'],
    effect: (g) => ({ ballastBonus: g * 90, massKg: g * 18 }) },
  { station: 'Hull plating', grades: ['Patch plates', 'Double skin', 'Reef guards', 'Ice-belt plating', 'Ceramic scale coat', 'Dreadnought keel'],
    effect: (g) => ({ hullBonus: g * 14, massKg: g * 26, drag: g * 0.012 }) },
  { station: 'Scoop gear', grades: ['Hand buckets', 'Drag scoops', 'Venturi intakes', 'Ram scoops', 'Turbine scoops', 'Whirlpool intakes'],
    effect: (g) => ({ scoopBonus: g * 55, massKg: g * 9 }) },
  { station: 'Engine tune', grades: ['Harbour tune', 'Rich mixture', 'Supercharger', 'Water-methanol boost', 'Racing cams', 'Storm-heart overboost'],
    effect: (g) => ({ powerBonus: g * 0.07, fuelBurn: g * 0.05 }) },
  { station: 'Control rigging', grades: ['Slack cables', 'Fresh rigging', 'Servo tabs', 'Hydraulic boost', 'Fly-by-wire loom', 'Gyroscopic autopilot'],
    effect: (g) => ({ agilityBonus: g * 0.06, trimAuthority: g * 0.1 }) },
  { station: 'Salvage winch', grades: ['Rope and hook', 'Hand winch', 'Electric winch', 'Twin cable cranes', 'Magnetic grapple', 'Skyhook array'],
    effect: (g) => ({ salvageBonus: g * 0.12, massKg: g * 14 }) },
];

// 6 stations x 6 grades = 36 named refits, each with real stat consequences.
export const REFIT_PACKAGES = REFIT_STATIONS.flatMap((s, si) =>
  s.grades.map((grade, gi) => ({
    id: `${s.station.toLowerCase().replace(/[^a-z]+/g, '-')}-${gi + 1}`,
    station: s.station, grade: gi + 1, name: grade, cost: (gi + 1) * (si + 2) * 15,
    ...s.effect(gi + 1),
  })));

export function refitsForStation(station) {
  return REFIT_PACKAGES.filter((r) => r.station === station);
}

// Merge a boat with one chosen refit per station into the numbers the flight
// model actually flies: total mass, tank size, scoop rate, toughness, agility.
export function buildAircraftSpec(boatId, chosenRefitIds = []) {
  const boat = FLYING_BOATS.find((b) => b.id === boatId) || FLYING_BOATS[1];
  const spec = {
    ...boat, refitNames: [],
    ballastCapacity: boat.ballastLitres, hullStrength: boat.hullPlates,
    scoopRate: boat.scoopRate, powerScale: 1, dragScale: 1,
    agilityScale: boat.agility, salvageScale: 1, fuelBurnScale: 1, trimAuthority: 1,
  };
  for (const id of chosenRefitIds) {
    const r = REFIT_PACKAGES.find((p) => p.id === id);
    if (!r) continue;
    spec.refitNames.push(r.name);
    spec.massKg += r.massKg || 0;
    spec.ballastCapacity += r.ballastBonus || 0;
    spec.hullStrength += r.hullBonus || 0;
    spec.scoopRate += r.scoopBonus || 0;
    spec.powerScale += r.powerBonus || 0;
    spec.dragScale += r.drag || 0;
    spec.agilityScale += r.agilityBonus || 0;
    spec.salvageScale += r.salvageBonus || 0;
    spec.fuelBurnScale += r.fuelBurn || 0;
    spec.trimAuthority += r.trimAuthority || 0;
  }
  return spec;
}

// The eight hull plates. Each one, when dented, pulls the trim its own way:
// a crushed port float rolls you left, a holed keel tank leaks ballast, and so
// on. Damage is never just a health bar in BALLASTLINE.
export const HULL_PLATES = [
  { id: 'portFloat',   name: 'Port float',    rollBias: -0.55, pitchBias: 0,     drag: 0.10 },
  { id: 'starFloat',   name: 'Starboard float', rollBias: 0.55, pitchBias: 0,    drag: 0.10 },
  { id: 'keelTank',    name: 'Keel tank',     rollBias: 0,     pitchBias: -0.2,  leakPerSec: 26 },
  { id: 'bowPlate',    name: 'Bow plate',     rollBias: 0,     pitchBias: -0.45, drag: 0.16 },
  { id: 'tailFin',     name: 'Tail fin',      rollBias: 0.3,   pitchBias: 0.1,   yawBias: 0.5 },
  { id: 'portWing',    name: 'Port wing',     rollBias: -0.8,  pitchBias: 0.1,   liftLoss: 0.14 },
  { id: 'starWing',    name: 'Starboard wing', rollBias: 0.8,  pitchBias: 0.1,   liftLoss: 0.14 },
  { id: 'engineCowling', name: 'Engine cowling', rollBias: 0,  pitchBias: 0.25,  powerLoss: 0.22 },
];

// 8 plates x 6 fault kinds = 48 distinct faults the damage system can deal.
export const FAULT_KINDS = ['dented', 'cracked', 'holed', 'torn', 'flooded', 'buckled'];
export const ALL_FAULTS = HULL_PLATES.flatMap((plate) =>
  FAULT_KINDS.map((kind) => ({ plateId: plate.id, plateName: plate.name, kind, label: `${plate.name} ${kind}` })));
