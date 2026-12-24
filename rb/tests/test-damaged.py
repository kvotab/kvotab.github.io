#!/usr/bin/env python3
"""What a file is told of that is damaged, or that cannot be reached any more:
said wherever it is met, and never shown as an empty group, a list that is
short or values that are not there. What is sound in it is read as ever.

    read        the tree, the panel and the values: groups and datasets that
                cannot be opened, lists that are cut short, packed values,
                texts and attributes that cannot be read
    chart       what a chart leaves out, and its Total; the time points lost,
                a group's own or the file's; the same in an Excel export
    end         a file that says it ends before it does: read whole, said, and
                a mended copy of it saved
    merged      the common and the combined tree of a damaged and a sound file
    compare     the two compared: nothing damaged is called missing
    send        a selection handed over: what is left out of it is named
    compressed  packed in a way no reader knows; a decompressor that cannot be
                fetched is asked for again
    reach       a large file changed or removed on the disk while it is open,
                and a group that cannot be fetched: fetched when it can be,
                and not called damaged
    quiet       nothing of the sort is said of sound files, many questions do
                no harm, and the three readers hear HDF5 by the same code

What can be is done twice: with the file in memory, and read a piece at a time
as a large one is. Reads rb/tests/fixtures/whole.h5 and damage.json
(make-damaged.py). Start the server and the browser as in README.md, then

    python3 rb/tests/test-damaged.py [part ...]

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import io
import json
import os
import re
import sys
import urllib.request

import openpyxl
import websockets

from driver import damaged, open_page

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURES = os.path.join(HERE, 'fixtures')
failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


HELPERS = r"""(async () => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  // What `is` gives, when it is what is wanted, or after so many seconds
  window.__till = async (is, want, secs = 10) => {
    await __until(() => JSON.stringify(is()) === JSON.stringify(want), secs);
    return is();
  };
  const tree = document.getElementById('tree');
  window.__shown = () => __until(() => !_updateTabsDebounceTimer && tree.getAttribute('aria-busy') !== 'true' && document.getElementById('fileLoadTicker').hidden);
  window.__row = (path) => findTreeItem(path, { root: tree });
  window.__bytes = {};
  window.__put = (name, base64) => { __bytes[name] = Uint8Array.from(atob(base64), c => c.charCodeAt(0)); return true; };
  // Files opened in place of those there are, by the way files from the disk go
  window.__openFiles = async (...names) => {
    await closeFiles(fileOrder.slice());
    await openFiles(names.map(name => new File([__bytes[name]], name)));
    await __shown();
    return fileOrder.map(name => [name, !!lazyStateOf(loadedFiles[name])]);
  };
  window.__openGroups = async () => {
    for (let depth = 0; depth < 4; depth++) {
      for (const row of [...tree.querySelectorAll('.tree-item.group[aria-expanded="false"]')]) await setGroupOpen(row, true);
    }
    await __shown();
  };
  // The rows of what cannot be read, and what stands in the tree in place of rows
  window.__odd = () => [...tree.querySelectorAll('.tree-item, .tree-note')]
    .filter(r => r.matches('.tree-note, .damaged, .broken-link'))
    .map(r => (r.matches('.tree-note') ? [r.parentElement.previousElementSibling.dataset.path, r.textContent] : [r.dataset.path, r.querySelector('.tree-meta').textContent]));
  window.__below = (path) => [...__row(path).nextElementSibling.children].filter(e => e.matches('.tree-item')).map(e => e.dataset.path.split('/').pop());
  window.__select = async (path, fileKey = null) => {
    const row = __row(path);
    putSelection({ mode: row && row.classList.contains('group') ? 'group' : 'single', items: [{ path, fileKey }] });
    await __until(() => {
      const at = document.querySelector('#info .info-section .info-content');
      return at && at.textContent.trim() === path && !document.querySelector('#info .loading');
    });
  };
  // The panel's parts, those whose label begins so: label, text
  window.__panel = (...labels) => [...document.querySelectorAll('#info .info-section')]
    .map(s => [s.querySelector('.info-label').firstChild.textContent.trim(), s.querySelector('.info-content').innerText.trim()])
    .filter(([label]) => labels.some(l => label.startsWith(l)));
  window.__attributes = () => Object.fromEntries([...document.querySelectorAll('#info .attrs-table:not(.rb-contents-table) .attrs-row')].map(r => [...r.children].map(c => c.innerText.trim())));
  // The chart: its lines with the greatest value of each, the y axis's title, and the note above it; without one the note alone
  window.__chart = () => {
    const note = document.getElementById('chartLeftOut');
    const said = note.hidden ? '' : note.innerText;
    if (!document.getElementById('plotlyChartContainer').classList.contains('visible')) return [[], '', said];
    const plot = document.getElementById('plotlyChart');
    return [(plot.data || []).map(t => [t.name, Math.round(1000 * t.y.reduce((most, y) => Math.max(most, y))) / 1000]), ((((plot.layout || {}).yaxis || {}).title || {}).text || ''), said];
  };
  window.__told = [];
  { const was = notifyUser; notifyUser = (text, ...rest) => { __told.push(text); return was(text, ...rest); }; }
  { const was = reportFailure; reportFailure = (what, err, how, ...rest) => { __told.push(`${how && how.userMessage} (${err && err.message})`); return was(what, err, how, ...rest); }; }
  window.__saved = [];
  const caught = async (what, name) => {
    const bytes = new Uint8Array(await (what instanceof Blob ? what : (await fetch(what))).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    __saved.push([name, btoa(text)]);
  };
  saveFileAs = caught;
  XlsxWriter.prototype.saveAs = async function (name) { await caught(await this.save(), name); };
  await waitForH5Wasm();
  return true;
})()"""


async def start(bws, lazy, files):
    """A page, and in it these files' bytes by their names; `lazy`: files are read a piece at a time, whatever their size."""
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof openFiles === 'function' && typeof putSelection === 'function' && !!window.h5wasm") is True:
            break
        await asyncio.sleep(0.1)
    await page.ev("localStorage.setItem('kvot-rb-lazy', 'always')" if lazy else "localStorage.removeItem('kvot-rb-lazy')")
    await page.ev(HELPERS)
    for name, data in files.items():
        await page.ev(f'__put({json.dumps(name)}, {json.dumps(base64.b64encode(data).decode())})')
    return tid, page


