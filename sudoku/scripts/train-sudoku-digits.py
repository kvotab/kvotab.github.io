#!/usr/bin/env python3
"""Trains sudoku.html's digit reader: sudoku/data/digits.json.

    python3 sudoku/scripts/train-sudoku-digits.py all            # render, cut, train (about 15 minutes)
    python3 sudoku/scripts/train-sudoku-digits.py render --out DIR --n 400 --seed 1
    python3 sudoku/scripts/train-sudoku-digits.py train --data DIR/cells.bin

Nothing is taken from anywhere: the pictures are drawn here. Each is a
sudoku as a photo or a screenshot might show it -- a newspaper's, a book's
or an app's grid, in one of this Mac's fonts, light or dark, with notes and
specks in some cells, set into a page among lines of text, turned, seen at
a slant, shadowed, blurred, grainy and JPEG-compressed -- with its true
digits and corners beside it (DIR/NNNNN.pgm and .json).

The page's own reader (sudoku/js/sudoku-scan.js, run in Node by
sudoku/scripts/sudoku-scan-dump.mjs) then finds each grid, straightens it and cuts
out the cells it takes for digits, so the network learns from exactly what
the reader will hand it: 28 x 28 pictures, labelled 1-9, or 0 for a mark
that is no digit at all (a speck, a stroke, a piece of line, the paper's
grain or its other side showing through, forced out of empty cells). Notes
are left out: after scaling, a small note 5 is a 5, and the reader tells
notes from digits by their size and their neighbours before the network
sees them.

The network is small (two 5 x 5 convolutions of 8 and 16 filters, each
followed by a 2 x 2 maximum, then 64 units and 10 outputs; about 20,000
weights), trained here with numpy, and stored as base64 float32 arrays.
"""
import argparse
import base64
import io
import json
import math
import os
import random
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT_MODEL = ROOT / 'sudoku/data/digits.json'

