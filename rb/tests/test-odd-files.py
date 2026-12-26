#!/usr/bin/env python3
"""What a file seldom has, and what cannot be opened at all.

    types    a dataset of each kind HDF5 has: what the tree and the panel call
             it, and its values -- 16-bit numbers, enumerations by their names,
             compounds, 64-bit integers, lists, bytes, datasets that hold
             nothing; also of a file that is read a piece at a time
    links    soft links to a group, to a dataset and to nothing, one to another
             file and one that leads back to where it is: in the tree, the
             panel, the contents, the search, the merged trees, a saved copy;
             the tree and the panel also of a file read a piece at a time
    exports  the same as CSV and as an Excel workbook: a time point for each
             row, a compound's members, an enumeration's names, quotes in a
             name, and text that looks like a formula as text
    broken   files cut short, still being written, damaged, empty and of
             another kind: refused in words, by whichever way they come, with
             the others opened all the same

Reads rb/tests/fixtures/odd.h5 and unclosed.h5 (make-odd.py). Start the server
and the browser as in README.md, then

    python3 rb/tests/test-odd-files.py [types | links | exports | broken]

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import importlib.util
import json
import os
import re
import sys
import urllib.request

import websockets

from driver import load_samples, open_page

HERE = os.path.dirname(os.path.abspath(__file__))
failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  const tree = document.getElementById('tree');
  window.__shown = () => __until(() => !_updateTabsDebounceTimer && tree.getAttribute('aria-busy') !== 'true');
  window.__row = (path) => findTreeItem(path, { root: tree });
  window.__open = async (...paths) => { for (const p of paths) { const work = setGroupOpen(findTreeItem(p, { extra: '.group', root: tree }), true); if (work) await work; } };
  // A row: its name, what is said after it, and its link's tip
  window.__says = (path) => { const r = __row(path); return r && [r.querySelector('.tree-label').firstChild.textContent, (r.querySelector('.tree-meta') || {}).textContent || '', (r.querySelector('.link-badge') || {}).title || '']; };
  window.__below = (path) => [...__row(path).nextElementSibling.children].filter(e => e.matches('.tree-item')).map(e => e.dataset.path);
  window.__select = async (path) => {
    const row = __row(path);
    putSelection({ mode: row && row.classList.contains('group') ? 'group' : 'single', items: [{ path, fileKey: row ? row.dataset.file || null : fileOrder[0] }] });
    await __until(() => document.querySelector('#info .info-section') && !document.querySelector('#info .loading'));
    await __wait(30);
  };
  // The panel's parts by their labels
  window.__panel = () => Object.fromEntries([...document.querySelectorAll('#info .info-section')].filter(s => !s.matches('.rb-values'))
    .map(s => [s.querySelector('.info-label').textContent, s.querySelector('.info-content').innerText.trim()]));
  window.__values = () => {
    const s = document.querySelector('#info .rb-values');
    if (!s) return null;
    const cells = (row, what) => [...row.querySelectorAll(what)].map(c => c.textContent);
    const line = s.querySelector('.rb-values-summary');
    return { name: s.querySelector('.rb-values-name').textContent, heads: cells(s.querySelector('thead tr') || s.querySelector('tr'), 'th').slice(1),
             rows: [...s.querySelectorAll('tbody tr')].map(r => cells(r, 'td')), summary: line ? [...line.children].map(e => e.textContent) : null };
  };
  window.__search = async (text) => {
    const field = document.getElementById('treeSearch');
    field.value = text; field.dispatchEvent(new Event('input', { bubbles: true }));
    await __wait(600); await __shown();
  };
  window.__told = [];
  { const was = notifyUser; notifyUser = (text) => { __told.push(text); return was(text); }; }
  window.__failed = [];
  { const was = reportFailure; reportFailure = (what, err, how) => { __failed.push(how && how.told || `${how && how.userMessage} (${err && err.message})`); return was(what, err, how); }; }
  window.__saved = [];
  saveFileAs = async (what, name) => {
    const bytes = new Uint8Array(await (what instanceof Blob ? what : (await fetch(what))).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    __saved.push([name, btoa(text)]);
  };
  return true;
})()"""


