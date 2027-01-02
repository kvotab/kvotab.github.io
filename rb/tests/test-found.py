"""Faults found in January 2027 by reading random files with the page and with
h5py, NumPy and pandas side by side, each with the file that showed it.

    texts    texts marked as ASCII, whatever letters are in them: in datasets,
             attributes, compounds and the names of dimensions, in memory and
             read a piece at a time, in a chart and in a saved copy
    merged   files combined, or lines of several in one chart: what each file
             has its values and times in, and what only the second has

    tables   columns of text: a decimal comma in one column, years as names,
             many columns without names, and what is left out
    whole    whole numbers that a double would round, in JSON, tables, XML and
             an attribute; and XML that says it is in UTF-16 and is not
    chance   distributions cut off at a value, and one that cannot be drawn;
             realisations of which one has no value
    books    workbooks: infinity, more points than one has room for, and
             times in several units
    records  NumPy's arrays of records: of two dimensions written by columns,
             and with several records in each record
    numbers  numbers that h5wasm has no way to read: whole ones of an odd size,
             the highest byte first in some of a compound's, enumerations with
             it first, and arrays read twice -- in the tree, the panel, a
             chart, the comparison, the search and a saved copy
    archives the names of the files in a ZIP archive, in the letters that Windows,
             a Mac and others write them in
    kinds    HDF5 that is called .mat, types under names of their own, one number
             that stands for another, a place typed that there is none of, and
             numbers of 32 and of 64 bits compared
    packed   times, scales and a background packed with LZF, which has to be
             fetched, where the values drawn are not
    ways     how files come in: what has come of one that was packed for the
             way, and several from another page of which one is none
    reader   the reader of large files, where it could not be fetched
    axes     limits from 0 on a log axis, the unit of an integral over times in
             several units, and the label over a background

    python3 test-found.py [texts] [merged] [tables] [whole] [chance] [books]
                          [records] [numbers] [archives] [kinds] [packed] [ways]
                          [reader] [axes]

Needs h5py, NumPy and openpyxl; `packed` fetches LZF from the CDN. Start the
server and the browser as in README.md.
"""
import asyncio
import base64
import contextlib
import io
import json
import os
import sys
import tempfile
import zipfile

import h5py
import numpy as np
import openpyxl

from page import WAIT, Browser, check, report

WITHIN = r"""
window.__plain = (v) => (typeof v === 'bigint' ? String(v) : typeof v === 'number' && !Number.isFinite(v) ? String(v)
  : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, __plain) : v);
window.__idle = async () => { for (let i = 0; i < 1200 && (_updateTabsDebounceTimer || document.getElementById('tree').getAttribute('aria-busy') === 'true'); i++) await new Promise(r => setTimeout(r, 25)); };
// Files opened as they are when picked; `how`: 'always' a piece at a time, 'never' in memory
window.__open = async (files, how = 'never') => {
  localStorage.setItem('kvot-rb-lazy', how);
  await openFiles(files.map(([name, b64]) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name)));
  await __idle();
  return fileOrder.slice();
};
// A dataset's values and its attributes
window.__read = async (key, paths) => {
  const file = loadedFiles[key];
  const out = {};
  for (const path of paths) {
    if (lazyStateOf(file)) await rbPrepareLazy(lazyStateOf(file), path, false);
    const node = FileService.get(file, path);
    out[path] = [__plain(datasetValues(node)), Object.fromEntries(Object.entries(getAllAttrs(node)).map(([k, v]) => [k, __plain(v)]))];
  }
  return out;
};
window.__select = async (path, fileKey) => {
  await goToTreeItem(path, fileKey);
  for (let i = 0; i < 400; i++) {
    if (document.querySelector('#info .info-section') && !document.querySelector('#info .loading') && !document.querySelector('.plotly-loading[style*="flex"]')) break;
    await new Promise(r => setTimeout(r, 25));
  }
};
// What is saved, in place of a download
window.__saved = [];
window.__catch = () => { saveFileAs = async (what, name) => {
  const bytes = new Uint8Array(await (what instanceof Blob ? what : (await fetch(what))).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  __saved.push([name, btoa(text)]);
}; };
"""


def b64(data):
    return base64.b64encode(data).decode()


async def opened(page, files, how='never'):
    """Files open in the page, {name: bytes}, those before them closed."""
    await page.ev("(async () => { forgetClosed(); for (const k of fileOrder.slice()) await removeFile(k); await updateTabs(true); await __idle(); })()")
    got = await page.ev(f'__open({json.dumps([[name, b64(data)] for name, data in files.items()])}, {json.dumps(how)})')
    check(f"open{' a piece at a time' if how == 'always' else ''}: {', '.join(files)}", got, list(files))


async def saved(page):
    """What was saved last: its name, and its bytes."""
    await page.until('__saved.length', 'something saved')
    name, data = await page.ev('__saved.pop()')
    return name, base64.b64decode(data)


def hdf5(write):
    """A file's bytes, written by `write(f)`."""
    held = io.BytesIO()
    with h5py.File(held, 'w') as f:
        write(f)
    return held.getvalue()


# ── texts ────────────────────────────────────────────────────────────────

def marked(f):
    """Texts as most programs write them: marked as ASCII, whatever letters are in them."""
    ascii_ = h5py.string_dtype('ascii')
    utf8 = ['µg/m³'.encode(), 'Gävle'.encode(), b'plain']
    time = f.create_dataset('time', data=np.arange(3.0))
    time.attrs['unit'] = 'years'
    fixed = f.create_dataset('fixed', data=np.array(utf8, 'S12'))
    fixed.attrs.create('unit', np.bytes_('µg/m³'.encode()))
    fixed.attrs.create('places', np.array(['Å'.encode(), 'Ö'.encode(), b'x'], 'S4'))
    fixed.attrs.create('any', 'Gävle'.encode(), dtype=ascii_)
    any_ = f.create_dataset('any', (3,), dtype=ascii_)
    any_[...] = np.array(utf8, dtype=object)
    f.create_dataset('one', data=np.bytes_('Gävle'.encode()))
    # Latin-1, and the letters that Windows has where Latin-1 has none
    f.create_dataset('latin', data=np.array(['Gävle'.encode('latin-1'), 'Umeå'.encode('latin-1'), '5–95 %'.encode('cp1252')], 'S8'))
    latin = f.create_dataset('latin_any', (3,), dtype=ascii_)
    latin[...] = np.array(['Gävle'.encode('latin-1'), 'Umeå'.encode('latin-1'), '5–95 %'.encode('cp1252')], dtype=object)
    f.create_dataset('cut', data=np.array(['Södertälje'.encode()[:8], b'Umea'], 'S8'))     # the ä is cut off half way
    f.create_dataset('table', data=np.array([('Gävle'.encode(), 1.5, ['å'.encode(), b'b'])], dtype=[('name', 'S8'), ('x', '<f8'), ('two', 'S3', (2,))]))
    # Fortran's are filled up with spaces
    padded = h5py.h5t.C_S1.copy()
    padded.set_size(8)
    padded.set_strpad(h5py.h5t.STR_SPACEPAD)
    d = h5py.h5d.create(f.id, b'padded', padded, h5py.h5s.create_simple((2,)))
    d.write(h5py.h5s.ALL, h5py.h5s.ALL, np.array(['Gävle'.encode().ljust(8), b' a      '], 'S8'), padded)
    # Marked as UTF-8 they are what they are, one that looks like the fault among them
    f.create_dataset('utf8', data=['Ã¤', 'π – ä', 'Gävle  '], dtype=h5py.string_dtype())
    # What the values of one are along, and the unit of its chart
    height = f.create_dataset('höjd', data=[1.0, 2.0])
    height.make_scale('höjd')
    air = f.create_dataset('air', data=np.arange(6.0).reshape(3, 2))
    air.dims[0].label = 'år'
    air.dims[1].attach_scale(height)
    dose = f.create_dataset('dose', data=[1.0, 2.0, 4.0])
    dose.attrs.create('unit', np.bytes_('µSv/år'.encode()))
    dose.attrs.create('time_dependent', np.bytes_(b'TRUE'))


MARKED = {
    '/fixed': ['µg/m³', 'Gävle', 'plain'],
    '/any': ['µg/m³', 'Gävle', 'plain'],
    '/one': 'Gävle',
    '/latin': ['Gävle', 'Umeå', '5–95 %'],
    '/latin_any': ['Gävle', 'Umeå', '5–95 %'],
    '/cut': ['Södert\ufffd', 'Umea'],
    '/table': [['Gävle', 1.5, ['å', 'b']]],
    '/padded': ['Gävle', ' a'],
    '/utf8': ['Ã¤', 'π – ä', 'Gävle  '],
}


