#!/usr/bin/env python3
"""rtm.html, the window that checks the page itself, in a real browser: the problems whose answer is known (rtm-cases.js)
solved by the page there, each within what it may be off by and as far off as Node finds it; one that is further off said to
be, and one that cannot be worked out; stopped half way; solved where there is no worker, or one that does not come up; one
opened as a model with its answer beside it; the table copied and saved. test-cases.js has the problems and their answers.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-cases.py [part ...] [--together N]
"""
import asyncio
import csv
import io
import json
import os
import subprocess

from rtm_parts import A, HERE, check, ex, main, shot

SAID = "document.getElementById('rtmCasesSaid').textContent"
RUN = "document.getElementById('rtmCasesRun').textContent"
# The table: a heading as one cell; a problem as its name, what has come of it, and what it may be off by.
ROWS = """[...document.querySelectorAll('#rtmCasesList tr')].map((r) => (r.cells.length === 1 ? [r.cells[0].textContent]
  : [r.querySelector('button').textContent, r.cells[1].textContent, r.cells[2].textContent]))"""
DONE = "/^(All \\d+|\\d+ of \\d+) are /.test(%s)" % SAID
# Every worker of the page's solver, the last first asked; those that are `held` answer nothing after so many runs, and `dead` ones never come up.
WORKERS = """(() => { window.__runs = []; window.__hold = Infinity; window.__dead = false; const Own = window.Worker;
  window.Worker = class extends Own {
    constructor(u, o) { super(window.__dead ? 'rtm/js/no-such-worker.js' : u, o); this.__ran = 0; this.__solver = /rtm-worker/.test(String(u)); if (this.__solver) window.__runs.push(this); }
    postMessage(m, ...rest) { if (m && m.type === 'run') { this.__ran += 1; if (this.__ran > window.__hold) return; } super.postMessage(m, ...rest); }
    terminate() { this.__ended = true; super.terminate(); }
  }; })()"""


async def window(page):
    await A.press(page, '.rtm-tabs button[data-tab="help"]')
    # On a phone it stands under the list of sections, which is opened first.
    if not await page.ev("document.querySelector('.rtm-help-doors').offsetHeight > 0"):
        await A.press(page, '#rtmHelpTocToggle')
    await A.press(page, '.rtm-help-cases')
    await A.need(page, "document.querySelectorAll('#rtmCasesList tr').length > 0", 'the list')


async def through(page):
    await A.press(page, '#rtmCasesRun')
    await A.need(page, DONE, 'all of them solved')


def problems(rows):
    return [r for r in rows if len(r) == 3]


