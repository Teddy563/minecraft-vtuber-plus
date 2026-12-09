// Roughly where the keyboard is being pressed and how the mouse moves, so the character's hands can follow while you play.
// Off unless switched on in the app. Nothing is stored or logged. Every key becomes a rough zone (about two keys wide)
// right here, so which letters were typed never leaves this file; zones go only to the app's own page on this computer.
const { spawn } = require('child_process');
const path = require('path');

// Windows virtual-key codes by keyboard row, left to right.
const ROWS = [
  [0xC0, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x30, 0xBD, 0xBB, 0x08],
  [0x09, 0x51, 0x57, 0x45, 0x52, 0x54, 0x59, 0x55, 0x49, 0x4F, 0x50, 0xDB, 0xDD, 0xDC],
  [0x14, 0x41, 0x53, 0x44, 0x46, 0x47, 0x48, 0x4A, 0x4B, 0x4C, 0xBA, 0xDE, 0x0D],
  [0xA0, 0x5A, 0x58, 0x43, 0x56, 0x42, 0x4E, 0x4D, 0xBC, 0xBE, 0xBF, 0xA1],
  [0xA2, 0x5B, 0xA4, 0x20, 0xA5, 0xA3],
];
const ZONES = 7, SPOT = new Map();
ROWS.forEach((r, row) => r.forEach((vk, i) => SPOT.set(vk, { x: vk === 0x20 ? 0.36 : (Math.floor((i + 0.5) / r.length * ZONES) + 0.5) / ZONES, row })));

let proc = null;
/** Start / stop. send(msg): { type: 'keys', x, row, down } | { type: 'mouse', dx, dy } | { type: 'mouse', click }. */
function setHook(on, send) {
  if (!on) { proc?.kill(); proc = null; return; }
  if (proc || process.platform !== 'win32' || process.env.NO_KEYHOOK) return;   // NO_KEYHOOK: test servers never read the keyboard
  const p = proc = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'keyhook.ps1'), [...SPOT.keys(), 1, 2].join('-'), String(process.pid)],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let rest = '';
  p.stdout.on('data', (d) => {
    const lines = (rest + d).split(/\r?\n/); rest = lines.pop();
    for (const l of lines) {
      const [c, a, b] = l.split(' ');
      if (c === 'm') send({ type: 'mouse', dx: +a, dy: +b });
      else if (c !== 'd' && c !== 'u') console.warn('keyboard follower:', l);
      else if (+a <= 2) send({ type: 'mouse', click: c === 'd' });
      else { const s = SPOT.get(+a); if (s) send({ type: 'keys', ...s, down: c === 'd' }); }
    }
  });
  const gone = () => { if (proc === p) proc = null; };
  p.on('error', gone); p.on('close', gone);
}
process.on('exit', () => proc?.kill());
module.exports = { setHook };
