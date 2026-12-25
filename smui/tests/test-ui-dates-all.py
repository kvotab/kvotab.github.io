#!/usr/bin/env python3
"""smui.html in a real browser: every platform shows dates as dates.

A date is a number of milliseconds since 1970, a time of day a number of
seconds after midnight; what a person should see is the date and the time,
and for the distance between two of them a length of time. This suite makes
three tables: one whose measured columns are dates, one where they are times
of day, and one whose factors are dates and times. It opens every platform on
them, Fit Model with each of its personalities, and Graph Maker and Tabulate
with a number of layouts, turns every check item of the red triangles on, and
reads all that the reports say: their titles, tables and notes, and of their
graphs the ticks, the colour bars, the labels and the hover texts. There may
be

  - no number of a million or more, unless it is neither a date nor a length
    of time, whatever its column is: a sum of squares, a variance, a random
    seed (PLAIN, with the reasons); and none that could be a time of that day
    in seconds, where the columns are times (SECONDS);
  - no date long before or after those of the table, which a length of time
    written as a date gives (1970-03-14), and no length of time of many
    years, which a date written as one gives (20,162 days): FAR has the
    exceptions;
  - no level of a factor as the number behind it;
  - no field too narrow for what is written in it, as one made for a number
    is for a date.

Whether they are the right dates and lengths is asked elsewhere: by hand in
test-ui-dates.py, and of each function of the engine in test_dates.py, which
calls it twice, over dates and over the same days as plain numbers.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-dates-all.py [1of2] [windows] [words of a run's name ...]

With the word windows every window that a red triangle opens (its items that
end in …) is read as well, its words and its fields: some 2,000 of them, and
the run takes twice as long.

1of2 and 2of2 are the halves of the runs, for two browsers side by side. A
run's name is as its check says it: "dates distribution a", "times bivariate
b", "factors model ls", "dates graph pie", "factors tabulate levels". Exit
status 0 when every check passes.
"""
import asyncio
import importlib.util
import json
import os
import re
import sys
import time

from cdp import BASE, Checks, open_page, wait_engine
from test_charts import GRAPHS_JS

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('hostile', os.path.join(HERE, 'test-ui-hostile.py'))
hostile = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hostile)      # (its __hx.specOf(): the roles of every platform, from a table's columns by their names)

check = Checks()

