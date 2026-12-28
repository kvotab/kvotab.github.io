#!/usr/bin/env python3
"""rtm.html, a chart as a picture for a report, in a real browser: SVG, PNG and Copy the picture in a tab's Export menu, the
camera on the chart, and the window Figure…, where its size and the rest are chosen. test-figure.js proves the rules; this
proves what is handed over: read again part by part, its size as it says it, its words whole and clear of each other.

Nothing is saved or copied: what the page hands to the browser's save box and to the clipboard is kept by stand-ins.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-figure.py [part ...] [--together N]
"""
import json
import re

from rtm_parts import A, check, ex, main, shot

A.KEYS.update({'ArrowDown': (40, 'ArrowDown', None)})

# Two that make a third, with names that are formulas; and a chain, for a legend of many.
SALT = ('## Calcium and carbonate\n\n<SETTINGS>\nMODE = batch\nTEND = 10\nTIME_UNIT = second\n\n<SPECIES>\nCa+2 1\nCO3-2 0.5\nCaCO3 0\n\n'
        '<REACTIONS>\nCa+2 + CO3-2 => CaCO3, k = 1\n')
CHAIN = ('## A chain of twelve\n\n<SETTINGS>\nMODE = batch\nTEND = 10\nTIME_UNIT = second\n\n<SPECIES>\nA_first 1\n'
         + ''.join(f'{c}_species 0\n' for c in 'BCDEFGHIJKL') + '\n<REACTIONS>\nA_first => B_species, k = 1\n'
         + ''.join(f'{a}_species => {b}_species, k = 1\n' for a, b in zip('BCDEFGHIJK', 'CDEFGHIJKL')))

# A picture handed to the clipboard, kept: its kind, and whether it came while the press was still being answered.
CLIP = """(() => {
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  window.__copied = [];
  if (C) C.write = async function (items) {
    const live = navigator.userActivation ? navigator.userActivation.isActive : null;
    if (window.__clip.refuse) throw new DOMException('Write permission denied.', 'NotAllowedError');
    window.__copied.push({ types: items[0].types, live, blob: await items[0].getType('image/png') });
  };
})();"""

