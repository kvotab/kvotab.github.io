"""What was open (rb-session.js): a file just closed, had back; and the last
visit, gone on from.

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-session.py [part …]

The parts:
    closed   a file closed and had back, with its place, its tree and what was
             selected in it; let go of after a while, or when another opens
    visit    a page loaded again, and all of it put as it was
    less     files that are gone, that may not be read, or that no longer hold
             what was selected; and what is never kept
    asked    a browser that gives no handles: the files are chosen again
"""
import asyncio
import json
import sys
import tempfile

import h5py
import numpy as np

from page import CTRL, Browser, check, report

PARTS = ('closed', 'visit', 'less', 'asked')

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.trim() : '');
window.__atRest = (n) => fileOrder.length === n && document.querySelectorAll('.file-tab').length === n && document.getElementById('tree').getAttribute('aria-busy') !== 'true'
  && (n === 0 || document.querySelectorAll('#tree .tree-item.root-node').length >= 1);
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading'); };
window.__line = () => __text(document.querySelector('#rbUndo .rb-undo-text'));
window.__told = () => { const b = document.querySelector('#failureBanner.show .failure-banner-text'); return b ? b.textContent : ''; };
/* The clock of the line, forty times as fast where it is asked for */
const __own = window.setTimeout;
window.setTimeout = (f, ms, ...rest) => __own(f, window.__quick && f && f.name === 'forgetClosed' ? ms / 40 : ms, ...rest);
window.__inMemory = () => h5wasm.FS.readdir('/').filter(n => /^file_/.test(n)).length;
/* All that is kept of a visit, but when it was, as text: to compare one with another */
window.__visit = () => JSON.stringify({ ...visitNow(), when: 0 }, (k, v) => (v instanceof FileSystemHandle ? `handle of ${v.name}` : v));
/* Files with handles that stay the same over a reload: in the browser's private file system */
window.__put = async (name, text) => {
  const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const handle = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
  const to = await handle.createWritable();
  await to.write(bytes);
  await to.close();
  return handle;
};
window.__open = async (...names) => {
  const folder = await navigator.storage.getDirectory();
  const handles = [];
  for (const name of names) handles.push(await folder.getFileHandle(name));
  await openFiles(await Promise.all(handles.map(h => h.getFile())), handles);
};
"""


def files_of(where):
    """Two results over time alike in form, and one with an array of three dimensions."""
    t = np.arange(0, 1000, 10.0)
    for name, factor in (('one', 1.0), ('two', 2.5)):
        with h5py.File(f'{where}/{name}.h5', 'w') as f:
            f['time'] = t
            f['time'].attrs['unit'] = 'years'
            for path, peak in (('dose/lake/C-14', 300), ('dose/lake/Ra-226', 700), ('dose/mire/C-14', 500), ('deep/er/est', 200)):
                d = f.create_dataset(path, data=factor * np.exp(-((t - peak) / 120) ** 2))
                d.attrs.update({'unit': 'Bq', 'time_dependent': True})
            f.create_dataset('cube', data=np.arange(60.0).reshape(5, 4, 3) * factor)
            f.create_dataset('sample', data=np.random.default_rng(1).normal(5, 1, 400))


async def base64_of(path):
    import base64
    with open(path, 'rb') as f:
        return base64.b64encode(f.read()).decode()


async def with_files(browser, folder, names=('one.h5', 'two.h5'), lazily=False):
    page = await browser.page('/rb.html', before=WITHIN + ("\nlocalStorage.setItem('kvot-rb-lazy', 'always');" if lazily else ''))
    await page.ev('waitForH5Wasm().then(() => true)')
    for name in names:
        await page.ev(f'__put({json.dumps(name)}, {json.dumps(await base64_of(folder + "/" + name))}).then(() => true)')
    await page.ev(f'__open({", ".join(json.dumps(n) for n in names)}).then(() => true)')
    await page.until(f'__atRest({len(names)})', 'the files open')
    return page


CHART = "currentChartData && document.getElementById('plotlyChart')._fullLayout && __drawn()"
RANGE = "document.getElementById('plotlyChart')._fullLayout.xaxis.range.map(Math.round)"
GROUPS = "(k) => openGroupPaths(_fileTrees.get(k))"


async def go(page, path, file_key):
    await page.ev(f'goToTreeItem({json.dumps(path)}, {json.dumps(file_key)}).then(() => true)')
    await page.until(f"selectionNow().items[0] && selectionNow().items[0].path === {json.dumps(path)} && __drawn()", path)


async def of_closed(browser, folder):
    for lazily in (False, True):
        print(f'\na file closed and had back{", read a piece at a time" if lazily else ""}')
        page = await with_files(browser, folder, lazily=lazily)
        await go(page, '/dose/lake/C-14', 'one.h5')
        await page.until(CHART, 'its chart')
        await page.ev("Plotly.relayout('plotlyChart', { 'xaxis.range': [200, 600] }).then(() => true)")
        await page.until("document.getElementById('presetSelect').value !== 'default'", 'the zoom seen')
        before = await page.ev(f"[fileOrder, ({GROUPS})('one.h5'), __inMemory(), Object.keys(loadedFileBuffers).sort()]")
        await page.click('.file-tab[data-file="one.h5"] .file-tab-close')
        await page.until('__atRest(1)', 'it is closed')
        check('it is said, with a way back', await page.ev("[__line(), __text(document.querySelector('.rb-undo-back')), document.getElementById('rbUndo').getAttribute('role')]"), ['one.h5 is closed.', 'Undo', 'status'])
        check('  what was selected in it is not any more', await page.ev('selectionNow().mode'), 'none')
        await page.click('.rb-undo-back')
        await page.until('__atRest(2)', 'it is back')
        await page.until(CHART, 'its chart again')
        check('had back, it is where it was among the others, and its groups are open', await page.ev(f"[fileOrder, ({GROUPS})('one.h5'), __inMemory(), Object.keys(loadedFileBuffers).sort()]"), before)
        check('  what was selected is, its chart zoomed as it was', await page.ev(f"[selectionNow(), {RANGE}]"), [{'mode': 'single', 'items': [{'path': '/dose/lake/C-14', 'fileKey': 'one.h5'}]}, [200, 600]])
        check('  the line is gone', await page.ev('__line()'), '')
        await go(page, '/dose/mire/C-14', 'one.h5')
        check('  and it is read as before', await page.ev("(currentChartData.traces[0].y || []).length"), 100)
        await page.close()

    print('\nwith the keys')
    page = await with_files(browser, folder)
    await page.ev("document.querySelector('.file-tab[data-file=\"two.h5\"] .file-tab-check').focus()")
    await page.key('Delete')
    await page.until("__line() === 'two.h5 is closed.'", 'it is closed')
    await page.until('__atRest(1)', 'it is closed')
    await page.ev("document.getElementById('treeSearch').focus()")
    await page.key('z', CTRL)
    check('in a field Ctrl+Z is the field\'s own', await page.ev("[fileOrder.length, __line()]"), [1, 'two.h5 is closed.'])
    await page.ev("document.querySelector('.file-tab-check').focus()")
    await page.key('z', CTRL)
    await page.until('__atRest(2)', 'it is back')
    check('elsewhere it has the file back', await page.ev('fileOrder'), ['one.h5', 'two.h5'])
    await page.ev("document.querySelector('.file-tab[data-file=\"one.h5\"] .file-tab-check').focus()")
    await page.key('Delete')
    await page.until('__atRest(1)', 'closed again')
    await page.ev("document.querySelector('.rb-undo-back').focus()")
    await page.key('Enter')
    await page.until('__atRest(2)', 'back again')
    check('by its button, the keyboard is on the file\'s box', await page.ev("document.activeElement.closest('.file-tab') && document.activeElement.closest('.file-tab').dataset.file"), 'one.h5')

    print('\nseveral at once')
    await page.click('#treeModeContainer button[data-value="union"]')
    await page.until("document.querySelectorAll('#tree .tree-item.root-node').length === 1 && __atRest(2)", 'one tree')
    await page.click('.file-tab[data-file="two.h5"] .file-tab-name', button='right')
    await page.click("[...document.querySelectorAll('.rb-popup-menu button, [role=menu] button')].find(b => __shown(b) && b.textContent === 'Close the other')")
    await page.until('__atRest(1)', 'the other closed')
    check('the others closed by a box\'s menu are offered too', await page.ev('[__line(), fileOrder]'), ['one.h5 is closed.', ['two.h5']])
    await page.click('.rb-undo-back')
    await page.until("__atRest(2) && document.querySelectorAll('#tree .tree-item.root-node').length === 1", 'both in one tree')
    check('  and the trees are together again', await page.ev('[getTreeMode(), fileOrder]'), ['union', ['one.h5', 'two.h5']])

    print('\nlet go of')
    await page.ev('window.__quick = true')
    held = await page.ev('__inMemory()')
    await page.click('.file-tab[data-file="two.h5"] .file-tab-close')
    await page.until('__atRest(1) && !__line()', 'the line gone')
    check('after a while the line is gone, and the file from memory', [held, await page.ev('__inMemory()')], [2, 1])
    await page.key('z', CTRL)
    check('  and there is no way back', await page.ev('fileOrder.length'), 1)
    await page.ev('window.__quick = false')
    await page.click('.file-tab[data-file="one.h5"] .file-tab-close')
    await page.until("__line() === 'one.h5 is closed.'", 'the last closed')
    check('until then it is held', await page.ev('__inMemory()'), 1)
    await page.click('.rb-undo-back')
    await page.until('__atRest(1)', 'the last back')
    check('  the last of all too, and the way the trees were put together', await page.ev('[fileOrder, treeModeChosen()]'), [['one.h5'], 'union'])
    await page.click('.file-tab[data-file="one.h5"] .file-tab-close')
    await page.until("__line() === 'one.h5 is closed.'", 'the last closed again')
    await page.ev("__open('two.h5').then(() => true)")
    await page.until('__atRest(1)', 'another open')
    check('  or until another opens', await page.ev('[__line(), fileOrder, __inMemory()]'), ['', ['two.h5'], 1])
    await page.close()


async def of_visit(browser, folder):
    print('\nthe last visit')
    page = await with_files(browser, folder)
    check('with files open nothing of an earlier visit is offered', await page.ev("document.querySelector('.rb-visit')"), None)
    await page.click('#treeModeContainer button[data-value="intersect"]')
    await page.until("document.querySelectorAll('#tree .tree-item.root-node').length === 1 && __atRest(2)", 'one tree')
    await page.ev("""(async () => {
      const at = (path) => findTreeItem(path, {});
      for (const path of ['/dose', '/dose/lake', '/deep']) { const w = setGroupOpen(at(path), true); if (w) await w; }
      putSelection({ mode: 'multi', items: [{ path: '/dose/lake/C-14', fileKey: null }, { path: '/dose/lake/Ra-226', fileKey: null }] });
    })()""")
    await page.until(CHART, 'the chart')
    await page.click('#yScaleToggle')
    await page.click('#dynamicLegend')
    await page.ev("Plotly.relayout('plotlyChart', { 'xaxis.range': [100, 900], 'yaxis.range': [-6, 1] }).then(() => true)")
    await page.until("document.getElementById('presetSelect').value !== 'default'", 'the zoom seen')
    kept = json.loads(await page.ev('__visit()'))
    check('what is kept has the files, the trees, the selection and the chart', [kept['order'], kept['trees'], kept['merged'], [i['path'] for i in kept['selection']['items']], kept['controls']['scales'], kept['controls']['dynamicLegend']],
          [['one.h5', 'two.h5'], 'intersect', ['/', '/deep', '/dose', '/dose/lake'], ['/dose/lake/C-14', '/dose/lake/Ra-226'], ['linear', 'log'], False])
    check('  and nothing of what is in the files', any(isinstance(v, (int, float)) and not isinstance(v, bool) for f in kept['files'] for k, v in f.items() if k != 'was'), False)
    written = None
    for _ in range(100):
        written = await page.ev("readVisit().then(v => !!v && !!v.axes && v.axes.xRange.map(Math.round))")
        if written == [100, 900]:
            break
        await asyncio.sleep(0.05)
    check('it is written by itself a moment later', written, [100, 900])
    kept['controls']['showMax'] = await page.ev("(() => { const b = document.getElementById('showMax'); b.click(); return b.checked; })()")
    await page.again()   # (at once: what was changed last is written as the page goes)
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    check('the page opened again offers it', await page.ev("[__text(document.querySelector('.rb-visit-go')), /^one\\.h5, two\\.h5 · today \\d\\d:\\d\\d$/.test(__text(document.querySelector('.rb-visit .rb-recent-facts')))]"), ['Continue where you left off', True])
    await page.click('.rb-visit-go')
    await page.until("__atRest(2) && selectionNow().items.length === 2", 'the files open again')
    await page.until(CHART, 'the chart again')
    await page.until("Math.round(document.getElementById('plotlyChart')._fullLayout.xaxis.range[0]) === 100", 'the zoom')
    now = json.loads(await page.ev('__visit()'))
    check('gone on from, it is as it was in everything', {k: v for k, v in now.items() if v != kept[k]}, {})
    check('  the chart too', await page.ev("(() => { const l = document.getElementById('plotlyChart')._fullLayout; return [l.xaxis.range.map(Math.round), l.yaxis.type, l.yaxis.range.map(Math.round), currentChartData.traces.length]; })()"), [[100, 900], 'log', [-6, 1], 4])
    check('  and it is offered no more', await page.ev("document.querySelector('.rb-visit')"), None)

    print('\none ticked, and an array looked at in another place')
    await page.click('#treeModeContainer button[data-value="separated"]')
    await page.until("document.querySelectorAll('#tree .tree-item.root-node').length === 2 && __atRest(2)", 'two trees')
    await page.click('.file-tab[data-file="one.h5"] .file-tab-check')
    await page.until("document.querySelectorAll('#tree .tree-item.root-node').length === 1 && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'one tree')
    await go(page, '/cube', 'two.h5')
    await page.until("document.querySelector('#histView select, #histView input')", 'its view')
    await page.ev("""(() => { const { axes, view } = valuesGrid(FileService.get(loadedFiles['two.h5'], '/cube'), null, loadedFiles['two.h5'], 'two.h5', () => {});
      changeView(view, axes, { dim: viewHeld(axes, view)[0], at: 2 }); })()""")
    await page.click('#histModeToggle button[data-mode="histogram"]')
    await page.until("document.querySelector('#histModeToggle button.active').dataset.mode === 'histogram'", 'the histogram')
    kept = json.loads(await page.ev('__visit()'))
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.click('.rb-visit-go')
    await page.until("fileOrder.length === 2 && document.querySelector('#histModeToggle button.active').dataset.mode === 'histogram' && __drawn() && selectionNow().items.length === 1", 'the array again')
    now = json.loads(await page.ev('__visit()'))
    check('the file that was not ticked is not, and the place in the array is the one looked at', [{k: v for k, v in now.items() if v != kept[k]}, now['ticked'], [2 in view['at'] for key, view in now['controls']['views'] if key.startswith('/cube')]], [{}, ['two.h5'], [True]])
    check('nothing on the console', page.logs, [])

    print('\nforgotten')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.click('.rb-visit .rb-recent-forget')
    await page.until("!document.querySelector('.rb-visit')", 'forgotten')
    check('by its × it is off the page, the list of files is not', await page.ev("document.querySelectorAll('.rb-recent li').length"), 2)
    await page.again()
    await page.until("document.querySelectorAll('.rb-recent li').length === 2", 'the list')
    check('  and is not there the next time', await page.ev("readVisit().then(v => [v, !!document.querySelector('.rb-visit')])"), [None, False])
    await page.ev("__open('one.h5').then(() => true)")
    await page.until('__atRest(1)', 'one open')
    await page.ev('writeVisit().then(() => forgetAllRecent())')
    check('to forget the files is to forget the visit', await page.ev('readVisit()'), None)
    await page.close()


async def of_less(browser, folder):
    print('\nfiles that are not what they were')
    page = await with_files(browser, folder)
    await go(page, '/deep/er/est', 'two.h5')
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.ev("""(() => { const own = FileSystemHandle.prototype.queryPermission;
      FileSystemHandle.prototype.queryPermission = function (...how) { return this.name === 'one.h5' ? Promise.resolve('denied') : own ? own.apply(this, how) : Promise.resolve('granted'); };
      FileSystemHandle.prototype.requestPermission = async () => 'denied'; })()""")
    was = await page.ev("readVisit().then(({ id, ...v }) => { window.__was = v; return v.files.length; })")
    await page.click('.rb-visit-go')
    await page.until("__atRest(1) && selectionNow().items.length === 1 && __drawn()", 'the one that may be read')
    check('one that the browser is not let read is left out, and that is said', [was, await page.ev('[__told(), fileOrder]')], [2, ['Left out: one.h5, which was not chosen, or the browser was not let read.', ['two.h5']]])
    await page.ev("(async () => { await new Promise(r => setTimeout(r, 50)); _visitBegun = false; await recentTransaction('readwrite', s => s.put({ id: '@visit', ...__was })); })()")
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.ev("navigator.storage.getDirectory().then(d => d.removeEntry('one.h5'))")
    await page.click('.rb-visit-go')
    await page.until("__atRest(1) && selectionNow().items.length === 1 && __drawn()", 'the one there is')
    check('one that is gone is told of', await page.ev('__told()'), 'one.h5 could not be opened. It is no longer where it was.')
    check('  the other is as it was', await page.ev('[fileOrder, selectionNow().items]'), [['two.h5'], [{'path': '/deep/er/est', 'fileKey': 'two.h5'}]])
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.ev(f'__put("two.h5", {json.dumps(await base64_of(folder + "/three.h5"))}).then(() => true)')
    await page.click('.rb-visit-go')
    await page.until('__atRest(1)', 'the file as it is now')
    check('one that no longer holds what was selected opens all the same', await page.ev("[selectionNow().mode, __told(), Object.keys(loadedFiles)]"), ['none', '', ['two.h5']])
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.ev("FileSystemHandle.prototype.queryPermission = async () => 'prompt'; FileSystemHandle.prototype.requestPermission = async () => 'denied'; true")
    await page.click('.rb-visit-go')
    await page.ev('new Promise(r => setTimeout(() => r(true), 200))')
    check('where the browser is not let read any of them, all stays as it is', await page.ev("[fileOrder, !!document.querySelector('.rb-visit'), __told()]"), [[], True, ''])

    print('\nwhat is not kept')
    await page.ev('forgetAllRecent()')
    await page.again()
    kept = await page.ev("""(async () => {
      const bytes = await exampleBytes('example-1.h5');
      const answer = window.fetch;
      window.fetch = async (url, ...rest) => (/a\\.example/.test(url) ? new Response(bytes.slice(0)) : answer(url, ...rest));
      await openAddress('https://a.example/kept.h5');
      await openAddress('https://a.example/secret.h5?token=abc');
      await ingestHdf5Buffer('from-another-page.h5', bytes.slice(0), 'test');
      await showOpenedFiles();
      const visit = visitNow();
      return [visit.files.map(f => f.url), visit.order, JSON.stringify(visit).includes('abc')];
    })()""")
    check('an address with a token in it, and a file sent by another page', kept, [['https://a.example/kept.h5'], ['kept.h5'], False])
    await page.ev("closeFiles(['kept.h5']).then(() => true)")
    check('  nor anything where there is no other', await page.ev('visitNow()'), None)
    await page.ev('closeFiles(fileOrder.slice()).then(() => forgetAllRecent())')

    print('\nthe example')
    await page.ev("openExample().then(() => true)")
    await page.until(f"__atRest(2) && {CHART}", 'the example')
    await page.ev('writeVisit()')
    await page.again()
    await page.until("document.querySelector('.rb-visit')", 'the visit offered')
    await page.click('.rb-visit-go')
    await page.until(f"__atRest(2) && selectionNow().items.length === 1 && {CHART}", 'the example again')
    check('it is made again', await page.ev("[fileOrder, selectionNow().items[0].path]"), [['example-1.h5', 'example-2.h5'], '/dose/lake'])
    check('nothing on the console but the file that is gone', [log.split(' ')[1] for log in page.logs], ['[continueVisit]'])
    await page.close()


async def of_asked(browser, folder):
    print('\na browser that gives no handles')
    page = await browser.page('/rb.html', before=WITHIN + "\nDataTransferItem.prototype.getAsFileSystemHandle = undefined; window.showOpenFilePicker = undefined;")
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.drop([folder + '/one.h5', folder + '/two.h5'])
    await page.until('__atRest(2)', 'the files open')
    await go(page, '/dose/lake/C-14', 'two.h5')
    kept = json.loads(await page.ev('__visit()'))
    check('the files are kept by their names', [[f['name'], f['handle'], f['url']] for f in kept['files']], [['one.h5', None, ''], ['two.h5', None, '']])
    await page.ev('writeVisit()')
    asked = []
    page.on('Page.fileChooserOpened', asked.append)
    await page.send('Page.setInterceptFileChooserDialog', enabled=True)
    for chosen, says in (((), ''), (('two.h5',), 'Left out: one.h5, which was not chosen, or the browser was not let read.'), (('two.h5', 'one.h5', 'three.h5'), '')):
        await page.again()
        await page.until("document.querySelector('.rb-visit')", 'the visit offered')
        if not chosen:
            check('it is said that they are to be chosen', await page.ev("[document.querySelector('.rb-visit-go').title, __text(document.querySelector('.rb-visit .rb-recent-facts')).endsWith('choose them again')]"),
                  ['This browser gives a page no way back to a file on the disk: choose one.h5, two.h5 again', True])
        asked.clear()
        await page.click('.rb-visit-go')
        for _ in range(200):
            if asked:
                break
            await asyncio.sleep(0.05)
        check(f'the browser\'s dialog opens at once{" again" if chosen else ""}', [a['mode'] for a in asked], ['selectMultiple'])
        if not chosen:
            continue
        await page.send('DOM.setFileInputFiles', files=[f'{folder}/{name}' for name in chosen], backendNodeId=asked[0]['backendNodeId'])
        n = min(2, len(chosen))
        await page.until(f"__atRest({n}) && selectionNow().items.length === 1 && __drawn()", 'they are open')
        check(f'  {n} chosen: {"what is left out is said" if says else "all is as it was, and no more is opened"}', await page.ev('[__told(), fileOrder, selectionNow().items[0]]'),
              [says, ['one.h5', 'two.h5'][2 - n:], {'path': '/dose/lake/C-14', 'fileKey': 'two.h5'}])
        # (the page writes its own visit as it goes, which would lie over the one put back here)
        await page.ev(f"clearTimeout(_visitTimer); _visitBegun = false; recentTransaction('readwrite', s => s.put({{ id: '@visit', ...{json.dumps(kept)}, when: Date.now() }}))")
    await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        files_of(folder)
        with h5py.File(folder + '/three.h5', 'w') as f:
            f['other'] = np.arange(3.0)
        async with Browser() as browser:
            for part, run in (('closed', of_closed), ('visit', of_visit), ('less', of_less), ('asked', of_asked)):
                if part in asked:
                    await run(browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
