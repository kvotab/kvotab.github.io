#!/usr/bin/env python3
"""pylab.html in a real browser: how one begins, and finds one's way.

- start: the Start page, there from the first moment on when no file is
  open: how far Python has come (with nothing moving under it), the ways to
  begin, the files opened last, the examples and their pictures; turned off;
  a visit with files open has none.
- search: the field at the right of the toolstrip's tabs (Ctrl/⌘+K):
  commands, files, variables, functions, Help; the keys, what cannot be
  done now, what was chosen last, the keyboard back where it was.
- phone: the same where the field is a button.
- fold: the toolstrip folded away, brought down by a tab over the windows,
  gone again, kept.
- guide: Help's subjects, each reached and read, the examples in them run,
  the search in all of Help.
- boot: before Python is there: the open files, the folder, a command that
  waits; the keyboard is not taken from who works already; what Python
  compiled is kept, a kept file that is spoilt does no harm, and one of a
  text that has changed since is not taken.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-start.py                 # every section
    python3 pylab/tests/test-ui-start.py search          # the ones named
    python3 pylab/tests/test-ui-start.py --jobs 3        # three at a time

Exit status 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

_spec = importlib.util.spec_from_file_location('files', os.path.join(HERE, 'test-ui-files.py'))
T = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(T)
D, check, until, idle, command, vkey, fresh, write = T.D, T.check, T.until, T.idle, T.command, T.vkey, T.fresh, T.write
HOME = '/home/user'
MOD = 'PL.util.isMac'

# What the sections share, in the page: S.
MORE = r"""(() => {
  window.S = {
    frames: () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1)))),
    box: (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); },
    // the search: open or not, its groups with their rows, the row marked
    list: () => document.querySelector('.pl-searchlist'),
    groups: () => Object.fromEntries([...document.querySelectorAll('.pl-search-group')].map((g) => [g.querySelector('.pl-search-kind').textContent, [...g.querySelectorAll('.pl-search-row .n')].map((n) => n.textContent)])),
    chosen: () => { const r = document.querySelector('.pl-search-row.is-sel'); return r && r.querySelector('.n').textContent; },
    found: () => { const r = document.querySelector('.pl-search-row.is-sel'); return r && [...r.querySelectorAll('.n b')].map((b) => b.textContent).join('|'); },
    row: (name) => [...document.querySelectorAll('.pl-search-row')].find((r) => r.querySelector('.n').textContent === name),
    type(text) { const i = PL.app.searchBox.input; i.value = text; i.dispatchEvent(new Event('input')); return S.groups(); },
    start: () => document.querySelector('.pl-start'),
    press(root, label) { const b = [...root.querySelectorAll('button, a')].find((x) => (x.querySelector('.t') || x.querySelector('span') || x).textContent === label); if (!b) return false; b.click(); return true; },
    at: () => { const a = document.activeElement; return a === document.body ? 'nowhere' : a === PL.app.cmd.ta ? 'command' : a.closest('.ple') ? 'editor' : a.closest('.pl-search') ? 'search' : a.className || a.tagName; },
    help: () => document.querySelector('.pl-help'),
    h2: () => (document.querySelector('.pl-help h2') || {}).textContent,
  };
  return 1;
})()"""


async def begin(**how):
    page = await fresh(**how)
    await page.ev(MORE)
    return page


async def key(page, name, code=None, vk=0, mod=False, shift=False):
    mac = await page.ev(MOD)
    await vkey(page, name, code, vk, '', (4 if mac else 2 if mod else 0) * (1 if mod else 0) + (8 if shift else 0))


async def search(page, text=None):
    """The search opened by its key, and something typed."""
    await key(page, 'k', 'KeyK', 75, mod=True)
    if text is not None:
        await page.ev(f'S.type({json.dumps(text)})')
    return await page.ev('S.groups()')


# ---- start --------------------------------------------------------------------------------------------------------------------

async def sec_start():
    page = await cdp.open_page(f'{D.BASE}/pylab.html', own=True, start=True)
    page.boxes = []
    try:
        await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
        await until(page, "!!document.querySelector('.pl-start')", 20)
        await page.ev(MORE)
        early = await page.ev("(() => { const s = S.start(); return [PL.engine.state, s.querySelector('.pl-start-load').classList.contains('is-off'), /^Python is loading, \\d+ %/.test(s.querySelector('.pl-start-load').textContent), S.box(s.querySelector('.pl-start-go')), S.box(s.querySelector('.pl-start-cards'))]; })()")
        check('start: the page is there while Python loads, and says how far it has come', early[:3], ['loading', False, True])
        check('start: ... in place of the desktop’s own words, which only then are not said', await page.ev("getComputedStyle(S.start().querySelector('.pl-start-head p')).visibility"), 'hidden')
        if await cdp.wait_engine(page) != 'ready':
            raise RuntimeError('the engine did not start')
        await idle(page)
        await page.ev(D.HELPERS)
        await page.ev(T.MORE)
        late = await page.ev("(() => { const s = S.start(); return [getComputedStyle(s.querySelector('.pl-start-load')).visibility, getComputedStyle(s.querySelector('.pl-start-head p')).visibility, S.box(s.querySelector('.pl-start-go')), S.box(s.querySelector('.pl-start-cards'))]; })()")
        check('start: with Python there the page says what this is', late[:2], ['hidden', 'visible'])
        check('start: ... and nothing has moved', late[2:], early[3:])
        check('start: the Command Window has the keyboard, and does not say again what the page shows', await page.ev("[S.at(), PL.app.cmd.out.textContent.trim()]"), ['command', 'Type a command and press Enter, or help for an overview.'])
        await page.ev("[...S.start().querySelectorAll('img')].forEach((i) => { i.loading = 'eager'; }); 1")
        await until(page, "[...S.start().querySelectorAll('img')].every((i) => i.complete)", 10)
        pics = await page.ev("[...S.start().querySelectorAll('img')].map((i) => [i.getAttribute('src').replace(/^.*\\//, ''), i.naturalWidth, i.naturalHeight])")
        check('start: every example has its picture', ([p for p in pics if p[1:] != [464, 290]], len(pics) >= 9), ([], True))
        there = await page.ev("PL.engine.call('list_dir', '/home/user/examples').then((r) => r.items.map((i) => i.name))")
        check('start: ... and its file', [p[0] for p in pics if p[0].replace('.webp', '.m') not in there], [])
        # an example is opened, not run
        await page.ev("S.press(S.start(), 'Line plots')")
        check('start: an example opens in the Editor', await until(page, "PL.app.current && PL.app.current.key", 5), f'{HOME}/examples/waves.m')
        # one deleted by its owner comes back when it is asked for here
        await page.ev(f"F.remove('{HOME}/examples/lorenz.m')")
        await page.ev("PL.app.startPage(); 1")
        await page.ev("S.press(S.start(), 'A differential equation')")
        check('start: an example that was deleted is fetched anew', await until(page, "PL.app.current.key.endsWith('lorenz.m') && PL.app.current.editor.value.includes('ode45')", 10), True)
        # the files opened last, the last one first; renamed and deleted ones
        await write(page, f'{HOME}/mine.m', 'x = 1;\n')
        await page.ev(f"PL.app.openFile('{HOME}/mine.m').then(() => 1)")
        await page.ev("PL.app.startPage(); 1")
        LAST = "[...S.start().querySelectorAll('.pl-start-files button')].map((b) => b.querySelector('span').textContent)"
        check('start: the files opened last', await until(page, f"(() => {{ const l = {LAST}; return l.length === 3 && l; }})()", 5), ['mine.m', 'lorenz.m', 'waves.m'])
        await page.ev(f"F.remove('{HOME}/examples/waves.m')")
        check('start: ... those that are still there', await until(page, f"(() => {{ const l = {LAST}; return l.length === 2 && l; }})()", 8), ['mine.m', 'lorenz.m'])
        await page.ev("S.press(S.start(), 'mine.m')")
        check('start: ... opened by a press', await until(page, "PL.app.current.key", 5), f'{HOME}/mine.m')
        # the ways to learn
        for label, title in [('First steps', 'First steps'), ('What is different here', 'The language here')]:
            await page.ev(f"PL.app.startPage(); S.press(S.start(), {json.dumps(label)}); 1")
            check(f'start: {label} opens its subject in Help', await until(page, f"S.h2() === {json.dumps(title)}", 8), True)
        await page.ev("PL.app.startPage(); S.press(S.start(), 'Functions'); 1")
        check('start: Functions opens Help at their list', await until(page, "(() => { const h = document.querySelector('#pl-help-functions'); if (!h) return null; const d = h.getBoundingClientRect().top - S.help().getBoundingClientRect().top; return d > 0 && d < 80; })()", 8), True)
        await page.ev("PL.app.startPage(); S.press(S.start(), 'Search'); 1")
        check('start: Search takes the keyboard', await page.ev('S.at()'), 'search')
        await vkey(page, 'Escape', vk=27)
        await page.ev("PL.app.startPage(); S.press(S.start(), 'New Script'); 1")
        check('start: New Script makes one', await until(page, "PL.app.current.kind === 'file' && /^untitled/i.test(PL.app.current.title)", 5), True)
        # a visit with files open: those, and not this page
        await page.ev("PL.app.closeDocs(PL.app.docs.filter((d) => !/mine/.test(d.title))).then(() => 1)")
        await page.call('Page.reload', {}, session=page.sid)
        await asyncio.sleep(0.4)
        await cdp.wait_engine(page)
        await idle(page)
        await page.ev(MORE)
        check('start: with files open there are those, and no Start page', await page.ev("PL.app.docs.map((d) => d.title)"), ['mine.m'])
        # turned off
        await page.ev("PL.app.startPage(); S.start().querySelector('input[type=checkbox]').click(); PL.app.closeDocs([...PL.app.docs]).then(() => 1)")
        await page.call('Page.reload', {}, session=page.sid)
        await asyncio.sleep(0.4)
        await cdp.wait_engine(page)
        await idle(page)
        await page.ev(MORE)
        check('start: turned off it stays away', await page.ev("[!!S.start(), PL.app.docs.length]"), [False, 0])
        await page.ev("[...PL.app.strips.home].flatMap((g) => [...g.querySelectorAll('button')]).find((b) => b.getAttribute('aria-label') === 'Start Page').click(); 1")
        check('start: ... but HOME has it, as it was left', await page.ev("[!!S.start(), S.start().querySelector('input[type=checkbox]').checked]"), [True, False])
        check('start: no script errors, and no box of the browser’s own', (page.errors, page.boxes), ([], []))
    finally:
        await page.close()


# ---- search -------------------------------------------------------------------------------------------------------------------

async def sec_search():
    page = await begin()
    try:
        await write(page, f'{HOME}/analysis/heatmodel.m', 'k = 1; % conductivity\n')
        await write(page, f'{HOME}/readings.csv', 'a,b\n1,2\n')
        await command(page, 'heat = magic(4); humidity = 3;')
        await page.ev('PL.app.cmd.focus(); 1')
        groups = await search(page)
        check('search: its key opens it, with where to begin', (await page.ev('S.at()'), groups.get('To begin with')), ('search', ['New Script', 'Open…', 'Find Files', 'Keyboard shortcuts', 'First steps']))
        check('search: ... told to a screen reader as a field with a list', await page.ev("(() => { const i = PL.app.searchBox.input; return [i.getAttribute('role'), i.getAttribute('aria-expanded'), document.getElementById(i.getAttribute('aria-controls')).getAttribute('role'), document.getElementById(i.getAttribute('aria-activedescendant')).getAttribute('aria-selected')]; })()"), ['combobox', 'true', 'listbox', 'true'])
        await vkey(page, 'Escape', vk=27)
        check('search: Escape gives the keyboard back', await page.ev("[!!S.list(), S.at(), PL.app.searchBox.input.value, PL.app.searchBox.input.getAttribute('aria-expanded')]"), [False, 'command', '', 'false'])
        # a few letters: files, variables, functions, in kinds
        await search(page, 'heat')
        groups = await until(page, "(() => { const g = S.groups(); return g.Files && g.Functions && g; })()", 5)
        check('search: a file and a variable by a few letters', (groups['Files'], groups['Variables']), (['heatmodel.m'], ['heat']))
        check('search: ... and functions', 'heatmap' in groups['Functions'], True)
        check('search: ... and further places to look', groups['Look further'], ['“heat” in the files', '“heat” in Help'])
        check('search: the letters found are marked', await page.ev("[...S.row('heatmodel.m').querySelectorAll('b')].map((b) => b.textContent)"), ['heat'])
        await page.ev("S.row('heatmodel.m').click()")
        check('search: a press opens the file', (await until(page, "PL.app.current && PL.app.current.key", 5), await page.ev('!!S.list()')), (f'{HOME}/analysis/heatmodel.m', False))
        # commands: by their first letters, with the keys
        await page.ev('PL.app.current.editor.focus(); 1')
        await search(page, 'rs')
        row = await page.ev("(() => { const r = S.row('Run Section'); return r && [r.querySelector('.k').textContent, [...r.querySelectorAll('b')].map((b) => b.textContent).join(''), r.classList.contains('is-off')]; })()")
        check('search: a command by the first letters of its words, with its key', row, [await page.ev("(PL.util.isMac ? '⌘' : 'Ctrl+') + 'Enter'"), 'RS', False])
        await vkey(page, 'Escape', vk=27)
        check('search: Escape goes back into the Editor', await page.ev('S.at()'), 'editor')
        # a variable, a function
        await search(page, 'humid')
        await vkey(page, 'Enter', vk=13, text='\r')
        check('search: a variable opens as a table', await until(page, "PL.app.current && PL.app.current.kind === 'var' && PL.app.current.title", 5), 'humidity')
        await search(page, 'linspace')
        await until(page, "S.chosen() === 'linspace'", 5)
        await vkey(page, 'Enter', vk=13, text='\r')
        check('search: a function opens its page', await until(page, "S.h2() === 'linspace'", 8), True)
        # the keys
        await search(page, 'plot')
        await until(page, "S.groups().Functions && S.groups().Functions.length > 5", 5)
        names = await page.ev("[...document.querySelectorAll('.pl-search-row .n')].map((n) => n.textContent)")
        for _ in range(3):
            await vkey(page, 'ArrowDown', vk=40)
        got = [await page.ev('S.chosen()')]
        await vkey(page, 'ArrowUp', vk=38)
        got.append(await page.ev('S.chosen()'))
        for _ in range(3):
            await vkey(page, 'ArrowUp', vk=38)
        got.append(await page.ev('S.chosen()'))
        check('search: Down, Up, and from the first to the last', got, [names[3], names[2], names[-1]])
        check('search: ... the row marked is in view, and the field says which it is', await page.ev("(() => { const r = document.querySelector('.pl-search-row.is-sel'), b = S.list(), x = r.getBoundingClientRect(), y = b.getBoundingClientRect(); return [x.top >= y.top - 1, x.bottom <= y.bottom + 1, PL.app.searchBox.input.getAttribute('aria-activedescendant') === r.id]; })()"), [True, True, True])
        await vkey(page, 'Tab', vk=9)
        check('search: Tab leaves it', await page.ev('!!S.list()'), False)
        # what cannot be done now says why
        await page.ev("PL.app.closeDocs(PL.app.docs.filter((d) => d.kind === 'file')).then(() => 1)")
        await search(page, 'run section')
        check('search: what cannot be done now is dimmed', await page.ev("S.row('Run Section').classList.contains('is-off') && S.row('Run Section').getAttribute('aria-disabled')"), 'true')
        await vkey(page, 'Enter', vk=13, text='\r')
        check('search: ... and says why when it is chosen', await page.ev("[!!S.list(), [...document.querySelectorAll('.pl-toast')].map((t) => t.textContent).pop()]"), [True, 'Open a program file first.'])
        await vkey(page, 'Escape', vk=27)
        # a button with a menu: at its place
        await search(page, 'layout')
        await page.ev("S.row('Layout').click()")
        at = await until(page, "(() => { const m = document.querySelector('.pl-menu'); if (!m) return null; const b = [...PL.app.stripEl.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === 'Layout').getBoundingClientRect(), r = m.getBoundingClientRect(); return [Math.abs(r.left - b.left) < 4, Math.abs(r.top - b.bottom) < 8]; })()", 5)
        check('search: a button that has a menu opens it at its place', at, [True, True])
        await vkey(page, 'Escape', vk=27)
        # further: in the files, in Help
        await search(page, 'conductivity')
        await page.ev("S.row('“conductivity” in the files').click()")
        check('search: a text in the files', await until(page, "(() => { const v = document.querySelector('.pl-ff'); return v && v.textContent.includes('heatmodel.m') && v.querySelector('input').value; })()", 8), 'conductivity')
        await search(page, 'trapezoidal rule')
        await page.ev("S.row('“trapezoidal rule” in Help').click()")
        check('search: a text in all of Help', await until(page, "S.h2() === '“trapezoidal rule” in Help' && S.help().querySelectorAll('mark').length > 1", 8), True)
        # what was chosen last comes first when nothing is typed
        groups = await search(page)
        check('search: nothing typed: what was chosen last', groups['Chosen last'][:2], ['Layout', 'linspace'] if 'linspace' in groups['Chosen last'] else ['Layout', 'humidity'])
        check('search: ... a file that was among them is not told twice', ('heatmodel.m' in groups['Chosen last'], groups.get('Files opened last')), (True, None))
        await vkey(page, 'Escape', vk=27)
        await write(page, f'{HOME}/analysis/other.m', 'q = 1;\n')
        await page.ev(f"PL.app.openFile('{HOME}/analysis/other.m').then(() => 1)")
        groups = await search(page)
        check('search: ... and the files opened last', groups.get('Files opened last'), ['other.m'])
        await vkey(page, 'Escape', vk=27)
        # a subject of the guide by its heading
        groups = await search(page, 'backup')
        check('search: a subject of the guide by what is under it', groups.get('Help'), ['Files'])
        await page.ev("S.row('Files').click()")
        check('search: ... opens', await until(page, "S.h2() === 'Files'", 5), True)
        # no list is left when the window changes size, and it fits a narrow one
        await search(page, 'plot')
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 900, 'height': 500, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await asyncio.sleep(0.3)
        check('search: the list stays inside the window', await page.ev("(() => { const r = S.list().getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, r.bottom <= innerHeight, Math.abs(r.top - document.querySelector('.pl-search').getBoundingClientRect().bottom) < 6]; })()"), [True] * 4)
        await vkey(page, 'Escape', vk=27)
        await D.leave(page, 'search')
    except BaseException:
        await page.close()
        raise


async def sec_phone():
    page = await begin(width=390, height=780, mobile=True)
    try:
        check('phone: a button in place of the field', await page.ev("[getComputedStyle(document.querySelector('.pl-search')).display, getComputedStyle(document.querySelector('.pl-search-btn')).display]"), ['none', 'flex'])
        await page.ev("document.querySelector('.pl-search-btn').click()")
        await page.ev("S.type('new')")
        got = await page.ev("(() => { const f = document.querySelector('.pl-search').getBoundingClientRect(), t = document.querySelector('.pl-tabs').getBoundingClientRect(), l = S.list().getBoundingClientRect(); return [S.at(), f.width > 340, f.top >= t.top && f.bottom <= t.bottom + 1, l.left >= 0 && l.right <= innerWidth, l.bottom <= innerHeight, parseFloat(getComputedStyle(PL.app.searchBox.input).fontSize) >= 16]; })()")
        check('phone: it brings the field over the tabs, the list under it, inside the screen, and no zoom', got, ['search'] + [True] * 5)
        await vkey(page, 'Enter', vk=13, text='\r')
        check('phone: what is chosen is done, and the tabs are back', (await until(page, "PL.app.current && /^untitled/i.test(PL.app.current.title)", 5), await page.ev("getComputedStyle(document.querySelector('.pl-search')).display")), (True, 'none'))
        await page.ev("PL.app.startPage(); 1")
        await asyncio.sleep(0.3)
        check('phone: the Start page has no line wider than itself', await page.ev("(() => { const s = S.start(); return s.scrollWidth <= s.clientWidth + 1; })()"), True)
        await page.ev("PL.app.openHelp(); 1")
        await until(page, "!!document.querySelector('.pl-topics')", 8)
        check('phone: nor has the guide', await page.ev("(() => { const s = S.help(); return s.scrollWidth <= s.clientWidth + 1; })()"), True)
        await D.leave(page, 'phone')
    except BaseException:
        await page.close()
        raise


# ---- fold ---------------------------------------------------------------------------------------------------------------------

async def sec_fold():
    page = await begin()
    try:
        SHAPE = "(() => { const a = PL.app, m = S.box(a.main), s = getComputedStyle(a.stripEl).display !== 'none'; return { strip: s, main: m, status: S.box(a.status)[1], address: S.box(a.address)[1] }; })()"
        full = await page.ev(SHAPE)
        await page.ev("PL.app.foldBtn.click(); S.frames()")
        folded = await page.ev(SHAPE)
        check('fold: the strip is gone, and the windows have its room', (folded['strip'], folded['main'][3] - full['main'][3] > 60, folded['main'][1] < full['main'][1], folded['status'] == full['status']), (False, True, True, True))
        check('fold: the button says what it does now', await page.ev('PL.app.foldBtn.title'), 'Keep the toolstrip open')
        check('fold: no tab is drawn as the open one', await page.ev("(() => { const c = getComputedStyle(PL.app.stripTabs.home); return [c.backgroundColor, getComputedStyle(PL.app.stripTabs.home, '::after').content]; })()"), ['rgba(0, 0, 0, 0)', 'none'])
        await page.ev("PL.app.stripTabs.home.click(); S.frames()")
        called = await page.ev("(() => { const s = S.box(PL.app.stripEl), t = S.box(PL.app.tabsEl), b = PL.app.stripEl.querySelector('button').getBoundingClientRect(); return [s[0], s[2], Math.abs(s[1] - t[1] - t[3]) < 2, PL.app.stripEl.contains(document.elementFromPoint(b.left + 5, b.top + 5))]; })()")
        check('fold: a tab brings it down over the windows, all across', (called[0], called[1] >= full['main'][2], called[2], called[3]), (0, True, True, True))
        check('fold: ... where nothing moves under it', (await page.ev(SHAPE))['main'], folded['main'])
        check('fold: ... and the tab is the open one', await page.ev("getComputedStyle(PL.app.stripTabs.home).backgroundColor !== 'rgba(0, 0, 0, 0)'"), True)
        await D.press(page, '.pl-cmd')
        check('fold: a press elsewhere puts it away', (await page.ev(SHAPE))['strip'], False)
        await page.ev("PL.app.stripTabs.home.click(); [...PL.app.stripEl.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'New Script').click(); S.frames()")
        check('fold: a press on a button does it, and puts the strip away', ((await page.ev(SHAPE))['strip'], await until(page, "PL.app.current && PL.app.current.kind", 20)), (False, 'file'))
        await D.reload(page)
        await page.ev(MORE)
        check('fold: folded at the next visit too', (await page.ev(SHAPE))['strip'], False)
        r = await page.ev("S.box(PL.app.stripTabs.plots)")
        for n in (1, 2):
            for kind in ('mousePressed', 'mouseReleased'):
                await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': r[0] + 12, 'y': r[1] + 10, 'button': 'left', 'clickCount': n}, session=page.sid)
        await asyncio.sleep(0.2)
        back = await page.ev(SHAPE)
        check('fold: a double-click on a tab keeps it open again', (back['strip'], back['main'][1] == full['main'][1], await page.ev('PL.app.stripKey')), (True, True, 'plots'))
        # a phone on its side has a fold of its own: the two do not fight
        await page.ev("PL.app.foldStrip(true); 1")
        await page.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=page.sid)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 844, 'height': 390, 'deviceScaleFactor': 1, 'mobile': True}, session=page.sid)
        await asyncio.sleep(0.3)
        low = await page.ev("(() => { const a = PL.app; return [getComputedStyle(a.stripEl).display, S.box(a.tabsEl)[1] === S.box(a.address)[1], S.box(a.main)[2] >= 830, S.box(a.main)[3] > 150]; })()")
        # (the stand-in for Safari has a mouse and no finger, and what a phone looks like goes by the finger)
        if not await page.ev("'GestureEvent' in window"):
            check('fold: on a phone on its side the address bar is beside the tabs, as it is without', low, ['none', True, True, True])
        await D.leave(page, 'fold')
    except BaseException:
        await page.close()
        raise


# ---- guide --------------------------------------------------------------------------------------------------------------------

async def sec_guide():
    page = await begin()
    try:
        await page.ev("PL.app.openHelp(); 1")
        await until(page, "!!document.querySelector('.pl-topics')", 10)
        topics = await page.ev("PL.guide().map((t) => [t.key, t.title])")
        check('guide: Help begins with its subjects', await page.ev("[...document.querySelectorAll('.pl-topics strong')].map((s) => s.textContent)"), [t[1] for t in topics])
        # through it as a book, by the links at the foot
        await page.ev("document.querySelector('.pl-topics a').click()")
        seen = []
        for _ in topics:
            await until(page, f"S.h2() === {json.dumps(topics[len(seen)][1])}", 8)
            seen.append(await page.ev('S.h2()'))
            await page.ev("(() => { const a = S.help().querySelector('.pl-topicnav .is-after'); if (a) a.click(); return 1; })()")
        check('guide: read from the first to the last by the links at the foot', seen, [t[1] for t in topics])
        check('guide: the last has none after it', await page.ev("!!S.help().querySelector('.pl-topicnav .is-after')"), False)
        await page.ev("S.help().querySelector('.pl-helpnav button[title=\"Back\"]').click(); 1")
        check('guide: Back goes to the one before', await until(page, f"S.h2() === {json.dumps(topics[-2][1])}", 5), True)
        # no line of any subject is cut off or makes the page scroll sideways
        wide = await page.ev("(async () => { const out = []; for (const t of PL.guide()) { await PL.app.docs.find((d) => d.kind === 'help').help.show('topic:' + t.key); const h = S.help(); if (h.scrollWidth > h.clientWidth) out.push(t.key); } return out; })()")
        check('guide: no subject scrolls sideways', wide, [])
        # every example runs without an error
        n = await page.ev("PL.guide().reduce((s, t) => s + t.body.filter((b) => b.ex).length, 0)")
        bad = []
        for key_, _title in topics:
            count = await page.ev(f"PL.guide().find((t) => t.key === '{key_}').body.filter((b) => b.ex).length")
            for k in range(count):
                await page.ev(f"PL.app.openHelp('topic:{key_}'); 1")
                await until(page, f"S.help().querySelectorAll('.pl-doc-tools').length === {count}", 8)
                await page.ev(f"PL.app.cmd.clear(); S.help().querySelectorAll('.pl-doc-tools')[{k}].querySelector('button').click(); 1")
                await until(page, "PL.engine.busy", 2)
                await idle(page)
                out = await page.ev("(() => { [...document.querySelectorAll('.pl-cmd-out .o-err')]; return [...document.querySelectorAll('.pl-cmd-out .o-err')].map((e) => e.textContent).join(''); })()")
                code = await page.ev(f"S.help().querySelectorAll('.pl-doc-code')[{k}].textContent")
                # (the example of an error is meant to give one)
                if bool(out) != (key_ == 'errors'):
                    bad.append((key_, k, out[:200], code[:80]))
        check(f'guide: its {n} examples run', (bad, n >= 7), ([], True))
        # a function named in it leads to its page
        await page.ev("PL.app.openHelp('topic:variables'); 1")
        await until(page, "S.h2() === 'Variables and data'", 5)
        await page.ev("[...S.help().querySelectorAll('.pl-doc-p a[data-help]')].find((a) => a.textContent === 'readtable').click(); 1")
        check('guide: a function named in it leads to its page', await until(page, "S.h2().split(', ').includes('readtable')", 8), True)
        # the search in all of Help
        FIND = "S.help().querySelector('.pl-helpfind input')"
        await page.ev(f"(() => {{ const i = {FIND}; i.focus(); i.value = 'moving average'; i.dispatchEvent(new Event('input')); return 1; }})()")
        check('find: the last line of the list looks in all of Help', await until(page, "(() => { const r = [...document.querySelectorAll('.pl-complete.is-help [role=option]')]; return r.length > 1 && r[r.length - 1].textContent; })()", 5), '“moving average” in all of Help')
        await vkey(page, 'ArrowUp', vk=38)
        await vkey(page, 'Enter', vk=13, text='\r')
        await until(page, "S.h2() === '“moving average” in Help'", 8)
        got = await page.ev("(() => { const f = [...S.help().querySelectorAll('.pl-found li')]; return [f.length > 5, f.some((x) => /^movmean/.test(x.textContent)), S.help().querySelectorAll('mark').length > 5, document.activeElement === S.help().querySelector('h2')]; })()")
        check('find: the pages that say it, the words marked, the keyboard at the top', got, [True] * 4)
        await page.ev("PL.app.openHelp('find:plot'); 1")
        await until(page, "S.h2() === '“plot” in Help'", 8)
        a = await page.ev("(() => { const l = S.help().querySelectorAll('.pl-found'); const n = l[l.length - 1].children.length; const b = [...S.help().querySelectorAll('button')].find((x) => /^Show more/.test(x.textContent)); const t = b.textContent; b.click(); return [n, t, l[l.length - 1].children.length]; })()")
        check('find: many are shown a part at a time', (a[0], a[1].startswith('Show more (30 of '), a[2]), (30, True, 90))
        await page.ev("PL.app.openHelp('find:deleted'); 1")
        await until(page, "S.h2() === '“deleted” in Help'", 8)
        await page.ev("[...S.help().querySelectorAll('.pl-found a')].find((x) => x.textContent === 'Files: Deleted files').click(); 1")
        check('find: a place in the guide is gone to', await until(page, "(() => { const f = S.help().querySelector('.is-found'); if (S.h2() !== 'Files' || !f) return null; const r = f.getBoundingClientRect(), h = S.help().getBoundingClientRect(); return [f.textContent.includes('deleted'), r.top >= h.top, r.top < h.bottom]; })()", 8), [True] * 3)
        await page.ev("PL.app.openHelp('find:linspce'); 1")
        await until(page, "S.h2() === '“linspce” in Help'", 8)
        check('find: nothing found: names that are nearly it', await page.ev("[...S.help().querySelectorAll('.pl-doc-p a')].map((x) => x.textContent)"), ['linspace'])
        await page.ev(f"(() => {{ const i = {FIND}; i.focus(); i.value = 'zzzq'; i.dispatchEvent(new Event('input')); return 1; }})()")
        await vkey(page, 'Enter', vk=13, text='\r')
        check('find: Enter on words no function has goes there too', await until(page, "S.h2() === '“zzzq” in Help'", 8), True)
        await page.ev("PL.app.figures.wins.forEach((w) => PL.app.figures.requestClose(w)); 1")
        await D.leave(page, 'guide')
    except BaseException:
        await page.close()
        raise


# ---- boot ---------------------------------------------------------------------------------------------------------------------

KEPT = r"""new Promise((res) => { const o = indexedDB.open('pylab-compiled'); o.onerror = () => res(null);
  o.onsuccess = () => { const db = o.result; if (!db.objectStoreNames.contains('files')) { db.close(); res({}); return; } const s = db.transaction('files').objectStore('files'), k = s.getAllKeys(), v = s.getAll();
    v.onsuccess = () => { db.close(); res(Object.fromEntries(k.result.map((p, i) => [p, v.result[i].length]))); }; }; })"""


async def sec_boot():
    page = await begin()
    try:
        await write(page, f'{HOME}/early.m', 'a = 1;\nb = a + 1\n')
        await write(page, f'{HOME}/tools.py', 'def twice(x):\n    return 2 * x\n')
        await page.ev(f"PL.app.openFile('{HOME}/early.m').then(() => 1)")
        out = await command(page, "y = pyrun(\"import tools; z = tools.twice(21)\", \"z\"), w = py.tools.twice(4)")
        check('boot: a module of one’s own', ('42' in out, '8' in out), (True, True))
        await write(page, f'{HOME}/tools.py', 'import toolz\ndef twice(x):\n    return toolz.compose(lambda v: v * 3)(x)\n')
        out = await command(page, 'w = py.tools.twice(4)')
        check('boot: ... changed, and it imports a package that is not there yet', ('Fetching toolz for Python' in out, '12' in out), (True, True))
        out = await command(page, 'w = py.tools.twice(5), py.nothere.f(1)')
        check('boot: ... fetched once only; one that there is not is said not to be', (out.count('Fetching'), '15' in out, "no module named 'nothere'" in out), (1, True, True))
        # what Python compiled is kept, once nothing runs; nothing of the person's own
        kept = await until(page, f"{KEPT}.then((k) => Object.keys(k).length > 100 && k)", 25)
        own = [p for p in kept if 'home/user' in p]
        check('boot: what Python compiled is kept, and nothing of one’s own', (any('plab/runtime' in p for p in kept), any('/numpy/' in p for p in kept), own), (True, True, []))
        check('boot: no folder of compiled files among one’s own', await page.ev("PL.engine.call('list_dir', '/home/user').then((r) => r.items.map((i) => i.name).filter((n) => /pycache|\\.pyc/.test(n)))"), [])
        # the next visit: the file is there before Python, can be written in, and keeps the keyboard
        await page.ev("PL.app.closeDocs(PL.app.docs.filter((d) => d.kind !== 'file')).then(() => 1)")
        await asyncio.sleep(0.6)
        await page.ev('window.__before = 1')
        await page.call('Page.reload', {}, session=page.sid)
        early = await until(page, "window.__before === undefined && window.PL && PL.app && PL.app.current && PL.app.current.editor && [PL.engine.state, PL.app.current.title, PL.app.current.editor.value.length, PL.app.folder.rows ? 1 : 1]", 20)
        check('boot: the open file is there before Python is', early[:3] if early else early, ['loading', 'early.m', 17])
        await page.ev(MORE)
        await page.ev("(() => { const e = PL.app.current.editor; e.focus(); e.ta.setSelectionRange(e.value.length, e.value.length); return 1; })()")
        await page.call('Input.insertText', {'text': 'c = 3;'}, session=page.sid)
        state = await page.ev("[PL.engine.state, PL.app.current.editor.value.endsWith('c = 3;'), document.querySelector('.pl-folder').textContent.includes('early.m')]")
        check('boot: ... it can be written in, and the folder is listed', state, ['loading', True, True])
        saved = await page.ev(f"PL.app.save(PL.app.current).then(() => PL.engine.fs('read', {{ path: '{HOME}/early.m' }})).then((t) => [PL.engine.state, t.endsWith('c = 3;')])")
        check('boot: ... and saved', saved[1], True)
        await page.ev("PL.app.runCommand('q = 6 * 7'); 1")
        await cdp.wait_engine(page)
        check('boot: a command given meanwhile has run', await until(page, "PL.app.cmd.out.textContent.includes('42')", 10), True)
        check('boot: the keyboard stays with who works already', await page.ev('S.at()'), 'editor')
        # a kept file that is spoilt: the page starts Python once more by itself, without what was kept
        await asyncio.sleep(1)
        n = await page.ev(r"""new Promise((res) => { const o = indexedDB.open('pylab-compiled'); o.onsuccess = () => { const db = o.result, t = db.transaction('files', 'readwrite'), s = t.objectStore('files'), k = s.getAllKeys(); let n = 0;
          k.onsuccess = () => { for (const p of k.result) if (/plab\/runtime/.test(p)) { const g = s.get(p); g.onsuccess = () => { const b = g.result.slice(); b.fill(0xff, 16); s.put(b, p); n += 1; }; } }; t.oncomplete = () => { db.close(); res(n); }; }; })""")
        check('boot: (a kept file is spoilt)', n, 1)
        await D.reload(page)
        await page.ev(MORE)
        out = await command(page, 'r = 40 + 2')
        check('boot: Python starts all the same', ('42' in out, await page.ev('PL.engine.state')), (True, 'ready'))
        size = await until(page, f"{KEPT}.then((k) => {{ const p = Object.keys(k).find((x) => /plab\\/runtime/.test(x)); return p && Object.keys(k).length > 100; }})", 25)
        check('boot: ... and what it compiled is kept anew', size, True)

        # the interpreter has changed since: nothing compiled of its old text is taken for the new one
        check('boot: (a program text of before)', 'interpreter on Python' in await command(page, 'disp(version)'), True)
        end = '  return { manifest, files, missing };'
        now = "  for (const f of files) if (f[0] === 'builtins/core.py') f[1] = f[1].replace('(MATLAB-language interpreter on Python)', '(another since)');\n" + end
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': cdp.changed_worker(f'text.replace({json.dumps(end)}, {json.dumps(now)})')}, session=page.sid)
        await D.reload(page)
        await page.ev(MORE)
        check('boot: a part of the interpreter that has changed since is compiled anew', 'another since' in await command(page, 'disp(version)'), True)
        await D.leave(page, 'boot')
    except BaseException:
        await page.close()
        raise


SECTIONS = {'start': sec_start, 'search': sec_search, 'phone': sec_phone, 'fold': sec_fold, 'guide': sec_guide, 'boot': sec_boot}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))
