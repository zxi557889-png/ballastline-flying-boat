// The campaign: 14 mission kinds x 6 flying boats x 9 weather fronts x 12
// island chains = 9,072 distinct sorties, each generated deterministically
// from its seed with a chain of ballast objectives to fly.

import { makeSeededRandom, hashSeedText } from './seeded-random-and-noise.js';
import { FLYING_BOATS } from './aircraft-fleet-and-refits.js';

export const MISSION_KINDS = [
  { id: 'storm-gates',    name: 'Storm Gate Run',     verb: 'Dive heavy through every storm gate', pattern: ['scoop', 'gate', 'gate', 'dump', 'gate', 'land'] },
  { id: 'wreck-salvage',  name: 'Wreck Salvage',      verb: 'Winch cargo off the wrecks',          pattern: ['gate', 'salvage', 'scoop', 'salvage', 'land'] },
  { id: 'fire-douse',     name: 'Island Fire Douse',  verb: 'Scoop the sea, drown the fires',      pattern: ['scoop', 'douse', 'scoop', 'douse', 'land'] },
  { id: 'rescue-raft',    name: 'Raft Rescue',        verb: 'Drop supplies to the life rafts',     pattern: ['gate', 'drop', 'drop', 'gate', 'land'] },
  { id: 'seed-rain',      name: 'Seed the Monsoon',   verb: 'Seed clouds, then land on the soak',  pattern: ['climb', 'seed', 'seed', 'gate', 'land'] },
  { id: 'reef-slalom',    name: 'Reef Slalom',        verb: 'Thread the reef gaps low and light',  pattern: ['gate', 'gate', 'gate', 'gate', 'land'] },
  { id: 'heavy-lift',     name: 'Heavy Lift Ferry',   verb: 'Ferry a full tank across the chain',  pattern: ['scoop', 'climb', 'gate', 'dump', 'land'] },
  { id: 'lighthouse',     name: 'Lighthouse Relief',  verb: 'Relieve the storm-bound keepers',     pattern: ['gate', 'drop', 'salvage', 'land'] },
  { id: 'debris-sweep',   name: 'Debris Sweep',       verb: 'Mark and clear the shipping lane',    pattern: ['salvage', 'gate', 'salvage', 'gate', 'land'] },
  { id: 'photo-survey',   name: 'Storm Survey',       verb: 'Photograph the storm cells close',    pattern: ['climb', 'photo', 'photo', 'gate', 'land'] },
  { id: 'medicine-run',   name: 'Medicine Run',       verb: 'Beat the front with the serum',       pattern: ['gate', 'gate', 'drop', 'land'] },
  { id: 'ballast-trial',  name: 'Ballast Trial',      verb: 'Prove the tanks: full, empty, full',  pattern: ['scoop', 'climb', 'dump', 'scoop', 'land'] },
  { id: 'night-lagoon',   name: 'Night Lagoon',       verb: 'Find the lit lagoon in the dark',     pattern: ['gate', 'climb', 'gate', 'land'] },
  { id: 'grand-salvage',  name: 'Grand Salvage',      verb: 'Everything at once, for the big purse', pattern: ['scoop', 'gate', 'salvage', 'douse', 'drop', 'land'] },
];

export const WEATHER_FRONTS = [
  { id: 'glassy',    name: 'Glassy calm',    windKmh: 4,  gustKmh: 3,  rain: 0,    cloud: 0.1,  seaState: 0.1, light: 1.0 },
  { id: 'trade',     name: 'Trade winds',    windKmh: 18, gustKmh: 8,  rain: 0,    cloud: 0.3,  seaState: 0.3, light: 1.0 },
  { id: 'squall',    name: 'Squall line',    windKmh: 34, gustKmh: 22, rain: 0.55, cloud: 0.7,  seaState: 0.6, light: 0.82 },
  { id: 'monsoon',   name: 'Monsoon burst',  windKmh: 46, gustKmh: 30, rain: 0.9,  cloud: 0.9,  seaState: 0.85, light: 0.7 },
  { id: 'cyclone',   name: 'Cyclone edge',   windKmh: 68, gustKmh: 44, rain: 1,    cloud: 1,    seaState: 1,   light: 0.58 },
  { id: 'dawn-mist', name: 'Dawn mist',      windKmh: 9,  gustKmh: 5,  rain: 0.08, cloud: 0.5,  seaState: 0.2, light: 0.9 },
  { id: 'golden',    name: 'Golden hour',    windKmh: 14, gustKmh: 7,  rain: 0,    cloud: 0.35, seaState: 0.35, light: 0.95 },
  { id: 'night',     name: 'Moonlit night',  windKmh: 16, gustKmh: 10, rain: 0.15, cloud: 0.4,  seaState: 0.4, light: 0.42 },
  { id: 'hail',      name: 'Hail shaft',     windKmh: 40, gustKmh: 34, rain: 0.8,  cloud: 0.85, seaState: 0.7, light: 0.66 },
];

