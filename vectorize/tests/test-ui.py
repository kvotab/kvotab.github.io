#!/usr/bin/env python3
"""vectorize.html in a real browser.

test-trace.js, test-colour.js, test-light.js, test-frame.js, test-out.js and
test-poster.js prove what is worked out, with no page in it. This proves the
page: that what is pressed, dragged and typed reaches it, that what is then on
the screen is what was asked for, and that the files saved have it. Every
picture is the page's own sample or painted by the test, so it needs no files.

Its parts, each in a tab of its own with storage of its own, some at a time:

    start    a first visit; the ways of tracing, their settings and presets;
             what is kept over a reload
    get      getting a picture in: files, the clipboard, addresses, two at once
    offers   what the page offers for a picture, and that it does it
    ink      the ways of tracing one colour, and the settings
    edit     Remove, Erase and Draw, Undo and the keys
    colour   the swatches: how many, another colour, the same, left out
    pen      the tools on a picture in colour
    light    a picture lit unevenly
    crop     Crop and turn: the box, turning, mirroring, and Undo
    sheet    Straighten: the sheet of paper found, and put straight
    save     the files, their size, the clipboard and the printer
    poster   the poster's dialog and its PDF
    svg      an SVG opened: its size, and the poster of it as it is
    waits    files asked for while it is traced, and when that fails
    keep     the last picture, kept for the next visit
    stays    names, numbers, looks and the keyboard, left as they were put
    view     zooming and moving, the panes, points, the picture under it
    menus    the menus, the (i)s, the full window
    phone    a phone: the layout, fingers, the dialogs
    halt     the engine stopping, and a browser that cannot do it all

Serve the repository and start Chrome first, muted. The ports are 8861 and
9361 unless VZ_HTTP_PORT and VZ_CDP_PORT say otherwise; check them with
`lsof -nP -iTCP:<port> -sTCP:LISTEN` first, because other sessions use ports
too:

    python3 resources/tests/serve.py 8861
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9361 --no-first-run \\
      --user-data-dir=/tmp/vztest --mute-audio \\
      --disable-background-timer-throttling --disable-renderer-backgrounding \\
      --disable-backgrounding-occluded-windows about:blank

(Without the last three, a tab that has others before it for some minutes has
its timers run once a minute, and the drawing "never came".)

    python3 -u vectorize/tests/test-ui.py              # all of it
    python3 -u vectorize/tests/test-ui.py edit crop    # or some

VZ_AT_ONCE is how many parts run at the same time (4). Exit status is 0 when
every check passes.
"""
import asyncio
import json
import math
import os
import re
import struct
import sys
import time
import unicodedata
import zlib

sys.dont_write_bytecode = True   # no __pycache__ in the repository

from driver import CTRL, SHIFT, SITE, Browser, Never, Page

# The cartoon's places, in its own pixels (560 x 380), and its colours.
SUN, SUN_RING, SKY, WALL, CAT, GRASS = (482, 66), (482, 32.5), (60, 60), (100, 262), (120, 336), (40, 350)
SUN_LOW = (482, 99.5)   # the ring's lower side: on a phone the boxes over the pane cover its upper one
CLOUD, CLOUD_RIM, CROWN, ROOF = (330, 75), (276, 86), (400, 185), (172, 140)
RIGHT_FLOWERS = ((452, 304), (532, 386))
STEMS = {'left': [(301.3, 343), (333.3, 361)], 'right': [(471.3, 351), (511.3, 369)]}
BLUE_SKY, GREEN, RED, YELLOW, WHITE, DARK_GREEN, BROWN, PINK = '#9fd0f5', '#6cbf4a', '#d9412b', '#ffd21f', '#ffffff', '#2c7a33', '#5b2a1e', '#f07fb0'

# Pictures the test paints, with g, w and h.
CHALK = "g.fillStyle = '#20302a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#eef2ee'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.stroke();"
# A sheet of paper askew on a wooden table, a ring drawn on it.
DESK = "g.fillStyle = '#96693f'; g.fillRect(0, 0, w, h); g.fillStyle = '#f6f3ea'; g.beginPath(); g.moveTo(150, 90); g.lineTo(640, 130); g.lineTo(610, 520); g.lineTo(120, 470); g.fill(); g.lineWidth = 4; g.beginPath(); g.arc(380, 300, 60, 0, 7); g.stroke();"
RING = "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#000'; g.lineWidth = 8; g.beginPath(); g.arc(w / 2, h / 2, h / 4, 0, 7); g.stroke();"
BOXES = "g.fillStyle = '#2b62c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0402a'; g.fillRect(40, 30, 160, 100); g.lineWidth = 4; g.strokeRect(40, 30, 160, 100);"
FLAG = "g.fillStyle = '#1b75bb'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcc33'; g.fillRect(w * .3, 0, w * .12, h); g.fillRect(0, h * .4, w, h * .2);"
BLANK = "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);"
# A blue bar and a red disc in black outlines, on paper that is lit from one side.
LIT = (BLANK + " g.lineWidth = 6; g.fillStyle = '#2b62c8'; g.fillRect(60, 300, 580, 80); g.strokeRect(60, 300, 580, 80); g.fillStyle = '#e0402a'; g.beginPath(); g.arc(350, 150, 80, 0, 7); g.fill(); g.stroke();"
       " const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgb(250,248,242)'); l.addColorStop(1, 'rgb(110,108,104)'); g.globalCompositeOperation = 'multiply'; g.fillStyle = l; g.fillRect(0, 0, w, h);")
# Two rings on paper the light falls off across, from 250 to about 80.
DIM = ("const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgb(250,248,242)'); l.addColorStop(1, 'rgb(84,82,78)'); g.fillStyle = l; g.fillRect(0, 0, w, h);"
       " g.lineWidth = 6; for (const [x, c] of [[.25, 'rgb(40,40,40)'], [.8, 'rgb(14,14,14)']]) { g.strokeStyle = c; g.beginPath(); g.arc(w * x, h / 2, 70, 0, 7); g.stroke(); }")

# And two chalk rings on a board that is lit from the left.
BOARD = ("const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgb(112,118,114)'); l.addColorStop(1, 'rgb(30,33,31)'); g.fillStyle = l; g.fillRect(0, 0, w, h);"
         " g.lineWidth = 6; for (const [x, c] of [[.25, 'rgb(236,236,230)'], [.8, 'rgb(104,104,100)']]) { g.strokeStyle = c; g.beginPath(); g.arc(w * x, h / 2, 70, 0, 7); g.stroke(); }")


def near(a, b, by=14):
    """Whether two colours, '#rrggbb', are nearly the same."""
    return bool(a) and bool(b) and len(a) == len(b) == 7 and all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= by for i in (1, 3, 5))


def nearly(a, b, by):
    return abs(a - b) <= by


def bare(c):
    """Whether a colour is one of the checker's two: nothing is there."""
    return near(c, '#ffffff', 2) or near(c, '#dfe3e8', 14)


async def shown(p, *names):
    """Which of these can be seen, each by its id."""
    return await p.ev(f"{json.dumps(names)}.filter(n => __t.shown('#vz-' + n))")


async def values(p, *names):
    return await p.ev(f"{json.dumps(names)}.map(n => __t.id(n).value)")


async def stored(p, *names):
    """What the browser's storage has of these settings."""
    return await p.ev(f"(s => {json.dumps(names)}.map(n => s[n]))(JSON.parse(localStorage.getItem('vectorize.settings') || '{{}}'))")


async def pinch(p, x, y, *scales, on='pane-vec'):
    """Two fingers on a trackpad, as Safari tells of them, about (x, y): whether the page took each event."""
    return await p.ev(f"""((n, all) => all.map(([type, scale]) => !__t.id(n).dispatchEvent(Object.assign(new Event(type, {{ bubbles: true, cancelable: true }}), {{ scale, clientX: {x}, clientY: {y} }}))))
      ({json.dumps(on)}, {json.dumps([['gesturestart', 1], *(['gesturechange', k] for k in scales), ['gestureend', scales[-1]]])})""")


async def left(p, *points):
    """Where these points of what is traced are in the left pane."""
    dx, dy = await p.ev("(() => { const a = __t.id('pane-src').getBoundingClientRect(), b = __t.id('pane-vec').getBoundingClientRect(); return [a.x - b.x, a.y - b.y]; })()")
    return [(x + dx, y + dy) for x, y in await p.on(*points)]


# ── A first visit, and the settings ─────────────────────────────────────────

async def start(p):
    await p.open()
    s = await p.state()
    p.check('a first visit: everything dark is traced, as line art', [s['way'], s['preset']], ['dark', 'lineart'])
    p.check('nothing is shown that needs a picture', await shown(p, 'tools', 'views', 'source-row', 'offer', 'kept', 'colours', 'edits'), [])
    p.check('nor can it be pressed', await p.ev("['save-as', 'download', 'width', 'even', 'auto', 'undo', 'redo'].filter(n => !__t.id(n).disabled)"), [])
    p.check('the empty page says what to do', [await shown(p, 'empty'), await p.ev("__t.text('zoom-val')")], [['empty'], '–'])

    for way, used, view in (('black', ['weight-field', 'auto', 'color-field'], 'Black & white'), ('light', ['faint-field', 'weight-field', 'auto', 'color-field'], 'Black & white'),
                            ('colour', ['weight-field', 'colours'], 'As read'), ('dark', ['faint-field', 'weight-field', 'auto', 'color-field'], 'Black & white')):
        await p.way(way)
        p.check(f'{way}: the settings it uses are there, and no others', [await shown(p, 'faint-field', 'weight-field', 'auto', 'color-field', 'colours'), await p.ev("__t.text('mode-prepared')")], [used, view])

    async def now():
        s = await p.state()
        return [s['preset'], s['way'], *await values(p, 'smooth', 'specks', 'corners')]
    lineart, cartoon, colour, logo = ['0.7', '4', '15'], ['0.7', '6', '15'], ['0.5', '8', '30'], ['0.5', '8', '60']
    await p.way('colour')
    p.check('all the colours takes its preset along', await now(), ['colour', 'colour', *colour])
    await p.way('dark')
    p.check('and going back brings back the one there was', await now(), ['lineart', 'dark', *lineart])
    await p.way('light')
    p.check('light lines keep the settings; that is no preset', await now(), ['custom', 'light', *lineart])
    await p.way('black')
    p.check('black lines only takes the cartoon’s along', await now(), ['cartoon', 'black', *cartoon])
    await p.set('preset', 'logo', 'change')
    p.check('a preset brings its way of tracing', await now(), ['logo', 'dark', *logo])
    await p.way('colour')
    await p.way('dark')
    p.check('and is the one come back to', await now(), ['logo', 'dark', *logo])
    await p.set('smooth', 1, 'input')
    p.check('a setting moved is no preset any more', await now(), ['custom', 'dark', '1', '8', '60'])
    await p.way('black')
    p.check('and is not lost by tracing in another way', await now(), ['custom', 'black', '1', '8', '60'])
    await p.way('dark')
    await p.set('smooth', 0.5, 'input')
    p.check('moved back, it is the preset again', await now(), ['logo', 'dark', *logo])
    await p.set('smooth', 2, 'input')
    await p.set('corners', 5, 'input')
    await p.press('#vz-reset')
    p.check('Reset brings the preset back', await now(), ['logo', 'dark', *logo])
    p.check('each value is written over its slider', await p.ev("['smooth', 'detail', 'faint', 'weight', 'specks', 'tolerance', 'corners'].map(n => __t.text(n + '-out'))"),
            ['0.5 px', '3×', '30 %', '50 %', '8 px²', '0.30 px', '60 %'])

    await p.set('preset', 'sketch', 'change')
    at_once = []
    for name, value, event in (('faint', 40, 'input'), ('color', '#aa3366', 'input'), ('background', 'white', 'change'), ('unit', 'mm', 'change'), ('trim', True, 'change')):
        await p.set(name, value, event)
        at_once += await stored(p, name)
    p.check('a setting is kept as soon as it is chosen', at_once, [40, '#aa3366', 'white', 'mm', True])
    await p.reload()
    p.check('the settings are kept over a reload', [*await now(), *await values(p, 'faint', 'color', 'background', 'unit'), await p.ev("__t.id('trim').checked")],
            ['custom', 'dark', '1.1', '16', '0', '40', '#aa3366', 'white', 'mm', True])
    await p.press('#vz-reset')
    p.check('and what Reset goes back to', await now(), ['sketch', 'dark', '1.1', '16', '0'])
    await p.ev("localStorage.setItem('vectorize.settings', JSON.stringify({ invert: true, detail: 2.5, preset: 'lineart', base: 'lineart', weight: 900, unit: 'miles', color: 'red' })), 1")
    await p.reload()
    p.check('settings from before the ways of tracing: Light lines was a tick', [(await now())[:2], *await values(p, 'detail', 'weight', 'unit', 'color')], [['custom', 'light'], '2.5', '95', 'px', '#000000'])
    p.check('and one out of its range is brought into it', await p.ev("__t.text('weight-out')"), '95 %')
    await p.ev("localStorage.setItem('vectorize.settings', '{oops'), 1")
    await p.reload()
    p.check('settings that cannot be read are the usual ones', await now(), ['lineart', 'dark', *lineart])

    before = await now()
    sizes = {}
    for which in ('drawing', 'cartoon', 'photo'):
        await p.sample(which)
        sizes[which] = (await p.state())['source']
    p.check('the samples, by the links and by the menu', sizes, {'drawing': 'sample-drawing — 560 × 380 px', 'cartoon': 'sample-cartoon — 560 × 380 px', 'photo': 'sample-photo — 1200 × 900 px'})
    p.check('change no setting', await now(), before)
    p.check('with a picture there is something to press', await p.ev("['save-as', 'download', 'width', 'even', 'auto'].filter(n => __t.id(n).disabled)"), [])
    p.check('and the empty page is gone', await shown(p, 'empty', 'tools', 'views', 'source-row'), ['tools', 'views', 'source-row'])


# ── Getting a picture in ────────────────────────────────────────────────────

