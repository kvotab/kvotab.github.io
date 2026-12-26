#!/usr/bin/env python3
"""pylab.html in a real browser: the files kept, and what they were.

- merge: the file store by itself (no Python): three of them on one IndexedDB,
  each with files in a memory of its own, changed at random at the same time.
  In the end all have the same files, and no text is gone that nobody wrote
  over or deleted.
- layout: what is kept has the form Emscripten's IDBFS gives it, and what
  that has kept is read; a database closed by the browser is opened again; no
  room: the versions give theirs up first.
- tabs: two tabs of the page at once: files made, changed and deleted in one
  are so in the other, also in its Editor, where what is not saved stays.
- versions: a file's earlier versions, compared with the file now and with
  each other, put back, and as a copy; the keys; a narrow window.
- compare: the Editor's text with the saved file, two files of a folder,
  another file asked for.
- deleted: what the question before a deletion says, the files deleted listed,
  restored one by one and together, forgotten.
- backup: Files and Storage: how much there is, all of it as a ZIP file, and
  that file put back over other texts: replaced, kept, both.
- saveas: Save As into another folder, over a file that is there.
- safari: that Safari clears a page's files after seven days without it is told
  once, when a file is first saved, and in Files and Storage; not in an app.
- away: the store by itself again, left in the middle of its work with the
  browser's storage: nothing of it stands in the others' way, and it is done when
  the page is shown again, or by the store of another worker.
- left: the browser asks before the page is left whose files are still on their
  way; the page left at any moment, and started again.
- back: the page left for another of PyLAB's and gone back to; in Safari, left in
  the moment when Python has to be stopped: what was on its way is kept all the
  same.
- noanswer: a storage that does not answer: a start that waits says so, goes on
  when it does, or without the files; and what is not kept yet is told of.
- broken: Python that breaks down while it runs, and Python that cannot be
  fetched: what the page says, and the way on.

Start a server on the repository root and headless Chrome as README.md
says, on PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults 8811 and 9311), then

    python3 pylab/tests/test-ui-files.py                  # every section
    python3 pylab/tests/test-ui-files.py merge tabs       # the ones named
    python3 pylab/tests/test-ui-files.py --jobs 3         # three at a time

Exit status 0 when every check passes.
"""
import asyncio
import base64
import importlib.util
import io
import json
import os
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

_spec = importlib.util.spec_from_file_location('desk', os.path.join(HERE, 'test-ui-desk.py'))
D = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(D)
check, until, idle, command, vkey = D.check, D.until, D.idle, D.command, D.vkey
HOME = '/home/user'

# What the sections share, in the page: F.
MORE = r"""(() => {
  window.F = {
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    // a file's text as the browser's storage has it
    kept: (path) => new Promise((res) => { const o = indexedDB.open('/home/user', 21); o.onerror = () => res(null);
      o.onsuccess = () => { const q = o.result.transaction('FILE_DATA').objectStore('FILE_DATA').get(path); q.onsuccess = () => { o.result.close(); res(q.result && q.result.contents ? new TextDecoder().decode(q.result.contents) : null); }; }; }),
    write: (path, data) => PL.engine.fs('write', { path, data }).then(() => 1),
    read: (path) => PL.engine.fs('read', { path }).catch((e) => `none: ${e.message}`),
    remove: (path) => PL.engine.fs('remove', { path }).then(() => 1, () => 0),
    names: (dir) => PL.engine.call('list_dir', dir).then((r) => (r.items || []).map((i) => i.name).join(' ')),
    // the versions of a file, or the deleted files, once there are as many
    async of(path, n) { for (let i = 0; i < 400; i++) { const l = await PL.engine.versions('of', { path }); if (l.length >= n) return l.length; await F.wait(50); } return (await PL.engine.versions('of', { path })).length; },
    async gone(n) { for (let i = 0; i < 400; i++) { const l = await PL.engine.versions('deleted'); if (l.length >= n) return l.length; await F.wait(50); } return (await PL.engine.versions('deleted')).length; },
    // ... and their texts, the latest first
    texts: (path) => PL.engine.versions('of', { path }).then((l) => Promise.all(l.map((v) => PL.engine.versions('read', { n: v.id })))),
    cmp: () => PL.app.current.shown.cmp || PL.app.current.shown,
    // the rows of the comparison shown: a sign, the line at the left and the one at the right
    rows: () => [...F.cmp().table.tBodies[0].rows].map((r) => (r.classList.contains('is-fold') ? r.textContent : [r.cells[2].textContent || '=', r.cells[1].textContent, r.cells[4].textContent].join('|'))),
    marks: () => [...F.cmp().table.querySelectorAll('mark')].map((m) => m.textContent),
    act(label) { const b = [...F.cmp().acts.querySelectorAll('button')].find((x) => x.textContent === label); if (!b || b.disabled) return false; b.click(); return true; },
    dialog: () => { const d = [...document.querySelectorAll('.pl-dialog')].pop(); return d ? d.querySelector('.pl-dbody').textContent : ''; },
    press(label) { const d = [...document.querySelectorAll('.pl-dialog')].pop(); const b = d && [...d.querySelectorAll('button')].find((x) => x.textContent === label); if (!b || b.disabled) return false; b.click(); return true; },
    menu() { return [...document.querySelectorAll('.pl-menu [role^=menuitem]')].map((b) => b.querySelector('span:not(.chk)').textContent); },
    pick(start) { const b = [...document.querySelectorAll('.pl-menu [role^=menuitem]')].find((x) => x.textContent.startsWith(start)); if (!b || b.disabled) return false; b.click(); return true; },
    // (what is written is drawn in the next frame, which a busy computer lets wait)
    said: () => { PL.app.cmd._flushNow(); return PL.app.cmd.out.textContent; },
    toast: () => (document.querySelector('.pl-toast') || {}).textContent || '',
    folder: (name) => [...document.querySelectorAll('.pl-folder tr[data-name]')].find((r) => r.dataset.name === name),
  };
  return 1;
})()"""


async def fresh(beside=None, **how):
    if beside is None:
        page = await D.fresh(**how)
    else:
        page = await cdp.open_page(f'{D.BASE}/pylab.html', beside=beside, **how)
        page.boxes = []
        if await cdp.wait_engine(page) != 'ready':
            raise RuntimeError('the engine did not start')
        await idle(page)
        await page.ev(D.HELPERS)
    await page.ev(MORE)
    return page


async def write(page, path, text):
    return await page.ev(f'F.write({json.dumps(path)}, {json.dumps(text)})')


async def read(page, path):
    return await page.ev(f'F.read({json.dumps(path)})')


# ---- the store by itself ------------------------------------------------------------------------------------------------

# a file system in memory with what the store asks of Emscripten's, and its clock
FAKE = r"""(async () => {
  const mod = await import('/pylab/js/pylab-store.mjs?test');
  class FakeFS {
    constructor() { this.n = new Map([['/home/user', { dir: true, t: 1 }]]); this.id = 1; }
    isDir(m) { return (m & 61440) === 16384; }
    isFile(m) { return (m & 61440) === 32768; }
    _of(p) { const e = this.n.get(p); if (!e) throw Object.assign(new Error('no such file'), { errno: 44 }); return e; }
    readdir(d) { this._of(d); const q = `${d}/`; return ['.', '..', ...[...this.n.keys()].filter((p) => p.startsWith(q) && !p.slice(q.length).includes('/')).map((p) => p.slice(q.length))]; }
    lstat(p) { const e = this._of(p); return { mode: e.dir ? 16877 : e.mode || 33206, mtime: new Date(e.t), size: e.dir ? 4096 : e.data.length, ino: e.id }; }
    readFile(p) { return this._of(p).data.slice(); }
    writeFile(p, data) { const old = this.n.get(p); if (old && old.dir) throw new Error('a folder'); if (!this.n.has(p.slice(0, p.lastIndexOf('/')))) throw new Error('no folder'); this.n.set(p, { data: typeof data === 'string' ? new TextEncoder().encode(data) : data.slice(), t: Date.now(), mode: 33206, id: old ? old.id : this.id++ }); }
    mkdirTree(p) { const parts = p.split('/').slice(1); let q = ''; for (const s of parts) { q += `/${s}`; const e = this.n.get(q); if (e && !e.dir) throw new Error('a file'); if (!e) this.n.set(q, { dir: true, t: Date.now() }); } }
    chmod(p, m) { const e = this._of(p); if (!e.dir) e.mode = m; }
    utime(p, a, t) { this._of(p).t = t; }
    unlink(p) { if (this._of(p).dir) throw new Error('a folder'); this.n.delete(p); }
    rmdir(p) { if (!this._of(p).dir) throw new Error('a file'); if (this.readdir(p).length > 2) throw new Error('not empty'); this.n.delete(p); }
    rename(from, to) { const e = this._of(from); this.n.delete(from); this.n.set(to, e); if (e.dir) for (const p of [...this.n.keys()]) if (p.startsWith(`${from}/`)) { const x = this.n.get(p); this.n.delete(p); this.n.set(to + p.slice(from.length), x); } }
    text(p) { return new TextDecoder().decode(this._of(p).data); }
    all() { return [...this.n].filter(([p]) => p.startsWith('/home/user/')).map(([p, e]) => `${p} ${e.dir ? 'dir' : new TextDecoder().decode(e.data)}`).sort(); }
  }
  window.S = { ...mod, FakeFS, made: 0,
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    async kill(...names) { for (const n of names) await new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(); }); },
    async store(o = {}) { const fs = new FakeFS(); const h = new mod.HomeStore({ FS: fs, root: '/home/user', channel: 'test-files', ...o }); await h.load(); h.fs = fs; return h; } };
  return 1;
})()"""

