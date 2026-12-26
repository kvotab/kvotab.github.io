#!/usr/bin/env python3
"""distributions.html's aids in headless Chrome: what is about the
distributions rather than in them. Undo, the File menu and the links, the
marks and the chart as a picture, the decimal comma and the tables copied, what
cannot be read in a field, the set as code, how sure a fit is, fits to
percentiles, mixtures, rank correlations, the families by their shapes, the
keys, a phone and the Help.

test-parts.mjs, test-code.py and test-engine.mjs prove the rules and the
numbers, which have no page in them. This proves the wiring, with real keys
and a real mouse where a person would use them: that what is pressed reaches
the rule, and that what the rule answers is what the page then shows, copies
or saves.

Fourteen parts, each in a tab and a storage of its own, three at a time:

  undo     files     chart     data      wrong     code      sure
  percentiles        mixture   together  shapes    keys      phone     help

All of them, or those named:

    python3 distributions/tests/test-aids.py
    python3 distributions/tests/test-aids.py undo files

Start the server and the browser as for test-ui.py (README.md); browser.py is
what the two share: how the page is waited for, and the stand-ins for the
clipboard and for files. Exit status 0 when every check passes.
"""
import json
import math
import re

from browser import CTRL, SHIFT, URL, main, near

LETTERS = 'ABCDEFGHIJKLMNOP'
Z95, Z75 = 1.6448536269514722, 0.6744897501960817


# ---- sets to start from -------------------------------------------------------------------
def dist(letter, kind='family', **more):
    return {'slot': LETTERS.index(letter), 'id': letter, 'kind': kind, **more}


def family(letter, fam, param, values, **more):
    return dist(letter, family=fam, param=param, values={param: {k: str(v) for k, v in values.items()}}, **more)


def normal(letter, mu=0, sigma=1, **more):
    return family(letter, 'normal', 'mu-sigma', {'mu': mu, 'sigma': sigma}, **more)


def kept(*dists, **more):
    """A set as the page's storage holds one, the first distribution selected."""
    return {'v': 1, 'active': dists[0]['id'] if dists else None, 'dists': list(dists), **more}


# one of every kind, with a shift, bounds, data, a name and a distribution hidden among them
ALL_KINDS = [
    normal('A', 5, 2, name='Dose, day 1'),
    family('B', 'lognormal', 'gm-gsd', {'gm': 10, 'gsd': 2}, shift='1.5'),
    family('C', 'gamma', 'shape-scale', {'k': 3, 'theta': 2}, trunc={'lo': '5', 'hi': '95', 'by': 'percentile'}),
    family('D', 'poisson', 'rate', {'lambda': 4}, visible=False),
    dist('E', 'empirical', emp={'method': 'histogram', 'bins': 'count', 'binCount': '6'}, data=[1.25, 2, 2.5, 3, 3.5, 4, 4, 4.5, 6, 9.75], dataLabel='ten values'),
    dist('F', 'table', table={'mode': 'cdf', 'text': '0 0\n1 0,5\n3 1', 'comma': True}),
    dist('G', 'mix', mix={'weights': {'A': '3', 'B': '1'}}),
    dist('H', 'mc', mc={'expr': 'A * 2 + B', 'n': '2000', 'seed': '3', 'scheme': 'lhs', 'method': 'kde'}),
]

STATUS = "document.getElementById('dsStatus').textContent"
OPEN = "document.getElementById('{}').matches(':popover-open')"


async def undo_words(p):
    """What the two arrows would do, or '' for one that is grey."""
    return await p.ev("['dsUndo', 'dsRedo'].map((id) => { const b = document.getElementById(id); return b.disabled ? '' : b.getAttribute('aria-label'); })")


async def menu(p, name, action):
    """A thing chosen from a menu, both by the mouse."""
    await p.press(f'[popovertarget="{name}"]')
    await p.press(f'#{name} [data-on-click="ds:{action}"]')


async def give_file(p, sel, name, text):
    """A file chosen in a file box, as its window hands it over."""
    await p.ev(f"""(() => {{ const d = new DataTransfer(); d.items.add(new File([{json.dumps(text)}], {json.dumps(name)}));
      const i = document.querySelector('{sel}'); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()""")


async def refuse(p, on=True):
    await p.ev(f'window.__clip.refuse = {json.dumps(on)}')


# ---- taking a change back ------------------------------------------------------------------
async def undo(p):
    await p.load()
    gm = '[data-path="values.gm-gsd.gm"]'
    p.check('nothing to take back on a first visit', await undo_words(p), ['', ''])

    # typed a key at a time, and one step
    await p.press(gm)
    await p.ev(f"document.querySelector('{gm}').select()")
    await p.type('25')
    p.check('a number typed is one step, in words', await undo_words(p), ['Undo: A: Lognormal, parameters changed', ''])
    p.check('  and the median follows', near(await p.stat('median'), 25, 1e-12))
    await p.press('#dsUndo')
    p.check('undone: the field, the distribution, and the arrows', [await p.value(gm), near(await p.stat('median'), 10, 1e-12), await undo_words(p)], ['10', True, ['', 'Redo: A: Lognormal, parameters changed']])
    p.check('  and the line under the list says so', await p.ev(STATUS), 'Undone: A: Lognormal, parameters changed.')
    await p.press('#dsRedo')
    p.check('redone', [await p.value(gm), await p.ev(STATUS)], ['25', 'Done again: A: Lognormal, parameters changed.'])

    # the keys, with the keyboard on a button; in a field they are the browser's
    await p.key('z', CTRL)
    p.check('Ctrl+Z takes it back', await p.value(gm), '10')
    await p.key('z', CTRL | SHIFT)
    p.check('Ctrl+Shift+Z makes it again', await p.value(gm), '25')
    await p.key('z', CTRL)
    await p.key('y', CTRL)
    p.check('and so does Ctrl+Y', await p.value(gm), '25')
    await p.press(gm)
    await p.key('z', CTRL)
    p.check('in a field Ctrl+Z leaves the distributions alone', [near(await p.stat('median'), 25, 1e-12), (await undo_words(p))[0]], [True, 'Undo: A: Lognormal, parameters changed'])

    # one removed comes back, from the line that says it is gone too
    await p.do('add')
    p.check('one added', [await p.letters(), (await undo_words(p))[0]], ['ABC', 'Undo: C: Normal added'])
    await p.set('#dsCalled', 'Third')
    await p.press('#dsList .ds-item.active .ds-remove')
    p.check('one removed, with Undo beside the words', [await p.letters(), await p.ev(STATUS)], ['AB', 'C: Third removed. Undo'])
    await p.press('#dsStatus [data-on-click="ds:undo"]')
    p.check('and back again, selected and with its name', [await p.letters(), await p.text('#dsList .ds-item.active .ds-item-name')], ['ABC', 'CThird'])
    await p.do('toggleVisible')
    p.check('one hidden', (await undo_words(p))[0], 'Undo: A: Lognormal hidden')
    await p.press('#dsUndo')
    p.check('and shown', await p.ev("document.querySelector('#dsList .ds-item').classList.contains('hidden-in-chart')"), False)
    await p.press('#dsList .ds-item .ds-item-main')
    p.check('a selection is no step, and leaves what can be made again', await undo_words(p), ['Undo: C: Third, name changed', 'Redo: A: Lognormal hidden'])
    await p.set(gm, '12')
    p.check('a change after an undo leaves nothing to make again', (await undo_words(p))[1], '')

    typing = '''const f = () => document.querySelector('[data-path="values.gm-gsd.gsd"]'); const was = f().value; f().value = '3.5'; f().dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('dsUndo').click(); const back = f().value === was; document.getElementById('dsRedo').click(); const again = f().value; document.getElementById('dsUndo').click(); return [back, again];'''
    p.check('what is still being typed is a step too', await p.js(typing), [True, '3.5'])

    # a Monte Carlo of what is changed and changed back has its own draws again
    await p.do('add')
    await p.set('#dsFamily', 'kind:mc')
    await p.set('#dsMcExpr', 'A * 2')
    was = await p.stat('mean')
    await p.press('#dsList .ds-item .ds-item-main')
    await p.set(gm, '40')
    moved = await p.stat('mean', 'D')
    await p.press('#dsUndo')
    p.check('a Monte Carlo result follows a change and its undoing', [moved > 2 * was, await p.stat('mean', 'D')], [True, was])

    # starting again is a step as well, the settings with it
    await p.tick('#dsLogX')
    await p.tab('fit')
    await p.set('#dsFitText', '1 2 3 4 5 6 7')
    before = await p.names()
    await menu(p, 'dsFileMenu', 'reset')
    p.check('start again: the two examples and the settings of a first visit', [await p.letters(), await p.ev("document.getElementById('dsLogX').checked"), await p.value('#dsFitText'), await p.ev(STATUS)], ['AB', False, '', 'Started again. Undo'])
    p.check('  on the tab that was open', await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), 'fit')
    p.check('  with nothing drawn from the data before', await p.ev("document.getElementById('dsFitResults').hidden"))
    await p.press('#dsStatus [data-on-click="ds:undo"]')
    p.check('taken back: the set and its settings', [await p.names(), await p.ev("document.getElementById('dsLogX').checked"), await p.value('#dsFitText')], [before, True, '1 2 3 4 5 6 7'])
    p.check('  and its fits', await p.ev("!document.getElementById('dsFitResults').hidden"))
    p.check('the steps before it are still there', (await undo_words(p))[0].startswith('Undo: '))


# ---- files and links -------------------------------------------------------------------------
# settings unlike those of a first visit: the part of the state, the setting, the control that shows it, or the name of the
# radio buttons that do, and what it is set to
SETTINGS = [
    *[('chart', *s) for s in (('top', 'dsTop', 'sf'), ('bottom', 'dsBottom', 'hazard'), ('logx', 'dsLogX', False), ('logy', 'dsLogY', True), ('logyBelow', 'dsLogYBelow', True), ('showData', 'dsShowData', False),
      ('showSamples', 'dsShowSamples', True), ('pmin', 'dsPmin', '1'), ('pmax', 'dsPmax', '98'), ('xmin', 'dsXmin', '2'), ('xmax', 'dsXmax', '30'), ('xname', 'dsXtitle', 'dose'), ('markMean', 'dsMarkMean', True), ('markMedian', 'dsMarkMedian', False),
      ('markMode', 'dsMarkMode', True), ('markPct', 'dsMarkPct', True), ('markP', 'dsMarkP', '7'), ('shade', 'dsShade', True), ('sa', 'dsSa', '3'), ('sb', 'dsSb', '9'))],
    ('stats', 'digits', 'dsDigits', 3), ('stats', 'percentiles', 'dsPercentiles', '1, 2, 3'),
    *[('fit', *s) for s in (('kind', 'dsFitKind*', 'continuous'), ('mle', 'dsFitMle', False), ('mom', 'dsFitMom', True), ('criterion', 'dsFitCriterion', 'bic'), ('trials', 'dsFitTrials', '70'), ('plot', 'dsFitPlot*', 'qq'), ('plotLogx', 'dsFitPlotLogX', True),
      ('limits', 'dsFitLimits', 'half'), ('comma', 'dsFitComma', True), ('bootN', 'dsBootN', '199'), ('bootSeed', 'dsBootSeed', '6'), ('points', 'dsPointsText', '5 1; 50 2'), ('pointsComma', 'dsPointsComma', True), ('pointsLogx', 'dsPointsLogX', True))],
    *[('calc', *s) for s in (('x', 'dsCalcX', '3'), ('a', 'dsCalcA', '1'), ('b', 'dsCalcB', '2'), ('pcts', 'dsCalcPcts', '1, 99'), ('cover', 'dsCalcCover', '80'), ('t', 'dsCalcT', '4'), ('level', 'dsCalcLevel', '90'), ('mcExpr', 'dsCalcMcExpr', 'A + B'),
      ('mcN', 'dsCalcMcN', '500'), ('mcSeed', 'dsCalcMcSeed', '3'), ('mcScheme', 'dsCalcMcScheme', 'sobol'))],
    *[('sample', *s) for s in (('n', 'dsSampleN', '77'), ('seed', 'dsSampleSeed', '9'), ('scheme', 'dsSampleScheme', 'halton'))],
]