async def of_texts(page):
    data = hdf5(marked)
    for how in ('never', 'always'):
        print('\ntexts marked as ASCII, ' + ('read a piece at a time' if how == 'always' else 'in memory'))
        await opened(page, {'marked.h5': data}, how)
        check('read that way', await page.ev("!!lazyStateOf(loadedFiles['marked.h5'])"), how == 'always')
        got = await page.ev(f"__read('marked.h5', {json.dumps(list(MARKED))})")
        for path, want in MARKED.items():
            check(path, got[path][0], want)
        check('and its attributes', got['/fixed'][1], {'unit': 'µg/m³', 'places': ['Å', 'Ö', 'x'], 'any': 'Gävle'})
        await page.ev("__select('/air', 'marked.h5')")
        check('the names of dimensions', await page.ev("scalesOf(FileService.get(loadedFiles['marked.h5'], '/air'), loadedFiles['marked.h5']).map(s => s.name)"), ['år', 'höjd'])
        await page.ev("__select('/dose', 'marked.h5')")
        await page.until("currentChartData && currentChartData.traces.length === 1", 'the chart')
        check('a chart\'s unit', await page.ev("JSON.stringify(currentChartData.layout.yaxis.title).includes('µSv/år')"))

    print('\ntexts in a saved copy')
    await opened(page, {'marked.h5': data})
    await page.ev("__catch(); rbPlanFetched({ mode: 'group', path: '/', fileKey: 'marked.h5', items: [] }).then(plan => rbSend(plan, 'save', 1000))")
    _, copy = await saved(page)
    with h5py.File(io.BytesIO(copy)) as f:
        said = lambda v: v.decode() if isinstance(v, bytes) else v  # noqa: E731
        check('the values', {p: [said(v) for v in np.ravel(f[p][()])] for p in ('/fixed', '/latin', '/utf8')}, {p: MARKED[p] for p in ('/fixed', '/latin', '/utf8')})
        check('the attributes', said(f['/fixed'].attrs['unit']), 'µg/m³')


# ── several files in one chart ───────────────────────────────────────────

def results(unit, scale, time_unit, *, only=False, strange=None):
    """A result file: a dataset and a group of nuclides against time, in units of its own.

    only     with a dataset and a group that the other file has not
    strange  the unit of its group `odd`, where that is of another quantity
    """
    def write(f):
        times = np.array([1.0, 2.0, 4.0]) * (365.25 if time_unit == 'days' else 1)
        f.create_dataset('time', data=times).attrs['unit'] = time_unit

        def series(where, name, values, its):
            d = where.create_dataset(name, data=np.array(values, float))
            d.attrs['unit'] = its
            d.attrs['time_dependent'] = 'TRUE'

        def group(name, its, k):
            g = f.create_group(name)
            g.attrs['IndexLists'] = ['Radionuclides']
            g.attrs['time_dependent'] = 'TRUE'
            g.attrs['unit'] = its
            series(g, 'Cs-137', [k * 4, k * 2, k * 1], its)
            series(g, 'I-129', [k * 1, k * 2, k * 3], its)
        series(f, 'dose', [scale * v for v in (1, 2, 4)], unit)
        group('nuc', unit, scale)
        group('odd', strange or unit, scale)
        if only:
            series(f, 'flow', [5, 6, 7], 'm/s')
            group('more', 'kg', 1)
    return hdf5(write)


CHART = r"""(() => {
  const pd = document.getElementById('plotlyChart');
  const said = (axis) => { const t = (pd.layout[axis] || {}).title; return t ? t.text ?? t : ''; };
  const shown = document.getElementById('plotlyChartContainer').classList.contains('visible');
  return shown && { x: said('xaxis'), y: said('yaxis'), lines: pd.data.map(t => t.name) };
})()"""


async def chart(page, go, path=None):
    """The chart that `go` draws: its titles and its lines' names."""
    await page.ev('(() => { window.__drawn = currentChartData; })()')
    await page.ev(f'(async () => {{ await {go}; }})()')
    await page.until('currentChartData !== __drawn && !document.querySelector(\'.plotly-loading[style*="flex"]\')', f'a chart after {go[:60]}')
    return await page.ev(CHART)


async def ratio(page, group):
    """The lines' names with Show Ratio ticked, without what they are in; None where it is not offered."""
    got = await chart(page, f"__select('{group}')")
    if await page.ev("document.getElementById('showRatioLabel').style.display === 'none'"):
        return None
    names = await page.ev("currentChartData.traces.filter(t => t.showlegend !== false).map(t => t.name)")
    return [name.split(' [')[0] for name in names] if got else []


async def facts(page):
    """The first headings of the information panel."""
    heads = await page.ev("[...document.querySelectorAll('#info .info-label')].map(e => e.textContent.trim())")
    return [h for h in heads if h in ('Path', 'Type', 'Data Type', 'Shape')]


async def of_merged(page):
    print('\none thing in different units, the files combined')
    await opened(page, {'a.h5': results('Bq', 1, 'years'), 'b.h5': results('mBq', 1000, 'days', only=True, strange='mBq/year')})
    await page.click('#treeModeContainer button[data-value="union"]')
    await page.until("isUnionMode() && findTreeItem('/dose')", 'the combined tree')
    check('a dataset: every unit in the titles, each line with its own', await chart(page, "__select('/dose')"),
          {'x': 'Time (years, days)', 'y': 'Value (Bq, mBq)',
           'lines': ['dose (a) [Bq, time in years]', 'dose (b) [mBq, time in days]']})
    check('a group, the same', await chart(page, "__select('/nuc')"),
          {'x': 'Time (years, days)', 'y': 'nuc (Bq, mBq)',
           'lines': ['Total [Bq, time in years]', 'Cs-137 [Bq, time in years]', 'I-129 [Bq, time in years]',
                     'Total (b) [mBq, time in days]', 'Cs-137 (b) [mBq, time in days]', 'I-129 (b) [mBq, time in days]']})
    await page.ev("document.getElementById('showRatio').checked = true")
    check('Show Ratio sets like against like: 4 Bq over 4000 mBq is 1', await ratio(page, '/nuc'),
          ['Total (1.00)', 'Cs-137 (1.00)', 'I-129 (1.00)'])
    check('and is not there for what has no ratio, Bq against mBq/year', await ratio(page, '/odd'), None)
    check('of a dataset the second file alone has', await chart(page, "__select('/flow')"),
          {'x': 'Time (days)', 'y': 'Value (m/s)', 'lines': ['flow (b)']})
    check('  the panel says what it is', await facts(page), ['Path', 'Type', 'Data Type', 'Shape'])
    check('of a group the second file alone has', await chart(page, "__select('/more')"),
          {'x': 'Time (days)', 'y': 'more (kg)', 'lines': ['Total (b)', 'Cs-137 (b)', 'I-129 (b)']})
    check('  the panel says what it is', await facts(page), ['Path', 'Type'])

    print('\nlines of both files, the files apart')
    await page.click('#treeModeContainer button[data-value="separated"]')
    await page.until("!isIntersectMode() && !isUnionMode() && findTreeItem('/dose', { fileKey: 'b.h5' })", 'the files apart')
    both = "[{ path: '/dose', fileKey: 'a.h5' }, { path: '/dose', fileKey: 'b.h5' }]"
    await page.ev("document.getElementById('showRatio').checked = false")
    check('a dataset of each', await chart(page, f"EventBus.emit('selection:changed', {{ mode: 'multi', items: {both} }})"),
          {'x': 'Time (years, days)', 'y': 'Value (Bq, mBq)',
           'lines': ['dose (a) [Bq, time in years]', 'dose (b) [mBq, time in days]']})
    check('  the label at the pointer too', await page.ev("currentChartData.traces[1].hovertemplate.split('<br>')[0]"), '<b>dose (b) [mBq, time in days]</b>')
    prefix = "(async (axis, prefix) => { setAxisPrefix(axis, prefix); await changeAxisPrefix(axis); })"
    label = "document.getElementById('plotlyChart').data[1].hovertemplate.split('<br>')[0]"
    await page.ev(prefix + "('y', 'k')")
    kilo = {'x': 'Time (years, days)', 'y': 'Value (kBq, Bq)', 'lines': ['dose (a) [kBq, time in years]', 'dose (b) [Bq, time in days]']}
    check('the axis given a prefix, each name has its unit with it', await page.ev(CHART), kilo)
    check('  the label at the pointer too', await page.ev(label), '<b>dose (b) [Bq, time in days]</b>')
    await page.ev('__catch(); downloadChartData()')
    _, csv = await saved(page)
    rows = [row.rsplit(',', 2) for row in csv.decode().split('\n')[1:-1]]
    check('  a CSV has the numbers of the files, and so their units', list(dict.fromkeys((name, max(float(v) for n, _, v in rows if n == name)) for name, _, _ in rows)),
          [('"dose (a) [Bq, time in years]"', 4), ('"dose (b) [mBq, time in days]"', 4000)])
    await page.ev("document.getElementById('showMax').click()")
    await page.ev(prefix + "('y', 'm')")
    check('  and with its greatest value after it', (await page.ev(CHART))['lines'], ['dose (a) [mBq, time in years] (4.00e+3)', 'dose (b) [µBq, time in days] (4.00e+6)'])
    await page.ev("document.getElementById('showMax').click()")
    await page.ev(prefix + "('y', 'k')")
    check('  drawn anew with the prefix they are the same', await chart(page, f"EventBus.emit('selection:changed', {{ mode: 'multi', items: {both} }})"), kilo)
    await page.ev(prefix + "('y', '')")
    check('  and without it as they were', [(await page.ev(CHART))['lines'], await page.ev(label)],
          [['dose (a) [Bq, time in years]', 'dose (b) [mBq, time in days]'], '<b>dose (b) [mBq, time in days]</b>'])
    check('different things in different units have them in the title alone',
          (await chart(page, "EventBus.emit('selection:changed', { mode: 'multi', items: [{ path: '/dose', fileKey: 'b.h5' }, { path: '/flow', fileKey: 'b.h5' }] })")),
          {'x': 'Time (days)', 'y': 'Value (mBq, m/s)', 'lines': ['dose', 'flow']})

    print('\none unit, written in two ways')
    await opened(page, {'a.h5': results('Bq/year', 1, 'years'), 'c.h5': results('Bq/y', 1, 'a')})
    check('the names stay as they are', await chart(page, f"EventBus.emit('selection:changed', {{ mode: 'multi', items: {both.replace('b.h5', 'c.h5')} }})"),
          {'x': 'Time (years)', 'y': 'Value (Bq/year)', 'lines': ['dose (a)', 'dose (c)']})


