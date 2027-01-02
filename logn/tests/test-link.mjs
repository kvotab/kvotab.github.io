/* ==========================================================================
   logn/js/logn-link.js, the page as an address and as what it keeps

       node logn/tests/test-link.mjs

   An address written and read back is the same page: by hand, and for
   states made at random. What an address or the storage holds beyond that
   -- a metric that is not there, a text of the wrong kind, a pair that does
   not go together -- is left out piece by piece and named, and nothing the
   page cannot work with comes through.
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const page = vm.createContext({});
vm.runInContext(readFileSync(file('../../resources/js/erf.js'), 'utf8'), page, { filename: 'erf.js' });
for (const name of ['logn-number.js', 'logn-model.js', 'logn-link.js']) vm.runInContext(readFileSync(file(`../js/${name}`), 'utf8'), page, { filename: name });
const { LognModel: M, LognLink: L } = page;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);

const dist = (letter, metrics, values, more = {}) => ({ letter, name: letter, metrics, order: metrics.slice(), values, pick: 0, visible: true, ...more });
const state = (dists, settings = {}, active = dists[0].letter) => ({ dists, active, settings: { ...L.SETTINGS, ...settings } });
/* An outcome of a state: what each distribution comes to. */
const comesTo = (s) => M.resolveAll(s.dists, 5).map((o) => (o.stats ? [o.stats.mu, o.stats.sigma] : o.error || o.missing));

/* ---- Addresses by hand ------------------------------------------------------ */

