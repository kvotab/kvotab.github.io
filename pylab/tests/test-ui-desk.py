#!/usr/bin/env python3
"""pylab.html in a real browser: what the Editor and the desktop do for
whoever writes in them.

- strip: the toolstrip is of one height on its three tabs, so what is under
  it stays where it is, at a desktop's width, a narrow window's and a
  phone's.
- complete: Tab after a name in the Editor completes it (the file's own
  names first, then what the engine knows; fields after a dot), a list
  where there are several, narrowed by typing, taken with Enter or Tab,
  left with Escape; Ctrl+Space opens the list; Tab indents where there is
  nothing to complete, in a comment and in a text file.
- marks: the bracket at the caret and its partner are marked, and a
  block's opening word and its end, where the coloured text has them.
- names: the name the caret rests on is marked wherever it is used, with ticks
  in the strip; F2 gives it another name there, in one step of undo, and says
  what is wrong with a name as it is typed.
- find: Find is case-blind until Match case is pressed, Whole word, every
  match marked and the one the search stands at marked apart, counted,
  stepped through, replaced; the bar fits a phone; the compiled Python has
  it without Replace.
- help: F1 opens Help on the name at the caret, in the Editor and in the
  Command Window.
- kept: a file's unsaved text is kept in the browser's storage and is back
  after a reload, the file on the disk as it was; nothing is kept of a
  file saved, closed without saving or put back; the browser asks before
  leaving only about text that could not be kept.
- zip: a folder downloaded as a ZIP file (written by the browser itself to
  a folder of the test's, read back by Python's zipfile), and a ZIP file
  unpacked from its row's menu.
- status: the status bar's line and column are those of the file shown;
  the engine's dialog says whether the browser keeps the files; the
  browser is asked to keep them at the first save, once.
- undo: after a text the page put in (a line recalled, a file read again)
  undo goes back to that text and no further, and redo comes back from
  there, by the keys and by the browser's Edit menu; the last line emptied
  keeps the line break before it.
- presses: a program's button that is held down while its figure changes
  (a field just left has a callback, a loop draws and writes on the button)
  is pressed all the same.
- asks: what a program asks for when the browser waits for a press (stand-ins
  for it that do): the clipboard, a page, a sound.
- boxes: the box for files opens at the press, and what is chosen there
  comes in: files, a folder, a file to import.
- paper: the browser's own Print has the window in use, whole and nothing
  else, dark on white from a dark page too: a program with its lines
  numbered, the Command Window, a variable with every cell that fits; the
  desktop is afterwards as it was, at a phone's width too; Ctrl/⌘+P is the
  figure's or the published page's own print where one of those is in use.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-desk.py            # every section
    python3 pylab/tests/test-ui-desk.py --jobs 4   # four side by side
    python3 pylab/tests/test-ui-desk.py find kept  # the ones named

Each section has a tab and a storage of its own. Exit status 0 when every
check passes.
"""
import asyncio
import base64
import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import zipfile

from cdp import BASE, Checks, open_page, run_parts, until, wait_engine

check = Checks()
DIR = '/home/user/desktest'
# The Command Window writes in the next animation frame: write what is pending.
OUTPUT = '(() => { const c = PL.app.cmd; if (c.pendingRuns && c.pendingRuns.length) { cancelAnimationFrame(c._raf); c._flush(); } return c.out.textContent; })()'

# What the sections share, in the page: T.
HELPERS = r"""window.T = {
  dir: '/home/user/desktest',
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  doc(name) { return PL.app.docs.find((d) => d.key === `${T.dir}/${name}`); },
  ed(x) { return typeof x === 'string' ? T.doc(x).editor : x; },
  // The page gives an Editor it shows the keyboard in the next frame: what is done before that frame loses
  // the keyboard to it (a find bar opened at once, say), so the helpers let it go by first.
  frames: () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1)))),
  async show(x) {
    const d = typeof x === 'string' ? T.doc(x) : null;
    if (d && PL.app.current !== d) { PL.app.showDoc(d); await T.frames(); }
  },
  async open(name, text) {
    await PL.engine.fs('write', { path: `${T.dir}/${name}`, data: text });
    const d = await PL.app.openFile(`${T.dir}/${name}`);
    await T.frames();
    d.editor.focus();
    return 1;
  },
  // the file's text put back as given, the caret at an offset or after the first place of a text
  async reset(name, text, at) {
    await T.show(name);
    const e = T.ed(name);
    e.value = text;
    e._draw(true);
    return T.caret(name, at);
  },
  async caret(x, at) {
    await T.show(x);
    const e = T.ed(x);
    e.focus();
    const i = typeof at === 'number' ? at : e.value.indexOf(at) + at.length;
    e.ta.setSelectionRange(i, i);
    e._cursor();
    return i;
  },
  // the line the caret is on
  line(x) { const e = T.ed(x); const v = e.value; const p = e.ta.selectionStart; const a = v.lastIndexOf('\n', p - 1) + 1; const b = v.indexOf('\n', p); return v.slice(a, b < 0 ? v.length : b); },
  list() { return [...document.querySelectorAll('.pl-complete [role=option]')].map((r) => [r.children[0].textContent, r.children[1].textContent]); },
  box(elm) { if (!elm) return null; const r = elm.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; },
  // where the coloured text has the characters a..b: [left, top, width, height]
  textBox(x, a, b) {
    const e = T.ed(x);
    const v = e.value;
    const line = v.slice(0, a).split('\n').length - 1;
    const ls = v.lastIndexOf('\n', a - 1) + 1;
    const w = document.createTreeWalker(e.hl.children[line], NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    let at = 0;
    let set = false;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!set && a - ls < at + n.length) { r.setStart(n, a - ls - at); set = true; }
      if (set && b - ls <= at + n.length) { r.setEnd(n, b - ls - at); break; }
      at += n.length;
    }
    return T.box(r);
  },
  marks(x, sel) { return [...T.ed(x).marksEl.querySelectorAll(sel || '*')].map((m) => T.box(m)); },
  // a mark is on a..b when it starts and ends with the letters and its height holds their middle
  on(mark, text) { return !!mark && !!text && Math.abs(mark[0] - text[0]) < 0.8 && Math.abs(mark[2] - text[2]) < 0.8 && mark[1] <= text[1] + text[3] / 2 && mark[1] + mark[3] >= text[1] + text[3] / 2; },
  // the marks of a class, each on the text of a..b of the same number: places as [[a, b], ...]
  marked(x, sel, places) { const m = T.marks(x, sel); return m.length === places.length && places.every((p, i) => T.on(m[i], T.textBox(x, p[0], p[1]))); },
  count() { const c = document.querySelector('.pl-findbar .count'); return c ? c.textContent : null; },
  heading() { const h = PL.app.current && PL.app.current.view.querySelector('h1, h2'); return [PL.app.current && PL.app.current.kind, h ? h.textContent : null]; },
  // a row's menu in the Current Folder, or the folder's own (name null): the labels of its items
  menu(name) {
    const f = PL.app.folder;
    const at = name === null ? f.el : f.table.querySelector(`tr[data-name="${name}"]`);
    if (!at) return null;
    const r = at.getBoundingClientRect();
    at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: name === null ? r.bottom - 6 : r.top + 6 }));
    return [...document.querySelectorAll('.pl-menu [role^=menuitem]')].map((b) => b.textContent);
  },
  pick(label) { const b = [...document.querySelectorAll('.pl-menu [role^=menuitem]')].find((x) => x.textContent === label); if (!b) return false; b.click(); return true; },
  // a name given in Save As, and Save pressed
  async saveAs(text) {
    for (let i = 0; i < 80 && !document.querySelector('.pl-dialog .pl-pick-list'); i++) await T.wait(25);
    const d = document.querySelector('.pl-dialog');
    d.querySelector('input[type=text]').value = text;
    [...d.querySelectorAll('.pl-dfoot button')].find((b) => b.textContent === 'Save').click();
  },
  async bytes(path) { return PL.util.base64Of(new Uint8Array(await PL.engine.fs('read', { path, binary: true }))); },
}; 1"""

# What an earlier run may have left: the test's folder, its open files, what is kept of them, Find's settings.
TIDY = r"""(async () => {
  for (const d of PL.app.docs.filter((x) => x.kind === 'file' || x.kind === 'python')) { if (d.setDirty) d.setDirty(false); await PL.app.closeDoc(d); }
  for (const k of PL.util.store.keys('draft:')) PL.util.store.remove(k);
  PL.util.store.remove('find');
  Object.assign(PL.Editor.findOpts, { matchCase: false, word: false });
  await PL.engine.fs('remove', { path: '/home/user/desktest' }).catch(() => 0);
  if (PL.app.cwd !== '/home/user') await PL.app.runCommand("cd('/home/user')", { silent: true });
  PL.app.folder.refresh();
  await new Promise((r) => setTimeout(r, 700));
  return 1;
})()"""


async def idle(page):
    await until(page, '!PL.engine.busy')
    await asyncio.sleep(0.2)


async def command(page, code):
    await page.ev(f'PL.app.runCommand({json.dumps(code)}).then(() => 1)', timeout=180)
    await idle(page)
    return await page.ev(OUTPUT)


async def vkey(page, key, code=None, vk=0, text='', modifiers=0):
    """A key as a keyboard gives it (Chrome moves nothing without the key code)."""
    for kind in ('keyDown', 'keyUp'):
        await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': key, 'code': code or key, 'windowsVirtualKeyCode': vk,
                                                   'text': text if kind == 'keyDown' else '', 'modifiers': modifiers}, session=page.sid)


SHIFT, CTRL = 8, 2


async def tab(page, modifiers=0):
    await vkey(page, 'Tab', 'Tab', 9, modifiers=modifiers)


async def enter(page, modifiers=0):
    await vkey(page, 'Enter', 'Enter', 13, '\r', modifiers=modifiers)


async def escape(page):
    await vkey(page, 'Escape', 'Escape', 27)


async def down(page):
    await vkey(page, 'ArrowDown', 'ArrowDown', 40)


async def ctrl_space(page):
    await vkey(page, ' ', 'Space', 32, modifiers=CTRL)


