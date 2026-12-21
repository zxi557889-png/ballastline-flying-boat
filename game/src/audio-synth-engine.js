// All sound is synthesised live with WebAudio: radial engine, scoop splash,
// ballast dump rush, gate chime, hail patter, thunder and the stall horn.
// No audio files, no network — the whole soundscape is this module.

export class BallastlineAudio {
  constructor() { this.ctx = null; this.engineOsc = null; this.engineGain = null; this.noiseGain = null; }
  ensureStarted() {
    if (this.ctx || typeof window === 'undefined' || !window.AudioContext) return;
    try {
      this.ctx = new window.AudioContext();
      const ctx = this.ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(ctx.destination);
      this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 62;
      const engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      this.engineOsc.connect(engineFilter).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < data.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; data[i] = seed / 0x40000000 - 1; }
      this.noiseSource = ctx.createBufferSource(); this.noiseSource.buffer = noiseBuffer; this.noiseSource.loop = true;
      const noiseFilter = ctx.createBiquadFilter(); noiseFilter.type = 'bandpass'; noiseFilter.frequency.value = 900;
      this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0;
      this.noiseSource.connect(noiseFilter).connect(this.noiseGain).connect(this.master);
      this.noiseSource.start();
    } catch { this.ctx = null; }
  }
  updateEngine(throttle, speedKmh, scooping, dumping, rain) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(48 + throttle * 74 + speedKmh * 0.06, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.05, t, 0.1);
    this.noiseGain.gain.setTargetAtTime((scooping ? 0.16 : 0) + (dumping ? 0.11 : 0) + rain * 0.035, t, 0.09);
  }
  blip(freqA, freqB, seconds, gain = 0.12, type = 'sine') {
    if (!this.ctx) return;
    const ctx = this.ctx, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freqA, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), ctx.currentTime + seconds);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(g).connect(this.master); osc.start(); osc.stop(ctx.currentTime + seconds);
  }
  gateChime() { this.blip(880, 1320, 0.28, 0.14); setTimeout(() => this.blip(1320, 1760, 0.34, 0.1), 90); }
  objectiveDone() { this.blip(660, 990, 0.22, 0.12, 'triangle'); }
  hullClang() { this.blip(190, 70, 0.32, 0.2, 'square'); }
  stallHorn() { this.blip(520, 520, 0.16, 0.07, 'square'); }
  splashDown() { this.blip(320, 60, 0.7, 0.22, 'triangle'); }
  thunder() { this.blip(90, 38, 1.4, 0.2, 'sawtooth'); }
  uiClick() { this.blip(740, 980, 0.07, 0.06, 'triangle'); }
}