async def part_run(page):
    await A.set_text(page, '## Mine\n<SETTINGS>\nMODE = batch\nTEND = 10 s\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n')
    await A.compiled(page)
    await A.run(page)
    check('the cases are not fetched before they are asked for', await page.ev("typeof RtmCases"), 'undefined')
    await page.ev("window.__mine = [RtmUI.state.text, RtmUI.state.result, RtmUI.state.runNumber]")
    await window(page)
    before = await page.ev(ROWS)
    check('every problem is listed under what it is of, nothing said of any', [len(problems(before)), await page.ev("RtmCases.CASES.length"), [r[0] for r in before if len(r) == 1],
          [r[1] for r in problems(before) if r[1]]], [15, 15, ['Reactions', 'Diffusion', 'Water that flows', 'Equilibrium'], []])
    check('  and there is nothing to copy or save', await page.ev("['rtmCasesCopy', 'rtmCasesSave'].map((id) => document.getElementById(id).disabled)"), [True, True])
    await through(page)
    rows = problems(await page.ev(ROWS))
    check('solved, each is within what it may be off by, and it says so', [[r[0] for r in rows if not r[1].startswith('✓ ')], (await page.ev(SAID)).split('. ')[0]],
          [[], 'All 15 are within what they may be off by'])
    check('  with where it is furthest off', [r[1].split(' % ')[1] for r in rows[:2]], ['Po210, at 747 days', 'B, at 3.31 s'])
    check('  numbers without a power of ten in them', [r for r in rows if 'e-' in r[1] + r[2]], [])
    # (The table's own numbers, to all their figures, against Node's: the last bits of a sine are the browser's own.)
    node = json.loads(subprocess.run(['node', os.path.join(HERE, 'test-cases.js'), '--numbers'], capture_output=True, text=True).stdout)
    await ex(page, "window.__saved.length = 0; document.getElementById('rtmCasesSave').click();")
    await A.need(page, "window.__saved.length === 1", 'the file')
    name, text = await page.ev("(() => { const f = window.__saved[0]; return [f.name, f.text]; })()")
    table = list(csv.reader(io.StringIO(text)))
    off = {r[1]: float(r[3]) for r in table[1:]}
    names = await page.ev("Object.fromEntries(RtmCases.CASES.map((c) => [c.id, c.name]))")
    want = {names[k]: (v['off'] if isinstance(v, dict) else v) for k, v in node.items()}
    apart = {k: [off.get(k), want[k]] for k in want if abs(off.get(k, 9) - want[k]) > max(0.06 * want[k], 1e-9)}
    check('  each as far off as Node finds it', [len(want), apart], [15, {}])
    check('saved, it has a row to each, when and where it was worked out, and where each answer is from',
          [name.startswith('rtm check 20') and name.endswith('.csv'), len(table), [len(r) for r in table if len(r) != 10], 'checked 20' in table[1][0], 'Bateman' in table[1][9]],
          [True, 16, [], True, True])
    await A.press(page, '#rtmCasesCopy')
    await A.need(page, "/clipboard/.test(%s)" % SAID, 'copied')
    copied = await page.ev("window.__clip.text")
    check('copied, the same as a table that Word and Excel take', [len(copied.split('\n')), len(copied.split('\n')[2].split('\t')), await page.ev(SAID)], [18, 9, '15 rows are on the clipboard.'])
    check('the model in the page, its run and the charts are as they were', await page.ev(
        "[window.__mine[0] === RtmUI.state.text, window.__mine[1] === RtmUI.state.result, window.__mine[2] === RtmUI.state.runNumber]"), [True, True, True])
    await shot(page, 'cases')
    await A.press(page, '#rtmCases .rtm-gallery-close')
    await window(page)
    check('opened again, it has them still', [(await page.ev(SAID)).startswith('All 15'), await page.ev(RUN)], [True, 'Run them all again'])


async def part_wrong(page):
    """A page that gives wrong answers, played by answers that are held to more than it can do."""
    await window(page)
    await page.ev("(() => { const at = (id) => RtmCases.CASES.find((c) => c.id === id); at('pairs').limit = 1e-12; at('chain').body = 'no such section'; return 1; })()")
    await through(page)
    rows = {r[0]: r[1] for r in problems(await page.ev(ROWS))}
    check('one that is further off than it may be is marked, and one that cannot be solved',
          [rows['Two of a kind that meet'].startswith('✗ 0.0001') and 'more than it may be: B' in rows['Two of a kind that meet'], rows['A decay chain'].startswith('could not be worked out')], [True, True])
    said = await page.ev(SAID)
    check('  and the line under them says how many, which, and what to do', [said.startswith('13 of 15 are within what they may be off by.'), 'A decay chain could not be worked out.' in said,
          'Two of a kind that meet is further off. That should not be' in said, await page.ev("document.getElementById('rtmCasesSaid').classList.contains('error')")], [True, True, True, True])


