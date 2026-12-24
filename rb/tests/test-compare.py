#!/usr/bin/env python3
"""What differs between two files (rb-compare.js): the ≠ by the tree's ∅ ∩ ∪.

    values   two small files with every kind of difference, each worked out by
             hand: how the lists, their order, the filter and the limit show
             them; a file against its own copy
    lines    series of other times, held against each other by the straight
             lines between their points: over the times in both, over a step,
             a gap, realisations' means; and those that cannot be
    large    the same two files read by a worker (rb-lazy.js): nothing before
             it is asked for, and then the same lists; stopped half way
    follow   a name gone to from each list, in each way of putting the trees
             together; a group, or two groups of one file, by the tree's menu
    panel    its keyboard, its files chosen anew, more rows asked for; a file
             closed or read again, with the comparison done and under way; a
             narrow window
    files    copied, as CSV and as an Excel workbook: every digit, and text
             that looks like a formula as text

Builds its files in the page. Start the server and the browser as in
README.md, then

    python3 rb/tests/test-compare.py [values | lines | large | follow | panel | files]

Exit status is 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import re
import sys
import urllib.request

import websockets

from driver import open_page

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


# '<d' is 64 bits to h5wasm, and '<f8' 32.
HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  // A file written by h5wasm: `write` is given the file, and makes in it what it will
  window.__file = async (write) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/compare-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const f = new File(path, 'w');
    const at = (p) => { const n = p.lastIndexOf('/'); return [n > 0 ? f.get(p.slice(0, n)) : f, p.slice(n + 1)]; };
    const say = (node, attrs) => { for (const [k, v] of Object.entries(attrs)) node.create_attribute(k, v); };
    const group = (p, attrs = {}) => { const [g, name] = at(p); g.create_group(name); say(f.get(p), attrs); };
    const set = (p, data, attrs = {}, shape = null, dtype = null) => {
      const [g, name] = at(p);
      const numbers = Array.isArray(data) && typeof data[0] === 'number';
      g.create_dataset({ name, data: numbers ? Float64Array.from(data) : data, shape: shape || [data.length], dtype: dtype || '<d' });
      say(f.get(p), attrs);
    };
    try { write({ f, group, set, say }); f.flush(); } finally { f.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    return bytes.buffer;
  };
  window.__shown = async () => {
    await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true');
  };
  window.__open = async (files, lazy = false) => {
    for (const [name, bytes] of Object.entries(files)) {
      if (lazy) await ingestHdf5Lazy(new File([bytes], name)); else await ingestHdf5Buffer(name, bytes.slice(0));
    }
    await updateTabs(true);
    await __shown();
  };
  window.__done = () => __until(() => _comparison && _comparison.state !== 'running');
  window.__press = async (text, root = '#comparePanel') => {
    [...document.querySelectorAll(root + ' button')].find(b => b.textContent === text).click();
    await __wait(0);
    await __done();
  };
  window.__tab = (key) => document.getElementById('compareTab-' + key).click();
  window.__order = (by) => document.querySelector(`#comparePanel button[data-by="${by}"]`).click();
  window.__type = (id, text) => { const el = document.getElementById(id); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__choose = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
  window.__lines = (cell) => [...cell.children].length ? [...cell.children].map(c => c.textContent).filter(Boolean) : [cell.textContent];
  window.__rows = () => [...document.querySelectorAll('#comparePanel tbody tr')].map(r => [...r.children].map(c => __lines(c).join(' | ')));
  window.__names = () => [...document.querySelectorAll('#comparePanel tbody tr[data-rel]')].map(r => r.dataset.rel);
  window.__said = () => document.querySelector('.rb-compare-status').textContent;
  window.__count = () => document.querySelector('.rb-compare-count').textContent;
  window.__saved = [];
  saveFileAs = async (blob, name) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    __saved.push([name, btoa(text)]);
  };
  rbCopyText = async (text) => { window.__copied = text; return true; };
  return true;
})()"""

