#!/usr/bin/env python3
"""The reader's place, kept while the files and the tree's mode change.

    the tree       a file opened, ticked, moved, read again or closed changes
                   that file's tree and leaves the others as they were, their
                   groups open and the rows in view in view; the tree is of
                   the files that are ticked, in their order
    the selection  stays while its file does, its chart not drawn again; a
                   file read again draws it from the new one, zoomed as it was
    the modes      ∅, ∩ and ∪ keep what is open and what is selected, as far
                   as the new tree has it, and a file unticked and ticked
                   again leaves the mode; files that share nothing are shown apart
    the marks      a row is marked selected by its path and its file
    the search     stays in the box and is looked for in the new tree; put
                   away, it leaves no arrow drawn open over a closed group

Uses the committed fixtures sample-a.h5 and sample-b.h5, and small files made
in the page. Start the server and the browser as in README.md, then

    python3 rb/tests/test-place.py [apart | modes | search]

A part named after it runs alone.

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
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


TOTAL = '/biosphere/vault_A/mire/total'
I129 = TOTAL + '/I-129'
FLUX = '/geosphere/near_field/flux'

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__tree = document.getElementById('tree');
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__idle = () => __until(() => !_updateTabsDebounceTimer && __tree.getAttribute('aria-busy') !== 'true');
  // The chart is on the screen, drawn, and has stopped being drawn
  window.__drawn = async () => {
    await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
    await __wait(400);
  };
  window.__roots = () => [...__tree.querySelectorAll('.root-node')].map(r => r.getAttribute('data-file') || r.querySelector('.tree-label').textContent.trim());
  window.__open = (file) => [...__tree.querySelectorAll('.tree-item.group')]
    .filter(r => (r.getAttribute('data-file') || null) === file && r.nextElementSibling.classList.contains('expanded')).map(r => r.getAttribute('data-path'));
  window.__marked = () => [...__tree.querySelectorAll('.tree-item.selected, .tree-item.group.expanded')].map(r => [r.getAttribute('data-file'), r.getAttribute('data-path')]);
  window.__said = () => [...__tree.querySelectorAll('.tree-item[aria-selected="true"]')].map(r => [r.getAttribute('data-file'), r.getAttribute('data-path')]);
  window.__row = (path, file) => findTreeItem(path, { fileKey: file || null, root: __tree });
  window.__chart = () => {
    const pd = document.getElementById('plotlyChart');
    return document.getElementById('plotlyChartContainer').classList.contains('visible')
      ? (pd.data || []).filter(t => t.name && !t._isCIBand).map(t => t.name) : null;
  };
  window.__panel = () => [...document.querySelectorAll('#info h4')].map(h => h.textContent);
  window.__fixture = async (name) => (await fetch('./rb/tests/fixtures/' + name)).arrayBuffer();
  window.__openAs = async (name, from) => { await ingestHdf5Buffer(name, await __fixture(from)); await updateTabs(true); await __idle(); };
  window.__mode = async (mode) => { document.querySelector(`#treeModeContainer button[data-value="${mode}"]`).click(); await __wait(80); await __idle(); await __drawn(); };
  window.__tick = async (...names) => { for (const n of names) toggleFileState(n); await __wait(60); await __idle(); await __drawn(); };
  // A file of the page's own making: groups and datasets by path
  window.__make = async (name, build) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/place-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const w = new File(path, 'w');
    try { build(w); } finally { w.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    await ingestHdf5Buffer(name, bytes.buffer);
    await updateTabs(true);
    await __idle();
  };
  window.__draws = 0;
  EventBus.on('selection:changed', () => { window.__draws++; });
  return true;
})()"""


