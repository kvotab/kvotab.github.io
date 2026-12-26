#!/usr/bin/env python3
"""The information panel's values, contents and path (rb-values.js).

A dataset selected shows its values as a table, a group what it holds, and
either its path with the groups on the way to go to:

    Values       a column for a vector, rows and columns for a matrix, of an
                 array of more dimensions a slice of its first two; every row
                 there to scroll to, and only those in view in the page; the
                 time beside each row of a series; the columns under the names
                 an `index` attribute gives them; six digits in a cell and
                 every digit of the one clicked; Copy, for a spreadsheet
    Contents     a line for each member of a group, its name a button that
                 goes to it in the tree; the first 200, and the rest asked for
    Path         each group on the way a button, and a button that copies it;
                 read as text it is the path alone

What a file says is shown as text, never read as markup: names, values and
column names with markup in them are part of the file made here.

The file is made in the page with h5wasm, and opened in memory and then
lazily, since a lazy file answers the same questions by other means. Clicks
and keys are real ones, sent with CDP's Input domain. The clipboard is a
stand-in: nothing is read from or written to the real one.

Start the server and the browser as in README.md, then

    python3 rb/tests/test-values.py

A part named after it runs alone: memory, lazy (both, for the comparison of
the two), two (two files combined).

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import traceback
import urllib.request

import websockets

from driver import open_page, load_samples

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


HOSTILE = '<img src=x onerror="window.__pwned=1">'
# (a name holds no slash, so the element is left open)
HOSTILE_NAME = '<b>x'

# The file: one dataset for each thing the table does.
BUILD = r"""(async (lazy) => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/values-test-' + Date.now() + '.h5';
  const w = new File(path, 'w');
  // ('<d' is h5wasm's 64-bit float; '<f8' makes one of 32 bits, which has not the digits looked for here)
  const f8 = (g, name, data, shape, attrs = {}) => {
    const d = g.create_dataset({ name, data: Float64Array.from(data), shape, dtype: '<d' });
    for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
    return d;
  };
  try {
    f8(w, 'time', [1, 10, 100, 1000, 10000, 100000], [6], { unit: 'years' });
    f8(w, 'vec', Array.from({ length: 100000 }, (_, i) => i * 0.5), [100000]);
    f8(w, 'mat', Array.from({ length: 12 }, (_, i) => i), [4, 3], { index: 'a,b,c' });
    f8(w, 'named', Array.from({ length: 6 }, (_, i) => i), [2, 3], { index: '<i>a</i>,b,c' });
    f8(w, 'wide', Array.from({ length: 360 }, (_, i) => i), [3, 120]);
    f8(w, 'cube', Array.from({ length: 24 }, (_, n) => { const s = n %% 4, j = ((n - s) / 4) %% 3, i = (n - s - 4 * j) / 12; return 100 * i + 10 * j + s; }), [2, 3, 4]);
    f8(w, 'column', Array.from({ length: 1000 }, (_, i) => i), [1000, 1]);
    f8(w, 'odd', [1, NaN, Infinity, -2, 0.1 + 0.2], [5]);
    f8(w, 'one', [42], []);
    w.create_dataset({ name: 'words', data: ['alpha', %s, 'tab\there'], shape: [3] });
    f8(w, 'long', new Float64Array(1000001).map((_, i) => i), [1000001]);
    const series = w.create_group('series');
    series.create_attribute('unit', 'Bq');
    f8(series, 'x', [2, 4, 8, 16, 32, 64], [6], { unit: 'Bq', time_dependent: 'TRUE' });
    const big = w.create_group('big');
    for (let i = 0; i < 250; i++) f8(big, 'd' + String(i).padStart(3, '0'), [i], [1]);
    const grp = w.create_group('grp');
    f8(grp, %s, [7, 8], [2]);
    grp.create_group('inner').create_group('deeper');
  } finally {
    w.close();
  }
  const bytes = FS.readFile(path).slice();
  FS.unlink(path);
  if (lazy) await ingestHdf5Lazy(new window.File([bytes], 'values.h5'));
  else await ingestHdf5Buffer('values.h5', bytes.buffer);
  await updateTabs(true);
  // The clipboard's stand-in: what the page copies is kept here, and nowhere else
  window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true,
    value: { writeText: async (text) => { window.__copied.push(String(text)); } } });
  // What the page saves as a file, kept and not saved
  window.__saved = [];
  window.saveFileAs = (what, name) => { window.__saved.push({ what, name }); };
  return { lazy: !!loadedFiles['values.h5'].__lazy };
})(%s)"""

# A browser that refuses the clipboard, by either way of copying; and the stand-in back
REFUSE = r"""(() => {
  window.__clipboard = navigator.clipboard;
  Object.defineProperty(navigator, 'clipboard', { configurable: true,
    value: { writeText: async () => { throw new Error('refused'); } } });
  document.execCommand = () => false;
})()"""
ALLOW = r"""(() => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: window.__clipboard });
  delete document.execCommand;
})()"""

# Select an item as a click on its row does, and wait for the panel
SELECT = r"""(async (path, group) => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const row = await goToTreeItem(path, 'values.h5');
  if (!row) return 'no row for ' + path;
  for (let i = 0; i < 100; i++) {
    await wait(100);
    const said = (document.querySelector('#info .rb-path-section .info-content') || {}).textContent;
    if (said === path && !document.querySelector('#info > .loading')) break;
  }
  await wait(300);
  return true;
})(%s)"""

# The table as the page has it
TABLE = r"""(() => {
  const sec = document.querySelector('#info .rb-values');
  if (!sec) return null;
  const box = sec.querySelector('.rb-values-box');
  const rows = [...sec.querySelectorAll('tbody tr:not(.rb-values-pad)')];
  const text = (el) => (el ? el.textContent : null);
  return {
    label: text(sec.querySelector('.rb-values-name')),
    summary: [...sec.querySelectorAll('.rb-values-summary > span')].map(text),
    head: [...sec.querySelectorAll('thead th')].map(text),
    drawn: rows.length,
    pads: sec.querySelectorAll('tbody tr.rb-values-pad').length,
    first: rows.length ? [...rows[0].children].map(text) : null,
    last: rows.length ? [...rows[rows.length - 1].children].map(text) : null,
    heights: [...new Set(rows.map(r => r.getBoundingClientRect().height))],
    scrollHeight: box.scrollHeight,
    chosen: text(sec.querySelector('.rb-values-chosen')),
    marked: [...sec.querySelectorAll('td.chosen')].map(td => [td.dataset.row, td.dataset.col]),
    pager: text(sec.querySelector('.rb-values-pager > span')),
    steps: [...sec.querySelectorAll('.rb-values-step')].map(b => b.disabled),
    status: text(sec.querySelector('.rb-values-status')),
    note: text(sec.querySelector('.rb-values-note')),
    place: [...sec.querySelectorAll('.rb-values-view:not([hidden]) .rb-view-field')].filter(f => f.querySelector('input'))
      .map(f => [f.querySelector('input').value, f.textContent]),
    textCells: sec.querySelectorAll('tbody td.rb-values-text').length,
    // (in the table's part alone: the attributes' table shows an attribute's markup, made safe, on purpose)
    markup: sec.querySelectorAll('img, i, script, iframe').length,
  };
})()"""

ROWS = r"""[...document.querySelectorAll('#info .rb-values tbody tr:not(.rb-values-pad)')].map(r => [...r.children].map(c => c.textContent))"""

SCROLL = r"""(async (top) => {
  const box = document.querySelector('#info .rb-values-box');
  box.scrollTop = top === 'end' ? box.scrollHeight : top;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  await new Promise(r => setTimeout(r, 120));
  return box.scrollTop;
})(%s)"""

CENTER = r"""((sel, nth) => { const e = document.querySelectorAll(sel)[nth || 0]; if (!e) return null;
  e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })(%s, %d)"""

CONTENTS = r"""(() => {
  const sec = document.querySelector('#info .rb-contents');
  if (!sec) return null;
  return {
    label: sec.querySelector('.info-label').textContent,
    lines: sec.querySelectorAll('tr.attrs-row').length,
    first: [...sec.querySelectorAll('tr.attrs-row')].slice(0, 3).map(r => [...r.children].map(c => c.textContent)),
    more: (sec.querySelector('.rb-contents-more') || {}).textContent || null,
    markup: sec.querySelectorAll('img, b, script, iframe').length,
  };
})()"""

SELECTION = r"""(() => {
  const tree = document.getElementById('tree');
  const marked = tree.querySelector('.tree-item.dataset.selected, .tree-item.group.expanded');
  const inView = (row) => { if (!row) return false; const r = row.getBoundingClientRect(), t = tree.getBoundingClientRect();
    return r.height > 0 && r.top >= t.top - 1 && r.bottom <= t.bottom + 1; };
  return { path: selectedDatasetPath, marked: marked ? marked.getAttribute('data-path') : null, inView: inView(marked),
    heading: document.getElementById('datasetInfoHeading').firstChild.nodeValue.trim(),
    search: document.getElementById('treeSearch').value, hidden: tree.querySelectorAll('.tree-item.search-hidden').length };
})()"""


async def click(page, selector, nth=0):
    """A real press of the mouse on the middle of an element."""
    at = await page.ev(CENTER % (json.dumps(selector), nth))
    if not at:
        return False
    for kind, buttons in (('mouseMoved', 0), ('mousePressed', 1), ('mouseReleased', 0)):
        await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1],
                                                     'button': 'none' if kind == 'mouseMoved' else 'left',
                                                     'buttons': buttons, 'clickCount': 0 if kind == 'mouseMoved' else 1})
    await asyncio.sleep(0.25)
    return True


async def type_text(page, text):
    for ch in text:
        await page.send('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': ch, 'text': ch})
        await page.send('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch})
    await asyncio.sleep(0.3)


async def select(page, path):
    return await page.ev(SELECT % json.dumps(path), timeout=60)


async def the_tables(page, how):
    """Each dataset's table. Returns what must be the same in memory and lazily."""
    same = {}

    print(f'\na vector of 100,000 ({how})')
    check('the vector is selected', await select(page, '/vec'))
    t = await page.ev(TABLE)
    same['vec'] = t
    check('its heading says how many', t['label'], 'Values (100,000)')
    check('what the values come to', t['summary'], ['100,000 values', 'min 0', 'max 49999.5', 'mean 24999.8'])
    check('one column, under Value', t['head'], ['#', 'Value'])
    check('only the rows in view are in the page', t['drawn'] <= 60, True)
    check('  and the box is as high as all of them', t['scrollHeight'], 24 + 100000 * 24)
    check('  the first row is the first value', t['first'], ['1', '0'])
    check('  every row is 24px high', t['heights'], [24])
    await page.ev(SCROLL % json.dumps(24 * 50000))
    rows = await page.ev(ROWS)
    check('scrolled to the middle, the rows there are drawn', ['50001', '25000'] in rows, True)
    check('  and still no more than those in view', len(rows) <= 60, True)
    check('  the columns\' names stay at the top of the box, every one of them', await page.ev(
        """(() => { const b = document.querySelector('#info .rb-values-box').getBoundingClientRect();
            return [...document.querySelectorAll('#info .rb-values thead th')].map(h => Math.abs(h.getBoundingClientRect().top - b.top) <= 2); })()"""),
        [True, True])
    await page.ev("document.querySelector('#info .rb-values').scrollIntoView({ block: 'center' })")
    await click(page, '#info .rb-values tbody td[data-row="50000"]')
    t = await page.ev(TABLE)
    check('a value clicked is said with its row', t['chosen'], 'Row 50,001: 25000')
    check('  and marked', t['marked'], [['50000', '0']])
    await page.ev(SCROLL % json.dumps('end'))
    t = await page.ev(TABLE)
    check('scrolled to the end, the last row is the last value', t['last'], ['100000', '49999.5'])
    check('  the value chosen is not among those drawn', t['marked'], [])
    await page.ev(SCROLL % json.dumps(24 * 50000))
    check('  and is marked again when its row is', (await page.ev(TABLE))['marked'], [['50000', '0']])

    print(f'\na matrix with names for its columns ({how})')
    check('the matrix is selected', await select(page, '/mat'))
    t = await page.ev(TABLE)
    same['mat'] = t
    same['mat.rows'] = await page.ev(ROWS)
    check('its heading has its shape', t['label'], 'Values (4 × 3)')
    check('the columns are under the index attribute\'s names', t['head'], ['#', 'a', 'b', 'c'])
    check('the rows are the file\'s', same['mat.rows'], [['1', '0', '1', '2'], ['2', '3', '4', '5'], ['3', '6', '7', '8'], ['4', '9', '10', '11']])
    await click(page, '#info .rb-values tbody td[data-row="1"][data-col="1"]')
    check('a value clicked is said with its row and its column\'s name', (await page.ev(TABLE))['chosen'], 'Row 2, column b: 4')
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    check('Copy puts the table on the clipboard, a tab between cells', await page.ev('window.__copied'),
          ['a\tb\tc\n0\t1\t2\n3\t4\t5\n6\t7\t8\n9\t10\t11\n'])
    check('  and says so', (await page.ev(TABLE))['status'], 'Copied.')
    await page.ev(REFUSE)
    await click(page, '#info .rb-values .rb-values-copy')
    check('  where the browser refuses, it says that and what to do', [(await page.ev(TABLE))['status'], await page.ev('window.__copied.length')],
          ['Could not copy: download the values as CSV.', 1])
    await page.ev(ALLOW)
    await page.ev('window.__saved.length = 0')
    await click(page, '#info .rb-values .info-btn-csv:not(.rb-values-copy)')
    check('Download CSV hands over the whole dataset as a file', await page.ev(
        "(async () => window.__saved.length === 1 ? [window.__saved[0].name, await window.__saved[0].what.text()] : window.__saved.length)()"),
        ['values_mat_data.csv', 'a,b,c\n0,1,2\n3,4,5\n6,7,8\n9,10,11\n'])

    print(f'\ncolumn names with markup in them ({how})')
    check('the dataset is selected', await select(page, '/named'))
    t = await page.ev(TABLE)
    check('a name is shown as the text it is', t['head'], ['#', '<i>a</i>', 'b', 'c'])
    check('  and nothing of it is an element', t['markup'], 0)

    print(f'\na matrix wider than is drawn at once ({how})')
    check('the wide matrix is selected', await select(page, '/wide'))
    t = await page.ev(TABLE)
    same['wide'] = t
    check('fifty columns are drawn', len(t['head']), 51)
    check('  and the line under the table says which', t['pager'], 'Columns 1–50 of 120')
    check('  there are none before them to step to', t['steps'], [True, False])
    await click(page, '#info .rb-values .rb-values-step', 1)
    t = await page.ev(TABLE)
    check('a step on shows the next fifty', [t['pager'], t['head'][1], t['first'][1]], ['Columns 51–100 of 120', '51', '50'])
    await click(page, '#info .rb-values .rb-values-step', 1)
    t = await page.ev(TABLE)
    check('  and another the last twenty', [t['pager'], len(t['head']), t['head'][-1], t['last'][-1]], ['Columns 101–120 of 120', 21, '120', '359'])
    check('  with none after them', t['steps'], [False, True])
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    check('Copy takes every column, not the twenty drawn', await page.ev(
        "window.__copied.length === 1 ? window.__copied[0].split('\\n').slice(0, 2).map(l => l.split('\\t').length) : window.__copied.length"), [120, 120])
    await page.ev('window.__saved.length = 0')
    await click(page, '#info .rb-values .info-btn-csv:not(.rb-values-copy)')
    check('  and Download CSV every value', await page.ev(
        """(async () => { if (window.__saved.length !== 1) return window.__saved.length;
          const lines = (await window.__saved[0].what.text()).split('\\n').filter(Boolean), last = lines[lines.length - 1].split(',');
          return [lines.length, last.length, last[last.length - 1]]; })()"""), [3, 120, '359'])
    await click(page, '#info .rb-values .rb-values-step', 0)
    check('a step back shows the fifty before', (await page.ev(TABLE))['pager'], 'Columns 51–100 of 120')

    print(f'\nan array of three dimensions ({how})')
    check('the array is selected', await select(page, '/cube'))
    t = await page.ev(TABLE)
    same['cube'] = t
    check('its heading has its shape', t['label'], 'Values (2 × 3 × 4)')
    check('the places along its third are counted', t['place'], [['1', 'Dimension 3  of 4']])
    check('the table is the matrix of its first two dimensions, at the first place in the third',
          await page.ev(ROWS), [['1', '0', '10', '20'], ['2', '100', '110', '120']])
    await click(page, '#info .rb-values-view input')
    await page.ev("document.querySelector('#info .rb-values-view input').select()")
    await type_text(page, '3')
    check('3 typed, the table is the matrix at that place', await page.ev(ROWS), [['1', '2', '12', '22'], ['2', '102', '112', '122']])
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    check('  and Copy takes that matrix, the one on show', await page.ev('window.__copied'), ['1\t2\t3\n2\t12\t22\n102\t112\t122\n'])
    await click(page, '#info .rb-values-view input')
    await page.ev("document.querySelector('#info .rb-values-view input').select()")
    await type_text(page, '9')
    check('a place there is not leaves the table as it is', await page.ev(ROWS), [['1', '2', '12', '22'], ['2', '102', '112', '122']])
    check('  and the field as it was typed', (await page.ev(TABLE))['place'][0][0], '9')

    print(f'\ndimensions of one do not count ({how})')
    check('the 1000×1 column is selected', await select(page, '/column'))
    t = await page.ev(TABLE)
    check('it is a column of 1000', [t['label'], t['head'], t['scrollHeight']], ['Values (1,000)', ['#', 'Value'], 24 + 1000 * 24])

    print(f'\nvalues that are no numbers ({how})')
    check('the dataset is selected', await select(page, '/odd'))
    t = await page.ev(TABLE)
    same['odd'] = t
    check('the summary is of the numbers, and counts the rest',
          t['summary'], ['5 values', 'min -2', 'max 1', 'mean -0.233333', '2 not a number (NaN or infinite)'])
    check('a cell shows six digits', await page.ev(ROWS), [['1', '1'], ['2', 'NaN'], ['3', 'Infinity'], ['4', '-2'], ['5', '0.3']])
    await click(page, '#info .rb-values tbody td[data-row="4"]')
    check('  and the one clicked every digit', (await page.ev(TABLE))['chosen'], 'Row 5: 0.30000000000000004')

    print(f'\ntext ({how})')
    check('the dataset of text is selected', await select(page, '/words'))
    t = await page.ev(TABLE)
    same['words'] = await page.ev(ROWS)
    check('text has no summary', t['summary'], [])
    check('markup in a value is shown as the text it is', same['words'], [['1', 'alpha'], ['2', HOSTILE], ['3', 'tab\there']])
    check('  nothing of it is an element', t['markup'], 0)
    check('  and nothing of it ran', await page.ev('window.__pwned === undefined'), True)
    check('text is set to the left', t['textCells'], 3)
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    check('a tab in a text is a space in what is copied, which keeps the columns',
          await page.ev('window.__copied'), ['Value\nalpha\n' + HOSTILE + '\ntab here\n'])

    print(f'\none value ({how})')
    check('the scalar is selected', await select(page, '/one'))
    check('one value is a line, not a table', await page.ev(
        """[!!document.querySelector('#info .rb-values'), [...document.querySelectorAll('#info .info-section')]
            .filter(s => s.querySelector('.info-label').textContent === 'Value').map(s => s.querySelector('.info-content').textContent)]"""),
        [False, ['42']])
    check('the dataset of one value is selected', await select(page, '/big/d007'))
    check('a dataset that holds one value is a line too', await page.ev(
        """[!!document.querySelector('#info .rb-values'), [...document.querySelectorAll('#info .info-section')]
            .filter(s => s.querySelector('.info-label').textContent === 'Value').map(s => s.querySelector('.info-content').textContent)]"""),
        [False, ['7']])

    print(f'\na series ({how})')
    check('the series is selected', await select(page, '/series/x'))
    t = await page.ev(TABLE)
    same['series'] = t
    same['series.rows'] = await page.ev(ROWS)
    check('the time is beside the values, under its unit', t['head'], ['#', 'Time (years)', 'Value'])
    check('  a time for each row', same['series.rows'][:3], [['1', '1', '2'], ['2', '10', '4'], ['3', '100', '8']])
    await click(page, '#info .rb-values tbody td[data-row="1"]')
    check('a value clicked is said with its time', (await page.ev(TABLE))['chosen'], 'Row 2 (Time (years) 10): 4')
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    check('Copy takes the time with the values', await page.ev("window.__copied.map(t => t.split('\\n').slice(0, 2))"), [['Time (years)\tValue', '1\t2']])

    print(f'\nmore rows than a browser draws one under another ({how})')
    check('the long vector is selected', await select(page, '/long'))
    await asyncio.sleep(1.5)
    t = await page.ev(TABLE)
    check('its heading says how many it has', t['label'], 'Values (1,000,001)')
    check('the table is as high as the highest that all browsers draw, and is of them all', [t['scrollHeight'], t['note']], [24 + 8000000, ''])
    await page.ev(SCROLL % json.dumps('end'))
    check('  whose last is the last row drawn', (await page.ev(TABLE))['last'], ['1000001', '1000000'])
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-values .rb-values-copy')
    t = await page.ev(TABLE)
    check('Copy refuses more than half a million values, and says what to do', [t['status'], await page.ev('window.__copied.length')],
          ['Too many to copy (1,000,001 values): download them as CSV.', 0])
    return same


