#!/usr/bin/env python3
"""Where the files open came from (rb-source.js), and those opened before (rb-recent.js).

    disk     files the browser gives a handle to: two of one name side by side,
             the same one read again, one that has changed on the disk since
             marked and read again with its selection kept, one half written or
             gone
    asked    files without a handle, as in Safari and Firefox: of two of one
             name the reader is asked which it is
    drop     files and folders really dropped on the page: a folder's files
             listed to choose among, told apart by the folders they are in
    recent   the list of what was opened before: kept over a reload, opened
             from, taken off, in the menu and under the empty tree; an address
             with a token never on it
    address  a file named in the page's address, with what is to be selected in
             it, and the links that name them
    menu     what a right-click on a file's box offers

The files with a handle are in the browser's private file system, whose
handles are the real thing: they change, and can be taken away. Start the
server and the browser as in README.md, then

    python3 rb/tests/test-source.py [disk | asked | drop | recent | address | menu]

Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import shutil
import sys
import tempfile
import urllib.request

import websockets

from driver import open_page, load_again

BASE = 'http://127.0.0.1:8765'
FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')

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
  window.__shown = async () => {
    await __wait(60);
    await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true' && document.getElementById('fileLoadTicker').hidden);
    await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
  };
  // The bytes of a small file: /bio/a over 0, 10 and 20 years is by, 2 by, by
  window.__bytes = async (by) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/source-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const f = new File(path, 'w');
    f.create_dataset({ name: 'time', data: new Float64Array([0, 10, 20]), dtype: '<d' });
    const g = f.create_group('bio');
    g.create_attribute('time_dependent', 'TRUE');
    g.create_dataset({ name: 'a', data: new Float64Array([by, 2 * by, by]), dtype: '<d' });
    g.create_dataset({ name: 'b', data: new Float64Array([1, 1, 1]), dtype: '<d' });
    f.flush(); f.close();
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    return bytes;
  };
  // A file on the browser's private disk, and its handle. One that was there is written until its date is another:
  // in Safari's engine a date is whole seconds, and by the date the page sees that a file has changed. (There a file's
  // size and date are read when they are first asked for: so before it is written.)
  window.__put = async (folder, name, what) => {
    const root = await navigator.storage.getDirectory();
    const handle = await (await root.getDirectoryHandle(folder, { create: true })).getFileHandle(name, { create: true });
    const { size, lastModified } = await handle.getFile(), bytes = typeof what === 'number' ? await __bytes(what) : what;
    for (;;) {
      const out = await handle.createWritable();
      await out.write(bytes);
      await out.close();
      if (!size || (await handle.getFile()).lastModified !== lastModified) return handle;
      await __wait(100);
    }
  };
  window.__openHandles = async (...handles) => { await openFiles(await Promise.all(handles.map(h => h.getFile())), handles); await __shown(); };
  window.__open = () => fileOrder.slice();
  window.__peak = (key) => Math.max(...loadedFiles[key].get('/bio/a').value);
  window.__marked = () => [...document.querySelectorAll('.file-tab')].filter(t => t.querySelector('.file-tab-again')).map(t => t.dataset.file);
  window.__said = () => [...document.querySelectorAll('.kvot-message, .kvot-error, .kvot-notice, [role="alert"], [role="status"]')].map(n => n.textContent.trim()).filter(Boolean).join(' / ');
  window.__told = [];
  { const [was, fail] = [notifyUser, reportFailure];
    notifyUser = (text, ...rest) => { __told.push(text); return was(text, ...rest); };
    reportFailure = (context, e, how, ...rest) => { __told.push(how && (how.told || how.userMessage)); return fail(context, e, how, ...rest); }; }
  const root = await navigator.storage.getDirectory();
  for await (const name of root.keys()) await root.removeEntry(name, { recursive: true });
  return true;
})()"""


async def ready(page):
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof openRecent === 'function' && typeof _steps !== 'undefined' && !!window.h5wasm") is True:
            return
        await asyncio.sleep(0.1)


