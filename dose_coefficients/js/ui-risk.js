/*
  dose_coefficients.html: the Risk tab.

  The detriment-adjusted nominal risk coefficients of the selected system,
  calculated from the ICRP's inputs step by step (risk.js), beside the
  values it printed, and applied to the result calculated.
*/
import { $, h, rowHead, checked, state, part, sci, supText, noteList, unitSpan, external, ageLabel, digits, progenyView, PER_TEXT } from './ui-base.js';
import { staleNote, headlineText } from './ui-settings.js';
import { detriment103, detriment60, nominalDetriment, DOSE_LABEL, P103, P60 } from './risk.js';

let riskAge = null; // the age chosen for the tissue-by-tissue table: the place of one of the result's ages

function renderRisk() {
  const pop = checked('dcRiskPop', 'whole');
  const sixty = state.system === '60';
  const [summary, ...steps] = sixty ? risk60(pop) : risk103(pop);
  $('dcRisk').replaceChildren(...riskContext(sixty), summary, ...[].concat(steps.shift()), ...riskApplied(pop), ...steps, ...riskBases(sixty, pop));
}
/* What the coefficients are, and the steps that lead to them. */
function riskContext(sixty) {
  const p = (...kids) => h('p', { class: 'dc-formula' }, ...kids.flatMap(supText));
  const steps = sixty ? [
    'Fatal cancer per unit dose at high doses and dose rates, from the atomic bomb survivors (follow-up to 1985, DS86 doses), projected over a lifetime with multiplicative and additive models and carried to five national populations (Japan, United States, Puerto Rico, United Kingdom, China): about 10 × 10⁻² Sv⁻¹ for a population of all ages (paras B98–B113).',
    'Divided by a dose and dose-rate effectiveness factor (DDREF) of 2 for low doses and dose rates: 5 × 10⁻² Sv⁻¹, 4 × 10⁻² Sv⁻¹ for workers (para B113).',
    'Shared out over the organs by the average distribution of fatal cancers (Table B-15), with thyroid, bone surface, skin and liver from other studies (Table B-17).',
    'Non-fatal cancers added, weighted by the lethality k of each cancer: F (2 − k) (para B117, Table B-19).',
    'Weighted by the relative length of life lost, l / l̄ (Table B-18), with severe hereditary effects in all generations, 1 × 10⁻² Sv⁻¹, at 20 years lost (para B116).',
    'The relative contributions, rounded into four groups, are the tissue weighting factors (para B120).',
  ] : [
    'Lifetime risk of cancer incidence per unit dose from models fitted to the atomic bomb survivors (incidence 1958–1998, DS02 doses), excess relative and excess absolute risk, for 14 organs and tissues, averaged over the sexes (Box A.1 a).',
    'Divided by a dose and dose-rate effectiveness factor (DDREF) of 2 for low doses and dose rates, except for leukaemia, whose linear-quadratic model already allows for it (b).',
    'Carried to other populations by a weighted mix of the two models, chosen per cancer (c), and averaged over Asian (Shanghai, Osaka, Hiroshima, Nagasaki) and Euro-American (Sweden, United Kingdom, US SEER) populations: the nominal risks R (d).',
    'Adjusted for lethality k, from cancer survival statistics, and for the quality of life with a cancer that does not kill, q (e, f).',
    'Weighted by the relative cancer-free life lost l (g): the detriment, whose relative values (h) are, with judgement, the tissue weighting factors (i).',
  ];
  return [
    h('h3', { class: 'dc-h3' }, 'What these coefficients are'),
    p('A nominal risk coefficient is the ICRP’s estimate of the lifetime risk of radiation-induced cancer, or heritable disease, per sievert of effective dose, averaged over the sexes and over the ages at exposure of a representative population (all ages, or of working age), for low doses and low dose rates. It rests on the assumption that the risk is proportional to the dose there (the linear–non-threshold model) and on a factor of 2 by which the risk per sievert observed after high, brief doses is reduced.'),
    p('Detriment weights each harm for how serious it is: a cancer that kills counts fully, one that is cured counts by its lethality and the lasting effect on quality of life, and each kind of cancer by the years of life it takes compared with the average cancer. The sum over tissues, per sievert, is the detriment-adjusted nominal risk coefficient; the share of each tissue is the basis of the tissue weighting factors used for effective dose. ',
      sixty ? 'In Publication 60 it is built from fatal cancer: ' : 'In Publication 103 it is built from cancer incidence: '),
    h('ol', { class: 'dc-notes dc-steps' }, steps.map((x) => h('li', {}, ...supText(x)))),
  ];
}
/* The coefficients applied to the calculated intake: e times the total, and tissue by tissue. */
function riskApplied(pop) {
  const r = state.result;
  const ext = external(r);
  const per = ext ? `per s per Bq ${r.out[0].per === 'm2' ? 'm⁻²' : 'm⁻³'}` : 'per Bq taken in';
  const head = h('h3', { class: 'dc-h3' }, ext ? 'Applied to the calculated exposure' : 'Applied to the calculated intake', unitSpan(`nominal detriment ${per}`));
  if (!r) return [head, h('p', { class: 'dc-muted' }, 'Calculate a dose coefficient, and its nominal detriment per becquerel appears here.')];
  // External exposure: its dose rates, of the nuclide alone or with its
  // progeny as the Coefficients tab shows them; the hermaphrodite phantom's
  // ovaries for the female gonads.
  const withP = ext && progenyView() === 'with';
  const outs = !ext ? r.out : r.out.map((o) => {
    const H = withP ? o.progeny.H : o.H;
    return { age: o.age, E: withP ? o.progeny.E : o.E, H: r.system === '60' ? H : { avg: H, F: { Gonads: H.Ovaries } } };
  });
  const n = nominalDetriment(r.system, pop, outs);
  const d = digits();
  const coef = `${(100 * n.coefficient).toFixed(1)} × 10⁻² Sv⁻¹`;
  const sixty = r.system === '60';
  const sel = h('select', { id: 'dcRiskAge', 'aria-label': 'Age of the tissues’ detriments', 'data-on-change': 'dc:redraw' }, n.ages.map((a, k) => h('option', { value: k }, ageLabel(a.age, ext))));
  const k = Math.min(Number(riskAge ?? n.ages.length - 1), n.ages.length - 1);
  sel.value = String(k);
  sel.addEventListener('change', () => { riskAge = sel.value; });
  const a = n.ages[k];
  const labels = DOSE_LABEL[n.system];
  const note = staleNote(r);
  return [
    head,
    ...(note ? [note] : []),
    h('p', { class: 'dc-formula' }, ...supText(ext
      ? `${r.entry.name}, ${headlineText(r)}${withP ? ', with its progeny in equilibrium' : ', the nuclide alone'} (as the Coefficients tab shows it); coefficients for the ${pop === 'whole' ? 'whole population' : 'adult workers'} (the toggle above). Two ways: the effective dose rate e times the total coefficient, ${coef}; and tissue by tissue, each tissue’s detriment per sievert times its equivalent dose rate. Per second of exposure to a unit concentration.`
      : `${r.entry.name}, ${headlineText(r)}; coefficients for the ${pop === 'whole' ? 'whole population' : 'adult workers'} (the toggle above). Two ways: the committed effective dose e times the total coefficient, ${coef}; and tissue by tissue, each tissue’s detriment per sievert times its committed equivalent dose, which follows where the dose actually goes.`)),
    h('div', { class: note ? 'dc-table-wrap dc-dim' : 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': 'Nominal detriment by age' },
      h('thead', {}, h('tr', {}, h('th', {}, ext ? 'Age' : 'Age at intake'), h('th', {}, ...supText(ext ? `e, Sv s⁻¹ ${PER_TEXT[r.out[0].per]}` : 'e, Sv per Bq')), h('th', {}, ...supText(`e × ${coef}`)), h('th', {}, 'Tissue by tissue'),
        h('th', {}, sixty ? 'of which hereditary' : 'of which heritable'), h('th', {}, 'Ratio'), h('th', {}, sixty ? 'Fatal cancers, Σ H F' : 'Cancer cases, Σ H R'))),
      h('tbody', {}, n.ages.map((x) => h('tr', {}, rowHead({}, ageLabel(x.age, ext)), h('td', {}, sci(x.E, d)), h('td', {}, sci(x.fromE, d)), h('td', { class: 'big' }, sci(x.organ, d)),
        h('td', {}, sci(x.heritable, d)), h('td', {}, x.fromE > 0 ? (x.organ / x.fromE).toFixed(2) : '–'), h('td', {}, sci(x.risk, d))))))),
    h('h3', { class: 'dc-h3' }, 'Tissue by tissue at ', sel, unitSpan(per)),
    h('div', { class: note ? 'dc-table-wrap dc-dim' : 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': `Nominal detriment tissue by tissue, ${ageLabel(a.age, ext).toLowerCase()}` },
      h('thead', {}, h('tr', {}, h('th', {}, sixty ? 'Organ' : 'Tissue'), h('th', { class: 'text' }, ext ? 'Equivalent dose rate of' : 'Equivalent dose of'), h('th', {}, ...supText(ext ? `H, Sv s⁻¹ ${PER_TEXT[r.out[0].per]}` : 'H, Sv per Bq')), h('th', {}, ...supText('Detriment, 10⁻² Sv⁻¹')),
        h('th', {}, ext ? 'Detriment rate' : 'Detriment per Bq'), h('th', {}, 'Share'))),
      h('tbody', {}, a.parts.map((t) => h('tr', {}, rowHead({}, t.tissue), h('td', { class: 'text dim' }, labels[t.tissue] || t.tissue.toLowerCase()), h('td', {}, sci(t.H, d)),
        h('td', {}, (100 * t.D).toFixed(3)), h('td', { class: 'big' }, sci(t.detriment, d)), h('td', {}, `${(100 * t.share).toFixed(1)} %`))),
        h('tr', { class: 'sum' }, rowHead({}, 'Total'), h('td', {}), h('td', {}), h('td', {}, (100 * a.parts.reduce((s, t) => s + t.D, 0)).toFixed(3)), h('td', {}, sci(a.organ, d)), h('td', {}, '100 %'))))),
    noteList([
      'The two ways agree for a dose spread evenly through the body (a ratio of 1, apart from the rounding of the printed coefficient); where the dose gathers in a few tissues they part, because the tissue weighting factors are rounded from the relative detriments and grouped (Publication 60 para 98 makes the same point for its coefficients).',
      `The doses: sex-averaged in the ICRP 103 system, except the ovaries (the female dose: ovarian cancer is averaged over both sexes in R) and heritable effects (the mean of testes and ovaries); other solid cancers take the remainder dose. ${sixty ? 'In the ICRP 60 system severe hereditary effects take the mean of testes and ovaries (its effective dose takes the higher), and the remainder its dose as in effective dose.' : ''}`,
      `The coefficients are averages over the ages and sexes of a population; the same per-sievert values are used here for every age at intake, although the risk per sievert is higher for those exposed young (${sixty ? 'Publication 60 Table B-13' : 'Publication 103 Tables A.4.18 and A.4.19 give sex-specific values'}). The results are nominal detriment for protection purposes, not the risk of a person: the ICRP does not recommend effective dose or these coefficients for estimating individual risk (Publication 103 paras 155–161, A 164).`,
    ]),
  ];
}
/* Where each tissue's input comes from, and the weighting factor that follows. */
function riskBases(sixty, pop) {
  const d = sixty ? detriment60(pop) : detriment103(pop);
  const rows = sixty
    ? [...d.rows.map((r, i) => [r.organ, P60.basis[i], r.rel, P60.wT[i]]), [d.gonads.organ, P60.hereditaryBasis, d.gonads.rel, P60.hereditaryWT]]
    : d.rows.map((r, i) => [r.tissue, P103.basis[i], r.rel, P103.wT[i]]);
  const title = `Where each ${sixty ? 'F' : 'R'} comes from, and the weighting factor that follows`;
  return [
    h('h3', { class: 'dc-h3' }, title),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': title },
      h('thead', {}, h('tr', {}, h('th', {}, sixty ? 'Organ' : 'Tissue'), h('th', { class: 'text' }, sixty ? 'Basis of F, per 10 000 per Sv' : 'Basis of R (excess relative : excess absolute risk model)'), h('th', {}, 'Relative detriment'), h('th', { class: 'text' }, ...supText('w_T')))),
      h('tbody', {}, rows.map(([t, b, rel, w]) => h('tr', {}, rowHead({}, t), h('td', { class: 'text' }, ...supText(b)), h('td', {}, rel.toFixed(3)), h('td', { class: 'text' }, w)))))),
    h('p', { class: 'dc-formula' }, ...supText(sixty
      ? 'The relative contributions were rounded into four groups, keeping each within about a factor of 2 of its weighting factor: 0.01 bone surface and skin, 0.05 bladder, breast, liver, oesophagus, thyroid and remainder, 0.12 bone marrow, colon, lung and stomach, 0.20 gonads (para B120).'
      : 'The relative detriments were grouped, keeping each within about a factor of 2 of its weighting factor, with three judgements: cancer and heritable effects in the gonads together (0.08); thyroid at 0.04 for the sensitivity of young children; brain and salivary glands 0.01 each, from the remainder, which keeps 0.12 for its 13 tissues (paras A 157–A 162).')),
  ];
}
/* A printed value, marked where the page's differs from it by more than the
   printing's rounding and by more than 1 % (the inputs are rounded too). */