async def press(page, selector):
    """A real press of the mouse in the middle of an element."""
    x, y = await page.ev(f"(() => {{ const r = document.querySelector({json.dumps(selector)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
    await page.click(x, y)


async def typed(page, text):
    await page.call('Input.insertText', {'text': text}, session=page.sid)
    await asyncio.sleep(0.05)


async def fresh(**how):
    """A tab with the page, the engine started, the test's leavings gone."""
    page = await open_page(f'{BASE}/pylab.html', own=True, **how)
    page.boxes = []

    async def box(params):
        # (a box of the browser's own would hold the page: answered, and counted)
        page.boxes.append(params.get('type'))
        await page.call('Page.handleJavaScriptDialog', {'accept': True}, session=page.sid)
    page.handlers['Page.javascriptDialogOpening'] = box
    state = await wait_engine(page)
    if state != 'ready':
        await page.close()
        raise RuntimeError(f'the engine did not start: {state}')
    await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
    await idle(page)
    # (Find's choices as the page itself began with them, and what was kept of them: read before they are tidied)
    page.find0 = await page.ev("[PL.util.store.get('find', null), Object.assign({}, PL.Editor.findOpts)]")
    await page.ev(TIDY)
    await page.ev(HELPERS)
    return page


async def leave(page, name):
    try:
        check(f'{name}: no script errors, and no box of the browser\'s own', (page.errors, page.boxes), ([], []))
        await page.ev(TIDY)
    finally:
        await page.close()


async def reload(page):
    await page.ev('window.__before = 1')
    await page.call('Page.reload', {}, session=page.sid)
    for _ in range(100):
        if await page.ev('window.__before') is None:
            break
        await asyncio.sleep(0.1)
    state = await wait_engine(page)
    if state == 'ready':
        # (Python is; the page is when what was open before is open again, and says then which Python it has)
        await until(page, '!!PL.app.versionEl.textContent', 60)
    await idle(page)
    await page.ev(HELPERS)
    return state


# ---- strip --------------------------------------------------------------------------------------
# (own: each tab's strip without the height the page gives it, laid out twice: Safari counts a scroll bar one layout late)
STRIP = """(() => { const s = PL.app.stripEl; const o = { tabs: [], tops: [], cut: [], own: [] };
  const high = () => s.getBoundingClientRect().height;
  for (const k of ['home', 'plots', 'editor']) { PL.app.showStrip(k); o.tabs.push(high()); o.tops.push(PL.app.address.getBoundingClientRect().top); o.cut.push(s.scrollHeight - s.clientHeight); }
  const keep = s.style.minHeight; s.style.minHeight = '';
  for (const k of ['home', 'plots', 'editor']) { PL.app.showStrip(k); s.style.paddingBottom = '9px'; high(); s.style.paddingBottom = ''; o.own.push(high()); }
  s.style.minHeight = keep; PL.app.showStrip('home'); return o; })()"""


async def strip_checks(page, where):
    o = await page.ev(STRIP)
    check(f'strip, {where}: its three tabs are of one height', len(set(o['tabs'])) == 1 and o['tabs'][0] > 40, True) or print('   ', o)
    check(f'strip, {where}: what is under it stays where it is', len(set(o['tops'])), 1)
    check(f'strip, {where}: nothing is cut off at its foot, by a scroll bar or without', o['cut'], [0, 0, 0])
    check(f'strip, {where}: as high as its tallest tab and no higher', abs(o['tabs'][0] - max(o['own'])) < 1, True) or print('   ', o)


async def sec_strip():
    page = await fresh()
    try:
        await strip_checks(page, 'a desktop')
        # one tab made taller than the others (the first of them, so not the last one measured): all three take its
        # height, and give it up with it
        before = (await page.ev(STRIP))['tabs'][0]
        await page.ev("(() => { PL.app.strips.home[0].style.minHeight = '150px'; PL.app.fitStrip(); return 1; })()")
        o = await page.ev(STRIP)
        check('strip: one tab made taller, all three are as tall as it',
              (len(set(o['tabs'])) == 1, o['tabs'][0] > before + 20, abs(o['tabs'][0] - max(o['own'])) < 1, o['own'].index(max(o['own']))), (True, True, True, 0)) or print('   ', o)
        await page.ev("(() => { PL.app.strips.home[0].style.minHeight = ''; PL.app.fitStrip(); return 1; })()")
        check('strip: and as tall as before once it is not', (await page.ev(STRIP))['tabs'][0], before)
        # a small laptop's window: every button of the three tabs in sight, with a program open; an app has one more
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 1280, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await asyncio.sleep(0.6)
        await page.ev("PL.app.newScript('x = 1;'); 1")
        await until(page, "PL.app.current && PL.app.current.kind === 'file'", 5)
        wide = await page.ev("['home', 'plots', 'editor'].map((k) => { PL.app.showStrip(k); return PL.app.stripEl.scrollWidth - PL.app.stripEl.clientWidth; })")
        check('strip: a window of 1280 has room for all of it', (wide, await page.ev('PL.app.appGroup.hidden')), ([0, 0, 0], True))
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 900, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await asyncio.sleep(0.6)
        await strip_checks(page, 'the window made narrow')
    finally:
        await leave(page, 'strip')
    page = await fresh(width=390, height=844, mobile=True)
    try:
        await strip_checks(page, 'a phone')
    finally:
        await leave(page, 'strip, a phone')


# ---- complete -----------------------------------------------------------------------------------
COMP = "sigma = 10; rho = 28;\nzq_one = 1; zq_two = 2;\ny = sin(sigma);\nr = zq_fun(2);\n\n\nfunction out = zq_fun(a)\n    out = a;\nend\n"
AT = COMP.index('\n\nfunction') + 1          # the blank line before the function
NOLIST = "!document.querySelector('.pl-complete')"
LIST = "document.querySelector('.pl-complete') && T.list()"


async def begin(page, text, name='comp.m', src=COMP, at=AT):
    await page.ev(f"T.reset({json.dumps(name)}, {json.dumps(src)}, {at})")
    if text:
        await typed(page, text)


async def sec_complete():
    page = await fresh()
    try:
        await command(page, "clear; zq_ws = 3; st = struct('alpha', 1, 'beta', 2);")
        await page.ev(f"T.open('comp.m', {json.dumps(COMP)})")
        line = "T.line('comp.m')"

        await begin(page, 'zq')
        await tab(page)
        check('complete: Tab after a name puts in what every answer starts with', await until(page, f"{line} === 'zq_'", 4), True)
        await asyncio.sleep(0.3)
        check('complete: and shows no list yet', await page.ev(NOLIST), True)
        await tab(page)
        check("complete: Tab again lists the file's own names first, then the workspace's, each as what it is",
              await until(page, LIST, 4), [['function', 'zq_fun'], ['variable', 'zq_one'], ['variable', 'zq_two'], ['variable', 'zq_ws']])
        box = await page.ev("T.box(document.querySelector('.pl-complete'))")
        at = await page.ev(f"T.textBox('comp.m', {AT}, {AT + 3})")
        check('complete: the list is under the line, at the start of the name', bool(box and at) and abs(box[0] - at[0]) < 3 and at[1] + at[3] - 2 <= box[1] <= at[1] + at[3] + 10, True) or print('   ', box, at)
        await typed(page, 't')
        check('complete: typing narrows the list', await until(page, f"T.list().length === 1 && {LIST}", 4), [['variable', 'zq_two']])
        await enter(page)
        check('complete: Enter takes the one chosen, and adds no line', (await until(page, f"{line} === 'zq_two' && {NOLIST}", 4), await page.ev("T.ed('comp.m').value.split('\\n').length")),
              (True, len(COMP.split('\n'))))
        await page.ev("document.execCommand('undo'); 1")
        check("complete: the browser's undo takes it back", await until(page, f"{line} === 'zq_t'", 4), True)

        await begin(page, 'zq')
        await ctrl_space(page)
        check('complete: Ctrl+Space opens the list and puts nothing in, where Tab would', (len(await until(page, LIST, 4) or []), await page.ev(line)), (4, 'zq'))
        await down(page)
        await down(page)
        check('complete: Down moves the choice', await page.ev("document.querySelector('.pl-complete .is-sel').children[1].textContent"), 'zq_two')
        await tab(page)
        check('complete: Tab takes it too', await until(page, f"{line} === 'zq_two' && {NOLIST}", 4), True)

        await begin(page, 'zq_')
        await ctrl_space(page)
        await until(page, LIST, 4)
        await escape(page)
        check('complete: Escape leaves the list, the text as typed', (await until(page, NOLIST, 4), await page.ev(line)), (True, 'zq_'))
        await ctrl_space(page)
        await until(page, LIST, 4)
        await typed(page, 'x')
        check('complete: a letter nothing starts with closes the list, and nothing is put in', (await until(page, NOLIST, 4), await page.ev(line)), (True, 'zq_x'))
        await begin(page, 'zq_')
        await ctrl_space(page)
        await until(page, LIST, 4)
        await page.ev("T.ed('comp.m').el.dispatchEvent(new Event('scroll')); 1")
        check('complete: the text scrolled closes it', await until(page, NOLIST, 4), True)
        await ctrl_space(page)
        await until(page, LIST, 4)
        await page.ev("T.ed('comp.m').ta.blur(); 1")
        check('complete: and so does leaving the Editor', await until(page, NOLIST, 4), True)

        # a name further along its line, far down the file: the list is at the name, not at the line's start
        deep = ''.join(f'v{k} = {k};\n' for k in range(60)) + COMP
        at = len(deep) - len(COMP) + AT
        await begin(page, 'if true, w = zq_', src=deep, at=at)
        await ctrl_space(page)
        await until(page, LIST, 4)
        box = await page.ev("T.box(document.querySelector('.pl-complete'))")
        name = await page.ev(f"T.textBox('comp.m', {at + 13}, {at + 16})")
        frame = await page.ev("T.box(T.ed('comp.m').el)")
        check('complete: at a name further along a line far down the file, the list is at the name',
              bool(box and name) and abs(box[0] - name[0]) < 3 and (name[1] + name[3] - 2 <= box[1] <= name[1] + name[3] + 10 or name[1] - 10 <= box[1] + box[3] <= name[1] + 2), True) or print('   ', box, name)
        # (the browser itself brings the caret into view, to a whole pixel)
        check('complete: and the name is in view', bool(name and frame) and frame[1] <= name[1] and name[1] + name[3] < frame[1] + frame[3] + 1, True) or print('   ', name, frame)
        await escape(page)

        await begin(page, 'w = linsp')
        await tab(page)
        check('complete: the only answer goes in at once', await until(page, f"{line} === 'w = linspace' && {NOLIST}", 4), True)
        await begin(page, 'w = 1;')
        await tab(page)
        check('complete: Tab indents where no name is before the caret', await until(page, f"{line} === 'w = 1;    '", 4), True)
        await begin(page, 'zzqqxx')
        await tab(page)
        check('complete: and after a name that nothing completes', await until(page, f"{line} === 'zzqqxx    ' && {NOLIST}", 4), True)

        await begin(page, 'v = st.')
        await tab(page)
        check('complete: after a dot, the fields of the variable', await until(page, LIST, 4), [['field', 'alpha'], ['field', 'beta']])
        await down(page)
        await enter(page)
        check('complete: one of them taken', await until(page, f"{line} === 'v = st.beta'", 4), True)
        await begin(page, 'v = st.al')
        await tab(page)
        check('complete: a field begun is finished', await until(page, f"{line} === 'v = st.alpha'", 4), True)

        await begin(page, 'q = si')
        await ctrl_space(page)
        rows = await until(page, LIST, 4) or []
        check("complete: a variable of the file's first as a variable, a function it calls as a function", rows[:2], [['variable', 'sigma'], ['function', 'sin']])
        check('complete: each name once, and none without its kind', (len({r[1] for r in rows}) == len(rows), [r for r in rows if r[0] == 'name']), (True, []))
        await escape(page)

        await begin(page, '% si')
        await tab(page)
        await asyncio.sleep(0.9)
        check('complete: in a comment Tab indents', (await page.ev(line), await page.ev(NOLIST)), ('% si    ', True))
        await ctrl_space(page)
        await asyncio.sleep(0.9)
        check('complete: and Ctrl+Space lists nothing there', await page.ev(NOLIST), True)
        block = '%{\nsi\n%}\nx = 1;\n'
        await begin(page, '', src=block, at=5)
        await tab(page)
        await asyncio.sleep(0.9)
        check('complete: nor in a block comment', (await page.ev(line), await page.ev(NOLIST)), ('si    ', True))

        two = 'a = 1;\nb = 2;\nc = 3;\n'
        await page.ev(f"T.reset('comp.m', {json.dumps(two)}, 0).then(() => {{ T.ed('comp.m').ta.setSelectionRange(0, 10); return 1; }})")
        await tab(page)
        check('complete: Tab on selected lines still indents them', await until(page, "T.ed('comp.m').value === '    a = 1;\\n    b = 2;\\nc = 3;\\n'", 4), True)
        await tab(page, SHIFT)
        check('complete: and Shift+Tab takes the indent back', await until(page, f"T.ed('comp.m').value === {json.dumps(two)}", 4), True)

        note = 'sigma = 1\nsi'
        await page.ev(f"T.open('notes.txt', {json.dumps(note)})")
        await page.ev(f"T.caret('notes.txt', {len(note)})")
        await tab(page)
        await asyncio.sleep(0.6)
        check('complete: a text file has no completion: Tab indents', (await page.ev("T.ed('notes.txt').value"), await page.ev(NOLIST)), (note + '    ', True))
        await page.ev(f"T.reset('notes.txt', {json.dumps(note)}, {len(note)})")
        await ctrl_space(page)
        await asyncio.sleep(0.9)
        check('complete: and Ctrl+Space lists nothing', (await page.ev("T.ed('notes.txt').value"), await page.ev(NOLIST)), (note, True))
    finally:
        await command(page, 'clear')
        await leave(page, 'complete')


# ---- marks --------------------------------------------------------------------------------------
MARK = "x = foo(a, [1 2 3]);\nfor k = 1:3\n    if k > 1\n        y = a(end);   % (not this\n    end\nend\ns = 'a(b';\n"


def span(text, piece, nth=0):
    i = -1
    for _ in range(nth + 1):
        i = text.index(piece, i + 1)
    return [i, i + len(piece)]


async def sec_marks():
    page = await fresh()
    try:
        await page.ev(f"T.open('marks.m', {json.dumps(MARK)})")
        m = "T.marks('marks.m', '.ple-match').length"
        op, cl = span(MARK, '(')[0], span(MARK, ')')[0]
        await page.ev(f"T.caret('marks.m', {op + 1})")
        check('marks: the bracket before the caret and its partner are marked, where the text has them',
              await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([[op, op + 1], [cl, cl + 1]])})", 4), True)
        await page.ev(f"T.caret('marks.m', {cl})")
        check('marks: and from the closing one', await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([[cl, cl + 1], [op, op + 1]])})", 4), True)
        sq, sc = span(MARK, '[')[0], span(MARK, ']')[0]
        await page.ev(f"T.caret('marks.m', {sq})")
        check('marks: the inner pair when the caret is at it', await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([[sq, sq + 1], [sc, sc + 1]])})", 4), True)
        fo, en = span(MARK, 'for'), span(MARK, 'end', 2)
        await page.ev(f"T.caret('marks.m', {fo[0] + 1})")
        check("marks: a block's opening word and its end", await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([fo, en])})", 4), True)
        i1, e1 = span(MARK, 'if'), span(MARK, 'end', 1)
        await page.ev(f"T.caret('marks.m', {e1[1]})")
        check('marks: from the end of the inner block, its own opening word', await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([e1, i1])})", 4), True)
        await page.ev(f"T.caret('marks.m', {span(MARK, 'end')[0] + 1})")
        await asyncio.sleep(0.3)
        check('marks: none for the end that is an index', await page.ev(m), 0)
        await page.ev(f"T.caret('marks.m', {span(MARK, '(not')[0] + 1})")
        await asyncio.sleep(0.3)
        check('marks: none for a bracket in a comment', await page.ev(m), 0)
        await page.ev(f"T.caret('marks.m', {span(MARK, '(b')[0] + 1})")
        await asyncio.sleep(0.3)
        check('marks: nor in quoted text', await page.ev(m), 0)
        await page.ev("T.caret('marks.m', 1)")
        await asyncio.sleep(0.3)
        check('marks: none where the caret is at neither', await page.ev(m), 0)
        await page.ev(f"T.caret('marks.m', {op + 1})")
        await until(page, f'{m} === 2', 4)
        await page.ev(f"(() => {{ T.ed('marks.m').ta.setSelectionRange({op}, {op + 3}); T.ed('marks.m')._cursor(); return 1; }})()")
        await asyncio.sleep(0.3)
        check('marks: none while text is selected', await page.ev(m), 0)
        await page.ev(f"T.caret('marks.m', {op + 1})")
        await until(page, f'{m} === 2', 4)
        await page.ev("PL.app.cmd.focus(); 1")
        check('marks: gone when the Editor is left', await until(page, f'{m} === 0', 4), True)
        await page.ev("T.ed('marks.m').focus(); 1")
        check('marks: and back with it', await until(page, f'{m} === 2', 4), True)
        # typing keeps them right: a letter before the bracket moves both marks with the text
        await page.ev(f"T.caret('marks.m', {op})")
        await typed(page, 'bar')
        check('marks: they follow what is typed', await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([[op + 3, op + 4], [cl + 3, cl + 4]])})", 4), True)
        # far down a long file, scrolled
        long = ''.join(f'v{k} = {k};\n' for k in range(400)) + 'z = max(min(1, 2), 3);\n'
        a, b = span(long, 'max(')[1] - 1, len(long) - 3
        await page.ev(f"T.reset('marks.m', {json.dumps(long)}, {a + 1})")
        await page.ev("T.ed('marks.m').revealLine(401, false); 1")
        check('marks: at their letters far down a scrolled file', await until(page, f"T.marked('marks.m', '.ple-match', {json.dumps([[a, a + 1], [b, b + 1]])})", 4), True)
        seen = await page.ev(f"(() => {{ const e = T.ed('marks.m'); const r = e.el.getBoundingClientRect(); const k = T.marks('marks.m', '.ple-match')[0]; return k[1] >= r.top && k[1] + k[3] <= r.bottom; }})()")
        check('marks: and in view there', seen, True)
        # a file that is no program has none
        await page.ev(f"T.open('notes.txt', {json.dumps('call (this) now' + chr(10))})")
        await page.ev("T.caret('notes.txt', 6)")
        await asyncio.sleep(0.4)
        check('marks: a file that is no program has none', (await page.ev("document.activeElement === T.ed('notes.txt').ta"), await page.ev("T.marks('notes.txt').length")), (True, 0))
        # the compiled Python has none (of a program that compiles: the one above uses a name it never gives a value)
        await page.ev(f"T.reset('marks.m', {json.dumps('a = [1 2 3];' + chr(10) + 'x = max(a(1), min(a));' + chr(10))}, 0)")
        await page.ev("PL.app.save(T.doc('marks.m')).then(() => 1)")
        await page.ev("PL.app.viewPython().then(() => 1)")
        await until(page, "PL.app.current.kind === 'python' && PL.app.current.editor.value.length > 20", 20)
        await page.ev('T.frames()')
        # (the caret at the first place where a program would have a pair marked)
        at = await page.ev("(() => { const e = PL.app.current.editor; const v = e.value; let i = 0; while (i <= v.length && !(PL.lang.matchAt(v, i) || {}).mate) i++; "
                           "if (i > v.length) return -1; e.focus(); e.ta.setSelectionRange(i, i); e._cursor(); return i; })()")
        await asyncio.sleep(0.4)
        check('marks: the compiled Python has none, at a bracket that has a partner',
              (at >= 0, await page.ev("document.activeElement === PL.app.current.editor.ta"), await page.ev("PL.app.current.editor.marksEl.children.length")), (True, True, 0))
    finally:
        await leave(page, 'marks')