async def start(bws, load=('odd.h5',), lazy=False):
    """A page with these fixtures open; `lazy`: read a piece at a time, whatever their size."""
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof openFiles === 'function' && typeof putSelection === 'function'") is True:
            break
        await asyncio.sleep(0.1)
    await page.ev("localStorage.setItem('kvot-rb-lazy', 'always')" if lazy else "localStorage.removeItem('kvot-rb-lazy')")
    await page.ev(HELPERS)
    if load and lazy:
        await page.ev(f"""(async () => {{
          const files = await Promise.all({json.dumps(list(load))}.map(async name => new File([await (await fetch(`./rb/tests/fixtures/${{name}}`)).arrayBuffer()], name)));
          await openFiles(files); await __shown(); }})()""")
    elif load:
        await load_samples(page, list(load))
        await page.ev('__shown()')
    return tid, page


async def close(bws, tid, page=None):
    if page:
        await page.ev("localStorage.removeItem('kvot-rb-lazy'); forgetAllRecent()")
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


def complaints(page):
    """The console. (What HDF5 writes of a link that leads nowhere is heard, and not written there.)"""
    return [m for _, m in page.logs][:3]


# name: what the tree says, the type in full, the shape
TYPES = {
    'half': ['Float [6]', 'Float (16-bit)', '6'],
    'double': ['Float [2]', 'Float (64-bit)', '2'],
    'flags': ['Boolean [3]', 'Boolean', '3'],
    'state': ['Enum [4]', 'Enum (WET, DRY, ICE)', '4'],
    'table': ['Compound [2]', 'Compound (id: Integer, what: String, x: Float)', '2'],
    'big': ['Integer [2]', 'Integer (64-bit)', '2'],
    'small': ['Unsigned integer [2]', 'Unsigned integer (8-bit)', '2'],
    'fixed': ['String [2]', 'String (5 bytes)', '2'],
    'words': ['String [2]', 'String (of any length)', '2'],
    'empty': ['Float [empty]', 'Float (64-bit)', 'Empty: no values'],
    'nothing': ['Float [0×3]', 'Float (64-bit)', '0 × 3'],
    'lists': ['List [2]', 'List', '2'],
    'blob': ['Opaque [2]', 'Opaque', '2'],
}


async def types(bws):
    for lazy in (False, True):
        print('\nread a piece at a time' if lazy else '\nin memory')
        await types_of(bws, lazy)


async def types_of(bws, lazy):
    tid, page = await start(bws, lazy=lazy)
    ev = page.ev
    try:
        check('it is read as it is meant to be', await ev("!!lazyStateOf(loadedFiles['odd.h5'])"), lazy)
        print('\nwhat each is called')
        await ev("__open('/types')")
        said, panels, tables = {}, {}, {}
        for name in TYPES:
            said[name] = (await ev(f"__says('/types/{name}')"))[1]
            await ev(f"__select('/types/{name}')")
            panels[name] = await ev('__panel()')
            tables[name] = await ev('__values()')
        check('in the tree', said, {k: v[0] for k, v in TYPES.items()})
        check('in the panel, in full', {k: [p.get('Data Type'), p.get('Shape')] for k, p in panels.items()}, {k: v[1:] for k, v in TYPES.items()})

        print('\ntheir values')
        rows = {k: [r[0] if len(r) == 1 else r for r in t['rows']] for k, t in tables.items() if t}
        check('numbers of 16 bits: the greatest there is, one below zero, the least above it, and what is none',
              rows['half'], ['1.5', '-2', '65504', 'Infinity', 'NaN', '5.96046e-8'])
        check('  what they come to, of those that are finite', tables['half']['summary'], ['6 values', 'min -2', 'max 65504', 'mean 16375.9', '2 not a number (NaN or infinite)'])
        check('an enumeration by its names, and how many there are of each', [rows['state'], tables['state']['summary']], [['WET', 'DRY', 'DRY', 'ICE'], ['2 DRY', '1 WET', '1 ICE']])
        check('  true and false', [rows['flags'], tables['flags']['summary']], [['TRUE', 'FALSE', 'TRUE'], ['2 TRUE', '1 FALSE']])
        await ev("__select('/types/one_state')")
        check('  one alone', await ev("__panel()['Value']"), 'ICE')
        check('a compound: a column for each member', [tables['table']['heads'], rows['table']], [['id', 'what', 'x'], [['1', 'wall', '0.5'], ['2', 'a "b", c', '1.5']]])
        check('64 bits: every digit', rows['big'], ['9007199254740993', '-9223372036854775808'])
        check('text, of a fixed length and of any', [rows['fixed'], rows['words']], [['ab', 'c'], ['x', 'longer']])
        check('lists of different length', rows['lists'], ['[1, 2, 3]', '[4]'])
        check('bytes HDF5 knows only the size of: a row for each value, not for each byte', rows['blob'], ['0x01020304', '0x01020304'])
        check('a dataset that holds nothing has no table; one of no rows says so', [tables['empty'], tables['nothing'], panels['nothing'].get('Values')], [None, None, 'None: one of its dimensions is 0.'])
        await ev("__select('/types')")
        listed = await ev("[...document.querySelectorAll('#info .rb-contents-table .attrs-row')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())")
        check('the same in the group\'s contents', [next((r for r in listed if r.startswith(n + ' ')), None) for n in ('blob', 'empty', 'flags', 'nothing')],
              ['blob Dataset Opaque [2]', 'empty Dataset Float [empty]', 'flags Dataset Boolean [3]', 'nothing Dataset Float [0 × 3]'])
        check('nothing on the console', complaints(page), [])
    finally:
        await close(bws, tid, page)


