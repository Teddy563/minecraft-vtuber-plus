// Talks to the local server (npm start / start.bat): shared state (settings + skin), the
// shared background file, and a WebSocket that streams live tracking from the control page
// to OBS overlays. The hosted site uses relay.js instead.

export async function fetchState() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function fetchBackground() {
  try {
    const r = await fetch('/api/background', { cache: 'no-store' });
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}

export async function uploadBackground(blob) {
  const r = await fetch('/api/background', { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob });
  if (!r.ok) throw new Error(`Server refused the background (${r.status})`);
}

export async function deleteBackground() {
  await fetch('/api/background', { method: 'DELETE' }).catch(() => {});
}

/** Auto-reconnecting WebSocket link. role: 'control' | 'overlay'. */
export class Link {
  constructor(role, onMessage) {
    this.role = role;
    this.onMessage = onMessage;
    this.ws = null;
    this.connected = false;
    this.connect();
  }

  connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => { this.connected = true; ws.send(JSON.stringify({ type: 'hello', role: this.role })); this.onMessage({ type: 'open' }); };
    ws.onmessage = (e) => { try { this.onMessage(JSON.parse(e.data)); } catch (err) { console.warn(err); } };
    ws.onclose = () => {
      this.connected = false;
      if (this.closed) return;
      this.onMessage({ type: 'closed' });
      setTimeout(() => { if (!this.closed) this.connect(); }, 1500);   // server restarted? keep trying
    };
  }

  close() {
    this.closed = true;
    this.ws?.close();
  }

  send(msg) {
    if (this.ws?.readyState === 1) this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
}

/** Pose -> compact JSON-able object (quaternions as arrays). */
export function packPose(p) {
  const leg = (l) => [l.rx, l.rz, l.knee, l.w, l.ry || 0].map((v) => +v.toFixed(4));   // swing, splay, knee bend, weight, yaw (pelvis turn)
  const arm = (a) => a && { q: a.q.toArray(), qe: a.qe.toArray(), w: +a.w.toFixed(3), seen: a.seen };
  return {
    type: 'pose',
    headYaw: p.headYaw, headPitch: p.headPitch, headRoll: p.headRoll, lean: p.lean,
    blinkL: p.blinkL, blinkR: p.blinkR, mouthLevel: p.mouthLevel, talk: p.talk, lookX: p.lookX, lookY: p.lookY, brow: p.brow, lidL: p.lidL, lidR: p.lidR, squint: p.squint,
    walk: p.walk, mood: p.mood, emote: p.emote, emoteT: p.emoteT, turn: p.turn || 0, eyes: p.eyes || null,
    body: p.body && { roll: +p.body.roll.toFixed(4), yaw: +p.body.yaw.toFixed(4), lean: +p.body.lean.toFixed(4), fwd: +p.body.fwd.toFixed(4), shift: +p.body.shift.toFixed(3), w: +p.body.w.toFixed(3), spaceX: +p.body.spaceX.toFixed(2), spaceZ: +p.body.spaceZ.toFixed(2), spin: +(p.body.spin || 0).toFixed(3) },
    arms: p.arms && { left: arm(p.arms.left), right: arm(p.arms.right) },
    touch: p.touch && Object.fromEntries(['left', 'right'].map((s) => { const c = p.touch[s]; return [s, c && [c.x, c.y, c.z, c.w, c.tip, c.world || 0].map((v) => +v.toFixed(3))]; })),
    noseWiggle: p.noseWiggle || 0, desk: p.desk || null,
    legs: p.legs && { sit: +p.legs.sit.toFixed(3), left: leg(p.legs.left), right: leg(p.legs.right) },
    expr: p.expr && Object.fromEntries(Object.entries(p.expr).map(([k, v]) => [k, +v.toFixed(2)])),
  };
}
