#!/usr/bin/env python3
"""smui.html in a real browser: the size of Graph Maker's graph.

Graph Maker keeps its graph's size itself, and the graph stands between its
zones, in a column that is as wide as the graph. The room for it was once read
off that column: a graph could then be made narrower and never wider, by its
corner, by Graph Size… or by a wider window. Here, with a mouse and keys as a
person has them:

- the corner dragged wider, past the room that there is, narrower and wider
  again: the graph is as wide as the outline that followed the pointer, its
  zones stand beside it, and where the window is too narrow for them they
  scroll sideways with it, and the page does not;
- dragged taller only: its width goes on following the window;
- Undo, and a double-click on the corner;
- the arrow keys on the corner, pressed faster than a graph is drawn;
- Graph Size…, in the red triangle's menu;
- the window made narrower and wider, with no width given and with one;
- a graph made while another tab is in front; one opened again with its report;
  and Start Over, which keeps the size;
- without the control panel, on a phone, and in the saved document, whose page
  it must not stick out of.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-graphsize.py
"""
import asyncio
import json
import sys

from cdp import BASE, Checks, open_page, wait_engine

check = Checks()

PAGE = r'''
(() => {
  const rect = (e) => e.getBoundingClientRect(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, what, ms = 20000) => { const t0 = performance.now(); for (;;) { const v = f(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`not within ${ms / 1000} s: ${what}`); await sleep(25); } };
  window.until = until;
  Object.defineProperty(window, '_gm', { configurable: true, get: () => SM.platforms.get('graphmaker').builder(window._rep) });

  /* The graph as it stands: its size (the state's, the graph's own, what is drawn), its corner's place, and what lies around it.
     beside: from its right side to the zones at its right. over: zones that lie over it. fits: nothing scrolls sideways.
     whole: what stands furthest right can be brought into view and pressed. page: how far the page is wider than its window. */
  window.at = () => {
    const p = _gm.plot(), b = p.box, g = rect(b.querySelector(':scope > .sm-plot-grip')), r = rect(b), frame = b.closest('.sm-gm-frame');
    const zones = [...frame.querySelectorAll('.sm-gm-zone')].filter((z) => z.offsetWidth), side = zones.filter((z) => z.closest('.sm-gm-side'));
    const over = zones.filter((z) => { const q = rect(z); return Math.min(q.right, r.right) - Math.max(q.left, r.left) > 0.5 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 0.5; }).length;
    const round = [], scrolls = []; for (let e = b.parentElement; e; e = e.parentElement) { round.push([e, e.scrollLeft, e.scrollTop]); if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth) scrolls.push(e.className.split(' ')[0] || e.tagName); }
    const last = [b, ...zones].sort((x, y) => rect(y).right - rect(x).right)[0];
    last.scrollIntoView({ block: 'nearest', inline: 'end' });
    const q = rect(last), y = Math.max(q.top, 0) + 12, whole = q.right <= innerWidth && last.contains(document.elementFromPoint(q.right - 4, y));
    for (const [e, x, t] of round) { e.scrollLeft = x; e.scrollTop = t; }
    return { size: _gm.state().size || null, w: p.width, h: p.height, box: [Math.round(r.width), Math.round(r.height)], drawn: [b._fullLayout.width, b._fullLayout.height], grip: [Math.round(r.right - g.right), Math.round(r.bottom - g.bottom)],
      beside: side.length ? Math.round(rect(side[0]).left - r.right) : null, over, scrolls, whole, page: document.documentElement.scrollWidth - innerWidth };
  };
  /* ... when it has come to rest: nothing is being drawn, and two looks a tenth of a second apart are the same. */
  window.rest = async () => {
    for (let i = 0, was = ''; i < 150; i++) {
      await _gm.idle();
      await until(() => _gm.plot() && _gm.plot().drawn && _gm.plot().box.isConnected && !document.querySelector('.sm-gm .is-pending'), 'the graph is drawn');
      const now = JSON.stringify(at());
      if (now === was) return JSON.parse(now);
      was = now;
      await sleep(100);
    }
    throw new Error('the graph does not come to rest');
  };
  /* The outline that follows the pointer: its size, how far its corner is from the graph's, and the boxes that cut it off. */
  window.outline = async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const e = document.querySelector('.sm-plot-ghost'); if (!e) return null;
    const r = rect(e), b = rect(_gm.plot().box), cut = [];
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a), q = rect(a); if ((s.overflowX !== 'visible' && r.right > q.right + 1) || (s.overflowY !== 'visible' && r.bottom > q.bottom + 1)) cut.push(a.className.split(' ')[0]); }
    return { size: [Math.round(r.width), Math.round(r.height)], off: [Math.round(r.left - b.left), Math.round(r.top - b.top)], cut };
  };
  /* Graph Maker with weight by height, points alone; spec: a report's, to open it again; behind: with another tab in front from the first. */
  window.make = async ({ spec = null, behind = false } = {}) => {
    const t = SM.app.tables[0]; if (window._rep && SM.app.reports.includes(_rep)) SM.app.closeReport(_rep);
    const rep = window._rep = SM.app.openReport(SM.platforms.get('graphmaker'), spec || { roles: {}, options: {} }, t), done = new Promise((r) => rep.on('done', r));
    SM.app.showTab(SM.app.tabOf(behind ? t : rep)); await done; await _gm.idle();
    if (!spec) await _gm.update((S) => { S.auto = false; S.elements = []; S.zones.x = [{ id: t.col('height (cm)').id, name: 'height (cm)' }]; S.zones.y = [{ id: t.col('weight (kg)').id, name: 'weight (kg)' }]; });
    if (!spec) await _gm.elements(['points']);
    return true;
  };
  window.size = async (s) => { await _gm.update((S) => { S.size = s; }); return rest(); };
})();
'''


