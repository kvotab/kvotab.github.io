#!/usr/bin/env python3
"""pylab.html by finger, and in the windows of a phone and a tablet.

- hold: a finger held still brings up the menu a right-click does: on a
  file, a variable, a command of the history, a tab, in the Editor's
  margin, and what is under it drawn anew meanwhile makes no difference;
  what the finger had begun is not finished when it is lifted. A tap in the
  margin sets a breakpoint, a finger that scrolls there none.
  Rows, menus, tabs and buttons are as large as a finger needs them.
- figure: one finger pans, two zoom about their middle, a drag called off
  leaves the view as it was, by the browser or by a menu; the wheel by its
  length, from one notch of a mouse to the swipe of a trackpad, and what a
  program is told of it; Safari's own events for two fingers on a trackpad.
- phone: the desktop's windows one under another, none over the next, the
  only one no higher than its room, the last line in sight; the column
  keeps its place when a window comes; a docked figure comes into view and
  lets a finger scroll past it.
- side: a phone on its side: the toolstrip folded away, called by its tabs
  and gone again, so that the windows have the height. (Chrome only: no
  engine but a phone's own has a finger for its pointer.)
- keys: a keyboard that lies over the page (a stand-in for it): the line
  typed at stays above it, in the Command Window, the Editor and a dialog,
  and a figure that comes up over the line puts it away. As PyLAB starts, a
  phone's keyboard stays down until somebody presses a field.
- boxes: menus and dialogs whole in the window and clear of the site's
  header, in the page's own type and colour, their fields as large as a
  phone wants them.
- fields: every field takes what is typed as it is typed (no capital put
  first, no word put right, no contact offered), two spaces stay two; the
  page is kept from being enlarged at a field on Apple's phones alone.
- bars: the bars between the windows by finger, also from a little beside
  them: a short drag presses nothing there, two taps make the sides equal.
- designer: the App Designer clear of the site's header and footer, usable
  on a phone, its parts dragged by finger, and asking before what is not
  saved is lost.
- tabs: in a narrow window a tab keeps its beginning and its x; the
  toolstrip's buttons have their names, and Run is in sight.

Start a server on the repository root and headless Chrome (or Safari's
engine, webkit.py) as README.md says, on PYLAB_HTTP_PORT and
PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-touch.py --jobs 4      # every section
    python3 pylab/tests/test-ui-touch.py hold bars     # the ones named

In Chrome the fingers are the browser's own, with all it makes of them; in
Safari's engine they are a stand-in (webkit.py). Each section has a tab and
a storage of its own. Exit status 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

# the keys, the presses and the page's helpers (T) of the desktop's suite
_spec = importlib.util.spec_from_file_location('desk', os.path.join(HERE, 'test-ui-desk.py'))
D = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(D)
check, until, idle, command, fresh, leave = D.check, D.until, D.idle, D.command, D.fresh, D.leave

PHONE = {'width': 390, 'height': 699, 'mobile': True}          # what Safari leaves of an iPhone 17e's screen
SMALL = {'width': 360, 'height': 560, 'mobile': True}
SIDE = {'width': 844, 'height': 330, 'mobile': True}           # one on its side, too wide to be a phone's by that alone
TABLET = {'width': 820, 'height': 1094, 'mobile': True}
WIN = '[...PL.app.figures.wins.values()].pop()'
MENU = "[...document.querySelectorAll('.pl-menu [role^=menuitem]')].map((b) => b.querySelector('span:not(.chk)').textContent)"
COARSE = "matchMedia('(pointer: coarse)').matches"

# What these sections share, in the page: T, some more of it.
MORE = r"""(() => {
  // the place in the window of the first thing shown that a selector finds (with that text, when one is given)
  T.mid = (sel, text) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && (text === undefined || x.textContent.trim() === text));
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  // what comes of a press, whatever is there to answer to it
  T.came = { click: 0, dragstart: 0, taken: 0 };
  for (const t of ['click', 'dragstart']) window.addEventListener(t, () => { T.came[t] += 1; }, true);
  window.addEventListener('touchend', (ev) => { if (ev.defaultPrevented) T.came.taken += 1; });
  // the desktop's windows at a phone's width: [title, top, height] in the column, and which lie over another
  T.wins = () => [...document.querySelectorAll('.pl-dk-group')].map((g) => { const r = g.getBoundingClientRect(); return [g.querySelector('.pl-edtab .t').textContent, Math.round(r.top), Math.round(r.height)]; });
  T.over = () => { const w = T.wins(); return w.slice(1).filter((x, i) => x[1] < w[i][1] + w[i][2]).map((x) => x[0]); };
  // a phone's keyboard, h pixels high, over the page (0: gone): the page can then be moved up by as much
  T.vv = window.visualViewport;
  T.room = document.createElement('div');
  T.room.style.cssText = 'position: absolute; left: 0; top: 0; width: 1px; visibility: hidden';
  T.keyboard = (h) => {
    if (h) {
      Object.defineProperty(T.vv, 'height', { configurable: true, get: () => window.innerHeight - h });
      T.room.style.height = `${window.innerHeight + h}px`;
      document.documentElement.append(T.room);
    } else {
      delete T.vv.height;
      T.room.remove();
      window.scrollTo(0, 0);
    }
    T.vv.dispatchEvent(new Event('resize'));
    return 1;
  };
  // whether a box { top, bottom } is in what the keyboard leaves of the window
  T.seen = (b) => b.top >= 0 && b.bottom <= T.vv.height;
  return 1;
})()"""


async def page_at(where):
    page = await fresh(**where)
    await page.ev(MORE)
    return page


class Hand:
    """Fingers on a page, one or more: [(x, y), ...]."""

    def __init__(self, page):
        self.page, self.at = page, []

    async def say(self, kind, points=()):
        await self.page.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)]}, session=self.page.sid)

    async def down(self, *points):
        self.at = [tuple(p) for p in points]
        await self.say('touchStart', self.at)

    async def move(self, *points, steps=6):
        was, self.at = self.at, [tuple(p) for p in points]
        for k in range(1, steps + 1):
            await self.say('touchMove', [(a + (c - a) * k / steps, b + (d - b) * k / steps) for (a, b), (c, d) in zip(was, self.at)])

    async def up(self):
        await self.say('touchEnd')

    async def called_off(self):
        await self.say('touchCancel')

    async def tap(self, x, y):
        await self.down((x, y))
        await self.up()

    async def drag(self, x, y, dx, dy=0):
        await self.down((x, y))
        await self.move((x + dx, y + dy))
        await self.up()


# ---- hold ---------------------------------------------------------------------------------------
async def sec_hold():
    page = await page_at(TABLET)
    try:
        hand = Hand(page)
        await page.ev("T.open('held.m', 'a = 1;\\nb = 2;\\nc = 3;\\nd = 4;\\ne = 5;\\nf = 6;\\n').then(() => PL.app.cd(T.dir)).then(() => 1)")
        await command(page, 'q = magic(4);')
        await until(page, "!!(document.querySelector('.pl-folder tr[data-name=\"held.m\"]') && document.querySelector('.pl-wspanel tr[data-name=\"q\"]'))", 8)
        for what, where, item in (('a file', "T.mid('.pl-folder tr[data-name=\"held.m\"] td')", 'Rename…'), ('a variable', "T.mid('.pl-wspanel tr[data-name=\"q\"] td')", 'Rename…'),
                                  ('a command of the history', "T.mid('.pl-hist-item')", 'Copy'), ("a file's tab", "T.mid('.pl-edtab .t', 'held.m')", 'Close')):
            at = await page.ev(where)
            await page.ev("document.activeElement.blur(); T.came.click = T.came.dragstart = 0; T.now = PL.app.current && PL.app.current.key; 1")
            await hand.down(at)
            shown = await until(page, f"(() => {{ const m = {MENU}; return m.length && m; }})()", 4) or []
            await hand.up()
            await asyncio.sleep(0.5)
            check(f'hold: a finger held on {what} brings up its menu, and has done nothing else when it is lifted',
                  (item in shown, await page.ev(MENU) == shown, await page.ev("[T.came.click, T.came.dragstart, String(getSelection()), T.now === (PL.app.current && PL.app.current.key)]")), (True, True, [0, 0, '', True])) or print('   ', shown)
            await page.ev('PL.util.closeMenu(); 1')
        at = await page.ev("T.mid('.pl-hist-item')")
        await hand.down(at)
        await hand.move((at[0] + 40, at[1] + 4))
        await asyncio.sleep(0.9)
        moved = await page.ev(MENU)
        await hand.up()
        check('hold: one that has moved meanwhile brings up none', moved, [])
        # the Editor's margin
        lines = "(PL.app.breakpoints[`${T.dir}/held.m`] || [])"

        async def line(n):
            return await page.ev(f"(() => {{ const e = T.ed('held.m'), r = e.gutter.getBoundingClientRect(); return [r.left + 20, r.top + e._pad() + e._lh() * {n - 0.5}]; }})()")

        async def quickly(what):
            """A finger that is not held: once more where the computer was so busy that it rested for half a second."""
            for _ in range(10):
                await what()
                await asyncio.sleep(0.4)
                if not await page.ev(f'{MENU}.length'):
                    break
                await page.ev('PL.util.closeMenu(); 1')

        async def tap():
            nonlocal first
            await hand.down(await line(3))
            await asyncio.sleep(0.12)
            first = await page.ev(lines)
            await hand.up()
        first = None
        await quickly(tap)
        check('hold: a tap in the margin sets a breakpoint, as the finger is lifted', (first, await until(page, f'{lines}.length && {lines}', 3)), ([], [3]))
        x, y = await line(2)
        await quickly(lambda: hand.drag(x, y, 0, 90))
        check('hold: a finger that moves along the margin sets none', await page.ev(lines), [3])
        for name, at, item, meanwhile in (
                ("held there it brings up the breakpoint's menu, and the breakpoint stays", await line(3), 'Set Condition…', None),
                ('also when the margin is drawn anew under the finger, as with an answer of the engine', await line(3), 'Set Condition…', "T.ed('held.m')._gutterDraw()"),
                ('so does a variable, when a program that runs has the Workspace drawn anew', await page.ev("T.mid('.pl-wspanel tr[data-name=\"q\"] td')"), 'Rename…', 'PL.app.ws.render()')):
            await hand.down(at)
            if meanwhile:
                await asyncio.sleep(0.15)
                await page.ev(f'{meanwhile}; 1')
            shown = await until(page, f"(() => {{ const m = {MENU}; return m.length && m; }})()", 4) or []
            await hand.up()
            await asyncio.sleep(0.4)
            check(f'hold: {name}', (item in shown, await page.ev(lines)), (True, [3])) or print('   ', shown)
            await page.ev('PL.util.closeMenu(); 1')
        if await page.ev(COARSE):
            # the least side of what a finger presses, in pixels
            await command(page, "figure('WindowStyle', 'normal'); plot(1:3); drawnow")
            await hand.down(await page.ev("T.mid('.pl-hist-item')"))
            await until(page, f'{MENU}.length', 4)
            await hand.up()
            small = await page.ev("""Object.entries({ '.pl-menu button': 34, '.pl-edtab': 32, '.pl-edtab .x': 28, '.pl-dk-head .pl-iconbtn': 28, '.pl-folder tr[data-name] td': 26, '.pl-wspanel tr[data-name] td': 26,
              '.pl-hist-item': 26, '.pl-figtitle': 32, '.pl-figtitle .pl-iconbtn': 28, '.pl-figtools .pl-iconbtn': 28, '.pl-figgrip': 24, '.pl-crumbs button': 26 }).filter(([sel, least]) => {
              const sides = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return sel.endsWith('td') || sel.endsWith('item') ? r.height : Math.min(r.width, r.height); });
              return !sides.length || Math.min(...sides) < least; }).map(([sel]) => sel)""")
            check('hold: rows, menus, tabs and buttons are as large as a finger needs them', small, [])
            # (a touch screen keeps a hover where the finger was)
            for method in ('DOM.enable', 'CSS.enable'):
                await page.call(method, session=page.sid)
            root = (await page.call('DOM.getDocument', session=page.sid))['result']['root']['nodeId']
            node = (await page.call('DOM.querySelector', {'nodeId': root, 'selector': '.pl-menu button'}, session=page.sid))['result']['nodeId']
            await page.call('CSS.forcePseudoState', {'nodeId': node, 'forcedPseudoClasses': ['hover']}, session=page.sid)
            check("hold: a menu's item under the finger does not look chosen", await page.ev("[document.querySelector('.pl-menu button').matches(':hover'), getComputedStyle(document.querySelector('.pl-menu button')).backgroundColor]"), [True, 'rgba(0, 0, 0, 0)'])
            await page.ev('PL.util.closeMenu(); 1')
    finally:
        await leave(page, 'hold')


# ---- figure -------------------------------------------------------------------------------------
# the wheel events of one swipe of two fingers on a trackpad, as a Mac sends them: 217 px in all
SWIPE = [2, 5, 9, 14, 18, 20, 20, 18, 16, 14, 12, 10, 9, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1]


async def sec_figure():
    page = await page_at(TABLET)
    try:
        hand = Hand(page)
        await command(page, 'x = linspace(0, 10, 200); plot(x, sin(x)); drawnow')
        await until(page, f'{WIN}.renderer.frames.length', 8)
        await page.ev(f"T.x = () => [...{WIN}.renderer.frames[0].ax.xlim]; T.back = () => {{ {WIN}.restoreView(); return T.frames(); }}; 1")
        x, y = await page.ev(f'(() => {{ const r = {WIN}.canvas.getBoundingClientRect(), f = {WIN}.renderer.frames[0].fr; return [r.left + (f.fx(0) + f.fx(10)) / 2, r.top + (f.fy(-1) + f.fy(1)) / 2]; }})()')
        await hand.drag(x, y, -60)
        await page.ev('T.frames()')
        a, b = await page.ev('T.x()')
        check('figure: one finger pans', (a > 0.5, round(b - a, 3)), (True, 10))
        await page.ev('T.back()')
        await hand.down((x, y))
        await hand.move((x - 60, y))
        await page.ev('T.frames()')
        going = await page.ev('T.x()')
        await hand.called_off()
        await page.ev('T.frames()')
        check('figure: a drag that the browser calls off leaves the view as it was', (going[0] > 0.5, await page.ev('T.x()')), (True, [0, 10]))
        await page.ev('T.back()')
        await hand.down((x - 40, y), (x + 40, y))
        await hand.move((x - 80, y), (x + 80, y))
        await page.ev('T.frames()')      # (Chrome gives the moves out by the frame)
        a, b = await page.ev('T.x()')
        check('figure: two fingers zoom about the place between them, by as much as they part', (abs((b - a) - 5) < 0.25, abs((a + b) / 2 - 5) < 0.25), (True, True)) or print('   ', a, b)
        await hand.move((x - 40, y), (x + 40, y))
        await hand.up()
        await page.ev('T.frames()')
        a, b = await page.ev('T.x()')
        check('figure: ... and back as they close', abs((b - a) - 10) < 0.5, True) or print('   ', a, b)
        await page.ev('T.back()')

        await command(page, "m = uicontextmenu(gcf); uimenu(m, 'Text', 'Mark'); set(gca, 'UIContextMenu', m); drawnow")
        await hand.down((x, y))
        shown = await until(page, f"(() => {{ const m = {MENU}; return m.length && m; }})()", 4)
        await hand.move((x - 60, y))
        await hand.up()
        await page.ev('T.frames()')
        check("figure: a finger held brings up the program's menu, and pans nothing when it moves on from there", (shown, await page.ev('T.x()')), (['Mark'], [0, 10]))
        await page.ev('PL.util.closeMenu(); T.back()')

        # (the wheel's events sent from the page itself, on its own clock)
        async def wheel(steps, gap=16, more=''):
            await page.ev(f"(async () => {{ for (const d of {json.dumps(steps)}) {{ {WIN}.canvas.dispatchEvent(new WheelEvent('wheel', {{ deltaY: d, clientX: {x}, clientY: {y}, bubbles: true, cancelable: true{more} }})); await T.wait({gap}); }} await T.wait(150); return 1; }})()")
            return await page.ev('(() => { const [a, b] = T.x(); return +(10 / (b - a)).toFixed(2); })()')
        got = {}
        for name, args in (('notch', ([-100],)), ('notches', ([-100, -100, -100], 60)), ('slow notch', ([-4],)), ('pinch', ([-7] * 10, 16, ', ctrlKey: true'))):
            got[name] = await wheel(*args)
            await page.ev('T.back()')
        check("figure: the wheel zooms by 1.15 a notch, also when a Mac's mouse is turned slowly and sends 4 px of it, and by two fingers on a trackpad as they part",
              (got['notch'], got['notches'], got['slow notch'], 1.8 < got['pinch'] < 2.2), (1.15, 1.52, 1.15, True)) or print('   ', got)
        got = {}
        for name, args in (('three lines', ([-3], 16, ', deltaMode: 1')), ('quarters of a notch', ([-0.75] * 4, 16, ', deltaMode: 1')), ('one line', ([-1], 16, ', deltaMode: 1')),
                           ('with Ctrl', ([-3], 16, ', deltaMode: 1, ctrlKey: true')), ('a page', ([-1], 16, ', deltaMode: 2'))):
            got[name] = await wheel(*args)
            await page.ev('T.back()')
        check('figure: ... and so it does told in lines, as Firefox does on Windows and Linux: three a notch, or the parts of one, or one by itself', got, dict.fromkeys(got, 1.15))
        swiped = await wheel([-d for d in SWIPE])
        check("figure: ... and by its length: a trackpad's swipe of 217 px is some two notches, not 28", 1.2 < swiped < 1.6, True) or print('   ', swiped)
        await page.ev('T.back()')
        kept = await page.ev(f"""(() => {{ const say = (type, scale) => {{ const e = Object.assign(new UIEvent(type, {{ bubbles: true, cancelable: true }}), {{ scale }});
              Object.defineProperties(e, {{ clientX: {{ value: {x} }}, clientY: {{ value: {y} }} }}); {WIN}.canvas.dispatchEvent(e); return e.defaultPrevented; }};
            return [say('gesturestart', 1), say('gesturechange', 1.4), say('gesturechange', 2)]; }})()""")
        a, b = await page.ev('T.x()')
        check('figure: the same fingers as Safari tells of them zoom the plot, not the page', (kept, round(b - a, 2)), ([True] * 3, 5))
        await page.ev('T.back()')
        await command(page, "global seen; seen = []; set(gcf, 'WindowScrollWheelFcn', @(s, e) eval('global seen; seen(end+1) = e.VerticalScrollCount;'));")
        said = []
        for steps in ([100], [-4], [240], SWIPE):
            await wheel(steps)
            await idle(page)
            said.append((await command(page, "clc; fprintf('<%d>', sum(seen)); seen = [];")).split('<')[-1].split('>')[0])
        check('figure: a program is told of whole notches: of one, of a slow one, of two at once, of a swipe', said, ['1', '-1', '2', '2'])
        await command(page, 'close all')
    finally:
        await leave(page, 'figure')


# ---- phone --------------------------------------------------------------------------------------
async def sec_phone():
    for where in (PHONE, SMALL):
        page = await page_at(where)
        size = f'{where["width"]} x {where["height"]}'
        try:
            room = "(() => { const h = PL.app.dock.host, p = PL.app.cmd.ta.getBoundingClientRect(); return [h.scrollHeight - h.clientHeight <= 1, p.top >= h.getBoundingClientRect().top && p.bottom <= h.getBoundingClientRect().bottom]; })()"
            first = await page.ev(room)
            await command(page, 'for k = 1:60, disp(k), end')
            await page.ev('T.frames()')
            check(f'phone: {size}: the Command Window alone has the room under the toolstrip and no more, its last line in sight', (first, await page.ev(room)), ([True, True], [True, True]))
            await page.ev("T.open('one.m', 'a = 1;\\n').then(() => { for (const k of ['folder', 'ws', 'hist']) PL.app.showTab(PL.app.toolTabs[k]); return T.frames(); })")
            wins = await page.ev('T.wins()')
            room = await page.ev('PL.app.dock.host.clientHeight')
            check(f'phone: {size}: five windows stand one under another, each as high as its room lets it be', (len(wins), await page.ev('T.over()'), min(h for _, _, h in wins) >= 220, max(h for _, _, h in wins) <= room + 2), (5, [], True, True)) or print('   ', room, wins)
            if where is not PHONE:
                continue
            # the column's place, as windows come and go under what is read
            await page.ev("PL.app.hideTool('hist'); PL.app.hideTool('ws'); PL.app.hideTool('folder'); PL.app.showTab(PL.app.docs.find((d) => /one\\.m$/.test(d.key))); T.frames()")
            before = await page.ev('Math.round(PL.app.dock.host.scrollTop)')
            await page.ev("PL.app.showTool('folder'); T.frames()")
            check('phone: a window that comes under the others leaves the column where it was', (before > 200, await page.ev('Math.round(PL.app.dock.host.scrollTop)')), (True, before))
            # a figure in the column
            seen = f"(() => {{ const a = {WIN}.el.getBoundingClientRect(), b = PL.app.dock.host.getBoundingClientRect(); return a.height > 150 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.7 * a.height; }})()"
            await command(page, 'plot(1:3); drawnow')
            await page.ev(f'PL.app.figures.dock({WIN}); T.frames()')
            docked = await page.ev(seen)
            await page.ev('PL.app.showTab(PL.app.toolTabs.folder); T.frames()')
            away = await page.ev(seen)
            await command(page, 'figure(1); drawnow')
            check('phone: a figure put in the desktop comes into view, and again when a program calls for it', (docked, away, bool(await until(page, seen, 3))), (True, False, True))
            takes = f'getComputedStyle({WIN}.canvas).touchAction'
            plain = await page.ev(takes)
            await page.ev(f"{WIN}.setTool('pan'); 1")
            tool = await page.ev(takes)
            await page.ev(f"{WIN}.setTool('pan'); 1")
            await command(page, "set(gcf, 'WindowButtonMotionFcn', @(s, e) 0); drawnow")
            followed = await until(page, f"{takes} !== 'pan-y' && {takes}", 3)
            check('phone: a finger going up or down over it scrolls the column, unless a tool is chosen or the program follows the pointer', (plain, tool, followed), ('pan-y', 'none', 'none'))
            # a program run by its button in the Editor: what it writes, or its error, is in the Command Window above
            await command(page, 'close all; clc')
            await page.ev("window.__ended = 0; PL.engine.on('busy', (b) => { if (!b) window.__ended += 1; }); 1")
            out = "(() => { const l = PL.app.cmd.lineBox(), b = PL.app.dock.host.getBoundingClientRect(); return l.top >= b.top && l.bottom <= b.bottom; })()"

            async def run(code, then=out):
                await page.ev(f"T.open('two.m', {json.dumps(code)}).then(() => T.frames())")
                before = await page.ev(f'[{then}, Math.round(PL.app.dock.host.scrollTop)]')
                n = await page.ev('PL.app.runBtn.click(); window.__ended')
                await until(page, f'window.__ended > {n} && !PL.engine.busy', 20)
                await page.ev('T.wait(300)')
                return before[0], await page.ev(then), before[1] == await page.ev('Math.round(PL.app.dock.host.scrollTop)')
            check('phone: what a program run from the Editor writes comes into view', await run("disp('here')\n"), (False, True, False))
            check('phone: ... its error too, with what explains it', (await run('x = 1:3;\ny = x(9)\n'), await page.ev("PL.app.cmd.el.textContent.includes('Explain')")), ((False, True, False), True))
            check('phone: ... one that writes nothing leaves the Editor where it is', await run('x = 1;\n'), (False, False, True))
        finally:
            await leave(page, f'phone, {size}')


# ---- side ---------------------------------------------------------------------------------------
async def sec_side():
    page = await page_at(SIDE)
    try:
        if not await page.ev(COARSE):
            print('      side: left out: this engine has no finger for its pointer')
            return
        hand = Hand(page)
        shown = "PL.app.stripEl.getClientRects().length > 0"
        main = "Math.round(PL.app.dock.host.getBoundingClientRect().height)"
        check('side: the windows have more than half of the height, one under another, the toolstrip folded away', (await page.ev(main) > 165, await page.ev('PL.util.isPhone()'), await page.ev(shown)), (True, True, False)) or print('   ', await page.ev(main))
        at = await page.ev("T.mid('.pl-tab', 'HOME')")
        await hand.tap(*at)
        down = await until(page, shown, 3)
        height, over = await page.ev(main), await page.ev("(() => { const a = PL.app.stripEl.getBoundingClientRect(), b = PL.app.dock.host.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom > a.top + 40 && a.bottom <= innerHeight; })()")
        await hand.tap(*at)
        check('side: a tap on HOME brings it down over the windows, which keep their height; another puts it away', (down, height > 165, over, await until(page, f'!({shown})', 3)), (True, True, True, True))
        await hand.tap(*at)
        await until(page, shown, 3)
        await hand.tap(*await page.ev("T.mid('.pl-tab', 'EDITOR')"))
        other = await until(page, f"PL.app.stripKey === 'editor' && {shown}", 3)
        x, y = await page.ev("(() => { const r = PL.app.dock.host.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 12]; })()")
        await hand.tap(x, y)
        check('side: a tap on another tab shows that one, and one on the windows puts it away', (other, await until(page, f'!({shown})', 3)), (True, True))
        await hand.tap(*at)
        await until(page, shown, 3)
        await hand.tap(*await page.ev("T.mid('.pl-strip button', 'Preferences') || T.mid('.pl-strip button[title*=\"references\"]')"))
        check('side: so does a press on one of its buttons, which does what it is for', (await until(page, "document.querySelector('.pl-dialog')?.textContent.includes('Preferences')", 4), await page.ev(shown)), (True, False))
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].filter((b) => /Cancel|Close/.test(b.textContent)).forEach((b) => b.click()); 1")
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 699, 'deviceScaleFactor': 1, 'mobile': True}, session=page.sid)
        check('side: held upright again, it stands there', await until(page, shown, 4), True)
    finally:
        await leave(page, 'side')


# ---- keys ---------------------------------------------------------------------------------------
async def sec_keys():
    page = await page_at(PHONE)
    try:
        await command(page, 'for k = 1:60, disp(k), end')
        await page.ev("document.activeElement.blur(); 1")
        line = "T.seen(PL.app.cmd.lineBox())"
        await page.ev('T.keyboard(90); PL.app.cmd.ta.focus(); T.wait(600)')       # (no keyboard is that low: a bar of the browser's)
        still = await page.ev('scrollY')
        await page.ev('T.keyboard(310); 1')
        hidden = await page.ev(line)
        up = await until(page, line, 3)
        check("keys: the Command Window's last line stands above a phone's keyboard, and a bar of the browser's moves nothing", (still, hidden, up), (0, False, True)) or print('   ', await page.ev('[scrollY, innerHeight, T.vv.height, JSON.stringify(PL.app.cmd.lineBox())]'))
        await page.ev("PL.app.cmd.ta.blur(); T.keyboard(0); PL.app.cmd.clear(); T.keyboard(310); PL.app.cmd.ta.focus(); T.wait(600)")
        high = await page.ev(line)
        await command(page, 'for k = 1:60, disp(k), end')
        check('keys: ... also when the output moves it down', (high, await until(page, line, 3)), (True, True))
        # a figure over it, and one that is not
        await command(page, "figure('Position', [10 10 200 60]); drawnow")
        free = await page.ev(f"[document.activeElement === PL.app.cmd.ta, {WIN}.el.getBoundingClientRect().bottom < PL.app.cmd.lineBox().top]")
        await command(page, 'close all; plot(1:3); drawnow')
        await until(page, 'PL.app.figures.wins.size', 5)
        check('keys: a figure that comes up over the line typed at puts the keyboard away; one beside it does not', (free, await until(page, 'document.activeElement !== PL.app.cmd.ta', 3)), ([True, True], True))
        await command(page, 'close all')
        # the Editor, and a dialog
        await page.ev("T.keyboard(0); T.open('long.m', Array.from({ length: 60 }, (_, k) => `a${k} = ${k};`).join('\\n') + '\\n')")
        await page.ev("T.keyboard(310); T.caret('long.m', 0).then(() => T.wait(600))")
        line = "T.seen(T.ed('long.m').lineBox())"
        first = await page.ev(line)
        await page.ev("T.caret('long.m', 'a12 = 12;')")
        check("keys: the Editor's line too, as the caret goes down", (first, await until(page, line, 3)), (True, True))
        # (on a phone the page moved up takes the dialog with it; here that stands fixed, and what it is moved by tells)
        await page.ev("T.keyboard(0); void PL.util.prompt('A question', 'Say', 'x'); T.keyboard(310); 1")
        check('keys: a dialog is brought up whole, with its buttons', await until(page, "document.querySelector('.pl-dialog') && scrollY > 20 && Math.abs(document.querySelector('.pl-dialog').getBoundingClientRect().bottom - scrollY + 12 - T.vv.height) <= 2", 3), True)
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].find((b) => /Cancel/.test(b.textContent)).click(); T.keyboard(0); 1")
    finally:
        await leave(page, 'keys')
    # as it starts, for a visitor: nobody has pressed a field yet. (With a mouse the Command Window has the keys at once.)
    page = await cdp.open_page(f'{D.BASE}/pylab.html', own=True, start=True, **PHONE)
    page.boxes = []
    free = '[document.activeElement === document.body, document.activeElement === PL.app.cmd.ta]'
    try:
        check('keys: the page a visitor sees on a phone starts', await cdp.wait_engine(page), 'ready')
        await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
        touch = await page.ev(COARSE)
        want = [touch, not touch]
        check('keys: ... with nothing that has its keyboard come up over Start', await page.ev(f"[{free}, !!document.querySelector('.pl-start').getClientRects().length]"), [want, True])
        await D.vkey(page, 'x', 'KeyX', 88, 'x')
        check('keys: ... the first key of a real keyboard goes to the Command Window', await page.ev('[PL.app.cmd.ta.value, document.activeElement === PL.app.cmd.ta]'), ['x', True])
        if touch:
            searched = await page.ev("(async () => { PL.app.cmd.ta.value = ''; PL.app.cmd.ta.blur(); PL.app.searchBox.open(); const at = document.activeElement === PL.app.searchBox.input; PL.app.searchBox.close(); return at; })()")
            check('keys: ... nor when Search is closed', (searched, await page.ev(free)), (True, want))
            await page.ev(D.HELPERS)
            await page.ev("T.open('visit.m', 'a = 1;\\n').then(() => T.wait(500))")
            await page.call('Page.reload', session=page.sid)
            await until(page, '!window.T && !!window.PL && !!PL.app', 20)
            await cdp.wait_engine(page)
            check('keys: ... nor for the files open at the last visit', (await until(page, "PL.app.docs.some((d) => d.title === 'visit.m')", 10), await page.ev(f'new Promise((resolve) => setTimeout(resolve, 400)).then(() => {free})')), (True, want))
        check("keys: no script errors, and no box of the browser's own, at the start either", (page.errors, page.boxes), ([], []))
    finally:
        await page.close()


# ---- boxes --------------------------------------------------------------------------------------
ASKED = {
    'a question': "PL.util.prompt('Rename', 'Rename x to', 'x')",
    'Preferences': 'PL.app.preferences()',
    'Import Data': 'PL.app.importFile(`${T.dir}/data.csv`)',
    'uigetfile': "PL.app.runCommand('[f, p] = uigetfile(\"*.m\");')",
    'uiputfile': "PL.app.runCommand('[f, p] = uiputfile(\"*.m\");')",
    'inputdlg': "PL.app.runCommand('a = inputdlg({\"One\", \"Two\", \"Three\"}, \"Title\", [1; 3; 6]);')",
    'listdlg': "PL.app.runCommand('[k, ok] = listdlg(\"ListString\", arrayfun(@(k) sprintf(\"row %d\", k), 1:40, \"UniformOutput\", false));')",
}
# a dialog's faults: a list of words, empty when there are none
FAULTS = r"""(() => {
  const d = document.querySelector('.pl-dialog'), r = d.getBoundingClientRect(), f = d.querySelector('.pl-dfoot').getBoundingClientRect();
  const fields = [...d.querySelectorAll('input, select, textarea')].filter((x) => x.getClientRects().length && !/checkbox|radio|range|color/.test(x.type));
  const own = (e) => getComputedStyle(e);
  const out = [];
  if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('past the edge of the window');
  if (r.top < document.querySelector('body > header').getBoundingClientRect().bottom) out.push("under the site's header");
  if (f.top < r.top || f.bottom > r.bottom + 1) out.push('its buttons out of sight');
  for (const x of fields) if (PL.util.isPhone() ? parseFloat(own(x).fontSize) < 16 : own(x).fontSize !== '13px') out.push(`a ${x.tagName} of ${own(x).fontSize}`);
  for (const b of d.querySelectorAll('button')) if (own(b).fontFamily !== own(d).fontFamily) out.push(`${b.textContent} in ${own(b).fontFamily}`);
  for (const b of d.querySelectorAll('.pl-dfoot button:not(.is-primary)')) if (own(b).color !== own(d).color) out.push(`${b.textContent} of ${own(b).color}`);
  return out;
})()"""


async def sec_boxes():
    async def at(where):
        page = await page_at(where)
        size = f'{where["width"]} x {where["height"]}'
        try:
            await page.ev("PL.engine.fs('write', { path: `${T.dir}/data.csv`, data: 'a,b,c\\n1,2,3\\n4,5,6\\n' }).then(() => 1)")
            got = {}
            for name, code in ASKED.items():
                await page.ev(f'void {code}; 1')
                await until(page, "!!document.querySelector('.pl-dialog')", 15)
                await page.ev('T.frames()')
                faults = await page.ev(FAULTS)
                if faults:
                    got[name] = faults
                await page.ev("[...document.querySelectorAll('.pl-dialog button')].filter((b) => /^(Cancel|Close)$/.test(b.textContent)).forEach((b) => b.click()); 1")
                await until(page, "!document.querySelector('.pl-dialog') && !PL.engine.busy", 15)
            check(f"boxes: {size}: every dialog whole under the site's header, its buttons in sight and in the page's type, its fields of one size", got, {})
            m = await page.ev(r"""(() => { const m = PL.util.menu(innerWidth - 60, 5, Array.from({ length: 60 }, (_, k) => ({ label: `Item ${k}`, action() {} }))), r = m.getBoundingClientRect(), b = m.querySelector('button'), s = (e) => getComputedStyle(e);
              const out = [r.top >= document.querySelector('body > header').getBoundingClientRect().bottom, r.bottom <= innerHeight && r.right <= innerWidth, m.scrollHeight > m.clientHeight, s(b).fontFamily === s(document.body).fontFamily, s(b).color === s(m).color];
              PL.util.closeMenu(); return out; })()""")
            check(f"boxes: {size}: a long menu opened at the top stays under the header and scrolls, in the page's type and colour", m, [True] * 5)
        finally:
            await leave(page, f'boxes, {size}')
    await asyncio.gather(at(PHONE), at(SIDE), at({'width': 1100, 'height': 760, 'dark': True}))


# ---- fields -------------------------------------------------------------------------------------
async def sec_fields():
    page = await page_at({'width': 1280, 'height': 800})
    try:
        await page.ev("T.open('field.m', 'a = 1;\\n').then(() => PL.app.cd(T.dir)).then(() => 1)")
        # every field that the desktop has, a program's too
        await command(page, "q = magic(3); f = figure; uicontrol(f, 'Style', 'edit', 'String', 'x'); uicontrol(f, 'Style', 'edit', 'Max', 5, 'String', 'x', 'Position', [20 60 90 60]); "
                            "uitable(f, 'Data', {1, 'a'}, 'ColumnEditable', true, 'Position', [20 150 200 90]); g = uifigure; uieditfield(g); uitextarea(g, 'Position', [100 200 90 60]); uidropdown(g, 'Editable', 'on', 'Position', [100 300 90 22]); drawnow")
        await page.ev("PL.app.openVariable('q'); PL.app.findFiles(); PL.app.showDoc(T.doc('field.m')); T.ed('field.m').find(); PL.designer.open(null).then(() => { PL.designer.add('button'); PL.designer.app.comps[0].callback = 'Pushed'; PL.designer.inspect(); return T.wait(600); })")
        bare = await page.ev(r"""(() => { const all = [...document.querySelectorAll('.pl input, .pl textarea, .pl-ad input, .pl-ad textarea')].filter((x) => !/checkbox|radio|range|color|file|button/.test(x.type));
          return [all.length > 14, all.filter((x) => !['off', 'none'].includes(x.getAttribute('autocapitalize')) || x.getAttribute('autocorrect') !== 'off' || x.getAttribute('autocomplete') !== 'off').map((x) => `${x.tagName} ${x.className || x.getAttribute('aria-label') || x.type}`)]; })()""")
        check('fields: none lets a phone put a capital first, put words right or offer a contact', bare, [True, []])
        await page.ev('PL.designer.close(); 1')
        # (Safari offers the reader's own contact card wherever the word "name" stands by a field)
        said = {}
        for name, code in {'New folder': 'PL.app.newFolder()', 'Rename': "PL.app.folder.rename({ name: 'field.m' })", 'Save As': "PL.app.saveAs(T.doc('field.m'))", 'Open Variable': 'PL.app.openVariableAsk()', 'New variable': 'PL.app.newVariable()',
                           'Rename variable': "PL.app.renameVariable('q')", 'Save workspace': 'PL.app.saveWorkspace()', 'uiputfile': "PL.app.runCommand('[f, p] = uiputfile(\"*.m\");')"}.items():
            await page.ev(f'void {code}; 1')
            label = await until(page, r"""(() => { const d = document.querySelector('.pl-dialog'); if (!d) return null; const i = d.querySelector('input[type=text]');
              return [d.querySelector('.pl-dbody').textContent, i.getAttribute('aria-label') || '', i.name || '', i.id || '', i.placeholder || ''].join(' | '); })()""", 10) or 'no dialog'
            if label == 'no dialog' or 'name' in label.lower().replace('rename', ''):
                said[name] = label
            await page.ev("[...document.querySelectorAll('.pl-dialog button')].filter((b) => /^Cancel$/.test(b.textContent)).forEach((b) => b.click()); 1")
            await until(page, "!document.querySelector('.pl-dialog') && !PL.engine.busy", 15)
        check('fields: nor does the word that makes Safari offer one stand by a field of a dialog', said, {})
        # two spaces typed, which a phone makes a full stop of (in two steps), and a Mac when its settings say so (in one)
        dot = r"""(ta, data, inputType) => { ta.focus(); ta.value = 'a '; ta.setSelectionRange(1, 2); const e = new InputEvent('beforeinput', { data, inputType, bubbles: true, cancelable: true }); ta.dispatchEvent(e);
          const out = [e.defaultPrevented, ta.value, ta.selectionStart]; ta.value = ''; return out; }"""
        for where, ta in (('the Command Window', 'PL.app.cmd.ta'), ('the Editor', "T.ed('field.m').ta")):
            got = [await page.ev(f'({dot})({ta}, {json.dumps(data)}, {json.dumps(kind)})') for data, kind in (('. ', 'insertText'), ('.', 'insertReplacementText'), ('.', 'insertText'))]
            check(f'fields: two spaces typed in {where} stay two spaces, and a full stop typed over a marked one is typed', got, [[True, 'a  ', 3], [True, 'a ', 2], [False, 'a ', 1]])
        await page.ev("T.ed('field.m').value = 'a = 1;\\n'; 1")
        await command(page, 'close all')
    finally:
        await leave(page, 'fields')
    # the page's size kept at a field: said to Apple's phones and tablets alone
    page = await cdp.open_page(f'{cdp.BASE}/pylab.html', own=True)
    try:
        got = {}
        for name, agent, points in (('an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15', 5), ('an iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
                                    ('a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 0), ('an Android phone', 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36', 5)):
            await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"for (const [k, v] of [['userAgent', {json.dumps(agent)}], ['maxTouchPoints', {points}]]) Object.defineProperty(Navigator.prototype, k, {{ configurable: true, get: () => v }});"}, session=page.sid)
            await page.call('Page.navigate', {'url': f'{cdp.BASE}/pylab.html?{points}{len(agent)}'}, session=page.sid)
            await until(page, f"location.search === '?{points}{len(agent)}' && window.PL && PL.app && PL.app.cmd", 20)
            got[name] = 'maximum-scale=1' in (await page.ev("document.querySelector('meta[name=viewport]').content"))
        check("fields: a field tapped does not enlarge the page on Apple's phones and tablets; no other browser is told so", got, {'an iPhone': True, 'an iPad': True, 'a Mac': False, 'an Android phone': False})
    finally:
        await page.close()


# ---- bars ---------------------------------------------------------------------------------------
async def sec_bars():
    page = await page_at(TABLET)
    try:
        hand = Hand(page)
        await page.ev("T.bar = document.querySelector('.pl-dk-sash.is-row'); T.sides = () => [T.bar.previousElementSibling, T.bar.nextElementSibling].map((e) => Math.round(e.getBoundingClientRect().width)); 1")

        async def bar(beside=0):
            return await page.ev(f"(() => {{ const r = T.bar.getBoundingClientRect(); return [r.left + r.width / 2 + {beside}, r.top + r.height * 0.4]; }})()")
        a, b = await page.ev('T.sides()')
        await hand.drag(*await bar(), 60)
        c, d = await page.ev('T.sides()')
        check('bars: a finger moves a bar between two windows', (abs(c - a - 60) <= 3, abs(b - d - 60) <= 3), (True, True)) or print('   ', a, b, c, d)
        if await page.ev(COARSE):
            x, y = await bar(8)
            under = await page.ev(f'document.elementFromPoint({x}, {y}) === T.bar')     # (Chrome also looks for the bar round a finger; Safari does not)
            await hand.drag(x, y, 40)
            e, _ = await page.ev('T.sides()')
            check('bars: ... also when it was put down a little beside it', (under, abs(e - c - 40) <= 3), (True, True)) or print('   ', c, e)
        await page.ev('T.came.click = T.came.taken = 0; 1')
        await hand.drag(*await bar(), 14, 2)
        await asyncio.sleep(0.5)
        check('bars: a short drag is no press on what lies beside it', await page.ev('[T.came.click, T.came.taken]'), [0, 1])
        for _ in range(10):         # (two taps half a second apart at most, which a busy computer may not manage at once)
            await hand.tap(*await bar())
            c, d = await page.ev('T.sides()')
            if abs(c - d) <= 3:
                break
        check('bars: two taps make the sides equal', abs(c - d) <= 3, True) or print('   ', c, d)
        await page.ev('PL.app.resetLayout(); 1')
    finally:
        await leave(page, 'bars')


# ---- designer -----------------------------------------------------------------------------------
async def sec_designer():
    # which of its buttons is not what lies at its middle
    covered = "[...document.querySelectorAll('.pl-ad-bar button, .pl-ad-bar input')].filter((b) => { const r = b.getBoundingClientRect(); return [r.top + 2, r.bottom - 2].some((y) => document.elementFromPoint(r.left + r.width / 2, y) !== b); }).map((b) => b.textContent || b.className)"
    shut = "T.mid('.pl-ad-bar button', 'Close')"
    for where in ({'width': 1280, 'height': 800}, PHONE):
        page = await page_at(where)
        size = f'{where["width"]} x {where["height"]}'
        try:
            hand = Hand(page)
            await page.ev('PL.designer.open(null).then(() => T.frames())')
            box = await page.ev("(() => { const r = document.querySelector('.pl-ad').getBoundingClientRect(); return [r.top >= document.querySelector('body > header').getBoundingClientRect().bottom - 1, r.bottom <= document.querySelector('footer').getBoundingClientRect().top + 1]; })()")
            check(f"designer: {size}: it stands between the site's header and footer, none of its buttons covered", (box, await page.ev(covered)), ([True, True], []))
            if where is not PHONE:
                await page.click(*await page.ev(shut))
                check('designer: with nothing changed it is closed at once', await until(page, "!document.querySelector('.pl-ad')", 3), True)
                await page.ev("PL.designer.open(null).then(() => { PL.designer.app.name = 'KeptApp'; PL.designer.add('button'); return T.frames(); })")
                await page.click(*await page.ev(shut))
                asked = await until(page, "document.querySelector('.pl-dialog')?.textContent.includes('not saved')", 3)
                if asked:
                    await page.click(*await page.ev("T.mid('.pl-dialog button', 'Cancel')"))
                stayed = await page.ev("!!document.querySelector('.pl-ad') && PL.designer.app.comps.length")
                if not check('designer: it asks before what is not saved is lost, and stays when told to', (asked, stayed), (True, 1)):
                    continue
                await page.ev("PL.designer.path = `${T.dir}/KeptApp.m`; PL.designer.save().then(() => 1)")
                await page.click(*await page.ev(shut))
                if not check('designer: ... and does not ask once it is saved', await until(page, "!document.querySelector('.pl-ad') && !document.querySelector('.pl-dialog')", 3), True):
                    continue
                await page.ev("PL.designer.open(`${T.dir}/KeptApp.m`).then(() => { PL.designer.add('label'); return T.frames(); })")
                await page.click(*await page.ev(shut))
                await until(page, "!!document.querySelector('.pl-dialog')", 3)
                await page.click(*await page.ev("T.mid('.pl-dialog button', 'Close without saving')"))
                check('designer: ... and goes without saving when that is chosen', await until(page, "!document.querySelector('.pl-ad') && !document.querySelector('.pl-dialog')", 3), True)
                continue
            stage = await page.ev("(() => { const r = document.querySelector('.pl-ad-stage').getBoundingClientRect(), p = document.querySelector('.pl-ad-palette').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), p.bottom <= r.top + 1]; })()")
            check("designer: on a phone the app's window has the width, the parts in a row over it", (stage[0] > 340, stage[1] > 200, stage[2]), (True, True, True)) or print('   ', stage)
            await hand.tap(*await page.ev("T.mid('.pl-ad-palette button', 'Button')"))
            comp = "(() => { const c = PL.designer.app.comps[0]; return c && [c.x, c.y, c.w, c.h]; })()"
            x0, y0, w, h = await until(page, comp, 3)
            at = await page.ev("T.mid('.pl-ad-comp')")
            await hand.drag(*at, 60, -40)
            x1, y1, *_ = await page.ev(comp)
            check('designer: a tap puts a part in the window, and a finger drags it', (x1 - x0, y1 - y0, w, h), (60, 40, 100, 22))
            at = await page.ev("T.mid('.pl-ad-comp')")
            await hand.down(at)
            await hand.move((at[0] + 20, at[1]))
            await hand.called_off()
            was = await page.ev(comp)
            await hand.down((at[0] + 60, at[1] - 60))      # (another press, elsewhere: the part does not follow)
            await hand.move((at[0] + 90, at[1] - 90))
            await hand.up()
            check('designer: a drag that the browser calls off is over', await page.ev(comp), was)
        finally:
            await page.ev('PL.designer.close(); 1')
            await leave(page, f'designer, {size}')


# ---- tabs ---------------------------------------------------------------------------------------
async def sec_tabs():
    page = await page_at({'width': 820, 'height': 900})
    try:
        got = await page.ev(r"""[...document.querySelectorAll('.pl-dk-group')].map((g) => { const s = g.querySelector('.pl-dk-tabs').getBoundingClientRect(), a = g.querySelector('.pl-edtab.is-active'), t = a.querySelector('.t'), x = a.querySelector('.x').getBoundingClientRect();
          return [t.textContent, t.scrollWidth > t.clientWidth + 1, t.getBoundingClientRect().left >= s.left && x.right <= s.right + 1 && x.width > 8]; })""")
        check('tabs: a title too long for its row is cut at its end, and the x stays', ([n for n, cut, _ in got if cut], all(ok for *_, ok in got)), (['Current Folder'], True)) or print('   ', got)
    finally:
        await leave(page, 'tabs')
    page = await page_at(PHONE)
    try:
        bare = await page.ev("Object.keys(PL.app.strips).flatMap((k) => { PL.app.showStrip(k); return [...PL.app.stripEl.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.innerText.trim()).map((b) => b.getAttribute('aria-label')); })")
        await page.ev("T.open('run.m', 'a = 1;\\n')")
        at = "(() => { const r = [...PL.app.stripEl.querySelectorAll('button')].find((b) => b.textContent.trim() === '%s'), s = r.querySelector('span').getBoundingClientRect(); return s.width > 10 && s.left >= 0 && s.right <= innerWidth; })()"
        check("tabs: on a phone every button of the toolstrip has its name, and Save and Run are in sight", (bare, await until(page, "PL.app.stripKey === 'editor'", 5), await page.ev(at % 'Save'), await page.ev(at % 'Run')), ([], True, True, True))
    finally:
        await leave(page, 'tabs, on a phone')


SECTIONS = {'hold': sec_hold, 'figure': sec_figure, 'phone': sec_phone, 'side': sec_side, 'keys': sec_keys, 'boxes': sec_boxes, 'fields': sec_fields, 'bars': sec_bars, 'designer': sec_designer, 'tabs': sec_tabs}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))