HELPERS = r'''
window.__all = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  DAY: 86400000,

  // Three tables with the same columns: in the one y, x, w, tt, v and xm are dates and z has times too; in the second
  // all these are times of day; in the third they are plain numbers, and the factors g, h and o are dates, dates with
  // a time, and times of day.
  make() {
    const n = 72, D = this.DAY, r = SM.util.rng('all dates'), first = Date.UTC(2024, 0, 15), day = (d) => first + D * Math.round(d);
    const c = { y: [], x: [], x2: [], x3: [], t: [], tt: [], cnt: [], cens: [], g: [], h: [], o: [], yb: [], txt: [], w: [], z: [], s: [], u: [], v: [], xm: [] };
    for (let i = 0; i < n; i++) {
      const gi = i % 4, hi = Math.floor(i / 4) % 2, x = 400 * r.u(), y = 0.6 * x + 200 + 20 * gi + 12 * hi + 33 * r.normal();
      c.y.push(day(y)); c.x.push(day(x)); c.x2.push([5, 17, 33].includes(i) ? null : +(2 * r.u() + 0.004 * y).toFixed(3)); c.x3.push(+r.normal().toFixed(3));
      c.t.push(i + 1); c.tt.push(day(7 * i)); c.cnt.push(Math.floor(4 * r.u() * (1 + hi))); c.cens.push(r.u() < 0.25 ? 1 : 0);
      c.g.push('ABCD'[gi]); c.h.push('uv'[hi]); c.o.push(['lo', 'mid', 'hi'][Math.floor(i / 8) % 3]); c.yb.push(r.u() < 1 / (1 + Math.exp(-(y - 340) / 80)) ? 'yes' : 'no');
      c.txt.push(['good fast product', 'bad slow service', 'fine good price and service', 'slow delivery', 'fast good service', 'bad price'][i % 6]);
      c.w.push(day(350 + 80 * r.normal())); c.z.push(Date.UTC(2025, 2, 3, 6) + 60000 * Math.round(600 * r.u())); c.s.push(`s${String(i % 12).padStart(2, '0')}`); c.u.push(`u${String(Math.floor(i / 4)).padStart(2, '0')}`); c.v.push(day(30 * Math.floor(i / 12)));
      c.xm.push(i % 9 === 4 ? null : day(x));
    }
    const kinds = { cens: 'nominal', o: 'ordinal' }, texts = ['g', 'h', 'o', 'yb', 'txt', 's', 'u'], dates = { y: 'date', x: 'date', w: 'date', tt: 'date', v: 'date', xm: 'date', z: 'datetime' };
    const columns = Object.entries(c).map(([name, values]) => ({ name, values, ...(texts.includes(name) ? { dataType: 'character' } : {}), ...(kinds[name] ? { modelingType: kinds[name] } : {}), ...(name === 'o' ? { valueOrder: ['lo', 'mid', 'hi'] } : {}) }));
    this.dates = new SM.Table({ name: 'dates', columns: columns.map((q) => ({ ...q, ...(dates[q.name] ? { format: { kind: dates[q.name] } } : {}) })) });
    this.times = new SM.Table({ name: 'times', columns: columns.map((q) => (!dates[q.name] ? q : { ...q, format: { kind: 'time', short: q.name !== 'z' }, values: q.values.map((v) => (v == null ? null : q.name === 'z' ? 39600 + (v - c.z[0]) / 1000 : 28800 + (72 * (v - first)) / D)) })) });
    const F = this.LEVELS = { g: { at: { A: Date.UTC(2024, 2, 1), B: Date.UTC(2024, 2, 15), C: Date.UTC(2024, 5, 3), D: Date.UTC(2024, 8, 27) }, format: { kind: 'date' } },
      h: { at: { u: Date.UTC(2024, 4, 5, 8, 30), v: Date.UTC(2024, 4, 5, 20) }, format: { kind: 'datetime' } }, o: { at: { lo: 21600, mid: 43200, hi: 64800 }, format: { kind: 'time', short: true } } };
    this.factors = new SM.Table({ name: 'factors', columns: columns.map((q) => (F[q.name] ? { name: q.name, dataType: 'numeric', modelingType: q.name === 'o' ? 'ordinal' : 'nominal', values: q.values.map((v) => F[q.name].at[v]), format: F[q.name].format }
      : dates[q.name] ? { ...q, values: q.values.map((v) => (v == null ? null : +(v / D).toFixed(5))) } : q)) });
    this.all = [this.dates, this.times, this.factors]; for (const t of this.all) SM.app.addTable(t);
    return this.all.map((t) => [t.name, t.nrows, t.columns.filter((q) => q.format).map((q) => q.name)]);
  },

  // An effect as text, as the model's effects are written in the runs: x, g, x*g, h[g] (nested), g& (random)
  effect(text) {
    const [, a, , nest, rnd] = /^([^[&]+)(\[([^\]]+)\])?(&)?$/.exec(text), col = (n) => this.t.col(n), names = a.split('*'), N = nest ? nest.split(',') : [];
    return { cols: names.map((n) => col(n).id), names, nest: N.map((n) => col(n).id), nestNames: N, random: !!rnd };
  },

  // The check items of the red triangles that are off, but for those that would take the tables away.
  off(rep) {
    const found = [], walk = (items) => { for (const it of items || []) { if (!it || it.disabled || /\bOnly\b/.test(it.label)) continue; if (it.submenu) walk(typeof it.submenu === 'function' ? it.submenu() : it.submenu); else if (it.checked === false && it.action && /this\.toggle\(/.test(String(it.action))) found.push(it); } };
    for (const s of rep.body.querySelectorAll('.sm-ob')) if (s._outline) walk(s._outline.menuItems());
    return found;
  },

  // All of them on, and what then has check items of its own too. One item can put another out: that one is put back.
  async allOn(rep) {
    const done = new Set();
    for (let round = 0; round < 3; round++) {
      const items = this.off(rep).filter((it) => !done.has(`${it.label} ${round}`)); if (!items.length) break;
      const run = rep.run, o = rep.spec.options; rep.run = () => {};
      for (const it of items) { const was = { ...o }; it.action(); done.add(`${it.label} ${round}`); for (const k of Object.keys(was)) if (was[k] === true && o[k] === false) o[k] = true; }
      delete rep.run; if (rep.run !== run) rep.run = run;
      const over = new Promise((ok) => { rep.on('done', ok); }); rep.run(); await Promise.race([over, this.sleep(60000)]);
      if (!this.off(rep).some((it) => ![...done].some((q) => q.startsWith(`${it.label} `)))) break;
    }
    return done.size;
  },

  // Until the report and its graphs say the same thing twice: a graph of dates is given its ticks after it is drawn.
  async still(rep) {
    for (const s of rep.body.querySelectorAll('.sm-ob.is-closed')) if (s._outline) s._outline.setOpen(true);
    await __gr.graphs(rep);
    const now = () => rep.body.textContent.length + ' ' + (rep.plots || []).map((p) => (p.box._fullLayout ? Object.entries(p.box._fullLayout).filter(([k]) => /^[xy]axis\d*$/.test(k)).map(([, a]) => (a._vals || []).map((v) => v.text)).join('|') : '')).join('/');
    for (let i = 0, was = null, same = 0; i < 100 && same < 3; i++) { const s = now(); same = s === was && !SM.engine.busy ? same + 1 : 0; was = s; await this.sleep(30); }
  },

  // What there is to read in a report: [where, what, how it is written], the same place only once.
  read(rep) {
    const out = [], place = (e) => { const p = []; for (let s = e.closest('.sm-ob'); s; s = s.parentElement && s.parentElement.closest('.sm-ob')) p.unshift(s._outline ? s._outline.titleEl.textContent : '?'); return p.join(' > '); };
    const add = (where, what) => { const s = String(what).replace(/\s+/g, ' ').trim(); if (s) out.push([where, s]); }, own = (e) => !e.closest('details.sm-code, .js-plotly-plot'), lines = (e) => { const s = [...e.querySelectorAll('tspan')]; return s.length ? s.map((q) => q.textContent).join(' ') : e.textContent; };
    for (const s of rep.body.querySelectorAll('.sm-ob')) if (s._outline) add('title', s._outline.titleEl.textContent);
    for (const t of rep.body.querySelectorAll('table')) {
      if (!own(t)) continue;
      const at = place(t), caption = t.caption ? t.caption.textContent : '';
      if (caption) add(`${at} [caption]`, caption);
      if (t.matches('.sm-kv')) { for (const r of t.rows) for (let j = 0; j + 1 < r.cells.length; j += 2) { add(`${at} [label]`, r.cells[j].textContent); add(`${at} | ${r.cells[j].textContent}`, r.cells[j + 1].textContent); } continue; }
      const heads = t.tHead ? [...t.tHead.rows[t.tHead.rows.length - 1].cells].map((c) => c.textContent.replace(/[▲▼]/g, '').trim()) : [];
      for (const r of t.rows) [...r.cells].forEach((c, j) => add(`${at} [${caption}] ${heads[j] || ''} | ${j ? r.cells[0].textContent.replace(/\s+/g, ' ').trim() : ''}`, c.textContent));
    }
    for (const e of rep.body.querySelectorAll('.sm-ob-note, .sm-biv-eq, .sm-ob-warn, .sm-prof-val, .sm-prof-ci, p, output, label, option, legend, svg text')) if (own(e) && !e.closest('table')) add(`${place(e)} (text)`, e.textContent);
    for (const e of rep.body.querySelectorAll('input[type=text], input:not([type])')) if (own(e) && !e.closest('table')) add(`${place(e)} (field ${e.getAttribute('aria-label') || ''})`, e.value);
    for (const p of rep.plots || []) {
      const gd = p.box, L = gd && gd._fullLayout, at = `${place(gd)} «${p.opts.title || ''}»`; if (!L) continue;
      add('title', p.opts.title || '');
      for (const k of Object.keys(L).filter((s) => /^[xy]axis\d*$/.test(s))) { const A = L[k]; if (A.visible !== false && A.showticklabels !== false) for (const v of A._vals || []) add(`${at} ${k} (${(A.title && A.title.text) || ''})`, v.text || ''); if (A.title && A.title.text) add(`${at} ${k} title`, A.title.text); }
      for (const a of L.annotations || []) add(`${at} label`, a.text || '');
      for (const e of gd.querySelectorAll('.cbaxis text, .legendtext, .contourlabels text, .bartext, .slicetext, .textpoint text')) add(`${at} ${e.closest('.cbaxis') ? 'colour bar' : 'text'}`, lines(e));
      for (const t of gd._fullData || []) for (const key of ['hovertext', 'text', 'name', 'labels']) for (const s of (Array.isArray(t[key]) ? t[key].flat().slice(0, 40) : [t[key]])) if (typeof s === 'string') add(`${at} hover ${key}`, s);
      for (const t of gd._fullData || []) { const h = Array.isArray(t.hovertemplate) ? t.hovertemplate[0] : t.hovertemplate; if (h) add(`${at} hover template`, h.replace(/%\{[^}]*\}/g, '')); }
    }
    return out;
  },

  // Of what a report says, what is no good. kind: which of the tables it is on.
  bad(said, kind) {
    const found = new Map(), add = (why, where, what) => { const k = `${why}: ${where}`; if (!found.has(k)) found.set(k, what); };
    const WHEN = /(?:(?<![\w)\]])[−-])?(?<!\d)\d{4,}-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?/g, CLOCK = /(?<![\d:])\d{1,3}:\d\d(?::\d\d(?:\.\d+)?)?(?![\d:])/g, LONG = /(?<![\w.,])([−-]?[\d,]+(?:\.\d+)?)[  ]days?(?!\w)/g;
    const levels = ['2024-05-05 08:30:00', '2024-05-05 20:00:00', '2024-03-01', '2024-03-15', '2024-06-03', '2024-09-27', '06:00', '12:00', '18:00'], raw = new Set(Object.values(this.LEVELS.o.at).map(String));
    for (const [where, text] of said) {
      const what = text.replace(/1970-01-01|50:50|24 hours, 7 days, 12 months/g, '…');                 // (a note's "days since 1970-01-01"; a mixture of two halves; the periods of a circle)
      if (/\bNaN\b|\bundefined\b|Invalid Date|\[object/.test(what)) add('no value', where, what);
      const rest = what.replace(WHEN, ' ').replace(CLOCK, ' ').replace(/[−]/g, '-');
      for (const m of rest.matchAll(/(?<![\w.,-])-?(\d[\d,]*)(\.\d+)?(?:e\+?(\d+)|([kMGBT])(?![\w]))?(?![\w,]*\d)/g)) {
        const v = Number(m[1].replace(/,/g, '') + (m[2] || '')) * 10 ** (m[3] ? Number(m[3]) : 0) * ({ k: 1e3, M: 1e6, G: 1e9, B: 1e9, T: 1e12 }[m[4]] || 1);
        if (v >= 1e6) { add('a large number', where, what); break; }
        if (kind === 'factors' && raw.has(m[0])) { add('the number of a level', where, what); break; }
        if (kind === 'times' && v >= 20000 && v <= 90000) { add('a time in seconds', where, what); break; }
      }
      const dates = what.match(WHEN) || [], lengths = [...what.matchAll(LONG)].map((m) => Math.abs(Number(m[1].replace(/,/g, '').replace('−', '-'))));
      if (kind === 'dates') {
        if (dates.some((s) => !/^202[2-7]-/.test(s))) add('a far date', where, what);
        if (lengths.some((v) => v > 2000)) add('a long time', where, what);
      } else if (kind === 'times') {
        if (dates.length || lengths.length) add('a date among times', where, what);
      } else {                                 // no column of numbers has a format there: what is a date, a time or a length of time is a level's name (or the beginning of one) or wrong
        let left = what; for (const s of levels) left = left.split(s).join(' ');
        const cut = /^(.{6,})…$/.exec(left.trim()); if (cut && levels.some((s) => s.startsWith(cut[1]))) left = '';
        if (WHEN.test(left) || CLOCK.test(left) || LONG.test(left)) add('no level', where, what);
        WHEN.lastIndex = CLOCK.lastIndex = LONG.lastIndex = 0;
      }
    }
    return [...found];
  },

  // The fields under root whose text is longer than they have room for: [label, text, by how many pixels].
  cut(root) {
    const pen = this.pen || (this.pen = document.createElement('canvas').getContext('2d')), out = [];
    for (const i of root.querySelectorAll('input')) {
      if (/^(?:checkbox|radio|range|color|file)$/.test(i.type) || !i.getClientRects().length) continue;
      const s = getComputedStyle(i), text = i.value || i.placeholder || '', room = i.getBoundingClientRect().width - ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((a, k) => a + parseFloat(s[k]), 0);
      pen.font = s.font; const over = pen.measureText(text).width - room; if (over > 0.6) out.push([i.getAttribute('aria-label') || (i.labels && i.labels[0] && i.labels[0].textContent) || i.id, text, Math.round(over)]);
    }
    return out;
  },

  // Every window that a red triangle opens, but for the browser's own and the axes of an intercept: how many, what they say, their fields too narrow.
  async windows(rep) {
    const items = [], said = [], cut = [], walk = (list, path) => { for (const it of list || []) { if (!it || it.disabled) continue; const p = [...path, it.label]; if (it.submenu) walk(typeof it.submenu === 'function' ? it.submenu() : it.submenu, p); else if (/…$/.test(it.label) && it.action && it.label !== 'Print…' && !/Intercept/.test(p.join(' '))) items.push([p.join(' > '), it]); } };
    for (const s of rep.body.querySelectorAll('.sm-ob')) if (s._outline) walk(s._outline.menuItems(), [s._outline.titleEl.textContent]);
    const open = () => [...document.querySelectorAll('.sm-dialog')]; let n = 0;
    for (const [path, it] of items) {
      it.action(); for (let k = 0; k < 40 && !open().length; k++) await this.sleep(15);
      const d = open().pop(); if (!d) continue;                       // (it told in a line why there is none)
      n++; await this.sleep(20);
      for (const e of d.querySelectorAll('label, p, legend, option, th, td, output, h4, .sm-ob-note, .sm-dialog-lead')) { const c = e.cloneNode(true); c.querySelectorAll('select, input, textarea').forEach((q) => q.remove()); said.push([`${path} (text)`, c.textContent]); }
      for (const i of d.querySelectorAll('input, textarea')) if (!/^(?:checkbox|radio|range|color|file)$/.test(i.type)) { const l = i.getAttribute('aria-label') || (i.labels && i.labels[0] && i.labels[0].textContent) || ''; said.push([`${path} (field ${l})`, i.value], [`${path} (field ${l})`, i.placeholder || '']); }
      cut.push(...this.cut(d).map((q) => [path, ...q]));
      for (let k = 0; k < 5 && open().length; k++) { const b = [...open().pop().querySelectorAll('button')].find((q) => /^(?:Cancel|Close)$/.test(q.textContent.trim())); if (b) b.click(); await this.sleep(20); }
    }
    return { n, said, cut };
  },

  // One run: the report opened, read, and read again with every check item on.
  async run(job) {
    const t = this.t = this[job.table], P = SM.platforms.get(job.id); __hx.t = t;
    const roles = job.roles ? Object.fromEntries(Object.entries(job.roles).map(([k, names]) => [k, names.map((n) => t.col(n).id)])) : __hx.specOf(P, job.variant); if (!roles) return { skipped: true };
    SM.app.showTab(SM.app.tabOf(t));
    const own = JSON.parse(JSON.stringify(__hx.OPTIONS[job.id] || {})), options = { ...own, ...this.options(job) }, spec = { roles, options };
    if (job.effects) { spec.effects = job.effects.map((e) => this.effect(e)); delete spec.roles.x; }
    const rep = SM.app.openReport(P, spec, t), over = await __hx.finish(rep, 90000);
    if (job.zones) await this.layout(rep, job);
    await this.still(rep); const said = this.read(rep), count = () => rep.body.querySelectorAll('table').length, first = count(); let on = 0;
    if (!job.zones && !job.tab) { on = await this.allOn(rep); if (on) { await this.still(rep); said.push(...this.read(rep)); } }
    const cut = this.cut(rep.body); let windows = 0;
    if (job.windows) { const W = await this.windows(rep); windows = W.n; said.push(...W.said); cut.push(...W.cut); }
    const r = { over, on, windows, cut, bad: this.bad(said, job.table), said: said.length, first, tables: count(), plots: (rep.plots || []).filter((p) => p.drawn).length, undrawn: __gr.undrawn(rep), errors: __hx.errors(rep) };
    window.R = rep; if (!window.KEEP) SM.app.closeReport(rep);
    return r;
  },
  // What some platforms need before they have anything to say.
  options(job) {
    const I = (n) => this.t.col(n).id, k = I('txt');
    if (job.id === 'meta' && job.table !== 'factors') return { loo: true, cum: { by: I('tt'), desc: false }, mreg: [I('x')], ...job.options };
    if (job.id === 'functional' && job.roles && job.roles.yl) return { format: 'long' };
    if (job.id === 'text' && job.table !== 'factors') return { [`${k}|cloud`]: true, [`${k}|cloudColor`]: 'column', [`${k}|cloudBy`]: I('y'), [`${k}|termsel`]: { response: I('y'), target: null, weighting: 'binary', minFreq: 3, maxTerms: 100, early: true }, ...job.options };
    if (job.id === 'tabulate') { const ref = (s) => { const c = this.t.col(s.replace('*', '')); return { id: c.id, name: c.name, ...(s.endsWith('*') ? { as: 'bins', bins: 5 } : {}) }; };
      return { tab: { rows: job.tab.rows.map((c) => c.map(ref)), cols: job.tab.cols.map((c) => c.map(ref)), analysis: job.tab.analysis.map(ref), stats: job.tab.stats, quantiles: [25, 75], allRows: true }, panel: false, chart: true }; }
    return job.options || {};
  },
  // Graph Maker's zones, elements, their properties, and bins or axes of the plan.
  async layout(rep, job) {
    const gm = SM.platforms.get('graphmaker').builder(rep), t = this.t;
    await gm.update((S) => { for (const k of Object.keys(S.zones)) S.zones[k] = []; for (const [k, names] of Object.entries(job.zones)) S.zones[k] = names.map((n) => ({ id: t.col(n).id, name: n })); S.auto = false; S.elements = []; Object.assign(S, job.more || {}); });
    await gm.elements(job.elements); for (const [type, kv] of Object.entries(job.props || {})) for (const [k, v] of Object.entries(kv)) await gm.prop(type, k, v);
    await gm.idle();
  },
};
'''

