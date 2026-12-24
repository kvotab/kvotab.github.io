#!/usr/bin/env python3
"""smui.html in a real browser: Analyze > Predictive Modeling > Fit Many
Models, and Make Validation Column.

The platform and the command sit in Analyze > Predictive Modeling (the
command in Cols > Modeling Utilities too), and scikit-learn loads on the
first call only; the launch dialog's own part lists JMP's methods (Fit
Stepwise off), strikes out Naive Bayes and Discriminant for a continuous Y,
names the linear method by the Y's type, and turns K-fold off with a
Validation column; the Summary Across the Models and the set tables hold
the engine's numbers, and Fit Least Squares' training RSquare is the one
computed here by least squares; the best of each column is marked, a click
selects a method, Select Dominant selects the dominant ones and Run
Selected opens the methods' own platforms (disabled while none is here);
every red triangle opens; ROC and lift curves, Decision Threshold (the
engine's counts, a new threshold), Actual by Predicted (linked both ways),
the Prediction Profiler and Save Columns of one method work; K-fold gives
the Crossvalidation tables; Make Validation Column makes a stratified
column exact to the proportions, which Fit Many Models then takes (a Test
outline); By (each group's Decision Threshold its own), Redo, a project
round trip, the dark theme, phone width, the
(i) topics and Help (the launch dialog's (i) gives every role, option and
method box its help, as Make Validation Column's, the Decision Threshold's
and the forms' (i) do theirs), and no script errors.

Start a server on the repository root and headless Chrome (README.md) on
SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-manymodels.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import importlib.util
import json
import math
import os
import sys

import numpy as np

from cdp import BASE, Checks, open_page, open_report_js, table_under_js, wait_engine
from test_charts import GRAPHS_JS, close, find_line, maxdiff

# the predictive platforms' chart helpers (test-ui-partition.py has them: PM_JS, chart_blocks, check_*)
_spec = importlib.util.spec_from_file_location('ui_partition_charts', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test-ui-partition.py'))
UP = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(UP)
# the shared Decision Threshold's graphs (test-ui-learners.py has decision_compare)
_spec2 = importlib.util.spec_from_file_location('ui_learners_charts', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test-ui-learners.py'))
UL = importlib.util.module_from_spec(_spec2)
_spec2.loader.exec_module(UL)

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
X = ['x1', 'x2', 'x3', 'g', 'x5', 'x6', 'x7', 'x8', 'x9']


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.8)
        await page.shot(os.path.join(SHOTS, name))


def num(s):
    return float(str(s).replace('−', '-').replace('*', '').replace('<', ''))


# A simulated table: y continuous, cls two levels, three ordinal, nine factors (g nominal).
MAKE = '''
((n) => {
  const r = SM.util.rng('model screening test');
  const c = { y: [], cls: [], three: [], x1: [], x2: [], x3: [], g: [], x5: [], x6: [], x7: [], x8: [], x9: [], day: [] };
  for (let i = 0; i < n; i++) {
    const x1 = r.normal(), x2 = r.u() * 4 - 2, x3 = r.normal(), g = ['a', 'b', 'c'][Math.floor(r.u() * 3)];
    const eta = x1 - 0.8 * x2 + 0.6 * x1 * x3 + (g === 'b' ? 0.7 : 0);
    c.y.push(eta + r.normal());
    c.cls.push(eta + Math.log(1 / r.u() - 1) > 0 ? 'yes' : 'no');
    const e3 = eta + Math.log(1 / r.u() - 1);
    c.three.push(e3 < -1 ? 'lo' : e3 < 1 ? 'mid' : 'hi');
    c.x1.push(x1); c.x2.push(x2); c.x3.push(x3); c.g.push(g);
    for (const k of ['x5', 'x6', 'x7', 'x8', 'x9']) c[k].push(r.normal());
    c.day.push(1 + Math.floor(i / 4));
  }
  const cols = Object.entries(c).map(([name, values]) => ({ name, values, dataType: typeof values[0] === 'string' ? 'character' : 'numeric',
    modelingType: name === 'three' ? 'ordinal' : undefined, valueOrder: name === 'three' ? ['lo', 'mid', 'hi'] : undefined }));
  SM.app.addTable(new SM.Table({ name: 'Screen', source: 'simulated', columns: cols }));
  return SM.app.current.nrows;
})
'''

# Pick an item from an outline's red triangle (copied from the copula test).
PICK = '''
(async (title, path, wait, which) => {
  const rep = SM.app.reports[SM.app.reports.length - 1];
  const heads = [...rep.body.querySelectorAll('.sm-ob-head')].filter(h => h.querySelector('h2, h3, h4').textContent.trim() === title || (title === '*top*' && h.querySelector('h2')));
  const head = heads[which || 0];
  if (!head) throw new Error('no outline ' + title);
  head.querySelector('.sm-ob-menu').click();
  await new Promise(r => setTimeout(r, 60));
  let done = null;
  for (let i = 0; i < path.length; i++) {
    const menus = [...document.querySelectorAll('.sm-menu')];
    const m = menus[menus.length - 1];
    const b = [...m.querySelectorAll('button')].find(x => x.querySelector('.sm-label').textContent === path[i]);
    if (!b) throw new Error('no item ' + path[i] + ' in ' + [...m.querySelectorAll('.sm-label')].map(x => x.textContent).join(' | '));
    if (i === path.length - 1 && wait) done = new Promise(res => rep.on('done', res));
    b.click();
    await new Promise(r => setTimeout(r, 80));
  }
  if (done) await done;
  return [...rep.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3, .sm-ob-head h4')].map(h => h.textContent);
})
'''


def pick_js(title, path, wait=True, which=0):
    return f'({PICK})({json.dumps(title)}, {json.dumps(path)}, {json.dumps(wait)}, {which})'


TRIANGLES = '''
(async () => {
  const rep = SM.app.reports[SM.app.reports.length - 1];
  let items = 0, subs = 0;
  const errors = [];
  const btns = [...rep.body.querySelectorAll('.sm-ob-menu')];
  for (const btn of btns) {
    try {
      btn.click();
      await new Promise(r => setTimeout(r, 20));
      const menus = [...document.querySelectorAll('.sm-menu')];
      const top = menus[menus.length - 1];
      if (!top) { errors.push('no menu'); continue; }
      const bs = [...top.querySelectorAll('button')];
      items += bs.length;
      for (const b of bs.filter(x => x.classList.contains('sm-sub'))) {
        b.click();
        await new Promise(r => setTimeout(r, 20));
        const all = [...document.querySelectorAll('.sm-menu')];
        subs += all[all.length - 1].querySelectorAll('button').length;
      }
    } catch (e) { errors.push(String(e)); }
    SM.ui.closeMenus(0);
  }
  return { triangles: btns.length, items, subs, errors };
})()
'''

STATE = '''
(() => {
  const rep = SM.app.reports[SM.app.reports.length - 1];
  return { title: rep.title, outlines: [...rep.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3, .sm-ob-head h4')].map(h => h.textContent),
           errors: [...rep.body.querySelectorAll('.sm-ob-error')].map(e => e.textContent.slice(0, 400)),
           warnings: [...rep.body.querySelectorAll('.sm-ob-warn')].map(e => e.textContent.slice(0, 300)), options: rep.spec.options };
})()
'''

# The engine's own screening of the last report, from its spec.
ENGINE = '''
(async (extra) => {
  const rep = SM.app.reports[SM.app.reports.length - 1]; const t = rep.table; const o = rep.spec.options;
  const name = (k) => { const id = (rep.spec.roles[k] || [])[0]; return id ? t.col(id).name : null; };
  const pay = { table: t.id, rows: null, y: name('y'), x: rep.spec.roles.x.map((id) => t.col(id).name), weight: name('weight'), freq: name('freq'), validation: name('validation'),
    portion: Number(o.portion || 0), seed: o.seed ? Number(o.seed) : o.seedDrawn, missing: o.missing === false ? 'drop' : 'informative', ...extra };
  return await SM.engine.call(extra.fn || 'manymodels.fit', pay, t);
})
'''


def engine_js(extra):
    return f'({ENGINE})({json.dumps(extra)})'


async def triangles(page, name, least):
    r = await page.ev(TRIANGLES)
    ok = isinstance(r, dict) and not r['errors'] and r['triangles'] >= least and r['items'] > r['triangles']
    check(f'every red triangle of {name} opens, with its submenus', ok, True)
    if not ok:
        print('   ', r)


async def rerun(page):
    await page.ev('(async () => { const rep = SM.app.reports[SM.app.reports.length - 1]; const d = new Promise(res => rep.on("done", res)); rep.run(); await d; })()')


def rows_of(tbl):
    """A report table (header first) as {method: {column: text}}."""
    head = tbl[0]
    return {r[0]: dict(zip(head, r)) for r in tbl[1:]}



# ---- the (i) of a launch dialog, a form or an outline: its sections, as
# { headings, sections: { heading: [[name, text], ...] } }. kind 'dialog':
# arg is JS that opens the dialog (clickPath(rep, title, path) and wait(ms)
# are at hand; it is not awaited, as a form resolves only when it closes);
# kind 'slot': arg is JS giving the element that holds the (i).
INFO = r'''
(async (kind, arg, part) => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const clickPath = async (rep, title, path) => {
    SM.app.showTab(SM.app.tabOf(rep));
    const head = [...rep.body.querySelectorAll('.sm-ob-head')].find(h => { const t = h.querySelector('h2, h3, h4'); return t && (title === '*top*' ? t.tagName === 'H2' : t.textContent.trim() === title); });
    if (!head) throw new Error('no outline ' + title);
    head.querySelector('.sm-ob-menu').click();
    await wait(60);
    for (const label of path) {
      const menus = [...document.querySelectorAll('.sm-menu')];
      const b = [...menus[menus.length - 1].querySelectorAll('button')].find(x => x.querySelector('.sm-label') && x.querySelector('.sm-label').textContent === label);
      if (!b) throw new Error('no item ' + label);
      b.click();
      await wait(80);
    }
  };
  const read = () => {
    const p = document.querySelector('.info-panel');
    if (!p) return null;
    const out = { title: p.querySelector('.info-panel-title').textContent, headings: [], sections: {} };
    let cur = '';
    for (const n of p.querySelector('.info-panel-body').children) {
      if (n.tagName === 'H3') { cur = n.textContent; out.headings.push(cur); }
      else if (n.tagName === 'DL') (out.sections[cur] = out.sections[cur] || []).push(...[...n.querySelectorAll(':scope > dt')].map(dt => [dt.textContent, dt.nextElementSibling ? dt.nextElementSibling.textContent : '']));
    }
    return out;
  };
  let dlg = null, btn = null;
  window.__infoError = null;
  if (kind === 'slot') {
    const node = (new Function('return ' + arg))();
    btn = node && (node.matches('.info-btn') ? node : node.querySelector('.info-btn'));
  } else {
    const before = new Set(document.querySelectorAll('.sm-dialog'));
    (new Function('clickPath', 'wait', 'return (async () => {' + arg + '})()'))(clickPath, wait).catch((e) => { window.__infoError = String(e); });
    for (let i = 0; i < 100 && !dlg && !window.__infoError; i++) { await wait(50); dlg = [...document.querySelectorAll('.sm-dialog')].find(d => !before.has(d)) || null; }
    if (!dlg) { SM.ui.closeMenus(0); return { error: window.__infoError || 'no dialog' }; }
    await wait(120);
    btn = dlg.querySelector('.sm-dialog-head .info-btn');
  }
  if (!btn) { if (dlg) dlg.querySelector('.sm-dialog-x').click(); return { error: 'no (i)' }; }
  // the inputs of a part (JS giving an element; a dialog's is dlg): each one's aria-label and label text
  const box = part ? (new Function('dlg', 'return ' + part))(dlg) : null;
  const inputs = box ? [...box.querySelectorAll('input, select, textarea')].map(e => [e.getAttribute('aria-label') || '', e.closest('label') ? e.closest('label').textContent.trim() : '']) : [];
  btn.click();
  await wait(150);
  const out = read() || { error: 'no panel' };
  out.inputs = inputs;
  out.key = KvotInfo.current();
  out.noTopic = KvotInfo.audit().noTopic;
  KvotInfo.close();
  if (dlg) { dlg.querySelector('.sm-dialog-x').click(); await wait(120); }
  return out;
})
'''


def info_js(kind, arg, part=None):
    return f'({INFO})({json.dumps(kind)}, {json.dumps(arg)}, {json.dumps(part)})'


def unexplained(info, heading=None):
    """The inputs of the part that no entry of the panel (of one section) names."""
    secs = info.get('sections') or {}
    names = [n for h, cs in secs.items() if heading is None or h == heading for n, _ in cs]
    return [a or t for a, t in info.get('inputs', []) if not any(a.startswith(n) or t.startswith(n) for n in names)]


async def dialog_help(page, opener, platform_id, name):
    """A launch dialog's (i): one Roles and one Options section, every role and
    option with its help (a role's followed by what it takes), and no (i)
    without a topic while the dialog is open. Returns the panel."""
    d = await page.ev(info_js('dialog', opener))
    if not isinstance(d, dict) or 'sections' not in d:
        check(f'{name}: the launch dialog\'s (i) opens', d, 'a panel')
        return {'headings': [], 'sections': {}}
    want = await page.ev(f'(() => {{ const L = SM.platforms.get({json.dumps(platform_id)}).launch; return {{ roles: L.roles.map(r => [r.label, r.help || ""]), options: (L.options || []).map(o => [o.label, o.help || ""]) }}; }})()')
    roles, opts = dict(d['sections'].get('Roles', [])), dict(d['sections'].get('Options', []))
    check(f'{name}: the launch dialog\'s (i) has one Roles and one Options section', (d['headings'].count('Roles'), d['headings'].count('Options')), (1, 1 if want['options'] else 0))
    check('... every role with its help, then what it takes', [(lab, bool(h) and roles.get(lab, '').startswith(h) and roles[lab].endswith(')')) for lab, h in want['roles']], [(lab, True) for lab, _ in want['roles']])
    check('... every option with its help', [(lab, bool(h) and opts.get(lab) == h) for lab, h in want['options']], [(lab, True) for lab, _ in want['options']])
    check('... and every (i) has a topic while it is open', d['noTopic'], [])
    return d


async def form_help(page, opener, fields, name):
    """A form's (i) lists each of its fields with what it is for."""
    f = await page.ev(info_js('dialog', opener))
    got = dict((f.get('sections') or {}).get('Fields', [])) if isinstance(f, dict) else {}
    check(f'{name}: the form\'s (i) lists its fields, each with its help', [(x, len(got.get(x, '')) > 30) for x in fields], [(x, True) for x in fields])
    check('... and every (i) has a topic while it is open', f.get('noTopic') if isinstance(f, dict) else f, [])
    return f


# A smaller table for the graphs' code (every block fits every method again): the same columns, and a count.
MAKE_CHARTS = '''
((n) => {
  const r = SM.util.rng('model screening charts');
  const c = { y: [], cls: [], three: [], x1: [], x2: [], x3: [], g: [], count: [] };
  for (let i = 0; i < n; i++) {
    const x1 = r.normal(), x2 = r.u() * 4 - 2, x3 = r.normal(), g = ['a', 'b', 'c'][Math.floor(r.u() * 3)];
    const eta = x1 - 0.8 * x2 + 0.6 * x1 * x3 + (g === 'b' ? 0.7 : 0);
    c.y.push(eta + r.normal());
    c.cls.push(eta + Math.log(1 / r.u() - 1) > 0 ? 'yes' : 'no');
    const e3 = eta + Math.log(1 / r.u() - 1);
    c.three.push(e3 < -1 ? 'lo' : e3 < 1 ? 'mid' : 'hi');
    c.x1.push(x1); c.x2.push(x2); c.x3.push(x3); c.g.push(g);
    const mu = Math.exp(0.3 + 0.4 * x1), u = r.u();   // a Poisson count of mean mu, by inversion
    let k = 0, q = Math.exp(-mu), sum = q;
    while (u > sum && k < 100) { k += 1; q *= mu / k; sum += q; }
    c.count.push(k);
  }
  const cols = Object.entries(c).map(([name, values]) => ({ name, values, dataType: typeof values[0] === 'string' ? 'character' : 'numeric',
    modelingType: name === 'three' ? 'ordinal' : undefined, valueOrder: name === 'three' ? ['lo', 'mid', 'hi'] : undefined }));
  SM.app.addTable(new SM.Table({ name: 'ScreenCharts', source: 'simulated', columns: cols }));
  return SM.app.current.nrows;
})
'''

# Fit Model's Penalized Regression on the charts' table: its effects, one per X.
OPEN_PENREG = '''
(async (yname, xs, options) => {
  const t = SM.app.tables.find((q) => q.name === 'ScreenCharts');
  const effects = xs.map((n) => ({ cols: [t.col(n).id], names: [n], nest: [], nestNames: [], random: false }));
  const rep = SM.app.openReport(SM.platforms.get('fitmodel'), { roles: { y: [t.col(yname).id], weight: [], freq: [], by: [] }, effects, options }, t);
  await new Promise((res) => rep.on('done', res));
  return { errors: [...rep.body.querySelectorAll('.sm-ob-error')].map((e) => e.textContent.slice(0, 300)) };
})
'''


def manymodels_compare(lab, g, F):
    """The comparisons' graphs (ROC and lift curves and Actual by predicted are check_shared's)."""
    t = g['label']
    ax = F['axes'][0]
    if t.endswith(' by threshold Validation') or t.endswith(' by threshold Training') or t.endswith(' by threshold Crossvalidation'):
        curves = [tr for tr in g['traces'] if tr.get('mode') == 'lines']
        got = [q for q in ax['lines'] if not q['label'].startswith('_')]
        check(f'{lab}: a curve per method, named and coloured as the page\'s (light theme)', [(q['label'], q['color'][:7]) for q in got], [(tr['name'], tr['color']) for tr in curves])
        UL.decision_compare(check, lab, g, F)
    elif UL.decision_compare(check, lab, g, F):
        pass
    else:
        check(f'{lab}: a graph this test knows', t, None)


async def charts(page):
    """Every comparison's graph of Fit Many Models: its block under it, run in the page (every method fitted
    again), its figure the graph's; and Fit Model's Penalized Regression's Actual by Predicted Plot, whose
    block smui-predict.js makes from the code of its call."""
    await page.ev(GRAPHS_JS)
    await page.ev(UP.PM_JS)
    await page.ev('__gr.idle()')
    if not await page.ev("!!SM.app.tables.find((t) => t.name === 'ScreenCharts')"):
        check('charts: the table for the graphs', await page.ev(f'({MAKE_CHARTS})(240)'), 240)
    tbl = "SM.app.tables.find((t) => t.name === 'ScreenCharts')"
    await page.ev(f'SM.app.showTable({tbl}.id)')
    last = 'SM.app.reports.at(-1)'
    xs = ['x1', 'x2', 'x3', 'g']
    specs = [
        ('cls, a validation portion, ROC, lift and Decision Threshold', {'y': ['cls'], 'x': xs}, {'portion': 0.3, 'seed': '5', 'methods': ['tree', 'knn', 'linear', 'nb'], 'roc': True, 'lift': True, 'threshold': True, 'cut': 0.35, 'dtMetric': 'mcc'}),
        ('three, 3-fold crossvalidation, other levels', {'y': ['three'], 'x': xs}, {'kfold': True, 'folds': 3, 'repeats': 1, 'seed': '9', 'methods': ['tree', 'knn', 'linear'], 'roc': True, 'lift': True, 'rocLevel': 2, 'liftLevel': 0}),
        ('y, a validation portion, Actual by Predicted', {'y': ['y'], 'x': xs}, {'portion': 0.25, 'seed': '3', 'methods': ['tree', 'knn', 'linear', 'lasso'], 'abp': True}),
        ('y, 3-fold crossvalidation, Actual by Predicted of the out-of-fold predictions', {'y': ['y'], 'x': xs}, {'kfold': True, 'folds': 3, 'seed': '3', 'methods': ['tree', 'linear'], 'abp': True, 'abpSet': 'Crossvalidation'}),
    ]
    total = 0
    for label, roles, opts in specs:
        r = await page.ev(open_report_js('manymodels', roles, opts), timeout=900)
        check(f'charts: {label}: no errors', r['errors'], [])
        n, _ = await UP.chart_blocks(page, check, label, tbl, last, manymodels_compare)
        total += n
        await page.ev(f'SM.app.closeReport({last})')
    check('charts: the blocks ran and drew the page\'s graphs', total, 10 + 4 + 4 + 2)
    # Fit Model's Penalized Regression: the Actual by Predicted Plot (smui-predict.js), its block from the call's code
    for label, yname, options, sets in (
            ('Penalized Regression, the lasso, a holdback', 'y', {'personality': 'penreg', 'dist': 'normal', 'gr:method': 'lasso', 'gr:crit': 'holdback', 'gr:holdback': 0.3, 'gr:diag': True, 'seed': '4'}, ['Training', 'Validation']),
            ('Penalized Regression, Poisson (the log link), AICc', 'count', {'personality': 'penreg', 'dist': 'poisson', 'gr:method': 'lasso', 'gr:diag': True}, ['Training'])):
        r = await page.ev(f'({OPEN_PENREG})({json.dumps(yname)}, {json.dumps(xs)}, {json.dumps(options)})', timeout=900)
        check(f'charts: {label}: no errors', r['errors'], [])
        gs = [g for g in await page.ev(f'__pm.graphs({last})', timeout=600) if g['label'].startswith('Actual by predicted')]
        check(f'charts: {label}: the Actual by Predicted Plot, a graph per set, each with its block, ending in plt.show()',
              [(g['label'], bool(g['code']) and g['code'].rstrip().split('\n')[-1] == 'plt.show()') for g in gs], [(f'Actual by predicted {s_}', True) for s_ in sets])
        for g in gs:
            if not g['code']:
                continue
            lab = f'charts: {label}: {g["label"]}'
            F, err = await UP.run_graph(page, g, tbl)
            check(f'{lab}: the code runs in the page', err, None)
            if F:
                check(f'{lab}: one figure', len(F), 1)
                check(f'{lab}: a graph check_shared knows', UP.check_shared(check, lab, g, F[0]), True)
        await page.ev(f'SM.app.closeReport({last})')
    await page.ev("(() => { const t = SM.app.tables.find((q) => q.name === 'Screen'); if (t) SM.app.showTable(t.id); })()")


async def main():
    page = await open_page(f'{BASE}/smui.html', height=1200)
    st = await wait_engine(page)
    check('engine ready', st, 'ready')
    check('manymodels.py imports in Pyodide', await page.ev('SM.engine.failed.filter(f => f.module === "manymodels").map(f => f.error)'), [])
    check('no script errors at load', page.errors, [])
    check('scikit-learn is not loaded at the start', await page.ev("SM.engine.versions['scikit-learn'] || null"), None)
    menus = await page.ev('''(() => {
      const sub = (menu, label) => { const it = SM.app.menuItems(menu).find(i => i.label === label); return it ? (typeof it.submenu === 'function' ? it.submenu() : it.submenu).filter(i => !i.separator).map(i => i.label) : []; };
      return { pm: sub('Analyze', 'Predictive Modeling'), mu: sub('Cols', 'Modeling Utilities') };
    })()''')
    check('Analyze > Predictive Modeling lists Fit Many Models and Make Validation Column', ('Fit Many Models…' in menus['pm'], 'Make Validation Column…' in menus['pm']), (True, True))
    check('Cols > Modeling Utilities lists Make Validation Column', 'Make Validation Column…' in menus['mu'], True)
    check('the table', await page.ev(f'({MAKE})(1000)'), 1000)

    # ---- the launch dialog
    r = await page.ev('''(async () => {
      SM.app.launch('manymodels');
      await new Promise(r => setTimeout(r, 250));
      const dlg = document.querySelector('.sm-launch-dialog');
      const checks = () => [...dlg.querySelectorAll('.sm-mm-checks .sm-mm-check')].map(l => [l.textContent, l.querySelector('input').checked, l.classList.contains('is-off')]);
      const items = [...dlg.querySelectorAll('.sm-pick-list li')];
      const pick = (name) => { items.forEach(li => li.classList.remove('is-selected')); items.find(x => x.textContent === name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
      const role = (label) => [...dlg.querySelectorAll('.sm-role')].find(r => r.querySelector('.sm-btn').textContent === label);
      const unrole = (label, name) => [...role(label).querySelectorAll('li')].find(li => li.textContent === name).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const ok = [...dlg.querySelectorAll('.sm-actions .sm-btn')].find(b => b.textContent === 'OK');
      const start = checks();
      pick('y'); role('Y, Response').querySelector('.sm-btn').click();
      const cont = checks();
      unrole('Y, Response', 'y'); pick('three'); role('Y, Response').querySelector('.sm-btn').click();
      const ord = checks();
      unrole('Y, Response', 'three'); pick('cls'); role('Y, Response').querySelector('.sm-btn').click();
      const nomi = checks();
      for (const x of ['x1', 'x2', 'x3', 'g', 'x5', 'x6', 'x7', 'x8', 'x9']) { pick(x); role('X, Factor').querySelector('.sm-btn').click(); }
      const kf = dlg.querySelector('.sm-mm-opts input[type=checkbox]');
      const [folds, reps] = [...dlg.querySelectorAll('.sm-mm-opts .sm-mm-input')];
      const foldsOff = folds.disabled;
      kf.checked = true; kf.dispatchEvent(new Event('change'));
      const foldsOn = !folds.disabled;
      pick('day'); role('Validation').querySelector('.sm-btn').click();
      const kfOff = kf.disabled, hint = dlg.querySelector('.sm-mm-hint').textContent;
      unrole('Validation', 'day');
      kf.checked = false; kf.dispatchEvent(new Event('change'));
      const boxes = [...dlg.querySelectorAll('.sm-mm-checks input')];
      const was = boxes.map(b => b.checked);
      boxes.forEach(b => { b.checked = false; });
      ok.click();
      const none = dlg.querySelector('.sm-launch-msg').textContent;
      boxes.forEach((b, i) => { b.checked = was[i]; });
      const opts = [...dlg.querySelectorAll('.sm-launch-opts label')].map(l => [l.textContent.trim(), (l.querySelector('input') || {}).type === 'checkbox' ? l.querySelector('input').checked : (l.querySelector('input') || {}).value]);
      const t0 = performance.now();
      ok.click();
      const rep = SM.app.reports[SM.app.reports.length - 1];
      await new Promise(res => rep.on('done', res));
      return { start, cont, ord, nomi, foldsOff, foldsOn, kfOff, hint, none, opts, seconds: (performance.now() - t0) / 1000, options: rep.spec.options,
               outlines: [...rep.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3, .sm-ob-head h4')].map(h => h.textContent) };
    })()''', timeout=900)
    labels = [c[0] for c in r['start']]
    check('the launch dialog lists JMP\'s methods, XGBoost, LightGBM and Ridge among them', labels, ['Decision Tree', 'Decision Forest', 'Boosted Tree', 'XGBoost', 'LightGBM', 'K Nearest Neighbors', 'Naive Bayes', 'Neural', 'Support Vector Machines', 'Discriminant', 'Fit Least Squares',
                                                        'Penalized Regression Lasso', 'Penalized Regression Elastic Net', 'Penalized Regression Ridge', 'Fit Stepwise'])
    check('... every one ticked but Fit Stepwise and the ones beyond JMP\'s defaults (XGBoost and LightGBM load a package)', [c[0] for c in r['start'] if not c[1]], ['XGBoost', 'LightGBM', 'Penalized Regression Ridge', 'Fit Stepwise'])
    check('a continuous Y strikes out Naive Bayes and Discriminant', [c[0] for c in r['cont'] if c[2]], ['Naive Bayes', 'Discriminant'])
    check('the linear method is named by the Y: Ordinal Logistic, Logistic Regression', (r['ord'][10][0], r['nomi'][10][0], [c[0] for c in r['nomi'] if c[2]]), ('Ordinal Logistic', 'Logistic Regression', []))
    # day has 250 values: neither sets nor folds (4 to 50), and the hint says so before the engine refuses it
    check('K Fold Crossvalidation turns Folds on; a Validation column turns it off (day, 250 values, is neither sets nor folds: the hint says so)',
          (r['foldsOff'], r['foldsOn'], r['kfOff'], 'holds neither sets' in r['hint']), (True, True, True, True))
    check('no method ticked: an error', 'choose at least one' in r['none'], True)
    check('the options: Validation Portion 0.2, Informative Missing, Random Seed empty', r['opts'], [['Validation Portion', '0.2'], ['Informative Missing', True], ['Random Seed', '']])
    check('the options reach the report', (r['options']['methods'], r['options']['kfold'], r['options']['portion']), ([k for k in ('tree', 'forest', 'boosted', 'knn', 'nb', 'neural', 'svm', 'lda', 'linear', 'lasso', 'enet')], False, 0.2))
    check('the report\'s outlines', r['outlines'], ['Fit Many Models for cls', 'Summary Across the Models', 'Training', 'Validation', 'Method Details'])
    print(f'      (1000 rows, 9 factors, 11 methods, scikit-learn loaded on the way: {r["seconds"]:.1f} s)')
    check('the first report, scikit-learn loaded on the way, in under a minute', r['seconds'] < 60, True)
    check('scikit-learn is loaded by the first call', await page.ev("SM.engine.versions['scikit-learn']"), '1.8.0')
    st = await page.ev(STATE)
    check('no errors in the report', st['errors'], [])
    await shot(page, 'manymodels-01-report.png')

    # ---- the numbers against the engine
    eng_methods = r['options']['methods']
    eng = await page.ev(engine_js({'methods': eng_methods, 'kfold': 0, 'repeats': 1}), timeout=300)
    summ = rows_of(await page.ev(table_under_js('Summary Across the Models', 0)))
    worst = 0.0
    for m in eng['methods']:
        row = summ[m['label']]
        for s in ('Training', 'Validation'):
            for key, lab in (('entropy_rsquare', 'Entropy RSquare'), ('misclassification', 'Misclassification Rate'), ('auc', 'AUC')):
                worst = max(worst, abs(num(row[f'{s} {lab}']) - m['measures'][s][key]))
    check('the Summary holds the engine\'s numbers (4 decimals)', worst < 5.1e-5, True)
    check('... best first by the validation Generalized RSquare (as JMP ranks them)', (list(summ), eng['summary'][0]), ([next(m['label'] for m in eng['methods'] if m['key'] == k) for k in eng['order']], 'generalized_rsquare'))
    gr = {m['key']: m['measures']['Validation']['generalized_rsquare'] for m in eng['methods']}
    check('... the engine\'s order is by that measure', eng['order'], sorted(gr, key=lambda k: -gr[k]))
    vt = rows_of(await page.ev(table_under_js('Validation', 0)))
    check('the Validation table: every measure of every method', (sorted(vt), list(next(iter(vt.values())))), (sorted(m['label'] for m in eng['methods']), ['Method', 'Entropy RSquare', 'Generalized RSquare', 'Mean -Log p', 'RASE', 'Mean Abs Dev', 'Misclassification Rate', 'AUC', 'N']))
    best = await page.ev('''(() => { const rep = SM.app.reports.at(-1); const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim() === 'Validation');
      const tbl = h.parentElement.querySelector('table.sm-rt'); const heads = [...tbl.querySelectorAll('thead th')].map(t => t.textContent);
      const j = heads.indexOf('Entropy RSquare'); return [...tbl.querySelectorAll('tbody tr')].filter(tr => tr.cells[j].classList.contains('sm-mm-best')).map(tr => tr.cells[0].textContent); })()''')
    check('the best of a column is marked', best, [next(m['label'] for m in eng['methods'] if m['key'] == k) for k in eng['best']['Validation']['entropy_rsquare']])

    # ---- selecting, Select Dominant, Run Selected
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1);
      const rowsOf = () => { const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim().startsWith('Summary Across')); return [...h.parentElement.querySelectorAll('table.sm-rt tbody tr')]; };
      let d = new Promise(res => rep.on('done', res));
      rowsOf().find(x => x.cells[0].textContent === 'Decision Tree').click();
      await d;
      const sel1 = rep.spec.options.selected.slice();
      const marked = rowsOf().filter(tr => tr.cells[0].classList.contains('sm-mm-sel')).map(tr => tr.cells[0].textContent);
      const btn = () => [...rep.body.querySelectorAll('.sm-mm-actions button')].find(b => b.textContent === 'Run Selected');
      const treeOnly = btn().disabled;
      d = new Promise(res => rep.on('done', res));
      [...rep.body.querySelectorAll('.sm-mm-actions button')].find(b => b.textContent === 'Select Dominant').click();
      await d;
      return { sel1, marked, treeOnly, partition: !!SM.platforms.get('partition'), dominant: rep.spec.options.selected };
    })()''')
    check('a click on a method selects it, and marks its line', (r['sel1'], r['marked']), (['tree'], ['Decision Tree']))
    check('Run Selected is off while the method\'s platform (Partition) is not here', r['treeOnly'], not r['partition'])
    check('Select Dominant selects the dominant methods', r['dominant'], eng['dominant'])

    # ---- the red triangles; ROC, Lift, Decision Threshold, the profiler
    await triangles(page, 'the report', 3)
    await page.ev(pick_js('*top*', ['ROC Curve']))
    roc = await page.ev('''(() => { const rep = SM.app.reports.at(-1); return rep.plots.filter(p => /^ROC /.test(p.opts.title)).map(p => ({ title: p.opts.title, n: p.traces.length, names: p.traces.map(t => t.name).filter(Boolean), colors: p.traces.map(t => t.line && t.line.color) })); })()''')
    check('ROC Curve: a graph per set, a curve per method and the diagonal', ([p_['title'] for p_ in roc], [p_['n'] for p_ in roc]), (['ROC Training yes', 'ROC Validation yes'], [len(eng['methods']) + 1] * 2))
    auc = rows_of(await page.ev(table_under_js('ROC Curve', 0)))
    want = {m['label']: next(c['auc'] for c in eng['roc'][m['key']] if c['set'] == 'Validation' and c['level'] == 'yes') for m in eng['methods']}
    check('... its AUC table is the engine\'s, for the level yes', max(abs(num(auc[k]['Validation AUC']) - v) for k, v in want.items()) < 5.1e-5, True)
    await page.ev(pick_js('*top*', ['Lift Curve']))
    await page.ev(pick_js('*top*', ['Decision Threshold']))
    selected = await page.ev('SM.app.reports.at(-1).spec.options.selected')
    shown_keys = [k for k in eng['order'] if k in selected]
    th = await page.ev(engine_js({'fn': 'manymodels.threshold', 'methods': shown_keys, 'kfold': 0, 'repeats': 1, 'plot': {'order': shown_keys}}))
    # The validation set's measures of each method. The report's seed is drawn at its first run
    # (Random Seed is empty), so Select Dominant keeps one method or several, and the layout
    # follows: one method has one table with a row per set, several a table per set with a row
    # per method (its caption the set's). Found by their columns and captions, not their places.
    tvs = await page.ev('''(() => {
      const rep = SM.app.reports.at(-1);
      const head = [...rep.body.querySelectorAll('.sm-ob-head')].find(h => h.textContent.trim() === 'Decision Threshold');
      if (!head) return [];
      return [...head.parentElement.querySelectorAll(':scope > .sm-ob-body table.sm-rt')]
        .filter(x => [...x.querySelectorAll('tr:first-child > *')].some(c => c.textContent.trim() === 'Sensitivity'))
        .map(x => ({ caption: (x.querySelector('caption') || {}).textContent || '', rows: [...x.querySelectorAll('tr')].filter(tr => !tr.closest('caption')).map(tr => [...tr.children].map(c => c.textContent.trim())) }));
    })()''')
    if len(shown_keys) == 1 and tvs and tvs[0]['rows'] and tvs[0]['rows'][0][0] == 'Set':
        per_set = rows_of(tvs[0]['rows'])
        thr = {next(m['label'] for m in eng['methods'] if m['key'] == shown_keys[0]): per_set.get('Validation', {})}
    else:
        thr = rows_of(next((t['rows'] for t in tvs if t['caption'].startswith('Validation')), [[]]))
    check('Decision Threshold: the methods selected in the Summary (Select Dominant\'s), in its order', (list(thr), [m['label'] for m in th['models']]), ([next(m['label'] for m in eng['methods'] if m['key'] == k) for k in shown_keys],) * 2)
    from smui import predictive as pv_  # noqa: E402
    yv, sv_ = np.asarray(th['points']['actual']), np.asarray(th['points']['set'])
    mv = sv_ == 1
    worst = 0.0
    for mdl in th['models']:
        want = pv_.rates_at(*pv_.counts_at(pv_.cut_table(np.asarray(mdl['p'])[mv], yv[mv] == 1), 0.5))
        for key, lab in (('sensitivity', 'Sensitivity'), ('specificity', 'Specificity'), ('precision', 'Precision'), ('mcc', 'MCC'), ('f1', 'F1 Score')):
            # the page shows 4 decimals, an exact tie rounded up where Python's round() goes to the even digit
            worst = max(worst, abs(num(thr[mdl['label']][lab]) - want[key]) if want[key] is not None else 0.0)
    check('Decision Threshold: each method\'s sensitivity, specificity, precision, MCC and F1 at 0.5 on the validation rows, from the engine\'s probabilities by predictive.py here', worst < 5.0001e-5, True)
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1);
      const box = [...rep.body.querySelectorAll('.sm-ob-head')].find(h => h.textContent.trim() === 'Decision Threshold').parentElement;
      const inp = box.querySelector('.sm-pred-cut input'); inp.value = '0.3';
      const d = new Promise(res => rep.on('done', res));
      [...box.querySelectorAll('button')].find(b => b.textContent === 'Apply').click();
      await d;
      const box2 = [...rep.body.querySelectorAll('.sm-ob-head')].find(h => h.textContent.trim() === 'Decision Threshold').parentElement;
      return { cut: rep.spec.options.cut, captions: [...box2.querySelectorAll(':scope > .sm-ob-body > .sm-pred-scroll caption')].map(c => c.textContent) };
    })()''')
    # one method selected (the drawn seed's Select Dominant): its table of the sets; several: a table per set
    check('a new threshold from its field: the option and the tables', (r['cut'], r['captions']),
          (0.3, ['yes called when Prob[yes] ≥ 0.3'] if len(shown_keys) == 1 else ['Training: yes when its probability ≥ 0.3', 'Validation: yes when its probability ≥ 0.3']))
    await page.ev(pick_js('*top*', ['Profiler', 'Boosted Tree']))
    pr = await page.ev(engine_js({'fn': 'manymodels.profile', 'method': 'boosted', 'kfold': 0, 'current': None}))
    prof = await page.ev('''(() => { const rep = SM.app.reports.at(-1); const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim().startsWith('Prediction Profiler'));
      return h ? { title: h.textContent.trim(), vals: [...h.parentElement.querySelectorAll('.sm-prof-val')].map(v => v.textContent), factors: [...h.parentElement.querySelectorAll('.sm-prof-fname')].map(v => v.textContent) } : null; })()''')
    check('Profiler ▸ Boosted Tree: the Prediction Profiler of that model, every factor', (prof['title'], prof['factors']), ('Prediction Profiler: Boosted Tree', X))
    check.near('... the prediction at the current values is the engine\'s', num(prof['vals'][1]), pr['responses'][1]['current']['pred'], tol=1e-5)
    st = await page.ev(STATE)
    check('the comparisons draw without errors', (st['errors'], [o for o in st['outlines'] if o in ('ROC Curve', 'Lift Curve', 'Decision Threshold')]), ([], ['ROC Curve', 'Lift Curve', 'Decision Threshold']))
    await shot(page, 'manymodels-02-comparisons.png')

    # ---- Save Columns of one method
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1); const t = rep.table;
      await (%s)('*top*', ['Save Columns', 'Discriminant', 'Save Predicteds'], false, 0);
      await new Promise(r => setTimeout(r, 1500));
      const c = t.col('Prob[yes] Discriminant'), m = t.col('Most Likely cls Discriminant');
      return c && m ? { v: c.values.slice(0, 5), m: m.values.slice(0, 5), mt: m.modelingType } : null;
    })()''' % PICK, timeout=120)
    sv = await page.ev(engine_js({'fn': 'manymodels.save', 'method': 'lda', 'kfold': 0}))
    check('Save Columns ▸ Discriminant ▸ Save Predicteds: the probabilities and the most likely level', (r is not None and max(abs(a - b[1]) for a, b in zip(r['v'], sv['prob'][:5])) < 1e-12, r and r['m'] == sv['most_likely'][:5], r and r['mt']), (True, True, 'nominal'))

    # ---- a continuous Y, every row training: Fit Least Squares against least squares here
    rep = await page.ev(open_report_js('manymodels', {'y': ['y'], 'x': ['x1', 'x2', 'x3', 'g']}, {'portion': 0, 'seed': '5', 'methods': ['tree', 'knn', 'linear', 'lasso'], 'abp': True}), timeout=600)
    check('continuous Y, no holdback: Training only, no errors', ([o for o in rep['outlines'] if o in ('Training', 'Validation')], rep['errors']), (['Training'], []))
    r = await page.ev('''(() => {
      const t = SM.app.reports.at(-1).table; const y = t.col('y').values; const n = y.length;
      const cols = [() => 1, (i) => t.col('x1').values[i], (i) => t.col('x2').values[i], (i) => t.col('x3').values[i], (i) => (t.col('g').values[i] === 'a' ? 1 : 0), (i) => (t.col('g').values[i] === 'b' ? 1 : 0)];
      const p = cols.length, A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
      for (let i = 0; i < n; i++) { const x = cols.map((f) => f(i)); for (let a = 0; a < p; a++) { for (let b = 0; b < p; b++) A[a][b] += x[a] * x[b]; A[a][p] += x[a] * y[i]; } }
      for (let c = 0; c < p; c++) { let m = c; for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r; [A[c], A[m]] = [A[m], A[c]];
        for (let r = 0; r < p; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= p; k++) A[r][k] -= f * A[c][k]; } }
      const b = A.map((row, i) => row[p] / row[i]);
      const mean = y.reduce((s, v) => s + v, 0) / n;
      let sse = 0, sst = 0;
      for (let i = 0; i < n; i++) { const f = cols.reduce((s, fn, k) => s + b[k] * fn(i), 0); sse += (y[i] - f) ** 2; sst += (y[i] - mean) ** 2; }
      return { r2: 1 - sse / sst, rase: Math.sqrt(sse / n) };
    })()''')
    summ = rows_of(await page.ev(table_under_js('Summary Across the Models', 0)))
    check.near('Fit Least Squares\' training RSquare = least squares computed here', num(summ['Fit Least Squares']['Training RSquare']), round(r['r2'], 4), tol=1e-9)
    check.near('... and its RASE', num(summ['Fit Least Squares']['Training RASE']), round(r['rase'], 4), tol=1e-9)
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1); const t = rep.table;
      const ps = rep.plots.filter(p => /^Actual by predicted /.test(p.opts.title));
      const p = ps[0];
      p.box.scrollIntoView({ block: 'center' });
      await new Promise(r => setTimeout(r, 300));
      for (let n = 0; n < 40 && !p.drawn; n++) await new Promise(r => setTimeout(r, 100));
      p._click({ points: [{ curveNumber: 0, pointNumber: 7 }], event: {} });
      const sel = t.selectedRows();
      t.select([p.rows[0][3], p.rows[0][11]]);
      const sp = ps.map(q => q.drawn ? q.box.data[0].selectedpoints : 'not drawn');
      t.select([]);
      return { n: ps.length, titles: ps.map(q => q.opts.title), sel, want: [p.rows[0][7]], sp: sp.filter(x => x !== 'not drawn') };
    })()''')
    check('Actual by Predicted: a graph per method, of the Training set', (r['n'], 'Actual by predicted Fit Least Squares Training' in r['titles']), (4, True))
    check('... a click on a point selects its row', r['sel'], r['want'])
    check('... rows selected in the table are highlighted in every graph', all(s == [3, 11] for s in r['sp']) and len(r['sp']) >= 1, True)
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1);
      const d = new Promise(res => rep.on('done', res));
      const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim().startsWith('Summary Across'));
      [...h.parentElement.querySelectorAll('table.sm-rt tbody tr')].find(x => x.cells[0].textContent === 'Fit Least Squares').click();
      await d;
      const n0 = SM.app.reports.length;
      [...rep.body.querySelectorAll('.sm-mm-actions button')].find(b => b.textContent === 'Run Selected').click();
      await new Promise(r => setTimeout(r, 200));
      const nr = SM.app.reports.at(-1);
      if (nr !== rep) await new Promise(res => { if (!nr.body.classList.contains('is-running') && nr.body.querySelector('.sm-ob')) res(); else nr.on('done', res); });
      const out = { opened: SM.app.reports.length - n0, platform: nr.platform.id, personality: nr.spec.options.personality, effects: (nr.spec.effects || []).map(e => e.names[0]), y: nr.spec.roles.y.map(id => nr.table.col(id).name),
                    errors: [...nr.body.querySelectorAll('.sm-ob-error')].length };
      if (nr !== rep) SM.app.closeReport(nr);
      SM.app.showTab(SM.app.tabOf(rep));
      return out;
    })()''', timeout=300)
    check('Run Selected with Fit Least Squares: Fit Model, Standard Least Squares, the same Y and main effects', (r['opened'], r['platform'], r['personality'], r['y'], r['effects'], r['errors']), (1, 'fitmodel', 'standard', ['y'], ['x1', 'x2', 'x3', 'g'], 0))
    await shot(page, 'manymodels-03-continuous.png')

    # ---- K-fold crossvalidation
    rep = await page.ev(open_report_js('manymodels', {'y': ['three'], 'x': ['x1', 'x2', 'x3', 'g']}, {'portion': 0.2, 'seed': '9', 'methods': ['tree', 'knn', 'linear', 'nb'], 'kfold': True, 'folds': 3, 'repeats': 2}), timeout=600)
    check('K-fold: the Crossvalidation outline and its folds, no errors', ('Crossvalidation' in rep['outlines'], 'Crossvalidation Folds' in rep['outlines'], rep['errors']), (True, True, []))
    eng = await page.ev(engine_js({'methods': ['tree', 'knn', 'linear', 'nb'], 'kfold': 3, 'repeats': 2}), timeout=300)
    cv = rows_of(await page.ev(table_under_js('Crossvalidation', 0)))
    check('... the means over the 6 held-out folds are the engine\'s', max(abs(num(cv[m['label']]['Entropy RSquare']) - m['measures']['Crossvalidation']['entropy_rsquare']) for m in eng['methods']) < 5.1e-5, True)
    summ = rows_of(await page.ev(table_under_js('Summary Across the Models', 0)))
    check('... and the Summary compares on them', 'Crossvalidation Entropy RSquare' in next(iter(summ.values())), True)
    note = await page.ev('[...SM.app.reports.at(-1).body.querySelectorAll(".sm-ob-note")].map(e => e.textContent).find(t => /fold crossvalidation/.test(t)) || ""')
    check('... its note says how, and that the portion is not used', ('3-fold crossvalidation, repeated 2 times' in note, 'Validation Portion is not used' in note), (True, True))

    # ---- Make Validation Column, from the menu
    r = await page.ev('''(async () => {
      SM.app.showTable(SM.app.tables.find(t => t.name === 'Screen').id);
      SM.app.menuItems('Analyze').find(i => i.label === 'Predictive Modeling').submenu().find(i => i.label === 'Make Validation Column…').action();
      await new Promise(r => setTimeout(r, 300));
      const dlg = [...document.querySelectorAll('.sm-launch-dialog')].pop();
      const title = dlg.querySelector('.sm-dialog-head h2').textContent;
      const items = [...dlg.querySelectorAll('.sm-pick-list li')];
      const pick = (name) => { items.forEach(li => li.classList.remove('is-selected')); items.find(x => x.textContent === name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
      const role = (label) => [...dlg.querySelectorAll('.sm-role')].find(r => r.querySelector('.sm-btn').textContent === label);
      pick('g'); role('Stratification Columns').querySelector('.sm-btn').click();
      const hint = dlg.querySelector('.sm-mm-hint').textContent;
      const opts = Object.fromEntries([...dlg.querySelectorAll('.sm-launch-opts label')].map(l => [[...l.childNodes].find(x => x.nodeType === 3).textContent.trim(), l.querySelector('input, select')]));
      const defaults = [opts['Training Set'].value, opts['Validation Set'].value, opts['Test Set'].value, opts['Values'].value, opts['New Column Name'].value];
      opts['Random Seed'].value = '11';
      const t = SM.app.current;
      [...dlg.querySelectorAll('.sm-actions .sm-btn')].find(b => b.textContent === 'OK').click();
      for (let i = 0; i < 100 && !t.col('Validation'); i++) await new Promise(r => setTimeout(r, 100));
      const c = t.col('Validation');
      const g = t.col('g').values;
      const per = {};
      c.values.forEach((v, i) => { per[g[i]] = per[g[i]] || { Training: 0, Validation: 0, Test: 0, n: 0 }; per[g[i]][v]++; per[g[i]].n++; });
      return { title, hint, defaults, type: [c.dataType, c.modelingType], order: c.valueOrder, counts: ['Training', 'Validation', 'Test'].map(k => c.values.filter(v => v === k).length), per, notes: c.notes };
    })()''', timeout=300)
    check('Make Validation Column: its dialog, Stratification Columns cast', (r['title'], 'Stratified random' in r['hint']), ('Make Validation Column', True))
    check('... JMP-like defaults: 0.6, 0.2, 0.2, the words, named Validation', r['defaults'], ['0.6', '0.2', '0.2', 'text', 'Validation'])
    check('... a nominal text column in the order Training, Validation, Test', (r['type'], r['order']), (['character', 'nominal'], ['Training', 'Validation', 'Test']))
    check('... exactly 600, 200, 200 rows', r['counts'], [600, 200, 200])
    ok = all(math.floor(p['n'] * q - 1e-9) <= p[k] <= math.ceil(p['n'] * q + 1e-9) for p in r['per'].values() for k, q in (('Training', 0.6), ('Validation', 0.2), ('Test', 0.2)))
    check('... within each level of g its share rounded down or up', ok, True)
    check('... the notes keep the method, the seed and the Python', all(s in r['notes'] for s in ('stratified by g', 'seed 11', 'def make_sets(', 'stratum_counts')), True)
    vc = await page.ev('(async () => { const t = SM.app.current; return await SM.engine.call("manymodels.validation_column", { training: 0.6, validation: 0.2, test: 0.2, strata: ["g"], seed: "11" }, t); })()')
    check('... the same assignment as the engine gives for that seed', await page.ev('SM.app.current.col("Validation").values'), vc['values'])
    r = await page.ev('''(async () => {
      SM.app.menuItems('Cols').find(i => i.label === 'Modeling Utilities').submenu().find(i => i.label === 'Make Validation Column…').action();
      await new Promise(r => setTimeout(r, 300));
      const dlg = [...document.querySelectorAll('.sm-launch-dialog')].pop();
      const opts = Object.fromEntries([...dlg.querySelectorAll('.sm-launch-opts label')].map(l => [[...l.childNodes].find(x => x.nodeType === 3).textContent.trim(), l.querySelector('input, select')]));
      opts['Values'].value = 'numeric'; opts['New Column Name'].value = 'V012'; opts['Training Set'].value = '0.7'; opts['Validation Set'].value = '0.3'; opts['Test Set'].value = '0';
      const t = SM.app.current;
      [...dlg.querySelectorAll('.sm-actions .sm-btn')].find(b => b.textContent === 'OK').click();
      for (let i = 0; i < 100 && !t.col('V012'); i++) await new Promise(r => setTimeout(r, 100));
      const c = t.col('V012');
      return { type: [c.dataType, c.modelingType], counts: [0, 1, 2].map(k => c.values.filter(v => v === k).length) };
    })()''', timeout=300)
    check('Cols > Modeling Utilities: the same command; numeric 0/1/2, random, 700 and 300 rows', (r['type'], r['counts']), (['numeric', 'nominal'], [700, 300, 0]))
    rep = await page.ev(open_report_js('manymodels', {'y': ['y'], 'x': ['x1', 'x2', 'x3', 'g'], 'validation': ['Validation']}, {'seed': '3', 'methods': ['tree', 'linear', 'lasso']}), timeout=600)
    eng = await page.ev(engine_js({'methods': ['tree', 'linear', 'lasso'], 'kfold': 0, 'repeats': 1}), timeout=300)
    check('Fit Many Models takes the made column: Training, Validation and Test outlines', ([o for o in rep['outlines'] if o in ('Training', 'Validation', 'Test')], eng['n']), (['Training', 'Validation', 'Test'], {'Training': 600, 'Validation': 200, 'Test': 200}))
    note = await page.ev('[...SM.app.reports.at(-1).body.querySelectorAll(".sm-ob-note")].map(e => e.textContent).find(t => /Validation column/.test(t)) || ""')
    check('... and says the sets come from it', 'Sets from the Validation column Validation: Training 600, Validation 200, Test 200 rows.' in note, True)
    script = await page.ev('SM.app.reports.at(-1).pythonScript()')
    check('the Python script: the fitters, the measures, the round-trip CSV reading', all(t_ in script for t_ in ('def fit_tree(', 'def fit_penreg(', 'def measures(', 'float_precision="round_trip"', 'DecisionTreeRegressor')), True)
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1);
      const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim().startsWith('Summary Across'));
      const tbl = h.parentElement.querySelector('table.sm-rt');
      const col = tbl._rt.all.find(c => c.label === 'Test RSquare');
      const t = await SM.bootstrap.run(tbl, col, { B: 2, seed: 1, show: false });
      return { name: t.name, rows: t.nrows, cols: t.columns.map(c => c.name), finite: t.columns.slice(1).every(c => c.values.every(Number.isFinite)) };
    })()''', timeout=900)
    check('Bootstrap of a Summary column: the screening again on resampled rows, a column per method', (r['name'], r['rows'], sorted(r['cols'][1:]), r['finite']),
          ('Bootstrap Results of Fit Many Models for y', 3, sorted(['Decision Tree', 'Fit Least Squares', 'Penalized Regression Lasso']), True))
    await page.ev('SM.app.showTab(SM.app.tabOf(SM.app.reports.at(-1)))')
    await shot(page, 'manymodels-04-validation.png')

    # ---- Make Validation Column's K Fold (the dialog) and Stratify by Group; Fit Many Models crossvalidates by the folds
    r = await page.ev('''(async () => {
      SM.app.showTable(SM.app.tables.find(t => t.name === 'Screen').id);
      SM.manymodels.makeValidationColumn(SM.app);
      await new Promise(r => setTimeout(r, 300));
      const dlg = [...document.querySelectorAll('.sm-launch-dialog')].pop();
      const items = [...dlg.querySelectorAll('.sm-pick-list li')];
      const pick = (name) => { items.forEach(li => li.classList.remove('is-selected')); items.find(x => x.textContent === name).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
      const role = (label) => [...dlg.querySelectorAll('.sm-role')].find(r => r.querySelector('.sm-btn').textContent === label);
      pick('cls'); role('Stratification Columns').querySelector('.sm-btn').click();
      const opts = Object.fromEntries([...dlg.querySelectorAll('.sm-launch-opts label')].map(l => [[...l.childNodes].find(x => x.nodeType === 3).textContent.trim(), l.querySelector('input, select')]));
      opts['Validation Column Type'].value = 'kfold'; opts['Number of Folds'].value = '5'; opts['Random Seed'].value = '8'; opts['New Column Name'].value = 'Fold';
      const t = SM.app.current;
      [...dlg.querySelectorAll('.sm-actions .sm-btn')].find(b => b.textContent === 'OK').click();
      for (let i = 0; i < 100 && !t.col('Fold'); i++) await new Promise(r => setTimeout(r, 100));
      const c = t.col('Fold'); const cls = t.col('cls').values;
      const per = [1, 2, 3, 4, 5].map(k => [c.values.filter((v, i) => v === k && cls[i] === 'yes').length, c.values.filter((v, i) => v === k && cls[i] === 'no').length]);
      return { type: [c.dataType, c.modelingType], order: c.valueOrder, counts: [1, 2, 3, 4, 5].map(k => c.values.filter(v => v === k).length), per, notes: c.notes };
    })()''', timeout=300)
    check('Make Validation Column ▸ K Fold, stratified by cls: a numeric nominal column of the folds 1 to 5', (r['type'], r['order']), (['numeric', 'nominal'], [1, 2, 3, 4, 5]))
    check('... 200 rows in each fold, each fold\'s share of cls within a row of the others', (r['counts'], max(q[0] for q in r['per']) - min(q[0] for q in r['per']) <= 1), ([200] * 5, True))
    check('... its notes say the platforms crossvalidate by the folds', 'crossvalidate by them' in r['notes'], True)
    rep = await page.ev(open_report_js('manymodels', {'y': ['cls'], 'x': ['x1', 'x2', 'x3', 'g'], 'validation': ['Fold']}, {'seed': '4', 'methods': ['tree', 'linear', 'knn']}), timeout=900)
    eng_f = await page.ev(engine_js({'methods': ['tree', 'linear', 'knn'], 'kfold': 0, 'repeats': 1}), timeout=600)
    note = await page.ev('[...SM.app.reports.at(-1).body.querySelectorAll(".sm-ob-note")].map(e => e.textContent).find(t => /folds of the Validation column/.test(t)) || ""')
    check('Fit Many Models with the K Fold column: crossvalidated by its 5 folds, the Crossvalidation outline, compared on it', (rep['errors'], 'Crossvalidation' in rep['outlines'], eng_f['kfold'], eng_f['fold_column'], eng_f['compare'], bool(note)),
          ([], True, 5, 'Fold', 'Crossvalidation', True))
    cvt = rows_of(await page.ev(table_under_js('Crossvalidation', 0)))
    check('... the Crossvalidation table holds the engine\'s means over the folds', max(abs(num(cvt[m['label']]['Generalized RSquare']) - m['measures']['Crossvalidation']['generalized_rsquare']) for m in eng_f['methods']) < 5.1e-5, True)
    r = await page.ev('''(async () => { const t = SM.app.tables.find(t => t.name === 'Screen');
      const v = await SM.engine.call('manymodels.validation_column', { training: 0.6, validation: 0.2, test: 0.2, strata: ['cls'], groups: ['day'], seed: '3' }, t);
      const day = t.col('day').values; const groups = {}; v.values.forEach((s, i) => { (groups[day[i]] = groups[day[i]] || new Set()).add(s); });
      return { method: v.method, whole: Object.values(groups).every(g => g.size === 1), counts: v.counts }; })()''')
    check('Make Validation Column, Stratify by Group (both kinds of column): every day whole in one set, the counts near 600, 200, 200', (r['method'].startswith('stratified by cls with the groups of day'), r['whole'], all(abs(a_ - b_) <= 8 for a_, b_ in zip(r['counts'], [600, 200, 200]))), (True, True, True))

    # ---- XGBoost, LightGBM and Ridge (their packages loaded on the way), the Two Way Interactions, the Ensemble of Selected
    rep = await page.ev(open_report_js('manymodels', {'y': ['cls'], 'x': ['x1', 'x2', 'x3', 'g'], 'validation': ['Validation']}, {'seed': '4', 'methods': ['xgboost', 'lightgbm', 'ridge', 'linear', 'tree'], 'interactions': True, 'selected': ['xgboost', 'linear', 'ridge'], 'ensemble': True}), timeout=900)
    vers = await page.ev("({ xgb: SM.engine.versions.xgboost || null, lgb: SM.engine.versions.lightgbm || null })")
    check('XGBoost and LightGBM: their packages loaded the first time they are chosen (Pyodide\'s xgboost 2.1.4, lightgbm 4.6.0)', (rep['errors'], vers), ([], {'xgb': '2.1.4', 'lgb': '4.6.0'}))
    eng_x = await page.ev(engine_js({'fn': 'manymodels.fit.xgb.lgbm', 'methods': ['xgboost', 'lightgbm', 'ridge', 'linear', 'tree'], 'kfold': 0, 'repeats': 1, 'interactions': True}), timeout=900)
    summ = rows_of(await page.ev(table_under_js('Summary Across the Models', 0)))
    check('... the Summary holds the engine\'s measures of the five methods', max(abs(num(summ[m['label']]['Validation Generalized RSquare']) - m['measures']['Validation']['generalized_rsquare']) for m in eng_x['methods']) < 5.1e-5, True)
    lin_info = next(m['info'] for m in eng_x['methods'] if m['key'] == 'linear')
    check('... Add Two Way Interactions reaches the linear methods (the products in Nominal Logistic\'s terms)', 'two-way interactions' in lin_info, True)
    ens = rows_of(await page.ev(table_under_js('Ensemble of Selected', 0)))
    eng_e = await page.ev(engine_js({'fn': 'manymodels.ensemble.xgb', 'methods': ['xgboost', 'linear', 'ridge'], 'kfold': 0, 'repeats': 1, 'interactions': True}), timeout=900)
    check('Ensemble of Selected: the average and the stacking of the selected methods, the engine\'s measures, and the methods beside them',
          (list(ens)[:2], max(abs(num(ens[q['method']]['Validation Generalized RSquare']) - q['measures']['Validation']['generalized_rsquare']) for q in eng_e['rows']) < 5.1e-5, len(ens)), (['Average of Selected', 'Stacked'], True, 5))
    wts = rows_of(await page.ev(table_under_js('Ensemble of Selected', 1)))
    check('... the stacking weights, 0 or more and adding to 1', (sorted(wts), abs(sum(num(v['Stacking Weight']) for v in wts.values()) - 1) < 2e-4), (sorted(q['method'] for q in eng_e['weights']), True))
    await page.ev(GRAPHS_JS)
    got_e, err_e = await UL.run_json(page, (await page.ev('(() => { const rep = SM.app.reports.at(-1); const h = [...rep.body.querySelectorAll(".sm-ob-head")].find(x => x.textContent.trim() === "Ensemble of Selected"); return h.parentElement.querySelector("details.sm-code code").textContent; })()')), 'wts.tolist()', "SM.app.tables.find((t) => t.name === 'Screen')")
    check('... its code runs in the page and gives the same weights', (err_e, got_e is not None and max(abs(a_ - q['weight']) for a_, q in zip(got_e, eng_e['weights'])) < 1e-9), (None, True))
    await page.ev('SM.app.closeReport(SM.app.reports.at(-1))')

    # ---- By, Redo, a project
    rep = await page.ev(open_report_js('manymodels', {'y': ['cls'], 'x': ['x1', 'x2', 'x3'], 'by': ['g']}, {'seed': '4', 'methods': ['tree', 'linear', 'nb'], 'roc': True}), timeout=600)
    check('By g: one screening per level', [o for o in rep['outlines'] if o.startswith('Fit Many Models for')], ['Fit Many Models for cls g=a', 'Fit Many Models for cls g=b', 'Fit Many Models for cls g=c'])
    r = await page.ev('''(() => { const rep = SM.app.reports.at(-1); const tbls = [...rep.body.querySelectorAll('table.sm-rt')].filter(t => t.dataset.rtKey === 'summary');
      const combined = SM.report.combineRT(tbls, 'x'); return { n: tbls.length, groups: tbls.map(t => t.dataset.group), rows: combined.nrows }; })()''')
    check('... their Summaries combine into one table', (r['n'], r['groups'], r['rows']), (3, ['g=a', 'g=b', 'g=c'], 9))
    await page.ev(pick_js('*top*', ['Profiler', 'Nominal Logistic']))
    await page.ev(pick_js('Summary Across the Models', ['Select Dominant']))
    await rerun(page)
    st = await page.ev(STATE)
    check('Redo keeps the options: ROC, the profiler, the selection', (st['options'].get('roc'), st['options'].get('profiler'), bool(st['options'].get('selected'))), (True, 'linear', True))
    r = await page.ev('''(async () => {
      const rep = SM.app.reports.at(-1); const t = rep.table;
      const j = JSON.parse(JSON.stringify({ format: 'smui-project', version: 1, tables: [{ id: t.id, ...t.toJSON() }], reports: [rep.toJSON()] }));
      SM.app.loadProject(j);
      const back = SM.app.reports[SM.app.reports.length - 1];
      await new Promise(res => { if (!back.body.classList.contains('is-running') && back.body.querySelector('.sm-ob')) res(); else back.on('done', res); });
      const heads = [...back.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3')].map(h => h.textContent);
      const cell = (r0) => { const h = [...r0.body.querySelectorAll('.sm-ob-head')].find(x => x.textContent.trim().startsWith('Summary Across')); return h.parentElement.querySelector('table.sm-rt tbody tr').textContent; };
      const out = { newTable: back.table !== t, by: back.spec.roles.by.map(id => back.table.col(id).name), opts: [back.spec.options.roc, back.spec.options.profiler, back.spec.options.methods], same: cell(back) === cell(rep),
                    heads: heads.filter(h => /Prediction Profiler|ROC Curve/.test(h)).length, errors: [...back.body.querySelectorAll('.sm-ob-error')].length };
      SM.app.closeTable(back.table);
      await new Promise(r => setTimeout(r, 100));
      const dl = [...document.querySelectorAll('.sm-dialog')].pop();
      const yes = dl && [...dl.querySelectorAll('.sm-dialog-foot .sm-btn')].find(b => b.textContent === 'Close');
      if (yes) yes.click();
      return out;
    })()''', timeout=900)
    check('a project: its own table, the By column found again', (r['newTable'], r['by']), (True, ['g']))
    check('... the options kept, the same Summary, no errors', (r['opts'], r['same'], r['heads'], r['errors']), ([True, 'linear', ['tree', 'linear', 'nb']], True, 6, 0))

    # ---- By: each group's Decision Threshold its own (JMP's By reports), under the keys Fit Many Models gives it (cut, cutLevel)
    tid3 = await page.ev("SM.app.tables.find((t) => t.name === 'Screen').col('three').id")
    rep = await page.ev(open_report_js('manymodels', {'y': ['cls'], 'x': ['x1', 'x2', 'x3'], 'by': ['g']}, {'seed': '4', 'methods': ['tree', 'linear'], 'threshold': True, 'groupMetrics': tid3}), timeout=600)
    await page.ev('''(() => { const i = SM.app.reports.at(-1).body.querySelectorAll('input[aria-label="Probability threshold"]')[1]; i.focus(); i.select(); })()''')
    for ch in '0.3':
        await page.key(ch, text=ch)
    await page.ev('(() => { window.__done = new Promise(res => SM.app.reports.at(-1).on("done", res)); return true; })()')
    await page.key('Enter', code='Enter')
    await page.ev('window.__done', timeout=300)
    r = await page.ev('''(() => { const rep = SM.app.reports.at(-1);
      const heads = [...rep.body.querySelectorAll('.sm-ob-head')].filter(h => h.querySelector('h2, h3, h4').textContent.trim() === 'Decision Threshold');
      return { caps: heads.map(h => [...h.parentElement.querySelectorAll('table.sm-rt caption')].map(c => c.textContent).filter(t => / when its probability ≥ /.test(t))),
        opts: Object.fromEntries(Object.entries(rep.spec.options).filter(([k]) => /(^|\\|)(cut|cutLevel)$/.test(k))) }; })()''')
    check('By g, the Decision Threshold: 0.3 typed in g=b\'s: every table of g=b\'s at 0.3, g=a\'s and g=c\'s still at 0.5; the option g=b\'s alone',
          ([sorted({c_.split('≥ ')[-1] for c_ in caps}) for caps in r['caps']], r['opts']), ([['0.5'], ['0.3'], ['0.5']], {'~g=b|cut': 0.3}))
    gmb = await page.ev('''(() => { const rep = SM.app.reports.at(-1);
      const heads = [...rep.body.querySelectorAll('.sm-ob-head')].filter(h => h.querySelector('h2, h3, h4').textContent.trim() === 'Group Metrics: three');
      return heads.map(h => { const rows = [...h.parentElement.querySelector('table.sm-rt').querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent.trim()));
        const j = rows[0].indexOf('Threshold'), k = rows[0].indexOf('Method'); return [[...new Set(rows.slice(1).map(q => q[k]))].length, [...new Set(rows.slice(1).map(q => q[j]))]]; }); })()''')
    check('... and each By group\'s Group Metrics (by three, each method) at its own group\'s threshold: g=b\'s at 0.3', gmb, [[2, ['0.5000']], [2, ['0.3000']], [2, ['0.5000']]])
    await page.ev('SM.app.closeReport(SM.app.reports.at(-1))')

    # ---- Group Metrics… (red triangle) of the methods the Decision Threshold compares, the Summary's selection: each method's
    # rows are predict.groups' on its probabilities; typed thresholds (real keys) and equal false positive rates by the menu;
    # its code; each method's rate charts; Save Decision Column of one method
    rep = await page.ev(open_report_js('manymodels', {'y': ['cls'], 'x': ['x1', 'x2', 'x3'], 'validation': ['Validation']}, {'seed': '4', 'methods': ['tree', 'linear', 'knn'], 'selected': ['linear', 'knn']}), timeout=900)
    await page.ev(pick_js('*top*', ['Group Metrics…'], False))
    r = await page.ev('''(async () => { const rep = SM.app.reports.at(-1); const t = rep.table;
      for (let i = 0; i < 50 && !document.querySelector('.sm-dialog'); i++) await new Promise(r => setTimeout(r, 100));
      const d = [...document.querySelectorAll('.sm-dialog')].pop(); const sel = d.querySelector('.sm-form select');
      sel.value = t.col('g').id; sel.dispatchEvent(new Event('change'));
      const done = new Promise(res => rep.on('done', res)); d.querySelector('.sm-dialog-foot .primary').click(); await done;
      return { opt: rep.spec.options.groupMetrics === t.col('g').id, errors: [...rep.body.querySelectorAll('.sm-ob-error')].map(e => e.textContent),
        outlines: [...rep.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3, .sm-ob-head h4')].map(h => h.textContent) }; })()''', timeout=600)
    check('Group Metrics… (red triangle) by g: its outline, no Decision Threshold needed', (r['opt'], r['errors'], 'Group Metrics: g' in r['outlines'], 'Decision Threshold' in r['outlines']), (True, [], True, False))
    GM = '''(async (extra) => { const rep = SM.app.reports.at(-1); const t = rep.table;
      await new Promise(res => { if (!rep.body.classList.contains('is-running')) res(); else rep.on('done', res); });
      const e = [...rep.cache.entries()].filter(([k]) => k.startsWith('manymodels.threshold')).pop(); const D = await e[1];
      const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.querySelector('h2, h3, h4').textContent.trim() === 'Group Metrics: g');
      const rows = [...h.parentElement.querySelector('table.sm-rt').querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent.trim()));
      const eng = [];
      for (const m of D.models) eng.push({ label: m.label, r: await SM.engine.call('predict.groups', { group: 'g', at: D.points.rows, actual: D.points.actual, prob: m.p, sets: D.points.set, w: D.points.w, cut: 0.5, target: 1, ...extra }, t) });
      return { rows, eng }; })'''
    GM_COLS = [('n', 'N'), ('base_rate', 'Base Rate'), ('selection_rate', 'Selection Rate'), ('accuracy', 'Accuracy'), ('auc', 'AUC'), ('fpr', 'False Positive Rate'), ('fnr', 'False Negative Rate'), ('precision', 'Precision'), ('cut', 'Threshold')]

    def near_cell(text, v):
        if v is None:
            return text in ('', '.', '—')
        if isinstance(v, str) or v == math.inf:
            return text in ('Infinity', '∞', 'inf')
        return abs(num(text) - v) <= max(5.01e-5, 1e-6 * abs(v)) if v == v else False

    def gm_ok(res):
        head_ = res['rows'][0]
        page_rows = [dict(zip(head_, q)) for q in res['rows'][1:]]
        want = [(e_['label'], q) for e_ in res['eng'] for q in e_['r']['rows']]
        return len(page_rows) == len(want) and all(pr_['Method'] == lab and pr_['g'] == q['group'] and all(near_cell(pr_[l_], q[k_]) for k_, l_ in GM_COLS) for pr_, (lab, q) in zip(page_rows, want))
    res = await page.ev(f'({GM})({{}})', timeout=600)
    check('Group Metrics of the selected methods (the logistic regression, K Nearest Neighbors): a line per method and group, each method\'s predict.groups on its own probabilities at 0.5',
          ([e_['label'] for e_ in res['eng']], gm_ok(res)), (['Nominal Logistic', 'K Nearest Neighbors'], True))
    await page.ev(pick_js('Group Metrics: g', ['Thresholds', 'Typed per Group']))
    await page.mouse('mouseMoved', 2, 2)
    await page.ev('''(() => { const i = SM.app.reports.at(-1).body.querySelector('input[aria-label="Threshold of b"]'); i.focus(); i.select(); })()''')
    for ch in '0.3':
        await page.key(ch, text=ch)
    await page.ev('(() => { window.__done = new Promise(res => SM.app.reports.at(-1).on("done", res)); return true; })()')
    await page.key('Enter', code='Enter')
    await page.ev('window.__done', timeout=300)
    res = await page.ev(f'({GM})({json.dumps({"equal": "typed", "cuts": {"b": 0.3}})})', timeout=600)
    check('... Thresholds ▸ Typed per Group, 0.3 typed for b: every method\'s b at 0.3, the others at 0.5, predict.groups\' numbers', gm_ok(res), True)
    await page.ev(pick_js('Group Metrics: g', ['Thresholds', 'Equal False Positive Rates']))
    res = await page.ev(f'({GM})({json.dumps({"equal": "fpr"})})', timeout=600)
    check('... Equal False Positive Rates: each method\'s thresholds solved for it, predict.groups\' on its probabilities', (gm_ok(res), [e_['r']['thresholds'] for e_ in res['eng']][0] != [e_['r']['thresholds'] for e_ in res['eng']][1]), (True, True))
    codes = await page.ev('''(() => { const rep = SM.app.reports.at(-1); const h = [...rep.body.querySelectorAll('.sm-ob-head')].find(x => x.querySelector('h2, h3, h4').textContent.trim() === 'Group Metrics: g');
      return [...h.parentElement.querySelectorAll('details.sm-code code')].map(c => c.textContent); })()''')
    got, err = await UL.run_json(page, codes[0] if codes else '', 'rows', "SM.app.tables.find((t) => t.name === 'Screen')")
    want_c = [(e_['label'], q) for e_ in res['eng'] for q in e_['r']['rows']]
    ok_c = got is not None and len(got) == len(want_c) and all(g_['method'] == lab and g_['group'] == q['group'] and all((g_[k_] is None and q[k_] is None) or (g_[k_] is not None and q[k_] is not None and (float(g_[k_]) == float(q[k_]) or abs(float(g_[k_]) - float(q[k_])) < 1e-9)) for k_, _ in GM_COLS) for g_, (lab, q) in zip(got, want_c))
    check('... its code (under the charts) runs in the page and gives every method\'s rows, each method\'s thresholds solved in it', (len(codes), err, ok_c), (2, None, True))
    await page.ev(GRAPHS_JS)
    await page.ev(UP.PM_JS)
    n_gm, _ = await UP.chart_blocks(page, check, 'Group Metrics of two methods, equal false positive rates', "SM.app.tables.find((t) => t.name === 'Screen')", 'SM.app.reports.at(-1)', manymodels_compare)
    check('... the false positive rates and the false negative rates of each method by group, each chart drawn from its code', n_gm, 2)
    sd = await page.ev(f'''(async () => {{ const rep = SM.app.reports.at(-1); const t = rep.table; const before = t.columns.length;
      await ({PICK})('Group Metrics: g', ['Save Decision Column', 'K Nearest Neighbors'], false, 0);
      for (let i = 0; i < 100 && !t.columns.slice(before).some(c => c.formula); i++) await new Promise(r => setTimeout(r, 100));
      return {{ made: t.columns.slice(before).map(c => ({{ name: c.name, formula: c.formula ? c.formula.expr : null, values: c.values }})), g: t.col('g').values }}; }})()''', timeout=300)
    knn_thr = res['eng'][1]['r']['thresholds']
    made = sd['made']
    prob_k = made[1]['values'] if len(made) == 3 else []
    want_d = [None if p_ is None else ('yes' if p_ >= (knn_thr.get(g_) if knn_thr.get(g_) is not None else 2) else 'no') for p_, g_ in zip(prob_k, sd['g'])]
    check('... Save Decision Column ▸ K Nearest Neighbors: that method\'s Prob[] columns saved first, then each row called by its group\'s threshold for that method',
          ([c['name'] for c in made], len(made) == 3 and made[2]['values'] == want_d),
          (['Prob[no] K Nearest Neighbors', 'Prob[yes] K Nearest Neighbors', 'Decision cls by g K Nearest Neighbors'], True))
    await page.ev('SM.app.closeReport(SM.app.reports.at(-1))')

    # ---- the graphs' matplotlib code
    await charts(page)

    # ---- (i) topics and Help
    audit = json.loads(await page.ev('JSON.stringify(KvotInfo.audit())'))
    check('every (i) has a topic', audit.get('noTopic'), [])
    check('every Help link has a target', audit.get('brokenMore'), [])
    helps = await page.ev('(() => { SM.app.showHelp("p-manymodels"); const row = document.getElementById("help-p-manymodels"); return row ? row.textContent : null; })()')
    check('Help lists the platform with the scikit-learn it uses', bool(helps) and 'sklearn.ensemble' in helps and 'Fit Many Models' in helps, True)
    topics = await page.ev('Object.keys(SM.platforms.get("manymodels").topics)')
    check('its topics', sorted(topics), sorted(['p:manymodels', 'p:manymodels:summary', 'p:manymodels:sets', 'p:manymodels:cv', 'p:manymodels:methods', 'p:manymodels:curves', 'p:manymodels:abp', 'p:manymodels:threshold', 'p:manymodels:ensemble', 'cmd:makevalidation']))

    # ---- the (i) explains every input: the launch dialog and its methods, Make Validation Column, the Decision Threshold
    d = await page.ev(info_js('dialog', "SM.app.launch('manymodels')", "dlg.querySelector('.sm-mm-launch')"))
    part = d.get('sections', {}).get('Method, K Fold Crossvalidation and the terms', [])
    check('Fit Many Models: the launch dialog\'s (i) explains every method box, the K-fold fields and the terms', (len(d.get('inputs', [])), len(part), unexplained(d, 'Method, K Fold Crossvalidation and the terms'), all(len(t) > 30 for _, t in part)), (20, 20, [], True))
    await dialog_help(page, "SM.app.launch('manymodels')", 'manymodels', 'Fit Many Models')
    mv = await page.ev(info_js('dialog', 'SM.manymodels.makeValidationColumn(SM.app);'))
    roles_mv, opts_mv = dict(mv.get('sections', {}).get('Roles', [])), dict(mv.get('sections', {}).get('Options', []))
    check('Make Validation Column: the (i) explains its three roles and nine options', (sorted(roles_mv), sorted(opts_mv), all(len(t) > 30 for t in [*roles_mv.values(), *opts_mv.values()]), mv.get('noTopic')),
          (sorted(['Stratification Columns', 'Grouping Columns', 'Cutpoint Column']), sorted(['Validation Column Type', 'Number of Folds', 'Training Set', 'Validation Set', 'Test Set', 'Balance the Training Set', 'Random Seed', 'Values', 'New Column Name']), True, []))
    thr = 'SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold)'
    s = await page.ev(info_js('slot', f"[...{thr}.body.querySelectorAll('.sm-ob-head')].find(h => h.textContent.trim() === 'Decision Threshold')", f"{thr}.body.querySelector('.sm-pred-cut')"))
    check('the Decision Threshold\'s (i) explains its box, Apply, the dashed line, the slider and a click on a curve', ([c[0] for c in s['sections'].get('The controls', [])], len(s.get('inputs', [])), unexplained(s, 'The controls')),
          (['Probability threshold', 'Apply', 'The dashed line', 'The slider', 'A click on a curve'], 2, []))
    f = await form_help(page, f"await clickPath({thr}, 'Decision Threshold', ['Set Probability Threshold…']);", [], 'Set Probability Threshold…')
    check('... its one field, with what it is for', [len(t) > 40 for _, t in (f.get('sections') or {}).get('Fields', [])], [True])
    s = await page.ev(info_js('slot', f"[...{thr}.body.querySelectorAll('.sm-ob-head')].find(h => h.textContent.trim() === 'Summary Across the Models')"))
    check('the Summary\'s (i) explains its buttons', [c[0] for c in s['sections'].get('Selecting', [])], ['Click a line', 'Select Dominant', 'Run Selected', 'Clear Selection'])

    # ---- dark theme and phone width
    await page.ev('SM.app.showTab(SM.app.tabOf(SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold)))')
    await page.ev("KVOT.setTheme ? KVOT.setTheme('dark') : document.documentElement.setAttribute('data-theme', 'dark')")
    await asyncio.sleep(3)
    st = await page.ev('''(() => { const rs = SM.app.reports.filter(r => r.platform.id === 'manymodels'); return { errors: rs.flatMap(r => [...r.body.querySelectorAll('.sm-ob-error')].map(e => e.textContent)) }; })()''')
    check('the dark theme redraws the reports without errors', st['errors'], [])
    col = await page.ev('(() => { const rep = SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold); const p = rep.plots.find(p => /^ROC /.test(p.opts.title)); return p.traces.find(t => t.name && t.name.startsWith("Decision Tree")).line.color; })()')
    check('the curves take the dark theme\'s colours', col, '#6fa3d6')
    await shot(page, 'manymodels-05-dark.png')
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 860, 'deviceScaleFactor': 1, 'mobile': True}, session=page.sid)
    await asyncio.sleep(0.8)
    await page.ev('(async () => { const rep = SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold); const d = new Promise(res => rep.on("done", res)); rep.run(); await d; })()', timeout=300)
    await asyncio.sleep(1.0)
    await page.drawn('SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold)', 1, only='p.opts.fit !== false')
    r = await page.ev('''(() => {
      const rep = SM.app.reports.find(r => r.platform.id === "manymodels" && r.spec.options.threshold);
      const body = rep.body.getBoundingClientRect();
      // the profiler's small plots keep their width (fit: false) and scroll inside its own box
      const boxes = rep.plots.filter(p => p.drawn && p.opts.fit !== false).map(p => p.box.getBoundingClientRect().right);
      return { page: document.documentElement.scrollWidth <= innerWidth + 1, plots: boxes.every(x => x <= body.right + 1), n: boxes.length,
               body: rep.body.scrollWidth <= rep.body.clientWidth + 1, scrollers: [...rep.body.querySelectorAll('.sm-mm-scroll, table.sm-rt')].some(s => s.scrollWidth > s.clientWidth + 1) };
    })()''')
    check('no horizontal page scroll at phone width', r['page'], True)
    check('the graphs fit the phone\'s width', (r['plots'], r['n'] >= 1), (True, True))
    check('wide tables scroll inside their own boxes, not the whole report', (r['body'], r['scrollers']), (True, True))
    await shot(page, 'manymodels-06-phone.png')
    check('no script errors', page.errors, [])
    await page.close()


if __name__ == '__main__':
    asyncio.run(main())
    sys.exit(check.done())
