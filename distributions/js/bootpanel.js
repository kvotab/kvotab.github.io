/* ==========================================================================
   distributions.html: HOW SURE A FIT IS

   A card under the fits: one of them taken as true, samples as large as the
   data drawn from it and each fitted again (bootstrap.js, in the worker).
   From those come honest p-values for the goodness-of-fit tests, whose
   tables are for a distribution known beforehand, and 95 % intervals for
   the parameters and the percentiles; and a band of them in the cumulative
   plot.
   ========================================================================== */

import { BOOT_MIN, BOOT_MAX, BOOT_DRAWS_MAX } from './bootstrap.js';
import { familyById } from './families.js';
import { symbolOf } from './kit.js';
import { fmt, fmtTook, parseCount } from './format.js';
import { el, rowHead } from './dom.js';

/**
 * @param {Object} app
 * @param {{now: function(): ?Object, keyOf: function(Object): string, nameOf: function(Object): string, redraw: function(), show: function(string)}} fits
 *   now: the fits as they stand, { sig, values, results, trials }, or null; show: draw them with this one among them
 */
export function setupBoot(app, fits) {
  const $ = (id) => document.getElementById(id);
  const st = () => app.state.fit;
  const which = $('dsBootWhich');
  let done = null;         // { sig, key, name, seed, out }
  let running = null;

  const idle = () => {
    running = null;
    $('dsBootProgress').hidden = true;
    $('dsBootRun').disabled = false;
    $('dsBootStop').hidden = true;
  };

  /* A run ended before its time. */
  function end() {
    idle();
    app.stopJobs('bootstrap');
  }

  function settings() {
    const samples = parseCount(st().bootN);
    const seed = parseCount(st().bootSeed);
    const okN = Number.isInteger(samples) && samples >= BOOT_MIN && samples <= BOOT_MAX;
    $('dsBootN').setAttribute('aria-invalid', String(!okN));
    $('dsBootSeed').setAttribute('aria-invalid', String(!Number.isInteger(seed)));
    return { samples, seed, ok: okN && Number.isInteger(seed) };
  }

  function say(text, error = false) {
    $('dsBootState').textContent = text;
    $('dsBootState').classList.toggle('error', error);
  }

  async function run() {
    const now = fits.now();
    const r = now && now.results.find((x) => !x.why && fits.keyOf(x) === which.value);
    if (!r) return;
    const { samples, seed, ok } = settings();
    if (!ok) { say(`Give a whole number of samples from ${BOOT_MIN} to ${BOOT_MAX.toLocaleString('en')} and a whole number as the seed.`, true); return; }
    if (samples * now.values.length > BOOT_DRAWS_MAX) { say(`${samples.toLocaleString('en')} samples of ${now.values.length.toLocaleString('en')} values are more than one run may draw; ask for at most ${Math.floor(BOOT_DRAWS_MAX / now.values.length).toLocaleString('en')}.`, true); return; }
    const me = { sig: now.sig };
    running = me;
    const bar = $('dsBootProgress');
    bar.hidden = false;
    bar.firstElementChild.style.width = '0%';
    $('dsBootRun').disabled = true;
    $('dsBootStop').hidden = false;
    say('Drawing and fitting…');
    const t0 = performance.now();
    try {
      const out = await app.runJob('bootstrap', { family: r.family, method: r.method, values: Array.from(now.values), samples, seed, trials: now.trials }, (k, total) => {
        if (running !== me) return;
        bar.firstElementChild.style.width = `${Math.round((100 * k) / total)}%`;
        const left = ((performance.now() - t0) / 1000) * (total / Math.max(k, 1) - 1);
        say(`${k.toLocaleString('en')} of ${total.toLocaleString('en')} samples${k > 20 && left > 5 ? `, about ${left < 90 ? `${Math.round(left / 5) * 5} s` : `${Math.round(left / 60)} min`} more` : ''}…`);
      });
      if (running !== me) return;
      idle();
      done = { sig: me.sig, key: fits.keyOf(r), name: r.label, seed, out };
      say(`${out.done.toLocaleString('en')} samples of ${out.n.toLocaleString('en')} values in ${fmtTook(performance.now() - t0)}${out.failed ? `; ${out.failed.toLocaleString('en')} more could not be fitted and are left out` : ''}.`);
    } catch (e) {
      if (running !== me) return;
      idle();
      say(e.message === 'stopped' ? 'Stopped.' : e.message, e.message !== 'stopped');
      render();
      return;
    }
    render();
    fits.show(done.key);
  }

  /* The p-value in words. */
  function verdict({ out, name }) {
    const p = Number.isFinite(out.p.ad) ? out.p.ad : Number.isFinite(out.p.chi2) ? out.p.chi2 : out.p.ks;
    const test = Number.isFinite(out.p.ad) ? 'by A²' : Number.isFinite(out.p.chi2) ? 'by χ²' : 'by K–S';
    if (!Number.isFinite(p)) return '';
    const share = `${p < 0.01 ? 'Fewer than 1' : fmt(100 * p, 2)} % of the samples drawn from the fitted distribution (${name}) lie as far from their own fits as the data do from theirs (${test}).`;
    if (p < 0.01) return `${share} The data do not look like values from this family.`;
    if (p < 0.1) return `${share} That is few enough to doubt the family, and not enough to rule it out.`;
    return `${share} Nothing in that speaks against the family.`;
  }

  function table(id, head, rows) {
    const t = $(id);
    t.replaceChildren(el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { class: i ? '' : 'text', text: h })))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => (i ? el('td', { text: c }) : rowHead(c)))))));
  }

  /* The two tables of a run: { head, rows } of the tests and of the intervals. */
  function tablesOf({ out }) {
    const tests = [['K–S D', out.fit.ks, out.fit.ksP, out.p.ks], ['A²', out.fit.ad, out.fit.adP, out.p.ad], ['W²', out.fit.cvm, NaN, out.p.cvm], ['χ²', out.fit.chi2, out.fit.chi2p, out.p.chi2]].filter((t) => Number.isFinite(t[3]));
    const line = (label, q) => [label, fmt(q.estimate, 5), fmt(q.se, 3), `${fmt(q.lo, 4)} to ${fmt(q.hi, 4)}`];
    return [
      { head: ['Test', 'The data’s', 'p by the samples', 'p by the table'], rows: tests.map(([label, v, pt, pb]) => [label, fmt(v, 4), fmt(pb, 3), Number.isFinite(pt) ? fmt(pt, 3) : '—']) },
      { head: ['', 'The fit’s', 'Standard error', '95 % interval'], rows: [
        ...familyById(out.family).params.filter((p) => out.params[p.key]).map((p) => line(symbolOf(p), out.params[p.key])),
        ...out.percentiles.map((q) => line(q.p === 50 ? 'Median' : `P${q.p}`, q)),
      ] },
    ];
  }

  function render() {
    const now = fits.now();
    const card = $('dsBoot');
    const ok = now ? now.results.filter((r) => !r.why) : [];
    card.hidden = !ok.length;
    if (!ok.length) return;
    const keep = which.value;
    which.replaceChildren(...ok.map((r) => el('option', { value: fits.keyOf(r), text: fits.nameOf(r) })));
    if (ok.some((r) => fits.keyOf(r) === keep)) which.value = keep;
    const shown = done && done.sig === now.sig && done.key === which.value ? done : null;
    $('dsBootOut').hidden = !shown;
    if (!shown) { if (!running && !$('dsBootState').classList.contains('error')) say(''); return; }
    $('dsBootWords').textContent = verdict(shown);
    const [tests, ranges] = tablesOf(shown);
    table('dsBootTests', tests.head, tests.rows);
    table('dsBootRanges', ranges.head, ranges.rows);
  }

  /** What the samples told, for the report: { words, tables }; null where none are of the fits as they stand. */
  function report() {
    const now = fits.now();
    if (!done || !now || done.sig !== now.sig) return null;
    const { out, name, seed } = done;
    return { words: `${out.done.toLocaleString('en')} samples of ${out.n.toLocaleString('en')} values, drawn from the fitted distribution (${name}, seed ${seed}) and fitted again. ${verdict(done)}`, tables: tablesOf(done) };
  }

  function restore() {
    $('dsBootN').value = st().bootN;
    $('dsBootSeed').value = st().bootSeed;
  }
  restore();

  registerActions({
    'ds:bootSetting': () => { st().bootN = $('dsBootN').value; st().bootSeed = $('dsBootSeed').value; settings(); app.saveSoon(); },
    'ds:bootWhich': () => { render(); fits.redraw(); },
    'ds:bootRun': () => run(),
    'ds:bootStop': () => { end(); say('Stopped.'); },
  });

  return {
    render,
    report,
    /** The band of a fit's cumulative curve, while it is of the fits as they stand; or null. */
    band(key) { const now = fits.now(); return done && now && done.sig === now.sig && done.key === key ? done.out.band : null; },
    /** A new fit ends a run. */
    drop() { if (running) { end(); say(''); } },
    reset() { done = null; if (running) end(); say(''); restore(); render(); },
  };
}