# An SVG file as a browser reads it: its size as it is written, every text of it with its place, size and colour, the colours
# of its curves; the pairs of texts that lie over each other, and those that reach past its edges or their legend's.
READ = """(async (blob) => {
  const text = await blob.text();
  const box = document.createElement('div');
  box.style.cssText = 'position: absolute; left: 0; top: 0; z-index: -1; opacity: 0;';
  box.innerHTML = text;
  document.body.append(box);
  const svg = box.querySelector('svg');
  const size = [svg.getAttribute('width'), svg.getAttribute('height')];
  const [, , w, h] = svg.getAttribute('viewBox').split(/[ ,]+/).map(Number);
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  const at = svg.getBoundingClientRect();
  const frame = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - at.left, r: r.right - at.left, t: r.top - at.top, b: r.bottom - at.top }; };
  const words = [...svg.querySelectorAll('text')].map((el) => { const s = getComputedStyle(el); const lines = [...el.querySelectorAll('tspan.line')]; return { text: lines.length ? lines.map((l) => l.textContent).join(' ') : el.textContent, size: parseFloat(s.fontSize), ink: s.fill, face: s.fontFamily, legend: !!el.closest('.legend'), below: !!el.closest('.xtick'), ...frame(el) }; })
    .filter((t) => t.text.trim() && t.r > t.l);
  const over = [];
  for (let i = 0; i < words.length; i++) for (let k = i + 1; k < words.length; k++) {
    const [a, b] = [words[i], words[k]];
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.35 * Math.min(a.size, b.size)) over.push([a.text, b.text]);
  }
  const past = words.filter((t) => t.l < -0.6 || t.t < -0.6 || t.r > w + 0.6 || t.b > h + 0.6).map((t) => t.text);
  const held = svg.querySelector('.legend .bg');
  const cut = held ? words.filter((t) => { const f = frame(held); return t.legend && (t.b > f.b + 1 || t.r > f.r + 1); }).map((t) => t.text) : [];
  const lines = [...svg.querySelectorAll('.scatterlayer path.js-line')].map((p) => getComputedStyle(p).stroke);
  const ground = svg.querySelector('rect') ? getComputedStyle(svg.querySelector('rect')).fill : '';
  box.remove();
  return { size, w, h, words, over, past, cut, lines, ground, head: text.slice(0, 200) };
})"""
# A PNG file: how many dots, how many to a metre as it says itself, and the colours at its corners.
DOTS = """(async (blob) => {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  let perMetre = null;
  for (let at = 8; at < b.length;) {
    const n = v.getUint32(at);
    if (String.fromCharCode(...b.subarray(at + 4, at + 8)) === 'pHYs') perMetre = [v.getUint32(at + 8), v.getUint32(at + 12), b[at + 16]];
    at += 12 + n;
  }
  const img = await createImageBitmap(new Blob([b], { type: 'image/png' }));
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const dot = (x, y) => [...g.getImageData(x, y, 1, 1).data];
  const all = g.getImageData(0, 0, img.width, img.height).data;
  let dark = 0;
  for (let i = 0; i < all.length; i += 4) if (all[i] + all[i + 1] + all[i + 2] < 300) dark += 1;
  return { type: blob.type, w: img.width, h: img.height, perMetre, corners: [dot(0, 0), dot(img.width - 1, 0), dot(0, img.height - 1), dot(img.width - 1, img.height - 1)], drawn: dark > 500 };
})"""
SAID = "document.getElementById('rtmStatus').textContent"
IN_WINDOW = "document.getElementById('rtmFigureSaid').textContent"
OFF = "['rtmFigureCopy', 'rtmFigureSvg', 'rtmFigurePng'].map((id) => document.getElementById(id).disabled)"
OPEN = "document.getElementById('rtmFigure').open"
# The picture in the window: how large it is shown, in px, once it has come.
SHOWN = "(() => { const i = document.getElementById('rtmFigurePicture'); return i.complete && i.naturalWidth ? [i.naturalWidth, i.naturalHeight] : null; })()"
# The letters of a colour, #rrggbb, as a browser says it.
RGB = lambda c: 'rgb(%d, %d, %d)' % tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.frames(page, 2)


async def fresh(page, text, *ticked):
    await tab(page, 'model')
    await A.set_text(page, text)
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    if ticked:
        await ex(page, "document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click();")
        for name in ticked:
            await ex(page, "document.querySelector(`#rtmSeries input[value=\"${CSS.escape(%s)}\"]`).click();" % json.dumps(name))
        await A.frames(page, 2)


async def choose(page, pane, as_):
    """A format in a tab's Export menu, by two presses."""
    item = f'.rtm-menu-item[data-pane="{pane}"]' + (f'[data-as="{as_}"]' if as_ != 'figure' else '[data-on-click="rtm:figure"]')
    menu = await page.ev(f"document.querySelector('{item}').closest('.rtm-menu').id")
    await A.press(page, f'[popovertarget="{menu}"]')
    await A.until(page, f"document.getElementById('{menu}').matches(':popover-open')")
    await A.press(page, item)


async def saved(page, act):
    """What `act` hands to the save box: its name, and the file, as window.__file."""
    before = await page.ev('window.__saved.length')
    await act()
    await A.until(page, f'window.__saved.length > {before}')
    return await page.ev('(() => { const f = window.__saved[window.__saved.length - 1]; window.__file = f.blob; return f.name; })()')


async def svg_of(page):
    return await ex(page, f'return await ({READ})(window.__file);')


async def png_of(page):
    return await ex(page, f'return await ({DOTS})(window.__file);')


async def inks(page, theme):
    return await page.ev(f"RtmLook.COLOURS['{theme}']")