# The roles of the platforms whose columns the hostile suite chooses in another way.
MEASURED = {
    'tsforecast': ({'y': ['y'], 'time': ['tt']}, {'y': ['y'], 'time': ['tt'], 'group': ['h']}), 'timeseries': ({'y': ['y'], 'time': ['tt']}, {'y': ['y'], 'time': ['tt'], 'inputs': ['x']}),
    'multits': ({'y': ['y', 'x'], 'time': ['tt']}, {'y': ['y', 'x2'], 'time': ['tt'], 'exog': ['w']}), 'controlchart': ({'y': ['y']}, {'y': ['y'], 'subgroup': ['o'], 'phase': ['h']}),
    'capability': ({'y': ['y']}, {'y': ['y'], 'subgroup': ['h']}), 'variability': ({'y': ['y'], 'x': ['g', 'h']}, {'y': ['yb'], 'x': ['g'], 'part': ['h']}),
    'compare': ({'y': ['y'], 'pred': ['x', 'w']}, {'y': ['y'], 'pred': ['x', 'w'], 'group': ['h']}), 'survival': ({'y': ['y'], 'censor': ['cens']}, {'y': ['y'], 'censor': ['cens'], 'group': ['g']}),
    'lifedist': ({'y': ['y'], 'censor': ['cens']}, {'y': ['y'], 'censor': ['cens'], 'by': ['h']}), 'parametric': ({'y': ['y'], 'censor': ['cens'], 'x': ['x']}, {'y': ['y'], 'censor': ['cens'], 'x': ['g', 'x']}),
    'phreg': ({'y': ['y'], 'censor': ['cens'], 'x': ['x']}, {'y': ['y'], 'censor': ['cens'], 'x': ['g', 'x']}), 'treatment': ({'y': ['y'], 'treatment': ['yb'], 'covariates': ['x']}, {'y': ['y'], 'treatment': ['h'], 'covariates': ['x', 'g']}),
    'mediation': ({'y': ['y'], 'treatment': ['x'], 'mediator': ['w'], 'covariates': ['g']}, {'y': ['yb'], 'treatment': ['h'], 'mediator': ['x'], 'covariates': ['g']}),
    'uplift': ({'y': ['yb'], 'treatment': ['h'], 'x': ['x', 'g']}, {'y': ['y'], 'treatment': ['cens'], 'x': ['x', 'o']}), 'gam': ({'y': ['y'], 'smooth': ['x']}, {'y': ['yb'], 'smooth': ['x'], 'linear': ['g']}),
    'matchedpairs': ({'y': ['y', 'x']}, {'y': ['y', 'x'], 'x': ['g']}), 'mi': ({'y': ['x2', 'xm', 'y'], 'response': ['y']}, {'y': ['x2', 'y', 'g'], 'response': ['yb']}),
    'missing': ({'y': ['x2', 'xm', 'y']}, {'y': ['xm', 'o', 'txt']}), 'bivariate': ({'y': ['y'], 'x': ['x', 'g']}, {'y': ['yb'], 'x': ['x', 'h']}), 'distribution': ({'y': ['y', 'g']}, {'y': ['z']}),
    'mixtures': ({'y': ['y']}, {'y': ['y', 'x', 'w']}), 'discriminant': ({'y': ['y', 'x', 'w'], 'x': ['g']}, {'y': ['y', 'x2'], 'x': ['h']}), 'copula': ({'y': ['y', 'x']}, {'y': ['y', 'x', 'x2']}),
    'multivariate': ({'y': ['y', 'x', 'w']}, {'y': ['y', 'x', 'x2']}), 'outliers': ({'y': ['y', 'x']}, {'y': ['y', 'x', 'x2']}), 'evaldesign': ({'x': ['x', 'h', 'x2']}, {'x': ['x', 'tt', 'g'], 'wp': ['o']}),
    'manytests': ({'y': ['y', 'x'], 'x': ['g']}, {'y': ['y', 'w'], 'x': ['h']}), 'ternary': ({'y': ['x', 'y', 'w']}, {'y': ['x2', 'y', 'w'], 'color': ['y']}),
    'meta': ({'effect': ['x3'], 'se': ['x2'], 'label': ['v'], 'group': ['o'], 'covariates': ['x']}, {'effect': ['x3'], 'se': ['x2'], 'label': ['tt']}),
    'scatter3d': ({'y': ['y', 'x', 'w'], 'color': ['g']}, {'y': ['x2', 'x', 'x3'], 'color': ['y']}), 'gaussproc': ({'y': ['y'], 'x': ['x', 'w'], 'by': ['h']}, {'y': ['y'], 'x': ['x', 'x3']}),
    'hcluster': ({'y': ['y', 'x', 'w']}, {'y': ['y', 'x2', 'w'], 'label': ['y']}), 'kmeans': ({'y': ['y', 'x', 'w']}, {'y': ['y', 'x2', 'w']}), 'mds': ({'y': ['y', 'x', 'w']}, {'y': ['y', 'x2', 'w'], 'label': ['y']}),
    'pca': ({'y': ['y', 'x', 'w']}, {'y': ['y', 'x2', 'w']}), 'circular': ({'y': ['z', 'y'], 'x': ['g']}, {'y': ['y', 'z', 'x']}), 'embedding': ({'y': ['x', 'x2', 'x3'], 'color': ['y']}, {'y': ['x', 'x2', 'y'], 'color': ['g']}),
    'functional': ({'yl': ['y'], 'id': ['g'], 'x': ['tt']}, {'y': ['y', 'x', 'w'], 'id': []}), 'treemap': ({'x': ['g'], 'size': ['x2'], 'color': ['y']}, {'x': ['g', 'h'], 'color': ['w']}), 'bubble': ({'y': ['y'], 'x': ['x'], 'id': ['g'], 'by': ['h']}, {'y': ['y'], 'x': ['x'], 'id': ['s'], 'color': ['w'], 'time': ['v']}),
}
SKIP = {'bootstrap', 'pyscript', 'colviewer', 'power', 'calculators', 'graphmaker', 'tabulate', 'fitmodel'}     # (without a table's columns, or with runs of their own)


