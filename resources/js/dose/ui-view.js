/*
  dose_coefficients.html: what the Model tab's drawing shows.

  The model as it is, with the transfer coefficients on its arrows at the
  age chosen; or, after a calculation, its boxes as buckets, each filled
  from the bottom to its share, at one of the calculation's output times and
  for the age at intake chosen, of the member's activity in the body, or of
  the effective dose -- received up to then, or its rate there -- from the
  activity of the member or of the whole chain (each nuclide counted in the
  box of the same name, or, where formed in a compartment of another
  member's model, in that compartment's box). What the drawing has no box
  for (the respiratory tract, the mouth and the oesophagus, ...) is listed
  under the slider. Run through moves the time from the first output to the
  last in about seven seconds, as ensdf.html's Inventory does. The time is
  kept, not the slider's position: each age's outputs have the corners of
  its own rate tables, so another age shows its nearest time.
*/
import { $, h, part, sci, percent, sinceText, ageWords } from './ui-base.js';
import { shownSystem } from './ui-settings.js';
import { fillBoxes } from './diagram.js';
import { key as placeName, regionKey } from './regions.js';

/* What is shown ('model', 'activity' or 'dose'), which dose ('received' or
   its 'rate') and from what (the 'member' or the 'chain'), the time and the
   age chosen, and the animation frame asked for while it runs through. */
export const VIEW = { show: 'model', dose: 'received', from: 'member', time: 1, age: null, frame: 0 };

const RUN_THROUGH_MS = 7000;
// Bq per Bq taken in: below it the integrator's absolute tolerance (1E-14 in
// each compartment) blurs the shares, and a negative round-off can show.
const BUCKET_FLOOR = 1e-10;
const bucketPct = (f) => (f > 0 ? percent(100 * f) : '0 %');
const bucketWhen = (days) => (days > 0 ? `${sinceText(days)} after intake` : 'At intake');
function nearestTime(times, t) {
  let best = 0, off = Infinity;
  times.forEach((x, i) => { const d = Math.abs(Math.log((x || 1e-9) / (t || 1e-9))); if (d < off) { off = d; best = i; } });
  return best;
}

/* A calculation shown whose series hold the activity and the dose by place. */
export const fillable = (r) => !!(r?.run && r.run.out.every((o) => o.series?.places && o.series.dosePlaces));
/* What the drawing shows: the choice where the boxes can be filled, else the model. */
export const viewShown = (r, model) => (fillable(r) && model?.compartments?.length ? VIEW.show : 'model');
/* The calculation's series for the age at intake chosen, or null. */
export function viewSeries() {
  const r = shownSystem();
  if (!fillable(r)) return null;
  const k = r.run.ages.indexOf(Number($('dcModelAge').value));
  return k >= 0 ? { o: r.run.out[k], ser: r.run.out[k].series } : null;
}
/* The places (worker.js placeOf) a box holds: its compartments by name, and
   a box of the contents of the gut or the bladder its region; for the whole
   chain also the progeny formed in its compartments (f:). */
function nodePlaces(g, formed) {
  const names = (g.getAttribute('data-names') || '').split('|').filter(Boolean);
  const keys = names.map((n) => `n:${placeName(n)}`);
  if (formed) for (const n of names) keys.push(`f:${placeName(n)}`);
  if (g.classList.contains('content')) keys.push(`r:${regionKey(g.getAttribute('data-region'))}`);
  return keys;
}
/* One output time of a view: what fills the boxes, as [the key a box
   claims, member, value], their total, the activity behind them, and
   whether there is too little to share out (the activity under the floor,
   or no dose yet). */
function viewAt(ser, ti, m, show, chain) {
  const pos = (y) => (y > 0 ? y : 0);
  const ms = chain ? ser.members.map((x, j) => j) : [m];
  const items = [];
  if (show === 'activity') {
    for (const [x, ys] of Object.entries(ser.places[m] || {})) items.push([x, m, pos(ys[ti])]);
  } else {
    const src = VIEW.dose === 'rate' ? ser.ratePlaces : ser.dosePlaces;
    for (const j of ms) for (const [x, ys] of Object.entries(src[j] || {})) items.push([chain ? x : (ser.placeKey[j]?.[x] ?? x), j, pos(ys[ti])]);
  }
  const total = items.reduce((a, it) => a + it[2], 0);
  const act = ms.reduce((a, j) => a + Object.values(ser.places[j] || {}).reduce((b, ys) => b + pos(ys[ti]), 0), 0);
  return { items, total, act, empty: show === 'dose' && VIEW.dose === 'received' ? !(total > 0) : !(act >= BUCKET_FLOOR) };
}
/* What a view has no box for at one time: by place (the airways, the parts
   of the tract not drawn, ...), and for the whole chain each member's other
   places together. */
