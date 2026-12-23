/*
  dose_coefficients.html: what the Retention tab says in numbers.

  Over its charts: when the activity in the body and the dose received come to
  a half, and to a tenth or nine tenths; what there is at one time typed, in
  the body and in a day's urine and faeces; and what a measurement made then
  says of the intake and of its dose (retention.js). And the curves as tables,
  to save.
*/
import { $, h, refill, state, percent, durationText, external, supText } from './ui-base.js';
import { aboutResult } from './ui-settings.js';
import { fieldValue } from './ui-fields.js';
import { plain, UNITS, unitFor, unitSize } from './numbers.js';
import { valueAt, sampleAt, whenReached, whenBelow, fromMeasurement } from './retention.js';
import { regionName, regionCoded } from './region-names.js';
import { AGE_LABEL } from './tissues.js';

/* The lungs as a measurement has them: the bronchi, the bronchioles and the
   alveolar region with the thoracic lymph nodes (Publication 130, para 285),
   by each system's names of them. */
const LUNGS = /^(Bronchi|Brchiole|ALV$|AI$|BBi-|bbe-|LN-Th$)/;
const LEAST = 1e-15; // Bq per Bq: under it there is only the solver's rounding

/** What can be measured of a member of the chain: [key, in words, m(t)]. A day's excreta of the nuclide taken in only: in those of a progeny its parent's decay goes on. */
function measurable(s, member, lambda) {
  const t = s.times, regions = s.byRegion[member] || {}, sum = (names) => t.map((_, i) => names.reduce((a, n) => a + Math.max(0, regions[n][i]), 0));
  const lungs = Object.keys(regions).filter((n) => LUNGS.test(n)), out = [['body', 'the whole body', (x) => valueAt(t, s.byMember[member], x)]];
  if (lungs.length) { const ys = sum(lungs); out.push(['lungs', 'the lungs', (x) => valueAt(t, ys, x)]); }
  if (regions.Thyroid) { const ys = sum(['Thyroid']); out.push(['thyroid', 'the thyroid', (x) => valueAt(t, ys, x)]); }
  if (member === 0) {
    out.push(['urine', '24 hours’ urine', (x) => sampleAt(t, s.urine[0], x, lambda)]);
    out.push(['faeces', '24 hours’ faeces', (x) => sampleAt(t, s.faeces[0], x, lambda)]);
  }
  return out;
}

/* The curve's age and nuclide, as the tab's lists have them. */
function shown() {
  const r = state.result;
  if (!r || external(r)) return null;
  const o = r.out[Number($('dcRetAge').value)], s = o?.series, m = Number($('dcRetNuclide').value) || 0;
  return s ? { r, o, s, m, name: s.members[m], lambda: r.entry.T > 0 ? Math.log(2) / r.entry.T : 0 } : null;
}
const strong = (text) => h('b', {}, ...supText(text));

/* When the dose and the activity come to a half and further. */
function renderMarks({ r, s, m, name }) {
  const t = s.times, end = t[t.length - 1], total = s.E[s.E.length - 1];
  const items = [];
  if (total > 0) {
    const at = (part) => durationText(whenReached(t, s.E, part * total));
    items.push(['Half of the dose is received within ', strong(at(0.5)), ', 90 % within ', strong(at(0.9)), '.']);
  }
  const ys = s.byMember[m], top = Math.max(...ys), k = ys.indexOf(top);
  if (top > LEAST) {
    // The highest at the start, for what is taken in: how it falls from there. A progeny is highest later.
    const first = m === 0 && k <= 1;
    const falls = (part) => { const x = whenBelow(t, ys, part * top); return x == null ? null : durationText(x); };
    const half = falls(0.5), tenth = falls(0.1);
    items.push([`${name} in the body `, ...(first ? [] : ['is highest ', strong(durationText(t[k])), ' after the intake and ']),
      ...(half ? ['is down to half', first ? '' : ' of that', ' after ', strong(half), ...(tenth ? [', to a tenth after ', strong(tenth)] : [`, and not to a tenth in the ${durationText(end)} followed`])]
        : [`is not down to half in the ${durationText(end)} followed`]), '.']);
  }
  $('dcRetMarks').replaceChildren(...items.map((x) => h('span', {}, x)));
}

