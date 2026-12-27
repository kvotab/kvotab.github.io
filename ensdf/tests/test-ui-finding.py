#!/usr/bin/env python3
"""ensdf.html in a real browser: finding a nuclide, and the aids about it.

test-find.js proves the rules (which nuclides have a line at an energy, which
together explain the peaks of a spectrum, what a name being typed may come
to). This proves the page: what is typed with real keys and pressed with a
real mouse, and what is then on the screen. test-select.js proves the rules
of the two lists. The decay scheme, the Radiation tab and the Data sets tab
are test-ui-decay.py's.

  search     the list under the search field while a name is typed: arrows,
             Enter, Escape, a click, the Go button, "/" from anywhere
  names      what else may be typed there: other names, energies, and what is
             said of a name there is no nuclide by
  energy     Find nuclides by the energy of a line: energies typed, the +-,
             intensity, half-life with the lines a nuclide carries ("via"),
             the order of the list, a nuclide of it
  marked     what was found, saved, and picked out on the chart: rings, the
             box that says what it is, the legend's classes with it
  kept       a search kept over a reload and in the address, the (i), the
             Help, an example
  gathered   a release with no file of lines, and a database that was opened
  lives      by half-life and decay: times and elements typed, what cannot be
             read, the order, Save, Show on chart, a reload
  diffs      by what differs from ICRP Publication 107
  others     ... and from another database, the site's or one that was opened
  peaks      by a whole spectrum: peaks typed and pasted, the nuclides that
             explain them, the peaks one by one, what is left over
  own        the reader's own list: names typed, side by side and as a table
             of lines, one taken off and had back, a list that comes in a link
  legend     the chart's legend: classes held by a press, the pointer over
             one, Show all, folded and unfolded, folded by itself where the
             chart is small
  times      the Inventory tab's values at a time typed, worked for that time
             and not read off the nearest one drawn, and the total under them
  panel      the Nuclide tab's specific activity and energy per decay, and
             the Levels, Radiation and Data sets tabs saved as CSV
  light      the colours of the Find nuclides view, the search's list, the
  dark       legend and the Inventory's lines, in the two themes
  narrow     the Find nuclides view in narrower windows and on phones

Each part runs in a tab of its own. Start the server and the browser as
README.md beside this file says, then

    python3 ensdf/tests/test-ui-finding.py                every part
    python3 ensdf/tests/test-ui-finding.py energy legend  the parts named
    python3 ensdf/tests/test-ui-finding.py --jobs 3       three side by side

Exit status is 0 when every check passes.
"""
import asyncio
import json

from cdp import BASE, COLOURS, Sheet, check, contrast, faint, fixture_zip_b64, near, open_zip, run_parts, tab


# --------------------------------------------------------------------- search
SUGGEST = """(() => { const b = document.getElementById('nzSuggest'), f = document.getElementById('nzSearch'), at = document.activeElement;
  return { open: !b.hidden, expanded: f.getAttribute('aria-expanded'), owns: f.getAttribute('aria-controls'), role: [f.getAttribute('role'), b.getAttribute('role')],
    rows: [...b.querySelectorAll('li')].map((li) => [...li.children].map((c) => c.textContent)), options: b.querySelectorAll('li[role="option"]').length,
    sups: b.querySelectorAll('.nz-sug-name sup').length, on: [...b.querySelectorAll('li.active')].map((li) => li.firstElementChild.textContent),
    selected: [...b.querySelectorAll('li[aria-selected="true"]')].map((li) => li.id), active: f.getAttribute('aria-activedescendant'),
    value: f.value, focus: at === f ? 'field' : at && at.closest('#nzChart') ? 'chart' : at ? at.id || at.tagName : null, sel: window.__key(ENSDFPage.state.sel),
    bad: f.getAttribute('aria-invalid'), why: document.getElementById('nzSearchBad').hidden ? '' : document.getElementById('nzSearchBad').textContent }; })()"""


async def chosen(page, sel):
    """The nuclide a search came to, once it is on show: what the field and its list are like then."""
    await page.until('window.__key(ENSDFPage.state.sel)', sel, tries=60, pause=.05)
    return await page.js(SUGGEST)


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
        check('... and nothing is selected by typing alone', s['sel'], '27,60,0')

        await page.key('ArrowDown')
        await page.key('ArrowDown')
        s = await page.js(SUGGEST)
        check('ArrowDown twice is on the second: marked, named to a screen reader, the typed text left alone',
              (s['on'], s['selected'], s['active'], s['value']), (['135Cs'], ['nzSug1'], 'nzSug1', 'cs13'))
        await page.key('Enter')
        s = await chosen(page, '55,135,0')
        check('Enter takes it: 135Cs is selected, the field says so, the list is gone, and the chart has the keyboard, whose arrow keys go on from there',
              (s['sel'], s['value'], s['open'], s['expanded'], s['active'], s['focus']), ('55,135,0', '135Cs', False, 'false', None, 'chart'))
        check('... and the panel shows it', await page.js("[document.getElementById('nzWho').textContent, document.getElementById('nzZna').textContent]"), ['135Cs caesium-135', 'Z 55 · N 80 · A 135'])
        await page.key('ArrowRight')
        check('... the arrow key after it is on the next of its isotones or isotopes, not in the field', (await page.js(SUGGEST))['value'], lambda v: v == '135Cs')
        await page.pick('Cs-135')

        await page.retype('#nzSearch', 'cs13')
        await page.key('ArrowDown')
        await page.key('ArrowDown')
        await page.type('5')
        s = await page.js(SUGGEST)
        await page.key('Enter')
        t = await chosen(page, '55,135,0')
        check('a key typed after the arrows starts the list again with no row marked, so that Enter is what was typed (cs135: 135Cs, not the isomer on the row the arrows were on)',
              (s['value'], [r[0] for r in s['rows'][:2]], s['on'], s['active'], t['sel']), ('cs135', ['135Cs', '135mCs'], [], None, '55,135,0'))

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
        check('Escape takes the list away and keeps what was typed, the keyboard still in the field', (s['open'], s['value'], s['focus']), (False, 'cs13', 'field'))
        await page.key('ArrowDown')
        s = await page.js(SUGGEST)
        check('ArrowDown with no list brings it back', (s['open'], len(s['rows']), s['on']), (True, 8, []))

        await page.click('#nzSuggest li', 2)
        s = await chosen(page, '55,137,0')
        check('a click on one of the list takes it (137Cs), as Enter does', (s['sel'], s['value'], s['open'], s['focus']), ('55,137,0', '137Cs', False, 'chart'))
        await page.click('#nzViews [data-view="scheme"]')
        await page.retype('#nzSearch', 'cs13')
        await page.click('#nzSuggest li', 1)
        s = await chosen(page, '55,135,0')
        check('... where there is no chart the field keeps the keyboard, for the next name', (s['sel'], s['open'], s['focus']), ('55,135,0', False, 'field'))
        await page.click('#nzViews [data-view="chart"]')

        await page.retype('#nzSearch', 'u')
        opened = (await page.js(SUGGEST))['rows'][0]
        await page.key('Tab')
        s = await page.js(SUGGEST)
        check('the list closes as the field is left, and nothing is chosen by it', (opened, s['open'], s['focus'] == 'field', s['sel']), (['238U', 'uranium-238', '4.5×109 y'], False, False, '55,135,0'))

        await page.retype('#nzSearch', 'techn')
        await page.key('Enter')
        s = await chosen(page, '43,97,0')
        check('Enter on a name only begun is the first of what is offered (techn: 97Tc)', (s['sel'], s['value'], s['open']), ('43,97,0', '97Tc', False))

        await page.retype('#nzSearch', 'Co')
        offered = (await page.js(SUGGEST))['rows'][0][0]
        await page.key('Enter')
        whole = (await chosen(page, '27,59,0'))['sel']
        await page.retype('#nzSearch', 'Tc-99m')
        await page.key('Enter')
        s = await chosen(page, '43,99,1')
        check('an element alone is its stable isotope (Co), and Tc-99m the isomer', (offered, whole, s['sel'], s['open']), ('59Co', '27,59,0', '43,99,1', False))

        await page.retype('#nzSearch', '137')
        rows = (await page.js(SUGGEST))['rows']
        await page.key('Enter')
        s = await chosen(page, '56,137,0')
        check('a mass number alone lists its isobars, the stable one first, and Enter takes that one (137: 137Ba)',
              ([r[0] for r in rows[:3]], all(r[0].startswith('137') for r in rows), s['sel'], s['value']), (['137Ba', '137La', '137Cs'], True, '56,137,0', '137Ba'))

        await page.retype('#nzSearch', 'hf178m')
        rows = (await page.js(SUGGEST))['rows']
        check('an isomer begun lists the isomers, the longest lived first (hf178m: 178m2Hf, 31 y)', [r[0] for r in rows], ['178m2Hf', '178m1Hf', '178m3Hf'])

        await page.retype('#nzSearch', 'pb-21')
        await page.click('.nz-search .nz-btn')
        s = await chosen(page, '82,210,0')
        check('the Go button does as Enter (pb-21: 210Pb)', (await page.ev("document.querySelector('.nz-search .nz-btn').textContent.trim()"), s['sel'], s['value'], s['open']), ('Go', '82,210,0', '210Pb', False))

        await page.ev("document.querySelector('#nzChart canvas').focus(); 1")
        await page.type('/')
        s = await page.js("({ focus: document.activeElement.id, value: document.activeElement.value, sel: [document.activeElement.selectionStart, document.activeElement.selectionEnd] })")
        check('"/" from the chart goes to the search field, its text selected to be typed over, and types no slash', s, {'focus': 'nzSearch', 'value': '210Pb', 'sel': [0, 5]})
        await page.type('u-235/')
        s = await page.js(SUGGEST)
        check('... and in the field it is a character like another', (s['value'], s['focus']), ('u-235/', 'field'))
        await page.key('Escape')
        await page.click('#nzViews [data-view="lines"]')
        await page.click('#nzLinesE')
        await page.type('1/')
        s = await page.js("({ focus: document.activeElement.id, value: document.activeElement.value })")
        check('... as in any other field of the page', s, {'focus': 'nzLinesE', 'value': '1/'})
        await page.click('#nzViews [data-view="chart"]')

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
        await page.until("ENSDFPage.state.sel.z", 88, tries=40, pause=.05)
        s = await page.js(SUGGEST)
        check('... a tap on a row takes it, and the field lets go of the keyboard, which would cover what was found', (s['sel'].split(',')[0], s['focus'] == 'field'), ('88', False))
        check('search: no error reached the console', page.errors, [])


async def part_names():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        offers = {}
        for text in ('radioc', 'tri', 'thoron', '661.7', '5485.6', '1173.2 1332.5', '59 88 122 136 165 391 514', '1.3325 MeV', '661', '60'):
            await page.retype('#nzSearch', text, 0)
            offers[text] = [' · '.join(r).strip(' ·') for r in (await page.js(SUGGEST))['rows'][:3]]
        check('names: the names some nuclides go by are offered with their own (radiocarbon, tritium, thoron)', [offers[t][0] for t in ('radioc', 'tri', 'thoron')],
              ['14C · radiocarbon, carbon-14 · 5700 y', '3H · tritium, hydrogen-3 · 12.3 y', '220Rn · thoron, radon-220 · 55.6 s'])
        check('... an energy is offered as a line to look up, γ rays first, and α particles first where few γ rays are', (offers['661.7'], offers['5485.6']),
              (['γ rays · at 661.7 keV', 'α particles · at 661.7 keV'], ['α particles · at 5485.6 keV', 'γ rays · at 5485.6 keV']))
        check('... several, as lines of one nuclide or as the peaks of a spectrum; more than six only as peaks', (offers['1173.2 1332.5'], offers['59 88 122 136 165 391 514']),
              (['γ rays · at each of 1173.2 and 1332.5 keV', 'α particles · at each of 1173.2 and 1332.5 keV', 'a spectrum · with peaks at 1173.2 and 1332.5 keV'], ['a spectrum · with peaks at 7 energies']))
        check('... MeV are read; a number above every mass number is an energy, and one that may be a mass number is that', (offers['1.3325 MeV'][0], offers['661'][0], offers['60'][0]), ('γ rays · at 1332.5 keV', 'γ rays · at 661 keV', '60Ni · nickel-60 · stable'))

        await page.retype('#nzSearch', '661.7 keV')
        await page.key('Enter')
        await page.need("document.getElementById('nzLinesSum').textContent.includes('661.7 keV')", 'the energy looked up')
        s = await page.js("[ENSDFPage.state.view, document.getElementById('nzLinesE').value, document.getElementById('nzLinesKind').value, document.querySelector('#nzLinesTable tbody').dataset.key, window.__key(ENSDFPage.state.sel)]")
        check('Enter on an energy opens Find nuclides with it, and leaves the nuclide on show', s, ['lines', '661.7', 'g', '137mBa', '27,60,0'])
        await page.retype('#nzSearch', '59.5 88.0 122.1')
        await page.click('#nzSuggest li', 2)
        await page.need("ENSDFPage.state.finder", 'the spectrum', 'peaks')
        check('... and "a spectrum" the way that takes the peaks of a mixture', await page.js("[document.getElementById('nzPeaksE').value, document.getElementById('nzPeaksE').getClientRects().length > 0]"), ['59.5 88 122.1', True])
        await page.click('#nzViews [data-view="chart"]')

        said = {}
        for text in ('xx99', 'Cs-200', 'Co-60m4', 'dog'):
            await page.retype('#nzSearch', text)
            await page.key('Enter')
            s = await page.js(SUGGEST)
            said[text] = (s['open'], s['bad'], s['why'], s['value'], s['sel'], s['focus'])
        check('a name that is like nothing offers nothing, and Enter says so under the field, marks it, and leaves the nuclide as it was, the keyboard in the field',
              said['xx99'], (False, 'true', 'There is no nuclide called “xx99” in ENSDF 2026-12-07. Write 60Co, Co-60, cobalt-60 or 99mTc, or an energy such as 661.7 keV.', 'xx99', '27,60,0', 'field'))
        check('... an isotope there is none of is told with the ones there are, and an isomer there is none of as that', (said['Cs-200'][2], said['Co-60m4'][2]),
              ('200Cs is not in ENSDF 2026-12-07, which has caesium from A = 112 to 152.', '60Co has no isomer m4 in ENSDF 2026-12-07.'))
        place = await page.js("""(() => { const b = document.getElementById('nzSearchBad').getBoundingClientRect(), f = document.getElementById('nzSearch').getBoundingClientRect(), t = document.elementFromPoint(b.x + 20, b.y + b.height / 2);
          return [b.top >= f.bottom - 1 && b.top < f.bottom + 12, b.right <= innerWidth, !!(t && t.closest('#nzSearchBad')), document.getElementById('nzSearch').getAttribute('aria-describedby') === 'nzSearchBad' || document.getElementById('nzSearch').getAttribute('aria-errormessage') === 'nzSearchBad']; })()""")
        check('... on a line under the field, over what is below it, that the field names as its explanation', place, [True, True, True, True])
        await page.key('Escape')
        one = await page.js(SUGGEST)
        await page.key('Enter')
        await page.type('x')
        two = await page.js(SUGGEST)
        check('Escape takes the line away, and so does the next key typed', (one['why'], one['bad'], one['value'], two['why'], two['bad']), ('', None, 'dog', '', None))
        check('names: no error reached the console', page.errors, [])


