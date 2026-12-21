// Deterministic seeded randomness: every sortie, island chain and storm front
// in BALLASTLINE is reproducible from its seed, so a career is shareable and
// the screenshot staging below renders the identical scene on every run.

export function hashSeedText(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function makeSeededRandom(seed) {
  let state = (typeof seed === 'string' ? hashSeedText(seed) : seed >>> 0) || 2654435769;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (list) => list[Math.floor(next() * list.length) % list.length],
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
    shuffle(list) {
      const copy = list.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

export const clampValue = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerpValue = (a, b, t) => a + (b - a) * t;
export const smoothStep = (t) => { t = clampValue(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrapHeadingDeg = (deg) => ((deg % 360) + 360) % 360;
export function headingDifferenceDeg(a, b) {
  let d = wrapHeadingDeg(a - b);
  if (d > 180) d -= 360;
  return d;
}
export const degreesToRadians = (deg) => deg * Math.PI / 180;
export const distance2d = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

// Value noise over a hashed lattice: island silhouettes, cloud banks and the
// swell pattern all sample this, so terrain is stable frame to frame.
export function latticeNoise2d(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const corner = (cx, cy) => {
    let h = (seed ^ Math.imul(cx, 374761393) ^ Math.imul(cy, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const u = smoothStep(xf), v = smoothStep(yf);
  return lerpValue(
    lerpValue(corner(xi, yi), corner(xi + 1, yi), u),
    lerpValue(corner(xi, yi + 1), corner(xi + 1, yi + 1), u), v);
}

export function fractalNoise2d(x, y, seed, octaves = 4) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += latticeNoise2d(x * freq, y * freq, seed + o * 1013) * amp;
    norm += amp; amp *= 0.52; freq *= 2.13;
  }
  return sum / norm;
}
