"""Generates the room .glb files (Minecraft-style boxes + painted pixel atlases).
Run: python models/build.py    Y up, 1 unit = 1 texel = 1/16 block, character at origin facing +Z."""
import io, json, math, struct, zlib
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).parent
hexs = lambda s: np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in s.split()], float)
# colour ramps, dark -> light, after vanilla blocks: planks, wool, concrete, stone, gold
R = dict(
    plank=hexs('67502c 7e6237 967441 a7874f b8945f c29d62'), wood=hexs('4d371f 62482a 735635 84633c 936f46 a27d52'), board=hexs('4d371f 62482a 735635 84633c 936f46 a27d52'),   # oak, spruce
    dark=hexs('2a1b0f 372413 442d18 51371f 5e4126 6d4e31'), logc=hexs('38281a 47331f 573f26 66492d 745536 836342'), bark=hexs('352917 45351e 564326 66502e 755d38 8a7045'),
    stone=hexs('4e4e4e 606060 707070 7d7d7d 8c8c8c a0a0a0'), slate=hexs('3a3a3d 48484b 565659 636366 707073 828285'), purple=hexs('41394e 4e455d 5b516c 685d7a 766a88 887b9a'),
    steel=hexs('45484b 565a5d 686c6f 7b7f82 919598 adb0b2'), char=hexs('1e2024 282a2f 33363b 3f4247 4c5056 60646a'), white=hexs('a9adb0 bfc3c5 d1d5d6 dfe2e3 ebeeee fafafa'),
    wall=hexs('2c4660 345270 3d5f80 47708f 55809f 6b94b0'), wall2=hexs('24394f 2b445d 334f6b 3c5c7a 486a88 5a7d9a'), floor=hexs('515860 5d656d 697179 757d86 828a92 959da5'),
    blue=hexs('173a86 1d4799 2454ad 2d63c1 3d75d1 5a8fe2'), rug=hexs('2687ad 2f97c0 3aa5d0 49b2da 62c0e2 84d1ec'), teal=hexs('0e6168 116f76 158087 1d8f96 2c9da3 48b0b5'), cyan=hexs('1383b0 1fa5cf 38c6e6 63e0f5 9df1ff dcfcff'),
    mint=hexs('2a7d62 349071 3fa282 52b294 6cc2a8 8ed3bd'), leaf=hexs('1e3f10 2b5617 386b1e 467f27 559333 68a843'), olive=hexs('3d5112 48601a 566f20 647f28 749034 88a348'), lime=hexs('4a8f10 589f14 67ae18 76bd22 88ca38 a0d95a'), green=hexs('0c7a4a 159a56 27bd62 4be07a 8cf79e d6ffd9'),
    red=hexs('7a1a18 8c201d 9e2722 ad312b bc4038 cc5850'), maroon=hexs('5e1414 701a18 821f1c 932723 a3322d b5443e'), pink=hexs('c8648c d8779d e689ac f09cbb f6b2cb fbcbdc'), bubble=hexs('c8648c d8779d e689ac f09cbb f6b2cb fbcbdc'), plum=hexs('2a1c38 352447 412d56 4e3866 5c4576 6d5588'),
    indigo=hexs('566fa8 5f79b2 6883bc 728dc4 7e98cc 92aad8'), violet=hexs('5a22b8 7a3ae0 9a5cf5 b985ff d6b1ff f2e2ff'), orange=hexs('b85a0c cc660e e07212 ee8220 f69638 fbae5c'), copper=hexs('7a3f17 8d491d a15325 ae5f2e bb6c39 c97d4a'),
    amber=hexs('b5680c d1821a e89c2a f7b545 ffd06e ffe8a8'), honey=hexs('a85c0a c8740e e08a18 efa02a fab845 ffd56e'), gold=hexs('b0701a d19424 e9b530 f9d34a fbe56c fff6a4'), sunf=hexs('c0900f d6a516 eab91f f8cc32 fddb58 ffea8c'),
    fire=hexs('b82a08 e2500e fa841a ffb030 ffdc62 fff6b8'), cream=hexs('a99a6c bcad80 ccbe93 d9cda6 e4dabb f1ead3'), rope=hexs('7a6138 8f7445 a38752 b39860 c3aa74 d6c190'), bear=hexs('4c2e1a 5a3921 694528 785031 875d3b 9a7049'),
    fur=hexs('4c2e1a 5a3921 694528 785031 875d3b 9a7049'), sky=hexs('5f90e0 74a3ea 84b0f2 97bff8 acd0fc c8e2ff'), snow=hexs('b4c4dc c8d6ea dae4f2 e8eff8 f4f8fc ffffff'),
)


def shade(s, w, h, rng, face):
    """Vanilla-like base: flat, a few tones of single-pixel noise, one lit and one dark edge row."""
    f = 2.5 + {'t': .4, 'b': -.7}.get(face, 0) + rng.normal(0, .38, (h, w)) * s
    if w > 3 and h > 3: f[0] += .6; f[-1] -= .8
    return f


def groove(f, x0, y0, x1, y1):      # inset rectangle: dark top/left, lit bottom/right
    f[y0, x0:x1] -= 1.4; f[y0:y1, x0] -= 1.2; f[y1 - 1, x0:x1] += 1; f[y0:y1, x1 - 1] += .8


# --- decorations: edit index field f in place, optionally return [(mask, ramp, index)] colour overlays
def d_panel(f, w, h, r, face):           # smooth block with a border, like iron
    if w >= 8 and h >= 8: groove(f, 1, 1, w - 1, h - 1)


def d_vent(f, w, h, r, face):
    d_panel(f, w, h, r, face)
    for y in range(6, h - 7, 3): f[y, 6:w - 6] -= 2; f[y + 1, 6:w - 6] += .9


def d_slats(f, w, h, r, face):
    for y in range(1, h - 1, 3): f[y, 1:-1] -= 1.6


def d_split(f, w, h, r, face): d_panel(f, w, h, r, face)


def d_tile(f, w, h, r, face):            # polished 16 px tiles
    f[:] = 2.5 + (f - 2.5) * .5; f[15::16] -= 1.2; f[:, 15::16] -= 1.2; f[::16] += .5


def d_crate(f, w, h, r, face):           # barrel / chest: planks in a dark frame
    if min(w, h) < 6: return
    d_planks(f, w, h, r, face); f[[0, -1]] = 1 + r.normal(0, .3, w); f[:, [0, -1]] = 1 + r.normal(0, .3, (h, 2))


