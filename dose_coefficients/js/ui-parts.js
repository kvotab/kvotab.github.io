/*
  dose_coefficients.html: what the effective dose is made of.

  Each tissue's share of e (the bars of the Coefficients tab's tissue table),
  and the parts e is the sum of at every age -- by the tissue that receives
  them, by the chain member or the source region they come from, for external
  exposure by the radiation -- with the figure of them beside the table of e:
  a bar for each age, the whole bar being all of e, the six largest parts in
  it and the others together.
*/
import { $, h, refill, external, ageLabel, digits, percent, sci, rateOf, rateUnit, progenyView } from './ui-base.js';
import { TISSUE_ROWS, W_60, W_REMAINDER_60, W_103, W_REMAINDER_103, REMAINDER_103 } from './tissues.js';
import { regionName, regionCoded } from './region-names.js';

/* What each row of the tissue table adds to e, as a fraction of it: the
   weighted tissues and the remainder are its terms (solid bars, adding up to
   the whole); the remainder's tissues, and the testes and ovaries behind the
   gonads, the two halves of the colon and the prostate and uterus, are parts
   of a term (light bars). The remainder's tissues share it equally in the
   ICRP 103 system, by mass in the ICRP 60 system (the engines' shares, by
   the masses at the age of the intake and the splitting rule). In the ICRP 103
   system's Male and Female views each bar is that sex's half of the term, as
   e averages the sexes. Rows outside e (eye lens, ureters, gallbladder,
   heart) and the gonad not taken in the ICRP 60 system get none. */
export function eSharesOf(r, o, view = 'avg', withProgeny = false) {
  const out = new Map();
  const ext = external(r), sixty = r.system === '60';
  const src = ext && withProgeny ? o.progeny : o;
  const E = src.E;
  if (!(E > 0)) return out;
  const order = ext ? TISSUE_ROWS.ext[r.system] : TISSUE_ROWS[r.system];
  const byView = !ext && !sixty;
  const H = byView ? o.H[view] : src.H;
  const half = byView && view !== 'avg' ? 0.5 : 1;
  const set = (name, v, part = null) => { if (v > 0) out.set(name, { v: half * v / E, part }); };
  for (const [n, w] of order.weighted) set(n, w * H[n]);
  const wRem = sixty ? W_REMAINDER_60 : W_REMAINDER_103;
  set('Remainder', wRem * H.Remainder);
  for (const n of order.remainder) set(n, wRem * (sixty ? src.remainderShares?.[n] : H[n] / order.remainder.length), 'the remainder');
  if (sixty) {
    const g = src.gonads || (H.Testes >= H.Ovaries ? 'Testes' : 'Ovaries');
    set(g, W_60.Gonads * H[g], 'the gonads');
    // The colon's halves: 0.57 and 0.43 (FGR 12's organs), to three figures for an intake (dose60.js).
    const upper = ext ? 0.57 : 0.568;
    set('Upper large intestine', W_60.Colon * upper * H['Upper large intestine'], 'the colon');
    set('Lower large intestine', W_60.Colon * (1 - upper) * H['Lower large intestine'], 'the colon');
  } else if (ext) {
    // The hermaphrodite phantoms: each gonad half of the gonads' weight, the prostate and the uterus each half of one tissue of the remainder.
    const wGonad = W_103.Gonads / 2, wHalf = W_REMAINDER_103 / 2 / REMAINDER_103.length;
    set('Testes', wGonad * H.Testes, 'the gonads');
    set('Ovaries', wGonad * H.Ovaries, 'the gonads');
    set('Prostate', wHalf * H.Prostate, 'the remainder (prostate/uterus)');
    set('Uterus', wHalf * H.Uterus, 'the remainder (prostate/uterus)');
  }
  return out;
}

/* ---- the parts e is the sum of ------------------------------------------------- */
const RADIATIONS = [['photon', 'Photons'], ['brems', 'Bremsstrahlung'], ['electron', 'Electrons (skin)']];
/** Ways to part e, by what a result has: [value, as the menu has it]. */
export const waysOf = (r, withProgeny) => [
  ['tissue', 'tissue'],
  ...(!external(r) ? [['member', 'chain member'], ['region', 'source region']] : withProgeny ? [['member', 'chain member']] : [['radiation', 'radiation']]),
];
/**
 * The parts of e, largest first by their greatest share at any age:
 * { parts: [{ key, name, values }], total }, a value for each age of the
 * result, in its unit. By tissue: the weighted tissues' terms and the
 * remainder's; by chain member and source region: what the transformations of
 * the member, or in the region, give; each way adds up to e.
 */
