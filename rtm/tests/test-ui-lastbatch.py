#!/usr/bin/env python3
"""rtm.html, the last batch over a table of waters offered back when the page is loaded again: the table that was opened
and what came of it, its tables, its charts, its files and its report the same as they were, and a water of it run once
more; a table without a batch; an input that has changed since; a batch let go, by a button that asks once more; the
window of the earlier versions, which forgets it with them; the offer beside a table opened after it, until another
batch is run; two tabs of one visitor. And what is said where it cannot be: one too large, a browser that keeps nothing,
is full or has lost it, and a page closed at once.
test-pqbatch.js proves the rules and the store.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-lastbatch.py [part ...] [--together N]
"""
import json
import time

from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
TONE = "(document.getElementById('rtmStatus').className.match(/warn|error|ok/) || [''])[0]"
# The offer over the tab, null where there is none; what is said under the table; and the table's own line.
OFFER = "(() => { const p = document.getElementById('rtmPqBatchLast'); return p.offsetParent ? document.getElementById('rtmPqBatchLastText').textContent : null; })()"
UNKEPT = "(() => { const p = document.getElementById('rtmPqBatchUnkept'); return p.offsetParent ? p.textContent : null; })()"
LINE = "document.getElementById('rtmPqBatchTable').textContent"
# What this browser has kept, the latest first: each table's name and how many runs were made over it.
KEPT = ("RtmStore.open('kvot-rtm-batch', ['about', 'held']).all('about').then((all) => all.filter((b) => b.whole).sort((a, b) => b.at - a.at)"
        ".map((b) => [b.table && b.table.name, b.run ? b.run.runs : null]))")
CHANGED = ' The input or a setting of it has changed since: “Bring back the input before”, under the box, has the batch’s own.'
BRING = '#rtmPqBatchBring'
LEAVE = '#rtmPqBatchLeave'

# Twelve waters: one that PHREEQC refuses, one without sulphate, which has no gypsum; and letters of every kind.
WATERS = 'id,pH,Na,Ca,SO4\n' + ''.join(f'KFM{i:02d} å,{7 + i / 10:.1f},{5 + i},{"x" if i == 7 else 1 + i / 4},{0 if i == 3 else 2}\n' for i in range(1, 13))
INPUT = """PHASES
Calcite
  CaCO3 = CO3-2 + Ca+2
  -log_k {k}
SOLUTION 1
  temp 25
  pH {pH}
  units mmol/kgw
  Na {Na}
  Cl {Na} charge
  Ca {Ca}
  S(6) {SO4}
  C(4) 1
EQUILIBRIUM_PHASES 1
  {solid} 0 10
SELECTED_OUTPUT
  -reset false
  -pH true
  -totals Ca
  -saturation_indices Calcite Gypsum
END
"""
PLAIN = """SOLUTION 1
  temp 25
  pH {pH}
  units mmol/kgw
  Na {Na}
  Cl {Na} charge
SELECTED_OUTPUT
  -reset false
  -pH true
END
"""


def at(ms):
    """A time as the page writes that of today."""
    return time.strftime('today %H:%M', time.localtime(ms / 1000))


async def tab(page, name='batch'):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def table(page, name, text, rows):
    await A.give_files(page, '#rtmPqBatchFile', [[name, text]])
    await A.need(page, f"RtmUI.pq.batchTable && RtmUI.pq.batchTable.name === {json.dumps(name)} && RtmUI.pq.batchTable.rows.length === {rows}", 'the table')


async def field(page, sel, text):
    """A field filled, and left, which is when the page reads it."""
    await A.need(page, f"!!document.querySelector({json.dumps(sel)}).offsetParent", f'the field {sel}')
    await A.fill(page, sel, text)
    await A.key(page, 'Tab')


async def batch(page, starts):
    """The batch run, and waited for to its end: what the status line said of it, and when it ended by the page's clock."""
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchGo')
    said = "window.__said.slice(%d).find((s) => s.startsWith(%s)) || null" % (since, json.dumps(starts))
    await A.need(page, f'({said}) !== null && !RtmUI.pq.batchRunning', 'the end of the batch')
    return await page.ev(said), await page.ev('RtmUI.pq.batchResult.at')


