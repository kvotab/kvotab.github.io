/*
  dose_coefficients.html: the Coefficients tab.

  The effective dose at each age, with a column of the doses of an intake
  typed under it (ui-amount.js) and a figure of what e is made of beside it
  (ui-parts.js); the equivalent dose of every tissue, with each tissue's share
  of e as a bar, when asked for; the notes; and all of it as tables to save.
  For external exposure the dose rates, of the nuclide alone and with its
  progeny in equilibrium.
*/
import {
  $, h, rowHead, checked, state, part, sci, percent, sigText, durationText, supText,
  external, ageLabel, digits, rateOf, rateUnit, progenyView,
} from './ui-base.js';
import { headline, aboutResult } from './ui-settings.js';
import { eSharesOf, partsOfE, waysOf, partsBy, choosePartsBy, renderParts } from './ui-parts.js';
import { renderAmount, amountColumn } from './ui-amount.js';
import { AGE_LABEL, TISSUE_ROWS, W_REMAINDER_60, W_REMAINDER_103, commitment } from './tissues.js';
import { regionCoded } from './region-names.js';
import { elementOf } from './chain.js';

const sexView = () => checked('dcSex', 'avg');

/* The tissue table's shares at each age, when the switch is on; a bar fills
   as much of its cell as its tissue's share of e, the whole cell being all
   of e. */
const tableShares = (r, out, view, withProgeny) => (sharesOn() ? out.map((o) => eSharesOf(r, o, view, withProgeny)) : null);
/* A cell of the tissue table, with its bar when the switch is on. */
function shareCell(td, shares, k, name) {
  const share = shares?.[k].get(name);
  if (!share) return td;
  td.classList.add('dc-share');
  if (share.part) td.classList.add('part');
  td.style.setProperty('--share', `${Math.min(100, 100 * share.v).toFixed(2)}%`);
  td.dataset.share = share.v.toPrecision(8);
  td.setAttribute('data-tip', `${percent(100 * share.v)} of e${share.part ? `, a part of ${share.part}` : ''}`);
  return td;
}
const sharesOn = () => $('dcShares').checked;
const SHARES_NOTE = 'Bars: each tissue’s share of e at that age, the cell’s width being all of e (pointing at a cell, or tapping it, gives its share); solid for the terms of e (the weighted tissues and the remainder, which add up to the whole), light for their parts (the remainder’s tissues; the testes and ovaries of the gonads; the halves of the colon).';

