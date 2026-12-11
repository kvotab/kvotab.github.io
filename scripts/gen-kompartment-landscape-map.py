#!/usr/bin/env python3
"""Draws the site map under the plan of Kompartment's landscape example
(kompartment/examples/landscape.json): the picture its scene On the map is
drawn over, kept in the model file. The site is made up, and so is its map: an
original picture drawn from nothing but the numbers below -- no survey, no map
data.

    python3 scripts/gen-kompartment-landscape-map.py            # the map into the example
    python3 scripts/gen-kompartment-landscape-map.py --check    # is the example's map this one?
    python3 scripts/gen-kompartment-landscape-map.py out.png    # the picture alone

The map covers BOX in the scene's metres (west, south, east, north): the edges
the example gives it. It is drawn three times as large and made smaller, for
smooth edges, and kept as a PNG of 64 colours, small enough to sit in the
model file. The trees and the bends in the outlines come from a seeded
generator, so every run draws the same picture; with Pillow 10.4 it is the
example's byte for byte, and another Pillow may write it a little otherwise,
which --check tells.

Nothing is written into the example unless its scene On the map holds a map
between the edges in BOX, and the picture is a map the page keeps as it is:
no more than 2,048 pixels along a side, and no more than 2 MB as a data URL.
Only the picture changes: the rest of the file is left as it is, byte for
byte. Needs Pillow.
"""

import base64
import io
import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EXAMPLE = ROOT / 'kompartment/examples/landscape.json'
SCENE = 'On the map'

# What the page keeps as it is: MAP_SIDE in kompartment/src/ui/scenemap.js,
# MAP_MOST in kompartment/src/domain/scenes.js (characters of the data URL).
MAP_SIDE = 2048
MAP_MOST = 2 * 1024 * 1024

BOX = (-560.0, -260.0, 980.0, 420.0)
WIDTH = 1024
SS = 3

W0, S0, E0, N0 = BOX
HEIGHT = round(WIDTH * (N0 - S0) / (E0 - W0))
SCALE = WIDTH * SS / (E0 - W0)  # pixels a metre, drawn large

LAND = (243, 241, 231)
FIELD = (236, 233, 212)
FIELD_EDGE = (216, 209, 180)
CONTOUR = (219, 205, 178)
FOREST = (218, 232, 205)
TREE = (168, 198, 152)
TREE_EDGE = (139, 176, 125)
MIRE = (232, 231, 207)
TUFT = (166, 163, 120)
WATER = (205, 226, 241)
SHORE = (141, 182, 214)
ROAD = (255, 255, 255)
ROAD_EDGE = (186, 178, 158)


def px(x, y):
    """A point in metres, as a pixel of the picture drawn large."""
    return ((x - W0) * SCALE, (N0 - y) * SCALE)


def wobble(points, rnd, amount):
    """An outline made less regular: each corner moved a little, and the sides bent at their middles."""
    out = []
    n = len(points)
    for i in range(n):
        x0, y0 = points[i]
        x1, y1 = points[(i + 1) % n]
        out.append((x0 + rnd.uniform(-amount, amount), y0 + rnd.uniform(-amount, amount)))
        out.append(((x0 + x1) / 2 + rnd.uniform(-amount, amount), (y0 + y1) / 2 + rnd.uniform(-amount, amount)))
    return out


def smooth(points, rounds=3):
    """Chaikin's corner cutting: a closed outline made round."""
    for _ in range(rounds):
        out = []
        n = len(points)
        for i in range(n):
            x0, y0 = points[i]
            x1, y1 = points[(i + 1) % n]
            out.append((0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1))
            out.append((0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1))
        points = out
    return points


def smooth_open(points, rounds=3):
    """Chaikin's corner cutting on a line, its ends kept."""
    for _ in range(rounds):
        out = [points[0]]
        for i in range(len(points) - 1):
            x0, y0 = points[i]
            x1, y1 = points[i + 1]
            out.append((0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1))
            out.append((0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1))
        out.append(points[-1])
        points = out
    return points


def placed(at, points, k=1.0):
    """An outline drawn round nought, moved to `at` and scaled by `k`."""
    return [(at[0] + k * x, at[1] + k * y) for x, y in points]


def inside(point, poly):
    """Whether a point is inside an outline, by the crossings of a ray to the east."""
    x, y = point
    hit = False
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def height(x, y):
    """The ground's height, in metres: hills to the north-west and the south, falling to the lake and the sea."""
    h = 32.0
    h += 16 * math.exp(-((x + 430) ** 2 + (y - 300) ** 2) / (2 * 240 ** 2))
    h += 10 * math.exp(-((x + 60) ** 2 + (y + 260) ** 2) / (2 * 190 ** 2))
    h -= 9 * math.exp(-((x - 520) ** 2 + (y - 120) ** 2) / (2 * 190 ** 2))
    h -= 6 * math.exp(-((x - 160) ** 2 + (y - 60) ** 2) / (2 * 150 ** 2))
    h -= 0.022 * x
    h += 1.2 * math.sin(x / 70.0) * math.cos(y / 90.0)
    return h