def model(personality, y, effects, options=None, **roles):
    return {'id': 'fitmodel', 'roles': {'y': [y] if isinstance(y, str) else y, 'x': ['x'], **roles}, 'effects': effects, 'options': {'personality': personality, **(options or {})}}


# Fit Model: over the tables with dates and with times measured, and over the one with dates and times as factors.
MODELS = {
    'dates': {
        'ls': model('standard', 'y', ['x', 'g', 'x*g']), 'ls square': model('standard', 'y', ['x', 'x*x', 'h']), 'two responses': model('standard', ['y', 'w'], ['x', 'h']),
        'glm': model('glm', 'y', ['x', 'g'], {'dist': 'normal'}), 'glm binomial': model('glm', 'yb', ['x', 'h'], {'dist': 'binomial'}), 'glm poisson': model('glm', 'cnt', ['x', 'g'], {'dist': 'poisson'}), 'glm gamma': model('glm', 'x2', ['x', 'h'], {'dist': 'gamma'}),
        'gee': model('gee', 'y', ['x', 'h'], {'workCorr': 'exchangeable'}, subject=['s']), 'gee ar1': model('gee', 'y', ['x', 'h'], {'workCorr': 'ar1'}, subject=['s'], time=['v']), 'gee binomial': model('gee', 'yb', ['x', 'h'], {'dist': 'binomial'}, subject=['s']),
        'binary': model('nominal', 'yb', ['x', 'h']), 'nominal': model('nominal', 'g', ['x', 'h']), 'ordinal': model('ordinal', 'o', ['x', 'h']), 'stepwise': model('stepwise', 'y', ['x', 'g', 'w', 'x3']), 'stepwise binary': model('stepwise', 'yb', ['x', 'h', 'w']),
        'penalized': model('penreg', 'y', ['x', 'g', 'w']), 'penalized binary': model('penreg', 'yb', ['x', 'h', 'w'], {'dist': 'binomial'}), 'quantile': model('quantreg', 'y', ['x', 'g']), 'manova': model('manova', ['y', 'w', 'x3'], ['g', 'x']),
        'iv': model('iv', 'y', ['x', 'g'], endog=['x'], instruments=['w', 'x2']), 'random': model('standard', 'y', ['x', 'h', 's&']), 'mixed': model('mixed', 'y', ['x', 'h', 's&']), 'mixed repeated': model('mixed', 'y', ['x', 'h'], {'mxStructure': 'ar1'}, repeated=['v'], subject=['s']),
    },
    'factors': {
        'ls': model('standard', 'y', ['x', 'g', 'h', 'g*h']), 'ls nested': model('standard', 'y', ['g', 'h[g]', 'x']), 'ls crossed': model('standard', 'y', ['x', 'g', 'x*g']), 'binary': model('nominal', 'h', ['x', 'g']), 'nominal': model('nominal', 'g', ['x', 'h']), 'ordinal': model('ordinal', 'o', ['x', 'h']),
        'glm binomial': model('glm', 'h', ['x', 'g'], {'dist': 'binomial'}), 'glm poisson': model('glm', 'cnt', ['x', 'g', 'h'], {'dist': 'poisson'}), 'gee': model('gee', 'y', ['x', 'h'], {'workCorr': 'exchangeable'}, subject=['g']), 'gee nested': model('gee', 'y', ['x', 'h'], {'workCorr': 'nested'}, subject=['s'], subgroup=['o']),
        'mixed': model('mixed', 'y', ['x', 'h', 'g&', 'h*g&']), 'mixed repeated': model('mixed', 'y', ['x', 'h'], {'mxStructure': 'un'}, repeated=['g'], subject=['u']), 'stepwise': model('stepwise', 'y', ['x', 'g', 'h', 'o']), 'stepwise binary': model('stepwise', 'h', ['x', 'g', 'o']),
        'penalized': model('penreg', 'y', ['x', 'g', 'h']), 'quantile': model('quantreg', 'y', ['x', 'g', 'h']), 'manova': model('manova', ['y', 'x2', 'x3'], ['g', 'h']), 'iv': model('iv', 'y', ['x', 'g'], endog=['x'], instruments=['x2', 'x3', 'h']),
    },
}
# More of the platforms with dates and times as factors: the responses, too.
FACTORS = {
    'boosted binary': ('boosted', {'y': ['h'], 'x': ['x', 'g', 'o']}), 'partition four levels': ('partition', {'y': ['g'], 'x': ['x', 'h', 'o']}), 'partition binary': ('partition', {'y': ['h'], 'x': ['x', 'g', 'o']}), 'forest binary': ('forest', {'y': ['h'], 'x': ['x', 'g', 'o']}),
    'knn': ('knn', {'y': ['g'], 'x': ['x', 'h']}), 'svm': ('svm', {'y': ['h'], 'x': ['x', 'x3', 'g']}), 'naive Bayes': ('naivebayes', {'y': ['g'], 'x': ['x', 'h', 'o']}), 'neural': ('neural', {'y': ['h'], 'x': ['x', 'g']}),
    'many models': ('manymodels', {'y': ['h'], 'x': ['x', 'g']}), 'survival': ('survival', {'y': ['t'], 'censor': ['cens'], 'group': ['g']}), 'distribution': ('distribution', {'y': ['g', 'h', 'o']}), 'bivariate': ('bivariate', {'y': ['g', 'y', 'h'], 'x': ['h', 'g', 'x']}),
    'pairs': ('matchedpairs', {'y': ['h', 'g']}), 'gam binomial': ('gam', {'y': ['h'], 'smooth': ['x'], 'linear': ['g']}), 'agreement': ('variability', {'y': ['h'], 'x': ['g'], 'part': ['o']}), 'control chart': ('controlchart', {'y': ['y'], 'subgroup': ['g'], 'phase': ['h']}),
}
M = 'width'
GRAPHS = {
    'dates': {
        'points and a smoother': ({'x': ['x'], 'y': ['x2']}, ['points', 'smoother'], {}, {}), 'fit': ({'x': ['x'], 'y': ['y']}, ['points', 'fit', 'ellipse'], {'fit': {'degree': 2, 'rmse': True, 'equation': True, 'r2': True, 'ftest': True}, 'ellipse': {'meanPoint': True}}, {}),
        'contour': ({'x': ['x'], 'y': ['y']}, ['points', 'contour'], {}, {}), 'violin': ({'x': ['g'], 'y': ['y']}, ['contour'], {}, {}), 'box': ({'x': ['g'], 'y': ['y'], 'overlay': ['h']}, ['box'], {}, {}), 'histogram': ({'x': ['y'], 'overlay': ['g']}, ['histogram'], {'histogram': {'histStyle': 'kernel'}}, {}),
        'histogram by months': ({'x': ['y']}, ['histogram'], {'histogram': {'binWidth': 'M1'}}, {}), 'heat map': ({'x': ['g'], 'y': ['h'], 'color': ['y']}, ['heatmap'], {'heatmap': {'label': 'value'}}, {}), 'heat map of points': ({'x': ['x'], 'y': ['y']}, ['heatmap'], {}, {}),
        **{f'bar of the {s}': ({'x': ['g'], 'y': ['y']}, ['bar'], {'bar': {'summary': s, 'label': 'value'}}, {}) for s in ('mean', 'n', 'sd', 'range', 'pct', 'min', 'median')}, 'bars with errors': ({'x': ['g'], 'y': ['y'], 'overlay': ['h']}, ['bar'], {'bar': {'interval': 'se'}}, {}),
        'line': ({'x': ['g'], 'y': ['y'], 'overlay': ['h']}, ['line', 'points'], {}, {}), 'area': ({'x': ['x'], 'y': ['x2']}, ['area'], {}, {}), 'caption': ({'x': ['g'], 'y': ['y']}, ['points', 'caption'], {'caption': {'stats': ['mean', 'sd', 'n', 'range']}}, {}),
        'pie': ({'x': ['g'], 'y': ['y']}, ['pie'], {'pie': {'summary': 'mean', 'label': 'value'}}, {}), 'panels': ({'x': ['x2'], 'y': ['y'], 'groupX': ['z'], 'groupY': ['g']}, ['points'], {}, {'bins': {'z': {'n': 3, 'method': M}}}), 'overlay of bins': ({'x': ['x2'], 'y': ['x3'], 'overlay': ['w']}, ['points', 'line'], {}, {'bins': {'w': {'n': 4, 'method': M}}}),
        'wrap': ({'x': ['x2'], 'y': ['y'], 'wrap': ['w']}, ['points'], {}, {'bins': {'w': {'n': 4, 'method': 'quantile'}}}), 'colour': ({'x': ['x2'], 'y': ['x3'], 'color': ['y']}, ['points'], {}, {}), 'size': ({'x': ['x2'], 'y': ['x3'], 'size': ['y']}, ['points'], {}, {}), 'two merged': ({'x': ['g'], 'y': ['y', 'w']}, ['points', 'line'], {}, {'yMode': 'merge'}),
    },
    'factors': {
        'panels': ({'x': ['x'], 'y': ['y'], 'groupX': ['g'], 'groupY': ['o']}, ['points'], {}, {}), 'overlay': ({'x': ['x'], 'y': ['y'], 'overlay': ['h'], 'wrap': ['o']}, ['points', 'fit'], {}, {}), 'mosaic': ({'x': ['o'], 'y': ['g']}, ['mosaic'], {}, {}), 'bars': ({'x': ['g'], 'y': ['y'], 'overlay': ['o']}, ['bar'], {'bar': {'label': 'value'}}, {}),
        'colour': ({'x': ['g'], 'y': ['y'], 'color': ['h']}, ['points', 'box'], {}, {}), 'heat map': ({'x': ['g'], 'y': ['o'], 'color': ['y']}, ['heatmap'], {'heatmap': {'label': 'value'}}, {}), 'pie': ({'x': ['o'], 'groupX': ['h']}, ['pie'], {'pie': {'label': 'value'}}, {}),
    },
}
STATS = ['N', 'Mean', 'Std Dev', 'Min', 'Max', 'Range', 'Median', 'Quantiles', 'Std Err', 'Interquartile Range', 'Mode', '% of Total', 'Column %']
TABLES = {
    'dates': {'statistics': {'rows': [['g']], 'cols': [], 'analysis': ['y', 'x2'], 'stats': STATS}, 'bins': {'rows': [['w*']], 'cols': [['h']], 'analysis': ['y'], 'stats': ['Mean', 'Range']}},
    'factors': {'levels': {'rows': [['g', 'o']], 'cols': [['h']], 'analysis': ['y'], 'stats': ['N', 'Mean']}},
}