SYS = Path('/System/Library/Fonts')
SUP = SYS / 'Supplemental'
# (file, faces to use in a collection)
FONTS = [
    (SYS / 'Helvetica.ttc', range(0, 6)), (SYS / 'HelveticaNeue.ttc', range(0, 10)), (SYS / 'Avenir.ttc', range(0, 12)),
    (SYS / 'Avenir Next.ttc', range(0, 12)), (SYS / 'Avenir Next Condensed.ttc', range(0, 8)), (SYS / 'Courier.ttc', range(0, 4)),
    (SYS / 'Geneva.ttf', [0]), (SYS / 'LucidaGrande.ttc', range(0, 2)), (SYS / 'Menlo.ttc', range(0, 4)), (SYS / 'Monaco.ttf', [0]),
    (SYS / 'NewYork.ttf', [0]), (SYS / 'Optima.ttc', range(0, 5)), (SYS / 'Palatino.ttc', range(0, 4)), (SYS / 'Times.ttc', range(0, 4)),
    (SYS / 'SFNS.ttf', [0]), (SYS / 'SFNSMono.ttf', [0]), (SYS / 'SFNSRounded.ttf', [0]), (SYS / 'SFCompact.ttf', [0]),
    (SYS / 'MarkerFelt.ttc', range(0, 2)), (SYS / 'Noteworthy.ttc', range(0, 2)),
    (SUP / 'Arial.ttf', [0]), (SUP / 'Arial Bold.ttf', [0]), (SUP / 'Arial Narrow.ttf', [0]), (SUP / 'Arial Narrow Bold.ttf', [0]),
    (SUP / 'Arial Rounded Bold.ttf', [0]), (SUP / 'Arial Black.ttf', [0]), (SUP / 'Verdana.ttf', [0]), (SUP / 'Verdana Bold.ttf', [0]),
    (SUP / 'Tahoma.ttf', [0]), (SUP / 'Tahoma Bold.ttf', [0]), (SUP / 'Trebuchet MS.ttf', [0]), (SUP / 'Trebuchet MS Bold.ttf', [0]),
    (SUP / 'Georgia.ttf', [0]), (SUP / 'Georgia Bold.ttf', [0]), (SUP / 'Times New Roman.ttf', [0]), (SUP / 'Times New Roman Bold.ttf', [0]),
    (SUP / 'Courier New.ttf', [0]), (SUP / 'Courier New Bold.ttf', [0]), (SUP / 'Andale Mono.ttf', [0]), (SUP / 'Impact.ttf', [0]),
    (SUP / 'Microsoft Sans Serif.ttf', [0]), (SUP / 'DIN Alternate Bold.ttf', [0]), (SUP / 'DIN Condensed Bold.ttf', [0]),
    (SUP / 'Futura.ttc', range(0, 4)), (SUP / 'GillSans.ttc', range(0, 6)), (SUP / 'Baskerville.ttc', range(0, 4)), (SUP / 'Charter.ttc', range(0, 4)),
    (SUP / 'Cochin.ttc', range(0, 4)), (SUP / 'Didot.ttc', range(0, 3)), (SUP / 'Hoefler Text.ttc', range(0, 4)), (SUP / 'Iowan Old Style.ttc', range(0, 4)),
    (SUP / 'Athelas.ttc', range(0, 4)), (SUP / 'BigCaslon.ttf', [0]), (SUP / 'Bodoni 72.ttc', range(0, 3)), (SUP / 'Rockwell.ttc', range(0, 4)),
    (SUP / 'SuperClarendon.ttc', range(0, 4)), (SUP / 'Seravek.ttc', range(0, 6)), (SUP / 'Skia.ttf', [0]), (SUP / 'PTSans.ttc', range(0, 4)),
    (SUP / 'PTSerif.ttc', range(0, 4)), (SUP / 'PTMono.ttc', range(0, 2)), (SUP / 'AmericanTypewriter.ttc', range(0, 4)),
    (SUP / 'Chalkboard.ttc', range(0, 2)), (SUP / 'ChalkboardSE.ttc', range(0, 3)), (SUP / 'Comic Sans MS.ttf', [0]), (SUP / 'Comic Sans MS Bold.ttf', [0]),
    (SUP / 'Bradley Hand Bold.ttf', [0]), (SUP / 'Galvji.ttc', range(0, 2)), (SUP / 'Marion.ttc', range(0, 3)), (SUP / 'STIXTwoText.ttf', [0]),
]


def font_list():
    """The faces that load and draw every digit at small and large sizes
    (FreeType overflows on a few at small sizes)."""
    out = []
    probe = Image.new('L', (200, 200), 255)
    d = ImageDraw.Draw(probe)
    for path, faces in FONTS:
        if not path.exists():
            continue
        for k in faces:
            try:
                for size in (6, 9, 14, 40, 90):
                    f = ImageFont.truetype(str(path), size, index=k)
                    for ch in '123456789':
                        d.text((100, 100), ch, font=f, fill=0, anchor='mm')
                out.append((str(path), k))
            except Exception:
                continue
    return out


def text(d, xy, s, font, fill):
    try:
        d.text(xy, s, font=font, fill=fill, anchor='mm')
        return True
    except OSError:
        return False


_font_cache = {}


