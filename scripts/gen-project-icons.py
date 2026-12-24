#!/usr/bin/env python3
"""Emit the pictures that stand beside the projects on the front page
(index.html) and on the page for an address that does not exist (404.html):
resources/images/<page>-icon.svg, for every project whose page has no icon of
its own. The other pages' icons are drawn by the gen-*-icon.py beside this one.

    python3 scripts/gen-project-icons.py            # all of them
    python3 scripts/gen-project-icons.py proj rdc   # these

SVG only: nothing but those two pages shows them, at 36 to 40 pixels. Each is
built from blocks in the kvot mark's isometric language (scripts/kvot_icon.py),
and its own comment says what it is. Edit the drawings below, never the
numbers in the SVGs.

Nothing is written unless every edge is horizontal, vertical or at 30 degrees
(steeper in a drawing that is stretched, STRETCHED below); the drawing fits the
square; and every face is drawn after the faces it hides.

A new project needs a picture here (or an icon of its own): landing.js finds it
by the page's name.
"""
import sys
import textwrap

import kvot_icon as K

IMAGES = K.ROOT / 'resources/images'


def rect(a0, b0, a1, b1):
    return [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]


def bars(heights, width):
    """The outline of a row of bars that stand against each other."""
    n = len(heights)
    outline = [(0, 0), (n * width, 0)]
    for i in range(n - 1, -1, -1):
        for corner in (((i + 1) * width, heights[i]), (i * width, heights[i])):
            if outline[-1] != corner:
                outline.append(corner)
    return outline


def pierced(outline, x0, x1, holes):
    """An upright outline with rectangular holes (u0, z0, u1, z1) through it.
    The solid is thicker than a hole is wide or high, so that nothing behind it
    shows through: what one sees in a hole is its floor and its far side, and
    these are painted on the front."""
    faces = K.upright(outline, x0, x1)
    for u0, z0, u1, z1 in holes:
        w, h = u1 - u0, z1 - z0
        if x1 - x0 < min(w, h):
            sys.exit('not written: one would see through a hole')
        if h <= w:
            floor = [(u0, z0), (u1, z0), (u1 - h, z1), (u0, z1)]
            side = [(u1, z0), (u1, z1), (u1 - h, z1)]
        else:
            floor = [(u0, z0), (u1, z0), (u0, z0 + w)]
            side = [(u1, z0), (u1, z1), (u0, z1), (u0, z0 + w)]
        faces.append((K.TOP, [(x1, u, z) for u, z in floor]))
        faces.append((K.LEFT, [(x1, u, z) for u, z in side]))
    return faces


def sunk(outline, z0, z1, holes):
    """A flat outline with square holes (x0, u0, side) sunk into its top,
    deeper than they are wide: one sees two of a hole's sides."""
    faces = K.flat(outline, z0, z1)
    for x0, u0, side in holes:
        if z1 - z0 < side:
            sys.exit('not written: one would see the bottom of a hole')
        x1, u1 = x0 + side, u0 + side
        faces.append((K.RIGHT, [(x, u, z1) for x, u in ((x0, u0), (x1, u0), (x0, u1))]))
        faces.append((K.LEFT, [(x, u, z1) for x, u in ((x1, u0), (x1, u1), (x0, u1))]))
    return faces


def halves(first, count, gap):
    """A row of cubes along x, on one floor, each of half the volume of the one before."""
    out, x, side = [], 0, first
    for _ in range(count):
        out.append(K.box(x, x + side, (first - side) / 2, (first + side) / 2, 0, side))
        x += side + gap
        side *= 0.5 ** (1 / 3)
    return out


def bitten(side, bite):
    """A cube without the block at its nearest corner."""
    s, b = side, side - bite
    return [
        (K.TOP, [(0, 0, s), (b, 0, s), (b, bite, s), (s, bite, s), (s, s, s), (0, s, s)]),
        (K.RIGHT, [(s, 0, 0), (s, s, 0), (s, s, s), (s, bite, s), (s, bite, b), (s, 0, b)]),
        (K.LEFT, [(0, 0, 0), (s, 0, 0), (s, 0, b), (b, 0, b), (b, 0, s), (0, 0, s)]),
        (K.TOP, [(b, 0, b), (s, 0, b), (s, bite, b), (b, bite, b)]),
        (K.RIGHT, [(b, 0, b), (b, bite, b), (b, bite, s), (b, 0, s)]),
        (K.LEFT, [(b, bite, b), (s, bite, b), (s, bite, s), (b, bite, s)]),
    ]


