/*
  dose_coefficients.html: the Decay chain tab.

  The members of the chain that the calculation follows, what each is
  produced from and emits, and after a calculation where the transformations
  were counted and what of e they give; for external exposure each member's
  activity once in equilibrium with the parent, and its share of the dose
  rate with the progeny.
*/
import { $, h, rowHead, refill, part, drawTab, sci, percent, sigText, halfLife, durationText, ageLabel, digits, rateOf, rateText } from './ui-base.js';
import { decayLabel } from './ui-decay.js';
import { shownSystem, paneHead, staleNote, aboutShown } from './ui-settings.js';
import { regionName, regionCoded } from './region-names.js';

/* The table of the source regions: its order ('n' transformations, 'E' the dose they give), and whether all its rows are shown or the first MOST. */
const MOST = 80;
const table = { by: 'n', all: false };
const KIND = { parent: 'intake', independent: 'own model (independent kinetics)', spec: 'the model the parent element’s OIR section gives it', decay: 'decays where it is formed', mirror: 'shares the kinetics of the member it comes from', gas: 'noble gas', shared: 'parent’s model (shared kinetics)', 'own model': 'own model (independent kinetics)' };
const kindOf = (m) => KIND[m.kind] || m.kind || '';
/* What the transformations of a member, or in a region, add up to: { n, E } by the key. */
function sumBy(o, key) {
  const out = new Map();
  for (const t of o?.transformations || []) { const at = out.get(t[key]) || { n: 0, E: 0 }; at.n += t.n; at.E += t.E || 0; out.set(t[key], at); }
  return out;
}

function renderChain() {
  const s = shownSystem();
  $('dcChainEmpty').hidden = !!s;
  $('dcChain').hidden = !s;
  if (!s) return;
  paneHead('dcChainHead', s);
  const ext = !!s.first?.external;
  $('dcUTable').closest('.dc-table-wrap').hidden = ext;
  $('dcUTable').closest('.dc-table-wrap').previousElementSibling.hidden = ext;
  const r = s.run; // what is counted comes with a run
  chainStale(r);
  if (ext) { renderChainExternal(s); return; }
  const first = s.first;
  const members = first.members;
  const o = chainAge(r, 'Transformations and dose at age ', false);
  const perMember = sumBy(o, 'member'), ofE = (E) => (o?.E > 0 ? percent(100 * E / o.E) : '–');
  $('dcChainTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Member'), h('th', {}, 'Half-life'), h('th', { class: 'text' }, 'Produced from'),
      h('th', {}, 'Alpha, MeV'), h('th', {}, 'Electron, MeV'), h('th', {}, 'Photon, MeV'), h('th', {}, 'Transformations per Bq'), h('th', {}, 'Share of e'), h('th', { class: 'text' }, 'In the body'))),
    h('tbody', {}, members.map((m, j) => h('tr', {},
      ...memberCells(s, members, j),
      ...(m.E || [null, null, null]).map((x) => h('td', {}, mev(x))),
      h('td', {}, r ? sci(perMember.get(m.name)?.n || 0, 3) : '–'),
      h('td', {}, r ? ofE(perMember.get(m.name)?.E || 0) : '–'),
      h('td', { class: 'text dc-words' }, kindOf(m))))));
  const dropped = first.dropped || [], minor = first.minor || [];
  $('dcChainNote').textContent = [
    dropped.length ? `Left out by the cut-off: ${dropped.join(', ')}.` : '',
    minor.length ? `Not followed, as in the ICRP’s calculations (what comes by them, their own energy and that of all after them, is under a thousandth of the chain’s over 50 years and over its first year): ${minor.join(', ')}.` : '',
  ].filter(Boolean).join(' ') || 'The whole chain is followed.';
  chainDecayNotes(s, members, true);
  if (!r) {
    $('dcUTable').replaceChildren(h('tbody', {}, h('tr', {}, h('td', { class: 'dim' }, 'Counted as the doses are calculated: press Calculate.'))));
    return;
  }
  const { by } = table, rows = (o.transformations || []).filter((t) => t.n > 0).sort((a, b) => b[by] - a[by] || b.n - a.n);
  const total = rows.reduce((a, t) => a + t.n, 0), shown = table.all ? rows : rows.slice(0, MOST), rest = rows.length - shown.length;
  const head = (key, text) => h('th', { 'aria-sort': by === key ? 'descending' : 'none' }, h('button', { type: 'button', class: 'dc-sort', 'data-on-click': 'dc:chainSort', 'data-by': key }, text));
  $('dcUTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Member'), h('th', { class: 'text' }, 'Source region'), head('n', 'Transformations per Bq'), h('th', {}, 'Share'), head('E', 'Dose, Sv per Bq'), h('th', {}, 'Share of e'))),
    h('tbody', {}, shown.map((t) => h('tr', {}, rowHead({}, t.member),
      rowHead({ class: 'text dc-words' }, regionName(t.region), regionCoded(t.region) ? [' ', h('span', { class: 'dc-code' }, t.region)] : null),
      h('td', {}, sci(t.n, 3)), h('td', {}, percent(100 * t.n / total)), h('td', {}, sci(t.E, digits())), h('td', {}, ofE(t.E)))),
    rest > 0 ? h('tr', {}, h('td', { colspan: 6, class: 'dim' }, h('button', { type: 'button', class: 'dc-link', 'data-on-click': 'dc:chainAll' }, `Show ${rest === 1 ? 'the one more' : `the ${rest} more`}`), `, each under ${sci(rows[shown.length - 1][by], 2)}`)) : null));
}
/** The table of the source regions in another order, or all of it. */
export function chainSort(by) { table.by = by; drawTab('chain'); $('dcUTable').querySelector(`[data-by="${by}"]`)?.focus(); }
export function chainAll() { table.all = true; drawTab('chain'); }