async def close(bws, tid, page):
    await page.ev("localStorage.removeItem('kvot-rb-lazy'); forgetAllRecent()")
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


def fixture(name):
    with open(os.path.join(FIXTURES, name), 'rb') as f:
        return f.read()


async def till(page, label, js, want, secs=10):
    check(label, await page.ev(f'__till(() => ({js}), {json.dumps(want)}, {secs})'), want)


def both_ways(part):
    """A part done with the files in memory and read a piece at a time."""
    async def twice(bws):
        for lazy in (False, True):
            print(f'\n{part.__name__}, {"read a piece at a time" if lazy else "in memory"}')
            await part(bws, lazy)
    return twice


THERE = 'the file is damaged there'
CUT = ['Ac-227', 'Am-241', 'C-14', 'Ca-41', 'Cl-36', 'Cm-244', 'Co-60', 'Cs-135']   # what can be listed of /Cut


async def read(bws, lazy):
    tid, page = await start(bws, lazy, {'damaged.h5': damaged('damaged')})
    ev = page.ev
    try:
        check('it opens', await ev("__openFiles('damaged.h5')"), [['damaged.h5', lazy]])
        await ev('__openGroups()')
        await till(page, 'the tree says what cannot be opened, or listed', '__odd()', [
            ['/Below/Names', f'What it holds cannot be listed: {THERE}.'],
            ['/Cut', f'The rest cannot be listed: {THERE}.'],
            ['/Header', 'cannot be read'], ['/Release/Ni-59', 'cannot be read'], ['/time_far', 'cannot be read'],
            ['/to Header', 'cannot be read'], ['/to nowhere', 'broken link']])
        check('  and has the rows of what can', await ev("[__below('/Cut'), __below('/Release'), __below('/Sound')]"), [CUT, ['C-14', 'Cs-137', 'I-129', 'Ni-59'], ['C-14', 'Cs-137', 'I-129', 'Ni-59']])
        check('  the damaged ones for a screen reader too', await ev("__row('/Header').getAttribute('aria-label') || __row('/Header').innerText.replace(/\\s+/g, ' ').trim()"), 'Header cannot be read')

        await ev("__select('/')")
        check('the file: how many of what it holds are damaged', await ev("__panel('Contents').map(([label]) => label)"), ['Contents (7 groups, 6 datasets, 1 link, 3 damaged)'])
        await ev("__select('/Header')")
        check('a group that cannot be opened is none, nor a dataset', await ev("__panel('Type', 'Damaged', 'Contents', 'Attributes', 'Values')"), [
            ['Type', 'Not known: it cannot be read'],
            ['Damaged', f'It cannot be opened: {THERE}. (HDF5 says: bad object header version number.) What the file holds elsewhere is read as it should be.']])
        await ev("__select('/to Header')")
        check('a link to one says where it leads', await ev("[__row('/to Header').querySelector('.link-badge').title, __panel('Damaged').length]"), ['Link → /Header', 1])
        await ev("__select('/Below/Names')")
        check('a group that lists nothing', await ev("[__panel('Contents')[0][0], document.querySelector('#info .rb-unlisted').innerText]"),
              ['Contents (cannot be listed)', f'What it holds cannot be listed: {THERE}. (HDF5 says: wrong B-tree signature.)'])
        await ev("__select('/Cut')")
        check('one whose list is cut short', await ev("[__panel('Contents')[0][0], document.querySelector('#info .rb-unlisted').innerText]"),
              ['Contents (8 datasets, and what cannot be listed)', f'The rest of what it holds cannot be listed: {THERE}. (HDF5 says: bad symbol table node signature.)'])

        for path, why in (('/packed', 'filter returned failure during read'), ('/texts', 'bad global heap collection signature'), ('/lists', 'bad global heap collection signature')):
            await ev(f'__select({json.dumps(path)})')
            check(f'{path}: its values cannot be read', await ev("__panel('Values', 'Data Preview')"), [['Values', f'They cannot be read: {THERE}. (HDF5 says: {why}.)']])
        await ev("__select('/about')")
        check('a list of attributes that cannot be read', await ev("[__panel('Attributes'), document.querySelectorAll('#info .rb-values tbody tr').length]"),
              [[['Attributes', f'They cannot be read: {THERE}. (HDF5 says: bad version number for attribute message.)']], 3])
        await ev("__select('/Unsaid/C-14')")
        check('one attribute that cannot', await ev('__attributes()'), {'unit': f'(cannot be read: {THERE})'})
        await ev("__select('/Release')")
        check('one member damaged, and the rest of the group is told of', await ev("[__panel('Contents')[0][0], __attributes().unit]"), ['Contents (3 datasets, 1 damaged)', 'Bq/year'])
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await close(bws, tid, page)


