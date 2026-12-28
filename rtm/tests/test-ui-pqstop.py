#!/usr/bin/env python3
"""rtm.html, PHREEQC stopped and PHREEQC broken down, in a real browser: whatever PHREEQC is at -- a model written with
its own TRANSPORT beside it, a run looked at, inverse models, a batch, waters rebuilt, the Simple Functions' database --
the button that began it stops it, and so does the Stop of the run; nothing on the page is changed by it, the next question
is answered, and with the reader's own database. A batch keeps every row it finished, whether it was stopped, ended in the
middle of a run that takes minutes, or a PHREEQC of it broke down. test-pqlanes.js proves the rules of the last without a page.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-pqstop.py [part ...] [--together N]
"""
import json
import re

from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
# A hundred cells of a column for a million shifts: hours.
HOURS = """SOLUTION 1-100
  pH 7
  Na 1
  Cl 1
EXCHANGE 1-100
  X 0.1
  -equilibrate 1
SOLUTION 0
  pH 7
  Ca 1
  Cl 2
TRANSPORT
  -cells 100
  -shifts 1000000
  -time_step 3600
END
"""
SMALL = "SOLUTION 1\n  pH 7\n  Na 1\n  Cl 1\nEND\n"
# Two hundred cells to look at.
COLUMN = """<SETTINGS>
MODE = transport
CELLS = 200
LENGTH = 0.1
DIFFUSION = 1
LEFT = neumann
RIGHT = neumann
TEND = 100

<SPECIES>
Na+ 1E-3 D=1E-9
Cl- 1E-3 D=1E-9
H+ 1E-7 D=1E-9
OH- 1E-7 D=1E-9
H2O 55.56 fixed

<REACTIONS>
H+ + OH- => H2O, k = 1
"""
# What each of PHREEQC's buttons says, whether it can be pressed, and the run's own Stop.
BUTTONS = """(() => { const b = (id) => { const e = document.getElementById(id); return [e.textContent.trim(), !e.disabled]; };
  return { write: b('rtmPqWrite'), look: b('rtmPqLook'), inv: b('rtmPqInvGo'), batch: b('rtmPqBatchGo'), stop: b('rtmStop') }; })()"""
# Every worker the page starts, kept, so that one of PHREEQC's can be made to fail as a browser says it failed.
WATCHED = """(() => { const Own = window.Worker; window.__workers = [];
  window.Worker = class extends Own { constructor(u, o) { super(u, o); this.__url = String(u); this.__gone = false; window.__workers.push(this);
      this.__up = new Promise((go) => this.addEventListener('message', () => setTimeout(go, 0), { once: true })); if (window.__born) window.__born(this); }
    terminate() { this.__gone = true; super.terminate(); } };
  window.__phreeqcs = () => window.__workers.filter((w) => /phreeqc/.test(w.__url));
  // (It falls before it is ended: one that is ended hears nothing more in Safari's engine.)
  window.__fell = (w) => { w.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught RuntimeError: memory access out of bounds', cancelable: true })); w.terminate(); }; })();"""
PHREEQCS = "[window.__phreeqcs().length, window.__phreeqcs().filter((w) => !w.__gone).length]"

BATCH = """SOLUTION 1
  pH 7 charge
  units mmol/kgw
  Na {Na}
  Cl {Na}
%sSELECTED_OUTPUT 1
  -reset false
  -totals Na
END
"""
# A reaction of nothing to speak of in so many steps, each of some fifty millionths of a second: what a row takes.
STEPS = 'REACTION 1\n  NaCl 1\n  1e-9 mmol in %d steps\nSAVE solution 1\nEND\nUSE solution 1\n'
# Every row its own number, and a refused one in every fifty: a word where the amount belongs.
def table(n, refused=0):
    return 'water,Na\n' + ''.join(f'w{i + 1},{"none" if refused and i % refused == refused - 1 else i % 90 + 1}\n' for i in range(n))


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')