async def files(p):
    mine = kept(*ALL_KINDS, chart={'top': 'cdf', 'bottom': 'none', 'logx': True, 'markMedian': True, 'xname': 'dose, mSv'}, stats={'digits': 8, 'percentiles': '5, 95'}, sample={'n': '256', 'skip': ['D'], 'corr': [{'a': 'A', 'b': 'B', 'r': '0.5'}]})
    await p.load(state=mine)
    names = await p.names()
    p.check('one of every kind is there', len(names.split(' | ')), 8)
    p.check('  and none has an error', await p.js("return ui.items().filter((it) => !it.D).map((it) => it.name);"), [])
    facts = "return ui.items().map((it) => [it.letter, it.D.stats().mean, it.D.quantile(0.9), it.visible]);"
    numbers = await p.js(facts)

    # the menu, by the mouse and by the keys
    await p.press('[popovertarget="dsFileMenu"]')
    where = "document.activeElement.textContent"
    p.check('the File menu opens with its first line under the keyboard', [await p.ev(OPEN.format('dsFileMenu')), await p.ev(where), await p.ev("document.querySelector('[popovertarget=dsFileMenu]').getAttribute('aria-expanded')")], [True, 'Open a set…', 'true'])
    await p.key('ArrowDown')
    down = await p.ev(where)
    await p.key('ArrowUp', times=2)
    p.check('  the arrows go through it and round its end', [down, await p.ev(where)], ['Worked examples…', 'Start again'])
    await p.key('Home')
    p.check('  Home goes to the top', await p.ev(where), 'Open a set…')
    p.check('  it lies under its button, inside the window', await p.ev("(() => { const m = document.getElementById('dsFileMenu').getBoundingClientRect(), b = document.querySelector('[popovertarget=dsFileMenu]').getBoundingClientRect(); return m.top >= b.bottom && m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight; })()"))
    await p.press('[popovertarget="dsFileMenu"]')
    p.check('  the button pressed again shuts it', await p.ev(OPEN.format('dsFileMenu')), False)
    await p.press('[popovertarget="dsFileMenu"]')
    await p.press('#dsPlotTop')
    p.check('  a press on the chart shuts it', await p.ev(OPEN.format('dsFileMenu')), False)
    await p.press('[popovertarget="dsFileMenu"]')
    await p.ev("document.querySelector('.ds-side-scroll').dispatchEvent(new Event('scroll'))")
    p.check('  and so does the page scrolling away under it', await p.ev(OPEN.format('dsFileMenu')), False)

    # a file, there and back
    await menu(p, 'dsFileMenu', 'fileSave')
    text = await p.saved('distributions.json') or ''
    p.check('saved, and the menu shut', [json.loads(text)['v'], len(json.loads(text)['dists']), await p.ev(OPEN.format('dsFileMenu'))], [1, 8, False])
    await p.ev("document.getElementById('dsFile').addEventListener('click', (ev) => { ev.preventDefault(); window.__asked = true; }, { once: true })")
    await menu(p, 'dsFileMenu', 'fileOpen')
    p.check('Open a set asks for a file', await p.ev('window.__asked === true'))
    await p.do('reset')
    p.check('(started again)', await p.letters(), 'AB')
    await p.ev("window.__says = []; new MutationObserver(() => { window.__says.push(document.getElementById('dsStatus').textContent); }).observe(document.getElementById('dsStatus'), { childList: true })")
    await give_file(p, '#dsFile', 'work.json', text)
    p.check('opened: it says what came', await p.until("window.__says.includes('work.json: 8 distributions.')"))
    await p.settled()
    p.check('  and nothing else when its Monte Carlo is drawn', await p.ev('[...new Set(window.__says.filter(Boolean))]'), ['work.json: 8 distributions.'])
    p.check('  the same distributions, with the same numbers', [await p.names(), await p.js(facts)], [names, numbers])
    p.check('  the settings of every tab with them', [await p.value('#dsTop'), await p.value('#dsBottom'), await p.value('#dsXtitle'), await p.value('#dsDigits'), await p.value('#dsSampleN')], ['cdf', 'none', 'dose, mSv', '8', '256'])
    await p.do('fileSave')
    p.check('  and saved again it is the same file', await p.saved('distributions.json') == text)
    # another after it, with every setting another than it has been: each control shows what it says
    whole = json.loads(text)
    for part, key, _, value in SETTINGS:
        whole[part][key] = value
    ids = {LETTERS[d['slot']]: d['id'] for d in whole['dists']}
    whole['calc'].update(cx=ids['C'], cy=ids['A'])
    pair = "['dsCalcCX', 'dsCalcCY'].map((id) => document.getElementById(id).selectedOptions[0].textContent.slice(0, 1)).join('')"
    await p.tab('calc')
    p.check('  (two of them are compared)', await p.ev(pair), 'AB')
    await p.tab('chart')
    await p.set('#dsPmin', 'abc')
    showing = f"""return {json.dumps(SETTINGS)}.map(([part, key, id, said]) => {{ const e = id.endsWith('*') ? document.querySelector(`input[name="${{id.slice(0, -1)}}"]:checked`) : document.getElementById(id);
      const is = typeof said === 'boolean' ? e.checked : typeof said === 'number' ? Number(e.value) : e.value; return is === said ? '' : `${{part}}.${{key}}: ${{is}}`; }}).filter(Boolean);"""
    p.check('  (none of these is what the page has now)', len(await p.js(showing)), len(SETTINGS))
    await give_file(p, '#dsFile', 'others.json', json.dumps(whole))
    p.check('another set opened: every control shows its settings', await p.until(f"{STATUS} === 'others.json: 8 distributions.'") and await p.js(showing), [])
    await p.settled()
    p.check('  and the page keeps them as they are', await p.js(f"return {json.dumps(SETTINGS)}.filter(([part, key, , said]) => ui.app.state[part][key] !== said).map((s) => s[1]);"), [])
    p.check('  and none is red for what was typed in it before', await p.ev("document.querySelectorAll('[aria-invalid=true]').length"), 0)
    await p.tab('calc')
    p.check('  and the two compared are those of the set', await p.ev(pair), 'CA')
    await p.tab('chart')
    await p.press('#dsUndo')
    await p.press('#dsUndo')
    p.check('Undo brings back what was there', [await p.letters(), await p.value('#dsTop')], ['AB', 'pdf'])
    for name, bad, said in (('notes.txt', 'some words', 'could not be read: there is no number in it.'), ('other.json', '{"v": 1, "rows": []}', 'is not a set of distributions saved by this page.')):
        await give_file(p, '#dsFile', name, bad)
        p.check(f'{name} is refused, and nothing changes', await p.until(f"{STATUS} === '{name} {said}'") and await p.letters() == 'AB')

    # a link, copied and followed
    await p.press('#dsRedo')
    await menu(p, 'dsFileMenu', 'copyLink')
    await p.until("(window.__clip.text || '').includes('#set=')")
    link = await p.ev('window.__clip.text') or ''
    p.check('a link is this page\'s address with the set after its #', bool(re.match(re.escape(URL) + r'#set=d1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$', link)))
    p.check('  and the page says how long it is', await p.until(f"{STATUS} === 'The link is copied: {len(link):,} characters, with the whole set in them.'"))
    frag = link[len(URL):]
    await refuse(p)
    await p.do('copyLink')
    p.check('  a browser that does not let the page copy is said to', await p.until(f"{STATUS}.startsWith('The browser did not let the page copy')"))
    await refuse(p, False)
    offer = "!document.getElementById('dsOffer').hidden"
    await p.load(frag=frag, state=kept())
    p.check('followed on a page with nothing of the reader\'s own: the set is there', await p.until(f"{STATUS} === 'The link’s 8 distributions.'") and await p.names() == names)
    await p.settled()
    p.check('  with the same numbers, charted the same', [await p.js(facts), await p.value('#dsTop'), await p.value('#dsXtitle'), await p.ev("document.getElementById('dsLogX').checked")], [numbers, 'cdf', 'dose, mSv', True])
    p.check('  the draws left out and tied as they were', await p.js("return [ui.app.state.sample.skip.map((id) => ui.app.letterOf(ui.app.state.dists.find((d) => d.id === id))), ui.app.pairs()];"), [['D'], [{'a': 'A', 'b': 'B', 'r': 0.5}]])
    p.check('  the address without it, and no offer', [await p.ev('location.hash'), await p.ev(offer)], ['', False])
    await p.press('#dsUndo')
    p.check('  and Undo goes back to the examples', await p.letters(), 'AB')

    own = kept(normal('A', 100, 3), fit={'text': '4 5 6 7 8'})
    await p.load(frag=frag, state=own)
    p.check('over a set of the reader\'s own it is offered', await p.until(offer) and await p.text('#dsOfferText'), 'The link brought a set of 8 distributions. Opened, it takes the place of yours; Undo brings yours back.')
    p.check('  and theirs left as it is', [await p.letters(), near(await p.stat('mean'), 100, 1e-12)], ['A', True])
    await p.press('[data-on-click="ds:offerLeave"]')
    p.check('  Leave it leaves it', [await p.ev(offer), await p.letters()], [False, 'A'])
    await p.ev(f'location.hash = {json.dumps(frag)}')
    p.check('an address given to a page that is open is read too', await p.until(offer))
    await p.ev("location.hash = '#set=d1.abc.01234567'")
    p.check('  another in its place ends the offer', await p.until(f"{STATUS}.startsWith('The set in the link could not be read')") and not await p.ev(offer))
    await p.ev(f'location.hash = {json.dumps(frag)}')
    await p.until(offer)
    await give_file(p, '#dsFile', 'work.json', text)
    p.check('  and so does a file opened', [await p.until(f"{STATUS} === 'work.json: 8 distributions.'"), await p.ev(offer)], [True, False])
    await p.settled()
    await p.press('#dsUndo')
    await p.ev(f'location.hash = {json.dumps(frag)}')
    await p.until(offer)
    await p.press('[data-on-click="ds:offerOpen"]')
    await p.settled()
    p.check('  Open it opens it, and what is typed in the Fit tab stays', [await p.names(), await p.value('#dsFitText'), await p.ev(offer)], [names, '4 5 6 7 8', False])
    await p.press('#dsUndo')
    p.check('  and Undo brings theirs back', [await p.letters(), near(await p.stat('mean'), 100, 1e-12)], ['A', True])

    # one that is not whole, one that is no set, and one too long
    broken = frag[:-1] + ('0' if frag[-1] != '0' else '1')
    await p.ev(f'location.hash = {json.dumps(broken)}')
    p.check('a link changed on the way is refused in words', await p.until(f"{STATUS} === 'The set in the link could not be read: it is not whole: characters are missing from it or have been changed.'"))
    p.check('  and nothing of it is offered', [await p.ev(offer), await p.letters(), await p.ev('location.hash')], [False, 'A', ''])
    words = await p.js("const l = await import('./distributions/js/link.js'); return Promise.all(['hello', '{\"v\":1,\"dists\":[]}'].map((t) => l.pack(t)));")
    for packed in words:
        await p.ev(f"document.getElementById('dsStatus').textContent = ''; location.hash = {json.dumps('#set=' + packed)}")
        p.check('a link that holds no set is refused', await p.until(f"{STATUS} === 'The set in the link could not be read: it is not a set of distributions.'"))
    await p.ev("window.__clip.text = 'as it was'")
    await p.set('#dsFamily', 'kind:empirical')
    await p.set('#dsEmpData', ' '.join(f'{math.sin(i) * 1e6:.9g}' for i in range(12000)))
    await p.do('copyLink')
    p.check('a set too large for a link says to save a file', await p.until(f"/^The link would be [0-9,]+ characters long, .* Save the set as a file instead\\.$/.test({STATUS})") and await p.ev('window.__clip.text') == 'as it was')

    await p.load(frag='#help-fit')
    p.check('an address of the Help opens it there', await p.ev("[document.querySelector('.ds-tabs .active').dataset.tab, Math.abs(document.getElementById('help-fit').getBoundingClientRect().top - document.getElementById('pane-help').getBoundingClientRect().top) < 40]"), ['help', True])


# ---- the chart ---------------------------------------------------------------------------------
async def chart(p):
    # a dark page, whose pictures are light
    await p.load(theme='dark', state=kept(normal('A'), normal('B', 3, 2), family('C', 'poisson', 'rate', {'lambda': 4}, visible=False)))
    marks = "document.getElementById('{}').data.filter((t) => / marks$/.test(t.name || '')).sort((a, b) => (a.name < b.name ? -1 : 1)).map((t) => [t.name, t.mode, t.text, t.x])"
    await p.press('#dsMarksBtn')
    await p.press('#dsMarkMean')
    await p.press('#dsMarkPct')
    p.check('Marks stays open while it is used', await p.ev(OPEN.format('dsMarks')))
    await p.ev("document.getElementById('pane-chart').dispatchEvent(new Event('scroll'))")
    p.check('  and while the page scrolls', await p.ev(OPEN.format('dsMarks')))
    got = await p.ev(marks.format('dsPlotTop'))
    p.check('the mean and two percentiles on every curve, named at the selected one', [g[:3] for g in got], [['A: Normal, marks', 'markers+text', ['P5', 'mean', 'P95']], ['B: Normal, marks', 'markers', ['P5', 'mean', 'P95']]])
    p.check('  where they are', all(near(a, b, 1e-12) or a == b for a, b in zip(got[0][3] + got[1][3], [-Z95, 0, Z95, 3 - 2 * Z95, 3, 3 + 2 * Z95])))
    p.check('  and in the chart below', [g[2] for g in await p.ev(marks.format('dsPlotBottom'))], [['P5', 'mean', 'P95']] * 2)
    p.check('  the button shows that something is marked', await p.ev("document.getElementById('dsMarksBtn').classList.contains('on')"))
    await p.set('#dsMarkP', '10; 90')
    p.check('  the selected one’s over the others', await p.ev("document.getElementById('dsPlotTop').data.at(-1).mode"), 'markers+text')
    p.check('  other percentiles as they are typed', (await p.ev(marks.format('dsPlotTop')))[0][2], ['P10', 'mean', 'P90'])
    await p.press('#dsMarkMean')
    await p.press('#dsMarkPct')

    # the shading, with the probability under it
    below = "[...document.getElementById('dsBelowTable').rows].map((r) => r.cells[7] ? r.cells[7].textContent : null)"
    shaded = "document.getElementById('dsPlotTop').data.filter((t) => t.fill === 'tozeroy' && t.showlegend === false).map((t) => [t.legendgroup, t.x[0], t.x[t.x.length - 1]])"
    await p.press('#dsShade')
    p.check('shading starts with the middle half of the selected one', [await p.value('#dsSa'), await p.value('#dsSb'), await p.ev(shaded)], ['-0.674', '0.674', [['A', -0.674, 0.674]]])
    head, a, b = await p.ev(below)
    want = [math.erf(0.674 / math.sqrt(2)), 0.5 * (math.erf((0.674 - 3) / 2 / math.sqrt(2)) - math.erf((-0.674 - 3) / 2 / math.sqrt(2)))]
    p.check('  and a column of its probability for each', [head, near(a, want[0], 2e-5), near(b, want[1], 2e-5)], ['P(-0.674 ≤ X ≤ 0.674)', True, True])
    await p.set('#dsSa', '')
    p.check('  an end left empty is none', [(await p.ev(below))[0], near((await p.ev(below))[1], 0.5 + want[0] / 2, 2e-5)], ['P(X ≤ 0.674)', True])
    await p.set('#dsSa', '2')
    red = "['dsSa', 'dsSb'].map((id) => document.getElementById(id).getAttribute('aria-invalid'))"
    p.check('  ends the wrong way round are red and shade nothing', [await p.ev(red), await p.ev(shaded), (await p.ev(below))[0]], [['true', 'true'], [], None])
    await p.set('#dsSa', '')
    await p.set('#dsSb', '')
    p.check('  both emptied, it is off', [await p.ev("document.getElementById('dsShade').checked"), await p.ev(red), await p.ev("document.getElementById('dsMarksBtn').classList.contains('on')")], [False, ['false', 'false'], False])

    # it makes way for the panel its (i) opens
    await p.press('#dsMarks .info-btn')
    title = "(document.querySelector('.info-panel-title') || {}).textContent"
    p.check('its (i) says what it does', [bool(await p.ev(title)), await p.ev(OPEN.format('dsMarks'))], [True, True])
    await p.press('.info-panel-close')
    await p.press('#dsPlotTop')
    p.check('a press on the chart shuts it', await p.ev(OPEN.format('dsMarks')), False)
    await p.size(800, 700)
    where = "(() => { const r = document.getElementById('dsMarks').getBoundingClientRect(); return [r.left, r.top].map(Math.round); })()"
    await p.press('#dsMarksBtn')
    narrow = await p.ev(where)
    await p.size(1100, 700)
    wide = await p.ev(where)
    await p.press('#dsMarksBtn')
    await p.press('#dsMarksBtn')
    p.check('it stays at its button when the window changes its size', [narrow != wide, wide == await p.ev(where)], [True, True])
    await p.press('#dsMarksBtn')
    await p.size(800, 700)
    await p.press('#dsMarksBtn')
    await p.press('#dsMarks .info-btn')
    p.check('in a window with no room for both, the panel is what is seen', [bool(await p.ev(title)), await p.ev(OPEN.format('dsMarks'))], [True, False])
    await p.press('.info-panel-close')
    await p.size(1440, 900)

    # the axis' name
    xname = "[document.getElementById('dsPlotTop'), document.getElementById('dsPlotBottom')].map((d) => d.layout.{}.title.text)"
    await p.set('#dsXtitle', 'dose, <mSv> & up')
    p.check('the axis has the name typed, as text', await p.ev(xname.format('xaxis')), ['dose, &lt;mSv&gt; &amp; up'] * 2)
    await p.set('#dsTop', 'quantile')
    p.check('  which stands beside the quantile function', (await p.ev(xname.format('yaxis')))[0], 'dose, &lt;mSv&gt; &amp; up')
    await p.set('#dsTop', 'pdf')
    await p.set('#dsXtitle', '')

    # the chart out of the page
    p.check('(the page is dark)', await p.ev("document.getElementById('dsPlotTop').layout.paper_bgcolor") != '#ffffff')
    size = "(async (b) => { const i = await createImageBitmap(b); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return [i.width, i.height, [...c.getImageData(3, 3, 1, 1).data]]; })"
    width = await p.ev("Math.round(Math.min(1400, Math.max(640, document.getElementById('dsPlotTop').clientWidth)))")
    await menu(p, 'dsChartExport', 'chartCopy')
    ok = await p.until(f"{STATUS} === 'The chart is copied as a picture.'")
    p.check('copied: both charts as one picture, white, at twice the size', [ok, await p.ev('window.__clip.kind'), await p.ev(f'{size}(window.__clip.blob)')], [True, 'image/png', [2 * width, 2 * 680, [255, 255, 255, 255]]])
    await menu(p, 'dsChartExport', 'chartPng')
    await p.until("window.__saved.some((s) => s.name === 'distributions.png')")
    p.check('saved as a picture: the same', await p.ev(f"{size}(window.__saved.find((s) => s.name === 'distributions.png').blob)"), [2 * width, 2 * 680, [255, 255, 255, 255]])
    await menu(p, 'dsChartExport', 'chartSvg')
    await p.until("window.__saved.some((s) => s.name === 'distributions.svg')")
    svg = await p.saved('distributions.svg') or ''
    p.check('saved as a drawing: both charts in it, in the light colours', [svg.count('<svg') >= 3, 'rgb(42, 120, 214)' in svg or '#2a78d6' in svg, '#3987e5' in svg or 'rgb(57, 135, 229)' in svg], [True, True, False])
    p.check('  one above the other', await p.ev(f"[...new DOMParser().parseFromString({json.dumps(svg)}, 'image/svg+xml').documentElement.children].filter((e) => e.localName === 'svg').map((e) => [e.getAttribute('y'), e.getAttribute('height')])"), [['0', '400'], ['400', '280']])
    p.check('  a drawing a browser reads', await p.ev(f"new DOMParser().parseFromString({json.dumps(svg)}, 'image/svg+xml').querySelector('parsererror') === null"))
    p.check('  with the names once', await p.ev(f"[...new DOMParser().parseFromString({json.dumps(svg)}, 'image/svg+xml').querySelectorAll('.legendtext')].map((t) => t.textContent)"), ['A: Normal', 'B: Normal'])
    await p.set('#dsBottom', 'none')
    await p.do('chartCopy')
    p.check('one chart, one picture', await p.until(f'(async () => (await {size}(window.__clip.blob))[1] === 800)()'))
    # in one and the same turn drawn, taken away, drawn and taken away: Plotly is not done with the first when the last has gone
    await p.set('#dsBottom', 'cdf')
    before = len(p.errors)
    await p.ev(p.setting('#dsBottom', 'hazard') + p.setting('#dsBottom', 'none') + p.setting('#dsBottom', 'cdf') + p.setting('#dsBottom', 'none') + '0')
    await p.settled()
    p.check('a chart taken away before it is ready is no fault', [await p.ev("document.getElementById('dsPlotBottom').hidden"), p.errors[before:], await p.ev("[...document.querySelectorAll('.failure-banner')].filter((b) => b.checkVisibility()).length")], [True, [], 0])
    await p.set('#dsBottom', 'sf')
    await menu(p, 'dsChartExport', 'curvesCsv')
    csv = (await p.saved('distribution-curves.csv') or '').lstrip('\ufeff')
    p.check('the values of both charts\' curves as CSV', [csv.count('"Distribution"'), '"A: Normal"' in csv, '"C: Poisson"' in csv], [2, True, False])
    await refuse(p)
    await p.do('chartCopy')
    p.check('a browser that does not let the page copy is said to', await p.until(f"{STATUS}.startsWith('The browser did not let the page copy the picture')"))
    await refuse(p, False)
    await p.do('toggleVisible', 0)
    await p.do('toggleVisible', 1)
    p.check('with nothing in the chart it says what is missing', await p.ev("!document.getElementById('dsChartEmpty').hidden"))
    await p.do('chartPng')
    nothing = f"{STATUS} === 'The chart could not be made a picture: there is nothing in it.'"
    p.check('  and there is no picture of it', await p.until(nothing))
    await p.ev("document.getElementById('dsStatus').textContent = ''")
    await p.do('chartCopy')
    p.check('  nor one to copy, for the same reason', await p.until(nothing))
    await p.do('toggleVisible', 0)

    # from the Calculate tab
    await p.set('#dsTop', 'cdf')
    await p.tab('calc')
    await p.set('#dsCalcA', '-1')
    await p.set('#dsCalcB', '2')
    await p.do('calcShade')
    p.check('Shade a to b in the chart shows it there, under a density', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), await p.value('#dsTop'), await p.ev(shaded)], ['chart', 'pdf', [['A', -1, 2]]])

    # several with their means at one spot, and a normal's mean, median and mode: each word where nothing else is
    some = [0.42, 0.61, 0.35, 0.88, 1.2, 0.54, 0.73, 0.95, 1.6, 0.47, 0.66, 0.39, 2.1, 0.81, 1.05, 0.58, 0.7, 0.92, 1.35, 0.5, 0.77, 0.63, 1.12, 0.85]
    three = kept(dist('A', 'empirical', emp={'method': 'histogram', 'bins': 'count', 'binCount': '8'}, data=some),
                 family('B', 'lognormal', 'gm-gsd', {'gm': 0.75, 'gsd': 1.6}), family('C', 'triangular', 'a-c-b', {'a': 0.2, 'c': 0.6, 'b': 1.8}), chart={'markMean': True})
    words = """['dsPlotTop', 'dsPlotBottom'].map((id) => {
      /* without the edge around the letters, which Firefox counts in */
      const boxes = (sel) => [...document.querySelectorAll(`#${id} .scatterlayer ${sel}`)].map((e) => {
        const [b, m] = [e.getBBox(), e.getScreenCTM()];
        return { left: m.e + m.a * b.x, right: m.e + m.a * (b.x + b.width), top: m.f + m.d * b.y, bottom: m.f + m.d * (b.y + b.height) };
      });
      const [text, dots] = [boxes('.textpoint text'), boxes('.points path.point')];
      /* a line of text is two pixels and more higher than its letters, above and below, and in Firefox as much longer */
      const over = (a, b) => a.left + 1 < b.right - 1 && a.right - 1 > b.left + 1 && a.top + 2 < b.bottom - 2 && a.bottom - 2 > b.top + 2;
      return [text.length, dots.length, text.filter((w, i) => dots.some((d) => over(w, d)) || text.some((o, j) => j < i && over(w, o))).length];
    })"""
    await p.load(state=three)
    p.check('the word of a mark stands where no other mark is', [await p.ev(words), await p.ev("document.getElementById('dsPlotTop').data.at(-1).textposition[0] !== 'top center'")], [[[1, 3, 0], [1, 3, 0]], True])
    await p.press('#dsList .ds-item:nth-child(2) .ds-item-main')
    p.check('  whichever is selected', await p.ev(words), [[1, 3, 0], [1, 3, 0]])
    await p.load(state=kept(normal('A'), chart={'markMean': True, 'markMedian': True, 'markMode': True}))
    p.check('three words at one mark, beside each other', await p.ev(words), [[3, 3, 0], [3, 3, 0]])


