/* ==========================================================================
   distributions.html: THE FIT TAB

   Families fitted to the data in the page's worker, the fits ranked, drawn
   against the data, and added to the list of distributions, alone or as an
   empirical distribution of the data themselves.

   A fit is redone by itself when the data or the settings change (after a
   pause, and for up to 20,000 values; above that, Fit and rank starts it),
   and an answer that arrives after the data have changed again is dropped.
   Results that no longer match the data and settings are dimmed and inert
   until the next fit replaces them, and cleared when no fit comes by itself.

   The table has the ten best fits and the measures most used, and all of
   them when asked for; what is saved has everything.

   Three parts of the tab have files of their own: the data (datapanel.js),
   the families fitted to percentiles instead of values (pointpanel.js), and
   the card that samples a fit to say how sure it is (bootpanel.js).
   ========================================================================== */

import { CRITERIA, rankFits, whyNot, fittable, FIT_MIN_SAMPLE } from './fit.js';
import { familyById, parameterisationsOf } from './families.js';
import { symbolOf } from './kit.js';
import { makeDistribution } from './dist.js';
import { countLimits, limitWords } from './limits.js';
import { fmt, fmtTook, parseCount, csvText, download } from './format.js';
import { fitFigure, theme, fillBins, syncBinsField } from './chart.js';
import { plot } from './plotter.js';
import { digest } from './signature.js';
import { setupData } from './datapanel.js';
import { setupPoints, FIT_ROWS } from './pointpanel.js';
import { setupBoot } from './bootpanel.js';
import { saveWorkbook, cells } from './excel.js';
import { el, rowHead } from './dom.js';

/** Up to this many values a fit is redone by itself; above it, Fit and rank starts it. */
export const FIT_AUTO_MAX = 20000;
const PLOT_WORDS = { pdf: 'Density', cdf: 'Cumulative probability', pp: 'P–P plot', qq: 'Q–Q plot' };

