#!/usr/bin/env python3
"""smui.html in a real browser: times of day, columns of seconds after midnight
that are shown and typed as 08:30 (a column's format Time (hh:mm) or Time
(hh:mm:ss)), from the file to the reports.

The table, with real mouse and key events: a text file with times in every
writing, and one whose times may be hours and minutes or minutes and seconds;
the line above the grid; times typed into cells, and what is no time refused;
the square that fills; copied and pasted cells; Column Info, by which a column
of seconds becomes one of times, with what the first of them is as a time, its
spec limits and its missing value codes; Find and Replace; the Data Filter;
Select Where; Recode; Make Binning Column; the formula editor and the new
formula columns; Undo; a CSV and a project saved and read again.

The reports: the moments, quantiles and bins of Distribution; the ticks of an
axis at whole hours, half hours or minutes, as many as it has room for, worked
out again after a zoom and once only; Axis Settings, its fields in times; the
hover labels; a fit's RMSE, its saved columns, and which of them are times; the
profiler's fields; the columns that Score Rows and Save Shapley Values make;
a report's table made into a data table; dialogs whose numbers are in a column's
units; contours; Graph Maker; the matplotlib code under the graphs, run in the
page's own Python, with the same axes. The dark theme and a phone.

What the numbers of the reports are is tested elsewhere: a time is a number of
seconds, and the engine computes with it as with any other. The backend's part
is in test_times.py, the functions of the page without a page in
test-formula.js, test-cells.js and test-readtext.js.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-times.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every check
passes.
"""
import asyncio
import json
import math
import os
import re
import statistics
import sys

from cdp import BASE, Checks, Hand, open_page, wait_engine
from test_charts import GRAPHS_JS, strip_show

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
META = Hand.META

HELPERS = r'''
window.G = () => SM.app.grid;
window.T = () => SM.app.current;
window.D = () => [...document.querySelectorAll('.sm-dialog')].pop() || null;
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 20000) => { const end = performance.now() + ms; for (;;) { let v = null; try { v = f(); } catch (e) { /* not yet */ } if (v || performance.now() > end) return v; await __s(25); } };
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__at = (row, col) => __mid(G().rows.querySelector(row >= T().nrows ? `.sm-newrow .sm-cell[data-c="${col}"]` : `.sm-grow[data-row="${row}"] .sm-cell[data-c="${col}"]`));
window.__grip = () => (G().blockEl.hidden || G().handle.hidden ? null : __mid(G().handle));
window.__editing = () => (G().editing ? G().editing.input.value : null);
window.__says = () => G().cellRef.textContent;
window.__toast = () => { const t = [...document.querySelectorAll('.sm-toast')].pop(); return t ? t.textContent : null; };
window.__quiet = () => document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
window.__col = (name, n = 99) => Array.from(T().col(name).values).slice(0, n).map((v) => (Number.isNaN(v) ? null : v));
window.__shown = (name, n = 99) => { const c = T().col(name); return Array.from(c.values).slice(0, n).map((v) => (v == null || Number.isNaN(v) ? null : SM.grid.cellText(c, v))); };
window.__cells = (name) => { const j = T().columns.indexOf(T().col(name)); return [...G().rows.querySelectorAll(`.sm-grow .sm-cell[data-c="${j}"]`)].map((e) => e.textContent); };
window.__format = (name) => T().col(name).format || null;
window.__steps = () => SM.app.undoStack.map((u) => u.label);
window.__menu = () => { const m = [...document.querySelectorAll('.sm-menu')].pop(); return m ? [...m.querySelectorAll(':scope > button')].map((b) => b.querySelector('.sm-label').textContent + (b.disabled ? ' (off)' : '')) : null; };
window.__choose = async (...path) => { for (const label of path) { const b = await __until(() => { const m = [...document.querySelectorAll('.sm-menu')].pop(); return m && [...m.querySelectorAll(':scope > button')].find((x) => x.querySelector('.sm-label').textContent === label); }, 3000); if (!b) return `no ${label} in ${__menu()}`; b.click(); await __s(40); } return 'ok'; };
window.__bar = async (name, ...path) => { [...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name).click(); await __s(60); return __choose(...path); };
window.__columns = (...names) => { const g = G(); g.colSel.clear(); for (const n of names) g.colSel.add(T().col(n).id); };
// a dialog's field by its label, a value put into it as by hand, its buttons
window.__field = (label, root = D()) => { const l = [...root.querySelectorAll('label')].find((x) => x.textContent.trim() === label); if (!l) return root.querySelector(`[aria-label="${label}"]`); return l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('input, select') || (l.nextElementSibling && (l.nextElementSibling.matches('input, select, textarea') ? l.nextElementSibling : l.nextElementSibling.querySelector('input, select, textarea'))); };
window.__put = (label, v, root = D()) => { const i = __field(label, root); if (!i) return `no field ${label}`; if (i.type === 'checkbox') i.checked = !!v; else i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return i.type === 'checkbox' ? i.checked : i.value; };
window.__button = (label, root = D()) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label);
window.__press = async (label, root = D()) => { const b = __button(label, root); if (!b) return `no button ${label}`; b.click(); await __s(60); return 'ok'; };
window.__away = async () => { for (let i = 0; i < 6 && D(); i++) { const b = __button('Cancel') || __button('Close'); if (!b) break; b.click(); await __s(60); } SM.ui.closeMenus(0); return !D(); };
window.__notes = () => [...D().querySelectorAll('.sm-typenote')].filter((e) => !e.hidden && e.textContent).map((e) => { const c = e.cloneNode(true); c.querySelectorAll('select').forEach((q) => q.remove()); return c.textContent; });
window.__open = async (name, text) => { __quiet(); await SM.app.openFiles([new File([text], name)]); await __until(() => SM.app.current); await __s(60); return [T().name, T().nrows, T().columns.map((c) => [c.name, c.dataType, c.format || null])]; };
window.__clip = (kind, text = null) => { const dt = new DataTransfer(); if (text != null) dt.setData('text/plain', text); G().scroller.dispatchEvent(new ClipboardEvent(kind, { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); };
window.P = () => SM.app.panels.pFilter;
// a table of ninety trips: when each started and came back, how far it was, a lap
window.__trips = () => { const r = SM.util.rng('trips'), n = 90, c = { start: [], back: [], km: [], lap: [], g: [], h: [] }, min = (s) => 60 * Math.round(s / 60);
  for (let i = 0; i < n; i++) { const km = +(2 + 8 * r.u()).toFixed(2), at = min(28800 + 14400 * r.u()); c.start.push(at); c.km.push(km); c.back.push(i === 11 ? null : min(at + 2700 * km + 900 * (i % 3) + 900 * r.normal())); c.lap.push(+(60 + 20 * r.u()).toFixed(2)); c.g.push('abc'[i % 3]); c.h.push('uv'[Math.floor(i / 3) % 2]); }
  const F = { kind: 'time', short: true }, t = new SM.Table({ name: 'Trips', columns: [{ name: 'start', values: c.start, format: F }, { name: 'back', values: c.back, format: F }, { name: 'km', values: c.km }, { name: 'lap', values: c.lap, format: { kind: 'time', digits: 2 } }, { name: 'g', dataType: 'character', values: c.g }, { name: 'h', dataType: 'character', values: c.h }] });
  SM.app.addTable(t); window.TRIPS = t; return t.nrows; };
// a report on it (R), ready; its outlines, their tables, their menus, its graphs
window.__done = async (rep) => { await __until(() => rep.body.querySelector('.sm-ob, .sm-ob-error') && !rep.body.classList.contains('is-running'), 120000); await __s(50); };
window.__report = async (id, roles, options = {}, effects = null) => { const t = TRIPS, ids = {}; if (window.R) SM.app.closeReport(R); SM.app.showTab(SM.app.tabOf(t)); for (const k in roles) ids[k] = roles[k].map((n) => t.col(n).id);
  const spec = { roles: ids, options }; if (effects) spec.effects = effects.map((n) => { const q = n.split('*'); return { cols: q.map((c) => t.col(c).id), names: q, nest: [], nestNames: [], random: false }; });
  const rep = SM.app.openReport(SM.platforms.get(id), spec, t); window.R = rep; await new Promise((ok) => { rep.on('done', ok); }); await __done(rep); await __gr.drawAll(rep); return [...rep.body.querySelectorAll('.sm-ob-error, .sm-ob-warn')].map((e) => e.textContent); };
window.__id = (name) => TRIPS.col(name).id;
window.__ob = (title, n = 0) => [...R.body.querySelectorAll('.sm-ob')].filter((q) => q._outline && q._outline.titleEl.textContent === title)[n] || null;
window.__rows = (title, n = 0) => { const o = __ob(title, n); return o ? [...o.querySelectorAll('table')].map((t) => [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/[▲▼]/g, '').trim()))) : null; };
window.__do = async (title, ...path) => { const o = __ob(title); if (!o) return `no outline ${title}`; let items = o._outline.menuItems(), it = null; for (const l of path) { it = (items || []).find((q) => q && q.label === l); if (!it) return `no ${l} among ${(items || []).map((q) => q && q.label).join(', ')}`; if (it.submenu) items = typeof it.submenu === 'function' ? it.submenu() : it.submenu; } it.action(); await __s(60); await __done(R); return 'ok'; };
window.__added = async (n, more = 1) => { await __until(() => TRIPS.columns.length >= n + more, 60000); return TRIPS.columns.slice(n).map((c) => [c.name, c.format || null, SM.grid.cellText(c, c.values[0])]); };
Object.defineProperty(window, 'GM', { configurable: true, get: () => SM.platforms.get('graphmaker').builder(window.R) });
window.__gm = async (zones, elements, props = {}) => { await GM.update((S) => { for (const k of Object.keys(S.zones)) S.zones[k] = []; for (const [k, names] of Object.entries(zones)) S.zones[k] = names.map((n) => ({ id: __id(n), name: n })); S.auto = false; S.elements = []; }, { user: true }); await GM.idle(); await GM.elements(elements);
  for (const [type, kv] of Object.entries(props)) for (const [k, v] of Object.entries(kv)) await GM.prop(type, k, v); await GM.idle(); const p = GM.plot(); await __until(() => p.drawn && p.box._fullLayout); await __s(200); window.__p = GM.plot(); return [...R.body.querySelectorAll('.sm-ob-error, .sm-ob-warn')].map((e) => e.textContent); };
window.__plot = (title) => R.plots.find((q) => q.opts.title === title) || null;
// an axis as it is drawn: its ticks in view, whether two of their texts lie over one another, and the hover text of a point
window.__ticks = (p, name) => { const A = p.box._fullLayout[name], [lo, hi] = A.range.slice().sort((a, b) => a - b); return (A._vals || []).filter((v) => v.x >= lo - 1e-9 && v.x <= hi + 1e-9).map((v) => [A.type === 'log' ? +(10 ** v.x).toPrecision(9) : v.x, v.text]); };
window.__over = (p, name) => { const short = name.replace('axis', ''), b = [...p.box.querySelectorAll(`.${short}tick text`)].map((t) => t.getBoundingClientRect()).filter((q) => q.width).sort((u, v) => (name[0] === 'x' ? u.left - v.left : u.top - v.top)); return b.some((q, i) => i && (name[0] === 'x' ? q.left < b[i - 1].right + 1 : q.top < b[i - 1].bottom - 2)); };
window.__calm = async (p, act) => { let n = 0; const count = () => { n++; }; p.box.on('plotly_relayout', count); await act(); let at = n, calm = 0; for (let i = 0; i < 160 && calm < 8; i++) { await __s(20); if (n === at) calm++; else { calm = 0; at = n; } } p.box.removeListener('plotly_relayout', count); return { n, calm: calm >= 8 }; };
window.__zoom = async (p, name, lo, hi) => { const q = await __calm(p, () => Plotly.relayout(p.box, { [`${name}.range[0]`]: lo, [`${name}.range[1]`]: hi })); return [__ticks(p, name).map((t) => t[1]), q.calm && q.n <= 2, __over(p, name)]; };
window.__hover = async (p, curve, point) => { p.box.scrollIntoView({ block: 'center' }); Plotly.Fx.hover(p.box, [{ curveNumber: curve, pointNumber: point }]); await __s(120); const out = [...p.box.querySelectorAll('.hoverlayer text')].map((t) => [...t.querySelectorAll('tspan')].map((q) => q.textContent).join(' | ') || t.textContent).filter(Boolean); Plotly.Fx.unhover(p.box); return out; };
window.__code = (p) => { const n = p.box.nextElementSibling; return n && n.matches('details.sm-code, .sm-code-box') ? n.querySelector('code').textContent : null; };
'''