async def said(page, press, starts):
    """What the status line comes to say after a press."""
    since = await page.ev('window.__said.length')
    await A.press(page, press)
    found = "window.__said.slice(%d).find((s) => s.startsWith(%s)) || null" % (since, json.dumps(starts))
    await A.until(page, f'({found}) !== null')
    return await page.ev(found) or f'(only {await page.ev(f"window.__said.slice({since})")})'


async def plain_batch(page, name='waters.csv', rows=12):
    """A table opened and a row each run: when it ended."""
    await tab(page)
    await table(page, name, '\n'.join(WATERS.split('\n')[:rows + 1]) + '\n', rows)
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    return (await batch(page, f'{rows} of {rows} rows'))[1]


async def saved(page, press, name):
    """What a press saves as a file of that name: its text."""
    await page.ev('window.__saved.length = 0')
    await page.ev(f"document.querySelector({json.dumps(press)}).click()")
    found = f"window.__saved.find((f) => f.name.endsWith({json.dumps(name)}))"
    await A.need(page, f'!!{found}', name)
    return await page.ev(f'{found}.text')


# All that the page knows of the batch and its table, as one text, the names of what each thing has in the order of the
# alphabet: numbers that a text of JSON has no word for are named.
WHOLE = """JSON.stringify([RtmUI.pq.batchTable, RtmUI.pq.batchResult], (k, x) => (typeof x === 'number' && (!Number.isFinite(x) || Object.is(x, -0)) ? `number ${Object.is(x, -0) ? '-0' : x}`
  : x === undefined ? 'nothing' : x instanceof Set || x instanceof Map ? [...x] : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x))"""
# What is to be seen of it: the lines, the tables, and the curves and points of every chart.
SEEN = """(() => { const pane = document.querySelector('[data-pane="batch"]');
  const words = [...pane.querySelectorAll('p, table, .rtm-muted')].filter((e) => e.offsetParent && e.id !== 'rtmPqBatchUnkept').map((e) => [e.id, e.textContent.replace(/\\s+/g, ' ').trim()]);
  const charts = [...pane.querySelectorAll('.js-plotly-plot')].filter((p) => p.offsetParent).map((p) => [p.id, p.data.map((t) => [t.name, Array.from(t.x || []), Array.from(t.y || [])])]);
  return JSON.stringify({ words, charts }); })()"""


async def drawn(page):
    """The charts of the tab, waited for: those of a batch with solids and draws are the spread, what carries it, and against a column."""
    await A.need(page, """[...document.querySelectorAll('[data-pane="batch"] .js-plotly-plot')].filter((p) => p.offsetParent && p.querySelector('.main-svg')).length >= 2""", 'the charts of the batch')
    await A.need(page, "!document.getElementById('rtmPqBatchStatsGone').offsetParent && document.querySelectorAll('#rtmPqBatchStats tr').length > 0", 'the numbers of the spread')
    await A.frames(page)


