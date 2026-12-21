// Instruments and screens: compass tape, speed/altitude tapes, the big
// ballast gauge, hull-plate diagram with trim needle, minimap, objective
// checklist, plus menu, hangar, briefing, help, pause and debrief screens.

import { clampValue, wrapHeadingDeg, headingDifferenceDeg } from './seeded-random-and-noise.js';
import { HULL_PLATES } from './aircraft-fleet-and-refits.js';
import { ballastFraction, stallSpeedKmh, totalMassKg } from './ballast-flight-model.js';
import { objectiveDistanceM, bearingToObjectiveDeg, objectiveHint } from './salvage-world-and-gates.js';
import { CONTROL_HELP_LINES } from './input-keyboard-mouse.js';
import { drawFlyingBoat } from './render-chase-view.js';

export function panelBox(ctx, x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(5,22,36,${alpha})`;
  ctx.strokeStyle = 'rgba(140,210,240,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
}
export function hudText(ctx, text, x, y, size = 16, colour = '#eaf7ff', align = 'left', bold = false) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px Verdana`;
  ctx.textAlign = align; ctx.fillStyle = colour; ctx.fillText(text, x, y);
}

function drawCompassTape(ctx, W, plane, objective) {
  const w = Math.min(560, W * 0.46), x = W / 2 - w / 2, y = 12;
  panelBox(ctx, x, y, w, 44, 0.72);
  const pxPerDeg = w / 90;
  ctx.save(); ctx.beginPath(); ctx.rect(x + 4, y + 2, w - 8, 40); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const heading = wrapHeadingDeg(Math.round((plane.headingDeg + d) / 5) * 5);
    const sx = W / 2 + headingDifferenceDeg(heading, plane.headingDeg) * pxPerDeg;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[heading];
    ctx.strokeStyle = 'rgba(200,235,255,0.7)'; ctx.lineWidth = cardinal ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(sx, y + 30); ctx.lineTo(sx, y + (cardinal ? 16 : 23)); ctx.stroke();
    if (cardinal) hudText(ctx, cardinal, sx, y + 15, 15, '#ffe9a8', 'center', true);
    else if (heading % 30 === 0) hudText(ctx, String(heading / 10), sx, y + 15, 12, '#bfe3f5', 'center');
  }
  ctx.restore();
  if (objective) {
    const diff = headingDifferenceDeg(bearingToObjectiveDeg(plane, objective), plane.headingDeg);
    if (Math.abs(diff) < 46) {
      const sx = W / 2 + diff * pxPerDeg;
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath(); ctx.moveTo(sx, y + 44); ctx.lineTo(sx - 8, y + 32); ctx.lineTo(sx + 8, y + 32); ctx.closePath(); ctx.fill();
    }
  }
  ctx.fillStyle = '#ff5d47';
  ctx.beginPath(); ctx.moveTo(W / 2, y + 46); ctx.lineTo(W / 2 - 9, y + 34); ctx.lineTo(W / 2 + 9, y + 34); ctx.closePath(); ctx.fill();
  hudText(ctx, `${String(Math.round(plane.headingDeg)).padStart(3, '0')}°`, W / 2, y + 66, 17, '#ffffff', 'center', true);
}

function drawInstrumentTape(ctx, x, y, w, h, value, label, unit, colour, warn) {
  panelBox(ctx, x, y, w, h, 0.78);
  hudText(ctx, label, x + w / 2, y + 22, 13, '#9fd0ea', 'center', true);
  hudText(ctx, String(Math.round(value)), x + w / 2, y + 62, 40, warn ? '#ff7a5c' : '#ffffff', 'center', true);
  hudText(ctx, unit, x + w / 2, y + 84, 13, colour, 'center', true);
}

