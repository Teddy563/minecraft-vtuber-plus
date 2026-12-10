// Blockbench models (models/bb/*.bbmodel, made by models/bb/build.py or by hand in Blockbench) as three.js groups.
// Textures are found by name: "my_*" ones are in the file, the rest are block textures of the installed game
// (/api/mc/block/<name>.png), so none of the game's pixels are in the repo. 1 unit = 1 skin pixel.
import * as THREE from 'three';
import { GRASS_TINT, FOLIAGE_TINT } from './mapmesh.js';

const GLOW = /^my_.*glow$|lantern$|_lit$|lamp_on$|glowstone|shroomlight|froglight|fire|^torch$|_bulb_lit/;
const tint = (n) => (/azalea|cherry|pale_oak/.test(n) ? null : /grass|fern/.test(n) ? GRASS_TINT : /leaves$|vine$/.test(n) ? FOLIAGE_TINT : null);
const FACES = {   // normal, corners as [x, y, z] picks (0 from, 1 to): top left, top right, bottom left, bottom right, seen from outside
  north: [[0, 0, -1], [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0]], south: [[0, 0, 1], [0, 1, 1], [1, 1, 1], [0, 0, 1], [1, 0, 1]],
  east: [[1, 0, 0], [1, 1, 1], [1, 1, 0], [1, 0, 1], [1, 0, 0]], west: [[-1, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 0], [0, 0, 1]],
  up: [[0, 1, 0], [0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]], down: [[0, -1, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 0]],
};

/** uv [u1, v1, u2, v2] (pixels, v down), turned by `rot` degrees -> the four corners in FACES order. */
export function faceUV([u1, v1, u2, v2], rot = 0) {
  const c = [[u1, v1], [u2, v1], [u1, v2], [u2, v2]];
  for (let r = rot; r > 0; r -= 90) { const a = c[0]; c[0] = c[2]; c[2] = c[3]; c[3] = c[1]; c[1] = a; }
  return c;
}

const cache = new Map();
/** -> { map, cutout } or null. Game textures: first animation frame, tinted like in game. */
function texture(t) {
  const name = t.name.replace(/\.png$/, ''), own = name.startsWith('my_'), src = own ? t.source : `/api/mc/block/${name}.png`, key = own ? src : name;
  if (!cache.has(key)) cache.set(key, new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      c.width = img.width; c.height = own ? img.height : img.width;
      x.drawImage(img, 0, 0);
      const col = !own && tint(name);
      if (col) { x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); }
      const d = x.getImageData(0, 0, c.width, c.height).data, map = new THREE.CanvasTexture(c);
      Object.assign(map, { magFilter: THREE.NearestFilter, colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
      ok({ map, cutout: d.some((v, i) => i % 4 === 3 && v < 128) });
    };
    img.onerror = () => { console.warn('bbmodel: no texture', name); ok(null); };
    img.src = src || '';
  }));
  return cache.get(key);
}
function material(t, tx) {
  const m = new THREE.MeshStandardMaterial({ map: tx?.map || null, color: tx ? '#ffffff' : '#8a8a8a', roughness: 1, metalness: 0 });
  if (tx?.cutout) Object.assign(m, { alphaTest: 0.5, side: THREE.DoubleSide });
  if (tx && GLOW.test(t.name)) { m.emissive.set('#ffffff'); Object.assign(m, { emissiveMap: tx.map, emissiveIntensity: 0.6 }); m.color.multiplyScalar(0.3); }   // lit from inside
  return m;
}

/** A .bbmodel (parsed JSON) -> Group. Groups named in `keep` stay their own node at their own origin; the rest is merged per texture. */
export async function buildBB(j, keep = ['mouse', 'webcam']) {
  const tex = await Promise.all((j.textures || []).map(texture)), mats = [];
  const elements = new Map(j.elements.map((e) => [e.uuid, e])), groups = new Map((j.groups || []).map((g) => [g.uuid, g]));
  const D = Math.PI / 180, V = new THREE.Vector3(), N = new THREE.Vector3();
  const pivot = (o, r, from) => new THREE.Matrix4().makeTranslation(o[0] - from[0], o[1] - from[1], o[2] - from[2])
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r?.[0] || 0) * D, (r?.[1] || 0) * D, (r?.[2] || 0) * D, 'ZYX')));
  const newNode = (name) => { const node = new THREE.Group(); node.name = name; node.userData.geo = new Map(); return node; };
  const root = newNode(j.name || ''), nodes = [root];

  function cube(e, node, M, from) {   // M: places points given relative to `from`
    if (e.type && e.type !== 'cube') return;
    const o = e.origin || [0, 0, 0], m = M.clone().multiply(pivot(o, e.rotation, from)), nm = new THREE.Matrix3().getNormalMatrix(m), k = e.inflate || 0;
    const box = [e.from.map((v) => v - k), e.to.map((v) => v + k)];
    for (const [dir, f] of Object.entries(e.faces || {})) {
      if (f.texture === null || f.enabled === false || !FACES[dir]) continue;
      const ti = typeof f.texture === 'number' ? f.texture : -1, t = j.textures[ti], g = node.userData.geo.get(ti) || { pos: [], nrm: [], uv: [], idx: [] };
      node.userData.geo.set(ti, g);
      const [n, ...cs] = FACES[dir], w = t?.uv_width || 16, h = t?.name.startsWith('my_') ? t.uv_height || w : w, uv = faceUV(f.uv, f.rotation), v0 = g.pos.length / 3;
      N.set(...n).applyMatrix3(nm).normalize();
      cs.forEach((c, i) => {
        V.set(...c.map((p, a) => box[p][a] - o[a])).applyMatrix4(m);
        g.pos.push(V.x, V.y, V.z); g.nrm.push(N.x, N.y, N.z); g.uv.push(uv[i][0] / w, 1 - uv[i][1] / h);
      });
      g.idx.push(v0, v0 + 2, v0 + 1, v0 + 1, v0 + 2, v0 + 3);
    }
  }
  (function walk(list, node, M, from) {
    for (const it of list) {
      if (typeof it === 'string') { if (elements.has(it)) cube(elements.get(it), node, M, from); continue; }
      const g = { ...it, ...groups.get(it.uuid) }, o = g.origin || [0, 0, 0], m = M.clone().multiply(pivot(o, g.rotation, from));
      if (keep.includes(g.name)) {
        const own = newNode(g.name); nodes.push(own); m.decompose(own.position, own.quaternion, own.scale); node.add(own);
        walk(it.children || [], own, new THREE.Matrix4(), o);
      } else walk(it.children || [], node, m, o);
    }
  })(j.outliner || j.elements.map((e) => e.uuid), root, new THREE.Matrix4(), [0, 0, 0]);

  for (const node of nodes) {
    for (const [ti, g] of node.userData.geo) {
      const geo = new THREE.BufferGeometry();
      for (const [k, a, s] of [['position', g.pos, 3], ['normal', g.nrm, 3], ['uv', g.uv, 2]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
      geo.setIndex(g.idx);
      const mesh = new THREE.Mesh(geo, (mats[ti + 1] ||= material(j.textures[ti] || { name: '' }, tex[ti])));
      mesh.castShadow = mesh.receiveShadow = true;
      if (mesh.material.alphaTest) mesh.userData.noAO = true;
      node.add(mesh);
    }
    delete node.userData.geo;
  }
  return root;
}

/** Load models/bb/<file> */
export const loadBB = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }).then((j) => buildBB(j));