async def chart(bws, lazy):
    tid, page = await start(bws, lazy, {'damaged.h5': damaged('damaged'), 'timeless.h5': damaged('timeless')})
    ev = page.ev
    note = f'Not in the chart: Ni-59 and I-129, which cannot be read: {THERE}. The Total is the sum of the others.'
    try:
        await ev("__openFiles('damaged.h5')")
        await ev("__select('/Release')")
        got = await ev("__until(() => __chart()[0].length && __chart()[2]).then(() => __chart())")
        check('the chart leaves out what cannot be read, and says so', [got[0], got[1], sorted(re.findall(r'[A-Z][a-z]?-\d+', got[2])), got[2].replace('I-129 and Ni-59', 'Ni-59 and I-129')],
              [[['Total', 3], ['C-14', 1], ['Cs-137', 2]], 'Release (Bq/year)', ['I-129', 'Ni-59'], note])
        await ev('__saved.length = 0; downloadChartDataAsExcel()')
        await ev('__until(() => __saved.length)')
        book = openpyxl.load_workbook(io.BytesIO(base64.b64decode((await ev('__saved[0]'))[1])))
        cells = [str(c.value) for sheet in book for row in sheet.iter_rows() for c in row if c.value is not None]
        check('  and so does its Excel export', [c for c in cells if 'Not in the chart' in c], [got[2]])
        await ev("__select('/Sound')")
        await till(page, 'the next chart has no such note', '__chart()', [[['Total', 10], ['C-14', 1], ['Cs-137', 2], ['I-129', 3], ['Ni-59', 4]], 'Sound (Bq/year)', ''])
        await ev("__select('/Cut')")
        await till(page, 'a group whose list is cut short', '__chart()', [[['Total', 36]] + [[name, k + 1] for k, name in enumerate(CUT)], 'Cut (Bq/year)',
                   f'Not in the chart: what else Cut holds, which cannot be listed: {THERE}. The Total is the sum of the others.'])
        await ev("__openGroups()")
        await ev("__select('/Below/Names')")
        await till(page, 'one that lists nothing', '__chart()', [[], '', f'No chart: what Names holds cannot be listed: {THERE}.'])
        await ev("__select('/Release/I-129')")
        await till(page, 'one dataset', '__chart()', [[], '', f'No chart: I-129 cannot be read: {THERE}.'])
        await ev("__select('/far')")
        await till(page, "a group whose own time points are lost is not drawn over the file's", '__chart()', [[], '', f'No chart: the time points (/time_far) cannot be read: {THERE}.'])
        await ev("__select('/Unsaid/C-14')")
        await till(page, 'a unit that cannot be read is no title of an axis', '__chart()', [[['C-14', 1]], 'Value', ''])

        await ev("__openFiles('timeless.h5')")
        for path in ('/Sound', '/Sound/C-14'):
            await ev(f'__select({json.dumps(path)})')
            await till(page, f"the file's time points lost: {path}", '__chart()', [[], '', f'No chart: the time points (/time) cannot be read: {THERE}.'])
        await ev("__select('/far')")
        await till(page, '  a group with its own is drawn', '__chart()', [[['Total', 10], ['C-14', 1], ['Cs-137', 2], ['I-129', 3], ['Ni-59', 4]], 'far (Bq/year)', ''])
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await close(bws, tid, page)


