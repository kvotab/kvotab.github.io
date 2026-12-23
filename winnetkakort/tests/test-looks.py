#!/usr/bin/env python3
"""The looks (Utseenden) of winnetkakort.html and flashcards.html, in a browser.

card-looks.css gives both pages twenty looks, from the site's own to space,
candy and an arcade game. This test is what keeps them readable: every look's
colours are measured against each other by WCAG contrast, and so is every text
on every screen of Winnetkakort against what is behind it, so a look that is
fun but hard to read fails. It also checks the picker (each tile a preview in
its own look), that a look is kept per person and set before the first paint,
and that no look breaks the layout on a phone.

Serve the repository and start headless Chrome (the recipe is in README.md).
driver.py has what the browser tests share, and says how they run:

    python3 winnetkakort/tests/test-looks.py             # or some parts by name

With WK_SHOTS=<folder> it saves the picker and a card in every look.
Exit status is 0 when every check passes.
"""
import base64
import json
import struct
import zlib

from driver import ORIGIN, OWN, URL, day, main, rec, store, table

# What must be readable on what, and how well. Text on cards and on the page
# is held to 7:1; everything else to 4.5:1, or 3:1 for lines and rings
# (WCAG 1.4.11). A token with a fallback is written the way the CSS uses it.
PAIRS = [
    ('--text-primary', '--bg-primary', 7), ('--text-primary', '--bg-surface', 7), ('--text-primary', '--wk-paper', 7),
    ('--text-primary', '--wk-paper-back', 7), ('--text-primary', '--bg-secondary', 4.5),
    ('--text-secondary', '--bg-primary', 4.5), ('--text-secondary', '--bg-surface', 4.5), ('--text-secondary', '--wk-paper', 4.5),
    ('--text-muted', '--bg-surface', 4.5), ('--text-muted', '--wk-paper', 4.5),
    ('--text-primary', '--wk-green', 4.5), ('--text-primary', '--wk-blue', 4.5), ('--text-primary', '--wk-yellow', 4.5),
    ('--text-primary', '--wk-red', 4.5), ('--text-primary', '--wk-purple', 4.5), ('--text-primary', '--wk-teal', 4.5),
    ('--text-primary', '--wk-accent', 4.5),
    ('--wk-on-accent, #ffffff', '--accent-fill', 4.5), ('--wk-on-accent, #ffffff', '--accent-fill-hover', 4.5),
    ('--wk-on-kan', '--wk-kan', 4.5), ('--wk-on-ova, #ffffff', '--wk-ova', 4.5),
    ('--text-primary', '--wk-kan-soft', 4.5), ('--text-primary', '--wk-ova-soft', 4.5),
    ('--wk-on-nara, var(--text-primary)', '--wk-nara', 4.5), ('--text-primary', '--wk-none', 4.5),
    ('--accent-text', '--bg-primary', 4.5), ('--accent-text', '--bg-surface', 4.5), ('--accent-text', '--wk-paper-back', 4.5), ('--accent-text', '--wk-paper', 4.5),
    ('--wk-kan', '--bg-primary', 4.5), ('--wk-kan', '--wk-paper-back', 4.5),
    ('--link-color', '--bg-surface', 4.5),
    ('--accent-line', '--bg-surface', 3), ('--accent-line', '--bg-primary', 3), ('--input-border', '--input-bg', 3),
    ('--look-tick, #ffffff', '--check-fill, var(--color-kvot-accent)', 3), ('--check-fill, var(--color-kvot-accent)', '--bg-surface', 3),
]

CONTRAST = """
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true }), known = new Map();
  const rgba = css => {
    if (!known.has(css)) { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = css; g.fillRect(0, 0, 1, 1); known.set(css, [...g.getImageData(0, 0, 1, 1).data]); }
    return known.get(css);
  };
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, gg, b]) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };"""

AUDIT = """(pairs => {""" + CONTRAST + """
  const probe = document.createElement('span');
  document.querySelector('.wk-tile, .wk-group, main').appendChild(probe);
  const color = name => { if (name.startsWith('#')) return rgba(name); probe.style.color = 'var(' + name + ')'; return rgba(getComputedStyle(probe).color); };
  const fails = [];
  for (const [fg, bg, min] of pairs) {
    const r = ratio(color(fg), color(bg));
    if (r < min) fails.push(fg.split(',')[0] + ' on ' + bg.split(',')[0] + ': ' + r.toFixed(2) + ' < ' + min);
  }
  probe.remove();
  return fails;
})(%s)"""

