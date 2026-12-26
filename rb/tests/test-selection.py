#!/usr/bin/env python3
"""A range of the tree's rows selected, and the steps back and forward.

    range    Shift+click selects the datasets in view from the row chosen last
             to this one, or the groups that draw a chart where both are
             groups; with Ctrl they are added. At most a hundred.
    keys     Shift with the tree's keys draws the range out, marked at once and
             made when the keys rest; Shift+Space takes it to the cursor
    steps    the two arrows by the tree's heading, and Alt with an arrow key,
             go back to the selection before and forward again: with the axes
             its chart was left with, past what an unticked file holds, and
             with the rows brought into view

Uses the committed fixtures sample-a.h5 and sample-b.h5, and small files made
in the page. Start the server and the browser as in README.md, then

    python3 rb/tests/test-selection.py [range | keys | steps]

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
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


TOTAL = '/biosphere/vault_A/mire/total'
FLUX = '/geosphere/near_field/flux'
ALL = ['Ac-227', 'Cl-36', 'I-129', 'Nb-94', 'Ni-59', 'Ra-226', 'Se-79', 'Th-230', 'U-238']
A, B = 'sample-a.h5', 'sample-b.h5'
ALT, SHIFT = 1, 8
CTRL = 4 if sys.platform == 'darwin' else 2     # (Ctrl+click is a right-click on a Mac: Cmd)

HELPERS = r"""(() => {
  window.__tree = document.getElementById('tree');
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__idle = () => __until(() => !_updateTabsDebounceTimer && __tree.getAttribute('aria-busy') !== 'true');
  window.__drawn = () => __until(() => {
    const l = document.querySelector('.plotly-loading');
    return !_rangeUnderWay && (!l || l.style.display === 'none') && _stepShown === (selectionNow().mode === 'none' ? null : _steps[_stepAt]);
  });
  window.__row = (path, file) => findTreeItem(path, { fileKey: file || null, root: __tree });
  // What is selected: the names, in order, with the file's letter when it is not the first's
  window.__names = () => selectionNow().items.map(i => i.path.split('/').pop() + (i.fileKey && i.fileKey !== 'sample-a.h5' ? ` in ${i.fileKey}` : ''));
  window.__marked = () => [...__tree.querySelectorAll('.tree-item[aria-selected="true"]')]
    .filter(r => r.classList.contains('selected') || (r.classList.contains('group') && r.classList.contains('expanded'))).map(r => r.dataset.path.split('/').pop());
  window.__lines = () => {
    const pd = document.getElementById('plotlyChart');
    return document.getElementById('plotlyChartContainer').classList.contains('visible') ? (pd.data || []).filter(t => t.name && !t._isCIBand).map(t => t.name) : null;
  };
  window.__steps = () => {
    const box = document.getElementById('stepButtons');
    return box.hidden ? null : [...box.querySelectorAll('button')].map(b => b.getAttribute('aria-disabled') === 'true' ? '' : b.title);
  };
  window.__middle = (path, file) => {
    const row = __row(path, file);
    row.scrollIntoView({ block: 'nearest' });
    const r = row.querySelector('.tree-label').getBoundingClientRect();
    return [r.left + 6, r.top + r.height / 2];
  };
  window.__make = async (name, build) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/sel-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const w = new File(path, 'w');
    try { build(w); } finally { w.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    await ingestHdf5Buffer(name, bytes.buffer);
    await updateTabs(true);
    await __idle();
  };
  window.__draws = 0;
  window.__keys = [];
  addEventListener('keydown', () => { __keys.push(performance.now()); }, true);
  EventBus.on('selection:changed', () => { window.__draws++; });
  window.__told = [];
  const tell = notifyUser;
  notifyUser = (text, ...rest) => { __told.push(String(text)); return tell(text, ...rest); };
  return true;
})()"""


class Driven:
    """The page, driven as a reader would: real clicks and keys, and checks that wait for their answer."""

    def __init__(self, page):
        self.page, self.ev = page, page.ev

    async def click(self, path, file=A, mods=0):
        x, y = await self.ev(f'__middle({json.dumps(path)}, {json.dumps(file)})')
        for kind, buttons in (('mousePressed', 1), ('mouseReleased', 0)):
            await self.page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'buttons': buttons,
                                                              'clickCount': 1, 'modifiers': mods})
        await self.ev('__drawn()')

    async def key(self, name, mods=0):
        code = {'ArrowDown': 40, 'ArrowUp': 38, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'Enter': 13, ' ': 32}[name]
        p = {'key': name, 'code': 'Space' if name == ' ' else name, 'windowsVirtualKeyCode': code, 'modifiers': mods}
        await self.page.send('Input.dispatchKeyEvent', dict(p, type='rawKeyDown'))
        await self.page.send('Input.dispatchKeyEvent', dict(p, type='keyUp'))

    async def comes(self, label, expr, want, secs=20):
        """A check that may take the page a moment."""
        got = None
        for _ in range(int(secs * 10)):
            got = await self.ev(expr)
            if got == want:
                break
            await asyncio.sleep(0.1)
        check(label, got, want)


async def start(bws, open_below=True):
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof waitForH5Wasm === 'function' && typeof _steps !== 'undefined'") is True:
            break
        await asyncio.sleep(0.1)
    await load_samples(page, [A, B])
    await page.ev(HELPERS)
    await page.ev('__idle()')
    if open_below:
        await page.ev(f"openGroupsBelow(__row('/', {json.dumps(A)}))")
        await page.ev(f"__until(() => treeRowInView(__row({json.dumps(TOTAL + '/U-238')}, {json.dumps(A)})))")
    return tid, page, Driven(page)


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


GROUPS = r"""__make('groups.h5', (w) => {
  const n = 8, t = Float64Array.from({ length: n }, (_, i) => i + 1);
  const put = (g, name) => {
    const d = g.create_dataset({ name, data: t, shape: [n], dtype: '<f8' });
    d.create_attribute('time_dependent', 'TRUE');
    d.create_attribute('unit', 'Bq');
  };
  put(w, 'time');
  const bio = w.create_group('bio');
  for (const area of ['a1', 'a2', 'a4']) {
    const g = bio.create_group(area);
    g.create_attribute('IndexLists', ['Radionuclides']);
    g.create_attribute('time_dependent', 'TRUE');
    g.create_attribute('unit', 'Bq');
    put(g, 'Cs-137'); put(g, 'I-129');
  }
  put(bio.create_group('a3'), 'x');
  const many = w.create_group('many');
  for (let i = 0; i < 130; i++) put(many, 'd' + String(i).padStart(3, '0'));
})"""


async def ranges(bws):
    tid, page, on = await start(bws)
    ev = page.ev
    at = lambda name: f'{TOTAL}/{name}'  # noqa: E731
    try:
        print('\na range by the mouse')
        await on.click(at('Cl-36'), mods=SHIFT)
        check('with nothing selected, Shift+click selects the row alone', await ev('[selectionNow().mode, __names()]'), ['single', ['Cl-36']])
        await on.click(at('Ra-226'), mods=SHIFT)
        check('then it selects from that row to the one clicked, both with it', await ev('[selectionNow().mode, __names(), __marked()]'),
              ['multi', ALL[1:6], ALL[1:6]])
        await on.comes('  and they are drawn together', '__lines()', ALL[1:6])
        check('  no text is marked by it', await ev("String(getSelection())"), '')
        await on.click(at('Nb-94'), mods=SHIFT)
        check('again: from the same row, to another', await ev('[__names(), __marked()]'), [ALL[1:4], ALL[1:4]])
        await on.click(at('Ac-227'), mods=SHIFT)
        check('and up from it, in the tree\'s order', await ev('__names()'), ALL[:2])
        await on.click(at('Cl-36'), mods=SHIFT)
        check('to the row it begins at: that one alone, with all that one dataset shows',
              await ev("[selectionNow().mode, __names(), document.getElementById('datasetInfoHeading').firstChild.nodeValue.trim()]"), ['single', ['Cl-36'], 'Dataset Information'])

        await on.click(at('U-238'), mods=CTRL)
        await on.click(at('Se-79'), mods=SHIFT)
        check('it begins at what was added last', await ev('__names()'), ALL[6:])
        await on.click(at('Cl-36'), mods=0)
        await on.click(at('Ni-59'), mods=CTRL)
        await on.click(at('Se-79'), mods=CTRL | SHIFT)
        check('with Ctrl too, the range is added to what is selected', await ev('__names()'), ['Cl-36', 'Ni-59', 'Ra-226', 'Se-79'])

        print('\nwhat is in it')
        await on.click(FLUX)
        await on.click('/time', B, mods=SHIFT)
        check('over two files: what is in view of each, nothing in a closed group', await ev('__names()'),
              ['flux', 'time', 'time in sample-b.h5'])
        await on.click(at('Th-230'))
        await on.click('/geosphere', mods=SHIFT)
        check('to a group: the datasets on the way', await ev('__names()'), ALL[7:])
        # (the groups of what is found are loaded a moment later, and the rows move)
        await ev("(async () => { filterTree('-2'); await __until(() => !_searchExpansionState.inProgress); await __wait(200); })()")
        await on.click(at('Ac-227'))
        await on.click(at('U-238'), mods=SHIFT)
        check('of a tree that is searched, what the search shows', await ev('__names()'), ['Ac-227', 'Ra-226', 'Th-230', 'U-238'])
        await ev("filterTree('')")
        await on.click(at('Cl-36'))
        await ev(f"setGroupOpen(__row({json.dumps(TOTAL)}, {json.dumps(A)}), false)")
        await on.click(FLUX, mods=SHIFT)
        check('where the row it would begin at is not in view, the row clicked alone', await ev('[selectionNow().mode, __names()]'), ['single', ['flux']])

        print('\ngroups')
        await ev(GROUPS)
        await ev("openGroupsBelow(__row('/', 'groups.h5'))")
        await ev("__until(() => __row('/many/d129', 'groups.h5'))")
        await ev("for (const a of ['a1', 'a2', 'a3', 'a4']) setGroupOpen(__row('/bio/' + a, 'groups.h5'), false)")
        await on.click('/bio/a1', 'groups.h5')
        await on.click('/bio/a4', 'groups.h5', mods=SHIFT)
        check('between two groups: those that draw a chart', await ev('[selectionNow().mode, selectionNow().items.map(i => i.path), __marked()]'),
              ['groups', ['/bio/a1', '/bio/a2', '/bio/a4'], ['a1', 'a2', 'a4']])
        await on.click('/bio/a2', 'groups.h5', mods=SHIFT)
        check('  fewer of them', await ev('selectionNow().items.map(i => i.path)'), ['/bio/a1', '/bio/a2'])
        await on.click('/bio/a3', 'groups.h5')
        await on.click('/bio', 'groups.h5', mods=SHIFT)
        check('  from a group that draws none to another: those between that do', await ev('selectionNow().items.map(i => i.path)'), ['/bio/a1', '/bio/a2'])
        await on.click('/', 'groups.h5')
        await on.click('/bio', 'groups.h5', mods=SHIFT)
        check('  and where there is none at all, the group clicked alone', await ev('[selectionNow().mode, selectionNow().items.map(i => i.path)]'), ['group', ['/bio']])

        print('\na long one')
        await on.click('/many/d000', 'groups.h5')
        await on.click('/many/d129', 'groups.h5', mods=SHIFT)
        check('a hundred of them, from where it begins, and the reader is told',
              await ev('(() => { const n = selectionNow().items; return [n.length, n[0].path, n[99].path, __told.slice(-1)[0]]; })()'),
              [100, '/many/d000', '/many/d099', 'Selected the first 100 of the 130 there: a range takes no more at a time.'])
        await on.click('/many/d129', 'groups.h5')
        await on.click('/many/d000', 'groups.h5', mods=SHIFT)
        check('  upwards too', await ev('(() => { const n = selectionNow().items; return [n.length, n[0].path, n[99].path]; })()'), [100, '/many/d030', '/many/d129'])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def keys(bws):
    tid, page, on = await start(bws)
    ev = page.ev
    at = lambda name: f'{TOTAL}/{name}'  # noqa: E731
    cursor = "(__tree.querySelector('.tree-cursor') || { dataset: {} }).dataset.path"
    try:
        print('\na range by the keys')
        # One key after another; again where the machine brought them more
        # slowly than the page waits for the next, which is a rest between them.
        for _ in range(8):
            await on.click(at('Cl-36'))
            await ev('__draws = 0; __keys.length = 0')
            for _ in range(3):
                await on.key('ArrowDown', SHIFT)
            marked = await ev('__marked()')
            in_time = await ev('__keys.every((t, i) => !i || t - __keys[i - 1] < RANGE_KEYS_REST_MS - 20)')
            if in_time:
                break
        check('its rows are marked at once', marked, ALL[1:5])
        await on.comes('and it is made when the keys rest', '[__names(), !_rangeUnderWay]', [ALL[1:5], True])
        if in_time:
            check('  once, however many keys', await ev('__draws'), 1)
        else:
            print('      (whether once, however many keys: they came too slowly eight times over to tell)')
        await on.comes('  and drawn', '__lines()', ALL[1:5])
        await on.key('ArrowUp', SHIFT)
        await on.key('ArrowUp', SHIFT)
        await on.comes('Shift+Up takes it in again', '[__names(), __marked(), !_rangeUnderWay]', [ALL[1:3], ALL[1:3], True])
        for _ in range(2):
            await on.key('ArrowUp', SHIFT)
        await on.comes('  and past where it begins, the other way', '[__names(), !_rangeUnderWay]', [ALL[:2], True])
        await on.key('End', SHIFT)
        await on.comes('Shift+End takes it to the last row', '[__names(), !_rangeUnderWay]',
                       [ALL[1:] + ['flux', 'time', 'time in sample-b.h5'], True])

        print('\nwith the cursor elsewhere')
        await on.click(at('Cl-36'))
        for _ in range(3):
            await on.key('ArrowDown')
        check('an arrow alone moves the cursor and selects nothing', await ev(f'[__names(), {cursor}]'), [['Cl-36'], at('Ni-59')])
        await on.key('ArrowDown', SHIFT)
        await on.comes('Shift from a row that is not selected begins there', '[__names(), !_rangeUnderWay]', [ALL[4:6], True])
        await on.click(at('Cl-36'))
        for _ in range(2):
            await on.key('ArrowDown')
        await on.key(' ', SHIFT)
        await on.comes('Shift+Space takes the row chosen last to the cursor', '__names()', ALL[1:4])
        for _ in range(3):
            await on.key('ArrowDown')
        await on.key('Enter', CTRL | SHIFT)
        await on.comes('with Ctrl too, as a click', '__names()', ALL[1:7])

        print('\nleft for something else before the keys rest')
        await on.click(at('Cl-36'))
        await on.key('ArrowDown', SHIFT)
        await on.click(at('U-238'))
        await ev('__wait(500)')
        check('the click is what is selected', await ev('[__names(), __marked()]'), [['U-238'], ['U-238']])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def steps(bws):
    tid, page, on = await start(bws)
    ev = page.ev
    at = lambda name: f'{TOTAL}/{name}'  # noqa: E731
    preset = "document.getElementById('presetSelect').selectedOptions[0].textContent.trim()"
    axes = f"(() => {{ const l = document.getElementById('plotlyChart')._fullLayout; return [l.xaxis.range.map(v => Math.round(v)), l.xaxis.autorange === true, {preset}]; }})()"
    press = lambda by: f"document.querySelector('#stepButtons button[data-by=\"{by}\"]').click()"  # noqa: E731
    try:
        print('\nback and forward')
        check('no arrows before there is a selection to go to', await ev('__steps()'), None)
        await on.click(at('Cl-36'))
        check('  nor with the first', await ev('__steps()'), None)
        await on.click(at('Ra-226'))
        await on.click(TOTAL)
        check('then two arrows by the heading, the one back saying where to', await ev('__steps()'), ['Back to Ra-226 (Alt+←)', ''])
        await ev(press(-1))
        await on.comes('back is to the selection before', '[selectionNow().mode, __names(), __marked(), __lines(), __steps()]',
                       ['single', ['Ra-226'], ['Ra-226'], ['Ra-226'], ['Back to Cl-36 (Alt+←)', 'Forward to total (a group) (Alt+→)']])
        await ev(press(-1))
        await on.comes('  and to the one before that, the first', '[__names(), __steps()]', [['Cl-36'], ['', 'Forward to Ra-226 (Alt+→)']])
        await ev(press(-1))
        await ev('__drawn()')
        check('  where back does nothing', await ev('__names()'), ['Cl-36'])
        await ev(press(1))
        await ev('__drawn()')
        await ev(press(1))
        await on.comes('forward again, to the group and its chart', '[selectionNow().mode, __names(), (__lines() || []).length > 5]', ['group', ['total'], True])
        await ev(press(-1))
        await on.comes('  (back one)', '__names()', ['Ra-226'])
        await on.click(FLUX)
        check('a selection made from there is what is ahead no more', await ev('__steps()'), ['Back to Ra-226 (Alt+←)', ''])

        print('\nthe keys')
        await on.key('ArrowLeft', ALT)
        await on.comes('Alt+Left in the tree goes back', '__names()', ['Ra-226'])
        await on.key('ArrowRight', ALT)
        await on.comes('  Alt+Right forward', '__names()', ['flux'])
        took = """((el, mods = {}) => { const e = new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true, ...mods }); el.dispatchEvent(e); return e.defaultPrevented; })"""
        check('  taken with no step left that way too, since it is the browser\'s own way off the page', await ev(f'{took}(document.body)'), True)
        check('  with another key held it is left alone', await ev(f'{took}(document.body, {{ shiftKey: true }})'), False)
        check('  in the search it is the text\'s on a Mac, and back elsewhere', await ev(f"{took}(document.getElementById('treeSearch'))"),
              not await ev("/^(Mac|iP)/.test(navigator.platform)"))
        await ev('openUrlDialog()')
        check('  and not while a dialog is open', await ev(f'{took}(document.body)'), False)
        await ev('closeUrlDialog()')

        print('\nwhat one step is')
        await on.click(at('Cl-36'))
        await on.click(at('Nb-94'), mods=SHIFT)
        await on.click(at('Ni-59'), mods=SHIFT)
        check('a range drawn out further is one step', await ev('__steps()'), ['Back to Cl-36 (Alt+←)', ''])
        await on.click(at('U-238'), mods=CTRL)
        check('  a dataset added is another', await ev('__steps()'), ['Back to 4 datasets (Alt+←)', ''])
        n = await ev('_steps.length')
        await on.click(at('U-238'))
        await on.click(at('U-238'))
        check('  the same selection again is none', await ev('_steps.length') - n, 1)
        await on.click(at('U-238'), mods=CTRL)
        check('  nothing selected is none either: back is to what was', await ev("[selectionNow().mode, __steps()[0]]"), ['none', 'Back to U-238 (Alt+←)'])
        await ev(press(-1))
        await on.comes('    and it is selected again', '[__names(), __lines()]', [['U-238'], ['U-238']])

        print('\nthe axes it was left with')
        await ev("(async () => { await __drawn(); await Plotly.relayout('plotlyChart', { 'xaxis.range[0]': 2000, 'xaxis.range[1]': 6000 }); })()")
        zoomed = [[2000, 6000], False, 'Custom ✱']
        await on.comes('  (zoomed)', axes, zoomed)
        await on.click(at('Cl-36'))
        await on.comes('  another dataset is drawn whole', f'{axes}.slice(1)', [True, 'Auto range'])
        await ev(press(-1))
        await on.comes('back to a chart that was zoomed, it is zoomed', axes, zoomed)
        await ev(press(1))
        await on.comes('  and forward to one that was not, it is whole', f'{axes}.slice(1)', [True, 'Auto range'])
        await ev("(() => { const s = document.getElementById('presetSelect'); s.value = 'dose'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await on.comes('  (a preset chosen)', preset, 'SFR Dose')
        await ev("(async () => { await __wait(300); })()")
        dose = await ev(axes)
        await on.click(at('Ac-227'))
        await on.comes('  (another dataset)', preset, 'Auto range')
        await ev(press(-1))
        await on.comes('a preset is the chart\'s again, by its name', axes, dose)
        await on.click(at('Ac-227'))
        await ev("(async () => { await __drawn(); await Plotly.relayout('plotlyChart', { 'xaxis.range[0]': 2, 'xaxis.range[1]': 4 }); toggleAxesLock(); })()")
        locked = await ev(axes)
        await ev(press(-1))
        await on.comes('  (axes locked, and back)', '__names()', ['Cl-36'])
        await ev('(async () => { await __drawn(); await __wait(300); })()')
        check('with the axes locked, they stay as they are locked', await ev(f'[{axes}, _axesLocked]'), [locked, True])
        await ev('toggleAxesLock()')

        print('\nthe files and the tree')
        await on.click('/time', B)
        await on.click(at('Se-79'))
        await ev(f"(async () => {{ toggleFileState({json.dumps(B)}); await __wait(60); await __idle(); await __drawn(); }})()")
        check('a step of a file not ticked is passed over', await ev('__steps()[0]'), 'Back to Ac-227 (Alt+←)' if (await ev("_steps[_stepAt - 2].items[0].path.endsWith('Ac-227')")) else 'Back to Cl-36 (Alt+←)')
        await ev(f"(async () => {{ toggleFileState({json.dumps(B)}); await __wait(60); await __idle(); await __drawn(); }})()")
        check('  and is there again once it is', await ev('__steps()[0]'), 'Back to time (Alt+←)')
        await ev(f"setGroupOpen(__row('/biosphere', {json.dumps(A)}), false)")
        await ev(press(-1))
        await on.comes('  (gone to)', '__names()', ['time in sample-b.h5'])
        check('  (its rows out of view)', await ev(f"treeRowInView(__row({json.dumps(at('Se-79'))}, {json.dumps(A)}))"), False)
        await ev(press(1))
        await on.comes('the row gone to is brought into view, the groups over it opened',
                       f"[__names(), treeRowInView(__row({json.dumps(at('Se-79'))}, {json.dumps(A)}))]", [['Se-79'], True])
        await ev("document.querySelector('#treeModeContainer button[data-value=\"union\"]').click()")
        await ev('(async () => { await __wait(80); await __idle(); await __drawn(); })()')
        await ev(press(-1))
        await on.comes('in the merged tree a step is of every file', '[__names(), selectionNow().items[0].fileKey]', [['time'], None])

        print('\nhow many')
        await ev("(async () => { for (let i = 0; i < 130; i++) putSelection({ mode: 'single', items: [{ path: i % 2 ? '/time' : '/geosphere/near_field/flux', fileKey: null }] }); await __drawn(); })()")
        check('a hundred are kept', await ev('[_steps.length, _stepAt]'), [100, 99])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


PARTS = {'range': ranges, 'keys': keys, 'steps': steps}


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
