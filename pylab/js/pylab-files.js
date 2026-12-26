/* ==========================================================================
   PYLAB.HTML: WHAT FILES WERE, AND WHERE THEY ARE KEPT

   PL.VersionsView     a file's earlier versions in a tab: the texts it had
                       before it was changed, the chosen one beside the file
                       as it is now (or beside the text that came after it),
                       with Restore and Open a Copy
   PL.keeping          the dialogs about the files as a whole:
       deleted(app)    the files deleted in the last 30 days, with Restore
       storage(app)    how much the files take, whether the browser has
                       promised to keep them, all of them as one ZIP file,
                       and such a file put back
       restore(app, file)   files of a ZIP file into the home folder, asked
                       about those that are there with another text
       when(t)         a time as one says it: today 14:32, 3 Dec 2025 09:10

   The versions are the worker's (pylab-store.mjs); the page asks for them
   with PL.engine.versions.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;

  const HOME = '/home/user';
  const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

  function when(t, now = new Date()) {
    const d = new Date(t), clock = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((day(now) - day(d)) / 864e5);
    if (ago === 0) return `today ${clock}`;
    if (ago === 1) return `yesterday ${clock}`;
    return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} ${clock}`;
  }
  const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---- a file's earlier versions ------------------------------------------------------------- */
  class VersionsView {
    constructor(app, path) {
      this.app = app;
      this.path = path;
      this.list = el('div', { class: 'pl-versions', role: 'listbox', tabindex: '0', 'aria-label': `Earlier versions of ${U.basename(path)}` });
      this.cmp = new PL.CompareView(app, this.list);
      this.el = this.cmp.el;
      this.against = 'now';
      this.texts = new Map();
      this.list.addEventListener('keydown', (ev) => {
        const all = this.versions || [], i = all.findIndex((v) => v.id === this.chosen);
        const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[ev.key];
        if (to === undefined || !all.length) return;
        ev.preventDefault();
        this.choose(all[Math.max(0, Math.min(all.length - 1, to))].id);
      });
      this.list.addEventListener('click', (ev) => { const r = ev.target.closest('[data-id]'); if (r) this.choose(Number(r.dataset.id)); });
    }

    /* The file has another name now. */
    setPath(path) {
      this.path = path;
      this.list.setAttribute('aria-label', `Earlier versions of ${U.basename(path)}`);
    }

    // (as the tab opens the versions are not there yet: their list has the keyboard once they are)
    takeKeys() {
      this.waits = !this.versions;
      (this.versions && this.versions.length ? this.list : this.cmp.body).focus({ focusVisible: true });
    }

    /* As it is now: the tab shown again, or a file changed (the App asks). */
    follow() { this.last = this.refresh(); return this.last; }

    /* The versions there are; the one chosen before stays chosen while it is there. */
    async refresh() {
      const seq = this._seq = (this._seq || 0) + 1;
      let list;
      try { list = await PL.engine.versions('of', { path: this.path }); } catch (e) { list = null; }
      const now = await this._now();
      if (seq !== this._seq) return;
      // (what is as the file is now tells nothing)
      this.versions = list || [];
      this.now = now;
      this.list.hidden = !this.versions.length;
      if (!this.versions.length) { this._none(list === null); return; }
      this._list();
      if (this.waits && document.activeElement === this.cmp.body) this.list.focus({ focusVisible: true });
      this.waits = false;
      await this.choose(this.versions.some((v) => v.id === this.chosen) ? this.chosen : this.versions[0].id);
      this._count(seq);
    }

    async _now() {
      const text = this.app.docText(this.path);
      if (text !== null) return text;
      try { return await PL.engine.fs('read', { path: this.path }); } catch (e) { return null; }
    }

    async _text(id) {
      if (!this.texts.has(id)) this.texts.set(id, await PL.engine.versions('read', { n: id }));
      return this.texts.get(id);
    }

    _none(failed) {
      const name = U.basename(this.path);
      this.cmp.what.replaceChildren(el('b', null, name));
      this.cmp.said.textContent = '';
      this.cmp.prev.disabled = this.cmp.next.disabled = true;
      this.cmp.acts.replaceChildren();
      this.cmp.rows = [];
      this.cmp.table.replaceChildren(el('caption', { class: 'pl-empty' }, failed ? 'Python is not running, so the versions cannot be read now.'
        : `There is no earlier version of ${name} yet. Each time the file is saved with another text, or a program writes another into it, the text it had is kept here.`));
    }

    _list() {
      // (two of the same minute are told apart by their seconds)
      const said = this.versions.map((v) => when(v.t));
      this.versions.forEach((v, k) => { v.said = said.indexOf(said[k]) !== said.lastIndexOf(said[k]) ? `${said[k]}:${String(new Date(v.t).getSeconds()).padStart(2, '0')}` : said[k]; });
      this.list.replaceChildren(...this.versions.map((v) => el('div', { class: 'pl-version', role: 'option', id: `pl-ver-${v.id}`, 'data-id': String(v.id), 'aria-selected': 'false', title: `The text it had from ${when(v.t)} until ${when(v.until)}` },
        el('span', { class: 't' }, upper(v.said)),
        el('span', { class: 'n' }, v.why === 'clash' ? 'from another tab' : v.why === 'deleted' ? 'before it was deleted' : ''))));
    }

    /* How many lines each version differs from the text after it by, one after another (nothing waits for it). */
    async _count(seq) {
      for (const [i, v] of this.versions.entries()) {
        if (v.size > 300000) continue;
        let a, b;
        try { a = await this._text(v.id); b = i ? await this._text(this.versions[i - 1].id) : this.now; } catch (e) { return; }
        if (seq !== this._seq || a === null) return;
        const row = this.list.querySelector(`[data-id="${v.id}"] .n`);
        if (!row || b === null || row.textContent) continue;
        const rows = PL.diff.rows(a.split('\n'), b.split('\n'));
        const put = rows.filter((r) => r.k === 'add' || r.k === 'mod').length, out = rows.filter((r) => r.k === 'del' || r.k === 'mod').length;
        row.textContent = put || out ? `next change +${put} −${out}` : '';
        row.title = `The next text has ${plural(put, 'line')} put in or changed, ${plural(out, 'line')} taken out or changed`;
      }
    }

    async choose(id) {
      this.chosen = id;
      for (const r of this.list.children) r.setAttribute('aria-selected', String(Number(r.dataset.id) === id));
      const row = this.list.querySelector(`[data-id="${id}"]`);
      if (row) { row.scrollIntoView({ block: 'nearest' }); this.list.setAttribute('aria-activedescendant', row.id); }
      const i = this.versions.findIndex((v) => v.id === id), v = this.versions[i], after = this.versions[i - 1];
      if (!v) return;
      let text, next = null;
      try { text = await this._text(id); if (after) next = await this._text(after.id); } catch (e) { text = null; }
      if (this.chosen !== id) return;
      const name = U.basename(this.path);
      if (text === null) { U.toast('That version is no longer kept.'); return; }
      const now = this.against === 'now' || !after;
      const right = now ? this.now : next;
      const own = this.app.docs.find((d) => d.kind === 'file' && d.key === this.path), unsaved = !!own && own.dirty;
      const pick = el('select', { 'aria-label': 'What it is compared with' }, el('option', { value: 'now', selected: now }, this.now === null ? 'nothing (the file is deleted)' : unsaved ? 'the Editor’s text, not saved' : 'the file now'), after ? el('option', { value: 'next', selected: !now }, 'the text that came after it') : null);
      pick.addEventListener('change', () => { this.against = pick.value; this.choose(this.chosen); });
      this.cmp.show({
        title: [el('b', null, name), ` ${v.said}, against `, pick],
        a: { name: upper(v.said), text, id },
        b: { name: now ? (this.now === null ? 'Deleted' : unsaved ? 'In the Editor, not saved' : 'Now') : upper(after.said), text: right === null ? '' : right, id: now ? 0 : after.id },
        program: /\.m$/i.test(name),
        none: unsaved ? 'As the Editor has it' : 'As the file is now',
        acts: [
          { label: 'Open a Copy', title: 'This version as a file of its own beside it', fn: () => this.copy(v, text) },
          { label: 'Restore', title: `${name} gets this text again; the one it has now is kept among the versions`, primary: true, disabled: text === this.now, fn: () => this.restore(v, text) },
        ],
      });
    }

    async restore(v, text) {
      const { app, path } = this, name = U.basename(path);
      const doc = app.docs.find((d) => d.kind === 'file' && d.key === path);
      if (doc && doc.dirty && !(await U.confirm('Restore', `${name} has changes in the Editor that are not saved. They are not among the versions: only Undo in the Editor brings them back.`, 'Restore'))) return;
      if (doc) {
        doc.editor.replaceRange(0, doc.editor.value.length, text);
        if (!(await app.save(doc))) return;
      } else {
        try { await PL.engine.fs('write', { path, data: text }); } catch (e) { U.toast(`Could not restore it: ${e.message}`); return; }
        app.folder.refresh();
      }
      U.toast(`${name} has its text from ${v.said} again. The one it had is among the versions.`, 4500);
      // (the version is there once the files have gone to the browser's storage)
      setTimeout(() => this.refresh(), 400);
    }

    async copy(v, text) {
      const dir = U.dirname(this.path), base = U.basename(this.path), dot = base.lastIndexOf('.');
      const d = new Date(v.t), two = (n) => String(n).padStart(2, '0');
      const name = `${dot > 0 ? base.slice(0, dot) : base}_${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}`, ext = dot > 0 ? base.slice(dot) : '';
      let to = U.joinPath(dir, name + ext);
      for (let n = 2; await PL.engine.fs('exists', { path: to }).catch(() => false); n += 1) to = U.joinPath(dir, `${name}_${n}${ext}`);
      try { await PL.engine.fs('write', { path: to, data: text }); } catch (e) { U.toast(e.message); return; }
      this.app.folder.refresh();
      this.app.openFile(to);
    }
  }

  /* ---- the files deleted ------------------------------------------------------------------------ */
  async function deleted(app) {
    let list;
    try { list = await PL.engine.versions('deleted'); } catch (e) { U.toast('Python is not running, so the deleted files cannot be listed now.', 4000); return; }
    const find = el('input', { type: 'search', placeholder: 'Filter', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Only the files whose path has this text' });
    const body = el('tbody');
    const said = el('p', { class: 'pl-note' });
    const box = el('div', { class: 'pl-deleted' });
    let restored = 0;
    const back = async (v, btn) => {
      try { await PL.engine.versions('restore', { n: v.id, path: v.path }); } catch (e) { U.toast(`Could not restore ${U.basename(v.path)}: ${e.message}`, 4000); return false; }
      v.back = true;
      restored += 1;
      if (btn) {
        // (with the button goes the keyboard: it is at the next file's then)
        const all = [...body.querySelectorAll('button')], i = all.indexOf(btn), had = document.activeElement === btn;
        btn.replaceWith(el('span', { class: 'pl-muted' }, 'Restored'));
        if (had) (all[i + 1] || all[i - 1] || box.closest('.pl-dialog').querySelector('.is-primary')).focus();
        U.say(`${U.basename(v.path)} restored`);
      }
      return true;
    };
    const shown = () => { const q = find.value.trim().toLowerCase(); return list.filter((v) => !v.back && (!q || v.path.toLowerCase().includes(q))); };
    const draw = () => {
      const some = shown();
      body.replaceChildren(...some.slice(0, 300).map((v) => {
        const btn = el('button', { class: 'pl-btn', type: 'button', 'aria-label': `Restore ${U.basename(v.path)}` }, 'Restore');
        btn.addEventListener('click', () => back(v, btn));
        const dir = U.dirname(v.path).replace(HOME, '~');
        return el('tr', null, el('td', { translate: 'no', title: v.path }, U.basename(v.path), el('small', null, dir === '~' ? '' : dir)), el('td', null, when(v.until)), el('td', { class: 'num' }, U.fmtBytes(v.size)), el('td', { class: 'num' }, btn));
      }));
      said.textContent = some.length > 300 ? `The latest 300 of ${some.length}: a text in the field over the list finds the others.` : some.length ? '' : list.length ? 'None has that text.' : '';
      said.hidden = !said.textContent;
    };
    if (list.length) {
      box.append(el('p', { class: 'pl-note' }, 'A deleted file is kept for 30 days (up to 20 MB each, as long as there is room). Restored, it is where it was.'), list.length > 8 ? find : '',
        el('div', { class: 'pl-tablebox' }, el('table', { class: 'pl-list', 'aria-label': 'Deleted files' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'File'), el('th', { scope: 'col' }, 'Deleted'), el('th', { scope: 'col', class: 'num' }, 'Size'), el('th', { scope: 'col' }, el('span', { class: 'pl-sr-in' }, 'Restore')))), body)), said);
      find.addEventListener('input', draw);
      draw();
    } else box.append(el('p', { class: 'pl-note' }, 'No file has been deleted in the last 30 days.'));
    const r = await U.dialog({ title: 'Deleted Files', width: 640, body: box, first: list.length > 8 ? find : undefined,
      buttons: [list.length ? { label: 'Forget Them All…', value: 'clear' } : null, list.length > 1 ? { label: 'Restore All Listed', value: 'all' } : null, { label: 'Close', primary: true, value: null }].filter(Boolean) });
    if (r === 'all') {
      const some = shown();
      for (const v of some) await back(v);
      if (some.length) U.toast(`${plural(some.filter((v) => v.back).length, 'file')} restored.`);
    }
    if (restored) app.folder.refresh();
    if (r === 'clear' && await U.confirm('Forget the deleted files', `${plural(list.filter((v) => !v.back).length, 'deleted file')} can then no longer be restored.`, 'Forget Them')) {
      await PL.engine.versions('clear', { why: 'deleted' }).catch(() => {});
      U.toast('The deleted files are forgotten.');
    }
  }

  /* Safari deletes all that a page has kept, its files too, when nobody has pressed anything in the page for seven days on
     which the browser was used; so does any browser that is Safari inside, as most on an iPhone are. An app made of the
     page counts its own days. */
  const sevenDays = () => /^Apple/.test(navigator.vendor || '') && !PL.offline.installed();

  /* ---- all of them --------------------------------------------------------------------------------- */
  async function storage(app) {
    const box = el('div', { class: 'pl-storage' });
    const btn = (label, title, fn, primary) => el('button', { class: `pl-btn${primary ? ' is-primary' : ''}`, type: 'button', title, onclick: fn }, label);
    const part = (title, ...kids) => el('fieldset', { class: 'pl-prefs' }, el('legend', null, title), ...kids);
    const st = navigator.storage;
    const draw = async () => {
      const [use, old, est, kept] = await Promise.all([
        PL.engine.versions('usage').catch(() => null), PL.engine.versions('size').catch(() => null),
        st && st.estimate ? st.estimate().catch(() => null) : null, st && st.persisted ? st.persisted().catch(() => null) : null]);
      const files = part('Your files');
      if (!use) files.append(el('p', null, PL.engine.state === 'ready' ? 'This browser keeps no files for this page: they last until the tab closes. Download what you want to keep.' : 'Python is not running, so the files cannot be counted now.'));
      else {
        files.append(el('p', null, `${plural(use.files, 'file')} in ${plural(use.folders, 'folder')}, ${U.fmtBytes(use.bytes)}: in this browser, on this device, and nowhere else.`));
        if (app.unkept) files.append(el('p', { class: 'pl-warntext' }, app.unkept === 'room' ? 'The last changes are not kept: the browser has no more room for this site.' : `The last changes are not kept: ${app.unkept}.`));
        if (sevenDays()) {
          files.append(el('p', { class: 'pl-warntext' }, `Safari deletes them when you have not used PyLAB for seven days on which you used Safari. Back them up before a longer break. An app made of the page (${navigator.maxTouchPoints > 1 ? 'Share › Add to Home Screen' : 'File › Add to Dock'}) is not cleared so; it has files of its own, which a backup brings along.`));
        } else if (kept === true) files.append(el('p', null, 'The browser has promised to keep them until you clear this site’s data.'));
        if (kept === false) {
          const ask = btn('Ask the Browser to Keep Them', 'The browser may ask you in its turn, or decide by how often you use the page', async () => {
            const yes = await st.persist().catch(() => false);
            U.toast(yes ? 'The browser keeps the files from now on.' : 'The browser did not promise it. A page that is used often, or kept as a bookmark, is granted it more easily.', 5000);
            draw();
          });
          files.append(el('p', null, 'The browser may clear them when the device runs short of room.'), el('div', { class: 'pl-acts' }, ask));
        }
        if (use.largest.length) {
          files.append(el('details', null, el('summary', null, 'The largest'), el('table', { class: 'pl-list', 'aria-label': 'The largest files' }, el('tbody', null, use.largest.map(([p, n]) => el('tr', null, el('td', { translate: 'no' }, p.replace(`${HOME}/`, '')), el('td', { class: 'num' }, U.fmtBytes(n))))))));
        }
        files.append(el('div', { class: 'pl-acts' },
          btn('Back Up All Files', 'All of them in one ZIP file, saved on your computer', () => app.downloadFolder(HOME, null, `PyLAB files ${new Date().toLocaleDateString('sv-SE')}`)),
          btn('Restore a Backup…', 'The files of such a ZIP file into the home folder', () => app.pickBackup().then(draw))));
      }
      const past = part('Earlier versions and deleted files',
        el('p', null, old && old.count ? `${[old.count > old.deleted ? plural(old.count - old.deleted, 'earlier version') : '', old.deleted ? plural(old.deleted, 'deleted file') : ''].filter(Boolean).join(' and ')}, ${U.fmtBytes(old.bytes)}. The oldest go by themselves, and all of them when the files need the room.` : 'None yet: what a file was before it was changed or deleted is kept here.'),
        el('div', { class: 'pl-acts' }, btn('Deleted Files…', 'The files deleted in the last 30 days', async () => { await deleted(app); draw(); }),
          old && old.count ? btn('Forget Them…', 'The room they take is free again', async () => {
            if (!(await U.confirm('Forget the earlier versions', 'What files were before they were changed, and the files deleted, can then no longer be brought back. The files themselves stay as they are.', 'Forget Them'))) return;
            await PL.engine.versions('clear').catch(() => {});
            draw();
          }) : null));
      const parts = [files, await PL.disk.part(app, part, btn, draw), past, await PL.offline.part(part, btn)].filter(Boolean);
      if (est && est.quota) {
        const share = Math.min(100, 100 * est.usage / est.quota);
        parts.push(part('Room', el('div', { class: 'pl-room', role: 'img', 'aria-label': `${U.fmtBytes(est.usage)} used of ${U.fmtBytes(est.quota)}` }, el('span', { style: { width: `${Math.max(0.5, share)}%` } })),
          el('p', null, `This site’s pages take ${U.fmtBytes(est.usage)} of the ${U.fmtBytes(est.quota)} that the browser lets them have.`)));
      }
      box.replaceChildren(...parts);
    };
    await draw();
    return U.dialog({ title: 'Files and Storage', width: 560, body: box, buttons: [{ label: 'Close', primary: true, value: null }] });
  }

  /* A ZIP file's files put into the home folder: new ones as they are, and asked about those that are there with other
     contents. */
  async function restore(app, file) {
    const tmp = `/tmp/backup-${Date.now()}.zip`;
    if (!(await app.whenReady('the backup will be restored'))) return;
    try {
      const data = await file.arrayBuffer();
      await PL.engine.fs('write', { path: tmp, data, binary: true }, [data]);
      const look = await PL.engine.call('backup_look', tmp);
      if (look.error) { U.toast(`${file.name} was not restored: ${look.error}`, 6000); return; }
      if (!look.files) { U.toast(`${file.name} holds no files.`, 4000); return; }
      let how = 'replace';
      if (look.differ.length) {
        const n = look.differ.length;
        how = await U.dialog({
          title: 'Restore a Backup',
          body: el('div', null, el('p', { style: { margin: '0 0 6px' } }, `${file.name} has ${plural(look.files, 'file')}. ${plural(n, 'of them is', 'of them are')} here with other contents:`),
            el('ul', { class: 'pl-dlist' }, look.differ.slice(0, 100).map((p) => el('li', null, p)), n > 100 ? el('li', null, `and ${n - 100} more`) : null)),
          buttons: [{ label: 'Cancel', value: null }, { label: 'Keep Mine', value: 'keep' }, { label: 'Keep Both', value: 'both' }, { label: 'Replace Mine', primary: true, value: 'replace' }],
        });
        if (!how) return;
      }
      const got = await PL.engine.call('backup_restore', tmp, how);
      if (got.error) { U.toast(`${file.name} was not restored: ${got.error}`, 6000); return; }
      for (const p of got.replaced) await app.reloadDoc(p);
      app.folder.refresh();
      U.toast(got.written ? `${plural(got.written, 'file')} restored${look.same ? `; ${look.same} ${look.same === 1 ? 'was' : 'were'} as in the backup already` : ''}.` : 'Every file was as in the backup already.', 4500);
    } catch (e) { U.toast(`${file.name} was not restored: ${e.message || e}`, 6000); } finally {
      PL.engine.fs('remove', { path: tmp }).catch(() => {});
    }
  }

  PL.VersionsView = VersionsView;
  PL.keeping = { deleted, storage, restore, when, sevenDays };
})(window);