async def the_path_and_contents(page, how):
    same = {}

    print(f'\nthe path ({how})')
    check('the series is selected', await select(page, '/series/x'))
    check('read as text, the Path is the path alone', await page.ev("document.querySelector('#info .rb-path-section .info-content').textContent"), '/series/x')
    check('the group on the way is a button, the item itself is not', await page.ev(
        "[[...document.querySelectorAll('#info .rb-path-up')].map(b => b.textContent), document.querySelector('#info .rb-path-here').textContent]"), [['series'], 'x'])
    await page.ev('window.__copied.length = 0')
    await click(page, '#info .rb-path-copy')
    check('its button copies the path', await page.ev('window.__copied'), ['/series/x'])
    check('  and says it has', await page.ev("document.querySelector('#info .rb-path-copy').getAttribute('aria-label')"), 'Copied the path')
    await asyncio.sleep(1.6)        # the button says what it does again
    await page.ev(REFUSE)
    await click(page, '#info .rb-path-copy')
    check('  where the browser refuses, it says that', [await page.ev("document.querySelector('#info .rb-path-copy').getAttribute('aria-label')"),
                                                         await page.ev('window.__copied.length')], ['Could not copy the path', 1])
    await page.ev(ALLOW)
    await click(page, '#info .rb-path-up')
    await asyncio.sleep(1.5)
    s = await page.ev(SELECTION)
    check('a group in the path goes to it', [s['path'], s['marked'], s['heading']], ['/series', '/series', 'Group Information'])

    print(f'\nwhat a group holds ({how})')
    c = await page.ev(CONTENTS)
    same['series'] = c
    check('a group lists its members', [c['label'], c['first']], ['Contents (1 dataset)', [['x', 'Dataset', 'Float [6]']]])
    await click(page, '#info .rb-contents-go')
    await asyncio.sleep(1.5)
    s = await page.ev(SELECTION)
    check('a name there goes to the item', [s['path'], s['marked'], s['inView'], s['heading']], ['/series/x', '/series/x', True, 'Dataset Information'])

    check('the file\'s root is selected', await select(page, '/'))
    c = await page.ev(CONTENTS)
    same['root'] = c
    check('the root counts its groups and its datasets', c['label'], 'Contents (3 groups, 11 datasets)')
    check('  and its Path is a slash', await page.ev("document.querySelector('#info .rb-path-section .info-content').textContent"), '/')

    check('the group of 250 is selected', await select(page, '/big'))
    c = await page.ev(CONTENTS)
    check('a large group lists its first 200', [c['label'], c['lines'], c['more']], ['Contents (250 datasets)', 200, 'Show all 250'])
    await click(page, '#info .rb-contents-more')
    c = await page.ev(CONTENTS)
    check('  and the rest when asked', [c['lines'], c['more']], [250, None])

    check('the group with a name of markup is selected', await select(page, '/grp'))
    c = await page.ev(CONTENTS)
    same['grp'] = c
    check('a name is shown as the text it is', [c['label'], c['first'][0][0], c['first'][1]],
          ['Contents (1 group, 1 dataset)', HOSTILE_NAME, ['inner', 'Group', '']])
    check('  and nothing of it is an element', c['markup'], 0)
    await click(page, '#info .rb-contents-go', 0)
    await asyncio.sleep(1.5)
    s = await page.ev(SELECTION)
    check('  and goes to its item all the same', [s['path'], s['marked']], ['/grp/' + HOSTILE_NAME, '/grp/' + HOSTILE_NAME])

    print(f'\ngoing to an item a search hides ({how})')
    check('the root is selected', await select(page, '/'))
    await page.ev("(async () => { const box = document.getElementById('treeSearch'); box.value = 'vec'; filterTree('vec'); await new Promise(r => setTimeout(r, 600)); })()")
    check('the search hides the other items', (await page.ev(SELECTION))['hidden'] > 0, True)
    await page.ev("[...document.querySelectorAll('#info .rb-contents-go')].find(b => b.textContent === 'words').click()")
    await asyncio.sleep(1.5)
    s = await page.ev(SELECTION)
    check('a name in the contents goes to it, the search put away', [s['path'], s['marked'], s['inView'], s['search'], s['hidden']],
          ['/words', '/words', True, '', 0])

    print(f'\ngoing to an item in groups not opened yet ({how})')
    await page.ev("closeGroupsBelow(document.querySelector('#tree .tree-item.root-node'))")
    row = await page.ev("(async () => { const r = await goToTreeItem('/grp/inner/deeper', 'values.h5'); await new Promise(r => setTimeout(r, 1200)); return r ? r.getAttribute('data-path') : null; })()")
    s = await page.ev(SELECTION)
    check('the groups on the way are opened', [row, s['path'], s['marked'], s['inView']], ['/grp/inner/deeper', '/grp/inner/deeper', '/grp/inner/deeper', True])
    check('  and say so', await page.ev(
        "['/grp', '/grp/inner'].map(p => findTreeItem(p, { extra: '.group' }).getAttribute('aria-expanded'))"), ['true', 'true'])
    check('an item the file has not goes nowhere', await page.ev("goToTreeItem('/grp/none', 'values.h5')"), None)
    return same