/** The rows of one time: what there is then, and what a measurement says. */
export function renderReading() {
  const c = shown();
  if (!c) return;
  const { r, o, s, m, name, lambda } = c;
  const list = measurable(s, m, lambda), t = s.times, end = t[t.length - 1];
  refill($('dcMeasuredIn'), list.map(([k, words]) => h('option', { value: k }, `in ${words}`)), 'body');
  const typed = fieldValue($('dcAtTime')), days = typed * unitSize('time', $('dcAtUnit').value) / 86400;
  const says = $('dcAtSays'), said = $('dcMeasuredSays');
  said.replaceChildren();
  if (!(typed > 0)) { says.replaceChildren(typed === null ? '' : 'not a time after the intake'); return; }
  if (days > end * (1 + 1e-6)) { says.replaceChildren(`beyond the ${durationText(end)} that are followed`); return; }
  // What there is then, per Bq taken in; a sample of the first day is of the time since the intake.
  const at = new Map(list.map(([k, , get]) => [k, get(days)]));
  const words = (k, w) => (k === 'body' ? 'in the body' : k === 'urine' || k === 'faeces' ? (days < 1 ? `in the ${k} since the intake` : `in ${w}`) : `in ${w}`);
  const items = list.map(([k, w]) => [strong(`${at.get(k) > LEAST ? plain(at.get(k), 3) : '0'} Bq`), ` ${words(k, w)}`]);
  items.push([strong(percent(100 * valueAt(t, s.E, days) / s.E[s.E.length - 1])), ' of the dose received']);
  says.replaceChildren(...items.map((x) => h('span', {}, x)));
  // A measurement.
  const M = fieldValue($('dcMeasured'));
  if (!(M > 0)) return;
  const got = fromMeasurement(M * unitSize('activity', $('dcMeasuredUnit').value), at.get($('dcMeasuredIn').value) > LEAST ? at.get($('dcMeasuredIn').value) : 0, o.E);
  if (!got) { said.replaceChildren(`there would be no ${name} to measure then`); return; }
  const [ia, is] = unitFor('activity', [got.intake]), [da, ds] = unitFor('dose', [got.dose]);
  said.replaceChildren('means an intake of ', strong(`${plain(got.intake / is, 3)} ${ia}`), `${m ? ` of ${r.entry.name}` : ''} and a committed dose of `, strong(`${plain(got.dose / ds, 3)} ${da}`));
}
/** The Retention tab's numbers, for the result, the age and the nuclide shown. */
export function renderNumbers() {
  const c = shown();
  if (!c) return;
  refill($('dcMeasuredUnit'), UNITS.activity.map(([n]) => h('option', { value: n }, n)), 'Bq');
  renderMarks(c);
  renderReading();
}

/* ---- the curves as tables, to save ------------------------------------------------- */
/** The curves of the age shown: the activity of the nuclide shown, everywhere it is; every member's activity in the body and excretion; the dose received, with each way it is parted. */
export function retentionTables() {
  const c = shown();
  if (!c) return null;
  const { r, o, s, m, name } = c, t = s.times;
  const table = (sheet, cols, widths = [16, 15]) => ({ name: sheet, head: ['Days after intake', ...cols.map(([k]) => k)], rows: t.map((x, i) => [x, ...cols.map(([, ys]) => ys[i])]), widths });
  const real = (entries) => entries.filter(([, ys]) => ys.some((y) => y > 1e-30));
  const place = (code) => (regionCoded(code) ? `${regionName(code)} (${code})` : code);
  const dose = ([by, label, name = (k) => k]) => real(Object.entries(s.dose?.[by] || {})).sort((a, b) => b[1][t.length - 1] - a[1][t.length - 1]).map(([k, ys]) => [`${label}: ${name(k)}`, ys]);
  return {
    file: `retention-${r.entry.name}-${r.spec.route}-${r.system}-${o.age >= 7300 ? 'adult' : AGE_LABEL[o.age].replace(' ', '')}`,
    sheets: [
      table(`Activity of ${name}`, [['Whole body', s.byMember[m]], ...real(Object.entries(s.byGroup[m] || {})), ...real(Object.entries(s.byRegion[m] || {})).map(([k, ys]) => [`Region: ${place(k)}`, ys])]),
      table('Chain members', s.members.map((n, k) => [n, s.byMember[k]])),
      table('Excretion rate', s.members.flatMap((n, k) => [[`${n}, urine`, s.urine[k]], [`${n}, faeces`, s.faeces[k]]])),
      table('Dose received', [['All', s.E], ...[['region', 'From activity in'], ['source', 'From region', place], ['member', 'From'], ['tissue', 'Tissue, weighted']].flatMap(dose)]),
    ],
    about: [...aboutResult(r), ['Age at intake', AGE_LABEL[o.age]], ['Activity', `Bq per Bq of ${r.entry.name} taken in, with radioactive decay${s.model === 'male' ? '; of the male model' : ''}`],
      ['Excretion rate', `Bq per day per Bq of ${r.entry.name} taken in, at the time`], ['Dose received', 'Committed effective dose received up to the time, Sv per Bq taken in']],
  };
}
