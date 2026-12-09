"""Four themed rooms: cabin, bedroom, wizard, treehouse. Run build.py, not this file; the props and helpers live there.
Materials: '!' prefix = glow, '~' prefix = view (window views / backdrops: mostly self-lit)."""
import math
import numpy as np
from build import *


# ============================================================ log cabin
def cabin():
    m = Model('room_cabin'); B = m.box; X, Z0 = 92, -104; r = np.random.default_rng(11); bk, lf, rt = walls(m, X, Z0)
    floor(m, X, Z0, 'board.boards')
    for y in range(G, 90, 8):                                                     # stacked logs
        o = (y - G) // 8 % 2 * 12
        for b, u0, u1 in ((bk, -92, 92), (lf, -62, 104), (rt, -104, 62)):
            u = u0 - o
            while u < u1:
                a, e = max(u, u0), min(u + 44, u1); u += 44
                b(a, y, -4, e, y + 8, 1.5, 'logc@-1.2', skip='kb'); b(a, y + .6, 1.5, e, y + 7.4, 3, 'logc.log', var=3, skip='kb'); b(a, y + 2, 3, e, y + 6, 3.8, 'logc.log@.5', var=3, skip='kb')
    for x in (-X, X):
        B(x - 7, G, Z0 - 2, x + 7, 90, Z0 + 8, 'logc.bark')
        for y in range(G, 90, 8): B(x - 8, y + 1, Z0 + 5, x + 8, y + 7, Z0 + 9, 'logc.ring')
    for x in (-58, 58): B(x - 4, 46, Z0, x + 4, 53, 14, 'logc.planks@-.4'); B(x - 5, 40, Z0 + 3, x + 5, 46, Z0 + 8, 'logc')
    B(-X, 53, -78, X, 59, -71, 'logc.log@-.3')
    # fireplace, left
    f = at(m, -54, G, Z0 + 3)
    f(-26, 0, 0, -13, 34, 20, 'stone.stone'); f(13, 0, 0, 26, 34, 20, 'stone.stone@-.1'); f(-13, 24, 0, 13, 34, 20, 'stone.stone@.1'); f(-13, 0, 0, 13, 24, 4, 'char.brick@-1.4')
    for i in range(-2, 3): f(i * 5.2 - 2.4, 22 + (1.8 if i == 0 else 0), 20, i * 5.2 + 2.4, 28.5 + (2 if i == 0 else 0), 21.2, 'stone@' + str(.4 if i % 2 else 1.2), rot=[('z', -i * 6, (i * 5.2, 22, 0))])
    f(-32, -.1, -2, 32, 2, 30, 'stone.stone@.4'); f(-30, 34, -1, 30, 38, 23, 'logc.planks@-.6', faces={'t': 'logc'}); f(-18, 38, 0, 18, 100, 13, 'stone.stone', var=2)
    for x in (-24, 24): f(x - 2, 29, 18, x + 2, 34, 23, 'logc@-.6')
    for i, x in enumerate((-7, 0, 6)): f(x - 8, 2 + (i == 1) * 3.4, 8 + i * 2, x + 8, 5.4 + (i == 1) * 3.4, 11.4 + i * 2, 'bark.bark', rot=[('y', (i - 1) * 24, (x, 0, 9 + i * 2)), ('z', (i - 1) * 8, (x, 3, 0))])
    f(-11, 2, 6, 11, 3, 18, '!fire.fire@-1'); f(-10, 2, 4.5, 10, 11, 6, '!fire.fire@-1.2')
    for x, h, w, z in ((-6, 9, 2, 8), (-3, 14, 2.6, 10), (1, 17, 3, 9), (5, 12, 2.4, 11), (8, 7, 1.6, 9), (-9, 6, 1.6, 10)):
        f(x - w, 3, z - w / 2, x + w, h, z + w / 2, '!fire.fire'); f(x - w * .5, 4, z - w / 2 - .4, x + w * .5, h * .72, z + w / 2 + .4, '!fire.fire@1.2'); f(x - w * .4, h, z - .6, x + w * .5, h + 2.4, z + .6, '!fire@-1')
    for x in range(-12, 13, 4): f(x - .4, 2, 21, x + .4, 9, 21.8, 'char')                # fire guard
    f(-13, 8.6, 20.9, 13, 9.4, 21.9, 'char')
    for x in (-24, -16): jar(f, x, 38, 14)
    candle(f, 22, 38, 14, 6); candle(f, 17.5, 38, 16, 3.5); f.sub(-6.5, 38, 15, 8, .42); bear(f.sub(9, 38, 15, 0, .45), scarf='red')
    picture(f, -11, 45, 22, 16, 'bearpic', z=13)
    f(-13, 39, 13, -2, 40, 19, 'white'); f(-12, 40, 14, -3, 46.5, 18, 'cream'); f(-9.5, 41.2, 18, -5.5, 45.2, 18.2, 'char'); f(-7.8, 43, 18.2, -7.2, 45, 18.4, 'sunf')       # mantel clock
    # firewood, left of the hearth
    for i in range(3):
        for j in range(4 - i): x = -90 + j * 5 + i * 2.5; B(x, G + i * 4.6, -98, x + 4.6, G + 4.6 + i * 4.6, -72, 'bark.bark', faces={'f': 'plank.ring'})
    # window, right
    window(bk, 24, 10, 46, 38, '~snowview', 'logc.planks@-.4', 2, 2, 3.4)
    bk(17, 5, 11.6, 77, 7, 13, 'snow', skip='k')
    for s, x in ((1, 18), (-1, 76)):                                              # plaid curtains
        for k in range(3): bk(x + s * k * 2.6 - 1.4, 8 + (0 if k < 2 else 6), 8 + k % 2, x + s * k * 2.6 + 1.4, 53, 10 + k % 2, 'red.plaid')
        bk(x - 4, 24, 8.5, x + 4, 26, 11.5, 'gold')
    bk(12, 53, 8.4, 82, 54.6, 10, 'char')
    bk(20, G, 4, 74, 2, 17, 'board.crate@-.4'); bk(19, 2, 4, 75, 4, 18, 'red.plaid'); bk.sub(24, 4, 10)          # window bench with cushions
    bk(22, 4, 9, 33, 12, 13, 'teal', rot=[('x', -14, (0, 4, 9))]); bk(62, 4, 9, 73, 12, 13, 'cream.stripes', rot=[('x', -14, (0, 4, 9))]); jar(bk, 66, 4, 16, .8); jar(bk, 59, 4, 14, .8)
    # right wall: bookshelf, snowshoe pictures
    s = rt.sub(-82, G, 4); bookshelf(s, 36, 50, 10, 4, 'board', r, ['red', 'blue', 'teal', 'olive', 'maroon', 'wood']); jar(s, -10, 53, 6); plant(s, 8, 53, 6, .8)
    picture(rt, -58, 24, 20, 15, 'honeypic', z=3.6)
    # left wall: mounted fish + hills picture
    p = lf.sub(84, 32, 4); p(-15, -6, 0, 15, 7, 1.4, 'board@-.8'); p(-14, -5, 1.4, 14, 6, 2, 'board@.6')
    p(-9, -2.6, 2, 8, 3.4, 5, 'mint', faces={'t': 'mint@-1', 'b': 'cream@1'}); p(-7, -3, 2.6, 6, -1, 5.2, 'cream@.6'); p(8, -1.6, 2, 11, 2.6, 4.6, 'mint@.6'); p(9, 1, 4.6, 10, 2, 5, 'char@-1'); p(-12, -1, 2.6, -9, 1.6, 4.4, 'mint@-.4'); p(-14, 0, 2.8, -11.4, 4.6, 4, 'mint@-.8'); p(-14, -4, 2.8, -11.4, .4, 4, 'mint@-.8'); p(-3, 3.4, 3, 4, 5.6, 4, 'mint@-1'); p(1, -1.4, 5, 5, .6, 6, 'mint@-.8')
    antlers(lf.sub(58, 34, 4, 0, 1.1)); picture(lf, 30, 22, 18, 14, 'hills', z=3.6)
    wreath(bk.sub(84, 40, 4, 0, .9)); skis(at(m, 85, G, -92, -30))
    for i, (x, mt) in enumerate(((-21, 'red'), (-14, 'teal'), (14, 'red'))): stocking(f.sub(x, 35, 22.4), mt)
    kettle(f.sub(-20, 2, 24, 0, 1)); mug(f.sub(-10, 2, 26, 20)); pumpkin(f.sub(25, 38, 18, 0, .5))
    stump_axe(at(m, -45, G, -31, 160, .8)); boots(at(m, 50, G, -55, -25, .9), 'copper')
    knit_basket(at(m, 44, G, -33, 0, .85)); log_basket(at(m, -85, G, -72, 60)); gift(at(m, 85, G, -44, 10)); gift(at(m, 82, 0, -44, 30, .6), 'red', 'cream@1')
    # lanterns + pennant of fairy lights
    for x, z, y in ((-58, -62, 27), (58, -70, 29)): lantern(at(m, 0, 0, 0), x, y, z, 47)
    rope(m, (-30, 51, Z0 + 5), (14, 51, Z0 + 5), 5, .5, 'char', 8, ('!amber', '!fire'))
    # mid distance: rug, big bear, armchair, honey crate
    B(-48, G, -84, 48, G + .25, -22, 'maroon', faces={'t': 'rugred'}, skip='b')
    bear(at(m, 68, G, -52, -38, 1.15), scarf='red.plaid')
    c = at(m, 52, G, -74, -20); c(-7, 0, -5, 7, 9, 5, 'board.crate'); jar(c, -3.5, 9, 0); jar(c, 3.5, 9, 1); jar(c, 0, 16.2, 0, .9)
    c = at(m, -66, G, -46, 42)                                                     # armchair
    c(-10, 3, -9, 10, 9, 9, 'maroon.fur'); c(-10, 9, -9, 10, 27, -4, 'maroon.quilt', rot=[('x', -8, (0, 9, -9))]); c(-8, 9, -5, 8, 11.5, 9.5, 'maroon.quilt@.4')
    for q in (-1, 1): c(q * 8, 3, -9, q * 13, 16, 9, 'maroon.fur@-.2'); c(q * 8, 16, -8, q * 13.5, 18, 9.5, 'maroon@.5'); [c(q * 9, 0, z, q * 11.5, 3, z + 2.5, 'logc@-1') for z in (-8, 6)]
    c(-13.8, 12, -3, -7.5, 18.4, 6, 'teal.plaid'); c(-13.9, 6, -3, -13, 18, 6, 'teal.plaid'); c(-5, 11.5, -4, 5, 19, -1, 'cream.stripes', rot=[('x', -16, (0, 11, -4))])
    c = at(m, -88, G, -62); c(-5, 0, -5, 5, 11, 5, 'board@-.4'); c(-6, 11, -6, 6, 12.5, 6, 'board@.6'); lantern(c, 0, 13.8, 0, 25); c(-.8, 25, -2, .8, 25.8, 2, 'char')
    return m