const gm = dist('A', ['GM', 'GSD'], { 'GM@1': { GM: '3' }, 'GSD@2': { GSD: '2' } }, { name: 'Kd' });
const mean = dist('B', ['mean', 'SD'], { 'mean@1': { mean: '5' }, 'SD@2': { SD: '2,5' } });
for (const [label, given, address] of [
  ['a new page', state([dist('A', ['mu', 'sigma'], { 'mu@1': { mu: '0' }, 'sigma@2': { sigma: '1' } })]), 'A=mu:0,sigma:1'],
  ['two, one with a name, a comma made a point', state([gm, mean], { unit: 'mg/L' }), 'A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2.5&unit=mg/L'],
  ['the second selected, and hidden', state([gm, { ...mean, visible: false }], {}, 'B'), 'A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2.5,hidden:1&selected=B'],
  ['two percentile points', state([dist('A', ['percentile'], { 'percentile@1': { p: '5', x: '1' }, 'percentile@2': { p: '97,5', x: '1e-3' } })]), 'A=p5:1,p97.5:0.001'],
  ['one beside a mean, the wider of two', state([dist('A', ['mean', 'percentile'], { 'mean@1': { mean: '5' }, 'percentile@2': { p: '95', x: '12' } }, { pick: 1 })]), 'A=mean:5,p95:12,pick:2'],
  ['an interval', state([dist('A', ['minmax'], { 'minmax@1': { min: '1', max: '10', p: '95 %' } })]), 'A=min:1,max:10,p:95'],
  ['data with a limit, by moments', state([dist('A', ['data'], { 'data@1': { data: '0,12\n0,35 < 0,1', data_method: 'MOM' } })]), 'A=data:0.12+0.35+%3C0.1,fit:mom'],
  ['data fitted as a new page fits them, which is not said', state([dist('A', ['data'], { 'data@1': { data: '1 2 3', data_method: 'MLE' } })]), 'A=data:1+2+3'],
  ['a product', state([gm, dist('B', ['product'], { 'product@1': { product: '1000 * A^2 / A' } })]), 'A=gm:3,gsd:2,name:Kd&B=product:1000+*+A%5E2+/+A'],
  ['a name with signs of its own', state([{ ...gm, name: 'a:b, c&d=1+2 %' }]), 'A=gm:3,gsd:2,name:a%3Ab%2C+c%26d%3D1%2B2+%25'],
  ['every setting', state([gm], { digits: '7', percentiles: '2,5 50 97,5', a: '1', b: '10', axis: 'linear', curves: 'plot', min: '1', max: '99', band: false, at: '95', raw: false }),
    'A=gm:3,gsd:2,name:Kd&digits=7&percentiles=2.5,50,97.5&limits=1,10&axis=linear&show=plot&range=1,99&band=off&line=95&raw=off'],
  ['a field still empty, and a percentile not said', state([dist('A', ['mean', 'percentile'], { 'mean@1': { mean: '' }, 'percentile@2': { p: '', x: '4' } })]), 'A=mean:,p_:4'],
]) {
  same(`the address of ${label}`, L.encode(given), address);
  const back = L.decode(`#${address}`);
  check(`${label}: nothing in it is strange`, back && back.strange.length === 0 && back.state, JSON.stringify(back));
  if (!back || !back.state) continue;
  same(`${label}: the same distributions`, comesTo(back.state), comesTo(given));
  same(`${label}: the same again as an address`, L.encode(back.state), address);
  same(`${label}: the same names, choice and selection`, [back.state.active, back.state.dists.map((d) => [d.letter, d.name, d.metrics, d.pick, d.visible])],
    [given.active, given.dists.map((d) => [d.letter, d.name, d.metrics, d.pick, d.visible])]);
  same(`${label}: the same settings`, Object.entries(back.state.settings).filter(([k]) => !['min', 'max', 'from', 'to', 'percentiles'].includes(k)),
    Object.entries(given.settings).filter(([k]) => !['min', 'max', 'from', 'to', 'percentiles'].includes(k)));
}
same('an address written by hand, in small letters', comesTo(L.decode('a=GM:3,Gsd:2').state), comesTo(state([gm])));
{
  /* as some programs pass an address on: the marks as well, and the % too */
  const address = 'A=mean:5,sd:2,name:a%2C+b%3A&B=data:3+4+%3C0.5,fit:mom&selected=B&unit=mg/L&limits=1,2', want = L.decode(address).state;
  same('with every mark of it written with %', L.decode(`#${encodeURIComponent(address)}`), { state: want, strange: [] });
  same('with some', [L.decode('#A=mean%3A5%2Csd%3A2').state, L.decode('#A%3Dmean%3A5%2csd%3a2%26unit%3Dkg').state.settings.unit], [L.decode('A=mean:5,sd:2').state, 'kg']);
  same('a name with them in it stays one', L.decode(address).state.dists[0].name, 'a, b:');
}
for (const hash of ['', '#', '#equations-details', '#help', '#unit=mg/L', '#J=mean:5,sd:2', null]) check(`"${hash}" is not one of these addresses`, L.decode(hash) === null);

/* What is not understood is left out and named; the rest is taken. */
for (const [hash, strange, metrics] of [
  ['A=mean:5,sd:2,colour:red', ['colour:red'], ['mean,SD']],
  ['A=mean:5,sd:2&B=gm:3,mu:1', ['B=gm:3,mu:1'], ['mean,SD']],
  ['A=mean:5,sd:2&B=mean:5,sd:2,gsd:3', ['B=mean:5,sd:2,gsd:3'], ['mean,SD']],
  ['A=mean:5,sd:2&style=x&digits=4', ['style=x'], ['mean,SD']],
  ['A=mean:5,sd:2&A=mean:7,sd:2', [], ['mean,SD']],
  ['A=mean:5,sd:2,name:%E0%A4%A', ['name:%E0%A4%A'], ['mean,SD']],
  /* a comma or an & too many holds nothing, and is nothing strange */
  ['&A=mean:5,,sd:2,&&unit=mg/L&', [], ['mean,SD']],
  ['A=p5:1,p50:2,p95:3&B=mean:1,sd:1', ['A=p5:1,p50:2,p95:3'], ['mean,SD']],
  ['A=data:1+2+3,mean:5&B=mean:1,sd:1', ['A=data:1+2+3,mean:5'], ['mean,SD']],
]) {
  const got = L.decode(hash);
  same(`what is strange in ${hash}`, got.strange, strange);
  same(`and what is taken of it`, got.state.dists.map((d) => d.metrics.join()), metrics);
}
same('nothing taken, no state', [L.decode('A=gm:3,mu:1').state, L.decode('A=gm:3,mu:1').strange], [null, ['A=gm:3,mu:1']]);
same('a setting that cannot be is a new page\'s', [L.decode('A=mean:5,sd:2&digits=4&axis=round').state.settings.digits, L.decode('A=mean:5,sd:2&digits=4&axis=round').state.settings.axis], ['5', 'log']);
check('one metric alone is taken, to be filled in', L.decode('A=mean:5').state.dists[0].metrics.join() === 'mean');