# ── tables in text ───────────────────────────────────────────────────────

async def table(page, label, text, want, says=(), name='t.csv'):
    """A table in text read: its columns and their values, and words of what the page says of it."""
    await opened(page, {name: text.encode()})
    paths = await page.ev(f"(async () => {{ const out = []; for (const k of loadedFiles['{name}'].keys()) out.push('/' + k); return out; }})()")
    got = await page.ev(f"__read('{name}', {json.dumps(paths)})")
    check(label, {path[1:]: values for path, (values, _) in got.items()}, want)
    said = await page.ev(f"String(attrValue(loadedFiles['{name}'].attrs.Information)).replace(/<[^>]+>/g, ' ')")
    for words in says:
        check(f'  and says: {words}', words in said or said)


async def of_tables(page):
    print('\none column of numbers with a decimal comma')
    await table(page, 'under its name', 'Dos\n4,05\n3,20\n5,10\n', {'Dos': [4.05, 3.2, 5.1]}, ['3 rows and 1 column, with a decimal comma in its numbers.'])
    await table(page, 'with its unit', 'Dos (mSv)\r\n4,5\r\n-3,25\r\n5,1\r\n', {'Dos': [4.5, -3.25, 5.1]})
    await table(page, 'without a name, a whole number among them', '4,5\n3\n5,1\n', {'column 1': [4.5, 3, 5.1]})
    await table(page, 'without a name, a digit 0 after the comma', '4,05\n3,20\n5,10\n', {'column 1': [4.05, 3.2, 5.1]})
    await table(page, 'with exponents', 'Dos\n1,5E-3\n2,7E-4\n', {'Dos': [1.5e-3, 2.7e-4]})
    await table(page, 'with three digits after each comma', 'Folk\n12,345\n1,500\n', {'Folk': [12.345, 1.5]}, ['The commas are taken to be decimal ones, 12,345 to be 12.345, and not to part thousands.'])
    await table(page, 'two columns are two columns', 'a,b\n1,2\n3,4\n', {'a': [1, 3], 'b': [2, 4]}, ['2 rows and 2 columns, with commas between them.'])
    await table(page, '  without names too', '1,2\n3,4\n5,7\n', {'matrix': [1, 2, 3, 4, 5, 7], 'column 1': [1, 3, 5], 'column 2': [2, 4, 7]})
    await table(page, '  a year and a month too, under their names', 'år,månad\n2020,01\n2020,02\n', {'år': [2020, 2020], 'månad': [1, 2]})

    print('\nyears as the names of columns')
    await table(page, 'over numbers', 'country,2000,2001,2002\nSweden,1.5,2.5,3.5\nNorway,2,3,4\n',
                {'country': ['Sweden', 'Norway'], '2000': [1.5, 2], '2001': [2.5, 3], '2002': [3.5, 4]})
    await table(page, 'after several columns of text', 'Name,Code,1960,1970\nSweden,SWE,7,8\nNorway,NOR,,4\n',
                {'Name': ['Sweden', 'Norway'], 'Code': ['SWE', 'NOR'], '1960': [7, 'NaN'], '1970': [8, 4]})
    await table(page, 'years in every row are values', 'Ada,1950,2010\nBo,1960,2020\n', {'column 1': ['Ada', 'Bo'], 'column 2': [1950, 1960], 'column 3': [2010, 2020]})
    await table(page, 'and so are other numbers', 'A,1,2,3\nB,4,5,6\n', {'column 1': ['A', 'B'], 'column 2': [1, 4], 'column 3': [2, 5], 'column 4': [3, 6]})

    print('\nwhat is left out, and what is not')
    await table(page, 'a column and a row without values', 'a,b,c,\n1,,3,\n,,,\n4,,6,\n', {'a': [1, 4], 'c': [3, 6]},
                ['1 column has no value and is left out: b.', '1 row has no value and is left out.'])
    await table(page, 'a last column that is only the end of the rows', 'a,b,\n2,1,\n1,5,\n3,4,\n', {'a': [2, 1, 3], 'b': [1, 5, 4]}, ['3 rows and 2 columns, with commas between them.'])
    rows = [[float(r)] + [r * 100.0 + c for c in range(1, 60)] for r in range(3)]
    await table(page, '60 columns without names, the first of them rising', '\n'.join(' '.join(f'{v:g}' for v in row) for row in rows) + '\n',
                {'matrix': [v for row in rows for v in row]}, name='t.txt')
    await table(page, 'Cinf and 1inf are no numbers', 'a,b\n1,Cinf\n2,1inf\n3,-inf\n', {'a': [1, 2, 3], 'b': ['Cinf', '1inf', '-inf']})
    await table(page, 'inf, and with the minus of a typesetter', 'a,b\n1,inf\n2,−inf\n3,+Inf\n', {'a': [1, 2, 3], 'b': ['Infinity', '-Infinity', 'Infinity']})


# ── whole numbers past 2^53 ──────────────────────────────────────────────

LONG = 9007199254740993             # 2^53 + 1, which a double has as 2^53


async def document(page, label, name, text, want):
    """A document read: what its datasets hold, by their paths, and the types that `want` has beside them."""
    await opened(page, {name: text.encode() if isinstance(text, str) else text})
    got = await page.ev(f"__read('{name}', {json.dumps(list(want))})")
    types = await page.ev(f"{json.dumps(list(want))}.map(p => FileService.get(loadedFiles['{name}'], p).dtype)")
    check(label, {path: (got[path][0], kind) for path, kind in zip(want, types)}, want)