function viewRest(ser, at, claim, chain) {
  const rest = new Map();
  for (const [x, j, y] of at.items) {
    if (!(y > 0) || claim.has(x)) continue;
    const apart = chain && !/^[lr]:/.test(x);
    const key = apart ? `m:${j}` : x;
    const c = rest.get(key) || { label: apart ? `${ser.members[j]}, not in this drawing` : ser.placeLabel?.[x] || x.slice(2), v: 0, at: new Map(), order: apart ? 1e6 + j : Object.keys(ser.placeLabel || {}).indexOf(x) };
    c.v += y;
    const where = ser.placeLabel?.[x] || x.slice(2);
    c.at.set(where, (c.at.get(where) || 0) + y);
    rest.set(key, c);
  }
  return rest;
}
/* The parts of a view that must not change size as the time moves, so that
   the drawing under them keeps its place: the list of what is not drawn
   (every place that holds a share at some time; elsewhere at 0 %) and the
   longest notes, which reserve the note's height. */
const VIEW_FRAME = new WeakMap();
function viewFrame(ser, key, make) {
  let f = VIEW_FRAME.get(ser);
  if (!f || f.key !== key) VIEW_FRAME.set(ser, f = { key, ...make() });
  return f;
}
export function renderView() {
  const svg = $('dcDiagram').querySelector('svg');
  const r = shownSystem();
  const m = Number($('dcModelMember').value) || 0;
  const show = svg && !$('dcDiagram').hidden ? viewShown(r, r?.first?.models?.[m]) : 'model';
  const v = show === 'model' ? null : viewSeries();
  $('dcBuckets').hidden = !v;
  if (!v) { viewStop(); if (svg) fillBoxes(svg, null); return; }
  const { o, ser } = v;
  const ti = nearestTime(ser.times, VIEW.time);
  const when = bucketWhen(ser.times[ti]);
  const slider = $('dcBucketsT');
  slider.max = String(ser.times.length - 1);
  slider.value = String(ti);
  slider.setAttribute('aria-valuetext', when);
  $('dcBucketsTime').textContent = when;
  const age = Number($('dcModelAge').value);
  const intake = `for an intake at ${ageWords(age)}`;
  const name = ser.members[m], per = m === 0 ? 'per Bq taken in' : `per Bq of ${ser.members[0]} taken in`;
  const chain = show === 'dose' && VIEW.from === 'chain' && ser.members.length > 1;
  const what = show === 'activity' ? `of the ${name} in the body` : VIEW.dose === 'rate' ? 'of the effective dose rate' : 'of the effective dose received so far';
  const unit = show === 'activity' ? 'Bq' : VIEW.dose === 'rate' ? 'Sv per day' : 'Sv';
  const from = chain ? 'the whole chain in the body' : `the ${name} in the body`;
  const noteOf = (at) => {
    if (at.empty) {
      if (show === 'dose' && VIEW.dose === 'received') return `No dose received yet, ${intake}.`;
      return at.act > 0 ? `Less than ${sci(BUCKET_FLOOR, 1)} Bq of ${chain ? 'the chain' : name} in the body ${per}, ${intake}: too little for the calculation to share out among the boxes.`
        : `No ${chain ? 'activity of the chain' : name} in the body, ${intake}.`;
    }
    return show === 'activity' ? `${sci(at.total)} Bq of ${name} in the body ${per}, ${intake}. Each box is filled to its share of it.`
      : VIEW.dose === 'rate' ? `${sci(at.total)} Sv per day ${per} from ${from}, ${intake}. Each box is filled to its share of it.`
        : `${sci(at.total)} Sv ${per} received from ${from} so far, of a committed effective dose of ${sci(o.E)} Sv ${m === 0 ? 'per Bq' : `per Bq of ${ser.members[0]}`}, ${intake}. Each box is filled to its share of it.`;
  };
  // Every key a box claims: the same at every time.
  const claim = new Set();
  for (const g of svg.querySelectorAll('.node:not(.sink)')) for (const x of nodePlaces(g, chain)) claim.add(x);
  const frame = viewFrame(ser, [m, show, VIEW.dose, chain, age].join('|'), () => {
    const list = new Map(), notes = new Set();
    ser.times.forEach((t, k) => {
      const at = viewAt(ser, k, m, show, chain);
      notes.add(noteOf(at));
      if (at.empty) return;
      for (const [key, c] of viewRest(ser, at, claim, chain)) if (c.v / at.total >= 5e-4 && !list.has(key)) list.set(key, { label: c.label, order: c.order });
    });
    return { list: [...list].sort((a, b) => a[1].order - b[1].order), notes: [...notes].sort((a, b) => b.length - a.length).slice(0, 3) };
  });
  const now = viewAt(ser, ti, m, show, chain);
  $('dcBucketsNote').replaceChildren(noteOf(now));
  $('dcBucketsSizer').replaceChildren(...frame.notes.map((t) => h('span', {}, t)));
  if (now.empty) fillBoxes(svg, () => ({ share: 0, text: '–' }));
  else {
    fillBoxes(svg, (g) => {
      const keys = new Set(nodePlaces(g, chain));
      let val = 0;
      const by = new Map();
      for (const [x, j, y] of now.items) if (y > 0 && keys.has(x)) { val += y; by.set(j, (by.get(j) || 0) + y); }
      const f = val / now.total;
      const mix = chain && by.size > 1 ? ` (${[...by].sort((a, b) => b[1] - a[1]).map(([j, y]) => `${ser.members[j]} ${bucketPct(y / val)}`).join(', ')})` : '';
      return { share: f, text: bucketPct(f), tip: `${when}: ${bucketPct(f)} ${what}, ${sci(val)} ${unit} ${per}${mix}` };
    });
  }
  const rest = now.empty ? new Map() : viewRest(ser, now, claim, chain);
  $('dcBucketsExtra').replaceChildren(...(frame.list.length ? [h('span', { class: 'dc-bucket-extra-head' }, show === 'activity' ? 'In the body, not in the drawing:' : 'From activity not in the drawing:'), ...frame.list.map(([key, { label }]) => {
    const c = rest.get(key);
    const f = c && now.total > 0 ? c.v / now.total : 0;
    const where = c && key.startsWith('m:') ? `: ${[...c.at].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w, y]) => `${w} ${bucketPct(y / now.total)}`).join(', ')}` : '';
    const chip = h('span', { class: 'dc-chip', 'data-place': key, 'data-share': String(f), 'data-tip': `${label}, ${when}: ${now.empty ? 'too little to share out' : `${bucketPct(f)} ${what}, ${sci(c ? c.v : 0)} ${unit} ${per}${where}`}` },
      h('span', { class: 'dc-chip-level' }), h('span', { class: 'dc-chip-text' }, `${label} `, h('b', {}, now.empty ? '–' : bucketPct(f))));
    chip.style.setProperty('--level', f.toFixed(4));
    return chip;
  })] : []));
}
export function viewPlay() {
  if (VIEW.frame) { viewStop(); return; }
  const v = viewSeries();
  const n = v ? v.ser.times.length : 0;
  if (n < 2 || $('dcBuckets').hidden) return;
  const times = v.ser.times;
  const at = nearestTime(times, VIEW.time);
  const from = at < n - 1 ? at : 0;
  VIEW.time = times[from];
  renderView();
  $('dcBucketsPlay').textContent = 'Stop';
  let start = null, shown = from;
  const step = (now) => {
    if (start === null) start = now - (from / (n - 1)) * RUN_THROUGH_MS;
    const i = Math.min(n - 1, Math.round(((now - start) / RUN_THROUGH_MS) * (n - 1)));
    if (i !== shown) { shown = i; VIEW.time = times[i]; renderView(); }
    if (i >= n - 1) { viewStop(); return; }
    VIEW.frame = requestAnimationFrame(step);
  };
  VIEW.frame = requestAnimationFrame(step);
}
export function viewStop() {
  if (VIEW.frame) cancelAnimationFrame(VIEW.frame);
  VIEW.frame = 0;
  $('dcBucketsPlay').textContent = 'Run through';
}

part({
  saved: () => ({ model: { show: VIEW.show, dose: VIEW.dose, from: VIEW.from } }),
  restore({ model }) {
    if (['model', 'activity', 'dose'].includes(model?.show)) VIEW.show = model.show;
    if (['received', 'rate'].includes(model?.dose)) VIEW.dose = model.dose;
    if (['member', 'chain'].includes(model?.from)) VIEW.from = model.from;
  },
});
