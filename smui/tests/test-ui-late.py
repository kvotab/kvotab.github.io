#!/usr/bin/env python3
"""smui.html in a real browser: what comes late, when something else has been done since it was asked for.

A file, a project, a table that Python makes: seconds or minutes on the way.
Between the question and the answer something is done here, as by a reader who
does not wait; and what a report knows of its rows is used after the table has
been put in another order.

The parts:
    front   a file that takes its time (no Python needed): a number is being
            typed in another table, another tab is chosen, another file asked
            for; it comes in front of a reader who waits, and else behind with
            a note that shows it; a project and a notebook in the same way;
            only its own tables are as a file has them; an address given up; a
            file and a kept visit asked for twice
    tables  what Python makes for the Tables menu and the like: the table that
            comes, the rows it is of when the table is sorted before Python is
            there, dialogs cancelled and OK pressed twice, a validation column,
            missing values filled in in place
    rows    a report whose table is sorted, gets rows and loses rows: values
            saved, a bar pressed, points marked, colours; the numbers by which
            a table knows its rows
    saves   everything that any report has to save, before and after its table
            is sorted: the same value on the same row
    runs    a notebook and a script keep the table they were begun with; a
            table sorted while a report is being worked out
    files   Word and web page of a report that is redone or closed while they
            are being made

    python3 smui/tests/test-ui-late.py [part or platform …]

(a platform's name, knn, takes that one only of `saves`.) Start a server on the
repository root and headless Chrome (the recipe is in ../../rb/tests/README.md)
on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291). Exit status 0 when
every check passes.
"""
import asyncio
import json
import sys
import time

from cdp import BASE, ENGINE, Checks, Hand, open_page, wait_engine

PARTS = ('front', 'tables', 'rows', 'saves', 'runs', 'files')
check = Checks()

WITHIN = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, what, sec = 60) => { const t0 = performance.now(); for (;;) { let v = null; try { v = await f(); } catch (e) { /* not yet */ } if (v) return v; if (performance.now() - t0 > sec * 1000) throw new Error(`waited for ${what}`); await __s(25); } };
window.__t = (name) => SM.app.tables.find((t) => t.name === name);
window.__v = (t, col) => { const c = (typeof t === 'string' ? __t(t) : t).col(col); return c ? [...c.values].map((v) => (typeof v === 'number' && Number.isNaN(v) ? null : v)) : null; };
window.__front = () => SM.app.activeTab.title;
window.__mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
window.__cellAt = (row, col) => { const e = SM.app.grid.rows.querySelector(`.sm-grow[data-row="${row}"] .sm-cell[data-c="${col}"]`); return e ? __mid(e) : null; };
window.__tabAt = (title) => { const t = SM.app.tabs.find((x) => x.title === title); return t ? __mid(t.btn) : null; };
// the note: what it says, and its button
window.__note = () => { const t = document.querySelector('.sm-toast'); if (!t) return null; const b = t.querySelector('button'); return [t.firstChild.textContent, b ? b.textContent : null]; };
window.__noteAt = () => { const b = document.querySelector('.sm-toast button'); return b ? __mid(b) : null; };
window.__quiet = () => document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
window.__sort = (t, name, desc = false) => { SM.app.record(t, `Sort by ${name}`); t.sortBy([{ col: t.col(name).id, desc }]); };
window.__cmd = (menu, label) => { const c = SM.commands.all().find((x) => x.menu === menu && x.label === label); if (!c) throw new Error(`no command ${label}`); return c.action(SM.app); };
window.__dlg = () => [...document.querySelectorAll('.sm-dialog')].pop() || null;
window.__press = (text) => { const b = [...__dlg().querySelectorAll('button')].find((x) => x.textContent.trim() === text); if (!b) throw new Error(`no button ${text}`); b.click(); };
window.__cast = (names, label) => { const d = __dlg();
  names.forEach((n, i) => { const li = [...d.querySelectorAll('.sm-pick-list li')].find((x) => x.textContent === n); if (!li) throw new Error(`no column ${n}`); li.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, metaKey: i > 0 })); });
  const b = [...d.querySelectorAll('.sm-role .sm-btn')].find((x) => x.textContent === label); if (!b) throw new Error(`no role ${label}`); b.click(); };
// a file whose bytes come when it is told to
window.__gates = {};
window.__slow = (name, text) => { const f = new File([text], name); let open; const gate = new Promise((r) => { open = r; }); __gates[name] = open;
  for (const m of ['arrayBuffer', 'text']) { const real = f[m].bind(f); f[m] = async () => { await gate; return real(); }; }
  return f; };
window.__asks = {};
window.__ask = (name, text, more) => { __asks[name] = SM.app.openFiles([__slow(name, text)], more); return 0; };
window.__come = async (name) => { __gates[name](); await __asks[name]; return 0; };
// Python's answers, held back while __hold says so of the function asked for
window.__held = [];
window.__hold = null;
{ const real = SM.engine._onMessage.bind(SM.engine);
  SM.engine._onMessage = (m) => { const p = m.id != null && (m.type === 'result' || m.type === 'error') ? SM.engine.pending.get(m.id) : null; if (p && __hold && __hold(p.fn)) __held.push([p.fn, () => real(m)]); else real(m); }; }
