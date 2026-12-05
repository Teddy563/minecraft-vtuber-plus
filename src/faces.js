// Expression faces. Each expression is an 8×8 "patch" over the front of the head:
// null = keep the skin's pixel, '#rrggbb' = paint this colour there.
// Patches are applied to whichever layer is visible at that pixel (outer layer wins),
// then the head is rebuilt from the patched skin, so they work in every render style.

export const FACE_STATES = [
  { id: 'neutral',    label: '😐 Normal',      help: 'Always applied. Change your default face here without editing the skin file.' },
  { id: 'blink',      label: '😑 Eyes closed', help: 'Shown when you blink. The left half of the grid is one eye and the right half is the other, so winks work.' },
  { id: 'mouthQuiet', label: '🙂 Talking',     help: 'Shown while the microphone hears you talking. Used only when "Mouth faces" is on.' },
  { id: 'mouthLoud',  label: '😮 Loud',        help: 'Shown when you are loud. Leave it empty to reuse the Talking face. Used only when "Mouth faces" is on.' },
];

export const emptyPatch = () => Array(64).fill(null);
export const isEmpty = (p) => !p || p.every((v) => !v);

const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function texel(data, x, y) {
  const k = (y * data.width + x) * 4;
  return [data.data[k], data.data[k + 1], data.data[k + 2], data.data[k + 3]];
}

/** Is the outer (hat) layer covering face pixel (c, r)? */
function outerCovers(data, s, c, r, showOuter) {
  return showOuter && texel(data, (40 + c) * s, (8 + r) * s)[3] >= 128;
}

/** Paint a patch into a copy of the skin. colFilter limits which columns are applied. */
function applyPatch(data, orig, s, patch, showOuter, colFilter) {
  if (!patch) return;
  for (let i = 0; i < 64; i++) {
    const col = patch[i];
    if (!col) continue;
    const c = i % 8, r = i >> 3;
    if (colFilter && !colFilter(c)) continue;
    const u = (outerCovers(orig, s, c, r, showOuter) ? 40 : 8) + c, v = 8 + r;
    const [R, G, B] = hexToRgb(col);
    for (let y = v * s; y < (v + 1) * s; y++) for (let x = u * s; x < (u + 1) * s; x++) {
      const k = (y * data.width + x) * 4;
      data.data[k] = R; data.data[k + 1] = G; data.data[k + 2] = B; data.data[k + 3] = 255;
    }
  }
}

/**
 * Skin pixels for one expression state.
 * state: { eyeR: bool (character's right eye = left half of grid), eyeL: bool, mouth: 0|1|2 }
 */
export function composeState(skin, settings, state) {
  const src = skin.data, s = skin.scale, showOuter = settings.model.showOuter;
  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const P = settings.face.patches || {};
  applyPatch(out, src, s, P.neutral, showOuter);
  const look = { x: state.lookX | 0, y: state.lookY | 0, brow: state.brow | 0 };
  // skipCols: columns of eyes drawn by the 3D eye layer instead of the texture.
  const skip = state.skipCols, keep = (extra) => (c) => (!skip || !skip.has(c)) && extra(c);
  if (look.x || look.y || look.brow || settings.face.showBrows) {
    applyPatch(out, src, s, eyesPatch(faceGrid(skin, showOuter, out), look, settings.face.showBrows), showOuter, keep(() => true));
  }
  if (state.eyeR) applyPatch(out, src, s, P.blink, showOuter, keep((c) => c < 4));
  if (state.eyeL) applyPatch(out, src, s, P.blink, showOuter, keep((c) => c >= 4));
  if (state.mouth) {
    const p = state.mouth === 2 && !isEmpty(P.mouthLoud) ? P.mouthLoud : P.mouthQuiet;
    applyPatch(out, src, s, p, showOuter);
  }
  return out;
}

/** The visible front face (8s × 8s texels) of composed skin data, as ImageData. */
export function visibleFace(data, s, showOuter) {
  const n = 8 * s;
  const img = new ImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = texel(data, 40 * s + x, 8 * s + y);
    const px = showOuter && o[3] >= 128 ? o : texel(data, 8 * s + x, 8 * s + y);
    const k = (y * n + x) * 4;
    img.data[k] = px[0]; img.data[k + 1] = px[1]; img.data[k + 2] = px[2]; img.data[k + 3] = 255;
  }
  return img;
}

