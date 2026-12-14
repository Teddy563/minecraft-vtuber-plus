// Expression faces. Each expression is an 8×8 "patch" over the front of the head:
// null = keep the skin's pixel, '#rrggbb' = paint this colour there.
// Each face paints on one layer (settings.face.layers): 'auto' = whichever layer shows at that
// pixel (outer wins), 'inner' = the face itself (under sunglasses / masks), 'outer' = the hat
// layer. Then the head is rebuilt from the patched skin, so they work in every render style.

import { mouthRow } from './facerig.js';

export const FACE_STATES = [
  { id: 'neutral',    label: '😐 Normal',      help: 'Always applied. Change your default face here without editing the skin file.' },
  { id: 'blink',      label: '😑 Eyes closed', help: 'Shown when you blink. The left half of the grid is one eye and the right half is the other, so winks work.' },
  { id: 'mouthQuiet', label: '🙂 Talking',     help: 'Shown while the microphone hears you talking. Used only when "Mouth faces" is on.' },
  { id: 'mouthLoud',  label: '😮 Loud',        help: 'Shown when you are loud. Leave it empty to reuse the Talking face. Used only when "Mouth faces" is on.' },
];

// A patch is n×n cells over the 8×8-pixel face, row by row: 8×8 on a 64×64 skin, 16×16 on an HD 128×128 one.
export const emptyPatch = (n = 8) => Array(n * n).fill(null);
/** Cells per side the editors paint on for this skin: one per texel.
 * shortcut: capped at 16 (128×128 skins); bigger HD skins paint 2×2+ texels per cell, raise the cap if wanted. */
export const patchSize = (skin) => 8 * Math.min(skin.scale, 2);
/** Patch p (any size) as n×n cells, each taking the cell under its top-left corner. Returns p itself if it already is. */
export function resizePatch(p, n) {
  const m = Math.round(Math.sqrt(p.length));
  if (m === n) return p;
  return Array.from({ length: n * n }, (_, i) => p[Math.floor(Math.floor(i / n) * m / n) * m + Math.floor((i % n) * m / n)]);
}
/** owner[key] as an n×n patch to paint on: made, or resized to n (an 8×8 one scaled up looks the same). */
export const editPatch = (owner, key, n) => (owner[key] = owner[key] ? resizePatch(owner[key], n) : emptyPatch(n));

// Hand-painted faces for the default skin (src/default-skin.png): cell index -> colour.
// Other skins get faces guessed from the skin instead (autoPatches).
const DEFAULT_FACE_CELLS = {
  neutral: {  },
  blink: { 49: '#f2d2c7', 50: '#f2d2c7', 53: '#f2d2c7', 54: '#f2d2c7' },
  mouthQuiet: { 59: '#3a1418', 60: '#3a1418' },
  mouthLoud: { 59: '#7a2530', 60: '#7a2530' },
  // The Default face under the designed face (inner layer): hides the skin's own eyes and mouth.
  designed: { 25: '#654144', 26: '#654144', 27: '#654144', 28: '#654144', 29: '#654144', 30: '#654144', 41: '#e8beba', 42: '#e8beba',
    45: '#e8beba', 46: '#e8beba', 49: '#e8beba', 50: '#f2d2c7', 53: '#f2d2c7', 54: '#e8beba', 61: '#f2d2c7' },
};
export function defaultSkinPatches() {
  const out = {};
  for (const [state, cells] of Object.entries(DEFAULT_FACE_CELLS)) {
    out[state] = emptyPatch();
    for (const [i, c] of Object.entries(cells)) out[state][i] = c;
  }
  return out;
}
export const isEmpty = (p) => !p || p.every((v) => !v);

const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function texel(data, x, y) {
  const k = (y * data.width + x) * 4;
  return [data.data[k], data.data[k + 1], data.data[k + 2], data.data[k + 3]];
}

// The six 8×8 sides of the head in the skin file (inner layer; the outer layer is 32 pixels to
// the right). Left / right are the character's own. Face patches are the front side; the
// other sides live in settings.face.sides[faceId][side].
export const HEAD_SIDES = {
  front: [8, 8], back: [24, 8], left: [16, 8], right: [0, 8], top: [8, 0], bottom: [16, 0],
};

/**
 * Paint a patch onto one side of the head in a copy of the skin, on layer 'auto' | 'inner' | 'outer'.
 * only(column, row) limits which cells are applied, in skin pixels (0-8) whatever the patch's size.
 */
function applyPatch(data, orig, s, patch, showOuter, layer, only, side = 'front') {
  const m = Math.round(Math.sqrt(patch?.length));
  if (!(m * m === patch?.length && m <= 128)) return;   // from settings files: only square patches, at most 128×128
  const [su, sv] = HEAD_SIDES[side], t = (8 * s) / m;   // texels per cell
  for (let i = 0; i < patch.length; i++) {
    const col = patch[i];
    if (!col) continue;
    const c = i % m, r = Math.floor(i / m);
    if (only && !only((c * 8) / m, (r * 8) / m)) continue;
    const [R, G, B] = hexToRgb(col);
    for (let y = Math.floor(r * t); y < Math.floor((r + 1) * t); y++) for (let x = Math.floor(c * t); x < Math.floor((c + 1) * t); x++) {
      // 'auto': the outer layer where it covers this texel, else the inner one.
      const outer = layer === 'outer' || (layer !== 'inner' && showOuter && texel(orig, (32 + su) * s + x, sv * s + y)[3] >= 128);
      const k = ((sv * s + y) * data.width + ((outer ? 32 : 0) + su) * s + x) * 4;
      data.data[k] = R; data.data[k + 1] = G; data.data[k + 2] = B; data.data[k + 3] = 255;
    }
  }
}

