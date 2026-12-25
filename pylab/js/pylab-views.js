/* ==========================================================================
   PYLAB.HTML: VIEWS WITH TABS OF THEIR OWN, beside files, variables and Help

   PL.FindFilesView   text looked for in the files of the current folder: the
                      lines that have it, a press on one opens it there
   PL.ProfileView     where a program's time went (Run and Time, profile
                      viewer): its functions, and the lines of the one chosen
   PL.ReportView      a page: a published program, or an HTML file of the
                      folder. No script in it runs
   PL.importData      the window that brings a text file's or a spreadsheet's
                      data in: shown as it would be read, with what the file
                      cannot say itself to choose, and the command that does it
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;

  /* ---- text in files ---------------------------------------------------------------- */
  const KINDS = [['*.m', 'Programs (*.m)'], ['*.m *.txt *.csv *.dat *.json *.md *.tsv *.xml *.html', 'Programs and text'], ['*', 'All files']];

  class FindFilesView {
    constructor(app) {
      this.app = app;
      this.o = Object.assign({ matchCase: false, word: false, names: '*.m', deep: true }, U.store.get('findFiles', {}));
      this.input = el('input', { type: 'search', placeholder: 'Find in files', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Find in files' });
      const opt = (key, label, title) => {
        const b = el('button', { class: `pl-btn pl-findopt is-${key.toLowerCase()}`, type: 'button', title, 'aria-label': title, 'aria-pressed': String(!!this.o[key]) }, label);
        b.addEventListener('click', () => { this.o[key] = !this.o[key]; b.setAttribute('aria-pressed', String(this.o[key])); this.keep(); });
        return b;
      };
      this.kind = el('select', { 'aria-label': 'Files to look in' }, KINDS.map(([v, label]) => el('option', { value: v, selected: v === this.o.names }, label)));
      this.kind.addEventListener('change', () => { this.o.names = this.kind.value; this.keep(); });
      this.deep = el('input', { type: 'checkbox' });
      this.deep.checked = this.o.deep;
      this.deep.addEventListener('change', () => { this.o.deep = this.deep.checked; this.keep(); });
      this.said = el('span', { class: 'said' });
      this.list = el('div', { class: 'pl-ff-list', role: 'group', tabindex: '-1', 'aria-label': 'The lines found', translate: 'no' });
      this.el = el('div', { class: 'pl-view pl-ff' },
        el('div', { class: 'pl-viewbar', role: 'search', 'aria-label': 'Find in files' }, this.input, opt('matchCase', 'Aa', 'Match case'), opt('word', 'ab', 'Whole word'), this.kind,
          el('label', { class: 'pl-check' }, this.deep, 'Folders in it too'), el('span', { class: 'gap' }), this.said),
        this.list);
      this.input.addEventListener('input', () => { clearTimeout(this._t); this._t = setTimeout(() => this.search(), 300); });
      this.input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(this._t); this.search(); }
        if (ev.key === 'ArrowDown') { ev.preventDefault(); this.list.querySelector('button.hit')?.focus(); }
      });
      // Up and Down go through the lines found
      this.list.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
        ev.preventDefault();
        const all = [...this.list.querySelectorAll('button')], i = all.indexOf(document.activeElement) + (ev.key === 'ArrowDown' ? 1 : -1);
        (i < 0 ? this.input : all[Math.min(i, all.length - 1)]).focus();
      });
      this.empty();
    }

    keep() { U.store.set('findFiles', this.o); this.search(); this.input.focus(); }
    empty() { this.said.textContent = ''; this.list.replaceChildren(el('div', { class: 'pl-empty' }, 'Type a text: every line that has it, in the files of the current folder, is listed here.')); }

    focus(text) {
      if (text) this.input.value = text;
      this.input.focus();
      this.input.select();
      if (this.input.value) this.search();
    }

    async search() {
      const text = this.input.value;
      const seq = this._seq = (this._seq || 0) + 1;
      if (!text) { this.empty(); return; }
      const folder = this.app.cwd;
      const open = {};
      for (const d of this.app.docs) if (d.kind === 'file' && d.dirty) open[d.key] = d.editor.value;
      let r;
      try { r = await PL.engine.call('find_text', JSON.stringify({ ...this.o, folder, text, open })); } catch (e) { r = null; }
      if (seq !== this._seq) return;
      if (!r) { this.said.textContent = 'Python is not running.'; U.say(this.said.textContent); return; }
      const n = r.files.reduce((k, f) => k + f.hits.length, 0);
      const files = r.files.filter((f) => f.hits.length).length;
      this.said.textContent = n ? `${r.more ? 'The first ' : ''}${n} line${n === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'} of ${r.looked}` : `Not in the ${r.looked} file${r.looked === 1 ? '' : 's'} looked in`;
      U.say(this.said.textContent);
      const frag = document.createDocumentFragment();
      for (const f of r.files) {
        const head = el('button', { class: 'file', type: 'button', title: f.path, 'aria-label': f.hits.length ? `${f.name}, ${f.hits.length} line${f.hits.length === 1 ? '' : 's'}` : `${f.name}, found in its name` }, U.icon(/\.m$/i.test(f.name) ? 'mfile' : 'textfile', 'pl-ficon'), el('span', { class: 't' }, f.name),
          f.hits.length ? el('span', { class: 'n' }, String(f.hits.length)) : el('span', { class: 'n' }, 'name'));
        head.addEventListener('click', () => this.app.openFile(f.path, f.hits.length ? f.hits[0][0] : undefined));
        frag.append(head);
        for (const [line, a, b, part, from] of f.hits) {
          const row = el('button', { class: 'hit', type: 'button', 'aria-label': `Line ${line}: ${part.trim()}` }, el('span', { class: 'n' }, String(line)),
            el('code', null, from ? '…' : '', part.slice(0, a - from).replace(/^\s+/, (s) => (from ? s : '')), el('mark', null, part.slice(a - from, b - from)), part.slice(b - from)));
          row.addEventListener('click', () => this.go(f.path, line, a, b));
          frag.append(row);
        }
      }
      this.list.replaceChildren(frag);
    }

    /* The file opened with what was found chosen in it. */
    async go(path, line, a, b) {
      const d = await this.app.openFile(path, line);
      if (!d || !d.editor) return;
      const ls = d.editor.lineStart(line);
      requestAnimationFrame(() => { d.editor.ta.focus({ preventScroll: true }); d.editor.ta.setSelectionRange(ls + a, ls + b); d.editor._cursor(); });
    }
  }

  /* ---- the profiler ------------------------------------------------------------------- */
  const secs = (t) => (t >= 100 ? t.toFixed(0) : t >= 1 ? t.toFixed(2) : t >= 0.001 ? t.toFixed(3) : t > 0 ? '< 0.001' : '0');

  class ProfileView {
    constructor(app) {
      this.app = app;
      this.sort = { key: 'total', dir: -1 };
      this.chosen = null;
      this.what = el('span', { class: 'what' });
      this.again = el('button', { class: 'pl-btn', type: 'button', title: 'Run the file in the Editor and measure it again' }, 'Run and time again');
      this.again.addEventListener('click', () => this.app.runAndTime(this.file));
      this.body = el('div', { class: 'pl-prof', tabindex: '-1', translate: 'no' });
      this.el = el('div', { class: 'pl-view' }, el('div', { class: 'pl-viewbar' }, this.what, el('span', { class: 'gap' }), this.again), this.body);
    }

    // the keyboard to the first function, or to the one whose lines are shown
    takeKeys() { (this.body.querySelector('tr.is-sel') || this.body.querySelector('tbody tr') || this.again).focus({ focusVisible: true }); }

    async refresh(file) {
      if (file) this.file = file;
      this.again.hidden = !this.file;
      let p;
      try { p = await PL.engine.call('profile_json'); } catch (e) { return; }
      this.p = p;
      if (!p.funcs.some((f) => `${f.path}>${f.name}` === this.chosen)) this.chosen = p.funcs.length ? `${p.funcs[0].path}>${p.funcs[0].name}` : null;
      this.draw();
    }

    draw() {
      const p = this.p, most = Math.max(...p.funcs.map((f) => f.total), 1e-12);
      if (!p.funcs.length) {
        this.what.textContent = 'The profiler';
        this.body.replaceChildren(el('div', { class: 'pl-empty' }, 'Nothing is measured yet: open a program and press Run and Time in the EDITOR tab, or type profile on before running one.'));
        return;
      }
      this.what.replaceChildren(el('b', null, `${secs(p.wall)} s`), ' in the functions of programs; built-in functions count in the lines that call them');
      const cols = [['name', 'Function'], ['calls', 'Calls'], ['total', 'Total time (s)'], ['self', 'Own lines (s)']];
      const rows = [...p.funcs].sort((a, b) => (a[this.sort.key] < b[this.sort.key] ? -1 : a[this.sort.key] > b[this.sort.key] ? 1 : 0) * this.sort.dir);
      const t = el('table', { class: 'funcs', 'aria-label': 'Functions, by the time they took' }, el('thead', null, el('tr', null, cols.map(([k, label]) => {
        const by = this.sort.key === k;
        const th = el('th', { scope: 'col', class: k === 'name' ? '' : 'num', tabindex: '0', 'data-key': k, 'aria-sort': by ? (this.sort.dir > 0 ? 'ascending' : 'descending') : null }, label, by ? el('span', { class: 'pl-sortmark', 'aria-hidden': 'true' }, this.sort.dir > 0 ? '▲' : '▼') : null);
        th.addEventListener('click', () => { this.sort = { key: k, dir: by ? -this.sort.dir : k === 'name' ? 1 : -1 }; this.draw(); });
        th.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); th.click(); this.body.querySelector(`th[data-key="${k}"]`).focus({ focusVisible: true }); } });
        return th;
      }), el('th', { class: 'wide', 'aria-hidden': 'true' }))));
      const b = el('tbody');
      for (const f of rows) {
        const id = `${f.path}>${f.name}`;
        const tr = el('tr', { class: id === this.chosen ? 'is-sel' : '', tabindex: '0', title: f.path, 'aria-label': `${f.name}: ${f.calls} call${f.calls === 1 ? '' : 's'}, ${secs(f.total)} s, ${secs(f.self)} s in its own lines${id === this.chosen ? ', shown below' : ''}` }, el('td', { role: 'rowheader' }, f.name), el('td', { class: 'num' }, String(f.calls)), el('td', { class: 'num' }, secs(f.total)), el('td', { class: 'num' }, secs(f.self)),
          el('td', { class: 'wide', 'aria-hidden': 'true' }, el('span', { class: 'bar', style: { width: `${100 * f.total / most}%` } }, el('span', { class: 'own', style: { width: `${f.total ? 100 * Math.min(1, f.self / f.total) : 0}%` } }))));
        const pick = () => { this.chosen = id; this.draw(); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); this.body.querySelector('tr.is-sel')?.focus({ focusVisible: true }); U.say(`The lines of ${f.name} are below`); } });
        b.append(tr);
      }
      t.append(b);
      const f = p.funcs.find((x) => `${x.path}>${x.name}` === this.chosen);
      const top = Math.max(...f.lines.map((l) => l[2]), 1e-12);
      const lines = el('table', { class: 'lines', 'aria-label': `The lines of ${f.name}`, 'aria-description': 'Enter opens a line in the Editor' }, el('thead', null, el('tr', null, el('th', { class: 'num' }, 'Line'), el('th', { class: 'num', title: 'How often a statement of the line ran' }, 'Times'), el('th', { class: 'num' }, 'Time (s)'), el('th', null, 'Code'))),
        el('tbody', { title: 'Open it in the Editor' }, f.lines.map(([ln, n, s, code]) => {
          const tr = el('tr', { tabindex: '-1', 'aria-label': `Line ${ln}, ${n} time${n === 1 ? '' : 's'}, ${secs(s)} s: ${code.trim()}` }, el('td', { role: 'rowheader', class: 'num' }, String(ln)), el('td', { class: 'num' }, String(n)), el('td', { class: 'num' }, secs(s)));
          const td = el('td', { class: 'code' });
          td.innerHTML = PL.lang.highlight(code);
          tr.append(td);
          // the longer a line took, the stronger its ground
          tr.style.setProperty('--heat', `${Math.round(38 * s / top)}%`);
          tr.addEventListener('click', () => this.app.openFile(f.path, ln));
          return tr;
        })));
      // (one stop for Tab: Up and Down go through the lines, Enter opens one in the Editor)
      const all = [...lines.tBodies[0].rows];
      if (all.length) all[0].tabIndex = 0;
      lines.addEventListener('keydown', (ev) => {
        const i = all.indexOf(ev.target), to = all[i + ({ ArrowDown: 1, ArrowUp: -1 }[ev.key] || 0)];
        if (i < 0) return;
        if (ev.key === 'Enter') { ev.preventDefault(); all[i].click(); }
        else if (to && to !== all[i]) { ev.preventDefault(); all[i].tabIndex = -1; to.tabIndex = 0; to.focus({ focusVisible: true }); }
      });
      const at = this.body.scrollTop;
      this.body.replaceChildren(t, el('h3', null, f.name, el('small', null, `  ${secs(f.self)} s in its own lines`)), lines);
      this.body.scrollTop = at;
    }
  }

  /* ---- a page ------------------------------------------------------------------------- */
  class ReportView {
    constructor(app, path) {
      this.app = app;
      this.path = path;
      this.source = null;
      const btn = (label, title, fn) => el('button', { class: 'pl-btn', type: 'button', title, onclick: fn }, label);
      this.what = el('span', { class: 'what' }, el('b', null, U.basename(path)));
      this.again = btn('Publish again', 'Run the program again and write the page anew', () => this.app.publish(this.source));
      // the page in a frame of its own, where nothing of it runs (no allow-scripts); links open in tabs of their own
      this.frame = el('iframe', { class: 'pl-report', title: U.basename(path), sandbox: 'allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox' });
      // What has the keyboard for the page: a place before it that is only heard, by the page's title. A screen reader reads on
      // from there, and the keys that scroll do so. (Within the frame the keyboard would be out of the desktop's reach in Safari, and
      // Orca in Chromium does not notice when it comes out again.)
      this.start = el('div', { class: 'pl-report-start pl-sr', role: 'group', tabindex: '0', 'aria-label': 'The page' });
      this.start.addEventListener('keydown', (ev) => this._scroll(ev));
      this.el = el('div', { class: 'pl-view' }, el('div', { class: 'pl-viewbar' }, this.what, el('span', { class: 'gap' }), this.again,
        btn('Print or save as PDF', 'The browser’s own print window', () => this.print()),
        btn('Download', 'The page as one HTML file, its pictures in it', () => this.app.downloadFile(this.path))), this.start, this.frame);
      this.again.hidden = true;
    }

    takeKeys() { this.start.focus({ preventScroll: true, focusVisible: true }); }

    _scroll(ev) {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const w = this.frame.contentWindow, most = 0.9 * w.innerHeight;
      const by = { ArrowDown: 40, ArrowUp: -40, PageDown: most, PageUp: -most, ' ': ev.shiftKey ? -most : most, Home: -1e7, End: 1e7 }[ev.key];
      if (by) { ev.preventDefault(); w.scrollBy(0, by); }
    }

    /* A key pressed in the page (it was clicked, or Tab has gone to a link of it), whose frame would keep it to itself: the
       desktop's, as if pressed at the frame. In Safari nothing runs at it, as the frame may have no scripts. */
    _key(ev) {
      if (U.mod(ev) && !ev.shiftKey && !ev.altKey && /^p$/i.test(ev.key)) { ev.preventDefault(); this.print(); return; }
      if (!this.frame.dispatchEvent(new KeyboardEvent('keydown', ev))) ev.preventDefault();
    }

    /* The page is there, scrolled to where the one before it was. */
    _came(at) {
      try {
        const page = this.frame.contentDocument;
        this.frame.contentWindow.scrollTo(0, at);
        this.start.setAttribute('aria-label', page.title.trim() || 'The page');
        this.frame.style.setProperty('--tall', `${page.documentElement.scrollHeight}px`);      // (on paper, when the browser prints the desktop)
        page.addEventListener('keydown', (ev) => this._key(ev));
      } catch (e) { /* a page of another kind */ }
    }

    async refresh(source) {
      if (source) this.source = source;
      this.again.hidden = !this.source;
      let text;
      try { text = await PL.engine.fs('read', { path: this.path }); } catch (e) { text = `<p>${U.basename(this.path).replace(/[&<>]/g, '')} is no longer there.</p>`; }
      const at = this.frame.contentWindow ? this.frame.contentWindow.scrollY : 0;
      await new Promise((there) => {
        this.frame.onload = () => { this._came(at); there(); };
        this.frame.srcdoc = text;
      });
      U.say(`Page: ${U.basename(this.path)}`);
    }

    print() {
      try { this.frame.contentWindow.focus(); this.frame.contentWindow.print(); } catch (e) { U.toast('The browser did not open its print window: download the page and print it from there.', 5000); }
    }
  }

  /* ---- data brought in -------------------------------------------------------------------- */
  const DATA = '\u0000import';        // the name the engine keeps the data shown under (desk.py)
  const SIGNS = { ',': 'commas', ';': 'semicolons', '\t': 'tabs', ' ': 'blanks', '|': 'bars' };

  /* The window for the file at path; it runs the command, and answers with the variable's name (null when given up). */
  async function importData(app, path) {
    const o = { file: U.dirname(path) === app.cwd ? U.basename(path) : path };
    let last = null, look = null;       // the newest reading, and the one under way
    const base = U.basename(path).replace(/\.\w+$/, '').replace(/\W/g, '_').replace(/^(?=[^A-Za-z])/, 'x');
    const name = el('input', { type: 'text', value: app.freeVariable(U.isName(base) ? base : 'data'), spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Variable' });
    const select = (label, items, key, cls) => {
      const s = el('select', { 'aria-label': label }, items.map(([v, t]) => el('option', { value: v }, t)));
      s.addEventListener('change', () => { if (s.value === '') delete o[key]; else o[key] = s.value; look = show(); });
      return { s, box: el('label', { class: cls || '' }, label, s) };
    };
    const as = select('Read as', [['table', 'a table'], ['matrix', 'a matrix of numbers'], ['cell', 'a cell array']], 'as');
    const delim = select('Columns apart by', [['', ''], ...Object.entries(SIGNS)], 'delimiter');
    const dec = select('Decimal sign', [['', ''], ['.', 'point: 3.14'], [',', 'comma: 3,14']], 'decimal');
    const sheet = select('Sheet', [], 'sheet');
    const skip = el('input', { type: 'number', min: '0', max: '9999', 'aria-label': 'Lines over the columns' });
    skip.addEventListener('change', () => { if (skip.value === '') delete o.skip; else o.skip = Math.max(0, Math.round(Number(skip.value)) || 0); look = show(); });
    const names = el('input', { type: 'checkbox' });
    names.addEventListener('change', () => { o.names = names.checked; look = show(); });
    const namesBox = el('label', { class: 'pl-check' }, names, 'Names in the first row');
    const text = [delim.box, dec.box];
    const cmd = el('code', { class: 'pl-imp-cmd' });
    const said = el('div', { class: 'pl-imp-said' });
    const grid = new PL.Grid({ label: 'The data as it would be read', fetch: (r, c, nr, nc) => PL.engine.call('var_view', DATA, r, c, nr, nc, '{}').then((b) => (b.error ? null : b)) });
    const frame = el('div', { class: 'pl-imp-grid' }, grid.el);

    const line = () => { cmd.textContent = last && last.command ? `${name.value.trim() || 'data'} = ${last.command};` : ''; };
    name.addEventListener('input', line);
    async function show() {
      const seq = show.seq = (show.seq || 0) + 1;
      let r;
      try { r = await PL.engine.call('import_preview', path, JSON.stringify(o)); } catch (e) { r = { error: e.message }; }
      if (seq !== show.seq) return;
      last = r;
      said.classList.toggle('is-err', !!r.error);
      said.textContent = r.error ? r.error : `${r.size} ${r.class}`;
      U.say(r.error ? r.error : `Read as ${r.size.replace(/[×x]/g, ' by ')} ${r.class}`);
      frame.hidden = !!r.error;
      line();
      if (r.as) as.s.value = r.as;
      const f = r.found || {};
      // (what the file says itself stands first in each list, chosen until something else is)
      delim.s.options[0].textContent = `found: ${SIGNS[f.delimiter] || f.delimiter || ''}`;
      dec.s.options[0].textContent = `found: ${f.decimal === ',' ? 'comma' : 'point'}`;
      skip.placeholder = String(f.skip || 0);
      for (const b of text) b.hidden = !!r.sheets;
      sheet.box.hidden = !(r.sheets && r.sheets.length > 1);
      if (r.sheets && sheet.s.options.length !== r.sheets.length) sheet.s.replaceChildren(...r.sheets.map((n) => el('option', { value: n }, n)));
      namesBox.hidden = r.as !== 'table';
      if (r.error) return;
      const v = await PL.engine.call('var_view', DATA, 0, 0, 64, 24, '{}').catch(() => null);
      if (seq !== show.seq || !v || v.error) return;
      const table = v.kind === 'table';
      if (table && o.names === undefined) names.checked = !v.fields.every((n, i) => n === `Var${i + 1}`);
      grid.blocks.clear();
      grid.over.clear();
      grid.colHead = table ? (c) => ({ text: v.fields[c], small: v.fieldClasses[c] }) : (c) => String(c + 1);
      grid.name = 'The data as it would be read';
      grid.colText = table ? (c) => v.fields[c] : null;
      grid.leftText = (c) => (table ? /cell|string|char|categorical/.test(v.fieldClasses[c]) : !!v.text);
      grid.top = grid.left = 0;
      grid.set({ rows: v.rows, cols: v.cols, editable: false });
      grid.blocks.set('0,0', { rev: grid.rev, data: v });
      if (table || v.text) for (let c = 0; c < Math.min(v.cols, 24); c++) grid.fit(c);
      grid.draw();
    }
    const body = el('div', { class: 'pl-imp' },
      el('div', { class: 'pl-imp-set' }, el('label', null, 'Variable', name), as.box, sheet.box, ...text, el('label', null, 'Lines over the columns', skip), namesBox),
      said, frame, cmd);
    look = show();
    const ok = await U.dialog({ title: `Import ${U.basename(path)}`, body, width: 820, onOpen: () => {},
      buttons: [{ label: 'Cancel', value: false }, { label: 'Import', primary: true, value: true }] });
    if (ok) await look;                 // (what was chosen just before the press counts too)
    show.seq += 1;                      // (nothing more is drawn)
    PL.engine.call('import_end').catch(() => {});
    if (!ok || !last || !last.command) return null;
    const n = name.value.trim() || 'data';
    if (!(await app.mayName(n))) return null;
    const res = await app.runCommand(`${n} = ${last.command};`);
    return res && res.ok ? n : null;
  }

  PL.importData = importData;
  PL.ReportView = ReportView;
  PL.FindFilesView = FindFilesView;
  PL.ProfileView = ProfileView;
})(window);
