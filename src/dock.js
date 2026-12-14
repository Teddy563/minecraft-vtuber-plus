// The editor layout: tabs down both sides, the picture in the middle, a hotbar of faces under it (dock.css).
// It holds no settings of its own: the settings folders (lil-gui) and button groups (buildQuickPanel) move into the tabs.
import { FACES, comboText } from './hotkeys.js';
import { ROOMS } from './rooms.js';
import { GEAR } from './gear.js';

const TABS = {   // id: [side, label, block icon, heading, button groups, settings folders] (both matched by the start of their title)
  cam: ['l', 'Webcam', 'observer_front', 'Webcam & tracking', ['Tracking quality'], ['Inputs', 'Face tracking', 'Mouth', 'Arm & hand', 'Body tracking', 'Full body']],
  rooms: ['l', 'Rooms', 'grass_block_side', 'Rooms & cameras', ['Background', 'Camera angles'], ['Scene', '🎥 Cameras']],
  desk: ['l', 'Desk', 'crafting_table_front', 'Streamer desk', ['🎮', 'Desk cameras', ...Object.values(GEAR).map(([t]) => t), 'Pose'], ['Body lock']],
  presets: ['l', 'Presets', 'bookshelf', 'My presets', [], []],
  face: ['r', 'Faces', 'carved_pumpkin', 'Faces & eyes', ['Eyes', '⌨', 'Faces'], ['Expressions', 'Moods']],
  body: ['r', 'Look', 'blue_wool', 'Character', ['Physics'], ['Skin', 'Model', 'Nametag']],
  move: ['r', 'Motion', 'piston_side', 'Animation', ['Idle animations', 'Talking', 'Animation style', 'Custom idle', 'Example'], ['Idle animation', 'Preset poses']],
  light: ['r', 'Lights', 'glowstone', 'Lights & colours', ['Lighting', ''], ['Lighting', '🖥 Screen']],
  rec: ['r', 'Record', 'redstone_block', 'Record & system', ['Recording'], ['Record', 'OBS', 'Performance', 'Save']],
};
const WORLDS = { grass: '🌿 Grass field', house: '🏠 Wooden house', room: '🧱 Gaming room', studio: '🟦 Studio', none: '◻ No room' };
const TOP = 40, FOOT = 24, HOT = 68, STRIP = 58;

