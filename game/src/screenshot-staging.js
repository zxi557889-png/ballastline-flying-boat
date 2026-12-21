// Deterministic screenshot staging (?shot=cover|storm|campaign|landing):
// real gameplay states — mid-sortie, ballast aboard, objectives part-done,
// weather up — arranged so each frame shows the game at its most complete.

import { applyHullDamage } from './ballast-flight-model.js';
import { WEATHER_FRONTS } from './mission-campaign-generator.js';
import { degreesToRadians } from './seeded-random-and-noise.js';

function placePlaneBeforeObjective(state, objectiveIndex, distanceM, altitudeM, headingOffsetDeg = 0) {
  const objective = state.objectives[objectiveIndex];
  state.objectiveIndex = objectiveIndex;
  state.objectives.forEach((o, i) => { o.done = i < objectiveIndex; });
  const bearing = Math.atan2(objective.x, -objective.y) * 180 / Math.PI;
  const heading = ((bearing + headingOffsetDeg) % 360 + 360) % 360;
  state.plane.headingDeg = heading;
  state.plane.x = objective.x - Math.sin(degreesToRadians(heading)) * distanceM;
  state.plane.y = objective.y + Math.cos(degreesToRadians(heading)) * distanceM;
  state.plane.altitudeM = altitudeM;
  return objective;
}

// Scatter real world dressing ahead of the nose so the frame is dense:
// islands left and right, a ship under the wing, a wreck, a fire ashore.
function dressTheFrame(state) {
  const { plane, world } = state;
  const h = degreesToRadians(plane.headingDeg);
  const ahead = (dist, side) => ({
    x: plane.x + Math.sin(h) * dist + Math.cos(h) * side,
    y: plane.y - Math.cos(h) * dist + Math.sin(h) * side,
  });
  const spots = [ahead(3400, -2200), ahead(4300, 2400), ahead(5600, -900), ahead(2900, 3000)];
  spots.forEach((spot, i) => {
    const island = world.islands[i + 2];
    island.x = spot.x; island.y = spot.y;
    island.radiusM = 470 + i * 90; island.peakM = 120 + i * 28;
    island.lighthouse = i === 1; island.village = i === 0;
  });
  Object.assign(world.ships[0], ahead(1350, -620), { headingDeg: plane.headingDeg + 40 });
  Object.assign(world.ships[1], ahead(2600, 900), { headingDeg: plane.headingDeg - 70 });
  Object.assign(world.wrecks[0], ahead(980, 540));
  Object.assign(world.rafts[0], ahead(1150, -380));
  Object.assign(world.fires[0], ahead(2300, -1250));
  const cellDist = state.mission.front.rain > 0.3 ? 1150 : 6400;
  state.cells.forEach((cell, i) => {
    const spot = ahead(cellDist + i * 900, (i % 2 ? -1 : 1) * (520 + i * 700));
    cell.x = spot.x; cell.y = spot.y;
  });
  state.cells[0].radiusM = 1050;
}

export function stageScreenshot(state, shotName) {
  state.time = 42.5;
  state.elapsed = 96;
  state.score = 1450;
  state.salvageCoins = 260;
  if (shotName === 'campaign') {
    state.screen = 'hangar';
    state.career.coins = 1840;
    state.career.sortiesWon = 17; state.career.sortiesFlown = 21;
    state.career.unlockedBoats = ['tern', 'gannet', 'petrel', 'skua'];
    return state;
  }
  state.screen = 'flying';
  state.paused = false;
  if (shotName === 'storm') {
    state.mission.front = WEATHER_FRONTS.find((f) => f.id === 'monsoon');
    const gateIndex = state.objectives.findIndex((o) => o.type === 'gate');
    const idx = gateIndex >= 0 ? gateIndex : 1;
    const objective = placePlaneBeforeObjective(state, idx, 545, state.objectives[idx].altitudeM + 26);
    objective.altitudeM = state.plane.altitudeM - 10;
    state.camera = 'cockpit';
    state.plane.ballastLitres = state.spec.ballastCapacity * 0.82;
    state.plane.speedKmh = 214; state.plane.throttle = 0.88;
    state.plane.rollDeg = -13; state.plane.pitchDeg = -4;
    state.plane.verticalSpeedMs = -3.4;
    applyHullDamage(state.plane, 'portWing', 0.42, 'torn');
    applyHullDamage(state.plane, 'keelTank', 0.3, 'cracked');
    state.toast = null;
  } else if (shotName === 'landing') {
    const last = state.objectives.length - 1;
    placePlaneBeforeObjective(state, last, 1050, 86);
    state.plane.headingDeg = state.world.homeStripHeadingDeg;
    state.plane.x = -Math.sin(degreesToRadians(20)) * 1050;
    state.plane.y = 260 + Math.cos(degreesToRadians(20)) * 1050;
    state.camera = 'chase';
    state.plane.ballastLitres = state.spec.ballastCapacity * 0.08;
    state.plane.speedKmh = 118; state.plane.throttle = 0.34;
    state.plane.pitchDeg = -3; state.plane.verticalSpeedMs = -2.1;
    state.plane.dumping = true;
    applyHullDamage(state.plane, 'starFloat', 0.28, 'dented');
    state.toast = null;
    state.world.islands[0].radiusM = 340; state.world.islands[0].peakM = 52;
  } else { // cover: the signature moment — heavy, scooping spray still flying, gate ahead
    const gateIndex = state.objectives.findIndex((o) => o.type === 'gate');
    const idx = gateIndex >= 0 ? gateIndex : 1;
    const objective = placePlaneBeforeObjective(state, idx, 545, state.objectives[idx].altitudeM + 18);
    objective.altitudeM = state.plane.altitudeM - 6;
    state.camera = 'chase';
    state.plane.ballastLitres = state.spec.ballastCapacity * 0.74;
    state.plane.speedKmh = 196; state.plane.throttle = 0.8;
    state.plane.rollDeg = 9; state.plane.pitchDeg = 2;
    state.plane.verticalSpeedMs = 1.6;
    state.plane.dumping = false; state.plane.scooping = false;
    applyHullDamage(state.plane, 'portFloat', 0.24, 'dented');
    state.toast = null;
  }
  dressTheFrame(state);
  return state;
}
