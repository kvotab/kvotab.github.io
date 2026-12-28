#!/usr/bin/env python3
"""rtm.html, the equations of the model, in a real browser: the window with them, what goes to a part of it and from a line
of it to the text, the LaTeX, a text changed since, a run that goes on meanwhile, a page with no worker, their part of the
report, and a phone. That the equations are the solver's own is test-equations.js's to prove.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-equations.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

COLUMN = """## Calcite in a column
<SETTINGS>
MODE = transport
CELLS = 10
LENGTH = 0.1
VELOCITY = 1e-5
ADVECTION = 1
DIFFUSION = 1
LEFT = robin
RIGHT = free
TEND = 2e4
ACTIVITY = davies
EQUILIBRATE = always

<SPECIES>
H+       1e-8   D=5e-9  left=1e-4
OH-      1e-6   D=5e-9  left=1e-10
Na+      2e-3   D=5e-9  left=2e-3
Cl-      2e-3   D=5e-9  left=2.1e-3
Ca+2     1e-3   D=5e-9  left=0
CO2      1e-4   D=5e-9  left=1e-4
HCO3-    2e-3   D=5e-9  left=0
CO3-2    1e-5   D=5e-9  left=0
CaHCO3+  1e-5   D=5e-9  left=0
Calcite  0.02   mineral

<PARAMETERS>
kc all 2e-9

<EQUILIBRIUM>
 <=> H+ + OH-,                    logK = -14
CO2 + H2O <=> H+ + HCO3-,         logK = -6.352
HCO3- <=> H+ + CO3-2,             logK = -10.329
Ca+2 + HCO3- <=> CaHCO3+,         logK = 1.106

<REACTIONS>
Calcite => Ca+2 + CO3-2, r = kc*(1 - SR(Calcite))