LINKS = {
    '/links/alias': ['alias', '', 'Link → /links/real'],
    '/links/away': ['away', '→ other.h5', 'External → other.h5:/x'],
    '/links/gone': ['gone', 'broken link', 'Broken link → /not/there'],
    '/links/near': ['near', 'Float [2]', 'Link → real/x'],
    '/links/real': ['real', '', ''],
    '/links/round': ['round', '', 'Link → /links'],
}


async def links(bws):
    for lazy in (False, True):
        print('\nread a piece at a time' if lazy else '\nin memory')
        await links_of(bws, lazy)


async def links_of(bws, lazy):
    tid, page = await start(bws, lazy=lazy)
    ev = page.ev
    try:
        check('it is read as it is meant to be', await ev("!!lazyStateOf(loadedFiles['odd.h5'])"), lazy)
        # (before anything is opened: what a selection needs of a file that is read a piece at a time, it fetches itself)
        print('\nsaved')
        check('the datasets of a group with a link back to itself, each once by every way that ends',
              await ev("rbPlanFetched({ mode: 'group', path: '/links', fileKey: 'odd.h5', items: [] }).then(plan => plan.items.map(i => i.path).sort())"),
              ['/links/alias/x', '/links/near', '/links/real/x'])

        print('\nin the tree')
        await ev("__open('/links', '/links/real', '/links/alias')")
        check('each link says where it leads', await ev('Object.fromEntries(__below("/links").map(p => [p, __says(p)]))'), LINKS)
        check('a dataset is no link because one of its name is, at the root', await ev("[__says('/x')[2], __says('/links/real/x')[2]]"), ['Link → /links/real/x', ''])
        check('what is below a link is there under its path', await ev("__below('/links/alias')"), ['/links/alias/x'])
        await ev("__open('/links/round')")
        check('one that leads back lists what it leads to', await ev("__below('/links/round').map(p => p.replace('/links/round', '/links'))"), list(LINKS))

        print('\nin the panel')
        said = {}
        for path in ('/links/near', '/links/alias', '/links/gone', '/links/away'):
            await ev(f'__select({json.dumps(path)})')
            said[path] = await ev("Object.fromEntries(Object.entries(__panel()).filter(([k]) => /Type$|Link|External/.test(k)))")
        check('where it leads, and what is there', said, {
            '/links/near': {'Soft Link': 'Target: real/x', 'Type': 'Dataset', 'Data Type': 'Float (64-bit)'},
            '/links/alias': {'Soft Link': 'Target: /links/real', 'Type': 'Group'},
            '/links/gone': {'Type': 'Broken Soft Link', 'Link Target': '/not/there (target not found)'},
            '/links/away': {'Type': 'External Link', 'External File': 'other.h5', 'External Path': '/x'},
        })
        await ev("__select('/links')")
        check('the group\'s contents count them', await ev("document.querySelector('#info .rb-contents .info-label').textContent.trim()"), 'Contents (3 groups, 1 dataset, 2 links)')

        print('\nsearched and merged, without going round for ever')
        await ev("__search('x')")
        await ev("__until(() => /^\\d/.test(document.getElementById('treeSearchCount').textContent))")
        found = await ev("[...document.querySelectorAll('#tree .tree-item.search-match')].map(r => r.dataset.path).sort()")
        check('a search finds each of its name once by every way that ends', found, ['/links/alias/x', '/links/real/x', '/types/fixed', '/x'])
        await ev("__search('')")
        await ev("(async () => { await ingestHdf5Buffer('copy.h5', loadedFileBuffers['odd.h5'].slice(0)); await updateTabs(true); await __shown(); })()")
        for mode, what in (('intersect', 'in both'), ('union', 'in either')):
            await ev(f"(async () => {{ document.querySelector('#treeModeContainer button[data-value=\"{mode}\"]').click(); await __wait(100); await __shown(); await __open('/links'); }})()")
            check(f'the tree of what is {what} has them', await ev('Object.fromEntries(__below("/links").map(p => [p, __says(p)]))'), LINKS)
        check('nothing on the console', complaints(page), [])
    finally:
        await close(bws, tid, page)