# ---- find ---------------------------------------------------------------------------------------
FIND = "Sigma = 1; sigma = 2;\nsigmaX = sigma + Sigma;\n% sigma here\n"


NAMES = '''total = 0;
for k = 1:3
  total = total + half(k);   % total grows
end
s.total = total;
disp('total')
f = @(total) total + 1;

function y = half(x)
%HALF  Half of it.
total = x;
y = total/2;
end
'''


async def sec_names():
    page = await fresh()
    try:
        await page.ev(f"T.open('names.m', {json.dumps(NAMES)})")
        at = [m.start() for m in re.finditer('total', NAMES)]
        script = [at[0], at[1], at[2], at[5]]

        async def rest(offset):
            await page.ev(f"T.caret('names.m', {offset})")
            await asyncio.sleep(0.2)
            return await until(page, "T.ed('names.m')._used && T.marks('names.m', '.ple-use').length", 5)

        check('names: the caret at rest on a variable: it is marked where the script uses it', await rest(at[1] + 2), 4)
        check('names: ... and nowhere else', await page.ev(f"T.marked('names.m', '.ple-use', {json.dumps([[a, a + 5] for a in script])})"), True)
        await until(page, "T.ed('names.m').el.parentElement.querySelector('.ple-bar .tick.is-use') && 1", 5)      # (the strip is there when the text has been checked)
        check('names: a tick in the strip for each line', await page.ev("[...T.ed('names.m').el.parentElement.querySelectorAll('.ple-bar .tick.is-use')].map((t) => t.title.replace(/:.*/, ''))"), ['Line 1', 'Line 3', 'Line 5'])
        await page.ev("[...T.ed('names.m').el.parentElement.querySelectorAll('.ple-bar .tick.is-use')][2].click(); 1")
        check('names: a press on one goes to it, and the marks stay', await page.ev("[T.ed('names.m').ta.selectionStart, T.marks('names.m', '.ple-use').length]"), [at[5], 4])
        await page.ev("T.caret('names.m', 'for ')")
        check('names: gone when the caret goes elsewhere', await until(page, "T.marks('names.m', '.ple-use').length === 0", 3), True)
        check('names: the variable of the same name in the function', await rest(at[-1] + 1), 2)
        check('names: a function: its first line and its call', await rest(NAMES.index('half')), 2)
        await typed(page, 'x')
        check('names: typing takes the marks away at once', await page.ev("T.marks('names.m', '.ple-use').length"), 0)
        await page.ev("T.reset('names.m', " + json.dumps(NAMES) + ", 0)")

        # another name
        async def ask(offset):
            await page.ev(f"T.caret('names.m', {offset})")
            await vkey(page, 'F2', 'F2', 113)
            return await until(page, "document.querySelector('.pl-dialog .pl-dsaid')?.textContent", 5)

        async def put(name):
            await page.ev(f"(() => {{ const i = document.querySelector('.pl-dialog input'); i.value = {json.dumps(name)}; i.dispatchEvent(new Event('input', {{ bubbles: true }})); return 1; }})()")
            return await page.ev("document.querySelector('.pl-dialog .pl-dsaid').textContent")

        check('names: F2: how many places it is about', await ask(at[2] + 5), 'At 4 places in the script.')
        check('names: ... the name to begin with, chosen', await until(page, "(() => { const i = document.activeElement; return i.tagName === 'INPUT' && [i.value, i.selectionStart, i.selectionEnd]; })()", 3), ['total', 0, 5])
        check('names: what is no name', await put('2nd'), 'A name begins with a letter, and has only letters, digits and _ after it.')
        await enter(page)
        check('names: ... is not taken', await page.ev("[document.querySelectorAll('.pl-dialog').length, document.querySelector('.pl-dialog input').getAttribute('aria-invalid')]"), [1, 'true'])
        check('names: a word of the language', await put('while'), 'while is a word of the language.')
        check('names: one that is there', await put('k'), 'There is a k in the script already.')
        check('names: a function of PyLAB’s: said, but let through', await put('cumsum'), 'At 4 places in the script. cumsum is also a function of PyLAB’s: this hides it there.')
        await put('sumOfAll')
        await enter(page)
        await until(page, "!document.querySelector('.pl-dialog')", 3)
        want = NAMES
        for a in reversed(script):
            want = want[:a] + 'sumOfAll' + want[a + 5:]
        check('names: renamed there and nowhere else', await page.ev("T.ed('names.m').value"), want)
        check('names: ... the caret where it was in the name', await page.ev("(() => { const e = T.ed('names.m'); return [T.line(e), e.ta.selectionStart === e.ta.selectionEnd, document.activeElement === e.ta]; })()"), ['  sumOfAll = sumOfAll + half(k);   % total grows', True, True])
        check('names: ... it is said, and which text has the old name', await page.ev("document.querySelector('.pl-toast').textContent"), 'total is sumOfAll now, at 4 places. A text on line 6 has the old name still.')
        await history(page)
        check('names: one step of undo', await page.ev("T.ed('names.m').value"), NAMES)

        # a function, by the button
        await page.ev(f"T.caret('names.m', {NAMES.index('half')})")
        await page.ev("PL.app.showStrip('editor'); [...document.querySelectorAll('.pl-strip button')].find((b) => b.textContent === 'Rename…').click(); 1")
        check('names: the button in the EDITOR tab', await until(page, "document.querySelector('.pl-dialog .pl-dsaid')?.textContent", 5), 'At 2 places in this file.')
        await put('halved')
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].find((b) => b.textContent === 'Rename').click(); 1")
        check('names: a function renamed', await until(page, "T.ed('names.m').value.includes('function y = halved(x)') && T.ed('names.m').value.includes('total + halved(k)')", 3), True)
        await page.ev("PL.app.save(T.doc('names.m')).then(() => PL.app.runCurrent()).then(() => 1)")
        await idle(page)
        check('names: ... and the program runs', (await command(page, 'disp(total)')).rstrip().endswith('3\n>>') or '     3' in (await page.ev(OUTPUT))[-20:], True)

        # what cannot be
        async def refused(offset, name='names.m'):
            await page.ev("document.querySelector('.pl-toast')?.remove(); 1")
            await page.ev(f"T.caret({json.dumps(name)}, {offset})")
            await vkey(page, 'F2', 'F2', 113)
            return await until(page, "document.querySelector('.pl-toast')?.textContent", 5)
        now = await page.ev("T.ed('names.m').value")
        check('names: a function of PyLAB’s own', await refused(now.index('disp') + 1), 'disp is no name of this file’s own: it can change its variables, and the functions that are in it.')
        check('names: no name there', await refused(now.index('1:3')), 'Put the cursor on the name of a variable, or of a function that is in this file.')
        await page.ev("T.open('broken.m', 'a = 1;\\nb = (a;\\n')")
        check('names: a file that cannot be read', (await refused(0, 'broken.m') or '').startswith('Line 2 cannot be read ('), True)
        await page.ev("T.open('main1.m', 'function y = main1(x)\\ny = x;\\nend\\n')")
        await page.ev("T.caret('main1.m', 14)")
        await vkey(page, 'F2', 'F2', 113)
        await until(page, "!!document.querySelector('.pl-dialog input')", 5)
        await put('other')
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].find((b) => b.textContent === 'Rename').click(); 1")
        check('names: the file’s first function: how others call it', await until(page, "document.querySelector('.pl-toast')?.textContent.startsWith('main1 is') && document.querySelector('.pl-toast').textContent", 5), 'main1 is other now, at 1 place. Other programs call it by the file’s name, main1.m, as before.')
        await page.ev("T.open('notes.txt', 'total and total')")
        check('names: not in a text file', await refused(2, 'notes.txt'), 'Only names in a program file (.m) are changed.')
        await leave(page, 'names')
    except BaseException:
        await page.close()
        raise


def places(text, word, case=False, whole=False):
    import re
    pat = re.escape(word)
    if whole:
        pat = r'(?<![A-Za-z0-9_])' + pat + r'(?![A-Za-z0-9_])'
    return [[m.start(), m.end()] for m in re.finditer(pat, text, 0 if case else re.I)]