# ---- data and tables ------------------------------------------------------------------------------
async def data(p):
    await p.load(state=kept(normal('A'), normal('B', 3, 2)))
    # a decimal comma in an empirical distribution's data
    await p.set('#dsFamily', 'kind:empirical')
    await p.set('#dsEmpData', '1,5 2,5\n3,5')
    p.check('commas that look like decimal marks are said to', await p.text('#dsEmpRead'), '6 values. The commas look like decimal marks: tick the box.')
    await p.tick('#dsEmpComma')
    p.check('ticked, they are', [await p.text('#dsEmpRead'), await p.stat('mean'), await p.value('#dsEmpData')], ['3 values.', 2.5, '1,5 2,5\n3,5'])
    await p.set('#dsEmpData', '1,5 n/a 2,5 3,5')
    p.check('what is no number is counted', await p.text('#dsEmpRead'), '3 values, 1 that is no number left out.')
    # in a table
    await p.set('#dsFamily', 'kind:table')
    await p.set('#dsTableText', '0 0\n1 0,25\n3 0,75\n4 1')
    p.check('the same in a table', 'Its commas look like decimal marks: tick decimal comma.' in (await p.text('#dsEditorNote') or '') + await p.error())
    await p.tick('#dsTableComma')
    p.check('  ticked, a quarter is a quarter', [await p.error(), await p.of('D.cdf(1)')], ['', 0.25])
    # in the Fit tab
    await p.tab('fit')
    await p.set('#dsFitText', '1,5\n2,5\n3,5\n4,5\n7,5')
    p.check('and in the Fit tab', await p.text('#dsFitParse'), '5 values read. The commas look like decimal marks: tick decimal comma.')
    await p.tick('#dsFitComma')
    p.check('  ticked', await p.text('#dsFitParse'), '5 values read.')

    # the example
    await p.ev("document.querySelector('#dsFitValues [data-on-click=\"ds:fitExample\"]').click()")
    await p.settled()
    p.check('an example to fit, made up here', [await p.text('#dsFitParse'), await p.ev("document.getElementById('dsFitComma').checked")], ['The example: 120 values read.', False])
    top = [r[2] for r in (await p.table('#dsFitTable'))[1:6]]
    p.check('  is near what it was drawn from', 'Lognormal (MLE)' in top)
    await p.do('fitAddBest')
    p.check('  and is called so', 'the example: 120 values' in (await p.text('#dsEditor') or ''))
    p.check('a fit added says how it came about', bool(re.match(r'^Fitted by maximum likelihood to 120 values, log-likelihood -?[0-9.]+\.$', await p.text('#dsFitInfo') or '')), True)
    field = await p.ev("document.querySelector('#dsEditor .ds-field input.num').dataset.path")
    old = await p.value(f'[data-path="{field}"]')
    await p.set(f'[data-path="{field}"]', str(float(old) * 1.5))
    p.check('  and, changed by hand, what the fit gave', [w in (await p.text('#dsFitInfo') or '') for w in ('its parameters have been changed since. The fit gave', f'{float(old):.4g}'[:4])], [True, True])
    await p.set(f'[data-path="{field}"]', old)
    p.check('  put back, it is the fit again', 'changed since' in (await p.text('#dsFitInfo') or ''), False)

    # the tables, copied
    await p.tab('stats')
    await menu(p, 'dsStatsExport', 'statsCopy')
    p.check('the statistics are copied', await p.until(f"{STATUS} === 'The table is copied.'"))
    rows = [line.split('\t') for line in (await p.ev('window.__clip.text')).split('\n')]
    by = {r[0]: r for r in rows}
    p.check('  a column for each, with every figure', [rows[0][0], len(rows[0]), {len(r) for r in rows}, by['Mean'][2]], ['Statistic', 4, {4}, '3'])
    p.check('  to the last of them', float(by['Variance'][3]), await p.stat('variance'))
    await menu(p, 'dsStatsExport', 'statsCsv')
    p.check('  and saved as CSV', (await p.saved('distribution-statistics.csv') or '').lstrip('\ufeff').startswith('"Statistic","A: '))
    await p.tab('calc')
    for table in ('dsCalcProbTable', 'dsCalcQuantTable', 'dsCalcTailTable', 'dsCalcCompareTable'):
        await p.press(f'[data-on-click="ds:calcCopy"][data-table="{table}"]')
        ok = await p.until(f"{STATUS} === 'The table is copied, as it is shown.'")
        shown = await p.table(f'#{table}')
        got = [line.split('\t') for line in (await p.ev('window.__clip.text') or '').split('\n')]
        p.check(f'{table} is copied as it is shown', ok and len(shown) > 2 and got == [[' '.join(c.split()) for c in r] for r in shown])
        await p.ev("document.getElementById('dsStatus').textContent = ''")
    await p.tab('sample')
    await menu(p, 'dsSampleExport', 'sampleCopy')
    p.check('the draws are copied, a column for each', await p.until(f"{STATUS} === 'The draws are copied, a column for each distribution.'") and [len(line.split('\t')) for line in (await p.ev('window.__clip.text')).split('\n')] == [3] * 1001)
    await refuse(p)
    for what in ('statsCopy', 'calcCopy', 'sampleCopy'):
        await p.ev("document.getElementById('dsStatus').textContent = ''")
        await p.do(what)
        p.check(f'{what}: a browser that does not let the page copy is said to', await p.until(f"{STATUS}.startsWith('The browser did not let the page copy')"))

    # values tied in both: the two are equal with a probability of their own
    tied = [dist(letter, 'empirical', emp={'method': 'interpolated'}, data=values) for letter, values in (('A', [1, 2, 2, 2, 3]), ('B', [0, 2, 2, 4, 4]))]
    await p.load(state=kept(*tied))
    await p.tab('calc')
    p.check('two data sets with ties: above, below and equal', (await p.table('#dsCalcCompareTable'))[:3], [['P(A > B), independent', '0.3125'], ['P(A < B)', '0.5625'], ['P(A = B)', '0.125']])

    # sixty thousand draws joined by lines: a comparison that takes a while is the worker's, and is made once
    drawn = dist('A', 'mc', mc={'expr': 'C', 'n': '60000', 'seed': '1', 'scheme': 'lhs', 'method': 'interpolated'})
    await p.load(state=kept(drawn, normal('B', 6, 2), normal('C', 5, 2)))
    sent = "window.__sent.filter((t) => t === 'compare').length"
    p.check('a long comparison: the page says what it is at', await p.when('#dsCalcCompareTable', '^Comparing…$', "document.querySelector('.ds-tabs [data-tab=\"calc\"]').click();"))
    await p.settled()
    rows = await p.table('#dsCalcCompareTable')
    p.check('  and then what came of it', [rows[0][0], abs(float(rows[0][1]) - 0.36184) < 2e-4, abs(float(rows[3][1]) - 0.19741) < 1e-4, await p.ev(sent)], ['P(A > B), independent', True, True, 1])
    await p.set('#dsCalcX', '4')
    p.check('  which stays when something else is typed in', [await p.table('#dsCalcCompareTable') == rows, await p.ev(sent)], [True, 1])
    await p.put('#dsCalcCY', 'C')
    p.check('  another', await p.ev(f"(async () => {{ const end = performance.now() + 20000; while ({sent} < 2 && performance.now() < end) await new Promise(requestAnimationFrame); {p.setting('#dsCalcCX', 'B')} return {sent}; }})()"), 2)
    await p.settled()
    short = await p.table('#dsCalcCompareTable')
    p.check('  given up for a short one, which the page makes itself', [short[0], await p.ev(sent)], [['P(B > C), independent', '0.63816'], 2])
    await p.set('#dsCalcX', '5')
    p.check('  and which is not taken for the one that was given up', await p.table('#dsCalcCompareTable') == short)

    # what is on the page already, handed to the Fit tab
    ten = [1.25, 2, 2.5, 3, 3.5, 4, 4, 4.5, 6, 9.75]
    await p.load(state=kept(
        dist('A', 'empirical', emp={'method': 'ecdf'}, data=ten, name='Ten'),
        dist('B', 'empirical', emp={'method': 'ecdf'}),
        family('C', 'gamma', 'shape-scale', {'k': 3, 'theta': 2}, data=ten[:7], dataLabel='seven.csv', shift='1'),
        dist('D', 'mc', mc={'expr': 'C * 2', 'n': '500', 'seed': '3', 'scheme': 'lhs', 'method': 'kde'}, name='Twice')))
    there = "[document.querySelector('.ds-tabs .active').dataset.tab, document.getElementById('dsFitParse').textContent, document.querySelectorAll('#dsFitTable tr').length > 10]"
    label = 'return ui.app.state.fit.fileLabel;'
    for i, what, words in ((1, 'a distribution’s data', ['A: Ten: 10 values read.', 'A: Ten']), (4, 'an expression’s draws', ['500 draws of D: Twice: 500 values read.', '500 draws of D: Twice']),
                           (3, 'the data a family was fitted to', ['seven.csv: 7 values read.', 'seven.csv'])):
        await p.press(f'#dsList .ds-item:nth-child({i}) .ds-item-main')
        await p.press('#dsToFit')
        p.check(f'{what} fitted without pasting', [await p.ev(there), await p.js(label)], [['fit', words[0], True], words[1]])
    p.check('  as they are, not as the distribution is moved', await p.ev("document.getElementById('dsFitText').value"), '\n'.join(f'{x:g}' for x in ten[:7]))
    await p.press('#dsList .ds-item:nth-child(2) .ds-item-main')
    p.check('  nothing to fit in one without data', await p.ev("document.getElementById('dsToFit').disabled"))
    await p.set('#dsEmpData', '4 5 6')
    p.check('  until some are typed', await p.ev("document.getElementById('dsToFit').disabled"), False)