async def of_whole(page):
    big = str(LONG)
    print('\nwhole numbers that a double would round')
    await document(page, 'JSON: one, a list, a matrix, and a column of a table', 'long.json',
                   '{"one": %s, "list": [1, -%s, 3], "matrix": [[1, 2], [%s, 4]], "ids": [{"id": %s, "x": 0.5}, {"id": 2, "x": 1.5}]}' % ((LONG,) * 4),
                   {'/one': (big, '<q'), '/list': (['1', f'-{big}', '3'], '<q'), '/matrix': (['1', '2', big, '4'], '<q'), '/ids/id': ([big, '2'], '<q'), '/ids/x': ([0.5, 1.5], '<d')})
    await document(page, '  of 64 bits without a sign, and of more: that one as text', 'longer.json',
                   '{"most": [18446744073709551615, 1], "more": 123456789012345678901234567891, "also": [1.5, %s], "gap": [{"id": %s}, {"id": null}]}' % (LONG, LONG),
                   {'/most': (['18446744073709551615', '1'], '<Q'), '/more': ('123456789012345678901234567891', 'S'), '/also': (['1.5', big], 'S'), '/gap/id': ([big, ''], 'S')})
    await document(page, '  numbers that a double has are doubles, however long', 'double.json', '{"a": [0.1234567890123456789, 1152921504606848000, 123456789012345680], "b": [1, 2]}',
                   {'/a': ([0.1234567890123456789, 1152921504606848000, 123456789012345680], '<d'), '/b': ([1, 2], '<d')})
    await document(page, 'a table: its numbers, and one with a gap as text', 'long.csv', f'id,x,also\n{big},0.5,{big}\n2,1.5,\n',
                   {'/id': ([big, '2'], '<q'), '/x': ([0.5, 1.5], '<d'), '/also': ([big, ''], 'S')})
    await document(page, '  nanoseconds since 1970, which the others are drawn against', 'ns.csv', 'ns,x\n1609459200123456789,1\n1609459201123456789,4\n1609459202123456789,2\n',
                   {'/ns': (['1609459200123456789', '1609459201123456789', '1609459202123456789'], '<q'), '/x': ([1, 4, 2], '<d')})
    check('  and are', await page.ev("scalesOf(FileService.get(loadedFiles['ns.csv'], '/x'), loadedFiles['ns.csv']).map(s => s.path)"), ['/ns'])
    await document(page, 'XML: one, a list and a column of a table', 'long.xml', f'<r><one>{big}</one><list>1 {big}</list><t id="{big}"/><t id="2"/></r>',
                   {'/r/one': (big, '<q'), '/r/list': (['1', big], '<q'), '/r/t/@id': ([big, '2'], '<q')})
    await opened(page, {'attr.h5': hdf5(lambda f: f.attrs.__setitem__('json', '{"id": %s, "x": [0.5, 1e3], "s": "7"}' % LONG))})
    await page.ev("__select('/', 'attr.h5')")
    check('an attribute that holds JSON', await page.ev("document.querySelector('#info .attrs-json').textContent"), '{\n  "id": %s,\n  "x": [\n    0.5,\n    1000\n  ],\n  "s": "7"\n}' % LONG)

    print('\nXML that says it is in UTF-16')
    said = '<?xml version="1.0" encoding="utf-16"?><r><town>Gävle</town></r>'
    await document(page, 'and is in UTF-8', 'not16.xml', said, {'/r/town': ('Gävle', 'S')})
    await document(page, 'and is', 'is16.xml', said.encode('utf-16'), {'/r/town': ('Gävle', 'S')})


# ── distributions and realisations ───────────────────────────────────────

CUT = {   # distributions cut off, and between what their values are then
    'unif': ({'type': 'unif', 'a': 0, 'b': 10, 'trmin': 2, 'trmax': 5}, 2, 5),
    'triang': ({'type': 'triang', 'a': 0, 'b': 10, 'm': 3, 'trmin': 2, 'trmax': 5}, 2, 5),
    'dtriang': ({'type': 'dtriang', 'a': 0, 'b': 10, 'm': 3, 'trmin': 2, 'trmax': 5}, 2, 5),
    'logt': ({'type': 'logt', 'a': 0.1, 'b': 100, 'm': 3, 'trmin': 2, 'trmax': 5}, 2, 5),
    'logdt': ({'type': 'logdtriangular', 'a': 0.1, 'b': 100, 'm': 3, 'trmin': 2, 'trmax': 5}, 2, 5),
    'emp': ({'type': 'emp', 'data': [0, 1, 4, 10], 'trmin': 2, 'trmax': 5}, 2, 5),
    'logn below 0': ({'type': 'lognormal', 'gm': 3, 'gsd': 2, 'trmin': -1, 'trmax': 5}, 0, 5),
    'norm at Infinity': ({'type': 'norm', 'mean': 3, 'std': 1, 'trmin': 2, 'trmax': float('inf')}, 2, 20),
    'norm at NaN': ({'type': 'norm', 'mean': 3, 'std': 1, 'trmin': float('nan'), 'trmax': 5}, -20, 5),
}


async def of_chance(page):
    def write(f):
        for name, (spec, _, _) in CUT.items():
            f.create_dataset(name, data=3.0).attrs['pdf'] = json.dumps(spec)
        f.create_dataset('other', data=3.0).attrs['pdf'] = json.dumps({'type': 'weibull', 'k': 2})
        f.create_dataset('broken', data=3.0).attrs['pdf'] = '{"type": "norm", "mean": }'
        f.create_dataset('report', data=3.0).attrs['pdf'] = 'report.pdf'
        # Three realisations at four times; of the second time one has no value, and of the last none
        f.attrs['n_iter'] = 3
        f.create_dataset('time', data=[1.0, 2.0, 3.0, 4.0]).attrs['unit'] = 'years'
        nan = float('nan')
        runs = np.array([[1, 2, 3], [40, nan, 60], [7, 8, 9], [nan, nan, nan]], float)
        group = f.create_group('nuc')
        group.attrs.update({'IndexLists': ['Radionuclides'], 'time_dependent': 'TRUE'})
        for where, name in ((f, 'dose'), (group, 'Cs-137'), (group, 'I-129')):
            d = where.create_dataset(name, data=np.nan_to_num(runs, nan=5.0) if name == 'I-129' else runs)
            d.attrs.update({'time_dependent': 'TRUE', 'probabilistic': 'TRUE', 'n_iter': 3})
    await opened(page, {'chance.h5': hdf5(write)})

    print('\ndistributions cut off at a value')
    for name, (_, low, high) in CUT.items():
        await page.ev(f"__select('/{name}', 'chance.h5')")
        got = await page.ev("""(() => { const d = currentPdfHistogramData; if (!d) return null; const s = Array.from(d.samples);
          const line = PDFSampler.computePdfOverlay(d.spec) || { x: [], y: [] };
          let area = 0;
          for (let i = 1; i < line.x.length; i++) area += (line.x[i] - line.x[i - 1]) * (line.y[i] + line.y[i - 1]) / 2;
          return [s.filter(Number.isFinite).length, Math.min(...s), Math.max(...s), line.x.length ? line.x[0] : null, line.x[line.x.length - 1] ?? null, area]; })()""")
        ok = bool(got) and got[0] == 1000 and low <= got[1] and got[2] <= high
        check(f'{name}: 1000 values, from {low} to {high}', ok or got)
        if name != 'emp':
            check('  and a curve over them, with an area of 1', bool(got) and got[3] is not None and got[3] >= low - 1e-9 and got[4] <= high + 1e-9 and abs(got[5] - 1) < 1e-3 or got)
    note = "(() => { const n = document.getElementById('chartLeftOut'); return n.hidden ? '' : n.textContent; })()"
    await page.ev("__select('/other', 'chance.h5')")
    check('one the page has not: it says so', await page.ev(note), 'No chart: the distribution of other cannot be drawn: this page has none of the type weibull.')
    await page.ev("__select('/broken', 'chance.h5')")
    check('one that cannot be read, too', (await page.ev(note)).startswith('No chart: the distribution of broken cannot be drawn: what the attribute pdf says cannot be read as JSON ('))
    await page.ev("__select('/report', 'chance.h5')")
    check('an attribute pdf of something else: nothing said', await page.ev(note), '')

    print('\na realisation without a value')
    await page.ev("__select('/dose', 'chance.h5')")
    await page.until('currentChartData && currentChartData.traces.length === 1', 'the chart')
    check('the mean is of the others', await page.ev('__plain(currentChartData.traces[0].y)'), [2, 50, 8, 'NaN'])
    check('  and the chart says so', await page.ev(note), 'Not in the chart: 4 values among the realisations of dose, which are no numbers. Each mean and band is of the others.')
    await page.ev("document.getElementById('showMax').checked = true")
    await chart(page, "__select('/nuc', 'chance.h5')")
    check('in a group: the peaks, the total\'s too', await page.ev('currentChartData.traces.map(t => t.name)'), ['Total (85.0)', 'Cs-137 (50.0)', 'I-129 (35.0)'])
    check('  and what has gaps', await page.ev(note), 'Not in the chart: 4 values among the realisations of Cs-137, which are no numbers. Each mean and band is of the others.')
    await page.ev("document.getElementById('showMax').checked = false")


# ── workbooks ────────────────────────────────────────────────────────────

def sheet(data, name):
    """The rows of a workbook's sheet."""
    return [list(row) for row in openpyxl.load_workbook(io.BytesIO(data))[name].iter_rows(values_only=True)]