# Every text on the screen, and what is typed, against the first solid colour
# behind it: 4.5:1, or 3:1 where it is large (WCAG 1.4.3). Left out: a button
# that is switched off, the side of the card turned away, and the tiles of the
# picker, which are each in a look of its own. On paper a browser leaves out the
# backgrounds, all but those that are to be printed exactly: so does "bare".
SCAN = """((looks, bare) => {""" + CONTRAST + """
  const html = document.documentElement, was = html.dataset.look, theme = html.getAttribute('data-theme'), fails = [];
  let texts = 0;
  const scan = look => {
    const box = document.querySelector('dialog[open]') || document.querySelector('.wk-scroll');
    const measure = (e, text) => {
      if (e.closest(':disabled, [aria-hidden=true], option, .wk-look') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;  // there for a screen reader only
      let under = [255, 255, 255], alpha = 1;
      const veils = [];
      for (let b = e; b; b = b.parentElement) {
        const v = getComputedStyle(b), c = bare && v.webkitPrintColorAdjust !== 'exact' ? [0, 0, 0, 0] : rgba(v.backgroundColor);
        if (c[3] === 255) { under = c; break; }
        if (c[3]) veils.unshift(c);
        alpha *= +v.opacity;
      }
      const mix = (top, a, low) => top.slice(0, 3).map((x, i) => x * a + low[i] * (1 - a));
      for (const c of veils) under = mix(c, c[3] / 255, under);
      const ink = rgba(e.closest('svg') ? s.fill : s.color), size = parseFloat(s.fontSize);
      const got = ratio(mix(ink, alpha * ink[3] / 255, under), under), min = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5;
      texts++;
      if (got < min) fails.push(`${look}: ${e.id || e.getAttribute('class') || e.tagName} “${text.trim().slice(0, 24)}” ${got.toFixed(2)}`);
    };
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), seen = new Set();
    while (walk.nextNode()) {
      const e = walk.currentNode.parentElement;
      if (seen.has(e) || !/[\\p{L}\\p{N}✓★⌫+−·×:]/u.test(walk.currentNode.data)) continue;
      seen.add(e);
      measure(e, walk.currentNode.data);
    }
    for (const e of box.querySelectorAll('input[type=text], input:not([type]), textarea, select')) measure(e, e.value || e.tagName);
  };
  const still = document.createElement('style');  // a colour on its way to the next look's is neither
  still.textContent = '*, *::before, *::after { transition: none !important; }';
  document.head.append(still);
  for (const look of looks) { html.dataset.look = look; scan(look); }
  html.dataset.look = 'kvot';
  html.setAttribute('data-theme', 'dark');
  scan('kvot, dark');
  html.setAttribute('data-theme', theme);
  html.dataset.look = was;
  still.remove();
  return [texts, [...new Set(fails)].slice(0, 12)];
})(CARD_LOOKS.ids, %s)"""

# When data-look is set: a look put on after the body has begun is seen changing.
WATCH = """
  window.__lookAt = null;
  new MutationObserver((m, o) => {
    if (document.documentElement && document.documentElement.dataset.look) {
      window.__lookAt = document.body ? 'after the body' : 'in the head'; o.disconnect();
    }
  }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-look'] });"""

GLOSOR = f'{ORIGIN}/flashcards.html'
GLOSOR_READY = "typeof FC !== 'undefined' && !!document.querySelector('.wk-look') && !!document.querySelector('.wk-tile')"


def first_pixel(png):
    """The first pixel of a PNG as (r, g, b), which is all a 1 x 1 screenshot
    has. Every PNG filter leaves the first pixel of the first row as it is."""
    pos, idat = 8, b''
    while pos < len(png):
        n, kind = struct.unpack('>I4s', png[pos:pos + 8])
        if kind == b'IDAT':
            idat += png[pos + 8:pos + 8 + n]
        pos += 12 + n
    return tuple(zlib.decompress(idat)[1:4])


