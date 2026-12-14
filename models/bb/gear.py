"""Desk gear: keyboards, mice, pads, tables, chairs, monitors, things on the desk. The character sits at 0, 0, 0 facing +Z (its left
hand is at +X); floor y -6, seat y 10, desk top y 15. File names <kind>_<id> match src/gear.js."""
import random
from PIL import Image, ImageDraw
from bb import C, W, MY, my, prop


def pic(w, h, bg): im = Image.new('RGBA', (w, h), bg); return im, ImageDraw.Draw(im)

@my
def game_glow():                        # somebody is playing: hills, a tree, a house, the hotbar
    im, d = pic(40, 22, '#78a7ff'); r = random.Random(4)
    for y in range(13): d.line((0, y, 40, y), fill=(120 + y * 5, 167 + y * 4, 255))
    for x, y, w in ((4, 3, 7), (20, 2, 9), (31, 5, 6)): d.rectangle((x, y, x + w, y + 1), fill='#ffffff')
    top = [12] * 3 + [11] * 4 + [12] * 2 + [13] * 5 + [12] * 3 + [11] * 2 + [10] * 4 + [11] * 2 + [12] * 2 + [13] * 5 + [12] * 4 + [11] * 4
    for x in range(40):
        for y in range(top[x], 22): d.point((x, y), fill=r.choice(['#5d9c3a', '#68ab42', '#70b548']) if y < top[x] + 2 or y > 15 else r.choice(['#7a5638', '#866043']))
    d.rectangle((6, 6, 7, 11), fill='#6b4f2c'); d.rectangle((3, 2, 10, 6), fill='#3f7a26'); d.rectangle((4, 1, 8, 1), fill='#4a8a2e')
    d.rectangle((26, 8, 33, 13), fill='#b8945f'); d.polygon([(25, 8), (34, 8), (31, 5), (28, 5)], fill='#6a4a2a'); d.rectangle((29, 10, 30, 13), fill='#4a3320'); d.point((27, 10), fill='#bfe6ff')
    d.line((19, 10, 21, 10), fill='white'); d.line((20, 9, 20, 11), fill='white'); d.rectangle((11, 19, 28, 21), fill='#2a2a2a')
    for i, c in enumerate(['#5ad8d0', '#b87a3a', '#8b8b8b', '#d03030', '#6fbf4a', '#8b8b8b', '#e0b040', '#8b8b8b']): d.point((12 + i * 2, 20), fill=c)
    return im

@my
def chat_glow():                        # stream chat and a little webcam picture
    im, d = pic(40, 22, '#17181d'); d.rectangle((0, 0, 39, 2), fill='#2c2d38'); d.rectangle((1, 1, 8, 1), fill='#b48cff'); d.rectangle((36, 1, 37, 1), fill='#ff4a4a')
    for i, (w, c) in enumerate(((13, '#ff7ab0'), (9, '#5ad8ff'), (16, '#ffcf4a'), (11, '#74e08a'), (14, '#b48cff'), (8, '#ff9a5a'))):
        y = 5 + i * 3; d.line((2, y, 5, y), fill=c); d.line((7, y, 6 + w, y), fill='#cfd0da')
    d.rectangle((25, 4, 38, 13), fill='#3a6ea5'); d.rectangle((25, 11, 38, 13), fill='#5d9c3a'); d.rectangle((29, 6, 34, 10), fill='#8a5a36'); d.point((30, 8), fill='white'); d.point((33, 8), fill='white')
    for i, h in enumerate((2, 3, 2, 4, 5, 4)): d.rectangle((26 + i * 2, 20 - h, 26 + i * 2, 20), fill='#74e08a')
    return im

