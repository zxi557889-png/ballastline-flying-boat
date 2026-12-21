// BALLASTLINE — scoop the sea to dive, dump it to climb.
// A flying-boat salvage campaign: 9,072 sorties, 14 mission kinds, 6 boats,
// 36 refits, 48 hull faults. This module wires the fleet, campaign, flight
// model, weather, world, audio, input and rendering into the game loop.

import { FLYING_BOATS, REFIT_PACKAGES, buildAircraftSpec } from './aircraft-fleet-and-refits.js';
import { generateMission, campaignCatalogue } from './mission-campaign-generator.js';
import { createPlaneState, stepFlightModel, applyHullDamage, gradeLagoonLanding, ballastFraction } from './ballast-flight-model.js';
import { buildStormCells, sampleWeatherAt } from './storm-weather-and-sea.js';
import { buildArchipelago, placeObjectivesInWorld, checkObjectiveComplete } from './salvage-world-and-gates.js';
import { BallastlineAudio } from './audio-synth-engine.js';
import { FlightControls } from './input-keyboard-mouse.js';
import { loadCareer, saveCareer, recordSortieResult, boatUnlockCost } from './career-save-and-grades.js';
import { drawWorldScene } from './render-chase-view.js';
import {
  drawFlightHud, drawMenuScreen, drawHangarScreen, drawBriefingScreen,
  drawHelpScreen, drawPauseScreen, drawDebriefScreen,
} from './render-cockpit-hud.js';
import { stageScreenshot } from './screenshot-staging.js';
import { clampValue, distance2d, hashSeedText } from './seeded-random-and-noise.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shotName = params.get('shot');
const audio = new BallastlineAudio();
let muted = false;

const REFIT_STATIONS = [...new Set(REFIT_PACKAGES.map((r) => r.station))];

function defaultRefits() {
  return REFIT_STATIONS.map((station) =>
    REFIT_PACKAGES.find((r) => r.station === station && r.grade === 2).id);
}

const state = {
  screen: 'menu', previousScreen: 'menu', time: 0, elapsed: 0, score: 0,
  salvageCoins: 0, camera: 'chase', paused: false, toast: null, debrief: null,
  career: loadCareer(), refitStationIndex: 0, hailTimer: 0, stallTimer: 0,
  boatCosts: Object.fromEntries(FLYING_BOATS.map((b) => [b.id, boatUnlockCost(b)])),
  catalogue: campaignCatalogue(),
};
if (!state.career.chosenRefits || state.career.chosenRefits.length !== REFIT_STATIONS.length) {
  state.career.chosenRefits = defaultRefits();
}

function refreshSpec() {
  state.spec = buildAircraftSpec(state.career.chosenBoat, state.career.chosenRefits);
}
refreshSpec();

function prepareSortie() {
  const sortieIndex = state.career.nextSortieIndex;
  state.mission = generateMission(seed, sortieIndex);
  const worldSeed = hashSeedText(`world:${seed}:${sortieIndex}`);
  state.world = buildArchipelago(worldSeed, state.mission.chain);
  state.objectives = placeObjectivesInWorld(state.mission);
  state.objectiveIndex = 0;
  state.cells = buildStormCells(worldSeed, state.mission.front);
  state.plane = createPlaneState(state.spec);
  state.plane.x = 0; state.plane.y = 950; state.plane.altitudeM = 130;
  state.plane.headingDeg = state.world.homeStripHeadingDeg;
  state.plane.speedKmh = 158; state.plane.throttle = 0.66;
  state.weather = sampleWeatherAt(state.mission.front, state.mission.windHeading, state.cells, state.plane, 0);
  state.elapsed = 0; state.score = 0; state.salvageCoins = 0; state.debrief = null;
  state.toast = { text: state.mission.kind.verb, until: state.time + 4.5 };
}
prepareSortie();
if (shotName) { stageScreenshot(state, shotName); state.weather = sampleWeatherAt(state.mission.front, state.mission.windHeading, state.cells, state.plane, state.time); }

function announce(text) { statusLine.textContent = text; }
function toast(text, seconds = 3.6) { state.toast = { text, until: state.time + seconds }; announce(text); }

function finishSortie(forceCrash = false) {
  const landing = forceCrash
    ? { score: 0, grade: 'CRASH', sinkMs: Math.abs(Math.round(state.plane.verticalSpeedMs * 10) / 10),
        alignmentDeg: 0, verdict: 'The lagoon wins this round. The salvage crew fishes you out.' }
    : gradeLagoonLanding(state.plane, state.world.homeStripHeadingDeg);
  const objectivesDone = state.objectives.filter((o) => o.done).length;
  const { earned } = recordSortieResult(state.career, state.mission, landing, state.salvageCoins, state.elapsed);
  state.debrief = { landing, objectivesDone, earned };
  state.screen = 'debrief';
  audio.splashDown();
  announce(`Sortie complete. Landing grade ${landing.grade}. Earned ${earned} coins.`);
}

