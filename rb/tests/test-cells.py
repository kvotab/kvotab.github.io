"""The table of values as a spreadsheet: what is chosen in it, going to a row,
the statistics, the digits of small numbers, and how a dataset is stored
(rb-cells.js, rb-statistics.js, rb-values.js, infoFacts in rb-info.js).

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-cells.py [part …]

The parts: cells, keys, rows, statistics, digits, facts, parts, touch. What
NumPy makes of the same numbers is what the page is held to.
"""
import asyncio
import csv
import io
import json
import os
import sys
import tempfile

import h5py
import numpy as np

from page import CTRL, SHIFT, Browser, check, report

PARTS = ('cells', 'keys', 'rows', 'statistics', 'digits', 'facts', 'parts', 'touch')

WITHIN = r"""
window.__copied = [];
window.__saved = [];
window.addEventListener('DOMContentLoaded', () => {
  navigator.clipboard.writeText = (text) => { __copied.push(text); return Promise.resolve(); };
  const kept = URL.createObjectURL;
  URL.createObjectURL = (blob) => { if (blob instanceof Blob && /csv|zip/.test(blob.type)) __saved.push(blob); return kept.call(URL, blob); };
  HTMLAnchorElement.prototype.click = function () { if (!this.download) HTMLElement.prototype.click.call(this); };
});
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; };
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.trim() : '');
window.__values = () => document.querySelector('#info .rb-values');
window.__cell = (i, j) => __values().querySelector(`td[data-row="${i}"][data-col="${j}"]`);
window.__chosen = () => {
  const s = __values();
  const at = [...s.querySelectorAll('td.chosen')].map(td => `${td.dataset.row},${td.dataset.col}`);
  return { says: __text(s.querySelector('.rb-values-chosen')), at, within: s.querySelectorAll('td.within').length, status: __text(s.querySelector('.rb-values-status')) };
};
/* The rows in view: their numbers, and how far the first is from under the names of the columns */
window.__rows = () => {
  const s = __values(), box = s.querySelector('.rb-values-box').getBoundingClientRect(), head = s.querySelector('thead th').getBoundingClientRect();
  const rows = [...s.querySelectorAll('tbody tr[data-row]')].filter(r => { const b = r.getBoundingClientRect(); return b.bottom > head.bottom + 1 && b.top < box.bottom - 1; });
  return { first: Number(rows[0].dataset.row), n: rows.length, gap: Math.round(head.bottom - rows[0].getBoundingClientRect().top),
           values: rows.slice(0, 2).map(r => r.querySelector('td[data-row]').textContent), high: s.querySelector('.rb-values-box').scrollHeight };
};
window.__stats = () => {
  const t = document.querySelector('#info .rb-stats-table');
  if (!__shown(t)) return __text(document.querySelector('#info .rb-stats-body'));
  const out = { of: [...t.tHead.rows[0].cells].slice(1).map(c => c.textContent) };
  for (const r of t.tBodies[0].rows) out[r.cells[0].textContent] = [...r.cells].slice(1).map(c => { const b = c.querySelector('button'); return b ? [c.firstChild.textContent, b.textContent] : c.textContent; });
  return out;
};
window.__facts = () => Object.fromEntries([...document.querySelectorAll('#info .rb-facts .info-section')].map(s => [__text(s.querySelector('.info-label')), __text(s.querySelector('.info-content'))]));
"""


def folder_of(where):
    """The files of the test, made in `where`."""
    rng = np.random.default_rng(7)
    with h5py.File(where + '/cells.h5', 'w') as f:
        f['time'] = np.arange(20.0) * 10
        f['time'].attrs['unit'] = 'years'
        d = f.create_dataset('mat', data=np.arange(100.0).reshape(20, 5) / 4)
        d.attrs['index'] = ['a', 'b', 'c', 'd', 'e']
        f.create_dataset('wide', data=np.arange(360.0).reshape(3, 120))
        t = np.zeros(6, dtype=[('id', 'i4'), ('x', 'f8'), ('name', 'S4')])
        t['id'], t['x'], t['name'] = range(6), np.arange(6) / 3, [b'a', b'b', b'c', b'd', b'e', b'f']
        f.create_dataset('table', data=t)
        s = f.create_dataset('series', data=np.arange(20.0) ** 2)
        s.attrs['time_dependent'] = True
        f.create_dataset('long', data=np.arange(3000000, dtype='f8'))
        # For the statistics: numbers of every kind
        f.create_dataset('rough', data=rng.lognormal(0, 3, (7, 30, 11)))
        odd = rng.normal(5, 2, 1001)
        odd[[3, 500]] = np.nan
        odd[10] = np.inf
        f.create_dataset('odd', data=odd)
        f.create_dataset('great', data=rng.uniform(0.5, 1, 5000) * 1e305 * np.where(np.arange(5000) % 3, 1, -1))
        f.create_dataset('tiny', data=rng.uniform(0.5, 1, 5000) * 1e-290)
        f.create_dataset('same', data=np.full(40, 7.25))
        f.create_dataset('cancel', data=np.array([1e16, 1, 1, -1e16, 1, 0]))
        f.create_dataset('whole', data=rng.integers(-2**52, 2**52, 999))
        f.create_dataset('many', data=rng.permutation(np.arange(1500000, dtype='f4')))
        # Numbers of few bits
        small = f.create_dataset('small', data=np.array([0.1, 1 / 3, 1e-10, 3.4e38, -0.7, 16777216, np.nan], 'f4'))
        depth = f.create_dataset('depth', data=np.array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7], 'f4'))
        depth.make_scale('depth')
        small.dims[0].attach_scale(depth)
        f.create_dataset('half', data=np.array([0.1, 1 / 3, 65504], 'f2'))
        f.create_dataset('one', data=np.float32(0.1))
        f.create_dataset('grains', data=np.arange(1, 41, dtype='f4') / 10)
        f.create_dataset('plate', data=np.arange(1, 13, dtype='f4').reshape(4, 3) / 10)
        flow = f.create_dataset('flow', data=np.arange(1, 21, dtype='f4') / 10)
        flow.attrs.update({'time_dependent': True, 'unit': 'Bq'})
        # Stored in every way
        f.create_dataset('gz', data=np.arange(12000, dtype='f4').reshape(300, 40), chunks=(100, 40), compression='gzip', compression_opts=4, shuffle=True, fletcher32=True, maxshape=(None, 40))
        f.create_dataset('grows', data=np.arange(10, dtype='i2'), chunks=(10,), maxshape=(None,))
        f.create_dataset('words', data=['one', 'two'])
        packed = f.create_dataset('packed', data=np.arange(7, dtype='i2'))
        packed.dims[0].attach_scale(depth)
        packed.attrs.update({'scale_factor': 0.5, 'add_offset': -2.0, '_FillValue': np.int16(-9), 'missing_value': np.int16(-8), 'unit': 'm', '_kept': 'by a program', 'many': np.arange(25)})


