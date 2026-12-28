#!/usr/bin/env python3
"""rtm.html, the runs of a sweep, of each constant in turn and of an uncertainty's draws through several workers at once, in a
real browser: the same numbers whichever worker had a run, in their order; Stop, which keeps the runs that were finished, and
says in the status line, under the chart and in the record how many of how many they are; a worker that breaks down in the
middle of it, one that never comes up, and a run that no worker gets through; the same with no workers to be had; and what is
said of a list before it is run, with a decimal comma or without. How the runs are shared out is test-lanes.js's to prove, by
a clock of its own.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-lanes.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

# A dye that fades, a hundredth of a second's work a run; and one with a mineral, a filling in and a log K of its own.
FADES = '## A dye that fades\n<SETTINGS>\nTEND = 100\n\n<SPECIES>\nA 1\nB 0\n\n<PARAMETERS>\nkf = 0.02\nkb = 0.001\n\n<REACTIONS>\nA => B, k = kf\nB => A, k = kb\n'
FLOWS = '## A dye that fades on its way\n<SETTINGS>\nMODE = transport\nTEND = 1e5\nLENGTH = 0.1\nCELLS = 100\nVELOCITY = 1e-6\nADVECTION = 1\n\n<SPECIES>\nA 0 D=1e-9 left=2\nB 0 D=1e-9\n\n<PARAMETERS>\nkf = 1e-4\n\n<REACTIONS>\nA => B, k = kf\n'
STILL = '## A crack whose water stands still\n<SETTINGS>\nMODE = transport\nTEND = 1000\nLENGTH = 0.01\nCELLS = 10\nVELOCITY = 1e-6\n\n<SPECIES>\nA 1 D=1e-9 left=2\n\n<REACTIONS>\nA => , k = 1e-3\n'

# The computer said to have as many cores as `__cores`; every worker for the model's runs kept, the page's own the first of them,
# with what it was asked for; what a sweep's worker answers held back while `__hold` says so of the runs in it, and its runs in
# `__passed` where it is not; and a worker that breaks down in the middle of what `__breaks` says so of, having told how far it
# has come, as one that runs out of memory does; or as it starts, with `__never`.
WORKERS = """(() => {
  window.__cores = 4; window.__passed = []; window.__fell = 0; window.__workers = []; window.__heldBack = []; window.__hold = null; window.__breaks = null; window.__never = false;
  Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, get: () => window.__cores });
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, get: () => undefined });
  const Own = window.Worker;
  const fall = (w, message) => { window.__fell += 1; w.dispatchEvent(new ErrorEvent('error', { message, cancelable: true })); w.terminate(); };
  window.Worker = class extends Own {
    constructor(u, o) {
      if (window.__never === 'throws' && window.__workers.length) throw new Error('no more of them');
      super(u, o);
      this.__asked = []; this.__gone = false;
      if (!/rtm-worker/.test(String(u))) return;
      window.__workers.push(this);
      if (window.__never === 'falls' && window.__workers.length > 1) setTimeout(() => fall(this, 'Uncaught NetworkError: failed to load'), 20);
    }
    postMessage(m, ...rest) {
      const runs = m && (m.combos || m.jobs);
      if (runs) this.__asked.push({ id: m.id, runs, breaks: !!(window.__breaks && window.__breaks(runs, this)) });
      super.postMessage(m, ...rest);
    }
    set onmessage(f) { super.onmessage = f && ((ev) => {
      const part = this.__asked.find((a) => a.id === ev.data.id);
      if (part && part.breaks) { if (ev.data.type === 'progress') return;
        f({ data: { type: 'progress', id: ev.data.id, frac: 0.5, run: 0, runs: part.runs.length, t: 1, tend: 2, nsteps: 10 } });
        fall(this, 'Uncaught RangeError: Array buffer allocation failed'); return; }
      if (part && window.__hold && window.__hold(part.runs, this)) { if (ev.data.type !== 'progress') window.__heldBack.push(() => f(ev)); return; }
      if (part && ev.data.type !== 'progress') window.__passed.push(...part.runs);
      f(ev); }); }
    terminate() { this.__gone = true; super.terminate(); }
  };
  window.__free = () => { window.__hold = null; window.__heldBack.splice(0).forEach((go) => go()); };
})();"""
STATUS = "document.getElementById('rtmStatus').textContent"
BUTTONS = "['rtmRun', 'rtmStop', 'rtmSwGo', 'rtmUnGo'].map((id) => document.getElementById(id).disabled)"
AT_REST = [False, True, False, False]
AT_IT = "window.__workers.filter((w) => !w.__gone && w.__asked.length).length"
# What came of the runs, to the last bit of it: their numbers in order, and nothing of how long they took.
CAME = "JSON.stringify(RtmUI.state.%s.reply.runs.map(({ ms, seconds, ...r }) => r), (k, v) => (ArrayBuffer.isView(v) ? [...v] : v))"


async def choose(page, tab, what=None, values=None):
    await page.ev(f"document.querySelector('.rtm-tabs button[data-tab=\"{tab}\"]').click()")
    for ident, value in ((('rtmSwWhat', what), ('rtmSwValues', values)) if what else ()):
        await page.ev("(() => { const e = document.getElementById('%s'); e.value = %s; e.dispatchEvent(new Event('change', { bubbles: true })); })()" % (ident, json.dumps(value)))


async def over(page):
    """The runs are over, whatever came of them: the buttons are as before."""
    await A.need(page, f"!RtmUI.state.running && !RtmUI.state.swBusy && !RtmUI.state.unBusy && !{BUTTONS}[0]", 'the runs')


async def stopped(page):
    """Stop pressed, with something finished: over once what there is has been drawn, which is a moment after the runs have ended."""
    await A.press(page, '#rtmStop')
    await A.need(page, "/What was finished is drawn\\.$/.test(%s)" % STATUS, 'what was finished')
    await over(page)


async def go(page, button):
    await A.press(page, button)
    await over(page)


async def held(page, button):
    """The runs begun, and what comes of them held back: as many workers as there may be at it, and nothing done yet."""
    await page.ev("(() => { window.__heldBack = []; window.__hold = () => true; })()")
    await A.press(page, button)
    await A.need(page, f"{AT_IT} === 3", 'three workers at it')


async def partly(page, button, hold, least=1):
    """The runs begun, those that `hold` says so of held back, until there are both some of these and `least` that are done."""
    await page.ev(f"(() => {{ window.__heldBack = []; window.__passed = []; window.__hold = {hold}; }})()")
    await A.press(page, button)
    await A.need(page, f'window.__heldBack.length > 0 && window.__passed.length >= {least}', 'some runs done and some held back')


async def part_same(page):
    """The same runs by one worker and by three."""
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'sweep', 'parameter:kf', '0.002 to 0.2 in 12 log')
    check('what is typed is counted before it is run', await page.ev("document.getElementById('rtmSwCount').textContent"), '12 runs: 0.002, 0.00304, 0.00462 … 0.2.')
    await page.ev('window.__cores = 1')
    await go(page, '#rtmSwGo')
    one = await page.ev(CAME % 'swResult')
    said = await page.ev(STATUS)
    check('with one core: twelve runs by the page’s own worker, and no word of how many at a time',
          [said.split(' in ')[0], 'at a time' in said, len(json.loads(one)), await page.ev('window.__workers.length')], ['12 of 12 runs done', False, 12, 1])

    await page.ev('window.__cores = 4')
    await held(page, '#rtmSwGo')
    during = await A.settle(page, STATUS, 'Running 12 times, 3 at a time: 0 done')
    check('with four, three at a time, and the line says so while they go', [during, await page.ev(BUTTONS)], ['Running 12 times, 3 at a time: 0 done', [True, False, True, False]])
    await page.ev('window.__free()')
    await over(page)
    said = await page.ev(STATUS)
    check('  the same numbers to the last bit, in the same order', await page.ev(CAME % 'swResult') == one)
    check('  the line says how many at a time, and so does the record that goes with a file',
          [said.split(' in ')[0], said.split(' s, ')[-1], [v.split(' in ')[0] + ' … ' + v.split(' s, ')[-1] for w, v in await page.ev("RtmUI.CHARTS.sweep.asked().rows()") if w == 'Runs']],
          ['12 of 12 runs done', '3 at a time.', ['12, … 3 at a time']])
    check('  the workers started for them are ended, the page’s own is not, and it goes on answering',
          [await page.ev('window.__workers.map((w) => w.__gone)'), await page.ev("document.getElementById('rtmChartSw').data[0].x.length")], [[False, True, True], 12])
    await shot(page, 'lanes-same')
    await A.run(page)
    check('  a run of the model is by the same worker', await page.ev('window.__workers.length'), 3)
part_same.opens = dict(source=WORKERS)


async def part_stop(page):
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'sweep', 'parameter:kf', '0.002 to 0.2 in 12 log')
    await go(page, '#rtmSwGo')
    whole = await page.ev(CAME % 'swResult')
    # Before anything has come of it.
    await held(page, '#rtmSwGo')
    await A.press(page, '#rtmStop')
    check('stopped before any run was finished: what was drawn stays, and the buttons are there again',
          [await A.settle(page, BUTTONS, AT_REST), await page.ev(STATUS), await page.ev(CAME % 'swResult') == whole], [AT_REST, 'Stopped.', True])
    check('  with every worker that was at it ended', await page.ev('window.__workers.filter((w) => !w.__gone && w.__asked.length).length'), 0)

    # In the middle of it: the values above 0.05 are held back.
    await partly(page, '#rtmSwGo', '(runs) => runs.some(([v]) => v > 0.05)')
    await stopped(page)
    said = await page.ev(STATUS)
    n = await page.ev('RtmUI.state.swResult.reply.runs.length')
    check('stopped in the middle: the finished runs are drawn, and the line says how many they are',
          [0 < n < 12, said.startswith(f'{n} of 12 runs done in '), said.endswith(f'; stopped before the other {12 - n}. What was finished is drawn.')] == [True] * 3 or [n, said], True)
    kept = await page.ev("RtmUI.state.swResult.reply.runs.map((r) => [r.nth, r.values[0]])")
    check('  each with its own value and number, whichever worker had it', kept, [[r['nth'], r['values'][0]] for r in json.loads(whole) if r['nth'] in [k for k, _ in kept]])
    note = await page.ev("document.getElementById('rtmSwNote').textContent")
    record = [v for w, v in await page.ev("RtmUI.CHARTS.sweep.asked().rows()") if w == 'Runs']
    check('  under the chart and in the record too', [f'stopped before the other {12 - n}' in note or note, record[0].startswith(f'{n} of 12, in ') or record, record[0].endswith(f'stopped before the other {12 - n}') or record], [True] * 3)
    check('  the chart has as many points', await page.ev("document.getElementById('rtmChartSw').data[0].y.filter((y) => y !== null).length"), n)
    await shot(page, 'lanes-stop')
    await page.ev('window.__free()')
    await go(page, '#rtmSwGo')
    check('and run again it is whole', await page.ev(CAME % 'swResult') == whole)

    # Two things varied, and stopped: a map or curves with gaps in them, and no error.
    await page.ev("(() => { const e = document.getElementById('rtmSwWhat2'); e.value = 'parameter:kb'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await page.ev("(() => { for (const [id, v] of [['rtmSwValues', '0.01, 0.02, 0.1'], ['rtmSwValues2', '0.001, 0.002, 0.004']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    check('two things varied: the pairs are counted', await page.ev("document.getElementById('rtmSwCount').textContent"), '9 runs: 0.01, 0.02, 0.1; each with 0.001, 0.002, 0.004.')
    await partly(page, '#rtmSwGo', '(runs) => runs.some(([a, b]) => b > 0.002 || (a > 0.05 && b > 0.001))')
    await stopped(page)
    ways = await page.ev("[...document.getElementById('rtmSwShow').options].map((o) => o.value)")
    drawn = []
    for way in ways:
        await page.ev("(() => { const e = document.getElementById('rtmSwShow'); e.value = %s; e.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(way))
        drawn.append(await page.ev("document.getElementById('rtmSwNote').textContent.length > 0 && !document.getElementById('rtmChartSw').hidden"))
    check('  and stopped among them, each way of showing them draws what there is', [len(ways) > 2, all(drawn)], [True, True])
part_stop.opens = dict(source=WORKERS)


async def part_breaks(page):
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'sweep', 'parameter:kf', '0.002 to 0.2 in 12 log')
    await go(page, '#rtmSwGo')
    whole = await page.ev(CAME % 'swResult')

    # What the page's own has is held back, so that the others have the rest; one of them breaks down on the second thing it is asked.
    await page.ev("(() => { window.__fell = 0; let left = 1; window.__breaks = (runs, w) => w !== window.__workers[0] && w.__asked.length > 1 && left-- > 0; })()")
    await page.ev("(() => { window.__hold = (runs, w) => w === window.__workers[0] && w.__asked.filter((a) => a.runs !== runs).length > 1; })()")
    await choose(page, 'sweep', 'parameter:kf', '0.002 to 0.2 in 40 log')
    await A.press(page, '#rtmSwGo')
    await A.need(page, 'window.__fell === 1', 'a worker that breaks down')
    await page.ev('window.__free()')
    await over(page)
    runs = json.loads(await page.ev(CAME % 'swResult'))
    check('a worker that breaks down in the middle of it: another has its runs, and none is missing',
          [[r['nth'] for r in runs] == list(range(40)), all(r['ok'] for r in runs), (await page.ev(STATUS)).split(' in ')[0]], [True, True, '40 of 40 runs done'])
    await page.ev('window.__breaks = null')
    await choose(page, 'sweep', 'parameter:kf', '0.002 to 0.2 in 12 log')

    # The others never come up: the page's own has them all.
    for how, said in (('falls', 'workers that cannot be loaded'), ('throws', 'no more workers to be had')):
        await page.ev(f"(() => {{ window.__never = '{how}'; window.__workers.length = 1; window.__heldBack = []; window.__hold = () => true; }})()")
        await A.press(page, '#rtmSwGo')
        await A.need(page, "/ 3 at a time/.test(%s)" % STATUS, 'the others asked for')
        await A.need(page, 'window.__heldBack.length > 0', 'the first runs')
        await page.ev('window.__free()')
        await over(page)
        check(f'{said}: the page’s own has every run', [await page.ev(CAME % 'swResult') == whole, 'at a time' in await page.ev(STATUS)], [True, False])
    await page.ev('window.__never = false')

    # The page's own breaks down: it is asked first.
    await page.ev("(() => { let left = 1; window.__breaks = () => left-- > 0; })()")
    await go(page, '#rtmSwGo')
    check('the page’s own worker that breaks down is started again, and none of the runs is missing', await page.ev(CAME % 'swResult') == whole)

    # One run that no worker gets through.
    values = [r['values'][0] for r in json.loads(whole)]
    await page.ev("(() => { window.__breaks = (runs) => runs.some(([v]) => v === %r); })()" % values[7])
    await go(page, '#rtmSwGo')
    runs = json.loads(await page.ev(CAME % 'swResult'))
    said = await page.ev(STATUS)
    want = f'; kf = {await page.ev("RtmUI.fmtNumber(%r)" % values[7])} failed: the background worker broke down on it twice (RangeError: Array buffer allocation failed)'
    check('a run that every worker breaks down on is one that failed, and the others are there',
          [[r['nth'] for r in runs if not r['ok']], len(runs), said.startswith('11 of 12 runs done in ') or said, said.endswith(want) or said], [[7], 12, True, True])
    check('  the others with the numbers they had', [r for r in runs if r['ok']] == [r for r in json.loads(whole) if r['nth'] != 7])
    await shot(page, 'lanes-broke')
    await page.ev('window.__breaks = null')
    await A.run(page)
    check('  and the model runs as ever', (await page.ev(STATUS)).startswith('Done'))
part_breaks.opens = dict(source=WORKERS)


async def part_uncertainty(page):
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'uncertainty')
    await A.fill(page, '#rtmUnN', '40')
    await A.key(page, 'Tab')
    await page.ev('window.__cores = 1')
    await go(page, '#rtmUnGo')
    one = await page.ev(CAME % 'unResult')
    check('forty draws and the model as written, by one worker', [len(json.loads(one)), (await page.ev(STATUS)).split(' in ')[0]], [41, '40 of 40 runs done'])
    await page.ev('window.__cores = 4')
    await held(page, '#rtmUnGo')
    await page.ev('window.__free()')
    await over(page)
    check('  by three: the same draws, the same numbers', [await page.ev(CAME % 'unResult') == one, 'at a time' in await page.ev(STATUS)], [True, True])

    # Stopped with the model as written among the finished, and before it.
    # (The first two parts that are asked for are let through: the model as written, and some of the draws.)
    await partly(page, '#rtmUnGo', '((parts) => (runs) => { parts.add(runs); return [...parts].indexOf(runs) > 1; })(new Set())', 2)
    await stopped(page)
    n = await page.ev('RtmUI.state.unResult.reply.runs.length - 1')
    said = await page.ev(STATUS)
    check('stopped in the middle: the draws that were finished, counted without the model as written',
          [await page.ev('[RtmUI.state.unResult.withBase, RtmUI.state.unResult.reply.runs[0].nth]'), said.startswith(f'{n} of 40 runs done in ') or said, f'; stopped before the other {40 - n}.' in said or said], [[True, 0], True, True])
    await partly(page, '#rtmUnGo', '(runs) => runs.some(([v]) => v === 0.02)', 40)
    await stopped(page)
    said = await page.ev(STATUS)
    note = await page.ev("document.getElementById('rtmUnNote').textContent")
    check('  and with every draw made, but not the model as written: that is said of it',
          [await page.ev('[RtmUI.state.unResult.withBase, RtmUI.state.unResult.reply.runs.length]'), said.startswith('40 of 40 runs done in ') or said,
           said.endswith('; stopped before the model as it is written was run. What was finished is drawn.') or said, note.endswith('; stopped before the model as it is written was run') or note], [[False, 40], True, True, True])
    drawn = []
    for way in await page.ev("[...document.getElementById('rtmUnShow').options].map((o) => o.value)"):
        await page.ev("(() => { const e = document.getElementById('rtmUnShow'); e.value = %s; e.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(way))
        drawn.append(await page.ev("document.getElementById('rtmUnNote').textContent.length > 0"))
    check('  each way of showing them has something to show', all(drawn) and len(drawn) > 2)
    await shot(page, 'lanes-uncertainty')
part_uncertainty.opens = dict(source=WORKERS)


async def part_each(page):
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'sweep')
    await page.ev("(() => { const e = document.getElementById('rtmSwWhat'); e.value = '*each'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    check('each constant in turn has no list, and nothing is said of one', await page.ev("document.getElementById('rtmSwCount').hidden"), True)
    await page.ev('window.__cores = 1')
    await go(page, '#rtmSwGo')
    one = await page.ev(CAME % 'swResult')
    check('two constants, each raised and lowered, and the model as written', [len(json.loads(one)), (await page.ev(STATUS)).split(' in ')[0]], [5, '5 of 5 runs done'])
    ranked = await page.ev("document.getElementById('rtmChartSw').data.map((d) => [[...d.x], [...d.y]])")
    await page.ev('window.__cores = 4')
    await held(page, '#rtmSwGo')
    await page.ev('window.__free()')
    await over(page)
    check('  the same by three workers, and drawn the same', [await page.ev(CAME % 'swResult') == one, await page.ev("document.getElementById('rtmChartSw').data.map((d) => [[...d.x], [...d.y]])") == ranked], [True, True])
    # Stopped before the model as written was run: nothing to set another against, and what was drawn stays.
    await partly(page, '#rtmSwGo', '(runs) => runs.some((r) => r.target < 0)')
    await A.press(page, '#rtmStop')
    await over(page)
    check('stopped before the model as written was run: what was drawn stays', [await page.ev(STATUS), await page.ev(CAME % 'swResult') == one], ['Stopped.', True])
    # And with one of a constant's two missing.
    await partly(page, '#rtmSwGo', '(runs) => runs.some((r) => r.target === 1 && r.factor < 1)')
    await A.need(page, 'window.__passed.filter((r) => r.target < 1).length === 3', 'the model as written and both of the first constant\'s')
    await stopped(page)
    said = await page.ev(STATUS)
    n = await page.ev('RtmUI.state.swResult.reply.runs.length')
    note = await page.ev("document.getElementById('rtmSwNote').textContent")
    check('stopped with one constant done: that one is ranked, and the note says that the rest were not run',
          [said.startswith(f'{n} of 5 runs done in ') or said, f'stopped before the other {5 - n}' in note or note, await page.ev("document.getElementById('rtmChartSw').data[0].y.length")], [True, True, 1])
part_each.opens = dict(source=WORKERS)


async def part_alone(page):
    """No worker to be had at all: the runs are on the page itself, which is drawn between two of them, and hears Stop."""
    await A.set_text(page, FLOWS)
    await A.compiled(page)
    await choose(page, 'sweep', 'parameter:kf', '1e-5, 2e-5, 4e-5')
    await go(page, '#rtmSwGo')
    check('with no workers the runs are made on the page itself', (await page.ev(STATUS)).split(' in ')[0], '3 of 3 runs done')
    await choose(page, 'sweep', 'parameter:kf', '1e-6 to 1e-4 in 400')
    await A.press(page, '#rtmSwGo')
    await A.need(page, "RtmUI.state.swBusy && /^Running /.test(%s)" % STATUS, 'the runs to begin')
    await stopped(page)
    said = await page.ev(STATUS)
    n = await page.ev('RtmUI.state.swResult.reply.runs.length')
    check('  Stop is heard between two of them, and keeps what was finished',
          [0 < n < 400 or n, said.startswith(f'{n} of 400 runs done in ') or said, said.endswith(f'; stopped before the other {400 - n}. What was finished is drawn.') or said], [True] * 3)
part_alone.opens = dict(source='window.Worker = undefined;')


async def part_lists(page):
    """What is typed, read before it is run."""
    await A.set_text(page, FADES)
    await A.compiled(page)
    await choose(page, 'sweep', 'parameter:kf', '')
    count = "[document.getElementById('rtmSwCount').hidden, document.getElementById('rtmSwCount').textContent]"
    for typed, want in (
            ('0,5; 1; 2', '3 runs: 0.5, 1, 2.'),
            ('0.5, 1, 2', '3 runs: 0.5, 1, 2.'),
            ('1e-6 to 1e-4 in 3 log', '3 runs: 0.000001, 0.00001, 0.0001.'),
            ('0,1 to 0,3 in 3', '3 runs: 0.1, 0.2, 0.3.'),
            ('0,5', '0,5 may be one number or two: write 0.5, or a blank after the comma.'),
            ('1 to 9 in 1', 'A range has two values or more in it.'),
            ('0 to 9 in 3 log', 'A range spaced in the logarithm goes from one number above nought to another.'),
            ('1 to 500 in 500', '500 runs: 400 are the most there may be.')):
        await choose(page, 'sweep', 'parameter:kf', typed)
        check(f'“{typed}” is read as it is meant, or it is said what is wrong with it', await page.ev(count), [False, want])
    before = await page.ev('RtmUI.state.swResult')
    await A.press(page, '#rtmSwGo')
    check('  and what cannot be run is not', [await page.ev(STATUS), await page.ev('RtmUI.state.swResult') == before, await page.ev(BUTTONS)],
          ['Not run: that is 500 runs, and 400 are the most there may be.', True, AT_REST])

    # A number that nothing in the model reads.
    await A.set_text(page, STILL)
    await A.compiled(page)
    await choose(page, 'sweep', 'setting:VELOCITY', '1e-7, 1e-6, 1e-5')
    await go(page, '#rtmSwGo')
    said = await page.ev(STATUS)
    check('where every run came out the same, that is said, with what the text’s own list says of it',
          said.split(' s')[-1] if ' s.' not in said else said.split(' s.', 1)[1].split(', ')[-1],
          ' Every run came out the same: VELOCITY has no part in what this model works out. VELOCITY is given, but ADVECTION is not on: the water stands still.'.split(', ')[-1])
    await choose(page, 'sweep', 'rate:A => | k', '1e-4, 1e-3')
    if await page.ev("document.getElementById('rtmSwWhat').value") == 'rate:A => | k':
        await go(page, '#rtmSwGo')
        check('  and not where they did not', 'came out the same' in await page.ev(STATUS), False)
part_lists.opens = dict(source=WORKERS)


main({'same': part_same, 'stop': part_stop, 'breaks': part_breaks, 'uncertainty': part_uncertainty, 'each': part_each, 'alone': part_alone, 'lists': part_lists})
