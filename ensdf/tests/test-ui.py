#!/usr/bin/env python3
"""ensdf.html in a real browser: does the page do what it says.

test-parse.js proves the reading and the chains. This proves the wiring.

  start      the built-in release and its chart; a nuclide reached by address,
             by search, by a press on the chart and by the arrow keys; the
             tab's icon; a decay that the adopted level does not give; the
             card under the pointer; every way of colouring and its legend
  chain      the decay chain on its grid: no label on a box, what the branches
             and the half-lives leave out and how the arrows then jump, a
             member opened from it, a share that is only a lower bound
  series     the same as circles, the way rdc.html draws chains, kept over a
             reload, and back to the grid
  zoom       the chain zoomed by buttons, keys and pinch, and dragged
  layout     where the settings stand, the box that draws the chain over the
             chart, the toolbars and the tabs at every width, the panel's
             handle, and the panel's tabs filled
  inventory  the chain over time: its lines, the boxes as buckets, the cursor,
             the run through, an energy integrated over time
  amounts    an amount typed slowly, with a comma, or as no number; every
             column wide enough for the widest that it can hold
  mixture    several nuclides at once: a list typed and not yet added, one
             taken out and put back, units that the menu does not have, what
             is not counted or not followed and is said to be so
  when       the values at a time and on a day, a date typed at the keyboard,
             when a value is reached, what the half-life's uncertainty makes
  parents    what decays to a nuclide, on the panel, on the chart, drawn and
             in a table; the start or the end of the chain moved
  back       every place gone to is a step of the browser's history
  databases  NNDC's archive in the menu, a file opened, kept over a reload,
             kept no longer, and one that the browser cannot keep
  window     the full window, the theme, and a phone

Each part runs in a tab of its own. Start the server and the browser as in
../../rb/tests/README.md, then

    python3 ensdf/tests/test-ui.py                   every part
    python3 ensdf/tests/test-ui.py chain series      the parts named
    python3 ensdf/tests/test-ui.py --jobs 5          side by side

Exit status is 0 when every check passes.
"""
import json
import re

from cdp import BASE, check, fixture_zip_b64, open_zip, run_parts, tab, table

SUPERSCRIPTS = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u1d50'


def raised(text):
    """Whether a text has a Unicode superscript in it: IBM Plex Sans has the digits but not ⁺, ⁻ or ᵐ, so that "⁹⁹ᵐ" or
    "β⁻" mixes two typefaces. The page sets them as <sup>, or as raised text in a drawing."""
    return any(c in text for c in SUPERSCRIPTS)


CHAIN = "document.querySelectorAll('#nzChainSvg .nz-node').length"
NODES = "[...document.querySelectorAll('#nzChainSvg .nz-node')].map((g) => g.dataset.key)"
LABELS = "[...document.querySelectorAll('#nzChainSvg .nz-edge-label text')].map((t) => t.textContent)"
# How many labels of the drawing lie on a box, and on each other.
CLASHES = """(() => { const labels = [...document.querySelectorAll('#nzChainSvg .nz-edge-label rect')].map((r) => r.getBoundingClientRect());
  const boxes = [...document.querySelectorAll('#nzChainSvg .nz-node')].map((g) => g.querySelector('rect').getBoundingClientRect());
  const hit = (p, q) => p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 1 && p.bottom > q.top + 1;
  let pairs = 0;
  labels.forEach((l, i) => labels.slice(i + 1).forEach((m) => { if (hit(l, m)) pairs++; }));
  return [labels.filter((l) => boxes.some((b) => hit(l, b))).length, pairs]; })()"""


async def chain_of(page, name, view=True):
    """The chain of a nuclide, drawn in its view (or on the chart alone)."""
    if view and await page.ev('ENSDFPage.state.view') != 'chain':
        await page.click('#nzViews [data-view="chain"]')
    await page.pick(name)
    await page.need("!!ENSDFPage.state.chain && window.__key(ENSDFPage.state.chain.root) === window.__key(ENSDFPage.state.sel)", f'the chain of {name}')


async def node(page, key):
    """A press on a member of the chain drawn."""
    await page.click(f'#nzChainSvg .nz-node[data-key="{key}"]')
    await page.need('window.__key(ENSDFPage.state.sel)', f'{key} chosen', key)