def d_latch(f, w, h, r, face):
    d_crate(f, w, h, r, face); m = np.zeros((h, w), bool); c = w // 2
    m[h // 2 - 2:h // 2 + 2, c - 2:c + 2] = True
    return [(m, 'steel', 4), (m & (np.arange(h)[:, None] == h // 2), 'steel', 1)]


def d_quilt(f, w, h, r, face):           # wool
    y, x = np.indices((h, w)); f[:] = 2.6 + (f - 2.6) * .8; f[(x // 2 + y) % 4 == 0] += .45; f[(x // 2 - y) % 4 == 0] -= .5


def d_stripe(f, w, h, r, face):
    c = w // 2; m = np.zeros((h, w), bool); m[:, max(c - 1, 0):c + (w % 2) + 1] = True
    return [(m, 'blue', None)]


def d_hazard(f, w, h, r, face):
    return [(((np.arange(w)[None] + np.arange(h)[:, None]) // 3) % 2 == 0, 'char', 2)]


def d_worn(f, w, h, r, face):
    f[:] -= .6; return [(r.random((h, w)) < .05, 'floor', 3)]


def d_planks(f, w, h, r, face):          # 4 px boards, dark seam below, staggered joints every 16 px
    for j, y in enumerate(range(0, h, 4)):
        x = -(0, 9, 4, 13)[j % 4]
        while x < w:
            a, x = max(x, 0), x + 16
            f[y:y + 4, a:x] += r.normal(0, .3)
            if x < w: f[y:y + 3, x - 1] -= 1.2
        for yy in range(y, min(y + 3, h)):
            for _ in range(w // 8 + 1): x = r.integers(0, w); f[yy, x:x + r.integers(2, 6)] += r.choice([-.6, .5])
        if y + 3 < h: f[y + 3] -= 1.5


def d_desk(f, w, h, r, face): d_planks(f, w, h, r, face)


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


def d_lamp(f, w, h, r, face):            # glowstone-like
    f[:] = 3 + r.normal(0, .8, (h, w))


def d_mug(f, w, h, r, face):
    if w < 3 or face in 'tb': return
    m = np.zeros((h, w), bool); m[h // 2, :] = True; return [(m, 'blue', 2)]


IMG = {}     # painted pictures: name -> fn(w, h, rng), filled by rooms.py
D = {k[2:]: v for k, v in globals().items() if k.startswith('d_')}


def paint(mat, w, h, face, seed):
    """mat = '[!]ramp[.deco][@n]': '!' = glow material, @n shifts brightness."""
    m, _, sh = mat.lstrip('!~').partition('@'); ramp, _, deco = m.partition('.')
    r = np.random.default_rng(zlib.crc32(f'{mat}{w}x{h}{face}{seed}'.encode()))
    if m in IMG: return np.clip(IMG[m](w, h, np.random.default_rng(zlib.crc32(m.encode()))), 0, 255).astype(np.uint8)
    f = shade(.5 if min(w, h) < 4 else 1, w, h, r, face)
    if mat[0] == '!' and not deco: f += .3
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
            s.quads.append((node or s.name, {'!': 'glow', '~': 'view'}.get(m[0], 'main'), key, o, u, v))

    def save(s):
        keys = sorted(s.tex, key=lambda k: (-k[2], -k[1]))
        for size in (64, 128, 256, 512, 1024):                    # shelf packing, 1px extruded padding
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
        lean = s.name.startswith('room_')      # 16-bit uvs/indices keep the detailed rooms under 1 MB
        blob, views, accs, nodes, meshes, tris = bytearray(), [], [], [], [], 0

        def put(data, **kw):
            blob.extend(b'\0' * (-len(blob) % 4))
            views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data), **kw)); blob.extend(data); return len(views) - 1

        def acc(arr, dt, typ, ct, target, **kw):
            arr = np.array(arr, dt); mm = {'min': arr.min(0).tolist(), 'max': arr.max(0).tolist()} if typ == 'VEC3' else {}
            accs.append(dict(bufferView=put(arr.tobytes(), target=target), componentType=ct, count=len(arr), type=typ, **mm, **kw)); return len(accs) - 1
        for nd in dict.fromkeys(q[0] for q in s.quads):
            org, prims = np.array(s.pos.get(nd, (0, 0, 0)), float), []
            for mi, mn in enumerate(('main', 'glow', 'view')):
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
                             TEXCOORD_0=acc(np.rint(np.array(T) * 65535), '<u2', 'VEC2', 5123, 34962, normalized=True) if lean else acc(T, '<f4', 'VEC2', 5126, 34962)),
                             indices=acc(I, '<u2', 'SCALAR', 5123, 34963) if lean and len(P) < 65536 else acc(I, '<u4', 'SCALAR', 5125, 34963), material=mi))
            meshes.append(dict(name=nd, primitives=prims))
            nodes.append(dict(name=nd, mesh=len(meshes) - 1, **({'translation': list(s.pos[nd])} if nd in s.pos else {})))
        img = put(png.getvalue())
        # 'view' (only written when used): dim base + emissive, so painted window views keep their colours under any light
        view = [dict(name='view', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), baseColorFactor=[.2, .2, .2, 1], metallicFactor=0, roughnessFactor=1), emissiveFactor=[.8, .8, .8], emissiveTexture=dict(index=0))] if any(q[1] == 'view' for q in s.quads) else []
        pbr = dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.9)
        blob.extend(b'\0' * (-len(blob) % 4))
        J = dict(asset=dict(version='2.0', generator='models/build.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
                 materials=[dict(name=s.name, pbrMetallicRoughness=pbr), dict(name='glow', pbrMetallicRoughness=pbr, emissiveFactor=[1, 1, 1], emissiveTexture=dict(index=0))] + view,
                 textures=[dict(source=0, sampler=0)], images=[dict(mimeType='image/png', bufferView=img)],
                 samplers=[dict(magFilter=9728, minFilter=9728, wrapS=33071, wrapT=33071)], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))])
        j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        data = struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
        (OUT / f'{s.name}.glb').write_bytes(data)
        print(f'{s.name}.glb  {len(data) / 1024:.0f} KB  {tris} tris  {s.n} boxes  atlas {size}  nodes {[n["name"] for n in nodes]}')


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
    front(m, X, 'wall.panel', 'steel', '~hills', 61, 'steel.panel')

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


# ================================================================ ROOM KIT: extra ramps, painted textures, pictures, reusable props
G = -6     # floor height of every room
# ------------------------------------------------------------ extra painted textures
def deco(fn): D[fn.__name__[2:]] = fn; return fn


@deco
def d_log(f, w, h, r, face):             # bark lying down
    if face not in 'tb' or w > h: d_bark(f.T, h, w, r, 's')