async def part_stop(page):
    await window(page)
    await page.ev("(() => { window.__hold = 4; return 1; })()")
    await A.press(page, '#rtmCasesRun')
    await A.need(page, "/^5 of 15: /.test(%s)" % SAID, 'the fifth being solved')
    check('while they are solved, the button is a Stop, and the one it is at says so', [await page.ev(RUN), [r[0] for r in problems(await page.ev(ROWS)) if r[1] == 'working…']], ['Stop', ['Into a sheet']])
    # What the page itself is asked meanwhile is answered: it has a worker of its own.
    check('  the page goes on beside it', await page.ev("new Promise((done) => { RtmUI.compile(); setTimeout(() => done(true), 50); })"), True)
    await A.press(page, '#rtmCasesRun')
    check('stopped, it says how far it came, keeps what was done, and its worker is gone',
          [await page.ev(SAID), len([r for r in problems(await page.ev(ROWS)) if r[1]]), await page.ev(RUN), await page.ev("window.__runs.at(-1).__ended")],
          ['Stopped after 4 of 15.', 4, 'Run them all again', True])
    await page.ev("(() => { window.__hold = Infinity; return 1; })()")
    await through(page)
    check('  and all of them are solved the next time', (await page.ev(SAID)).startswith('All 15 are within'), True)
part_stop.opens = dict(source=WORKERS)


async def part_alone(page):
    """No worker, and one that does not come up: the page solves them itself."""
    await window(page)
    await page.ev("(() => { window.__dead = true; return 1; })()")
    await through(page)
    check('a worker that does not come up: the page solves them itself', (await page.ev(SAID)).startswith('All 15 are within'), True)
    page.console.clear()        # (the script that was not there)
    await page.ev("(() => { window.Worker = undefined; return 1; })()")
    await through(page)
    check('and so it does where there are no workers', (await page.ev(SAID)).startswith('All 15 are within'), True)
part_alone.opens = dict(source=WORKERS)


async def part_open(page):
    await A.set_text(page, '## Mine\n<SETTINGS>\nMODE = batch\nTEND = 10 s\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n')
    await A.compiled(page)
    await A.run(page)
    await window(page)
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmCases-chain')
    said = await A.said_since(page, since) or ''
    check('one pressed is opened as a model, and run', [said.startswith('Done'), await page.ev("document.getElementById('rtmCases').open"), await page.ev("RtmUI.state.tab"),
          await page.ev("RtmUI.state.text === RtmCases.opened('chain')")], [True, False, 'time', True])
    drawn = "(document.getElementById('rtmChartTime').data || []).map((t) => t.name)"
    await A.need(page, f"{drawn}.length === 8", 'the chart')
    check('  with its answer beside it, as points', sorted(await page.ev(drawn)), sorted(n + end for n in ('Pb210', 'Bi210', 'Po210', 'Pb206') for end in ('', ', measured')))
    check('  what it is over the text, and what was there put aside', [await page.ev("document.getElementById('rtmExampleAbout').textContent"), await page.ev("RtmUI.state.aside.map((x) => x.title)")],
          ['Lead-210 to bismuth-210 to polonium-210 to lead-206, over 900 days. Beside the run, as points: Bateman’s solution.', ['Mine']])
    await window(page)
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmCases-water')
    await A.said_since(page, since)
    await A.need(page, "RtmUI.state.tab === 'composition' && /Calcite/.test(document.getElementById('rtmCompListing').textContent)", 'the water listed')
    check('and the water beside PHREEQC on the tab that lists it', await page.ev("[RtmUI.state.compView, RtmUI.state.compBeside]"), ['listing', True])


async def part_phone(page):
    await window(page)
    await through(page)
    box = await page.ev("""(() => { const w = document.getElementById('rtmCases'), b = w.getBoundingClientRect(), body = w.querySelector('.rtm-win-body');
      return [b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, body.scrollWidth <= body.clientWidth + 1, [...w.querySelectorAll('.rtm-win-foot button')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; })]; })()""")
    check('on a phone it all fits', box, [True, True, True])
    await shot(page, 'cases-phone')
part_phone.opens = dict(width=390, height=844, mobile=True)


main({'run': part_run, 'wrong': part_wrong, 'stop': part_stop, 'alone': part_alone, 'open': part_open, 'phone': part_phone})
