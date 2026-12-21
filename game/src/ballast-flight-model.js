// The heart of BALLASTLINE: a flight model where seawater ballast is a control
// surface. Scoop it and you are heavy — you dive through updrafts and storm
// gates that would toss a light boat away. Dump it and you climb like a cork.
// Every dented hull plate adds its own trim bias you must fly against.

import { clampValue, wrapHeadingDeg, degreesToRadians } from './seeded-random-and-noise.js';
import { HULL_PLATES, FAULT_KINDS } from './aircraft-fleet-and-refits.js';

export function createPlaneState(spec) {
  return {
    spec, x: 0, y: 0, altitudeM: 140, headingDeg: 0, pitchDeg: 0, rollDeg: 0,
    speedKmh: 150, verticalSpeedMs: 0, throttle: 0.62,
    ballastLitres: 0, fuelLitres: 220, hullPercent: 100,
    plateDamage: Object.fromEntries(HULL_PLATES.map((p) => [p.id, 0])),
    faults: [], scooping: false, dumping: false, stalled: false,
    trimRollDeg: 0, trimPitchDeg: 0, leakPerSec: 0, airborne: true, splashed: false,
  };
}

export function totalMassKg(plane) {
  return plane.spec.massKg + plane.ballastLitres + plane.fuelLitres * 0.72;
}
export function ballastFraction(plane) {
  return clampValue(plane.ballastLitres / plane.spec.ballastCapacity, 0, 1);
}
// Heavier boats stall faster: a full tank raises the stall speed for real.
export function stallSpeedKmh(plane) {
  const load = totalMassKg(plane) / plane.spec.massKg;
  const wingDamage = (plane.plateDamage.portWing + plane.plateDamage.starWing) * 0.05;
  return plane.spec.stallKmh * Math.sqrt(load) * (1 + wingDamage);
}

// Recompute trim biases from every dented plate: this is the number the HUD
// trim needle shows and the bias the pilot must counter with stick and rudder.
export function recomputeTrimFromDamage(plane) {
  let roll = 0, pitch = 0, leak = 0, drag = 0, liftLoss = 0, powerLoss = 0;
  for (const plate of HULL_PLATES) {
    const d = plane.plateDamage[plate.id] || 0;
    if (!d) continue;
    roll += (plate.rollBias || 0) * d * 9;
    pitch += (plate.pitchBias || 0) * d * 7;
    leak += (plate.leakPerSec || 0) * d;
    drag += (plate.drag || 0) * d;
    liftLoss += (plate.liftLoss || 0) * d;
    powerLoss += (plate.powerLoss || 0) * d;
  }
  plane.trimRollDeg = roll; plane.trimPitchDeg = pitch; plane.leakPerSec = leak;
  plane.damageDrag = drag; plane.liftLoss = liftLoss; plane.powerLoss = powerLoss;
  return plane;
}

// Deal one of the 48 faults to a plate. Severity 0..1 per plate; the fault
// label is kept for the debrief and the hull diagram on the HUD.
export function applyHullDamage(plane, plateId, amount, faultKind) {
  const plate = HULL_PLATES.find((p) => p.id === plateId) || HULL_PLATES[0];
  const before = plane.plateDamage[plate.id] || 0;
  plane.plateDamage[plate.id] = clampValue(before + amount, 0, 1);
  plane.hullPercent = clampValue(plane.hullPercent - amount * 26 * (100 / plane.spec.hullStrength), 0, 100);
  const kind = faultKind || FAULT_KINDS[Math.min(FAULT_KINDS.length - 1, Math.floor(plane.plateDamage[plate.id] * FAULT_KINDS.length))];
  const label = `${plate.name} ${kind}`;
  if (!plane.faults.includes(label)) plane.faults.push(label);
  recomputeTrimFromDamage(plane);
  return { plate, kind, label, hullPercent: plane.hullPercent };
}

