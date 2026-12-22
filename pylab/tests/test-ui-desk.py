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

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-desk.py            # every section
    python3 pylab/tests/test-ui-desk.py find kept  # the ones named

Each section runs in a tab of its own. Exit status 0 when every check
passes.
"""
import asyncio
import base64
import io
import json
import os
import shutil
import sys
import tempfile
import time
import zipfile

from cdp import BASE, Checks, open_page, wait_engine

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
    return [...document.querySelectorAll('.pl-menu [role=menuitem]')].map((b) => b.textContent);
  },
  pick(label) { const b = [...document.querySelectorAll('.pl-menu [role=menuitem]')].find((x) => x.textContent === label); if (!b) return false; b.click(); return true; },
  // the page's own question answered: the text put in its field, OK pressed
  async answer(text) {
    for (let i = 0; i < 200 && !document.querySelector('.pl-dialog input[type=text]'); i++) await T.wait(20);
    const d = document.querySelector('.pl-dialog');
    d.querySelector('input[type=text]').value = text;
    [...d.querySelectorAll('.pl-dfoot button')].find((b) => b.textContent === 'OK').click();
    return 1;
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


async def until(page, expr, secs=30):
    for _ in range(int(secs * 10)):
        v = await page.ev(expr)
        if v and not (isinstance(v, str) and v.startswith('EXCEPTION')):
            return v
        await asyncio.sleep(0.1)
    return None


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
    page = await open_page(f'{BASE}/pylab.html', **how)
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
    await idle(page)
    await page.ev(HELPERS)
    return state


# ---- strip --------------------------------------------------------------------------------------
STRIP = """(() => { const s = PL.app.stripEl; const o = { tabs: [], tops: [], own: [] };
  for (const k of ['home', 'plots', 'editor']) { PL.app.showStrip(k); o.tabs.push(s.getBoundingClientRect().height); o.tops.push(PL.app.address.getBoundingClientRect().top); }
  const keep = s.style.minHeight; s.style.minHeight = '';
  for (const k of ['home', 'plots', 'editor']) { PL.app.showStrip(k); o.own.push(s.getBoundingClientRect().height); }
  s.style.minHeight = keep; PL.app.showStrip('home'); return o; })()"""


async def strip_checks(page, where):
    o = await page.ev(STRIP)
    check(f'strip, {where}: its three tabs are of one height', len(set(o['tabs'])) == 1 and o['tabs'][0] > 40, True) or print('   ', o)
    check(f'strip, {where}: what is under it stays where it is', len(set(o['tops'])), 1)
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
        check('complete: and the name is in view', bool(name and frame) and frame[1] <= name[1] and name[1] + name[3] <= frame[1] + frame[3], True) or print('   ', name, frame)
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
        # the Command Window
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
        await until(page, "T.doc('a.m') && T.doc('b.m')", 10)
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
        await page.ev("T.answer('r2.m')")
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
        await until(page, "T.doc('a.m') && T.doc('b.m')", 10)
        check('kept: two files are back with their text, the one not in the list of open files too',
              await page.ev("[T.ed('a.m').value, T.doc('a.m').dirty, T.ed('b.m').value, T.doc('b.m').dirty]"), [a0 + 'c = 3;x = 9;', True, b0 + 'x = 9;', True])
        check('kept: a file gone from the disk is not opened, and nothing is kept of it', (await page.ev("!!T.doc('c.m')"), await page.ev(KEPT)), (False, [['a.m', len(a0) + 12], ['b.m', len(b0) + 6]]))
        check('kept: the Command Window names both', 'a.m and b.m are open as you left them, with changes that are not saved yet.' in (await page.ev(OUTPUT)), True)
        # what is kept is the file's own text by now: not a change
        await page.ev("PL.engine.fs('write', { path: T.dir + '/b.m', data: T.ed('b.m').value }).then(() => 1)")
        await asyncio.sleep(0.6)
        await reload(page)
        await until(page, "T.doc('a.m') && T.doc('b.m')", 10)
        check('kept: text that the file has by now is no change, and is kept no longer', (await page.ev("[T.doc('b.m').dirty, T.doc('a.m').dirty]"), await page.ev(KEPT)), ([False, True], [['a.m', len(a0) + 12]]))
        # too long to keep: the browser is asked to hold the page back, and no older text stands in its place
        await page.ev("(() => { const e = T.ed('a.m'); e.value = 'q = 1;\\n'.repeat(150000); T.doc('a.m').setDirty(true); return e.value.length; })()")
        await asyncio.sleep(0.8)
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
        await page.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': tmp, 'eventsEnabled': False})
        await page.ev("PL.app.folder.show(T.dir).then(() => 1)")
        await page.ev("T.menu('pack')")
        check('zip: the item is there to press', await page.ev("T.pick('Download as ZIP')"), True)
        got = os.path.join(tmp, 'pack.zip')
        for _ in range(150):
            if os.path.exists(got) and not [n for n in os.listdir(tmp) if n.endswith('.crdownload')]:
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
            await page.call('Browser.setDownloadBehavior', {'behavior': 'default'})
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
        await page.ev("""(() => { window.__kept = { asked: 0, has: false }; const st = navigator.storage;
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
        # the engine's dialog
        await page.ev("PL.app.engineInfo(); 1")
        told = await until(page, "(() => { const d = document.querySelector('.pl-dialog'); return d && /Your files live in this browser/.test(d.textContent) && /short of room|keeps them/.test(d.textContent) && d.textContent; })()", 4) or ''
        check('status: the engine\'s dialog says the files may be cleared, and how to copy them', 'A browser short of room may clear them: Download this folder as ZIP' in told, True) or print('   ', told[-300:])
        await page.ev("[...document.querySelectorAll('.pl-dialog .pl-dfoot button')].find((b) => b.textContent === 'Close').click(); window.__kept.has = true; PL.app.engineInfo(); 1")
        told = await until(page, "(() => { const d = document.querySelector('.pl-dialog'); return d && /short of room|keeps them/.test(d.textContent) && d.textContent; })()", 4) or ''
        check('status: or that the browser keeps them', 'The browser keeps them until this site’s data is cleared.' in told, True) or print('   ', told[-300:])
        await page.ev("[...document.querySelectorAll('.pl-dialog .pl-dfoot button')].find((b) => b.textContent === 'Close').click(); 1")
    finally:
        await leave(page, 'status')


SECTIONS = {'strip': sec_strip, 'complete': sec_complete, 'marks': sec_marks, 'find': sec_find, 'help': sec_help, 'kept': sec_kept, 'zip': sec_zip, 'status': sec_status}


async def main():
    want = sys.argv[1:] or list(SECTIONS)
    unknown = [s for s in want if s not in SECTIONS]
    if unknown:
        print(f'no such section: {", ".join(unknown)} (there are: {", ".join(SECTIONS)})')
        return 2
    for name in want:
        print(f'-- {name}')
        await SECTIONS[name]()
    return check.done()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