function renderCoef() {
  const r = state.result;
  $('dcCoefEmpty').hidden = !!r;
  $('dcCoef').hidden = !r;
  if (!r) return;
  $('dcHeadline').replaceWith(Object.assign(headline(r), { id: 'dcHeadline' }));
  $('dcRateLabel').hidden = !external(r);
  $('dcProgenyBar').hidden = !external(r);
  renderAmount(r);
  renderParts(r);
  if (external(r)) { renderCoefExternal(r); return; }
  $('dcHHead').replaceChildren('Committed equivalent dose ', h('span', { class: 'dc-unit' }, 'Sv per Bq'));
  const d = digits();
  const out = r.out;
  // Effective dose by age.
  const period = (o) => (o.intakeAge < 7300 ? `to age 70 (${+(commitment(o.intakeAge) / 365).toFixed(2)}\u00a0y)` : '50 years');
  const et = $('dcETable'), amount = amountColumn(r);
  et.replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Age at intake'), h('th', {}, 'e(τ), Sv per Bq'), amount?.head, h('th', { class: 'text' }, 'Commitment period'),
      r.system === '60' ? h('th', { class: 'text' }, 'Remainder') : null, h('th', {}, 'Calculated in'))),
    h('tbody', {}, out.map((o, k) => h('tr', {},
      rowHead({}, AGE_LABEL[o.age] + (o.intakeAge !== o.age ? ` (${o.intakeAge / 365} y)` : '')),
      h('td', { class: 'big' }, sci(o.E, d)),
      amount ? h('td', { class: 'dc-amount-cell' }, amount.cells[k]) : null,
      h('td', { class: 'text' }, period(o)),
      r.system === '60' ? h('td', { class: 'text dim' }, o.split ? `split: ${o.split} takes half` : 'mass-weighted') : null,
      h('td', { class: 'dim' }, o.ms < 100 ? `${Math.max(1, Math.round(o.ms))} ms` : `${(o.ms / 1000).toFixed(1)} s`)))));
  // Equivalent doses.
  const sex = sexView();
  $('dcSexBar').hidden = r.system !== '103';
  const shares = tableShares(r, out, sex);
  tissueTable(r, TISSUE_ROWS[r.system], shares, {
    age: (o) => AGE_LABEL[o.age],
    H: (o, name) => (r.system === '60' ? o.H[name] : o.H[sex][name]),
    E: (o) => o.E,
    remainder: r.system === '60' ? 'Remainder (w_T 0.05: mass-weighted mean, or the splitting rule)' : 'Remainder (w_T 0.12: arithmetic mean of the 13 tissues of each sex)',
    sum: 'Effective dose',
  });
  // Notes.
  const notes = new Set(out.flatMap((o) => o.notes || []));
  const items = [...notes].map((n) => h('li', {}, n));
  const share = out[0].progenyShare || 0;
  if (r.system === '103' && share >= 0.1) {
    // Progeny of another element whose model no OIR section here gives.
    const mem = out[0].members || [];
    const elOf = (m) => elementOf(m.name);
    const el0 = mem[0] && elOf(mem[0]);
    const approx = mem.some((m, j) => j > 0 && elOf(m) !== el0 && (['independent', 'independent-fallback', 'gas-progeny-fallback'].includes(m.kind)
      || (m.kind === 'mirror' && m.of != null && elOf(mem[m.of]) !== elOf(m))));
    items.unshift(h('li', { class: 'dc-caution' }, approx
      ? `${Math.round(100 * share)} % of the energy this chain emits in 50 years comes from progeny of other elements, and the parent element’s section of the OIR series gives no model for some of them, so the page uses general rules (Help: “Progeny”). The result can differ from the ICRP’s by more than the rounding of its tables.`
      : `${Math.round(100 * share)} % of the energy this chain emits in 50 years comes from progeny of other elements. They follow the models of the parent element’s section of the OIR series (Help: “Progeny”), with which this page reproduces the ICRP’s coefficients for nearly every chain; the Help lists the few that still differ.`));
  }
  if (r.system === '103') items.push(h('li', {}, 'Effective dose: the average of the male and female equivalent doses, weighted by the tissue weighting factors of Publication 103. “Gonads” are the testes for males and the ovaries for females, “Prostate/uterus” the prostate for males and the uterus for females.'));
  else items.push(h('li', {}, 'Effective dose: the tissue weighting factors of Publication 60; gonads the higher of testes and ovaries; colon 0.568 upper + 0.432 lower large intestine; oesophagus the thymus dose; the remainder the mean of its nine tissues by their masses at the age of the intake, or split, as in the ICRP’s database of the Publication 72 coefficients.'));
  if (shares) items.push(h('li', {}, `${SHARES_NOTE}${r.system === '103' && sex !== 'avg' ? ` In the ${sex === 'M' ? 'Male' : 'Female'} view each bar is that sex’s half of the term, as e averages the sexes.` : ''}${r.system === '60' ? ' The remainder’s tissues share it by their masses at the age of the intake, or by the splitting rule.' : ''}`));
  $('dcNotes').replaceChildren(h('ul', {}, items));
}

/* The tissue table: the tissues with a weighting factor, the remainder's
   tissues and the remainder, the others, and e. o gives a result's age, the
   dose of a tissue in it and its e, and the texts that differ. */
function tissueTable(r, order, shares, o) {
  const d = digits(), out = r.out;
  const row = (name, w, cls) => h('tr', { class: cls }, rowHead({}, name, w != null ? h('span', { class: 'dc-w' }, '  ', ...supText(`w_T ${w}`)) : null),
    out.map((x, k) => shareCell(h('td', {}, sci(o.H(x, name), d)), shares, k, name)));
  const group = (text) => h('tr', { class: 'group' }, h('td', { colspan: out.length + 1 }, h('span', {}, ...supText(text))));
  $('dcHTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Tissue'), out.map((x) => h('th', {}, o.age(x))))),
    h('tbody', {},
      group(`Tissues with a weighting factor (ICRP ${r.system})`),
      order.weighted.map(([n, w]) => row(n, w)),
      group(o.remainder),
      order.remainder.map((n) => row(n)),
      row('Remainder', r.system === '60' ? W_REMAINDER_60 : W_REMAINDER_103, 'sum'),
      group('Other tissues'),
      order.other.map((n) => row(n)),
      h('tr', { class: 'sum' }, rowHead({}, o.sum), out.map((x) => h('td', {}, sci(o.E(x), d))))));
}

/* External exposure: the effective dose rate at each age, of the nuclide alone
   and with its progeny in equilibrium (and in the ICRP 60 system FGR 12's
   H_E), what it comes from, and the tissues' equivalent dose rates. */