/** 8×8 grid of visible face colours as [r,g,b] (top-left texel of each pixel). */
export function faceGrid(skin, showOuter, data = skin.data) {
  const s = skin.scale, g = [];
  for (let r = 0; r < 8; r++) {
    g.push([]);
    for (let c = 0; c < 8; c++) {
      const o = texel(data, (40 + c) * s, (8 + r) * s);
      g[r].push((showOuter && o[3] >= 128 ? o : texel(data, (8 + c) * s, (8 + r) * s)).slice(0, 3));
    }
  }
  return g;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const whiteish = (rgb) => Math.min(...rgb) > 170 && Math.max(...rgb) - Math.min(...rgb) < 60;

/**
 * Find the eyes on a face grid. Returns { skinTone, rows: [top..bottom], cols: [[right eye cols], [left eye cols]] }.
 * Eyes can be several rows tall (e.g. 2×2 eyes); every row uses the columns found on the main eye row.
 */
export function detectEyes(g) {
  // Skin tone = most common colour in the lower 6 rows.
  const counts = new Map();
  for (let r = 2; r < 8; r++) for (let c = 0; c < 8; c++) {
    const k = g[r][c].join(',');
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const skinTone = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  const isSkin = (rgb) => dist(rgb, skinTone) < 45;

  // Main eye row: has white-ish pixels and/or features on both halves; prefer row 4.
  let eyeRow = 4, best = -Infinity;
  for (let r = 2; r <= 5; r++) {
    const feats = [1, 2, 3, 4, 5, 6].filter((c) => !isSkin(g[r][c]));
    const whites = feats.filter((c) => whiteish(g[r][c])).length;
    const both = feats.some((c) => c < 4) && feats.some((c) => c >= 4);
    const score = whites * 3 + (both ? 2 : 0) - Math.abs(r - 4) * 0.75;
    if (feats.length && score > best) { best = score; eyeRow = r; }
  }
  let eyeCols = [1, 2, 3, 4, 5, 6].filter((c) => !isSkin(g[eyeRow][c]));
  if (!eyeCols.length) eyeCols = [1, 2, 5, 6];
  // Grow up/down while the neighbouring row is non-skin in all the eye columns.
  const full = (r) => r >= 1 && r <= 7 && eyeCols.every((c) => !isSkin(g[r][c]));
  let top = eyeRow, bottom = eyeRow;
  while (bottom - top < 2 && full(top - 1)) top--;
  while (bottom - top < 2 && full(bottom + 1)) bottom++;
  const rows = [];
  for (let r = top; r <= bottom; r++) rows.push(r);
  return { skinTone, isSkin, rows, cols: [eyeCols.filter((c) => c < 4), eyeCols.filter((c) => c >= 4)] };
}

/**
 * Patch that moves the pupils and brows, Fresh-Moves style, one pixel at a time.
 * look.x: -1 = towards the character's right (grid col 0), +1 = its left. look.y: +1 up, -1 down.
 * look.brow: -1 frown, 0 neutral, +1 raised. showBrows: draw brows even when neutral.
 */
function eyesPatch(g, look, showBrows) {
  const { skinTone, rows, cols } = detectEyes(g);
  const patch = emptyPatch();
  const hex = (rgb) => rgbToHex(...rgb);
  const lid = skinTone;
  for (const eye of cols) {
    if (!eye.length) continue;
    // Pupils = the darker cells of the eye, whites = the lighter ones.
    const cells = rows.flatMap((r) => eye.map((c) => g[r][c]));
    const lo = Math.min(...cells.map(luma)), hi = Math.max(...cells.map(luma));
    if (hi - lo > 40) {
      const mid = (lo + hi) / 2;
      const white = cells.find((c) => luma(c) > mid);
      rows.forEach((r, ri) => {
        const row = eye.map((c) => g[r][c]);
        const pupils = row.filter((c) => luma(c) <= mid);
        const out = row.map((c) => (luma(c) > mid ? c : white));
        if (look.x && pupils.length && pupils.length < row.length) {
          // Pack the pupils against the side the character looks towards.
          const start = look.x > 0 ? row.length - pupils.length : 0;
          pupils.forEach((p, k) => (out[start + k] = p));
        } else {
          row.forEach((c, k) => { if (luma(c) <= mid) out[k] = c; });
        }
        // Tall eyes: look up = pupils leave the bottom row, look down = upper lid drops.
        if (rows.length > 1 && look.y > 0 && ri === rows.length - 1) out.fill(white);
        if (rows.length > 1 && look.y < 0 && ri === 0) out.fill(lid);
        eye.forEach((c, k) => { if (dist(out[k], g[r][c]) > 1) patch[r * 8 + c] = hex(out[k]); });
      });
    }
    // Brows: one row above the eye (two above when raised); a frown drops the inner end.
    if (!look.brow && !showBrows) continue;
    const hairCounts = new Map();
    for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) { const k = g[r][c].join(','); hairCounts.set(k, (hairCounts.get(k) || 0) + 1); }
    const hair = [...hairCounts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    const brow = hex(hair.map((v) => v * 0.6));
    const top = rows[0];
    const inner = eye[0] < 4 ? Math.max(...eye) : Math.min(...eye);
    for (const c of eye) {
      // Neutral brows sit 2 rows up; raised goes 1 higher, but only when brows are always shown
      // (otherwise the brow just appearing is the raise, and row top-3 is often hair).
      let r = top - 2;
      if (look.brow > 0 && showBrows) r = top - 3;
      if (look.brow < 0 && c === inner) r = top - 1;
      if (r >= 0) patch[r * 8 + c] = brow;
    }
  }
  return patch;
}

const mostCommon = (cells) => {
  const counts = new Map();
  for (const c of cells) { const k = c.join(','); counts.set(k, (counts.get(k) || 0) + 1); }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
};

/**
 * Where the eyes are on the front face, for the 3D eye layer. Cell indices are inclusive
 * (col 0 = character's right = -X). Eyes without clear whites/pupils are left to the texture.
 */
export function eyeLayout(skin, settings) {
  const showOuter = settings.model.showOuter, s = skin.scale;
  const data = new ImageData(new Uint8ClampedArray(skin.data.data), skin.data.width, skin.data.height);
  applyPatch(data, skin.data, s, (settings.face.patches || {}).neutral, showOuter);
  const g = faceGrid(skin, showOuter, data);
  const { skinTone, isSkin, rows, cols } = detectEyes(g);
  // Lid colour = the actual face pixel just above this eye (falls back to the dominant skin tone).
  const lidAbove = (r, cs) => { const px = g[Math.max(0, r - 1)][cs[0]]; return isSkin(px) ? px : skinTone; };
  const eyes = [];
  for (const [side, cs] of [['right', cols[0]], ['left', cols[1]]]) {
    if (!cs.length) continue;
    // detectEyes can grow into a brow row above the eye: trim end rows without white/pupil contrast.
    const spread = (r) => { const ls = cs.map((c) => luma(g[r][c])); return Math.max(...ls) - Math.min(...ls); };
    let eRows = [...rows];
    while (eRows.length && spread(eRows[0]) <= 40) eRows.shift();
    while (eRows.length && spread(eRows[eRows.length - 1]) <= 40) eRows.pop();
    if (!eRows.length) continue;
    const cells = eRows.flatMap((r) => cs.map((c) => ({ r, c, rgb: g[r][c], l: luma(g[r][c]) })));
    const lo = Math.min(...cells.map((x) => x.l)), hi = Math.max(...cells.map((x) => x.l));
    if (hi - lo <= 40) continue;
    const mid = (lo + hi) / 2, dark = cells.filter((x) => x.l <= mid);
    const covered = cells.some((x) => outerCovers(skin.data, s, x.c, x.r, showOuter));
    const r0 = eRows[0];
    const browRows = [Math.max(0, r0 - 3), Math.max(0, r0 - 2), Math.max(0, r0 - 1)];
    eyes.push({
      side, c0: Math.min(...cs), c1: Math.max(...cs), r0, r1: eRows[eRows.length - 1],
      white: cells.find((x) => x.l > mid).rgb, pupil: dark.reduce((a, b) => (b.l < a.l ? b : a)).rgb,
      p: { c0: Math.min(...dark.map((x) => x.c)), c1: Math.max(...dark.map((x) => x.c)), r0: Math.min(...dark.map((x) => x.r)), r1: Math.max(...dark.map((x) => x.r)) },
      lid: lidAbove(r0, cs), covered, browRow: Math.max(0, r0 - 2),
      browCovered: covered || browRows.some((r) => cs.some((c) => outerCovers(skin.data, s, c, r, showOuter))),
    });
  }
  const hair = mostCommon(g.slice(0, 2).flat());
  return { eyes, lid: skinTone, brow: hair.map((v) => v * 0.6) };
}

/** Distinct colours on the face, most common first (for the editor palette). */
export function facePalette(skin, showOuter) {
  const counts = new Map();
  for (const row of faceGrid(skin, showOuter)) for (const rgb of row) {
    const h = rgbToHex(...rgb);
    counts.set(h, (counts.get(h) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
}

/** Guess where the eyes and mouth are and make starter expression faces. */
export function autoPatches(skin, showOuter) {
  const g = faceGrid(skin, showOuter);
  const { skinTone, isSkin, rows: eyeRows, cols } = detectEyes(g);
  const eyeCols = cols.flat();

  // Mouth row: features in the middle columns below the eyes; prefer row 6.
  let mouthRow = 6, mBest = -Infinity;
  for (let r = eyeRows[eyeRows.length - 1] + 1; r <= 7; r++) {
    const n = [2, 3, 4, 5].filter((c) => !isSkin(g[r][c])).length;
    const score = n + (r === 6 ? 1.5 : 0);
    if (n && score > mBest) { mBest = score; mouthRow = r; }
  }
  let mouthCols = [2, 3, 4, 5].filter((c) => !isSkin(g[mouthRow][c]));
  if (mouthCols.length < 2) mouthCols = [3, 4];
  const row2 = mouthRow < 7 ? mouthRow + 1 : mouthRow - 1;

  const lid = rgbToHex(...skinTone);
  const blink = emptyPatch(), quiet = emptyPatch(), loud = emptyPatch();
  for (const r of eyeRows) for (const c of eyeCols) blink[r * 8 + c] = lid;
  for (const c of mouthCols) { quiet[mouthRow * 8 + c] = '#3a1418'; loud[mouthRow * 8 + c] = '#3a1418'; loud[row2 * 8 + c] = '#7a2530'; }
  return { neutral: emptyPatch(), blink, mouthQuiet: quiet, mouthLoud: loud };
}
