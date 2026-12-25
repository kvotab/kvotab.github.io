#!/usr/bin/env python3
"""ensdf.html in a real browser: finding a nuclide, and the aids about it.

test-find.js proves the rules (which nuclides have a line at an energy, what
a name being typed may come to). This proves the page: what is typed with
real keys and pressed with a real mouse, and what is then on the screen.
test-select.js proves the rules of the two lists. The decay scheme, the
Radiation tab and the Data sets tab are test-ui-decay.py's.

  search     the list under the search field while a name is typed: arrows,
             Enter, Escape, a click, the Find button, "/" from anywhere
  energy     Find nuclides by the energy of a line: energies typed, the +-,
             intensity, half-life with the lines a nuclide carries ("via"),
             the order of the list, CSV, On chart, the (i), what is kept over
             a reload, a release with no file of lines, a database that was
             opened
  lists      its two other ways, by half-life and decay and by what differs
             from ICRP Publication 107 or another database: times and
             elements typed, what cannot be read, the order, CSV, On chart,
             what is kept over a reload, databases that were opened
  legend     the chart's legend: classes held by a press, the pointer over
             one, Show all, folded and unfolded, folded by itself where the
             chart is small
  inventory  the Inventory tab's values at a time typed, worked for that time
             and not read off the nearest one drawn, and the total under them
  panel      the Nuclide tab's specific activity and energy per decay, and
             the Levels, Radiation and Data sets tabs saved as CSV
  layout     the tab row on one line at 1280, phones, both themes

Each part runs in a tab of its own. Start the server and the browser as in
../../rb/tests/README.md, then

    python3 ensdf/tests/test-ui-finding.py                every part
    python3 ensdf/tests/test-ui-finding.py energy legend  the parts named
    python3 ensdf/tests/test-ui-finding.py --jobs 3       three side by side

Exit status is 0 when every check passes.
"""
import asyncio
import json

from cdp import BASE, COLOURS, check, contrast, faint, fixture_zip_b64, near, open_zip, run_parts, tab, table


# --------------------------------------------------------------------- search
SUGGEST = """(() => { const b = document.getElementById('nzSuggest'), f = document.getElementById('nzSearch');
  return { open: !b.hidden, expanded: f.getAttribute('aria-expanded'), owns: f.getAttribute('aria-controls'), role: [f.getAttribute('role'), b.getAttribute('role')],
    rows: [...b.querySelectorAll('li')].map((li) => [...li.children].map((c) => c.textContent)), options: b.querySelectorAll('li[role="option"]').length,
    sups: b.querySelectorAll('.nz-sug-name sup').length, on: [...b.querySelectorAll('li.active')].map((li) => li.firstElementChild.textContent),
    selected: [...b.querySelectorAll('li[aria-selected="true"]')].map((li) => li.id), active: f.getAttribute('aria-activedescendant'),
    value: f.value, focus: document.activeElement === f, sel: ENSDFPage.state.sel }; })()"""


