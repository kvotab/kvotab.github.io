"""Kompartment's bar over the diagram, on the Build tab.

The bar floats over the top of the canvas and holds what the canvas's
right-click menu is reached for most for: blocks to add, what is drawn, the
zoom. A click on a block's button adds one in the middle of the view, on the
nearest place nothing is drawn at; a drag drops it where it is let go. Its
menus are the canvas menu's own. It can be put away, which this browser
remembers. See kompartment/src/ui/canvasbar.js.

Checked with real presses and drags, on the landscape model:
  - the bar is up, at the top of the canvas, one stop for Tab, and a fitted
    diagram starts below it;
  - a click on Compartment adds one in the middle of what can be seen, and
    selects it; a second click adds another beside it rather than on it;
  - a drag of Expression drops one centred where it is let go, an outline of
    it following the pointer on the way; Escape during a drag adds nothing;
  - Show opens the canvas menu's own Show, under the button, and a second
    press closes it;
  - the grid switch follows the setting both ways, the canvas menu's tick
    with it; the zoom buttons and the level between them agree;
  - the arrow keys move along the bar, and Down opens a menu that Escape
    closes, the focus back on its button;
  - Arrange's Align, Order, Group and Flip are grey with nothing selected;
    with two blocks selected Align and Group come on, Align's menu has the
    eight with a picture each, and Align top puts the two on one line; Group…
    makes a group of them, named as asked, and Ungroup takes it away again;
    with a shape selected Order and Flip come on, Send backward and Bring
    forward move it a step among the shapes, and Flip turns it over;
  - inside a transport the sub-system button is off and More starts with a
    transport operation;
  - × puts the bar away, a reload keeps it away, and Canvas ▸ Show toolbar
    brings it back;
  - on a canvas narrower than the bar its sets of buttons go to a second row
    whole: the bar is one row at a window of 1,500 px and of 1,440 px; at
    1,300 px it is two, no set broken and no button alone on a row, the (i)
    and the × at the end of the first, the line before a row's first set cut
    off and the line between two sets of a row drawn, and a fitted diagram
    starts under the taller bar; at 700 px the (i) and the × are on a row of
    their own over the sets;
  - Ctrl or ⌘ with Enter in the box for a shape's words sets them and runs
    nothing, the page's own Ctrl or ⌘ with Enter, which runs the model, not
    hearing it: the runs asked of the page's worker are counted, and the same
    keys on the diagram are counted as one;
  - every Escape sent here is taken by the page, cancelled where it acts, so
    the browser does nothing with it -- Chrome on a Mac, left an Escape with no
    text, as a program sends one, opens its About page, and the next test in
    the same browser could hang -- and the browser opened no page of its own;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=landscape.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# What the page asks of its workers, by kind: a run is one message of the kind `run`.
POSTED = """window.__posted = [];
{ const W = window.Worker;
  window.Worker = function (...a) { const w = new W(...a); const post = w.postMessage.bind(w);
    w.postMessage = (m, ...r) => { window.__posted.push(m && m.type); return post(m, ...r); }; return w; }; }"""
RUNS = "window.__posted.filter((t) => t === 'run').length"
# The bar's rows: every button and label by the row it is on, each set's place among the sets, and where the (i) and
# the × are. A row is told by the middle of what is on it, which a label and a button of one row share. Only what is
# on show: *Select several* is there for a screen to touch, and nowhere else.
ROWS = """JSON.stringify((() => {
  const bar = document.querySelector('.canvas-bar'), box = bar.getBoundingClientRect();
  const sets = bar.querySelector('.canvas-bar-sets'), within = sets.getBoundingClientRect();
  const mid = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
  const seen = (e) => e.getClientRects().length > 0;
  const all = [...bar.querySelectorAll('button, .canvas-bar-what')].filter(seen);
  const mids = [...new Set(all.map((e) => Math.round(mid(e))))].sort((a, b) => a - b);
  const tops = mids.filter((m, i) => i === 0 || m - mids[i - 1] > 8);
  const row = (e) => tops.findLastIndex((t) => Math.round(mid(e)) >= t - 1);
  const end = bar.querySelector('.canvas-bar-end'), ended = end?.getBoundingClientRect();
  return { rows: tops.length, bottom: box.bottom, clip: getComputedStyle(sets).overflowX,
    canvas: Math.round(document.querySelector('.graph-svg').getBoundingClientRect().width),
    buttons: tops.map((_, k) => [...bar.querySelectorAll('button')].filter((b) => seen(b) && row(b) === k).length),
    sets: [...sets.children].map((s) => { const r = s.getBoundingClientRect(); return { name: s.getAttribute('aria-label'),
      rows: [...new Set([...s.children].filter(seen).map(row))], left: Math.round(r.left - within.left),
      line: getComputedStyle(s, '::before').width, before: parseFloat(getComputedStyle(s, '::before').left) }; }),
    end: !end ? { rows: [], last: null, gap: -1 }
      : { rows: [...new Set([...end.querySelectorAll('button')].map(row))], last: end.lastElementChild.getAttribute('aria-label'),
          gap: Math.round(box.right - ended.right) } };
})())"""

BUTTON = "[...document.querySelectorAll('.canvas-bar button')].find((b) => b.getAttribute('aria-label') === %s)"
# A menu item by its label, in the panel opened last (a submenu is a panel of
# its own); the tick a switch carries is a glyph before the label.
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.replace('\\u2713', '').trim().startsWith(%s))"
# Every node on the diagram, by name, with its box on screen.
NODES = """Object.fromEntries([...document.querySelectorAll('.graph-nodes .gnode')].map((n) => {
  const r = n.getBoundingClientRect(); return [n.dataset.name, [r.x, r.y, r.width, r.height]]; }))"""
# The middle of the canvas below the bar, on screen.
MIDDLE = """(() => { const s = document.querySelector('.graph-svg').getBoundingClientRect();
  const b = document.querySelector('.canvas-bar').getBoundingClientRect();
  const top = b.bottom + 6; return [s.x + s.width / 2, top + (s.bottom - top) / 2]; })()"""


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as bws:
        counter = [0]

        async def cmd(method, params=None, session=None):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await bws.send(json.dumps(message))
            while True:
                reply = json.loads(await bws.recv())
                if reply.get('id') == mid:
                    return reply

        async def ev(expression):
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1, button='left'):
            # A move with a button held says which, as a real mouse's does:
            # sent as `none`, Chrome takes it for a hover and the pointer
            # capture a drag asked for is never given.
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def centre(expression):
            # In sight first: a menu opened low down is cut to the room there
            # and scrolls, and its last items start below its edge.
            return await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)

        async def click(expression):
            xy = await centre(expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:80])
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1)
            await mouse('mouseReleased', *xy, 0)
            await asyncio.sleep(0.3)

        async def right_click_canvas():
            x, y = await ev("""(() => { const r = document.querySelector('.graph-svg').getBoundingClientRect();
              return [r.x + 30, r.bottom - 30]; })()""")
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 2, 1, 'right')
            await mouse('mouseReleased', x, y, 0, 1, 'right')
            await asyncio.sleep(0.3)

        KEYS = {'Tab': 9, 'ArrowRight': 39, 'ArrowLeft': 37, 'ArrowDown': 40, 'Home': 36, 'End': 35, 'Escape': 27}
        # Each Escape sent, by the line it was sent from, and whether the page
        # cancelled it: read once the event is over, so whoever handled it has.
        escapes = []

        async def key(name):
            line = sys._getframe(1).f_lineno
            if name == 'Escape':
                await ev("""(window.__escape = null, addEventListener('keydown', (e) => {
                  if (e.key === 'Escape') setTimeout(() => { window.__escape = e.defaultPrevented; }, 0);
                }, { capture: true, once: true }), true)""")
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(0.1)
            if name == 'Escape':
                escapes.append((line, await ev('window.__escape')))

        async def browser_pages():
            # The browser's own pages: About, Settings and the like.
            infos = (await cmd('Target.getTargets'))['result']['targetInfos']
            return sorted(t['url'] for t in infos if t['type'] == 'page' and t['url'].startswith('chrome://'))

        async def load():
            await cmd('Page.navigate', {'url': PAGE}, session)
            for _ in range(100):
                await asyncio.sleep(0.15)
                try:
                    if await ev("document.querySelectorAll('.graph-nodes .gnode').length > 3"):
                        break
                except AssertionError:
                    pass
            await asyncio.sleep(0.6)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        pages_before = await browser_pages()
        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget',
                             {'targetId': target, 'flatten': True}))['result']['sessionId']
        # Without Page.enable the script below is taken and never run: window.__errors was never there, and
        # "the page raised nothing" passed whatever the page raised.
        await cmd('Page.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS + POSTED}, session)
        await cmd('Emulation.setDeviceMetricsOverride',
                  {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)

        # From a fresh start: whatever an earlier run left in this profile goes.
        await load()
        await ev("localStorage.removeItem('kompartment.canvasBar')")
        await load()
        if not await ev("!!document.querySelector('.canvas-bar')"):
            print('FAIL the canvas has no bar')
            return 1

        # --- up, in its place, and a fit starts under it -------------------
        bar = json.loads(await ev("""JSON.stringify((() => {
          const b = document.querySelector('.canvas-bar'), s = document.querySelector('.graph-svg');
          const r = b.getBoundingClientRect(), c = s.getBoundingClientRect();
          return { hidden: b.hidden, role: b.getAttribute('role'), top: r.top - c.top, left: r.left - c.left,
                   bottom: r.bottom, inside: b.parentElement === s.parentElement,
                   stops: [...b.querySelectorAll('button')].filter((x) => x.tabIndex === 0).length };
        })())"""))
        check(not bar['hidden'] and bar['role'] == 'toolbar' and bar['inside'] and 0 <= bar['top'] < 16
              and 0 <= bar['left'] < 16 and bar['stops'] == 1, 'the bar is not up at the top of the canvas: %s' % bar)
        await click(BUTTON % json.dumps('Fit to view'))
        nodes = await ev(NODES)
        top = min(r[1] for r in nodes.values())
        check(top > bar['bottom'], 'a fitted diagram starts at %s, under the bar ending at %s' % (top, bar['bottom']))

        # --- a click adds in the middle of the view, a second beside it -----
        before = await ev(NODES)
        mid = await ev(MIDDLE)
        await click(BUTTON % json.dumps('Compartment'))
        after = await ev(NODES)
        new = [n for n in after if n not in before]
        selected = await ev("[...document.querySelectorAll('.graph-nodes .gnode.is-selected')].map((n) => n.dataset.name)")
        ok = len(new) == 1
        if ok:
            x, y, w, h = after[new[0]]
            ok = abs(x + w / 2 - mid[0]) < 14 and abs(y + h / 2 - mid[1]) < 14 and selected == new
        check(ok, 'a click did not add one selected compartment in the middle %s: %s, selected %s'
              % (mid, [(n, after[n]) for n in new], selected))
        await click(BUTTON % json.dumps('Compartment'))
        again = await ev(NODES)
        second = [n for n in again if n not in after]

        def apart(a, b):
            return a[0] >= b[0] + b[2] or b[0] >= a[0] + a[2] or a[1] >= b[1] + b[3] or b[1] >= a[1] + a[3]
        check(len(second) == 1 and new and apart(again[second[0]], again[new[0]]),
              'the second compartment was put on the first: %s' % [(n, again[n]) for n in second + new])

        # --- a drag drops one where it is let go ----------------------------
        before = await ev(NODES)
        start = await centre(BUTTON % json.dumps('Expression'))
        drop = [mid[0] + 260, mid[1] + 170]
        await mouse('mouseMoved', *start)
        await mouse('mousePressed', *start, 1)
        for i in range(1, 11):
            await mouse('mouseMoved', start[0] + (drop[0] - start[0]) * i / 10,
                        start[1] + (drop[1] - start[1]) * i / 10, 1)
        ghost = await ev("(() => { const g = document.querySelector('.canvas-bar-ghost'); return g ? g.className : null; })()")
        await mouse('mouseReleased', *drop, 0)
        await asyncio.sleep(0.3)
        after = await ev(NODES)
        new = [n for n in after if n not in before]
        ok = len(new) == 1
        if ok:
            x, y, w, h = after[new[0]]
            ok = abs(x + w / 2 - drop[0]) < 10 and abs(y + h / 2 - drop[1]) < 10
        check(ghost == 'canvas-bar-ghost is-over' and ok and not await ev("!!document.querySelector('.canvas-bar-ghost')"),
              'a dragged expression did not land on %s: %s, the outline %s' % (drop, [(n, after.get(n)) for n in new], ghost))
        # Escape on the way adds nothing, and leaves no outline behind.
        before = await ev(NODES)
        start = await centre(BUTTON % json.dumps('Compartment'))
        await mouse('mouseMoved', *start)
        await mouse('mousePressed', *start, 1)
        for i in range(1, 6):
            await mouse('mouseMoved', start[0] + 50 * i, start[1] + 60 * i, 1)
        await key('Escape')
        await mouse('mouseReleased', start[0] + 250, start[1] + 300, 0)
        await asyncio.sleep(0.3)
        check(len(await ev(NODES)) == len(before) and not await ev("!!document.querySelector('.canvas-bar-ghost')"),
              'Escape during a drag still added a block')

        # --- Show is the canvas menu's own --------------------------------
        await right_click_canvas()
        await click(ITEM % json.dumps('Show'))
        theirs = await ev("[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].map((b) => b.textContent.trim())")
        await key('Escape')
        await asyncio.sleep(0.2)
        await click(BUTTON % json.dumps('Show'))
        ours = await ev("[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].map((b) => b.textContent.trim())")
        under = await ev("""(() => { const p = document.querySelector('.menu-layer .menu-panel'), b = %s;
          return p ? p.getBoundingClientRect().top - b.getBoundingClientRect().bottom : null; })()""" % (BUTTON % json.dumps('Show')))
        check(ours and ours == theirs and under is not None and 0 <= under < 12,
              "the bar's Show is not the canvas menu's: %s against %s, %s px under the button" % (ours, theirs, under))
        await click(BUTTON % json.dumps('Show'))
        check(not await ev("!!document.querySelector('.menu-layer')"), 'a second press on Show left its menu open')

        # --- the grid switch, both ways ------------------------------------
        was = await ev("document.querySelector('.graph-svg').classList.contains('has-grid')")
        await click(BUTTON % json.dumps('Show grid'))
        now = await ev("[document.querySelector('.graph-svg').classList.contains('has-grid'), %s.getAttribute('aria-pressed')]"
                       % (BUTTON % json.dumps('Show grid')))
        await right_click_canvas()
        await click(ITEM % json.dumps('Canvas'))
        tick = await ev("(() => { const i = %s; return i ? String(i.querySelector('.menu-tick')?.textContent === '\\u2713') : null; })()"
                        % (ITEM % json.dumps('Show grid')))
        await click(ITEM % json.dumps('Show grid'))
        back = await ev("%s.getAttribute('aria-pressed')" % (BUTTON % json.dumps('Show grid')))
        await key('Escape')
        check(now == [not was, str(not was).lower()] and tick == str(not was).lower() and back == str(was).lower(),
              'the grid switch and the menu disagree: was %s, then %s, ticked %s, back %s' % (was, now, tick, back))

        # --- the zoom ------------------------------------------------------
        await click(BUTTON % json.dumps('Back to 100%'))
        levels = [await ev("document.querySelector('.canvas-bar-level').textContent")]
        await click(BUTTON % json.dumps('Zoom in'))
        levels.append(await ev("document.querySelector('.canvas-bar-level').textContent"))
        await click(BUTTON % json.dumps('Zoom out'))
        await click(BUTTON % json.dumps('Zoom out'))
        levels.append(await ev("document.querySelector('.canvas-bar-level').textContent"))
        check(levels == ['100%', '125%', '80%'], 'the zoom read %s' % levels)

        # --- the keyboard --------------------------------------------------
        await ev(BUTTON % json.dumps('Compartment') + '.focus()')
        moves = []
        for name in ('ArrowRight', 'ArrowLeft', 'End', 'Home'):
            await key(name)
            moves.append(await ev("document.activeElement.getAttribute('aria-label')"))
        await ev(BUTTON % json.dumps('Show') + '.focus()')
        await key('ArrowDown')
        opened = await ev("!!document.activeElement.closest('.menu-layer')")
        await key('Escape')
        await asyncio.sleep(0.2)
        check(moves == ['Expression', 'Compartment', 'Put the bar away', 'Compartment'] and opened
              and await ev("document.activeElement.getAttribute('aria-label')") == 'Show'
              and not await ev("!!document.querySelector('.menu-layer')"),
              'the keys along the bar: %s, the menu opened %s' % (moves, opened))

        # --- Arrange: Align, Order, Group, Flip -------------------------------
        # A drawing program's Arrange: each button the right-click menus' own
        # items for what is selected, grey until the selection gives it
        # something to do.
        await ev("""(async () => { const m = await import('/kompartment/src/ui/graph.js'); const P = m.GraphEditor.prototype;
          if (!P.__caught) { const was = P._applyView; P._applyView = function (...a) { window.__graph = this; return was.apply(this, a); };
            P.__caught = true; } return true; })()""")
        await click(BUTTON % json.dumps('Fit to view'))
        G = 'window.__graph'
        ARRANGE = """JSON.stringify(['Align', 'Order', 'Group', 'Flip'].map((l) =>
          [...document.querySelectorAll('.canvas-bar button')].find((b) => b.getAttribute('aria-label') === l)?.disabled))"""
        await ev("(%s._select(null), true)" % G)
        await asyncio.sleep(0.2)
        none = json.loads(await ev(ARRANGE))
        # Two blocks of the top level at different heights.
        pair = await ev("""(() => { const g = %s; const lay = g.project.layout; const names = g._els('node').map((el) => el.dataset.name)
          .filter((n) => !n.includes('.') && (g.project.compartments ?? []).some((c) => c.name === n) && lay[n]);
          for (const a of names) for (const b of names) if (a < b && lay[a].y !== lay[b].y) return [a, b];
          return null; })()""" % G)
        # Picked as a click and a shift-click pick, which tells the page: an
        # edit's redraw puts back the selection the page has.
        await ev("(%s._pick(%s, %s), true)" % (G, json.dumps(pair), json.dumps(pair[0])))
        await asyncio.sleep(0.2)
        two = json.loads(await ev(ARRANGE))
        check(none == [True, True, True, True] and two == [False, True, False, True],
              'Align, Order, Group, Flip grey: with nothing selected %s, with two blocks %s' % (none, two))
        await click(BUTTON % json.dumps('Align'))
        items = await ev("""[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')]
          .map((b) => [b.textContent.trim(), !!b.querySelector('.menu-icon svg'), b.disabled])""")
        await click(ITEM % json.dumps('Align top'))
        ys = await ev("%s.map((n) => %s.project.layout[n].y)" % (json.dumps(pair), G))
        check(len(items) == 8 and all(i[1] for i in items) and items[3][0] == 'Align top' and items[7][2]
              and ys[0] == ys[1],
              'Align: the menu %s, and the two at %s after Align top' % (items, ys))
        # Group: a new group of the two, named as asked; then Ungroup.
        await click(BUTTON % json.dumps('Group'))
        await click(ITEM % json.dumps('Group'))
        await cmd('Input.insertText', {'text': 'Arranged'}, session)
        await click("document.querySelector('dialog.ask .primary')")
        made = await ev("""(async () => { const ed = await import('/kompartment/src/domain/edit.js'); const g = %s;
          const index = ed.groupIndex(g.project);
          const ids = [...index.entries()].filter(([, x]) => x.decl.name === 'Arranged').map(([id]) => id);
          return { groups: ids.length, picked: [...g.picked],
            members: ids.length ? ed.groupMembers(g.project, ids[0], index).blocks : [] }; })()""" % G)
        await click(BUTTON % json.dumps('Group'))
        await click(ITEM % json.dumps('Ungroup'))
        gone = await ev("""(async () => { const ed = await import('/kompartment/src/domain/edit.js'); const g = %s;
          return { groups: [...ed.groupIndex(g.project).entries()].filter(([, x]) => x.decl.name === 'Arranged').length,
            blocks: %s.every((n) => !!ed.findBlock(g.project, n)) }; })()""" % (G, json.dumps(pair)))
        # Both in it, with whatever a group files beside them (a source term
        # into one of them goes where its compartment goes).
        check(made['groups'] == 1 and set(pair) <= set(made['members']) and len(made['picked']) == 1
              and gone == {'groups': 0, 'blocks': True},
              'Group: made %s, then after Ungroup %s' % (made, gone))
        # Order and Flip, for shapes: two boxes, the second selected.
        ids = await ev("""(async () => { const ed = await import('/kompartment/src/domain/edit.js'); const g = %s;
          const a = ed.addShape(g.project, 'box', { at: { x: 40, y: 40 } }); const b = ed.addShape(g.project, 'box', { at: { x: 90, y: 70 } });
          g._changed({ layoutOnly: true }); return [a.id, b.id]; })()""" % G)
        await asyncio.sleep(0.4)
        await ev("(%s._selectShape(%s), true)" % (G, json.dumps(ids[1])))
        await asyncio.sleep(0.2)
        shape = json.loads(await ev(ARRANGE))
        order = "%s.project.shapes.map((sh) => sh.id).filter((id) => %s.includes(id))" % (G, json.dumps(ids))
        await click(BUTTON % json.dumps('Order'))
        labels = await ev("""[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')]
          .map((b) => [b.textContent.trim(), !!b.querySelector('.menu-icon svg')])""")
        await click(ITEM % json.dumps('Send backward'))
        back = await ev(order)
        await click(BUTTON % json.dumps('Order'))
        await click(ITEM % json.dumps('Bring forward'))
        forth = await ev(order)
        await click(BUTTON % json.dumps('Flip'))
        await click(ITEM % json.dumps('left to right'))
        await key('Escape')
        flipped = await ev("!!%s.project.shapes.find((sh) => sh.id === %s)?.flip_x" % (G, json.dumps(ids[1])))
        check(shape == [True, False, True, False]
              and [l[0] for l in labels] == ['Bring to front', 'Bring forward', 'Send backward', 'Send to back']
              and all(l[1] for l in labels) and back == [ids[1], ids[0]] and forth == ids and flipped,
              'Order and Flip: buttons %s, Order %s, a step back %s and forward %s, flipped %s'
              % (shape, labels, back, forth, flipped))
        await ev("(%s._select(null), true)" % G)

        # --- inside a transport ------------------------------------------
        await click(BUTTON % json.dumps('More blocks'))
        await click(ITEM % json.dumps('1-D transport'))
        xy = await centre("[...document.querySelectorAll('.graph-nodes .gnode')].find((n) => n.dataset.name === 'Transport')")
        await mouse('mouseMoved', *xy)
        await mouse('mousePressed', *xy, 1, 1)
        await mouse('mouseReleased', *xy, 0, 1)
        await mouse('mousePressed', *xy, 1, 2)
        await mouse('mouseReleased', *xy, 0, 2)
        await asyncio.sleep(0.5)
        off = await ev(BUTTON % json.dumps('Sub-system') + '.disabled')
        await click(BUTTON % json.dumps('More blocks'))
        first = await ev("document.querySelector('.menu-layer .menu-item')?.textContent.trim()")
        await key('Escape')
        check(off and first == 'Transport operation',
              'inside a transport: sub-system button %s, More starts with %r' % ('off' if off else 'on', first))

        # --- away, and back ------------------------------------------------
        await click(BUTTON % json.dumps('Put the bar away'))
        away = [await ev("document.querySelector('.canvas-bar').hidden"),
                await ev("localStorage.getItem('kompartment.canvasBar')")]
        await load()
        away.append(await ev("document.querySelector('.canvas-bar').hidden"))
        await right_click_canvas()
        await click(ITEM % json.dumps('Canvas'))
        await click(ITEM % json.dumps('Show toolbar'))
        await key('Escape')
        back = [await ev("document.querySelector('.canvas-bar').hidden"),
                await ev("localStorage.getItem('kompartment.canvasBar')")]
        check(away == [True, 'off', True] and back == [False, 'on'],
              'put away %s, then brought back %s' % (away, back))

        # --- a canvas narrower than the bar: its sets go to the next row whole ---
        async def rows_at(width):
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': width, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await asyncio.sleep(0.4)
            return json.loads(await ev(ROWS))

        await load()
        wide = [await rows_at(1500), await rows_at(1440)]
        check(all(w['rows'] == 1 and w['end']['last'] == 'Put the bar away' and 0 <= w['end']['gap'] <= 6 for w in wide),
              'the bar is not one row ending with its × at 1,500 px and 1,440 px of window: %s' % wide)
        two = await rows_at(1300)
        whole = [s['name'] for s in two['sets'] if len(s['rows']) != 1]
        named = [s['name'] for s in two['sets']]
        check(two['rows'] == 2 and not whole and min(two['buttons']) >= 2
              and named == ['Add', 'Arrange', 'Show', 'Zoom', 'Canvas'],
              'at 1,300 px, a canvas of %s: %s rows of %s buttons, the sets %s, broken %s'
              % (two['canvas'], two['rows'], two['buttons'], named, whole))
        check(two['end']['rows'] == [0] and two['end']['last'] == 'Put the bar away' and 0 <= two['end']['gap'] <= 6,
              'at 1,300 px the (i) and the × are not at the end of the first row: %s' % two['end'])
        # A set's line is drawn before the set (`before`, from the set's own
        # edge), and the box of the sets cuts off what is before its edge: the
        # line of a row's first set is wholly outside it, and any other's
        # wholly inside, in the gap after the set before.
        first = [s for k, s in enumerate(two['sets']) if k == 0 or s['rows'] != two['sets'][k - 1]['rows']]
        later = [s for s in two['sets'] if s not in first]
        check(two['clip'] == 'clip' and len(first) == 2 and all(s['left'] + s['before'] + 1 <= 0 for s in first)
              and later and all(s['left'] + s['before'] >= 0 and s['before'] < 0 for s in later)
              and all(s['line'] == '1px' for s in two['sets']),
              'the lines between the sets at 1,300 px: cut by %r, first of a row %s, others %s' % (two['clip'], first, later))
        await click(BUTTON % json.dumps('Fit to view'))
        under = min(r[1] for r in (await ev(NODES)).values())
        check(two['bottom'] > wide[0]['bottom'] + 20 and under > two['bottom'],
              'a fitted diagram starts at %s, under a bar of two rows ending at %s (one row ends at %s)'
              % (under, two['bottom'], wide[0]['bottom']))
        narrow = await rows_at(700)
        low = [s['name'] for s in narrow['sets'] if min(s['rows']) < 1]
        check(narrow['end']['rows'] == [0] and narrow['buttons'][0] == 2 and not low
              and narrow['sets'][0]['rows'] == [1] and 0 <= narrow['end']['gap'] <= 6,
              'at 700 px, a canvas of %s, the (i) and the × are not on a row of their own over the sets: %s, sets beside them %s'
              % (narrow['canvas'], narrow['end'], low))
        back = await rows_at(1500)
        check(back['rows'] == 1, 'wide again, the bar is %s rows' % back['rows'])

        # --- a shape's words: Ctrl or ⌘ with Enter is the box's alone -----------
        await load()
        await click(BUTTON % json.dumps('Shape'))
        await click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Rectangle')")
        await asyncio.sleep(0.4)
        # On the shape where no block is over it.
        spot = await ev("""(() => { const e = document.querySelector('.graph-svg .gdecor'); if (!e) return null;
          const b = e.getBoundingClientRect();
          for (let y = b.y + 3; y < b.bottom; y += 4) for (let x = b.x + 3; x < b.right; x += 4) {
            if (document.elementFromPoint(x, y)?.closest('.gdecor')) return [x, y]; }
          return null; })()""")
        await mouse('mouseMoved', *spot)
        await mouse('mousePressed', *spot, 2, 1, 'right')
        await mouse('mouseReleased', *spot, 0, 1, 'right')
        await asyncio.sleep(0.3)
        await click(ITEM % json.dumps('Add a label'))
        await ev("(document.querySelector('dialog.ask textarea.ask-box').focus(), true)")
        await cmd('Input.insertText', {'text': 'Sediment'}, session)

        async def with_enter():
            # Meta on a Mac, which is where this runs; the page takes Ctrl the same.
            base = {'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13, 'nativeVirtualKeyCode': 13, 'modifiers': 4}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(1.0)

        asked = await ev(RUNS)
        await with_enter()
        words = [await ev("[...document.querySelectorAll('.graph-svg .gdecor')].map((e) => e.textContent.trim())"),
                 await ev("!!document.querySelector('dialog[open]')"), await ev(RUNS) - asked]
        check(words == [['Sediment'], False, 0],
              'with Enter and ⌘ in the box for a shape\'s words: the words %s, the box open %s, runs begun %s' % tuple(words))
        # The same keys with the keyboard on the diagram are the page's, and run the model: the count counts.
        await ev("(document.querySelector('.graph-svg').focus(), true)")
        await with_enter()
        for _ in range(100):
            if await ev("document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"):
                break
            await asyncio.sleep(0.2)
        begun = await ev(RUNS) - asked
        check(begun == 1, 'with Enter and ⌘ on the diagram %s runs were begun' % begun)

        left = [line for line, taken in escapes if taken is not True]
        check(len(escapes) >= 7 and not left,
              'of %d Escapes sent, the page left these to the browser (sent at lines %s)' % (len(escapes), left))
        opened = [u for u in await browser_pages() if u not in pages_before]
        check(not opened, 'the browser opened pages of its own: %s' % opened)

        errors = await ev('window.__errors')
        check(not errors, 'the page raised: %s' % errors)

        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
