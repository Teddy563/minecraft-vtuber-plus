"""Room props, and the desk gear of gear.py -> models/bb/*.bbmodel, made in Blockbench (open it and the app first).
Run: python models/bb/build.py [part of a name ...]
New prop: a function with @prop here (or a .bbmodel saved from Blockbench into this folder), then list it in PROPS of src/rooms.js.
Props stand on y 0 with their middle at x 0, z 0 and their front towards +Z; things on a wall have their back at z 0."""
import random, sys
from bb import BB, P, C, W, MY, PROPS, my, prop
from gear import pic, pot, lantern, bear, book


@my
def tv_glow():                          # a sunset over the sea
    im, d = pic(40, 22, '#3a3f8f')
    for y in range(13): k = y / 12; d.line((0, y, 40, y), fill=(int(58 + 197 * k), int(63 + 110 * k), int(143 - 40 * k)))
    d.rectangle((17, 8, 23, 12), fill='#ffe9a8'); d.rectangle((0, 13, 40, 22), fill='#2c4f94')
    for y, w in ((14, 6), (16, 9), (18, 5), (20, 8)): d.line((20 - w // 2, y, 20 + w // 2, y), fill='#ffcf8a')
    d.rectangle((0, 12, 9, 14), fill='#2a3b2a'); d.rectangle((3, 8, 4, 12), fill='#3a2a1c'); d.rectangle((1, 6, 7, 8), fill='#2f5a2a'); d.rectangle((33, 13, 40, 15), fill='#26352a')
    return im

@my
def arcade_glow():
    im, d = pic(16, 16, '#0c0a1e'); r = random.Random(2)
    for _ in range(14): d.point((r.randrange(16), r.randrange(13)), fill='#8fa0ff')
    for x in range(1, 15, 3):
        for y, c in ((2, '#ff5aa0'), (5, '#ffd24a'), (8, '#5ad8ff')): d.rectangle((x, y, x + 1, y + 1), fill=c)
    d.rectangle((6, 13, 8, 14), fill='#7dff7a'); d.point((7, 12), fill='#7dff7a'); d.point((7, 10), fill='white'); return im

def ring(c1, c2):
    im, d = pic(16, 16, '#0d0e12'); d.ellipse((1, 1, 14, 14), outline=c1, width=2); d.line((4, 4, 11, 11), fill=c2); d.line((11, 4, 4, 11), fill=c2); d.rectangle((6, 6, 9, 9), fill='#17181d'); return im
MY['my_fan_a_glow'] = lambda: ring('#ff4fd0', '#5a2a68')
MY['my_fan_b_glow'] = lambda: ring('#45d8ff', '#22506a')

@my
def speaker():
    im, d = pic(16, 16, '#17181c')
    for k, c in ((7, '#2c2f36'), (6, '#0c0d10'), (5, '#3a3d45'), (3, '#22242a'), (1, '#4a4e58')): d.ellipse((7.5 - k, 7.5 - k, 7.5 + k, 7.5 + k), fill=c)
    return im

@my
def art_sunset():
    im, d = pic(32, 24, '#e8845a')
    for y in range(16): d.line((0, y, 32, y), fill=(90 + y * 10, 60 + y * 6, 120 - y * 2))
    d.ellipse((11, 6, 20, 15), fill='#ffd98a'); d.polygon([(0, 16), (8, 8), (15, 16)], fill='#5a3a6a'); d.polygon([(14, 17), (24, 9), (32, 16), (32, 18)], fill='#482e5c'); d.rectangle((0, 16, 32, 24), fill='#2f5a3a')
    for x in range(0, 32, 3): d.rectangle((x, 14 + x % 4, x + 1, 18), fill='#234a30')
    d.line((14, 24, 16, 17), fill='#e8c27a', width=2); return im

@my
def art_bear():
    im, d = pic(16, 24, '#f2c14e'); d.rectangle((0, 18, 16, 24), fill='#d9582f')
    for a in ((3, 6, 12, 15), (2, 4, 5, 7), (10, 4, 13, 7)): d.rectangle(a, fill='#8a5a36')
    d.rectangle((5, 11, 10, 14), fill='#e8cfa0')
    for a in ((5, 9, 5, 10), (10, 9, 10, 10), (7, 11, 8, 12)): d.rectangle(a, fill='#1a1a1a')
    d.rectangle((3, 20, 12, 21), fill='#fff3d0'); return im

@my
def art_sword():
    im, d = pic(16, 24, '#24315c')
    for x, y in ((2, 3), (12, 6), (4, 12), (13, 18), (2, 20), (9, 2)): d.point((x, y), fill='#8fb0ff')
    for i in range(9): d.rectangle((5 + i, 14 - i, 6 + i, 15 - i), fill='#59e0d8'); d.point((5 + i, 14 - i), fill='#c8fff8')
    d.line((3, 13, 7, 17), fill='#2f9a94', width=1); d.line((1, 18, 4, 16), fill='#8a5a2c', width=2); return im

@my
def label():                            # record
    im, d = pic(16, 16, (0, 0, 0, 0))
    for k, c in ((7, '#1d1e23'), (5, '#101114'), (3, '#c23a3a'), (0.6, '#e8d8a0')): d.ellipse((7.5 - k, 7.5 - k, 7.5 + k, 7.5 + k), fill=c)
    return im


SIDES = ('north', 'south', 'east', 'west')

@prop(*[dict(id=c, c=c) for c in ('red', 'light_blue', 'lime', 'white')])
def bed(p, c):                          # the game's bed, pillow at the back (2 blocks long)
    for half, z in (('head', -16), ('foot', 0)):
        t = f'{c}_bed_{half}_'
        p.box(t + 'up', -8, 3, z, 8, 9, z + 16, up=(t + 'up', [0, 0, 16, 16]), down=('bed_down', [0, 0, 16, 16]), east=(t + 'east', [0, 7, 16, 13]), west=(t + 'west', [0, 7, 16, 13]),
              north=('bed_head_north', [0, 7, 16, 13]) if half == 'head' else None, south=(t + 'south', [0, 7, 16, 13]) if half == 'foot' else None)
        for x in (-8, 5): p.box('oak_planks', x, 0, z if half == 'head' else 13, x + 3, 3, z + 3 if half == 'head' else 16, loc=True, skip='up')

@prop()
def pc(p):
    k, g = C('black'), C('gray'); p.box(k, -4.5, 1, -9, 4.5, 21, 9); p.box(g, -3, 21, -7, 3, 21.4, 7)
    for x in (-4, 2):
        for z in (-8, 5): p.box(g, x, 0, z, x + 2, 1, z + 3)
    for i in range(3): p.box(k, -3.2, 1.6 + i * 6.4, 9, 3.2, 7.6 + i * 6.4, 9.3, south=(f'my_fan_{"ab"[i % 2]}_glow', [0, 0, 16, 16]))
    for x in (-4.5, 4): p.box('my_rgb_glow', x, 1, 9, x + .5, 21, 9.4, turn=90)
    for s, f in ((-1, 'west'), (1, 'east')):
        x = s * 4.5; p.box(g, x, 2, -8, x + s * .2, 20, 8); p.box(k, x + s * .2, 11.5, -7.5, x + s * .4, 18.5, -.5, **{f: ('my_fan_b_glow', [0, 0, 16, 16])})
        p.box('my_rgb_glow', x + s * .2, 9, -7, x + s * .5, 10, 7); p.box('cyan_terracotta', x + s * .2, 4, -7, x + s * .5, 8, 4); p.box(k, x + s * .2, 12, 1, x + s * .5, 18, 6)

@prop()
def speaker(p):
    p.box(C('gray'), -6, 0, -5, 6, 22, 5); p.plane('my_speaker', -5, 1, 5, 11, 5.05, [0, 0, 16, 16]); p.plane('my_speaker', -3.5, 13, 3.5, 20, 5.05, [0, 0, 16, 16]); p.box('dark_oak_planks', -6.3, 22, -5.3, 6.3, 23, 5.3)

@prop()
def tv(p):                              # on a low cabinet, 3 blocks wide
    k, w = C('black'), 'dark_oak_planks'; p.box('spruce_planks', -24, 2, -7, 24, 14, 6); p.box(w, -25, 14, -8, 25, 16, 7); p.box(w, -23, 0, -6, 23, 2, 5)
    for x in (-23, -7, 9): p.box(w, x, 3, 6, x + 14, 13, 6.5, loc=True); p.box('iron_block', x + 6, 7, 6.5, x + 8, 8, 7.2)
    p.box(k, -6, 16, -4, 6, 17, 3); p.box(k, -2, 17, -2, 2, 21, 0); p.box(k, -21, 20, -2, 21, 44, 0)
    p.plane('my_tv_glow', -20, 21, 20, 43, .1, [0, 0, 40, 22])
    for a in ((-21, 20, 21, 21), (-21, 43, 21, 44), (-21, 21, -20, 43), (20, 21, 21, 43)): p.box(k, a[0], a[1], 0, a[2], a[3], .6)
    p.box(C('white'), 12, 16, -3, 19, 18, 3); p.box(k, 14, 18, -1, 16, 18.6, 1)

@prop()
def arcade(p):
    c, t, k = C('blue'), C('purple'), C('black')
    for s in (-1, 1):
        for a in ((0, -8, 14, 10), (14, -8, 42, 2), (34, 2, 42, 7)): p.box(c, s * 8, a[0], a[1], s * 10, a[2], a[3])
        p.box(C('yellow'), s * 10, 6, -8, s * 10.1, 8, 10)
    p.box(k, -8, 0, -8, 8, 40, -2); p.box(k, -8, 0, -2, 8, 13, 8); p.box(t, -8, 13, -2, 8, 16, 10); p.box(k, -8, 16, -2, 8, 34, 0)
    p.plane('my_arcade_glow', -8, 17, 8, 33, .5, [0, 0, 16, 16], rot=(-6, 0, 0), org=(0, 17, .5)); p.box(t, -8, 34, -2, 8, 42, 6); p.box('my_rgb_glow', -7, 35.5, 6, 7, 40.5, 6.3)
    p.box(k, -5, 16, 4, -4, 19, 5); p.box(C('red'), -5.6, 19, 3.4, -3.4, 21, 5.6)
    for x, col in ((1, 'lime'), (3.5, 'yellow'), (6, 'red')): p.box(C(col), x - .8, 16, 4, x + .8, 16.6, 5.6)
    p.box('iron_block', -3, 4, 8, 3, 10, 8.3); p.box(C('red'), -2, 7, 8.3, -1, 9, 8.5); p.box(C('red'), 1, 7, 8.3, 2, 9, 8.5)

@prop(dict(id='spruce', w='spruce'), dict(id='birch', w='birch'))
def bookcase(p, w):                     # 2 blocks wide, 3 tall, loose books
    t, r = f'{w}_planks', random.Random(3); p.box(t, -16, 0, -8, 16, 46, -6)
    for x in (-16, 14): p.box(f'stripped_{w}_log', x, 0, -6, x + 2, 46, 6)
    for y in (0, 15, 30, 44): p.box(t, -14, y, -6, 14, y + 2, 5.5)
    for y in (2, 17, 32):
        x = -13.6
        while x < (3 if y == 17 else 11):
            bw, bh, c = r.choice((2, 2.4, 3)), r.choice((8, 9, 10, 11)), r.choice(('red', 'blue', 'green', 'brown', 'purple', 'cyan', 'orange', 'yellow'))
            p.box(W(c), x, y, -4, x + bw, y + bh, 4); p.box(C('white'), x + .3, y + bh - 2.4, 4, x + bw - .3, y + bh - 1.6, 4.1); x += bw + .15
    lantern(p, 9, 17, -1)

@prop()
def bookpile(p):
    for i, (c, r) in enumerate((('red', 5), ('blue', -10), ('brown', 14), ('green', -4), ('purple', 8))): book(p, -5, i * 2.2, -4, 10, 2.2, 8, W(c), r)
    book(p, 7, 0, -2, 9, 2.2, 7, W('cyan'), 40)

def frame(p, art, w, h, wood='dark_oak_planks'):   # centre at y 0
    x, y = w / 2, h / 2; p.box(wood, -x - 1, -y - 1, 0, x + 1, y + 1, .6); p.plane(art, -x, -y, x, y, .65, [0, 0, w, h])
    for a in ((-x - 1, -y - 1, x + 1, -y), (-x - 1, y, x + 1, y + 1), (-x - 1, -y, -x, y), (x, -y, x + 1, y)): p.box(wood, a[0], a[1], .6, a[2], a[3], 1.4)
@prop()
def poster_sunset(p): frame(p, 'my_art_sunset', 32, 24)
@prop()
def poster_bear(p): frame(p, 'my_art_bear', 16, 24, 'spruce_planks')
@prop()
def poster_sword(p): frame(p, 'my_art_sword', 16, 24)
@prop()
def plush(p): bear(p, 0, 0, 0, 1.6, W('blue'))

@prop()
def jukebox(p):
    p.box('jukebox_side', -8, 0, -8, 8, 16, 8, loc=True, up=('jukebox_top', [0, 0, 16, 16]), down=None)
    p.box('my_label', -6, 16.6, -6, 6, 16.6, 6, skip='north south east west down', up=('my_label', [0, 0, 16, 16])); p.box(C('black'), -4, 16, -4, 4, 16.5, 4)
    p.box('iron_block', 6, 16, -7, 7.4, 18, -5.6); p.box('iron_block', 2.4, 17.2, -6.6, 6, 17.8, -6); p.box(C('gray'), 2, 16.7, -6.6, 2.8, 17.8, -2)

@prop(dict(id='red', a='red', b='white'), dict(id='blue', a='blue', b='light_blue'), dict(id='gray', a='light_gray', b='white'))
def rug(p, a, b):                       # 4 x 3 blocks of carpet with fringes
    p.box(W(a), -32, 0, -24, 32, 1, 24); p.box(W(b), -28, 1, -20, 28, 1.1, 20, skip='down'); p.box(W(a), -25, 1.1, -17, 25, 1.2, 17, skip='down')
    for z in range(-23, 23, 3):
        for s in (-32, 33): p.box(W('white'), s - 1, 0, z, s, .6, z + 1.6)

@prop()
def floorlamp(p):
    p.box('dark_oak_planks', -4, 0, -4, 4, 2, 4); p.box('stripped_dark_oak_log', -1, 2, -1, 1, 30, 1); p.box('shroomlight', -5, 30, -5, 5, 40, 5)
    for y in (30, 40): p.box('dark_oak_planks', -6, y - 1, -6, 6, y, 6)
    for x in (-6, 5):
        for z in (-6, 5): p.box('dark_oak_planks', x, 30, z, x + 1, 39, z + 1)

@prop()
def lanternchain(p):                    # hangs down from y 0
    for a, u in ((45, 0), (-45, 3)): p.plane('iron_chain', -1.5, -16, 1.5, 0, 0, [u, 0, u + 3, 16], rot=(0, a, 0), org=(0, 0, 0))
    lantern(p, 0, -25, 0)

@prop()
def plant_pot(p): pot(p, 0, 0, 0, 'red_tulip')
@prop(dict(id='azalea', t='flowering_azalea_leaves'), dict(id='oak', t='oak_leaves'))
def tub(p, t):                          # bush in a big terracotta tub
    c = 'terracotta'; p.box(c, -7, 0, -7, 7, 10, 7); p.box(c, -8, 10, -8, 8, 13, 8, up='dirt'); p.box('oak_log', -2, 13, -2, 2, 20, 2, skip='down'); p.box(t, -8, 18, -8, 8, 32, 8); p.box(t, -5, 32, -5, 5, 37, 5)
@prop()
def fern(p): p.box('quartz_block_bottom', -7, 0, -7, 7, 14, 7); p.box('dirt', -6, 14, -6, 6, 14.2, 6); p.cross('large_fern_bottom', 0, 14, 0); p.cross('large_fern_top', 0, 30, 0)

@prop()
def chest(p):                           # built from planks: the game's chest is not a block texture
    w, f = 'oak_planks', 'dark_oak_planks'; p.box(w, -6, 1, -6, 6, 9, 6); p.box(w, -6, 10, -6, 6, 13, 6)
    for y0, y1 in ((0, 1), (9, 10), (13, 14)): p.box(f, -7, y0, -7, 7, y1, 7)
    for x in (-7, 6):
        for z in (-7, 6): p.box(f, x, 1, z, x + 1, 9, z + 1); p.box(f, x, 10, z, x + 1, 13, z + 1)
    p.box('iron_block', -1, 7, 6, 1, 11, 8)

@prop()
def shelf(p):                           # gaming wall shelf
    w = 'dark_oak_planks'
    for y in (0, 22):
        p.box(w, -26, y, 0, 26, y + 2, 9)
        for x in (-23, 21): p.box('spruce_log', x, y - 4, 0, x + 2, y, 5, skip='up')
    for i, (c, h) in enumerate((('red', 10), ('blue', 9), ('green', 11), ('yellow', 9), ('purple', 10))): p.box(W(c), -24 + i * 2.6, 2, 1, -21.6 + i * 2.6, 2 + h, 8)
    bear(p, -3, 2, 4, .9); p.box(C('white'), 6, 2, 1, 16, 5, 8); p.box('my_rgb_glow', 7, 3, 8, 11, 3.6, 8.2); p.box(C('black'), 17.5, 2, 2, 24, 8, 8); p.plane('my_arcade_glow', 18, 2.4, 23.5, 7.6, 8.1, [0, 0, 16, 16])
    pot(p, -20, 24, 4.5, 'dandelion'); p.box('diamond_block', -9, 24, 1, -3, 30, 7, loc=True); lantern(p, 20, 24, 4.5)

@prop(*[dict(id=c, c=c) for c in ('white', 'red', 'blue')])
def curtains(p, c):                     # either side of a 3 block window, 3 blocks tall
    p.box('stripped_dark_oak_log', -34, 47, 2, 34, 49, 4, ax='x')
    for s in (-1, 1):
        p.box('gold_block', s * 34, 46.5, 1.5, s * 36, 49.5, 4.5)
        for i in range(4): x = s * (32 - i * 3); p.box(W(c), x, 2, 1 + i % 2, x - s * 3, 47, 4 + i % 2)
        p.box(W('yellow'), s * 33, 20, .8, s * 19.5, 22, 5.2)

@prop(dict(id='spruce', w='spruce_planks', f='dark_oak_planks'), dict(id='birch', w='birch_planks', f='oak_planks'))
def wardrobe(p, w, f):
    p.box(w, -14, 2, -7, 14, 44, 7, skip='down'); p.box(f, -15, 44, -8, 15, 47, 8); p.box(f, -15, 0, -8, 15, 3, 8)
    for s in (-1, 1):
        p.box(f, s * .6, 4, 7, s * 13.4, 43, 7.5); p.box('gold_block', s * 1.2, 21, 7.5, s * 2.2, 25, 8.6)
        for y in (6, 25): p.box(w, s * 2.6, y, 7.5, s * 11.4, y + 16, 7.9, turn=90)

@prop()
def guitar(p):                          # leaning on its stand
    k = C('black'); p.box(k, -5, 0, -4, 5, 1, -2); p.box(k, -.6, 0, -4, .6, 18, -3)
    for x in (-4, 3): p.box(k, x, 0, -3, x + 1, 1, 5); p.box(k, x, 1, 4, x + 1, 5, 5)
    p.group('body', (0, 4, 0), (-8, 0, 0)); w, s = 'dark_oak_planks', 'acacia_planks'
    for a in ((-6, 4, 6, 11), (-4.5, 11, 4.5, 14), (-5.2, 14, 5.2, 19)): p.box(s, a[0], a[1], 0, a[2], a[3], 3)
    for x in (-7, 6): p.box(s, x, 5, 0, x + 1, 10, 3)
    p.box(w, -2, 11.5, 3, 2, 15.5, 3.1); p.box(w, -2.5, 6.5, 3, 2.5, 7.5, 3.6); p.box(w, -1, 15, 2.6, 1, 34, 3.8); p.box(s, -1.8, 34, 2, 1.8, 39, 3.6)
    for i in range(3): p.box(C('white'), -.7 + i * .6, 7, 3.8, -.5 + i * .6, 37, 3.95)
    for y in (35, 37): p.box('iron_block', -3, y, 2.4, -1.8, y + 1, 3.4); p.box('iron_block', 1.8, y, 2.4, 3, y + 1, 3.4)

@prop(*[dict(id=n, c=c) for n, c in dict(gray='light_gray', white='white', red='red').items()])
def sofa(p, c):                         # 3 blocks wide
    w = W(c); p.box(w, -20, 3, -8, 20, 9, 9); p.box(w, -24, 3, -12, 24, 22, -6)
    for s, cu in ((-1, 'orange'), (1, 'cyan')):
        p.box(w, s * 20, 3, -6, s * 24, 14, 10); p.box(w, s * .3, 9, -6, s * 19.7, 12, 10); p.box(W(cu), s * 9, 12, -6, s * 18, 20, -3, rot=(-15, 0, 0))
        for z in (-11, 5): p.box('dark_oak_log', s * 20.5, 0, z, s * 23.5, 3, z + 3)

@prop()
def coffeetable(p):
    w = 'dark_oak_planks'; p.box('quartz_block_bottom', -16, 9, -9, 16, 11, 9); p.box(w, -14, 0, -7, -11, 9, 7); p.box(w, 11, 0, -7, 14, 9, 7); p.box(w, -11, 3, -6, 11, 4.5, 6)
    book(p, -12, 11, -4, 9, 2, 7, W('orange'), 12); pot(p, 7, 11, 0, 'azure_bluet')

@prop()
def minecart(p):                        # full of ore, on a piece of track
    for z in (-12, -4, 4, 12): p.box('oak_planks', -8, 0, z - 1.5, 8, 1, z + 1.5)
    for x in (-6.5, 4.5): p.box('iron_block', x, 1, -16, x + 2, 2, 16)
    k = 'cyan_terracotta'; p.box(k, -8, 4, -10, 8, 6, 10)
    for s in (-1, 1):
        p.box(k, s * 6, 6, -10, s * 8, 14, 10); p.box(k, -6, 6, s * 8, 6, 14, s * 10)
        for z in (-8, 4): p.box(C('black'), s * 4, 2, z, s * 6, 5, z + 4)
    for i, (x, z, t) in enumerate(((-5, -7, 'raw_iron_block'), (-1, -6, 'diamond_block'), (2, -2, 'coal_block'), (-5, 0, 'raw_gold_block'), (0, 2, 'raw_iron_block'), (-4, 3, 'emerald_block'))): p.box(t, x, 9, z, x + 5, 14.5 + i % 3, z + 5, rot=(8 * (i % 2), i * 17, 6))

@prop()
def pickaxe(p):                         # leaning on something behind it
    t = 'diamond_block'; p.group('lean', (0, 0, 0), (-14, 0, 8)); p.box('stripped_oak_log', -.8, 0, -.8, .8, 22, .8); p.box(t, -3, 20, -1, 3, 23, 1)
    for s in (-1, 1): p.box(t, s * 3, 18.6, -.9, s * 7, 21.6, .9); p.box(t, s * 7, 16, -.8, s * 9, 19.6, .8)

@prop()
def surfboard(p):                       # standing in the sand
    a = C('light_blue'); p.group('lean', (0, 0, 0), (-8, 0, 6))
    for b in ((-6, 4, 6, 44), (-4.5, 0, 4.5, 4), (-4.5, 44, 4.5, 49), (-2.5, 49, 2.5, 52)): p.box(a, b[0], b[1], -1, b[2], b[3], 1)
    p.box(C('white'), -1.5, 0, -1.1, 1.5, 51, 1.1)
    for y in (16, 30): p.box(C('orange'), -6.1, y, -1.2, 6.1, y + 4, 1.2)

@prop()
def parasol(p):
    p.box('stripped_birch_log', -1, 0, -1, 1, 42, 1); p.group('tilt', (0, 40, 0), (6, 0, 8))
    for i in range(-3, 3):
        for j in range(-3, 3): d = max(abs(i + .5), abs(j + .5)); p.box(W('white' if (i + j) % 2 else 'red'), i * 7, 43 - d * 2, j * 7, i * 7 + 7, 45 - d * 2, j * 7 + 7)

@prop()
def beachchair(p):
    w = 'stripped_birch_log'
    for s in (-1, 1):
        p.box(w, s * 8, 6, -8, s * 10, 8, 18, ax='z')
        for z in (14, -8): p.box(w, s * 8, 0, z, s * 10, 6, z + 2)
    for i in range(6): p.box(W('light_blue' if i % 2 else 'white'), -8, 7, -6 + i * 4, 8, 8.4, -2 + i * 4)
    p.group('back', (0, 7, -6), (-35, 0, 0))
    for i in range(5): p.box(W('white' if i % 2 else 'light_blue'), -8, 7 + i * 4, -7.4, 8, 11 + i * 4, -6)
    for s in (-1, 1): p.box(w, s * 8, 7, -8, s * 10, 28, -6)

@prop()
def brazier(p):                         # nether fire bowl
    b = 'polished_blackstone'; p.box(b, -5, 0, -5, 5, 3, 5); p.box('polished_basalt_side', -2.5, 3, -2.5, 2.5, 12, 2.5); p.box(b, -6, 12, -6, 6, 14, 6); p.box('magma', -6, 14, -6, 6, 16.4, 6)
    for s in (-1, 1): p.box(b, s * 6, 13, -8, s * 8, 18, 8); p.box(b, -6, 13, s * 6, 6, 18, s * 8)
    p.cross('fire_0', 0, 16, 0)

@prop()
def swords(p):                          # crossed on a wall, centre at y 0
    p.box('dark_oak_planks', -6, -6, 0, 6, 6, .6)
    for s, z, t in ((1, 1.2, 'diamond_block'), (-1, 2.8, 'gold_block')):
        for m, x, y0, y1, d in ((t, 1.5, -6, 18, .5), (t, .7, 18, 20, .5), ('dark_oak_planks', 4.5, -8, -6, .8), ('stripped_oak_log', 1, -14, -8, .6), (t, 1.4, -16, -14, .8)): p.box(m, -x, y0, z - d, x, y1, z + d, rot=(0, 0, s * 45), org=(0, 0, z))

@prop()
def kitchen(p):                         # counter with sink and stove, and a fridge: 3 blocks wide
    k, i, g = C('black'), 'iron_block', C('gray'); p.box('quartz_block_bottom', -24, 2, -8, 8, 14, 7); p.box(g, -24, 0, -8, 24, 2, 6); p.box('polished_andesite', -24, 14, -8, 8, 16, 8)
    for x in (-23, -12): p.box(C('white'), x, 3, 7, x + 10, 13, 7.5); p.box(i, x + 3, 11, 7.5, x + 7, 12, 8.2)
    p.box(k, -1, 3, 7, 7, 13, 7.5); p.plane('furnace_front_on', -1, 3.5, 7, 10.5, 7.6, [3, 9, 13, 16])
    for x in (0, 4):
        for z in (-5, 1): p.box(k, x, 16, z, x + 2.5, 16.3, z + 2.5)
    p.box(g, -20, 16, -5, -12, 16.2, 3); p.box(i, -17, 16, -7, -15, 22, -6); p.box(i, -17, 21, -6, -15, 22, -2); p.box(i, 9, 2, -8, 24, 40, 7)
    for y0, y1 in ((3, 24), (25, 39)): p.box(C('white'), 9.5, y0, 7, 23.5, y1, 8); p.box(g, 11, y0 + 3, 8, 12, y1 - 3, 9)

@prop(*[dict(id=w, w=w) for w in ('oak', 'spruce', 'dark_oak')])
def door(p, w):                         # the game's door in a frame, against a wall
    p.box(C('black'), -8, 0, .1, 8, 32, .4, skip='north east west up down')
    for y, t in ((0, 'bottom'), (16, 'top')): p.plane(f'{w}_door_{t}', -8, y, 8, y + 16, 1.2, [0, 0, 16, 16])
    for x in (-10, 8): p.box(f'stripped_{w}_log', x, 0, 0, x + 2, 34, 2)
    p.box(f'stripped_{w}_log', -8, 32, 0, 8, 34, 2, ax='x')

@prop()
def ladder(p):                          # 4 blocks of rope ladder against a wall
    for x in (-7, 5): p.box('stripped_spruce_log', x, 0, 0, x + 2, 64, 2)
    for y in range(4, 64, 8): p.box('stripped_oak_log', -5, y, .4, 5, y + 1.6, 1.6, ax='x')

@prop()
def hammock(p):                         # between two posts, 4 blocks
    for s in (-1, 1): p.box('spruce_log', s * 32, 0, -2, s * 36, 34, 2); p.box(W('white'), s * 33, 27, -.5, s * 25, 28, .5, rot=(0, 0, s * 20), org=(s * 33, 28, 0))
    for i, y in zip(range(-5, 5), (24, 20.5, 18, 16.6, 16, 16, 16.6, 18, 20.5, 24)): p.box(W('red' if i % 2 else 'white'), i * 5.2, y, -9, i * 5.2 + 5.2, y + 1.6 + (y > 17) * 2, 9)
    p.box(W('light_blue'), -17, 20, -7, -9, 23, 7, rot=(0, 0, -15))


if __name__ == '__main__':
    bb = BB()
    for name, (f, args) in PROPS.items():
        if sys.argv[1:] and not any(a in name for a in sys.argv[1:]): continue
        p = P(name); f(p, **args); p.save(bb)