async def start(bws, url=f'{BASE}/rb.html', helpers=True):
    tid, page = await open_page(bws, url, settle=1)
    await ready(page)
    if helpers:
        await page.ev("(async () => { localStorage.removeItem('kvot-rb-lazy'); await forgetAllRecent(); })()")
        await page.ev(HELPERS)
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def disk(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\ntwo of one name')
        await ev("(async () => { window.h1 = await __put('one', 'results.h5', 1); window.h2 = await __put('two', 'results.h5', 5); await __openHandles(h1, h2); })()")
        check('both are open, the second with a number', await ev("[__open(), __peak('results.h5'), __peak('results (2).h5')]"), [['results.h5', 'results (2).h5'], 2, 10])
        await ev("(async () => { await __put('two', 'results.h5', 6); await __openHandles(h2); })()")
        check('the same one opened again is read again', await ev("[__open(), __peak('results (2).h5')]"), [['results.h5', 'results (2).h5'], 12])
        check('its box says how large it is and when it was saved', await ev("/^\\d+(\\.\\d)? kB · saved today \\d\\d:\\d\\d$/.test(fileFactsText('results.h5'))"))

        print('\nchanged on the disk')
        await ev("(async () => { putSelection({ mode: 'single', items: [{ path: '/bio/a', fileKey: 'results.h5' }] }); await revealSelection(); await __shown(); await lookAtDisk(); })()")
        check('nothing is marked while nothing has', await ev('__marked()'), [])
        await ev("(async () => { await __put('one', 'results.h5', 3); window.dispatchEvent(new Event('focus')); await __until(() => __marked().length); })()")
        check('come back to, the page marks the one that has', await ev('__marked()'), ['results.h5'])
        check('  and still shows what it held', await ev('[...currentChartData.traces[0].y]'), [1, 2, 1])
        await ev("(async () => { updateTabs(true); await __shown(); })()")
        check('  the mark is there when the boxes are drawn again', await ev('__marked()'), ['results.h5'])
        await ev("(async () => { document.querySelector('.file-tab-again').click(); await __until(() => __peak('results.h5') === 6); await __shown(); })()")
        check('↻ reads it: the chart is of what it holds now', await ev('[__marked(), [...currentChartData.traces[0].y], __open()]'), [[], [3, 6, 3], ['results.h5', 'results (2).h5']])
        check('  what was selected still is, its group open', await ev("[selectionNow().items, !!findTreeItem('/bio/a', { fileKey: 'results.h5' })]"), [[{'path': '/bio/a', 'fileKey': 'results.h5'}], True])

        print('\nhalf written, and gone')
        await ev("""(async () => { const whole = await __bytes(9); await __put('one', 'results.h5', whole.slice(0, 900)); await lookAtDisk(); __told.length = 0;
          document.querySelector('.file-tab-again').click(); await __until(() => __told.length); await __shown(); })()""")
        check('one that cannot be read stays as it was, and says so', await ev("[__peak('results.h5'), __marked(), __told]"),
              [6, ['results.h5'], ['results.h5 could not be read again. It is cut short: 900 B of 6.1 kB are there. A copy or a download that was broken off leaves such a file, and so does a program that has not finished writing it. What is shown is what it held before.']])
        check('  and why', await ev("/It is cut short: 900 B of \\d+(\\.\\d)? kB are there\\./.test(document.getElementById('failureBanner').textContent)"))
        check('  its bytes too, which the tree\'s worker reads', await ev("loadedFileBuffers['results.h5'].byteLength > 900"))
        page.logs[:] = [m for m in page.logs if 'readFileAgain' not in m[1] and 'HDF5' not in m[1] and '/build/' not in m[1] and 'major:' not in m[1] and 'minor:' not in m[1]]
        await ev("""(async () => { await (await navigator.storage.getDirectory()).removeEntry('one', { recursive: true }); __told.length = 0;
          await readFileAgain('results.h5'); })()""")
        check('one that is gone', await ev('[__told, __peak("results.h5")]'), [['results.h5 is no longer where it was. What is shown is what it held before.'], 6])

        print('\na large file')
        await ev("(async () => { await closeFiles(fileOrder.slice()); await __shown(); localStorage.setItem('kvot-rb-lazy', 'always'); window.h3 = await __put('big', 'large.h5', 2); window.h4 = await __put('big2', 'large.h5', 4); await __openHandles(h3, h4); })()")
        check('read by the worker, two of one name', await ev("(async () => { const out = []; for (const k of fileOrder) out.push([k, !!lazyStateOf(loadedFiles[k]), Math.max(...(await lazyStateOf(loadedFiles[k]).call('values', { fid: lazyStateOf(loadedFiles[k]).fid, paths: ['/bio/a'] })).values['/bio/a'])]); return out; })()"),
              [['large.h5', True, 4], ['large (2).h5', True, 8]])
        await ev("(async () => { putSelection({ mode: 'single', items: [{ path: '/bio/a', fileKey: 'large.h5' }] }); await __shown(); await __put('big', 'large.h5', 7); await lookAtDisk(); document.querySelector('.file-tab-again').click(); await __until(() => currentChartData && currentChartData.traces[0].y[0] === 7); })()")
        check('  changed, and read again', await ev('[[...currentChartData.traces[0].y], __marked()]'), [[7, 14, 7], []])
        check('nothing else on the console', page.logs[:3], [])
    finally:
        await ev("localStorage.removeItem('kvot-rb-lazy'); forgetAllRecent()")
        await close(bws, tid)


async def asked(bws):
    tid, page = await start(bws)
    ev = page.ev
    answer = """(async (text) => { await __until(() => document.querySelector('.rb-ask')); const d = document.querySelector('.rb-ask');
      const out = [d.querySelector('h3').textContent, [...d.querySelectorAll('button')].map(b => b.textContent)];
      [...d.querySelectorAll('button')].find(b => b.textContent === text).click(); await __wait(50); await __shown(); return out; })"""
    try:
        print('\nfiles without a handle')
        await ev("""(async () => { window.__file = async (by, when) => new File([await __bytes(by)], 'results.h5', { lastModified: when });
          await openFiles([await __file(1, 1000)]); await __shown(); await openFiles([await __file(2, 1000)]); await __shown(); })()""")
        check('one saved at the same moment, of the same size, is the same: read again, without asking', await ev("[__open(), __peak('results.h5'), !!document.querySelector('.rb-ask')]"), [['results.h5'], 4, False])
        await ev("(async () => { openFiles([await __file(3, 2000)]); })()")
        check('one saved later may be either: it asks', await ev(f"{answer}('Another: open both')"),
              ['results.h5 is open already', ['Cancel', 'Another: open both', 'The same: read it again']])
        check('  another: both are open', await ev("[__open(), __peak('results.h5'), __peak('results (2).h5')]"), [['results.h5', 'results (2).h5'], 4, 6])
        await ev("(async () => { openFiles([await __file(4, 3000)]); })()")
        await ev(f"{answer}('The same: read it again')")
        check('  the same: read again', await ev("[__open(), __peak('results.h5'), __peak('results (2).h5')]"), [['results.h5', 'results (2).h5'], 8, 6])
        await ev("(async () => { openFiles([await __file(5, 4000)]); })()")
        await ev(f"{answer}('Cancel')")
        check('  called off: nothing changes', await ev("[__open(), __peak('results.h5')]"), [['results.h5', 'results (2).h5'], 8])
        await ev("(async () => { await __wait(0); await ingestHdf5Buffer('sent.h5', (await __bytes(1)).buffer); await updateTabs(true); await openFiles([new File([await __bytes(2)], 'sent.h5')]); await __shown(); })()")
        check('one that another page sent gives way to one of its name', await ev("[__open(), __peak('sent.h5')]"), [['results.h5', 'results (2).h5', 'sent.h5'], 4])
        check('without a handle there is nothing to list', await ev('_recentFiles.length'), 0)
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def drop(bws):
    tid, page = await start(bws)
    ev = page.ev
    folder = tempfile.mkdtemp(prefix='rb-drop-')
    try:
        for run in ('run 1', 'run 2'):
            os.makedirs(os.path.join(folder, 'runs', run))
            shutil.copy(os.path.join(FIXTURES, 'sample-a.h5' if run == 'run 1' else 'sample-b.h5'), os.path.join(folder, 'runs', run, 'results.h5'))
        for path, text in (('runs/notes.txt', 'nothing to open'), ('runs/.hidden.h5', 'nor this'), ('empty/readme.txt', 'none')):
            os.makedirs(os.path.dirname(os.path.join(folder, path)), exist_ok=True)
            with open(os.path.join(folder, path), 'w') as f:
                f.write(text)

        async def drop_on(*paths):
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await page.send('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 500,
                                                            'data': {'items': [], 'files': list(paths), 'dragOperationsMask': 1}})
        print('\ndropped on the page')
        await drop_on(os.path.join(FIXTURES, 'sample-a.h5'), os.path.join(FIXTURES, 'sample-b.h5'))
        await ev('(async () => { await __until(() => fileOrder.length === 2); await __shown(); })()')
        check('two files', await ev("[__open(), document.getElementById('dropOverlay').classList.contains('active')]"), [['sample-a.h5', 'sample-b.h5'], False])
        await drop_on(os.path.join(folder, 'runs'))
        got = await ev("(async () => { await __until(() => document.querySelector('.rb-ask')); return [...document.querySelectorAll('.rb-ask h3, .rb-ask-choice')].map(n => n.firstChild.textContent); })()")
        check('a folder: the files in it that the page opens, by where they are', got, ['Files in runs', 'All of them', 'run 1/results.h5', 'run 2/results.h5'])
        await ev("(async () => { document.querySelector('.rb-ask .url-btn-load').click(); await __until(() => fileOrder.length === 4); await __shown(); })()")
        check('  those chosen open, told apart by their folders', await ev('__open()'), ['sample-a.h5', 'sample-b.h5', 'results.h5', 'results (run 2).h5'])
        await ev('(async () => { await closeFiles(fileOrder.slice()); await __shown(); })()')
        await drop_on(os.path.join(folder, 'runs', 'run 1'), os.path.join(FIXTURES, 'sample-b.h5'), os.path.join(folder, 'empty'), os.path.join(FIXTURES, 'lzf.h5'))
        await ev('(async () => { await __until(() => fileOrder.length === 3 && __told.length); await __shown(); __told.length = 0; })()')
        check('folders and files together: each what it is', await ev("fileOrder.map(k => [k, Array.from(loadedFiles[k].keys()).length > 0 && sourceOf(k).was.size])"),
              [['results.h5', os.path.getsize(os.path.join(FIXTURES, 'sample-a.h5'))], ['sample-b.h5', os.path.getsize(os.path.join(FIXTURES, 'sample-b.h5'))],
               ['lzf.h5', os.path.getsize(os.path.join(FIXTURES, 'lzf.h5'))]])
        await ev('(async () => { await closeFiles(fileOrder.slice()); await __shown(); })()')
        await drop_on(os.path.join(folder, 'runs', 'run 1'))
        await ev('(async () => { await __until(() => fileOrder.length === 1); await __shown(); })()')
        check('with one alone in it, that opens', await ev("[__open(), !!document.querySelector('.rb-ask')]"), [['results.h5'], False])
        await drop_on(os.path.join(folder, 'empty'))
        await ev('__until(() => __told.length)')
        check('with none, it says so', await ev('[__told, __open()]'), [['There is no file in empty that this page opens.'], ['results.h5']])
        check('nothing on the console', page.logs[:3], [])
    finally:
        shutil.rmtree(folder)
        await ev('forgetAllRecent()')
        await close(bws, tid)