async def pixel(page, x, y):
    """The colour on the screen at (x, y), as the page is painted."""
    r = await page.call('Page.captureScreenshot', {'format': 'png', 'clip': {'x': x, 'y': y, 'width': 1, 'height': 1, 'scale': 1}})
    return first_pixel(base64.b64decode(r['data']))


async def looks_of(page):
    return await page.js('CARD_LOOKS.LOOKS')


# ── The colours ─────────────────────────────────────────────────────────────

async def colours(page):
    await page.load(1300, 850)
    looks = await looks_of(page)
    ids = [l['id'] for l in looks]
    page.check('twenty looks, six calm and fourteen fun, every id unique',
               [len(ids), sum(l['group'] == 'lugn' for l in looks), len(set(ids))], [20, 6, 20])
    for theme in ('light', 'dark'):
        await page.ev(f"document.documentElement.setAttribute('data-theme', '{theme}'); document.documentElement.dataset.look = 'kvot'")
        page.check(f'Kvot, the site’s own look, {theme}: every pair readable', await page.js(AUDIT % json.dumps(PAIRS)), [])
    await page.ev("document.documentElement.setAttribute('data-theme', 'light')")
    for look in ids[1:]:
        await page.ev(f"document.documentElement.dataset.look = '{look}'")
        page.check(f'{look}: every pair readable', await page.js(AUDIT % json.dumps(PAIRS)), [])
    await page.ev("document.documentElement.setAttribute('data-theme', 'dark')")
    await page.ev("document.documentElement.dataset.look = 'godis'")
    page.check('a look is the same whatever the site’s own dark mode says', await page.js(AUDIT % json.dumps(PAIRS)), [])
    page.check('and sets its own light or dark for the browser’s controls',
               await page.ev("getComputedStyle(document.documentElement).colorScheme"), 'light')
    await page.ev("document.documentElement.setAttribute('data-theme', 'light')")

    # What each look is.
    motifs = await page.js("""CARD_LOOKS.ids.map(id => {
      document.documentElement.dataset.look = id;
      const v = getComputedStyle(document.body).getPropertyValue('--wk-motif').trim();
      return [id, v ? JSON.parse(v) : ''];
    })""")
    page.check('each look’s motif in the CSS is the one in the picker', [m for m, l in zip(motifs, looks) if m[1] != l['motif']], [])
    shapes = await page.js("""Object.fromEntries(['kvot', 'rymden', 'godis', 'pixel', 'robot'].map(id => {
      document.documentElement.dataset.look = id;
      return [id, getComputedStyle(document.querySelector('.wk-face')).clipPath.split('(')[0]];
    }))""")
    page.check('cards: cut corners for Kvot and the robot, round for space and candy, square for the arcade',
               shapes, {'kvot': 'polygon', 'rymden': 'inset', 'godis': 'inset', 'pixel': 'inset', 'robot': 'polygon'})
    fonts = await page.js("""Object.fromEntries(['kvot', 'hjalte', 'pixel'].map(id => {
      document.documentElement.dataset.look = id;
      return [id, getComputedStyle(document.querySelector('.wk-paper')).fontFamily.split(',')[0].replace(/"/g, '')];
    }))""")
    page.check('each look its own card font: the site’s IBM Plex Sans, Comic Sans, monospace', fonts, {'kvot': 'IBM Plex Sans', 'hjalte': 'Comic Sans MS', 'pixel': 'ui-monospace'})
    await page.no_errors()


# ── The picker ──────────────────────────────────────────────────────────────

