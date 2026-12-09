"""Desk gear to pick from: chairs, keyboards, mice, mouse pads, monitors, desk items -> models/gear/<kind>_<id>.glb
Run: python models/gear.py    Uses the painter and box builder of build.py (same coordinates)."""
import numpy as np
import build
from build import Model, R, D, hexs, chair

build.OUT = build.OUT / 'gear'
build.OUT.mkdir(exist_ok=True)
R.update(leaf=hexs('1d3a17 2b5220 3d6e2b 528a38 6ba64a 8dc265'), honey=hexs('7a4408 a8640e d18a18 ecab2c f8c858 ffe39a'), cream=hexs('8f7c62 ab9677 c7b391 dccaa9 ece0c6 f9f3e2'),
         gold=hexs('6b4508 96660f c38f1e e2b238 f5d566 fff0a8'), dark=hexs('24160e 35210f 4a3019 5e4022 75522e 8f693d'), sky=hexs('3f7fd0 5596e0 6fade8 8cc2ef add6f6 d3ebfb'), fur=hexs('4a2c16 63401f 7d552c 98703f b58b57 d0ab78'))


def d_plaid(f, w, h, r, face):
    f[::6] -= 1.2; f[:, ::6] -= 1.2; f[3::6] += .6; f[:, 3::6] += .6


def d_game(f, w, h, r, face):            # a screen showing Minecraft: sky, hills, grass, hotbar
    f[:] = 3 + r.normal(0, .3, (h, w)); sky = np.ones((h, w), bool); y = np.arange(h)[:, None]; x = np.arange(w)[None]
    hill = h * .55 + np.round(np.sin(x * .45) * h * .08 + np.sin(x * .17 + 1) * h * .1); grass = y >= hill; dirt = y >= hill + 2
    bar = (y >= h - 3) & (abs(x - w / 2) < w * .28)
    return [(sky, 'sky', 2), (grass, 'leaf', 3), (dirt, 'fur', None), (bar, 'char', 2), (bar & (x % 3 == 0), 'steel', 4)]