def get_font(spec, size):
    key = (spec, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(spec[0], size, index=spec[1])
    return _font_cache[key]


def homography(src, dst):
    """The 3x3 matrix mapping the four src points onto the four dst points."""
    A, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    h = np.linalg.solve(np.array(A, float), np.array(b, float))
    return np.append(h, 1).reshape(3, 3)


def draw_grid(rng, fonts, G, dark, puzzle=None):
    """A flat grid picture (G x G), its digits (81, 0 empty) and the size of a cell."""
    paper = rng.randint(14, 40) if dark else rng.randint(225, 255)
    ink = rng.randint(200, 245) if dark else rng.randint(0, 70)
    img = Image.new('L', (G, G), paper)
    d = ImageDraw.Draw(img)
    cp = G / 9
    # shaded cells: a selected row, column, box, or scattered cells (apps)
    if rng.random() < 0.35:
        shade = paper + (rng.randint(8, 30) if dark else -rng.randint(8, 35))
        kind = rng.choice(['row', 'col', 'box', 'cells'])
        r0, c0 = rng.randrange(9), rng.randrange(9)
        cells = []
        if kind == 'row':
            cells = [(r0, c) for c in range(9)]
        elif kind == 'col':
            cells = [(r, c0) for r in range(9)]
        elif kind == 'box':
            cells = [((r0 // 3) * 3 + i // 3, (c0 // 3) * 3 + i % 3) for i in range(9)]
        else:
            cells = [(rng.randrange(9), rng.randrange(9)) for _ in range(rng.randint(3, 12))]
        for r, c in cells:
            d.rectangle([c * cp, r * cp, (c + 1) * cp, (r + 1) * cp], fill=shade)
    font = rng.choice(fonts)
    size = int(cp * rng.uniform(0.45, 0.8))
    f = get_font(font, max(8, size))
    digits = [0] * 81
    kinds = [''] * 81        # d a digit, n notes, s a speck or stroke, '' empty
    fill = rng.uniform(0.22, 0.5)
    user_ink = rng.randint(60, 140) if not dark else rng.randint(140, 200)
    note_font = get_font(rng.choice(fonts), max(6, int(cp * rng.uniform(0.18, 0.27))))
    for i in range(81):
        r, c = divmod(i, 9)
        x0, y0 = c * cp, r * cp
        u = rng.random()
        if puzzle is not None:
            # a real puzzle's clues where it has them, and in its empty cells
            # what an empty cell may hold
            u = 0 if puzzle[i] else fill + rng.random() * (1 - fill)
        if u < fill:
            k = puzzle[i] if puzzle is not None else rng.randint(1, 9)
            digits[i] = k
            colour = ink if rng.random() < 0.85 else user_ink
            jx, jy = rng.uniform(-0.07, 0.07) * cp, rng.uniform(-0.07, 0.07) * cp
            if text(d, (x0 + cp / 2 + jx, y0 + cp / 2 + jy), str(k), f, colour):
                kinds[i] = 'd'
            else:
                digits[i] = 0
        elif u < fill + 0.06:
            kinds[i] = 'n'
            # notes: small candidates in their 3 x 3 places
            for k in range(1, 10):
                if rng.random() < 0.45:
                    nx = x0 + ((k - 1) % 3 + 0.5) * cp / 3
                    ny = y0 + ((k - 1) // 3 + 0.5) * cp / 3
                    text(d, (nx, ny), str(k), note_font, rng.choice([ink, user_ink, (ink + paper) // 2]))
        elif u < fill + 0.09:
            kinds[i] = 's'
            # a speck or a short stroke
            px, py = x0 + rng.uniform(0.2, 0.8) * cp, y0 + rng.uniform(0.2, 0.8) * cp
            if rng.random() < 0.5:
                rad = rng.uniform(0.6, 2.5)
                d.ellipse([px - rad, py - rad, px + rad, py + rad], fill=ink)
            else:
                d.line([px, py, px + rng.uniform(-0.25, 0.25) * cp, py + rng.uniform(-0.25, 0.25) * cp], fill=ink, width=rng.randint(1, 2))
    # the lines: thin within boxes, thick between them and round the edge
    thin = rng.uniform(0.8, 3.2) * G / 600
    thick = thin + rng.uniform(0, 4.5) * G / 600
    if rng.random() < 0.15:
        thick = thin * rng.uniform(1.0, 1.3)
    edge = thick + rng.uniform(0, 3) * G / 600
    line_ink = ink if rng.random() < 0.8 else ((ink + paper) // 2 if rng.random() < 0.5 else ink)
    thin_ink = line_ink if rng.random() < 0.6 else int(line_ink * 0.4 + paper * 0.6)
    for k in range(10):
        p = k * cp
        wgt = edge if k in (0, 9) else (thick if k % 3 == 0 else thin)
        col = line_ink if k % 3 == 0 else thin_ink
        hw = max(0.5, wgt / 2)
        d.rectangle([p - hw, -edge / 2, p + hw, G + edge / 2], fill=col)
        d.rectangle([-edge / 2, p - hw, G + edge / 2, p + hw], fill=col)
    return img, (digits, kinds), paper, ink


def page_background(rng, W, H, paper, ink, fonts, dark):
    img = Image.new('L', (W, H), paper)
    d = ImageDraw.Draw(img)
    if rng.random() < 0.7:
        # lines of text, as round a newspaper's puzzle
        f = get_font(rng.choice(fonts), rng.randint(12, 26))
        y = rng.randint(0, 30)
        letters = 'abcdefghijklmnopqrstuvwxyz      ABCDEFGHIJ0123456789.,'
        while y < H:
            x = rng.randint(0, 40)
            line = ''.join(rng.choice(letters) for _ in range(rng.randint(30, 120)))
            try:
                d.text((x, y), line, font=f, fill=ink)
            except OSError:
                pass
            y += f.size + rng.randint(4, 14)
    if rng.random() < 0.4:
        for _ in range(rng.randint(1, 4)):
            x0, y0 = rng.randrange(W), rng.randrange(H)
            d.rectangle([x0, y0, x0 + rng.randint(40, 400), y0 + rng.randint(2, 6)], fill=ink)
    return img


def show_through(rng, W, H, fonts):
    """What a newspaper's other side prints, seen through the paper: lines of
    text and a block or two, mirrored and blurred; 0 paper .. 1 ink."""
    layer = Image.new('L', (W, H), 255)
    d = ImageDraw.Draw(layer)
    f = get_font(rng.choice(fonts), rng.randint(14, 34))
    letters = 'abcdefghijklmnopqrstuvwxyz     ABCDEFGHIJ0123456789'
    y = rng.randint(0, 20)
    while y < H:
        line = ''.join(rng.choice(letters) for _ in range(rng.randint(40, 140)))
        try:
            d.text((rng.randint(0, 30), y), line, font=f, fill=0)
        except OSError:
            pass
        y += f.size + rng.randint(3, 12)
    for _ in range(rng.randint(0, 3)):
        x0, y0 = rng.randrange(W), rng.randrange(H)
        d.rectangle([x0, y0, x0 + rng.randint(60, 400), y0 + rng.randint(40, 300)], fill=rng.randint(0, 140))
    layer = layer.transpose(Image.FLIP_LEFT_RIGHT).filter(ImageFilter.GaussianBlur(rng.uniform(0.7, 2.2)))
    return 1 - np.asarray(layer, dtype=np.float32) / 255


def barrel(a, k, quad):
    """A lens's barrel (k > 0) or pincushion (k < 0) distortion of the picture,
    and where the grid's corners land in it."""
    H, W = a.shape
    cx, cy = (W - 1) / 2, (H - 1) / 2
    norm = math.hypot(cx, cy)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u, v = (xx - cx) / norm, (yy - cy) / norm
    f = 1 + k * (u * u + v * v)
    sx, sy = cx + u * f * norm, cy + v * f * norm
    x0 = np.clip(np.floor(sx).astype(int), 0, W - 2)
    y0 = np.clip(np.floor(sy).astype(int), 0, H - 2)
    ax, ay = np.clip(sx - x0, 0, 1), np.clip(sy - y0, 0, 1)
    out = (a[y0, x0] * (1 - ax) + a[y0, x0 + 1] * ax) * (1 - ay) + (a[y0 + 1, x0] * (1 - ax) + a[y0 + 1, x0 + 1] * ax) * ay
    moved = []
    for px, py in quad:
        ox, oy = px, py
        for _ in range(30):
            uu, vv = (ox - cx) / norm, (oy - cy) / norm
            ff = 1 + k * (uu * uu + vv * vv)
            ox, oy = cx + (px - cx) / ff, cy + (py - cy) / ff
        moved.append((ox, oy))
    return out, moved


def render_sample(rng, fonts, style='mixed', puzzle=None):
    camera = style == 'camera' or (style == 'mixed' and rng.random() < 0.35)
    if camera:
        # a frame from a phone's camera, as the live camera hands it over
        W, H = rng.choice([(1280, 720), (720, 1280), (1920, 1080), (1080, 1920), (960, 720), (720, 960)])
    else:
        # a page or a screen, its long side at most 1400 pixels
        W, H = rng.choice([(1200, 1600), (1600, 1200), (1080, 1440), (900, 1200), (750, 1334), (800, 1730), (1400, 1050)])
    dark = rng.random() < (0.03 if camera else 0.15)
    G = rng.randint(420, 900)
    grid, (digits, kinds), paper, ink = draw_grid(rng, fonts, G, dark, puzzle)
    page = page_background(rng, W, H, paper, ink, fonts, dark)
    # where the grid lands: a size, a turn, a slant
    short = min(W, H)
    side = short * rng.uniform(0.45, 0.92)
    cx = W / 2 + rng.uniform(-0.12, 0.12) * W
    cy = H / 2 + rng.uniform(-0.12, 0.12) * H
    ang = math.radians(rng.uniform(-14, 14) if rng.random() < 0.85 else rng.uniform(-38, 38))
    jit = side * (rng.uniform(0.0, 0.09) if rng.random() < 0.8 else rng.uniform(0.09, 0.16))
    base = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    quad = []
    for bx, by in base:
        x = bx * side / 2 + rng.uniform(-jit, jit)
        y = by * side / 2 + rng.uniform(-jit, jit)
        quad.append((cx + x * math.cos(ang) - y * math.sin(ang), cy + x * math.sin(ang) + y * math.cos(ang)))
    if any(not (5 < x < W - 5 and 5 < y < H - 5) for x, y in quad):
        return None
    # PIL's PERSPECTIVE wants the map from output to input
    Hm = homography(quad, [(0, 0), (G, 0), (G, G), (0, G)])
    coeffs = (Hm / Hm[2, 2]).flatten()[:8]
    warped = grid.transform((W, H), Image.PERSPECTIVE, tuple(coeffs), resample=Image.BICUBIC, fillcolor=paper)
    maskimg = Image.new('L', (G, G), 255).transform((W, H), Image.PERSPECTIVE, tuple(coeffs), resample=Image.BILINEAR, fillcolor=0)
    page.paste(warped, (0, 0), maskimg)
    a = np.asarray(page, dtype=np.float32)
    if camera:
        # the paper: its other side showing through, and its grain
        if not dark and rng.random() < 0.75:
            a = a * (1 - rng.uniform(0.04, 0.2) * show_through(rng, W, H, fonts))
        coarse = np.asarray(Image.fromarray((np.random.default_rng(rng.randrange(1 << 30)).random((max(2, H // 40), max(2, W // 40))) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), dtype=np.float32) / 255 - 0.5
        a = a + coarse * rng.uniform(4, 14) + np.random.default_rng(rng.randrange(1 << 30)).normal(0, rng.uniform(1.5, 5), a.shape)
        if rng.random() < 0.6:
            a, quad = barrel(a, rng.uniform(-0.03, 0.04), quad)
    # light: a slope across the page and perhaps a shadow
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    gx, gy = rng.uniform(-1, 1), rng.uniform(-1, 1)
    light = 1 + rng.uniform(0, 0.35) * ((xx / W - 0.5) * gx + (yy / H - 0.5) * gy)
    if rng.random() < 0.35:
        sx, sy, sr = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0.2, 0.7) * short
        light *= 1 - rng.uniform(0.15, 0.45) * np.clip(1 - np.hypot(xx - sx, yy - sy) / sr, 0, 1)
    a = a * light
    lo, hi = rng.uniform(0, 30), rng.uniform(215, 255)
    a = lo + (hi - lo) * np.clip(a, 0, 255) / 255
    if camera:
        # exposure: a camera in a room often makes the page darker and flatter
        gain, gamma = rng.uniform(0.55, 1.05), rng.uniform(0.8, 1.4)
        a = 255 * (np.clip(a, 0, 255) / 255) ** gamma * gain
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if rng.random() < 0.7:
        img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.2, 1.6)))
    a = np.asarray(img, dtype=np.float32)
    if camera and rng.random() < 0.5:
        # a hand's shake: the picture smeared a few pixels one way
        n = rng.randint(2, 5)
        dx, dy = rng.choice([(1, 0), (0, 1), (1, 1), (1, -1)])
        a = sum(np.roll(np.roll(a, k * dy, 0), k * dx, 1) for k in range(n)) / n
    a += np.random.default_rng(rng.randrange(1 << 30)).normal(0, rng.uniform(5, 12) if camera else rng.uniform(0, 7), a.shape)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if camera or rng.random() < 0.7:
        buf = io.BytesIO()
        img.save(buf, 'JPEG', quality=rng.randint(35, 75) if camera else rng.randint(45, 95))
        img = Image.open(io.BytesIO(buf.getvalue())).convert('L')
    return img, quad, (digits, kinds)


def cmd_render(args):
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    fonts = font_list()
    rng = random.Random(args.seed)
    k = 0
    def cells_of(text):
        cells = [ch for ch in text if ch in '0123456789.']
        if len(cells) != 81:
            sys.exit(f'a puzzle wants 81 cells: {text[:40]}...')
        return [int(ch) if ch.isdigit() else 0 for ch in cells]
    puzzles = []
    if args.puzzle:
        puzzles = [cells_of(args.puzzle)]
    if args.puzzles:
        puzzles = [cells_of(line[:81]) for line in Path(args.puzzles).read_text().splitlines() if line.strip()]
    while k < args.n:
        s = render_sample(rng, fonts, args.style, puzzles[k % len(puzzles)] if puzzles else None)
        if not s:
            continue
        img, quad, (digits, kinds) = s
        name = out / f'{k:05d}'
        img.save(str(name) + '.pgm')
        with open(str(name) + '.json', 'w') as f:
            json.dump({'corners': quad, 'digits': digits, 'kinds': ''.join(c or '.' for c in kinds)}, f)
        k += 1
    print(f'rendered {args.n} pictures in {out} ({len(fonts)} faces)')


# ── The network ───────────────────────────────────────────────────────────

def windows(x, k):
    return np.lib.stride_tricks.sliding_window_view(x, (k, k), axis=(2, 3))


class Net:
    def __init__(self, seed=1):
        r = np.random.default_rng(seed)
        he = lambda fan, shape: (r.standard_normal(shape) * math.sqrt(2 / fan)).astype(np.float32)
        self.p = {
            'c1w': he(25, (8, 1, 5, 5)), 'c1b': np.zeros(8, np.float32),
            'c2w': he(200, (16, 8, 5, 5)), 'c2b': np.zeros(16, np.float32),
            'f1w': he(256, (64, 256)), 'f1b': np.zeros(64, np.float32),
            'f2w': he(64, (10, 64)), 'f2b': np.zeros(10, np.float32),
        }
        self.m = {k: np.zeros_like(v) for k, v in self.p.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.p.items()}
        self.t = 0

    def forward(self, x, keep=False):
        p = self.p
        w1 = windows(x, 5)                                   # B,1,24,24,5,5
        z1 = np.einsum('bchwij,ocij->bohw', w1, p['c1w'], optimize=True) + p['c1b'][None, :, None, None]
        a1 = np.maximum(z1, 0)
        B = x.shape[0]
        r1 = a1.reshape(B, 8, 12, 2, 12, 2)
        m1 = r1.max(axis=(3, 5))                             # B,8,12,12
        w2 = windows(m1, 5)                                  # B,8,8,8,5,5
        z2 = np.einsum('bchwij,ocij->bohw', w2, p['c2w'], optimize=True) + p['c2b'][None, :, None, None]
        a2 = np.maximum(z2, 0)
        r2 = a2.reshape(B, 16, 4, 2, 4, 2)
        m2 = r2.max(axis=(3, 5))                             # B,16,4,4
        f = m2.reshape(B, 256)
        h = np.maximum(f @ p['f1w'].T + p['f1b'], 0)
        z = h @ p['f2w'].T + p['f2b']
        if keep:
            self.cache = (x, w1, z1, a1, r1, m1, w2, z2, a2, r2, m2, f, h)
        return z

    def backward(self, dz):
        p = self.p
        x, w1, z1, a1, r1, m1, w2, z2, a2, r2, m2, f, h = self.cache
        B = x.shape[0]
        g = {}
        g['f2w'] = dz.T @ h
        g['f2b'] = dz.sum(0)
        dh = dz @ p['f2w']
        dh[h <= 0] = 0
        g['f1w'] = dh.T @ f
        g['f1b'] = dh.sum(0)
        df = dh @ p['f1w']
        dm2 = df.reshape(B, 16, 4, 4)
        mask2 = (r2 == m2[:, :, :, None, :, None])
        da2 = (mask2 * dm2[:, :, :, None, :, None]).reshape(B, 16, 8, 8)
        dz2 = da2 * (z2 > 0)
        g['c2w'] = np.einsum('bchwij,bohw->ocij', w2, dz2, optimize=True)
        g['c2b'] = dz2.sum((0, 2, 3))
        pad = np.pad(dz2, ((0, 0), (0, 0), (4, 4), (4, 4)))
        dm1 = np.einsum('bohwij,ocij->bchw', windows(pad, 5), p['c2w'][:, :, ::-1, ::-1], optimize=True)
        mask1 = (r1 == m1[:, :, :, None, :, None])
        da1 = (mask1 * dm1[:, :, :, None, :, None]).reshape(B, 8, 24, 24)
        dz1 = da1 * (z1 > 0)
        g['c1w'] = np.einsum('bchwij,bohw->ocij', w1, dz1, optimize=True)
        g['c1b'] = dz1.sum((0, 2, 3))
        return g

    def step(self, g, lr, wd=1e-4):
        self.t += 1
        b1, b2 = 0.9, 0.999
        for k in self.p:
            gk = g[k] + wd * self.p[k] if k.endswith('w') else g[k]
            self.m[k] = b1 * self.m[k] + (1 - b1) * gk
            self.v[k] = b2 * self.v[k] + (1 - b2) * gk * gk
            mh = self.m[k] / (1 - b1 ** self.t)
            vh = self.v[k] / (1 - b2 ** self.t)
            self.p[k] -= (lr * mh / (np.sqrt(vh) + 1e-8)).astype(np.float32)


def softmax(z):
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def load_cells(path):
    raw = np.fromfile(path, dtype=np.uint8)
    rec = 785
    n = raw.size // rec
    raw = raw[:n * rec].reshape(n, rec)
    y = raw[:, 0].astype(np.int64)
    x = raw[:, 1:].astype(np.float32).reshape(n, 1, 28, 28) / 255
    return x, y


def augment(x, rng):
    out = np.empty_like(x)
    for i in range(x.shape[0]):
        dx, dy = rng.integers(-1, 2), rng.integers(-1, 2)
        out[i, 0] = np.roll(np.roll(x[i, 0], dy, 0), dx, 1)
    gamma = rng.uniform(0.7, 1.4, (x.shape[0], 1, 1, 1)).astype(np.float32)
    return np.clip(out, 0, 1) ** gamma


def cmd_train(args):
    x, y = load_cells(args.data)
    rng = np.random.default_rng(7)
    idx = rng.permutation(len(y))
    x, y = x[idx], y[idx]
    nval = max(1000, len(y) // 20)
    xv, yv, xt, yt = x[:nval], y[:nval], x[nval:], y[nval:]
    print(f'{len(yt)} training cells, {len(yv)} held back; per class', np.bincount(y, minlength=10).tolist())
    net = Net()
    B = 128
    epochs = args.epochs
    for ep in range(epochs):
        order = rng.permutation(len(yt))
        lr = 0.002 * (0.5 * (1 + math.cos(math.pi * ep / epochs)))
        loss = 0
        for k in range(0, len(order) - B + 1, B):
            bi = order[k:k + B]
            xb = augment(xt[bi], rng)
            z = net.forward(xb, keep=True)
            pr = softmax(z)
            loss += -np.log(pr[np.arange(B), yt[bi]] + 1e-9).mean()
            dz = pr
            dz[np.arange(B), yt[bi]] -= 1
            net.step(net.backward(dz / B), lr)
        pv = np.concatenate([net.forward(xv[k:k + 512]).argmax(1) for k in range(0, len(yv), 512)])
        acc = (pv == yv).mean()
        print(f'epoch {ep + 1}/{epochs}: loss {loss / (len(order) // B):.4f}, held-back accuracy {acc * 100:.2f} %', flush=True)
    conf = np.zeros((10, 10), int)
    for a, b in zip(yv, pv):
        conf[a, b] += 1
    print('confusion (rows true, columns read):')
    print(conf)
    model = {
        'about': 'sudoku.html digit reader: 28x28 ink -> 0 (no digit) or 1-9; sudoku/scripts/train-sudoku-digits.py',
        'classes': 10,
        'accuracy': round(float(acc), 5),
        'weights': {k: base64.b64encode(v.astype('<f4').tobytes()).decode() for k, v in net.p.items()},
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(model, separators=(',', ':')) + '\n')
    print(f'wrote {out} ({out.stat().st_size} bytes)')


def cmd_all(args):
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    parts = []
    for k in range(args.jobs):
        d = work / f'set{k}'
        parts.append(subprocess.Popen([sys.executable, __file__, 'render', '--out', str(d), '--n', str(args.n // args.jobs), '--seed', str(1000 + k)]))
    for p in parts:
        p.wait()
    cells = work / 'cells.bin'
    if cells.exists():
        cells.unlink()
    for k in range(args.jobs):
        subprocess.run(['node', str(ROOT / 'sudoku/scripts/sudoku-scan-dump.mjs'), str(work / f'set{k}'), str(cells), '--append'], check=True)
    cmd_train(argparse.Namespace(data=str(cells), out=args.out, epochs=args.epochs))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('render')
    r.add_argument('--out', required=True)
    r.add_argument('--n', type=int, default=200)
    r.add_argument('--seed', type=int, default=1)
    r.add_argument('--puzzle', help='81 cells (0 or . empty): draw this puzzle rather than random digits')
    r.add_argument('--puzzles', help='a file of puzzles, one a line (81 cells first): drawn in turn')
    r.add_argument('--style', choices=('mixed', 'camera', 'print'), default='mixed',
                   help='camera: every picture a frame from a phone camera; print: none; mixed: about a third')
    t = sub.add_parser('train')
    t.add_argument('--data', required=True)
    t.add_argument('--out', default=str(OUT_MODEL))
    t.add_argument('--epochs', type=int, default=12)
    a = sub.add_parser('all')
    a.add_argument('--work', default='/tmp/sudoku-digits')
    a.add_argument('--n', type=int, default=3000)
    a.add_argument('--jobs', type=int, default=8)
    a.add_argument('--out', default=str(OUT_MODEL))
    a.add_argument('--epochs', type=int, default=12)
    args = ap.parse_args()
    {'render': cmd_render, 'train': cmd_train, 'all': cmd_all}[args.cmd](args)


if __name__ == '__main__':
    main()