async def picker(page):
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': WATCH})
    await page.load(1300, 850)
    await page.ev("document.getElementById('wk-settings').open = true")
    tiles = await page.js("[...document.querySelectorAll('#wk-looks .wk-look')].map(t => [t.dataset.look, t.getAttribute('aria-pressed')])")
    page.check('the picker: every look, the standard one chosen', [len(tiles), [t for t in tiles if t[1] == 'true']], [20, [['kvot', 'true']]])
    page.check('two groups, calm first', await page.ev("[...document.querySelectorAll('#wk-looks .wk-looks-head')].map(h => h.textContent).join(' | ')"),
               'Lugna och tydliga | Roliga')
    page.check('it is the last of the settings', await page.ev("[...document.querySelectorAll('#wk-settings fieldset')].pop().querySelector('legend').textContent"), 'Utseende')
    await page.shot('picker.png')
    await page.ev("document.querySelector('#wk-looks [data-look=rymden]').focus(); document.querySelector('#wk-looks [data-look=rymden]').click()")
    page.check('choosing a tile puts the page in the look, marks the tile and keeps the focus on it',
               await page.js("[document.documentElement.dataset.look, document.querySelector('#wk-looks [data-look=rymden]').getAttribute('aria-pressed'), document.activeElement.dataset.look]"),
               ['rymden', 'true', 'rymden'])
    page.check('and says so in the settings line', await page.ev("document.getElementById('wk-settings-sum').textContent.endsWith('Rymden 🚀')"))
    page.check('kept with the person', await page.ev("WK.inspect().store.profiles.p1.look"), 'rymden')
    scenes = await page.js("""Object.fromEntries(['kvot', 'godis', 'rymden'].map(id =>
      [id, getComputedStyle(document.querySelector('#wk-looks [data-look=' + id + '] .wk-look-scene')).backgroundColor]))""")
    page.check('each tile shows its own look, the standard one too, while the page is in space',
               scenes, {'kvot': 'rgb(255, 255, 255)', 'godis': 'rgb(255, 240, 246)', 'rymden': 'rgb(11, 16, 51)'})
    await page.shot('home-rymden.png')
    # The window-sized layers of a background are drawn at all: the pinned
    # body leaves <html> no height, and they came out zero pixels high while
    # the body's background was drawn by <html>. Rymden's planet is in the
    # margin, a little right of the page (1300 / 2 + 590 = 1240).
    await page.rest()
    near = lambda got, want: all(abs(a - b) <= 8 for a, b in zip(got, want))
    page.check('the planet of Rymden is drawn, in the margin beside the page', near(await pixel(page, 1240, 150), (0xff, 0x9f, 0x43)))

    # Printed, the cards are ink on white paper, whatever the look - and
    # test-ui.py prints its PDF with the backgrounds, as a browser may.
    await page.ev("window.print = () => {}")
    await page.choose('t7')
    await page.ev("document.getElementById('wk-print-btn').click(); document.getElementById('wk-print-go').click()")
    await page.media(media='print')
    page.check('printed: white paper, black ink and the light pile colours, in space too',
               await page.js("""[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor,
                                 getComputedStyle(document.body).backgroundImage, getComputedStyle(document.documentElement).colorScheme,
                                 getComputedStyle(document.querySelector('#wk-print .wk-pc')).color,
                                 getComputedStyle(document.querySelector('#wk-print .wk-pc-band')).backgroundColor]"""),
               ['rgb(255, 255, 255)', 'rgb(255, 255, 255)', 'none', 'light', 'rgb(0, 0, 0)', 'rgb(241, 196, 182)'])
    # The corner to cut off, 6 mm each way: on the band, the darkest of four
    # pixels across the middle of its line, at the left and at the right.
    corners = []
    for _ in ('front', 'back'):
        left, top, right = await page.js("(r => [r.left, r.top, r.right])(document.querySelector('#wk-print .wk-pc').getBoundingClientRect())")
        corners.append([min([(await pixel(page, x + i, top + 12))[0] for i in range(4)]) < 215 for x in (left + 11, right - 15)])
        await page.ev("document.querySelector('#wk-print .wk-sheet').remove()")
    page.check('a line says which corner to cut off: the left one on a front, and so the right one on its back', corners, [[True, False], [False, True]])
    await page.ev("document.getElementById('wk-print-btn').click(); document.querySelector('input[name=paper][value=blad]').click(); document.getElementById('wk-print-go').click()")
    page.check('and the page of problems', await page.js("[getComputedStyle(document.querySelector('#wk-print .wk-ws')).color, getComputedStyle(document.querySelector('#wk-print .wk-ws')).fontFamily.split(',')[0].replace(/\"/g, '')]"), ['rgb(0, 0, 0)', 'IBM Plex Sans'])
    await page.media()

    await page.reload()
    page.check('after a reload the look is set in the head, before the body - no flash of the standard look',
               await page.js("[document.documentElement.dataset.look, window.__lookAt]"), ['rymden', 'in the head'])
    await page.ev("document.getElementById('wk-newperson-btn').click()")
    await page.ev("document.getElementById('wk-newwho').value = 'Kim'; document.querySelector('[data-on-click=\"wk:addPerson\"]').click()")
    page.check('a new person starts in the standard look', await page.ev("document.documentElement.dataset.look"), 'kvot')
    await page.ev("(s => { s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('wk-who'))")
    page.check('and switching back brings the first person’s look', await page.ev("document.documentElement.dataset.look"), 'rymden')
    await page.load(1300, 850, storage=store(look='nonsense'))
    page.check('a look that does not exist falls back to the standard one', await page.js("[document.documentElement.dataset.look, getComputedStyle(document.body).backgroundColor]"),
               ['kvot', 'rgb(255, 255, 255)'])
    await page.no_errors()