async def end(bws, lazy):
    whole = fixture('whole.h5')
    tid, page = await start(bws, lazy, {'unfinished.h5': damaged('unfinished'), 'running.h5': fixture('unclosed.h5')})
    ev = page.ev
    size = lambda text: re.sub(r'(\d+(\.\d)?) (kB|KB|KiB)', lambda m: f'{float(m[1]):.0f} kB', text)  # noqa: E731
    try:
        await ev("__openFiles('unfinished.h5')")
        check('its reader is told, once', [size(t) for t in await ev('__told')],
              ['unfinished.h5 says that it ends before it does: 62 kB of its 64 kB. All of it is read here, but not by other programs: its own row in the tree tells more.'])
        await ev('__openGroups()')
        check('nothing in it is damaged', await ev('__odd()'), [['/to nowhere', 'broken link']])
        await ev("__select('/Last')")
        await till(page, '  what was written last is there', '__chart()', [[['Total', 3], ['C-14', 1], ['Cs-137', 2]], 'Last (Bq/year)', ''])
        await ev("__select('/')")
        told = await ev("__panel('It ends later than it says')")
        check('the panel tells what it is', [len(told), size(told[0][1])[:52] if told else ''], [1, 'It says that it ends after 62 kB, and is 64 kB long.'])
        await ev("(() => { __saved.length = 0; document.querySelector('.rb-save-mended').click(); return 1; })()")
        await ev('__until(() => __saved.length)')
        name, copy = (await ev('__saved'))[0]
        check('a mended copy is the file as it should be', [name, base64.b64decode(copy) == whole], ['unfinished.h5', True])
        await ev("(() => { __bytes['mended.h5'] = Uint8Array.from(atob(__saved[0][1]), c => c.charCodeAt(0)); __told.length = 0; return 1; })()")
        await ev("__openFiles('mended.h5')")
        await ev("__select('/')")
        check('  which opens without a word', await ev("[__told, __panel('It ends later than it says')]"), [[], []])
        check('a file with a sum over its beginning is left as it is', await ev("(() => { const own = __bytes['running.h5'].slice(); const end = raiseHdf5End(own.buffer, own.length + 1000); return [end, own.every((b, i) => b === __bytes['running.h5'][i])]; })()"), [None, True])
        check('nothing went wrong meanwhile', page.logs, [])
    finally:
        await close(bws, tid, page)


async def merged(bws, lazy):
    tid, page = await start(bws, lazy, {'damaged.h5': damaged('damaged'), 'whole.h5': fixture('whole.h5')})
    ev = page.ev
    note = f'Not all that it holds in damaged.h5 can be listed: {THERE}.'
    # (under a link of a file that is read a piece at a time there are no rows in a merged tree)
    everywhere = [['/Below/Names', note], ['/Cut', note], ['/Header', note]] + ([] if lazy else [['/to Header', note]])
    try:
        for files in (('damaged.h5', 'whole.h5'), ('whole.h5', 'damaged.h5')):
            print(f'  {files[0]} first')
            await ev(f'__openFiles(...{json.dumps(files)})')
            for mode, notes, cut in (('intersect', [['/Cut', note]], 8), ('union', everywhere, 20)):
                await ev(f"""(() => {{ document.querySelector('button[data-value="{mode}"]').click(); return 1; }})()""")
                await ev('__shown()')
                await ev('__openGroups()')
                await till(page, f'{mode}: where the damaged file does not say all', "__odd().filter(([, text]) => text.startsWith('Not all'))", notes)
                check('  and nothing is called empty', await ev("__odd().filter(([, text]) => text === '(empty)')"), [])
                check('  the rows are of the sound one', await ev("[__below('/Cut').length, __row('/Release/I-129') !== null]"), [cut, True])
                if mode == 'union':
                    check('  and of the group that the damaged one lists nothing of', await ev("__below('/Below/Names').length"), 3)
        await ev("""(() => { document.querySelector('button[data-value="separated"]').click(); return 1; })()""")
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await close(bws, tid, page)


async def compare(bws, lazy):
    tid, page = await start(bws, lazy, {'damaged.h5': damaged('damaged'), 'whole.h5': fixture('whole.h5')})
    ev = page.ev
    try:
        await ev("__openFiles('whole.h5', 'damaged.h5')")
        await ev("""(async () => {
          const done = () => __until(() => _comparison && _comparison.state !== 'running');
          openComparison([{ fileKey: 'whole.h5', base: '/' }, { fileKey: 'damaged.h5', base: '/' }]);
          await done();
          // (of large files it asks first, since all of them has to be read)
          if (_comparison.state === 'ready') { startComparison(_comparison.sides, true); await done(); }
          window.__rows = (tab) => { document.getElementById('compareTab-' + tab).click(); return [...document.querySelectorAll('#comparePanel tbody tr')].map(r => [...r.children].slice(0, 2).map(c => ([...c.children].length ? [...c.children].map(x => x.textContent).filter(Boolean) : [c.textContent]).join(' | '))); };
          return 1;
        })()""")
        unread = lambda what: f'not read | damaged.h5: {what}'  # noqa: E731
        lost = unread(f'its values cannot be read, {THERE}')
        listed = unread(f'not all that it holds can be listed, {THERE}')
        got = await ev("__rows('values')")
        check('what cannot be read is said not to have been', sorted(got), sorted([
            ['Names | Below', listed], ['Cut', listed], ['Header', unread('damaged')], ['I-129 | Release', lost], ['Ni-59 | Release', unread('damaged')],
            ['lists', lost], ['packed', lost], ['texts', lost], ['time_far', unread('damaged')], ['to Header', unread('damaged')]]))
        check('nothing is said to be in one only', await ev("__rows('only')"), [])
        check('attributes that cannot be read', sorted(row[0] for row in await ev("__rows('attributes')")), ['All of them | about', 'note | texts', 'unit | Unsaid/C-14'])
        said = await ev("document.querySelector('.rb-compare-status').textContent")
        check('what varies over lost time points is compared in order', '/time_far in damaged.h5 cannot be read, so what varies over it is compared value by value, in order.' in said)
        check('  and nothing differs', ', 0 that differ.' in said)
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await close(bws, tid, page)