/* External exposure: the whole chain, each member's activity per becquerel of
   the parent once in equilibrium with it, and after a calculation each
   member's own e and its share of e with the progeny. */
function renderChainExternal(s) {
  const r = s.run;
  const first = s.first, chain = first.chain;
  const o = chainAge(r, 'Shares at age ', true);
  const d = digits(), [f] = rateOf();
  const byName = new Map((o?.members || []).map((m) => [m.name, m]));
  // Alpha particles give no external dose: the electron and photon energies only.
  $('dcChainTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Member'), h('th', {}, 'Half-life'), h('th', { class: 'text' }, 'Produced from'),
      h('th', {}, 'Electron, MeV'), h('th', {}, 'Photon, MeV'), h('th', { 'data-tip': 'Its activity per becquerel of the parent once in equilibrium with it' }, 'Bq per Bq'),
      h('th', { 'data-tip': o ? `Its own effective dose rate, ${rateText(o.per)}` : null }, 'e alone'), h('th', { 'data-tip': 'Its part of the effective dose rate with the progeny' }, 'Share'))),
    h('tbody', {}, chain.map((m, j) => {
      const x = byName.get(m.name);
      return h('tr', {},
        ...memberCells(s, chain, j),
        ...(m.E || [null, null, null]).slice(1).map((v) => h('td', {}, mev(v))),
        h('td', { class: m.ratio == null ? 'dim' : '' }, j === 0 ? '1' : m.ratio == null ? 'never' : sigText(m.ratio)),
        h('td', {}, x?.E != null ? sci(x.E * f, d) : '–'),
        h('td', {}, x?.share && o.progeny.E > 0 ? percent(100 * x.share.E / o.progeny.E) : '–'));
    })));
  const notIn = chain.filter((m) => m.ratio == null).map((m) => m.name);
  $('dcChainNote').textContent = `Bq per Bq: each member’s activity once in equilibrium with ${chain[0].name}, which a member shorter-lived than it and formed only from members that are reaches${first.days > 0 ? `, within 1 % after ${durationText(first.days)}` : ''}; ${notIn.length ? `never: ${notIn.join(', ')}` : 'the whole chain does'}.${o ? ` e alone in ${rateText(o.per)}; its share of e with the progeny.` : ''}`;
  chainDecayNotes(s, chain, false);
}

const mev = (x) => (x > 0 ? (x >= 0.001 ? x.toFixed(4) : sci(x, 3)) : '–');

/* The notice over the tab where the run shown is not of the current settings. */
function chainStale(r) {
  const note = staleNote(r);
  $('dcChainStale').replaceChildren(...(note ? [note] : []));
  $('dcChainStale').hidden = !note;
  $('dcChain').classList.toggle('dc-stale', !!note);
}
/* The age whose numbers the tables show, one of a run's: its result there, or null before any run. */
function chainAge(r, label, ext) {
  const sel = $('dcChainAge');
  sel.closest('label').hidden = !r;
  sel.closest('label').firstChild.textContent = label;
  if (!r) return null;
  refill(sel, r.out.map((o, k) => h('option', { value: k }, ageLabel(o.age, ext))), String(r.out.length - 1));
  return r.out[Number(sel.value)];
}
/* A radionuclide on the Chart of Nuclides page, which opens at the one its address names. A second isomer (Sb-124n) has no address there: its nuclide, which lists it. */
const onChart = (name) => h('a', { href: `./ensdf.html#${name.replace(/n$/, '')}`, target: '_blank', rel: 'noopener' }, name);
/* A member's first cells: its name (and what the decay data call the state, where that is another name), its half-life and what it is produced from. */
function memberCells(s, members, j) {
  const m = members[j];
  const from = s.first.branches.filter((b) => b.to === j).flatMap((b, k) => [k ? ', ' : '', h('span', { class: 'dc-piece' }, `${members[b.from].name} (${b.b < 0.9999 ? +(100 * b.b).toPrecision(3) : 100} %)`)]);
  return [
    rowHead({}, onChart(m.name), m.other ? h('span', { class: 'dc-other-name', 'data-tip': `${decayLabel(s.decay, s.system)} calls this state ${m.other}; the page keeps ${s.system === '60' ? 'Publication 119’s' : 'ICRP 107’s'} name (Help: “Decay data”)` }, ` (${m.other})`) : null),
    h('td', {}, halfLife(m.T)),
    h('td', { class: 'text' }, from.length ? from : '—'),
  ];
}
/* How decay data made from ENSDF were read for these members, where it took a rule of the page's. */
function chainDecayNotes(s, members, howMade) {
  const noted = members.filter((m) => m.decayNotes?.length);
  $('dcChainDecay').hidden = !s.decay;
  if (!s.decay) { $('dcChainDecay').replaceChildren(); return; }
  const made = howMade ? `, made ${s.decay.startsWith('open:') ? 'in this browser' : 'on this site'} from the release’s decay data sets` : '';
  $('dcChainDecay').replaceChildren(...[
    h('p', {}, `Decay data: ${decayLabel(s.decay, s.system)}${made} (Help: “Decay data”). `,
      noted.length ? 'Where a data set needed a rule of the page’s:' : 'None of these members needed a rule beyond reading their data sets.'),
    noted.length ? h('ul', {}, noted.map((m) => h('li', {}, h('b', {}, m.name), ': ', m.decayNotes.join('; ')))) : null,
  ].filter(Boolean));
}