async def of_books(page):
    def write(f):
        f.create_dataset('odd', data=[1.5, np.inf, -np.inf, np.nan, 2.5]).attrs['limits'] = [-np.inf, np.inf]
        f['odd'].attrs['most'] = np.inf
        f.create_dataset('time', data=np.arange(1.1e6), compression='gzip', shuffle=True).attrs['unit'] = 'years'
        d = f.create_dataset('long', data=np.arange(1.1e6) % 7, compression='gzip', shuffle=True)
        d.attrs.update({'unit': 'Bq', 'time_dependent': 'TRUE'})

    print('\nworkbooks')
    await opened(page, {'book.h5': hdf5(write)})
    await page.ev("__catch(); downloadDatasetAsExcel('/odd', 'book.h5')")
    _, data = await saved(page)
    check('infinity is written as what it is', [row[0] for row in sheet(data, 'Data')][3:], [1.5, 'Infinity', '-Infinity', None, 2.5])
    check('  an attribute\'s too', [row[:2] for row in sheet(data, 'Attributes') if row[0] in ('limits', 'most')], [['limits', '[-Infinity, Infinity]'], ['most', 'Infinity']])

    await chart(page, "__select('/long', 'book.h5')")
    got = await page.ev("""(() => {
      const model = xlChartModel(document.getElementById('plotlyChart'));
      const { lines } = xlChartSubject(model);
      const { blocks: [{ rows, columns }] } = xlDataLayout(model, lines.length + 2);
      return { last: rows[1] + 1, values: [columns[0].values.length, model.panels[0].lines[0].x.length], said: lines[lines.length - 1] };
    })()""")
    check('a line of more points than a sheet has rows: those there is room for, and the sheet says so',
          [got['last'] <= 1048576, got['values'], got['said']],
          [True, [1000000, 1000000], 'Only the first 1,000,000 of 1,100,000 points of each line: there is no room for more in a workbook.'])

    await opened(page, {'a.h5': results('Bq', 1, 'years'), 'b.h5': results('mBq', 1000, 'days')})
    await chart(page, "EventBus.emit('selection:changed', { mode: 'multi', items: [{ path: '/dose', fileKey: 'a.h5' }, { path: '/dose', fileKey: 'b.h5' }] })")
    await page.ev('XlsxWriter.prototype.saveAs = async function (name) { saveFileAs(await this.save(), name); }; downloadChartDataAsExcel()')
    _, data = await saved(page)
    rows = sheet(data, 'Data')
    at = next(i for i, row in enumerate(rows) if row[0] == 'Time')
    check('times in several units: each over its own column', [[v for v in row if v is not None] for row in rows[at + 1:at + 3]],
          [['years', 'Bq', 'days', 'mBq'], [1, 1, 365.25, 1000]])


# ── NumPy's records ──────────────────────────────────────────────────────

async def of_records(page):
    def npy(array):
        held = io.BytesIO()
        np.save(held, array)
        return held.getvalue()

    async def read(label, array, want):
        """Each field of an array of records, by the name that `want` has for it, against NumPy's own."""
        await opened(page, {'r.npy': npy(array)})
        paths = list(want)
        got = await page.ev(f"__read('r.npy', {json.dumps(paths)})")
        shapes = await page.ev(f"{json.dumps(paths)}.map(p => Array.from(FileService.get(loadedFiles['r.npy'], p).shape))")
        plain = lambda a: [[z.real, z.imag] if isinstance(z, complex) else z for z in a.ravel().tolist()]  # noqa: E731
        check(label, {p: [shape, got[p][0]] for p, shape in zip(paths, shapes)}, {p: [list(a.shape), plain(a)] for p, a in want.items()})

    print('\nrecords of NumPy')
    kind = np.dtype([('n', '<i4'), ('z', '<c16'), ('name', 'U3'), ('of', '>i2', (2, 2))])
    rows = np.zeros((2, 3, 2), kind)
    rows['n'] = np.arange(12).reshape(2, 3, 2)
    rows['z'] = rows['n'] + 1j
    rows['name'] = np.char.add('r', rows['n'].astype('U2'))
    rows['of'] = np.arange(48).reshape(2, 3, 2, 2, 2)
    fields = {f'/{name}': rows[name] for name in kind.names}
    await read('of three dimensions, by rows', rows, fields)
    await read('  and by columns', np.asfortranarray(rows), fields)

    point = np.dtype([('x', '<f4'), ('of', '<u2', (2,)), ('deep', [('y', '<f8'), ('s', 'S2')], (2,))], align=True)
    kind = np.dtype([('id', '<i4'), ('p', point, (3, 2)), ('one', point, (1,)), ('q', point)])
    rows = np.zeros(4, kind)
    rows['id'] = np.arange(4)
    for name in ('p', 'one', 'q'):
        a = rows[name]
        a['x'] = np.arange(a['x'].size).reshape(a['x'].shape) / 2
        a['of'] = np.arange(a['of'].size).reshape(a['of'].shape)
        a['deep']['y'] = np.arange(a['deep']['y'].size).reshape(a['deep']['y'].shape) * 1e-3
        a['deep']['s'] = b'ab'
    want = {'/id': rows['id']}
    for name in ('p', 'one', 'q'):
        want |= {f'/{name}.x': rows[name]['x'].astype(float), f'/{name}.of': rows[name]['of'], f'/{name}.deep.y': rows[name]['deep']['y'],
                 f'/{name}.deep.s': rows[name]['deep']['s'].astype('U2')}
    await read('several records in each record, with several in them', rows, want)


# ── numbers h5wasm has no way to read ────────────────────────────────────

def whole(f, name, size, values, order='<', signed=True):
    """A dataset of whole numbers of so many bytes, which NumPy has none of."""
    kind = (h5py.h5t.STD_I8LE if signed else h5py.h5t.STD_U8LE).copy()
    kind.set_size(size)
    kind.set_precision(8 * size)
    kind.set_order(h5py.h5t.ORDER_BE if order == '>' else h5py.h5t.ORDER_LE)
    values = np.asarray(values, 'i8' if signed else 'u8')
    d = h5py.h5d.create(f.id, name.encode(), kind, h5py.h5s.create_simple(values.shape) if values.shape else h5py.h5s.create(h5py.h5s.SCALAR))
    d.write(h5py.h5s.ALL, h5py.h5s.ALL, values)
    return h5py.Dataset(d)


def records():
    """Records with the lowest byte first in some numbers and the highest in others, and all else there can be in one."""
    two = h5py.enum_dtype({'dry': 1, 'wet': 2}, basetype='>i2')
    kind = np.dtype([('n', '<i4'), ('x', '>f8'), ('of', '>i2', (2,)), ('name', 'S6'), ('in', [('y', '>f4'), ('k', '<u2')]), ('ok', '?'),
                     ('half', '<f2'), ('z', '>c8'), ('soil', two), ('text', h5py.string_dtype()), ('list', h5py.vlen_dtype(np.dtype('<i4')))])
    rows = np.zeros(2, kind)
    rows['n'], rows['x'], rows['of'], rows['name'] = [1, -2], [0.1, -1e300], [[1, 2], [-3, 4]], [b'one', b'two']
    rows['in']['y'], rows['in']['k'], rows['ok'], rows['half'], rows['z'] = [1.5, 2.5], [7, 65535], [True, False], [0.5, 65504], [1 + 2j, -3j]
    rows['soil'], rows['text'] = [1, 2], ['Gävle', '']
    rows['list'] = [np.array([1, 2], 'i4'), np.array([], 'i4')]
    return rows


RECORDS = [[1, 0.1, [1, 2], 'one', [1.5, 7], 1, 0.5, [1, 2], 1, 'Gävle', [1, 2]], [-2, -1e300, [-3, 4], 'two', [2.5, 65535], 0, 65504, [0, -3], 2, '', []]]
EDGES = {size: [0, 1, -1, 2 ** (8 * min(size, 8) - 1) - 1, -2 ** (8 * min(size, 8) - 1)] for size in (3, 5, 6, 7, 16)}