# ---- what cannot be read --------------------------------------------------------------------
# Every field there is to see is given a word and then what it had: it says that it cannot read the word, as it looks and to
# a screen reader, and says so no longer. `words` are the fields that take words, or are read when a button is pressed.
FIELDS = """const root = document.getElementById('dsRoot');
  const probe = document.createElement('i');
  probe.style.color = 'var(--accent-text)';
  root.append(probe);
  const red = getComputedStyle(probe).color;
  probe.remove();
  for (const d of root.querySelectorAll('#dsEditor details')) d.open = true;
  const words = ['dsCalled', 'dsXtitle', 'dsCalcMcExpr', 'dsCalcMcN', 'dsCalcMcSeed', 'mc.expr'];
  const nameOf = (e) => e.id || e.dataset.path || e.getAttribute('aria-label');
  const out = [];
  const seen = [];
  /* a field given a text, and its answer waited for: whether it came */
  const give = async (e, text, want) => {
    e.value = text;
    for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true }));
    const is = () => e.getAttribute('aria-invalid') === 'true';
    for (const end = performance.now() + 20000; is() !== want && performance.now() < end;) await new Promise((r) => requestAnimationFrame(r));
    return is() === want;
  };
  for (const e of [...document.querySelectorAll(`${where} input[type="text"]`)].filter((x) => x.checkVisibility({ visibilityProperty: true }) && !words.includes(nameOf(x)))) {
    const was = e.value;
    seen.push(nameOf(e));
    if (!await give(e, 'abc', true)) out.push(`${nameOf(e)}: says nothing`);
    else if (getComputedStyle(e).borderTopColor !== red) out.push(`${nameOf(e)}: looks as before`);
    if (!await give(e, was, false)) out.push(`${nameOf(e)}: still wrong when it is right`);
  }
  await window.__settled(40000);
  return [seen, out];"""


async def wrong(p):
    known = dist('I', family='lognormal', param='known', known=[{'prop': 'median', 'p': '', 'value': '10'}, {'prop': 'q', 'p': '95', 'value': '31'}])
    await p.load(state=kept(*ALL_KINDS, known, chart={'bins': {'rule': 'width', 'value': '1'}}, sample={'n': '64', 'corr': [{'a': 'A', 'b': 'B', 'r': '0.5'}]}, fit={'text': '4 7 7 9 12 3 8', 'kind': 'discrete', 'bins': {'rule': 'count', 'value': '5'}}))
    where = lambda sel: f'const where = {json.dumps(sel)};' + FIELDS
    # the editor, for each kind of distribution, beside the tab that has least to draw
    await p.tab('help')
    for letter, fields in (('A', 'values.mu-sigma.mu values.mu-sigma.sigma shift trunc.lo trunc.hi'), ('C', 'values.shape-scale.k values.shape-scale.theta shift trunc.lo trunc.hi'), ('E', 'emp.binCount shift trunc.lo trunc.hi'),
                           ('G', 'mix.weights.A mix.weights.B'), ('H', 'mc.n mc.seed shift'), ('I', 'known.0.value known.1.p known.1.value')):
        await p.ev(f"[...document.querySelectorAll('#dsList .ds-item-main')].find((b) => b.querySelector('.ds-letter').textContent === '{letter}').click()")
        await p.settled()
        seen, out = await p.js(where('#dsEditor'))
        p.check(f'the editor of {letter}: a field that cannot be read is red, until it can', [out, [f for f in fields.split() if f not in seen]], [[], []])
    # the tabs
    for tab, first, fields in (('chart', "document.getElementById('dsMarks').showPopover()", 'dsPmin dsPmax dsXmin dsXmax dsBinsValue'), ('stats', '', 'dsPercentiles'), ('sample', "document.getElementById('dsCorrBox').open = true", 'dsSampleN dsSampleSeed'),
                               ('fit', '', 'dsFitTrials dsBootN dsBootSeed'), ('calc', '', 'dsCalcX dsCalcA dsCalcB dsCalcPcts dsCalcCover dsCalcT dsCalcLevel')):
        await p.tab(tab)
        seen, out = await p.js(f"{first}; " + where(f'#pane-{tab}'))
        p.check(f'the {tab} tab: the same', [out, [f for f in fields.split() if f not in seen]], [[], []])
        if tab == 'sample':
            p.check('  a rank correlation is one of them', [s for s in seen if s not in ('dsSampleN', 'dsSampleSeed')] != [])
    await p.tab('chart')
    await p.ev("document.getElementById('dsMarks').showPopover()")
    seen, out = await p.js(where('#dsMarks'))
    p.check('  and the marks', [out, seen], [[], ['dsMarkP', 'dsSa', 'dsSb']])
    await p.ev("document.getElementById('dsMarks').hidePopover()")

    # two ends the wrong way round are both red
    reds = "[...document.querySelectorAll('[aria-invalid=true]')].map((e) => e.id).join(' ')"
    await p.set('#dsXmin', '30')
    p.check('one end of x is enough', await p.ev(reds), '')
    await p.set('#dsXmax', '10')
    p.check('  the lower above the upper: both are red', await p.ev(reds), 'dsXmin dsXmax')
    await p.press('#dsXall')
    p.check('  and all of x again is neither', [await p.ev(reds), await p.value('#dsXmin')], ['', ''])

    # lists of percentiles, as a Swede would write them too
    heads = "[...document.querySelectorAll('{} thead th')].map((e) => e.textContent)"
    await p.tab('stats')
    await p.set('#dsPercentiles', '2,5; 97,5')
    p.check('2,5; 97,5 are two percentiles', [[c[0] for c in await p.table('#dsStatsTable') if re.match(r'P?[0-9.]+', c[0])], await p.ev(reds)], [['P2.5', 'P97.5'], ''])
    await p.set('#dsPercentiles', '5, 50, 150')
    p.check('  and 150 is none', [[c[0] for c in await p.table('#dsStatsTable') if re.match(r'P?[0-9.]+', c[0])], await p.ev(reds)], [['P5', 'P50'], 'dsPercentiles'])
    await p.set('#dsPercentiles', '5, 50')
    await p.tab('calc')
    await p.set('#dsCalcPcts', ', '.join(str(k) for k in range(1, 14)))
    p.check('thirteen percentiles are one too many', [(await p.ev(heads.format('#dsCalcQuantTable')))[1:14], await p.ev(reds)], [[f'P{k}' for k in range(1, 13)] + ['central 95 %'], 'dsCalcPcts'])
    await p.set('#dsCalcPcts', '50')

    # an interval with one end
    async def between():
        return (await p.ev(heads.format('#dsCalcProbTable')))[3], await p.ev("document.querySelector('#dsCalcProbTable tbody tr').cells[3].textContent")
    await p.set('#dsCalcA', '')
    await p.set('#dsCalcB', '5')
    p.check('no a: all up to b', await between(), ('P(X ≤ 5)', '0.5'))
    await p.set('#dsCalcA', '7')
    p.check('a above b: none, and both are red', [await between(), await p.ev(reds)], [('P(7 < X ≤ 5)', '0'), 'dsCalcA dsCalcB'])
    await p.press('[data-on-click="ds:calcShade"]')
    p.check('  nothing to shade, and it is said', [await p.ev(STATUS), await p.ev("document.querySelector('.ds-tabs .active').dataset.tab")], ['Give a and b as numbers, the smaller first; one of them may be left empty.', 'calc'])
    await p.set('#dsCalcB', '')
    p.check('no b: all above a', [await between(), await p.ev(reds)], [('P(X > 7)', '0.15866'), ''])
    await p.press('[data-on-click="ds:calcShade"]')
    p.check('  which the chart shades', [await p.value('#dsSa'), await p.value('#dsSb'), (await p.ev(heads.format('#dsBelowTable')))[-1]], ['7', '', 'P(X ≥ 7)'])

    # the card that makes a distribution looks at its fields when it is asked to
    await p.tab('calc')
    said = "[document.getElementById('dsCalcMcMsg').hidden ? '' : document.getElementById('dsCalcMcMsg').textContent, [...document.querySelectorAll('#dsCalcMc [aria-invalid=true]')].map((e) => e.id).join(' ')]"
    there = await p.letters()
    await p.set('#dsCalcMcN', '1,5')
    await p.set('#dsCalcMcSeed', 'x')
    for expr, why, where_ in (('', 'The expression is empty.', 'dsCalcMcExpr '), ('2 + 3', 'The expression names no distribution: it needs a letter, such as A.', 'dsCalcMcExpr '), ('A * Z', 'There is no distribution “Z”.', 'dsCalcMcExpr '), ('A * B', '', '')):
        await p.set('#dsCalcMcExpr', expr)
        await p.do('mcAdd')
        p.check(f'{expr or "no expression"}: what is wrong with it, and with its numbers', await p.ev(said), [f'{why} The number of draws must be a whole number from 2 to 1,000,000. The seed must be a whole number.'.strip(), f'{where_}dsCalcMcN dsCalcMcSeed'])
    p.check('  and nothing is added', await p.letters(), there)
    await p.set('#dsCalcMcSeed', '5')
    p.check('  typed in again, it says nothing', await p.ev(said), ['', ''])
    # a count is one, whatever stands between its thousands
    await p.set('#dsCalcMcN', '3,000')
    await p.do('mcAdd')
    p.check('3,000 draws are three thousand', [await p.letters(), (await p.desc())[:9]], [there + 'J', 'n = 3,000'])
    await p.set('[data-path="mc.n"]', '4 000')
    p.check('  and 4 000 four', (await p.desc())[:9], 'n = 4,000')
    await p.set('[data-path="mc.expr"]', 'log(A - 5)')
    p.check('  of which those with no logarithm are left out', bool(re.match(r'[12],\d{3} of the 4,000 draws gave no finite number and are left out\.$', await p.text('#dsEditorNote') or '')))
    await p.set('[data-path="mc.expr"]', 'A *')
    p.check('  an expression that ends too early is red', [await p.error(), await p.ev("document.querySelector('[data-path=\"mc.expr\"]').getAttribute('aria-invalid')")], ['The expression ends too early.', 'true'])
    await p.tab('sample')
    await p.set('#dsSampleN', '2.500')
    await p.do('sampleDraw')
    p.check('2.500 draws of each are two and a half thousand', '2,500' in (await p.text('#dsSampleState') or ''))
    await p.set('#dsSampleN', '1,000')
    await p.ev("document.getElementById('dsSampleN').focus()")
    await p.key('ArrowDown')
    p.check('  and one less than 1,000 is 999', await p.value('#dsSampleN'), '999')
    await p.ev("[...document.querySelectorAll('#dsList .ds-item-main')][0].click()")
    await p.set('#dsFamily', 'binomial')
    await p.set('#dsEditor .ds-fields input', '1,000')
    p.check('a binomial of 1,000 trials has a thousand', await p.of('D.params.n'), 1000)


# ---- the set as code -------------------------------------------------------------------------------
async def code(p):
    await p.load(state=kept(*ALL_KINDS))
    is_open = "document.getElementById('dsCode').open"
    script = "document.getElementById('dsCodeText').textContent"
    note = "document.getElementById('dsCodeNote').textContent"
    said = "document.getElementById('dsCodeSaid').textContent"
    made = """const c = await import('./distributions/js/code.js'); const { items, left } = ui.app.codeItems(); return c.pythonText(items, { left });"""
    await menu(p, 'dsFileMenu', 'code')
    p.check('As code opens a window with the keyboard on Copy', [await p.ev(is_open), await p.ev('document.activeElement.id')], [True, 'dsCodeCopy'])
    text = await p.ev(script)
    p.check('  with the script of the whole set', [text == await p.js(made), re.findall(r'^([A-P]) = ', text, re.M)], [True, list('ABCDEFGH')])
    p.check('  what a name says is a comment', '\n# A: Dose, day 1\n' in text)
    await p.press('#dsCodeCopy')
    p.check('copied', [await p.until(f"{said} === 'The script is copied.'"), await p.ev('window.__clip.text') == text], [True, True])
    await p.press('#dsCodeSave')
    p.check('saved', await p.saved('distributions.py') == text)
    await p.press('#dsCode .ds-seg label:nth-child(2)')
    rows = await p.table('#dsCodeTable')
    p.check('for Kompartment, a line for each', [len(rows), rows[0][:2], rows[3][1].startswith('Kompartment has no'), rows[6][2]], [8, ['A Dose, day 1', 'norm(mean=5,sd=2)'], True, ''])
    p.check('  and not the script', await p.ev("['dsCodeText', 'dsCodeSave', 'dsCodeTable'].map((id) => document.getElementById(id).getClientRects().length > 0)"), [False, False, True])
    await p.press('[data-on-click="ds:codeCopyOne"]')
    timers = await p.ev('window.__late.size')
    p.check('  one of them copied', [await p.until(f"{said} === 'Copied.'"), await p.ev('window.__clip.text')], [True, 'norm(mean=5,sd=2)'])
    await p.press('#dsCodeCopy')
    p.check('  or all', [await p.until(f"{said} === 'Copied, a line for each distribution.'"), (await p.ev('window.__clip.text')).split('\n')], [True, ['\t'.join([r[0][0], r[0][2:], r[1]]) for r in rows if r[2]]])
    p.check('  the first message’s end is not left for the second', [timers > 0, await p.ev('window.__late.size')], [True, timers])
    await p.press('#dsCode [data-on-click="ds:dialogClose"]')
    p.check('the × shuts it', await p.ev(is_open), False)

    # one with an error, and one still being drawn
    await p.set('[data-path="values.mu-sigma.sigma"]', '-2')
    await p.do('code')
    p.check('opened again it is as it was left', await p.ev("[document.querySelector('input[name=dsCodeKind]:checked').value, document.getElementById('dsCodeText').hidden]"), ['kompartment', True])
    await p.press('#dsCode .ds-seg label:nth-child(1)')
    p.check('what has an error, or is made of it, is left out and named', [await p.ev(note + ".includes('A, G and H have errors and are left out.')"), '# Left out, for the error the page shows: A, G, H\n' in await p.ev(script)], [True, True])
    await p.ev("document.getElementById('dsCode').close()")
    await p.press('#dsUndo')
    await p.ev("[...document.querySelectorAll('#dsList .ds-item-main')].pop().click()")
    await p.settled()
    first = await p.when('#dsList .ds-item.active .ds-item-desc', 'drawing', p.setting('[data-path="mc.n"]', '300000'),
                         f"""document.querySelector('[data-on-click="ds:code"]').click(); return [{note}.includes('H is still being drawn.'), /^H = /m.test({script})];""")
    p.check('one still being drawn is said to be', first, [True, False])
    await p.settled()
    p.check('  and comes in when it is', [await p.ev(note + ".includes('still being drawn')"), bool(re.search(r'^H = ', await p.ev(script), re.M))], [False, True])
    # a press on the window where nothing is, and one beside it
    bare = await p.js("""const d = document.getElementById('dsCode'), r = d.getBoundingClientRect();
      for (let y = r.top + 2; y < r.bottom - 2; y += 3) for (let x = r.left + 2; x < r.right - 2; x += 7) if (document.elementFromPoint(x, y) === d) return [x, y];""")
    for (x, y), stays in ((bare, True), ((6, 450), False)):
        for kind in ('mousePressed', 'mouseReleased'):
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        p.check('a press on its bare edge does nothing' if stays else '  one beside it shuts it', await p.ev(is_open) if stays else await p.until(f'!{is_open}', 10))
    await p.load(state=kept(dist('A', 'mix', mix={'weights': {'B': '1', 'C': '1'}}), normal('B'), normal('C', 4)))
    await p.do('code')
    p.check('what another is made of comes before it', re.findall(r'^([A-P]) = ', await p.ev(script), re.M), ['B', 'C', 'A'])