UNITS = r"""(() => {
  const node = (shape, extra) => Object.assign({ shape, attrs: {}, path: '/t' }, extra || {});
  const g = (n, data) => { const v = valuesGrid(n, data, null); return { rows: v.rows, cols: v.cols, slices: v.slices, headings: v.headings, named: v.named, nested: v.nested }; };
  const compound = valuesGrid(node([2], { dtype: [['id', '<i'], ['what', 'S1']] }), [[1, 'x'], [2, 'y']], null);
  return {
    compound: [compound.rows, compound.cols, compound.headings, compound.cell(1, 1), compound.nested],
    mismatch: g(node([2, 3]), [1, 2, 3, 4, 5]),
    short: [123456789, 0.1 + 0.2, 1.23456789e-18, 12345678901234567890, -0, 1e21, NaN, 'text', 2n ** 60n].map(valuesShort),
    text: [0.1 + 0.2, 9007199254740993n, undefined, 'a'].map(valuesText),
    huge: valuesSummary([1.7e308, 1.7e308]),
    none: valuesSummary(['a', 'b']),
    empty: valuesSummary([]),
    allNan: (() => { const s = valuesSummary([NaN, NaN]); return [s.count, s.finite]; })(),
    big: (() => { const s = valuesSummary([1n, 3n]); return [s.min, s.max, s.mean]; })(),
    count: [0, 999, 1000, 1234567].map(valuesCount),
  };
})()"""


