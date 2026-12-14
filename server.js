// Local server: serves the app, stores shared state, and relays live tracking
// from the control page (in your browser) to OBS overlay pages.
//
//   http://localhost:8417/          control page (webcam, mic, settings)
//   http://localhost:8417/overlay   OBS Browser Source (just the model, transparent)
//
// The webcam API only works on https:// or http://localhost, so the page has to be
// served, not opened as a file.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { encode, encodeToFit } = require('./video');
const { setHook } = require('./keyhook');

const PORT = Number(process.env.PORT) || 8417;
// The app is offline: no Supabase settings, so src/cloud.js never connects.
const CONFIG_JS = `export default ${JSON.stringify({ version: require('./package.json').version })};\n`;
// Libraries the page loads from /vendor/... (served from node_modules).
const VENDOR = ['three/', 'lil-gui/', '@mediapipe/tasks-vision/'];

const ROOT = __dirname;
// The desktop app passes a folder in the user's profile (the app's own folder is read-only).
const DATA = process.env.VTUBER_DATA || path.join(ROOT, 'data');
const STATE_FILE = path.join(DATA, 'state.json');
const BG_FILE = path.join(DATA, 'background.bin');
const BG_META = path.join(DATA, 'background.json');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};
const MAX_BACKGROUND = 200e6;

fs.mkdirSync(DATA, { recursive: true });

function send(res, code, body = '', type = 'text/plain') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveFile(res, file, type) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

// ---- Shared background image/video (raw bytes + content type) -----------------
function handleBackground(req, res) {
  if (req.method === 'GET') {
    let meta;
    try { meta = JSON.parse(fs.readFileSync(BG_META, 'utf8')); } catch { return send(res, 404, 'No background'); }
    return serveFile(res, BG_FILE, meta.type);
  }
  if (req.method === 'PUT') {
    const type = String(req.headers['content-type'] || '');
    if (!/^(image|video)\/[\w.+-]+$/.test(type)) return send(res, 415, 'Only images and videos');
    const tmp = BG_FILE + '.tmp';
    const out = fs.createWriteStream(tmp);
    let size = 0, aborted = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BACKGROUND && !aborted) { aborted = true; req.unpipe(out); out.destroy(); fs.rm(tmp, () => {}); send(res, 413, 'Too large'); req.destroy(); }
    });
    req.pipe(out);
    out.on('finish', () => {
      if (aborted) return;
      fs.renameSync(tmp, BG_FILE);
      fs.writeFileSync(BG_META, JSON.stringify({ type, size, updated: Date.now() }));
      broadcast({ type: 'background' });
      send(res, 204);
    });
    return;
  }
  if (req.method === 'DELETE') {
    fs.rmSync(BG_FILE, { force: true });
    fs.rmSync(BG_META, { force: true });
    broadcast({ type: 'background' });
    return send(res, 204);
  }
  send(res, 405, 'Method not allowed');
}