MERGE = r"""(async (rounds, seed) => {
  await S.kill('/home/user', 'test-versions');
  const versions = new S.Versions({ name: 'test-versions' });
  versions.MOST_ONE = versions.MOST_ALL = Infinity;
  // (a storage that takes its time to answer: programs go on writing meanwhile)
  for (const what of ['has', 'add', 'moved']) { const ask = versions[what].bind(versions); versions[what] = async (...a) => { const x = await ask(...a); await S.wait(a.length % 2 + 1); return x; }; }
  let r = seed;
  const rnd = (k) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 2147483648 * k); };
  const stores = [];
  for (let i = 0; i < 3; i++) stores.push(await S.store({ versions }));
  const used = new Set(), written = [];          // the texts that somebody wrote over or deleted, seeing them; all of them
  const names = ['a.m', 'b.m', 'c.txt', 'd/e.m', 'd/f.m', 'd/g/h.m', 'i.m'].map((n) => `/home/user/${n}`);
  const under = (fs, p) => [...fs.n.keys()].filter((q) => (q === p || q.startsWith(`${p}/`)) && !fs.n.get(q).dir);
  const see = (fs, p) => { for (const q of under(fs, p)) used.add(fs.text(q)); };
  // (a program loses what it writes over before it was kept; the person's own hand, by fresh and passed, nothing)
  const over = (h, p, act, why) => {
    if (rnd(2)) { see(h.fs, p); act(); return; }
    const was = h.fresh(p, why);
    try { act(); } finally { h.passed(was); }
  };
  for (let k = 0; k < rounds; k++) {
    const h = stores[rnd(3)], fs = h.fs, p = names[rnd(names.length)], what = rnd(12);
    try {
      if (what < 7) { const t = `text ${written.length} of ${stores.indexOf(h)}`; fs.mkdirTree(p.slice(0, p.lastIndexOf('/'))); over(h, p, () => fs.writeFile(p, t)); written.push(t); }
      else if (what < 9) { if (fs.n.has(p)) over(h, p, () => fs.unlink(p), 'deleted'); }
      else if (what === 9) { if (fs.n.has('/home/user/d')) { const d = '/home/user/d'; over(h, d, () => { for (const q of [...fs.n.keys()].filter((x) => x.startsWith(`${d}/`)).sort().reverse()) fs.n.delete(q); fs.n.delete(d); }, 'deleted'); } }
      else { const to = names[rnd(names.length)]; if (fs.n.has(p) && to !== p && fs.n.has(to.slice(0, to.lastIndexOf('/')))) over(h, to, () => fs.rename(p, to)); }
    } catch (e) { return `round ${k}: ${e.message}`; }
    if (rnd(3) === 0) h.sync().catch(() => {});
    if (rnd(5) === 0) await S.wait(rnd(8));
  }
  // quiet: each until none has anything left to say
  for (let k = 0; k < 40; k++) { let n = 0; for (const h of stores) { const d = await h.sync(); if (d) n += d.got.length + d.gone.length + d.sent.length + d.dropped.length; } if (!n && !stores.some((h) => h.timer || h.busy)) break; await S.wait(40); }
  const [a, b, c] = stores.map((h) => h.fs.all().join('\n'));
  const fourth = await S.store({});
  const d = fourth.fs.all().join('\n');
  const now = new Set(stores[0].fs.all().map((s) => s.slice(s.indexOf(' ') + 1)));
  const db = await versions.kept.open();
  const old = new Set((await new Promise((res) => { const q = db.transaction('data').objectStore('data').getAll(); q.onsuccess = () => res(q.result); })).map((x) => new TextDecoder().decode(x)));
  const lost = written.filter((t) => !now.has(t) && !used.has(t) && !old.has(t));
  for (const h of [...stores, fourth]) h.close();
  versions.kept.close();
  return JSON.stringify({ alike: a === b && b === c && c === d, files: now.size, written: written.length, lost: lost.length, unlike: [['b', b], ['c', c], ['kept', d]].filter(([, x]) => x !== a).map(([n, x]) => `${n}: ${x.split('\n').filter((s) => !a.split('\n').includes(s)).join(' ; ')} <> ${a.split('\n').filter((s) => !x.split('\n').includes(s)).join(' ; ')}`).join(' // '), gone: lost.slice(0, 4) });
})"""


async def bare():
    """A page of the server's with nothing on it but the store."""
    page = await cdp.open_page(f'{D.BASE}/pylab/css/pylab-dock.css', own=True)
    await until(page, "document.readyState === 'complete'", 20)
    check('the store loads', await page.ev(FAKE), 1)
    return page


async def sec_merge():
    page = await bare()
    try:
        for seed in range(1, 31):
            got = await page.ev(f'{MERGE}(120, {seed * 7919})', timeout=60)
            r = json.loads(got) if got and got.startswith('{') else {'alike': got}
            check(f'merge {seed}: three stores and a fourth end with the same files', (r['alike'], r.get('unlike')), (True, ''))
            check(f'merge {seed}: of {r.get("written")} texts none is gone but what a program had seen', (r.get('lost'), r.get('gone')), (0, []))
        check('merge: no error', page.errors, [])
    finally:
        await page.close()


async def sec_layout():
    page = await bare()
    try:
        # as Emscripten's own IDBFS has it
        got = await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const db = await new Promise((res, rej) => { const q = indexedDB.open('/home/user', 21); q.onupgradeneeded = () => q.result.createObjectStore('FILE_DATA').createIndex('timestamp', 'timestamp', { unique: false }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
          const t = db.transaction('FILE_DATA', 'readwrite'), s = t.objectStore('FILE_DATA');
          s.put({ timestamp: new Date(1000), mode: 16877 }, '/home/user/sub');
          s.put({ timestamp: new Date(2000), mode: 33206, contents: new Uint8Array([97, 98]) }, '/home/user/sub/old.m');
          await new Promise((res) => { t.oncomplete = res; });
          db.close();
          const h = await S.store({});
          const read = h.fs.all().join(';'), at = h.fs.lstat('/home/user/sub/old.m').mtime.getTime();
          h.fs.writeFile('/home/user/new.m', 'xyz');
          await h.sync();
          const d2 = await h.kept.open();
          const e = await new Promise((res) => { const q = d2.transaction('FILE_DATA').objectStore('FILE_DATA').get('/home/user/new.m'); q.onsuccess = () => res(q.result); });
          const form = [d2.version, Object.keys(e).sort().join(), e.timestamp instanceof Date, h.fs.isFile(e.mode), e.contents instanceof Uint8Array, new TextDecoder().decode(e.contents)];
          // the browser closes it
          d2.close();
          h.fs.writeFile('/home/user/after.m', '1');
          await h.sync();
          const again = await S.store({});
          const out = JSON.stringify([read, at, form, again.fs.all().join(';')]);
          h.close(); again.close();
          return out;
        })()""")
        got = json.loads(got)
        check('layout: what IDBFS has kept is read, with its time', got[:2], ['/home/user/sub dir;/home/user/sub/old.m ab', 2000])
        check('layout: what is kept has its form', got[2], [21, 'contents,mode,timestamp', True, True, True, 'xyz'])
        check('layout: a database that the browser has closed is opened again', got[3], '/home/user/after.m 1;/home/user/new.m xyz;/home/user/sub dir;/home/user/sub/old.m ab')

        # no room for a file: the versions go, half of them at a time, and then it is told
        got = await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const versions = new S.Versions({ name: 'test-versions' }), told = [];
          const h = await S.store({ versions, onState: (s) => told.push(s) });
          for (let i = 0; i < 6; i++) { h.fs.writeFile('/home/user/a.m', `text ${i}`); await S.wait(6); await h.sync(); }
          const before = (await versions.of('/home/user/a.m')).length;
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'FILE_DATA') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, v, k); };
          told.length = 0;
          h.fs.writeFile('/home/user/a.m', 'the last');
          const rest = [];
          for (let i = 0; i < 6; i++) { try { await h.sync(); } catch (e) { /* told */ } rest.push((await versions.of('/home/user/a.m')).length); }
          const full = told.slice();
          IDBObjectStore.prototype.put = put;
          await h.sync();
          const after = await S.store({});
          const out = JSON.stringify([before, rest, full, told[told.length - 1], after.fs.all().join(';')]);
          h.close(); after.close();
          return out;
        })()""")
        got = json.loads(got)
        check('layout: no room: the older half of the versions goes at each try', (got[0], got[1]), (5, [2, 1, 0, 0, 0, 0]))
        check('layout: ... and only then it is said that the files are not kept', (got[2][0], len(got[2]) >= 1), ('failed', True))
        check('layout: ... and that they are again, with the last text', (got[3], got[4]), ('kept', '/home/user/a.m the last'))
        check('layout: no error', page.errors, [])
    finally:
        await page.close()