async def part_search():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        s = await page.js(SUGGEST)
        check('search: nothing is offered before anything is typed', (s['open'], s['expanded'], s['rows']), (False, 'false', []))

        await page.click('#nzSearch')
        await page.type('cs13')
        s = await page.js(SUGGEST)
        check('typing "cs13" lists eight caesium isotopes of mass 13x, the stable one first, then the longest lived',
              (len(s['rows']), s['rows'][:3], all(r[0].startswith('13') and r[0].endswith('Cs') for r in s['rows'])),
              (8, [['133Cs', 'caesium-133', 'stable'], ['135Cs', 'caesium-135', '2.3×106 y'], ['137Cs', 'caesium-137', '30.1 y']], True))
        check('... as a list the field owns and says is open, each row an option, mass numbers set as <sup>',
              (s['open'], s['expanded'], s['owns'], s['role'], s['options'], s['sups'] >= 8, s['on'], s['active']), (True, 'true', 'nzSuggest', ['combobox', 'listbox'], 8, True, [], None))
        check('... and nothing is selected by typing alone', s['sel'], {'z': 27, 'a': 60, 'k': 0})

        await page.key('ArrowDown')
        await page.key('ArrowDown')
        s = await page.js(SUGGEST)
        check('ArrowDown twice is on the second: marked, named to a screen reader, the typed text left alone',
              (s['on'], s['selected'], s['active'], s['value']), (['135Cs'], ['nzSug1'], 'nzSug1', 'cs13'))
        await page.key('Enter')
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('Enter takes it: 135Cs is selected, the field says so, the list is gone',
              (s['sel'], s['value'], s['open'], s['expanded'], s['active']), ({'z': 55, 'a': 135, 'k': 0}, '135Cs', False, 'false', None))
        check('... and the panel shows it', await page.ev("document.querySelector('#nzPaneNuclide .nz-big').textContent"), '135Cs')

        await page.retype('#nzSearch', 'cs13')
        await page.key('ArrowDown')
        await page.key('ArrowDown')
        await page.type('5')
        s = await page.js(SUGGEST)
        await page.key('Enter')
        await asyncio.sleep(0.3)
        t = await page.js(SUGGEST)
        check('a key typed after the arrows starts the list again with no row marked, so that Enter is what was typed (cs135: 135Cs, not the isomer on the row the arrows were on)',
              (s['value'], [r[0] for r in s['rows'][:2]], s['on'], s['active'], t['sel']), ('cs135', ['135Cs', '135mCs'], [], None, {'z': 55, 'a': 135, 'k': 0}))

        await page.retype('#nzSearch', 'cs13')
        await page.key('ArrowUp')
        up = (await page.js(SUGGEST))['on']
        await page.key('ArrowDown')
        text = await page.js(SUGGEST)
        await page.key('ArrowDown')
        first = (await page.js(SUGGEST))['on']
        check('ArrowUp from the typed text is on the last of the list, ArrowDown from the last is the text again, and once more the first',
              (up, text['on'], text['active'], first), (['138Cs'], [], None, ['133Cs']))

        await page.key('Escape')
        s = await page.js(SUGGEST)
        check('Escape takes the list away and keeps what was typed, the keyboard still in the field', (s['open'], s['value'], s['focus']), (False, 'cs13', True))
        await page.key('ArrowDown')
        s = await page.js(SUGGEST)
        check('ArrowDown with no list brings it back', (s['open'], len(s['rows']), s['on']), (True, 8, []))

        await page.click('#nzSuggest li', 2)
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('a click on one of the list takes it (137Cs), and the keyboard stays in the field',
              (s['sel'], s['value'], s['open'], s['focus']), ({'z': 55, 'a': 137, 'k': 0}, '137Cs', False, True))

        await page.retype('#nzSearch', 'u')
        opened = (await page.js(SUGGEST))['rows'][0]
        await page.key('Tab')
        s = await page.js(SUGGEST)
        check('the list closes as the field is left', (opened, s['open'], s['focus'], s['sel']), (['238U', 'uranium-238', '4.5×109 y'], False, False, {'z': 55, 'a': 137, 'k': 0}))

        await page.retype('#nzSearch', 'techn')
        await page.key('Enter')
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('Enter on a name only begun is the first of what is offered (techn: 97Tc)', (s['sel'], s['value'], s['open']), ({'z': 43, 'a': 97, 'k': 0}, '97Tc', False))

        await page.retype('#nzSearch', 'Co')
        offered = (await page.js(SUGGEST))['rows'][0][0]
        await page.key('Enter')
        await asyncio.sleep(0.3)
        whole = (await page.js(SUGGEST))['sel']
        await page.retype('#nzSearch', 'Tc-99m')
        await page.key('Enter')
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('a whole name is read as before: an element alone is its stable isotope (Co), and Tc-99m the isomer',
              (offered, whole, s['sel'], s['open']), ('59Co', {'z': 27, 'a': 59, 'k': 0}, {'z': 43, 'a': 99, 'k': 1}, False))

        await page.retype('#nzSearch', '137')
        rows = (await page.js(SUGGEST))['rows']
        await page.key('Enter')
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('a mass number alone lists its isobars, the stable one first, and Enter takes that one (137: 137Ba)',
              ([r[0] for r in rows[:3]], all(r[0].startswith('137') for r in rows), s['sel'], s['value']), (['137Ba', '137La', '137Cs'], True, {'z': 56, 'a': 137, 'k': 0}, '137Ba'))

        await page.retype('#nzSearch', 'hf178m')
        rows = (await page.js(SUGGEST))['rows']
        check('an isomer begun lists the isomers, the longest lived first (hf178m: 178m2Hf, 31 y)', [r[0] for r in rows], ['178m2Hf', '178m1Hf', '178m3Hf'])

        await page.retype('#nzSearch', 'pb-21')
        await page.click('.nz-search .nz-btn')
        await asyncio.sleep(0.3)
        s = await page.js(SUGGEST)
        check('the Find button does as Enter (pb-21: 210Pb)', (s['sel'], s['value'], s['open']), ({'z': 82, 'a': 210, 'k': 0}, '210Pb', False))

        await page.retype('#nzSearch', 'xx99')
        none = await page.js(SUGGEST)
        await page.key('Enter')
        await asyncio.sleep(0.3)
        said = await page.js("[...document.querySelectorAll('.kvot-banner, .kvot-toast, [role=\"alert\"], [role=\"status\"]')].map((e) => e.textContent).filter((t) => /No nuclide called/.test(t)).join(' | ')")
        s = await page.js(SUGGEST)
        check('a name that is like nothing offers nothing, and Enter says so and leaves the nuclide as it was',
              (none['open'], none['rows'], 'No nuclide called “xx99” in ENSDF' in said, 'element name' in said, s['sel'], s['value']), (False, [], True, True, {'z': 82, 'a': 210, 'k': 0}, 'xx99'))

        await page.ev("document.querySelector('#nzChart canvas').focus(); 1")
        await page.type('/')
        s = await page.js("({ focus: document.activeElement.id, value: document.activeElement.value, sel: [document.activeElement.selectionStart, document.activeElement.selectionEnd] })")
        check('"/" from the chart goes to the search field, its text selected to be typed over, and types no slash', s, {'focus': 'nzSearch', 'value': 'xx99', 'sel': [0, 4]})
        await page.type('u-235/')
        s = await page.js(SUGGEST)
        check('... and in the field it is a character like another', (s['value'], s['focus']), ('u-235/', True))
        await page.ev("document.querySelector('[data-view=\"lines\"]').click(); 1")
        await page.click('#nzLinesE')
        await page.type('1/')
        s = await page.js("({ focus: document.activeElement.id, value: document.activeElement.value })")
        check('... as in any other field of the page', s, {'focus': 'nzLinesE', 'value': '1/'})
        await page.ev("document.querySelector('[data-view=\"chart\"]').click(); 1")

        # Where the list is: under the field, over the chart, inside the window.
        await page.retype('#nzSearch', 'u')
        place = await page.js("""(() => { const b = document.getElementById('nzSuggest').getBoundingClientRect(), f = document.getElementById('nzSearch').getBoundingClientRect();
          const li = document.querySelector('#nzSuggest li:last-child').getBoundingClientRect();
          const top = document.elementFromPoint(li.x + li.width / 2, li.y + li.height / 2);
          return { under: b.top >= f.bottom - 1 && b.top <= f.bottom + 8, left: Math.abs(b.left - f.left) < 4, inside: b.right <= innerWidth && b.bottom <= innerHeight, over: !!(top && top.closest('#nzSuggest')), wide: b.width >= f.width }; })()""")
        check('the list hangs under the field, at least as wide, over whatever is below it, inside the window', place, {'under': True, 'left': True, 'inside': True, 'over': True, 'wide': True})
        await page.key('Escape')

        await page.goto(BASE + '#60Co', 390, 664)
        await page.click('#nzSearch')
        await page.type('ra22')
        place = await page.js("""(() => { const b = document.getElementById('nzSuggest').getBoundingClientRect();
          return { rows: document.querySelectorAll('#nzSuggest li').length, inside: b.left >= 0 && b.right <= innerWidth, page: document.documentElement.scrollWidth <= innerWidth,
            font: parseFloat(getComputedStyle(document.getElementById('nzSearch')).fontSize) >= 16 }; })()""")
        check('on a phone the list is inside the screen, the page no wider for it, and the field’s text 16 px so that a tap does not zoom the page',
              place, {'rows': 8, 'inside': True, 'page': True, 'font': True})
        await page.click('#nzSuggest li', 1)
        await asyncio.sleep(0.3)
        check('... and a tap on a row takes it', (await page.js(SUGGEST))['sel'], lambda v: v['z'] == 88)
        check('search: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- energy
LINES = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  const E = q('#nzLinesE');
  return { view: ENSDFPage.state.view, pane: !q('[data-viewpane="lines"]').hidden, sum: q('#nzLinesSum').textContent, groups: all('#nzLinesTable tbody').length,
    keys: all('#nzLinesTable tbody').map((b) => b.dataset.key),
    first: all('#nzLinesTable tbody').slice(0, 3).map((b) => [...b.rows].map((tr) => [...tr.cells].map((c) => c.textContent).join('|'))),
    more: (q('[data-on-click="nz:linesAll"]') || { textContent: null }).textContent, bad: E.hasAttribute('aria-invalid'), empty: !q('#nzLinesEmpty').hidden,
    tools: !q('#nzLinesTools').hidden, field: E.value, tol: q('#nzLinesTol').value, kind: q('#nzLinesKind').value, minI: q('#nzLinesMinI').value, life: q('#nzLinesLife').value,
    sort: all('#nzLinesTable th[aria-sort]').map((th) => [th.textContent, th.getAttribute('aria-sort')]), notes: all('#nzLinesNote li').length,
    sups: all('#nzLinesTable .nz-nuc sup').length, state: ENSDFPage.state.lines }; })()"""


async def lines_settled(page, text=None):
    """The view has answered: a line of summary that is no longer "Reading"."""
    await asyncio.sleep(0.45)   # past the wait after the last key
    await page.until("(() => { const s = document.getElementById('nzLinesSum').textContent; return !/^Reading/.test(s); })()", tries=240)
    return await page.js(LINES)


async def part_energy():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        base = await page.js("window.__cells([[55, 137], [56, 137], [28, 60], [27, 60]])")   # as drawn with nothing picked out
        await page.click('[data-view="lines"]')
        await asyncio.sleep(0.3)
        v = await page.js(LINES)
        opts = await page.js("(() => { const o = document.querySelector('.nz-chainopts'); return [o.inert, +getComputedStyle(o).opacity < 0.6, [...document.querySelectorAll('.nz-views [data-view]')].map((b) => [b.textContent.trim(), b.classList.contains('active')])]; })()")
        check('Find nuclides is the last of four views: its tab is the open one, its pane is shown', (v['view'], v['pane'], opts[2]),
              ('lines', True, [['Chart', False], ['Decay chain 60Co', False], ['Decay scheme', False], ['Find nuclides', True]]))
        check('... the chain settings, which it does not use, are faint and out of reach', opts[:2], [True, True])
        start = await page.js("""(() => { const e = document.getElementById('nzLinesEmpty'); return { head: e.querySelector('h3, h2, .nz-lines-empty-head, strong, b').textContent,
          examples: [...e.querySelectorAll('[data-on-click="nz:linesExample"]')].map((b) => b.dataset.text), ph: document.getElementById('nzLinesE').placeholder }; })()""")
        check('with nothing asked it says what to do, with three examples to press, and no tools or list',
              (v['empty'], start['head'], start['examples'], v['tools'], v['groups'], v['sum']), (True, 'Which nuclide has a line here?', ['661.7', '1173.2 1332.5', '609.3 351.9'], False, 0, ''))

        # One energy, typed.
        await page.click('#nzLinesE')
        await page.type('661.7')
        v = await lines_settled(page)
        check('661.7 typed: the summary counts the nuclides, 137mBa (which gives the line off) first and 137Cs (whose data set has it) second',
              (v['sum'], v['first'][0], v['first'][1]),
              ('96 nuclides have a γ ray within 1 keV of 661.7 keV.', ['137mBa|2.55 min|IT|661.657|−0.04|89.9'], ['137Cs|30.1 y|β−|661.657|−0.04|85.1']))
        check('... sixty of them listed, with a button for the rest; the tools are there, the examples gone', (v['groups'], v['more'], v['tools'], v['empty'], v['notes']), (60, 'Show all 96 nuclides', True, False, 3))
        check('... the strongest first, said by the heading; names set with <sup>', (v['sort'], v['sups'] >= 60), ([['I (%)', 'descending']], True))
        own = await page.js("""(async () => { const S = KVOT_ENSDF_SOURCES, L = KVOT_ENSDF_LINES;
          const rd = L.ready(await S.loadScriptData('260901', 'lines', S.DATA_DIR + '260901/lines.js'));
          const res = L.find(rd, ENSDFPage.state.idx, { kind: 'g', energies: [661.7], tol: 1, minI: 0, minLifeS: 0 });
          window.__ids = res.groups.map((g) => g.z * 1000 + g.a);
          return { n: res.groups.length, lines: res.groups.reduce((s, g) => s + g.lines.length, 0) }; })()""")
        check('... as many as ensdf-lines.js finds in the release’s file of lines', own['n'], 96)
        await page.click('[data-on-click="nz:linesAll"]')
        v = await page.js(LINES)
        check('"Show all" lists every one', (v['groups'], v['more']), (96, None))

        # Several energies, and how they are told apart.
        await page.retype('#nzLinesE', '1173.2 1332.5')
        v = await lines_settled(page)
        two = v['sum']
        check('two energies: only nuclides with a line at each of them, 60Co first with both, and the count at each energy',
              (two, v['first'][0]), ('13 nuclides have γ rays within 1 keV of 1173.2 and 1332.5 keV, each of them. 87 have one at 1173.2, 67 have one at 1332.5.',
                                     ['60Co|1930 d|β−|1173.228|+0.03|99.85', '||β−|1332.492|−0.01|99.98']))
        await page.retype('#nzLinesE', '661,7')
        comma = (await lines_settled(page))['sum']
        await page.retype('#nzLinesE', '1173.2, 1332.5')
        apart = (await lines_settled(page))['sum']
        await page.retype('#nzLinesE', '1173,2;1332,5')
        semi = (await lines_settled(page))['sum']
        check('a comma is the decimal mark (661,7); after an energy with a point it sets energies apart; a semicolon always does',
              (comma, apart == two, semi == two), ('96 nuclides have a γ ray within 1 keV of 661.7 keV.', True, True))
        await page.retype('#nzLinesE', 'abc 661.7')
        v = await lines_settled(page)
        check('what is no energy is said and the field marked, the rest looked for', (v['sum'], v['bad'], v['groups']), ('96 nuclides have a γ ray within 1 keV of 661.7 keV. Not read as an energy: abc.', True, 60))
        await page.retype('#nzLinesE', 'abc')
        v = await lines_settled(page)
        check('... and with no energy at all the examples are back under it', (v['sum'], v['bad'], v['empty'], v['tools']), ('Not read as an energy: abc.', True, True, False))
        await page.retype('#nzLinesE', '100 200 300 400 500 600 700')
        v = await lines_settled(page)
        check('six energies at the most are looked for, and none found says so with the count at each',
              (v['sum'].startswith('No nuclide has γ rays within 1 keV of 100, 200, 300, 400, 500 and 600 keV, each of them. 119 have one at 100,'), v['sum'].endswith('The first 6 energies are looked for.'), v['groups'], v['tools'], v['bad']),
              (True, True, 0, False, False))
        await page.retype('#nzLinesE', '')
        v = await lines_settled(page)
        check('the field emptied: the examples again, nothing said', (v['empty'], v['sum'], v['groups'], v['bad'], v['state']['text']), (True, '', 0, False, ''))

        # The +-: typed with pauses longer than the page waits before it looks.
        await page.retype('#nzLinesE', '661.7')
        await lines_settled(page)
        await page.click('#nzLinesTol')
        await page.ev("document.getElementById('nzLinesTol').select(); 1")
        seen = []
        for ch in '0.05':
            await page.type(ch, 0)
            await asyncio.sleep(0.4)
            seen.append(await page.ev("document.getElementById('nzLinesTol').value"))
        v = await lines_settled(page)
        check('the ± is never rewritten while it is typed (0.05, a key at a time with the page looking between them)', seen, ['0', '0.', '0.0', '0.05'])
        check('... and the list follows it: only the lines within 0.05 keV', (v['sum'], v['keys']), ('4 nuclides have a γ ray within 0.05 keV of 661.7 keV.', ['137mBa', '137Cs', '152Pm', '154mPm']))
        await page.retype('#nzLinesTol', '0,5')
        v = await lines_settled(page)
        check('a comma is the decimal mark there too', (v['tol'], v['state']['tol'], v['sum'].split(' have ')[1][:28]), ('0,5', 0.5, 'a γ ray within 0.5 keV of 66'))
        await page.retype('#nzLinesTol', 'x')
        await page.key('Tab')
        v = await lines_settled(page)
        check('text that is no number leaves the ± as it was, and the field is marked once it is left',
              (v['tol'], v['state']['tol'], await page.ev("document.getElementById('nzLinesTol').getAttribute('aria-invalid') !== null")), ('x', 0.5, True))
        await page.retype('#nzLinesTol', '1')
        v = await lines_settled(page)
        check('... and a number takes the mark away', (v['state']['tol'], await page.ev("document.getElementById('nzLinesTol').getAttribute('aria-invalid') !== null"), v['groups']), (1, False, 60))

        # Intensity and half-life.
        await page.ev("(() => { const s = document.getElementById('nzLinesMinI'); s.value = '10'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        v = await lines_settled(page)
        check('Intensity ≥ 10 % leaves out the weaker lines and says what was asked for', (v['sum'], v['groups']), ('6 nuclides have a γ ray within 1 keV of 661.7 keV. Asked for: an intensity of at least 10 % of decays.', 6))
        await page.ev("(() => { const s = document.getElementById('nzLinesMinI'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await page.retype('#nzLinesE', '609.3 351.9')
        v = await lines_settled(page)
        alone = ('214Bi' in v['keys'], '226Ra' in v['keys'], '238U' in v['keys'])
        await page.ev("(() => { const s = document.getElementById('nzLinesLife'); s.value = '1y'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        v = await lines_settled(page)
        check('with any half-life the two radium lines are under 214Bi, which gives both off, and not under 226Ra or 238U', alone, (True, False, False))
        check('with a half-life of a year asked for, 226Ra is first: it has them through 214Bi and 214Pb, marked "via", at its own share',
              (v['sum'], v['first'][0][0], v['first'][0][2]),
              ('5 nuclides have γ rays within 1 keV of 609.3 and 351.9 keV, each of them. 7 have one at 609.3, 12 have one at 351.9. Asked for: a half-life of at least 1 y.',
               '226Ra|1600 y|via 214Bi β−|609.321|+0.02|45.44', '||via 214Pb β−|351.932|+0.03|35.71'))
        check('... 238U is not among them, with 234U, 230Th and 226Ra between it and those lines; the note under the list says the rule',
              ('238U' in v['keys'], v['keys'], 'down to the next that lives at least 1 y' in await page.ev("document.getElementById('nzLinesNote').textContent")), (False, ['226Ra', '227Ac', '231Pa', '152Eu', '235U'], True))

        # The order of the list.
        seen = {}
        for by in ('energy', 'energy', 'name', 'name', 'life', 'life', 'intensity', 'intensity'):
            await page.click(f'#nzLinesTable .nz-th[data-by="{by}"]')
            await asyncio.sleep(0.1)
            s = await page.js("""(() => { const b = document.activeElement; return [[...document.querySelectorAll('#nzLinesTable th[aria-sort]')].map((th) => th.getAttribute('aria-sort')),
              b && b.classList.contains('nz-th') ? b.dataset.by : null, [...document.querySelectorAll('#nzLinesTable tbody')].map((t) => t.dataset.key).join(' ')]; })()""")
            seen.setdefault(by, []).append(s)
        check('a heading puts the list in its order, and again turns it round: under ΔE the nearest to the energies asked for first, names from the lightest element',
              ([seen['energy'][0][2], seen['energy'][1][2], seen['name'][0][2], seen['name'][1][2]]),
              ['226Ra 152Eu 235U 231Pa 227Ac', '227Ac 231Pa 235U 152Eu 226Ra', '152Eu 226Ra 227Ac 231Pa 235U', '235U 231Pa 227Ac 226Ra 152Eu'])
        check('... half-lives and intensities the largest first', ([seen['life'][0][2], seen['life'][1][2], seen['intensity'][0][2]]),
              ['235U 231Pa 226Ra 227Ac 152Eu', '152Eu 227Ac 226Ra 231Pa 235U', '226Ra 227Ac 231Pa 152Eu 235U'])
        heads = await page.js("[...document.querySelectorAll('#nzLinesTable thead th')].map((th) => [th.textContent, !!th.querySelector('button.nz-th')])")
        check('... four headings are buttons: the nuclide, its half-life, ΔE and the intensity', heads, [['Nuclide', True], ['T½', True], ['Decay', False], ['E (keV)', False], ['ΔE', True], ['I (%)', True]])
        check('... one heading says the order to a screen reader, and the one pressed keeps the keyboard',
              ([s[0] for by in ('energy', 'name', 'life', 'intensity') for s in seen[by]], [s[1] for by in ('energy', 'name', 'life', 'intensity') for s in seen[by]]),
              ([['ascending'], ['descending'], ['ascending'], ['descending'], ['descending'], ['ascending'], ['descending'], ['ascending']], ['energy', 'energy', 'name', 'name', 'life', 'life', 'intensity', 'intensity']))
        await page.click('#nzLinesTable .nz-th[data-by="intensity"]')   # the strongest first again

        # A nuclide of the list.
        await page.click('#nzLinesTable tbody .nz-lines-nuc a')
        await page.until("!!document.querySelector('#nzPaneRadiation h3')", tries=80)   # its file of the mass number is read first
        s = await page.js("({ sel: ENSDFPage.state.sel, tab: ENSDFPage.state.tab, view: ENSDFPage.state.view, head: (document.querySelector('#nzPaneRadiation h3') || { textContent: null }).textContent, hash: location.hash })")
        check('a click on a nuclide of the list opens its Radiation tab, and the list stays for the next one',
              s, {'sel': {'z': 88, 'a': 226, 'k': 0}, 'tab': 'radiation', 'view': 'lines', 'head': 'Radiation from 226Ra', 'hash': '#226Ra'})
        await page.click('#nzLinesTable tbody tr td:nth-child(3) a')
        await asyncio.sleep(0.5)
        check('... and the nuclide after "via" is a link to the one that gives the line off (214Bi)', await page.js("[ENSDFPage.state.sel, ENSDFPage.state.view]"), [{'z': 83, 'a': 214, 'k': 0}, 'lines'])

        ac = await page.js("[...document.querySelector('#nzLinesTable tbody[data-key=\"227Ac\"]').rows].map((tr) => [...tr.cells].map((c) => c.textContent).join('|'))")
        check('a nuclide with many lines at an energy has its three strongest listed, and how many more there are (227Ac at 609.3)',
              ([r.split('|')[3] for r in ac[:3]], ac[3], len(ac)), (['609.38', '609.31', '608.3'], '||and 1 weaker line within the ±', 7))

        # CSV.
        await page.ev("window.__saved.length = 0; 1")
        await page.click('[data-on-click="nz:foundCsv"]')
        await page.until("window.__saved.length", 1)
        f = (await page.js("window.__saved"))[0]
        rows = f['text'].split('\r\n')
        check('CSV saves the search as a file named after it, with a byte order mark for Excel', (f['name'], f['bom']), ('ensdf-gamma-609.3-351.9-keV.csv', True))
        check('... what was asked first: the release, the radiation, the energies, the ±, the intensity and the half-life',
              rows[:8], ['"ENSDF: nuclides by the energy of a line"', '"release","ENSDF 2026-09-01"', '"radiation","gamma rays"', '"energies asked for (keV)","609.3","351.9"',
                         '"tolerance (keV)","1"', '"intensity at least (% of decays)","any"', '"half-life at least","1 y"', ''])
        check('... then a row a line, every line found and not only those the list shows, with the nuclide that gives it off and the share through it',
              (rows[8].split(',')[0], rows[9], len(rows) - 9), ('"nuclide"', '"226Ra","88","226","1600 Y","50491100000","609.3","609.321","0.021","45.44","","214Bi","B-","1"', 19))

        # On chart.
        await page.click('[data-on-click="nz:foundOnChart"]')
        await asyncio.sleep(0.4)
        zoom = await page.js("""(async () => { const ch = ENSDFPage.chart; await window.__steady(); const p = await window.__canvas(); ch.setMarks(null); const q = await window.__canvas();
          ch.setMarks(ENSDFPage.state.pick.ids); ch.fit(); await window.__steady(); const whole = await window.__canvas(); ch.setMarks(null); const bare = await window.__canvas(); ch.setMarks(ENSDFPage.state.pick.ids);
          return [document.getElementById('nzPickedText').textContent, window.__differ(p, q), window.__differ(whole, bare)]; })()""")
        # A ring is as wide as its cell while cells are small: five rings about 13 px cells are some 550 pixels, about the cells of the whole chart some 280.
        check('On chart with five nuclides found says what they are and draws the chart about them: all five ringed, in cells larger than the whole chart’s and still small enough for rings',
              zoom, lambda z: z[0] == 'Picked out: 5 nuclides with γ rays within 1 keV of 609.3 and 351.9 keV.' and 420 < z[1] < 1200 and z[1] > 1.5 * z[2] > 0)
        opts = await page.js("(() => { const o = document.querySelector('.nz-chainopts'); return [o.inert, +getComputedStyle(o).opacity]; })()")
        check('... where the chain settings are in reach again', opts, [False, 1])
        await page.click('[data-view="lines"]')
        await page.retype('#nzLinesE', '661.7')
        await page.ev("(() => { const s = document.getElementById('nzLinesLife'); s.value = 'any'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await lines_settled(page)
        await page.click('[data-on-click="nz:foundOnChart"]')
        await asyncio.sleep(0.5)
        s = await page.js("({ view: ENSDFPage.state.view, box: !document.getElementById('nzPicked').hidden, text: document.getElementById('nzPickedText').textContent, n: ENSDFPage.state.pick.ids.size, same: window.__ids.every((id) => ENSDFPage.state.pick.ids.has(id)) })")
        check('On chart goes to the chart of nuclides with a box that says what is picked out: 94 cells for the 96 found, an isomer being in its nuclide’s cell',
              s, {'view': 'chart', 'box': True, 'text': 'Picked out: 94 nuclides with a γ ray within 1 keV of 661.7 keV, an isomer counted with its nuclide.', 'n': 94, 'same': True})
        ring = await page.js("""(async () => { const ch = ENSDFPage.chart; await window.__steady(); const p = await window.__canvas(); const again = await window.__canvas();
          ch.setMarks(null); const q = await window.__canvas(); ch.setMarks(ENSDFPage.state.pick.ids); const r = await window.__canvas();
          return [window.__differ(p, again), window.__differ(p, q), window.__differ(p, r)]; })()""")
        check('... each with a ring about it while the cells are small (the canvas read twice differs by nothing, without the rings by much, and with them again by nothing)',
              ring, lambda r: r[0] < 20 and r[1] > 1500 and r[2] < 20)
        got = await page.js("window.__cells([[55, 137], [56, 137], [28, 60], [27, 60]])")
        check('... the nuclides found drawn in full (137Cs, and 137Ba for its isomer), the others faint (60Ni, 60Co)',
              (near(got[0], base[0]), near(got[1], base[1]), faint(got[2], base[2]), faint(got[3], base[3])), (True, True, True, True))
        big = await page.js("""(async () => { const ch = ENSDFPage.chart; await window.__steady(); const p = await window.__canvas(); ch.setMarks(null); const q = await window.__canvas(); ch.setMarks(ENSDFPage.state.pick.ids); return window.__differ(p, q); })()""")
        check('... and no rings once the cells are large enough to be told by their colour', big, lambda n: n < 20)
        # The legend's classes and the nuclides found pick out together: what is in both.
        await page.click('#nzLegend li[data-cls="-2"] button')
        await page.move(5, 400)
        got = await page.js("window.__cells([[55, 137], [56, 137], [28, 60]])")
        check('with "stable" held in the legend as well, only what is both is in full: 137Ba, and neither 137Cs (found, not stable) nor 60Ni (stable, not found)',
              (faint(got[0], base[0]), near(got[1], base[1]), faint(got[2], base[2])), (True, True, True))
        await page.click('#nzLegend .nz-legend-clear')
        await page.move(5, 400)
        await page.click('#nzPicked [data-on-click="nz:pickClear"]')
        await asyncio.sleep(0.2)
        got = await page.js("window.__cells([[55, 137], [28, 60], [27, 60]])")
        check('"Show all" in the box lets them go: the box is gone and every nuclide is in full again',
              (await page.ev("document.getElementById('nzPicked').hidden"), await page.ev("ENSDFPage.state.pick"), near(got[0], base[0]), near(got[1], base[2]), near(got[2], base[3])), (True, None, True, True, True))

        # Alpha particles.
        await page.click('[data-view="lines"]')
        await page.ev("(() => { const s = document.getElementById('nzLinesKind'); s.value = 'a'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        ph = await page.ev("document.getElementById('nzLinesE').placeholder")
        await page.retype('#nzLinesE', '5485.6')
        v = await lines_settled(page)
        check('α particles: the field’s example follows, and 5485.6 keV is 241Am',
              (ph, v['sum'], v['first'][0]), ('5485.6', '1 nuclide has an α particle within 1 keV of 5485.6 keV.', ['241Am|433 y|α|5485.56|−0.04|84.8']))
        await page.ev("window.__saved.length = 0; 1")
        await page.click('[data-on-click="nz:foundCsv"]')
        await page.until("window.__saved.length", 1)
        f = (await page.js("window.__saved"))[0]
        check('... saved under its own name, the column said to be alpha energies', (f['name'], '"alpha energy (keV)"' in f['text'], '"radiation","alpha particles"' in f['text']), ('ensdf-alpha-5485.6-keV.csv', True, True))

        # Kept for the next visit.
        await page.retype('#nzLinesTol', '2.5')
        await page.ev("(() => { for (const [id, v] of [['nzLinesMinI', '1'], ['nzLinesLife', '10y']]) { const s = document.getElementById(id); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); } })()")
        await lines_settled(page)
        await page.click('#nzLinesTable .nz-th[data-by="name"]')
        await page.reload()
        v = await lines_settled(page)
        check('a reload keeps the view and all of what was asked: radiation, energies, ±, intensity, half-life and the order',
              (v['view'], v['pane'], v['kind'], v['field'], v['tol'], v['minI'], v['life'], v['sort'], v['keys']), ('lines', True, 'a', '5485.6', '2.5', '1', '10y', [['Nuclide', 'ascending']], ['241Am']))
        check('... and says it in the summary', v['sum'], '1 nuclide has an α particle within 2.5 keV of 5485.6 keV. Asked for: an intensity of at least 1 % of decays, and a half-life of at least 10 y.')

        # The (i).
        info = await page.js("KvotInfo.audit()")
        check('the page’s five (i) are the site’s: a topic for each, their buttons in place, nothing dangling', info, {'topics': 5, 'slots': 5, 'buttons': 5, 'noTopic': [], 'brokenMore': [], 'inSummary': []})
        place = await page.js("""(() => { const b = document.querySelector('.nz-lines-bar .info-btn').getBoundingClientRect();
          const others = [...document.querySelectorAll('.nz-lines-bar select, .nz-lines-bar input')].map((e) => e.getBoundingClientRect().right);
          return b.left >= Math.max(...others) && b.width > 0; })()""")
        check('... to the right of the bar’s fields', place, True)
        await page.click('.nz-lines-bar .info-btn')
        await asyncio.sleep(0.3)
        p = await page.js("""(() => { const p = document.getElementById('kvot-info-panel'); if (!p) return null; const r = p.getBoundingClientRect();
          return { title: p.querySelector('.info-panel-title').textContent, heads: [...p.querySelectorAll('h3')].map((h) => h.textContent), right: Math.abs(r.right - innerWidth) < 2, more: p.querySelector('.info-panel-more').textContent,
            expanded: document.querySelector('.nz-lines-bar .info-btn').getAttribute('aria-expanded') }; })()""")
        check('a press opens the panel at the right-hand edge: what the view is for, and a part for each thing to set',
              p, {'title': 'Nuclides by the energy of a line', 'heads': ['Energies', 'Intensity', 'Half-life', 'Not listed', 'On chart and CSV'], 'right': True, 'more': 'Read more in Help: Finding nuclides →', 'expanded': 'true'})
        await page.click('#kvot-info-panel .info-panel-more')
        await asyncio.sleep(0.4)
        s = await page.js("""(() => { const h = document.getElementById('nzHelpLines'), r = h.getBoundingClientRect(), pane = h.closest('.nz-pane');
          return { tab: ENSDFPage.state.tab, panel: !!document.getElementById('kvot-info-panel'), seen: r.top >= 0 && r.bottom <= innerHeight && !pane.hidden, text: h.textContent }; })()""")
        check('"Read more" closes it and opens the About tab at the part on this view', s, {'tab': 'about', 'panel': False, 'seen': True, 'text': 'Finding nuclides'})

        # An example pressed.
        await page.retype('#nzLinesE', '')
        await lines_settled(page)
        await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
        v = await lines_settled(page)
        check('an example pressed fills the field and what it needs set (the radium lines: γ rays, a year), and answers',
              (v['field'], v['kind'], v['life'], v['first'][0][0][:5]), ('609.3 351.9', 'g', '1y', '226Ra'))
        check('energy: no error reached the console', page.errors, [])

    # A release with no file of lines: gathered from its per-mass files, as an opened database's are.
    async with tab() as page:
        await page.call('Network.setBlockedURLs', {'urls': ['*/lines.js', '*/a/180.js']})
        await page.goto(BASE + '#60Co')
        await page.click('[data-view="lines"]')
        # Everything the summary line says on the way, however briefly.
        await page.ev("""window.__said = []; new MutationObserver(() => window.__said.push(document.getElementById('nzLinesSum').textContent))
          .observe(document.getElementById('nzLinesSum'), { childList: true, characterData: true, subtree: true }); 1""")
        await page.click('#nzLinesE')
        await page.type('661.7')
        v = await lines_settled(page)
        said = await page.js("window.__said")
        check('a release with no file of lines says it is reading them and how far it has come, from the files of each mass number',
              (said[0], any(t.startswith('Reading the lines of ENSDF 2026-09-01: ') and t.endswith(' of 297 mass numbers…') for t in said)),
              ('Reading the lines of ENSDF 2026-09-01…', True))
        check('... a file among them that does not arrive is asked for three times, and then there is no list that is short of its lines: the view says which, with a way to try again',
              (v['sum'], v['groups'], v['tools'], v['empty'], sum(1 for u in page.asked if u.endswith('/a/180.js'))),
              ('The lines of ENSDF 2026-09-01 could not be read: the file of mass number 180 did not arrive. Try again', 0, False, False, 3))
        await page.call('Network.setBlockedURLs', {'urls': ['*/lines.js']})
        await page.click('#nzLinesSum [data-on-click="nz:linesAgain"]')
        v = await lines_settled(page)
        check('... and Try again reads them once more, to the same answer as the file of lines gives', (v['sum'], v['first'][0], v['first'][1], v['groups']),
              ('96 nuclides have a γ ray within 1 keV of 661.7 keV.', ['137mBa|2.55 min|IT|661.657|−0.04|89.9'], ['137Cs|30.1 y|β−|661.657|−0.04|85.1'], 60))
        check('... with nothing on the console but the files that are not there', [e for e in page.errors if 'lines.js' not in e and 'a/180.js' not in e and 'mass number 180' not in e], [])

    # A database that was opened, and what a change of database does to what was found.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('[data-view="lines"]')
        await page.click('#nzLinesE')
        await page.type('661.7')
        await lines_settled(page)
        await page.click('[data-on-click="nz:foundOnChart"]')
        await asyncio.sleep(0.3)
        picked = await page.ev("!document.getElementById('nzPicked').hidden")
        await page.click('[data-view="lines"]')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64())
        await page.until("ENSDFPage.state.source && ENSDFPage.state.source.kind !== 'builtin'", tries=120)
        v = await lines_settled(page)
        label = await page.ev("ENSDFPage.state.source.label")
        check('a database that is opened is looked through in place of the release: its own lines, of which the three-nucleon file has none',
              (v['view'], v['sum']), ('lines', f'No nuclide has a γ ray within 1 keV of 661.7 keV. {label} lists γ rays of decay data sets that give absolute intensities.'))
        check('... and what was picked out on the chart of the other database is let go', (picked, await page.ev("document.getElementById('nzPicked').hidden"), await page.ev("ENSDFPage.state.pick")), (True, True, None))
        await page.click('#nzSearch')
        await page.type('h')
        rows = await page.js("[...document.querySelectorAll('#nzSuggest li .nz-sug-name')].map((e) => e.textContent)")
        check('the search offers what the database on show has (h: 3H, then 3He)', rows, ['3H', '3He'])
        await page.key('Escape')
        await page.ev("document.getElementById('nzForget').click(); 1")
        await page.until("ENSDFPage.state.source && ENSDFPage.state.source.kind === 'builtin'", tries=120)
        v = await lines_settled(page)
        check('forgetting it goes back to the release, and the view answers from its lines again', v['sum'], '96 nuclides have a γ ray within 1 keV of 661.7 keV.')
        check('energy, opened database: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- lists
LIST = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  return { view: ENSDFPage.state.view, finder: ENSDFPage.state.finder, kind: q('#nzLinesKind').value, sum: q('#nzLinesSum').textContent, rows: all('#nzLinesTable tbody tr').length,
    first: all('#nzLinesTable tbody tr').slice(0, 5).map((tr) => [...tr.cells].map((c) => c.textContent.trim()).join('|')), names: all('#nzLinesTable tbody tr').map((tr) => tr.cells[0].textContent.trim()),
    heads: all('#nzLinesTable thead th').map((th) => th.textContent), sort: all('#nzLinesTable th[aria-sort]').map((th) => [th.textContent, th.getAttribute('aria-sort')]),
    more: (q('[data-on-click="nz:listAll"]') || { textContent: null }).textContent, tools: !q('#nzLinesTools').hidden, empty: !q('#nzLinesEmpty').hidden,
    notes: all('#nzLinesNote li').map((li) => li.textContent), shown: [...new Set(all('.nz-linesview [data-find]').filter((e) => e.getClientRects().length || e.querySelector('*') && [...e.children].some((c) => c.getClientRects().length)).map((e) => e.dataset.find))],
    bad: all('.nz-linesview [aria-invalid]').map((e) => e.id) }; })()"""