class Graph:
    """Graph Maker's graph, and a hand on its corner."""

    def __init__(self, page):
        self.page = page

    async def make(self, **how):
        r = await self.page.ev(f'make({json.dumps(how)})')
        return await self.rest() if r is True and not how.get('behind') else r

    async def rest(self):
        return await self.page.ev('rest()')

    async def size(self, s):
        return await self.page.ev(f'size({json.dumps(s)})')

    async def window(self, w, h=1100, mobile=False):
        await self.page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': mobile}, session=self.page.sid)
        await asyncio.sleep(0.3)      # (the page looks at its new size a tenth of a second later)
        return await self.rest()

    async def _mouse(self, kind, x, y, held=0, n=1):
        await self.page.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left' if kind != 'mouseMoved' or held else 'none', 'buttons': held, 'clickCount': 0 if kind == 'mouseMoved' else n}, session=self.page.sid)

    async def corner(self):
        """Where the corner is, scrolled to if need be."""
        return await self.page.ev("""(() => { const e = _gm.plot().box.querySelector(':scope > .sm-plot-grip'); e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()""")

    async def drag(self, dx, dy):
        """The corner, brought into view, dragged so far: the outline just before it is let go, and the graph that comes of it."""
        x, y = await self.corner()
        await self._mouse('mouseMoved', x, y)
        await self._mouse('mousePressed', x, y, 1)
        for k in range(1, 7):
            await self._mouse('mouseMoved', x + dx * k / 6, y + dy * k / 6, 1)
        out = await self.page.ev('outline()')
        await self._mouse('mouseReleased', x + dx, y + dy)
        return out, await self.rest()

    async def twice(self):
        x, y = await self.corner()
        await self._mouse('mouseMoved', x, y)
        for n in (1, 2):
            await self._mouse('mousePressed', x, y, 1, n)
            await self._mouse('mouseReleased', x, y, 0, n)
        return await self.rest()


def stands(a):
    """What must hold of every graph: drawn as large as its box, no zone over it, all of it to be had, and the page no wider than its window."""
    return {'drawn': a['drawn'] == a['box'] == [a['w'], a['h']] and a['grip'] == [0, 0], 'over': a['over'], 'whole': a['whole'], 'page': a['page']}


WELL = {'drawn': True, 'over': 0, 'whole': True, 'page': 0}