export const ISLAND_CHAINS = [
  'Kestrel Chain', 'Widow’s Reef', 'The Drowned Bells', 'Saltmarsh Isles', 'Gullwing Atolls',
  'The Broken Crown', 'Lantern Shoals', 'Vesper Islands', 'The Iron Lagoon', 'Mothwing Keys',
  'Saint Brine’s Chain', 'The Last Anchorage',
];

export const CAMPAIGN_SORTIE_COUNT =
  MISSION_KINDS.length * FLYING_BOATS.length * WEATHER_FRONTS.length * ISLAND_CHAINS.length; // 9,072

const OBJECTIVE_TEXT = {
  scoop: (o) => `Scoop ${o.amount} L of seawater ballast`,
  dump: (o) => `Dump ballast below ${o.amount} L and climb`,
  gate: (o) => `Thread the ${o.label} ring`,
  salvage: (o) => `Winch the ${o.label} off the water`,
  douse: (o) => `Douse the ${o.label} fire with ballast`,
  drop: (o) => `Drop supplies on the ${o.label}`,
  seed: (o) => `Seed the ${o.label} cloud bank`,
  photo: (o) => `Photograph the ${o.label} storm cell`,
  climb: (o) => `Climb light above ${o.amount} m`,
  land: () => 'Land on the home lagoon strip',
};

// Generate one sortie. The same seed always yields the same mission, weather,
// objective chain and rewards — the campaign is a fixed, honest 9,072 deep.
export function generateMission(seed, sortieIndex = 0) {
  const rng = makeSeededRandom(hashSeedText(`ballastline:${seed}:${sortieIndex}`));
  const kind = MISSION_KINDS[sortieIndex % MISSION_KINDS.length];
  const front = WEATHER_FRONTS[Math.floor(sortieIndex / MISSION_KINDS.length) % WEATHER_FRONTS.length];
  const chain = ISLAND_CHAINS[Math.floor(sortieIndex / (MISSION_KINDS.length * WEATHER_FRONTS.length)) % ISLAND_CHAINS.length];
  const windHeading = rng.int(0, 359);
  const objectives = kind.pattern.map((type, i) => {
    const objective = {
      type, index: i, done: false,
      headingDeg: (i * 67 + rng.int(-28, 28) + 360) % 360,
      distanceM: 900 + i * rng.int(650, 1050),
      altitudeM: type === 'scoop' || type === 'salvage' ? 12
        : type === 'climb' || type === 'seed' || type === 'photo' ? rng.int(420, 640)
        : type === 'land' ? 0 : rng.int(90, 320),
      amount: type === 'scoop' ? rng.pick([300, 400, 500, 600])
        : type === 'dump' ? rng.pick([60, 100, 150])
        : type === 'climb' ? rng.pick([380, 460, 540]) : 0,
      label: rng.pick(['amber', 'harbour', 'reef', 'lantern', 'widow', 'gullwing', 'iron', 'vesper']),
      radiusM: type === 'gate' ? rng.int(46, 68) : rng.int(70, 110),
    };
    objective.text = OBJECTIVE_TEXT[type](objective);
    return objective;
  });
  const difficulty = 1 + (front.windKmh / 40) + objectives.length * 0.12;
  return {
    seed, sortieIndex, kind, front, chain, windHeading, objectives,
    title: `${kind.name} — ${chain}`,
    brief: `${kind.verb}. Weather: ${front.name.toLowerCase()}, wind ${front.windKmh} km/h from ${String(windHeading).padStart(3, '0')}°.`,
    parSeconds: Math.round(150 * difficulty),
    rewardCoins: Math.round(120 * difficulty),
    difficulty: Math.round(difficulty * 100) / 100,
  };
}

export function campaignCatalogue() {
  return {
    missionKinds: MISSION_KINDS.length, flyingBoats: FLYING_BOATS.length,
    weatherFronts: WEATHER_FRONTS.length, islandChains: ISLAND_CHAINS.length,
    totalSorties: CAMPAIGN_SORTIE_COUNT,
  };
}