# ============================================================ gamer bedroom
def bedroom():
    m = Model('room_bedroom'); B = m.box; X, Z0 = 92, -104; r = np.random.default_rng(5); bk, lf, rt = walls(m, X, Z0)
    floor(m, X, Z0, 'plum.boards')
    for b, u0, u1 in ((bk, -92, 92), (lf, -62, 104), (rt, -104, 62)):
        for u in range(u0, u1, 32):
            e = min(u + 32, u1)
            for y in (26, 58): b(u, y, -2, e, y + 32, 0, 'indigo.wallp', skip='kb', var=2)
            b(u, G, -2, e, 26, 0, 'indigo.wallp@-.5', skip='kb', var=2); b(u, G, 0, e, G + 4, 1.4, 'plum@1')
        n = (u1 - u0) // 8                                                         # RGB strip under a ledge
        for i in range(n):
            b(u0 + i * 8, 54, 0, u0 + i * 8 + 8, 56, 3.5, 'plum@-.4', skip='k'); b(u0 + i * 8, 53, 1.4, u0 + i * 8 + 8, 54, 2.8, ['!pink', '!pink', '!violet', '!violet', '!blue', '!cyan', '!cyan', '!blue', '!violet'][i % 9], skip='k')
    for x in (-X, X): B(x - 2, G, Z0 - 1, x + 2, 90, Z0 + 2, 'plum')
    # bed, left
    b = at(m, -72, G, -98)
    b(-18, 0, -2, 18, 30, 1, 'plank.planks@-.7'); b(-19, 30, -2.5, 19, 32, 2, 'plank'); b(-18, 3, 1, 18, 8, 58, 'plank.planks@-.9'); b(-18, 0, 56, 18, 13, 59, 'plank.planks@-.7'); b(-17, 8, 1, 17, 12.5, 57, 'white@-.4')
    b(-17.6, 8.4, 18, 17.6, 14, 57.2, 'blue.stars@-1'); b(-17.8, 11, 14, 17.8, 14.4, 20, 'cyan@-.8'); b(-17.9, 5, 24, -17.3, 13, 52, 'blue@-1'); b(17.3, 5, 24, 17.95, 13, 52, 'blue.stars@-1')
    for x in (-15, 1): b(x, 12.5, 3, x + 14, 18.5, 8, 'white.quilt', rot=[('x', -24, (0, 12.5, 3))])
    bear(b.sub(6, 13.5, 19, 24, .95), scarf='bubble')
    for k in range(6): b(17.96, 2, 3 + k * 9, 18.2, 3, 10 + k * 9, '!violet')                         # under-bed glow
    # posters + figure shelf above the bed
    picture(bk, -86, 16, 20, 26, 'postersword', 'char@-.5'); picture(bk, -60, 18, 20, 26, 'posterbear', 'char@-.5'); picture(lf, 66, 16, 24, 28, 'posterland', 'char@-.5')
    sh = bk.sub(-27, 30, 0); sh(-9, 0, 0, 9, 1.6, 8, 'plank'); sh(-9, -13, 0, 9, -11.4, 8, 'plank')
    for x, col, h, d in ((-6, 'red', 'copper', 'blue'), (0, 'mint', 'cream', 'char'), (6, 'violet', 'sunf', 'plum')):
        q = sh.sub(x, 1.6, 4); q(-2, 0, -2, 2, .6, 2, 'char'); q(-1.3, .6, -.7, 1.3, 3.2, .7, d); q(-1.4, 3.2, -.8, 1.4, 6.4, .8, col); q(-1.8, 6.4, -1.7, 1.8, 10, 1.7, h); q(-2, 9, -1.9, 2, 10.6, 1.4, d); q(-2.4, 3.4, -.6, -1.4, 6.4, .6, col); q(1.4, 4.4, -.6, 2.4, 6.4, 3, col)
    for x, t in ((-6, 'bubble'), (-3.5, 'rug'), (-1, 'sunf'), (1.5, 'mint')): sh(x, -11.4, 1, x + 2.2, -5, 6, t + '.spine')
    jar(sh, 6, -11.4, 4, .8)
    # city window, right
    window(bk, 20, 8, 46, 38, '~city', 'plum', 2, 1, 0)
    for s, x in ((1, 11), (-1, 75)):
        for k in range(4): bk(x + s * k * 2.4 - 1.3, G + 2, 5 + k % 2 * 1.2, x + s * k * 2.4 + 1.3, 50, 6.6 + k % 2 * 1.2, 'bubble@' + ('-.8' if k % 2 else '-.2'))
    bk(8, 50, 4.5, 78, 51.4, 8.5, 'plum@.6'); plant(bk, 27, G, 14, 1.05, 'mint'); bk(38, 2.6, 2, 42, 6.6, 6, 'copper'); bk(39, 6.4, 3, 41, 12, 5, 'leaf@-.4'); bk(37.6, 8, 3.4, 39, 11, 4.6, 'leaf'); bk(41, 9, 3.4, 42.4, 12, 4.6, 'leaf')
    # PC corner, right: L of desk along the wall, monitors turned towards the room
    d = at(m, 74, G, -80, -52)
    d(-26, 15, -11, 26, 17, 10, 'char', faces={'t': 'char.desk'}); d(-26, 14.6, 9.7, 26, 15.2, 10.3, '!pink')
    for x in (-24, 22): d(x, 0, -9, x + 2, 15, 9, 'char')
    d(-12, 22, -7, 14, 38, -5.4, 'char'); d(-11, 23, -5.4, 13, 37, -5.2, 'char', faces={'f': '~game'}); d(-1, 17, -8, 3, 24, -6, 'char'); d(-5, 17, -9, 7, 17.6, -3, 'char')
    d(-26, 22, -2, -14, 38, -.6, 'char', rot=[('y', 24, (-14, 0, -6))]); d(-25, 23, -.6, -15, 37, -.4, 'char', faces={'f': '~chat'}, rot=[('y', 24, (-14, 0, -6))])
    d(-8, 17, 0, 8, 17.8, 5.5, 'char')
    for j in range(3): d(-7.6, 17.8, .4 + j * 1.7, 7.6, 18.2, 1.7 + j * 1.7, ['!pink', '!violet', '!cyan'][j])
    d(17, 17, -9, 25, 33, 7, 'char', faces={'f': 'char', 'l': 'char.panel'}); d(18, 18.4, 7, 24, 23.6, 7.2, '!cyan.swirl'); d(18, 25, 7, 24, 30.4, 7.2, '!pink.swirl')      # PC tower with fans
    d(17.5, 33, -4, 24, 34, 3, 'plum'); bear(d.sub(21, 34, 0, 10, .36), hat=None); d(10, 17, 2, 13, 18.2, 6, 'char'); d(12, 17, -2, 15, 21, 1, 'white.mug')
    # neon controller sign on the right wall + poster
    nx = rt.sub(-99, 34, 0.6); sign = ['..####....####..', '.##..######..##.', '##.#......##..##', '#.###....#..#..#', '##.#......##..##', '#......##......#', '#...########...#', '##.##......##.##', '.###........###.']
    for j, row in enumerate(sign):
        for i, ch in enumerate(row):
            if ch == '#': nx(i * 1.5, 14 - j * 1.5, 0, i * 1.5 + 1.5, 15.5 - j * 1.5, 1.2, '!cyan' if 2 <= i <= 13 and 2 <= j <= 4 else '!pink', skip='k')
    # glow stars
    for x, y in ((-40, 47), (-30, 50), (-20, 46), (72, 47), (84, 40), (80, 48)): bk(x - .5, y - 1.5, 0, x + .5, y + 1.5, .3, '!sunf'); bk(x - 1.5, y - .5, 0, x + 1.5, y + .5, .31, '!sunf')
    speaker(d.sub(-13, 17, 2, 10)); speaker(d.sub(15, 17, 3, -10), '!pink', 11); headset(d.sub(-21, 17, 3, 20)); can(d.sub(9, 17, 6), 'mint'); can(d.sub(11.8, 17, 7.4), 'bubble')
    light_bar(at(m, 89, G, -58, -60), 46, '!violet'); light_bar(at(m, 16, G, -97), 40, '!pink'); guitar(at(m, 46, G, -98, 8, 1.15))
    skateboard(at(m, -40, G, -62, 60)); pizza(at(m, 46, G, -33, 24, .8)); backpack(at(m, 50, G, -70, 20, .9)); gift(at(m, -84, G, -30, 20), 'bubble', 'sunf')
    for i in range(6):                                                              # polaroids pegged on a fairy-light string
        bk(-84 + i * 8, 45.5 - (i % 2), .6, -79 + i * 8, 51 - (i % 2), 1, 'white@.6'); bk(-83.4 + i * 8, 47 - (i % 2), 1, -79.6 + i * 8, 50.4 - (i % 2), 1.2, 'white', faces={'f': ('hills', 'bearpic', 'posterland')[i % 3]})
    rope(m, (-88, 51.5, Z0 + 1.4), (-34, 51.5, Z0 + 1.4), .8, .4, 'char', 12, ('!amber', '!pink'), 1.4)
    for x, y, g in ((0, 0, '!cyan'), (8, 4.6, '!violet'), (8, -4.6, '!pink'), (16, 0, '!blue'), (16, 9.2, '!cyan')):                       # hex light panels
        h = rt.sub(-66 + x, 34 + y, 0); [h(-w, -v, 0, w, v, 1.2 + k * .02, g) for k, (w, v) in enumerate(((4.2, 1.4), (3.4, 2.8), (2.4, 4)))]
    # mid distance: beanbag, fluffy rug, lava lamp stand, cube lights, console
    c = at(m, 62, G, -46, -25); ball(c, 0, 5, 0, 13, 6.5, 12, 'bubble.fur'); ball(c, 0, 13, -5, 9, 8, 6, 'bubble.fur@.3'); c(-1, 20, -6, 1, 22, -4, 'bubble@-1')
    c(-4, 10.5, 2, 4, 12, 6, 'char', rot=[('y', 12, (0, 0, 0))]); c(-5, 10, 4, -3, 12, 8, 'char', rot=[('y', 12, (0, 0, 0))]); c(3, 10, 4, 5, 12, 8, 'char', rot=[('y', 12, (0, 0, 0))]); c(-3, 12, 3, -1.4, 12.4, 4.6, '!cyan', rot=[('y', 12, (0, 0, 0))]); c(1.4, 12, 3, 3, 12.4, 4.6, '!pink', rot=[('y', 12, (0, 0, 0))])
    rug(m, 0, -52, 44, ((1, 'rug.fur'), (.8, 'white.fur'), (.62, 'rug.fur@.4'), (.4, 'bubble.fur')))
    c = at(m, -45, G, -92); c(-6, 0, -6, 6, 12, 6, 'plank.crate'); c(-7, 12, -7, 7, 13.4, 7, 'plank'); c(-2.4, 13.4, -2.4, 2.4, 16, 2.4, 'steel'); c(-2, 16, -2, 2, 25, 2, '!violet.swirl'); c(-1.4, 25, -1.4, 1.4, 27, 1.4, 'steel')
    c = at(m, -58, G, -28, 20)
    for i, (x, y, z, s, g) in enumerate(((0, 0, 0, 9, '!cyan'), (10, 0, -4, 7, '!violet'), (1, 9, -1, 6.5, '!pink'))):
        c(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, g); e = s / 2 + .3
        for p in (-1, 1):
            for q in (-1, 1): c(x + p * e, y - .0, z + q * e, x + p * (e - 1.2), y + s + .3, z + q * (e - 1.2), 'char'); c(x - e, y + (s - .9 if p > 0 else 0), z + q * e, x + e, y + (s + .3 if p > 0 else 1.2), z + q * (e - 1.2), 'char'); c(x + q * e, y + (s - .9 if p > 0 else 0), z - e, x + q * (e - 1.2), y + (s + .3 if p > 0 else 1.2), z + e, 'char')
    c = at(m, 40, G, -60, 15); c(-4, 0, -2.4, -.6, 2, 5, 'red'); c(-4, 2, -2.4, -.6, 4.6, 1, 'red'); c(.8, 0, -1, 4.2, 2, 6.4, 'red'); c(.8, 2, -1, 4.2, 4.6, 2.4, 'red'); c(-4.1, 0, -2.5, -.5, .8, 5.2, 'white'); c(.7, 0, -1.1, 4.3, .8, 6.6, 'white')        # sneakers
    return m


