/*
  dose_coefficients.html: the dose of an intake, or the intake of a dose.

  A row under the table of e on the Coefficients tab. A number typed there
  gives the table one more column: the dose at each age of an intake of so
  many becquerels, or the intake that gives a dose of so many sieverts; for
  external exposure the dose of a stay of some length in a concentration, or
  the concentration that gives a dose in it. e enters in full, not as it is
  rounded in the table, and the column is in the unit its largest value asks
  for.
*/
import { $, h, refill, external, progenyView, supText } from './ui-base.js';
import { plain, UNITS, unitFor, unitSize, doseOrAmount } from './numbers.js';
import { fieldValue, fieldLimits } from './ui-fields.js';

const WHAT = {
  intake: [['dose', 'the dose of an intake of'], ['amount', 'the intake that gives']],
  external: [['dose', 'the dose in a concentration of'], ['amount', 'the concentration that gives']],
};
const what = () => $('dcAmountWhat').value;
const perOf = (r) => (external(r) ? (r.out[0].per === 'm2' ? 'm⁻²' : 'm⁻³') : '');
const activityName = (name, per) => (per ? `${name} ${per}` : name);

/** The row's words and units, for the result shown. */
export function renderAmount(r) {
  const ext = external(r), per = perOf(r);
  const options = (list) => list.map(([v, l]) => h('option', { value: v }, l));
  refill($('dcAmountWhat'), options(WHAT[ext ? 'external' : 'intake']), 'dose');
  const kind = what() === 'dose' ? 'activity' : 'dose', plainPer = per === 'm⁻²' ? '/m²' : per ? '/m³' : '';
  refill($('dcAmountUnit'), options(UNITS[kind].map(([n]) => [n, kind === 'activity' ? `${n}${plainPer}` : n])), kind === 'activity' ? 'Bq' : 'mSv');
  $('dcAmountStay').hidden = !ext;
  $('dcStayWord').textContent = what() === 'dose' ? 'for' : 'in';
}
/** What the field is told when it is left with no number in it, or with one that is out of its limits. */
export function amountSaid(el) {
  const v = fieldValue(el, true);
  $('dcAmountSaid').textContent = Number.isNaN(v) ? `“${el.value.trim()}” is not a number ${fieldLimits(el)}.` : '';
}

/**
 * The column the row asks for: { what, head (for the page), title (plain), unit, values (in SI), cells },
 * or null while no number is typed. Its e is the nuclide's, or with its progeny in equilibrium where the tab shows that.
 */
export function amountColumn(r) {
  const x = fieldValue($('dcAmount'));
  if (!(x > 0)) return null;
  const ext = external(r), per = perOf(r), unit = $('dcAmountUnit').value;
  let seconds = 1, stay = '';
  if (ext) {
    const t = fieldValue($('dcStay')), u = $('dcStayUnit').value;
    if (!(t > 0)) return null;
    seconds = t * unitSize('time', u);
    stay = `${$('dcStay').value.trim()} ${t === 1 ? u.replace(/s$/, '') : u}`;
  }
  const dose = what() === 'dose', given = `${$('dcAmount').value.trim()} ${dose ? activityName(unit, per) : unit}`;
  const e = r.out.map((o) => (ext && progenyView() === 'with' ? o.progeny.E : o.E));
  const values = doseOrAmount(what(), x * unitSize(dose ? 'activity' : 'dose', unit), e, seconds);
  const [name, size] = unitFor(dose ? 'dose' : 'activity', values);
  const text = dose ? (ext ? `Dose in ${given} for ${stay}` : `Dose of ${given}`) : ext ? `Concentration for ${given} in ${stay}` : `Intake for ${given}`;
  return {
    what: what(), title: text.replace(/⁻/g, '-').replace(/²/g, '2').replace(/³/g, '3'), si: dose ? 'Sv' : ext ? `Bq/${per === 'm⁻²' ? 'm2' : 'm3'}` : 'Bq',
    head: h('th', { class: 'dc-amount-head' }, ...supText(`${text}, ${dose ? name : activityName(name, per)}`)),
    values, cells: values.map((v) => (Number.isFinite(v) ? plain(v / size, 3) : '–')),
  };
}