export function setupFit(app) {
  const $ = (id) => document.getElementById(id);
  const st = () => app.state.fit;
  let last = null;        // { sig, kind, results, values, limits, steps, label, name }
  let ranked = [];
  let chosen = null;      // the keys of the fits drawn against the data, in the order chosen; null: the three best
  let running = null;
  let autoTimer = null;
  let sigNow = '';        // the signature of the data and settings in the boxes
  const data = setupData(app, () => { data.read(); renderFamilies(); saveSettings(); scheduleAuto(); });
  const sampleNow = () => data.now().sample;

  /* ---- the controls, from the stored settings ---- */
  const crit = $('dsFitCriterion');
  function fillCriteria(kind) {
    const keep = crit.value || st().criterion;
    const s = sampleNow();
    crit.replaceChildren();
    for (const [key, label] of CRITERIA) {
      if (key === 'chi2p' && (kind !== 'discrete' || (s && s.limits))) continue;
      if (['ad', 'cvm'].includes(key) && (kind === 'discrete' || (s && s.limits))) continue;
      crit.append(new Option(label, key));
    }
    crit.value = [...crit.options].some((o) => o.value === keep) ? keep : 'aic';
  }
  const choose = (name, value) => { for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === value; };
  const chosenOf = (name, none) => (document.querySelector(`input[name="${name}"]:checked`) || { value: none }).value;
  function restore() {
    const f = st();
    data.restore();
    choose('dsFitKind', f.kind);
    $('dsFitMle').checked = f.mle !== false;
    $('dsFitMom').checked = !!f.mom;
    $('dsFitTrials').value = f.trials || '';
    choose('dsFitPlot', f.plot || 'pdf');
    $('dsFitPlotLogX').checked = !!f.plotLogx;
    fillBins($('dsFitBins'), $('dsFitBinsValue'), f.bins || { rule: 'fd', value: '' });
    choose('dsFitFrom', f.from);
    crit.replaceChildren();       // filled by renderFamilies, with the criterion of these settings
    showFrom();
  }
  /* what the families are fitted to: values, or percentiles */
  const byPoints = () => st().from === 'percentiles';
  function showFrom() {
    $('dsFitValues').hidden = byPoints();
    $('dsFitPoints').hidden = !byPoints();
    showExport();
  }
  function showExport() { $('dsFitExportBtn').disabled = byPoints() ? !points.any() : !last || last.sig !== sigNow; }

  /* ---- the settings ---- */
  function effectiveKind() {
    const k = chosenOf('dsFitKind', 'auto');
    if (k !== 'auto') return k;
    const s = sampleNow();
    return s && s.allInteger && s.nonneg ? 'discrete' : 'continuous';
  }
  function trials() {
    const field = $('dsFitTrials');
    const t = parseCount(field.value);
    const ok = Number.isInteger(t) && t > 0;
    field.setAttribute('aria-invalid', String(!ok && field.value.trim() !== ''));
    return ok ? t : null;
  }
  /* the choice of families is kept for each kind apart: null is all of them */
  function picks() {
    const f = st().families;
    return f && typeof f === 'object' && !Array.isArray(f) ? f : { continuous: null, discrete: null };
  }
  function chosenFamilies(kind) {
    const all = fittable(kind).map((f) => f.id);
    const pick = picks()[kind];
    return Array.isArray(pick) ? all.filter((id) => pick.includes(id)) : all;
  }
  function setPick(kind, ids) {
    const all = fittable(kind).map((f) => f.id);
    st().families = { ...picks(), [kind]: !ids || (ids.length === all.length && all.every((id) => ids.includes(id))) ? null : ids };
  }
  function options() {
    const kind = effectiveKind();
    const methods = [];
    if ($('dsFitMle').checked) methods.push('mle');
    if ($('dsFitMom').checked) methods.push('mom');
    const { limits } = data.now();
    return { kind, methods, families: chosenFamilies(kind), trials: trials() ?? undefined, ...(limits ? { limits } : {}) };
  }
  function saveSettings() {
    const f = st();
    data.save();
    f.kind = chosenOf('dsFitKind', 'auto');
    f.mle = $('dsFitMle').checked;
    f.mom = $('dsFitMom').checked;
    f.trials = $('dsFitTrials').value;
    f.criterion = crit.value;
    f.plot = chosenOf('dsFitPlot', 'pdf');
    f.plotLogx = $('dsFitPlotLogX').checked;
    f.bins = { rule: $('dsFitBins').value, value: $('dsFitBinsValue').value };
    app.saveSoon();
  }

  function renderFamilies() {
    const kind = effectiveKind();
    const box = $('dsFitFamilies');
    box.replaceChildren();
    const fams = fittable(kind);
    const pick = new Set(chosenFamilies(kind));
    const opts = options();
    const s = sampleNow();
    for (const fam of fams) {
      const why = s ? whyNot(fam, s, opts) : '';
      box.append(el('label', { class: why ? 'unavailable' : '' }, el('input', { type: 'checkbox', checked: pick.has(fam.id), 'data-family': fam.id, 'data-on-change': 'ds:fitFamily' }), fam.label + (why ? ` (${why})` : '')));
    }
    $('dsFitFamiliesCount').textContent = `${pick.size} of ${fams.length}`;
    $('dsFitTrialsRow').hidden = kind !== 'discrete';
    fillCriteria(kind);
  }

  /* ---- running ---- */
  const signature = (opts) => `${digest(data.now().values)}|${JSON.stringify(opts)}`;

  /* Why there is nothing to fit, or ''. */
  function whyNone() {
    const { sample: s, onlyLimits } = data.now();
    if (onlyLimits) return 'Every value is a limit: a fit needs some that are known.';
    if (!s || s.total < FIT_MIN_SAMPLE) return `Needs at least ${FIT_MIN_SAMPLE} values.`;
    if (!s.distinct) return s.limits ? 'The values that are known are all the same; there is nothing to fit.' : 'Every value is the same; there is nothing to fit.';
    return '';
  }
  const fitsByItself = () => !whyNone() && sampleNow().total <= FIT_AUTO_MAX;

  /* The controls as they are while no fit runs. */
  function idle() {
    running = null;
    $('dsFitProgress').hidden = true;
    $('dsFitRun').disabled = false;
    $('dsFitStop').hidden = true;
  }

  /* After a change: the next fit after a pause, or the old results cleared
     and the reason no fit comes. */
  function scheduleAuto() {
    clearTimeout(autoTimer);
    sigNow = signature(options());
    const current = !!(last && last.sig === sigNow);
    /* samples of a fit that is no longer the data's are of no use to anyone */
    if (!current) boot.drop();
    if (!current && !fitsByItself()) {
      last = null;
      chosen = null;
      if (!running) {
        const { sample: s, onlyLimits } = data.now();
        $('dsFitState').textContent = !s && !onlyLimits ? '' : whyNone() || `${s.total.toLocaleString('en')} values: press Fit and rank to fit them.`;
      }
    }
    renderResults();
    if (!current && fitsByItself()) autoTimer = setTimeout(() => run(false), 450);
  }

  async function run(manual) {
    clearTimeout(autoTimer);
    const state = $('dsFitState');
    const none = whyNone();
    if (none) { state.textContent = none; last = null; renderResults(); return; }
    const opts = options();
    const sig = signature(opts);
    sigNow = sig;
    boot.drop();
    if (!opts.methods.length || !opts.families.length) {
      state.textContent = opts.methods.length ? 'Choose at least one family.' : 'Choose a method.';
      last = null;
      chosen = null;
      renderResults();
      return;
    }
    if (last && last.sig === sig && !manual) { renderResults(); return; }
    /* what is fitted, as it is when the fit starts: a change makes new ones */
    const { values, sample: s, limits, label, name } = data.now();
    const me = { sig };
    running = me;
    const bar = $('dsFitProgress');
    bar.hidden = false;
    bar.firstElementChild.style.width = '0%';
    $('dsFitRun').disabled = true;
    $('dsFitStop').hidden = false;
    state.textContent = 'Fitting…';
    const t0 = performance.now();
    let outdated = false;
    try {
      const out = await app.runJob('fit', { values, opts }, (done, total, what) => {
        if (running !== me) return;
        bar.firstElementChild.style.width = `${Math.round(100 * done / Math.max(total, 1))}%`;
        state.textContent = what ? `Fitting the ${what.toLowerCase()} (${done + 1} of ${total})…` : 'Ranking…';
      });
      if (running !== me) return;
      /* the data or the settings changed while it ran: this answer is dropped */
      if (signature(options()) !== sig) outdated = true;
      else {
        last = { sig, kind: out.kind, results: out.results, values: s.x, limits, steps: s.steps || null, label, name };
        const ok = out.results.filter((r) => !r.why).length;
        state.textContent = `${ok} fit${ok === 1 ? '' : 's'} in ${fmtTook(performance.now() - t0)}.`;
        chosen = null;
      }
    } catch (e) {
      if (running !== me) return;
      state.textContent = e.message === 'stopped' ? 'Stopped.' : `The fit failed: ${e.message}`;
    } finally {
      if (running === me) idle();
    }
    if (outdated) { scheduleAuto(); return; }
    renderResults();
  }

  /* ---- the results ---- */
  const keyOf = (r) => `${r.family}|${r.method}`;
  const nameOf = (r) => `${r.label} (${r.method.toUpperCase()})`;

  /* A fit's parameters with their standard errors, one to a piece, so that a line breaks between them. */
  function paramPieces(r, sig = 5) {
    return familyById(r.family).params.map((p, i, all) => {
      const se = r.se && r.se[p.key];
      return `${symbolOf(p)} = ${fmt(r.params[p.key], sig)}${se ? ` ± ${fmt(se, 2)}` : ''}${i < all.length - 1 ? ',' : ''}`;
    });
  }

  const noteOf = (r) => (r.why ? `Not fitted: ${r.why}` : (r.note || '') + (r.outside ? `${r.note ? '; ' : ''}${r.outside} value${r.outside === 1 ? '' : 's'} outside its support` : ''));
  const withP = (v, p, more = '') => `${fmt(v, 4)}${more}${Number.isFinite(p) ? ` (${fmt(p, 2)})` : ''}`;

  /* The table's columns: [key, heading, the criterion it is, what a fit has in it]. */
  function columns(criterion, whole = !!st().measures) {
    const discrete = last.kind === 'discrete';
    const info = ['aic', 'aicc', 'bic'].includes(criterion);
    const all = [
      ['plot', 'Draw'], ['rank', '#', '', (r) => String(r.rank)], ['name', 'Distribution', '', nameOf], ['params', 'Parameters', '', (r) => paramPieces(r).join(' ')],
      ['logL', 'Log L', 'logL', (r) => fmt(r.logL, 6)], ['aic', 'AIC', 'aic', (r) => fmt(r.aic, 6)], ['aicc', 'AICc', 'aicc', (r) => fmt(r.aicc, 6)], ['bic', 'BIC', 'bic', (r) => fmt(r.bic, 6)],
      ['delta', 'Δ', '', (r) => (Number.isFinite(r.delta) ? (info ? r.delta.toFixed(2) : fmt(r.delta, 4)) : '—')], ['weight', 'Weight', '', (r) => (info && Number.isFinite(r.weight) ? (r.weight < 0.0005 ? '<0.001' : r.weight.toFixed(3)) : '—')],
      ['ks', last.limits ? 'K–S D' : 'K–S D (p)', 'ks', (r) => withP(r.ks, r.ksP)],
      ...(last.limits ? [] : discrete ? [['chi2', 'χ² (df) p', 'chi2p', (r) => (Number.isFinite(r.chi2) ? `${fmt(r.chi2, 4)} (${r.chi2df}) ${Number.isFinite(r.chi2p) ? fmt(r.chi2p, 3) : '—'}` : '—')]]
        : [['ad', 'A² (p)', 'ad', (r) => withP(r.ad, r.adP)], ['cvm', 'W²', 'cvm', (r) => fmt(r.cvm, 4)]]),
      ['note', 'Note', '', noteOf], ['add', ''],
    ];
    if (whole) return all;
    const few = ['plot', 'rank', 'name', 'params', 'aic', 'delta', ...(info ? ['weight'] : []), 'ks', 'chi2', 'ad', 'note', 'add'];
    return all.filter(([key, , sortKey]) => few.includes(key) || sortKey === criterion);
  }

  /* The fits the table shows: the best, those that are drawn, and the rest when they are asked for. */
  function rowsShown() {
    if (st().allFits) return ranked;
    return ranked.filter((r) => !r.why && (r.rank <= FIT_ROWS || chosen.includes(keyOf(r))));
  }

  function moreLine(shown) {
    const good = ranked.filter((r) => !r.why).length;
    const bad = ranked.length - good;
    const f = st();
    const line = $('dsFitMore');
    const button = (action, text, on) => el('button', { type: 'button', class: 'ds-link', 'data-on-click': action, 'aria-pressed': String(on), text });
    const left = ranked.length - shown.length;
    line.replaceChildren(
      ...(left || f.allFits ? [button('ds:fitAllFits', f.allFits ? `Only the ${FIT_ROWS} best` : `Show all ${good} fits${bad ? ` and the ${bad} that could not be made` : ''}`, !!f.allFits)] : []),
      button('ds:fitMeasures', f.measures ? 'Fewer measures' : 'All the measures', !!f.measures));
  }

  function renderResults() {
    const box = $('dsFitResults');
    const table = $('dsFitTable');
    $('dsBootNone').hidden = !(last && last.limits);
    showExport();
    if (!last) { box.hidden = true; table.replaceChildren(); return; }
    box.hidden = false;
    /* drawn again under the keyboard: the heading it was on keeps it */
    const headAt = document.activeElement && table.contains(document.activeElement) && document.activeElement.dataset.criterion;
    const stale = last.sig !== sigNow;
    box.inert = stale;
    box.classList.toggle('stale', stale);
    const criterion = crit.value;
    ranked = rankFits(last.results, criterion);
    if (!chosen) chosen = ranked.filter((r) => !r.why).slice(0, 3).map(keyOf);
    const cols = columns(criterion);
    table.replaceChildren();
    const head = table.createTHead().insertRow();
    for (const [key, label, sortKey] of cols) {
      const th = el('th', { class: ['params', 'name', 'note'].includes(key) ? 'text' : '' }, label || el('span', { class: 'ds-unseen', text: 'Add it to the distributions' }));
      if (sortKey) {
        th.classList.add('sortable');
        th.dataset.criterion = sortKey;
        th.dataset.onClick = 'ds:fitSortBy';
        th.tabIndex = 0;
        if (sortKey === criterion) { th.classList.add('sorted'); th.setAttribute('aria-sort', sortKey === 'logL' || sortKey === 'chi2p' ? 'descending' : 'ascending'); }
      }
      head.append(th);
    }
    const body = table.createTBody();
    const tm = theme();
    const shown = rowsShown();
    for (const r of shown) {
      const tr = body.insertRow();
      if (r.why) tr.classList.add('failed');
      else if (r.rank === 1) tr.classList.add('best');
      for (const [key, , , text] of cols) {
        const td = key === 'name' ? tr.appendChild(rowHead()) : tr.insertCell();
        if (key === 'name') { td.className = 'text'; td.textContent = nameOf(r); } else if (key === 'note') { td.className = 'text wrap'; td.textContent = noteOf(r); }
        if (key === 'params') td.className = 'text params';
        if (r.why) continue;
        if (key === 'plot') {
          const at = chosen.indexOf(keyOf(r));
          const cb = el('input', { type: 'checkbox', checked: at >= 0, 'data-key': keyOf(r), 'data-on-change': 'ds:fitToggle', 'aria-label': `Draw ${r.label} (${r.method === 'mle' ? 'maximum likelihood' : 'moments'})` });
          if (at >= 0 && at < 8) cb.style.setProperty('--check-fill', tm.series[at]);
          td.append(cb);
        } else if (key === 'params') td.append(...paramPieces(r).flatMap((t, i) => [i ? ' ' : '', el('span', { text: t })]));
        else if (key === 'add') td.append(el('button', { type: 'button', class: 'ds-btn small secondary', 'data-key': keyOf(r), 'data-on-click': 'ds:fitAdd', 'aria-label': `Add ${nameOf(r)} to the distributions`, text: 'Add' }));
        else if (key !== 'name' && key !== 'note') td.textContent = text(r);
      }
    }
    moreLine(shown);
    if (headAt) { const th = table.querySelector(`th[data-criterion="${headAt}"]`); if (th) th.focus(); }
    boot.render();
    drawPlot();
    if (!stale && app.report) app.report.changed();
  }

  /* The fits against the data as Plotly takes them, in a theme's colours; null where there are none. */
  function figure(th) {
    if (!last) return null;
    const f = st();
    const fits = [];
    chosen.forEach((key, i) => {
      const r = ranked.find((x) => keyOf(x) === key);
      if (!r || r.why || i >= 8) return;
      try {
        fits.push({ key, name: nameOf(r), colour: th.series[i], D: makeDistribution({ family: r.family, params: r.params }), band: boot.band(key) });
      } catch (e) { /* not drawable */ }
    });
    return {
      fig: fitFigure(last.values, fits, f.plot, th, f.plotLogx, f.bins, { limits: last.limits, steps: last.steps, xname: last.name }),
      label: `${PLOT_WORDS[f.plot]}: ${last.label}${fits.length ? `, with ${fits.map((x) => x.name).join(', ')}` : ''}`,
    };
  }

  function drawPlot() {
    if (!last || $('dsFitResults').hidden) return;
    const f = st();
    syncBinsField($('dsFitBins'), $('dsFitBinsValue'), f.bins);
    /* the bins matter to the density plot only */
    $('dsFitBinsWrap').hidden = f.plot !== 'pdf';
    if (f.plot !== 'pdf') $('dsFitBinsValue').hidden = true;
    const { fig, label } = figure(theme());
    plot($('dsFitPlot'), fig, { label, about: `${last.sig}|${f.plot}|${f.plotLogx}` });
  }

  /* ---- adding ---- */
  function addResult(r) {
    const fam = familyById(r.family);
    const par = parameterisationsOf(fam)[0];
    let v;
    try { v = par.from(r.params); } catch (e) { v = r.params; }
    const values = {};
    for (const f of par.fields) values[f.key] = String(v[f.key]);
    const d = app.addFromPanel((x) => {
      x.kind = 'family';
      x.family = r.family;
      x.param = par.id;
      x.values = { [par.id]: values };
      x.data = Array.from(last.values);
      x.limits = last.limits;
      x.dataLabel = last.label;
      x.name = nameOf(r);
      x.fitInfo = { method: r.method, n: last.values.length + countLimits(last.limits), limits: countLimits(last.limits) || null, logL: r.logL, aic: r.aic, rms: null, se: r.se || null, params: { ...r.params } };
    });
    if (d) app.status(`Added as ${app.fullName(d)}.`);
  }

  function addEmpirical(method) {
    const { values, limits, label } = data.now();
    if (values.length < 2) { app.status('Enter at least two values first.', 'error'); return; }
    const d = app.addFromPanel((x) => {
      x.kind = 'empirical';
      x.emp.method = method;
      x.data = Array.from(values);
      x.dataLabel = label;
      x.name = '';
    });
    if (d) app.status(`Added as ${app.fullName(d)}${limits ? `, without the ${countLimits(limits)} limits: a distribution of the data takes values` : ''}.`);
  }

  /* ---- what is saved ---- */

  /* The fits as a table, everything of them at full precision: { head, rows, about }. */
  function table() {
    if (!last || !ranked.length) return null;
    const pairs = (o) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join('; ');
    const rows = ranked.map((r) => {
      if (r.why) return ['', r.label, r.method, ...new Array(16).fill(''), `not fitted: ${r.why}`];
      const own = Object.fromEntries(familyById(r.family).params.map((p) => [p.key, r.params[p.key]]));
      return [r.rank, r.label, r.method, pairs(own), r.se ? pairs(r.se) : '',
        r.logL, r.aic, r.aicc, r.bic, r.delta, r.weight, r.ks, r.ksP, r.ad, r.adP, r.cvm, r.chi2, r.chi2df, r.chi2p, noteOf(r)].map((v) => (typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : v));
    });
    return {
      head: ['Rank', 'Family', 'Method', 'Parameters', 'Standard errors', 'Log L', 'AIC', 'AICc', 'BIC', 'Delta', 'Weight', 'K-S D', 'K-S p', 'A2', 'A2 p', 'W2', 'Chi2', 'Chi2 df', 'Chi2 p', 'Note'],
      rows,
      about: [['Data', last.label], ['Values', last.values.length], ...(last.limits ? [['Limits', `${countLimits(last.limits)}: ${limitWords(last.limits, fmt, Infinity)}`]] : []), ['Ranked by', CRITERIA.find(([k]) => k === crit.value)[1]]],
    };
  }
  const tableNow = () => (byPoints() ? points.table() : table());
  const fileFor = (ext) => app.fileName(`${byPoints() ? 'percentile' : 'distribution'}-fits.${ext}`, 'fits');

  /* A cell of the report that is more than its text: a note stands under the name, and a parameter in one line. */
  function inReport(key, r) {
    if (key === 'name') return el('span', { text: nameOf(r) }, noteOf(r) ? el('small', { text: noteOf(r) }) : null);
    return key === 'params' ? el('span', {}, ...paramPieces(r).flatMap((t, i) => [i ? ' ' : '', el('span', { class: 'one', text: t })])) : null;
  }

  /* What the report has of the values fitted: what they are, how, the best fits, and how sure one is. */
  function report() {
    if (!last || last.sig !== sigNow) return null;
    const good = ranked.filter((r) => !r.why);
    if (!good.length) return null;
    const cols = columns(crit.value, true).filter(([key]) => !['plot', 'add', 'aicc', 'cvm', 'note'].includes(key));
    const shown = good.filter((r) => r.rank <= FIT_ROWS || chosen.includes(keyOf(r)));
    const n = last.values.length;
    const methods = [...new Set(good.map((r) => r.method))].map((m) => (m === 'mle' ? 'maximum likelihood' : 'the method of moments')).join(' and ');
    const more = good.length - shown.length;
    const bad = ranked.filter((r) => r.why);
    return {
      title: 'Fit to data',
      words: [`${last.label.charAt(0).toUpperCase()}${last.label.slice(1)}: ${n.toLocaleString('en')} values${last.limits ? ` and ${countLimits(last.limits).toLocaleString('en')} known only as limits (${limitWords(last.limits, fmt)})` : ''}. ${good.length} ${last.kind} fits by ${methods}, ranked by ${CRITERIA.find(([k]) => k === crit.value)[1]}.`],
      table: { head: cols.map(([, label]) => label), words: cols.flatMap(([key], i) => (['name', 'params'].includes(key) ? [i] : [])), rows: shown.map((r, i) => ({ class: i ? '' : 'first', cells: cols.map(([key, , , text]) => inReport(key, r) || text(r)) })) },
      after: [more ? `${more} more ${more === 1 ? 'fit is' : 'fits are'} further from the data.` : '', bad.length ? `Not fitted: ${bad.map((r) => `${r.label} (${r.why})`).join('; ')}.` : ''].filter(Boolean).join(' '),
      caption: chosen.length ? `${PLOT_WORDS[st().plot]} of ${chosen.length === 1 ? 'the fit' : 'the fits'} against the data.` : `${PLOT_WORDS[st().plot]} of the data.`,
      sure: boot.report(),
    };
  }

  registerActions({
    'ds:fitFrom': (ev, r) => { st().from = r.value; showFrom(); app.saveSoon(); app.redraw(); },
    'ds:fitSetting': () => { renderFamilies(); saveSettings(); scheduleAuto(); },
    'ds:fitRank': () => { saveSettings(); renderResults(); KvotInfo.refresh(); },
    'ds:fitSortBy': (ev, th) => { if ([...crit.options].some((o) => o.value === th.dataset.criterion)) { crit.value = th.dataset.criterion; saveSettings(); renderResults(); } },
    'ds:fitFamily': (ev, cb) => {
      const kind = effectiveKind();
      const cur = new Set(chosenFamilies(kind));
      if (cb.checked) cur.add(cb.dataset.family); else cur.delete(cb.dataset.family);
      setPick(kind, [...cur]);
      renderFamilies();
      saveSettings();
      scheduleAuto();
    },
    'ds:fitAllFamilies': () => { setPick(effectiveKind(), null); renderFamilies(); saveSettings(); scheduleAuto(); },
    'ds:fitNoFamilies': () => { setPick(effectiveKind(), []); renderFamilies(); saveSettings(); scheduleAuto(); },
    'ds:fitRun': () => run(true),
    'ds:fitStop': () => { idle(); app.stopJobs(); $('dsFitState').textContent = 'Stopped.'; },
    'ds:fitAdd': (ev, b) => { const r = ranked.find((x) => keyOf(x) === b.dataset.key); if (r) addResult(r); },
    'ds:fitAddBest': () => { const r = ranked.find((x) => !x.why); if (r) addResult(r); },
    'ds:fitToggle': (ev, cb) => {
      const key = cb.dataset.key;
      if (cb.checked) { if (!chosen.includes(key)) chosen.push(key); } else chosen = chosen.filter((k) => k !== key);
      if (chosen.length > 8) { chosen = chosen.slice(0, 8); app.status('At most eight fits are drawn at once.'); }
      renderResults();
      const again = $('dsFitTable').querySelector(`input[data-key="${key}"]`);
      if (again) again.focus({ preventScroll: true });
    },
    'ds:fitAllFits': () => { st().allFits = !st().allFits; app.saveSoon(); renderResults(); $('dsFitMore').firstElementChild.focus({ preventScroll: true }); },
    'ds:fitMeasures': () => { st().measures = !st().measures; app.saveSoon(); renderResults(); $('dsFitMore').lastElementChild.focus({ preventScroll: true }); },
    'ds:fitPlot': () => { saveSettings(); drawPlot(); },
    'ds:fitEmpirical': (ev, b) => addEmpirical(b.dataset.method),
    'ds:fitCsv': () => { const t = tableNow(); if (t) download(fileFor('csv'), csvText([t.head, ...t.rows])); },
    'ds:fitExcel': () => {
      const t = tableNow();
      if (!t) return;
      saveWorkbook(app, fileFor('xlsx'), [
        { name: 'Fits', head: t.head, rows: cells(t.rows), widths: t.about ? [6, 22, 8, 46, 46] : [6, 22, 46, 24, 18] },
        ...(t.about ? [{ name: 'About', head: ['What', 'Fitted'], rows: t.about, widths: [16, 80] }] : []),
      ]);
    },
  });

  const points = setupPoints(app, () => { if (byPoints()) showExport(); });
  const boot = setupBoot(app, {
    now: () => (last && last.sig === sigNow && !last.limits ? { sig: last.sig, values: last.values, results: ranked, trials: trials() ?? undefined } : null),
    keyOf, nameOf, redraw: drawPlot,
    /* the fit that was sampled is drawn, and has its row in the table, while there is room for one more */
    show: (key) => { if (chosen && !chosen.includes(key) && chosen.length < 8) { chosen.push(key); renderResults(); } else drawPlot(); },
  });
  restore();
  data.read();
  renderFamilies();
  sigNow = signature(options());

  return {
    render() {
      if (byPoints()) { points.render(); return; }
      if (fitsByItself() && !running && !(last && last.sig === sigNow)) run(false);
      else renderResults();
    },
    reset() {
      restore();
      last = null;
      chosen = null;
      data.read();
      renderFamilies();
      sigNow = signature(options());
      $('dsFitState').textContent = '';
      renderResults();
      boot.reset();
      points.reset();
    },
    /** Values handed over by another tab, with the limits that go with them, and the place for them shown. */
    setData(values, label, limits = null) { toValues(); data.set(values, label, limits); },
    /** A file of data, opened there. */
    openFile(file) { toValues(); return data.open(file); },
    /** What the report has of the tab, null without fits; and the values that are fitted, null for none. */
    report: () => (byPoints() ? points.report() : report()),
    data() { const { values, limits, label } = data.now(); return !byPoints() && values.length ? { values, limits, label } : null; },
    /** The plot of the tab as it is, in a theme's colours; null where there is none. */
    figure: (th) => (byPoints() ? points.figure(th) : figure(th)),
  };

  function toValues() {
    st().from = 'values';
    choose('dsFitFrom', 'values');
    showFrom();
  }
}