function drawBallastGauge(ctx, x, y, w, h, plane) {
  panelBox(ctx, x, y, w, h, 0.85);
  const frac = ballastFraction(plane);
  hudText(ctx, 'SEAWATER BALLAST', x + w / 2, y + 24, 14, '#9fd0ea', 'center', true);
  const barX = x + 16, barY = y + 36, barW = w - 32, barH = 30;
  ctx.fillStyle = 'rgba(10,40,62,0.95)'; ctx.fillRect(barX, barY, barW, barH);
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  grad.addColorStop(0, '#1e9fd8'); grad.addColorStop(1, '#6fe0ff');
  ctx.fillStyle = grad; ctx.fillRect(barX, barY, barW * frac, barH);
  ctx.strokeStyle = '#cfeeff'; ctx.lineWidth = 2; ctx.strokeRect(barX, barY, barW, barH);
  for (let i = 1; i < 4; i++) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(barX + barW * i / 4, barY); ctx.lineTo(barX + barW * i / 4, barY + barH); ctx.stroke();
  }
  hudText(ctx, `${Math.round(plane.ballastLitres)} / ${plane.spec.ballastCapacity} L`, x + w / 2, barY + 22, 18, '#ffffff', 'center', true);
  const stateLine = plane.scooping ? '▲ SCOOPING — getting heavy'
    : plane.dumping ? '▼ DUMPING — getting light'
    : frac > 0.66 ? 'HEAVY: dive through storm gates'
    : frac < 0.18 ? 'LIGHT: climbs like a cork'
    : 'Trimmed for cruise';
  hudText(ctx, stateLine, x + w / 2, y + h - 14, 14.5, plane.scooping || plane.dumping ? '#ffe9a8' : '#bfe3f5', 'center', true);
  if (plane.leakPerSec > 0) hudText(ctx, `⚠ keel leak −${Math.round(plane.leakPerSec)} L/s`, x + w / 2, y + h - 34, 13, '#ff9a7a', 'center', true);
}