def odd_numbers(f, last=70000):
    """All of them; `last` is the last number of one series."""
    f.create_dataset('time', data=[0.0, 1.0, 2.0, 3.0]).attrs['unit'] = 'years'
    for size, edges in EDGES.items():
        for order, called in (('<', 'low'), ('>', 'high')):
            whole(f, f'i{size}_{called}', size, edges, order)
        whole(f, f'u{size}', size, [0, 1, 2 ** (8 * min(size, 8)) - 1], signed=False)
    whole(f, 'one', 3, -5)
    d = whole(f, 'dose', 3, [1, -2, 300, last])
    d.attrs['time_dependent'], d.attrs['unit'] = 'TRUE', 'counts'
    f['records'] = records()
    f.attrs['records'] = f['records'][:1]['x']   # (an attribute of numbers alone)
    mixed = np.array([(0.25, 3)], [('x', '>f8'), ('n', '<i2')])
    f.attrs.create('mixed', mixed)
    f.attrs.create('half', np.array([0.5, -0.25], '<f2'))
    f['soil'] = np.array([1, 2], h5py.enum_dtype({'dry': 1, 'wet': 2}, basetype='>i2'))
    # All of it with the highest byte first, which HDF5 turns round -- as far as the enumeration
    f['stops'] = np.array([(1, 1, 0.1, 7)], [('a', '>i4'), ('e', h5py.enum_dtype({'A': 1}, basetype='>i2')), ('b', '>f8'), ('c', '>i2')])
    f['square'] = np.array([(np.arange(4).reshape(2, 2),)], [('m', '<f4', (2, 2))])
    lists = f.create_dataset('lists', (2,), dtype=h5py.vlen_dtype(np.dtype([('m', '<f8', (2,))])))
    lists[0], lists[1] = np.array([([1, 2],), ([3, 4],)], lists.dtype.metadata['vlen']), np.array([([5, 6],)], lists.dtype.metadata['vlen'])
    far = h5py.h5t.IEEE_F64LE.copy()     # a number of 16 bytes with a point, which only HDF5 can turn into one of 8
    far.set_size(16)
    far.set_precision(80)
    far.set_fields(79, 64, 15, 0, 64)
    far.set_ebias(16383)
    far.set_norm(h5py.h5t.NORM_NONE)
    d = h5py.h5d.create(f.id, b'far', far, h5py.h5s.create_simple((2,)))
    d.write(h5py.h5s.ALL, h5py.h5s.ALL, np.array([1.0, 2.5]))


async def of_numbers(page):
    data = hdf5(odd_numbers)
    text = lambda values, size: [str(v) if size > 4 else v for v in values]  # noqa: E731
    want = {f'/i{size}_{called}': text(edges, size) for size, edges in EDGES.items() for called in ('low', 'high')}
    want |= {f'/u{size}': text([0, 1, 2 ** (8 * min(size, 8)) - 1], size) for size in EDGES}
    want |= {'/one': -5, '/dose': [1, -2, 300, 70000], '/records': RECORDS, '/soil': [1, 2], '/stops': [[1, 1, 0.1, 7]],
             '/square': [[[[0, 1], [2, 3]]]], '/lists': [[[[1, 2]], [[3, 4]]], [[[5, 6]]]]}
    for how in ('never', 'always'):
        print('\nnumbers h5wasm has no way to read, ' + ('read a piece at a time' if how == 'always' else 'in memory'))
        await opened(page, {'odd.h5': data}, how)
        for turn in ('', ', read again'):
            got = {}
            for path in want:
                try:
                    got[path] = (await page.ev(f"__read('odd.h5', {json.dumps([path])})"))[path][0]
                except Exception as e:  # noqa: BLE001
                    got[path] = str(e).split('\n')[0]
            wrong = {path: got[path] for path in want if got[path] != want[path]}
            check(f'{len(want)} datasets{turn}', wrong, {})
        said = await page.ev("""(() => { const f = loadedFiles['odd.h5']; const of = (p) => { const n = FileService.get(f, p); return formatDataType(n.dtype, n.metadata, true); };
          return ['/i3_low', '/u5', '/i16_high', '/u16', '/far', '/soil', '/time'].map(p => { try { return of(p); } catch (e) { return String(e.message); } }); })()""")
        check('their types in words', said, ['Integer (24-bit)', 'Unsigned integer (40-bit)', 'Integer (128-bit)', 'Unsigned integer (128-bit)', 'Float (128-bit)', 'Enum (dry, wet)', 'Float (64-bit)'])
        attrs = await page.ev("(() => { const all = getAllAttrs(loadedFiles['odd.h5']); return ['mixed', 'half'].map(k => __plain(all[k])); })()")
        check('attributes', attrs, [[[0.25, 3]], [0.5, -0.25]])
        await page.ev("__select('/', 'odd.h5')")
        lines = await page.ev("[...document.querySelectorAll('.rb-contents-table tbody tr')].map(r => [...r.children].map(c => c.textContent))")
        check('the panel of the group that holds them', [line for line in lines if line[0] in ('dose', 'i16_low', 'one')],
              [['dose', 'Dataset', 'Integer [4]'], ['i16_low', 'Dataset', 'Integer [5]'], ['one', 'Dataset', 'Integer [scalar]']])
        check('a chart of one', await chart(page, "__select('/dose', 'odd.h5')"), {'x': 'Time (years)', 'y': 'Value (counts)', 'lines': ['dose']})
        check('  with its values', await page.ev('__plain(currentChartData.traces[0].y)'), [1, -2, 300, 70000])

    print('\nand with others')
    await opened(page, {'odd.h5': data, 'other.h5': hdf5(lambda f: odd_numbers(f, 70001))})
    await page.ev("startComparison([{ fileKey: 'odd.h5', base: '/' }, { fileKey: 'other.h5', base: '/' }])")
    check('a comparison', await page.ev("[_comparison.state, _comparison.note, _comparison.rows.map(r => [r.rel, r.why, r.differ])]"),
          ['done', '', [['dose', None, 1], ['far', 'unread', None]]])
    look = "(text) => { const box = document.getElementById('treeSearch'); box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); }"
    await page.ev(f"closeComparison(); ({look})('i3_')")
    await page.until("[...document.querySelectorAll('#tree .tree-item')].filter(r => r.offsetParent && /i3_/.test(r.textContent)).length === 4", 'the two of each file found by name')
    check('found by their name', True)
    await page.ev(f"({look})('')")
    await page.ev("__catch(); __saved.length = 0; rbPlanFetched({ mode: 'group', path: '/', fileKey: 'odd.h5', items: [] }).then(plan => rbSend(plan, 'save', 1000))")
    _, copy = await saved(page)
    with h5py.File(io.BytesIO(copy)) as f:
        own = f['/odd.h5']
        check('a saved copy', [own['dose'][()].tolist(), own['i3_high'][()].tolist(), own['u5'][()].tolist(), own['one'][()].tolist()],
              [[1, -2, 300, 70000], EDGES[3], [0, 1, 2 ** 40 - 1], -5])


# ── the files in an archive ──────────────────────────────────────────────

def archive(names, letters=None):
    """A ZIP archive with a small table under each name, the number of it its first value.

    letters  what the directory has the names in, without saying so; None: UTF-8, and it says that
    """
    instead = {name: f'{i}'.ljust(len(name.encode(letters)), '~') if letters else name for i, name in enumerate(names)}
    held = io.BytesIO()
    with zipfile.ZipFile(held, 'w') as z:
        for i, name in enumerate(names):
            z.writestr(instead[name], f'time,x\n0,{i}\n1,{i + 0.5}\n')
    data = held.getvalue()
    if letters:
        for name, other in instead.items():
            assert data.count(other.encode()) == 2, name     # before the file, and in the directory
            data = data.replace(other.encode(), name.encode(letters))
    return data


async def of_archives(page):
    print('\nthe names in an archive')
    await page.ev("rbAskChoices = async ({ choices }) => choices.map((_, i) => i)")
    names = ['Mätdata å.csv', 'Mätdata ä.csv', 'Övrigt/é, ü och µ.csv']
    for label, letters, names in (
            ('as Windows writes them', 'cp850', names), ('in Windows-1252', 'cp1252', names), ('as a Mac does', 'utf-8', names),
            ('said to be UTF-8', None, names), ('of letters that Windows-1252 has others for', 'cp850', ['Maß.csv', 'µSv.csv']),
            ('with the signs of Windows-1252', 'cp1252', ['Kör 5–95 %, 20 °C.csv', 'Yta i m².csv'])):
        await page.ev("(async () => { forgetClosed(); for (const k of fileOrder.slice()) await removeFile(k); await updateTabs(true); await __idle(); })()")
        await page.ev(f'__open({json.dumps([["a.zip", b64(archive(names, letters))]])})')
        got = await page.ev("Object.fromEntries(fileOrder.map(key => [key, FileService.get(loadedFiles[key], '/x').value[0]]))")
        check(f'{label}: each is open under its own, with what is in it', got, {f'a.zip · {name}': i for i, name in enumerate(names)})