async def send(bws, lazy):
    tid, page = await start(bws, lazy, {'damaged.h5': damaged('damaged'), 'also.h5': damaged('damaged')})
    ev = page.ev
    try:
        await ev("__openFiles('damaged.h5')")
        await ev("""(() => { window.__pack = async (path) => {
          const payload = { mode: 'groups', items: fileOrder.map(fileKey => ({ path, fileKey })) };
          const plan = await rbPlanFetched(payload);
          const pack = plan.items.length ? await rbBuildPackage(plan, 10, () => {}) : { notes: plan.skipped };
          if (!pack.buffer) return [pack.notes, [], ''];
          const { FS, File } = window.h5wasm;
          FS.writeFile('/pack.h5', new Uint8Array(pack.buffer));
          const f = new File('/pack.h5', 'r'), names = [];
          const walk = (g, at) => { for (const k of g.keys()) { const n = g.get(k); if (n.keys) walk(n, `${at}/${k}`); else names.push(`${at}/${k}`); } };
          walk(f, '');
          const said = f.attrs.description && f.attrs.description.value;
          f.close(); FS.unlink('/pack.h5');
          return [pack.notes, names, said];
        }; return 1; })()""")
        lost = lambda path: f'{path}: it cannot be read, {THERE}'  # noqa: E731
        notes, names, said = await ev("__pack('/Release')")
        check('what is left out is named', [sorted(notes), names, said], [[lost('/Release/I-129'), lost('/Release/Ni-59')], ['/Release/C-14', '/Release/Cs-137', '/time'],
              f'2 datasets sent from the Data Browser. Left out: {lost("/Release/Ni-59")}; {lost("/Release/I-129")}.'])
        notes, names, said = await ev("__pack('/Cut')")
        check('  the rest of a list', [notes, names], [[f'/Cut: not all that it holds can be listed, {THERE}'], [f'/Cut/{name}' for name in CUT] + ['/time']])
        notes, names, said = await ev("__pack('/Below/Names')")
        check('  a group that lists nothing', [notes, names], [[f'/Below/Names: not all that it holds can be listed, {THERE}'], []])
        notes, names, said = await ev("__pack('/Below')")
        check('    also where it is one of those in the group sent', [notes, names], [[f'/Below/Names: not all that it holds can be listed, {THERE}'], []])
        notes, names, said = await ev("__pack('/far')")
        check('  the time points', [notes, names], [[lost('/time_far')], ['/far/C-14', '/far/Cs-137', '/far/I-129', '/far/Ni-59']])
        notes, names, said = await ev("__pack('/Unsaid')")
        check('  an attribute', [notes, names], [[f'/Unsaid/C-14: its attribute unit cannot be read, {THERE}'], ['/Unsaid/C-14', '/time']])
        await ev("__openFiles('damaged.h5', 'also.h5')")
        got = [(await ev(f"__pack('{path}')"))[:2] for path in ('/Release', '/Cut', '/far', '/Unsaid')]
        both = lambda words: [words('also.h5'), words('damaged.h5')]  # noqa: E731
        check('of two files, which of them it is in', [sorted(notes) for notes, names in got], [
            both(lambda name: lost(f'/Release/I-129 in {name}')) + both(lambda name: lost(f'/Release/Ni-59 in {name}')),
            both(lambda name: f'/Cut in {name}: not all that it holds can be listed, {THERE}'),
            both(lambda name: lost(f'/time_far in {name}')),
            both(lambda name: f'/Unsaid/C-14 in {name}: its attribute unit cannot be read, {THERE}')])
        check('  each with what can be read of it', got[0][1], [f'/{name}/Release/{nuclide}' for name in ('also.h5', 'damaged.h5') for nuclide in ('C-14', 'Cs-137')] + ['/time'])
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await close(bws, tid, page)