// ---- Minecraft textures from the user's own installed game (read from the client jar, cached in data/mc) ----
// Nothing from the game ships with this app: if no jar is found the page falls back to its own drawn textures.
const zlib = require('zlib');
const os = require('os');
const MC_CACHE = process.env.MCVT_MC_CACHE || path.join(DATA, 'mc');
function findMcJar() {
  if (process.env.MCVT_MC_JAR && fs.existsSync(process.env.MCVT_MC_JAR)) return process.env.MCVT_MC_JAR;
  const roots = [path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '.minecraft', 'versions'),
    path.join(os.homedir(), '.minecraft', 'versions'), path.join(os.homedir(), 'Library', 'Application Support', 'minecraft', 'versions'),
    'D:/ModrinthApp/meta/versions', path.join(process.env.APPDATA || '', 'ModrinthApp', 'meta', 'versions')];
  let best = null;
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root); } catch { continue; }
    for (const d of dirs) {
      const jar = path.join(root, d, d + '.jar');
      try { const st = fs.statSync(jar); if (st.size > 15e6 && (!best || st.mtimeMs > best.t)) best = { jar, t: st.mtimeMs }; } catch {}
    }
  }
  return best?.jar || null;
}
let mcZip;   // { buf, entries: Map(name -> { method, csize, off }) } | null
function openMcZip() {
  if (mcZip !== undefined) return mcZip;
  mcZip = null;
  const jar = findMcJar();
  if (!jar) return null;
  try {
    const buf = fs.readFileSync(jar);
    let e = buf.length - 22;
    while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;   // end of central directory
    const n = buf.readUInt16LE(e + 10);
    let p = buf.readUInt32LE(e + 16);
    const entries = new Map();
    for (let i = 0; i < n; i++) {
      const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
      const off = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl);
      if (name.startsWith('assets/minecraft/textures/')) entries.set(name, { method, csize, off });
      p += 46 + nl + xl + cl;
    }
    mcZip = { buf, entries };
    console.log(`  Minecraft textures from ${jar}`);
  } catch (err) { console.warn('Could not read the Minecraft jar:', err.message); }
  return mcZip;
}
/** Block texture names the page can ask for (so map import picks textures without trial-and-error 404s). */
function mcIndex(res) {
  const names = new Set(), z = openMcZip();
  if (z) for (const k of z.entries.keys()) { const m = /^assets\/minecraft\/textures\/block\/([a-z0-9_]+)\.png$/.exec(k); if (m) names.add(m[1]); }
  try { for (const f of fs.readdirSync(path.join(MC_CACHE, 'block'))) names.add(f.replace(/\.png$/, '')); } catch {}
  send(res, 200, JSON.stringify([...names]), 'application/json');
}
function handleMcTexture(name, res) {
  if (name === 'index.json') return mcIndex(res);
  name = name.replace(/\.png$/, '');
  if (!/^((block|environment|particle|entity\/chest)\/[a-z0-9_]+|entity\/enchantment\/enchanting_table_book)$/.test(name)) return send(res, 404, 'Not found');
  const cached = path.join(MC_CACHE, name + '.png');
  if (fs.existsSync(cached)) return serveFile(res, cached, 'image/png');
  const z = openMcZip(), ent = z?.entries.get(`assets/minecraft/textures/${name}.png`);
  if (!ent) return send(res, 404, 'Not found');
  const h = ent.off, start = h + 30 + z.buf.readUInt16LE(h + 26) + z.buf.readUInt16LE(h + 28);
  const raw = z.buf.subarray(start, start + ent.csize);
  const png = ent.method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.writeFileSync(cached, png);
  serveFile(res, cached, 'image/png');
}