export function partsOfE(r, by, withProgeny = false) {
  const parts = new Map(), n = r.out.length;
  const total = r.out.map((o) => (external(r) && withProgeny ? o.progeny.E : o.E));
  r.out.forEach((o, k) => {
    const add = (key, v, name = key) => {
      if (!(v > 0)) return;
      if (!parts.has(key)) parts.set(key, { key, name, values: new Array(n).fill(0) });
      parts.get(key).values[k] += v;
    };
    if (by === 'tissue') { for (const [name, s] of eSharesOf(r, o, 'avg', withProgeny)) if (!s.part) add(name, s.v * total[k]); }
    else if (by === 'radiation') for (const [key, name] of RADIATIONS) add(key, o.parts[key].E, name);
    else if (external(r)) { for (const m of o.members) if (m.share) add(m.name, m.share.E); }
    else for (const t of o.transformations) add(by === 'member' ? t.member : t.region, t.E, by === 'member' ? t.member : regionName(t.region));
  });
  const share = (p) => Math.max(...p.values.map((v, k) => (total[k] > 0 ? v / total[k] : 0)));
  return { parts: [...parts.values()].sort((a, b) => share(b) - share(a)), total };
}

/* ---- the figure ------------------------------------------------------------------- */
const MOST = 6;          // the parts with a colour of their own; the others share a grey
let wanted = 'tissue';   // the way last chosen, taken up again when a result has it
/** The way to part e, chosen. */
export function choosePartsBy(by) { wanted = by; }
export const partsBy = () => wanted;

export function renderParts(r) {
  const withP = external(r) && progenyView() === 'with';
  const ways = waysOf(r, withP), sel = $('dcPartsBy');
  refill(sel, ways.map(([v, l]) => h('option', { value: v }, l)), 'tissue');
  sel.value = ways.some(([v]) => v === wanted) ? wanted : 'tissue';
  const by = sel.value, d = digits();
  const { parts, total } = partsOfE(r, by, withP);
  const top = parts.slice(0, MOST), rest = parts.slice(MOST);
  const f = external(r) ? rateOf()[0] : 1;
  const unit = external(r) ? rateUnit(r.out[0].per) : 'Sv per Bq';
  const shareOf = (v, k) => 100 * v / total[k];
  // The parts in the bars' order, each in the colour of its place in it.
  const shown = top.map((p, i) => ({ ...p, cls: `s${i + 1}`, says: '' }));
  if (rest.length) {
    shown.push({
      name: rest.length === 1 ? rest[0].name : `${rest.length} others`, cls: 's0', key: rest.length === 1 ? rest[0].key : null,
      values: total.map((_, k) => rest.reduce((a, p) => a + p.values[k], 0)),
      says: rest.length > 1 ? (k) => {
        const list = rest.filter((p) => p.values[k] > 0).sort((a, b) => b.values[k] - a.values[k]);
        return `: ${list.slice(0, 5).map((p) => `${p.name} ${percent(shareOf(p.values[k], k))}`).join(', ')}${list.length > 5 ? '…' : ''}`;
      } : '',
    });
  }
  $('dcPartsBars').replaceChildren(...r.out.map((o, k) => {
    const label = ageLabel(o.age, external(r));
    const there = shown.filter((p) => p.values[k] > 0);
    return h('div', { class: 'dc-parts-row' }, h('span', { class: 'dc-parts-age', 'aria-hidden': 'true' }, label),
      h('div', { class: 'dc-parts-bar', role: 'img', 'aria-label': `${label}: ${there.map((p) => `${p.name} ${percent(shareOf(p.values[k], k))}`).join(', ') || 'no dose'}` },
        there.map((p) => {
          const v = p.values[k], s = shareOf(v, k);
          return h('span', { class: p.cls, style: `flex-grow:${(s / 100).toFixed(5)}`, 'data-tip': `${p.name}, ${label === 'Adult' ? 'adult' : label.toLowerCase()}: ${percent(s)} of e, ${sci(v * f, d)} ${unit}${p.says ? p.says(k) : ''}` },
            s >= 11 ? h('b', {}, percent(s)) : null);
        })));
  }));
  $('dcPartsKey').replaceChildren(...shown.map((p) => h('li', { class: p.cls, 'data-tip': by === 'region' && p.key && regionCoded(p.key) ? `${p.key} in the publications’ tables` : null }, h('span', { class: 'dc-parts-dot' }), p.name)));
}