# ---------------------------------------------------------------------- start
async def part_start():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        info = await page.js("""({ label: ENSDFPage.state.source.label, shown: ENSDFPage.state.idx.shown.length, legend: document.querySelectorAll('#nzLegend li').length,
          sel: window.__key(ENSDFPage.state.sel), who: document.getElementById('nzWho').textContent, zna: document.getElementById('nzZna').textContent,
          canvas: !!document.querySelector('#nzChart canvas'), title: document.title, status: document.getElementById('nzStatus').textContent, wait: document.getElementById('nzWait').getClientRects().length === 0,
          busy: document.querySelector('.nz-main').getAttribute('aria-busy') })""")
        check('the built-in release loads', info['label'], 'ENSDF 2026-12-07')
        check('the chart has the whole chart of nuclides', info['shown'], lambda n: n > 3300)
        check('... and the toolbar says how many nuclides and data sets there are', info['status'], 'ENSDF 2026-12-07 · 3,398 nuclides · 19,700 data sets')
        check('the half-life legend has 13 entries', info['legend'], 13)
        check('the address selects a nuclide (#60Co)', info['sel'], '27,60,0')
        check('the panel names it, by its symbol and in words, and so does the window', (info['who'], info['zna'], info['title']), ('60Co cobalt-60', 'Z 27 · N 33 · A 60', '60Co · Chart of Nuclides (ENSDF) — kvot ab'))
        check('the chart is a canvas, and what is shown while the page starts is gone', (info['canvas'], info['wait'], info['busy']), (True, True, 'false'))

        # ------------------------------------------------------ the tab icon
        # scripts/gen-ensdf-icon.py draws it. An SVG whose comment holds "--" is
        # not XML, and the browser drops it without a word, leaving the tab blank.
        icon = await page.js("""(async () => {
          const links = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map((l) => [l.rel, l.getAttribute('href'), l.type || '', l.getAttribute('sizes') || '']);
          const href = (rel, type) => (links.find((l) => l[0] === rel && (!type || l[2] === type)) || [])[1];
          const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = src; });
          const svg = await (await fetch(href('icon', 'image/svg+xml'), { cache: 'no-store' })).text();
          const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
          return { links, svg: await load(href('icon', 'image/svg+xml')), png: await load(href('icon', 'image/png')), touch: await load(href('apple-touch-icon')),
            xml: !doc.querySelector('parsererror'), title: (doc.querySelector('svg > title') || {}).textContent, viewBox: doc.documentElement.getAttribute('viewBox'),
            fills: [...new Set([...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()))].sort(),
            other: /<(linearGradient|radialGradient|path|rect|circle|image|text)\\b|stroke=/.test(svg) }; })()""")
        check('the tab icon: a 32-pixel PNG first, for what will not take an SVG, then the SVG, and a touch icon', icon['links'], [
              ['icon', './resources/images/ensdf-icon-32.png', 'image/png', '32x32'],
              ['icon', './resources/images/ensdf-icon.svg', 'image/svg+xml', ''],
              ['apple-touch-icon', './resources/images/ensdf-icon-180.png', '', '']])
        check('... each decodes as a picture of its size', (icon['svg'] is not None, icon['png'], icon['touch']), (True, [32, 32], [180, 180]))
        check('... the SVG is XML, in the 64-unit square, and named for the page', (icon['xml'], icon['viewBox'], icon['title']), (True, '0 0 64 64', 'Chart of Nuclides (ENSDF)'))
        check('... drawn in the kvot mark’s three tones only: polygons, no strokes, no gradients', (icon['fills'], icon['other']), (['#344126', '#bb6c5d', '#f3b87b'], False))

        # ------------------------------------------------------ search
        await page.retype('#nzSearch', 'Tc-99m')
        await page.key('Enter')
        await page.need('window.__key(ENSDFPage.state.sel)', 'Tc-99m found', '43,99,1')
        check('search "Tc-99m" selects the isomer, and the address follows', await page.ev('location.hash'), '#99mTc')
        await page.retype('#nzSearch', 'unobtainium-7')
        await page.click('.nz-search .nz-btn')
        await page.need("document.getElementById('nzSearchBad').hidden", 'what is said of an unknown name', False)
        said = await page.js("[document.getElementById('nzSearchBad').textContent, document.getElementById('nzSearch').getAttribute('aria-invalid'), document.activeElement.id, window.__key(ENSDFPage.state.sel)]")
        check('an unknown name is answered under the field, which is marked and has the keyboard, and the nuclide stays', said, lambda s: 'unobtainium-7' in s[0] and s[1:] == ['true', 'nzSearch', '43,99,1'])
        await page.key('Escape')
        await page.key('Escape')

        # ------------------------------------------------------ a decay the adopted level does not give
        # Marked on the Nuclide tab, with why: an excited state given no decay
        # decays by gamma emission (32mNa, IT); a ground state's only open beta
        # branch is taken from the Q-values (235Ac, beta-minus); and the state's
        # own decay data sets come before both (68mCu, IT and beta-minus).
        said = {}
        for name in ('Na-32m', 'Ac-235', 'Cu-68m'):
            await page.pick(name)
            said[name] = await page.js("""[...document.querySelectorAll('#nzPaneNuclide .nz-modes li')].filter((li) => li.querySelector('.nz-sub')).map((li) => li.firstElementChild.parentNode.textContent.replace(/\\s+/g, ' ').trim())""")
        check('a decay ENSDF does not give is marked and says why: IT for an excited state given none (32mNa), the Q-values for a ground state (235Ac)',
              (said['Na-32m'][0], said['Ac-235'][0]), lambda s: s[0].startswith('IT 100 %') and 'an excited state with no decay given decays by gamma emission' in s[0]
              and s[1].startswith('β− 100 %') and 'inferred from the Q-values; not stated in ENSDF' in s[1])
        check('... and one that only the state’s own decay data sets give (68mCu) says that, with their share',
              said['Cu-68m'][:2], lambda s: s[0].startswith('IT 86 %') and s[1].startswith('β− 14 %') and all('by its decay data set' in x for x in s))

        # ------------------------------------------------------ the card under the pointer
        await page.ev('ENSDFPage.chart.centreOn(92, 238, 44); window.__frames().then(() => 1)')
        x, y = await page.at('#nzChart canvas')
        await page.move(x, y)
        await page.need("document.getElementById('nzTip').hidden", 'the card of 238U', False)
        tip = await page.js("({ sups: document.querySelectorAll('#nzTip sup').length, text: document.getElementById('nzTip').textContent })")
        check('hovering 238U shows its card', tip['text'], lambda t: t.startswith('238U'))
        check('... the mass number and the exponents raised, and no Unicode superscripts', (tip['sups'] >= 2, raised(tip['text'])), (True, False))

        # ------------------------------------------------------ the chart
        await page.move(5, 5)
        await page.ev('ENSDFPage.chart.centreOn(28, 60, 30); window.__frames().then(() => 1)')
        await page.mouse(x, y)
        await page.need('window.__key(ENSDFPage.state.sel)', 'the cell pressed, 60Ni', '28,60,0')
        check('a click on the chart selects the cell under it (60Ni)', await page.ev('location.hash'), '#60Ni')
        await page.ev("document.querySelector('#nzChart canvas').focus(); 1")
        await page.key('ArrowRight')
        check('ArrowRight steps to the next isotone (61Ni)', await page.until('window.__key(ENSDFPage.state.sel)', '28,61,0'), '28,61,0')
        await page.key('ArrowUp')
        check('ArrowUp steps to Z + 1 (62Cu)', await page.until('window.__key(ENSDFPage.state.sel)', '29,62,0'), '29,62,0')

        # ------------------------------------------------------ every way of colouring
        modes = await page.js("[...document.querySelectorAll('#nzColour option')].map((o) => o.value)")
        seen = {}
        for mode in modes:
            await page.choose('#nzColour', mode)
            await page.ev('window.__frames(2).then(() => 1)')
            seen[mode] = await page.js("[document.querySelectorAll('#nzLegend li').length, !!document.querySelector('#nzLegend .nz-ramp'), (document.querySelector('#nzLegend .nz-legend-title, #nzLegend h3, #nzLegend .nz-legend-head') || {}).textContent || '']")
        check('colour by half-life and by decay: a legend of classes, 13 and 9 of them', (seen['halflife'][:2], seen['mode'][:2]), ([13, False], [9, False]))
        check('... by a figure: a ramp, and an entry for the nuclides that have none', {m: v[:2] for m, v in seen.items() if m not in ('halflife', 'mode')}, lambda d: len(d) >= 6 and all(v == [1, True] for v in d.values()))
        await page.choose('#nzColour', 'halflife')
        check('start: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------- chain
async def part_chain():
    async with tab() as page:
        await page.goto(BASE + '#238U;view=chain')
        await page.need(f'{CHAIN} > 0', 'the chain of 238U')
        least = await page.ev(CHAIN)
        await page.choose('#nzMinBranch', '0')
        boxes = await page.ev(CHAIN)
        check('the 238U chain opens with the branches of 0.001 % or more, and draws every member when asked for all; the table lists them',
              (least, boxes, await page.ev("document.querySelectorAll('#nzChainTable tbody tr').length")), lambda v: 18 <= v[0] < v[1] and v[1] >= 30 and v[2] >= 28)
        check('no branch label sits on a box, or on another label', await page.js(CLASHES), [0, 0])
        curves = await page.js("""({ bent: [...document.querySelectorAll('#nzChainSvg path[marker-end]')].filter((p) => /Q/.test(p.getAttribute('d'))).length,
          all: document.querySelectorAll('#nzChainSvg path[marker-end]').length, texts: [...document.querySelectorAll('#nzChainSvg text')].map((t) => t.textContent).join(' ') })""")
        check('where a straight arrow would cross a box, it bends', curves['bent'], lambda n: 0 < n < curves['all'])
        check('the chain drawing has no Unicode superscripts', raised(curves['texts']), False)
        check('the view tab names the start of the chain, mass number set as <sup>, and in words for the ear',
              await page.js("[document.getElementById('nzChainTabName').innerHTML, document.getElementById('nzTabChain').getAttribute('aria-label')]"), ['<sup>238</sup>U', 'Decay chain of uranium-238'])
        heads = await page.js("[...document.querySelectorAll('#nzChainTable thead th')].map((t) => t.textContent)")
        check('the table under it has the members, how long they live, what they decay by and how much passes through each', heads, lambda h: h[:2] == ['Member', 'Half-life'] and len(h) == 4)

        await page.choose('#nzMinBranch', '1')
        few = await page.ev(CHAIN)
        await page.choose('#nzMinBranch', '0.001')
        check('branches under 1 % can be left out, and taken back', (few, await page.ev(CHAIN)), lambda v: 10 <= v[0] < v[1] == least)

        await chain_of(page, 'Cd-109')
        cd = [await page.ev("document.getElementById('nzMinLife').value"), await page.ev(CHAIN)]
        await page.choose('#nzMinLife', '1min')
        cd.append(await page.ev(CHAIN))
        await page.choose('#nzMinLife', 'iso')
        check('by default only isomers under a second are left out: 109mAg (40 s) is drawn, and left out at 1 min', cd, ['iso', 3, 2])
        opts = await page.js("[...document.querySelectorAll('#nzMinLife option')].map((o) => o.textContent)")
        check('half-life thresholds run from all members to 1000 years', (len(opts), opts[0], opts[-1]), (11, 'all members', 'T½ ≥ 1000 y'))

        await chain_of(page, 'U-238')
        await page.choose('#nzMinBranch', '0.1')
        await page.choose('#nzMinLife', '1y')
        keys, labels, note = await page.js(NODES), await page.js(LABELS), await page.ev("document.getElementById('nzChainNote').textContent")
        check('branches ≥ 0.1 % and T½ ≥ 1 y: the 238U chain keeps 238U, 234U, 230Th, 226Ra, 210Pb, 206Pb and drops the rest', sorted(keys), sorted(['92,238,0', '92,234,0', '90,230,0', '88,226,0', '82,210,0', '82,206,0']))
        check('... the arrows jump over them, marked via', [t for t in labels if 'via' in t], ['via 234Th, 234mPa', '99.96 % via 222Rn … 214Po', 'via 210Bi, 210Po'])
        check('... and the note says what was left out', 'Left out, as members that live less than 1 y' in note and '222Rn' in note, True)

        await page.choose('#nzMinBranch', '0.001')

        await chain_of(page, 'Cs-137')
        await page.choose('#nzMinLife', '1h')
        cs = await page.js(f"[{CHAIN}, document.querySelectorAll('#nzChainSvg path[marker-end]').length, {LABELS}, document.getElementById('nzChainTable').textContent]")
        check('T½ ≥ 1 h: 137mBa is left out of the 137Cs chain, shortcut through its IT: one beta-minus arrow of 100 %, unlabelled', cs[:3], [2, 1, []])
        check('... and the table says how much went through the isomer', '(94.7 % via 137mBa)' in cs[3], True)
        await chain_of(page, 'Th-234')
        th = await page.js(f"""[{LABELS}, (() => {{ const v = document.getElementById('nzChainSvg').parentElement.getBoundingClientRect(), b = document.querySelector('#nzChainSvg .nz-node[data-key="92,234,0"]').getBoundingClientRect();
          return b.left >= v.left - 1 && b.right <= v.right + 1; }})()]""")
        check('T½ ≥ 1 h: 234Th goes to 234U by an arrow marked via 234mPa, and the view opens with both in it', ('99.69 % via 234mPa' in th[0], th[1]), (True, True))
        await page.choose('#nzMinLife', 'iso')

        await chain_of(page, 'Br-101')
        check('a crowded chain (101Br, with beta-delayed neutrons) has its labels clear of each other and of the boxes', await page.js(CLASHES), [0, 0])

        await chain_of(page, 'U-238')
        await node(page, '88,226,0')
        check('a box in the chain opens that member in the panel, and the chain keeps its start', await page.js("[...window.__now(), document.getElementById('nzWho').textContent]"), lambda v: v[:3] == ['88,226,0', '92,238,0', 'chain'] and v[4].startswith('226Ra'))

        # A share that is only a lower bound -- 131In reaches 131Sn by a branch
        # with no percentage -- says so in a box's card and for the ear, as in the table.
        await chain_of(page, 'In-131')
        await page.hover('#nzChainSvg .nz-node[data-key="50,131,0"]')
        await page.need("document.getElementById('nzTip').hidden", 'the card of 131Sn', False)
        low = await page.js("""[document.getElementById('nzTip').textContent, document.querySelector('#nzChainSvg .nz-node[data-key="50,131,0"]').getAttribute('aria-label'),
          ([...document.querySelectorAll('#nzChainTable tbody tr')].find((r) => r.firstElementChild.textContent.trim() === '131Sn') || { lastElementChild: {} }).lastElementChild.textContent]""")
        check('a share that is only a lower bound says so in the box’s card, for the ear and in the table: 131In reaches 131Sn 96.78 % or more',
              ('96.78 % or more of the decays pass through here' in low[0], '96.78 % or more' in low[1], low[2].strip()), (True, True, '96.78 % or more'))
        await page.move(5, 5)

        # The chain is walked through with the arrow keys, one stop of Tab in all.
        await chain_of(page, 'Mo-99')
        stops = await page.js("[document.querySelectorAll('#nzChainSvg [tabindex=\"0\"]').length, document.querySelector('#nzChainSvg [tabindex=\"0\"]').dataset.key]")
        await page.ev("document.querySelector('#nzChainSvg [tabindex=\"0\"]').focus(); 1")
        await page.key('ArrowRight')
        moved = await page.js("document.activeElement.dataset.key || null")
        await page.key('Enter')
        await page.need('window.__key(ENSDFPage.state.sel)', 'the member under the keyboard opened', moved)
        check('the keyboard: one stop in the drawing, the arrows go from box to box, and Enter opens the one it is on, where it stays',
              (stops, moved != '42,99,0' and moved is not None, await page.js("[document.activeElement.dataset.key, window.__key(ENSDFPage.state.root)]")), ([1, '42,99,0'], True, [moved, '42,99,0']))
        check('chain: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- series
# The chain drawn as Radionuclide Decay Chains (rdc.html) draws it: a circle
# for each state, alpha decay straight down, beta decay across, every arrow
# labelled with its mode over its share.
SERIES = """(() => {
  const svg = document.getElementById('nzChainSvg');
  const disc = (k) => { const c = svg.querySelector(`.nz-node[data-key="${k}"] .nz-disc`); return c ? [+c.getAttribute('cx'), +c.getAttribute('cy'), +c.getAttribute('r')] : null; };
  const discs = [...svg.querySelectorAll('.nz-disc')].map((c) => [+c.getAttribute('cx'), +c.getAttribute('cy'), +c.getAttribute('r')]);
  const labels = [...svg.querySelectorAll('.nz-edge-label')];
  const rects = labels.map((g) => { const r = g.querySelector('rect'); return [+r.getAttribute('x'), +r.getAttribute('y'), +r.getAttribute('width'), +r.getAttribute('height')]; });
  const onDisc = rects.filter((r) => discs.some(([cx, cy, cr]) => Math.hypot(Math.max(r[0], Math.min(cx, r[0] + r[2])) - cx, Math.max(r[1], Math.min(cy, r[1] + r[3])) - cy) < cr - 0.5)).length;
  let pairs = 0;
  rects.forEach((p, i) => rects.slice(i + 1).forEach((q) => { if (Math.min(p[0] + p[2], q[0] + q[2]) - Math.max(p[0], q[0]) > 1 && Math.min(p[1] + p[3], q[1] + q[3]) - Math.max(p[1], q[1]) > 1) pairs++; }));
  let apart = true;
  discs.forEach((p, i) => discs.slice(i + 1).forEach((q) => { if (Math.hypot(p[0] - q[0], p[1] - q[1]) < p[2] + q[2]) apart = false; }));
  /* An arrow that passes over a circle not its own looks as if it ended there. */
  let through = 0;
  for (const p of svg.querySelectorAll('path[marker-end]')) {
    const v = p.getAttribute('d').match(/-?[\\d.]+/g).map(Number);
    const P = v.length === 6 ? [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]]] : [[v[0], v[1]], [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2], [v[2], v[3]]];
    for (const [cx, cy, cr] of discs) {
      for (let i = 0; i <= 60; i++) {
        const t = i / 60, x = (1 - t) * (1 - t) * P[0][0] + 2 * (1 - t) * t * P[1][0] + t * t * P[2][0], y = (1 - t) * (1 - t) * P[0][1] + 2 * (1 - t) * t * P[1][1] + t * t * P[2][1];
        if (Math.hypot(x - cx, y - cy) < cr - 3) { through++; break; }
      }
    }
  }
  const box = document.querySelector('.nz-chain-scroll').getBoundingClientRect(), at = svg.getBoundingClientRect();
  return { members: ENSDFPage.state.chain.nodes.filter((n) => n.kind !== 'fission').length, discs: discs.length, boxes: svg.querySelectorAll('.nz-node > rect:not(.nz-level)').length,
    arrows: svg.querySelectorAll('path[marker-end]').length, labels: labels.map((g) => [...g.querySelectorAll('text')].map((t) => t.textContent)),
    u238: disc('92,238,0'), th234: disc('90,234,0'), pb214: disc('82,214,0'), bi214: disc('83,214,0'), pam: disc('91,234,1'), pa: disc('91,234,0'),
    onDisc, pairs, apart, through, texts: [...svg.querySelectorAll('text')].map((t) => t.textContent).join(' '), aria: svg.getAttribute('aria-label'),
    /* The colours it stands on, and where it starts in the view. */
    fills: [svg.querySelector(':scope > rect').getAttribute('fill'), svg.querySelector('.nz-disc').getAttribute('fill'), svg.querySelector('.nz-edge-label rect').getAttribute('fill')],
    view: window.__ground(document.querySelector('.nz-chain-scroll')), edge: at.top - box.top,
    saved: JSON.parse(localStorage.getItem('kvot-ensdf-v1')).chainOpt.style }; })()"""
FULL_BOXES = "[...document.querySelectorAll('#nzChainSvg .nz-level')].filter((r) => r.getAttribute('visibility') === 'visible').map((r) => r.closest('.nz-node').dataset.key)"


async def part_series():
    async with tab() as page:
        await page.goto(BASE + '#238U;view=chain')
        await page.need(f'{CHAIN} > 0', 'the chain of 238U')
        await page.choose('#nzChainStyle', 'series')
        await page.need("!!document.querySelector('#nzChainSvg .nz-disc')", 'the chain as circles')
        s = await page.js(SERIES)
        check('the series layout draws every member of the 238U chain as a circle, and no boxes', (s['discs'], s['boxes']), (s['members'], 0))
        check('... alpha decay straight down: 234Th under 238U', (abs(s['th234'][0] - s['u238'][0]) < 0.5, s['th234'][1] > s['u238'][1]), (True, True))
        check('... beta-minus a step to the right on the same row: 214Pb to 214Bi', (abs(s['bi214'][1] - s['pb214'][1]) < 0.5, round(s['bi214'][0] - s['pb214'][0], 1)), (True, 141.4))
        check('... an isomer above the state it decays to: 234mPa over 234Pa', (abs(s['pam'][0] - s['pa'][0]) < 0.5, s['pam'][1] < s['pa'][1]), (True, True))
        check('... every arrow labelled with its mode over its share', (len(s['labels']) == s['arrows'], ['α', '100 %'] in s['labels'], all(len(t) == 2 for t in s['labels'])), (True, True, True))
        check('... no label on a circle or on another label, no circle on another, no arrow over a circle not its own', (s['onDisc'], s['pairs'], s['apart'], s['through']), (0, 0, True, 0))
        check('... no Unicode superscripts in its text', raised(s['texts']), False)
        check('... the drawing says how it is laid out', s['aria'], lambda t: 'alpha decay straight down, beta decay across' in t)
        check('... the drawing, its circles and its labels are the colour of the view, and it starts at the view’s edge: no band between', (s['fills'], s['edge']), ([s['view']] * 3, 0))
        check('... and the choice is kept', s['saved'], 'series')
        await chain_of(page, 'Br-101')
        c = await page.js(SERIES)
        check('a crowded series (101Br, with beta-delayed neutrons): labels clear of each other and of the circles, no arrow over a circle', (c['discs'] == c['members'], c['onDisc'], c['pairs'], c['through']), (True, 0, 0, 0))

        await chain_of(page, 'U-238')
        await page.hover('#nzChainSvg .nz-node[data-key="88,226,0"]')
        await page.need("document.getElementById('nzTip').hidden", 'the card of 226Ra', False)
        lit = await page.js("[document.getElementById('nzTip').textContent.slice(0, 5), [...document.querySelectorAll('#nzChainSvg path[marker-end]')].filter((p) => /Hi\\)$/.test(p.getAttribute('marker-end'))).length]")
        check('pointing at a circle shows its card and lights its arrows', (lit[0], lit[1] >= 2), ('226Ra', True))
        await node(page, '88,226,0')
        check('... a click opens that member, and the chain keeps its start', await page.js('window.__now().slice(0, 2)'), ['88,226,0', '92,238,0'])
        await page.move(5, 5)
        f = await page.save('chain', 'svg')
        check('the series saves as an SVG of circles', (f['name'], 'class="nz-disc"' in f['text'], 'class="nz-level"' in f['text'], 'var(' in f['text']), ('decay-chain-238U.svg', True, True, False))

        await page.click('#nzTabs [data-tab="inventory"]')
        await page.need(f'JSON.stringify({FULL_BOXES})', 'the start’s circle filled', '["92,238,0"]')
        full = await page.js("""[+document.querySelector('#nzChainSvg .nz-node[data-key="92,238,0"] .nz-level').getAttribute('height'), 2 * document.querySelector('#nzChainSvg .nz-node[data-key="92,238,0"] .nz-disc').getAttribute('r')]""")
        check('the Inventory tab fills the start’s circle, alone, to the brim', full[0], full[1])
        await page.hover('#nzPaneInventory .nz-inv-table tr[data-key="86,222,0"]')
        ring = "(() => { const r = document.querySelector('#nzChainSvg .nz-hot-ring'); return r ? r.tagName + ' ' + r.parentNode.dataset.key : ''; })()"
        check('... pointing at a row rings its circle', await page.until(ring, 'circle 86,222,0'), 'circle 86,222,0')
        await page.click('#nzTabs [data-tab="nuclide"]')
        check('... and leaving the tab empties them', await page.until(f'{FULL_BOXES}.length', 0), 0)

        await page.reload()
        await page.need(f'{CHAIN} > 0', 'the chain after a reload')
        check('after a reload the chain is drawn as a series again', await page.js("[document.getElementById('nzChainStyle').value, document.querySelectorAll('#nzChainSvg .nz-disc').length > 0]"), ['series', True])
        await page.choose('#nzChainStyle', 'grid')
        g = await page.js("""[document.querySelectorAll('#nzChainSvg .nz-disc').length, document.querySelectorAll('#nzChainSvg .nz-node > rect:not(.nz-level)').length > 0, document.getElementById('nzChainSvg').getAttribute('aria-label'),
          JSON.parse(localStorage.getItem('kvot-ensdf-v1')).chainOpt.style]""")
        check('back on the grid: boxes again, no circles, and that is kept', g, lambda v: v[:2] == [0, True] and 'atomic number across, mass number down' in v[2] and v[3] == 'grid')
        # The ground of a drawing runs to the edges of its view.
        ground = await page.js("[document.querySelector('#nzChainSvg > rect').getAttribute('fill'), window.__ground(document.querySelector('.nz-chain-draw'))]")
        check('... on the chart’s own ground, which runs to the edges of the view: no band about it', ground, ['rgb(252, 253, 254)'] * 2)
        check('series: no error reached the console', page.errors, [])


# ----------------------------------------------------------------------- zoom
IN_VIEW = """(() => { const r = document.getElementById('nzChainSvg').getBoundingClientRect(), b = document.querySelector('.nz-chain-scroll').getBoundingClientRect(), d = document.querySelector('.nz-chain-draw').getBoundingClientRect();
  return r.left >= d.left - 1 && r.right <= d.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; })()"""
WIDTH = "+document.getElementById('nzChainSvg').getAttribute('width')"


async def part_zoom():
    async with tab() as page:
        await page.goto(BASE + '#238U;view=chain')
        await page.need(f'{CHAIN} > 0', 'the chain of 238U')

        async def width():
            return await page.ev(WIDTH)

        async def by(press):
            """How much wider a press makes the drawing."""
            before = await width()
            await press()
            return round(await width() / before, 2)

        zoom_in, zoom_out, whole = [lambda a=a: page.click(f'[data-on-click="nz:{a}"]') for a in ('chainZoomIn', 'chainZoomOut', 'chainWhole')]
        opens = await page.ev(IN_VIEW)
        w0 = await width()
        check('a chain opens with the whole of it in view, at the scale ⤢ gives', (opens, await by(whole)), (True, 1))
        check('the chain zooms in and out by a quarter a step, from the buttons on its bar', (await by(zoom_in), await by(zoom_out), await by(zoom_out)), (1.25, 0.8, 0.8))
        await whole()
        check('... ⤢ shows the whole chain in the view', (await page.ev(IN_VIEW), await width()), (True, w0))
        await page.ev("document.activeElement.blur(); 1")
        check('... + and − zoom and 0 shows the whole chain, from the page as on the chart', (await by(lambda: page.press('+')), await by(lambda: page.press('-')), await by(lambda: page.press('0'))), (1.25, 0.8, 1))
        await zoom_in()
        await zoom_in()
        pinch = await page.js("""(() => { const g = document.querySelector('#nzChainSvg .nz-node[data-key="88,226,0"] rect'), draw = document.querySelector('.nz-chain-draw');
          const c0 = g.getBoundingClientRect(), px = c0.left + c0.width / 2, py = c0.top + c0.height / 2, svg = document.getElementById('nzChainSvg');
          draw.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, ctrlKey: true, clientX: px, clientY: py, bubbles: true, cancelable: true }));
          const c1 = g.getBoundingClientRect(), w = svg.getAttribute('width');
          draw.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
          return [Math.round(c1.width / c0.width * 100) / 100, Math.abs(c1.left + c1.width / 2 - px) < 2, Math.abs(c1.top + c1.height / 2 - py) < 2, svg.getAttribute('width') === w]; })()""")
        check('... a pinch (the wheel with Ctrl) zooms about the pointer, the box under it staying put; the wheel alone does not zoom', pinch, [1.49, True, True, True])

        # The files at the drawing's own size, whatever the zoom.
        own = await page.js("document.getElementById('nzChainSvg').getAttribute('viewBox').split(' ').map(Number)")
        svg = await page.save('chain', 'svg')
        png = await page.save('chain', 'png')
        size = await page.js("""(async () => { const b = await createImageBitmap(new Blob([window.__saved[window.__saved.length - 1].bytes])); return [b.width, b.height]; })()""")
        box = [float(v) for v in re.search(r'<svg[^>]*viewBox="([^"]+)"', svg['text']).group(1).split()]
        check('... the SVG and the PNG are at the drawing’s own size, with its title and the source about it, however it is zoomed',
              (svg['name'], png['name'], box[2] >= own[2], box[3] > own[3], round(size[0] / box[2], 2), round(size[1] / box[3], 2)), lambda v: v[:4] == ('decay-chain-238U.svg', 'decay-chain-238U.png', True, True) and v[4] == v[5] >= 2)

        w = await width()
        await node(page, '86,222,0')
        kept = (await width() == w, await page.ev('window.__key(ENSDFPage.state.root)'))
        await chain_of(page, 'Th-232')
        check('... a click on a box keeps the zoom and the start; a new chain opens whole again', (kept, await page.ev(IN_VIEW)), ((True, '92,238,0'), True))
        w = await width()
        await page.ev("document.getElementById('nz').style.setProperty('--nz-panel-width', '900px'); 1")
        await page.need(f'{WIDTH} < {w}', 'the drawing made smaller with its view')
        follows = await page.ev(IN_VIEW)
        await zoom_in()
        w = await width()
        await page.ev("document.getElementById('nz').style.removeProperty('--nz-panel-width'); window.__frames(6).then(() => 1)")
        check('... not zoomed, the chain stays whole as the view narrows; zoomed, it keeps its scale as the view widens', (follows, await width() == w), (True, True))

        # ------------------------------------------------------ dragging
        # As on the chart, a drag moves the drawing -- across in its own box and
        # down with the view, as the scroll bars do -- and a click still picks.
        await chain_of(page, 'U-238')
        await page.ev("document.activeElement.blur(); 1")
        await page.press('0')
        for _ in range(4):
            await zoom_in()
        at = """(key) => { const r = document.querySelector(`#nzChainSvg .nz-node[data-key="${key}"] rect`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }"""
        pos = await page.js(f"""(async () => {{ const at = {at};
          /* 226Ra in the middle of the view, with room to move every way. */
          const box = document.querySelector('.nz-chain-scroll'), draw = document.querySelector('.nz-chain-draw');
          let [x, y] = at('88,226,0'); const d = draw.getBoundingClientRect(), b = box.getBoundingClientRect();
          draw.scrollLeft += x - (d.left + d.width / 2); box.scrollTop += y - (b.top + b.height / 2);
          await window.__frames(); [x, y] = at('88,226,0'); return {{ x, y, left: draw.scrollLeft, top: box.scrollTop }}; }})()""")
        held = await page.drag([(pos['x'] - 120 * i / 12, pos['y'] - 80 * i / 12) for i in range(13)],
                               during="""[getComputedStyle(document.querySelector('#nzChainSvg .nz-node[data-key="88,226,0"] rect')).cursor, document.getElementById('nzTip').hidden]""")
        moved = await page.js("""window.__frames().then(() => ({ by: [document.querySelector('.nz-chain-draw').scrollLeft, document.querySelector('.nz-chain-scroll').scrollTop], now: window.__now().slice(0, 2),
          text: getSelection().toString(), panning: document.querySelector('.nz-chain-draw').classList.contains('panning') }))""")
        check('a drag on the chain moves the drawing with the pointer, across and down, as the scroll bars move it', (round(moved['by'][0] - pos['left']), round(moved['by'][1] - pos['top'])), (120, 80))
        check('... the box it started on is not picked, no text is selected, and the hand grips the drawing while it moves, with no hover card',
              (moved['now'], moved['text'], held, moved['panning']), (['92,238,0', '92,238,0'], '', ['grabbing', True], False))
        rn = await page.at('#nzChainSvg .nz-node[data-key="86,222,0"]')
        await page.drag([(rn[0], rn[1]), (rn[0] + 2, rn[1] + 1)])
        await page.need('window.__key(ENSDFPage.state.sel)', 'the box under a press with play in it', '86,222,0')
        check('... a click with a pixel or two of play still picks a box, and keeps the start', await page.ev('window.__key(ENSDFPage.state.root)'), '92,238,0')
        # The drawing's own scroll bar, across, is at its foot: in view, with the thumb half-way.
        bar = await page.js("""(async () => { const box = document.querySelector('.nz-chain-scroll'), draw = document.querySelector('.nz-chain-draw');
          draw.scrollLeft = (draw.scrollWidth - draw.clientWidth) / 2; box.scrollTop += draw.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 20;
          await window.__frames(); const d = draw.getBoundingClientRect(), h = draw.offsetHeight - draw.clientHeight;
          return { x: d.left + d.width / 2, y: d.top + draw.clientTop + draw.clientHeight + h / 2, left: draw.scrollLeft, h }; })()""")
        panned = await page.drag([(bar['x'] - 10 * i, bar['y']) for i in range(9)], during="document.querySelector('.nz-chain-draw').classList.contains('panning')")
        await page.ev('window.__frames().then(() => 1)')
        check('... a press on the drawing’s scroll bar drags the scroll bar, not the drawing', (bar['h'] > 0, panned, await page.ev("document.querySelector('.nz-chain-draw').scrollLeft") < bar['left']), (True, False, True))
        await whole()

        # − + ⤢ set in type sat where the font put them, a pixel or more under the
        # middle of the button, and ⤢ in another font, smaller still.
        icons = []
        for view in ('chain', 'chart', 'scheme'):
            await page.click(f'#nzViews [data-view="{view}"]')
            await page.need(f"!!document.querySelector('[data-viewpane={view}] .nz-zoom .nz-icon').getClientRects().length", f'the zoom buttons of {view}')
            icons += await page.js("""[...document.querySelectorAll('[data-viewpane=%s] .nz-zoom .nz-icon')].map((b) => {
              const svg = b.querySelector('svg'), r = b.getBoundingClientRect(), cs = getComputedStyle(b), s = svg.getBoundingClientRect(), bx = svg.getBBox();
              const [bl, br, bt, bb] = ['Left', 'Right', 'Top', 'Bottom'].map((k) => parseFloat(cs[`border${k}Width`]));
              return [b.textContent.trim(), Math.abs((s.left + s.right) / 2 - (r.left + bl + r.right - br) / 2) <= 0.5 && Math.abs((s.top + s.bottom) / 2 - (r.top + bt + r.bottom - bb) / 2) <= 0.5,
                bx.x + bx.width / 2 === 7 && bx.y + bx.height / 2 === 7, !!b.getAttribute('aria-label')]; })""" % view)
        check('the zoom buttons of the three drawings are drawn in the middle of each: no glyph, the drawing centred in the button and its lines in the drawing, and each has its name', (len(icons), [i for i in icons if i != ['', True, True, True]]), (10, []))
        check('zoom: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- layout
SHOWN = "(id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 0 && r.height > 0; }"
# What the chart is given to draw over itself, kept as it passes.
OVERLAYS = "window.__over = []; { const ch = ENSDFPage.chart, set = ch.setChain; ch.setChain = function (o) { window.__over.push(o); return set.call(this, o); }; } 1"


async def part_layout():
    async with tab() as page:
        await page.goto(BASE + '#60Co', 1600, 900)
        # The chain settings serve the chart, the chain and the inventory; what the colours show
        # and whether the chain is drawn over the chart serve the chart alone, and are on its toolbar.
        ids = ['nzChainDir', 'nzMinBranch', 'nzMinLife', 'nzColour', 'nzOverlay']
        chart = await page.js(f"{json.dumps(ids)}.map({SHOWN})")
        tools = await page.js("['nzColour', 'nzOverlay'].map((id) => !!document.getElementById(id).closest('#nzChartTools'))")
        await page.click('#nzViews [data-view="chain"]')
        chain = await page.js(f"{json.dumps(ids)}.map({SHOWN})")
        await page.click('#nzViews [data-view="lines"]')
        lines = await page.js(f"{json.dumps(ids)}.map({SHOWN})")
        check('the chain’s settings are there in the chart and the chain view, and not where they do nothing; Colour by and the Chain box are on the chart’s toolbar', (chart, chain, lines, tools),
              ([True] * 5, [True, True, True, False, False], [False] * 5, [True, True]))
        await page.click('#nzViews [data-view="chart"]')

        await page.ev(OVERLAYS)
        drawn = 'window.__over.length ? !!(window.__over[window.__over.length - 1] && window.__over[window.__over.length - 1].cells.size) : null'
        await page.click('#nzOverlay')
        off = await page.until(drawn, False)
        await page.click('#nzOverlay')
        on = await page.until(drawn, True)
        check('the Chain box takes the chain off the chart and draws it again', (off, on, await page.js("[document.getElementById('nzOverlay').checked, ENSDFPage.state.chainOpt.overlay]")), (False, True, [True, True]))
        # The box is not to be seen from the chain view, so that Show on chart must not open the chart with no chain on it.
        await page.click('#nzOverlay')
        await page.click('#nzViews [data-view="chain"]')
        await page.click('[data-on-click="nz:chainFrame"]')
        await page.need('ENSDFPage.state.view', 'the chart', 'chart')
        check('Show on chart, on the chain’s bar, ticks the Chain box when it is off: the chart opens with the chain drawn',
              (await page.until(drawn, True), await page.js("[document.getElementById('nzOverlay').checked, ENSDFPage.state.chainOpt.overlay]")), (True, [True, True]))

        # ------------------------------------------------------ the bars at every width
        # Each view's bar on one line, its parts side by side and inside it, and the tab rows of the view and of the panel
        # ending at one height, whether the chain's settings stand in the row or under a button.
        BARS = """window.__frames(4).then(() => { const r = (e) => e.getBoundingClientRect(), vis = (e) => e.getClientRects().length > 0, out = {};
          const bar = r(document.getElementById('nzChartTools')), view = r(document.querySelector('.nz-chartview'));
          const kids = [...document.querySelectorAll('#nzChartTools > *:not(.nz-spacer), #nzChartTools .nz-viewend > *')].filter(vis).map(r).filter((k) => k.width);
          out.chart = [new Set(kids.map((k) => Math.round((k.top + k.bottom) / 10))).size, kids.every((k) => k.left >= bar.left - 0.5 && k.right <= bar.right + 0.5), Math.abs(bar.width - view.width) < 1.5];
          const v = r(document.querySelector('#nzViews')), t = r(document.querySelector('.nz-tabs')), a = r(document.querySelector('.nz-viewtabs [aria-selected="true"]')), b = r(document.querySelector('.nz-tablist [aria-selected="true"]'));
          out.lines = [Math.abs(v.bottom - t.bottom) < 0.6, Math.abs(a.bottom - b.bottom) < 0.6];
          const tabs = [...document.querySelectorAll('.nz-viewtabs button, .nz-tablist button')].map(r);
          out.tabs = [document.querySelector('.nz-viewtabs').scrollWidth <= document.querySelector('.nz-viewtabs').clientWidth + 1, document.querySelector('.nz-tablist').scrollWidth <= document.querySelector('.nz-tablist').clientWidth + 1];
          const set = document.getElementById('nzChainSet'); out.inRow = vis(set) && !!set.closest('#nzViews');
          out.none = document.documentElement.scrollWidth <= innerWidth; return out; })"""
        seen = {}
        for w in (1600, 1440, 1280, 1180, 1100, 1024, 900, 800):
            await page.size(w, 900)
            seen[w] = await page.js(BARS)
        check('the chart’s toolbar is one line in a window of 1024 px or more, two at the most in a narrower one, and inside its view at every width', {w: s['chart'] for w, s in seen.items() if s['chart'][0] > (1 if w >= 1024 else 2) or s['chart'][1:] != [True] * 2}, {})
        check('... the tab rows of the main area and of the panel end at one line', {w: s['lines'] for w, s in seen.items() if s['lines'] != [True] * 2}, {})
        check('... every tab is there, none cut or scrolled away, and the page is no wider than its window', {w: (s['tabs'], s['none']) for w, s in seen.items() if (s['tabs'], s['none']) != ([True] * 2, True)}, {})
        check('... the chain’s settings stand in the row in a wide window, and under one button in a narrow one', (seen[1600]['inRow'], seen[900]['inRow']), (True, False))
        await page.size(1100, 900)
        await page.ev('window.__frames(4).then(() => 1)')
        await page.click('#nzChainSum')
        await page.need(f"({SHOWN})('nzChainDir')", 'the chain’s settings under their button')
        says = await page.js("[document.getElementById('nzChainSumText').textContent, document.getElementById('nzChainSum').getAttribute('aria-expanded'), document.activeElement.id]")
        await page.choose('#nzChainDir', 'up')
        await page.key('Escape')
        shut = await page.js(f"[({SHOWN})('nzChainDir'), document.activeElement.id, document.getElementById('nzChainSumText').textContent]")
        check('... the button says what is set, opens them with the keyboard at the first, and Escape shuts them and gives the button the keyboard back', (says, shut), lambda v: v[0][0].startswith('daughters') and v[0][1:] == ['true', 'nzChainDir'] and v[1][:2] == [False, 'nzChainSum'] and v[1][2].startswith('parents'))
        await page.choose('#nzChainDir', 'down')

        # ------------------------------------------------------ the panel's tabs and its handle
        await page.size(1280, 900)
        fits = []
        for w in ('', '520px', '400px', '360px', '330px'):
            await page.ev(f"document.getElementById('nz').style.{'setProperty' if w else 'removeProperty'}('--nz-panel-width'{', ' + json.dumps(w) if w else ''}); window.__frames(4).then(() => 1)")
            fits.append(await page.js("(() => { const t = document.querySelector('.nz-tablist'), f = document.getElementById('nzFold').getBoundingClientRect(), p = document.querySelector('.nz-panel').getBoundingClientRect(), last = t.lastElementChild.getBoundingClientRect(); return [t.scrollWidth <= t.clientWidth + 1, last.right <= f.left + 1, f.right <= p.right + 0.5]; })()"))
        await page.ev("document.getElementById('nz').style.removeProperty('--nz-panel-width'); 1")
        check('the panel’s tabs, six of them and the button that folds it, fit side by side as it opens and dragged to 520, 400, 360 and 330 px', fits, [[True] * 3] * 5)
        steps = await page.js("""(async () => { const h = document.getElementById('nzResize');
          const step = async (key, n) => { for (let i = 0; i < n; i++) h.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            await window.__frames(4); return [ENSDFPage.state.panelWidth, Math.round(document.querySelector('.nz-main').getBoundingClientRect().width)]; };
          const out = { wide: await step('ArrowLeft', 60), narrow: await step('ArrowRight', 80), room: innerWidth };
          h.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await window.__frames(4); out.own = Math.round(document.querySelector('.nz-panel').getBoundingClientRect().width); return out; })()""")
        check('the panel’s handle, stepped with the arrow keys, stops where a drag does: the chart keeps 360 px, and the panel 330 px; a double click gives it its own width back',
              (steps['wide'], steps['narrow'][0], steps['own']), ([steps['room'] - 360, 360], 330, 440))
        # Folded away, and brought back, by the button and by the keyboard.
        await page.click('#nzFold')
        await page.ev('window.__frames(4).then(() => 1)')
        folded = await page.js("[document.querySelector('.nz-panel').getClientRects().length, Math.round(document.querySelector('.nz-main').getBoundingClientRect().width) === innerWidth, document.activeElement.id, document.getElementById('nzUnfold').hidden]")
        await page.key('Enter')
        await page.ev('window.__frames(4).then(() => 1)')
        back = await page.js("[document.querySelector('.nz-panel').getClientRects().length, document.activeElement.id, document.getElementById('nzUnfold').hidden]")
        check('the panel folds away, the chart takes its room, and the button that brings it back has the keyboard', (folded, back), ([0, True, 'nzUnfold', False], [1, 'nzFold', True]))

        # ------------------------------------------------------ the panel's tabs filled
        for name, texts in (('levels', ['286 levels', 'Show all']), ('radiation', ['1332.492', '1173.228']), ('datasets', ['Adopted levels, gammas', '60CO IT DECAY'])):
            await page.click(f'#nzTabs [data-tab="{name}"]')
            pane = f"document.querySelector('[data-pane={name}]').textContent"
            check(f'the {name} tab fills for 60Co', await page.until(f"{json.dumps(texts)}.every((t) => {pane}.includes(t))", tries=80), True)
        check('layout: no error reached the console', page.errors, [])


# ------------------------------------------------------------------ inventory
NOW = "(k) => { const m = /^([\\\\d.]+)(?:×10(−?\\\\d+))?$/.exec(document.querySelector(`#nzPaneInventory .nz-inv-now[data-key=\"${k}\"]`).textContent.trim()); return m ? +m[1] * Math.pow(10, m[2] ? +m[2].replace('−', '-') : 0) : null; }".replace('\\\\', '\\')
INV_READ = f"""(() => {{ const q = (s) => document.querySelector(s), box = q('#nzInvSum');
  return {{ box: box ? box.checked : null, at: q('#nzInvAt').textContent, unit: q('#nzPaneInventory .nz-inv-table thead th:last-child').textContent, v: ({NOW})('84,210,0'),
    title: [...document.querySelectorAll('#nzInvChart svg > text')].map((t) => t.textContent).find((t) => t.includes('(') && !t.startsWith('Time')), note: q('#nzInvNotes').textContent.includes('Integrated over time') }}; }})()"""
INV_LINES = "document.querySelectorAll('#nzInvChart path').length"


async def inventory_of(page, name, view='chain'):
    await page.goto(f'{BASE}#{name};view={view};tab=inventory')
    await page.need("!!document.querySelector('#nzPaneInventory .nz-inv-table input')", f'the inventory of {name}')


async def part_inventory():
    async with tab() as page:
        await inventory_of(page, '238U')
        await page.need(f'{INV_LINES} >= 20', 'the lines of the 238U chain')
        first = await page.js("""[document.querySelectorAll('#nzPaneInventory .nz-inv-table tbody tr').length, document.querySelector('#nzPaneInventory input[data-key="92,238,0"]').value]""")
        check('the Inventory tab draws the 238U chain over time, the start with 1 Bq', (first[0] >= 20, first[1]), (True, '1'))
        full = await page.js(f"[{FULL_BOXES}, +document.querySelector('#nzChainSvg .nz-node[data-key=\"92,238,0\"] .nz-level').getAttribute('height') > 39]")
        check('... and fills the start’s box, alone, as a bucket', full, [['92,238,0'], True])
        await page.choose('#nzPaneInventory select[data-key="88,226,0"]', 'g')
        await page.retype('#nzPaneInventory input[data-key="88,226,0"]', '1')
        ra = "document.querySelector('#nzPaneInventory .nz-inv-now[data-key=\"88,226,0\"]').textContent.trim()"
        await page.until(f"{ra}.startsWith('3.66×10')")
        check('1 g of 226Ra is 3.66E10 Bq at the start (the curie: 1 g of radium)', await page.ev(ra), lambda t: t.startswith('3.66×10'))
        await page.choose('#nzInvQty', 'total')
        await page.need("document.querySelector('#nzInvChart svg').textContent.includes('Total emitted energy (MeV/s)')", 'the chart of the energy given off')
        # A point on a line: a vertex of its path, in the window.
        at = await page.js("""(() => { const svg = document.querySelector('#nzInvChart svg');
          const line = [...svg.querySelectorAll('path')].find((p) => p.getAttribute('stroke-width') === '2' && p.getAttribute('d').length > 200);
          const pts = line.getAttribute('d').split(/[ML]/).filter(Boolean).map((p) => p.split(',').map(Number)), mid = pts[Math.floor(pts.length * 0.6)];
          svg.scrollIntoView({ block: 'nearest' }); const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return [r.left + mid[0] * r.width / vb.width, r.top + mid[1] * r.height / vb.height]; })()""")
        start = await page.ev("document.getElementById('nzInvAt').textContent")
        await page.move(at[0] - 2, at[1])
        await page.move(at[0], at[1])
        await page.need("!document.querySelector('.nz-inv-tip').hidden && !!document.querySelector('#nzChainSvg .nz-hot-ring')", 'the card over the chart and the ring in the chain')
        check('pointing at the chart: a card, the nearest member ringed in the chain, its boxes filled to that time', (await page.ev(f'{FULL_BOXES}.length >= 3'), await page.ev("document.getElementById('nzInvAt').textContent") != start), (True, True))
        # The table's values change with the cursor; its columns must not move.
        cols = "[...document.querySelectorAll('#nzPaneInventory .nz-inv-table tbody tr')].map((tr) => [...tr.children].map((td) => Math.round(td.getBoundingClientRect().left)).join(',')).concat([Math.round(document.querySelector('#nzPaneInventory .nz-inv-table').getBoundingClientRect().top)]).join(';')"
        r = await page.js("(() => { const r = document.querySelector('#nzInvChart svg').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
        places = set()
        for f in (0.2, 0.45, 0.7, 0.93):
            await page.move(r[0] + r[2] * f, r[1] + r[3] * 0.45)
            await page.ev('window.__frames(3).then(() => 1)')
            places.add(await page.ev(cols))
        await page.move(5, 5)
        await page.need("document.getElementById('nzInvAt').textContent", 'the table back at the start', start)
        places.add(await page.ev(cols))
        check('... and the table below keeps its columns and its place wherever the cursor is', len(places), 1)

        await page.hover('#nzPaneInventory .nz-inv-table tr[data-key="86,222,0"]')
        await page.need("!!document.querySelector('#nzChainSvg .nz-hot-ring')", 'the ring about 222Rn')
        check('pointing at a row of the table picks out its line and its box', await page.js("[[...document.querySelectorAll('#nzInvChart path')].filter((p) => p.getAttribute('stroke-width') === '3.5').length, document.querySelector('#nzChainSvg .nz-hot-ring').parentNode.dataset.key]"), [1, '86,222,0'])
        await page.move(5, 5)
        await page.click('#nzInvPlay')
        runs = await page.until("document.getElementById('nzInvPlay').textContent", 'Stop')
        await page.need("document.getElementById('nzInvPlay').textContent", 'the end of the run through', 'Run through')
        check('Run through takes the cursor from start to end', (runs, await page.ev('ENSDFPage.state.inv.cursor')), ('Stop', 240))
        f = await page.save('inventory', 'csv')
        rows = table(f['text'])
        head = next((i for i, r in enumerate(rows) if len(r) > 10), 0)
        check('the values save as CSV, after what they are of', (f['name'], f['bom'], len(rows) - head > 200, rows[:head], rows[head][:3]), lambda v: v[:3] == ('inventory-238U-total.csv', True, True) and any('226Ra' in c for r in v[3] for c in r) and v[4][0] == 'time (y)' and v[4][1].startswith('238U'))
        # The chart and the table change together, which is where Safari has a tab at its top.
        await page.ev("document.getElementById('nzPaneInventory').scrollTop = 200; 1")
        down = await page.js("document.getElementById('nzPaneInventory').scrollTop")
        await page.choose('#nzInvQty', 'Bq')
        await page.need("document.querySelector('#nzInvChart svg').textContent.includes('Activity (Bq)')", 'the chart of the activity')
        await page.ev('window.__frames(3).then(() => 1)')
        check('another quantity leaves the tab as far down as it was', (down > 100, await page.js("document.getElementById('nzPaneInventory').scrollTop")), (True, down))
        await page.click('#nzTabs [data-tab="nuclide"]')
        check('leaving the tab puts the boxes back', await page.until(f'{FULL_BOXES}.length', 0), 0)

        # ------------------------------------------------------ an energy integrated over time
        # 1 Bq of 210Po decays T½/ln 2 times in all, each time giving off its energy per decay.
        await inventory_of(page, '210Po')
        await page.choose('#nzInvQty', 'Bq')
        await page.need(f'{INV_LINES} > 0', 'the line of 210Po')

        async def shown(qty, title):
            await page.choose('#nzInvQty', qty)
            await page.need(f"(document.querySelector('#nzInvChart svg') || {{}}).textContent.includes({json.dumps(title)})", title)
            return await page.js(INV_READ)
        bq = await page.js(INV_READ)
        rate = await shown('total', 'Total emitted energy (MeV/s)')
        await page.click('#nzInvSum')
        await page.need("document.querySelector('#nzInvChart svg').textContent.includes('(MeV)')", 'the energy integrated')
        total = await page.js(INV_READ)
        watt = await shown('W', '(J)')
        f = await page.save('inventory', 'csv')
        kept = await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).inv.sum")
        again = await shown('Bq', 'Activity (Bq)')
        back = await shown('total', '(MeV)')
        want = await page.js("""(() => { const st = ENSDFPage.state, C = KVOT_ENSDF_CORE, r = st.chain.root, e = C.chainEmission(st.idx, r).v, per = e[0] + e[1] + e[2];
          const span = st.inv.end * { s: 1, min: 60, h: 3600, d: 86400, y: C.YEAR_S }[st.inv.unit]; return [per, (r.st.ts / Math.LN2) * -Math.expm1(-Math.LN2 * span / r.st.ts) * per]; })()""")
        check('an energy can be integrated over time: the box beside Show is there for the energies and the power, not for activity', (bq['box'], rate['box'], again['box']), (None, False, None))
        check('... per second, 1 Bq of 210Po gives off its energy per decay at the start', (rate['unit'], abs(rate['v'] / want[0] - 1) < 0.005), ('Emitted energy (MeV/s)', True))
        check('... integrated, the table shows the whole span: T½/ln 2 decays’ energy, in MeV', (total['at'], total['unit'], abs(total['v'] / want[1] - 1) < 0.005, total['note']), lambda v: 'first 104 days' in v[0] and '(MeV)' in v[1] and v[2:] == (True, True))
        check('... the power integrated is that energy in joules, and saves as its own CSV', (abs(watt['v'] / (want[1] * 1.602176634e-13) - 1) < 0.005, '(J)' in watt['unit'], f['name']), (True, True, 'inventory-210Po-W-integrated.csv'))
        check('... and the choice is remembered, through activity and back', (kept, back['box']), (True, True))
        check('inventory: no error reached the console', page.errors, [])


# -------------------------------------------------------------------- amounts
# Every column holds the widest thing it can show, measured to the fraction of
# a pixel: every shape numText() writes, every half-life in the release as it
# lays out, every name, the amount with its unit's menu.
FITS = """(async () => { await window.__frames(4);
  const C = KVOT_ENSDF_CORE, idx = ENSDFPage.state.idx, table = document.querySelector('#nzPaneInventory .nz-inv-table'), row = table.querySelector('tbody tr'), [, tdName, tdLife, tdIn, tdNow] = row.children;
  const shown = (e) => e.getClientRects().length > 0;
  const room = (td) => { const cs = getComputedStyle(td); return td.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.01; };
  /* How wide a cell's content lays out: its widest line, if it wraps. */
  const width = (td, html) => { const keep = [...td.childNodes]; td.innerHTML = html; const rg = document.createRange(); rg.selectNodeContents(td); const rs = [...rg.getClientRects()]; td.replaceChildren(...keep); return rs.length ? Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left)) : 0; };
  const sup = (s) => C.supRuns(s).map((r) => r.sup ? '<sup>' + r.t + '</sup>' : r.t).join('');
  const widest = (td, all) => Math.max(...all.map((s) => width(td, s)));
  const nums = []; for (const m of ['8.88', '1.96']) for (const e of ['5', '15', '100', '308']) nums.push(sup(m + '×10' + C.sup(e)), sup(m + '×10' + C.sup('−' + e)));
  const lives = new Set(), names = new Set();
  for (const n of idx.list) n.s.forEach((st, k) => { lives.add(EnsdfUI.lifeHtml(st)); const nm = C.name(n.z, n.a, k, n); names.add(`<a class="nz-nuc" href="#">${nm.mass ? '<sup>' + nm.mass + '</sup>' + nm.sym : nm.sym}</a>`); });
  const i = tdIn.querySelector('input'), s = tdIn.querySelector('select'), wrap = table.parentElement, pane = document.getElementById('nzPaneInventory');
  return { now: widest(tdNow, nums) <= room(tdNow), life: !shown(tdLife) || widest(tdLife, [...lives]) <= room(tdLife), name: widest(tdName, [...names]) <= room(tdName),
    amount: s.getBoundingClientRect().right - i.getBoundingClientRect().left <= room(tdIn), lives: shown(tdLife), under: shown(tdName.querySelector('.nz-inv-under') || document.head), scrolls: wrap.scrollWidth > wrap.clientWidth, bar: pane.offsetWidth - pane.clientWidth > 0 }; })()"""


async def part_amounts():
    async with tab() as page:
        await inventory_of(page, '41Ca', 'chart')
        ca, k = '20,41,0', '19,41,0'
        await page.ev(f"window.nzField = document.querySelector('#nzPaneInventory input[data-key=\"{ca}\"]'); 1")

        async def amount(key, text, pause=0.0):
            await page.retype(f'#nzPaneInventory input[data-key="{key}"]', text, pause)

        async def field(key):
            return await page.js(f"""(() => {{ const i = document.querySelector('#nzPaneInventory input[data-key="{key}"]'), s = document.querySelector('#nzPaneInventory select[data-key="{key}"]'), a = document.activeElement, kept = (ENSDFPage.state.amounts.get('{ca}') || {{}}).e || {{}};
              const said = i.getAttribute('aria-describedby'); return {{ text: i.value, same: i === window.nzField, bad: i.getAttribute('aria-invalid'), why: said ? (document.getElementById(said) || {{}}).textContent : '', unit: s.value,
                focus: a === i ? 'field' : a === s ? 'unit' : a.tagName, amount: (kept['{key}'] || []).slice(0, 2) }}; }})()""")

        async def came(key, value):
            await page.until(f"JSON.stringify((((ENSDFPage.state.amounts.get('{ca}') || {{}}).e || {{}})['{key}'] || []).slice(0, 2))", json.dumps(value, separators=(',', ':')), tries=40, pause=0.1)
        # An amount typed as a person types it, with pauses longer than those after which the
        # inventory is worked out again: the field keeps what was typed. (Drawn again, it showed
        # "6." as 6 and "6.21E" as nothing, so that 6.21E12 typed slowly became 12 Bq.)
        await amount(ca, '6.21E12', 0.4)
        await came(ca, [6210000000000, 'Bq'])
        slow = await field(ca)
        await amount(ca, '6,21e12', 0.4)
        await came(ca, [6210000000000, 'Bq'])
        comma = await field(ca)
        await amount(ca, 'abc')
        await page.key('Tab')
        await page.need(f"document.querySelector('#nzPaneInventory input[data-key=\"{ca}\"]').getAttribute('aria-invalid')", 'the mark on what is no number', 'true')
        bad = await field(ca)
        await amount(ca, '7')
        await page.key('Tab')
        await came(ca, [7, 'Bq'])
        away = await field(ca)
        await page.choose(f'#nzPaneInventory select[data-key="{k}"]', 'g')
        await amount(k, '2')
        await came(k, [2, 'g'])
        first = await field(k)
        await amount(k, '')
        await came(k, [])
        await amount(k, '3')
        await came(k, [3, 'g'])
        check('an amount typed slowly stays as typed, in the same field, which keeps the focus: 6.21E12 Bq of 41Ca', (slow['text'], slow['same'], slow['focus'], slow['amount']), ('6.21E12', True, 'field', [6.21e12, 'Bq']))
        check('... and with a decimal comma', (comma['text'], comma['amount']), ('6,21e12', [6.21e12, 'Bq']))
        check('... text that is no number is marked when left, with why, and the amount stays', (bad['text'], bad['bad'], bad['why'] != '', bad['amount']), ('abc', 'true', True, [6.21e12, 'Bq']))
        check('... Tab from a field just typed in stays on the unit, the mark gone', (away['focus'], away['bad'], away['amount']), ('unit', None, [7, 'Bq']))
        check('... and a unit picked before the amount is kept for it, and while the field is emptied for another', (first['unit'], first['amount'], (await field(k))['unit']), ('g', [2, 'g'], 'g'))

        # ------------------------------------------------------ the table's columns
        await inventory_of(page, '238U', 'chart')
        wide = await page.js(FITS)
        await page.ev("(() => { const h = document.getElementById('nzResize'); for (let i = 0; i < 8; i++) h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); return 1; })()")
        narrow = await page.js(FITS)
        four = ('now', 'life', 'name', 'amount')
        check('every value, half-life, name and amount fits its column, in the panel as it opens and at 330 px', ([wide[x] for x in four], [narrow[x] for x in four]), ([True] * 4, [True] * 4))
        check('... the table fits the panel at both, beside a scroll bar: in the narrow one the half-life stands under the name', (wide['bar'], wide['scrolls'], wide['lives'], narrow['scrolls'], narrow['lives'], narrow['under']), (True, False, True, False, False, True))

        # The time span of a chain is its own.
        await page.pick('226Ra')
        await page.need('ENSDFPage.state.inv.for', 'the chain of 226Ra', '88,226,0')
        await page.retype('#nzInvEnd', '321')
        await page.key('Tab')
        await page.need('ENSDFPage.state.inv.end', 'the span typed', 321)
        await page.pick('137Cs')
        await page.need('ENSDFPage.state.inv.for', 'the chain of 137Cs', '55,137,0')
        other = await page.ev("document.getElementById('nzInvEnd').value")
        await page.pick('226Ra')
        await page.need('ENSDFPage.state.inv.for', 'the chain of 226Ra again', '88,226,0')
        check('a time span given for one chain is not another’s, and is there again when the reader comes back to the first', (other, await page.ev("document.getElementById('nzInvEnd').value")), ('1000', '321'))
        check('amounts: no error reached the console', page.errors, [])


# -------------------------------------------------------------------- mixture
# A chain's amounts as they are kept, or the mixture's, each as "member amount unit"; the fields of the table, by member; the notes.
HELD = "(key) => { const one = ENSDFPage.state.amounts.get(key); return one ? Object.entries(one.e).map(([k, v]) => k + ' ' + v.slice(0, 2).join(' ')) : null; }"
FIELDS = "Object.fromEntries([...document.querySelectorAll('#nzPaneInventory .nz-inv-table tbody tr[data-key]')].filter((r) => r.querySelector('input')).map((r) => [r.dataset.key, r.querySelector('input').value + ' ' + r.querySelector('select').value]))"
NOTE = "(start) => ([...document.querySelectorAll('#nzInvNotes li')].filter((l) => !l.hidden).map((l) => l.textContent).find((t) => t.startsWith(start)) || '')"


async def held(page, key, want):
    return await page.until(f'({HELD})({json.dumps(key)})', want, tries=40, pause=0.1)


async def listed(page, text):
    """Lines put into the field for several nuclides, and added."""
    await page.click('#nzInvList')
    for i, line in enumerate(text.split('\n')):
        if i:
            await page.key('Enter')
        await page.type(line)
    await page.click('[data-on-click="nz:invAdd"]')


async def part_mixture():
    async with tab() as page:
        await inventory_of(page, '226Ra')
        await page.click('[data-on-click="nz:invOf"][data-value="mix"]')
        await page.need("!!document.getElementById('nzInvList')", 'the field for a list')
        await listed(page, 'Cs-137 5 MBq\n60Co 2,5 kBq\nSr-90 lots')
        got = await held(page, 'mix', ['55,137,0 5 MBq', '27,60,0 2.5 kBq'])
        check('several nuclides: a list is added line by line, and the line that cannot be read stays with why', (got, await page.js("[document.getElementById('nzInvList').value, document.getElementById('nzInvListBad').textContent.includes('Sr-90 lots'), document.getElementById('nzInvList').getAttribute('aria-invalid')]")), (['55,137,0 5 MBq', '27,60,0 2.5 kBq'], ['Sr-90 lots', True, 'true']))
        await page.choose('#nzInvQty', 'mol')
        await page.need("(document.querySelector('#nzInvChart svg') || {}).textContent.includes('Amount')", 'the chart of amounts')
        check('... and what is typed there and not added is still there when the tab is drawn anew', await page.ev("document.getElementById('nzInvList').value"), 'Sr-90 lots')
        await page.choose('#nzInvQty', 'Bq')

        # Taken out, and something else done before it is put back.
        await page.click('.nz-inv-out[data-key="55,137,0"]')
        out = await held(page, 'mix', ['27,60,0 2.5 kBq'])
        said = await page.ev("document.getElementById('nzUndoText').textContent")
        await page.retype('#nzInvList', '')
        await listed(page, 'Am-241 37 kBq')
        more = await held(page, 'mix', ['27,60,0 2.5 kBq', '95,241,0 37 kBq'])
        await page.click('[data-on-click="nz:undo"]')
        back = await held(page, 'mix', ['55,137,0 5 MBq', '27,60,0 2.5 kBq', '95,241,0 37 kBq'])
        check('a nuclide taken out comes back to its place by Undo, and one added meanwhile stays', (out, said, more, back), (['27,60,0 2.5 kBq'], '137Cs is taken out of the mixture.', ['27,60,0 2.5 kBq', '95,241,0 37 kBq'], ['55,137,0 5 MBq', '27,60,0 2.5 kBq', '95,241,0 37 kBq']))

        # Put in again by hand before Undo is pressed: the amount given last is the one that counts.
        await page.click('.nz-inv-out[data-key="55,137,0"]')
        await held(page, 'mix', ['27,60,0 2.5 kBq', '95,241,0 37 kBq'])
        await listed(page, 'Cs-137 1 g')
        await held(page, 'mix', ['27,60,0 2.5 kBq', '95,241,0 37 kBq', '55,137,0 1 g'])
        await page.click('[data-on-click="nz:undo"]')
        await page.need("document.getElementById('nzUndo').hidden", 'the line of Undo gone')
        check('... and one put in again meanwhile, with another amount, keeps that amount', sorted(await page.js(f'({HELD})("mix")')), ['27,60,0 2.5 kBq', '55,137,0 1 g', '95,241,0 37 kBq'])
        await page.retype('#nzPaneInventory input[data-key="55,137,0"]', '5 MBq')
        await page.until(f'({HELD})("mix").includes("55,137,0 5 MBq")', True, tries=40, pause=0.1)

        # A chain's amounts cleared, and another chain on show by the time they are put back.
        await inventory_of(page, '226Ra')
        await page.click('[data-on-click="nz:invOf"][data-value="chain"]')
        await page.need("!!document.querySelector('#nzPaneInventory input[data-key=\"88,226,0\"]')", 'the chain of 226Ra')
        await page.retype('#nzPaneInventory input[data-key="88,226,0"]', '5 MBq')
        await held(page, '88,226,0', ['88,226,0 5 MBq'])
        await page.click('[data-on-click="nz:invClear"]')
        said = await page.ev("document.getElementById('nzUndoText').textContent")
        await page.pick('238U')
        await page.need("!!document.querySelector('#nzPaneInventory input[data-key=\"92,238,0\"]')", 'the chain of 238U')
        await page.retype('#nzPaneInventory input[data-key="92,238,0"]', '3 g')
        await held(page, '92,238,0', ['92,238,0 3 g'])
        await page.click('[data-on-click="nz:undo"]')
        told = await page.until("document.getElementById('failureBanner').textContent.includes('What was taken out is back where it was.')", True, tries=40, pause=.05)
        check('Undo puts amounts back into the chain they were cleared from, whatever is on show by then, and says so where that is another', (said, told, await held(page, '88,226,0', ['88,226,0 5 MBq']), await page.js(f'({HELD})("92,238,0")'), (await page.js(FIELDS))['92,238,0']), ('Every amount of the 226Ra chain is cleared.', True, ['88,226,0 5 MBq'], ['92,238,0 3 g'], '3 g'))

        # Units that are read and are not among those that the menu offers.
        units = []
        for text, unit in (('5 kCi', 'kCi'), ('1 EBq', 'EBq'), ('5 dpm', 'dpm'), ('2 t', 't'), ('3 kmol', 'kmol')):
            await page.retype('#nzPaneInventory input[data-key="92,238,0"]', text)
            await held(page, '92,238,0', [f'92,238,0 {text}'])
            await page.key('Tab')
            units.append(((await page.js(FIELDS))['92,238,0'], await page.js("document.querySelector('#nzPaneInventory select[data-key=\"92,238,0\"]').selectedOptions[0].parentNode.label")))
        await page.click('[data-on-click="nz:invAxis"][data-value="ylin"]')
        check('a unit that the menu does not offer is put into it: kCi, EBq, dpm, t and kmol', (units, (await page.js(FIELDS))['92,238,0']), ([('5 kCi', 'Activity'), ('1 EBq', 'Activity'), ('5 dpm', 'Activity'), ('2 t', 'Mass'), ('3 kmol', 'Amount')], '3 kmol'))
        await page.click('[data-on-click="nz:invAxis"][data-value="ylog"]')

        # What is not followed, and what only a limit is known of.
        notes = {}
        for name, start in (('257Es', 'Not every decay'), ('185Pb', 'A way of decay'), ('252Cf', 'What a fission'), ('248Bk', 'The database has only a limit'), ('60Co', 'Not every decay')):
            await inventory_of(page, f'{name};life=all')
            notes[name] = await page.js(f'({NOTE})({json.dumps(start)})')
        check('decays that go where the database does not say are told of: 257Es, of which none is followed, and 60Co, of which all are', (notes['257Es'], notes['60Co']), lambda v: '257Es (none is)' in v[0] and v[1] == '')
        check('... and what stands in for a percentage that is not there, and fission', (notes['185Pb'], notes['252Cf']), lambda v: '185Pb (ε as 66 %)' in v[0] and '3.1 % of the decays of 252Cf' in v[1])
        check('... and a half-life of which the database has only a limit, which is taken for the half-life itself', notes['248Bk'], 'The database has only a limit of the half-life of these, and it is taken as it stands: 248Bk (> 9 y).')

        # An address with amounts: a stable nuclide has none in becquerel.
        await page.goto(f'{BASE}#226Ra;tab=inventory;db=261207;amounts=226Ra:1MBq,206Pb:5,210Pb:2kBq')
        await page.need("!!document.querySelector('#nzPaneInventory .nz-inv-table input')", 'the inventory of a link')
        fields = {k: v for k, v in (await page.js(FIELDS)).items() if not v.startswith(' ')}
        check('an address that gives a stable nuclide an activity has it told, and shows it nowhere', (fields, await page.ev("document.getElementById('failureBanner').textContent.includes('could not be read: 206Pb:5')")), ({'88,226,0': '1 MBq', '82,210,0': '2 kBq'}, True))

        # An isomer is kept with the energy of its level: where another database had counted it as the second, it is the first here.
        await page.click('[data-on-click="nz:invOf"][data-value="mix"]')
        await page.need("document.querySelectorAll('.nz-inv-out').length", 'the mixture', 3)
        await listed(page, 'Tc-99m 1 GBq')
        await page.need("document.querySelectorAll('.nz-inv-out').length", 'the isomer in it', 4)
        tc = [await page.js("ENSDFPage.state.amounts.get('mix').e['43,99,1']")]
        await page.retype('#nzPaneInventory input[data-key="43,99,1"]', '2 GBq')
        await page.until(f'({HELD})("mix").includes("43,99,1 2 GBq")', True, tries=40, pause=0.1)
        tc.append(await page.js("ENSDFPage.state.amounts.get('mix').e['43,99,1']"))
        await page.ev("(() => { const { e } = ENSDFPage.state.amounts.get('mix'); e['43,99,2'] = e['43,99,1']; delete e['43,99,1']; })(); 1")
        await page.choose('#nzInvQty', 'mol')
        await page.need("(document.querySelector('#nzInvChart svg') || {}).textContent.includes('Amount')", 'the chart of amounts')
        check('an isomer’s amount is kept with the energy of its level, and is that isomer’s whatever number another database gave it', (tc, (await page.js(FIELDS)).get('43,99,1')), ([[1, 'GBq', '142.6836'], [2, 'GBq', '142.6836']], '2 GBq'))
        await page.choose('#nzInvQty', 'Bq')
        await page.click('.nz-inv-out[data-key="43,99,1"]')
        await page.need("document.querySelectorAll('.nz-inv-out').length", 'the isomer out of it', 3)

        # A database that has none of them.
        await page.click('[data-on-click="nz:invOf"][data-value="mix"]')
        await page.need("document.querySelectorAll('.nz-inv-out').length", 'the mixture', 3)
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64())
        lost = await page.until("(() => { const p = [...document.querySelectorAll('#nzPaneInventory p')].find((x) => x.textContent.startsWith('Not counted')); return p ? p.textContent.replace(/\\s/g, ' ') : ''; })()", 'Not counted: 5 MBq of 137Cs (not in this database), 2.5 kBq of 60Co (not in this database), 37 kBq of 241Am (not in this database).')
        check('in a database with none of its nuclides, a mixture says so and is not empty', (lost, await held(page, 'mix', ['55,137,0 5 MBq', '27,60,0 2.5 kBq', '95,241,0 37 kBq'])), ('Not counted: 5 MBq of 137Cs (not in this database), 2.5 kBq of 60Co (not in this database), 37 kBq of 241Am (not in this database).', ['55,137,0 5 MBq', '27,60,0 2.5 kBq', '95,241,0 37 kBq']))
        check('mixture: no error reached the console', page.errors, [])


# ----------------------------------------------------------------------- when
ANSWER = "document.getElementById('nzInvAnswer').textContent"


async def part_when():
    async with tab() as page:
        await inventory_of(page, '137Cs')
        cs = '55,137,0'

        async def amount(text, key=cs):
            await page.retype(f'#nzPaneInventory input[data-key="{key}"]', text)
            await page.need(f'({HELD})({json.dumps(key)})', text, [f'{key} {text}'])

        async def at(text, line):
            await page.retype('#nzInvTime', text)
            await page.need("document.getElementById('nzInvAt').textContent", line, line)

        async def asked(of, value, want):
            await page.ev(f"(() => {{ const s = document.getElementById('nzInvAskOf'); s.value = [...s.options].find((o) => o.textContent === {json.dumps(of)}).value; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(); 1")
            await page.retype('#nzInvAskValue', value)
            got = await page.until(ANSWER, want, tries=30, pause=0.2)
            check(f'when is {of} {value or "greatest"}? {want}', got, want)
        await amount('1 PBq')
        await at('1500', 'At 1500 years:')
        await page.until(f'({NOW})("{cs}") > 0.1', tries=20)
        check('1 PBq of 137Cs is 0.97 Bq after 1500 years, a part in 10^15 of what there was', [await page.js(f'({NOW})("{cs}")'), await page.js(f'({NOW})("56,137,0")')], lambda v: abs(v[0] / (1e15 * 2 ** (-1500 / 30.08)) - 1) < 0.01 and v[1] == 0)
        await page.click('#nzInvAsk summary')
        await page.need("document.getElementById('nzInvAsk').open", 'the question')
        await asked('137Cs', '1 Bq', '137Cs is 1 Bq after 1499 y. It is greatest at the start: 1015 Bq.')
        await asked('137Cs', '1 PBq', '137Cs is 1015 Bq at the start, when it is greatest.')
        await asked('137Cs', '2 PBq', '137Cs is never 2×1015 Bq. It is greatest at the start: 1015 Bq.')
        await asked('137Cs', '1e-12 Bq', '137Cs is 10−12 Bq after 2698 y. That is less than one atom of it. It is greatest at the start: 1015 Bq.')
        # 94.7 % of the decays make it, and it lives 2.552 min: 2.552 log2(1 / (1 - 0.5 / 0.947)); 30.08 log2(0.947 / 0.5) on its way down.
        await asked('137mBa', '0.5 PBq', '137mBa is 5×1014 Bq after 2.764 min, on its way up, and after 27.72 y, on its way down. It is greatest after 57.58 min: 9.47×1014 Bq.')
        await page.choose('#nzInvQty', 'mol')
        await asked('the total', '', 'The total is 2.27 mol all the time.')
        # 30.08 log2(1 / (1 - 1 / 2.274)).
        await asked('137Ba', '1 mol', '137Ba is 1 mol after 25.14 y. It goes on growing, toward 2.27 mol.')
        await asked('137Ba', '3 mol', '137Ba is never 3 mol. It goes on growing, toward 2.27 mol.')

        # What its half-life's uncertainty makes: in the activity of a gram, with the other sign, and in the mass of an activity.
        said = "(document.getElementById('nzInvUnc').hidden ? '' : document.getElementById('nzInvUnc').textContent)"
        await page.choose('#nzInvQty', 'Bq')
        await amount('1 g')
        await at('1', 'At 1 year:')
        of_mass = await page.until(said, 'By then the uncertainty of its half-life makes 0.29 % of 137Cs, besides that of its amount.', tries=20)
        await at('0', 'At the start:')
        at_once = await page.until(said, 'The uncertainty of its half-life makes 0.3 % of 137Cs, besides that of its amount.', tries=20)
        await page.choose('#nzInvQty', 'g')
        await amount('1 MBq')
        await at('1', 'At 1 year:')
        of_bq = await page.until(said, 'By then the uncertainty of its half-life makes 0.31 % of 137Cs, besides that of its amount.', tries=20)
        await amount('2 g')
        same = await page.until(said, 'By then the uncertainty of its half-life makes 6.9×10−3 % of 137Cs, besides that of its amount.', tries=20)
        check('the uncertainty of the half-life is in the activity of a gram from the start, less what the decay adds, in the mass of an activity more, and in a mass of a mass by the decay alone', [re.findall(r'makes (\S+) %', t) for t in (of_mass, at_once, of_bq, same)], [['0.29'], ['0.3'], ['0.31'], ['6.9×10−3']])

        # A day typed at the keyboard: a date is a whole one, of the year 2, long before it is the one that is meant.
        await page.choose('#nzInvQty', 'Bq')
        await amount('1 MBq')
        await page.ev("document.getElementById('nzInvDates').open = true; 1")
        day = "[document.getElementById('nzInvDay').value, document.getElementById('nzInvDay') === window.nzDay, document.activeElement === window.nzDay, (ENSDFPage.state.amounts.get('55,137,0') || {}).d || '']"
        await page.ev("(() => { window.nzDay = document.getElementById('nzInvDay'); nzDay.focus(); nzDay.value = '2019-03-01'; nzDay.dispatchEvent(new Event('change', { bubbles: true })); })(); 1")
        await page.need("ENSDFPage.state.amounts.get('55,137,0').d", 'the day kept', '2019-03-01T12:00')
        for _ in range(3):
            await page.key('ArrowUp')
            # Longer than the inventory waits before it is worked out anew.
            await page.ev('new Promise((done) => setTimeout(done, 400))')
        up = await page.js(day)
        moved = [b - a for a, b in zip((2019, 3, 1), map(int, up[0].split('-')))]
        check('three presses of an arrow in a date are three days, months or years, in the same field, which keeps the keyboard', (sorted(moved), up[1:3], up[3] == f'{up[0]}T12:00'), ([0, 0, 3], [True, True], True))
        # Safari tells of what is typed at once, and of a change first when the field is left.
        kept = "(ENSDFPage.state.amounts.get('55,137,0') || {}).d || ''"
        typed = []
        for field, value, want in (('nzInvDay', '2018-05-04', '2018-05-04T12:00'), ('nzInvDayAt', '08:30', '2018-05-04T08:30'), ('nzInvDayAt', '', '2018-05-04T12:00')):
            await page.ev(f"(() => {{ const f = document.getElementById('{field}'); f.value = '{value}'; f.dispatchEvent(new Event('input', {{ bubbles: true }})); }})(); 1")
            typed.append(await page.until(kept, want, tries=20))
        check('... and a day, and a time of day, are taken as they are typed, without the word that comes when the field is left; a time taken away is noon', typed, ['2018-05-04T12:00', '2018-05-04T08:30', '2018-05-04T12:00'])
        await page.ev("document.getElementById('nzInvDayAt').value = '12:00'; 1")
        for i in (2, 20, 202):   # the year on its way to 2026
            await page.ev(f"nzDay.value = '{i:04d}-12-26'; nzDay.dispatchEvent(new Event('change', {{ bubbles: true }})); 1")
            await page.ev('new Promise((done) => setTimeout(done, 300))')
        await page.ev("(() => { nzDay.value = '2019-03-01'; nzDay.dispatchEvent(new Event('change', { bubbles: true })); const on = document.getElementById('nzInvOn'); on.value = '2026-12-26'; on.dispatchEvent(new Event('change', { bubbles: true })); })(); 1")
        line = await page.until("document.getElementById('nzInvAt').textContent", 'On 2026-12-26 12:00, 7.822 y after the day the amounts are of:')
        value = await page.js(f'({NOW})("{cs}")')
        check('... and by the days 1 MBq of 137Cs of 2019-03-01 is 0.835 MBq on 2026-12-26, in fields that were never drawn anew', (line, abs(value / 835e3 - 1) < 1e-3, (await page.js(day))[1], await page.ev("document.getElementById('nzInvTime').value"), await page.ev("document.getElementById('nzInvDateSay').textContent")), ('On 2026-12-26 12:00, 7.822 y after the day the amounts are of:', True, True, '', 'By this computer’s own clock, summer time counted.'))

        # Relative to the start: as long as there is any of it.
        await inventory_of(page, '226Ra')
        await page.choose('#nzInvQty', 'ratio')
        await page.click('#nzInvAsk summary')
        await page.need("document.getElementById('nzInvAsk').open", 'the question')
        await asked('222Rn', '0.5', '222Rn is 0.5 after 3.822 d. It goes on growing, toward 1.')

        # A linear axis has no start to be typed: the one of the logarithmic axis is not in the way of its end.
        await page.retype('#nzInvFrom', '10')
        await page.key('Tab')
        await page.need('ENSDFPage.state.inv.from', 'the start of the logarithmic axis', 10)
        await page.click('[data-on-click="nz:invAxis"][data-value="xlin"]')
        await page.need("!document.getElementById('nzInvFrom')", 'the linear axis')
        await page.retype('#nzInvEnd', '5')
        await page.key('Tab')
        end = await page.until('ENSDFPage.state.inv.end', 5, tries=20)
        check('on a linear axis the end typed is the end, whatever start the logarithmic one had', (end, await page.ev("document.getElementById('nzInvEnd').value")), (5, '5'))
        await page.click('[data-on-click="nz:invAxis"][data-value="xlog"]')
        await page.need("!!document.getElementById('nzInvFrom')", 'the logarithmic axis')

        # A link's span is for the visit; what is typed of it is kept with the unit that it is in.
        own = "(JSON.parse(localStorage.getItem('kvot-ensdf-v1') || '{}').inv || {})"
        await page.goto(f'{BASE}#60Co;tab=inventory;until=50;unit=d')
        await page.need("ENSDFPage.state.inv.end === 50 && !!document.getElementById('nzInvEnd')", 'the span of a link')
        before = await page.js(f'(({{ end, unit }}) => [end, unit])({own})')
        await page.retype('#nzInvEnd', '20')
        await page.key('Tab')
        await page.need(f'{own}.end', 'the end typed is kept', 20)
        check('the end typed into a link’s span is kept with the unit it is in, and the link’s own is not', (before, await page.js(f'(({{ from, end, unit, for: of }}) => [from, end, unit, of])({own})')), ([5, 'y'], [0, 20, 'd', '27,60,0']))
        check('when: no error reached the console', page.errors, [])


# -------------------------------------------------------------------- parents
PARENTS = "(() => { const dt = [...document.querySelectorAll('#nzPaneNuclide dt')].find((d) => d.textContent.trim() === 'Parents'); return dt && dt.nextElementSibling; })()"
HERE = "(() => { const b = document.querySelector('#nzPaneNuclide .nz-chainhere button'); return b && b.getClientRects().length ? b.textContent.trim() : null; })()"
TAB = "document.getElementById('nzTabChain').textContent.replace(/\\s+/g, ' ').trim()"


async def part_parents():
    async with tab() as page:
        await page.goto(BASE + '#36Cl')
        check('a nuclide nothing decays to says so (36Cl)', await page.ev(f'{PARENTS}.textContent'), 'none: nothing in this database decays to it')
        await page.pick('Ra-226')
        items = await page.js(f"[[...{PARENTS}.querySelectorAll('li')].map((li) => li.textContent), [...{PARENTS}.querySelectorAll('a.nz-nuc')].map((a) => a.getAttribute('href')), {PARENTS}.querySelectorAll('a.nz-nuc sup').length]")
        check('the Nuclide tab lists the parents of 226Ra by mode, the longest-lived first, each with its share', items[0], ['α ← 230Th 100 %', 'EC ← 226Ac 17 %', 'β− ← 226Fr 100 %'])
        check('... each a link, its mass number set as <sup>', items[1:], [['#230Th', '#226Ac', '#226Fr'], 3])
        await page.ev(OVERLAYS)
        await page.choose('#nzChainDir', 'up')
        await page.need('window.__over.length > 0', 'the parents on the chart')
        over = await page.js("""(() => { const o = window.__over[window.__over.length - 1]; return [[88226, 90230, 92234, 92238].map((id) => o.cells.has(id)), o.arrows.filter((a) => a.z1 === 88 && a.n1 === 138).map((a) => `${a.z0},${a.n0}`).sort(),
          JSON.parse(localStorage.getItem('kvot-ensdf-v1')).chainOpt.dir, !!document.querySelector('#nzPaneNuclide .nz-card, #nzChainMini')]; })()""")
        check('the chain set to parents: the view tab says so', await page.ev(TAB), 'Parents of 226Ra')
        check('... the chart rings 226Ra, 230Th, 234U and 238U, and draws an arrow into 226Ra from each parent', over[:2], [[True] * 4, ['87,139', '89,137', '90,140']])
        check('... the setting is kept, and the Nuclide tab carries no chain card of its own', over[2:], ['up', False])

        await page.click('#nzViews [data-view="chain"]')
        await page.need(f'{CHAIN} > 0', 'the parents drawn')
        pv = await page.js("""(() => { const svg = document.getElementById('nzChainSvg'), view = document.querySelector('.nz-chain-scroll').getBoundingClientRect(), across = svg.parentElement.getBoundingClientRect();
          const ra = svg.querySelector('.nz-node[data-key="88,226,0"] rect').getBoundingClientRect(), all = svg.getBoundingClientRect();
          const cells = (z, a, k) => { const l = document.querySelector(`#nzChainTable a[data-z="${z}"][data-a="${a}"][data-k="${k}"]`); return l ? [...l.closest('tr').children].map((td) => td.textContent.trim()) : null; };
          return { raInView: ra.top >= view.top - 1 && ra.bottom <= view.bottom + 1 && ra.bottom > (all.top + all.bottom) / 2, whole: all.left >= across.left - 1 && all.right <= across.right + 1 && all.top >= view.top - 1 && all.bottom <= view.bottom + 1,
            head: [document.querySelector('#nzChainTable caption').textContent, ...[...document.querySelectorAll('#nzChainTable thead th')].map((th) => th.textContent)], ac: cells(89, 226, 0), u: cells(92, 238, 0), note: document.getElementById('nzChainNote').textContent,
            ear: svg.querySelector('.nz-node[data-key="92,238,0"]').getAttribute('aria-label') }; })()""")
        keys = await page.js(NODES)
        check('the parents of 226Ra are drawn: 230Th, 234U, 238U, 226Ac and 226Fr', {'90,230,0', '92,234,0', '92,238,0', '89,226,0', '87,226,0'} <= set(keys), True)
        check('... but not 226Th, where 226Ac’s other branch goes, which never reaches 226Ra', '90,226,0' in keys, False)
        check('... no label on a box, and the view opens with the whole drawing in it, 226Ra in its lower half', ((await page.js(CLASHES))[0], pv['whole'], pv['raInView']), (0, True, True))
        check('the table gives the share of each member’s decays that reaches 226Ra', (pv['head'][0], pv['head'][3:], pv['ac'][3], pv['u'][3]), lambda v: v[0].endswith('Share: how much of each one’s decays reaches 226Ra.') and v[1:] == (['Decays toward 226Ra by', 'Share'], '17 %', '100 %'))
        await page.hover('#nzChainSvg .nz-node[data-key="92,238,0"]')
        await page.need("document.getElementById('nzTip').hidden", 'the card of 238U', False)
        check('... and so do a box’s card and what is said of it', (await page.ev("document.getElementById('nzTip').textContent"), pv['ear']), lambda t: '100 % of its decays reach 226Ra' in t[0] and '100 % of its decays reach radium-226' in t[1])
        await page.move(5, 5)
        check('... and the note says only the branches that lead to it are drawn', 'Only the branches that lead to it are drawn' in pv['note'], True)
        await page.choose('#nzMinLife', '1y')
        y1 = await page.js(f"[{NODES}, {LABELS}, ENSDFPage.state.chain.nodes.filter((n) => n !== ENSDFPage.state.chain.root && !(n.st.ts >= 31557600)).length, document.getElementById('nzChainNote').textContent]")
        check('T½ ≥ 1 y: the parents of 226Ra keep 230Th, 234U, 238U, 238Pu and 242Pu, and none that lives less', ({'90,230,0', '92,234,0', '92,238,0', '94,238,0', '94,242,0'} <= set(y1[0]), y1[2]), (True, 0))
        check('... 238U goes to 234U by an arrow marked via 234Th, 234mPa', 'via 234Th, 234mPa' in y1[1], True)
        check('... and the note names what was left out, the nearest first: 226Fr, and 238Pa (2.3 min, nothing drawn above it)', ('Left out, as members that live less than 1 y: 226Fr' in y1[3], '238Pa' in y1[3]), (True, True))
        await page.choose('#nzMinLife', 'iso')
        await node(page, '92,234,0')
        check('a box among the parents opens that member, and the chain keeps its start', await page.js('[...window.__now().slice(0, 2), ENSDFPage.state.chain.up]'), ['92,234,0', '88,226,0', True])
        files = [(await page.save('chain', how))['name'] for how in ('svg', 'png', 'csv')]
        check('... and the parents save as SVG, PNG and CSV', files, ['parents-226Ra.svg', 'parents-226Ra.png', 'parents-226Ra.csv'])

        # ------------------------------------------------------ the start of the chain, or its end, moved
        # A member opened from the chain leaves the chain as it is, on the chart as well; the Nuclide
        # tab's button makes the member the start of the chain, or, going up, its end.
        async def now():
            return (await page.js('window.__now().slice(0, 2)')) + [await page.ev(HERE)]

        async def press():
            await page.click('#nzPaneNuclide .nz-chainhere button')
            await page.need('window.__key(ENSDFPage.state.root) === window.__key(ENSDFPage.state.sel)', 'the chain moved')

        async def turned(way):
            await page.choose('#nzChainDir', way)
            await page.ev('window.__frames(2).then(() => 1)')
        on_chart = "((id) => !!window.__over.length && !!window.__over[window.__over.length - 1] && window.__over[window.__over.length - 1].cells.has(id))"
        member = await now()
        await press()
        check('a parent opened from the chain has “End the chain here” on the Nuclide tab, which draws its parents and then is gone',
              (member, await now(), await page.ev(TAB)), (['92,234,0', '88,226,0', 'End the chain here'], ['92,234,0', '92,234,0', None], 'Parents of 234U'))
        await page.pick('U-238')
        await turned('down')
        start = await now()
        await node(page, '92,234,0')
        check('going down, the start of the chain has no such button, and a member has “Start the chain here”', (start, await now(), await page.ev(TAB)),
              (['92,238,0', '92,238,0', None], ['92,234,0', '92,238,0', 'Start the chain here'], 'Decay chain 238U'))
        await page.click('#nzViews [data-view="chart"]')
        check('... on the chart the member is picked out, the chain of 238U still drawn and the button still there', (await now(), await page.js(f'[92238, 92234].map({on_chart})')), (['92,234,0', '92,238,0', 'Start the chain here'], [True, True]))
        await press()
        await page.ev('window.__frames(2).then(() => 1)')
        moved = (await now(), await page.ev('ENSDFPage.state.view'), await page.ev(TAB), await page.js(f'[92238, 92234, 82206].map({on_chart})'))
        await page.click('#nzViews [data-view="chain"]')
        keys = await page.js(NODES)
        check('... where it moves the start: the chain of 234U drawn on the chart, in the view tab and in the chain view', (moved, '92,234,0' in keys, '92,238,0' in keys), ((['92,234,0', '92,234,0', None], 'chart', 'Decay chain 234U', [False, True, True]), True, False))
        await node(page, '82,206,0')
        stable = await now()
        await turned('up')
        check('a stable member has no button going down (206Pb), and “End the chain here” going up', (stable, await now()), (['82,206,0', '92,234,0', None], ['82,206,0', '92,234,0', 'End the chain here']))
        await page.click('#nzChainTable a.nz-nuc[data-z="92"][data-a="238"]')
        await page.need('window.__key(ENSDFPage.state.sel)', '238U from the table', '92,238,0')
        check('a member opened from the chain’s table has the button as well', await now(), ['92,238,0', '92,234,0', 'End the chain here'])

        # ------------------------------------------------------ the inventory of the parents
        await page.pick('Ra-226')
        await page.click('#nzTabs [data-tab="inventory"]')
        await page.need("!!document.querySelector('#nzPaneInventory .nz-inv-table input')", 'the inventory of the parents')
        pi = await page.js("[document.getElementById('nzPaneInventory').textContent, [...document.querySelectorAll('#nzPaneInventory .nz-inv-table input')].filter((i) => i.value).length, document.getElementById('nzInvChart').textContent]")
        check('the Inventory tab takes the parents too, and none of them has an amount until one is given', (pi[1], 'amount' in pi[2]), (0, True))
        await page.choose('#nzPaneInventory select[data-key="90,230,0"]', 'g')
        await page.retype('#nzPaneInventory input[data-key="90,230,0"]', '1')
        await page.need(f'{INV_LINES} >= 2', 'the lines of 230Th and what grows in')
        r = await page.js("(() => { const s = document.querySelector('#nzInvChart svg'); s.scrollIntoView({ block: 'nearest' }); const r = s.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
        first = await page.ev("document.getElementById('nzInvAt').textContent")
        await page.move(r[0] + r[2] * 0.88, r[1] + r[3] * 0.45)
        # The table follows the pointer once the line over it says another time.
        await page.need(f"document.getElementById('nzInvAt').textContent !== {json.dumps(first)}", 'the time under the pointer')
        grown = await page.js(f"['88,226,0', '90,230,0'].map({NOW})")
        await page.move(5, 5)
        # Long after 1600 y, 226Ra stands in transient equilibrium with 230Th: A(Ra)/A(Th) = 1/(1 - 1600/75400) = 1.02.
        check('1 g of 230Th grows 226Ra in: thousands of years on, in equilibrium with it', (grown[1] > 1e8, 0.99 < grown[0] / grown[1] < 1.05), (True, True))
        await page.click('#nzTabs [data-tab="nuclide"]')
        await page.pick('Pb-206')
        up = await page.js(f'[{TAB}, ENSDFPage.state.chain.up, ENSDFPage.state.chain.nodes.length > 1]')
        await turned('down')
        check('a stable nuclide has parents (206Pb), and the setting beside the view tabs turns the chain back down, to nothing after it', (up, await page.js(f'[{TAB}, ENSDFPage.state.chain.up, ENSDFPage.state.chain.nodes.length]')),
              (['Parents of 206Pb', True, True], ['Decay chain 206Pb', False, 1]))
        check('parents: no error reached the console', page.errors, [])


# ----------------------------------------------------------------------- back
# Every place gone to is an entry in the browser's history: Back, beside the
# search, and the browser's own return to the one before as it was left -- the
# nuclide, the start of its chain, the view and the tab.
BACK = "[...window.__now(), document.getElementById('nzBack').disabled ? null : document.getElementById('nzBack').getAttribute('aria-label')]"


async def part_back():
    async with tab() as page:
        await page.goto(BASE + '#238U')
        check('there is nothing to go back to at first, and the button says so', await page.js("[document.getElementById('nzBack').disabled, document.getElementById('nzBack').getAttribute('aria-label')]"), [True, 'Back'])
        await page.click('#nzTabs [data-tab="inventory"]')
        await page.need("!!document.querySelector('#nzPaneInventory a.nz-nuc[data-z=\"88\"][data-a=\"226\"]')", 'the inventory of 238U')
        await page.click('#nzPaneInventory a.nz-nuc[data-z="88"][data-a="226"]')
        await page.need('window.__key(ENSDFPage.state.root)', 'the chain of 226Ra', '88,226,0')
        link = await page.js(f'[...{BACK}, location.hash]')
        await page.click('#nzBack')
        await page.need('window.__key(ENSDFPage.state.root)', 'the chain of 238U again', '92,238,0')
        await page.need("!!document.querySelector('#nzPaneInventory .nz-inv-table input[data-key=\"92,238,0\"]')", 'its inventory')
        back = await page.js(f'[...{BACK}, location.hash]')
        check('a link in the Inventory table starts a chain of its own; Back is lit, named for where it goes', link, ['88,226,0', '88,226,0', 'chart', 'inventory', 'Back to 238U', '#226Ra;tab=inventory'])
        check('... and Back returns to the chain of 238U, its inventory still there', back[:4] + back[5:], ['92,238,0', '92,238,0', 'chart', 'inventory', '#238U;tab=inventory'])
        # The chain view: boxes keep the start; the browser's Back and Forward.
        await page.click('#nzViews [data-view="chain"]')
        await node(page, '90,234,0')
        await node(page, '90,230,0')
        await page.click('#nzTabs [data-tab="nuclide"]')
        boxes = await page.js(BACK)
        await page.ev('history.back(); 1')
        await page.need('window.__key(ENSDFPage.state.sel)', '234Th by the browser’s Back', '90,234,0')
        browser = await page.js(BACK)
        await page.ev('history.forward(); 1')
        await page.need('window.__key(ENSDFPage.state.sel)', '230Th by the browser’s Forward', '90,230,0')
        forward = await page.js(BACK)
        check('in the chain view, a box keeps the start, and Back is named for the member before', boxes, ['90,230,0', '92,238,0', 'chain', 'nuclide', 'Back to 234Th, in the chain of 238U'])
        check('... the browser’s Back returns to that member, with the tab it was left with, and Forward comes again', (browser, forward),
              (['90,234,0', '92,238,0', 'chain', 'inventory', 'Back to 238U'], ['90,230,0', '92,238,0', 'chain', 'nuclide', 'Back to 234Th, in the chain of 238U']))
        # A run of arrow-key steps over the chart is one move.
        await page.click('#nzViews [data-view="chart"]')
        await page.pick('U-238')
        await page.ev("document.querySelector('#nzChart canvas').focus(); 1")
        before = '92,238,0'
        for _ in range(3):
            await page.key('ArrowRight')
            await page.need(f'window.__key(ENSDFPage.state.sel) !== {json.dumps(before)}', 'a step over the chart')
            before = await page.ev('window.__key(ENSDFPage.state.sel)')
        title = (await page.js(BACK))[4]
        await page.click('#nzBack')
        check('three arrow-key steps over the chart are one move: Back returns to where they began', (before != '92,238,0', title, await page.until('window.__key(ENSDFPage.state.sel)', '92,238,0')), (True, 'Back to 238U', '92,238,0'))
        await page.ev("location.hash = '#60Co'; 1")
        await page.need('window.__key(ENSDFPage.state.sel)', 'the address typed in', '27,60,0')
        typed = (await page.js(BACK))[4]
        await page.click('#nzBack')
        check('... and an address typed in is one too', (typed, await page.until('window.__key(ENSDFPage.state.sel)', '92,238,0')), ('Back to 238U', '92,238,0'))
        check('back: no error reached the console', page.errors, [])


# ------------------------------------------------------------------ databases
async def part_databases():
    async with tab() as page:
        await page.goto(BASE + '#3H')
        await page.need("!!document.querySelector('#nzDb optgroup[label^=\"At NNDC\"]')", 'NNDC’s archive in the menu')
        nn = await page.js("(() => { const g = document.querySelector('#nzDb optgroup[label^=\"At NNDC\"]'); return [...g.children].map((o) => o.value); })()")
        check('the menu lists the NNDC archive, back to 2004, less what is on this site', (len(nn) >= 100, 'n:0403' in nn, 'n:261105' in nn, 'n:261207' in nn, 'n:260901' in nn), (True, True, True, False, False))
        LOOK = """({ open: document.getElementById('nzGet').open, title: document.getElementById('nzGetTitle').textContent, links: [...document.querySelectorAll('#nzGetBody a')].map((a) => a.href), text: document.getElementById('nzGetBody').textContent,
          button: document.getElementById('nzGetOpen').textContent, value: document.getElementById('nzDb').value, source: ENSDFPage.state.source.key, warned: !!document.querySelector('#nzGetBody .nz-note-warn') })"""

        async def ask(value):
            await page.choose('#nzDb', value)
            await page.need("document.getElementById('nzGet').open", f'what is said of {value}')
            return await page.js(LOOK)
        one = await ask('n:250101')
        await page.click('[data-on-click="nz:getClose"]')
        check('choosing a release that is not here offers its download, and stays on the database in use', [one[k] for k in ('title', 'links', 'value', 'source')],
              ['ENSDF 2025-01-01 from NNDC', ['https://www.nndc.bnl.gov/ensdfarchivals/distributions/dist25/ensdf_250101.zip'], 'b:261207', 'b:261207'])
        check('... and Close closes it', await page.ev("document.getElementById('nzGet').open"), False)
        parts = await ask('n:120307')
        await page.click('[data-on-click="nz:getClose"]')
        check('a release in parts lists every part with its mass numbers', ([a.split('/')[-1] for a in parts['links']], 'A = 1–99' in parts['text'], parts['button']), (['ensdf_120307_099.zip', 'ensdf_120307_199.zip', 'ensdf_120307_299.zip'], True, 'Open the downloaded files…'))
        partial = await ask('n:210701')
        # "Open the downloaded file" closes the dialog and brings up the file picker.
        picked = await page.js("""(() => { const click = HTMLInputElement.prototype.click; let picked = ''; HTMLInputElement.prototype.click = function () { picked = this.id; };
          document.getElementById('nzGetOpen').click(); HTMLInputElement.prototype.click = click; return [document.getElementById('nzGet').open, picked]; })()""")
        check('an incomplete one says what it lacks', partial['warned'], True)
        check('"Open the downloaded files" closes the dialog and brings up the file picker', picked, [False, 'nzFile'])

        # ------------------------------------------------------ the releases on the site
        # The newest is what a visit begins with. An older one is on show for as long as it was asked for: chosen in the menu
        # it is there after a reload and by Back, and the next visit has the newest again.
        NOW = "[ENSDFPage.state.source.key, document.getElementById('nzDb').value, window.__key(ENSDFPage.state.sel)]"
        await page.choose('#nzDb', 'b:260901')
        await page.need('ENSDFPage.state.source.key', 'the older release', 'b:260901')
        old = await page.js(NOW)
        await page.reload()
        again = await page.js(NOW)
        check('an older release on the site can be chosen, and is still on show after a reload', (old, again), (['b:260901', 'b:260901', '1,3,0'],) * 2)
        await page.ev("history.replaceState(null, '', location.pathname); 1")
        await page.reload()
        check('... and the next visit begins with the newest', (await page.js(NOW))[:2], ['b:261207'] * 2)
        # A tab that was open when a newer release came has its place from the release that was the newest then.
        await page.goto(BASE + '#60Co')
        await page.ev("(() => { const { older, ...was } = history.state; history.replaceState({ ...was, db: 'b:260901' }, ''); const kept = JSON.parse(localStorage.getItem('kvot-ensdf-v1')); localStorage.setItem('kvot-ensdf-v1', JSON.stringify({ ...kept, dbKey: 'b:260901' })); return 1; })()")
        await page.reload()
        check('a page left open since before the newest came, and loaded again, has the newest', await page.js(NOW), ['b:261207', 'b:261207', '27,60,0'])
        await page.goto(BASE + '#72Fe;db=260901')
        named = await page.js("[ENSDFPage.state.source.key, ENSDFPage.state.idx.get(26, 72).s[0].t]")
        await page.goto(BASE + '#72Fe')
        check('a link that names the older release has it, and the next address the newest: 72Fe', (named, await page.js("[ENSDFPage.state.source.key, ENSDFPage.state.idx.get(26, 72).s[0].t]")), (['b:260901', '150 NS'], ['b:261207', '19 MS']))
        await page.goto(BASE + '#H-3')

        # ------------------------------------------------------ a file of one's own
        zipped = fixture_zip_b64()
        await open_zip(page, 'ensdf_990101.zip', zipped)
        await page.need('ENSDFPage.state.source.label', 'the file opened', 'ENSDF 2099-01-01')
        LIST = "[...document.querySelectorAll('#nzDb option:not([value^=\"n:\"])')].map((o) => [o.value.slice(0, 2), o.textContent])"
        opened = await page.js(f"[ENSDFPage.state.idx.get(1, 3).s[0].t, {LIST}, document.getElementById('nzManage').hidden, document.getElementById('nzStatus').textContent, window.__key(ENSDFPage.state.sel)]")
        check('an ENSDF zip opens, named after its release date, read from the file and not the built-in data', opened[0], '12.32 Y')
        dated = lambda rows: [[k, re.sub(r'\(opened \d{4}-\d\d-\d\d\)', '(opened DAY)', t)] for k, t in rows]
        site = [['b:', 'ENSDF 2026-12-07 (on this site)'], ['b:', 'ENSDF 2026-09-01 (on this site)']]
        two = [*site, ['s:', 'ENSDF 2099-01-01 (opened DAY)']]
        check('... joins the database menu, with the day it was opened and a button for what has been, and the nuclide stays', (dated(opened[1]), opened[2], opened[4]), (two, False, '1,3,0'))
        # The page's own address names the database while a link brought it; here it was opened, and is remembered.
        await page.goto(BASE)
        again = await page.js(f"[ENSDFPage.state.source.label, {LIST}]")
        check('after a reload the opened database is still the one in use, and the built-in one still in the menu', [again[0], dated(again[1])], ['ENSDF 2099-01-01', two])
        await page.click('#nzManage')
        await page.need("document.getElementById('nzBases').open", 'the databases opened')
        row = await page.js("document.getElementById('nzBasesBody').textContent.replace(/\\s+/g, ' ').trim()")
        check('Opened… lists what has been opened: its name, the file it was read from, and how large it is', row, lambda t: 'ENSDF 2099-01-01' in t and 'ensdf_990101.zip' in t)
        await page.click('#nzBasesBody [data-on-click="nz:baseForget"]')
        await page.need("ENSDFPage.state.source.key", 'the built-in release again', 'b:261207')
        left = await page.js(f"KVOT_ENSDF_SOURCES.IDB.list().then((l) => [{LIST}, document.getElementById('nzManage').hidden, l.length])")
        check('forgetting it goes back to the built-in release, and nothing of it is kept', left, [site, True, 0])
        # The dialog is still open, and nothing outside it can be pressed: the way back is in it.
        said = await page.ev("document.getElementById('nzUndoText').textContent")
        await page.click('#nzUndo [data-on-click="nz:undo"]')
        back = await page.until('ENSDFPage.state.source.label', 'ENSDF 2099-01-01', tries=60, pause=.1)
        check('... Undo can be pressed while the dialog is open, and has it back, on show as it was', (said, back, await page.ev("document.getElementById('nzBases').open"), await page.js('KVOT_ENSDF_SOURCES.IDB.list().then((l) => l.length)')), ('ENSDF 2099-01-01 is forgotten.', 'ENSDF 2099-01-01', True, 1))
        await page.click('#nzBasesBody [data-on-click="nz:baseForget"]')
        await page.need("ENSDFPage.state.source.key", 'the built-in release once more', 'b:261207')
        await page.key('Escape')
        check('... and the dialog closed, the keyboard is on the menu, since the button that opened it is gone', await page.until('document.activeElement.id', 'nzDb', tries=40, pause=.05), 'nzDb')

        # Where the browser keeps nothing (a private window, a full disk) the
        # database opened is in the menu for the visit. Choosing another and
        # then it again did nothing: the menu named it, the page used the other.
        await page.ev("""window.__put = KVOT_ENSDF_SOURCES.IDB.put; KVOT_ENSDF_SOURCES.IDB.put = () => Promise.reject(new DOMException('The quota has been exceeded.', 'QuotaExceededError')); 1""")
        await open_zip(page, 'ensdf_990101.zip', zipped)
        await page.need('ENSDFPage.state.source.label', 'the file opened, and not kept', 'ENSDF 2099-01-01')
        await page.ev("KVOT_ENSDF_SOURCES.IDB.put = window.__put; 1")
        key = await page.ev('ENSDFPage.state.source.key')
        listed = await page.js(LIST)
        await page.choose('#nzDb', 'b:261207')
        await page.need('ENSDFPage.state.source.key', 'the built-in release', 'b:261207')
        await page.choose('#nzDb', key)
        await page.need('ENSDFPage.state.source.key', 'the one opened, chosen again', key)
        check('where the browser keeps nothing, the database opened is in the menu for the visit, and says so', (key[:2], listed[-1]), ('o:', ['o:', 'ENSDF 2099-01-01 (this visit only)']))
        check('... and after another one, choosing it again goes back to it', await page.js("[ENSDFPage.state.source.label, document.getElementById('nzDb').value === ENSDFPage.state.source.key, ENSDFPage.state.idx.get(1, 3).s[0].t]"), ['ENSDF 2099-01-01', True, '12.32 Y'])
        check('databases: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- window
# The toolbar's last button takes the site's header and footer away and puts
# them back; in the full window the kvot mark leads home and the theme switch
# is in the toolbar. The choice is kept, and the page's head applies it again
# before the first paint.
FULL = """(() => { const shown = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
  const b = document.getElementById('nzFull'), c = document.querySelector('.content').getBoundingClientRect();
  return { full: document.documentElement.classList.contains('nz-full'), header: shown('body > header'), footer: shown('body > footer'), home: shown('.nz-homelink'), href: document.querySelector('.nz-homelink').getAttribute('href'),
    theme: shown('.nz-barend .theme-toggle'), pressed: b.getAttribute('aria-pressed'), name: b.getAttribute('aria-label'), corners: shown('#nzFull .nz-full-in') ? 'in' : 'out', last: b === [...document.querySelectorAll('.nz-bar button')].pop(),
    content: [c.top, c.height === innerHeight], body: document.querySelector('.nz-body').getBoundingClientRect().height, key: localStorage.getItem('kvot.ensdf.full') }; })()"""
THEME = "document.documentElement.getAttribute('data-theme')"


async def part_window():
    async with tab() as page:
        await page.goto(BASE + '#238U')
        before = await page.js(FULL)
        check('the full-window button ends the toolbar; the header and footer are there, the mark and the toolbar’s theme switch are not',
              [before[k] for k in ('last', 'full', 'header', 'footer', 'home', 'theme', 'pressed', 'corners', 'name')], [True, False, True, True, False, False, 'false', 'out', 'Full window'])
        await page.click('#nzFull')
        await page.ev('window.__frames(4).then(() => 1)')
        full = await page.js(FULL)
        check('in the full window the header and footer are gone and the page has the whole height', [full[k] for k in ('full', 'header', 'footer', 'content')], [True, False, False, [0, True]])
        check('... the chart and the panel grow into the room', full['body'] - before['body'], lambda d: d > 60)
        check('... the kvot mark leads home and the theme switch is in the toolbar', (full['home'], full['href'], full['theme']), (True, './index.html', True))
        check('... the button is pressed, its corners point in, and the choice is kept', (full['pressed'], full['corners'], full['key']), ('true', 'in', '1'))
        await page.click('.nz-barend .theme-toggle')
        dark = [await page.until(THEME, 'dark'), await page.ev("document.querySelector('.nz-barend .theme-toggle').getAttribute('aria-label')")]
        await page.click('.nz-barend .theme-toggle')
        check('... where the theme switch changes the theme, and back', (dark, await page.until(THEME, 'light')), (['dark', 'Switch to light mode'], 'light'))
        await page.reload()
        again = await page.js(FULL)
        check('after a reload the page opens in the full window, button and all', (again['full'], again['header'], again['pressed'], again['corners']), (True, False, 'true', 'in'))
        await page.click('#nzFull')
        await page.ev('window.__frames(4).then(() => 1)')
        back = await page.js(FULL)
        check('the button brings the header and footer back, and that is kept too', (back['full'], back['header'], back['footer'], back['pressed'], back['key']), (False, True, True, 'false', '0'))

        # ------------------------------------------------------ the theme
        swatch = "getComputedStyle(document.querySelector('#nzLegend li[data-cls=\"-2\"] .nz-sw, #nzLegend [data-cls=\"-2\"] .nz-sw')).backgroundColor"
        cell = "window.__cell(82, 208)"
        light = [await page.ev(swatch), await page.js(cell)]
        await page.click('footer .theme-toggle')
        await page.need(THEME, 'the dark theme', 'dark')
        await page.ev('window.__frames(4).then(() => 1)')
        night = [await page.ev(swatch), await page.js(cell)]
        check('the theme switch recolours the legend and the chart (stable is dark, then light)', (light, night), (['rgb(19, 23, 28)', [19, 23, 28]], ['rgb(245, 247, 249)', [245, 247, 249]]))
        await page.click('footer .theme-toggle')
        await page.need(THEME, 'the light theme', 'light')

        # ------------------------------------------------------ a phone
        # What sticks out to the right, but for what a part of the page cuts off or scrolls by itself, with that part in the window.
        WIDE = """(() => { const vis = (e) => e.getClientRects().length > 0, right = (e) => e.getBoundingClientRect().right;
          const kept = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible' && right(p) <= innerWidth + 0.5) return true; return false; };
          const out = [...document.querySelectorAll('.nz-bar *, .nz-views, .nz-views button, .nz-viewbar *, .nz-main, .nz-panel, .nz-tabs *')].filter((e) => vis(e) && !e.closest('.nz-sr') && right(e) > innerWidth + 0.5 && !kept(e));
          return [document.documentElement.scrollWidth <= innerWidth, out.map((e) => e.id || e.className || e.tagName).slice(0, 5)]; })()"""
        await page.goto(BASE + '#137Cs', 390, 844)
        check('on a phone nothing is wider than the screen', await page.js(WIDE), [True, []])
        for view in ('chain', 'scheme', 'lines', 'chart'):
            await page.click(f'#nzViews [data-view="{view}"]')
            await page.ev('window.__frames(4).then(() => 1)')
            check(f'... nor in the view {view}', await page.js(WIDE), [True, []])
        # Where the chart is short, the legend gives way and folds, rather than cover it: the screens a phone leaves a page.
        side = []
        for w, h in ((390, 664), (375, 548), (360, 560)):
            await page.size(w, h)
            await page.ev('window.__frames(4).then(() => 1)')
            side.append(await page.js("""(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), l = r('nzLegend'), c = r('nzChart'); return [l.top >= c.top && l.bottom <= c.bottom && l.right <= c.right && l.left >= c.left, l.width * l.height < 0.5 * c.width * c.height, Math.round(c.height)]; })()"""))
        check('on a phone the legend stays inside the chart and leaves it more than half of itself (390 × 664, 375 × 548, 360 × 560)', side, lambda v: all(a and b and h >= 180 for a, b, h in v))
        await page.size(390, 844)
        await page.ev("localStorage.setItem('kvot.ensdf.full', '1'); 1")
        await page.reload()
        line = await page.js("(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return [document.documentElement.classList.contains('nz-full'), Math.abs(r('.nz-homelink').top - r('.nz-search').top) < 12]; })()")
        check('... nor in the full window, where the mark shares the search’s line', (line, await page.js(WIDE)), ([True, True], [True, []]))
        check('window: no error reached the console', page.errors, [])


run_parts({'start': part_start, 'chain': part_chain, 'series': part_series, 'zoom': part_zoom, 'layout': part_layout, 'inventory': part_inventory,
           'amounts': part_amounts, 'mixture': part_mixture, 'when': part_when, 'parents': part_parents, 'back': part_back, 'databases': part_databases, 'window': part_window})
