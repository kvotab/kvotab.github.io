/* ==========================================================================
   PYLAB.HTML: FOLDERS OF THE COMPUTER

   In Chrome and Edge a person can hand the page a folder of the computer
   (File System Access). It is open here as /disk/NAME, a folder like any
   other, and stays in step with the one on the disk: what is saved in the
   Editor or written by a program is written there, and what another program
   changes there is here a moment later. The copying is the worker's
   (DiskStore in pylab-store.mjs). This is the asking, the remembering from
   one visit to the next, and what there is to tell.

     PL.disk.can               whether this browser has it
     PL.disk.open(app)         asks for a folder (at a press), and opens it
     PL.disk.again(app, root)  one that was open before (at a press: the
                               browser may ask whether the page may)
     PL.disk.close(app, root)  what is not on the disk yet goes there first
     PL.disk.start(app)        the files are there, at the start or after
                               Python was started anew: the folders that were
                               open, as far as the browser lets the page in
     PL.disk.look(soft)        what is on the disk now (soft: only where the
                               browser does not tell of changes by itself)
     PL.disk.places(app)       the address bar's menu
     PL.disk.items(app)        what the Current Folder's menu has of it
     PL.disk.part(app, …)      its part of Files and Storage
     PL.disk.rootOf(path)      /disk/NAME, of a path in such a folder, or ''
     PL.disk.away(path)        whether the path is in one that is not open
     PL.disk.called(dir)       a folder as one calls it, in lists of files
     PL.disk.unsafe()          whether something is not written there yet
     PL.disk.state, .ask       what the worker tells

   The folders known are in the browser's database pylab-folders, since the
   browser's handles cannot be kept as text: { root, name, handle, open (at
   the last visit), cwd (the folder one was in), t }.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;

  const HOME = '/home/user';
  const KNOWN = 12;             // so many folders are remembered
  const can = typeof root.showDirectoryPicker === 'function';
  const plural = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
  const listed = (a) => (a.length > 5 ? `${a.slice(0, 4).join(', ')} and ${a.length - 4} more` : a.join(', ').replace(/, ([^,]*)$/, ' and $1'));

  /* root -> { root, name, handle, open, cwd, t }, and of this visit: live (it is open), state, why, unsent, files */
  const known = new Map();

  /* ---- remembered ------------------------------------------------------------------------------ */
  const shelf = {
    db: null,

    open() {
      if (!this.db) {
        this.db = new Promise((resolve, reject) => {
          const q = indexedDB.open('pylab-folders', 1);
          q.onupgradeneeded = () => { q.result.createObjectStore('folders', { keyPath: 'root' }); };
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        });
        this.db.catch(() => { this.db = null; });
      }
      return this.db;
    },

    async run(mode, fn) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const t = db.transaction('folders', mode), q = fn(t.objectStore('folders'));
        t.oncomplete = () => resolve(q.result);
        t.onabort = t.onerror = () => reject(t.error);
      });
    },

    all() { return this.run('readonly', (s) => s.getAll()).catch(() => []); },
    put({ root: at, name, handle, open, cwd, t }) { return this.run('readwrite', (s) => s.put({ root: at, name, handle, open, cwd, t })).catch(() => {}); },
    drop(at) { return this.run('readwrite', (s) => s.delete(at)).catch(() => {}); },
  };

  /* ---- paths ------------------------------------------------------------------------------------- */
  const rootOf = (path) => (/^\/disk\/[^/]+/.exec(path || '') || [''])[0];
  const liveAt = (path) => { const r = known.get(rootOf(path)); return r && r.live ? r : null; };
  const away = (path) => !!rootOf(path) && !liveAt(path);
  const live = () => [...known.values()].filter((r) => r.live);
  const called = (dir) => (dir === HOME ? '' : dir.startsWith(`${HOME}/`) ? dir.slice(HOME.length + 1) : dir.replace(/^\/disk\//, ''));

  /* ---- opened and closed ----------------------------------------------------------------------------- */
  /* Its files into the engine; false, and r.why, when that failed. */
  async function bring(app, r) {
    if (r.coming) return r.coming;
    r.coming = (async () => {
      let n;
      try { n = await PL.engine.disk('open', { root: r.root, handle: r.handle }); } catch (e) { r.why = e.message; return false; }
      Object.assign(r, { live: true, open: true, t: Date.now(), state: 'kept', why: '', told: '', unsent: 0, files: n.files });
      shelf.put(r);
      await app.diskOpened(r.root);
      return true;
    })();
    try { return await r.coming; } finally { r.coming = null; }
  }

  async function open(app) {
    let handle;
    try { handle = await root.showDirectoryPicker({ id: 'pylab', mode: 'readwrite' }); } catch (e) {
      if (e.name !== 'AbortError') U.toast(`The browser did not open a folder: ${e.message}`, 5000);
      return null;
    }
    if (!(await app.whenFiles())) return null;
    // one known already, or one inside a folder that is open
    for (const r of known.values()) {
      if (await r.handle.isSameEntry(handle).catch(() => false)) {
        r.handle = handle;
        if (!r.live && !(await bring(app, r))) return failed(r);
        await app.cd(r.root);
        return r;
      }
      const inside = r.live ? await r.handle.resolve(handle).catch(() => null) : null;
      if (inside) { await app.cd([r.root, ...inside].join('/')); U.toast(`${handle.name} is in ${r.name}, which is open already.`, 3500); return r; }
    }
    // (folders that are open and in this one are part of it from now on, with the files open in them)
    const inner = [];
    for (const r of live()) { const parts = await handle.resolve(r.handle).catch(() => null); if (parts) inner.push([r, parts]); }
    for (const [r] of inner) {
      const { left } = await PL.engine.disk('close', { root: r.root });
      if (left.length) { U.toast(`${handle.name} was not opened: ${r.name} in it is open, and ${plural(left.length, 'file')} of it could not be written to the disk.`, 6000); return null; }
      r.live = false;
    }
    const name = (handle.name || '').normalize('NFC').replace(/[\\/:\u0000-\u001f]/g, '').replace(/^\.+/, '').trim() || 'disk';
    let at = `/disk/${name}`;
    for (let n = 2; known.has(at); n += 1) at = `/disk/${name} ${n}`;
    const r = { root: at, name: U.basename(at), handle, open: true, cwd: at, t: Date.now() };
    known.set(at, r);
    if (!(await bring(app, r))) { known.delete(at); return failed(r); }
    for (const [x, parts] of inner) { known.delete(x.root); shelf.drop(x.root); await app.fileRenamed(x.root, [at, ...parts].join('/')); }
    for (const x of [...known.values()].filter((k) => !k.live).sort((a, b) => b.t - a.t).slice(KNOWN)) { known.delete(x.root); shelf.drop(x.root); }
    await app.cd(at);
    U.toast(`${r.name} is open: ${plural(r.files, 'file')}. What you save in it is saved on your computer.`, 5000);
    return r;
  }

  function failed(r) {
    U.toast(`${r.name} was not opened: ${r.why}.`, 6000);
    return null;
  }

  async function again(app, at, go = true) {
    const r = known.get(at);
    if (!r) { U.toast('That folder is not known here any longer: open it anew.', 4000); return false; }
    const may = await r.handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
    if (may !== 'granted') { U.toast(`The browser does not let the page into ${r.name}.`, 4000); return false; }
    if (r.live) { await PL.engine.disk('look', { root: at }).catch(() => {}); return true; }
    if (!(await app.whenFiles())) return false;
    if (!(await bring(app, r))) {
      // (gone from where it was: it is not offered at every visit)
      r.open = false;
      shelf.put(r);
      failed(r);
      return false;
    }
    if (go) await app.cd(r.cwd && (await PL.engine.fs('exists', { path: r.cwd }).catch(() => false)) === 'dir' ? r.cwd : r.root);
    return true;
  }

  async function close(app, at) {
    const r = known.get(at);
    if (!r || !r.live) return false;
    const its = app.docs.filter((d) => d.kind === 'file' && rootOf(d.key) === at);
    await app.closeDocs(its);
    if (its.some((d) => app.docs.includes(d))) return false;           // (one with changes, and Cancel)
    const { left } = await PL.engine.disk('close', { root: at });
    if (left.length) {
      const why = r.why ? ` (${r.why})` : '';
      if (!(await U.confirm('Close the folder', `${listed(left.map(U.basename))} could not be written to the disk${why}. Close ${r.name} all the same? What is not written there is lost.`, 'Close It'))) return false;
      await PL.engine.disk('close', { root: at, force: true });
    }
    Object.assign(r, { live: false, open: false, state: '', unsent: 0 });
    shelf.put(r);
    show(app);
    if (rootOf(app.cwd) === at) await app.cd(HOME); else app.folder.refresh();
    U.toast(`${r.name} is closed. Its files are on your computer as they were.`, 3500);
    return true;
  }

  async function start(app) {
    if (!can) return;
    if (!known.size) for (const r of await shelf.all()) known.set(r.root, { ...r, live: false });
    // (after Python was started anew, none of them is there)
    for (const r of known.values()) r.live = false;
    const want = [...known.values()].filter((r) => r.open);
    const ask = [], gone = [];
    await Promise.all(want.map(async (r) => {
      const may = await r.handle.queryPermission({ mode: 'readwrite' }).catch(() => 'denied');
      if (may !== 'granted') ask.push(r); else if (!(await bring(app, r))) gone.push(r);
    }));
    show(app);
    const link = (r) => `\x01page:disk ${r.root}\x02${r.name}\x03`;
    if (ask.length === 1) app.cmd.write(`The folder ${ask[0].name} on your computer was open at your last visit. \x01page:disk ${ask[0].root}\x02Open it again\x03\n\n`, 'info');
    else if (ask.length) app.cmd.write(`Folders on your computer that were open at your last visit: ${listed(ask.map(link))}. Press one to open it again.\n\n`, 'info');
    for (const r of gone) { app.cmd.write(`The folder ${r.name} on your computer, open at your last visit, is not open now: ${r.why}.\n\n`, 'warn'); r.open = false; shelf.put(r); }
  }

  /* The folder one is in, for the next time that it is opened. */
  function noteCwd(path) {
    const r = liveAt(path);
    if (!r || r.cwd === path) return;
    r.cwd = path;
    shelf.put(r);
  }

  /* ---- what is told ------------------------------------------------------------------------------------ */
  let looking = null, rest = 0, later = 0;
  const putOff = () => { clearTimeout(later); later = setTimeout(() => look(true), Math.max(50, rest - Date.now())); };
  function look(soft = false) {
    const some = live();
    if (!some.length) return looking || Promise.resolve();
    // (a large folder takes a while: soft, it is not looked at all the time, but when it has rested, or before a program runs)
    if (soft && (looking || Date.now() < rest)) {
      PL.engine.disk('due').catch(() => {});
      if (looking) looking.then(putOff); else putOff();
      return looking || Promise.resolve();
    }
    clearTimeout(later);
    const began = Date.now();
    // (one that was not to be had may be there again)
    looking = PL.engine.disk('look', { soft: soft && some.every((r) => r.state === 'kept') }).catch(() => {})
      .finally(() => { looking = null; rest = Date.now() + 3 * (Date.now() - began); });
    return looking;
  }

  /* In the status bar: a folder that cannot be written to, for as long as that lasts. */
  function show(app) {
    const bad = live().filter((r) => r.state === 'closed' || r.state === 'failed');
    app.diskEl.hidden = !bad.length;
    if (!bad.length) return;
    U.setText(app.diskEl, bad[0].state === 'closed' ? `${bad[0].name} not reached` : `${bad[0].name} not saved`);
    app.diskEl.title = `${bad[0].name} on your computer: ${bad[0].why}. Press to try again.`;
    app.diskEl.dataset.root = bad[0].root;
  }

  function state(app, m) {
    const r = known.get(m.root);
    if (!r) return;
    Object.assign(r, { state: m.state, why: m.why || '', unsent: m.unsent || 0 });
    show(app);
    // (each trouble is told once, however often it is tried again)
    const now = m.state === 'kept' ? '' : `${m.state}: ${r.why}`;
    if (m.state === 'writing' || now === r.told) return;
    r.told = now;
    const retry = `\x01page:disk ${r.root}\x02Try again\x03`;
    if (m.state === 'closed') app.cmd.write(`The folder ${r.name} on your computer cannot be reached: ${m.why}. What you change in it meanwhile is in this tab only. ${retry}\n`, 'warn');
    if (m.state === 'failed') app.cmd.write(`Not everything is saved in ${r.name} on your computer: ${m.why}. It is in this tab only until then. ${retry}\n`, 'warn');
    if (m.state === 'kept') app.cmd.write(`${r.name} is in step with your computer again.\n`, 'info');
  }

  /* Files that a program here has deleted, many at once: they go from the disk when the person says so. */
  async function ask(app, { root: at, files }) {
    const r = known.get(at);
    if (!r) return;
    const names = files.map((p) => p.slice(at.length + 1));
    const yes = await U.dialog({
      title: 'Files deleted by a program',
      body: el('div', null, el('p', { style: { margin: '0 0 6px' } }, `A program has deleted ${plural(files.length, 'file')} of ${r.name} here. Delete them on your computer too?`),
        el('ul', { class: 'pl-dlist', translate: 'no' }, names.slice(0, 100).map((p) => el('li', null, p)), names.length > 100 ? el('li', null, `and ${names.length - 100} more`) : null)),
      buttons: [{ label: 'Delete on the Computer', value: true }, { label: 'Bring Them Back', primary: true, value: false }],
    });
    await PL.engine.disk('answer', { root: at, yes: !!yes }).catch(() => {});
    app.folder.refresh();
    if (!yes) U.toast(`The ${plural(files.length, 'file')} ${files.length === 1 ? 'is' : 'are'} back.`);
  }

  const unsafe = () => live().some((r) => r.state === 'writing' || r.unsent > 0);

  /* ---- where it is had --------------------------------------------------------------------------------- */
  const OPEN = 'Its files are read from there, and what you save goes there';

  function places(app) {
    const isIn = (p) => app.cwd === p || app.cwd.startsWith(`${p}/`);
    const here = live(), shut = [...known.values()].filter((r) => !r.live).sort((a, b) => b.t - a.t).slice(0, 5);
    const at = known.get(rootOf(app.cwd));
    return [
      { heading: 'In this browser' },
      { label: 'Home folder', checked: isIn(HOME) && !isIn(`${HOME}/examples`), title: HOME, action: () => app.cd(HOME) },
      { label: 'Examples', checked: isIn(`${HOME}/examples`), title: `${HOME}/examples`, action: () => app.cd(`${HOME}/examples`) },
      ...(can ? ['-', { heading: 'On your computer' },
        ...here.map((r) => ({ label: r.name, checked: isIn(r.root), title: r.root, action: () => app.cd(r.root) })),
        ...shut.map((r) => ({ label: `Open ${r.name} again`, title: 'The browser may ask whether the page may', action: () => again(app, r.root) })),
        { label: 'Open a folder…', title: OPEN, action: () => open(app) },
        at && at.live ? { label: `Close ${at.name}`, title: 'It stays on your computer as it is', action: () => close(app, at.root) } : null] : []),
      '-', { label: 'Type a path…', action: () => app.editPath() },
    ];
  }

  function items(app) {
    const at = known.get(rootOf(app.cwd));
    if (!can) return [];
    return [{ label: 'Open a folder on your computer…', title: OPEN, action: () => open(app) },
      at && at.live ? { label: `Close ${at.name}`, title: 'It stays on your computer as it is', action: () => close(app, at.root) } : null, '-'];
  }

  /* Its part of the dialog Files and Storage; done(): drawn anew. */
  async function part(app, make, btn, done) {
    if (!can) return null;
    const now = new Map((await PL.engine.disk('list').catch(() => [])).map((x) => [x.root, x]));
    const all = [...known.values()].sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0) || b.t - a.t);
    const row = (r) => {
      const n = now.get(r.root), acts = [];
      if (r.live) acts.push(btn('Close Folder', `${r.name} stays on your computer as it is`, async () => { await close(app, r.root); done(); }));
      else {
        acts.push(btn('Open Again', 'The browser may ask whether the page may', async () => { await again(app, r.root); done(); }),
          btn('Forget', 'It is no longer listed here; it stays on your computer', () => { known.delete(r.root); shelf.drop(r.root); done(); }));
      }
      for (const b of acts) b.setAttribute('aria-label', `${b.textContent}: ${r.name}`);
      return el('tr', null, el('td', { translate: 'no', title: r.root }, r.name),
        el('td', null, !r.live ? 'not open' : r.state === 'closed' || r.state === 'failed' ? r.why : n ? `${plural(n.files, 'file')}, ${U.fmtBytes(n.bytes)}${n.unsent ? `, ${n.unsent} not saved there yet` : ''}` : 'open'),
        el('td', { class: 'num' }, acts));
    };
    return make('Folders on your computer',
      el('p', null, all.length ? 'What you save in one of them is saved on your computer’s disk, and not in this browser: a backup of your files here does not have it.' : 'A folder on your computer can be open here: its files are read from there, and what you save goes there.'),
      all.length ? el('table', { class: 'pl-list', 'aria-label': 'Folders on this computer' }, el('tbody', null, all.map(row))) : null,
      el('div', { class: 'pl-acts' }, btn('Open a Folder…', OPEN, async () => { if (await open(app)) done(); })));
  }

  PL.disk = { can, open, again, close, start, look, places, items, part, rootOf, away, called, noteCwd, unsafe, state, ask, known };
})(window);