# Two runs of one model. In both: 16 datasets, 7 of them the same (time,
# results/same, results/short, results/digits, which one keeps in 32 bits, and
# the three of units). By hand: results/A differs by 1 of 5 where it is
# greatest; the means of runs/B are 2 5 8 11 and 2 5 9 11, and its greatest
# difference 3 of 12.
PAIR = r"""(async () => {
  const make = (second) => __file(({ f, group, set, say }) => {
    say(f, { title: second ? 'Run two' : 'Run one', _internal: second ? 2 : 1 });
    set('/time', [0, 10, 100, 1000], { unit: 'years' });
    group('/results', { time_dependent: 'TRUE', unit: 'Sv/year' });
    set('/results/same', [1, 2, 3, 2]);
    set('/results/A', second ? [1, 2, 5, 2] : [1, 2, 4, 2]);
    set('/results/nan', second ? [1, NaN, 3, NaN] : [1, NaN, NaN, NaN]);
    set('/results/short', new Float32Array([0.1, 0.2, 0.3, 0.4]), {}, null, '<f');
    if (second) set('/results/digits', [0.1, 0.2, 0.3, 0.4]);
    else set('/results/digits', new Float32Array([0.1, 0.2, 0.3, 0.4]), {}, null, '<f');
    group('/runs', { time_dependent: 'TRUE', probabilistic: 'TRUE', unit: 'Bq' });
    set('/runs/B', [1, 2, 3, 4, 5, 6, 7, 8, second ? 12 : 9, 10, 11, 12], {}, [4, 3]);
    group('/parameters');
    set('/parameters/kd', [second ? 0.25 : 0.2], { unit: 'm3/kg' });
    set('/parameters/zero', [second ? 1 : 0]);
    set('/parameters/names', second ? ['a', 'b', 'd'] : ['a', 'b', 'c'], {}, null, 'S5');
    set('/parameters/table', second ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4], {}, second ? [3, 2] : [2, 2]);
    if (second) set('/parameters/mixed', ['1'], {}, null, 'S1'); else set('/parameters/mixed', [1]);
    set('/parameters/big', new BigInt64Array(second ? [9007199254740993n, 2n] : [9007199254740992n, 2n]), {}, null, '<q');
    if (second) set('/parameters/kind', [1]); else group('/parameters/kind');
    if (second) { group('/new'); group('/new/deep'); set('/new/deep/x', [1]); set('/alone', [1, 2]); } else group('/old');
    const unit = second ? 'Bq/yr' : 'Bq/year';
    group('/units', { unit });
    for (const n of ['a', 'b', 'c']) set('/units/' + n, [1], { unit, only: 1, ...(second ? {} : { gone: 'x' }) });
    f.create_soft_link('/results', 'link');
  });
  window.__pair = { 'one.h5': await make(false), 'two.h5': await make(true) };
  return Object.values(__pair).map(b => b.byteLength > 1000);
})()"""

SUMMARY = ('16 datasets in both: 7 with the same values, 9 that differ. 1 is a group in one and something else in the other. '
           '1 only in one.h5. 2 only in two.h5.')
VALUES = [
    ['kind | parameters', 'another kind | a group / a dataset', '–'],
    ['mixed | parameters', 'another type | Float (64-bit) / String (1 byte)', '–'],
    ['names | parameters', '1 of 3 | “c” → “d” at 3', '–'],
    ['nan | results', '1 missing in one | at 100 years', '+200 % | 1 → 3'],
    ['zero | parameters', '100 %', 'from 0 | 0 → 1'],
    ['table | parameters', 'another size | 2 × 2 / 3 × 2', '+50 % | 4 → 6'],
    ['B | runs', '25 % | at 100 years', 'the same | 11'],
    ['A | results', '20 % | at 100 years', '+25 % | 4 → 5'],
    ['kd | parameters', '20 %', '+25 % | 0.2 → 0.25'],
    ['big | parameters', '1.11e-14 % | at 1', 'the same | 9.01e15'],
]
ONLY = [
    ['Only in one.h5 (1)'], ['old', 'empty group'],
    ['Only in two.h5 (2)'], ['alone', 'dataset, 2 values'], ['new', 'group, 2 items in it'],
]
ATTRIBUTES = [
    ['unit | units and 3 more', 'Bq/year | Bq/yr'],
    ['gone | units/a and 2 more', 'x | has none'],
    ['Data type | parameters/mixed', 'Float (64-bit) | String (1 byte)'],
    ['Data type | results/digits', 'Float (32-bit) | Float (64-bit)'],
    ['title | /', 'Run one | Run two'],
]


async def start(bws, pair=True, lazy=False):
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof startComparison === 'function' && typeof _steps !== 'undefined'") is True:
            break
        await asyncio.sleep(0.1)
    await page.ev("localStorage.removeItem('rb.compareOf'); _compareView.ofGroup = false; localStorage.removeItem('kvot-rb-lazy')")
    await page.ev(HELPERS)
    if pair:
        await page.ev(PAIR)
        await page.ev(f"__open(__pair, {'true' if lazy else 'false'})")
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def lists(ev):
    """The three lists as they are shown."""
    out = []
    for key in ('values', 'only', 'attributes'):
        await ev(f"__tab('{key}')")
        out.append(await ev('__rows()'))
    await ev("__tab('values')")
    return out


