/* ==========================================================================
   FACSIMILE.HTML: RUNS BESIDE ONE ANOTHER, THE RULES

   What a run is called, what is read off it, and how results that came from
   somewhere else are read:

     nearest, caseName, fileStem   the scenario a set of settings is, or is
                                   nearest to, and the name made of it
     figuresOf, valueAt, fallsTo   the start, the end and the extremes of a
                                   series; its value at a time; when it is
                                   down to a share of its highest
     settles                       from which tolerance on a figure stays
                                   where it is
     parseValues                   the values of a sweep, as they are typed
     readTable, fromRows, fromBook a table of results: FACSIMILE's print
                                   streams, a CSV, the rows of a sheet, the
                                   sheets of a workbook
     runsFrom                      runs of such tables, tables of the same
                                   times being one run

   No page in here: facsimile-ui.js and facsimile-ui-compare.js use it, and
   Node runs its test. One global, FacsimileRuns.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.FacsimileRuns = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const YEAR_S = 365.25 * 86400;

  /* ------------------------------------------------------------------------
     What a case is called
     ------------------------------------------------------------------------ */

  /**
   * Whether a compiled setting is what a preset wants. A table's name or an
   * expression is compared as it is written; a number as a number, so that 1
   * and 1.0 are the same setting.
   */
  function sameSetting(setting, want) {
    if (typeof want === 'string' && !Number.isFinite(Number(want))) {
      return String(setting.expr).trim() === want.trim();
    }
    return Number(setting.value) === Number(want);
  }

  /** The settings a preset gives another value: [[name, as the text has it]], or null where the text lacks one. */
  function changesFrom(preset, byName) {
    const changes = [];
    for (const [name, want] of Object.entries(preset.settings)) {
      const s = byName.get(name);
      if (!s) return null;
      if (!sameSetting(s, want)) changes.push([name, String(s.expr).trim()]);
    }
    return changes;
  }

  /** Changes past which a case is no longer usefully said to be another with something altered. */
  const FEW = 4;

  /**
   * The preset that settings are, or are nearest to.
   *
   * `based` is the one the reader started from: it is preferred while only a
   * few of its settings have been altered, though another may by then be
   * nearer, because "13g with DOSERI 100" is what they did.
   *
   * @returns {{preset, changes}|null} null where no preset's settings are all there
   */
  function nearest(settings, presets, based) {
    const byName = new Map((settings || []).map((s) => [s.name, s]));
    let best = null, own = null;
    for (const preset of presets) {
      const changes = changesFrom(preset, byName);
      if (!changes) continue;
      if (!best || changes.length < best.changes.length) best = { preset, changes };
      if (preset.id === based) own = { preset, changes };
    }
    if (best && best.changes.length && own && own.changes.length <= FEW) return own;
    return best;
  }

  /**
   * The name of a case: "13g", "13g with DOSERI 100", "13g with 6 settings changed".
   *
   * @param {{preset, changes}|null} near  what `nearest` said
   * @param {object} [more]  edited: the model itself is not the built-in one;
   *   source: what a model of one's own is called, its file's name
   */
  function caseName(near, { edited = false, source = '' } = {}) {
    if (!near) return source || 'own model';
    const { preset, changes } = near;
    const with_ = !changes.length ? ''
      : changes.length <= FEW ? ` with ${changes.map(([name, value]) => `${name} ${value}`).join(', ')}`
        : ` with ${changes.length} settings changed`;
    return `${preset.id}${with_}${edited ? ', model edited' : ''}`;
  }

  /** A name as part of a file's: letters, digits, dots and dashes, a few words of it. */
  function fileStem(name) {
    const s = String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ with /g, '_').replace(/, model edited$/, '_edited').replace(/[^A-Za-z0-9._+-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
    return s.slice(0, 80).replace(/[-.]+$/, '') || 'run';
  }

  /* ------------------------------------------------------------------------
     What is read off a series
     ------------------------------------------------------------------------ */

  /** The start, the end and the extremes of a series, and when the extremes were first there; null for a series of no numbers. */
  function figuresOf(t, y) {
    let out = null;
    for (let i = 0; i < y.length; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      if (!out) out = { start: v, end: v, max: v, tmax: t[i], min: v, tmin: t[i] };
      out.end = v;
      if (v > out.max) { out.max = v; out.tmax = t[i]; }
      if (v < out.min) { out.min = v; out.tmin = t[i]; }
    }
    return out;
  }

  /**
   * The slope of a series at one of its points, for the curve between them:
   * the mean of the slopes on either side, weighted as Fritsch and Carlson
   * do, and nought where the series turns, so that the curve never goes past
   * its points.
   */
  function slopeAt(t, y, k) {
    const last = t.length - 1;
    const after = k < last ? (y[k + 1] - y[k]) / (t[k + 1] - t[k]) : NaN;
    const before = k > 0 ? (y[k] - y[k - 1]) / (t[k] - t[k - 1]) : NaN;
    if (!Number.isFinite(before)) return after;
    if (!Number.isFinite(after)) return before;
    if (before * after <= 0) return 0;
    const h0 = t[k] - t[k - 1], h1 = t[k + 1] - t[k];
    return 3 * (h0 + h1) / ((2 * h1 + h0) / before + (h1 + 2 * h0) / after);
  }

  /** A series at a time, by the curve through its points; NaN outside them. */
  function valueAt(t, y, at) {
    const n = t.length;
    if (!n || !(at >= t[0]) || !(at <= t[n - 1])) return NaN;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t[mid] <= at) lo = mid; else hi = mid - 1; }
    if (lo === n - 1 || t[lo] === at) return y[lo];
    const h = t[lo + 1] - t[lo], x = (at - t[lo]) / h;
    return y[lo] + (y[lo + 1] - y[lo]) * x * x * (3 - 2 * x)
      + h * x * (1 - x) * ((1 - x) * slopeAt(t, y, lo) - x * slopeAt(t, y, lo + 1));
  }

  /** When a series is first down to a share of its highest, after it was there; NaN if it never is. */
  function fallsTo(t, y, share) {
    const f = figuresOf(t, y);
    if (!f || !(f.max > 0)) return NaN;
    const level = f.max * share;
    let k = 0;
    while (t[k] < f.tmax) k++;
    for (; k < y.length; k++) {
      if (!(y[k] <= level)) continue;
      const a = y[k - 1];
      return k && a > y[k] ? t[k - 1] + (t[k] - t[k - 1]) * (a - level) / (a - y[k]) : t[k];
    }
    return NaN;
  }

  /**
   * One figure of a case solved more and more closely, the loosest first:
   * from which of the runs on it stays where the closest puts it.
   *
   * { from } the first run from which every one is within `within` of the
   * last, as a share of the larger of the two; -1 where not even the last
   * but one is, and what the figure is cannot then be said. { off } how far
   * the last but one is from the last. { gone } whether there is as good as
   * none of it in every run, `nought` being what counts as none. Null where
   * the last two do not both have the figure.
   */
  function settles(values, { nought = 0, within = 0.01 } = {}) {
    const n = values.length;
    const last = values[n - 1];
    if (n < 2 || !Number.isFinite(last) || !Number.isFinite(values[n - 2])) return null;
    const off = (v) => {
      const most = Math.max(Math.abs(v), Math.abs(last));
      return most <= nought || v === last ? 0 : Math.abs(v - last) / most;
    };
    let from = n - 1;
    while (from > 0 && off(values[from - 1]) <= within) from -= 1;
    return { from: from === n - 1 ? -1 : from, off: off(values[n - 2]), gone: values.every((v) => Math.abs(v) <= nought) };
  }

  /** Times that several runs can be written at side by side: nought, then `n` evenly in the logarithm from `from` to the longest run's end. */
  function commonTimes(runs, n = 400, from = 3.6) {
    const end = runs.reduce((a, r) => Math.max(a, r.t[r.t.length - 1] || 0), 0);
    if (!(end > 0)) return [0];
    const a = Math.log(Math.min(from, end / 10)), b = Math.log(end);
    return [0, ...Array.from({ length: n }, (_, k) => (k === n - 1 ? end : Math.exp(a + (b - a) * k / (n - 1))))];
  }

  /* ------------------------------------------------------------------------
     The values of a sweep
     ------------------------------------------------------------------------ */

  /** More runs than this from one press is a slip of the keyboard. */
  const MOST = 60;

  /**
   * The values typed for a sweep: a list, and ranges in the form the model's
   * own <TIMES> takes, `10 .. 1000 log 5` and `0 .. 1 lin 6`.
   *
   * @param {string} text
   * @param {string[]} [names]  the tables a setting may name, when it names one
   * @returns {{values: string[], error: string}} the values as they are to be
   *   written into the model text, each once
   */
  function parseValues(text, names = null) {
    const fail = (error) => ({ values: [], error });
    const src = String(text || '').trim();
    if (!src) return fail(names ? `Name one or more of ${names.join(', ')}` : 'Type the values to run, such as 57, 100, 238 or 10 .. 1000 log 5');
    const out = [];
    const add = (v) => { if (!out.includes(v)) out.push(v); };
    const parts = src.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (names) {
        for (const word of part.split(/\s+/)) {
          const hit = names.find((n) => n.toLowerCase() === word.toLowerCase());
          if (!hit) return fail(`"${word}" is not one of ${names.join(', ')}`);
          add(hit);
        }
        continue;
      }
      const range = /^(\S+)\s*\.\.\s*(\S+)\s+(log|lin)\s+(\S+)$/i.exec(part);
      if (range) {
        const a = Number(range[1]), b = Number(range[2]), n = Number(range[4]);
        const log = range[3].toLowerCase() === 'log';
        if (!Number.isFinite(a) || !Number.isFinite(b)) return fail(`"${part}" has an end that is not a number`);
        if (!Number.isInteger(n) || n < 2) return fail(`"${part}" needs a count of two or more`);
        if (n > MOST) return fail(`"${part}" is ${n} runs; ${MOST} at a time is the most`);
        if (log && !(a > 0 && b > 0)) return fail(`"${part}" cannot be spaced by its logarithm: both ends must be above nought`);
        for (let k = 0; k < n; k++) {
          const f = k / (n - 1);
          const v = k === 0 ? a : k === n - 1 ? b : log ? Math.exp(Math.log(a) + f * (Math.log(b) - Math.log(a))) : a + f * (b - a);
          add(String(Number(v.toPrecision(4))));
        }
        continue;
      }
      if (part.includes('..')) return fail(`"${part}" is not a range: write it as 10 .. 1000 log 5, or lin for even steps`);
      for (const word of part.split(/\s+/)) {
        if (!Number.isFinite(Number(word))) return fail(`"${word}" is not a number`);
        add(word);
      }
    }
    if (out.length > MOST) return fail(`That is ${out.length} runs; ${MOST} at a time is the most`);
    return { values: out, error: '' };
  }

  /* ------------------------------------------------------------------------
     Results from somewhere else
     ------------------------------------------------------------------------ */

  /**
   * A number as such files write it: Fortran's D for the exponent, and the
   * exponent of three figures that has lost its letter, 1.2345-100.
   */
  function numberOf(cell, comma) {
    if (typeof cell === 'number') return cell;
    let s = String(cell === null || cell === undefined ? '' : cell).trim();
    if (!s) return NaN;
    if (comma) s = s.replace(',', '.');
    const v = Number(s.replace(/[dD]/, 'E'));
    if (Number.isFinite(v)) return v;
    const m = /^([+-]?\d*\.?\d+)([+-]\d{3})$/.exec(s);
    return m ? Number(`${m[1]}E${m[2]}`) : NaN;
  }

  /**
   * A column's heading as this page names the quantity: FACSIMILE prints a
   * derivative with a quote before it, and the study's workbooks call the
   * relative humidity RH and the time in years Time Y.
   */
  function nameOf(cell) {
    const s = String(cell === null || cell === undefined ? '' : cell).trim();
    // This page's own CSV: a species, apart from an output that may have its name.
    if (s.startsWith(STATE_TAG)) return s;
    const bare = s.replace(/\s*[([].*$/, '').trim();
    if (/^'[A-Za-z]/.test(bare)) return `d${bare.slice(1)}`;
    if (/^time\s*y$/i.test(bare)) return 'TIMY';
    if (/^time\s*h$/i.test(bare)) return 'TIMH';
    if (/^(time|tims|time\s*s)$/i.test(bare)) return 'TIMS';
    if (bare === 'RH') return 'H2ORH';
    return bare;
  }

  /** What a species' name starts with in a list where outputs are too, as facsimile-ui.js writes it. */
  const STATE_TAG = '[state] ';

  /** What one of the time columns is in, in seconds. */
  const CLOCKS = [['TIMS', 1], ['TIMH', 3600], ['TIMY', YEAR_S]];

  /**
   * Rows of cells, the first a heading, as columns by name.
   *
   * A heading is put to the column it stands over: the study's workbooks have
   * empty columns between groups. A name met twice keeps its first column. A
   * table is one run, whose time only goes on: where it goes back, as in a
   * file a second run was written after the first in, it is read to there.
   *
   * @returns {{t: Float64Array, columns: Map<string, Float64Array>, left: number}|null}
   *   the time in seconds, the other columns, and how many rows were left out
   *   after the time went back; null when there is no time in it
   */
  function fromRows(rows, comma = false) {
    // The heading: the first row with a time column in it.
    let head = -1, names = null;
    for (let i = 0; i < Math.min(rows.length, 60) && head < 0; i++) {
      const row = Array.from(rows[i] || [], nameOf);
      if (row.some((n) => CLOCKS.some(([c]) => c === n))) { head = i; names = row; }
    }
    if (head < 0) return null;
    const at = new Map();
    names.forEach((n, k) => { if (n && !at.has(n)) at.set(n, k); });
    // Seconds before hours before years: the first is the one written with the most of the clock.
    const [clock, unit] = CLOCKS.find(([c]) => at.has(c));
    const col = at.get(clock);
    const keep = [];
    let last = -Infinity, left = 0;
    for (let i = head + 1; i < rows.length; i++) {
      const v = rows[i] ? numberOf(rows[i][col], comma) : NaN;
      if (!Number.isFinite(v)) continue;
      if (left || v < last) { left += 1; continue; }
      keep.push(i);
      last = v;
    }
    if (keep.length < 2) return null;
    const columns = new Map();
    for (const [n, k] of at) {
      if (CLOCKS.some(([c]) => c === n)) continue;
      const y = Float64Array.from(keep, (i) => numberOf(rows[i][k], comma));
      if (y.some((v) => Number.isFinite(v))) columns.set(n, y);
    }
    return columns.size ? { t: Float64Array.from(keep, (i) => numberOf(rows[i][col], comma) * unit), columns, left } : null;
  }

  /** One line of a file of separated values, its quoted cells taken out of their quotes. */
  function cells(line, sep) {
    if (!line.includes('"')) return line.split(sep);
    const out = [];
    let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (line[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === sep) { out.push(cell); cell = ''; } else cell += c;
    }
    out.push(cell);
    return out;
  }

  /**
   * A text of results: separated by commas, semicolons, tabs or blanks, the
   * last being how FACSIMILE prints a stream. A file separated by semicolons
   * may have decimal commas. Null when there is no table with a time in it.
   */
  function readTable(text) {
    const lines = String(text).split(/\r\n|\r|\n/);
    const heading = (line, sep) => (sep ? cells(line, sep) : line.trim().split(/\s+/)).map(nameOf);
    for (let i = 0; i < Math.min(lines.length, 60); i++) {
      if (!/tim/i.test(lines[i])) continue;
      for (const sep of ['\t', ';', ',', '']) {
        if (sep && !lines[i].includes(sep)) continue;
        const names = heading(lines[i], sep);
        if (names.length < 2 || !names.some((n) => CLOCKS.some(([c]) => c === n))) continue;
        const rows = lines.slice(i).filter((l) => l.trim()).map((l) => (sep ? cells(l, sep) : l.trim().split(/\s+/)));
        return fromRows(rows, sep === ';');
      }
    }
    return null;
  }

  /** Whether a text is results and not a model: a model has its sections. */
  const looksLikeTable = (text) => !/^\s*<[A-Z][^<>]*>\s*$/m.test(String(text)) && readTable(String(text).slice(0, 20000)) !== null;

  /**
   * The tables of a workbook, read by SheetJS: [{ name, table }].
   *
   * DATA and STATES where there is a DATA, which is how this page, the Python
   * port and the study's own workbooks have a run; the study's have other
   * runs, or parts of them, on further sheets. Any other workbook is every
   * sheet of it that has a time.
   */
  function fromBook(XLSX, bytes, name) {
    const only = ['DATA', 'STATES'];
    const names = XLSX.read(bytes, { bookSheets: true }).SheetNames;
    const own = names.some((n) => n.toUpperCase() === 'DATA');
    const sheets = own ? names.filter((n) => only.includes(n.toUpperCase())) : names;
    const book = XLSX.read(bytes, { dense: true, sheets, cellFormula: false, cellHTML: false, cellText: false });
    const found = [];
    for (const sheet of sheets) {
      if (!book.Sheets[sheet]) continue;       // a chart's own sheet has no cells
      const table = fromRows(XLSX.utils.sheet_to_json(book.Sheets[sheet], { header: 1, raw: true }));
      if (!table) continue;
      if (own && sheet.toUpperCase() === 'STATES') {
        table.columns = new Map([...table.columns].map(([n, y]) => [STATE_TAG + n, y]));
      }
      found.push({ sheet, table });
    }
    return found.map(({ sheet, table }) => ({ name: own || found.length === 1 ? name : `${name.replace(/\.[^.]*$/, '')}, ${sheet}`, table }));
  }

  /**
   * The runs that a handful of tables are.
   *
   * Tables with the same times are parts of one: FACSIMILE writes a run of
   * the canister model as four print streams, each its own file. The name is
   * what the files' names share, out1COR13g.prn to out4COR13g.prn being
   * "COR13g", or the first one's.
   */
  function runsFrom(tables) {
    const runs = [];
    for (const { name, table } of tables) {
      const same = runs.find((r) => r.t.length === table.t.length && r.t.every((v, i) => v === table.t[i]));
      if (same) {
        for (const [n, y] of table.columns) if (!same.columns.has(n)) same.columns.set(n, y);
        same.names.push(name);
      } else runs.push({ t: table.t, columns: new Map(table.columns), names: [name] });
    }
    return runs.map((r) => ({ t: r.t, columns: r.columns, name: sharedName(r.names) }));
  }

  /** What several files' names have in common, their endings aside. */
  function sharedName(names) {
    const bare = names.map((n) => String(n).replace(/\.[^.]*$/, ''));
    if (bare.length === 1) return bare[0];
    let tail = bare[0];
    for (const b of bare) while (tail && !b.endsWith(tail)) tail = tail.slice(1);
    let head = bare[0];
    for (const b of bare) while (head && !b.startsWith(head)) head = head.slice(0, -1);
    const best = (tail.length >= head.length ? tail : head).replace(/^[\s_.-]+|[\s_.-]+$/g, '');
    return best.length >= 2 ? best : bare[0];
  }

  return {
    sameSetting, nearest, caseName, fileStem, figuresOf, valueAt, fallsTo, settles, commonTimes, parseValues, MOST,
    numberOf, nameOf, fromRows, fromBook, readTable, looksLikeTable, runsFrom,
  };
});