# ── what else a file can have ────────────────────────────────────────────

POINT = np.dtype([('x', '<f8'), ('n', '<i4')])
SOIL = h5py.enum_dtype({'dry': 1, 'wet': 2}, basetype='i1')
PACKED = {   # one number, what its attributes say of it, and what it stands for
    'unsigned': (np.int8(-56), {'_Unsigned': 'true'}, 200),
    'scaled': (np.int16(3), {'scale_factor': 0.1}, 0.3),
    'both': (np.int16(-1), {'_Unsigned': 'true', 'scale_factor': 0.01}, 655.35),
    'filled': (np.float32(1e20), {'_FillValue': 1e20}, 'NaN'),
    'plain': (np.int16(7), {'_FillValue': np.int16(-1)}, 7),
}


def kinds(f, second=False):
    f['types/number'] = np.dtype('<i4')
    f['types/point'] = POINT
    f['types/point'].attrs['note'] = 'Gävle'
    f['soil'] = SOIL
    f.create_dataset('at', (2,), dtype=f['types/point'])
    for name, (value, attrs, _) in PACKED.items():
        for where, data in (('one', value), ('list', np.array([value]))):
            f.create_dataset(f'{where}/{name}', data=data).attrs.update(attrs)
    f['cube'] = np.arange(60.0).reshape(5, 4, 3)
    # Kept in 32 bits in one of the two files; and whole numbers so large that a double has every 512th of them
    f['same'] = 0.1 if second else np.float32(0.1)
    f['long'] = np.array([2 ** 61 + (1 if second else 700)])


async def of_kinds(page):
    data = hdf5(kinds)
    for how in ('never', 'always'):
        print('\nHDF5 that is called .mat, ' + ('read a piece at a time' if how == 'always' else 'in memory'))
        await opened(page, {'octave.mat': data}, how)
        check('read that way', await page.ev("loadedFiles['octave.mat'] && !!lazyStateOf(loadedFiles['octave.mat'])"), how == 'always')

        print('\ntypes under names of their own')
        await opened(page, {'kinds.h5': data}, how)
        await page.ev("__select('/types/point', 'kinds.h5')")
        check('in the tree, with what they are', await page.ev("[...document.querySelectorAll('#tree .tree-item.datatype')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())"),
              ['soil Enum type', 'number Integer type', 'point Compound type'])
        check('  one chosen: what it is, and its attributes', await page.ev("[...document.querySelectorAll('#info .info-section')].map(s => s.innerText.replace(/\\s+/g, ' ').trim())"),
              ['Path /types/point', 'Type Named datatype: a type of values, which datasets and attributes of this file can be of',
               'Data Type Compound (x: Float, n: Integer)', 'Attributes (1) Name Value note Gävle'])
        check('  under a heading that does not call it a dataset', await page.ev("document.getElementById('datasetInfoHeading').firstChild.nodeValue.trim()"), 'Information')
        await page.ev("__select('/types', 'kinds.h5')")
        check('  in what the group holds', await page.ev("[...document.querySelectorAll('.rb-contents-table tbody tr')].map(r => [...r.children].map(c => c.textContent))"),
              [['number', 'Datatype', 'Integer'], ['point', 'Datatype', 'Compound']])

        print('\none number that stands for another')
        got = await page.ev(f"__read('kinds.h5', {json.dumps([f'/{where}/{name}' for where in ('one', 'list') for name in PACKED])})")
        for name, (_, attrs, want) in PACKED.items():
            check(f"{', '.join(attrs)}: {want}, as in a list of one", [got[f'/one/{name}'][0], got[f'/list/{name}'][0]], [want, [want]])

    print('\na place typed')
    await page.ev("__select('/cube', 'kinds.h5')")
    await page.until("document.querySelector('.rb-view-field input[type=\"number\"]')", 'the field of the places')
    field = "document.querySelector('.rb-view-field input[type=\"number\"]')"
    for typed, want in (('2', '2'), ('99', '3'), ('0', '1'), ('', '1')):
        await page.ev(f"{field}.focus(), {field}.select()")
        if typed:
            await page.type(typed)
        else:
            await page.key('Delete')
        await page.ev(f"{field}.blur()")
        check(f"{typed or 'nothing'}, and the field left: {want}", await page.ev(f"[{field}.value, {field}.closest('label').innerText.replace(/\\s+/g, ' ').trim()]"), [want, 'Dimension 3 of 3'])

    print('\nnumbers of 32 and of 64 bits, compared')
    await opened(page, {'a.h5': data, 'b.h5': hdf5(lambda f: kinds(f, True))})
    await page.ev("startComparison([{ fileKey: 'a.h5', base: '/' }, { fileKey: 'b.h5', base: '/' }])")
    check('one number in both is the same; two that are 699 apart are so, and not the 512 that doubles make of it',
          await page.ev("[_comparison.state, _comparison.rows.map(r => [r.rel, r.most])]"), ['done', [['long', 699]]])


# ── packed with what has to be fetched ───────────────────────────────────

