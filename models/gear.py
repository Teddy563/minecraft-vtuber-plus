"""Desk gear to pick from: chairs, keyboards, mice, mouse pads, monitors, desk items -> models/gear/<kind>_<id>.glb
Run: python models/gear.py    Uses the painter and box builder of build.py (same coordinates)."""
import numpy as np
import build
from build import Model, R, C, image

build.OUT = build.OUT / 'gear'
build.OUT.mkdir(exist_ok=True)


# ---------------------------------------------------------------- what the monitors show
@image
def img_mcview(w, h, r):                 # standing in a plains biome
    y, x = np.indices((h, w)); a = np.linspace(C('6f9fff'), C('bcd6ff'), h)[:, None].repeat(w, 1)
    a[2:6, w - 9:w - 5] = C('fffbd0')
    for cx, cy, l in ((3, 3, 9), (w // 2 - 2, 6, 8)): a[cy:cy + 2, cx:cx + l] = 255
    top = np.array([.56, .56, .48, .48, .62, .62, .62, .52, .52, .66, .66, .58, .58])[np.arange(w) // 4 % 13] * h
    n = r.integers(0, 3, (h, w)); t = np.rint(top).astype(int)[None]
    for m, cols in ((y >= t, ('5d9c3a', '68ab42', '73b84b')), (y >= t + 2, ('7a5638', '866043', '936c4c')), (y >= int(h * .78), ('5d9c3a', '68ab42', '73b84b'))): a[m] = np.array([C(c) for c in cols])[n][m]
    k = w // 2 + 6; g = int(h * .6); a[g - 7:g + 1, k:k + 2] = C('6b4f2c'); a[g - 11:g - 5, k - 3:k + 5] = np.array([C('3f7a26'), C('357020'), C('4a8a2e')])[n[g - 11:g - 5, k - 3:k + 5]]
    a[h // 2 - 1:h // 2 + 2, w // 2 - 4] = a[h // 2, w // 2 - 5:w // 2 - 2] = 245           # crosshair
    q = w // 2 - 14; a[h - 4:h - 1, q:q + 28] = C('3b3b3b'); a[h - 3:h - 2, q + 1:q + 27] = C('8b8b8b'); a[h - 4:h - 1, q:q + 28:3] = C('3b3b3b')     # hotbar, hearts, food
    for i, c in ((1, '4ad8d0'), (4, 'b87a3a'), (7, 'd03030'), (10, '7d7d7d')): a[h - 3, q + i:q + i + 2] = C(c)
    a[h - 6, q:q + 10:2] = C('e02020'); a[h - 6, q + 18:q + 28:2] = C('b8763a'); return a


@image
def img_chatview(w, h, r):               # stream chat
    a = np.full((h, w, 3), 1.) * C('18181b'); a[:3] = C('2a2a30'); a[1, 2:9] = C('b48cff'); a[1, w - 4:w - 2] = C('e03a3a')
    for i, y in enumerate(range(5, h - 5, 3)):
        l = 4 + i * 2 % 5; a[y, 2:2 + l] = C(('ff7ab0', '5ad8ff', 'ffcf4a', '74e08a')[i % 4]); a[y, 4 + l:min(6 + l + int(r.integers(6, w - 12)), w - 3)] = C('d6d6de')
    a[h - 4:h - 1, 2:w - 2] = C('35353d'); return a


def save(name, make, **swap):            # swap: paint with other colour ramps, e.g. blue='red'
    old = dict(R); R.update({k: old[v] for k, v in swap.items()})
    m = make(); m.name = name
    for i, q in enumerate(m.quads):
        if q[0] not in m.pos: m.quads[i] = (name,) + q[1:]
    m.save(); R.clear(); R.update(old)


# ---------------------------------------------------------------- chairs (seat top y 10, see build.chair)
def star(B, trim='steel'):
    for x, z in ((1, 0), (0, 1)):                                                              # a plain cross on four wheels
        B(-9 * x - z, -4, -9 * z - x, 9 * x + z, -2, 9 * z + x, 'char@1')
        for q in (-1, 1): B(q * 9 * x - 1, -6, q * 9 * z - 1, q * 9 * x + 1, -2.9, q * 9 * z + 1, 'char')
    B(-2, -4, -2, 2, -1, 2, trim); B(-1, -1, -1, 1, 7, 1, 'steel')


def racing():                           # gaming chair out of wool and concrete
    m = Model('x'); B = m.box; star(B, 'blue')
    B(-7, 7, -5, 7, 9, 9, 'char'); B(-5, 9, -5, 5, 10, 8, 'char.quilt@.8'); B(-5, 8, 8, 5, 9, 10, 'blue.quilt')
    for s in (-1, 1):
        B(s * 5, 8, -5, s * 8, 11, 8, 'blue.quilt')
        B(s * 9, 8, -2, s * 11, 12, 1, 'char@1'); B(s * 8, 7, -2, s * 11, 8, 1, 'char@1'); B(s * 8.5, 12, -5, s * 11.5, 14, 5, 'char@.6')     # armrest
    m.xf = [('x', -10, np.array([0, 10, -3.]))]
    B(-5, 9, -6, 5, 25, -3, 'char.quilt@.8', faces={'k': 'char@.6'})
    for s in (-1, 1):
        B(s * 5, 9, -6, s * 7, 16, -2, 'blue.quilt'); B(s * 5, 16, -6, s * 10, 26, -2, 'char.quilt@.3'); B(s * 7, 18, -5.9, s * 9, 24, -1.5, 'blue.quilt')
        B(s * 2, 26, -6, s * 5, 30, -4, 'char@.6'); B(s * 5, 26, -6, s * 6, 31, -4, 'blue.quilt')
    B(-5, 30, -6, 5, 32, -4, 'char@.6')
    B(-4, 26, -4, 4, 30, -3, 'blue.quilt'); B(-4, 11, -3, 4, 15, -2.4, 'blue.quilt')       # pillows
    B(-2, 10, -6.5, 2, 24, -6, 'blue'); B(-2, 26, -5.6, 2, 30, -4.4, 'blue.quilt')                 # stripe down the back
    return m


def armchair():
    m = Model('x'); B = m.box
    for x in (-10, 7):
        for z in (-7, 5): B(x, -6, z, x + 3, 0, z + 3, 'dark')
    B(-10, 0, -7, 10, 6, 8, 'red.quilt'); B(-8, 6, -4, 8, 10, 9, 'red.quilt@.5')
    for s in (-1, 1): B(s * 8, 0, -7, s * 13, 14, 8, 'red.quilt')
    m.xf = [('x', -10, np.array([0, 10, -3.]))]
    B(-10, 8, -8, 10, 27, -3, 'red.quilt')
    B(-6, 10, -3, 6, 18, -2, 'cream.quilt')
    return m


def throne():
    m = Model('x'); B = m.box
    B(-11, -6, -9, 11, -4, 10, 'stone.brick'); B(-9, -4, -7, 9, 6, 8, 'dark.planks'); B(-8, 6, -4, 8, 10, 8, 'red.quilt', faces={'f': 'gold.panel'})
    for s in (-1, 1): B(s * 8, -4, -6, s * 12, 12, 8, 'dark.planks'); B(s * 8, 12, -6, s * 12, 14, 9, 'gold.panel')
    m.xf = [('x', -9, np.array([0, 10, -3.]))]
    B(-9, 8, -7, 9, 28, -4, 'dark.planks'); B(-6, 10, -4, 6, 26, -3, 'red.quilt'); B(-9, 28, -7, 9, 30, -3, 'gold.panel'); B(-3, 30, -7, 3, 33, -3, 'gold.panel'); B(-1, 31, -3, 1, 33, -2.5, 'red@1')
    for s in (-1, 1): B(s * 8, 8, -7.5, s * 10, 32, -3, 'gold.panel')
    return m


def office():
    m = Model('x'); B = m.box; star(B)
    B(-7, 7, -5, 7, 10, 9, 'steel.quilt')
    for s in (-1, 1): B(s * 8, 8, -2, s * 10, 12, 0, 'char@1'); B(s * 6, 7, -2, s * 10, 8, 0, 'char@1'); B(s * 8, 12, -4, s * 11, 14, 5, 'char@.6')
    m.xf = [('x', -10, np.array([0, 10, -3.]))]
    B(-1, 6, -6, 1, 14, -4, 'char@1'); B(-7, 12, -5, 7, 29, -3, 'steel.quilt', faces={'k': 'char@.6'})
    return m


# ---------------------------------------------------------------- desk, keyboards, mice, pads
def desk(top='plank.planks', leg='wood.bark'):
    m = Model('x'); B = m.box
    B(-22, 14, 5.5, 22, 15, 19, top); B(-20, 12, 16, 20, 14, 18, top); B(-22, 14, 5.4, 22, 15, 5.5, top + '@-.6', skip='flrtb')
    for s in (-1, 1):
        B(s * 21, -6, 15, s * 18, 14, 18, leg); B(s * 21, -6, 8, s * 18, 14, 11, leg); B(s * 20, 11, 11, s * 19, 14, 15, top)
    return m


ROWS = [(10.1, [1] * 10), (8.9, [1] * 10), (7.7, [1] * 10), (6.5, [1.5, 1.2, 4.6, 1.2, 1.5])]


def keyboard(case='char', cap='char@2', mod='blue', wasd='cyan', space='blue', top=('pink', 'amber', 'lime', 'cyan', 'blue'), pad=False):
    m = Model('x'); B = m.box
    keys = [(7, 14, ws, z) for z, ws in ROWS] + ([(12.4, 4.6, [1] * 3, z) for z, _ in ROWS] if pad else [])      # number pad on the character's left
    B(-7.2, 15, 6.3, 7.2, 15.4, 11.4, case)
    if pad: B(7.6, 15, 6.3, 12.6, 15.4, 11.4, case)
    for n, (x, w0, ws, z) in enumerate(keys):
        for ci, w in enumerate(ws):
            w *= w0 / sum(ws); x -= w
            mat = (mod if n == 4 or (n, ci) == (7, 0) else cap) if n > 3 else wasd if (n, ci) in ((1, 2), (2, 1), (2, 2), (2, 3)) else top[ci // 2] if n == 0 else space if w > 4 else mod if ci in (0, len(ws) - 1) else cap
            B(x + .12, 15.4, z, x + w - .12, 16.1, z + 1, mat, skip='b', d=2)
    return m


def mouse(body='char@1', wheel='cyan'):
    m = Model('x'); c = m.pos['mouse'] = (-10, 15.16, 9)
    M = lambda *a, **k: m.box(a[0] + c[0], a[1] + c[1], a[2] + c[2], a[3] + c[0], a[4] + c[1], a[5] + c[2], a[6], node='mouse', **k)
    M(-1.2, 0, -2, 1.2, 1, .4, body); M(-1.2, 0, .4, -.1, .8, 2, body); M(.1, 0, .4, 1.2, .8, 2, body); M(-.3, .2, .4, .3, 1.1, 1.4, wheel)
    return m, M


def bear_mouse():                        # a little bear: ears, nose, honey wheel
    m, M = mouse('fur', 'honey')
    for x in (-1.2, .5): M(x, 1, -2, x + .7, 1.5, -1.3, 'fur@1')
    M(-.4, .3, 2, .4, .8, 2.2, 'char')
    return m


def pad(mat='char.quilt@1', edge='blue', big=False):      # a carpet
    m = Model('x'); x = 8 if big else -7.4
    m.box(-14.6, 15, 5.9, x, 15.12, 14, mat)
    if edge: m.box(-14.8, 15, 5.8, x + .2, 15.06, 14.2, edge)
    return m


# ---------------------------------------------------------------- monitors at the far edge, screens towards the character (-Z)
def monitors(n=1, frame='char@.6', logo='lime'):
    m = Model('x'); hw = 11 if n == 1 else 8.5
    for s in (0,) if n == 1 else (1, -1):
        cx = s * 9; m.xf = [('y', s * 12, np.array([0, 0, 18.]))]
        B = lambda x0, y0, z0, x1, y1, z1, *a, **k: m.box(x0 + cx, y0, z0, x1 + cx, y1, z1, *a, **k)
        B(-hw, 17, 17.2, hw, 29, 18.6, frame)
        B(1 - hw, 18, 17, hw - 1, 28, 17.2, frame, faces={'k': '~chatview' if s < 0 else '~mcview'}, d=2)
        for y in (17, 28): B(-hw, y, 16.6, hw, y + 1, 17.2, frame)
        for x in (-hw, hw - 1): B(x, 18, 16.6, x + 1, 28, 17.2, frame)
        B(-5, 19, 18.6, 5, 27, 19.6, frame)                                             # back: vents, logo, stand
        for y in (20, 22): B(-3, y, 19.6, 3, y + 1, 19.65, 'char@-1')
        B(-1.5, 24, 19.6, 1.5, 26, 19.8, logo)
        B(-1.5, 15.5, 18, 1.5, 20, 19.2, 'steel'); B(-4, 15, 16.4, 4, 15.6, 19.2, 'steel')
    m.xf = []; c = m.pos['webcam'] = (0, 29, 17.8)
    W = lambda *a: m.box(a[0], a[1] + c[1], a[2] + c[2], a[3], a[4] + c[1], a[5] + c[2], a[6], node='webcam')
    W(-1, 0, -1, 1, .5, 1, 'char'); W(-1.5, .5, -1, 1.5, 2.5, 1, frame); W(-.5, 1, -1.4, .5, 2, -1, 'char@-2'); W(1, 2, -1.1, 1.3, 2.3, -1, '!red')
    return m


# ---------------------------------------------------------------- small things on the desk, character's left
def item(kind):
    m = Model('x'); x, z = 15.2, 8.6; B = lambda *a, **k: m.box(a[0] + x, a[1] + 15, a[2] + z, a[3] + x, a[4] + 15, a[5] + z, *a[6:], **k)
    if kind == 'plant':
        B(-1.5, 0, -1.5, 1.5, 2.5, 1.5, 'copper'); B(-1, 2.5, -1, 1, 2.6, 1, 'dark'); B(-.4, 2.5, -.4, .4, 4, .4, 'wood'); B(-2, 3.6, -2, 2, 7, 2, 'leaf.leaf'); B(-1, 7, -1, 1, 8, 1, 'leaf.leaf@.5')
    elif kind == 'bear':
        B(-1.1, 0, -.8, 1.1, 2, .8, 'blue'); B(-1.3, 2, -1, 1.3, 4.2, 1, 'fur'); B(-1.3, 4.2, -.4, -.5, 4.8, .2, 'fur@.4'); B(.5, 4.2, -.4, 1.3, 4.8, .2, 'fur@.4'); B(-.4, 2.6, 1, .4, 3.1, 1.2, 'char@-1')
        for e in (-.9, .4): B(e, 3.2, 1, e + .5, 3.8, 1.04, 'white@1')
        for e in (-1.1, .2): B(e, 0, .8, e + .9, .7, 2, 'cream')
    elif kind == 'headset':
        B(-1.8, 0, -1.2, 1.8, .4, 1.2, 'char'); B(-.3, .4, -.3, .3, 5, .3, 'steel'); B(-1.8, 5, -.4, 1.8, 5.6, .4, 'blue')
        for s in (-1, 1): B(s * 1.5, 2.2, -1, s * 2.4, 5, 1, 'char@.4'); B(s * 2.4, 2.8, -.6, s * 2.5, 4.4, .6, 'cyan')
    elif kind == 'lamp':
        B(-1.5, 0, -1.5, 1.5, .5, 1.5, 'slate'); B(-1.2, .5, -1.2, 1.2, 3.6, 1.2, '!amber.lamp@-1'); B(-1.5, 3.6, -1.5, 1.5, 4.2, 1.5, 'slate'); B(-1, 4.2, -1, 1, 5, 1, 'slate')      # lantern
    elif kind == 'honey':
        B(-1.4, 0, -1.4, 1.4, 3, 1.4, 'honey'); B(-1.5, 3, -1.5, 1.5, 3.7, 1.5, 'dark'); B(-.9, .8, 1.4, .9, 2.2, 1.45, 'cream')
    elif kind == 'can':
        B(-.9, 0, -.9, .9, 3.6, .9, 'lime', faces={'t': 'steel@1'}); B(-.7, 3.6, -.7, .7, 3.8, .7, 'steel@1.2')
    return m


CHAIRS = dict(racing_blue={}, racing_red=dict(blue='red'), racing_pink=dict(blue='pink', char='white'), racing_green=dict(blue='lime'), racing_honey=dict(blue='honey', char='dark'))
if __name__ == '__main__':
    for k, sw in CHAIRS.items(): save('chair_' + k, racing, **sw)
    save('chair_armchair', armchair); save('chair_throne', throne); save('chair_office', office)
    save('desk_wood', desk); save('desk_dark', lambda: desk('dark.planks', 'dark.bark')); save('desk_white', lambda: desk('white.panel', 'plank.planks')); save('desk_log', lambda: desk('wood.planks', 'bark.bark'))
    save('keyboard_rgb', keyboard); save('keyboard_numpad', lambda: keyboard(pad=True))
    save('keyboard_white', lambda: keyboard('white@-1', 'white', 'pink', 'pink', 'pink', ('white',) * 5))
    save('keyboard_honey', lambda: keyboard('dark', 'cream', 'honey', 'gold', 'honey', ('cream@.4',) * 5))
    save('keyboard_retro', lambda: keyboard('cream@-1', 'cream', 'steel@.8', 'cream', 'cream', ('steel', 'cream', 'steel', 'cream', 'red')))
    save('mouse_rgb', lambda: mouse()[0]); save('mouse_white', lambda: mouse('white', 'pink')[0]); save('mouse_red', lambda: mouse('red', 'char')[0]); save('mouse_bear', bear_mouse)
    save('pad_glow', pad); save('pad_big', lambda: pad(big=True)); save('pad_red', lambda: pad('red.plaid', 'red')); save('pad_grass', lambda: pad('leaf.quilt@.5', 'fur', True)); save('pad_white', lambda: pad('white.quilt', 'pink', True))
    for n in (1, 2): save(f'monitors_front{n}', lambda: monitors(n)); save(f'monitors_front{n}_white', lambda: monitors(n, 'white@-.3', 'pink'))
    for k in ('plant', 'bear', 'headset', 'lamp', 'honey', 'can'): save('item_' + k, lambda: item(k))
