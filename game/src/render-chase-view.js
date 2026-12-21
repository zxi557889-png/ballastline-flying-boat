// Chase / cockpit rendering: a projected archipelago — sea, island chains,
// storm cells, wrecks, rafts, ships, objective rings and the home lagoon —
// with the flying boat large in frame and its ballast state visible on her.

import { clampValue, degreesToRadians, fractalNoise2d } from './seeded-random-and-noise.js';

function makeProjector(W, H, plane) {
  const h = degreesToRadians(plane.headingDeg);
  const fwdX = Math.sin(h), fwdY = -Math.cos(h), rightX = Math.cos(h), rightY = Math.sin(h);
  const focal = W * 0.92;
  const horizonY = H * 0.47 + plane.pitchDeg * H * 0.012;
  const rollRad = degreesToRadians(-plane.rollDeg * 0.55);
  return function project(worldX, worldY, altitudeM) {
    const dx = worldX - plane.x, dy = worldY - plane.y;
    const forward = dx * fwdX + dy * fwdY;
    const right = dx * rightX + dy * rightY;
    if (forward < 18) return null;
    let sx = W / 2 + (right / forward) * focal;
    let sy = horizonY - ((altitudeM - plane.altitudeM) / forward) * focal;
    const cx = W / 2, cy = H * 0.52;
    const rx = sx - cx, ry = sy - cy;
    sx = cx + rx * Math.cos(rollRad) - ry * Math.sin(rollRad);
    sy = cy + rx * Math.sin(rollRad) + ry * Math.cos(rollRad);
    return { x: sx, y: sy, forward, scale: focal / forward };
  };
}

