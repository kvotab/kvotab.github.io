#!/usr/bin/env python3
"""pylab.html in a real browser: a folder of the computer open in it.

Nobody can press a button in the browser's own window for folders here, so a
folder in the browser's file system for a site (navigator.storage) stands in
for one on the disk: it is reached by the same kind of handle, read and
written the same way. What another program would do there, the page does
itself, by handles of its own; whether the browser lets the page in is what
the test says (K.may, K.say).

- open: Open Folder…, and Cancel in it; the files there, programs run on them,
  files written, saved, made, renamed and deleted: on the disk at once.
- there: what another program changes, adds and deletes, in the Current
  Folder, in the Editor and in a program that runs; with a browser that tells
  of changes, and with one that does not.
- visit: the page opened anew: the folder, the files open in it, unsaved text
  and the folder one was in are back, by themselves or at a press when the
  browser asks first.
- restart: Python started anew.
- many: many files deleted by a program: asked about, brought back or deleted.
- close: with changes not saved, with files that the disk does not take.
- places: the menu of the address bar; a folder in one that is open, one
  around it, two of the same name; what cannot be done to the folder itself.
- trouble: a disk that is not to be had for a while; a file that cannot be
  written; a folder that is too large.
- storage: Files and Storage, the start page, the search, Find Files, versions
  and deleted files, a parallel pool, two tabs.
- shown: the toolstrip has room for it.
- without: a browser that has no folders of the computer for a page (Firefox,
  Safari) shows none of it. In such a browser this is the only section.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-disk.py                  # every section
    python3 pylab/tests/test-ui-disk.py open there       # the ones named
    python3 pylab/tests/test-ui-disk.py --jobs 3         # three at a time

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
D = T.D
check, until, idle, command = D.check, D.until, D.idle, D.command
HOME = '/home/user'
W = '/disk/Work'

# The disk: K, before the page's own scripts at every load.
DISK = r"""(() => {
  if (!navigator.storage || !navigator.storage.getDirectory) return;
  const cut = (p) => [p.slice(0, Math.max(0, p.lastIndexOf('/'))), p.slice(p.lastIndexOf('/') + 1)];
  const K = window.K = {
    next: '',                 // the folder that is picked next ('': Cancel)
    picked: 0, asked: 0,      // how often the browser's window came, and its question whether the page may
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    async dir(p, make = true) { let d = await navigator.storage.getDirectory(); for (const n of p.split('/').filter(Boolean)) d = await d.getDirectoryHandle(n, { create: make }); return d; },
    async write(p, text) { const [d, n] = cut(p); const f = await (await K.dir(d)).getFileHandle(n, { create: true }); const w = await f.createWritable(); await w.write(text); await w.close(); return 1; },
    async all(o) { for (const [p, text] of Object.entries(o)) await K.write(p, text); return 1; },
    async read(p) { const [d, n] = cut(p); try { return await (await (await (await K.dir(d, false)).getFileHandle(n)).getFile()).text(); } catch (e) { return null; } },
    async remove(p) { const [d, n] = cut(p); await (await K.dir(d, false)).removeEntry(n, { recursive: true }); return 1; },
    // every file in it, by its path from there; folders with a / after them
    async tree(p) { const out = []; const walk = async (h, at) => { for await (const x of h.values()) { if (x.kind === 'directory') { out.push(`${at}${x.name}/`); await walk(x, `${at}${x.name}/`); } else out.push(at + x.name); } }; await walk(await K.dir(p), ''); return out.sort().join(' '); },
    // held as another program holds a file that nobody else may write
    async hold(p) { const [d, n] = cut(p); K.held = await (await (await K.dir(d, false)).getFileHandle(n)).createWritable({ mode: 'exclusive' }); return 1; },
    async letGo() { await K.held.abort(); K.held = null; return 1; },
    // whether the browser lets the page in, and what the person answers when it asks
    may: (v) => { localStorage.setItem('test.may', v); return 1; },
    say: (v) => { localStorage.setItem('test.say', v); return 1; },
  };
  window.showDirectoryPicker = async (o) => {
    K.picked += 1;
    K.how = o;
    if (K.fail) throw new DOMException(K.fail, 'SecurityError');
    if (!K.next) throw new DOMException('The user aborted a request.', 'AbortError');
    return K.dir(K.next);
  };
  const H = FileSystemHandle.prototype;
  H.queryPermission = async () => localStorage.getItem('test.may') || 'granted';
  H.requestPermission = async () => { K.asked += 1; if ((localStorage.getItem('test.may') || 'granted') === 'granted') return 'granted'; const v = localStorage.getItem('test.say') || 'granted'; if (v === 'granted') localStorage.setItem('test.may', v); return v; };
})()"""

# The same without FileSystemObserver in the worker: a browser that does not tell of changes.
SILENT = r"""(() => {
  const Plain = window.Worker;
  window.Worker = class extends Plain {
    constructor(url, o) { super(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL(url, location.href).href)}; delete self.FileSystemObserver;`], { type: 'text/javascript' })), o); }
  };
})();"""

# What the sections ask of the page: G.
MORE = r"""(() => {
  const app = PL.app;
  window.G = {
    strip(label) { app.showStrip('home'); const b = [...document.querySelectorAll('.pl-strip button')].find((x) => x.textContent === label); if (!b) return null; b.click(); return true; },
    names: () => app.folder.items.map((i) => i.name).join(' '),
    ed: (name) => app.docs.find((d) => d.kind === 'file' && d.title === name),
    text: (name) => { const d = G.ed(name); return d ? d.editor.value : null; },
    // typed at the end of a file that is open, not saved
    type(name, text) { app.showDoc(G.ed(name)); const e = G.ed(name).editor; e.focus(); e.ta.setSelectionRange(e.value.length, e.value.length); document.execCommand('insertText', false, text); return G.ed(name).dirty; },
    toasts: () => [...document.querySelectorAll('.pl-toast')].map((t) => t.textContent).join(' / '),
    link(start) { const b = [...app.cmd.out.querySelectorAll('button, a')].filter((x) => x.textContent.startsWith(start)).pop(); if (!b) return false; b.click(); return true; },
    places() { app.btnPlaces.click(); const l = [...document.querySelectorAll('.pl-menu [role^=menuitem]')].map((b) => (b.getAttribute('aria-checked') === 'true' ? '*' : '') + b.querySelector('span:not(.chk)').textContent); return l.join(' | '); },
    shut: () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); PL.util.closeMenu && PL.util.closeMenu(); return 1; },
    async out(p, text, secs = 6) { for (let i = 0; i < secs * 20; i++) { if ((await K.read(p)) === text) return true; await K.wait(50); } return K.read(p); },
    known: () => new Promise((res) => { const o = indexedDB.open('pylab-folders', 1); o.onsuccess = () => { const q = o.result.transaction('folders').objectStore('folders').getAll(); q.onsuccess = () => { o.result.close(); res(q.result.map((r) => `${r.root}${r.open ? ' open' : ''} ${r.cwd}`).sort().join(' | ')); }; }; }),
  };
  return 1;
})()"""

FILES = {
    'Work/run_me.m': 'x = twice(21);\n', 'Work/twice.m': 'function y = twice(x)\ny = 2*x;\nend\n', 'Work/data.csv': '1,2\n3,4\n',
    'Work/sub/deep.m': 'd = 1;\n', 'Work/.git/config': 'not for here', 'Work/node_modules/x/index.js': '1;',
}


async def opened(files=FILES, folder='Work', silent=False, init='', **how):
    """A page of its own with files on the disk (path -> text), and the folder open."""
    page = await T.fresh(init=';\n'.join([DISK] + [SILENT] * silent + [init] * bool(init)), **how)
    await page.ev(MORE)
    await page.ev(f'K.all({json.dumps(files)})')
    if folder:
        await pick(page, folder)
    return page


async def pick(page, folder):
    await page.ev(f"K.next = {json.dumps(folder)}; G.strip('Open Folder…')")
    await until(page, f"PL.app.cwd.startsWith('/disk/') && PL.disk.known.get(PL.app.cwd)?.live && G.toasts().includes('is open')", 10)
    await page.ev("PL.app.folder.refresh().then(() => 1)")


async def again(page, wait=True):
    """The page opened anew."""
    state = await D.reload(page)
    await page.ev(T.MORE)
    await page.ev(MORE)
    return state


async def finish(page, name, but=()):
    """The end of a section: nothing went wrong on the page (but: what the test itself brought about)."""
    if but:
        page.errors[:] = [e for e in page.errors if not any(b in e for b in but)]
    await D.leave(page, name)


# ---- opened, and worked in ------------------------------------------------------------------------------------------------

async def sec_open():
    page = await opened(folder=None)
    try:
        check('open: Cancel in the browser’s window', await page.ev("G.strip('Open Folder…')"), True)
        await until(page, 'K.picked === 1', 5)
        await asyncio.sleep(0.3)
        check('open: ... leaves all as it was, without a word', await page.ev('[PL.app.cwd, G.toasts(), PL.disk.known.size]'), [HOME, '', 0])
        check('open: it asks for a folder that can be written', await page.ev('K.how'), {'id': 'pylab', 'mode': 'readwrite'})
        await page.ev("K.fail = 'It is a folder of the system.'; G.strip('Open Folder…')")
        check('open: a folder that the browser does not open', await until(page, "G.toasts().includes('The browser did not open a folder: It is a folder of the system.')", 5), True)
        await page.ev("K.fail = ''; 1")
        await pick(page, 'Work')
        check('open: one is in it', await page.ev('PL.app.cwd'), W)
        check('open: its files, without those that are nobody’s here', await page.ev('G.names()'), 'sub data.csv run_me.m twice.m')
        check('open: what it says', await until(page, "G.toasts().includes('Work is open: 4 files. What you save in it is saved on your computer.')", 5), True)
        await command(page, 'disp(pwd)')
        check('open: Python is in it too', (await page.ev('F.said()')).rstrip().endswith(W + '\n>>') or (W in (await page.ev('F.said()'))[-30:]), True)
        # programs
        await command(page, 'run_me; disp(x + 1)')
        check('open: a program and the function beside it', '43' in (await page.ev('F.said()'))[-30:], True)
        await command(page, "disp(sum(readmatrix('data.csv'), 'all') + 1000)")
        check('open: data read', '1010' in (await page.ev('F.said()'))[-30:], True)
        await command(page, "fid = fopen('data.csv', 'a'); fprintf(fid, '5,6\\n'); fclose(fid);")
        check('open: a file added to by a program is so on the disk', await page.ev("G.out('Work/data.csv', '1,2\\n3,4\\n5,6\\n')"), True)
        await command(page, "mkdir('results'); writematrix([7 8 9], 'results/out.csv');")
        check('open: a new folder with a new file', await page.ev("G.out('Work/results/out.csv', '7,8,9\\n')"), True)
        await command(page, "movefile('results/out.csv', 'results/moved.csv'); copyfile('twice.m', 'thrice.m');")
        check('open: moved and copied by a program', (await page.ev("G.out('Work/results/moved.csv', '7,8,9\\n')"), await until(page, "K.read('Work/results/out.csv').then((t) => t === null)", 5), await page.ev("G.out('Work/thrice.m', 'function y = twice(x)\\ny = 2*x;\\nend\\n')")), (True, True, True))
        await command(page, "delete('thrice.m')")
        check('open: deleted by a program', await until(page, "K.read('Work/thrice.m').then((t) => t === null)", 5), True)
        # the Editor
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => 1)")
        await page.ev("G.type('run_me.m', 'y = x + 1;\\n')")
        check('open: saved in the Editor, it is on the disk when that is told', await page.ev("PL.app.save(G.ed('run_me.m')).then(() => K.read('Work/run_me.m'))"), 'x = twice(21);\ny = x + 1;\n')
        await page.ev("PL.app.runCurrent().then(() => 1)")
        await idle(page)
        await command(page, 'disp(y + 1)')
        check('open: ... and runs', '44' in (await page.ev('F.said()'))[-30:], True)
        await page.ev("PL.app.saveAs(); 1")
        await until(page, "document.querySelectorAll('.pl-pick-row').length > 2", 5)
        check('open: Save As begins in this folder', await page.ev("document.querySelector('.pl-pick-path').textContent"), W)
        await page.ev("(() => { document.querySelector('.pl-dbody input').value = 'copy'; return F.press('Save'); })()")
        await until(page, f"PL.app.current.key === '{W}/copy.m'", 5)
        check('open: Save As', await page.ev("K.read('Work/copy.m')"), 'x = twice(21);\ny = x + 1;\n')
        # the Current Folder
        await page.ev("PL.app.folder.refresh().then(() => { PL.app.folder.rename(PL.app.folder.items.find((i) => i.name === 'twice.m')); return 1; })")
        await until(page, "F.dialog().includes('Rename twice.m to')", 5)
        await page.ev("(() => { document.querySelector('.pl-dialog input').value = 'double_it.m'; return F.press('OK') || F.press('Rename'); })()")
        check('open: renamed in the Current Folder', (await until(page, "K.read('Work/double_it.m').then((t) => !!t)", 5), await until(page, "K.read('Work/twice.m').then((t) => t === null)", 5)), (True, True))
        await page.ev("PL.app.folder.refresh().then(() => { PL.app.folder.removeAll(PL.app.folder.items.filter((i) => ['double_it.m', 'results'].includes(i.name))); return 1; })")
        check('open: the question before a deletion says where it goes from', await until(page, "F.dialog().includes('They go from the folder on your computer too. What is deleted can be restored for 30 days')", 5), True)
        await page.ev("F.press('Delete')")
        check('open: deleted', await until(page, "K.tree('Work').then((t) => !t.includes('double_it') && !t.includes('results'))", 5), True)
        check('open: what is left alone is as it was', await page.ev("K.tree('Work')"), '.git/ .git/config copy.m data.csv node_modules/ node_modules/x/ node_modules/x/index.js run_me.m sub/ sub/deep.m')
        check('open: ... and its text', await page.ev("K.read('Work/.git/config')"), 'not for here')
        # a file dropped, or uploaded
        await page.ev(f"PL.app.upload([new File(['up;\\n'], 'up.m')], '{W}/sub').then(() => 1)")
        check('open: uploaded into it', await page.ev("G.out('Work/sub/up.m', 'up;\\n')"), True)
        check('open: nothing of it in the home folder’s store', await page.ev(f"F.kept('{W}/run_me.m')"), None)
        check('open: remembered', await page.ev('G.known()'), f'{W} open {W}')
        await finish(page, 'open')
    except BaseException:
        await page.close()
        raise


# ---- what another program does ------------------------------------------------------------------------------------------------

async def there(silent):
    where = 'silent' if silent else 'told'
    page = await opened(silent=silent)
    look = "window.dispatchEvent(new Event('focus')); " if silent else ''
    try:
        # (one that does not tell: the page looks when its window is come back to)
        async def then(what, secs=8):
            for _ in range(int(secs * 10)):
                if silent:
                    await page.ev("window.dispatchEvent(new Event('focus')); 1")
                if await page.ev(what):
                    return True
                await asyncio.sleep(0.1 if not silent else 0.4)
            return await page.ev(what)
        for n in ('run_me.m', 'twice.m', 'data.csv'):
            await page.ev(f"PL.app.openFile('{W}/{n}').then(() => 1)")
        await page.ev("(() => { const e = G.ed('twice.m').editor; e.ta.setSelectionRange(26, 26); G.type('data.csv', '9,9\\n'); return 1; })()")
        await page.ev("G.ed('twice.m').editor.ta.setSelectionRange(26, 26); 1")
        # changed
        await page.ev("K.write('Work/twice.m', 'function y = twice(x)\\ny = 20*x;\\nend\\n')")
        check(f'there, {where}: a file open in the Editor shows its new text', await then("G.text('twice.m').includes('20*x')"), True)
        check(f'there, {where}: ... with the caret where it was', await page.ev("G.ed('twice.m').editor.ta.selectionStart"), 26)
        check(f'there, {where}: ... and is not one with changes', await page.ev("G.ed('twice.m').dirty"), False)
        # a long one, scrolled: lines put in above by another
        await page.ev("K.write('Work/long.m', Array.from({ length: 300 }, (_, i) => `v${i + 1} = ${i + 1};\\n`).join(''))")
        await then("G.names().includes('long.m')")
        await page.ev(f"PL.app.openFile('{W}/long.m').then((d) => {{ d.editor.gotoLine(150); PL.app.toggleBreakpoint(d, 150); return K.wait(300); }})")
        here = await page.ev("(() => { const e = G.ed('long.m').editor; return [e.cursorLine(), e.el.scrollTop, [...e.breakpoints.keys()].join()]; })()")
        await page.ev("K.write('Work/long.m', '% first\\n% second\\n' + Array.from({ length: 300 }, (_, i) => `v${i + 1} = ${i + 1};\\n`).join(''))")
        await then("G.text('long.m').startsWith('% first')")
        now = await page.ev("(() => { const e = G.ed('long.m').editor; return [e.cursorLine(), e.el.scrollTop, [...e.breakpoints.keys()].join()]; })()")
        check(f'there, {where}: lines put in above by another: the caret and a breakpoint stay with their line', (here[0], here[2], now[0], now[2]), (150, '150', 152, '152'))
        check(f'there, {where}: ... and the text does not jump to its start or end', here[1] > 0 and abs(now[1] - here[1]) < 60, True)
        await page.ev("K.write('Work/data.csv', 'of another\\n')")
        check(f'there, {where}: a file with changes not saved keeps them, and it is said', await then("F.said().includes('data.csv was changed by another program. The Editor here has other changes, not saved: compare them.')"), True)
        check(f'there, {where}: ... its text', await page.ev("G.text('data.csv')"), '1,2\n3,4\n9,9\n')
        check(f'there, {where}: ... compared', await page.ev("G.link('compare them')"), True)
        await until(page, "F.rows && PL.app.docs.some((d) => /data.csv/.test(d.title) && d.kind !== 'file')", 5)
        # new, in a new folder
        await page.ev("K.write('Work/fresh/new.m', 'n = 1;\\n').then(() => K.write('Work/beside.m', 'b = 5;\\n'))")
        check(f'there, {where}: new files are in the Current Folder', await then("G.names().startsWith('fresh sub beside.m')"), True)
        # deleted
        await page.ev("K.remove('Work/run_me.m')")
        check(f'there, {where}: a file deleted there is closed in the Editor', await then("!G.ed('run_me.m')"), True)
        check(f'there, {where}: ... it is said', await page.ev("F.said().includes('run_me.m was deleted by another program.')"), True)
        await page.ev("K.remove('Work/data.csv')")
        check(f'there, {where}: one with changes not saved stays', await then("F.said().includes('data.csv was deleted by another program. The Editor has its text, not saved: saved, the file is there again.')"), True)
        await page.ev("PL.app.save(G.ed('data.csv')).then(() => 1)")
        check(f'there, {where}: ... and saved is there again', await page.ev("K.read('Work/data.csv')"), '1,2\n3,4\n9,9\n')
        await page.ev("K.remove('Work/fresh')")
        check(f'there, {where}: a folder deleted there', await then("!G.names().includes('fresh')"), True)
        # in a program: the new function, at once (a folder of the disk is looked at before the program runs. The browser's word
        # of it may come late; and a look that takes long, on a busy computer, is said, to run it again)
        await page.ev("K.write('Work/beside.m', 'b = 77;\\n')")
        await asyncio.sleep(0.5)
        await page.ev(look + '1')
        for _ in range(20):
            was = len(await page.ev('F.said()'))
            await command(page, 'beside; disp(b + 1)')
            now = (await page.ev('F.said()'))[was:]
            if '78' in now or (silent and 'still being looked through' not in now):
                break
            await asyncio.sleep(0.25)
        check(f'there, {where}: a program changed there runs as it is there', '78' in now, True)
        # both at once: one text at both. (The other's may be gone, when it was written in the moment, less than a millisecond
        # on a computer at rest, between the last look at the file and the new one being put in its place: no page can see that.)
        await page.ev(f"PL.app.openFile('{W}/twice.m').then(() => 1)")
        await page.ev(f"Promise.all([K.write('Work/twice.m', 'theirs\\n'), PL.engine.fs('write', {{ path: '{W}/twice.m', data: 'mine\\n' }}).catch(() => 0)]).then(() => 1)")
        await then(f"K.read('Work/twice.m').then((t) => F.read('{W}/twice.m').then((u) => t === u))")
        await asyncio.sleep(1.0)
        both = await page.ev(f"K.read('Work/twice.m').then((t) => F.read('{W}/twice.m').then((u) => [t, u]))")
        check(f'there, {where}: changed here and there at once: one text at both', both[0] == both[1] and both[0] in ('theirs\n', 'mine\n'), True)
        # one after the other, with no look between: the later text stands, the other is among the versions
        old = f"PL.engine.versions('of', {{ path: '{W}/twice.m' }}).then((l) => Promise.all(l.map((v) => PL.engine.versions('read', {{ n: v.id }}))))"
        await page.ev(f"K.write('Work/twice.m', 'theirs first\\n').then(() => PL.engine.fs('write', {{ path: '{W}/twice.m', data: 'mine after\\n' }})).then(() => 1)")
        check(f'there, {where}: changed there and then here: the later text stands, the other among its versions',
              [await page.ev("K.read('Work/twice.m')"), await page.ev(f"F.read('{W}/twice.m')"), 'theirs first\n' in await page.ev(old)], ['mine after\n', 'mine after\n', True])
        await page.ev(f"PL.engine.fs('write', {{ path: '{W}/twice.m', data: 'mine first\\n' }}).then(() => K.write('Work/twice.m', 'theirs after\\n')).then(() => 1)")
        check(f'there, {where}: ... here and then there', [await then(f"F.read('{W}/twice.m').then((t) => t === 'theirs after\\n')"), 'mine first\n' in await page.ev(old)], [True, True])
        await finish(page, f'there, {where}')
    except BaseException:
        await page.close()
        raise


async def sec_there():
    await there(False)


async def sec_silent():
    await there(True)


async def sec_looking():
    # a look at the folder that takes longer than a program waits for it: one that has no end, from the time the test says so
    page = await opened(silent=True, init=cdp.changed_worker(r"""text.replace('=> s.unseen)', '=> s.unseen || self.LONG)')
      .replace('s.looked()', '(self.LONG ? new Promise(() => {}) : s.looked())')
      + '\nconst long = new BroadcastChannel("long"); long.onmessage = (e) => { self.LONG = e.data; long.postMessage(1); };' """))
    try:
        said = "F.said().split('Warning: the folder Work is still being looked through. If another program has just changed a file in it, run this again in a moment.').length - 1"
        async def takes_long(yes):
            await page.ev(f"new Promise((res) => {{ const c = new BroadcastChannel('long'); c.onmessage = () => {{ c.close(); res(1); }}; c.postMessage({json.dumps(yes)}); }})")
        await command(page, 'x = 5 * 7')
        check('looking: the folder is known: a program runs without a word of it', [await page.ev(said), '35' in await page.ev('F.said()')], [0, True])
        await takes_long(True)
        await command(page, 'x = 6 * 7')
        check('looking: a look that does not end holds no program up, and that is said', [await page.ev(said), '42' in await page.ev('F.said()')], [1, True])
        await takes_long(False)
        await command(page, 'x = 7 * 7')
        check('looking: ... when it is over, no more', [await page.ev(said), '49' in await page.ev('F.said()')], [1, True])
        # right after a look that took its time the next is put off: a program has what has changed all the same, and the rest of
        # the desktop in a while
        await page.ev(f"PL.app.openFile('{W}/twice.m').then(() => 1)")
        await page.ev("(() => { const own = PL.engine.disk; PL.engine.disk = function (op, a) { const p = own.call(this, op, a); return op === 'look' ? p.then((r) => K.wait(900).then(() => r)) : p; }; return PL.disk.look().then(() => 1); })()")
        await page.ev("K.write('Work/twice.m', 'function y = twice(x)\\ny = 30*x;\\nend\\n').then(() => { window.dispatchEvent(new Event('focus')); return 1; })")
        await command(page, 'twice(5)')
        check('looking: changed right after a look that took long: a program runs as it is there', '150' in await page.ev('F.said()'), True)
        await page.ev("PL.disk.look().then(() => K.write('Work/twice.m', 'function y = twice(x)\\ny = 40*x;\\nend\\n')).then(() => { window.dispatchEvent(new Event('focus')); return 1; })")
        check('looking: ... and the Editor has it, not at once but by itself', [await page.ev("G.text('twice.m').includes('40*x')"), await until(page, "G.text('twice.m').includes('40*x')", 20)], [False, True])
        await finish(page, 'looking')
    except BaseException:
        await page.close()
        raise


# ---- the next visit ------------------------------------------------------------------------------------------------------------

async def sec_visit():
    page = await opened()
    try:
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => PL.app.openFile('{W}/twice.m')).then(() => PL.app.cd('{W}/sub')).then(() => 1)")
        await page.ev("G.type('run_me.m', 'z = 3;\\n')")
        await page.ev(f"F.write('{HOME}/mine.m', 'm = 1;\\n').then(() => PL.app.openFile('{HOME}/mine.m')).then(() => 1)")
        await page.ev("PL.app.showDoc(G.ed('twice.m')); 1")
        await asyncio.sleep(1.2)
        # the browser lets the page in as before
        check('visit: the page opened anew', await again(page), 'ready')
        check('visit: the folder is open, one is where one was', (await page.ev('PL.app.cwd'), await page.ev('G.names()')), (f'{W}/sub', 'deep.m'))
        check('visit: the files open in it, and the one of the home folder', await page.ev("PL.app.docs.filter((d) => d.kind === 'file').map((d) => d.title).sort().join()"), 'mine.m,run_me.m,twice.m')
        check('visit: the one in front', await page.ev('PL.app.current.title'), 'twice.m')
        check('visit: what was not saved', (await page.ev("G.text('run_me.m')"), await page.ev("G.ed('run_me.m').dirty"), await page.ev("K.read('Work/run_me.m')")), ('x = twice(21);\nz = 3;\n', True, 'x = twice(21);\n'))
        check('visit: no question', (await page.ev('K.asked'), await page.ev("F.said().includes('Open it again')")), (0, False))
        # it asks first
        await page.ev("K.may('prompt')")
        check('visit: when the browser asks first', await again(page), 'ready')
        check('visit: ... the home folder, and the files of that', (await page.ev('PL.app.cwd'), await page.ev("PL.app.docs.filter((d) => d.kind === 'file').map((d) => d.title).join()")), (HOME, 'mine.m'))
        check('visit: ... a line that opens it', await page.ev("F.said().includes('The folder Work on your computer was open at your last visit. Open it again')"), True)
        check('visit: nothing is asked unasked', await page.ev('K.asked'), 0)
        check('visit: the text not saved is kept meanwhile', await page.ev(f"!!PL.util.store.get('draft:{W}/run_me.m', null)"), True)
        await page.ev("K.say('denied'); G.link('Open it again')")
        check('visit: No to the browser', await until(page, "G.toasts().includes('The browser does not let the page into Work.')", 5), True)
        # a further visit without opening it: nothing of it is forgotten
        check('visit: once more', await again(page), 'ready')
        await page.ev("K.say('granted'); G.link('Open it again')")
        check('visit: Yes: the files are back', await until(page, "G.ed('run_me.m') && G.ed('twice.m') && PL.app.docs.filter((d) => d.kind === 'file').length", 10), 3)
        check('visit: ... with what was not saved', await until(page, "G.text('run_me.m') === 'x = twice(21);\\nz = 3;\\n' && G.ed('run_me.m').dirty", 5), True)
        check('visit: ... and the folder', await until(page, f"PL.app.cwd === '{W}/sub'", 5), True)
        check('visit: it was asked once', await page.ev('K.asked'), 1)
        check('visit: it is said which text is not saved', await page.ev("/run_me.m/.test(F.said())"), True)
        # gone in the meantime
        await page.ev("PL.app.closeDocs([...PL.app.docs].filter((d) => !d.dirty)).then(() => PL.app.save(G.ed('run_me.m'))).then(() => PL.app.closeDoc(G.ed('run_me.m'))).then(() => 1)")
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await asyncio.sleep(0.5)
        other = await cdp.open_page(f'{D.BASE}/pylab/css/pylab-dock.css', beside=page, init=DISK)
        await until(other, "document.readyState === 'complete'", 10)
        await other.ev("K.remove('Work')")
        await other.close()
        await page.call('Page.navigate', {'url': f'{D.BASE}/pylab.html'}, session=page.sid)
        await asyncio.sleep(0.3)
        check('visit: the folder is gone from the disk', await cdp.wait_engine(page), 'ready')
        await page.ev(D.HELPERS)
        await page.ev(T.MORE)
        await page.ev(MORE)
        check('visit: ... it is said, once', await until(page, "F.said().includes('The folder Work on your computer, open at your last visit, is not open now: it is no longer there.')", 5), True)
        check('visit: ... the home folder', await page.ev('PL.app.cwd'), HOME)
        check('visit: ... and is not tried at the next one', await until(page, "G.known().then((k) => !k.includes(' open'))", 5), True)
        await finish(page, 'visit')
    except BaseException:
        await page.close()
        raise


async def sec_restart():
    page = await opened()
    try:
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => 1)")
        await page.ev("G.type('run_me.m', 'z = 3;\\n')")
        await command(page, 'x = 5;')
        # a program that writes much, stopped with Python while it does
        await page.ev("PL.app.runCommand(\"writematrix(1:3, 'last.csv'); while true, end\"); 1")
        await until(page, 'PL.engine.busy', 5)
        await asyncio.sleep(0.5)
        await page.ev("PL.app.restartEngine(); 1")
        await until(page, "F.dialog().includes('your files stay')", 5)
        await page.ev("F.press('Restart')")
        await until(page, "PL.engine.state !== 'ready'", 10)
        check('restart: what a program wrote just before is on the disk', await page.ev("K.read('Work/last.csv')"), '1,2,3\n')
        check('restart: Python started anew', await cdp.wait_engine(page), 'ready')
        check('restart: the folder is open again', await until(page, f"PL.app.cwd === '{W}' && G.names().includes('last.csv')", 10), True)
        check('restart: the file open in it, with what is not saved', (await page.ev("G.text('run_me.m')"), await page.ev("G.ed('run_me.m').dirty")), ('x = twice(21);\nz = 3;\n', True))
        await command(page, "run_me; disp(x + 1); disp(pwd)")
        said = (await page.ev('F.said()'))[-60:]
        check('restart: a program in it', '43' in said and '/disk/Work' in said, True)
        await page.ev("PL.app.save(G.ed('run_me.m')).then(() => 1)")
        check('restart: saved', await page.ev("K.read('Work/run_me.m')"), 'x = twice(21);\nz = 3;\n')
        await finish(page, 'restart')
    except BaseException:
        await page.close()
        raise


# ---- many deleted ---------------------------------------------------------------------------------------------------------------

async def sec_many():
    files = {f'Work/run{i}.txt': f'text {i}\n' for i in range(1, 16)}
    page = await opened({**files, 'Work/keep.m': 'k = 1;\n'})
    try:
        await command(page, "delete('run1.txt'); delete('run2.txt')")
        check('many: a few go at once', await until(page, "K.tree('Work').then((t) => !t.includes('run1.txt') && !t.includes('run2.txt'))", 6), True)
        await command(page, "delete('run*.txt')")
        check('many: many are asked about', await until(page, "F.dialog().includes('A program has deleted 13 files of Work here. Delete them on your computer too?') && F.dialog().includes('run15.txt')", 6), True)
        check('many: they are on the disk still', await page.ev("K.tree('Work').then((t) => t.split(' ').length)"), 14)
        await page.ev("F.press('Bring Them Back')")
        check('many: Bring Them Back', await until(page, "G.names().split(' ').length === 14 && G.toasts().includes('The 13 files are back.')", 6), True)
        await command(page, "disp(strtrim(fileread('run15.txt')))")
        check('many: ... with their texts', 'text 15' in (await page.ev('F.said()'))[-40:], True)
        await command(page, "delete('run*.txt')")
        await until(page, "F.dialog().includes('13 files')", 6)
        await page.ev("F.press('Delete on the Computer')")
        check('many: Delete on the Computer', await until(page, "K.tree('Work').then((t) => t === 'keep.m')", 6), True)
        check('many: they are among the deleted files', await page.ev('F.gone(15)'), 15)
        # deleted by the person in the Current Folder: that was asked before
        await page.ev(f"K.all({json.dumps(files)})")
        await until(page, "window.dispatchEvent(new Event('focus')) && G.names().split(' ').length === 16", 8)
        await page.ev("PL.app.folder.removeAll(PL.app.folder.items.filter((i) => i.name.startsWith('run'))); 1")
        await until(page, "F.dialog().includes('Delete these 15')", 5)
        await page.ev("F.press('Delete')")
        check('many: by the person: no second question', await until(page, "K.tree('Work').then((t) => t === 'keep.m')", 8), True)
        await asyncio.sleep(0.6)
        check('many: ... none at all', await page.ev("document.querySelectorAll('.pl-dialog').length"), 0)
        await finish(page, 'many')
    except BaseException:
        await page.close()
        raise


# ---- closed -----------------------------------------------------------------------------------------------------------------------

async def sec_close():
    page = await opened()
    try:
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => PL.app.openFile('{W}/twice.m')).then(() => 1)")
        await page.ev("G.type('run_me.m', 'z = 3;\\n')")
        check('close: in the menu of places', (await page.ev('G.places()')).split(' | ')[2:], ['*Work', 'Open a folder…', 'Close Work', 'Type a path…'])
        await page.ev("F.pick('Close Work')")
        check('close: it asks about what is not saved', await until(page, "F.dialog().includes('run_me.m') && F.dialog()", 5) is not None, True)
        await page.ev("F.press('Cancel')")
        await asyncio.sleep(0.4)
        check('close: Cancel: it stays open', (await page.ev(f"PL.disk.known.get('{W}').live"), await page.ev("!!G.ed('run_me.m')")), (True, True))
        await page.ev("G.places(); F.pick('Close Work')")
        await until(page, "!!document.querySelector('.pl-dialog')", 5)
        await page.ev("F.press('Save') || F.press('Yes')")
        check('close: Save: closed, and it says so', await until(page, "G.toasts().includes('Work is closed. Its files are on your computer as they were.')", 6), True)
        check('close: ... the text is on the disk', await page.ev("K.read('Work/run_me.m')"), 'x = twice(21);\nz = 3;\n')
        check('close: ... its files are closed, one is at home', (await page.ev("PL.app.docs.filter((d) => d.kind === 'file').length"), await page.ev('PL.app.cwd')), (0, HOME))
        check('close: ... nothing of it is here', await page.ev(f"PL.engine.fs('exists', {{ path: '{W}' }})"), False)
        check('close: a file that is opened after that opens it again', await page.ev(f"PL.app.openFile('{W}/twice.m').then((d) => d && d.title)"), 'twice.m')
        check('close: ... without going there', (await page.ev('PL.app.cwd'), await page.ev(f"PL.disk.known.get('{W}').live")), (HOME, True))
        # one that cannot be written
        await page.ev(f"PL.app.cd('{W}').then(() => K.hold('Work/data.csv'))")
        await command(page, "writematrix(magic(3), 'data.csv')")
        check('close: a file that another program holds: it is said', await until(page, "F.said().includes('data.csv is not on your computer as it is here: another program has it open, or it may not be changed.')", 8), True)
        await page.ev(f"PL.app.closeDocs([...PL.app.docs]).then(() => {{ G.places(); return F.pick('Close Work'); }})")
        check('close: closing asks about it', await until(page, "F.dialog().includes('data.csv could not be written to the disk. Close Work all the same? What is not written there is lost.')", 6), True)
        await page.ev("F.press('Cancel')")
        await asyncio.sleep(0.3)
        check('close: Cancel: it is still open, with the text here', (await page.ev(f"PL.disk.known.get('{W}').live"), await page.ev(f"F.read('{W}/data.csv')")), (True, '8,1,6\n3,5,7\n4,9,2\n'))
        await page.ev('K.letGo()')
        await command(page, "x = 1;")
        await page.ev(f"F.write('{W}/other.m', 'o;\\n')")
        await page.ev("G.places(); F.pick('Close Work')")
        await until(page, "F.dialog().includes('could not be written')", 4)
        await page.ev("F.press('Close It')")
        check('close: Close It', await until(page, f"!PL.disk.known.get('{W}').live", 6), True)
        check('close: the menu offers it again', (await page.ev('G.places()')).split(' | ')[2:], ['Open Work again', 'Open a folder…', 'Type a path…'])
        await page.ev("F.pick('Open Work again')")
        check('close: ... opened again', await until(page, f"PL.app.cwd === '{W}'", 6), True)
        await finish(page, 'close')
    except BaseException:
        await page.close()
        raise


# ---- places ------------------------------------------------------------------------------------------------------------------------

async def sec_places():
    page = await opened({**FILES, 'Papers/one/a.m': 'a = 1;\n', 'Papers/two/b.m': 'b = 2;\n', 'Other/Work/w.m': 'w = 3;\n'})
    try:
        check('places: the button says where one is', await page.ev("[PL.app.btnPlaces.getAttribute('aria-label'), PL.app.crumbs.textContent]"), ['Places (this folder is on your computer)', '/disk›Work'])
        check('places: the menu', await page.ev('G.places()'), 'Home folder | Examples | *Work | Open a folder… | Close Work | Type a path…')
        await page.ev("F.pick('Home folder')")
        check('places: Home folder', await until(page, f"PL.app.cwd === '{HOME}'", 5), True)
        check('places: the button there', await page.ev("PL.app.btnPlaces.getAttribute('aria-label')"), 'Places')
        await page.ev("G.places(); F.pick('Work')")
        check('places: back in Work', await until(page, f"PL.app.cwd === '{W}'", 5), True)
        await page.ev("G.places(); F.pick('Type a path')")
        check('places: Type a path…', await until(page, "document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.value", 5), W)
        await page.ev("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1")
        await page.ev('PL.app.folder.folderMenu(100, 300)')
        check('places: in the Current Folder’s menu', await page.ev("F.menu().filter((m) => /computer|Close Work/.test(m))"), ['Open a folder on your computer…', 'Close Work'])
        await page.ev('G.shut()')
        # the folder itself
        await page.ev("PL.app.cd('/disk').then(() => PL.app.folder.refresh()).then(() => 1)")
        await page.ev("PL.app.folder.removeAll(PL.app.folder.items); 1")
        await until(page, "F.dialog().includes('Delete the folder Work')", 5)
        await page.ev("F.press('Delete')")
        check('places: the folder itself is not deleted', await until(page, "G.toasts().includes('Could not delete Work: it is a folder of your computer that is open here: close it instead')", 5), True)
        check('places: ... all is there', await page.ev("K.read('Work/run_me.m')"), 'x = twice(21);\n')
        check('places: nor renamed', await page.ev(f"PL.engine.fs('rename', {{ from: '{W}', to: '/disk/New' }}).catch((e) => e.message)"), 'it is a folder of your computer that is open here: close it instead')
        check('places: nothing is made beside it', await page.ev("PL.engine.fs('write', { path: '/disk/Nowhere/x.m', data: '1' }).catch((e) => e.message)"), 'its folder is not open')
        # one in it
        await page.ev(f"PL.app.openFile('{W}/sub/deep.m').then(() => 1)")
        await page.ev("K.next = 'Work/sub'; G.strip('Open Folder…')")
        check('places: a folder in one that is open: one goes there', await until(page, f"PL.app.cwd === '{W}/sub' && G.toasts().includes('sub is in Work, which is open already.')", 6), True)
        check('places: ... and it is no other', await page.ev('PL.disk.known.size'), 1)
        await page.ev("K.next = 'Work'; G.strip('Open Folder…')")
        check('places: the same once more', await until(page, f"PL.app.cwd === '{W}' && PL.disk.known.size", 6), 1)
        # two of the same name
        await page.ev("K.next = 'Other/Work'; G.strip('Open Folder…')")
        check('places: another of the same name', await until(page, "PL.app.cwd === '/disk/Work 2' && G.names()", 6), 'w.m')
        await command(page, 'w; disp(w + 1)')
        check('places: a program in a folder with a space', '4' in (await page.ev('F.said()'))[-12:], True)
        check('places: both are open', await page.ev('G.places()'), 'Home folder | Examples | Work | *Work 2 | Open a folder… | Close Work 2 | Type a path…')
        await page.ev('G.shut()')
        # one around one that is open
        await page.ev("K.next = 'Papers/one'; G.strip('Open Folder…')")
        await until(page, "PL.app.cwd === '/disk/one'", 6)
        await page.ev("PL.app.openFile('/disk/one/a.m').then(() => 1)")
        await page.ev("G.type('a.m', 'more = 1;\\n')")
        await page.ev("K.next = 'Papers'; G.strip('Open Folder…')")
        check('places: a folder around one that is open', await until(page, "PL.app.cwd === '/disk/Papers' && G.names()", 6), 'one two')
        check('places: ... the file open in it is one of this now, with its text', await until(page, "G.ed('a.m') && G.ed('a.m').key === '/disk/Papers/one/a.m' && G.text('a.m')", 5), 'a = 1;\nmore = 1;\n')
        await page.ev("PL.app.save(G.ed('a.m')).then(() => 1)")
        check('places: ... and is saved there', await page.ev("K.read('Papers/one/a.m')"), 'a = 1;\nmore = 1;\n')
        check('places: ... the one in it is no folder of its own any longer', await page.ev("[PL.disk.known.has('/disk/one'), PL.engine.disk('list').then((l) => 1) && 1]"), [False, 1])
        check('places: what is open', await page.ev("PL.engine.disk('list').then((l) => l.map((x) => x.root).sort())"), ['/disk/Papers', W, '/disk/Work 2'])
        await finish(page, 'places')
    except BaseException:
        await page.close()
        raise


# ---- trouble -------------------------------------------------------------------------------------------------------------------------

async def sec_trouble():
    page = await opened()
    try:
        # taken away while it is open (a stick pulled out, a share that is gone), and there again
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => 1)")
        await page.ev("K.remove('Work')")
        await until(page, "window.dispatchEvent(new Event('focus')) && !PL.app.diskEl.hidden", 10)
        check('trouble: a folder that is not to be had: the status bar', await page.ev('[PL.app.diskEl.hidden, PL.app.diskEl.textContent]'), [False, 'Work not reached'])
        check('trouble: ... and once in the Command Window', (await page.ev('F.said()')).count('The folder Work on your computer cannot be reached: it is no longer there. What you change in it meanwhile is in this tab only.'), 1)
        check('trouble: the files are here still', (await page.ev('G.names()'), await page.ev("!!G.ed('run_me.m')")), ('sub data.csv run_me.m twice.m', True))
        await page.ev("G.type('run_me.m', 'z = 4;\\n')")
        await page.ev("PL.app.save(G.ed('run_me.m')).then(() => 1)")
        check('trouble: a file that is saved meanwhile stays one that is not on the disk', await page.ev('PL.disk.unsafe()'), True)
        await page.ev("window.dispatchEvent(new Event('focus')); K.wait(1600).then(() => { window.dispatchEvent(new Event('focus')); return K.wait(500); })")
        check('trouble: nothing is said again', (await page.ev('F.said()')).count('cannot be reached'), 1)
        await page.ev(f"K.all({json.dumps({k: v for k, v in FILES.items() if 'git' not in k and 'node' not in k and 'run_me' not in k})})")
        await page.ev("PL.app.diskEl.click(); 1")
        ok = await until(page, "PL.app.diskEl.hidden && F.said().includes('Work is in step with your computer again.')", 10)
        check('trouble: there again: in step', ok, True)
        check('trouble: ... with what was saved meanwhile', await page.ev("G.out('Work/run_me.m', 'x = twice(21);\\nz = 4;\\n')"), True)
        # one file that cannot be written
        await page.ev("K.hold('Work/twice.m')")
        await page.ev(f"PL.app.openFile('{W}/twice.m').then(() => 1)")
        await page.ev("G.type('twice.m', '% more\\n')")
        await page.ev("PL.app.save(G.ed('twice.m')).then(() => 1)")
        check('trouble: a file that is not taken: it is said, and why', await until(page, "G.toasts().includes('another program has it open, or it may not be changed') || F.said().includes('twice.m is not on your computer as it is here: another program has it open, or it may not be changed.')", 6), True)
        check('trouble: ... it is still one with changes', await page.ev("G.ed('twice.m').dirty"), True)
        await page.ev('K.letGo()')
        await page.ev("PL.app.save(G.ed('twice.m')).then(() => 1)")
        check('trouble: saved again when it is free', (await page.ev("K.read('Work/twice.m')"), await page.ev("G.ed('twice.m').dirty")), ('function y = twice(x)\ny = 2*x;\nend\n% more\n', False))
        # too large
        await page.ev("(async () => { const d = await K.dir('Huge'); for (let i = 0; i < 101; i++) { const s = await d.getDirectoryHandle(`s${i}`, { create: true }); await Promise.all(Array.from({ length: 100 }, (_, k) => s.getFileHandle(`f${k}.txt`, { create: true }))); } return 1; })()")
        await page.ev("K.next = 'Huge'; G.strip('Open Folder…')")
        check('trouble: a folder with too many files', await until(page, "G.toasts().includes('Huge was not opened: it holds more than 10,000 files.')", 30), True)
        check('trouble: ... nothing is left of it', (await page.ev("PL.engine.fs('exists', { path: '/disk/Huge' })"), await page.ev("PL.disk.known.has('/disk/Huge')"), await page.ev('PL.app.cwd')), (False, False, W))
        await finish(page, 'trouble')
    except BaseException:
        await page.close()
        raise


# ---- everywhere else that has files -----------------------------------------------------------------------------------------------------

async def sec_storage():
    page = await opened()
    try:
        await page.ev(f"PL.app.openFile('{W}/run_me.m').then(() => 1)")
        await page.ev("G.type('run_me.m', 'second = 2;\\n')")
        await page.ev("PL.app.save(G.ed('run_me.m')).then(() => 1)")
        # its versions
        check('storage: a file’s earlier version', await page.ev(f"F.of('{W}/run_me.m', 1)"), 1)
        await page.ev(f"PL.app.openVersions('{W}/run_me.m'); 1")
        await until(page, "F.rows().length > 0", 6)
        check('storage: ... compared', any(r.startswith('+') and 'second = 2;' in r for r in await page.ev('F.rows()')) or any('second = 2;' in r for r in await page.ev('F.rows()')), True)
        # deleted, and restored where it was: on the disk
        await page.ev(f"PL.engine.fs('remove', {{ path: '{W}/sub/deep.m' }}).then(() => 1)")
        await page.ev('F.gone(1)')
        await page.ev('PL.app.deletedFiles(); 1')
        check('storage: a deleted file is listed with its folder', await until(page, "document.querySelector('.pl-deleted tbody td')?.textContent", 5), 'deep.m/disk/Work/sub')
        await page.ev("[...document.querySelectorAll('.pl-deleted button')].find((b) => b.getAttribute('aria-label') === 'Restore deep.m').click()")
        check('storage: restored on the disk', await page.ev("G.out('Work/sub/deep.m', 'd = 1;\\n')"), True)
        await page.ev("F.press('Close')")
        # Files and Storage
        await page.ev("G.strip('Files and Storage')")
        await until(page, "F.dialog().includes('Folders on your computer')", 6)
        said = await page.ev('F.dialog()')
        check('storage: Files and Storage has the folder', 'Work' in said and '4 files' in said and 'a backup of your files here does not have it' in said, True)
        check('storage: ... with what can be done', await page.ev("[...document.querySelectorAll('.pl-dialog button')].map((b) => b.getAttribute('aria-label')).filter((x) => x && x.endsWith('Work'))"), ['Close Folder: Work'])
        await page.ev("document.querySelector('.pl-dialog [aria-label=\"Close Folder: Work\"]').click(); 1")
        await until(page, "!!document.querySelector('.pl-dialog [aria-label=\"Open Again: Work\"]')", 6)
        check('storage: closed there', await page.ev("[...document.querySelectorAll('.pl-dialog button')].map((b) => b.getAttribute('aria-label')).filter((x) => x && x.endsWith('Work')).join()"), 'Open Again: Work,Forget: Work')
        await page.ev("document.querySelector('.pl-dialog [aria-label=\"Open Again: Work\"]').click(); 1")
        await until(page, "!!document.querySelector('.pl-dialog [aria-label=\"Close Folder: Work\"]')", 6)
        check('storage: opened there', await page.ev(f"PL.disk.known.get('{W}').live"), True)
        await page.ev("F.press('Close')")
        # what was open lately, and the search
        await page.ev("PL.app.startPage(); 1")
        check('storage: the start page has it among the recent files', await until(page, "[...document.querySelectorAll('.pl-start button')].some((b) => b.textContent.startsWith('run_me.m') && b.textContent.includes('Work'))", 6), True)
        check('storage: ... and a button for a folder', await page.ev("[...document.querySelectorAll('.pl-start button')].some((b) => b.textContent.startsWith('Open Folder…'))"), True)
        # Find Files
        await page.ev("PL.app.cd('/disk/Work').then(() => { PL.app.findFiles('second'); return 1; })")
        check('storage: Find Files looks in it', await until(page, "[...document.querySelectorAll('.pl-ff-list')].some((d) => d.textContent.includes('run_me.m') && d.textContent.includes('second = 2;'))", 8), True)
        await finish(page, 'storage')
    except BaseException:
        await page.close()
        raise


async def sec_pool():
    page = await opened({'Work/part.m': 'function y = part(k)\ny = k^2;\nwritematrix(y, sprintf(\'part%d.csv\', k));\nend\n', 'Work/base.csv': '100\n'})
    try:
        await command(page, "s = zeros(1, 4); parfor k = 1:4, s(k) = part(k) + readmatrix('base.csv'); end, disp(sum(s))")
        await idle(page)
        check('pool: functions and data of the folder in a parallel loop', '430' in (await page.ev('F.said()'))[-40:], True)
        check('pool: ... what its passes write is on the disk', await until(page, "Promise.all([1, 2, 3, 4].map((k) => K.read(`Work/part${k}.csv`))).then((l) => l.join('') === '1\\n4\\n9\\n16\\n')", 10), True)
        await finish(page, 'pool')
    except BaseException:
        await page.close()
        raise


async def sec_tabs():
    page = await opened()
    other = None
    try:
        other = await T.fresh(beside=page, init=DISK)
        await other.ev(MORE)
        check('tabs: another tab has the folder open too', await until(other, f"PL.disk.known.get('{W}')?.live", 8), True)
        await page.ev(f"PL.app.openFile('{W}/twice.m').then(() => 1)")
        await other.ev(f"PL.app.openFile('{W}/twice.m').then(() => 1)")
        await other.ev("G.type('twice.m', '% of the other tab\\n')")
        await other.ev("PL.app.save(G.ed('twice.m')).then(() => 1)")
        check('tabs: saved in one, it is so in the other', await until(page, "G.text('twice.m').includes('% of the other tab')", 8), True)
        await command(page, "writematrix(1, 'by_first.csv')")
        check('tabs: a file made in one is listed in the other', await until(other, f"F.names('{W}').then((s) => s.includes('by_first.csv'))", 8), True)
        await other.close()
        await finish(page, 'tabs')
    except BaseException:
        if other and not other.closed:
            await other.close()
        await page.close()
        raise


# ---- how it looks ------------------------------------------------------------------------------------------------------------------------

async def sec_shown():
    page = await opened(width=1280, height=800)
    try:
        r = await page.ev("(() => { PL.app.showStrip('home'); const s = PL.app.stripEl; return [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight]; })()")
        check('shown: the toolstrip has room for it at 1280', r, [0, 0])
        check('shown: the button’s words are not cut', await page.ev("(() => { const b = [...document.querySelectorAll('.pl-strip button')].find((x) => x.textContent === 'Open Folder…'); return b.scrollWidth <= b.clientWidth + 1; })()"), True)
        await finish(page, 'shown')
    except BaseException:
        await page.close()
        raise


async def sec_without():
    page = await T.fresh(init='delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker;')
    try:
        await page.ev(MORE)
        check('without: no button', await page.ev("G.strip('Open Folder…')"), None)
        check('without: ... the menu of places without it', await page.ev('G.places()'), '*Home folder | Examples | Type a path…')
        await page.ev('G.shut(); PL.app.folder.folderMenu(100, 300)')
        check('without: ... nor in the folder’s menu', await page.ev("F.menu().filter((m) => /computer/.test(m))"), [])
        await page.ev("G.shut(); G.strip('Files and Storage')")
        await until(page, "F.dialog().includes('Your files')", 6)
        check('without: ... nor in Files and Storage', 'Folders on your computer' in await page.ev('F.dialog()'), False)
        await page.ev("F.press('Close')")
        await finish(page, 'without')
    except BaseException:
        await page.close()
        raise


SECTIONS = {'open': sec_open, 'there': sec_there, 'silent': sec_silent, 'looking': sec_looking, 'visit': sec_visit, 'restart': sec_restart, 'many': sec_many, 'close': sec_close,
            'places': sec_places, 'trouble': sec_trouble, 'storage': sec_storage, 'pool': sec_pool, 'tabs': sec_tabs, 'shown': sec_shown, 'without': sec_without}


async def main():
    page = await cdp.open_page(f'{D.BASE}/privacy.html')
    has = await page.ev("'showDirectoryPicker' in window")
    await page.close()
    if not has:
        print('this browser has no folders of the computer for a page: only what it shows then')
        return await cdp.run_parts({'without': sec_without}, check)
    return await cdp.run_parts(SECTIONS, check)


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
