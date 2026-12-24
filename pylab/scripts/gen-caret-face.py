#!/usr/bin/env python3
"""Write the face 'PL Caret' into pylab/css/pylab.css: a font with nothing in
it but an ascent and a descent, which centres Safari's caret on the code.

A caret is as tall as the ascent and the descent of the first font of the
list, and stands where they put it. IBM Plex Mono's are uneven about its
letters, and the page evens them with ascent-override and descent-override,
which Safari does not have (27.2). There this face comes first in the list:
its one glyph is an empty one for a private character, so every letter still
comes from IBM Plex Mono.

Safari draws a caret from whole pixels, both its top and its height rounded
down: 0.7 px too high on the average. The ascent and the descent below allow
for it: at 10 to 24 px the caret's middle is at most 0.6 px from the letters'.

    python3 pylab/scripts/gen-caret-face.py        (needs fontTools)
"""
import base64
import io
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ASCENT, DESCENT, EM = 890, 410, 1000
CSS = Path(__file__).resolve().parent.parent / 'css/pylab.css'

fb = FontBuilder(EM, isTTF=True)
names = ['.notdef', 'none']
fb.setupGlyphOrder(names)
fb.setupCharacterMap({0xE000: 'none'})
fb.setupGlyf({n: TTGlyphPen(None).glyph() for n in names})
fb.setupHorizontalMetrics({n: (600, 0) for n in names})
fb.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT, lineGap=0)
fb.setupNameTable({'familyName': 'PL Caret', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=ASCENT, sTypoDescender=-DESCENT, sTypoLineGap=0, usWinAscent=ASCENT, usWinDescent=DESCENT, fsSelection=0x40 | 0x80, version=4)
fb.setupPost(isFixedPitch=1)
fb.font['head'].created = fb.font['head'].modified = 0      # (the same bytes each time)
fb.font.recalcTimestamp = False
fb.font.flavor = 'woff'
out = io.BytesIO()
fb.save(out)
face = base64.b64encode(out.getvalue()).decode()

css = CSS.read_text(encoding='utf-8')
new, n = re.subn(r"(@font-face \{ font-family: 'PL Caret'; src: url\(data:font/woff;base64,)[^)]*\)", lambda m: f'{m[1]}{face})', css)
if n != 1:
    raise SystemExit(f"{CSS}: {n} rules for the face 'PL Caret', where there is to be one")
CSS.write_text(new, encoding='utf-8')
print(f'{CSS.name}: {len(out.getvalue())} bytes, ascent {ASCENT}, descent {DESCENT} of {EM}')
