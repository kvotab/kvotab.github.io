/* ==========================================================================
   distributions.html: THE DATA OF THE FIT TAB

   The card where data come in: typed or pasted, handed over by another tab,
   or from a file, a text or an Excel workbook (datafile.js), a sheet and a
   column chosen where there are several. What was read is told in a line, in
   words that show what was made of it, and summed up below.

   Values known only as limits ("<0.5") count as such (limits.js), or, where
   it is asked for, as half the limit, or not at all.

   What is put in the place of something else can be put back. A text too
   long for a box is kept beside it; one too long for the browser's storage
   is there until the page is left, and said so.
   ========================================================================== */

import { describeSample, sampleQuantile } from './kit.js';
import { makeDistribution } from './dist.js';
import { drawSample } from './sampling.js';
import { withLimits, substitute, countLimits, limitWords, limitEntries, stepQuantile } from './limits.js';
import { readValues, commasAre, openData, firstSheet, DATA_KINDS } from './datafile.js';
import { fmt, looksDecimalComma } from './format.js';
import { jszip } from './excel.js';
import { el } from './dom.js';

/* The longest text put in the box, and the longest kept between visits, in characters. */
const SHOWN_MAX = 500000;
const KEPT_MAX = 2000000;
const EXAMPLE = 'the example';

const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

/**
 * @param {Object} app
 * @param {function()} changed   called when the data or how they are read have changed
 */