window.__holds = (fn) => { __hold = (f) => f === fn; return 0; };
window.__release = () => { __hold = null; for (const [, go] of __held.splice(0)) go(); return 0; };
0'''

# every report, and what its red triangles have to save
REPORTS = r'''
{ const rnd = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // a table with something for every platform, the same each time; `order` is a column to sort by
  window.__table = (name, n = 84) => {
    const u = rnd(7), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), R = Array.from({ length: n }, (_, i) => i), r3 = (v) => +v.toFixed(3);
    const x1 = R.map(() => r3(5 + 2 * z())), x2 = R.map(() => r3(z() * 3)), x3 = R.map(() => r3(10 * u())), g = R.map((i) => 'abc'[i % 3]), tr = R.map(() => (u() < 0.5 ? 'T' : 'C'));
    const y = R.map((i) => r3(3 + 2 * x1[i] - x2[i] + (tr[i] === 'T' ? 2 : 0) + z())), words = ['good', 'bad', 'late', 'parcel', 'courier', 'broken', 'quick', 'kind', 'price', 'box'];
    const hole = (v, ...at) => v.map((w, i) => (at.includes(i) ? NaN : w)), nominal = { modelingType: 'nominal' };
    const c = {
      id: R.map((i) => i + 1), order: R.map(() => +u().toFixed(6)), x1, x2, x3, y, y2: R.map((i) => r3(1 - x1[i] + 0.5 * x3[i] + z())), ym: hole(y, 33), xm: hole(x3, 5, 17),
      g: [g, nominal], tr: [tr, nominal], yb: [R.map((i) => (x1[i] + z() > 5 ? 'yes' : 'no')), nominal], ord: [x2.map((v) => (v < -1.5 ? 1 : v < 1.5 ? 2 : 3)), { modelingType: 'ordinal' }],
      cnt: R.map((i) => Math.max(0, Math.round(Math.exp(0.25 * x1[i] - 0.5) + z()))), day: [R.map((i) => Date.UTC(2020, 0, 1) + i * 86400000), { format: { kind: 'date' } }],
      s1: R.map((i) => r3(20 + 5 * Math.sin(i / 3) + 0.1 * i + z())), s2: R.map((i) => r3(10 + 4 * Math.sin(i / 3 + 1) + z())), angle: R.map(() => r3((90 + 40 * z() + 720) % 360)),
      text: [R.map(() => Array.from({ length: 5 + Math.floor(u() * 4) }, () => words[Math.floor(u() * words.length)]).join(' ')), nominal], item: [R.map(() => ['bread', 'milk', 'eggs', 'beer', 'nuts'][Math.floor(u() * 5)]), nominal],
      eff: R.map(() => r3(0.4 + 0.3 * z())), se: R.map(() => r3(0.1 + 0.2 * u())), cens: R.map(() => (u() < 0.25 ? 1 : 0)), life: R.map(() => r3(-10 * Math.log(1 - u()) + 0.1)),
      val: [R.map((i) => (i % 4 === 3 ? 1 : 0)), nominal], subj: [R.map((i) => `s${Math.floor(i / 4)}`), nominal],
    };
    const t = new SM.Table({ name, columns: Object.entries(c).map(([nm, v]) => { const [values, more] = Array.isArray(v[0]) ? v : [v, {}]; return { name: nm, dataType: typeof values[0] === 'number' ? 'numeric' : 'character', values, ...more }; }) });
    SM.app.addTable(t);
    return t;
  };
}
window.__reportOf = async (t, pid, roles, options = {}, { effects = null, random = [] } = {}) => {
  const spec = { roles: Object.fromEntries(Object.entries(roles).map(([k, l]) => [k, l.map((n) => t.col(n).id)])), options };
  if (effects) spec.effects = effects.map((e) => ({ cols: [t.col(e).id], names: [e], nest: 0, ...(random.includes(e) ? { random: true } : {}) }));
  const rep = SM.app.openReport(SM.platforms.get(pid), spec, t);
  await __until(() => !rep.body.classList.contains('is-running') && !rep.content.querySelector('.sm-waiting') && rep.content.firstChild, `the report ${pid}`, 150);
  return rep;
};
/* What a report has to save, by the way to it in the red triangles: every item under Save… or Make…, but files, the
   clipboard, and formulas that draw random numbers. */