async def to_its_end(what, part):
    """A part of the test, run to its end. Where it stops because the page has not what it reads (no table
    where one should be), that is a failed check which says where, and the test goes on to its count."""
    try:
        return await part
    except (TypeError, KeyError, IndexError, AttributeError) as e:
        at = traceback.extract_tb(e.__traceback__)[-1]
        check(f'{what} read to the end', f'stopped at line {at.lineno}: {type(e).__name__}: {e}', True)
        return {}


async def one_way(bws, lazy):
    how = 'lazily' if lazy else 'in memory'
    tid, page = await open_page(bws, settle=7)
    try:
        opened = await page.ev(BUILD % (json.dumps(HOSTILE), json.dumps(HOSTILE_NAME), json.dumps(lazy)), timeout=180)
        check(f'the file opens {how}', opened, {'lazy': lazy})
        same = {'tables': await to_its_end(f'the tables ({how})', the_tables(page, how)),
                'rest': await to_its_end(f'the path and the contents ({how})', the_path_and_contents(page, how))}
        if not lazy:
            print('\nthe table\'s rules, asked of the page')
            u = await page.ev(UNITS)
            check('a compound dataset is a table of its members, under their names', u['compound'], [2, 2, ['id', 'what'], 'y', True])
            check('a shape the values do not fill is a column of the values', u['mismatch'],
                  {'rows': 5, 'cols': 1, 'slices': 1, 'headings': ['Value'], 'named': False, 'nested': False})
            check('a cell\'s number: six digits, whole numbers in full as far as they are whole', u['short'],
                  ['123456789', '0.3', '1.23457e-18', '1.23457e+19', '0', '1e+21', 'NaN', 'text', '1152921504606846976'])
            check('a value in full: every digit, a BigInt exact', u['text'], ['0.30000000000000004', '9007199254740993', '', 'a'])
            check('a mean whose sum is past what a number holds is still the mean, and no sum is said', u['huge'],
                  {'count': 2, 'finite': 2, 'min': 1.7e308, 'max': 1.7e308, 'mean': 1.7e308, 'sum': None})
            check('text has no summary, nor has nothing', [u['none'], u['empty']], [None, None])
            check('values that are all NaN are counted as that', u['allNan'], [2, 0])
            check('BigInt values are summed as numbers', u['big'], [1, 3, 2])
            check('counts have their thousands apart', u['count'], ['0', '999', '1,000', '1,234,567'])
        logs = [l for l in page.logs if 'Multi-dimensional array' not in l[1]]
        check(f'nothing on the console ({how})', logs[:3], [])
        return same
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()