async def values(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\nwhat differs')
        await ev("document.getElementById('compareBtn').click()")
        await ev('__done()')
        check('what came of it, in a sentence', await ev('__said()'), SUMMARY)
        got = await lists(ev)
        check('the datasets that differ, what cannot be measured first', got[0], VALUES)
        check('what is in one of them alone', got[1], ONLY)
        check('the attributes that differ, those that do so in the same way together', got[2], ATTRIBUTES)
        check('how many there are in each', await ev("[...document.querySelectorAll('.rb-compare-tally')].map(t => t.textContent)"), ['10', '3', '5'])
        check('the full numbers in a cell\'s tip', await ev("document.querySelector('#comparePanel tr[data-rel=\"runs/B\"]').children[1].title"),
              '9 → 12 Bq at 100 years, realisation 3\n1 of 12 values differ')
        check('  and of its greatest values', await ev("document.querySelector('#comparePanel tr[data-rel=\"results/A\"]').children[2].title"),
              '4 Sv/year, at 100 years\n→ 5 Sv/year, at 100 years')

        print('\nin another order')
        await ev("__order('change')")
        check('by the greatest value\'s change', await ev('__names().map(n => n.split("/")[1])'),
              ['zero', 'nan', 'table', 'A', 'kd', 'big', 'B', 'kind', 'mixed', 'names'])
        await ev("__order('change')")
        check('  the least first', await ev("[__names()[9], document.querySelector('#comparePanel [aria-sort]').getAttribute('aria-sort')]"), ['parameters/zero', 'ascending'])
        await ev("__order('rel')")
        check('  by name', await ev('__names()'), ['parameters/big', 'parameters/kd', 'parameters/kind', 'parameters/mixed', 'parameters/names',
                                                  'parameters/table', 'parameters/zero', 'results/A', 'results/nan', 'runs/B'])
        check('  the head pressed keeps the keyboard', await ev('document.activeElement.dataset.by'), 'rel')
        await ev("__order('measure')")

        print('\nfewer of them')
        await ev("__type('compareFilter', 'res*n')")
        check('those whose path has it', await ev('[__names(), __count()]'), [['results/nan'], '1 of 10'])
        await ev("__type('compareFilter', 'nothing like it')")
        check('  none', await ev("document.querySelector('.rb-compare-more').textContent"), 'None that the choices above leave.')
        await ev("__type('compareFilter', '')")
        await ev("__type('compareUnder', '22,5')")
        check('not those that differ by less, and whose greatest value does', await ev('[__names().length, __names().includes("parameters/big"), __names().includes("results/A"), __count()]'),
              [9, False, True, '9 of 10'])
        await ev("__choose('compareOf', 'group')")
        # The greatest of parameters without a unit is 9e15; of results 5
        check('as a share of the group\'s greatest value', await ev('__names()'),
              ['parameters/kind', 'parameters/mixed', 'parameters/names', 'results/nan', 'runs/B'])
        check('  that is kept for the next visit', await ev("localStorage.getItem('rb.compareOf')"), 'group')
        await ev("__type('compareUnder', '2o')")
        check('  what is no number is marked, and hides nothing', await ev("[document.getElementById('compareUnder').classList.contains('wrong'), __names().length]"), [True, 10])
        await ev("__type('compareUnder', '')")
        check('  the share then said', await ev("__rows().find(r => r[0].startsWith('zero'))[1]"), '1.11e-14 %')
        await ev("__choose('compareOf', 'own')")

        print('\nattributes that look alike')
        await ev("""(async () => {
          const make = (second) => __file(({ group, set }) => {
            group('/run', {
              id: BigInt64Array.of(second ? 9007199254740993n : 9007199254740992n),
              long: Float64Array.from({ length: 12 }, (_, i) => (second && i === 11 ? 0.5 : i)),
              longer: Float64Array.from({ length: second ? 13 : 12 }, (_, i) => i),
              kind: second ? '1' : 1,
              whole: second ? new Int32Array([7]) : new Float64Array([7]),
            });
            set('/run/holes', second ? [101, NaN, 3] : [100, 2, 3]);
          });
          await __open({ 'p.h5': await make(false), 'q.h5': await make(true) });
        })()""")
        await ev("__choose('compareFirst', 'p.h5')")
        await ev("__choose('compareSecond', 'q.h5')")
        await ev('__done()')
        await ev("__tab('attributes')")
        check('what is not alike in them is said: every digit, how many values, the first that differs, text from a number',
              sorted(await ev('__rows()')), [['id | run', '[9007199254740992] | [9007199254740993]'], ['kind | run', '1 | “1”'],
                                             ['long | run', '11 at 12 | 0.5 at 12'], ['longer | run', '12 values | 13 values']])
        await ev("__tab('values')")
        await ev("__type('compareUnder', '50')")
        check('a dataset with a value missing in one of them stays, however little the others differ', await ev('__rows()'),
              [['holes | run', '0.99 % | at 1; 1 missing in one', '+1 % | 100 → 101']])
        await ev("__type('compareUnder', '')")
        await ev("__choose('compareFirst', 'one.h5')")

        print('\nthe same')
        await ev("__open({ 'copy.h5': __pair['one.h5'] })")
        await ev("__choose('compareSecond', 'copy.h5')")
        await ev('__done()')
        check('a file and its copy', await ev('__said()'), 'They are the same: 16 datasets, with the same values and the same attributes.')
        check('  each list says so', [r for r in await lists(ev)] + [await ev("document.querySelector('.rb-compare-more').textContent")],
              [[], [], [], 'Every dataset in both holds the same values.'])
        await ev("__choose('compareSecond', 'one.h5')")
        check('one file with itself is not compared', await ev("[__said(), document.querySelector('.rb-compare-page').hidden]"), ['Choose two different files.', True])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await ev("localStorage.removeItem('rb.compareOf')")
        await close(bws, tid)


# Series of other times. /time is 0 10 20 in one and 0 5 20 30 in the other;
# some groups have times of their own (/time_<group>).
#   s/bent      0 10 0 against 0 5 0 7: at 10 the second is at 5 - 5/3, 6.667 under, of 10
#   s/straight  one line, by other points
#   s/gap       nothing at 10
#   s/mean      its column of the mean, one line again
#   r/runs      two realisations: means 2 3 4 against 2 2.5 4 4, one line
#   steps/same  a step at 10 in both; steps/late: the second goes slowly from 1 to 3
#   apart/x     no time in both; secs/x: years against seconds
#   own/x       times for each realisation, the same in both: compared value by value
LINES = r"""(async () => {
  const make = (second) => __file(({ group, set }) => {
    set('/time', second ? [0, 5, 20, 30] : [0, 10, 20], { unit: 'years' });
    const series = { time_dependent: 'TRUE', unit: 'Bq' };
    group('/s', series);
    set('/s/bent', second ? [0, 5, 0, 7] : [0, 10, 0]);
    set('/s/straight', second ? [0, 5, 20, 30] : [0, 10, 20]);
    set('/s/gap', second ? [0, 5, 20, 30] : [0, NaN, 20]);
    set('/s/mean', second ? [9, 0, 1, 9, 5, 1, 9, 20, 1, 9, 30, 1] : [0, 0, 0, 0, 10, 0, 0, 20, 0], { columns: '5%, mean, 95%' }, second ? [4, 3] : [3, 3]);
    group('/r', { ...series, probabilistic: 'TRUE' });
    set('/r/runs', second ? [2, 2, 2, 3, 4, 4, 4, 4] : [1, 3, 2, 4, 3, 5], {}, second ? [4, 2] : [3, 2]);
    set('/time_steps', second ? [0, 5, 10, 10, 20] : [0, 10, 10, 20], { unit: 'years' });
    group('/steps', series);
    set('/steps/same', second ? [1, 1, 1, 3, 3] : [1, 1, 3, 3]);
    set('/steps/late', second ? [1, 1, 1, 1, 3] : [1, 1, 3, 3]);
    set('/time_apart', second ? [5, 6] : [0, 1], { unit: 'years' });
    group('/apart', series);
    set('/apart/x', second ? [1, 3] : [1, 2]);
    set('/time_secs', second ? [0, 31557600] : [0, 1], { unit: second ? 's' : 'years' });
    group('/secs', series);
    set('/secs/x', [1, 2]);
    set('/time_own', [0, 0, 1, 2], { unit: 'years', probabilistic: 'TRUE' }, [2, 2]);
    group('/own', { ...series, probabilistic: 'TRUE' });
    set('/own/x', second ? [1, 1, 2, 4] : [1, 1, 2, 2], {}, [2, 2]);
  });
  await __open({ 'one.h5': await make(false), 'two.h5': await make(true) });
})()"""


async def lines(bws):
    tid, page = await start(bws, pair=False)
    ev = page.ev
    try:
        print('\nseries of other times')
        await ev(LINES)
        await ev("document.getElementById('compareBtn').click()")
        await ev('__done()')
        rows = {r[0].split(' | ')[-1] + '/' + r[0].split(' | ')[0]: r[1:] for r in await ev('__rows()')}
        check('the greatest distance between the two lines, over the times in both', rows.get('s/bent'), ['66.7 % | at 10 years', '−30 % | 10 → 7'])
        check('  said to be of the lines', (await ev("document.querySelector('#comparePanel tr[data-rel=\"s/bent\"]').children[1].title")).split('\n'),
              ['10 → 3.3333333333333335 Bq at 10 years', 'by the straight lines between the time points'])
        check('one line by other points is the same, realisations by their mean, and the file\'s own column of it',
              [k for k in ('s/straight', 'r/runs', 's/mean') if k in rows], [])
        check('a gap in one of them', rows.get('s/gap'), ['1 missing in one | at 10 years', '+50 % | 20 → 30'])
        check('a step in both at one time is the same', 'steps/same' in rows, False)
        check('  and not where one steps and the other does not', rows.get('steps/late'), ['66.7 % | at 10 years', 'the same | 3'])
        check('with no time in both: the greatest values only', rows.get('apart/x'), ['other times | 2 values / 2 values', '+50 % | 2 → 3'])
        check('years are not held against seconds', rows.get('secs/x'), ['other times | 2 values / 2 values', 'the same | 2'])
        check('times of each realisation, the same in both: value by value', rows.get('own/x'), ['50 % | at 2 years', '+100 % | 2 → 4'])
        said = await ev('__said()')
        for text in ('3 points and 4, 0 to 20 years in both', '4 points and 5', '2 points in each, but not the same, none in both', '2 points in each, but not the same, in years and in s',
                     'so what varies over time is compared by the straight lines between the time points.'):
            check(f'it says: {text}', text in said)
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def large(bws):
    tid, page = await start(bws, lazy=True)
    ev = page.ev
    try:
        print('\nread by a worker')
        await ev("""(() => { window.__asked = 0; const lazy = lazyStateOf(loadedFiles['one.h5']); const call = lazy.call;
          lazy.call = (op, ...rest) => { if (op === 'values') __asked++; return call(op, ...rest); }; })()""")
        await ev("document.getElementById('compareBtn').click()")
        await ev('__wait(300)')
        check('nothing is read before it is asked for', await ev("[_comparison.state, __asked, document.querySelector('.rb-compare-page').hidden, __said()]"),
              ['ready', 0, True, 'one.h5 and two.h5 are large files, read from where they are as you look at them. To compare, all that is compared has to be read.Compare'])
        await ev("__press('Compare')")
        check('then the same sentence', await ev('__said()'), SUMMARY)
        got = await lists(ev)
        check('  and the same lists', got, [VALUES, ONLY, ATTRIBUTES])
        check('  with what was read of it not kept', await ev("[__asked > 0, Object.keys(lazyStateOf(loadedFiles['one.h5']).values || {}).length]"), [True, 0])
        await ev("document.querySelector('#comparePanel tr[data-rel=\"runs/B\"] button').click()")
        await ev("__until(() => currentChartData && currentChartData.traces.length === 2)")
        check('a name draws the two together', await ev("currentChartData.traces.map(t => [t.name, [...t.y]])"), [['B (one)', [2, 5, 8, 11]], ['B (two)', [2, 5, 9, 11]]])

        print('\nstopped half way')
        await ev("""(() => { window.__was = compareDatasets; let n = 0;
          compareDatasets = (...a) => { if (++n === 5) document.querySelector('.rb-compare-status button').click(); return __was(...a); }; })()""")
        await ev("__press('⇄')")
        said = await ev('__said()')
        check('it says how far it came', said.startswith('Stopped after 5 of 16 datasets in both: '))
        check('  and has what it had found', await ev("[_comparison.state, _comparison.rows.length + _comparison.same, document.querySelector('.rb-compare-page').hidden]"), ['stopped', 6, False])
        await ev('compareDatasets = __was; 1')
        await ev("__press('Start over')")
        check('  started over, all of it, the other way round', await ev("[__said(), __rows().find(r => r[0].startsWith('A'))[2]]"),
              ['16 datasets in both: 7 with the same values, 9 that differ. 1 is a group in one and something else in the other. 2 only in two.h5. 1 only in one.h5.', '−20 % | 5 → 4'])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def follow(bws):
    tid, page = await start(bws)
    ev = page.ev
    go = """(async (tab, rel, name) => {
      __tab(tab);
      [...document.querySelectorAll(`#comparePanel tr[data-rel="${rel}"] button`)].find(b => !name || b.textContent === name).click();
      await __wait(50);
      await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
      const { mode, items } = selectionNow();
      return [mode, items.map(({ path, fileKey }) => fileKey ? `${fileKey} ${path}` : path)];
    })"""
    into = """(async (value) => { document.querySelector(`#treeModeContainer button[data-value="${value}"]`).click(); await __wait(50); await __shown(); })"""
    try:
        await ev("document.getElementById('compareBtn').click()")
        await ev('__done()')

        print('\nwith a tree for each file')
        check('a dataset: both files\'', await ev(f"{go}('values', 'results/A')"), ['multi', ['one.h5 /results/A', 'two.h5 /results/A']])
        check('  drawn together', await ev("currentChartData.traces.map(t => t.name)"), ['A (one)', 'A (two)'])
        check('  seen in the tree', await ev("(() => { const r = findTreeItem('/results/A', { fileKey: 'one.h5' }).getBoundingClientRect(); const t = document.getElementById('tree').getBoundingClientRect(); return r.top >= t.top && r.bottom <= t.bottom; })()"))
        check('  its row marked, and no other', await ev("[...document.querySelectorAll('#comparePanel tr.chosen')].map(r => r.dataset.rel)"), ['results/A'])
        check('what is in the second alone', await ev(f"{go}('only', 'new')"), ['group', ['two.h5 /new']])
        check('an attribute: what has it', await ev(f"{go}('attributes', 'units/a', 'gone')"), ['multi', ['one.h5 /units/a', 'two.h5 /units/a']])
        check('a group in one and a dataset in the other: the first', await ev(f"{go}('values', 'parameters/kind')"), ['group', ['one.h5 /parameters/kind']])

        print('\nwith one tree of both')
        await ev(f"{into}('union')")
        check('∪: one item for the two', await ev(f"{go}('values', 'runs/B')"), ['single', ['/runs/B']])
        check('  a line for each', await ev("currentChartData.traces.map(t => [...t.y])"), [[2, 5, 8, 11], [2, 5, 9, 11]])
        check('  and what one has alone', await ev(f"{go}('only', 'old')"), ['group', ['/old']])
        await ev(f"{into}('intersect')")
        check('∩: what both have', await ev(f"{go}('values', 'results/nan')"), ['single', ['/results/nan']])
        await ev(f"{go}('only', 'alone')")
        check('  and for what the tree has not, says so', await ev("[...document.querySelectorAll('.kvot-notice, .rb-notice, [role=\"alert\"], [role=\"status\"]')].some(n => n.textContent.includes('With ∩ the tree has only what every file ticked has'))"))
        await ev(f"{into}('separated')")

        print('\nby the tree\'s menu')
        menu = """(async (path, fileKey) => { const row = findTreeItem(path, { fileKey }); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 200, clientY: 300 }));
          await __wait(50); const it = [...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent.startsWith('Compare')); const text = it && it.textContent; if (it) it.click(); await __wait(0); await __done();
          return [text, document.querySelector('.rb-compare-within').textContent, __said(), __names()]; })"""
        check('a group with the other file\'s', await ev(f"{menu}('/results', 'two.h5')"),
              ['Compare with one.h5…', 'Only /results · compare the whole files', '5 datasets in both: 3 with the same values, 2 that differ.', ['nan', 'A']])
        await ev("__press('the whole files')")
        check('  and from there the whole files', await ev("[document.querySelector('.rb-compare-within').hidden, __said()]"), [True, SUMMARY])
        check('a dataset: what its group says of it is known', await ev(f"(async () => {{ const r = await {menu}('/results/A', 'one.h5'); return [r[0], r[1], __rows()]; }})()"),
              ['Compare with two.h5…', 'Only /results/A · compare the whole files', [['A', '20 % | at 100 years', '+25 % | 4 → 5']]])
        check('what only one file has is not offered', await ev("compareOffer(findTreeItem('/old', { fileKey: 'one.h5' }))"), None)
        await ev("putSelection({ mode: 'multi', items: [{ path: '/results/A', fileKey: 'one.h5' }, { path: '/results/same', fileKey: 'one.h5' }] })")
        got = await ev(f"{menu}('/results/A', 'one.h5')")
        check('two datasets of one file', [got[0], got[1], await ev('__rows()')],
              ['Compare the two datasets…', 'Its /results/A against /results/same', [['A', '25 % | at 100 years', '−25 % | 4 → 3']]])
        await ev(f"{menu}('/units', 'one.h5')")
        check('with no values that differ, the list that has something is open', await ev("[document.querySelector('#comparePanel [aria-selected=\"true\"]').id, __rows()]"),
              ['compareTab-attributes', [['unit | /units and 3 more', 'Bq/year | Bq/yr'], ['gone | a and 2 more', 'x | has none']]])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def panel(bws):
    tid, page = await start(bws)
    ev = page.ev
    key = lambda name: page.send('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': name, 'code': name})  # noqa: E731
    try:
        print('\nits keyboard')
        width = await ev("document.querySelector('#info').getBoundingClientRect().width")
        await ev("(() => { const b = document.getElementById('compareBtn'); b.focus(); b.click(); })()")
        await ev('__done()')
        check('it stands beside the chart, and has the keyboard', await ev("[document.activeElement.id, document.getElementById('compareBtn').getAttribute('aria-expanded'), document.querySelector('#info').getBoundingClientRect().right <= document.getElementById('comparePanel').getBoundingClientRect().left]"),
              ['comparePanel', 'true', True])
        await ev("document.getElementById('compareTab-values').focus()")
        await key('ArrowRight')
        check('→ on the tabs goes to the next', await ev("[document.activeElement.id, document.querySelector('#comparePanel [aria-selected=\"true\"]').id]"), ['compareTab-only', 'compareTab-only'])
        await key('ArrowLeft')
        await ev("document.querySelector('#comparePanel tbody button').focus()")
        await key('ArrowDown')
        check('↓ in the list, to the next name', await ev("document.activeElement.closest('tr').dataset.rel"), 'parameters/mixed')
        await key('Escape')
        check('Escape closes it, and the ≠ has the keyboard again', await ev("[document.getElementById('comparePanel').hidden, document.activeElement.id, document.getElementById('compareBtn').getAttribute('aria-expanded')]"), [True, 'compareBtn', 'false'])
        check('  and the chart its width', await ev("document.querySelector('#info').getBoundingClientRect().width"), width)
        await ev("window.__started = 0; { const was = startComparison; startComparison = (...a) => { __started++; return was(...a); }; }")
        await ev("document.getElementById('compareBtn').click()")
        check('opened again, it has what it had', await ev('[__started, __said()]'), [0, SUMMARY])

        print('\nmany rows')
        await ev("""(async () => {
          const make = (by) => __file(({ group, set }) => { group('/many'); for (let i = 0; i < 450; i++) set('/many/n' + i, [i + by]); });
          await __open({ 'm1.h5': await make(1), 'm2.h5': await make(2) });
          openComparison(['m1.h5', 'm2.h5'].map(fileKey => ({ fileKey, base: '/' }))); await __done(); })()""")
        check('two hundred at first', await ev("[__names().length, document.querySelector('.rb-compare-more').textContent]"), [200, 'Show 200 more'])
        await ev("document.querySelector('.rb-compare-more button').click(); document.querySelector('.rb-compare-more button').click()")
        check('  and all when asked for', await ev("[__names().length, document.querySelector('.rb-compare-more').textContent]"), [450, ''])

        print('\na file closed, or read again')
        await ev("removeFile('m2.h5')")
        await ev('__shown()')
        check('closed: it says so, and shows no lists', await ev("[_comparison.state, __said(), document.querySelector('.rb-compare-page').hidden]"), ['old', 'm2.h5 has been closed since.', True])
        await ev("(async () => { __choose('compareFirst', 'one.h5'); __choose('compareSecond', 'two.h5'); await __done(); })()")
        check('  two others chosen', await ev('__said()'), SUMMARY)
        await ev("__open({ 'two.h5': __pair['one.h5'] })")
        check('read again: it says so', await ev('__said()'), 'two.h5 has been read again since.Compare again')
        await ev("__press('Compare again')")
        check('  and compares it as it is now', await ev('__said()'), 'They are the same: 16 datasets, with the same values and the same attributes.')
        await ev("""(async () => { const was = compareDatasets; let n = 0;
          compareDatasets = (...a) => { if (++n === 3) removeFile('two.h5'); return was(...a); };
          startComparison(_comparison.sides); await __done(); await __shown(); compareDatasets = was; })()""")
        check('closed while it goes on: it ends there', await ev('[_comparison.state, __said(), _comparison.done]'), ['old', 'two.h5 has been closed since.', 3])
        await ev("(async () => { toggleFileState('m1.h5'); await __wait(400); await __shown(); })()")
        check('with one file ticked there is nothing to compare it with', await ev("document.getElementById('compareBtn').hidden"), True)

        print('\na narrow window')
        await ev("(async () => { toggleFileState('m1.h5'); await __open(__pair); openComparison(['one.h5', 'two.h5'].map(fileKey => ({ fileKey, base: '/' }))); await __done(); })()")
        await page.send('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 780, 'deviceScaleFactor': 1, 'mobile': False})
        await ev('__wait(400)')
        check('it covers the page between the bars, and nothing goes past its edge',
              await ev("(() => { const r = document.getElementById('comparePanel').getBoundingClientRect(); const foot = document.querySelector('footer').getBoundingClientRect(); return [r.left, r.right, r.bottom <= foot.top + 1, document.querySelector('.rb-compare-box').scrollWidth <= document.querySelector('.rb-compare-box').clientWidth, document.documentElement.scrollWidth <= 390]; })()"),
              [0, 390, True, True, True])
        await ev("(async () => { document.querySelector('#comparePanel tr[data-rel=\"results/A\"] button').click(); await __wait(300); })()")
        check('  and is out of the way of what was gone to', await ev("[document.getElementById('comparePanel').hidden, selectionNow().items.length]"), [True, 2])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


def workbook():
    """test-excel.py's reader of workbooks."""
    spec = importlib.util.spec_from_file_location('test_excel', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test-excel.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.Book


async def files(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        await ev("document.getElementById('compareBtn').click()")
        await ev('__done()')

        print('\nas text')
        await ev("__press('Copy')")
        rows = [r.split('\t') for r in (await ev('__copied')).rstrip('\n').split('\n')]
        by = {r[0]: dict(zip(rows[0], r)) for r in rows[1:]}
        check('a row for each, under one of heads', [len(rows), {len(r) for r in rows}], [11, {17}])
        a = by['/results/A']
        check('every digit of it', [a[k] for k in ('Unit', 'How they differ', 'Values that differ', 'Values', 'Greatest difference', '% of its greatest value', 'There in one.h5', 'There in two.h5',
                                                   'Greatest value in one.h5', 'Greatest value in two.h5', 'Change of the greatest value, %')],
              ['Sv/year', 'other values', '1', '4', '1', '20', '4', '5', '4', '5', '25'])
        check('  when it is, its unit in the head', rows[1:] and a['Time of it (years)'], '100')
        check('whole numbers of 64 bits as they are', [by['/parameters/big'][k] for k in ('There in one.h5', 'There in two.h5')], ['9007199254740992', '9007199254740993'])
        check('what cannot be measured in words', by['/parameters/names']['How they differ'], '1 of 3: “c” → “d” at 3')
        await ev("(async () => { __type('compareFilter', 'results'); await __press('⬇ CSV'); __type('compareFilter', ''); await __until(() => __saved.length); })()")
        name, text = await ev("(() => { const [name, b] = __saved.pop(); return [name, new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)))]; })()")
        check('CSV: what the list shows, by a name of both files', [name, len(text.strip().split('\n')), text.startswith('Path,Unit,How they differ,')], ['compare_one_and_two_values.csv', 3, True])

        print('\nas a workbook')
        await ev("""(async () => {
          const make = (v) => __file(({ f, group, set, say }) => { say(f, { note: v ? '=1+1' : '=HYPERLINK("http://x")' }); group('/g'); set('/g/=2+2', [v]); set('/g/@b', v ? ['=3+3'] : ['+4'], {}, null, 'S5'); });
          await __open({ 'x.h5': await make(0), '=y.h5': await make(1) });
          openComparison(['x.h5', '=y.h5'].map(fileKey => ({ fileKey, base: '/' }))); await __done(); await __press('⬇ Excel'); await __until(() => __saved.length); })()""")
        name, b64 = await ev('__saved.pop()')
        book = workbook()(b64)
        check('a sheet for what came of it and one for each list', [name, list(book.sheets)], ['compare_x_and__y.xlsx', ['Summary', 'Values', 'In one only', 'Attributes']])
        check('names and values that look like a formula are text',
              [sorted(v for k, v in book.cells['Values'].items() if re.fullmatch(r'A[23]', k)), book.cells['Summary']['B5'],
               [book.cells['Attributes'][k] for k in ('B2', 'C2')]],
              [['/g/=2+2', '/g/@b'], '=y.h5', ['=HYPERLINK("http://x")', '=1+1']])
        check('  there is no formula in it', any(b'<f' in re.sub(rb'<fo[a-z]+|<fil[a-z]+', b'', book.zip.read(part)) for part in book.sheets.values()), False)
        check('  the numbers are numbers', [v for k, v in book.cells['Values'].items() if k.startswith(('K', 'L')) and isinstance(v, float)], [0.0, 1.0])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


PARTS = {'values': values, 'lines': lines, 'large': large, 'follow': follow, 'panel': panel, 'files': files}


async def main():
    names = sys.argv[1:] or list(PARTS)
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        for name in names:
            await PARTS[name](bws)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