// One physics step. input: {pitch, roll, throttleDelta, scoop, dump}
// env: {windKmh, windHeadingDeg, gustKmh, updraftMs, seaState}
export function stepFlightModel(plane, input, env, dt) {
  const spec = plane.spec;
  recomputeTrimFromDamage(plane);
  const mass = totalMassKg(plane);
  const loadFactor = mass / spec.massKg;

  // --- Ballast: scoop low over the sea, dump anywhere. The core verb. ---
  plane.scooping = false; plane.dumping = false;
  if (input.scoop && plane.altitudeM < 26 && plane.speedKmh > 70) {
    const gained = Math.min(spec.scoopRate * dt, spec.ballastCapacity - plane.ballastLitres);
    if (gained > 0) { plane.ballastLitres += gained; plane.scooping = true; }
  }
  if (input.dump && plane.ballastLitres > 0) {
    plane.ballastLitres = Math.max(0, plane.ballastLitres - 520 * dt);
    plane.dumping = true;
  }
  if (plane.leakPerSec > 0) plane.ballastLitres = Math.max(0, plane.ballastLitres - plane.leakPerSec * dt);

  // --- Attitude: stick fights trim bias; agility and mass set the rates. ---
  const authority = spec.agilityScale * spec.trimAuthority / Math.sqrt(loadFactor);
  plane.rollDeg += ((input.roll * 52 + plane.trimRollDeg) - plane.rollDeg) * clampValue(dt * 2.6 * authority, 0, 1);
  plane.pitchDeg += ((input.pitch * 24 + plane.trimPitchDeg) - plane.pitchDeg) * clampValue(dt * 2.2 * authority, 0, 1);
  plane.headingDeg = wrapHeadingDeg(plane.headingDeg + Math.sin(degreesToRadians(plane.rollDeg)) * 26 * dt * authority);

  // --- Speed: thrust vs drag vs gravity along the flight path. ---
  plane.throttle = clampValue(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const power = plane.fuelLitres > 0 ? plane.throttle * spec.powerScale * (1 - (plane.powerLoss || 0)) : 0;
  const thrustAccel = power * spec.engineKw * 3.4 / mass;
  const dragAccel = (0.00042 * plane.speedKmh * plane.speedKmh / loadFactor) * spec.dragScale * (1 + (plane.damageDrag || 0));
  const gravityAccel = -Math.sin(degreesToRadians(plane.pitchDeg)) * 9.81 * 3.6;
  const scoopDrag = plane.scooping ? 14 : 0;
  plane.speedKmh = clampValue(plane.speedKmh + (thrustAccel * 3.6 - dragAccel + gravityAccel - scoopDrag) * dt, 0, 340);
  plane.fuelLitres = Math.max(0, plane.fuelLitres - plane.throttle * spec.fuelBurnScale * dt * 0.55);

  // --- Vertical: lift from speed and wing, weight from ballast, updrafts
  // toss a light boat but a heavy one punches straight through them. ---
  const stall = stallSpeedKmh(plane);
  plane.stalled = plane.speedKmh < stall && plane.altitudeM > 4;
  const liftRatio = clampValue((plane.speedKmh / stall) ** 2, 0, 1.9) * (1 - (plane.liftLoss || 0));
  const pitchClimb = Math.sin(degreesToRadians(plane.pitchDeg)) * plane.speedKmh / 3.6;
  const sinkWhenHeavy = (loadFactor - 1) * 10.5;
  const updraftEffect = (env.updraftMs || 0) / loadFactor;
  const targetVs = plane.stalled
    ? -9 - (stall - plane.speedKmh) * 0.12
    : pitchClimb * clampValue(liftRatio, 0.25, 1.15) - sinkWhenHeavy + updraftEffect;
  plane.verticalSpeedMs += (targetVs - plane.verticalSpeedMs) * clampValue(dt * 1.9, 0, 1);
  plane.altitudeM += plane.verticalSpeedMs * dt;

  // --- Ground track: heading plus wind drift. ---
  const speedMs = plane.speedKmh / 3.6;
  const windMs = (env.windKmh || 0) / 3.6;
  plane.x += (Math.sin(degreesToRadians(plane.headingDeg)) * speedMs
    + Math.sin(degreesToRadians(env.windHeadingDeg || 0)) * windMs * 0.55) * dt;
  plane.y += (-Math.cos(degreesToRadians(plane.headingDeg)) * speedMs
    - Math.cos(degreesToRadians(env.windHeadingDeg || 0)) * windMs * 0.55) * dt;

  if (plane.altitudeM <= 0) { plane.altitudeM = 0; plane.airborne = false; }
  else plane.airborne = true;
  return plane;
}

// Grade a lagoon touchdown: sink rate, speed, alignment and ballast state.
// Dumping before landing is seamanship; arriving heavy and fast is a crash.
export function gradeLagoonLanding(plane, stripHeadingDeg) {
  const sink = Math.abs(Math.min(0, plane.verticalSpeedMs));
  const alignment = Math.abs(((plane.headingDeg - stripHeadingDeg + 540) % 360) - 180);
  const heavy = ballastFraction(plane);
  let score = 100 - sink * 11 - Math.max(0, plane.speedKmh - 125) * 0.55
    - alignment * 0.9 - heavy * 22 - Math.abs(plane.rollDeg) * 0.7;
  score = Math.round(clampValue(score, 0, 100));
  const grade = score >= 88 ? 'S' : score >= 74 ? 'A' : score >= 58 ? 'B' : score >= 40 ? 'C' : 'CRASH';
  return {
    score, grade, sinkMs: Math.round(sink * 10) / 10, alignmentDeg: Math.round(alignment),
    verdict: grade === 'S' ? 'Greased it onto the lagoon. The harbour master applauds.'
      : grade === 'A' ? 'A proper seamanlike arrival.'
      : grade === 'B' ? 'Down safely, with a bounce and a story.'
      : grade === 'C' ? 'Heavy arrival. The hull plates felt that one.'
      : 'The lagoon wins this round.',
  };
}