# ---- how sure a fit is -------------------------------------------------------------------------------
async def sure(p):
    await p.load(state=kept(normal('A'), normal('B', 3, 2), tab='fit'))
    values = await p.js("""const [d, s] = await Promise.all([import('./distributions/js/dist.js'), import('./distributions/js/sampling.js')]);
      return Array.from(s.drawSample(d.makeDistribution({ family: 'gamma', params: { k: 4, theta: 2 } }), 'random', 60, 9, 'A').values, (v) => +v.toPrecision(5));""")
    await p.set('#dsFitText', '\n'.join(map(str, values)))
    state = "document.getElementById('dsBootState').textContent"
    out = "!document.getElementById('dsBootOut').hidden"
    p.check('the card is under the fits, for the best of them, with 999 samples', [await p.ev("!document.getElementById('dsBoot').hidden && document.getElementById('dsBoot').getBoundingClientRect().height > 0"), await p.value('#dsBootWhich') == await p.ev("document.querySelector('#dsFitTable tbody input').dataset.key"), await p.value('#dsBootN'), await p.ev(out)], [True, True, '999', False])
    await p.set('#dsBootWhich', 'gamma|mle')
    await p.set('#dsBootN', '20')
    await p.press('#dsBootRun')
    p.check('too few samples are refused in words', [await p.ev(state), await p.ev("document.getElementById('dsBootN').getAttribute('aria-invalid')"), await p.ev(out)], ['Give a whole number of samples from 99 to 9,999 and a whole number as the seed.', 'true', False])
    await p.set('#dsBootN', '199')
    await p.set('#dsBootSeed', '4')
    await p.press('#dsBootRun')
    p.check('drawn and fitted', [bool(re.match(r'^199 samples of 60 values in [0-9.]+ m?s\.$', await p.ev(state))), await p.ev(out)], [True, True])
    want = await p.js(f"""const [b, f] = await Promise.all([import('./distributions/js/bootstrap.js'), import('./distributions/js/format.js')]);
      const o = b.bootstrapFit({{ family: 'gamma', method: 'mle', values: {json.dumps(sorted(values))}, samples: 199, seed: 4 }}); const F = f.fmt; const q = (x) => [F(x.estimate, 5), F(x.se, 3), `${{F(x.lo, 4)}} to ${{F(x.hi, 4)}}`];
      return {{ p: [o.p.ks, o.p.ad, o.p.cvm].map((v) => F(v, 3)), share: F(100 * o.p.ad, 2), k: q(o.params.k), theta: q(o.params.theta), median: q(o.percentiles.find((x) => x.p === 50)), p95: q(o.percentiles.find((x) => x.p === 95)) }};""")
    tests = await p.table('#dsBootTests')
    p.check('the tests\' p-values are the samples\'', [[r[0] for r in tests], [r[2] for r in tests[1:]]], [['Test', 'K–S D', 'A²', 'W²'], want['p']])
    p.check('  said in words', (await p.text('#dsBootWords')).startswith(f"{want['share']} % of the samples drawn from the fitted distribution (Gamma) lie as far from their own fits as the data do from theirs (by A²)."))
    ranges = {r[0]: r[1:] for r in await p.table('#dsBootRanges')}
    p.check('  and the ranges of the parameters and the percentiles', [ranges['k'], ranges['θ'], ranges['Median'], ranges['P95'], list(ranges)], [want['k'], want['theta'], want['median'], want['p95'], ['', 'k', 'θ', 'P1', 'P5', 'Median', 'P95', 'P99']])
    band = "document.getElementById('dsFitPlot').data.filter((t) => t.name === '95 % band').length"
    drawn = '#dsFitTable input[data-key="gamma|mle"]'
    await p.tick(drawn)
    await p.tick('input[name=dsFitPlot][value=cdf]')
    p.check('a band about the fit in the cumulative plot', await p.ev(band), 1)
    p.check('  the names of the fits still in a row over it', await p.ev("(() => { const names = [...document.querySelectorAll('#dsFitPlot .legend .traces')].map((e) => Math.round(e.getBoundingClientRect().top)); return [names.length > 2, new Set(names).size]; })()"), [True, 1])
    await p.tick(drawn, False)
    p.check('  not when that fit is not drawn', await p.ev(band), 0)
    await p.tick(drawn)
    await p.set('#dsBootWhich', 'normal|mle')
    p.check('another fit has no result yet', await p.ev(out), False)
    await p.set('#dsBootWhich', 'gamma|mle')
    p.check('  and the first still has its own', await p.ev(out))
    await p.set('#dsBootSeed', '5')
    p.check('  the report has the seed they were drawn by, not one typed since', '(Gamma, seed 4)' in await p.js('return ui.app.fitPanel.report().sure.words;'))
    await p.set('#dsBootSeed', '4')
    await p.set('#dsFitText', '\n'.join(map(str, values[:50])))
    p.check('  not beside other data', [await p.value('#dsBootWhich'), await p.ev(out)], ['gamma|mle', False])
    await p.set('#dsFitText', '\n'.join(map(str, values)))
    p.check('  and again with its own', await p.ev(out))
    # one that is not among those drawn, nor in the table: it comes into both, with its band
    await p.set('#dsBootWhich', 'normal|mle')
    of = "(() => { const t = document.getElementById('dsFitPlot').data; return t.filter((b) => b.name === '95 % band').map((b) => t.find((c) => c !== b && c.line.color === b.line.color).name); })()"
    there = "!!document.querySelector('#dsFitTable input[data-key=\"normal|mle\"]')"
    p.check('(the band is the first one\'s, and the other is not in the table)', [await p.ev(of), await p.ev(there)], [['Gamma (MLE)'], False])
    await p.press('#dsBootRun')
    p.check('as soon as samples of another are drawn, it is drawn too, and the band is about that one', [await p.ev(of), await p.ev(there)], [['Normal (MLE)'], True])
    for key in await p.ev("[...document.querySelectorAll('#dsFitTable tbody input:checked')].map((e) => e.dataset.key)"):
        await p.tick(f'#dsFitTable input[data-key="{key}"]', False)
    p.check('none need be drawn: the data are there alone', await p.ev("document.getElementById('dsFitPlot').data.map((t) => t.name)"), ['data'])

    # a long run beside other work: stopped, or ended by other data, and nothing waits for it. A family fitted by a search
    # takes long enough to be watched
    await p.set('#dsBootWhich', 'studentt|mle')
    await p.set('#dsBootN', '9999')
    started = ('#dsBootState', 'of 9,999 samples', "document.getElementById('dsBootRun').click();")
    running = "!document.getElementById('dsBootStop').hidden && document.getElementById('dsBootRun').disabled && !document.getElementById('dsBootProgress').hidden"
    p.check('a long run says how far it has come', await p.when(*started, f'return {running};'))
    await p.press('#dsBootStop')
    p.check('Stop ends it', [await p.ev(state), await p.ev(running)], ['Stopped.', False])
    p.check('(another)', await p.when(*started))
    beside = await p.when('#dsList .ds-item.active .ds-item-desc', '^n = 10,000', f"""document.querySelector('.ds-tabs [data-tab="calc"]').click();
      {p.setting('#dsCalcMcExpr', 'A + B')} document.querySelector('[data-on-click="ds:mcAdd"]').click();""",
                          """document.querySelector('.ds-tabs [data-tab="fit"]').click(); return !document.getElementById('dsBootStop').hidden;""")
    p.check('a Monte Carlo is drawn while it runs', beside)
    await p.put('#dsFitText', '\n'.join(map(str, values[:40])))
    p.check('other data end it at once', [await p.ev(state), await p.ev(running)], ['', False])
    await p.settled()
    p.check('  and are fitted, with no word of the old run', [await p.text('#dsFitParse'), await p.ev(out), await p.ev(state)], ['40 values read.', False, ''])
    # counts
    await p.set('#dsFitText', '3 5 2 4 4 6 1 3 2 5 4 3 7 2 3 4 5 3 2 4 3 6 4 3 5 2 1 4 3 5')
    await p.set('#dsBootWhich', 'poisson|mle')
    await p.set('#dsBootN', '99')
    await p.press('#dsBootRun')
    p.check('counts are read against the chi-square', [[r[0] for r in await p.table('#dsBootTests')], '(by χ²)' in await p.text('#dsBootWords')], [['Test', 'K–S D', 'χ²'], True])
    # a number of trials that is given is given to the samples' fits too
    await p.set('#dsFitTrials', '12')
    await p.set('#dsBootWhich', 'binomial|mle')
    await p.press('#dsBootRun')
    want = await p.js("""const [b, f] = await Promise.all([import('./distributions/js/bootstrap.js'), import('./distributions/js/format.js')]);
      const values = document.getElementById('dsFitText').value.split(' ').map(Number).sort((x, y) => x - y); const F = f.fmt;
      return [12, undefined].map((trials) => { const { p, n } = b.bootstrapFit({ family: 'binomial', method: 'mle', values, samples: 99, seed: 4, trials }).params; return [p, n].map((q) => [F(q.estimate, 5), F(q.se, 3), `${F(q.lo, 4)} to ${F(q.hi, 4)}`]); });""")
    ranges = {r[0]: r[1:] for r in await p.table('#dsBootRanges')}
    p.check('a binomial of 12 trials is fitted as one, its samples too', [[ranges.get('p'), ranges.get('n')], want[0] != want[1]], [want[0], True])


# ---- a distribution from percentiles ------------------------------------------------------------------
async def percentiles(p):
    await p.load(state=kept(normal('A'), tab='fit'))
    shown = "['dsFitValues', 'dsFitPoints', 'dsPointsResults'].map((id) => document.getElementById(id).getClientRects().length > 0)"
    await p.press('[aria-label="What the families are fitted to"] label:nth-child(2)')
    p.check('the Fit tab has a side for percentiles', [await p.ev(shown), await p.text('#dsPointsRead')], [[False, True, False], 'No percentiles yet.'])
    await p.press('[data-on-click="ds:pointsExample"]')
    p.check('the example is read and fitted', [await p.ev(shown), await p.text('#dsPointsRead'), await p.value('#dsPointsText')], [[False, True, True], '3 percentiles read.', '5 2\n50 10\n95 40'])
    few = (await p.table('#dsPointsTable'))[1:]
    all_of = await p.text('#dsPointsMore')
    p.check('  the table begins with the ten nearest, and says how many there are', [[r[1] for r in few], bool(re.fullmatch(r'Show all \d\d families( and the \d+ that could not be fitted)?', all_of))], [[str(i) for i in range(1, 11)], True])
    await p.press('#dsPointsMore button')
    head, *rows = await p.table('#dsPointsTable')
    fitted = [r for r in rows if r[1]]
    p.check('  asked for, all of them, the same ones first', [rows[:10] == few, all_of.startswith(f'Show all {len(fitted)} families'), await p.text('#dsPointsMore'), await p.ev("document.activeElement.dataset.onClick")], [True, True, 'Only the 10 nearest', 'ds:pointsAllFits'])
    p.check('  a row for each family, the percentiles given at the head', [head[4:8], len(fitted) > 15], [['Off by (% points)', 'P5, given 2', 'P50, given 10', 'P95, given 40'], True])
    off = [float(r[4]) for r in fitted]
    p.check('  nearest first, those that go through them all off by 0', [off == sorted(off), fitted[0][4:8]], [True, ['0', '2', '10', '40']])
    log = next(r for r in fitted if r[2] == 'Lognormal')
    p.check('  each with its own values there', [near(log[5], 10 * (math.exp(-Z95 * 0.89869085948274) * math.exp(2.290308351335342) / 10), 1e-4), near(log[7], math.exp(2.290308351335342 + Z95 * 0.89869085948274), 1e-4), near(log[4], 0.9590038589539976, 1e-3)], [True, True, True])
    plot = "document.getElementById('dsPointsPlot')"
    p.check('  the first three drawn, with the percentiles given', await p.ev(f"[{plot}.data.length, {plot}.data[3].x, {plot}.data[3].y]"), [4, [2, 10, 40], [0.05, 0.5, 0.95]])
    await p.tick('#dsPointsTable input[data-family="lognormal"]')
    p.check('  one more when it is ticked', await p.ev(f"[{plot}.data.length, {plot}.data[3].name, document.querySelectorAll('#dsPointsPlot .legend .traces').length]"), [5, 'Lognormal', 5])
    await p.set('#dsPointsText', '5 2\n50 10\n95 41')
    p.check('  the same ones when the percentiles are others', await p.ev(f"[{plot}.data.length, {plot}.data[3].name, {plot}.data[4].x]"), [5, 'Lognormal', [2, 10, 41]])
    await p.ev(p.setting('#dsPointsText', '5 2\n50 10\n95 40') + "document.querySelector('[data-on-click=\"ds:pointsAddBest\"]').click();")
    await p.settled()
    p.check('  and a fit to those there were before is not added', [await p.letters(), await p.ev(f'{plot}.data[4].x')], ['A', [2, 10, 40]])
    await p.tick('#dsPointsLogX')
    p.check('  on a logarithmic axis when asked', await p.ev(f'{plot}.layout.xaxis.type'), 'log')

    await p.press('#dsPointsTable [data-family="lognormal"][data-on-click="ds:pointsAdd"]')
    p.check('one is added under its name', [await p.letters(), await p.text('#dsList .ds-item.active .ds-item-name')], ['AB', 'BLognormal (percentiles)'])
    p.check('  the one in the table', [near(await p.of('D.quantile(0.05)'), log[5], 1e-4), near(await p.of('D.isf(0.05)'), log[7], 1e-4)], [True, True])
    p.check('  and says where it came from', await p.text('#dsFitInfo'), 'Fitted to 3 percentiles, 0.96 percentage points off them.')
    await p.press('[data-on-click="ds:pointsAddBest"]')
    p.check('the nearest is the first in the table, goes through them all and says so', [await p.text('#dsList .ds-item.active .ds-item-name'), await p.of('[D.quantile(0.05), D.quantile(0.5), D.isf(0.05)].map((v) => +v.toPrecision(9))'), await p.text('#dsFitInfo')], [f'C{fitted[0][2]} (percentiles)', [2, 10, 40], 'Fitted to 3 percentiles, going through them all.'])
    far = fitted[-1][2]
    await p.ev(f"[...document.querySelectorAll('#dsPointsTable tbody tr')].find((r) => r.cells[2].textContent === {json.dumps(far)}).querySelector('input').click()")
    await p.settled()
    await p.press('#dsPointsMore button')
    p.check('the ten nearest again, and one further off that is drawn', [[r[1], r[2]] for r in (await p.table('#dsPointsTable'))[1:]], [r[1:3] for r in fitted if int(r[1]) <= 10 or r[2] == far])
    await menu(p, 'dsFitExport', 'fitCsv')
    csv = (await p.saved('percentile-fits.csv') or '').lstrip('\ufeff')
    p.check('the table as CSV, with every family', [csv.startswith('"Rank","Family","Parameters"'), csv.count('"Lognormal"'), len(csv.strip().splitlines()) - 1], [True, 1, len(rows)])

    # what is wrong with them, and the decimal comma
    for typed, words in (('5 2', 'at least two percentiles'), ('5 2\n50 1', 'The values must rise with the per cent'), ('5 2\n5 3', 'The 5 % value is given twice.'), ('0 2\n50 3', 'Every percentile must lie between 0 and 100.')):
        await p.set('#dsPointsText', typed)
        p.check(f'refused: {words}', [words in await p.text('#dsPointsRead'), (await p.ev(shown))[2]], [True, False])
    await p.set('#dsPointsText', '5;2,5\n50;10,5\n95;40,5')
    p.check('commas that look like decimal marks are said to', 'The commas look like decimal marks: tick decimal comma.' in await p.text('#dsPointsRead'))
    await p.tick('#dsPointsComma')
    p.check('  ticked, they are', [await p.text('#dsPointsRead'), (await p.table('#dsPointsTable'))[0][5]], ['3 percentiles read.', 'P5, given 2.5'])
    await p.load()
    p.check('kept for the next visit', [await p.ev(shown), await p.value('#dsPointsText'), (await p.table('#dsPointsTable'))[0][5]], [[False, True, True], '5;2,5\n50;10,5\n95;40,5', 'P5, given 2.5'])
    await p.press('[data-on-click="ds:pointsClear"]')
    p.check('Clear empties it, with the keyboard in it', [await p.ev(shown), await p.text('#dsPointsRead'), await p.ev('document.activeElement.id')], [[False, True, False], 'No percentiles yet.', 'dsPointsText'])
    await p.tab('sample')
    await p.do('sampleToFit')
    p.check('a sample sent to the Fit tab: its side for values, and what they are', [await p.ev(shown), bool(re.match(r'1,000 draws of A.* \(.*, seed 1\): 1,000 values read\.$', await p.text('#dsFitParse')))], [[True, False, False], True])
    await p.press('[aria-label="What the families are fitted to"] label:nth-child(2)')
    await p.press('[aria-label="What the families are fitted to"] label:nth-child(1)')
    p.check('and back to values', await p.ev(shown), [True, False, False])