async def recent(bws):
    tid, page = await start(bws)
    ev = page.ev
    under = "document.getElementById('recentFiles').hidden ? null : [...document.querySelectorAll('#recentFiles li .rb-recent-open')].map(b => b.textContent)"
    menu = "[...document.querySelectorAll('#rbOpenMenu .rb-menu-name')].map(b => b.textContent)"
    try:
        print('\nkept for the next visit')
        check('nothing opened yet: no list', await ev(f'[{under}, {menu}]'), [None, []])
        await ev("(async () => { window.h1 = await __put('one', 'first.h5', 1); window.h2 = await __put('one', 'second.h5', 2); await __openHandles(h1); await __openHandles(h2); await _recentChange; })()")
        check('while files are open it is in the menu alone, the latest first', await ev(f'[{under}, {menu}]'), [None, ['second.h5', 'first.h5', 'Forget these files']])
        await ev("(async () => { await __openHandles(h1); await _recentChange; })()")
        check('  one opened again goes to the top, and is there once', await ev(menu), ['first.h5', 'second.h5', 'Forget these files'])
        await ev("(async () => { await openAddress('/rb/tests/fixtures/sample-a.h5'); await openAddress('/rb/tests/fixtures/sample-b.h5?token=abc'); await showOpenedFiles(); await __shown(); await _recentChange; })()")
        check('an address is on it, and one that holds a token is not', await ev(menu), ['sample-a.h5', 'first.h5', 'second.h5', 'Forget these files'])
        await load_again(page, settle=1)
        await ready(page)
        await ev("(async () => { for (let i = 0; i < 200 && !_recentFiles.length; i++) await new Promise(r => setTimeout(r, 50)); })()")
        check('after a reload it is on the start screen', await ev(under), ['sample-a.h5', 'first.h5', 'second.h5'])
        # (of the list alone: the last visit's card above it, there once the visit is written down, has such a line and a × too)
        check('  with what tells one from another', await ev("[...document.querySelectorAll('#recentFiles li .rb-recent-facts')].map(n => n.textContent.replace(/\\d+(\\.\\d)? kB/, 'N kB').replace(/\\d\\d:\\d\\d/, 'HH:MM'))"),
              ['127.0.0.1', 'N kB, saved today HH:MM', 'N kB, saved today HH:MM'])
        # (the helpers empty the private disk, which these files are on)
        await ev("window.__put = null; window.__wait = (ms) => new Promise(r => setTimeout(r, ms)); window.__until = async (is) => { for (let i = 0; i < 600; i++) { if (is()) return true; await __wait(50); } return false; }; window.__told = []; { const was = notifyUser; notifyUser = (t) => { __told.push(t); return was(t); }; }")
        await ev("(async () => { document.querySelectorAll('.rb-recent-open')[1].click(); await __until(() => fileOrder.length === 1 && _recentFiles[0].name === 'first.h5'); await __wait(500); })()")
        check('one pressed opens, and the list goes', await ev(f"[fileOrder, Math.max(...loadedFiles['first.h5'].get('/bio/a').value), {under}]"), [['first.h5'], 2, None])
        await ev("(async () => { document.getElementById('rbOpen').click(); await __wait(100); [...document.querySelectorAll('#rbOpenMenu .rb-menu-recent')].find(b => b.textContent === 'sample-a.h5').click(); await __until(() => fileOrder.length === 2 && _recentFiles[0].name === 'sample-a.h5'); await __wait(300); })()")
        check('  and from the menu', await ev("[fileOrder, document.getElementById('rbOpenMenu').matches(':popover-open')]"), [['first.h5', 'sample-a.h5'], False])

        print('\ntaken off it')
        await ev("(async () => { await closeFiles(fileOrder.slice()); await __until(() => !document.getElementById('recentFiles').hidden); await (await (await navigator.storage.getDirectory()).getDirectoryHandle('one')).removeEntry('second.h5'); [...document.querySelectorAll('.rb-recent-open')].find(b => b.textContent === 'second.h5').click(); await __until(() => __told.length); })()")
        check('one that is no longer there', await ev(f'[__told, {under}]'), [['second.h5 is not where it was, and is off the list. Open finds it where it is now.'], ['sample-a.h5', 'first.h5']])
        await ev("(async () => { const x = document.querySelector('#recentFiles li .rb-recent-forget'); x.focus(); x.click(); await __until(() => document.querySelectorAll('li .rb-recent-open').length === 1); })()")
        check('× takes one off, and the keyboard goes on', await ev(f"[{under}, document.activeElement.className]"), [['first.h5'], 'rb-recent-forget'])
        await ev("(async () => { document.getElementById('rbOpen').click(); await __wait(100); [...document.querySelectorAll('#rbOpenMenu .rb-menu-recent')].find(b => b.textContent === 'Forget these files').click(); await __until(() => !_recentFiles.length); })()")
        check('all of them forgotten, in the browser\'s storage too', await ev(f'(async () => [{under}, {menu}, (await readRecent()).length])()'), [None, [], 0])
        await ev("(async () => { for (let i = 0; i < 11; i++) await rememberOpened({ name: 'f' + i + '.h5', url: 'https://example.org/f' + i + '.h5' }); })()")
        check('it holds eight', await ev('(async () => [(await readRecent()).map(e => e.name)[0], (await readRecent()).length, _recentFiles.length])()'), ['f10.h5', 8, 8])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await ev('forgetAllRecent()')
        await close(bws, tid)