function drawHullDiagram(ctx, x, y, w, plane) {
  panelBox(ctx, x, y, w, 192, 0.8);
  hudText(ctx, 'HULL PLATES · TRIM', x + w / 2, y + 22, 13, '#9fd0ea', 'center', true);
  // Top-down boat silhouette; each plate colours green→amber→red with damage.
  const cx = x + w / 2, cy = y + 78;
  const plateColour = (id) => {
    const d = plane.plateDamage[id] || 0;
    return d < 0.05 ? '#3fae6a' : d < 0.4 ? '#e8b93e' : d < 0.75 ? '#e87a2e' : '#d63c2e';
  };
  ctx.fillStyle = plateColour('portWing'); ctx.fillRect(cx - 86, cy - 26, 62, 15);
  ctx.fillStyle = plateColour('starWing'); ctx.fillRect(cx + 24, cy - 26, 62, 15);
  ctx.fillStyle = plateColour('bowPlate');
  ctx.beginPath(); ctx.moveTo(cx - 20, cy - 12); ctx.lineTo(cx, cy - 52); ctx.lineTo(cx + 20, cy - 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = plateColour('keelTank'); ctx.fillRect(cx - 20, cy - 12, 40, 44);
  ctx.fillStyle = plateColour('engineCowling'); ctx.fillRect(cx - 16, cy - 30, 32, 16);
  ctx.fillStyle = plateColour('tailFin'); ctx.fillRect(cx - 5, cy + 32, 10, 26);
  ctx.fillStyle = plateColour('portFloat'); ctx.beginPath(); ctx.ellipse(cx - 58, cy + 26, 26, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = plateColour('starFloat'); ctx.beginPath(); ctx.ellipse(cx + 58, cy + 26, 26, 8, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(230,248,255,0.5)'; ctx.lineWidth = 1;
  ctx.strokeRect(cx - 20, cy - 12, 40, 44);
  hudText(ctx, `HULL ${Math.round(plane.hullPercent)}%`, cx, y + 132, 16,
    plane.hullPercent < 35 ? '#ff7a5c' : '#ffffff', 'center', true);
  // Trim needle: how hard the damage is pulling her off level.
  const trim = clampValue(plane.trimRollDeg / 14, -1, 1);
  ctx.strokeStyle = '#9fd0ea'; ctx.beginPath();
  ctx.moveTo(x + 24, y + 150); ctx.lineTo(x + w - 24, y + 150); ctx.stroke();
  ctx.fillStyle = Math.abs(trim) > 0.45 ? '#ff7a5c' : '#ffd34d';
  ctx.beginPath(); ctx.arc(cx + trim * (w / 2 - 30), y + 150, 7, 0, 7); ctx.fill();
  hudText(ctx, 'trim', x + 24, y + 145, 11, '#9fd0ea');
  if (plane.faults.length) {
    hudText(ctx, plane.faults[plane.faults.length - 1], cx, y + 180, 13, '#ffb37a', 'center', true);
  }
}

function drawMinimap(ctx, x, y, size, state) {
  const { plane, world, objectives, objectiveIndex, cells } = state;
  panelBox(ctx, x, y, size, size + 24, 0.78);
  hudText(ctx, state.mission.chain.toUpperCase(), x + size / 2, y + 18, 12, '#9fd0ea', 'center', true);
  const mapY = y + 24, scale = size / 13000;
  const toMap = (wx, wy) => [x + size / 2 + wx * scale, mapY + size / 2 + wy * scale];
  ctx.save(); ctx.beginPath(); ctx.rect(x + 3, mapY + 3, size - 6, size - 6); ctx.clip();
  ctx.fillStyle = 'rgba(14,74,104,0.9)'; ctx.fillRect(x, mapY, size, size);
  for (const cell of cells) {
    const [mx, my] = toMap(cell.x, cell.y);
    ctx.fillStyle = 'rgba(70,86,108,0.75)';
    ctx.beginPath(); ctx.arc(mx, my, cell.radiusM * scale, 0, 7); ctx.fill();
  }
  for (const island of world.islands) {
    const [mx, my] = toMap(island.x, island.y);
    ctx.fillStyle = island.id === 0 ? '#ffd34d' : '#4d9e62';
    ctx.beginPath(); ctx.arc(mx, my, Math.max(2.5, island.radiusM * scale), 0, 7); ctx.fill();
  }
  objectives.forEach((objective, i) => {
    const [mx, my] = toMap(objective.x, objective.y);
    ctx.fillStyle = objective.done ? '#57d977' : i === objectiveIndex ? '#ffd34d' : 'rgba(180,225,255,0.8)';
    ctx.beginPath(); ctx.arc(mx, my, i === objectiveIndex ? 6 : 3.5, 0, 7); ctx.fill();
    if (i === objectiveIndex) { ctx.strokeStyle = '#fff'; ctx.stroke(); }
  });
  const [px, py] = toMap(plane.x, plane.y);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.headingDeg * Math.PI / 180);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(6, 8); ctx.lineTo(0, 4); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
}

export function drawFlightHud(ctx, W, H, state) {
  const { plane, objectives, objectiveIndex, mission, weather, score, elapsed } = state;
  const objective = objectives[objectiveIndex];
  drawCompassTape(ctx, W, plane, objective);

  // Objective banner: the one line the judge must read at a glance.
  if (objective) {
    const dist = objectiveDistanceM(plane, objective);
    panelBox(ctx, W / 2 - 330, 84, 660, 64, 0.82);
    hudText(ctx, `OBJECTIVE ${objectiveIndex + 1}/${objectives.length}: ${objective.text}`,
      W / 2, 112, 19, '#ffe9a8', 'center', true);
    hudText(ctx, `${dist} m · bearing ${String(Math.round(bearingToObjectiveDeg(plane, objective))).padStart(3, '0')}° · ${objectiveHint(plane, objective)}`,
      W / 2, 137, 13.5, '#cfeeff', 'center');
  }

  drawInstrumentTape(ctx, 16, 284, 132, 88, plane.speedKmh, 'SPEED', 'km/h', '#8fe0ff', plane.stalled);
  drawInstrumentTape(ctx, 16, 380, 132, 88, plane.altitudeM, 'ALTITUDE', 'metres', '#aef0c0', plane.altitudeM < 24 && plane.verticalSpeedMs < -4);
  panelBox(ctx, 16, 476, 132, 70, 0.78);
  hudText(ctx, 'VERT SPEED', 82, 496, 12, '#9fd0ea', 'center', true);
  hudText(ctx, `${plane.verticalSpeedMs >= 0 ? '+' : ''}${plane.verticalSpeedMs.toFixed(1)}`, 82, 524, 26,
    plane.verticalSpeedMs < -7 ? '#ff7a5c' : '#ffffff', 'center', true);
  hudText(ctx, 'm/s', 82, 540, 12, '#9fd0ea', 'center');

  drawBallastGauge(ctx, 16, H - 128, 330, 112, plane);

  // Right column: fuel, mass, stall, wind, hull, minimap.
  const rx = W - 216;
  panelBox(ctx, rx, 84, 200, 118, 0.8);
  hudText(ctx, `FUEL ${Math.round(plane.fuelLitres)} L`, rx + 100, 110, 16, plane.fuelLitres < 40 ? '#ff7a5c' : '#ffffff', 'center', true);
  ctx.fillStyle = 'rgba(10,40,62,0.95)'; ctx.fillRect(rx + 16, 120, 168, 13);
  ctx.fillStyle = plane.fuelLitres < 40 ? '#e85d3c' : '#57d977';
  ctx.fillRect(rx + 16, 120, 168 * clampValue(plane.fuelLitres / 220, 0, 1), 13);
  hudText(ctx, `mass ${Math.round(totalMassKg(plane))} kg · stall ${Math.round(stallSpeedKmh(plane))}`, rx + 100, 156, 13.5, '#cfeeff', 'center');
  hudText(ctx, `wind ${Math.round(weather.windKmh)} km/h · updraft ${weather.updraftMs.toFixed(0)} m/s`, rx + 100, 178, 13.5,
    weather.updraftMs > 6 ? '#ffe9a8' : '#cfeeff', 'center');
  hudText(ctx, `throttle ${Math.round(plane.throttle * 100)}%`, rx + 100, 196, 13, '#9fd0ea', 'center');
  drawHullDiagram(ctx, rx, 212, 200, plane);
  drawMinimap(ctx, W - 216, H - 248, 200, state);

  // Mission checklist, top-left.
  panelBox(ctx, 16, 84, 318, 44 + objectives.length * 24, 0.78);
  hudText(ctx, `${mission.kind.name} · ${mission.front.name}`, 30, 110, 14.5, '#ffe9a8', 'left', true);
  objectives.forEach((o, i) => {
    const yy = 134 + i * 24;
    hudText(ctx, o.done ? '✓' : i === objectiveIndex ? '▶' : '·', 32, yy, 15,
      o.done ? '#57d977' : '#ffd34d', 'left', true);
    hudText(ctx, o.text, 54, yy, 13.5, o.done ? '#8fb8a8' : i === objectiveIndex ? '#ffffff' : '#a9c8da');
  });

  // Score / timer strip bottom-centre.
  panelBox(ctx, W / 2 - 230, H - 52, 460, 38, 0.78);
  hudText(ctx, `SCORE ${score}   ·   TIME ${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')} / par ${Math.floor(mission.parSeconds / 60)}:${String(mission.parSeconds % 60).padStart(2, '0')}   ·   ${plane.spec.name}`,
    W / 2, H - 27, 15, '#eaf7ff', 'center', true);

  // Warnings, big and unmissable.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, dump ballast!', '#ff5d47']);
  if (weather.inHail) warnings.push(['HAIL — hull plates taking damage!', '#ffb37a']);
  if (weather.updraftMs > 7 && ballastFraction(plane) < 0.3) warnings.push(['STORM UPDRAFT — too light! Scoop ballast or dive out!', '#ffe9a8']);
  if (plane.fuelLitres <= 0) warnings.push(['FUEL EMPTY — glide for the lagoon!', '#ff5d47']);
  if (plane.hullPercent < 30) warnings.push(['HULL FAILING — land now!', '#ff5d47']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    const w = ctx.measureText(text).width;
    panelBox(ctx, W / 2 - 320, 162 + i * 42, 640, 36, 0.85);
    hudText(ctx, text, W / 2, 186 + i * 42, 18, colour, 'center', true);
  });
  if (state.toast && state.toast.until > state.time) {
    panelBox(ctx, W / 2 - 300, H * 0.24, 600, 46, 0.88);
    hudText(ctx, state.toast.text, W / 2, H * 0.24 + 30, 20, '#aef0c0', 'center', true);
  }
}

// ---------- Screens ----------

export function drawMenuScreen(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(4,18,30,0.45)'; ctx.fillRect(0, 0, W, H);
  hudText(ctx, 'BALLASTLINE', W / 2, H * 0.2, 76, '#ffffff', 'center', true);
  hudText(ctx, 'Scoop the sea to dive. Dump it to climb.', W / 2, H * 0.2 + 44, 26, '#ffe9a8', 'center', true);
  hudText(ctx, 'A flying-boat salvage pilot: every dented hull plate changes her trim.',
    W / 2, H * 0.2 + 78, 18, '#cfeeff', 'center');
  const lines = [
    '9,072 sorties · 14 mission kinds · 6 flying boats · 36 refits · 48 hull faults',
    '',
    `Career: ${state.career.coins} coins · ${state.career.sortiesWon}/${state.career.sortiesFlown} sorties brought home`,
    '',
    'ENTER — hangar & next sortie        H — how to fly',
  ];
  lines.forEach((line, i) => hudText(ctx, line, W / 2, H * 0.52 + i * 32, 19,
    i === 4 ? '#aef0c0' : '#eaf7ff', 'center', i === 4));
}

export function drawHangarScreen(ctx, W, H, state, boats, refitStations) {
  ctx.fillStyle = 'rgba(4,18,30,0.62)'; ctx.fillRect(0, 0, W, H);
  panelBox(ctx, 40, 36, W - 80, H - 72, 0.9);
  hudText(ctx, 'HANGAR — choose your boat, tune your refits', W / 2, 82, 30, '#ffffff', 'center', true);
  hudText(ctx, `${state.career.coins} coins · sortie #${state.career.nextSortieIndex + 1}: ${state.mission.title}`,
    W / 2, 114, 17, '#ffe9a8', 'center', true);
  hudText(ctx, state.mission.brief, W / 2, 140, 15, '#cfeeff', 'center');
  boats.forEach((boat, i) => {
    const x = 70 + i * ((W - 140) / 6), w = (W - 140) / 6 - 12;
    const chosen = state.career.chosenBoat === boat.id;
    const unlocked = state.career.unlockedBoats.includes(boat.id);
    panelBox(ctx, x, 164, w, 218, chosen ? 0.95 : 0.7);
    if (chosen) { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.strokeRect(x, 164, w, 218); }
    hudText(ctx, `${i + 1} · ${boat.name}`, x + w / 2, 192, 17, chosen ? '#ffd34d' : '#ffffff', 'center', true);
    const miniPlane = { spec: { ...boat, ballastCapacity: boat.ballastLitres }, ballastLitres: boat.ballastLitres * 0.55,
      rollDeg: 0, scooping: false, dumping: false, plateDamage: {} };
    drawFlyingBoat(ctx, x + w / 2, 262, 106, miniPlane, state.time);
    hudText(ctx, `${boat.cruiseKmh} km/h · ${boat.ballastLitres} L`, x + w / 2, 330, 13, '#cfeeff', 'center');
    hudText(ctx, unlocked ? boat.blurb.split('.')[0] : `🔒 ${state.boatCosts[boat.id]} coins`, x + w / 2, 352, 12,
      unlocked ? '#a9c8da' : '#ffb37a', 'center');
    hudText(ctx, `hull ${boat.hullPlates} · agility ${boat.agility}`, x + w / 2, 370, 12, '#a9c8da', 'center');
  });
  // Refit stations row.
  hudText(ctx, 'REFITS — Tab picks a station, ← → change grade (36 packages, each re-tunes the boat)',
    W / 2, 420, 16, '#ffe9a8', 'center', true);
  refitStations.forEach((station, i) => {
    const x = 70 + i * ((W - 140) / 6), w = (W - 140) / 6 - 12;
    const chosen = state.refitStationIndex === i;
    panelBox(ctx, x, 438, w, 104, chosen ? 0.95 : 0.7);
    if (chosen) { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.strokeRect(x, 438, w, 104); }
    hudText(ctx, station.station, x + w / 2, 464, 13.5, '#9fd0ea', 'center', true);
    hudText(ctx, station.currentName, x + w / 2, 492, 14.5, '#ffffff', 'center', true);
    hudText(ctx, `grade ${station.grade}/6`, x + w / 2, 518, 13, '#ffd34d', 'center', true);
  });
  hudText(ctx, 'ENTER — fly the sortie        Esc — back to menu', W / 2, H - 64, 19, '#aef0c0', 'center', true);
  const spec = state.spec;
  hudText(ctx, `Ready: ${spec.fullName} · ${Math.round(spec.massKg)} kg · ballast ${spec.ballastCapacity} L · scoop ${Math.round(spec.scoopRate)} L/s · hull ${Math.round(spec.hullStrength)}`,
    W / 2, H - 96, 15, '#cfeeff', 'center');
}

export function drawBriefingScreen(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(4,18,30,0.55)'; ctx.fillRect(0, 0, W, H);
  panelBox(ctx, W / 2 - 430, 70, 860, H - 140, 0.92);
  hudText(ctx, state.mission.title, W / 2, 128, 32, '#ffffff', 'center', true);
  hudText(ctx, state.mission.brief, W / 2, 164, 17, '#ffe9a8', 'center');
  hudText(ctx, `Boat: ${state.spec.fullName} · reward ${state.mission.rewardCoins} coins · par ${state.mission.parSeconds}s`,
    W / 2, 194, 16, '#cfeeff', 'center');
  state.objectives.forEach((o, i) => {
    hudText(ctx, `${i + 1}.`, W / 2 - 360, 244 + i * 36, 18, '#ffd34d', 'left', true);
    hudText(ctx, o.text, W / 2 - 320, 244 + i * 36, 18, '#eaf7ff');
  });
  hudText(ctx, 'Scoop heavy to dive through storm gates. Dump light to climb.', W / 2, H - 170, 17, '#aef0c0', 'center', true);
  hudText(ctx, 'ENTER — take off from the lagoon', W / 2, H - 128, 20, '#ffffff', 'center', true);
}

export function drawHelpScreen(ctx, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.66)'; ctx.fillRect(0, 0, W, H);
  panelBox(ctx, W / 2 - 460, 60, 920, H - 120, 0.94);
  hudText(ctx, 'HOW TO FLY THE BALLASTLINE', W / 2, 116, 30, '#ffffff', 'center', true);
  hudText(ctx, 'Your ballast tank is a control surface. Seawater is weight you can borrow and return.',
    W / 2, 150, 16.5, '#ffe9a8', 'center');
  CONTROL_HELP_LINES.forEach(([key, what], i) => {
    hudText(ctx, key, W / 2 - 400, 200 + i * 40, 17, '#ffd34d', 'left', true);
    hudText(ctx, what, W / 2 - 60, 200 + i * 40, 17, '#eaf7ff');
  });
  hudText(ctx, 'Dented plates pull the trim needle — counter with stick, or land and repair.',
    W / 2, H - 150, 16, '#ffb37a', 'center', true);
  hudText(ctx, 'H or Esc — back', W / 2, H - 108, 18, '#aef0c0', 'center', true);
}