async def panel(page, text, beside=False):
    """From PHREEQC… open on the Model tab with an input in it."""
    await tab(page, 'model')
    if not await page.ev("!document.getElementById('rtmPq').hidden"):
        await A.press(page, '#rtmPqToggle')
    await A.fill(page, '#rtmPqWater', text)
    await page.ev('document.activeElement.blur()')
    if beside:
        await A.need(page, "!!document.getElementById('rtmPqBesideT').getClientRects().length", 'the tick for its own TRANSPORT')
        if not await page.ev("document.getElementById('rtmPqBesideT').checked"):
            await A.press(page, '#rtmPqBesideT')


async def waters(page, n, text, refused=0, name='waters.csv'):
    await tab(page, 'batch')
    await A.give_files(page, '#rtmPqBatchFile', [[name, table(n, refused)]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').includes('%s row')" % f'{n:,}', 'the table')
    await page.ev("(() => { const t = document.getElementById('rtmPqBatchText'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true }));"
                  " t.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(text))


async def begun(page):
    """The batch begun: how far the status line was when it was."""
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchGo')
    return since


async def ended(page, since, limit=None):
    done = "window.__said.slice(%d).find((s) => / run through PHREEQC |could not be run|could be made: |Stopped before/.test(s)) || null" % since
    await A.until(page, f'!!({done}) && !RtmUI.pq.batchRunning', limit)
    return await page.ev(done)

# What a batch has: how many runs, whether they are in the table's order, how many have their own water's sodium, how many
# were refused, of the rows that are to be, and how many are lost.
KEPT = """(() => { const v = RtmUI.pq.batchResult; if (!v) return null; const at = v.head.indexOf('Na(mol/kgw)');
  const given = (r) => Number(v.source.rows[r.row][1]) / 1000;
  return { runs: v.runs.length, ordered: v.runs.every((r, i) => !i || r.row > v.runs[i - 1].row),
    right: v.runs.filter((r) => r.values && Math.abs(r.values[at] / given(r) - 1) < 1e-6).length,
    refused: v.runs.filter((r) => !r.values && !r.lost && v.source.rows[r.row][1] === 'none').length, lost: v.runs.filter((r) => r.lost).length, stopped: v.stopped }; })()"""


async def part_write(page):
    await A.compiled(page)
    was = await page.ev(A.TEXT)
    await panel(page, HOURS, beside=True)
    await A.press(page, '#rtmPqWrite')
    said = "document.getElementById('rtmStatus').textContent.slice(0, 74)"
    check('writing a model with PHREEQC\'s own column of it says what it is at', await A.settle(page, said, 'Writing the model through PHREEQC, and running its own TRANSPORT of the in'),
          'Writing the model through PHREEQC, and running its own TRANSPORT of the in')
    going = {'write': ['Stop', True], 'look': ['Look through PHREEQC', False], 'inv': ['Find the models', False], 'stop': ['Stop', True]}
    got = await A.when(page, BUTTONS, 10, **going)
    check('its button is its Stop, the other two wait, and the run\'s Stop can be pressed as well', {k: got[k] for k in going}, going)
    await shot(page, 'pqstop-writing')
    await A.need(page, 'window.__phreeqcs().length === 1 && RtmUI.pq.own && RtmUI.pq.own.worker === window.__phreeqcs()[0]', 'its worker')
    # In the middle of the column: PHREEQC takes nothing in until it is done, so what ends it is the end of its worker.
    await A.need(page, "RtmUI.pq.pending.size === 1", 'the question under way')
    await A.press(page, '#rtmPqWrite')
    check('stopped by it: the worker is ended, and the page says that nothing was written', await A.settle(page, STATUS, 'Stopped: no model is written, and the text is as it was.', 5),
          'Stopped: no model is written, and the text is as it was.')
    check('  the text is as it was, the worker gone, every button as it was before',
          [await page.ev(A.TEXT) == was, await page.ev(PHREEQCS), await page.ev(BUTTONS)],
          [True, [1, 0], {'write': ['Write the model', True], 'look': ['Look through PHREEQC', True], 'inv': ['Find the models', True],
                          'batch': ['Run every row', True], 'stop': ['Stop', False]}])
    # Begun again, and stopped by the run's Stop.
    await A.press(page, '#rtmPqWrite')
    await A.until(page, "!document.getElementById('rtmStop').disabled", 10)
    await A.press(page, '#rtmStop')
    check('begun again and stopped by the run\'s Stop: the same', [await A.settle(page, STATUS, 'Stopped: no model is written, and the text is as it was.', 5), await page.ev(PHREEQCS)],
          ['Stopped: no model is written, and the text is as it was.', [2, 0]])
    # A double click on Write begins it and does not stop it.
    since = await page.ev('window.__said.length')
    await A.twice(page, '#rtmPqWrite', "document.getElementById('rtmPqWrite').textContent === 'Stop'")
    check('the second click of a double one is no Stop', [await page.ev("document.getElementById('rtmPqWrite').textContent"),
          await page.ev("window.__said.slice(%d).some((s) => /^Stopped/.test(s))" % since)], ['Stop', False])
    # By the keyboard: the button keeps the focus through all of it.
    await page.ev("document.getElementById('rtmPqWrite').focus()")
    await A.key(page, 'Enter')
    await A.settle(page, STATUS, 'Stopped: no model is written, and the text is as it was.', 5)
    check('Enter on it stops it, and the focus is still on it', [await page.ev(STATUS), await page.ev("document.activeElement.id")],
          ['Stopped: no model is written, and the text is as it was.', 'rtmPqWrite'])
    # The next question starts another, which answers.
    await panel(page, SMALL)
    await A.press(page, '#rtmPqWrite')
    check('and a small water next is written into a model', [await A.until(page, "/SOLUTION|Na\\+/.test(%s) && %s !== %s" % (A.TEXT, A.TEXT, json.dumps(was))),
          (await page.ev(PHREEQCS))[1]], [True, 1])


async def part_look(page):
    # A column of two hundred cells looked at at every stored time: some seconds of PHREEQC.
    await A.set_text(page, COLUMN)
    await A.compiled(page)
    said = await A.run(page)
    check('a run to look at', said[:4], 'Done')
    await tab(page, 'phreeqc')
    await A.fill(page, '#rtmPqTimes', ' '.join(str(k) for k in range(1, 100)))
    await page.ev('document.activeElement.blur()')
    await A.press(page, '#rtmPqLook')
    await A.need(page, "document.getElementById('rtmPqLook').textContent === 'Stop' && !document.getElementById('rtmStop').disabled", 'the look under way')
    await A.need(page, "!document.getElementById('rtmProgress').hidden && document.getElementById('rtmProgressFill').getBoundingClientRect().width > 0", 'progress')
    await shot(page, 'pqstop-looking')
    await A.press(page, '#rtmPqLook')
    want = 'Stopped before PHREEQC had looked at all of the waters.'
    check('a look at a run stopped on its button', [await A.settle(page, STATUS, want, 5), await page.ev('RtmUI.pq.view')], [want, None])
    # A look that is done, then another stopped: what is shown stays, and is said to be the one before.
    await A.fill(page, '#rtmPqTimes', '100')
    await page.ev('document.activeElement.blur()')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqLook')
    await A.need(page, "window.__said.slice(%d).some((s) => /^PHREEQC looked at/.test(s))" % since, 'a look that is done')
    await A.fill(page, '#rtmPqTimes', ' '.join(str(k) for k in range(1, 100)))
    await page.ev('document.activeElement.blur()')
    await A.press(page, '#rtmPqLook')
    await A.need(page, "!document.getElementById('rtmStop').disabled", 'the look under way')
    await A.press(page, '#rtmStop')
    want = 'Stopped before PHREEQC had looked at all of the waters: what is shown is the look before.'
    check('one stopped by the run\'s Stop: the look before is still there, and said to be that', [await A.settle(page, STATUS, want, 5), await page.ev('!!RtmUI.pq.view')], [want, True])
    # Inverse models, with their own button.
    await A.press(page, '#rtmPqLook')
    await A.until(page, "document.getElementById('rtmPqLook').textContent === 'Stop'", 5)
    check('while it looks, inverse models wait for it', await page.ev("document.getElementById('rtmPqInvGo').disabled"), True)
    await A.press(page, '#rtmPqLook')
    await A.until(page, '!RtmUI.pq.busy', 5)


async def part_both(page):
    """A run and PHREEQC at once: the run is stopped first, and what PHREEQC is at by the next press."""
    await A.compiled(page)
    await panel(page, HOURS, beside=True)
    await A.press(page, '#rtmPqWrite')
    await A.need(page, "document.getElementById('rtmPqWrite').textContent === 'Stop'", 'the model being written')
    await A.press(page, '#rtmRun')
    await A.need(page, 'RtmUI.state.running && (window.__late = []) && true', 'the run')
    await A.press(page, '#rtmStop')
    await A.need(page, '!RtmUI.state.running', 'the run stopped')
    check('a run and a model being written at once: Stop ends the run, and can be pressed again for PHREEQC',
          [await page.ev('RtmUI.pq.busy'), (await page.ev(STATUS))[:7], await A.until(page, "!document.getElementById('rtmStop').disabled", 5)], [True, 'Stopped', True])
    await A.press(page, '#rtmStop')
    want = 'Stopped: no model is written, and the text is as it was.'
    check('  which that one stops', [await A.until(page, '!RtmUI.pq.busy', 5), await A.settle(page, STATUS, want, 5), await A.until(page, "document.getElementById('rtmStop').disabled", 5)], [True, want, True])
    await page.ev('window.__let()')


async def part_batch(page):
    await waters(page, 6000, BATCH % (STEPS % 1000), refused=50)
    since = await begun(page)
    going = "document.getElementById('rtmPqBatchGo').textContent"
    check('while a batch runs, its button is its Stop', await A.settle(page, going, 'Stop'), 'Stop')
    row = r"(() => { const m = /row ([\d,]+) of/.exec(document.getElementById('rtmStatus').textContent); return m ? Number(m[1].replace(/,/g, '')) : 0; })()"
    await A.need(page, f'{row} >= 200', 'two hundred rows')
    await shot(page, 'pqstop-batch')
    await A.press(page, '#rtmPqBatchGo')
    said = await ended(page, since)
    v = await page.ev(KEPT)
    n = v['runs']
    check('stopped: every row that was done is there, in its order, each with its own water, the refused with what was said',
          [v['ordered'], v['right'] + v['refused'], v['lost'], v['stopped'], 200 <= n < 6000], [True, n, 0, True, True])
    check('  and the page says of how many', [(said or '').startswith(f'Stopped: {n:,} of 6,000 rows run through PHREEQC '),
          (await page.ev("document.getElementById('rtmPqBatchNote').textContent")).startswith(f'{n:,} rows of waters.csv, stopped after {n:,} of 6,000; ')], [True, True])
    check('  its button begins a batch again, and no worker of the batch is left but the page\'s own', [await page.ev(going), (await page.ev(PHREEQCS))[1]], ['Run every row', 1])
    # Stopped by the run's Stop; then one whole.
    since = await begun(page)
    await A.need(page, f'{row} >= 100', 'a hundred rows')
    await A.press(page, '#rtmStop')
    said = await ended(page, since)
    check('the run\'s Stop does the same', [(said or '')[:9], (await page.ev(KEPT))['stopped'], await A.settle(page, "document.getElementById('rtmStop').disabled", True, 5)], ['Stopped: ', True, True])
    await waters(page, 1000, BATCH % '', refused=50, name='fewer.csv')
    since = await begun(page)
    said = await ended(page, since)
    v = await page.ev(KEPT)
    check('and a batch left to run has every row', [v['runs'], v['right'], v['refused'], v['stopped'], bool(re.match(r'1,000 of 1,000 rows run through PHREEQC .*; 20 refused by PHREEQC, each with what it said\.$', said or ''))],
          [1000, 980, 20, False, True])


async def part_now(page):
    # Rows of some hours each, but the first few: what is finished is kept, and the rest is not waited for.
    text = BATCH % '' + 'END\n'
    text = text.replace('SELECTED_OUTPUT 1', '{long}SELECTED_OUTPUT 1')
    await tab(page, 'batch')
    long = 'RATES;Slow; -start; 10 SAVE 1e-12 * TIME; -end;KINETICS 1;Slow; -formula NaCl 1; -m 1; -steps 1e9 in 500000 steps;'
    rows = 'water,Na,long\n' + ''.join(f'w{i + 1},{i + 1},"{long if i >= 5 else ""}"\n' for i in range(8))
    await A.give_files(page, '#rtmPqBatchFile', [['slow.csv', rows]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').includes('8 rows')", 'the table')
    await page.ev("(() => { const t = document.getElementById('rtmPqBatchText'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true }));"
                  " t.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(text.replace('{long}', '{long}\n')))
    since = await begun(page)
    go = "document.getElementById('rtmPqBatchGo').textContent"
    await A.need(page, f"{go} === 'Stop'", 'the batch')
    await page.ev('new Promise((r) => setTimeout(r, 1500))')
    await A.press(page, '#rtmPqBatchGo')
    check('a row that takes hours: Stop waits for it', [await page.ev(go), await page.ev(STATUS)], ['Stopping…', 'Stopping: what is under way is finished first…'])
    check('  and after three seconds offers to end it', [await A.settle(page, go, 'Stop now', 10), await page.ev(STATUS)],
          ['Stop now', 'PHREEQC is still at the runs under way. “Stop now” ends them where they are: every finished one is kept.'])
    await shot(page, 'pqstop-now')
    await A.press(page, '#rtmPqBatchGo')
    said = await ended(page, since, 5)
    v = await page.ev(KEPT)
    check('  which ends it at once, the rows before it kept', [(said or '')[:46], v and v['runs'], v and v['right'], (await page.ev(PHREEQCS))[1]],
          ['Stopped: 5 of 8 rows run through PHREEQC 3.8.6', 5, 5, 0])
    # Every row such a one: nothing to keep, and the batch before is still shown.
    await A.give_files(page, '#rtmPqBatchFile', [['slower.csv', 'water,Na,long\n' + ''.join(f'w{i + 1},{i + 1},"{long}"\n' for i in range(3))]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').includes('3 rows')", 'the table')
    since = await begun(page)
    await A.need(page, f"{go} === 'Stop'", 'the batch')
    await A.press(page, '#rtmStop')
    await A.need(page, f"{go} === 'Stop now'", 'Stop now')
    await A.press(page, '#rtmStop')
    said = await ended(page, since, 5)
    check('stopped before any row was finished: said, and the batch before is still there', [said, (await page.ev(KEPT))['runs']],
          ['Stopped before a row was finished: what is shown is the batch before.', 5])


async def part_dies(page):
    await waters(page, 3000, BATCH % (STEPS % 300))
    row = r"(() => { const m = /row ([\d,]+) of/.exec(document.getElementById('rtmStatus').textContent); return m ? Number(m[1].replace(/,/g, '')) : 0; })()"
    since = await begun(page)
    await A.need(page, f'{row} >= 300 && window.__phreeqcs().length > 1', 'three hundred rows, by more than one PHREEQC')
    n = (await page.ev(PHREEQCS))[0]
    await page.ev('window.__fell(window.__phreeqcs()[window.__phreeqcs().length - 1])')
    said = await ended(page, since)
    v = await page.ev(KEPT)
    # (a new PHREEQC in its place, or none where the others have taken the last rows before one is wanted)
    check('one PHREEQC of a batch breaks down: another has its rows, and none is missing', [v['runs'], v['right'], v['lost'], v['stopped'], (said or '')[:27], (await page.ev(PHREEQCS))[0] in (n, n + 1)],
          [3000, 3000, 0, False, '3,000 of 3,000 rows run thr', True])
    # The page's own, too.
    since = await begun(page)
    await A.need(page, f'{row} >= 300', 'three hundred rows')
    await page.ev('window.__fell(RtmUI.pq.own.worker)')
    await ended(page, since)
    v = await page.ev(KEPT)
    check('the page\'s own likewise', [v['runs'], v['right'], v['lost']], [3000, 3000, 0])
    # Each that is given the part with row 1,201 in it: its rows are lost, the others are not.
    await page.ev("""(() => { const Own = window.Worker.prototype.postMessage; window.__broke = 0;
      window.Worker.prototype.postMessage = function (m, ...rest) {
        if (m && m.type === 'batch' && (window.__each || m.rows.some((r) => r[0] === 'w1201'))) { window.__broke += 1; this.__up.then(() => window.__fell(this)); return undefined; }
        return Own.call(this, m, ...rest); }; })()""")
    since = await begun(page)
    said = await ended(page, since)
    v = await page.ev(KEPT)
    check('at every try: those rows are marked, and every other is there', [await page.ev('window.__broke'), v['runs'], v['right'], v['lost'], v['stopped']], [2, 3000, 2800, 200, False])
    check('  how many is said, and why at each of them', [(said or '').split(' s; ')[-1], await page.ev("RtmUI.pq.batchResult.runs.find((r) => r.lost).said"),
          await page.ev("document.getElementById('rtmPqBatchNote').textContent.includes('; 200 lost, as PHREEQC broke down on them twice')")],
          ['200 lost, as PHREEQC broke down on them twice.', 'PHREEQC broke down on it twice (RuntimeError: memory access out of bounds)', True])
    await page.ev('window.__each = true')
    since = await begun(page)
    check('on every row: that nothing could be run is said, and nothing of a version or a time', await ended(page, since),
          'None of the 3,000 runs could be made: PHREEQC broke down on each of them twice (RuntimeError: memory access out of bounds). Load the page again, and try with fewer rows.')
    await page.ev('window.__each = false')
    # What is asked of it by itself: a quick question is asked again, unseen; a long one says so.
    await panel(page, HOURS, beside=True)
    await A.press(page, '#rtmPqWrite')
    await A.need(page, "RtmUI.pq.pending.size === 1", 'the question under way')
    await page.ev('(async () => { const w = RtmUI.pq.own.worker; await w.__up; window.__fell(w); })()')
    check('writing a model: said, and the next question has another', await A.until(page, "/broke down in the middle of it \\(RuntimeError: memory access out of bounds\\), and is started again for the next question/.test(document.getElementById('rtmPqReport').textContent)", 5), True)
    await shot(page, 'pqstop-broke')
    await panel(page, SMALL)
    await A.press(page, '#rtmPqWrite')
    check('  which answers', await A.until(page, "/Na\\+/.test(%s)" % A.TEXT), True)


# No worker of PHREEQC's ever comes up: its scripts cannot be fetched in one, as behind a filter that refuses them there.
# (On a fast moment the worker is up before that: what it says then is not let through.)
NEVER = WATCHED + """window.__born = (w) => { if (!/phreeqc/.test(w.__url) || window.__up) return;
  w.addEventListener('message', (ev) => ev.stopImmediatePropagation());
  setTimeout(() => { w.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught NetworkError: Failed to load script', cancelable: true })); w.terminate(); }, 30); };"""


async def part_never(page):
    await waters(page, 300, BATCH % '')
    since = await begun(page)
    said = await ended(page, since)
    v = await page.ev(KEPT)
    check('where no worker comes up, the page does the batch itself', [v['runs'], v['right'], (said or '')[:23], await page.ev('RtmUI.pq.kind')], [300, 300, '300 of 300 rows run thr', 'inline'])
    # On the page it can still be stopped between its rows.
    await waters(page, 6000, BATCH % (STEPS % 1000), name='more.csv')
    row = r"(() => { const m = /row ([\d,]+) of/.exec(document.getElementById('rtmStatus').textContent); return m ? Number(m[1].replace(/,/g, '')) : 0; })()"
    # A part is two hundred rows: unheard, Stop would end the batch after a whole number of them, as it may once by chance.
    for _ in range(3):
        since = await begun(page)
        await A.need(page, f'{row} >= 5', 'five rows')
        await A.press(page, '#rtmPqBatchGo')
        said = await ended(page, since)
        v = await page.ev(KEPT)
        if v['runs'] % 200:
            break
    check('and Stop is heard between its rows, not at the end of a part', [(said or '')[:9], v['right'] == v['runs'], v['runs'] % 200 > 0], ['Stopped: ', True, True])
    await panel(page, SMALL)
    await A.press(page, '#rtmPqWrite')
    check('anything else says that it holds the page', await A.until(page, "window.__said.some((s) => /PHREEQC holds the page until it is done, and Stop cannot be heard\\.$/.test(s))"), True)
    await A.need(page, '!RtmUI.pq.busy', 'the model written')


async def part_alone(page):
    """No worker at all, as where the page is opened from the disk."""
    await waters(page, 200, BATCH % '')
    since = await begun(page)
    said = await ended(page, since)
    v = await page.ev(KEPT)
    check('with no workers in the browser, the page does it', [v['runs'], v['right'], (said or '')[:23]], [200, 200, '200 of 200 rows run thr'])


async def part_own(page):
    """A database of the reader's own, after a Stop: phreeqc.dat with an element more, so that it alone has an answer."""
    dat = await ex(page, "return (await (await fetch('vendors/phreeqc/phreeqc.dat')).text());")
    mine = dat.replace('SOLUTION_SPECIES', 'Xq  Xq+  0  100  100\nSOLUTION_SPECIES\nXq+ = Xq+\n  log_k 0\n', 1)
    await tab(page, 'batch')
    since = await page.ev('window.__said.length')
    await page.ev("document.getElementById('rtmPqDbFile').value = ''")
    await A.give_files(page, '#rtmPqDbFile', [['mine.dat', mine]])
    await A.need(page, "window.__said.slice(%d).some((s) => /^mine\\.dat is loaded/.test(s))" % since, 'the database')
    text = BATCH.replace('  Cl {Na}\n', '  Cl {Na}\n  Xq 0.5\n').replace('-totals Na', '-totals Na Xq')
    await waters(page, 3000, text % (STEPS % 200))
    since = await begun(page)
    # Another database chosen while it runs is for the next batch, not for the rest of this one.
    await A.need(page, "RtmUI.pq.rows && RtmUI.pq.rows.stop === 'Stop' && window.__phreeqcs().length > 1", 'the batch')
    await page.ev("(() => { const s = document.getElementById('rtmPqBatchDb'); s.value = 'builtin'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await ended(page, since)
    of = "(() => { const v = RtmUI.pq.batchResult, at = v.head.indexOf('Xq(mol/kgw)'); return [v.database, v.runs.every((r) => Math.abs(r.values[at] - 5e-4) < 1e-9)]; })()"
    check('a batch is run with the database it began with, whatever is chosen meanwhile', [await page.ev(of), await page.ev('RtmUI.pq.batchResult.runs.length'), await page.ev('RtmUI.pq.db')],
          [['mine.dat', True], 3000, 'builtin'])
    await page.ev("(() => { const s = document.getElementById('rtmPqBatchDb'); s.value = 'mine.dat'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    # Ended in the middle, so that the next question meets a new worker, which is to have the database again.
    await panel(page, HOURS, beside=True)
    await A.press(page, '#rtmPqWrite')
    await A.need(page, "RtmUI.pq.pending.size === 1", 'the question under way')
    before = (await page.ev(PHREEQCS))[0]
    await A.press(page, '#rtmPqWrite')
    await A.settle(page, STATUS, 'Stopped: no model is written, and the text is as it was.', 5)
    await waters(page, 50, text % '', name='after.csv')
    since = await begun(page)
    await ended(page, since)
    check('after a Stop the next worker has the reader\'s own database again', [await page.ev(of), (await page.ev(PHREEQCS))[0] > before, await page.ev('RtmUI.pq.batchResult.runs.length')], [['mine.dat', True], True, 50])


async def part_simple(page):
    """The Simple Functions on PHREEQC, and waters rebuilt from reference waters."""
    await tab(page, 'batch')
    go = "document.getElementById('rtmPqBatchGo').textContent"
    await page.ev("(() => { const o = window.Worker.prototype.postMessage; window.Worker.prototype.postMessage = function (m, ...r) { if (window.__held && m && m.type === 'load') return undefined; return o.call(this, m, ...r); }; window.__held = true; })()")
    await page.ev("document.querySelector('[data-on-click=\"rtm:pqBatchSf\"]').click()")
    await A.need(page, "!document.getElementById('rtmStop').disabled && RtmUI.pq.pending.size === 1", 'the database being made')
    await A.press(page, '#rtmStop')
    want = 'Stopped: the batch is as it was, and so is its database.'
    check('the Simple Functions\' database stopped while it is made', [await A.settle(page, STATUS, want, 5), await page.ev("RtmUI.pq.db"), await page.ev("document.getElementById('rtmPqBatchText').value")], [want, 'builtin', ''])
    await page.ev("window.__held = false")
    await page.ev("document.querySelector('[data-on-click=\"rtm:pqBatchSf\"]').click()")
    await A.need(page, "/^The batch is set up as the Simple Functions/.test(document.getElementById('rtmStatus').textContent)", 'the Simple Functions')
    since = await begun(page)
    await A.need(page, f"{go} === 'Stop'", 'the batch')
    said = await ended(page, since)
    check('and set up again, it runs', ' run through PHREEQC ' in (said or ''), True)
    # Waters rebuilt: the example's twelve, so many times over that they are not all made before Stop is pressed on a busy computer.
    await page.ev("document.querySelector('[data-on-click=\"rtm:mixPanel\"]').click()")
    await A.need(page, "!document.getElementById('rtmMix').hidden", 'the panel')
    await page.ev("document.querySelector('[data-on-click=\"rtm:mixExample\"]').click()")
    await A.need(page, "RtmUI.pq.batchTable && RtmUI.pq.batchTable.rows.length === 12", 'the example')
    await page.ev("(() => { const t = RtmUI.pq.batchTable; const rows = []; for (let k = 0; k < 4000; k++) rows.push(...t.rows); t.rows = rows; })()")
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmMixGo')
    row = r"(() => { const m = /water ([\d,]+) of/.exec(document.getElementById('rtmStatus').textContent); return m ? Number(m[1].replace(/,/g, '')) : 0; })()"
    await A.need(page, f'{row} >= 50', 'fifty waters')
    check('while waters are rebuilt, the button is its Stop', await page.ev("document.getElementById('rtmMixGo').textContent"), 'Stop')
    await A.press(page, '#rtmMixGo')
    await A.need(page, '!RtmUI.pq.mixRunning', 'the rebuild stopped')
    got = await page.ev("[RtmUI.pq.batchRebuilt.made, RtmUI.pq.batchRebuilt.stopped, RtmUI.pq.batchTable.rows.length]")
    said = await page.ev(STATUS)
    check('stopped, it keeps those made', [50 <= got[0] < 48000, got[1], got[2], said.startswith(f'Stopped: {got[0]:,} of 48,000 waters rebuilt from 3 reference waters')], [True, True, 48000, True])


async def part_phone(page):
    await waters(page, 6000, BATCH % (STEPS % 1000))
    since = await begun(page)
    row = r"(() => { const m = /row ([\d,]+) of/.exec(document.getElementById('rtmStatus').textContent); return m ? Number(m[1].replace(/,/g, '')) : 0; })()"
    await A.need(page, f'{row} >= 100', 'a hundred rows')
    await shot(page, 'pqstop-phone-going')
    await A.press(page, '#rtmPqBatchGo')
    said = await ended(page, since)
    await shot(page, 'pqstop-phone')
    check('on a phone', [(said or '')[:9], await page.ev('document.documentElement.scrollWidth <= innerWidth')], ['Stopped: ', True])
    await panel(page, HOURS, beside=True)
    await A.press(page, '#rtmPqWrite')
    await A.need(page, "document.getElementById('rtmPqWrite').textContent === 'Stop'", 'Stop')
    await shot(page, 'pqstop-phone-writing')
    await A.press(page, '#rtmPqWrite')
    check('and there a model', await A.settle(page, STATUS, 'Stopped: no model is written, and the text is as it was.', 5), 'Stopped: no model is written, and the text is as it was.')


part_write.opens = dict(source=WATCHED)
part_look.opens = dict(source=WATCHED)
part_both.opens = dict(source=WATCHED)
part_batch.opens = dict(source=WATCHED)
part_now.opens = dict(source=WATCHED)
part_dies.opens = dict(source=WATCHED)
part_never.opens = dict(source=NEVER)
part_alone.opens = dict(source='window.Worker = undefined;')
part_own.opens = dict(source=WATCHED)
part_simple.opens = dict(source=WATCHED)
part_phone.opens = dict(source=WATCHED, width=390, height=664, mobile=True, theme='light')

main({'write': part_write, 'look': part_look, 'both': part_both, 'batch': part_batch, 'now': part_now, 'dies': part_dies, 'never': part_never, 'alone': part_alone,
      'own': part_own, 'simple': part_simple, 'phone': part_phone})