# ── Every text, on every screen, in every look ──────────────────────────────

async def readable(page, screen, least, bare=False):
    texts, bad = await page.js(SCAN % json.dumps(bare))
    page.check(f'{screen}: every text readable in every look', [texts >= least * 21, bad], [True, []])


async def printed(page, screen, least):
    """The same on paper, by the browser's own command: with the backgrounds, and without them as it is unless one asks."""
    await page.media(media='print')
    await readable(page, f'{screen}, printed with its backgrounds', least)
    await readable(page, f'{screen}, printed without them', least, bare=True)
    await page.media()


async def home_texts(page):
    await page.load(1300, 850)
    await page.ev("for (const d of document.querySelectorAll('details')) d.open = true")
    await readable(page, 'a first visit, with the settings and Om Winnetkakort open', 300)
    facts = {**table(2), **table(10, ago=3), 'mul:3:4': rec('ova', 1), 'mul:5:4': rec('nara', 1)}
    days = {day(-i): {'n': n, 'k': n, 't': 9000} for i, n in enumerate((12, 3, 25, 0, 11, 40)) if n}
    left = {'d': day(), 'kind': 'hog', 'ids': ['t4'], 'mode': 'skriv', 'news': 0, 'done': [['mul:3:4', 'c', 0, 900, '999', 0]], 'left': ['mul:2:4', 'mul:5:4']}
    code = await page.ev(f"WK_OWN.encode({json.dumps(OWN[0])})")
    await page.load(1300, 850, storage=store(own=OWN[1:], facts=facts, days=days, last='t4', best={'t2': 21400}, minute={'t2': 22}, round=left), address=f'{URL}#hog={code}')
    await page.choose('t2', 't4', 'e2')
    await page.ev("document.querySelector('.wk-cell[data-key=\"mul:3:4\"]').click(); document.getElementById('wk-newperson-btn').click()")
    shown = "['wk-offer', 'wk-goon', 'wk-today', 'wk-newperson'].filter(id => !document.getElementById(id).getClientRects().length)"
    page.check('all there can be on the first view is there', await page.js(shown), [])
    await readable(page, 'a day begun, a round left, a pile offered and piles of one’s own', 300)
    await printed(page, 'the same', 300)
    await page.ev("document.getElementById('wk-tab-dagar').click()")
    await readable(page, 'the calendar', 200)
    await printed(page, 'the same', 200)
    await page.no_errors()


async def box_texts(page):
    await page.load(1300, 850, storage=store(own=OWN, facts=table(2), last='t2'))
    await page.click('#wk-newpile')
    await page.ev("document.querySelector('.wk-ed-how').open = true")
    await page.click('#wk-ed-text')
    await page.paste('7 · 8\n7 x\n25 % av 80\nTre äpplen och två till? = 5')
    await page.key('Escape')
    await page.need("!document.getElementById('wk-ed-leave').hidden")
    await readable(page, 'the box where a pile is written, with cards, a line not understood and the warning', 15)
    await page.click('#wk-editor .wk-btn-quiet')
    await page.choose('t2')
    await page.click('#wk-print-btn')
    await readable(page, 'the box to print from', 8)
    await page.key('Escape')
    await page.ev("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')) } })")
    await page.click('[data-set=e1][data-on-click="wk:sharePile"]')
    await page.need("document.getElementById('wk-linkbox').open")
    await readable(page, 'the box with a link', 3)
    await page.no_errors()


