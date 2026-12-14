// Face key combos: node tests/hotkeys.test.mjs
import { readFileSync } from 'node:fs';
import { loadSrc } from './load-src.mjs';
const load = (f) => import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')));
const { activeFaces, FACES, keyCode, comboText } = await load('hotkeys.js'), { DEFAULTS } = await loadSrc('settings.js');
const K = DEFAULTS().emotes.keys, ok = (c, m) => { if (!c) throw new Error(m); };
ok(Object.keys(FACES).every((f) => K[f]?.length > 1), 'every face has a combo');
ok(new Set(Object.values(K).map((c) => [...c].sort().join())).size === Object.keys(FACES).length, 'no combo used twice');
ok(activeFaces(['KeyF'], K).mood === '' && activeFaces(['Digit1'], K).mood === '', 'one key alone does nothing');
ok(activeFaces(['KeyF', 'Digit1'], K).mood === 'happy', 'F + 1');
ok(activeFaces(['KeyF', 'Digit1', 'Digit2'], K).mood === 'sad', 'the last one pressed wins');
ok(activeFaces(['KeyW', 'KeyF', 'Digit1'], K).mood === 'happy', 'works while walking');
ok(activeFaces(['Alt', 'KeyF', 'Digit1'], K).mood === '', 'an extra modifier is another shortcut');
ok(activeFaces(['Alt', 'Digit1'], { happy: ['Digit1'], sad: ['Alt', 'Digit1'] }).mood === 'sad', 'own combos');
const both = activeFaces(['KeyF', 'Digit3', 'KeyN'], K); ok(both.nose && both.mood === 'angry', 'nose on top of a face');
ok(keyCode('AltRight') === 'Alt' && comboText(['Control', 'KeyQ']) === 'Ctrl + Q', 'names');
console.log('hotkeys ok');
