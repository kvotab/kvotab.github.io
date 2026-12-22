#!/usr/bin/env python3
"""Help, the chart's menu, the bars that are dragged, and a narrow window.

    Help          the ? at the files bar's right end opens the page's own
                  help, the text it starts with, in a panel at the window's
                  right side, under the bar and over the page, which stays
                  as it is and works; Escape, the × and the ? close it
    the chart     a right-click on it opens a menu: the chart copied or saved
                  as a PNG or SVG picture, its data as CSV or Excel, and for
                  a time chart the Python that draws it (rb-export.js). The
                  page's help has said so all along, and nothing did it
    the bars      the one between the tree and the panel beside it and the
                  one under the chart are dragged by mouse or finger, moved by
                  the arrow keys, put back by a double-click or Enter, and
                  what they are set to is kept for the next visit
                  (rb-resize.js)
    narrow        under 720px the tree is above the panel, not beside it,
                  and the bar between them sets its height

Presses, drags and keys are real ones, sent with CDP's Input domain. What the
page saves or copies goes to stand-ins: no file is written, and nothing is
read from or written to the real clipboard.

Uses the committed fixture sample-a.h5. Start the server and the browser as
in README.md, then

    python3 rb/tests/test-layout.py

A part named after it runs alone: help, chart, bars, narrow.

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


CL36 = '/biosphere/vault_A/mire/total/Cl-36'

STANDINS = r"""(() => {
  window.__saved = [];
  // (a PNG's width and height in dots, read from the start of the file)
  const dots = (url) => {
    try {
      if (typeof url !== 'string' || !url.startsWith('data:image/png;base64,')) return null;
      const b = atob(url.slice(22, 22 + 44)), n = (i) => ((b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3)) >>> 0;
      return [n(16), n(20)];
    } catch (e) { return null; }
  };
  window.saveFileAs = (what, name) => { window.__saved.push({ name, dots: dots(what), kind: typeof what === 'string' ? what.slice(0, 22) : (what && what.type) || 'blob' }); };
  window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: async (t) => { window.__copied.push(String(t)); },
    write: async (items) => { for (const it of items) window.__copied.push(it.types.join(',')); } } });
  window.__excel = 0;
  window.downloadChartDataAsExcel = async () => { window.__excel++; };
  return true;
})()"""

HELP = r"""(() => {
  const p = document.getElementById('rbHelpPanel'), b = document.getElementById('rbHelp');
  if (!p) return { made: false, shown: false, expanded: b ? b.getAttribute('aria-expanded') : null, role: null, name: null, heading: null,
    sections: [], underBar: -1, toFooter: -1, atRight: -1, width: 0, scroll: -1, focus: document.activeElement === b ? 'button' : null };
  const r = p.getBoundingClientRect(), bar = document.getElementById('rbBar').getBoundingClientRect();
  const foot = document.querySelector('body > footer'), f = foot && getComputedStyle(foot).display !== 'none' ? foot.getBoundingClientRect().top : innerHeight;
  return { made: true, shown: !p.hidden && r.width > 0, expanded: b.getAttribute('aria-expanded'), role: p.getAttribute('role'),
    name: p.getAttribute('aria-label'), heading: p.querySelector('.rb-help-head h3').textContent,
    sections: [...p.querySelectorAll('.welcome-section h4')].map(h => h.textContent),
    underBar: Math.round(r.top - bar.bottom), toFooter: Math.round(f - r.bottom), atRight: Math.round(innerWidth - r.right), width: Math.round(r.width),
    scroll: p.querySelector('.rb-help-body').scrollTop,
    focus: document.activeElement === p.querySelector('.rb-help-close') ? 'close' : document.activeElement === b ? 'button' : (document.activeElement.id || document.activeElement.tagName) };
})()"""

MENU = r"""(() => {
  const m = document.querySelector('.rb-tree-menu');
  if (!m) return null;
  const r = m.getBoundingClientRect();
  return { head: m.querySelector('.rb-tree-menu-head').textContent,
    items: [...m.querySelectorAll('button.rb-tree-menu-item')].map(b => b.textContent), seps: m.querySelectorAll('.rb-tree-menu-sep').length,
    inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    focus: document.activeElement && m.contains(document.activeElement) ? document.activeElement.textContent : null };
})()"""

CHART_MENU = ['Copy the chart', 'Save as PNG', 'Save as SVG', 'Download the data as CSV', 'Download the data and the chart as Excel']

GEOM = r"""(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  const c = document.querySelector('.container'), h = document.getElementById('resizeHandle'), ch = document.getElementById('chartResizeHandle');
  const aria = (e) => ['role', 'aria-orientation', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax'].map(a => e.getAttribute(a));
  return { tree: r('#leftPanel'), handle: r('#resizeHandle'), panel: r('.container > .panel:last-child'), chart: r('#plotlyChart'), box: r('.container'),
    width: c.style.getPropertyValue('--rb-tree-width'), height: c.style.getPropertyValue('--rb-tree-height'),
    kept: [localStorage.getItem('rb.treeWidth'), localStorage.getItem('rb.treeHeight'), localStorage.getItem('rb.chartHeight')],
    aria: aria(h), chartAria: aria(ch), tab: [h.tabIndex, ch.tabIndex],
    overflow: document.documentElement.scrollWidth - innerWidth, direction: getComputedStyle(c).flexDirection,
    searchFont: getComputedStyle(document.getElementById('treeSearch')).fontSize };
})()"""

KEYS = {'ArrowUp': 38, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'Enter': 13, 'Escape': 27, 'Tab': 9}


async def key(page, name, modifiers=0, pause=0.3):
    params = {'key': name, 'code': name, 'modifiers': modifiers}
    if name in KEYS:
        params['windowsVirtualKeyCode'] = KEYS[name]
    if name == 'Enter':
        params['text'] = '\r'
    await page.send('Input.dispatchKeyEvent', dict(params, type='keyDown'))
    params.pop('text', None)
    await page.send('Input.dispatchKeyEvent', dict(params, type='keyUp'))
    await asyncio.sleep(pause)


async def mouse(page, kind, x, y, button='none', buttons=0, clicks=0):
    await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'buttons': buttons, 'clickCount': clicks})


async def press(page, x, y, button='left', clicks=1):
    await mouse(page, 'mouseMoved', x, y)
    await mouse(page, 'mousePressed', x, y, button, 1 if button == 'left' else 2, clicks)
    await mouse(page, 'mouseReleased', x, y, button, 0, clicks)
    await asyncio.sleep(0.4)


async def press_on(page, selector, button='left'):
    """A press on the middle of an element; False, and a line saying so, where it is not on the page."""
    at = await centre(page, selector)
    if not at:
        print(f'      (nothing to press at {selector})')
        return False
    await press(page, at[0], at[1], button=button)
    return True


async def menu_open(page, secs=8.0):
    """The menu, once it is there: on a machine at work a right-click's menu can come some tenths of a second
    after the click, and what is done before that is done to no menu."""
    waited = 0.0
    while True:
        m = await page.ev(MENU)
        if m or waited >= secs:
            return m
        await asyncio.sleep(0.2)
        waited += 0.2


async def until(page, expr, secs=30.0):
    """Whether an expression comes true within the time: asked until it does."""
    waited = 0.0
    while True:
        if await page.ev(expr):
            return True
        if waited >= secs:
            return False
        await asyncio.sleep(0.2)
        waited += 0.2


async def centre(page, selector):
    return await page.ev("""((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect();
      return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })(%s)""" % json.dumps(selector))


async def drag(page, start, end, steps=4):
    await mouse(page, 'mouseMoved', start[0], start[1])
    await mouse(page, 'mousePressed', start[0], start[1], 'left', 1, 1)
    for i in range(1, steps + 1):
        await mouse(page, 'mouseMoved', start[0] + (end[0] - start[0]) * i / steps, start[1] + (end[1] - start[1]) * i / steps, 'left', 1)
        await asyncio.sleep(0.04)
    await mouse(page, 'mouseReleased', end[0], end[1], 'left', 0, 1)
    await asyncio.sleep(0.5)


async def touch_drag(page, start, end, steps=4):
    point = lambda x, y: [{'x': x, 'y': y, 'id': 1}]
    await page.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': point(*start)})
    for i in range(1, steps + 1):
        await page.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': point(
            start[0] + (end[0] - start[0]) * i / steps, start[1] + (end[1] - start[1]) * i / steps)})
        await asyncio.sleep(0.04)
    await page.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    await asyncio.sleep(0.5)


async def new_page(bws, width=1400, height=1000, mobile=False, files=True, forget=True):
    tid, page = await open_page(bws, settle=7)
    if forget:
        await page.ev("['rb.treeWidth', 'rb.treeHeight', 'rb.chartHeight'].forEach(k => localStorage.removeItem(k))")
    if (width, height, mobile) != (1400, 1000, False) or forget:
        await page.send('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await page.send('Page.reload')
        await asyncio.sleep(6)
    await page.ev(STANDINS)
    if files:
        await load_samples(page, ['sample-a.h5'])
        await asyncio.sleep(1.5)
    return tid, page


async def go(page, path):
    """Select an item as a click on its row does, and wait until the panel is of it and its chart drawn."""
    return await page.ev("""(async (path) => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      if (!(await goToTreeItem(path, 'sample-a.h5'))) return false;
      for (let i = 0; i < 150; i++) {
        await wait(100);
        const said = (document.querySelector('#info .rb-path-section .info-content') || {}).textContent;
        if (said === path && !document.querySelector('#info > .loading') && (document.getElementById('plotlyChart').data || []).length) break;
      }
      await wait(1200);
      return true;
    })(%s)""" % json.dumps(path), timeout=60)


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def the_help(bws):
    print('\nHelp')
    tid, page = await new_page(bws)
    try:
        b = await page.ev("""(() => { const b = document.getElementById('rbHelp'), bar = document.querySelector('.rb-bar-end');
          return [b.parentElement === bar, b.getAttribute('aria-label'), b.getAttribute('aria-expanded'), b.textContent.trim(), !!b.title]; })()""")
        check('the ? is at the files bar\'s right end, named Help', b, [True, 'Help', 'false', '?', True])
        await go(page, CL36)
        check('with a dataset selected the page\'s opening text is not on it',
              await page.ev("!!document.querySelector('#info .welcome-panel')"), False)
        await press_on(page, '#rbHelp')
        h = await page.ev(HELP)
        check('the ? opens the help beside the page', [h['made'], h.get('shown'), h['expanded']], [True, True, 'true'])
        check('  a dialog named Help', [h['role'], h['name'], h['heading']], ['dialog', 'Help', 'Help'])
        check('  with the page\'s own text, the keys among it', h['sections'], ['Getting Started', 'Tips', 'Keyboard', 'Chart Controls'])
        check('  which is the text the page opens with', await page.ev(
            "document.querySelector('#rbHelpPanel .rb-help-body').innerHTML === INFO_PANEL_DEFAULT_MESSAGE"), True)
        check('  under the files bar, down to the footer, at the window\'s right edge', [h['underBar'] >= 0, h['toFooter'], h['atRight'], h['width']], [True, 0, 0, 480])
        check('  the keyboard is on its ×', h['focus'], 'close')
        check('the page under it is as it was', await page.ev("[selectedDatasetPath, (document.getElementById('plotlyChart').data || []).length > 0]"), [CL36, True])
        row = await page.ev("""(() => { const r = findTreeItem('/time').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; })()""")
        await press(page, *row)
        await asyncio.sleep(2)
        check('  and works: a row clicked is selected, the help still open', [await page.ev('selectedDatasetPath'), (await page.ev(HELP))['shown']], ['/time', True])
        await page.ev("document.querySelector('#rbHelpPanel .rb-help-close').focus()")
        await key(page, 'Escape')
        h = await page.ev(HELP)
        check('Escape closes it, and the keyboard is back on the ?', [h['shown'], h['expanded'], h['focus']], [False, 'false', 'button'])
        await key(page, 'Enter')
        check('Enter on the ? opens it again', (await page.ev(HELP))['shown'], True)
        await page.ev("document.getElementById('rbHelp').focus()")
        await key(page, 'Escape')
        h = await page.ev(HELP)
        check('Escape with the keyboard on the ? closes it too', [h['shown'], h['focus']], [False, 'button'])
        await key(page, 'Enter')
        await press_on(page, '#rbHelpPanel .rb-help-close')
        check('the × closes it', (await page.ev(HELP))['shown'], False)
        await press_on(page, '#rbHelp')
        scrolled = await page.ev("(() => { const b = document.querySelector('#rbHelpPanel .rb-help-body'); if (!b) return -1; b.scrollTop = 300; return b.scrollTop; })()")
        await press_on(page, '#rbHelp')
        check('the ? opens it and closes it', (await page.ev(HELP))['shown'], False)
        await press_on(page, '#rbHelp')
        check('opened again it is at its start, and not where it was left', [scrolled, (await page.ev(HELP))['scroll']], [300, 0])
        await page.ev('setFullWindow(true)')
        await asyncio.sleep(0.5)
        h = await page.ev(HELP)
        check('in the full window it is under the bar still, and down to the window\'s edge', [h['underBar'] >= 0, h['toFooter']], [True, 0])
        await page.ev('setFullWindow(false); closeHelp()')
        tips = await page.ev("document.querySelector('#rbHelpPanel').textContent.replace(/\\s+/g, ' ')")
        check('the help says what a right-click on the chart gives', 'Right-click the chart to copy it, to save it as a PNG or SVG picture, or to download its data as CSV or Excel' in tips, True)
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def the_chart_menu(bws):
    print('\nthe chart\'s menu')
    tid, page = await new_page(bws)
    try:
        await go(page, CL36)
        # The page's theme is the browser's unless the visitor has chosen, and a picture is made by the theme:
        # the theme is set here, so that the checks are the same on a Mac in its dark mode
        await page.ev("document.documentElement.setAttribute('data-theme', 'light')")
        await asyncio.sleep(1.0)
        # (what a picture is made on: the chart's ground as Plotly is asked for the picture)
        await page.ev("""(() => { window.__grounds = []; const toImage = Plotly.toImage; const flat = (c) => String(c).replace(/\\s+/g, '');
          Plotly.toImage = function (gd, o) { window.__grounds.push([o && o.format, flat(gd.layout.paper_bgcolor), flat(gd.layout.plot_bgcolor)]);
            return toImage.apply(this, arguments); }; })()""")
        await press_on(page, '#plotlyChart', button='right')
        m = await menu_open(page)
        check('a right-click on the chart opens its menu', m and m['head'], 'The chart')
        check('  the chart as a picture, its data as a file, and for a time chart its Python',
              m and [m['items'], m['seps']], [CHART_MENU + ['Python for this chart…'], 2])
        check('  in view, the keyboard on its first line', m and [m['inView'], m['focus']], [True, 'Copy the chart'])
        await key(page, 'Escape')
        check('Escape closes it', await page.ev(MENU), None)

        async def choose(text, wait=0.3):
            await press_on(page, '#plotlyChart', button='right')
            await menu_open(page)
            item = await page.ev("""((t) => { const b = [...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === t); if (!b) return null;
              const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(%s)""" % json.dumps(text))
            if not item:
                print(f'      (no line "{text}" in a menu)')
                return False
            await press(page, *item)
            await asyncio.sleep(wait)
            return True

        GROUND = "[document.getElementById('plotlyChart').layout.paper_bgcolor, document.getElementById('plotlyChart').layout.plot_bgcolor]"
        ground = await page.ev(GROUND)
        await page.ev('window.__saved.length = 0')
        await choose('Download the data as CSV')
        await until(page, 'window.__saved.length > 0')
        check('Download the data as CSV saves the chart\'s data', await page.ev(
            "window.__saved.map(s => [/^chart_data_\\d+\\.csv$/.test(s.name), s.kind])"), [[True, 'text/csv']])
        check('  and the menu is closed', await page.ev(MENU), None)
        await choose('Download the data and the chart as Excel')
        await until(page, 'window.__excel > 0', 10)
        check('Download the data and the chart as Excel asks for the workbook', await page.ev('window.__excel'), 1)
        await page.ev('window.__saved.length = 0; window.__grounds.length = 0')
        await choose('Save as SVG')
        await until(page, 'window.__saved.length > 0')
        check('Save as SVG saves a drawing', await page.ev("window.__saved.map(s => [/^chart_\\d+\\.svg$/.test(s.name), s.kind])"),
              [[True, 'data:image/svg+xml,%3C']])
        check('  on no ground, to lie on any page', await page.ev('window.__grounds'), [['svg', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)']])
        check('  and the chart on the page has its own ground again', await page.ev(GROUND), ground)
        await page.ev('window.__saved.length = 0; window.__grounds.length = 0')
        await choose('Save as PNG')
        await until(page, 'window.__saved.length > 0')
        check('Save as PNG saves a picture', await page.ev("window.__saved.map(s => [/^chart_\\d+\\.png$/.test(s.name), s.kind])"),
              [[True, 'data:image/png;base64,']])
        check('  of 2400 by 1600 dots, on white paper', [await page.ev('window.__saved.map(s => s.dots)'), await page.ev('window.__grounds')],
              [[[2400, 1600]], [['png', '#ffffff', '#ffffff']]])
        check('  the chart on the page has its own ground again', await page.ev(GROUND), ground)
        await page.ev('window.__copied.length = 0')
        await choose('Copy the chart')
        await until(page, 'window.__copied.length > 0')
        check('Copy the chart copies it as a picture', await page.ev('window.__copied'), ['image/png'])
        await choose('Python for this chart…')
        await until(page, "getComputedStyle(document.getElementById('pythonDialog')).display !== 'none'", 10)
        check('Python opens the script\'s dialog', await page.ev("getComputedStyle(document.getElementById('pythonDialog')).display !== 'none'"), True)
        await page.ev('closePythonDialog()')

        await press_on(page, '#plotlyChart', button='right')
        opened = await menu_open(page)
        await press_on(page, '#leftPanel h3')
        check('a press elsewhere closes the menu', [bool(opened), await page.ev(MENU)], [True, None])
        await press_on(page, '#plotlyChart', button='right')
        opened = await menu_open(page)
        await page.ev("document.querySelector('.right-panel-content').scrollTop = 40")
        await asyncio.sleep(0.4)
        check('so does the panel scrolled under it', [bool(opened), await page.ev(MENU)], [True, None])
        await page.ev("document.querySelector('.right-panel-content').scrollTop = 0")

        # In the dark theme the chart's lines and letters are light ones: a picture of it keeps the chart's own ground
        await page.ev("document.documentElement.setAttribute('data-theme', 'dark')")
        await asyncio.sleep(1.0)
        dark = await page.ev(GROUND)
        await page.ev('window.__saved.length = 0; window.__grounds.length = 0')
        await choose('Save as PNG')
        await until(page, 'window.__saved.length > 0')
        flat = [str(c).replace(' ', '') for c in dark]
        check('on a dark page a picture is the chart as it looks, on its own ground',
              [dark != ground, await page.ev('window.__grounds'), await page.ev(GROUND)], [True, [['png'] + flat], dark])
        await page.ev("document.documentElement.setAttribute('data-theme', 'light')")
        await asyncio.sleep(1.0)

        # a vector's histogram: a chart with no series of its own to export
        await go(page, '/time')
        await press_on(page, '#plotlyChart', button='right')
        m = await menu_open(page)
        check('a histogram\'s menu has no Python', m and 'Python for this chart…' not in m['items'] and m['items'][:3] == CHART_MENU[:3], True)
        await key(page, 'Escape')
        logs = [l for l in page.logs if 'Clipboard' not in l[1]]
        check('nothing on the console', logs[:3], [])
    finally:
        await close(bws, tid)


def widest(g):
    """The widest the tree goes: six tenths of the room inside the container's 16px of padding either side."""
    return round((g['box'][2] - 32) * 0.6)


async def the_bars(bws):
    print('\nthe bars that are dragged')
    tid, page = await new_page(bws)
    try:
        await go(page, CL36)
        g = await page.ev(GEOM)
        check('the tree starts 350px wide, nothing kept', [g['tree'][2], g['width'], g['kept']], [350, '', [None, None, None]])
        check('the bar beside it is a separator the Tab key reaches, saying where it stands',
              [g['aria'], g['tab'][0]], [['separator', 'vertical', '350', '150', str(widest(g))], 0])
        check('so is the bar under the chart', [g['chartAria'][:3], g['tab'][1]], [['separator', 'horizontal', '500'], 0])
        hx, hy = g['handle'][0] + g['handle'][2] / 2, g['handle'][1] + 300
        await drag(page, (hx, hy), (hx + 100, hy))
        g = await page.ev(GEOM)
        check('dragged 100px, the tree is 100px wider', [g['tree'][2], g['width']], [450, '450px'])
        check('  which is kept, and said', [g['kept'][0], g['aria'][2]], ['450', '450'])
        check('  the chart takes the room that is left', g['chart'][0] + g['chart'][2] <= g['panel'][0] + g['panel'][2], True)
        hx = g['handle'][0] + g['handle'][2] / 2
        await drag(page, (hx, hy), (hx + 2000, hy))
        g = await page.ev(GEOM)
        check('it goes no wider than six tenths of the room, and no wider is kept', [g['tree'][2], g['kept'][0]], [widest(g), str(widest(g))])
        hx = g['handle'][0] + g['handle'][2] / 2
        await drag(page, (hx, hy), (0, hy))
        g = await page.ev(GEOM)
        check('  and no narrower than 150px', g['tree'][2], 150)
        await page.ev("document.getElementById('resizeHandle').focus()")
        await key(page, 'ArrowRight')
        await key(page, 'ArrowRight', modifiers=8)
        g = await page.ev(GEOM)
        check('Right moves it 16px, with Shift 64px', [g['tree'][2], g['kept'][0]], [230, '230'])
        await key(page, 'ArrowLeft')
        check('Left moves it back', (await page.ev(GEOM))['tree'][2], 214)
        await key(page, 'End')
        g = await page.ev(GEOM)
        check('End is as wide as it goes', g['tree'][2], widest(g))
        await key(page, 'Home')
        check('Home as narrow', (await page.ev(GEOM))['tree'][2], 150)
        await key(page, 'Enter')
        g = await page.ev(GEOM)
        check('Enter puts it back to 350px, and nothing is kept', [g['tree'][2], g['width'], g['kept'][0]], [350, '', None])

        hx = g['handle'][0] + g['handle'][2] / 2
        await drag(page, (hx, hy), (hx + 60, hy))
        await page.ev("document.getElementById('chartResizeHandle').focus()")
        await key(page, 'ArrowDown', modifiers=8)
        g = await page.ev(GEOM)
        check('Down on the bar under the chart makes the chart higher', [g['chart'][3], g['kept']], [564, ['410', None, '564']])
        c = await centre(page, '#chartResizeHandle')
        await page.ev("document.getElementById('chartResizeHandle').scrollIntoView({ block: 'center' })")
        c = await centre(page, '#chartResizeHandle')
        await drag(page, c, (c[0], c[1] - 100))
        g = await page.ev(GEOM)
        check('dragged up 100px, the chart is 100px lower', [g['chart'][3], g['kept'][2]], [464, '464'])

        await page.send('Page.reload')
        await asyncio.sleep(6)
        await load_samples(page, ['sample-a.h5'])
        await asyncio.sleep(1.5)
        await go(page, CL36)
        g = await page.ev(GEOM)
        check('the next visit has the tree and the chart as they were left', [g['tree'][2], g['chart'][3]], [410, 464])
        hx = g['handle'][0] + g['handle'][2] / 2
        await mouse(page, 'mouseMoved', hx, hy)
        for clicks in (1, 2):
            await mouse(page, 'mousePressed', hx, hy, 'left', 1, clicks)
            await mouse(page, 'mouseReleased', hx, hy, 'left', 0, clicks)
        await asyncio.sleep(0.5)
        g = await page.ev(GEOM)
        check('a double-click puts the tree back to 350px', [g['tree'][2], g['kept'][0]], [350, None])
        await page.ev("document.getElementById('chartResizeHandle').focus()")
        await key(page, 'Enter')
        g = await page.ev(GEOM)
        check('Enter on the chart\'s bar puts the chart back to 500px', [g['chart'][3], g['kept'][2]], [500, None])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await page.ev("['rb.treeWidth', 'rb.treeHeight', 'rb.chartHeight'].forEach(k => localStorage.removeItem(k))")
        await close(bws, tid)


async def the_narrow_window(bws):
    print('\na narrow window')
    tid, page = await new_page(bws, width=721, height=900)
    try:
        g = await page.ev(GEOM)
        check('at 721px the tree is beside the panel', [g['direction'], g['tree'][1] == g['panel'][1], g['panel'][0] > g['tree'][0] + g['tree'][2]], ['row', True, True])
    finally:
        await close(bws, tid)

    tid, page = await new_page(bws, width=720, height=900, forget=True)
    try:
        g = await page.ev(GEOM)
        check('at 720px it is above it, each as wide as the page', [g['direction'], g['tree'][2] == g['panel'][2], g['panel'][1] >= g['tree'][1] + g['tree'][3]],
              ['column', True, True])
    finally:
        await close(bws, tid)

    # A phone: 390 by 664, which is what a browser's bars leave of 844
    tid, page = await new_page(bws, width=390, height=664, mobile=True)
    try:
        await page.ev("localStorage.setItem('rb.treeWidth', '500')")
        await page.send('Page.reload')
        await asyncio.sleep(6)
        await page.ev(STANDINS)
        await load_samples(page, ['sample-a.h5'])
        await asyncio.sleep(1.5)
        await go(page, CL36)
        check('a dataset is selected', await page.ev("[selectedDatasetPath, !!document.querySelector('#info .rb-values')]"), [CL36, True])
        g = await page.ev(GEOM)
        check('on a phone the tree is above the panel, nothing wider than the window', [g['direction'], g['overflow'], g['tree'][2], g['panel'][2]], ['column', 0, 374, 374])
        check('  a width kept from a wide window is no height here', [g['kept'][0], g['tree'][3]], ['500', round(664 * 0.38)])
        check('  the panel has the rest of the window, and room for a chart', g['panel'][3] >= 250, True)
        check('  the bar between them lies down, and says so', [g['handle'][2] > g['handle'][3], g['aria'][1]], [True, 'horizontal'])
        check('  the search is in 16px letters, which a phone does not zoom in on', g['searchFont'], '16px')
        names = await page.ev("""[...document.querySelectorAll('#tree .tree-item')].filter(r => r.getClientRects().length).map(r => {
          const l = r.querySelector('.tree-label'); return l.scrollWidth <= l.clientWidth + 1; })""")
        check('  the tree\'s names are whole', names.count(False), 0)
        c = [g['handle'][0] + g['handle'][2] / 2, g['handle'][1] + g['handle'][3] / 2]
        await touch_drag(page, c, (c[0], c[1] + 80))
        g2 = await page.ev(GEOM)
        check('a finger drags the bar: the tree is 80px higher', [g2['tree'][3] - g['tree'][3], g2['height'], g2['kept'][1]],
              [80, '%dpx' % (g['tree'][3] + 80), str(g['tree'][3] + 80)])
        check('  and the width kept for a wide window is as it was', g2['kept'][0], '500')
        await page.ev("document.getElementById('resizeHandle').focus()")
        await key(page, 'ArrowUp')
        check('Up moves it 16px', (await page.ev(GEOM))['tree'][3], g['tree'][3] + 64)
        await key(page, 'Enter')
        g3 = await page.ev(GEOM)
        check('Enter puts it back', [g3['tree'][3], g3['kept'][1]], [round(664 * 0.38), None])
        await page.ev('openHelp()')
        await asyncio.sleep(0.4)
        h = await page.ev(HELP)
        check('Help is as wide as the window', [h['width'], h['atRight']], [390, 0])
        await page.ev('closeHelp()')
        await page.ev("document.querySelector('#info .rb-values').scrollIntoView({ block: 'start' })")
        v = await page.ev("""(() => { const b = document.querySelector('#info .rb-values-box').getBoundingClientRect(); return [b.left >= 0, b.right <= innerWidth, b.width > 250]; })()""")
        check('the values\' table is within the window, and scrolls inside its box', v, [True, True, True])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await page.ev("['rb.treeWidth', 'rb.treeHeight', 'rb.chartHeight'].forEach(k => localStorage.removeItem(k))")
        await close(bws, tid)


def parts(*names):
    """The parts named on the command line, or all of them: whether a part is to run."""
    asked = sys.argv[1:]
    unknown = [a for a in asked if a not in names]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(names)}')
    return lambda name: not asked or name in asked


async def main():
    run = parts('help', 'chart', 'bars', 'narrow')
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        if run('help'):
            await the_help(bws)
        if run('chart'):
            await the_chart_menu(bws)
        if run('bars'):
            await the_bars(bws)
        if run('narrow'):
            await the_narrow_window(bws)

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    sys.exit(1 if failures else 0)


asyncio.run(main())