// ---- Offline pipeline: motion clips (clips/<name>.json) and pre-rendered videos (frames -> ffmpeg -> renders/<name>.mp4|webm)
const safeName = (s) => /^[\w.-]{1,80}$/.test(s) && !s.startsWith('.') ? s : null;
function readBody(req, max = 64e6) {
  return new Promise((ok, no) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { no(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks))); req.on('error', no);
  });
}
// ---- Projects: a recorded take (motion clip) plus the scene it was made in, in data/projects/<name>.json
async function handleProjects(req, res, urlPath) {
  try {
    const dir = path.join(DATA, 'projects');
    if (urlPath === '/api/projects') {
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ name: f.slice(0, -5), t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t) : [];
      return send(res, 200, JSON.stringify(list), 'application/json');
    }
    const name = safeName(decodeURIComponent(urlPath.slice('/api/project/'.length)));
    if (!name) return send(res, 400, 'Bad name');
    const file = path.join(dir, name + '.json');
    if (req.method === 'GET') return fs.existsSync(file) ? serveFile(res, file, 'application/json') : send(res, 404, 'Not found');
    if (req.method === 'PUT') { const body = await readBody(req); JSON.parse(body); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, body); return send(res, 200, 'ok'); }
    if (req.method === 'DELETE') { fs.rmSync(file, { force: true }); return send(res, 200, 'ok'); }
    return send(res, 405);
  } catch (e) { return send(res, 400, String(e.message || e)); }
}
async function handleOffline(req, res, urlPath) {
  try {
    const parts = urlPath.split('/').slice(3).map(decodeURIComponent), name = safeName(parts[0] || '');
    if (!name) return send(res, 400, 'Bad name');
    if (urlPath.startsWith('/api/clip/')) {
      if (req.method !== 'PUT') return send(res, 405);
      const body = await readBody(req); JSON.parse(body);   // must be JSON
      fs.mkdirSync(path.join(ROOT, 'clips'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'clips', name + '.json'), body);
      return send(res, 200, 'ok');
    }
    const dir = path.join(ROOT, 'renders', name), op = parts[1];
    if (op === 'start' && req.method === 'POST') { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); return send(res, 200, 'ok'); }
    if (/^\d+$/.test(op || '') && req.method === 'PUT') {
      fs.writeFileSync(path.join(dir, `f${String(+op).padStart(6, '0')}.png`), await readBody(req));
      return send(res, 200, 'ok');
    }
    if (op === 'done' && req.method === 'POST') {
      const q = new URL(req.url, 'http://x').searchParams, fps = Math.max(1, Math.min(120, +q.get('fps') || 30)), alpha = q.get('alpha') === '1';
      const out = path.join(ROOT, 'renders', name + (alpha ? '.webm' : '.mp4'));
      encode({ input: ['-framerate', String(fps), '-i', path.join(dir, 'f%06d.png')], out, look: Object.fromEntries(q), alpha, fps }, (err) => {
        if (!err) fs.rmSync(dir, { recursive: true, force: true });
        send(res, 200, JSON.stringify(err ? { ok: false, error: err } : { ok: true, file: '/renders/' + path.basename(out) }), 'application/json');
      });
      return;
    }
    return send(res, 404, 'Not found');
  } catch (e) { return send(res, 400, String(e.message || e)); }
}

// ---- Recordings: the page uploads what Chrome recorded (PUT), it is converted to standard video colours, then downloaded
// (GET, which removes the server's copy). Streamed to disk, so long recordings are fine.
function handleRecord(req, res, urlPath) {
  const name = safeName(urlPath.slice('/api/record/'.length)), dir = path.join(ROOT, 'renders');
  if (!name) return send(res, 400, 'Bad name');
  if (req.method === 'GET') {
    const file = path.join(dir, name);
    if (!/^minecraft-vtuber-[\w-]+\.(mp4|webm)$/.test(name) || !fs.existsSync(file)) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Content-Disposition': `attachment; filename="${name}"` });
    res.on('finish', () => fs.rm(file, { force: true }, () => {}));
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    return;
  }
  if (req.method !== 'PUT' || !/^minecraft-vtuber-[\w-]+$/.test(name)) return send(res, 405);
  const q = new URL(req.url, 'http://x').searchParams, alpha = q.get('alpha') === '1', fps = Math.max(1, Math.min(120, +q.get('fps') || 60));
  fs.mkdirSync(dir, { recursive: true });
  const src = path.join(dir, name + '.src'), out = path.join(dir, name + (alpha ? '.webm' : '.mp4')), w = fs.createWriteStream(src);
  const fail = (e) => { fs.rm(src, { force: true }, () => {}); if (!res.headersSent) send(res, 500, String(e)); };
  req.on('aborted', () => { w.destroy(); fail('upload stopped'); });
  w.on('error', fail);
  const mb = alpha ? 0 : Math.max(0, Math.min(1000, +q.get('fit') || 0)), seconds = +q.get('seconds') || 0;   // fit: largest file size in MB
  const job = { input: [...(alpha ? ['-c:v', 'libvpx-vp9'] : []), '-i', src], out, look: Object.fromEntries(q), alpha, fps, live: true, quality: q.get('quality'), mbps: Math.max(0, Math.min(100, +q.get('mbps') || 0)), mb, seconds, audio: q.get('audio') === '1' };
  w.on('finish', () => encode(job, (err) => {   // full quality first: short clips often fit as they are
    if (!err && mb && seconds && fs.statSync(out).size > mb * 1e6) return encodeToFit(job, finish);
    finish(err);
  }));
  const finish = (err) => {
    if (err) return fail(err);
    fs.rm(src, { force: true }, () => {});
    send(res, 200, JSON.stringify({ ok: true, name: path.basename(out), size: fs.statSync(out).size }), 'application/json');
  };
  req.pipe(w);
}