async def corner(page, g):
    a = await g.make()
    check('a graph fits its window, its zones beside it', (a['size'], a['scrolls'], stands(a)), (None, [], WELL))
    out, b = await g.drag(150, 120)
    want = [a['w'] + 150, a['h'] + 120]
    check('its corner dragged wider: an outline of the new size follows the pointer, and nothing cuts it off', out, {'size': want, 'off': [0, 0], 'cut': []})
    check('... and the graph is as wide and as high as that', ([b['w'], b['h']], b['size']), (want, {'w': want[0], 'h': want[1]}))
    check('... its zones as far beside it as before', (b['beside'], stands(b)), (a['beside'], WELL))
    check('... which scroll sideways with it where the window is too narrow', b['scrolls'], ['sm-gm-frame'])
    await page.ev("document.querySelector('.sm-gm-frame').scrollLeft = 1e6")
    out, c = await g.drag(60, 0)
    check('wider again, from where it is scrolled to', (out, c['w'], c['h'], stands(c)), ({'size': [want[0] + 60, want[1]], 'off': [0, 0], 'cut': []}, want[0] + 60, want[1], WELL))
    out, d = await g.drag(-400, -60)
    check('narrower', (out['size'], [d['w'], d['h']], d['scrolls'], stands(d)), ([want[0] - 340, want[1] - 60], [want[0] - 340, want[1] - 60], [], WELL))
    out, e = await g.drag(90, 0)
    check('... and wider after that', ([e['w'], e['h']], e['beside'], stands(e)), ([d['w'] + 90, d['h']], a['beside'], WELL))
    undone = []
    for _ in range(4):
        await page.ev('_gm.undo()')
        undone.append((await g.rest())['w'])
    check('Undo takes the sizes back, one after the other', undone, [d['w'], c['w'], b['w'], a['w']])
    _, b = await g.drag(200, 0)
    c = await g.twice()
    check('a double-click on the corner fits it to the window again', (b['w'], c['w'], c['h'], c['size']), (a['w'] + 200, a['w'], a['h'], None))
    # in a wide window there is room for more than a graph takes by itself
    a = await g.window(2000)
    _, b = await g.drag(200, 0)
    check('in a wide window it gets wider with no need to scroll', (b['w'] - a['w'], b['beside'], b['scrolls'], stands(b)), (200, a['beside'], [], WELL))
    await g.window(1500)


async def taller(page, g):
    a = await g.make()
    _, b = await g.drag(2, 80)
    check('dragged taller, by a hand that is two pixels off: its width is not given', (b['size'], b['w'], b['h']), ({'w': None, 'h': a['h'] + 80}, a['w'], a['h'] + 80))
    c = await g.window(1150)
    d = await g.window(1500)
    check('... and goes on following the window', (c['w'] < a['w'] - 100, c['h'], c['scrolls'], d['w'], d['h']), (True, b['h'], [], a['w'], b['h']))
    b = await g.size({'w': 1000, 'h': 400})
    _, c = await g.drag(0, 50)
    check('a width that was given stays, to the pixel', c['size'], {'w': 1000, 'h': 450})


async def keys(page, g):
    a = await g.make()
    FOCUS = "document.activeElement === _gm.plot().box.querySelector(':scope > .sm-plot-grip')"
    await page.ev("_gm.plot().box.querySelector(':scope > .sm-plot-grip').focus()")
    for k in ('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft'):
        await page.key(k)
    b = await g.rest()
    check('the corner\'s arrow keys, pressed one after the other: each goes on from the last', (b['w'] - a['w'], b['h'] - a['h']), (20, 20))
    check('... and the corner of the graph that was drawn anew has the keyboard', await page.ev(FOCUS), True)
    for _ in range(2):
        await page.key('ArrowRight')
        await g.rest()
    b = await g.rest()
    check('... so that they go on', (b['w'] - a['w'], await page.ev(FOCUS)), (40, True))
    for _ in range(12):
        await page.key('ArrowRight', modifiers=8)
    b = await g.rest()
    seen = await page.ev("(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()")
    check('with shift by 50 each, past the window\'s edge: the corner stays in view', (b['w'] - a['w'], b['scrolls'], seen, stands(b)), (640, ['sm-gm-frame'], True, WELL))