# visits.csv: the times by hand
VISITS = '''who;arrival;start;lap;wait;half;gone;n
Anna;08:30;08:31:15;00:01:12,25;1:10;8:30 am;25:30:00;1
Bo;09:05;09:05:00;00:00:58,5;2:30;1:05 pm;-00:30:00;2
Cecilia;;10:00:10;00:01:00;0:45;;00:00:00;3
David;13:45;13:59:59;00:02:00,125;8:05;12:00 am;100:00:00;4
Eva;23:59;24:00:00;;3:00;12:15 pm;48:00:01;5
Fred;00:00;00:00:07;00:00:09;4:20;11:59 pm;07:07:07;6
'''
ARRIVAL = [30600, 32700, None, 49500, 86340, 0]


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.25)
        await page.shot(os.path.join(SHOTS, name))


async def js(page, body, label=None, timeout=180):
    """Run an async function body in the page; an exception fails the check."""
    r = await page.ev(f'(async () => {{ {body} }})()', timeout=timeout)
    if isinstance(r, str) and r.startswith('EXCEPTION'):
        check(label or 'page code ran', r, None)
        return None
    return r


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.importer && SM.formula)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS)


async def the_table(page, hand):
    ev = page.ev
    says = lambda: ev('__says()')
    col = lambda name: ev(f'__col("{name}")')
    undo = lambda: hand.key('z', META, code='KeyZ')

    async def cell(row, name, n=1, mods=0):
        await hand.click(await ev(f'__until(() => __at({row}, T().columns.indexOf(T().col("{name}"))), 5000)'), mods, n=n)

    # ---- a file ----------------------------------------------------------------------------------------------
    r = await ev(f'__open("visits.csv", {json.dumps(VISITS)})')
    SHORT = {'kind': 'time', 'short': True}
    check('a text file with times: a column is one of times, in the writing it has there', r,
          ['visits', 6, [['who', 'character', None], ['arrival', 'numeric', SHORT], ['start', 'numeric', {'kind': 'time', 'digits': 0}], ['lap', 'numeric', {'kind': 'time', 'digits': 3}],
                         ['wait', 'character', None], ['half', 'numeric', SHORT], ['gone', 'numeric', {'kind': 'time', 'digits': 0}], ['n', 'numeric', None]]])
    check('... stored as seconds after midnight', [await col('arrival'), await col('start')], [ARRIVAL, [30675, 32700, 36010, 50399, 86400, 7]])
    check('... with their decimals, after a comma; a time by am and pm; lengths of time past 24 hours and before midnight', [await col('lap'), await col('half'), await col('gone')],
          [[72.25, 58.5, 60, 120.125, None, 9], [30600, 47100, None, 0, 44100, 86340], [91800, -1800, 0, 360000, 172801, 25627]])
    check('... and shown so by the grid', [await ev(f'__cells("{c}")') for c in ('arrival', 'lap', 'half', 'gone')],
          [['08:30', '09:05', '•', '13:45', '23:59', '00:00'], ['00:01:12.250', '00:00:58.500', '00:01:00.000', '00:02:00.125', '•', '00:00:09.000'],
           ['08:30', '13:05', '•', '00:00', '12:15', '23:59'], ['25:30:00', '−00:30:00', '00:00:00', '100:00:00', '48:00:01', '07:07:07']])
    said = await ev('__toast()')
    check('... 1:10 may be hours and minutes or minutes and seconds: it stays text, and that is said', 'wait: 1:10 can be read as hours and minutes or as minutes and seconds, so it stays text (Cols > Column Info makes times of it)' in (said or ''), True)
    await shot(page, 'times-01-table.png')

    # ---- the line above the grid --------------------------------------------------------------------------------
    await cell(1, 'arrival')
    a = await says()
    await cell(4, 'arrival', mods=Hand.SHIFT)
    check('a cell and a block of times above the grid: the mean to the second', [a, await says()], ['row 2, arrival: 09:05', '4 rows × 1 column: N 3, 1 missing, mean 15:36:20, sum 46:49, min 09:05, max 23:59'])

    # ---- typing ------------------------------------------------------------------------------------------------
    await cell(2, 'arrival')
    await hand.type('9:15')
    await hand.key('Enter')
    check('9:15 typed', [(await col('arrival'))[2], (await ev('__shown("arrival")'))[2]], [33300, '09:15'])
    out = []
    for text in ('9:15 pm', '10:20:30', '7:5', '34000', '25:10', 'noon'):
        await cell(2, 'arrival')
        await ev('__quiet()')
        await hand.type(text)
        await hand.key('Enter')
        out.append([text, (await col('arrival'))[2], (await ev('__shown("arrival")'))[2], bool(await ev('__toast()'))])
    check('... 9:15 pm and the seconds are taken; what is no time of day leaves the cell as it was, and is told of', out,
          [['9:15 pm', 76500, '21:15', False], ['10:20:30', 37230, '10:20', False], ['7:5', 37230, '10:20', True], ['34000', 37230, '10:20', True], ['25:10', 37230, '10:20', True], ['noon', 37230, '10:20', True]])
    check('... in what words', await ev('__toast()'), '“noon” is no time of day: arrival is as it was. Write 08:30, or with the seconds 08:30:00.')
    await cell(2, 'arrival', 2)
    e = await ev('__editing()')
    await hand.key('Escape')
    await cell(0, 'arrival', 2)
    f = await ev('__editing()')
    await hand.key('Escape')
    check('a cell\'s editor opens with the seconds that hh:mm leaves out, and with hh:mm where there are none', [e, f], ['10:20:30', '08:30'])
    for _ in range(3):
        await undo()
    check('Undo, thrice: the cell is empty again', (await col('arrival'))[2], None)
    await ev("(() => { const t = T(); t.addColumn({ name: 'new', values: [] }); })()")
    await cell(0, 'new')
    await hand.type('08:30')
    await hand.key('Enter')
    await hand.type('8:45')
    await hand.key('Enter')
    check('a column with nothing in it becomes one of times when a time is typed first', [await ev('__format("new")'), (await col('new'))[:3]], [SHORT, [30600, 31500, None]])
    await cell(0, 'new')
    await cell(1, 'new', mods=Hand.SHIFT)
    grip = await ev('__grip()')
    to = await ev('__at(5, T().columns.length - 1)')
    await hand.drag(grip, to)
    await asyncio.sleep(0.1)
    check('the square at the block\'s corner goes on with them, a quarter of an hour at a time', await ev('__shown("new")'), ['08:30', '08:45', '09:00', '09:15', '09:30', '09:45'])

    # ---- copied and pasted cells ----------------------------------------------------------------------------------
    await cell(0, 'arrival')
    await cell(2, 'start', mods=Hand.SHIFT)
    text = await ev("__clip('copy')")
    check('copied: whole times, always with the seconds', text.rstrip('\n').split('\n'), ['08:30:00\t08:31:15', '09:05:00\t09:05:00', '\t10:00:10'])
    await cell(0, 'gone')
    await ev("__clip('paste', '7:15\\n8:00 pm\\n30:00:00\\n')")
    await asyncio.sleep(0.1)
    check('pasted: read as typed', (await col('gone'))[:4], [26100, 72000, 108000, 360000])
    await undo()

    # ---- Find and Replace ----------------------------------------------------------------------------------------------
    r = await js(page, r'''
      G().colSel.clear(); const f = SM.find.open(G(), { replace: true }), out = [], ready = () => __until(() => f.q === f.input.value && f._fresh() && !f.stale);
      const look = async (q, put) => { __quiet(); f.input.value = q; f.withInput.value = put; f.scan(); await ready(); out.push(f.count.textContent.replace(/,.*/, '')); f.allBtn.click(); await ready(); out.push(__toast()); };
      await look('09:05', '9:15'); out.push(__shown('arrival'), __shown('start')); await look(':31', ':71'); out.push(__shown('start')[0]); f.close(); return out;''', 'Find and Replace')
    if r:
        check('Find finds a time as the grid writes it; Replace All: what a cell becomes is read as a time typed there', [r[0].split()[-2:], r[1], r[2][1], r[3][1]], [['2', 'cells'], 'Replaced in 2 cells', '09:15', '09:15:00'])
        check('... what would be no time leaves the cell as it was, and is told of', r[4:], ['1 of 1 cell', 'Nothing replaced. Left as they are: 1 cell that would hold no time', '08:31:15'])
    await cell(0, 'arrival')
    await undo()
    check('... and undone in one step', [await col('arrival'), (await col('start'))[1]], [ARRIVAL, 32700])

    # ---- Column Info ------------------------------------------------------------------------------------------------
    await ev('(async () => { SM.app.columnInfo(T().col("wait")); await __until(D); })()')
    r = [await ev('__put("Data type", "numeric")'), await ev('__notes()')]
    ask = await ev("(() => { const s = [...D().querySelectorAll('select')].find((q) => [...q.options].some((o) => o.value === 'ms')); return s ? [...s.options].map((o) => o.textContent) : null; })()")
    check('Column Info: texts of two readings made numeric ask which', [r[1], ask], [['1:10 can be read in two ways. It is:'], ['Choose…', 'hours and minutes', 'minutes and seconds']])
    await ev("(() => { const s = [...D().querySelectorAll('select')].find((q) => [...q.options].some((o) => o.value === 'ms')); s.value = 'ms'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    n = await ev('__notes()')
    await ev('__press("OK")')
    check('... as minutes and seconds', [n[-1:], await col('wait'), await ev('__shown("wait", 2)')], [['6 of 6 cells are times.'], [70, 150, 45, 485, 180, 260], ['00:01:10', '00:02:30']])
    await ev('(async () => { T().setValues(T().col("n").id, [30600, 32700, 36000, 49500, 86340, 0]); SM.app.columnInfo(T().col("n")); await __until(D); })()')
    look = "[...D().querySelectorAll('select')].find((q) => [...q.options].some((o) => o.value === 'clock'))"
    formats = await ev(f'[...{look}.options].map((o) => o.textContent)')
    r = []
    for v in ('clock', 'time', 'date', 'fixed', 'best'):
        await ev(f"(() => {{ const s = {look}; s.value = '{v}'; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
        r.append([v, await ev('__notes()'), await ev('__field("Decimals").disabled')])
    check('the formats of a number', formats, ['Best', 'Fixed decimals', 'Percent', 'Date (yyyy-mm-dd)', 'Date and time', 'Time (hh:mm)', 'Time (hh:mm:ss)'])
    check('... what the first number is as a time, or as a date, before OK; decimals only where they count', r,
          [['clock', ['A time is a number of seconds after midnight: the first here, 30600, is shown as 08:30.'], True],
           ['time', ['A time is a number of seconds after midnight: the first here, 30600, is shown as 08:30:00.'], False],
           ['date', ['A date is a number of milliseconds since 1970: the first here, 30600, is shown as 1970-01-01.'], True], ['fixed', [], False], ['best', [], True]])
    await ev(f"(() => {{ const s = {look}; s.value = 'clock'; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    await shot(page, 'times-02-column-info.png')
    await ev('__press("OK")')
    check('... and the column is one of times', [await ev('__shown("n")'), await col('n')], [['08:30', '09:05', '10:00', '13:45', '23:59', '00:00'], [30600, 32700, 36000, 49500, 86340, 0]])
    await ev('(async () => { SM.app.columnInfo(T().col("arrival")); await __until(D); })()')
    r = [await ev('__put("LSL", "8:00")'), await ev('__put("USL", "61200")'), await ev('__press("OK")'), await ev('D() && D().textContent.includes("Spec Limits: “61200” is not a time (write 08:30, or 08:30:00).")')]
    r += [await ev('__put("USL", "17:00:30")'), await ev('__put("Missing value codes of arrival", "00:00")'), await ev('__press("OK")'), await ev('!!D()'), await ev('T().col("arrival").specLimits'), await ev('T().col("arrival").missingCodes')]
    check('spec limits and missing value codes are typed as times, and a number is refused', r[3:], [True, '17:00:30', '00:00', 'ok', False, {'lsl': 28800, 'target': None, 'usl': 61230}, [0]])
    await ev('(async () => { SM.app.columnInfo(T().col("arrival")); await __until(D); })()')
    check('... and shown so again', await ev('[__field("LSL").value, __field("USL").value, __field("Missing value codes of arrival").value]'), ['08:00', '17:00:30', '00:00'])
    await ev('__put("Missing value codes of arrival", "")')
    await ev('__press("OK")')
    check('... a missing value code taken away again leaves the values in their order', await ev('T().levels(T().col("arrival")).map((v) => SM.grid.cellText(T().col("arrival"), v))'), ['00:00', '08:30', '09:05', '13:45', '23:59'])
    await ev("(async () => { T().addColumn({ name: 'when', values: [Date.UTC(2025, 2, 1, 8, 30), Date.UTC(2025, 2, 2, 17, 45, 30)], format: { kind: 'datetime' } }); SM.app.columnInfo(T().col('when')); await __until(D); })()")
    await ev(f"(() => {{ const s = {look}; s.value = 'clock'; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    n = await ev('__notes()')
    await ev('__away()')
    check('a date is no time of day: the way to one is told', n, ['A date holds the milliseconds since 1970, a time the seconds after midnight. The time of day of these dates is a column of its own: Cols > New Column, with the formula Time Of Day(:when).'])

    # ---- formulas ------------------------------------------------------------------------------------------------------
    await ev('__columns("when")')
    r = [await ev("__bar('Cols', 'New Formula Column', 'Date Time', 'Time of Day')")]
    await ev('__until(() => T().columns.some((c) => c.formula))')
    r.append(await ev("(() => { const c = T().columns.find((q) => q.formula); return [c.formula.expr, c.format, SM.grid.cellText(c, c.values[0]), SM.grid.cellText(c, c.values[1])]; })()"))
    check('New Formula Column > Time of Day, of dates', r, ['ok', ['Time Of Day(:when)', {'kind': 'time', 'digits': 0}, '08:30:00', '17:45:30']])
    await ev('__columns("arrival")')
    r = [await ev("__bar('Cols', 'New Formula Column', 'Date Time')"), await ev('__menu()')]
    await ev('SM.ui.closeMenus(0)')
    check('... of times: the hour, the minute and the hours with decimals, no parts of a date', [r[0], [x for x in r[1] or [] if '(off)' not in x]], ['ok', ['Hour', 'Minute', 'Decimal Hours']])
    await ev('__columns("who")')
    r = await js(page, r'''
      T().addColumn({ name: 'calc', values: [] }); __columns('calc'); await __bar('Cols', 'Formula…'); await __until(D);
      const ta = D().querySelector('textarea'), out = [];
      const see = async (expr) => { ta.value = expr; ta.dispatchEvent(new Event('input', { bubbles: true })); await __s(450); const tds = [...D().querySelectorAll('table td:last-child')].slice(0, 3).map((e) => e.textContent); const bad = [...D().querySelectorAll('.is-error, .sm-launch-msg, [class*=error]')].map((e) => e.textContent).filter(Boolean)[0]; out.push([expr, bad || tds]); };
      for (const e of [':start - :arrival', ':arrival + In Minutes(90)', 'Hour(:start)', 'Mean(:arrival, :start)', ':arrival > Time HMS(9, 0)', ':arrival > Date DMY(1, 3, 2025)']) await see(e);
      ta.value = ':start - :arrival'; ta.dispatchEvent(new Event('input', { bubbles: true })); await __s(300);
      await __press('OK'); return [out, __format('calc'), __shown('calc')];''', 'the formula editor')
    if r:
        check('the formula editor\'s preview: a time less a time, a time and some minutes, a mean of two', r[0][:4],
              [[':start - :arrival', ['00:01:15', '00:00:00', '•']], [':arrival + In Minutes(90)', ['10:00', '10:35', '•']], ['Hour(:start)', ['8', '9', '10']], ['Mean(:arrival, :start)', ['08:30:37.5', '09:05:00.0', '10:00:10.0']]])
        check('... a time compared with another; with a date it is not', [r[0][4][1], str(r[0][5][1]).startswith('Not a formula yet: “>” takes dates or times of day, not both; Time Of Day( ) gives the time of a date')], [['0', '1', '•'], True])
        check('... and its column is one of times', r[1:], [{'kind': 'time', 'digits': 0}, ['00:01:15', '00:00:00', None, '00:14:59', '00:01:00', '00:00:07']])

    # ---- the commands on cells -----------------------------------------------------------------------------------------
    r = await js(page, r'''
      const t = T(); __columns(); t.clearRowStates && t.clearRowStates();
      const go = async (col, op, v) => { __bar('Rows', 'Row Selection', 'Select Where…'); await __until(D); __put('Column', t.col(col).id); __put('Condition', op); __put('Value', v); await __press('OK'); const said = D() ? D().querySelector('.sm-launch-msg').textContent : null; const got = t.rowsWith('selected').slice(); if (D()) await __away(); return said || got; };
      return [await go('arrival', 'ge', '9:05'), await go('start', 'lt', '09:05:01'), await go('arrival', 'eq', '32700'), await go('arrival', 'gt', '')];''', 'Select Where')
    check('Rows > Select Where: the value is a time; a number is none, and says so', r, [[1, 3, 4], [0, 1, 5], '“32700” is not a time (write 08:30, or 08:30:00).', 'arrival is compared with a value: type one.'])
    r = await js(page, r'''
      const out = []; await __bar('Rows', 'Data Filter'); await __until(() => !P().hidden);
      const add = async (n) => { __button('Add Filter Columns', P()).click(); await __s(60); const b = [...document.querySelectorAll('.sm-menu button')].find((q) => q.querySelector('.sm-label').textContent === n); if (b) b.click(); else out.push(`no ${n}`); await __s(60); };
      const limit = (label) => P().querySelector(`input[aria-label="${label}"]`);
      const type = async (label, v) => { const i = limit(label); i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); i.blur(); await __s(60); };
      const count = () => P().querySelector('.sm-filter-count').textContent, says = () => [...P().querySelectorAll('.sm-filter-says')].map((e) => e.textContent).filter(Boolean);
      const add1 = [...P().querySelectorAll('button')].map((b) => b.textContent.trim()); out.push(add1.length > 0);
      P().querySelector('button') && null;
      const b0 = [...P().querySelectorAll('button')].find((q) => q.textContent.startsWith('Add Filter Columns')); b0.click(); await __s(80);
      [...document.querySelectorAll('.sm-menu button')].find((q) => q.querySelector('.sm-label').textContent === 'arrival').click(); await __s(80);
      out.push([limit('arrival from').placeholder, limit('arrival to').placeholder, P().querySelector('.sm-filter-range ~ .sm-ob-note').textContent, limit('arrival from').getAttribute('inputmode')]);
      await type('arrival from', '9:00'); await type('arrival to', '14:00'); out.push([limit('arrival from').value, limit('arrival to').value, count(), T().rowsWith('selected').slice()]);
      await type('arrival to', '50000'); out.push([says(), count()]);
      return out;''', 'the Data Filter')
    if r:
        check('the Data Filter: a range of times', r[1:3], [['00:00', '23:59', 'The data run from 00:00 to 23:59; empty means no limit.', None], [['09:00', '14:00', '2 matching rows of 6', [1, 3]]][0]])
        check('... a number is no limit of it', r[3], [['“50000” is no time: write 08:30, or 08:30:00. The filter is as it was.'], '2 matching rows of 6'])
    await shot(page, 'times-03-filter.png')
    await js(page, "await __bar('Rows', 'Data Filter'); T().select([], 'replace');")
    r = await js(page, r'''
      __columns('arrival'); await __bar('Cols', 'Recode…'); await __until(D);
      const inputs = [...D().querySelectorAll('input[aria-label^="New value for"]')]; const olds = inputs.map((i) => i.getAttribute('aria-label').slice(14));
      const set = (i, v) => { inputs[i].value = v; inputs[i].dispatchEvent(new Event('input', { bubbles: true })); inputs[i].dispatchEvent(new Event('change', { bubbles: true })); };
      set(0, '24:00'); set(2, '9:00'); const n0 = T().columns.length; await __press('Recode'); await __until(() => T().columns.length > n0 || (D() && D().querySelector('.sm-launch-msg, .is-error')));
      const c = T().columns.find((q) => q.name === 'arrival 2'); return [olds, c ? [c.format, __shown('arrival 2'), c.formula && c.formula.expr] : D() && D().textContent.slice(0, 200)];''', 'Recode')
    if r:
        check('Recode: the old values as times, the new ones typed so', [r[0], r[1][:2]], [['00:00', '08:30', '09:05', '13:45', '23:59', 'missing'], [{'kind': 'time', 'short': True}, ['08:30', '09:00', None, '13:45', '23:59', '24:00']]])
    r = await js(page, r'''
      __columns('arrival'); await __bar('Cols', 'Utilities', 'Make Binning Column…'); await __until(D);
      const holders = ['Bin width (equal width; empty: rounded automatically)', 'First cut point (equal width; optional)'].map((l) => __field(l).placeholder);
      __put('Bin width (equal width; empty: rounded automatically)', '8:00'); __put('First cut point (equal width; optional)', '0:00'); const n0 = T().columns.length; await __press('OK'); await __until(() => T().columns.length > n0);
      const c = T().columns.find((q) => /Binned/.test(q.name)); return [holders, c.name, __col(c.name), c.valueOrder];''', 'Make Binning Column')
    check('Make Binning Column: the width and the first cut typed as times, the bins named by them', r,
          [['hh:mm', 'hh:mm'], 'arrival Binned', ['08:00 - 16:00', '08:00 - 16:00', None, '08:00 - 16:00', '16:00 - 23:59', '00:00 - 08:00'], ['00:00 - 08:00', '08:00 - 16:00', '16:00 - 23:59']])

    # ---- saved and read again ---------------------------------------------------------------------------------------------
    r = await js(page, r'''
      const names = ['arrival', 'start', 'lap', 'wait', 'half', 'gone', 'new'], t = T(), csv = SM.io.toCsv(t), lines = csv.trim().split(/\r?\n/).map((l) => l.split(',')), out = [names.map((n) => lines[1][lines[0].indexOf(n)]), names.map((n) => lines[2][lines[0].indexOf(n)])];
      const was = names.map((n) => JSON.stringify(__col(n)));
      await __open('again.csv', csv); out.push(names.map((n, i) => JSON.stringify(__col(n)) === was[i] && SM.util.isTime(__format(n))));
      const u = SM.Table.fromJSON(JSON.parse(JSON.stringify(t.toJSON()))); out.push(names.every((n) => JSON.stringify(u.col(n).format) === JSON.stringify(t.col(n).format) && JSON.stringify([...u.col(n).values]) === JSON.stringify([...t.col(n).values])));
      SM.app.closeTable(T()); SM.app.showTab(SM.app.tabOf(t)); return out;''', 'saved and read again')
    if r:
        check('File > Export CSV: whole times, always with the seconds', r[:2],
              [['08:30:00', '08:31:15', '00:01:12.25', '00:01:10', '08:30:00', '25:30:00', '08:30:00'], ['09:05:00', '09:05:00', '00:00:58.5', '00:02:30', '13:05:00', '-00:30:00', '08:45:00']])
        check('... read again: the same numbers, times again; and so from a saved project', r[2:], [[True] * 7, True])


def stat(v):
    """A statistic of times that are shown as hh:mm, by hand: to the second, below 100 seconds to three digits."""
    a = abs(v)
    d = 0 if a >= 100 or a == 0 else 2 - math.floor(math.log10(a))
    x = round(a, d)
    hours, rest = divmod(x, 3600)
    minutes, sec = divmod(rest, 60)
    tail = '' if sec < 1e-9 else f':{sec:0{d + 3 if d else 2}.{d}f}'
    if '.' in tail:
        tail = tail.rstrip('0').rstrip('.')
    return f"{'−' if v < 0 and x > 0 else ''}{int(hours):02d}:{int(minutes):02d}{tail}"


def seconds(text):
    m = re.fullmatch(r'([−-]?)(\d+):(\d\d)(?::(\d\d(?:\.\d+)?))?', text or '')
    return None if m is None else (-1 if m[1] else 1) * (3600 * int(m[2]) + 60 * int(m[3]) + float(m[4] or 0))


def right(ticks):
    """Whether the ticks [value, text] are times that say where they stand, evenly spaced; and their step."""
    at = [v for v, _ in ticks]
    steps = {round(b - a, 6) for a, b in zip(at, at[1:])}
    return bool(ticks) and all(seconds(t) is not None and abs(seconds(t) - v) < 1e-6 for v, t in ticks) and len(steps) <= 1, steps.pop() if len(steps) == 1 else None


async def the_reports(page, hand):
    ev = page.ev
    check('a table of ninety trips', await ev('__trips()'), 90)
    start, back, km = await ev('__col("start", 999)'), await ev('__col("back", 999)'), await ev('__col("km", 999)')
    got = [(x, y, k) for x, y, k in zip(start, back, km) if y is not None]
    ys = [y for _, y, _ in got]

    # ---- Distribution ------------------------------------------------------------------------------------------------
    check('Distribution of the times they came back', await ev("__report('distribution', { y: ['back'] })"), [])
    rows = await ev("__rows('Summary Statistics')")
    said = {q[0]: q[1] for q in (rows or [[]])[0]}
    m, sd, n = statistics.fmean(ys), statistics.stdev(ys), len(ys)
    check('... its moments are times, to the second', [said.get(k) for k in ('Mean', 'Std Dev', 'Std Err Mean', 'N')], [stat(m), stat(sd), stat(sd / math.sqrt(n)), str(n)])
    rows = await ev("__rows('Quantiles')")
    q = {x[0].rstrip('%') if x[0] else x[1]: x[-1] for x in (rows or [[]])[0]}
    check('... its quantiles too', [q.get('100.0'), q.get('0.0'), seconds(q.get('50.0')) == statistics.median(ys)], [stat(max(ys)), stat(min(ys)), True])
    r = await js(page, r"""
      const p = R.plots[0], name = Object.keys(p.clock || {})[0]; window.__h = [p, name]; const H = p.box._fullData.find((t) => /bar|histogram/.test(t.type));
      return [name, __ticks(p, name), __over(p, name), H && [...new Set([].concat(H.width || []).map((v) => Math.round(v)))], H && (name[0] === 'y' ? H.y : H.x).slice(0, 2)];""", 'the histogram')
    if r:
        ok, step = right(r[1])
        check('the histogram\'s axis: times at whole hours, half or quarter hours, none over another', [ok, step in (900, 1800, 3600, 7200, 10800), len(r[1]) >= 3, r[2]], [True, True, True, False])
    zooms = [(36000, 57600), (43200, 45000), (43200, 43320), (43200, 43203), (0, 400000)]
    r = [await ev(f'__zoom(...__h, {a}, {b})') for a, b in zooms]
    steps = [right([[seconds(t), t] for t in q[0]]) for q in r]
    check('zoomed in, new ticks: whole hours, minutes, seconds, halves of a second, and days for a long view', [[ok, step in within] for (ok, step), within in zip(steps, ((1800, 3600, 7200), (120, 300, 600), (10, 15, 30), (0.2, 0.5, 1), (86400,)))], [[True, True]] * 5)
    check('... worked out once for each view, and none of them over another', [[q[1], q[2]] for q in r], [[True, False]] * 5)
    await js(page, "const [p, name] = __h; await Plotly.relayout(p.box, { [`${name}.autorange`]: true }); await __s(100);")
    r = await js(page, r"""
      const p = __h[0], w0 = p.box._fullLayout.width, most = []; let bad = 0;
      for (let w = 220; w <= 620; w += 8) { const q = await __calm(p, () => Plotly.relayout(p.box, { width: w })); most.push(q.n); if (!q.calm || __over(p, __h[1])) bad++; }
      await Plotly.relayout(p.box, { width: w0 }); return [Math.max(...most), bad];""", 'widths')
    check('at every width of the graph: the ticks come to rest, worked out once, and none lies over another', r and [r[0] <= 2, r[1]], [True, 0])

    # ---- Axis Settings ---------------------------------------------------------------------------------------------------
    check('Bivariate Analysis of two columns of times', await ev("__report('bivariate', { y: ['back'], x: ['start'] })"), [])
    r = await js(page, r"""
      const p = R.plots[0]; window.__p = p; await __until(() => p.drawn); const d0 = [__ticks(p, 'xaxis'), __ticks(p, 'yaxis'), __over(p, 'xaxis'), __over(p, 'yaxis')];
      SM.axis.open(p, 'xaxis'); await __until(D); const f = (k) => D().querySelector(`[data-ax="${k}"]`), put = (k, v) => { f(k).value = v; f(k).dispatchEvent(new Event('change', { bubbles: true })); };
      const hints = [f('min').placeholder, f('max').placeholder, f('min').getAttribute('inputmode')];
      put('min', '28000'); await __press('OK'); const refused = D() && [...D().querySelectorAll('.sm-launch-msg, [role=alert]')].map((e) => e.textContent).filter(Boolean)[0];
      put('min', '7:30'); put('max', '12:30'); put('inc', '0:45'); __button('Add Reference Line').click(); await __s(60); put('ref', '9:10'); put('reflabel', 'opens'); await __press('OK'); await __until(() => !D(), 4000); await __done(R);
      const q = R.plots[0]; await __gr.drawAll(R); await __until(() => q.drawn && q.box._fullLayout); await __s(150); window.__p = q; const L = q.box._fullLayout;
      SM.axis.open(q, 'xaxis'); await __until(D); const again = ['min', 'max', 'inc', 'ref'].map((k) => f(k).value); await __away();
      return [d0, hints, refused, L.xaxis.range, __ticks(q, 'xaxis').map((t) => t[1]), (L.shapes || []).filter((s) => s.x0 === s.x1).map((s) => s.x0), again];""", 'Axis Settings')
    if r:
        check('both axes of the scatter plot are of times, their ticks apart', [right(r[0][0])[0], right(r[0][1])[0], r[0][2], r[0][3]], [True, True, False, False])
        check('Axis Settings: the axis\'s ends as times', [all(seconds(h) is not None for h in r[1][:2]), r[1][2]], [True, None])
        check('... a number is refused', r[2], 'Minimum: not a time (as 08:30, or 08:30:00)')
        check('... from 7:30 to 12:30 in steps of three quarters of an hour, and a line at 9:10', r[3:6], [[27000, 45000], ['07:30', '08:15', '09:00', '09:45', '10:30', '11:15', '12:00'], [33000]])
        check('... which the window shows again', r[6], ['07:30', '12:30', '00:45', '09:10'])
    await shot(page, 'times-04-axis-settings.png')

    # ---- a fit ---------------------------------------------------------------------------------------------------------
    xs = [x for x, _, _ in got]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
    left = [y - my - slope * (x - mx) for x, y in zip(xs, ys)]
    rmse = math.sqrt(sum(e * e for e in left) / (len(ys) - 2))
    check('Fit Line', await ev("__do('Bivariate Fit of back By start', 'Fit Line')"), 'ok')
    r = await ev("[__rows('Linear Fit'), __ob('Linear Fit').textContent, R.plots[0].box.textContent.includes('30000')]")
    said = {q[0]: q[1] for t in r[0] for q in t if len(q) == 2}
    check('... Root Mean Square Error and Mean of Response are times, R² is none', [said.get(k) for k in ('Root Mean Square Error', 'Mean of Response')] + [0 < float(said.get('RSquare', 'nan')) < 1], [stat(rmse), stat(my), True])
    estimates = next((t for t in r[0] if t[0][:2] == ['Term', 'Estimate']), [[], ['', '']])
    check('... its coefficients are numbers: seconds a second, and seconds at midnight', [seconds(q[1]) for q in estimates[1:]], [None, None])
    k = next(i for i, x in enumerate(got) if x[1] is not None)
    await ev("(async () => { await __gr.drawAll(R); window.__p = R.plots[0]; await __until(() => __p.drawn); })()")
    r = await ev(f'__hover(__p, 0, {k})')
    check('the hover label of a point: both of its times', r, [f'row {start.index(got[k][0]) + 1} | ({stat(got[k][0])}, {stat(got[k][1])})'])
    r = []
    for item in ('Save Predicteds', 'Save Residuals', 'Save Studentized Residuals'):
        r.append(await ev(f"__do('Linear Fit', {json.dumps(item)})"))
    await ev("__until(() => TRIPS.columns.length >= 9)")
    r += await ev("TRIPS.columns.slice(6).map((c) => [c.name, c.format || null])")
    WHOLE = {'kind': 'time', 'digits': 0}
    check('saved to the table: predictions and residuals are times, studentized residuals numbers', r, ['ok', 'ok', 'ok', ['Predicted back', WHOLE], ['Residuals back', WHOLE], ['Studentized Resid back', None]])
    pred = await ev('[...TRIPS.columns[6].values].map((v) => (Number.isNaN(v) ? null : v))')
    check('... the predictions are the line\'s', max(abs(a - (my + slope * (x - mx))) for a, x in zip(pred, start)) < 1e-6)
    r = await js(page, r"""
      SM.axis.open(__p, 'yaxis'); await __until(D); const s = D().querySelector('[data-ax="scale"]'); s.value = 'log'; s.dispatchEvent(new Event('change', { bubbles: true })); await __press('OK'); await __until(() => !D(), 4000); await __done(R); await __gr.drawAll(R);
      const q = R.plots[0]; await __until(() => q.drawn && q.box._fullLayout); await __s(150); return [q.box._fullLayout.yaxis.type, __ticks(q, 'yaxis').filter((t) => t[1]), __over(q, 'yaxis')];""", 'a log axis')
    if r:
        check('on a log scale: ticks at times too, none over another', [r[0], len(r[1]) >= 2, all(seconds(t) is not None and abs(seconds(t) - v) < 1e-3 for v, t in r[1]), r[2]], ['log', True, True, False])


async def the_models(page, hand):
    ev = page.ev
    await ev('window.TRIPS || __trips()')
    start, back, g = [await ev(f'__col("{c}", 999)') for c in ('start', 'back', 'g')]
    WHOLE = {'kind': 'time', 'digits': 0}

    # ---- a dialog whose numbers are in the column's units ---------------------------------------------------------------
    check('Distribution again', await ev("__report('distribution', { y: ['back'] })"), [])
    r = await js(page, r"""
      __ob('back')._outline.menuItems().find((i) => i && i.label === 'Test Mean…').action(); await __until(D); const f = 'Specify hypothesized mean', out = [[__field(f).placeholder, __field(f).getAttribute('inputmode')]];
      __put(f, '43200'); await __press('OK'); out.push(D() && D().querySelector('.sm-launch-msg').textContent); __put(f, '12:00'); await __press('OK'); await __until(() => __ob('Test Mean') && !R.body.classList.contains('is-running')); await __done(R); out.push(__rows('Test Mean')[0]); return out;""", 'Test Mean')
    if r:
        ys = [y for y in back if y is not None]
        check('Test Mean: its field takes a time, and refuses a number', r[:2], [['hh:mm', None], 'Specify hypothesized mean: not a time (write 08:30, or 08:30:00)'])
        check('... and its report shows times', r[2], [['Hypothesized Value', '12:00'], ['Actual Estimate', stat(statistics.fmean(ys))], ['DF', str(len(ys) - 1)], ['Std Dev', stat(statistics.stdev(ys))]])

    # ---- a report's table as a data table --------------------------------------------------------------------------------
    check('Oneway Analysis', await ev("__report('bivariate', { y: ['back'], x: ['g'] }, { anova: true })"), [])
    r = await js(page, r"""
      const n = SM.app.tables.length, td = __ob('Means for Oneway Anova').querySelector('td'); td.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); await __s(60);
      const c = await __choose('Make into Data Table'); await __until(() => SM.app.tables.length > n); const t = T(), out = [c, t.columns.map((q) => [q.name, SM.util.isTime(q.format)]), [...t.col('Mean').values]]; SM.app.closeTable(t); SM.app.showTab(SM.app.tabOf(R)); return out;""", 'Make into Data Table')
    if r:
        means = [statistics.fmean([y for y, k in zip(back, g) if k == level and y is not None]) for level in 'abc']
        check('a report\'s table made into a data table: the means, their errors and limits are times, the counts are not', r[:2],
              ['ok', [['Level', False], ['Number', False], ['Mean', True], ['Std Error', True], ['Lower 95%', True], ['Upper 95%', True]]])
        check('... with every digit', max(abs(a - b) for a, b in zip(r[2], means)) < 1e-6)

    # ---- the profiler ------------------------------------------------------------------------------------------------------
    check('Fit Model with its profiler', await ev("__report('fitmodel', { y: ['back'] }, { personality: 'standard', profiler: true }, ['start', 'km', 'g'])"), [])
    rows = (await ev("__rows('Parameter Estimates')") or [[]])[0]
    b = {q[0]: float(q[1].replace('−', '-')) for q in rows[1:]}
    KM = 6.5
    fitted = lambda s: b['Intercept'] + b['start'] * s + b['km'] * KM + b['g[a]']
    now = "[R.body.querySelector('input[aria-label=\"start current value\"]').value, R.body.querySelector('.sm-prof-val').textContent, R.body.querySelector('.sm-prof-ci').textContent]"

    async def factor(name, text):
        was, i = await ev(now), f"R.body.querySelector('input[aria-label=\"{name} current value\"]')"
        await ev(f"{i}.scrollIntoView({{ block: 'center' }})")
        await hand.click(await ev(f'__mid({i})'), n=3)
        await hand.type(text)
        await hand.key('Tab')
        for _ in range(60):
            await asyncio.sleep(0.05)
            if await ev(now) != was:
                break
        await asyncio.sleep(0.2)
        return await ev(now)

    first = await ev(now)
    check('the profiler: the factor stands at the mean time, the response is a time and its interval two of them', [first[0], [seconds(x) is not None for x in [first[1]] + first[2].strip('[]').split(', ')]],
          [stat(statistics.fmean([x for x, y in zip(start, back) if y is not None])), [True] * 3])
    await factor('km', str(KM))
    one = await factor('start', '9:30')
    two = await factor('start', '10:45')
    check('... 9:30 typed, and 10:45: the predictions are the fit\'s', [one[0], abs(seconds(one[1]) - fitted(34200)) <= 1, two[0], abs(seconds(two[1]) - fitted(38700)) <= 1], ['09:30', True, '10:45', True])
    await ev('__quiet()')
    three = await factor('start', '34200')
    check('... a number is refused, and the time is as it was', [three, await ev('__toast()')], [two, 'start: “34200” is not a time (write 08:30, or 08:30:00)'])
    await shot(page, 'times-05-profiler.png')

    # ---- two axes of times --------------------------------------------------------------------------------------------------
    # The widths of the ticks' texts move the margins, and those the ranges and the ticks of both axes: at some widths of the
    # graph the two would change each other's for ever. (Such a loop is ended here after thirty rounds, or the page would hang.)
    r = await js(page, r'''
      const out = []; for (const p of R.plots.filter((q) => q.clock && Object.keys(q.clock).length > 1)) {
        const w0 = p.box._fullLayout.width, C = p.clock; let n = 0, most = 0; const count = () => { if (++n > 30) p.clock = null; }; p.box.on('plotly_relayout', count);
        for (let w = 320; w <= 400; w++) { n = 0; await Plotly.relayout(p.box, { width: w }); await __s(1); most = Math.max(most, n); p.clock = C; }
        p.box.removeListener('plotly_relayout', count); await Plotly.relayout(p.box, { width: w0 }); out.push([p.opts.title, most <= 3]); }
      return out;''', 'the widths of graphs with two axes of times')
    check('graphs with times on both axes: at every width their ticks come to rest', r and [len(r) >= 4, [t for t, calm in r if not calm]], [True, []])
    n = await ev('TRIPS.columns.length')
    r = await js(page, f"__ob('Prediction Profiler')._outline.menuItems().find((i) => i && i.label === 'Save Shapley Values…').action(); await __until(D); await __press('OK'); return await __added({n}, 3);", 'Save Shapley Values')
    check('Save Shapley Values: each factor\'s part of the time', r and [q[:2] for q in r], [[f'Shapley[{f}] back', WHOLE] for f in ('start', 'km', 'g')])

    # ---- a kept model on another table -------------------------------------------------------------------------------------
    check('a forest', await ev("__report('forest', { y: ['back'], x: ['start', 'km', 'g'] })"), [])
    r = await js(page, r"""
      const t = new SM.Table({ name: 'Later trips', columns: [{ name: 'start', values: [30600, 34200, 41400], format: { kind: 'time', short: true } }, { name: 'km', values: [3, 5, 8] }, { name: 'g', dataType: 'character', values: ['a', 'b', 'c'] }] }); SM.app.addTable(t); SM.app.showTab(SM.app.tabOf(R));
      const save = [...R.body.querySelectorAll('.sm-ob')].map((q) => (q._outline.menuItems() || []).find((i) => i && i.label === 'Save Columns')).find(Boolean); save.submenu().find((i) => i && i.label === 'Score Rows…').action(); await __until(D);
      const s = [...D().querySelectorAll('select')].find((q) => [...q.options].some((x) => x.textContent === 'Later trips')); s.value = [...s.options].find((x) => x.textContent === 'Later trips').value; s.dispatchEvent(new Event('change', { bubbles: true })); await __press([...D().querySelectorAll('.sm-btn.primary')].pop().textContent.trim());
      await __until(() => t.columns.length > 3, 30000); const c = t.columns[3], out = [c.name, c.format, [...c.values].every((v) => v > 36000 && v < 72000)]; SM.app.closeTable(t); return out;""", 'Score Rows')
    check('Score Rows, on another table: the predictions are times there too', r, ['Predicted back', WHOLE, True])


# The axes of the figures that a graph's code draws: of each, the ticks in view with their texts.
PROBE = '''
import json as _j, matplotlib.pyplot as _p
_out = []
for _n in _p.get_fignums():
    _f = _p.figure(_n)
    _f.canvas.draw()
    for _a in _f.axes:
        _out.append([[[round(float(_v), 6), _t.get_text()] for _v, _t in zip(_x.get_majorticklocs(), _x.get_ticklabels()) if min(_x.get_view_interval()) - 1e-9 <= _v <= max(_x.get_view_interval()) + 1e-9] for _x in (_a.xaxis, _a.yaxis)])
    _p.close(_f)
print('AXES ' + _j.dumps(_out))
'''


async def drawn_by_code(page, plot='R.plots[0]'):
    """The matplotlib code under a graph, run in the page's own Python: the axes of its figures, or what went wrong."""
    code = await page.ev(f'__code({plot})')
    if not code:
        return 'no code'
    out = await page.ev(f'__gr.run({json.dumps(strip_show(code) + PROBE)}, TRIPS)', timeout=300)
    if isinstance(out, str):
        return out
    m = re.search(r'^AXES (.*)$', ''.join(o.get('text', '') for o in out.get('outputs') or [] if o.get('type') == 'stream'), re.M)
    return json.loads(m[1]) if m else str(out)[-600:]


async def the_graphs(page, hand):
    ev = page.ev
    await ev('window.TRIPS || __trips()')
    back, g = await ev('__col("back", 999)'), await ev('__col("g", 999)')
    ticks = lambda name: ev(f"__ticks(__p, '{name}')")

    # ---- the code under a graph --------------------------------------------------------------------------------------------
    check('a scatter plot', await ev("__report('bivariate', { y: ['back'], x: ['start'] })"), [])
    await ev("(async () => { window.__p = R.plots[0]; await __until(() => __p.drawn); await __s(100); })()")
    check('its matplotlib code, run in the page, draws both axes with the page\'s ticks', await drawn_by_code(page), [[await ticks('xaxis'), await ticks('yaxis')]])

    # ---- contours -------------------------------------------------------------------------------------------------------------
    r = await ev("(() => { const o = {}; for (const k of ['labels', 'fill']) o[`${__id('back')}|${k}`] = true; return __report('contour', { y: ['back'], x: ['start', 'km'] }, o); })()")
    check('Contour Plot of a time over a time and a number', r, [])
    r = await js(page, r"""
      window.__p = R.plots[0]; await __until(() => __p.drawn); await __s(200); const t = __p.box.data.find((q) => q.type === 'contour'), c = t.contours;
      return [c.size, c.start % c.size, t.colorbar.tickvals.map((v, i) => [v, t.colorbar.ticktext[i]]), [...__p.box.querySelectorAll('.contourlabels text')].map((e) => e.textContent)];""", 'contours')
    if r:
        # (a tick of the colour bar at a contour stands a hair beside it, else Plotly writes the tick's words on the contour)
        check('... contours at whole hours or halves of one; the colour bar and the labels on the lines are times', [r[0] in (900, 1800, 3600, 7200), r[1], right([[round(v / 60) * 60, t] for v, t in r[2]]), bool(r[3]) and set(r[3]) <= {t for _, t in r[2]}], [True, 0, (True, r[0]), True])
        await shot(page, 'times-06-contours.png')
        code = await drawn_by_code(page)
        ok = isinstance(code, list) and len(code) == 2
        check('... its code too: the axis of the times and the colour bar\'s, not that of the number', [right(code[0][0])[0], all(seconds(t) is None for _, t in code[0][1]), right(code[1][1])[0]] if ok else code, [True, True, True])

    # ---- Graph Maker --------------------------------------------------------------------------------------------------------------
    await ev("(async () => { SM.app.closeReport(R); window.R = null; SM.app.showTab(SM.app.tabOf(TRIPS)); const rep = SM.app.openReport(SM.platforms.get('graphmaker'), { roles: {}, options: {} }, TRIPS); window.R = rep; await new Promise((r) => rep.on('done', r)); })()")
    check('Graph Maker: points, a line of fit and a smoother', await ev("__gm({ y: ['back'], x: ['start'] }, ['points', 'fit', 'smoother'])"), [])
    check('... axes of times', [right(await ticks('xaxis'))[0], right(await ticks('yaxis'))[0], await ev("__over(__p, 'xaxis')")], [True, True, False])
    r = await drawn_by_code(page, 'GM.plot()')
    check('... and its code\'s', [right(r[0][0])[0], right(r[0][1])[0]] if isinstance(r, list) and r else r, [True, True])
    means = [stat(statistics.fmean([v for v, k in zip(back, g) if k == level and v is not None])) for level in 'abc']
    check('bars of the mean times, labelled', await ev("__gm({ y: ['back'], x: ['g'] }, ['bar'], { bar: { summary: 'mean', label: 'value' } })"), [])
    check('... with the means as times', sorted(await ev("[...__p.box.querySelectorAll('text.bartext')].map((e) => e.textContent)")), sorted(means))
    check('a pie of the mean times', await ev("__gm({ y: ['back'], x: ['g'] }, ['pie'], { pie: { summary: 'mean', label: 'value' } })"), [])
    check('... with them in its pieces', sorted(await ev("[...__p.box.querySelectorAll('text.slicetext')].map((e) => e.textContent)")), sorted(means))


async def the_looks(page):
    """What Column Info says of a number as a time: its contrast, whether it and the dialog lie inside the screen, the smallest type of a field."""
    await page.ev('__trips()')
    return await js(page, r"""
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number), lum = (c) => { const v = c.map((q) => { const s = q / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const under = (e) => { for (let q = e; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3); } return [255, 255, 255]; };
      const contrast = (e) => { const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(under(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      SM.app.showTab(SM.app.tabOf(TRIPS)); SM.app.columnInfo(TRIPS.col('km')); await __until(D); const s = [...D().querySelectorAll('select')].find((q) => [...q.options].some((o) => o.value === 'clock')); s.value = 'clock'; s.dispatchEvent(new Event('change', { bubbles: true })); await __s(60);
      const note = [...D().querySelectorAll('.sm-typenote')].find((e) => !e.hidden && e.textContent); note.scrollIntoView({ block: 'nearest' }); const box = D().getBoundingClientRect(), n = note.getBoundingClientRect();
      const type = [...D().querySelectorAll('input:not([type=checkbox]):not([type=radio]), select')].filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize));
      return [contrast(note) >= 4.5, n.left >= box.left - 1 && n.right <= box.right + 1, box.left >= -1 && box.right <= innerWidth + 1, document.documentElement.scrollWidth <= innerWidth + 1, Math.min(...type)];""", 'Column Info')


async def main():
    want = sys.argv[1:] or ['table', 'reports', 'models', 'graphs', 'looks']
    if set(want) - {'looks'}:
        page = await open_page(BASE + '/smui.html')
        await started(page)
        hand = Hand(page)
        if 'table' in want:
            await the_table(page, hand)
        if set(want) - {'looks', 'table'}:
            check('the engine is ready', await wait_engine(page), 'ready')
            await page.ev(GRAPHS_JS)
        for name, part in (('reports', the_reports), ('models', the_models), ('graphs', the_graphs)):
            if name in want:
                await part(page, hand)
        check('no script errors', page.errors, [])
        check('no console errors', page.console, [])
        await page.close()
    if 'looks' in want:
        phone = dict(width=390, height=844)
        for name, size in (('dark', dict(dark=True)), ('phone', phone), ('phone-dark', dict(phone, dark=True))):
            page = await open_page(BASE + '/smui.html', **size)
            await started(page)
            r = await the_looks(page)
            check(f'Column Info, {name}: what a number is as a time can be read, inside the dialog and the screen', r and r[:4], [True] * 4)
            if 'width' in size:
                check('... and no field makes a phone zoom', bool(r) and r[4] >= 16)
            await shot(page, f'times-07-{name}.png')
            check('... no errors', [page.errors, page.console], [[], []])
            await page.close()
    sys.exit(check.done())


if __name__ == '__main__':
    asyncio.run(main())