window.__saves = (rep) => {
  const not = /^(Save (Report|Graph|Script|Python|Project|as|Simulation Formula)|Print|Copy|Make into Data Table|Make Combined|Save Limits to|Save Columns to)/i, out = new Map();
  for (const e of rep.content.querySelectorAll('.sm-ob')) {
    if (!e._outline) continue;
    const walk = (items, path, inside) => { for (const it of items || []) {
      if (!it || !it.label || it.separator || it.head || it.disabled || not.test(it.label)) continue;
      const mine = inside || /^(Save|Make)\b/.test(it.label), at = [...path, it.label];
      if (it.submenu) { if (path.length < 4) walk(typeof it.submenu === 'function' ? it.submenu() : it.submenu, at, mine); } else if (mine && it.action && !out.has(at.join(' > '))) out.set(at.join(' > '), it.action);
    } };
    const within = []; for (let p = e; p; p = p.parentElement.closest('.sm-ob')) if (p._outline) within.unshift(p._outline.titleEl.textContent.trim());
    walk(e._outline.menuItems(), [within.join(' / ')], false);
  }
  return out;
};
/* One of them chosen; a dialog on the way is answered with what it proposes. The columns and the tables that came of it. */
window.__save = async (rep, action) => {
  const t = rep.table, had = new Set(t.columns), tables = new Set(SM.app.tables), t0 = performance.now();
  let failed = null, over = false, still = 0;
  __quiet();
  Promise.resolve().then(action).catch((e) => { failed = e.message || String(e); }).finally(() => { over = true; });
  while (still < 4) {
    await __s(15);
    const d = SM.ui.dialogs.length ? SM.ui.dialogs[SM.ui.dialogs.length - 1].el : null;
    if (d) { const ok = d.querySelector('.sm-dialog-foot .primary'); if (d.dataset.tried || !ok) { failed = 'the dialog stays'; d.querySelector('.sm-dialog-x').click(); } else { d.dataset.tried = '1'; ok.click(); } }
    still = !d && over && SM.engine.pending.size === 0 && !rep.body.classList.contains('is-running') ? still + 1 : 0;
    if (performance.now() - t0 > 90000) { failed = 'no end'; break; }
  }
  const err = document.querySelector('.sm-toast.error');
  return { cols: t.columns.filter((c) => !had.has(c)), made: SM.app.tables.filter((x) => !tables.has(x)), failed: err ? err.textContent.slice(0, 160) : failed };
};
window.__item = (rep, end) => { const all = __saves(rep), k = [...all.keys()].find((x) => x.endsWith(end)); if (!k) throw new Error(`nothing to save called ${end}: ${[...all.keys()].join('; ')}`); return all.get(k); };
// a column by the id of its rows; near-neighbour rows, which are row numbers, as the ids they point at
window.__byId = (t, values, rowNumbers = false) => { const id = t.col('id').values; return new Map([...values].map((v, i) => [id[i], rowNumbers && Number.isFinite(v) ? id[v - 1] : v])); };
window.__alike = (a, b) => { const none = (v) => v == null || Number.isNaN(v); return (none(a) && none(b)) || a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-7 * Math.max(1e-12, Math.abs(a), Math.abs(b))); };
window.__unlike = (a, b) => [...a].filter(([k, v]) => !__alike(v, b.get(k))).length;
/* Everything that one report saves, twice: after it has been made, and after its table has been sorted by `order`. */
window.__trial = async (pid, roles, options, more) => {
  const t = __table(`${pid} ${SM.app.tables.length}`), wrong = [];
  t.setState([10, 40], 'excluded', true);
  const rep = await __reportOf(t, pid, roles, options, more), error = rep.content.querySelector('.sm-ob-error');
  if (error) wrong.push(`the report: ${error.textContent.slice(0, 200)}`);
  const round = async () => { const out = new Map();
    for (const [path, action] of __saves(rep)) {
      const colour = () => __byId(t, t.color);
      t.color.fill(-1);
      const r = await __save(rep, action), of = (m) => new Map(m.columns.map((c) => [c.name, [...c.values]]));
      out.set(path, { cols: r.cols.map((c) => __byId(t, c.values, /^RowNear/.test(c.name))), made: r.made.map((m) => ({ rows: m.nrows, of: of(m) })), colours: colour(), failed: r.failed });
      for (const m of r.made) SM.app.closeTable(m);
    }
    return out; };
  const first = await round();
  __sort(t, 'order');
  const again = await round();
  let columns = 0;
  for (const [path, a] of first) {
    const b = again.get(path), say = (what) => wrong.push(`${path}: ${what}`);
    if (!b) { say('gone after the sort'); continue; }
    if (b.failed && !a.failed) say(b.failed);
    if (a.cols.length !== b.cols.length || a.made.length !== b.made.length) { say(`${a.cols.length} columns and ${a.made.length} tables, then ${b.cols.length} and ${b.made.length}`); continue; }
    a.cols.forEach((c, k) => { columns++; const n = __unlike(c, b.cols[k]); if (n) say(`${n} of ${c.size} rows differ`); });
    if (__unlike(a.colours, b.colours)) say('other rows are coloured');
    // a table made of it: the same rows, in whatever order (its columns but those that the first round added)
    a.made.forEach((m, k) => { const w = b.made[k], names = [...m.of.keys()].filter((nm) => w.of.has(nm) && !/^(Row|\.id)$/.test(nm));
      const lines = (x) => Array.from({ length: x.rows }, (_, i) => names.map((nm) => { const v = x.of.get(nm)[i]; return typeof v === 'number' ? (Number.isNaN(v) ? '' : v.toPrecision(9)) : String(v); }).join('|')).sort();
      const p = lines(m), q = lines(w); columns++;
      if (p.length !== q.length || p.some((x, i) => x !== q[i])) say(`the table made of it is another (${p.length} and ${q.length} rows)`); });
  }
  SM.app.closeReport(rep, { record: false });
  SM.app.closeTable(t);
  return { items: first.size, columns, wrong };
};
0'''

NET = dict(id='m1', method='holdback', portion=0.3333, folds=5, t1=2, l1=1, g1=0, t2=0, l2=0, g2=0, boost=0, rate=0.1, transform=False, robust=False, penalty='squared', tours=1, max_iter=60)
ARIMA = dict(id=1, kind='arima', p=1, d=0, q=1, P=0, D=0, Q=0, s=0, intercept=True, constrain=True, level=0.95)
FITS = [dict(kind='mean'), dict(kind='line'), dict(kind='poly', degree=2), dict(kind='spline', lam=10), dict(kind='lowess', frac=0.667, it=0), dict(kind='orth', mode='equal'),
        dict(kind='robust', method='huber'), dict(kind='quantile', tau=0.5), dict(kind='each'), dict(kind='ellipse', p=0.9)]
FITS = [dict(id=f'f{k + 1}', **f) for k, f in enumerate(FITS)]
X = ['x1', 'xm', 'g']


def model(*effects, **more):
    return dict(effects=list(effects), **more)


SAVES = [      # platform, roles, options, effects, and the fewest items there are to save
    ('distribution', dict(y=['y', 'ym']), {}, {}, 10),
    ('distribution', dict(y=['ym'], by=['tr']), {}, {}, 14),
    ('bivariate', dict(y=['ym'], x=['x1']), dict(fits=FITS), {}, 20),
    ('bivariate', dict(y=['y'], x=['g']), {}, {}, 3),
    ('bivariate', dict(y=['yb'], x=['x1']), {}, {}, 1),
    ('fitmodel', dict(y=['ym']), {}, model('x1', 'x2', 'g'), 8),
    ('fitmodel', dict(y=['ym'], by=['tr']), {}, model('x1', 'x2'), 16),
    ('fitmodel', dict(y=['ym']), {}, model('x1', 'subj', random=['subj']), 8),
    ('fitmodel', dict(y=['g']), dict(personality='nominal'), model('x1', 'x2'), 1),
    ('fitmodel', dict(y=['ord']), dict(personality='ordinal'), model('x1', 'x3'), 1),
    ('fitmodel', dict(y=['cnt']), dict(personality='glm'), model('x1', 'x2'), 7),
    ('fitmodel', dict(y=['y'], subject=['subj']), dict(personality='gee'), model('x1', 'x2'), 4),
    ('fitmodel', dict(y=['y']), dict(personality='mixed'), model('x1', 'subj', random=['subj']), 8),
    ('fitmodel', dict(y=['y'], validation=['val']), dict(personality='penreg'), model('x1', 'x2', 'x3'), 3),
    ('fitmodel', dict(y=['y']), dict(personality='quantreg'), model('x1', 'x2'), 2),
    ('gam', dict(y=['y'], smooth=['x1', 'x2']), {}, {}, 9),
    ('counts', dict(y=['cnt'], x=['x1', 'x2']), {}, {}, 20),
    ('nonlinear', dict(y=['y']), dict(model='a + b * :x1', start='a = 1, b = 1'), {}, 2),
    ('fitcurve', dict(y=['y'], x=['x1']), dict(models=['linear', 'logistic4']), {}, 4),
    ('multivariate', dict(y=['y', 'x1', 'xm']), {}, {}, 3),
    ('pca', dict(y=['y', 'x1', 'xm']), {}, {}, 1),
    ('factor', dict(y=['y', 'x1', 'x2', 'y2']), dict(fits=[dict(id=0, method='ml', prior='smc', k=1, rotation='varimax', gamma=None, kaiser=True)]), {}, 1),
    ('discriminant', dict(y=['x1', 'x2'], x=['g']), {}, {}, 2),
    ('hcluster', dict(y=['x1', 'xm']), {}, {}, 3),
    ('kmeans', dict(y=['x1', 'xm']), dict(k=3), {}, 5),
    ('mixtures', dict(y=['x1', 'xm']), dict(seed='3', k=2), {}, 4),
    ('mca', dict(y=['g', 'tr', 'item']), {}, {}, 1),
    ('mds', dict(y=['x1', 'x2', 'x3']), {}, {}, 1),
    ('embedding', dict(y=['x1', 'x2', 'x3', 'y']), dict(seed='3', perplexity=10, iterations=260), {}, 2),
    ('timeseries', dict(y=['s1'], time=['day']), {'ts:s1|models': [ARIMA]}, {}, 2),
    ('multits', dict(y=['s1', 's2'], time=['day']), {}, {}, 3),
    ('parametric', dict(y=['life'], censor=['cens'], x=['x1']), {}, {}, 2),
    ('phreg', dict(y=['life'], censor=['cens'], x=['x1', 'g']), {}, {}, 2),
    ('meta', dict(effect=['eff'], se=['se'], covariates=['x1']), {}, {}, 3),
    ('treatment', dict(y=['y'], treatment=['tr'], covariates=['x1', 'x2']), {}, {}, 5),
    ('uplift', dict(y=['y'], treatment=['tr'], x=['x1', 'x2', 'g']), {}, {}, 5),
    ('copula', dict(y=['y', 'x1']), {}, {}, 2),
    ('mi', dict(y=['ym', 'xm', 'x1']), {}, {}, 3),
    ('partition', dict(y=['y'], x=X), {}, {}, 5),
    ('forest', dict(y=['y'], x=X), dict(seed='3', trees=20), {}, 4),
    ('boosted', dict(y=['yb'], x=X), dict(seed='3'), {}, 3),
    ('neural', dict(y=['yb'], x=X), dict(seed='3', models=[NET]), {}, 4),
    ('knn', dict(y=['y'], x=X), {}, {}, 3),
    ('naivebayes', dict(y=['yb'], x=X), {}, {}, 2),
    ('svm', dict(y=['yb'], x=X), dict(seed='3'), {}, 2),
    ('gaussproc', dict(y=['y'], x=['x1', 'x2']), dict(seed='3'), {}, 3),
    ('pls', dict(y=['y'], x=['x1', 'x2', 'x3']), dict(seed='3'), {}, 2),
    ('manymodels', dict(y=['y'], x=['x1', 'x2', 'g']), dict(seed='3', portion=0.2), {}, 12),
    ('compare', dict(y=['y'], pred=['x1', 's1']), dict(average=True), {}, 1),
    ('text', dict(text=['text']), {}, {}, 3),
    ('circular', dict(y=['angle']), {}, {}, 3),
    ('functional', dict(y=['x1', 'x3', 's1']), {}, {}, 3),
]


async def until(page, expr, what, sec=60):
    """Wait until a JavaScript expression is true; a check that fails, and no more, when it is not in time."""
    end = time.monotonic() + sec
    while time.monotonic() < end:
        v = await page.ev(f'(() => {{ try {{ return !!({expr}); }} catch (e) {{ return false; }} }})()')
        if v is True:
            return True
        await asyncio.sleep(0.03)
    check(f'in time: {what}', False)
    return False


async def press(hand, at):
    """A press on what an expression has the place of; nothing where it is not there (what follows says so)."""
    at = await hand.page.ev(at)
    if isinstance(at, list):
        await hand.click(at)


async def new_page():
    page = await open_page(BASE + '/smui.html')
    await until(page, 'window.SM && SM.app && SM.app.homeTab && SM.importer && SM.recent && SM.session', 'the page is up', 90)
    r = await page.ev(WITHIN)
    if r != 0:
        check('the test\'s own helpers', r, 0)
    return page


async def with_python(page):
    if await page.ev('SM.engine.state') != 'ready':
        check('Python is ready', await wait_engine(page), 'ready')
    r = await page.ev(REPORTS)
    if r != 0:
        check('the test\'s own helpers for reports', r, 0)


def csv(*columns):
    """The text of a file: columns as (name, values)."""
    return '\n'.join([','.join(c[0] for c in columns), *(','.join(str(v) for v in row) for row in zip(*(c[1] for c in columns)))]) + '\n'


MINE = csv(('x', [1, 3, 5, 7]), ('y', [2, 4, 6, 8]))
SLOW = csv(('a', [10, 30, 50, 70]), ('b', [20, 40, 60, 80]))


# ---- front: a file that takes its time ------------------------------------------------------------------------------
async def of_front(page=None):
    print('\n---- front: what comes late does not take the front, nor the keyboard')
    page = await new_page()
    hand = Hand(page)
    await page.ev(f'SM.app.openFiles([new File([{json.dumps(MINE)}], "mine.csv")])')
    await page.ev(f'__ask("slow.csv", {json.dumps(SLOW)})')
    await press(hand, '__cellAt(1, 1)')
    await hand.type('12')
    await page.ev('__come("slow.csv")')
    await hand.type('345')
    await hand.key('Enter')
    check('a number that is being typed when a file comes goes into its own cell, whole; the file is as it was',
          await page.ev('[__v("mine", "y"), __v("slow", "a"), __v("slow", "b")]'), [[2, 12345, 6, 8], [10, 30, 50, 70], [20, 40, 60, 80]])
    check('... the table that is typed in stays in front, and a note says that the file is there', (await page.ev('__front()'), await page.ev('__note()')), ('mine', ['Opened slow.csv: 4 rows × 2 columns', 'Show It']))
    await press(hand, '__noteAt()')
    check('... whose button brings it to the front, and takes the note away', await page.ev('[__front(), __note()]'), ['slow', None])

    await page.ev(f'__ask("waited.csv", {json.dumps(SLOW)})')
    await page.ev('__come("waited.csv")')
    check('who waits gets the file in front, with no button', await page.ev('[__front(), __note()]'), ['waited', ['Opened waited.csv: 4 rows × 2 columns', None]])
    await page.ev(f'SM.app.showTab(SM.app.homeTab); __ask("home.csv", {json.dumps(SLOW)})')
    await press(hand, '__mid(SM.app.homeEl.querySelector("h2, h1"))')
    await page.ev('__come("home.csv")')
    check('... also one who presses on Home meanwhile, where there is nothing to be disturbed in', await page.ev('__front()'), 'home')

    await page.ev(f'__ask("tab.csv", {json.dumps(SLOW)})')
    await press(hand, '__tabAt("mine")')
    await page.ev('__come("tab.csv")')
    check('another tab brought to the front meanwhile stays there', await page.ev('[__front(), __note()[1]]'), ['mine', 'Show It'])

    await page.ev(f'__ask("first.csv", {json.dumps(SLOW)}); SM.app.openFiles([new File(["v\\n1\\n2\\n"], "second.csv")])')
    await until(page, '__t("second")', 'the second file')
    seen = await page.ev('__front()')
    await page.ev('__come("first.csv")')
    check('of two asked for one after the other the last asked for is in front, also when the first comes after it', (seen, await page.ev('__front()')), ('second', 'second'))
    await page.ev('SM.app.openFiles(["p", "q", "r"].map((n) => new File(["v\\n1\\n2\\n"], n + ".csv")))')
    check('of several opened at once the last is in front', await page.ev('[__front(), ["p", "q", "r"].every((n) => __t(n))]'), ['r', True])

    # whose tables are as a file has them
    r = await page.ev('''(async () => { __ask("late.csv", "a,b\\n1,2\\n", { handles: [{ name: "late.csv", kind: "file" }] });
      const t = SM.app.newTable(); t.name = "Made here"; const v = [...t.columns[0].values]; v[0] = 111; v[1] = 222; t.setValues(t.columns[0].id, v);
      await SM.app.openFiles([new File(["x,y\\n9,8\\n"], "quick.csv")], { handles: [{ name: "quick.csv", kind: "file" }] });
      await __come("late.csv");
      const from = (x) => { const o = SM.io.origin(x); return o && o.handle ? o.handle.name : null; };
      return [SM.app.unsaved().tables.map((x) => x.name), ["Made here", "quick", "late"].map((n) => from(__t(n)))]; })()''')
    check('a file that comes says of its own tables that a file has them, and gives them the way back to it: a table made meanwhile is still to be saved',
          (['Made here' in r[0], [n for n in r[0] if n in ('quick', 'late')], r[1]] if isinstance(r, list) else r), [True, [], [None, 'quick.csv', 'late.csv']])

    # a project, a notebook
    r = await page.ev('''(async () => { const j = JSON.stringify({ format: "smui-project", version: 1, reports: [], layout: null, notebooks: [{ name: "Steps", cells: [{ type: "code", source: "1 + 1" }] }],
        tables: ["North", "South"].map((name, k) => new SM.Table({ name, columns: [{ name: "v", dataType: "numeric", values: [k, k + 1] }] }).toJSON()) });
      SM.app.showTab(SM.app.tabOf(__t("mine"))); __ask("work.json", j); SM.app.showTab(SM.app.tabOf(__t("mine"))); await __come("work.json");
      return [__front(), !!__t("North") && !!__t("South"), SM.app.tabs.some((x) => x.notebook && x.title === "Steps"), __note()]; })()''')
    check('a project that comes late is there, tables and notebook, behind what is in front', r, ['mine', True, True, ['Opened the project: 2 tables, 0 reports, 1 notebook', 'Show It']])
    await press(hand, '__noteAt()')
    check('... and Show It shows it', await page.ev('__front()'), 'North')
    r = await page.ev('''(async () => { const nb = JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: "code", id: "a", metadata: {}, execution_count: null, outputs: [], source: ["2 + 2"] }] });
      __ask("later.ipynb", nb); SM.app.showTab(SM.app.tabOf(__t("mine"))); await __come("later.ipynb");
      const was = [__front(), SM.app.tabs.some((x) => x.notebook && x.title === "later"), __note() && __note()[1]]; const b = document.querySelector(".sm-toast button"); if (b) b.click(); await __s(30); return [...was, __front()]; })()''')
    check('a notebook in the same way', r, ['mine', True, 'Show It', 'later'])

    # an address given up while its file is read
    r = await page.ev('''(async () => { const real = window.fetch, buf = Blob.prototype.arrayBuffer, txt = Blob.prototype.text; let open; const gate = new Promise((g) => { open = g; });
      window.fetch = async (u, o) => (/example\\.invalid/.test(String(u && u.url ? u.url : u)) ? new Response("v\\n1\\n2\\n", { headers: { "Content-Type": "text/csv" } }) : real(u, o));
      let reading = false;
      Blob.prototype.arrayBuffer = async function () { reading = true; await gate; return buf.call(this); }; Blob.prototype.text = async function () { reading = true; await gate; return txt.call(this); };
      try { const n = SM.app.tables.length; SM.web.open(SM.app, "https://example.invalid/given-up.csv", { go: true });
        await __until(() => reading, "the file is being read", 20); __press("Cancel"); open(); await __s(400); return [SM.app.tables.length - n, !!__dlg()]; }
      finally { window.fetch = real; Blob.prototype.arrayBuffer = buf; Blob.prototype.text = txt; } })()''')
    check('an address given up with Cancel, its file already fetched and being read: nothing is opened', r, [0, False])

    # pressed twice, from impatience
    if ENGINE == 'chrome':      # (Safari gives no page a file's handle)
        r = await page.ev('''(async () => { await SM.recent.clear(); const dir = await navigator.storage.getDirectory(), h = await dir.getFileHandle("twice.csv", { create: true }), w = await h.createWritable(); await w.write("v\\n1\\n"); await w.close();
      await SM.recent.add({ kind: "file", name: "twice.csv", handle: h }); SM.app.showTab(SM.app.homeTab);
      const P = FileSystemFileHandle.prototype, real = P.getFile; P.getFile = async function () { await __s(150); return real.call(this); };
      try { const n = SM.app.tables.length, b = () => [...SM.app.homeEl.querySelectorAll(".sm-recent .sm-keptlist button")].find((x) => x.textContent === "Open"); b().click(); await __s(20); b().click(); await __until(() => __t("twice"), "the file"); await __s(400);
        return SM.app.tables.length - n; } finally { P.getFile = real; await SM.recent.clear(); await dir.removeEntry("twice.csv"); } })()''')
        check('Open pressed twice in Open Recent: the file is opened once', r, 1)
    await page.ev('(async () => { await SM.session.setKeeping(true); await SM.session.flush(); })()')
    kept = await page.ev('SM.app.tables.length')
    page.accept_dialogs = True
    await page.reload()
    await until(page, 'window.SM && SM.app && SM.app.homeTab && SM.session && SM.session.earlier().length', 'the visit is offered again', 90)
    await page.ev(WITHIN)
    r = await page.ev('(async () => { const id = SM.session.earlier()[0].id; await Promise.all([SM.session.reopen(id), SM.session.reopen(id)]); return SM.app.tables.length; })()')
    check('the work of the visit before asked for twice: it is there once', r, kept)
    await page.ev('(async () => { for (const v of SM.session.earlier()) await SM.session.forget(v.id); await SM.session.setKeeping(false); })()')
    check('no script errors, nothing on the console (front)', (page.errors, page.console), ([], []))
    await page.close()


# ---- tables: what Python makes ---------------------------------------------------------------------------------------
async def of_tables(page):
    print('\n---- tables: what Python makes for the menus')
    hand = Hand(page)
    await page.ev('''(() => { SM.app.addTable(new SM.Table({ name: "sums", columns: [{ name: "id", values: [1, 2, 3, 4, 5, 6, 7, 8] }, { name: "g", dataType: "character", values: ["a", "a", "a", "a", "b", "b", "b", "b"] }, { name: "v", values: [1, 2, 4, 8, 16, 32, 64, 128] }] })); return 0; })()''')
    await page.ev('__cmd("Tables", "Summary…"); __cast(["g"], "Group"); __cast(["v"], "Statistics Columns"); __holds("tables.summary"); __press("OK")')
    await until(page, '__held.length', 'the summary has been worked out')
    await press(hand, '__cellAt(1, 2)')
    await hand.type('9')
    await page.ev('__release()')
    await until(page, 'SM.app.tables.some((t) => /^sums By/.test(t.name))', 'the summary is there')
    await hand.type('9')
    await hand.key('Enter')
    check('a summary that comes while a number is typed: the number is whole, the table stays in front, and the note shows the way to the new one',
          await page.ev('[__v("sums", "v")[1], __front(), __note()]'), [99, 'sums', ['sums By (g): 2 rows; select a row to select its rows in sums', 'Show It']])

    # of the included rows, asked for while Python is still on its way
    r = await page.ev('''(async () => { const t = new SM.Table({ name: "left out", columns: [{ name: "id", values: [1, 2, 3, 4, 5, 6, 7, 8] }, { name: "g", dataType: "character", values: ["a", "a", "a", "a", "b", "b", "b", "b"] }, { name: "v", values: [1, 2, 4, 8, 16, 32, 64, 128] }] });
      SM.app.addTable(t); t.setState([0, 1], "excluded", true);
      const real = SM.engine.ready; let open; const gate = new Promise((g) => { open = g; }); SM.engine.ready = async function () { await gate; return real.call(this); };
      __cmd("Tables", "Summary…"); __cast(["g"], "Group"); __cast(["v"], "Statistics Columns");
      const d = __dlg(), tick = (re, on) => { const l = [...d.querySelectorAll("label")].find((x) => re.test(x.textContent.trim())); if (!l) throw new Error(`no box ${re}`); const i = l.querySelector("input"); if (i.checked !== on) i.click(); };
      tick(/^Sum$/, true); tick(/^Leave out excluded rows$/, true); __press("OK"); await __s(50);
      __sort(t, "id", true); delete SM.engine.ready; open();
      const s = await __until(() => SM.app.tables.find((x) => /^left out By/.test(x.name)), "the summary"); return [__v(s, "g"), __v(s, "Sum(v)")]; })()''')
    check('a summary of the included rows asked for before Python is there, and the table sorted meanwhile: of the rows that were included', r, [['a', 'b'], [12, 240]])

    # a dialog that waits for Python
    r = await page.ev('''(async () => { const mk = (name, col, values) => SM.app.addTable(new SM.Table({ name, columns: [{ name: "k", values: [1, 2, 3] }, { name: col, values }] }));
      mk("right", "r", [7, 8, 9]); mk("left", "l", [4, 5, 6]);
      const ask = async () => { __cmd("Tables", "Join…"); const s = __dlg().querySelector("select"); s.value = __t("right").id; s.dispatchEvent(new Event("change")); __holds("tables.join"); __press("OK"); await __until(() => __held.length, "the join is worked out"); };
      const n = SM.app.tables.length;
      await ask(); __press("Cancel"); __release(); await __s(250); const given = SM.app.tables.length - n;
      await ask(); __press("OK"); __press("OK"); await __s(200); const busy = [...__dlg().querySelectorAll("button")].find((b) => b.textContent === "OK").getAttribute("aria-busy"); const asked = SM.engine.pending.size; __release();
      await __until(() => SM.app.tables.length > n, "the joined table"); await __s(250); return [given, busy, asked, SM.app.tables.length - n, !!__dlg(), __front()]; })()''')
    check('Join given up with Cancel while Python works makes nothing; OK pressed three times makes one table, and says meanwhile that it is at work', r, [0, 'true', 1, 1, False, 'Join of left with right'])
    r = await page.ev('''(async () => { const u = new SM.Table({ name: "news", columns: [{ name: "k", values: [1, 2, 3] }, { name: "l", values: [40, 50, 60] }] }); SM.app.addTable(u, { show: false }); SM.app.showTab(SM.app.tabOf(__t("left")));
      __cmd("Tables", "Update…"); const s = __dlg().querySelector("select"); s.value = u.id; s.dispatchEvent(new Event("change")); __holds("tables.update"); __press("OK"); await __until(() => __held.length, "the update is worked out"); __press("Cancel"); __release(); await __s(250); return __v("left", "l"); })()''')
    check('Update given up in the same way leaves the table as it is', r, [4, 5, 6])
    r = await page.ev('''(async () => { const n = SM.app.tables.length, c = SM.commands.all().find((x) => /^Full Factorial/.test(x.label)); c.action(SM.app);
      await __until(() => __dlg(), "the design"); __holds("doe.full_factorial"); __press("Make Table"); await __until(() => __held.length, "the design is worked out"); __press("Cancel"); __release(); await __s(250); const given = SM.app.tables.length - n;
      c.action(SM.app); await __until(() => __dlg(), "the design"); __press("Make Table"); __press("Make Table"); await __until(() => SM.app.tables.length > n, "the design's table"); await __s(300); return [given, SM.app.tables.length - n]; })()''')
    check('a design given up, and one asked for twice', r, [0, 1])

    # a column made for the rows as they were
    r = await page.ev('''(async () => { const t = __table("sets"), c = SM.commands.all().find((x) => x.label === "Make Validation Column…"), made = [];
      for (const sort of [false, true]) { c.action(SM.app); await __until(() => __dlg(), "the launch"); const seed = [...__dlg().querySelectorAll("label")].find((x) => /^Random seed/i.test(x.textContent.trim())), i = seed.querySelector("input") || document.getElementById(seed.htmlFor); i.value = "5"; i.dispatchEvent(new Event("change", { bubbles: true }));
        const n = t.columns.length; __holds("manymodels.validation_column"); __press("OK"); await __until(() => __held.length, "the sets"); if (sort) __sort(t, "order"); __release(); await __until(() => t.columns.length > n, "the column"); made.push(__byId(t, t.columns[n].values)); }
      return [__unlike(made[0], made[1]), new Set(made[0].values()).size > 1]; })()''')
    check('Make Validation Column, the table sorted before the sets have come: each row is in the set that was drawn for it', r, [0, True])
    r = await page.ev('''(async () => { const t = new SM.Table({ name: "gaps", columns: [{ name: "id", values: [1, 2, 3, 4, 5, 6, 7, 8] }, { name: "y", values: [10, 20, NaN, 40, 50, 60, 70, 80] }] }); SM.app.addTable(t);
      const rep = await __reportOf(t, "missing", { y: ["y"] }), menu = async (text) => (await __until(() => [...document.querySelectorAll(".sm-menu button")].find((e) => e.getClientRects().length && e.textContent.trim() === text), `the menu's ${text}`, 10)).click();
      __hold = () => true; [...rep.el.querySelectorAll(".smt-mvbar button")].find((e) => /^Impute/.test(e.textContent)).click(); await menu("Mean");
      const s = await __until(() => [...__dlg().querySelectorAll("select")].find((e) => [...e.options].some((o) => o.value === "inplace")), "the form", 10); s.value = "inplace"; s.dispatchEvent(new Event("change", { bubbles: true }));
      __dlg().querySelector(".sm-dialog-foot .primary").click(); await __until(() => __held.length, "the means"); __sort(t, "id", true); __release();
      await __until(() => __v(t, "y").every((v) => v !== null), "the hole is filled", 20); return [__v(t, "id"), __v(t, "y").map((v) => Math.round(v * 100) / 100)]; })()''')
    check('a missing value filled in in place, the table sorted before it has come: it is the missing one that is filled', r, [[8, 7, 6, 5, 4, 3, 2, 1], [80, 70, 60, 50, 40, 47.14, 20, 10]])
    await page.ev('for (const r of SM.app.reports.slice()) SM.app.closeReport(r, { record: false }); for (const t of SM.app.tables.slice()) SM.app.closeTable(t); 0')


# ---- rows: a report whose table is sorted, gets rows and loses rows -----------------------------------------------------
async def of_rows(page):
    print('\n---- rows: a report knows its rows wherever they go')
    hand = Hand(page)
    # a table's own numbers for its rows
    r = await page.ev('''(() => { const t = new SM.Table({ name: "n", columns: [{ name: "v", values: [30, 10, 20, 40] }] }), was = t.rowIds, at = () => { const to = t.placesSince(was); return to && [...to]; }, out = [at()], undo = t.snapshot();
      t.sortBy([{ col: t.columns[0].id, desc: false }]); out.push(at()); t.deleteRows([0]); out.push(at()); t.addRows(2); out.push(at()); t.addRows(1, 0); out.push(at()); t.restore(undo); out.push(at());
      const one = t.rowIds; t.addRows(1); out.push(t.placesSince(one)); out.push([...t.placed(was, [3, 0])]); return out; })()''')
    check('where the rows of a moment ago are: all in place, sorted, one deleted, two added, one added first, Undo; added after them, they are where they were',
          r, [None, [2, 0, 1, 3], [1, -1, 0, 2], [1, -1, 0, 2, 3, 4], [2, -1, 1, 3, 4, 5, 0], None, None, [3, 0]])

    r = await page.ev('''(async () => { const t = window.__work = __table("fitted"), rep = window.__rep = await __reportOf(t, "fitmodel", { y: ["ym"] }, {}, { effects: ["x1", "x2"] });
      const save = async (what) => { const s = await __save(rep, __item(rep, what)); return s.failed || !s.cols.length ? s.failed || "no column" : __byId(t, s.cols[0].values); }, WHAT = ["> Hats", "> Predicted Values"], out = {}, first = {};
      const like = (a, b, ids) => (typeof b === "string" ? b : [...ids].filter((k) => !__alike(a.get(k), b.get(k))).length);
      for (const w of WHAT) first[w] = await save(w);
      const all = [...t.col("id").values];
      __sort(t, "order"); out.sorted = []; for (const w of WHAT) out.sorted.push(like(first[w], await save(w), all));
      t.addRows(2); const id = [...t.col("id").values]; id[84] = 85; id[85] = 86; t.setValues(t.col("id").id, id);
      const h = await save("> Hats"); out.added = [like(first["> Hats"], h, all), [h.get(85), h.get(86)].map((v) => v == null || Number.isNaN(v))];
      const gone = [t.col("id").values[3], t.col("id").values[50]]; SM.app.record(t, "Delete Rows"); t.deleteRows([3, 50]); const left = all.filter((k) => !gone.includes(k));
      out.deleted = like(first["> Hats"], await save("> Hats"), left); out.asked = await save("> Predicted Values");
      SM.app.undo(); await __s(50); out.back = []; for (const w of WHAT) out.back.push(like(first[w], await save(w), all)); return out; })()''')
    r = r if isinstance(r, dict) else {'sorted': r}
    check('what a report saves after its table has been sorted, both what it has and what it asks Python for: the same value on the same row', r.get('sorted'), [0, 0])
    check('... after rows have been added too: the new rows are left empty', r.get('added'), [0, [True, True]])
    check('... after two have been deleted: the rows that are left have theirs', r.get('deleted'), 0)
    check('... and what has to be worked out of all its rows is not worked out of others: it says why', isinstance(r.get('asked'), str) and 'deleted' in r['asked'] and 'Redo' in r['asked'], True)
    if isinstance(r.get('asked'), str):
        print('      (', r['asked'], ')')
    check('... until Undo has brought them back', r.get('back'), [0, 0])

    # a bar pressed, points marked
    r = await page.ev('''(async () => { const t = window.__work = __table("bars"), rep = window.__rep = await __reportOf(t, "distribution", { y: ["y"] }); __sort(t, "order");
      const p = await __until(() => rep.plots.find((q) => q.drawn && q.box.querySelector(".barlayer .point path")), "the histogram", 40); p.box.scrollIntoView({ block: "center" }); await __s(150);
      const bars = [...p.box.querySelectorAll(".barlayer .trace")][0].querySelectorAll(".point path"), b = [...bars].sort((a, c) => c.getBoundingClientRect().width * c.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0]; return __mid(b); })()''', timeout=120)
    if isinstance(r, list):
        await hand.click(r)
        await until(page, '__work.selectedRows().length', 'rows are selected', 10)
        r = await page.ev('''(() => { const y = __work.col("y").values, sel = __work.selectedRows(), v = sel.map((k) => y[k]), lo = Math.min(...v), hi = Math.max(...v), other = [...y].filter((x, k) => !sel.includes(k)); return [sel.length > 5, other.filter((x) => x > lo && x < hi).length, hi - lo < 6]; })()''')
    check('a bar of a histogram pressed after the sort selects the rows whose values are in the bar', r, [True, 0, True])
    r = await page.ev('''(async () => { const t = __table("points"), rep = await __reportOf(t, "bivariate", { y: ["y"], x: ["x1"] }); __sort(t, "order");
      const p = await __until(() => rep.plots.find((q) => q.drawn && q.box.data && q.box.data[0].x.length === 84), "the scatterplot", 40), x = t.col("x1").values, rows = [7, 20, 61];
      t.select(rows); t.setColor([12], 3); await __s(200); const d = p.box.data[0], sel = [...(d.selectedpoints || [])], at = [...d.x].map((v, i) => [v, i]), colour = d.marker.color;
      const odd = Array.isArray(colour) ? [...colour].map((c, i) => [c, i]).filter(([c]) => [...colour].filter((q) => q === c).length === 1).map(([, i]) => d.x[i]) : null;
      return [JSON.stringify(sel.map((i) => d.x[i]).sort()) === JSON.stringify(rows.map((k) => x[k]).sort()), JSON.stringify(odd) === JSON.stringify([x[12]]), at.length]; })()''', timeout=120)
    check('rows selected and coloured in the table after the sort: their points are, and no others', r, [True, True, 84])
    r = await page.ev('''(async () => { const t = __table("left out of it"); t.setState([10, 40], "excluded", true); const rep = await __reportOf(t, "fitmodel", { y: ["y"] }, {}, { effects: ["x1"] }), calls = [], real = SM.engine.call;
      const ids = t.rowsWith("excluded").map((k) => t.col("id").values[k]); SM.engine.call = function (fn, p, ...more) { calls.push([fn, p]); return real.call(this, fn, p, ...more); };
      try { const a = await __save(rep, __item(rep, "> Predicted Values")), va = __byId(t, a.cols[0].values); __sort(t, "order"); const b = await __save(rep, __item(rep, "> Predicted Values")), vb = __byId(t, b.cols[0].values); return [ids, __unlike(va, vb)]; } finally { delete SM.engine.call; } })()''')
    check('a row that was left out of the fit is left out of it also when the values are asked for after the sort', r, [[11, 41], 0])
    r = await page.ev('''(async () => { const t = __table("drawn"), rep = SM.app.openReport(SM.platforms.get("graphmaker"), { roles: {}, options: {} }, t), of = (n) => [{ id: t.col(n).id, name: n }];
      const gm = await __until(() => SM.platforms.get("graphmaker").builder(rep), "the builder", 40), x = t.col("x1");
      const points = () => { const p = rep.plots.filter((q) => q.drawn && q.box.isConnected && q.box.data).pop(); return p && p.box.data.find((q) => q.x && q.x.length === 84 && q.mode === "markers"); };
      const marked = async (row) => { t.select([row]); await __until(() => (points().selectedpoints || []).length === 1, "a point is marked", 20); const d = points(); return d.x[d.selectedpoints[0]] === x.values[row]; };
      await gm.update((S) => { S.zones.x = of("x1"); S.zones.y = of("y"); }); await __until(points, "the graph", 40);
      __sort(t, "order"); await __s(100); const kept = await marked(5); t.select([]); await __s(50);
      await gm.update((S) => { S.zones.y = of("y2"); }); await __until(() => points() && Math.abs(Math.max(...points().y) - Math.max(...t.col("y2").values)) < 1e-9, "the other graph", 40); return [kept, await marked(6)]; })()''', timeout=150)
    check('Graph Maker: a row selected after the sort is its own point, in the graph that was there and in one drawn since', r, [True, True])
    await page.ev('for (const r of SM.app.reports.slice()) SM.app.closeReport(r, { record: false }); for (const t of SM.app.tables.slice()) SM.app.closeTable(t); 0')


# ---- saves: everything there is to save -------------------------------------------------------------------------------
async def of_saves(page, only=()):
    print('\n---- saves: everything that a report has to save, before and after its table is sorted')
    items = columns = 0
    for pid, roles, options, more, least in SAVES:
        if only and pid not in only:
            continue
        what = ' '.join(filter(None, [pid, ', '.join(roles.get('y') or roles.get('text') or roles.get('effect')), options.get('personality', ''), 'by ' + roles['by'][0] if 'by' in roles else '']))
        r = await page.ev(f'__trial({json.dumps(pid)}, {json.dumps(roles)}, {json.dumps(options)}, {json.dumps(more)})', timeout=300)
        if not isinstance(r, dict):
            check(f'{what}: everything saved twice', r, 'the same')
            continue
        items += r['items']
        columns += r['columns']
        check(f'{what}: {r["items"]} things to save, {r["columns"]} columns and tables', (r['wrong'][:6], r['items'] >= least), ([], True))
    print(f'      ({items} things saved twice, {columns} columns and tables compared)')


# ---- runs: a notebook, a script, a report being worked out ---------------------------------------------------------------
async def of_runs(page):
    print('\n---- runs: what was begun with one table goes on with it')
    r = await page.ev('''(async () => { for (const [name, n] of [["small", 3], ["big", 50]]) SM.app.addTable(new SM.Table({ name, columns: [{ name: "a", values: Array.from({ length: n }, (_, i) => i) }] }));
      SM.app.showTab(SM.app.tabOf(__t("small")));
      const nb = SM.notebook.open(SM.app, { name: "Trial", cells: [{ type: "code", source: "import smui\\nn1 = len(smui.table())\\nn1" }, { type: "code", source: "len(smui.table())" }, { type: "code", source: "len(smui.table()), n1" }] });
      const said = () => nb.cells.map((c) => c.outputs.map((o) => (o.data && o.data["text/plain"]) || o.text || o.evalue).join());
      __hold = () => true; const ran = nb.runAll(); await __until(() => __held.length, "the first cell"); SM.app.showTab(SM.app.tabOf(__t("big"))); __release(); await ran; const all = said();
      SM.app.showTab(SM.app.tabOf(__t("big"))); await nb.runAll(); return [all, said()]; })()''')
    check('Run All in a notebook, another table looked at while its first cell runs: every cell has the table it was begun with, and the next run the one of then', r, [['3', '3', '(3, 3)'], ['50', '50', '(50, 50)']])
    r = await page.ev('''(async () => { SM.app.showTab(SM.app.tabOf(__t("small"))); const c = SM.jsl.open(SM.app, { name: "Script" }); c.jsl.value = "dt = Current Data Table();\\ns = dt << Subset( Rows( [1, 2] ), Columns( :a ) );\\ns << Distribution( Y( :a ) );\\n"; SM.app.showTab(SM.app.tabOf(__t("small")));
      __holds("jsl.convert"); const p = c.convert(); await __until(() => __held.length, "the script"); SM.app.showTab(SM.app.tabOf(__t("big"))); __release(); await p; return c.opened.map((o) => o.table.name); })()''')
    check('a JSL script converted that makes a table of its own, another table looked at meanwhile: its analysis is worked out on the table that was in front', r, ['small'])
    r = await page.ev('''(async () => { const t = __table("on the way"), spec = { roles: { y: [t.col("y").id] }, options: {}, effects: [{ cols: [t.col("x1").id], names: ["x1"], nest: 0 }] };
      const one = await __reportOf(t, "fitmodel", { y: ["y"] }, {}, { effects: ["x1"] }), a = __byId(t, (await __save(one, __item(one, "> Hats"))).cols[0].values);
      __hold = (f) => f === "fitmodel.ls"; const rep = SM.app.openReport(SM.platforms.get("fitmodel"), spec, t); await __until(() => __held.length, "the fit is worked out"); __sort(t, "order"); __release();
      await __until(() => !rep.body.classList.contains("is-running") && rep.content.querySelector(".sm-ob") && !rep.content.querySelector(".sm-waiting") && SM.engine.pending.size === 0, "the report", 60); await __s(200);
      const s = await __save(rep, __item(rep, "> Hats")); return [__unlike(a, __byId(t, s.cols[0].values)), rep.staleEl.hidden, rep.content.querySelectorAll(".sm-ob-error").length]; })()''', timeout=150)
    check('a table sorted while a report is being worked out: the report is of the table as it is, and what it saves is on the right rows', r, [0, True, 0])
    await page.ev('for (const x of SM.app.tabs.filter((t) => t.notebook)) x.notebook.dirty = false; for (const r of SM.app.reports.slice()) SM.app.closeReport(r, { record: false }); for (const t of SM.app.tables.slice()) SM.app.closeTable(t); 0')


# ---- files: a report that goes on while it is put in a file ----------------------------------------------------------------
async def of_files(page):
    print('\n---- files: Word and web page of a report that is redone or closed meanwhile')
    await page.ev(r'''
{ const real = Plotly.toImage; Plotly.toImage = async (...a) => { await __s(40); return real.apply(Plotly, a); }; }      // (a picture takes its time)
window.__graphs = async () => {
  if (!__t("Ten")) SM.app.addTable(new SM.Table({ name: "Ten", columns: Array.from({ length: 10 }, (_, k) => ({ name: `v${k + 1}`, values: Array.from({ length: 60 }, (__, i) => Math.sin(i * (k + 1)) * 10 + k) })) }));
  const t = __t("Ten"), rep = await __reportOf(t, "distribution", { y: t.columns.map((c) => c.name) }, { rowOf: 1, perRow: 1, arrange: 1 });
  await __until(() => rep.content.querySelectorAll(".sm-plot").length === 10, "ten graphs"); return rep; };
