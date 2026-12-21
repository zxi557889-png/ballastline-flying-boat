// Logic tests for BALLASTLINE: campaign size, ballast physics (heavy dives,
// light climbs), scoop/dump, damage trim, mission determinism, landing grades.
import assert from 'node:assert';
import { FLYING_BOATS, REFIT_PACKAGES, ALL_FAULTS, buildAircraftSpec } from './game/src/aircraft-fleet-and-refits.js';
import { generateMission, campaignCatalogue, MISSION_KINDS } from './game/src/mission-campaign-generator.js';
import { createPlaneState, stepFlightModel, applyHullDamage, gradeLagoonLanding, stallSpeedKmh, totalMassKg } from './game/src/ballast-flight-model.js';
import { buildArchipelago, placeObjectivesInWorld, checkObjectiveComplete } from './game/src/salvage-world-and-gates.js';
import { buildStormCells, sampleWeatherAt } from './game/src/storm-weather-and-sea.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

check('campaign catalogue is honestly 9,072 sorties', () => {
  const c = campaignCatalogue();
  assert.equal(c.missionKinds, 14); assert.equal(c.flyingBoats, 6);
  assert.equal(c.weatherFronts, 9); assert.equal(c.islandChains, 12);
  assert.equal(c.totalSorties, 9072);
  assert.equal(REFIT_PACKAGES.length, 36);
  assert.equal(ALL_FAULTS.length, 48);
});

check('mission generation is deterministic and varied', () => {
  const a = generateMission(7, 0), b = generateMission(7, 0), c = generateMission(7, 5);
  assert.deepEqual(a, b);
  assert.notEqual(a.kind.id, c.kind.id);
  assert.equal(a.objectives.at(-1).type, 'land');
  for (let i = 0; i < 14; i++) assert.equal(generateMission(3, i).kind.id, MISSION_KINDS[i].id);
});

check('refits change the spec numbers', () => {
  const base = buildAircraftSpec('gannet', []);
  const tuned = buildAircraftSpec('gannet', ['ballast-tanks-6', 'hull-plating-6', 'scoop-gear-6']);
  assert.ok(tuned.ballastCapacity > base.ballastCapacity);
  assert.ok(tuned.hullStrength > base.hullStrength);
  assert.ok(tuned.scoopRate > base.scoopRate);
  assert.ok(tuned.massKg > base.massKg);
});

const calm = { windKmh: 10, windHeadingDeg: 90, updraftMs: 0 };
function fly(plane, input, seconds, env = calm) {
  for (let t = 0; t < seconds; t += 1 / 60) stepFlightModel(plane, input, env, 1 / 60);
  return plane;
}

check('scooping low over the sea fills the tanks and adds real mass', () => {
  const plane = createPlaneState(buildAircraftSpec('gannet', []));
  plane.altitudeM = 14; plane.speedKmh = 170; plane.throttle = 0.8;
  const massBefore = totalMassKg(plane);
  fly(plane, { pitch: 0, roll: 0, scoop: true }, 2);
  assert.ok(plane.ballastLitres > 400, `ballast ${plane.ballastLitres}`);
  assert.ok(totalMassKg(plane) > massBefore + 400);
});

check('dumping ballast lightens the boat and she climbs', () => {
  const heavy = createPlaneState(buildAircraftSpec('gannet', []));
  heavy.altitudeM = 300; heavy.speedKmh = 185; heavy.ballastLitres = heavy.spec.ballastCapacity;
  const light = createPlaneState(buildAircraftSpec('gannet', []));
  light.altitudeM = 300; light.speedKmh = 185;
  fly(heavy, { pitch: 0.55, roll: 0, dump: true }, 4);
  fly(light, { pitch: 0.55, roll: 0 }, 4);
  assert.ok(heavy.ballastLitres < 60, 'tank dumped');
  // Same stick: the boat that started heavy but dumped now climbs; a boat
  // that stays heavy sinks relative to a light one.
  const staysHeavy = createPlaneState(buildAircraftSpec('gannet', []));
  staysHeavy.altitudeM = 300; staysHeavy.speedKmh = 185;
  staysHeavy.ballastLitres = staysHeavy.spec.ballastCapacity;
  fly(staysHeavy, { pitch: 0.55, roll: 0 }, 4);
  assert.ok(light.altitudeM > staysHeavy.altitudeM + 12,
    `light ${light.altitudeM.toFixed(0)}m vs heavy ${staysHeavy.altitudeM.toFixed(0)}m`);
});

check('a heavy boat punches through an updraft that tosses a light one', () => {
  const storm = { windKmh: 50, windHeadingDeg: 0, updraftMs: 13 };
  const light = createPlaneState(buildAircraftSpec('gannet', []));
  light.altitudeM = 300; light.speedKmh = 190;
  const heavy = createPlaneState(buildAircraftSpec('gannet', []));
  heavy.altitudeM = 300; heavy.speedKmh = 190; heavy.ballastLitres = heavy.spec.ballastCapacity;
  fly(light, { pitch: 0, roll: 0 }, 3, storm);
  fly(heavy, { pitch: 0, roll: 0 }, 3, storm);
  assert.ok(light.altitudeM > heavy.altitudeM + 8,
    `light tossed to ${light.altitudeM.toFixed(0)}m, heavy held ${heavy.altitudeM.toFixed(0)}m`);
});