function renderCoefExternal(r) {
  const d = digits(), [f] = rateOf(), out = r.out, sixty = r.system === '60';
  const unit = rateUnit(out[0].per), withP = progenyView() === 'with';
  const amount = amountColumn(r); // beside the e it is of
  const cell = (k) => h('td', { class: 'dc-amount-cell' }, amount.cells[k]);
  const share = (x, tot) => (tot > 0 ? percent(100 * x / tot) : '–');
  $('dcETable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Age'), h('th', {}, ...supText(`e, ${unit}`)), amount && !withP ? amount.head : null, h('th', {}, 'with its progeny'), amount && withP ? amount.head : null,
      sixty ? h('th', { 'data-tip': 'The effective dose equivalent of ICRP 26, which Federal Guidance Report 12 tabulates' }, 'H', h('sub', {}, 'E'), ', as FGR 12') : null,
      sixty ? h('th', {}, 'with its progeny') : null,
      h('th', {}, 'Skin'), h('th', { class: 'text' }, 'e from photons · bremsstrahlung · electrons'))),
    h('tbody', {}, out.map((o, k) => h('tr', {},
      rowHead({}, ageLabel(o.age, true)),
      h('td', { class: 'big' }, sci(o.E * f, d)),
      amount && !withP ? cell(k) : null,
      h('td', {}, sci(o.progeny.E * f, d)),
      amount && withP ? cell(k) : null,
      sixty ? h('td', {}, sci(o.HE * f, d)) : null,
      sixty ? h('td', {}, sci(o.progeny.HE * f, d)) : null,
      h('td', {}, sci(o.H.Skin * f, d)),
      h('td', { class: 'text dim' }, `${share(o.parts.photon.E, o.E)} · ${share(o.parts.brems.E, o.E)} · ${share(o.parts.electron.E, o.E)}`)))));
  $('dcSexBar').hidden = true;
  $('dcHHead').replaceChildren(`Equivalent dose rate${withP ? ', with the progeny in equilibrium' : ''} `, h('span', { class: 'dc-unit' }, ...supText(unit)));
  const shares = tableShares(r, out, 'avg', withP);
  tissueTable(r, TISSUE_ROWS.ext[r.system], shares, {
    age: (o) => ageLabel(o.age, true),
    H: (o, name) => (withP ? o.progeny.H : o.H)[name] * f,
    E: (o) => (withP ? o.progeny.E : o.E) * f,
    remainder: sixty ? 'Remainder (w_T 0.05: mass-weighted mean, or the splitting rule; no extrathoracic airways in the phantom)' : 'Remainder (w_T 0.12: arithmetic mean of the 13 tissues)',
    sum: 'Effective dose rate',
  });
  // Notes: the method, the progeny, the units.
  const first = out[0];
  const inEq = (first.members || []).filter((m, j) => j > 0 && m.ratio > 0);
  const notIn = (first.members || []).filter((m) => m.ratio == null).map((m) => m.name);
  const items = [
    h('li', {}, ...supText(`Dose rate coefficients for external exposure: the equivalent dose rate to each tissue, and the effective dose rate, per unit concentration in ${GEOMETRY_PLACE[r.spec.geometry]}, ${unit}. They are calculated here from the decay data as ${sixty ? 'Federal Guidance Report 12 (1993)' : 'Federal Guidance Report 15 (2025 revision)'} calculates them: each photon’s dose from the report’s monoenergetic coefficients, the bremsstrahlung of the beta particles slowing down in ${r.spec.geometry === 'air' ? 'air' : r.spec.geometry === 'water' ? 'water' : 'soil'}, and the electrons’ dose to the skin (Help: “External exposure”).`)),
    h('li', {}, sixty
      ? 'Effective dose rate: the tissue weighting factors of Publication 60 with the remainder of Publication 72, mass-weighted with its splitting rule, without the extrathoracic airways that FGR 12’s phantom does not have; gonads the higher of testes and ovaries, colon 0.57 upper + 0.43 lower large intestine, the skin (wT 0.01) with its electrons. HE: the effective dose equivalent of ICRP 26 that FGR 12 gives (gonads 0.25, breast 0.15, red marrow and lung 0.12, thyroid and bone surface 0.03, the five highest of the other organs 0.06 each, the skin left out).'
      : 'Effective dose rate: the tissue weighting factors of Publication 103 on FGR 15’s hermaphrodite phantoms: gonads the mean of testes and ovaries, prostate/uterus the mean of the two, the remainder the mean of its 13 tissues, the skin (wT 0.01) with its electrons. The adult is FGR 15’s reference adult (the adult phantom for the male, the 15-year-old’s for the female).'),
    h('li', {}, inEq.length
      ? `With its progeny: ${inEq.map((m) => `${m.name} (${sigText(m.ratio)} Bq per Bq)`).join(', ')}, their activities once in equilibrium with ${r.entry.name}${first.days > 0 ? `, within 1 % after ${durationText(first.days)}` : ''}${notIn.length ? `; not ${notIn.join(', ')}, which never are` : ''}. The reports’ own coefficients are of the nuclide alone. The Decay chain tab has each member’s share.`
      : `${r.entry.name} has no progeny in equilibrium with it${notIn.length ? ` (${notIn.join(', ')} ${notIn.length === 1 ? 'lives' : 'live'} as long or longer, or ${notIn.length === 1 ? 'is' : 'are'} formed from one that does)` : ''}: with its progeny is the nuclide alone.`),
  ];
  const splits = out.filter((o) => (withP ? o.progeny.split : o.split));
  if (sixty && splits.length) items.push(h('li', {}, `The remainder is split at ${splits.map((o) => ageLabel(o.age, true).toLowerCase()).join(', ')}: ${(withP ? splits[0].progeny.split : splits[0].split)} takes half of its weight.`));
  if (shares) items.push(h('li', {}, `${SHARES_NOTE}${sixty ? ' The remainder’s tissues share it by their adult masses, or by the splitting rule.' : ' The remainder’s tissues share it equally; the prostate and the uterus each half of their row’s share.'}`));
  $('dcNotes').replaceChildren(h('ul', {}, items));
}
const GEOMETRY_PLACE = { air: 'the air', water: 'the water', surface: 'the ground’s surface', soil1: 'the top 1 cm of soil', soil5: 'the top 5 cm of soil', soil15: 'the top 15 cm of soil', soilInf: 'soil, to any depth' };