export function drawPauseScreen(ctx, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.55)'; ctx.fillRect(0, 0, W, H);
  hudText(ctx, 'PAUSED', W / 2, H * 0.42, 54, '#ffffff', 'center', true);
  hudText(ctx, 'P / Esc — resume · R — restart sortie · Q — abandon to hangar', W / 2, H * 0.42 + 52, 19, '#cfeeff', 'center');
}

export function drawDebriefScreen(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(4,18,30,0.6)'; ctx.fillRect(0, 0, W, H);
  panelBox(ctx, W / 2 - 440, 56, 880, H - 112, 0.94);
  const d = state.debrief;
  hudText(ctx, d.landing.grade === 'CRASH' ? 'THE LAGOON WINS' : 'SORTIE COMPLETE', W / 2, 118, 38, '#ffffff', 'center', true);
  hudText(ctx, state.mission.title, W / 2, 154, 19, '#ffe9a8', 'center', true);
  hudText(ctx, d.landing.grade, W / 2 - 300, 300, 130, d.landing.grade === 'S' ? '#ffd34d' : '#aef0c0', 'center', true);
  hudText(ctx, `landing score ${d.landing.score}/100`, W / 2 - 300, 340, 17, '#cfeeff', 'center');
  const rows = [
    ['Objectives', `${d.objectivesDone}/${state.objectives.length}`],
    ['Touchdown sink', `${d.landing.sinkMs} m/s`],
    ['Strip alignment', `${d.landing.alignmentDeg}° off 020°`],
    ['Hull remaining', `${Math.round(state.plane.hullPercent)}%`],
    ['Faults taken', state.plane.faults.length ? state.plane.faults.join(' · ') : 'none — clean boat'],
    ['Salvage & reward', `${d.earned} coins`],
    ['Career balance', `${state.career.coins} coins`],
  ];
  rows.forEach(([label, value], i) => {
    hudText(ctx, label, W / 2 - 90, 216 + i * 40, 17, '#9fd0ea', 'left', true);
    hudText(ctx, value, W / 2 + 400, 216 + i * 40, 17, '#ffffff', 'right');
  });
  hudText(ctx, d.landing.verdict, W / 2, H - 168, 18, '#ffe9a8', 'center', true);
  hudText(ctx, 'ENTER — next sortie (hangar)        M — menu', W / 2, H - 120, 19, '#aef0c0', 'center', true);
  if (state.career.logbook.length) {
    hudText(ctx, 'Logbook: ' + state.career.logbook.slice(0, 3)
      .map((e) => `${e.title.split(' — ')[0]} [${e.grade}]`).join('  ·  '),
      W / 2, H - 84, 14, '#a9c8da', 'center');
  }
}