for _part in (MODELS, GRAPHS, TABLES):
    _part['times'] = {k: v for k, v in _part['dates'].items() if 'months' not in k}

# Numbers of a million and more that are neither dates nor lengths of time: where they stand, and what they are.
PLAIN = [
    (r'Covariance|Within Matrix|Between Matrix|dCov|SSCP|E Matrix|H Matrix', 'products of two columns: milliseconds squared'),
    (r'Sum of Squares|Mean Square|\bSS\b|SSE|\bMSE?\b|Candidate SS|Seq SS|Press|OOB Loss|Loss/N|Var(iance)? Component|Variance\b|τ²|s²|\bVar\b|DFFITS²', 'sums of squares and variances: milliseconds squared'),
    (r'Deviance|Pearson|dispersion|Dispersion|GCV|\bUBRE\b|Penalty α|Quasi', 'a deviance of a normal model is a sum of squares'),
    (r'Heterogeneity|Summary Estimates', "a meta-analysis' variances, and its ratios of them"),
    (r'Profile Likelihood Intervals|> Iterations|Semivariance', 'variance components'),
    (r'\bφ', "GEE's scale is a variance"),
    (r'\bFPE\b|det Ω', 'products of the variances of two series'),
    (r'\)\*\(', 'a product of two columns, or the square of one'),
    (r'Sigma²', "a Gaussian process' variance"),
    (r'Zero inflation', 'without zeros to spare, their logit is as far down as it goes'),
    (r'Simulate… \(field (?!Intercept)', 'variance components'),
    (r'Hodrick-Prescott Filter', "the filter's λ for a series by the week"),
    (r'\| Sum$|\] Sum \|', 'a sum of dates is no date'),
    (r'[Ss]eed|random_state', 'a random seed'),
    (r'Spectral density|spectral density', 'a spectral density is a variance'),
    (r'ChiSquare|F Ratio|Approx\. F|\bWald\b|t Ratio|Hotelling|Pillai|Roy', 'a ratio of a date to its standard error'),
]
# Numbers between 20,000 and 90,000 in a report of times of day that are no time in seconds.
SECONDS = [
    (r'Estimate|Coefficient|Prediction Expression|Intercept|«y vs\. x» label|hover template|complete-case estimates', 'the coefficients of a model of times are in seconds'),
    (r'Sum of Check Losses', 'and so are the losses it makes the least of'),
]
# Dates and lengths of time that are far from the table's, as they should be.
FAR = [
    (r'Intercept', 'the response where every regressor is zero, a date where dates begin'),
    (r'Low Threshold|High Threshold', 'three interquartile ranges below or above the quantiles'),
    (r'Exponential Fit', 'an exponential distribution of the time since 1970'),
    (r'Sum of Check Losses', 'a sum over the rows'),
]
# What may stand in a sentence: a seed, a variance by its letter, the length scales of a kernel (without end for a factor that
# has no influence, which the restarts from some seeds find), the line's date at zero.
SAID = re.compile(r'(?:seed|random_state|Random Seed)[ =:]*\(?\d+|length_scale=(?:\[[^\]]*\]|[\d.e+-]+)|(?:φ|s²|τ²)[^=]*= *[−-]?[\d.]+(?:e[+-]?\d+)?|noise variance is [\d.]+(?:e[+-]?\d+)?|(?<= )= ?(?:<br>)?[−-]?\d{4,}-\d\d-\d\d(?: \d\d:\d\d)?')