def packed(f):
    """A series whose times are packed with LZF, a profile whose scale is, and a group whose background is."""
    lzf = {'compression': 'lzf', 'shuffle': True}
    times = np.arange(1000.0) * 10
    f.create_dataset('time', data=times, **lzf).attrs['unit'] = 'years'
    f.create_dataset('dose', data=times % 70).attrs.update({'unit': 'Sv', 'time_dependent': 'TRUE'})
    depth = f.create_dataset('depth', data=times / 4, **lzf)
    depth.make_scale('depth')
    f.create_dataset('profile', data=times % 90).dims[0].attach_scale(depth)
    g = f.create_group('nuc')
    g.attrs.update({'IndexLists': ['Radionuclides'], 'time_dependent': 'TRUE', 'unit': 'Bq'})
    for name in ('Cs-137', 'I-129'):
        g.create_dataset(name, data=times % 50).attrs.update({'unit': 'Bq', 'time_dependent': 'TRUE'})
    state = f.create_dataset('IndexLists/_climate', data=(times // 2000).astype('i4') % 2, **lzf)
    state.attrs.update({'time_dependent': 'TRUE', 'Index': ['Temperate', 'Glacial']})


async def of_packed(browser):
    data = {'packed.h5': hdf5(packed)}
    line = "(() => { const t = currentChartData && currentChartData.traces[0]; return t && [t.x.length, t.x[1], t.x[999]]; })()"

    async def fresh(label, step):
        # (a page of its own each: what unpacks it is there from the first time on)
        async with a_page(browser) as page:
            await opened(page, data)
            check(f'  {label}', *await step(page))

    print('\npacked with LZF, the values drawn not')

    async def times(page):
        await page.ev("__select('/dose', 'packed.h5')")
        return await page.ev(line), [1000, 10, 9990]

    async def scale(page):
        await page.ev("__select('/profile', 'packed.h5')")
        return await page.ev("(() => { const t = (document.getElementById('plotlyChart').data || [])[0]; return t && [t.x.length, t.x[1], t.x[999]]; })()"), [1000, 2.5, 2497.5]

    async def background(page):
        await page.ev("__select('/nuc', 'packed.h5')")
        await chart(page, "(() => { const s = document.getElementById('backgroundSourceSelect'); s.value = [...s.options].map(o => o.value).find(v => v.endsWith('_climate')); s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        return await page.ev("((document.getElementById('plotlyChart').layout || {}).shapes || []).slice(0, 2).map(s => [s.x0, s.x1])"), [[0, 2000], [2000, 4000]]

    async def copy(page):
        await page.ev("__catch(); rbPlanFetched({ mode: 'single', path: '/dose', fileKey: 'packed.h5', items: [] }).then(plan => rbSend(plan, 'save', 1000))")
        _, bytes_ = await saved(page)
        with h5py.File(io.BytesIO(bytes_)) as f:
            found = []
            f.visititems(lambda name, node: found.append(name) if isinstance(node, h5py.Dataset) and name.split('/')[-1] == 'time' else None)
            return [f[name][[1, 999]].tolist() for name in found], [[10, 9990]]

    for label, step in (('a series against its times', times), ('a profile along its scale', scale), ('a group over its background', background), ('a saved copy with its times', copy)):
        await fresh(label, step)


# ── the ways files come in ───────────────────────────────────────────────

async def of_ways(page):
    print('\nhow much of a file has come')
    come = await page.ev("""(async () => {
      const out = [];
      for (const headers of [{ 'content-length': '30' }, { 'content-length': '12', 'content-encoding': 'gzip' }, { 'content-length': '12' }, {}]) {
        const body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); c.enqueue(new Uint8Array(20)); c.close(); } });
        const seen = [];
        const bytes = await readResponseWithProgress(new Response(body, { headers }), (got, total) => seen.push([got, total]));
        out.push([bytes.byteLength, seen]);
      }
      return out;
    })()""")
    check('of one whose length is known', come[0], [30, [[10, 30], [30, 30]]])
    check('of one packed for the way: not as a share of the length it was sent in', come[1], [30, [[10, None], [30, None]]])
    check('  from another site, which does not say that it was: no more than all of it', come[2], [30, [[10, 12], [30, None]]])
    check('of one whose length is not', come[3], [30, [[10, None], [30, None]]])

    print('\nseveral from another page')
    small = {name: b64(hdf5(lambda f, k=k: f.__setitem__('x', [k]))) for k, name in enumerate(('a.h5', 'c.h5'))}
    hand = """(async (files) => {
      const replies = [];
      await receiveHandoffMessage({ origin: location.origin, source: { postMessage: (m) => replies.push(m) },
        data: { kvot: 'rb-open', files: files.map(([name, data]) => ({ name, buffer: Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer })) } });
      await __idle();
      return [fileOrder.slice(), replies.filter(r => r.kvot !== 'rb-progress').map(r => [r.kvot, r.names || null, (r.failed || [r.message]).filter(Boolean).length]), document.getElementById('fileLoadTicker').hidden];
    })(%s)"""
    await opened(page, {})
    bad = b64(b'this is no HDF5 file, whatever its name says' * 20)
    check('one of three cannot be opened: the others are', await page.ev(hand % json.dumps([['a.h5', small['a.h5']], ['b.h5', bad], ['c.h5', small['c.h5']]])),
          [['a.h5', 'c.h5'], [['rb-opened', ['a.h5', 'c.h5'], 1]], True])
    check('  and are in the tree', await page.ev("[...document.querySelectorAll('#tree .root-node')].map(r => r.dataset.fileKey || r.innerText.trim()).length"), 2)
    await opened(page, {})
    check('  none can: an error, as before', await page.ev(hand % json.dumps([['b.h5', bad], ['d.h5', bad]])), [[], [['rb-error', None, 1]], True])


async def of_reader(browser):
    print('\nthe reader of large files, which could not be fetched')
    small = b64(hdf5(lambda f: f.__setitem__('x', [1])))
    for label, lost in (
            ('the worker itself', "new Real('/rb/js/there-is-no-such-file.js')"),
            ('the HDF5 library that it reads with', "new Real(URL.createObjectURL(new Blob([`self.fetch = () => Promise.reject(new TypeError('Failed to fetch')); importScripts('${new URL(url, location.href)}');`])))")):
        async with a_page(browser) as page:
            # (each try has its limit: a page that waits for a reader that is gone waits for good)
            got = await page.ev(f"""(async () => {{
              const Real = window.Worker;
              let asked = 0;
              window.Worker = function (url, how) {{ return ++asked === 1 ? {lost} : new Real(url, how); }};
              localStorage.setItem('kvot-rb-lazy', 'always');
              const tries = [];
              for (let i = 0; i < 2; i++) {{
                const file = new File([Uint8Array.from(atob({json.dumps(small)}), c => c.charCodeAt(0))], 'large.h5');
                tries.push(await Promise.race([openFiles([file]).then(() => fileOrder.length), new Promise(r => setTimeout(() => r('no answer'), {WAIT * 1000:.0f}))]));
              }}
              return [tries, !!(loadedFiles['large.h5'] && lazyStateOf(loadedFiles['large.h5']))];
            }})()""", timeout=2 * WAIT + 60)
            check(f'{label}: the file opens when it is tried again', got, [[0, 1], True])


# ── axes ─────────────────────────────────────────────────────────────────

async def of_axes(page):
    print('\nlimits from 0')
    def write(f):
        f.create_dataset('time', data=[0.0, 20, 300, 4000, 50000]).attrs['unit'] = 'years'
        f.create_dataset('dose', data=[0.0, 0.003, 0.2, 0.5, 0.04]).attrs.update({'unit': 'Sv', 'time_dependent': 'TRUE'})
    await opened(page, {'dose.h5': hdf5(write)})
    await chart(page, "__select('/dose', 'dose.h5')")
    ends = """(async (limits, scale) => {
      savePresetsToStorage([...loadPresets().filter(p => p.id !== 'from0'), { id: 'from0', name: 'From 0', xScale: null, yScale: null, xMin: 0, xMax: limits[0], yMin: 0, yMax: limits[1] }]);
      for (const axis of ['x', 'y']) setScaleValue(axis, scale);
      await Plotly.relayout('plotlyChart', { 'xaxis.type': scale, 'yaxis.type': scale });
      await applyPresetById('from0');
      const fl = document.getElementById('plotlyChart')._fullLayout;
      return ['xaxis', 'yaxis'].map(a => fl[a].range.map(v => Number(v.toFixed(6))));
    })"""
    check('a preset that keeps the chart\'s scale, on linear axes', await page.ev(f'{ends}([1000, 0.1], "linear")'), [[0, 1000], [0, 0.1]])
    check('  on log axes: from the decade that the values begin at', await page.ev(f'{ends}([1000, 0.1], "log")'), [[1, 3], [-3, -1]])
    check('  where they begin no lower than it ends: the decade under that', await page.ev(f'{ends}([5, 0.0005], "log")'), [[0, 0.69897], [-4, -3.30103]])

    print('\nan integral over times in several units')
    await opened(page, {'a.h5': results('Bq', 1, 'years'), 'b.h5': results('Bq', 1, 'days')})
    both = "[{ path: '/dose', fileKey: 'a.h5' }, { path: '/dose', fileKey: 'b.h5' }]"
    await page.ev("if (!_linesOpen) toggleLinesTable()")
    head = "[...document.querySelectorAll('#chartLines thead button')].pop().textContent"
    await chart(page, f"EventBus.emit('selection:changed', {{ mode: 'multi', items: {both} }})")
    await page.until('_linesRefresh === null && document.querySelectorAll("#chartLines tbody tr").length === 2', 'the table of the lines')
    check('no one unit is said for both', await page.ev(head), 'Integral')
    await chart(page, "__select('/dose', 'b.h5')")
    await page.until('_linesRefresh === null && document.querySelectorAll("#chartLines tbody tr").length === 1', 'the table of the line')
    check('  and of one file its own', await page.ev(head), 'Integral (Bq·days)')
    await page.ev("toggleLinesTable()")

    print('\nthe label at the pointer over a background')
    check('has its edge', await page.ev("getComputedStyle(ensureBackgroundOverlayTooltip()).borderTopWidth"), '1px')
    check('  and every colour and size that the styles ask for by a name is there', await page.ev(r"""(() => {
      const there = new Set();
      const asked = new Map();
      const look = (rules) => {
        for (const rule of rules) {
          if (rule.cssRules) look(rule.cssRules);
          if (!rule.style) continue;
          for (const name of rule.style) if (name.startsWith('--')) there.add(name);
          for (const [, name] of rule.cssText.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) asked.set(name, rule.selectorText);
        }
      };
      for (const sheet of document.styleSheets) { try { look(sheet.cssRules); } catch (e) { /* another site's: its fonts */ } }
      const scripts = [...document.scripts].filter(s => s.src.startsWith(location.origin)).map(s => s.src);
      return Promise.all(scripts.map(src => fetch(src).then(r => r.text()))).then(texts => [there.size > 30, [...asked].filter(([name]) => !there.has(name) && !texts.some(text => text.includes(`'${name}'`)))]);
    })()"""), [True, []])


@contextlib.asynccontextmanager
async def a_page(browser):
    page = await browser.page(before=WITHIN)
    try:
        await page.ev('waitForH5Wasm().then(() => true)')
        yield page
        await page.ev("localStorage.removeItem('kvot-rb-lazy')")
    finally:
        await page.close()


async def main():
    async with Browser() as browser:
        parts = {'texts': of_texts, 'merged': of_merged, 'tables': of_tables, 'whole': of_whole, 'chance': of_chance,
                 'books': of_books, 'records': of_records, 'numbers': of_numbers, 'archives': of_archives,
                 'kinds': of_kinds, 'ways': of_ways, 'axes': of_axes}
        by_themselves = {'packed': of_packed, 'reader': of_reader}   # (with a page for each of their steps)
        for name in sys.argv[1:] or [*parts, *by_themselves]:
            if name in by_themselves:
                await by_themselves[name](browser)
                continue
            async with a_page(browser) as page:
                await parts[name](page)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