// ---- Minecraft maps (data/maps/*.schem | *.nbt): list, parse for the page, upload from the page
const { parseMap } = require('./mcmap');
const MAPS = path.join(DATA, 'maps');
const mapName = (s) => /^[\w -]{1,80}\.(schem|nbt)$/i.test(s) && !s.startsWith('.') ? s : null;
async function handleMaps(req, res, urlPath) {
  try {
    if (urlPath === '/api/maps') {
      let files = [];
      try { files = fs.readdirSync(MAPS).filter(mapName).sort(); } catch {}
      return send(res, 200, JSON.stringify(files), 'application/json');
    }
    const name = mapName(urlPath.slice('/api/map/'.length));
    if (!name) return send(res, 400, 'Bad map name (letters, digits, _ - and spaces, ending .schem or .nbt)');
    const file = path.join(MAPS, name);
    if (req.method === 'GET') {
      let buf; try { buf = fs.readFileSync(file); } catch { return send(res, 404, 'No such map'); }
      return send(res, 200, JSON.stringify(parseMap(buf, name)), 'application/json');
    }
    if (req.method === 'PUT') {
      const buf = await readBody(req);
      const map = parseMap(buf, name);   // refuse files we can't read
      fs.mkdirSync(MAPS, { recursive: true });
      fs.writeFileSync(file, buf);
      console.log(`  map ${name}: ${map.size.join('x')}, ${map.palette.length} block states, spawn ${map.markers.spawn ? 'found' : 'missing'}, ${map.markers.cams.length} cameras`);
      return send(res, 200, JSON.stringify({ ok: true, size: map.size, spawn: !!map.markers.spawn, cams: map.markers.cams.length }), 'application/json');
    }
    return send(res, 405, 'Method not allowed');
  } catch (e) { return send(res, 400, 'Could not read the map: ' + (e.message || e)); }
}

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // Scripted motion from local tools: curl -X POST localhost:8417/api/motion -d '{"pose":"wave"}'.
  // Browsers always send Origin on a cross-site POST, so this only refuses other websites.
  if (urlPath === '/api/motion' && req.method === 'POST') {
    if (!allowedOrigin(req.headers.origin)) return send(res, 403, 'Forbidden');
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
    req.on('end', () => {
      let msg; try { msg = JSON.parse(body || '{}'); } catch { return send(res, 400, 'Bad JSON'); }
      broadcast({ ...msg, type: 'motion' }, null, 'control');
      send(res, 200, 'ok');
    });
    return;
  }
  // Writes only from our own pages (blocks other websites from changing your setup).
  if (req.method !== 'GET' && req.method !== 'HEAD' && !allowedOrigin(req.headers.origin, true)) return send(res, 403, 'Forbidden');
  if (urlPath.startsWith('/api/clip/') || urlPath.startsWith('/api/render/')) return handleOffline(req, res, urlPath);
  if (urlPath === '/api/projects' || urlPath.startsWith('/api/project/')) return handleProjects(req, res, urlPath);
  if (urlPath.startsWith('/api/record/')) return handleRecord(req, res, urlPath);
  if (urlPath === '/api/presets') {   // saved presets (the list of names and settings)
    const file = path.join(DATA, 'presets.json');
    if (req.method === 'GET') return fs.existsSync(file) ? serveFile(res, file, 'application/json') : send(res, 200, '[]', 'application/json');
    if (req.method !== 'PUT') return send(res, 405);
    readBody(req, 16e6).then((body) => {
      if (!Array.isArray(JSON.parse(body))) throw new Error('not a list');
      fs.writeFileSync(file + '.tmp', body); fs.renameSync(file + '.tmp', file);
      send(res, 200, 'ok');
    }).catch((e) => send(res, 400, String(e.message || e)));
    return;
  }
  if (urlPath === '/api/state') {
    if (req.method !== 'GET') return send(res, 405);
    return serveFile(res, STATE_FILE, 'application/json');
  }
  if (urlPath === '/api/background') return handleBackground(req, res);
  if (urlPath === '/api/maps' || urlPath.startsWith('/api/map/')) return handleMaps(req, res, urlPath);
  if (urlPath.startsWith('/api/mc/')) return handleMcTexture(urlPath.slice(8), res);
  if (urlPath === '/config.js') return send(res, 200, CONFIG_JS, TYPES['.js']);
  if (urlPath === '/' || urlPath === '/overlay' || urlPath === '/overlay/') urlPath = '/index.html';
  if (urlPath === '/pngtuber') { res.writeHead(301, { Location: '/pngtuber/' + (req.url.split('?')[1] ? '?' + req.url.split('?')[1] : '') }); return res.end(); }
  if (urlPath.endsWith('/')) urlPath += 'index.html';   // folder pages, e.g. /pngtuber/
  // Never serve stored data or dotfiles (.env holds your keys).
  if (urlPath.startsWith('/data/') || /\/\./.test(urlPath)) return send(res, 404, 'Not found');
  if (urlPath.startsWith('/vendor/')) {
    const rel = urlPath.slice('/vendor/'.length);
    if (!VENDOR.some((v) => rel.startsWith(v))) return send(res, 404, 'Not found');
    urlPath = `/node_modules/${rel}`;
    // electron-builder drops every node_modules/*/examples folder, so the packaged app ships the three.js
    // add-ons it uses in three-addons/ instead (see "files" in package.json).
    const addon = rel.match(/^three\/examples\/jsm\/(.+)$/);
    if (addon && !fs.existsSync(path.join(ROOT, urlPath))) urlPath = `/three-addons/${addon[1]}`;
  }
  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden');
  serveFile(res, file, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
});