@deco
def d_bark(f, w, h, r, face):
    if face in 'tb': return
    f[:] = 2.3 + r.normal(0, .65, w)[None] + r.normal(0, .25, (h, w))
    for _ in range(w * h // 26): x, y = r.integers(0, w), r.integers(0, h); f[y:y + r.integers(3, 12), x] += r.choice([-1.4, .9])
    f[:, 0] += .4; f[:, -1] -= .8


@deco
def d_ring(f, w, h, r, face):
    y, x = np.indices((h, w)); q = np.maximum(abs(x - (w - 1) / 2), abs(y - (h - 1) / 2))
    f[:] = 3 + (q.astype(int) % 2) * .9 + r.normal(0, .2, (h, w)); f[q > max(w, h) / 2 - 1] = 1


@deco
def d_stone(f, w, h, r, face):           # cobblestone
    n = max(2, w * h // 22); px, py = r.random(n) * w, r.random(n) * h; y, x = np.indices((h, w))
    c = np.argmin((x[..., None] - px) ** 2 + ((y[..., None] - py) * 1.25) ** 2, -1)
    f[:] = 2.9 + r.normal(0, .35, n)[c] + r.normal(0, .3, (h, w)); up, lf = np.roll(c, 1, 0) != c, np.roll(c, 1, 1) != c; up[0] = lf[:, 0] = False
    f[np.roll(up, 1, 0)] += .9; f[up | lf] -= 1.9


@deco
def d_brick(f, w, h, r, face):           # stone bricks: 16 x 8
    f[:] = 2.7 + r.normal(0, .3, (h, w))
    for j, y in enumerate(range(0, h, 8)):
        f[y] += .7; f[min(y + 7, h - 1)] -= 1.7
        for x in range((j % 2) * 8, w, 16): f[y:y + 8, x] -= 1.3; f[y:y + 7, min(x + 1, w - 1)] += .6


@deco
def d_boards(f, w, h, r, face): d_planks(f.T, h, w, r, face)          # planks running along v


@deco
def d_leaf(f, w, h, r, face):
    f[:] = 2.4 + {'t': .6, 'b': -.8}.get(face, 0) + r.normal(0, .8, (h, w)); f[r.random((h, w)) < .12] = 0


@deco
def d_fur(f, w, h, r, face): d_quilt(f, w, h, r, face)


@deco
def d_wallp(f, w, h, r, face):           # concrete, calm
    f[:] = 2.5 + (f - 2.5) * .35


@deco
def d_checker(f, w, h, r, face):         # two-tone polished tiles
    d_tile(f, w, h, r, face); y, x = np.indices((h, w)); return [((x // 16 + y // 16) % 2 == 0, 'slate', None)]


@deco
def d_plaid(f, w, h, r, face):
    y, x = np.indices((h, w)); f[:] = 2.3 + (f - f.mean()) * .4 + ((x // 4) % 2) * .8 + ((y // 4) % 2) * .8 - .6
    return [((x % 8 == 1) | (y % 8 == 1), 'cream', None)]


@deco
def d_spine(f, w, h, r, face):
    if face == 't': return [(np.ones((h, w), bool), 'cream', None)]
    b = np.zeros((h, w), bool)
    if h > 5: b[1 + h // 8] = b[h - 2 - h // 8] = True
    return [(b, 'gold', 4)]


@deco
def d_fire(f, w, h, r, face):
    f[:] = np.linspace(1.4, 4.6, h)[:, None] + r.normal(0, .6, (h, w)) + np.sin(np.arange(w) * 1.7)[None] * .7


@deco
def d_swirl(f, w, h, r, face):
    y, x = np.indices((h, w)); f[:] = 2.4 + np.sin(x * .7 + np.sin(y * .6) * 2) * 1.3 + np.cos(y * .8) * .6; f[r.random((h, w)) < .05] = 5


@deco
def d_weave(f, w, h, r, face): d_quilt(f, w, h, r, face)


@deco
def d_stripes(f, w, h, r, face):
    return [((np.arange(h)[:, None] // 3 % 2 == 0) & np.ones((1, w), bool), 'cream', None)]


@deco
def d_stars(f, w, h, r, face):
    m = np.zeros((h, w), bool)
    for y in range(3, h - 1, 7):
        for x in range(3 + (y // 7 % 2) * 4, w - 1, 9): m[y - 1:y + 2, x] = True; m[y, x - 1:x + 2] = True
    f[:] = 2.3 + (f - f.mean()) * .5
    return [(m, 'sunf', 3)]


# ------------------------------------------------------------ painted pictures
C = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], float)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - .47


def sky(w, h, stops, bands=9):
    t = np.round(np.linspace(0, 1, h)[:, None] * bands + np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]).clip(0, bands) / bands
    c = np.array([C(s) for s in stops]); xs = np.linspace(0, 1, len(c))
    return np.stack([np.interp(t, xs, c[:, i]) for i in range(3)], -1)


def ridge(w, base, amp, r, rough=1): x = np.arange(w); return (base + sum(np.sin(x * f + r.random() * 6.3) * amp * a for f, a in ((.045, .5), (.11, .3), (.27, .15 * rough))) + r.normal(0, .5 * rough, w)).astype(int)


def disc(a, cx, cy, rad, col):
    y, x = np.indices(a.shape[:2]); a[(x - cx) ** 2 + (y - cy) ** 2 <= rad * rad] = C(col)


def pine(a, x, base, ht, col, hi):
    h, w = a.shape[:2]
    for j in range(ht):
        half = int(j * .28 + (j % 4) * .7); y = base - ht + j
        if 0 <= y < h:
            a[y, max(x - half, 0):max(x + half + 1, 0)] = C(col)
            if j % 4 < 2 and 0 <= x - half < w: a[y, max(x - half, 0):max(x, 0)] = C(hi)


def stars(a, r, n, hmax):
    for _ in range(n): a[r.integers(0, max(hmax, 1)), r.integers(0, a.shape[1])] = r.choice([170, 210, 250]) + np.array([0, 0, 5])


def art(a, rows, pal, x, y, s=1):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch in pal: a[y + j * s:y + j * s + s, x + i * s:x + i * s + s] = C(pal[ch])


BEARFACE = ['bb........bb', 'bBb......bBb', '.bbbbbbbbbb.', 'bbbbbbbbbbbb', 'bbKbbbbbbKbb', 'bbbbmmmmbbbb', 'bbbmmKKmmbbb', 'bbbmmKKmmbbb', '.bbbmmmmbbb.', '..bbbbbbbb..']
BEARPAL = dict(b='8d5f3c', B='c59b70', K='1c120b', m='e4cfa8')


def image(fn): IMG[fn.__name__[4:]] = fn; return fn


@image
def img_snowview(w, h, r):
    a = sky(w, h, ['26306e', '4f4c9a', 'a0639f', 'ef8f7c', 'ffc98e'], 8); stars(a, r, w * h // 90, h // 2); disc(a, int(w * .74), int(h * .2), h // 11, 'fff2cf')
    y, x = np.indices((h, w))
    for base, amp, col, cap in ((.52, 9, '7d7fb8', 'f3e4ee'), (.63, 6, '52629c', 'cbd6f2')):
        t = ridge(w, h * base, amp, r); m = y >= t[None]; a[m] = C(col); a[m & (y < t[None] + 4 + (x * 7 % 3))] = C(cap)
    for _ in range(w // 3): pine(a, int(r.integers(0, w)), int(h * r.uniform(.78, .86)), int(r.integers(7, 15)), '2b4a5e', 'dfe9fa')
    t = ridge(w, h * .83, 2, r, 0); a[y >= t[None]] = C('c3d0ee'); a[y >= t[None] + 4] = C('dfe8fa')
    bx, by = int(w * .2), int(h * .84); a[by - 5:by + 1, bx:bx + 9] = C('6d4526'); a[by - 8:by - 5, bx - 1:bx + 10] = C('f3f6fb'); a[by - 3:by - 1, bx + 2:bx + 4] = C('ffd25e')    # tiny neighbour cabin
    for _ in range(w * h // 45): a[r.integers(0, h), r.integers(0, w)] = 255
    return a


@image
def img_city(w, h, r):
    a = sky(w, h, ['0d1036', '20195a', '48308a', '9a4a9c', 'e8729a'], 9); stars(a, r, w * h // 45, int(h * .6))
    mx, my, q = int(w * .66), int(h * .27), h // 6; disc(a, mx, my, q + 2, '5a4a9a'); disc(a, mx, my, q, 'fff0c4'); disc(a, mx - q // 3, my - q // 4, q // 4, 'e2cd9a'); disc(a, mx + q // 3, my + q // 3, q // 5, 'e2cd9a'); disc(a, mx + q // 3, my - q // 2, q // 6, 'ead9aa')
    for base, col, lit, pw in ((.5, '3a2f78', ('ffcf80', '9a86e0'), .16), (.66, '17153f', ('ffd675', '7fe0ff', 'ff8ac4'), .3)):
        x = 0
        while x < w:
            bw = int(r.integers(5, 11)); top = int(h * (base + r.uniform(-.14, .14))); a[top:, x:x + bw] = C(col); a[top, x:x + bw] = C(col) * 1.5
            for yy in range(top + 2, h, 3):
                for xx in range(x + 1, min(x + bw - 1, w), 2):
                    if r.random() < pw: a[yy, xx] = C(str(r.choice(lit)))
            if r.random() < .4: a[max(top - 4, 0):top, min(x + bw // 2, w - 1)] = C(col); a[max(top - 5, 0), min(x + bw // 2, w - 1)] = C('ff5a6a')
            x += bw
    return a


@image
def img_sunset(w, h, r):
    a = sky(w, h, ['3b2f7e', '73458f', 'c95f7c', 'f78f55', 'ffc660', 'ffe08a'], 14); y, x = np.indices((h, w)); cx, cy = int(w * .63), int(h * .54)
    disc(a, cx, cy, 15, 'ffd070'); disc(a, cx, cy, 12, 'ffe9a0'); disc(a, cx, cy, 9, 'fff8d8')
    for _ in range(12):     # flat pixel clouds
        yy, xx, l = int(r.integers(4, int(h * .45))), int(r.integers(-10, w)), int(r.integers(14, 44))
        for k in range(3): a[yy + k, max(xx + k * 3, 0):max(xx + l - k * 5, 0)] = C(['ffb48a', 'ee8a86', 'b8688f'][k]) * (.85 + .15 * (yy / (h * .45)))
    for base, amp, col, tip, dens, ht in ((.6, 7, 'b5646e', 'd88468', 0, 0), (.68, 6, '7c4a62', '9c5c62', 3, 9), (.76, 5, '4c4452', '6c5a50', 2, 14), (.86, 4, '2b4034', '4a6238', 2, 20)):
        t = ridge(w, h * base, amp, r); a[y >= t[None]] = C(col)
        for xx in range(0, w, dens) if dens else (): pine(a, xx + int(r.integers(-1, 2)), int(t[xx]) + 4, int(r.integers(ht // 2, ht)), col, tip)
    return a


@image
def img_stained(w, h, r):
    a = np.zeros((h, w, 3)); y, x = np.indices((h, w)); cx, cy = (w - 1) / 2, h * .36; n = w * h // 34
    px, py = np.abs(r.random(n) * w / 2), r.random(n) * h; c = np.argmin((np.abs(x - cx)[..., None] - px) ** 2 + (y[..., None] - py) ** 2, -1)
    cols = [C(s) for s in '2a5fd0 1f9a8a 7a3ad0 c23a8a 2f86e0 1fae5a 5a2ab0 3a3ac0'.split()]
    pick = r.integers(0, len(cols), n)
    for i in range(n): a[c == i] = cols[pick[i]] * r.uniform(.85, 1.15)
    a *= (1 + .12 * np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w, None] * 2)
    a[(np.roll(c, 1, 0) != c) | (np.roll(c, 1, 1) != c)] = C('15102a')
    d, th = np.hypot(x - cx, y - cy), np.arctan2(y - cy, x - cx); rad = w * .36
    k = ((th + math.pi) / (2 * math.pi) * 12).astype(int); m = d < rad
    a[m] = np.where((k % 2 == 0)[..., None], C('ffc640'), C('e2662e'))[m]; a[(abs(d - rad) < .7)] = C('15102a'); a[(d < rad * .62)] = C('241a5e'); a[abs(d - rad * .62) < .6] = C('15102a')
    a[(d < rad * .48)] = C('fff0b0'); a[np.hypot(x - cx - rad * .2, y - cy - rad * -.1) < rad * .4] = C('241a5e')      # moon
    for sx, sy in ((.3, 0), (.15, .28), (.38, -.2)): a[int(cy + sy * rad), int(cx + sx * rad)] = C('ffffff')
    for lx in (w // 3, w - 1 - w // 3): a[int(cy + rad) + 1:, lx] = C('15102a')
    half = w / 2; arch = (y < half) & (np.hypot(x - cx, y - half) > half); a[arch] = C('2a2140')
    return a


@image
def img_bearpic(w, h, r):
    a = sky(w, h, ['3a6ea0', '6fa6c8', 'bfdcd0'], 4); a[int(h * .75):] = C('4e8a42'); art(a, BEARFACE, BEARPAL, (w - 12) // 2, (h - 10) // 2 + 1); return a


@image
def img_honeypic(w, h, r):
    a = sky(w, h, ['e8c27a', 'd89a4a'], 3)
    art(a, ['.tttttttt.', '..wwwwww..', '.hhhhhhhh.', 'hhHhhhhhhh', 'hHhhhhhhhh', 'hhcccccchh', 'hhcKcKcchh', 'hhcccccchh', 'hhhhhhhhhh', '.hhhhhhhh.'], dict(t='7a4a26', w='c9925a', h='e88e1a', H='ffc65a', c='f7ecd0', K='7a4a26'), (w - 10) // 2, (h - 10) // 2); return a


@image
def img_hills(w, h, r):
    a = sky(w, h, ['5a8fd0', '9cc4e8', 'f6dcae'], 5); y = np.indices((h, w))[0]; disc(a, int(w * .7), int(h * .3), max(h // 8, 1), 'fff3b0')
    for b, c in ((.5, '6f86a8'), (.65, '5a9a50'), (.8, '3c7436')): a[y >= ridge(w, h * b, 2.5, r, .4)[None]] = C(c)
    return a


@image
def img_postersword(w, h, r):
    a = sky(w, h, ['2a0f4a', '7a1f7a', 'ff5a8a'], 6); n = min(w, h - 6) - 4
    for i in range(n):
        x, y = 2 + i + (w - n) // 2 - 2, h - 8 - i
        if i > n * .3: a[y, x:x + 3] = C('8ff0ff'); a[y, x + 1] = C('ffffff')
        elif i < n * .22: a[y, x:x + 2] = C('8a5a30')
    g = int(n * .26)
    for k in range(-4, 5): a[np.clip(h - 8 - g + k, 0, h - 1), np.clip(2 + g + k + (w - n) // 2 - 1, 0, w - 1)] = C('ffd24a')
    a[h - 4:h - 2, 3:w - 3] = C('ffe9a0'); a[[0, -1]] = C('120824'); a[:, [0, -1]] = C('120824'); return a


@image
def img_posterbear(w, h, r):
    a = sky(w, h, ['0f6a78', '1fb0a0', 'a8f0c0'], 5); y, x = np.indices((h, w)); a[(((np.arctan2(y - h * .5, x - w / 2) + 4) / 6.283 * 14).astype(int) % 2 == 0)] *= .86
    art(a, BEARFACE, BEARPAL, (w - 12) // 2, (h - 10) // 2 - 1); art(a, ['K..........K', 'KKKKK..KKKKK', 'KcKKKKKKKcKK', '.KKK....KKK.'], dict(K='16121f', c='5af0ff'), (w - 12) // 2, (h - 10) // 2 + 2)
    a[h - 4:h - 2, 4:w - 4] = C('fff6c0'); a[[0, -1]] = C('0a3038'); a[:, [0, -1]] = C('0a3038'); return a


@image
def img_posterland(w, h, r):
    a = sky(w, h, ['ff9a5a', 'ff5a8a', '5a2a8a'], 7); disc(a, w // 2, h // 2, w // 4, 'ffe27a')
    for y in range(h // 2, h // 2 + w // 4, 2): a[y] = np.where((a[y] == C('ffe27a')).all(-1)[:, None], C('ff8a5a'), a[y])
    y, x = np.indices((h, w)); m = y > h * .66; a[m] = C('1c1040'); a[m & ((np.maximum(y - h * .66, 0) ** 1.4).astype(int) % 4 == 0)] = C('ff4ac0'); a[m & ((np.abs((x - w / 2) / (y - h * .5 + .1) * 6) % 2) < .35)] = C('4ac8ff')
    a[[0, -1]] = C('1c1040'); a[:, [0, -1]] = C('1c1040'); return a


@image
def img_game(w, h, r):     # a blocky game on the monitor
    a = sky(w, h, ['4aa0f0', 'a8dcff'], 4); y = np.indices((h, w))[0]
    t = (h * .55 + np.round(np.sin(np.arange(w // 3 + 1) * .9) * 2)).astype(int).repeat(3)[:w]; a[y >= t] = C('57b847'); a[y >= t + 2] = C('8a5c38')
    a[h // 2 - 4:h // 2 + 2, w // 5:w // 5 + 2] = C('7a4a24'); a[h // 2 - 7:h // 2 - 3, w // 5 - 2:w // 5 + 4] = C('2f8a3a'); a[h - 3:h - 1, w // 4:w - w // 4] = C('2a2a34'); a[h - 3:h - 1, w // 4 + 2:w - w // 4:4] = C('ffcf4a')
    a[1:3, w - 8:w - 1] = C('1c1c28'); a[h // 2, w // 2 - 1:w // 2 + 2] = 255; a[h // 2 - 1:h // 2 + 2, w // 2] = 255; return a


@image
def img_chat(w, h, r):
    a = sky(w, h, ['1c1838', '241f48'], 2)
    for y in range(2, h - 2, 3):
        a[y:y + 2, 2:4] = C(str(r.choice(['ff6aa8', '5ae0ff', 'ffd24a', '7af09a']))); l = int(r.integers(w // 4, w - 7)); a[y, 5:5 + l] = C('c8c4f0')
    return a


@image
def img_map(w, h, r):
    a = sky(w, h, ['e4cfa0', 'd2b682'], 3); y, x = np.indices((h, w)); t = np.sin(x * .4 + 1) * np.cos(y * .5) + r.normal(0, .12, (h, w)); a[t > .25] = C('8fb06a'); a[t > .7] = C('b08a5a'); a[t < -.75] = C('6fa6c0')
    for i in range(3, w - 5, 3): a[int(h * .5 + math.sin(i * .5) * h * .22), i] = C('7a2a1a')
    k = int(h * .5); a[k - 1:k + 2, w - 5] = C('c02a1a'); a[k, w - 6:w - 3] = C('c02a1a'); return a


@image
def img_rugred(w, h, r):                 # wool carpet with a border
    y, x = np.indices((h, w)); d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)); f = r.normal(2.6, .45, (h, w)) + ((x // 2 + y) % 4 == 0) * .5
    a = R['red'][np.clip(np.rint(f), 0, 5).astype(int)]; a[(d > 3) & (d < 8)] = R['cream'][np.clip(np.rint(f + 1), 0, 5).astype(int)][(d > 3) & (d < 8)]; return a


# ------------------------------------------------------------ building helpers
def at(m, x, y, z, yaw=0, s=1):
    """Local-frame box function: origin (x,y,z), yaw turns local +z towards +x, uniform scale."""
    o = np.array([x, y, z], float)

    def b(x0, y0, z0, x1, y1, z1, mat, rot=(), **k):
        m.box(*(np.array([x0, y0, z0]) * s + o), *(np.array([x1, y1, z1]) * s + o), mat, rot=[(a, d, np.array(p) * s + o) for a, d, p in rot] + ([('y', yaw, o)] if yaw else []), **k)
    b.sub = lambda x, y, z, w=0, k=1: at(m, *(o + np.array([x * math.cos(math.radians(yaw)) + z * math.sin(math.radians(yaw)), y, z * math.cos(math.radians(yaw)) - x * math.sin(math.radians(yaw))]) * s), yaw + w, s * k)
    return b


def ball(b, x, y, z, rx, ry, rz, mat, **k): b(x - rx * .85, y - ry * .85, z - rz * .85, x + rx * .85, y + ry * .85, z + rz * .85, mat, **k)     # round things are cubes here


def cyl(b, x, z, r, y0, y1, mat, **k): b(x - r * .9, y0, z - r * .9, x + r * .9, y1, z + r * .9, mat, **k)


def lantern(b, x, y, z, top, mat='!amber'):
    b(x - .4, y + 10, z - .4, x + .4, top, z + .4, 'char'); b(x - 3.5, y + 8, z - 3.5, x + 3.5, y + 9.4, z + 3.5, 'char'); b(x - 2, y + 9.4, z - 2, x + 2, y + 10.6, z + 2, 'char'); b(x - 3.5, y - 1.2, z - 3.5, x + 3.5, y, z + 3.5, 'char'); b(x - 2.4, y, z - 2.4, x + 2.4, y + 8, z + 2.4, mat)
    for i in (-1, 1):
        for j in (-1, 1): b(x + i * 2.2, y, z + j * 2.2, x + i * 3.2, y + 8, z + j * 3.2, 'char')


def candle(b, x, y, z, h=5):
    b(x - 1, y, z - 1, x + 1, y + h, z + 1, 'cream@.6'); b(x - 1.3, y + h - 2, z - .4, x - .8, y + h, z + .5, 'cream@1'); b(x - .6, y + h + .5, z - .6, x + .6, y + h + 2.2, z + .6, '!fire@2'); b(x - .2, y + h, z - .2, x + .2, y + h + 3, z + .2, '!fire@3')


def jar(b, x, y, z, s=1):
    b(x - 2.5 * s, y, z - 2.5 * s, x + 2.5 * s, y + 5.5 * s, z + 2.5 * s, 'amber'); b(x - 2.8 * s, y + 5 * s, z - 2.8 * s, x + 2.8 * s, y + 6 * s, z + 2.8 * s, 'amber@1'); b(x - 2.9 * s, y + 6 * s, z - 2.9 * s, x + 2.9 * s, y + 7.2 * s, z + 2.9 * s, 'logc'); b(x - 1.7 * s, y + 1.2 * s, z + 2.5 * s, x + 1.7 * s, y + 4 * s, z + 2.7 * s, 'cream@1')


def picture(b, x, y, w, h, img, wood='logc@-.5', z=0):
    b(x - 1.5, y - 1.5, z, x + w + 1.5, y + h + 1.5, z + 1, wood); b(x, y, z + 1, x + w, y + h, z + 1.2, wood, faces={'f': img})


def window(b, x, y, w, h, img, wood, cols=2, rows=2, z=0):
    b(x - 4, y - 4, z, x + w + 4, y + h + 4, z + 1, wood, faces={'f': wood}); b(x, y, z + 1, x + w, y + h, z + 1.3, wood, faces={'f': img})
    for a in (x - 4, x + w): b(a, y - 4, z, a + 4, y + h + 4, z + 4, wood)
    for c in (y - 4, y + h): b(x - 5, c, z, x + w + 5, c + 4, z + 4.6, wood)
    for i in range(1, cols): q = x + w * i / cols; b(q - .9, y, z + 1, q + .9, y + h, z + 3, wood)
    for i in range(1, rows): q = y + h * i / rows; b(x, q - .9, z + 1, x + w, q + .9, z + 2.8, wood)
    b(x - 6, y - 5.5, z, x + w + 6, y - 3.5, z + 8, wood + '@.6' if '@' not in wood else wood)


def books(b, x0, x1, y, z, hmax, r, ramps, depth=7):
    x = x0
    while x < x1 - 2:
        w = min(float(r.choice([2, 3])), x1 - x)
        if r.random() > .06: b(x, y, z, x + w, y + int(hmax) - r.integers(1, 3), z + depth, str(r.choice(ramps)) + '.spine', skip='bk')
        x += w


def bookshelf(b, w, h, d, n, wood, r, ramps, crown=True):
    """Bookcase: local x -w/2..w/2, y 0..h, back at z=0, n shelves of books."""
    b(-w / 2, 0, 0, w / 2, h, 1, wood + '@-1.3'); step = (h - 3) / n
    for s in (-1, 1): b(s * w / 2, 0, 0, s * (w / 2 - 2.5), h, d + 1, wood)
    for i in range(n + 1): b(-w / 2 + 2.5, i * step, 1, w / 2 - 2.5, i * step + 2, d + .4, wood)
    for i in range(n): books(b, -w / 2 + 3, w / 2 - 3, i * step + 2, 1.2, step - 3, r, ramps, d - 2)
    if crown: b(-w / 2 - 1.5, h, -.5, w / 2 + 1.5, h + 3, d + 2.5, wood + '@.5'); b(-w / 2 - 1, -.1, 0, w / 2 + 1, 2, d + 2, wood)


def bear(b, fur='bear', hat=None, scarf=None):
    """Sitting plush bear facing local +z, about 10 wide and 20 high."""
    b(-4.5, 0, -3.5, 4.5, 9, 3.5, fur + '.fur'); b(-3, 1.5, 3.5, 3, 7.5, 4, 'cream')
    b(-5, 9, -4, 5, 18, 4, fur + '.fur'); b(-2.6, 9.6, 4, 2.6, 13.4, 5.4, 'cream@.4'); b(-1.2, 12, 5.4, 1.2, 13.6, 6, 'char@-1'); b(-.3, 10.4, 5.4, .3, 12, 5.5, 'char@-1')
    for s in (-1, 1):
        b(s * 3.6, 13.6, 4, s * 2.2, 15.4, 4.3, 'char@-2'); b(s * 2.7, 14.7, 4.3, s * 2.3, 15.2, 4.4, 'white@1')
        b(s * 5.6, 16.4, -1.4, s * 2.6, 20, 1.2, fur + '.fur'); b(s * 4.8, 17, 1.2, s * 3.2, 19.2, 1.5, 'cream')
        b(s * 4.5, 3.5, -1.5, s * 7, 9, 1.8, fur + '.fur', rot=[('z', s * 18, (s * 4.5, 9, 0))]); b(s * 1, 0, 2, s * 4.8, 3.6, 8, fur + '.fur', rot=[('y', s * 14, (s * 3, 0, 2))]); b(s * 1.8, .6, 8, s * 4, 3, 8.3, 'cream', rot=[('y', s * 14, (s * 3, 0, 2))])
    if scarf: b(-4.8, 8.2, -3.9, 4.8, 10, 4.2, scarf); b(1.4, 4, 4, 3.6, 9, 4.8, scarf)
    if hat == 'wizard':
        b(-7, 18, -6, 7, 19, 6, 'violet@-1.6')
        for i in range(5): b(-4.2 + i * .9, 19 + i * 3, -4 + i * .85, 4.2 - i * .75, 22 + i * 3, 4 - i * .85, 'violet.stars@-1.8' if i < 2 else 'violet@-1.8')
        b(-4.4, 19, -4.2, 4.4, 20.4, 4.2, 'gold@.6')


def plant(b, x, y, z, s=1, pot='copper'):
    c = b.sub(x, y, z, 0, s); c(-3.5, 0, -3.5, 3.5, 6, 3.5, pot); c(-4, 5, -4, 4, 7, 4, pot + '@.6'); c(-3.2, 6.8, -3.2, 3.2, 7.1, 3.2, 'bark')
    for i in range(7):
        q = c.sub(0, 7, 0, i * 51); t = 18 + (i % 3) * 14; q(-.4, 0, 0, .4, 9, .8, 'leaf@-.5', rot=[('x', t, (0, 0, 0))]); q(-2, 7, -.2, 2, 14, .8, 'leaf.leaf', rot=[('x', t, (0, 0, 0))]); q(-1.2, 14, 0, 1.2, 16, .7, 'leaf.leaf@.6', rot=[('x', t, (0, 0, 0))])


def rope(m, p, q, sag, th, mat, n=8, bulbs=(), bulb=1.6):
    """Sagging rope p->q out of n straight boxes; bulbs = glow materials hung at the joints."""
    p, q = np.array(p, float), np.array(q, float); pts = [p + (q - p) * t + np.array([0, -4 * sag * t * (1 - t), 0]) for t in np.linspace(0, 1, n + 1)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        d = b - a; l = float(np.linalg.norm(d)); yaw = math.degrees(math.atan2(d[0], d[2])); pitch = -math.degrees(math.asin(d[1] / l))
        m.box(a[0] - th / 2, a[1] - th / 2, a[2], a[0] + th / 2, a[1] + th / 2, a[2] + l, mat, rot=[('x', pitch, a), ('y', yaw, a)])
        if bulbs and i: u = bulb; m.box(a[0] - u / 2, a[1] - u * 1.5, a[2] - u / 2, a[0] + u / 2, a[1] - .3, a[2] + u / 2, bulbs[i % len(bulbs)])


def floor(m, X, Z0, mat, size=32, z1=62, var=4):
    for x in range(-X, X, size):
        for z in range(Z0, z1, size): m.box(x, G - 1, z, min(x + size, X), G, min(z + size, z1), mat, skip='fklrb', var=var)


def walls(m, X, Z0): return at(m, 0, 0, Z0), at(m, -X, 0, 0, 90), at(m, X, 0, 0, -90)     # back, left, right: local z points into the room


def front(m, X, mat, post, img, z=62, door='plank.planks', trim=None):
    """Wall behind the desk, seen by the over-the-shoulder camera: 48 px panels, a window and a door. Only its inner faces exist, so a camera beyond it looks through."""
    b = at(m, 0, 0, z, 180); c = lambda *a, **k: b(*a, **{'skip': 'k', **k})
    for x in range(-X, X, 48):
        for y in (G, 42): b(x, y, -1, min(x + 48, X), y + 48, 0, mat, skip='kltrb', var=2)
        c(x - 3, G, 0, x + 3, 90, 3, post)
    c(-X, G, 0, X, G + 4, 1.5, post); c(-X, 56, 0, X, 62, 3, post)
    p, trim = 96 - X, trim or post; window(c, p + 9, 14, 30, 34, img, trim, 2, 2)
    d = lambda x0, y0, z0, x1, *a: c(p - 35 + x0, y0, z0, p - 35 + x1, *a)
    d(-3, G, 0, 25, 35, 1.5, trim); d(0, G, 1.5, 22, 32, 2.5, door); d(18, 11, 2.5, 20, 14, 4, 'gold')          # door
    for x in (2, 12): d(x, 18, 2.5, x + 8, 28, 2.8, trim)
    return c


def rug(m, cx, cz, rad, rings, y=G):
    for i, (f, mat) in enumerate(rings): m.box(cx - rad * f, y, cz - rad * f * .7, cx + rad * f, y + .2 + i * .15, cz + rad * f * .7, mat, skip='b')


# ---- props. All take b = a local-frame box function from at(...): origin on the floor/shelf/wall, facing local +z.
def mug(b, mat='white.mug', drink='maroon@-2'):
    b(-1.7, 0, -1.7, 1.7, 3.8, 1.7, mat); b(-1.2, 3.4, -1.2, 1.2, 3.85, 1.2, drink); b(1.7, .8, -.5, 2.8, 1.4, .5, mat); b(1.7, 2.6, -.5, 2.8, 3.2, .5, mat); b(2.3, 1.4, -.5, 2.8, 2.6, .5, mat)


def kettle(b, mat='copper'):
    ball(b, 0, 3.6, 0, 4.4, 3.8, 4.4, mat); b(-2.6, 7, -2.6, 2.6, 7.8, 2.6, mat + '@.8'); b(-.7, 7.8, -.7, .7, 9, .7, 'char'); b(4, 4, -.8, 6.8, 5.4, .8, mat, rot=[('z', 38, (4, 4, 0))]); b(-3.4, 10, -.6, 3.4, 11, .6, 'char')
    for s in (-1, 1): b(s * 3.4, 6, -.6, s * 2.6, 11, .6, 'char')


def floor_lamp(b, h=34, shade='!amber', pole='char'):
    b(-4, 0, -4, 4, 1.4, 4, pole); b(-.7, 1.4, -.7, .7, h, .7, pole)
    for i, w in enumerate((6, 5.2, 4.4)): b(-w, h - 2 + i * 3, -w, w, h + 1 + i * 3, w, shade + f'@{.3 * i - .3:.1f}')
    b(-6.3, h - 2.6, -6.3, 6.3, h - 1.6, 6.3, 'rope')


def antlers(b):
    b(-5, -6, 0, 5, 6, 1.4, 'board@-.8'); b(-3.6, -8, 0, 3.6, -6, 1.4, 'board@-.8'); b(-2, -2, 1.4, 2, 3, 3.4, 'cream')
    for s in (-1, 1):
        b(s * 1, 1, 2, s * 2.6, 10, 3.6, 'cream.bark', rot=[('z', -s * 52, (s * 1, 1, 2))])
        for x, h in ((4.4, 6), (7, 8), (9, 6.5)): b(s * x, 3.6 + (x - 4) * .6, 2.2, s * (x + 1.4), 3.6 + h + (x - 4) * .6, 3.6, 'cream.bark', rot=[('z', -s * 10, (s * x, 4, 2))])


def wreath(b, r=7):
    for i in range(12): a = i * 30; b(-2.2, r - 1.8, 0, 2.2, r + 1.8, 2.4 + i % 2 * .4, 'leaf.leaf@-.4', rot=[('z', a, (0, 0, 0))]); (b(-.7, r - .7, 2, .7, r + .7, 3.4, 'red@1', rot=[('z', a + 12, (0, 0, 0))]) if i % 2 else None)
    for s in (-1, 1): b(0, -r - 2, 2, s * 4, -r + 1, 3.8, 'red', rot=[('z', s * 14, (0, -r, 0))]); b(s * .4, -r - 6, 2.4, s * 2, -r - 1, 3, 'red@-.4', rot=[('z', s * 12, (0, -r, 0))])


def stocking(b, mat='red'):
    b(-1.8, -8, 0, 1.8, 0, 2, mat + '.fur'); b(-1.8, -10.4, 0, 4, -7, 2, mat + '.fur'); b(-2.2, -2, -.2, 2.2, .4, 2.3, 'cream@1')


def log_basket(b):
    b(-7, 0, -5, 7, 8, 5, 'rope.weave@-.5'); b(-7.4, 7, -5.4, 7.4, 8.6, 5.4, 'rope.weave@.3')
    for x, y in ((-4.6, 6), (0, 6.6), (4.4, 6), (-2.2, 9.6), (2.4, 9.8)): b(x - 2.1, y, -6, x + 2.1, y + 4, 7, 'bark.bark', faces={'f': 'plank.ring'})


def stump_axe(b):
    cyl(b, 0, 0, 7.5, 0, 10, 'bark.bark', faces={'t': 'plank.ring'}); b(-.8, 9, -1, .8, 24, 1, 'plank', rot=[('z', -32, (0, 10, 0))]); b(-1, 9, -1.4, 5, 14, 1.4, 'steel@1', rot=[('z', -32, (0, 10, 0))]); b(5, 8.4, -1, 6, 14.6, 1, 'white@1', rot=[('z', -32, (0, 10, 0))])


def boots(b, mat='copper'):
    for s in (-1, 1): c = b.sub(s * 3.2, 0, 0, s * 12); c(-2, 1, -2.4, 2, 9, 2, mat + '@-.4'); c(-2, 1, -2.4, 2, 4, 6, mat + '@-.4'); c(-2.3, 0, -2.8, 2.3, 1.2, 6.4, 'char'); c(-2.4, 7.8, -2.8, 2.4, 10, 2.4, 'cream.fur'); [c(-1, 4 + k * 1.4, 2, 1, 4.6 + k * 1.4, 2.3, 'gold@1') for k in range(3)]


def skis(b, mat='red'):
    for s in (-1, 1): b(s * 1.2, 0, 0, s * 4, 50, 1, mat + '.stripes', rot=[('z', -s * 4, (0, 20, 0)), ('x', -8, (0, 0, 0))]); b(s * 1.2, 49, 0, s * 4, 54, 1, mat, rot=[('z', -s * 4, (0, 20, 0)), ('x', -8, (0, 0, 0)), ]); b(s * 6, 0, 0, s * 6.6, 42, .6, 'char', rot=[('z', -s * 2, (0, 0, 0)), ('x', -8, (0, 0, 0))]); b(s * 5, 2.6, -1, s * 7.6, 3.2, 2, 'char')


def pumpkin(b, s=1, mat='orange'):
    for x in (-3, 0, 3): b(x * s - 2 * s, 0, -4 * s + abs(x) * .2, (x + 2) * s, (6.4 - abs(x) * .25) * s, 4 * s - abs(x) * .2, mat + ('@.3' if x else '@.8'))
    b(-.7 * s, 6 * s, -.7 * s, .7 * s, 8 * s, .7 * s, 'olive@-1')


def knit_basket(b):
    b(-5, 0, -5, 5, 5, 5, 'rope.weave'); [ball(b, x, 6, z, 2.8, 2.8, 2.8, m + '.weave') for x, z, m in ((-2, 1, 'red'), (2, 1.6, 'teal'), (.4, -2, 'cream'))]; b(-1, 5, 0, -.4, 14, .6, 'plank', rot=[('z', 22, (0, 6, 0))]); b(1, 5, 0, 1.6, 14, .6, 'plank', rot=[('z', -22, (0, 6, 0))])


def guitar(b, mat='copper'):
    c = [('x', -10, (0, 0, 0))]
    b(-5, 0, -1.4, 5, 7, 1.4, mat, rot=c); b(-4, 7, -1.4, 4, 10, 1.4, mat, rot=c); b(-4.4, 10, -1.4, 4.4, 14, 1.4, mat + '@.3', rot=c); b(-1.6, 7, 1.4, 1.6, 10, 1.6, 'char@-1', rot=c); b(-2.4, 2.6, 1.4, 2.4, 3.6, 2, 'char', rot=c); b(-.9, 10, .4, .9, 27, 2, 'logc@-1', rot=c); b(-1.6, 27, 0, 1.6, 32, 1.8, 'logc@-.4', rot=c); b(-.3, 3, 2, .3, 28, 2.2, 'white@1', rot=c)
    for y in (28, 30): b(-2.4, y, .4, 2.4, y + 1, 1.4, 'gold@1', rot=c)


def speaker(b, glow='!cyan', h=12):
    b(-3.4, 0, -3, 3.4, h, 3, 'char'); b(-2.4, .8, 3, 2.4, 5.6, 3.3, glow); b(-1.7, 1.5, 3.3, 1.7, 4.9, 3.5, 'char@-1'); b(-1.6, 7, 3, 1.6, 10, 3.3, glow); b(-1, 7.6, 3.3, 1, 9.4, 3.5, 'char@-1')


def headset(b, glow='!pink'):
    b(-2.6, 0, -2.6, 2.6, 1, 2.6, 'char'); b(-.6, 1, -.6, .6, 11, .6, 'char@1'); b(-4, 10.6, -1, 4, 12, 1, 'char')
    for s in (-1, 1): b(s * 3.6, 5, -1.8, s * 5.2, 10.8, 1.8, 'char@.5'); b(s * 5.2, 6, -1, s * 5.6, 9, 1, glow)


def can(b, mat='red'): b(-1.2, 0, -1.2, 1.2, 4.4, 1.2, mat); b(-1, 4.4, -1, 1, 4.8, 1, 'white'); b(-1.25, 1.6, -1.25, 1.25, 2.8, 1.25, 'white')


def light_bar(b, h=34, glow='!violet'): b(-3, 0, -3, 3, 1.2, 3, 'char'); b(-1.2, 1.2, -1.2, 1.2, h + 1, .6, 'char'); b(-.8, 2, .6, .8, h, 1.2, glow)


def skateboard(b, mat='cyan'):
    b(-4, 1.8, -9, 4, 2.8, 9, 'char', faces={'b': mat + '.stripes'}); b(-4, 2, 8.6, 4, 3, 13, mat, rot=[('x', -20, (0, 2, 9))]); b(-4, 2, -8.6, 4, 3, -13, mat, rot=[('x', 20, (0, 2, -9))]); b(-4.1, 1.6, -9, 4.1, 2, 9, mat)
    for z in (-6, 6): [b(s * 2.4, 0, z - 1, s * 4.2, 2, z + 1, 'bubble') for s in (-1, 1)]


def backpack(b, mat='teal'):
    b(-6, 0, -4, 6, 14, 3, mat + '.fur'); b(-5, 14, -3.4, 5, 16, 2.4, mat); b(-4.6, 1, 3, 4.6, 7.4, 5, mat + '@.6'); b(-4.6, 6.4, 5, 4.6, 7.4, 5.3, 'gold@.6'); b(-1.6, 15.6, -1, 1.6, 18, 0, 'char'); [b(s * 4.8, 1, -5.2, s * 3.2, 13, -4, 'char') for s in (-1, 1)]; c = b.sub(0, 8, 3.2); c(-2.2, 0, 0, 2.2, 4, .4, 'bear@.6'); c(-2.6, 3.4, 0, -1.2, 5, .4, 'bear'); c(1.2, 3.4, 0, 2.6, 5, .4, 'bear'); c(-1, .4, .4, 1, 1.8, .6, 'cream')


def pizza(b): b(-7, 0, -7, 7, 1.2, 7, 'cream'); b(-7, 1.2, -7, 7, 14, -6, 'cream', rot=[('x', -20, (0, 1, -7))]); cyl(b, 0, 0, 6, 1, 2, 'orange'); cyl(b, 0, 0, 5, 1.2, 2.2, 'sunf'); [b(x, 2, z, x + 1.8, 2.5, z + 1.8, 'red') for x, z in ((-3, -2), (1, 1), (-2, 2.4), (2, -3))]


def hourglass(b):
    for y in (0, 10): b(-3.2, y, -3.2, 3.2, y + 1.2, 3.2, 'gold')
    for s in (-1, 1): [b(s * 2.8, 1, q * 2.8, s * 2, 10, q * 2, 'gold@.4') for q in (-1, 1)]
    b(-2, 1.2, -2, 2, 3.6, 2, 'sunf'); b(-2, 3.6, -2, 2, 4.6, 2, 'white'); b(-.7, 4.4, -.7, .7, 7, .7, 'white'); b(-2, 6.6, -2, 2, 8, 2, 'sunf'); b(-2, 8, -2, 2, 10, 2, 'white')


def globe(b):
    b(-1, 0, -1, 1, 18, 1, 'logc'); cyl(b, 0, 0, 5.4, 0, 1.6, 'logc'); ball(b, 0, 25, 0, 7, 7, 7, 'rug.leaf')
    for x, y, z, w, h in ((-3, 26, 6.6, 4, 3), (1, 22, 6.6, 3, 4), (-6.9, 23, 0, .6, 4), (2, 29, 4.6, 3, 2)): b(x, y, z - .5, x + w, y + h, z + .5, 'leaf')
    b(-8.6, 24.2, -1, 8.6, 25.8, 1, 'gold', rot=[('z', 24, (0, 25, 0))]); [b(s * 7.4, 18, -.8, s * 8.8, 32, .8, 'gold@-.4') for s in (-1, 1)]; b(-8.8, 17, -.8, 8.8, 18.4, .8, 'gold@-.4')


def openbook(b, cover='maroon', pages='!sunf@1.2', rot=()):
    for q in (-1, 1): r = [('z', q * 16, (0, 0, 0)), ('x', 38, (0, 0, 0)), *rot]; b(0, -1, -4.5, q * 6.6, -.2, 4.5, cover, rot=r); b(0, -.2, -4, q * 6, .9, 4, 'cream@1', faces={'t': pages}, rot=r)


def lectern(b): b(-5, 0, -5, 5, 1.6, 5, 'logc'); b(-1.4, 1.6, -1.4, 1.4, 22, 1.4, 'logc'); b(-7, 22, -4.4, 7, 23.4, 4.4, 'logc@.4', rot=[('x', 34, (0, 22, 0))]); openbook(b.sub(0, 25, 0), 'teal', 'cream@1')


def book_stack(b, r, n=5, ramps=('red', 'teal', 'blue', 'purple', 'olive', 'maroon', 'gold')):
    for i in range(n): w = 6 - i * .35; b(-w, i * 2.6, -w * .75, w, i * 2.6 + 2.5, w * .75, str(r.choice(ramps)) + '.spine', rot=[('y', float(r.integers(-22, 22)), (0, 0, 0))])


def owl(b, mat='copper'):
    b(-3.4, 0, -2.6, 3.4, 8, 2.6, mat + '.fur'); b(-2, 1, 2.6, 2, 6, 3, 'cream.fur'); b(-3.8, 7, -3, 3.8, 13, 3, mat + '.fur')
    for s in (-1, 1): b(s * .4, 8.4, 3, s * 3.2, 11.4, 3.4, 'cream@1'); b(s * 1, 9, 3.4, s * 2.6, 10.8, 3.7, 'sunf@1'); b(s * 1.4, 9.4, 3.7, s * 2.2, 10.4, 3.8, 'char@-2'); b(s * 3.8, 12.6, -1, s * 2, 15, 1, mat); b(s * 3.4, 1, -2, s * 4.4, 7.4, 2, mat + '@-.8'); b(s * .6, -.8, .6, s * 2.2, 0, 3, 'orange')
    b(-.6, 7.6, 3, .6, 9, 4.2, 'orange@.6')


def chest(b, gold=True):
    b(-9, 0, -6, 9, 8, 6, 'board.crate@-.4'); [b(x, 0, -6.3, x + 2, 8.3, 6.3, 'gold@-.5') for x in (-8, 6)]
    if gold: b(-8, 7, -5, 8, 9, 5, '!sunf.swirl@-.6'); [b(x, 8.6, z, x + 2, 10.2, z + 2, 'gold@1') for x, z in ((-5, 2), (-1, 0), (3, 2), (1, 3.4))]
    b(-9, 8, -7, 9, 14, -5, 'board.crate@-.2', rot=[('x', -24, (0, 8, -6))]); b(-9, 13, -7, 9, 14.4, -2, 'gold@-.5', rot=[('x', -24, (0, 8, -6))]); b(-1.4, 4, 6, 1.4, 7, 6.8, 'gold@1')


def crystals(b, glow='!violet'):
    for x, z, h, w, t in ((0, 0, 15, 2.6, 4), (4, 2, 9, 2, -20), (-4, 1, 10, 2, 22), (1, 5, 6, 1.6, -8), (-2, 4, 5, 1.4, 14)): b(x - w, 0, z - w, x + w, h, z + w, glow, rot=[('z', t, (x, 0, z)), ('y', 30, (x, 0, z))]); b(x - w * .55, h, z - w * .55, x + w * .55, h + w, z + w * .55, glow + '@1', rot=[('z', t, (x, 0, z)), ('y', 30, (x, 0, z))])
    b(-6, 0, -4, 6, 1.6, 6, 'stone.stone@-.8')


def jug(b, mat='copper', s=1): c = b.sub(0, 0, 0, 0, s); ball(c, 0, 4, 0, 4, 4, 4, mat); c(-1.4, 7, -1.4, 1.4, 10, 1.4, mat); c(-2, 10, -2, 2, 11, 2, mat + '@.6'); c(1.4, 5, -.6, 4.8, 9.6, .6, mat + '@-.4'); c(-2.8, 3, 3.2, 2.8, 4.4, 3.4, 'cream')


def drape(b, x, y0, y1, w, s, mat):
    """Curtain gathered to one side: x = outer edge, s = +1 opens right / -1 opens left."""
    for k in range(4): b(x + s * k * w, y0 + max(0, k - 1) * 8, k % 2, x + s * (k + 1) * w, y1, 2 + k % 2, mat + ('@-.6' if k % 2 else ''))
    b(x - s * .5, (y0 + y1) / 2 - 6, -.5, x + s * w * 2.2, (y0 + y1) / 2 - 4, 4, 'gold')


def birdhouse(b, mat='red'): b(-4, 0, -4, 4, 8, 4, 'plank.planks'); b(-5, 8, -5, 5, 9.6, 5, mat); b(-3.4, 9.6, -5, 3.4, 11.2, 5, mat + '@.3'); b(-1.6, 11.2, -5, 1.6, 12.6, 5, mat + '@.7'); b(-1.3, 3.4, 4, 1.3, 6, 4.2, 'char@-2'); b(-.4, 1.8, 4, .4, 2.6, 6.4, 'logc')


def bird(b, mat='blue'): b(-1.8, 0, -2.4, 1.8, 3.4, 2, mat); b(-1.6, 2.6, .4, 1.6, 5.4, 3, mat + '@.4'); b(-.5, 3.4, 3, .5, 4.2, 4.2, 'orange@.6'); b(-1, 1.6, -5, 1, 2.6, -2.4, mat + '@-.6'); b(-1.2, .4, 2, 1.2, 2.4, 2.3, 'cream'); [b(s * 1.6, 3.8, 1.6, s * 1.75, 4.6, 2.4, 'char@-2') for s in (-1, 1)]


def bunting(m, p, q, sag=6, n=9, mats=('red', 'sunf', 'teal', 'cream', 'bubble')):
    rope(m, p, q, sag, .5, 'rope', n); p, q = np.array(p, float), np.array(q, float); yaw = math.degrees(math.atan2(q[0] - p[0], q[2] - p[2])) - 90
    for i in range(n):
        t = (i + .5) / n; o = p + (q - p) * t + np.array([0, -4 * sag * t * (1 - t), 0]); c = at(m, *o, yaw); mt = mats[i % len(mats)]
        for k, w in enumerate((2.4, 1.6, .8)): c(-w, -2 - k * 1.7, -.2, w, -.2 - k * 1.7, .2, mt)


def flowerbox(b, r, w=20, mats=('bubble@.6', 'sunf', 'red@.6', 'white', 'violet')):
    b(-w / 2, 0, -3, w / 2, 5, 3, 'copper.planks'); b(-w / 2 + .6, 4.6, -2.4, w / 2 - .6, 5.2, 2.4, 'bark'); x = -w / 2 + 2
    while x < w / 2 - 1: h = float(r.integers(3, 7)); z = float(r.uniform(-1.4, 1.4)); b(x - .4, 5, z - .4, x + .4, 5 + h, z + .4, 'leaf@-.4'); b(x - 1.6, 4 + h * .5, z - .8, x + 1.6, 5 + h * .6, z + .8, 'leaf.leaf'); b(x - 1.4, 5 + h, z - 1.4, x + 1.4, 7 + h, z + 1.4, str(r.choice(mats))); b(x - .5, 5.5 + h, z + 1.4, x + .5, 6.5 + h, z + 1.7, 'sunf@1'); x += 3


def picnic(b):
    b(-7, 0, -5, 7, 8, 5, 'rope.weave@-.3'); b(-7.4, 7.4, -5.4, 7.4, 9, 0, 'rope.weave@.4'); b(-5, 8, -1, 8.4, 9.4, 5.6, 'red.plaid'); b(5, 3, 5, 8.4, 9, 5.6, 'red.plaid'); [b(s * 6.6, 8, -.8, s * 5.4, 15, .8, 'rope@-.4') for s in (-1, 1)]; b(-6.6, 15, -.8, 6.6, 16.4, .8, 'rope@-.4')


def tea_stump(b): cyl(b, 0, 0, 9, 0, 9, 'bark.bark', faces={'t': 'plank.ring'}); c = b.sub(-2, 9, -1, 0, .9); kettle(c, 'mint'); mug(b.sub(5, 9, 3, 20, .9), 'mint', 'amber@-1'); mug(b.sub(-3, 9, 6, -20, .8), 'mint', 'amber@-1')


def butterfly(b, mat='!pink'): b(-.3, 0, -1.4, .3, .6, 1.4, 'char'); [(b(0, .2, -1.6, s * 2.6, .5, .4, mat, rot=[('z', s * 38, (0, 0, 0))]), b(0, .2, .4, s * 1.8, .5, 1.8, mat, rot=[('z', s * 38, (0, 0, 0))])) for s in (-1, 1)]


def ukulele(b): guitar(b.sub(0, 0, 0, 0, .75), 'board')


def gift(b, mat='teal', rib='gold@1'): b(-4, 0, -4, 4, 6, 4, mat); b(-.8, 0, -4.2, .8, 6.2, 4.2, rib); b(-4.2, 0, -.8, 4.2, 6.2, .8, rib); [b(0, 6.2, -.8, s * 2.6, 8, .8, rib, rot=[('z', s * 16, (0, 6, 0))]) for s in (-1, 1)]


if __name__ == '__main__':
    import rooms
    for f in (room, *rooms.ROOMS): f().save()