<PHASES>
Calcite <=> Ca+2 + CO3-2, logK = -8.48
"""
BATCH = '## Two that are one\n<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n'

BODY = "document.getElementById('rtmEquationsBody')"
OPEN = "document.getElementById('rtmEquations').open"
SAID = "document.getElementById('rtmEquationsSaid').textContent"
GO = "document.getElementById('rtmEquationsGo')"
TITLES = f"[...{BODY}.querySelectorAll('section h3')].map((h) => h.textContent)"
# The parts as the module makes them here on the page, beside those that the worker gave.
OWN = 'RtmEquations.of(RtmUI.state.text, RtmModel.compile(RtmUI.state.text))'
# Every equation, value and table that is wider than the line it stands in, and the window itself.
WIDE = (f"[{BODY}, ...{BODY}.querySelectorAll('.is, p, .eq-table')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.id)")
# Those that nothing is drawn of.
BLANK = f"[...{BODY}.querySelectorAll('math')].filter((m) => {{ const r = m.getBoundingClientRect(); return !(r.width > 4 && r.height > 4); }}).length"


async def model(page, text):
    await A.set_text(page, text)
    return await A.compiled(page)


async def opened(page):
    """Its equations… pressed, and all of them there."""
    await A.press(page, '#rtmEquationsGo')
    await A.need(page, f"{OPEN} && {TITLES}.length > 0 && {SAID} === ''", 'the equations')
    await A.frames(page, 3)


async def shut(page):
    await A.key(page, 'Escape')
    await A.need(page, f'!{OPEN}', 'the window shut')


async def part_window(page):
    check('before a text is read there is nothing to open', await page.ev(f"{GO}.hidden || !!RtmUI.state.compiled"))
    await model(page, COLUMN)
    check('a text that compiles has its equations, under what the page says of the model',
          [await page.ev(f"{GO}.hidden"), await page.ev(f"{GO}.previousElementSibling.id"), await page.ev(f"{GO}.textContent")], [False, 'rtmFacts', 'Its equations…'])
    await opened(page)
    titles = await page.ev(TITLES)
    check('the window has every part in its order, each under its heading', titles,
          ['How fast each reaction goes', 'How saturated the water is', 'What is held in balance', 'What the balances share out', 'What becomes of the other species', 'How active each species is', 'How it moves', 'At the two ends'])
    check('  as they are worked out from the compiled model', await page.ev(f"JSON.stringify({OWN}.map((p) => p.title))"), json.dumps(titles, separators=(',', ':'), ensure_ascii=False))
    counts = await ex(page, f"const parts = {OWN}; return [{BODY}.querySelectorAll('.is').length, parts.flatMap((p) => p.rows.flatMap((r) => r.eqs)).length, {BODY}.querySelectorAll('.eq-table tbody tr').length, parts.filter((p) => p.table).flatMap((p) => p.table.rows).length]")
    check('  with every equation and every row of its table', [counts[0] == counts[1] > 20, counts[2] == counts[3] > 5], [True, True])
    check('each is drawn', await page.ev(BLANK), 0)
    check('and none is wider than its line', await page.ev(WIDE), [])
    # Where an equation begins and where the values under it do, which is one place in every browser.
    check('  each begins where the line under it does', await ex(page, f"const x = (m) => m.getBoundingClientRect().left; return [...{BODY}.querySelectorAll('.eq')].filter((e) => e.querySelector('.with math') && !e.querySelector('.is.long')).map((e) => Math.abs(x(e.querySelector('.is math > *')) - x(e.querySelector('.with math > *')))).filter((d) => d > 3)"), [])
    check('what it says is text, that can be marked and copied', await page.ev(f"[...{BODY}.querySelectorAll('section')][3].querySelector('.is').textContent.replace(/[\\u2061\\u2062]/g, '')"), 'TCa=[Ca2+]+[CaHCO3+]')
    check('the keyboard is in the window', await page.ev("document.getElementById('rtmEquations').contains(document.activeElement)"))
    await shot(page, 'equations-window')
    await shut(page)
    # By the keyboard alone. (Safari gives a button that the mouse presses no focus.)
    await page.ev(f'{GO}.focus()')
    await A.key(page, 'Enter')
    await A.need(page, f"{OPEN} && {TITLES}.length > 0", 'the window opened by a key')
    await shut(page)
    check('Esc shuts it, and the keyboard is back at the button', await page.ev(f'document.activeElement === {GO}'))


async def part_goes(page):
    await model(page, COLUMN)
    await opened(page)
    check('over the parts there is a word to go to each', await page.ev(f"[...{BODY}.querySelectorAll('.rtm-eq-parts button')].map((b) => b.textContent).join() === {TITLES}.join()"))
    await A.press(page, '#rtmEquationsBody .rtm-eq-parts [data-part="moves"]')
    top = f"Math.round(document.getElementById('rtmEquations-moves').getBoundingClientRect().top - {BODY}.getBoundingClientRect().top)"
    await A.frames(page, 3)
    check('a press on one brings its heading to the top, and the keyboard with it', [0 <= await page.ev(top) < 40, await page.ev('document.activeElement.id')], [True, 'rtmEquations-moves'])
    # Every number of a line is that of its line in the text.
    lines = await ex(page, f"const t = RtmUI.state.text.split('\\n'); return [...{BODY}.querySelectorAll('.eq .of')].filter((p) => p.querySelector('[data-line]')).map((p) => t[Number(p.querySelector('[data-line]').dataset.line) - 1].split(',')[0].trim())")
    check('each reaction and relation has the number of its line', lines, ['Calcite => Ca+2 + CO3-2', '<=> H+ + OH-', 'CO2 + H2O <=> H+ + HCO3-', 'HCO3- <=> H+ + CO3-2', 'Ca+2 + HCO3- <=> CaHCO3+'])
    await page.ev("RtmUI.showTab('time')")
    n = COLUMN.split('\n').index('HCO3- <=> H+ + CO3-2,             logK = -10.329') + 1
    await A.press(page, f'#rtmEquationsBody [data-line="{n}"]')
    await A.need(page, f'!{OPEN}', 'the window shut')
    check('a press on it shuts the window and has the line selected in the text', await page.ev("(() => { const t = document.getElementById('rtmText'); return [RtmUI.state.tab, document.activeElement === t, t.value.slice(t.selectionStart, t.selectionEnd)]; })()"),
          ['model', True, 'HCO3- <=> H+ + CO3-2,             logK = -10.329'])


async def part_latex(page):
    await model(page, COLUMN)
    await opened(page)
    await A.press(page, '#rtmEquationsCopy')
    await A.need(page, f"{SAID} !== ''", 'word of the copy')
    check('all of it is on the clipboard as LaTeX, and it is said', [await page.ev(f"window.__clip.text === RtmEquations.latex({OWN}, 'Calcite in a column')"), await page.ev(SAID)], [True, 'They are on the clipboard, as LaTeX.'])
    check('  by the name of the model, with a heading for each part and what it asks for', await page.ev("(() => { const t = window.__clip.text; return [/\"Calcite in a column\"/.test(t), t.split('\\\\subsection*').length - 1, /usepackage\\{amsmath\\}/.test(t)]; })()"), [True, 8, True])
    await page.ev("window.__clip.refuse = true; window.__clip.refuseOld = true;")
    await A.press(page, '#rtmEquationsCopy')
    check('a browser that will not have it says so', await A.settle(page, SAID, 'The browser would not let them onto the clipboard.'), 'The browser would not let them onto the clipboard.')


async def part_follows(page):
    await model(page, COLUMN)
    await opened(page)
    asked = "window.__questions.filter((q) => q.type === 'equations').length"
    check('they are asked for once', await page.ev(asked), 1)
    await shut(page)
    await opened(page)
    check('  and are there at once when the window is opened again', await page.ev(asked), 1)
    await shut(page)
    await model(page, BATCH)
    await opened(page)
    check('of another text they are the other text’s', [await page.ev(TITLES), await page.ev(f"[...{BODY}.querySelectorAll('.is')].map((e) => e.textContent.replace(/[\\u2061\\u2062]/g, ''))"), await page.ev(f'{BODY}.scrollTop')],
          [['How fast each reaction goes', 'What becomes of each species'], ['r1=k1[A]', 'd[A]dt=−r1', 'd[B]dt=r1'], 0])
    await shut(page)
    # A worker that does not take the question.
    await page.ev("(() => { const own = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...rest) { if (m && m.type === 'equations' && !window.__willing) throw new Error('nobody is there'); return own.call(this, m, ...rest); }; })()")
    await model(page, BATCH.replace('0.3', '0.7'))
    await A.press(page, '#rtmEquationsGo')
    await A.need(page, f"/could not/.test({SAID})", 'word of what went wrong')
    check('where they cannot be worked out it is said why, and none of another text is left there',
          [await page.ev(SAID), await page.ev(TITLES), await page.ev("document.getElementById('rtmEquationsCopy').disabled")], ['They could not be worked out: nobody is there', [], True])
    await shut(page)
    await page.ev('window.__willing = true')
    await opened(page)
    check('  and they are when it is opened once more', len(await page.ev(TITLES)), 2)
    await shut(page)
    await A.set_text(page, BATCH.replace('A => B, k = 0.3', 'A => C, k = 0.3'))
    await A.need(page, 'RtmUI.state.compiled === null', 'the text refused')
    check('a text that does not compile has none to show', await page.ev(f'{GO}.hidden'))


# What a run came to, kept back while the test says so: it is at it still as far as the page knows.
HOLDS = """(() => { const Own = window.Worker; window.__hold = false; window.__held = null;
  window.Worker = class extends Own {
    postMessage(m, ...rest) { if (m && m.type === 'run') this.__run = m.id; super.postMessage(m, ...rest); }
    get onmessage() { return super.onmessage; }
    set onmessage(f) { super.onmessage = f && ((ev) => { const { id, type } = ev.data || {};
      if (window.__hold && id === this.__run && type === 'result') window.__held = () => f.call(this, ev); else f.call(this, ev); }); }
  }; })();"""


async def part_busy(page):
    await model(page, COLUMN)
    await page.ev('window.__hold = true')
    await A.press(page, '#rtmRun')
    await A.need(page, "!!window.__held && !document.getElementById('rtmStop').disabled", 'a run that the page waits for')
    await A.press(page, '#rtmEquationsGo')
    await A.need(page, f"{OPEN} && {TITLES}.length === 8", 'the equations while a run goes on')
    check('while a run goes on the page works them out itself, and the run is not asked to wait', await page.ev("window.__questions.map((q) => q.type).filter((t) => t === 'equations').length"), 0)
    check('  they are all there', [await page.ev(SAID), await page.ev(BLANK)], ['', 0])
    await shut(page)
    check('  the run still waited for', await page.ev("[!RtmUI.state.result, document.getElementById('rtmStop').disabled]"), [True, False])
    await page.ev('window.__held()')
    await A.need(page, "!!RtmUI.state.result && document.getElementById('rtmStop').disabled", 'the run through')
    check('  which comes to its end as it would have', await page.ev("[!RtmUI.state.result.ended, /^Done in/.test(document.getElementById('rtmStatus').textContent)]"), [True, True])


part_busy.opens = dict(source=HOLDS)


async def part_inline(page):
    await model(page, COLUMN)
    check('a page with no worker', await page.ev('typeof Worker'), 'undefined')
    await opened(page)
    check('  has them too', [len(await page.ev(TITLES)), await page.ev(BLANK)], [8, 0])


part_inline.opens = dict(source='delete window.Worker;')

DOC = "document.getElementById('rtmReportView').contentDocument"
READY = f"!!({DOC} && {DOC}.querySelector('article h2')) && document.getElementById('rtmReportSaid').textContent === ''"
TICKED = "document.querySelector('#rtmReportParts [data-part=\"equations\"]').checked"


async def reported(page):
    await page.ev('RtmUI.openReport()')
    await A.need(page, f"document.getElementById('rtmReport').open && {READY}", 'the report')


async def part_report(page):
    await model(page, BATCH)
    await reported(page)
    heads = f"[...{DOC}.querySelectorAll('h2')].map((h) => h.textContent)"
    check('the report of a small model has them from the start', [await page.ev(TICKED), await page.ev(heads)], [True, ['The model', 'Its equations', 'The text of the model']])
    check('  a heading for each part, and its equations drawn', await page.ev(f"(() => {{ const h = [...{DOC}.querySelectorAll('h2')][1]; const all = [...{DOC}.querySelectorAll('h3')].filter((x) => h.compareDocumentPosition(x) & 4).map((x) => x.textContent);"
          f" return [all, {DOC}.querySelectorAll('.eq .is').length, [...{DOC}.querySelectorAll('math')].every((m) => m.getBoundingClientRect().height > 4)]; }})()"), [['How fast each reaction goes', 'What becomes of each species'], 3, True])
    check('  a line is named there, and is no link', await page.ev(f"[{DOC}.querySelector('.eq .of small').textContent, {DOC}.querySelectorAll('.eq button, .eq a').length]"), ['line 10', 0])
    await A.press(page, '#rtmReportParts [data-part="equations"]')
    check('without its tick they are left out', await A.settle(page, heads, ['The model', 'The text of the model']), ['The model', 'The text of the model'])
    await A.press(page, '#rtmReport .rtm-gallery-close')
    await A.need(page, "!document.getElementById('rtmReport').open", 'the window shut')
    plume = await page.ev("RTM_EXAMPLES.find((e) => e.id === 'redoxplume').text")
    await page.ev("localStorage.removeItem('kvot-rtm-v1'); delete RtmUI.state.report.parts.equations")
    await model(page, plume)
    await reported(page)
    check('of a large model they fill many sheets, and are there to be ticked', await page.ev(TICKED), False)
    await A.press(page, '#rtmReportParts [data-part="equations"]')
    await A.need(page, f"{heads}.includes('Its equations') && {READY}", 'the equations in the report')
    wide = f"[...{DOC}.querySelectorAll('.eq .is, .eq-table')].filter((e) => e.scrollWidth > e.clientWidth + 1).length"
    check('  none of them wider than the sheet', [await page.ev(wide), await page.ev(f"{DOC}.querySelectorAll('.eq').length > 30")], [0, True])
    await shot(page, 'equations-report')


async def part_phone(page):
    await model(page, COLUMN)
    await opened(page)
    check('on a phone the window has them all, none wider than the screen', [len(await page.ev(TITLES)), await page.ev(WIDE), await page.ev(BLANK)], [8, [], 0])
    check('  the page behind it no wider either', await page.ev('document.documentElement.scrollWidth <= innerWidth'))
    long = f"[...{BODY}.querySelectorAll('.is.long')].map((e) => new Set([...e.querySelectorAll('math')].map((m) => Math.round(m.getBoundingClientRect().bottom / 12))).size)"
    check('  a long sum goes on in the lines under it', max(await page.ev(long)) >= 2)
    await A.press(page, '#rtmEquationsBody .rtm-eq-parts [data-part="activity"]')
    await A.frames(page, 3)
    await shot(page, 'equations-phone')
    plume = await page.ev("RTM_EXAMPLES.find((e) => e.id === 'redoxplume').text")
    await shut(page)
    await model(page, plume)
    await opened(page)
    check('  and so of a model of thirty-six species', await page.ev(WIDE), [])


part_phone.opens = dict(width=390, height=844, mobile=True)


main({'window': part_window, 'goes': part_goes, 'latex': part_latex, 'follows': part_follows, 'busy': part_busy, 'inline': part_inline, 'report': part_report, 'phone': part_phone})