# The page's name in lower case: the project's name, what the drawing is, and
# its shapes. In the world, x runs towards the viewer's right, u to the right
# and away, z up; the drawing is scaled to the square afterwards.
DRAWINGS = {
    'canister_inventory': (
        'Canister Inventory',
        'The cast insert of a canister, cut across: the four channels that the fuel assemblies of a pressurised '
        'water reactor stand in.',
        [sunk(rect(0, 0, 32, 32), 0, 16, [(x, u, 9.2) for x in (4.5, 18.3) for u in (4.5, 18.3)])]),
    'farf31': (
        'FARF31 Far-Field Transport',
        'A block of rock with a fracture through it: the way the water takes.',
        [K.box(0, 12, 0, 34, 0, 26), K.box(17, 29, 0, 34, 0, 26)]),
    'facsimile': (
        'Canister Radiolysis',
        'A molecule of water in cubes, the oxygen and its two hydrogens: what the radiation takes apart.',
        [K.box(0, 20, 0, 20, 0, 20), K.box(20, 31, 4.5, 15.5, 0, 11), K.box(4.5, 15.5, -11, 0, 0, 11)]),
    'erosion_corrosion': (
        'Erosion and Corrosion',
        'A cube that has lost its nearest corner.',
        [bitten(30, 13)]),
    'simplefunctions': (
        'Simple Functions',
        'The letter f, for a function.',
        [K.upright([(7, 0), (15, 0), (15, 16), (24, 16), (24, 23), (15, 23), (15, 31), (27, 31), (27, 38), (7, 38),
                    (7, 23), (0, 23), (0, 16), (7, 16)], 0, 9)]),
    'skbref': (
        'SKB Reference Checker',
        'A tick: a reference that has been checked.',
        [K.flat([(0, 0), (22, 0), (22, 40), (13, 40), (13, 9), (0, 9)], 0, 6)]),
    'zoterify': (
        'Zoterify',
        'A citation as it stands in a text, [1].',
        [K.upright([(0, 0), (12, 0), (12, 6.5), (7, 6.5), (7, 31.5), (12, 31.5), (12, 38), (0, 38)], 0, 7),
         K.upright(rect(20.5, 6, 27.5, 32), 0, 7),
         K.upright([(36, 0), (48, 0), (48, 38), (36, 38), (36, 31.5), (41, 31.5), (41, 6.5), (36, 6.5)], 0, 7)]),
    'skb_qa_summary': (
        'SKB QC Summary',
        'A list of three rows, each with its box to tick.',
        [K.upright(rect(u0, 13 * i, u1, 13 * i + 8), 0, 8)
         for i, length in enumerate((20, 29, 24)) for u0, u1 in ((0, 8), (13, 13 + length))]),
    'distributions': (
        'Probability Distributions',
        'A histogram of five bars, the highest in the middle.',
        [K.upright(bars([8, 21, 33, 21, 8], 8.5), 0, 11)]),
    'logn': (
        'Lognormal Conversions',
        'The letters ln, for the natural logarithm: a value is lognormal when the logarithm of it is normal.',
        [K.upright(rect(0, 0, 8, 34), 0, 9),
         K.upright([(14, 0), (21.5, 0), (21.5, 15), (29.5, 15), (29.5, 0), (37, 0), (37, 22.5), (14, 22.5)], 0, 9)]),
    'proj': (
        'Swedish Coordinate Conversions',
        'A pin in a map.',
        [K.box(0, 34, 0, 34, 0, 5), K.box(14, 20, 14, 20, 5, 20), K.box(9.5, 24.5, 9.5, 24.5, 20, 35)]),
    'rdc': (
        'Radionuclide Decay Chains',
        'What is left after one half-life, and after another: each cube has half the volume of the one before it.',
        halves(17, 3, 6)),
    'arsredovisning': (
        'Digital årsredovisning',
        'Three bars, one for each year.',
        [K.box(0, 11, 0, 10, 0, 14), K.box(0, 11, 14, 24, 0, 25), K.box(0, 11, 28, 38, 0, 38)]),
    'inkomstdeklaration': (
        'Inkomstdeklaration',
        'A percent sign.',
        [K.box(0, 7, 0, 40, 14, 20.5), K.box(0, 9, 3, 14, 26, 37), K.box(0, 9, 26, 37, -2.5, 8.5)]),
    'cyklar': (
        'Ute och cyklar',
        'A bicycle: the name is Swedish for being far off the mark, word for word "out cycling".',
        [pierced([(0, 0), (18, 0), (18, 13), (26, 13), (26, 0), (44, 0), (44, 18), (38, 18), (38, 33), (27, 33),
                  (27, 28), (32, 28), (32, 19), (12, 19), (12, 28), (17, 28), (17, 33), (1, 33), (1, 28), (6, 28),
                  (6, 18), (0, 18)], 0, 8, [(5.5, 5.5, 12.5, 12.5), (31.5, 5.5, 38.5, 12.5)])]),
    'premiar': (
        'Premiär',
        'A piece of film, with the holes that carry it along.',
        [pierced(rect(0, 0, 44, 32), 0, 6, [(4.5 + 13 * i, z, 11 + 13 * i, z + 5.5) for i in range(3) for z in (4, 22.5)])]),
    'karaoke': (
        'Karaoke',
        'A microphone.',
        [K.box(5, 12, 5, 12, 0, 24), K.box(2.5, 14.5, 2.5, 14.5, 24, 28), K.box(0, 17, 0, 17, 28, 45)]),
    'vectorize': (
        'Vectorize',
        'A point on a curve with the two handles that bend it.',
        [K.box(5, 9, 0, 14, 5, 9), K.box(5, 9, 28, 42, 5, 9), K.box(0, 14, 14, 28, 0, 14),
         K.box(2.5, 11.5, -9, 0, 2.5, 11.5), K.box(2.5, 11.5, 42, 51, 2.5, 11.5)]),
}


