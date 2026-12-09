// Face key combos: which face is showing for the keys being held. Combos live in settings.emotes.keys (key codes).
export const FACES = {
  happy: '😊 Happy', sad: '😢 Sad', angry: '😠 Angry', surprised: '😮 Surprised', confused: '🤨 Confused', suspicious: '🧐 Suspicious',
  shocked: '😱 Shocked', excited: '🤩 Excited', curious: '🤔 Curious', sleepy: '😪 Sleepy', smug: '😏 Smug', nose: '👃 Nose wiggle',
};
const MOD = /^(Alt|Control|Shift|Meta)(Left|Right)?$/;
/** Left and right modifier keys count as the same key. */
export const keyCode = (code) => MOD.exec(code)?.[1] || code;
export const isMod = (code) => MOD.test(code);

/** down: held key codes in the order they were pressed. The combo finished last wins; a longer one beats a shorter one. */
export function activeFaces(down, keys) {
  let mood = '', best = -1, nose = false;
  for (const id of Object.keys(FACES)) {
    const c = keys?.[id];
    if (!c?.length || !c.every((k) => down.includes(k)) || down.some((k) => isMod(k) && !c.includes(k))) continue;
    if (id === 'nose') { nose = true; continue; }
    const score = Math.max(...c.map((k) => down.indexOf(k))) * 10 + c.length;
    if (score > best) { best = score; mood = id; }
  }
  return { mood, nose };
}

const NAMES = { Minus: '-', Equal: '=', Control: 'Ctrl', Meta: 'Win', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
export const comboText = (c) => (c?.length ? c.map((k) => NAMES[k] || k.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')).join(' + ') : 'none');
