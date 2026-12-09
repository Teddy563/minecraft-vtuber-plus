// Ear / hoodie-string detection on synthetic skins (pure parts of src/dangle.js, without three.js).
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/dangle.js', import.meta.url), 'utf8');
const pure = src.slice(src.indexOf('const at ='), src.indexOf('// One mesh from'));   // before the first use of THREE
const { detectEars, detectHood, detectNose, detectRopes, editPixels } = await import('data:text/javascript,' + encodeURIComponent(pure));
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const skin = () => ({ width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4) });
const put = (s, x, y, c) => s.data.set([...c, 255], (y * 64 + x) * 4);
const spec = (name, axis, sign, su, sv, cell) => ({ name, axis, sign, su, sv, cols: 8, rows: 8, cell });
const specs = [spec('right', 0, -1, 0, 8, (i, j) => [0, 7 - j, i]), spec('front', 2, 1, 8, 8, (i, j) => [i, 7 - j, 7]), spec('left', 0, 1, 16, 8, (i, j) => [7, 7 - j, 7 - i]),
  spec('back', 2, -1, 24, 8, (i, j) => [7 - i, 7 - j, 0]), spec('top', 1, 1, 8, 0, (i, j) => [i, 7, j])];
const B = [155, 112, 74], BLUE = [40, 98, 156], W = [242, 239, 225];

ok(!detectEars(skin(), specs) && !detectRopes(skin()).length, 'empty skin: nothing');
const bear = skin();
for (const c of [0, 1, 6, 7]) for (const r of [0, 1]) put(bear, 40 + c, 8 + r, B);
for (let c = 0; c < 8; c++) put(bear, 40 + c, 10, B);   // hat brim below the ears
const e = detectEars(bear, specs);
ok(e && e.pixels.length === 8 && e.sides[0].length === 4 && e.sides[1].length === 4 && e.sides[0].every((x) => x.cell[0] < 2), 'two ears of 4 cells, brim left alone');
const hair = skin();
for (let r = 0; r < 6; r++) for (const c of [0, 1, 6, 7]) put(hair, 40 + c, 8 + r, B);
ok(!detectEars(hair, specs), 'long side hair is not an ear');
for (let c = 0; c < 8; c++) put(bear, 40 + c, 8, B);
ok(!detectEars(bear, specs), 'a full fringe is not an ear');

const hoodie = skin();
for (let c = 0; c < 8; c++) for (let r = 0; r < 12; r++) put(hoodie, 20 + c, 20 + r, BLUE);
ok(!detectRopes(hoodie).length, 'plain hoodie: no strings');
for (const c of [1, 6]) for (const r of [2, 3, 4]) put(hoodie, 20 + c, 20 + r, W);
const ropes = detectRopes(hoodie);
ok(ropes.length === 2 && ropes[0].col === 1 && ropes[1].col === 6 && ropes[0].row === 2 && ropes[0].colors.length === 3, 'both strings found');
const fixed = editPixels(hoodie, ropes.flatMap((r) => r.edits));
ok(!detectRopes(fixed).length && fixed.data[(22 * 64 + 21) * 4] === BLUE[0], 'painted over with the hoodie colour');

const face = skin();
ok(!detectNose(face) && !detectHood(face), 'empty skin: no nose, no hood');
for (const c of [3, 4]) put(face, 40 + c, 14, [32, 32, 32]);
ok(detectNose(face)?.cells.length === 2, 'nose found');
for (let c = 0; c < 8; c++) put(face, 40 + c, 14, B);
ok(!detectNose(face), 'a band across the face is not a nose');
for (let r = 0; r < 4; r++) for (let c = 1 + (r >> 1); c < 7 - (r >> 1); c++) put(face, 32 + c, 36 + r, BLUE);
ok(detectHood(face)?.rows.length === 4, 'hood found');
for (let r = 0; r < 12; r++) for (let c = 0; c < 8; c++) put(face, 32 + c, 36 + r, BLUE);
ok(!detectHood(face), 'a full jacket back is not a hood');
console.log('dangle ok');