function printed(mine, value, digits, scale = 1) {
  if (value == null) return h('td', { class: 'dim' }, '–');
  const x = mine * scale;
  const off = Math.abs(x - value) > 0.5 * 10 ** -digits + 1e-9 && Math.abs(x / value - 1) > 0.01;
  return h('td', { class: off ? 'dc-off' : 'dim', 'data-tip': off ? `calculated here: ${(mine * scale).toFixed(digits + 1)}` : null }, value.toFixed(digits));
}

const kText = (k) => (k < 0.01 ? k.toFixed(3) : k.toFixed(2));
function risk103(pop) {
  const d = detriment103(pop);
  const both = { whole: pop === 'whole' ? d : detriment103('whole'), adult: pop === 'adult' ? d : detriment103('adult') };
  const sumRow = (label, r) => h('tr', {}, rowHead({}, label),
    ...['cancer', 'heritable', 'total'].flatMap((k) => [h('td', { class: 'big' }, r.table1[k].toFixed(2)), printed(r.table1[k], r.published.table1[k], 1), h('td', { class: 'dim' }, r.p60[k].toFixed(1))]));
  const sub = () => [h('th', {}, 'calculated'), h('th', {}, 'Publ. 103'), h('th', {}, 'Publ. 60')];
  const P = d.published.totals;
  return [
    h('h3', { class: 'dc-h3' }, 'Detriment-adjusted nominal risk coefficients', unitSpan('10⁻² Sv⁻¹ (per cent per Sv), Publication 103 Table 1')),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-risk-sum', 'aria-label': 'Detriment-adjusted nominal risk coefficients' },
      h('thead', {},
        h('tr', {}, h('th', { rowspan: 2 }, 'Exposed population'), h('th', { colspan: 3 }, 'Cancer'), h('th', { colspan: 3 }, 'Heritable effects'), h('th', { colspan: 3 }, 'Total')),
        h('tr', {}, sub(), sub(), sub())),
      h('tbody', {}, sumRow('Whole population', both.whole), sumRow('Adults (18–64 years)', both.adult)))),
    h('p', { class: 'dc-formula' }, 'For each tissue: detriment D = R · (k + q (1 − k)) · l, with the non-fatal weight q = q', h('sub', {}, 'min'), ' + (1 − q', h('sub', {}, 'min'), ') k',
      ' (Publication 103 Annex A, paras A 141–A 147). Cancer = ΣD over the cancers; heritable effects = R · (k + q (1 − k)) of the gonads; total = ΣD.'),
    h('h3', { class: 'dc-h3' }, `Tissue by tissue: ${d.label}`, unitSpan('cases per 10 000 persons per Sv, Annex A Table A.4.1')),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-risk-steps', 'aria-label': `Tissue by tissue: ${d.label}` },
      h('thead', {}, h('tr', {}, h('th', {}, 'Tissue'), h('th', {}, 'Nominal risk R'), h('th', {}, 'Lethality k'), h('th', {}, 'Non-fatal weight q'),
        h('th', { class: 'nw' }, 'R · (k + q (1 − k))'), h('th', {}, 'Relative life lost l'), h('th', {}, 'Detriment D'), h('th', {}, 'Relative'), h('th', {}, 'Publ. 103 D'), h('th', {}, 'Publ. 103 relative'))),
      h('tbody', {},
        d.rows.map((r) => h('tr', {}, rowHead({}, r.tissue), h('td', {}, pop === 'whole' ? r.R.toFixed(1) : String(r.R)), h('td', { 'data-tip': `printed ${r.kPrinted}` }, r.k.toFixed(3)), h('td', {}, r.q.toFixed(3)),
          h('td', {}, r.adjusted.toFixed(1)), h('td', {}, r.l.toFixed(2)), h('td', { class: 'big' }, r.D.toFixed(1)), h('td', {}, r.rel.toFixed(3)),
          printed(r.D, r.published.D, 1), printed(r.rel, r.published.rel, 3))),
        h('tr', { class: 'sum' }, rowHead({}, 'Total'), h('td', {}, d.total.R.toFixed(pop === 'whole' ? 1 : 0)), h('td', {}), h('td', {}), h('td', {}, d.total.adjusted.toFixed(1)), h('td', {}),
          h('td', {}, d.total.D.toFixed(1)), h('td', {}, '1.000'), printed(d.total.D, P.D, 0), h('td', { class: 'dim' }, '1.000'))))),
    noteList([
      ['The nominal risks R are lifetime risks of cancer incidence from models fitted to the atomic bomb survivors (excess relative and excess absolute risk), averaged over the sexes, divided by a dose and dose-rate effectiveness factor of 2 (leukaemia: its linear-quadratic model), weighted between the two models (breast and bone marrow absolute only, thyroid and skin relative only, lung 30:70, others 50:50) and averaged over Asian and Euro-American populations; bone and skin are taken from Publication 60, heritable effects are 20 cases per 10 000 per Sv over two generations, 60 % of that for adults (Box A.1, paras A 105–A 124). The life tables and age weights of those averages are not in Annex A, so the calculation here starts from R: ',
        pop === 'whole' ? 'the one-decimal values of Table A.4.2.' : 'Table A.4.1b gives them as whole numbers, which is why single tissues differ from the printed detriment by a few per cent.'],
      'Lethality k from the survival statistics of the US SEER programme (para A 122). Table A.4.5 prints q with a digit more than Table A.4.1 prints k, so k is taken as (q − qmin)/(1 − qmin); qmin is 0.1, 0.2 for thyroid and 0 for skin (para A 145). Pointing at k, or tapping it, shows the printed value.',
      'Relative life lost l: the average years of life lost from the cancer, relative to the average over all cancers (para A 147).',
      'Table 1 lists for heritable effects the lethality-adjusted risk (0.2 and 0.1, para A 164), not its detriment (0.25 and 0.15), while its total includes the detriment. The relative detriments are the basis of the tissue weighting factors, grouped and adjusted by judgement (paras A 157–A 162).',
      'The ICRP intends these coefficients for populations, not for estimating the risk of an individual (para A 164).',
    ]),
  ];
}
function risk60(pop) {
  const d = detriment60(pop);
  const both = { whole: pop === 'whole' ? d : detriment60('whole'), adult: pop === 'adult' ? d : detriment60('adult') };
  const sumRow = (label, r) => h('tr', {}, rowHead({}, label),
    ...['fatal', 'nonfatal', 'hereditary', 'total'].flatMap((k) => [h('td', { class: 'big' }, r.table3[k].toFixed(2)), printed(r.table3[k], r.published.table3[k], 1)]));
  const sub = () => [h('th', {}, 'calculated'), h('th', {}, 'Publ. 60')];
  const whole = pop === 'whole';
  const g = d.gonads;
  return [
    h('h3', { class: 'dc-h3' }, 'Nominal probability coefficients for stochastic effects', unitSpan('10⁻² Sv⁻¹ (per cent per Sv), Publication 60 Table 3')),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-risk-sum', 'aria-label': 'Nominal probability coefficients for stochastic effects' },
      h('thead', {},
        h('tr', {}, h('th', { rowspan: 2 }, 'Exposed population'), h('th', { colspan: 2 }, 'Fatal cancer'), h('th', { colspan: 2 }, 'Non-fatal cancer'), h('th', { colspan: 2 }, 'Severe hereditary effects'), h('th', { colspan: 2 }, 'Total')),
        h('tr', {}, sub(), sub(), sub(), sub())),
      h('tbody', {}, sumRow('Adult workers', both.adult), sumRow('Whole population', both.whole)))),
    h('p', { class: 'dc-formula' }, 'For each organ: detriment D = F · (l / l̄) · (2 − k): the fatal cancers F, plus the non-fatal ones, (1 − k) F / k, weighted by the lethality k, both times the relative length of life lost l / l̄ with l̄ = 15.0 years (Publication 60 Annex B, paras B115–B119). Fatal = ΣF; non-fatal = Σ F (1 − k) l / l̄; hereditary = the severe hereditary effects times 20 / 15.'),
    h('h3', { class: 'dc-h3' }, `Organ by organ: ${d.label}`, unitSpan(`per 10 000 persons per Sv, Annex B Table B-20${whole ? '' : ' with 80 % of F; Table 4 in 10⁻² Sv⁻¹'}`)),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-risk-steps', 'aria-label': `Organ by organ: ${d.label}` },
      h('thead', {}, h('tr', {}, h('th', {}, 'Organ'), h('th', {}, 'Fatal cancer F'), h('th', {}, 'Life lost l, years'), h('th', {}, 'l / l̄'), h('th', {}, 'Lethality k'), h('th', {}, '2 − k'),
        h('th', {}, 'Detriment D'), h('th', {}, 'Relative'), ...(whole ? [h('th', {}, 'Publ. 60 D'), h('th', {}, 'Publ. 60 relative')] : []), h('th', {}, 'Publ. 60 Table 4'))),
      h('tbody', {},
        d.rows.map((r) => h('tr', {}, rowHead({}, r.organ), h('td', {}, String(+r.F.toFixed(2))), h('td', {}, r.lYears.toFixed(1)), h('td', {}, r.lRel.toFixed(3)), h('td', {}, kText(r.k)),
          h('td', {}, r.twoMinusK.toFixed(3)), h('td', { class: 'big' }, r.D.toFixed(1)), h('td', {}, r.rel.toFixed(3)),
          ...(whole ? [printed(r.D, r.published.product, 1), printed(r.rel, r.published.rel, 3)] : []), printed(r.D, r.published.table4, 2, 0.01))),
        h('tr', {}, rowHead({}, 'Gonads (severe hereditary)'), h('td', { 'data-tip': 'severe hereditary effects, not fatal cancer' }, `(${g.H})`), h('td', {}, g.lYears.toFixed(1)), h('td', {}, g.lRel.toFixed(3)), h('td', {}), h('td', {}),
          h('td', { class: 'big' }, g.D.toFixed(1)), h('td', {}, g.rel.toFixed(3)), ...(whole ? [printed(g.D, g.published.product, 1), printed(g.rel, g.published.rel, 3)] : []), printed(g.D, g.published.table4, 2, 0.01)),
        h('tr', { class: 'sum' }, rowHead({}, 'Total'), h('td', {}, String(+d.sumF.toFixed(2))), h('td', {}), h('td', {}), h('td', {}), h('td', {}), h('td', {}, d.total.toFixed(1)), h('td', {}, '1.000'),
          ...(whole ? [printed(d.total, d.published.total, 1), h('td', { class: 'dim' }, '1.000')] : []), printed(d.total, d.published.table4.total, 1, 0.01))))),
    noteList([
      'F (Table B-17): the distribution of fatal cancers over the organs (Table B-15: five national populations, multiplicative and additive transfer) times 5 × 10⁻² Sv⁻¹, which is about 10 × 10⁻² Sv⁻¹ for high doses divided by a dose and dose-rate effectiveness factor of 2 (para B113); thyroid, bone surface, skin and liver come from other studies and are taken out of the remainder (paras B107–B114).',
      'Life lost l (Table B-18) relative to l̄ = 15.0 years, the average over all fatal cancers; bone surface, liver, skin and thyroid are set to l̄, severe hereditary effects to 20 years (para B116). Lethality k: Table B-19 (bone marrow as acute leukaemia, bone surface as bone); the remainder’s 0.71 as Table B-20 uses it.',
      'Adult workers: 80 % of F (para B119) and 0.6 × 10⁻² Sv⁻¹ of severe hereditary effects (para 89). Table 4 prints the workers’ bone surface as 0.06 where 80 % of 0.065 gives 0.05.',
      'Table 3 counts fatal cancer without the life-lost weight (its footnote: for fatal cancer the detriment is the probability), so its fatal and non-fatal parts sum to 5.97 and 4.78 where Table 4’s aggregated cancer detriment, weighted throughout, is 5.92 and 4.74; both round to the same totals, 7.3 and 5.6. The relative contributions are the basis of the tissue weighting factors, rounded into four groups (para B120).',
      'The ICRP gives these coefficients for populations of both sexes and a wide range of ages (Table 4, footnote 1).',
    ]),
  ];
}

part({ tab: 'risk', draw: renderRisk });
