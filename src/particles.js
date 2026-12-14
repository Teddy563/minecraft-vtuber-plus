// Vanilla particles drawn with the game's own sprites: enchanting glyphs that fly from around an enchanting table into it,
// smoke rising from fires and campfires, small flames over torches. Positions in px (16 per block), from buildMap's fx list.
import * as THREE from 'three';

const cache = new Map();
const tex = (name) => {
  if (!cache.has(name)) {
    const t = new THREE.TextureLoader().load(`/api/mc/particle/${name}.png`);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, t);
  }
  return cache.get(name);
};
const GLYPHS = 'abcdefghijklmnopqrstuvwxyz';
const KIND = {   // seconds between particles, and how one is made
  enchant: [0.1, (p) => { const a = Math.random() * 6.28, r = 12 + Math.random() * 20;
    return { map: `sga_${GLYPHS[Math.random() * 26 | 0]}`, size: 2, life: 1 + Math.random() * 0.6, color: new THREE.Color().setHSL(0.66, 0.4, 0.75 + Math.random() * 0.2),
      from: p.clone().add(new THREE.Vector3(Math.cos(a) * r, 8 + Math.random() * 18, Math.sin(a) * r)), to: p.clone().add(new THREE.Vector3(0, 10, 0)) }; }],
  smoke: [0.3, (p) => ({ frames: 'big_smoke_', n: 12, size: 5, life: 2.4, color: new THREE.Color(0.35, 0.35, 0.35), rise: 9,
    from: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 6, (Math.random() - 0.5) * 10)) })],
  flame: [0.9, (p) => ({ map: 'flame', size: 1.4, life: 0.6, color: new THREE.Color(1, 1, 1), rise: 1.5, from: p.clone().add(new THREE.Vector3(0, 11, 0)) })],
};

export class Particles {
  constructor() { this.group = new THREE.Group(); this.live = []; this.src = []; }
  /** fx: [{ kind, x, y, z }] in px. */
  set(fx) { this.clear(); this.src = (fx || []).filter((f) => KIND[f.kind]).map((f) => ({ ...f, p: new THREE.Vector3(f.x, f.y, f.z), wait: Math.random() })); }
  clear() { for (const q of this.live) { q.sprite.removeFromParent(); q.sprite.material.dispose(); } this.live = []; this.src = []; }
  update(dt, on = true) {
    if (!on) { if (this.live.length) this.clear(); return; }
    dt = Math.min(dt, 0.1);
    for (const s of this.src) {
      if ((s.wait -= dt) > 0 || this.live.length > 160) continue;
      const [every, make] = KIND[s.kind]; s.wait = every * (0.6 + Math.random() * 0.8);
      const q = make(s.p), m = new THREE.SpriteMaterial({ map: tex(q.map || q.frames + 0), color: q.color, transparent: true, alphaTest: 0.1, depthWrite: false });
      q.sprite = new THREE.Sprite(m); q.sprite.userData.noAO = true; q.sprite.scale.setScalar(q.size); q.sprite.position.copy(q.from); q.age = 0;
      this.group.add(q.sprite); this.live.push(q);
    }
    this.live = this.live.filter((q) => {
      const u = (q.age += dt) / q.life, P = q.sprite.position;
      if (u >= 1) { q.sprite.removeFromParent(); q.sprite.material.dispose(); return false; }
      if (q.to) P.lerpVectors(q.from, q.to, u * u);   // glyphs speed up into the book
      else { P.y += q.rise * dt; P.x += Math.sin(q.age * 3 + q.from.z) * 0.6 * dt; }
      if (q.frames) { const f = Math.min(q.n - 1, u * q.n | 0); if (f !== q.f) { q.f = f; q.sprite.material.map = tex(q.frames + (q.n - 1 - f)); } }
      return true;
    });
  }
}
