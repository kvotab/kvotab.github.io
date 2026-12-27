#!/usr/bin/env python3
"""ensdf.html in a real browser: how a nuclide decays, and what it gives off.

test-scheme.js proves the rules (which level a gamma ray ends in, what comes
in one decay with what, which lines a nuclide has with its daughters, how an
evaluation is cited). This proves the page: what is drawn and written, and
what pointing, pressing and choosing do to it.

  scheme     the Decay scheme view: levels and gamma rays drawn, one pointed
             at with those that come in one decay with it, one kept by a
             click, two decays side by side, how many gamma rays, zoom, the
             drawing saved, a state with nothing to draw
  radiation  the Radiation tab: its chart, a line pointed at and picked, a
             part dragged over, log and linear, the daughters taken along,
             alpha particles, annihilation, the files saved, the view and the
             tab opened together by a reload, and what is said where a file
             of the release does not arrive
  others     data sets that are not of the nuclide by itself: of two isomers
             measured together, of a level that is not listed, of atoms
             without their electrons; what they are called, how each is shown
             in place of the nuclide's own and let go again, and what the
             files saved of them say
  together   the table under the scheme, of the γ rays that one decay gives:
             its figures, its order, all of it, what goes with a ray picked
             out in the drawing, two decays at once, what is said where it
             cannot tell, and the files
  sources    where the data are from: how they are cited and copied, the links
             to other pages and to NNDC, the Data sets tab with its
             references, and a decay data set that opens its decay
  trends     the Trends tab: a quantity along isotopes, isotones or isobars,
             its chart, its table and what is said of the nuclide chosen; the
             card of a mark pointed at, a value that is an estimate, a limit
             or far off, one that cannot be right, none at all
  steps      from nuclide to nuclide there: a mark or a name pressed, the
             arrow keys and what is said at each, the way back, the lines
             beside; ways to the tab from other parts of the page, a link,
             and the files
  looks      the tab in both themes, on phones, by touch and at every width
             of the panel, and no name on a mark
  small      phones, narrow windows and both themes: nothing sideways, texts
             that stand out from what is under them

Each part runs in a tab of its own. Start the server and the browser as in
../../rb/tests/README.md, then

    python3 ensdf/tests/test-ui-decay.py                   every part
    python3 ensdf/tests/test-ui-decay.py scheme sources    the parts named
    python3 ensdf/tests/test-ui-decay.py --jobs 4          side by side

Exit status is 0 when every check passes.
"""
import asyncio
import csv
import io
import json
import os
import re
import xml.etree.ElementTree as ET

from cdp import BASE, COLOURS, Sheet, check, contrast, fixture_zip_b64, open_zip, run_parts, tab


# --------------------------------------------------------------------- together
PAIRS = """(() => { const box = document.getElementById('nzSchemePairs'), t = box.querySelector('table'), text = (e) => (e ? e.textContent.replace(/\\u00a0/g, ' ').trim() : null);
  return { says: text(box.querySelector('caption, .nz-cap')), heads: t ? [...t.querySelectorAll('thead th')].map((e) => [text(e), e.getAttribute('aria-sort')]) : [], rows: t ? [...t.querySelectorAll('tbody tr')].map((r) => [...r.cells].map(text)) : [],
    more: [...box.querySelectorAll('button[data-on-click="nz:pairAll"]:not([hidden])')].map(text)[0] || null, notes: [...box.querySelectorAll('ul.nz-note li')].map(text), all: text(box),
    fits: !t || t.scrollWidth <= t.parentElement.clientWidth + 1, on: document.activeElement.closest('#nzSchemePairs') ? text(document.activeElement) : document.activeElement.id }; })()"""
EXPLAINS = ' Of the first, of the second: in how many of the decays that give it the other comes too.'