async def sec_find():
    page = await fresh()
    try:
        await page.ev(f"T.open('find.m', {json.dumps(FIND)})")
        await page.ev("T.caret('find.m', 0)")
        await page.ev("T.ed('find.m').find(); 1")
        check('find: the bar opens with the keyboard in its field', await page.ev("document.activeElement === document.querySelector('.pl-findbar input')"), True)
        check('find: Match case and Whole word are off to begin with', await page.ev("[...document.querySelectorAll('.pl-findbar .pl-findopt')].map((b) => [b.textContent, b.getAttribute('aria-pressed')])"),
              [['Aa', 'false'], ['ab', 'false']])
        await typed(page, 'sigma')
        blind = places(FIND, 'sigma')
        check('find: capitals make no difference', await until(page, "T.count()", 4), f'1 of {len(blind)}')
        check('find: every match is marked where it stands', await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(blind)})", 4), True)
        check('find: the one the search stands at marked apart, and selected in the text',
              (await page.ev(f"T.marked('find.m', '.ple-found.is-at', {json.dumps(blind[:1])})"), await page.ev("[T.ed('find.m').ta.selectionStart, T.ed('find.m').ta.selectionEnd]")), (True, blind[0]))
        await enter(page)
        check('find: Enter goes to the next', (await until(page, f"T.count() === '2 of {len(blind)}'", 4), await page.ev(f"T.marked('find.m', '.ple-found.is-at', {json.dumps(blind[1:2])})")), (True, True))
        await enter(page, SHIFT)
        await enter(page, SHIFT)
        check('find: Shift+Enter back, round the start to the last', await until(page, f"T.count() === '{len(blind)} of {len(blind)}'", 4), True)
        # (without them the browser's own Find opens over this one)
        mod = 4 if await page.ev('PL.util.isMac') else 2
        await vkey(page, 'G', 'KeyG', 71, '', mod | SHIFT)
        back = await until(page, f"T.count() === '{len(blind) - 1} of {len(blind)}'", 4)
        await vkey(page, 'g', 'KeyG', 71, '', mod)
        on = await until(page, f"T.count() === '{len(blind)} of {len(blind)}'", 4)
        await page.ev("T.ed('find.m').ta.focus(); 1")
        await vkey(page, 'F3', 'F3', 114, '', SHIFT)
        text = await until(page, f"T.count() === '{len(blind) - 1} of {len(blind)}'", 4)
        await vkey(page, 'F3', 'F3', 114)
        check("find: Ctrl/⌘+G and F3 step on too, with Shift back: F3 from the text as well", (back, on, text, await until(page, f"T.count() === '{len(blind)} of {len(blind)}'", 4)), (True, True, True, True))
        await page.ev("document.querySelector('.pl-findbar input').focus(); 1")
        # (pressed as a person presses them: a press gives a button the keyboard, which a click made by a script does not)
        await press(page, '.pl-findbar button[title^="Next match"]')
        check('find: the arrow steps on, round the end to the first, the keyboard staying in the field',
              (await until(page, f"T.count() === '1 of {len(blind)}'", 4), await page.ev("document.activeElement === document.querySelector('.pl-findbar input')")), (True, True))
        await press(page, '.pl-findbar .is-matchcase')
        exact = places(FIND, 'sigma', case=True)
        check('find: Match case', (await until(page, f"/ of {len(exact)}$/.test(T.count())", 4), await page.ev(f"T.marked('find.m', '.ple-found', {json.dumps(exact)})")), (True, True))
        check('find: the keyboard stays in the field', await page.ev("document.activeElement === document.querySelector('.pl-findbar input')"), True)
        await page.ev("document.querySelector('.pl-findbar .is-word').click(); 1")
        both = places(FIND, 'sigma', case=True, whole=True)
        check('find: Whole word with it', (await until(page, f"/ of {len(both)}$/.test(T.count())", 4), await page.ev(f"T.marked('find.m', '.ple-found', {json.dumps(both)})")), (True, True))
        await page.ev("document.querySelector('.pl-findbar .is-matchcase').click(); 1")
        word = places(FIND, 'sigma', whole=True)
        check('find: Whole word alone', (await until(page, f"/ of {len(word)}$/.test(T.count())", 4), await page.ev(f"T.marked('find.m', '.ple-found', {json.dumps(word)})")), (True, True))
        check('find: the choice is kept for the next time', await page.ev("[PL.util.store.get('find', null), [...document.querySelectorAll('.pl-findbar .pl-findopt')].map((b) => b.getAttribute('aria-pressed'))]"),
              [{'matchCase': False, 'word': True}, ['false', 'true']])
        # the text changes under the bar
        await page.ev("(() => { const e = T.ed('find.m'); e.replaceRange(e.value.length, e.value.length, 'sigma = 3;\\n'); return 1; })()")
        more = FIND + 'sigma = 3;\n'
        grown = places(more, 'sigma', whole=True)
        check('find: a change of the text is counted and marked', (await until(page, f"/ of {len(grown)}$/.test(T.count())", 4), await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(grown)})", 4)), (True, True))
        # replace
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.focus(); f.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        at = await page.ev("[T.ed('find.m').ta.selectionStart, T.ed('find.m').ta.selectionEnd]")
        await page.ev("(() => { const r = document.querySelectorAll('.pl-findbar input')[1]; r.value = 'tau'; [...document.querySelectorAll('.pl-findbar .pl-btn')].find((b) => b.textContent === 'Replace').click(); return 1; })()")
        one = more[:at[0]] + 'tau' + more[at[1]:]
        check('find: Replace changes the one the search stands at, and goes on', (await until(page, f"T.ed('find.m').value === {json.dumps(one)}", 4), await until(page, f"/ of {len(grown) - 1}$/.test(T.count())", 4)), (True, True))
        await page.ev("[...document.querySelectorAll('.pl-findbar .pl-btn')].find((b) => b.textContent === 'All').click(); 1")
        import re
        every = re.sub(r'(?<![A-Za-z0-9_])sigma(?![A-Za-z0-9_])', 'tau', more, flags=re.I)
        check('find: All changes the rest and says how many', (await until(page, f"T.ed('find.m').value === {json.dumps(every)}", 4), await page.ev("T.count()"), await page.ev("T.marks('find.m', '.ple-found').length")),
              (True, f'{len(grown) - 1} replaced', 0))
        await page.ev("T.ed('find.m').ta.focus(); document.execCommand('undo'); 1")
        check('find: one undo takes All back', await until(page, f"T.ed('find.m').value === {json.dumps(one)}", 4), True)
        await page.ev("T.ed('find.m').find(); 1")
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        await typed(page, 'tau')
        check('find: what was put in is found and marked', await until(page, "T.marks('find.m', '.ple-found').length > 0", 4), True)
        await escape(page)
        check('find: Escape closes the bar, takes the marks away and gives the keyboard back',
              (await until(page, "!document.querySelector('.pl-findbar')", 4), await page.ev("T.marks('find.m', '.ple-found').length"), await page.ev("document.activeElement === T.ed('find.m').ta")), (True, 0, True))
        # nothing found
        await page.ev("T.ed('find.m').find(); 1")
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        await typed(page, 'nothinglikeit')
        check('find: what is not there is said', (await until(page, "T.count() === 'no match'", 4), await page.ev("T.marks('find.m', '.ple-found').length")), (True, 0))
        await escape(page)
        await page.ev("PL.util.store.remove('find'); Object.assign(PL.Editor.findOpts, { matchCase: false, word: false }); 1")
        # a long file: only the matches on show are marked, and those that a scroll brings in
        far = 'needle = 1;\n' + ''.join(f'v{k} = {k};\n' for k in range(600)) + 'needle = needle + 1;\n'
        hits = places(far, 'needle')
        await page.ev(f"T.reset('find.m', {json.dumps(far)}, 0)")
        await page.ev("T.ed('find.m').find(); 1")
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()")
        await typed(page, 'needle')
        check('find: in a long file the matches on show are marked', (await until(page, "T.count() === '1 of 3'", 4), await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(hits[:1])})", 4)), (True, True))
        await page.ev("(() => { const e = T.ed('find.m'); e.el.scrollTop = e.el.scrollHeight; return 1; })()")
        check('find: and those that a scroll brings into view', await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(hits[1:])})", 4), True)
        await escape(page)
        # a whole word that begins inside a match that is none
        lap = 'x = 1; % ab ab a\n'
        await page.ev(f"T.reset('find.m', {json.dumps(lap)}, 0)")
        await page.ev("T.ed('find.m').find(); 1")
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.value = 'ab a'; document.querySelector('.pl-findbar .is-word').click(); return 1; })()")
        hits = places(lap, 'ab a', whole=True)
        check('find: a whole word that begins inside a match that is none', (hits, await until(page, "T.count()", 4), await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(hits)})", 4)), ([[12, 16]], '1 of 1', True))
        await page.ev("document.querySelector('.pl-findbar .is-word').click(); 1")
        await escape(page)
        # a whole word has no letter before it and none after it
        side = 'xab ab abx\n'
        await page.ev(f"T.reset('find.m', {json.dumps(side)}, 0)")
        await page.ev("T.ed('find.m').find(); 1")
        await page.ev("(() => { const f = document.querySelector('.pl-findbar input'); f.value = 'ab'; document.querySelector('.pl-findbar .is-word').click(); return 1; })()")
        hits = places(side, 'ab', whole=True)
        check('find: a whole word has no letter before it and none after it', (hits, await until(page, "T.count()", 4), await until(page, f"T.marked('find.m', '.ple-found', {json.dumps(hits)})", 4)), ([[4, 6]], '1 of 1', True))
        await page.ev("document.querySelector('.pl-findbar .is-word').click(); 1")
        await escape(page)
        # the compiled Python: found and marked, with nothing to replace
        await page.ev(f"T.reset('find.m', {json.dumps(FIND)}, 0)")
        await page.ev("PL.app.save(T.doc('find.m')).then(() => 1)")
        await page.ev("PL.app.viewPython().then(() => 1)")
        await until(page, "PL.app.current.kind === 'python' && PL.app.current.editor.value.length > 20", 20)
        await page.ev('T.frames()')
        await page.ev("PL.app.current.editor.find(); 1")
        await typed(page, 'SIGMA')
        py = await page.ev("PL.app.current.editor.value")
        hits = places(py, 'sigma')
        check('find: the compiled Python is searched too', (len(hits) > 2, await until(page, "T.count()", 4)), (True, f'1 of {len(hits)}'))
        shown = await page.ev(f"(() => {{ const e = PL.app.current.editor; const m = T.marks(e, '.ple-found.is-at'); return m.length === 1 && T.on(m[0], T.textBox(e, {hits[0][0]}, {hits[0][1]})); }})()")
        check('find: its matches marked where they stand, and no Replace there', (shown, await page.ev("document.querySelectorAll('.pl-findbar input').length")), (True, 1))
        await escape(page)
    finally:
        await leave(page, 'find')
    # a phone: the bar inside the window
    page = await fresh(width=390, height=844, mobile=True)
    try:
        # (this tab began after the one above had tidied up: nothing is kept of Find's choices, so these are the page's own)
        check('find: with nothing kept, letter case does not count and parts of words are found', page.find0, [None, {'matchCase': False, 'word': False}])
        await page.ev(f"T.open('find.m', {json.dumps(FIND)})")
        await page.ev("T.ed('find.m').find(); 1")
        await asyncio.sleep(0.3)
        fit = await page.ev("(() => { const all = [document.querySelector('.pl-findbar'), ...document.querySelectorAll('.pl-findbar input, .pl-findbar button')].map((e) => e.getBoundingClientRect()); "
                            "return all.every((r) => r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5); })()")
        check('find, a phone: the bar and all that is in it are inside the window', fit, True)
        wide = await page.ev("[...document.querySelectorAll('.pl-findbar input')].map((i) => i.getBoundingClientRect().width)")
        check('find, a phone: its two fields are wide enough to type in, on rows of their own', (len(wide), all(w >= 100 for w in wide)), (2, True))
        await escape(page)
    finally:
        await leave(page, 'find, a phone')


# ---- help ---------------------------------------------------------------------------------------
async def f1(page):
    await vkey(page, 'F1', 'F1', 112)


async def sec_help():
    page = await fresh()
    try:
        src = 'z = linspace(0, 1);\n\ny = cumsum(z);\n'
        await page.ev(f"T.open('help.m', {json.dumps(src)})")
        await page.ev(f"T.caret('help.m', {src.index('linspace') + 3})")
        await f1(page)
        check('help: F1 in the Editor opens Help on the name the caret is in', await until(page, "T.heading()[0] === 'help' && T.heading()[1] === 'linspace'", 8), True)
        await page.ev(f"T.caret('help.m', {src.index('cumsum') + 6})")
        await f1(page)
        check('help: and on the one it is just after', await until(page, "T.heading()[1] === 'cumsum'", 8), True)
        await page.ev(f"(() => {{ PL.app.showDoc(T.doc('help.m')); const e = T.ed('help.m'); e.focus(); e.ta.setSelectionRange({src.index('cumsum') + 3}, {src.index('cumsum') + 6}); return 1; }})()")
        await f1(page)
        check('help: on what is selected, where it is a name (the sum of cumsum)', await until(page, "T.heading()[1] === 'sum'", 8), True)
        await page.ev(f"T.caret('help.m', {src.index(chr(10) + chr(10)) + 1})")
        await f1(page)
        check('help: with no name at the caret, Help\'s first page', await until(page, "T.heading()[0] === 'help' && T.heading()[1] === 'PyLAB'", 8), True)
        await page.ev(f"(() => {{ PL.app.showDoc(T.doc('help.m')); T.caret('help.m', {src.index('0, 1') + 3}); return 1; }})()")
        await f1(page)
        check('help: with no name there, but within the parentheses of a call, the function called', await until(page, "T.heading()[1] === 'linspace'", 8), True)
        # the Command Window
        await page.ev("PL.app.cmd.focus(); PL.app.cmd.setLine('trapz(xs'); 1")
        await f1(page)
        check('help: on a variable among the inputs being typed too', await until(page, "T.heading()[1] === 'trapz'", 8), True)
        await page.ev("PL.app.cmd.focus(); PL.app.cmd.setLine('plot(xs, cumsum'); 1")
        await f1(page)
        check('help: ... and on a function among them, that one', await until(page, "T.heading()[1] === 'cumsum'", 8), True)
        await page.ev("PL.app.cmd.focus(); PL.app.cmd.setLine('q = meshgrid'); 1")
        await f1(page)
        check('help: F1 in the Command Window, on the name typed', await until(page, "T.heading()[1] === 'meshgrid'", 8), True)
        await page.ev("PL.app.cmd.focus(); PL.app.cmd.setLine(''); 1")
        await command(page, "disp('see also trapz here')")
        await page.ev("""(() => { const out = PL.app.cmd.out; const w = document.createTreeWalker(out, NodeFilter.SHOW_TEXT); let hit = null;
          for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.lastIndexOf('trapz'); if (i >= 0) hit = [n, i]; }
          const r = document.createRange(); r.setStart(hit[0], hit[1]); r.setEnd(hit[0], hit[1] + 5); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); PL.app.cmd.ta.focus({ preventScroll: true }); return String(s); })()""")
        await f1(page)
        check('help: and on a name selected in its output', await until(page, "T.heading()[1] === 'trapz'", 8), True)
        await page.ev("window.getSelection().removeAllRanges(); PL.app.cmd.focus(); PL.app.cmd.setLine(''); 1")
        await f1(page)
        check('help: with nothing typed, Help\'s first page', await until(page, "T.heading()[1] === 'PyLAB'", 8), True)
        # (the row whose key is F1 and nothing else: F10, F11 and F12 begin with it too)
        await page.ev("PL.app.openHelp('topic:keys'); 1")
        await until(page, "!!PL.app.current.view.querySelector('.pl-keys, table')", 6)
        keys = await page.ev("(() => { const rows = [...PL.app.current.view.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent.trim())); "
                             "return [rows.some((r) => r[0] === 'F1' && /Help/.test(r[1] || '')), rows.some((r) => r[0] === 'Tab' && /Editor/.test(r[1] || ''))]; })()")
        check('help: the keys\' table has F1 and the Editor\'s Tab', keys, [True, True])
    finally:
        await leave(page, 'help')