export function buildDock(app) {
  const $ = (id) => document.getElementById(id), body = document.body;
  const el = (tag, cls = '', text = '', props = {}) => Object.assign(document.createElement(tag), { className: cls, textContent: text, ...props });
  const toggles = [], track = (b, on) => { toggles.push([b, on]); return b; };
  const sync = () => { for (const [b, on] of toggles) b.classList.toggle('on', !!on()); };
  const btn = (text, title, fn, on, cls = '') => { const b = el('button', 'mcb ' + cls, text, { title }); b.onclick = () => { fn(); b.blur(); sync(); }; return on ? track(b, on) : b; };
  const row = (...c) => { const d = el('div', 'mcrow'); d.append(...c); return d; };
  const s = () => app.settings, rescene = () => { app.applyScene(); app.refreshGui(); app.save(); };
  /** One click arm looks: [label, tooltip, model joints, arm settings]. */
  const ARM_STYLES = {
    trailer: ['🎬 Trailer', 'Block arms that follow your palm; raised hands swing out from the head for clean waves', false, { aim: 'palm', waveOut: 32, gestureAssist: true, assistStrength: 0.7, smoothing: 0.7 }],
    vanilla: ['🧱 Vanilla', 'Block arms like the game, a little lean-out when raised', false, { aim: 'palm', waveOut: 18, gestureAssist: true, assistStrength: 0.6, smoothing: 0.55 }],
    exact: ['🎯 Exact', 'Block arms point exactly at your wrist, no help', false, { aim: 'wrist', waveOut: 0, gestureAssist: false, smoothing: 0.45 }],
    bendy: ['💪 Bendy', 'Arms and legs with elbows and knees', true, { gestureAssist: true, assistStrength: 0.6, smoothing: 0.55 }],
  };
  function armStyle(id) {
    const [, , joints, o] = ARM_STYLES[id], m = s().model, rebuild = !!m.elbows !== joints || !!m.knees !== joints;
    Object.assign(s().arms, o, { style: id }); m.elbows = m.knees = joints;
    if (rebuild) app.rebuildModel();
    app.refreshGui(); app.save();
  }
  /** Projects: record a take of your motion, then replay it in any room, with other props or cameras, or render it. */
  const projects = () => {
    const box = el('div'), list = el('div');
    let recording = false;
    const take = btn('⏺ Take', 'Record your motion (face, arms, body, mouth). Press again to stop and name it', async () => { recording = await app.takeToggle(); take.classList.toggle('red', recording); take.textContent = recording ? '⏹ Stop take' : '⏺ Take'; });
    const draw = async () => {
      const all = await app.listProjects();
      list.replaceChildren(...(all.length ? all.map(({ name }) => {
        const d = el('div', 'mcproj'); d.append(el('b', '', name),
          row(btn('▶ Play', 'Play the take in the scene you have now', () => app.playProject(name)), btn('Loop', 'Play it on a loop', () => app.playProject(name, true)), btn('Stop', 'Stop: back to live tracking', () => app.motion.stop()),
            btn('Its scene', 'Load the room, props, camera and light it was saved with', () => app.loadProjectScene(name)), btn('Use this scene', 'Keep the scene you have now for this take', () => app.projectKeepScene(name)),
            btn('Render video', 'Render it to a video file (Record settings: size, fps, 16:9 / 9:16)', () => app.renderProject(name)), btn('Delete', 'Delete this project', () => { if (confirm(`Delete "${name}"?`)) app.deleteProject(name); })));
        return d;
      }) : [el('p', 'hint', 'No projects yet: press ⏺ Take, act it out, press again.')]));
    };
    app.onProjects = draw;
    box.append(el('h3', '', 'Projects'), row(take), list); draw();
    return box;
  };
  /** Colour and lights of each desk piece (white = as it was made). */
  const gearColors = () => {
    const box = el('div'); box.append(el('h3', '', 'Colours'));
    for (const [kind, label] of [['keyboard', 'Keyboard'], ['mouse', 'Mouse'], ['pad', 'Mouse pad'], ['chair', 'Chair'], ['desk', 'Table'], ['monitors', 'Monitors']]) {
      const C = () => ((s().desk.colors ||= {})[kind] ||= {}), d = el('label', 'mccolor'), pick = el('input', '', '', { type: 'color', value: s().desk.colors?.[kind]?.tint || '#ffffff', title: 'Colour (white = as made)' });
      pick.oninput = () => { C().tint = pick.value; app.world.tintGear(s().desk.colors); app.save(); };
      d.append(el('span', '', label), pick, btn('↺', 'Back to its own colours', () => { C().tint = '#ffffff'; pick.value = '#ffffff'; app.world.tintGear(s().desk.colors); app.save(); }),
        btn('💡', 'RGB lights on / off', () => { C().lights = C().lights === false; app.world.tintGear(s().desk.colors); app.save(); }, () => s().desk.colors?.[kind]?.lights !== false));
      box.append(d);
    }
    return box;
  };
  /** Saved camera angles: drag the view, then 📌 save; click one to go back to it, ✕ forgets it. */
  const myAngles = () => {
    const box = el('div'), draw = () => {
      const list = s().desk.angles || [];
      box.replaceChildren(el('h3', '', 'My angles'), row(btn('📌 Save this angle', 'Drag the view with the mouse (right button moves, wheel zooms), then save it', () => { app.saveAngle(); draw(); }, null, 'go')),
        ...list.map((a, i) => row(btn(a.name, 'Go to this angle', () => app.deskCam(a)), btn('✕', 'Forget this angle', () => { list.splice(i, 1); app.save(); draw(); }))));
    };
    draw(); return box;
  };

  // ---- Tabs
  let state = { l: 'rooms', r: 'face' };
  try { Object.assign(state, JSON.parse(localStorage.getItem('mcvt-dock'))); } catch { /* defaults */ }
  const strips = {}, panes = {}, pages = {}, secs = [...$('quick').querySelectorAll('.sec')], folders = [...app.gui.folders];
  for (const side of ['l', 'r']) {
    strips[side] = el('div', `mc-strip ${side} hud`); panes[side] = el('div', `mc-pane ${side} hud`); panes[side].append(el('h2'));
    body.append(strips[side], panes[side]);
  }
  const take = (list, name, title) => { const i = list.findIndex((x) => (name ? title(x).startsWith(name) : !title(x))); return i < 0 ? null : list.splice(i, 1)[0]; };
  for (const [id, [side, label, icon, , groups, names]] of Object.entries(TABS)) {
    const page = (pages[id] = el('div', 'page')), b = el('button', '', '', { title: TABS[id][3] });
    const img = el('img', '', '', { src: `/api/mc/block/${icon}.png`, alt: '' }); img.onerror = () => img.remove();   // no game installed: text only
    b.append(img, label); b.onclick = () => { open(side, state[side] === id ? '' : id); b.blur(); };
    strips[side].append(track(b, () => state[side] === id)); panes[side].append(page);
    if (id === 'cam') fillCam(page); else if (id === 'rooms') fillRooms(page); else if (id === 'presets') page.append($('quick').querySelector('.presets')); else if (id === 'face') fillFace(page); else if (id === 'light') fillLight(page); else if (id === 'rec') page.prepend(row(btn('🎬 Video setup', 'Ready to record a video: 1080p, 60 fps, 16:9, trailer light, steadier hands', () => app.videoSetup(), null, 'go')), projects()); else if (id === 'desk') page.append(myAngles(), gearColors(), slider('Webcam angle', 'How far your webcam stands to the side of the screen you look at (double-click: 1)', () => s().desk, 'monitorAngle', 0, 1.2, () => {}), slider('Mouse hand', 'How far the hand moves with your mouse (double-click: 1)', () => s().desk, 'mouseAmount', 0.1, 3, () => {}));
    for (const g of groups) { const sec = take(secs, g, (x) => x.firstChild.textContent); if (sec) page.append(sec); }
    names.forEach((n, i) => { const f = take(folders, n, (x) => x._title); if (f) { page.append(f.domElement); f[i || id === 'cam' || id === 'rooms' || id === 'face' ? 'close' : 'open'](); } });
  }
  pages.rec.append(...folders.map((f) => f.domElement), ...secs);   // anything without a home yet
  app.gui.domElement.style.display = 'none'; $('quick').style.display = 'none';

  function open(side, id) {
    state[side] = id; localStorage.setItem('mcvt-dock', JSON.stringify(state));
    for (const [k, p] of Object.entries(pages)) if (TABS[k][0] === side) p.hidden = k !== id;
    panes[side].hidden = !id; if (id) panes[side].firstChild.textContent = TABS[id][3];
    layout(); sync();
  }

  // ---- What the tabs hold besides settings
  function fillCam(page) {
    const start = btn('', 'Start / stop face tracking', () => app.toggleCamera(), () => { start.textContent = app.tracker?.running ? '■ Stop webcam' : '▶ Start webcam'; start.classList.toggle('red', !!app.tracker?.running); return false; }, 'go');
    const mon = (id, t) => btn(t, 'Where your main monitor stands: look at it, then click', () => app.setMonitor(id), () => s().desk.monitor === id);
    page.append($('preview'), $('mic'), row(start), row(btn('Calibrate', 'Look straight ahead, then click (C)', () => app.calibrate()), btn('Gaze', 'Look at the lens or your screen, then click (G)', () => app.calibrateGaze()),
      btn('Mirror', 'Move like a mirror', () => { s().tracking.mirror = !s().tracking.mirror; rescene(); }, () => s().tracking.mirror)),
      row(btn('🎤 Microphone', 'Start / stop the microphone', () => app.toggleMic(), () => app.mic?.running)), el('h3', '', 'My monitor is'), row(mon('left', 'Left'), mon('center', 'Centre'), mon('right', 'Right')),
      el('h3', '', 'Arm style'), row(...Object.entries(ARM_STYLES).map(([id, [label, tip]]) => btn(label, tip, () => armStyle(id), () => s().arms.style === id))),
      slider('Wave out', 'How far a raised arm leans out from your head, like the trailers (0 = exactly where your hand is)', () => s().arms, 'waveOut', 0, 60, () => {}),
      row(btn('Arm collision', 'Arms never go through the body or head', () => { const a = s().animation; a.armCollide = a.armCollide === false; app.save(); }, () => s().animation.armCollide !== false),
        btn('Gesture help', 'Straightens almost-straight arms and snaps pointing to clean directions', () => { s().arms.gestureAssist = s().arms.gestureAssist === false; app.save(); }, () => s().arms.gestureAssist !== false),
        btn('Hand twist', 'The arm block turns with your hand', () => { s().arms.handTwist = !s().arms.handTwist; app.save(); }, () => !!s().arms.handTwist)));
  }
  function fillRooms(page) {
    const cards = (list) => { const d = el('div', 'cards'); for (const [id, label, fn, on] of list) {
      const b = el('button'), img = el('img', '', '', { src: `/assets/rooms/${id}.jpg`, alt: '', loading: 'lazy' }); img.onerror = () => img.remove();
      b.append(img, el('span', '', label)); b.onclick = () => { fn(); b.blur(); sync(); }; d.append(track(b, on));
    } return d; };
    const sky = (id, t) => btn(t, 'Sky', () => { s().scene.sky = id; rescene(); }, () => s().scene.sky === id);
    page.append(el('h3', '', 'Streamer desk'), cards(Object.entries(ROOMS).map(([id, [label]]) => [id, label, () => app.setRoom(id), () => s().desk.on && s().desk.room === id])),
      el('h3', '', 'Standing'), cards(Object.entries(WORLDS).map(([id, label]) => [id, label, () => { app.streamDesk(false); Object.assign(s().scene, { world: id, background: 'color' }); rescene(); }, () => !s().desk.on && s().scene.world === id])),
      row(sky('day', 'Day'), sky('sunset', 'Sunset'), sky('night', 'Night')),
      row(btn('3D props', 'Furniture and things made in Blockbench. Off: only the game\'s own blocks', () => { s().scene.props = s().scene.props === false; rescene(); }, () => s().scene.props !== false),
        btn('Particles', 'Enchanting glyphs, smoke over fires, torch flames', () => { s().scene.particles = s().scene.particles === false; app.save(); }, () => s().scene.particles !== false)), row(btn('🗺 Import a Minecraft map', 'A .schem (WorldEdit) or .nbt (structure block) file. You can also drop it on the window', () => app.pickMap(), null, 'go')));
  }
  function fillFace(page) {
    page.append(row(btn('✎ Paint faces', 'Open the pixel face editor', () => app.editor.toggle(), () => app.editor.open, 'go')), app.editor.el);
  }

  function slider(label, title, o, k, min, max, after) {
      const inp = el('input', '', '', { type: 'range', min, max, step: 0.01, title }), val = el('b'), d = el('label', 'mcslide', label, { title });
      d.append(inp, val); inp.oninput = () => { o()[k] = +inp.value; val.textContent = inp.value; after(); app.save(); }; inp.onchange = () => { app.refreshGui(); inp.blur(); };
      inp.ondblclick = () => { inp.value = 1; inp.oninput(); };
      toggles.push([inp, () => { const v = o()[k] ?? 1; if (+inp.value !== v && document.activeElement !== inp) inp.value = v; val.textContent = (+v).toFixed(2); return false; }]);
      return d;
  }
  function fillLight(page) {
    const K = () => s().record.look, look = () => { Object.assign(K(), { preview: true, obs: true }); app.applyLook(); }, lights = () => app.applyLighting();
    const set = (kind, o) => () => { if (kind) app.renderLookPreset(kind); Object.assign(K(), o); look(); app.refreshGui(); app.save(); };
    page.append(el('h3', '', 'Look'), row(btn('Trailer', 'Soft, calm colours like a Minecraft trailer', set('trailer'), null, 'go'),
      btn('Softest', 'The least vibrant', set('trailer', { contrast: 0.94, saturation: 0.76, gamma: 1.05 })), btn('Natural', 'Studio lights: colours as drawn in your skin', set('studio')), btn('Punchy', 'Bright thumbnail colours', set('thumb')), btn('Vanilla', 'Plain game light: no shadows, rim lights, outline or blur', set('vanilla'))),
      el('h3', '', 'Picture (screen, recording and OBS)'), slider('Contrast', 'Double-click: back to 1', K, 'contrast', 0.5, 1.5, look), slider('Colour', 'How vibrant', K, 'saturation', 0, 2, look), slider('Brightness', '', K, 'brightness', 0.5, 1.5, look), slider('Lift shadows', '', K, 'gamma', 0.5, 2, look),
      el('h3', '', 'Light'), slider('Light strength', '', () => s().lighting, 'exposure', 0.2, 2.5, lights), slider('Light outline', 'Bright line along the edges of the character, like Mine-imator', () => s().lighting, 'edgeGlimmer', 0, 2, lights), slider('Shadows', 'How dark the shadows are', () => s().lighting, 'shadowIntensity', 0, 1, lights), slider('Room brightness', 'Desk rooms and imported maps', () => s().scene, 'mapBrightness', 0.2, 2, () => app.applyScene()));
  }

  // ---- Top bar and status line
  const top = el('div', 'hud', '', { id: 'mc-top' }), foot = el('div', 'hud', '', { id: 'mc-foot' }), logo = el('canvas', '', '', { width: 8, height: 8 }), seg = el('div', 'seg');
  app.drawLogo = () => { const img = new Image(); img.onload = () => { const g = logo.getContext('2d'), k = img.width / 64; g.imageSmoothingEnabled = false; g.drawImage(img, 8 * k, 8 * k, 8 * k, 8 * k, 0, 0, 8, 8); g.drawImage(img, 40 * k, 8 * k, 8 * k, 8 * k, 0, 0, 8, 8); }; if (app.skin?.dataURL) img.src = app.skin.dataURL; };
  app.drawLogo();
  for (const [f, t] of [['window', 'Full'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1']]) seg.append(btn(t, 'Shape of the picture and the recording', () => { s().scene.frame = f; rescene(); }, () => s().scene.frame === f));
  const rec = btn('● Record', 'Record (R)', () => app.toggleRecording(), () => { const a = app.recorder.active; rec.textContent = a ? '■ Stop' : '● Record'; return false; }, 'red');
  top.append(logo, el('span', 'name', 'Minecraft VTuber Plus'), el('span', 'gap'), seg, btn('Discord', 'Shrink recordings so they fit on Discord', () => { s().record.discord = !s().record.discord; app.refreshGui(); app.save(); }, () => s().record.discord), rec,
    btn('Live', 'Hide the editor: only the faces and a small bar. ⚙ Settings brings it back', () => { s().scene.simple = true; rescene(); }, null, 'go'), btn('Hide', 'Hide everything (H)', () => body.classList.add('hide-ui')));
  const hints = el('span'); hints.innerHTML = '<b>H</b> Hide &nbsp; <b>R</b> Record &nbsp; <b>C</b> Calibrate &nbsp; <b>Alt+1-9</b> Cameras';
  foot.append($('status'), el('span', 'gap'), hints, $('fps'));
  body.append(top, foot);

  // ---- Faces hotbar: click to hold a face, click again to let go
  const hot = el('div', 'hud', '', { id: 'mc-hot' }), bar = el('div', 'bar');
  for (const [id, label] of Object.entries(FACES)) {
    const [emoji, ...name] = label.split(' '), nose = id === 'nose', b = el('button', '', '', { title: label });
    const img = el('img', '', '', { src: `/assets/faces/${id}.png`, alt: '' }); img.onerror = () => { img.remove(); b.prepend(emoji); };
    const key = el('u');
    b.append(img, key, el('s', '', name[0])); bar.append(b);
    b.onclick = () => { if (nose) app.noseOn = !app.noseOn; else app.forcedMood = app.forcedMood === id ? '' : id; b.blur(); sync(); };
    track(b, () => { const k = comboText(s().emotes.keys[id]).replace(/ \+ /g, '+'); if (key.textContent !== k) key.textContent = k === 'none' ? '' : k; return nose ? app.noseOn || app.heldFace?.nose : [app.heldFace?.mood, app.forcedMood].includes(id); });
  }
  hot.append(bar); body.append(hot);

  // ---- Layout: the picture fills what the docks leave free
  function layout() {
    const full = body.classList.contains('hide-ui') || body.classList.contains('simple'), W = window.innerWidth, pw = Math.max(210, Math.min(310, W * 0.2));
    const side = (k) => STRIP + (state[k] ? pw : 0), ins = full ? [0, 0, 0, 0] : [TOP, side('r'), FOOT + HOT, side('l')];
    body.classList.toggle('docked', !full); body.style.setProperty('--pw', `${pw}px`);
    ['--t', '--r', '--b', '--l'].forEach((v, i) => body.style.setProperty(v, `${ins[i]}px`));
    app.stage.setInsets(full ? null : ins);
    const pv = $('preview'), home = full ? body : pages.cam;   // kept in view (if you chose that) while the editor is hidden
    if (pv.parentNode !== home) home.prepend(pv);
  }
  let was = '';
  new MutationObserver(() => { const now = ['hide-ui', 'simple'].map((c) => +body.classList.contains(c)).join(); if (now !== was) { was = now; layout(); } }).observe(body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', layout);
  open('l', state.l in TABS ? state.l : ''); open('r', state.r in TABS ? state.r : '');
  setInterval(sync, 400);
  return { open, layout };
}