class Reader:
    """Someone at the page, with a file open."""

    def __init__(self, page):
        self.page = page
        self.ev = page.ev

    async def open(self, *paths):
        await self.ev('waitForH5Wasm().then(() => true)')
        n = await self.ev('fileOrder.length')
        await self.page.drop(paths)
        await self.page.until(f"fileOrder.length === {n + len(paths)} && document.querySelectorAll('#tree .tree-item.root-node').length === {n + len(paths)}"
                              " && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'the files open')

    async def go(self, path):
        """To a dataset, as by a press on its name, and its table in view."""
        await self.ev(f'goToTreeItem({json.dumps(path)}, fileOrder[0]).then(() => true)')
        await self.page.until(f"(document.querySelector('#info .rb-path-section .info-content') || {{}}).textContent === {json.dumps(path)}"
                              " && !document.querySelector('#info > .loading') && __drawn()", f'{path} in the panel')
        await self.ev("(() => { const s = __values(); if (s) s.scrollIntoView({ block: 'center' }); })()")
        await self.still()

    async def still(self):
        """Until what a press or a turn of the wheel has set going is drawn."""
        await self.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')

    async def says(self, what, start):
        """Until the line under the table begins as it should; and what it says."""
        await self.page.until(f"__chosen().says.startsWith({json.dumps(start)})", f'{what}: {start}…')
        return (await self.ev('__chosen()'))['says']

    async def statistics(self, *of):
        """The statistics, once they are of what they should be."""
        await self.page.until(f"JSON.stringify((__stats() || {{}}).of) === {json.dumps(json.dumps(list(of), ensure_ascii=False, separators=(',', ':')))}", f'the statistics of {of}')
        return await self.ev('__stats()')


def six(v):
    """A number as a cell has it."""
    return f'{float(v):.6g}'


async def of_cells(r):
    print('\ncells drawn over with the mouse')
    await r.go('/mat')
    mat = np.arange(100.0).reshape(20, 5) / 4
    await r.page.drag('td[data-row="1"][data-col="1"]', 'td[data-row="3"][data-col="2"]')
    await r.still()
    got = await r.ev('__chosen()')
    block = mat[1:4, 1:3]
    check('a block is chosen, from the cell the press began in', [got['at'], got['within']], [['1,1'], 6])
    check('  and what it comes to is said', got['says'],
          f'Rows 2–4, columns b–c: 6 values, sum {block.sum():g}, mean {block.mean():g}, min {block.min():g}, max {block.max():g}')
    check('  the keyboard is in the table', await r.ev("document.activeElement === __values().querySelector('table')"))
    await r.page.click('td[data-row="7"][data-col="0"]')
    await r.says('another cell', 'Row 8, column a')
    said = await r.ev("""(() => {
      const table = __values().querySelector('table'), cell = (row, col) => table.querySelector(`td[data-row="${row}"][data-col="${col}"]`);
      table.setPointerCapture = () => {};     // (there is no such pointer to hold)
      const say = (kind, row, col) => {
        const { left, top, width, height } = cell(row, col).getBoundingClientRect();
        cell(1, 1).dispatchEvent(new PointerEvent(kind, { bubbles: true, pointerType: 'mouse', button: 0, clientX: left + width / 2, clientY: top + height / 2 }));
      };
      say('pointerdown', 1, 1), say('pointermove', 2, 1), say('pointerup', 3, 2);
      delete table.setPointerCapture;
      return __chosen().says;
    })()""")
    check('drawn so quickly that no frame came between: to where it was let go all the same', said[:27], 'Rows 2–4, columns b–c: 6 va')
    await r.ev('__copied.length = 0')
    await r.page.key('c', CTRL)
    check('Ctrl+C copies its cells and nothing else', [await r.ev('__copied'), (await r.ev('__chosen()'))['status']],
          [['1.5\t1.75\n2.75\t3\n4\t4.25\n'], 'Copied 6 values.'])
    await r.page.click('#info .rb-values-copy')
    check('  and so does Copy', (await r.ev('__copied'))[-1], '1.5\t1.75\n2.75\t3\n4\t4.25\n')
    await r.page.click('td[data-row="5"][data-col="0"]', modifiers=SHIFT)
    check('a press with Shift takes the block on to there', await r.says('Shift', 'Rows 2–6, columns a–b'), 'Rows 2–6, columns a–b: 10 values, sum 38.75, mean 3.875, min 1.25, max 6.5')
    await r.page.click('td[data-row="4"][data-col="4"]')
    got = await r.ev('__chosen()')
    check('a press takes one cell, and says it with its row and column', [got['at'], got['within'], got['says']], [['4,4'], 0, 'Row 5, column e: 6'])
    await r.ev('__copied.length = 0')
    await r.page.key('c', CTRL)
    await r.page.click('#info .rb-values-copy')
    got = await r.ev('__copied')
    check('  Ctrl+C copies it alone, and Copy the whole table with its names', [got[0], got[1].split('\n')[0], got[1].count('\n')], ['6', 'a\tb\tc\td\te', 21])
    await r.page.click('td[data-row="4"][data-col="4"]')
    await r.ev("(() => { __copied.length = 0; getSelection().selectAllChildren(document.querySelector('#info .rb-path-section .info-content')); })()")
    await r.page.key('c', CTRL)
    check('  words marked elsewhere on the page are the browser\'s to copy', await r.ev('[__copied.length, String(getSelection()).trim()]'), [0, '/mat'])
    await r.ev('getSelection().removeAllRanges()')
    await r.go('/series')
    await r.page.drag('td[data-row="1"][data-col="0"]', 'td[data-row="3"][data-col="0"]')
    await r.says('some of a series', 'Rows 2–4')
    await r.page.key('c', CTRL)
    check('  some of a series over time are copied without the times', await r.ev('__copied'), ['1\n4\n9\n'])
    await r.go('/mat')

    print('\ncolumns and rows')
    await r.page.click('#info .rb-values thead th[data-col="2"]')
    check('a press on a column\'s name takes the column', await r.says('a column', 'Column c'),
          f'Column c: 20 values, sum {mat[:, 2].sum():g}, mean {mat[:, 2].mean():g}, min {mat[:, 2].min():g}, max {mat[:, 2].max():g}')
    await r.page.drag('#info .rb-values thead th[data-col="3"]', '#info .rb-values thead th[data-col="4"]')
    check('  drawn on, the columns next to it', (await r.says('two columns', 'Columns d–e'))[:27], 'Columns d–e: 40 values, sum')
    await r.page.click('#info .rb-values tbody tr[data-row="2"] > th')
    check('a press on a row\'s number takes the row', await r.says('a row', 'Row 3'), 'Row 3: 5 values, sum 15, mean 3, min 2.5, max 3.5')
    await r.page.click('#info .rb-values tbody tr[data-row="4"] > th', modifiers=SHIFT)
    check('  and with Shift those to there', (await r.says('rows', 'Rows 3–5'))[:20], 'Rows 3–5: 15 values,')
    await r.page.click('#info .rb-values-corner')
    check('the corner takes all of it', (await r.says('all', 'All of it'))[:22], 'All of it: 100 values,')

    print('\ndrawn past an edge')
    await r.ev("document.querySelector('.rb-values-box').scrollTop = 0")
    await r.still()
    x, y = await r.page.at('td[data-row="1"][data-col="1"]')
    bottom = await r.ev("document.querySelector('.rb-values-box').getBoundingClientRect().bottom")
    await r.page.send('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y)
    await r.page.send('Input.dispatchMouseEvent', type='mousePressed', x=x, y=y, button='left', clickCount=1)
    await r.page.send('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=bottom + 30, button='left', buttons=1)
    await r.page.until("/^Rows 2–20/.test(__chosen().says) && __rows().first >= 7", 'the table scrolled on under the mouse')
    check('the table goes on under the mouse, to its last row', await r.ev('__shown(__cell(19, 1))'))
    await r.page.send('Input.dispatchMouseEvent', type='mouseReleased', x=x, y=bottom + 30, button='left', clickCount=1)
    await r.page.send('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y)
    await r.still()
    check('  and let go, the block stays as it is', (await r.ev('__chosen()'))['says'][:22], 'Rows 2–20, column b: 1')

    print('\na table with texts in it')
    await r.go('/table')
    await r.page.click('#info .rb-values thead th[data-col="1"]')
    check('its column of numbers is added up', await r.says('x', 'Column x'), 'Column x: 6 values, sum 5, mean 0.833333, min 0, max 1.66667')
    await r.page.click('#info .rb-values thead th[data-col="2"]')
    check('  one of texts is counted', await r.says('name', 'Column name'), 'Column name: 6 values')
    await r.page.click('#info .rb-values tbody tr[data-row="3"] > th')
    check('  and a row of both says how many are numbers', await r.says('both', 'Row 4'), 'Row 4: 3 values, 2 of them numbers, sum 4, mean 2, min 1, max 3')


async def of_keys(r):
    print('\nwith the keys')
    await r.go('/mat')
    await r.ev("__values().querySelector('table').focus()")
    say = lambda: r.ev("(({ says, at }) => [says.split(':')[0], at])(__chosen())")
    await r.page.key('ArrowDown')
    check('the first arrow finds the first cell', await say(), ['Row 1, column a', ['0,0']])
    await r.page.key('ArrowDown')
    await r.page.key('ArrowRight')
    check('  the next go from there', await say(), ['Row 2, column b', ['1,1']])
    await r.page.key('ArrowRight', SHIFT)
    await r.page.key('ArrowDown', SHIFT)
    check('with Shift they take a block', await say(), ['Rows 2–3, columns b–c', ['1,1']])
    check('  which a screen reader is told', await r.ev("""(() => { const t = __values().querySelector('table'), a = document.getElementById(t.getAttribute('aria-activedescendant'));
        return [t.getAttribute('role'), t.getAttribute('aria-label'), t.getAttribute('aria-rowcount'), t.getAttribute('aria-colcount'), a.dataset.row, a.dataset.col, a.parentElement.getAttribute('aria-rowindex'),
                t.querySelectorAll('[aria-selected="true"]').length]; })()"""), ['grid', 'The values of mat', '21', '6', '1', '1', '3', 4])
    await r.page.key('Escape')
    check('Escape lets go of the block, and not of its cell', await say(), ['Row 2, column b', ['1,1']])
    await r.page.key('End')
    check('End goes to the row\'s last', (await say())[0], 'Row 2, column e')
    await r.page.key('Home')
    check('  Home to its first', (await say())[0], 'Row 2, column a')
    await r.page.key('PageDown')
    await r.still()
    got = await r.ev('__rows()')
    check('Page Down goes on as many rows as are in view, and there', [(await say())[0], got['first'] + got['n'] > 13], ['Row 14, column a', True])
    await r.page.key('End', CTRL)
    await r.still()
    check('with Ctrl to the last cell of all', [(await say())[0], await r.ev('__shown(__cell(19, 4))')], ['Row 20, column e', True])
    await r.page.key('ArrowUp', CTRL)
    await r.still()
    check('  and an arrow to the end of its column', [(await say())[0], (await r.ev('__rows()'))['first']], ['Row 1, column e', 0])
    await r.page.key('a', CTRL)
    check('Ctrl+A takes all', (await say())[0], 'All of it')
    await r.page.key('ArrowDown')
    await r.page.key(' ', SHIFT)
    check('Shift and the space bar take the row', (await say())[0], 'Row 2')
    await r.page.key('Tab')
    check('Tab goes on, out of the table', await r.ev("document.activeElement !== __values().querySelector('table')"))

    print('\nmore columns than are drawn')
    await r.go('/wide')
    await r.page.click('td[data-row="1"][data-col="49"]')
    await r.page.key('ArrowRight')
    await r.still()
    got = await r.ev("[__chosen().at, __text(document.querySelector('.rb-values-pager > span')), __cell(1, 50).getAttribute('aria-colindex')]")
    check('an arrow goes on to the next of them', got, [['1,50'], 'Columns 51–100 of 120', '52'])
    beside = '''(() => { const b = document.querySelector('.rb-values-box').getBoundingClientRect(), n = __values().querySelector('.rb-values-corner').getBoundingClientRect();
        const c = __cell(...__chosen().at[0].split(',').map(Number)).getBoundingClientRect(); return [c.left >= n.right - 1, c.right <= b.right + 1]; })()'''
    for _ in range(30):
        await r.page.key('ArrowRight')
    await r.still()
    right = await r.ev(beside)
    for _ in range(27):
        await r.page.key('ArrowLeft')
    await r.still()
    check('  what the arrows come to is in view, and not under the rows\' numbers', [right, await r.ev(beside), (await r.ev('__chosen()'))['at']], [[True, True], [True, True], ['1,53']])
    await r.page.key('Home')
    await r.still()
    check('  and Home back', await r.ev("[__chosen().at, __text(document.querySelector('.rb-values-pager > span'))]"), [['1,0'], 'Columns 1–50 of 120'])
    field = '.rb-values-goto label:nth-child(2) input'
    await r.page.click(field)
    await r.page.type('118')
    await r.still()
    check('a column is gone to by its number', await r.ev("[__chosen().says, __text(document.querySelector('.rb-values-pager > span'))]"), ['Row 2, column 118: 237', 'Columns 101–120 of 120'])
    check('  whatever is wider than the box is scrolled to', await r.ev("(() => { const b = document.querySelector('.rb-values-box').getBoundingClientRect(), c = __cell(1, 117).getBoundingClientRect(); return c.left >= b.left && c.right <= b.right; })()"))
    await r.page.key('Enter')
    check('  Enter puts the keyboard there', await r.ev("document.activeElement === __values().querySelector('table')"))
    await r.page.click(field)
    await r.page.type('7')
    await r.still()
    check('  gone into again, the field takes a new number in place of the one before', await r.ev(f"[document.querySelector('{field}').value, __chosen().says]"), ['7', 'Row 2, column 7: 126'])


async def of_rows(r):
    print('\nthree million rows')
    await r.go('/long')
    got = await r.ev('__rows()')
    # (Firefox measures that many pixels to the nearest two)
    check('the table is as high as a browser can draw, and no higher', [abs(got['high'] - 8000024) <= 2, got['first'], got['values']], [True, 0, ['0', '1']])
    check('  with nothing said to be missing', await r.ev("__text(document.querySelector('.rb-values-note'))"), '')
    await r.page.click('.rb-values-goto input')
    await r.page.type('2345678')
    await r.still()
    got = await r.ev('__rows()')
    check('a row is gone to by its number', [await r.ev('__chosen().says'), got['first'] < 2345677 < got['first'] + got['n']], ['Row 2,345,678: 2345677', True])
    check('  the rows in view begin under the names, without a gap', [got['gap'], got['values'], got['n']], [0, [str(got['first']), str(got['first'] + 1)], 13])
    await r.page.send('Input.dispatchMouseEvent', type='mouseWheel', x=(await r.page.at('.rb-values-box'))[0], y=(await r.page.at('.rb-values-box'))[1], deltaX=0, deltaY=48)
    await r.page.until(f"__rows().first === {got['first'] + 2}", 'the wheel turned')
    check('the wheel goes a row at a time all the same', (await r.ev('__rows()'))['values'][0], str(got['first'] + 2))
    await r.ev("document.querySelector('.rb-values-box').scrollTop = 4000000")
    await r.page.until('Math.abs(__rows().first - 1500000) < 2000', 'the scroll bar half way')
    got = await r.ev('__rows()')
    check('the scroll bar goes over them all: half way is the middle', [got['values'][0], got['gap']], [str(got['first']), 0])
    await r.ev("__values().querySelector('table').focus()")
    await r.page.key('End', CTRL)
    await r.still()
    got = await r.ev('__rows()')
    check('the last row is there to see', [await r.ev('__chosen().says'), got['first'] + got['n'], got['gap']], ['Row 3,000,000: 2999999', 3000000, 0])
    await r.page.key('ArrowUp')
    await r.still()
    check('  and the one before it', (await r.ev('__chosen()'))['says'], 'Row 2,999,999: 2999998')
    await r.page.click('#info .rb-values thead th[data-col="0"]')
    await r.page.until("/sum/.test(__chosen().says)", 'added up')
    check('all of them are added up', (await r.ev('__chosen()'))['says'], 'Column Value: 3,000,000 values, sum 4499998500000, mean 1.5e+6, min 0, max 2999999'.replace('Column Value', 'All of it'))
    await r.go('/mat')
    check('of a table with few rows the page asks for no row', await r.ev("__shown(document.querySelector('.rb-values-goto'))"), True)
    await r.go('/table')
    check('  where all are in view', await r.ev("__shown(document.querySelector('.rb-values-goto'))"), False)


def numpy_says(v):
    """What NumPy makes of some numbers, as the page has it."""
    v = np.asarray(v, 'f8').ravel()
    f = v[np.isfinite(v)]
    p = np.percentile(f, [5, 25, 50, 75, 95])
    size = np.abs(f).max() or 1
    return {'Values': f'{v.size:,}', '5th percentile': six(p[0]), '25th percentile': six(p[1]), 'Median': six(p[2]), '75th percentile': six(p[3]), '95th percentile': six(p[4]),
            'Mean': six((f / size).mean() * size), 'Standard deviation (n − 1)': six((f / size).std(ddof=1) * size)}


async def of_statistics(r, folder):
    with h5py.File(folder + '/cells.h5') as f:
        of = {name: f[name][()] for name in ('rough', 'odd', 'great', 'tiny', 'same', 'whole', 'many')}
    number = lambda text: float(text[0] if isinstance(text, list) else text)

    def compare(what, got, column, numbers):
        """Each statistic of a column against NumPy's, to the digits shown."""
        want = numpy_says(numbers)
        far = {k: (got[k][column], v) for k, v in want.items() if k != 'Values' and abs(number(got[k][column]) - float(v)) > 6e-6 * abs(float(v))}
        check(f'{what}: as NumPy has them', [far, got['Values'][column]], [{}, want['Values']])

    print('\nthe statistics')
    await r.go('/rough')
    rough = of['rough']
    check('they are a fold, closed', await r.ev("[document.querySelector('.rb-values-stats').open, __shown(document.querySelector('.rb-stats-table'))]"), [False, False])
    await r.page.click('.rb-values-stats > summary')
    got = await r.statistics('All', '(:, :, 1)')
    compare('of all the values of an array', got, 0, rough)
    compare('  and of the matrix that is shown', got, 1, rough[:, :, 0])
    check('  the geometric mean, where all are above 0', number(got['Geometric mean'][0]), float(six(np.exp(np.log(rough).mean()))))
    low, high = (np.unravel_index(at, rough.shape) for at in (rough.argmin(), rough.argmax()))
    check('  the least and the greatest, and where they are', [[float(got[k][0][0]), got[k][0][1]] for k in ('Minimum', 'Maximum')],
          [[float(six(rough.min())), str(tuple(int(i) + 1 for i in low))], [float(six(rough.max())), str(tuple(int(i) + 1 for i in high))]])
    await r.page.click("[...document.querySelectorAll('.rb-stats-go')].slice(-2)[0]")
    await r.page.until(f"__chosen().at[0] === '{high[0]},{high[1]}'", 'the greatest chosen')
    check('a press there goes to it: in the table', (await r.ev('__chosen()'))['says'], f'Row {high[0] + 1}, column {high[1] + 1}: {float(rough.max())!r}')
    check('  and in the chart', await r.ev("[document.querySelector('#histView input').value, document.querySelector('#info .rb-values-view input').value]"), [str(high[2] + 1)] * 2)
    got = await r.statistics('All', f'(:, :, {high[2] + 1})')
    compare('  and what is shown there is what they are of', got, 1, rough[:, :, high[2]])
    await r.page.drag('td[data-row="1"][data-col="2"]', 'td[data-row="4"][data-col="5"]')
    got = await r.statistics('All', f'(:, :, {high[2] + 1})', 'Chosen')
    compare('of what is chosen in the table', got, 2, rough[1:5, 2:6, high[2]])
    await r.ev('__copied.length = 0')
    await r.page.click('.rb-stats-foot button')
    lines = (await r.ev('__copied'))[0].split('\n')
    check('copied, with every digit', [lines[0], float(lines[2].split('\t')[1]) == rough.min(), len(lines[2].split('\t'))], [f'\tAll\t(:, :, {high[2] + 1})\tChosen', True, 4])

    print('\nof numbers of every kind')
    await r.go('/odd')
    got = await r.statistics('All')
    check('they stay open for the next dataset', isinstance(got, dict))
    compare('NaN and the infinite are left out', got, 0, of['odd'])
    check('  and counted', [got['Not a number'], got['Infinite'], 'Geometric mean' in got], [['2'], ['1'], False])
    for name, what in (('great', 'numbers whose sum and squares are past what a number holds'), ('tiny', 'numbers whose squares are lost'), ('whole', 'whole numbers of 64 bits'), ('many', 'a million and a half, in no order')):
        await r.go('/' + name)
        await r.page.until(f"(__stats().Values || [])[0] === '{of[name].size:,}'", 'worked out')
        compare(what, await r.ev('__stats()'), 0, of[name])
    await r.go('/same')
    await r.page.until("(__stats().Values || [])[0] === '40'", 'worked out')
    got = await r.ev('__stats()')
    check('numbers all the same do not spread', [got['Standard deviation (n − 1)'], got['Median'], got['Geometric mean']], [['0'], ['7.25'], ['7.25']])
    check('  and the first is the least and the greatest', [got['Minimum'], got['Maximum']], [[['7.25', 'row 1']]] * 2)
    await r.go('/cancel')
    await r.page.until("(__stats().Values || [])[0] === '6'", 'worked out')
    got = await r.ev('__stats()')
    check('numbers that take each other out leave the small ones in the sum', [got['Sum'], got['Mean']], [['3'], ['0.5']])
    await r.go('/table')
    check('of a table of members none are worked out before a column is chosen', await r.ev('__stats()'), 'Choose a column by its name, or some of the values, to see their statistics.')
    await r.page.click('#info .rb-values thead th[data-col="1"]')
    got = await r.statistics('Chosen')
    check('  and then those of the column', [got['Maximum'], got['Median']], [[['1.66667', 'row 6, column x']], ['0.833333']])
    await r.page.click('.rb-values-stats > summary')
    await r.go('/odd')
    check('closed, they stay closed', await r.ev("document.querySelector('.rb-values-stats').open"), False)


async def of_digits(r):
    print('\nnumbers of 32 bits and of 16')
    await r.go('/small')
    says = []
    for i in range(6):
        await r.page.click(f'td[data-row="{i}"]')
        says.append((await r.ev('__chosen()'))['says'])
    check('a number has the digits it was written with', says, [f'Row {i + 1} (depth {(i + 1) / 10:g}): {v}' for i, v in enumerate(('0.1', '0.33333334', '1e-10', '3.4e+38', '-0.7', '16777216'))])
    await r.ev('__copied.length = 0')
    await r.page.click('#info .rb-values-copy')
    check('  so has the table copied', (await r.ev('__copied'))[0].split('\n')[:3], ['depth\tValue', '0.1\t0.1', '0.2\t0.33333334'])
    await r.page.click('#info .rb-values-tools .info-btn-csv:not(.rb-values-copy)')
    await r.page.until('__saved.length === 1', 'saved')
    lines = list(csv.reader(io.StringIO(await r.ev('__saved.pop().text()'))))
    check('  and the CSV file', lines[:3], [['depth', 'Value'], ['0.1', '0.1'], ['0.2', '0.33333334']])
    await r.ev('downloadChartData()')
    await r.page.until('__saved.length === 1', 'saved')
    lines = list(csv.reader(io.StringIO(await r.ev('__saved.pop().text()'))))
    check('  and the chart\'s', [line[-1] for line in lines[1:4]], ['0.1', '0.33333334', '1e-10'])
    charted = '__saved.pop().text()'
    await r.go('/grains')
    await r.ev("(() => { const b = document.getElementById('histLogScale'); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await r.page.until("__drawn() && currentChartData.traces[0].type === 'histogram' && currentChartData.traces[0].x[0] < 0", 'a histogram of logarithms')
    await r.ev('downloadChartData()')
    lines = list(csv.reader(io.StringIO(await r.ev(charted))))
    check('  a histogram\'s on a log axis: the numbers, not their logarithms', [line[1] for line in lines[1:4]], ['0.1', '0.2', '0.3'])
    await r.ev("(() => { const b = document.getElementById('histLogScale'); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await r.go('/plate')
    await r.page.until("__drawn() && currentChartData.traces[0].type === 'heatmap'", 'a heatmap')
    await r.ev('downloadChartData()')
    lines = list(csv.reader(io.StringIO(await r.ev(charted))))
    check('  a heatmap\'s', lines[2], ['1', '0.1', '0.2', '0.3'])
    await r.go('/flow')
    await r.page.until("__drawn() && currentChartData.traces.some(t => t._path === '/flow')", 'the line over time')
    await r.ev('downloadChartData()')
    lines = list(csv.reader(io.StringIO(await r.ev(charted))))
    check('  a line\'s over time', [line[1:] for line in lines[1:4]], [['0', '0.1'], ['10', '0.2'], ['20', '0.3']])
    await r.ev("(() => { const b = document.getElementById('yPrefixSelect') || document.querySelector('[data-on-change-args*=\"y\"][id*=refix]'); b.value = 'm'; return changeAxisPrefix('y').then(() => true); })()")
    await r.ev('downloadChartDataAsExcel().then(() => true)')
    await r.page.until('__saved.length === 1', 'the workbook')
    import base64
    import openpyxl
    book = openpyxl.load_workbook(io.BytesIO(base64.b64decode(await r.ev("__saved.pop().arrayBuffer().then(b => btoa([...new Uint8Array(b)].map(c => String.fromCharCode(c)).join('')))"))))
    cells = [cell.value for row in book.worksheets[1].iter_rows() for cell in row]
    check('  and in Excel, in the axis\'s unit', [v in cells for v in (100, 200, 300, 1100)], [True] * 4)
    await r.ev("(() => { const b = document.getElementById('yPrefixSelect'); b.value = ''; return changeAxisPrefix('y').then(() => true); })()")
    await r.go('/half')
    await r.page.click('td[data-row="0"]')
    check('of 16 bits too', (await r.ev('__chosen()'))['says'], 'Row 1: 0.1')
    await r.go('/one')
    check('and of a single value', await r.ev("[...document.querySelectorAll('#info .info-section')].filter(s => s.querySelector('.info-label').textContent === 'Value').map(s => s.querySelector('.info-content').textContent)"), ['0.1'])


async def of_facts(browser, folder):
    print('\nhow a dataset is stored')
    got = {}
    for lazy in (False, True):
        page = await browser.page('/rb.html', before=WITHIN + (LAZY if lazy else ''))
        r = Reader(page)
        await r.open(folder + '/cells.h5')
        how = 'lazily' if lazy else 'in memory'
        check(f'the file is open {how}', await r.ev('!!lazyStateOf(loadedFiles[fileOrder[0]])'), lazy)
        said = []
        for path in ('/gz', '/grows', '/mat', '/words', '/one', '/packed', '/depth'):
            await r.go(path)
            said.append([path, await r.ev('__facts()'), await r.ev("__text(document.querySelector('#info .rb-packed'))"), await r.ev("""[...document.querySelectorAll('#info .attrs-row')].filter(__shown).map(row => [...row.cells].map(c => c.textContent))"""),
                         await r.ev("__text(document.querySelector('.rb-attrs-hidden > summary'))")])
        got[lazy] = said
        if lazy:
            continue
        by = {path: rest for path, *rest in said}
        check('in chunks, compressed, and with room to grow', by['/gz'][0], {'Type': 'Dataset', 'Data Type': 'Float (32-bit)', 'Shape': '300 × 40', 'Size': '47 kB', 'Stored': 'chunks of 100 × 40, shuffled, gzip level 4, with checksums, can grow along dimension 1'})
        check('  of one dimension there is but one to grow along', by['/grows'][0]['Stored'], 'chunks of 10, can grow')
        check('one after another there is nothing to say of', [by['/mat'][0].get('Stored'), by['/mat'][0]['Size']], [None, '800 B'])
        check('  nor is the size of texts of any length', by['/words'][0], {'Type': 'Dataset', 'Data Type': 'String (of any length)', 'Shape': '2'})
        check('  nor of one value', 'Size' in by['/one'][0], False)
        check('packed numbers are said to be', by['/packed'][1], 'Each number is what is stored × 0.5 − 2. Where −9 or −8 is stored there is no value, which is NaN here.')
        check('  and what they are along', by['/packed'][0]['Along'], 'depth')
        check('  the attributes are those that say something of the values', [row[0] for row in by['/packed'][2]], ['_FillValue', 'add_offset', 'many', 'missing_value', 'scale_factor', 'unit'])
        check('  the others are in a fold', by['/packed'][3], '2 hidden attributes')
        check('a scale says that it is one', by['/depth'][0]['Type'], 'Dataset, a scale')
        await r.go('/packed')
        await r.page.click('.rb-attrs-hidden > summary')
        check('the fold has them', await r.ev("[...document.querySelectorAll('.rb-attrs-hidden .attrs-row')].filter(__shown).map(row => [...row.cells].map(c => c.textContent))"), [['DIMENSION_LIST', '[[a reference]]'], ['_kept', 'by a program']])
        check('a long list of numbers begins with ten', await r.ev("[...document.querySelectorAll('.attrs-row')].find(row => row.cells[0].textContent === 'many').cells[1].textContent"), '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, …] Show all 25')
        await r.page.click('.rb-attrs-more')
        check('  and the rest are a press away', (await r.ev("[...document.querySelectorAll('.attrs-row')].find(row => row.cells[0].textContent === 'many').cells[1].textContent"))[-8:], ' 23, 24]')
        await r.page.click('#info .rb-facts .rb-contents-go')
        await r.page.until("__text(document.querySelector('#info .rb-path-section .info-content')) === '/depth'", 'the scale')
        check('a press on what a dataset is along goes there', True)
        check('nothing on the console', page.logs, [])
        await page.close()
    check('a file read a piece at a time says the same', got[True], got[False])


# Every file is read a piece at a time (rb-lazy.js) with this
LAZY = "try { localStorage.setItem('kvot-rb-lazy', 'always'); } catch (e) { /* none */ }"


def large(path, damage=False):
    """A matrix of 9000 × 8000 and an array, most of it never written: small in the file, too large to be read whole."""
    with h5py.File(path, 'w') as f:
        d = f.create_dataset('large', shape=(9000, 8000), dtype='f8', chunks=(500, 400), fillvalue=0, compression='gzip')
        d[0:500, 0:400] = np.add.outer(np.arange(500) * 1000, np.arange(400))
        d[8500:9000, 7600:8000] = np.add.outer(np.arange(500) * 1000, np.arange(400)) + 5e6
        where = d.id.get_chunk_info(1)
        # (one with named dimensions, so that it can be turned; its last tiles are narrower than the others)
        plan = f.create_dataset('plan', shape=(2100, 40070), dtype='f8', chunks=(300, 5), fillvalue=0, compression='gzip')
        plan[1800:2100, 40060:40070] = np.add.outer(np.arange(300) * 1000, np.arange(10))
        plan.dims[0].label, plan.dims[1].label = 'north', 'east'
    if damage:
        with open(path, 'r+b') as f:
            f.seek(where.byte_offset + where.size // 2)
            f.write(b'\x00' * (where.size // 3))


async def of_parts(browser, folder):
    large(folder + '/large.h5')
    large(folder + '/broken.h5', damage=True)
    for lazy in (False, True):
        print(f'\na matrix too large to be read whole ({"lazily" if lazy else "in memory"})')
        page = await browser.page('/rb.html', before=WITHIN + (LAZY if lazy else ''))
        r = Reader(page)
        await r.open(folder + '/large.h5')
        await r.go('/large')
        read = "__cell(0, 1) && __text(__cell(0, 1)) === '1'"
        await page.until(read, 'its first values')
        check('its first rows and columns are there', await r.ev("[__text(__cell(2, 3)), __text(document.querySelector('.rb-values-note'))]"), ['2003', 'The dataset is 549 MB large, and is read a part at a time.'])
        parts = await r.ev("[...(_parts.get(loadedFiles[fileOrder[0]]) || new Map()).keys()].map(k => JSON.parse(k)[1]).filter(a => a.every(b => b[2] === 1))")
        check('  read with those round them, and no more', parts, [[[0, 1000, 1], [0, 200, 1]]])
        await page.click('.rb-values-goto input')
        await page.type('9000')
        await page.until("__chosen().at[0] === '8999,0'", 'the last row')
        await page.click('.rb-values-goto label:nth-child(2) input')
        await page.type('8000')
        await page.until("/: 5499399$/.test(__chosen().says)", 'its last value')
        check('its last value is gone to', (await r.ev('__chosen()'))['says'], 'Row 9,000, column 8000: 5499399')
        await page.click('td[data-row="8998"][data-col="7998"]', modifiers=SHIFT)
        await page.until("/sum/.test(__chosen().says)", 'added up')
        check('a block is added up', (await r.ev('__chosen()'))['says'], f'Rows 8,999–9,000, columns 7999–8000: 4 values, sum {4 * 5499399 - 2 - 2000}, mean 5.4989e+6, min 5498398, max 5499399')
        await r.ev('__copied.length = 0')
        await page.key('c', CTRL)
        await page.until('__copied.length === 1', 'copied')
        check('  and copied', await r.ev('__copied[0]'), '5498398\t5498399\n5499398\t5499399\n')
        await page.click('#info .rb-values thead th[data-col="7999"]')
        await r.still()
        check('one of more parts than are held is counted, and not read', (await r.ev('__chosen()'))['says'], 'Column 8000: 9,000 values')
        await page.click('#info .rb-values-copy')
        await page.until("/Too many/.test(__chosen().status)", 'refused')
        check('  nor copied', (await r.ev('__chosen()'))['status'], 'Too many to copy (9,000 values): choose fewer.')
        await r.go('/plan')
        fields = "[...document.querySelectorAll('#info .rb-values-view select')]"
        cell = '(await r.ev("__chosen()"))["says"]'
        await page.until("__cell(0, 0) && __text(__cell(0, 0)) === '0'", 'the plan')
        for turned in (False, True):
            if turned:
                await r.ev(f"(() => {{ const s = {fields}[0]; s.value = '1'; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
                await page.until("__values().querySelector('table').getAttribute('aria-rowcount') === '40071'", 'turned')
                check('the table turned: what was typed of its rows and columns before is gone', await r.ev("[...document.querySelectorAll('.rb-values-goto input')].map(f => [f.value, f.max])"), [['', '40070'], ['', '2100']])
            row, col = (40069, 2097) if turned else (2097, 40069)
            await page.click('.rb-values-goto input')
            await page.type(str(row + 1))
            await page.click('.rb-values-goto label:nth-child(2) input')
            await page.type(str(col + 1))
            await page.until("/: 297009$/.test(__chosen().says)", 'a value of the last tile')
            beside = [await r.ev(f"__text(__cell({row - i}, {col - j}))") for i, j in ((1, 0), (0, 1))]
            check(f'a tile at the edge{", turned" if turned else ""}: each value in its place', beside, ['297008', '296009'] if turned else ['296009', '297008'])
        await page.close()

        print('  one part of it damaged')
        page = await browser.page('/rb.html', before=WITHIN + (LAZY if lazy else ''))
        r = Reader(page)
        await r.open(folder + '/broken.h5')
        await r.go('/large')
        await page.until(read, 'its first values')
        await page.click('.rb-values-goto input')
        await page.type('8600')
        await page.click('.rb-values-goto label:nth-child(2) input')
        await page.type('7700')
        await page.until("/cannot be read/.test(__text(document.querySelector('.rb-values-note')))", 'the damage said')
        check('it is said of that part', await r.ev("__text(document.querySelector('.rb-values-note'))"), 'This part of it cannot be read: the file is damaged there. (HDF5 says: filter returned failure during read.)')
        await page.click('#info .rb-values thead th[data-col="7699"]')
        await page.key('Home', CTRL)
        await page.until(read, 'the first values again')
        check('  and the others are there all the same', await r.ev("__text(document.querySelector('.rb-values-note'))"), 'The dataset is 549 MB large, and is read a part at a time.')
        await page.close()


async def of_touch(browser, folder):
    print('\nwith a finger')
    page = await browser.page('/rb.html', size=(390, 844), mobile=True, before=WITHIN)
    r = Reader(page)
    await r.ev("document.getElementById('fileInput').value = ''")
    await page.drop([folder + '/cells.h5'], where=(195, 500))
    await page.until("fileOrder.length === 1 && document.querySelector('#tree .tree-item.root-node') && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'the file open')
    await r.go('/mat')
    await page.tap('td[data-row="2"][data-col="1"]')
    await page.until("__chosen().at.length === 1", 'a cell chosen')
    check('a tap chooses a cell', (await r.ev('__chosen()'))['says'], 'Row 3, column b: 2.75')
    await page.tap('#info .rb-values thead th[data-col="1"]')
    check('  and a column by its name', (await r.says('a column', 'Column b'))[:20], 'Column b: 20 values,')
    x, y = await page.at('td[data-row="6"][data-col="1"]')
    before = await r.ev("document.querySelector('.rb-values-box').scrollTop")
    await page.send('Input.dispatchTouchEvent', type='touchStart', touchPoints=[{'x': x, 'y': y}])
    for n in range(1, 9):
        await page.send('Input.dispatchTouchEvent', type='touchMove', touchPoints=[{'x': x, 'y': y - 12 * n}])
    await page.send('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])
    await page.until(f"document.querySelector('.rb-values-box').scrollTop > {before} + 40", 'scrolled')
    check('drawn over with a finger the table scrolls, and what is chosen stays', (await r.ev('__chosen()'))['says'][:9], 'Column b:')
    check('the table is no wider than the phone', await r.ev("document.documentElement.scrollWidth <= innerWidth"))
    await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        folder_of(folder)
        async with Browser() as browser:
            if set(asked) & {'cells', 'keys', 'rows', 'statistics', 'digits'}:
                page = await browser.page('/rb.html', before=WITHIN)
                r = Reader(page)
                await r.open(folder + '/cells.h5')
                for part, run in (('cells', of_cells), ('keys', of_keys), ('rows', of_rows), ('digits', of_digits)):
                    if part in asked:
                        await run(r)
                if 'statistics' in asked:
                    await of_statistics(r, folder)
                check('nothing on the console', page.logs, [])
                await page.close()
            for part, run in (('facts', of_facts), ('parts', of_parts), ('touch', of_touch)):
                if part in asked:
                    await run(browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
