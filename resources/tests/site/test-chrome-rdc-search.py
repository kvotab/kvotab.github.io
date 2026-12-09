"""rdc.html's search for a radionuclide and the list of suggestions under it.

The search field offers every nuclide of the element list, under its element,
and the elements. What the page does with it:
  - a name typed in full is chosen at once, and stays in the field; anything
    else is looked for in the element list after a pause;
  - an entry reached with the arrow keys is chosen at once (the chain follows
    the list as one goes down it), and the field shows it;
  - Enter or a click on an entry chooses it; Enter on a name typed in full
    chooses it and empties the field; leaving the field (Tab, or a click
    elsewhere) does the same with what is in it;
  - Escape empties the field, or, with the list open, closes the list and
    gives back what was typed, as jQuery UI's autocomplete does; going down
    past the last entry also gives back what was typed;
  - an element in the list opens its box of information;
  - what finds nothing leaves the element list empty, and Escape, or the
    field emptied key by key, brings all of it back (they left it empty);
  - the entry the arrow keys are on stands out from the rest in the dark
    theme as in the light (in the dark it looked like all the others);
  - on a phone, an entry tapped puts the element list away, as a nuclide
    chosen there does.

Moving through the list and choosing from it sets the field's value from
the autocomplete widget, which raises no input event. The page used to watch
the field every 40 ms while it had focus, and again 0, 50 and 150 ms after
any press anywhere on the page, to notice those values; it now hears them
from the widget as it sets them. The test checks that no timer is started
when the field takes focus: the page before that change fails that check,
and the page before 2026-12-09's fixes the three after a search that found
nothing and in the dark theme too.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))

# What the page raised, and every interval timer started, with its delay.
PROBES = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__intervals = [];
const __setInterval = window.setInterval;
window.setInterval = function (fn, ms) { window.__intervals.push(ms); return __setInterval.apply(this, arguments); };"""

READY = """typeof CY !== 'undefined' && typeof selectExactTreeNode === 'function'
  && typeof DB !== 'undefined' && !dbLoading && CY.nodes().length > 0
  && !!$('#search-input').data('custom-catcomplete')"""

STATE = """JSON.stringify((() => {
  const tree = $('#tree').jstree(true), sel = tree.get_selected(true)[0];
  const menu = document.querySelector('.ui-autocomplete');
  return { selected: sel ? sel.text : null, field: document.getElementById('search-input').value,
    open: !!menu && getComputedStyle(menu).display !== 'none',
    active: (menu && menu.querySelector('.ui-state-active') || {}).textContent || null,
    found: [...document.querySelectorAll('#tree .jstree-search')].map(a => a.textContent.trim()),
    nodes: CY.nodes().map(n => n.id()).filter(id => !/^SF/.test(id)),
    info: document.getElementById('info').classList.contains('show'),
    away: document.body.classList.contains('tree-collapsed'),
    listed: [...document.querySelectorAll('#tree li.jstree-node')].filter(li => li.offsetParent !== null).length };
})())"""

# The middle of an entry of the list, by its text.
ENTRY = """JSON.stringify((() => {
  const li = [...document.querySelectorAll('.ui-autocomplete .ui-menu-item')].find(l => l.textContent.trim() === %s);
  if (!li) return null;
  const r = li.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})())"""

KEYS = {'ArrowDown': 40, 'ArrowUp': 38, 'Enter': 13, 'Escape': 27, 'Tab': 9, 'Backspace': 8}