# ============================================================ wizard library
def wizard():
    m = Model('room_wizard'); B = m.box; X, Z0 = 104, -116; r = np.random.default_rng(21); W = at(m, 0, 0, 0); bk, lf, rt = walls(m, X, Z0)
    floor(m, X, Z0, 'purple.checker', var=3)
    for b, u0, u1 in ((bk, -104, 104), (lf, -62, 116), (rt, -116, 62)):
        for u in range(u0, u1, 48):
            e = min(u + 48, u1)
            for y in (G, 42): b(u, y, -2, e, y + 48, 0, 'purple.brick@-.4', skip='kb', var=2)
    # ring of bookcases, stained glass in two of the bays
    Rr = 98
    for a in (-78, -52, -26, 0, 26, 52, 78):
        s = at(m, Rr * math.sin(math.radians(a)), G, -10 - Rr * math.cos(math.radians(a)), -a)
        for q in (-1, 1): s(q * 22 - 2.6, 0, -2, q * 22 + 2.6, 72, 9, 'stone.brick@-.6'); s(q * 22 - 3.6, 0, -2, q * 22 + 3.6, 4, 10, 'stone@.2'); s(q * 22 - 3.6, 60, -2, q * 22 + 3.6, 64, 10, 'gold@-.4')
        s(-22, 62, -2, 22, 70, 8, 'purple.planks')
        if a in (-26, 52):
            s(-20, 0, -2, 20, 72, -1, 'purple.brick@-.2'); s(-15, 13, -1, 15, 61, -.6, 'stone', faces={'f': '~stained'}); s(-18, 9, -1, 18, 13, 5, 'stone@.6')
            for q in (-1, 1): s(q * 15, 13, -1, q * 18, 46, 3, 'stone.brick'); s(q * 13, 46, -1, q * 17, 54, 3, 'stone.brick'); s(q * 8, 54, -1, q * 14, 60, 3, 'stone.brick')
            s(-9, 59, -1, 9, 64, 3, 'stone.brick'); s(-19, 0, 0, 19, 8, 5, 'logc.crate@-.5'); candle(s, -10, 13, 3, 5); candle(s, -13, 13, 3, 3); candle(s, 11, 13, 3, 4)
        else:
            bookshelf(s, 39, 59, 9, 5, 'logc', r, ['red', 'blue', 'teal', 'olive', 'maroon', 'purple', 'plum', 'gold', 'copper', 'mint'], crown=False)
        for q in (-1, 1): s(q * 22 - 1.5, 38, 9, q * 22 + 1.5, 39.4, 13, 'gold'); candle(s, q * 22, 39.4, 11.4, 4)
    # rolling ladder, right
    l = at(m, 62, G, -62, -44); [l(q * 5 - 1, 0, -12, q * 5 + 1, 56, -10, 'logc@.4', rot=[('x', -12, (0, 0, -11))]) for q in (-1, 1)]; [l(-5, y, -11.8, 5, y + 1.6, -10.4, 'logc@.8', rot=[('x', -12, (0, 0, -11))]) for y in range(6, 54, 8)]
    # magic circle glowing on the floor
    rug(m, 0, -56, 47, ((1, 'maroon.fur'), (.95, 'gold'), (.9, 'purple.fur'), (.5, 'gold'), (.46, 'purple.stars')))
    for i in range(24):
        c = at(m, 0, G + .75, -56, i * 15); c(-4.4, 0, 33, 4.4, .12, 34.2, '!violet'); c(-.6, 0, 35.2, .6, .12, 38, '!violet') if i % 2 else c(-1.4, 0, 35.6, 1.4, .12, 37.4, '!cyan')
    # crystal ball table, right mid distance
    c = at(m, 56, G, -48, -20); cyl(c, 0, 0, 3, 0, 12, 'logc@-.4'); cyl(c, 0, 0, 7, 0, 2, 'logc'); cyl(c, 0, 0, 15, 12, 14, 'logc.planks'); cyl(c, 0, 0, 15.6, 11, 13.4, 'purple.stars'); cyl(c, 0, 0, 10, 13, 14.3, 'gold')
    cyl(c, 0, 0, 4.4, 14.3, 16, 'gold'); cyl(c, 0, 0, 3, 16, 17.4, 'gold@.8'); ball(c, 0, 23, 0, 6.4, 6.4, 6.4, '!violet.swirl'); c(-2.6, 25.5, 4.7, -.8, 27.5, 4.9, '!white')
    candle(c, -10, 14.2, 4, 5); candle(c, 10, 14.2, 3, 4); c(4, 14.2, 7, 11, 15.2, 11, 'cream@.6', rot=[('y', 20, (7, 0, 9))]); c(5, 15.2, 8, 7, 15.4, 8.4, 'maroon', rot=[('y', 20, (7, 0, 9))])
    # cauldron + potion rack, left mid distance
    c = at(m, -47, G, -64, 10); ball(c, 0, 10, 0, 11, 8.5, 11, 'char@.3'); cyl(c, 0, 0, 10, 16.5, 19, 'char@1'); cyl(c, 0, 0, 8.4, 18, 19.6, '!green.tank'); [c(x - 1, 0, z - 1, x + 1, 4, z + 1, 'char') for x, z in ((-6, 5), (6, 5), (0, -7))]
    for x, y, z, s in ((-3, 21, 1, 2.6), (3, 24, -2, 2), (0, 28, 1, 1.6), (-2, 32, -1, 1.2), (4, 19.4, 3, 2.6)): c(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, '!green@.5')
    for i in range(3): c(-6.5 + i * 5, 0, 4 + (i % 2) * 2, -3 + i * 5, 4 + i % 2, 8 + (i % 2) * 2, '!fire.fire')
    c(3, 12, -2, 4.4, 34, -.6, 'logc', rot=[('z', -14, (3, 18, 0))])
    c = at(m, -84, G, -58, 48); [c(q, 0, -4, q + 1.6, 34, 4, 'logc@-.5') for q in (-13, 11.4)]
    for y in (6, 18, 30):
        c(-13, y, -4, 13, y + 1.6, 4, 'logc')
        for i, x in enumerate((-9, -3, 3, 9)):
            g = ['!pink', '!cyan', '!green', '!amber', '!violet'][(i + y) % 5]; w = 1.9 if (i + y // 6) % 2 else 2.4; c(x - w, y + 1.6, -w, x + w, y + 5.4, w, g); c(x - .9, y + 5.4, -.9, x + .9, y + 7.6, .9, 'white'); c(x - 1.1, y + 7.4, -1.1, x + 1.1, y + 8.6, 1.1, 'logc')
    # floating open books and candles
    for x, y, z, yaw, g, roll in ((-38, 40, -62, 30, '!violet', 14), (-70, 46, -78, 40, '!cyan', -12), (41, 46, -68, -25, '!amber', -16), (66, 43, -66, -35, '!violet', 12), (33, 30, -84, -12, '!cyan', 10)):
        c = at(m, x, y, z, yaw)
        for q in (-1, 1): rt_ = [('z', q * 16, (0, 0, 0)), ('x', 38, (0, 0, 0)), ('z', roll, (0, 0, 0))]; c(0, -1, -4.5, q * 6.6, -.2, 4.5, 'maroon' if g == '!amber' else 'teal' if g == '!cyan' else 'violet@-1.8', rot=rt_); c(0, -.2, -4, q * 6, .9, 4, 'cream@1', faces={'t': '!sunf@1.2'}, rot=rt_)
        for k in range(5): a = k * 2.4; c(math.cos(a) * 7, -5 + k * 3.2, math.sin(a) * 5, math.cos(a) * 7 + .9, -4.1 + k * 3.2, math.sin(a) * 5 + .9, g)
    for x, y, z in ((-28, 47, -80), (-52, 33, -78), (54, 36, -84), (26, 41, -70), (82, 34, -52), (-80, 40, -50)): candle(at(m, x, y, z), 0, 0, 0, 5)
    # wise bear on a stack of books + chandelier-ish star globe
    c = at(m, -55, G, -40, 40); book_stack(c, r, 2); bear(c.sub(0, 5.2, 0, 0, .95), hat='wizard')
    globe(at(m, -40, G, -82, 15)); lectern(at(m, 39, G, -76, -24)); hourglass(at(m, 64, G + 14.2, -53, 20, .8)); crystals(at(m, -82, G, -34, 0, .9), '!pink')
    chest(at(m, 47, G, -27, -34)); book_stack(at(m, 85, G, -44, 0, 1.2), r, 6); owl(at(m, 85, G + 18.8, -44, -50)); candle(at(m, -47, G, -26, 0, 1.4), 0, 0, 0, 5); candle(at(m, -42, G, -28), 0, 0, 0, 3.4)
    jug(at(m, -28, G, -84, 20)); jug(at(m, -68, G, -52, 200, .8), 'teal'); crystals(at(m, 76, G, -72, 30, 1.1), '!cyan')
    s = at(m, -98 * math.sin(math.radians(26)), G, -10 - 98 * math.cos(math.radians(26)), 26); drape(s.sub(0, 0, 5), -21, 10, 60, 2.4, 1, 'maroon'); drape(s.sub(0, 0, 5), 21, 10, 60, 2.4, -1, 'maroon'); s(-21, 59, 5, 21, 61, 9, 'gold')
    # orrery: little planets hanging from the dark, plus a broom
    for x, y, z, q, mt in ((-58, 44, -56, 2.6, 'orange.swirl'), (-50, 49, -64, 1.8, 'mint.swirl'), (70, 45, -58, 2.8, 'bubble.swirl'), (26, 38, -76, 2, '!sunf.swirl')): ball(W, x, y, z, q, q, q, mt); W(x - .2, y + q, z - .2, x + .2, 70, z + .2, 'gold@-.6')
    W(70 - 5.6, 44.6, -58.6, 75.6, 45.4, -57.4, 'gold@.6', rot=[('z', 20, (70, 45, -58))])
    c = at(m, 92, G, -60, -60); c(-.8, 8, -.8, .8, 44, .8, 'logc', rot=[('z', 10, (0, 0, 0))]); c(-3, 0, -2, 3, 11, 2, 'sunf.bark@-1', rot=[('z', 10, (0, 0, 0))]); c(-3.2, 9, -2.2, 3.2, 10.4, 2.2, 'red', rot=[('z', 10, (0, 0, 0))])
    return m


# ============================================================ treehouse
def treehouse():
    m = Model('room_treehouse'); B = m.box; X, Z0 = 92, -100; r = np.random.default_rng(8); W = at(m, 0, 0, 0)
    floor(m, X, Z0, 'plank.boards'); B(-X, G - 6, Z0 - 3, X, G - .2, Z0, 'plank.planks@-.6')
    # sunset backdrop: back and both sides
    B(-240, -60, -172, 240, 110, -170, 'leaf', faces={'f': '~sunset'}, d=.5, skip='kltrb')
    for s in (-1, 1): B(s * 240, -60, -170, s * 241, 110, 70, 'leaf', faces={'l' if s > 0 else 'r': '~sunset'}, d=.5, skip='fktb' + ('r' if s > 0 else 'l'))
    for i in range(22):                                                           # canopy below the platform
        a = i / 21 * 2 - 1; ball(W, a * 190, -20 + (i * 7 % 5) * 2, -128 - (i * 13 % 4) * 7, 17, 14, 13, 'leaf.leaf@' + ['-1', '-.5', '-.8'][i % 3])
    for x, z, h in ((112, -140, 34), (34, -152, 22), (72, -148, 30), (-128, -134, 40), (-104, -150, 30), (150, -130, 40), (4, -150, 26)):
        B(x - 3, -40, z - 3, x + 3, h, z + 3, 'bark.bark@-.6'); [ball(W, x, h - 4 + k * 8, z, 14 - k * 4, 8, 14 - k * 4, 'leaf.leaf@' + str(-.7 + k * .2)) for k in range(3)]
    # the big trunk, left
    tx, tz = -58, -80
    for f_, y0, y1 in ((27, G, -2), (23.5, -2, 6), (20, 6, 92)):
        cyl(W, tx, tz, f_, y0, y1, 'bark.bark', var=2)
    for a in (20, 75, -40, 130): t = at(m, tx, G, tz, a); t(-4, 0, 16, 4, 6, 32, 'bark.bark', rot=[('x', 12, (0, 0, 18))])                                  # roots
    t = at(m, tx, 0, tz, 18)                                                      # hollow with a tiny round door, lantern window
    t(-8, G, 18.4, 8, 18, 20.6, 'bark@-.8'); t(-6, 18, 18.4, 6, 20.4, 20.6, 'bark@-.8'); t(-6.4, G, 20.4, 6.4, 16, 21.2, 'red.planks'); t(-4.6, 16, 20.4, 4.6, 18.4, 21.2, 'red.planks'); t(3.4, 5, 21.2, 5, 6.6, 22, 'gold@1'); t(-2.6, 9, 21.1, 2.6, 14, 21.5, '!amber'); t(-.4, 9, 21.5, .4, 14, 21.8, 'bark'); t(-2.6, 11.2, 21.5, 2.6, 12, 21.8, 'bark')
    for x, y, c in ((-13, 16, 'red'), (-15, 22, 'copper'), (12, 25, 'red'), (14, 32, 'copper')): t(x - 1, y, 14, x + 1, y + 3, 20, 'cream'); t(x - 3.6, y + 3, 13, x + 3.6, y + 5.4, 22, c + '@.5'); t(x - 2, y + 5.4, 14.5, x + 2, y + 6.4, 20, c + '@1'); t(x - 2.4, y + 3.6, 22, x - 1, y + 4.8, 22.2, 'white@1'); t(x + 1, y + 4, 22, x + 2.2, y + 5, 22.2, 'white@1')    # shelf mushrooms
    t(-5.6, 25, 19, 5.6, 26.4, 26, 'plank'); bear(t.sub(0, 26.4, 22, 0, .68))
    for x0, y0, z0, yaw, pitch, l in ((-58, 40, -78, 82, -14, 78), (-58, 48, -70, 30, -10, 50), (-58, 36, -84, -60, -20, 40)):      # branches
        b = at(m, x0, y0, z0, yaw); b(-4.5, -4.5, 8, 4.5, 4.5, l * .6, 'bark.bark', rot=[('x', pitch, (0, 0, 0))]); b(-3, -3, l * .6, 3, 3, l, 'bark.bark', rot=[('x', pitch, (0, 0, 0))])
    for x, y, z, q in ((-86, 58, -86, 15), (-62, 62, -62, 14), (-34, 62, -84, 14), (-14, 64, -92, 13), (8, 64, -90, 12), (-92, 44, -66, 11), (-84, 56, -50, 12), (30, 66, -94, 11), (54, 64, -96, 12), (80, 60, -92, 14), (94, 50, -78, 12), (92, 56, -54, 12)): ball(W, x, y, z, q, q * .72, q, 'leaf.leaf')
    for x, y, z, n in ((-84, 48, -72, 4), (-40, 53, -78, 3), (-16, 55, -86, 3), (30, 58, -90, 2), (78, 50, -86, 4), (90, 42, -72, 4), (-92, 36, -56, 4)):
        for k in range(n): W(x - 1 + k % 2, y - k * 4 - 4, z - .5, x + 1 + k % 2, y - k * 4, z + .5, 'leaf'); W(x - 2.6 + k % 2 * 3, y - k * 4 - 3, z, x + .6 + k % 2 * 3, y - k * 4 - .6, z + 1, 'leaf.leaf@.6')        # hanging vines
    # beehive on a branch
    c = at(m, -26, 40, -66); c(-.5, 0, -.5, .5, 14, .5, 'rope')
    for y, w in ((-4, 4), (-8, 6), (-13, 7), (-17, 5.4), (-20, 3.4)): c(-w, y, -w, w, y + 4.6, w, 'sunf.slats@-.6')
    c(-1.6, -11, 6.8, 1.6, -8, 7.2, 'bark@-1.5'); c(-5, -14.4, 6.6, -3, -18, 7.6, '!amber'); c(1, -14, 6.6, 2.4, -16, 7.4, '!amber')
    for x, y, z in ((-11, -3, 4), (10, -12, 8), (13, -2, 2), (-9, -19, 6)): c(x, y, z, x + 2.6, y + 2, z + 2, 'sunf@.6'); c(x + .8, y - .05, z - .05, x + 1.6, y + 2.05, z + 2.05, 'char@-1'); c(x + .6, y + 2, z - 1.2, x + 1.8, y + 2.4, z + 3.2, 'white@1')
    # right: posts, roof beam, rope railing, hammock
    for x, z in ((24, Z0 + 4), (88, Z0 + 4), (88, -46), (-88, Z0 + 4), (-88, -42)): B(x - 3, G, z - 3, x + 3, 62, z + 3, 'bark.bark@.4'); B(x - 3.6, 20, z - 3.6, x + 3.6, 22, z + 3.6, 'rope.weave')
    B(18, 54, Z0 + 1, 96, 60, Z0 + 7, 'bark.planks'); B(85, 54, Z0, 91, 60, -40, 'bark.planks')
    for y in (4, 13): rope(m, (24, y + 3, Z0 + 4), (56, y + 3, Z0 + 4), 2, 1.6, 'rope.weave', 5); rope(m, (56, y + 3, Z0 + 4), (88, y + 3, Z0 + 4), 2, 1.6, 'rope.weave', 5); rope(m, (88, y + 3, Z0 + 4), (88, y + 3, -46), 2.5, 1.6, 'rope.weave', 6); rope(m, (-30, y + 3, Z0 + 4), (24, y + 3, Z0 + 4), 2, 1.6, 'rope.weave', 5); rope(m, (-88, y + 3, Z0 + 4), (-88, y + 3, -42), 2.5, 1.6, 'rope.weave', 6)
    B(54, G, Z0 + 2, 58, 18, Z0 + 6, 'bark.bark@.4'); B(53.4, 18, Z0 + 1.4, 58.6, 20, Z0 + 6.6, 'plank')
    for x in range(26, 88, 8): W(x, G, Z0 + 3.4, x + 1.4, 6, Z0 + 4.6, 'rope@-.4')
    pts = 12; a_, b_ = np.array([42, 22, -62.]), np.array([86, 25, -50.])                               # hammock
    B(39, G, -65, 44, 34, -60, 'bark.bark@.4'); B(38, G, -66, 45, G + 3, -59, 'bark'); lantern(W, 41.5, 35.2, -62.5, 46)
    P = [a_ + (b_ - a_) * (.12 + .76 * i / pts) + np.array([0, -13 * 4 * (i / pts) * (1 - i / pts) - 2, 0]) for i in range(pts + 1)]
    for i, (p, q) in enumerate(zip(P, P[1:])):
        d = q - p; l = np.linalg.norm(d); yaw = math.degrees(math.atan2(d[0], d[2])); pit = -math.degrees(math.asin(d[1] / l)); hw = 8
        B(p[0] - hw, p[1], p[2], p[0] + hw, p[1] + 1, p[2] + l + .3, ['red', 'cream', 'teal', 'cream', 'sunf', 'cream'][i % 6] + '.weave', rot=[('x', pit, p), ('y', yaw, p)])
        for s in (-1, 1): B(p[0] + s * hw - .8, p[1] + .5, p[2], p[0] + s * hw + .8, p[1] + 3, p[2] + l + .3, 'cream.weave', rot=[('x', pit, p), ('y', yaw, p)])
    for s in (-4, 0, 4): rope(m, a_ + [0, 2, 0], P[0] + [s * .3, 0, s * 1.6], 0, .7, 'rope', 1); rope(m, P[-1] + [s * .3, 0, s * 1.6], b_, 0, .7, 'rope', 1)
    bear(at(m, 65, 6.6, -55, -18, .95), scarf='leaf'); B(70, 8, -60, 78, 13, -54, 'sunf.quilt', rot=[('z', 22, np.array([74, 9, -57.]))])
    # string lights
    L = ('!amber', '!pink', '!sunf', '!cyan', '!green')
    rope(m, (-34, 50, -84), (24, 52, Z0 + 6), 9, .5, 'char', 9, L, 2.2); rope(m, (24, 52, Z0 + 6), (88, 52, Z0 + 6), 8, .5, 'char', 10, L, 2.2); rope(m, (88, 50, Z0 + 6), (88, 46, -44), 8, .5, 'char', 8, L, 2.2); rope(m, (-76, 46, -66), (-88, 44, -40), 5, .5, 'char', 5, L, 2)
    # left wall: planks with a leafy opening, map and a telescope by the trunk
    lw = at(m, -X, 0, 0, 90); rw = at(m, X, 0, 0, -90)
    for u in range(-62, 98, 32): e = min(u + 32, 98); lw(u, G, -2, e, 12, 0, 'plank.planks@-.5', var=2)
    for u in range(-62, 40, 32): e = min(u + 32, 40); lw(u, 12, -2, e, 90, 0, 'plank.planks@-.2', var=2)
    lw(36, G, -1, 42, 62, 3, 'bark.bark')
    for u in range(-40, 62, 32): e = min(u + 32, 62); rw(u, G, -2, e, 90, 0, 'plank.planks@-.2', var=2)
    rw(-62, G, -1.5, -40, 8, 1, 'plank.planks@-.4')
    birdhouse(at(m, 91, 32, -70, -90), 'teal'); B(90, 24, -71, 93, 32, -69, 'bark'); birdhouse(at(m, -86, 22, Z0 + 5, 20), 'red')
    flowerbox(at(m, 71, 8, Z0 + 8, 0), r, 24); flowerbox(at(m, 40, 8, Z0 + 8, 0), r, 18); bird(at(m, -24, 16, Z0 + 4, -30), 'red')
    bunting(m, (90, 46, -92), (90, 42, -40), 5, 8); bunting(m, (-90, 40, -92), (-90, 40, -40), 5, 8); tea_stump(at(m, 47, G, -28, 0, .85)); ukulele(at(m, -84, G, -52, 40, 1.2)); picnic(at(m, 78, G, -38, -30, .9))
    book_stack(at(m, -46, G, -30, 20, .9), r, 4); plant(W, 33, G, -92, 1.1); plant(W, 84, G, -62, 1.1); jug(at(m, -84, G, -80, 0), 'mint')
    for x, y, z, w, g in ((-30, 30, -50, 20, '!cyan'), (36, 32, -58, -40, '!pink'), (70, 34, -44, 60, '!amber'), (-66, 30, -44, -20, '!violet')): butterfly(at(m, x, y, z, w), g)
    for i in range(16): a = i * 2.4; x, y, z = (-1) ** i * (30 + (i * 17 % 50)), 4 + (i * 11 % 36), -50 - (i * 7 % 44); B(x, y, z, x + .9, y + .9, z + .9, '!sunf@1')       # fireflies
    # crates, mushrooms lamp, bucket, honey
    c = at(m, -72, G, -38, 24); c(-9, 0, -8, 9, 13, 8, 'plank.crate'); c(-8, 13, -5, 8, 13.6, 6, 'rope', faces={'t': 'map'}); lantern(c, -4, 15, 0, 26); c(-4.6, 26, -.5, -3.4, 27, .5, 'char'); jar(c, 5, 13.6, -4, .8)
    c = at(m, -40, G, -50, 0)
    for x, z, h, w, g in ((0, 0, 9, 5, '!cyan'), (7, 3, 5, 3.4, '!cyan'), (-5, 4, 4, 2.6, '!green')): c(x - 1.2, 0, z - 1.2, x + 1.2, h, z + 1.2, 'cream'); cyl(c, x, z, w, h, h + 2.4, g); cyl(c, x, z, w * .6, h + 2.4, h + 3.6, g + '@1')
    c = at(m, 60, G, -84, -15); cyl(c, 0, 0, 6, 0, 9, 'copper'); cyl(c, 0, 0, 6.4, 6.4, 7.6, 'char'); [ball(c, x, 10, z, 2.6, 2.6, 2.6, 'red@.4') for x, z in ((-2.4, 1.6), (2.6, 1), (0, -2.6))]; ball(c, .4, 12.4, 1, 2.4, 2.4, 2.4, 'red@.8')
    c = at(m, 78, G, -84, -20); [c(-.8, 0, -.8, .8, 20, .8, 'logc', rot=[('x', 16, (0, 20, 0)), ('y', k * 120, (0, 0, 0))]) for k in range(3)]; c(-2, 20, -9, 2, 24, 7, 'gold', rot=[('x', -16, (0, 22, 0)), ('y', 200, (0, 0, 0))]); c(-2.6, 19.4, 5, 2.6, 24.6, 9, 'gold@.7', rot=[('x', -16, (0, 22, 0)), ('y', 200, (0, 0, 0))])
    rug(m, 0, -52, 40, ((1, 'rope.weave'), (.84, 'leaf.fur@-.4'), (.7, 'rope.weave@.5'), (.5, 'sunf.fur@-1')))
    return m


ROOMS = (cabin, bedroom, wizard, treehouse)