/* ---- States at random, there and back ----------------------------------------- */

{
  let seed = 22;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const any = (list) => list[Math.floor(random() * list.length)];
  const number = () => String(+Math.exp((random() - .5) * 20).toPrecision(1 + Math.floor(random() * 12)));
  const PAIRABLE = ['mu', 'mean', 'GM', 'mode', 'percentile', 'sigma', 'SD', 'GSD', 'CV', 'error'];
  const bad = [];
  for (let k = 0; k < 5000; k++) {
    const letters = [...L.LETTERS].filter(() => random() < .5);
    if (!letters.length) letters.push('C');
    const dists = letters.map((letter) => {
      let metrics = any([['percentile'], ['minmax'], ['data'], ['product'], null, null, null, null]);
      while (!metrics) { const two = [any(PAIRABLE), any(PAIRABLE)]; if (two[0] !== two[1] && M.pairAllowed(...two)) metrics = two; }
      const values = {};
      M.slotMetrics(metrics).forEach((metric, i) => {
        if (!metric) return;
        values[M.storeKey(metric, i + 1)] = metric === 'percentile' ? { p: String(+(random() * 99.9 + .05).toPrecision(4)), x: number() }
          : metric === 'minmax' ? { min: number(), max: number(), p: '90' }
            : metric === 'data' ? { data: Array.from({ length: 1 + Math.floor(random() * 9) }, () => (random() < .2 ? '<' : '') + number()).join(any([' ', '\n', '; '])), data_method: any(['MLE', 'N1', 'MOM']) }
              : metric === 'product' ? { product: `${any([...L.LETTERS])}^2 × ${number()}` } : { [M.METRIC_FIELD[metric]]: number() };
      });
      return dist(letter, metrics, values, { name: any([letter, 'Kd', 'a, b: c', 'K+ & Na+', 'å/ä %41', '#1=x']), pick: Math.floor(random() * 3), visible: random() < .8 });
    });
    if (!dists.some((d) => d.visible)) dists[0].visible = true;
    const given = state(dists, { digits: any(['3', '5', '7', '10']), unit: any(['', 'mg/L', 'Bq/m³', 'a&b']), axis: any(['log', 'log10', 'linear']), curves: any(['both', 'one', 'pdf', 'cdf', 'plot']),
      raw: random() < .5, band: random() < .5, line: random() < .5, a: any(['', number()]), b: any(['', number()]) }, any(letters));
    const address = L.encode(given), back = L.decode(address);
    const shape = (s) => JSON.stringify([s.active, s.settings, s.dists.map((d) => [d.letter, d.name, d.metrics, d.pick, d.visible]), comesTo(s)]);
    /* a blank, a # or a % by itself would end or break the address somewhere on its way */
    if (/[\s#"<>]|%(?![0-9A-F]{2})/.test(address) || !back || back.strange.length || !back.state) bad.push([address, back && back.strange]);
    else if (shape(back.state) !== shape(given)) bad.push([address, shape(back.state), shape(given)]);
  }
  check('5000 states at random are the same read back from their address', bad.length === 0, `${bad.length}: ${JSON.stringify(bad.slice(0, 2))}`);
}

/* ---- What the storage holds ------------------------------------------------------- */

const kept = (s) => L.clean(JSON.parse(JSON.stringify(s)));
{
  const s = state([gm, mean], { unit: 'mg/L', mark: ',', a: '2' }, 'B');
  same('a kept state comes back as it was, with what was typed', kept(s), s);
  same('and the order of choosing', kept(state([{ ...gm, order: ['GSD', 'GM'] }])).dists[0].order, ['GSD', 'GM']);
}
for (const [label, given] of [['nothing', null], ['a number', 5], ['a list', []], ['no distributions', { dists: [] }], ['distributions of the wrong kind', { dists: [null, 3, 'x', {}] }],
  ['a letter that is none', { dists: [{ ...gm, letter: 'Z' }] }], ['two letters', { dists: [{ ...gm, letter: 'AB' }] }], ['no letter', { dists: [{ ...gm, letter: '' }] }],
  ['metrics that do not go together', { dists: [{ ...gm, metrics: ['mu', 'GM'] }] }], ['the same twice', { dists: [{ ...gm, metrics: ['mu', 'mu'] }] }],
  ['three', { dists: [{ ...gm, metrics: ['mu', 'sigma', 'mean'] }] }], ['one that is none', { dists: [{ ...gm, metrics: ['__proto__'] }] }]]) {
  check(`${label}: no state`, L.clean(given) === null, JSON.stringify(L.clean(given)));
}
{
  const got = L.clean({
    dists: [{ ...gm, values: { 'GM@1': { GM: '3', other: 'x' }, 'GSD@2': { GSD: 2 }, 'GM@7': { GM: '4' }, constructor: { x: '1' } }, name: 'x'.repeat(99), pick: 'one', visible: 'no', order: ['a', 'b'] },
      { ...mean, letter: 'A' }, { ...mean, values: 'none' }],
    active: 'H', settings: { digits: 5, unit: 'y'.repeat(50), raw: 'yes', axis: 'round', a: 'z'.repeat(1000), nonsense: 1 }, more: true,
  });
  same('only what the page has, of the right kind and length', got, {
    dists: [{ letter: 'A', name: 'A', metrics: ['GM', 'GSD'], order: ['GM', 'GSD'], values: { 'GM@1': { GM: '3' } }, pick: 0, visible: true },
      { letter: 'B', name: 'B', metrics: ['mean', 'SD'], order: ['mean', 'SD'], values: {}, pick: 0, visible: true }],
    active: 'A', settings: { ...L.SETTINGS },
  });
  same('without settings, those of a new page', L.clean({ dists: [gm] }).settings, { ...L.SETTINGS });
  same('a name as long as one can be; a longer one is left, and in an address cut', [L.clean({ dists: [{ ...gm, name: 'n'.repeat(24) }] }).dists[0].name, L.clean({ dists: [{ ...gm, name: 'n'.repeat(25) }] }).dists[0].name,
    L.decode(`A=gm:3,gsd:2,name:${'n'.repeat(25)}`).state.dists[0].name], ['n'.repeat(24), 'A', 'n'.repeat(24)]);
  same('a name taken out is none', L.clean({ dists: [{ ...gm, name: '' }] }).dists[0].name, '');
  const long = Array.from({ length: 500 }, (_, i) => i + 1).join(' ');
  same('a long text is one of data, and of no other field', L.clean({ dists: [dist('A', ['data'], { 'data@1': { data: long } }), dist('B', ['mean', 'SD'], { 'mean@1': { mean: long }, 'SD@2': { SD: '2' } })] }).dists.map((d) => d.values),
    [{ 'data@1': { data: long } }, { 'SD@2': { SD: '2' } }]);
  same('at most eight', L.clean({ dists: [...'ABCDEFGHABCDEFGH'].map((letter) => ({ ...gm, letter })) }).dists.length, 8);
  same('one is drawn where none was', L.clean({ dists: [{ ...gm, visible: false }, { ...mean, visible: false }] }).dists.map((d) => d.visible), [true, false]);
}

/* ---- Names, small percentiles, and what there is no room for --------------------- */

{
  const gm = (more) => ({ dists: [{ letter: 'A', name: 'A', metrics: ['GM', 'GSD'], order: ['GM', 'GSD'], values: { 'GM@1': { GM: '3' }, 'GSD@2': { GSD: '2' } }, pick: 0, visible: true, ...more }], active: 'A', settings: { ...L.SETTINGS } });
  const face = '\u{1f600}', long = `${'n'.repeat(23)}${face}`;
  same('a name is cut before a sign of two halves, not through it', [L.cut(long, L.NAME_LENGTH), L.decode(`A=gm:3,gsd:2,name:${encodeURIComponent(long)}`).state.dists[0].name, L.cut(face.repeat(20), 24)], ['n'.repeat(23), 'n'.repeat(23), face.repeat(12)]);
  same('half a sign, from wherever it came, does not stop the link', L.decode(L.encode(gm({ name: `x${face[0]}y` }))).state.dists[0].name, 'xy');
  const points = (p) => gm({ metrics: ['GM', 'percentile'], order: ['GM', 'percentile'], values: { 'GM@1': { GM: '3' }, 'percentile@2': { p, x: '0.1' } } });
  for (const p of ['1.5e-7', '1e-9', '0.001', '2.5', '5']) same(`P${p} there and back`, [L.decode(L.encode(points(p))).strange, L.decode(L.encode(points(p))).state.dists[0].values['percentile@2'].p], [[], p]);

  const values = (n, from = 1) => Array.from({ length: n }, (_, i) => String(from + i % 7)).join(' ');
  const data = (letter, n, more) => ({ letter, name: letter, metrics: ['data'], order: ['data'], values: { 'data@1': { data: values(n), data_method: 'N1' } }, pick: 0, visible: true, ...more });
  const state = { ...gm(), dists: [data('A', 900), data('B', 3000), { ...gm().dists[0], letter: 'C', values: { ...gm().dists[0].values, 'data@1': { data: values(2000) } } }], active: 'B' };
  const fit = vm.runInContext('LognModel', page).resolve(['data'], state.dists[1].values, 5).stats, size = (s) => JSON.stringify(s).length;
  same('a state with room enough is as it was', L.lighter(state, 1e6), { state, left: [] });
  const one = L.lighter(state, size(state) - 1);
  same('else the largest data go, and the lognormal fitted to them stays', [one.left, one.state.dists[1].metrics, +one.state.dists[1].values['mu@1'].mu, +one.state.dists[1].values['sigma@2'].sigma, 'data@1' in one.state.dists[1].values],
    [[{ letter: 'B', fitted: true }], ['mu', 'sigma'], +fit.mu.toPrecision(12), +fit.sigma.toPrecision(12), false]);
  same('the others with all they had, and what was given is not touched', [one.state.dists[0], one.state.dists[2], state.dists[1].metrics], [state.dists[0], state.dists[2], ['data']]);
  const all = L.lighter(state, 2000);
  same('as many as it takes; data that gave nothing go without a word of a fit', [all.left.map(({ letter, fitted }) => [letter, fitted]), all.state.dists[2].metrics, size(all.state) <= 2000], [[['B', true], ['C', false], ['A', true]], ['GM', 'GSD'], true]);
  same('data with no fit leave nothing to give it by', L.lighter({ ...state, dists: [data('A', 1, { values: { 'data@1': { data: `5${' '.repeat(3000)}` } } })] }, 1000).left, [{ letter: 'A', fitted: false }]);
  same('what is left is a state of the page', L.clean(all.state), { ...all.state, settings: { ...L.SETTINGS } });
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;