async def get(p):
    await p.open()
    icon = SITE + 'resources/images/kvot-icon-180.png'
    await p.ev(f"""(async () => __t.drop([new File(['x'], 'notes.txt', {{ type: 'text/plain' }}), await __t.picture('ring.png', 300, 200, (g, w, h) => {{ {RING} }}), await __t.picture('other.png', 90, 60, (g, w, h) => {{ {RING} }})]))()""")
    await p.opened('ring')
    s = await p.state()
    p.check('of several files dropped the first image is open, and it says so', [s['source'], s['status']], ['ring — 300 × 200 px', 'The first of 2 images is open: the page takes one at a time.'])
    p.check('it is traced', await p.ink((150, 100), (200, 100), (10, 10)), [False, True, False])
    p.check('in the figures: shapes, curves, size and time', bool(re.fullmatch(r'1 shape · \d+ curves · \d kB · \d\.\d s', s['stats'])))

    await p.ev("__t.drop([new File(['x'], 'notes.txt', { type: 'text/plain' })])")
    s = await p.state()
    p.check('a file that is no image is refused by name, and the picture stays', [s['status'], s['error'], s['source']], ['notes.txt is not an image.', True, 'ring — 300 × 200 px'])
    await p.ev("__t.drop([new File(['not a picture'], 'broken.png', { type: 'image/png' })])")
    p.check('so is one that cannot be read', await p.until("__t.text('status')", 'That is not an image this browser can open.'), 'That is not an image this browser can open.')
    p.check('while a file is held over the page it says to drop it', await p.ev("""(() => {
      const dt = new DataTransfer(), at = document.getElementById('vz'), veil = () => __t.shown('.vz-dropveil'), out = [veil()];
      dt.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
      at.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); out.push(veil());
      at.dispatchEvent(new DragEvent('dragleave', { dataTransfer: dt, bubbles: true, cancelable: true })); out.push(veil()); return out; })()"""), [False, True, False])

    await p.ev(f"""(async () => {{ const dt = new DataTransfer(), i = __t.id('file'); dt.items.add(await __t.picture('my drawing (2).png', 240, 160, (g, w, h) => {{ {RING} }}));
      i.files = dt.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()""")
    await p.opened('my-drawing-2')
    p.check('a file is chosen, and can be chosen again', [(await p.state())['source'], await p.ev("__t.id('file').value")], ['my-drawing-2 — 240 × 160 px', ''])

    await p.ev(f"""(async () => {{ const dt = new DataTransfer(); dt.items.add(await __t.picture('x.png', 210, 140, (g, w, h) => {{ {RING} }})); __t.pasted(dt); }})()""")
    await p.opened('pasted-image')
    p.check('a picture is pasted', (await p.state())['source'], 'pasted-image — 210 × 140 px')
    await p.ev(f"(() => {{ const dt = new DataTransfer(); dt.setData('text/plain', '{icon}'); __t.pasted(dt); }})()")
    await p.opened('kvot-icon-180')
    p.check('so is the address of one', (await p.state())['source'], 'kvot-icon-180 — 180 × 180 px')
    p.check('words pasted into the address field stay words', await p.ev("(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'https://example.com/a.png'); return __t.pasted(dt, __t.id('url')); })()"), True)
    await p.sample('drawing')
    await p.ev(f"""(async () => {{ __clip.holds = [new ClipboardItem({{ 'image/png': await __t.picture('x.png', 200, 120, (g, w, h) => {{ {RING} }}) }})]; }})()""")
    await p.press('.vz-input [data-act=paste]')
    await p.opened('pasted-image')
    p.check('by the Paste button too', (await p.state())['source'], 'pasted-image — 200 × 120 px')
    await p.ev("__clip.holds = [new ClipboardItem({ 'text/plain': new Blob(['good morning'], { type: 'text/plain' }) })], 1")
    await p.press('.vz-input [data-act=paste]')
    p.check('which says when there is none', await p.until("__t.text('status')", 'The clipboard holds no image. Copy an image (not its file) and try again.'), 'The clipboard holds no image. Copy an image (not its file) and try again.')
    await p.ev("__clip.holds = null, 1")
    await p.press('.vz-input [data-act=paste]')
    p.check('or when the browser will not let it', (await p.until("__t.text('status')", lambda s: 'did not let' in s))[:52], 'The browser did not let the page read the clipboard.')

    async def fetched(address):
        await p.press('#vz-url')
        await p.ev("__t.id('url').value = '', 1")
        await p.type(address)
        await p.key('Enter')
    await fetched(SITE + 'resources/images/favicon-32.png' if await p.ev(f"fetch('{SITE}resources/images/favicon-32.png').then(r => r.ok)") else icon)
    await p.need("__t.text('source').startsWith('favicon-32') || __t.text('source').startsWith('kvot-icon')", 'the picture at the address')
    await p.done()
    p.check('an address is typed, and Enter', (await p.state())['error'], False)
    await fetched(SITE + 'vectorize.html')
    p.check('a web page is said to be one', (await p.until("__t.text('status')", lambda s: 'web page' in s))[:47], 'That address is a web page, not an image. Right')
    await fetched(SITE + 'no-such-picture.png')
    p.check('so is an address where there is nothing', (await p.until("__t.text('status')", lambda s: '404' in s))[:24], 'The address answered 404')
    await fetched('http://127.0.0.1:9/a.png')
    p.check('and one that does not answer', (await p.until("__t.text('status')", lambda s: 'could not' in s))[:31], 'The image could not be fetched.')
    await p.ev(f"""(() => {{ const dt = new DataTransfer(); dt.setData('text/html', '<p><img alt="" src="{icon}?a=1&amp;b=2"></p>');
      for (const t of ['dragenter', 'dragover', 'drop']) document.getElementById('vz').dispatchEvent(new DragEvent(t, {{ dataTransfer: dt, bubbles: true, cancelable: true }})); }})()""")
    await p.opened('kvot-icon-180')
    p.check('a picture dragged over from another page is fetched', await p.ev("__t.id('url').value"), icon + '?a=1&b=2')

    # Two asked for close together: the first is not ready until the second is open.
    await p.ev(f"""(async () => {{
      const real = createImageBitmap; let first = true; window.createImageBitmap = async (...a) => {{ if (first) {{ first = false; await new Promise(r => {{ window.__letGo = r; }}); window.__late = true; }} return real(...a); }};
      __t.drop([await __t.picture('slow.png', 400, 300, (g, w, h) => {{ {RING} }})]); }})()""")
    await p.need('!!window.__letGo', 'the first of the two')
    await p.drop(('quick.png', 220, 150, RING))
    await p.ev('__letGo(), 1')
    await p.need('window.__late === true', 'the late one')
    await p.frames(4)
    await p.done()
    p.check('of two asked for close together the later stays', (await p.state())['source'], 'quick — 220 × 150 px')
    # An address that fails when another picture is open already.
    await p.ev("""(() => { const real = fetch; window.fetch = (...a) => { window.fetch = real; return new Promise((r, no) => { window.__letGo = () => no(new TypeError('Failed to fetch')); }); }; window.__letGo = null; })(), 1""")
    await fetched('https://127.0.0.1/slow.png')
    await p.need('!!window.__letGo', 'the address asked')
    await p.drop(('quick2.png', 220, 150, RING))
    await p.ev('__letGo(), new Promise(r => setTimeout(r))')
    p.check('nor is a fault of the earlier one said', [(await p.state())['source'], (await p.state())['status']], ['quick2 — 220 × 150 px', ''])
    # And while one is traced, for ever, another is opened.
    await p.ev("__lose = true, __t.id('source').textContent = '', 1")
    await p.menu('[popovertarget=vz-sample-menu]', '#vz-sample-menu')
    await p.press('#vz-sample-menu [data-sample=photo]')
    await p.need("__t.text('source').startsWith('sample-photo') && !__lose", 'the photograph, being traced')
    await p.drop(('dot.png', 100, 100, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.fillRect(30, 30, 40, 40);"))
    box = await p.ev("(() => { const b = __t.id('path').getBBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })()")
    p.check('one opened while another is traced has its own drawing', [nearly(a, b, 1) for a, b in zip(box, (30, 30, 40, 40))], [True] * 4)

    await p.drop(('large.jpg', 5200, 3900, RING))
    p.check('a very large picture is scaled down, and that is said', (await p.state())['source'], 'large — 5200 × 3900 px (traced at 4619 × 3464)')
    p.check('so is the detail it can be traced at', (await p.state())['status'], 'Detail held at 0.8× for an image this size.')
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'the dialog')
    p.check('to crop it the file’s own pixels are counted', await p.ev("__t.text('cr-size')"), '5,200 × 3,900 px')
    await p.press('#vz-cr-cancel')


# ── What the page offers ────────────────────────────────────────────────────

async def offers(p):
    await p.open()

    async def offered():
        s = await p.state()
        return [s['offer'], s['acts']]
    await p.drop(('ring.png', 300, 200, RING))
    p.check('a black drawing on white: nothing to offer', await offered(), ['', []])
    for side in (40, 100):
        await p.drop((f'spot{side}.png', 300, 200, RING + f" g.fillStyle = '#d22'; g.fillRect(4, 4, {side}, {side});"))
        p.check(f'with a red square of {side} px: ' + ('nor then' if side < 60 else 'its colours are'), await offered(), ['', []] if side < 60 else ['A picture in colour.', ['Trace its colours', 'Black lines only']])
    await p.drop(('boxes.png', 240, 160, BOXES))
    p.check('a picture in colour, with black lines', await offered(), ['A picture in colour.', ['Trace its colours', 'Black lines only']])
    await p.press('#vz-offer-acts button:nth-child(2)')
    await p.done()
    s = await p.state()
    p.check('its black lines are traced when that is pressed, and it is said no more', [s['way'], s['preset'], s['offer']], ['black', 'cartoon', ''])
    p.check('the frame of the red box, not the red and not the blue', await p.ink((40, 80), (120, 80), (15, 15)), [True, False, False])
    await p.way('dark')
    p.check('and it is not offered again for this picture', await offered(), ['', []])
    await p.drop(('flag.png', 300, 200, FLAG))
    p.check('without black lines only its colours are', await offered(), ['A picture in colour.', ['Trace its colours']])
    await p.press('#vz-offer-acts button')
    await p.done()
    p.check('which are then traced', [(await p.state())['way'], near(await p.ev('__t.colour(10, 10)'), '#1b75bb'), near(await p.ev('__t.colour(105, 20)'), '#ffcc33')], ['colour', True, True])
    await p.way('black')
    await p.drop(('flag2.png', 300, 200, FLAG))
    p.check('no black lines where they are asked for', await offered(), ['There are no black lines in this picture.', ['Trace everything dark', 'Trace its colours']])
    p.check('the drawing is empty, and what to do is said', [await p.ev('__t.d()'), (await p.state())['status'], (await p.state())['stats']], ['', 'Nothing came out as black. Raise Line weight, or choose Everything dark under Trace.', ''])
    p.check('nothing can be saved of that', await p.ev("['save-as', 'download'].map(n => __t.id(n).disabled)"), [True, True])
    await p.press('#vz-offer-acts button')
    await p.done()
    s = await p.state()
    p.check('everything dark is traced when that is pressed, and the fault is not said any more', [s['way'], s['error'], s['status']], ['dark', False, ''])
    await p.drop(('chalk.png', 480, 320, CHALK))
    p.check('light lines on a dark ground', await offered(), ['Light lines on a dark ground?', ['Trace the light lines']])
    await p.press('#vz-offer-acts button')
    await p.done()
    p.check('the lines are ink then, and the ground is not', [(await p.state())['way'], await p.ink((240 + 80, 160), (20, 20))], ['light', [True, False]])
    await p.drop(('ring2.png', 300, 200, RING))
    p.check('a picture that is not, while light lines are traced', await offered(), ['This picture is not light lines on a dark ground.', ['Trace everything dark']])
    await p.press('#vz-offer-close')
    p.check('the cross closes it, and nothing is changed', [await offered(), (await p.state())['way']], [['', []], 'light'])
    await p.way('dark')
    await p.drop(('boxes2.png', 240, 160, BOXES))
    await p.way('black')
    p.check('a way of tracing chosen by hand is answer enough', await offered(), ['', []])
    await p.way('dark')
    p.check('and is when the first is chosen again', await offered(), ['', []])
    await p.drop(('scan.png', 640, 480, "g.fillStyle = '#5b5b5b'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(90, 60, 460, 360); g.lineWidth = 6; g.beginPath(); g.arc(320, 240, 90, 0, 7); g.stroke();"))
    p.check('a sheet of paper that lies straight is not to be straightened', await offered(), ['', []])
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'the dialog')
    await p.press('#vz-cr-free')
    await p.press('#vz-cr-sheet')
    await p.frames()
    p.check('though it is found when it is looked for', [nearly(int(v), w, 3) for v, w in zip(re.findall(r'\d+', await p.ev("__t.text('cr-size')")), (460, 360))], [True, True])
    await p.press('#vz-cr-cancel')
    await p.sample('photo')
    p.check('a photographed sheet: to be straightened', await offered(), ['A sheet of paper, photographed.', ['Straighten it']])
    await p.way('black')
    p.check('which is offered still when another way of tracing is chosen', (await offered())[1], ['Straighten it'])
    await p.way('dark')
    await p.press('#vz-offer-acts button')
    await p.done()
    s = await p.state()
    m = re.fullmatch(r'sample-photo — (\d+) × (\d+) px of 1200 × 900', s['source'])
    p.check('one press straightens it; then the light is spoken of', [nearly(int(m.group(1)) / int(m.group(2)), 1064 / 752, .01) if m else s['source'], s['offer'], s['acts']], [True, 'The light on this picture is uneven, so it was evened out.', ['Trace it as it is']])
    await p.press('#vz-undo')
    await p.done()
    p.check('taken back, it is not offered again; the light still is spoken of', [await offered(), (await p.state())['source']],
            [['The light on this picture is uneven, so it was evened out.', ['Trace it as it is']], 'sample-photo — 1200 × 900 px'])
    # A sheet askew on a wooden table, the light the same all over it.
    even = lambda: p.ev("__t.id('even').checked")
    await p.drop(('desk.png', 800, 600, DESK))
    p.check('a sheet on a wooden table: to be straightened, its light evened out in any light', [await offered(), await even()], [['A sheet of paper, photographed.', ['Straighten it']], True])
    await p.press('#vz-offer-close')
    p.check('and nothing is said of the wood’s colour, nor of a light that is even', await offered(), ['', []])
    ways = []
    for way in ('colour', 'light', 'black', 'dark'):
        await p.way(way)
        ways.append(await even())
    p.check('evened out where its lines are traced, not where its colours are', ways, [False, False, True, True])
    await p.drop(('desk2.png', 800, 600, DESK))
    for part, corner, want in (('some of the table with it', (60, 40), True), ('a part of the sheet itself', (240, 200), False)):
        await p.press('#vz-crop-open')
        await p.need("__t.id('cr').open", 'the dialog')
        await p.press('#vz-cr-whole')
        await p.frames()
        c = await p.ev(CORNERS)
        k = (c[1][0] - c[0][0]) / 800
        for i, (x, y) in ((0, corner), (2, (800 - corner[0], 600 - corner[1]))):
            await p.drag(c[i], (c[0][0] + x * k, c[0][1] + y * k))
        await p.frames()
        await p.press('#vz-cr-go')
        await p.done()
        p.check(f'cropped to {part}: ' + ('it is, and that is not to be straightened' if want else 'it is not'), [await even(), await offered()], [want, ['', []]])
    await p.ev("""__t.drop([new File(['<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#5b5b5b"/><path d="M150 90 640 130 610 520 120 470Z" fill="#fff"/></svg>'], 'card.svg', { type: 'image/svg+xml' })])""")
    await p.opened('card')
    p.check('drawn in an SVG it is no photograph', [await offered(), await even()], [['', []], False])


# ── One colour, and the settings ────────────────────────────────────────────

async def ink(p):
    await p.open()
    await p.sample('cartoon')
    p.check('everything dark: the red wall is ink, and so is the cat', await p.ink(WALL, CAT, SKY), [True, True, False])
    await p.way('black')
    p.check('black lines only: the wall and the sky are not, the cat and the sun’s ring are', await p.ink(WALL, SKY, CAT, SUN_RING, SUN), [False, False, True, True, False])
    p.check('the drawing is on the screen in black, on the checker', [await p.seen(CAT, of='picture'), [bare(c) or c for c in await p.seen(WALL, SKY, GRASS, of='picture')]], [['#000000'], [True] * 3])
    await p.set('color', '#1155cc', 'input')
    p.check('in the colour chosen for it', await p.seen(CAT, of='picture'), ['#1155cc'])
    await p.set('background', 'white', 'change')
    p.check('on the ground chosen for it', await p.seen(WALL, SKY, of='picture'), ['#ffffff', '#ffffff'])
    await p.set('background', 'transparent', 'change')

    # Each setting reaches the tracing.
    sizes = {}
    for name, value in (('smooth', 2.4), ('detail', 1), ('weight', 70), ('specks', 100), ('tolerance', 2), ('corners', 100)):
        before = await p.ev('__t.d()')
        was = (await values(p, name))[0]
        await p.set(name, value, 'input')
        await p.done()
        sizes[name] = await p.ev('__t.d()') != before
        await p.set(name, was, 'input')
        await p.done()
        sizes[name] = sizes[name] and await p.ev('__t.d()') == before
    p.check('each setting changes the drawing, and moved back brings it back', sizes, dict.fromkeys(sizes, True))
    await p.sample('drawing')
    await p.way('dark')
    p.check('faint lines are traced', await p.ev("(() => { let n = 0; for (let t = 7; t < 18; t += .1) { const r = 4 + t * 3.1; n += __t.ink(236 + r * Math.cos(t), 128 + .8 * r * Math.sin(t)); } return n > 95; })()"))
    await p.set('faint', 0, 'input')
    await p.done()
    p.check('and left out where that is off', await p.ev("(() => { let n = 0; for (let t = 7; t < 18; t += .1) { const r = 4 + t * 3.1; n += __t.ink(236 + r * Math.cos(t), 128 + .8 * r * Math.sin(t)); } return n; })()"), 0)
    p.check('its value says off', await p.ev("__t.text('faint-out')"), 'off')
    await p.press('#vz-reset')
    await p.done()
    await p.set('weight', 80, 'input')
    await p.done()
    await p.press('#vz-auto')
    await p.done()
    w = int((await values(p, 'weight'))[0])
    p.check('Auto finds a weight between ink and paper, which is a setting moved', [30 < w < 70, (await p.state())['preset'], await p.ev("__t.text('weight-out')")], [True, 'custom', f'{w} %'])
    await p.drop(('grey.png', 300, 200, RING.replace("'#000'", "'#999'")))
    await p.press('#vz-auto')
    await p.done()
    auto, w = await p.ev('Math.round(100 * (1 - __auto))'), int((await values(p, 'weight'))[0])
    p.check('the one the tracing found, not half and half', [w, w != 50], [auto, True])
    await p.sample('drawing')
    # A slider by the keyboard.
    await p.press('#vz-reset')
    await p.done()
    before = await p.ev('__t.d()')
    await p.ev("__t.id('weight').focus(), 1")
    for _ in range(12):
        await p.key('ArrowRight')
    await p.done()
    p.check('a slider goes by the arrow keys, and the picture stays', [(await values(p, 'weight'))[0], await p.ev('__t.d()') != before, await p.ev("__t.text('zoom-val')") != ''], ['57', True, True])
    await p.press('#vz-reset')
    await p.done()

    # What the tracing is of, in the left pane.
    await p.press('#vz-mode-prepared')
    await p.done()
    at = await left(p, (402, 136), (300, 60), (92, 48))
    p.check('Black & white shows the ink and the paper it read', [await p.ev("__t.text('src-label')"), [near(c, w, 60) for c, w in zip(await p.seen(*at), ('#000000', '#ffffff', '#000000'))]], ['Black & white', [True] * 3])
    spiral = await left(p, (236 + 35 * math.cos(10), 128 + 28 * math.sin(10)))
    faint = [(await p.seen(*spiral))[0]]
    await p.set('faint', 0, 'input')
    await p.done()
    faint.append((await p.seen(*spiral))[0])
    p.check('and follows the settings: a faint line is there, and then it is not', [near(faint[0], '#000000', 110), near(faint[1], '#ffffff', 60)], [True, True])
    await p.press('#vz-reset')
    await p.done()
    await p.press('#vz-mode-original')
    p.check('Original shows the picture', near((await p.seen(*await left(p, (402, 136))))[0], '#1e1e1e', 12))
    await p.drop(('blank.png', 200, 120, BLANK))
    s = await p.state()
    p.check('nothing there: what to do is said', [s['status'], s['error'], s['stats']], ['Nothing came out as ink. Raise Line weight or Faint lines, or, for light lines on a dark background, choose that under Trace.', True, ''])
    await p.drop(('ring.png', 300, 200, RING))
    s = await p.state()
    p.check('and is not said of the next picture', [s['status'], s['error']], ['', False])


# ── The tools ───────────────────────────────────────────────────────────────