// ---- Live relay ------------------------------------------------------------------
function allowedOrigin(origin, requirePresent = false) {
  if (!origin) return !requirePresent;   // OBS and same-page requests may omit it
  try {
    const u = new URL(origin);
    return (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && Number(u.port || 80) === PORT;
  } catch { return false; }
}

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 32e6,
  verifyClient: ({ origin }) => allowedOrigin(origin),
});
// ws re-emits the HTTP server's errors (e.g. EADDRINUSE); `ready` below reports them, so don't crash here.
wss.on('error', () => {});

function broadcast(msg, except, role) {
  const data = typeof msg === 'string' ? msg : JSON.stringify(msg);
  for (const c of wss.clients) {
    if (c !== except && c.readyState === 1 && (!role || c.role === role)) c.send(data);
  }
}
function overlayCount() { let n = 0; for (const c of wss.clients) if (c.role === 'overlay') n++; return n; }
function announceOverlays() { broadcast({ type: 'overlays', count: overlayCount() }, null, 'control'); }

function updateHook() {
  const on = [...wss.clients].some((c) => c.keyhook && c.readyState === 1);
  setHook(on, (m) => { const t = JSON.stringify(m); for (const c of wss.clients) if (c.keyhook && c.readyState === 1) c.send(t); });
}