# ---- mixtures, and which input matters ------------------------------------------------------------------
async def mixture(p):
    await p.load(state=kept(normal('A'), normal('B', 5, 1), family('C', 'poisson', 'rate', {'lambda': 4})))
    weight = '[data-path="mix.weights.{}"]'.format
    shares = "Object.fromEntries([...document.querySelectorAll('#dsMix [data-share]')].map((s) => [s.dataset.share, s.textContent]))"
    await p.do('add')
    await p.set('#dsFamily', 'kind:mix')
    p.check('a mixture starts with the first two in equal parts', [await p.text('#dsList .ds-item.active .ds-item-name'), await p.ev(shares), await p.stat('mean')], ['DMixture of A and B', {'A': '50 %', 'B': '50 %', 'C': ''}, 2.5])
    p.check('  a half of each', [await p.value(weight(l)) for l in 'ABC'], ['0.5', '0.5', ''])
    await p.set(weight('A'), '3')
    await p.set(weight('B'), '1')
    p.check('its weights are taken in proportion', [await p.ev(shares), near(await p.stat('mean'), 1.25, 1e-12), near(await p.stat('sd'), math.sqrt(1 + 0.75 * 0.25 * 25), 1e-12)], [{'A': '75 %', 'B': '25 %', 'C': ''}, True, True])
    p.check('  and the list says them', await p.desc(), '75 % A, 25 % B; mean 1.25, SD 2.385')
    p.check('  its density is theirs, weighted', near(await p.of('D.pdf(1)'), (0.75 * math.exp(-0.5) + 0.25 * math.exp(-8)) / math.sqrt(2 * math.pi), 1e-12))
    p.check('  and it is drawn', await p.ev("document.getElementById('dsPlotTop').data.some((t) => t.name === 'D: Mixture of A and B' && t.x.length > 50)"))
    for typed, words in (('-1', 'The weight of B is below zero.'), ('x', 'The weight of B is not a number.')):
        await p.set(weight('B'), typed)
        p.check(f'a weight of {typed} is refused', [await p.error(), await p.ev(f"document.querySelector('{weight('B')}').getAttribute('aria-invalid')")], [words, 'true'])
    await p.set(weight('B'), '')
    await p.set(weight('A'), '')
    p.check('no weight at all: what to do', await p.error(), 'Give a weight to at least one distribution.')
    await p.set(weight('A'), '1')
    await p.set(weight('C'), '1')
    p.check('counts and measurements do not mix', 'discrete' in await p.error())
    await p.set(weight('C'), '')
    await p.set(weight('B'), '1')

    # it follows its parts, and what is not made of them stays as it is
    await p.press('#dsList .ds-item:nth-child(2) .ds-item-main')
    await p.js("window.__was = new Map(ui.items().map((it) => [it.letter, it.D]));")
    same = "return ui.items().filter((it) => it.D === window.__was.get(it.letter)).map((it) => it.letter).join('');"
    await p.set('#dsNote', 'measured')
    await p.set('#dsPmax', '99')
    p.check('a note and another axis: every distribution is the one it was', await p.js(same), 'ABCD')
    await p.set('[data-path="values.mu-sigma.mu"]', '9')
    p.check('a part changed changes it', await p.stat('mean', 'D'), 4.5)
    p.check('  and nothing else is made again', await p.js(same), 'AC')
    p.check('  the curves are of the new one', await p.js("const [b] = ui.items().filter((it) => it.letter === 'B'); const t = document.getElementById('dsPlotTop').data.find((x) => x.name.startsWith('B:') && x.x.length > 50); return [Math.max(...t.y) === t.y[t.x.reduce((k, x, i) => (Math.abs(x - 9) < Math.abs(t.x[k] - 9) ? i : k), 0)], t.y.every((y, i) => y === b.D.pdf(t.x[i]))];"), [True, True])
    await p.set('#dsPmax', '99.9')
    await p.press('#dsList .ds-item:nth-child(2) .ds-remove')
    await p.press('#dsList .ds-item:last-child .ds-item-main')
    p.check('a part removed is named', [await p.error(), await p.text(f'#dsMix label:has({weight("B")}) .ds-mix-name')], ['There is no distribution B any more: empty its weight, or bring it back with Undo.', ' B: removed'])
    await p.press('#dsUndo')
    p.check('  and comes back with Undo', await p.stat('mean', 'D'), 4.5)

    # one of another, and not of itself
    await p.do('add')
    await p.set('#dsFamily', 'kind:mix')
    await p.set(weight('B'), '')
    await p.set(weight('A'), '1')
    await p.set(weight('D'), '1')
    p.check('a mixture can be a part of another', near(await p.stat('mean'), 2.25, 1e-12))
    await p.press('#dsList .ds-item:nth-child(4) .ds-item-main')
    p.check('  but not of one it is made of', await p.ev("[...document.querySelectorAll('#dsMix [data-share]')].map((s) => s.dataset.share).join('')"), 'ABC')

    # which input matters
    await p.do('add')
    await p.set('#dsFamily', 'kind:mc')
    await p.set('#dsMcExpr', 'B - 3 * A')
    bars = "[...document.querySelectorAll('#dsMcInputs .ds-input-row')].map((r) => [r.children[0].textContent, r.querySelector('i').className, parseFloat(r.children[2].textContent.replace('−', '-')), parseFloat(r.querySelector('i').style.width)])"
    got = await p.ev(bars)
    p.check('a Monte Carlo result says which input matters, the strongest first', [[g[:2] for g in got], got[0][2] < -0.9, 0.2 < got[1][2] < 0.4], [[['A: Normal', 'neg'], ['B: Normal', '']], True, True])
    p.check('  with bars as long as they are strong', [abs(g[3] - 50 * abs(g[2])) <= 1 for g in got], [True, True])
    p.check('  and an (i)', await p.ev("!!document.querySelector('#dsMcInputs .info-btn')"))
    await p.set('#dsMcExpr', 'B - Q')
    p.check('  and nothing where there is no result', await p.ev("document.getElementById('dsMcInputs').getClientRects().length"), 0)

    # what a file can hold: one made of another that comes after it, and two that are made of one another
    mixed = lambda letter, **weights: dist(letter, 'mix', mix={'weights': weights})
    await p.load(state=kept(mixed('A', B='1', D='1'), mixed('B', C='1', D='3'), normal('C'), normal('D', 4, 1)))
    p.check('a mixture of one further down the list', [await p.error(), near(await p.stat('mean', 'A'), 3.5, 1e-12)], ['', True])
    await p.load(state=kept(mixed('A', B='1'), mixed('B', A='1', C='1'), normal('C')))
    p.check('two that are made of one another say so', [await p.error(), await p.stat('mean', 'C')], ['The mixture is a part of itself, through another distribution.', 0])


# ---- rank correlations ----------------------------------------------------------------------------------
async def together(p):
    await p.load(state=kept(normal('A'), family('B', 'lognormal', 'gm-gsd', {'gm': 10, 'gsd': 2}), family('C', 'uniform', 'a-b', {'a': 0, 'b': 1}), dist('D', 'mc', mc={'expr': 'A + 2 * C', 'n': '4000'}), tab='sample'))
    table = "[...document.querySelectorAll('#dsSampleTable tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))"
    preview = "[...document.querySelectorAll('#dsSamplePreview tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))"
    apart, first = await p.ev(table), await p.ev(preview)
    sd = await p.stat('sd', 'D')
    p.check('closed, it says that every one is drawn by itself', [await p.ev("document.getElementById('dsCorrBox').open"), await p.text('#dsCorrCount')], [False, 'none: every distribution is drawn by itself'])
    await p.press('#dsCorrBox summary')
    await p.press('#dsCorrAdd')
    value = "#dsCorrList input[data-i='{}']".format
    had = "[...document.querySelectorAll('[data-had]')].map((e) => e.textContent)"
    p.check('a pair is added, with the keyboard in its number', [await p.ev("[...document.querySelectorAll('#dsCorrList select')].map((s) => s.value).join('')"), await p.ev(f"document.activeElement === document.querySelector(\"{value(0)}\")"), await p.ev(had)], ['AB', True, ['give a number from −1 to 1']])
    p.check('  and nothing is red before it is given', await p.ev(f"document.querySelector(\"{value(0)}\").getAttribute('aria-invalid')"), 'false')
    await p.type('0.8')
    got = await p.ev(had)
    p.check('the draws have it, and the keyboard is still in the number', [len(got), abs(float(got[0].replace('the draws have ', '')) - 0.8) < 0.03, await p.text('#dsCorrCount'), await p.ev(f"document.activeElement === document.querySelector(\"{value(0)}\")")], [1, True, '1 pair', True])
    now, then = await p.ev(table), await p.ev(preview)
    p.check('  each distribution\'s draws are the ones they were', now == apart)
    p.check('  the second\'s in another order, the others\' not', [[r[1] for r in then] == [r[1] for r in first], [r[2] for r in then] == [r[2] for r in first], [r[3] for r in then] == [r[3] for r in first]], [True, False, True])

    # what cannot be
    await p.press(value(0))
    await p.ev(f'document.querySelector("{value(0)}").select()')
    await p.type('2')
    p.check('a number past 1 is refused beside it', [await p.ev(had), await p.ev(f"document.querySelector(\"{value(0)}\").getAttribute('aria-invalid')"), await p.text('#dsCorrCount')], [['must be a number from −1 to 1'], 'true', 'none: every distribution is drawn by itself'])
    await p.set(value(0), '0.9')
    await p.press('#dsCorrAdd')
    await p.type('0.9')
    p.check('the next pair is another one', await p.ev("[...document.querySelectorAll('#dsCorrList select')].map((s) => s.value).join('')"), 'ABAC')
    note = "(() => { const e = document.getElementById('dsCorrNote'); return e.getClientRects().length ? e.textContent.replace(/−/g, '-') : ''; })()"
    p.check('two that cannot hold while the third counts as uncorrelated: what is used, and what would let them', await p.ev(note),
            'These cannot all hold while the pair B and C, which has no number here, counts as uncorrelated. The nearest that can are used: A and B 0.729, for 0.9; A and C 0.729, for 0.9. They would with B and C at 0.81 as well.')
    p.check('  and the draws have what is used', [abs(float(h.replace('the draws have ', '')) - 0.729) < 0.03 for h in await p.ev(had)], [True, True])
    await p.press('#dsList .ds-item:last-child .ds-item-main')
    p.check('  which a Monte Carlo of them says too', 'Drawn with the rank correlations of the Sample tab: A and B 0.729 (0.9 asked for); A and C 0.729 (0.9 asked for).' in (await p.text('#dsMcInputs') or ''))
    await p.press('#dsCorrAdd')
    third = '#dsCorrList .ds-corr-row:nth-child(3) select[data-key="{}"]'.format
    await p.set(third('a'), 'B')
    await p.set(third('b'), 'C')
    await p.set(value(2), '0.81')
    got = [float(h.replace('the draws have ', '')) for h in await p.ev(had)]
    p.check('given that number, they all hold', [await p.ev(note), [abs(g - w) < 0.03 for g, w in zip(got, (0.9, 0.9, 0.81))]], ['', [True, True, True]])
    p.check('a Monte Carlo of them follows', [await p.stat('sd', 'D') > 1.2 * sd, 'Drawn with the rank correlations of the Sample tab: A and B 0.9; A and C 0.9; B and C 0.81.' in (await p.text('#dsMcInputs') or '')], [True, True])
    await p.set(value(2), '-0.9')
    said = await p.ev(note)
    p.check('three that contradict one another by themselves: only what is used', bool(re.match(r'^These cannot all hold at once: no draws have them together\. The nearest that can are used: A and B 0\.\d+, for 0\.9; A and C 0\.\d+, for 0\.9; B and C -0\.\d+, for -0\.9\.$', said)), True)
    used = [float(x) for x in re.findall(r'(-?0\.\d+), for', said)]
    p.check('  and the draws have that', [abs(float(h.replace('the draws have ', '').replace('−', '-')) - u) < 0.05 for h, u in zip(await p.ev(had), used)], [True, True, True])
    await p.set('#dsCorrList .ds-corr-row:nth-child(2) input', '0.2')
    await p.press('#dsCorrList .ds-corr-row:nth-child(3) .ds-remove')
    p.check('one taken away', [await p.ev("document.querySelectorAll('.ds-corr-row').length"), await p.ev(note), await p.ev('document.activeElement.id')], [2, '', 'dsCorrAdd'])

    # in the Excel file, after a reload, and with one of them gone
    await menu(p, 'dsSampleExport', 'sampleExcel')
    name = 'samples-random-n1000-seed1.xlsx'
    p.check('the Excel file has them among its settings', await p.until(f"window.__saved.some((s) => s.name === '{name}')") and await p.ev(f"""(async () => {{
      const zip = await JSZip.loadAsync(window.__saved.find((s) => s.name === '{name}').blob);
      const all = (await Promise.all(Object.keys(zip.files).filter((f) => /xl\\/(worksheets\\/sheet2|sharedStrings)/.test(f)).map((f) => zip.file(f).async('string')))).join(' ');
      return [all.includes('Rank correlation of A and B, asked for'), all.includes('Rank correlation of A and C, asked for')]; }})()"""), [True, True])
    before = await p.ev(preview)
    await p.load()
    p.check('kept for the next visit, the same draws again', [await p.ev("document.getElementById('dsCorrBox').open"), await p.text('#dsCorrCount'), await p.ev(preview) == before], [True, '2 pairs', True])
    await p.press('#dsList .ds-item:nth-child(3) .ds-remove')
    p.check('a pair with one that is removed says so', [(await p.ev(had))[1], await p.ev("document.querySelectorAll('#dsCorrList select')[3].selectedOptions[0].textContent"), await p.text('#dsCorrCount')], ['there is no distribution C', 'C (removed)', '1 pair'])
    add = "document.getElementById('dsCorrAdd').disabled"
    two = await p.ev(add)
    for letter in 'DB':
        await p.ev(f"[...document.querySelectorAll('#dsList .ds-item')].find((e) => e.querySelector('.ds-item-name').textContent.startsWith('{letter}')).querySelector('.ds-remove').click()")
        await p.settled()
    one = await p.ev(add)
    await p.do('add')
    p.check('with one distribution there is no pair to add', [two, one, await p.ev(add)], [False, True, False])