# The page and its workers with the way to the decompressors shut, until they are told that it is open again
SHUT = r"""(() => {
  const Own = Worker, made = [];
  window.Worker = function (url) {
    const at = JSON.stringify(new URL(url, location.href).href);
    const worker = new Own(URL.createObjectURL(new Blob([`
      const own = self.fetch.bind(self);
      let shut = true;
      self.addEventListener('message', (e) => { if (e.data && e.data.open) { shut = false; e.stopImmediatePropagation(); } });
      self.fetch = (what, how) => (shut && /libH5Z/.test(what) ? Promise.reject(new TypeError('no way there')) : own(what, how));
      importScripts(${at});`], { type: 'text/javascript' })));
    made.push(worker);
    return worker;
  };
  const own = window.fetch.bind(window);
  let shut = true;
  window.fetch = (what, how) => (shut && /libH5Z/.test(what) ? Promise.reject(new TypeError('no way there')) : own(what, how));
  window.__openWay = () => { shut = false; made.forEach(worker => worker.postMessage({ open: true })); return true; };
  return true;
})()"""


async def compressed(bws, lazy):
    tid, page = await start(bws, lazy, {'strange.h5': damaged('strange'), 'lzf.h5': fixture('lzf.h5')})
    ev = page.ev
    unknown = 'the page cannot unpack this kind of compression (special)'
    try:
        await ev(SHUT)
        await ev("__openFiles('strange.h5')")
        await ev("__select('/Release')")
        await till(page, 'packed in a way that no reader knows: not called damaged', '__chart()', [[['Total', 8], ['C-14', 1], ['I-129', 3], ['Ni-59', 4]], 'Release (Bq/year)',
                   f'Not in the chart: Cs-137, which cannot be read: {unknown}. The Total is the sum of the others.'])
        await ev("__openGroups()")
        await ev("__select('/Release/Cs-137')")
        check('  nor in the panel', await ev("__panel('Values')"), [['Values', f"They cannot be read: {unknown}. (HDF5 says: required filter 'special' is not registered.)"]])

        await ev("__openFiles('lzf.h5')")
        await ev('__openGroups()')
        path = await ev("[...document.querySelectorAll('#tree .tree-item.dataset')].map(r => r.dataset.path).find(p => { const e = FileService.get(loadedFiles['lzf.h5'], p); const s = lazyStateOf(e); return (s ? s.known(p).filters : e.filters.map(f => f.id)).includes(32000); })")
        await ev(f'__select({json.dumps(path)})')
        said = await ev("__panel('Values', 'Data Preview').map(([, text]) => text.slice(0, 90)).join() + __told.join(' ')")
        check('a decompressor that cannot be fetched', [w in said for w in ('lzf decompressor could not be loaded', 'annot be read')], [True, True])
        await ev('__openWay()')
        await ev("__select('/')")
        await ev(f'__select({json.dumps(path)})')
        check('  is asked for again, and then the values are there', await ev("__until(() => document.querySelectorAll('#info .rb-values tbody tr').length > 3, 20)"))
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning' and 'rbInstallPlugin' not in m], [])
    finally:
        await close(bws, tid, page)


# A file of some 20 MB on the browser's own disk: three groups of four series, `by` the peak of the first of each
LARGE = r"""(async () => {
  window.__large = async (by) => {
    const { FS, File } = window.h5wasm;
    const f = new File('/large.h5', 'w'), n = 200000;
    const t = Float64Array.from({ length: n }, (_, i) => i);
    f.create_dataset({ name: 'time', data: t, dtype: '<d' });
    for (const name of ['first', 'second', 'third']) {
      const g = f.create_group(name);
      for (const [k, v] of [['IndexLists', 'Radionuclides'], ['time_dependent', 'TRUE'], ['unit', 'Bq/year']]) g.create_attribute(k, v);
      ['C-14', 'Cs-137', 'I-129', 'Ni-59'].forEach((member, k) => g.create_dataset({ name: member, data: t.map(v => by * (k + 1) * Math.exp(-(((v - 1e5) / 3e4) ** 2))), dtype: '<d' }));
    }
    f.flush(); f.close();
    const bytes = FS.readFile('/large.h5').slice();
    FS.unlink('/large.h5');
    return bytes;
  };
  // Written until its date is another: in Safari's engine a date is whole seconds. (There a file's size and date are read
  // when they are first asked for: so before it is written.)
  window.__onDisk = async (name, by) => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    const { size, lastModified } = await handle.getFile(), bytes = await __large(by);
    for (;;) {
      const out = await handle.createWritable();
      await out.write(bytes);
      await out.close();
      if (!size || (await handle.getFile()).lastModified !== lastModified) return handle;
      await __wait(100);
    }
  };
  const root = await navigator.storage.getDirectory();
  for await (const name of root.keys()) await root.removeEntry(name, { recursive: true });
  return true;
})()"""
# A file of so many groups that HDF5, which goes through them all by name to open it, has let go of what it read of First
# and Last when it is through More. The two lie at the two ends of the file, and Last is what is read last of it. The
# reader keeps one block of the file and not 64: to look into First it has to go to the disk again.
MANY = r"""(async () => {
  const { FS, File } = window.h5wasm;
  const f = new File('/many.h5', 'w');
  f.create_group('First').create_dataset({ name: 'C-14', data: [1, 2], dtype: '<d' });
  const more = f.create_group('More');
  for (let i = 0; i < 6000; i++) more.create_group('g' + i).create_dataset({ name: 'C-14', data: [i, i + 1], dtype: '<d' });
  f.create_group('Last');
  f.flush(); f.close();
  const bytes = FS.readFile('/many.h5').slice();
  FS.unlink('/many.h5');
  await closeFiles(fileOrder.slice());
  __told.length = 0;
  window.__large = async () => bytes;
  const code = await (await fetch('./rb/js/rb-lazy-worker.js')).text(), blocks = 'const KEEP_BYTES = 64 * BLOCK;';
  if (code.split(blocks).length !== 2) return 'the number of blocks is not where it was';
  const url = URL.createObjectURL(new Blob([code.replace(blocks, 'const KEEP_BYTES = BLOCK;')], { type: 'text/javascript' })), Own = window.Worker;
  if (_rbLazyWorker) _rbLazyWorker.terminate();
  _rbLazyWorker = null;
  window.Worker = function () { return new Own(url); };
  try { rbLazyWorker(); } finally { window.Worker = Own; }
  const handle = await __onDisk('many.h5');
  await openFiles([await handle.getFile()], [handle]);
  await __shown();
  await __onDisk('many.h5');
  return Object.keys(loadedFiles);
})()"""
PEAKS = [['Total', 10], ['C-14', 1], ['Cs-137', 2], ['I-129', 3], ['Ni-59', 4]]