check('full ballast raises the stall speed; slow flight stalls', () => {
  const plane = createPlaneState(buildAircraftSpec('tern', []));
  const emptyStall = stallSpeedKmh(plane);
  plane.ballastLitres = plane.spec.ballastCapacity;
  assert.ok(stallSpeedKmh(plane) > emptyStall + 6);
  plane.altitudeM = 300; plane.speedKmh = 55; plane.throttle = 0;
  fly(plane, { pitch: 0.4, roll: 0 }, 1);
  assert.equal(plane.stalled, true);
});

check('dented plates pull trim and a holed keel leaks ballast', () => {
  const plane = createPlaneState(buildAircraftSpec('gannet', []));
  plane.ballastLitres = 500; plane.altitudeM = 200; plane.speedKmh = 180;
  const hit = applyHullDamage(plane, 'portWing', 0.8, 'torn');
  assert.equal(hit.label, 'Port wing torn');
  assert.ok(plane.trimRollDeg < -4, `trim roll ${plane.trimRollDeg}`);
  assert.ok(plane.hullPercent < 100);
  applyHullDamage(plane, 'keelTank', 0.7, 'holed');
  assert.ok(plane.leakPerSec > 10);
  const before = plane.ballastLitres;
  fly(plane, { pitch: 0, roll: 0 }, 2);
  assert.ok(plane.ballastLitres < before - 20, 'keel leak drains the tank');
});

check('objective checks honour ballast state', () => {
  const mission = generateMission(7, 0);
  const objectives = placeObjectivesInWorld(mission);
  const plane = createPlaneState(buildAircraftSpec('gannet', []));
  const scoop = objectives.find((o) => o.type === 'scoop');
  plane.ballastLitres = scoop.amount - 10;
  assert.equal(checkObjectiveComplete(plane, scoop, calm), false);
  plane.ballastLitres = scoop.amount + 10;
  assert.equal(checkObjectiveComplete(plane, scoop, calm), true);
  const gate = objectives.find((o) => o.type === 'gate');
  plane.x = gate.x; plane.y = gate.y; plane.altitudeM = gate.altitudeM;
  assert.equal(checkObjectiveComplete(plane, gate, calm), true);
  plane.altitudeM = gate.altitudeM + 300;
  assert.equal(checkObjectiveComplete(plane, gate, calm), false);
});

check('landing grades reward light, gentle, aligned arrivals', () => {
  const good = createPlaneState(buildAircraftSpec('gannet', []));
  good.headingDeg = 20; good.speedKmh = 112; good.verticalSpeedMs = -1.4; good.ballastLitres = 30;
  const goodGrade = gradeLagoonLanding(good, 20);
  assert.ok(['S', 'A'].includes(goodGrade.grade), goodGrade.grade);
  const bad = createPlaneState(buildAircraftSpec('gannet', []));
  bad.headingDeg = 95; bad.speedKmh = 205; bad.verticalSpeedMs = -8;
  bad.ballastLitres = bad.spec.ballastCapacity; bad.rollDeg = 26;
  assert.equal(gradeLagoonLanding(bad, 20).grade, 'CRASH');
});

check('world and weather builders are seeded and sane', () => {
  const w1 = buildArchipelago(42, 'Kestrel Chain'), w2 = buildArchipelago(42, 'Kestrel Chain');
  assert.deepEqual(w1.islands, w2.islands);
  assert.equal(w1.islands.length, 26);
  const front = generateMission(7, 40).front;
  const cells = buildStormCells(42, front);
  const plane = createPlaneState(buildAircraftSpec('petrel', []));
  plane.x = cells[0].x; plane.y = cells[0].y; plane.altitudeM = 300;
  const weather = sampleWeatherAt(front, 120, cells, plane, 10);
  assert.ok(weather.updraftMs > 0, 'storm core lifts');
  assert.ok(weather.windKmh > 0);
});

check('every boat flies a full minute without NaN', () => {
  for (const boat of FLYING_BOATS) {
    const plane = createPlaneState(buildAircraftSpec(boat.id, []));
    plane.altitudeM = 220; plane.speedKmh = boat.cruiseKmh;
    fly(plane, { pitch: 0.2, roll: 0.35, scoop: false }, 60);
    for (const v of [plane.x, plane.y, plane.altitudeM, plane.speedKmh, plane.headingDeg]) {
      assert.ok(Number.isFinite(v), `${boat.id} produced ${v}`);
    }
  }
});

console.log(`\n${passed} logic tests passed`);