async def part_back(page):
    """A batch with solids and with values drawn, and everything of it there again."""
    await A.compiled(page)
    await tab(page)
    check('nothing is offered at the first visit', await page.ev(OFFER), None)
    await table(page, 'waters.csv', WATERS, 12)
    await A.fill(page, '#rtmPqBatchText', INPUT)
    await field(page, '#rtmPqBatchSolids', 'Calcite, Gypsum')
    await field(page, '#rtmPqBatchUncertain', 'k normal -8.48 0.1')
    await field(page, '#rtmPqBatchDraws', '3')
    got, ended = await batch(page, '12 of 12 rows')
    check('a batch of twelve waters, three draws each and two solids', got.startswith('12 of 12 rows, 3 draws each, each draw with 2 solids, run through PHREEQC'), True)
    check('it is kept a moment after it has ended', await A.settle(page, KEPT, [['waters.csv', 72]]), [['waters.csv', 72]])
    check('  and nothing is said against it', [await page.ev(UNKEPT), await page.ev(OFFER)], [None, None])
    await drawn(page)
    whole, seen, line = await page.ev(WHOLE), await page.ev(SEEN), await page.ev(LINE)
    files = [await saved(page, '#rtmPqBatchCsvItem', '.csv'), await saved(page, '#rtmPqBatchRunsItem', '.csv'), await saved(page, '[data-on-click="rtm:pqBatchReport"]', '_batch_report.html')]
    await shot(page, 'lastbatch-before')

    await A.goto(page)
    await tab(page)
    offer = f'The last batch, {at(ended)}: 12 rows of waters.csv, 3 draws each, each with 2 solids; the database phreeqc.dat.'
    check('at the next visit it is offered, by what it was and when', await A.settle(page, OFFER, offer), offer)
    check('  and nothing of it is in the page yet', [await page.ev('RtmUI.pq.batchTable'), await page.ev('RtmUI.pq.batchResult'), (await page.ev(LINE))[:12]], [None, None, 'No table yet'])
    await shot(page, 'lastbatch-offer')
    got = await said(page, BRING, 'The batch of')
    check('“Bring it back” has it back, and says so', [got, await page.ev(TONE), await page.ev(OFFER)], [f'The batch of {at(ended)} is back, and its table.', 'ok', None])
    await drawn(page)
    check('  every number and every word of it as it was, the runs that were refused among them', (await page.ev(WHOLE)) == whole, True)
    check('  and all that is to be seen of it, the charts too', [json.loads(await A.settle(page, SEEN, seen)), await page.ev(LINE)], [json.loads(seen), line])
    again = [await saved(page, '#rtmPqBatchCsvItem', '.csv'), await saved(page, '#rtmPqBatchRunsItem', '.csv'), await saved(page, '[data-on-click="rtm:pqBatchReport"]', '_batch_report.html')]
    check('  its files are the same to the letter: the lowest, every run, the report', [a == b for a, b in zip(files, again)], [True, True, True])
    check('  its input and settings are in their fields, and there is no other to bring back',
          [await page.ev("document.getElementById('rtmPqBatchText').value") == INPUT, await page.ev("['rtmPqBatchSolids', 'rtmPqBatchUncertain', 'rtmPqBatchDraws'].map((id) => document.getElementById(id).value)"),
           await page.ev("!!document.getElementById('rtmPqBatchBack').offsetParent"), await page.ev("document.activeElement.id")],
          [True, ['Calcite, Gypsum', 'k normal -8.48 0.1', '3'], False, 'rtmPqBatchGo'])
    await shot(page, 'lastbatch-back')
    await A.press(page, '#rtmPqBatchOut tr.rtm-pq-batch-pick')
    check('  a water of it is run again, for PHREEQC\'s whole output', await A.until(page, "/Solution 1|Initial solution/.test(document.getElementById('rtmPqBatchLookText').textContent)"), True)
    check('  and it is kept once, not twice', await page.ev(KEPT), [['waters.csv', 72]])
    await A.goto(page)
    await tab(page)
    check('loaded again without anything done, it is offered again', await A.settle(page, OFFER, offer), offer)


async def part_table(page):
    """A table opened and not run."""
    await A.compiled(page)
    await tab(page)
    opened = await page.ev('Date.now()')
    await table(page, 'waters.csv', WATERS, 12)
    check('a table that has been opened is said to be, with nothing about the visit', await page.ev(STATUS), 'waters.csv: 12 rows and 5 columns.')
    check('  and is kept without a batch', await A.settle(page, KEPT, [['waters.csv', None]]), [['waters.csv', None]])
    start = await page.ev("document.getElementById('rtmPqBatchText').value")
    await A.goto(page)
    await tab(page)
    offers = [f'The last table, opened {at(opened + s * 1000)}: waters.csv, 12 rows. No batch was run on it.' for s in (0, 60)]
    await A.until(page, f'({OFFER}) !== null')
    check('at the next visit it is offered as what it is', (await page.ev(OFFER)) in offers, True)
    got = await said(page, BRING, 'The table opened')
    check('  and is back at a press', [got[:23], got[28:], await page.ev('RtmUI.pq.batchTable.rows[0]'), await page.ev("document.getElementById('rtmPqBatchText').value") == start, await page.ev(OFFER)],
          ['The table opened today ', ' is back: waters.csv, 12 rows.', ['KFM01 å', '7.1', '6', '1.25', '2'], True, None])
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    check('  to be run as if it had just been opened', (await batch(page, '12 of 12 rows'))[0].split(' in ')[0].split(' PHREEQC')[0], '12 of 12 rows run through')
    check('  and the batch is what is kept then', await A.settle(page, KEPT, [['waters.csv', 12]]), [['waters.csv', 12]])
    # With the box empty the table brings its start with it, as one that is opened does.
    await A.fill(page, '#rtmPqBatchText', '')
    await table(page, 'two.csv', 'pH,Na\n7,1\n8,2\n', 2)
    await A.settle(page, KEPT, [['two.csv', 12]])
    offer = "document.getElementById('rtmPqBatchLastText').textContent.replace(/today \\d\\d:\\d\\d/, 'today hh:mm')"
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    check('a table opened after the batch is offered with it, each by its name', await page.ev(offer),
          'The last batch, today hh:mm: 12 rows of waters.csv; the database phreeqc.dat. And the table opened after it: two.csv, 2 rows.')
    got = await said(page, BRING, 'The batch of')
    check('  and both come back; the input that the table brought stays, the batch\'s own behind its button', [got[:13], got.split(' is back', 1)[1], await page.ev('[RtmUI.pq.batchTable.name, RtmUI.pq.batchResult.source.name, RtmUI.pq.batchResult.runs.length]')],
          ['The batch of ', f', and the table opened after it.{CHANGED}', ['two.csv', 'waters.csv', 12]])