/* ---- the tables, to save ---------------------------------------------------------- */
/** The chain and, after a calculation, each member's and each region's transformations and dose at every age; for external exposure each member's activity in equilibrium and its dose rates. */
function chainTables() {
  const s = shownSystem();
  if (!s) return null;
  const r = s.run, first = s.first, ext = !!first.external, members = ext ? first.chain : first.members, out = r?.out || [];
  const from = (j) => first.branches.filter((b) => b.to === j).map((b) => `${members[b.from].name} (${+(100 * b.b).toPrecision(6)} %)`).join(', ');
  const ages = out.map((o) => ageLabel(o.age, ext)), [f, per] = rateOf();
  const head = ['Member', 'Half-life', 'Half-life (days)', 'Produced from', 'Alpha (MeV)', 'Electron (MeV)', 'Photon (MeV)'];
  const first6 = (m, j) => [m.name, halfLife(m.T), m.T > 0 ? m.T : null, from(j), ...(m.E || [null, null, null])];
  const about = [...aboutShown(s), first.dropped?.length ? ['Left out by the cut-off', first.dropped.join(', ')] : null, first.minor?.length ? ['Not followed, as in the ICRP’s calculations', first.minor.join(', ')] : null].filter(Boolean);
  const file = `chain-${s.entry.name}-${ext ? `external-${s.spec.geometry}` : s.spec.route}-${s.system}`;
  if (ext) {
    const unit = `Sv/${per} per Bq/${out[0]?.per || 'm3'}`, of = (o, m) => (o.members || []).find((x) => x.name === m.name);
    return { file, about, sheets: [{ name: 'Decay chain', widths: [12, 14, 16, 30, 14], freeze: 1,
      head: [...head, 'Bq per Bq in equilibrium', ...ages.map((a) => `e alone, ${a} (${unit})`), ...ages.map((a) => `Part of e with the progeny, ${a} (${unit})`)],
      rows: members.map((m, j) => [...first6(m, j), j === 0 ? 1 : m.ratio ?? 'never', ...out.map((o) => { const v = of(o, m)?.E; return v == null ? null : v * f; }), ...out.map((o) => { const v = of(o, m)?.share?.E; return v == null ? null : v * f; })]) }] };
  }
  const sums = out.map((o) => sumBy(o, 'member'));
  const sheets = [{ name: 'Decay chain', widths: [12, 14, 16, 30, 14], freeze: 1,
    head: [...head, 'In the body', ...ages.map((a) => `Transformations per Bq, ${a}`), ...ages.map((a) => `Dose from it, ${a} (Sv/Bq)`)],
    rows: members.map((m, j) => [...first6(m, j), kindOf(m), ...sums.map((x) => x.get(m.name)?.n ?? 0), ...sums.map((x) => x.get(m.name)?.E ?? 0)]) }];
  if (r) {
    const rows = new Map();
    out.forEach((o, k) => { for (const t of o.transformations || []) {
      const key = `${t.member}|${t.region}`;
      if (!rows.has(key)) rows.set(key, [t.member, t.region, regionName(t.region), ...ages.map(() => 0), ...ages.map(() => 0)]);
      rows.get(key)[3 + k] = t.n;
      rows.get(key)[3 + ages.length + k] = t.E ?? 0;
    } });
    const last = 2 + ages.length;
    sheets.push({ name: 'Source regions', widths: [12, 14, 36, 16], freeze: 3, head: ['Member', 'Source region', 'In words', ...ages.map((a) => `Transformations per Bq, ${a}`), ...ages.map((a) => `Dose from it, ${a} (Sv/Bq)`)],
      rows: [...rows.values()].filter((x) => x.slice(3, 3 + ages.length).some((v) => v > 0)).sort((a, b) => b[last] - a[last]) });
  }
  return { file, sheets, about };
}

part({ tab: 'chain', draw: renderChain, tables: chainTables });