async def address(bws):
    a, b = f'{BASE}/rb/tests/fixtures/sample-a.h5', f'{BASE}/rb/tests/fixtures/sample-b.h5'
    tid, page = await start(bws, f'{BASE}/rb.html#url={a}&path=/biosphere/vault_A/mire/total/Ra-226')
    ev = page.ev
    drawn = "(async () => { await __until(() => currentChartData && document.getElementById('fileLoadTicker').hidden); await __shown(); })()"
    try:
        print('\nnamed in the page\'s address')
        await ev(drawn)
        check('the file opens with what is named selected', await ev('[fileOrder, selectionNow().mode, selectionNow().items]'),
              [['sample-a.h5'], 'single', [{'path': '/biosphere/vault_A/mire/total/Ra-226', 'fileKey': 'sample-a.h5'}]])
        check('  and seen in the tree', await ev("(() => { const r = findTreeItem('/biosphere/vault_A/mire/total/Ra-226').getBoundingClientRect(); return r.height > 0 && r.top >= document.getElementById('tree').getBoundingClientRect().top; })()"))
        check('its link is the address', await ev('linkTo(selectionNow())'), f'{BASE}/rb.html#url={a}&path=/biosphere/vault_A/mire/total/Ra-226')
        await ev(f"(async () => {{ await openAddress('{b}'); await showOpenedFiles(); await __shown(); }})()")
        pair = "[{ path: '/biosphere/vault_A/mire/total/Ra-226', fileKey: 'sample-a.h5' }, { path: '/biosphere/vault_A/mire/total/Cl-36', fileKey: 'sample-b.h5' }]"
        link = await ev(f"linkTo({{ mode: 'multi', items: {pair} }})")
        check('of two files: each item says which', link, f'{BASE}/rb.html#url={a}&url={b}&path=1:/biosphere/vault_A/mire/total/Ra-226&path=2:/biosphere/vault_A/mire/total/Cl-36')

        print('\na link followed')
        await ev(f"(async () => {{ await closeFiles(fileOrder.slice()); await __shown(); location.href = {json.dumps(link)}; await __until(() => fileOrder.length === 2 && selectionNow().items.length === 2); await __shown(); }})()")
        check('in the page that is open', await ev('[fileOrder, selectionNow().mode, selectionNow().items.map(i => i.fileKey), currentChartData.traces.length > 1]'),
              [['sample-a.h5', 'sample-b.h5'], 'multi', ['sample-a.h5', 'sample-b.h5'], True])
        check('  the groups of both open', await ev("selectionNow().items.map(i => (findTreeItem(i.path, { fileKey: i.fileKey }) || document.body).getBoundingClientRect().height > 0 && !!findTreeItem(i.path, { fileKey: i.fileKey }))"), [True, True])
        await ev("(async () => { document.querySelector('#treeModeContainer button[data-value=\"union\"]').click(); await __shown(); putSelection({ mode: 'group', items: [{ path: '/biosphere/vault_A/mire/total', fileKey: null }] }); await __shown(); })()")
        link = await ev('linkTo(selectionNow())')
        check('of a merged tree: how the trees are put together', link, f'{BASE}/rb.html#url={a}&url={b}&trees=union&path=/biosphere/vault_A/mire/total')
        tid2, other = await start(bws, link)
        try:
            await other.ev(drawn)
            check('  and in a new tab', await other.ev('[fileOrder, getTreeMode(), selectionNow().mode, selectionNow().items]'),
                  [['sample-a.h5', 'sample-b.h5'], 'union', 'group', [{'path': '/biosphere/vault_A/mire/total', 'fileKey': None}]])
            await other.ev(f"(async () => {{ __told.length = 0; location.hash = 'url={a}&path=/not/here'; await __until(() => __told.length); }})()")
            check('a path that is not there is told of', await other.ev('__told'), ['The link names /not/here, which is not in the file.'])
        finally:
            await close(bws, tid2)

        print('\nwhich can be given away')
        await ev(f"(async () => {{ await openAddress('{a}?sig=abc'); await showOpenedFiles(); await __shown(); }})()")
        check('another address with the same name opens beside it', await ev('fileOrder'), ['sample-a.h5', 'sample-b.h5', 'sample-a (2).h5'])
        check('  an address with a signature is in no link', await ev("linkTo({ mode: 'group', items: [{ path: '/', fileKey: 'sample-a (2).h5' }] })"), None)
        check('  which are and which are not', await ev("""['https://h.se/a.h5', 'https://h.se/a.h5?raw=true', 'https://u:p@h.se/a.h5', 'https://h.se/a.h5?X-Amz-Signature=1', 'https://h.se/a.h5?access_token=1', 'blob:https://h.se/1', 'nonsense'].map(addressIsPlain)"""),
              [True, True, False, False, False, False, False])
        await ev("(async () => { await __openHandles(await __put('one', 'mine.h5', 1)); })()")
        check('a file on this computer has no link', await ev("linkTo({ mode: 'group', items: [{ path: '/', fileKey: 'mine.h5' }] })"), None)
        await ev("(async () => { window.__asked = []; const was = window.fetch; window.fetch = (u, o) => { __asked.push(String(u)); return Promise.reject(new Error('not now')); }; try { await openAddress('https://github.com/o/r/blob/main/x.h5'); } catch (e) { __asked.push(e.message); } window.fetch = was; })()")
        check('an address that shows a file on GitHub is taken for the file', await ev('__asked'), ['https://raw.githubusercontent.com/o/r/main/x.h5', 'not now'])

        print('\nby the tree\'s menu')
        await ev("(async () => { document.querySelector('#treeModeContainer button[data-value=\"separated\"]').click(); await __shown(); rbCopyText = async (t) => { window.__copied = t; return true; }; const row = findTreeItem('/geosphere', { fileKey: 'sample-a.h5' }); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 300 })); await __wait(100); [...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === 'Copy a link to this').click(); })()")
        check('Copy a link to this', await ev('window.__copied'), f'{BASE}/rb.html#url={a}&path=/geosphere')
        check('nothing on the console', page.logs[:3], [])
    finally:
        await ev('forgetAllRecent()')
        await close(bws, tid)