async def sec_passed():
    """What the person's own hand puts another text over, or deletes, before it is kept: given to the versions (fresh, passed)."""
    page = await bare()
    try:
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const versions = new S.Versions({ name: 'test-versions' }), h = await S.store({ versions }), out = {};
          const [A, B, C, D] = ['a.m', 'b.m', 'c.mat', 'd.m'].map((n) => `/home/user/${n}`);
          const text = (v) => versions.read(v.id).then((d) => new TextDecoder().decode(d));
          const texts = async (p) => Promise.all((await versions.of(p)).map(text));
          const hand = (p, act, why) => { const was = h.fresh(p, why); act(); h.passed(was); };
          // (each at a time of its own)
          const put = async (p, t) => { await S.wait(6); hand(p, () => h.fs.writeFile(p, t)); };
          const sync = async () => { await S.wait(6); await h.sync(); };
          await put(A, 'one'); await sync();
          await put(A, 'two'); await put(A, 'three'); await sync();
          out.before = await texts(A);
          // the sync has it in its hands when the next takes its place
          await put(A, 'four'); await S.wait(6);
          const own = h._entry, taken = new Promise((res) => { h._entry = function (p, l) { const e = own.call(this, p, l); if (p === A) { delete h._entry; res(); } return e; }; });
          const all = h.sync();
          await taken;
          hand(A, () => h.fs.writeFile(A, 'five'));
          await all; await sync();
          out.under = await texts(A);
          // it fails, and is done again
          const real = IDBObjectStore.prototype.put;
          await put(A, 'six'); await put(A, 'seven');
          IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'FILE_DATA') throw new DOMException('not now', 'UnknownError'); return real.call(this, v, k); };
          out.fails = await h.sync().then(() => false, () => true);
          IDBObjectStore.prototype.put = real;
          await put(A, 'eight'); await sync();
          out.failed = await texts(A);
          await put(A, 'nine'); await S.wait(6); hand(A, () => h.fs.unlink(A), 'deleted'); await sync();
          out.gone = await Promise.all((await versions.deleted()).map(text));
          await put(B, 'x'); await put(B, 'x'); await put(C, 'raw'); await put(C, 'other');
          out.none = [(await versions.of(B)).length, (await versions.of(C)).length, h.fresh('/tmp/a.m').length, h.fresh('/home/user2/a.m').length, h.fresh('/home/user').map((x) => x.path.slice(11)).join()];
          // one with a date of long ago, as a backup puts it back
          await put(D, 'first'); await sync();
          await put(D, 'dated'); h.fs.utime(D, 1e12, 1e12); await put(D, 'last'); await sync();
          out.dated = await texts(D);
          h.close(); versions.kept.close();
          return JSON.stringify(out);
        })()"""))
        check('passed: two saved before the first is kept: both are versions, the latest first', got['before'], ['two', 'one'])
        check('passed: one replaced while it is being kept: a version, once', got['under'], ['four', 'three', 'two', 'one'])
        check('passed: ... and when the storage fails and is asked again', (got['fails'], got['failed']), (True, ['seven', 'six', 'five', 'four', 'three', 'two', 'one']))
        check('passed: saved and deleted: the last text is the one to restore', got['gone'], ['nine'])
        check('passed: not the same text once more, no results, nothing outside the home folder', got['none'], [0, 0, 0, 0, 'b.m'])
        check('passed: one with a date of long ago: neither it nor the one before is too old to be kept', got['dated'], ['dated', 'first'])
        check('passed: no error', page.errors, [])
    finally:
        await page.close()


# ---- several tabs ---------------------------------------------------------------------------------------------------------

async def sec_tabs():
    a = await fresh()
    b = await fresh(beside=a)
    try:
        await write(a, f'{HOME}/from_a.m', 'x = 1;\n')
        await write(b, f'{HOME}/from_b.m', 'y = 2;\n')
        check('tabs: a file made in one tab is in the other', await until(b, f"F.names('{HOME}').then((s) => s.includes('from_a.m'))", 10), True)
        check('tabs: ... and the other way round', await until(a, f"F.names('{HOME}').then((s) => s.includes('from_b.m') && s.includes('from_a.m'))", 10), True)
        check('tabs: ... and shown in the Current Folder', await until(b, "!!F.folder('from_a.m')", 10), True)
        await b.ev(f"PL.app.openFile('{HOME}/from_a.m').then(() => 1)")
        await write(a, f'{HOME}/from_a.m', 'x = 10;\n')
        check('tabs: a file open in one tab and saved in the other shows its new text', await until(b, f"PL.app.docText('{HOME}/from_a.m') === 'x = 10;\\n'", 10), True)
        out = await command(b, 'from_a; disp(x)')
        check('tabs: ... and runs with it', out.strip().endswith('10'), True)
        # not saved in b, saved in a
        await b.ev(f"(() => {{ const d = PL.app.docs.find((x) => x.key === '{HOME}/from_a.m'); d.editor.replaceRange(0, 0, '% mine\\n'); return 1; }})()")
        await write(a, f'{HOME}/from_a.m', 'x = 20;\n')
        check('tabs: what is not saved in the Editor stays, and it is said', await until(b, "F.said().includes('from_a.m was saved in another tab')", 10), True)
        check('tabs: ... the text there', await b.ev(f"PL.app.docText('{HOME}/from_a.m')"), '% mine\nx = 10;\n')
        await b.ev("[...PL.app.cmd.out.querySelectorAll('a')].pop().click()")
        check('tabs: ... compared by the link in what is said', await until(b, "PL.app.current.kind === 'compare' && F.rows().length > 0 && F.rows().join(' / ')", 10), '+||% mine / ≠|x = 20;|x = 10;')
        await b.ev("PL.app.closeDoc(PL.app.current)")
        # deleted in a, open in b with changes not saved, and one without
        await b.ev(f"PL.app.openFile('{HOME}/from_b.m').then(() => 1)")
        await a.ev(f"F.remove('{HOME}/from_b.m').then(() => F.remove('{HOME}/from_a.m'))")
        check('tabs: a file deleted in the other tab is closed here', await until(b, "!PL.app.docs.some((d) => d.key.endsWith('from_b.m'))", 10), True)
        check('tabs: ... but not when it has changes: they are not saved', await b.ev("(() => { const d = PL.app.docs.find((x) => x.key.endsWith('from_a.m')); return d ? [d.dirty, d.editor.value] : null; })()"), [True, '% mine\nx = 10;\n'])
        await b.ev("PL.app.save(PL.app.docs.find((x) => x.key.endsWith('from_a.m'))).then(() => 1)")
        check('tabs: ... and saved it is there again, in both', await until(a, f"F.read('{HOME}/from_a.m')", 10) and await until(a, f"F.read('{HOME}/from_a.m').then((t) => t.startsWith('% mine'))", 10), True)
        # a folder with files, renamed
        await write(a, f'{HOME}/sub/one.m', '1;\n')
        await write(a, f'{HOME}/sub/two.m', '2;\n')
        await until(b, f"F.names('{HOME}/sub').then((s) => s === 'one.m two.m')", 10)
        await b.ev(f"PL.engine.fs('rename', {{ from: '{HOME}/sub', to: '{HOME}/part' }}).then(() => 1)")
        check('tabs: a folder renamed in one tab is renamed in the other', await until(a, f"F.names('{HOME}').then((s) => s.includes('part') && !s.includes('sub'))", 10), True)
        check('tabs: ... with its files', await until(a, f"F.names('{HOME}/part').then((s) => s === 'one.m two.m')", 10), True)
        check('tabs: ... which are not among the deleted ones', await a.ev("PL.engine.versions('deleted').then((l) => l.filter((v) => v.path.includes('/sub/')).length)"), 0)
        # a program that writes while the other tab saves
        await b.ev("PL.app.runCommand(\"for k = 1:40, fid = fopen(sprintf('w%02d.txt', k), 'w'); fprintf(fid, '%d', k); fclose(fid); pause(0.02); end\").then(() => 1); 1")
        for k in range(5):
            await write(a, f'{HOME}/s{k}.m', f'{k};\n')
            await asyncio.sleep(0.15)
        await idle(b)
        check('tabs: a program writing in one tab and files saved in the other: all of them are in both',
              await until(a, f"F.names('{HOME}').then((s) => (s.match(/w\\d\\d\\.txt/g) || []).length === 40 && (s.match(/s\\d\\.m/g) || []).length === 5)", 15)
              and await until(b, f"F.names('{HOME}').then((s) => (s.match(/w\\d\\d\\.txt/g) || []).length === 40 && (s.match(/s\\d\\.m/g) || []).length === 5)", 15), True)
        # and what is kept is what both see
        await a.ev('window.__before = 1')
        c = await fresh(beside=a)
        check('tabs: a third tab has them all', (await c.ev(f"F.names('{HOME}')")).split(), (await a.ev(f"F.names('{HOME}')")).split())
        for p, n in ((a, 'first'), (b, 'second'), (c, 'third')):
            check(f'tabs: no error in the {n} tab', (p.errors, p.boxes), ([], []))
        await c.close()
    finally:
        await b.close()
        await a.close()


# ---- versions and comparisons ------------------------------------------------------------------------------------------------

V1 = "x = linspace(0, 1, 20);\ny = x.^2;\n% a comment\nplot(x, y)\ntitle('Squares')\nfor k = 1:3\n  disp(k)\nend\n" + ''.join(f'a{i} = {i};\n' for i in range(30)) + "disp('done')\n"
V2 = V1.replace('x.^2', 'x.^3').replace("'Squares'", "'Cubes'").replace('a20 = 20;\n', '').replace("disp('done')", "disp('all done')\nz = 3;")
V3 = V2.replace('1:3', '1:30').replace('a5 = 5;\n', 'a5 = 5;\nb5 = [1 2 3];\n')


async def sec_versions():
    page = await fresh()
    f = f'{HOME}/demo.m'
    try:
        await page.ev(f"PL.app.openVersions('{f}').then(() => 1)")
        check('versions: a file without any says so', (await page.ev('F.cmp().table.textContent')).startswith('There is no earlier version of demo.m yet.'), True)
        await page.ev('PL.app.closeDoc(PL.app.current)')
        await page.ev(f"F.write('{f}', {json.dumps(V1)}).then(() => PL.app.openFile('{f}')).then(() => 1)")
        await asyncio.sleep(0.6)
        for k, t in enumerate((V2, V3), 1):
            await page.ev(f"(() => {{ const e = PL.app.docs.find((d) => d.key === '{f}').editor; e.replaceRange(0, e.value.length, {json.dumps(t)}); return PL.app.save(PL.app.docs.find((d) => d.key === '{f}')); }})()")
            check(f'versions: saved with another text: {k} kept', await page.ev(f"F.of('{f}', {k})"), k)
            await asyncio.sleep(1.1)
        # (saved again without a change: none)
        await page.ev(f"PL.app.save(PL.app.docs.find((d) => d.key === '{f}'))")
        await asyncio.sleep(0.8)
        check('versions: saved again as it is: no more', await page.ev(f"F.of('{f}', 0)"), 2)
        # from the Editor's strip
        await page.ev("[...document.querySelectorAll('.pl-strip button')].find((b) => b.textContent.startsWith('Compare')).click()")
        check('versions: the Compare menu', await page.ev('F.menu()'), ['Earlier versions…', 'With the saved file', 'With another file…'])
        await page.ev("F.pick('Earlier versions')")
        await until(page, "PL.app.current.kind === 'versions' && document.querySelectorAll('.pl-version').length === 2 && F.rows().length > 3", 10)
        check('versions: the latest is chosen, beside the file now', await page.ev("[...document.querySelectorAll('.pl-version')].map((r) => r.getAttribute('aria-selected'))"), ['true', 'false'])
        rows = [r for r in await page.ev('F.rows()') if not r.startswith('=')]
        check('versions: what differs, line by line', [r for r in rows if 'lines alike' not in r], ['≠|for k = 1:3|for k = 1:30', '+||b5 = [1 2 3];'])
        check('versions: ... the words in them', await page.ev('F.marks()'), ['3', '30'])
        check('versions: ... how many', await page.ev('F.cmp().said.textContent'), '2 differences')
        check('versions: what each change did', await until(page, "[...document.querySelectorAll('.pl-version .n')].every((n) => n.textContent) && [...document.querySelectorAll('.pl-version .n')].map((n) => n.textContent)", 10), ['next change +2 −1', 'next change +4 −4'])
        check('versions: lines alike are folded', any('lines alike' in r for r in rows), True)
        n0 = await page.ev('F.rows().length')
        await page.ev("F.cmp().table.querySelector('.is-fold button').click()")
        check('versions: ... and unfolded by a press', await page.ev('F.rows().length') > n0, True)
        # by the keys
        await page.ev('PL.app.current.shown.takeKeys()')
        await vkey(page, 'ArrowDown', vk=40)
        await until(page, "document.querySelectorAll('.pl-version')[1].getAttribute('aria-selected') === 'true' && F.cmp().said.textContent.startsWith('5')", 5)
        check('versions: Down chooses the one before', [r for r in await page.ev('F.rows()') if r[0] in '≠+−'],
              ['≠|y = x.^2;|y = x.^3;', "≠|title('Squares')|title('Cubes')", '≠|for k = 1:3|for k = 1:30', '+||b5 = [1 2 3];', '−|a20 = 20;|', "≠|disp('done')|disp('all done')", '+||z = 3;'])
        await vkey(page, 'F8', vk=119)
        check('versions: F8 goes to the next difference', await page.ev("[F.cmp().said.textContent, F.cmp().table.querySelector('tr.is-at').cells[1].textContent]"), ['2 of 5', "title('Squares')"])
        await vkey(page, 'F8', vk=119, modifiers=8)
        await vkey(page, 'F8', vk=119, modifiers=8)
        check('versions: Shift+F8 back, and round to the last', await page.ev('F.cmp().said.textContent'), '5 of 5')
        # against the text that came after it
        await page.ev("(() => { const s = F.cmp().what.querySelector('select'); s.value = 'next'; s.dispatchEvent(new Event('change')); return 1; })()")
        check('versions: against the text that came after it', await until(page, "F.cmp().said.textContent === '4 differences' && F.rows().filter((r) => '≠+−'.includes(r[0])).length", 5), 5)
        await page.ev("(() => { const s = F.cmp().what.querySelector('select'); s.value = 'now'; s.dispatchEvent(new Event('change')); return 1; })()")
        await until(page, "F.cmp().said.textContent.startsWith('5')", 5)
        # a copy
        check('versions: Open a Copy', await page.ev("F.act('Open a Copy')"), True)
        await until(page, "PL.app.current.kind === 'file' && PL.app.current.key.includes('demo_2')", 5)
        check('versions: ... has its text, under a name a program can have', (await page.ev('PL.app.current.editor.value') == V1, await page.ev("/^\\/home\\/user\\/demo_\\d{8}_\\d{4}\\.m$/.test(PL.app.current.key)")), (True, True))
        # put back
        await page.ev(f"PL.app.openVersions('{f}').then(() => 1)")
        check('versions: Restore', await page.ev("F.act('Restore')"), True)
        await until(page, f"F.read('{f}').then((t) => t === {json.dumps(V1)})", 5)
        check('versions: ... the file and the Editor have the old text', (await read(page, f) == V1, await page.ev(f"PL.app.docText('{f}')") == V1, await page.ev(f"PL.app.docs.find((d) => d.key === '{f}').dirty")), (True, True, False))
        check('versions: ... and the one it had is kept', await page.ev(f"F.of('{f}', 3)"), 3)
        check('versions: ... shown in the list', await until(page, "document.querySelectorAll('.pl-version').length === 3", 5), True)
        await page.ev(f"PL.app.showDoc(PL.app.docs.find((d) => d.key === '{f}'))")
        await asyncio.sleep(0.1)
        await page.ev("PL.app.current.editor.ta.focus()")
        await D.history(page)
        check('versions: ... Undo in the Editor takes it back', await page.ev(f"PL.app.docText('{f}')") == V3, True)
        # back at the versions: beside what the Editor has now, which is not saved
        await page.ev(f"PL.app.showDoc(PL.app.docs.find((d) => d.key === 'versions:{f}'))")
        check('versions: shown again, beside what the Editor has now and has not saved', await until(page, "F.cmp().what.querySelector('select').selectedOptions[0].textContent === 'the Editor’s text, not saved' && F.cmp().table.tHead.rows[0].cells[4].textContent", 5), 'In the Editor, not saved')
        await page.ev("document.querySelectorAll('.pl-version')[2].click()")
        await until(page, "document.querySelectorAll('.pl-version')[2].getAttribute('aria-selected') === 'true' && F.cmp().said.textContent.startsWith('5')", 5)
        # typed in the Editor beside it: it follows
        await page.ev("PL.app.docs.find((d) => d.kind === 'file' && d.title === 'demo.m').editor.replaceRange(0, 0, '% unsaved\\n')")
        check('versions: it follows what is typed in the Editor', await until(page, "F.cmp().said.textContent.startsWith('6') && F.rows()[0]", 5), '+||% unsaved')
        await page.ev("F.act('Restore')")
        check('versions: over changes that are not saved it asks', await until(page, "F.dialog().includes('not saved')", 5), True)
        await page.ev("F.press('Cancel')")
        check('versions: ... and Cancel leaves them', (await page.ev(f"PL.app.docText('{f}')")).startswith('% unsaved\n'), True)
        # renamed, its versions go with it; a program's writing makes versions too
        await page.ev(f"PL.engine.fs('rename', {{ from: '{f}', to: '{HOME}/moved.m' }}).then(() => PL.app.fileRenamed('{f}', '{HOME}/moved.m')).then(() => 1)")
        check('versions: a file renamed takes its versions along', await page.ev(f"F.of('{HOME}/moved.m', 3)"), 3)
        check('versions: ... and the tab that shows them', await page.ev("PL.app.docs.filter((d) => d.kind === 'versions').map((d) => [d.title, d.key])"), [['moved.m: versions', f'versions:{HOME}/moved.m']])
        await command(page, "fid = fopen('log.txt','w'); fprintf(fid,'one'); fclose(fid);")
        await until(page, f"F.kept('{HOME}/log.txt').then((t) => t === 'one')", 20)
        await command(page, "fid = fopen('log.txt','w'); fprintf(fid,'another'); fclose(fid);")
        check('versions: of a text that a program writes over', await page.ev(f"F.of('{HOME}/log.txt', 1)"), 1)
        # a narrow window: the old line over the new one
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 400, 'height': 800, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
        await page.ev(f"PL.app.openVersions('{HOME}/moved.m').then(() => 1)")
        await until(page, "document.querySelectorAll('.pl-version').length > 2", 10)
        await page.ev("document.querySelectorAll('.pl-version')[2].click(); 1")
        await until(page, "!!F.cmp() && !!F.cmp().table && !!F.cmp().table.querySelector('tr.is-mod')", 10)
        got = await page.ev("""(() => { const r = F.cmp().table.querySelector('tr.is-mod'), b = (c) => r.cells[c].getBoundingClientRect(), v = F.cmp().body.getBoundingClientRect();
          return { over: b(4).top >= b(1).bottom - 1, left: Math.abs(b(1).left - b(4).left) < 1, fits: F.cmp().body.scrollWidth <= F.cmp().body.clientWidth + 1, page: document.documentElement.scrollWidth <= 400, wide: b(1).width > 200 }; })()""")
        check('versions: in a narrow window the old line stands over the new one', got, {'over': True, 'left': True, 'fits': True, 'page': True, 'wide': True})
        await D.leave(page, 'versions')
    except BaseException:
        await page.close()
        raise


async def sec_compare():
    page = await fresh()
    try:
        await write(page, f'{HOME}/one.m', 'a = 1;\nb = 2;\n')
        await write(page, f'{HOME}/two.m', 'a = 1;\nb = 3;\nc = 4;\n')
        await page.ev(f"PL.app.openFile('{HOME}/one.m').then(() => 1)")
        await page.ev("PL.app.current.editor.replaceRange(0, 6, 'a = 100;')")
        await page.ev("[...document.querySelectorAll('.pl-strip button')].find((b) => b.textContent.startsWith('Compare')).click()")
        await page.ev("F.pick('With the saved file')")
        check('compare: the saved file and the Editor’s text', await until(page, "PL.app.current.kind === 'compare' && F.rows().length && F.rows()", 5), ['≠|a = 1;|a = 100;', '=|b = 2;|b = 2;'])
        check('compare: Take the Saved Text', await page.ev("F.act('Take the Saved Text')"), True)
        check('compare: ... the Editor has it, and the view says that all is saved', (await until(page, "F.cmp().said.textContent === 'Everything is saved'", 5), await page.ev(f"PL.app.docText('{HOME}/one.m')")), (True, 'a = 1;\nb = 2;\n'))
        # two files of the folder
        await page.ev('PL.app.folder.refresh()')
        await until(page, "!!F.folder('two.m')", 5)
        await page.ev("PL.app.folder.select(PL.app.folder.items.find((i) => i.name === 'one.m')); PL.app.folder.select(PL.app.folder.items.find((i) => i.name === 'two.m'), 'toggle'); PL.app.folder.itemMenu(PL.app.folder.items.find((i) => i.name === 'two.m'), 100, 400); 1")
        check('compare: two chosen in the Current Folder', await page.ev("F.pick('Compare the two')"), True)
        check('compare: ... side by side', await until(page, "PL.app.current.title === 'one.m and two.m' && F.rows()", 5), ['=|a = 1;|a = 1;', '≠|b = 2;|b = 3;', '+||c = 4;'])
        # one of them changed by a program while they are shown
        await command(page, "fid = fopen('two.m', 'a'); fprintf(fid, 'd = 5;\\n'); fclose(fid);")
        check('compare: they follow the files', await until(page, "F.rows().length === 4 && F.rows()[3]", 5), '+||d = 5;')
        await write(page, f'{HOME}/two.m', 'a = 1;\nb = 3;\nc = 4;\n')
        check('compare: ... and back', await until(page, "F.rows().length === 3", 5), True)
        heads = await page.ev("[...F.cmp().table.tHead.rows[0].cells].map((c) => c.textContent)")
        check('compare: ... under their names', heads, ['Line', 'one.m', 'What differs', 'Line', 'two.m'])
        check('compare: the sign says it too', await page.ev("[...F.cmp().table.querySelectorAll('td.s span')].map((s) => s.getAttribute('aria-label'))"), ['changed', 'put in'])
        # from a program
        await command(page, "visdiff('two.m', 'one.m')")
        check('compare: visdiff in the Command Window', await until(page, "PL.app.current.title === 'two.m and one.m' && F.rows()[2]", 5), '−|c = 4;|')
        out = await command(page, "visdiff('two.m', 'none.m')")
        check('compare: ... of a file that is not there', 'none.m' in out and 'rror' in out, True)
        await write(page, f'{HOME}/bin.dat', 'a\0b')
        await page.ev(f"PL.app.compareFiles('{HOME}/one.m', '{HOME}/bin.dat').then(() => 1)")
        check('compare: a file that is no text is not', await until(page, "F.toast().includes('not a text file')", 5), True)
        await D.leave(page, 'compare')
    except BaseException:
        await page.close()
        raise


# ---- deleted, backed up, restored ------------------------------------------------------------------------------------------------

async def sec_deleted():
    page = await fresh()
    try:
        await page.ev('PL.app.deletedFiles(); 1')
        check('deleted: none yet', await until(page, "F.dialog().includes('No file has been deleted')", 5), True)
        await page.ev("F.press('Close')")
        for n in ('a.m', 'b.txt', 'sub/c.m', 'sub/deep/d.m'):
            await write(page, f'{HOME}/{n}', f'text of {n}\n')
        await page.ev(f"PL.engine.fs('write', {{ path: '{HOME}/pic.bin', data: new Uint8Array([0, 1, 2, 255]).buffer, binary: true }}).then(() => 1)")
        await until(page, f"F.kept('{HOME}/pic.bin').then((t) => t !== null)", 20)
        await page.ev('PL.app.folder.refresh()')
        await until(page, "!!F.folder('sub')", 5)
        await page.ev("PL.app.folder.removeAll(PL.app.folder.items.filter((i) => i.name === 'a.m')); 1")
        check('deleted: the question says that it can be restored', await until(page, "F.dialog().includes('It can be restored for 30 days')", 5), True)
        await page.ev("F.press('Delete')")
        check('deleted: it is among the deleted files', await page.ev('F.gone(1)'), 1)
        await page.ev("PL.app.folder.refresh().then(() => { PL.app.folder.removeAll(PL.app.folder.items.filter((i) => ['b.txt', 'sub', 'pic.bin'].includes(i.name))); return 1; })")
        await until(page, "F.dialog().includes('Delete these 3')", 5)
        await page.ev("F.press('Delete')")
        check('deleted: a folder’s files too', await page.ev('F.gone(5)'), 5)
        await page.ev('PL.app.folder.folderMenu(100, 300)')
        check('deleted: Deleted files… in the folder’s menu', await page.ev("F.pick('Deleted files')"), True)
        await until(page, "document.querySelectorAll('.pl-deleted tbody tr').length === 5", 5)
        check('deleted: the list', sorted(await page.ev("[...document.querySelectorAll('.pl-deleted tbody tr')].map((r) => r.cells[0].firstChild.textContent + ' ' + r.cells[0].querySelector('small').textContent)")),
              sorted(['a.m ', 'b.txt ', 'c.m ~/sub', 'd.m ~/sub/deep', 'pic.bin ']))
        await page.ev("[...document.querySelectorAll('.pl-deleted button')].find((b) => b.getAttribute('aria-label') === 'Restore d.m').click()")
        check('deleted: one restored where it was, its folders with it', await until(page, f"F.read('{HOME}/sub/deep/d.m').then((t) => t === 'text of sub/deep/d.m\\n')", 5), True)
        check('deleted: Restore All Listed', await page.ev("F.press('Restore All Listed')"), True)
        await until(page, f"F.names('{HOME}').then((s) => s.includes('pic.bin') && s.includes('a.m'))", 5)
        check('deleted: ... all of them, bytes and all', await page.ev(f"PL.engine.fs('read', {{ path: '{HOME}/pic.bin', binary: true }}).then((d) => [...new Uint8Array(d)])"), [0, 1, 2, 255])
        await asyncio.sleep(0.6)
        check('deleted: what is there again is listed no more', await page.ev("PL.engine.versions('deleted').then((l) => l.length)"), 0)
        # one that a program deletes; forgotten
        await command(page, "delete('b.txt')")
        check('deleted: by a program', await page.ev('F.gone(1)'), 1)
        await page.ev('PL.app.deletedFiles(); 1')
        await until(page, "document.querySelectorAll('.pl-deleted tbody tr').length === 1", 5)
        await page.ev("F.press('Forget Them All…')")
        await until(page, "F.dialog().includes('can then no longer be restored')", 5)
        await page.ev("F.press('Forget Them')")
        check('deleted: forgotten', await until(page, "PL.engine.versions('deleted').then((l) => l.length === 0)", 5), True)
        await D.leave(page, 'deleted')
    except BaseException:
        await page.close()
        raise


async def sec_backup():
    page = await fresh()
    down = tempfile.mkdtemp()
    try:
        await page.downloads(down)
        await write(page, f'{HOME}/keep.m', 'as it was;\n')
        await write(page, f'{HOME}/proj/part.m', 'part;\n')
        await page.ev(f"PL.engine.fs('mkdir', {{ path: '{HOME}/proj/empty' }}).then(() => 1)")
        await page.ev("PL.app.showStrip('home'); [...document.querySelectorAll('.pl-strip button')].find((b) => b.textContent === 'Files and Storage').click(); 1")
        check('backup: Files and Storage', await until(page, "F.dialog().includes('in this browser, on this device, and nowhere else')", 10), True)
        n = await page.ev("PL.engine.versions('usage').then((u) => [u.files, u.folders])")
        check('backup: how many files', (await page.ev('F.dialog()')).startswith(f'Your files{n[0]} files in {n[1]} folders'), True)
        check('backup: that Safari clears them after seven days is told in Safari alone', 'Safari deletes them' in await page.ev('F.dialog()'), await page.ev("'GestureEvent' in window"))
        check('backup: the room there is', await page.ev("/pages take [\\d.]+ [KMG]?B of the [\\d.]+ GB/.test(F.dialog())"), True)
        check('backup: Back Up All Files', await page.ev("F.press('Back Up All Files')"), True)
        name = None
        for _ in range(100):
            name = next((x for x in os.listdir(down) if x.endswith('.zip') and zipfile.is_zipfile(os.path.join(down, x))), None)      # (Firefox has the name there first)
            if name:
                break
            await asyncio.sleep(0.1)
        check('backup: a ZIP file named by its day', bool(name) and name.startswith('PyLAB files 20') and len(name) == len('PyLAB files 2026-12-25.zip'), True)
        with open(os.path.join(down, name), 'rb') as f:
            data = f.read()
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = z.namelist()
            check('backup: all of it is in it, no file of the page’s own', ('user/keep.m' in names, 'user/proj/part.m' in names, 'user/proj/empty/' in names, any('/.' in x for x in names), len([x for x in names if x.startswith('user/examples/')]) > 5), (True, True, True, False, True))
        await page.ev("F.press('Close')")

        async def restore(bytes_, press=None):
            """The backup given to the page as the file box gives it."""
            await page.ev(f"window.__done = 0; PL.keeping.restore(PL.app, new File([PL.util.bytesOf({json.dumps(base64.b64encode(bytes_).decode())})], 'copy.zip')).then(() => {{ window.__done = 1; }}); 1")
            said = ''
            if press:
                said = await until(page, "F.dialog().includes('with other contents') && F.dialog()", 10)
                await page.ev(f'F.press({json.dumps(press)})')
            await until(page, 'window.__done === 1', 10)
            return said

        await restore(data)
        check('backup: put back over the same files: nothing to do', await page.ev('F.toast()'), 'Every file was as in the backup already.')
        await write(page, f'{HOME}/keep.m', 'changed since;\n')
        await page.ev(f"PL.app.openFile('{HOME}/keep.m').then(() => F.remove('{HOME}/proj')).then(() => 1)")
        said = await restore(data, 'Keep Mine')
        check('backup: it asks about the files that are there with other contents', 'keep.m' in (said or '') and 'part.m' not in (said or ''), True)
        check('backup: Keep Mine: those stay, the others come', (await read(page, f'{HOME}/keep.m'), await read(page, f'{HOME}/proj/part.m')), ('changed since;\n', 'part;\n'))
        await restore(data, 'Keep Both')
        check('backup: Keep Both', (await read(page, f'{HOME}/keep.m'), await read(page, f'{HOME}/keep_backup.m')), ('changed since;\n', 'as it was;\n'))
        await restore(data, 'Replace Mine')
        check('backup: Replace Mine, in the Editor too', (await read(page, f'{HOME}/keep.m'), await page.ev(f"PL.app.docText('{HOME}/keep.m')")), ('as it was;\n', 'as it was;\n'))
        check('backup: ... and the one replaced is among its versions', await page.ev(f"F.of('{HOME}/keep.m', 1).then((n) => n >= 1)"), True)
        # saved, and replaced or deleted before the browser's storage has answered: among the versions, the deleted files, all the same
        await page.ev(STANDING)
        await page.ev("hold('/home/user', 'FILE_DATA')")
        await write(page, f'{HOME}/keep.m', 'saved just now;\n')
        await restore(data, 'Replace Mine')
        await write(page, f'{HOME}/brief.m', 'saved and deleted;\n')
        await page.ev(f"F.remove('{HOME}/brief.m')")
        await page.ev('letGo()')
        check('backup: one saved while the storage does not answer, and replaced: its text is among the versions, once', await until(page, f"F.texts('{HOME}/keep.m').then((l) => l[0] === 'saved just now;\\n' && l.filter((x) => x === l[0]).length)", 20), 1)
        check('backup: ... and one deleted: among the deleted files', await until(page, f"PL.engine.versions('deleted').then((l) => l.filter((v) => v.path === '{HOME}/brief.m').length)", 20), 1)
        # what is no backup
        await restore(b'not a zip file at all')
        check('backup: a file that is no ZIP file', 'was not restored: it is not a ZIP file that can be read' in await page.ev('F.toast()'), True)
        evil = io.BytesIO()
        with zipfile.ZipFile(evil, 'w') as z:
            z.writestr('../../tmp/out.m', 'x')
            z.writestr('/abs.m', 'y')
            z.writestr('ok/fine.m', 'z')
        await restore(evil.getvalue())
        check('backup: a path that leads out of the home folder is left out', (await page.ev("PL.engine.fs('exists', { path: '/tmp/out.m' })"), await read(page, f'{HOME}/ok/fine.m'), await read(page, f'{HOME}/abs.m')), (False, 'z', 'y'))
        # what is there outlasts the page
        await until(page, f"F.kept('{HOME}/ok/fine.m').then((t) => t === 'z')", 20)
        await D.reload(page)
        await page.ev(MORE)
        check('backup: it is there when the page is loaded again', (await read(page, f'{HOME}/keep.m'), await read(page, f'{HOME}/ok/fine.m')), ('as it was;\n', 'z'))
        await D.leave(page, 'backup')
    except BaseException:
        await page.close()
        raise


async def sec_saveas():
    page = await fresh()
    try:
        await page.ev(f"PL.engine.fs('mkdir', {{ path: '{HOME}/other' }}).then(() => F.write('{HOME}/first.m', 'x = 1;\\n')).then(() => F.write('{HOME}/other/there.m', 'old;\\n')).then(() => PL.app.openFile('{HOME}/first.m')).then(() => 1)")
        await until(page, f"F.kept('{HOME}/other/there.m').then((t) => t === 'old;\\n')", 10)
        await page.ev('PL.app.saveAs(); 1')
        await until(page, "[...document.querySelectorAll('.pl-pick-row')].length > 2", 5)
        check('saveas: the folder of the file, its name in the field', await page.ev("[document.querySelector('.pl-pick-path').textContent, document.querySelector('.pl-dbody input').value]"), [HOME, 'first.m'])
        await page.ev("[...document.querySelectorAll('.pl-pick-row')].find((r) => r.textContent === 'other').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))")
        await until(page, f"document.querySelector('.pl-pick-path').textContent === '{HOME}/other'", 5)
        await page.ev("(() => { const i = document.querySelector('.pl-dbody input'); i.value = 'second'; return F.press('Save'); })()")
        check('saveas: into another folder, .m put after a name without', await until(page, f"PL.app.current.key === '{HOME}/other/second.m'", 5), True)
        check('saveas: the text there', await read(page, f'{HOME}/other/second.m'), 'x = 1;\n')
        await page.ev('PL.app.saveAs(); 1')
        await until(page, "[...document.querySelectorAll('.pl-pick-row')].some((r) => r.textContent === 'there.m')", 5)
        await page.ev("(() => { document.querySelector('.pl-dbody input').value = 'there.m'; return F.press('Save'); })()")
        check('saveas: over a file that is there it asks once', await until(page, "F.dialog().includes('there.m is in other already') && F.dialog()", 5), 'there.m is in other already. Replace it? What is in it now is kept among its earlier versions.')
        await page.ev("F.press('Replace')")
        check('saveas: ... and replaces it', await until(page, f"F.read('{HOME}/other/there.m').then((t) => t === 'x = 1;\\n')", 5), True)
        check('saveas: no second question', await page.ev("document.querySelectorAll('.pl-dialog').length"), 0)
        check('saveas: ... whose text is kept', await page.ev(f"F.of('{HOME}/other/there.m', 1)"), 1)
        await D.leave(page, 'saveas')
    except BaseException:
        await page.close()
        raise


# ---- a browser that clears a page's files by the calendar ----------------------------------------------------------------------------

async def sec_safari():
    told = "(F.said().match(/Safari deletes the files of a page that you have not used for seven days/g) || []).length"
    save = "PL.app.openFile('%s/mine.m').then(() => { const e = PL.app.current.editor; e.focus(); e.ta.setSelectionRange(0, 0); document.execCommand('insertText', false, '1;'); return PL.app.save(); }).then(() => F.wait(200)).then(() => PL.app.current.dirty)" % HOME
    page = await fresh(init="Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.', configurable: true });")
    try:
        await write(page, f'{HOME}/mine.m', 'x = 1;\n')
        check('safari: nothing of it before a file is saved', await page.ev(told), 0)
        check('safari: at the first one it is told that the browser clears a page’s files', (await page.ev(save), await page.ev(told)), (False, 1))
        check('safari: ... once', (await page.ev(save), await page.ev(told)), (False, 1))
        await page.ev("[...PL.app.cmd.out.querySelectorAll('a')].find((a) => a.textContent === 'Files and Storage').click()")
        check('safari: ... with a link to the backup, where it is told too', await until(page, "F.dialog().includes('Safari deletes them when you have not used PyLAB for seven days') && F.dialog().includes('Back Up All Files')", 8), True)
        check('safari: ... and no promise of the browser’s', 'has promised to keep them' in await page.ev('F.dialog()'), False)
        await page.ev("F.press('Close')")
        await D.reload(page)
        await page.ev(MORE)
        check('safari: not again at the next visit', (await page.ev(save), await page.ev(told)), (False, 0))
        await page.ev("Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }); PL.util.store.set('toldSevenDays', false); 1")
        check('safari: nor in an app made of the page', (await page.ev(save), await page.ev(told)), (False, 0))
        await D.leave(page, 'safari')
    except BaseException:
        await page.close()
        raise


# ---- Python that breaks down, or does not come --------------------------------------------------------------------------------------

# (reads far outside the memory there is)
BREAKS = 'py.ctypes.string_at(int64(4294967295), int64(100000));'


# the transactions of a page begun and not ended (STANDING); how many of them nobody has called off or told to finish
# (leftOpen: such a one stands for good in a page that is left); a wait until all have ended (settled: what has been told to
# finish does so by itself, on a busy computer after a while); and the stores of a database held by somebody else (hold), as
# by a page that was left in the middle of its work, until they are let go
STANDING = r"""(() => {
  const T = IDBDatabase.prototype.transaction;
  window.STANDING = new Set(); window.BEGUN = 0;
  const told = new WeakSet();
  for (const w of ['commit', 'abort']) {
    const own = IDBTransaction.prototype[w];
    if (own) IDBTransaction.prototype[w] = function () { told.add(this); return own.call(this); };
  }
  window.leftOpen = () => [...STANDING].filter((t) => !told.has(t)).length;
  window.settled = async (ms = 20000) => {
    for (const t0 = performance.now(); STANDING.size && performance.now() - t0 < ms;) await new Promise((r) => setTimeout(r, 6));
    return STANDING.size;
  };
  IDBDatabase.prototype.transaction = function (...a) {
    const t = T.apply(this, a);
    window.BEGUN += 1; window.STANDING.add(t);
    for (const w of ['complete', 'abort']) t.addEventListener(w, () => window.STANDING.delete(t));
    return t;
  };
  window.hold = async (name, store) => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open(name); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const t = T.call(db, store, 'readwrite'), s = t.objectStore(store);
    let on = true;
    const over = new Promise((res) => { t.oncomplete = t.onabort = () => { db.close(); res(1); }; });
    await new Promise((res) => { const spin = () => { res(); if (on) s.get('nothing').onsuccess = spin; }; s.get('nothing').onsuccess = spin; });
    window.letGo = () => { on = false; return over; };
    return 1;
  };
  return 1;
})()"""


async def sec_away():
    page = await bare()
    try:
        await page.ev(STANDING)
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const told = [], out = {}, versions = new S.Versions({ name: 'test-versions' });
          const h = await S.store({ versions, onState: (s) => told.push(s) });
          h.fs.writeFile('/home/user/a.m', 'one'); await S.wait(6); await h.sync();
          // left in the middle of a sync, as soon as it has begun
          h.fs.writeFile('/home/user/a.m', 'two'); h.fs.writeFile('/home/user/b.m', 'new');
          const n = BEGUN, all = h.sync();
          let done = false;
          all.then(() => { done = true; }, () => { done = 'failed'; });
          while (BEGUN === n) await Promise.resolve();
          out.under = STANDING.size;
          S.leave();
          // whoever comes to the same files then is let in
          const t0 = performance.now();
          out.held = await Promise.race([hold('/home/user', 'FILE_DATA'), S.wait(4000).then(() => 'waits')]);
          await letGo();
          out.standing = await settled();
          // nothing is asked while it is away
          const m = BEGUN;
          h.fs.writeFile('/home/user/c.m', 'made while away'); h.soon(0); versions.of('/home/user/a.m').then((l) => { out.of = l.length; });
          await S.wait(400);
          out.asked = [BEGUN - m, done, out.of === undefined];
          S.back();
          await all; await h.sync();
          const other = await S.store({});
          out.after = other.fs.all().join(';');
          out.versions = (await versions.of('/home/user/a.m')).length;
          out.told = [...new Set(told)].join();
          await S.wait(100);
          out.end = [await settled(), out.of];
          h.close(); other.close();
          return JSON.stringify(out);
        })()""", timeout=60))
        check('away: left in the middle of a sync: it is under way', got['under'], 1)
        check('away: ... another page comes to the same files at once', got['held'], 1)
        check('away: ... nothing of it stands any more', got['standing'], 0)
        check('away: nothing is asked while the page is away, and nobody is told anything', got['asked'], [0, False, True])
        check('away: back again: what was changed before and meanwhile is kept', got['after'], '/home/user/a.m two;/home/user/b.m new;/home/user/c.m made while away')
        check('away: ... once: one earlier version', got['versions'], 1)
        check('away: ... and it was never said that the files are not kept', 'failed' in got['told'], False)
        check('away: ... and nothing stands', got['end'][0], 0)

        # left again and again at any moment: nothing is lost, and nothing done twice
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const told = [], versions = new S.Versions({ name: 'test-versions' });
          const h = await S.store({ versions, onState: (s) => told.push(s) });
          let stood = 0, open = 0;
          for (let k = 0; k < 40 && !stood; k++) {
            h.fs.writeFile('/home/user/f.m', `text ${k}`); h.fs.writeFile(`/home/user/g${k}.m`, `${k}`);
            h.soon(0);
            await S.wait(k % 9);
            for (let i = 0; i < k % 13; i++) await Promise.resolve();
            S.leave();
            open += leftOpen();
            stood += await settled();
            await S.wait(k % 4 * 4);
            S.back();
            await S.wait(k % 5);
          }
          await S.wait(100);
          while (h.busy || h.timer) await S.wait(20);
          await h.sync();
          const other = await S.store({});
          const all = other.fs.all(), old = await versions.of('/home/user/f.m'), texts = [];
          for (const v of old) texts.push(new TextDecoder().decode(await versions.read(v.id)));
          const out = JSON.stringify([[open, stood], all.length, all[0], texts.length === new Set(texts).size, told.includes('failed'), h.fs.all().join() === all.join()]);
          h.close(); other.close();
          return out;
        })()""", timeout=240))
        check('away: left forty times at any moment: all that is under way is called off or told to finish, and nothing stands', got[0], [0, 0])
        check('away: ... all files are kept, with their last texts', got[1:3] + got[5:], [41, '/home/user/f.m text 39', True])
        check('away: ... each earlier version once, and no failure told', got[3:5], [True, False])

        # a database left while it is being made; one that the browser has closed
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('test-new');
          const made = [];
          const b = new S.Base('test-new', 1, (db) => { made.push(1); db.createObjectStore('x'); if (made.length === 1) S.leave(); });
          const said = b.ask('x', 'readwrite', (t) => t.objectStore('x').put('v', 'k'));
          for (let i = 0; i < 100 && !made.length; i++) await S.wait(10);
          await S.wait(100);
          // (another page can make it meanwhile)
          const other = await Promise.race([new Promise((res) => { const q = indexedDB.open('test-new', 1); q.onupgradeneeded = () => q.result.createObjectStore('x'); q.onsuccess = () => { q.result.close(); res('made'); }; q.onerror = () => res(String(q.error)); }), S.wait(4000).then(() => 'waits')]);
          S.back();
          const key = await said;
          (await b.open()).close();
          const v = await b.ask('x', 'readonly', (t) => t.objectStore('x').get('k'));
          b.close();
          // ... and one left just before it is told that it is to be made
          await S.kill('test-soon');
          const open = IDBFactory.prototype.open;
          const left = new Promise((res) => { IDBFactory.prototype.open = function (...a) { const q = open.apply(this, a); IDBFactory.prototype.open = open; q.addEventListener('upgradeneeded', () => { S.leave(); res(); }); return q; }; });
          const c = new S.Base('test-soon', 1, (db) => db.createObjectStore('x')), soon = c.ask('x', 'readwrite', (t) => t.objectStore('x').put('v', 'k'));
          await left; await S.wait(50);
          S.back();
          const then = await soon;
          c.close();
          return JSON.stringify([other, key, v, then]);
        })()""", timeout=60))
        check('away: a database left while it was being made stands in nobody’s way, and is there afterwards', got, ['made', 'k', 'v', 'k'])

        # what a worker that is stopped had not kept yet goes to the next one
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-versions');
          const versions = new S.Versions({ name: 'test-versions' }), out = {}, at = (p) => `/home/user/${p}`;
          const h = await S.store({ versions }), put = (s, p, text) => s.fs.writeFile(at(p), text);
          h.fs.mkdirTree(at('d'));
          for (const p of ['a.m', 'gone.m', 'later.m', 'earlier.m', 'back.m', 'd/in.m', 'alone.m']) put(h, p, 'old');
          await S.wait(6); await h.sync(); await S.wait(6); await h.sync();
          out.none = h.unkept();
          // changed, made and deleted here, and not kept; one of them within the millisecond in which it was kept
          put(h, 'same.m', 'old');
          const same = h.fs.n.get(at('same.m')).t;
          await h.sync();
          put(h, 'same.m', 'new'); h.fs.utime(at('same.m'), same, same);
          await S.wait(6);
          for (const p of ['a.m', 'later.m', 'earlier.m']) put(h, p, `${p} here`);
          h.fs.mkdirTree(at('made')); put(h, 'made/new.m', 'made here');
          for (const p of ['gone.m', 'back.m', 'd/in.m']) h.fs.unlink(at(p));
          h.fs.rmdir(at('d'));
          const held = structuredClone(h.unkept());
          out.told = [held.put.map((e) => e.path.slice(11)).sort().join(' '), held.drop.map((e) => e.path.slice(11)).sort().join(' '), held.left.length];
          const some = h.unkept(12);
          out.room = [some.put.filter((e) => e.contents).reduce((n, e) => n + e.contents.length, 0) <= 12, some.left.length > 0, some.put.length + some.left.length === held.put.length];
          h.close();
          // meanwhile another tab changes some of them: one later, one with an earlier time than here, one that was deleted here
          const k = await S.store({ versions });
          await S.wait(6);
          put(k, 'later.m', 'later there'); put(k, 'earlier.m', 'earlier there'); k.fs.utime(at('earlier.m'), same + 1, same + 1); put(k, 'back.m', 'changed there');
          await k.sync();
          const g = await S.store({ versions });
          g.adopt(held);
          await g.sync(); await S.wait(6); await g.sync(); await k.sync();
          out.files = g.fs.all().map((s) => s.slice(11));
          const n = await S.store({});
          out.same = [n.fs.all().join() === g.fs.all().join(), k.fs.all().join() === g.fs.all().join(), g.unkept()];
          const texts = async (p) => (await Promise.all((await versions.of(at(p))).map(async (v) => new TextDecoder().decode(await versions.read(v.id ?? v.n))))).sort().join('|');
          out.old = [await texts('later.m'), await texts('earlier.m')];
          for (const s of [k, g, n]) s.close();
          versions.kept.close();
          return JSON.stringify(out);
        })()""", timeout=60))
        check('away: with all kept there is nothing to hand over', got['none'], None)
        check('away: what is changed, made and deleted and not kept yet is told', got['told'], ['a.m earlier.m later.m made made/new.m same.m', 'back.m d d/in.m gone.m', 0])
        check('away: ... as much of it as there is room for, and which there is none for', got['room'], [True, True, True])
        check('away: another worker’s store takes it over: the later text stands, and what was changed elsewhere stays', got['files'],
              ['a.m a.m here', 'alone.m old', 'back.m changed there', 'earlier.m earlier.m here', 'later.m later there', 'made dir', 'made/new.m made here', 'same.m new'])
        check('away: ... is kept, and in the other tabs', got['same'], [True, True, None])
        check('away: ... and the texts that did not stand are among the versions', ['later.m here' in got['old'][0].split('|'), 'earlier there' in got['old'][1].split('|')], [True, True])
        check('away: no error in the store', page.errors, [])
    finally:
        await page.close()


async def sec_left():
    page = await fresh()
    try:
        # the browser asks before the page is left while a file is on its way, and not otherwise
        asks = "(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; })()"
        await page.ev(STANDING)
        await write(page, f'{HOME}/kept.m', '1;\n')
        check('left: with the files kept, the page is left without a question', await until(page, f"F.kept('{HOME}/kept.m').then((t) => t !== null && !PL.app.writing && !{asks})", 10), True)
        await page.ev("hold('/home/user', 'FILE_DATA')")
        # (also when another tab has just told of something, and what that was is still being looked for)
        await page.ev("(() => { const c = new BroadcastChannel('pylab-files:/home/user'); c.postMessage({ changed: [] }); c.close(); return F.wait(400); })()")
        check('left: ... also while the storage does not answer, with nothing on its way', await page.ev(f'PL.app.writing || {asks}'), False)
        await write(page, f'{HOME}/large.m', '2;\n')
        check('left: a file that takes its time to be kept: the browser asks', await until(page, f"PL.app.writing && {asks}", 10), True)
        check('left: ... and nothing is said of it', 'not kept' in await page.ev('F.said()'), False)
        await page.ev('letGo()')
        check('left: ... until it is kept', await until(page, f"!PL.app.writing && !{asks}", 10), True)
        check('left: ... which it is', await page.ev(f"F.kept('{HOME}/large.m')"), '2;\n')
        # what a program has written is on its way as soon as the program has ended
        n = await page.ev("(async () => { await PL.app.runCommand(\"fid = fopen('made.txt', 'w'); fprintf(fid, 'here'); fclose(fid);\"); const t0 = performance.now(); while (await F.kept('/home/user/made.txt') !== 'here') { if (performance.now() - t0 > 5000) return -1; await F.wait(5); } return performance.now() - t0; })()")
        check(f'left: what a program has written is kept in a moment ({n:.0f} ms)', 0 <= n < 1500, True)

        # left for another page and for PyLAB again, at any moment after a change: it starts each time, with nobody waiting
        waits = 0
        for k, ms in enumerate((0, 30, 120, 400)):
            await page.ev(f"window.__waits = 0; PL.engine.on('waits', () => {{ window.__waits = 1; }}); F.write('{HOME}/round{k}.m', '{k};\\n'); PL.app.runCommand('v{k} = {k};'); F.wait({ms})")
            await page.call('Page.navigate', {'url': f'{D.BASE}/pylab.html'}, session=page.sid)
            await asyncio.sleep(0.3)
            check(f'left: left {ms} ms after a change, and here again: PyLAB starts', await cdp.wait_engine(page, 60), 'ready')
            await idle(page)
            await page.ev(MORE)
            waits += 'does not answer' in await page.ev('F.said()')
        check('left: ... and never waited for the files', waits, 0)
        check('left: ... those kept before are here', await read(page, f'{HOME}/large.m'), '2;\n')
        await D.leave(page, 'left')
    except BaseException:
        await page.close()
        raise


async def sec_back():
    page = await fresh()
    try:
        # to a second page and back to the first: from where it was left, or loaded again
        await write(page, f'{HOME}/kept.m', '1;\n')
        await page.ev("PL.app.runCommand('mine = 17;')")
        await idle(page)
        await until(page, "new Promise((res) => { const o = indexedDB.open('pylab-workspace'); o.onsuccess = () => { const q = o.result.transaction('tabs').objectStore('tabs').getAll(); q.onsuccess = () => { o.result.close(); res(q.result.some((r) => r.names.includes('mine'))); }; }; })", 10)
        await page.ev('window.__here = 1')
        await page.call('Page.navigate', {'url': f'{D.BASE}/pylab.html?second'}, session=page.sid)
        await asyncio.sleep(0.3)
        check('back: a second page of PyLAB after the first', await cdp.wait_engine(page, 60), 'ready')
        await idle(page)
        await page.ev(MORE)
        await write(page, f'{HOME}/second.m', '2;\n')
        await until(page, f"F.kept('{HOME}/second.m')", 5)
        await asyncio.sleep(0.5)
        await page.ev('setTimeout(() => history.back(), 0); 1')
        await until(page, "!location.search && window.PL && PL.engine && PL.engine.state === 'ready'", 60)
        kept = await page.ev('!!window.__here')
        await idle(page)
        if not kept:
            await page.ev(MORE)
        say = 'as it was' if kept else 'loaded again'
        check(f'back: back in the first ({say}): its workspace is here', await until(page, "PL.app.ws.rows.some((r) => r.name === 'mine')", 10), True)
        check('back: ... and what the second has made', await until(page, f"F.read('{HOME}/second.m').then((t) => t === '2;\\n')", 10), True)
        await write(page, f'{HOME}/again.m', '3;\n')
        check('back: ... and its files are kept again', await until(page, f"F.kept('{HOME}/again.m').then((t) => t === '3;\\n')", 10), True)

        # left while a file has only just been begun to be kept, which Safari cannot take back: Python goes, so that nobody
        # waits for it, and is started again, with the files as they were left; what there was no room to hold is told of
        if await page.ev("/^Apple/.test(navigator.vendor)"):
            other = await cdp.open_page(f'{D.BASE}/pylab/css/pylab-dock.css', beside=page)
            try:
                await until(other, "document.readyState === 'complete'", 20)
                await other.ev(STANDING)
                doc = "PL.app.docs.find((x) => x.title === 'kept.m')"

                async def leave_then(before, away=''):
                    """The page left while its question to the storage waits for the answer, with this done before; and nobody waits for it."""
                    await until(page, 'PL.engine.beginning.size === 0', 5)
                    await other.ev("hold('/home/user', 'FILE_DATA')")
                    await page.ev(f"""(async () => {{ const d = await PL.app.openFile('{HOME}/kept.m'); {before}
                      while (!PL.engine.beginning.size) await F.wait(1);
                      await F.write('{HOME}/after.m', '4;\\n'); await F.remove('{HOME}/second.m'); await F.wait(60);
                      {away}
                      setTimeout(() => {{ location.href = '{D.BASE}/pylab/css/pylab-dock.css'; }}, 0); return 1; }})()""")
                    await until(page, '!window.PL', 20)
                    await other.ev('letGo()')
                    return await other.ev("Promise.race([hold('/home/user', 'FILE_DATA').then(() => letGo()), new Promise((r) => setTimeout(() => r('waits'), 4000))])")

                async def and_back():
                    await page.ev('setTimeout(() => history.back(), 0); 1')
                    ok = await until(page, "window.PL && PL.engine && PL.engine.state === 'ready'", 60)
                    await idle(page)
                    return ok

                check('back: left in that very moment: nobody waits for the page', await leave_then("d.editor.replaceRange(0, 0, '% new\\n'); await PL.app.save(d);"), 1)
                check('back: ... and back in it: Python is started again', [await and_back(), 'so Python has to be started again.' in await page.ev('F.said()')], [True, True])
                check('back: ... what was saved, written and deleted then is as it was left', [await page.ev(f'[{doc}.editor.value, {doc}.dirty]'), await read(page, f'{HOME}/kept.m'), await read(page, f'{HOME}/after.m'), (await read(page, f'{HOME}/second.m'))[:4]],
                      [['% new\n1;\n', False], '% new\n1;\n', '4;\n', 'none'])
                check('back: ... and kept', await until(page, f"Promise.all(['kept.m', 'after.m', 'second.m'].map((n) => F.kept('{HOME}/' + n))).then((t) => t.join('|') === '% new\\n1;\\n|4;\\n|')", 10), True)
                said = await page.ev('F.said()')
                check('back: ... nothing else is said of it', 'Too large' in said or 'is not in its file' in said, False)
                # the same, with no room for it
                said = len(said)
                await leave_then("d.editor.replaceRange(0, 0, '% more\\n'); await PL.app.save(d);", f"addEventListener('pagehide', () => {{ PL.engine.held = {{ put: [], drop: [], left: ['{HOME}/kept.m'] }}; }}, {{ once: true }});")
                await and_back()
                check('back: one too large to be held meanwhile: it is told', 'Too large to be kept meanwhile, and as before the last change: kept.m.' in (await page.ev('F.said()'))[said:], True)
                check('back: ... and what the Editor has of it is there, as not saved', [await page.ev(f'[{doc}.editor.value, {doc}.dirty]'), await read(page, f'{HOME}/kept.m'), 'kept.m, as the Editor has it, is not in its file: save it once more (compare them).' in (await page.ev('F.said()'))[said:]],
                      [['% more\n% new\n1;\n', True], '% new\n1;\n', True])
                await page.ev(f"PL.app.save({doc}).then(() => 1)")
                check('back: ... saved once more it is kept', await until(page, f"F.kept('{HOME}/kept.m').then((t) => t === '% more\\n% new\\n1;\\n')", 10), True)
            finally:
                await other.close()
        await D.leave(page, 'back')
    except BaseException:
        await page.close()
        raise


async def sec_noanswer():
    page = await bare()
    try:
        await page.ev(STANDING)
        got = json.loads(await page.ev(r"""(async () => {
          await S.kill('/home/user', 'test-kept');
          const out = {}, told = [];
          const h = await S.store({ onState: (s, e) => told.push(e ? `${s} ${e.name}` : s) });
          h.fs.writeFile('/home/user/a.m', 'one'); await S.wait(6); await h.sync();
          // a file changed while another page has them all to itself
          told.length = 0;
          h.PATIENCE = 1;
          await hold('/home/user', 'FILE_DATA');
          h.fs.writeFile('/home/user/a.m', 'two');
          const all = h.sync();
          await S.wait(700); out.soon = told.join();
          for (let i = 0; i < 40 && told.length < 2; i++) await S.wait(100);
          out.late = told.join();
          // one that starts meanwhile waits, and is told so once
          const fs = new S.FakeFS(), second = new S.HomeStore({ FS: fs, root: '/home/user', channel: 'x' });
          let n = 0;
          const loaded = second.load(() => { n += 1; }, 1).then(() => 'loaded');
          await S.wait(3300);
          out.told = [n, await Promise.race([loaded, S.wait(0).then(() => 'waits')])];
          // one that is closed while it waits takes nothing in
          const fs3 = new S.FakeFS(), third = new S.HomeStore({ FS: fs3, root: '/home/user', channel: 'x' });
          const shut = third.load(() => {}, 1);
          await S.wait(50); third.close();
          await letGo();
          await all; await loaded; await shut;
          out.after = [told[told.length - 1], fs.all().join(), fs3.all().join()];
          // a file changed while a sync waits that had nothing to do when it began
          for (let i = 0; i < 100 && (h.busy || h.timer); i++) await S.wait(20);
          h.PATIENCE = 20;
          told.length = 0;
          await hold('/home/user', 'FILE_DATA');
          h.sync().catch(() => {});
          await S.wait(500); out.idle = told.join();
          h.fs.writeFile('/home/user/b.m', 'three'); h.soon(0);
          await S.wait(700); out.meanwhile = told.join();
          let is = null;
          h.onState = (s) => { if (s === 'kept' && !is) is = h.kept.ask('FILE_DATA', 'readonly', (t) => t.objectStore('FILE_DATA').count('/home/user/b.m')); };
          await letGo();
          for (let i = 0; i < 100 && !is; i++) await S.wait(20);
          out.then = await is;
          // what comes from another tab takes its time: nothing is on its way from here, and that is so in the end
          const slowly = { now: () => Date.now(), wants: () => true, has: async () => { await S.wait(400); return true; }, add: async () => {}, moved: async () => {}, shrink: async () => false };
          const states = [], other = await S.store({ versions: slowly, onState: (s) => states.push(s) });
          h.fs.unlink('/home/user/b.m'); h.fs.writeFile('/home/user/c.m', 'four'); await S.wait(6); await h.sync();
          for (let i = 0; i < 200 && (other.busy || other.timer || other.fs.all().join() !== h.fs.all().join()); i++) await S.wait(20);
          out.other = [other.fs.all().join() === h.fs.all().join(), states[states.length - 1]];
          other.close();
          // what is given up after so many seconds is not done later
          const b = new S.Base('test-kept', 1, (db) => db.createObjectStore('x'));
          await b.ask('x', 'readwrite', (t) => t.objectStore('x').put(1, 'k'));
          await hold('test-kept', 'x');
          const t0 = performance.now();
          out.given = await b.ask('x', 'readwrite', (t) => new Promise((res) => { t.objectStore('x').put(2, 'k').onsuccess = res; }), { seconds: 1 }).then(() => 'done', (e) => `${e.name}: ${e.message}`);
          out.took = performance.now() - t0;
          await letGo();
          out.value = await b.ask('x', 'readonly', (t) => t.objectStore('x').get('k'));
          out.standing = await settled();
          h.close(); second.close(); b.close();
          return JSON.stringify(out);
        })()""", timeout=60))
        check('noanswer: a file on its way for a while: it takes its time', got['soon'], 'writing')
        check('noanswer: ... for long: it is told that it is not kept', got['late'], 'writing,failed NoAnswer')
        check('noanswer: files that do not come: told, once, and waited for', got['told'], [1, 'waits'])
        check('noanswer: ... they come when the storage answers', got['after'][:2], ['kept', '/home/user/a.m two'])
        check('noanswer: ... but not into a store that was closed', got['after'][2], '')
        check('noanswer: a sync that waits with nothing to keep: nothing is told', got['idle'], '')
        check('noanswer: ... a file changed meanwhile: that is told', got['meanwhile'], 'writing')
        check('noanswer: ... until it is kept, and not when that sync has ended', got['then'], 1)
        check('noanswer: what comes from another tab, slowly: in the end nothing is on its way', got['other'], [True, 'kept'])
        check('noanswer: a question given up says so', got['given'], 'NoAnswer: the browser’s storage does not answer')
        check(f'noanswer: ... in time ({got["took"]:.0f} ms)', 900 <= got['took'] < 4000, True)
        check('noanswer: ... and is not done later', (got['value'], got['standing']), (1, 0))
        check('noanswer: no error in the store', page.errors, [])
    finally:
        await page.close()

    # PyLAB started while another page holds the files
    first = await fresh()
    try:
        await write(first, f'{HOME}/mine.m', 'a = 1;\n')
        await first.ev(f"PL.app.openFile('{HOME}/mine.m').then(() => 1)")
        await until(first, f"F.kept('{HOME}/mine.m')", 5)
        await first.call('Page.navigate', {'url': f'{D.BASE}/pylab/css/pylab-dock.css'}, session=first.sid)
        await until(first, "document.readyState === 'complete' && !window.PL", 20)
        await first.ev(STANDING)
        await first.ev("hold('/home/user', 'FILE_DATA')")
        page = await cdp.open_page(f'{D.BASE}/pylab.html', beside=first)
        page.boxes = []
        said = "document.querySelector('.pl-cmd') ? document.querySelector('.pl-cmd').textContent : ''"
        try:
            check('noanswer: a start that waits for the files says so', await until(page, f"({said}).includes('it does not answer')", 60), True)
            await page.ev(MORE)
            check('noanswer: ... with what to do about it', await page.ev("[/close this tab then, and open PyLAB in a new one/.test(F.said()), PL.app.stateEl.textContent]"), [True, 'Waiting for your files'])
            await first.ev('letGo()')
            check('noanswer: ... goes on by itself when the storage answers', await cdp.wait_engine(page, 60), 'ready')
            await idle(page)
            check('noanswer: ... with the files', [await read(page, f'{HOME}/mine.m'), 'The storage has answered: your files are here.' in await page.ev('F.said()')], ['a = 1;\n', True])
            check('noanswer: ... open as they were', await page.ev("PL.app.docs.filter((d) => d.kind === 'file').map((d) => d.title)"), ['mine.m'])
        finally:
            await page.close()

        await first.ev("hold('/home/user', 'FILE_DATA')")
        page = await cdp.open_page(f'{D.BASE}/pylab.html', beside=first)
        page.boxes = []
        try:
            await until(page, f"({said}).includes('it does not answer')", 60)
            await page.ev(MORE)
            await page.ev("[...PL.app.cmd.out.querySelectorAll('a')].find((a) => a.textContent === 'Start without the files').click()")
            check('noanswer: ... or without them, when one asks for that', await cdp.wait_engine(page, 60), 'ready')
            await idle(page)
            check('noanswer: ... which is said', 'PyLAB has started without your files.' in await page.ev('F.said()'), True)
            check('noanswer: ... one can work', (await command(page, 'x = 6 * 7; disp(x)')).strip().endswith('42'), True)
            await write(page, f'{HOME}/other.m', 'b = 2;\n')
            check('noanswer: ... with files that last as long as the page', await read(page, f'{HOME}/other.m'), 'b = 2;\n')
            await first.ev('letGo()')
            await asyncio.sleep(1)
            check('noanswer: ... and those kept do not come in between', [(await read(page, f'{HOME}/mine.m'))[:4], await first.ev("new Promise((res) => { const o = indexedDB.open('/home/user'); o.onsuccess = () => { const q = o.result.transaction('FILE_DATA').objectStore('FILE_DATA').getAllKeys(); q.onsuccess = () => { o.result.close(); res(q.result.filter((p) => /(mine|other)\\.m$/.test(p)).join()); }; }; })")], ['none', f'{HOME}/mine.m'])
            await page.call('Page.navigate', {'url': f'{D.BASE}/pylab.html'}, session=page.sid)
            await asyncio.sleep(0.3)
            check('noanswer: at the next visit all is as before', await cdp.wait_engine(page, 60), 'ready')
            await idle(page)
            await page.ev(MORE)
            check('noanswer: ... the files, and those open', [await read(page, f'{HOME}/mine.m'), await page.ev("PL.app.docs.filter((d) => d.kind === 'file').map((d) => d.title)")], ['a = 1;\n', ['mine.m']])
            # a change that the storage does not take in: told, and told again when it does
            await page.ev(STANDING)
            await page.ev("hold('/home/user', 'FILE_DATA')")
            await write(page, f'{HOME}/late.m', '1;\n')
            check('noanswer: a change that does not get through is told', await until(page, "F.said().includes('Your last changes are not kept yet: the browser’s storage does not answer.') && !PL.app.keptEl.hidden", 60), True)
            await page.ev('letGo()')
            check('noanswer: ... and when it does', await until(page, "F.said().includes('The files are kept in the browser again.') && PL.app.keptEl.hidden", 10), True)
            check('noanswer: no error', page.errors, [])
        finally:
            await page.close()
    finally:
        await first.close()


async def sec_broken():
    page = await fresh()
    try:
        await write(page, f'{HOME}/kept.m', '1;\n')
        await command(page, 'q = 17;')
        await until(page, "new Promise((r) => { const o = indexedDB.open('pylab-workspace'); o.onsuccess = () => { const g = o.result.transaction('tabs').objectStore('tabs').getAll(); g.onsuccess = () => { o.result.close(); r(g.result.some((x) => (x.names || []).includes('q'))); }; }; })", 15)
        await page.ev(f"PL.app.runCommand({json.dumps(BREAKS)}).then(() => 1, () => 1); 1")
        check('broken: Python broken down is told as such', await until(page, "F.said().includes('Python broke down and has to be started again')", 40), True)
        check('broken: ... once', await page.ev("(F.said().match(/Python has stopped|Python broke down/g) || []).length"), 1)
        check('broken: ... in the status bar', await page.ev("[PL.app.stateEl.textContent, PL.app.restartBtn.hidden, PL.app.restartBtn.textContent, PL.engine.busy]"), ['Python has stopped', False, 'Restart Python', False])
        check('broken: ... a command given then is not waited for', await page.ev("Promise.race([PL.engine.call('workspace_json').then(() => 'answer', () => 'refused'), F.wait(3000).then(() => 'nothing')])"), 'refused')
        await page.ev("[...PL.app.cmd.out.querySelectorAll('a')].filter((a) => a.textContent === 'Start Python again').pop().click()")
        check('broken: started again by the link', await cdp.wait_engine(page), 'ready')
        await idle(page)
        check('broken: the files are there', await read(page, f'{HOME}/kept.m'), '1;\n')
        check('broken: the workspace from before it is offered', await until(page, "[...PL.app.cmd.out.querySelectorAll('a')].some((a) => /bring/i.test(a.textContent)) || F.said().slice(-700)", 5), True)
        check('broken: ... and the button is as it was', await page.ev("[PL.app.restartBtn.hidden, PL.app.loadBar.hidden]"), [True, True])
        # a program stopped, and at once another: nothing is said of the second
        n = await page.ev('F.said().length')
        await page.ev("PL.app.runCommand('pause(20)'); setTimeout(() => PL.app.interrupt(), 300); setTimeout(() => PL.app.runCommand('pause(4)'), 900); 1")
        await asyncio.sleep(4.2)
        check('broken: a program stopped in time is not said to go on when another runs', 'does not stop' in (await page.ev(f'F.said().slice({n})')), False)
        await idle(page)
        # in a worker of the parallel pool: the loop ends with an error, and the rest goes on
        await command(page, 'parpool(2);')
        out = await command(page, f'parfor k = 1:4, if k == 3, {BREAKS} end, end')
        check('broken: a worker of the pool that breaks down ends its loop', 'A worker of the parallel pool stopped' in out, True)
        check('broken: ... and nothing else', (await command(page, "x = 5; disp([x gcp('nocreate').NumWorkers])")).split()[-2:], ['5', '1'])
        # in the middle of a program, when nobody waits where it happens
        await page.ev(f"PL.app.cmd.clear(); PL.app.runCommand('for k = 1:3, pause(0.05); end, ' + {json.dumps(BREAKS)}).then(() => 1, () => 1); 1")
        check('broken: ... in the middle of a program too', await until(page, "F.said().includes('Python broke down and has to be started again') && PL.app.stateEl.textContent", 20), 'Python has stopped')
        await page.ev('PL.app.restartBtn.click()')
        check('broken: ... and it starts again by the button', await cdp.wait_engine(page), 'ready')
        await idle(page)
        page.errors[:] = [e for e in page.errors if 'index out of bounds' not in e]       # (what Firefox writes on its console of the three made here)
        await D.leave(page, 'broken')
    except BaseException:
        await page.close()
        raise

    # Python from an address that does not answer: the worker with that in place of the library's
    page = await cdp.open_page(f'{D.BASE}/pylab.html', own=True, init=cdp.changed_worker("text.replace(/(const PYODIDE = ')[^']*/, '$1http://127.0.0.1:1/pyodide/')"))
    page.boxes = []
    try:
        await until(page, "window.PL && PL.engine && PL.engine.state === 'error'", 60)
        await page.ev(MORE)
        said = await page.ev('F.said()')
        check('broken: Python that cannot be fetched: where it comes from and what may hold it back', 'could not be fetched from cdn.jsdelivr.net' in said and 'firewall' in said and 'Your files are where they were' in said, True)
        check('broken: ... in the status bar, with a way to try again', await page.ev("[PL.app.stateEl.textContent, PL.app.restartBtn.hidden, PL.app.restartBtn.textContent, PL.app.loadBar.hidden]"), ['Python could not be fetched', False, 'Try again', True])
        await page.ev("window.CHANGED = false; window.dispatchEvent(new Event('online')); 1")
        check('broken: it starts by itself when the connection is back', await cdp.wait_engine(page), 'ready')
        check('broken: ... without a word of a restart', 'was restarted' in await page.ev('F.said()'), False)
        check('broken: no error on the page', page.errors, [])
    finally:
        await page.close()


SECTIONS = {'merge': sec_merge, 'layout': sec_layout, 'passed': sec_passed, 'tabs': sec_tabs, 'versions': sec_versions, 'compare': sec_compare, 'deleted': sec_deleted, 'backup': sec_backup, 'saveas': sec_saveas, 'safari': sec_safari,
            'away': sec_away, 'left': sec_left, 'back': sec_back, 'noanswer': sec_noanswer, 'broken': sec_broken}


if __name__ == '__main__':
    sys.exit(asyncio.run(cdp.run_parts(SECTIONS, check)))
