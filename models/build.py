"""Generates chair.glb, desk.glb, room.glb (Minecraft-style boxes + painted pixel atlases).
Run: python models/build.py    Y up, 1 unit = 1 texel = 1/16 block, character at origin facing +Z."""
import io, json, math, struct, zlib
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).parent
hexs = lambda s: np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in s.split()], float)
# colour ramps, dark -> light
R = dict(
    wall=hexs('16304c 1d4369 265583 306798 3f7bb0 5c98c9'), wall2=hexs('12273f 193855 21496d 2a5a83 376d99 4c85b0'),
    floor=hexs('37434f 475462 596775 6a7988 7c8c9b 91a1b0'), steel=hexs('1b2733 293847 394b5c 4b5f72 64798d 8ba1b4'),
    char=hexs('14161c 1e2129 2a2e38 373c48 474d5b 5e6575'), blue=hexs('10306a 17479a 2060c4 3480e6 5aa0ff 92c4ff'),
    orange=hexs('7a3d10 a85a18 d07c22 ea9a34 ffb957 ffd58c'), red=hexs('4a1015 6e1a1e 962728 b93a35 d65a4a ee8468'),
    olive=hexs('39470f 536518 708522 8fa632 b1c64c d4e27a'), teal=hexs('0c3a40 125058 1a6a72 27878c 42a6a6 74c8c2'),
    wood=hexs('3a2416 53351f 6d472a 875b38 a3744a c19365'), white=hexs('8a93a0 a3acb8 bbc3cd d0d6de e4e8ed f6f8fa'),
    green=hexs('0c7a4a 159a56 27bd62 4be07a 8cf79e d6ffd9'), cyan=hexs('1383b0 1fa5cf 38c6e6 63e0f5 9df1ff dcfcff'),
    amber=hexs('b5580c d97612 f59a1e ffb83c ffd66e fff0b4'), pink=hexs('a01860 c42a7c e64a9c fa72b8 ff9fd0 ffd0e8'),
)