window.__inDocx = async (blob) => { const z = await JSZip.loadAsync(blob), x = await z.file("word/document.xml").async("string"); return [Object.keys(z.files).filter((n) => /media\/image/.test(n)).length, (x.match(/graph not drawn/g) || []).length]; };
window.__inHtml = (h) => [(h.match(/<img /g) || []).length, (h.match(/graph not drawn/g) || []).length];
0''')
    for what, make in (('a Word document', 'rep.exportDocx().then(__inDocx)'), ('a web page', 'rep.documentHtml().then(__inHtml)')):
        for deed, do in (('left alone', ''), ('changed and run again', 'await __s(60); rep.spec.options.alpha = 0.1; rep.run();'), ('closed', 'await __s(60); SM.app.closeReport(rep, { record: false });')):
            r = await page.ev(f'''(async () => {{ const rep = await __graphs(); let out = null; const p = {make}.then((x) => {{ out = x; }}, (e) => {{ out = 'failed: ' + e.message; }}); {do} await p;
              if (SM.app.reports.includes(rep)) {{ await __until(() => !rep.body.classList.contains('is-running'), 'the report again'); const n = rep.content.querySelectorAll('.sm-plot').length; SM.app.closeReport(rep, {{ record: false }}); return [...out, n]; }} return [...out, 10]; }})()''', timeout=180)
            check(f'{what} of a report with ten graphs that is {deed} while it is being made: every graph is in it', r, [10, 0, 10])


async def main():
    asked = sys.argv[1:]
    known = {pid for pid, *_ in SAVES}
    unknown = [a for a in asked if a not in PARTS and a not in known]
    if unknown:
        sys.exit(f'no part or platform called {unknown[0]}: the parts are {", ".join(PARTS)}')
    only = [a for a in asked if a in known]
    parts = [a for a in asked if a in PARTS] or ([] if only else list(PARTS))
    if only and 'saves' not in parts:
        parts.append('saves')
    if 'front' in parts:
        await of_front()
    if any(p != 'front' for p in parts):
        page = await new_page()
        await page.ev('SM.session.setKeeping(false)')
        await with_python(page)
        for part, run in (('tables', of_tables), ('rows', of_rows), ('runs', of_runs), ('files', of_files)):
            if part in parts:
                await run(page)
        if 'saves' in parts:
            await of_saves(page, only)
        check('no script errors, nothing on the console', (page.errors, [c for c in page.console if not c.startswith('[python]')]), ([], []))
        await page.close()


asyncio.run(main())
sys.exit(check.done())