# ---- the families by their shapes ---------------------------------------------------------------------------
async def shapes(p):
    await p.load()
    cards = "[...document.querySelectorAll('#dsPickGrid .ds-pick')].filter((b) => b.getClientRects().length).map((b) => b.dataset.value)"
    is_open = "document.getElementById('dsPicker').open"
    where = 'document.activeElement.dataset.value'
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    p.check('Browse opens a card for every family and for each kind that is none', [await p.ev(is_open), len(await p.ev(cards)), (await p.ev(cards))[-4:]], [True, 42, ['kind:empirical', 'kind:table', 'kind:mix', 'kind:mc']])
    p.check('  each with its shape', await p.ev("[...document.querySelectorAll('#dsPickGrid .ds-pick')].filter((b) => !(b.querySelector('path') && b.querySelector('path').getBoundingClientRect().width > 40)).map((b) => b.dataset.value)"), [])
    marked = "(() => { const c = document.querySelector('#dsPickGrid [aria-current]'), r = c.getBoundingClientRect(), g = document.getElementById('dsPickGrid').getBoundingClientRect(); return [c.dataset.value, r.top >= g.top - 1 && r.bottom <= g.bottom + 1]; })()"
    p.check('  the one there is marked and in view', await p.ev(marked), ['lognormal', True])
    p.check('  and the keyboard in the search', await p.ev('document.activeElement.id'), 'dsPickSearch')
    await p.type('waiting')
    some = await p.ev(cards)
    p.check('a word finds the families it is said of', [0 < len(some) < 10, 'exponential' in some], [True, True])
    await p.set('#dsPickSearch', 'no such thing')
    p.check('  or says that it finds none', [await p.ev(cards), await p.ev("document.getElementById('dsPickNone').getClientRects().length > 0")], [[], True])
    await p.set('#dsPickSearch', '')
    await p.press('#dsPickGroups label:has([value="none"])')
    p.check('a group shows its own', len(await p.ev(cards)), 4)
    await p.press('#dsPickGroups label:nth-child(1)')
    p.check('  and All shows them all again', len(await p.ev(cards)), 42)

    # by the keys
    await p.press('#dsPickSearch')
    order = await p.ev(cards)
    await p.key('ArrowDown')
    a = await p.ev(where)
    await p.key('ArrowRight')
    b = await p.ev(where)
    await p.key('End')
    c = await p.ev(where)
    await p.key('Home')
    await p.key('ArrowDown')
    below = await p.ev("(() => { const [a, b] = [document.querySelector('#dsPickGrid .ds-pick'), document.activeElement].map((x) => x.getBoundingClientRect()); return [Math.abs(a.left - b.left) < 1, b.top >= a.bottom, b.top < a.bottom + a.height / 2]; })()")
    p.check('Down goes to the card below', below, [True, True, True])
    await p.key('Home')
    await p.key('ArrowUp')
    p.check('the arrows go through the cards and back to the search', [a, b, c, await p.ev('document.activeElement.id')], [order[0], order[1], 'kind:mc', 'dsPickSearch'])
    m, s = await p.stat('mean'), await p.stat('sd')
    await p.set('#dsPickSearch', 'weibull')
    await p.key('Enter')
    p.check('Enter in the search takes the first found', [await p.ev(is_open), await p.value('#dsFamily'), near(await p.stat('mean'), m, 1e-8), near(await p.stat('sd'), s, 1e-8)], [False, 'weibull', True, True])
    p.check('  with the keyboard back on the family', await p.ev('document.activeElement.id'), 'dsFamily')
    p.check('  one step to take back', (await undo_words(p))[0], 'Undo: A: Weibull, family changed')

    # in the dark, drawn again
    colour = "document.querySelector('#dsPickGrid .ds-pick path:last-child').getAttribute('stroke')"
    light = await p.ev(colour)
    await p.ev("document.documentElement.classList.contains('ds-full') || document.getElementById('dsFull').click()")
    await p.settled()
    await p.press('.ds-tabbar .theme-toggle')
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    p.check('in the dark they have the dark colours', [light, await p.ev(colour)], ['#2a78d6', '#3987e5'])
    await p.press('#dsPickGrid [data-value="kind:table"]')
    p.check('a card pressed is the choice', [await p.ev(is_open), await p.value('#dsFamily')], [False, 'kind:table'])
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    await p.press('#dsPickGroups label:has([value="Bounded"])')
    await p.press('#dsPicker [data-on-click="ds:dialogClose"]')
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    p.check('opened again: all of them, whatever group was chosen', [len(await p.ev(cards)), await p.ev("document.querySelector('input[name=dsPickGroup]:checked').value")], [42, ''])
    await p.ev("document.getElementById('dsPickGrid').scrollTop = 0")
    p.check('  (the one that is the family now, far down, out of view)', await p.ev(marked), ['kind:table', False])
    await p.press('#dsPicker [data-on-click="ds:dialogClose"]')
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    p.check('  and in view when they are opened again', await p.ev(marked), ['kind:table', True])


# ---- the keys, and that nothing hidden shows ------------------------------------------------------------------
async def keys(p):
    await p.load()
    tab = "[document.querySelector('.ds-tabs .active').dataset.tab, document.activeElement.dataset.tab, [...document.querySelectorAll('.ds-tabs [role=tab]')].filter((b) => b.tabIndex === 0).length, document.querySelectorAll('.ds-pane:not([hidden])').length]"
    await p.press('#tab-chart')
    await p.key('ArrowRight')
    p.check('the arrows go along the tabs', await p.ev(tab), ['stats', 'stats', 1, 1])
    await p.key('End')
    p.check('  End to the last', await p.ev(tab), ['help', 'help', 1, 1])
    await p.key('ArrowRight')
    p.check('  and round it', await p.ev(tab), ['chart', 'chart', 1, 1])
    await p.key('ArrowLeft')
    await p.key('Home')
    p.check('  Home to the first', await p.ev(tab), ['chart', 'chart', 1, 1])

    gm = '[data-path="values.gm-gsd.gm"]'
    await p.press(gm)
    await p.key('ArrowUp')
    p.check('up in a number: one more in its last figure, and the distribution with it', [await p.value(gm), near(await p.stat('median'), 11, 1e-12)], ['11', True])
    await p.key('ArrowDown', SHIFT)
    p.check('  with Shift, ten less', await p.value(gm), '1')
    await p.set(gm, '0.25')
    await p.key('ArrowDown', times=2)
    p.check('  in the figure it ends with', await p.value(gm), '0.23')
    p.check('  all of it one step', (await undo_words(p))[0], 'Undo: A: Lognormal, parameters changed')
    await p.press('#dsPmin')
    await p.key('ArrowUp')
    p.check('  in the chart\'s own fields too', await p.value('#dsPmin'), '0.2')
    await p.press('#dsCalled')
    await p.type('5')
    await p.key('ArrowUp')
    p.check('  and not in a name', await p.value('#dsCalled'), '5')

    await p.press('#tab-fit')
    await p.do('fitExample')
    await p.do('fitMeasures')
    await p.ev("document.querySelector('#dsFitTable th[data-criterion=bic]').focus()")
    await p.key('Enter')
    sorted_by = "[document.querySelector('#dsFitTable th[aria-sort]').textContent, document.querySelector('#dsFitTable th[aria-sort]').getAttribute('aria-sort'), document.activeElement.dataset.criterion, document.getElementById('dsFitCriterion').value]"
    p.check('Enter on a column\'s heading ranks by it, and keeps the keyboard there', await p.ev(sorted_by), ['BIC', 'ascending', 'bic', 'bic'])
    bic = [float(r[7]) for r in (await p.table('#dsFitTable'))[1:] if r[1]]
    p.check('  in that order', bic, sorted(bic))
    await p.ev("document.querySelector('#dsFitTable th[data-criterion=logL]').focus()")
    await p.key(' ')
    p.check('  the likelihood from the highest', await p.ev(sorted_by), ['Log L', 'descending', 'logL', 'logL'])

    # nothing that is hidden is seen, on any tab, and nothing has a tooltip that has an (i)
    seen = "[...document.querySelectorAll('#dsRoot [hidden]')].filter((e) => e.getClientRects().length).map((e) => e.id || e.className || e.tagName)"
    await p.tick('input[name=dsFitPlot][value=qq]')
    for name in ('chart', 'stats', 'sample', 'fit', 'calc', 'help'):
        await p.tab(name)
        p.check(f'{name}: nothing hidden is seen', await p.ev(seen), [])
    titled = "[...document.querySelectorAll('.ds-list-actions [title], .ds-menu [title], .ds-pop [title], .ds-dialog [title], #dsBoot [title], #dsFitPoints [title], .ds-corr [title], .ds-toolbar [title], #dsEditor [title]')].filter((e) => !e.closest('.info-btn') && !e.matches('.info-btn')).map((e) => e.outerHTML.slice(0, 80))"
    for kind in ('kind:mix', 'kind:mc', 'kind:empirical', 'kind:table', 'gamma'):
        await p.set('#dsFamily', kind)
        a = await p.ev('KvotInfo.audit()')
        p.check(f'{kind}: every (i) has its words and its place in the Help, and nothing a tooltip', [a['noTopic'], a['brokenMore'], a['inSummary'], await p.ev(titled), await p.ev(seen)], [[], [], [], [], []])


# ---- a phone -------------------------------------------------------------------------------------------------------
async def phone(p):
    await p.size(390, 664, mobile=True)
    await p.load(state=kept(*ALL_KINDS, chart={'markMean': True}))
    # the page and whatever is cut off at its edges
    sideways = ("Math.max(...[document.documentElement, ...document.querySelectorAll('.content, .ds-side, .ds-side-scroll, .ds-pane:not([hidden])')]"
                ".filter((e) => e.getClientRects().length).map((e) => e.scrollWidth - e.clientWidth))")
    box = "(() => {{ const r = document.querySelector('{}').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }})()"
    p.check('the distributions are a tab of their own, the first', await p.ev("[...document.querySelectorAll('.ds-tabs [role=tab]')].filter((b) => b.offsetParent).map((b) => b.dataset.tab)"), ['dists', 'chart', 'stats', 'sample', 'fit', 'calc', 'help'])
    p.check('the chart comes first, and how it is drawn under it', await p.ev("document.querySelector('#pane-chart > .quiet').getBoundingClientRect().top > document.getElementById('dsPlotBottom').getBoundingClientRect().bottom - 1"))
    p.check('  with the column of distributions out of sight', await p.ev("document.querySelector('.ds-side-scroll').getClientRects().length"), 0)
    await p.press('#tab-dists')
    p.check('opened, they are there with a small picture of them all', [await p.ev("document.querySelector('.ds-side-scroll').getClientRects().length > 0"), await p.ev("document.querySelectorAll('.ds-pane:not([hidden])').length"), await p.ev("document.querySelectorAll('#dsPreview svg path').length") >= 7, await p.ev("document.getElementById('dsPreview').getBoundingClientRect().height > 60")], [True, 0, True, True])
    shape = await p.ev("document.querySelector('#dsPreview svg').innerHTML")
    await p.set('[data-path="values.mu-sigma.mu"]', '8')
    p.check('  that follows what is typed', await p.ev("document.querySelector('#dsPreview svg').innerHTML") != shape)
    p.check('  no sideways scroll', await p.ev(sideways), 0)
    # each kind's editor, and what lies in the boxes that are shut
    named = set()
    for i, kind in enumerate(('a family', 'a shift', 'bounds', 'counts', 'data', 'a table', 'a mixture', 'a Monte Carlo'), 1):
        await p.press(f'#dsList .ds-item:nth-child({i}) .ds-item-main')
        await p.ev("for (const d of document.querySelectorAll('#dsEditor details')) d.open = true")
        p.check(f'  nor in the editor of {kind}', await p.ev(sideways), 0)
        # an iPhone offers to fill in a person where the word name is by a field, whatever autocomplete says
        named |= set(await p.ev("[...document.querySelectorAll('.ds input:not([type=checkbox], [type=radio], [type=file])')].filter((e) => /name/i.test(e.id) || /\\bname\\b/i.test([e.placeholder, e.getAttribute('aria-label'), e.parentElement.textContent].join(' '))).map((e) => e.id || e.dataset.path)"))
    p.check('no field is taken for a person\'s name', named, set())
    await p.press('[popovertarget="dsFileMenu"]')
    m = await p.ev(box.format('#dsFileMenu'))
    p.check('a menu keeps inside the window', m[0] >= 0 and m[1] >= 0 and m[2] <= 390 and m[3] <= 664)
    await p.press('#dsFileMenu [data-on-click="ds:code"]')
    p.check('a window takes the whole screen', await p.ev(box.format('#dsCode')), [0, 0, 390, 664])
    await p.press('#dsCode [data-on-click="ds:dialogClose"]')
    await p.press('#dsEditor [data-on-click="ds:pick"]')
    p.check('  the families too', await p.ev(box.format('#dsPicker')), [0, 0, 390, 664])
    phone_like = await p.ev("matchMedia('(hover: none) and (pointer: coarse)').matches")     # Safari's engine on a Mac always has a mouse
    if phone_like:
        p.check('  and the keyboard does not cover them', await p.ev("document.activeElement.id === 'dsPickSearch'"), False)
    p.check('  with two cards or more beside each other', await p.ev("(() => { const [a, b] = document.querySelectorAll('#dsPickGrid .ds-pick'); return a.offsetTop === b.offsetTop; })()"))
    await p.press('#dsPicker [data-on-click="ds:dialogClose"]')
    await p.press('#dsList .ds-item:nth-child(5) .ds-item-main')
    await p.press('#dsToFit')
    p.check('data handed from there to the Fit tab open it', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), await p.text('#dsFitParse'), await p.ev("document.getElementById('dsFitText').getClientRects().length > 0")], ['fit', 'ten values: 10 values read.', True])
    await p.press('#tab-dists')
    # the line that says what was done
    foot = "(() => { const e = document.querySelector('.ds-toast'), r = e.getBoundingClientRect(), s = getComputedStyle(e); return s.boxShadow === 'none' ? null : [Math.round(r.bottom) <= innerHeight && r.top > innerHeight - 90, r.left >= 0 && r.right <= innerWidth]; })()"
    await p.press('#dsList .ds-item:nth-child(4) .ds-remove')
    p.check('what was done is said at the foot of the screen', [await p.ev(foot), (await p.ev(STATUS)).startswith('D: Poisson removed.')], [[True, True], True])
    await p.press('#dsStatus [data-on-click="ds:undo"]')
    p.check('  and taken back from there', await p.letters(), 'ABCDEFGH')
    p.check('  where another one says so', (await p.ev(STATUS)).startswith('Undone:'))
    await p.press('.ds-toast > .ds-remove')
    p.check('  the message is gone when it is closed', [await p.ev(foot), await p.ev(STATUS)], [None, ''])
    # every other tab, with what can be opened open
    await p.press('#tab-chart')
    p.check('back to the chart', await p.ev("[document.querySelector('.ds-side-scroll').getClientRects().length, document.getElementById('pane-chart').hidden, document.getElementById('dsPreview').getClientRects().length]"), [0, False, 0])
    await p.press('#dsMarksBtn')
    m = await p.ev(box.format('#dsMarks'))
    p.check('Marks keeps inside the window', m[0] >= 0 and m[1] >= 0 and m[2] <= 390 and m[3] <= 664)
    p.check('  its two ends beside each other', await p.ev("document.getElementById('dsSa').offsetTop === document.getElementById('dsSb').offsetTop"))
    await p.press('#dsPlotTop', 0.5, 0.85)
    p.check('  and a press on the chart shuts it', await p.ev(OPEN.format('dsMarks')), False)
    # the tables as a screen reader has them: their names, and the rows that do not say what they are of
    tables = []

    async def look_at_tables():
        tables.extend(await p.ev("[...document.querySelectorAll('.ds-pane:not([hidden]) table')].filter((t) => t.getClientRects().length && t.rows.length).map((t) => [t.getAttribute('aria-label') || `${t.id} has no name`, [...t.tBodies].flatMap((b) => [...b.rows]).filter((r) => !r.classList.contains('group') && r.querySelectorAll('th[scope=row]').length !== 1).map((r) => r.textContent.slice(0, 40))])"))

    for name in ('chart', 'stats', 'calc'):
        await p.tab(name)
        await look_at_tables()
        p.check(f'nothing sideways in the tab {name}', await p.ev(sideways), 0)
    await p.tab('stats')
    await p.ev("document.querySelector('[popovertarget=dsStatsExport]').focus()")
    for _ in range(4):
        await p.key('Tab')
        if await p.ev("document.activeElement.matches('.ds-table-wrap')"):
            break
    for _ in range(8):      # (Safari's engine glides, and a first touch of the key is over before it has begun to)
        await p.key('ArrowRight')
        if await p.until("document.activeElement.scrollLeft > 0", 1):
            break
    p.check('a table wider than the window is a stop of the Tab key, and the arrows move it', await p.ev("[document.activeElement.className, document.activeElement.getAttribute('aria-label'), document.activeElement.scrollLeft > 0]"), ['ds-table-wrap', 'Statistics', True])
    await p.tab('sample')
    await p.ev("document.getElementById('dsCorrBox').open = true")
    await p.do('corrAdd')
    await look_at_tables()
    p.check('the Sample tab with a pair: nothing sideways', await p.ev(sideways), 0)
    await p.tab('fit')
    await p.do('fitExample')
    await p.set('#dsBootN', '99')
    await p.set('#dsBootWhich', 'lognormal|mle')
    await p.do('bootRun')
    p.check('the Fit tab with its results and a run: nothing sideways', [await p.ev(sideways), await p.ev("document.getElementById('dsBootOut').getClientRects().length > 0")], [0, True])
    await look_at_tables()
    await p.tick('input[name=dsFitFrom][value=percentiles]')
    await p.do('pointsExample')
    p.check('  nor with percentiles', [await p.ev(sideways), await p.ev("document.getElementById('dsPointsResults').getClientRects().length > 0")], [0, True])
    await look_at_tables()
    await p.tab('help')
    p.check('nor in the Help', await p.ev(sideways), 0)
    await look_at_tables()
    p.check('every table has a name', [name for name, _ in tables], ['The shown distributions in numbers', 'Statistics', 'Probabilities', 'Percentiles and intervals', 'Tails and expectations', 'Two distributions', 'The draws beside the exact values', 'The first draws',
                                                                     'The fits', 'The tests, by the samples drawn', 'The parameters and how sure they are', 'The families, nearest first', 'The keys', 'References'])
    p.check('  and each of its rows says what it is of', [(name, rows) for name, rows in tables if rows], [])
    p.check('  where the list of its sections stands over the text, and goes with it', await p.ev("(() => { const nav = document.querySelector('.ds-help-nav'); return [nav.getBoundingClientRect().bottom <= document.getElementById('dsHelpText').getBoundingClientRect().top + 1, getComputedStyle(nav).position]; })()"), [True, 'static'])
    await p.press('#dsHelpToc a[href="#help-boot"]')
    p.check('  and a section pressed is gone to, under the tabs, and marked', [await p.ev("(() => { const t = document.getElementById('help-boot').getBoundingClientRect().top - document.querySelector('.ds-tabbar').getBoundingClientRect().bottom; return t >= -2 && t < 60; })()"), await p.ev("(document.querySelector('#dsHelpToc [aria-current]') || {}).textContent")], [True, 'How sure a fit is'])
    await p.press('#tab-chart')
    p.check('another tab opens at its top', await p.ev("document.querySelector('.content').scrollTop"), 0)
    # what is drawn while another tab is open, or before the phone is turned
    wide = "['dsPlotTop', 'dsPlotBottom', 'dsFitPlot', 'dsPointsPlot'].map((id) => document.getElementById(id)).filter((d) => d.offsetParent).map((d) => [d.id, Math.round(d.querySelector('.main-svg').getBoundingClientRect().width) - d.clientWidth])"
    await p.load(state=kept(*ALL_KINDS))
    await p.tab('fit')
    await p.ev("document.querySelector('#dsFitValues [data-on-click=\"ds:fitExample\"]').click(); document.getElementById('tab-stats').click()")
    p.check('fits that come back with another tab open', await p.until("document.querySelectorAll('#dsFitTable tr').length > 10"))
    await p.settled()
    p.check('  are not drawn where nobody sees them', await p.ev("!document.getElementById('dsFitPlot').data"))
    await p.tab('fit')
    p.check('  but then, in the width there is', [await p.ev(wide), await p.ev(sideways)], [[['dsFitPlot', 0]], 0])
    await p.tab('stats')
    await p.size(844, 390, mobile=True)
    await p.tab('chart')
    p.check('turned meanwhile, the charts are as wide as their places', await p.ev(wide), [['dsPlotTop', 0], ['dsPlotBottom', 0]])
    await p.tab('fit')
    p.check('  the fits too', await p.ev(wide), [['dsFitPlot', 0]])
    await p.size(390, 664, mobile=True)
    await p.press('#tab-chart')
    # a phone's own keyboard
    if phone_like:
        await p.press('#tab-dists')
        foot = "[document.querySelector('body > footer').getClientRects().length > 0, innerHeight - Math.round(document.querySelector('.content').getBoundingClientRect().bottom) > 20]"
        there = await p.ev(foot)
        await p.press('#dsCalled')
        p.check('while something is typed the site\'s footer is not in the way', [there, await p.ev(foot)], [[True, True], [False, False]])
        await p.press('#dsList .ds-item .ds-item-main')
        await p.press('#dsEditor [data-path="values.mu-sigma.mu"]')
        await p.press('#dsEditor [data-path="values.mu-sigma.sigma"]')
        p.check('  nor on the way from one field to another', await p.ev(f"[document.activeElement.dataset.path, ...{foot}]"), ['values.mu-sigma.sigma', False, False])
        await p.ev('document.activeElement.blur()')
        p.check('  and is back when no field has the keyboard', await p.until(f"{foot}.join() === 'true,true'", 10))
    else:
        p.lines.append('    not looked at: what a phone\'s keyboard does (this browser says it has a mouse)')
    # turned to a wide window with the column open
    await p.press('#tab-dists')
    await p.size(1440, 900)
    await p.tab('chart')
    p.check('a table that has room is no stop of the Tab key', await p.ev("[document.getElementById('dsBelowTable').rows.length > 2, document.querySelectorAll('#dsStrip [tabindex]').length]"), [True, 0])
    p.check('in a wide window both are there again', await p.ev("[document.querySelector('.ds-side-scroll').getClientRects().length > 0, document.querySelectorAll('.ds-pane:not([hidden])').length, document.getElementById('dsPreview').getClientRects().length, !!document.getElementById('tab-dists').offsetParent]"), [True, 1, 0, False])

    # an iPhone's keyboard for decimal numbers has neither a minus sign nor an e: the numbers that may need one get the whole keyboard
    await p.load(state=kept(*ALL_KINDS), source="Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });")
    fields = "[...document.querySelectorAll('.ds input')].filter((e) => {}).map((e) => e.id || e.dataset.path)"
    p.check('an iPhone\'s keyboard of decimals only comes for numbers that are never below zero',
            [await p.ev(fields.format("e.inputMode === 'decimal' && !('plain' in e.dataset)")), await p.ev(fields.format("e.inputMode === 'decimal'") + '.length > 3'), await p.ev(fields.format("'signed' in e.dataset && e.inputMode === 'text'") + '.length > 5')], [[], True, True])
    await p.press('#dsList .ds-item .ds-item-main')
    mu = '#dsEditor [data-path="values.mu-sigma.mu"]'
    await p.press(mu)
    await p.set(mu, '-1.5e-3')
    await p.key('ArrowUp')
    p.check('  and the arrow keys step them there too', await p.value(mu), '-1.4e-3')