async def menu(bws):
    tid, page = await start(bws)
    ev = page.ev
    on = """(async (n, text) => { const t = document.querySelectorAll('.file-tab')[n]; const r = t.getBoundingClientRect();
      t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 20, clientY: r.bottom - 4 })); await __wait(50);
      const all = [...document.querySelectorAll('.rb-tree-menu-item')]; const out = [document.querySelector('.rb-tree-menu-head').textContent, all.map(b => b.textContent)];
      if (text) { all.find(b => b.textContent === text).click(); await __wait(50); await __shown(); } else closeMenuAt(); return out; })"""
    try:
        print('\na right-click on a file\'s box')
        await ev("(async () => { await __openHandles(await __put('one', 'a.h5', 1)); })()")
        check('one file alone', await ev(f'{on}(0)'), ['a.h5', ['Read it again', 'Close']])
        await ev("(async () => { await openAddress('/rb/tests/fixtures/sample-a.h5'); await showOpenedFiles(); await ingestHdf5Buffer('sent.h5', (await __bytes(1)).buffer); await updateTabs(true); await __shown(); })()")
        check('from an address, among others', await ev(f'{on}(1)'), ['sample-a.h5', ['Read it again', 'Compare with a.h5…', 'Show only this file', 'Copy a link to it', 'Close', 'Close the others']])
        check('from another page: it is not known where it is', await ev(f'{on}(2)'), ['sent.h5', ['Compare with a.h5…', 'Show only this file', 'Close', 'Close the others']])
        # By a real press. Safari takes the right button on a label for a click on
        # what it names, here the file's tick, unless its auxclick is kept from that.
        await ev("window.__aux = []; addEventListener('auxclick', (e) => { __aux.push(e.defaultPrevented); }); 1")
        x, y = await ev("(() => { const r = document.querySelectorAll('.file-tab-name')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        for kind, buttons in (('mousePressed', 2), ('mouseReleased', 0)):
            await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'right', 'buttons': buttons, 'clickCount': 1})
        await ev("__until(() => document.querySelector('.rb-tree-menu') && __aux.length, 10)")
        check('by a real press: the menu, and the file is ticked as it was',
              await ev("[document.querySelector('.rb-tree-menu-head').textContent, getEnabledFiles().length, __aux]"), ['sample-a.h5', 3, [True]])
        await ev('closeMenuAt(); 1')
        await ev(f"{on}(2, 'Show only this file')")
        check('Show only this file ticks it alone', await ev("[getEnabledFiles(), [...document.querySelectorAll('.file-tab-check')].map(c => c.checked)]"), [['sent.h5'], [False, False, True]])
        check('  and is not there once it is so', (await ev(f'{on}(2)'))[1], ['Close', 'Close the others'])
        await ev("(async () => { toggleFileState('a.h5'); await __wait(400); await __shown(); })()")
        await ev(f"(async () => {{ await {on}(2, 'Compare with a.h5…'); await __until(() => _comparison && _comparison.state === 'done'); }})()")
        check('Compare with… compares the two, in the order of the boxes', await ev('[_comparison.sides.map(s => s.fileKey), _comparison.rows.length]'), [['a.h5', 'sent.h5'], 0])
        await ev('closeComparison()')
        await ev(f"{on}(1, 'Close the others')")
        check('Close the others', await ev('__open()'), ['sample-a.h5'])
        await ev("document.querySelector('.file-tab-check').focus()")
        await ev("(async () => { const c = document.querySelector('.file-tab-check'); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, clientX: 30, clientY: 60 })); await __wait(50); })()")
        check('by the menu key it is under the box', await ev("(() => { const m = document.querySelector('.rb-tree-menu').getBoundingClientRect(); const b = document.querySelector('.file-tab').getBoundingClientRect(); return [Math.round(m.left - b.left), Math.round(m.top - b.bottom)]; })()"), [0, 2])
        await page.send('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'Escape', 'code': 'Escape'})
        check('  and Escape gives the keyboard back to it', await ev("[!!document.querySelector('.rb-tree-menu'), document.activeElement.className]"), [False, 'file-tab-check'])

        print('\nOpen > Files on this computer')
        await ev("(async () => { window.__asked = null; const h = await __put('one', 'picked.h5', 4); window.showOpenFilePicker = async (how) => { __asked = how; return [h]; }; document.getElementById('rbOpen').click(); await __wait(100); document.querySelector('#rbOpenMenu [data-on-click=\"openFilePicker\"]').click(); await __until(() => fileOrder.includes('picked.h5')); await __shown(); await _recentChange; })()")
        check('asks the browser for files by their handles, of the kinds the page opens', await ev("[__open(), __asked.multiple, Object.values(__asked.types[0].accept)[0].includes('.h5'), !!sourceOf('picked.h5').handle]"), [['sample-a.h5', 'picked.h5'], True, True, True])
        await ev("(() => { window.__clicked = 0; document.getElementById('fileInput').click = () => { __clicked++; }; window.showOpenFilePicker = async () => { const e = new Error('no'); e.name = 'AbortError'; throw e; }; return chooseFiles(); })()")
        check('  closed with nothing chosen, nothing happens', await ev('__clicked'), 0)
        await ev("(() => { window.showOpenFilePicker = undefined; return chooseFiles(); })()")
        check('  without such a dialog, the page\'s own input', await ev('__clicked'), 1)
        check('nothing on the console', page.logs[:3], [])
    finally:
        await ev('forgetAllRecent()')
        await close(bws, tid)


PARTS = {'disk': disk, 'asked': asked, 'drop': drop, 'recent': recent, 'address': address, 'menu': menu}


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