async def dialog(page, g):
    await g.make()
    a = await g.window(1500, 1400)      # (high enough that no scroll bar comes, which takes 15 pixels of the width)

    async def ask(w, h):
        """Graph Size… of the red triangle's menu, its two fields filled in, and OK: what the fields had, and the graph."""
        was = await page.ev("""((v) => (async () => {
          _rep.body.querySelector('.sm-ob.level-0 > .sm-ob-head .sm-ob-menu').click();
          (await until(() => [...document.querySelectorAll('.sm-menu button')].find((b) => b.textContent === 'Graph Size…'), 'the menu has Graph Size…')).click();
          const d = await until(() => document.querySelector('.sm-dialog'), 'its dialog is open'), f = [...d.querySelectorAll('.sm-form input')], was = f.map((e) => e.value);
          f.forEach((e, i) => { e.value = v[i]; e.dispatchEvent(new Event('input', { bubbles: true })); });
          d.querySelector('.sm-dialog-foot .primary').click(); await until(() => !document.querySelector('.sm-dialog'), 'the dialog is shut'); return was; })())(%s)""" % json.dumps([w, h]))
        return was, await g.rest()

    was, b = await ask('1000', '500')
    check('Graph Size… 1000 by 500, in a window with less room', (was, [b['w'], b['h']], b['beside'], b['scrolls'], stands(b)), (['', ''], [1000, 500], a['beside'], ['sm-gm-frame'], WELL))
    _, c = await g.drag(-300, 20)
    was, b = await ask('1200', '')
    check('... shows what the corner gave it; 1200 and no height: about two thirds of it', (was, [b['w'], b['h']], stands(b)), (['700', '520'], [1200, 768], WELL))
    was, b = await ask('', '')
    check('... and empty fits it to the window', ([b['w'], b['h']], b['size'], b['scrolls']), ([a['w'], a['h']], None, []))
    wide = [(await g.size({'w': w, 'h': 300}))['w'] for w in (100, 5000)]
    check('between 240 and 2400 pixels', wide, [240, 2400])
    await g.window(1500)


async def windows(page, g):
    fits = {}
    for w in (1150, 2000, 1500):       # (graphs made in windows of those sizes)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': 1100, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        fits[w] = (await g.make())['w']
    check('a wider window gives a graph more', (fits[1150] < fits[1500] < fits[2000], fits[2000]), (True, 900))
    seen = [(w, await g.window(w)) for w in (1150, 1500, 2000, 1150, 2000, 1500)]
    # (one that gets narrower takes all the room there is, which is 43 pixels more than a new one takes)
    check('a graph follows its window, narrower and wider, as one that is made there', [(w, a['w']) for w, a in seen if not fits[w] <= a['w'] <= min(900, fits[w] + 50)], [])
    check('... and nothing has to be scrolled', [(a['scrolls'], stands(a)) for _, a in seen], [([], WELL)] * len(seen))
    await g.size({'w': 700, 'h': 400})
    seen = [await g.window(w) for w in (1150, 2000, 1500)]
    check('a width that it was given stays what it is', [(a['w'], a['h'], a['scrolls'], stands(a)) for a in seen], [(700, 400, ['sm-gm-frame'], WELL), (700, 400, [], WELL), (700, 400, [], WELL)])


async def behind(page, g):
    a = await g.make()
    spec = await page.ev('JSON.parse(JSON.stringify(_rep.spec))')
    for what, size, want in (('made behind another tab, a graph fits its window once it is shown', None, [a['w'], a['h']]), ('opened again with its report, one of 1100 by 450 is that', {'w': 1100, 'h': 450}, [1100, 450])):
        spec['options']['gm']['size'] = size
        await g.make(spec=spec, behind=True)
        hidden = await page.ev('_gm.plot() ? _gm.plot().box.offsetWidth : 0')
        await page.ev('SM.app.showTab(SM.app.tabOf(_rep))')
        await asyncio.sleep(0.3)
        b = await g.rest()
        check(what, (hidden, [b['w'], b['h']], stands(b)), (0, want, WELL))


async def over(page, g):
    await g.make()
    a = await g.size({'w': 1400, 'h': 500})
    EMPTY = '''(async () => { await _gm.idle(); const f = document.querySelector('.sm-gm-frame'), e = await until(() => f.querySelector('.sm-gm-empty'), 'it is empty'), side = f.querySelector('.sm-gm-side');
      return { size: _gm.state().size, fits: f.scrollWidth <= f.clientWidth, beside: Math.round(side.getBoundingClientRect().left - e.getBoundingClientRect().right) }; })()'''
    await page.ev("[...document.querySelectorAll('.sm-gm-bar button')].find((b) => /Start Over/.test(b.textContent)).click()")
    b = await page.ev(EMPTY)
    check('Start Over keeps the size; with nothing to draw, what stands there fits the window', b, {'size': {'w': 1400, 'h': 500}, 'fits': True, 'beside': a['beside']})
    await page.ev("_gm.add('x', 'height (cm)')")
    c = await g.rest()
    check('... and the next graph is of that size', ([c['w'], c['h']], stands(c)), ([1400, 500], WELL))