async def practice_texts(page):
    for width, height, name in ((1300, 850, 'a desktop'), (390, 664, 'a phone')):
        await page.load(width, height, mobile=width < 700)
        await page.start('t8')
        await page.act('wk:hint')
        await page.type('5')
        await readable(page, f'{name}, a card with its tip', 10)
        await page.key('Backspace')
        await page.key('Enter')
        await page.rest()
        await readable(page, f'{name}, an answer that is none', 8)
        await page.act('wk:quit')
        await page.start('t8')
        await page.play_card('999', advance=False)
        await page.rest()
        await readable(page, f'{name}, a card missed', 10)
        await page.key('Escape')
        await readable(page, f'{name}, paused', 5)
        await page.key('Escape')
        await page.turned()
        await page.key('Enter')
        await page.phase('answer')
        await page.play_card()
        await page.play_round()
        await readable(page, f'{name}, after a round', 8)
        await printed(page, 'the same', 8)
        await page.act('wk:home')
        await page.setting('mode', 'vand')
        await page.start('t8')
        await page.key(' ')
        await page.phase('judge')
        await page.rest()
        await readable(page, f'{name}, Vänd kortet, turned', 8)
    await page.no_errors()


# ── Phones ──────────────────────────────────────────────────────────────────

FITS = """(() => {
  const s = document.getElementById('wk-scroll'), pad = document.getElementById('wk-numpad').getBoundingClientRect(), next = document.getElementById('wk-next');
  const d = document.getElementById('wk-deck').getBoundingClientRect(), theme = document.querySelector('.wk-top-end > .theme-toggle');
  const bar = document.querySelector('#wk-practice .wk-bar'), last = [...bar.children].filter(e => e.getClientRects().length).pop();
  return { over: s.scrollHeight - s.clientHeight, side: s.scrollWidth - s.clientWidth, low: Math.max(pad.bottom, next ? next.getBoundingClientRect().bottom : 0) <= innerHeight,
           deck: [d.left, d.top, d.width].map(Math.round), astray: Math.abs(bar.getBoundingClientRect().right - last.getBoundingClientRect().right) > 2,
           toggle: getComputedStyle(theme).display !== 'none' };
})()"""


async def in_every_look(page, width, height):
    """A look brings wider fonts, thicker lines and other corners, so each is
    tried where the room is least: the heights a page really gets on a phone,
    once the browser's bars have taken their share (as in test-ui.py)."""
    await page.load(width, height, mobile=True)
    broken = []
    for look in [l['id'] for l in await looks_of(page)]:
        # A look is chosen as a child chooses it: the page puts the person's
        # own look back whenever it redraws, so setting data-look would not last.
        await page.ev(f"document.querySelector('#wk-looks [data-look={look}]').click()")
        await page.start('t7')
        ask = await page.js(FITS)
        if width == 390:
            await page.shot(f'phone-{look}.png')
        await page.play_card('999', advance=False)
        await page.rest()
        miss = await page.js(FITS)
        if width == 390:
            await page.shot(f'phone-{look}-miss.png')
        for when, geo in (('a card', ask), ('a miss', miss)):
            if geo['over'] or geo['side'] or geo['astray'] or not geo['low'] or geo['toggle'] != (look == 'kvot') or geo['deck'] != ask['deck']:
                broken.append([look, when, geo])
        await page.act('wk:quit')
    page.check(f'{width} × {height}, in every look: nothing to scroll, the key pad and Nästa kort in sight, the card where it was after a miss, the clock and the buttons at the right of the bar, and the theme switch only in Kvot', broken, [])
    await page.no_errors()


async def phone(page):
    await in_every_look(page, 390, 664)


async def small_phone(page):
    await in_every_look(page, 375, 548)


async def phone_on_its_side(page):
    await in_every_look(page, 667, 325)


# ── Glosor ──────────────────────────────────────────────────────────────────