# ---- kept ---------------------------------------------------------------------------------------
KEPT = "PL.util.store.keys('draft:').map((k) => [k.slice(6 + T.dir.length + 1), (PL.util.store.get(k, {}).text || '').length]).sort()"
LEAVE = "(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; })()"


async def sec_kept():
    page = await fresh()
    try:
        a0, b0 = 'a = 1;\n', 'b = 2;\n'
        await page.ev(f"T.open('a.m', {json.dumps(a0)})")
        await page.ev(f"T.open('b.m', {json.dumps(b0)})")
        await asyncio.sleep(0.7)
        check('kept: nothing is kept of a file as it is on the disk', await page.ev(KEPT), [])
        await page.ev("T.caret('a.m', T.ed('a.m').value.length)")
        await typed(page, 'more = 2;')
        a1 = a0 + 'more = 2;'
        check('kept: what is typed is kept a moment later', await until(page, f"JSON.stringify({KEPT}) === {json.dumps(json.dumps([['a.m', len(a1)]], separators=(',', ':')))}", 4), True)
        check('kept: with the text as the Editor has it', await page.ev("PL.util.store.get('draft:' + T.dir + '/a.m', {}).text"), a1)
        check('kept: the browser is not asked to hold the page back', await page.ev(LEAVE), False)
        await typed(page, ' % and more')
        a1 += ' % and more'
        check('kept: a page put away keeps the text at once', await page.ev(f"(() => {{ window.dispatchEvent(new Event('pagehide')); return {KEPT}; }})()"), [['a.m', len(a1)]])
        check('kept: the engine starts again after a reload', await reload(page), 'ready')
        await until(page, "!!(T.doc('a.m') && T.doc('b.m'))", 10)
        check('kept: the text is back, marked as not saved', await page.ev("[T.ed('a.m').value, T.doc('a.m').dirty, T.doc('a.m').tab.classList.contains('is-dirty')]"), [a1, True, True])
        check('kept: the other file as it was', await page.ev("[T.ed('b.m').value, T.doc('b.m').dirty]"), [b0, False])
        check('kept: the file on the disk is as it was saved', await page.ev("PL.engine.fs('read', { path: T.dir + '/a.m' })"), a0)
        check('kept: and the Command Window says so', 'a.m is open as you left it, with changes that are not saved yet.' in (await page.ev(OUTPUT)), True)
        check('kept: no box of the browser\'s came up on the way', page.boxes, [])
        # put back by hand: nothing is kept
        await page.ev(f"(() => {{ const e = T.ed('a.m'); e.replaceRange({len(a0)}, e.value.length, ''); return 1; }})()")
        check('kept: the text put back as the file has it, nothing is kept', (await until(page, f"({KEPT}).length === 0", 4), await page.ev("T.doc('a.m').dirty")), (True, False))
        # saved: nothing is kept
        await page.ev("T.caret('a.m', T.ed('a.m').value.length)")
        await typed(page, 'c = 3;')
        await until(page, f"({KEPT}).length === 1", 4)
        await page.ev("PL.app.save(T.doc('a.m')).then(() => 1)")
        check('kept: saved, nothing is kept', (await until(page, f"({KEPT}).length === 0", 4), await page.ev("PL.engine.fs('read', { path: T.dir + '/a.m' })")), (True, a0 + 'c = 3;'))
        # closed without saving: nothing is kept
        await page.ev("T.caret('b.m', T.ed('b.m').value.length)")
        await typed(page, 'd = 4;')
        await until(page, f"({KEPT}).length === 1", 4)
        await page.ev("PL.app.closeDoc(T.doc('b.m')); 1")
        await until(page, "[...document.querySelectorAll('.pl-dialog .pl-dfoot button')].some((b) => b.textContent === 'Don\\u2019t save')", 4)
        await page.ev("[...document.querySelectorAll('.pl-dialog .pl-dfoot button')].find((b) => b.textContent === 'Don\\u2019t save').click(); 1")
        check('kept: closed without saving, nothing is kept', (await until(page, f"({KEPT}).length === 0 && !T.doc('b.m')", 4), await page.ev("PL.engine.fs('read', { path: T.dir + '/b.m' })")), (True, b0))
        # renamed with text that is not saved: what is kept goes by the new name at once, and by the old no longer
        r0 = 'r = 0;\n'
        await page.ev(f"T.open('r0.m', {json.dumps(r0)})")
        await page.ev("T.caret('r0.m', T.ed('r0.m').value.length)")
        await typed(page, 'r = 5;')
        await until(page, f"({KEPT}).length === 1", 4)
        got = await page.ev("PL.engine.fs('rename', { from: T.dir + '/r0.m', to: T.dir + '/r1.m' }).then(() => { PL.app.fileRenamed(T.dir + '/r0.m', T.dir + '/r1.m'); return " + KEPT + "; })")
        check('kept: a file renamed has its text kept by the new name at once, and by the old no longer', (got, await page.ev("[!!T.doc('r0.m'), T.doc('r1.m').dirty]")), ([['r1.m', len(r0) + 6]], [False, True]))
        # saved under another name: the new file has the text, the old one what was saved, and nothing is kept by either name
        await page.ev("(() => { window.__as = PL.app.saveAs(T.doc('r1.m')); return 1; })()")
        await page.ev("T.saveAs('r2.m')")
        await page.ev("window.__as.then(() => 1)")
        check('kept: saved under another name, nothing is kept by either name',
              (await until(page, f"({KEPT}).length === 0", 4), await page.ev("Promise.all([PL.engine.fs('read', { path: T.dir + '/r1.m' }), PL.engine.fs('read', { path: T.dir + '/r2.m' })])"),
               await page.ev("[!!T.doc('r1.m'), T.doc('r2.m').dirty]")), (True, [r0, r0 + 'r = 5;'], [False, False]))
        await page.ev("PL.app.closeDoc(T.doc('r2.m')).then(() => 1)")
        # two files with text kept, one of them gone from the disk meanwhile, the other not in the list of open files
        await page.ev(f"T.open('b.m', {json.dumps(b0)})")
        await page.ev(f"T.open('c.m', {json.dumps('c = 0;' + chr(10))})")
        for name in ('a.m', 'b.m', 'c.m'):
            await page.ev(f"T.caret('{name}', T.ed('{name}').value.length)")
            await typed(page, 'x = 9;')
        await until(page, f"({KEPT}).length === 3", 4)
        await page.ev("PL.engine.fs('remove', { path: T.dir + '/c.m' }).then(() => 1)")
        await page.ev("(() => { const o = PL.util.store.get('open', {}); o.files = (o.files || []).filter((p) => !p.endsWith('/b.m')); PL.util.store.set('open', o); PL.app.saveDocs = () => {}; return 1; })()")
        await asyncio.sleep(0.6)
        await reload(page)
        await until(page, "!!(T.doc('a.m') && T.doc('b.m'))", 10)
        check('kept: two files are back with their text, the one not in the list of open files too',
              await page.ev("[T.ed('a.m').value, T.doc('a.m').dirty, T.ed('b.m').value, T.doc('b.m').dirty]"), [a0 + 'c = 3;x = 9;', True, b0 + 'x = 9;', True])
        # (what was not saved of a file is all there is of it, when the file has gone meanwhile)
        check('kept: and so is the text of a file gone from the disk', (await until(page, "!!T.doc('c.m')", 6), await page.ev("[T.ed('c.m').value, T.doc('c.m').dirty]"), await page.ev(KEPT)),
              (True, ['c = 0;\nx = 9;', True], [['a.m', len(a0) + 12], ['b.m', len(b0) + 6], ['c.m', 13]]))
        said = await page.ev(OUTPUT)
        check('kept: the Command Window names all three', any(f'{a}.m, {b}.m and {c}.m are open as you left them, with changes that are not saved yet.' in said for a, b, c in ('abc', 'acb')), True)
        await page.ev("PL.app.save(T.doc('c.m')).then(() => PL.app.closeDoc(T.doc('c.m'))).then(() => 1)")
        # what is kept is the file's own text by now: not a change
        await page.ev("PL.engine.fs('write', { path: T.dir + '/b.m', data: T.ed('b.m').value }).then(() => 1)")
        await asyncio.sleep(0.6)
        await reload(page)
        await until(page, "!!(T.doc('a.m') && T.doc('b.m'))", 10)
        check('kept: text that the file has by now is no change, and is kept no longer', (await page.ev("[T.doc('b.m').dirty, T.doc('a.m').dirty]"), await page.ev(KEPT)), ([False, True], [['a.m', len(a0) + 12]]))
        # too long to keep: the browser is asked to hold the page back, and no older text stands in its place
        await page.ev("(() => { const e = T.ed('a.m'); e.value = 'q = 1;\\n'.repeat(150000); T.doc('a.m').setDirty(true); return e.value.length; })()")
        await until(page, f"({KEPT}).length === 0", 10)       # (150,000 lines are drawn first: a second or two in Safari)
        check('kept: a text too long is not kept, and no older text in its place', await page.ev(KEPT), [])
        check('kept: then the browser is asked before the page is left', await page.ev(LEAVE), True)
        await page.ev(f"(() => {{ const e = T.ed('a.m'); e.value = {json.dumps(a0)}; T.doc('a.m').setDirty(true); return 1; }})()")
        check('kept: short again, it is kept again', (await until(page, f"({KEPT}).length === 1", 4), await page.ev(LEAVE)), (True, False))
        # a storage that takes nothing
        await page.ev("(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).includes('draft:')) throw new DOMException('full', 'QuotaExceededError'); return window.__set.call(this, k, v); }; return 1; })()")
        await page.ev("T.caret('a.m', T.ed('a.m').value.length)")
        await typed(page, 'y = 1;')
        await asyncio.sleep(0.8)
        check('kept: a storage that is full: nothing kept, and the browser asked before leaving', (await page.ev(KEPT), await page.ev(LEAVE)), ([], True))
        await page.ev("Storage.prototype.setItem = window.__set; 1")
        check('kept: no script error from it', page.errors, [])
    finally:
        await leave(page, 'kept')