def coast(y):
    """Where the sea begins, east of the land, at a north."""
    return 772 + 22 * math.sin(y / 62.0) + 12 * math.sin(y / 23.0 + 1.3)


def draw():
    """The map as the bytes of a PNG, and how many trees its forest has."""
    rnd = random.Random(20261210)
    big = Image.new('RGB', (WIDTH * SS, HEIGHT * SS), LAND)
    pen = ImageDraw.Draw(big)

    # Fields to the south, each a slightly crooked rectangle.
    for (x, y, w, h) in [(-430, -235, 150, 95), (-270, -240, 120, 110), (-140, -215, 170, 90), (60, -240, 140, 120),
                         (220, -230, 130, 85), (380, -240, 160, 100)]:
        corners = [(x, y), (x + w, y + rnd.uniform(-6, 6)), (x + w + rnd.uniform(-6, 6), y + h), (x + rnd.uniform(-6, 6), y + h)]
        pen.polygon([px(*p) for p in corners], fill=FIELD, outline=FIELD_EDGE, width=SS)

    # The ground's lines of equal height, every 4 m, as the boundaries between bands of it.
    step = 4.0
    cw, ch = WIDTH, HEIGHT
    levels = [[0] * cw for _ in range(ch)]
    for j in range(ch):
        y = N0 - (j + 0.5) * (N0 - S0) / ch
        for i in range(cw):
            x = W0 + (i + 0.5) * (E0 - W0) / cw
            levels[j][i] = math.floor(height(x, y) / step)
    lines = Image.new('L', (cw, ch), 0)
    lp = lines.load()
    for j in range(ch - 1):
        for i in range(cw - 1):
            here = levels[j][i]
            if levels[j][i + 1] != here or levels[j + 1][i] != here:
                lp[i, j] = 255
    lines = lines.resize((cw * SS, ch * SS), Image.Resampling.BILINEAR).filter(ImageFilter.GaussianBlur(SS * 0.35))
    ink = Image.new('RGB', big.size, CONTOUR)
    big.paste(ink, (0, 0), lines.point(lambda v: min(255, int(v * 1.6))))

    # The forest, a little larger than the object drawn round it, full of trees.
    forest = smooth(wobble(placed((-260, 80), [(-220, -150), (-60, -200), (140, -170), (230, -40), (200, 130), (40, 200),
                                                (-150, 170), (-240, 30)], 1.04), rnd, 14))
    pen.polygon([px(*p) for p in forest], fill=FOREST)
    trees = []
    for _ in range(6000):
        p = (rnd.uniform(-520, 0), rnd.uniform(-150, 300))
        if inside(p, forest) and all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > 15.5 ** 2 for q in trees):
            trees.append(p)
    for x, y in trees:
        r = rnd.uniform(4.2, 5.6) * SCALE
        cx, cy = px(x, y)
        pen.ellipse((cx - r, cy - r, cx + r, cy + r), fill=TREE, outline=TREE_EDGE, width=SS)

    # The mire, with tufts of sedge in rows.
    mire = smooth(wobble(placed((160, 60), [(-130, -60), (-40, -100), (80, -80), (140, -10), (110, 80), (10, 110), (-100, 70)], 0.97),
                         rnd, 10))
    pen.polygon([px(*p) for p in mire], fill=MIRE)
    for row in range(-110, 130, 17):
        for col in range(10, 320, 22):
            x = col + (11 if (row // 17) % 2 else 0) + rnd.uniform(-3, 3)
            y = row + 60 + rnd.uniform(-3, 3)
            if not inside((x, y), mire):
                continue
            cx, cy = px(x, y)
            half = 4.0 * SCALE
            pen.line((cx - half, cy, cx + half, cy), fill=TUFT, width=SS)
            for dx in (-0.55, 0, 0.55):
                pen.line((cx + dx * half, cy, cx + dx * half * 1.6, cy - 4.5 * SCALE), fill=TUFT, width=SS)

    # The sea, to the east.
    sea = [(coast(y), y) for y in [S0 - 20 + k * 5 for k in range(int((N0 - S0 + 40) / 5) + 1)]]
    sea += [(E0 + 20, N0 + 20), (E0 + 20, S0 - 20)]
    pen.polygon([px(*p) for p in sea], fill=WATER)
    pen.line([px(*p) for p in sea[:-2]], fill=SHORE, width=2 * SS)

    # The stream, from the hill through the forest and the mire to the lake, and on to the sea.
    stream = smooth_open([(-470, 250), (-390, 170), (-300, 110), (-200, 60), (-90, 40), (20, 70), (120, 55), (210, 75),
                          (300, 90), (380, 110), (430, 115)])
    pen.line([px(*p) for p in stream], fill=SHORE, width=round(2.6 * SS), joint='curve')
    outlet = smooth_open([(610, 125), (660, 110), (705, 95), (740, 92), (coast(92) + 4, 92)])
    pen.line([px(*p) for p in outlet], fill=SHORE, width=round(3.2 * SS), joint='curve')

    # The lake.
    lake = smooth(wobble(placed((520, 120), [(-108, -24), (-72, -66), (-12, -78), (54, -60), (102, -18), (96, 36), (42, 72), (-36, 66),
                                              (-90, 30)], 1.02), rnd, 6))
    pen.polygon([px(*p) for p in lake], fill=WATER, outline=SHORE, width=2 * SS)

    # A road along the north, and a track down to the lake.
    road = smooth_open([(-580, 372), (-380, 350), (-200, 336), (-40, 352), (120, 362), (300, 340), (470, 332), (620, 350), (740, 372)])
    track = smooth_open([(470, 332), (480, 290), (505, 240), (520, 205)])
    for line, wide in [(road, 7.5), (track, 5.0)]:
        pts = [px(*p) for p in line]
        pen.line(pts, fill=ROAD_EDGE, width=round(wide * SCALE / 1.5), joint='curve')
    for line, wide in [(road, 7.5), (track, 5.0)]:
        pts = [px(*p) for p in line]
        pen.line(pts, fill=ROAD, width=round((wide - 3) * SCALE / 1.5), joint='curve')

    small = big.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    kept = small.quantize(colors=64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    out = io.BytesIO()
    kept.save(out, format='PNG', optimize=True)
    return out.getvalue(), len(trees)


def data_url(png):
    """The picture as the model file keeps it."""
    url = 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')
    if max(WIDTH, HEIGHT) > MAP_SIDE or len(url) > MAP_MOST:
        sys.exit(f'The map is more than the page keeps as it is: {WIDTH} by {HEIGHT} pixels, '
                 f'{len(url):,} characters as a data URL; at most {MAP_SIDE} pixels along a side '
                 f'and {MAP_MOST:,} characters.')
    return url


def example_map():
    """The text of the example, and the map of its scene On the map, which must lie between the edges in BOX."""
    text = EXAMPLE.read_bytes().decode('utf-8')
    model = json.loads(text)
    scenes = [s for s in model.get('scenes', []) if s.get('name') == SCENE]
    if len(scenes) != 1:
        sys.exit(f'{EXAMPLE.relative_to(ROOT)} has {len(scenes)} scenes named {SCENE!r}, not one.')
    held = scenes[0].get('map')
    if not held:
        sys.exit(f'The scene {SCENE!r} has no map to replace. Put the picture in with the editor '
                 f'(Put a map under the plan...), with its edges at west {W0:g}, south {S0:g}, '
                 f'east {E0:g} and north {N0:g}; then this script can keep it as drawn.')
    if [float(v) for v in held.get('box', [])] != list(BOX):
        sys.exit(f'The map of {SCENE!r} lies between {held.get("box")}, not between {list(BOX)}, '
                 f'where this picture is drawn: change BOX or the map\'s edges first.')
    return text, model, held


def main(argv):
    if len(argv) > 1 or (argv and argv[0].startswith('-') and argv[0] != '--check'):
        sys.exit(__doc__)
    png, trees = draw()
    size = f'{WIDTH} by {HEIGHT} pixels, {len(png):,} bytes, {trees} trees'
    if argv and argv[0] != '--check':
        Path(argv[0]).write_bytes(png)
        print(f'{argv[0]}: {size}')
        return 0
    url = data_url(png)
    text, model, held = example_map()
    where = f'{EXAMPLE.relative_to(ROOT)}, scene {SCENE!r}'
    if held['src'] == url:
        print(f'{where}: its map is the one drawn ({size}).')
        return 0
    if argv:
        print(f'{where}: its map is not the one drawn ({size}).')
        return 1
    if text.count(held['src']) != 1:
        sys.exit(f'{where}: the map\'s picture is not written once, as it is, in the file; nothing written.')
    after = text.replace(held['src'], url)
    held['src'] = url
    if json.loads(after) != model:
        sys.exit(f'{where}: the file would change elsewhere than in its map; nothing written.')
    EXAMPLE.write_bytes(after.encode('utf-8'))
    print(f'{where}: map written ({size}).')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