# Drawn this many times taller for its width than true isometric. A tick can
# only lie flat, since upright its strokes would leave the three axes, and flat
# it is too low to read as one: PyLAB's chevrons, drawn the same way, are too.
STRETCHED = {'skbref': 1.5}


def comment(name, what):
    said = [paragraph(what), K.RULES]
    if name in STRETCHED:
        said.append(paragraph(f'One rule is bent here: the drawing is stretched upright, {STRETCHED[name]:g} times '
                              'taller for its width than true isometric, so that it stands like a tick.'))
    said.append(paragraph('Generated by scripts/gen-project-icons.py, not typed. Change the drawing there and run '
                          'it again rather than editing the numbers here.'))
    return '\t<!--\n' + '\n\n'.join(said) + '\n\t-->\n'


def paragraph(text):
    return '\n'.join('\t\t' + line for line in textwrap.wrap(text, 68))


def main():
    names = sys.argv[1:] or list(DRAWINGS)
    for name in names:
        if name not in DRAWINGS:
            sys.exit(f'no drawing named {name}; there are ' + ', '.join(DRAWINGS))
    written = {}
    for name in names:
        title, what, shapes = DRAWINGS[name]
        faces, _ = K.order(shapes)
        stretch = STRETCHED.get(name, 1.0)
        placed, _ = K.place(faces, stretch=stretch)
        errors = K.problems(placed, stretch)
        if errors:
            sys.exit(f'nothing written; {name}:\n  ' + '\n  '.join(errors))
        written[name] = K.svg(placed, title, comment(name, what))
    for name, text in written.items():
        (IMAGES / f'{name}-icon.svg').write_text(text)
    print(f'wrote {len(written)} drawings to {IMAGES.relative_to(K.ROOT)}')


if __name__ == '__main__':
    main()