# ---- zip ----------------------------------------------------------------------------------------
async def sec_zip():
    page = await fresh()
    tmp = tempfile.mkdtemp(prefix='pylab-desk-')
    try:
        blob = bytes(range(256)) * 40
        big = 'the same line again and again\n' * 10000
        files = {'a.m': b'a = 1;\n', 'sub/b.txt': 'räksmörgås\n'.encode(), 'sub/deep/c.bin': blob, 'big.txt': big.encode(), 'åäö ☃.txt': b'snow\n'}
        for name, data in files.items():
            await page.ev(f"PL.engine.fs('write', {{ path: T.dir + '/pack/' + {json.dumps(name)}, data: Array.from(atob('{base64.b64encode(data).decode()}'), (c) => c.charCodeAt(0)), binary: true }}).then(() => 1)")
        await page.ev("PL.engine.fs('mkdir', { path: T.dir + '/pack/empty' }).then(() => 1)")
        await page.ev("PL.app.folder.show(T.dir).then(() => 1)")
        rows = await page.ev("T.menu('pack')")
        await escape(page)
        check('zip: a folder\'s row has Download as ZIP, and no Download', ('Download as ZIP' in rows, 'Download' in rows), (True, False)) or print('   ', rows)
        await page.ev("PL.app.folder.show(T.dir + '/pack').then(() => 1)")
        rows = await page.ev("T.menu('a.m')")
        await escape(page)
        check('zip: a file\'s row has Download, and the folder\'s own item', ('Download' in rows, 'Download as ZIP' in rows, 'Download this folder as ZIP' in rows, 'Unpack here' in rows), (True, False, True, False)) or print('   ', rows)
        rows = await page.ev("T.menu(null)")
        await escape(page)
        check('zip: the folder\'s own menu has Download this folder as ZIP', 'Download this folder as ZIP' in (rows or []), True) or print('   ', rows)
        # the browser itself writes the file, into a folder of the test's
        await page.downloads(tmp)
        await page.ev("PL.app.folder.show(T.dir).then(() => 1)")
        await page.ev("T.menu('pack')")
        check('zip: the item is there to press', await page.ev("T.pick('Download as ZIP')"), True)
        got = os.path.join(tmp, 'pack.zip')
        for _ in range(150):
            if os.path.exists(got) and zipfile.is_zipfile(got):
                break
            await asyncio.sleep(0.1)
        check('zip: the browser writes pack.zip', os.path.exists(got), True)
        said = await page.ev("(document.querySelector('.pl-toast') || {}).textContent || ''")
        check('zip: and the page says what it holds', said.startswith(f'pack.zip: {len(files)} files, '), True) or print('   ', said)
        raw = open(got, 'rb').read() if os.path.exists(got) else b''
        z = zipfile.ZipFile(io.BytesIO(raw)) if raw else None
        if z:
            check('zip: Python reads it, every checksum right', z.testzip(), None)
            names = sorted(i.filename for i in z.infolist())
            check('zip: its entries are the folder\'s files under its name, an empty folder too', names, sorted(['pack/' + n for n in files] + ['pack/empty/']))
            check('zip: each file with its own bytes', {n: z.read('pack/' + n) == d for n, d in files.items()}, {n: True for n in files})
            kinds = {i.filename: i.compress_type for i in z.infolist()}
            check('zip: what shrinks is deflated, and the file is far smaller for it', (kinds['pack/big.txt'], len(raw) < len(big) // 20), (zipfile.ZIP_DEFLATED, True))
            now = time.time()
            ages = [abs(now - time.mktime(i.date_time + (0, 0, -1))) for i in z.infolist()]
            check('zip: the entries carry the files\' times', max(ages) < 3600, True) or print('   ', ages)
        # the same through unzip, from the row's menu, into another folder
        await page.ev(f"PL.engine.fs('write', {{ path: T.dir + '/out/pack.zip', data: Array.from(atob('{base64.b64encode(raw).decode()}'), (c) => c.charCodeAt(0)), binary: true }}).then(() => 1)")
        await page.ev("PL.app.folder.show(T.dir + '/out').then(() => 1)")
        rows = await page.ev("T.menu('pack.zip')")
        check('zip: a ZIP file\'s row has Unpack here', 'Unpack here' in (rows or []), True) or print('   ', rows)
        await page.ev("T.pick('Unpack here')")
        await idle(page)
        await until(page, "PL.engine.fs('exists', { path: T.dir + '/out/pack/sub/deep/c.bin' })", 10)
        back = {n: await page.ev(f"T.bytes(T.dir + '/out/pack/' + {json.dumps(n)})") for n in files}
        check('zip: unpacked into that folder, each file with its bytes', {n: base64.b64decode(b or '') == files[n] for n, b in back.items()}, {n: True for n in files})
        check('zip: the empty folder too', await page.ev("PL.engine.fs('exists', { path: T.dir + '/out/pack/empty' })"), 'dir')
        check('zip: and the Current Folder shows what came out', await until(page, "!!PL.app.folder.table.querySelector('tr[data-name=\"pack\"]')", 6), True)
        # what is no text is not opened in the Editor
        await page.ev("PL.app.folder.table.querySelector('tr[data-name=\"pack.zip\"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 1")
        await asyncio.sleep(0.5)
        check('zip: a double-click on a ZIP file says how to unpack it, and opens nothing',
              (await page.ev("(document.querySelector('.pl-toast') || {}).textContent"), await page.ev("PL.app.docs.filter((d) => d.kind === 'file').length")),
              ('pack.zip is a ZIP file: right-click it and choose Unpack here.', 0))
        opened = await page.ev("PL.app.openFile(T.dir + '/pack/sub/deep/c.bin').then((d) => [d === null, (document.querySelector('.pl-toast') || {}).textContent, PL.app.docs.filter((x) => x.kind === 'file').length])")
        check('zip: a file that is no text is not opened in the Editor, and the page says so', opened, [True, 'c.bin is not a text file, so the Editor does not open it.', 0])
        opened = await page.ev("PL.app.openFile(T.dir + '/pack/sub/b.txt').then((d) => [!!d, d && d.editor.value])")
        check('zip: a text file with letters outside ASCII is', opened, [True, 'r\u00e4ksm\u00f6rg\u00e5s\n'])
        # asked twice at once: packed once
        n = await page.ev("""(async () => { const dl = PL.util.download; let n = 0; PL.util.download = () => { n += 1; };
          const one = PL.app.downloadFolder(T.dir + '/pack'); const two = PL.app.downloadFolder(T.dir + '/pack'); await two;
          const said = (document.querySelector('.pl-toast') || {}).textContent; await one; PL.util.download = dl; return [n, said]; })()""")
        check('zip: asked again while it packs, it packs once and says so', n, [1, 'A folder is being packed already.'])
        check('zip: the status bar is cleared afterwards', await page.ev("PL.app.statusText.textContent"), '')
    finally:
        try:
            await page.downloads(None)
        except Exception:
            pass
        shutil.rmtree(tmp, ignore_errors=True)
        await leave(page, 'zip')


# ---- status -------------------------------------------------------------------------------------
async def sec_status():
    page = await fresh()
    try:
        caret = "PL.app.caretEl.textContent"
        check('status: no line and column with no file shown', await page.ev(caret), '')
        await page.ev("""(() => { const st = navigator.storage; window.__kept = { asked: 0, has: false, st };   // (st held on to: Safari drops what is set on it with its next garbage)
          st.persisted = () => Promise.resolve(window.__kept.has); st.persist = () => { window.__kept.asked += 1; return Promise.resolve(false); }; return 1; })()""")
        await page.ev("T.open('one.m', 'a = 1;\\nb = 2;\\nc = 3;\\n')")
        check('status: a file opened shows them at once', await page.ev(caret), 'Ln 1, Col 1')
        await page.ev("T.caret('one.m', 'b = ')")
        check('status: they follow the caret', await until(page, f"{caret} === 'Ln 2, Col 5'", 4), True)
        await page.ev("T.open('two.m', 'x = 1;\\n')")
        check('status: another file shown, its own', await page.ev(caret), 'Ln 1, Col 1')
        await page.ev("PL.app.showDoc(T.doc('one.m')); 1")
        check('status: and back', await page.ev(caret), 'Ln 2, Col 5')
        await page.ev("PL.app.openHelp(); 1")
        check('status: none for Help', await until(page, f"{caret} === ''", 4), True)
        await page.ev("PL.app.showDoc(T.doc('two.m')); PL.app.closeDoc(T.doc('two.m')); 1")
        await asyncio.sleep(0.3)
        check('status: a file closed, those of the one shown in its place (or none)', await page.ev(f"[{caret}, PL.app.current && PL.app.current.kind]") in (['Ln 2, Col 5', 'file'], ['', 'help']), True)
        # the browser asked to keep the files: at the first save, once
        check('status: the browser is not asked to keep the files before anything is saved', await page.ev("window.__kept.asked"), 0)
        await page.ev("PL.app.showDoc(T.doc('one.m')); T.caret('one.m', 0)")
        await typed(page, '% ')
        await page.ev("PL.app.save(T.doc('one.m')).then(() => 1)")
        await asyncio.sleep(0.3)
        check('status: it is asked at the first save', await page.ev("window.__kept.asked"), 1)
        await typed(page, '% ')
        await page.ev("PL.app.save(T.doc('one.m')).then(() => 1)")
        await asyncio.sleep(0.3)
        check('status: and not again', await page.ev("window.__kept.asked"), 1)
        await page.ev("PL.app._askedToKeep = false; window.__kept.has = true; 1")
        await typed(page, '% ')
        await page.ev("PL.app.save(T.doc('one.m')).then(() => 1)")
        await asyncio.sleep(0.3)
        check('status: nor where the browser keeps them already', await page.ev("window.__kept.asked"), 1)
        await page.ev("window.__kept.has = false; 1")
        # the engine's dialog, in a browser that may clear them, in one that has promised not to, and in Safari
        async def dialog(safari, promised):
            await page.ev(f"PL.keeping.sevenDays = () => {json.dumps(safari)}; window.__kept.has = {json.dumps(promised)}; PL.app.engineInfo(); 1")
            told = await until(page, "(() => { const d = document.querySelector('.pl-dialog'); return d && /Your files live in this browser/.test(d.textContent) && /short of room|keeps them|deletes them/.test(d.textContent) && d.textContent; })()", 8) or ''
            await page.ev("[...document.querySelectorAll('.pl-dialog .pl-dfoot button')].find((b) => b.textContent === 'Close').click(); 1")
            await until(page, "!document.querySelector('.pl-dialog')", 4)
            return told

        check('status: that it is Safari is told by the browser', await page.ev("PL.keeping.sevenDays() === (/^Apple/.test(navigator.vendor) && !PL.offline.installed())"), True)
        told = await dialog(False, False)
        check('status: the engine\'s dialog says the files may be cleared, and how to copy them', 'A browser short of room may clear them: Download this folder as ZIP' in told, True) or print('   ', told[-300:])
        told = await dialog(False, True)
        check('status: or that the browser keeps them', 'The browser keeps them until this site’s data is cleared.' in told, True) or print('   ', told[-300:])
        told = await dialog(True, True)
        check('status: or, whatever it has promised, that Safari deletes them, and how to back them up', 'Safari deletes them when you have not used PyLAB for seven days of browsing: Files and Storage makes a backup of them.' in told, True) or print('   ', told[-300:])
    finally:
        await leave(page, 'status')


# ---- undo ---------------------------------------------------------------------------------------
async def history(page, redo=False, menu=False):
    """Ctrl/⌘+Z (redo: with Shift) with the browser's own undo behind it; or the Edit menu's, which comes without that
    key (here behind one that the page has no use for)."""
    if menu:
        key = {'key': 'F7', 'code': 'F7', 'windowsVirtualKeyCode': 118}
    else:
        key = {'key': 'Z' if redo else 'z', 'code': 'KeyZ', 'windowsVirtualKeyCode': 90, 'modifiers': (4 if await page.ev('PL.util.isMac') else CTRL) | (SHIFT if redo else 0)}
    await page.call('Input.dispatchKeyEvent', {'type': 'rawKeyDown', **key, 'commands': ['redo' if redo else 'undo']}, session=page.sid)
    await page.call('Input.dispatchKeyEvent', {'type': 'keyUp', **key}, session=page.sid)
    await asyncio.sleep(0.12)


async def undone(page, field, put, then, menu):
    """A field that holds a text put in, and something typed to it since: undo three times, redo four."""
    got = [await page.ev(f'{field}.value')]
    for redo in (False, False, False, True, True, True, True):
        await history(page, redo, menu)
        got.append(await page.ev(f'{field}.value'))
    # (what the menu's undo was refused, Safari has first among the things to redo: so the text typed may be some steps away)
    return (got[0], got[1:4], set(got[4:]) <= {put, then}, got[7]) == (then, [put] * 3, True, then) or got


async def sec_undo():
    page = await fresh()
    try:
        await command(page, 'q1 = 1;')
        for menu in (False, True):
            how = "the browser's Edit menu" if menu else 'the keys'
            await page.ev("PL.app.cmd.setLine(''); PL.app.cmd.ta.focus(); 1")
            await typed(page, 'q')
            await vkey(page, 'ArrowUp', 'ArrowUp', 38)
            await typed(page, '%')
            check(f'undo: a line recalled in the Command Window and typed to, {how}: undo goes back to the line and no further, redo from there',
                  await undone(page, 'PL.app.cmd.ta', 'q1 = 1;', 'q1 = 1;%', menu))
        await page.ev("PL.app.cmd.setLine(''); 1")
        await page.ev("T.open('u.m', 'a = 1;\\nb = 2;\\n')")
        for menu in (False, True):
            how = "the browser's Edit menu" if menu else 'the keys'
            await page.ev("T.reset('u.m', '', 0)")     # (a step made in an empty field is the one that garbles what comes after)
            await typed(page, 'ab')
            await page.ev("T.reset('u.m', 'c = 3;\\nd = 4;\\ne = 5;\\n', 'd = 4;')")
            await typed(page, '%')
            check(f'undo: a file that was empty, read again in the Editor and typed to, {how}: the same',
                  await undone(page, "T.ed('u.m').ta", 'c = 3;\nd = 4;\ne = 5;\n', 'c = 3;\nd = 4;%\ne = 5;\n', menu))
        await page.ev("T.reset('u.m', 'a = 1;\\n% ', 9)")
        await page.ev("T.ed('u.m').commentLines(false); 1")
        now = await page.ev("T.ed('u.m').value")
        await history(page)
        check('undo: the last line emptied, the line break before it stays; undo puts its text back', (now, await page.ev("T.ed('u.m').value")), ('a = 1;\n', 'a = 1;\n% '))
    finally:
        await leave(page, 'undo')


# ---- presses ------------------------------------------------------------------------------------
async def middle(page, selector, text):
    """The middle of the element there with that text, in the page."""
    return await until(page, f"(() => {{ const b = [...document.querySelectorAll({json.dumps(selector)})].find((x) => x.textContent.trim() === {json.dumps(text)} && x.getClientRects().length); "
                             "if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()", 8)


async def hold(page, at, secs=0.15):
    """A press as a hand makes it: down for a moment."""
    await page.mouse('mouseMoved', *at)
    await page.mouse('mousePressed', *at)
    await asyncio.sleep(secs)
    await page.mouse('mouseReleased', *at)


async def sec_presses():
    page = await fresh()
    try:
        await command(page, "f = figure('Name', 'Presses', 'Position', [260 260 340 170]); "
                            "t = uicontrol(f, 'Style', 'text', 'String', 'nothing yet', 'Position', [20 130 200 22]); "
                            "e = uicontrol(f, 'Style', 'edit', 'String', '', 'Position', [20 90 120 26], 'Callback', @(s, ~) set(t, 'String', ['field ' s.String])); "
                            "b = uicontrol(f, 'Style', 'pushbutton', 'String', 'Press', 'Position', [20 40 120 26], 'Callback', @(s, ~) disp(['pressed with ' t.String])); "
                            "c = uicontrol(f, 'Style', 'checkbox', 'String', 'Tick', 'Position', [180 40 120 26], 'Callback', @(s, ~) fprintf('ticked %d\\n', s.Value)); drawnow")
        field = await until(page, "(() => { const i = document.querySelector('.pl-uictl input[type=text], input.pl-uictl[type=text]'); if (!i) return null; const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()", 8)
        for text, name, want in (('one', 'Press', 'pressed with field one'), ('two', 'Tick', 'ticked 1')):
            await page.click(*field)
            await page.ev("document.activeElement.select && document.activeElement.select(); 1")
            await typed(page, text)
            await hold(page, await middle(page, '.pl-uictl, .pl-uictl *', name))
            check(f'presses: a field left by the press of {name}: its callback runs, and then the one of {name}',
                  (bool(await until(page, f"{OUTPUT}.includes({json.dumps(want)})", 8)), await page.ev(f"[...document.querySelectorAll('.pl-uictl')].some((x) => x.textContent.trim() === 'field {text}')")), (True, True))
        await idle(page)
        # a loop that draws, and writes on the very button that is to stop it
        await page.ev("PL.app.cmd.clear(); 1")
        await page.ev("PL.app.runCommand(" + json.dumps("b.Callback = @(s, ~) set(s, 'UserData', 1); n = 0; k = tic; while isempty(b.UserData) && toc(k) < 12, n = n + 1; b.String = sprintf('Stop %03d', n); t.String = num2str(n); drawnow; end; "
                                                        "r = {'ran out', 'was stopped'}; fprintf('the loop %s.\\n', r{1 + ~isempty(b.UserData)})") + "); 1")
        at = await until(page, "(() => { const b = [...document.querySelectorAll('.pl-uictl, .pl-uictl *')].find((x) => /^Stop \\d+$/.test(x.textContent.trim())); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()", 8)
        await asyncio.sleep(0.5)
        await hold(page, at)
        check('presses: a button that a loop writes on while it is held down stops the loop', await until(page, f"(/the loop (\\w+ \\w+)\\./.exec({OUTPUT}) || [])[1]", 15), 'was stopped')
        await idle(page)
        await command(page, 'close all')
        # a window moved by its title from over a tab, its first step so long that the tab lies at the place pressed
        await command(page, 'plot(1:10); drawnow')
        await page.ev("PL.app.figures.inspect([...PL.app.figures.wins.values()].pop()); 1")
        tab = await middle(page, '.pl-edtab .t', 'Workspace')
        for what, win in (('a figure', '[...PL.app.figures.wins.values()].pop().el'), ('the Property Editor', "document.querySelector('.pl-inspector')")):
            await until(page, f'{win} && !{win}.hidden', 5)
            await page.ev(f"(() => {{ const e = {win}, p = e.offsetParent.getBoundingClientRect(); e.style.left = `${{{tab[0]} - 100 - p.left}}px`; e.style.top = `${{{tab[1]} - 12 - p.top}}px`; e.style.zIndex = 10000; return 1; }})()")
            place = f'(() => {{ const r = {win}.getBoundingClientRect(); return [r.left, r.top]; }})()'
            x, y = await page.ev(place)
            await page.ev("T.drags = 0; window.addEventListener('dragstart', () => { T.drags += 1; }, true); getSelection().removeAllRanges(); PL.app.cmd.focus(); 1")
            await page.mouse('mouseMoved', *tab)
            await page.mouse('mousePressed', *tab)
            for k in (1, 2, 3, 4):
                await page.mouse('mouseMoved', tab[0] - 50 * k, tab[1] + 40 * k)
            await until(page, f'{place}[0] < {x} - 198', 3)
            await page.mouse('mouseReleased', tab[0] - 200, tab[1] + 160)
            to = await page.ev(place)
            check(f'presses: {what} moved by its title goes where the mouse does, has the keyboard, and nothing under it is dragged or marked',
                  (round(to[0] - x), round(to[1] - y), await page.ev(f'[T.drags, String(getSelection()), {win} === document.activeElement]')), (-200, 160, [0, '', True]))
            # (Chrome draws one round what a script gives the keyboard to, once a key has been used)
            await page.ev('PL.app.cmd.focus(); 1')
            await vkey(page, 'Shift', 'ShiftLeft', 16, modifiers=SHIFT)
            await page.ev(f'{win}.focus(); 1')
            check('presses: ... with no ring of the browser\'s round it', await page.ev(f'[{win} === document.activeElement, getComputedStyle({win}).outlineStyle]'), [True, 'none'])
            await page.ev(f"{win}.style.zIndex = ''; 1")
        await command(page, 'close all')
    finally:
        await leave(page, 'presses')


# ---- asks ---------------------------------------------------------------------------------------
# A browser that lets the page use the clipboard, open a page and start a sound only at a press, as Safari does: P holds
# what came of it.
STRICT = r"""(() => {
  let over = 0;
  for (const k of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(k, (e) => { if (e.isTrusted) over = performance.now() + 400; }, true);
  const may = () => performance.now() < over;
  const P = window.P = { clip: 'as before', types: null, opened: [], played: [] };
  const refused = () => Promise.reject(new DOMException('The request is not allowed.', 'NotAllowedError'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: (t) => { if (!may()) return refused(); P.clip = t; return Promise.resolve(); },
    readText: () => (may() ? Promise.resolve(P.clip) : refused()),
    write: (items) => (may() ? Promise.all(items[0].types.map((t) => items[0].getType(t))).then(() => { P.types = [...items[0].types]; }) : refused()),
  } });
  window.open = (url, where, how) => { P.opened.push([url, how || '', may()]); return may() && !how ? {} : null; };
  PL.app.audio = { state: 'suspended', sampleRate: 8000, destination: {},
    resume() { if (!may()) return new Promise(() => {}); this.state = 'running'; return Promise.resolve(); },
    createBuffer: (channels, length) => { const d = new Float32Array(length); return { length, getChannelData: () => d }; },
    createBufferSource: () => ({ connect() {}, start() { P.played.push(this.buffer.length); }, stop() {} }) };
  return 1; })()"""


async def ask(page, code, title):
    """A command run whose dialog is to come up: whether it did."""
    await page.ev("PL.app.cmd.clear(); 1")
    await page.ev(f'PL.app.runCommand({json.dumps(code)}); 1')
    return await until(page, f"document.querySelector('.pl-dialog')?.textContent.includes({json.dumps(title)})", 8)


async def answer(page, label):
    """A button of the dialog that is up pressed: whether the dialog went, and what the Command Window then says."""
    at = await middle(page, '.pl-dialog button', label)
    if not at:
        return False, await page.ev(OUTPUT)
    await page.click(*at)
    await idle(page)
    await asyncio.sleep(0.6)     # (until that press counts no more)
    return await page.ev("!document.querySelector('.pl-dialog')"), await page.ev(OUTPUT)


async def sec_asks():
    page = await fresh()
    try:
        await page.ev(STRICT)
        asked = await ask(page, "clipboard('copy', 'from a program'); disp('went on')", 'Copy to the clipboard')
        waits = await page.ev("[P.clip, PL.engine.busy]")
        gone, out = await answer(page, 'Copy')
        check("asks: clipboard('copy') that the browser refuses waits for the press of a button, and the program goes on after it",
              (asked, waits, gone, await page.ev('P.clip'), out.rstrip('> \n').endswith('went on')), (True, ['as before', True], True, 'from a program', True)) or print('   ', repr(out[-300:]))
        asked = await ask(page, "clipboard('copy', 'never'); disp('went on')", 'Copy to the clipboard')
        gone, out = await answer(page, 'Cancel')
        check('asks: ... Cancel is an error of the program, and nothing is copied', (asked, gone, await page.ev('P.clip'), 'Cancel was pressed.' in out, 'went on\n' in out), (True, True, 'from a program', True, False)) or print('   ', repr(out[-300:]))
        asked = await ask(page, "t = clipboard('paste')", 'Paste from the clipboard')
        gone, out = await answer(page, 'Paste')
        check("asks: clipboard('paste') has the text after the press of Paste", (asked, gone, "'from a program'" in out), (True, True, True)) or print('   ', repr(out[-300:]))
        asked = await ask(page, "t = clipboard('paste')", 'Paste from the clipboard')
        told = await page.ev("(() => { const d = new DataTransfer(); d.setData('text/plain', 'by the keys'); const at = document.activeElement; const before = new Event('beforepaste', { bubbles: true, cancelable: true }); at.dispatchEvent(before); "
                             # (Firefox leaves clipboardData out of an event that a script makes)
                             "const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: d }); at.dispatchEvent(e); return before.defaultPrevented; })()")
        await idle(page)
        check('asks: ... or by the keys for it, and the browser is told that a paste is taken', (asked, told, await page.ev("!document.querySelector('.pl-dialog')"), "'by the keys'" in await page.ev(OUTPUT)), (True, True, True, True))
        await command(page, 'plot(1:3); drawnow')
        asked = await ask(page, 'copygraphics(gcf)', 'Copy to the clipboard')
        gone, out = await answer(page, 'Copy')
        check('asks: copygraphics too: a picture at the press', (asked, gone, await until(page, 'P.types', 8)), (True, True, ['image/png'])) or print('   ', repr(out[-300:]))
        # a page: its address as a link, which opens it at the press (with no figure over it)
        await command(page, 'close all')
        await page.ev("P.opened.length = 0; PL.app.cmd.clear(); 1")
        out = await command(page, "web('https://example.com/a?b=1&c=2')")
        at = await middle(page, '.pl-cmd-out a', 'https://example.com/a?b=1&c=2')
        first = await page.ev('P.opened.splice(0)')
        if at:
            await page.click(*at)
            await asyncio.sleep(0.6)
        check('asks: a page that the browser holds back is a link in the Command Window, and the press opens it',
              (first, 'holds back a page' in out, await page.ev('P.opened.splice(0)')), ([['https://example.com/a?b=1&c=2', '', False]], True, [['https://example.com/a?b=1&c=2', 'noopener', True]]))
        out = await command(page, "web('javascript:alert(1)')")
        check('asks: the address of a script is opened only where it can do nothing', (await page.ev('P.opened.splice(0)'), await middle(page, '.pl-cmd-out a', 'javascript:alert(1)') if 'holds back a page that a program opens. Press its address: javascript' in out else None),
              ([['javascript:alert(1)', 'noopener', False]], None))
        # sounds: the last of them at the next press
        await command(page, 'sound(zeros(1, 100), 8000); sound(zeros(1, 300), 8000)')
        toast = "[...document.querySelectorAll('.pl-toast')].some((x) => /holds back a sound/.test(x.textContent))"
        said = await until(page, toast, 4)
        before = await page.ev('P.played.slice()')
        await vkey(page, 'Shift', 'ShiftLeft', 16, modifiers=SHIFT)
        played = await until(page, 'P.played.length && P.played.slice()', 4)
        await asyncio.sleep(0.3)
        check('asks: a sound that the browser holds back is told of; the last one is heard at the next key, once, and no more is said of it',
              (said, before, played, await page.ev('P.played.length'), await page.ev(toast)), (True, [], [300], 1, False))
        await command(page, 'sound(zeros(1, 200), 8000)')
        check('asks: ... and from then on at once', await until(page, 'P.played[1]', 4), 200)
    finally:
        await leave(page, 'asks')


# ---- boxes --------------------------------------------------------------------------------------
async def sec_boxes():
    page = await fresh()
    tmp = tempfile.mkdtemp(prefix='pylab-boxes-')
    try:
        os.makedirs(os.path.join(tmp, 'kit', 'inner'))
        for name, text in (('one.m', 'a = 1;\n'), ('two.m', 'b = 2;\n'), ('three.csv', 'x,y\n1,2\n3,4\n'), ('kit/four.m', 'c = 4;\n'), ('kit/inner/five.m', 'd = 5;\n')):
            with open(os.path.join(tmp, name), 'w') as f:
                f.write(text)
        came = []

        async def opened(params):
            came.append(params['backendNodeId'])
        page.handlers['Page.fileChooserOpened'] = opened
        await page.call('Page.setInterceptFileChooserDialog', {'enabled': True}, session=page.sid)

        async def choose(at, *names):
            """The place pressed, and the files chosen in the box that it opens: whether one was opened."""
            came.clear()
            await page.click(*at)
            for _ in range(40):
                if came:
                    break
                await asyncio.sleep(0.05)
            if len(came) != 1:
                return len(came)
            await page.call('DOM.setFileInputFiles', {'files': [os.path.join(tmp, n) for n in names], 'backendNodeId': came[0]}, session=page.sid)
            return True

        async def from_menu(panel, label):
            """A right-click on a panel's empty part, and where the item of its menu is."""
            at = await page.ev(f"(() => {{ const r = {panel}.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 10]; }})()")
            await page.mouse('mouseMoved', *at)
            await page.mouse('mousePressed', *at, button='right')
            await page.mouse('mouseReleased', *at, button='right')
            return await middle(page, '.pl-menu [role^=menuitem]', label)

        async def there(*names):
            """What is in the files of those names, once they are all there."""
            return await until(page, 'Promise.all([' + ', '.join(f"PL.engine.fs('read', {{ path: '/home/user/desktest/{n}' }})" for n in names) + '])', 8)
        await command(page, "mkdir('/home/user/desktest'); cd('/home/user/desktest')")
        ok = await choose(await middle(page, '.pl-strip button', 'Upload Files…'), 'one.m', 'two.m')
        check('boxes: Upload Files opens the box at the press, and the files chosen are in the current folder', (ok, await there('one.m', 'two.m')), (True, ['a = 1;\n', 'b = 2;\n']))
        ok = await choose(await from_menu('PL.app.folder.el', 'Upload a folder…'), 'kit')
        check("boxes: a folder by the Current Folder's menu, with what is in it", (ok, await there('kit/four.m', 'kit/inner/five.m')), (True, ['c = 4;\n', 'd = 5;\n']))
        ok = await choose(await from_menu('PL.app.ws.el', 'Import data…'), 'three.csv')
        check("boxes: a file to import by the Workspace's menu: shown as it would be read", (ok, bool(await until(page, "document.querySelector('.pl-dialog') && /three\\.csv/.test(document.querySelector('.pl-dialog').textContent)", 10))), (True, True))
        await page.ev("[...document.querySelectorAll('.pl-dialog button')].filter((b) => /Cancel|Close/.test(b.textContent)).forEach((b) => b.click()); 1")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        await leave(page, 'boxes')


# ---- paper --------------------------------------------------------------------------------------
# What is there of the page as it is shown now; how the desktop stands: the tabs of its groups, where the groups are and
# how far everything is scrolled.
SEEN = r"""(() => {
  const there = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length);
  const dark = (c) => c.match(/[\d.]+/g).slice(0, 3).every((v) => v < 128);
  const lines = there('.ple .ln'), cells = there('.pl-g tbody tr'), style = (e) => getComputedStyle(e);
  return { head: there('.pl-dk-tabs .t, .pl-figtitle .t').map((e) => e.textContent),
    tools: there('.pl-tabs, .pl-strip, .pl-address, .pl-status, .pl-viewbar, .pl-varbar button, .pl-varline, .pl-cmd-in, .ple-gutter, .ple-ta, .pl-dk-sash, .pl-dk-more, .pl-figtools, .pl-figtitle button, body > header, body > footer').length,
    lines: lines.length, numbered: lines.filter((l) => /counter\(line/.test(getComputedStyle(l, '::before').content)).length,
    past: lines.filter((l) => l.scrollWidth > l.clientWidth + 1).length, high: lines.length ? Math.max(...lines.map((l) => l.offsetHeight)) / lines[0].offsetHeight : 0,
    cells: cells.length && [cells.length, cells[0].children.length - 1], fits: there('.pl-g table').every((e) => e.offsetWidth <= e.closest('.pl-g').clientWidth + 1),
    what: there('.pl-varbar .what').map((e) => e.innerText.trim()).concat(there('.pl-g').map((e) => (getComputedStyle(e, '::before').content === 'none' ? '' : e.dataset.part))),
    out: there('.pl-cmd-out').map((e) => e.innerText.includes('300')), canvas: there('.pl-figcanvas canvas').length,
    dark: there('.ple-hl, .pl-cmd-out, .pl-g td').length ? dark(style(there('.ple-hl, .pl-cmd-out, .pl-g td')[0]).color) : null };
})()"""
STANDS = """JSON.stringify([PL.app.dock.groups.map((g) => [g.tabs.map((t) => t.id), g.active && g.active.id]),
  [...document.querySelectorAll('.pl-dk-group')].map((g) => { const r = g.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }),
  [...document.querySelectorAll('.pl-main, .pl-main *')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e.className, Math.round(e.scrollTop), Math.round(e.scrollLeft)]), document.activeElement.className])"""


async def sheets(page):
    """The page printed by the browser, to a file: how many sheets of A4 it takes."""
    r = await page.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69}, session=page.sid)
    return max(int(n) for n in re.findall(rb'/Count (\d+)', base64.b64decode(r['result']['data'])))