async def reach(bws):
    print('\nreach')
    tid, page = await start(bws, True, {'whole.h5': fixture('whole.h5')})
    ev = page.ev
    gone = 'the file on the disk is no longer as it was when it was opened'
    lost = [[], '', f'No chart: C-14, Cs-137, I-129 and Ni-59 cannot be read: {gone}.']
    marked = "[...document.querySelectorAll('.file-tab-again')].length"
    try:
        await ev(LARGE)
        for handle in (True, False):
            print('  a file that the page can ask for again' if handle else '  a file alone, as Safari and Firefox give it')
            await ev(f"""(async () => {{ await closeFiles(fileOrder.slice()); __told.length = 0;
              window.__handle = await __onDisk('large.h5', 1);
              await openFiles([await __handle.getFile()], {'[__handle]' if handle else '[]'}); await __shown(); }})()""")
            await ev("__select('/first')")
            await till(page, 'it is read', '__chart()', [PEAKS, 'first (Bq/year)', ''])
            await ev("(async () => { await __onDisk('large.h5', 5); })()")
            await ev("__select('/second')")
            await till(page, 'written anew, no more of it can be read, and that is said', '__chart()', lost)
            await till(page, '  once, with what to do', '__told', [
                'large.h5 has changed on the disk since it was opened. What is shown is what it held before, and no more of it can be read: the ↻ in its box reads it as it is now.' if handle else
                'large.h5 has been changed, moved or removed on the disk since it was opened. What is shown is what it held before, and no more of it can be read: open it again.'])
            check('  the ↻ is there' if handle else '  without a ↻, which could not', await ev(marked), 1 if handle else 0)
            await ev("__select('/third')")
            await till(page, '  the same of the rest of it', '__chart()', lost)
            await ev('__wait(300)')
            check('    and not told again', await ev('__told.length'), 1)
            await ev("__select('/first')")
            await till(page, '  what was read before still is', '__chart()', [PEAKS, 'first (Bq/year)', ''])
            if handle:
                await ev("(async () => { document.querySelector('.file-tab-again').click(); await __shown(); })()")
                await till(page, '  and it reads it: the same group, as it is now', '__chart()', [[[name, 5 * peak] for name, peak in PEAKS], 'first (Bq/year)', ''], 20)
                await ev("__told.length = 0; __select('/second')")
                await till(page, '  and the rest of it', '[__chart()[0], __told]', [[[name, 5 * peak] for name, peak in PEAKS], []])
                await ev("(async () => { await (await navigator.storage.getDirectory()).removeEntry('large.h5'); await __select('/third'); })()")
                await till(page, '  removed from the disk', '__told', ['large.h5 is no longer where it was. What is shown is what it held before, and no more of it can be read.'])

        print('  a group that cannot be fetched')
        await ev("__openFiles('whole.h5')")
        await ev("""(() => { const state = lazyStateOf(loadedFiles['whole.h5']), own = state.call;
          window.__shut = 'could not be read over the network: the connection failed';
          state.call = async (cmd, args) => { if (__shut && cmd === 'group') throw new Error(__shut); return own(cmd, args); };
          return 1; })()""")
        await ev("setGroupOpen(__row('/Sound'), true)")
        await till(page, 'the tree does not call it empty', '__odd().slice(0, 1)', [['/Sound', 'What it holds cannot be listed: the connection failed.']])
        await ev("__select('/Sound')")
        check('  nor the panel', await ev("[__panel('Contents')[0][0], document.querySelector('#info .rb-unlisted').innerText]"), ['Contents (cannot be listed)', 'What it holds cannot be listed: the connection failed.'])
        await till(page, '  nor the chart', '__chart()', [[], '', 'No chart: what Sound holds cannot be listed: the connection failed.'])
        await ev("(async () => { __shut = ''; await setGroupOpen(__row('/Sound'), false); await setGroupOpen(__row('/Sound'), true); })()")
        check('opened again, it is fetched again', await ev("[__below('/Sound'), __odd().filter(([path]) => path === '/Sound')]"), [['C-14', 'Cs-137', 'I-129', 'Ni-59'], []])
        await ev("(async () => { await __select('/'); await __select('/Sound'); })()")
        await till(page, '  and drawn', '__chart()', [PEAKS, 'Sound (Bq/year)', ''])
        check('a request that was refused', await ev("whyUnread(new Error('could not be read over the network: HTTP 403 (rateLimitExceeded)'))"), 'the server answered HTTP 403 (rateLimitExceeded)')

        print('  a group whose records are read again, in a file of thousands of them')
        check('it is open, and changed on the disk', await ev(MANY), ['many.h5'])
        await ev("setGroupOpen(__row('/First'), true)")
        await till(page, 'the group is not called damaged', '__odd()', [['/First', f'What it holds cannot be listed: {gone}.']])
        check('  and what the matter is, is said', await ev("__told.map(words => words.split('. ')[0])"), ['many.h5 has changed on the disk since it was opened'])
        check('nothing went wrong meanwhile', [m for kind, m in page.logs if kind != 'warning'], [])
    finally:
        await ev("""(async () => { const root = await navigator.storage.getDirectory();
          for (const name of ['large.h5', 'many.h5']) try { await root.removeEntry(name); } catch (e) { /* gone already */ } })()""")
        await close(bws, tid, page)