function completeCurrentObjective() {
  const objective = state.objectives[state.objectiveIndex];
  objective.done = true;
  state.objectiveIndex += 1;
  const points = objective.type === 'land' ? 400 : 220;
  state.score += points;
  if (objective.type === 'salvage') state.salvageCoins += Math.round(90 * state.spec.salvageScale);
  if (objective.type === 'drop') state.salvageCoins += 55;
  if (objective.type === 'douse') state.salvageCoins += 70;
  audio.objectiveDone();
  if (objective.type === 'gate') audio.gateChime();
  toast(`✓ ${objective.text}  (+${points})`);
  if (objective.type === 'land' || state.objectiveIndex >= state.objectives.length) finishSortie(false);
}

function updateFlight(dt) {
  const input = controls.readFlightInput();
  state.weather = sampleWeatherAt(state.mission.front, state.mission.windHeading, state.cells, state.plane, state.time);
  const wasScooping = state.plane.scooping;
  stepFlightModel(state.plane, input, state.weather, dt);
  state.elapsed += dt;
  audio.updateEngine(state.plane.throttle, state.plane.speedKmh,
    state.plane.scooping, state.plane.dumping, state.mission.front.rain);
  if (state.plane.scooping && !wasScooping) toast('Scooping seawater — getting heavy…', 1.8);

  // Hail chews plates; storm updrafts toss a light boat and damage the wings.
  if (state.weather.inHail) {
    state.hailTimer += dt;
    if (state.hailTimer > 1.6) {
      state.hailTimer = 0;
      const plate = ['portWing', 'starWing', 'bowPlate', 'tailFin'][Math.floor(state.time) % 4];
      const hit = applyHullDamage(state.plane, plate, 0.09, 'dented');
      audio.hullClang(); toast(`Hail! ${hit.label} — trim shifting`, 2.6);
    }
  }
  if (state.plane.stalled) {
    state.stallTimer += dt;
    if (state.stallTimer > 0.9) { state.stallTimer = 0; audio.stallHorn(); }
  }

  // Island collision: clipped peaks dent the plate that met the rock.
  for (const island of state.world.islands) {
    if (island.id === 0) continue;
    const d = distance2d(state.plane.x, state.plane.y, island.x, island.y);
    if (d < island.radiusM * 0.55 && state.plane.altitudeM < island.peakM * 0.8 && state.plane.speedKmh > 60) {
      const hit = applyHullDamage(state.plane, state.plane.rollDeg < 0 ? 'portFloat' : 'starFloat', 0.3, 'buckled');
      audio.hullClang();
      state.plane.altitudeM = island.peakM * 0.85;
      state.plane.verticalSpeedMs = Math.abs(state.plane.verticalSpeedMs) + 3;
      state.plane.speedKmh *= 0.72;
      toast(`Clipped ${island.name}! ${hit.label}`, 3);
      break;
    }
  }

  // Objective progress.
  const objective = state.objectives[state.objectiveIndex];
  if (objective && checkObjectiveComplete(state.plane, objective, state.weather)) {
    completeCurrentObjective();
    return;
  }

  // Touchdown anywhere: graded if it is the lagoon, a crash if it is violent.
  if (state.plane.altitudeM <= 0.5 && state.elapsed > 2) {
    const nearStrip = distance2d(state.plane.x, state.plane.y, 0, 260) < 620;
    const violent = state.plane.verticalSpeedMs < -8.5 || state.plane.speedKmh > 215
      || Math.abs(state.plane.rollDeg) > 34;
    if (violent || state.plane.hullPercent <= 0) { finishSortie(true); return; }
    if (nearStrip) {
      state.objectives.forEach((o) => { if (o.type === 'land') o.done = true; });
      finishSortie(false); return;
    }
    // A gentle sea landing away from home: float, scoop, take off again.
    state.plane.altitudeM = 2;
    state.plane.verticalSpeedMs = 0;
    if (state.plane.speedKmh > 95) {
      const hit = applyHullDamage(state.plane, 'bowPlate', 0.16, 'cracked');
      audio.hullClang(); toast(`Hard splashdown — ${hit.label}. Throttle up to fly off.`, 3);
      state.plane.speedKmh = 88;
    }
  }
  if (state.plane.hullPercent <= 0) finishSortie(true);
}

function refitStationRows() {
  return REFIT_STATIONS.map((station) => {
    const chosenId = state.career.chosenRefits[REFIT_STATIONS.indexOf(station)];
    const chosen = REFIT_PACKAGES.find((r) => r.id === chosenId);
    return { station, currentName: chosen ? chosen.name : '—', grade: chosen ? chosen.grade : 0 };
  });
}