# ---- the Help ------------------------------------------------------------------------------------------------------
async def helps(p):
    await p.load()
    await p.press('#tab-help')
    toc = "[...document.querySelectorAll('#dsHelpToc a')]"
    here = "(document.querySelector('#dsHelpToc [aria-current]') || {}).textContent"
    at_top = "Math.abs(document.getElementById('{}').getBoundingClientRect().top - document.getElementById('pane-help').getBoundingClientRect().top) < 40"
    p.check('every section is listed beside the text', await p.ev(f"JSON.stringify({toc}.map((a) => a.getAttribute('href').slice(1))) === JSON.stringify([...document.querySelectorAll('#dsHelpText h3[id], #dsHelpText h4[id^=help-]')].map((h) => h.id)) && {toc}.length"), 31)
    p.check('  the first marked', await p.ev(here), 'Where to begin')
    p.check('every link in the Help has its place', await p.ev("[...document.querySelectorAll('#pane-help a[href^=\"#\"]')].map((a) => a.getAttribute('href').slice(1)).filter((id) => id && !document.getElementById(id))"), [])
    await p.press('#dsHelpToc a[href="#help-corr"]')
    p.check('one pressed: there, marked, and in the address', [await p.ev(at_top.format('help-corr')), await p.ev(here), await p.ev('location.hash')], [True, 'Rank correlations', '#help-corr'])
    p.check('  the list stays in view beside it', await p.ev("(() => { const r = document.querySelector('.ds-help-nav').getBoundingClientRect(), p = document.getElementById('pane-help').getBoundingClientRect(); return r.top >= p.top - 1 && r.bottom <= p.bottom + 1; })()"))
    # by the wheel, as the place of a link pressed is held until the formulas are drawn, unless the reader goes on from it; and again, as they may come late
    marked = lambda to, name: p.until(f"(() => {{ const b = document.getElementById('pane-help'); b.dispatchEvent(new WheelEvent('wheel', {{ bubbles: true, deltaY: 900 }})); b.scrollTop = {to}; return {here} === '{name}'; }})()")
    p.check('scrolled to the end, the last is marked', await marked('b.scrollHeight', 'References'))
    await p.size(1440, 2400)
    p.check('  in a window so high that it never comes to the top as well', [await marked('0', 'Where to begin'), await marked('b.scrollHeight', 'References'), await p.ev(at_top.format('help-refs'))], [True, True, False])
    await p.size(1440, 900)

    # the search
    found = "document.getElementById('dsHelpFound').textContent"
    hits = "[...document.querySelectorAll('#dsHelpHits a')]"
    marked = "(CSS.highlights.get('ds-found') ? [...CSS.highlights.get('ds-found')].map((r) => r.toString()) : [])"
    await p.press('#dsHelpText h2')
    await p.key('/')
    p.check('/ goes to the search', await p.ev('document.activeElement.id'), 'dsHelpSearch')
    await p.type('1')
    await p.key('/')
    await p.type('2')
    p.check('  and in a field it is a / like any other', await p.value('#dsHelpSearch'), '1/2')
    await p.set('#dsHelpSearch', '')
    await p.type('iman conover')
    n = await p.ev(f'{hits}.length')
    p.check('what is typed is looked for in all of it', [await p.ev(found), n >= 2, await p.ev("document.getElementById('dsHelpToc').getClientRects().length")], [f'{n} places', True, 0])
    p.check('  each place with its section and the words in it', await p.ev(f"{hits}.every((a) => a.querySelector('b') && a.querySelectorAll('mark').length >= 2)"))
    await p.key('Enter')
    first = "document.querySelector('#dsHelpHits a')"
    p.check('Enter goes to the first, the words marked where they stand', [sorted(set(await p.ev(marked))), await p.ev(f"{first}.getAttribute('aria-current')"), await p.ev("(() => { const r = [...CSS.highlights.get('ds-found')][0].getBoundingClientRect(), p = document.getElementById('pane-help').getBoundingClientRect(); return r.top > p.top && r.bottom < p.bottom; })()")], [['Conover', 'Iman'], 'true', True])
    await p.set('#dsHelpSearch', '"rank correlation"')
    p.check('a phrase between quotes as it stands', await p.ev(f"{hits}.length > 3 && {hits}.every((a) => [...a.querySelectorAll('mark')].some((m) => /^rank correlation$/i.test(m.textContent)))"))
    p.check('  the headings first', await p.ev(f"{first}.textContent.trim()"), 'Rank correlations')
    await p.set('#dsHelpSearch', 'weibull shape')
    p.check('the families are looked through as well', await p.ev(f"{hits}.some((a) => a.querySelector('b') && a.querySelector('b').textContent === 'Weibull')"))
    await p.set('#dsHelpSearch', 'zebra')
    p.check('nothing found is said', [await p.ev(found), await p.ev(f'{hits}.length')], ['Nothing in the Help has all these words.', 0])
    await p.press('#dsHelpSearch')
    await p.key('Escape')
    p.check('Escape empties it: the sections again, and no marks', [await p.value('#dsHelpSearch'), await p.ev("document.getElementById('dsHelpToc').getClientRects().length > 0"), await p.ev(marked)], ['', True, []])
    # Chrome empties a search field on Escape by itself, and others do not: a key that is only told of has nothing done with it but by the page
    await p.set('#dsHelpSearch', 'zebra')
    left = await p.ev("document.getElementById('dsHelpSearch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))")
    p.check('  in a browser that does not do it of its own accord too', [left, await p.value('#dsHelpSearch'), await p.ev("document.getElementById('dsHelpToc').getClientRects().length > 0")], [False, '', True])

    # its addresses
    await p.press('#dsHelpToc a[href="#help-mixture"]')
    await p.press('#tab-chart')
    p.check('left, the address is the page\'s again', await p.ev('location.hash'), '')
    await p.press('[data-info-key="tab:chart"] .info-btn')
    await p.press('.info-panel a, .info-panel .info-panel-more, .info-panel-body button')
    p.check('an (i)\'s Read more opens the Help at its section, with its address', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), await p.until(at_top.format('help-chart'), 10), await p.ev('location.hash')], ['help', True, '#help-chart'])
    # Chrome holds the text still while the formulas above it grow, and Safari does not
    loose = "addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: '* { overflow-anchor: none !important; }' })));"
    # a stand-in for MathJax, which takes its time and draws when it is told to, and for its typefaces, which come when they are told to: each a line on top of every family
    slow = ("window.MathJax = { typesetPromise: ([box]) => new Promise((done) => { const line = (t) => { for (const c of box.querySelectorAll('.ds-fam')) c.prepend(Object.assign(document.createElement('p'), { textContent: t })); };"
            " window.__draw = () => { line('Drawn.'); Object.defineProperty(document.fonts, 'ready', { get: () => new Promise((got) => { window.__set = () => { line('Set.'); got(); }; }) }); done(); }; }) };")
    for left in (False, True):
        await p.load(source=loose + slow)
        await p.press('#tab-help')
        await p.press('#dsHelpFamilies a[href="#fam-gamma"]')
        there = await p.ev(at_top.format('fam-gamma'))
        if left:
            await p.ev("(() => { const b = document.getElementById('pane-help'); b.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 900 })); b.scrollTop += 900; })()")
        await p.ev('window.__draw()')
        await p.until('!!window.__set')
        await p.settled()
        drawn = await p.ev(at_top.format('fam-gamma'))
        await p.ev('window.__set()')
        await p.settled()
        p.check('  but a reader who has gone on is left alone' if left else 'a family pressed before the formulas are drawn: there, still there when they are, and when their typefaces have come', [there, drawn, await p.ev(at_top.format('fam-gamma'))], [True, not left, not left])
    # and by an (i), just after another place had been gone to: the formulas not drawn yet, that one must not come back
    await p.load(source=loose + slow)
    await p.press('#tab-help')
    await p.press('#dsHelpToc a[href="#help-mixture"]')
    await p.press('#tab-chart')
    await p.press('[data-info-key="tab:chart"] .info-btn')
    await p.press('.info-panel-more')
    there = [await p.ev(at_top.format('help-chart'))]
    await p.ev('window.__draw()')
    await p.until('!!window.__set')
    await p.ev('window.__set()')
    await p.settled()
    p.check('Read more straight after another section: there, and still there when the formulas are drawn', there + [await p.ev(at_top.format('help-chart'))], [True, True])
    await p.load(frag='#fam-gamma', source=loose)
    p.check('a family has an address of its own', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), await p.until(at_top.format('fam-gamma'))], ['help', True])
    p.check('  still there once the formulas are drawn', await p.until("document.querySelectorAll('#fam-gamma mjx-container').length > 0") and await p.until(at_top.format('fam-gamma'), 10))
    # what a formula is drawn in is as high as its words were, when its typefaces are there already: its place is of the same size, and it is wider
    got = await p.ev("""(async () => {
      const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = [...document.querySelectorAll('#dsHelpFamilies dd')].find((x) => x.scrollWidth <= x.clientWidth && x.tabIndex < 0);
      const size = () => [b.clientWidth, b.clientHeight].join();
      const was = size();
      const wide = Object.assign(document.createElement('span'), { style: 'display: inline-block; width: 1900px; height: 1px; margin-right: -1900px' });
      b.append(wide);
      await two();
      const got = [size() === was, b.scrollWidth > 1000, b.tabIndex, parseFloat(getComputedStyle(b).paddingBottom) >= 5];
      wide.remove();
      await two();
      return [...got, b.tabIndex];
    })()""")
    p.check('a formula that becomes wider than its place is a stop of the Tab key, with room under it for its bar, also when the place stays as it was; and no longer when it has room', got, [True, True, 0, True, -1])


if __name__ == '__main__':
    main([('undo', undo), ('files', files), ('chart', chart), ('data', data), ('wrong', wrong), ('code', code), ('sure', sure), ('percentiles', percentiles),
          ('mixture', mixture), ('together', together), ('shapes', shapes), ('keys', keys), ('phone', phone), ('help', helps)])