async def page_with_samples(bws):
    tid, page = await open_page(bws, settle=6)
    await load_samples(page, ['sample-a.h5', 'sample-b.h5'])
    await page.ev(HELPERS)
    await page.ev('__idle()')
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def apart(bws):
    tid, page = await page_with_samples(bws)
    ev = page.ev
    try:
        print('\nfiles opened')
        check('each file opened shows what is at its root', await ev("[__open('sample-a.h5'), __open('sample-b.h5')]"), [['/'], ['/']])

        await ev(f"goToTreeItem({json.dumps(I129)}, 'sample-a.h5')")
        await ev('__drawn()')
        ways = ['/', '/biosphere', '/biosphere/vault_A', '/biosphere/vault_A/mire', TOTAL]
        check('  (an item gone to, and its chart drawn)', await ev("[__open('sample-a.h5'), __marked(), (__chart() || []).length]"),
              [ways, [['sample-a.h5', I129]], 1])

        print('\nan item is marked by its file')
        await ev(f"expandAndLoadPath('sample-b.h5', {json.dumps(I129)})")
        check('the same path in the other file is not marked, its row drawn later',
              await ev(f"[!!__row({json.dumps(I129)}, 'sample-b.h5'), __marked(), __said()]"),
              [True, [['sample-a.h5', I129]], [['sample-a.h5', I129]]])
        await ev(f"goToTreeItem({json.dumps(TOTAL)}, 'sample-a.h5')")
        await ev('__drawn()')
        await ev("__openAs('sample-c.h5', 'sample-b.h5')")
        await ev(f"expandAndLoadPath('sample-c.h5', {json.dumps(TOTAL)})")
        check('  nor is a group, which is drawn closed as any other',
              await ev(f"[__marked(), __open('sample-c.h5'), __row({json.dumps(TOTAL)}, 'sample-c.h5').getAttribute('aria-expanded')]"),
              [[['sample-a.h5', TOTAL]], ['/'], 'false'])

        print('\na file opened beside them')
        await ev(f"goToTreeItem({json.dumps(I129)}, 'sample-a.h5')")
        await ev('__drawn()')
        await ev('window.__rowWas = __row(%s, "sample-a.h5"); window.__draws = 0; 1' % json.dumps(I129))
        await ev("__openAs('sample-d.h5', 'sample-a.h5')")
        check('the tree is of the four files', await ev('__roots()'), ['sample-a.h5', 'sample-b.h5', 'sample-c.h5', 'sample-d.h5'])
        check('  what was open is open, in rows that are the same', await ev("[__open('sample-a.h5'), window.__rowWas.isConnected]"), [ways, True])
        check('  the selection, its panel and its chart are left alone',
              await ev("[__marked(), __panel(), (__chart() || []).length, window.__draws]"), [[['sample-a.h5', I129]], ['sample-a.h5'], 1, 0])
        check('  and the file\'s own tree is in view, open at its root', await ev("""(() => {
          const box = __tree.getBoundingClientRect(); const row = __row('/', 'sample-d.h5').getBoundingClientRect();
          return [__open('sample-d.h5'), row.top >= box.top - 1 && row.bottom <= box.bottom + 1]; })()"""), [['/'], True])

        print('\nfiles ticked and unticked')
        await ev("__tick('sample-c.h5', 'sample-d.h5')")
        check('two unticked leave the tree', await ev('__roots()'), ['sample-a.h5', 'sample-b.h5'])
        await ev("__tick('sample-b.h5', 'sample-c.h5')")
        check('one unticked and another ticked in a moment: the tree is of the files ticked', await ev('[getEnabledFiles(), __roots()]'),
              [['sample-a.h5', 'sample-c.h5'], ['sample-a.h5', 'sample-c.h5']])
        await ev("setGroupOpen(__row('/geosphere', 'sample-c.h5'), true)")
        await ev("__tick('sample-c.h5')")
        await ev("__tick('sample-c.h5')")
        check('a file ticked again is as it was left', await ev("__open('sample-c.h5')"), ['/', '/geosphere'])
        check('through all of it the selection stayed', await ev("[__marked(), __panel(), (__chart() || []).length, window.__draws]"),
              [[['sample-a.h5', I129]], ['sample-a.h5'], 1, 0])

        print('\nthe order')
        await ev("__tick('sample-b.h5', 'sample-d.h5')")
        await ev("(async () => { reorderFiles(['sample-a.h5', 'sample-d.h5', 'sample-c.h5', 'sample-b.h5']); await __wait(60); await __idle(); })()")
        check('files after the first change places: the tree follows', await ev('__roots()'), ['sample-a.h5', 'sample-d.h5', 'sample-c.h5', 'sample-b.h5'])
        await ev("__tick('sample-d.h5')")
        await ev("(async () => { window.__treeWas = [...__tree.children]; reorderFiles(['sample-d.h5', 'sample-a.h5', 'sample-c.h5', 'sample-b.h5']); await __wait(60); await __idle(); })()")
        check('a file that is not ticked is moved: nothing is drawn again',
              await ev("[...__tree.children].length === window.__treeWas.length && [...__tree.children].every((el, i) => el === window.__treeWas[i])"), True)

        print('\nthe view')
        await page.send('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 520, 'deviceScaleFactor': 1, 'mobile': False})
        await asyncio.sleep(0.4)
        await ev("goToTreeItem(%s, 'sample-c.h5')" % json.dumps(FLUX))
        await ev('__drawn()')
        at = "(() => { const r = __row(%s, 'sample-c.h5'); return Math.round(r.getBoundingClientRect().top - __tree.getBoundingClientRect().top); })()" % json.dumps(FLUX)
        await ev("__row(%s, 'sample-c.h5').scrollIntoView({ block: 'center' })" % json.dumps(FLUX))
        was = await ev(at)
        check('  (the row is part of the way down a tree that is scrolled)', await ev('__tree.scrollTop > 40') and 20 < was, True)
        await ev("__tick('sample-a.h5')")
        now = await ev(at)
        check('a file above goes from the tree: the rows in view stay where they were', abs(now - was) <= 2, True)
        await ev("__tick('sample-a.h5')")
        now = await ev(at)
        check('  and when it is back', abs(now - was) <= 2, True)
        await ev('__tree.scrollTop = 0')
        await ev("__tick('sample-d.h5')")
        check('a tree at its top stays at its top', await ev('[__tree.scrollTop, __roots()[0]]'), [0, 'sample-d.h5'])
        await page.send('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False})

        print('\na file read again')
        await ev(f"goToTreeItem({json.dumps(I129)}, 'sample-a.h5')")
        await ev('__drawn()')
        await ev("Plotly.relayout('plotlyChart', { 'xaxis.range': [10, 500], 'xaxis.autorange': false })")
        zoom = "document.getElementById('plotlyChart').layout.xaxis.range.map(v => Math.round(v))"
        zoomed = await ev(zoom)
        peak = "Math.max(...document.getElementById('plotlyChart').data[0].y.map(Number))"
        was = await ev(peak)
        await ev('window.__draws = 0; window.__rowWas = __row(%s, "sample-a.h5"); 1' % json.dumps(I129))
        await ev("__openAs('sample-a.h5', 'sample-b.h5')")      # other values under the same name
        await ev('__drawn()')
        check('its tree is drawn anew with the same groups open', await ev("[__open('sample-a.h5'), window.__rowWas.isConnected]"), [ways, False])
        check('  the selection is drawn once more, from the new file', [await ev('[__marked(), window.__draws]'), await ev(peak) != was],
              [[[['sample-a.h5', I129]], 1], True])
        check('  zoomed as it was', await ev(zoom), zoomed)

        print('\nfiles closed')
        await ev("(async () => { window.__draws = 0; await removeFile('sample-c.h5'); await __wait(60); await __idle(); })()")
        check('another file closed: its tree goes, the selection stays',
              await ev('[__roots(), __marked(), window.__draws]'), [['sample-d.h5', 'sample-a.h5', 'sample-b.h5'], [['sample-a.h5', I129]], 0])
        # datasets of two files selected together, and one of the files closed
        await ev(f"putSelection({{ mode: 'multi', items: [{{ path: {json.dumps(I129)}, fileKey: 'sample-a.h5' }}, {{ path: {json.dumps(I129)}, fileKey: 'sample-b.h5' }}] }})")
        await ev('__drawn()')
        await ev("(async () => { await removeFile('sample-b.h5'); await __wait(60); await __idle(); await __drawn(); })()")
        check('of two files\' datasets selected, the closed file\'s goes',
              await ev('[selectionNow(), __marked(), (__chart() || []).length]'),
              [{'mode': 'single', 'items': [{'path': I129, 'fileKey': 'sample-a.h5'}]}, [['sample-a.h5', I129]], 1])
        await ev("(async () => { await removeFile('sample-a.h5'); await __wait(60); await __idle(); })()")
        check('the selection\'s file closed: nothing is selected, and no chart is shown',
              await ev("[selectionNow().mode, __marked(), __chart(), !!document.querySelector('#info .rb-nothing')]"), ['none', [], None, True])
        await ev("__openAs('sample-a.h5', 'sample-a.h5')")
        check('a file closed and opened again is open as it was', await ev("__open('sample-a.h5')"), ways)
        await ev("(async () => { for (const n of fileOrder.slice()) await removeFile(n); await __wait(60); await __idle(); })()")
        check('with the last file closed the start screen is there, the tree behind it empty and with no search',
              await ev("[document.getElementById('rbStart').getClientRects().length, __tree.textContent.trim(), document.querySelector('.search-container').classList.contains('visible')]"), [1, '', False])

        print('\nfiles of many rows')
        await ev("__make('wide-1.h5', w => { for (let i = 0; i < 90; i++) w.create_dataset({ name: 'v' + String(i).padStart(3, '0'), data: new Float64Array([i, 2, 3]) }); })")
        check('one opened alone is open at its root however many rows it has', await ev("__open('wide-1.h5')"), ['/'])
        await ev("__make('wide-2.h5', w => { for (let i = 0; i < 90; i++) w.create_dataset({ name: 'v' + String(i).padStart(3, '0'), data: new Float64Array([i, 2, 3]) }); })")
        check('  beside another it is closed, and in view', await ev("""(() => { const b = __tree.getBoundingClientRect(), r = __row('/', 'wide-2.h5').getBoundingClientRect();
          return [__open('wide-2.h5'), r.top >= b.top - 1 && r.bottom <= b.bottom + 1]; })()"""), [[], True])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def modes(bws):
    tid, page = await page_with_samples(bws)
    ev = page.ev
    try:
        print('\nfrom the files apart to the files together')
        await ev(f"goToTreeItem({json.dumps(I129)}, 'sample-a.h5')")
        await ev("setGroupOpen(__row('/geosphere', 'sample-b.h5'), true)")
        await ev('__drawn()')
        ways = ['/', '/biosphere', '/biosphere/vault_A', '/biosphere/vault_A/mire', TOTAL, '/geosphere']
        await ev("__mode('intersect')")
        check('in the intersection the groups open in either tree are open', await ev('[__roots(), __open(null)]'), [['/ (Intersection)'], ways])
        check('  the dataset selected is selected in both files, and drawn for both',
              await ev('[selectionNow().items, __marked(), __panel(), (__chart() || []).length]'),
              [[{'path': I129, 'fileKey': None}], [[None, I129]], ['sample-a.h5', 'sample-b.h5'], 2])
        await ev("setGroupOpen(__row('/geosphere/near_field'), true)")
        await ev("__mode('union')")
        check('on to the union the same', await ev('[__roots(), __open(null), __marked(), (__chart() || []).length]'),
              [['/ (Union)'], ways + ['/geosphere/near_field'], [[None, I129]], 2])
        await ev("__mode('separated')")
        check('and back apart: the first file\'s that has it, its tree open as the union\'s was',
              await ev("[__roots(), __open('sample-a.h5'), selectionNow().items, __marked(), (__chart() || []).length]"),
              [['sample-a.h5', 'sample-b.h5'], ways + ['/geosphere/near_field'], [{'path': I129, 'fileKey': 'sample-a.h5'}], [['sample-a.h5', I129]], 1])
        check('  the other file\'s tree is as it was', await ev("__open('sample-b.h5')"), ['/', '/geosphere'])

        print('\nfiles change in a merged tree')
        await ev("__mode('union')")
        await ev("__openAs('sample-c.h5', 'sample-b.h5')")
        await ev('__drawn()')
        check('a file opened joins it: the mode, what is open and the selection stay, its line is in the chart',
              await ev('[getTreeMode(), __roots(), __open(null), __marked(), (__chart() || []).length, __panel()]'),
              ['union', ['/ (Union)'], ways + ['/geosphere/near_field'], [[None, I129]], 3, ['sample-a.h5', 'sample-b.h5', 'sample-c.h5']])
        await ev("(async () => { reorderFiles(['sample-c.h5', 'sample-a.h5', 'sample-b.h5']); await __wait(60); await __idle(); await __drawn(); })()")
        check('  moved to the front, it is the first in the panel', await ev('__panel()'), ['sample-c.h5', 'sample-a.h5', 'sample-b.h5'])
        await ev("__tick('sample-b.h5', 'sample-c.h5')")
        check('with one file left the tree is its own, the selection too',
              await ev("[getTreeMode(), __roots(), selectionNow().items, (__chart() || []).length, document.getElementById('treeModeContainer').style.display]"),
              ['separated', ['sample-a.h5'], [{'path': I129, 'fileKey': 'sample-a.h5'}], 1, 'none'])
        await ev("__tick('sample-b.h5')")
        check('another ticked again: the mode chosen is back', await ev('[getTreeMode(), __roots(), __marked(), (__chart() || []).length]'),
              ['union', ['/ (Union)'], [[None, I129]], 2])

        print('\nwhat the files do not share')
        await ev("__make('extra.h5', w => { w.create_group('only_here').create_dataset({ name: 'x', data: new Float64Array([1, 2, 3]) }); w.create_dataset({ name: 'time', data: new Float64Array([1, 2, 3]) }); })")
        await ev("(async () => { await goToTreeItem('/only_here/x', null); await __drawn(); })()")
        check('  (a dataset of one file alone, selected in the union)', await ev('selectionNow().items'), [{'path': '/only_here/x', 'fileKey': None}])
        await ev("__mode('intersect')")
        check('a selection the intersection leaves out goes, with its panel',
              await ev("[selectionNow().mode, __marked(), !!document.querySelector('#info .rb-nothing')]"), ['none', [], True])
        await ev("(async () => { await goToTreeItem('/time', null); await __drawn(); })()")
        check('  one they share is there to select', await ev('__marked()'), [[None, '/time']])
        await ev("__make('stranger.h5', w => { w.create_dataset({ name: 'nothing_alike', data: new Float64Array([1, 2]) }); })")
        check('a file opened that shares nothing: each is shown apart, and the page says why',
              await ev("[getTreeMode(), __roots(), (document.querySelector('.failure-banner-text') || {}).textContent]"),
              ['separated', ['sample-c.h5', 'sample-a.h5', 'sample-b.h5', 'extra.h5', 'stranger.h5'][1:],
               'The files ticked now have no path in common, so each is shown in a tree of its own.'])
        check('  the selection is the first file\'s that has it', await ev('selectionNow().items'), [{'path': '/time', 'fileKey': 'sample-a.h5'}])
        await ev("(async () => { for (const n of fileOrder.slice()) await removeFile(n); await __wait(60); await __idle(); })()")

        print('\ngroups together')
        await ev("__openAs('sample-a.h5', 'sample-a.h5')")
        await ev("__openAs('sample-b.h5', 'sample-b.h5')")
        check('the mode does not outlive the files it was chosen for', await ev('getTreeMode()'), 'separated')
        await ev(f"(async () => {{ await goToTreeItem({json.dumps(TOTAL)}, 'sample-b.h5'); await __drawn(); }})()")
        await ev("__mode('intersect')")
        check('a group selected in one file\'s tree is selected in the merged one', await ev('[selectionNow(), __marked(), __panel()]'),
              [{'mode': 'group', 'items': [{'path': TOTAL, 'fileKey': None}]}, [[None, TOTAL]], ['sample-a.h5', 'sample-b.h5']])
        await ev("(() => { document.querySelector('#treeModeContainer button[data-value=\"separated\"]').click(); return 1; })()")
        await ev("(async () => { toggleFileState('sample-a.h5'); await __wait(900); await __idle(); await __drawn(); })()")
        check('the mode changed and the file the selection went to unticked at once: the tree is of what is ticked, and nothing is selected',
              await ev('[__roots(), selectionNow().items, __marked(), __chart()]'), [['sample-b.h5'], [], [], None])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def search(bws):
    tid, page = await page_with_samples(bws)
    ev = page.ev
    find = """(async (term) => { const b = document.getElementById('treeSearch'); b.value = term; b.dispatchEvent(new Event('input', { bubbles: true }));
      await __until(() => currentSearchTerm === term && !window._searchExpansionState.inProgress); await __wait(700); })"""
    found = "[...__tree.querySelectorAll('.tree-item.search-match')].filter(r => r.getClientRects().length).map(r => [r.getAttribute('data-file'), r.getAttribute('data-path')])"
    arrows = """[...__tree.querySelectorAll('.tree-item.group')].filter(r => r.querySelector('.tree-toggle:not(.no-toggle)'))
      .filter(r => r.querySelector('.tree-toggle').classList.contains('collapsed') === r.nextElementSibling.classList.contains('expanded')
                || r.getAttribute('aria-expanded') !== String(r.nextElementSibling.classList.contains('expanded'))).map(r => r.getAttribute('data-path'))"""
    try:
        print('\na search, put away')
        await ev(f"{find}('I-129')")
        check('a search finds in both files what no group open shows', await ev(found), [['sample-a.h5', I129], ['sample-b.h5', I129]])
        await ev("document.getElementById('clearSearch').click()")
        await ev('__wait(400)')
        check('put away, the tree is as it was, and every arrow says what its group is', await ev(f"[__open('sample-a.h5'), {arrows}]"), [['/'], []])

        print('\na file unticked while a search is on')
        await ev(f"{find}('I-129')")
        await ev("__tick('sample-b.h5')")
        check('  (the search is on, in the file left)', await ev(found), [['sample-a.h5', I129]])
        await ev("document.getElementById('clearSearch').click()")
        await ev('__wait(400)')
        await ev("__tick('sample-b.h5')")
        check('  ticked again with the search put away, its tree is whole: nothing hidden, nothing marked', await ev("""(() => {
          const rows = [...__tree.querySelectorAll('.tree-item[data-file="sample-b.h5"]')];
          return [rows.length > 3, rows.filter(r => r.matches('.search-hidden, .search-match') || r.querySelector('.search-highlight')).map(r => r.getAttribute('data-path'))];
        })()"""), [True, []])

        print('\na search while the files and the mode change')
        await ev("setGroupOpen(__row('/geosphere', 'sample-a.h5'), true)")
        await ev(f"{find}('I-129')")
        await ev("__openAs('sample-c.h5', 'sample-b.h5')")
        await ev("(async () => { await __until(() => currentSearchTerm === 'I-129' && !window._searchExpansionState.inProgress); await __wait(900); })()")
        check('a file opened is searched too', await ev(found), [['sample-a.h5', I129], ['sample-b.h5', I129], ['sample-c.h5', I129]])
        await ev("__mode('union')")
        await ev("(async () => { await __until(() => currentSearchTerm === 'I-129' && !window._searchExpansionState.inProgress); await __wait(900); })()")
        check('the word stays in the box when the mode changes, and is found in the new tree',
              await ev(f"[document.getElementById('treeSearch').value, {found}]"), ['I-129', [[None, I129]]])
        await ev("document.getElementById('clearSearch').click()")
        await ev('__wait(400)')
        check('put away, what the reader had opened is open, and not what the search opened', await ev(f"[__open(null), {arrows}]"), [['/', '/geosphere'], []])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


PARTS = {'apart': apart, 'modes': modes, 'search': search}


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


sys.exit(asyncio.run(main()))
