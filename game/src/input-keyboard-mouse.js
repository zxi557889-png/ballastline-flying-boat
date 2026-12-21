// Keyboard and mouse controls. Arrows / WASD fly, Shift-Ctrl or R-F throttle,
// S scoops ballast low over the sea, X dumps it, mouse position steers too.

export class FlightControls {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.mouseX = 0.5; this.mouseY = 0.5; this.mouseSteer = false;
    this.onAction = onAction;
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) this.onAction(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointermove', (e) => {
      this.mouseX = e.clientX / window.innerWidth;
      this.mouseY = e.clientY / window.innerHeight;
      this.mouseSteer = true;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.mouseX = e.clientX / window.innerWidth;
      this.mouseY = e.clientY / window.innerHeight;
      this.onAction('click');
    });
  }
  // Fold keys + mouse into one flight input for the physics step.
  readFlightInput() {
    const k = this.keys;
    let pitch = 0, roll = 0;
    if (k.has('arrowup') || k.has('w')) pitch += 1;
    if (k.has('arrowdown')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (pitch === 0 && roll === 0 && this.mouseSteer) {
      roll = (this.mouseX - 0.5) * 2.2;
      pitch = (0.5 - this.mouseY) * 2.0;
    }
    let throttleDelta = 0;
    if (k.has('shift') || k.has('r')) throttleDelta += 0.55;
    if (k.has('control') || k.has('f')) throttleDelta -= 0.55;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
      scoop: k.has('s'),
      dump: k.has('x') || k.has(' '),
    };
  }
}

export const CONTROL_HELP_LINES = [
  ['↑ / W · ↓', 'Pitch up / dive'],
  ['← → / A D', 'Bank and turn (or steer with the mouse)'],
  ['Shift / Ctrl · R / F', 'Throttle up / down'],
  ['Hold S (low over sea)', 'SCOOP seawater ballast — heavy = dive through storm gates'],
  ['Hold X or Space', 'DUMP ballast — light = climb like a cork'],
  ['C', 'Camera: chase / cockpit / orbit'],
  ['P or Esc', 'Pause · H help · M mute · Enter confirm'],
  ['1–6 in hangar', 'Choose flying boat · Tab cycles refit station'],
];
