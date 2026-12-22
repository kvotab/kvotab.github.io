#!/usr/bin/env python3
"""smui.html in a real browser: the work of a visit, kept in the browser (smui-session.js).

A visit's tables, reports, notebooks and tab groups are written to the
browser's database, and only what changed: a table's values when they did,
its row states when those did, the small record whenever anything did, and
nothing at all with nothing open. The next visit's Home lists the visit;
Open brings it back as it was (every kind of value, row states, colours,
markers, value labels, missing value codes, a formula, a date format, the
reports run again, a notebook with its outputs, the tab groups) and takes
it over, Forget removes it. The visits kept are three and none older than
thirty days; a table of more than five million cells is not kept, and said;
a visit whose table is missing says so and stays. Keep my work in this
browser, unticked, forgets everything and writes nothing more, in the next
visit too; File > Keep Work in This Browser is the same switch. A browser
without a database, or one that refuses it, says so on Home and the page
works. A full disk is said once. The record taken by another tab is
written anew. A table's name is text. The box at phone width and in the
dark theme, its (i), and where the keyboard is after the box is redrawn.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-session.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes. The suite empties the database of kept work at its start and
at its end.
"""
import asyncio
import json
import os
import re
import sys

from cdp import BASE, Checks, open_page, wait_engine

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

HOOKS = r'''
window.__names = {};
SM.app.tables.forEach((t) => { __names[t.id] = t.name; });
SM.app.on('tableadded', (t) => { __names[t.id] = t.name; });
window.__log = [];
(() => {
  const put = IDBObjectStore.prototype.put, del = IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.put = function (v, k) {
    if (window.__full) throw new DOMException('no room', 'QuotaExceededError');
    __log.push(['put', this.name, k === undefined ? v.id : k]);
    return put.apply(this, arguments);
  };
  IDBObjectStore.prototype.delete = function (k) { __log.push(['delete', this.name, typeof k === 'string' ? k : k.lower + '*']); return del.apply(this, arguments); };
})();
// a key as the test names it: this visit V, a table by its name
window.__key = (k) => {
  const v = SM.session.visit; let s = String(k);
  if (s === v) return 'V';
  if (s.startsWith(v + '|')) s = 'V' + s.slice(v.length);
  const m = /^(.*\|(?:table|rows)\|)(.+)$/.exec(s);
  return m ? m[1] + (__names[m[2]] || m[2]) : s;
};
window.__flush = async () => { __log.length = 0; const wrote = await SM.session.flush(); return { wrote, log: __log.map(([op, store, k]) => `${op} ${store} ${__key(k)}`).sort() }; };
window.__db = () => new Promise((res, rej) => { const r = indexedDB.open('smui-work'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
window.__tx = async (mode, fn) => { const db = await __db(); try { return await new Promise((res, rej) => { const t = db.transaction(['visits', 'parts'], mode); let out; t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = t.onabort = () => rej(t.error); out = fn(t.objectStore('visits'), t.objectStore('parts')); }); } finally { db.close(); } };
window.__kept = async () => { const db = await __db(); try { return await new Promise((res, rej) => { const t = db.transaction(['visits', 'parts']); const v = t.objectStore('visits').getAll(), k = t.objectStore('parts').getAllKeys(); t.oncomplete = () => res({ visits: v.result, keys: k.result }); t.onerror = () => rej(t.error); }); } finally { db.close(); } };
window.__state = () => ({
  tables: SM.app.tables.map((t) => ({ name: t.name, notes: t.notes || '', source: t.source || '', rows: t.nrows,
    columns: t.columns.map((c) => ({ name: c.name, type: c.dataType, modeling: c.modelingType, format: JSON.stringify(c.format || null), formula: JSON.stringify(c.formula || null),
      labels: JSON.stringify(c.valueLabels || null), codes: JSON.stringify(c.missingCodes || null),
      values: Array.from(c.values, (v, i) => { const s = SM.table.storedOf(c, i); return typeof s === 'number' ? (Number.isNaN(s) ? 'NaN' : Object.is(s, -0) ? '-0' : String(s)) : s == null ? String(s) : JSON.stringify(s); }) })),
    state: Array.from(t.state), color: Array.from(t.color), marker: Array.from(t.marker) })),
  reports: SM.app.reports.map((r) => [r.title, r.table ? r.table.name : null, r.platform.id]),
  notebooks: SM.notebook.notebooks.map((n) => n.toJSON()),
  shape: (() => { const shape = (n) => (n.tabs ? n.tabs.map((t) => t.title) : { [n.dir]: n.children.map(shape) }); return shape(SM.app.dock.root); })(),
});
// the Home tab's box
window.__box = () => {
  const b = SM.app.homeEl.querySelector('.sm-kept'); if (!b) return null;
  const h = b.querySelector('h3'), cb = b.querySelector('.sm-kept-keep input');
  return { heading: h ? h.textContent : null,
    rows: [...b.querySelectorAll('.sm-keptlist li')].map((li) => [li.querySelector('.sm-kept-when').textContent, li.querySelector('.sm-kept-what').textContent, [...li.querySelectorAll('button')].map((x) => `${x.textContent}${x.disabled ? ' (off)' : ''}`).join(' ')]),
    ticked: cb ? cb.checked : null, label: cb ? cb.closest('label').textContent : null, says: b.querySelector('.sm-kept-keep').textContent,
    info: !!b.querySelector('.kvot-info-slot[data-info-key="home:kept"] .info-btn'), state: SM.session.state };
};
window.__file = () => Object.fromEntries(SM.app.menuItems('File').filter((i) => i.label && /Earlier Work|Keep Work/.test(i.label)).map((i) => [i.label, { off: !!i.disabled, checked: i.checked == null ? null : !!i.checked, sub: i.submenu ? (typeof i.submenu === 'function' ? i.submenu() : i.submenu).map((s) => s.label) : null }]));
window.__toast = () => { const t = document.querySelector('.sm-toast'); return t ? [t.textContent, t.classList.contains('error')] : null; };
'''