function changeRefitGrade(delta) {
  const station = REFIT_STATIONS[state.refitStationIndex];
  const grades = REFIT_PACKAGES.filter((r) => r.station === station);
  const current = grades.findIndex((r) => r.id === state.career.chosenRefits[state.refitStationIndex]);
  const next = grades[clampValue(current + delta, 0, grades.length - 1)];
  if (next.grade > grades[current].grade && state.career.coins < next.cost) {
    toast(`Need ${next.cost} coins for ${next.name}`, 2.4); return;
  }
  if (next.grade > grades[current].grade) state.career.coins -= next.cost;
  state.career.chosenRefits[state.refitStationIndex] = next.id;
  saveCareer(state.career); refreshSpec(); audio.uiClick();
}

function chooseBoat(index) {
  const boat = FLYING_BOATS[index];
  if (!boat) return;
  if (!state.career.unlockedBoats.includes(boat.id)) {
    const cost = boatUnlockCost(boat);
    if (state.career.coins < cost) { toast(`${boat.name} costs ${cost} coins — fly more sorties`, 2.6); return; }
    state.career.coins -= cost;
    state.career.unlockedBoats.push(boat.id);
    toast(`${boat.fullName} joins the fleet!`, 3);
  }
  state.career.chosenBoat = boat.id;
  saveCareer(state.career); refreshSpec(); audio.uiClick();
}

function handleAction(key) {
  audio.ensureStarted();
  if (key === 'm' && state.screen === 'flying') {
    muted = !muted;
    if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
    return;
  }
  if (state.screen === 'menu') {
    if (key === 'enter') { state.screen = 'hangar'; prepareSortie(); }
    if (key === 'h') { state.previousScreen = 'menu'; state.screen = 'help'; }
  } else if (state.screen === 'hangar') {
    if (key >= '1' && key <= '6') chooseBoat(Number(key) - 1);
    else if (key === 'tab') state.refitStationIndex = (state.refitStationIndex + 1) % REFIT_STATIONS.length;
    else if (key === 'arrowleft') changeRefitGrade(-1);
    else if (key === 'arrowright') changeRefitGrade(1);
    else if (key === 'enter') { prepareSortie(); state.screen = 'briefing'; }
    else if (key === 'escape') state.screen = 'menu';
  } else if (state.screen === 'briefing') {
    if (key === 'enter') { state.screen = 'flying'; state.elapsed = 0; toast(state.mission.kind.verb, 4); }
    if (key === 'escape') state.screen = 'hangar';
  } else if (state.screen === 'flying') {
    if (key === 'p' || key === 'escape') state.screen = 'paused';
    else if (key === 'h') { state.previousScreen = 'flying'; state.screen = 'help'; }
    else if (key === 'c') {
      state.camera = state.camera === 'chase' ? 'cockpit' : state.camera === 'cockpit' ? 'orbit' : 'chase';
      toast(`Camera: ${state.camera}`, 1.6);
    }
  } else if (state.screen === 'paused') {
    if (key === 'p' || key === 'escape') state.screen = 'flying';
    else if (key === 'r') { prepareSortie(); state.screen = 'flying'; }
    else if (key === 'q') { prepareSortie(); state.screen = 'hangar'; }
  } else if (state.screen === 'help') {
    if (key === 'h' || key === 'escape' || key === 'enter') state.screen = state.previousScreen;
  } else if (state.screen === 'debrief') {
    if (key === 'enter') { prepareSortie(); state.screen = 'hangar'; }
    if (key === 'm' || key === 'escape') { prepareSortie(); state.screen = 'menu'; }
  }
}

const controls = new FlightControls(canvas, handleAction);
window.addEventListener('keydown', (e) => { if (e.key === 'Tab') e.preventDefault(); });

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let lastTimestamp = performance.now();
function gameLoop(timestamp) {
  const dt = clampValue((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  if (!shotName) state.time += dt;
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (state.screen === 'flying' && !shotName) updateFlight(dt);
  if (state.screen === 'flying' || state.screen === 'paused' || state.screen === 'menu'
      || state.screen === 'briefing' || state.screen === 'debrief' || state.screen === 'hangar') {
    drawWorldScene(ctx, W, H, state);
  }
  if (state.screen === 'flying' || state.screen === 'paused') drawFlightHud(ctx, W, H, state);
  if (state.screen === 'menu') drawMenuScreen(ctx, W, H, state);
  if (state.screen === 'hangar') drawHangarScreen(ctx, W, H, state, FLYING_BOATS, refitStationRows());
  if (state.screen === 'briefing') drawBriefingScreen(ctx, W, H, state);
  if (state.screen === 'help') { drawWorldScene(ctx, W, H, state); drawHelpScreen(ctx, W, H); }
  if (state.screen === 'paused') drawPauseScreen(ctx, W, H);
  if (state.screen === 'debrief') drawDebriefScreen(ctx, W, H, state);
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
announce(`BALLASTLINE. ${state.catalogue.totalSorties} sorties. Press Enter for the hangar.`);