async def places(page, g):
    a = await g.make()
    await page.ev('_gm.update((S) => { S.done = true; })')
    b = await g.rest()
    check('without the control panel it takes the room of the zones too', (a['w'] < 800, b['w'], b['beside'], b['scrolls'], stands(b)), (True, 900, None, [], WELL))
    out, c = await g.drag(120, 30)
    d = await g.size({'w': 1800, 'h': 400})
    check('... its corner works there, and one that is too wide scrolls', (out['size'], [c['w'], c['h']], stands(c), d['w'], d['scrolls'], stands(d)), ([1020, b['h'] + 30], [1020, b['h'] + 30], WELL, 1800, ['sm-gm-frame'], WELL))
    await page.ev('_gm.update((S) => { S.done = false; S.size = null; })')
    b = await g.window(390, 844, True)
    check('on a phone it fits the screen', (240 <= b['w'] <= 390, b['scrolls'], stands(b)), (True, [], WELL))
    c = await g.size({'w': 700, 'h': 400})
    check('... and one of 700 pixels is that wide, and scrolls there', (c['w'], len(c['scrolls']), c['page'], c['over']), (700, 1, 0, 0))
    await g.size(None)
    b = await g.window(1500)
    check('... back in the window it is as it was', (b['w'], b['h']), (a['w'], a['h']))


async def document(page, g):
    """The saved document, which Print prints too, in a frame as wide as a sheet of paper."""
    async def saved(wide):
        return await page.ev("""(async (wide) => {
          const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:${wide}px;height:900px;border:0`;
          const html = await _rep.documentHtml(); document.body.append(f); await new Promise((r) => { f.addEventListener('load', r, { once: true }); f.srcdoc = html; });
          const d = f.contentDocument, im = d.images[0]; await im.decode().catch(() => 0); const r = im.getBoundingClientRect(), b = im.parentElement.getBoundingClientRect();
          const out = { w: Math.round(r.width), h: Math.round(r.height), box: [Math.round(b.width), Math.round(b.height)], out: d.documentElement.scrollWidth - wide, right: Math.round(r.right), row: !!im.closest('.sm-ob-row') }; f.remove(); return out; })(%d)""" % wide)

    def fits(a, w, h, wide):
        """Made smaller, in its proportions, its box with it, and no wider than the page."""
        return (wide * 0.8 < a['w'] <= wide and a['right'] <= wide and a['out'] <= 0, abs(a['h'] - a['w'] * h / w) <= 1, a['box'] == [a['w'], a['h']])

    await g.make()
    await g.size({'w': 500, 'h': 300})
    a = await saved(680)
    check('in the saved document a graph that fits the paper keeps its size', (a['w'], a['h'], a['box'], a['out']), (500, 300, [500, 300], 0))
    await g.size({'w': 1400, 'h': 500})
    check('... and one of 1400 by 500 is made as small as the paper needs, in its proportions', fits(await saved(680), 1400, 500, 680), (True, True, True))
    await page.ev("""(async () => { const t = SM.app.tables[0]; SM.app.closeReport(_rep);
      const rep = window._rep = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [t.col('height (cm)').id] }, options: {} }, t); await new Promise((r) => rep.on('done', r));
      SM.app.showTab(SM.app.tabOf(rep)); await until(() => rep.plots.length && rep.plots[0].drawn, 'Distribution has drawn its histogram'); rep.plots[0].setSize(600, 300); })()""")
    a = await saved(480)
    check('... as is another report\'s, which stands in a row with its table', (a['row'], fits(a, 600, 300, 480)), (True, (True, True, True)))


PARTS = {f.__name__: f for f in (corner, taller, keys, dialog, windows, behind, over, places, document)}


async def main():
    parts = sys.argv[1:] or list(PARTS)
    page = await open_page(f'{BASE}/smui.html?example=students', width=1500, height=1100)
    check('engine ready', await wait_engine(page), 'ready')
    await page.ev(PAGE)
    g = Graph(page)
    for name in parts:
        try:
            await PARTS[name](page, g)
        except Exception as e:      # (a part that breaks off is a check that failed, and the next begins anew)
            check(f'{name}: to its end', repr(e)[:600], 'done')
    check('no script errors', page.errors, [])
    await page.close()


asyncio.run(main())
sys.exit(check.done())