async def part_saved(page):
    """From a dark page: light on white, 16 cm wide, 9 pt, and the tab as it was."""
    await fresh(page, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
    before = await page.ev("JSON.stringify([document.getElementById('rtmChartTime').data, document.getElementById('rtmChartTime').layout])")
    name = await saved(page, lambda: choose(page, 'time', 'svg'))
    svg = await svg_of(page)
    check('SVG is the chart of its tab', name.endswith('_time.svg'), True)
    check('  16 cm wide, and as high as it needs', [svg['size'][0], 80 < float(svg['size'][1][:-2]) < 120], ['160mm', True])
    check('  its type 9 points, 12 px, in a face that every computer has', [sorted({round(t['size']) for t in svg['words']}), {t['face'].split(',')[0] for t in svg['words']}], [[12], {'Arial'}])
    light = await inks(page, 'light')
    check('  on white, its curves in the light theme\'s colours', [svg['ground'], [light.index(c) for c in map(lambda s: '#%02x%02x%02x' % tuple(map(int, re.findall(r'\d+', s)[:3])), svg['lines'])]], ['rgb(255, 255, 255)', [0, 1, 2]])
    check('  and its words dark', max(sum(map(int, re.findall(r'\d+', t['ink'])[:3])) for t in svg['words']) < 380, True)
    check('  with the formulas as print has them, and the axes\' titles with their units', [[t['text'].replace('\u200b', '').strip() for t in svg['words'] if t['legend']], [w for w in ('time (s)', 'concentration (mol/kgw)') if any(w == t['text'] for t in svg['words'])]],
          [['Ca2+', 'CO32−', 'CaCO3'], ['time (s)']])
    check('  each word whole and clear of the others', [svg['over'], svg['past'], svg['cut']], [[], [], []])
    said = await A.settle(page, SAID + ".startsWith('Saved')", True)
    check('  and it is said', [said, name in await page.ev(SAID)], [True, True])
    name = await saved(page, lambda: choose(page, 'time', 'png'))
    png = await png_of(page)
    check('PNG is the same, at 300 dots to an inch', [name.endswith('_time.png'), png['type'], png['w'], png['perMetre']], [True, 'image/png', 1890, [11811, 11811, 1]])
    check('  as high as the SVG is', abs(png['h'] / 11811 * 1000 - float(svg['size'][1][:-2])) < 0.2, True)
    check('  on white to its corners, with something drawn on it', [png['corners'], png['drawn']], [[[255, 255, 255, 255]] * 4, True])
    # --- copied ------------------------------------------------------------------------------------------------------------
    await choose(page, 'time', 'copy')
    await A.until(page, 'window.__copied.length')
    got = await ex(page, f'window.__file = window.__copied[0].blob; return [window.__copied[0].types, window.__copied[0].live, (await ({DOTS})(window.__file)).w];')
    check('Copy the picture hands the same picture to the clipboard, while the press is being answered', got, [['image/png'], True, 1890])
    check('  and says what to do with it', await A.settle(page, SAID, 'The picture is copied: paste it into a document.'), 'The picture is copied: paste it into a document.')
    await page.ev('window.__clip.refuse = true')
    await choose(page, 'time', 'copy')
    no = 'This browser does not let a page copy a picture: save it as PNG instead.'
    check('where the browser refuses, it says so and what to do instead', await A.settle(page, SAID, no), no)
    # --- the camera on the chart -------------------------------------------------------------------------------------------
    await A.press(page, '#rtmChartTime .nsewdrag')
    name = await saved(page, lambda: page.ev("document.querySelector('#rtmChartTime .modebar-btn[data-title=\"Save as PNG\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))"))
    check('the camera on the chart saves the same PNG', [name.endswith('_time.png'), (await png_of(page))['w']], [True, 1890])
    check('the chart on the tab is as it was, and nothing is left beside the page',
          [await page.ev("JSON.stringify([document.getElementById('rtmChartTime').data, document.getElementById('rtmChartTime').layout])") == before,
           await page.ev("document.querySelectorAll('body > div[style*=\"-20000px\"]').length"), await page.ev("document.getElementById('js-plotly-tester').style.getPropertyValue('--font-sans')")], [True, 0, ''])
part_saved.opens = dict(theme='dark', formulas=True, source=CLIP)


async def part_themes(page):
    """The same chart from a light page and from a dark one: the same picture, but for the names Plotly gives its parts."""
    async def one(tab):
        await fresh(tab, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
        await saved(tab, lambda: choose(tab, 'time', 'svg'))
        return re.sub(r'(clip|legend|g|topdefs-|defs-|trace)[0-9a-f]{6}', r'\1', await ex(tab, 'return await window.__file.text();'))
    light = await one(page)
    other = await page.second(theme='dark')
    await A.compiled(other)
    check('the page is dark', await other.ev('document.documentElement.dataset.theme'), 'dark')
    dark = await one(other)
    check('a picture is the same whichever theme the page has', dark == light, True)
part_themes.opens = dict(theme='light', formulas=True)


async def part_asseen(page):
    """The part zoomed in on, without the curve put out; and a chart of many curves, narrow."""
    await fresh(page, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
    await A.press(page, '#rtmChartTime .legendtoggle')
    await A.until(page, "document.getElementById('rtmChartTime').data[0].visible === 'legendonly'")
    await A.dragged(page, 'rtmChartTime', (0.2, 0.3), (0.5, 0.8))
    # (the clock's axis goes by the logarithm, and Plotly says its ends as that)
    part = [10 ** v for v in await page.ev("(({ type, range }) => type === 'log' && range)(document.getElementById('rtmChartTime')._fullLayout.xaxis)")]
    await saved(page, lambda: choose(page, 'time', 'svg'))
    svg = await svg_of(page)
    ticks = [float(t['text']) for t in svg['words'] if t['below'] and re.fullmatch(r'[\d.]+', t['text'])]
    check('a part zoomed in on is what the picture shows', [0.005 < part[0] < 0.008, 0.08 < part[1] < 0.12, all(0.99 * part[0] <= t <= 1.01 * part[1] for t in ticks), len(ticks) > 2], [True] * 4)
    check('  without the curve that is put out', [t['text'].replace('\u200b', '').strip() for t in svg['words'] if t['legend']], ['CO32−', 'CaCO3'])
    # --- many names, on 8 cm -----------------------------------------------------------------------------------------------
    names = ['A_first'] + [f'{c}_species' for c in 'BCDEFGHIJKL']
    await fresh(page, CHAIN, *names)
    await ex(page, "RtmUI.state.figure = RtmFigure.chosen({ width: 8 });")
    await saved(page, lambda: choose(page, 'time', 'svg'))
    svg = await svg_of(page)
    check('twelve curves on 8 cm: every name is there, whole and clear of the others',
          [svg['size'][0], [t['text'] for t in svg['words'] if t['legend']], svg['over'], svg['past'], svg['cut']], ['80mm', names, [], [], []])
    # --- an empty chart ----------------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click()")
    await A.frames(page, 3)
    before = await page.ev('window.__saved.length')
    await choose(page, 'time', 'png')
    empty = 'Draw something first: the chart is empty.'
    check('an empty chart is no picture, and it is said', [await A.settle(page, SAID, empty), await page.ev('window.__saved.length')], [empty, before])
    await choose(page, 'time', 'figure')
    check('  nor has it a figure', [await A.settle(page, SAID, empty), await page.ev(OPEN)], [empty, False])
part_asseen.opens = dict(formulas=True)


async def drawn(page, width):
    """The window's figure once it is so many px wide. (160 mm are 604.7 px, which Safari's engine tells as 604.)"""
    await A.until(page, f"(() => {{ const s = {SHOWN}; return s && Math.abs(s[0] - {width}) <= 1; }})()")
    return await page.ev(SHOWN)


async def part_window(page):
    """The window Figure…, by the keyboard alone."""
    await fresh(page, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
    menu = await page.ev("document.querySelector('.rtm-menu-item[data-pane=\"time\"][data-on-click=\"rtm:figure\"]').closest('.rtm-menu').id")
    await page.ev(f"document.querySelector('[popovertarget=\"{menu}\"]').focus()")
    await A.key(page, 'Enter')
    await A.until(page, f"document.getElementById('{menu}').matches(':popover-open') && document.activeElement.closest('.rtm-menu')")
    for _ in range(12):
        if await page.ev("document.activeElement.dataset.onClick === 'rtm:figure'"):
            break
        await A.key(page, 'ArrowDown')
    await A.key(page, 'Enter')
    await A.until(page, OPEN)
    first = await drawn(page, 605)
    check('Figure… opens the chart as a figure, the menu shut', [await page.ev(f"document.getElementById('{menu}').matches(':popover-open')"), abs(first[0] - 605) <= 1], [False, True])
    fields = "['Width', 'Height', 'Type', 'Dpi'].map((f) => document.getElementById(`rtmFigure${f}`).value)"
    check('  16 cm wide, as high as it needs, 9 points, 300 dots to an inch', await page.ev(fields), ['16', '', '9', '300'])
    said = await page.ev(IN_WINDOW)
    check('  its size said, in cm and in dots', bool(re.fullmatch(r'16 × \d+(\.\d)? cm; as PNG 1,890 × 1,\d\d\d dots\.', said)), True)
    check('  the usual width it has marked', await page.ev("[...document.querySelectorAll('#rtmFigure [data-cm]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.cm)"), ['16'])
    # The keyboard goes from field to field within the window.
    been = []
    reached = ('8', '12', '16', 'rtmFigureWidth', 'rtmFigureHeight', 'rtmFigureType', 'rtmFigureDpi', 'rtmFigureLegend', 'rtmFigureTitled', 'rtmFigureFormulas',
               'rtmFigureCopy', 'rtmFigureSvg', 'rtmFigurePng')
    # (No further than the last of them: from there Firefox goes on out of the page, to its own buttons.)
    for _ in range(16):
        await A.key(page, 'Tab')
        been.append(await page.ev("document.activeElement.id || document.activeElement.dataset.cm || (document.activeElement.closest('dialog') ? document.activeElement.dataset.onClick : 'out of the window')"))
        if been[-1] == reached[-1]:
            break
    check('  every one of its fields and buttons is reached by the key Tab', [w for w in reached if w not in been], [])
    # --- sizes ------------------------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('#rtmFigure [data-cm=\"8\"]').focus()")
    await A.key(page, 'Enter')
    await drawn(page, 302)
    check('8 cm, by its button', [await page.ev("document.getElementById('rtmFigureWidth').value"), await page.ev("document.querySelector('#rtmFigure [data-cm=\"8\"]').getAttribute('aria-pressed')")], ['8', 'true'])
    await A.fill(page, '#rtmFigureWidth', '12,7')
    await drawn(page, 480)
    check('a width of one\'s own, with a decimal comma', (await page.ev(IN_WINDOW)).startswith('12.7 × '), True)
    await A.fill(page, '#rtmFigureHeight', '10')
    await A.until(page, f"(() => {{ const s = {SHOWN}; return s && s[1] === 378; }})()")
    check('a height', (await page.ev(IN_WINDOW)).startswith('12.7 × 10 cm; as PNG 1,500 × 1,181 dots.'), True)
    for sel, text, words in (('#rtmFigureWidth', '3', 'The width is a number from 4 to 60 cm.'), ('#rtmFigureWidth', '', 'The width is a number from 4 to 60 cm.'),
                             ('#rtmFigureWidth', 'wide', 'The width is a number from 4 to 60 cm.')):
        await A.fill(page, sel, text)
        check(f'a width of {text!r} is none: said, and there is nothing to save meanwhile', [await A.settle(page, IN_WINDOW, words), await page.ev(OFF), await page.ev("document.querySelector('#rtmFigureWidth').getAttribute('aria-invalid')")],
              [words, [True] * 3, 'true'])
    await A.fill(page, '#rtmFigureWidth', '10')
    await drawn(page, 378)
    await A.fill(page, '#rtmFigureDpi', '5000')
    check('nor are 5000 dots to an inch', [await A.settle(page, IN_WINDOW, 'A PNG is a number from 72 to 1,200 dots per inch.'), await page.ev(OFF)], ['A PNG is a number from 72 to 1,200 dots per inch.', [True] * 3])
    await A.fill(page, '#rtmFigureDpi', '600')
    await A.until(page, f"{IN_WINDOW}.includes('2,362 × 2,362')")
    await A.fill(page, '#rtmFigureType', '18')
    await A.until(page, f"!{IN_WINDOW}.includes('type')")
    # --- the title and the formulas ----------------------------------------------------------------------------------------
    await A.press(page, '#rtmFigure label:has(#rtmFigureTitled)')
    words = 'Ca+2, CO3-2 and CaCO3 against time'
    check('its title is what the chart shows', await A.settle(page, "document.getElementById('rtmFigureWords').offsetHeight > 0 && document.getElementById('rtmFigureWords').value", words), words)
    picture = "document.getElementById('rtmFigurePicture').src"
    before = await page.ev(picture)
    await A.fill(page, '#rtmFigureWords', 'The first ten seconds of Ca+2')
    await A.until(page, f'{picture} !== {json.dumps(before)}')
    # (18 points in 10 cm: whether two names have room beside each other goes by how wide the browser makes them.)
    cut = 'the legend has no room and is cut' in await page.ev(IN_WINDOW)
    await saved(page, lambda: A.press(page, '#rtmFigureSvg'))
    svg = await svg_of(page)
    title = [t for t in svg['words'] if 'seconds' in t['text']]
    check('  or one\'s own words, the formula in them set', [t['text'].replace('\u200b', '') for t in title], ['The first ten seconds of Ca2+'])
    check('  over the chart, and clear of it', [title[0]['b'] < min(t['t'] for t in svg['words'] if t is not title[0]), svg['over']], [True, []])
    names = [t['text'] for t in svg['words'] if t['legend']]
    check('  nothing past its edges, or a name of the legend, and then the window has said so', [[t for t in svg['past'] if t not in names], bool(svg['past'])], [[], cut])
    check('  at the size it was given, the type 18 points', [svg['size'], sorted({round(t['size']) for t in svg['words'] if not t['legend']})[0]], [['100mm', '100mm'], 24])
    check('where it went is said in the window', (await page.ev(IN_WINDOW)).startswith('Saved as '), True)
    await A.press(page, '#rtmFigure label:has(#rtmFigureFormulas)')
    await A.until(page, "RtmUI.state.formulas === false")
    await saved(page, lambda: A.press(page, '#rtmFigureSvg'))
    svg = await svg_of(page)
    check('without the formulas, the names as they are typed', sorted(t['text'] for t in svg['words'] if t['legend']), ['CO3-2', 'Ca+2', 'CaCO3'])
    check('  and so has the chart behind the window', await page.ev("[...document.querySelectorAll('#rtmChartTime .legendtext')].map((t) => t.textContent)"), ['Ca+2', 'CO3-2', 'CaCO3'])
    # --- copied from the window --------------------------------------------------------------------------------------------
    await A.press(page, '#rtmFigureCopy')
    await A.until(page, 'window.__copied.length')
    copied = 'The picture is copied: paste it into a document.'
    check('Copy the picture, from the window', [await A.settle(page, IN_WINDOW, copied), await ex(page, f'return (await ({DOTS})(window.__copied[0].blob)).w;')], [copied, 2362])
    # --- shut, and opened again ---------------------------------------------------------------------------------------------
    await A.key(page, 'Escape')
    await A.until(page, f'!{OPEN}')
    await A.goto(page)
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    await choose(page, 'time', 'figure')
    await A.until(page, OPEN)
    await drawn(page, 378)
    check('what was chosen is there at the next visit, the title\'s words the chart\'s own again',
          [await page.ev(fields), await page.ev("document.getElementById('rtmFigureTitled').checked"), await page.ev("document.getElementById('rtmFigureFormulas').checked"), await page.ev("document.getElementById('rtmFigureWords').value.includes('against time')")],
          [['10', '10', '18', '600'], True, False, True])
part_window.opens = dict(formulas=True, source=CLIP)


async def part_legend(page):
    """Where the legend is; and what there is no room for."""
    await fresh(page, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
    await choose(page, 'time', 'figure')
    await A.until(page, OPEN)
    await drawn(page, 605)
    at = {}
    for where in await page.ev("[...document.getElementById('rtmFigureLegend').options].map((o) => o.value)"):
        await ex(page, f"const e = document.getElementById('rtmFigureLegend'); e.value = {json.dumps(where)}; e.dispatchEvent(new Event('change', {{ bubbles: true }}));")
        await A.frames(page, 2)
        await saved(page, lambda: A.press(page, '#rtmFigureSvg'))
        svg = await svg_of(page)
        if svg['over'] or svg['past'] or svg['cut']:
            check(f'the legend {where}: every word whole and clear', [svg['over'], svg['past'], svg['cut']], [[], [], []])
        names = [t for t in svg['words'] if t['legend']]
        foot = next(t for t in svg['words'] if t['text'].startswith('time'))
        at[where] = [round((names[0]['l'] + names[0]['r']) / 2 / svg['w'], 1), 'under' if names[0]['t'] > foot['b'] - 2 else 'in the upper half' if names[-1]['b'] < svg['h'] / 2 else 'in the lower half'] if names else None
    check('the legend is where it is asked for', {w: a if a is None else [a[0] > 0.5, a[1]] for w, a in at.items()},
          {'under': [False, 'under'], 'beside': [True, 'in the upper half'], 'top right': [True, 'in the upper half'], 'top left': [False, 'in the upper half'],
           'bottom right': [True, 'in the lower half'], 'bottom left': [False, 'in the lower half'], 'none': None})
    # --- no room -----------------------------------------------------------------------------------------------------------
    await ex(page, "const e = document.getElementById('rtmFigureLegend'); e.value = 'under'; e.dispatchEvent(new Event('change', { bubbles: true }));")
    await A.fill(page, '#rtmFigureHeight', '3')
    await A.fill(page, '#rtmFigureType', '20')
    none = 'At this size there is next to no room for the chart itself.'
    await A.until(page, f"document.getElementById('rtmFigureSaid').classList.contains('warn')")
    check('a figure with no room for its chart says so, and can still be saved', [none in await page.ev(IN_WINDOW) or 'the legend has no room' in await page.ev(IN_WINDOW), await page.ev(OFF)], [True, [False] * 3])
    # The words up the axis are longer than it: room is found for them up to where the chart has a line's height left, and no further.
    sizes = await page.ev("""[[8, 3, 20], [8, 3, 24], [8, 4, 24], [8, 3, 14], [16, 3, 24]].map(([cm, high, type]) => {
      document.getElementById('rtmFigureHeight').value = high; document.getElementById('rtmFigureType').value = type;
      document.querySelector(`#rtmFigure [data-cm="${cm}"]`).click();
      return [document.getElementById('rtmFigureSaid').textContent.replace(/^[^.]*(\\.\\d[^.]*)*\\. /, '').slice(0, 13), document.getElementById('rtmFigureSvg').disabled]; })""")
    check('  and so does one lower still, or with larger letters', sizes, [['At this size ', False]] * 5)
    # --- one curve has no legend to place -----------------------------------------------------------------------------------
    await A.key(page, 'Escape')
    await A.until(page, f'!{OPEN}')
    await fresh(page, SALT, 'CaCO3')
    await choose(page, 'time', 'figure')
    await A.until(page, OPEN)
    check('a chart of one curve has no legend to place', await page.ev("document.getElementById('rtmFigureLegend').disabled"), True)
part_legend.opens = dict(formulas=True)


async def part_phone(page):
    """The window on a phone: nothing past its edge, its fields large enough not to be zoomed in on."""
    await fresh(page, SALT, 'Ca+2', 'CO3-2', 'CaCO3')
    await ex(page, "document.querySelector('.rtm-menu-item[data-pane=\"time\"][data-on-click=\"rtm:figure\"]').click();")
    await A.until(page, OPEN)
    await drawn(page, 605)
    await shot(page, 'figure-phone')
    got = await page.ev("""(() => { const w = document.getElementById('rtmFigure'); const r = w.getBoundingClientRect();
      const fields = [...w.querySelectorAll('input[type="text"], select, button')].filter((e) => e.offsetHeight);
      return { in: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5,
        past: fields.filter((e) => { const f = e.getBoundingClientRect(); return f.right > r.right + 0.5 || f.left < r.left - 0.5; }).map((e) => e.id || e.textContent),
        small: [...w.querySelectorAll('input[type="text"], select')].filter((e) => e.offsetHeight && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id),
        low: fields.filter((e) => e.offsetHeight < 32).map((e) => e.id || e.textContent.trim()) }; })()""")
    check('the window is within a phone\'s, and so is each thing in it', [got['in'], got['past']], [True, []])
    check('  its fields are read without zooming in, and a finger finds its buttons', [got['small'], got['low']], [[], []])
part_phone.opens = dict(width=390, height=664, mobile=True, formulas=True)


main({'saved': part_saved, 'themes': part_themes, 'asseen': part_asseen, 'window': part_window, 'legend': part_legend, 'phone': part_phone})
