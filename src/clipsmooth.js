// Offline (whole-clip) smoothing for motion capture: a weighted local quadratic fit around every frame
// (Savitzky-Golay style, but each sample weighted by its tracking visibility). Uses past AND future frames,
// so unlike the live One-Euro filters it adds no lag; low-visibility frames get little weight and short gaps
// are filled from their neighbours.

/** Smooth one series. v: numbers (or null), w: weights 0..1. half: window half-width in frames. Returns [values, weights]. */
export function smoothSeries(v, w, half = 5) {
  const n = v.length, out = new Array(n), ow = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // weighted least squares for a + b t + c t^2 on t = j - i, tricube window
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0, wsum = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      const x = v[j], wj = w[j];
      if (x == null || !(wj > 0)) continue;
      const t = j - i, d = Math.abs(t) / (half + 1), k = wj * (1 - d * d * d) ** 3;
      s0 += k; s1 += k * t; s2 += k * t * t; s3 += k * t * t * t; s4 += k * t * t * t * t;
      y0 += k * x; y1 += k * x * t; y2 += k * x * t * t; wsum += wj;
    }
    if (s0 < 0.3) { out[i] = v[i]; ow[i] = w[i] || 0; continue; }   // not enough support: leave as is
    // Solve the 3x3 normal equations; fall back to a weighted mean when they are near-singular (few points).
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    out[i] = Math.abs(det) > 1e-6 ? (y0 * (s2 * s4 - s3 * s3) - s1 * (y1 * s4 - s3 * y2) + s2 * (y1 * s3 - s2 * y2)) / det : y0 / s0;
    ow[i] = Math.min(1, wsum / (half + 1));   // confidence of the fitted value
  }
  return [out, ow];
}

/**
 * Smooth recorded pose landmarks in place. frames: [{ image: [{x,y,z,visibility}] | null, world: [...] | null }].
 * A landmark below minVis is treated as missing (filled from neighbours when there is enough support).
 */
export function smoothLandmarks(frames, { half = 5, minVis = 0.5 } = {}) {
  const n = frames.length, N = frames.find((f) => f.image)?.image.length || 0;
  for (const key of ['image', 'world']) {
    for (let p = 0; p < N; p++) {
      const w = frames.map((f) => { const v = f.image?.[p]?.visibility ?? 0; return v >= minVis ? v : 0; });
      for (const ax of ['x', 'y', 'z']) {
        const [s, ow] = smoothSeries(frames.map((f) => f[key]?.[p]?.[ax] ?? null), w, half);
        for (let i = 0; i < n; i++) {
          const L = frames[i][key]; if (!L || s[i] == null) continue;
          L[p] = { ...L[p], [ax]: s[i] };
          if (key === 'image' && ax === 'x') L[p].visibility = Math.max(L[p].visibility ?? 0, Math.min(1, ow[i]));   // filled gaps count as seen
        }
      }
    }
  }
  return frames;
}

/** Smooth the face measurement fields (head angles and position) of recorded raw face frames. */
export function smoothFace(raws, fields = ['yaw', 'pitch', 'roll', 'x', 'y', 'z'], half = 3) {
  const w = raws.map((r) => (r ? 1 : 0));
  for (const k of fields) {
    const [s] = smoothSeries(raws.map((r) => r?.[k] ?? null), w, half);
    raws.forEach((r, i) => { if (r && s[i] != null) r[k] = s[i]; });
  }
  return raws;
}
