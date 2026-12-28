"""One run, from its settings to what may be said of its answer: the solver a text asks for and the panel that goes before
it (rtm-ui-solver.js); and a run that is cut short, drawn as far as it had come.

    python3 rtm/tests/test-ui-running.py [panel visit cut …] [--together 3]

Ports, waiting and pictures as rtm_parts.py says.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rtm_parts import A, check, ex, main, shot


def model(settings, species='A 1\nB 0', reactions='A => B, k = 0.01'):
    return f'<SETTINGS>\nMODE = batch\n{settings}\n\n<SPECIES>\n{species}\n\n<REACTIONS>\n{reactions}\n'


PANEL = """(() => { const at = (id) => document.getElementById(id); const other = at('rtmSolverOther');
  return { method: [at('rtmMethod').value, at('rtmMethod').options[0].textContent], rtol: [at('rtmRtol').value, at('rtmRtol').placeholder], atol: [at('rtmAtol').value, at('rtmAtol').placeholder],
    tend: at('rtmTend').value, other: other.hidden ? null : [at('rtmSolverOtherText').textContent, at('rtmSolverOwn').textContent] }; })()"""
UNSET = {'method': ['', 'NDF (the page’s own)'], 'rtol': ['', '1e-6, the page’s own'], 'atol': ['', '1e-20, the page’s own'], 'tend': '', 'other': None}
FACTS = "document.getElementById('rtmFacts').firstElementChild.textContent"
RECORD = "Object.fromEntries(RtmUI.runRecord().filter(([w]) => ['Method', 'Tolerances', 'Simulated time'].includes(w)))"


async def model_in(page, text):
    await A.set_text(page, text)
    await A.compiled(page)


async def choose(page, method):
    """The menu's entry chosen by the keyboard's way, a change of its value."""
    await page.ev("(() => { const m = document.getElementById('rtmMethod'); m.value = %s; m.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(method))


async def field(page, sel, value):
    await A.fill(page, sel, value)
    await A.key(page, 'Tab')


async def part_panel(page):
    check('with nothing set the boxes are empty and say whose values they stand for', await page.ev(PANEL), UNSET)
    await model_in(page, model('TEND = 600\nMETHOD = ros23\nRTOL = 1e-8'))
    says = {**UNSET, 'method': ['', 'Rosenbrock 2-3 (as the text says)'], 'rtol': ['', '1e-8, as the text says']}
    check('a text that asks for its solver: the same boxes say so, and still nobody has set anything', await A.settle(page, PANEL, says), says)
    await A.run(page)
    check('  and it is run so, which the record of the run says', await page.ev(f"[RtmUI.state.ran.solver.method, RtmUI.state.ran.solver.rtol, {RECORD}]"),
          ['ros23', 1e-8, {'Simulated time': '10.0 min, TEND in the text', 'Method': 'Rosenbrock 2-3, as METHOD in the text says',
                           'Tolerances': '1e-8 relative, as RTOL in the text says; 1e-20 absolute, the page’s own'}])
    rows = "[...document.querySelectorAll('#sec-solver [data-solver-opt]')].filter((e) => !e.hidden).map((e) => e.dataset.solverOpt).join(' ')"
    check('  with only the settings that this method reads', await page.ev(rows), 'rtol atol hmax h0 jacobian maxSteps nonNegative')
    await shot(page, 'panel-text')

    # What is set in the panel goes before the text, and is told of under the heading.
    await choose(page, 'julia_tsit5')
    await field(page, '#rtmRtol', '1e-2')
    await field(page, '#rtmTend', '3 h')
    here = 'Set here: Tsit5, simulated time 3 h and relative tolerance 1e-2.'
    set_ = {'method': ['julia_tsit5', 'Rosenbrock 2-3 (as the text says)'], 'rtol': ['1e-2', '1e-8, as the text says'], 'atol': UNSET['atol'], 'tend': '3 h', 'other': [here, 'Put them back']}
    check('what is set in the panel goes before the text, and a line under the heading says what', await A.settle(page, PANEL, set_), set_)
    check('  the facts of the model say the time it will be run for', await page.ev(FACTS), 'A batch, one well-mixed water, run for 3.00 h, as Simulated time says (the text: 10.0 min).')
    await A.run(page)
    check('  and the record of the run where each is from', await page.ev(RECORD), {'Simulated time': '3.00 h, given in the settings column', 'Method': 'Tsit5, given in the settings column',
          'Tolerances': '1e-2 relative, given in the settings column; 1e-20 absolute, the page’s own'})
    await shot(page, 'panel-set')
    # (by the keyboard: Safari gives it to no button that the mouse presses)
    await page.ev("document.getElementById('rtmSolverOwn').focus()")
    await A.key(page, 'Enter')
    back = {**says, 'other': ['Put back.', 'Bring yours again']}
    check('one button puts them all back', await A.settle(page, PANEL, back), back)
    check('  the facts too', await page.ev(FACTS), 'A batch, one well-mixed water, run for 10.0 min.')
    check('  and the keyboard stays on it', await page.ev('document.activeElement.id'), 'rtmSolverOwn')
    await A.key(page, 'Enter')
    check('  which brings the reader’s own again', await A.settle(page, PANEL, set_), set_)
    await A.press(page, '#rtmSolverOwn')
    await A.settle(page, PANEL, back)
    await field(page, '#rtmHmax', '5') if await page.ev("!document.getElementById('rtmAdvanced').hidden") else await A.press(page, '#rtmMore')
    await field(page, '#rtmHmax', '5')
    one = {**says, 'other': ['Set here: maximum step 5.', 'Put it back']}
    check('  until something else is set, which is then what there is to put back', await A.settle(page, PANEL, one), one)
    await A.press(page, '#rtmSolverOwn')

    # The page's own method chosen over the text's is a choice too; the same value as the text's changes nothing.
    await choose(page, 'ndf')
    check('NDF chosen where the text asks for another is said', (await page.ev(PANEL))['other'], ['Set here: NDF.', 'Put it back'])
    await choose(page, 'ros23')
    check('  what the text asks for anyway is not', (await page.ev(PANEL))['other'], None)
    await choose(page, '')
    await field(page, '#rtmRtol', '0,001')
    check('a decimal comma is read as one', [(await page.ev(PANEL))['other'], await page.ev('RtmUI.solverPayload().rtol')], [['Set here: relative tolerance 0,001.', 'Put it back'], 0.001])
    await field(page, '#rtmRtol', '')


async def part_visit(page):
    """What is kept: the method and the tolerances from model to model and visit to visit, the time for its model alone."""
    await model_in(page, model('TEND = 600\nMETHOD = ros23'))
    await choose(page, 'ndf')
    await field(page, '#rtmAtol', '1e-9')
    await field(page, '#rtmTend', '5')
    await A.goto(page)
    await A.compiled(page)
    was = {'method': ['ndf', 'Rosenbrock 2-3 (as the text says)'], 'rtol': UNSET['rtol'], 'atol': ['1e-9', '1e-20, the page’s own'], 'tend': '5',
           'other': ['Set here: NDF, simulated time 5 and absolute tolerance 1e-9.', 'Put them back']}
    check('the next visit has them as they were, NDF chosen over the text among them', await A.settle(page, PANEL, was), was)
    await A.press(page, '#rtmGalleryGo')
    await A.press(page, '#rtmGalleryBody .rtm-card[data-id="brusselator"]')
    await A.until(page, "/^Done/.test(document.getElementById('rtmStatus').textContent)")
    other = {'method': ['ndf', 'NDF (the page’s own)'], 'rtol': UNSET['rtol'], 'atol': ['1e-9', '1e-20, the page’s own'], 'tend': '', 'other': ['Set here: absolute tolerance 1e-9.', 'Put it back']}
    check('another model opened: the tolerance stays, the time was the other model’s and is gone', await A.settle(page, PANEL, other), other)
    check('  so that this one is run to its own end', await page.ev("[RtmUI.state.ran.solver.tend === undefined, RtmUI.state.result.t[RtmUI.state.result.n - 1] === RtmUI.state.compiled.settings.TEND]"), [True, True])
    # A visit kept before a text could ask for a solver: the page's own values stood in the boxes then, though nobody had chosen them.
    for solver, want in (({'method': 'ndf', 'rtol': '1e-6', 'atol': '1e-20'}, UNSET), ({'method': 'bdf', 'rtol': '1e-4', 'atol': '1e-20'}, {**UNSET, 'method': ['ndf', 'NDF (the page’s own)'], 'rtol': ['1e-4', '1e-6, the page’s own'],
                         'other': ['Set here: BDF formulas and relative tolerance 1e-4.', 'Put them back']})):
        kept = json.loads(await page.ev("localStorage.getItem('kvot-rtm-v1')"))
        del kept['solverUnset']
        kept['solver'].update({'bdf': False, 'tend': '', **solver})
        # From a file of the same origin that runs no script: the page keeps what it has as it is left.
        await A.forget(page)
        await page.ev("sessionStorage.clear(); localStorage.setItem('kvot-rtm-v1', %s)" % json.dumps(json.dumps(kept)))
        await A.goto(page)
        await A.compiled(page)
        check(f'a visit from before texts could ask for a solver, with {solver["method"]} and {solver["rtol"]}', await A.settle(page, PANEL, want), want)


# A slow run: steps kept so short that the half million a run is allowed end long before its time, in cells enough for each of
# them to take a while.
SLOW = """<SETTINGS>
MODE = transport
LENGTH = 1
CELLS = 100
DIFFUSION = 1
TEND = 1e5
MAX_STEP = 2e-4