def shade(s, w, h, rng, face):
    """Base hand-painted shading: ramp-index field with blotches, gradient, dither and bevel."""
    blot = rng.normal(0, .42, (h // 3 + 2, w // 4 + 2)).repeat(3, 0).repeat(4, 1)[1:h + 1, 2:w + 2]
    bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
    f = 2.3 + {'t': .9, 'b': -1}.get(face, 0) + blot * s + rng.normal(0, .16, (h, w)) * s + np.tile(bayer, (h, w))[:h, :w] * .6
    if face not in 'tb' and h > 3: f += np.linspace(.55, -.75, h)[:, None]
    if w > 2 and h > 2:
        f[0] += 1.1; f[:, 0] += .6; f[-1] -= 1; f[:, -1] -= .7
    return f


def groove(f, x0, y0, x1, y1):      # inset rectangle: dark top/left, lit bottom/right
    f[y0, x0:x1] -= 1.4; f[y0:y1, x0] -= 1.2; f[y1 - 1, x0:x1] += 1; f[y0:y1, x1 - 1] += .8


# --- decorations: edit index field f in place, optionally return [(mask, ramp, index)] colour overlays
def d_panel(f, w, h, r, face):
    if w >= 10 and h >= 8:
        groove(f, 2, 2, w - 2, h - 2)
        for x in (4, w - 5):
            for y in (4, h - 5): f[y, x] += 1.6; f[min(y + 1, h - 1), x] -= 1
        for _ in range(w * h // 260):   # scratches
            x, y = r.integers(3, w - 6), r.integers(3, h - 4); f[y, x:x + r.integers(2, 5)] += .9


def d_vent(f, w, h, r, face):
    d_panel(f, w, h, r, face)
    for y in range(6, h - 7, 3): f[y, 6:w - 6] -= 2; f[y + 1, 6:w - 6] += .9


def d_slats(f, w, h, r, face):
    for y in range(1, h - 1, 3): f[y, 1:-1] -= 1.6


def d_split(f, w, h, r, face):
    d_panel(f, w, h, r, face)
    if min(w, h) < 8: return
    m, k = h // 2, w * 2 // 3
    f[m, 2:w - 2] -= 1.7; f[m + 1, 2:w - 2] += .8
    f[m + 2:h - 2, k] -= 1.5; f[m + 2:h - 2, k + 1] += .7


def d_tile(f, w, h, r, face):
    f[:] = 2.5 + (f - 3.2) * .5; f[[0, -1]] -= 1.5; f[:, [0, -1]] -= 1.5; f[1:3, 1:-1] += .5   # calmer, dark seams
    for x in (3, w - 4):
        for y in (3, h - 4): f[y, x] -= 1.1
    for _ in range(6):
        x, y = r.integers(3, w - 9), r.integers(3, h - 3); f[y, x:x + r.integers(2, 7)] += r.choice([-.8, .7])


def d_crate(f, w, h, r, face):
    if min(w, h) < 6: return
    b = 3 if min(w, h) >= 12 else 2
    ins = np.zeros((h, w), bool); ins[b:h - b, b:w - b] = True
    f[ins] -= 1.1; f[b, b:w - b] -= 1; f[h - b - 1, b:w - b] += .5
    if face not in 'tb': f[ins & ((np.arange(w)[None] % 5) == b % 5)] -= .9
    for x in (1, w - 2):
        for y in (1, h - 2): f[y, x] += 1.5


def d_latch(f, w, h, r, face):
    d_crate(f, w, h, r, face); m = np.zeros((h, w), bool); c = w // 2
    m[h // 2 - 2:h // 2 + 2, c - 2:c + 2] = True
    return [(m, 'steel', 4), (m & (np.arange(h)[:, None] == h // 2), 'steel', 1)]


def d_quilt(f, w, h, r, face):
    x, y = np.arange(w)[None], np.arange(h)[:, None]
    f[((x + y) % 5 == 0) | ((x - y) % 5 == 0)] -= 1; f[((x + y) % 5 == 1)] += .35


def d_stripe(f, w, h, r, face):
    c = w // 2; m = np.zeros((h, w), bool); m[:, max(c - 1, 0):c + (w % 2) + 1] = True
    return [(m, 'blue', None)]


def d_hazard(f, w, h, r, face):
    return [(((np.arange(w)[None] + np.arange(h)[:, None]) // 3) % 2 == 0, 'char', 2)]


def d_worn(f, w, h, r, face):
    f[:] -= .6; return [(r.random((h, w)) < .05, 'floor', 3)]


def d_planks(f, w, h, r, face):
    for y in range(0, h, 5): f[y] -= 1.2; f[min(y + 1, h - 1)] += .5; f[y:y + 5, r.integers(0, w)] -= .9


def d_desk(f, w, h, r, face):
    if face == 't': f[:] -= .4
    for y in range(h):                      # brushed grain
        x = r.integers(0, w); f[y, x:x + r.integers(3, 12)] += r.choice([-.5, .5])


def d_leds(f, w, h, r, face):
    f[:] = f * .3 + .4; o = []
    for y in range(2, h - 1, 3):
        f[y - 1, 1:-1] -= .3; f[min(y + 1, h - 1)] += .7
        for x in range(2, w - 2, 2):
            q = r.random()
            if q < .5:
                m = np.zeros((h, w), bool); m[y, x] = True; o.append((m, ['green', 'cyan', 'amber', 'red'][int(q * 8)], 3))
    return o


def d_tank(f, w, h, r, face):
    f[:] = 2 + np.linspace(1.2, -1, h)[:, None] + r.normal(0, .25, (h // 6 + 1, w)).repeat(6, 0)[:h] + (np.indices((h, w)).sum(0) % 2) * .35
    f[:, :2] -= 1.1; f[:, -2:] -= 1.1
    if w > 10: f[2:h - 2, 4] += 1.3; f[2:h // 2, 5] += 1.1; f[4:h // 3, w - 5] += .8
    for _ in range(h * w // 70):
        x, y = r.integers(2, w - 2), r.integers(1, h - 1); f[y, x] += 2.2
    f[0] = 5
    if face == 'f' and w > 14 and h > 30:     # a little cube critter floating inside
        bx, by = w // 2 - 4, h // 2 + 3; f[by:by + 7, bx:bx + 8] = .6; f[by, bx:bx + 8] = 1.4
        for ex in (bx + 1, bx + 5): f[by + 2:by + 4, ex:ex + 2] = 5
        for lx in (bx + 1, bx + 4, bx + 6): f[by + 7:by + 7 + r.integers(2, 5), lx] = .6


def d_screen(f, w, h, r, face):
    f[:] = .2; m = np.zeros((h, w), bool); g = m.copy()
    for x in range(1, w - 1, 2): k = int(1 + abs(math.sin(x * .5)) * (h * .4)); m[h - 1 - k:h - 1, x] = True
    if w > 16:
        for y in range(1, h // 2, 2): g[y, 2:2 + r.integers(3, w // 3)] = True
    return [(np.ones((h, w), bool), 'wall2', 1), (m, 'cyan', 2), (g, 'green', 3)]


def d_lamp(f, w, h, r, face):
    f[:] = 3 + (np.indices((h, w)).sum(0) % 2) * .6; f[:, w // 2] = 4.6


def d_mug(f, w, h, r, face):
    if w < 3 or face in 'tb': return
    m = np.zeros((h, w), bool); m[h // 2, :] = True; return [(m, 'blue', 2)]


D = {k[2:]: v for k, v in globals().items() if k.startswith('d_')}


def paint(mat, w, h, face, seed):
    """mat = '[!]ramp[.deco][@n]': '!' = glow material, @n shifts brightness."""
    m, _, sh = mat.lstrip('!').partition('@'); ramp, _, deco = m.partition('.')
    r = np.random.default_rng(zlib.crc32(f'{mat}{w}x{h}{face}{seed}'.encode()))
    f = shade(.5 if min(w, h) < 4 else 1, w, h, r, face)
    if mat[0] == '!' and not deco: f += .9
    o = D[deco](f, w, h, r, face) if deco and (min(w, h) >= 3 or deco in ('worn', 'hazard')) else None   # too thin to decorate
    f += float(sh or 0)
    idx = np.clip(np.rint(f), 0, 5).astype(int); img = R[ramp][idx]
    for mask, rp, i in o or []: img[mask] = (R[rp][idx] if i is None else np.broadcast_to(R[rp][i], img.shape))[mask]
    return img.astype(np.uint8)


AX = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}


def rotm(axis, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); m = np.eye(3); a, b = AX[axis]
    m[a, a] = m[b, b] = c; m[a, b] = -s; m[b, a] = s
    return m


class Model:
    def __init__(s, name): s.name, s.quads, s.tex, s.pos, s.xf, s.n = name, [], {}, {}, [], 0

    def box(s, x0, y0, z0, x1, y1, z1, mat, faces={}, rot=(), skip='', node=None, d=1, var=1):
        """faces: per-face material (f k l r t b = +z -z -x +x +y -y). rot: [(axis, degrees, pivot)] then s.xf."""
        (X, Y, Z), (P, Q, S) = a, b = np.minimum((x0, y0, z0), (x1, y1, z1)), np.maximum((x0, y0, z0), (x1, y1, z1))
        w, h, l = b - a; s.n += 1
        F = dict(f=((X, Q, S), (w, 0, 0), (0, -h, 0)), k=((P, Q, Z), (-w, 0, 0), (0, -h, 0)), r=((P, Q, S), (0, 0, -l), (0, -h, 0)),
                 l=((X, Q, Z), (0, 0, l), (0, -h, 0)), t=((X, Q, Z), (w, 0, 0), (0, 0, l)), b=((X, Y, S), (w, 0, 0), (0, 0, -l)))
        for k, ouv in F.items():
            if k in skip: continue
            m = faces.get(k, mat); o, u, v = (np.array(q, float) for q in ouv)
            tw, th = (max(1, round(float(np.abs(q).sum()) * d)) for q in (u, v))
            key = (m, tw, th, k if k in 'tbf' else 's', s.n % var)
            if key not in s.tex: s.tex[key] = paint(m, tw, th, key[3], key[4])
            for axis, deg, piv in list(rot) + s.xf:
                M = rotm(axis, deg); o = M @ (o - piv) + piv; u, v = M @ u, M @ v
            s.quads.append((node or s.name, 'glow' if m[0] == '!' else 'main', key, o, u, v))

    def save(s):
        keys = sorted(s.tex, key=lambda k: (-k[2], -k[1]))
        for size in (64, 128, 256, 512):                    # shelf packing, 1px extruded padding
            at, x, y, row = {}, 0, 0, 0
            for k in keys:
                w, h = k[1] + 2, k[2] + 2
                if x + w > size: x, y, row = 0, y + row, 0
                at[k] = (x + 1, y + 1); x += w; row = max(row, h)
            if y + row <= size and max(k[1] for k in keys) + 2 <= size: break
        else: raise SystemExit(f'{s.name}: atlas overflow')
        A = np.zeros((size, size, 3), np.uint8)
        for k, (x, y) in at.items():
            A[y - 1:y + k[2] + 1, x - 1:x + k[1] + 1] = np.pad(s.tex[k], ((1, 1), (1, 1), (0, 0)), 'edge')
        png = io.BytesIO(); Image.fromarray(A).save(png, 'PNG', optimize=True)
        blob, views, accs, nodes, meshes, tris = bytearray(), [], [], [], [], 0

        def put(data, **kw):
            blob.extend(b'\0' * (-len(blob) % 4))
            views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data), **kw)); blob.extend(data); return len(views) - 1

        def acc(arr, dt, typ, ct, target):
            arr = np.array(arr, dt); mm = {'min': arr.min(0).tolist(), 'max': arr.max(0).tolist()} if typ == 'VEC3' else {}
            accs.append(dict(bufferView=put(arr.tobytes(), target=target), componentType=ct, count=len(arr), type=typ, **mm)); return len(accs) - 1
        for nd in dict.fromkeys(q[0] for q in s.quads):
            org, prims = np.array(s.pos.get(nd, (0, 0, 0)), float), []
            for mi, mn in enumerate(('main', 'glow')):
                P, N, T, I = [], [], [], []
                for qn, qm, k, o, u, v in s.quads:
                    if (qn, qm) != (nd, mn): continue
                    b = len(P); o = o - org; P += [o, o + v, o + u + v, o + u]
                    n = np.cross(v, u); N += [n / np.linalg.norm(n)] * 4
                    x, y = at[k]; e = .02; a0, b0, a1, b1 = (x + e) / size, (y + e) / size, (x + k[1] - e) / size, (y + k[2] - e) / size
                    T += [(a0, b0), (a0, b1), (a1, b1), (a1, b0)]; I += [b, b + 1, b + 2, b, b + 2, b + 3]
                if not P: continue
                tris += len(I) // 3
                prims.append(dict(attributes=dict(POSITION=acc(P, '<f4', 'VEC3', 5126, 34962), NORMAL=acc(N, '<f4', 'VEC3', 5126, 34962),
                             TEXCOORD_0=acc(T, '<f4', 'VEC2', 5126, 34962)), indices=acc(I, '<u4', 'SCALAR', 5125, 34963), material=mi))
            meshes.append(dict(name=nd, primitives=prims))
            nodes.append(dict(name=nd, mesh=len(meshes) - 1, **({'translation': list(s.pos[nd])} if nd in s.pos else {})))
        img = put(png.getvalue())
        pbr = dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.9)
        blob.extend(b'\0' * (-len(blob) % 4))
        J = dict(asset=dict(version='2.0', generator='models/build.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
                 materials=[dict(name=s.name, pbrMetallicRoughness=pbr), dict(name='glow', pbrMetallicRoughness=pbr, emissiveFactor=[1, 1, 1], emissiveTexture=dict(index=0))],
                 textures=[dict(source=0, sampler=0)], images=[dict(mimeType='image/png', bufferView=img)],
                 samplers=[dict(magFilter=9728, minFilter=9728, wrapS=33071, wrapT=33071)], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))])
        j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        data = struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
        (OUT / f'{s.name}.glb').write_bytes(data)
        print(f'{s.name}.glb  {len(data) / 1024:.0f} KB  {tris} tris  {s.n} boxes  atlas {size}  nodes {[n["name"] for n in nodes]}')


# ---------------------------------------------------------------- chair
def chair():
    m = Model('chair'); B = m.box
    for i in range(5):                                                                       # 5-star base + wheels
        rot = [('y', i * 72 + 36, np.zeros(3))]
        B(-1.2, -4, 0, 1.2, -2.4, 10, 'char', rot=rot); B(-.8, -2.4, 1, .8, -2, 7, 'blue@-.6', rot=rot)
        B(-1.7, -6, 8.4, -.4, -3.2, 11.2, 'char@-.6', rot=rot); B(.4, -6, 8.4, 1.7, -3.2, 11.2, 'char@-.6', rot=rot)
        B(-.4, -5, 9.2, .4, -2.4, 10.4, 'steel', rot=rot)
    B(-2, -4.4, -2, 2, -1.6, 2, 'char'); B(-1.4, -1.6, -1.4, 1.4, 1.5, 1.4, 'char@-.5'); B(-.9, 1.5, -.9, .9, 5, .9, 'steel@1')   # piston
    B(-4, 5, -4, 4, 6.4, 5, 'steel@-1'); B(-8.5, 5.4, 2, -4, 6, 2.8, 'steel'); B(-9.6, 5.2, 1.7, -8.5, 6.2, 3.1, 'blue')   # mechanism + lever
    B(-7, 6.4, -5, 7, 9, 8.4, 'char.slats@-.3'); B(-4.4, 9, -4, 4.4, 10, 8, 'char.quilt', faces={'f': 'blue', 't': 'char.quilt@-.6'})   # seat
    for sx in (-1, 1):
        tilt = [('z', sx * 8, np.array([sx * 4.4, 9, 0]))]
        B(sx * 4.4, 8.6, -4, sx * 7.4, 11, 8, 'char', rot=tilt); B(sx * 7, 10.7, -3.6, sx * 7.42, 11.4, 7.7, 'blue', rot=tilt)
        # armrests: pads top out at y 13.8, inner edge x 8.5
        B(sx * 7, 6.8, -1.6, sx * 8, 7.6, 1.2, 'steel@-.8'); B(sx * 8, 6.6, -2.2, sx * 10.2, 7.8, 1.8, 'steel@-.8')
        B(sx * 9, 7.2, -1.2, sx * 10.4, 12.4, 1, 'char'); B(sx * 9.2, 8.5, 1, sx * 10.2, 11, 1.3, 'blue')
        B(sx * 8.5, 12.4, -4.4, sx * 11.1, 13.8, 5, 'char@.3', faces={'t': 'char.slats'})
    B(-4, 8.4, 8.2, 4, 9.6, 8.7, 'blue')
    # backrest, built upright with its front at z=-2.9, then reclined 10 deg about the seat line
    z = -2.9; m.xf = [('x', -10, np.array([0, 10, z]))]
    B(-6, 8.5, z - 3.2, 6, 25, z - 1, 'char@-.6', faces={'k': 'char.panel'})                  # shell
    B(-7, 25, z - 4, 7, 34, z - 2, 'char@-.6', faces={'k': 'char.panel'}); B(-5.4, 34, z - 4, 5.4, 35.2, z - 2, 'char')
    B(-4, 10, z - 1, 4, 23.6, z, 'char.quilt'); B(-3.6, 10.6, z - .5, 3.6, 13.2, z + .1, 'blue.slats')   # spine pad, lumbar
    for y in (14.5, 19): B(-4, y, z - .4, 4, y + .6, z + .02, 'char@-1.5')
    for sx in (-1, 1):
        r = lambda deg, x: [('y', -sx * deg, np.array([sx * x, 0, z - 1.5]))]
        B(sx * 4, 10, z - 2, sx * 7, 17, z + .3, 'char', rot=r(16, 4)); B(sx * 6.5, 10, z - 1.5, sx * 7.2, 17, z + .55, 'blue', rot=r(16, 4))   # waist bolster
        B(sx * 4, 17, z - 2.4, sx * 9.4, 26, z - .1, 'char.quilt', rot=r(20, 5)); B(sx * 8.8, 16.5, z - 2.2, sx * 9.8, 26.6, z + .4, 'blue', rot=r(20, 5))   # shoulder wing
        B(sx * 4, 15.6, z - 2.2, sx * 8, 17, z - .2, 'char', rot=r(20, 5)); B(sx * 7.6, 15.2, z - 2, sx * 8.4, 17, z + .3, 'blue', rot=r(20, 5))
        B(sx * 4, 26, z - 2.2, sx * 8.9, 27, z - .4, 'char@.6', rot=r(20, 5))
        B(sx * 4.6, 24.6, z - 2.1, sx * 6.35, 30.4, z - 1.7, 'char@-2'); B(sx * 4.3, 24.3, z - 2.15, sx * 6.9, 24.8, z - 1.6, 'blue'); B(sx * 4.3, 30.2, z - 2.15, sx * 6.9, 30.8, z - 1.6, 'blue')   # harness slot
        B(sx * 6.4, 25, z - 4.2, sx * 7.4, 34, z - 1.7, 'blue'); B(sx * 4.6, 33.2, z - 4.2, sx * 7.5, 34.6, z - 1.55, 'char@.5')
        B(sx * 2.6, 30, z - 2.4, sx * 3.4, 35.5, z - 1.6, 'char@-1')                              # headrest strap
    B(-4.2, 25, z - 2, 4.2, 30.6, z - 1.5, 'blue.quilt'); B(-3.2, 25.6, z - 1.5, 3.2, 30, z - 1.25, 'blue.slats@.5')   # head pillow
    B(-4.4, 31.6, z - 2, 4.4, 33.6, z - 1.4, 'char.stripe')
    return m


# ---------------------------------------------------------------- desk
def desk():
    m = Model('desk'); B = m.box
    for x in (-22, 0): B(x, 14.25, 5.5, x + 22, 15, 19, 'wood.desk@-.6', faces=dict.fromkeys('fklr', 'char'))
    B(-22.2, 14.2, 5.4, 22.2, 15.05, 5.8, 'char@.6')                                          # lip on the character's side
    for z0, z1 in ((12.5, 13.5), (17.5, 18.5)): B(-20, 12.6, z0, 20, 14.25, z1, 'steel@-1')
    B(-20, 12.9, 18.5, 20, 13.5, 18.7, '!blue')                                              # LED strip facing the viewer
    for sx in (-1, 1):
        B(sx * 18.4, -4.6, 11, sx * 20.6, 14.25, 12.8, 'char.stripe'); B(sx * 18.4, -4.6, 16.6, sx * 20.6, 14.25, 18.4, 'char.stripe')
        B(sx * 18, -6, 5.6, sx * 21, -4.6, 19, 'char@.3'); B(sx * 18.9, 2, 12.8, sx * 20.1, 4, 16.6, 'steel')
    B(-5, 10.2, 15, 5, 12.6, 17.5, 'steel.vent@-.5')                                         # cable tray
    # keyboard: space bar nearest the character (low z); seen from the character +x is LEFT, so rows run +x to -x
    B(-7, 15, 6.5, 7, 15.35, 11.5, 'char@-.4', d=2); B(-7.1, 15.08, 6.4, 7.1, 15.22, 11.6, '!blue')
    rgb = ['!pink', '!blue', '!cyan', '!green', '!amber']
    cap = 'char@1.2'
    rows = [(10.5, [1] * 15), (9.55, [1.5] + [1] * 12 + [1.5]), (8.6, [1.75] + [1] * 11 + [2.25]), (7.65, [2.25] + [1] * 10 + [2.75]),
            (6.7, [1.6, 1.3, 1.3, 6.2, 1.3, 1.3, 2])]
    for ri, (z, ws) in enumerate(rows):
        x, k = 6.75, 13.5 / sum(ws)
        for ci, w in enumerate(ws):
            w *= k; x -= w
            if (ri, ci) in ((1, 2), (2, 1), (2, 2), (2, 3)): mat = '!cyan'                       # WASD
            elif ri == 0: mat = rgb[ci // 3]
            elif w > 4: mat = '!blue'                                                           # space
            else: mat = 'blue' if ci in (0, len(ws) - 1) else cap
            B(x + .1, 15.35, z - .02, x + w - .1, 16.1 - .05 * ri, z + .8, mat, skip='b', d=2)
    # mouse pad + mouse (own node, origin at its centre bottom)
    B(-14.6, 15, 5.95, -7.3, 15.15, 14, 'char@-.6'); B(-14.75, 15, 5.85, -7.2, 15.08, 14.15, '!blue')
    B(-13.8, 15.15, 12.4, -11.8, 15.18, 13.2, 'blue@1', skip='b')
    c = m.pos['mouse'] = (-10, 15.16, 9)
    # its buttons point away from the character (+z)
    M = lambda *a, **k: B(a[0] + c[0], a[1] + c[1], a[2] + c[2], a[3] + c[0], a[4] + c[1], a[5] + c[2], a[6], node='mouse', d=2, **k)
    M(-1.15, 0, -1.8, 1.15, .55, 1.8, 'char@.5'); M(-.95, .55, -1.5, .95, .95, .3, 'char@1'); M(-.95, .55, .3, -.12, .8, 1.7, 'char@1.4'); M(.12, .55, .3, .95, .8, 1.7, 'char@1.4')
    M(-.15, .5, .7, .15, 1, 1.3, '!cyan'); M(-1.22, .12, -1.6, 1.22, .28, 1.5, '!blue'); M(-.4, .95, -1.1, .4, 1, -.5, '!cyan'); M(-.15, .1, 1.8, .15, .35, 3.4, 'char@-.5')
    # honey mug, character's left; stays in z < 14
    x, z = 12.5, 9
    B(x, 15, z, x + 3.4, 18.6, z + 3.4, 'white.mug'); B(x + .5, 18.2, z + .5, x + 2.9, 18.65, z + 2.9, 'amber', skip='b')
    for a in ((3.4, 15.8, 4.5, 16.3), (3.4, 17.4, 4.5, 17.9), (4, 16.3, 4.5, 17.4)): B(x + a[0], a[1], z + 1.3, x + a[2], a[3], z + 2.1, 'white')
    return m


# ---------------------------------------------------------------- room
def room():
    m = Model('room'); B = m.box; G, X, Z0 = -6, 112, -130; rnd = np.random.default_rng(3)
    for x in range(-X, X, 32):                                                              # floor
        for z in range(Z0, 62, 32): B(x, G - 1, z, x + 32, G, z + 32, 'floor.tile', skip='fklrb', var=4)
    mats = ['wall.panel', 'wall.split', 'wall2.panel', 'wall.vent']

    def wall(pt, n, dark=()):       # pt(u0,y0,d0,u1,y1,d1) -> box coords; d = distance out of the wall
        for i in range(n):
            u = i * 32
            for j in range(3):
                y = G + j * 32; q = 'wall2.panel' if j == 0 else mats[int(rnd.integers(0, 4))]
                B(*pt(u, y, -1, u + 32, y + 32, 0), 'wall2@-1.6'); B(*pt(u + 1, y + 1, 0, u + 31, y + 31, 1.2), q, var=3)
            B(*pt(u, G, 1, u + 32, G + 4, 2.6), 'steel@-.6'); B(*pt(u, G + 4, 1, u + 32, G + 4.8, 2), 'wall2@1')          # skirting
            B(*pt(u, 27, 1.2, u + 32, 29, 3), 'steel@-.4')                                     # conduit
            if i % 2 == 0:                                                                   # pilaster + lamp
                B(*pt(u - 3, G, 0, u + 3, 90, 4), 'steel.panel@-.4')
                if i in dark: continue
                B(*pt(u - 2, 36.5, 4, u + 2, 53.5, 4.4), 'steel@-1.5'); B(*pt(u - 1, 38, 4, u + 1, 52, 4.8), '!cyan.lamp')
    wall(lambda a, b, c, d, e, f: (a - X, b, Z0 + c, d - X, e, Z0 + f), 7, (6,))                      # back
    wall(lambda a, b, c, d, e, f: (-X + c, b, Z0 + a, -X + f, e, Z0 + d), 6)                     # left (-X)
    wall(lambda a, b, c, d, e, f: (X - c, b, Z0 + a, X - f, e, Z0 + d), 6)                       # right (+X)

    def line(x0, z0, x1, z1, w=2.4):                                                        # orange floor line
        l, a = math.hypot(x1 - x0, z1 - z0), math.degrees(math.atan2(x1 - x0, z1 - z0)); rot = [('y', a, np.array([x0, 0, z0], float))]; t = 0
        while t < l - .01:                                                                  # 32-long pieces keep the atlas small
            e = min(t + 32, l)
            B(x0 - w / 2 - .5, G, z0 + t, x0 + w / 2 + .5, G + .06, z0 + e, 'floor@-2.4', rot=rot, skip='fklrb')
            B(x0 - w / 2, G, z0 + t, x0 + w / 2, G + .14, z0 + e, 'orange.worn', rot=rot, skip='fklrb', var=2); t = e
    for s in (-1, 1):
        line(s * 46, -126, s * 46, -56); line(s * 46, -56, s * 78, -16); line(s * 78, -16, s * 78, 60)
        line(s * 16, -126, s * 16, -70); line(s * 16, -70, s * 46, -70)
    line(46, -84, 110, -84); line(-110, -58, -46, -58)
    for i in range(8): B(-16 + i * 4, G, -128, -13 + i * 4, G + .1, -118, 'orange.worn@-.8', skip='fklrb')

    # --- specimen tank, left
    cx, cz = -66, -98
    C = lambda hw, y0, hd, y1, mat, **k: B(cx - hw, y0, cz - hd, cx + hw, y1, cz + hd, mat, **k)
    C(22, G, 22, G + 1.2, 'orange.hazard@-.8', faces={'t': 'steel@-1.4'})
    for a, b in ((19, 14), (14, 19)):                                                       # two crossed boxes = chunky octagon
        C(a, G + 1.2, b, 6, 'steel.panel'); C(a - 1.5, 6, b - 1.5, 9, 'steel@.6'); C(a - 4, 9, b - 4, 54, '!green.tank')
        C(a - 1.5, 54, b - 1.5, 58, 'steel@.6'); C(a, 58, b, 74, 'steel.panel'); C(a - 5, 74, b - 5, 90, 'steel.slats')
        C(a - 3.4, 21, b - 3.4, 23.5, 'steel')
    for sx in (-1, 1):
        for sz in (-1, 1): B(cx + sx * 10, 9, cz + sz * 10, cx + sx * 13, 54, cz + sz * 13, 'steel@.2')
        B(cx + sx * 8, 9, cz + 14.9, cx + sx * 9.2, 54, cz + 15.7, 'steel@.8')                    # front glass ribs
    B(cx - 11, -2.5, cz + 19, cx + 11, 4, cz + 19.8, 'char', faces={'f': '!char.leds'}); B(cx + 12, -1, cz + 19, cx + 13.6, 3, cz + 19.5, '!amber')
    for dx in (-24, 24): B(cx + dx - 2, G, cz - 8, cx + dx + 2, 70, cz - 4, 'steel.slats@-.5'); B(cx, 64, cz - 8, cx + dx, 68, cz - 4, 'steel@-.5')

    yaw = lambda d, x, z: [('y', d, np.array([x, 0, z], float))]
    # --- left corner: battery bank, crates
    B(-109, G, -126, -92, 26, -110, 'teal.panel@-.4', faces={'f': 'teal.vent@-.4'}); B(-106, 16, -110, -95, 22, -109.4, '!amber.lamp'); B(-110, 26, -127, -91, 29, -109, 'steel')
    r = yaw(14, -99, -78); B(-107, G, -86, -91, 6, -70, 'red.latch', rot=r); B(-107.6, 4, -86.6, -90.4, 7, -69.4, 'char', rot=r)
    B(-104, 7, -82, -94, 15, -74, 'wood.crate', rot=yaw(-18, -99, -78))

    # --- right: console, shelves, server rack
    B(54, G, -130, 88, 12, -112, 'steel.panel', faces={'f': 'steel.vent'}); B(52, 12, -130, 90, 14.5, -110, 'char@.6'); B(62, 14.5, -124, 80, 16, -116, 'steel')
    t = [('x', -10, np.array([71, 16, -122.]))]
    B(57, 16, -123, 85, 33, -120, 'char', rot=t); B(58.5, 17.5, -120, 83.5, 31.5, -119.8, 'char', faces={'f': '!cyan.screen'}, rot=t)
    B(62, 14.5, -114, 80, 15.4, -110.6, 'char', faces={'t': '!char.leds'})
    B(52, 40, -130, 90, 41.8, -118, 'wood.planks')
    for x in (56, 84): B(x, 35, -130, x + 2, 40, -124, 'steel@-.6')
    x = 54
    for w, h, mt in ((2.5, 8, 'red'), (2, 7, 'blue'), (3, 9, 'teal'), (2, 8, 'orange'), (2.5, 7, 'white')): B(x, 41.8, -126, x + w, 41.8 + h, -120, mt); x += w
    for x, g in ((68.5, '!green'), (74, '!pink'), (79.5, '!cyan')):                           # glowing flasks
        B(x - .4, 41.8, -125.4, x + 4.4, 42.6, -120.6, 'steel'); B(x, 42.6, -125, x + 4, 47, -121, g); B(x + 1.2, 47, -124, x + 2.8, 49, -122, 'white')
    B(85, 41.8, -125, 89, 46, -121, 'amber'); B(84.7, 46, -125.3, 89.3, 47.5, -120.7, 'wood')       # honey jar
    B(92, G, -129, 110, 52, -111, 'char.panel', faces={'f': 'char.slats'}); B(94, 0, -111, 108, 47, -110.6, 'char', faces={'f': '!char.leds'})
    for y in (11, 23, 35): B(93, y, -111, 109, y + 1.4, -110, 'steel')
    paw = ['..##....##..', '..##....##..', '##..####..##', '##.######.##', '...######...', '..########..', '..########..', '...##..##...']   # neon bear paw
    for j, row in enumerate(paw):
        for i, ch in enumerate(row):
            if ch == '#': B(37 + i * 1.15, 46 - j * 1.15, -128.6, 38.15 + i * 1.15, 47.15 - j * 1.15, -127, '!amber', skip='k')

    # --- right mid distance: crates + toolbox; left: charging post; floor hatch
    r = yaw(-20, 70, -62); B(60, G, -72, 80, 10, -52, 'olive.latch', rot=r); B(59, 8, -73, 81, 11, -51, 'olive@.4', rot=r)
    for sx in (61, 77): B(sx, G, -52, sx + 2, 8, -51.2, 'steel@-.5', rot=r)
    B(64, 11, -68, 75, 20, -57, 'teal.latch', rot=yaw(12, 70, -62)); B(88, G, -96, 102, 6, -84, 'wood.crate', rot=yaw(30, 95, -90))
    r = yaw(25, 44, -92); B(38, G, -95, 50, 0, -89, 'orange.latch@-.5', rot=r); B(37.8, 0, -95.2, 50.2, 1, -88.8, 'char', rot=r)
    for x in (41, 46): B(x, 1, -92.5, x + 1, 3, -91.5, 'char', rot=r)
    B(41, 3, -92.5, 47, 4, -91.5, 'char', rot=r)
    B(-40, G, -118, -26, G + .5, -104, 'steel.panel@-.8')
    B(-56, G, -52, -46, -2, -42, 'steel.panel'); B(-54, -2, -50, -48, 5, -44, '!cyan'); B(-55, 5, -51, -47, 7, -43, 'steel@.5')
    for x in (-55, -48):
        for z in (-51, -44): B(x, -2, z, x + 1, 5, z + 1, 'steel')
    return m


if __name__ == '__main__':
    for f in (chair, desk, room): f().save()