def d_chat(f, w, h, r, face):            # a screen with a stream chat
    out = [(np.ones((h, w), bool), 'char', 1)]
    for k, y in enumerate(range(2, h - 2, 3)):
        m = np.zeros((h, w), bool); m[y, 2:4] = True; out.append((m, ['cyan', 'pink', 'amber', 'green'][k % 4], 3))
        t = np.zeros((h, w), bool); t[y, 5:5 + r.integers(w // 4, max(w // 4 + 1, w - 7))] = True; out.append((t, 'steel', 4))
    return out


D.update(plaid=d_plaid, game=d_game, chat=d_chat)


def save(name, make, **swap):            # swap: paint with other colour ramps, e.g. blue='red'
    old = dict(R); R.update({k: old[v] for k, v in swap.items()})
    m = make(); m.name = name
    for i, q in enumerate(m.quads):
        if q[0] not in m.pos: m.quads[i] = (name,) + q[1:]
    m.save(); R.clear(); R.update(old)


# ---------------------------------------------------------------- chairs (seat top y 10, see build.chair)
def star(B):
    for i in range(5):
        rot = [('y', i * 72 + 36, np.zeros(3))]
        B(-1.1, -4, 0, 1.1, -2.6, 9.5, 'steel', rot=rot); B(-1, -6, 8, 1, -3.4, 10.4, 'char@-.6', rot=rot)
    B(-1.6, -4, -1.6, 1.6, 0, 1.6, 'char'); B(-.9, 0, -.9, .9, 7, .9, 'steel@1')


def armchair():
    m = Model('x'); B = m.box
    for x in (-9, 7):
        for z in (-6, 5.5): B(x, -6, z, x + 2, 0, z + 2, 'wood')
    B(-10, 0, -7, 10, 6, 8, 'red.plaid'); B(-7.8, 6, -4, 7.8, 10, 8.6, 'red.quilt@.5')
    for s in (-1, 1):
        B(s * 8.5, 0, -6, s * 12.5, 12, 7.5, 'red.plaid'); B(s * 8.2, 12, -6, s * 13, 14, 8, 'red.quilt@.6'); B(s * 8.6, 4, 7.5, s * 12.4, 13, 8.4, 'wood')
    m.xf = [('x', -10, np.array([0, 10, -3.]))]
    B(-8, 8, -7, 8, 28, -3, 'red.quilt'); B(-9.5, 8, -8, 9.5, 31, -6, 'red.plaid'); B(-10, 31, -8.4, 10, 33, -5.4, 'wood')
    for s in (-1, 1): B(s * 7.6, 14, -7.5, s * 10.6, 30, -1.5, 'red.plaid'); B(s * 10, 13, -7.6, s * 11, 31, -1, 'wood')
    for x in (-4, 0, 4):
        for y in (14, 20, 26): B(x - .5, y, -3.2, x + .5, y + 1, -2.8, 'gold')
    B(-7, 24, -6.8, 2, 34, -2.7, 'cream.plaid'); B(-7, 33, -9, 2, 34, -5, 'cream.plaid')          # blanket over the back
    return m


def throne():
    m = Model('x'); B = m.box
    B(-11, -6, -9, 11, -4, 10, 'steel.panel'); B(-9, -4, -7, 9, 6, 8, 'dark.panel', faces={'f': 'dark.crate'}); B(-7.4, 6, -4, 7.4, 10, 8, 'red.quilt', faces={'f': 'gold'})
    for s in (-1, 1):
        B(s * 8.4, -4, 5, s * 11.4, 13, 8, 'dark.panel'); B(s * 8.2, 12, -6, s * 11.6, 14, 8.4, 'gold.slats'); B(s * 8.6, 13.4, 6, s * 11.2, 16, 8.6, 'gold'); B(s * 8.6, -4, -7, s * 11.2, 12, -4, 'dark')
    m.xf = [('x', -9, np.array([0, 10, -3.]))]
    B(-8.4, 8, -6, 8.4, 34, -4, 'dark.panel'); B(-6.2, 10, -4, 6.2, 30, -3, 'red.quilt')
    for s in (-1, 1): B(s * 7.4, 8, -6.4, s * 9.6, 37, -3, 'gold.slats'); B(s * 7, 37, -6.8, s * 10, 40, -2.6, 'gold@.6')
    B(-7.4, 33, -6.2, 7.4, 36, -3.2, 'gold'); B(-3, 36, -6, 3, 39, -3.6, 'gold@.5'); B(-1.4, 37, -3.6, 1.4, 39.8, -3, '!red'); B(-1.4, 39, -5.8, 1.4, 41.5, -3.8, 'gold@1')
    return m


def office():
    m = Model('x'); B = m.box; star(B)
    B(-5, 7, -4, 5, 8, 5, 'steel@-1'); B(-7.4, 8, -4.5, 7.4, 10, 8.4, 'teal.quilt')
    for s in (-1, 1): B(s * 8.6, 8, -1.5, s * 9.8, 12.6, .5, 'steel'); B(s * 7.4, 8, -1.5, s * 9.8, 9, .5, 'steel'); B(s * 8.5, 12.6, -4, s * 10.8, 13.8, 5, 'char')
    m.xf = [('x', -10, np.array([0, 10, -3.]))]
    B(-1.2, 6, -5.4, 1.2, 24, -4, 'steel'); B(-6.6, 12, -4, 6.6, 28, -3, 'teal.slats')
    for s in (-1, 1): B(s * 6, 11, -4.4, s * 7.2, 29, -2.6, 'char@.5')
    B(-7.2, 28, -4.4, 7.2, 29.4, -2.6, 'char@.5'); B(-7.2, 11, -4.4, 7.2, 12.2, -2.6, 'char@.5')
    return m


# ---------------------------------------------------------------- desk, keyboards, mice, pads
def desk(top='wood.desk@-.6', leg='char.stripe', led='!blue'):
    m = Model('x'); B = m.box
    for x in (-22, 0): B(x, 14.25, 5.5, x + 22, 15, 19, top, faces=dict.fromkeys('fklr', 'char' if led else top))
    if led: B(-22.2, 14.2, 5.4, 22.2, 15.05, 5.8, 'char@.6'); B(-20, 12.9, 18.5, 20, 13.5, 18.7, led)
    for z0, z1 in ((12.5, 13.5), (17.5, 18.5)): B(-20, 12.6, z0, 20, 14.25, z1, 'steel@-1' if led else top)
    for s in (-1, 1):
        for z in (11, 16.6): B(s * 18.4, -6, z, s * 20.6, 14.25, z + 1.8, leg)
        B(s * 18.9, 2, 12.8, s * 20.1, 4, 16.6, 'steel' if led else leg)
    return m


ROWS = [(10.5, [1] * 15), (9.55, [1.5] + [1] * 12 + [1.5]), (8.6, [1.75] + [1] * 11 + [2.25]), (7.65, [2.25] + [1] * 10 + [2.75]), (6.7, [1.6, 1.3, 1.3, 6.2, 1.3, 1.3, 2])]


def keyboard(case='char@-.4', cap='char@1.2', mod='blue', wasd='!cyan', space='!blue', top=('!pink', '!blue', '!cyan', '!green', '!amber'), glow='!blue', pad=False):
    m = Model('x'); B = m.box
    B(-7, 15, 6.5, 7, 15.35, 11.5, case, d=2); B(-7.1, 15.08, 6.4, 7.1, 15.22, 11.6, glow)
    for ri, (z, ws) in enumerate(ROWS):
        x, k = 6.75, 13.5 / sum(ws)
        for ci, w in enumerate(ws):
            w *= k; x -= w
            mat = wasd if (ri, ci) in ((1, 2), (2, 1), (2, 2), (2, 3)) else top[ci // 3] if ri == 0 else space if w > 4 else mod if ci in (0, len(ws) - 1) else cap
            B(x + .1, 15.35, z - .02, x + w - .1, 16.1 - .05 * ri, z + .8, mat, skip='b', d=2)
    if pad:                                                                                       # number pad, on the character's left
        B(7.6, 15, 6.5, 12.2, 15.35, 11.5, case, d=2); B(7.5, 15.08, 6.4, 12.3, 15.22, 11.6, glow)
        for ri, (z, _) in enumerate(ROWS):
            for ci in range(4): B(7.9 + ci * 1.05, 15.35, z - .02, 8.75 + ci * 1.05, 16.1 - .05 * ri, z + .8, '!amber' if (ri, ci) == (4, 0) else mod if ri == 0 or ci == 0 else cap, skip='b', d=2)
    return m


def mouse(body='char', glow='!blue', wheel='!cyan'):
    m = Model('x'); c = m.pos['mouse'] = (-10, 15.16, 9); g = glow or body + '@-1'
    M = lambda *a, **k: m.box(a[0] + c[0], a[1] + c[1], a[2] + c[2], a[3] + c[0], a[4] + c[1], a[5] + c[2], a[6], node='mouse', d=2, **k)
    M(-1.15, 0, -1.8, 1.15, .55, 1.8, body + '@.5'); M(-.95, .55, -1.5, .95, .95, .3, body + '@1'); M(-.95, .55, .3, -.12, .8, 1.7, body + '@1.4'); M(.12, .55, .3, .95, .8, 1.7, body + '@1.4')
    M(-.15, .5, .7, .15, 1, 1.3, wheel); M(-1.22, .12, -1.6, 1.22, .28, 1.5, g); M(-.4, .95, -1.1, .4, 1, -.5, wheel)
    return m, M


def bear_mouse():                        # a little bear: ears, nose, honey wheel
    m, M = mouse('fur', None, 'honey')
    for x in (-.9, .4): M(x, .8, -1.5, x + .5, 1.35, -1.1, 'fur@.4')
    M(-.2, .6, 1.6, .2, .85, 1.95, 'char@-1')
    return m


def pad(mat='char@-.6', edge='!blue', big=False):
    m = Model('x'); x = 8 if big else -7.3
    m.box(-14.6, 15, 5.9 if big else 5.95, x, 15.12, 14, mat)
    if edge: m.box(-14.75, 15, 5.82, x + .12, 15.07, 14.15, edge)
    return m


# ---------------------------------------------------------------- monitors on arms either side, screens turned to the character (and the camera)
def monitors(sides=(1, -1), frame='char', edge='!blue', screens=('~char.game', '~char.chat')):
    m = Model('x')
    for s, scr in zip(sides, screens):
        cx, cz = s * 20.5, 1.5; piv = np.array([cx, 0, cz], float)
        m.xf = [('y', -s * 52, piv)]; B = m.box
        B(cx - 8, 17.6, cz - 1, cx + 8, 28, cz, frame + '@-.4'); B(cx - 7.5, 18.1, cz, cx + 7.5, 27.5, cz + .12, frame, faces={'f': scr}, d=4); B(cx - 8.1, 17.4, cz - .7, cx + 8.1, 17.7, cz - .3, edge)
        B(cx - 1.2, 16, cz - .9, cx + 1.2, 17.6, cz - .1, 'steel')                                  # neck under the screen, never in front of it
        m.xf = []
        B(cx - 1, 15.3, cz - 1, cx + 1, 16.1, cz + 5.5, 'steel'); B(cx - 2, 14.6, cz + 4, cx + 2, 15.3, cz + 6.5, 'steel@-.6')
    return m


# ---------------------------------------------------------------- small things on the desk, character's left
def item(kind):
    m = Model('x'); x, z = 15.2, 8.6; B = lambda *a, **k: m.box(a[0] + x, a[1] + 15, a[2] + z, a[3] + x, a[4] + 15, a[5] + z, *a[6:], **k)
    if kind == 'plant':
        B(-1.3, 0, -1.3, 1.3, 2.2, 1.3, 'orange.slats@-.6'); B(-1.5, 1.8, -1.5, 1.5, 2.4, 1.5, 'orange'); B(-1.2, 2.2, -1.2, 1.2, 2.5, 1.2, 'dark', skip='b')
        for a in range(6): m.box(x - .6, 17.2, z - .2, x + .6, 20.6 + a % 2, z + .2, 'leaf', rot=[('x', -28, np.array([x, 17.2, z])), ('y', a * 60, np.array([x, 0, z]))])
        B(-.9, 2.4, -.9, .9, 4.4, .9, 'leaf@.5')
    elif kind == 'bear':
        B(-1.1, 0, -.8, 1.1, 2, .8, 'blue'); B(-1.3, 2, -1, 1.3, 4.2, 1, 'fur'); B(-1.3, 4.2, -.4, -.5, 4.8, .2, 'fur@.4'); B(.5, 4.2, -.4, 1.3, 4.8, .2, 'fur@.4'); B(-.4, 2.6, 1, .4, 3.1, 1.2, 'char@-1')
        for e in (-.9, .4): B(e, 3.2, 1, e + .5, 3.8, 1.04, 'white@1')
        for e in (-1.1, .2): B(e, 0, .8, e + .9, .7, 2, 'cream')
    elif kind == 'headset':
        B(-1.8, 0, -1.2, 1.8, .4, 1.2, 'char'); B(-.3, .4, -.3, .3, 5, .3, 'steel'); B(-1.8, 5, -.4, 1.8, 5.6, .4, 'blue')
        for s in (-1, 1): B(s * 1.5, 2.2, -1, s * 2.4, 5, 1, 'char@.4'); B(s * 2.4, 2.8, -.6, s * 2.5, 4.4, .6, '!blue')
    elif kind == 'lamp':
        B(-1.6, 0, -1.6, 1.6, .5, 1.6, 'steel@-.5'); B(-.3, .5, -.3, .3, 4, .3, 'steel'); B(-1.7, 4, -1.7, 1.7, 6.6, 1.7, '!amber.lamp'); B(-1.9, 6.4, -1.9, 1.9, 6.9, 1.9, 'dark')
    elif kind == 'honey':
        B(-1.4, 0, -1.4, 1.4, 3, 1.4, 'honey'); B(-1.5, 3, -1.5, 1.5, 3.7, 1.5, 'cream.plaid'); B(-.9, .8, 1.4, .9, 2.2, 1.45, 'cream')
    elif kind == 'can':
        B(-.9, 0, -.9, .9, 3.6, .9, 'green.stripe@-.8', faces={'t': 'steel@1'}); B(-.7, 3.6, -.7, .7, 3.8, .7, 'steel@1.2')
    return m


CHAIRS = dict(racing_blue={}, racing_red=dict(blue='red'), racing_pink=dict(blue='pink', char='white'), racing_green=dict(blue='leaf'), racing_honey=dict(blue='honey', char='dark'))
if __name__ == '__main__':
    for k, sw in CHAIRS.items(): save('chair_' + k, chair, **sw)
    save('chair_armchair', armchair); save('chair_throne', throne); save('chair_office', office)
    save('desk_wood', desk); save('desk_dark', lambda: desk('char@.4', led='!pink')); save('desk_white', lambda: desk('white@-.6', 'white.stripe@-1', '!cyan')); save('desk_log', lambda: desk('dark.planks@.6', 'dark', None))
    save('keyboard_rgb', keyboard); save('keyboard_numpad', lambda: keyboard(pad=True))
    save('keyboard_white', lambda: keyboard('white@-1', 'white@1', 'pink', '!pink', 'white@1', ('!pink',) * 5, '!pink'))
    save('keyboard_honey', lambda: keyboard('dark', 'cream@.8', 'honey', 'honey@1', 'honey', ('cream@.4',) * 5, 'fur'))
    save('keyboard_retro', lambda: keyboard('cream@-.6', 'cream@1', 'steel@.8', 'cream@1', 'cream@1', ('steel@1', 'cream@1', 'steel@1', 'cream@1', 'red'), 'cream@-1.4'))
    save('mouse_rgb', lambda: mouse()[0]); save('mouse_white', lambda: mouse('white', '!pink', '!pink')[0]); save('mouse_red', lambda: mouse('red', '!amber', '!amber')[0]); save('mouse_bear', bear_mouse)
    save('pad_glow', pad); save('pad_big', lambda: pad('char.quilt@-.6', '!blue', True)); save('pad_red', lambda: pad('red.plaid', None)); save('pad_grass', lambda: pad('leaf', 'fur', True)); save('pad_white', lambda: pad('white@-.4', '!pink', True))
    save('monitors_two', monitors); save('monitors_left', lambda: monitors((-1,), screens=('~char.game',))); save('monitors_right', lambda: monitors((1,), screens=('~char.game',)))
    save('monitors_white', lambda: monitors(frame='white', edge='!pink'))
    for k in ('plant', 'bear', 'headset', 'lamp', 'honey', 'can'): save('item_' + k, lambda: item(k))