async def part_input(page):
    """The input changed since the batch: what is in the box is the later of the two, and the batch's own is not lost."""
    await A.compiled(page)
    ended = await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    changed = PLAIN.replace('temp 25', 'temp 15')
    await A.fill(page, '#rtmPqBatchText', changed)
    await field(page, '#rtmPqBatchRows', '1-3')
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    got = await said(page, BRING, 'The batch of')
    box = "[document.getElementById('rtmPqBatchText').value, document.getElementById('rtmPqBatchRows').value]"
    check('an input changed after the batch stays in its box, and that is said', [got, await page.ev(box)],
          [f'The batch of {at(ended)} is back, and its table.{CHANGED}', [changed, '1-3']])
    await A.press(page, '#rtmPqBatchBack')
    check('  the button under it has the batch\'s own, and its settings', await A.settle(page, box, [PLAIN, '']), [PLAIN, ''])
    await A.press(page, '#rtmPqBatchBack')
    check('  and then the later one again', await A.settle(page, box, [changed, '1-3']), [changed, '1-3'])
    # An empty box has nothing to lose.
    await A.fill(page, '#rtmPqBatchText', '')
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    got = await said(page, BRING, 'The batch of')
    check('an empty box gets the batch\'s input at once', [got, await page.ev(box), await page.ev("!!document.getElementById('rtmPqBatchBack').offsetParent")],
          [f'The batch of {at(ended)} is back, and its table.', [PLAIN, ''], False])


