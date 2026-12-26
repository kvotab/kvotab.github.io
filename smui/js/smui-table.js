/* ==========================================================================
   SMUI.HTML: THE DATA TABLE

   Columns hold one data type, numeric or character, and one modeling type,
   which decides what the analyses make of them:

     continuous   numbers on a scale: means, regressions, densities
     ordinal      ordered levels: ordered categories, ordinal models
     nominal      unordered levels: counts, contingency, dummy coding

   A numeric column may be any of the three; a character column is ordinal
   or nominal. Numeric values are numbers with NaN for missing; character
   values are strings with null for missing.

   Every row carries a row state, as in JMP:

     selected     highlighted in the grid and in every linked graph
     excluded     left out of every analysis (and drawn faded)
     hidden       left out of the graphs, still in the analyses
     labeled      its label column value is written beside its point
     color, marker   how its points are drawn

   The table emits 'data' when values change (and bumps .version, which is
   how the engine knows to send the table again), 'schema' when columns are
   added, removed, renamed or retyped, and 'rowstate' when a row state
   changes.

   Column properties, as JMP's (each kept in Save Table, projects and Undo):

     missingCodes   [values]: stored values every analysis treats as
                    missing (999, "refused"). A column holds two views, as
                    JMP's Get Values and Get Stored Values: values, what the
                    analyses, formulas, graphs and the engine see (a code is
                    missing there), and coded, the stored code of each coded
                    cell (sparse and row-aligned; null when there is none),
                    which the grid shows and the files keep. storedOf(c, r)
                    gives the stored value of a cell.
     valueLabels    { value: label }: text shown for a value in the grid and
                    wherever the page writes a level (SM.grid.cellText); the
                    value is what is stored, compared and sent to the engine.
                    Keys are the values as text (String(1) for 1); labelOf(c, v)
                    looks one up.
     profitMatrix   { levels, decisions, matrix }: for a categorical
                    response, the profit of deciding decisions[j] when the
                    actual level is levels[i] is matrix[i][j]. decisions are
                    the levels, and "Undecided" after them when it is used
                    (decisions[levels.length]). profitAligned(t, c) gives it
                    for the column's levels now.
     preselectRole  'Y', 'X', 'Weight' or 'Freq' (JMP's Preselect Role): the
                    role a launch dialog puts the column in when it opens.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { Emitter, uid, pyLit, pyJson, isTime, isDate, fmtTime, formatDate, dateText, timeText } = SM.util;

  const SELECTED = 1, EXCLUDED = 2, HIDDEN = 4, LABELED = 8;
  const STATE_BIT = { selected: SELECTED, excluded: EXCLUDED, hidden: HIDDEN, labeled: LABELED };
  const MODELING = ['continuous', 'ordinal', 'nominal'];

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function isMissing(v) {
    return v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));
  }

  /* A column's or a table's name on one line, wherever it comes from (a
     file, a paste, a rename): every line break and control character (C0
     and C1, tab and NEL among them, DEL, and U+2028 and U+2029) becomes one
     space, the spaces around it go into that one, and the ends are trimmed.
     A name then cannot end the comment of the Python code it is written in.
     Empty: '' (the caller has its fallback, Column 3 or Untitled). */
  const NAME_BREAKS = /[ ]*[\u0000-\u001f\u007f-\u009f\u2028\u2029]+[ ]*/g;
  function cleanName(s) {
    return String(s == null ? '' : s).replace(NAME_BREAKS, ' ').trim();
  }

  /* ---- column properties: their normal forms ------------------------------ */
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const ROLES = ['Y', 'X', 'Weight', 'Freq'];
  const UNDECIDED = 'Undecided';

  // Missing Value Codes: numbers for a numeric column, texts for a character one.
  function normCodes(list, numeric) {
    if (list == null || list === '') return null;
    const out = [];
    for (const x of Array.isArray(list) ? list : [list]) {
      const v = numeric ? toNumber(x) : (x == null ? '' : String(x));
      if (numeric ? Number.isNaN(v) : v === '') continue;
      if (!out.includes(v)) out.push(v);
      if (out.length >= 1000) break;
    }
    return out.length ? out : null;
  }

  // Value Labels: an object without a prototype (a value named __proto__ is
  // an ordinary key), keys the values as text, labels text.
  function normLabels(obj, numeric) {
    if (!obj || typeof obj !== 'object') return null;
    const pairs = Array.isArray(obj) ? obj : Object.keys(obj).map((k) => [k, obj[k]]);
    const out = Object.create(null);
    let n = 0;
    for (const p of pairs) {
      if (!Array.isArray(p) || p.length < 2 || p[1] == null) continue;
      const label = String(p[1]);
      let key = p[0];
      if (numeric) { const x = toNumber(key); if (Number.isNaN(x)) continue; key = String(x); } else { key = key == null ? '' : String(key); if (key === '') continue; }
      if (label === '') continue;
      out[key] = label;
      if (++n >= 10000) break;
    }
    return n ? out : null;
  }

  // The label of a value, or null.
  function labelOf(c, v) {
    const L = c && c.valueLabels;
    if (!L || isMissing(v)) return null;
    // (a level that comes back from the engine as text, "1.0", is the number 1)
    const k = c.isNumeric && typeof v === 'string' ? String(toNumber(v)) : String(v);
    return hasOwn(L, k) && typeof L[k] === 'string' ? L[k] : null;
  }

  // Value Labels as [value, label] pairs, values typed as the column's.
  function labelPairs(c) {
    const L = c && c.valueLabels;
    if (!L) return [];
    return Object.keys(L).map((k) => [c.isNumeric ? toNumber(k) : k, L[k]]);
  }

  const copyLabels = (L) => (L ? normLabels(Object.keys(L).map((k) => [k, L[k]]), false) : null);

  // Profit Matrix: numbers everywhere (anything else is 0), the matrix the
  // size of the levels by the decisions.
  function normProfit(pm) {
    if (!pm || typeof pm !== 'object' || !Array.isArray(pm.levels) || !pm.levels.length) return null;
    const levels = pm.levels.slice(0, 500).map((v) => (typeof v === 'number' ? v : String(v)));
    const undecided = Array.isArray(pm.decisions) && pm.decisions.length > levels.length;
    const decisions = undecided ? levels.concat([UNDECIDED]) : levels.slice();
    const M = Array.isArray(pm.matrix) ? pm.matrix : [];
    const matrix = levels.map((_, i) => decisions.map((_, j) => { const x = Array.isArray(M[i]) ? Number(M[i][j]) : NaN; return Number.isFinite(x) ? x : 0; }));
    return { levels, decisions, matrix };
  }

  const copyProfit = (pm) => (pm ? { levels: pm.levels.slice(), decisions: pm.decisions.slice(), matrix: pm.matrix.map((r) => r.slice()) } : null);

  /* A profit matrix for these levels: 1 for a correct decision, −1 for a
     wrong one, 0 for Undecided; from a stored one where it has the level. */
  function profitFor(levels, stored = null, undecided = false) {
    const key = (v) => (typeof v === 'number' ? `n${v}` : `s${v}`);
    const at = new Map((stored ? stored.levels : []).map((v, i) => [key(v), i]));
    const und = stored && stored.decisions.length > stored.levels.length ? stored.levels.length : -1;
    const decisions = undecided ? levels.concat([UNDECIDED]) : levels.slice();
    const matrix = levels.map((a, i) => decisions.map((d, j) => {
      const ia = at.get(key(a));
      const jd = j < levels.length ? at.get(key(d)) : und;
      if (stored && ia != null && jd != null && jd >= 0 && Number.isFinite(stored.matrix[ia][jd])) return stored.matrix[ia][jd];
      return j >= levels.length ? 0 : i === j ? 1 : -1;
    }));
    return { levels: levels.slice(), decisions, matrix };
  }

  /* A column's Profit Matrix for its levels now (the stored one re-aligned:
     a level it lacks gets the defaults), or null when it has none. */
  function profitAligned(t, key) {
    const c = t.col(key);
    if (!c || !c.profitMatrix) return null;
    const pm = c.profitMatrix;
    return profitFor(t.levels(c), pm, pm.decisions.length > pm.levels.length);
  }

  const normRole = (r) => (ROLES.includes(r) ? r : null);

  // A column's width in the grid, in pixels: null for one that follows its contents.
  const normWidth = (w) => (typeof w === 'number' && Number.isFinite(w) ? Math.round(Math.max(24, Math.min(2000, w))) : null);

  /* ---- table scripts (JMP's): [{ name, platform, kind, spec, idNames }] ------
       kind 'launch'  spec by column names, the shape SM.launch.last keeps:
                      { roles: { key: [names] }, options, extra: { … } }
                      (a design's Model): running it opens the launch dialog
                      filled in
       kind 'report'  a report's own spec (column ids, as the report keeps
                      them in its roles, options and filters) and idNames,
                      { id: name } of the ids it uses: running it maps the ids
                      through the names to the table's columns now (as a
                      project does) and opens the report
     A table from a file is hostile input: normScripts keeps what it can
     trust and drops the rest. */
  // 'jsl': a script read from a JMP table (.jmp), its JSL text as JMP keeps it
  const SCRIPT_KINDS = ['launch', 'report', 'jsl'];
  const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const MAX_SCRIPTS = 100, MAX_SCRIPT_JSON = 400000;

  // A plain copy through JSON, without the keys that reach an object's prototype.
  function plainCopy(v, depth = 0) {
    if (depth > 40) return undefined;
    if (v == null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return typeof v === 'number' && !Number.isFinite(v) ? null : v;
    if (Array.isArray(v)) return v.map((x) => { const y = plainCopy(x, depth + 1); return y === undefined ? null : y; });
    if (typeof v !== 'object') return undefined;
    const out = {};
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k)) continue;
      const y = plainCopy(v[k], depth + 1);
      if (y !== undefined) out[k] = y;
    }
    return out;
  }

  function normScripts(list, platformOk = null) {
    if (!Array.isArray(list)) return [];
    const ok = platformOk || ((id) => (root.SM && root.SM.platforms ? !!root.SM.platforms.get(id) : /^[\w.-]{1,80}$/.test(id)));
    const out = [];
    for (const x of list) {
      if (out.length >= MAX_SCRIPTS) break;
      if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
      const name = typeof x.name === 'string' ? cleanName(x.name).slice(0, 200).trim() : '';
      if (!name || out.some((y) => y.name === name)) continue;
      if (x.kind === 'jsl') {
        // JSL text only: it is never run as code, only read by the JSL converter
        if (typeof x.jsl === 'string' && x.jsl.trim() && x.jsl.length <= MAX_SCRIPT_JSON) out.push({ name, kind: 'jsl', jsl: x.jsl });
        continue;
      }
      if (typeof x.platform !== 'string' || !ok(x.platform)) continue;
      if (!x.spec || typeof x.spec !== 'object' || Array.isArray(x.spec)) continue;
      let text;
      try { text = JSON.stringify(x.spec); } catch (e) { continue; }
      if (!text || text.length > MAX_SCRIPT_JSON) continue;
      const spec = plainCopy(JSON.parse(text));
      if (!spec) continue;
      const kind = SCRIPT_KINDS.includes(x.kind) ? x.kind : 'launch';
      const script = { name, platform: x.platform, kind, spec };
      if (kind === 'report') {
        const idNames = {};
        if (x.idNames && typeof x.idNames === 'object') for (const k of Object.keys(x.idNames)) if (/^[\w-]{1,60}$/.test(k) && !BAD_KEYS.has(k) && typeof x.idNames[k] === 'string') idNames[k] = cleanName(x.idNames[k]);
        script.idNames = idNames;
      }
      out.push(script);
    }
    return out;
  }

  const copyScripts = (list) => (list || []).map((x) => JSON.parse(JSON.stringify(x)));

  /* A renamed column in the scripts: their names are structured (roles,
     Fit Model's effects), unlike JMP's JSL text. */
  function renameInScript(sc, oldName, newName) {
    if (sc.kind === 'jsl') return;      // JSL text, as JMP keeps it: JMP does not rewrite scripts either
    const swap = (arr) => (Array.isArray(arr) ? arr.map((v) => (v === oldName ? newName : v)) : arr);
    if (sc.kind === 'report') {
      for (const k of Object.keys(sc.idNames || {})) if (sc.idNames[k] === oldName) sc.idNames[k] = newName;
      const rn = sc.spec && sc.spec.roleNames;
      if (rn && typeof rn === 'object') for (const k of Object.keys(rn)) rn[k] = swap(rn[k]);
      return;
    }
    const sp = sc.spec || {};
    if (sp.roles && typeof sp.roles === 'object') for (const k of Object.keys(sp.roles)) sp.roles[k] = swap(sp.roles[k]);
    // the names a platform's own part keeps (Fit Model's effects: names, nestNames),
    // in extra or beside roles and options (the DOE platforms' { roles, options, effects })
    const walk = (v, depth) => {
      if (!v || typeof v !== 'object' || depth > 12) return;
      if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
      for (const k of Object.keys(v)) {
        if (/names$/i.test(k) && Array.isArray(v[k])) v[k] = swap(v[k]);
        else walk(v[k], depth + 1);
      }
    };
    for (const k of Object.keys(sp)) if (k !== 'roles' && k !== 'options') walk(sp[k], 0);
  }

  // A copy of what a column has besides its id, name, data type and values.
  const propsOf = (c) => ({
    modelingType: c.modelingType, format: c.format ? { ...c.format } : null, valueOrder: c.valueOrder ? c.valueOrder.slice() : null, formula: c.formula ? JSON.parse(JSON.stringify(c.formula)) : null, notes: c.notes, role: c.role, specLimits: c.specLimits ? { ...c.specLimits } : null,
    missingCodes: c.missingCodes ? c.missingCodes.slice() : null, valueLabels: copyLabels(c.valueLabels), profitMatrix: copyProfit(c.profitMatrix), preselectRole: c.preselectRole || null,
  });

  // A cell's stored value: its missing value code, or its value.
  const storedOf = (c, r) => (c.coded && c.coded[r] !== undefined ? c.coded[r] : c.values[r]);

  let changes = 0;          // of every table there is: what is worked out from a column, without its table, is good until it grows

  class Column {
    constructor(spec) {
      this.id = spec.id || uid('c');
      this.name = cleanName(spec.name) || 'Column';
      this.dataType = spec.dataType === 'character' ? 'character' : 'numeric';
      this.modelingType = MODELING.includes(spec.modelingType) ? spec.modelingType
        : (this.dataType === 'numeric' ? 'continuous' : 'nominal');
      if (this.dataType === 'character' && this.modelingType === 'continuous') this.modelingType = 'nominal';
      this.values = Array.isArray(spec.values) ? spec.values : [];
      this.format = spec.format || null;          // { kind: 'best'|'fixed'|'percent'|'date'|'datetime'|'time', digits, short }: a date is milliseconds since 1970, a time seconds after midnight (SM.util.fmtTime)
      this.valueOrder = Array.isArray(spec.valueOrder) ? spec.valueOrder.slice() : null;
      this.formula = spec.formula || null;        // { expr }
      this.notes = spec.notes || '';
      this.role = spec.role || null;              // 'label' marks the label column
      this.specLimits = spec.specLimits || null;  // { lsl, target, usl }: JMP's Spec Limits property
      const num = this.dataType === 'numeric';
      this.missingCodes = normCodes(spec.missingCodes, num);    // see the head of the file
      this.valueLabels = normLabels(spec.valueLabels, num);
      this.profitMatrix = normProfit(spec.profitMatrix);
      this.preselectRole = normRole(spec.preselectRole);
      this.coded = null;                          // the stored codes of the coded cells (the table fills it)
      this.width = normWidth(spec.width);         // in the grid, where it was set by hand (pixels)
    }
    // the column's own properties, for the Columns panel and Column Info
    get properties() {
      return [this.missingCodes && 'Missing Value Codes', this.valueLabels && 'Value Labels', this.profitMatrix && 'Profit Matrix', this.specLimits && 'Spec Limits', this.valueOrder && 'Value Order', this.preselectRole && `Preselect Role ${this.preselectRole}`].filter(Boolean);
    }
    get isNumeric() { return this.dataType === 'numeric'; }
    get isCategorical() { return this.modelingType !== 'continuous'; }
  }

  class Table extends Emitter {
    constructor(spec = {}) {
      super();
      this.id = spec.id || uid('t');
      this.name = spec.name;           // (the setter below keeps it on one line)
      this.columns = [];
      this.nrows = 0;
      this.state = new Uint8Array(0);
      this.color = new Int16Array(0);
      this.marker = new Int8Array(0);
      this.version = 1;         // every change: the engine sends the table again
      this.dataVersion = 1;     // changes to what analyses already use; a new column is not one
      this.notes = spec.notes || '';
      this.source = spec.source || '';
      this.origin = null;       // how a table of a text or a workbook was read, while it is open (smui-io.js)
      this.scripts = normScripts(spec.scripts);    // JMP's table scripts (see normScripts)
      this._rowIds = null;      // which row is which (rowIds), once somebody has asked
      this._idsGiven = 0;
      const cols = spec.columns || [];
      // The longest column, counted: spread into Math.max, a table of some
      // 125,000 columns ran past the stack.
      let n = cols.length ? 0 : (spec.nrows || 0);
      for (const c of cols) n = Math.max(n, (c.values || []).length);
      this._resizeStates(n);
      this.nrows = n;
      // names on one line (a name emptied by that is Column 3, by its place)
      // and each once, as addColumn keeps them: a second x is x 2. The names
      // so far are kept as they come: gathered again for each column, a
      // workbook of 16,384 columns took five seconds to become a table.
      const names = new Set();
      cols.forEach((c, i) => {
        const col = new Column({ ...c, name: cleanName(c.name) || `Column ${i + 1}` });
        let name = col.name;
        if (names.has(name)) for (let k = 2; ; k++) if (!names.has(`${name} ${k}`)) { name = `${name} ${k}`; break; }
        col.name = name;
        names.add(name);
        this._pushColumn(col);
      });
    }

    get name() { return this._name; }
    set name(v) { this._name = cleanName(v) || 'Untitled'; }

    /* ---- columns ------------------------------------------------------- */
    col(key) {
      if (key instanceof Column) return key;
      return this.columns.find((c) => c.id === key) || this.columns.find((c) => c.name === key) || null;
    }
    colIndex(key) { const c = this.col(key); return c ? this.columns.indexOf(c) : -1; }

    uniqueName(base) {
      const names = new Set(this.columns.map((c) => c.name));
      if (!names.has(base)) return base;
      for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
    }

    _pushColumn(c, at) {
      const fill = c.isNumeric ? NaN : null;
      while (c.values.length < this.nrows) c.values.push(fill);
      if (c.values.length > this.nrows) c.values.length = this.nrows;
      if (c.isNumeric) for (let i = 0; i < c.values.length; i++) { const v = c.values[i]; if (typeof v !== 'number') c.values[i] = toNumber(v); }
      else for (let i = 0; i < c.values.length; i++) { const v = c.values[i]; c.values[i] = isMissing(v) ? null : String(v); }
      this._splitCodes(c);
      if (at == null || at < 0 || at > this.columns.length) this.columns.push(c); else this.columns.splice(at, 0, c);
      return c;
    }

    /* ---- Missing Value Codes: the two views of a column ------------------ */
    // The cells holding a code: their values become missing and their
    // stored codes go to c.coded (what was coded before goes back first).
    _splitCodes(c) {
      this._mergeCodes(c);
      const codes = c.missingCodes;
      if (!codes || !codes.length) return;
      const set = new Set(codes);
      const miss = c.isNumeric ? NaN : null;
      let coded = null;
      for (let i = 0; i < c.values.length; i++) {
        const v = c.values[i];
        if (v != null && set.has(v)) { if (!coded) coded = new Array(c.values.length); coded[i] = v; c.values[i] = miss; }
      }
      c.coded = coded;
    }

    // The stored codes back into the values.
    _mergeCodes(c) {
      if (!c.coded) return;
      const n = Math.min(c.coded.length, c.values.length);
      for (let i = 0; i < n; i++) if (c.coded[i] !== undefined) c.values[i] = c.coded[i];
      c.coded = null;
    }

    /* A cell's stored value (its code, when it holds one) and a column's
       stored values: what the grid shows and the files keep. */
    stored(row, key) { const c = this.col(key); return c ? storedOf(c, row) : undefined; }
    storedValues(key) { const c = this.col(key); return c ? (c.coded ? c.values.map((v, i) => (c.coded[i] !== undefined ? c.coded[i] : v)) : c.values.slice()) : []; }

    /* ---- the properties ----------------------------------------------------
       Each emits 'schema' (Column Info, the panels); a change of the missing
       value codes changes values, so it is a 'data' change too. */
    setMissingCodes(key, codes) {
      const c = this.col(key);
      if (!c) return;
      this._mergeCodes(c);
      c.missingCodes = normCodes(codes, c.isNumeric);
      this._splitCodes(c);
      this._changed('data', { column: c.id, codes: true });
      this.emit('schema', { info: c.id });
    }

    setValueLabels(key, labels) {
      const c = this.col(key);
      if (!c) return;
      c.valueLabels = normLabels(labels, c.isNumeric);
      this._changed('schema', { info: c.id });
    }

    setProfitMatrix(key, pm) {
      const c = this.col(key);
      if (!c) return;
      c.profitMatrix = normProfit(pm);
      this._changed('schema', { info: c.id });
    }

    setPreselectRole(key, role) {
      const c = this.col(key);
      if (!c) return;
      c.preselectRole = normRole(role);
      this._changed('schema', { info: c.id });
    }

    addColumn(spec, at) {
      const c = this._pushColumn(new Column({ ...spec, name: this.uniqueName(cleanName(spec.name) || 'Column') }), at);
      this._changed('schema', { added: c.id });
      return c;
    }

    removeColumn(key) {
      const i = this.colIndex(key);
      if (i < 0) return;
      const [c] = this.columns.splice(i, 1);
      this._changed('schema', { removed: c.id });
    }

    renameColumn(key, name) {
      const c = this.col(key);
      const nm = cleanName(name);
      if (!c || !nm || nm === c.name) return;
      const was = c.name;
      c.name = this.uniqueName(nm);
      for (const sc of this.scripts || []) renameInScript(sc, was, c.name);
      this._changed('schema', { renamed: c.id });
    }

    // The columns in the order of this list, which has them all. Whether that is another order.
    orderColumns(list) {
      if (list.every((c, i) => c === this.columns[i])) return false;
      this.columns = list;
      this._changed('schema', { reordered: true });
      return true;
    }

    // Columns to the place before the column `before` (null: to the end), in the order they stand in.
    moveColumns(keys, before = null) {
      const all = this.columns, set = new Set(keys.map((k) => this.col(k)).filter(Boolean));
      let k = before == null ? all.length : this.colIndex(before);
      while (k < all.length && set.has(all[k])) k++;
      const rest = all.filter((c) => !set.has(c)), at = k < all.length ? rest.indexOf(all[k]) : rest.length;
      return this.orderColumns([...rest.slice(0, at), ...all.filter((c) => set.has(c)), ...rest.slice(at)]);
    }

    /* Change a column's data type or modeling type. Numeric to character
       writes the numbers as text, dates and times as they are shown;
       character to numeric reads the numbers, or the dates or times where
       most of the texts are those, and leaves the rest missing (numbersOf;
       decimal, dates and times say how they are written). What numbersOf
       found comes back; where it finds two readings and no choice is given,
       the data type stays. asText(v) writes the numbers in another way. */
    setType(key, { dataType, modelingType, decimal = null, dates = null, times = null, asText = null } = {}) {
      const c = this.col(key);
      if (!c) return null;
      let found = null;
      if (dataType === 'numeric' && !c.isNumeric) {
        found = numbersOf(this.storedValues(c), { decimal, dates, times });
        if (found.either) dataType = null;
      }
      if (dataType && dataType !== c.dataType) {
        // the missing value codes and the labelled values change type with the cells (999 and "999", a date and how it is written)
        this._mergeCodes(c);
        let other;                    // a value of the old type as one of the new
        if (dataType === 'character') {
          const f = c.format, dated = f && /^date(time)?$/.test(f.kind) ? f.kind : null, timed = isTime(f);
          other = (v) => (Number.isNaN(v) ? null : asText ? asText(v) : dated ? formatDate(v, dated) : timed ? fmtTime(v, f).replace('−', '-') : String(v));
          c.values = c.values.map(other);
          c.format = null;
        } else {
          const wanted = new Set([...(c.missingCodes || []), ...Object.keys(c.valueLabels || {})]), read = new Map(), f = found.format;
          if (wanted.size) c.values.forEach((s, i) => { if (wanted.has(s)) read.set(s, found.values[i]); });
          other = (s) => (read.has(s) ? read.get(s) : f && /date/.test(f.kind) ? SM.readText.date(s) : isTime(f) ? SM.readText.time(s) : toNumber(s));
          c.values = found.values;
          c.format = f ? { ...f } : null;
        }
        const codes = c.missingCodes && c.missingCodes.map(other), labels = labelPairs(c).map(([v, text]) => [other(v), text]);
        c.dataType = dataType;
        c.valueOrder = null;
        if (dataType === 'character' && c.modelingType === 'continuous') c.modelingType = 'nominal';
        const num = dataType === 'numeric';
        c.missingCodes = normCodes(codes, num);
        c.valueLabels = normLabels(labels, num);
        if (c.profitMatrix) c.profitMatrix = null;       // its levels were the other type's
        this._splitCodes(c);
      }
      if (modelingType && MODELING.includes(modelingType)) {
        if (!(c.dataType === 'character' && modelingType === 'continuous')) c.modelingType = modelingType;
      }
      this._changed('schema', { retyped: c.id });
      return found;
    }

    /* ---- cells ------------------------------------------------------------ */
    value(row, key) { const c = this.col(key); return c ? c.values[row] : undefined; }

    /* A cell's new stored value: a missing value code is kept as the code
       and is missing to the analyses. */
    setCell(row, key, value, { silent = false } = {}) {
      const c = this.col(key);
      if (!c || row < 0 || row >= this.nrows) return;
      this.setRange(c, row, [value]);
      if (!silent) this._changed('data', { cells: [[row, c.id]] });
    }

    // The stored values of n cells of a column from row on, and new ones put there (without an event).
    storedRange(key, row, n) { const c = this.col(key); return c ? Array.from({ length: Math.max(0, Math.min(n, this.nrows - row)) }, (_, i) => storedOf(c, row + i)) : []; }
    setRange(key, row, values) {
      const c = this.col(key);
      if (!c || row < 0) return;
      const codes = c.missingCodes && c.missingCodes.length ? c.missingCodes : null, none = c.isNumeric ? NaN : null;
      const n = Math.min(values.length, this.nrows - row);
      for (let i = 0; i < n; i++) {
        let v = c.isNumeric ? toNumber(values[i]) : isMissing(values[i]) ? null : String(values[i]);
        if (c.coded) c.coded[row + i] = undefined;
        if (codes && v != null && codes.includes(v)) {
          if (!c.coded) c.coded = new Array(this.nrows);
          c.coded[row + i] = v;
          v = none;
        }
        c.values[row + i] = v;
      }
    }

    setValues(key, values) {
      const c = this.col(key);
      if (!c) return;
      c.values = c.isNumeric ? Array.from(values, toNumber) : Array.from(values, (v) => (isMissing(v) ? null : String(v)));
      if (c.values.length !== this.nrows) c.values.length = this.nrows;
      c.coded = null;
      this._splitCodes(c);
      this._changed('data', { column: c.id });
    }

    /* The distinct non-missing values in display order: the column's value
       order if it has one, else ascending numbers or natural text order. */
    levels(key) {
      const c = this.col(key);
      if (!c) return [];
      const seen = new Set();
      for (const v of c.values) if (!isMissing(v)) seen.add(v);
      let lv = Array.from(seen);
      if (c.valueOrder) {
        const order = c.valueOrder.filter((v) => seen.has(v));
        const rest = lv.filter((v) => !c.valueOrder.includes(v));
        lv = order.concat(sortLevels(rest, c.isNumeric));
      } else lv = sortLevels(lv, c.isNumeric);
      return lv;
    }

    /* ---- rows ------------------------------------------------------------- */
    _resizeStates(n) {
      const grow = (Arr, old, fill) => { const a = new Arr(n); a.set(old.subarray(0, Math.min(n, old.length))); if (fill) a.fill(fill, Math.min(n, old.length)); return a; };
      this.state = grow(Uint8Array, this.state, 0);
      this.color = grow(Int16Array, this.color, -1);
      this.marker = grow(Int8Array, this.marker, -1);
    }

    addRows(count = 1, at = this.nrows) {
      count = Math.max(0, count | 0);
      if (!count) return;
      at = Math.max(0, Math.min(at, this.nrows));
      for (const c of this.columns) {
        // the new cells by a loop, in the same array: spread into splice, some 125,000 run past the stack
        const v = c.values, tail = v.splice(at), fill = c.isNumeric ? NaN : null;
        for (let k = 0; k < count; k++) v.push(fill);
        for (const x of tail) v.push(x);
        if (c.coded) c.coded = [...c.coded.slice(0, at), ...new Array(count), ...c.coded.slice(at)];
      }
      const n = this.nrows + count;
      const move = (Arr, old, fill) => { const a = new Arr(n); a.set(old.subarray(0, at)); a.fill(fill, at, at + count); a.set(old.subarray(at), at + count); return a; };
      this.state = move(Uint8Array, this.state, 0);
      this.color = move(Int16Array, this.color, -1);
      this.marker = move(Int8Array, this.marker, -1);
      if (this._rowIds) { const ids = move(Uint32Array, this._rowIds, 0); this._giveIds(ids, at, at + count); this._rowIds = ids; }
      this.nrows = n;
      this._changed('data', { rowsAdded: [at, count] });
    }

    deleteRows(rows) {
      const drop = new Uint8Array(this.nrows);
      for (const r of rows) if (r >= 0 && r < this.nrows) drop[r] = 1;
      const keep = [];
      for (let i = 0; i < this.nrows; i++) if (!drop[i]) keep.push(i);
      this._reorder(keep);
      this._changed('data', { rowsDeleted: rows.length });
    }

    /* Rows in a new order (a permutation, or a subset): values and row
       states travel together. */
    _reorder(order) {
      for (const c of this.columns) {
        c.values = order.map((i) => c.values[i]);
        if (c.coded) { const k = order.map((i) => c.coded[i]); c.coded = k.some((v) => v !== undefined) ? k : null; }
      }
      const pick = (Arr, old) => { const a = new Arr(order.length); for (let k = 0; k < order.length; k++) a[k] = old[order[k]]; return a; };
      this.state = pick(Uint8Array, this.state);
      this.color = pick(Int16Array, this.color);
      this.marker = pick(Int8Array, this.marker);
      if (this._rowIds) this._rowIds = pick(Uint32Array, this._rowIds);
      this.nrows = order.length;
    }

    /* Which row is which: a number for each row, in the order they stand,
       that the row keeps as long as the table is open, wherever a sort, rows
       added and deleted, or Undo put it. A new list whenever they change,
       never a changed one: who keeps the list of a moment (a report, while
       Python works it out and for as long as it is looked at) can ask later
       where its rows are. */
    get rowIds() {
      if (!this._rowIds) { const ids = new Uint32Array(this.nrows); this._giveIds(ids, 0, ids.length); this._rowIds = ids; }
      return this._rowIds;
    }
    _giveIds(ids, from, to) { for (let r = from; r < to; r++) ids[r] = this._idsGiven++; }

    /* Where the rows are now that were numbered as in ids (rowIds, then):
       null where every one is where it was (there may be more after them),
       else a list with the place of row r of then at r, -1 for a row deleted
       since. The rows added since come after them, the oldest first: every
       row of now has a number among those of then, too. */
    placesSince(ids) {
      const now = this.rowIds;
      if (!ids || ids === now) return null;
      const known = this._places;
      if (known && known.ids === ids && known.now === now) return known.to;
      let same = 0;
      while (same < ids.length && ids[same] === now[same]) same++;
      let to = null;
      if (same < ids.length) {
        const place = new Int32Array(this._idsGiven).fill(-1);
        now.forEach((id, r) => { place[id] = r; });
        const old = Int32Array.from(ids, (id) => place[id]);
        for (const id of ids) place[id] = -1;
        const added = place.filter((r) => r >= 0);
        to = new Int32Array(old.length + added.length);
        to.set(old);
        to.set(added, old.length);
      }
      this._places = { ids, now, to };
      return to;
    }

    /* These rows, numbered as in ids, where they are now, without the deleted. */
    placed(ids, rows) {
      const to = this.placesSince(ids);
      return to ? Array.from(rows, (r) => to[r]).filter((r) => r >= 0) : rows;
    }

    /* The table as it was numbered then: a copy, for a question to Python
       about its rows. A row deleted since is there, and empty. */
    asNumbered(ids) {
      const to = this.placesSince(ids);
      return this.subset(to ? Array.from(to) : Array.from(ids, (_, r) => r), null, this.name);
    }

    /* The row states by the numbers of then, for a graph that was drawn with
       them: the table itself while the rows have their places, else what a
       graph reads of it (nrows, state, color, marker, labelColumn). */
    statesAsNumbered(ids) {
      const to = this.placesSince(ids);
      if (!to) return this;
      const n = to.length, state = new Uint8Array(n), color = new Int16Array(n).fill(-1), marker = new Int8Array(n).fill(-1);
      to.forEach((at, r) => { if (at >= 0) { state[r] = this.state[at]; color[r] = this.color[at]; marker[r] = this.marker[at]; } });
      const lab = this.labelColumn();
      const label = lab && Object.create(lab, { values: { value: Array.from(to, (at) => lab.values[at]) } });
      return { nrows: n, state, color, marker, labelColumn: () => label };
    }

    /* Sort by one or more columns: [{ col, desc }]. Missing values last. */
    sortBy(keys) {
      const cols = keys.map((k) => ({ c: this.col(k.col), desc: !!k.desc })).filter((k) => k.c);
      if (!cols.length) return;
      const rank = cols.map(({ c }) => {
        if (c.isNumeric && !c.isCategorical) return null;
        const lv = this.levels(c);
        const m = new Map(lv.map((v, i) => [v, i]));
        return m;
      });
      const order = Array.from({ length: this.nrows }, (_, i) => i);
      order.sort((a, b) => {
        for (let k = 0; k < cols.length; k++) {
          const { c, desc } = cols[k];
          let x = c.values[a], y = c.values[b];
          const mx = isMissing(x), my = isMissing(y);
          if (mx || my) { if (mx && my) continue; return mx ? 1 : -1; }
          if (rank[k]) { x = rank[k].get(x); y = rank[k].get(y); }
          const d = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
          if (d) return desc ? -d : d;
        }
        return a - b;
      });
      this._reorder(order);
      this._changed('data', { sorted: true });
    }

    /* ---- row states ------------------------------------------------------ */
    has(row, flag) { return (this.state[row] & STATE_BIT[flag]) !== 0; }

    setState(rows, flag, on, { exclusive = false } = {}) {
      const bit = STATE_BIT[flag];
      if (exclusive) for (let i = 0; i < this.nrows; i++) this.state[i] &= ~bit;
      for (const r of rows) if (r >= 0 && r < this.nrows) { if (on) this.state[r] |= bit; else this.state[r] &= ~bit; }
      this.emit('rowstate', { kind: flag });
    }

    toggleState(rows, flag) {
      const bit = STATE_BIT[flag];
      for (const r of rows) if (r >= 0 && r < this.nrows) this.state[r] ^= bit;
      this.emit('rowstate', { kind: flag });
    }

    /* Select rows: mode 'replace' (default), 'add', 'toggle' or 'remove'. */
    select(rows, mode = 'replace') {
      if (mode === 'replace') this.setState(rows, 'selected', true, { exclusive: true });
      else if (mode === 'add') this.setState(rows, 'selected', true);
      else if (mode === 'remove') this.setState(rows, 'selected', false);
      else this.toggleState(rows, 'selected');
    }

    rowsWith(flag, on = true) {
      const bit = STATE_BIT[flag];
      const out = [];
      for (let i = 0; i < this.nrows; i++) if (((this.state[i] & bit) !== 0) === on) out.push(i);
      return out;
    }

    selectedRows() { return this.rowsWith('selected'); }

    /* The rows an analysis uses: not excluded. */
    includedRows() { return this.rowsWith('excluded', false); }

    counts() {
      let s = 0, e = 0, h = 0, l = 0;
      for (let i = 0; i < this.nrows; i++) {
        const v = this.state[i];
        if (v & SELECTED) s++;
        if (v & EXCLUDED) e++;
        if (v & HIDDEN) h++;
        if (v & LABELED) l++;
      }
      return { all: this.nrows, selected: s, excluded: e, hidden: h, labeled: l };
    }

    setColor(rows, color) { for (const r of rows) this.color[r] = color; this.emit('rowstate', { kind: 'color' }); }
    setMarker(rows, marker) { for (const r of rows) this.marker[r] = marker; this.emit('rowstate', { kind: 'marker' }); }

    clearRowStates() {
      this.state.fill(0);
      this.color.fill(-1);
      this.marker.fill(-1);
      this.emit('rowstate', { kind: 'all' });
    }

    labelColumn() { return this.columns.find((c) => c.role === 'label') || null; }

    /* ---- undo: a copy of everything, and putting it back ----------------- */
    snapshot() {
      return {
        nrows: this.nrows, name: this.name, notes: this.notes, source: this.source, origin: this.origin,
        columns: this.columns.map((c) => ({ id: c.id, name: c.name, dataType: c.dataType, width: c.width, ...propsOf(c), values: c.values.slice(), coded: c.coded ? c.coded.slice() : null })),
        state: this.state.slice(), color: this.color.slice(), marker: this.marker.slice(),
        rowIds: this.rowIds, of: this.id,        // (the rows are these ones again when it is put back)
        scripts: copyScripts(this.scripts),
      };
    }

    restore(s) {
      const byId = new Map(this.columns.map((c) => [c.id, c]));
      this.columns = s.columns.map((spec) => {
        // Keep the Column objects that still exist, so that references to them stay good.
        // (a width set since stays: Undo takes back what was done to the data)
        const old = byId.get(spec.id), c = old || new Column(spec);
        Object.assign(c, { ...spec, width: old ? old.width : normWidth(spec.width), values: spec.values.slice(), coded: spec.coded ? spec.coded.slice() : null, valueLabels: copyLabels(spec.valueLabels), profitMatrix: copyProfit(spec.profitMatrix), missingCodes: spec.missingCodes ? spec.missingCodes.slice() : null });
        return c;
      });
      this.nrows = s.nrows;
      this.name = s.name;
      this.notes = s.notes || '';
      this.source = s.source || '';
      this.origin = s.origin || null;
      if (s.scripts) this.scripts = copyScripts(s.scripts);
      this.state = s.state.slice();
      this.color = s.color.slice();
      this.marker = s.marker.slice();
      this._rowIds = s.of === this.id && s.rowIds ? s.rowIds : null;       // (else they are rows it has not had)
      this._changed('schema', { restored: true });
      this.emit('rowstate', { kind: 'all' });
    }

    /* What a table has besides its cells, for a step of Undo that needs no
       copy of them: the name, the order of the columns and, of each, what a
       change of its looks and its use sets. (Not the names of the columns,
       which formulas and scripts follow, nor the data types, formulas and missing
       value codes, which go with the cells.) */
    outline() {
      return { name: this.name, columns: this.columns.map((c) => { const { formula, missingCodes, ...rest } = propsOf(c); return { id: c.id, ...rest }; }) };
    }

    setOutline(o) {
      const at = new Map(o.columns.map((s, i) => [s.id, i]));
      for (const s of o.columns) { const c = this.col(s.id); if (c) Object.assign(c, { ...s, valueLabels: copyLabels(s.valueLabels), profitMatrix: copyProfit(s.profitMatrix) }); }
      this.columns = this.columns.map((c, i) => [at.has(c.id) ? at.get(c.id) : i, c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      this._changed('schema', { outline: true });
    }

    /* ---- a new reading of the table's file in place of its cells ----------
       (smui-import.js, Read the File Again). What was done to the table since
       the first reading stays where it still applies; origin.as, which the
       reading makes, has what each column was read as: { name, key, look,
       notes } by the column's id.
         A column of the file is the column it was, under the name it has now,
       so that the reports made of it find it. Read as it was the first time
       (key: its data type and kind of format), it keeps what was set on it:
       its data type and every property (its format unless that is still the
       one it was read with, look: times that have seconds now show them);
       read as something else, it is what the new reading makes of it.
         Columns with a formula stay while the columns they use do, for
       SM.formula.recalc to fill. When the rows that were there are the same
       and the others came after them (grown), the row states stay too, and so
       do columns that were filled by hand.
         The order of the columns stays, a new one after the one it follows in
       the file; the notes stay when they were changed.

       mergeOf says what comes of it and changes nothing: { columns, their
       specs; gone, the names of the columns that go; grown; notes; as; own,
       whether anything of this table's own is in it }. */
    mergeOf(other) {
      const as = (this.origin && this.origin.as) || new Map(), asNew = (other.origin && other.origin.as) || new Map();
      const was = new Map();             // the name a column was read under (or has, when it was made here) -> the column
      for (const c of this.columns) if (as.has(c.id)) was.set(as.get(c.id).name, c);
      for (const c of this.columns) if (!as.has(c.id) && !was.has(c.name)) was.set(c.name, c);
      const kept = new Map(), specOf = new Map(), asOut = new Map(), alike = [];
      let own = false;
      for (const n of other.columns) {
        const c = was.get(n.name), q = asNew.get(n.id) || null;
        const plain = { id: n.id, name: n.name, dataType: n.dataType, ...propsOf(n), values: n.values.slice(), coded: null };
        if (!c) { specOf.set(n, plain); asOut.set(n.id, q); continue; }
        const r = as.get(c.id) || null;
        if (c.formula) { specOf.set(n, null); if (r) asOut.set(c.id, r); continue; }      // (a formula written into it stands)
        let spec = { ...plain, id: c.id, name: c.name, width: c.width };
        if (r && q && r.key === q.key) {
          if (c.dataType !== n.dataType) {
            // its data type was changed: the new cells are changed the same way
            const one = new Table({ columns: [{ ...plain, id: undefined }] });
            one.setType(one.columns[0], { dataType: c.dataType });
            const o = one.columns[0];
            if (o.dataType === c.dataType) spec = { ...spec, dataType: o.dataType, values: o.values };
          }
          if (spec.dataType === c.dataType) {
            Object.assign(spec, propsOf(c), { notes: c.notes !== r.notes ? c.notes : n.notes });
            if (n.format && c.dataType === n.dataType && r.look && r.look === JSON.stringify(c.format)) spec.format = { ...n.format };
            alike.push([c, spec]);
          }
        }
        if (c.name !== n.name || JSON.stringify([spec.dataType, propsOf(spec)]) !== JSON.stringify([n.dataType, propsOf(n)])) own = true;
        kept.set(c, spec);
        specOf.set(n, spec);
        asOut.set(c.id, q);
      }
      const same = (a, b) => a === b || (a == null && b == null) || (Number.isNaN(a) && Number.isNaN(b));
      const grown = this.nrows > 0 && other.nrows >= this.nrows && alike.length > 0
        && alike.every(([c, spec]) => { for (let i = 0; i < this.nrows; i++) if (!same(storedOf(c, i), spec.values[i])) return false; return true; });
      for (const [, spec] of alike) {
        if (!spec.missingCodes) continue;
        const col = new Column(spec);
        this._splitCodes(col);
        spec.coded = col.coded;
      }
      // the columns that are not the file's
      const blank = (c) => ({ id: c.id, name: c.name, dataType: c.dataType, width: c.width, ...propsOf(c), values: new Array(other.nrows).fill(c.isNumeric ? NaN : null), coded: null });
      if (grown) {
        for (const c of this.columns) {
          if (kept.has(c) || c.formula) continue;
          const spec = blank(c);
          for (let i = 0; i < this.nrows; i++) spec.values[i] = c.values[i];
          if (c.coded) spec.coded = c.coded.slice();
          kept.set(c, spec);
          own = true;
        }
      }
      let made = this.columns.filter((c) => c.formula);
      for (let k = -1; k !== made.length;) {
        k = made.length;
        const ids = new Set([...Array.from(kept.keys(), (c) => c.id), ...made.map((c) => c.id)]);
        made = made.filter((c) => (c.formula.refs || []).every((id) => ids.has(id)));
      }
      for (const c of made) { kept.set(c, blank(c)); own = true; }
      // in the order this table has them; a new one after the one it follows in the file
      const columns = this.columns.filter((c) => kept.has(c)).map((c) => kept.get(c));
      const names = new Set(columns.map((s) => s.name));
      let at = -1;
      for (const n of other.columns) {
        const spec = specOf.get(n);
        if (!spec) continue;             // (its place is a formula's)
        const i = columns.indexOf(spec);
        if (i >= 0) { if (i < at) own = true; at = i; continue; }
        for (let k = 2, base = spec.name; names.has(spec.name); k++) spec.name = `${base} ${k}`;
        names.add(spec.name);
        columns.splice(++at, 0, spec);
      }
      const states = grown && (this.state.some((v) => v & ~SELECTED) || this.color.some((v) => v >= 0) || this.marker.some((v) => v >= 0));
      const noted = !!this.origin && this.notes !== (this.origin.notes || '');
      return {
        columns, grown, as: asOut, own: own || states || noted, notes: noted ? this.notes : other.notes,
        gone: this.columns.filter((c) => !kept.has(c)).map((c) => c.name),
      };
    }

    takeFrom(other) {
      const m = this.mergeOf(other), n = other.nrows;
      const state = new Uint8Array(n), color = new Int16Array(n).fill(-1), marker = new Int8Array(n).fill(-1);
      let rowIds = null;
      if (m.grown) {
        state.set(this.state); color.set(this.color); marker.set(this.marker);
        rowIds = new Uint32Array(n);
        rowIds.set(this.rowIds);
        this._giveIds(rowIds, this.nrows, n);
      }
      this.restore({ nrows: n, name: this.name, notes: m.notes, source: other.source, origin: { ...other.origin, as: m.as }, columns: m.columns, state, color, marker, rowIds, of: this.id, scripts: this.scripts });
      return m;
    }

    /* ---- copies, subsets, serialisation --------------------------------- */
    subset(rows, colKeys, name) {
      const cols = (colKeys ? colKeys.map((k) => this.col(k)).filter(Boolean) : this.columns);
      const t = new Table({
        name: name || `${this.name} subset`,
        columns: cols.map((c) => ({ ...c, id: undefined, values: rows.map((r) => (r < 0 ? null : storedOf(c, r))), valueOrder: c.valueOrder, preselectRole: c.preselectRole })),
      });
      for (let k = 0; k < rows.length; k++) if (rows[k] >= 0) { t.color[k] = this.color[rows[k]]; t.marker[k] = this.marker[rows[k]]; }
      return t;
    }

    toJSON() {
      return {
        format: 'smui-table', version: 1, name: this.name, notes: this.notes, source: this.source,
        columns: this.columns.map((c) => {
          const out = {
            name: c.name, dataType: c.dataType, modelingType: c.modelingType, format: c.format,
            valueOrder: c.valueOrder, formula: c.formula, notes: c.notes, role: c.role, specLimits: c.specLimits,
            // the stored values: a missing value code as the code
            values: c.isNumeric ? c.values.map((v, i) => { const s = c.coded && c.coded[i] !== undefined ? c.coded[i] : v; return Number.isNaN(s) ? null : s; }) : (c.coded ? c.values.map((v, i) => storedOf(c, i)) : c.values),
          };
          if (c.missingCodes) out.missingCodes = c.missingCodes.slice();
          if (c.valueLabels) out.valueLabels = Object.fromEntries(Object.keys(c.valueLabels).map((k) => [k, c.valueLabels[k]]));
          if (c.profitMatrix) out.profitMatrix = copyProfit(c.profitMatrix);
          if (c.preselectRole) out.preselectRole = c.preselectRole;
          if (c.width) out.width = c.width;
          return out;
        }),
        rowStates: Array.from(this.state), colors: Array.from(this.color), markers: Array.from(this.marker),
        ...(this.scripts && this.scripts.length ? { scripts: copyScripts(this.scripts) } : {}),
      };
    }

    /* The scripts changed (saved, renamed, deleted): the Table panel shows
       them; no analysis uses them, so no data event. */
    setScripts(list) {
      this.scripts = normScripts(list);
      this.version++;
      this.emit('schema', { scripts: true });
    }

    static fromJSON(j) {
      if (!j || j.format !== 'smui-table' || !Array.isArray(j.columns)) throw new Error('not a table saved by this page');
      const t = new Table({
        name: j.name, notes: j.notes, source: j.source, scripts: j.scripts,
        // (a file's columns get ids of this page: one from a file is not trusted, and none is saved)
        columns: j.columns.map((c) => ({ ...c, id: undefined, values: (c.values || []).map((v) => (v == null && c.dataType !== 'character' ? NaN : v)) })),
      });
      const copy = (dst, src) => { if (Array.isArray(src)) for (let i = 0; i < Math.min(dst.length, src.length); i++) dst[i] = src[i]; };
      copy(t.state, j.rowStates); copy(t.color, j.colors); copy(t.marker, j.markers);
      return t;
    }

    _changed(kind, detail) {
      changes++;
      this.version++;
      // Saving a column (residuals, a formula) leaves every earlier result
      // valid, so caches keyed by dataVersion survive it.
      if (!(detail && detail.added)) this.dataVersion++;
      this.emit(kind, detail);
      if (kind !== 'data') this.emit('data', { schema: true, ...detail });
    }
  }

  function toNumber(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    const s = String(v).trim();
    if (s === '' || s === '.' || /^(na|nan|null|missing)$/i.test(s)) return NaN;
    if (/^[-+]?inf(inity)?$/i.test(s)) return s.startsWith('-') ? -Infinity : Infinity;
    const x = Number(s.replace(/−/g, '-'));
    return Number.isNaN(x) ? NaN : x;
  }

  /* A text column's cells as numbers, or as dates or times where most of
     them are those (SM.readText.column): { values, format, left, order,
     decimal }, left the number of cells that hold a text and no number,
     which are missing; { either, of, sample } where they can be read in two
     ways (01/02/2025; 1,234; 1:10) and neither decimal, dates nor times
     says which. */
  function numbersOf(texts, { decimal = null, dates = null, times = null } = {}) {
    const got = SM.readText ? SM.readText.column(texts, { decimal, dates, times, loose: true }) : null;
    if (got) return got;
    const values = texts.map(toNumber);
    let left = 0;
    values.forEach((x, i) => { if (Number.isNaN(x) && !isMissing(texts[i])) left++; });
    return { values, format: null, left, order: null, decimal: 'point' };
  }

  function sortLevels(lv, numeric) {
    return numeric ? lv.slice().sort((a, b) => a - b) : lv.slice().sort((a, b) => collator.compare(String(a), String(b)));
  }

  /* ---- Missing Value Codes in the code a report shows ---------------------
     The code reads the table's CSV, which keeps a code as it is stored (999),
     as File > Export CSV writes it; the analyses took it for missing. So
     after the line that reads the CSV (and the lines that turn dates and
     times back into numbers) the code gets a line per coded column it uses:
       df["x"] = df["x"].mask(df["x"].isin([999]))   # 999 is a missing value code of x
     A date or a time that no such line makes a number of (the code keeps the
     text, or makes dates of it itself further down) is text at that place.
     codedResult() does it to every snippet of an engine result, in place. */
  const PY_READ = /^df = pd\.read_csv\(/;
  const PY_DATE = /^df\[.*\] = (?:\(+pd\.to_datetime\(|pd\.to_timedelta\()/;
  const isTimed = (c) => c.isNumeric && (isDate(c.format) || isTime(c.format));
  const codeText = (c, v) => (typeof v !== 'number' ? JSON.stringify(v) : isTimed(c) ? (isTime(c.format) ? timeText(v) : dateText(v, c.format.kind)) : String(v));

  // (a name in a comment: its line breaks would end the comment, and a name comes from a file)
  const inComment = (x) => String(x).replace(/[\r\n]+/g, ' ');

  function codedLine(c, asText) {
    const q = JSON.stringify(c.name);
    const codes = c.missingCodes;
    const say = codes.map((v) => codeText(c, v)).join(', ');
    return `df[${q}] = df[${q}].mask(df[${q}].isin([${codes.map((v) => pyLit(asText ? codeText(c, v) : v)).join(', ')}]))   # ${inComment(say)} ${codes.length > 1 ? 'are missing value codes' : 'is a missing value code'} of ${inComment(c.name)} (Column Info): missing here, as in the page`;
  }

  // a name as Python's json.dumps writes it (non-ASCII escaped), and as JSON.stringify does
  const nameForms = (name) => [...new Set([JSON.stringify(name), pyJson(name)])];

  function codedCode(text, table) {
    if (typeof text !== 'string' || !table || !Array.isArray(table.columns) || !text.includes('pd.read_csv(')) return text;
    const need = table.columns.filter((c) => {
      if (!c.missingCodes || !c.missingCodes.length) return false;
      const forms = nameForms(c.name);
      if (!forms.some((f) => text.includes(f)) && !text.includes(`'${c.name}'`)) return false;
      return !forms.some((f) => text.includes(`df[${f}] = df[${f}].mask(`));
    });
    if (!need.length) return text;
    const lines = text.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      out.push(lines[i]);
      if (!PY_READ.test(lines[i])) continue;
      const read = [];
      while (i + 1 < lines.length && PY_DATE.test(lines[i + 1])) { read.push(lines[++i]); out.push(lines[i]); }
      for (const c of need) out.push(codedLine(c, isTimed(c) && !nameForms(c.name).some((f) => read.some((line) => line.startsWith(`df[${f}] = `)))));
    }
    return out.join('\n');
  }

  function codedResult(obj, table, depth = 0) {
    if (!table || depth > 6 || !table.columns.some((c) => c.missingCodes)) return obj;
    if (Array.isArray(obj)) { for (let i = 0; i < obj.length; i++) { const v = obj[i]; if (typeof v === 'string') { if (v.includes('pd.read_csv(')) obj[i] = codedCode(v, table); } else if (v && typeof v === 'object') codedResult(v, table, depth + 1); } }
    else if (obj && typeof obj === 'object') { for (const k of Object.keys(obj)) { const v = obj[k]; if (typeof v === 'string') { if (v.includes('pd.read_csv(')) obj[k] = codedCode(v, table); } else if (v && typeof v === 'object') codedResult(v, table, depth + 1); } }
    return obj;
  }

  /* Columns as the engine sends them (JSON, where a missing number is null)
     as the page keeps them: a missing number is NaN. */
  const fromEngine = (columns) => columns.map((c) => ({ ...c, values: c.values.map((v) => (v == null && c.dataType === 'numeric' ? NaN : v)) }));

  SM.Table = Table;
  SM.Column = Column;
  SM.table = Object.freeze({
    isMissing, toNumber, numbersOf, sortLevels, MODELING, STATE_BIT, collator, changes: () => changes,
    // column properties (see the head of the file)
    storedOf, labelOf, labelPairs, normCodes, normLabels, normProfit, profitFor, profitAligned, ROLES, UNDECIDED, codedCode, codedResult, cleanName,
    normScripts, SCRIPT_KINDS, fromEngine,
  });
}(typeof self !== 'undefined' ? self : this));
