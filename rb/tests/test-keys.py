#!/usr/bin/env python3
"""The tree by keyboard, its menu's own lines, and the search's count.

    the keys      the tree is one stop of the Tab key, and a cursor goes from
                  row to row in it: Up and Down, Right into a group and Left
                  out of it, Home, End, Page Up, Page Down, and a name's first
                  letters. Enter or Space selects the cursor's row as a click
                  does, with Ctrl as a Ctrl+click does; Shift+F10 opens the
                  row's menu. Moving the cursor selects nothing. "/" puts the
                  keyboard in the search, and Down there goes into the tree
    said aloud    the tree and its rows have the roles, levels and states a
                  screen reader goes by, kept as groups open, close and are
                  selected, by key, by mouse and by a search
    the menu      a row's menu also copies its path, and for a group opens
                  or closes every group below it (rb-smui.js, rb-tree.js);
                  opening stops at 500 groups and says so
    the count     under the search box, how many items were found, and where
                  a file had as many as a search loads, that there may be more

Keys and clicks are real ones, sent with CDP's Input domain. The clipboard is
a stand-in: nothing is read from or written to the real one.

Uses the committed fixture sample-a.h5, and a file of 520 groups made in the
page. Start the server and the browser as in README.md, then

    python3 rb/tests/test-keys.py

A part named after it runs alone: keys (the fixture), many (the file of 520
groups).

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
SEND = 'Send to User Interface for statsmodels'
SAVE = 'Save as HDF5…'
COPY = 'Copy the path'
OPEN_BELOW = 'Open every group below'
CLOSE_BELOW = 'Close every group below'

# Where the cursor is, and what the tree says of it
CURSOR = r"""(() => {
  const tree = document.getElementById('tree');
  const rows = [...tree.querySelectorAll('.tree-item.tree-cursor')];
  const row = rows[0];
  return {
    path: row ? row.getAttribute('data-path') : null,
    count: rows.length,
    active: tree.getAttribute('aria-activedescendant'),
    id: row ? row.id : null,
    ring: row ? getComputedStyle(row).outlineStyle : null,
    wide: row ? getComputedStyle(row).outlineWidth : null,
    keys: tree.classList.contains('keys'),
    focus: document.activeElement === tree,
    open: row ? row.getAttribute('aria-expanded') : null,
    selected: row ? row.getAttribute('aria-selected') : null,
  };
})()"""

# The rows a reader sees, in order
SHOWN = r"""[...document.querySelectorAll('#tree .tree-item')].filter(r => r.getClientRects().length).map(r => r.getAttribute('data-path'))"""

ROLES = r"""(() => {
  const tree = document.getElementById('tree');
  const row = (p) => findTreeItem(p, { root: tree });
  const of = (p) => { const r = row(p); return r ? [r.getAttribute('role'), r.getAttribute('aria-level'), r.getAttribute('aria-expanded'), r.getAttribute('aria-selected')] : null; };
  return {
    tree: [tree.getAttribute('role'), tree.tabIndex, tree.getAttribute('aria-multiselectable'), !!tree.getAttribute('aria-label')],
    root: of('/'), group: of('/biosphere'), dataset: of('/time'),
    boxes: [...new Set([...tree.querySelectorAll('.tree-group-children')].map(b => b.getAttribute('role')))],
    unroled: tree.querySelectorAll('.tree-item:not([role="treeitem"])').length,
  };
})()"""

MENU = r"""(() => {
  const m = document.querySelector('.rb-tree-menu');
  if (!m) return null;
  const r = m.getBoundingClientRect();
  const cur = document.querySelector('#tree .tree-item.tree-cursor');
  const c = cur ? cur.getBoundingClientRect() : null;
  return {
    head: m.querySelector('.rb-tree-menu-head').textContent,
    items: [...m.querySelectorAll('button.rb-tree-menu-item')].map(b => b.textContent),
    seps: m.querySelectorAll('.rb-tree-menu-sep').length,
    focus: document.activeElement && m.contains(document.activeElement) ? document.activeElement.textContent : null,
    inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    underRow: c ? Math.abs(r.top - c.bottom) <= 6 && r.left >= c.left : null,
  };
})()"""

COUNT = r"""(() => { const c = document.getElementById('treeSearchCount'); return c.hidden ? null : c.textContent; })()"""

STATE = r"""JSON.stringify({ path: selectedDatasetPath, datasets: selectedDatasets.map(d => d.path), multi: multiSelectMode,
  chart: !!(document.getElementById('plotlyChart').data || []).length })"""

MANY = r"""(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/keys-test-' + Date.now() + '.h5';
  const w = new File(path, 'w');
  try {
    for (let i = 0; i < 520; i++) w.create_group('g' + String(i).padStart(3, '0')).create_group('sub');
  } finally {
    w.close();
  }
  const bytes = FS.readFile(path).slice();
  FS.unlink(path);
  await ingestHdf5Buffer('many.h5', bytes.buffer);
  await updateTabs(true);
  return Object.keys(loadedFiles);
})()"""

KEYS = {'ArrowUp': 38, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'PageUp': 33, 'PageDown': 34,
        'Enter': 13, 'Escape': 27, 'Tab': 9, 'F10': 121, ' ': 32}


async def key(page, name, modifiers=0, pause=0.25):
    """A real key: down and up."""
    params = {'key': name, 'code': 'Space' if name == ' ' else name, 'modifiers': modifiers}
    if name in KEYS:
        params['windowsVirtualKeyCode'] = KEYS[name]
    if name == 'Enter':
        params['text'] = '\r'
    elif len(name) == 1:
        params['text'] = name
    await page.send('Input.dispatchKeyEvent', dict(params, type='keyDown'))
    params.pop('text', None)
    await page.send('Input.dispatchKeyEvent', dict(params, type='keyUp'))
    await asyncio.sleep(pause)


async def cursor(page):
    return await page.ev(CURSOR)


async def where(page):
    return (await page.ev(CURSOR))['path']


async def click_row(page, path, part='.tree-label', button='left'):
    at = await page.ev("""((p, part) => { const row = findTreeItem(p, { root: document.getElementById('tree') }); if (!row) return null;
      row.scrollIntoView({ block: 'nearest' }); const r = (row.querySelector(part) || row).getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2]; })(%s, %s)""" % (json.dumps(path), json.dumps(part)))
    if not at:
        return False
    await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at[0], 'y': at[1]})
    await page.send('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': at[0], 'y': at[1], 'button': button,
                                                 'buttons': 1 if button == 'left' else 2, 'clickCount': 1})
    await page.send('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': at[0], 'y': at[1], 'button': button, 'clickCount': 1})
    await asyncio.sleep(0.4)
    return True


async def pick(page, text, secs=8.0):
    """A line of the open menu pressed. The menu is waited for: on a machine at work a right-click's menu can be
    there some tenths of a second after the click that asked for it, and a line pressed before that is not pressed."""
    press = """((t) => { const b = [...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === t);
      if (!b) return false; b.click(); return true; })(%s)""" % json.dumps(text)
    waited = 0.0
    while True:
        if await page.ev(press):
            if waited:
                print(f'      (the menu was there after {waited:.1f} s)')
            return True
        if waited >= secs:
            print(f'      (no line "{text}" in a menu after {secs:.0f} s)')
            return False
        await asyncio.sleep(0.2)
        waited += 0.2


async def until(page, expr, want, secs=10.0):
    """What an expression comes to, asked for until it is what is wanted or the time is up."""
    waited = 0.0
    while True:
        got = await page.ev(expr)
        if got == want or waited >= secs:
            return got
        await asyncio.sleep(0.2)
        waited += 0.2


async def the_keys(bws):
    tid, page = await open_page(bws, settle=7)
    try:
        await load_samples(page, ['sample-a.h5'])
        await asyncio.sleep(1.5)
        await page.ev("""(() => { window.__copied = [];
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(String(t)); } } }); })()""")

        print('\nwhat the tree says it is')
        r = await page.ev(ROLES)
        check('the tree is a tree, one stop of the Tab key, where several can be selected', r['tree'], ['tree', 0, 'true', True])
        check('a file\'s root is an item of level 1, open in a file opened alone', r['root'], ['treeitem', '1', 'true', 'false'])
        check('a group under it of level 2', r['group'], ['treeitem', '2', 'false', 'false'])
        check('a dataset has no open or closed to say', r['dataset'], ['treeitem', '2', None, 'false'])
        check('a group\'s rows are a group', r['boxes'], ['group'])
        check('every row is an item', r['unroled'], 0)

        print('\ninto the tree, and from row to row')
        await page.ev("document.getElementById('treeSearch').focus()")
        await key(page, 'Tab')
        c = await cursor(page)
        check('Tab from the search goes to the tree', c['focus'], True)
        check('  the cursor is on its first row', [c['path'], c['count']], ['/', 1])
        check('  which the tree names as the one the keys are on', [c['active'], c['id']], ['rbTreeCursor', 'rbTreeCursor'])
        # (the ring comes by a short transition, so its width is waited for)
        check('  and it is ringed', await until(page, f'((c) => [c.ring, c.wide])({CURSOR})', ['solid', '2px'], 5), ['solid', '2px'])
        await key(page, 'ArrowLeft')
        c = await cursor(page)
        check('Left closes the group the cursor is on', [c['path'], c['open'], await page.ev(SHOWN)], ['/', 'false', ['/']])
        await key(page, 'ArrowRight')
        c = await cursor(page)
        check('Right opens the group the cursor is on', [c['path'], c['open'], await page.ev(SHOWN)],
              ['/', 'true', ['/', '/biosphere', '/geosphere', '/time']])
        await key(page, 'ArrowRight')
        check('Right again goes into it', await where(page), '/biosphere')
        await key(page, 'ArrowDown')
        await key(page, 'ArrowDown')
        check('Down goes to the next row, past a closed group', await where(page), '/time')
        await key(page, 'ArrowDown')
        check('  and stays on the last', await where(page), '/time')
        await key(page, 'ArrowUp')
        check('Up goes to the row before', await where(page), '/geosphere')
        await key(page, 'Home')
        check('Home goes to the first row', await where(page), '/')
        await key(page, 'End')
        check('End goes to the last', await where(page), '/time')
        await key(page, 'ArrowLeft')
        check('Left on a dataset goes to the group it is in', await where(page), '/')
        check('nothing is selected by moving the cursor', json.loads(await page.ev(STATE)),
              {'path': None, 'datasets': [], 'multi': False, 'chart': False})

        # down to the nuclides, a group at a time
        await key(page, 'ArrowDown')
        for _ in range(4):
            await key(page, 'ArrowRight', pause=0.5)   # open
            await key(page, 'ArrowRight')               # go in
        check('Right, twice a group, goes down the groups', await where(page), TOTAL + '/Ac-227')
        check('  each open, and saying so', await page.ev(
            "['/biosphere', '/biosphere/vault_A', '/biosphere/vault_A/mire', %s].map(p => findTreeItem(p).getAttribute('aria-expanded'))" % json.dumps(TOTAL)),
            ['true'] * 4)
        check('Right on a dataset does nothing', [await key(page, 'ArrowRight'), await where(page)][1], TOTAL + '/Ac-227')

        print('\nselecting')
        await key(page, 'ArrowDown')
        await key(page, 'Enter', pause=2.5)
        c = await cursor(page)
        s = json.loads(await page.ev(STATE))
        check('Enter selects the cursor\'s row, as a click does', [s['path'], s['datasets'], s['chart']], [TOTAL + '/Cl-36', [TOTAL + '/Cl-36'], True])
        check('  the row says it is selected', [c['path'], c['selected']], [TOTAL + '/Cl-36', 'true'])
        check('  and the keyboard stays in the tree', c['focus'], True)
        await key(page, 'ArrowDown')
        await key(page, 'ArrowDown')
        check('the cursor moves on, the selection stays', [await where(page), json.loads(await page.ev(STATE))['path']], [TOTAL + '/Nb-94', TOTAL + '/Cl-36'])
        await key(page, 'Enter', modifiers=2, pause=2.5)
        s = json.loads(await page.ev(STATE))
        check('Ctrl+Enter adds the row to the selection, as a Ctrl+click does', [s['multi'], s['datasets']], [True, [TOTAL + '/Cl-36', TOTAL + '/Nb-94']])
        check('  both rows say they are selected', await page.ev(
            "[...document.querySelectorAll('#tree .tree-item[aria-selected=\"true\"]')].map(r => r.getAttribute('data-path'))"),
            [TOTAL + '/Cl-36', TOTAL + '/Nb-94'])
        await key(page, 'ArrowUp')
        await key(page, ' ', pause=2.5)
        s = json.loads(await page.ev(STATE))
        check('Space selects too, and alone', [s['multi'], s['datasets']], [False, [TOTAL + '/I-129']])
        check('  the rows no longer selected say so', await page.ev(
            "[...document.querySelectorAll('#tree .tree-item[aria-selected=\"true\"]')].map(r => r.getAttribute('data-path'))"), [TOTAL + '/I-129'])

        print('\na name\'s first letters')
        await key(page, 'n', pause=0.1)
        await key(page, 'i', pause=0.1)
        check('"ni" goes to the name that begins with it', await where(page), TOTAL + '/Ni-59')
        await asyncio.sleep(1.0)
        await key(page, 't', pause=0.1)
        check('after a pause, a letter begins a new word', await where(page), TOTAL + '/Th-230')
        await asyncio.sleep(1.0)
        await key(page, 'n', pause=0.1)
        first = await where(page)
        await key(page, 'n', pause=0.1)
        second = await where(page)
        await key(page, 'n', pause=0.1)
        third = await where(page)
        check('one letter pressed again goes on to the next name with it, and round',
              [first, second, third], [TOTAL + '/Nb-94', TOTAL + '/Ni-59', TOTAL + '/Nb-94'])
        await asyncio.sleep(1.0)
        await key(page, 'q', pause=0.1)
        check('a letter no name begins with leaves the cursor', await where(page), TOTAL + '/Nb-94')
        await asyncio.sleep(1.0)
        await key(page, 'T', modifiers=8, pause=0.05)
        await key(page, ' ', pause=0.3)
        check('a capital is its letter', await where(page), TOTAL + '/Th-230')
        check('a space typed while a name is typed is of the name, and selects nothing',
              json.loads(await page.ev(STATE))['datasets'], [TOTAL + '/I-129'])
        check('typing selected nothing', json.loads(await page.ev(STATE))['datasets'], [TOTAL + '/I-129'])
        await asyncio.sleep(1.0)

        print('\ncloser and further')
        await key(page, 'ArrowLeft')
        check('Left on a dataset goes to its group', await where(page), TOTAL)
        await key(page, 'ArrowLeft')
        c = await cursor(page)
        check('Left on an open group closes it', [c['path'], c['open'], TOTAL + '/Ac-227' in await page.ev(SHOWN)], [TOTAL, 'false', False])
        await key(page, 'ArrowLeft')
        check('Left on a closed group goes to the group above', await where(page), '/biosphere/vault_A/mire')
        await key(page, 'PageDown')
        check('Page Down goes a page on, here to the last row', await where(page), '/time')
        await key(page, 'PageUp')
        check('Page Up a page back, here to the first', await where(page), '/')

        print('\nthe mouse and the cursor')
        await click_row(page, '/geosphere', '.tree-toggle')
        c = await cursor(page)
        check('a press on a row puts the cursor there', c['path'], '/geosphere')
        check('  without the ring, which is the keyboard\'s', [c['keys'], c['ring']], [False, 'none'])
        check('  the arrow clicked opens the group, which says so', c['open'], 'true')
        await key(page, 'ArrowDown')
        c = await cursor(page)
        check('the next key goes on from there, ringed', [c['path'], c['keys'], c['ring']], ['/geosphere/near_field', True, 'solid'])

        print('\nthe row\'s menu')
        await key(page, 'F10', modifiers=8, pause=0.8)
        m = await page.ev(MENU)
        check('Shift+F10 opens the menu of the cursor\'s row', m and m['head'], 'near_field (a group)')
        check('  under the row', m and [m['underRow'], m['inView']], [True, True])
        check('  a group\'s lines: the two there were, its path, and the groups below',
              m and [m['items'], m['seps']], [[SEND, SAVE, COPY, OPEN_BELOW, CLOSE_BELOW], 1])
        check('  the row is selected, as a right-click selects it', json.loads(await page.ev(STATE))['path'], '/geosphere/near_field')
        await key(page, 'End')
        m = await page.ev(MENU)
        check('End goes to the menu\'s last line', m and m['focus'], CLOSE_BELOW)
        await key(page, 'Escape')
        c = await cursor(page)
        check('Escape closes it, and the keyboard is back in the tree', [await page.ev(MENU), c['focus'], c['path']], [None, True, '/geosphere/near_field'])
        # A screen reader's own command for a menu asks the element that has the keyboard, which is the tree, with no button pressed
        await page.ev("document.getElementById('tree').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window }))")
        await asyncio.sleep(0.4)
        m = await page.ev(MENU)
        check('a menu asked of the tree itself, with no button pressed, is the cursor\'s row\'s', m and [m['head'], m['underRow']], ['near_field (a group)', True])
        await key(page, 'Escape')

        await click_row(page, '/time', button='right')
        m = await page.ev(MENU)
        check('a dataset\'s menu has no groups to open', m and m['items'], [SEND, SAVE, COPY])
        await pick(page, COPY)
        await asyncio.sleep(0.3)
        check('Copy the path copies it', await page.ev('window.__copied'), ['/time'])
        check('  and the menu closes', await page.ev(MENU), None)

        await page.ev("closeGroupsBelow(findTreeItem('/'))")
        await click_row(page, '/', button='right')
        await pick(page, OPEN_BELOW)
        await until(page, SHOWN + '.length', 18)
        await asyncio.sleep(0.4)
        shown = await page.ev(SHOWN)
        check('Open every group below opens them all', [len(shown), TOTAL + '/U-238' in shown, '/geosphere/near_field/flux' in shown], [18, True, True])
        check('  and each says it is open', await page.ev(
            "[...document.querySelectorAll('#tree .tree-item.group')].map(r => r.getAttribute('aria-expanded')).filter(v => v !== 'true').length"), 0)
        await click_row(page, '/', button='right')
        await pick(page, CLOSE_BELOW)
        await until(page, SHOWN + '.length', 4)
        await asyncio.sleep(0.3)
        check('Close every group below closes them, and leaves the group itself open', await page.ev(SHOWN), ['/', '/biosphere', '/geosphere', '/time'])
        check('  each saying so', await page.ev(
            "[...document.querySelectorAll('#tree .tree-item.group')].map(r => r.getAttribute('data-path') + ' ' + r.getAttribute('aria-expanded'))"),
            ['/ true', '/biosphere false', '/biosphere/vault_A false', '/biosphere/vault_A/mire false', TOTAL + ' false',
             '/geosphere false', '/geosphere/near_field false'])
        await page.ev('window.KvotVscodeHost = {}')
        await click_row(page, '/biosphere', button='right')
        m = await page.ev(MENU)
        check('in VS Code the menu has its own lines too, and no Send', m and m['items'], [SAVE, COPY, OPEN_BELOW, CLOSE_BELOW])
        await key(page, 'Escape')
        await page.ev('delete window.KvotVscodeHost')

        print('\nthe search')
        await page.ev("document.getElementById('tree').focus()")
        await key(page, '/')
        check('"/" in the tree puts the keyboard in the search', await page.ev('document.activeElement.id'), 'treeSearch')
        check('  with no line under the box before anything is typed', await page.ev(COUNT), None)
        for ch in 'Ra':
            await key(page, ch, pause=0.05)
        await asyncio.sleep(1.6)
        check('what is typed is counted under the box', await page.ev(COUNT), '1 found')
        check('the groups above what is found say they are open', await page.ev(
            "['/', '/biosphere', %s].map(p => findTreeItem(p).getAttribute('aria-expanded'))" % json.dumps(TOTAL)), ['true', 'true', 'true'])
        await key(page, '/', pause=0.1)
        check('"/" in the search is a slash typed', await page.ev("document.getElementById('treeSearch').value"), 'Ra/')
        await page.send('Input.insertText', {'text': '"a" '})
        await asyncio.sleep(0.5)
        check('  and every letter stays as it is typed', await page.ev("document.getElementById('treeSearch').value"), 'Ra/"a" ')
        await key(page, 'Backspace', pause=1.0)
        await page.ev("(() => { const b = document.getElementById('treeSearch'); b.value = 'Ra'; b.dispatchEvent(new Event('input', { bubbles: true })); })()")
        await asyncio.sleep(1.0)
        await key(page, 'ArrowDown')
        c = await cursor(page)
        check('Down in the search goes into the tree, to what was found', [c['focus'], c['path'], c['ring']], [True, TOTAL + '/Ra-226', 'solid'])
        await key(page, 'ArrowDown')
        check('  and Down again stays: a row the search hides is no row to go to', await where(page), TOTAL + '/Ra-226')
        await key(page, 'ArrowLeft')
        await key(page, 'ArrowLeft')
        c = await cursor(page)
        check('Left on a group a search holds open goes to the group above, the group staying open',
              [c['path'], TOTAL + '/Ra-226' in await page.ev(SHOWN)], ['/biosphere/vault_A/mire', True])
        await page.ev("(() => { const b = document.getElementById('treeSearch'); b.value = 'zzz'; b.dispatchEvent(new Event('input', { bubbles: true })); })()")
        await asyncio.sleep(1.2)
        check('a search that finds nothing says so', await page.ev(COUNT), 'Nothing found')
        await page.ev("document.getElementById('clearSearch').click()")
        await asyncio.sleep(0.6)
        check('the search put away, the count goes', await page.ev(COUNT), None)
        check('  and the groups say what they were before it', await page.ev(
            "['/', '/biosphere', %s].map(p => findTreeItem(p).getAttribute('aria-expanded'))" % json.dumps(TOTAL)), ['true', 'false', 'false'])

        print('\n"/" elsewhere')
        await page.ev('document.activeElement.blur()')
        await key(page, '/')
        check('"/" with the keyboard nowhere goes to the search', await page.ev('document.activeElement.id'), 'treeSearch')
        await page.ev('document.activeElement.blur(); openVscodeDialog()')
        await asyncio.sleep(0.4)
        await key(page, '/')
        check('with a dialog open it does not', await page.ev('document.activeElement.id') != 'treeSearch', True)
        await page.ev('closeVscodeDialog()')

        print('\na tree drawn again')
        # (a file's tree stays as it is when files change round it; the file read again has its tree drawn anew)
        REOPEN = "(async () => { await ingestHdf5Buffer('sample-a.h5', await (await fetch('./rb/tests/fixtures/sample-a.h5')).arrayBuffer()); await updateTabs(true); })()"
        await page.ev("document.getElementById('tree').focus()")
        await key(page, 'Home')
        await key(page, 'ArrowDown')
        await key(page, 'ArrowRight', pause=0.6)
        await key(page, 'End')
        await key(page, 'ArrowUp')
        before, shown = await where(page), await page.ev(SHOWN)
        await page.ev('window.__rowWas = document.getElementById("rbTreeCursor"); 1')
        await page.ev(REOPEN)
        c = await cursor(page)
        check('the file read again is drawn again as it was, and the cursor is on the row it was on',
              [before, await page.ev(SHOWN) == shown, len(shown) > 4, c['path'], c['count'], await page.ev('window.__rowWas.isConnected')],
              ['/geosphere', True, True, '/geosphere', 1, False])
        check('  the keyboard is still in the tree, which names the cursor\'s row',
              [c['focus'], c['active'], await page.ev("document.getElementById('rbTreeCursor') === document.querySelector('#tree .tree-cursor')")],
              [True, 'rbTreeCursor', True])
        await key(page, 'ArrowUp')
        check('  and the keys go on from it', await where(page), '/biosphere/vault_A')
        check('nothing on the console', page.logs[:3], [])
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()


async def many_groups(bws):
    print('\na file of 520 groups')
    tid, page = await open_page(bws, settle=7)
    try:
        check('the file is open', await page.ev(MANY, timeout=120), ['many.h5'])
        await asyncio.sleep(1.0)
        opened = await page.ev("openGroupsBelow(findTreeItem('/'))", timeout=180)
        await asyncio.sleep(0.5)
        check('Open every group below stops at 500 groups', [opened, await page.ev(
            "[...document.querySelectorAll('#tree .tree-item.group[aria-expanded=\"true\"]')].length")], [500, 500])
        check('  and says that it has', await page.ev("(document.querySelector('.failure-banner-text') || {}).textContent"),
              'Opened 500 groups, and left the rest closed: open them as you come to them.')
        await page.ev("closeGroupsBelow(findTreeItem('/'))")
        check('Close every group below closes them', await page.ev(
            "[...document.querySelectorAll('#tree .tree-item.group[aria-expanded=\"true\"]')].map(r => r.getAttribute('data-path'))"), ['/'])
        await page.ev("document.getElementById('tree').focus()")
        await page.ev("setTreeCursor(findTreeItem('/g000'))")
        await key(page, 'ArrowRight', pause=0.6)    # open g000
        await key(page, 'ArrowRight')               # into it: its one group, which is empty
        await key(page, 'ArrowRight', pause=0.6)    # open that
        at = await where(page)
        await key(page, 'ArrowRight')
        check('Right on an open group with nothing in it stays on it', [at, await where(page), await page.ev(
            "findTreeItem('/g000/sub').getAttribute('aria-expanded')")], ['/g000/sub', '/g000/sub', 'true'])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
        await bws.recv()

    # A page of its own: the groups' rows not in the tree yet, as in a file just opened
    tid, page = await open_page(bws, settle=7)
    try:
        await page.ev(MANY, timeout=120)
        await asyncio.sleep(1.0)
        await page.ev("(() => { const b = document.getElementById('treeSearch'); b.value = 'sub'; b.dispatchEvent(new Event('input', { bubbles: true })); })()")
        said = None
        for _ in range(120):
            await asyncio.sleep(0.5)
            said = await page.ev(COUNT)
            if said and 'more' in said:
                break
        check('a search with more matches than it loads counts those in the tree, and says there may be more',
              said, '200 found; there may be more in groups not opened')
        await page.ev("(() => { const b = document.getElementById('treeSearch'); b.value = 'g51'; b.dispatchEvent(new Event('input', { bubbles: true })); })()")
        await asyncio.sleep(2.0)
        check('another search has its own count, and no such note', await page.ev(COUNT), '10 found')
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
    run = parts('keys', 'many')
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        if run('keys'):
            await the_keys(bws)
        if run('many'):
            await many_groups(bws)

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    sys.exit(1 if failures else 0)


asyncio.run(main())
