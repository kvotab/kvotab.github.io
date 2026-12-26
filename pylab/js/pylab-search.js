/* ==========================================================================
   PYLAB.HTML: SEARCH

   The field at the right of the toolstrip's tabs (Ctrl+K, or ⌘K): a few
   letters find what the desktop can do (its buttons and more), the files by
   name, the functions by name and by what they do, the variables, the
   windows that are open, and what Help says. Enter or a click does it.

     PL.search.match(query, text)   how well a text answers what is typed:
                                    { score, marks } (marks: the letters of
                                    the text to show as found), or null
     PL.search.rank(query, items)   items { label, detail, more } that answer,
                                    the best first, each with its marks
     PL.SearchBox                   the field and its list
     PL.recent                      the files opened last: list, note(path),
                                    forget(path), moved(from, to), clear
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, icon } = U;

  /* ---- how well a text answers what is typed ------------------------------------------- */
  const letter = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  /* Whether a word begins at i: after what is no letter, a capital after a small one (linePlot), a figure after a letter. */
  function begins(text, i) {
    const a = text[i - 1], b = text[i];
    if (i === 0 || !letter(a)) return letter(b);
    return (/\p{Ll}/u.test(a) && /\p{Lu}/u.test(b)) || (/\p{L}/u.test(a) && /\p{N}/u.test(b));
  }

  /* The place where part stands in low (text in small letters), at the start of a word if there is one, else anywhere. */
  function placeOf(part, text, low) {
    let any = -1;
    for (let i = low.indexOf(part); i >= 0; i = low.indexOf(part, i + 1)) {
      if (begins(text, i)) return { at: i, word: true };
      if (any < 0) any = i;
    }
    return any < 0 ? null : { at: any, word: false };
  }

  function match(query, text) {
    const q = query.trim().toLowerCase().replace(/\s+/g, ' '), low = text.toLowerCase();
    if (!q || low.length !== text.length) return q && low.includes(q) ? { score: 100, marks: [] } : null;
    if (low === q) return { score: 1000, marks: [[0, q.length]] };
    if (low.startsWith(q)) return { score: 900 - Math.min(60, low.length - q.length), marks: [[0, q.length]] };
    const whole = placeOf(q, text, low);
    if (whole && whole.word) return { score: 760 - Math.min(60, whole.at), marks: [[whole.at, whole.at + q.length]] };
    // every word of it at the start of a word, in any order
    const words = q.split(' ');
    if (words.length > 1) {
      const at = words.map((w) => placeOf(w, text, low));
      if (at.every((p) => p && (p.word || words.length > 2))) return { score: (at.every((p) => p.word) ? 640 : 420) - Math.min(60, low.length / 4), marks: at.map((p, i) => [p.at, p.at + words[i].length]).sort((a, b) => a[0] - b[0]) };
    }
    // the first letters of its words, one after the other (rs: Run Section)
    if (/^\S{2,5}$/.test(q)) {
      const at = [];
      for (let i = 0; i < text.length; i++) if (begins(text, i)) at.push(i);
      for (let k = 0; k + q.length <= at.length; k++) {
        if ([...q].every((c, j) => low[at[k + j]] === c)) return { score: (k ? 520 : 600) - Math.min(60, low.length), marks: [...q].map((_, j) => [at[k + j], at[k + j] + 1]) };
      }
    }
    // inside a word (two letters are inside of too many)
    if (whole && q.length > 2) return { score: 500 - Math.min(60, whole.at), marks: [[whole.at, whole.at + q.length]] };
    return null;
  }

  /* Items that answer: by their label, else by what more is known of them (where they are, what they do), which counts less. */
  function rank(query, items) {
    const out = [];
    items.forEach((it, i) => {
      const a = match(query, it.label);
      let score = a ? a.score : 0;
      if (score < 700) {
        for (const text of [it.more, it.detail]) {
          const b = text && query.trim().length > 1 ? match(query, text) : null;
          if (b && b.score > 350) score = Math.max(score, 150 + b.score * 0.3);
        }
      }
      if (score) out.push({ it, score: score + (it.bias || 0), marks: a ? a.marks : [], i });
    });
    return out.sort((x, y) => y.score - x.score || x.i - y.i);
  }

  /* ---- the files opened last ------------------------------------------------------------ */
  const recent = {
    list: () => (U.store.get('recent', []) || []).filter((r) => r && typeof r.p === 'string'),
    note(path) { this._set([{ p: path, t: Date.now() }, ...this.list().filter((r) => r.p !== path)]); },
    forget(path) { this._set(this.list().filter((r) => r.p !== path && !r.p.startsWith(`${path}/`))); },
    clear() { this._set([]); },
    moved(from, to) { this._set(this.list().map((r) => (r.p === from || r.p.startsWith(`${from}/`) ? { ...r, p: to + r.p.slice(from.length) } : r))); },
    _set(all) { U.store.set('recent', all.slice(0, 20)); },
  };

  /* ---- the field ------------------------------------------------------------------------- */
  const KINDS = { command: 'Commands', file: 'Files', function: 'Functions', variable: 'Variables', window: 'Windows', help: 'Help', more: 'Look further' };
  const ONE = { command: 'command', file: 'file', function: 'function', variable: 'variable', window: 'window', help: 'Help', more: '' };
  const MOST = 5;          // of each kind, while more than two kinds answer

  class SearchBox {
    constructor(app) {
      this.app = app;
      this.keys = `${U.modName}K`;
      this.input = el('input', { type: 'search', class: 'pl-search-in', placeholder: 'Search', 'aria-label': 'Search commands, files, functions and Help', title: `Commands, files, functions, variables and Help (${this.keys})`,
        role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list', 'aria-keyshortcuts': U.isMac ? 'Meta+K' : 'Control+K', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go' });
      this.hint = el('span', { class: 'pl-search-keys', 'aria-hidden': 'true' }, this.keys);
      this.el = el('label', { class: 'pl-search' }, icon('find'), this.input, this.hint);
      // (a phone has no room for the field: the button brings it)
      this.btn = U.iconBtn('find', 'Search', () => this.open(), { cls: 'pl-search-btn' });
      this.box = null;
      this.files = [];
      this.all = [];          // all that can be found, gathered as the list opens
      this.input.addEventListener('focus', () => this._begin());
      this.input.addEventListener('blur', () => { this._leave = setTimeout(() => this.close(false), 150); });
      this.input.addEventListener('input', () => this.draw());
      this.input.addEventListener('keydown', (ev) => this._key(ev));
      this._place = () => this.place();
    }

    /* The keyboard into the field; what had it has it again when the search is over. */
    open(text) {
      if (document.activeElement !== this.input) this.had = document.activeElement;
      this.app.tabsEl.classList.add('is-searching');
      if (text !== undefined) this.input.value = text;
      this.input.focus();
      this.input.select();
    }

    _begin() {
      clearTimeout(this._leave);
      if (this.box) return;
      if (!this.had) this.had = this.app._hadKeys;
      this.app.tabsEl.classList.add('is-searching');
      this.hint.hidden = true;
      this.box = el('div', { class: 'pl-searchlist', id: 'pl-search-list', role: 'listbox', 'aria-label': 'What it could be', translate: 'no' });
      // (a press on a row leaves the keyboard in the field until the row is chosen)
      this.box.addEventListener('mousedown', (ev) => ev.preventDefault());
      document.body.append(this.box);
      this.input.setAttribute('aria-expanded', 'true');
      this.input.setAttribute('aria-controls', 'pl-search-list');
      window.addEventListener('resize', this._place);
      if (window.visualViewport) window.visualViewport.addEventListener('resize', this._place);
      this.all = this.items();
      this.draw();
      this._gather();
    }

    /* The list goes, and the keyboard back to where it was (back: unless what was chosen takes it elsewhere). */
    close(back = true) {
      clearTimeout(this._leave);
      if (!this.box) return;
      this.box.remove();
      this.box = null;
      this.input.value = '';
      this.input.removeAttribute('aria-activedescendant');
      this.input.removeAttribute('aria-controls');
      this.input.setAttribute('aria-expanded', 'false');
      this.hint.hidden = false;
      this.app.tabsEl.classList.remove('is-searching');
      window.removeEventListener('resize', this._place);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', this._place);
      const had = this.had;
      this.had = null;
      if (back) { this.input.blur(); U.giveBack(had, () => this.app.toCommand()); }
    }

    /* Under the field, as wide as there is room for, and no lower than what is seen (a phone's keyboard may be up). */
    place() {
      if (!this.box) return;
      const r = this.input.closest('.pl-search').getBoundingClientRect(), v = window.visualViewport;
      const wide = Math.min(620, window.innerWidth - 16), high = v ? v.offsetTop + v.height : window.innerHeight;
      this.box.style.width = `${wide}px`;
      this.box.style.left = `${Math.max(8, Math.min(r.right - wide, window.innerWidth - wide - 8))}px`;
      this.box.style.top = `${r.bottom + 3}px`;
      this.box.style.maxHeight = `${Math.max(120, Math.min(520, high - r.bottom - 12))}px`;
    }

    /* What takes a moment to come: the files by name, and what each function does. */
    _gather() {
      const again = () => { if (this.box) { this.all = this.items(); this.draw(true); } };
      if (PL.engine.files) PL.engine.fs('all').then((all) => { this.files = all; again(); }).catch(() => {});
      if (PL.engine.state === 'ready') PL.helpFind.summaries().then((sums) => { this.sums = sums; again(); });
    }

    _key(ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.move(ev.key === 'ArrowDown' ? 1 : -1); }
      else if (ev.key === 'PageDown' || ev.key === 'PageUp') { ev.preventDefault(); this.move(ev.key === 'PageDown' ? 8 : -8, true); }
      else if (ev.key === 'Enter') { ev.preventDefault(); if (!ev.isComposing) this.choose(this.shown[this.at]); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.close(); }
      else if (ev.key === 'Tab') this.close(false);
    }

    move(d, stop) {
      const n = this.shown.length;
      if (!n) return;
      this.mark(stop ? Math.max(0, Math.min(n - 1, this.at + d)) : (this.at + d + n) % n, true);
    }

    mark(i, seen) {
      const rows = this.rows;
      if (rows[this.at]) { rows[this.at].classList.remove('is-sel'); rows[this.at].setAttribute('aria-selected', 'false'); }
      this.at = i;
      const r = rows[i];
      if (!r) { this.input.removeAttribute('aria-activedescendant'); return; }
      r.classList.add('is-sel');
      r.setAttribute('aria-selected', 'true');
      this.input.setAttribute('aria-activedescendant', r.id);
      if (seen) {
        r.scrollIntoView({ block: 'nearest' });
        if (i === 0) this.box.scrollTop = 0;
      }
    }

    choose(row) {
      if (!row) return;
      const it = row.it;
      if (it.off) { U.toast(it.off); return; }
      if (it.key) U.store.set('found', [it.key, ...U.store.get('found', []).filter((k) => k !== it.key)].slice(0, 12));
      this.close();
      it.run();
    }

    /* ---- what there is ---- */
    /* All that can be found by its name, by kind. */
    items() {
      const app = this.app, out = [];
      const open = new Set(app.docs.filter((d) => d.kind === 'file').map((d) => d.key));
      for (const c of app.commands()) out.push({ kind: 'command', key: `command:${c.where}:${c.label}`, bias: 20, ...c });
      const when = new Map(recent.list().map((r, i) => [r.p, i]));
      const seen = new Set();
      const file = (p) => {
        if (seen.has(p)) return;
        seen.add(p);
        const dir = U.dirname(p), last = when.has(p) ? Math.max(0, 40 - 3 * when.get(p)) : 0;
        out.push({ kind: 'file', key: `file:${p}`, label: U.basename(p), detail: dir === '/home/user' ? 'home folder' : `${PL.disk.called(dir)}${PL.disk.rootOf(dir) ? ', on your computer' : ''}`, more: p, pic: () => U.fileIcon(kindOf(p)),
          tag: open.has(p) ? 'open' : '', bias: (open.has(p) ? 30 : 0) + last, run: () => app.openAny(p) });
      };
      for (const p of open) file(p);
      for (const p of this.files) file(p);
      for (const r of app.ws.rows) out.push({ kind: 'variable', key: `variable:${r.name}`, label: r.name, detail: `${r.size} ${r.class}`, pic: () => icon('variable'), bias: 10, run: () => app.openVariable(r.name, U.byKeys()) });
      for (const d of app.docs) if (d.kind !== 'file') out.push({ kind: 'window', key: `window:${d.key}`, label: d.title, detail: d.kind === 'var' ? 'a variable’s table' : '', pic: () => icon('dock'), run: () => { app.showDoc(d); if (U.byKeys()) app.giveKeys(d); } });
      for (const t of Object.values(app.toolTabs)) out.push({ kind: 'window', key: `window:${t.key}`, label: t.title, detail: t.group ? '' : 'not shown now', pic: () => icon('dock'), run: () => { app.showTab(t); if (U.byKeys()) app.giveKeys(t); } });
      for (const w of app.figures.wins.values()) if (!w.fig.dialog) out.push({ kind: 'window', key: '', label: w.title.textContent || 'Figure', detail: w.docked ? 'a figure in the desktop' : w.back ? 'a figure beside the code' : 'a figure', pic: () => icon('figure'), run: () => { app.figures.raise(w.id); app.giveKeys(w); } });
      for (const h of PL.helpFind.topics()) out.push({ kind: 'help', key: `help:${h.key}`, label: h.title, detail: h.about || '', more: h.words, pic: () => icon('help'), run: () => app.openHelp(h.key, U.byKeys()) });
      return out;
    }

    /* The rows for what is typed: { it, marks } under their kinds. Nothing typed: what was chosen last here, the files opened
       last, and where to begin. */
    results(q) {
      const all = this.all, app = this.app;
      if (!q.trim()) {
        const by = new Map(all.map((it) => [it.key, it]));
        const last = U.store.get('found', []).map((k) => by.get(k)).filter((it) => it && !it.off).slice(0, 4);
        const files = recent.list().map((r) => by.get(`file:${r.p}`)).filter((it) => it && !last.includes(it)).slice(0, 5);
        const begin = ['Home › File:New Script', 'Home › File:Open…', 'Home › File:Find Files'].map((k) => by.get(`command:${k}`)).concat(by.get('help:topic:keys'), by.get('help:topic:first')).filter((it) => it && !last.includes(it));
        return [['Chosen last', last], ['Files opened last', files], ['To begin with', begin]].filter(([, g]) => g.length).map(([title, g]) => ({ title, rows: g.map((it) => ({ it, marks: [] })) }));
      }
      const found = rank(q, all);
      const short = q.trim().length < 3, fns = PL.helpFind.functions(q, this.sums).filter((n) => !short || match(q, n)).slice(0, 40).map((n, i) => {
        const m = match(q, n);
        return { it: { kind: 'function', key: `function:${n}`, label: n, detail: (this.sums && this.sums[n]) || '', pic: () => icon('newfunc'), run: () => app.openHelp(n, U.byKeys()) }, score: (m ? m.score : 330) - i * 0.5, marks: m ? m.marks : [], i };
      });
      const kinds = new Map();
      for (const r of [...found, ...fns]) { if (!kinds.has(r.it.kind)) kinds.set(r.it.kind, []); kinds.get(r.it.kind).push(r); }
      const groups = [...kinds].map(([kind, rows]) => ({ title: KINDS[kind], best: rows[0].score, rows })).sort((a, b) => b.best - a.best);
      const most = groups.length > 2 ? MOST : groups.length > 1 ? 12 : 60;
      for (const g of groups) { g.left = Math.max(0, g.rows.length - most); g.rows = g.rows.slice(0, most); }
      const text = q.trim();
      groups.push({ title: KINDS.more, rows: [
        { it: { kind: 'more', label: `“${text}” in the files`, detail: 'every line that has it', pic: () => icon('findfiles'), run: () => app.findFiles(text) }, marks: [] },
        { it: { kind: 'more', label: `“${text}” in Help`, detail: 'every page that has it', pic: () => icon('help'), run: () => app.openHelp(`find:${text}`, U.byKeys()) }, marks: [] }] });
      return groups;
    }

    /* The list for what is in the field. keep: it only has more to offer now; what was marked stays so. */
    draw(keep) {
      if (!this.box) return;
      const was = keep && this.at ? this.shown[this.at] : null, top = this.box.scrollTop;
      const groups = this.results(this.input.value);
      this.shown = [];
      this.rows = [];
      this.box.replaceChildren(...groups.map((g, k) => {
        const id = `pl-search-g${k}`;
        const part = el('div', { class: 'pl-search-group', role: 'group', 'aria-labelledby': id }, el('div', { class: 'pl-search-kind', id, role: 'presentation' }, g.title));
        for (const r of g.rows) part.append(this._row(r));
        if (g.left) part.append(el('div', { class: 'pl-search-left', role: 'presentation' }, `and ${g.left} more: type on`));
        return part;
      }));
      this.at = -1;
      const i = was ? this.shown.findIndex((r) => r.it.key && r.it.key === was.it.key) : 0;
      if (this.shown.length) this.mark(Math.max(0, i), !keep);
      if (keep) this.box.scrollTop = top;
      this.place();
      clearTimeout(this._told);
      if (this.input.value.trim()) this._told = setTimeout(() => { if (this.box) U.say(`${this.shown.length} found`); }, 900);
    }

    _row(r) {
      const it = r.it, i = this.shown.length;
      const parts = [];
      let at = 0;
      for (const [a, b] of r.marks) { if (a < at) continue; if (a > at) parts.push(it.label.slice(at, a)); parts.push(el('b', null, it.label.slice(a, b))); at = b; }
      parts.push(it.label.slice(at));
      const row = el('div', { class: `pl-search-row${it.off ? ' is-off' : ''}`, id: `pl-search-${i}`, role: 'option', 'aria-selected': 'false', 'aria-disabled': it.off ? 'true' : null, title: it.kind === 'file' ? it.more : it.detail || null,
        'aria-label': [it.label, ONE[it.kind], it.detail, it.where].filter(Boolean).join(', ') },
      it.pic ? it.pic() : icon('goto'), el('span', { class: 'n' }, ...parts), el('span', { class: 'd' }, it.detail || ''), it.tag ? el('span', { class: 'k' }, it.tag) : null, it.keys ? el('span', { class: 'k' }, it.keys) : it.where ? el('span', { class: 'w' }, it.where) : null);
      row.addEventListener('mousemove', () => { if (this.at !== i) this.mark(i); });
      row.addEventListener('click', () => this.choose(r));
      this.shown.push(r);
      this.rows.push(row);
      return row;
    }
  }

  /* A file's kind by its name, as the engine's list_dir tells it. */
  function kindOf(path) {
    const ext = (/[^./]\.(\w+)$/.exec(path) || [])[1];
    if (!ext) return 'other';
    return { m: 'mfile', mat: 'mat', fig: 'fig', png: 'image', jpg: 'image', jpeg: 'image', svg: 'image', gif: 'image', txt: 'text', csv: 'text', dat: 'text', json: 'text', md: 'text', tsv: 'text' }[ext.toLowerCase()] || 'other';
  }

  PL.recent = recent;
  PL.search = { match, rank, kindOf };
  PL.SearchBox = SearchBox;
})(window);