function drawSkyAndSea(ctx, W, H, state) {
  const { plane, mission, time } = state;
  const front = mission.front;
  const horizonY = H * 0.47 + plane.pitchDeg * H * 0.012;
  const light = front.light;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (front.id === 'night') { sky.addColorStop(0, '#0a1633'); sky.addColorStop(1, '#274b73'); }
  else if (front.id === 'golden' || front.id === 'dawn-mist') { sky.addColorStop(0, '#7fb2d9'); sky.addColorStop(0.7, '#f6c98a'); sky.addColorStop(1, '#ffd9a0'); }
  else if (front.rain > 0.5) { sky.addColorStop(0, '#3d5266'); sky.addColorStop(1, '#7d97a8'); }
  else { sky.addColorStop(0, '#2e7fc2'); sky.addColorStop(0.65, '#79bfe0'); sky.addColorStop(1, '#cfeef2'); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizonY + 2);

  // Sun or moon, swinging with heading so turns feel real.
  const sunAngle = ((140 - plane.headingDeg + 540) % 360) - 180;
  const sunX = W / 2 + sunAngle * W * 0.004, sunY = horizonY - H * (front.id === 'golden' ? 0.1 : 0.3);
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  glow.addColorStop(0, front.id === 'night' ? 'rgba(220,232,255,0.9)' : 'rgba(255,244,190,0.95)');
  glow.addColorStop(1, 'rgba(255,244,190,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sunX, sunY, 130, 0, 7); ctx.fill();
  ctx.fillStyle = front.id === 'night' ? '#e8efff' : '#fff3b0';
  ctx.beginPath(); ctx.arc(sunX, sunY, front.id === 'night' ? 24 : 34, 0, 7); ctx.fill();
  if (front.id === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 90; i++) {
      const sx = (i * 173.3 + plane.headingDeg * 2) % W, sy = (i * 97.7) % (horizonY * 0.9);
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  // Cloud banks: layered ellipses drifting against the heading.
  const cloudAlpha = 0.25 + front.cloud * 0.6;
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 9; i++) {
      const seedX = i * 331 + layer * 977;
      const cx = ((seedX - plane.headingDeg * (3 + layer * 2) - time * (4 + layer * 3)) % (W + 420) + W + 420) % (W + 420) - 210;
      const cy = horizonY - H * (0.34 - layer * 0.09) + Math.sin(seedX) * 16;
      const rw = 120 + layer * 70 + (i % 3) * 46;
      ctx.fillStyle = front.rain > 0.5
        ? `rgba(52,66,82,${cloudAlpha})` : `rgba(255,255,255,${cloudAlpha * (0.55 + layer * 0.16)})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rw * 0.24, 0, 0, 7);
      ctx.ellipse(cx + rw * 0.4, cy - rw * 0.1, rw * 0.6, rw * 0.2, 0, 0, 7);
      ctx.ellipse(cx - rw * 0.45, cy - rw * 0.06, rw * 0.55, rw * 0.18, 0, 0, 7);
      ctx.fill();
    }
  }

  // Sea: gradient plus moving swell lines that speed up as you descend.
  const sea = ctx.createLinearGradient(0, horizonY, 0, H);
  if (front.id === 'night') { sea.addColorStop(0, '#14324f'); sea.addColorStop(1, '#081c30'); }
  else if (front.rain > 0.5) { sea.addColorStop(0, '#3f6d7d'); sea.addColorStop(1, '#1d4256'); }
  else { sea.addColorStop(0, '#3fa7b8'); sea.addColorStop(0.4, '#1e7f9e'); sea.addColorStop(1, '#0d4f73'); }
  ctx.fillStyle = sea; ctx.fillRect(0, horizonY, W, H - horizonY);
  ctx.strokeStyle = `rgba(255,255,255,${0.1 + light * 0.16})`; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const t = ((i / 26) + (time * 0.03 + plane.y * 0.00004) % (1 / 26)) % 1;
    const y = horizonY + Math.pow(t, 1.9) * (H - horizonY);
    const wobble = Math.sin(i * 2.7 + time * 1.4) * 26 * t;
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 90) {
      const yy = y + Math.sin(x * 0.012 + i * 1.9 + time * 2) * 3.2 * (0.3 + t);
      if (x === -40) ctx.moveTo(x + wobble, yy); else ctx.lineTo(x + wobble, yy);
    }
    ctx.globalAlpha = 0.25 + t * 0.75; ctx.stroke(); ctx.globalAlpha = 1;
  }
  // Sun glitter path on the water.
  ctx.fillStyle = front.id === 'night' ? 'rgba(200,220,255,0.13)' : 'rgba(255,236,170,0.20)';
  ctx.beginPath();
  ctx.moveTo(sunX - 26, horizonY); ctx.lineTo(sunX + 26, horizonY);
  ctx.lineTo(sunX + 150, H); ctx.lineTo(sunX - 150, H); ctx.closePath(); ctx.fill();
  return horizonY;
}

function drawIsland(ctx, p, island, plane) {
  const w = island.radiusM * p.scale * 1.12;
  if (w < 6 || p.x < -w || p.x > ctx.canvas.width + w) return;
  const peakH = island.peakM * p.scale * 0.9;
  // Sand rim, green body, rocky peak.
  ctx.fillStyle = '#e6d29a';
  ctx.beginPath(); ctx.ellipse(p.x, p.y, w, Math.max(3, w * 0.13), 0, 0, 7); ctx.fill();
  ctx.fillStyle = `hsl(${128 + island.hueShift},42%,${30 + (island.id % 4) * 4}%)`;
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.92, p.y);
  ctx.quadraticCurveTo(p.x - w * 0.4, p.y - peakH * 0.75, p.x, p.y - peakH);
  ctx.quadraticCurveTo(p.x + w * 0.45, p.y - peakH * 0.7, p.x + w * 0.92, p.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(90,80,70,0.85)';
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.2, p.y - peakH * 0.78); ctx.lineTo(p.x, p.y - peakH);
  ctx.lineTo(p.x + w * 0.22, p.y - peakH * 0.74); ctx.closePath(); ctx.fill();
  // Palm dots and village lights sell the scale.
  ctx.fillStyle = '#14532d';
  for (let i = 0; i < Math.min(island.palms, 18); i++) {
    const px = p.x + Math.sin(i * 12.9898 + island.id) * w * 0.72;
    const py = p.y - Math.abs(Math.cos(i * 7.3)) * peakH * 0.42;
    ctx.beginPath(); ctx.arc(px, py, Math.max(1.4, w * 0.016), 0, 7); ctx.fill();
  }
  if (island.village && w > 60) {
    ctx.fillStyle = '#fff2c4';
    for (let i = 0; i < 8; i++) ctx.fillRect(p.x - w * 0.4 + i * w * 0.1, p.y - 4 - (i % 3) * 3, 3, 3);
  }
  if (island.lighthouse && w > 40) {
    const lx = p.x + w * 0.55, ly = p.y - peakH * 0.35;
    ctx.fillStyle = '#f4f4f4'; ctx.fillRect(lx - 3, ly - 34, 6, 34);
    ctx.fillStyle = '#c33d2e'; ctx.fillRect(lx - 3, ly - 26, 6, 6); ctx.fillRect(lx - 3, ly - 14, 6, 6);
    const beam = Math.sin(performance.now() * 0.0012 + island.id) * 0.5;
    ctx.fillStyle = 'rgba(255,246,180,0.30)';
    ctx.beginPath(); ctx.moveTo(lx, ly - 36);
    ctx.lineTo(lx + Math.cos(beam) * 190, ly - 36 + Math.sin(beam) * 60 - 22);
    ctx.lineTo(lx + Math.cos(beam) * 190, ly - 36 + Math.sin(beam) * 60 + 22);
    ctx.closePath(); ctx.fill();
  }
}

function drawObjectiveRing(ctx, p, objective, isCurrent, time, plane) {
  const r = Math.max(14, objective.radiusM * p.scale);
  if (r > 900) return;
  const pulse = 1 + Math.sin(time * 4) * 0.045;
  const colour = objective.done ? '#57d977' : isCurrent ? '#ffd34d' : 'rgba(160,220,255,0.75)';
  ctx.lineWidth = Math.max(3, r * 0.07);
  ctx.strokeStyle = colour;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 7); ctx.stroke();
  ctx.lineWidth = Math.max(1.5, r * 0.025);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.86 * pulse, 0, 7); ctx.stroke();
  // Chevrons pointing through the ring + label flag.
  ctx.fillStyle = colour;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(p.x + s * r * 1.18, p.y - r * 0.16);
    ctx.lineTo(p.x + s * r * 1.38, p.y);
    ctx.lineTo(p.x + s * r * 1.18, p.y + r * 0.16);
    ctx.closePath(); ctx.fill();
  }
  if (isCurrent && r > 26) {
    ctx.font = `bold ${Math.max(13, Math.min(24, r * 0.3))}px Verdana`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4,24,38,0.72)';
    const label = objective.type === 'land' ? 'LAGOON' : objective.type.toUpperCase();
    const tw = ctx.measureText(label).width + 18;
    ctx.fillRect(p.x - tw / 2, p.y - r - 34, tw, 26);
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(label, p.x, p.y - r - 15);
  }
  // Beacon pillar so the target reads from kilometres away.
  if (isCurrent) {
    const grad = ctx.createLinearGradient(p.x, p.y - r * 3.4, p.x, p.y + r);
    grad.addColorStop(0, 'rgba(255,211,77,0)');
    grad.addColorStop(1, 'rgba(255,211,77,0.30)');
    ctx.fillStyle = grad;
    ctx.fillRect(p.x - Math.max(3, r * 0.06), p.y - r * 3.4, Math.max(6, r * 0.12), r * 4.4);
  }
}

export function drawFlyingBoat(ctx, cx, cy, size, plane, time) {
  const spec = plane.spec;
  const roll = degreesToRadians(plane.rollDeg * 0.8);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(roll);
  const s = size / 300;
  // Ballast dump waterfall / scoop spray behind the hull.
  if (plane.dumping) {
    ctx.fillStyle = 'rgba(190,235,255,0.75)';
    for (let i = 0; i < 26; i++) {
      const px = (Math.sin(i * 37.7 + time * 22) * 26) * s;
      const py = (34 + ((i * 53 + time * 420) % 130)) * s;
      ctx.beginPath(); ctx.arc(px, py, (3 + (i % 4)) * s, 0, 7); ctx.fill();
    }
  }
  if (plane.scooping) {
    ctx.strokeStyle = 'rgba(230,250,255,0.9)'; ctx.lineWidth = 4 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 30 * s, 42 * s);
      ctx.quadraticCurveTo(side * 130 * s, 90 * s, side * 210 * s, 46 * s); ctx.stroke();
    }
  }
  // Wing with accent tips and aileron shading.
  ctx.fillStyle = spec.colour;
  ctx.beginPath();
  ctx.moveTo(-252 * s, -34 * s); ctx.lineTo(-70 * s, -52 * s); ctx.lineTo(70 * s, -52 * s);
  ctx.lineTo(252 * s, -34 * s); ctx.lineTo(238 * s, -12 * s); ctx.lineTo(-238 * s, -12 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = spec.accent;
  ctx.fillRect(-252 * s, -36 * s, 44 * s, 22 * s); ctx.fillRect(208 * s, -36 * s, 44 * s, 22 * s);
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(-238 * s, -20 * s, 476 * s, 7 * s);
  // Wing struts down to the floats.
  ctx.strokeStyle = 'rgba(30,40,50,0.8)'; ctx.lineWidth = 5 * s;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 150 * s, -22 * s); ctx.lineTo(side * 92 * s, 62 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 60 * s, -24 * s); ctx.lineTo(side * 92 * s, 62 * s); ctx.stroke();
  }
  // Boat hull: deep V, step, keel tank window showing the ballast level.
  const hullGrad = ctx.createLinearGradient(0, -60 * s, 0, 80 * s);
  hullGrad.addColorStop(0, spec.colour); hullGrad.addColorStop(1, spec.accent);
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(-52 * s, -58 * s); ctx.quadraticCurveTo(-58 * s, 30 * s, -26 * s, 74 * s);
  ctx.lineTo(26 * s, 74 * s); ctx.quadraticCurveTo(58 * s, 30 * s, 52 * s, -58 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,25,38,0.55)'; ctx.lineWidth = 3 * s; ctx.stroke();
  // Keel tank gauge window: blue fill = seawater aboard, readable at a glance.
  const fill = clampValue(plane.ballastLitres / spec.ballastCapacity, 0, 1);
  ctx.fillStyle = 'rgba(8,30,48,0.9)'; ctx.fillRect(-17 * s, -6 * s, 34 * s, 66 * s);
  ctx.fillStyle = '#35b6e8'; ctx.fillRect(-15 * s, (58 - fill * 62) * s, 30 * s, fill * 62 * s);
  ctx.strokeStyle = '#eaf7ff'; ctx.lineWidth = 2 * s; ctx.strokeRect(-17 * s, -6 * s, 34 * s, 66 * s);
  // Cockpit glass + pilot silhouette.
  ctx.fillStyle = '#bfe9f7';
  ctx.beginPath(); ctx.ellipse(0, -66 * s, 34 * s, 24 * s, 0, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(10,25,38,0.6)'; ctx.stroke();
  ctx.fillStyle = '#243b4d'; ctx.beginPath(); ctx.arc(0, -72 * s, 11 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(0, -76 * s, 11 * s, Math.PI, 0); ctx.fill();
  // Tail fin + rudder, dented plates show as dark scorch patches.
  ctx.fillStyle = spec.accent;
  ctx.beginPath(); ctx.moveTo(-8 * s, -118 * s); ctx.lineTo(10 * s, -118 * s);
  ctx.lineTo(16 * s, -58 * s); ctx.lineTo(-14 * s, -58 * s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = spec.colour;
  ctx.beginPath(); ctx.moveTo(-96 * s, -66 * s); ctx.lineTo(96 * s, -66 * s);
  ctx.lineTo(82 * s, -48 * s); ctx.lineTo(-82 * s, -48 * s); ctx.closePath(); ctx.fill();
  // Floats.
  for (const side of [-1, 1]) {
    ctx.fillStyle = spec.accent;
    ctx.beginPath(); ctx.ellipse(side * 96 * s, 70 * s, 52 * s, 15 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(side * 96 * s, 63 * s, 44 * s, 6 * s, 0, 0, 7); ctx.fill();
  }
  // Propeller blur disc + spinner, speed lines when fast.
  ctx.fillStyle = 'rgba(230,240,248,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -40 * s, 57 * s, 57 * s, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.5)'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.ellipse(0, -40 * s, 57 * s, 57 * s, 0, 0, 7); ctx.stroke();
  const bladeAngle = time * 38;
  ctx.strokeStyle = 'rgba(25,35,45,0.75)'; ctx.lineWidth = 9 * s;
  for (let b = 0; b < 3; b++) {
    const a = bladeAngle + b * Math.PI * 2 / 3;
    ctx.beginPath(); ctx.moveTo(0, -40 * s);
    ctx.lineTo(Math.cos(a) * 54 * s, -40 * s + Math.sin(a) * 54 * s); ctx.stroke();
  }
  ctx.fillStyle = '#1c2b38'; ctx.beginPath(); ctx.arc(0, -40 * s, 11 * s, 0, 7); ctx.fill();
  // Damage scorch on the worse wing.
  const dmg = Math.max(plane.plateDamage.portWing || 0, plane.plateDamage.starWing || 0);
  if (dmg > 0.15) {
    ctx.fillStyle = `rgba(40,34,30,${0.35 + dmg * 0.4})`;
    const side = (plane.plateDamage.portWing || 0) > (plane.plateDamage.starWing || 0) ? -1 : 1;
    ctx.beginPath(); ctx.ellipse(side * 150 * s, -30 * s, 52 * s * dmg + 14 * s, 13 * s, 0, 0, 7); ctx.fill();
  }
  ctx.restore();
}

export function drawWorldScene(ctx, W, H, state) {
  const { plane, world, objectives, objectiveIndex, cells, time, camera } = state;
  drawSkyAndSea(ctx, W, H, state);
  const project = makeProjector(W, H, plane);

  // Storm cells: dark towers with rain shafts and lightning flicker.
  for (const cell of cells) {
    const p = project(cell.x, cell.y, 420);
    if (!p || p.forward > 9000) continue;
    const w = cell.radiusM * p.scale * 1.15;
    if (w < 24) continue;
    ctx.fillStyle = `rgba(45,58,76,${0.16 + state.mission.front.rain * 0.66})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.34, 0, 0, 7);
    ctx.ellipse(p.x - w * 0.4, p.y + w * 0.1, w * 0.62, w * 0.26, 0, 0, 7);
    ctx.ellipse(p.x + w * 0.42, p.y + w * 0.08, w * 0.66, w * 0.28, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = `rgba(150,190,215,${state.mission.front.rain * 0.22})`;
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.55, p.y + w * 0.22); ctx.lineTo(p.x + w * 0.55, p.y + w * 0.22);
    ctx.lineTo(p.x + w * 0.8, p.y + w * 1.5); ctx.lineTo(p.x - w * 0.8, p.y + w * 1.5);
    ctx.closePath(); ctx.fill();
    if (Math.sin(time * 0.7 + cell.lightningPhase) > 0.965) {
      ctx.strokeStyle = 'rgba(255,250,190,0.95)'; ctx.lineWidth = 3;
      ctx.beginPath(); let lx = p.x, ly = p.y + w * 0.2;
      ctx.moveTo(lx, ly);
      for (let seg = 0; seg < 5; seg++) { lx += Math.sin(seg * 9.1 + cell.id) * 18; ly += w * 0.24; ctx.lineTo(lx, ly); }
      ctx.stroke();
    }
  }

  // Islands far-to-near.
  const sortedIslands = world.islands
    .map((island) => ({ island, p: project(island.x, island.y, 0) }))
    .filter((e) => e.p && e.p.forward < 11000)
    .sort((a, b) => b.p.forward - a.p.forward);
  for (const { island, p } of sortedIslands) drawIsland(ctx, p, island, plane);

  // Home lagoon strip: buoyed water runway with threshold lights.
  const strip = project(0, 260, 0);
  if (strip && strip.forward < 5200) {
    const w = 620 * strip.scale, len = 1500 * strip.scale;
    ctx.fillStyle = 'rgba(16,90,110,0.55)';
    ctx.beginPath();
    ctx.moveTo(strip.x - w * 0.5, strip.y); ctx.lineTo(strip.x + w * 0.5, strip.y);
    ctx.lineTo(strip.x + w * 0.16, strip.y - len * 0.32); ctx.lineTo(strip.x - w * 0.16, strip.y - len * 0.32);
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 9; i++) {
      const t = i / 8, y = strip.y - len * 0.32 * t, half = w * (0.5 - 0.34 * t);
      ctx.fillStyle = i % 2 ? '#ffd34d' : '#57d977';
      ctx.beginPath(); ctx.arc(strip.x - half, y, Math.max(2, 9 * strip.scale * (1 - t * 0.6)), 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(strip.x + half, y, Math.max(2, 9 * strip.scale * (1 - t * 0.6)), 0, 7); ctx.fill();
    }
    if (strip.forward < 2600) {
      ctx.font = 'bold 17px Verdana'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(4,24,38,0.7)'; ctx.fillRect(strip.x - 92, strip.y + 8, 184, 26);
      ctx.fillStyle = '#aef0c0'; ctx.fillText('HOME LAGOON 020°', strip.x, strip.y + 27);
    }
  }

  // Ships with wakes, wrecks, rafts, fires.
  for (const ship of world.ships) {
    const p = project(ship.x, ship.y, 0);
    if (!p || p.forward > 8000) continue;
    const w = 340 * p.scale; if (w < 8) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - w * 0.9, p.y + w * 0.14);
    ctx.lineTo(p.x - w * 0.9, p.y - w * 0.02); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d3b2e'; ctx.fillRect(p.x - w * 0.5, p.y - w * 0.09, w, w * 0.11);
    ctx.fillStyle = '#e8e2d4'; ctx.fillRect(p.x - w * 0.12, p.y - w * 0.24, w * 0.3, w * 0.16);
    ctx.fillStyle = '#c33d2e'; ctx.fillRect(p.x + w * 0.24, p.y - w * 0.3, w * 0.07, w * 0.22);
  }
  for (const wreck of world.wrecks) {
    const p = project(wreck.x, wreck.y, 0);
    if (!p || p.forward > 6000) continue;
    const w = 210 * p.scale; if (w < 7) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(0.32);
    ctx.fillStyle = '#4a3527'; ctx.fillRect(-w * 0.5, -w * 0.07, w, w * 0.13);
    ctx.fillStyle = '#6e5138'; ctx.fillRect(-w * 0.08, -w * 0.42, w * 0.05, w * 0.38);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,211,77,0.9)';
    ctx.beginPath(); ctx.arc(p.x, p.y - w * 0.3, Math.max(2, w * 0.045), 0, 7); ctx.fill();
  }
  for (const raft of world.rafts) {
    const p = project(raft.x, raft.y, 0);
    if (!p || p.forward > 5000) continue;
    const w = 90 * p.scale; if (w < 5) continue;
    ctx.fillStyle = '#ff7a3c'; ctx.beginPath(); ctx.ellipse(p.x, p.y, w * 0.5, w * 0.18, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(p.x, p.y - w * 0.08, w * 0.3, w * 0.12, 0, 0, 7); ctx.fill();
  }
  for (const fire of world.fires) {
    const p = project(fire.x, fire.y, 26);
    if (!p || p.forward > 7000) continue;
    const w = 150 * p.scale; if (w < 8) continue;
    for (let i = 0; i < 7; i++) {
      const fx = p.x + Math.sin(i * 8.4 + time * 3) * w * 0.3;
      const fy = p.y - (i * w * 0.16 + (time * 40 + i * 23) % (w * 0.5));
      ctx.fillStyle = i < 3 ? 'rgba(255,122,40,0.85)' : 'rgba(70,70,78,0.5)';
      ctx.beginPath(); ctx.arc(fx, fy, w * (0.16 + i * 0.045), 0, 7); ctx.fill();
    }
  }

  // Objective rings, far ones first; the current one gets the beacon.
  const ringEntries = objectives
    .map((objective, i) => ({ objective, i, p: project(objective.x, objective.y, objective.altitudeM) }))
    .filter((e) => e.p && e.p.forward < 10000 && e.i >= objectiveIndex && e.i <= objectiveIndex + 1)
    .sort((a, b) => b.p.forward - a.p.forward);
  for (const { objective, i, p } of ringEntries) {
    if (objective.type === 'scoop' || objective.type === 'dump' || objective.type === 'climb') {
      if (i !== objectiveIndex) continue;
    }
    drawObjectiveRing(ctx, p, objective, i === objectiveIndex, time, plane);
  }

  // Rain streaks slanting with the wind.
  const rain = state.mission.front.rain;
  if (rain > 0.05) {
    ctx.strokeStyle = `rgba(210,235,250,${0.16 + rain * 0.3})`; ctx.lineWidth = 1.6;
    ctx.beginPath();
    const slant = (state.weather ? state.weather.windKmh : 20) * 0.35;
    for (let i = 0; i < 130 * rain; i++) {
      const rx = (i * 167.3 + time * 620) % (W + 80) - 40;
      const ry = (i * 251.7 + time * 980) % (H + 60) - 30;
      ctx.moveTo(rx, ry); ctx.lineTo(rx + slant * 0.4, ry + 26);
    }
    ctx.stroke();
  }

  // The boat herself (hidden only in true cockpit view, where the frame shows).
  if (camera !== 'cockpit') {
    const bob = Math.sin(time * 2.1) * 4 + (state.weather ? state.weather.turbulence * Math.sin(time * 13) * 5 : 0);
    const size = camera === 'orbit' ? 260 : 348;
    drawFlyingBoat(ctx, W / 2, H * 0.66 + bob, size, plane, time);
  } else {
    drawCockpitFrame(ctx, W, H, plane, time);
  }
}

export function drawCockpitFrame(ctx, W, H, plane, time) {
  ctx.fillStyle = '#16222e';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.62); ctx.quadraticCurveTo(W * 0.5, H * 0.5, W, H * 0.62);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0d1620'; ctx.fillRect(0, 0, W * 0.055, H); ctx.fillRect(W * 0.945, 0, W * 0.055, H);
  ctx.fillRect(0, 0, W, H * 0.045);
  // Prop blur ahead of the glass.
  ctx.strokeStyle = 'rgba(235,245,252,0.35)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.52, 120, 120, 0, 0, 7); ctx.stroke();
  const a = time * 38;
  ctx.strokeStyle = 'rgba(20,30,40,0.55)'; ctx.lineWidth = 11;
  for (let b = 0; b < 3; b++) {
    const ang = a + b * Math.PI * 2 / 3;
    ctx.beginPath(); ctx.moveTo(W / 2, H * 0.52);
    ctx.lineTo(W / 2 + Math.cos(ang) * 116, H * 0.52 + Math.sin(ang) * 116); ctx.stroke();
  }
  ctx.fillStyle = plane.spec.accent;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.66, 150, 42, 0, Math.PI, 0); ctx.fill();
}
