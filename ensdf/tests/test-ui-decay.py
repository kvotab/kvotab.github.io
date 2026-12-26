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
        await page.ev("ENSDFPage.select('K-40'); 1")
        v = await radiation(page, '40K')
        b = await page.js("[...document.querySelectorAll('#nzRadTables table')].find((t) => t.caption.textContent.startsWith('β−')).tBodies[0].rows[0].cells[0].textContent")
        check('an end point the file does not give is worked out, and said to be (40K: Q less nothing, 1310.9 keV)', (b.startswith('1310.'), any(n.startswith('An end point E') for n in v['notes'])), (True, True))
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


PARTS = {'scheme': part_scheme, 'together': part_together, 'radiation': part_radiation, 'others': part_others, 'sources': part_sources, 'small': part_small}

run_parts(PARTS)