async def saved(page):
    """The file saved last: its name, and its bytes as base64."""
    await page.ev('__until(() => __saved.length)')
    return await page.ev('__saved.pop()')


def lines(b64):
    return base64.b64decode(b64).decode().rstrip('\n').split('\n')


def workbook():
    """test-excel.py's reader of workbooks."""
    spec = importlib.util.spec_from_file_location('test_excel', os.path.join(HERE, 'test-excel.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.Book


async def exports(bws):
    tid, page = await start(bws)
    ev = page.ev
    press = "(async (text) => { [...document.querySelectorAll('#info button')].find(b => b.textContent.includes(text)).click(); await __until(() => __saved.length); })"
    try:
        await ev("__open('/types', '/out')")

        print('\na dataset as CSV')
        for path, name, want in (
            ('/out/dose', 'odd_out_dose_data.csv', ['Time (years),1,2', '0,1,2', '10,3,4', '20,5,6']),
            ('/types/table', 'odd_types_table_data.csv', ['id,what,x', '1,wall,0.5', '2,"a ""b"", c",1.5']),
            ('/types/state', 'odd_types_state_data.csv', ['WET', 'DRY', 'DRY', 'ICE']),
            ('/types/big', 'odd_types_big_data.csv', ['9007199254740993', '-9223372036854775808']),
        ):
            await ev(f'__select({json.dumps(path)})')
            await ev(f"{press}('Download CSV')")
            got, data = await saved(page)
            check(path, [got, lines(data)], [name, want])

        print('\na chart as CSV')
        await ev("""(async () => { await __select('/out/a "quoted" name'); await __until(() => currentChartData && document.querySelector('.plotly-loading').style.display === 'none'); downloadChartData(); })()""")
        name, data = await saved(page)
        check('the quotes in a line\'s name are doubled', lines(data)[-3:], ['"a ""quoted"" name",0,1', '"a ""quoted"" name",10,2', '"a ""quoted"" name",20,3'])

        print('\na workbook')
        await ev("__select('/types/half')")
        await ev(f"{press}('Download Excel')")
        name, data = await saved(page)
        book = workbook()(data)
        cells = [v for sheet in book.cells.values() for v in sheet.values()]
        check('text that looks like a formula is in it as text', ['=1+1' in cells, '=cmd' in cells], [True, True])
        check('  and there is no formula in it', [n for n in book.zip.namelist() if n.startswith('xl/worksheets/') and re.search(rb'<f[ >/]', book.zip.read(n))], [])
        check('nothing on the console', complaints(page), [])
    finally:
        await close(bws, tid)


async def broken(bws):
    tid, page = await start(bws, load=())
    ev = page.ev
    fixture = lambda name: open(os.path.join(HERE, 'fixtures', name), 'rb').read()  # noqa: E731
    good, mat = fixture('odd.h5'), fixture('matlab-v73.mat')
    damaged = bytearray(good)
    damaged[96:2048] = bytes(1952)   # what the root group is in
    files = {
        'cut.h5': good[:5000],
        'short.h5': good[:30],
        'running.h5': fixture('unclosed.h5'),
        'damaged.h5': bytes(damaged),
        'empty.h5': b'',
        'text.h5': b'time,dose\n0,1\n',
        'cut.mat': mat[:20000],
    }
    says = {
        'cut.h5': 'It is cut short: 4.9 kB of 17.0 kB are there. A copy or a download that was broken off leaves such a file, and so does a program that has not finished writing it.',
        'short.h5': 'It is cut short: it ends before it has said how long it is.',
        'running.h5': 'The program that writes it has not closed it: it is still running, or it ended before it could. '
                      '(If it has ended, h5clear -s, which comes with HDF5, makes the file readable.)',
        'damaged.h5': 'It is damaged: HDF5 cannot read it. (HDF5 says: bad object header version number.)',
        'empty.h5': 'It is empty.',
        'text.h5': 'It is text, and holds no table of numbers. This page opens HDF5, NetCDF, MATLAB, NumPy, CSV, JSON, XML and Ecolego files, also packed with gzip or zip.',
    }
    told = lambda name: f'{name} could not be opened. {says[name]}'  # noqa: E731
    size = lambda text: re.sub(r'(\d+(\.\d)?) (kB|KB|KiB)', lambda m: f'{float(m[1]):.0f} kB', text)  # noqa: E731
    try:
        await ev('window.__bytes = {}; true')
        for name, data in {**files, 'good.h5': good}.items():
            await ev(f"(() => {{ __bytes[{json.dumps(name)}] = Uint8Array.from(atob({json.dumps(base64.b64encode(data).decode())}), c => c.charCodeAt(0)); return true; }})()")
        load = "(async (...names) => { __failed.length = 0; await openFiles(names.map(n => new File([__bytes[n]], n))); await __shown(); return [__failed.slice(), fileOrder.slice()]; })"

        print('\nfiles that cannot be opened')
        for name in says:
            got = await ev(f'{load}({json.dumps(name)})')
            check(f'{name}: refused, with the reason', [[size(t) for t in got[0]], got[1]], [[size(told(name))], []])
        got = await ev(f"{load}('cut.mat')")
        check('cut.mat, of MATLAB 7.3: refused in the same words', [[size(t) for t in got[0]], got[1]],
              [[size('cut.mat could not be opened. It is cut short: 19.5 kB of 102.8 kB are there. A copy or a download that was broken off '
                     'leaves such a file, and so does a program that has not finished writing it.')], []])
        check('the page is as it was: its start screen, and no file', await ev("[document.getElementById('rbStart').checkVisibility(), document.querySelectorAll('#tree .tree-item').length, document.querySelectorAll('.file-tab').length]"), [True, 0, 0])

        print('\nwith others')
        got = await ev(f"{load}('cut.h5', 'good.h5', 'running.h5')")
        check('the one that can be opened is', [len(got[0]), got[1]], [2, ['good.h5']])
        await ev("__until(() => document.querySelector('#tree .tree-item'))")
        check('  and is in the tree', await ev("__row('/types') !== null"))

        print('\nread a piece at a time')
        await ev("localStorage.setItem('kvot-rb-lazy', 'always'); closeFiles(fileOrder.slice())")
        for name in ('cut.h5', 'running.h5', 'damaged.h5'):
            got = await ev(f'{load}({json.dumps(name)})')
            check(f'{name}: the same words', [[size(t) for t in got[0]], got[1]], [[size(told(name))], []])
        got = await ev(f"{load}('good.h5')")
        check('a good one is opened after them', got, [[], ['good.h5']])
    finally:
        await ev("localStorage.removeItem('kvot-rb-lazy'); forgetAllRecent()")
        await close(bws, tid)


PARTS = {'types': types, 'links': links, 'exports': exports, 'broken': broken}


async def main():
    parts = sys.argv[1:] or list(PARTS)
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        for part in parts:
            await PARTS[part](bws)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