# How the suggestion the arrows are on looks beside one they are not on: the
# colour shown behind it, its own or the first under it, and its text's. In
# the dark the entry had a background of its own, the list's colour, over
# which the others are clear: different styles, the same look.
LOOK = """JSON.stringify((() => {
  const items = [...document.querySelectorAll('.ui-autocomplete .ui-menu-item-wrapper')];
  const active = items.find(e => e.classList.contains('ui-state-active'));
  const other = items.find(e => !e.classList.contains('ui-state-active'));
  if (!active || !other) return null;
  const behind = (e) => {
    for (let n = e; n; n = n.parentElement) {
      const b = getComputedStyle(n).backgroundColor;
      if (b !== 'transparent' && !/^rgba\\(.*, 0\\)$/.test(b)) return b;
    }
    return 'none';
  };
  const look = (e) => behind(e) + ' / ' + getComputedStyle(e).color;
  return { active: look(active), other: look(other) };
})())"""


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

        async def ev(expression, session):
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def state(session, wait=0.6):
            await asyncio.sleep(wait)
            return json.loads(await ev(STATE, session))

        async def key(session, name):
            down = {'type': 'keyDown', 'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name]}
            if name == 'Enter':
                down['text'] = '\r'
            await cmd('Input.dispatchKeyEvent', down, session)
            await cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': name,
                                                 'windowsVirtualKeyCode': KEYS[name]}, session)

        async def type_in(session, text):
            # The field emptied and focused, and the text typed as one input.
            await ev("(() => { const s = document.getElementById('search-input'); s.focus(); s.value = ''; return 1; })()",
                     session)
            await cmd('Input.insertText', {'text': text}, session)

        async def entry(session, text):
            await asyncio.sleep(0.6)
            return json.loads(await ev(ENTRY % json.dumps(text), session))

        async def click(session, at):
            for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
                await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': at['x'], 'y': at['y'],
                                                       'button': 'left', 'clickCount': 1}, session)

        async def tap(session, at):
            await cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': at['x'], 'y': at['y']}]}, session)
            await cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        async def open_page(width, height, phone):
            target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
            session = (await cmd('Target.attachToTarget',
                                 {'targetId': target, 'flatten': True}))['result']['sessionId']
            await cmd('Runtime.enable', {}, session)
            await cmd('Page.enable', {}, session)
            await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PROBES}, session)
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone}, session)
            if phone:
                await cmd('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session)
            await cmd('Page.navigate',
                      {'url': 'http://127.0.0.1:%d/rdc.html?n=%d' % (HTTP, int(time.time() * 1000))}, session)
            ready = False
            for _ in range(160):
                ready = await ev(READY, session) is True
                if ready:
                    break
                await asyncio.sleep(0.25)
            check(ready, 'the page should load with its chain and the search field (%dx%d)' % (width, height))
            await asyncio.sleep(0.5)
            return target, session

        # ── A desktop: the keyboard and the mouse ────────────────────────────
        target, session = await open_page(1400, 900, False)
        try:
            start = await state(session, 0)
            check(start['selected'] == 'U-238' and start['field'] == '', 'the page starts on U-238 with the field empty: %r' % (start,))

            await type_in(session, 'Ra')
            typed = await state(session)
            check(typed['open'] and typed['active'] is None and typed['selected'] == 'U-238',
                  'Ra typed: the list opens with nothing in it chosen yet: %r' % (typed,))
            check('Radium' in typed['found'] and 'Ra-226' in typed['found'],
                  'Ra typed: after a pause the element list shows what matches: %r' % (typed['found'],))
            groups = await ev("[...document.querySelectorAll('.ui-autocomplete .ui-autocomplete-category')].map(e => e.textContent)", session)
            check('Radium' in groups and 'Element' in groups,
                  'the list sorts its entries under their elements, the elements last: %r' % (groups,))
            intervals = await ev('window.__intervals.filter(ms => ms < 1000)', session)
            check(intervals == [], 'no timer should run while the field has focus, started: %r' % (intervals,))

            await key(session, 'ArrowDown')
            first = await state(session)
            check(first['active'] == first['field'] == first['selected'] == 'Ra-219' and first['nodes'][0] == 'Ra-219',
                  'ArrowDown: the first entry is chosen at once, and its chain drawn: %r' % (first,))
            await key(session, 'ArrowDown')
            second = await state(session)
            check(second['active'] == second['field'] == second['selected'] == 'Ra-220' and second['nodes'][0] == 'Ra-220',
                  'ArrowDown again: the next entry, chosen at once: %r' % (second,))
            await key(session, 'Enter')
            entered = await state(session)
            check(not entered['open'] and entered['selected'] == 'Ra-220' and entered['field'] == 'Ra-220',
                  'Enter: the list closes on Ra-220, chosen, the field showing it: %r' % (entered,))
            await key(session, 'Escape')
            escaped = await state(session)
            check(escaped['field'] == '' and escaped['found'] == [] and escaped['selected'] == 'Ra-220',
                  'Escape: the field empties and so does the search in the list: %r' % (escaped,))

            await type_in(session, 'Ra')
            await asyncio.sleep(0.6)
            await key(session, 'Escape')
            given_back = await state(session)
            check(not given_back['open'] and given_back['field'] == 'Ra' and 'Ra-226' in given_back['found'],
                  'Escape with the list open: it closes and gives back what was typed, still looked for: %r' % (given_back,))

            await type_in(session, 'Tc-9')
            await asyncio.sleep(0.6)
            await key(session, 'ArrowUp')
            last = await state(session)
            check(last['active'] == last['selected'] == 'Tc-99m', 'ArrowUp: the last entry, chosen: %r' % (last,))
            await key(session, 'ArrowDown')
            past = await state(session)
            check(past['active'] is None and past['field'] == 'Tc-9' and past['selected'] == 'Tc-99m' and 'Tc-91' in past['found'],
                  'down past the last entry: the field gives back what was typed and looks for it again: %r' % (past,))
            await key(session, 'ArrowDown')
            wrapped = await state(session)
            check(wrapped['selected'] == wrapped['field'] == 'Tc-91', 'down again: the first entry: %r' % (wrapped,))

            await type_in(session, 'Cs-13')
            at = await entry(session, 'Cs-137')
            check(at is not None, 'Cs-13 typed: Cs-137 should be in the list')
            await cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at['x'], 'y': at['y']}, session)
            hovered = await state(session, 0.3)
            check(hovered['selected'] == 'Tc-91' and hovered['field'] == 'Cs-13',
                  'the pointer over an entry chooses nothing: %r' % (hovered,))
            await click(session, at)
            clicked = await state(session)
            check(clicked['selected'] == clicked['field'] == 'Cs-137' and not clicked['open'] and clicked['found'] == []
                  and 'Ba-137m' in clicked['nodes'],
                  'a click on Cs-137: chosen, its chain drawn, the list closed: %r' % (clicked,))

            await type_in(session, 'Urani')
            at = await entry(session, 'Uranium')
            check(at is not None, 'Urani typed: the element Uranium should be in the list')
            await click(session, at)
            element = await state(session)
            check(element['selected'] == 'Uranium' and element['info'] and element['nodes'] == [],
                  'a click on an element: its box opens, and no chain is drawn: %r' % (element,))

            await type_in(session, 'U-235')
            exact = await state(session)
            check(exact['selected'] == exact['field'] == 'U-235' and not exact['info'],
                  'a name typed in full is chosen at once and stays in the field: %r' % (exact,))
            await key(session, 'Enter')
            committed = await state(session)
            check(committed['selected'] == 'U-235' and committed['field'] == '',
                  '... and Enter empties the field: %r' % (committed,))

            await type_in(session, 'co60')
            loose = await state(session)
            check(loose['selected'] == 'Co-60', 'a name written another way (co60) is chosen: %r' % (loose,))

            await type_in(session, 'Sr-9')
            await asyncio.sleep(0.4)
            await ev("document.getElementById('search-input').blur(), 1", session)
            left = await state(session)
            check(left['selected'] == 'Co-60' and left['field'] == 'Sr-9' and 'Sr-90' in left['found'],
                  'leaving the field on part of a name: it is looked for, nothing chosen: %r' % (left,))

            await type_in(session, 'Am-24')
            await asyncio.sleep(0.6)
            await key(session, 'ArrowDown')
            await asyncio.sleep(0.3)
            await key(session, 'Tab')
            tabbed = await state(session)
            check(tabbed['selected'] == 'Am-240' and tabbed['field'] == '' and not tabbed['open'],
                  'Tab from an entry reached with the arrows: chosen, the field emptied: %r' % (tabbed,))

            # Nothing found empties the list; Escape, or the field emptied key
            # by key, brings the whole of it back.
            await type_in(session, 'zzz')
            nothing = await state(session)
            check(nothing['listed'] == 0 and nothing['field'] == 'zzz',
                  'zzz typed: nothing found, and the element list empty: %r' % (nothing,))
            await key(session, 'Escape')
            back = await state(session)
            check(back['listed'] > 50 and back['field'] == '',
                  'Escape after nothing was found: the field empty, the whole list back: %r' % (back,))
            await type_in(session, 'zzz')
            await asyncio.sleep(0.6)
            for _ in range(3):
                await key(session, 'Backspace')
            erased = await state(session)
            check(erased['listed'] > 50 and erased['field'] == '',
                  'the field emptied key by key after nothing was found: the whole list back: %r' % (erased,))

            # The suggestion the arrows are on stands out, in either theme.
            theme = await ev("document.documentElement.getAttribute('data-theme')", session)
            for shade in ('light', 'dark'):
                await ev("document.documentElement.setAttribute('data-theme', %s), 1" % json.dumps(shade), session)
                await type_in(session, 'Ra')
                await asyncio.sleep(0.6)
                await key(session, 'ArrowDown')
                look = json.loads(await ev(LOOK, session))
                check(look is not None and look['active'] != look['other'],
                      '%s theme: the suggestion the arrows are on should look unlike the rest: %r' % (shade, look))
                await key(session, 'Escape')
            await ev("document.documentElement.setAttribute('data-theme', %s), 1" % json.dumps(theme or 'light'), session)

            errors = await ev('window.__errors', session)
            check(errors == [], 'the page should raise nothing, got %r' % (errors,))
        finally:
            await cmd('Target.closeTarget', {'targetId': target})

        # ── A phone: an entry tapped ─────────────────────────────────────────
        target, session = await open_page(390, 664, True)
        try:
            await ev("document.getElementById('treeShow').click(), 1", session)
            shown = await state(session, 0.4)
            check(not shown['away'], 'phone: the element list comes up from its button: %r' % (shown,))
            await type_in(session, 'Cs-13')
            at = await entry(session, 'Cs-137')
            check(at is not None, 'phone: Cs-137 should be in the list')
            await tap(session, at)
            tapped = await state(session, 0.8)
            check(tapped['selected'] == 'Cs-137' and tapped['away'] and 'Ba-137m' in tapped['nodes'],
                  'phone: Cs-137 tapped is chosen and the list put away to show its chain: %r' % (tapped,))
            errors = await ev('window.__errors', session)
            check(errors == [], 'phone: the page should raise nothing, got %r' % (errors,))
        finally:
            await cmd('Target.closeTarget', {'targetId': target})

        if failures:
            print('%d of %d check(s) failed:' % (len(failures), len(failures) + passed[0]))
            for failure in failures:
                print('  - ' + failure)
            sys.exit(1)
        print('%d checks passed: the search chooses what is typed in full, what the arrow keys reach and '
              'what is clicked or tapped in its list, and runs no timer while it has focus.' % passed[0])


asyncio.run(main())