STUDENTS_WORK = r'''(async () => {
  const a = SM.app;
  const s = a.openExample('students');
  const k = new SM.Table({ name: 'Kinds', notes: 'Every kind of cell', source: 'made by the test', columns: [
    { name: 'x', dataType: 'numeric', values: [1.5, NaN, Infinity, -Infinity, 0.1 + 0.2, -0, 1e-320, 9007199254740992] },
    { name: 'who', dataType: 'character', values: ['a', '', 'ö', 'tab\there', 'line\nbreak', ' pad ', '•', 'null'] },
    { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: [SM.io.parseDate('2024-03-31'), NaN, SM.io.parseDate('1999-12-31'), 0, 1, 2, 3, 4] },
    { name: 'grade', dataType: 'numeric', modelingType: 'ordinal', valueLabels: { 1: 'low', 2: 'high' }, missingCodes: [99], values: [1, 2, 99, 1, 2, 1, 2, 1] },
    { name: 'twice', dataType: 'numeric', formula: { expr: 'x * 2' }, values: [3, NaN, Infinity, -Infinity, 0.6, 0, 0, 1] },
  ] });
  a.addTable(k);
  const h = new SM.Table({ name: '<img src=x onerror="window.__x=1">', columns: [{ name: '<b>v</b>', dataType: 'numeric', values: [1, 2] }] });
  a.addTable(h);
  s.select([1, 2, 3]);
  s.setState([5], 'excluded', true); s.setState([6], 'hidden', true); s.setState([7], 'labeled', true);
  s.setColor([8, 9], 3); s.setMarker([9], 2);
  const open = (cols) => new Promise((res) => { const rep = a.openReport(SM.platforms.get('distribution'), { roles: { y: cols.map((n) => s.col(n).id) }, options: {} }, s); rep.on('done', () => res(rep)); });
  await open([s.columns[1].name]);
  await open([s.columns[2].name, s.columns[3].name]);
  const nb = SM.notebook.open(a, { name: 'Notes', cells: [{ type: 'markdown', source: '# What was done' }, { type: 'code', source: 'print(6 * 7)' }] });
  await nb.run(nb.cells[1]);
  // Kinds beside the rest
  a.dock.split(a.tabOf(k), a.tabOf(k).group, 'right');
  return { out: JSON.stringify(nb.cells[1].outputs).includes('42'), reports: a.reports.length };
})()'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.5)
        await page.shot(os.path.join(SHOTS, name))


async def started(page, hooks=True):
    for _ in range(120):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.session)'):
            break
        await asyncio.sleep(0.25)
    if hooks:
        await page.ev(HOOKS)


async def until(page, expr, seconds=20):
    for _ in range(int(seconds * 10)):
        if await page.ev(expr):
            return True
        await asyncio.sleep(0.1)
    return False


async def click_on(page, expr):
    xy = await page.ev(f'''(() => {{ const e = {expr}; if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }})()''')
    if not xy:
        return False
    await page.click(*xy)
    await asyncio.sleep(0.2)
    return True


async def fresh(url='/smui.html', **kw):
    page = await open_page(BASE + url, **kw)
    await started(page)
    return page


async def main():
    # ---- a clean start --------------------------------------------------------------------------------------------------
    page = await fresh()
    await page.ev('(async () => { await SM.session.setKeeping(false); localStorage.removeItem("smui.keepWork"); })()')
    await page.close()
    page = await fresh()
    check('a browser in which nothing has been chosen keeps work', await page.ev('[SM.session.state, localStorage.getItem("smui.keepWork")]'), ['on', None])
    box = await page.ev('__box()')
    check('at the start the page keeps work: Home has the tick box, ticked, with its (i), and no list',
          (box['state'], box['heading'], box['rows'], box['ticked'], box['label'], box['info']),
          ('on', None, [], True, 'Keep my work in this browser for the next visit', True))
    r = await page.ev('(async () => { const order = [...SM.app.homeEl.children].map((e) => e.className || e.tagName); return { order, f: await __flush(), kept: await __kept() }; })()')
    check('the box stands between the buttons\' note and the examples', r['order'][2:6], ['sm-homebtns', 'sm-ob-note', 'sm-kept', 'H3'])
    check('with nothing open nothing is written', (r['f'], r['kept']), ({'wrote': False, 'log': []}, {'visits': [], 'keys': []}))
    check('File has Reopen Earlier Work (off, nothing kept) and Keep Work in This Browser, ticked', await page.ev('__file()'),
          {'Reopen Earlier Work': {'off': True, 'checked': None, 'sub': ['(no earlier work is kept)']}, 'Keep Work in This Browser': {'off': False, 'checked': True, 'sub': None}})

    # ---- a visit's work, and what is written of it when -------------------------------------------------------------------
    check('the engine starts', await wait_engine(page), 'ready')
    made = await page.ev(STUDENTS_WORK, timeout=240)
    check('the work of the visit: three tables, two reports, a notebook with an output', made, {'out': True, 'reports': 2})
    before = await page.ev('__state()')
    f = await page.ev('__flush()')
    check('the first look writes the record, every table, its row states and the notebooks',
          f, {'wrote': True, 'log': sorted(['put visits V', 'put parts V|notebooks'] + [f'put parts V|{w}|{n}' for w in ('table', 'rows') for n in ('Students', 'Kinds', '<img src=x onerror="window.__x=1">')])})
    check('a look with nothing changed writes nothing', await page.ev('__flush()'), {'wrote': False, 'log': []})
    await page.ev('SM.app.tables[0].select([10, 11], "add")')
    check('a selection writes that table\'s row states and the record, not its values',
          await page.ev('__flush()'), {'wrote': True, 'log': ['put parts V|rows|Students', 'put visits V']})
    await page.ev('(() => { const t = SM.app.tables[1]; t.setCell(0, t.columns[0].id, 2.5); })()')
    check('a cell changed writes that table, and no other',
          await page.ev('__flush()'), {'wrote': True, 'log': ['put parts V|rows|Kinds', 'put parts V|table|Kinds', 'put visits V']})
    await page.ev('(() => { const t = SM.app.tables[1]; t.setCell(0, t.columns[0].id, 1.5); SM.app.tables[0].notes = "Sixty of them"; })()')
    check('a table\'s notes are a change of it too',
          (await page.ev('__flush()'))['log'], ['put parts V|rows|Kinds', 'put parts V|rows|Students', 'put parts V|table|Kinds', 'put parts V|table|Students', 'put visits V'])
    await page.ev('''new Promise((res) => { const s = SM.app.tables[0]; const rep = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [s.columns[4].id] }, options: {} }, s); rep.on('done', res); })''', timeout=120)
    check('a report opened writes the record alone', await page.ev('__flush()'), {'wrote': True, 'log': ['put visits V']})
    await page.ev('(() => { const nb = SM.notebook.notebooks[0]; nb.cells[0].editor.value = "# What was done, and why"; })()')
    check('a notebook\'s text changed writes the notebooks and the record', await page.ev('__flush()'), {'wrote': True, 'log': ['put parts V|notebooks', 'put visits V']})
    before = await page.ev('__state()')

    # the page writes by itself: every few seconds while it is seen, and as it goes out of sight
    vis = await page.ev('document.visibilityState')
    await page.ev('''(() => { window.__vis = 'visible'; Object.defineProperty(document, 'visibilityState', { get: () => window.__vis, configurable: true }); __log.length = 0; SM.app.tables[0].select([20], 'add'); })()''')
    wrote = await until(page, '__log.length >= 2', 7)
    check('seen, the page looks by itself within a few seconds', (wrote, await page.ev('__log.map((x) => x[0] + " " + __key(x[2])).sort()')), (True, ['put V', 'put V|rows|Students']))
    await page.ev('''(() => { __log.length = 0; SM.app.tables[0].select([21], 'add'); window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); })()''')
    check('... and at once as it goes out of sight', await until(page, '__log.length >= 2', 2), True)
    await page.ev('''(() => { __log.length = 0; SM.app.tables[0].select([22], 'add'); })()''')
    await asyncio.sleep(5)
    check('out of sight it does not look (the browser may have put it to rest)', await page.ev('__log.length'), 0)
    await page.ev('''(() => { window.dispatchEvent(new Event('pagehide')); })()''')
    check('... but as the page is left it writes', await until(page, '__log.length >= 2', 2), True)
    await page.ev('(() => { window.__vis = "visible"; SM.app.tables[0].select([1, 2, 3]); })()')
    await page.ev('__flush()')
    before = await page.ev('__state()')

    kept = await page.ev('''(async () => { const k = await __kept(); const v = k.visits[0]; const id = SM.session.visit;
      const part = await __tx('readonly', (visits, parts) => parts.get(`${id}|table|${SM.app.tables[1].id}`));
      const rows = await __tx('readonly', (visits, parts) => parts.get(`${id}|rows|${SM.app.tables[0].id}`));
      return { n: k.visits.length, mine: v.id === id, tables: v.tables.map((t) => [t.name, t.nrows, t.ncols]), counts: [v.nreports, v.nnotebooks, v.reports.length], skipped: v.skipped, layout: !!(v.layout && v.layout.root && v.layout.root.split),
        keys: k.keys.length, typed: part.columns.map((c) => Object.prototype.toString.call(c.values).slice(8, -1)), noRows: !('rowStates' in part), inf: [part.columns[0].values[2], part.columns[0].values[3]].map(String),
        rows: [Object.prototype.toString.call(rows.state).slice(8, -1), Array.from(rows.state).slice(0, 4)] }; })()''')
    check('the record: this visit, its tables with their sizes, the reports as a project has them, the tab groups',
          (kept['n'], kept['mine'], kept['tables'], kept['counts'], kept['skipped'], kept['layout'], kept['keys']),
          (1, True, [['Students', 60, 5], ['Kinds', 8, 5], ['<img src=x onerror="window.__x=1">', 2, 1]], [3, 1, 3], [], True, 7))
    check('a table\'s numbers are written as typed arrays (infinities stay), its text as it is, its row states apart',
          (kept['typed'], kept['noRows'], kept['inf'], kept['rows'][0]), (['Float64Array', 'Array', 'Float64Array', 'Float64Array', 'Float64Array'], True, ['Infinity', '-Infinity'], 'Uint8Array'))
    check('no script errors, nothing on the console (the first visit)', (page.errors, page.console), ([], []))
    first_visit = await page.ev('SM.session.visit')
    await page.close()

    # ---- the next visit ---------------------------------------------------------------------------------------------------
    page = await fresh()
    check('the next visit lists the one before', await until(page, 'SM.session.earlier().length === 1'), True)
    box = await page.ev('__box()')
    check('Home: Continue where you left off, the visit by when and what, Open and Forget',
          (box['heading'], len(box['rows']), bool(re.fullmatch(r'Today \d\d:\d\d', box['rows'][0][0])), box['rows'][0][1], box['rows'][0][2], box['ticked']),
          ('Continue where you left off', 1, True, 'Students (60 × 5), Kinds (8 × 5), <img src=x onerror="window.__x=1"> (2 × 1); 3 reports; 1 notebook', 'Open Forget', True))
    check('a table\'s name is text there: no picture is made of it, nothing of it runs',
          await page.ev('[SM.app.homeEl.querySelectorAll(".sm-kept img, .sm-kept b").length, typeof window.__x]'), [0, 'undefined'])
    check('... the buttons say whose they are to a screen reader',
          await page.ev('[...SM.app.homeEl.querySelectorAll(".sm-kept-btns button")].map((b) => b.getAttribute("aria-label").replace(/\\d\\d:\\d\\d/, "hh:mm"))'),
          ['Open the work of Today hh:mm', 'Forget the work of Today hh:mm'])
    fm = await page.ev('__file()')
    check('File > Reopen Earlier Work has the visit', (fm['Reopen Earlier Work']['off'], len(fm['Reopen Earlier Work']['sub']), fm['Reopen Earlier Work']['sub'][0].split(': ', 1)[1]),
          (False, 1, 'Students (60 × 5), Kinds (8 × 5), <img src=x onerror="window.__x=1"> (2 × 1); 3 reports; 1 notebook'))
    r = await page.ev('(async () => ({ f: await __flush(), kept: (await __kept()).visits.map((v) => v.id) }))()')
    check('this visit, with nothing open, writes nothing: what was kept stays', (r['f'], r['kept']), ({'wrote': False, 'log': []}, [first_visit]))
    audit = json.loads(await page.ev('JSON.stringify(KvotInfo.audit())'))
    check('the (i) has its topic, and its Read more a place in Help', (audit['noTopic'], audit['brokenMore']), ([], []))
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept .info-btn")')
    check('the (i) opens Work kept in this browser', await page.ev('(() => { const p = document.querySelector(".info-panel"); return p && !p.hidden ? [p.querySelector(".info-panel-kicker").textContent, p.querySelector(".info-panel-title").textContent, [...p.querySelectorAll("h3, h4")].map((h) => h.textContent)] : null; })()'),
          ['Home', 'Work kept in this browser', ['What is kept', 'Opening it again', 'How long', 'Turning it off']])
    await shot(page, 'session-01-home.png')
    await page.ev('KvotInfo.close()')

    check('the engine starts', await wait_engine(page), 'ready')
    await page.ev('window.__done = 0; SM.app.on("report", () => {});')
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept-btns button")')
    check('Open brings the tables back', await until(page, 'SM.app.tables.length === 3'), True)
    toast = await page.ev('__toast()')
    check('... and says what was opened', (bool(re.fullmatch(r'Opened the work of today \d\d:\d\d: 3 tables, 3 reports, 1 notebook', toast[0])), toast[1]), (True, False))
    await until(page, 'SM.app.reports.length === 3 && SM.app.reports.every((r) => r.body.querySelector(".sm-ob-head") && !r.body.querySelector(".sm-busy, .sm-running"))', 120)
    await asyncio.sleep(1.5)
    after = await page.ev('__state()')
    for part, what in (('tables', 'every table as it was: each kind of value, value labels, missing value codes, a formula, a date format, notes, row states, colours and markers'),
                       ('reports', 'the reports, on their tables'), ('notebooks', 'the notebook with its text and its output'), ('shape', 'the tab groups')):
        check(f'Open: {what}', after[part], before[part])
    check('... the reports have run again', await page.ev('SM.app.reports.map((r) => r.plots.length > 0 && !r.body.querySelector(".sm-ob-error"))'), [True, True, True])
    r = await page.ev('(async () => { await SM.session.flush(); const k = await __kept(); return { box: __box(), visits: k.visits.map((v) => v.id === SM.session.visit), keys: k.keys.length, mine: k.keys.every((x) => x.startsWith(SM.session.visit + "|")), file: __file() }; })()')
    check('the opened visit is this one now: off the list, and in the database once',
          (r['box']['heading'], r['box']['rows'], r['visits'], r['keys'], r['mine'], r['file']['Reopen Earlier Work']['off']), (None, [], [True], 7, True, True))
    check('no script errors, nothing on the console (the next visit)', (page.errors, page.console), ([], []))
    await page.close()

    # ---- Forget; three visits, thirty days; a visit that lacks a part; beside what is open --------------------------------------
    page = await fresh()
    await until(page, 'SM.session.earlier().length === 1')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-kept-btns button")].find((b) => b.textContent === "Forget")')
    await until(page, '!SM.session.earlier().length')
    r = await page.ev('(async () => ({ box: __box(), kept: await __kept(), focus: document.activeElement === SM.app.homeEl.querySelector(".sm-kept-keep input") }))()')
    check('Forget takes the visit off the list and out of the database, the keyboard going on from the tick box',
          (r['box']['heading'], r['box']['rows'], r['kept'], r['focus']), (None, [], {'visits': [], 'keys': []}, True))

    MAKE = '''window.__make = (list) => __tx('readwrite', (visits, parts) => { const day = 86400e3, now = Date.now();
      for (const [id, daysAgo, extra] of list) { const saved = now - daysAgo * day - 60e3;
        visits.put({ id, started: saved, saved, tables: [{ id: 't1', name: `Of ${id}`, nrows: 2, ncols: 2 }], skipped: [], nreports: 0, nnotebooks: 0, reports: [], layout: null, ...(extra || {}) });
        parts.put({ format: 'smui-table', version: 1, name: `Of ${id}`, notes: '', source: '', columns: [{ name: 'v', dataType: 'numeric', values: new Float64Array([1, NaN]) }, { name: 'w', dataType: 'character', values: ['a', ''] }] }, `${id}|table|t1`);
        parts.put({ state: new Uint8Array([1, 0]), color: new Uint8Array(2), marker: new Uint8Array(2) }, `${id}|rows|t1`); } });'''
    await page.ev(MAKE)
    r = await page.ev('''(async () => { await __make([['old', 31], ['two', 2], ['now', 0]]); await SM.session.tidy(); const k = await __kept();
      return { listed: SM.session.earlier().map((v) => v.id), rows: __box().rows.map((x) => x[1]), visits: k.visits.map((v) => v.id).sort(), keys: k.keys.sort() }; })()''')
    check('a visit of thirty-one days ago is gone, with its parts; the others are listed, the latest first',
          r, {'listed': ['now', 'two'], 'rows': ['Of now (2 × 2)', 'Of two (2 × 2)'], 'visits': ['now', 'two'], 'keys': ['now|rows|t1', 'now|table|t1', 'two|rows|t1', 'two|table|t1']})
    r = await page.ev('''(async () => { await __make([['four', 4], ['three', 3], ['thirty', 29]]); await SM.session.tidy(); const k = await __kept();
      return { listed: SM.session.earlier().map((v) => v.id), visits: k.visits.map((v) => v.id).sort(), keys: k.keys.length }; })()''')
    check('of five visits the three latest are kept', r, {'listed': ['now', 'two', 'three'], 'visits': ['now', 'three', 'two'], 'keys': 6})
    r = await page.ev('''(() => { const d = new Date(), at = (y, m, day, h, min) => new Date(y, m, day, h, min).getTime(), y = d.getFullYear();
      const far = d.getMonth() < 6 ? [11, 24] : [0, 9];
      return [SM.session.when(at(y, d.getMonth(), d.getDate(), 9, 5)), SM.session.when(at(y, d.getMonth(), d.getDate() - 1, 23, 59)), SM.session.when(at(y, far[0], far[1], 7, 0)), SM.session.when(at(y - 1, 2, 5, 13, 30)), far[0]]; })()''')
    check('when a visit was: today, yesterday, a day of this year, a day of another', r[:4],
          ['Today 09:05', 'Yesterday 23:59', '24 Dec 07:00' if r[4] == 11 else '9 Jan 07:00', f'5 Mar {__import__("datetime").date.today().year - 1} 13:30'])
    check('what a visit holds: three tables by name and the count of the rest, reports, notebooks, and what was too large',
          await page.ev('''[SM.session.what({ tables: [1, 2, 3, 4, 5].map((i) => ({ name: 'T' + i, nrows: i, ncols: 2 })), nreports: 1, nnotebooks: 2, skipped: ['Big', 'Bigger'] }),
            SM.session.what({ tables: [], nreports: 0, nnotebooks: 1, skipped: [] }), SM.session.what({ tables: [], skipped: ['Big'] })]'''),
          ['T1 (1 × 2), T2 (2 × 2), T3 (3 × 2), 2 more; 1 report; 2 notebooks. Not kept, too large: Big, Bigger', '1 notebook', 'Not kept, too large: Big'])

    # a visit whose table is not in the database any more
    await page.ev('__tx("readwrite", (visits, parts) => { parts.delete("two|table|t1"); })')
    await click_on(page, 'SM.app.homeEl.querySelectorAll(".sm-kept-btns")[1].querySelector("button")')
    await until(page, '!!document.querySelector(".sm-toast")', 5)
    r = await page.ev('({ toast: __toast(), tables: SM.app.tables.length, rows: __box().rows.map((x) => x[1] + " | " + x[2]) })')
    check('a visit that lacks a table says so, opens nothing and stays',
          r, {'toast': ['Kept work: the table Of two is missing from what was kept', True], 'tables': 0, 'rows': ['Of now (2 × 2) | Open Forget', 'Of two (2 × 2) | Open Forget', 'Of three (2 × 2) | Open Forget']})
    # beside what is open
    await page.ev('SM.app.openExample("students"); SM.app.showTab(SM.app.homeTab)')
    await click_on(page, 'SM.app.homeEl.querySelectorAll(".sm-kept-btns")[2].querySelector("button")')
    await until(page, 'SM.app.tables.length === 2')
    await page.ev('SM.session.flush()')
    r = await page.ev('''(async () => { await SM.session.flush(); const t = SM.app.tables[1], k = await __kept();
      return { tables: SM.app.tables.map((x) => x.name), v: Array.from(t.columns[0].values).map(String), w: t.columns[1].values.map((x) => (SM.table.isMissing(x) ? 'missing' : x)), sel: Array.from(t.state), front: SM.app.activeTab.title, listed: SM.session.earlier().map((v) => v.id),
        visits: k.visits.map((v) => (v.id === SM.session.visit ? 'this' : v.id)).sort(), mine: k.visits.find((v) => v.id === SM.session.visit).tables.map((x) => x.name) }; })()''')
    check('a visit opens beside what is open, a missing number missing, its selected row selected, its table in front',
          r, {'tables': ['Students', 'Of three'], 'v': ['1', 'NaN'], 'w': ['a', 'missing'], 'sel': [1, 0], 'front': 'Of three', 'listed': ['now', 'two'], 'visits': ['now', 'this', 'two'], 'mine': ['Students', 'Of three']})

    # ---- a table closed; the record taken by another tab; a table too large ---------------------------------------------------
    await page.ev('SM.app.closeTable(SM.app.tables[1])')
    f = await page.ev('__flush()')
    check('a table closed is taken out of the database', f, {'wrote': True, 'log': ['delete parts V|rows|Of three', 'delete parts V|table|Of three', 'put visits V']})
    await page.ev('(async () => { await __tx("readwrite", (visits) => { visits.delete(SM.session.visit); }); SM.app.tables[0].select([4]); })()')
    f = await page.ev('__flush()')
    check('the record taken away (another tab\'s tidying): the visit is written again whole', f, {'wrote': True, 'log': ['put parts V|rows|Students', 'put parts V|table|Students', 'put visits V']})
    r = await page.ev('''(async () => { const n = SM.session.MAX_CELLS + 1; const big = new SM.Table({ name: 'Big', columns: [{ name: 'v', dataType: 'numeric', values: new Array(n).fill(1) }] });
      SM.app.addTable(big, { show: false });
      const rep = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [big.columns[0].id] }, options: {} }, big, { show: false });
      const f = await __flush(); const k = await __kept(); const v = k.visits.find((x) => x.id === SM.session.visit);
      const out = { f, tables: v.tables.map((t) => t.name), skipped: v.skipped, nreports: v.nreports, keys: k.keys.filter((x) => x.startsWith(SM.session.visit)).map(__key).sort(), what: SM.session.what(v), limit: SM.session.MAX_CELLS };
      SM.app.closeReport(rep, { record: false }); SM.app.closeTable(big); await __flush();
      return out; })()''', timeout=240)
    check('a table of more than five million cells is not kept, nor a report of it, and the visit\'s line says so',
          r, {'f': {'wrote': True, 'log': ['put visits V']}, 'tables': ['Students'], 'skipped': ['Big'], 'nreports': 0, 'keys': ['V|rows|Students', 'V|table|Students'],
              'what': 'Students (60 × 5). Not kept, too large: Big', 'limit': 5000000})

    # ---- the disk full; a value the browser cannot copy -------------------------------------------------------------------
    await page.ev('document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); window.__full = true; SM.app.tables[0].select([30])')
    f = await page.ev('__flush()')
    t1 = await page.ev('__toast()')
    await page.ev('document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); SM.app.tables[0].select([31])')
    f2 = await page.ev('__flush()')
    check('a full disk: nothing written, and said once, with the way out',
          (f, t1, f2, await page.ev('__toast()')),
          ({'wrote': False, 'log': []}, ['This browser\'s storage is full: the work of this visit is not kept for the next one. File > Save Project saves it to a file.', True], {'wrote': False, 'log': []}, None))
    await page.ev('window.__full = false')
    check('... with room again the visit is written', await page.ev('__flush()'), {'wrote': True, 'log': ['put parts V|rows|Students', 'put visits V']})
    r = await page.ev('''(async () => { const t = new SM.Table({ name: 'Odd', columns: [{ name: 'w', dataType: 'character', values: ['a', 'b'] }] }); t.columns[0].values[1] = () => 1; SM.app.addTable(t, { show: false });
      const f = await __flush(); const part = await __tx('readonly', (visits, parts) => parts.get(`${SM.session.visit}|table|${t.id}`));
      SM.app.closeTable(t); await __flush();
      return { f: f.log, values: part ? part.columns[0].values : null }; })()''')
    check('a value the browser cannot copy does not stop the visit being kept: the table is written as a file would have it',
          r, {'f': ['put parts V|rows|Odd', 'put parts V|table|Odd', 'put parts V|table|Odd', 'put visits V'], 'values': ['a', None]})
    check('no script errors, nothing on the console (so far)', (page.errors, page.console), ([], []))

    # ---- keeping turned off, and on --------------------------------------------------------------------------------------
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await shot(page, 'session-02-list.png')
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, 'SM.session.state === "off"')
    await asyncio.sleep(0.4)
    r = await page.ev('(async () => ({ box: __box(), key: localStorage.getItem("smui.keepWork"), kept: await __kept(), file: __file(), focus: document.activeElement === SM.app.homeEl.querySelector(".sm-kept-keep input") }))()')
    check('the tick box unticked: nothing is kept, what was kept is forgotten, the list is gone, the keyboard stays on the box',
          (r['box']['state'], r['box']['ticked'], r['box']['heading'], r['box']['rows'], r['key'], r['kept'], r['focus']), ('off', False, None, [], '0', {'visits': [], 'keys': []}, True))
    check('... File > Keep Work in This Browser is unticked, Reopen Earlier Work off', (r['file']['Keep Work in This Browser'], r['file']['Reopen Earlier Work']['off']), ({'off': False, 'checked': False, 'sub': None}, True))
    await page.ev('window.__vis = "visible"; Object.defineProperty(document, "visibilityState", { get: () => window.__vis, configurable: true }); SM.app.tables[0].select([40]); __log.length = 0')
    await asyncio.sleep(5)
    r = await page.ev('(async () => ({ f: await __flush(), log: __log.length, kept: await __kept() }))()')
    check('... and with a table open and changed, nothing is written', r, {'f': {'wrote': False, 'log': []}, 'log': 0, 'kept': {'visits': [], 'keys': []}})
    await page.close()

    page = await fresh()
    await page.ev('SM.app.openExample("students"); SM.app.showTab(SM.app.homeTab)')
    r = await page.ev('(async () => ({ box: __box(), f: await __flush(), kept: await __kept() }))()')
    check('the next visit has it off too: the box unticked, nothing written',
          (r['box']['state'], r['box']['ticked'], r['box']['heading'], r['f'], r['kept']), ('off', False, None, {'wrote': False, 'log': []}, {'visits': [], 'keys': []}))
    # the menu's item, as it is in the menu
    MENU = '''(async (label) => { [...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent.trim() === 'File').click(); await new Promise((r) => setTimeout(r, 120));
      const b = [...document.querySelectorAll('.sm-menu button')].find((x) => x.querySelector('.sm-label') && x.querySelector('.sm-label').textContent === label);
      const was = [b.getAttribute('role'), b.getAttribute('aria-checked'), b.disabled]; b.click(); await new Promise((r) => setTimeout(r, 400)); return was; })'''
    was = await page.ev(f'({MENU})("Keep Work in This Browser")')
    await until(page, '(async () => (await __kept()).visits.length === 1)()', 5)
    r = await page.ev('(async () => ({ state: SM.session.state, toast: __toast(), key: localStorage.getItem("smui.keepWork"), kept: (await __kept()).keys.map(__key).sort(), ticked: __box().ticked }))()')
    check('File > Keep Work in This Browser, a tick item, turns it on: the open table is written at once',
          (was, r), (['menuitemcheckbox', 'false', False], {'state': 'on', 'toast': ['The work of each visit is kept in this browser for the next one', False], 'key': '1', 'kept': ['V|rows|Students', 'V|table|Students'], 'ticked': True}))
    was = await page.ev(f'({MENU})("Keep Work in This Browser")')
    await until(page, 'SM.session.state === "off"')
    await asyncio.sleep(0.4)
    r = await page.ev('(async () => ({ toast: __toast(), kept: await __kept(), ticked: __box().ticked }))()')
    check('... and off again, with what was kept forgotten',
          (was, r), (['menuitemcheckbox', 'true', False], {'toast': ['Nothing is kept in this browser: what was kept is forgotten', False], 'kept': {'visits': [], 'keys': []}, 'ticked': False}))
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, '(async () => (await __kept()).visits.length === 1)()', 5)
    check('the tick box ticked again keeps the visit', await page.ev('(async () => [SM.session.state, localStorage.getItem("smui.keepWork"), (await __kept()).keys.length])()'), ['on', '1', 2])
    check('no script errors, nothing on the console (off and on)', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a notebook alone; a phone; the dark theme ----------------------------------------------------------------------------
    page = await fresh()
    await until(page, 'SM.session.earlier().length === 1')
    await page.ev('''(async () => { await __tx('readwrite', (visits, parts) => {});
      SM.notebook.open(SM.app, { name: 'Alone', cells: [{ type: 'markdown', source: 'Only this' }] }); })()''')
    f = await page.ev('__flush()')
    check('a visit with a notebook and no table is kept', f, {'wrote': True, 'log': ['put parts V|notebooks', 'put visits V']})
    await page.ev('SM.app.openExample("students")')
    await page.ev('__flush()')
    await page.ev('(() => { const nb = SM.notebook.notebooks[0]; nb.dirty = false; SM.notebook.close(SM.app, nb); })()')
    await asyncio.sleep(0.3)
    r = await page.ev('(async () => ({ open: SM.notebook.notebooks.length, f: await __flush(), keys: (await __kept()).keys.filter((k) => k.startsWith(SM.session.visit)).map(__key).sort() }))()')
    check('a notebook closed is taken out of the database, the table staying', r, {'open': 0, 'f': {'wrote': True, 'log': ['delete parts V|notebooks', 'put visits V']}, 'keys': ['V|rows|Students', 'V|table|Students']})
    await page.ev('SM.app.closeTable(SM.app.tables[0])')
    r = await page.ev('(async () => ({ f: await __flush(), mine: (await __kept()).visits.find((v) => v.id === SM.session.visit).tables.map((t) => t.name) }))()')
    check('with everything closed nothing is written: the visit stays as it was last kept', r, {'f': {'wrote': False, 'log': []}, 'mine': ['Students']})
    await page.close()

    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await until(page, 'SM.session.earlier().length === 2')
    r = await page.ev('''(() => { const b = SM.app.homeEl.querySelector('.sm-kept'), box = b.getBoundingClientRect();
      const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const bg = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
      const contrast = (e) => { const a = lum(getComputedStyle(e).color), z = lum(bg(e)); return Math.round(((Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)) * 10) / 10; };
      const inside = [...b.querySelectorAll('button, input, .sm-kept-when, .sm-kept-what')].every((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left >= 0 && q.right <= innerWidth + 0.5; });
      return { rows: b.querySelectorAll('.sm-keptlist li').length, wide: document.documentElement.scrollWidth <= innerWidth && box.right <= innerWidth + 0.5, inside,
        low: [...b.querySelectorAll('.sm-kept-when, .sm-kept-what, label, h3, .sm-kept-btns button')].map((e) => contrast(e)).filter((c) => c < 4.5),
        press: [...b.querySelectorAll('.sm-kept-btns button')].every((x) => x.getBoundingClientRect().height >= 24), theme: document.documentElement.dataset.theme }; })()''')
    check('a phone in the dark theme: the list within the screen, its buttons large enough to press, every text of it clear of its ground (4.5 to 1)',
          r, {'rows': 2, 'wide': True, 'inside': True, 'low': [], 'press': True, 'theme': 'dark'})
    await shot(page, 'session-03-phone-dark.png')
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a browser without a database, and one that refuses it ----------------------------------------------------------------
    async def without(script):
        p = await open_page('about:blank')
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': script}, session=p.sid)
        await p.call('Page.navigate', {'url': BASE + '/smui.html'}, session=p.sid)
        await asyncio.sleep(0.5)
        await started(p, hooks=False)
        await asyncio.sleep(0.6)
        return p

    SAYS = 'This window does not let the page keep work for the next visit (a private window, or the browser\'s storage is off): File > Save Project saves it to a file.'
    READ = '''(async () => { const b = SM.app.homeEl.querySelector('.sm-kept'); SM.app.openExample('students'); const wrote = await SM.session.flush();
      const b2 = SM.app.homeEl.querySelector('.sm-kept'); const items = Object.fromEntries(SM.app.menuItems('File').filter((i) => i.label && /Earlier Work|Keep Work/.test(i.label)).map((i) => [i.label, !!i.disabled]));
      return { state: SM.session.state, says: b2.textContent, box: !!b2.querySelector('input'), info: !!b2.querySelector('.info-btn'), wrote, items, tables: SM.app.tables.length }; })()'''
    WANT = {'state': 'unavailable', 'says': SAYS, 'box': False, 'info': True, 'wrote': False, 'items': {'Reopen Earlier Work': True, 'Keep Work in This Browser': True}, 'tables': 1}
    p = await without('Object.defineProperty(window, "indexedDB", { value: undefined });')
    check('a browser without a database: Home says that nothing is kept and how to save, the two items of File are off, the page works', await p.ev(READ), WANT)
    check('... and nothing is said on the console', (p.errors, p.console), ([], []))
    await p.close()
    p = await without('IDBFactory.prototype.open = function () { throw new DOMException("The operation is insecure.", "SecurityError"); };')
    check('a browser that refuses its database (a private window of some): the same', await p.ev(READ), WANT)
    check('... with one line on the console that says why', (p.errors, len(p.console), p.console[0].startswith('smui: the work of this visit is not kept in the browser:') if p.console else None), ([], 1, True))
    await p.close()

    # ---- the end: nothing of the test's left in the browser -----------------------------------------------------------------
    page = await fresh()
    await page.ev('(async () => { await SM.session.setKeeping(false); localStorage.removeItem("smui.keepWork"); })()')
    check('the test leaves nothing kept', await page.ev('__kept()'), {'visits': [], 'keys': []})
    await page.close()


asyncio.run(main())
sys.exit(check.done())