async def on_paper(page):
    """What there is of the page while it is shown as on paper."""
    await page.ev("window.dispatchEvent(new Event('beforeprint')); 1")
    await page.call('Emulation.setEmulatedMedia', {'media': 'print'}, session=page.sid)
    await until(page, "matchMedia('print').matches", 3)
    try:
        return await page.ev(SEEN)
    finally:
        await page.call('Emulation.setEmulatedMedia', {'media': ''}, session=page.sid)
        await until(page, "matchMedia('screen').matches", 3)
        await page.ev("window.dispatchEvent(new Event('afterprint')); 1")


async def sec_paper():
    page = await fresh(dark=True, width=1280, height=800)
    some = lambda s, *names: {k: s[k] for k in names}
    try:
        await command(page, 'for k = 1:300, disp(k), end')
        await page.ev(f"T.open('long.m', {json.dumps('x = 1;' + chr(10) + 'y = ' + repr('a' * 400) + ';' + chr(10) + ('z = 2;' + chr(10)) * 197 + 'z = 3;')}).then(() => 1)")
        await page.ev("T.doc('long.m').editor.gotoLine(150); 1")
        await asyncio.sleep(0.5)
        stood, screen = await page.ev(STANDS), await page.ev(SEEN)
        n = await sheets(page)
        await asyncio.sleep(0.3)
        after, seen = await page.ev(STANDS), await on_paper(page)
        check('paper: a program of 200 lines takes the sheets it needs', 4 <= n <= 6, True) or print('   ', n)
        check('paper: ... and nothing else is on them: its name, every line with its number, the long one going on under itself',
              (some(seen, 'head', 'tools', 'lines', 'numbered', 'past', 'canvas', 'out'), seen['high'] >= 2), ({'head': ['long.m'], 'tools': 0, 'lines': 200, 'numbered': 200, 'past': 0, 'canvas': 0, 'out': []}, True)) or print('   ', seen)
        check('paper: ... dark on white, from a dark page', (screen['dark'], seen['dark']), (False, True))
        check('paper: the desktop is afterwards as it was, and the keyboard where it was', after, stood)
        await page.click(*(await page.ev("(() => { const r = document.querySelector('.pl-cmd').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 20]; })()")))
        n, seen = await sheets(page), await on_paper(page)
        check('paper: the Command Window when it is in use, with all it says', (4 <= n <= 9, some(seen, 'head', 'tools', 'lines', 'out', 'dark')), (True, {'head': ['Command Window'], 'tools': 0, 'lines': 0, 'out': [True], 'dark': True})) or print('   ', n, seen)
        # a variable: what is fetched of it, not only what is in view, and as large as the sheet lets it be
        await command(page, 'A = magic(12); B = reshape(1:6000, 200, 30);')
        await page.ev("window.told = []; window.addEventListener('beforeprint', () => told.push(document.querySelectorAll('.pl-g:not([hidden] *) tbody tr').length)); 1")
        for name, cells, what in (('A', [12, 12], ['12×12 double', '']), ('B', [64, 13], ['200×30 double', 'rows 1 to 64, columns 1 to 13'])):
            await page.ev(f"PL.app.openVariable('{name}'); 1")
            await until(page, "PL.app.current.vv && PL.app.current.vv.meta && !!document.querySelector('.pl-g:not([hidden] *) tbody tr')")
            await asyncio.sleep(0.4)
            before = await page.ev(SEEN)
            await sheets(page)
            seen = await on_paper(page)
            check(f'paper: a variable {what[0]}, with the cells that are fetched and its size', (some(seen, 'head', 'tools', 'cells', 'what', 'fits'), (await page.ev('told.splice(0)'))[0]), ({'head': [name], 'tools': 0, 'cells': cells, 'what': what, 'fits': True}, cells[0])) or print('   ', seen)
            check('paper: ... and afterwards those in view, as before', (await page.ev(SEEN))['cells'], before['cells'])
        # a phone's width: its groups stay where they are, and so does the column they are in
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await page.ev("T.show('long.m').then(() => { const m = document.querySelector('.pl-main'); m.scrollTop = 200; return 1; })")
        await asyncio.sleep(0.6)
        stood = await page.ev(STANDS)
        n = await sheets(page)
        await asyncio.sleep(0.3)
        check('paper: in a window as narrow as a phone too: the file in use, and all as it was', (4 <= n <= 6, await page.ev(STANDS)), (True, stood)) or print('   ', n)
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 1280, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await asyncio.sleep(0.6)
        # the key: whose print it is
        await page.ev("""window.asks = []; PL.asks.print = (app, m) => { asks.push(['figure', app.figures.wins.get(m.figure).fig.number]); return Promise.resolve(); };
          window.keyP = () => { const e = new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true, [PL.util.isMac ? 'metaKey' : 'ctrlKey']: true }); document.activeElement.dispatchEvent(e); return [e.defaultPrevented, asks.splice(0)]; }; 1""")
        await page.ev("T.show('long.m').then(() => { T.doc('long.m').editor.focus(); return 1; })")
        check('paper: the key for Print is the browser\'s in a program', await page.ev('keyP()'), [False, []])
        await command(page, "figure(7); plot(1:5); title('Seven')")
        await page.ev("PL.app.figures.focus([...PL.app.figures.wins.values()].find((w) => w.fig.number === 7)); 1")
        await press(page, '.pl-figwin.is-current .pl-figtitle .t')
        got, seen = await page.ev('keyP()'), await on_paper(page)
        check('paper: ... and in a figure the figure\'s own', got, [True, [['figure', 7]]])
        check('paper: a figure over the desktop is alone on the sheet by the browser\'s menu as well', some(seen, 'head', 'tools', 'lines', 'canvas', 'cells'), {'head': ['Figure 7'], 'tools': 0, 'lines': 0, 'canvas': 1, 'cells': 0}) or print('   ', seen)
        await command(page, "close all; publish('/home/user/desktest/long.m')")
        await until(page, "!!document.querySelector('iframe.pl-report')?.contentDocument?.querySelector('h1, h2, pre')", 60)
        await page.ev("document.querySelector('iframe.pl-report').contentWindow.print = () => asks.push('page'); PL.app.dock.focus(PL.app.dock.groups.find((g) => g.active && g.active.kind === 'page')); document.activeElement.blur(); 1")
        check('paper: ... and in a published page the page\'s', await page.ev('keyP()'), [True, ['page']])
        # (with the keyboard in the page itself; Safari runs nothing in a frame that may have no scripts)
        got = await page.ev("(() => { const w = document.querySelector('iframe.pl-report').contentWindow, e = new w.KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true, [PL.util.isMac ? 'metaKey' : 'ctrlKey']: true }); w.document.body.dispatchEvent(e); return [e.defaultPrevented, asks.splice(0)]; })()")
        check('paper: ... also after a press in it', got, [False, []] if await page.ev("'GestureEvent' in window") else [True, ['page']])
    finally:
        await leave(page, 'paper')


SECTIONS = {'strip': sec_strip, 'complete': sec_complete, 'marks': sec_marks, 'names': sec_names, 'find': sec_find, 'help': sec_help, 'kept': sec_kept, 'zip': sec_zip, 'status': sec_status,
            'undo': sec_undo, 'presses': sec_presses, 'asks': sec_asks, 'boxes': sec_boxes, 'paper': sec_paper}


if __name__ == '__main__':
    sys.exit(asyncio.run(run_parts(SECTIONS, check)))
