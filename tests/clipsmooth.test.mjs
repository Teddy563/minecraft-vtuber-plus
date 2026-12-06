// Whole-clip smoothing: no lag on a ramp, noise reduced, gaps filled, low-visibility samples ignored.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/clipsmooth.js', import.meta.url), 'utf8');   // package is CommonJS
const { smoothSeries, smoothLandmarks } = await import('data:text/javascript,' + encodeURIComponent(src));
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };

// A clean ramp / parabola must come back unchanged (a quadratic fit has no lag on them).
const ramp = Array.from({ length: 40 }, (_, i) => 0.1 * i), ones = ramp.map(() => 1);
const [r] = smoothSeries(ramp, ones, 5);
assert(r.every((v, i) => Math.abs(v - ramp[i]) < 1e-6), 'ramp unchanged (no lag)');
const par = ramp.map((t) => t * t);
assert(smoothSeries(par, ones, 5)[0].every((v, i) => Math.abs(v - par[i]) < 1e-6), 'parabola unchanged');

// Noise goes down.
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
const noisy = ramp.map((v) => v + rnd() * 0.2);
const [sm] = smoothSeries(noisy, ones, 5);
const err = (a) => Math.sqrt(a.slice(5, -5).reduce((s, v, i) => s + (v - ramp[i + 5]) ** 2, 0) / (a.length - 10));
assert(err(sm) < err(noisy) * 0.6, `noise reduced ${err(noisy).toFixed(3)} -> ${err(sm).toFixed(3)}`);

// A gap (weight 0 / null) is filled from its neighbours; a bad low-weight spike is ignored.
const gap = ramp.slice(); gap[20] = null; gap[21] = 99;
const w = ones.slice(); w[20] = 0; w[21] = 0;
const [g, gw] = smoothSeries(gap, w, 5);
assert(Math.abs(g[20] - 2.0) < 1e-6 && Math.abs(g[21] - 2.1) < 1e-6 && gw[20] > 0.5, 'gap filled, spike ignored');

// Landmarks: a dropped-out knee (low visibility) is filled and marked visible again.
const frames = Array.from({ length: 30 }, (_, i) => {
  const pt = (x, vis) => ({ x, y: 0.5, z: 0, visibility: vis });
  const img = Array.from({ length: 33 }, () => pt(0.5, 0.9)); img[25] = pt(0.3 + 0.01 * i, i === 15 ? 0.1 : 0.9);
  return { image: img, world: img.map((p) => ({ ...p })) };
});
frames[15].image[25].x = 5; frames[15].world[25].x = 5;   // garbage while not visible
smoothLandmarks(frames);
assert(Math.abs(frames[15].image[25].x - 0.45) < 1e-3 && frames[15].image[25].visibility > 0.5, 'landmark gap filled: ' + frames[15].image[25].x);
console.log('clipsmooth ok');
