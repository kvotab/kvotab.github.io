/*
  dose_coefficients.html: the Decay chain tab.

  The members of the chain that the calculation follows, what each is
  produced from and emits, and after a calculation where the transformations
  were counted; for external exposure each member's activity once in
  equilibrium with the parent, and its share of the dose rate with the
  progeny.
*/
import { $, h, refill, part, sci, percent, sigText, halfLife, durationText, ageLabel, digits, rateOf, rateText } from './ui-base.js';
import { decayLabel } from './ui-decay.js';
import { shownSystem, paneHead, staleNote } from './ui-settings.js';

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
  const kindText = { parent: 'intake', independent: 'own model (independent kinetics)', spec: 'the model the parent element’s OIR section gives it', decay: 'decays where it is formed', mirror: 'shares the kinetics of the member it comes from', gas: 'noble gas', shared: 'parent’s model (shared kinetics)', 'own model': 'own model (independent kinetics)' };
  const o = chainAge(r, 'Transformations at age ', false);
  const perMember = new Map();
  for (const t of o?.transformations || []) perMember.set(t.member, (perMember.get(t.member) || 0) + t.n);
  $('dcChainTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Member'), h('th', {}, 'Half-life'), h('th', { class: 'text' }, 'Produced from'),
      h('th', {}, 'Alpha, MeV'), h('th', {}, 'Electron, MeV'), h('th', {}, 'Photon, MeV'), h('th', {}, 'Transformations per Bq'), h('th', { class: 'text' }, 'In the body'))),
    h('tbody', {}, members.map((m, j) => h('tr', {},
      ...memberCells(s, members, j),
      ...(m.E || [null, null, null]).map((x) => h('td', {}, mev(x))),
      h('td', {}, r ? sci(perMember.get(m.name) || 0, 3) : '–'),
      h('td', { class: 'text' }, kindText[m.kind] || m.kind || '')))));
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
  const rows = (o.transformations || []).filter((t) => t.n > 0).sort((a, b) => b.n - a.n);
  const total = rows.reduce((a, t) => a + t.n, 0);
  $('dcUTable').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'Member'), h('th', { class: 'text' }, 'Source region'), h('th', {}, 'Transformations per Bq'), h('th', {}, 'Share'))),
    h('tbody', {}, rows.slice(0, 80).map((t) => h('tr', {}, h('td', {}, t.member), h('td', { class: 'text' }, t.region), h('td', {}, sci(t.n, 3)), h('td', {}, `${(100 * t.n / total).toFixed(2)} %`))),
      rows.length > 80 ? h('tr', {}, h('td', { colspan: 4, class: 'dim' }, `and ${rows.length - 80} more, each under ${sci(rows[79].n, 2)}`)) : null));
}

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

const mev = (x) => (x > 0 ? (x >= 0.001 ? x.toFixed(4) : x.toExponential(2)) : '–');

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
/* A member's first cells: its name (and what the decay data call the state, where that is another name), its half-life and what it is produced from. */
function memberCells(s, members, j) {
  const m = members[j];
  const from = s.first.branches.filter((b) => b.to === j).map((b) => `${members[b.from].name} (${b.b < 0.9999 ? `${+(100 * b.b).toPrecision(3)} %` : '100 %'})`);
  return [
    h('td', {}, m.name, m.other ? h('span', { class: 'dc-other-name', 'data-tip': `${decayLabel(s.decay, s.system)} calls this state ${m.other}; the page keeps ${s.system === '60' ? 'Publication 119’s' : 'ICRP 107’s'} name (Help: “Decay data”)` }, ` (${m.other})`) : null),
    h('td', {}, halfLife(m.T)),
    h('td', { class: 'text' }, from.join(', ') || '—'),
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

part({ tab: 'chain', draw: renderChain });