def shared_code(path):
    """What hears HDF5 in one of the three readers, but for how it is made known to the rest of its file."""
    with open(os.path.join(HERE, '..', '..', path)) as f:
        text = f.read()
    parts = [re.search(pattern, text, re.S | re.M) for pattern in (
        r'^/\*\* The functions of h5wasm\'s module.*?^\}$', r'^/\*\*\n \* What HDF5 says is wrong:.*?^\}$')]
    return [m and m.group(0) for m in parts]


async def quiet(bws, lazy):
    # (a MAT-file is made into HDF5 in memory, whatever its size)
    sound = {name: fixture(name) for name in ('whole.h5', 'odd.h5', 'sample-a.h5', 'lzf.h5', '../prob-fixture.h5', *(() if lazy else ('matlab-v73.mat',)))}
    tid, page = await start(bws, lazy, sound)
    ev = page.ev
    try:
        for name in sound:
            await ev('(() => { __told.length = 0; return 1; })()')
            await ev(f'__openFiles({json.dumps(name)})')
            await ev('__openGroups()')
            got = await ev("""(async () => {
              const said = [];
              const rows = [...document.querySelectorAll('#tree .tree-item')];
              for (const row of rows) {
                await __select(row.dataset.path);
                const words = document.getElementById('info').innerText + ' ' + document.getElementById('chartLeftOut').textContent;
                if (/cannot be (read|listed|opened)|damaged|HDF5 says/.test(words)) said.push([row.dataset.path, words.match(/.{0,60}(cannot be (read|listed|opened)|damaged|HDF5 says).{0,60}/)[0]]);
              }
              return [rows.length > 3, said, __odd().filter(([, text]) => !['broken link', '(empty)'].includes(text)), __told];
            })()""")
            check(f'{os.path.basename(name)}: nothing in it is said to be damaged', got, [True, [], [], []])
        check('nothing on the console', page.logs, [])
        if not lazy:
            await ev("__openFiles('whole.h5')")
            check('twenty thousand questions for what is not there do no harm', await ev("""(() => {
              const file = loadedFiles['whole.h5'], group = file.get('/Sound');
              for (let i = 0; i < 20000; i++) if (unreadAttributes(group)) return 'at ' + i;
              return Math.max(...file.get('/Sound/Ni-59').value);
            })()"""), 4)
            check('h5wasm has each function that is listened to', await ev("HDF5_READS.filter(name => typeof window.h5wasm.Module[name] !== 'function')"), [])
            code = {path: shared_code(path) for path in ('rb/js/rb-utils.js', 'rb/js/rb-lazy-worker.js', 'rb-vscode/src/reader.mjs')}
            check('the three readers hear HDF5 by the same code', [all(parts) and parts == code['rb/js/rb-utils.js'] for parts in code.values()], [True, True, True])
    finally:
        await close(bws, tid, page)


PARTS = {'read': both_ways(read), 'chart': both_ways(chart), 'end': both_ways(end), 'merged': both_ways(merged), 'compare': both_ways(compare),
         'send': both_ways(send), 'compressed': both_ways(compressed), 'reach': reach, 'quiet': both_ways(quiet)}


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