async def part_forget(page):
    """Let go: the button asks once more, and then there is nothing."""
    await A.compiled(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    word = f"document.querySelector('{LEAVE}').textContent"
    await A.press(page, LEAVE)
    check('“Forget it” asks once more, by its own word', [await page.ev(word), len(await page.ev(KEPT))], ['Forget it for good', 1])
    await shot(page, 'lastbatch-forget')
    check('  and goes back to it when nothing more is said', [await A.settle(page, word, 'Forget it'), len(await page.ev(KEPT))], ['Forget it', 1])
    await A.press(page, LEAVE)
    got = await said(page, LEAVE, 'The last batch')
    check('  pressed twice, it is gone', [got, await A.settle(page, OFFER, None), await page.ev(KEPT), await A.settle(page, 'document.activeElement.dataset.onClick', 'rtm:pqBatchOpen')],
          ['The last batch is no longer kept in this browser.', None, [], 'rtm:pqBatchOpen'])
    await A.goto(page)
    await tab(page)
    check('  and is not offered at the next visit', [await page.ev(OFFER), await page.ev("RtmStore.open('kvot-rtm-batch', ['about', 'held']).all('held').then((all) => all.length)")], [None, 0])


async def part_all(page):
    """The window of the earlier versions, which forgets the last run with them, forgets the last batch too."""
    await A.compiled(page)
    await A.set_text(page, '## Mine\n<SETTINGS>\nMODE = batch\nTEND = 10\n<SPECIES>\nA 1\nB 0\n<REACTIONS>\nA => B, k = 0.1\n')
    await A.compiled(page)
    await A.run(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    await table(page, 'two.csv', 'id,pH,Na\na,7,1\nb,8,2\n', 2)
    await A.settle(page, KEPT, [['two.csv', None], ['waters.csv', 12]])
    await tab(page, 'model')
    await A.press(page, '[data-on-click="rtm:versions"]')
    await A.need(page, "document.getElementById('rtmVersions').open", 'the window of the versions')
    await A.press(page, '#rtmVersionsForget')
    check('“Forget them all” asks once more', [await page.ev("document.getElementById('rtmVersionsForget').textContent"), len(await page.ev(KEPT))], ['Forget 1 version for good', 2])
    await A.press(page, '#rtmVersionsForget')
    check('  and then the last batch is gone too, with every table that was kept', await A.settle(page, KEPT, []), [])
    await A.key(page, 'Escape')
    await tab(page)
    check('  it is offered no more, and the table that is open stays open', [await A.settle(page, OFFER, None), await page.ev('RtmUI.pq.batchTable.name')], [None, 'two.csv'])
    await A.goto(page)
    await tab(page)
    await A.compiled(page)
    check('  nor at the next visit', [await page.ev(OFFER), await page.ev("RtmStore.open('kvot-rtm-batch', ['about', 'held']).all('held').then((all) => all.length)")], [None, 0])


async def part_after(page):
    """Another table opened with the offer there: the offer stays until another batch is run."""
    await A.compiled(page)
    ended = await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    offer = f'The last batch, {at(ended)}: 12 rows of waters.csv; the database phreeqc.dat.'
    await A.settle(page, OFFER, offer)
    await table(page, 'two.csv', 'id,pH,Na\na,7,1\nb,8,2\n', 2)
    check('a table opened before it is taken up: the batch is offered still', [await page.ev(OFFER), await A.settle(page, KEPT, [['two.csv', None], ['waters.csv', 12]])], [offer, [['two.csv', None], ['waters.csv', 12]]])
    got = await said(page, BRING, 'The batch of')
    check('  taken up, it takes the place of the table, which is in its file', [got, await page.ev('RtmUI.pq.batchTable.name'), await A.settle(page, KEPT, [['waters.csv', 12]])],
          [f'The batch of {at(ended)} is back, and its table.', 'waters.csv', [['waters.csv', 12]]])
    await A.goto(page)
    await tab(page)
    await A.settle(page, OFFER, offer)
    await table(page, 'two.csv', 'id,pH,Na\na,7,1\nb,8,2\n', 2)
    _, ended = await batch(page, '2 of 2 rows')
    check('another batch run: the offer goes, and the new one is what is kept', [await page.ev(OFFER), await A.settle(page, KEPT, [['two.csv', 2]])], [None, [['two.csv', 2]]])
    await A.goto(page)
    await tab(page)
    offer = f'The last batch, {at(ended)}: 2 rows of two.csv; the database phreeqc.dat.'
    check('  and the one offered at the next visit', await A.settle(page, OFFER, offer), offer)


async def part_tabs(page):
    """Two tabs of one visitor: each has its own, and a new one the latest."""
    other = await page.second()
    await A.compiled(page)
    await A.compiled(other)
    first = await plain_batch(page, 'first.csv', 4)
    await A.settle(page, KEPT, [['first.csv', 4]])
    second = await plain_batch(other, 'second.csv', 3)
    await A.settle(other, KEPT, [['second.csv', 3], ['first.csv', 4]])
    await A.goto(page)
    await A.goto(other)
    said_of = lambda name, n, t: f'The last batch, {at(t)}: {n} rows of {name}; the database phreeqc.dat.'
    for p, name, n, t in ((page, 'first.csv', 4, first), (other, 'second.csv', 3, second)):
        await tab(p)
        check(f'each tab loaded again is offered its own, {name}', await A.settle(p, OFFER, said_of(name, n, t)), said_of(name, n, t))
    third = await page.second()
    await A.compiled(third)
    await tab(third)
    check('a third is offered the latest', await A.settle(third, OFFER, said_of('second.csv', 3, second)), said_of('second.csv', 3, second))
    await A.press(third, LEAVE)
    await said(third, LEAVE, 'The last batch')
    check('  and once that is forgotten the other, so that nothing is kept that cannot be got rid of', await A.settle(third, OFFER, said_of('first.csv', 4, first)), said_of('first.csv', 4, first))
    got = await said(other, BRING, 'The last batch could')
    check('one that another tab has let go is not there, and that is said', [got, await other.ev(TONE), await other.ev(OFFER)],
          ['The last batch could not be brought back: this browser does not give it back.', 'error', None])


# A browser that keeps nothing: the page's stores are not opened. One that is full: nothing more is written to that of the batch.
REFUSE = "IDBFactory.prototype.open = function () { throw new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError'); };"
FULL = """(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (x) {
  if (window.__full && this.transaction.db.name === 'kvot-rtm-batch') throw new DOMException('Encountered full disk while opening backing store.', 'QuotaExceededError');
  return put.call(this, x); }; })();"""


async def part_large(page):
    """One larger than what is kept, and a browser that is full."""
    await A.compiled(page)
    ended = await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    offer = f'The last batch, {at(ended)}: 12 rows of waters.csv; the database phreeqc.dat.'
    await A.settle(page, OFFER, offer)
    await page.ev("(() => { RtmUI.pq.batchTable = { name: 'large.csv', columns: ['a'], rows: [['x'.repeat(70e6)]] }; RtmUI.pqBatchRender(); })()")
    want = 'At most 64 MB of a batch is kept in this browser, and the table takes 70 MB: it is not here when the page is loaded again. Open it from its file then.'
    check('a table that is too large to be kept: said under it, with its size and what is kept at most', [await A.settle(page, UNKEPT, want), await page.ev(OFFER), await page.ev(KEPT)], [want, offer, [['waters.csv', 12]]])
    await shot(page, 'lastbatch-large')
    await said(page, BRING, 'The batch of')
    check('  what is said of it goes with it', await A.settle(page, UNKEPT, None), None)
    await page.ev('window.__full = true')
    ended = await plain_batch(page, 'more.csv', 5)
    await A.need(page, f"/no more room/.test({UNKEPT})", 'that there is no more room')
    got = await page.ev(UNKEPT)
    check('a browser that is full: said, and that Export has it', [got.startswith('This browser has no more room for what the page keeps, and the table and what came out of it take '), got.endswith(': they are not here when the page is loaded again. Export has every row.')], [True, True])
    check('  the one before is kept as it was', await page.ev(KEPT), [['waters.csv', 12]])
    await page.ev('window.__full = false')
    await batch(page, '5 of 5 rows')
    check('  and with room again the next is kept, and nothing said', [await A.settle(page, KEPT, [['more.csv', 5]]), await A.settle(page, UNKEPT, None)], [[['more.csv', 5]], None])

part_large.opens = dict(source=FULL)


async def part_refused(page):
    """A browser that keeps nothing."""
    await A.compiled(page)
    await plain_batch(page)
    want = 'This browser lets the page keep nothing, as in a private window: the table and what came out of it are not here when the page is loaded again. Export has every row.'
    check('a browser that keeps nothing: said under the table, and the batch is there', [await A.settle(page, UNKEPT, want), await page.ev('RtmUI.pq.batchResult.runs.length')], [want, 12])
    await A.goto(page)
    await tab(page)
    check('  and nothing is offered at the next visit', [await page.ev(OFFER), (await page.ev(LINE))[:12]], [None, 'No table yet'])

part_refused.opens = dict(source=REFUSE)


# What the store of the batch holds is not given before window.__go is true, once window.__late is: its transaction is kept going meanwhile.
LATE = """(() => { const get = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (id) { const q = get.call(this, id);
  if (window.__late && this.name === 'held') { window.__reading = true;
    const on = () => { if (!window.__go) get.call(this, id).addEventListener('success', on); }; q.addEventListener('success', on); }
  return q; }; })();"""


async def part_lost(page):
    """What the browser has lost, and a page closed at once after the batch."""
    await A.compiled(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    await page.ev("RtmStore.open('kvot-rtm-batch', ['about', 'held']).all('held').then((all) => RtmStore.open('kvot-rtm-batch', ['about', 'held']).remove('held', all.map((x) => x.id)))")
    got = await said(page, BRING, 'The last batch could')
    check('one that the browser has lost: said, and the tab is as it was', [got, await page.ev(TONE), await page.ev(OFFER), await page.ev('RtmUI.pq.batchTable'), (await page.ev(LINE))[:12]],
          ['The last batch could not be brought back: this browser does not give it back.', 'error', None, None, 'No table yet'])
    # The page goes out of sight before the moment that keeping waits for: it is kept then, at once.
    await page.ev("(() => { const own = window.setTimeout; window.setTimeout = (f, ms, ...a) => own(f, ms === 1500 ? 1e8 : ms, ...a); })()")
    await table(page, 'two.csv', 'pH,Na\n7,1\n8,2\n', 2)
    await page.ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
    check('a page that goes out of sight keeps it at once', (await A.settle(page, KEPT + '.then((all) => all[0])', ['two.csv', None])), ['two.csv', None])


async def part_late(page):
    """A table chosen while the last batch is being read is the later choice, and stays."""
    await A.compiled(page)
    ended = await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    offer = f'The last batch, {at(ended)}: 12 rows of waters.csv; the database phreeqc.dat.'
    await A.settle(page, OFFER, offer)
    await page.ev('window.__late = true')
    await A.press(page, BRING)
    await A.need(page, 'window.__reading === true', 'the reading of the batch')
    await table(page, 'two.csv', 'pH,Na\n7,1\n8,2\n', 2)
    await page.ev('window.__go = true')
    await A.need(page, "RtmUI.pq.batchTable.name === 'two.csv'", 'the table')
    await A.settle(page, KEPT, [['two.csv', None], ['waters.csv', 12]])
    check('a table opened while it is read stays, and the batch is offered still', [await page.ev('RtmUI.pq.batchTable.name'), await page.ev('RtmUI.pq.batchResult'), await page.ev(OFFER)], ['two.csv', None, offer])

part_late.opens = dict(source=LATE)


async def part_keys(page):
    """By the keyboard alone."""
    await A.compiled(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    await page.ev("document.querySelector('.rtm-tabs button[data-tab=\"batch\"]').focus()")
    for _ in range(12):
        await A.key(page, 'Tab')
        if await page.ev(f"document.activeElement === document.querySelector('{BRING}')"):
            break
    check('Tab goes from the tabs to the offer', await page.ev(f"document.activeElement === document.querySelector('{BRING}')"), True)
    since = await page.ev('window.__said.length')
    await A.key(page, 'Enter')
    check('  and Enter takes it, the focus then on what runs it again', [await A.until(page, f"window.__said.slice({since}).some((s) => /^The batch of .* is back/.test(s))"), await A.settle(page, 'document.activeElement.id', 'rtmPqBatchGo')], [True, 'rtmPqBatchGo'])


WITHIN = ("[document.documentElement.scrollWidth <= innerWidth, Math.max(...[...document.querySelectorAll('#rtmPqBatchLast, #rtmPqBatchLast > *, #rtmPqBatchUnkept')].filter((e) => e.offsetParent)"
          ".map((e) => e.getBoundingClientRect().right)) <= innerWidth]")


async def part_phone(page):
    """On a telephone."""
    await A.compiled(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    check('nothing sticks out at the side', await page.ev(WITHIN), [True, True])
    await page.ev("document.getElementById('rtmPqBatchLast').scrollIntoView({ block: 'center' })")
    await shot(page, 'lastbatch-phone')
    await said(page, BRING, 'The batch of')
    check('  and it comes back at a tap', await page.ev('RtmUI.pq.batchResult.runs.length'), 12)

part_phone.opens = dict(width=390, height=844, mobile=True)


async def part_light(page):
    """In the light theme, to be looked at."""
    await A.compiled(page)
    await plain_batch(page)
    await A.settle(page, KEPT, [['waters.csv', 12]])
    await A.goto(page)
    await tab(page)
    await A.need(page, f'({OFFER}) !== null', 'the offer')
    check('the offer can be read on its ground', await page.ev("""(() => {
      const rgb = (c) => c.match(/[\\d.]+/g).map(Number);
      const light = ([r, g, b]) => [r, g, b].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
      return ['#rtmPqBatchLastText', '#rtmPqBatchBring'].map((sel) => { const e = document.querySelector(sel);
        let ground = e; while (rgb(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
        const [a, b] = [light(rgb(getComputedStyle(e).color)), light(rgb(getComputedStyle(ground).backgroundColor))].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05) >= 4.5; }); })()"""), [True, True])
    await shot(page, 'lastbatch-light')

part_light.opens = dict(theme='light')


main({'back': part_back, 'table': part_table, 'input': part_input, 'forget': part_forget, 'all': part_all, 'after': part_after, 'tabs': part_tabs, 'large': part_large,
      'refused': part_refused, 'lost': part_lost, 'late': part_late, 'keys': part_keys, 'phone': part_phone, 'light': part_light})