/**
 * Skin pixels for one expression state.
 * state: { eyeR: bool (character's right eye = left half of grid), eyeL: bool, mouth: 0|1|2,
 *   designedEyes, designedMouth: bool (under the designed eyes / mouth: the Default face replaces the Normal one there) }
 */
export function composeState(skin, settings, state) {
  const src = skin.data, s = skin.scale, showOuter = settings.model.showOuter;
  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const P = settings.face.patches || {};
  const layer = (id) => settings.face.layers?.[id] || 'auto';
  // The rest of the head (whole-head editing): every side but the front.
  const sides = (id) => {
    for (const [side, patch] of Object.entries(settings.face.sides?.[id] || {})) {
      if (side !== 'front' && HEAD_SIDES[side]) applyPatch(out, src, s, patch, showOuter, layer(id), null, side);
    }
  };
  const dE = !!state.designedEyes, dM = !!state.designedMouth;
  if (dE === dM) applyPatch(out, src, s, P[dE ? 'designed' : 'neutral'], showOuter, layer(dE ? 'designed' : 'neutral'));
  else {   // one part designed: the Default face on its rows, the Normal face on the other part's
    const row = mouthRow(settings.face.rig), designedRow = (c, r) => (r >= row) === dM;
    applyPatch(out, src, s, P.designed, showOuter, layer('designed'), designedRow);
    applyPatch(out, src, s, P.neutral, showOuter, layer('neutral'), (c, r) => !designedRow(c, r));
  }
  sides('neutral');
  const look = { x: state.lookX | 0, y: state.lookY | 0, brow: state.brow | 0 };
  // skipCols: columns of eyes drawn by the 3D eye layer instead of the texture.
  const skip = state.skipCols, keep = (extra) => (c, r) => (!skip || !skip.has(Math.floor(c))) && extra(c, r);
  if (look.x || look.y || look.brow || settings.face.showBrows) {
    applyPatch(out, src, s, eyesPatch(faceGrid(skin, showOuter, out), look, settings.face.showBrows), showOuter, 'auto', keep(() => true));
  }
  if (state.eyeR) applyPatch(out, src, s, P.blink, showOuter, layer('blink'), keep((c) => c < 4));
  if (state.eyeL) applyPatch(out, src, s, P.blink, showOuter, layer('blink'), keep((c) => c >= 4));
  if (state.eyeR || state.eyeL) sides('blink');
  if (state.mouth) {
    const id = state.mouth === 2 && !isEmpty(P.mouthLoud) ? 'mouthLoud' : 'mouthQuiet';
    applyPatch(out, src, s, P[id], showOuter, layer(id));
    sides(id);
  }
  return out;
}

/**
 * One side of the head (8s × 8s texels; the front by default) of composed skin data, as ImageData:
 * as it shows ('auto'), the inner layer alone, or the outer layer (the inner one where the outer is empty).
 */
export function visibleFace(data, s, showOuter, layer = 'auto', side = 'front') {
  const n = 8 * s, [su, sv] = HEAD_SIDES[side];
  const img = new ImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = texel(data, (32 + su) * s + x, sv * s + y);
    const useOuter = layer === 'outer' || (layer === 'auto' && showOuter);
    const px = useOuter && o[3] >= 128 ? o : texel(data, su * s + x, sv * s + y);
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

/** Is the outer (hat) layer covering face pixel (c, r)? */
function outerCovers(data, s, c, r, showOuter) {
  return showOuter && texel(data, (40 + c) * s, (8 + r) * s)[3] >= 128;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const whiteish = (rgb) => Math.min(...rgb) > 170 && Math.max(...rgb) - Math.min(...rgb) < 60;

/**
 * Find the eyes on a face grid. Returns { skinTone, rows: [top..bottom], cols: [[right eye cols], [left eye cols]] }.
 * Eyes can be several rows tall (e.g. 2×2 eyes); every row uses the columns found on the main eye row.
 */
export function detectEyes(g) {
  const skinTone = toneOf(g);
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
  const lidBelow = (r, cs) => { const px = g[Math.min(7, r + 1)][cs[cs.length - 1]]; return isSkin(px) ? px : skinTone; };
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
    eyes.push({
      side, c0: Math.min(...cs), c1: Math.max(...cs), r0, r1: eRows[eRows.length - 1],
      white: cells.find((x) => x.l > mid).rgb, pupil: dark.reduce((a, b) => (b.l < a.l ? b : a)).rgb,
      p: { c0: Math.min(...dark.map((x) => x.c)), c1: Math.max(...dark.map((x) => x.c)), r0: Math.min(...dark.map((x) => x.r)), r1: Math.max(...dark.map((x) => x.r)) },
      lid: lidAbove(r0, cs), lidLow: lidBelow(eRows[eRows.length - 1], cs), covered, browRow: Math.max(0, r0 - 2),
    });
  }
  const hair = mostCommon(g.slice(0, 2).flat());
  return { eyes, lid: skinTone, brow: hair.map((v) => v * 0.6) };
}

/** Distinct colours on the face, most common first (for the editor palette). Every texel, so HD details count. */
export function facePalette(skin, showOuter) {
  const counts = new Map(), d = visibleFace(skin.data, skin.scale, showOuter).data;
  for (let k = 0; k < d.length; k += 4) {
    const h = rgbToHex(d[k], d[k + 1], d[k + 2]);
    counts.set(h, (counts.get(h) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
}

/** Skin tone as [r, g, b]: the most common colour in the lower 6 rows of the face. */
function toneOf(g) {
  const counts = new Map();
  for (let r = 2; r < 8; r++) for (let c = 0; c < 8; c++) {
    const k = g[r][c].join(',');
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
}
export const skinTone = (skin, showOuter) => rgbToHex(...toneOf(faceGrid(skin, showOuter)));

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