async def two_files(bws):
    print('\ntwo files with the dataset')
    tid, page = await open_page(bws, settle=7)
    try:
        await load_samples(page, ['sample-a.h5', 'sample-b.h5'])
        await asyncio.sleep(2)
        # One tree of the paths both have: an item selected there is both files'
        await page.ev("document.querySelector('#treeModeContainer button[data-value=\"intersect\"]').click()")
        await asyncio.sleep(3)
        check('the trees are one, of the paths both files have', await page.ev('isIntersectMode()'), True)
        await page.ev("goToTreeItem('/biosphere/vault_A/mire/total/Cl-36', 'sample-a.h5')")
        await asyncio.sleep(3)
        got = await page.ev("""[...document.querySelectorAll('#info .file-data-section')].map(s => [s.querySelector('h4').textContent,
          !!s.querySelector('.rb-path-section'), (s.querySelector('.rb-values-name') || {}).textContent,
          [...s.querySelectorAll('.rb-values thead th')].slice(0, 3).map(t => t.textContent),
          (s.querySelector('.rb-values tbody td[data-row]') || {}).textContent])""")
        check('each file has its own table of the dataset', [[g[0], g[2], g[3]] for g in got],
              [['sample-a.h5', 'Values (60 × 12)', ['#', 'Time (years)', '1']], ['sample-b.h5', 'Values (60 × 12)', ['#', 'Time (years)', '1']]])
        check('  with its own values', len(got) == 2 and got[0][4] != got[1][4], True)
        check('  and the path is said once', [g[1] for g in got], [True, False])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()


def parts(*names):
    """The parts named on the command line, or all of them: whether a part is to run."""
    asked = sys.argv[1:]
    unknown = [a for a in asked if a not in names]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(names)}')
    return lambda name: not asked or name in asked


async def main():
    run = parts('memory', 'lazy', 'two')
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        memory = await one_way(bws, False) if run('memory') else None
        lazy = await one_way(bws, True) if run('lazy') else None
        if memory and lazy:
            print('\nin memory and lazily')
            for part in ('tables', 'rest'):
                for name in memory[part]:
                    check(f'{name}: the same either way', lazy[part].get(name), memory[part][name])
        if run('two'):
            await two_files(bws)

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    sys.exit(1 if failures else 0)


asyncio.run(main())