def runs(platforms):
    out = {}
    for table in ('dates', 'times', 'factors'):
        for i in platforms:
            for k, v in enumerate('ab'):
                roles = MEASURED[i][k] if i in MEASURED else None
                out[f'{table} {i} {v}'] = {'table': table, 'id': i, 'variant': v, 'roles': roles}
        for name, job in MODELS[table].items():
            out[f'{table} model {name}'] = {'table': table, **job}
        for name, (zones, elements, props, more) in GRAPHS[table].items():
            out[f'{table} graph {name}'] = {'table': table, 'id': 'graphmaker', 'roles': {}, 'zones': zones, 'elements': elements, 'props': props, 'more': more}
        for name, tab in TABLES[table].items():
            out[f'{table} tabulate {name}'] = {'table': table, 'id': 'tabulate', 'roles': {}, 'tab': tab}
    for name, (i, roles) in FACTORS.items():
        out[f'factors more {name}'] = {'table': 'factors', 'id': i, 'roles': roles}
    return out


def wrong(found):
    """Of what the page thinks is no good, what is so indeed."""
    out = []
    for where, what in found:
        why, left = where.split(':')[0], SAID.sub('', what)
        allowed = {'a large number': PLAIN, 'a time in seconds': PLAIN + SECONDS, 'a far date': FAR, 'a long time': FAR}.get(why, [])
        if any(re.search(p, where) for p, _ in allowed):
            continue
        if left != what and not re.search({'a large number': r'\d{7,}|\de\+?(?!0?[0-5]\b)\d', 'a time in seconds': r'\b[2-8]\d{4}\b', 'a far date': r'\b(?!202[2-7])\d{4,}-\d\d-\d\d'}.get(why, ''), left):
            continue
        out.append((where, what))
    return out