let poseSrc = null;   // the control page whose poses go to the overlays
wss.on('connection', (ws) => {
  ws.role = 'unknown';
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    switch (msg.type) {
      case 'hello':
        ws.role = msg.role === 'overlay' ? 'overlay' : 'control';
        announceOverlays();
        break;
      case 'state':           // full settings + skin from the control page: save and pass on
        if (ws.role !== 'control' || !msg.state) return;
        fs.writeFile(STATE_FILE + '.tmp', JSON.stringify(msg.state), (err) => {
          if (!err) fs.rename(STATE_FILE + '.tmp', STATE_FILE, () => {});
        });
        broadcast(raw.toString(), ws, 'overlay');
        break;
      case 'pose': {          // live tracking, many times a second: pass on from ONE control page only
        if (ws.role !== 'control') return;
        // Two control windows (app + a browser tab) would alternate poses and make the overlay flicker.
        // Stick to one source; a page with tracking running wins over an idle one, a silent source expires after 1 s.
        const now = Date.now(), cur = poseSrc && poseSrc.readyState === 1 && now - poseSrc.lastPose < 1000 ? poseSrc : null;
        if (cur && cur !== ws && !(msg.live && !cur.live)) return;
        poseSrc = ws; ws.lastPose = now; ws.live = !!msg.live;
        broadcast(raw.toString(), ws, 'overlay');
        break;
      }
      case 'motion':          // scripted motion (pose tweens, clips): from any page or script to the control page
        broadcast(raw.toString(), ws, 'control');
        break;
      case 'keyhook':         // the character's hands follow the real keyboard: only while a control page asks for it
        if (ws.role === 'control') { ws.keyhook = !!msg.on; updateHook(); }
        break;
      case 'camera':
      case 'png':             // PNGtuber player: show pose / play cues (from its control panel)
        if (ws.role === 'control') broadcast(raw.toString(), ws, 'overlay');
        break;
    }
  });
  ws.on('close', () => { if (ws.role === 'overlay') announceOverlays(); if (ws.keyhook) updateHook(); if (ws.role === 'control') maybeQuit(); });
});
// Opened as an app (start.bat): closing the app window also stops the server, unless OBS still shows the overlay.
// A reload reconnects within a moment, so wait a few seconds before deciding.
let quitTimer = null;
function maybeQuit() {
  if (process.env.MCVT_BROWSER === undefined || quitTimer) return;
  quitTimer = setTimeout(() => {
    quitTimer = null;
    const open = [...wss.clients].some((c) => c.readyState === 1 && (c.role === 'control' || c.role === 'overlay'));
    if (!open) { console.log('  App window closed: stopping.'); process.exit(0); }
  }, 8000);
}

server.requestTimeout = 0;   // big recordings upload and convert for longer than Node's 5 minute default
// Resolves once listening; rejects if the port is taken (e.g. another copy is running).
const ready = new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`\n  Minecraft VTuber running`);
    console.log(`    Control page (open in Chrome/Edge/Opera):  http://localhost:${PORT}`);
    console.log(`    OBS Browser Source URL:              http://localhost:${PORT}/overlay`);
    console.log(`  (Ctrl+C to stop)\n`);
    resolve(PORT);
    // Set by start.bat: open the control page in its own app window (no tabs or address bar) only now that we are listening.
    const browser = process.env.MCVT_BROWSER;
    if (browser !== undefined) {
      const { spawn } = require('child_process');
      const url = `http://localhost:${PORT}`;
      const [cmd, args] = browser !== 'default'
        ? [browser, [`--app=${url}`, '--window-size=1600,900', `--user-data-dir=${path.join(DATA, 'browser')}`, '--no-first-run', '--no-default-browser-check',
            '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
            '--autoplay-policy=no-user-gesture-required']]
        : ['cmd', ['/c', 'start', '', url]];
      spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    }
  });
});

module.exports = { ready, PORT };