async def listed(page, has, tries=120):
    """The list whose line of summary has these words in it, once it has come."""
    await page.until('document.getElementById("nzLinesSum").textContent.includes(%s)' % json.dumps(has), tries=tries)
    return await page.js(LIST)


async def saved_as_csv(page):
    await page.ev("window.__saved.length = 0; 1")
    await page.click('[data-on-click="nz:foundCsv"]')
    await page.until("window.__saved.length", 1)
    f = (await page.js("window.__saved"))[0]
    return f['name'], f['bom'], table(f['text'])


async def part_lists():
    # By half-life and decay.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('[data-view="lines"]')
        await page.choose('#nzLinesKind', 'lives')
        v = await listed(page, 'half-life of 1 y or more')
        own = await page.ev("""(() => { let n = 0; for (const x of ENSDFPage.state.source.summary.nuclides) if (!/OBSERVED/.test(x.aq || '')) for (const s of x.s) if (!s.st && s.ts >= 31556926) n++; return n; })()""")
        check('lists: with half-lives chosen in the first menu the bar has their fields and not those of the lines, and the list answers at once: a year or more, any decay',
              (v['finder'], v['shown'], v['sum'], v['rows'], v['tools'], v['empty']), ('lives', ['lives'], f'{own} nuclides and isomers with a half-life of 1 y or more.', own, True, False))
        check('... the longest lived first, each with its decay, its energy per decay and its specific activity', (v['heads'], v['sort'], v['first'][0], [r for r in v['first'] if r.startswith('136Xe')]),
              (['Nuclide', 'T½', 'Decay', 'MeV per decay', 'Bq/g'], [['T½', 'descending']], '128Te|7.7×1024 y 4|2β− 100 %||1.34×10−11', ['136Xe|2.165×1021 y 61|2β− 100 %||4.49×10−8']))

        # Times typed.
        await page.retype('#nzLivesFrom', '30 d')
        await page.retype('#nzLivesTo', '1 y')
        v = await listed(page, 'between 30 d and 1 y')
        own = await page.ev("""(() => { let n = 0; for (const x of ENSDFPage.state.source.summary.nuclides) if (!/OBSERVED/.test(x.aq || '')) for (const s of x.s) if (!s.st && s.ts >= 30 * 86400 && s.ts <= 31556926) n++; return n; })()""")
        check('two half-lives typed bound the list', (v['sum'], v['rows'], v['first'][0][:6]), (f'{own} nuclides and isomers with a half-life between 30 d and 1 y.', own, '144Pm|'))
        await page.retype('#nzLivesFrom', '2')
        v = await listed(page, 'between 1 y and 2 y')
        check('... a number by itself is in years, and the longer of the two typed first is the longer one all the same', (v['sum'], v['names']),
              ('9 nuclides and isomers with a half-life between 1 y and 2 y.', ['171Tm', '228Th', '172Hf', '179Ta', '173Lu', '252Es', '109Cd', '235Np', '106Ru']))
        await page.retype('#nzLivesFrom', '5,2 hours')
        await page.retype('#nzLivesTo', '')
        v = await listed(page, '5.2 h or more')
        check('... a comma is a decimal mark, a unit may be written out, and the field keeps what was typed', (v['sum'].endswith('with a half-life of 5.2 h or more.'), await page.ev("document.getElementById('nzLivesFrom').value"), v['more'] is not None, v['rows']), (True, '5,2 hours', True, 200))
        await page.click('[data-on-click="nz:listAll"]')
        w = await page.js(LIST)
        check('... two hundred are listed, and a button lists the rest', (v['more'], w['more'], w['sum'].startswith(f"{w['rows']} ")), (f"Show all {w['rows']}", None, True))

        # What cannot be read.
        await page.retype('#nzLivesFrom', '30 dogs')
        await asyncio.sleep(0.4)
        v = await page.js(LIST)
        check('text that is no half-life is not marked while it is typed, and a list stays under it', (v['bad'], v['rows'] > 0, v['tools'], v['sum'].startswith('Not read')), ([], True, True, False))
        await page.key('Tab')
        v = await listed(page, 'Not read')
        check('... and is said once the field is left, by what was typed, with nothing listed in its place',
              (v['sum'], v['bad'], v['rows'], v['tools'], await page.ev("document.getElementById('nzLivesFrom').value")),
              ('Not read as a half-life: 30 dogs. Write a number and its unit: 30 d, 5.3 h, 2.1 My.', ['nzLivesFrom'], 0, False, '30 dogs'))
        await page.retype('#nzLivesFrom', '1 y')
        await listed(page, 'half-life of 1 y or more')
        await page.retype('#nzLivesElements', 'cs barium 57-58 Xx')
        await page.key('Tab')
        v = await listed(page, 'Not read')
        check('an element that is none is said too', (v['sum'], v['bad']), ('Not read as an element: Xx. Write symbols, names or atomic numbers: Cs Ba, 57-71.', ['nzLivesElements']))
        await page.retype('#nzLivesElements', 'cs barium 57-58')
        v = await listed(page, 'of Cs, Ba, La and Ce')
        check('... symbols, names and a stretch of atomic numbers are read', (v['sum'][v['sum'].index('nuclides'):], v['bad'], {n.lstrip('0123456789m') for n in v['names']}),
              ('nuclides and isomers of Cs, Ba, La and Ce with a half-life of 1 y or more.', [], {'Cs', 'Ba', 'La', 'Ce'}))
        plain = [n for n in v['notes'] if n.startswith('MeV per decay')]

        # An energy that is not all known.
        await page.retype('#nzLivesElements', 'I Te')
        await page.retype('#nzLivesFrom', '50 min')
        await page.retype('#nzLivesTo', '1 h')
        v = await listed(page, 'between 50 min and 1 h')
        _, _, rows = await saved_as_csv(page)
        check('an energy per decay that is not all known has ≥ before it (120mI, 133mTe), which the line under the list explains where there is one, and a column of its own in the file',
              ([r.split('|')[0::3] for r in v['first']], [n.split('. ')[0] for n in v['notes'] if n.startswith('MeV per decay')], [('≥' in n, n.count('.')) for n in plain], [[r[0], r[-2]] for r in rows[4:]]),
              ([['133mTe', '≥ 1.68'], ['120mI', '≥ 2.47'], ['134I', '3.18']], ['MeV per decay is the energy of the α particles, electrons and photons of the nuclide’s own decay, without its daughters’; “≥” marks one that is not all known'], [(False, 2)],
               [['nuclide', 'some of that energy is not known'], ['133mTe', 'yes'], ['120mI', 'yes'], ['134I', '']]))
        await page.retype('#nzLivesTo', '')
        await page.retype('#nzLivesFrom', '1 y')

        # A way of decay.
        await page.retype('#nzLivesElements', '')
        await page.choose('#nzLivesDecay', 'stable')
        v = await listed(page, 'stable')
        own = await page.ev("(() => { let n = 0; for (const x of ENSDFPage.state.source.summary.nuclides) if (!/OBSERVED/.test(x.aq || '')) for (const s of x.s) if (s.st) n++; return n; })()")
        check('the stable ones, which no half-life typed as the least leaves out', (v['sum'], await page.ev("document.getElementById('nzLivesFrom').value")), (f'{own} stable nuclides and isomers.', '1 y'))
        await page.retype('#nzLivesFrom', '')
        await page.choose('#nzLivesDecay', 'sf')
        await page.choose('#nzLivesShare', '1')
        v = await listed(page, 'spontaneous fission in at least 1 %')
        check('a decay with the least share of it: 248Cm (8.39 %), 252Cf (3.102 %) and 254Cf (99.69 %) by spontaneous fission, 240Pu not, with a column for the share',
              ([r for r in v['first'] if r[:5] in ('248Cm', '252Cf', '254Cf')], '240Pu' in v['names'], v['heads'][3]),
              (['248Cm|3.48×105 y 6|α 91.61 %, SF 8.39 %|8.39|4.73|1.53×108', '252Cf|2.647 y 3|α 96.898 %, SF 3.102 %|3.1|5.99|1.98×1013', '254Cf|60.5 d 2|SF 99.69 %, α 0.31 %|99.7|0.0184|3.14×1014'], False, 'Share (%)'))
        await page.click('#nzLinesTable .nz-th[data-by="share"]')
        one = await page.js("[[...document.querySelectorAll('#nzLinesTable tbody tr')].map((tr) => parseFloat(tr.cells[3].textContent)), document.activeElement.dataset.by]")
        await page.click('#nzLinesTable .nz-th[data-by="share"]')
        two = await page.js("[[...document.querySelectorAll('#nzLinesTable tbody tr')].map((tr) => parseFloat(tr.cells[3].textContent)), document.activeElement.dataset.by]")
        s = await page.js(LIST)
        check('a heading puts the list in its column’s order, the largest first, and pressed again turns it round; the keyboard stays on it',
              (one[0] == sorted(one[0], reverse=True), two[0] == sorted(two[0]), one[0][0], two[0][0] < 2, one[1], two[1], s['sort']), (True, True, 100.0, True, 'share', 'share', [['Share (%)', 'ascending']]))
        await page.choose('#nzLivesDecay', 'any')
        v = await listed(page, 'radioactive')
        await page.choose('#nzLivesDecay', 'sf')
        s = await listed(page, 'spontaneous fission')
        check('... that of the share goes with the decay and takes the order along, to the longest lived first, and brings it back', (v['sort'], v['names'][0], s['sort']), ([['T½', 'descending']], '128Te', [['Share (%)', 'ascending']]))
        name, bom, rows = await saved_as_csv(page)
        check('CSV saves the list in the order it is shown, what was asked for first, with a row a state and the half-life in seconds too',
              (name, bom, rows[:3], rows[4][:9], len(rows) - 5, [r for r in rows if r and r[0] == '252Cf'][0][:9], [r[0] for r in rows[5:8]] == s['names'][:3]),
              ('ensdf-half-lives-sf.csv', True, [['ENSDF: nuclides by half-life and decay'], ['release', 'ENSDF 2026-09-01'], ['listed', f"{s['rows']} nuclides and isomers with spontaneous fission in at least 1 % of their decays"]],
               ['nuclide', 'Z', 'A', 'level (keV)', 'half-life', 'uncertainty', 'half-life (s)', 'decays (%)', 'spontaneous fission, share of the decays (%)'], s['rows'],
               ['252Cf', '98', '252', '0.0', '2.647 Y', '3', '83531200', 'α 96.898 %; SF 3.102 %', '3.102'], True))
        await page.click('[data-on-click="nz:foundOnChart"]')
        await page.until("ENSDFPage.state.view", 'chart')
        s = await page.js("[ENSDFPage.state.view, ENSDFPage.state.pick.ids.size, document.getElementById('nzPickedText').textContent, ENSDFPage.state.pick.ids.has(98252)]")
        check('On chart picks the nuclides listed out on the chart, an isomer by its nuclide, and says what they are', (s[0], s[1] <= len(rows) - 5, s[2], s[3]),
              ('chart', True, f'Picked out: {len(rows) - 5} nuclides and isomers with spontaneous fission in at least 1 % of their decays, an isomer shown by its nuclide.', True))
        await page.click('#nzPicked [data-on-click="nz:pickClear"]')
        await page.click('[data-view="lines"]')
        await listed(page, 'spontaneous fission')
        nth = (await page.js(LIST))['names'].index('252Cf')
        await page.click('#nzLinesTable tbody .nz-nuc', nth)
        s = await page.js("[ENSDFPage.state.sel, ENSDFPage.state.tab, ENSDFPage.state.view, ENSDFPage.state.pick]")
        check('a nuclide of the list opens on its Nuclide tab, and the list stays', s, [{'z': 98, 'a': 252, 'k': 0}, 'nuclide', 'lines', None])

        # Kept, and explained.
        await page.choose('#nzLivesStates', 'isomers')
        await page.retype('#nzLivesTo', '1 d')
        v = await listed(page, '1 d or less')
        await page.reload()
        w = await listed(page, '1 d or less')
        f = await page.js("['nzLivesFrom', 'nzLivesTo', 'nzLivesDecay', 'nzLivesElements', 'nzLivesStates', 'nzLivesShare'].map((id) => document.getElementById(id).value)")
        check('a reload keeps the view, which of its ways is on show, every setting and the order', (w['view'], w['finder'], f, w['sum'] == v['sum'], w['sort'], w['names'] == v['names']),
              ('lines', 'lives', ['', '1 d', 'sf', '', 'isomers', '1'], True, [['Share (%)', 'ascending']], True))
        await page.click('.nz-lines-bar [data-info-key="lives"] .info-btn')
        await page.until("!!document.getElementById('kvot-info-panel')")
        p = await page.js("[document.querySelector('#kvot-info-panel .info-panel-title').textContent, [...document.querySelectorAll('#kvot-info-panel h3')].map((h) => h.textContent)]")
        check('its (i) says what each setting does', p, ['Nuclides by half-life and decay', ['Half-life', 'Decay', 'Elements', 'The columns', 'On chart and CSV']])
        await page.key('Escape')
        await page.ev("(() => { const t = document.getElementById('nzLivesTo'); t.value = '2 d'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        await page.choose('#nzLinesKind', 'g')
        await asyncio.sleep(0.4)
        v = await lines_settled(page)
        check('the first menu goes back to the lines, whose fields are there again, and a half-life typed just before draws nothing over them', (v['view'], v['empty'], (await page.js(LIST))['shown']), ('lines', True, ['lines']))
        check('lists, by half-life: no error reached the console', page.errors, [])

    # What differs from ICRP Publication 107.
    async with tab() as page:
        await page.call('Network.setBlockedURLs', {'urls': ['*rndecaydata.js*']})
        await page.goto(BASE + '#60Co')
        await page.click('[data-view="lines"]')
        await page.choose('#nzLinesKind', 'diffs')
        v = await listed(page, 'could not be read')
        check('differences: a file of ICRP 107 that does not arrive is said, with a way to try again', (v['sum'], v['rows'], v['shown']), ('ICRP Publication 107 could not be read: its file did not arrive. Try again', 0, ['diffs']))
        await page.call('Network.setBlockedURLs', {'urls': []})
        await page.click('#nzLinesSum [data-on-click="nz:listAgain"]')
        v = await listed(page, 'differ from ICRP')
        facts = {r.split('|')[0]: r.split('|')[1:] for r in v['first']}
        check('... and then the half-lives that are 5 % or more from those of the publication are listed, the furthest apart first',
              (v['sum'], v['rows'], v['heads'], v['sort']), ('37 of 1,252 half-lives differ from ICRP Publication 107 by 5 % or more.', 37, ['Nuclide', 'T½ here', 'T½ in ICRP 107', 'Difference'], [['Difference', 'descending']]))
        check('... each beside the publication’s, in the same unit: 60Fe 2.62 against 1.5 million years, 97Tc 4.21 against 2.6',
              (facts['60Fe'], facts['97Tc'], facts['123Te'][2]), (['2.62×106 y 4', '1.5×106 y', '+74.7 %'], ['4.21×106 y 16', '2.6×106 y', '+61.9 %'], '> +15,200 %'))
        check('... and what is stable in only one of the two, and where the two have the ground state and the isomer the other way round, is under the list',
              [any(n.startswith('Stable in ICRP Publication 107, and here with a half-life') and '209Bi' in n for n in v['notes']), any(n.startswith('The ground state here is an isomer in ICRP Publication 107') and '84Y' in n for n in v['notes'])], [True, True])
        name, bom, rows = await saved_as_csv(page)
        check('... saved as CSV with both half-lives in seconds and the publication’s own name for the state', (name, bom, rows[5], [r for r in rows if r and r[0] == '60Fe']),
              ('ensdf-half-life-differences.csv', True, ['nuclide', 'Z', 'A', 'half-life', 'uncertainty', 'half-life (s)', 'name in ICRP 107', 'half-life in ICRP 107', 'half-life in ICRP 107 (s)', 'difference (%)'],
               [['60Fe', '26', '60', '2.62E+6 Y', '4', '82679100000000', 'Fe-60', '1.5 My', '47335400000000', '74.667']]))
        await page.retype('#nzDiffsLeast', '60,5')
        v = await listed(page, '60.5 % or more')
        check('the least difference typed, with a comma', (v['sum'], v['names'], await page.ev("document.getElementById('nzDiffsLeast').value")), ('4 of 1,252 half-lives differ from ICRP Publication 107 by 60.5 % or more.', ['123Te', '50V', '60Fe', '97Tc'], '60,5'))
        await page.retype('#nzDiffsLeast', 'much')
        await page.key('Tab')
        await asyncio.sleep(0.3)
        s = await page.js("[document.getElementById('nzDiffsLeast').hasAttribute('aria-invalid'), document.getElementById('nzDiffsLeast').value, ENSDFPage.state.diffs.least]")
        check('... and what is no number is marked, and changes nothing', s, [True, 'much', 60.5])
        await page.retype('#nzDiffsLeast', '5')
        await page.choose('#nzDiffsLife', '1y')
        await page.choose('#nzDiffsWhat', 'energy')
        v = await listed(page, 'energies per decay')
        check('the energy per decay is compared the same way, for nuclides that live a year or more, with which radiation it is mostly in',
              (v['sum'].endswith('energies per decay of nuclides with a half-life of 1 y or more differ from ICRP Publication 107 by 5 % or more.'), v['heads'], [r for r in v['first'] if r.startswith('228Ra')]),
              (True, ['Nuclide', 'T½', 'MeV here', 'MeV in ICRP 107', 'Difference', 'Mostly in'], ['228Ra|5.75 y 3|0.0245|0.0163|+50.8 %|photons']))
        await page.choose('#nzDiffsWhat', 'only')
        v = await listed(page, 'not in ICRP')
        check('nuclides that only one of the two has: nine that live a year or more, all double beta emitters or as good as stable, and none the other way; the per cent has no say and is gone',
              (v['sum'], v['rows'], await page.ev("document.getElementById('nzDiffsLeastField').getClientRects().length")),
              ('9 nuclides and isomers of ENSDF 2026-09-01 with a half-life of 1 y or more are not in ICRP Publication 107. Every nuclide and isomer of ICRP Publication 107 with a half-life of 1 y or more is in ENSDF 2026-09-01.', 9, 0))
        await page.reload()
        w = await listed(page, 'not in ICRP')
        check('a reload keeps all of it', (w['finder'], w['sum'] == v['sum'], await page.js("['nzDiffsWith', 'nzDiffsWhat', 'nzDiffsLeast', 'nzDiffsLife'].map((id) => document.getElementById(id).value)")), ('diffs', True, ['icrp', 'only', '5', '1y']))
        check('lists, against ICRP 107: nothing on the console but the file that was held back', [e for e in page.errors if 'did not arrive' not in e and 'rndecaydata.js' not in e], [])

    # Against other databases: the release and one that was opened, each way round, and two that were opened.
    async with tab() as page:
        await page.goto(BASE + '#H-3')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64([(' 12.32 Y   2 ', ' 10.00 Y   2 ')]))
        await page.until("ENSDFPage.state.source && ENSDFPage.state.source.kind !== 'builtin'", tries=120)
        here = await page.ev("ENSDFPage.state.source.label")
        await page.click('[data-view="lines"]')
        await page.choose('#nzLinesKind', 'diffs')
        await listed(page, 'ICRP')
        menu = await page.js("[...document.getElementById('nzDiffsWith').options].map((o) => o.textContent)")
        check('a database that was opened is compared with the publication or the site’s release, and is not offered itself', (menu, here in menu), (['ICRP Publication 107', 'ENSDF 2026-09-01'], False))
        await page.ev("(() => { const s = document.getElementById('nzDiffsWith'); s.value = [...s.options].find((o) => o.textContent === 'ENSDF 2026-09-01').value; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        v = await listed(page, 'from ENSDF 2026-09-01')
        check('... 3H, given 10 years in the file opened, is 18.8 % under the 12.32 of the release', (v['sum'], v['first']),
              ('1 of 1 half-life differs from ENSDF 2026-09-01 by 5 % or more.', ['3H|10.00 y 2|12.32 y 2|−18.8 %']))
        await open_zip(page, 'ensdf_980101.zip', fixture_zip_b64([(' 12.32 Y   2 ', ' 20.00 Y   2 ')]))
        await page.until("ENSDFPage.state.source.label !== %s && ENSDFPage.state.source.kind !== 'builtin'" % json.dumps(here), tries=120)
        now = await page.ev("ENSDFPage.state.source.label")
        await page.until("[...document.getElementById('nzDiffsWith').options].some((o) => o.textContent === %s)" % json.dumps(here))
        await page.ev("(() => { const s = document.getElementById('nzDiffsWith'); s.value = [...s.options].find((o) => o.textContent === %s).value; s.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(here))
        v = await listed(page, f'from {here}')
        check('two databases that were opened are compared with each other, the one not on show read from where it is kept', (v['sum'], v['first'], here != now),
              (f'1 of 1 half-life differs from {here} by 5 % or more.', ['3H|20.00 y 2|10.00 y 2|+100 %'], True))
        await page.ev("ENSDFPage.select('H-3'); document.querySelector('[data-tab=\"levels\"]').click(); 1")
        await page.until("!!document.querySelector('#nzPaneLevels table tbody tr')")
        check('... and the one on show keeps its own details: its levels have 3H at 20 years', '20.00' in await page.ev("document.querySelector('#nzPaneLevels table tbody tr').textContent"), True)

        # The first of them changed, and opened again under the name and with the size it had. The comparison reads it by a worker that answers when it is told to.
        await page.ev("(() => { const W = window.Worker; window.Worker = function (url) { if (!window.__hold) return new W(url); window.__w = this; this.postMessage = this.terminate = () => {}; }; return 1; })()")
        tell = lambda what: page.ev('window.__w.onmessage({ data: %s }); 1' % json.dumps(what))
        size = lambda z: (len(z), z.count('='))
        was = size(fixture_zip_b64([(' 12.32 Y   2 ', ' 10.00 Y   2 ')]))
        changed = next(z for z in (fixture_zip_b64([(' 12.32 Y   2 ', f' {y}.00 Y   2 ')]) for y in range(25, 100)) if size(z) == was)
        shown = await page.ev("ENSDFPage.state.source.key")
        await page.click('[data-view="chart"]')
        await open_zip(page, 'ensdf_990101.zip', changed)
        await page.until("ENSDFPage.state.source.label", here, tries=120)
        years = await page.ev("ENSDFPage.state.idx.get(1, 3).s[0].t")
        await page.choose('#nzDb', shown)
        await page.until("ENSDFPage.state.source.key", shown, tries=120)
        await page.ev("window.__hold = true; 1")
        await page.click('[data-view="lines"]')
        v = await listed(page, f'Reading {here}')
        await tell({'type': 'progress', 'done': 10, 'total': 300})
        w = await page.js(LIST)
        check('a file opened again may hold something else, and is read again; while it is, that is said, and how far it has come', (v['sum'], v['rows'], w['sum']), (f'Reading {here}…', 0, f'Reading {here}: 10 of 300 files…'))
        await page.choose('#nzLinesKind', 'lives')
        v = await listed(page, 'half-life of 1 y or more')
        await tell({'type': 'progress', 'done': 20, 'total': 300})
        w = await page.js(LIST)
        check('... not over another list the reader has gone on to', (w['sum'], w['rows']), (v['sum'], v['rows']))
        await page.choose('#nzLinesKind', 'diffs')
        await listed(page, f'Reading {here}')
        await page.ev("window.__hold = false; 1")
        await tell({'type': 'error', 'message': 'it is cut short'})
        v = await listed(page, 'could not be read')
        await page.click('#nzLinesSum [data-on-click="nz:listAgain"]')
        w = await listed(page, f'from {here}')
        check('... where it cannot be read that is said, with a way to try again, which finds what is in it now', (v['sum'], [r.split('|')[:3] for r in w['first']]),
              (f'{here} could not be read: it is cut short. Try again', [['3H', '20.00 y 2', years.lower() + ' 2']]))
        check('lists, other databases: no error reached the console but the one made for it', [e for e in page.errors if 'cut short' not in e], [])


# --------------------------------------------------------------------- legend
LEGEND = """(() => { const box = document.getElementById('nzLegend'), fold = box.querySelector('.nz-legend-fold'), clear = box.querySelector('.nz-legend-clear'), body = document.getElementById('nzLegendBody');
  return { entries: box.querySelectorAll('li[data-cls]').length, buttons: box.querySelectorAll('li[data-cls] > button.nz-legend-item').length,
    pressed: [...box.querySelectorAll('li[data-cls] > button[aria-pressed="true"]')].map((b) => b.parentNode.dataset.cls), holding: box.classList.contains('holding'),
    clear: clear ? !clear.hidden : null, open: fold.getAttribute('aria-expanded'), body: !body.hidden, controls: fold.getAttribute('aria-controls') === body.id,
    title: fold.textContent.trim(), held: ENSDFPage.state.legend.held, kept: ENSDFPage.state.legend.open, height: Math.round(box.getBoundingClientRect().height) }; })()"""
CELLS = "window.__cells([[28, 60], [27, 60], [92, 238]])"   # 60Ni stable, 60Co 5.27 y, 238U


async def part_legend():
    async with tab() as page:
        await page.goto(BASE + '#H-3')   # the selection and its chain out of the way of the cells read
        g = await page.js(LEGEND)
        check('legend: thirteen classes of half-life, each a button, none pressed; open, with no "Show all" yet',
              (g['entries'], g['buttons'], g['pressed'], g['holding'], g['clear'], g['open'], g['body'], g['controls'], g['title']), (13, 13, [], False, False, 'true', True, True, 'Half-life of the ground state'))
        base = await page.js(CELLS)
        sw = await page.js("""['-2', '3', '0'].map((c) => getComputedStyle(document.querySelector(`#nzLegend li[data-cls="${c}"] .nz-sw`)).backgroundColor.match(/\\d+/g).slice(0, 3).map(Number))""")
        check('the cells read are those meant: 60Ni in the colour of "stable", 60Co of "1 – 10³ y", 238U of "> 10⁹ y"', [near(base[i], sw[i]) for i in range(3)], [True, True, True])

        # The pointer over an entry, with nothing held.
        await page.hover('#nzLegend li[data-cls="-2"] button')
        over = await page.js(CELLS)
        await page.move(5, 400)
        off = await page.js(CELLS)
        check('the pointer over "stable" draws the other classes faint for as long as it is there',
              ([near(over[0], base[0]), faint(over[1], base[1]), faint(over[2], base[2])], [near(off[i], base[i]) for i in range(3)]), ([True, True, True], [True, True, True]))

        # A press holds.
        await page.click('#nzLegend li[data-cls="-2"] button')
        await page.move(5, 400)
        g = await page.js(LEGEND)
        got = await page.js(CELLS)
        check('a press holds the class: the entry is pressed, "Show all" is there, and the others stay faint with the pointer gone',
              (g['pressed'], g['holding'], g['clear'], g['held'], [near(got[0], base[0]), faint(got[1], base[1]), faint(got[2], base[2])]), (['-2'], True, True, ['-2'], [True, True, True]))
        dim = await page.js("""(() => { const s = (c) => +getComputedStyle(document.querySelector(`#nzLegend li[data-cls="${c}"] .nz-sw`)).opacity; return [s('-2'), s('3')]; })()""")
        check('... and in the legend the swatches of the classes not held are faint too', dim, lambda d: d[0] == 1 and d[1] < 0.5)
        await page.click('#nzLegend li[data-cls="3"] button')
        await page.move(5, 400)
        g = await page.js(LEGEND)
        got = await page.js(CELLS)
        check('a second class is held with the first: both in full, the rest faint',
              (sorted(g['pressed']), [near(got[0], base[0]), near(got[1], base[1]), faint(got[2], base[2])]), (['-2', '3'], [True, True, True]))

        # Let go of one, the pointer still on it; then the pointer on another.
        await page.click('#nzLegend li[data-cls="-2"] button')
        await page.hover('#nzLegend li[data-cls="-2"] .nz-sw')   # moved, and still on the entry
        g = await page.js(LEGEND)
        got = await page.js(CELLS)
        check('pressed again it is let go, and the pointer still on it, moved from its name to its swatch, does not pick it out again',
              (g['pressed'], [faint(got[0], base[0]), near(got[1], base[1]), faint(got[2], base[2])]), (['3'], [True, True, True]))
        await page.hover('#nzLegend li[data-cls="0"] button')
        over = await page.js(CELLS)
        await page.move(5, 400)
        off = await page.js(CELLS)
        check('the pointer over another class adds it to those held, for as long as it is there',
              ([faint(over[0], base[0]), near(over[1], base[1]), near(over[2], base[2])], [faint(off[0], base[0]), near(off[1], base[1]), faint(off[2], base[2])]), ([True, True, True], [True, True, True]))

        await page.click('#nzLegend .nz-legend-clear')
        await page.move(5, 400)
        g = await page.js(LEGEND)
        got = await page.js(CELLS)
        check('"Show all" lets go of every class, and goes', (g['pressed'], g['holding'], g['clear'], g['held'], [near(got[i], base[i]) for i in range(3)]), ([], False, False, [], [True, True, True]))

        # From the keyboard.
        await page.ev("document.querySelector('#nzLegend li[data-cls=\"0\"] button').focus(); 1")
        await page.key(' ')
        g = await page.js(LEGEND)
        got = await page.js(CELLS)
        focus = await page.ev("document.activeElement.parentNode.dataset.cls")
        await page.key('Enter')
        g2 = await page.js(LEGEND)
        check('from the keyboard: Space on an entry holds it, the keyboard staying on it, and Enter lets it go',
              (g['pressed'], [faint(got[0], base[0]), near(got[2], base[2])], focus, g2['pressed']), (['0'], [True, True], '0', []))

        # Another colouring.
        await page.click('#nzLegend li[data-cls="-2"] button')
        await page.ev("(() => { const s = document.getElementById('nzColour'); s.value = 'mode'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await page.move(5, 400)
        g = await page.js(LEGEND)
        check('another colouring starts with nothing held: nine decay modes, each a button', (g['entries'], g['buttons'], g['pressed'], g['held'], g['holding'], g['clear'], g['title']), (9, 9, [], [], False, False, 'Main decay mode'))
        mbase = await page.js(CELLS)
        cls = await page.js("""(() => { const want = (rgb) => [...document.querySelectorAll('#nzLegend li[data-cls]')].find((li) => { const c = getComputedStyle(li.querySelector('.nz-sw')).backgroundColor.match(/\\d+/g).slice(0, 3).map(Number); return c.every((v, i) => Math.abs(v - rgb[i]) <= 3); });
          const li = want(%s); return li ? li.dataset.cls : null; })()""" % json.dumps(mbase[2]))
        await page.click(f'#nzLegend li[data-cls="{cls}"] button')
        await page.move(5, 400)
        got = await page.js(CELLS)
        g = await page.js(LEGEND)
        check('... and holds its own classes: with 238U’s mode held, 238U is in full and 60Co faint', (g['pressed'], near(got[2], mbase[2]), faint(got[1], mbase[1])), ([cls], True, True))
        await page.ev("(() => { const s = document.getElementById('nzColour'); s.value = 'qb'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        g = await page.js(LEGEND)
        ramp = await page.js("[!!document.querySelector('#nzLegend .nz-ramp'), document.querySelectorAll('#nzLegend button.nz-legend-item').length]")
        check('a colouring by a number has a scale and nothing to hold, and its heading folds like the others', (ramp, g['held'], g['holding'], g['clear'], g['open']), ([True, 0], [], False, None, 'true'))
        await page.ev("(() => { const s = document.getElementById('nzColour'); s.value = 'halflife'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")

        # Folded and unfolded.
        tall = (await page.js(LEGEND))['height']
        await page.click('#nzLegend .nz-legend-fold')
        g = await page.js(LEGEND)
        check('a press on the heading folds the legend to its heading', (g['open'], g['body'], g['kept'], g['height'] < 40 < tall), ('false', False, False, True))
        await page.reload()
        g = await page.js(LEGEND)
        check('... and a reload finds it folded', (g['open'], g['body'], g['kept']), ('false', False, False))
        await page.ev("document.querySelector('#nzLegend .nz-legend-fold').focus(); 1")
        await page.key('Enter')
        g = await page.js(LEGEND)
        focus = await page.ev("document.activeElement.classList.contains('nz-legend-fold')")
        await page.reload()
        g2 = await page.js(LEGEND)
        check('pressed again (by Enter, the keyboard staying on it) it is open, and stays open over a reload', (g['open'], g['body'], g['kept'], focus, g2['open'], g2['entries']), ('true', True, True, True, 'true', 13))

    # Where the chart is small it starts folded, until the reader says otherwise.
    async with tab() as page:
        await page.goto(BASE + '#H-3', 390, 664)
        g = await page.js(LEGEND)
        inside = await page.js("""(() => { const l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect(); return l.left >= c.left && l.right <= c.right && l.bottom <= c.bottom && l.top >= c.top; })()""")
        check('on a phone the legend starts folded, by itself (nothing chosen yet), and is inside the chart', (g['open'], g['body'], g['kept'], inside), ('false', False, None, True))
        await page.size(1280, 900)
        await page.until("document.querySelector('#nzLegend .nz-legend-fold').getAttribute('aria-expanded')", 'true', tries=20)
        g = await page.js(LEGEND)
        await page.size(390, 664)
        await page.until("document.querySelector('#nzLegend .nz-legend-fold').getAttribute('aria-expanded')", 'false', tries=20)
        g2 = await page.js(LEGEND)
        check('... it opens as the window grows and folds as it shrinks again', (g['open'], g['kept'], g2['open'], g2['kept']), ('true', None, 'false', None))
        await page.click('#nzLegend .nz-legend-fold')
        g = await page.js(LEGEND)
        fits = await page.js("""(() => { const l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect(), t = document.getElementById('nzChartTools').getBoundingClientRect();
          return l.left >= c.left && l.right <= c.right && l.bottom <= c.bottom && l.top >= t.bottom; })()""")
        await page.size(1280, 900)
        await asyncio.sleep(0.5)
        await page.size(390, 664)
        await asyncio.sleep(0.5)
        g2 = await page.js(LEGEND)
        check('a tap on the heading opens it there, under the chart’s toolbar and inside the chart, and then it stays as chosen whatever the size',
              (g['open'], g['kept'], fits, g2['open']), ('true', True, True, 'true'))
        await page.click('#nzLegend li[data-cls="-2"] button')
        g = await page.js(LEGEND)
        check('a tap on an entry holds it', (g['pressed'], g['clear']), (['-2'], True))
        check('legend: no error reached the console', page.errors, [])


# ------------------------------------------------------------------ inventory
INV = """(() => { const q = (s) => document.querySelector(s), f = q('#nzInvTime'), label = q('#nzInvChart svg text[fill][visibility]');
  const cur = [...document.querySelectorAll('#nzInvChart svg text')].filter((t) => t.getAttribute('visibility') === 'visible').map((t) => t.textContent);
  const note = q('#nzInvTimeBad');
  return { at: q('#nzInvAt').textContent, field: f.value, bad: f.getAttribute('aria-invalid'), why: note.getClientRects().length ? note.textContent : '', tip: f.title,
    rows: Object.fromEntries([...document.querySelectorAll('.nz-inv-table tbody tr')].map((tr) => [tr.cells[1].textContent, tr.querySelector('.nz-inv-now').textContent])),
    total: q('#nzInvFoot').hidden ? null : q('#nzInvTotal').textContent, typed: ENSDFPage.state.inv.at, cursor: ENSDFPage.state.inv.cursor, label: cur }; })()"""


async def part_inventory():
    async with tab() as page:
        await page.goto(BASE + '#Ra-226')
        await page.click('[data-tab="inventory"]')
        await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
        await asyncio.sleep(0.5)
        v = await page.js(INV)
        check('inventory: 1 Bq of 226Ra at the start, a total under the members, and a field for a time, empty',
              (v['at'], v['rows']['226Ra'], v['rows']['222Rn'], v['total'], v['field'], v['typed'], v['label']), ('At the start:', '1', '0', '1', '', None, []))
        where = await page.js("""(() => { const f = document.getElementById('nzInvTime').getBoundingClientRect(), a = document.getElementById('nzInvAt').getBoundingClientRect(), t = document.querySelector('.nz-inv-table').getBoundingClientRect();
          return [Math.abs(f.top + f.height / 2 - (a.top + a.height / 2)) < 12, f.left > a.right, f.bottom <= t.top + 1, f.right <= t.right + 1]; })()""")
        check('... the field on the line over the table that says which time the values are of, at its right-hand end', where, [True, True, True, True])

        await page.click('#nzInvTime')
        seen = []
        for ch in '1600':
            await page.type(ch, 0)
            await asyncio.sleep(0.2)
            seen.append(await page.ev("document.getElementById('nzInvTime').value"))
        v = await page.js(INV)
        check('1600 typed, a key at a time: the field is never rewritten', seen, ['1', '16', '160', '1600'])
        check('... and the table is of that time: half of the radium is left after its half-life, its daughters with it, and the total is theirs',
              (v['at'], v['rows']['226Ra'], v['rows']['222Rn'], v['rows']['214Bi'], v['total'], v['typed']), ('At 1600 years:', '0.5', '0.5', '0.5', '4.52', 1600))
        check('... the cursor on the chart stands at it', v['label'], ['1600 y'])

        await page.retype('#nzInvTime', '1234')
        v = await page.js(INV)
        exact = await page.js("""(() => { const s = ENSDFPage.state; return +Math.pow(2, -1234 / 1600).toPrecision(3); })()""")
        check('a time between two of those drawn is worked for itself: 226Ra at 1234 y is 2^(−1234/1600) = 0.586 of what it was, where the nearest time drawn (1236 y) has 0.585',
              (v['at'], v['rows']['226Ra'], exact, v['label']), ('At 1234 years:', '0.586', 0.586, ['1234 y']))

        # The pointer over the chart, and away again.
        plot = await page.js("(() => { const r = document.querySelector('#nzInvChart svg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
        await page.move(plot[0] + plot[2] * 0.3, plot[1] + plot[3] * 0.5)
        await asyncio.sleep(0.2)
        over = await page.js(INV)
        await page.move(plot[0] + plot[2] * 0.3, plot[1] - 60)
        await asyncio.sleep(0.2)
        back = await page.js(INV)
        check('the pointer over the chart shows the time under it, and away again the table is of the time typed',
              (over['at'] != 'At 1234 years:' and over['at'].startswith('At '), over['field'], back['at'], back['rows']['226Ra'], back['label']), (True, '1234', 'At 1234 years:', '0.586', ['1234 y']))

        await page.retype('#nzInvTime', '0,5')
        v = await page.js(INV)
        check('a comma is the decimal mark', (v['at'], v['typed'], v['rows']['226Ra'], v['label']), ('At 0.5 years:', 0.5, '1', ['0.5 y']))
        await page.retype('#nzInvTime', 'abc')
        mid = await page.js(INV)
        await page.key('Tab')
        v = await page.js(INV)
        under = await page.js("""(() => { const n = document.getElementById('nzInvTimeBad').getBoundingClientRect(), f = document.getElementById('nzInvTime').getBoundingClientRect(), t = document.querySelector('.nz-inv-table').getBoundingClientRect();
          return [n.top >= f.bottom - 1, n.bottom <= t.top + 1, n.right <= t.right + 1, document.getElementById('nzInvTime').getAttribute('aria-describedby')]; })()""")
        check('text that is no time leaves the values as they were; once the field is left it is marked, and a line under it says why (no tooltip)',
              (mid['at'], mid['bad'], mid['why'], v['at'], v['typed'], v['bad'], v['why'], v['tip'], under),
              ('At 0.5 years:', None, '', 'At 0.5 years:', 0.5, 'true', 'Not a time, so the values are as they were. Write it as 30, 2.5 or 1e6.', '', [True, True, True, 'nzInvTimeBad']))
        await page.retype('#nzInvTime', '0')
        v = await page.js(INV)
        check('a number takes the mark away; nought is the start, where a logarithmic axis has no place for the cursor', (v['bad'], v['why'], v['at'], v['typed'], v['rows']['222Rn'], v['label']), (None, '', 'At the start:', 0, '0', []))
        await page.retype('#nzInvTime', '1e7')
        v = await page.js(INV)
        check('a time past the end of the axis is worked out all the same, with no cursor', (v['at'], v['rows']['226Ra'], v['label'], v['typed']), ('At 1e7 years:', '0', [], 10000000))
        await page.retype('#nzInvTime', '')
        v = await page.js(INV)
        check('the field emptied: the table follows the cursor again', (v['at'], v['typed'], v['rows']['226Ra'], v['total']), ('At the start:', None, '1', '1'))

        # A click on the chart, and Run through, take the table over.
        await page.retype('#nzInvTime', '1234')
        await page.mouse(plot[0] + plot[2] * 0.6, plot[1] + plot[3] * 0.5)
        await asyncio.sleep(0.3)
        await page.move(plot[0] + plot[2] * 0.3, plot[1] - 60)
        await asyncio.sleep(0.2)
        v = await page.js(INV)
        check('a click on the chart puts the cursor there and empties the field', (v['field'], v['typed'], v['cursor'] is not None, v['at'].startswith('At ') and v['at'] != 'At 1234 years:'), ('', None, True, True))
        await page.retype('#nzInvTime', '1234')
        await page.click('#nzInvPlay')
        await asyncio.sleep(0.3)
        v = await page.js(INV)
        await page.click('#nzInvPlay')
        check('... and so does Run through', (v['field'], v['typed']), ('', None))

        # CSV.
        await page.retype('#nzInvTime', '1234')
        await page.ev("window.__saved.length = 0; 1")
        await page.click('[data-on-click="nz:invCsv"]')
        await page.until("window.__saved.length", 1)
        rows = (await page.js("window.__saved"))[0]['text'].split('\r\n')
        i = next((k for k, r in enumerate(rows) if r.startswith('"1234",')), None)
        times = [float(r.split(',')[0].strip('"')) for r in rows[i - 1:i + 2]] if i else [0, 0, 0]
        await page.retype('#nzInvTime', '')
        await page.ev("window.__saved.length = 0; 1")
        await page.click('[data-on-click="nz:invCsv"]')
        await page.until("window.__saved.length", 1)
        plain = (await page.js("window.__saved"))[0]['text'].split('\r\n')
        check('the CSV has the time typed as a row among those drawn, in its place, with the same values to more figures',
              (times[0] < 1234 < times[2], rows[i].split(',')[1] if i else None, len(rows) - len(plain)), (True, '"0.58590972"', 1))

        # Another unit.
        await page.retype('#nzInvTime', '1234')
        await page.ev("(() => { const s = document.querySelector('[data-on-change=\"nz:invUnit\"]'); s.value = 'd'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await asyncio.sleep(0.8)
        v = await page.js(INV)
        check('another unit of time keeps the time: 1234 years in days, the values as they were', (v['at'], v['field'], v['rows']['226Ra'], v['total']), ('At 4.50709e5 days:', '4.50709e5', '0.586', '5.3'))
        await page.reload()
        await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
        v = await page.js(INV)
        check('a time typed is of the visit: a reload starts at the cursor', (v['field'], v['typed'], v['at']), ('', None, 'At the start:'))

        # The total.
        await page.goto(BASE + '#Co-60')
        await page.click('[data-tab="inventory"]')
        await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
        await asyncio.sleep(0.5)
        one = await page.js(INV)
        await page.ev("(() => { const s = document.querySelector('[data-on-change=\"nz:invQty\"]'); s.value = 'mol'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await asyncio.sleep(0.8)
        start = await page.js(INV)
        await page.retype('#nzInvTime', '5.2712')   # its half-life, 1925.28 d, in the years of the axis
        v = await page.js(INV)
        check('with one member drawn there is no total (60Co in Bq: 60Ni is stable)', (one['rows']['60Co'], one['total']), ('1', None))
        check('as amounts (mol) 60Ni is drawn too, and after a half-life each has half of what the cobalt had, the total as it was',
              (start['total'] is not None, v['total'] == start['total'], start['rows']['60Co'] == start['total'], v['rows']['60Co'] == v['rows']['60Ni'], v['rows']['60Co'] != start['rows']['60Co'], v['at']),
              (True, True, True, True, True, 'At 5.2712 years:'))

        # What is not all known.
        said = {}
        for q in ('I-120m', 'In-117m'):
            await page.goto(BASE + '#' + q)
            await page.click('[data-tab="inventory"]')
            await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
            await page.choose('#nzInvQty', 'total')
            await page.until("document.getElementById('nzInvNotes').textContent.includes('Energy per decay is worked out')")
            said[q] = await page.js("[...document.querySelectorAll('#nzInvNotes li')].map((li) => li.textContent).filter((t) => t.startsWith('Not all of'))")
        check('drawn as energy, the notes under the chart name the members whose energy is not all known: 120mI, and nothing of 117mIn’s chain', said,
              {'I-120m': ['Not all of what these give off is known — for some of their decays the database has no data set, or one that does not say where they go, or no percentage: 120mI.'], 'In-117m': []})
        check('inventory: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------- panel
FACTS = """(() => Object.fromEntries([...document.querySelectorAll('#nzPaneNuclide dl dt')].map((dt) => [dt.textContent, dt.nextElementSibling.textContent.replace(/\\s+/g, ' ').trim()])))()"""


async def part_panel():
    async with tab() as page:
        await page.goto(BASE + '#Cs-137')
        f = await page.js(FACTS)
        keys = list(f.keys())
        check('panel: 137Cs has its specific activity under its half-life: ln 2 / T½ × N_A / A = 3.21×10¹² Bq/g',
              (f.get('Specific activity'), keys.index('Specific activity') - keys.index('Half-life'), round(0.693147 / (30.08 * 365.2422 * 86400) * 6.02214e23 / 137 / 1e12, 2)), ('3.21×1012 Bq/g', 1, 3.21))
        check('... and what a decay gives off, its own without what 137mBa gives off afterwards', f.get('Energy per decay'), 'electrons 0.187 · photons 1.64×10−6 MeV (its own, without its daughters’)')
        sup = await page.js("""[...document.querySelectorAll('#nzPaneNuclide dl dt')].filter((dt) => /Specific|Energy per/.test(dt.textContent)).map((dt) => dt.nextElementSibling.querySelectorAll('sup').length)""")
        check('... powers of ten set as <sup>', sup, [1, 1])
        out = {}
        for q in ('Co-60', 'Ni-60', 'Ba-137m', 'U-238', 'H-3'):
            await page.ev(f"ENSDFPage.select('{q}'); 1")
            await asyncio.sleep(0.3)
            f = await page.js(FACTS)
            out[q] = (f.get('Specific activity'), f.get('Energy per decay'))
        check('60Co: 4.18×10¹³ Bq/g and 2.5 MeV of photons a decay', out['Co-60'], ('4.18×1013 Bq/g', 'electrons 0.0969 · photons 2.5 MeV'))
        check('a stable nuclide has neither (60Ni)', out['Ni-60'], (None, None))
        check('an isomer has its own (137mBa), an α emitter its α energy (238U), a pure β emitter electrons only (3H)',
              (out['Ba-137m'], out['U-238'], out['H-3']),
              (('1.99×1019 Bq/g', 'electrons 0.0646 · photons 0.597 MeV'), ('1.24×104 Bq/g', 'α 4.26 · electrons 0.0104 · photons 1.04×10−3 MeV (its own, without its daughters’)'), ('3.58×1014 Bq/g', 'electrons 5.68×10−3 MeV')))
        said = {}
        for q in ('I-120m', 'I-120', 'Te-133m', 'In-117m'):
            await page.ev(f"ENSDFPage.select('{q}'); 1")
            await asyncio.sleep(0.3)
            said[q] = (await page.js(FACTS)).get('Energy per decay')
        check('where the data sets account for less than nine in ten of the decays, that is said beside the energy (120mI, 133mTe), and not where they account for all of them (120I, 117mIn)', said,
              {'I-120m': 'electrons 0.582 · photons 1.89 MeV (not all of it is known)', 'I-120': 'electrons 1.17 · photons 2.09 MeV',
               'Te-133m': 'electrons 0.299 · photons 1.38 MeV (not all of it is known; its own, without its daughters’)', 'In-117m': 'electrons 0.434 · photons 0.0906 MeV (its own, without its daughters’)'})

        # The three tabs saved.
        await page.ev("ENSDFPage.select('Co-60'); 1")
        saved = {}
        for tab_name, pane in (('levels', 'nzPaneLevels'), ('radiation', 'nzPaneRadiation'), ('datasets', 'nzPaneDatasets')):
            await page.click(f'[data-tab="{tab_name}"]')
            await page.until(f"!!document.querySelector('#{pane} [data-on-click=\"nz:paneCsv\"]')", tries=60)
            where = await page.js(f"""(() => {{ const b = document.querySelector('#{pane} [data-on-click="nz:paneCsv"]'), h = b.closest('.nz-pane-head'), r = b.getBoundingClientRect(), t = h.querySelector('h3').getBoundingClientRect();
              return [!!h, r.left >= t.right || r.top >= t.bottom - 1, r.right <= h.getBoundingClientRect().right + 1, b.textContent, b.getAttribute('aria-label').startsWith('Save as a CSV file: '), b.title]; }})()""")
            await page.ev("window.__saved.length = 0; 1")
            await page.click(f'#{pane} [data-on-click="nz:paneCsv"]')
            await page.until("window.__saved.length", 1)
            saved[tab_name] = ((await page.js("window.__saved"))[0], where)
        check('Levels, Radiation and Data sets each have a CSV button in their heading, after the title (beside it, or under it where the panel is narrow), named by what it saves and with no tooltip', [saved[k][1] for k in saved], [[True, True, True, 'CSV', True, '']] * 3)
        check('... which saves a file named after the release, the nuclide and the tab, with a byte order mark',
              [(saved[k][0]['name'], saved[k][0]['bom']) for k in saved], [('ensdf-260901-60Co-levels.csv', True), ('ensdf-260901-60Co-radiation.csv', True), ('ensdf-260901-60Co-datasets.csv', True)])
        lv = table(saved['levels'][0]['text'])
        shown = await page.js("""(async () => { document.querySelector('[data-tab="levels"]').click(); await new Promise((r) => setTimeout(r, 400)); return document.querySelectorAll('#nzPaneLevels table tbody tr').length; })()""")
        levels = [r for r in lv[1:] if len(r) < 10]
        gammas = [r for r in lv[1:] if len(r) >= 10]
        count = await page.ev("document.querySelector('#nzPaneLevels .nz-pane-tools .nz-dim').textContent")
        check('levels: every level of the nuclide, and not only the rows the tab shows before it asks, each γ ray a row under its level with the level’s energy said again',
              (lv[0][0], lv[0][9], lv[1], lv[2][:9], lv[3][0], lv[3][9:12], lv[3][18:19], len(levels) >= shown, count.startswith(f'{len(levels)} levels, {len(gammas)} γ rays')),
              ('level (keV)', 'gamma ray (keV)', ['0.0', '', '', '5+', '1925.28 D', '14', '', 'ground state', 'B-=100'], ['58.59', '1', '', '2+', '10.467 M', '6', 'M', 'm', 'IT=99.75 3; B-=0.25 3'],
               '58.59', ['58.603', '7', '100'], ['0.0'], True, True))
        rd = table(saved['radiation'][0]['text'])
        kinds = [[r[3] for r in rd[1:]].count(k) for k in ('gamma', 'beta-, end point')]
        check('radiation: a row a line of the state on show, the six γ rays and the three β end points the tab lists, intensities in per cent of decays',
              (rd[0][:5], rd[1], kinds, len(rd) - 1), (['decay', 'data set', 'filed under', 'radiation', 'energy (keV)'],
                                                      ['B-', '60CO B- DECAY (1925.28 D)', '60Ni', 'gamma', '1332.492', '4', '99.9826', '6', '% per decay', '', '1332.508', 'E2', '', '', '0.0', '', '60Co'], [6, 3], 9))
        check('... with the level each γ ray ends in, and the end points, which the file has, not said to be worked out; and what the data set is of',
              ([(r[4], r[10], r[14]) for r in rd[1:] if r[3] == 'gamma'], rd[0][14:], [(r[4], r[5], r[10], r[15] if len(r) > 15 else '') for r in rd[1:] if r[3] != 'gamma']),
              ([('1332.492', '1332.508', '0.0'), ('826.10', '2158.612', '1332.508'), ('2158.57', '2158.612', '0.0'), ('347.14', '2505.748', '2158.612'), ('1173.228', '2505.748', '1332.508'), ('2505.692', '2505.748', '0.0')],
               ['final level (keV) of a gamma ray', 'energy is', 'the data set is of'], [('1492', '20', '1332.508', ''), ('670', '20', '2158.612', ''), ('317.88', '10', '2505.748', '')]))
        ds = table(saved['datasets'][0]['text'])
        listed = await page.js("""(async () => { document.querySelector('[data-tab="datasets"]').click(); await new Promise((r) => setTimeout(r, 400)); return document.querySelectorAll('#nzPaneDatasets table tbody tr').length; })()""")
        check('data sets: a row a data set, as many as the tab lists', (ds[0], ds[1], len(ds) - 1 == listed), (['kind', 'data set', 'references', 'publication', 'entered (YYYYMM)'], ['adopted', 'ADOPTED LEVELS, GAMMAS', '', '13NDS', '201312'], True))
        await page.ev("ENSDFPage.select('Co-60m'); 1")
        await page.click('[data-tab="radiation"]')
        await page.until("!!document.querySelector('#nzPaneRadiation [data-on-click=\"nz:paneCsv\"]')", tries=60)
        await page.ev("window.__saved.length = 0; 1")
        await page.click('#nzPaneRadiation [data-on-click="nz:paneCsv"]')
        await page.until("window.__saved.length", 1)
        f = (await page.js("window.__saved"))[0]
        own = {r[4]: r[6] for r in table(f['text'])[1:] if r[3] == 'gamma'}
        check('an isomer’s radiation is saved under its own name, with its own lines (60mCo: the 58.6 keV transition, 1332 keV in a quarter of a per cent of decays, no 1173 keV)',
              (f['name'], own.get('58.603'), own.get('1332.492'), '1173.228' in own), ('ensdf-260901-60mCo-radiation.csv', '2.065', '0.25', False))
        await page.ev("ENSDFPage.select('Ni-60'); 1")
        await asyncio.sleep(0.6)
        check('a nuclide with no radiation has no button there (60Ni)', await page.ev("!!document.querySelector('#nzPaneRadiation [data-on-click=\"nz:paneCsv\"]')"), False)
        check('panel: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- layout
async def part_layout():
    for theme in ('light', 'dark'):
        async with tab(theme) as page:
            await page.goto(BASE + '#Cs-137')
            row = await page.js("""(() => { const tabs = [...document.querySelectorAll('.nz-views [data-view]')].map((b) => b.getBoundingClientRect()), o = document.querySelector('.nz-chainopts').getBoundingClientRect();
              return { line: tabs.every((t) => Math.abs(t.top - tabs[0].top) < 4 && Math.abs(t.bottom - tabs[0].bottom) < 4), beside: o.left >= tabs[3].right && o.top < tabs[0].bottom && o.bottom > tabs[0].top, wide: document.documentElement.scrollWidth <= innerWidth }; })()""")
            if theme == 'light':
                check('layout: at 1280 the four view tabs and the chain settings are on one line', row, {'line': True, 'beside': True, 'wide': True})
            await page.click('[data-view="lines"]')
            await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
            await lines_settled(page)
            tabc = await page.js("""(() => { const t = getComputedStyle(document.querySelector('.nz-views [data-view="lines"]')).backgroundColor, s = getComputedStyle(document.querySelector('.nz-linesview')).backgroundColor, bar = getComputedStyle(document.querySelector('.nz-lines-bar')).backgroundColor;
              return [t, t === bar, t !== getComputedStyle(document.querySelector('.nz-views [data-view="chart"]')).backgroundColor, s]; })()""")
            check(f'{theme}: the open Find nuclides tab is the colour of the bar it stands on, and not the colour of a tab that is not open', tabc[1:3], [True, True])
            await page.retype('#nzLinesE', '609.3 351.9 abc')
            await lines_settled(page)
            await page.ev("document.querySelector('#nzLinesTable .nz-th').focus(); 1")
            pairs = await page.js(COLOURS % json.dumps({
                'summary': '#nzLinesSum', 'bad': '#nzLinesSum .nz-lines-bad', 'asked': '#nzLinesSum .nz-dim', 'cell': '#nzLinesTable tbody td:nth-child(4)', 'striped': '#nzLinesTable tbody:nth-of-type(2) td:nth-child(4)',
                'dim': '#nzLinesTable tbody td.nz-dim', 'link': '#nzLinesTable .nz-nuc', 'head': '#nzLinesTable .nz-th', 'note': '#nzLinesNote li', 'label': '.nz-lines-bar label, .nz-lines-bar .nz-field',
                'tab': '.nz-views [data-view="lines"]'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: the Find nuclides view’s text stands out from what is under it (4.5 to 1 or more: summary, cells, striped rows, faint text, links, headings, notes)', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            await page.click('#nzSearch')
            await page.type('cs13')
            await page.key('ArrowDown')
            pairs = await page.js(COLOURS % json.dumps({'name': '#nzSuggest li:not(.active) .nz-sug-name', 'long': '#nzSuggest li:not(.active) .nz-sug-long', 'life': '#nzSuggest li:not(.active) .nz-sug-life',
                                                        'on': '#nzSuggest li.active .nz-sug-name', 'onLong': '#nzSuggest li.active .nz-sug-long', 'onLife': '#nzSuggest li.active .nz-sug-life'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            marked = pairs['on'][1] != pairs['name'][1]
            check(f'{theme}: so do the rows offered under the search, the one the arrows are on in another colour', (low, marked, sorted(k for k, v in pairs.items() if not v)), ({}, True, []))
            await page.key('Escape')
            await page.click('[data-on-click="nz:foundOnChart"]')
            await asyncio.sleep(0.3)
            await page.click('#nzLegend li[data-cls="-2"] button')
            pairs = await page.js(COLOURS % json.dumps({'picked': '#nzPickedText', 'showAll': '#nzPicked button', 'legend': '#nzLegend .nz-legend-item span:last-child', 'fold': '#nzLegend .nz-legend-fold', 'clear': '#nzLegend .nz-legend-clear'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            foot = await page.js("""(() => { const p = document.getElementById('nzPicked').getBoundingClientRect(), l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect();
              return [p.bottom <= l.top + 1, p.right <= c.right && l.right <= c.right, p.width > 0 && p.width <= 320]; })()""")
            check(f'{theme}: and the box of what is picked out, over the legend at the chart’s corner, and the legend’s buttons', (low, foot, sorted(k for k, v in pairs.items() if not v)), ({}, [True, True, True], []))
            await page.ev("ENSDFPage.select('Ra-226'); document.querySelector('[data-tab=\"inventory\"]').click(); 1")
            await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
            await page.retype('#nzInvTime', 'abc')
            await page.key('Tab')
            pairs = await page.js(COLOURS % json.dumps({'note': '#nzInvTimeBad', 'caption': '#nzInvAt', 'label': '.nz-inv-time', 'total': '#nzInvFoot td:nth-child(2)'}))
            low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < 4.5}
            check(f'{theme}: and the Inventory’s line over its table, the note for what is no time and the total', (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
            check(f'layout, {theme}: no error reached the console', page.errors, [])

    async with tab() as page:
        # Narrower windows: nothing wider than the window, the view's bar wrapping inside it.
        for w, h in ((1024, 700), (820, 1100), (390, 664), (360, 560)):
            await page.goto(BASE + '#Cs-137', w, h)
            await page.ev("document.querySelector('[data-view=\"lines\"]').click(); 1")
            await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
            await lines_settled(page)
            s = await page.js("""(() => { const all = [...document.querySelectorAll('.nz-lines-bar > *, .nz-lines-opts > *, #nzLinesSum, #nzLinesTable table, .nz-views [data-view]')].filter((e) => e.getClientRects().length);
              const sc = document.getElementById('nzLinesTable');
              return { page: document.documentElement.scrollWidth <= innerWidth, inside: all.every((e) => e.getBoundingClientRect().right <= innerWidth + 0.5 && e.getBoundingClientRect().left >= -0.5),
                table: sc.scrollWidth <= sc.clientWidth + 1, rows: document.querySelectorAll('#nzLinesTable tbody').length, tools: !document.getElementById('nzLinesTools').hidden,
                opts: getComputedStyle(document.querySelector('.nz-chainopts')).display, fonts: ['nzLinesE', 'nzLinesTol', 'nzLinesKind', 'nzLinesMinI', 'nzLinesLife'].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)),
                tall: ['nzLinesKind', 'nzLinesMinI', 'nzLinesLife'].map((id) => document.getElementById(id).getBoundingClientRect().height) }; })()""")
            phone = w < 600
            check(f'{w} × {h}: the Find nuclides view fits the window, the four tabs over it, its bar, its summary and its list, with nothing to scroll sideways',
                  (s['page'], s['inside'], s['table'], s['rows'], s['tools']), (True, True, True, 5, True))
            if phone:
                check('... the chain settings, of no use there, give their room up; the fields are 16 px so that a tap does not zoom the page, and the menus tall enough for their text and a finger (28 px or more)',
                      (s['opts'], min(s['fonts']) >= 16, min(s['tall']) >= 28), ('none', True, True))
        await page.click('[data-on-click="nz:foundOnChart"]')
        await asyncio.sleep(0.4)
        s = await page.js("""(() => { const p = document.getElementById('nzPicked').getBoundingClientRect(), l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect(), t = document.getElementById('nzChartTools').getBoundingClientRect();
          return [ENSDFPage.state.view, p.width > 0, p.left >= c.left && p.right <= c.right, p.top >= t.bottom, l.bottom <= c.bottom, document.documentElement.scrollWidth <= innerWidth]; })()""")
        check('on the smallest phone the box of what is picked out and the folded legend are inside the chart, under its toolbar', s, ['chart', True, True, True, True, True])
        await page.goto(BASE + '#Ra-226', 390, 664)
        await page.ev("document.querySelector('[data-tab=\"inventory\"]').click(); 1")
        await page.until("!!document.querySelector('.nz-inv-table tbody tr')", tries=80)
        s = await page.js("""(() => { const f = document.getElementById('nzInvTime'), r = f.getBoundingClientRect(), w = document.querySelector('.nz-inv-when').getBoundingClientRect();
          return [r.right <= innerWidth && r.left >= 0, w.right <= innerWidth + 0.5, document.documentElement.scrollWidth <= innerWidth]; })()""")
        check('... and the Inventory’s field for a time is inside the screen', s, [True, True, True])
        check('layout, narrow: no error reached the console', page.errors, [])


PARTS = {'search': part_search, 'energy': part_energy, 'lists': part_lists, 'legend': part_legend, 'inventory': part_inventory, 'panel': part_panel, 'layout': part_layout}

run_parts(PARTS)