async def main():
    args = sys.argv[1:]
    part = next((a for a in args if re.fullmatch(r'\d+of\d+', a)), None)
    windows = 'windows' in args
    words = [a for a in args if a not in (part, 'windows')]
    page = await open_page(f'{BASE}/smui.html', width=1500, height=1400)
    check('the engine starts', await wait_engine(page), 'ready')
    await page.ev(GRAPHS_JS)
    await page.ev(hostile.HELPERS)
    await page.ev(HELPERS)
    timed = ['y', 'x', 'tt', 'w', 'z', 'v', 'xm']
    check('the three tables', await page.ev('__all.make()'), [['dates', 72, timed], ['times', 72, timed], ['factors', 72, ['g', 'h', 'o']]])
    todo = runs([i for i in await page.ev('SM.platforms.all().map((p) => p.id)') if i not in SKIP])
    names = [n for n in todo if not words or all(w in n for w in words)]
    if part:
        k, n = map(int, part.split('of'))
        names = names[k - 1::n]
    t0 = time.time()
    said = tables = graphs = opened = 0
    for name in names:
        t1 = time.time()
        try:
            r = await page.ev(f'__all.run({json.dumps({**todo[name], "windows": windows})})', timeout=200)
        except asyncio.TimeoutError:
            r = 'no answer in 200 s'
        if isinstance(r, dict) and r.get('skipped'):
            continue
        if not isinstance(r, dict):
            check(name, r, None)
            continue
        said, tables, graphs, opened = said + r['said'], tables + r['tables'], graphs + r['plots'], opened + r['windows']
        what = [(where, text if len(text) < 240 else text[:240] + '…') for where, text in wrong(r['bad'])]
        check(f'{name}: {r["tables"]} tables, {r["plots"]} graphs, {r["on"]} more items on ({time.time() - t1:.1f} s)', [r['over'], r['errors'], r['undrawn'], what, r['cut']], ['done', [], [], [], []])
        if r['tables'] < r['first']:
            check('... and with them no fewer tables than before', r['tables'], r['first'])
    print(f'\n{len(names)} runs, {tables} tables, {graphs} graphs, {f"{opened} windows, " if windows else ""}{said} texts read in {time.time() - t0:.0f} s')
    if not words:
        check('the reports had much to say', said > 100 * len(names) and graphs > len(names) and tables > len(names))
    check('no script errors', page.errors, [])
    check('no console errors', [s for s in page.console if not s.startswith('[python]')], [])
    await page.close()
    return check.done()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