# --------------------------------------------------------------------- energy
LINES = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], seen = (e) => !!e && e.getClientRects().length > 0;
  const E = q('#nzLinesE'), bad = q('#nzFindBad');
  return { view: ENSDFPage.state.view, pane: !q('[data-viewpane="lines"]').hidden, sum: q('#nzLinesSum').textContent, groups: all('#nzLinesTable tbody').length,
    keys: all('#nzLinesTable tbody').map((b) => b.dataset.key),
    first: all('#nzLinesTable tbody').slice(0, 3).map((b) => [...b.rows].map((tr) => [...tr.cells].map((c) => c.textContent).join('|'))),
    more: (q('[data-on-click="nz:linesAll"]') || { textContent: null }).textContent, marked: all('.nz-linesview [aria-invalid]').map((e) => e.id), bad: bad.hidden ? '' : bad.textContent, empty: !q('#nzLinesEmpty').hidden,
    save: seen(q('[data-save="found"] .nz-pop-btn')), chart: seen(q('#nzFoundOnChart')), field: E.value, tol: q('#nzLinesTol').value, kind: q('#nzLinesKind').value, minI: q('#nzLinesMinI').value, life: q('#nzLinesLife').value,
    sort: all('#nzLinesTable th[aria-sort]').map((th) => [th.textContent, th.getAttribute('aria-sort')]), notes: all('#nzLinesNote li').length,
    sups: all('#nzLinesTable .nz-nuc sup').length, state: ENSDFPage.state.lines }; })()"""
MIXTURE = ' Look for a mixture that has them'   # the button at the end of the line, where several energies were asked for


async def found(page, sum_, tries=400):
    """The view once the line over its list says this, or as it is when that does not come."""
    await page.until("document.getElementById('nzLinesSum').textContent", sum_, tries=tries, pause=.05)
    return await page.js(LINES)


async def part_energy():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.need("!document.getElementById('nzLinesEmpty').hidden", 'the view, with nothing asked')
        v = await page.js(LINES)
        opts = await page.js("""[!!document.getElementById('nzChainOpts') && document.getElementById('nzChainOpts').getClientRects().length > 0 && getComputedStyle(document.getElementById('nzChainOpts')).visibility !== 'hidden',
          [...document.querySelectorAll('#nzViews [role="tab"]')].map((b) => [b.textContent.trim(), b.getAttribute('aria-selected')])]""")
        check('energy: Find nuclides is the last of four views: its tab is the open one, its pane is shown', (v['view'], v['pane'], opts[1]),
              ('lines', True, [['Chart', 'false'], ['Decay chain 60Co', 'false'], ['Decay scheme 60Co', 'false'], ['Find nuclides', 'true']]))
        check('... the chain’s settings, which it does not use, are not there', opts[0], False)
        start = await page.js("""(() => { const e = document.getElementById('nzLinesEmpty'); return { head: e.querySelector('h2').textContent,
          examples: [...e.querySelectorAll('[data-on-click="nz:linesExample"]')].map((b) => b.dataset.text), ph: document.getElementById('nzLinesE').placeholder }; })()""")
        check('with nothing asked it says what to do, with three examples to press, and there is no list, nothing to save and nothing to show on the chart',
              (v['empty'], start['head'], start['examples'], v['save'], v['chart'], v['groups'], v['sum']), (True, 'Which nuclide has a line here?', ['661.7', '1173.2 1332.5', '609.3 351.9'], False, False, 0, ''))

        # One energy, typed.
        ONE = '96 nuclides have a γ ray within 1 keV of 661.7 keV.'
        await page.click('#nzLinesE')
        await page.type('661.7')
        v = await found(page, ONE)
        check('661.7 typed: the summary counts the nuclides, 137mBa (which gives the line off) first and 137Cs (whose data set has it) second',
              (v['sum'], v['first'][0], v['first'][1]), (ONE, ['137mBa|2.55 min|IT|661.657|−0.04|89.9'], ['137Cs|30.1 y|β−|661.657|−0.04|85.1']))
        check('... sixty of them listed, with a button for the rest; it can be saved and shown on the chart, and the examples are gone', (v['groups'], v['more'], v['save'], v['chart'], v['empty'], v['notes']), (60, 'Show all 96 nuclides', True, True, False, 3))
        check('... the strongest first, said by the heading; names set with <sup>', (v['sort'], v['sups'] >= 60), ([['I (%)', 'descending']], True))
        n = await page.js("""(async () => { const S = KVOT_ENSDF_SOURCES, L = KVOT_ENSDF_LINES;
          const rd = L.ready(await S.loadScriptData('261207', 'lines', S.DATA_DIR + '261207/lines.js'));
          return L.find(rd, ENSDFPage.state.idx, { kind: 'g', energies: [661.7], tol: 1, minI: 0, minLifeS: 0 }).groups.length; })()""")
        check('... as many as ensdf-lines.js finds in the release’s file of lines', n, 96)
        await page.click('[data-on-click="nz:linesAll"]')
        v = await page.js(LINES)
        check('"Show all" lists every one, and the keyboard goes on from the list', (v['groups'], v['more'], await page.ev("document.activeElement !== document.body")), (96, None, True))

        # Several energies, and how they are told apart.
        TWO = '13 nuclides have γ rays within 1 keV of 1173.2 and 1332.5 keV, each of them. 86 have one at 1173.2, 67 have one at 1332.5.' + MIXTURE
        await page.retype('#nzLinesE', '1173.2 1332.5')
        v = await found(page, TWO)
        check('two energies: only nuclides with a line at each of them, 60Co first with both, and the count at each energy',
              (v['sum'], v['first'][0]), (TWO, ['60Co|1930 d|β−|1173.228|+0.03|99.85', 'β−|1332.492|−0.01|99.98']))
        await page.retype('#nzLinesE', '661,7')
        comma = (await found(page, ONE))['sum']
        await page.retype('#nzLinesE', '1173.2, 1332.5')
        apart = (await found(page, TWO))['sum']
        await page.retype('#nzLinesE', '661.7')
        await found(page, ONE)
        await page.retype('#nzLinesE', '1173,2;1332,5')
        semi = (await found(page, TWO))['sum']
        check('a comma is the decimal mark (661,7); after an energy with a point it sets energies apart; a semicolon always does', (comma, apart, semi), (ONE, TWO, TWO))
        await page.retype('#nzLinesE', 'abc 661.7')
        v = await found(page, ONE)
        check('what is no energy is said under the fields and the field marked, the rest looked for', (v['sum'], v['bad'], v['marked'], v['groups']),
              (ONE, 'Not read as an energy: abc. Energies are in keV, or have MeV after them, with a blank between.', ['nzLinesE'], 60))
        await page.retype('#nzLinesE', 'abc')
        await page.until("document.getElementById('nzFindBad').textContent.startsWith('Not read as an energy: abc.') && document.getElementById('nzLinesSum').textContent === ''", tries=200, pause=.05)
        v = await page.js(LINES)
        check('... and with no energy at all there is that line alone, no list', (v['sum'], v['bad'], v['marked'], v['groups'], v['save']), ('', 'Not read as an energy: abc. Energies are in keV, or have MeV after them, with a blank between.', ['nzLinesE'], 0, False))
        await page.retype('#nzLinesE', '100 200 300 400 500 600 700')
        await page.until("/The first 6 energies/.test(document.getElementById('nzLinesSum').textContent)", tries=200, pause=.05)
        v = await page.js(LINES)
        check('six energies at the most are looked for, and none found says so with the count at each',
              (v['sum'].startswith('No nuclide has γ rays within 1 keV of 100, 200, 300, 400, 500 and 600 keV, each of them. 120 have one at 100,'), v['sum'].endswith('The first 6 energies are looked for.' + MIXTURE), v['groups'], v['save'], v['chart'], v['bad']),
              (True, True, 0, False, False, ''))
        await page.click('[data-on-click="nz:linesAsPeaks"]')
        await page.need("ENSDFPage.state.finder", 'the spectrum', 'peaks')
        await page.need("document.getElementById('nzLinesSum').textContent !== ''", 'its answer')
        check('... with a way to ask for a mixture instead, which has every one of the seven', await page.js("[document.getElementById('nzPeaksE').value, document.getElementById('nzPeaksSay').textContent]"), ['100 200 300 400 500 600 700', '7 peaks'])
        await page.choose('#nzLinesKind', 'g')
        await page.need("ENSDFPage.state.finder", 'the lines again', 'lines')
        await page.retype('#nzLinesE', '')
        await page.need("!document.getElementById('nzLinesEmpty').hidden", 'the examples')
        v = await page.js(LINES)
        check('the field emptied: the examples again, nothing said', (v['empty'], v['sum'], v['groups'], v['bad'], v['marked'], v['state']['text']), (True, '', 0, '', [], ''))

        # The +-: typed with pauses longer than the page waits before it looks.
        await page.retype('#nzLinesE', '661.7')
        await found(page, ONE)
        await page.click('#nzLinesTol')
        await page.ev("document.getElementById('nzLinesTol').select(); 1")
        seen = []
        for ch in '0.05':
            await page.type(ch, 0)
            await asyncio.sleep(0.4)
            seen.append(await page.ev("document.getElementById('nzLinesTol').value"))
        FOUR = '4 nuclides have a γ ray within 0.05 keV of 661.7 keV.'
        v = await found(page, FOUR)
        check('the ± is never rewritten while it is typed (0.05, a key at a time with the page looking between them)', seen, ['0', '0.', '0.0', '0.05'])
        check('... and the list follows it: only the lines within 0.05 keV', (v['sum'], v['keys']), (FOUR, ['137mBa', '137Cs', '152Pm', '154mPm']))
        await page.retype('#nzLinesTol', '0,5')
        await page.until("/within 0.5 keV/.test(document.getElementById('nzLinesSum').textContent)", tries=200, pause=.05)
        v = await page.js(LINES)
        check('a comma is the decimal mark there too', (v['tol'], v['state']['tol'], v['sum'].split(' have ')[1][:28]), ('0,5', 0.5, 'a γ ray within 0.5 keV of 66'))
        await page.retype('#nzLinesTol', 'x')
        await page.key('Tab')
        v = await page.js(LINES)
        check('text that is no number leaves the ± as it was; the field is marked once it is left, and why is said',
              (v['tol'], v['state']['tol'], v['marked'], v['bad'], await page.ev("document.getElementById('nzLinesTol').getAttribute('aria-describedby')")), ('x', 0.5, ['nzLinesTol'], 'How far off a line may be is a number of keV.', 'nzFindBad'))
        await page.retype('#nzLinesTol', '1')
        v = await found(page, ONE)
        check('... and a number takes the mark away', (v['state']['tol'], v['marked'], v['bad'], v['groups']), (1, [], '', 60))

        # Intensity and half-life.
        STRONG = '6 nuclides have a γ ray within 1 keV of 661.7 keV. Asked for: an intensity of at least 10 % of decays.'
        await page.choose('#nzLinesMinI', '10')
        v = await found(page, STRONG)
        check('Intensity ≥ 10 % leaves out the weaker lines and says what was asked for', (v['sum'], v['groups']), (STRONG, 6))
        await page.choose('#nzLinesMinI', '0')
        await page.retype('#nzLinesE', '609.3 351.9')
        await page.until("document.getElementById('nzLinesSum').textContent.includes('609.3 and 351.9')", tries=200, pause=.05)
        v = await page.js(LINES)
        alone = ('214Bi' in v['keys'], '226Ra' in v['keys'], '238U' in v['keys'])
        await page.choose('#nzLinesLife', '1y')
        RADIUM = '5 nuclides have γ rays within 1 keV of 609.3 and 351.9 keV, each of them. 7 have one at 609.3, 12 have one at 351.9. Asked for: a half-life of at least 1 y.' + MIXTURE
        v = await found(page, RADIUM)
        check('with any half-life the two radium lines are under 214Bi, which gives both off, and not under 226Ra or 238U', alone, (True, False, False))
        check('with a half-life of a year asked for, 226Ra is first: it has them through 214Bi and 214Pb, marked "via", at its own share',
              (v['sum'], v['first'][0][0], v['first'][0][2]), (RADIUM, '226Ra|1600 y|via 214Bi β−|609.321|+0.02|45.44', 'via 214Pb β−|351.932|+0.03|35.71'))
        check('... 238U is not among them, with 234U, 230Th and 226Ra between it and those lines; the note under the list says the rule',
              ('238U' in v['keys'], v['keys'], 'down to the next that lives at least 1 y' in await page.ev("document.getElementById('nzLinesNote').textContent")), (False, ['226Ra', '227Ac', '231Pa', '152Eu', '235U'], True))

        # The order of the list.
        seen = {}
        for by in ('energy', 'energy', 'name', 'name', 'life', 'life', 'intensity', 'intensity'):
            await page.click(f'#nzLinesTable .nz-th[data-by="{by}"]')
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
        await page.need("!!document.querySelector('#nzPaneRadiation h4')", 'its radiation')
        s = await page.js("[window.__key(ENSDFPage.state.sel), ENSDFPage.state.tab, ENSDFPage.state.view, document.getElementById('nzWho').textContent, location.hash]")
        check('a press on a nuclide of the list opens its Radiation tab, and the list stays for the next one', (s[:4], s[4].startswith('#226Ra')), (['88,226,0', 'radiation', 'lines', '226Ra radium-226'], True))
        await page.click('#nzLinesTable tbody tr td:nth-child(3) a')
        await page.need('window.__key(ENSDFPage.state.sel)', 'the daughter chosen', '83,214,0')
        check('... and the nuclide after "via" is a link to the one that gives the line off (214Bi)', await page.ev("ENSDFPage.state.view"), 'lines')
        ac = await page.js("[...document.querySelector('#nzLinesTable tbody[data-key=\"227Ac\"]').rows].map((tr) => [...tr.cells].map((c) => c.textContent).join('|'))")
        check('a nuclide with many lines at an energy has its three strongest listed, and how many more there are (227Ac at 609.3)',
              ([r.split('|')[-3] for r in ac[:3]], ac[3], len(ac)), (['609.38', '609.31', '608.3'], 'and 1 weaker line within the ±', 7))

        # Alpha particles.
        await page.choose('#nzLinesLife', 'any')
        await page.choose('#nzLinesKind', 'a')
        ph = await page.ev("document.getElementById('nzLinesE').placeholder")
        await page.retype('#nzLinesE', '5485.6')
        ALPHA = '1 nuclide has an α particle within 1 keV of 5485.6 keV.'
        v = await found(page, ALPHA)
        check('α particles: the field’s example follows, and 5485.6 keV is 241Am', (ph, v['sum'], v['first'][0]), ('5485.6', ALPHA, ['241Am|433 y|α|5485.56|−0.04|84.8']))
        f = await page.save('found', 'csv')
        s = Sheet(f['text'])
        check('... saved under its own name, the column said to be alpha energies', (f['name'], 'alpha energy (keV)' in s.head, s.about['Radiation'], s.rows[0][0]), ('ensdf-alpha-5485.6-keV.csv', True, 'alpha particles', '241Am'))
        check('energy: no error reached the console', page.errors, [])


async def part_marked():
    """What was found, saved, and picked out on the chart."""
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        base = await page.js("window.__cells([[55, 137], [56, 137], [28, 60], [27, 60]])")   # as drawn with nothing picked out
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesLife', '1y')
        await page.click('#nzLinesE')
        await page.type('609.3 351.9')
        await page.need("document.querySelectorAll('#nzLinesTable tbody').length", 'the five of the radium lines', 5)

        f = await page.save('found', 'csv')
        s = Sheet(f['text'])
        check('marked: CSV saves the search as a file named after it, with a byte order mark for Excel', (f['name'], f['bom']), ('ensdf-gamma-609.3-351.9-keV.csv', True))
        check('... what was asked first: the release, the radiation, the energies, the ±, the intensity and the half-life',
              (s.title, {k: s.about.get(k) for k in ('Database', 'Radiation', 'Energies asked for (keV)', 'Tolerance (keV)', 'Intensity at least (% of decays)', 'Half-life at least')}),
              ('Nuclides by the energy of a line', {'Database': 'ENSDF 2026-12-07', 'Radiation': 'gamma rays', 'Energies asked for (keV)': '609.3 351.9', 'Tolerance (keV)': '1', 'Intensity at least (% of decays)': 'any', 'Half-life at least': '1 y'}))
        n = await page.js("""(async () => { const S = KVOT_ENSDF_SOURCES, L = KVOT_ENSDF_LINES, rd = L.ready(await S.loadScriptData('261207', 'lines', S.DATA_DIR + '261207/lines.js'));
          return L.find(rd, ENSDFPage.state.idx, { kind: 'g', energies: [609.3, 351.9], tol: 1, minI: 0, minLifeS: 31556926 }).groups.reduce((n, g) => n + g.lines.length, 0); })()""")
        check('... then a row a line, every line found and not only those the list shows, with the nuclide that gives it off and the share through it',
              (s.head, s.rows[0], len(s.rows) == n > 15), (['nuclide', 'Z', 'A', 'half-life', 'half-life (s)', 'energy asked for (keV)', 'gamma energy (keV)', 'difference (keV)', 'intensity (% of the nuclide’s decays)', 'at least', 'given off by', 'decay', 'share of the nuclide’s decays through it'],
                                                 ['226Ra', '88', '226', '1600 Y', '50491100000', '609.3', '609.321', '0.021', '45.44', '', '214Bi', 'B-', '1'], True))
        book = await page.save('found', 'xlsx')
        check('... and the same as a workbook', (book['name'], book['size'] > 3000, (await page.saved_bytes(book['name']))[:2]), ('ensdf-gamma-609.3-351.9-keV.xlsx', True, b'PK'))

        # Show on chart.
        await page.click('#nzFoundOnChart')
        await page.need("ENSDFPage.state.view", 'the chart', 'chart')
        zoom = await page.js("""(async () => { const ch = ENSDFPage.chart; await window.__steady(); const p = await window.__canvas(); ch.setMarks(null); const q = await window.__canvas();
          ch.setMarks(ENSDFPage.state.pick.ids); ch.fit(); await window.__steady(); const whole = await window.__canvas(); ch.setMarks(null); const bare = await window.__canvas(); ch.setMarks(ENSDFPage.state.pick.ids);
          return [document.getElementById('nzPickedText').textContent, window.__differ(p, q), window.__differ(whole, bare)]; })()""")
        # A ring is as wide as its cell while cells are small: five rings about 13 px cells are some 550 pixels, about the cells of the whole chart some 280.
        check('Show on chart with five nuclides found says what they are and draws the chart about them: all five ringed, in cells larger than the whole chart’s and still small enough for rings',
              zoom, lambda z: z[0] == 'Picked out: 5 nuclides with γ rays within 1 keV of 609.3 and 351.9 keV.' and 420 < z[1] < 1200 and z[1] > 1.5 * z[2] > 0)
        check('... where the chain’s settings are again', await page.ev("document.getElementById('nzChainOpts').getClientRects().length > 0"), True)

        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesLife', 'any')
        await page.retype('#nzLinesE', '661.7')
        v = await found(page, '96 nuclides have a γ ray within 1 keV of 661.7 keV.')
        await page.click('[data-on-click="nz:linesAll"]')
        ids = await page.js("[...new Set([...document.querySelectorAll('#nzLinesTable tbody .nz-lines-nuc a')].map((a) => +a.dataset.z * 1000 + +a.dataset.a))]")
        await page.click('#nzFoundOnChart')
        await page.need("ENSDFPage.state.view", 'the chart', 'chart')
        s = await page.js("({ view: ENSDFPage.state.view, box: !document.getElementById('nzPicked').hidden, text: document.getElementById('nzPickedText').textContent, n: ENSDFPage.state.pick.ids.size, same: %s.every((id) => ENSDFPage.state.pick.ids.has(id)) })" % json.dumps(ids))
        check('Show on chart goes to the chart of nuclides with a box that says what is picked out: 94 cells for the 96 found, an isomer being in its nuclide’s cell',
              (s, len(ids)), ({'view': 'chart', 'box': True, 'text': 'Picked out: 94 nuclides with a γ ray within 1 keV of 661.7 keV, an isomer counted with its nuclide.', 'n': 94, 'same': True}, 94))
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
        await page.need("document.getElementById('nzPicked').hidden", 'the box gone')
        got = await page.js("window.__cells([[55, 137], [28, 60], [27, 60]])")
        check('"Show all" in the box lets them go: every nuclide is in full again',
              (await page.ev("ENSDFPage.state.pick"), near(got[0], base[0]), near(got[1], base[2]), near(got[2], base[3])), (None, True, True, True))
        check('marked: no error reached the console', page.errors, [])


async def part_kept():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'a')
        await page.retype('#nzLinesE', '5485.6')
        await page.retype('#nzLinesTol', '2.5')
        await page.choose('#nzLinesMinI', '1')
        await page.choose('#nzLinesLife', '10y')
        KEPT = '1 nuclide has an α particle within 2.5 keV of 5485.6 keV. Asked for: an intensity of at least 1 % of decays, and a half-life of at least 10 y.'
        await found(page, KEPT)
        await page.click('#nzLinesTable .nz-th[data-by="name"]')
        await page.need("/view=lines/.test(location.hash)", 'the view in the address')
        address = await page.ev('location.hash')
        await page.reload()
        v = await found(page, KEPT)
        check('kept: a reload keeps the view and all of what was asked: radiation, energies, ±, intensity, half-life and the order',
              (v['view'], v['pane'], v['kind'], v['field'], v['tol'], v['minI'], v['life'], v['sort'], v['keys']), ('lines', True, 'a', '5485.6', '2.5', '1', '10y', [['Nuclide', 'ascending']], ['241Am']))
        check('... and says it in the summary', v['sum'], KEPT)
        link = await page.js("""(async () => { let got = ''; navigator.clipboard.writeText = (t) => { got = t; return Promise.resolve(); }; document.querySelector('[data-on-click="nz:copyLink"]').click(); await window.__frames(4); return got; })()""")
        check('... Copy link has it in the address, so that whoever opens it finds the same', (link.split('#')[1].split(';')[0], all(w in link for w in ('view=lines', 'kind=a', 'e=5485.6', 'tol=2.5', 'least=1', 'living=10y'))), ('60Co', True))
    async with tab() as page:
        await page.goto(link)
        v = await found(page, KEPT)
        check('... in another browser it gives the same list', (v['sum'], v['keys'], v['tol']), (KEPT, ['241Am'], '2.5'))
        check('... of which nothing is kept there', await page.js("(() => { const s = JSON.parse(localStorage.getItem('kvot-ensdf-v1') || '{}'); return (s.lines || {}).text || ''; })()"), '')

        # The (i).
        info = await page.js("KvotInfo.audit()")
        check('the page’s (i) are the site’s: a topic for each, their buttons in place, nothing dangling', (info['topics'], info['slots'], info['buttons'], info['noTopic'], info['brokenMore'], info['inSummary']), (info['topics'],) * 3 + ([], [], []))
        place = await page.js("""(() => { const b = [...document.querySelectorAll('#nzLinesBar .info-btn')].filter((e) => e.getClientRects().length); const r = b[0].getBoundingClientRect();
          const others = [...document.querySelectorAll('#nzLinesBar select, #nzLinesBar input, #nzLinesBar button:not(.info-btn)')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().right);
          return [b.length, r.left >= Math.max(...others)]; })()""")
        check('... one on the bar, at its right-hand end', place, [1, True])
        await page.click('#nzLinesBar [data-info-key="lines"] .info-btn')
        await page.need("!!document.getElementById('kvot-info-panel')", 'the info panel')
        p = await page.js("""(() => { const p = document.getElementById('kvot-info-panel');
          return { title: p.querySelector('.info-panel-title').textContent, heads: [...p.querySelectorAll('h3')].map((h) => h.textContent), more: p.querySelector('.info-panel-more').textContent,
            expanded: document.querySelector('#nzLinesBar [data-info-key="lines"] .info-btn').getAttribute('aria-expanded') }; })()""")
        await page.until("Math.abs(document.getElementById('kvot-info-panel').getBoundingClientRect().right - innerWidth) < 2", tries=60, pause=.05)
        check('a press opens the panel at the right-hand edge: what the view is for, and a part for each thing to set',
              (p, await page.ev("Math.abs(document.getElementById('kvot-info-panel').getBoundingClientRect().right - innerWidth) < 2")),
              ({'title': 'Nuclides by the energy of a line', 'heads': ['Energies', 'Intensity', 'Half-life', 'Not listed', 'Show on chart, and Save'], 'more': 'Read more in Help: Finding nuclides →', 'expanded': 'true'}, True))
        await page.click('#kvot-info-panel .info-panel-more')
        await page.need("ENSDFPage.state.tab", 'the Help', 'help')
        await page.until("(() => { const r = document.getElementById('nzHelpLines').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()", tries=60, pause=.05)
        s = await page.js("""(() => { const h = document.getElementById('nzHelpLines'), r = h.getBoundingClientRect(), pane = h.closest('.nz-pane');
          return { panel: !!document.getElementById('kvot-info-panel'), seen: r.top >= 0 && r.bottom <= innerHeight && !pane.hidden, text: h.textContent.trim(), view: ENSDFPage.state.view }; })()""")
        check('"Read more" closes it and opens the Help at the part on this view, which stays beside it', s, {'panel': False, 'seen': True, 'text': 'Finding nuclides', 'view': 'lines'})

        # An example pressed.
        await page.choose('#nzLinesKind', 'g')
        await page.retype('#nzLinesE', '')
        await page.need("!document.getElementById('nzLinesEmpty').hidden && document.querySelector('#nzLinesEmpty h2').textContent === 'Which nuclide has a line here?'", 'the examples')
        await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
        await page.need("document.querySelectorAll('#nzLinesTable tbody').length > 0", 'its answer')
        v = await page.js(LINES)
        check('an example pressed fills the field and what it needs set (the radium lines: γ rays, a year), and answers', (v['field'], v['kind'], v['life'], v['first'][0][0][:5]), ('609.3 351.9', 'g', '1y', '226Ra'))
        check('kept: no error reached the console', page.errors, [])


async def part_gathered():
    ONE = '96 nuclides have a γ ray within 1 keV of 661.7 keV.'
    # A release whose file of lines does not come: gathered from its per-mass files, as an opened database's are.
    async with tab() as page:
        await page.call('Network.setBlockedURLs', {'urls': ['*/lines.js', '*/a/180.js']})
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.click('#nzLinesE')
        await page.type('661.7')
        await page.until("/could not be read/.test(document.getElementById('nzLinesSum').textContent)", tries=600, pause=.05)
        v = await page.js(LINES)
        ways = await page.js("[...document.querySelectorAll('#nzLinesSum button')].map((b) => [b.textContent, b.dataset.onClick])")
        check('gathered: a file of lines that does not arrive is said, with a way to try again, and one round it: the files it was taken from',
              (v['sum'], ways, v['groups'], v['save'], v['empty']),
              ('The lines of ENSDF 2026-12-07 could not be read: its list of lines did not arrive. Try again, or read the 297 files they are taken from, which takes longer', [['Try again', 'nz:linesAgain'], ['read the 297 files they are taken from', 'nz:linesGather']], 0, False, False))
        # Everything the summary line says on the way, however briefly.
        await page.ev("""window.__said = []; new MutationObserver(() => window.__said.push(document.getElementById('nzLinesSum').textContent))
          .observe(document.getElementById('nzLinesSum'), { childList: true, characterData: true, subtree: true }); 1""")
        page.asked.clear()
        await page.click('#nzLinesSum [data-on-click="nz:linesGather"]')
        await page.until("/mass number 180/.test(document.getElementById('nzLinesSum').textContent)", tries=1200, pause=.05)
        v = await page.js(LINES)
        said = await page.js("window.__said")
        check('... while those are read, how far it has come is said', any(t.startswith('Reading the lines of ENSDF 2026-12-07: ') and t.endswith(' of 297 mass numbers…') for t in said), True)
        check('... a file among them that does not arrive is asked for six times, and then there is no list that is short of its lines: the view says which, with a way to try again',
              (v['sum'], v['groups'], v['save'], v['empty'], sum(1 for u in page.asked if u.split('?')[0].endswith('/a/180.js'))),
              ('The lines of ENSDF 2026-12-07 could not be read: the file of mass number 180 did not arrive. Try again', 0, False, False, 6))
        await page.call('Network.setBlockedURLs', {'urls': ['*/lines.js']})
        await page.click('#nzLinesSum [data-on-click="nz:linesAgain"]')
        await page.until("/could not be read: its list/.test(document.getElementById('nzLinesSum').textContent)", tries=600, pause=.05)
        await page.click('#nzLinesSum [data-on-click="nz:linesGather"]')
        v = await found(page, ONE, tries=1200)
        check('... and read once more they give the same answer as the file of lines', (v['sum'], v['first'][0], v['first'][1], v['groups']),
              (ONE, ['137mBa|2.55 min|IT|661.657|−0.04|89.9'], ['137Cs|30.1 y|β−|661.657|−0.04|85.1'], 60))
        check('... with nothing on the console but the files that are not there', [e for e in page.errors if 'lines.js' not in e and 'a/180.js' not in e and 'mass number 180' not in e and 'list of lines' not in e], [])

    # A database that was opened, and what a change of database does to what was found.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.click('#nzLinesE')
        await page.type('661.7')
        await found(page, ONE)
        await page.click('#nzFoundOnChart')
        await page.need("!document.getElementById('nzPicked').hidden", 'what is picked out')
        await page.click('#nzViews [data-view="lines"]')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64())
        await page.need("ENSDFPage.state.source.kind !== 'builtin'", 'the database opened')
        label = await page.ev("ENSDFPage.state.source.label")
        NONE = f'No nuclide has a γ ray within 1 keV of 661.7 keV. {label} lists γ rays of decay data sets that give absolute intensities.'
        v = await found(page, NONE)
        check('a database that is opened is looked through in place of the release: its own lines, of which the three-nucleon file has none', (v['view'], v['sum']), ('lines', NONE))
        check('... and what was picked out on the chart of the other database is let go', (await page.ev("document.getElementById('nzPicked').hidden"), await page.ev("ENSDFPage.state.pick")), (True, None))
        await page.click('#nzSearch')
        await page.type('h')
        rows = await page.js("[...document.querySelectorAll('#nzSuggest li .nz-sug-name')].map((e) => e.textContent)")
        check('the search offers what the database on show has (h: 3H, then 3He)', rows, ['3H', '3He'])
        await page.key('Escape')
        await page.choose('#nzDb', 'b:261207')
        await page.need("ENSDFPage.state.source.kind", 'the release again', 'builtin')
        v = await found(page, ONE)
        check('back to the release, the view answers from its lines again', v['sum'], ONE)
        check('gathered, opened database: no error reached the console', page.errors, [])


# ---------------------------------------------------------- lives, diffs, others
LIST = """(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], seen = (e) => !!e && e.getClientRects().length > 0, bad = q('#nzFindBad');
  return { view: ENSDFPage.state.view, finder: ENSDFPage.state.finder, kind: q('#nzLinesKind').value, sum: q('#nzLinesSum').textContent, rows: all('#nzLinesTable tbody tr').length,
    first: all('#nzLinesTable tbody tr').slice(0, 5).map((tr) => [...tr.cells].map((c) => c.textContent.trim()).join('|')), names: all('#nzLinesTable tbody tr').map((tr) => tr.cells[0].textContent.trim()),
    heads: all('#nzLinesTable thead th').map((th) => th.textContent), sort: all('#nzLinesTable th[aria-sort]').map((th) => [th.textContent, th.getAttribute('aria-sort')]),
    more: (q('[data-on-click="nz:listAll"]') || { textContent: null }).textContent, save: seen(q('[data-save="found"] .nz-pop-btn')), empty: !q('#nzLinesEmpty').hidden,
    notes: all('#nzLinesNote li').map((li) => li.textContent), shown: [...new Set(all('.nz-linesview [data-find]').filter((e) => seen(e) || [...e.children].some(seen)).map((e) => e.dataset.find))],
    marked: all('.nz-linesview [aria-invalid]').map((e) => e.id), bad: bad.hidden ? '' : bad.textContent }; })()"""
ROWS = "(want) => ENSDFPage.state.source.summary.nuclides.filter((x) => !/OBSERVED/.test(x.aq || '')).flatMap((x) => x.s).filter(want).length"   # states counted from the data themselves


async def listed(page, has, tries=400):
    """The list whose line of summary has these words in it, once it has come."""
    await page.until('document.getElementById("nzLinesSum").textContent.includes(%s)' % json.dumps(has), tries=tries, pause=.05)
    return await page.js(LIST)


async def part_lives():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'lives')
        v = await listed(page, 'half-life of 1 y or more')
        own = await page.js(f"({ROWS})((s) => !s.st && s.ts >= 31556926)")
        check('lives: with half-lives chosen in the first menu the bar has their fields and not those of the lines, and the list answers at once: a year or more, any decay',
              (v['finder'], v['shown'], v['sum'], v['rows'], v['save'], v['empty']), ('lives', ['lives'], f'{own} nuclides and isomers with a half-life of 1 y or more.', own, True, False))
        check('... the longest lived first, each with its decay, its energy per decay and its specific activity', (v['heads'], v['sort'], v['first'][0], [r for r in v['first'] if r.startswith('136Xe')]),
              (['Nuclide', 'T½', 'Decay', 'MeV per decay', 'Bq/g'], [['T½', 'descending']], '128Te|7.7×1024 y 4|2β− 100 %||1.34×10−11', ['136Xe|2.165×1021 y 61|2β− 100 %||4.49×10−8']))

        # Times typed.
        await page.retype('#nzLivesFrom', '30 d')
        await page.retype('#nzLivesTo', '1 y')
        v = await listed(page, 'between 30 d and 1 y')
        own = await page.js(f"({ROWS})((s) => !s.st && s.ts >= 30 * 86400 && s.ts <= 31556926)")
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
        await page.retype('#nzLivesFrom', '30 d')
        await listed(page, 'half-life of 30 d or more')
        await page.type('ogs')
        await asyncio.sleep(0.5)
        v = await page.js(LIST)
        check('text that is no half-life is not marked while it is typed, and the list stays under it', (v['marked'], v['bad'], v['sum'].endswith('of 30 d or more.'), v['rows'] > 0, v['save']), ([], '', True, True, True))
        # Typed faster than the page looks anything up: "20 d" is there for no time at all.
        await page.ev("""(() => { const f = document.getElementById('nzLivesFrom'); for (const t of ['20 d', '20 do', '30 dogs']) { f.value = t; f.dispatchEvent(new Event('input', { bubbles: true })); } })()""")
        await asyncio.sleep(0.5)
        v = await page.js(LIST)
        check('... nor what it was for a moment looked up', (v['marked'], v['bad'], v['sum'].endswith('of 30 d or more.')), ([], '', True))
        await page.key('Tab')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=100, pause=.05)
        v = await page.js(LIST)
        check('... and is said once the field is left, by what was typed, with nothing listed in its place',
              (v['bad'], v['marked'], v['sum'], v['rows'], v['save'], await page.ev("document.getElementById('nzLivesFrom').value")),
              ('Not read as a half-life: 30 dogs. Write a number and its unit: 30 d, 5.3 h, 2.1 My.', ['nzLivesFrom'], '', 0, False, '30 dogs'))
        await page.retype('#nzLivesFrom', '1 y')
        await listed(page, 'half-life of 1 y or more')
        await page.retype('#nzLivesElements', 'cs barium 57-58 Xx')
        await page.key('Tab')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=100, pause=.05)
        v = await page.js(LIST)
        check('an element that is none is said too', (v['bad'], v['marked']), ('Not read as an element: Xx. Write symbols, names or atomic numbers: Cs Ba, 57-71.', ['nzLivesElements']))
        await page.retype('#nzLivesElements', 'cs barium 57-58')
        v = await listed(page, 'of Cs, Ba, La and Ce')
        check('... symbols, names and a stretch of atomic numbers are read', (v['sum'][v['sum'].index('nuclides'):], v['marked'], v['bad'], {n.lstrip('0123456789m') for n in v['names']}),
              ('nuclides and isomers of Cs, Ba, La and Ce with a half-life of 1 y or more.', [], '', {'Cs', 'Ba', 'La', 'Ce'}))
        plain = [n for n in v['notes'] if n.startswith('MeV per decay')]

        # An energy that is not all known.
        await page.retype('#nzLivesElements', 'I Te')
        await page.retype('#nzLivesFrom', '50 min')
        await page.retype('#nzLivesTo', '1 h')
        v = await listed(page, 'between 50 min and 1 h')
        s = Sheet((await page.save('found', 'csv'))['text'])
        note = [n for n in v['notes'] if n.startswith('MeV per decay')][0]
        check('an energy per decay that is not all known has ≥ before it (120mI, 133mTe), which the line under the list explains where there is one, and a column of its own in the file',
              ([r.split('|')[0::3] for r in v['first']], '“≥” marks one that is not all known' in note, '≥' in plain[0], list(zip(s.column('nuclide'), s.column('some of that energy is not known or not counted')))),
              ([['133mTe', '≥ 1.68'], ['120mI', '≥ 2.47'], ['134I', '3.18']], True, False, [('133mTe', 'yes'), ('120mI', 'yes'), ('134I', '')]))
        await page.retype('#nzLivesTo', '')
        await page.retype('#nzLivesFrom', '1 y')
        # A way of decay.
        await page.retype('#nzLivesElements', '')
        await page.choose('#nzLivesDecay', 'stable')
        v = await listed(page, 'stable')
        own = await page.js(f"({ROWS})((s) => s.st)")
        check('the stable ones, which no half-life typed as the least leaves out', (v['sum'], await page.ev("document.getElementById('nzLivesFrom').value")), (f'{own} stable nuclides and isomers.', '1 y'))
        await page.retype('#nzLivesFrom', '')
        await page.choose('#nzLivesDecay', 'sf')
        await page.choose('#nzLivesShare', '1')
        v = await listed(page, 'spontaneous fission in at least 1 %')
        check('a decay with the least share of it: 248Cm (8.39 %), 252Cf (3.102 %) and 254Cf (99.69 %) by spontaneous fission, 240Pu not, with a column for the share; their energy leaves out that of fission, and says so',
              ([r for r in v['first'] if r[:5] in ('248Cm', '252Cf', '254Cf')], '240Pu' in v['names'], v['heads'][3], any('leaves out the energy of fission' in n for n in v['notes'])),
              (['248Cm|3.48×105 y 6|α 91.61 %, SF 8.39 %|8.39|≥ 4.73|1.53×108', '252Cf|2.647 y 3|α 96.898 %, SF 3.102 %|3.1|≥ 5.99|1.98×1013', '254Cf|60.5 d 2|SF 99.69 %, α 0.31 %|99.7|≥ 0.0184|3.14×1014'], False, 'Share (%)', True))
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
        f = await page.save('found', 'csv')
        sh = Sheet(f['text'])
        cf = dict(zip(sh.head, next(r for r in sh.rows if r[0] == '252Cf')))
        check('CSV saves the list in the order it is shown, what was asked for first, with a row a state and the half-life in seconds too',
              (f['name'], f['bom'], sh.title, sh.about['Database'], sh.about['Listed'], sh.column('nuclide') == s['names'], [cf[k] for k in ('Z', 'A', 'level (keV)', 'half-life', 'uncertainty', 'half-life (s)', 'decays (%)', 'spontaneous fission, share of the decays (%)')]),
              ('ensdf-half-lives-sf.csv', True, 'Nuclides by half-life and decay', 'ENSDF 2026-12-07', f"{s['rows']} nuclides and isomers with spontaneous fission in at least 1 % of their decays", True, ['98', '252', '0.0', '2.647 Y', '3', '83531200', 'α 96.898 %; SF 3.102 %', '3.102']))
        n = s['rows']
        await page.click('#nzFoundOnChart')
        await page.need("ENSDFPage.state.view", 'the chart', 'chart')
        s = await page.js("[ENSDFPage.state.pick.ids.size, document.getElementById('nzPickedText').textContent, ENSDFPage.state.pick.ids.has(98252)]")
        check('Show on chart picks the nuclides listed out on the chart, an isomer by its nuclide, and says what they are', (s[0] <= n, s[1], s[2]),
              (True, f'Picked out: {n} nuclides and isomers with spontaneous fission in at least 1 % of their decays, an isomer shown by its nuclide.', True))
        await page.click('#nzPicked [data-on-click="nz:pickClear"]')
        await page.click('#nzViews [data-view="lines"]')
        nth = (await listed(page, 'spontaneous fission'))['names'].index('252Cf')
        await page.click('#nzLinesTable tbody .nz-nuc', nth)
        s = await page.js("[window.__key(ENSDFPage.state.sel), ENSDFPage.state.tab, ENSDFPage.state.view, ENSDFPage.state.pick]")
        check('a nuclide of the list opens on its Nuclide tab, and the list stays', s, ['98,252,0', 'nuclide', 'lines', None])

        # Kept, and explained.
        await page.choose('#nzLivesStates', 'isomers')
        await page.retype('#nzLivesTo', '1 d')
        v = await listed(page, '1 d or less')
        await page.reload()
        w = await listed(page, '1 d or less')
        f = await page.js("['nzLivesFrom', 'nzLivesTo', 'nzLivesDecay', 'nzLivesElements', 'nzLivesStates', 'nzLivesShare'].map((id) => document.getElementById(id).value)")
        check('a reload keeps the view, which of its ways is on show, every setting and the order', (w['view'], w['finder'], f, w['sum'] == v['sum'], w['sort'], w['names'] == v['names']),
              ('lines', 'lives', ['', '1 d', 'sf', '', 'isomers', '1'], True, [['Share (%)', 'ascending']], True))
        await page.click('#nzLinesBar [data-info-key="lives"] .info-btn')
        await page.need("!!document.getElementById('kvot-info-panel')", 'its (i)')
        p = await page.js("[document.querySelector('#kvot-info-panel .info-panel-title').textContent, [...document.querySelectorAll('#kvot-info-panel h3')].map((h) => h.textContent)]")
        check('its (i) says what each setting does', p, lambda p: p[0] == 'Nuclides by half-life and decay' and p[1][:4] == ['Half-life', 'Decay', 'Elements', 'The columns'])
        await page.key('Escape')
        # A half-life typed just before the way is changed: its list is not drawn over the other's.
        await page.ev("(() => { const t = document.getElementById('nzLivesTo'); t.value = '2 d'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        await page.choose('#nzLinesKind', 'g')
        await asyncio.sleep(0.5)
        v = await page.js(LINES)
        check('the first menu goes back to the lines, whose fields are there again, and a half-life typed just before draws nothing over them', (v['view'], v['empty'], v['groups'], (await page.js(LIST))['shown']), ('lines', True, 0, ['lines']))
        check('lives: no error reached the console', page.errors, [])


async def part_diffs():
    async with tab() as page:
        await page.call('Network.setBlockedURLs', {'urls': ['*rndecaydata.js*']})
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'diffs')
        v = await listed(page, 'could not be read')
        check('diffs: a file of ICRP 107 that does not arrive is said, with a way to try again', (v['sum'], v['rows'], v['shown']), ('ICRP Publication 107 could not be read: its file did not arrive. Try again', 0, ['diffs']))
        await page.call('Network.setBlockedURLs', {'urls': []})
        await page.click('#nzLinesSum [data-on-click="nz:listAgain"]')
        v = await listed(page, 'differ from ICRP')
        facts = {r.split('|')[0]: r.split('|')[1:] for r in v['first']}
        check('... and then the half-lives that are 5 % or more from those of the publication are listed, the furthest apart first',
              (v['sum'], v['rows'], v['heads'], v['sort']), ('38 of 1,252 half-lives differ from ICRP Publication 107 by 5 % or more.', 38, ['Nuclide', 'T½ here', 'T½ in ICRP 107', 'Difference'], [['Difference', 'descending']]))
        check('... each beside the publication’s, in the same unit: 60Fe 2.62 against 1.5 million years, 97Tc 4.21 against 2.6',
              (facts['60Fe'], facts['97Tc'], facts['123Te'][2]), (['2.62×106 y 4', '1.5×106 y', '+74.7 %'], ['4.21×106 y 16', '2.6×106 y', '+61.9 %'], '> +15,200 %'))
        check('... and what is stable in only one of the two, and where the two have the ground state and the isomer the other way round, is under the list',
              [any(n.startswith('Stable in ICRP Publication 107, and here with a half-life') and '209Bi' in n for n in v['notes']), any(n.startswith('The ground state here is an isomer in ICRP Publication 107') and '84Y' in n for n in v['notes'])], [True, True])
        f = await page.save('found', 'csv')
        sh = Sheet(f['text'])
        check('... saved as CSV with both half-lives in seconds and the publication’s own name for the state', (f['name'], f['bom'], sh.about['Compared with'], sh.head, [r for r in sh.rows if r[0] == '60Fe']),
              ('ensdf-half-life-differences.csv', True, 'ICRP Publication 107', ['nuclide', 'Z', 'A', 'half-life', 'uncertainty', 'half-life (s)', 'name in ICRP 107', 'half-life in ICRP 107', 'half-life in ICRP 107 (s)', 'difference (%)'],
               [['60Fe', '26', '60', '2.62E+6 Y', '4', '82679100000000', 'Fe-60', '1.5 My', '47335400000000', '74.667']]))
        await page.retype('#nzDiffsLeast', '60,5')
        v = await listed(page, '60.5 % or more')
        check('the least difference typed, with a comma', (v['sum'], v['names'], await page.ev("document.getElementById('nzDiffsLeast').value")), ('4 of 1,252 half-lives differ from ICRP Publication 107 by 60.5 % or more.', ['123Te', '50V', '60Fe', '97Tc'], '60,5'))
        await page.retype('#nzDiffsLeast', 'much')
        await page.key('Tab')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=100, pause=.05)
        v = await page.js(LIST)
        check('... and what is no number is marked, why is said, and it changes nothing', (v['marked'], v['bad'], await page.js("[document.getElementById('nzDiffsLeast').value, ENSDFPage.state.diffs.least]")), (['nzDiffsLeast'], 'The least difference is a number of per cent.', ['much', 60.5]))
        await page.retype('#nzDiffsLeast', '5')
        await page.choose('#nzDiffsLife', '1y')
        await page.choose('#nzDiffsWhat', 'energy')
        v = await listed(page, 'energies per decay')
        check('the energy per decay is compared the same way, for nuclides that live a year or more, with which radiation it is mostly in',
              (v['sum'].endswith('energies per decay of nuclides with a half-life of 1 y or more differ from ICRP Publication 107 by 5 % or more.'), v['heads'], [r for r in v['first'] if r.startswith('228Ra')]),
              (True, ['Nuclide', 'T½', 'MeV here', 'MeV in ICRP 107', 'Difference', 'Mostly in'], ['228Ra|5.75 y 3|0.0245|0.0163|+50.8 %|photons']))
        await page.choose('#nzDiffsWhat', 'only')
        ONLY = '9 nuclides and isomers of ENSDF 2026-12-07 with a half-life of 1 y or more are not in ICRP Publication 107. Every nuclide and isomer of ICRP Publication 107 with a half-life of 1 y or more is in ENSDF 2026-12-07.'
        v = await listed(page, 'not in ICRP')
        check('nuclides that only one of the two has: nine that live a year or more, all double beta emitters or as good as stable, and none the other way; the per cent has no say and is gone',
              (v['sum'], v['rows'], await page.ev("document.getElementById('nzDiffsLeastField').getClientRects().length")), (ONLY, 9, 0))
        await page.reload()
        w = await listed(page, 'not in ICRP')
        check('a reload keeps all of it', (w['finder'], w['sum'], await page.js("['nzDiffsWith', 'nzDiffsWhat', 'nzDiffsLeast', 'nzDiffsLife'].map((id) => document.getElementById(id).value)")), ('diffs', ONLY, ['icrp', 'only', '5', '1y']))
        check('diffs: nothing on the console but the file that was held back', [e for e in page.errors if 'did not arrive' not in e and 'rndecaydata.js' not in e], [])


async def part_others():
    """Against other databases: the release and one that was opened, each way round, and two that were opened."""
    pick_with = lambda label: "(() => { const s = document.getElementById('nzDiffsWith'); s.value = [...s.options].find((o) => o.textContent === %s).value; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()" % json.dumps(label)
    async with tab() as page:
        await page.goto(BASE + '#H-3')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64([(' 12.32 Y   2 ', ' 10.00 Y   2 ')]))
        await page.need("ENSDFPage.state.source.kind !== 'builtin'", 'the first opened')
        here = await page.ev("ENSDFPage.state.source.label")
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'diffs')
        await listed(page, 'ICRP')
        menu = await page.js("[...document.getElementById('nzDiffsWith').options].map((o) => o.textContent)")
        check('others: a database that was opened is compared with the publication or the site’s release, and is not offered itself', (menu, here in menu), (['ICRP Publication 107', 'ENSDF 2026-12-07', 'ENSDF 2026-09-01'], False))
        await page.ev(pick_with('ENSDF 2026-12-07'))
        v = await listed(page, 'from ENSDF 2026-12-07')
        check('... 3H, given 10 years in the file opened, is 18.8 % under the 12.32 of the release', (v['sum'], v['first']),
              ('1 of 1 half-life differs from ENSDF 2026-12-07 by 5 % or more.', ['3H|10.00 y 2|12.32 y 2|−18.8 %']))
        await open_zip(page, 'ensdf_980101.zip', fixture_zip_b64([(' 12.32 Y   2 ', ' 20.00 Y   2 ')]))
        await page.need("ENSDFPage.state.source.label !== %s && ENSDFPage.state.source.kind !== 'builtin'" % json.dumps(here), 'the second opened')
        now = await page.ev("ENSDFPage.state.source.label")
        await page.need("[...document.getElementById('nzDiffsWith').options].some((o) => o.textContent === %s)" % json.dumps(here), 'the first in the menu')
        await page.ev(pick_with(here))
        v = await listed(page, f'from {here}')
        check('two databases that were opened are compared with each other, the one not on show read from where it is kept', (v['sum'], v['first'], here != now),
              (f'1 of 1 half-life differs from {here} by 5 % or more.', ['3H|20.00 y 2|10.00 y 2|+100 %'], True))
        await page.pick('H-3')
        await page.click('#nzTabs [data-tab="levels"]')
        await page.need("!!document.querySelector('#nzPaneLevels table tbody tr')", 'its levels')
        check('... and the one on show keeps its own details: its levels have 3H at 20 years', '20.00' in await page.ev("document.querySelector('#nzPaneLevels table tbody tr').textContent"), True)

        # The first of them changed, and opened again under the name and with the size it had. The comparison reads it by a worker that answers when it is told to.
        await page.ev("(() => { const W = window.Worker; window.Worker = function (url) { if (!window.__hold) return new W(url); window.__w = this; this.postMessage = this.terminate = () => {}; }; return 1; })()")
        tell = lambda what: page.ev('window.__w.onmessage({ data: %s }); 1' % json.dumps(what))
        size = lambda z: (len(z), z.count('='))
        was = size(fixture_zip_b64([(' 12.32 Y   2 ', ' 10.00 Y   2 ')]))
        changed = next(z for z in (fixture_zip_b64([(' 12.32 Y   2 ', f' {y}.00 Y   2 ')]) for y in range(25, 100)) if size(z) == was)
        shown = await page.ev("ENSDFPage.state.source.key")
        await page.click('#nzViews [data-view="chart"]')
        await open_zip(page, 'ensdf_990101.zip', changed)
        await page.need("ENSDFPage.state.source.label", 'the first again', here)
        years = await page.ev("ENSDFPage.state.idx.get(1, 3).s[0].t")
        await page.choose('#nzDb', shown)
        await page.need("ENSDFPage.state.source.key", 'the second again', shown)
        await page.ev("window.__hold = true; 1")
        await page.click('#nzViews [data-view="lines"]')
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
        check('others: no error reached the console but the one made for it', [e for e in page.errors if 'cut short' not in e], [])


# ---------------------------------------------------------------------- peaks
SPECTRUM = """(() => { const all = (s) => [...document.querySelectorAll(s)], bad = document.getElementById('nzFindBad'), table = (n) => { const t = all('#nzLinesTable table')[n]; return t ? [...t.rows].slice(1).map((r) => [...r.cells].map((c) => c.textContent.trim())) : []; };
  return { said: document.getElementById('nzPeaksSay').textContent, sum: document.getElementById('nzLinesSum').textContent, nuclides: table(0), peaks: table(1), captions: all('#nzLinesTable caption').map((c) => c.textContent),
    empty: !document.getElementById('nzLinesEmpty').hidden, marked: all('.nz-linesview [aria-invalid]').map((e) => e.id), bad: bad.hidden ? '' : bad.textContent, notes: all('#nzLinesNote li').map((l) => l.textContent),
    chart: !document.getElementById('nzFoundOnChart').hidden }; })()"""
CHECK = ' It is a suggestion to check, not an identification. Put %s in my list'


async def explained(page, has):
    await page.until('document.getElementById("nzLinesSum").textContent.includes(%s)' % json.dumps(has), tries=400, pause=.05)
    return await page.js(SPECTRUM)


async def pasted(page, selector, text):
    """A text put into a field as a paste does it."""
    await page.click(selector)
    await page.ev('document.querySelector(%s).select(); 1' % json.dumps(selector))
    await page.call('Input.insertText', {'text': text})


async def part_peaks():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'peaks')
        await page.need("!document.getElementById('nzLinesEmpty').hidden", 'the way, with nothing asked')
        v = await page.js(SPECTRUM)
        check('peaks: a whole spectrum has a field for its peaks, and three examples to press while it is empty',
              (await page.ev("document.getElementById('nzPeaksE').getClientRects().length > 0"), v['empty'], await page.js("[...document.querySelectorAll('#nzLinesEmpty [data-on-click=\"nz:peaksExample\"]')].map((b) => b.textContent)"), v['said'], v['sum'], v['chart']),
              (True, True, ['a calibration source', 'the natural background', 'uranium'], '', '', False))

        await page.click('#nzLinesEmpty [data-on-click="nz:peaksExample"]')
        v = await explained(page, 'explain')
        check('a calibration source, twelve peaks: the nine nuclides in it and no other, with the peaks that each explains',
              (v['said'], v['sum'], sorted((r[0], r[2]) for r in v['nuclides'])),
              ('12 peaks', '9 nuclides together explain all 12 peaks. Looked for among nuclides with a half-life of at least 1 d.' + CHECK % 'them',
               [('109Cd', '88'), ('113Sn', '391.7'), ('137Cs', '661.7'), ('139Ce', '165.9'), ('241Am', '59.5'), ('57Co', '122.1, 136.5'), ('60Co', '1173.2, 1332.5'), ('85Sr', '514'), ('88Y', '898, 1836.1')]))
        check('... and under them the peaks one by one, in the order of their energy, with the line that makes each: what is off by, and its intensity',
              (v['captions'], [r[0] for r in v['peaks']], v['peaks'][7]), (['The nuclides', 'The peaks, one by one'], ['59.5', '88', '122.1', '136.5', '165.9', '391.7', '514', '661.7', '898', '1173.2', '1332.5', '1836.1'], ['661.7', '137Cs', '661.657', '−0.04', '85.1']))
        check('... where another nuclide would do as well it is named (85Kr for the 514 keV of 85Sr)', [r[5] for r in v['nuclides'] if r[0] == '85Sr'], ['85Kr'])

        # The files, the chart and the reader's own list.
        f = await page.save('found', 'csv')
        s = Sheet(f['text'])
        check('Save has the nuclides, with what was asked and that it is a suggestion', (f['name'], s.about['Peaks (keV)'].split()[:3], s.about['Half-life at least'], s.about['Note'], s.head[:3], len(s.rows)),
              ('ensdf-spectrum.csv', ['59.5', '88', '122.1'], '1 d', 'A suggestion to check, not an identification', ['nuclide', 'Z', 'A'], 9))
        head, rows = s.tables['Peaks']
        check('... and after them the peaks one by one', (head[:3], len(rows), [r for r in rows if r[0] == '661.7']), (['peak (keV)', 'nuclide', 'line (keV)'], 12, [['661.7', '137Cs', '661.657', '-0.043', '85.1', '137Cs', '']]))
        await page.click('#nzFoundOnChart')
        await page.need("ENSDFPage.state.view", 'the chart', 'chart')
        check('Show on chart picks the nine out', await page.js("[document.getElementById('nzPickedText').textContent, ENSDFPage.state.pick.ids.size]"), ['Picked out: 9 nuclides that together explain the peaks of a spectrum.', 9])
        await page.click('#nzPicked [data-on-click="nz:pickClear"]')
        await page.click('#nzViews [data-view="lines"]')
        await explained(page, '9 nuclides')
        await page.click('#nzLinesSum [data-on-click="nz:peaksOwn"]')
        await page.need("ENSDFPage.state.finder", 'the list of one’s own', 'own')
        check('... and a press puts them in the reader’s own list', sorted(await page.js('ENSDFPage.state.own.list')), ['109Cd', '113Sn', '137Cs', '139Ce', '241Am', '57Co', '60Co', '85Sr', '88Y'])
        await page.choose('#nzLinesKind', 'peaks')
        await explained(page, '9 nuclides')

        # The other two examples; then what is left over: peaks made by others, and one that nothing has.
        ways = {}
        for nth in (1, 2):
            await page.retype('#nzPeaksE', '')
            await page.need("!document.getElementById('nzLinesEmpty').hidden", 'the examples again')
            await page.click('#nzLinesEmpty [data-on-click="nz:peaksExample"]', nth)
            v = await explained(page, 'explain all')
            ways[nth] = (sorted(r[0] for r in v['nuclides']), await page.ev("document.getElementById('nzPeaksLife').value"), {r[0]: r[1] for r in v['peaks']})
        check('the natural background, with half-lives of ten years or more: radium with its daughters, thorium with its own, and potassium; and uranium its two isotopes', [ways[1][:2], ways[2][:2]], [(['226Ra', '232Th', '40K'], '10y'), (['235U', '238U'], '1y')])
        check('... with the daughter that gives each line off (609.3 keV: 226Ra via 214Bi)', (ways[1][2]['609.3'], ways[1][2]['2614.5'], ways[2][2]['1001']), ('226Ra via 214Bi', '232Th via 208Tl', '238U via 234mPa'))
        await page.choose('#nzPeaksLife', '10y')
        await pasted(page, '#nzPeaksE', '583.2 860.5 2614.5 511 1592.5 2103.5 911.2')
        await page.until("document.getElementById('nzPeaksSay').textContent", '7 peaks', tries=200, pause=.05)
        v = await explained(page, 'of the 6 peaks')
        by = {r[0]: r[1:] for r in v['peaks']}
        check('... 511 keV is the annihilation of positrons, by which no nuclide is chosen, and which is not counted with the peaks looked for', (by['511'][0].startswith('The annihilation of positrons') or '208Tl' in by['511'][0], v['sum'].split('.')[0]), lambda t: t[0] and t[1].endswith('of the 6 peaks'))
        check('... the escape peaks of 2614.5 keV are told as what they may be', ('one of the two photons' in by['2103.5'][0], 'both of the photons' in by['1592.5'][0]), (True, True))
        check('... and a peak that nothing explains is said to be that, with the nuclides that come nearest and what speaks against them', [t for t in (r[1] for r in v['peaks']) if t.startswith('Not explained.')], lambda t: len(t) >= 2 and all('Nearest:' in x or 'No nuclide asked for has a line there.' in x for x in t))

        # A table of peaks, as an analysis program writes it.
        await page.choose('#nzPeaksLife', '1y')
        await pasted(page, '#nzPeaksE', 'Peak\tCentroid\tFWHM\tArea\n1\t661.66\t1.42\t120345\n2\t1173.24\t1.78\t84210\n3\t1332.49\t1.90\t75120\n')
        await page.until("document.getElementById('nzPeaksSay').textContent.startsWith('3 peaks')", tries=200, pause=.05)
        v = await explained(page, 'all 3 peaks')
        check('a table of peaks pasted whole is read by its column of energies, which is said', (v['said'], sorted(r[0] for r in v['nuclides'])), ('3 peaks, from column 2 of 4', ['137Cs', '60Co']))
        await pasted(page, '#nzPeaksE', '661.7 dog 1173.2 1332.5')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=200, pause=.05)
        v = await page.js(SPECTRUM)
        check('what is no energy is said and the field marked, the rest looked for', (v['bad'], v['marked'], v['said'], sorted(r[0] for r in v['nuclides'])), ('Not read as an energy: dog. Energies are in keV, or have MeV after them, with a blank or a line between.', ['nzPeaksE'], '3 peaks', ['137Cs', '60Co']))
        await pasted(page, '#nzPeaksE', ' '.join(str(100 + 7 * i) for i in range(130)))
        await page.until("document.getElementById('nzPeaksSay').textContent", '100 peaks: the first 100 are taken', tries=200, pause=.05)
        check('of more peaks than can be looked for the first hundred are taken, and that is said', await page.ev("document.getElementById('nzPeaksSay').textContent"), '100 peaks: the first 100 are taken')
        await pasted(page, '#nzPeaksE', '661.7 1173.2 1332.5')
        await page.until("document.getElementById('nzFindBad').hidden", True, tries=200, pause=.05)

        # The range measured, and fields that cannot be read.
        await page.retype('#nzPeaksTo', '1200')
        v = await explained(page, 'peak')
        await page.until("/Outside the range/.test(document.getElementById('nzLinesNote').textContent)", tries=200, pause=.05)
        v = await page.js(SPECTRUM)
        check('a peak outside the range measured is not looked for, and is named', [n for n in v['notes'] if n.startswith('Outside')], ['Outside the range measured, and not looked for: 1332.5 keV.'])
        await page.retype('#nzPeaksTo', '10')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=200, pause=.05)
        v = await page.js(SPECTRUM)
        check('a range that ends below its start is said', (v['bad'], v['marked'], v['nuclides']), ('The highest energy measured lies above the lowest.', ['nzPeaksTo'], []))
        await page.retype('#nzPeaksTo', '3000')
        await page.until("document.getElementById('nzFindBad').hidden", True, tries=200, pause=.05)
        await page.retype('#nzPeaksTol', 'wide')
        await page.key('Tab')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=200, pause=.05)
        v = await page.js(SPECTRUM)
        check('... and a ± that is no number, once its field is left', (v['marked'], v['bad'] != '', await page.ev('ENSDFPage.state.peaks.tol')), (['nzPeaksTol'], True, 1))
        await page.retype('#nzPeaksTol', '1')
        await page.until("document.getElementById('nzFindBad').hidden", True, tries=200, pause=.05)

        # Kept, and explained.
        await explained(page, 'explain all 3 peaks')
        await page.reload()
        v = await explained(page, 'explain all 3 peaks')
        check('a reload keeps the peaks and the settings', (v['said'], await page.js("['nzPeaksE', 'nzPeaksTol', 'nzPeaksTo', 'nzPeaksLife'].map((id) => document.getElementById(id).value)")), ('3 peaks', ['661.7 1173.2 1332.5', '1', '3000', '1y']))
        await page.click('#nzLinesBar [data-info-key="peaks"] .info-btn')
        await page.need("!!document.getElementById('kvot-info-panel')", 'its (i)')
        check('its (i) is about a whole spectrum', await page.ev("document.querySelector('#kvot-info-panel .info-panel-title').textContent"), 'The nuclides behind a whole spectrum')
        await page.key('Escape')
        check('peaks: no error reached the console', page.errors, [])


# ------------------------------------------------------------------------ own
OWN = """(() => { const all = (s) => [...document.querySelectorAll(s)], bad = document.getElementById('nzFindBad'), t = document.querySelector('#nzLinesTable table');
  return { list: ENSDFPage.state.own.list, sum: document.getElementById('nzLinesSum').textContent, heads: t ? [...t.rows[0].cells].map((c) => c.textContent) : [], rows: t ? [...t.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.innerText.trim().replace(/\\s+/g, ' '))) : [],
    field: document.getElementById('nzOwnText').value, marked: all('.nz-linesview [aria-invalid]').map((e) => e.id), bad: bad.hidden ? '' : bad.textContent, notes: all('#nzLinesNote li').map((l) => l.textContent), empty: !document.getElementById('nzLinesEmpty').hidden,
    add: document.getElementById('nzOwnAdd').textContent.trim(), clear: !document.getElementById('nzOwnClear').hidden, undo: document.getElementById('nzUndo').getClientRects().length ? document.getElementById('nzUndo').textContent.trim() : '' }; })()"""


async def owned(page, has):
    await page.until('document.getElementById("nzLinesSum").textContent.includes(%s)' % json.dumps(has), tries=400, pause=.05)
    return await page.js(OWN)


async def part_own():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        v = await page.js(OWN)
        await page.click('#nzOwnAdd')
        await page.until("ENSDFPage.state.own.list.length", 1, tries=100, pause=.05)
        w = await page.js(OWN)
        check('own: the button over the panel puts the nuclide on show in the list, and then says how to take it off', (v['list'], v['add'], w['list'], w['add'] != v['add'], await page.ev("document.getElementById('nzOwnAdd').getAttribute('aria-pressed')")), ([], 'Add to my list', ['60Co'], True, 'true'))
        await page.click('#nzOwnAdd')
        await page.until("ENSDFPage.state.own.list.length", 0, tries=100, pause=.05)
        check('... pressed again it is taken off', (await page.js(OWN))['list'], [])

        await page.click('#nzViews [data-view="lines"]')
        await page.choose('#nzLinesKind', 'own')
        await page.need("!document.getElementById('nzLinesEmpty').hidden", 'the list, empty')
        check('an empty list says how to fill it, with examples to press', await page.js("[document.querySelector('#nzLinesEmpty h2').textContent, document.querySelectorAll('#nzLinesEmpty [data-on-click=\"nz:ownExample\"]').length]"), ['A list of your own', 3])

        # Names typed.
        await page.click('#nzOwnText')
        await page.type('60Co, Cs-137 Ra-226')
        await page.key('Enter')
        v = await owned(page, '3 nuclides')
        check('names typed and Enter: they are in the list, side by side, and the field is empty for the next', (v['list'], v['sum'], v['field'], [r[0] for r in v['rows']], await page.ev('document.activeElement.id')), (['60Co', '137Cs', '226Ra'], '3 nuclides, side by side, with daughters under 1 d.', '', ['1', '2', '3'], 'nzOwnText'))
        check('... with half-life, decay, activity and heat of a gram, energy per decay and the strongest lines', (v['heads'], [r for r in v['rows'] if '60Co' in r[1]][0][2:9]),
              (['No.', 'Nuclide', 'T½', 'Decay', 'Bq/g', 'MeV per decay', 'W/g', 'γ rays, keV (%)', 'α particles, keV (%)', 'Counted with it', 'Literature to'], ['1925.28 d 14', 'β− 100 %', '4.18×1013', '2.6 electrons 0.0969 · photons 2.5', '17.4', '1332.5 (99.98) 1173.2 (99.85) 826.1 (0.0076)', '']))
        await page.type('Cs-137 dog Cs-200 Sr-90 cobalt')
        await page.key('Enter')
        await page.until("ENSDFPage.state.own.list.length", 4, tries=100, pause=.05)
        v = await owned(page, '4 nuclides')
        check('what cannot be read stays in the field and why is said, the rest taken; one that is there already is not put in twice', (v['list'], v['field'], v['marked'], v['bad']),
              (['60Co', '137Cs', '226Ra', '90Sr'], 'dog Cs-200 cobalt', ['nzOwnText'], '“dog” is not the name of a nuclide. “Cs-200” is not in this database. “cobalt” needs its mass number too.'))
        await page.retype('#nzOwnText', '')
        await page.until("document.getElementById('nzFindBad').hidden", True, tries=100, pause=.05)
        check('... and the mark goes with the next key', (await page.js(OWN))['marked'], [])
        await page.type('dog cat Cs-200 K-99 tin')
        await page.key('Enter')
        await page.until("document.getElementById('nzFindBad').hidden", False, tries=100, pause=.05)
        check('... several that cannot be read for the same reason are told together', (await page.js(OWN))['bad'], '“dog” and “cat” are not names of nuclides. “Cs-200” and “K-99” are not in this database. “tin” needs its mass number too.')
        await page.retype('#nzOwnText', '')
        await page.until("document.getElementById('nzFindBad').hidden", True, tries=100, pause=.05)

        # The order.
        await page.click('#nzLinesTable .nz-th[data-by="life"]')
        life = [r[0] for r in (await page.js(OWN))['rows']]
        await page.click('#nzLinesTable .nz-th[data-by="name"]')
        name = [r[0] for r in (await page.js(OWN))['rows']]
        await page.click('#nzLinesTable .nz-th[data-by=""]')
        own = [r[0] for r in (await page.js(OWN))['rows']]
        check('a heading puts it in that column’s order, the longest lived or the lightest first; No. is the order it was put together in', (life, name, own), (['3', '2', '4', '1'], ['1', '4', '2', '3'], ['1', '2', '3', '4']))

        # Daughters counted.
        await page.choose('#nzOwnWith', '1y')
        v = await owned(page, 'with daughters under 1 y')
        row = {r[1].split()[0]: r for r in v['rows']}
        check('with daughters under a year 137Cs has the 661.7 keV of 137mBa, 226Ra that of 214Bi, and what is counted is named', (v['heads'][-2:], '661.66 (85.1)' in row['137Cs'][7], '137mBa' in ' '.join(row['137Cs']), '609.32 (45.44)' in row['226Ra'][7]), (['Counted with it', 'Literature to'], True, True, True))

        # Every line in one table.
        await page.choose('#nzOwnShow', 'g')
        v = await owned(page, 'γ ray')
        check('as γ rays, every line of theirs in one table, once: 226Ra has the 609.321 keV of 214Bi with that name beside it, and 137Cs the 661.657 keV of its own data set', (v['heads'][:5], [r[2:5] for r in v['rows'] if r[0] == '226Ra' and r[2].startswith('609.3')], [r[2:5] for r in v['rows'] if r[0] == '137Cs' and r[2].startswith('661')]),
              (['Nuclide', 'T½', 'E (keV)', 'I (%)', 'Given off by'], [['609.321 7', '45.44', '214Bi']], [['661.657 3', '85.1 2', '']]))
        check('... and a nuclide with none is named under it with why (90Sr)', any(n.startswith('Not in the table:') and '90Sr' in n for n in v['notes']) or '90Sr' in ' '.join(r[0] for r in v['rows']), True)
        await page.choose('#nzOwnMinI', '10')
        v = await owned(page, 'of 10 % or more')
        strong = [r for r in v['rows']]
        await page.click('#nzLinesTable .nz-th[data-by="energy"]')
        w = await page.js(OWN)
        energies = [float(r[2].split()[0]) for r in w['rows']]
        check('Intensity leaves the weaker out, and the heading of the energies puts the table in their order', (len(strong) < 30, energies == sorted(energies), len(energies) == len(strong)), (True, True, True))
        f = await page.save('found', 'csv')
        s = Sheet(f['text'])
        cs = dict(zip(s.head, next(r for r in s.rows if r[0] == '137Cs')))
        check('Save writes the library a program for spectra works from: energies, intensities and half-lives with their uncertainties, and the data set of each', (f['name'], s.about['Nuclides'], s.about['Daughters'], s.about['Intensity at least (% of decays)'], cs),
              ('ensdf-gamma-library.csv', '60Co 137Cs 226Ra 90Sr', 'with daughters under 1 y', '10',
               {'nuclide': '137Cs', 'Z': '55', 'A': '137', 'half-life': '30.08 Y', 'half-life (s)': '949232000', 'uncertainty of the half-life (s)': '2840000', 'gamma energy (keV)': '661.657', 'uncertainty of the energy (keV)': '0.003', 'intensity (% of the nuclide’s decays)': '85.1', 'uncertainty of the intensity (%)': '0.2',
                'the intensity is': '', 'given off by': '137Cs', 'share of the nuclide’s decays through it': '1', 'data set': '137CS B- DECAY'}))
        await page.choose('#nzOwnShow', 'side')
        await owned(page, 'side by side')

        # One taken off, and had back.
        nth = await page.js("[...document.querySelectorAll('#nzLinesTable .nz-x')].findIndex((b) => b.dataset.name === '137Cs')")
        await page.click('#nzLinesTable .nz-x', nth)
        await page.until("ENSDFPage.state.own.list.length", 3, tries=100, pause=.05)
        v = await owned(page, '3 nuclides')
        check('the × beside a name takes it off, with a way to have it back', (v['list'], 'Undo' in v['undo']), (['60Co', '226Ra', '90Sr'], True))
        await page.click('#nzUndo [data-on-click="nz:undo"]')
        await page.until("ENSDFPage.state.own.list.length", 4, tries=100, pause=.05)
        check('... in its place again', (await owned(page, '4 nuclides'))['list'], ['60Co', '137Cs', '226Ra', '90Sr'])

        # Kept, in a link, and in another browser.
        await page.reload()
        v = await owned(page, '4 nuclides')
        check('a reload has the list, how it is shown and with what', (v['list'], await page.js("['nzOwnShow', 'nzOwnWith'].map((id) => document.getElementById(id).value)")), (['60Co', '137Cs', '226Ra', '90Sr'], ['side', '1y']))
        link = await page.js("""(async () => { let got = ''; navigator.clipboard.writeText = (t) => { got = t; return Promise.resolve(); }; document.querySelector('[data-on-click="nz:copyLink"]').click(); await window.__frames(4); return got; })()""")
        await page.click('#nzOwnClear')
        await page.until("ENSDFPage.state.own.list.length", 0, tries=100, pause=.05)
        v = await page.js(OWN)
        check('Clear the list empties it, with a way to have it back', (v['list'], v['empty'], 'Undo' in v['undo']), ([], True, True))
        check('own: no error reached the console', page.errors, [])
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzOwnAdd')
        await page.until("ENSDFPage.state.own.list.length", 1, tries=100, pause=.05)
        await page.goto(link)
        v = await owned(page, '4 nuclides')
        kept = await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list")
        check('Copy link has the list in it: who opens it sees it, is told that it came with a link, and keeps their own', (v['list'], 'It came with a link, and is not kept.' in v['sum'], kept), (['60Co', '137Cs', '226Ra', '90Sr'], True, ['60Co']))
        await page.click('#nzLinesTable .nz-x', await page.js("[...document.querySelectorAll('#nzLinesTable .nz-x')].findIndex((b) => b.dataset.name === '137Cs')"))
        v = await owned(page, '3 nuclides')
        kept = await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list")
        check('... also when they change it: one taken off, it is still the list of the link, and their own is as it was', (v['list'], 'It came with a link, and is not kept.' in v['sum'], kept), (['60Co', '226Ra', '90Sr'], True, ['60Co']))
        await page.click('#nzLinesSum [data-on-click="nz:ownBack"]')
        await page.until("ENSDFPage.state.own.list.length", 1, tries=100, pause=.05)
        check('... which a press shows again', (await page.js(OWN))['list'], ['60Co'])
        await page.click('#nzUndo [data-on-click="nz:undo"]')
        await page.until("document.getElementById('failureBanner').textContent.includes('137Cs')", True)
        v = await page.js(OWN)
        check('Undo of what was taken off the list of the link puts nothing into the reader’s own', (v['list'], await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list")), (['60Co'], ['60Co']))

        # The other way round: taken off one's own, and a link opened before Undo is pressed.
        await page.click('#nzLinesTable .nz-x')
        await page.until("ENSDFPage.state.own.list.length", 0, tries=100, pause=.05)
        await page.ev("location.hash = %s; 1" % json.dumps(link.split('#')[1]))
        await owned(page, '4 nuclides')
        await page.click('#nzUndo [data-on-click="nz:undo"]')
        await page.until("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list.length", 1, tries=100, pause=.05)
        v = await page.js(OWN)
        check('... and what was taken off one’s own is back in it, though a link has its list on show meanwhile', (v['list'], 'It came with a link, and is not kept.' in v['sum'], await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list")),
              (['60Co', '137Cs', '226Ra', '90Sr'], True, ['60Co']))

        # The list of the link made one's own after something was taken off it.
        await page.click('#nzLinesTable .nz-x', await page.js("[...document.querySelectorAll('#nzLinesTable .nz-x')].findIndex((b) => b.dataset.name === '137Cs')"))
        await owned(page, '3 nuclides')
        await page.click('#nzLinesSum [data-on-click="nz:ownKeep"]')
        await page.until("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list.length", 3, tries=100, pause=.05)
        mine = await page.js(OWN)
        await page.click('#nzUndo [data-on-click="nz:undo"]')
        await page.until("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list.length", 4, tries=100, pause=.05)
        v = await page.js(OWN)
        check('Add it to my own list keeps the list of a link, and Undo of what was taken off it before that puts it back there',
              (mine['list'], 'It came with a link' in mine['sum'], v['list'], await page.js("JSON.parse(localStorage.getItem('kvot-ensdf-v1')).own.list")), (['60Co', '226Ra', '90Sr'], False, ['60Co', '137Cs', '226Ra', '90Sr'], ['60Co', '137Cs', '226Ra', '90Sr']))
        check('own, a list in a link: no error reached the console', page.errors, [])
    async with tab() as page:
        # Isomers that share their label with another, what is said to be about so much, and a file that does not come.
        await page.goto(BASE + '#view=lines;find=own')
        await page.retype('#nzOwnText', '124Sn (2325.01), 69Ge(397.96) 105Te')
        await page.key('Enter')
        v = await owned(page, '3 nuclides')
        check('own: an isomer that goes by the energy of its level can be in the list, and is not its ground state', (v['list'], [r[1].replace(' ×', '') for r in v['rows']], v['bad']), (['124Sn(2325.01)', '69Ge(397.96)', '105Te'], ['124Sn (2325.01)', '69Ge (397.96)', '105Te'], ''))
        check('... an intensity that the file has as about so much is shown as that', [r[v['heads'].index('α particles, keV (%)')] for r in v['rows']][2], lambda t: '(≈ 100)' in t)
        await page.click('#nzOwnClear')
        await page.until("ENSDFPage.state.own.list.length", 0, tries=100, pause=.05)
        await page.retype('#nzOwnText', '243Am')
        await page.key('Enter')
        await owned(page, '1 nuclide')
        await page.choose('#nzOwnWith', '1y')
        await page.choose('#nzOwnShow', 'g')
        await page.choose('#nzOwnMinI', '0.1')
        v = await owned(page, 'of 0.1 % or more')
        check('... and so is one of a daughter in the table of all lines, at its share (the 227.83 keV of 239Np with 243Am)', [r[2:5] for r in v['rows'] if r[2].startswith('227.83')], [['227.83 calc.', '≈ 0.51', '239Np']])
        await page.choose('#nzOwnMinI', '1')
        await page.choose('#nzOwnShow', 'side')
        await page.click('#nzOwnClear')
        await page.until("ENSDFPage.state.own.list.length", 0, tries=100, pause=.05)
        await page.retype('#nzOwnText', '124Sn(2325.01) 69Ge(397.96) 105Te')
        await page.key('Enter')
        await owned(page, '3 nuclides')
        await page.block('*/a/137.js*')
        await page.retype('#nzOwnText', '137Cs')
        await page.key('Enter')
        await owned(page, '4 nuclides')
        await page.choose('#nzOwnShow', 'g')
        v = await owned(page, 'γ ray')
        with_lines = await page.js("new Set([...document.querySelectorAll('#nzLinesTable tbody th')].map((t) => t.textContent)).size")
        check('... of nuclides with lines only those are counted that have one in the table, and not one whose file did not come', (with_lines, 'from %d nuclide' % with_lines in v['sum'], 'of 4' in v['sum'], any('137Cs' in n and 'missing here' in n for n in v['notes'])), lambda g: g[0] > 0 and all(g[1:]))
        await page.block()
        check('own, isomers and signs: no error reached the console', [e for e in page.errors if '137.js' not in str(e)], [])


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


# ---------------------------------------------------------------------- times
INV = """(() => { const q = (s) => document.querySelector(s), f = q('#nzInvTime');
  const cur = [...document.querySelectorAll('#nzInvChart svg text')].filter((t) => t.getAttribute('visibility') === 'visible').map((t) => t.textContent);
  const note = q('#nzInvTimeBad'), foot = q('#nzInvFoot');
  return { at: q('#nzInvAt').textContent, field: f.value, bad: f.getAttribute('aria-invalid'), why: note.getClientRects().length ? note.textContent : '', tip: f.title,
    rows: Object.fromEntries([...document.querySelectorAll('.nz-inv-table tbody tr')].map((tr) => [(tr.querySelector('.nz-inv-link') || tr.querySelector('.nz-nuc') || tr.cells[1]).textContent.trim(), tr.querySelector('.nz-inv-now').textContent])),
    total: !foot || foot.hidden ? null : q('#nzInvTotal').textContent, typed: ENSDFPage.state.inv.at, cursor: ENSDFPage.state.inv.cursor, label: cur }; })()"""


async def inventory(page, name):
    await page.goto(BASE + '#' + name)
    await page.click('#nzTabs [data-tab="inventory"]')
    await page.need("!!document.querySelector('.nz-inv-table tbody tr .nz-inv-now') && document.getElementById('nzInvAt').textContent !== ''", 'the inventory worked out')
    return await page.js(INV)


async def part_times():
    async with tab() as page:
        v = await inventory(page, 'Ra-226')
        check('times: 1 Bq of 226Ra at the start, a total under the members, and a field for a time, empty',
              (v['at'], v['rows'].get('226Ra'), v['rows'].get('222Rn'), v['total'], v['field'], v['typed'], v['label']), ('At the start:', '1', '0', '1', '', None, []))
        where = await page.js("""(() => { const f = document.getElementById('nzInvTime').getBoundingClientRect(), a = document.getElementById('nzInvAt').getBoundingClientRect(), t = document.querySelector('.nz-inv-table').getBoundingClientRect();
          return [Math.abs(f.top + f.height / 2 - (a.top + a.height / 2)) < 12, f.left > a.right, f.bottom <= t.top + 1, f.right <= t.right + 1]; })()""")
        check('... the field on the line over the table that says which time the values are of, at its right-hand end', where, [True, True, True, True])

        await page.click('#nzInvTime')
        seen = []
        for ch in '1600':
            await page.type(ch, 0)
            await asyncio.sleep(0.2)
            seen.append(await page.ev("document.getElementById('nzInvTime').value"))
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1600 years:', tries=100, pause=.05)
        v = await page.js(INV)
        check('1600 typed, a key at a time: the field is never rewritten', seen, ['1', '16', '160', '1600'])
        check('... and the table is of that time: half of the radium is left after its half-life, its daughters with it, and the total is theirs',
              (v['at'], v['rows']['226Ra'], v['rows']['222Rn'], v['rows']['214Bi'], v['total'], v['typed']), ('At 1600 years:', '0.5', '0.5', '0.5', '4.52', 1600))
        check('... the cursor on the chart stands at it', v['label'], ['1600 y'])

        await page.retype('#nzInvTime', '1234')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1234 years:', tries=100, pause=.05)
        v = await page.js(INV)
        exact = round(2 ** (-1234 / 1600), 3)
        check('a time between two of those drawn is worked for itself: 226Ra at 1234 y is 2^(−1234/1600) = 0.586 of what it was, where the nearest time drawn (1236 y) has 0.585',
              (v['at'], v['rows']['226Ra'], exact, v['label']), ('At 1234 years:', '0.586', 0.586, ['1234 y']))

        # The pointer over the chart, and away again.
        plot = await page.js("(() => { const r = document.querySelector('#nzInvChart svg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
        await page.move(plot[0] + plot[2] * 0.3, plot[1] + plot[3] * 0.5)
        await page.until("document.getElementById('nzInvAt').textContent !== 'At 1234 years:'", tries=60, pause=.05)
        over = await page.js(INV)
        await page.move(plot[0] + plot[2] * 0.3, plot[1] - 60)
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1234 years:', tries=60, pause=.05)
        back = await page.js(INV)
        check('the pointer over the chart shows the time under it, and away again the table is of the time typed',
              (over['at'] != 'At 1234 years:' and over['at'].startswith('At '), over['field'], back['at'], back['rows']['226Ra'], back['label']), (True, '1234', 'At 1234 years:', '0.586', ['1234 y']))

        await page.retype('#nzInvTime', '0,5')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 0.5 years:', tries=100, pause=.05)
        v = await page.js(INV)
        check('a comma is the decimal mark', (v['at'], v['typed'], v['rows']['226Ra'], v['label']), ('At 0.5 years:', 0.5, '1', ['0.5 y']))
        await page.retype('#nzInvTime', '3.8235 d')
        await page.until("ENSDFPage.state.inv.at !== 0.5", tries=100, pause=.05)
        v = await page.js(INV)
        check('... and a time may have a unit of its own: after 3.8235 d, its half-life, there is half as much 222Rn as there will be', (v['rows']['222Rn'], 'd' in v['at'], v['field']), ('0.5', True, '3.8235 d'))
        await page.retype('#nzInvTime', '0,5')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 0.5 years:', tries=100, pause=.05)
        await page.retype('#nzInvTime', 'abc')
        mid = await page.js(INV)
        await page.key('Tab')
        v = await page.js(INV)
        under = await page.js("""(() => { const n = document.getElementById('nzInvTimeBad').getBoundingClientRect(), f = document.getElementById('nzInvTime').getBoundingClientRect(), t = document.querySelector('.nz-inv-table').getBoundingClientRect();
          return [n.top >= f.bottom - 1, n.bottom <= t.top + 1, n.right <= t.right + 1, document.getElementById('nzInvTime').getAttribute('aria-describedby')]; })()""")
        check('text that is no time leaves the values as they were; once the field is left it is marked, and a line under it says why (no tooltip)',
              (mid['at'], mid['bad'], mid['why'], v['at'], v['typed'], v['bad'], v['why'].endswith('The values are as they were.') and len(v['why']) > 40, v['tip'], under),
              ('At 0.5 years:', None, '', 'At 0.5 years:', 0.5, 'true', True, '', [True, True, True, 'nzInvTimeBad']))
        await page.retype('#nzInvTime', '0')
        await page.until("document.getElementById('nzInvAt').textContent", 'At the start:', tries=100, pause=.05)
        v = await page.js(INV)
        check('a number takes the mark away; nought is the start, where a logarithmic axis has no place for the cursor', (v['bad'], v['why'], v['at'], v['typed'], v['rows']['222Rn'], v['label']), (None, '', 'At the start:', 0, '0', []))
        await page.retype('#nzInvTime', '1e7')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1e7 years:', tries=100, pause=.05)
        v = await page.js(INV)
        check('a time past the end of the axis is worked out all the same, with no cursor', (v['at'], v['rows']['226Ra'], v['label'], v['typed']), ('At 1e7 years:', '0', [], 10000000))
        await page.retype('#nzInvTime', '')
        await page.until("document.getElementById('nzInvAt').textContent", 'At the start:', tries=100, pause=.05)
        v = await page.js(INV)
        check('the field emptied: the table follows the cursor again', (v['at'], v['typed'], v['rows']['226Ra'], v['total']), ('At the start:', None, '1', '1'))

        # A click on the chart, and Run through, take the table over.
        await page.retype('#nzInvTime', '1234')
        await page.until("ENSDFPage.state.inv.at", 1234, tries=100, pause=.05)
        await page.mouse(plot[0] + plot[2] * 0.6, plot[1] + plot[3] * 0.5)
        await page.until("ENSDFPage.state.inv.at", None, tries=60, pause=.05)
        await page.move(plot[0] + plot[2] * 0.3, plot[1] - 60)
        await page.ev('window.__frames(4).then(() => 1)')
        v = await page.js(INV)
        check('a click on the chart puts the cursor there and empties the field', (v['field'], v['typed'], v['cursor'] is not None, v['at'].startswith('At ') and v['at'] != 'At 1234 years:'), ('', None, True, True))
        await page.retype('#nzInvTime', '1234')
        await page.until("ENSDFPage.state.inv.at", 1234, tries=100, pause=.05)
        await page.click('#nzInvPlay')
        await page.until("ENSDFPage.state.inv.at", None, tries=60, pause=.05)
        v = await page.js(INV)
        await page.click('#nzInvPlay')
        check('... and so does Run through', (v['field'], v['typed']), ('', None))

        # CSV.
        await page.retype('#nzInvTime', '1234')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1234 years:', tries=100, pause=.05)
        s = Sheet((await page.save('inventory', 'csv'))['text'])
        at = s.column('time (y)')
        i = at.index('1234') if '1234' in at else 0
        await page.retype('#nzInvTime', '')
        await page.until("document.getElementById('nzInvAt').textContent !== 'At 1234 years:'", tries=100, pause=.05)
        plain = Sheet((await page.save('inventory', 'csv'))['text'])
        check('the CSV has the time typed as a row among those drawn, in its place, with the same values to more figures',
              (float(at[i - 1]) < 1234 < float(at[i + 1]), s.rows[i][1], len(s.rows) - len(plain.rows)), (True, '0.58590972', 1))

        # Another unit.
        await page.retype('#nzInvTime', '1234')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 1234 years:', tries=100, pause=.05)
        total = (await page.js(INV))['total']
        await page.choose('#nzInvUnit', 'd')
        await page.until("document.getElementById('nzInvAt').textContent", 'At 4.5070887e5 days:', tries=100, pause=.05)
        v = await page.js(INV)
        check('another unit of time keeps the time: 1234 years in days, in the field as over the table, the values as they were', (v['at'], v['field'], v['rows']['226Ra'], v['total']), ('At 4.5070887e5 days:', '4.5070887e5', '0.586', total))
        await page.retype('#nzInvTime', '3.8235 d')
        await page.until("ENSDFPage.state.inv.at", 3.8235, tries=100, pause=.05)
        await page.choose('#nzInvUnit', 'h')
        await page.until("ENSDFPage.state.inv.unit", 'h', tries=100, pause=.05)
        await page.ev('window.__frames(6).then(() => 1)')
        v = await page.js(INV)
        check('... and one typed with its own unit stays as it was typed', (v['field'], v['rows']['222Rn'], round(v['typed'], 3)), ('3.8235 d', '0.5', 91.764))
        await page.reload()
        await page.need("!!document.querySelector('.nz-inv-table tbody tr .nz-inv-now') && document.getElementById('nzInvAt').textContent !== ''", 'the inventory again')
        v = await page.js(INV)
        check('a time typed is of the visit: a reload starts at the cursor', (v['field'], v['typed'], v['at']), ('', None, 'At the start:'))

        # The total.
        one = await inventory(page, 'Co-60')
        await page.choose('#nzInvQty', 'mol')
        await page.until("document.querySelector('.nz-inv-table thead th:last-child').textContent.startsWith('Amount')", tries=100, pause=.05)
        start = await page.js(INV)
        await page.retype('#nzInvTime', '5.2712')   # its half-life, 1925.28 d, in the years of the axis
        await page.until("document.getElementById('nzInvAt').textContent", 'At 5.2712 years:', tries=100, pause=.05)
        v = await page.js(INV)
        check('with one member drawn there is no total (60Co in Bq: 60Ni is stable)', (one['rows']['60Co'], one['total']), ('1', None))
        check('as amounts 60Ni is drawn too, and after a half-life each has half of what the cobalt had, the total as it was',
              (start['total'] is not None, v['total'] == start['total'], start['rows']['60Co'] == start['total'], v['rows']['60Co'] == v['rows']['60Ni'], v['rows']['60Co'] != start['rows']['60Co'], v['at']),
              (True, True, True, True, True, 'At 5.2712 years:'))

        # What is not all known.
        said = {}
        for q in ('I-120m', 'In-117m'):
            await inventory(page, q)
            await page.choose('#nzInvQty', 'total')
            await page.need("document.getElementById('nzInvNotes').textContent.includes('Energy per decay is worked out')", 'the notes on the energy')
            said[q] = await page.js("[...document.querySelectorAll('#nzInvNotes li')].map((li) => li.textContent).filter((t) => t.startsWith('Not all of'))")
        check('drawn as energy, the notes under the chart name the members whose energy is not all known: 120mI, and nothing of 117mIn’s chain', said,
              {'I-120m': ['Not all of what these give off is known — for some of their decays the database has no data set, or one that does not say where they go, or no percentage: 120mI.'], 'In-117m': []})
        check('times: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------- panel
FACTS = """(() => Object.fromEntries([...document.querySelectorAll('#nzPaneNuclide dl dt')].map((dt) => [dt.textContent, dt.nextElementSibling.innerText.replace(/\\s+/g, ' ').trim()])))()"""


async def facts(page, name):
    await page.pick(name)
    return await page.js(FACTS)


async def part_panel():
    async with tab() as page:
        await page.goto(BASE + '#Cs-137')
        f = await page.js(FACTS)
        keys = list(f.keys())
        check('panel: 137Cs has its specific activity under its half-life: ln 2 / T½ × N_A / A = 3.21×10¹² Bq/g',
              (f.get('Specific activity'), keys.index('Specific activity') - keys.index('Half-life'), round(0.693147 / (30.08 * 365.2422 * 86400) * 6.02214e23 / 137 / 1e12, 2)), ('3.21×1012 Bq/g', 1, 3.21))
        check('... what a decay gives off, its own without what 137mBa gives off afterwards', f.get('Energy per decay'), 'electrons 0.187 · photons 1.64×10−6 MeV (its own, without its daughters’)')
        watt = 0.187 * 1.602176634e-13 * 3.21e12
        check('... and its heat, a gram’s and a terabecquerel’s, by itself and with 137mBa, as much as the energy and the activity make', (f.get('Decay heat'), abs(watt - 0.0962) < 0.0006), ('0.0962 W/g · 0.03 W/TBq 0.418 W/g with 137mBa', True))
        sup = await page.js("""[...document.querySelectorAll('#nzPaneNuclide dl dt')].filter((dt) => /Specific|Energy per/.test(dt.textContent)).map((dt) => dt.nextElementSibling.querySelectorAll('sup').length)""")
        check('... powers of ten set as <sup>', sup, [1, 1])
        out = {}
        for q in ('Co-60', 'Ni-60', 'Ba-137m', 'U-238', 'H-3'):
            f = await facts(page, q)
            out[q] = (f.get('Specific activity'), f.get('Energy per decay'))
        check('60Co: 4.18×10¹³ Bq/g and 2.5 MeV of photons a decay', out['Co-60'], ('4.18×1013 Bq/g', 'electrons 0.0969 · photons 2.5 MeV'))
        check('a stable nuclide has neither (60Ni)', out['Ni-60'], (None, None))
        check('an isomer has its own (137mBa), an α emitter its α energy (238U), a pure β emitter electrons only (3H)',
              (out['Ba-137m'], out['U-238'], out['H-3']),
              (('1.99×1019 Bq/g', 'electrons 0.0646 · photons 0.597 MeV'), ('1.24×104 Bq/g', 'α 4.26 · electrons 0.0104 · photons 1.04×10−3 MeV (its own, without its daughters’)'), ('3.58×1014 Bq/g', 'electrons 5.68×10−3 MeV')))
        said = {}
        for q in ('I-120m', 'I-120', 'Te-133m', 'In-117m'):
            said[q] = (await facts(page, q)).get('Energy per decay')
        check('where the data sets account for less than nine in ten of the decays, that is said beside the energy (120mI, 133mTe), and not where they account for all of them (120I, 117mIn)', said,
              {'I-120m': 'electrons 0.582 · photons 1.89 MeV (not all of it is known)', 'I-120': 'electrons 1.17 · photons 2.09 MeV',
               'Te-133m': 'electrons 0.299 · photons 1.38 MeV (not all of it is known; its own, without its daughters’)', 'In-117m': 'electrons 0.434 · photons 0.0906 MeV (its own, without its daughters’)'})
        heat = {q: (await facts(page, q)).get('Decay heat').split(' photons')[0] for q in ('I-120m', 'I-120')}
        check('... and the heat is said to be at least what is counted (120mI), and just that where all is (120I)', heat, {'I-120m': '≥ 4.32×105 W/g · ≥ 0.395 W/TBq', 'I-120': '3.71×105 W/g · 0.522 W/TBq'})

        # The four tabs of a nuclide saved: a Save menu of the panel's own, for the tab that is open.
        await page.pick('Co-60')
        saved, places = {}, {}
        for tab_name, ready in (('nuclide', '#nzPaneNuclide dl'), ('levels', '#nzPaneLevels table tbody tr'), ('radiation', '#nzPaneRadiation table tbody tr'), ('datasets', '#nzPaneDatasets table tbody tr')):
            await page.click(f'#nzTabs [data-tab="{tab_name}"]')
            await page.need(f"!!document.querySelector('{ready}')", f'the {tab_name} tab filled')
            places[tab_name] = await page.js("""(() => { const seen = [...document.querySelectorAll('#nzPanel [data-save] .nz-pop-btn')].filter((b) => b.getClientRects().length), b = seen[0]; if (!b) return null; const r = b.getBoundingClientRect(), p = document.getElementById('nzPanel').getBoundingClientRect();
              return [seen.length, b.closest('[data-save]').dataset.save, r.right <= p.right + 0.5, b.textContent.trim(), b.title]; })()""")
            saved[tab_name] = await page.save(tab_name, 'csv')
        check('each tab has one Save menu, its own, inside the panel and with no tooltip', places, {k: [1, k, True, 'Save', ''] for k in ('nuclide', 'levels', 'radiation', 'datasets')})
        check('... which saves a file named after the release, the nuclide and what is in it, with a byte order mark',
              [(saved[k]['name'], saved[k]['bom']) for k in saved], [('ensdf-261207-60Co-facts.csv', True), ('ensdf-261207-60Co-levels.csv', True), ('ensdf-261207-60Co-radiation.csv', True), ('ensdf-261207-60Co-datasets.csv', True)])
        lv = Sheet(saved['levels']['text'])
        await page.click('#nzTabs [data-tab="levels"]')
        await page.need("!!document.querySelector('#nzPaneLevels table tbody tr')", 'the levels')
        shown = await page.ev("document.querySelectorAll('#nzPaneLevels table tbody tr').length")
        gi = lv.head.index('gamma ray (keV)')
        levels = [r for r in lv.rows if len(r) <= gi or not r[gi]]
        gammas = [r for r in lv.rows if len(r) > gi and r[gi]]
        total = await page.js("(() => { const d = ENSDFPage.state.details.get(60).nuc[27]; return [d.lv.length, d.gm.length]; })()")
        check('levels: every level of the nuclide, and not only the rows the tab shows before it asks, each γ ray a row under its level with the level’s energy said again',
              (lv.head[0], lv.rows[0][:9], lv.rows[1][:9], lv.rows[2][0], lv.rows[2][gi:gi + 3], [len(levels), len(gammas)] == total, len(levels) >= shown, lv.title),
              ('level (keV)', ['0.0', '', '', '5+', '1925.28 D', '14', '', 'ground state', 'B-=100'], ['58.59', '1', '', '2+', '10.467 M', '6', 'M', 'm', 'IT=99.75 3; B-=0.25 3'], '58.59', ['58.603', '7', '100'], True, True, 'Adopted levels of 60Co'))
        rd = Sheet(saved['radiation']['text'])
        of = lambda what: [r for r in rd.rows if r[rd.head.index('radiation')] == what]
        cell = lambda r, name: r[rd.head.index(name)] if rd.head.index(name) < len(r) else ''
        check('radiation: a row a line of the state on show, the six γ rays and the three β end points the tab lists, intensities in per cent of decays',
              (rd.head[:5], rd.rows[0][:9], len(of('gamma')), len(of('beta-, end point')), len(rd.rows)), (['decay', 'data set', 'filed under', 'radiation', 'energy (keV)'], ['B-', '60CO B- DECAY (1925.28 D)', '60Ni', 'gamma', '1332.492', '4', '99.9826', '6', '% per decay'], 6, 3, 9))
        check('... with the level each γ ray ends in, and the end points, which the file has, not said to be worked out',
              ([(cell(r, 'energy (keV)'), cell(r, 'final level (keV) of a gamma ray')) for r in of('gamma')], [(cell(r, 'energy (keV)'), cell(r, 'energy is')) for r in of('beta-, end point')]),
              ([('1332.492', '0.0'), ('826.10', '1332.508'), ('2158.57', '0.0'), ('347.14', '2158.612'), ('1173.228', '1332.508'), ('2505.692', '0.0')], [('1492', ''), ('670', ''), ('317.88', '')]))
        ds = Sheet(saved['datasets']['text'])
        await page.click('#nzTabs [data-tab="datasets"]')
        await page.need("!!document.querySelector('#nzPaneDatasets table tbody tr')", 'the data sets')
        rows = await page.ev("document.querySelectorAll('#nzPaneDatasets table tbody tr').length")
        check('data sets: a row a data set, as many as the tab lists', (ds.head[:2], ds.rows[0][:2], len(ds.rows) == rows), (['kind', 'data set'], ['adopted', 'ADOPTED LEVELS, GAMMAS'], True))
        fc = Sheet(saved['nuclide']['text'])
        check('facts: what the Nuclide tab says, with its figures as numbers and their units', (any('Specific activity' in r[0] or 'specific activity' in r[0] for r in fc.rows), len(fc.rows) >= 10), (True, True))
        await page.pick('Co-60m')
        await page.click('#nzTabs [data-tab="radiation"]')
        await page.need("document.querySelector('#nzPaneRadiation') && document.querySelector('#nzPaneRadiation').textContent.includes('58.603')", 'the isomer’s radiation')
        f = await page.save('radiation', 'csv')
        iso = Sheet(f['text'])
        own = {r[iso.head.index('energy (keV)')]: r[6] for r in iso.rows if r[iso.head.index('radiation')] == 'gamma'}
        check('an isomer’s radiation is saved under its own name, with its own lines (60mCo: the 58.6 keV transition, 1332 keV in a quarter of a per cent of decays, no 1173 keV)',
              (f['name'], own.get('58.603'), own.get('1332.492'), '1173.228' in own), ('ensdf-261207-60mCo-radiation.csv', '2.065', '0.25', False))
        await page.pick('Ni-60')
        await page.until("document.querySelector('#nzPaneRadiation').textContent.includes('stable')", tries=100, pause=.05)
        check('a nuclide with no radiation has nothing to save there (60Ni)', await page.ev("[...document.querySelectorAll('#nzPanel [data-save] .nz-pop-btn')].some((b) => b.getClientRects().length > 0)"), False)
        # What is worked out from a limit is a limit too, and a share of the decays is the one the file states.
        said = {}
        await page.click('#nzTabs [data-tab="nuclide"]')
        for name in ['17N', '95Br', '151Eu', '19Ne', '254Es', '7H', '124Sn (2325.01)']:
            await page.pick(name)
            said[name] = {**await page.js(FACTS), 'state': await page.js("document.getElementById('nzStateBox').hidden ? '' : document.getElementById('nzState').selectedOptions[0].textContent"),
                          'Q': await page.js("(() => { const tr = [...document.querySelectorAll('#nzPaneNuclide table.nz-kv tr')].find((r) => r.cells[0].textContent === 'Q(ε)'); return tr ? tr.cells[1].innerText.replace(/\\s+/g, ' ').trim() : ''; })()")}
        check('... the partial half-life of a delayed decay goes by the share stated: 17N, 95.1 % of 4.173 s', said['17N']['Decay'], lambda t: 'partial T½ 4.39 s' in t and t.count('partial') == 1)
        check('... of a half-life of at least so much, the activity is at most, and a partial half-life at least; the heat of a gram, whose limits pull both ways, is not there: 95Br',
              [said['95Br'][k] for k in ('Specific activity', 'Decay heat')] + ['partial T½ ≥ 4.41×10−7 s' in said['95Br']['Decay']], ['≤ 2.93×1028 Bq/g', '≥ 0.437 W/TBq', True])
        check('... 151Eu has the most that a gram may give', [said['151Eu'][k] for k in ('Specific activity', 'Decay heat')], ['≤ 5.15×10−5 Bq/g', '≤ 1.62×10−17 W/g · 0.315 W/TBq'])
        check('... a half-life from the width of a level has its sign turned round: 7H', [said['7H'][k] for k in ('Half-life', 'Specific activity')], ['< 300 keV = T½ > 1.52×10−21 s from the width (given as a level width)', '< 3.92×1043 Bq/g'])
        check('... with daughters that fission or have a share as a limit the heat is at least so much: 254Es', said['254Es']['Decay heat'], '72 W/g · 1.04 W/TBq ≥ 86.1 W/g with 250m2Bk, 250m1Bk, 250Bk')
        check('... Q(ε) is Q(β⁻) of the daughter turned round, figure for figure with its uncertainty: 19Ne', said['19Ne']['Q'], '3239.50 keV 16')
        check('... an isomer that goes by the energy of its level is found by it, and called so in the menu of states', (await page.js('window.__key(ENSDFPage.state.sel)'), said['124Sn (2325.01)']['state']), lambda v: v[0] == '50,124,1' and v[1].startswith('isomer at 2325.01 keV, '))
        check('panel: no error reached the console', page.errors, [])


# -------------------------------------------------------- light, dark, narrow
async def readable(page, places, title, least=4.5):
    """Texts, by a name for each and where it is, that must stand out from what is under them."""
    pairs = await page.js(COLOURS % json.dumps(places))
    low = {k: round(contrast(*v), 2) for k, v in pairs.items() if v and contrast(*v) < least}
    check(title, (low, sorted(k for k, v in pairs.items() if not v)), ({}, []))
    return pairs


async def colours(theme):
    async with tab(theme) as page:
        await page.goto(BASE + '#Cs-137')
        await page.click('#nzViews [data-view="lines"]')
        await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
        await page.need("document.querySelectorAll('#nzLinesTable tbody').length > 0", 'the list')
        ground = await page.js("""[window.__ground(document.querySelector('#nzViews [data-view="lines"]')), window.__ground(document.getElementById('nzLinesBar')), window.__ground(document.querySelector('#nzViews [data-view="chart"]')), window.__ground(document.getElementById('nzLinesSum'))]""")
        check(f'{theme}: the open Find nuclides tab is the colour of the bar it stands on, and not that of a tab that is not open', (ground[0] == ground[1], ground[0] != ground[2]), (True, True))
        await page.retype('#nzLinesE', '609.3 351.9 abc')
        await page.need("!document.getElementById('nzFindBad').hidden && document.querySelectorAll('#nzLinesTable tbody').length > 1", 'the list, and what could not be read')
        await page.ev("document.querySelector('#nzLinesTable .nz-th').focus(); 1")
        await readable(page, {
            'summary': '#nzLinesSum', 'bad': '#nzFindBad', 'asked': '#nzLinesSum .nz-dim', 'cell': '#nzLinesTable tbody td:nth-child(4)', 'striped': '#nzLinesTable tbody:nth-of-type(2) td:nth-child(4)',
            'dim': '#nzLinesTable tbody td.nz-dim', 'link': '#nzLinesTable .nz-nuc', 'head': '#nzLinesTable .nz-th', 'note': '#nzLinesNote li', 'label': '#nzLinesBar label', 'options': '.nz-lines-opts label',
            'mixture': '#nzLinesSum .nz-link', 'save': '[data-save="found"] .nz-pop-btn', 'chart': '#nzFoundOnChart', 'tab': '#nzViews [data-view="lines"]', 'other tab': '#nzViews [data-view="chart"]'},
            f'{theme}: the Find nuclides view’s text stands out from what is under it (4.5 to 1 or more: summary, cells, striped rows, faint text, links, headings, notes, buttons, tabs)')
        await page.choose('#nzLinesKind', 'peaks')
        await page.need("document.querySelectorAll('#nzLinesEmpty h2').length > 0 && !document.getElementById('nzLinesEmpty').hidden", 'the spectrum, empty')
        await readable(page, {'head': '#nzLinesEmpty h2', 'text': '#nzLinesEmpty p', 'try': '#nzLinesEmpty .nz-dim', 'example': '#nzLinesEmpty .nz-link', 'label': '.nz-peaks-in label'}, f'{theme}: ... and where nothing is asked for yet')
        await page.click('#nzSearch')
        await page.type('cs13')
        await page.key('ArrowDown')
        pairs = await readable(page, {'name': '#nzSuggest li:not(.active) .nz-sug-name', 'long': '#nzSuggest li:not(.active) .nz-sug-long', 'life': '#nzSuggest li:not(.active) .nz-sug-life',
                                      'on': '#nzSuggest li.active .nz-sug-name', 'onLong': '#nzSuggest li.active .nz-sug-long', 'onLife': '#nzSuggest li.active .nz-sug-life'}, f'{theme}: so do the rows offered under the search')
        check(f'{theme}: ... the one the arrows are on in another colour', pairs['on'][1] != pairs['name'][1], True)
        await page.key('Escape')
        await page.retype('#nzSearch', 'xx99')
        await page.key('Enter')
        await readable(page, {'bad': '#nzSearchBad'}, f'{theme}: ... and why there is no nuclide by a name')
        await page.key('Escape')
        await page.choose('#nzLinesKind', 'g')
        await page.need("!document.getElementById('nzFoundOnChart').hidden", 'the list again')
        await page.click('#nzFoundOnChart')
        await page.need("!document.getElementById('nzPicked').hidden", 'what is picked out')
        await page.click('#nzLegend li[data-cls="-2"] button')
        await readable(page, {'picked': '#nzPickedText', 'showAll': '#nzPicked button', 'legend': '#nzLegend .nz-legend-item span:last-child', 'fold': '#nzLegend .nz-legend-fold', 'clear': '#nzLegend .nz-legend-clear'},
                       f'{theme}: and the box of what is picked out, and the legend’s buttons')
        foot = await page.js("""(() => { const p = document.getElementById('nzPicked').getBoundingClientRect(), l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect();
          return [p.bottom <= l.top + 1, p.right <= c.right && l.right <= c.right, p.width > 0 && p.width <= 320]; })()""")
        check(f'{theme}: ... the box over the legend at the chart’s corner', foot, [True, True, True])
        await inventory(page, 'Ra-226')
        await page.retype('#nzInvTime', 'abc')
        await page.key('Tab')
        await readable(page, {'note': '#nzInvTimeBad', 'caption': '#nzInvAt', 'label': '.nz-inv-time', 'total': '#nzInvTotal', 'lead': '.nz-inv-lead'}, f'{theme}: and the Inventory’s line over its table, the note for what is no time and the total')
        check(f'{theme}: no error reached the console', page.errors, [])


async def part_light():
    await colours('light')


async def part_dark():
    await colours('dark')


async def part_narrow():
    async with tab() as page:
        # Nothing wider than the window, the view's bar wrapping inside it.
        for w, h in ((1024, 700), (820, 1100), (390, 664), (360, 640), (320, 568)):
            await page.goto(BASE + '#Cs-137', w, h)
            await page.click('#nzViews [data-view="lines"]')
            await page.click('#nzLinesEmpty [data-on-click="nz:linesExample"]', 2)
            await page.need("document.querySelectorAll('#nzLinesTable tbody').length > 0", 'the list')
            s = await page.js("""(() => { const all = [...document.querySelectorAll('#nzLinesBar *, .nz-lines-opts *, #nzLinesSum, #nzLinesTable table, #nzViews [data-view]')].filter((e) => e.getClientRects().length && !e.closest('.nz-sr') && (innerWidth > 340 || !e.closest('#nzLinesTable')));
              const sc = document.getElementById('nzLinesTable'), r = (id) => document.getElementById(id).getBoundingClientRect();
              return { page: document.documentElement.scrollWidth <= innerWidth, out: all.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.getBoundingClientRect().left < -0.5).map((e) => e.id || e.className || e.tagName).slice(0, 5),
                table: sc.scrollWidth <= sc.clientWidth + 1, rows: document.querySelectorAll('#nzLinesTable tbody').length, save: !!document.querySelector('[data-save="found"] .nz-pop-btn').getClientRects().length,
                fonts: ['nzLinesE', 'nzLinesTol', 'nzLinesKind', 'nzLinesMinI', 'nzLinesLife'].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)),
                tall: ['nzLinesKind', 'nzLinesMinI', 'nzLinesLife', 'nzLinesE'].map((id) => Math.round(r(id).height)) }; })()""")
            # On the narrowest screen of all the list may be moved sideways, in its own place.
            check(f'narrow, {w} × {h}: the Find nuclides view fits the window, the four tabs over it, its bar, its summary and its list, with nothing to scroll sideways',
                  (s['page'], s['out'], s['table'] or w < 340, s['rows'], s['save']), (True, [], True, 5, True))
            if w < 600:
                check('... its fields are 16 px, so that a tap does not zoom the page, and tall enough for a finger', (min(s['fonts']) >= 16, min(s['tall']) >= 38), (True, True))
        for kind in ('peaks', 'lives', 'diffs', 'own'):
            await page.choose('#nzLinesKind', kind)
            await page.ev('window.__frames(4).then(() => 1)')
            await page.until("!/^Reading/.test(document.getElementById('nzLinesSum').textContent)", tries=200, pause=.05)
            s = await page.js("""(() => { const all = [...document.querySelectorAll('.nz-linesview [data-find], .nz-linesview [data-find] *')].filter((e) => e.getClientRects().length && !e.closest('.nz-sr'));
              return [document.documentElement.scrollWidth <= innerWidth, all.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.getBoundingClientRect().left < -0.5).map((e) => e.id || e.className || e.tagName).slice(0, 5)]; })()""")
            check(f'... on the smallest phone the settings of its other ways are inside the screen too ({kind})', s, [True, []])
        await page.choose('#nzLinesKind', 'g')
        await page.need("!document.getElementById('nzFoundOnChart').hidden", 'the list again')
        await page.click('#nzFoundOnChart')
        await page.need("!document.getElementById('nzPicked').hidden", 'what is picked out')
        s = await page.js("""(() => { const p = document.getElementById('nzPicked').getBoundingClientRect(), l = document.getElementById('nzLegend').getBoundingClientRect(), c = document.getElementById('nzChart').getBoundingClientRect(), t = document.getElementById('nzChartTools').getBoundingClientRect();
          return [ENSDFPage.state.view, p.width > 0, p.left >= c.left && p.right <= c.right, p.top >= t.bottom, l.bottom <= c.bottom, document.documentElement.scrollWidth <= innerWidth]; })()""")
        check('... and the box of what is picked out and the folded legend are inside the chart, under its toolbar', s, ['chart', True, True, True, True, True])
        await page.goto(BASE + '#Ra-226', 390, 664)
        await page.click('#nzTabs [data-tab="inventory"]')
        await page.need("!!document.querySelector('.nz-inv-table tbody tr')", 'the inventory')
        s = await page.js("""(() => { const f = document.getElementById('nzInvTime'), r = f.getBoundingClientRect(), w = document.querySelector('.nz-inv-when').getBoundingClientRect();
          return [r.right <= innerWidth && r.left >= 0, w.right <= innerWidth + 0.5, document.documentElement.scrollWidth <= innerWidth]; })()""")
        check('... and the Inventory’s field for a time is inside the screen', s, [True, True, True])
        check('narrow: no error reached the console', page.errors, [])


PARTS = {'search': part_search, 'names': part_names, 'energy': part_energy, 'marked': part_marked, 'kept': part_kept, 'gathered': part_gathered,
         'lives': part_lives, 'diffs': part_diffs, 'others': part_others, 'peaks': part_peaks, 'own': part_own, 'legend': part_legend,
         'times': part_times, 'panel': part_panel, 'light': part_light, 'dark': part_dark, 'narrow': part_narrow}

run_parts(PARTS)