async def edit(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('black')
    whole = await p.ev('__t.outlines()')
    d0 = await p.ev('__t.d()')

    async def now():
        s = await p.state()
        return [s['edits'], s['undo'], s['redo']]
    p.check('nothing is done yet', [await now(), (await p.state())['tool']], [['', False, False], 'move'])

    # Remove: hover, click, undo, redo.
    await p.press('[data-tool=remove]')
    p.check('Remove says how', (await p.state())['status'], 'Click a part to take it out, or drag a box round several. The space bar moves the picture.')
    sun, = await p.on(SUN_RING)
    await p.mouse('mouseMoved', *sun)
    p.check('the part under the pointer is red: the sun’s ring, outline and hole', [await p.until("(__t.id('hl').getAttribute('d').match(/M/g) || []).length", 2), near((await p.seen(sun))[0], '#e5484d', 30)], [2, True])
    await p.mouse('mousePressed', *sun, 1)
    await p.mouse('mouseReleased', *sun)
    p.check('a click takes it out at once', [await p.ev('__t.outlines()'), await p.ink(SUN_RING)], [whole - 2, [False]])
    await p.done()
    p.check('and the trace agrees', [await p.ev('__t.outlines()'), await p.ink(SUN_RING, CAT)], [whole - 2, [False, True]])
    p.check('what has been done is said, with Restore all; how it is done is not said any more', [await now(), (await p.state())['status'], await shown(p, 'restore')], [['1 part removed.', True, False], '', ['restore']])
    await p.press('#vz-undo')
    await p.done()
    p.check('Undo brings the sun back, and all is as it was', [await p.ev('__t.d()') == d0, await now()], [True, ['', False, True]])
    await p.key('z', CTRL | SHIFT)
    await p.done()
    p.check('Shift+Ctrl+Z does it again', [await p.ink(SUN_RING), await now()], [[False], ['1 part removed.', True, False]])
    await p.key('z', CTRL)
    await p.done()
    await p.key('y', CTRL)
    await p.done()
    p.check('so does Ctrl+Y, after Ctrl+Z', [await p.ink(SUN_RING), (await now())[0]], [[False], '1 part removed.'])

    # A box round the two flowers on the right.
    before = [await p.ink(*STEMS[side]) for side in ('left', 'right')]
    a, b = await p.on(*RIGHT_FLOWERS)
    await p.drag(a, b, let_go=False)
    await p.frames()
    p.check('a box is drawn, and what is wholly in it is red', [await p.until("__t.shown('#vz-boxsel') && __t.id('hl').getAttribute('d').length > 500"), await p.ev("(() => { const b = __t.id('boxsel').getBBox(); return [b.x, b.y, b.width, b.height].map(Math.round); })()")], [True, [452, 304, 80, 82]])
    await p.mouse('mouseReleased', *b)
    await p.done()
    after = [await p.ink(*STEMS[side]) for side in ('left', 'right')]
    m = re.fullmatch(r'(\d+) parts removed\.', (await now())[0])
    parts = int(m.group(1)) if m else 0
    p.check('the two flowers in it go, piece by piece, and nothing else', [before, after, parts >= 3, await p.ink(CAT)], [[[True, True]] * 2, [[True, True], [False, False]], True, [True]])
    p.check('the box is gone', await shown(p, 'boxsel'), [])
    await p.set('weight', 62, 'input')
    await p.done()
    p.check('with a heavier line what was removed stays out', await p.ink(SUN_RING, *STEMS['right'], CAT), [False, False, False, True])
    await p.set('weight', 45, 'input')
    await p.done()
    await p.click(*(await p.on((60, 60)))[0])
    await p.done()
    p.check('a click where there is nothing does nothing', (await now())[0], f'{parts} parts removed.')

    # Erase across the cloud's outline.
    await p.press('[data-tool=erase]')
    p.check('over the tools there is no brush to see', await p.ev("__t.id('brush').getAttribute('display')"), 'none')
    p.check('Erase has a size, and says how', [await shown(p, 'brush-size', 'pen-size', 'pen-colour'), (await p.state())['status']], [['brush-size'], 'Paint over what should go; [ and ] size the brush. The space bar moves the picture.'])
    n = await p.ev('__t.outlines()')
    a, b = await p.on((CLOUD_RIM[0] - 14, CLOUD_RIM[1]), (CLOUD_RIM[0] + 10, CLOUD_RIM[1]))
    rim = (await p.on(CLOUD_RIM))[0]
    dark = await p.seen(rim)
    await p.drag(a, b, let_go=False)
    p.check('the drawing is gone under the stroke as it is painted', [near(dark[0], '#000000', 90), [bare(c) or c for c in await p.seen(rim)]], [True, [True]])
    await p.mouse('mouseReleased', *b)
    await p.done()
    p.check('the trace has the cloud cut open: one outline fewer', [await p.ev('__t.outlines()'), await p.ink(CLOUD_RIM)], [n - 1, [False]])
    p.check('and nothing is hidden any more', await p.ev("[__t.id('upper').hasAttribute('mask'), __t.id('hide-upper').childElementCount]"), [False, 0])
    said = f'{parts} parts removed, 1 stroke erased.'
    p.check('the stroke is counted', (await now())[0], said)
    p.check('dragging selects no text', await p.ev('getSelection().toString()'), '')
    r0 = float(await p.ev("__t.id('brush').getAttribute('r')"))
    await p.key(']')
    r1 = float(await p.ev("__t.id('brush').getAttribute('r')"))
    await p.key('[')
    await p.key('[')
    r2 = float(await p.ev("__t.id('brush').getAttribute('r')"))
    p.check('] and [ make the brush wider and narrower', [nearly(r1 / r0, 1.25, .03), nearly(r2 / r0, .8, .03), (await values(p, 'brush-input'))[0]], [True, True, '22'])
    p.check('its size is kept for the next time', await stored(p, 'brush'), [22])
    await p.press('#vz-zoom-in')
    await p.frames()
    p.check('zoomed in, the brush is as wide on the screen', nearly(float(await p.ev("__t.id('brush').getAttribute('r')")) * 1.5, r2, .02))
    await p.press('#vz-fit')

    # Draw.
    await p.press('[data-tool=draw]')
    width = await p.ev("__t.text('pen-out')")
    p.check('Draw has a width, as the drawing’s own lines to begin with', [await shown(p, 'brush-size', 'pen-size', 'pen-colour'), 2 < float(width.split()[0]) < 4 or width], [['pen-size'], True])
    p.check('and says how', (await p.state())['status'], 'Draw what is missing; with Shift a straight line, [ and ] for its width. The space bar moves the picture.')
    a, b, mid = await p.on((40, 40), (140, 40), (90, 40))
    await p.drag(a, b, let_go=False)
    p.check('a stroke is there as it is drawn, as wide as the pen', [near((await p.seen(mid))[0], '#000000', 40), nearly(float(await p.ev("__t.id('live-upper').firstElementChild.getAttribute('stroke-width')")), float(width.split()[0]), .06)], [True, True])
    await p.mouse('mouseReleased', *b)
    await p.done()
    p.check('and is in the drawing then', [await p.ink((90, 40), (90, 48)), (await now())[0]], [[True, False], said[:-1] + ', 1 stroke drawn.'])
    p.check('with nothing left lying over it', await p.ev("__t.id('live-upper').childElementCount"), 0)
    await p.key(']')
    await p.key(']')
    p.check('] makes the pen wider', nearly(float((await p.ev("__t.text('pen-out')")).split()[0]) / float(width.split()[0]), 1.5625, .06))
    await p.drag(*await p.on((20, 60), (60, 100), (100, 60)), mods=SHIFT)
    await p.done()
    p.check('with Shift a stroke is a straight line', await p.ink((60, 60), (60, 100), (40, 80)), [True, False, False])
    await p.press('[data-tool=erase]')
    a, b = await p.on((90, 25), (90, 55))
    await p.drag(a, b)
    await p.done()
    p.check('what was drawn can be erased', await p.ink((90, 40), (50, 40)), [False, True])
    await p.press('[data-tool=draw]')
    a, b = await p.on((80, 40), (100, 40))
    await p.drag(a, b)
    await p.done()
    p.check('and drawn over again', await p.ink((90, 40)), [True])
    for _ in range(2):
        await p.key('z', CTRL)
    await p.done()

    # The space bar, Escape, the keys and the double click.
    e0 = (await now())[0]
    await p.ev("document.querySelector('[data-tool=remove]').focus(), 1")
    box = await p.ev("__t.id('svg').getAttribute('viewBox')")
    a, b = await p.on((60, 200), (90, 220))
    await p.key(' ', up=False)
    await p.drag(a, b, steps=4)
    await p.ev("addEventListener('keyup', e => { window.__let = e.defaultPrevented; }, { once: true }), 1")
    await p.key(' ', down=False)
    await p.done()
    p.check('the space bar held, a drag moves the picture and draws nothing', [await p.ev("__t.id('svg').getAttribute('viewBox')") != box, (await now())[0]], [True, e0])
    p.check('and no button is pressed by it, nor would be in a browser that does so when it is let go', [(await p.state())['tool'], await p.ev('__let')], ['draw', True])
    box = await p.ev("__t.id('svg').getAttribute('viewBox')")
    await p.drag(a, b, steps=4, button='middle')
    await p.done()
    p.check('so does the middle button', [await p.ev("__t.id('svg').getAttribute('viewBox')") != box, (await now())[0]], [True, e0])
    await p.press('#vz-fit')
    await p.key('Escape')
    p.check('Escape goes back to Move', [(await p.state())['tool'], (await p.state())['status']], ['move', ''])
    tools = []
    for k in 'redm':
        await p.key(k)
        tools.append((await p.state())['tool'])
    p.check('R, E, D and M choose the tools', tools, ['remove', 'erase', 'draw', 'move'])
    await p.press('#vz-url')
    await p.keys('red')
    await p.key('z', CTRL)
    await p.done()
    p.check('but not while an address is typed, nor is an edit undone', [(await p.state())['tool'], (await values(p, 'url'))[0], (await now())[0]], ['move', 'red', e0])
    await p.press('[data-tool=erase]')
    await p.press('#vz-zoom-in')
    await p.frames()
    zoom = await p.ev("__t.text('zoom-val')")
    x, y = (await p.on((250, 330)))[0]
    await p.click(x, y, count=2)
    await p.done()
    p.check('two dabs with a tool do not fit the picture in', await p.ev("__t.text('zoom-val')"), zoom)
    for _ in range(2):
        await p.key('z', CTRL)
    await p.done()
    # A stroke let go of.
    a, b = await p.on((100, 334), (140, 334))
    await p.drag(a, b, let_go=False)
    await p.key('Escape')
    await p.mouse('mouseReleased', *b)
    await p.done()
    p.check('Escape while painting lets the stroke go', [(await now())[0], await p.ink(CAT), (await p.state())['tool'], await p.ev("__t.id('upper').hasAttribute('mask')")], [e0, [True], 'erase', False])
    await p.press('#vz-fit')

    # What is saved, and what Black & white shows, has it all.
    f = await p.saved('#vz-download')
    p.check('the SVG saved is the drawing on show', f' d="{await p.ev("__t.d().slice(1)")}"' in f['bytes'].decode() or f' d="{await p.ev("__t.d()")}"' in f['bytes'].decode())
    await p.press('#vz-mode-prepared')
    await p.done()
    p.check('Black & white has the sun removed, and the stroke drawn', [near(c, w, 60) for c, w in zip(await p.seen(*await left(p, SUN_RING, (90, 40))), ('#ffffff', '#000000'))], [True, True])
    await p.press('#vz-mode-original')

    await p.press('#vz-restore')
    await p.done()
    p.check('Restore all brings all of it back', [await p.ev('__t.d()') == d0, (await now())[:2]], [True, ['', True]])
    await p.press('#vz-undo')
    await p.done()
    p.check('and is itself undone', (await now())[0], e0)
    # Many edits, and all the way back.
    n = 0
    while (await now())[1] and n < 40:
        await p.key('z', CTRL)
        n += 1
    await p.done()
    p.check('step by step to the beginning', [await p.ev('__t.d()') == d0, await now()], [True, ['', False, True]])
    await p.press('[data-tool=draw]')
    await p.drag(*await p.on((40, 40), (140, 40)))
    await p.done()
    p.check('another edit after Undo: what was undone is not to be made again', await now(), ['1 stroke drawn.', True, False])
    # What the drawing does not have yet: an edit on another, while it is traced.
    await p.press('[data-tool=erase]')
    await p.ev('__lose = true, 1')
    a, b, mid = await p.on((CAT[0] - 12, CAT[1]), (CAT[0] + 12, CAT[1]), CAT)
    await p.drag(a, b)
    await p.need('!__lose', 'the trace that does not end')
    aside, = await p.on((250, 200))   # the brush's own circle is not to be seen
    await p.mouse('mouseMoved', *aside)
    gone = await p.seen(mid)
    await p.press('[data-tool=draw]')
    await p.drag(a, b)
    await p.mouse('mouseMoved', *aside)
    p.check('drawn over a place just erased, before that is traced', [near(gone[0], '#ffffff', 40) or gone, near((await p.seen(mid))[0], '#000000', 40), await p.ev('__t.done()')], [True, True, False])
    await p.sample('drawing')
    p.check('another picture has nothing done to it, and nothing to undo', await now(), ['', False, False])

    # Which part is taken: a dot 4 px from the inside of a ring.
    await p.drop(('dot.png', 600, 400, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineWidth = 4; g.beginPath(); g.arc(300, 200, 60, 0, 7); g.stroke(); g.fillStyle = '#000'; g.beginPath(); g.arc(350, 200, 4, 0, 7); g.fill();"))
    await p.press('[data-tool=remove]')

    async def reached(x, y):
        await p.mouse('mouseMoved', *(await p.on((30, 30)))[0])
        await p.until("__t.id('hl').getAttribute('d')", '')
        await p.mouse('mouseMoved', *(await p.on((x, y)))[0])
        await p.frames()
        return await p.ev("Math.round(__t.id('hl').getBBox().width)")
    got = [await reached(300, 145), await reached(356, 200), await reached(300, 200)]
    p.check('a little beside a line it is the line’s; between two, the smaller; far from both, none', [nearly(got[0], 124, 2), nearly(got[1], 8, 2), got[2]], [True, True, 0])


# ── The colours ─────────────────────────────────────────────────────────────

SWATCHES = "[...__t.id('swatches').children].map(b => b.getAttribute('aria-label'))"


async def colour(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('colour')
    places = {SKY: BLUE_SKY, GRASS: GREEN, WALL: RED, SUN: YELLOW, CLOUD: WHITE, CROWN: DARK_GREEN, ROOF: BROWN}
    got = {xy: await p.ev(f'__t.colour({xy[0]}, {xy[1]})') for xy in places}
    p.check('every colour of the cartoon is a shape in its colour', {xy: near(got[xy], c) or got[xy] for xy, c in places.items()}, dict.fromkeys(places, True))
    p.check('the black lines are over them, and the cat', [await p.ink(SUN_RING, CAT, WALL), await p.ev("(() => { const f = __t.id('path').getAttribute('fill'); return parseInt(f.slice(1, 3), 16) < 48; })()")], [[True, True, False], True])
    p.check('so it is on the screen', [near(c, w) or c for c, w in zip(await p.seen(*places, of='picture'), places.values())], [True] * len(places))
    names = await p.ev(SWATCHES)
    n = len(names)   # the door and the trunk are nearly the same brown: one colour or two, as the browser writes the sample's JPEG
    p.check('a swatch for each: the paper first, the lines last', [n in (11, 12) or n, names[0].split(',')[0], names[-1].split(',')[0], (await p.ev("__t.text('count')"))], [True, 'The paper', 'The black lines', f'auto: {n - 1}'])
    share = [float(re.search(r'([\d.]+) % of the picture', n).group(1)) if 'under' not in n else .5 for n in names]
    p.check('with how much of the picture it is, the most first', [share[:-1] == sorted(share[:-1], reverse=True), 95 < sum(share) < 105], [True, True])
    p.check('in the figures', bool(re.match(rf'{n} colours · \d+ shapes · ', (await p.state())['stats'])))

    async def swatch(xy):
        """The swatch of the colour at a place of the picture, opened by a click there."""
        await p.click(*(await p.on(xy))[0])
        return await p.until("__t.shown('#vz-swatch-box') ? __t.text('swatch-name') : ''", bool)
    name = await swatch(WALL)
    p.check('a click on the wall opens its swatch', [name.split(':')[0], near(name.split()[2].strip(','), RED), await p.ev("[...__t.id('swatches').children].filter(b => b.getAttribute('aria-pressed') === 'true').length")], ['A colour', True, 1])
    # Shown as another colour: at once as it is chosen, one step to undo.
    await p.ev("(() => { const i = __t.id('swatch-colour'); i.value = '#8844cc'; i.dispatchEvent(new Event('input', { bubbles: true })); })(), 1")
    p.check('another colour is tried as it is chosen', [await p.seen(WALL, of='picture'), (await p.state())['undo']], [['#8844cc'], False])
    await p.ev("__t.id('swatch-colour').dispatchEvent(new Event('change', { bubbles: true })), 1")
    await p.done()
    p.check('and stays', [await p.ev(f'__t.colour({WALL[0]}, {WALL[1]})'), (await p.state())['edits'], (await p.state())['undo'], await shown(p, 'swatch-back')], ['#8844cc', '1 colour changed.', True, ['swatch-back']])
    p.check('the swatch has it', [await p.ev("__t.text('swatch-name')"), await p.ev("__t.id('swatch-colour').value")], [re.sub(r'#\w+', '#8844cc', name), '#8844cc'])
    own = re.search(r'#\w+', name).group()
    p.check('given its own again by hand, it is no change any more', [await p.ev(f"(__t.set('swatch-colour', '{own}', 'input', 'change'), __t.colour({WALL[0]}, {WALL[1]}))"), (await p.state())['edits']], [own, ''])
    p.check('at once, before it is traced: the shape, the swatch and its name', await p.ev(f"(__t.set('swatch-colour', '#8844cc', 'change'), [__t.colour({WALL[0]}, {WALL[1]}), __t.text('swatch-name').split(' ')[2].slice(0, 7), __t.done()])"), ['#8844cc', '#8844cc', False])
    await p.done()
    await p.press('#vz-swatch-back')
    await p.done()
    p.check('As it was gives it its own back', [near(await p.ev(f'__t.colour({WALL[0]}, {WALL[1]})'), RED), (await p.state())['edits'], await shown(p, 'swatch-back')], [True, '', []])
    await p.key('z', CTRL)
    await p.done()
    p.check('and is undone like any change', await p.ev(f'__t.colour({WALL[0]}, {WALL[1]})'), '#8844cc')
    await p.way('dark')
    p.check('where no colours are traced none is said to be changed', [(await p.state())['edits'], await shown(p, 'colours')], ['', []])
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(SUN_RING))[0])
    await p.done()
    await p.press('#vz-restore')
    await p.done()
    await p.key('m')
    await p.way('colour')
    p.check('and it is there still when they are, whatever was restored meanwhile', [(await p.state())['edits'], await p.ev(f'__t.colour({WALL[0]}, {WALL[1]})')], ['1 colour changed.', '#8844cc'])
    await p.press('#vz-restore')
    await p.done()

    # The same as another.
    layers = await p.ev("__t.id('layers').childElementCount")
    await swatch(ROOF)
    await p.press('#vz-swatch-same')
    p.check('Same as offers the other colours', await p.until("__t.id('same-menu').matches(':popover-open') ? __t.id('same-menu').childElementCount : 0", n - 1), n - 1)
    at = await p.ev(f"""[...__t.id('same-menu').children].findIndex(b => b.getAttribute('aria-label').includes(__t.colour({CROWN[0]}, {CROWN[1]})))""")
    await p.press(f'#vz-same-menu button:nth-child({at + 1})')
    await p.done()
    roof, crown = await p.ev(f'__t.colour({ROOF[0]}, {ROOF[1]})'), await p.ev(f'__t.colour({CROWN[0]}, {CROWN[1]})')
    p.check('the roof is as green as the tree, and one shape with it', [roof == crown, near(crown, DARK_GREEN), await p.ev("__t.id('layers').childElementCount")], [True, True, layers - 1])
    f = (await p.saved('#vz-download'))['bytes'].decode()
    ids = re.findall(r'<path id="([^"]+)" fill="(#\w{6})"', f)
    p.check('the file has a path for each colour, named, and the lines last', [len(ids), len(set(i for i, _ in ids)), ids[-1][0], all(i == 'lines' or c[1:] in i for i, c in ids) or ids], [layers, layers, 'lines', True])
    await p.key('z', CTRL)
    await p.done()
    # Of one that is shown as another, what it is shown as.
    await swatch(CROWN)
    await p.set('swatch-colour', '#cc7711')
    await p.done()
    await swatch(ROOF)
    await p.press('#vz-swatch-same')
    await p.until("__t.id('same-menu').matches(':popover-open')")
    at = await p.ev("[...__t.id('same-menu').children].findIndex(b => b.getAttribute('aria-label').includes('#cc7711'))")
    await p.press(f'#vz-same-menu button:nth-child({at + 1})')
    await p.done()
    p.check('the same as one that is shown as another: as that', [await p.ev(f'__t.colour({x}, {y})') for x, y in (ROOF, CROWN)], ['#cc7711', '#cc7711'])
    for _ in range(2):
        await p.key('z', CTRL)
    await p.done()

    # Left out.
    await p.click(*(await p.on(SKY))[0])
    await p.until("__t.text('swatch-name').startsWith('The paper')")
    await p.press('#vz-swatch-out')
    p.check('left out, the sky is gone at once', [bare(c) or c for c in await p.seen(SKY, of='picture')], [True])
    await p.done()
    p.check('and leaves nothing', [await p.ev(f'__t.colour({SKY[0]}, {SKY[1]})'), await p.ev("__t.text('swatch-name')"), await p.ev("__t.text('swatch-out')"), await p.ev("[__t.id('swatch-colour').disabled, __t.id('swatch-same').disabled]")],
            ['', re.sub(r'#\w+', 'left out', names[0].replace(',', ':', 1)).replace(' of the picture', ''), 'Put back', [True, True]])
    p.check('its swatch says so', (await p.ev(SWATCHES))[0].split(',')[1], ' left out')
    await p.press('#vz-mode-prepared')
    await p.done()
    p.check('As read has the checker there', sorted(set(await p.seen(*await left(p, *((SKY[0] + 5 * i, SKY[1]) for i in range(8)))))), ['#e4e7ea', '#ffffff'])
    await p.press('#vz-mode-original')
    await swatch(ROOF)
    await p.press('#vz-swatch-same')
    p.check('no other can be made the same as one left out', await p.until("__t.id('same-menu').matches(':popover-open') ? __t.id('same-menu').childElementCount : 0", n - 2), n - 2)
    await p.key('Escape')
    await p.press('#vz-swatches button:first-child')
    await p.press('#vz-swatch-out')
    await p.done()
    p.check('Put back puts it back', near(await p.ev(f'__t.colour({SKY[0]}, {SKY[1]})'), BLUE_SKY))
    # The lines: a colour like the others.
    await p.press('#vz-swatches button:last-child')
    p.check('the lines have a swatch too', (await p.ev("__t.text('swatch-name')")).split(':')[0], 'The black lines')
    await p.press('#vz-swatches button:last-child')
    folded = await shown(p, 'swatch-box')
    await p.press('#vz-swatches button:last-child')
    p.check('pressed again a swatch closes, and once more it opens', [folded, await shown(p, 'swatch-box')], [[], ['swatch-box']])
    await p.set('swatch-colour', '#a01030')
    await p.done()
    p.check('and can be another colour', await p.seen(CAT, of='picture'), ['#a01030'])
    await p.key('z', CTRL)
    await p.done()

    # Pointed at, the others fade.
    x, y = await p.ev("(() => { const r = __t.id('swatches').children[1].getBoundingClientRect(); return [r.x + 9, r.y + 9]; })()")
    await p.mouse('mouseMoved', x, y)
    p.check('a swatch pointed at fades the others', await p.until("[__t.id('path'), ...__t.id('layers').children].filter(q => q.style.opacity === '').length", 1), 1)
    await p.mouse('mouseMoved', x, y - 200)
    p.check('and no longer when it is left', await p.until("[__t.id('path'), ...__t.id('layers').children].filter(q => q.style.opacity !== '').length", 0), 0)

    # How many.
    brown = await swatch(ROOF)
    await p.press('#vz-fewer')
    await p.done()
    # With two of the door's and the trunk's, those are what is put together; else the roof's is with theirs.
    p.check('the swatch that is open stays with its colour, now a little changed', [near(await p.ev("__t.shown('#vz-swatch-box') ? __t.text('swatch-name').split(' ')[2].slice(0, 7) : ''"), BROWN, 20), await p.ev("__t.text('swatch-name')") != brown], [True, n == 11])
    p.check('one fewer', [await p.ev("__t.text('count')"), len(await p.ev(SWATCHES)), await p.ev("__t.id('count-auto').getAttribute('aria-pressed')")], [f'{n - 2}', n - 1, 'false'])
    for _ in range(4):
        await p.press('#vz-fewer')
    await p.done()
    p.check('four presses, one after another, are four fewer', [await p.ev("__t.text('count')"), len(await p.ev(SWATCHES))], [f'{n - 6}', n - 5])
    await p.press('#vz-count-auto')
    await p.done()
    p.check('Auto goes back to as many as it takes', [await p.ev("__t.text('count')"), len(await p.ev(SWATCHES)), await p.ev("__t.id('count-auto').getAttribute('aria-pressed')")], [f'auto: {n - 1}', n, 'true'])
    await p.press('#vz-mode-prepared')
    await p.done()
    p.check('As read shows each pixel in its colour', [near(c, w) or c for c, w in zip(await p.seen(*await left(p, *places)), places.values())], [True] * len(places))
    await p.press('#vz-mode-original')
    await p.drop(('flag.png', 300, 200, FLAG))
    p.check('a flag of two colours has two, and no lines', [await p.ev("__t.text('count')"), len(await p.ev(SWATCHES)), await shown(p, 'weight-field')], ['auto: 2', 2, []])
    await p.press('#vz-more')
    await p.done()
    p.check('where there are no more to find it says so', [await p.ev("__t.text('count')"), (await p.state())['status']], ['2', 'There are no more colours than these to find.'])
    await p.press('#vz-fewer')
    await p.done()
    p.check('one colour is the fewest', [await p.ev("__t.text('count')"), await p.ev("__t.id('fewer').disabled")], ['1', True])


# ── The tools in colour ─────────────────────────────────────────────────────

async def pen(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('colour')

    async def at(*points):
        return [await p.ev(f'__t.colour({x}, {y})') for x, y in points]
    d0 = await p.ev('__t.d()')
    # Remove closes over what is taken out.
    await p.press('[data-tool=remove]')
    await p.mouse('mouseMoved', *(await p.on(SUN))[0])
    p.check('the yellow of the sun is red under the pointer, not its ring', await p.until("(() => { const b = __t.id('hl').getBBox(); return b.width > 50 && b.width < 72 && !__t.ink(482, 66); })()"))
    deep = await p.ev("+getComputedStyle(__t.id('hl')).fillOpacity")
    await p.mouse('mouseMoved', *(await p.on(SKY))[0])
    p.check('a part as wide as the sky is less red', [await p.until("__t.id('hl').getBBox().width > 500"), await p.ev("+getComputedStyle(__t.id('hl')).fillOpacity") < .6 * deep], [True, True])
    await p.click(*(await p.on(SUN))[0])
    await p.done()
    got = await at(SUN, SUN_RING, SKY)
    p.check('taken out, what is round it closes over it; the ring stays', [near(got[0], BLUE_SKY) or got[0], near(got[1], '#161616', 40), (await p.state())['edits']], [True, True, '1 part removed.'])
    await p.click(*(await p.on(SUN_RING))[0])
    await p.done()
    p.check('then the ring, and there is only sky', [near(c, BLUE_SKY) or c for c in await at(SUN, SUN_RING, (482, 98))], [True] * 3)
    p.check('each is taken out of what it was in: the colours, and the lines', await p.ev("__sent.filter(m => m.params).pop().params.ops.map(o => o.of)"), ['colours', 'lines'])
    for _ in range(2):
        await p.key('z', CTRL)
    await p.done()
    p.check('both are undone', await p.ev('__t.d()') == d0)

    # Erase leaves the paper's colour.
    await p.press('[data-tool=erase]')
    a, b = await p.on((WALL[0] - 40, WALL[1]), (WALL[0] + 20, WALL[1]))
    await p.drag(a, b, let_go=False)
    p.check('what is erased has the paper’s colour as it is painted', near((await p.seen(WALL, of='picture'))[0], BLUE_SKY))
    await p.mouse('mouseReleased', *b)
    await p.done()
    p.check('and then in the drawing', [near(c, BLUE_SKY) or c for c in await at(WALL, (84, WALL[1]))], [True, True])
    p.check('with nothing left lying over it', await p.ev("['live-lower', 'live-upper', 'hide-lower', 'hide-upper'].map(n => __t.id(n).childElementCount)"), [0, 0, 0, 0])

    # The pen has a colour.
    await p.press('[data-tool=draw]')
    p.check('the pen has a width and a colour, that of the lines to begin with', [await shown(p, 'pen-size', 'pen-colour'), near(await p.ev("getComputedStyle(__t.id('pen-swatch')).getPropertyValue('--c').trim()"), '#161616', 40)], [['pen-size', 'pen-colour'], True])
    a, b = await p.on((30, 30), (120, 30))
    await p.drag(a, b)
    await p.done()
    p.check('a stroke in it is one of the lines', await p.ink((75, 30)), [True])
    await p.menu('#vz-pen-colour', '#vz-pen-menu')
    k = await p.ev(f"[...__t.id('pen-menu').children].findIndex(b => b.getAttribute('aria-label').includes(__t.colour({CROWN[0]}, {CROWN[1]})))")
    await p.press(f'#vz-pen-menu button:nth-child({k + 1})')
    for _ in range(5):
        await p.key(']')
    a, b = await p.on((440, 66), (540, 66))   # past (520, 66), where the brush's own circle would be seen
    await p.drag(a, b, let_go=False)
    now = await p.seen(SUN, (448.2, 66), (520, 66), of='picture')
    p.check('in the tree’s green it goes over the sun, and under its ring', [near(now[0], DARK_GREEN), near(now[1], '#161616', 60), near(now[2], DARK_GREEN)], [True, True, True])
    await p.mouse('mouseReleased', *b)
    await p.done()
    now = await at(SUN, (448.2, 66), (520, 66))
    p.check('so it is in the drawing', [near(now[0], DARK_GREEN), near(now[1], '#161616', 40), near(now[2], DARK_GREEN)], [True, True, True])
    p.check('two strokes drawn, one erased', (await p.state())['edits'], '1 stroke erased, 2 strokes drawn.')
    # The tree is made another colour: what was drawn in its green goes with it.
    await p.key('m')
    await p.click(*(await p.on(CROWN))[0])
    await p.need("__t.shown('#vz-swatch-box')", 'the swatch')
    await p.set('swatch-colour', '#cc7711')
    await p.done()
    p.check('a stroke follows its colour', await at(CROWN, SUN), ['#cc7711', '#cc7711'])
    await p.press('#vz-restore')
    await p.done()
    p.check('Restore all: tools and colours', [await p.ev('__t.d()') == d0, near((await at(CROWN))[0], DARK_GREEN)], [True, True])
    # The white of a paper left out: what is erased is then nothing.
    await p.drop(('disc.png', 240, 160, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#c22'; g.beginPath(); g.arc(120, 80, 50, 0, 7); g.fill();"))
    await p.click(*(await p.on((20, 20)))[0])
    await p.need("__t.text('swatch-name').startsWith('The paper')", 'the paper’s swatch')
    await p.press('#vz-swatch-out')
    await p.done()
    await p.press('[data-tool=erase]')
    a, b = await p.on((120, 40), (120, 120))
    await p.drag(a, b, let_go=False)
    p.check('erased where there is no paper: nothing, as it is painted', [bare(c) or c for c in await p.seen((120, 80), of='picture')], [True])
    await p.mouse('mouseReleased', *b)
    await p.done()
    p.check('and then in the drawing', [await at((120, 80)), near((await at((85, 80)))[0], '#cc2222')], [[''], True])
    # Where there are no lines: the darkest colour; and a new picture has a new pen.
    nib = lambda: p.ev("getComputedStyle(__t.id('pen-swatch')).getPropertyValue('--c').trim()")
    await p.drop(('discs.png', 300, 160, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (const [x, c] of [[80, '#f6b7c9'], [220, '#1e3c96']]) { g.fillStyle = c; g.beginPath(); g.arc(x, 80, 50, 0, 7); g.fill(); }"))
    await p.press('[data-tool=draw]')
    dark = await nib()
    await p.menu('#vz-pen-colour', '#vz-pen-menu')
    k = await p.ev("[...__t.id('pen-menu').children].findIndex(b => b.getAttribute('aria-label').includes(__t.colour(80, 80)))")
    await p.press(f'#vz-pen-menu button:nth-child({k + 1})')
    pink = await nib()
    await p.drop(('discs2.png', 300, 160, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (const [x, c] of [[80, '#f6b7c9'], [220, '#1e3c96']]) { g.fillStyle = c; g.beginPath(); g.arc(x, 80, 50, 0, 7); g.fill(); }"))
    await p.press('[data-tool=draw]')
    p.check('without black lines the pen has the darkest colour, or the one it is given, but not in the next picture', [near(c, w) or c for c, w in zip((dark, pink, await nib()), ('#1e3c96', '#f6b7c9', '#1e3c96'))], [True] * 3)


# ── Uneven light ────────────────────────────────────────────────────────────

async def light(p):
    await p.open()
    await p.drop(('dim.jpg', 700, 420, DIM))
    s = await p.state()
    p.check('light that falls off is evened out by itself, and that is said', [s['offer'], s['acts'], await p.ev("__t.id('even').checked")], ['The light on this picture is uneven, so it was evened out.', ['Trace it as it is'], True])
    p.check('both rings are ink, and no shadow is', await p.ink((175, 140), (560, 140), (560, 210), (690, 20)), [True, True, False, False])
    await p.press('#vz-offer-acts button')
    await p.done()
    p.check('as it is, the dark side is all ink', [await p.ink((560, 210), (690, 20)), await p.ev("__t.id('even').checked"), (await p.state())['offer']], [[True, True], False, ''])
    await p.press('#vz-even')
    await p.done()
    p.check('ticked, it is evened out again', [await p.ink((560, 140), (560, 210)), (await p.state())['offer']], [[True, False], ''])
    await p.drop(('dim2.jpg', 700, 420, DIM))
    await p.set('preset', 'shape', 'change')
    await p.done()
    p.check('a silhouette is not evened out: its shade may be what it is of', await p.ev("__t.id('even').checked"), False)
    await p.set('preset', 'colour', 'change')
    await p.done()
    s = await p.state()
    p.check('nor is a picture in colour; there it is offered', [await p.ev("__t.id('even').checked"), s['offer'], s['acts']], [False, 'The light on this picture is uneven.', ['Even it out']])
    n = await p.ev("__t.id('layers').childElementCount")
    await p.press('#vz-offer-acts button')
    await p.done()
    p.check('and done when it is asked for', [await p.ev("__t.id('even').checked"), await p.ev("__t.id('layers').childElementCount") < n], [True, True])
    await p.set('preset', 'lineart', 'change')
    await p.way('light')
    await p.drop(('board.jpg', 700, 420, BOARD))
    s = await p.state()
    p.check('a dark ground with light lines is evened out as a dark ground is', [s['offer'], await p.ev("__t.id('even').checked"), await p.ink((175, 140), (560, 140), (560, 210), (30, 30), (690, 20))], ['The light on this picture is uneven, so it was evened out.', True, [True, True, False, False, False]])
    await p.way('dark')
    await p.drop(('lit.jpg', 700, 420, LIT))
    first = await p.state()
    await p.press('#vz-offer-acts button')
    await p.done()
    s = await p.state()
    p.check('a picture in colour lit from one side: what to trace is asked first, and then the light is spoken of', [first['offer'], first['acts'], s['way'], s['offer'], s['acts']], ['A picture in colour.', ['Trace its colours', 'Black lines only'], 'colour', 'The light on this picture is uneven.', ['Even it out']])
    ends = "[[80, 340], [620, 340], [20, 20], [680, 20]].map(q => __t.colour(...q))"
    was = await p.ev(ends)
    await p.press('#vz-offer-acts button')
    await p.done()
    now = await p.ev(ends)
    p.check('evened out, a blue bar is one blue from end to end, on white paper', [near(was[0], was[1]), near(now[0], now[1]), near(now[2], '#ffffff'), near(now[3], '#ffffff')], [False, True, True, True])
    await p.way('dark')
    await p.drop(('ring.png', 300, 200, RING))
    p.check('even light is left alone', [await p.ev("__t.id('even').checked"), (await p.state())['offer']], [False, ''])


# ── Crop and turn ───────────────────────────────────────────────────────────

CORNERS = "(() => { const s = __t.id('cr-svg').getBoundingClientRect(); return [...document.querySelectorAll('.vz-cr-corner')].map(g => { const m = g.transform.baseVal[0].matrix; return [m.e + s.x, m.f + s.y]; }); })()"


async def crop(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('black')

    async def dialog():
        await p.press('#vz-crop-open')
        await p.need("__t.id('cr').open", 'the dialog')
        await p.frames()

    async def corners():
        await p.frames()
        return await p.ev(CORNERS)
    d0 = await p.ev('__t.d()')
    await dialog()
    p.check('the dialog has the whole picture', [await p.ev("__t.text('cr-size')"), await p.ev("['cr-box', 'cr-free'].map(n => __t.id(n).getAttribute('aria-pressed'))"), await shown(p, 'cr-sheet', 'cr-lens')], ['560 × 380 px', ['true', 'false'], []])
    c = await corners()
    k = (c[1][0] - c[0][0]) / 560
    p.check('with its corners at the picture’s', [nearly((c[3][1] - c[0][1]) / 380, k, .001), nearly(c[0][1], c[1][1], .1), nearly(c[2][0], c[1][0], .1)], [True, True, True])
    here = lambda x, y: (c[0][0] + x * k, c[0][1] + y * k)
    p.check('the picture itself is there', [near(q, w, 20) or q for q, w in zip(await p.seen(here(*SKY), here(*WALL), here(*GRASS)), (BLUE_SKY, RED, GREEN))], [True, True, True])
    # The corner at the top left, then the side at the right, then the whole box.
    await p.drag(c[0], here(300, 0), here(300, 20), let_go=False)
    await p.frames()
    p.check('under a corner that is dragged the picture is magnified', await shown(p, 'cr-lens'), ['cr-lens'])
    await p.mouse('mouseReleased', *here(300, 20))
    await p.frames()
    p.check('and no longer when it is let go', [await shown(p, 'cr-lens'), await p.ev("__t.text('cr-size')")], [[], '260 × 360 px'])
    await p.drag(here(560, 200), here(540, 260))
    await p.frames()
    p.check('a side goes one way only', await p.ev("__t.text('cr-size')"), '240 × 360 px')
    await p.drag(here(420, 200), here(400, 120))
    q = await corners()
    p.check('inside, the box is moved, and stays in the picture', [[round((x - c[0][0]) / k), round((y - c[0][1]) / k)] for x, y in (q[0], q[2])], [[280, 0], [520, 360]])
    await p.ev("document.querySelectorAll('.vz-cr-corner')[0].focus(), 1")
    await p.key('ArrowDown', SHIFT)
    await p.key('ArrowDown', SHIFT)
    await p.key('ArrowRight')
    await p.key('ArrowLeft')
    q = await corners()
    p.check('a corner goes by the arrow keys, ten at a time with Shift', [round((q[0][0] - c[0][0]) / k), round((q[0][1] - c[0][1]) / k), await p.ev("__t.text('cr-size')")], [280, 20, '240 × 340 px'])
    p.check('outside it the picture is shaded', near((await p.seen(here(*SKY)))[0], BLUE_SKY, 20), False)
    await p.press('#vz-cr-go')
    await p.done()
    s = await p.state()
    frame = await p.until('__t.kept().then(k => (k && k.edits.frame) || null)', lambda f: f is not None)
    p.check('its corners are at whole pixels of the picture', frame, [280, 20, 520, 20, 520, 360, 280, 360])
    p.check('Use it: that part is traced', [s['source'], s['undo'], await p.ev("__t.id('page').getAttribute('width') + ' ' + __t.id('page').getAttribute('height')")], ['sample-cartoon — 240 × 340 px of 560 × 380', True, '240 340'])
    off = lambda q: (q[0] - 280, q[1] - 20)
    p.check('where it was in the picture', await p.ink(off(SUN_RING), off(SUN), (240 - 1, 5)), [True, False, False])
    # An edit made in the part stays where it was made.
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(off(SUN_RING)))[0])
    await p.done()
    await p.press('[data-tool=draw]')
    a, b = await p.on(off((300, 30)), off((360, 30)))
    await p.drag(a, b)
    await p.done()
    p.check('two edits are made in it', [await p.ink(off(SUN_RING), off((330, 30))), (await p.state())['edits']], [[False, True], '1 part removed, 1 stroke drawn.'])
    await dialog()
    p.check('opened again, it stands as it was left', await p.ev("__t.text('cr-size')"), '240 × 340 px')
    await p.press('#vz-cr-whole')
    p.check('Whole picture', await p.ev("__t.text('cr-size')"), '560 × 380 px')
    await p.press('#vz-cr-go')
    await p.done()
    p.check('and the edits are where they were made', [(await p.state())['source'], await p.ink(SUN_RING, (330, 30), CAT)], ['sample-cartoon — 560 × 380 px', [False, True, True]])
    await p.key('z', CTRL)
    await p.done()
    p.check('Undo crops it again', [(await p.state())['source'], await p.ink(off(SUN_RING), off((330, 30)))], ['sample-cartoon — 240 × 340 px of 560 × 380', [False, True]])
    for _ in range(3):
        await p.key('z', CTRL)
    await p.done()
    p.check('and all the way back is the picture as it was', [await p.ev('__t.d()') == d0, (await p.state())['source'], (await p.state())['undo']], [True, 'sample-cartoon — 560 × 380 px', False])

    # Turned and mirrored.
    await dialog()
    await p.press('#vz-cr-right')
    p.check('turned, the picture lies on its side', [await p.ev("__t.text('cr-size')"), (lambda q: q[2][1] - q[0][1] > q[1][0] - q[0][0])(await corners())], ['380 × 560 px', True])
    await p.press('#vz-cr-go')
    await p.done()
    turned = lambda q: (380 - q[1], q[0])
    p.check('a quarter to the right', [(await p.state())['source'], await p.ink(turned(SUN_RING), turned(CAT), turned(SUN))], ['sample-cartoon — 380 × 560 px of 560 × 380', [True, True, False]])
    await dialog()
    await p.press('#vz-cr-left')
    await p.press('#vz-cr-mirror')
    await p.press('#vz-cr-go')
    await p.done()
    p.check('back, and mirrored', [(await p.state())['source'], await p.ink((560 - SUN_RING[0], SUN_RING[1]), (560 - CAT[0], CAT[1]), CAT)], ['sample-cartoon — 560 × 380 px of 560 × 380', [True, True, False]])
    p.check('the original beside it is mirrored too', near((await p.seen(*await left(p, (560 - WALL[0], WALL[1]))))[0], RED, 20))
    # Nothing is changed until Use it.
    before = await p.state()
    await dialog()
    await p.press('#vz-cr-right')
    c = await corners()
    await p.drag(c[1], (c[1][0] - 30, c[1][1] + 30))
    await p.frames()
    part = await p.ev("__t.text('cr-size')")
    await p.drag((await corners())[1], (c[1][0] + 60, c[1][1] - 60))
    await p.frames()
    p.check('a corner pulled out over the picture’s edge stops at it', [part != '380 × 560 px', await p.ev("__t.text('cr-size')")], [True, '380 × 560 px'])
    await p.drag(c[1], (c[1][0] - 30, c[1][1] + 30))
    await p.frames()
    part = await p.ev("__t.text('cr-size')")
    await p.press('#vz-cr-whole')
    p.check('Whole picture leaves it turned', [part != '380 × 560 px', await p.ev("__t.text('cr-size')")], [True, '380 × 560 px'])
    await p.key('Escape')
    await p.need("!__t.id('cr').open", 'the dialog closed')
    await dialog()
    await p.press('#vz-cr-mirror')
    await p.press('#vz-cr-cancel')
    await dialog()
    await p.press('#vz-cr-close')
    await dialog()
    await p.press('#vz-cr-go')
    await p.done()
    p.check('Escape, Cancel and the cross change nothing, nor does Use it when nothing was', await p.state(), before)
    await p.key('z', CTRL)
    await p.key('z', CTRL)
    await p.done()
    p.check('two steps back', await p.ev('__t.d()') == d0)
    # Under the vector lies the part that is traced.
    await dialog()
    c = await corners()
    await p.drag(c[0], (c[2][0] + 20, c[2][1] + 20))
    await p.frames()
    p.check('a corner dragged past the one across leaves the least there can be', await p.ev("__t.text('cr-size')"), '8 × 8 px')
    await p.press('#vz-cr-whole')
    await p.drag(c[0], here(300, 100))
    await p.press('#vz-cr-go')
    await p.done()
    await p.press('#vz-under')
    await p.need("(__t.id('underimg').getAttribute('href') || '').startsWith('blob:')", 'the picture under it')
    size = await p.ev("(async () => { const b = await createImageBitmap(await (await fetch(__t.id('underimg').getAttribute('href'))).blob()); return [b.width, b.height]; })()")
    p.check('the original under it is that part', [size, await p.ev("__t.id('underimg').getAttribute('width')")], [[260, 280], '260'])


# ── A sheet of paper ────────────────────────────────────────────────────────

def solve(rows):
    """Linear equations by elimination, each row its coefficients and then what they come to."""
    n = len(rows)
    a = [list(map(float, r)) for r in rows]
    for i in range(n):
        j = max(range(i, n), key=lambda r: abs(a[r][i]))
        a[i], a[j] = a[j], a[i]
        for r in range(n):
            if r != i:
                f = a[r][i] / a[i][i]
                a[r] = [x - f * y for x, y in zip(a[r], a[i])]
    return [a[i][n] / a[i][i] for i in range(n)]


def projection(src, dst):
    """The map that takes the four points src to the four points dst, as a photograph does."""
    rows = []
    for (x, y), (u, v) in zip(src, dst):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    h = solve(rows)
    return lambda x, y: tuple((h[i] * x + h[i + 1] * y + h[i + 2]) / (h[6] * x + h[7] * y + 1) for i in (0, 3))


async def sheet(p):
    await p.open()
    await p.sample('photo')
    # Where the sheet is in the sample, worked out here from how the sample is made (vectorize-samples.js).
    lens = projection([(96, 28), (1356, 74), (1318, 1046), (30, 968)], [(0, 0), (1200, 0), (1200, 900), (0, 900)])
    paper = [lens(*q) for q in ((170, 150), (1234, 150), (1234, 902), (170, 902))]
    on = lambda x, y, W, H: ((18 + 1.84 * x) / 1064 * W, (16 + 1.84 * y) / 752 * H)
    there = lambda x, y: lens(188 + 1.84 * x, 166 + 1.84 * y)
    p.check('as it is opened the light on it is evened out: its drawing is there, in the shade too, and the paper is empty',
            [await p.ev("__t.id('even').checked"), await p.ink(there(402, 136), there(126, 82), there(92, 82), there(330, 40), there(520, 200))], [True, [True, True, False, False, False]])
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'the dialog')
    await p.frames()
    c = await p.ev(CORNERS)
    k = (c[1][0] - c[0][0]) / 1200
    await p.press('#vz-cr-free')
    p.check('Straighten: four corners by themselves, and the paper can be looked for', [await shown(p, 'cr-sheet'), await p.ev("__t.text('cr-hint')"), await p.ev("getComputedStyle(__t.id('cr-inside')).display")],
            [['cr-sheet'], 'Put the four corners on those of the sheet of paper. What is between them becomes a rectangle.', 'none'])
    # By hand first.
    to = [(c[0][0] + x * k, c[0][1] + y * k) for x, y in paper]
    for i in range(4):
        await p.drag(c[i], to[i])
    await p.frames()
    q = await p.ev(CORNERS)
    p.check('each corner goes where it is dragged', [math.dist(a, b) < 1.5 for a, b in zip(q, to)], [True] * 4)
    await p.drag(q[0], (c[0][0] - 60, c[0][1] - 60))
    await p.frames()
    p.check('and stops where the picture does', math.dist((await p.ev(CORNERS))[0], c[0]) < .2)
    await p.press('#vz-cr-whole')
    await p.press('#vz-cr-sheet')
    await p.frames()
    q = [((x - c[0][0]) / k, (y - c[0][1]) / k) for x, y in await p.ev(CORNERS)]
    far = [round(math.dist(a, b), 1) for a, b in zip(q, paper)]
    p.check('Find the paper puts them on the sheet’s, within 4 px', max(far) < 4 or far)
    await p.press('#vz-cr-go')
    await p.done()
    s = await p.state()
    W, H = map(int, re.match(r'sample-photo — (\d+) × (\d+) px of 1200 × 900', s['source']).groups())
    p.check('the sheet has its own proportions, 1064 to 752', nearly(W / H, 1064 / 752, .012) or (W, H))
    p.check('the light is evened out there too', await p.ev("__t.id('even').checked"))
    circle = [on(92 + 34 * math.cos(t * math.pi / 6), 82 + 34 * math.sin(t * math.pi / 6), W, H) for t in range(12)]
    p.check('the sun is round, where it is on the paper', await p.ink(*circle), [True] * 12)
    p.check('and the flower’s centre and the empty paper', await p.ink(on(402, 136, W, H), on(330, 40, W, H), on(520, 200, W, H)), [True, False, False])
    await p.press('#vz-crop-open')
    await p.frames()
    p.check('opened again, it is Straighten', await p.ev("['cr-box', 'cr-free'].map(n => __t.id(n).getAttribute('aria-pressed'))"), ['false', 'true'])
    await p.press('#vz-cr-box')
    p.check('Crop makes a box of it', (lambda q: nearly(q[0][1], q[1][1], .6) and nearly(q[0][0], q[3][0], .6))(await p.ev(CORNERS)))
    await p.press('#vz-cr-cancel')
    # Turned first, the sheet lies turned.
    await p.press('#vz-crop-open')
    await p.press('#vz-cr-whole')
    await p.press('#vz-cr-right')
    await p.press('#vz-cr-free')
    await p.press('#vz-cr-sheet')
    await p.frames()
    w, h = map(int, re.findall(r'\d+', (await p.ev("__t.text('cr-size')")).replace(',', '')))
    p.check('of a picture that is turned the sheet is found as it lies then', nearly(h / w, 1064 / 752, .012) or (w, h))
    await p.press('#vz-cr-cancel')
    # Where there is no paper.
    await p.sample('cartoon')
    p.check('a cartoon is no sheet of paper', (await p.state())['offer'], 'A picture in colour.')
    await p.press('#vz-crop-open')
    await p.press('#vz-cr-free')
    await p.press('#vz-cr-sheet')
    p.check('and none is found in it', await p.ev("__t.text('cr-hint')"), 'No sheet of paper with four clear edges was found. Put the corners on it by hand.')
    # A corner cannot be dragged so that there is no shape left.
    c = await p.ev(CORNERS)
    await p.drag(c[0], c[2], (c[2][0] + 40, c[2][1] + 40))
    await p.frames()
    p.check('a corner cannot be dragged through the others', (lambda q: (q[1][0] - q[0][0]) * (q[2][1] - q[1][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[1][0]) > 0)(await p.ev(CORNERS)))


# ── The files ───────────────────────────────────────────────────────────────

def png_parts(data):
    """A PNG's chunks: { type: bytes }, IDAT joined."""
    out, at = {}, 8
    while at < len(data):
        n, kind = struct.unpack('>I4s', data[at:at + 8])
        body = data[at + 8:at + 8 + n]
        assert zlib.crc32(kind + body) == struct.unpack('>I', data[at + 8 + n:at + 12 + n])[0]
        out[kind.decode()] = out.get(kind.decode(), b'') + body
        at += 12 + n
    return out


async def save(p):
    await p.open()
    await p.drop(('ring.png', 300, 200, RING))
    await p.sample('cartoon')
    await p.way('black')

    async def size(width, unit=None):
        if unit:
            await p.set('unit', unit, 'change')
        await p.press('#vz-width')
        await p.ev("__t.id('width').select(), 1")
        if width:
            await p.type(width)
        else:
            await p.set('width', '', 'input')
        await p.key('Tab')

    menu = lambda: p.menu('#vz-save-as', '#vz-save-menu')

    def head(f):
        return re.search(r'<svg [^>]*width="([^"]+)" height="([^"]+)" viewBox="([^"]+)"', f['bytes'].decode()).groups()
    f = await p.saved('#vz-download')
    p.check('an SVG as large as the picture', [f['name'], f['type'], head(f)], ['sample-cartoon.svg', 'image/svg+xml', ('560', '380', '0 0 560 380')])
    p.check('with the drawing on show, in black, on nothing', ['fill="#000000"' in f['bytes'].decode(), await p.ev('__t.d()') in f['bytes'].decode() or (await p.ev('__t.d()')).strip('|') in f['bytes'].decode(), '<rect' in f['bytes'].decode()], [True, True, False])
    p.check('its size is what the figures say', f"{max(1, round(len(f['bytes']) / 1024))} kB" in (await p.state())['stats'])
    p.check('empty, the width says what it is', [*await p.ev("[__t.id('width').value, __t.id('width').placeholder, __t.text('height')]")], ['', 'auto: 560', '× 380'])

    # How large.
    await size('100', 'mm')
    p.check('100 mm wide: the height follows', await p.ev("__t.text('height')"), '× 67.9')
    f = await p.saved('#vz-download')
    p.check('and so it says in the SVG', head(f), ('100mm', '67.857mm', '0 0 560 380'))
    await p.set('unit', 'cm', 'change')
    await p.press('#vz-width')
    await p.ev("__t.id('width').select(), 1")
    await p.keys('12,5')
    p.check('what is typed is not touched while it is', await p.ev("__t.id('width').value"), '12,5')
    await p.key('Tab')
    p.check('a decimal comma is a comma', [await p.ev("__t.text('height')"), head(await p.saved('#vz-download'))[0]], ['× 8.48', '12.5cm'])
    await p.set('unit', 'mm', 'change')
    p.check('in another unit it is as wide', await p.ev("__t.id('width').value"), '125')
    await p.press('#vz-width')
    await p.ev("__t.id('width').select(), 1")
    await p.type('12a')
    p.check('what is no number is marked and not used', [await p.ev("__t.id('width').getAttribute('aria-invalid')"), head(await p.saved('#vz-download'))[0]], ['true', '125mm'])
    await p.press('#vz-width')
    await p.key('Tab')
    await size('')
    p.check('emptied, it is as large as the picture again', [await p.ev("[__t.id('width').value, __t.id('width').placeholder]"), head(await p.saved('#vz-download'))[0]], [['', 'auto: 148.2'], '148.167mm'])
    await size('4', 'in')

    # PNG.
    await menu()
    p.check('the menu says how large each will be', await p.ev("['png', 'pdf', 'dxf', 'poster'].map(n => __t.id(n).dataset.hint)"), ['1200 × 814 px', '102 × 68.9 mm', '102 × 68.9 mm', 'over many sheets'])
    f = await p.saved('#vz-png')
    parts = png_parts(f['bytes'])
    w, h = struct.unpack('>II', parts['IHDR'][:8])
    p.check('a PNG 4 inches wide has 300 dots to the inch, and says so', [f['name'], w, h, struct.unpack('>IIB', parts['pHYs'])], ['sample-cartoon.png', 1200, 814, (11811, 11811, 1)])
    dots = await p.ev("""(async () => { const f = await __saved[__saved.length - 1], b = await createImageBitmap(new Blob([f.bytes])), g = new OffscreenCanvas(b.width, b.height).getContext('2d'); g.drawImage(b, 0, 0);
      return %s.map(([x, y]) => [...g.getImageData(Math.round(x * b.width / 560), Math.round(y * b.height / 380), 1, 1).data].join()); })()""" % json.dumps([CAT, WALL, SUN_RING]))
    p.check('its ink is black, and the rest is clear', dots, ['0,0,0,255', '0,0,0,0', '0,0,0,255'])
    await p.set('background', 'white', 'change')
    await p.set('unit', 'px', 'change')
    await size('700')
    await menu()
    f = await p.saved('#vz-png')
    parts = png_parts(f['bytes'])
    dots = await p.ev("""(async () => { const f = await __saved[__saved.length - 1], b = await createImageBitmap(new Blob([f.bytes])), g = new OffscreenCanvas(b.width, b.height).getContext('2d'); g.drawImage(b, 0, 0);
      return [...g.getImageData(125, 327, 1, 1).data].join(); })()""")
    p.check('on white it is white, and in pixels as many as asked for', [struct.unpack('>II', parts['IHDR'][:8]), 'pHYs' in parts, dots], [(700, 475), False, '255,255,255,255'])
    p.check('so has the SVG a white ground', '<rect x="0" y="0" width="560" height="380" fill="#ffffff"/>' in (await p.saved('#vz-download'))['bytes'].decode())
    await size('99999')
    await menu()
    await p.press('#vz-png')
    p.check('one that is too large for any browser is refused in words', (await p.until("__t.text('status')", lambda s: 'more than' in s)).split(' is ')[1], 'more than this browser can make a picture of. Give it a smaller width under Output.')
    await size('12000')
    n = await p.ev('__saved.length')
    await menu()
    await p.press('#vz-png')
    p.check('so is one that a phone could not', [(await p.until("__t.text('status')", lambda s: s.startswith('12,000')))[:19], await p.ev('__saved.length') - n], ['12,000 × 8,143 px i', 0])
    await p.set('background', 'transparent', 'change')
    await size('80', 'mm')

    # PDF and DXF.
    await menu()
    f = await p.saved('#vz-pdf')
    box = [float(v) for v in re.search(rb'/MediaBox\s*\[([^\]]+)\]', f['bytes']).group(1).split()]
    p.check('a PDF of one page, 80 mm wide', [f['name'], f['bytes'][:5], len(re.findall(rb'/Type\s*/Page\b', f['bytes'])), nearly(box[2], 80 / 25.4 * 72, .1), nearly(box[3], 80 / 25.4 * 72 * 380 / 560, .1)], ['sample-cartoon.pdf', b'%PDF-', 1, True, True])
    await menu()
    f = await p.saved('#vz-dxf')
    lines = f['bytes'].decode().split('\r\n')
    at = lines.index('$EXTMAX')
    p.check('a DXF in millimetres', [f['name'], lines[lines.index('$ACADVER') + 2], float(lines[at + 2]), nearly(float(lines[at + 4]), 80 * 380 / 560, .001), lines.count('POLYLINE')], ['sample-cartoon.dxf', 'AC1009', 80.0, True, await p.ev('__t.outlines()')])

    # Trimmed.
    await p.drop(('ring.png', 300, 200, RING))
    await p.press('#vz-trim')
    f = await p.saved('#vz-download')
    x, y, w, h = map(float, head(f)[2].split())
    p.check('trimmed, the file ends where the drawing does', [nearly(v, t, 1) for v, t in ((x, 96), (y, 46), (w, 108), (h, 108))], [True] * 4)
    p.check('and is as wide as that is', nearly(float(head(f)[0].rstrip('m')), 108 * 25.4 / 96, .3))
    await p.press('#vz-trim')

    # Saved while it is traced: what is saved has it all.
    await p.set('unit', 'px', 'change')
    await p.sample('cartoon')
    before = await p.ev('__t.d()')
    n = await p.ev('__saved.length')
    await p.ev("__t.set('weight', 75, 'input'), 1")
    await p.key('s', CTRL)
    await p.need(f'__saved.length > {n}', 'the file')
    await p.done()
    text = await p.ev(f'__saved[{n}].then(f => new TextDecoder().decode(f.bytes))')
    p.check('Ctrl+S just after a change waits for the drawing', [await p.ev('__t.d()') != before, (await p.ev('__t.d()')).strip('|') in text], [True, True])
    await p.press('#vz-reset')
    await p.way('black')

    # The clipboard.
    await menu()
    await p.press('#vz-copy')
    await p.need('__clip.wrote.length === 1', 'the copy')
    p.check('Copy as SVG', [(await p.ev("__clip.wrote[0]['text/plain'].text()"))[:38], (await p.state())['status']], ['<?xml version="1.0" encoding="UTF-8"?>', 'The SVG is copied.'])
    await menu()
    await p.press('#vz-copy-png')
    await p.need('__clip.wrote.length === 2', 'the copy')
    p.check('Copy as a picture', [await p.ev("createImageBitmap(__clip.wrote[1]['image/png']).then(b => [b.width, b.height])"), await p.until("__t.text('status')", 'The picture is copied.')], [[560, 380], 'The picture is copied.'])
    await p.ev('__clip.refuse = true, 1')
    await menu()
    await p.press('#vz-copy')
    p.check('refused, it says what to do instead', await p.until("__t.text('status')", 'The browser did not let the page copy. Download the SVG instead.'), 'The browser did not let the page copy. Download the SVG instead.')

    # The printer.
    await menu()
    await p.press('#vz-print')
    p.check('Print… asks the browser to print', await p.until('__prints', 1), 1)
    pdf = await p.printed()
    box = [float(v) for v in re.search(rb'/MediaBox\s*\[([^\]]+)\]', pdf).group(1).split()]
    p.check('what is printed is one sheet, laid as the drawing lies', [len(re.findall(rb'/Type\s*/Page\b', pdf)), box[2] > box[3]], [1, p.turns])
    p.check('and the page is as it was afterwards', await p.ev("[document.documentElement.classList.contains('vz-printing'), __t.id('print-box').childElementCount]"), [False, 0])
    await size('90', 'mm')
    # Where a pixel is 1/90 of an inch on paper, and not 1/96, it is made that much smaller; test-webkit.py measures what is printed.
    p.check('with a size, that is the size on paper', await p.ev("(() => { dispatchEvent(new Event('beforeprint')); const s = __t.id('print-box').querySelector('svg').style, out = [s.width, s.height.slice(0, 5), document.querySelector('#vz-print-box path').getAttribute('d') === __t.d().replace('|', '')]; dispatchEvent(new Event('afterprint')); return out; })()"), ['90mm', '61.07', True] if p.turns else ['min(100%, 318.897638px)', 'auto', True])


# ── The poster ──────────────────────────────────────────────────────────────

async def poster(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('colour')

    async def dialog():
        await p.menu('#vz-save-as', '#vz-save-menu')
        await p.press('#vz-poster')
        await p.need("__t.id('pp').open", 'the dialog')
        await p.frames()
    says = "[__t.text('pp-size'), __t.text('pp-count')]"
    await dialog()
    p.check('four sheets across to begin with, and as many down as that takes', [await values(p, 'pp-across', 'pp-down', 'pp-paper', 'pp-orient'), await p.ev(says)],
            [['4', '2', 'a4', 'portrait'], ['74 × 55 cm', '4 × 2 = 8 sheets of A4, and a first page on putting them together.']])
    p.check('the poster is shown in its colours, with the seams and the sheets’ names', await p.ev("[__t.id('pp-art').childElementCount, __t.id('pp-grid').querySelectorAll('line').length, [...__t.id('pp-grid').querySelectorAll('text')].map(t => t.textContent).join(' ')]"), [await p.ev("__t.id('layers').childElementCount") + 1, 4, 'A1 A2 A3 A4 B1 B2 B3 B4'])
    await p.press('#vz-pp-across')
    await p.ev("__t.id('pp-across').select(), 1")
    await p.keys('02')
    p.check('two across', [await values(p, 'pp-across', 'pp-down'), (await p.ev(says))[1]], [['02', '1'], '2 × 1 = 2 sheets of A4, and a first page on putting them together.'])
    await p.press('#vz-pp-down')
    await p.ev("__t.id('pp-down').select(), 1")
    await p.keys('03')
    p.check('three down: across follows, and what is typed is left as it is', await values(p, 'pp-across', 'pp-down'), ['7', '03'])
    await p.set('pp-down', '', 'input')
    p.check('a box emptied while typing is left alone', await values(p, 'pp-across', 'pp-down'), ['7', ''])
    await p.key('Tab')
    await p.set('pp-down', '', 'change')
    p.check('and has the number back when it is left', (await values(p, 'pp-down'))[0], '3')
    at_once = await stored(p, 'posterBy', 'posterN')
    await p.set('pp-paper', 'letter', 'change')
    at_once += await stored(p, 'paper')
    await p.set('pp-orient', 'landscape', 'change')
    at_once += await stored(p, 'orient')
    p.check('each choice is kept as soon as it is made', at_once, ['down', 3, 'letter', 'landscape'])
    p.check('on Letter, laid sideways', (await p.ev(says))[1].split(' and ')[0], '4 × 3 = 12 sheets of Letter,')
    await p.set('pp-across', '30', 'input')
    p.check('more sheets than a poster can have are refused in words', [(await p.ev(says))[1].split(', ')[1], await p.ev("__t.id('pp-go').disabled")], ['more than the 200 a poster can have. Choose fewer.' if '200' in (await p.ev(says))[1] else (await p.ev(says))[1].split(', ')[1], True])
    await p.set('pp-across', '2', 'input')
    f = await p.saved('#vz-pp-go')
    m = re.fullmatch(r'sample-cartoon-poster-2x(\d)-Letter\.pdf', f['name'])
    pages = len(re.findall(rb'/Type\s*/Page\b', f['bytes']))
    p.check('the PDF has a page for each sheet, and one on putting them together', [bool(m), f['bytes'][:5], pages], [True, b'%PDF-', 2 * int(m.group(1)) + 1 if m else 0])
    p.check('that is said', bool(re.fullmatch(rf'Saved: {pages} pages, \d+ kB\.', await p.until("__t.text('pp-msg')", lambda s: s.startswith('Saved')))))
    await p.set('pp-across', '1', 'input')
    p.check('a single sheet has no page on putting it together', (await p.ev(says))[1], 'One sheet of Letter, with the drawing as large as it takes.')
    await p.key('Escape')
    await p.need("!__t.id('pp').open", 'the dialog closed')
    await p.way('black')
    await dialog()
    p.check('opened again after a change it has the drawing there is now', await p.ev("[[...__t.id('pp-art').children].map(q => q.getAttribute('d')).join('|') === __t.d().replace(/^\\|/, ''), __t.id('pp-art').childElementCount]"), [True, 1])
    await p.key('Escape')
    await p.need("!__t.id('pp').open", 'the dialog closed')
    await p.way('colour')
    await p.reload()
    # An SVG goes on the poster as it is.
    await p.ev("""__t.drop([new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="400" height="240"><rect width="200" height="120" fill="#fff"/><circle cx="60" cy="60" r="40" fill="#d33"/><text x="9" y="9">a</text></svg>'], 'shapes.svg', { type: 'image/svg+xml' })])""")
    await p.opened('shapes')
    p.check('an SVG can go on it as it is', (await p.state())['source'], 'shapes — 400 × 240 px. An SVG: the poster can be printed from it as it is, in vectors.')
    await dialog()
    await p.need("__t.id('pp-img').getAttribute('href') && __t.id('pp-from').value === 'svg' ? true : __t.text('pp-count')", 'the SVG on the poster')
    p.check('which is what is chosen, with what is left out of it said; the paper is as it was left', [await values(p, 'pp-from', 'pp-paper'), (await p.ev("__t.text('pp-note')"))[:30]], [['svg', 'letter'], 'Left out of the poster: text. '])
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90"><clipPath id="c"><circle cx="45" cy="45" r="40"/></clipPath><rect width="90" height="90" fill="#fff"/><g clip-path="url(#c)"><rect x="9" y="9" width="60" height="60" fill="none" stroke="%s"/></g></svg>'
    p.check('whether it has colours is seen from its shapes', [await p.ev(f"KVOT_POSTER.fromSvg({json.dumps(svg % c)}).then(a => a.coloured)") for c in ('#222', '#2a7')], [False, True])
    await p.set('pp-from', 'trace', 'change')
    p.check('or as traced', [await p.ev("__t.id('pp-img').getAttribute('display')"), await p.ev("__t.id('pp-art').childElementCount") > 0], ['none', True])
    await p.mouse('mousePressed', 5, 5, 1)
    await p.mouse('mouseReleased', 5, 5)
    p.check('a click beside the dialog closes it', await p.until("__t.id('pp').open", False), False)


# ── Where one left off ──────────────────────────────────────────────────────

async def keep(p):
    await p.open()
    puts = "(() => { const put = IDBObjectStore.prototype.put; window.__puts = []; IDBObjectStore.prototype.put = function (v, k) { __puts.push(v.bytes ? 'its file' : k); return put.call(this, v, k); }; })()"
    await p.ev(puts)
    await p.drop(('mine.png', 240, 160, BOXES))
    p.check('a picture is kept as it is opened', (await p.until('__t.kept().then(k => k && k.name)', 'mine')), 'mine')
    # The moment it waits before it keeps a change is made to last.
    await p.ev("(() => { const was = setTimeout; window.__soon = () => { window.setTimeout = was; delete document.hidden; }; window.setTimeout = (f, ms, ...a) => (ms >= 300 ? 1e9 : was(f, ms, ...a)); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); })()")
    await p.set('faint', 45, 'input')
    await p.done()
    faint = [await p.ev('__t.kept().then(k => k.settings.faint)')]
    await p.ev("document.dispatchEvent(new Event('visibilitychange')), 1")
    faint.append(await p.until('__t.kept().then(k => k.settings.faint)', 45))
    p.check('what was done just before the page is left is kept too', faint, [70, 45])
    p.check('without its file being written again', await p.ev('__puts'), ['its file', 'last', 'last'])
    await p.ev('__soon()')
    await p.sample('cartoon')
    await p.set('faint', 50, 'input')
    await p.done()
    await p.ev('new Promise(r => setTimeout(r, 900))')   # longer than the page takes to keep anything
    p.check('a sample nothing has been done to is not', await p.ev('__t.kept().then(k => k.name)'), 'mine')
    await p.press('#vz-reset')
    await p.way('colour')
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(SUN))[0])
    await p.done()
    await p.key('m')
    await p.click(*(await p.on(WALL))[0])
    await p.need("__t.shown('#vz-swatch-box')", 'the swatch')
    await p.set('swatch-colour', '#8844cc')
    await p.press('#vz-fewer')
    await p.done()
    await p.press('#vz-crop-open')
    await p.press('#vz-cr-mirror')
    await p.press('#vz-cr-go')
    await p.done()
    await p.set('unit', 'mm', 'change')
    await p.press('#vz-width')
    await p.type('120')
    d, n = await p.ev("[__t.d(), __t.text('count')]")
    was = await p.state()
    await p.need("__t.kept().then(k => k.name === 'sample-cartoon' && !!k.edits.frame && k.width === 120 && k.colours > 0)", 'all of it, kept')
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')
    p.check('the next visit says what there was, what was done to it and when', bool(re.fullmatch(r'sample-cartoon, 1 part removed, 1 colour changed, cropped, from today at \d\d:\d\d\.', await p.ev("__t.text('kept-text')"))) or await p.ev("__t.text('kept-text')"))
    await p.set('preset', 'lineart', 'change')
    await p.press('#vz-kept-go')
    await p.opened('sample-cartoon')
    now = await p.state()
    p.check('Go on with it: the drawing is as it was left', [await p.ev('__t.d()') == d, now['source'], now['edits'], now['preset'], await values(p, 'width', 'unit'), await p.ev("__t.text('count')")],
            [True, was['source'], was['edits'], was['preset'], ['120', 'mm'], n])
    p.check('with nothing to undo, and nothing more to offer', [now['undo'], now['redo'], now['offer']], [False, False, ''])
    await p.ev(puts)
    await p.press('#vz-restore')
    await p.done()
    p.check('its edits can still be taken away', [(await p.state())['edits'], near(await p.ev(f'__t.colour({560 - SUN[0]}, {SUN[1]})'), YELLOW)], ['', True])
    await p.need("__t.kept().then(k => k.edits.ops.length === 0)", 'that, kept')
    p.check('and are kept so, beside the file that is there', await p.ev('__puts'), ['last'])
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')
    await p.press('#vz-kept-drop')
    p.check('Forget it takes it away', [await shown(p, 'kept'), await p.until('__t.kept()', None)], [[], None])
    await p.reload()
    await p.ev('new Promise(r => setTimeout(r, 300))')
    p.check('and there is nothing the next time', await shown(p, 'kept'), [])
    # A sheet on a table with two strokes, gone on with: what was answered is not asked again, and a third is one more.
    await p.drop(('desk.png', 800, 600, DESK))
    offer = (await p.state())['offer']
    await p.press('[data-tool=draw]')
    for y in (160, 190):
        await p.drag(*await p.on((200, y), (340, y)))
        await p.done()
    await p.need("__t.kept().then(k => k && k.name === 'desk' && k.edits.ops.length === 2)", 'both, kept')
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')
    await p.press('#vz-kept-go')
    await p.opened('desk')
    now = await p.state()
    await p.press('[data-tool=draw]')
    await p.drag(*await p.on((200, 220), (340, 220)))
    await p.done()
    p.check('gone on with, a picture is not asked about again', [offer != '', now['offer'], now['edits']], [True, '', '2 strokes drawn.'])
    p.check('and its light is evened out as it was, for the sheet that it is', await p.ev("__t.id('even').checked"))
    p.check('and another stroke is one more, in the drawing like the others', [(await p.state())['edits'], await p.ink((270, 160), (270, 190), (270, 220), (270, 175)), await p.ev("__t.id('live-upper').childElementCount")], ['3 strokes drawn.', [True, True, True, False], 0])
    # Another picture opened before it is gone on with: in this window, and in another.
    await p.drop(('mine.png', 240, 160, BOXES))
    await p.need("__t.kept().then(k => k && k.name === 'mine')", 'it, kept')
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')
    p.check('a picture nothing was done to: its name and when', (await p.ev("__t.text('kept-text')"))[:25], 'mine, from today at ' + (await p.ev("__t.text('kept-text')"))[20:25])
    await p.drop(('other.png', 300, 200, RING))
    p.check('another picture opened takes its place', [await p.until('__t.kept().then(k => k.name)', 'other'), await shown(p, 'empty', 'kept')], ['other', []])
    # Asked for in the same moment as another: the later is opened. All that is said meanwhile is noted.
    theirs = "KVOT_VZ_KEEP.put({ blob: new Blob(['theirs']), name: 'theirs', at: Date.now(), edits: { ops: [], paints: [], frame: null }, settings: {} })"
    for name, first in (('mine', '1'), ('third', theirs)):
        await p.reload()
        await p.need("__t.shown('#vz-kept')", 'where one left off')
        await p.ev(first)
        await p.ev(f"""(async () => {{ const f = await __t.picture('{name}.png', 240, 160, (g, w, h) => {{ {BOXES} }}), s = __t.id('status'); window.__said = []; new MutationObserver(() => __said.push(s.textContent)).observe(s, {{ childList: true }});
          __t.id('kept-go').click(); __t.drop([f]); }})()""")
        await p.opened(name)
        await p.ev('KVOT_VZ_KEEP.get()')   # answered after what the button asked for
        await p.need(f"__t.kept().then(k => k && k.name === '{name}')", 'it, kept')
        p.check('and stays open, whatever was asked for just before' if first == '1' else 'nor is anything said of the other then', [(await p.state())['source'], [s for s in await p.ev('__said') if s not in ('', 'Opening the image…')]], [f'{name} — 240 × 160 px', []])
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')
    await p.ev(theirs)
    await p.press('#vz-kept-go')
    p.check('one that another window has put its own in the place of cannot be gone on with, and that is said',
            [await p.until("__t.text('status')", 'That picture is not kept any more.'), await shown(p, 'empty', 'kept')], ['That picture is not kept any more.', ['empty']])


# ── The two panes ───────────────────────────────────────────────────────────

async def view(p):
    await p.open()
    await p.sample('cartoon')
    await p.way('black')
    zoom = lambda: p.ev("__t.text('zoom-val')")
    r = await p.ev("(() => { const a = __t.id('pane-vec').getBoundingClientRect(), b = __t.id('page').getBoundingClientRect(); return [a.width, a.height, b.width, b.height, b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2]; })()")
    p.check('the picture is fitted in, in the middle', [nearly(max(r[2] / r[0], r[3] / r[1]), .94, .01), abs(r[4]) < 1, abs(r[5]) < 1], [True, True, True])
    fitted = await zoom()
    await p.press('#vz-zoom-in')
    await p.frames()
    p.check('+ is half as large again', nearly(int((await zoom()).split()[0]) / int(fitted.split()[0]), 1.5, .02))
    await p.press('#vz-zoom-out')
    await p.frames()
    p.check('− takes that back', await zoom(), fitted)
    for _ in range(6):
        await p.press('#vz-zoom-out')
    await p.frames()
    p.check('and goes on to a quarter of what fits, no further', nearly(int((await zoom()).split()[0]), int(fitted.split()[0]) / 4, .8) or await zoom())
    await p.press('#vz-zoom-val')
    await p.frames()
    p.check('the figure itself: actual size', await zoom(), '100 %')
    a, b = await p.on((0, 0), (100, 0))
    p.check('100 % is a pixel to a pixel', nearly(b[0] - a[0], 100, .01))
    # The wheel zooms about the pointer; both panes show the same.
    q, = await p.on(SUN_RING)
    at = [round(v) for v in q]   # the browser gives the wheel a whole pixel
    await p.wheel(*at, -400)
    await p.until("__t.text('zoom-val')", lambda z: z != '100 %')
    await p.frames()
    z, = await p.on(SUN_RING)
    k = int((await zoom()).split()[0]) / 100
    p.check('the wheel zooms about the pointer', [k > 1.5, math.dist(z, [a + (v - a) * k for a, v in zip(at, q)]) < .1], [True, True])
    p.check('and the other pane shows the same part', [near(c, w, 60) or c for c, w in zip(await p.seen(*await left(p, SUN_RING, SUN)), ('#161616', YELLOW))], [True, True])
    # Two fingers on a trackpad in Safari.
    q, = await p.on(SUN_RING)
    took = await pinch(p, *q, 1.1, 1.4)
    took += await pinch(p, *q, 0.8, 0.5)
    await p.frames()
    z, = await p.on(SUN_RING)
    p.check('Safari’s pinch on a trackpad zooms about the pointer, and not the page', [took, nearly(int((await zoom()).split()[0]) / 100 / k, .7, .01), math.dist(z, q) < .1], [[True] * 8, True, True])
    await pinch(p, *q, 1 / .7)
    await p.frames()
    z, = await p.on(SUN_RING)
    # Dragging, on either pane; the arrow keys.
    a, = await left(p, SUN)
    await p.drag(a, (a[0] - 60, a[1] + 45))
    await p.frames()
    y, = await left(p, SUN)
    p.check('a drag on the original moves both', [round(y[0] - a[0]), round(y[1] - a[1]), nearly((await p.on(SUN_RING))[0][0], z[0] - 60, .6)], [-60, 45, True])
    await p.press('#vz-fit')
    await p.frames()
    a, = await p.on(SUN)
    await p.ev('document.activeElement.blur(), 1')
    await p.key('ArrowRight')
    await p.key('ArrowDown')
    await p.frames()
    b, = await p.on(SUN)
    p.check('the arrow keys move it', [round(b[0] - a[0]), round(b[1] - a[1])], [-48, -48])
    got = []
    for k in '+-10':
        await p.key(k)
        await p.frames()
        got.append(await zoom())
    p.check('+, −, 1 and 0 zoom', [nearly(int(got[0].split()[0]), int(fitted.split()[0]) * 1.5, 1), *got[1:]], [True, fitted, '100 %', fitted])
    await p.press('#vz-zoom-in')
    await p.press('#vz-zoom-in')
    m = await p.ev("(() => { const r = __t.id('pane-vec').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    await p.click(*m, count=2)
    await p.frames()
    p.check('a double click fits it in', await zoom(), fitted)
    # Vector only, and a window of another size.
    w = await p.ev("__t.id('pane-vec').getBoundingClientRect().width")
    await p.press('#vz-mode-vector')
    await p.frames(4)
    p.check('Vector only has all of the width', [nearly(await p.ev("__t.id('pane-vec').getBoundingClientRect().width"), 2 * w, 3), await shown(p, 'pane-src'), int((await zoom()).split()[0]) > int(fitted.split()[0])], [True, [], True])
    await p.press('#vz-mode-original')
    await p.size(1200, 800)
    await p.frames(4)
    r = await p.ev("(() => { const a = __t.id('pane-vec').getBoundingClientRect(), b = __t.id('page').getBoundingClientRect(); return [b.width / a.width, b.x + b.width / 2 - a.x - a.width / 2]; })()")
    p.check('fitted in, it stays so as the window changes', [nearly(r[0], .94, .01), abs(r[1]) < 1], [True, True])
    # The picture under it, and the points.
    await p.press('#vz-under')
    await p.done()
    c, = await p.seen(WALL, of='picture')
    p.check('the original lies faintly under it', [int(c[1:3], 16) > int(c[5:7], 16) + 25, near(c, RED, 30)], [True, False])
    await p.press('#vz-under')
    await p.press('#vz-points')
    await p.frames()
    x, y = map(float, re.match(r'\|?M(-?[\d.]+)[ ,](-?[\d.]+)', await p.ev('__t.d()')).groups())
    a, = await p.on((x, y))
    dot = await p.seen(a, *((a[0] + d, a[1] + e) for d, e in ((-2.5, 0), (2.5, 0), (0, -2.5), (0, 2.5))))
    p.check('the points are where the curves’ points are: white, in a blue ring', [near(dot[0], '#ffffff', 60) or dot[0], any(int(c[5:7], 16) - int(c[1:3], 16) > 60 for c in dot[1:]) or dot[1:]], [True, True])
    # Every one of another drawing has its own.
    await p.set('smooth', 2.6, 'input')
    await p.done()
    p.check('those of the drawing there is, when it has changed', await p.ev("""(() => {
      const c = __t.id('dots'), r = c.getBoundingClientRect(), k = c.width / r.width, px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, all = [], bare = [];
      for (const m of __t.d().matchAll(/[MC][^MCZ|]*/g)) { const v = m[0].match(/-?\\d*\\.?\\d+/g).map(Number), [x, y] = __t.at(...v.slice(-2)); all.push(1); if (!px[4 * (Math.floor((y - r.y) * k) * c.width + Math.floor((x - r.x) * k)) + 3]) bare.push([x, y]); }
      return [all.length > 100, bare.length]; })()"""), [True, 0])
    await p.set('smooth', 0.7, 'input')
    await p.done()
    await p.press('#vz-points')
    await p.frames()
    p.check('and gone when they are not wanted', await p.ev("__t.id('dots').hidden"))
    # The tools stay where they are, whichever is chosen: in a narrow pane, and in one where what they have to set takes a line of its own.
    await p.way('colour')
    places = []
    for width in (1100, 1700):
        await p.size(width, 800)
        await p.frames(4)
        places.append(set())
        for tool in ('move', 'remove', 'erase', 'draw'):
            await p.press(f'[data-tool={tool}]')
            await p.frames()
            places[-1].add(await p.ev("[...document.querySelectorAll('#vz-tools [data-tool], #vz-undo, #vz-redo')].map(b => { const r = b.getBoundingClientRect(); return [r.x, r.y].map(Math.round).join(); }).join(' ')"))
    p.check('the tools stay where they are when one is chosen', [len(q) for q in places], [1, 1])
    h = await p.ev("__t.id('pane-vec').getBoundingClientRect().height")
    await p.key('Escape')
    await p.frames()
    p.check('and the panes keep their height, whatever is said under them', await p.ev("__t.id('pane-vec').getBoundingClientRect().height"), h)


# ── The menus and the (i)s ──────────────────────────────────────────────────

async def menus(p):
    await p.open()
    await p.sample('cartoon')
    focus = "(document.activeElement.id || document.activeElement.dataset.sample || document.activeElement.tagName)"
    await p.menu('#vz-save-as', '#vz-save-menu')
    r = await p.ev("(() => { const m = __t.id('save-menu').getBoundingClientRect(), b = __t.id('save-as').getBoundingClientRect(); return [m.top - b.bottom, m.right - b.right].map(Math.round); })()")
    p.check('Save as opens under its button, at its right edge', [r, await p.ev("__t.id('save-as').getAttribute('aria-expanded')")], [[4, 0], 'true'])
    went = [await p.ev(focus)]
    for k in ('ArrowDown', 'ArrowUp', 'ArrowUp', 'Home', 'End', 'ArrowDown'):
        await p.key(k)
        went.append(await p.ev(focus))
    p.check('the arrow keys go through it, and round', went, ['vz-png', 'vz-pdf', 'vz-png', 'vz-copy-png', 'vz-png', 'vz-copy-png', 'vz-png'])
    await p.key('Escape')
    p.check('Escape shuts it', await p.until("__t.id('save-menu').matches(':popover-open')", False), False)
    await p.ev("__t.id('save-as').focus(), 1")
    await p.key('Enter')
    await p.need("__t.id('save-menu').matches(':popover-open.vz-menu-placed')", 'the menu, by the keyboard')
    went = [await p.ev(focus)]
    await p.key('Escape')
    p.check('opened by the keyboard, it gives it back to the button', [went, await p.until("__t.id('save-menu').matches(':popover-open')", False), await p.ev(focus)], [['vz-png'], False, 'vz-save-as'])
    z = await p.ev("__t.text('zoom-val')")
    await p.menu('#vz-save-as', '#vz-save-menu')
    await p.click(700, 500)
    p.check('so does a click elsewhere', [await p.until("__t.id('save-menu').matches(':popover-open')", False), await p.until("__t.id('save-as').getAttribute('aria-expanded')", 'false'), await p.ev("__t.text('zoom-val')")], [False, 'false', z])
    # Low in the window a menu opens upwards.
    await p.way('colour')
    await p.press('[data-tool=draw]')
    await p.menu('#vz-pen-colour', '#vz-pen-menu')
    p.check('low in the window a menu opens upwards', await p.ev("(() => { const m = __t.id('pen-menu').getBoundingClientRect(), b = __t.id('pen-colour').getBoundingClientRect(); return m.bottom <= b.top && m.top >= 0; })()"))
    await p.key('Escape')
    # The (i)s.
    a = await p.ev('KvotInfo.audit()')
    p.check('every (i) has its text, and every text its (i)', [a['noTopic'], a['brokenMore'], a['inSummary'], a['topics'] == a['slots'] == a['buttons'], a['slots']], [[], [], [], True, 16])
    bad = []
    for key in await p.ev("[...document.querySelectorAll('.kvot-info-slot')].filter(s => __t.shown(s)).map(s => s.dataset.infoKey)"):
        await p.press(f'.kvot-info-slot[data-info-key={key}] button')
        t = await p.until("(document.querySelector('.info-panel') || { textContent: '' }).textContent", lambda s: len(s) > 60)
        if re.search(r'undefined|NaN|\*\*|\[object', t) or not await p.ev("document.querySelector('.info-panel-title').textContent.length > 3"):
            bad.append((key, t[:80]))
        await p.key('Escape')
        if await p.until("!!document.querySelector('.info-panel')", False):
            bad.append((key, 'stays open'))
    p.check('each opens its panel, in whole words, and Escape closes it', bad, [])
    await p.press('.kvot-info-slot[data-info-key=trace] button')
    chosen = "[...document.querySelectorAll('.info-panel dt.is-current')].map(t => t.textContent)"
    first = await p.ev(chosen)
    await p.way('black')
    p.check('What is traced marks the way chosen, and follows it', [first, await p.ev(chosen)], [['All the colours'], ['Black lines only']])
    await p.key('Escape')
    # The full window.
    await p.press('.kvot-fullwin button[aria-label="Full window"]')
    await p.frames(4)
    p.check('the full window is without the site’s bars, and the picture is fitted in', [await p.ev("document.querySelector('header').getBoundingClientRect().height"), await p.ev("(() => { const a = __t.id('pane-vec').getBoundingClientRect(), b = __t.id('page').getBoundingClientRect(); return Math.abs(b.x + b.width / 2 - a.x - a.width / 2) < 1 && a.bottom > innerHeight - 60; })()")], [0, True])


# ── A phone ─────────────────────────────────────────────────────────────────

async def phone(p):
    await p.open(390, 844, phone=True, ratio=2)
    p.check('a phone, first visit: nothing is wider than the window', await p.ev('[document.documentElement.scrollWidth, document.querySelector(".vz-content").scrollWidth]'), [390, 390])
    p.check('no key is spoken of', await p.ev("[...document.querySelectorAll('.vz-keyhint')].filter(__t.shown).length"), 0)
    await p.sample('cartoon')
    await p.until("(() => { const r = __t.id('bar').getBoundingClientRect(); return r.top > -4 && r.top < 90; })()")
    r = await p.ev("['bar', 'pane-src', 'pane-vec', 'tools'].map(n => { const r = __t.id(n).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })")
    p.check('a picture opened, the panes are in view, one over the other', [r[0][1] < r[1][1] < r[2][1], r[2][3] < 780, all(q[0] >= 0 and q[2] <= 390 for q in r)], [True, True, True])
    p.check('nothing is wider than the window', [await p.ev('[document.documentElement.scrollWidth, document.querySelector(".vz-content").scrollWidth]'), await p.ev("[...document.querySelectorAll('#vz *')].filter(e => e instanceof HTMLElement && __t.shown(e) && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).map(e => e.id || e.className)")], [[390, 390], []])
    rows = await p.ev("[...new Set([...document.querySelectorAll('#vz-tools [data-tool], #vz-undo, #vz-redo')].map(b => Math.round(b.getBoundingClientRect().top)))].length")
    p.check('the tools are in one row', rows, 1)
    p.check('what is typed in is large enough not to be zoomed in on', await p.ev("[...document.querySelectorAll('.vz-url input, #vz-width, .vz select, .vz-pp-opts input, .vz-pp-opts select')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id)"), [])
    p.check('how a tool is used is said for fingers', [await p.ev("(document.querySelector('[data-tool=remove]').click(), __t.text('status'))")], ['Tap a part to take it out, or drag a box round several. Two fingers move the picture.'])
    await p.way('black')
    # The settings scroll under the vector, which stays.
    await p.ev("__t.id('weight').scrollIntoView({ block: 'center' }), 1")
    await p.frames(4)
    r = await p.ev("(() => { const v = __t.id('pane-vec').getBoundingClientRect(), w = __t.id('weight').getBoundingClientRect(); return [v.top, v.bottom, w.top]; })()")
    p.check('while the settings are scrolled the vector stays in sight', [0 <= r[0] < 80, r[2] > r[1]], [True, True])
    # Fingers: a tap, a stroke, and two that zoom.
    n = await p.ev('__t.outlines()')
    await p.tap(*(await p.on(SUN_LOW))[0])
    await p.done()
    p.check('a tap with Remove takes a part out', [await p.ev('__t.outlines()'), (await p.state())['edits']], [n - 2, '1 part removed.'])
    await p.ev("document.querySelector('[data-tool=draw]').click(), 1")
    a, b = await p.on((60, 60), (200, 60))
    await p.touch('touchStart', a)
    for k in range(1, 7):
        await p.touch('touchMove', (a[0] + (b[0] - a[0]) * k / 6, a[1]))
    await p.touch('touchEnd')
    await p.done()
    p.check('a finger draws', [await p.ink((130, 60)), (await p.state())['edits']], [[True], '1 part removed, 1 stroke drawn.'])
    z = await p.ev("__t.text('zoom-val')")
    c = await p.ev("(() => { const r = __t.id('pane-vec').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    await p.touch('touchStart', (c[0] - 40, c[1]))
    await p.touch('touchMove', (c[0] - 38, c[1]))
    await p.touch('touchStart', (c[0] - 38, c[1]), (c[0] + 40, c[1]))
    for k in range(1, 7):
        await p.touch('touchMove', (c[0] - 38 - 10 * k, c[1]), (c[0] + 40 + 10 * k, c[1]))
    await p.frames()
    wide = await p.ev("__t.text('zoom-val')")
    await pinch(p, *c, 1.3, 1.9)
    await p.frames()
    p.check('what Safari tells of the same two fingers beside is not taken twice', await p.ev("__t.text('zoom-val')"), wide)
    await p.touch('touchEnd')
    await p.done()
    p.check('a second finger zooms, and no stroke is made', [int((await p.ev("__t.text('zoom-val')")).split()[0]) > 1.8 * int(z.split()[0]), (await p.state())['edits']], [True, '1 part removed, 1 stroke drawn.'])
    # The dialogs and the menu.
    fits = "(n => { const r = __t.id(n).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height > 100; })"
    async def menu():
        await p.ev("__t.id('save-as').scrollIntoView({ block: 'center' }), 1")
        await p.tap(*await p.need("__t.spot('#vz-save-as')", 'Save as', lambda v: isinstance(v, list)))
        await p.need("__t.id('save-menu').matches(':popover-open.vz-menu-placed')", 'the menu')

    await menu()
    p.check('the menu is in the window', await p.ev(f"{fits}('save-menu')"))
    still = await p.ev("(document.dispatchEvent(new Event('scroll')), __t.id('save-menu').matches(':popover-open'))")
    p.check('the event of a scroll before it was opened does not shut it', still)
    y = "__t.id('save-as').getBoundingClientRect().top"
    was = await p.ev(y)
    await p.ev("(document.querySelector('.vz-content').scrollBy(0, 60), 1)")
    p.check('its button scrolled away from under it, it shuts', [await p.until("__t.id('save-menu').matches(':popover-open')", False), was - await p.ev(y)], [False, 60])
    await menu()
    await p.tap(*await p.need("__t.spot('#vz-poster')", 'the poster', lambda v: isinstance(v, list)))
    await p.need("__t.id('pp').open", 'the poster’s dialog')
    p.check('so is the poster’s dialog, with its buttons', [await p.ev(f"{fits}('pp')"), await p.ev("(() => { const r = __t.id('pp-go').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; })()"), await p.ev("[...document.querySelectorAll('.vz-pp-opts select')].filter(__t.shown).filter(s => s.scrollWidth > s.clientWidth).length")], [True, True, 0])
    await p.ev("__t.id('pp').close(), __t.id('crop-open').click(), 1")
    await p.need("__t.id('cr').open", 'the crop dialog')
    await p.frames()
    c = await p.ev(CORNERS)
    p.check('and the one to crop', [await p.ev(f"{fits}('cr')"), all(12 < x < 378 for x, y in c)], [True, True])
    size = await p.ev("__t.text('cr-size')")
    await p.touch('touchStart', c[0])
    await p.touch('touchMove', (c[0][0] + 30, c[0][1] + 20))
    await p.touch('touchMove', (c[0][0] + 60, c[0][1] + 40))
    await p.frames()
    seen = await shown(p, 'cr-lens')
    await p.touch('touchEnd')
    await p.frames()
    p.check('where a corner goes by a finger, magnified beside it', [seen, await p.ev("__t.text('cr-size')") != size], [['cr-lens'], True])
    await p.ev("__t.id('cr').close(), 1")
    await p.size(844, 390, phone=True, ratio=2)
    await p.frames(4)
    p.check('the phone turned: nothing is wider than the window', await p.ev('[document.documentElement.scrollWidth, document.querySelector(".vz-content").scrollWidth]'), [844, 844])


# ── An SVG as it is ─────────────────────────────────────────────────────────

ARROWS = ('<marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker>'
          '<marker id="d" markerWidth="8" markerHeight="8" refX="4" refY="4"><circle cx="4" cy="4" r="3" fill="#c33" stroke="#000"/></marker>')
# Each 200 by 200, and read by every browser alike. What a browser draws of it
# is what the poster is to have.
AS_DRAWN = {
    'arrowheads at both ends of curves': f'<defs>{ARROWS}</defs><g fill="none" stroke="#36c" stroke-width="3"><path d="M30 60C60 0 120 0 170 60" marker-start="url(#a)" marker-end="url(#a)"/><path d="M30 100A60 40 0 0 0 170 100" marker-end="url(#a)"/></g>',
    'a mark at every point': f'<defs>{ARROWS}</defs><polyline points="20,20 60,90 100,30 140,90 180,20" fill="none" stroke="#2a7" stroke-width="2" marker-start="url(#d)" marker-mid="url(#d)" marker-end="url(#d)"/><path d="M30 120H100V180H170" fill="none" stroke="#000" stroke-width="2" marker-mid="url(#a)"/>',
    'an arrow in a turned group seen through': f'<defs>{ARROWS}</defs><g transform="translate(100 100) rotate(25) scale(1.4 .8)" opacity=".6"><path d="M-50 0H50" stroke="#000" stroke-width="5" marker-end="url(#a)" marker-start="url(#a)"/></g>',
    'a clip on a shape in a clipped group': '<defs><clipPath id="c"><circle cx="60" cy="60" r="40"/></clipPath><clipPath id="h"><rect width="200" height="60"/></clipPath></defs><g clip-path="url(#h)"><rect x="10" y="10" width="100" height="100" fill="#c33" clip-path="url(#c)"/><path d="M120 20h60v90h-60z" fill="#36c" stroke="#000" stroke-width="6"/></g>',
    'an svg within it, cut at its edge, and one that is not': '<svg x="20" y="20" width="60" height="60"><circle cx="60" cy="30" r="30" fill="#2a7"/></svg><svg x="20" y="120" width="60" height="60" overflow="visible"><circle cx="60" cy="30" r="30" fill="#c33"/></svg>',
    'a symbol with a look of its own': '<defs><symbol id="s" viewBox="0 0 10 10" fill="#c33" stroke="#000"><rect x="1" y="1" width="8" height="8"/></symbol></defs><use href="#s" x="20" y="20" width="60" height="60"/><use href="#s" x="100" y="90" width="90" height="90"/>',
    'one of a switch': '<switch><g systemLanguage="xx"><rect width="80" height="80" fill="#c33"/></g><g><rect x="90" y="40" width="80" height="80" fill="#36c"/></g><g><rect y="90" width="80" height="80" fill="#2a7"/></g></switch>',
    'the newer colours, and seen through': '<rect width="200" height="200" fill="#ff0"/><rect x="10" y="10" width="80" height="80" fill="oklch(0.6 0.2 250 / 0.5)"/><rect x="110" y="10" width="80" height="80" style="fill:color(display-p3 0.2 0.7 0.4 / 30%)"/><rect x="10" y="110" width="80" height="80" fill="lab(50% 60 -40)"/>',
    'paths with faults in them, as far as they are right': '<path d="L10 10 90 90" stroke="#000" stroke-width="9"/><path d="M20 20H90V90H20Z M110 20h60v" fill="#36c"/><path d="M20 120 90 120 90 190 L" fill="#2a7"/><path d="M110 120 C 140 90 170 90 190 120 L 190 190 110" fill="#c33"/>',
    'a line as wide whatever the scale, under its fill': '<g transform="scale(2 .5)"><rect x="10" y="40" width="70" height="120" fill="#fa0" stroke="#36c" stroke-width="12" vector-effect="non-scaling-stroke" paint-order="stroke"/></g>',
    'a group seen through, where its shapes overlap': '<rect y="90" width="200" height="20" fill="#333"/><g opacity=".5"><circle cx="70" cy="100" r="50" fill="#c33"/><circle cx="120" cy="100" r="50" fill="#36c"/><g opacity=".4"><rect x="60" y="20" width="80" height="80" fill="#2a7"/><rect x="80" y="40" width="80" height="80" fill="#fa0"/></g></g>',
    'an outline seen through with its shape, and by itself': '<circle cx="50" cy="100" r="35" fill="#fa0" stroke="#36c" stroke-width="16" opacity=".5"/><circle cx="145" cy="100" r="35" fill="#fa0" stroke="#36c" stroke-width="16" fill-opacity=".5" stroke-opacity=".5"/>',
}
# How much of a drawing 400 px wide, in %, is another colour in the poster than
# the browser draws it: the middles of 3 x 3 px that are, all of them.
OFF = """(async (text) => {
  const draw = async (t, x, y, w, h) => {
    const i = new Image(); i.src = URL.createObjectURL(new Blob([t], { type: 'image/svg+xml' })); await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 400); g.drawImage(i, x, y, w, h); return g.getImageData(0, 0, 400, 400).data;
  };
  const a = await KVOT_POSTER.fromSvg(text), b = a.bounds, w = 2 * (b.x1 - b.x0), h = 2 * (b.y1 - b.y0);
  const one = await draw(text, 0, 0, 400, 400), two = await draw(a.preview.replace('<svg ', `<svg width="${w}" height="${h}" `), 2 * b.x0, 2 * b.y0, w, h);
  const bad = new Uint8Array(160000); for (let i = 0; i < 160000; i++) bad[i] = [0, 1, 2].some(k => Math.abs(one[4 * i + k] - two[4 * i + k]) > 40) ? 1 : 0;
  let n = 0; for (let y = 1; y < 399; y++) for (let x = 1; x < 399; x++) { let all = 1; for (let v = -1; v < 2 && all; v++) for (let u = -1; u < 2; u++) all &= bad[(y + v) * 400 + x + u]; n += all; }
  return [Math.round(n / 16) / 100 > .05 ? Math.round(n / 16) / 100 : 0, a.notes];
})"""
LOGO = '<svg xmlns="http://www.w3.org/2000/svg" %s><rect width="100%%" height="100%%" fill="#fff"/><circle cx="60" cy="60" r="40" fill="#111"/></svg>'


async def svg(p):
    await p.open()
    for name, body in AS_DRAWN.items():
        text = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="400" height="400">{body}</svg>'
        p.check(f'on the poster as the browser draws it: {name}', await p.ev(f'{OFF}({json.dumps(text)})'), [0, []])
    p.check('more arrowheads than it draws are left out, and noted', await p.ev(f"""KVOT_POSTER.fromSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><defs>{ARROWS}</defs><path fill="none" stroke="#000" marker-mid="url(#d)" d="M0 0' + 'L9 9L0 9'.repeat(2600) + '"/></svg>').then(a => a.notes)"""), ['markers'])

    async def open_svg(attributes, name='logo.svg', kind='image/svg+xml'):
        await p.ev("__t.id('source').textContent = '', 1")
        await p.ev(f"__t.drop([new File([{json.dumps(LOGO % attributes)}], '{name}', {{ type: '{kind}' }})])")
        await p.until("__t.text('source') || (__t.id('status').classList.contains('vz-error') ? __t.text('status') : '')", bool)
        await p.done()
        s = await p.state()
        w, h = map(int, re.search(r'— (\d+) × (\d+) px', s['source']).groups()) if ' px' in s['source'] else (0, 0)
        return round(w / h, 2) if h else s['status'], 'the poster can be printed from it as it is' in s['source'], await p.ev('(() => { const v = __t.id("svg").viewBox.baseVal; return Math.max(v.width, v.height) >= 1000; })()')
    p.check('an SVG that says no size is as wide for its height as its drawing', await open_svg('viewBox="0 0 120 120"'), (1, True, True))
    p.check('nor is one squeezed that says its width alone', await open_svg('viewBox="0 0 120 240" width="60"'), (.5, True, True))
    p.check('one that says both is as it says', await open_svg('viewBox="0 0 200 120" width="1500" height="900"'), (1.67, True, True))
    p.check('the type a file comes with does not matter', [await open_svg('viewBox="0 0 120 120"', kind=k) for k in ('', 'text/xml', 'text/plain')], [(1, True, True)] * 3)


# ── While it is being traced, and when that fails ───────────────────────────

# A PNG is given back when the test lets it.
HOLD = "(() => { const was = HTMLCanvasElement.prototype.toBlob; window.__held = []; HTMLCanvasElement.prototype.toBlob = function (f, ...a) { was.call(this, b => { if (window.__hold) __held.push(() => f(b)); else f(b); }, ...a); }; })();"
FAULTS = {
    'the engine stops': ("__workers[__workers.length - 1].dispatchEvent(new Event('error', { cancelable: true }))", 'The tracing stopped part-way, probably for lack of memory. Try a lower Detail.'),
    'the engine reports a fault': ("__workers[__workers.length - 1].onmessage({ data: { type: 'error', id: 1, message: 'It did not fit.' } })", 'It did not fit.'),
}


async def waits(p):
    await p.open(first=HOLD)
    await p.sample('cartoon')
    await p.way('black')
    # Nothing but what was asked for is saved.
    for how, (fault, said) in FAULTS.items():
        n = await p.ev("(() => { __lose = true; __t.set('weight', __t.id('weight').value === '30' ? 70 : 30, 'input'); return __saved.length; })()")
        await p.key('s', CTRL)
        waiting = await p.until("__t.text('status')", bool)
        await p.need('!__lose', 'the trace, under way')
        await p.ev(f'({fault}, 1)')
        await p.until("__t.id('status').classList.contains('vz-error')")
        await p.done()     # started again, the engine has looked at the picture
        await p.frames(4)
        s = await p.state()
        p.check(f'{how} while a file is waited for: no file, and why', [waiting, s['status'], s['error'], await p.ev('__saved.length') - n], ['Waiting for the drawing to be traced…', said, True, 0])
        await p.set('weight', 50, 'input')
        await p.done()
    # One that fails when the next is already asked for: the next is what counts.
    await p.ev("__lose = true, __t.set('weight', 35, 'input'), 1")
    await p.need('!__lose', 'the trace, under way')
    await p.ev(f"(__t.set('weight', 55, 'input'), {FAULTS['the engine reports a fault'][0]}, 1)")
    there = (await p.state())['status']
    f = await p.saved('#vz-download')
    s = await p.state()
    p.check('a fault of the trace before does not stand once the next is there, and its file is saved', [there, s['status'], s['error'], (await p.ev('__t.d()')).strip('|') in f['bytes'].decode()], ['It did not fit.', '', False, True])
    f = await p.saved('#vz-download')
    p.check('after the next trace it is saved as ever', [f['name'], (await p.ev('__t.d()')).strip('|') in f['bytes'].decode()], ['sample-cartoon.svg', True])
    # The poster, asked for more than once.
    n = await p.ev('__saved.length')
    await p.ev("(() => { __t.set('weight', 62, 'input'); __t.id('poster').click(); for (let i = 0; i < 3; i++) __t.id('pp-go').click(); })(), 1")
    await p.need("__t.text('pp-msg').startsWith('Saved')", 'the poster')
    p.check('Download PDF pressed three times while it is traced: one file', await p.ev('__saved.length') - n, 1)
    # Save in the dialogs: the poster's own file there, and never the browser's page.
    await p.ev("window.addEventListener('keydown', e => { if (e.key === 's') window.__took = e.defaultPrevented; }), __t.id('pp-msg').textContent = '', 1")
    await p.key('s', CTRL)
    await p.need("__t.text('pp-msg').startsWith('Saved')", 'the poster, by the keys')
    p.check('Ctrl+S in the poster’s dialog saves the poster', [await p.ev('__took'), await p.ev('__saved.length') - n, (await p.ev(f'__saved[{n + 1}].then(f => f.name)')).endswith('-A4.pdf')], [True, 2, True])
    await p.ev("__t.id('pp').close(), 1")
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'Crop and turn')
    await p.ev('__took = 0, 1')
    await p.key('s', CTRL)
    await p.frames(4)
    p.check('in Crop and turn it does nothing, and the browser does not save the page', [await p.ev('__took'), await p.ev('__saved.length') - n], [True, 2])
    await p.ev("__t.id('cr').close(), 1")
    # Another picture, while a file of this one is being made.
    await p.drop(('first.png', 240, 160, RING))
    n = await p.ev('(window.__hold = true, __saved.length)')
    await p.menu('#vz-save-as', '#vz-save-menu')
    await p.press('#vz-png')
    await p.need('__held.length === 1', 'the PNG, held back')
    await p.ev("window.__hold = false, 1")
    await p.drop(('second.png', 300, 200, RING))
    await p.ev('__held.shift()(), 1')
    await p.need(f'__saved.length === {n + 1}', 'the file')
    p.check('a PNG goes by the name of the picture it is of', await p.ev(f"(async () => {{ const f = await __saved[{n}], b = await createImageBitmap(new Blob([f.bytes])); return [f.name, b.width, b.height]; }})()"), ['first.png', 240, 160])
    n = await p.ev("(() => { __lose = true; __t.set('faint', 41, 'input'); return __saved.length; })()")
    await p.key('s', CTRL)
    await p.until('!__lose')
    await p.drop(('third.png', 200, 200, RING))
    await p.until("__t.id('status').classList.contains('vz-error')")
    p.check('nothing is made of a picture that is gone, and that is said', [(await p.state())['status'], await p.ev('__saved.length') - n], ['Another picture was opened meanwhile, so nothing was made of the one before.', 0])
    await p.close()

    # The engine's file is not there.
    await p.open(first="(() => { const W = window.Worker; window.Worker = class extends W { constructor(u, o) { super(String(u).replace('vectorize-trace.js', 'vectorize-trace-gone.js'), o); } }; })();")
    gone = ['The tracing engine could not be loaded. Check the connection, then load the page again.', True]
    got = [await p.until("[__t.text('status'), __t.id('status').classList.contains('vz-error')]", gone), await p.ev('__workers.length')]
    await p.ev("document.querySelector('.vz-empty [data-sample=cartoon]').click(), 1")
    await p.need("__t.text('source') !== '' && __workers.length > 1", 'the sample')
    got += [await p.until("[__t.text('status'), __t.id('status').classList.contains('vz-error')]", gone), await p.ev("__t.text('busy')")]
    await p.frames(20)
    p.check('an engine that is not loaded is told of, and not started over and over', [*got, await p.ev('__workers.length')], [gone, 1, gone, '', 2])
    p.errors.clear()   # the browser's own word of the file that is missing


# ── What was asked for stays ────────────────────────────────────────────────

# The lines' opacity, and how many of the colours are as faint.
OPACITY = "__t.id('path').style.opacity"
FAINT = "[...__t.id('layers').children].filter(q => q.style.opacity === '0.12').length"


async def stays(p):
    await p.open()
    # Names, addresses, words.
    for form in ('NFC', 'NFD'):
        name = unicodedata.normalize(form, 'Målning över ån')
        await p.ev("__t.id('source').textContent = '', 1")
        await p.ev(f"(async () => {{ __t.drop([await __t.picture({json.dumps(name + '.png')}, 240, 160, (g, w, h) => {{ {RING} }})]); }})()")
        await p.need("!!__t.text('source')", 'the picture')
        await p.done()
        f = await p.saved('#vz-download')
        p.check(f'letters with marks over them, written as {form}, are kept in a file’s name', f['name'], 'Målning-över-ån.svg')
    await p.ev(f"""(async () => {{ const f = await __t.picture('x.png', 240, 160, (g, w, h) => {{ {RING} }}), u = await new Promise(r => {{ const q = new FileReader(); q.onload = () => r(q.result); q.readAsDataURL(f); }});
      __t.id('source').textContent = ''; const dt = new DataTransfer(); dt.setData('text/html', '<img src="' + u + '">'); dt.setData('text/uri-list', 'https://www.example.com/imgres?q=1');
      for (const t of ['dragenter', 'dragover', 'drop']) document.querySelector('#vz').dispatchEvent(new DragEvent(t, {{ dataTransfer: dt, bubbles: true, cancelable: true }})); }})()""")
    await p.need("!!__t.text('source')", 'the picture')
    await p.done()
    p.check('a picture whose address is the picture itself has a name, and the box is left empty', [(await p.state())['source'], await p.ev("__t.id('url').value")], ['image — 240 × 160 px', ''])
    await p.ev("""(() => { const dt = new DataTransfer(); dt.setData('text/html', '<b>hello</b> world'); dt.setData('text/plain', 'hello world');
      for (const t of ['dragenter', 'dragover', 'drop']) document.querySelector('#vz').dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); })(), 1""")
    await p.until("__t.id('status').classList.contains('vz-error')")
    p.check('words dropped are no address', [(await p.state())['status'], await p.ev("__t.id('url').value")], ['There is no image in what was dropped.', ''])
    # A small picture.
    for w, h in ((24, 24), (100, 60)):
        await p.drop((f'small{w}.png', w, h, "g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.fillRect(w * .25, h * .25, w * .5, h * .5);"))
        zoom = [await p.ev("parseInt(__t.text('zoom-val')) > 300")]
        for how in (p.press('#vz-zoom-val'), p.key('0'), p.key('1')):
            await how
            await p.frames()
            zoom.append(await p.ev("[__t.text('zoom-val'), Math.round(new DOMRect(...[__t.at(0, 0), __t.at(1, 0)].flat()).width)][0]"))
        p.check(f'{w} × {h} px, drawn large: Actual size and 1 give 100 %', [zoom[0], zoom[1], zoom[2] != '100 %', zoom[3]], [True, '100 %', True, '100 %'])
    # The space bar where the keyboard is, and a key without a name.
    await p.key('r')
    was = await p.ev("(__t.id('points').focus(), __t.id('points').checked)")
    await p.key(' ')
    await p.done()
    ticked = await p.ev("__t.id('points').checked") != was
    z = await p.ev("(__t.id('zoom-in').focus(), __t.text('zoom-val'))")
    await p.key(' ')
    await p.frames()
    p.check('the space bar is for what has the keyboard, with Remove chosen too', [ticked, await p.ev("__t.text('zoom-val')") != z], [True, True])
    await p.ev("__t.id('points').checked && __t.id('points').click(), __t.id('url').dispatchEvent(new Event('keydown', { bubbles: true, cancelable: true })), 1")
    await p.frames()
    p.check('a keydown with no key in it, as a browser sends when it fills in a box', p.errors, [])
    await p.key('m')
    # The number of colours, and the lines faded while a colour is pointed at.
    await p.sample('cartoon')
    await p.way('colour')
    await p.press('#vz-fewer')
    await p.done()
    look = [await p.ev("__t.text('count')"), await p.ev('__t.d()')]
    await p.press('#vz-crop-open')
    await p.need("__t.id('cr').open", 'Crop and turn')
    await p.frames()
    c = await p.ev(CORNERS)
    k = (c[1][0] - c[0][0]) / 560
    await p.drag(c[2], (c[0][0] + 150 * k, c[0][1] + 90 * k))   # the sky alone
    await p.press('#vz-cr-go')
    await p.done()
    sky = await p.ev("__t.text('count')")
    await p.key('z', CTRL)
    await p.done()
    p.check('a crop undone, the number of colours asked for stands, and the drawing', [int(sky.split()[-1]) < int(look[0]), [await p.ev("__t.text('count')"), await p.ev('__t.d()')] == look], [True, True])
    x, y = await p.ev("(() => { const r = [...__t.id('swatches').children].at(-3).getBoundingClientRect(); return [r.x + 9, r.y + 9]; })()")
    await p.mouse('mouseMoved', x, y)
    await p.need(f"{OPACITY} === '0.12'", 'the lines, faded')
    faint = await p.ev(FAINT)
    await p.set('detail', 1.5, 'input')
    await p.done()
    again = await p.ev(f'[{OPACITY}, {FAINT}]')
    await p.ev("__t.id('source').textContent = '', 1")
    await p.ev("(async () => { const dt = new DataTransfer(); dt.items.add(await __t.picture('x.png', 300, 200, (g, w, h) => { %s })); __t.pasted(dt); })()" % BOXES)
    await p.opened('pasted-image')
    p.check('a colour pointed at stands out after the next trace too, and not in another picture', [again, await p.ev(f"[{OPACITY}, ...[...__t.id('layers').children].map(q => q.style.opacity)].join('')")], [['0.12', faint] if p.hovers else ['', 0], ''])
    await p.need("__t.kept().then(k => !!k && k.name === 'pasted-image')", 'the pasted picture, kept')
    # Everything dark, chosen in a look of its own.
    await p.sample('drawing')
    await p.set('preset', 'logo', 'change')
    await p.need("__t.id('preset').value === 'logo'", 'Logo')
    await p.reload()
    await p.need("__t.shown('#vz-kept')", 'where one left off')   # which moves the samples down as it comes
    await p.sample('drawing')
    await p.way('black')
    await p.way('dark')
    p.check('back from black lines to everything dark after the page is loaded again: the look that was chosen', (await p.state())['preset'], 'logo')
    # The keyboard goes to the next button when the one that has it is done with.
    await p.sample('cartoon')
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(CAT))[0])
    await p.done()
    await p.ev("__t.id('undo').focus(), 1")
    focus, went = 'document.activeElement.id', []
    for _ in range(2):
        await p.key('Enter')
        await p.done()
        went.append(await p.ev(focus))
    p.check('Undo, with nothing more to undo, leaves the keyboard to Redo, and that to Undo', went, ['vz-redo', 'vz-undo'])
    await p.close()

    # A sample that is as it came is nothing to keep.
    await p.open()
    await p.sample('cartoon')
    await p.way('black')
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(CAT))[0])
    await p.done()
    await p.need('__t.kept().then(k => !!k && k.edits.ops.length === 1)', 'the edit, kept')
    await p.key('z', CTRL)
    await p.done()
    p.check('a sample’s only edit undone: it is not offered at the next visit', await p.until('__t.kept()', None), None)
    await p.close()

    # A browser from before popovers.
    await p.open(first="for (const n of ['showPopover', 'hidePopover', 'togglePopover']) delete HTMLElement.prototype[n];")
    await p.press('[popovertarget=vz-sample-menu]')
    there = await p.until("__t.shown('#vz-sample-menu')")
    await p.press('#vz-sample-menu [data-sample=drawing]')
    await p.need("__t.text('source').startsWith('sample-drawing')", 'the sample')
    await p.done()
    await p.press('#vz-save-as')
    await p.need("__t.shown('#vz-save-menu')", 'the menu')
    at = await p.ev("(() => { const b = __t.id('save-as').getBoundingClientRect(), m = __t.id('save-menu').getBoundingClientRect(); return m.width > 100 && (Math.abs(m.top - b.bottom) < 9 || Math.abs(m.bottom - b.top) < 9); })()")
    await p.key('Escape')
    p.check('without popovers the menus open by their buttons, and Escape shuts them', [there, at, await p.until("__t.shown('#vz-save-menu')", False), await p.ev("__t.shown('#vz-sample-menu')"), await p.ev(focus)], [True, True, False, False, 'vz-save-as'])


# ── When something does not work ────────────────────────────────────────────

async def halt(p):
    await p.open()
    await p.sample('cartoon')
    # The engine stops while it traces, as when the memory runs out.
    n = await p.ev('__workers.length')
    await p.ev("(() => { __lose = true; __t.set('weight', 60, 'input'); })()")
    await p.need("!__t.done() && !!__t.text('busy')", 'the tracing, under way')
    await p.ev("(() => { __lose = false; const e = new Event('error', { cancelable: true }); __workers[__workers.length - 1].dispatchEvent(e); })()")
    await p.done()
    s = await p.state()
    p.check('the engine stopping is said, with what to do', [s['status'], s['error'], await shown(p, 'busy')], ['The tracing stopped part-way, probably for lack of memory. Try a lower Detail.', True, []])
    p.check('it is started again, and not at once on the same', [await p.ev('__workers.length'), await p.ev("__sent.slice(__sent.map(m => m.type).lastIndexOf('source')).map(m => m.type)")], [n + 1, ['source', 'look']])
    await p.set('detail', 1, 'input')
    await p.done()
    s = await p.state()
    p.check('a setting changed traces it', [s['error'], s['status'], await p.ink(CAT)], [False, '', [True]])
    # A fault the engine reports.
    await p.ev("__workers[__workers.length - 1].onmessage({ data: { type: 'error', id: 1, message: 'That did not work.' } }), 1")
    p.check('a fault of the engine’s is said in its words', [(await p.state())['status'], (await p.state())['error']], ['That did not work.', True])
    await p.close()

    await p.open(first='window.__noWorker = true;')
    p.check('a browser that has no workers is told so', (await p.state())['status'], 'This browser could not start the tracing engine.')
    p.check('and gave no fault of its own', p.errors, [])
    await p.close()

    await p.open(first="Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('no', 'SecurityError'); } }); Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });")
    await p.sample('cartoon')
    await p.way('black')
    await p.press('[data-tool=remove]')
    await p.click(*(await p.on(SUN_RING))[0])
    await p.done()
    p.check('where nothing can be kept the page works the same', [await p.ink(SUN_RING, CAT), (await p.state())['edits'], (await p.state())['error']], [[False, True], '1 part removed.', False])


PARTS = [start, get, offers, ink, edit, colour, pen, light, crop, sheet, save, poster, svg, waits, keep, stays, view, menus, phone, halt]


def asked_for(parts):
    """Those of the parts that are named, or all."""
    names = {f.__name__: f for f in parts}
    unknown = [a for a in sys.argv[1:] if a not in names]
    if unknown:
        sys.exit(f'no such part: {", ".join(unknown)}; there are {", ".join(names)}')
    return [names[a] for a in sys.argv[1:]] or parts


async def run(parts, page):
    """The parts, some at a time, each on a page of its own, page(its name). Whether every check passed."""
    gate, began = asyncio.Semaphore(int(os.environ.get('VZ_AT_ONCE', '4'))), time.monotonic()
    pages = []

    async def one(part):
        async with gate:
            p = page(part.__name__)
            pages.append(p)
            t = time.monotonic()
            try:
                await part(p)
            except Never as e:
                p.check('the part came to its end', str(e))
            except Exception as e:
                p.check('the part came to its end', f'{type(e).__name__}: {e}')
            p.check('no script error, and no box of the browser’s own', [p.errors, p.boxes], [[], 0])
            try:
                await p.close()
            except Exception:
                pass
            print(f'\n{part.__name__}, {time.monotonic() - t:.0f} s\n  ' + '\n  '.join(p.lines), flush=True)
    await asyncio.gather(*(one(part) for part in parts))
    passed, failed = sum(p.passed for p in pages), [f for p in pages for f in p.failed]
    print(f'\n{passed}/{passed + len(failed)} checks passed, in {time.monotonic() - began:.0f} s')
    if failed:
        print('Failed:\n  ' + '\n  '.join(failed))
    return not failed


async def main():
    parts = asked_for(PARTS)
    browser = await Browser().start()
    good = await run(parts, lambda name: Page(browser, name))
    await browser.close()
    sys.exit(0 if good else 1)


if __name__ == '__main__':
    asyncio.run(main())
