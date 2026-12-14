// Vanilla particles drawn with the game's own sprites: enchanting glyphs that fly from around an enchanting table into it,
// smoke rising from fires and campfires, small flames over torches. Positions in px (16 per block), from buildMap's fx list.
import * as THREE from 'three';

const cache = new Map();
const tex = (name) => {
  if (!cache.has(name)) {
    const t = new THREE.TextureLoader().load(name.includes('/') ? `/api/mc/${name}.png` : `/api/mc/particle/${name}.png`);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, t);
  }
  return cache.get(name);
};
const GLYPHS = 'abcdefghijklmnopqrstuvwxyz';
const KIND = {   // seconds between particles, and how one is made
  enchant: [0.1, (p) => { const a = Math.random() * 6.28, r = 12 + Math.random() * 20;
    return { map: `sga_${GLYPHS[Math.random() * 26 | 0]}`, size: 2, life: 1 + Math.random() * 0.6, color: new THREE.Color().setHSL(0.66, 0.4, 0.75 + Math.random() * 0.2),
      from: p.clone().add(new THREE.Vector3(Math.cos(a) * r, 8 + Math.random() * 18, Math.sin(a) * r)), to: p.clone().add(new THREE.Vector3(0, 17, 0)) }; }],
  smoke: [0.3, (p) => ({ frames: 'big_smoke_', n: 12, size: 5, life: 2.4, color: new THREE.Color(0.35, 0.35, 0.35), rise: 9,
    from: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 6, (Math.random() - 0.5) * 10)) })],
  flame: [0.9, (p) => ({ map: 'flame', size: 1.4, life: 0.6, color: new THREE.Color(1, 1, 1), rise: 1.5, from: p.clone().add(new THREE.Vector3(0, 11, 0)) })],
};

/** A box w x h x d px textured with the game's box-UV layout at (u, v) on a tw x th texture; centre x, y, z. */
export function texBox(mat, w, h, d, u, v, tw, th, x = 0, y = 0, z = 0, upsideDown = false) {
  const geo = new THREE.BoxGeometry(w, h, Math.max(d, 0.01)), uv = geo.attributes.uv;
  // upsideDown: block-entity textures (chest) are drawn in the game's y-down model space: top and bottom swap, sides flip, front is the last strip
  const R = upsideDown ? [[u + d + w, v + d + h, d, -h], [u, v + d + h, d, -h], [u + d + w, v, w, d], [u + d, v, w, d], [u + 2 * d + w, v + d + h, w, -h], [u + d, v + d + h, w, -h]]
    : [[u + d + w, v + d, d, h], [u, v + d, d, h], [u + d, v, w, d], [u + d + w, v, w, d], [u + d, v + d, w, h], [u + 2 * d + w, v + d, w, h]];   // +x -x +y -y +z -z
  R.forEach(([a, b, sw, sh], f) => [[a, b], [a + sw, b], [a, b + sh], [a + sw, b + sh]].forEach(([p, q], k) => uv.setXY(f * 4 + k, p / tw, 1 - q / th)));
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m;
}
/** The open book that floats over an enchanting table (entity/enchantment/enchanting_table_book.png), spine on the y axis. */
function book() {
  const mat = new THREE.MeshStandardMaterial({ map: tex('entity/enchantment/enchanting_table_book'), roughness: 1, alphaTest: 0.1 }), g = new THREE.Group();
  for (const s of [-1, 1]) {
    const half = new THREE.Group();
    half.add(texBox(mat, 6, 10, 0, s < 0 ? 0 : 16, 0, 64, 32, s * 3, 0, -0.1), texBox(mat, 5, 8, 1, s < 0 ? 0 : 12, 10, 64, 32, s * 2.5, 0, 0.5));
    half.rotation.y = -s * 0.95; g.add(half);
  }
  g.add(texBox(mat, 2, 10, 0, 12, 0, 64, 32, 0, 0, -0.2));
  const holder = new THREE.Group(); g.rotation.x = -1.05; holder.add(g); return holder;
}

export class Particles {
  constructor() { this.group = new THREE.Group(); this.live = []; this.src = []; this.books = []; }
  /** fx: [{ kind, x, y, z }] in px. */
  set(fx) {
    this.clear(); for (const b of this.books) b.removeFromParent();
    this.src = (fx || []).filter((f) => KIND[f.kind]).map((f) => ({ ...f, p: new THREE.Vector3(f.x, f.y, f.z), wait: Math.random() }));
    this.books = this.src.filter((s) => s.kind === 'enchant').map((s) => { const b = book(); b.position.set(s.x, s.y + 17, s.z); b.userData.t = Math.random() * 9; this.group.add(b); return b; });
  }
  clear() { for (const q of this.live) { q.sprite.removeFromParent(); q.sprite.material.dispose(); } this.live = []; }
  update(dt, on = true, cam) {
    dt = Math.min(dt, 0.1);
    for (const b of this.books) {   // bob and turn towards the camera, like the game's book turns to the nearest player
      const t = (b.userData.t += dt), y0 = b.userData.y0 ?? (b.userData.y0 = b.position.y);
      b.position.y = y0 + Math.sin(t * 1.6) * 1;
      const want = cam ? Math.atan2(cam.position.x - b.position.x, cam.position.z - b.position.z) : t * 0.3;
      b.rotation.y += Math.atan2(Math.sin(want - b.rotation.y), Math.cos(want - b.rotation.y)) * Math.min(1, dt * 2);
    }
    if (!on) { if (this.live.length) this.clear(); return; }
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
