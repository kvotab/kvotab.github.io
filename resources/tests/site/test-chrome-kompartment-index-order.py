"""Kompartment's index lists, put in order by hand: a chip on the Index lists
tab dragged to another place among the others, or moved from the keyboard.

A list's order is the order its indices are listed in everywhere and the order
of a block's values along it. A chip can be dragged to another place in its
list, and Alt with an arrow key moves the one that has the focus a place at a
time (`wireMoves` in kompartment/src/ui/indexlists.js, `moveIndex` in
kompartment/src/domain/edit.js).

Checked with real presses, drags and keys:
  - a press on a chip that does not move is still a click, which switches the
    index off, and another switches it on again, with the keyboard still on it;
  - a drag of a chip onto the left half of another shows a line in the gap
    before that one, the chip faint and its name following the pointer, and a
    closed hand laid over the pane; let go, the chip is in its new place and
    still on (the release switched nothing), and nothing of the drag is left
    on the page;
  - Undo puts the order back;
  - Escape during a drag puts the chip back, and the page takes the key;
  - Alt+Right and Alt+Left move the focused chip a place, and the focus stays
    on it, at the start of the list as well;
  - a chip let go past the end of a row goes after that row's last chip, where
    the line was;
  - a sub-set keeps an order of its own: a move in it leaves its parent's;
  - a radionuclide moved in the radionuclides moves in the materials too,
    before the same neighbour, and the card says so;
  - the orders are in the model's JSON;
  - in a list of seventy behind a filter, a chip moves among the ones shown and
    the hidden ones keep their places -- one let go after the last chip shown
    goes straight after it -- and the filter is still there after each move,
    and empty once another list has been opened and this one again;
  - in a pane too short for its chips, a drag held halfway down leaves the
    pane where it is, and held near its bottom edge scrolls it to the end;
  - a right-click on a chip opens its menu and does nothing else: what the chip
    is called is over it, and what would change nothing is greyed; Leave out all
    the others and Take all back are a step of Undo each, and in the
    radionuclides they reach the materials, but not one that does not decay;
    the four moves, an end being the whole list's whatever a filter shows and a
    place one among the chips shown; Rename and Remove; and the keyboard is on
    the chip afterwards;
  - and that the page raised nothing, and no page of the browser's own opened.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

# What the page raises, and whether each Escape was taken by it: read once
# every handler has had it, since the page's own is added after this one.
ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__escapes = [];
addEventListener('keydown', (e) => { if (e.key === 'Escape') setTimeout(() => window.__escapes.push(e.defaultPrevented), 0); }, true);"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}
MODEL = {
    'name': 'order', 'simulation': SIM,
    'index_lists': [
        {'name': 'Contaminants', 'for_contaminants': True, 'indices': ['I-129', 'water', 'Cs-137', 'Tc-99']},
        {'name': 'Radionuclides', 'for_nuclides': True, 'sub_set_of': 'Contaminants',
         'indices': ['I-129', 'Cs-137', 'Tc-99']},
        {'name': 'Object', 'indices': ['Lake', 'Mire', 'Forest', 'Sea']},
        {'name': 'Wet', 'sub_set_of': 'Object', 'indices': ['Lake', 'Mire']},
    ],
    'compartments': [{'name': 'Soil', 'index_lists': ['Object'], 'initial': 1}],
}
SITES = ['S%02d' % i for i in range(1, 71)]
LONG = {
    'name': 'long', 'simulation': SIM,
    'index_lists': [{'name': 'Site', 'indices': SITES}, {'name': 'Zone', 'indices': ['Inner', 'Outer']}],
    'compartments': [{'name': 'Soil', 'index_lists': ['Site'], 'initial': 1}],
}

WRAPS = "[...document.querySelectorAll('#panel-indexlists .ix-chips > .chip-wrap')]"
# The chips shown, in order; every one, the hidden ones too.
CHIPS = WRAPS + ".filter((w) => !w.hidden).map((w) => w.dataset.index)"
ALL = WRAPS + ".map((w) => w.dataset.index)"
WRAP = WRAPS + ".find((w) => w.dataset.index === %s)"
CHIP = '(' + WRAP + ")?.querySelector('.chip-toggle')"
OFF = "[...document.querySelectorAll('#panel-indexlists .ix-chips .chip-toggle.is-off')].map((b) => b.parentElement.dataset.index)"
FOCUS = "document.activeElement?.closest?.('.chip-wrap')?.dataset.index ?? null"
PANE = "document.querySelector('#panel-indexlists .ix-detail')"
# What the drag is showing on the page.
SHOWN = """JSON.stringify({
  mark: [...document.querySelectorAll('.ix-drop')].filter((n) => !n.hidden).map((n) => {
    const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }),
  ghost: document.querySelector('.ix-ghost')?.textContent ?? null,
  faint: [...document.querySelectorAll('#panel-indexlists .chip-wrap.is-dragged')].map((w) => w.dataset.index),
  shield: (() => { const s = document.querySelector('#panel-indexlists .ix-detail > .ix-shield'); if (!s) return null;
    const p = PANE; const r = p.getBoundingClientRect(); const q = s.getBoundingClientRect();
    return { cursor: getComputedStyle(s).cursor, covers: Math.abs(q.left - (r.left + p.clientLeft)) < 1
      && Math.abs(q.top - (r.top + p.clientTop)) < 1 && Math.abs(q.width - p.clientWidth) < 1
      && Math.abs(q.height - p.clientHeight) < 1 }; })(),
})""".replace('PANE', PANE)
# Anything of a drag still on the page.
LEFT = "document.querySelectorAll('.ix-drop, .ix-ghost, .ix-shield, #panel-indexlists .chip-wrap.is-dragged').length"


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

        async def box(expression):
            # In sight first: an off-screen press hits nothing.
            return await ev("""(() => { const e = %s; if (!e) return null;
              e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height,
                right: b.right, bottom: b.bottom }; })()""" % expression)

        async def centre(expression):
            b = await box(expression)
            return b and [b['x'] + b['w'] / 2, b['y'] + b['h'] / 2]

        # Something that is not there is pressed nowhere, and the checks after
        # say what did not happen: against code without the moves, every
        # check still runs.
        async def click(expression):
            xy = await centre(expression)
            if not xy:
                return False
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1)
            await mouse('mouseReleased', *xy, 0)
            await asyncio.sleep(0.3)
            return True

        async def drag(start, end, steps=14, during=None, release=True):
            """Presses at `start`, moves to `end` a step at a time with the
            button held, a frame or two apart so the page's own frames run,
            looks at the page there when asked, and lets go."""
            if not start or not end:
                return await during() if during else None
            await mouse('mouseMoved', *start)
            await mouse('mousePressed', *start, 1)
            for i in range(1, steps + 1):
                x = start[0] + (end[0] - start[0]) * i / steps
                y = start[1] + (end[1] - start[1]) * i / steps
                await mouse('mouseMoved', x, y, 1)
                await asyncio.sleep(0.03)
            await asyncio.sleep(0.1)
            seen = await during() if during else None
            if release:
                await mouse('mouseReleased', *end, 0)
                # Long enough for a click the release let through to have
                # switched the chip: the switch waits out a double-click.
                await asyncio.sleep(0.5)
            return seen

        async def drag_onto(name, onto, during=None):
            """`name` dragged onto the left half of `onto`, which is where
            it goes before that one."""
            target = await box(WRAP % json.dumps(onto))
            start = await centre(CHIP % json.dumps(name))
            end = target and [target['x'] + 4, target['y'] + target['h'] / 2]
            return await drag(start, end, during=during)

        KEYS = {'ArrowLeft': 37, 'ArrowRight': 39, 'Escape': 27}

        async def key(name, modifiers=0):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name],
                    'nativeVirtualKeyCode': KEYS[name], 'modifiers': modifiers}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(0.25)

        async def load_model(model):
            # Through the JSON tab, as a model would be pasted there: Apply
            # is on once the text has been checked.
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.3)
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(model)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.5)
            await ev("document.querySelector('.tab[data-tab=\"indexlists\"]').click()")
            await asyncio.sleep(0.4)

        async def open_list(name):
            await ev("""(() => { const b = [...document.querySelectorAll('#panel-indexlists .ix-nav-item')]
              .find((b) => b.querySelector('.ix-nav-name')?.textContent === %s); b?.click(); })()""" % json.dumps(name))
            await asyncio.sleep(0.3)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget',
                             {'targetId': target, 'flatten': True}))['result']['sessionId']
        # Without Page.enable the script below is taken and never run: window.__errors was never there, and
        # "the page raised nothing" passed whatever the page raised.
        await cmd('Page.enable', {}, session)
        await cmd('Page.bringToFront', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
        await cmd('Emulation.setDeviceMetricsOverride',
                  {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        for _ in range(100):
            await asyncio.sleep(0.15)
            try:
                if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass
        # A tab nobody is looking at runs no frames, and the drag's are where
        # it scrolls the pane.
        if await ev('document.visibilityState') != 'visible':
            print('FAIL the tab is hidden, so no frame would run in it')
            return 1
        await load_model(MODEL)
        await open_list('Object')

        order = await ev(CHIPS)
        if order != ['Lake', 'Mire', 'Forest', 'Sea']:
            print('FAIL the list did not come up as Lake Mire Forest Sea: %s' % order)
            return 1

        # --- a press that does not move is a click -------------------------------
        await click(CHIP % json.dumps('Mire'))
        await asyncio.sleep(0.5)
        off, on_it = await ev(OFF), await ev(FOCUS)
        await click(CHIP % json.dumps('Mire'))
        await asyncio.sleep(0.5)
        check(off == ['Mire'] and await ev(OFF) == [] and await ev(CHIPS) == order,
              'clicks on Mire: off after the first %s, after the second %s, order %s' % (off, await ev(OFF), await ev(CHIPS)))
        check(on_it == 'Mire', 'Mire switched, the panel is drawn again, and the keyboard is on %s' % on_it)

        # --- a drag onto the left half of another chip -----------------------------
        lake = await box(WRAP % json.dumps('Lake'))
        seen = json.loads(await drag_onto('Forest', 'Lake', during=lambda: ev(SHOWN)) or '{}')
        mark = seen.get('mark') or []
        check(len(mark) == 1 and lake and abs(mark[0][0] - (lake['x'] - 3)) <= 1 and mark[0][2] == 2
              and abs(mark[0][1] - (lake['y'] - 2)) <= 1 and abs(mark[0][3] - (lake['h'] + 4)) <= 1,
              'the line during the drag is at %s; Lake is at %s' % (mark, lake))
        shield = seen.get('shield') or {}
        check(seen.get('ghost') == 'Forest' and seen.get('faint') == ['Forest'] and shield.get('covers')
              and shield.get('cursor') == 'grabbing', 'during the drag: %s' % seen)
        check(await ev(CHIPS) == ['Forest', 'Lake', 'Mire', 'Sea'] and await ev(OFF) == [],
              'dropped before Lake: order %s, off %s' % (await ev(CHIPS), await ev(OFF)))
        check(await ev(LEFT) == 0, '%d pieces of the drag are left on the page' % await ev(LEFT))

        # --- undo ------------------------------------------------------------------
        await ev("document.querySelector('#undo').click()")
        await asyncio.sleep(0.4)
        check(await ev(CHIPS) == order, 'after Undo: %s' % await ev(CHIPS))

        # --- Escape puts it back ---------------------------------------------------
        sea = await box(WRAP % json.dumps('Sea'))
        start = await centre(CHIP % json.dumps('Lake'))
        end = sea and [sea['right'] + 30, sea['y'] + sea['h'] / 2]
        await drag(start, end, release=False)
        mid = json.loads(await ev(SHOWN))
        # Sent only while a drag is showing, where the page takes it: an
        # Escape it does not take goes on to headless Chrome, which opens its
        # About page, and the next press never returns.
        if mid['ghost']:
            await key('Escape')
        gone = json.loads(await ev(SHOWN))
        if end:
            await mouse('mouseReleased', *end, 0)
        await asyncio.sleep(0.5)
        taken = await ev('window.__escapes')
        check(mid['ghost'] == 'Lake' and len(mid['mark']) == 1 and gone['ghost'] is None and not gone['mark']
              and not gone['faint'] and gone['shield'] is None and await ev(CHIPS) == order and await ev(OFF) == []
              and taken == [True],
              'Escape: during %s, after %s, order %s, off %s, the key taken %s'
              % (mid, gone, await ev(CHIPS), await ev(OFF), taken))

        # --- the keyboard ------------------------------------------------------------
        await ev("(%s)?.focus()" % (CHIP % json.dumps('Lake')))
        await key('ArrowRight', 1)
        right = [await ev(CHIPS), await ev(FOCUS)]
        await key('ArrowLeft', 1)
        await key('ArrowLeft', 1)
        left = [await ev(CHIPS), await ev(FOCUS)]
        check(right == [['Mire', 'Lake', 'Forest', 'Sea'], 'Lake'] and left == [['Lake', 'Mire', 'Forest', 'Sea'], 'Lake'],
              'Alt+Right, then Alt+Left twice: %s, then %s' % (right, left))

        # --- past the end of a row ---------------------------------------------------
        sea = await box(WRAP % json.dumps('Sea'))
        start = await centre(CHIP % json.dumps('Lake'))
        end = sea and [sea['right'] + 30, sea['y'] + sea['h'] / 2]
        seen = json.loads(await drag(start, end, during=lambda: ev(SHOWN)) or '{}')
        mark = seen.get('mark') or []
        check(len(mark) == 1 and sea and abs(mark[0][0] - (sea['right'] + 1)) <= 1
              and await ev(CHIPS) == ['Mire', 'Forest', 'Sea', 'Lake'],
              'let go past Sea: the line was at %s, Sea ends at %s; order %s' % (mark, sea and sea['right'], await ev(CHIPS)))

        # --- a sub-set keeps an order of its own -------------------------------------
        await open_list('Wet')
        await drag_onto('Mire', 'Lake')
        wet = await ev(CHIPS)
        await open_list('Object')
        check(wet == ['Mire', 'Lake'] and await ev(CHIPS) == ['Mire', 'Forest', 'Sea', 'Lake'],
              'Mire moved in Wet: Wet %s, Object %s' % (wet, await ev(CHIPS)))

        # --- a radionuclide moves in both built-in lists -------------------------------
        await open_list('Radionuclides')
        said = await ev("""[...document.querySelectorAll('#panel-indexlists .hint')]
          .some((p) => p.textContent.includes('moves in Contaminants too'))""")
        await drag_onto('Tc-99', 'I-129')
        nuclides = await ev(CHIPS)
        await open_list('Contaminants')
        materials = await ev(CHIPS)
        check(said and nuclides == ['Tc-99', 'I-129', 'Cs-137'] and materials == ['Tc-99', 'I-129', 'water', 'Cs-137'],
              'Tc-99 moved in Radionuclides: %s, Contaminants %s, the card said so %s' % (nuclides, materials, said))

        # --- saved with the model -------------------------------------------------------
        await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
        await asyncio.sleep(0.4)
        saved = json.loads(await ev("document.querySelector('#json').value"))
        lists = {l['name']: [i['name'] if isinstance(i, dict) else i for i in l['indices']]
                 for l in saved.get('index_lists', [])}
        check(lists.get('Object') == ['Mire', 'Forest', 'Sea', 'Lake'] and lists.get('Wet') == ['Mire', 'Lake']
              and lists.get('Radionuclides') == ['Tc-99', 'I-129', 'Cs-137']
              and lists.get('Contaminants') == ['Tc-99', 'I-129', 'water', 'Cs-137'],
              'the orders in the JSON: %s' % lists)

        # --- seventy behind a filter ------------------------------------------------------
        await load_model(LONG)
        await open_list('Site')
        await ev("""(() => { const f = document.querySelector('#panel-indexlists .ix-filter'); if (!f) return;
          f.value = 'S6'; f.dispatchEvent(new Event('input', { bubbles: true })); })()""")
        await asyncio.sleep(0.2)
        shown = await ev(CHIPS)
        await drag_onto('S69', 'S60')
        first = [await ev(ALL), await ev(CHIPS), await ev("document.querySelector('#panel-indexlists .ix-filter')?.value")]
        want = SITES[:59] + ['S69'] + SITES[59:68] + ['S70']
        check(shown == SITES[59:69] and first[0] == want and first[1] == ['S69'] + SITES[59:68] and first[2] == 'S6',
              'S69 onto S60 among %s: the list %s, shown %s, the filter %r' % (shown, first[0], first[1], first[2]))
        # After the last chip shown is straight after it, before the hidden S70.
        last = await box(WRAP % json.dumps('S68'))
        start = await centre(CHIP % json.dumps('S61'))
        await drag(start, last and [last['right'] + 30, last['y'] + last['h'] / 2])
        second = await ev(ALL)
        want = SITES[:59] + ['S69', 'S60'] + SITES[61:68] + ['S61', 'S70']
        check(second == want and await ev("document.querySelector('#panel-indexlists .ix-filter')?.value") == 'S6',
              'S61 after the last shown: %s' % second)
        # Another list opened, and this one again: its filter starts empty.
        await open_list('Zone')
        await open_list('Site')
        back = [await ev("document.querySelector('#panel-indexlists .ix-filter')?.value"), len(await ev(CHIPS))]
        check(back == ['', 70], 'Site opened again after Zone: the filter %r, %d chips shown' % tuple(back))

        # --- a pane too short for its chips scrolls under a drag -----------------------------
        await ev("""(() => { const f = document.querySelector('#panel-indexlists .ix-filter'); if (!f) return;
          f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()""")
        # The chips' first row at the top of the pane, so that the press is on
        # a chip in sight and needs no scroll, with more below it to scroll to
        # than the hint under the chips alone would give: the window made
        # shorter until there is, while the pane still has room for a point
        # halfway down that is away from both its edges.
        tall = False
        for height in (420, 380, 340, 300):
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': 1400, 'height': height, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await asyncio.sleep(0.4)
            room, inside = await ev("""(() => { const p = %s; const c = p.querySelector('.ix-chips'); p.scrollTop = 0;
              p.scrollTop = c.getBoundingClientRect().top - (p.getBoundingClientRect().top + p.clientTop) - 4;
              return [p.scrollHeight - p.clientHeight - p.scrollTop, p.clientHeight]; })()""" % PANE)
            if inside < 110:
                break
            if room > 80:
                tall = True
                break
        before = await ev(ALL)
        start = await centre(CHIP % json.dumps(before[0]))
        bottom = await ev("""(() => { const p = %s; const r = p.getBoundingClientRect();
          return r.top + p.clientTop + p.clientHeight - 8; })()""" % PANE)
        top0, most = await ev("(() => { const p = %s; return [p.scrollTop, p.scrollHeight - p.clientHeight]; })()" % PANE)
        # Held first halfway down, away from both edges, where the pane stays
        # put; then at the bottom edge, where it scrolls to its end.
        middle = start and [start[0] + 40, (start[1] + bottom) / 2]
        held = start and [start[0] + 40, bottom]
        await drag(start, middle, release=False)
        await asyncio.sleep(0.5)
        top_mid = await ev("%s.scrollTop" % PANE)
        if held:
            for i in range(1, 6):
                await mouse('mouseMoved', held[0], middle[1] + (held[1] - middle[1]) * i / 5, 1)
                await asyncio.sleep(0.03)
        await asyncio.sleep(0.8)
        top1 = await ev("%s.scrollTop" % PANE)
        if await ev("!!document.querySelector('.ix-ghost')"):
            await key('Escape')
        if held:
            await mouse('mouseReleased', *held, 0)
        await asyncio.sleep(0.4)
        kept = await ev(ALL) == before
        check(tall and most - top0 > 40 and top_mid == top0 and top1 > top0 and top1 >= most - 1 and kept,
              'held at the bottom edge of a pane that scrolls (%s; %s px to go): it stayed at %s held halfway '
              '(%s), and went on to %s of %s at the edge; order kept %s'
              % (tall, most - top0, top0, top_mid, top1, most, kept))
        await cmd('Emulation.setDeviceMetricsOverride',
                  {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session)

        # --- the menu of a chip ---------------------------------------------------------------
        async def menu(name, pick=None):
            """The menu of a chip by a right-click: its title and its items, those that are off marked; and one of them pressed."""
            xy = await centre(CHIP % json.dumps(name))
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 2, button='right')
            await mouse('mouseReleased', *xy, 0, button='right')
            for _ in range(40):
                if await ev("!!document.querySelector('.menu-layer .menu-item')"):
                    break
                await asyncio.sleep(0.05)
            title, items = await ev("""[document.querySelector('.menu-layer .menu-title')?.textContent,
              [...document.querySelectorAll('.menu-layer .menu-item')].map((b) => (b.disabled || b.getAttribute('aria-disabled') === 'true' ? '-' : '') + b.querySelector('.menu-label').textContent)]""")
            if pick:
                await click("[...document.querySelectorAll('.menu-layer .menu-item')].find((b) => b.querySelector('.menu-label').textContent === %s)" % json.dumps(pick))
            else:
                await key('Escape')
            await asyncio.sleep(0.2)
            return title, items

        async def undo():
            await ev("document.querySelector('#undo').click()")
            await asyncio.sleep(0.3)

        await load_model(MODEL)
        await open_list('Object')
        title, items = await menu('Lake')
        check(title == 'Lake' and items == ['Rename…', 'Leave out of the simulation', 'Leave out all the others', '-Take all back',
                                            '-Move to the front', '-Move a place earlier', 'Move a place later', 'Move to the end',
                                            'Remove from the list'], 'the menu of Lake, the first of four: %s %s' % (title, items))
        check(await ev(OFF) == [] and await ev(CHIPS) == order and await ev(LEFT) == 0,
              'a right-click on Lake: off %s, order %s' % (await ev(OFF), await ev(CHIPS)))
        await menu('Forest', 'Leave out all the others')
        check(await ev(OFF) == ['Lake', 'Mire', 'Sea'] and await ev(FOCUS) == 'Forest',
              'all but Forest left out: off %s, the keyboard on %s' % (await ev(OFF), await ev(FOCUS)))
        title, items = await menu('Forest')
        check('-Leave out all the others' in items and 'Take all back' in items, 'its menu then: %s' % items)
        # Of one that is off itself: it is taken back, and what was on goes.
        await menu('Sea', 'Leave out all the others')
        check(await ev(OFF) == ['Lake', 'Mire', 'Forest'], 'all but Sea, which was off: off %s' % await ev(OFF))
        await undo()
        one = await ev(OFF)
        await undo()
        check(one == ['Lake', 'Mire', 'Sea'] and await ev(OFF) == [], 'Undo, twice: off %s, then %s' % (one, await ev(OFF)))
        await menu('Mire', 'Leave out of the simulation')
        left = await ev(OFF)
        await menu('Lake', 'Leave out of the simulation')
        await menu('Mire', 'Take back into the simulation')
        check(left == ['Mire'] and await ev(OFF) == ['Lake'], 'Mire left out %s, then Lake, and Mire back: %s' % (left, await ev(OFF)))
        await menu('Sea', 'Take all back')
        check(await ev(OFF) == [], 'all taken back: off %s' % await ev(OFF))
        await menu('Lake', 'Move to the end')
        moved = [await ev(CHIPS), await ev(FOCUS)]
        await menu('Lake', 'Move a place earlier')
        moved.append(await ev(CHIPS))
        await menu('Sea', 'Move to the front')
        moved.append(await ev(CHIPS))
        await menu('Sea', 'Move a place later')
        moved.append(await ev(CHIPS))
        check(moved == [['Mire', 'Forest', 'Sea', 'Lake'], 'Lake', ['Mire', 'Forest', 'Lake', 'Sea'],
                        ['Sea', 'Mire', 'Forest', 'Lake'], ['Mire', 'Sea', 'Forest', 'Lake']], 'moved by the menu: %s' % moved)
        await menu('Forest', 'Rename…')
        typed = await ev("(() => { const f = document.activeElement; return [f.className, f.value, f.selectionEnd - f.selectionStart]; })()")
        await cmd('Input.insertText', {'text': 'Wood'}, session)
        await ev("document.activeElement.blur()")
        await asyncio.sleep(0.3)
        check(typed == ['chip-rename', 'Forest', 6] and await ev(CHIPS) == ['Mire', 'Sea', 'Wood', 'Lake'],
              'renamed by the menu: the box %s, then %s' % (typed, await ev(CHIPS)))
        await menu('Wood', 'Remove from the list')
        check(await ev(CHIPS) == ['Mire', 'Sea', 'Lake'], 'removed by the menu: %s' % await ev(CHIPS))
        await open_list('Radionuclides')
        await menu('Cs-137', 'Leave out all the others')
        nuclides = await ev(OFF)
        await open_list('Contaminants')
        check(nuclides == ['I-129', 'Tc-99'] and await ev(OFF) == nuclides,
              'all but Cs-137: off in Radionuclides %s, in Contaminants %s' % (nuclides, await ev(OFF)))
        # Behind a filter an end is the list's own, and a place one of those shown.
        await load_model(LONG)
        await open_list('Site')
        await ev("""(() => { const f = document.querySelector('#panel-indexlists .ix-filter');
          f.value = 'S1'; f.dispatchEvent(new Event('input', { bubbles: true })); })()""")
        await asyncio.sleep(0.2)
        title, items = await menu('S10')
        await menu('S10', 'Move a place later')
        later = (await ev(ALL))[8:12]
        await menu('S10', 'Move to the end')
        check('Move to the front' in items and '-Move a place earlier' in items and later == ['S09', 'S11', 'S10', 'S12']
              and (await ev(ALL))[-2:] == ['S70', 'S10'],
              'S10 behind the filter: %s; a place later %s; at the end %s' % (items, later, (await ev(ALL))[-2:]))

        errors = await ev('window.__errors')
        check(not errors, 'the page raised: %s' % errors)
        pages = [t['url'] for t in (await cmd('Target.getTargets'))['result']['targetInfos']
                 if t.get('type') == 'page' and t.get('url', '').startswith('chrome://')]
        check(not pages, 'the browser opened pages of its own: %s' % pages)

        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