export function setupData(app, changed) {
  const $ = (id) => document.getElementById(id);
  const st = () => app.state.fit;
  const box = $('dsFitText');
  const EMPTY = box.placeholder;
  let source = '';          // the text of the data, whole
  let book = null;          // the workbook it is a sheet of, while that is open: { file, sheets, text }
  let sheet = 0;
  let before = null;        // what something else was put in the place of
  let opening = null;       // the file being read
  let now = { values: [], limits: null, sample: null, label: '', name: '', left: 0 };

  $('dsFitFile').accept = DATA_KINDS;

  /* ---- reading ---- */

  /* The text in its box, or, where it is too long for one, said to be there. */
  function show() {
    const fits = source.length <= SHOWN_MAX;
    box.value = fits ? source : '';
    box.placeholder = fits ? EMPTY : `${st().fileLabel || 'The data'}: too much to show here. Paste or type numbers to replace it.`;
  }

  function read() {
    const f = st();
    const got = readValues(source, { comma: f.comma, column: f.column });
    const { columns, limits } = got;
    $('dsFitSheetWrap').hidden = !book || book.sheets.length < 2;
    if (book) {
      $('dsFitSheet').replaceChildren(...book.sheets.map((s, i) => new Option(s, String(i))));
      $('dsFitSheet').value = String(sheet);
    }
    $('dsFitColumnWrap').hidden = !columns;
    if (columns) {
      $('dsFitColumn').replaceChildren(...columns.map((c) => new Option(`${c.name} (${(c.values.length + countLimits(c.limits)).toLocaleString('en')})`, String(c.at))));
      $('dsFitColumn').value = String(got.column);
    }
    $('dsFitLimitsRow').hidden = !limits;
    $('dsFitLimits').value = f.limits;

    const from = f.fileLabel || (columns || got.name ? 'the pasted table' : 'the fit data');
    let label = got.name ? `${from}, column ${got.name}` : from;
    let { values } = got;
    let counted = limits;
    if (limits && f.limits === 'half') { values = substitute(values, limits); label += ', limits as half of them'; counted = null; }
    if (limits && f.limits === 'none') { label += ', limits left out'; counted = null; }
    now = {
      values, limits: counted, label, name: got.name,
      sample: values.length ? withLimits(describeSample(values), counted) : null,
      left: limits && f.limits === 'none' ? countLimits(limits) : 0,
      onlyLimits: !!limits && !got.values.length,
    };
    $('dsFitParse').textContent = words(got);
    renderSummary();
  }

  /* What was read, and as what. */
  function words({ values, limits, skipped, doubt, commasPart }) {
    const f = st();
    if (!source.trim()) return f.fileLabel ? `The data of ${f.fileLabel} were too many to be kept until this visit: open the file again.` : 'No data yet.';
    const k = countLimits(limits);
    const of = f.fileLabel ? `${f.fileLabel.replace(/^the /, 'The ')}: ` : '';
    const said = [`${of}${many(values.length, 'value')}${k ? ` and ${many(k, 'limit')}` : ''} read${skipped ? `; ${many(skipped, 'entry', 'entries')} that ${skipped === 1 ? 'is' : 'are'} not a number skipped` : ''}.`];
    if (k) said.push(`The limits: ${limitWords(limits, fmt)}.`);
    if (k > values.length && values.length) said.push('More than half are limits: a fit rests on the few that are known.');
    if (doubt) said.push(`“${doubt.text}” is read as ${doubt.value}; ${Number.isInteger(doubt.value) ? 'tick decimal comma if its comma is a decimal mark' : 'take its comma out if that stands between thousands'}.`);
    if (!f.comma && commasPart && looksDecimalComma(source.slice(0, 200000))) said.push('The commas look like decimal marks: tick decimal comma.');
    if (source.length > KEPT_MAX) said.push('They are too many to be kept in this browser until your next visit.');
    return said.join(' ');
  }

  function renderSummary() {
    const { sample: s } = now;
    const chip = (label, v) => el('div', {}, el('b', { text: v }), el('span', { text: label }));
    if (!s) { $('dsFitSummary').replaceChildren(); return; }
    const kind = chip('kind of values', s.allInteger ? (s.nonneg ? 'counts' : 'whole numbers') : s.positive ? 'positive' : 'real');
    if (s.limits) {
      /* a mean of the values that are known would be too high, or too low: what the limits leave to be said */
      const k = s.total - s.n;
      const median = stepQuantile(s.steps, 0.5);
      $('dsFitSummary').replaceChildren(
        chip('n', s.total.toLocaleString('en')), chip('of them limits', `${k.toLocaleString('en')} (${fmt((100 * k) / s.total, 2)} %)`),
        chip('least value', fmt(s.min)), chip('median', Number.isNaN(median) ? 'not known' : fmt(median)), chip('largest value', fmt(s.max)), kind);
      return;
    }
    $('dsFitSummary').replaceChildren(
      chip('n', s.n.toLocaleString('en')), chip('mean', fmt(s.mean)), chip('SD (n − 1)', fmt(s.sd1)),
      chip('minimum', fmt(s.min)), chip('median', fmt(sampleQuantile(s.x, 0.5))), chip('maximum', fmt(s.max)),
      chip('skewness', fmt(s.skew, 4)), chip('excess kurtosis', fmt(s.kurt, 4)), kind);
  }

  /* ---- other data in the place of what is there ---- */

  /**
   * @param {string} text
   * @param {Object} [how]   { label, comma, column, from: the workbook, at: its sheet, said: what was done, in words; none where it is not to be told }
   */
  function put(text, { label = '', comma = false, column = -1, from = null, at = 0, said = '' } = {}) {
    const f = st();
    opening = null;
    const had = source.trim() && f.fileLabel !== EXAMPLE && source !== text ? { text: source, label: f.fileLabel, comma: f.comma, column: f.column, from: book, at: sheet } : null;
    source = text;
    book = from;
    sheet = at;
    f.fileLabel = label;
    f.comma = comma;
    f.column = column;
    $('dsFitComma').checked = comma;
    show();
    changed();
    if (!said) return;
    if (had) { before = had; app.status(`${said}.`, '', { label: 'Put the data from before back', action: 'ds:fitBack' }); }
  }

  /** A file of data opened: a text, or a sheet of a workbook. */
  async function open(file) {
    if (!file) return;
    const me = {};
    opening = me;
    $('dsFitParse').textContent = `Reading ${file.name}…`;
    try {
      const data = await openData(file, jszip);
      const several = data.sheets.length > 1;
      const at = several ? await firstSheet(data) : 0;
      const text = await data.text(at);
      if (opening !== me) return;
      const comma = commasAre(text) === true;
      const got = readValues(text, { comma });
      if (!several && !got.values.length && !got.limits) throw new Error('there is no number in it');
      const from = data.sheets.length ? { ...data, file: file.name } : null;
      put(text, { label: nameOf(file.name, data, at), comma, from, at, said: `${file.name} is opened` });
    } catch (e) {
      if (opening !== me) return;
      opening = null;
      read();
      app.status(`${file.name} could not be read: ${e.message}.`, 'error');
    }
  }
  const nameOf = (file, data, at) => (data.sheets.length > 1 ? `${file}, sheet ${data.sheets[at]}` : file);

  async function toSheet(i) {
    const from = book;
    try {
      const text = await from.text(i);
      if (book === from) put(text, { label: nameOf(from.file, from, i), comma: commasAre(text) === true, from, at: i });
    } catch (e) { read(); app.status(`The sheet could not be read: ${e.message}.`, 'error'); }
  }

  /* what is typed or pasted into the box */
  function typed(ev) {
    const f = st();
    const was = source;
    source = box.value;
    opening = null;
    book = null;
    f.fileLabel = '';
    box.placeholder = EMPTY;
    if (ev && ev.inputType === 'insertFromPaste') {
      const comma = commasAre(source);
      if (comma !== null) { f.comma = comma; $('dsFitComma').checked = comma; }
      /* a whole table pasted anew: its best column, not the one chosen in another */
      if (!was.trim() || !source.includes(was.trim().slice(0, 200))) f.column = -1;
    }
    if (!source.trim()) f.column = -1;
    changed();
  }

  registerActions({
    'ds:fitData': typed,
    'ds:fitComma': (ev, cb) => { st().comma = cb.checked; changed(); },
    'ds:fitColumn': (ev, sel) => { st().column = Number(sel.value); changed(); },
    'ds:fitSheet': (ev, sel) => { toSheet(Number(sel.value)); },
    'ds:fitLimits': (ev, sel) => { st().limits = sel.value; changed(); },
    'ds:fitOpen': () => $('dsFitFile').click(),
    'ds:fitFile': (ev, input) => { const f = input.files && input.files[0]; input.value = ''; if (f) app.takeFile(f); },
    'ds:fitExample': () => {
      /* made up here: draws of a lognormal, to three figures */
      const D = makeDistribution({ family: 'lognormal', params: { mu: Math.log(10), sigma: Math.log(2) } });
      put(Array.from(drawSample(D, 'random', 120, 5, 'A').values, (v) => String(+v.toPrecision(3))).join('\n'), { label: EXAMPLE, said: 'The example is in' });
    },
    'ds:fitClear': () => { put('', { said: 'The data are cleared' }); box.focus({ preventScroll: true }); },
    'ds:fitBack': () => {
      if (!before) return;
      const { text, ...how } = before;
      before = null;
      put(text, how);
      app.status('The data are back.');
    },
  });

  return {
    /** What is fitted: { values, limits, sample, label, name, left, onlyLimits }; no sample where there is no value. */
    now: () => now,
    read,
    open,
    /** Values handed over by another tab, and the limits that go with them. */
    set(values, label, limits = null) { put([...limitEntries(limits), ...values].join('\n'), { label, said: 'Other data are in' }); },
    /** The part of the settings that is the data's own, as they are kept. */
    save() {
      const f = st();
      f.text = source.length <= KEPT_MAX ? source : '';
      if (source.length > KEPT_MAX && !f.fileLabel) f.fileLabel = 'the text pasted';
    },
    restore() {
      const f = st();
      source = f.text || '';
      book = null;
      opening = null;
      before = null;
      $('dsFitComma').checked = f.comma;
      show();
    },
  };
}