@my
def rgb_glow():                         # light strip, rainbow along u
    im = Image.new('RGBA', (16, 16)); cols = ['#ff5a5a', '#ff9a3a', '#ffe04a', '#7dff5a', '#4affc8', '#4ac8ff', '#5a7aff', '#b45aff', '#ff5ad0']
    for x in range(16):
        c = cols[min(8, x * 9 // 16)]; ImageDraw.Draw(im).line((x, 0, x, 15), fill=c)
    return im


# ------------------------------------------------------------------------------------------------ keyboards and mice
ROWS = [   # key widths, number row first (furthest from the character); L letter, M modifier, A accent
    [(1, 'A')] + [(1, 'L')] * 12 + [(2, 'M')],
    [(1.5, 'M')] + [(1, 'L')] * 12 + [(1.5, 'M')],
    [(1.75, 'M')] + [(1, 'L')] * 11 + [(2.25, 'A')],
    [(2.25, 'M')] + [(1, 'L')] * 10 + [(2.75, 'M')],
    [(1.25, 'M')] * 3 + [(6.25, 'L')] + [(1.25, 'M')] * 3]
ROW_Z = (10.5, 9.55, 8.6, 7.65, 6.7)
RAINBOW = [C(c) for c in ('red', 'orange', 'yellow', 'lime', 'cyan', 'light_blue', 'blue', 'purple', 'magenta', 'pink')]

@prop(dict(id='black', rim=C('black'), plate=C('black'), L=C('gray'), M='cyan_terracotta', A=C('red')),
      dict(id='white', rim=C('white'), plate=C('gray'), L='quartz_block_bottom', M=C('light_gray'), A=C('pink')),
      dict(id='rgb', rim=C('black'), plate=C('white'), rainbow=True),
      dict(id='oak', rim='stripped_oak_log', plate='dark_oak_planks', L='birch_planks', M='spruce_planks', A='acacia_planks'),
      dict(id='numpad', rim=C('black'), plate=C('black'), L=C('light_gray'), M=C('gray'), A=C('orange'), pad=True))
def keyboard(p, rim, plate, L='', M='', A='', rainbow=False, pad=False):
    tex = dict(L=L, M=M, A=A); p.group('tilt', (0, 15.2, 6), (-3, 0, 0))                # the far side stands higher
    def case(x0, x1):
        ax = 'x' if rim.endswith('_log') else None
        p.box(rim, x0, 15.15, 6.02, x1, 15.5, 11.2, ax=ax, up=plate)
        for a in ((x0, 10.98, x1, 11.2), (x0, 6.02, x1, 6.2), (x0, 6.2, x0 + .25, 10.98), (x1 - .25, 6.2, x1, 10.98)): p.box(rim, a[0], 15.5, a[1], a[2], 15.78, a[3], skip='down', ax=ax)
    def key(x, z, w, t, d=.8): p.box(t, x - w, 15.5, z - d / 2, x, 16.02, z + d / 2, skip='down', loc=True)
    case(-7.1, 7.1)
    for row, z in zip(ROWS, ROW_Z):
        x = 6.75
        for w, k in row:
            t = RAINBOW[min(9, int((6.75 - x + w * .45) / 13.5 * 10))] if rainbow else tex[k]
            key(x - .07, z, w * .9 - .14, t); x -= w * .9
    if pad:
        case(7.4, 11.6)
        for r, z in enumerate(ROW_Z):
            if r == 4: key(11.28, z, 1.66, L); key(9.48, z, .76, L)
            else:
                for c in range(3): key(11.28 - c * .9, z, .76, M if r == 0 else L)
            if r < 2: key(8.58, z, .86, M)
        key(8.58, 8.12, .86, M, 1.75); key(8.58, 6.7, .86, A)

@prop(dict(id='black', body=C('black'), btn=C('gray'), wheel=C('red')), dict(id='white', body='quartz_block_bottom', btn=C('white'), wheel=C('pink')),
      dict(id='red', body=C('black'), btn=C('red'), wheel=C('white')), dict(id='bear', body=W('brown'), btn=W('brown'), wheel=C('black'), bear=True),
      dict(id='rgb', body=C('black'), btn='cyan_terracotta', wheel='my_rgb_glow'))
def mouse(p, body, btn, wheel, bear=False):
    p.group('mouse', (-10, 15.16, 9))
    b = lambda t, x0, y0, z0, x1, y1, z1, **k: p.box(t, x0 - 10, 15.16 + y0, 9 + z0, x1 - 10, 15.16 + y1, 9 + z1, **k)
    b(body, -1.15, 0, -1.7, 1.15, .3, 1.8); b(body, -1.1, .3, -1.6, 1.1, .85, .3, skip='down'); b(btn, -.9, .85, -1.3, .9, 1.1, 0, skip='down')
    for s in (-1, 1): b(btn, s * .12, .3, .38, s * 1.1, .75, 1.75, skip='down')
    b(C('black'), -.12, .3, .3, .12, .5, 1.7, skip='down'); b(wheel, -.16, .5, .7, .16, .95, 1.3, loc=True)
    if bear:
        for s in (-1, 1): b(W('brown'), s * .55, .75, 1.15, s * 1.15, 1.25, 1.5); b(C('black'), s * .4, .55, 1.75, s * .65, .75, 1.8)
        b('birch_planks', -.4, .15, 1.75, .4, .5, 2); b(C('black'), -.15, .38, 2, .15, .52, 2.05)

@prop(dict(id='glow', top=W('black'), edge='my_rgb_glow', x1=-7.4), dict(id='big', top=W('gray'), edge=W('black')), dict(id='white', top=W('white'), edge=W('light_gray')),
      dict(id='grass', top='grass_block_top', edge=W('lime')), dict(id='red', top=W('red'), edge=W('yellow')))
def pad(p, top, edge, x1=8.2):
    z0, z1 = 5.8, 13.4
    p.box(top, -14.2, 15, z0, x1, 15.12, z1, skip='down')
    for a in ((-14.6, z0, -14.2, z1), (x1, z0, x1 + .4, z1), (-14.6, z1, x1 + .4, z1 + .4), (-14.6, z0 - .3, x1 + .4, z0)): p.box(edge, a[0], 15, a[1], a[2], 15.14, a[3], skip='down')


# ------------------------------------------------------------------------------------------------ table, chairs, monitors
@prop(dict(id='wood', top='oak_planks', leg='stripped_oak_log', box='spruce_planks', knob='iron_block'), dict(id='log', top='stripped_spruce_log', leg='spruce_log', box='spruce_planks', knob='iron_block'),
      dict(id='dark', top='dark_oak_planks', leg='dark_oak_log', box='dark_oak_planks', knob='gold_block'), dict(id='white', top='quartz_block_bottom', leg=C('gray'), box='quartz_block_bottom', knob=C('gray')))
def desk(p, top, leg, box, knob):
    log = top.endswith('_log'); ax = 'x' if log else None
    if log:
        for i in range(3): p.box(top, -22, 13, 5.5 + i * 4.5, 22, 15 - (i == 1) * .1, 10 + i * 4.5, ax='x')
    else: p.box(top, -22, 13, 5.5, 22, 15, 19)
    for z in (6.5, 15): p.box(leg, -20.5, -6, z, -17.5, 13, z + 3, skip='up')
    p.box(leg, -20, -2, 9.5, -18, 0, 15, ax='z' if leg.endswith('_log') else None); p.box(box, -17.5, 8, 16.5, 11, 13, 17.5, skip='up'); p.box(box, 11, -6, 6.5, 21, 13, 18, skip='up')
    for i in range(3):
        y = -4.6 + i * 5.8
        for z, o in ((6.5, -1), (18, 1)): p.box(top, 12, y, z, 20, y + 4.8, z + o * .4, loc=True, ax=ax); p.box(knob, 15, y + 2, z + o * .4, 17, y + 2.8, z + o * .9)

def star(p, hub):
    for a in (0, 90):
        p.box(C('black'), -9, -4.5, -1, 9, -3 - a / 900, 1, rot=(0, a, 0), org=(0, 0, 0))
        for s in (-1, 1): p.box(C('gray'), s * 9 - 1, -6, -.8, s * 9 + 1, -2.8, .8, rot=(0, a, 0), org=(0, 0, 0))
    p.box(C('black'), -2, -4.8, -2, 2, -1.5, 2); p.box(hub, -1, -1.5, -1, 1, 7, 1)

@prop(*[dict(id=f'racing_{n}', col=c) for n, c in dict(blue='light_blue', red='red', pink='pink', black='gray', green='lime', honey='yellow').items()])
def chair(p, col):
    blk, c = W('black'), W(col); star(p, 'iron_block')
    p.box(C('black'), -6, 6.6, -5, 6, 7.4, 6); p.box(blk, -5.5, 7.4, -5, 5.5, 10, 8); p.box(c, -5.5, 8, 8, 5.5, 10, 9)
    for s in (-1, 1):
        p.box(c, s * 5.5, 7.4, -5, s * 8, 11, 8); p.box(C('black'), s * 8, 8, -2, s * 10, 9, 1); p.box(C('black'), s * 9, 9, -2, s * 11, 13, 1); p.box(blk, s * 8.7, 13, -5, s * 11.5, 14.5, 5)
    p.group('back', (0, 9, -4), (-7, 0, 0)); p.box(blk, -5, 9, -6.5, 5, 26, -4)
    for s in (-1, 1):
        p.box(c, s * 5, 10, -6.5, s * 7.2, 17, -3); p.box(blk, s * 5, 17, -6.5, s * 10, 27, -3.4); p.box(c, s * 6.6, 18.5, -6.7, s * 8.4, 25.5, -3.2)
        p.box(blk, s * 2, 26, -6, s * 4, 27.5, -4.5); p.box(c, s * 3, 12, -6.6, s * 4, 25, -3.9)
    p.box(blk, -5, 27.5, -6.5, 5, 33, -4); p.box(c, -3.8, 28.4, -6.6, 3.8, 32.2, -3.6); p.box(c, -4.4, 11.5, -4, 4.4, 15.5, -2.9)

@prop(dict(id='office'))
def chair(p):
    star(p, 'iron_block'); p.box(C('black'), -6, 7, -5, 6, 8, 7); p.box(W('gray'), -8, 8, -5, 8, 10, 8)
    for s in (-1, 1): p.box(C('black'), s * 8, 8, -1.5, s * 10, 9, .5); p.box(C('black'), s * 9, 9, -1.5, s * 10.4, 13, .5); p.box(C('gray'), s * 8.6, 13, -4, s * 11, 14.2, 5)
    p.box(C('black'), -1.5, 8, -7, 1.5, 16, -5.6)
    p.group('back', (0, 12, -5), (-6, 0, 0)); p.box(W('gray'), -7, 12, -5.6, 7, 29, -3.8)
    for a in ((-8, 11, -7, 30), (7, 11, 8, 30), (-7, 29, 7, 30), (-7, 11, 7, 12)): p.box(C('black'), a[0], a[1], -6, a[2], a[3], -3.6)

@prop(*[dict(id=f'stairs_{w}', w=w) for w in ('oak', 'spruce')])
def chair(p, w):                        # the classic: stairs with wooden arms and a cushion
    pl, l = f'{w}_planks', f'stripped_{w}_log'; p.box(pl, -8, 2, -8, 8, 10, 8); p.box(pl, -8, 10, -8, 8, 26, -2.8, skip='down')
    for x in (-8, 5):
        for z in (-8, 5): p.box(f'{w}_log', x, -6, z, x + 3, 2, z + 3, skip='up')
    for s in (-1, 1): p.box(l, s * 8, 12.5, -8, s * 10.5, 14.5, 6, ax='z'); p.box(l, s * 8, 2, 3.5, s * 10.5, 12.5, 6); p.box(l, s * 8, 2, -8, s * 10.5, 12.5, -5.5)
    p.box(W('red'), -7, 10, -2.8, 7, 10.6, 7.5); p.box(W('red'), -6, 12, -2.8, 6, 22, -2)

@prop(dict(id='armchair'))
def chair(p):
    c = W('red'); p.box(c, -8, 0, -6, 8, 8, 8); p.box(W('orange'), -7.8, 8, -4, 7.8, 10, 8.4); p.box(c, -11, 0, -9, 11, 27, -4); p.box(c, -9, 27, -8.6, 9, 29, -4.4)
    for s in (-1, 1):
        p.box(c, s * 8, 0, -4, s * 11, 13, 8); p.box('dark_oak_planks', s * 8, 13, -4, s * 11.4, 14, 8.4)
        for z in (-8, 4): p.box('dark_oak_log', s * 7, -6, z, s * 10, 0, z + 3, skip='up')
    p.box(W('yellow'), -5, 12, -4.2, 5, 20, -2.8)

@prop(dict(id='throne'))
def chair(p):
    g = 'gold_block'; p.box(g, -9, 2, -8, 9, 8, 8); p.box(W('red'), -7, 8, -5, 7, 10, 8.4); p.box(g, -8, 8, -8.5, 8, 30, -5); p.box(W('red'), -5.5, 10, -5, 5.5, 26, -3.6)
    for x in (-9, 6):
        for z in (-8, 5): p.box(g, x, -6, z, x + 3, 2, z + 3)
    for s in (-1, 1):
        p.box(g, s * 8, 8, -8.5, s * 11, 32, -5.5); p.box(g, s * 8.5, 32, -8, s * 10.5, 34, -6); p.box(g, s * 8, 8, 4, s * 11, 13, 7); p.box(g, s * 8, 13, -5.5, s * 11.4, 15, 8); p.box('diamond_block', s * 8.6, 13.4, 8, s * 10.8, 14.6, 8.3)
    p.box(g, -5, 30, -8, 5, 32, -5.5); p.box(g, -2, 32, -7.6, 2, 34, -6); p.box('emerald_block', -2, 27, -5, 2, 30, -4.5)

def screen(p, x, w, tex, case, rect):   # monitor at x facing the character (-Z), screen w x 11
    h, y0, y1 = w / 2, 17.3, 28
    p.box(case, x - h + 2, 18, 18, x + h - 2, 26, 19); p.box(C('gray'), x - 1.3, 15.4, 18, x + 1.3, 20, 18.9); p.box(C('gray'), x - 4, 15, 16.2, x + 4, 15.5, 19)
    p.box(case, x - h - .7, y0 - .7, 17.2, x + h + .7, y1 + .7, 18)
    p.box(tex, x - h, y0, 17.1, x + h, y1, 17.2, skip='east west up down south', north=(tex, rect))
    for a in ((x - h - .7, y0 - .7, x + h + .7, y0), (x - h - .7, y1, x + h + .7, y1 + .7), (x - h - .7, y0, x - h, y1), (x + h, y0, x + h + .7, y1)): p.box(case, a[0], a[1], 16.8, a[2], a[3], 17.2, skip='south')

@prop(*[dict(id=f'front{n}{s}', n=n, case=C(c)) for n in (1, 2) for s, c in (('', 'black'), ('_white', 'white'))])
def monitors(p, n, case):
    if n == 1: screen(p, 0, 20, 'my_game_glow', case, [0, 0, 40, 22])
    else:
        for s, t in ((-1, 'my_game_glow'), (1, 'my_chat_glow')): p.group(f'm{s}', (s * .5, 16, 17.2), (0, s * 14, 0)); screen(p, s * 8.6, 15, t, case, [5, 0, 35, 22])
    p.group('webcam', (0, 29, 17.8))
    p.box(C('black'), -1.6, 28.7, 16.9, 1.6, 30.9, 18.6); p.box(C('gray'), -.9, 29.1, 16.6, .9, 30.5, 16.9); p.box(C('black'), -.5, 29.4, 16.4, .5, 30.2, 16.6); p.box(C('red'), 1.1, 30.2, 16.8, 1.4, 30.5, 16.9)


# ------------------------------------------------------------------------------------------------ on the desk, next to the keyboard
def scaled(f):                          # k: size of the whole thing, around its foot
    def g(p, x, y, z, *a, k=1, **o):
        n = len(p.cubes); f(p, x, y, z, *a, **o)
        for c in p.cubes[n:] if k != 1 else []:
            for q in ('from', 'to', 'origin'):
                if q in c['el']: c['el'][q] = [round(b + (v - b) * k, 3) for v, b in zip(c['el'][q], (x, y, z))]
    return g

@scaled
def pot(p, x, y, z, plant, dirt='dirt', rect=(0, 0, 16, 16)):   # the game's flower pot
    t, s = 'flower_pot', ('north', 'south', 'east', 'west')
    p.box(t, x - 3, y, z - 3, x + 3, y + 6, z + 3, **{f: (t, [5, 10, 11, 16]) for f in s}, up=None, down=None)
    for a in ((x - 3, z - 3, x + 3, z - 2), (x - 3, z + 2, x + 3, z + 3), (x - 3, z - 2, x - 2, z + 2), (x + 2, z - 2, x + 3, z + 2)): p.box(t, a[0], y + 4, a[1], a[2], y + 6, a[3], skip='down', **{f: (t, [5, 10, 6, 12]) for f in s + ('up',)})
    p.box(dirt, x - 2.5, y + .2, z - 2.5, x + 2.5, y + 4, z + 2.5, skip='down'); p.cross(plant, x, y + 4, z, rect)

@scaled
def lantern(p, x, y, z):                # the game's lantern
    t, s = 'lantern', ('north', 'south', 'east', 'west')
    p.box(t, x - 3, y, z - 3, x + 3, y + 7, z + 3, **{f: (t, [0, 2, 6, 9]) for f in s}, up=(t, [0, 9, 6, 15]), down=(t, [0, 9, 6, 15]))
    p.box(t, x - 2, y + 7, z - 2, x + 2, y + 9, z + 2, **{f: (t, [1, 0, 5, 2]) for f in s}, up=(t, [1, 10, 5, 14]), down=None)

def bear(p, x, y, z, k=1.0, shirt=W('red')):   # sitting toy bear, 12k tall
    B = lambda t, *a, **o: p.box(t, *[v * k + (x, y, z)[i % 3] for i, v in enumerate(a)], **o)
    br = W('brown'); B(br, -3, 0, -2, 3, 5.5, 2.4); B(shirt, -3.1, 2.6, -2.1, 3.1, 5.4, 2.5, skip='up down'); B(br, -3.5, 5.5, -2.8, 3.5, 11, 2.8)
    for s in (-1, 1):
        B(br, s * 2.2, 10, -1, s * 4.2, 12.4, .6); B('birch_planks', s * 2.7, 10.5, .6, s * 3.7, 11.8, .8); B(br, s * 3, 1.6, -1, s * 4.6, 5.2, 1.6)
        B(br, s * .6, 0, 1.6, s * 3.2, 2.2, 5.6); B('birch_planks', s, .4, 5.6, s * 2.8, 1.9, 5.8); B(C('black'), s * 1.1, 8.6, 2.8, s * 2.1, 9.8, 3)
    B('birch_planks', -1.6, 6.2, 2.8, 1.6, 8.3, 3.8); B(C('black'), -.8, 7.4, 3.8, .8, 8.4, 4)

def book(p, x0, y0, z0, w, h, d, c, rot=0):    # lying book, spine towards +Z
    k = dict(rot=(0, rot, 0), org=(x0 + w / 2, y0, z0 + d / 2))
    p.box(c, x0, y0, z0, x0 + w, y0 + h * .2, z0 + d, **k); p.box(c, x0, y0 + h * .8, z0, x0 + w, y0 + h, z0 + d, **k)
    p.box(c, x0, y0 + h * .2, z0 + d - .5, x0 + w, y0 + h * .8, z0 + d, **k); p.box('birch_planks', x0 + .4, y0 + h * .2, z0 + .4, x0 + w - .4, y0 + h * .8, z0 + d - .5, **k)

BACK, BACK4 = (3.5, 0), (4, 0, 4.5)   # desk items stand back from the left hand and the number pad
@prop()
def item_plant(p): pot(p, 14, 15, 8, 'pink_tulip', k=.55); p.move(*BACK, 4.5)
@prop()
def item_lantern(p): lantern(p, 13.5, 15, 8, k=.65); p.move(*BACK4)
@prop()
def item_bear(p): bear(p, 14, 15, 7.6, .5); p.move(*BACK4)
@prop()
def item_cake(p):                       # the game's cake, smaller, with a candle
    t = 'cake_side'; p.box(t, 9.6, 15, 6, 14.8, 18, 11.2, **{f: (t, [1, 8, 15, 16]) for f in ('north', 'south', 'east', 'west')}, up=('cake_top', [1, 1, 15, 15]), down=None)
    p.box(C('white'), 11.9, 18, 8.3, 12.5, 19.8, 8.9); p.box('shroomlight', 12, 19.8, 8.4, 12.4, 20.6, 8.8); p.move(*BACK4)
@prop()
def item_headset(p):                    # on its stand
    x, z = 13.6, 8; p.box(C('gray'), x - 2.5, 15, z - 2.5, x + 2.5, 15.6, z + 2.5); p.box(C('gray'), x - .7, 15.6, z - .7, x + .7, 22.4, z + .7); p.box(C('black'), x - 3.6, 22.4, z - 1, x + 3.6, 23.6, z + 1)
    for s in (-1, 1): p.box(C('black'), x + s * 3.6, 19.5, z - .8, x + s * 4.6, 23.2, z + .8); p.box(C('black'), x + s * 3, 16.5, z - 2, x + s * 5, 21, z + 2); p.box('my_rgb_glow', x + s * 5, 17.5, z - 1, x + s * 5.2, 20, z + 1); p.box(W('gray'), x + s * 2.2, 17, z - 1.6, x + s * 3, 20.5, z + 1.6)
    p.box(C('gray'), x + 3.6, 17, z + 2, x + 4.2, 17.6, z + 4.5); p.box(C('red'), x + 3.4, 16.8, z + 4.5, x + 4.4, 17.8, z + 5.4); p.scale(.6, x - 1, 15, z); p.move(*BACK4)
@prop()
def item_mug(p):
    x, z, w = 11.4, 8, C('white'); p.box(w, x - 2, 15, z - 2, x + 2, 15.5, z + 2); p.box(C('brown'), x - 1.5, 15.5, z - 1.5, x + 1.5, 19, z + 1.5)
    for a in ((-2, -2, 2, -1.5), (-2, 1.5, 2, 2), (-2, -1.5, -1.5, 1.5), (1.5, -1.5, 2, 1.5)): p.box(w, x + a[0], 15.5, z + a[1], x + a[2], 19.6, z + a[3])
    p.box(C('light_blue'), x - 2.05, 16.6, z - 2.05, x + 2.05, 17.8, z + 2.05, skip='up down')
    for a in ((2, 16, 3.6, 16.7), (2, 18.2, 3.6, 18.9), (2.9, 16.7, 3.6, 18.2)): p.box(w, x + a[0], a[1], z - .4, x + a[2], a[3], z + .4)
    p.move(*BACK4)
@prop()
def item_books(p):
    for i, (c, r) in enumerate((('red', 4), ('blue', -8), ('green', 10), ('purple', -3))): book(p, 10.4, 15 + i * 1, 6, 4.4, 1, 3.3, C(c), r)
    p.move(*BACK4)
