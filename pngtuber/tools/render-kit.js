async () => {
  // PNGtuber render kit. Paste this whole function into a page.evaluate on http://localhost:<test port>/ (never 8417).
  // Then: await window.__kit.render('wave') ... window.__kit.preview([...ids]) ... window.__kit.dump()
  const a = window.app, av = a.avatar, st = a.stage, w = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 50 && !av?.groups?.head; i++) await w(100);
  const spec = await (await fetch('/pngtuber/poses.json', { cache: 'no-store' })).json();
  const byId = Object.fromEntries(spec.poses.map((p) => [p.id, p]));

  // Trailer-style light: warm sun key from upper right, cool sky fill, very soft light shadows, bright back rims
  // and a strong edge glint on the block edges. True-to-skin colours (neutral tone mapping).
  const L = a.settings.lighting;
  const light = (name, color, intensity, x, y, z, castShadow = false) => ({ name, type: 'directional', color, intensity, x, y, z, castShadow, range: 0, enabled: true });
  Object.assign(L, { toneMapping: 'neutral', exposure: 1.12, contrast: 1.05, saturation: 1.12, ambientColor: '#eaf2ff', ambientIntensity: 0.4,
    skyColor: '#bcd6ff', groundColor: '#a08c70', hemiIntensity: 0.75, shadows: true, shadowRadius: 8, shadowIntensity: 0.3, fitShadow: true,
    edgeGlimmer: 1.0, edgeWidth: 0.07, edgeAmbient: 0.06, rimFresnel: 0, bounce: 0 });
  L.lights = [light('Sun key (warm)', '#fff0d6', 2.4, 35, 50, 55, true), light('Sky fill (cool)', '#cfe0ff', 0.6, -45, 20, 40),
    light('Back rim (white)', '#ffffff', 1.6, -40, 40, -55), light('Back rim (warm)', '#ffd9a8', 1.4, 45, 35, -50)];
  Object.assign(a.settings.model, { ao: 0.35 });
  Object.assign(a.settings.animation, { idleArms: 'down', armLife: 0, legIdle: 0, bodySway: 0, idleSway: 0, bodySteps: 0, audioBounce: 0, breathing: 0.3, idleActions: true });
  Object.assign(a.settings.face, { blinkSource: 'tracked', mouthFaces: false, idleGlances: false });
  Object.assign(a.settings.scene, { world: 'none', background: 'transparent', frame: 'window' });
  a.applyLighting(); a.rebuildModel?.(); a.applyScene();
  if (!document.body.classList.contains('hide-ui')) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', key: 'h', bubbles: true }));
  st.fixed = [2048, 2048]; st.resize();

  // Pose overrides, applied every frame on top of the app's own update.
  const E = new av.groups.head.rotation.constructor(), X = new av.groups.head.position.constructor(1, 0, 0);
  let over = {}, arms = null, lids = null;
  if (!av._kitUpdate) {
    av._kitUpdate = av.update.bind(av);
    av.update = (p, s) => {
      Object.assign(p, over);
      if (lids) { p.lidL = lids[0]; p.lidR = lids[1]; }
      av._kitUpdate(p, s);
      if (arms) for (const [side, grp] of [['right', av.groups.rightArm], ['left', av.groups.leftArm]]) {
        const v = arms[side]; if (!v) continue;
        grp.quaternion.setFromEuler(E.set(v[0], v[1], v[2]));
        av.elbows?.[side]?.quaternion.setFromAxisAngle(X, -(v[3] || 0) * Math.PI / 180);
      }
    };
  }
  const mirror = (v) => v && [v[0], -v[1], -v[2], v[3]];
  const CAMS = { front: { pos: [0, 18, 100], target: [0, 16, 0] }, low: { pos: [0, 6, 92], target: [0, 19, 0] } };
  const out = (window.__kitOut ||= {});

  async function shoot(o, deg = 0) {
    a.forcedMood = o.mood || ''; a.emote = null;
    over = { eyes: o.eyes || null, headYaw: o.yaw || 0, headPitch: o.pitch || 0, headRoll: o.roll || 0, lookX: o.lx || 0, lookY: o.ly || 0, blinkL: false, blinkR: false };
    lids = o.lids || null;
    arms = (o.B || o.R || o.L) ? { right: o.B || o.R || null, left: o.B ? mirror(o.B) : (o.L || null) } : null;
    av.act = { id: '', t0: 0, dur: 0, next: 1e12, quiet: 0 };
    await w(1300);
    if (o.emote) { a.emote = { id: o.emote, t0: performance.now() - (o.at || 0.6) * 1000 }; await w(80); }
    if (o.act) { const dur = o.act === 'stretch' ? 3.2 : 2.8; av.act = { id: o.act, t0: (av.lastT || 0) - dur * 0.45, dur, next: 1e12, quiet: 0 }; await w(150); }
    const cam = CAMS[o.cam] || CAMS.front, r = Math.hypot(cam.pos[0], cam.pos[2]), t = deg * Math.PI / 180;
    st.setCamera({ pos: [Math.sin(t) * r, cam.pos[1], Math.cos(t) * r], target: cam.target });
    st.render();
    const c = document.createElement('canvas'); c.width = c.height = 2048;
    c.getContext('2d').drawImage(st.renderer.domElement, 0, 0, 2048, 2048);
    return c.toDataURL('image/png');
  }

  window.__kit = {
    spec,
    /** Render a pose from poses.json (optionally with spec overrides while tuning). */
    async render(id, tweak = {}) { const p = byId[id]; if (!p) throw new Error('unknown pose ' + id); out[id] = await shoot({ ...p.spec, ...tweak }); return id; },
    /** Render the neutral pose turned by deg (0 front, 180 back). */
    async angle(deg) { out['turn-' + deg] = await shoot({}, deg); return 'turn-' + deg; },
    /** Show rendered poses as a labelled grid over the page (for a review screenshot). */
    async preview(ids) {
      let v = document.getElementById('__kitgrid');
      if (!v) { v = document.createElement('canvas'); v.id = '__kitgrid'; Object.assign(v.style, { position: 'fixed', inset: 0, zIndex: 99999 }); document.body.append(v); }
      v.width = innerWidth; v.height = innerHeight; const x = v.getContext('2d'); x.fillStyle = '#5b6b8a'; x.fillRect(0, 0, v.width, v.height);
      const cols = Math.ceil(Math.sqrt(ids.length * v.width / v.height)), s = Math.min(v.width / cols, v.height / Math.ceil(ids.length / cols));
      for (const [i, id] of ids.entries()) {
        const img = new Image(); img.src = out[id]; await img.decode();
        x.drawImage(img, (i % cols) * s, Math.floor(i / cols) * s, s, s);
        x.fillStyle = '#fff'; x.font = '13px sans-serif'; x.fillText(id, (i % cols) * s + 4, Math.floor(i / cols) * s + 14);
      }
    },
    hidePreview() { document.getElementById('__kitgrid')?.remove(); },
    /** JSON { id: dataURL } of everything rendered (save it with the evaluate tool's filename option). */
    dump(ids) { return JSON.stringify(ids ? Object.fromEntries(ids.map((i) => [i, out[i]])) : out); },
  };
  return 'kit ready: ' + spec.poses.length + ' poses';
}