/* ---- the tab's tables, to save or copy --------------------------------------------- */
/* e and every tissue's dose at every age, each sex's too where they differ;
   for external exposure the rates, alone and with the progeny, in the unit
   the tab shows; the column of an intake typed; and what e is made of, each
   way it can be parted. */
function coefTables() {
  const r = state.result;
  if (!r) return null;
  const ext = external(r), out = r.out, ages = out.map((o) => ageLabel(o.age, ext));
  const [f, per] = rateOf(), unit = ext ? `Sv/${per} per Bq/${out[0].per === 'm2' ? 'm2' : 'm3'}` : 'Sv/Bq';
  const rows = [], row = (text, get) => rows.push([text, ...out.map(get)]);
  if (ext) {
    row(`Effective dose rate e (${unit})`, (o) => o.E * f);
    row(`Effective dose rate e with the progeny in equilibrium (${unit})`, (o) => o.progeny.E * f);
    if (r.system === '60') {
      row(`Effective dose equivalent HE, ICRP 26 (${unit})`, (o) => o.HE * f);
      row(`Effective dose equivalent HE with the progeny (${unit})`, (o) => o.progeny.HE * f);
    }
    for (const n of Object.keys(out[0].H)) {
      row(`H ${n} (${unit})`, (o) => o.H[n] * f);
      row(`H ${n} with the progeny (${unit})`, (o) => o.progeny.H[n] * f);
    }
  } else {
    row(`Committed effective dose e (${unit})`, (o) => o.E);
    if (r.system === '60') for (const n of Object.keys(out[0].H)) row(`H ${n} (${unit})`, (o) => o.H[n]);
    else for (const n of Object.keys(out[0].H.avg)) for (const [s, said] of [['avg', ''], ['M', ' male'], ['F', ' female']]) row(`H ${n}${said} (${unit})`, (o) => o.H[s][n]);
  }
  const amount = amountColumn(r);
  if (amount) rows.splice(1, 0, [`${amount.title}${ext && progenyView() === 'with' ? ', with the progeny' : ''} (${amount.si})`, ...amount.values.map((v) => (Number.isFinite(v) ? v : null))]);
  const parts = [];
  for (const withP of ext ? [false, true] : [false]) {
    for (const [by, name] of waysOf(r, withP)) {
      const { parts: list, total } = partsOfE(r, by, withP);
      for (const p of list) parts.push([`${name[0].toUpperCase()}${name.slice(1)}${withP ? ', with the progeny' : ''}`, p.name, by === 'region' && regionCoded(p.key) ? p.key : null, ...p.values.map((v) => v * f), ...p.values.map((v, k) => (total[k] > 0 ? 100 * v / total[k] : null))]);
    }
  }
  return {
    file: `dose-${r.entry.name}-${ext ? `external-${r.spec.geometry}` : r.spec.route}-${r.system}`,
    sheets: [
      { name: 'Coefficients', head: ['Quantity', ...ages], rows, widths: [ext ? 66 : 46, 12] },
      { name: 'What e is made of', head: ['Parted by', 'Part', 'Region code', ...ages.map((a) => `${a} (${unit})`), ...ages.map((a) => `${a} (% of e)`)], rows: parts, widths: [22, 38, 13, 20], freeze: 2 },
    ],
    about: aboutResult(r),
  };
}

part({
  tab: 'coef', draw: renderCoef, tables: coefTables,
  saved: () => ({ shares: sharesOn(), parts: partsBy() }),
  restore(kept) { if (kept.shares) $('dcShares').checked = true; if (kept.parts) choosePartsBy(kept.parts); },
});