<SPECIES>
A 1 D=1e-9
B 0 D=1e-9

<REACTIONS>
A => B, k = 0.01
"""
# Every worker the page makes, kept, with how many times it has handed over what its run had come to. While the test holds a run
# back, the page is not told that it has ended, so that it is at it still on a computer quick enough to be done with it; nor,
# with 'all', of anything that it hands over, so that nothing has come yet on one that is slow.
WORKERS = """(() => { window.__workers = []; window.__hold = ''; const Own = window.Worker;
  window.Worker = class extends Own {
    constructor(u, o) { super(u, o); this.__kept = 0; if (/rtm-worker/.test(String(u))) window.__workers.push(this); }
    postMessage(m, ...rest) { if (m && m.type === 'run' && window.__hold) this.__held = m.id; super.postMessage(m, ...rest); }
    set onmessage(f) { super.onmessage = f && ((ev) => { const { id, type } = ev.data;
      if (type === 'kept') { if (window.__hold === 'all') return; this.__kept += 1; }
      if (id !== this.__held || type === 'kept' || type === 'progress') f(ev); }); }
  }; })()"""
KEPT = "window.__workers[window.__workers.length - 1].__kept"
STATUS = "document.getElementById('rtmStatus').textContent"
NOTICE = """(() => { const p = [...document.querySelectorAll('#rtmNotices .rtm-notice')].find((x) => /^(This|The) run/.test(x.textContent));
  if (!p) return null; const own = p.cloneNode(true); const words = [...own.querySelectorAll('button')].map((b) => { b.remove(); return b.textContent; });
  return [own.textContent.trim(), words]; })()"""
ENDS = "(() => { const r = RtmUI.state.result; return r && [r.n, r.t[r.n - 1], r.ended ? (r.ended.why ? r.ended.why.kind : 'broke') : null]; })()"
BUTTONS = "['rtmRun', 'rtmStop'].map((id) => document.getElementById(id).disabled)"


async def part_cut(page):
    """A run that is stopped, and one whose worker breaks down: drawn as far as they had come."""
    await model_in(page, SLOW)
    # A whole run of the text first, a short one: what is drawn before the long one is begun.
    await field(page, '#rtmTend', '1')
    await A.run(page)
    whole = await page.ev(ENDS)
    await field(page, '#rtmTend', '')
    await page.ev("window.__hold = 'all'")
    await A.press(page, '#rtmRun')
    await A.settle(page, BUTTONS, [True, False])
    await A.press(page, '#rtmStop')
    check('stopped before anything has come: what was drawn stays, and Run is there again',
          [await page.ev(STATUS), await page.ev(ENDS), await page.ev(BUTTONS), await page.ev(NOTICE)], ['Stopped.', whole, [False, True], None])
    await page.ev("window.__hold = 'end'")
    await A.press(page, '#rtmRun')
    said = await A.until(page, "(() => { const s = %s; return /at this pace/.test(s) || s; })()" % STATUS)
    status = await page.ev(STATUS)
    check('while it goes on the line says that the steps it is allowed will not take it to its end, and where they end',
          bool(re.fullmatch(r'Running NDF: [\d.]+ (s|min) of 1\.16 d, [\d,]+ steps; at this pace the 500,000 steps it is allowed end at about [\d.]+ (s|min)', status)) or [said, status])
    await A.press(page, '#rtmStop')
    await A.until(page, "/What it had come to is drawn/.test(%s)" % STATUS)
    n, t, why = await page.ev(ENDS)
    check('Stop keeps what has come: it is drawn, and the line says how far it had come', [bool(re.fullmatch(r'Stopped at [\d.]+ (s|min) of 1\.16 d, after [\d,]+ steps\. What it had come to is drawn\.', await page.ev(STATUS))) or await page.ev(STATUS),
          n > 1000, t > 1, why, await page.ev(BUTTONS)], [True, True, True, 'stopped', [False, True]])
    drawn = await page.ev("(() => { const g = document.getElementById('rtmChartTime'); return [g.data.length > 0, Math.max(...g.data[0].x)]; })()")
    notice = await A.settle(page, NOTICE + ' !== null', True) and await page.ev(NOTICE)
    check('  the chart goes as far, and over it stands that the run was stopped, with the way back to the one before',
          [drawn[0], abs(drawn[1] - t) < 1e-9 * t, bool(re.fullmatch(r'This run was stopped at [\d.]+ (s|min) of 1\.16 d\. What is drawn ends there\.', notice[0])) or notice[0], notice[1]],
          [True, True, True, ['Show the run before it', 'About this run']])
    await shot(page, 'cut')
    record = await page.ev("Object.fromEntries(RtmUI.runRecord())")
    check('  the record of the run says so too, and of its steps what is known',
          [record['How it ended'].startswith('it was stopped by hand at '), bool(re.match(r'[\d,]+ taken; [\d,]+ points kept', record['Steps'])) or record['Steps'], "The solver’s own words" in record], [True, True, False])
    # What is asked of the run afterwards is asked of the worker that was given it.
    await A.press(page, '.rtm-tabs button[data-tab="profile"]')
    await A.until(page, "(document.getElementById('rtmChartProfile').data || []).length > 0")
    check('  the other tabs have it, their last time the one it had come to',
          await page.ev("""(() => { const r = RtmUI.state.result, last = [...r.states.slice(-r.states.length / r.n)];
            const drawn = document.getElementById('rtmChartProfile').data.map((c) => Math.max(...c.y)), most = [0, 1].map((j) => Math.max(...last.filter((v, i) => i % 2 === j)));
            return most.some((m) => drawn.some((d) => Math.abs(d / m - 1) < 1e-6)) || [drawn, most]; })()"""), True)
    await A.press(page, '.rtm-tabs button[data-tab="time"]')
    await A.press(page, '#rtmNotices [data-on-click="rtm:runBefore"]')
    check('the run before it is drawn again, whole, with nothing said over it',
          [await A.settle(page, ENDS, whole), await page.ev(NOTICE), bool(re.fullmatch(r'This is the run of today [\d:]+, which was drawn before the one that ended too soon\.', await page.ev(STATUS))) or await page.ev(STATUS)], [whole, None, True])

    # Stopped once more, and again: the way back is still to the last whole run.
    for _ in range(2):
        await A.press(page, '#rtmRun')
        await A.until(page, f'{KEPT} > 0')
        await A.press(page, '#rtmStop')
        await A.until(page, "/What it had come to is drawn/.test(%s)" % STATUS)
    await A.press(page, '#rtmNotices [data-on-click="rtm:runBefore"]')
    check('  and so it is after two that were stopped', await A.settle(page, ENDS, whole), whole)

    # The text written on while it runs: what the page then knows of the model is of the text as it is.
    await A.press(page, '#rtmRun')
    await A.settle(page, BUTTONS, [True, False])
    await A.until(page, f'{KEPT} > 0')
    await page.ev("RtmUI.showTab('model')")
    await A.set_text(page, SLOW.replace('B 0', 'B 0\nC 3'))
    await A.press(page, '#rtmStop')
    await A.until(page, "RtmUI.state.result.ended && RtmUI.state.result.ended.why.kind === 'stopped'")
    check('stopped after its text was changed: the run drawn is of the old text, the model the page knows of the new one',
          [await A.settle(page, "[RtmUI.state.result.model.nspecies, RtmUI.state.compiled.nspecies]", [2, 3])], [[2, 3]])

    # The worker breaks down in the middle of it, as with its memory full.
    await A.set_text(page, SLOW)
    await A.compiled(page)
    await A.press(page, '.rtm-tabs button[data-tab="time"]')
    await A.press(page, '#rtmRun')
    await A.until(page, f'{KEPT} > 1')
    await page.ev("(() => { const w = window.__workers[window.__workers.length - 1]; w.onerror(new ErrorEvent('error', { message: 'Uncaught RangeError: Array buffer allocation failed', cancelable: true })); })()")
    await A.until(page, "/What it had come to is drawn/.test(%s)" % STATUS)
    broke = await page.ev(ENDS)
    notice = await page.ev(NOTICE)
    check('a worker that breaks down leaves what the run had come to as well, with the reason',
          [broke[1] > 1, broke[2], bool(re.match(r'This run stopped at [\d.]+ (s|min) of 1\.16 d: the background worker broke down in the middle of it \(RangeError: Array buffer allocation failed\)', notice[0])) or notice[0],
           await A.settle(page, BUTTONS, [False, True])], [True, 'broke', True, [False, True]])
    # Kept for the next visit: the whole run before it, where there is one, else the one that was stopped.
    had = "RtmHistory.openStore().run('', RtmUI.state.text).then((r) => r && (r.result.ended ? 'cut' : 'whole'))"
    check('what is kept for the next visit is the whole run', await A.settle(page, had, 'whole'), 'whole')
    await model_in(page, SLOW.replace('k = 0.01', 'k = 0.02'))
    await A.press(page, '#rtmRun')
    await A.until(page, f'{KEPT} > 0')
    await A.press(page, '#rtmStop')
    await A.until(page, "/What it had come to is drawn/.test(%s)" % STATUS)
    was = await page.ev(ENDS)
    check('  and where the text has none, the one that was stopped', await A.settle(page, had, 'cut'), 'cut')
    await A.goto(page)
    check('  which the next visit has, and says so', [await A.settle(page, ENDS, was), bool(re.match('This run was stopped at ', (await A.until(page, f'{NOTICE} !== null') and await page.ev(NOTICE) or [''])[0]))], [was, True])
    await field(page, '#rtmTend', '1')
    await A.run(page)
    check('the next run goes as ever', [(await page.ev(ENDS))[1:], await page.ev(NOTICE)], [[1, None], None])
part_cut.opens = dict(source=WORKERS)


main({'panel': part_panel, 'visit': part_visit, 'cut': part_cut})