async def part_together():
    async with tab() as page:
        await page.goto(BASE + '#60Co;view=scheme')
        await drawn(page, 'Decay scheme of 60Co')
        v = await page.js(PAIRS)
        check('together: under the scheme of 60Co the γ rays that one decay gives, two by two, the most frequent first', (v['says'], v['heads'], v['rows'][0]),
              ('5 pairs of γ rays in coincidence.' + EXPLAINS, [['First, keV', None], ['Second, keV', None], ['Both in 100 decays', 'descending'], ['Of the first', None], ['Of the second', None], ['Sum, keV', None]],
               ['1173.228', '1332.492', '99.85', '100 %', '99.9 %', '2505.720']))
        check('... with the ray that none comes with, and what is not among them', v['notes'], ['By itself, or with another γ ray in less than 1 % of the decays that give it: 2505.692 keV.', 'Not listed: X-rays.'])

        await page.ev("ENSDFPage.select('Eu-152'); 1")
        await drawn(page, 'Decay scheme of 152Eu')
        v = await page.js(PAIRS)
        check('152Eu: 1408.0 and 121.8 keV in 9.68 of 100 decays, twelve of its pairs shown, and what is not listed said', (v['says'], v['rows'][0], len(v['rows']), v['more'], v['notes'][-1]),
              ('431 pairs of γ rays in coincidence.' + EXPLAINS, ['1408.013', '121.7817', '9.68', '46.4 %', '33.9 %', '1529.795'], 12, 'Show all 431 pairs',
               'Not listed: X-rays, the 511 keV photons of its positrons, 3 γ rays without an intensity in the data set and 562 pairs that come in less than one decay in a million.'))
        await page.click('#nzSchemePairs button[data-on-click="nz:pairAll"]')
        every = await page.js(PAIRS)
        check('all of them at a press, which leaves the keyboard on the first of the headings', (len(every['rows']), every['more'], every['on']), (431, None, 'First, keV'))
        await page.click('#nzSchemePairs .nz-th[data-by="sum"]')
        a = await page.js(PAIRS)
        await page.click('#nzSchemePairs .nz-th[data-by="sum"]')
        b = await page.js(PAIRS)
        sums = lambda x: [round(float(r[0]) + float(r[1]), 5) for r in x['rows']]
        check('in the order of their sums, the lowest first and then the highest, the keyboard still on the heading',
              (sums(a) == sorted(sums(a)), a['heads'][5], sums(b) == sorted(sums(b), reverse=True), b['heads'][5], b['on']), (True, ['Sum, keV', 'ascending'], True, ['Sum, keV', 'descending'], 'Sum, keV'))
        await page.click('#nzSchemePairs .nz-th[data-by="both"]')

        # A ray picked out in the drawing.
        await page.ev("document.getElementById('nzSchemeSvg').scrollIntoView({ block: 'start' }); 1")
        await page.mouse(*await on_ray(page, '244.69'))
        v = await page.js(PAIRS)
        check('a ray picked out in the drawing: the table has those that come with it, before it or after it', (v['says'], v['rows']),
              ('In coincidence with 244.6974 keV, picked out in the drawing: 75 γ rays.' + EXPLAINS, [r for r in every['rows'] if '244.6974' in r[:2]]))
        await page.key('Escape')
        await page.key('Escape')
        check('... and let go, by Escape after the one that takes its card away, all of them again', (await page.js(PAIRS))['rows'], every['rows'])
        await page.click('#nzSchemeDecays button', 1)
        await drawn(page, '; β- to 9 levels of 152Gd')
        v = await page.js(PAIRS)
        check('two decays drawn: their pairs in one table, with the decay each is of', (v['says'][:9], v['heads'][0], v['rows'][0], v['rows'][1][0]), ('566 pairs', ['Decay', None], ['β− → 152Gd', '778.9045', '344.2785', '12.43', '96.2 %', '46.8 %', '1123.1830'], 'ε → 152Sm'))
        f = await page.save('scheme', 'csv')
        text = list(csv.reader(io.StringIO(f['text'].split('"Coincidences"', 1)[1].strip())))
        check('the file has every pair, with more figures than the page shows', (len(text) - 1, text[0], text[1]),
              (566, ['decay', 'first gamma keV', 'second gamma keV', 'intensity of both', 'of the first %', 'of the second %', 'sum keV', 'only about'], ['ε to 152Sm', '1408.013', '121.7817', '9.6845', '46.404', '33.945', '1529.795', 'no']))

        await page.ev("document.getElementById('nzSchemeSvg').scrollIntoView({ block: 'start' }); 1")
        await page.mouse(*await on_ray(page, '344.27'))
        v = await page.js(PAIRS)
        mine = [r for r in text[1:] if '344.2785' in r[1:3]]
        check('with a ray of one of them picked out, those of its own decay that come with it', (v['says'].split(': ')[1], [r[0:3] for r in v['rows']], {r[0] for r in mine}),
              (f'{len(mine)} γ rays. Of the first, of the second', [['β− → 152Gd', *r[1:3]] for r in mine[:12]], {'β- to 152Gd'}))

        # What it cannot tell, or has none of.
        for who, name, want in (('Cs-137', '137Cs', 'No two of its γ rays are in coincidence.'),):
            await page.ev(f"ENSDFPage.select('{who}'); 1")
            await drawn(page, f'Decay scheme of {name}')
            check(f'{name}: that none do', (await page.js(PAIRS))['all'], want)
        await page.ev("ENSDFPage.select('Mo-99'); 1")
        await drawn(page, 'Decay scheme of 99Mo')
        v = await page.js(PAIRS)
        check('99Mo: 739.5 with 140.5 keV, whose own intensity the file leaves open; and the isomer that what leaves it comes later than', ([r for r in v['rows'] if r[:2] == ['739.500', '140.511']], [n for n in v['notes'] if 'too late' in n]),
              ([['739.500', '140.511', '4.54', '37.2 %', '–', '880.011']], ['What leaves the level at 142.6836 keV (6.0072 h) comes too late to be in coincidence with what led there.']))
        await page.ev("ENSDFPage.select('Am-241'); 1")
        await drawn(page, 'Decay scheme of 241Am')
        v = await page.js(PAIRS)
        check('241Am: a figure that a missing conversion coefficient could change has ≈ before it, which is explained', ([r[2] for r in v['rows'] if r[:2] == ['55.56', '59.5409']], v['notes'][0]),
              (['≈ 0.00662'], '≈ stands where the database lacks a conversion coefficient or an intensity that could change the figure by more than a twentieth.'))
        await page.ev("ENSDFPage.select('In-108'); 1")
        await drawn(page, 'Decay scheme of 108In:')
        await page.click('#nzSchemeDecays button', 1)
        await drawn(page, 'Decay scheme of 108In + 108mIn')
        check('intensities that compare only the rays of one level: it cannot be worked out, and that is said', (await page.js(PAIRS))['all'], 'How often two of the γ rays are in coincidence cannot be worked out: the data set gives each only relative to the others from the same level.')
        for who, what, ready in (('Co-60m', 'one γ ray only', "document.getElementById('nzSchemeSvg').getAttribute('aria-label').startsWith('Decay scheme of 60mCo')"), ('Ni-60', 'nothing to draw', "!document.getElementById('nzSchemeEmpty').hidden")):
            await page.ev("ENSDFPage.select('Co-60'); 1")
            await page.need("document.querySelectorAll('#nzSchemePairs tbody tr').length === 5", '60Co')
            await page.ev(f"ENSDFPage.select('{who}'); 1")
            await page.need(ready, who)
            check(f'{who} after it, with {what}: no table, and none left of the nuclide before', (await page.js(PAIRS))['all'], '')
        await page.goto(BASE + '#152Eu;view=scheme', 360, 780)
        await drawn(page, 'Decay scheme of 152Eu')
        v = await page.js(PAIRS)
        check('on a phone of 360 px the whole table is inside the screen', (v['fits'], len(v['rows'])), (True, 12))
        check('together: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- scheme
SCHEME = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], svg = q('#nzSchemeSvg');
  return { view: ENSDFPage.state.view, drawn: svg.getClientRects().length > 0 && !!svg.firstChild, empty: q('#nzSchemeEmpty').hidden ? '' : q('#nzSchemeEmpty').textContent,
    decays: all('#nzSchemeDecays .nz-decay').map((e) => [e.textContent, e.tagName === 'BUTTON' ? e.getAttribute('aria-pressed') : null]),
    rays: all('#nzSchemeSvg .nz-ray').length, levels: all('#nzSchemeSvg .nz-scheme-level').length, names: all('#nzSchemeSvg .nz-scheme-name').map((e) => e.getAttribute('aria-label')),
    texts: all('#nzSchemeSvg text').map((t) => t.textContent), notes: all('#nzSchemeNote li').map((e) => e.textContent), label: svg.getAttribute('aria-label'),
    tools: !q('#nzSchemeTools').hidden && !q('#nzSchemeSet').hidden, width: +svg.getAttribute('width'), sel: window.__key(ENSDFPage.state.sel) }; })()"""
# Each gamma ray by the start of its energy: whether it is picked out, and whether it is the one pointed at.
RAYS = "Object.fromEntries([...document.querySelectorAll('#nzSchemeSvg .nz-ray')].map((g) => [parseFloat(g.textContent.slice(0, 6)), [g.classList.contains('on'), g.classList.contains('hot')]]))"
TIP = "document.getElementById('nzTip').hidden ? null : [...document.getElementById('nzTip').firstElementChild.children].map((d) => d.textContent)"


async def drawn(page, has):
    """The scheme whose label has these words in it, once it is there."""
    await page.need("(document.getElementById('nzSchemeSvg').getAttribute('aria-label') || '').includes(%s) && !!document.getElementById('nzSchemeSvg').firstChild" % json.dumps(has), has)
    return await page.js(SCHEME)


async def on_ray(page, energy):
    """The middle of a gamma ray's arrow, where no other is over it."""
    return await page.js("""(() => { const g = [...document.querySelectorAll('#nzSchemeSvg .nz-ray')].find((e) => e.textContent.startsWith(%s));
      const r = g.querySelector('.nz-ray-line').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % json.dumps(energy))


async def part_scheme():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="scheme"]')
        v = await drawn(page, 'Decay scheme of 60Co')
        check('scheme: 60Co is drawn as it decays, to four levels of 60Ni with six γ rays between them', (v['view'], v['drawn'], v['decays'], v['levels'], v['rays'], v['names'], v['tools']),
              ('scheme', True, [['β− → 60Ni 100 %', None]], 4, 6, ['nickel-60'], True))
        t = v['texts']
        check('... its spin and half-life at the top, the Q-value and the share beside the arrow down', [x in t for x in ('5+', '1925.28 d', 'β− 100 %', 'Q 2822.8 keV')], [True] * 4)
        check('... by each arrow into a level its end point, the share of the decays and log ft: 99.88 % to 2505.7 keV, with 317.05 keV left', [x in t for x in ('317.05', '99.88', '7.512')], [True] * 3)
        check('... by each level its spin and parity, its energy and its half-life, and by a γ ray its energy and how many there are in 100 decays',
              [x in t for x in ('4+', '2505.748', '3.3 ps', '0+', '0.0', 'stable', '1173.22899.85', '1332.49299.98', '2505.6922×10−6')], [True] * 9)
        check('... with where it is from in the drawing itself', t[-2:], ['Energies in keV, γ rays per 100 decays of 60Co. Levels are not to scale.', 'ENSDF 2026-09-01: 60CO B- DECAY (1925.28 D)'])
        check('... and under it that nothing was left out', v['notes'][0], 'All 6 γ rays placed in the scheme are drawn.')

        # Pointing, and keeping.
        await page.move(*await on_ray(page, '1173'))
        tip = await page.js(TIP)
        rays = await page.js(RAYS)
        check('the pointer on 1173 keV: what it is, where it goes, and what comes in one decay with it',
              tip, ['γ 1173.228 3 keV', '99.85 3 per 100 decays', 'E2(+M3)', 'from the level at 2505.748 (4+) to 1332.508 (2+)', 'in one decay with 1332.492'])
        check('... it and 1332 keV stay in full and the others go faint', [k for k, (on, _) in sorted(rays.items(), key=lambda x: float(x[0])) if on], ['1173.2', '1332.4'])
        faint = await page.js("[...document.querySelectorAll('#nzSchemeSvg .nz-ray')].map((g) => +getComputedStyle(g).opacity)")
        check('... four of the six', sorted(o < 0.5 for o in faint), [False, False, True, True, True, True])
        await page.move(20, 500)
        check('... and with the pointer gone all six are back', (await page.js(TIP), any(on for on, _ in (await page.js(RAYS)).values())), (None, False))
        p = await on_ray(page, '826')
        await page.mouse(*p)
        await page.move(20, 500)
        check('a click keeps what it picks out: 826 keV, with the ray that comes before it and the one after', [k for k, (on, _) in sorted((await page.js(RAYS)).items(), key=lambda x: float(x[0])) if on], ['347.14', '826.1', '1332.4'])
        await page.mouse(*p)
        await page.move(20, 500)
        check('... and another click on it lets it go', any(on for on, _ in (await page.js(RAYS)).values()), False)
        at = await page.js("""(() => { const g = [...document.querySelectorAll('#nzSchemeSvg .nz-scheme-level')].find((e) => e.textContent.includes('1332.508')), t = [...g.querySelectorAll('text')].find((e) => e.textContent === '1332.508').getBoundingClientRect(); return [t.x + t.width / 2, t.y + t.height / 2]; })()""")
        await page.move(*at)
        await page.until(f"(({TIP}) || [''])[0].startsWith('Level at')")
        check('the pointer on a level: its spin and half-life, the branch into it, and the rays that come to it and leave it',
              (await page.js(TIP), [k for k, (on, _) in sorted((await page.js(RAYS)).items(), key=lambda x: float(x[0])) if on]),
              (['Level at 1332.508 keV', 'Jπ 2+ · T½ 0.735 ps 21', 'β− 0.12 3 %, mean energy 625.87 keV, log ft 14.70', '1 γ ray leaves it, 2 come to it'], ['826.1', '1173.2', '1332.4']))

        # A nuclide's name, by the keyboard; a stable one, and back.
        await page.move(20, 500)
        await page.ev("document.querySelector('#nzSchemeSvg .nz-scheme-name').focus(); 1")
        await page.key('Enter')
        await page.until("ENSDFPage.state.sel.z", 28)
        await page.until("document.getElementById('nzSchemeEmpty').hidden", False)
        v = await page.js(SCHEME)
        check('Enter on the daughter’s name opens it, and a stable nuclide has nothing to draw: the view says so, with the decays that lead to it',
              (v['sel'], v['drawn'], v['empty'], v['tools']), ('28,60,0', False, '60Ni is stableThere is no decay to draw.The decays that lead to it, with its levels and γ rays, are those of 60Co, 60Cu, 60mCo.', False))
        await page.click('#nzSchemeEmpty a')
        v = await drawn(page, 'Decay scheme of 60Co')
        check('... each a link to its scheme', v['sel'], '27,60,0')

        # Two decays at once.
        await page.ev("ENSDFPage.select('K-40'); 1")
        v = await drawn(page, 'Decay scheme of 40K')
        check('40K goes two ways, and both are drawn: capture and positrons, one decay, to the left, β⁻ to the right', (v['decays'], v['names'], v['label']),
              ([['β− → 40Ca 89.28 %', 'true'], ['ε → 40Ar 10.72 %', 'true']], ['argon-40', 'calcium-40'], 'Decay scheme of 40K: ε to 2 levels of 40Ar, 1 gamma ray drawn; β- to 1 level of 40Ca, 0 gamma rays drawn'))
        await page.click('#nzSchemeDecays [data-i="0"]')
        s = await page.js("[[...document.querySelectorAll('#nzSchemeDecays .nz-decay')].map((b) => b.getAttribute('aria-pressed')), document.activeElement.dataset.i, [...document.querySelectorAll('#nzSchemeSvg .nz-scheme-name')].map((e) => e.getAttribute('aria-label'))]")
        check('a press on one of them leaves the other by itself, and the keyboard stays on the button', s, [['false', 'true'], '0', ['argon-40']])
        await page.click('#nzSchemeDecays [data-i="1"]')
        s = await page.js("[...document.querySelectorAll('#nzSchemeDecays .nz-decay')].map((b) => b.getAttribute('aria-pressed'))")
        check('... the last of them cannot be taken away', s, ['false', 'true'])
        await page.click('#nzSchemeDecays [data-i="0"]')
        check('... and the first comes back beside it', (await page.js(SCHEME))['names'], ['argon-40', 'calcium-40'])

        # How many gamma rays.
        await page.ev("ENSDFPage.select('Eu-152'); 1")
        v = await drawn(page, 'Decay scheme of 152Eu')
        total = await page.js("""(async () => { const d = ENSDFPage.state.details.get(152).nuc[63].rad.filter((r) => r.s === 0); return d.map((r) => [r.mode, (r.g || []).length]); })()""")
        note = next(n for n in v['notes'] if 'levels are drawn' in n)
        check('152Eu has more γ rays than can be read (138 after capture): the strongest are drawn, and the line under the drawing says how many and where it was cut',
              (total[0], v['decays'][0], v['rays'], note), (['EC', 138], ['ε → 152Sm 72.08 %', 'true'], 22, '22 of 120 γ rays and 13 of 26 levels are drawn: the γ rays of 0.2\xa0% of the decays or more, and from every level at least the strongest.'))
        check('... and the next line how many the evaluators could not place, and where they are', v['notes'][1], 'Not in the scheme: 18 γ rays the data set does not place. The Radiation tab lists them all.')
        await page.choose('#nzSchemeMin', '0')
        w = await page.js(SCHEME)
        check('... “all” draws every one the evaluators place', (w['rays'] > 100, [n for n in w['notes'] if 'All ' in n or 'levels are drawn' in n][0]), lambda x: x[0] and 'γ rays placed in the scheme are drawn.' in x[1])
        await page.choose('#nzSchemeMin', '10')
        w = await page.js(SCHEME)
        check('... “≥ 10 %” the few that strong, with a way down from every level reached', w['rays'], 5)
        await page.reload()
        w = await drawn(page, 'Decay scheme of 152Eu')
        check('a reload keeps the view, the nuclide and which γ rays are drawn', (w['view'], w['sel'], w['rays'] < 10, await page.ev("document.getElementById('nzSchemeMin').value")), ('scheme', '63,152,0', True, '10'))

        # Zoomed, moved and saved.
        await page.ev("ENSDFPage.select('Co-60'); 1")
        await page.choose('#nzSchemeMin', '')
        v = await drawn(page, 'Decay scheme of 60Co')
        await page.click('[data-on-click="nz:schemeZoomIn"]')
        a = (await page.js(SCHEME))['width']
        await page.ev("document.activeElement.blur(); 1")
        await page.type('0')
        b = (await page.js(SCHEME))['width']
        check('the drawing is zoomed by the bar’s buttons and shown whole again by the key 0', (round(a / v['width'], 2), b), (1.25, v['width']))
        f = await page.save('scheme', 'svg')
        root = ET.fromstring(f['text'])
        words = [''.join(e.itertext()) for e in root.iter('{http://www.w3.org/2000/svg}text')]
        check('SVG saves the drawing at its own size, a file by itself: well formed, its colours written out, nothing in it to run or to press, and saying what it is',
              (f['name'], root.tag, 'var(' in f['text'], '<script' in f['text'], 'tabindex' in f['text'], words[0], words[2], words[-1], '1332.49299.98' in words),
              ('decay-scheme-60Co.svg', '{http://www.w3.org/2000/svg}svg', False, False, False, 'Decay scheme of 60Co', 'Data set: 60CO B- DECAY (1925.28 D)', 'ENSDF 2026-09-01 · kvotab.se/ensdf.html', True))
        f = await page.save('scheme', 'png')
        check('... and PNG as an image', (f['name'], f['text'][1:4], len(f['text']) > 5000), ('decay-scheme-60Co.png', 'PNG', True))

        # Fission, an isomer, relative intensities, and what the (i) says.
        await page.ev("ENSDFPage.select('Cf-252'); 1")
        v = await drawn(page, 'Decay scheme of 252Cf')
        check('252Cf: its α decay is drawn, and what is said of its fission, which is not and has data sets of its own', (v['decays'], v['notes'][-1]), ([['α → 248Cm 96.9 %', None]], 'Its spontaneous fission is not drawn: ENSDF files that fragment by fragment, and the Radiation tab has the γ rays of each.'))
        await page.ev("ENSDFPage.select('U-238'); 1")
        v = await drawn(page, 'Decay scheme of 238U')
        check('... and of 238U’s, which has none', v['notes'][-1], 'Its spontaneous fission is not drawn.')
        none = 'None of this database’s decay data sets lists radiation of '
        said = {}
        for name, who in (('Te-128', '128Te'), ('No-248', '248No'), ('He-9', '9He'), ('Mg-24', '24Mg')):
            await page.ev(f"ENSDFPage.select('{name}'); 1")
            await page.until("!document.getElementById('nzSchemeEmpty').hidden && document.querySelector('#nzSchemeEmpty h2').textContent.includes(%s)" % json.dumps(who))
            said[who] = await page.js("[...document.querySelectorAll('#nzSchemeEmpty h2, #nzSchemeEmpty p')].map((e) => e.textContent)")
        lead = 'The decays that lead to it, with its levels and γ rays, are those of '
        check('a nuclide with no decay to draw says so: 128Te, 24Mg, and 248No, whose fission has no data set', {k: v[:2] for k, v in said.items() if k != '9He'},
              {'128Te': ['No scheme of the decay of 128Te', f'{none}128Te.'], '248No': ['No scheme of the decay of 248No', f'{none}248No.'], '24Mg': ['24Mg is stable', 'There is no decay to draw.']})
        check('... and names the decays whose schemes have its levels, the longest lived first, and none where there are none (9He, made by 10He)', [said['128Te'][2:], said['24Mg'][2:], said['9He'][1:]],
              [[lead + '128Sb, 128I, 128mSb.'], [lead + '24Na, 24Al, 28P, 25Si, 24mAl, 26P, 24mNa.'], [f'{none}9He.']])
        await page.ev("ENSDFPage.select('Am-242m1'); 1")
        v = await drawn(page, 'Decay scheme of 242m1Am')
        check('an isomer’s decay to its own ground state is under itself, its intensities said to be relative where they are (242m1Am)',
              (v['decays'][0], [n for n in v['notes'] if 'relative' in n]), (['IT 99.55 %', 'true'], ['The data set gives no normalisation for its γ rays, so their intensities are relative.']))
        await page.click('.nz-schemeview .info-btn')
        await page.until("!!document.getElementById('kvot-info-panel')")
        p = await page.js("[document.querySelector('#kvot-info-panel .info-panel-title').textContent, [...document.querySelectorAll('#kvot-info-panel h3')].map((h) => h.textContent)]")
        check('its (i) says what is written where, and what is not drawn', p, ['How a nuclide decays, level by level', ['What is written where', 'Pointing and pressing', 'In coincidence', 'Which are drawn', 'Where a ray ends', 'Not drawn']])
        await page.click('#kvot-info-panel .info-panel-more')
        await asyncio.sleep(0.4)
        check('... with a way to the Help on it', await page.js("(() => { const h = document.getElementById('nzHelpScheme'), r = h.getBoundingClientRect(); return [ENSDFPage.state.tab, r.top >= 0 && r.bottom <= innerHeight]; })()"), ['help', True])
        # The panels set their headings in capitals.
        await page.click('#nzTabs [data-tab="radiation"]')
        await page.until("!!document.querySelector('#nzPaneRadiation [data-info-key]')", tries=80)
        heads = await page.js("""(() => { const keys = [...new Set([...document.querySelectorAll('[data-info-key]')].map((e) => e.dataset.infoKey))], out = {};
          for (const k of keys) { KvotInfo.open(k); out[k] = [...document.querySelectorAll('#kvot-info-panel h3, #kvot-info-panel .info-panel-kicker')].map((e) => e.textContent); }
          KvotInfo.close(); return out; })()""")
        check('no (i) of the page has a Greek letter in a heading, where capitals would make another of it, Γ of γ',
              (len(heads), min(map(len, heads.values())), [h for list_ in heads.values() for h in list_ if re.search('[α-ω]', h)]), lambda g: g[0] >= 5 and g[1] >= 1 and not g[2])
        check('scheme: no error reached the console', page.errors, [])


# ------------------------------------------------------------------ radiation
RAD = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], vis = (e) => !!e && e.getClientRects().length > 0;
  const svg = q('.nz-spec-svg');
  return { head: q('#nzWho').textContent, kind: vis(q('#nzRadKind')) ? q('#nzRadKind').value : null, with: vis(q('#nzRadWith')) ? [...q('#nzRadWith').options].map((o) => o.textContent) : null, chosen: (q('#nzRadWith') || {}).value,
    log: vis(q('#nzRadScale')) ? q('#nzRadScale [aria-pressed="true"]').textContent : null, keys: all('#nzRadKeys button').map((b) => b.textContent), line: (q('#nzRadLine') || {}).textContent, label: svg ? svg.getAttribute('aria-label') : null,
    sticks: all('.nz-spec-kind path').reduce((n, p) => n + p.getAttribute('d').split('M').length - 1, 0), dashed: all('.nz-spec-kind path[stroke-dasharray]').length, captions: all('#nzRadTables caption').map((c) => c.textContent),
    rows: all('#nzRadTables tbody tr').slice(0, 4).map((tr) => [...tr.cells].map((c) => c.textContent).join('|')), notes: all('.nz-rad-notes li').map((c) => c.textContent),
    ticks: svg ? [...svg.querySelectorAll('text')].map((t) => t.textContent) : [], saves: vis(q('[data-save="radiation"]')) }; })()"""


def of_nuclide(name):
    """Whether the panel's head has the name, which the tab under it is of, and the tab what it is to have: its chart and tables, or why not."""
    return """document.getElementById('nzWho').textContent.startsWith(%s) && ENSDFPage.state.tab === 'radiation' && !!document.querySelector('#nzPaneRadiation p') && !document.getElementById('nzPaneRadiation').textContent.trim().startsWith('Loading')
      && (!document.getElementById('nzRadTables') || !!document.querySelector('#nzRadTables li') || !!document.querySelector('#nzRadSets button'))""" % json.dumps(name + ' ')


async def radiation(page, name):
    """The tab for the nuclide of this name, once it has its tables or says why not."""
    await page.need(of_nuclide(name), f'radiation from {name}')
    return await page.js(RAD)


async def along(page, choice):
    """The daughters taken along, or left: the tab once it has been drawn so, the files of their mass numbers in."""
    await page.choose('#nzRadWith', choice)
    await page.need("!!document.querySelector('#nzRadTables caption') && document.querySelector('#nzRadTables caption').textContent.includes('per 100 decays of')", f'the daughters taken along: “{choice}”', choice != '')
    return await page.js(RAD)


async def stick(page, energy, hi, height=0.5):
    """A place on the chart: at an energy across, where the axis runs from a little before nought to a little past the highest line, `hi`."""
    r = await page.js("(() => { const r = document.querySelector('.nz-spec-svg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    return r[0] + 44 + (r[2] - 54) * (energy / hi + 0.025) / 1.065, r[1] + r[3] * height


# The texts of the chart that touch another: nearer than 3 px on one line, or over it. Read together, "10" and "46.5" are 1046.5.
TOUCHING = """(() => { const t = [...document.querySelectorAll('.nz-spec-svg text')].map((e) => [e.textContent, e.getBoundingClientRect()]), out = [];
  t.forEach(([a, p], i) => t.slice(i + 1).forEach(([b, q]) => { if (p.left < q.right + 3 && q.left < p.right + 3 && p.top + 2 < q.bottom - 2 && q.top + 2 < p.bottom - 2) out.push([a, b]); }));
  return [t.length, out]; })()"""


async def part_radiation():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzTabs [data-tab="radiation"]')
        v = await radiation(page, '60Co')
        check('radiation: 60Co’s γ rays are a chart, each a stick but for the one fifty million times weaker than the strongest, and the tables of its data set are under it', (v['sticks'], v['captions'], v['saves']), (5, ['γ rays (6)', 'β− branches (3)'], True))
        check('... the line under the chart says that one is missing, and what can be done with the others', v['line'], 'Click a line to look it up. Drag across the chart to see a part of it. 1 line is too weak to show beside the strongest.')
        check('... what there is only one of is not a choice: no menu of radiation, none of daughters, no names of colours', (v['kind'], v['with'], v['keys'], v['log']), (None, None, [], 'log'))
        check('... the axes and the strongest lines are named', [x in v['ticks'] for x in ('γ energy (keV)', 'Intensity, per 100 decays of 60Co', '1332.5', '2000', '0.01')], [True] * 5)
        check('... and a screen reader is told what it is', v['label'], 'The γ rays of 60Co by itself: 6 lines from 347.14 to 2505.7 keV, the strongest at 1332.49 keV, 99.98 per 100 decays of 60Co. The arrow keys go from line to line, and the tables below list them.')
        ends = await page.js("[...[...document.querySelectorAll('#nzRadTables table')].find((t) => t.caption.textContent.startsWith('β−')).tBodies[0].rows].map((r) => r.cells[0].textContent)")
        check('... its end points are the file’s, all three: no asterisk, and no note on one', (ends, [n for n in v['notes'] if 'asterisk' in n]), (['317.88 10', '670 20', '1492 20'], []))
        check('... each γ ray in the table goes from one level to another', v['rows'][:2], ['347.14 7|0.0075 4|[E2]|2505.748 → 2158.612', '826.10 3|0.0076 8|M1+E2|2158.612 → 1332.508'])

        # A line pointed at, picked, and looked up.
        x, y = await stick(page, 1332.5, 2505.692)
        await page.move(x, y)
        check('the pointer near a stick says what it is', await page.js(TIP), ['γ 1332.492 4 keV', '99.9826 6 per 100 decays of 60Co', '60Co, β− decay', '1332.508 → 0.0 keV, E2'])
        await page.mouse(x, y)
        await page.move(20, 500)
        v = await page.js(RAD)
        check('a click picks it, and the line under the chart has it with a way to who else has one there', v['line'], '1332.492 4 keV, 99.9826 6 per 100 decays of 60Co: 60Co, β− decay. In one decay with 1173.228, 826.10, 347.14. Which nuclides have a line here? 1 line is too weak to show beside the strongest.')
        await page.click('[data-on-click="nz:radFind"]')
        await page.until("ENSDFPage.state.view", 'lines')
        await page.until("document.querySelectorAll('#nzLinesTable tbody').length > 0")
        s = await page.js("[ENSDFPage.state.finder, document.getElementById('nzLinesKind').value, document.getElementById('nzLinesE').value, [...document.querySelectorAll('#nzLinesTable tbody')].map((b) => b.dataset.key).includes('60Co'), ENSDFPage.state.tab]")
        check('... which asks the Find nuclides view for it', s, ['lines', 'g', '1332.492', True, 'radiation'])
        await page.click('#nzViews [data-view="chart"]')

        # A part of the chart, and its scale.
        a, b = await stick(page, 1000, 2505.692), await stick(page, 1500, 2505.692)
        await page.drag([(a[0] + (b[0] - a[0]) * i / 5, b[1]) for i in range(6)])
        v = await page.js(RAD)
        part = await page.js("['nzRadFrom', 'nzRadTo'].map((id) => +document.getElementById(id).value)")
        check('a drag across the chart shows that part of it, and says which, to a few keV: a pixel is seven', (v['sticks'], v['line'].endswith('2 lines in the part shown.'), [abs(got - want) < 12 for got, want in zip(part, (1000, 1500))]), (2, True, [True, True]))
        await page.click('[data-on-click="nz:radWhole"]')
        await page.click('#nzRadScale [data-value="linear"]')
        v = await page.js(RAD)
        check('... all of it is back at a press, and the scale is linear at another', (v['sticks'], v['log'], '50' in v['ticks'], '0.01' in v['ticks']), (6, 'linear', True, False))
        check('... on which there is no weakest line to leave out', 'too weak' in v['line'], False)
        await page.click('#nzRadScale [data-value="log"]')
        await page.click('#nzRadSort [data-value="intensity"]')
        v = await page.js(RAD)
        check('by intensity, the tables have the strongest first', [r.split('|')[0] for r in v['rows'][:4]], ['1332.492 4', '1173.228 3', '826.10 3', '347.14 7'])
        f = await page.save('radiation', 'svg')
        root = ET.fromstring(f['text'])
        words = [''.join(e.itertext()) for e in root.iter('{http://www.w3.org/2000/svg}text')]
        check('SVG saves the chart as a file that says what it is', (f['name'], 'var(' in f['text'], words[0], words[-1]), ('ensdf-260901-60Co-gamma.svg', False, 'The γ rays of 60Co by itself', 'ENSDF 2026-09-01 · kvotab.se/ensdf.html'))
        f = await page.save('radiation', 'png')
        check('... and PNG as an image', (f['name'], f['text'][1:4], len(f['text']) > 5000), ('ensdf-260901-60Co-gamma.png', 'PNG', True))

        # With the daughters.
        await page.ev("ENSDFPage.select('Ra-226'); 1")
        v = await radiation(page, '226Ra')
        check('226Ra: γ rays or α particles, by itself or with its daughters', (v['kind'], v['with'], v['chosen'], v['captions']), ('g', ['by itself', 'with daughters under 1 y', 'with shorter-lived daughters'], '', ['γ rays (7)', 'α particles (5)']))
        v = await along(page, '1y')
        check('with those that live less than a year the lines of 214Bi and 214Pb are there, per 100 decays of 226Ra, the strongest first',
              (v['captions'], v['rows'][:3], v['keys']), (['γ rays per 100 decays of 226Ra (376)'], ['609.321 7|45.44|214Bi|β−', '351.9320 21|35.71|214Pb|β−', '295.224 2|18.47|214Pb|β−'], ['226Ra', '222Rn', '214Pb', '214Bi', '214Po', '210Tl']))
        await page.ev("document.getElementById('nzPaneRadiation').scrollTop = 120; 1")
        down = await page.js("document.getElementById('nzPaneRadiation').scrollTop")
        await page.ev("EnsdfUI.renderRadiation(); window.__frames(4).then(() => 1)")
        check('... and drawn again, the tab is as far down as it was', (down > 60, await page.js("document.getElementById('nzPaneRadiation').scrollTop")), (True, down))
        check('... who they are and how much of the decay goes through each is said, and how many lines are too weak to be seen', (v['notes'][0].split('. ')[0], v['line'].endswith('lines are too weak to show beside the strongest.')),
              ('Taken along: 222Rn, 218Po, 214Pb, 218At 0.02 %, 214Bi, 214Po, 210Tl 0.021 %', True))
        await page.click('#nzRadKeys button', 3)
        await page.move(20, 500)
        s = await page.js("[document.querySelectorAll('#nzRadKeys button')[3].getAttribute('aria-pressed'), [...document.querySelectorAll('.nz-spec-kind')].filter((g) => +g.getAttribute('opacity') === 1).map((g) => g.dataset.key)]")
        check('a press on a name under the chart keeps its lines picked out', s, ['true', ['83,214,0']])
        await page.click('#nzRadKeys button', 3)
        f = await page.save('radiation', 'csv')
        t = Sheet(f['text'])
        check('CSV has every line of them all, with who gives it off and the share of the decays that passes through it',
              (f['name'], f['bom'], t.about.get('daughters'), [r for r in t.rows if r[1] == '609.321'], t.column('radiation').count('gamma')),
              ('ensdf-260901-226Ra-radiation-with-daughters.csv', True, 'with daughters under 1 y', [['gamma', '609.321', '7', '45.44', '', '214Bi', 'B-', '1', '214BI B- DECAY']], 376))
        await page.choose('#nzRadKind', 'a')
        v = await page.js(RAD)
        check('its α particles with theirs', (v['label'].split(':')[0], v['rows'][0].split('|')[2] in ('218Po', '214Po'), v['captions'][0].split(' (')[0]), ('The α particles of 226Ra with daughters under 1 y', True, 'α particles per 100 decays of 226Ra'))
        await page.choose('#nzRadKind', 'g')
        await page.ev("ENSDFPage.select('Th-228'); 1")
        v = await radiation(page, '228Th')
        check('the choice goes along to the next nuclide, as far as it has it: 228Th with 212Pb and 208Tl', (v['chosen'], v['with'], [r.split('|')[2] for r in v['rows'][:3]]), ('all', ['by itself', 'with shorter-lived daughters'], ['212Pb', '208Tl', '208Tl']))
        await page.ev("ENSDFPage.select('U-238'); 1")
        v = await radiation(page, '238U')
        check('... and the nuclide itself always has a colour, however weak its lines beside its daughters’ (238U)', v['keys'][0], '238U')

        # What is written in the chart, of lines near nought and near each other.
        out = {}
        for who, name, choice in (('210Pb', '210Pb', ''), ('241Am', '241Am', ''), ('226Ra', '226Ra', 'all'), ('238U', '238U', 'all'), ('232Th', '232Th', 'all'), ('152Eu', '152Eu', '')):
            await page.ev(f"ENSDFPage.select('{who}'); 1")
            await radiation(page, name)
            if choice != await page.ev("document.getElementById('nzRadWith').value"):
                await along(page, choice)
            n, touching = await page.js(TOUCHING)
            out[name] = touching if n > 6 else f'{n} texts'
        check('no text in the chart touches another, the numbers of the axes among them', out, {k: [] for k in out})
        await page.ev("ENSDFPage.select('Ra-226'); 1")
        await radiation(page, '226Ra')

        await along(page, '')

        # A level's energy the file writes with a power of ten: 229Th's isomer, 8355734E-9 keV.
        await page.ev("ENSDFPage.select('U-233'); 1")
        await radiation(page, '233U')
        await page.click('#nzRadTables [data-on-click="nz:radAll"]')
        check('233U: the rays to 229Th’s isomer at 8 eV and to its ground state are told apart, and its energy is written out',
              await page.js("['288.50', '465.37'].map((e) => [...document.querySelectorAll('#nzRadTables tbody tr')].find((r) => r.cells[0].textContent.startsWith(e)).cells[3].textContent)"), ['288.479 → 0.008355734', '465.447 → 0.0'])
        await page.ev("ENSDFPage.select('Th-229m'); 1")
        await page.click('#nzTabs [data-tab="nuclide"]')
        check('... on the Nuclide tab too', await page.js("[document.getElementById('nzState').selectedOptions[0].textContent, [...document.querySelectorAll('#nzPaneNuclide dd')].map((e) => e.textContent).filter((t) => t.startsWith('0.008')), document.querySelector('#nzPaneNuclide tr.current').cells[1].textContent]"),
              lambda v: '0.008355734 keV' in v[0] and v[1][0].startswith('0.008355734 keV 11') and v[2].startswith('0.008355734'))
        await page.click('#nzTabs [data-tab="radiation"]')

        # Worked out, or not there.
        await page.ev("ENSDFPage.select('Na-22'); 1")
        v = await radiation(page, '22Na')
        check('22Na: the photons of its positrons are a dashed stick at 511 keV, said to be worked out, and not in the table, which is the file’s',
              (v['sticks'], v['dashed'], v['notes'][0], v['captions'], 'ε decay' in await page.ev("document.querySelector('#nzRadTables h4').textContent")),
              (2, 1, 'The annihilation line at 511.0 keV, 179.9 per 100 decays, is worked out here, two photons for each positron: ENSDF has no record of it.', ['γ rays (1)', 'ε and β+ branches (2)'], True))
        await page.ev("ENSDFPage.select('Cu-56'); 1")
        v = await radiation(page, '56Cu')
        check('56Cu: its branches’ positrons add up to more than one for each decay: one is counted, and that is said', v['notes'][0],
              'The annihilation line at 511.0 keV, 200 per 100 decays, is worked out here, two photons for each positron: ENSDF has no record of it. The positrons in the data set add up to 128.2 per 100 decays; one is counted for each decay.')
        await page.ev("ENSDFPage.select('Na-20'); 1")
        v = await radiation(page, '20Na')
        sets = await page.js("[...document.querySelectorAll('#nzRadTables .nz-rad')].map((s) => [s.querySelector('.nz-raw').textContent, [...s.querySelectorAll('caption')].map((c) => c.textContent).find((c) => c.startsWith('γ'))])")
        twice = [n for n in v['notes'] if 'twice over' in n]
        check('20Na: one decay in two data sets: the chart has the lines of one of them, the tables have those of both, and it is said which',
              (twice, sets, int(re.search(r': (\d+) lines', v['label']).group(1)) < 16 + 23, sum(1 for x in v['ticks'] if x == '1633.6')),
              (['The ε decay of 20Na is in the database twice over. The chart has the lines of the data set 20NA B+ DECAY:2, and the tables have those of both.'], [['20NA B+A DECAY', None], ['20NA B+ DECAY:1', 'γ rays (16)'], ['20NA B+ DECAY:2', 'γ rays (23)']], True, 1))
        check('... and what the chart leaves out is counted: ten of which there is only an upper limit', [n for n in v['notes'] if n.startswith('Not on the chart')], ['Not on the chart: 10 given only as an upper limit.'])
        check('... and a share that the file writes 8.E-5 is set as the others are', await page.js("[...document.querySelectorAll('#nzRadTables td')].map((c) => c.textContent).filter((c) => /^8/.test(c) && /5 3$|E-/.test(c))"), ['8×10−5 3'])
        await page.ev("ENSDFPage.select('Cs-137'); 1")
        await radiation(page, '137Cs')
        check('137Cs: of three end points one is not in the file: it alone has an asterisk', await page.js("[...[...document.querySelectorAll('#nzRadTables table')].find((t) => t.caption.textContent.startsWith('β−')).tBodies[0].rows].map((r) => r.cells[0].textContent).sort()"), ['1176 1', '514.03 23', '892.13*'])
        await page.ev("ENSDFPage.select('K-40'); 1")
        v = await radiation(page, '40K')
        b = await page.js("[...document.querySelectorAll('#nzRadTables table')].find((t) => t.caption.textContent.startsWith('β−')).tBodies[0].rows[0].cells[0].textContent")
        check('an end point the file does not give is worked out, and said to be (40K: Q less nothing, 1310.9 keV)', (b, [n for n in v['notes'] if 'asterisk' in n]),
              ('1310.89*', ['An end point Emax with an asterisk is worked out, the Q-value less the level fed: ENSDF gives one only where it was measured.']))
        await page.ev("ENSDFPage.select('Ni-60'); 1")
        v = await radiation(page, '60Ni')
        said = "document.querySelector('#nzPaneRadiation p:not([hidden])').textContent.trim()"
        check('a stable nuclide has no chart, no table and nothing to save, and the tab goes on to what decays to it', (v['label'], v['captions'], v['saves'], await page.ev(said), await page.js("[...document.querySelectorAll('#nzPaneRadiation a.nz-nuc')].map((a) => a.textContent)")),
              (None, [], False, '60Ni is stable: it does not decay.', ['60Co', '60Cu', '60mCo']))
        await page.ev("ENSDFPage.select('Te-128'); 1")
        await radiation(page, '128Te')
        none = [await page.ev(said)]
        await page.ev("ENSDFPage.select('Pt-202'); 1")
        await page.need("document.getElementById('nzWho').textContent.startsWith('202Pt ') && !!document.getElementById('nzRadWith') && document.getElementById('nzRadWith').getClientRects().length > 0", 'the tab of 202Pt')
        await page.choose('#nzRadWith', '')
        await page.need("document.getElementById('nzRadNone').hidden", 'what is said of 202Pt by itself', False)
        none.append(await page.ev("document.getElementById('nzRadNone').textContent.trim()"))
        v = await along(page, 'all')
        check('a radioactive one whose data sets give nothing of its own says so: 128Te, and 202Pt, whose daughter 202Au has lines to take along', (none, {r.split('|')[2] for r in v['rows']}),
              ([f'None of this database’s decay data sets lists radiation of {who}.' for who in ('128Te', '202Pt')], {'202Au'}))
        await page.ev("ENSDFPage.select('Cf-252'); 1")
        v = await radiation(page, '252Cf')
        check('252Cf: the γ rays of its fission fragments are folded away under what it gives off itself', (v['sticks'], await page.js("(() => { const d = document.querySelector('.nz-sf'); return [d.open, d.querySelector('summary').textContent.replace(/\\d+/, 'n')]; })()")), (4, [False, 'Spontaneous fission: γ rays of n fission fragments']))
        check('radiation: no error reached the console', page.errors, [])

    # The view and the tab ask for the same file at the same time as the page starts: each is to have it.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="scheme"]')
        await page.click('#nzTabs [data-tab="radiation"]')
        await drawn(page, 'Decay scheme of 60Co')
        await radiation(page, '60Co')
        await page.reload()
        s, r = await drawn(page, 'Decay scheme of 60Co'), await radiation(page, '60Co')
        check('opened together by a reload, the decay scheme and the Radiation tab both come', (s['rays'], r['sticks'], s['view']), (6, 5, 'scheme'))
        await page.ev("ENSDFPage.select('Cs-137'); 1")
        s, r = await drawn(page, 'Decay scheme of 137Cs'), await radiation(page, '137Cs')
        check('... and both follow to another nuclide', (s['names'], r['captions'][:2]), (['barium-137m', 'barium-137'], ['γ rays (2)', 'β− branches (3)']))
        await page.call('Network.setBlockedURLs', {'urls': ['*/a/152.js']})
        await page.ev("ENSDFPage.select('Eu-152'); 1")
        await page.until("/could not be loaded/.test(document.getElementById('nzSchemeEmpty').textContent) && !document.getElementById('nzSchemeEmpty').hidden", tries=120)
        s = await page.js("[document.getElementById('nzSchemeEmpty').textContent, document.getElementById('nzPaneRadiation').textContent]")
        check('a file that does not arrive is said in both, not taken for a nuclide with no decay data set, with a way to try again', s, ['The detailed data could not be loaded.Try again', 'The detailed data could not be loaded.Try again'])
        await page.click('#nzTabs [data-tab="levels"]')
        await page.until("/could not be loaded/.test(document.getElementById('nzPaneLevels').textContent)", tries=120)
        check('... on the Levels tab too', await page.ev("document.getElementById('nzPaneLevels').textContent"), 'The detailed data could not be loaded.Try again')
        await page.call('Network.setBlockedURLs', {'urls': []})
        await page.click('#nzPaneLevels button')
        await page.until("!!document.querySelector('#nzPaneLevels table')", tries=80)
        await page.click('#nzSchemeEmpty button')
        s = await drawn(page, 'Decay scheme of 152Eu')
        check('... and then both have it', (s['rays'] > 20, await page.ev("document.querySelectorAll('#nzPaneLevels tbody tr').length > 10")), (True, True))

        # The state's own file comes, that of a daughter taken along does not.
        LOST = "(() => { const p = document.getElementById('nzRadLost'); return p && !p.hidden ? p.textContent : ''; })()"
        await page.call('Network.setBlockedURLs', {'urls': ['*/a/214.js*']})
        await page.click('#nzTabs [data-tab="radiation"]')
        await page.ev("ENSDFPage.select('Ra-226'); 1")
        await radiation(page, '226Ra')
        check('a daughter’s file is not missed while the nuclide is by itself', await page.ev(LOST), '')
        n = (await along(page, 'all'))['sticks']
        check('with its daughters, the tab says whose lines are not there', await page.ev(LOST), 'The lines of 214Pb, 214Bi, 214Po are not here: their data could not be loaded. Try again')
        f = await page.save('radiation', 'csv')
        check('... and so does what is saved of it: the table', [r for r in f['text'].splitlines() if 'not in this file' in r], ['"not in this file","the lines of 214Pb, 214Bi, 214Po, whose data could not be loaded"'])
        f = await page.save('radiation', 'svg')
        check('... and the chart', 'Without the lines of 214Pb, 214Bi, 214Po, whose data could not be loaded.' in ' '.join(''.join(e.itertext()) for e in ET.fromstring(f['text']).iter('{http://www.w3.org/2000/svg}text')), True)
        await page.call('Network.setBlockedURLs', {'urls': []})
        await page.click('#nzRadLost button')
        await page.until(f"{LOST} === ''", tries=80)
        v = await page.js(RAD)
        check('... Try again, the file let through, brings them', (v['sticks'] > n + 20, await page.ev(LOST)), (True, ''))


# --------------------------------------------------------------------- others
# Whose radiation can be shown on the tab, what is said of it, and what it is drawn as.
SETS = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], vis = (e) => !!e && e.getClientRects().length > 0;
  return { sets: all('#nzRadSets button').filter(vis).map((b) => [b.textContent, b.getAttribute('aria-pressed')]), whose: vis(q('#nzRadWhose')) ? q('#nzRadWhose').textContent : '', none: vis(q('#nzRadNone')) ? q('#nzRadNone').textContent : '',
    label: vis(q('.nz-spec-svg')) ? q('.nz-spec-svg').getAttribute('aria-label') : '', with: vis(q('#nzRadWith')), heads: all('#nzRadTables h4').map((h) => `${h.textContent} · ${h.nextElementSibling.textContent}`.replace(/\\s+/g, ' ').trim()), cols: all('#nzRadTables th').map((h) => h.textContent),
    notes: all('#nzRadTables .nz-note').map((c) => c.textContent), saves: vis(q('[data-save="radiation"]')), focus: document.activeElement.dataset.i || '' }; })()"""


async def shown_sets(page, name, pressed=None):
    """The Radiation tab for a nuclide, once the button named is the one pressed, or, with none named, once it is there."""
    await page.need(of_nuclide(name), f'radiation from {name}')
    if pressed:
        await page.need("[...document.querySelectorAll('#nzRadSets button')].some((b) => b.textContent === %s && b.getAttribute('aria-pressed') === 'true')" % json.dumps(pressed), f'“{pressed}” pressed')
    return await page.js(SETS)


async def part_others():
    together = lambda a, b: f'Measured on {a} and {b} together: what each of them gives off is not told apart.'
    async with tab() as page:
        # Two isomers measured together, beside the ground state's own data set.
        await page.goto(BASE + '#108In')
        await page.click('#nzTabs [data-tab="radiation"]')
        own = await shown_sets(page, '108In')
        check('others: 108In has its own decay data set, and one of it and its isomer together: a button for each, its own on show', (own['sets'], own['whose'], own['label'].startswith('The γ rays of 108In by itself: ')), ([['108In', 'true'], ['ε with 108mIn', 'false']], '', True))
        await page.click('#nzRadSets button', 1)
        v = await shown_sets(page, '108In', 'ε with 108mIn')
        check('... a press shows the other in its place, and says whose lines they are and that their intensities do not compare from level to level', (v['whose'], v['label']),
              (together('108In', '108mIn'), 'The γ rays of 108In + 108mIn: 656 lines from 105.5 to 4238.8 keV, the strongest at 166.3 keV, intensity 100 relative to the others from the same level. The arrow keys go from line to line, and the tables below list them.'))
        check('... the table is that data set’s alone, its intensities said to be those in the level, and the keyboard stays on the button', (v['heads'], v['cols'][1], any('those from different levels cannot be compared' in n for n in v['notes']), v['focus']),
              (['ε decay to 108Cd · data set 108IN EC DECAY (58.0 M+39.6 M) · branching 1 · Q = 5157 keV 36'], 'Iγ (in its level)', True, '0'))
        f = await page.save('radiation', 'csv')
        t = Sheet(f['text'])
        check('... the file saved is named for the two, and each row says what its data set is of and what its intensity is relative to',
              (f['name'], t.head[8], t.head[-1], {(r[1], r[8], r[-1]) for r in t.rows if r[3] == 'gamma'}),
              ('ensdf-260901-108In-with-108mIn-radiation.csv', 'intensity is', 'the data set is of', {('108IN EC DECAY (58.0 M+39.6 M)', 'relative to the others from the same level', '108In + 108mIn')}))
        f = await page.save('radiation', 'svg')
        words = [''.join(e.itertext()) for e in ET.fromstring(f['text']).iter('{http://www.w3.org/2000/svg}text')]
        check('... and so does the chart', (f['name'], words[0], 'Intensity, relative to the others from the same level' in words), ('ensdf-260901-108In-with-108mIn-gamma.svg', 'The γ rays of 108In + 108mIn', True))
        await page.click('#nzRadSets button', 1)
        v = await shown_sets(page, '108In', '108In')
        check('... pressed again, the nuclide’s own are back', (v['whose'], v['label'], v['heads']), ('', own['label'], own['heads']))

        # The same two on the scheme.
        await page.click('#nzViews [data-view="scheme"]')
        v = await drawn(page, 'Decay scheme of 108In:')
        check('its scheme has the same two on the bar, the state’s own first', (v['decays'], [n for n in v['notes'] if 'together' in n]), ([['ε → 108Cd 100 %', 'true'], ['ε → 108Cd with 108mIn', 'false']], []))
        await page.click('#nzSchemeDecays button', 1)
        v = await drawn(page, 'Decay scheme of 108In + 108mIn')
        check('... a press draws the other: both names at the top with both half-lives, and no share of the decays beside the levels', (v['decays'], [x for x in v['texts'] if '108mIn' in x or 'min' in x][:2]),
              ([['ε → 108Cd 100 %', 'false'], ['ε → 108Cd with 108mIn', 'true']], ['108In + 108mIn', '58.0 min + 39.6 min']))
        check('... what it is of, which γ rays are drawn and what their intensities are is said under it, and in the drawing', (v['notes'][:3], v['texts'][-2:]),
              ([together('108In', '108mIn'), '26 of 688 γ rays and 14 of 194 levels are drawn: the lowest levels, with every γ ray that leaves them.', 'The data set gives each γ ray relative to the others from the same level, and not to the decays: those from different levels cannot be compared.'],
               ['Energies in keV, γ rays relative to the others from the same level. Levels are not to scale.', 'ENSDF 2026-09-01: 108IN EC DECAY (58.0 M+39.6 M)']))
        await page.move(*await on_ray(page, '633.0'))
        check('... pointed at, 633 keV says so too', (await page.js(TIP))[:4], ['γ 633.0 keV', '100 (relative to the others from the level)', 'E2', 'from the level at 632.99 (2+) to 0.0 (0+)'])
        await page.move(20, 500)
        f = await page.save('scheme', 'svg')
        check('... and the drawing saved is named for the two', f['name'], 'decay-scheme-108In-with-108mIn.svg')
        await page.click('#nzSchemeDecays button', 1)
        v = await drawn(page, 'Decay scheme of 108In:')
        check('... pressed again, it gives way to the state’s own, the keyboard still on it', (v['decays'], await page.ev("document.activeElement.dataset.i")), ([['ε → 108Cd 100 %', 'true'], ['ε → 108Cd with 108mIn', 'false']], '1'))
        await page.ev("ENSDFPage.select('In-108m'); 1")
        v, r = await drawn(page, 'Decay scheme of 108mIn:'), await shown_sets(page, '108mIn')
        check('the isomer has the same data set beside its own, there called by the ground state’s name', (v['decays'][-1], r['sets']), (['ε → 108Cd with 108In', 'false'], [['108mIn', 'true'], ['ε with 108In', 'false']]))

        # One with no data set of its own opens with the one it shares.
        await page.ev("ENSDFPage.select('Cs-118'); 1")
        v, r = await drawn(page, 'Decay scheme of 118Cs + 118m1Cs'), await shown_sets(page, '118Cs')
        check('118Cs, which has none of its own, opens with the one it shares, and as that is all there is, nothing to press', (v['decays'], v['notes'][0], r['sets'], r['whose'], r['label'].startswith('The γ rays of 118Cs + 118m1Cs: ')),
              ([['ε → 118Xe with 118m1Cs', None]], together('118Cs', '118m1Cs'), [], together('118Cs', '118m1Cs'), True))
        await page.ev("ENSDFPage.select('Tl-187'); 1")
        r = await shown_sets(page, '187Tl', 'ε with 187mTl')
        await page.click('#nzRadSets button', 0)
        w = await shown_sets(page, '187Tl', '187Tl')
        check('187Tl has none of its own either, but daughters to take along: its name is a button too, and says why there is nothing under it by itself', (r['sets'], r['with'], w['none'], w['with'], w['label']),
              ([['187Tl', 'false'], ['ε with 187mTl', 'true']], False, 'None of this database’s decay data sets gives the radiation of 187Tl by itself.', True, ''))
        v = await along(page, 'all')
        check('... with them it has their lines', (v['captions'], len(v['rows'])), lambda g: g[0][0].startswith('γ rays per 100 decays of 187Tl') and g[1] == 4)
        await along(page, '')

        # A level that is none of the states listed, of a stable nuclide.
        await page.ev("ENSDFPage.select('Pb-206'); 1")
        await page.until("document.getElementById('nzSchemeEmpty').textContent.startsWith('206Pb')", tries=120)
        v, r = await page.js(SCHEME), await shown_sets(page, '206Pb')
        check('206Pb is stable, and the database has the decay of a level of it: that is offered, not shown for the nuclide', (v['empty'], v['drawn'], r['sets'], r['none'].strip(), r['label'], r['heads'], r['saves']),
              ('206Pb is stableThere is no decay to draw.The database also has:IT from 4027.3 keVThe decays that lead to it, with its levels and γ rays, are those of 210Po, 206Bi, 206Tl.', False, [['IT from 4027.3 keV', 'false']], '206Pb is stable: it does not decay. The database also has:', '', [], False))
        level = 'This is the decay of a level of 206Pb at 4027.3 keV, 12+, T½ 202 ns, which matches none of the states listed here.'
        await page.click('#nzRadSets button')
        r = await shown_sets(page, '206Pb', 'IT from 4027.3 keV')
        await page.click('#nzSchemeEmpty button.nz-decay')
        v = await drawn(page, 'Decay scheme of 206Pb at 4027.3 keV')
        check('... a press shows it, on the tab and in the view, and says what it is', (r['whose'], r['label'].split(':')[0], v['notes'][0], v['rays'], v['levels']), (level, 'The γ rays of 206Pb at 4027.3 keV', level, 11, 9))
        t = v['texts']
        check('... drawn from that level down by way of the isomer, 803 keV at the end', ([x in t for x in ('IT 100 % from 4027.3 keV', '4027.2', '12+', '202 ns', '7-', '125.1 µs', '803.0499')], t[-2]), ([True] * 7, 'Energies in keV, γ rays per 100 decays of 206Pb at 4027.3 keV. Levels are not to scale.'))
        await page.click('#nzSchemeDecays button')
        await page.until("document.getElementById('nzSchemeEmpty').hidden", False)
        check('... pressed again, it goes, and the keyboard stays on it', (await page.js(SCHEME))['empty'].startswith('206Pb is stable') and await page.ev("document.activeElement.textContent"), 'IT from 4027.3 keV')
        await page.ev("ENSDFPage.select('Fr-215'); 1")
        v, r = await drawn(page, 'Decay scheme of 215Fr:'), await shown_sets(page, '215Fr')
        check('215Fr decays by itself and from four levels above: its own is shown, with a button for each of the others', (v['decays'], r['sets']),
              ([['α → 211At 100 %', 'true']] + [[f'α → 211At from {e} keV', 'false'] for e in ('835.5', '1121.5', '1440.0', '1573.1')], [['215Fr', 'true']] + [[f'α from {e} keV', 'false'] for e in ('835.5', '1121.5', '1440.0', '1573.1')]))

        # Atoms without their electrons.
        await page.ev("ENSDFPage.select('Dy-163'); 1")
        await page.until("document.getElementById('nzSchemeEmpty').textContent.startsWith('163Dy')", tries=120)
        await shown_sets(page, '163Dy')
        await page.click('#nzRadSets button')
        r = await shown_sets(page, '163Dy', 'β− of 163Dy66+')
        check('163Dy is stable as an atom; that of its bare nuclei is told as theirs', (r['whose'], r['heads'][0].split(' · ')[1]), ('This is the decay of 163Dy66+, atoms stripped of 66 electrons, with a half-life of 48 d. The Q-value is that of the whole atom.', 'data set 163DY[+66] B- DECAY (48 D)'))

        # Matched by its half-life, and one that nothing gives anything of.
        await page.ev("ENSDFPage.select('Ru-113m'); 1")
        v, r = await drawn(page, 'Decay scheme of 113mRu'), await shown_sets(page, '113mRu')
        near = ['The data set has 113mRu at 130 keV, (11/2-), 510 ms: it is matched by its half-life, not by its energy or spin.', 'The data set has 113mRu at ≈ 120 keV, (7/2-), 0.51 s: it is matched by its spin and half-life, not by its energy.']
        check('113mRu: over each data set that has it at another energy stands by what it was matched, and under its drawing', (r['notes'][:2], v['notes'][0], r['sets']), (near, near[0], []))
        await page.ev("ENSDFPage.select('Er-146'); 1")
        await page.until("document.getElementById('nzSchemeEmpty').textContent.includes('146Er')", tries=120)
        await shown_sets(page, '146Er')
        lists = 'None of this database’s decay data sets lists radiation of 146Er.'
        check('146Er has none of either kind: that is said in both, with the decay that leads to it', ((await page.js(SCHEME))['empty'], await page.ev("document.querySelector('#nzPaneRadiation p:not([hidden])').textContent.trim()")),
              (f'No scheme of the decay of 146Er{lists}The decay that leads to it, with its levels and γ rays, is that of 147mTm.', lists))

        # Fission measured on two nuclides at once, in the group of the fragments.
        await page.ev("ENSDFPage.select('Cf-252'); 1")
        r = await shown_sets(page, '252Cf')
        n = [x for x in r['notes'] if x.startswith('Measured on ')]
        check('252Cf: of its fission fragments those measured on 248Cm at the same time are there too, and said to be', (set(n) >= {together('248Cm', '252Cf')}, len(n) > 5, r['sets']), (True, True, []))

        # From the daughter's list of data sets.
        for daughter, dsid, label, name in (('Cd-108', '108IN EC DECAY (58.0 M+39.6 M)', 'Decay scheme of 108In + 108mIn', '108In'), ('Pb-206', '206PB IT DECAY', 'Decay scheme of 206Pb at 4027.3 keV', '206Pb')):
            await page.ev(f"ENSDFPage.select('{daughter}'); 1")
            await page.click('#nzTabs [data-tab="datasets"]')
            here = "[...document.querySelectorAll('#nzPaneDatasets tbody button')].find((b) => b.dataset.dsid.startsWith(%s))" % json.dumps(dsid)
            await page.until(f'!!{here}', tries=80)
            await page.ev(f'{here}.click(); 1')
            v = await drawn(page, label)
            check(f'the data set “{dsid}”, pressed in the list of {daughter}, opens {name} with it drawn', ({'49,108,0': '108In', '82,206,0': '206Pb'}.get(v['sel']), [d for d, p in v['decays'] if p == 'true']), lambda g, name=name: g[0] == name and len(g[1]) == 1 and ('with 108mIn' in g[1][0] or 'from 4027.3 keV' in g[1][0]))
        check('others: no error reached the console', page.errors, [])

    # The daughter of one of them is in a file nothing else here needs, and it does not come: the lines are there all the same.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzTabs [data-tab="radiation"]')
        await page.call('Network.setBlockedURLs', {'urls': ['*/a/054.js*']})
        await page.ev("ENSDFPage.select('Ni-58'); 1")
        v = await shown_sets(page, '58Ni')
        LOST = "(() => { const p = document.getElementById('nzRadLost'); return p && !p.hidden ? p.textContent : ''; })()"
        before = await page.ev(LOST)
        await page.click('#nzRadSets button')
        name = v['sets'][0][0]
        w = await shown_sets(page, '58Ni', name)
        rows = await page.js("document.querySelectorAll('#nzRadTables tbody tr').length")
        check('58Ni, stable, has an α decay from a level of its own: the daughter’s file is asked for with it, and without it the lines are shown all the same',
              (name.split(' ')[:2], before, await page.ev(LOST), w['whose'].split(' at ')[0], rows > 0), (['α', 'from'], '', 'The levels of the daughter could not be loaded, so a few γ rays may lack the level they end in. Try again', 'This is the decay of a level of 58Ni', True))
        await page.call('Network.setBlockedURLs', {'urls': []})
        await page.click('#nzRadLost button')
        await page.until(f"{LOST} === ''", tries=80)
        check('... Try again brings it, the same data set still on show', (await page.ev(LOST), (await page.js(SETS))['sets']), ('', [[name, 'true']]))


# -------------------------------------------------------------------- sources
# This site's other tools. On the site their pages lie beside this one; the repository of this tool alone
# does not hold them, and its links to them go to kvotab.se.
TOP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CHAINS, DOSES = (('./' if os.path.exists(os.path.join(TOP, page)) else 'https://kvotab.se/') + page for page in ('rdc.html', 'dose_coefficients.html'))
# The links to them.
OWN = "[...document.querySelectorAll('.nz-elsewhere a')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('./') || h.startsWith('https://kvotab.se/'))"


async def part_sources():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        # The clipboard of a browser under test is not the reader's: what is copied is kept instead.
        await page.ev("window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } } }); 1")
        c = await page.js("(() => { const d = document.querySelector('.nz-cite'); return { text: d.textContent.replace(/\\s+/g, ' ').trim(), buttons: [...d.querySelectorAll('.nz-copy')].map((b) => [b.textContent, b.getAttribute('aria-label')]) }; })()")
        check('sources: 60Co’s evaluation is cited as NNDC asks, and the database for more nuclides than ten, each with a way to copy it',
              (c['text'], c['buttons']),
              ('E. Browne and J.K. Tuli, Nucl. Data Sheets 114, 1849 (2013). CopyFor the data of more than ten nuclides: From ENSDF database as of September 1, 2026. Version available at https://www.nndc.bnl.gov/ensdfarchivals/ Copy', [['Copy', 'Copy: how the evaluation is cited'], ['Copy', 'Copy: how the database is cited']]))
        await page.click('.nz-copy')
        s = await page.js("[window.__copied, document.querySelector('.nz-copy').textContent]")
        check('... which it does, and says so', s, [['E. Browne and J.K. Tuli, Nucl. Data Sheets 114, 1849 (2013).'], 'Copied'])
        links = await page.js("[...document.querySelectorAll('.nz-elsewhere a')].map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel])")
        out = ['_blank', 'noopener noreferrer']
        check('the same nuclide elsewhere: two tools of this site, in this tab, and three pages of NNDC’s, in another', links,
              [['Radionuclide Decay Chains', f'{CHAINS}#Co-60;db=ensdf-260901', '', ''], ['Dose Coefficients', f'{DOSES}#nuclide=Co-60', '', ''],
               ['the adopted data as printed', 'https://www.nndc.bnl.gov/ensnds/60/Co/adopted.pdf', *out], ['levels', 'https://www.nndc.bnl.gov/nudat3/getdataset.jsp?nucleus=60Co&unc=NDS', *out],
               ['decay radiation', 'https://www.nndc.bnl.gov/nudat3/decaysearchdirect.jsp?nuc=60Co&unc=NDS', *out]])
        await page.ev("ENSDFPage.select('Ni-60'); 1")
        names = await page.js("[...document.querySelectorAll('.nz-elsewhere a')].map((a) => a.textContent)")
        check('... a stable one is not sent where only radioactive ones are', names, ['the adopted data as printed', 'levels'])
        sent = {}
        for name in ('Hf-178m2', 'Es-252', 'He-9'):
            await page.ev(f"ENSDFPage.select('{name}'); 1")
            sent[name] = await page.js(OWN)
        check('... each has the name it goes by there, 178m2Hf that of ICRP 107, and is sent only where it is: 252Es is not in ICRP 107, and 9He, whose half-life is unknown, has no chain over time', sent,
              {'Hf-178m2': [f'{CHAINS}#Hf-178m2;db=ensdf-260901', f'{DOSES}#nuclide=Hf-178m'], 'Es-252': [f'{CHAINS}#Es-252;db=ensdf-260901'], 'He-9': []})
        await page.ev("ENSDFPage.select('Ni-60'); 1")

        # The data sets, and the decay one is of.
        await page.click('#nzTabs [data-tab="datasets"]')
        await page.until("!!document.querySelector('#nzPaneDatasets table')", tries=80)
        rows = await page.js("[...document.querySelectorAll('#nzPaneDatasets tbody tr')].map((tr) => ({ text: [...tr.cells].map((c) => c.textContent.trim()).join('|'), go: tr.querySelector('button') ? tr.querySelector('button').dataset.dsid : null, says: (tr.querySelector('button') || {}).textContent, refs: [...tr.querySelectorAll('a')].map((a) => [a.textContent, a.href]) }))")
        check('the Data sets tab: decay data sets are pressed, the others are not', (sorted({(r['text'].split('|')[0], bool(r['go'])) for r in rows})), lambda s: ('adopted', False) in s and ('decay', True) in s and ('reaction', False) in s and ('decay', False) not in s and ('reaction', True) not in s)
        check('... each reference is a link to its entry in Nuclear Science References', ([r['refs'] for r in rows if (r['go'] or '').startswith('60CO B- DECAY (10')], all(u == f'https://www.nndc.bnl.gov/nsr/nsrlink.jsp?{t}' for r in rows for t, u in r['refs'])),
              ([[['1963Sc14', 'https://www.nndc.bnl.gov/nsr/nsrlink.jsp?1963Sc14']]], True))
        check('... and each is named in words, over the name that the file gives it', [r['says'] for r in rows if (r['go'] or '').startswith('60CO B- DECAY')], ['60Co β− decay (1925.28 d)', '60Co β− decay (10.467 min)'])
        nth = [i for i, r in enumerate(r for r in rows if r['go']) if r['go'].startswith('60CO B- DECAY (1925')][0]
        await page.click('#nzPaneDatasets tbody button', nth)
        v = await drawn(page, 'Decay scheme of 60Co')
        check('60Ni’s data set “60CO B- DECAY” opens the decay it is of', (v['sel'], v['view'], v['texts'][-1]), ('27,60,0', 'scheme', 'ENSDF 2026-09-01: 60CO B- DECAY (1925.28 D)'))
        await page.click('#nzTabs [data-tab="datasets"]')
        await page.until("[...document.querySelectorAll('#nzPaneDatasets tbody button')].some((b) => /IT DECAY/.test(b.dataset.dsid))", tries=80)
        await page.ev("[...document.querySelectorAll('#nzPaneDatasets tbody button')].find((b) => /IT DECAY/.test(b.dataset.dsid)).click(); 1")
        v = await drawn(page, 'Decay scheme of 60mCo')
        check('... and one of an isomer opens that isomer, its decay to the ground state drawn alone', (v['sel'], v['decays'][0]), ('27,60,1', ['IT 99.75 %', 'true']))
        # Parents whose names are no symbol of two letters, and data sets that cannot be drawn.
        async def press(name, dsid):
            await page.ev(f"ENSDFPage.select('{name}'); 1")
            await page.click('#nzTabs [data-tab="datasets"]')
            here = "[...document.querySelectorAll('#nzPaneDatasets tbody button')].find((b) => b.dataset.dsid.startsWith(%s))" % json.dumps(dsid)
            await page.until(f'!!{here}', tries=80)
            await page.ev(f'{here}.click(); 1')
        seen = []
        for name, dsid, label in (('O-16', '16N B- DECAY', 'Decay scheme of 16N'), ('H-1', '1NN B- DECAY', 'Decay scheme of n')):
            await press(name, dsid)
            v = await drawn(page, label)
            seen.append([v['sel'], v['texts'][-1]])
        check('a data set of nitrogen opens nitrogen, “16N” being no neutron, and the neutron’s own “1NN” the neutron', seen,
              [['7,16,0', 'ENSDF 2026-09-01: 16N B- DECAY'], ['0,1,0', 'ENSDF 2026-09-01: 1NN B- DECAY (613.9 S)']])
        cannot = lambda dsid: f'The data set {dsid} is not drawn: it lists no radiation.'
        await press('N-21', '22C B-N DECAY')
        await page.until("/^No scheme of the decay of 22C/.test(document.getElementById('nzSchemeEmpty').textContent)")
        check('one that lists no radiation is said to be not drawn: alone, as 22C’s', await page.js("[...document.querySelectorAll('#nzSchemeEmpty h2, #nzSchemeEmpty p')].map((e) => e.textContent)"), ['No scheme of the decay of 22C', cannot('22C B-N DECAY (6.1 MS)')])
        # The scheme it leads to has been drawn before, for itself, and the chart is open.
        await page.ev("ENSDFPage.select('O-24'); 1")
        plain = (await drawn(page, 'Decay scheme of 24O'))['notes'][0]
        await page.click('#nzViews [data-view="chart"]')
        await press('F-23', '24O B-N DECAY')
        await page.until("ENSDFPage.state.view === 'scheme' && document.querySelector('#nzSchemeNote li').textContent.startsWith('The data set')")
        v = await drawn(page, 'Decay scheme of 24O')
        check('... or first under the decays that are, as 24O’s, which has no such line by itself', (v['decays'], v['notes'][0], plain == v['notes'][1], v['texts'][-1]), ([['β− → 24F 100 %', None]], cannot('24O B-N DECAY'), True, 'ENSDF 2026-09-01: 24O B- DECAY'))
        await press('Ne-25', '26F B-N DECAY (2.2 MS)')
        v = await drawn(page, 'Decay scheme of 26mF')
        first = v['notes'][0]
        await page.ev("document.documentElement.dispatchEvent(new Event('kvot-theme-change')); 1")
        await asyncio.sleep(0.4)
        still = (await page.js(SCHEME))['notes'][0]
        await page.click('#nzSchemeDecays button', 1)
        await page.until("document.querySelectorAll('#nzSchemeDecays button')[1].getAttribute('aria-pressed') === 'true'")
        check('... and it opens the isomer its name tells by the half-life, 26mF. That is said until another decay is chosen', (v['sel'], first, still, 'is not drawn: it lists' in ' '.join((await page.js(SCHEME))['notes'])),
              ('9,26,1', cannot('26F B-N DECAY (2.2 MS)'), cannot('26F B-N DECAY (2.2 MS)'), False))
        # Of a database that was opened, the site's other tools know nothing.
        await open_zip(page, 'ensdf_250803.zip', fixture_zip_b64())
        await page.until("ENSDFPage.state.source.kind !== 'builtin'", tries=80)
        await page.ev("ENSDFPage.select('H-3'); 1")
        await page.click('#nzTabs [data-tab="nuclide"]')
        s = await page.js(f"[{OWN}, document.querySelectorAll('.nz-elsewhere a').length, document.querySelector('.nz-cite').textContent.includes('as of August 3, 2025')]")
        check('of a database that was opened, 3H is sent to NNDC only, and the date to cite is that of the file’s name', s, [[], 3, True])
        check('sources: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------- small
SIDEWAYS = """(() => { const over = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5; }).map((e) => e.id || e.className || e.tagName);
  return [document.documentElement.scrollWidth <= innerWidth, over(%s)]; })()"""
# The colour of every text of a drawing against the ground it stands on, the least contrast first.
TEXTS = """(() => { const svg = document.querySelector(%s), rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number).slice(0, 3), bg = rgb(getComputedStyle(svg.querySelector('rect')).fill);
  const seen = new Map(); for (const t of svg.querySelectorAll('text, tspan')) if (t.textContent.trim()) seen.set(getComputedStyle(t).fill, t.textContent); return [bg, [...seen].map(([c, t]) => [rgb(c), t])]; })()"""


# The words of a picture as it is saved, laid out by the browser: those that run past its edges.
PAST = """((text) => { const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0'; box.innerHTML = text.slice(text.indexOf('<svg')); document.body.appendChild(box);
  const svg = box.firstChild, r = svg.getBoundingClientRect(), k = r.width / svg.viewBox.baseVal.width, t = [...svg.querySelectorAll('text')];
  const out = t.filter((e) => { const b = e.getBoundingClientRect(); return b.left < r.left - 0.5 * k || b.right > r.right + 0.5 * k || b.top < r.top - k || b.bottom > r.bottom + k; }).map((e) => e.textContent);
  box.remove(); return [t.length > 4, out]; })(%s)"""


# ---------------------------------------------------------------------- trends
TREND = """(() => { const g = (id) => document.getElementById(id), text = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : null), svg = document.querySelector('#nzTrendChart:not([hidden]) svg'), t = document.querySelector('#nzTrendTable table');
  const saves = document.querySelector('[data-save="trends"]').getClientRects().length > 0; if (!t) return { empty: text(g('nzPaneTrends')), line: text(g('nzTrendLine')), saves };
  return { saves, title: text(g('nzTrendTitle')), what: g('nzTrendWhat').value, way: g('nzTrendAlong').value, ways: [...g('nzTrendAlong').options].map((o) => o.textContent), box: g('nzTrendBesideBox').hidden ? null : text(g('nzTrendBesideBox')), ticked: g('nzTrendBeside').checked,
    marks: svg ? svg.querySelectorAll('.nz-trend-mark').length : null, beside: svg ? svg.querySelectorAll('.nz-trend-beside path').length : null, names: svg ? [...svg.querySelectorAll('.nz-trend-names text')].map(text) : [], here: svg ? (svg.querySelector('.nz-trend-here') || { tagName: null }).tagName : null,
    label: svg && svg.getAttribute('aria-label'), words: svg ? [...svg.querySelectorAll('text')].map(text) : [], keys: [...document.querySelectorAll('#nzTrendKeys li')].map(text), line: text(g('nzTrendLine')),
    says: text(t.caption), heads: [...t.tHead.rows[0].cells].map(text), rows: [...t.tBodies[0].rows].map((r) => [...r.cells].map(text)), now: text(t.querySelector('tr[aria-current="true"] th')), notes: [...document.querySelectorAll('#nzTrendTable .nz-note li')].map(text) }; })()"""
CLICK = ' Click a mark to choose that nuclide.'
CHART = '#nzTrendChart svg'


# Marks of the chart as they are drawn: the shape of each, filled or open, and which way its arrow goes.
SHAPES = """((keys) => { const svg = document.querySelector('#nzTrendChart svg'), bg = svg.querySelector('rect').getAttribute('fill'), y = (e) => { const b = e.getBBox(); return b.y + b.height / 2; };
  return keys.map((k) => { const g = svg.querySelector(`.nz-trend-mark[data-key="${k}"]`); if (!g) return null; const [m, arrow] = g.children;
    return `${m.tagName}, ${m.getAttribute('fill') === bg ? 'open' : 'filled'}${arrow ? `, an arrow ${y(arrow) < y(m) ? 'up' : 'down'}` : ''}`; }); })(%s)"""
# The marks of the lines beside that the name of the one selected lies on.
UNDER = """(() => { const svg = document.querySelector('#nzTrendChart svg'), b = svg.querySelector('text[font-weight="600"][paint-order]').getBBox();
  return [...svg.querySelectorAll('.nz-trend-beside path')].filter((p) => p.getAttribute('stroke') === 'none').flatMap((p) => [...p.getAttribute('d').matchAll(/M([-\\d.]+),([-\\d.]+)a/g)].map((m) => [+m[1] + 1.3, +m[2]]))
    .filter(([x, y]) => x > b.x && x < b.x + b.width && y > b.y + 2 && y < b.y + b.height - 3); })()"""
# Values at the axis whose lines are closer than a line of text is high.
TIGHT = """(() => { const all = [...document.querySelectorAll('#nzTrendChart svg text[text-anchor="end"]')].map((t) => [t.textContent, +t.getAttribute('y')]).sort((p, q) => p[1] - q[1]);
  return all.slice(1).map((p, i) => [all[i][0], p[0], p[1] - all[i][1]]).filter((d) => d[2] < 11); })()"""
# How many pieces the curve is in, and how many it ought to be: it ends where the next mark is not `apart` on, and at a stable nuclide's half-life.
PIECES = """((apart, ends) => { const m = [...document.querySelectorAll('.nz-trend-mark')].map((g) => [+g.dataset.key.split(',')[1], ends && g.firstElementChild.tagName === 'rect']);
  return [document.querySelector('.nz-trend-line').getAttribute('d').match(/M/g).length, m.filter(([a, st], i) => !i || a - m[i - 1][0] > apart || st || m[i - 1][1]).length]; })(%s)"""
# The lines that say how far off a value may be: the place of each, and its two ends; and where a mark is, in the same measure.
OFF = """(() => { const p = document.querySelector('.nz-trend-off'); return p ? [...p.getAttribute('d').matchAll(/M([\\d.]+),([\\d.]+)V([\\d.]+)/g)].map((m) => m.slice(1).map(Number)) : []; })()"""
CENTRE = "(() => { const c = document.querySelector('.nz-trend-mark[data-key=\"%s\"]').firstElementChild.getBBox(); return [c.x + c.width / 2, c.y + c.height / 2]; })()"
# Every mark of the line by its nuclide, and every one of the lines beside, each with where it is in the window.
MARKS = "[...document.querySelectorAll('.nz-trend-mark')].map((g) => { const r = g.firstElementChild.getBoundingClientRect(); return [g.dataset.key, r.x + r.width / 2, r.y + r.height / 2]; })"
BESIDE = """(() => { const r = document.querySelector('#nzTrendChart svg').getBoundingClientRect();
  return [...document.querySelectorAll('.nz-trend-beside path')].flatMap((p) => [...p.getAttribute('d').matchAll(/M([\\d.]+),([\\d.]+)a/g)].map((m) => [+m[1] + 1.3 + r.left, +m[2] + r.top])); })()"""
# How many lines go across the chart besides its grid: the one at nought, where values are on both sides of it.
NOUGHT = "[...document.querySelectorAll('#nzTrendChart svg > line')].filter((l) => l.getAttribute('y1') === l.getAttribute('y2')).length"
# What is drawn at the place pointed at.
POINTED = "[...document.querySelector('#nzTrendChart svg > g[data-screen]').children].map((e) => e.tagName)"


async def spot(page, z, a):
    """Where the mark of a nuclide is in the window, the chart brought into view first."""
    return await page.js("""(async () => { document.getElementById('nzTrendChart').scrollIntoView({ block: 'nearest' }); await window.__frames(2);
      const e = document.querySelector('.nz-trend-mark[data-key="%d,%d"]'); if (!e) return null; const r = e.firstElementChild.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % (z, a))


async def between(page, p, q, part):
    """A point so far on the way from the mark of one nuclide to that of another: past the second where part is over 1."""
    (x0, y0), (x1, y1) = await spot(page, *p), await spot(page, *q)
    return x0 + (x1 - x0) * part, y0 + (y1 - y0) * part


async def trend(page):
    await page.ev('window.__frames(2).then(() => 1)')
    return await page.js(TREND)


async def part_trends():
    async with tab() as page:
        await page.goto(BASE + '#120Sn')
        await page.click('#nzTabs [data-tab="trends"]')
        v = await trend(page)
        check('the Trends tab of 120Sn: half-lives along the isotopes of tin, a mark for each that has one, 120Sn with a ring',
              (v['title'], v['what'], v['way'], v['marks'], v['here'], v['says'], v['saves']), ('Half-life along the isotopes of tin (Z = 50)', 'halflife', 'isotopes', 41, 'circle', 'Half-life along the isotopes of tin (Z = 50) (41 of 42)', True))
        check('... the three lines that it is on by their numbers, and the elements that can be drawn beside', (v['ways'], v['box'], v['ticked']), (['isotopes, Z 50', 'isotones, N 70', 'isobars, A 120'], 'with Cd, In, Sb, Te', False))
        check('... half-lives by powers of ten, the stable ones above them, both full shells named', [w in v['words'] for w in ('1 s', '1 y', 'stable', 'N = 50', 'N = 82', '120Sn', '100', '140')], [True] * 8)
        check('... squares for the stable ones and circles for the others, with an arrow up where no more is known than that it is longer', await page.js(SHAPES % json.dumps(['50,120', '50,132', '50,99'])), ['rect, filled', 'circle, filled', 'circle, filled, an arrow up'])
        check('... joined from one to the next, but not to a stable one', await page.js(PIECES % '1, true'), lambda p: p[0] == p[1] > 10)
        check('... what the marks are, and what the nuclide chosen has', (v['keys'], v['line']), (['stable', 'radioactive', 'known only as a limit'], '120Sn is stable.' + CLICK))
        check('... and what a screen reader is told of it', v['label'], 'Half-life along the isotopes of tin (Z = 50): 41 of 42 nuclides have a value, from > 760 ns for 99Sn to 2.18E5 y for 126Sn. The arrow keys go from nuclide to nuclide, and the table below lists them.')
        check('the table has every one of them, also one that has no value, with its decay, and the one chosen marked',
              (v['heads'], len(v['rows']), v['rows'][0], [r for r in v['rows'] if '—' in r or r[2] == 'unknown'], v['now']), (['Nuclide', 'N', 'T½', 'Decay'], 42, ['99Sn', '49', '> 760 ns', 'ε ?, εp ?'], [['140Sn', '90', 'unknown', 'β− 100 %, β−n ?, β−2n ?']], '120Sn'))
        check('... and says what a dashed line and an arrow are', v['notes'], ['Each value is of the ground state.', 'A dashed line stands where a shell of neutrons is full.', 'An arrow points the way that a value known only as a limit may lie.'])

        await page.move(*await between(page, (50, 138), (50, 139), 2))
        check('the pointer where there is no mark says of whom and why', await page.js(TIP), ['140Sntin-140', 'unknown'])
        await page.pick('140Sn')
        check('... and so does the line under the chart', (await trend(page))['line'], 'The half-life of 140Sn is not known.' + CLICK)
        await page.pick('12C')
        check('where every nuclide of a line has a value, the table says how many they are', (await trend(page))['says'], lambda s: re.fullmatch(r'Half-life along the isotopes of carbon \(Z = 6\) \(\d\d\)', s))
        await page.pick('120Sn')

        # Another quantity: worked out, with where it is from.
        await page.choose('#nzTrendWhat', 's2n')
        v = await trend(page)
        check('S(2n): its own axis in MeV, the value of 120Sn in keV with its uncertainty and what it is the sum of',
              (v['title'], 'S(2n) (MeV)' in v['words'], v['marks'], v['line']), ('S(2n) along the isotopes of tin (Z = 50)', True, 38, '120Sn: S(2n) 15588.3 keV ± 1.3, which is S(n) of 120Sn + S(n) of 119Sn.' + CLICK))
        rows = {r[0]: r[1:] for r in v['rows']}
        check('... in the table with the half-life beside, an estimate said to be one, and a dash for none', (v['heads'], rows['132Sn'], rows['136Sn'], rows['105Sn'][:2]), (['Nuclide', 'N', 'S(2n) (keV)', 'T½'], ['82', '12564 ± 8', '39.7 s 8'], ['86', '5611 est.', '345 ms 15'], ['55', '—']))
        check('... what the quantity is, and that open marks are estimates', (v['notes'][0].startswith('Energy it takes to remove two neutrons.'), v['notes'][-1], v['keys']),
              (True, 'An open mark is an estimate: from systematics or calculated, or worked out from such a value (est.).', ['stable', 'radioactive', 'estimated']))
        check('the curve has a gap where there is no value: 104Sn and 107Sn are not joined', await page.js(PIECES % '1, false'), [2, 2])
        check('... and the mark of an estimate is open', await page.js(SHAPES % json.dumps(['50,120', '50,132', '50,136'])), ['rect, filled', 'circle, filled', 'circle, open'])

        # The card.
        x, y = await spot(page, 50, 132)
        await page.move(x, y)
        check('the pointer on a mark says what it is', (await page.js(TIP), await page.js(POINTED)), (['132Sntin-132', 'S(2n) 12564 keV ± 8', 'T½ 39.7 s 8'], ['line', 'circle']))
        told = []
        for part in (0.4, 0.6):
            await page.move(*await between(page, (50, 130), (50, 131), part))
            told.append((await page.js(TIP))[0][:5])
        check('... beside one, that of the nearest', told, ['130Sn', '131Sn'])
        await page.move(*await between(page, (50, 103), (50, 104), 2))
        check('... where there is no value, that there is none', (await page.js(TIP), await page.js(POINTED)), (['105Sntin-105', 'S(2n) no value', 'T½ 32.7 s 5'], ['line']))
        await page.move(*await spot(page, 50, 120))
        check('... and of a stable one, that it is', await page.js(TIP), ['120Sntin-120', 'S(2n) 15588.3 keV ± 1.3', 'stable'])
        await page.move(700, 20)
        check('... and nothing when it has gone', (await page.js(TIP), await page.js(POINTED)), (None, []))
        await page.pick('105Sn')
        check('one that has no value: the line under the chart says so', (await trend(page))['line'], '105Sn has no S(2n) in this database.' + CLICK)
        await page.pick('136Sn')
        check('an estimate is said to be one', (await trend(page))['line'], '136Sn: S(2n) 5611 keV (estimated), which is S(n) of 136Sn + S(n) of 135Sn.' + CLICK)
        await page.choose('#nzTrendWhat', 'e2')
        v = await trend(page)
        check('of first 2+ levels, which only every other nuclide has, each mark is joined to the next', (v['marks'] > 15, await page.js(PIECES % '2, false')), lambda g: g[0] and g[1][0] == g[1][1] < 3)
        await page.pick('61V')
        await page.choose('#nzTrendWhat', 'qa')
        await trend(page)
        (x, y), (_, high), (_, low) = [await page.js(CENTRE % f'23,{a}') for a in (61, 58, 65)]
        by, off = 1580 * (low - high) / (15040 - 9100), await page.js(OFF)
        check('a value that may be far off has a line through its mark, as far up and down as that: 61V’s Q(α), ± 1580 keV',
              [[round(abs(p - q)) for p, q in zip(l, (x, y + by, y - by))] for l in off if abs(l[0] - x) < 1], [[0, 0, 0]])
        check('... and not one that is known better than its mark is high', 2 < len(off) < 9)
        await page.choose('#nzTrendWhat', 's2n')

        # Isotones and isobars.
        await page.pick('132Sn')
        await page.click('#nzTrendBeside')
        await page.choose('#nzTrendAlong', 'isotones')
        v = await trend(page)
        check('along isotones: N = 82, the elements under the axis, the shell of 50 protons, and the neutron numbers beside',
              (v['title'], v['heads'][1], [w in v['words'] for w in ('Z = 50', 'Sn', 'Xe', '50')], v['box'], sorted(v['names'])), ('S(2n) along the isotones with N = 82', 'Z', [True] * 4, 'with N 80, 81, 83, 84', ['N 80', 'N 81', 'N 82', 'N 83', 'N 84']))
        check('... the dashed line is then of protons, and nothing goes below nought', ('A dashed line stands where a shell of protons is full.' in v['notes'], await page.js(NOUGHT)), (True, 0))
        await page.choose('#nzTrendAlong', 'isobars')
        await page.choose('#nzTrendWhat', 'qb')
        await page.click('#nzTrendBeside')
        v = await trend(page)
        rows = {r[0]: r[2] for r in v['rows']}
        check('along isobars: A = 132, whose Q(β−) is above nought before 132Xe and below at it, with a line at nought', (v['title'], rows['132Te'][0].isdigit(), rows['132Xe'][0], v['line'].split('.')[0], await page.js(NOUGHT)), ('Q(β−) along the isobars with A = 132', True, '−', '132Sn: Q(β−) 3089 keV 3', 1))

        await page.pick('137Ba')
        await page.choose('#nzTrendWhat', 'qe')
        check('Q(ε), which is Q(β−) of the isobar with a proton less turned round, says whose', (await trend(page))['line'], '137Ba: Q(ε) −1175.63 keV 18, which is minus Q(β−) of 137Cs.' + CLICK)

        # Values that cannot be right, and none.
        await page.pick('177Au')
        await page.choose('#nzTrendWhat', 'qa')
        await page.choose('#nzTrendAlong', 'isotopes')
        v = await trend(page)
        check('177Au’s Q(α), a figure too long in the file, is said to be wrong, with what its neighbours give, and has no mark but one at the axis',
              (v['line'], v['here'], v['marks'], max(float(w) for w in v['words'] if re.fullmatch(r'\d+', w) and int(w) < 60)), ('177Au: the Q(α) in the file, 56298 keV 4, does not agree with the values of the neighbouring nuclides, which give about 6,299 keV. It is not drawn.' + CLICK, 'path', 40, 6.0))
        check('... the table has it with the same words, and a note that it is not drawn', (next(r for r in v['rows'] if r[0] == '177Au')[2], v['notes'][-1]), ('56298 4does not agree with the values of the neighbouring nuclides, which give about 6,299 keV', 'Not drawn: 177Au, whose value does not agree with those of the neighbouring nuclides.'))
        check('... and that an open mark is an estimate, of which none here is worked out', v['notes'][-2], 'An open mark is an estimate: from systematics or calculated.')
        await page.move(*await page.at('#nzTrendChart .nz-trend-here'))
        check('... and the card at its place says what is wrong', await page.js(TIP), ['177Augold-177', 'Q(α) does not agree with the values of the neighbouring nuclides, which give about 6,299 keV', 'T½ 1.501 s 20'])
        await page.pick('149Lu')
        await page.choose('#nzTrendWhat', 'qb')
        check('149Lu’s Q(β−), of which its isobars tell', (await trend(page))['line'], '149Lu: the Q(β−) in the file, 12170 keV (calculated), cannot be right: isobars with fewer protons have less. It is not drawn.' + CLICK)
        await page.pick('210Th')
        await page.choose('#nzTrendWhat', 'qe')
        check('210Th’s Q(ε), by the Q(β−) of 210Ac: what its neighbours give is turned round with it', (await trend(page))['line'], '210Th: the Q(ε), −5270 keV 60, which is minus Q(β−) of 210Ac in the file, does not agree with the values of the neighbouring nuclides, which give about 5,270 keV. It is not drawn.' + CLICK)
        await page.click('#nzTabs [data-tab="nuclide"]')
        check('... and on the Nuclide tab too', await page.js("[...document.querySelectorAll('#nzPaneNuclide .nz-warn')].map((e) => e.closest('tr').textContent.replace(/\\s+/g, ' ')).filter((t) => t.includes('Q(ε)'))"), ['Q(ε)−5270 keV 60minus Q(β−) of 210Acdoes not agree with the values of the neighbouring nuclides, which give about 5,270 keV'])
        await page.click('#nzTabs [data-tab="trends"]')
        await page.pick('31K')
        await page.choose('#nzTrendWhat', 'halflife')
        v = await trend(page)
        check('a half-life known only to be shorter has its arrow down, and is written with its sign', (await page.js(SHAPES % json.dumps(['19,31', '19,39'])), v['line']), (['circle, filled, an arrow down', 'rect, filled'], '31K has a half-life of < 10 ps.' + CLICK))
        await page.pick('99mTc')
        v = await trend(page)
        check('where all the marks are of one kind there is no key; and of an isomer it is said whose half-life this is', (v['keys'], v['line']), ([], '99Tc has a half-life of 2.111×105 y 12. That is the ground state, and not 99mTc.' + CLICK))
        await page.move(*await spot(page, 43, 99))
        card = await page.js(TIP)
        await page.choose('#nzTrendWhat', 'e2')
        v = await trend(page)
        check('the card goes when there is no chart under the pointer any more', (card[0][:4], await page.js(TIP)), ('99Tc', None))
        check('of 99mTc, along whose isotopes there is no first 2+ level, there is no chart, and it says why and whose ground state it is of',
              (v['marks'], await page.js("document.getElementById('nzTrendChart').getClientRects().length"), v['keys'], v['line'], v['says'], v['now']), (None, 0, [], '99Tc has an odd number of protons or of neutrons, and a first 2+ level is given for nuclides with an even number of both. That is the ground state, and not 99mTc. None of the isotopes of technetium (Z = 43) has one.', 'E(2+₁) along the isotopes of technetium (Z = 43) (0 of 37)', '99Tc'))
        await page.click('#nzTrendBeside')
        v = await trend(page)
        check('... with those beside it there is one, of theirs', (v['marks'], v['names'], v['line'].endswith('Click a mark to choose that nuclide.')), (0, ['Pd', 'Ru', 'Mo', 'Zr'], True))
        await page.click('#nzTrendBeside')
        await page.pick('278Mt')
        v = await trend(page)
        check('where no line beside has a value either, none is offered', (v['marks'], v['box']), (None, None))
        await page.pick('3H')
        await page.choose('#nzTrendWhat', 'halflife')
        v = await trend(page)
        check('a short row has each of its nuclides named under the axis, and the name of the shell is clear of the ring', ([w for w in v['words'] if re.fullmatch(r'\d+', w)], await page.js("(() => { const r = document.querySelector('.nz-trend-here').getBoundingClientRect(), t = [...document.querySelectorAll('#nzTrendChart text')].find((e) => e.textContent === 'N = 2').getBoundingClientRect(); return t.left > r.right || t.top > r.bottom || t.bottom < r.top; })()")),
              ([str(n) for n in range(1, 8)] + [str(n) for n in range(7)], True))
        check('no error reached the console', page.errors, [])


async def part_steps():
    async with tab() as page:
        await page.goto(BASE + '#120Sn;tab=trends;quantity=s2n;along=isotopes')
        await trend(page)
        # A mark pressed, and a name in the table.
        await page.ev("document.getElementById('nzPaneTrends').scrollTop = 60; 1")
        x, y = await spot(page, 50, 132)
        before = await page.js("document.getElementById('nzPaneTrends').scrollTop")
        await page.mouse(x, y)
        await page.move(700, 20)
        v = await trend(page)
        s = await page.js("[...window.__now(), document.getElementById('nzWho').textContent, document.getElementById('nzTip').hidden, document.getElementById('nzPaneTrends').scrollTop]")
        check('a press on a mark chooses that nuclide for the whole page, the tab and the place in it as they were', (s, v['now'], v['line'].split(',')[0]), (['50,132,0', '50,132,0', 'chart', 'trends', '132Sn tin-132', True, before], '132Sn', '132Sn: S(2n) 12564 keV ± 8'))
        await page.ev("document.querySelector('.nz-trend-table a[data-a=\"118\"]').scrollIntoView({ block: 'center' }); 1")
        before = await page.js("document.getElementById('nzPaneTrends').scrollTop")
        # Safari gives a link that is pressed no focus: the tab it is in has it then.
        await page.ev("window.__led = 'nzPaneTrends'; document.getElementById('nzTrendTable').addEventListener('focusin', (ev) => { window.__led = ev.target.textContent; }, { once: true }); 1")
        await page.click('.nz-trend-table a[data-a="118"]')
        await trend(page)
        s, led = await page.js("[[window.__now()[0], document.getElementById('nzPaneTrends').scrollTop, document.activeElement.id || document.activeElement.textContent, location.hash], window.__led]")
        check('... so does one on a name in the table, which stays under the pointer with the focus where the press put it', (s, led in ('118Sn', 'nzPaneTrends'), before > 200), (['50,118,0', before, led, '#118Sn;tab=trends;quantity=s2n'], True, True))

        await page.pick('132Te')
        await trend(page)
        check('... and one of another element begins at the top', await page.js("[window.__now()[0], document.getElementById('nzPaneTrends').scrollTop]"), ['52,132,0', 0])
        await page.pick('118Sn')
        await trend(page)

        # The arrow keys.
        await page.ev("document.querySelector('#nzTrendChart svg').focus(); 1")
        await page.move(*await spot(page, 50, 118))
        card = await page.js(TIP)
        pane = await page.js("document.getElementById('nzPaneTrends').scrollTop")
        went = []
        for key in ('ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'End', 'Home'):
            await page.key(key)
            await page.ev('window.__frames(2).then(() => 1)')
            went.append(await page.js("[window.__key(ENSDFPage.state.sel).replace(/,0$/, ''), document.activeElement === document.querySelector('#nzTrendChart svg')]"))
        check('on the chart the arrow keys go along the line, up and down to the next element at the same N, Home and End to its ends, and the keyboard stays there',
              went, [['50,119', True], ['50,120', True], ['50,119', True], ['51,120', True], ['50,119', True], ['49,118', True], ['49,137', True], ['49,96', True]])
        check('... and the card of what the pointer is on goes at the first of them, and the tab does not move', (card[0][:5], await page.js(TIP), await page.js("document.getElementById('nzPaneTrends').scrollTop") - pane), ('118Sn', None, 0))
        await page.move(700, 20)
        await page.key('End', alt=True)
        check('... but not with Alt held, which is the browser’s own', await page.js("window.__key(ENSDFPage.state.sel)"), '49,96,0')
        await page.key('ArrowLeft')
        await page.need("document.getElementById('nzSay').textContent", 'what is said at the end of the line', 'No nuclide further left.')
        await page.key('End')
        await page.key('ArrowRight')
        await page.need("document.getElementById('nzSay').textContent", 'what is said at its other end', 'No nuclide further right.')
        await page.key('Home')
        await page.key('ArrowRight')
        await page.need("document.getElementById('nzSay').textContent.startsWith('indium-97')", 'a step told of', True)
        said = await page.ev("document.getElementById('nzSay').textContent")
        check('... each step is told with its half-life and its value, or that it has none', said, lambda s: 'half-life' in s and re.search(r'S\(2n\) (?:not given|[\d.]+ keV)$', s))
        await page.click('#nzBack')
        await page.need('window.__key(ENSDFPage.state.sel)', 'back where the keys began', '50,118,0')
        check('... and all of them are one step back', await page.js('window.__now()'), ['50,118,0', '50,118,0', 'chart', 'trends'])
        await page.pick('176Au')
        await page.choose('#nzTrendWhat', 'qa')
        await page.ev("document.querySelector('#nzTrendChart svg').focus(); 1")
        await page.key('ArrowRight')
        await page.need("document.getElementById('nzSay').textContent.startsWith('gold-177')", 'a step told of', True)
        check('a value that cannot be right is told as one', await page.js("document.getElementById('nzSay').textContent"), lambda s: s.endswith('Q(alpha): the value does not agree with its neighbours’'))
        await page.choose('#nzTrendWhat', 'halflife')
        await page.key('ArrowRight')
        await page.need("document.getElementById('nzSay').textContent.startsWith('gold-178')", 'a step told of', True)
        check('... and a half-life once', await page.js("document.getElementById('nzSay').textContent.match(/half-life/gi).length"), 1)
        await page.pick('163Tm')
        await page.choose('#nzTrendWhat', 'qb')
        await page.choose('#nzColour', 'qb')
        await page.key('ArrowRight')
        await page.need("document.getElementById('nzSay').textContent.startsWith('thulium-164')", 'a step told of', True)
        check('... a value with its sign, and once where the chart is coloured by the same', await page.js("document.getElementById('nzSay').textContent.match(/Q.*$/)[0]"), 'Q(beta minus) about minus 1100 keV')
        await page.choose('#nzColour', 'mode')
        await page.choose('#nzTrendWhat', 's2n')
        await page.pick('99Sn')
        await page.key('ArrowUp')
        await page.ev('window.__frames(2).then(() => 1)')
        up = await page.js('window.__key(ENSDFPage.state.sel)')
        await page.choose('#nzTrendWhat', 'halflife')
        await page.pick('294Og')
        await page.key('ArrowUp')
        await page.need("document.getElementById('nzSay').textContent", 'what is said over the last element', 'No line further up.')
        check('... up from 99Sn to the nearest there is of antimony, and over oganesson there is no more', up, '51,104,0')
        await page.choose('#nzTrendWhat', 's2n')

        # The lines beside.
        await page.pick('132Sn')
        await page.click('#nzTrendBeside')
        v = await trend(page)
        check('with those beside: four more lines, each named at its end, the own one among them', (v['ticked'], v['beside'], sorted(v['names']), v['marks']), (True, 8, ['Cd', 'In', 'Sb', 'Sn', 'Te'], 38))
        x, y = await spot(page, 50, 130)
        await page.move(x, y)
        t = await page.js(TIP)
        check('... and the card has theirs at the same N too, from the one with fewest protons on', [r.split()[0] for r in t[3:]], ['128Cd', '129In', '131Sb', '132Te'])
        # Between a mark and the nearest one of the lines beside: the element's own, also a little past the middle; and at the other, that one.
        marks, theirs = await page.js(MARKS), await page.js(BESIDE)
        nearest = [(m, min((b for b in theirs if abs(b[0] - m[1]) < 1), key=lambda b: abs(b[1] - m[2]), default=m[1:])) for m in marks]
        (key, px, py), (_, qy) = next(p for p in nearest if 9 < abs(p[1][1] - p[0][2]) < 40)
        told = []
        for at in ((py + qy) / 2 + (1 if qy > py else -1), qy):
            await page.move(px, at)
            told.append((await page.js(TIP))[0].startswith(f'{key.split(",")[1]}Sn'))
        check('... the element’s own comes before one that is hardly nearer', told, [True, False])
        s = await page.js("""(() => { const h = document.querySelector('.nz-trend-hit').getBBox(), x = [...document.querySelectorAll('.nz-trend-beside path')].flatMap((p) => [...p.getAttribute('d').matchAll(/[ML]([\\d.]+),/g)].map((m) => +m[1])); return [Math.min(...x) >= h.x, Math.max(...x) <= h.x + h.width, x.length > 200]; })()""")
        check('... and those beside are drawn as far as the element’s own go', s, [True, True, True])
        box = await page.js("(() => { const r = document.querySelector('#nzTrendChart svg').getBoundingClientRect(); return [r.top, r.bottom]; })()")
        # Where the element has no value: that is told, unless the mark of another is close by.
        (px, _), theirs = await between(page, (50, 103), (50, 104), 2), await page.js(BESIDE)
        ends = [b[1] for b in theirs if abs(b[0] - px) < 1]
        told = []
        for at in (max(ends) + 70, max(ends) + 1):
            await page.move(px, at)
            told.append((await page.js(TIP))[:2])
        check('... and where the element has none, that, but for close to the mark of another', (told[0], told[1][0][:3], 'keV' in told[1][1]), lambda g: g[0] == ['105Sntin-105', 'S(2n) no value'] and g[1] != '105' and g[2])
        await page.move(x, box[0] + 40)
        t = await page.js(TIP)
        check('... that of the element whose mark is nearest first', t[0][:5], '132Te')
        await page.mouse(x, box[0] + 40)
        await page.move(700, 20)
        v = await trend(page)
        check('... which a press there chooses: the line is then that element’s', (await page.js('window.__now()[0]'), v['title'], v['box']), ('52,132,0', 'S(2n) along the isotopes of tellurium (Z = 52)', 'with Sn, Sb, I, Xe'))
        check('no error reached the console', page.errors, [])

    async with tab() as page:
        # Ways to it.
        await page.goto(BASE)
        await page.click('#nzTabs [data-tab="trends"]')
        v = await trend(page)
        check('with no nuclide chosen the tab says what it is for, with nothing to save', (len(v.get('empty', '')) > 10, v['saves']), (True, False))
        await page.click('#nzTabs [data-tab="nuclide"]')
        await page.ev("ENSDFPage.state.trend.along = 'isobars'; 1")
        await page.click('.nz-tasks [data-quantity="s2n"]')
        v = await trend(page)
        check('the first page’s question on full shells opens S(2n) of tin', (v['title'], v['now'], await page.js('window.__now()[3]')), ('S(2n) along the isotopes of tin (Z = 50)', '120Sn', 'trends'))
        await page.pick('299Ubn')
        v = await trend(page)
        check('one searched for and not observed that is alone on its line has only the line that says so, with nothing to save', ('empty' in v, v['line'], v['saves']), (True, '299Ubn has no S(2n) in this database. None of the isotopes of unbinilium (Z = 120) has one.', False))
        await page.pick('120Sn')
        await trend(page)
        await page.click('#nzTabs [data-tab="nuclide"]')
        await page.click('#nzPaneNuclide [data-on-click="nz:trendOf"][data-what="qa"]')
        v = await trend(page)
        check('... and a press on the name of an energy on the Nuclide tab, that energy', (v['title'], await page.js('document.activeElement.id')), ('Q(α) along the isotopes of tin (Z = 50)', 'nzTabTrends'))
        n = await page.js("document.querySelectorAll('#nzPaneNuclide [data-on-click=\"nz:trendOf\"]').length")
        await page.choose('#nzColour', 'sn')
        menus = await page.js("['nzTrendWhat', 'nzColour'].map((id) => [...document.getElementById(id).querySelectorAll('option')].map((o) => o.value))")
        check('... each of them can be followed, and all that can be is on the chart’s own menu', (n >= 8, [w for w in menus[0] if w not in menus[1]], len(menus[0])), (True, [], 11))
        await page.click('#nzPanel [data-info-key="trends"] .info-btn')
        info = await page.js("(() => { const p = document.getElementById('kvot-info-panel'); return [[...p.querySelectorAll('h3, .info-panel-kicker')].map((e) => e.textContent), p.textContent.includes('Trends along the chart')]; })()")
        check('its (i) says what is drawn and what to look for, and leads to the Help', (info[0][0], 'The chart' in info[0], 'What to look for' in info[0], info[1]), ('Trends', True, True, True))
        await page.ev('KvotInfo.close(); 1')

        # By a link, and once more after a reload.
        await page.goto(BASE + '#120Sn;tab=trends;quantity=e2;along=isotones;beside=yes')
        v = await trend(page)
        check('a link opens it as it was: the quantity, the line and those beside', (v['title'], v['ticked'], v['box']), ('E(2+₁) along the isotones with N = 70', True, 'with N 66, 68, 72, 74'))
        await page.reload()
        check('... and so does a reload', (await trend(page))['title'], 'E(2+₁) along the isotones with N = 70')
        said = []
        await page.choose('#nzTrendWhat', 'sp')
        said.append(await page.js('location.hash'))
        await page.choose('#nzTrendAlong', 'isobars')
        said.append(await page.js('location.hash'))
        await page.click('#nzTrendBeside')
        said.append(await page.js('location.hash'))
        check('... what is chosen anew is the reader’s own setting, and no longer one that the address has', said, ['#120Sn;tab=trends;along=isotones;beside=yes', '#120Sn;tab=trends;beside=yes', '#120Sn;tab=trends'])
        await page.reload()
        v = await trend(page)
        check('... which is kept for the next visit', (v['title'], v['ticked']), ('S(p) along the isobars with A = 120', False))
        s = await page.js("""(() => { const a = document.querySelector('.nz-trend-table a[data-z="52"]'); let left = null;
          window.addEventListener('click', (ev) => { left = !ev.defaultPrevented; ev.preventDefault(); }, { once: true });
          a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); return [left, a.getAttribute('href'), window.__key(ENSDFPage.state.sel)]; })()""")
        check('a name pressed with Ctrl held is a link that the browser opens in a tab of its own', s, [True, '#120Te', '50,120,0'])

        # Files.
        await page.goto(BASE + '#177Au;tab=trends;quantity=qa;along=isotopes;beside=yes')
        f = await page.save('trends', 'csv')
        t = Sheet(f['text'])
        rows = {r[0]: r for r in t.rows}
        check('CSV: called after the line and the quantity, with what is beside it', (f['name'], f['bom'], t.about.get('of'), t.about.get('beside it')), ('ensdf-260901-Au-isotopes-Q-alpha.csv', True, 'the ground states', 'Ir, Pt, Hg, Tl'))
        check('... each nuclide with its value and its uncertainty in keV, how sure it is, and its half-life', (rows['177Au'][:5], rows['177Au'][6].startswith('does not agree with the values of the neighbouring nuclides, which give about 6,299 keV'), rows['176Ir'][1:4], [r[0] for r in t.rows[:41]] == [r[0] for r in t.rows if r[1] == '79']),
              (['177Au', '79', '98', '177', '56298'], True, ['77', '99', '176'], True))
        f = await page.save('trends', 'svg')
        root = ET.fromstring(f['text'])
        words = [''.join(e.itertext()) for e in root.iter('{http://www.w3.org/2000/svg}text')]
        check('SVG: the chart with what it is, what is left out of it, what the marks are and where it is from', (f['name'], 'var(' in f['text'], words[0], any(w.startswith('Without 177Au, 186Tl, whose values do not agree with those') for w in words), [w in words for w in ('stable', 'radioactive', 'estimated')], words[-1]),
              ('ensdf-260901-Au-isotopes-Q-alpha.svg', False, 'Q(α) along the isotopes of gold (Z = 79)', True, [True] * 3, 'ENSDF 2026-09-01 · kvotab.se/ensdf.html'))
        check('... all of it inside the picture', await page.js(PAST % json.dumps(f['text'])), [True, []])
        f = await page.save('trends', 'png')
        check('... and PNG as an image', (f['name'], f['text'][1:4], f['size'] > 20000), ('ensdf-260901-Au-isotopes-Q-alpha.png', 'PNG', True))
        await page.choose('#nzTrendWhat', 's2n')
        t = Sheet((await page.save('trends', 'csv'))['text'])
        s = {r[0]: r[4:8] for r in t.rows}
        check('... of a quantity that is worked out, what from and whether it is an estimate', (s['197Au'][3], [r[2] for r in s.values() if r[2]][:1], all(re.fullmatch(r'-?[\d.]+', r[0]) for r in s.values() if r[0])), ('S(n) of 197Au + S(n) of 196Au', ['estimated'], True))
        await page.choose('#nzTrendWhat', 'halflife')
        t = Sheet((await page.save('trends', 'csv'))['text'])
        check('... of half-lives with the ways of decay, and in seconds', (next(r for r in t.rows if r[0] == '198Au')[4:6], abs(float(next(r for r in t.rows if r[0] == '198Au')[6]) / 86400 - 2.694) < 0.01, next(r for r in t.rows if r[0] == '197Au')[4]), (['2.6941 D', '2'], True, 'stable'))
        check('no error reached the console', page.errors, [])


# Charts by themselves, one after another, and what is found in each.
EACH = """(() => { const out = [], st = ENSDFPage.state; for (const [who, what, along, beside] of %s) {
  ENSDFPage.select(who); Object.assign(st.trend, { what, along, beside }); EnsdfUI.renderTrends(); for (const x of %s) out.push([who, what, along, ...x]); } return out; })()"""
ALONE = ('120Sn halflife isotopes', '136Xe s2p isotones', '208Pb e2 isotopes', '48Ca halflife isotopes', '7Be qa isotopes', '15B halflife isotopes', '36Mg qa isotopes', '106Sn sn isotones', '218U sn isotopes', '146Pm qa isotopes',
         '95Se qb isobars', '96Br qb isobars', '148Yb qa isobars', '157La halflife isobars', '157La qb isobars', '163Nd halflife isobars', '163Nd s2n isobars')
BESIDES = ('132Sn s2n isotopes', '137Cs qb isobars', '90Zr e2 isotones', '4He sn isotopes', '132Sn qe isotones', '140Cs qb isotopes', '159Re qb isobars', '159Re halflife isotopes', '172Pt sn isotones')
ROOMY = ('54Co s2n isotones', '69Mn sn isotones', '73Ge sn isotopes', '107Sb qa isotopes')
# The names in the chart that lie on a mark of its line, under its axis or over its top, and any two texts of it that lie on one another. A text
# is as high as its letters are, from where its line stands: the boxes that the browsers have for one differ by several pixels.
NAMES = """(() => { const svg = document.querySelector('#nzTrendChart svg'), at = (e) => { const b = e.getBBox(); return { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height }; };
  const text = (t) => { const y = +t.getAttribute('y'), s = parseFloat(getComputedStyle(t).fontSize); return { ...at(t), top: y - s * (t.querySelector('[dy^="-"]') ? 0.9 : 0.7), bottom: y + s * (/[gjpqy(]/.test(t.textContent) ? 0.2 : 0) }; };
  const named = (s) => [...svg.querySelectorAll(s)].map((t) => [t.textContent, text(t)]), names = named('text[paint-order], .nz-trend-names text'), all = named('text');
  const axis = at([...svg.children].find((e) => e.tagName === 'path')).bottom, marks = [...svg.querySelectorAll('.nz-trend-mark')].map((g) => ['a mark', at(g.firstElementChild)]);
  const touch = (p, q) => p.left < q.right - 1 && p.right > q.left + 1 && p.top < q.bottom - 1 && p.bottom > q.top + 1;
  const out = []; for (const [n, b] of names) { if (b.bottom > axis + 2) out.push([n, 'under the axis']); if (b.top < 15) out.push([n, 'over the chart']); for (const [m, c] of marks) if (touch(b, c)) out.push([n, m]); }
  all.forEach(([n, b], i) => { for (const [m, c] of all.slice(i + 1)) if (touch(b, c)) out.push([n, m]); }); if (!names.length) out.push(['no names', '']); return out; })()"""


async def part_looks():
    # Both themes, and a panel and a phone as narrow as they come.
    for theme in ('light', 'dark'):
        async with tab(theme) as page:
            await page.goto(BASE + '#120Sn;tab=trends;quantity=s2n;along=isotopes;beside=yes')
            bg, texts = await page.js(TEXTS % json.dumps(CHART))
            low = [(t, round(contrast(c, bg), 2)) for c, t in texts if contrast(c, bg) < 4.5]
            check(f'{theme}: every text of the chart stands out from its ground (4.5 to 1 or more)', (low, len(texts) >= 3), ([], True))
            pairs = await page.js(COLOURS % json.dumps({'keys': '#nzTrendKeys li', 'line': '#nzTrendLine', 'hint': '#nzTrendLine .nz-dim', 'box': '#nzTrendBesideBox', 'name': '.nz-trend-table a', 'cell': '.nz-trend-table td', 'now': '.nz-trend-table tr.current td', 'est': '.nz-trend-table .nz-dim', 'notes': '#nzTrendTable .nz-note li'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: so do the words round it', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            if theme == 'light':
                await page.click('footer .theme-toggle')
                await asyncio.sleep(0.4)
                now, texts = await page.js(TEXTS % json.dumps(CHART))
                check('the theme switched, the chart is drawn again in the other’s colours', (now != bg, min(contrast(c, now) for c, _ in texts) >= 4.5), (True, True))
    async with tab() as page:
        # The names in the chart, each clear of the line's own marks and of the other names. Those with little room for them are here.
        await page.goto(BASE + '#120Sn;tab=trends')
        await trend(page)
        on = await page.js(EACH % (json.dumps([[*c.split(), False] for c in ALONE] + [[*c.split(), True] for c in BESIDES]), NAMES))
        check(f'in {len(ALONE) + len(BESIDES)} charts no name lies on a mark of the line, and no text on another', on, [])
        on = await page.js(EACH % (json.dumps([[*c.split(), True] for c in ROOMY]), UNDER))
        check('... nor the one selected, where there is room for it, on a mark of the lines beside', on, [])
        on = await page.js(EACH % (json.dumps([[*c.split(), False] for c in ALONE]), TIGHT))
        check('... and the values at the axis stand apart, “stable” over them too', on, [])
        for w, h in ((390, 664), (320, 560)):
            await page.goto(BASE + '#120Sn;tab=trends;quantity=s2n;along=isobars;beside=yes', w, h)
            s = await page.js(SIDEWAYS % json.dumps('#nzTabs [role="tab"], .nz-rad-bar *, #nzTrendChart svg, #nzTrendKeys li, #nzTrendLine, #nzTrendTable .nz-note, .nz-trend-table'))
            check(f'{w} × {h}: the tabs, the tab’s menus, chart, table and notes are inside the window', s, [True, []])
        await page.goto(BASE + '#120Sn;tab=trends;quantity=s2n;along=isotopes', 390, 664)
        x, y = await spot(page, 50, 132)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await page.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + 1, 'y': y}]})
        await page.ev('window.__frames(2).then(() => 1)')
        card = await page.js(TIP)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await page.need('window.__key(ENSDFPage.state.sel)', 'a tap', '50,132,0')
        await trend(page)
        check('a tap on a mark chooses that nuclide, with no card over the chart, which the finger hides', (card, await page.js(TIP)), (None, None))
        await page.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
        await page.goto(BASE + '#120Sn;tab=trends;quantity=s2n')
        cut = []
        for w in (331, 340, 356, 357, 380, 396, 397, 440, 470, 471, 502, 520, 521, 600):
            await page.ev(f"document.getElementById('nzPanel').style.cssText = 'flex: none; width: {w}px; min-width: 0; max-width: none'; 1")
            await page.ev('window.__frames(4).then(() => 1)')
            got = await page.js("""(() => { const l = document.getElementById('nzTabs'), svg = document.querySelector('#nzTrendChart svg'), c = svg.getBoundingClientRect(), p = document.getElementById('nzPaneTrends').getBoundingClientRect();
              return [l.scrollWidth <= l.clientWidth, c.left >= p.left && c.right <= p.right, c.width > 0.8 * (p.width - 40), Math.abs(svg.viewBox.baseVal.width - c.width) < 8]; })()""")
            if got != [True, True, True, True]:
                cut.append((w, got))
        check('at every width that the panel can have, all seven tabs are in their row, and the chart fills the panel, drawn to that width', cut, [])
        check('narrow: no error reached the console', page.errors, [])


async def part_small():
    for theme in ('light', 'dark'):
        async with tab(theme) as page:
            await page.goto(BASE + '#226Ra', 1440, 900)
            await page.click('#nzViews [data-view="scheme"]')
            await drawn(page, 'Decay scheme of 226Ra')
            await page.click('#nzTabs [data-tab="radiation"]')
            await radiation(page, '226Ra')
            await along(page, '1y')
            for name, sel in (('decay scheme', '#nzSchemeSvg'), ('chart of the lines', '.nz-spec-svg')):
                bg, texts = await page.js(TEXTS % json.dumps(sel))
                low = [(t, round(contrast(c, bg), 2)) for c, t in texts if contrast(c, bg) < 4.5]
                check(f'{theme}: every text of the {name} stands out from its ground (4.5 to 1 or more)', (low, len(texts) >= 2), ([], True))
            pairs = await page.js(COLOURS % json.dumps({'decay': '#nzSchemeDecays .nz-decay', 'note': '#nzSchemeNote li', 'line': '#nzRadLine', 'hint': '#nzRadLine .nz-dim', 'key': '#nzRadKeys button', 'cell': '#nzRadTables td', 'unc': '#nzRadTables .nz-unc', 'link': '#nzRadTables .nz-nuc', 'notes': '.nz-rad-notes li', 'scale': '#nzRadScale button[aria-pressed="true"]', 'other': '#nzRadScale button[aria-pressed="false"]'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: so do the words on their bars, in the table and under it', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            await page.click('#nzTabs [data-tab="nuclide"]')
            pairs = await page.js(COLOURS % json.dumps({'cite': '.nz-cite', 'copy': '.nz-copy', 'dim': '.nz-cite .nz-dim', 'else': '.nz-elsewhere a', 'what': '.nz-elsewhere .nz-dim'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: and how the data are cited, and where else the nuclide is', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            # The data sets that are not of a nuclide by itself: offered in the view and on the tab, and one of them on show.
            await page.ev("ENSDFPage.select('Pb-206'); 1")
            await page.until("!!document.querySelector('#nzSchemeEmpty button.nz-decay')", tries=120)
            await page.click('#nzTabs [data-tab="radiation"]')
            await shown_sets(page, '206Pb')
            pairs = await page.js(COLOURS % json.dumps({'offered': '#nzSchemeEmpty button.nz-decay', 'button': '#nzRadSets button', 'none': '#nzRadNone'}))
            await page.click('#nzRadSets button')
            await shown_sets(page, '206Pb', 'IT from 4027.3 keV')
            pairs.update(await page.js(COLOURS % json.dumps({'pressed': '#nzRadSets button', 'whose': '#nzRadWhose'})))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: and the names of the data sets that are not of a nuclide by itself, pressed or not', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            await page.ev("ENSDFPage.select('Ra-226'); 1")
            await drawn(page, 'Decay scheme of 226Ra')
            if theme == 'light':
                before = (await page.js(TEXTS % json.dumps('#nzSchemeSvg')))[0]
                await page.click('footer .theme-toggle')
                await asyncio.sleep(0.4)
                bg, texts = await page.js(TEXTS % json.dumps('#nzSchemeSvg'))
                check('the theme switched, the drawing is drawn again in the other’s colours', (bg != before, min(contrast(c, bg) for c, _ in texts) >= 4.5), (True, True))
            check(f'small, {theme}: no error reached the console', page.errors, [])

    async with tab() as page:
        for w, h in ((1024, 700), (820, 1100), (390, 664), (360, 560), (320, 560)):
            await page.goto(BASE + '#152Eu', w, h)
            await page.click('#nzViews [data-view="scheme"]')
            v = await drawn(page, 'Decay scheme of 152Eu')
            s = await page.js(SIDEWAYS % json.dumps('#nzViews [data-view], #nzSchemeBar > *, #nzSchemeBar button, #nzSchemeNote'))
            check(f'{w} × {h}: the decay scheme’s tab, its bar and its notes are inside the window, and the drawing is all in view', (s, v['width'] <= w), ([True, []], True))
            await page.click('#nzTabs [data-tab="radiation"]')
            await radiation(page, '152Eu')
            s = await page.js(SIDEWAYS % json.dumps('#nzPanelHead *, .nz-rad-bar *, .nz-spec-svg, #nzRadLine, #nzRadRange *, #nzRadSort *, .nz-rad-notes'))
            check('... so are the Radiation tab’s heading, bar, chart and notes', s, [True, []])
            await page.click('#nzTabs [data-tab="datasets"]')
            await page.until("!!document.querySelector('#nzPaneDatasets table')", tries=80)
            s = await page.js("[document.documentElement.scrollWidth <= innerWidth, (() => { const w = document.querySelector('#nzPaneDatasets .nz-table-wrap'); return w.scrollWidth <= w.clientWidth + 1; })()]")
            check('... and the Data sets tab’s table', s, [True, True])
        for w, h in ((820, 1100), (390, 664), (320, 560)):
            await page.goto(BASE + '#215Fr', w, h)
            await page.click('#nzViews [data-view="scheme"]')
            await drawn(page, 'Decay scheme of 215Fr')
            await page.click('#nzTabs [data-tab="radiation"]')
            await shown_sets(page, '215Fr', '215Fr')
            await page.click('#nzRadSets button', 4)
            v = await shown_sets(page, '215Fr', 'α from 1573.1 keV')
            s = await page.js(SIDEWAYS % json.dumps('.nz-schemeview .nz-decay, #nzRadSets button, #nzRadWhose, .nz-spec-svg'))
            check(f'{w} × {h}: five decays by name, in the view and on the tab, are all inside the window', (s, len(v['sets'])), ([True, []], 5))
        await page.goto(BASE + '#40K', 390, 664)
        await page.click('#nzViews [data-view="scheme"]')
        v = await drawn(page, 'Decay scheme of 40K')
        check('on a phone 40K’s two decays, which have no room beside each other at a size to be read, are drawn one at a time', [p for _, p in v['decays']], lambda p: p in (['true', 'false'], ['true', 'true']))
        tall = await page.js("[...document.querySelectorAll('#nzSchemeBar button:not(.info-btn), #nzSchemeBar select')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().height))")
        check('... with buttons a finger can press', (len(tall), min(tall) >= 38), lambda v: v[0] >= 7 and v[1])
        await page.goto(BASE + '#60Co', 390, 664)
        await drawn(page, 'Decay scheme of 60Co')
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [dict(zip('xy', await page.at('#nzSchemeSvg .nz-ray')))]})
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await asyncio.sleep(0.4)
        check('... and a tap on a γ ray says what it is', (await page.js(TIP) or [''])[0], lambda t: t.startswith('γ ') and t.endswith(' keV'))
        await page.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
        for who, name in (('3H', '3H'), ('226Ra', '226Ra')):
            await page.goto(BASE + f'#{who}', 360, 560)
            await drawn(page, f'Decay scheme of {name}')
            f = await page.save('scheme', 'svg')
            check(f'on a phone the drawing saved of {name} has all its words inside it', await page.js(PAST % json.dumps(f['text'])), [True, []])
        await page.click('#nzTabs [data-tab="radiation"]')
        await radiation(page, '226Ra')
        await along(page, 'all')
        f = await page.save('radiation', 'svg')
        check('... and so has the chart of its lines, with what the colours are and what it is of', (await page.js(PAST % json.dumps(f['text'])), 'The γ rays of 226Ra with shorter-lived daughters' in ' '.join(''.join(e.itertext()) for e in ET.fromstring(f['text']).iter('{http://www.w3.org/2000/svg}text'))), ([True, []], True))
        check('small, narrow: no error reached the console', page.errors, [])


PARTS = {'scheme': part_scheme, 'together': part_together, 'radiation': part_radiation, 'others': part_others, 'sources': part_sources, 'trends': part_trends, 'steps': part_steps, 'looks': part_looks, 'small': part_small}

run_parts(PARTS)