async def glosor(page):
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': WATCH})
    await page.load(1300, 850, address=GLOSOR, ready=GLOSOR_READY)
    page.check('Glosor: the same picker, every look', await page.ev("document.querySelectorAll('#fc-looks .wk-look').length"), 20)
    await page.ev("document.getElementById('fc-settings').open = true; document.querySelector('#fc-looks [data-look=dino]').click()")
    page.check('choosing a look there puts the page in it, and keeps it with the person',
               await page.js("[document.documentElement.dataset.look, FC.inspect().store.profiles.p1.settings.look, document.getElementById('fc-settings-sum').textContent.endsWith('Dinosaurier 🦖')]"),
               ['dino', 'dino', True])
    page.check('Glosor in that look: readable too', await page.js(AUDIT % json.dumps(PAIRS)), [])
    await page.reload(ready=GLOSOR_READY)
    page.check('Glosor after a reload: set in the head', await page.js("[document.documentElement.dataset.look, window.__lookAt]"), ['dino', 'in the head'])
    await page.shot('glosor-dino.png')
    for look in ('hjalte', 'rymden', 'godis', 'pixel', 'tavla', 'havet'):
        await glosor_round(page, look, 'skriv', 'husdjur', 'es')
        await page.shot(f'glosor-{look}.png')
    await page.no_errors()


async def glosor_round(page, look, mode, pile, lang):
    await page.ev("(b => b && b.click())(document.querySelector('[data-on-click=\"fc:quit\"]:not([hidden])'))")
    await page.ev(f"document.querySelector('#fc-looks [data-look={look}]').click()")
    await page.ev(f"document.querySelector('.fc-lang [data-lang={lang}]').click()")
    await page.ev(f"document.getElementById('fc-settings').open = true; document.querySelector('#fc-settings input[name=mode][value={mode}]').click()")
    await page.ev(f"document.querySelector('[data-on-click=\"fc:clear\"]').click(); document.querySelector('[data-set={pile}]').click(); document.getElementById('fc-start').click()")
    await page.need("(r => r && r.phase)(FC.inspect().round)", 'answer')
    await page.rest()


async def glosor_in_every_look(page, width, height, rounds):
    """Glosor on the smallest phone. Spanish typed is the tallest card, with its
    row of letters; four to choose among is the other way of answering."""
    await page.load(width, height, mobile=True, address=GLOSOR, ready=GLOSOR_READY)
    broken = []
    for look in [l['id'] for l in await looks_of(page)]:
        for mode, pile, lang in rounds:
            await glosor_round(page, look, mode, pile, lang)
            fit = await page.js("""(() => {
              const s = document.getElementById('fc-scroll'), d = document.getElementById('fc-deck').getBoundingClientRect();
              const bottoms = ['fc-actions', 'fc-choices', 'fc-accents', 'fc-input'].map(id => document.getElementById(id))
                .filter(e => e && e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().bottom));
              return { vh: innerHeight, deckH: Math.round(d.height), deckBottom: Math.round(d.bottom), lowest: Math.max(0, ...bottoms),
                       scroll: s.scrollHeight - s.clientHeight, sideways: s.scrollWidth - s.clientWidth, ratio: Math.round(d.width / d.height * 100) / 100 };
            })()""")
            # a card's shape: three by two, or a little higher or lower where that is what there is room for
            if [fit['lowest'] <= fit['vh'], fit['deckBottom'] <= fit['vh'], fit['scroll'], fit['sideways'], 1.2 <= fit['ratio'] <= 1.7, fit['deckH'] >= 100] != [True, True, 0, 0, True, True]:
                broken.append([look, mode, lang, fit])
            if mode == 'skriv' and width == 375:
                await page.shot(f'glosor-se-{look}.png')
    page.check(f'Glosor at {width} × {height}, in every look: the card and what answers it fit, nothing to scroll', broken, [])
    await page.no_errors()


async def glosor_phone(page):
    await glosor_in_every_look(page, 375, 548, (('skriv', 'frukt', 'es'), ('valj', 'mat', 'en')))


async def glosor_on_its_side(page):
    await glosor_in_every_look(page, 667, 325, (('skriv', 'frukt', 'es'),))


if __name__ == '__main__':
    main([colours, picker, home_texts, box_texts, practice_texts, phone, small_phone, phone_on_its_side, glosor, glosor_phone, glosor_on_its_side])
