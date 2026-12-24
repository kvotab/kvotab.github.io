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
works. A full disk is said once. A visit that another tab's tidying took
away is written anew, whole, also where the page went out of sight in the
same moment; and keeping turned off or on in another tab is so in this one.
A table's name is text. The box at phone width and in the dark theme, its
(i), and where the keyboard is after the box is redrawn.

Leaving the page: the browser is asked to ask only where work would be
lost, which is work that is in no file and that the browser does not keep.
What a file has (an example as opened, Save Table, each Export, Save
Project, a notebook saved) and what it has not (a cell, a row excluded,
hidden or labelled, a colour, a marker, the notes, the name; a table made
in the page; a notebook typed in), which rows are selected being no work;
kept and written, nothing is asked; kept, but changed a moment ago and
only now being written (a cell, a row excluded, the notes, a notebook), it
is asked about, whoever stays is told that it is kept once the write has
ended and not before (nor where it was changed again meanwhile), and
nothing is asked after that; not kept (keeping
off, a table too large, a full disk, one found only as the page goes, a
window without a database), whoever stays is told what. The browser's own
question at a real reload, stayed on and left, and a change made a moment
before one, which is in the database of the page that comes after the
question; rows selected a moment before one, which are no work and are
there too, with no question. Several looks asked for at once end, with
one write.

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
    __hold(this);
    return put.apply(this, arguments);
  };
  IDBObjectStore.prototype.delete = function (k) { __log.push(['delete', this.name, typeof k === 'string' ? k : k.lower + '*']); return del.apply(this, arguments); };
  // a write that takes its time: with __slow set, a transaction that puts is kept from ending for that many ms
  const commit = IDBTransaction.prototype.commit, held = new WeakSet();
  if (commit) IDBTransaction.prototype.commit = function () { const mine = __trans.find((x) => x.t === this); if (mine) mine.told = true; if (!held.has(this)) return commit.call(this); };
  // the transactions, and whether each was told to end by itself, not only once the page has heard its answers
  const begin = IDBDatabase.prototype.transaction;
  window.__trans = [];
  IDBDatabase.prototype.transaction = function () { const t = begin.apply(this, arguments); __trans.push({ t, told: false }); return t; };
  window.__hold = (store) => {
    if (!window.__slow || held.has(store.transaction)) return;
    held.add(store.transaction);
    const until = Date.now() + window.__slow, keep = () => { if (Date.now() < until) store.getKey('~').onsuccess = keep; };
    keep();
  };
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


LEAVE = r'''
window.__saved = [];
(() => { const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) { __saved.push(this.download); return; } return click.call(this); }; })();
// the page left, as a browser asks it: whether it asks to be asked, what it then says to whoever stays, and what would be lost
window.__leave = async () => { document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
  const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev);
  await new Promise((r) => setTimeout(r, 450));
  // (what it says comes once the write begun as it was asked has ended)
  for (let i = 0; i < 60 && ev.defaultPrevented && !document.querySelector('.sm-toast'); i++) await new Promise((r) => setTimeout(r, 50));
  const t = document.querySelector('.sm-toast');
  return { asks: ev.defaultPrevented, says: t ? t.textContent : null, risk: SM.session.atRisk() }; };
window.__risk = () => SM.session.atRisk();
window.__late = () => SM.session.pending();
window.__cell = (t, v) => { const c = t.columns.find((x) => x.dataType === 'numeric'); t.setCell(0, c.id, v); };
window.__menu = (menu, label, sub) => { let i = SM.app.menuItems(menu).find((x) => x.label === label);
  if (sub) i = (typeof i.submenu === 'function' ? i.submenu() : i.submenu).find((x) => x.label === sub);
  return i.action(SM.app); };
'''
# whether the page is in sight, as the test says from then on (window.__vis changes it)
SIGHT = 'window.__vis = "{}"; Object.defineProperty(document, "visibilityState", {{ get: () => window.__vis, configurable: true }})'
NOT_SAVED = 'Not saved to a file, and not kept in this browser: {}. File > Save Project saves everything that is open.'
KEPT_NOW = 'The last changes are kept in this browser now.'
QUIET = {'asks': False, 'says': None, 'risk': []}
KEPT = {'asks': True, 'says': KEPT_NOW, 'risk': []}       # asked about, written while the question stood, and said


def asks(*names, says=None):
    return {'asks': True, 'says': NOT_SAVED.format(says or ', '.join(names)), 'risk': list(names)}


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.5)
        await page.shot(os.path.join(SHOTS, name))


async def started(page, hooks=True):
    """Wait until the page is there; the test's hooks are in it then, and it takes itself to be out of sight: while it is in
    sight it looks every few seconds what there is to write, and on a slow computer such a look of its own came before the
    test's, which then found less to write."""
    for _ in range(120):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.session)'):
            break
        await asyncio.sleep(0.25)
    if hooks:
        await page.ev(HOOKS)
        await page.ev(SIGHT.format('hidden'))


async def until(page, expr, seconds=20):
    for _ in range(int(seconds * 10)):
        if await page.ev(expr):
            return True
        await asyncio.sleep(0.1)
    return False


async def listed_again(page):
    """Whether the page lists the one visit before it, given time on a busy computer; if not, what the browser's
    storage has: a visit that was never written is another fault than one that was read too early."""
    if await until(page, 'SM.session.earlier().length === 1'):
        return True
    return await page.ev('__kept().then((k) => ["not listed; in the storage:", k.visits.map((v) => SM.session.what(v))])')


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


async def leaving():
    """Leaving the page: asked about only where work would be lost."""
    page = await fresh()
    await page.ev('(async () => { await SM.session.setKeeping(false); await SM.session.setKeeping(true); })()')
    await page.ev(LEAVE)
    check('leaving: with nothing open nothing is asked', await page.ev('__leave()'), QUIET)
    await page.ev('window.__t = SM.app.openExample("students"); 0')
    check('... nor with a table as its source has it', (await page.ev('__leave()'), await page.ev('SM.app.unsaved().tables.length')), (QUIET, 0))

    # what the browser keeps is not lost, once it is known to be written
    await page.ev('__flush()')
    r = await page.ev('(async () => { __cell(__t, 12345); __log.length = 0; const late = __late(); const l = await __leave(); return { late, l, after: [__late(), await __leave()], unsaved: SM.app.unsaved().tables.map((t) => t.name), log: __log.map(([op, store, k]) => `${op} ${store} ${__key(k)}`).sort() }; })()')
    check('a table changed a moment ago, in a browser that keeps the work: asked about, its write being only now begun; leaving writes it, whoever stays is told that it is kept, and then nothing is asked',
          r, {'late': ['Students'], 'l': KEPT, 'after': [[], QUIET], 'unsaved': ['Students'], 'log': ['put parts V|rows|Students', 'put parts V|table|Students', 'put visits V']})
    r = await page.ev('''(async () => { const t = __t, out = {};
      t.select([1, 2, 3]); out.selected = [__late(), await __leave()]; t.select([]);
      t.setState([5], 'excluded', true); out.excluded = [__late(), await __leave(), __late(), await __leave()];
      t.setState([5], 'excluded', false); await __flush();
      const notes = t.notes; t.notes = 'Sixty of them'; out.notes = [__late(), await __leave(), __late()]; t.notes = notes; await __flush();
      return out; })()''')
    check('rows selected a moment ago are no work: nothing is asked', r['selected'], [[], QUIET])
    check('a row excluded a moment ago is asked about, and no longer once it is written', r['excluded'], [['Students'], KEPT, [], QUIET])
    check('... and so are the notes', r['notes'], [['Students'], KEPT, []])

    # keeping off: what is in no file is lost
    await page.ev('SM.session.setKeeping(false)')
    r = await page.ev('(async () => { __log.length = 0; const l = await __leave(); return [l, __log.length]; })()')
    check('keeping off: the browser is asked to ask, whoever stays is told what is not saved, and nothing is written', r, [asks('Students'), 0])
    check('... the note is no error, and stays long enough to be read', await page.ev('(() => { const t = document.querySelector(".sm-toast"); return [t.classList.contains("error"), t.getAttribute("role") || t.parentElement.getAttribute("role") || t.getAttribute("aria-live") || t.parentElement.getAttribute("aria-live")]; })()'), [False, 'status'])
    r = await page.ev('(async () => { SM.app.showTab(SM.app.tabOf(__t)); __menu("File", "Save Table (.json)"); return [__saved.splice(0), await __leave()]; })()')
    check('File > Save Table writes it to a file: nothing is asked', r, [['Students.json'], QUIET])
    r = await page.ev('(async () => { __cell(__t, 2); const a = __risk(); __menu("File", "Export", "CSV (comma separated)"); return [a, __saved.splice(0), await __leave()]; })()')
    check('changed again it is asked about; Export > CSV writes it', r, [['Students'], ['Students.csv'], QUIET])
    r = await page.ev('(async () => { __cell(__t, 3); const a = __risk(); __menu("File", "Export", "Tab separated text"); return [a, __saved.splice(0), __risk()]; })()')
    check('... and so does Tab separated text', r, [['Students'], ['Students.tsv'], []])
    r = await page.ev('(() => { __cell(__t, 4); __menu("File", "Export", "Excel workbook (.xlsx)"); return [__risk(), __saved.slice()]; })()')      # (a workbook is not written at once)
    check('... and an Excel workbook, once it is written', (r, await until(page, '__saved.length === 1', 20), await page.ev('[__risk(), __saved.splice(0)]')), ([['Students'], []], True, [[], ['Students.xlsx']]))
    r = await page.ev('(async () => { __cell(__t, 5); __menu("File", "Export", "Excel workbook (.xlsx)"); __cell(__t, 6); await new Promise((r) => setTimeout(r, 1500)); return [__saved.splice(0), __risk()]; })()')
    check('a table changed while its workbook was being written is still asked about', r, [['Students.xlsx'], ['Students']])
    r = await page.ev('(async () => { const a = __risk(); __menu("File", "Save Project (tables, reports, notebooks)"); return [a, __saved.splice(0), await __leave()]; })()')
    check('File > Save Project writes everything that is open', r, [['Students'], ['smui-project.json'], QUIET])

    # what of a table is work: which rows are selected is not
    r = await page.ev('''(() => { const t = __t, out = {}, one = (k, set, back) => { set(); const a = __risk(); back(); out[k] = [a, __risk()]; };
      t.select([1, 2, 3]); out.selected = __risk(); t.select([]);
      one('excluded', () => t.setState([5], 'excluded', true), () => t.setState([5], 'excluded', false));
      one('hidden', () => t.setState([6], 'hidden', true), () => t.setState([6], 'hidden', false));
      one('labelled', () => t.setState([7], 'labeled', true), () => t.setState([7], 'labeled', false));
      const c = t.color[8], m = t.marker[9], notes = t.notes, name = t.name;
      one('colour', () => t.setColor([8], c === 3 ? 4 : 3), () => t.setColor([8], c));
      one('marker', () => t.setMarker([9], m === 2 ? 3 : 2), () => t.setMarker([9], m));
      one('notes', () => { t.notes = 'Sixty of them'; }, () => { t.notes = notes; });
      one('name', () => { t.name = 'Pupils'; }, () => { t.name = name; });
      // two rows' states changed over are a change
      t.setState([5], 'excluded', true); SM.app.markSaved(t); t.setState([5], 'excluded', false); t.setState([6], 'excluded', true); out.moved = __risk(); t.setState([6], 'excluded', false); SM.app.markSaved(t);
      return out; })()''')
    check('which rows are selected is no work', r['selected'], [])
    for k, what in (('excluded', 'a row excluded'), ('hidden', 'a row hidden'), ('labelled', 'a row labelled'), ('colour', 'a row\'s colour'), ('marker', 'a row\'s marker'), ('notes', 'the notes'), ('name', 'the name')):
        check(f'{what} is work, and put back as the file has it, none', r[k], [['Pupils' if k == 'name' else 'Students'], []])
    check('the exclusion moved from one row to another is work', r['moved'], ['Students'])

    # tables made in the page; a new table; a notebook; reports
    r = await page.ev('''(async () => { const a = SM.app, out = {};
      const sub = __t.subset([0, 1, 2], null, 'Sub'); a.addTable(sub); out.made = await __leave();
      a.closeTable(sub); out.closed = __risk();
      const n = a.newTable(); out.empty = __risk(); n.setCell(0, n.columns[0].id, 1); out.typed = __risk().length; a.closeTable(n);
      return out; })()''')
    check('a table made in the page (a subset) is in no file from the start; closed, it is nothing to lose', (r['made'], r['closed']), (asks('Sub'), []))
    check('a new empty table is nothing to lose until something is typed in it', (r['empty'], r['typed']), ([], 1))
    await page.ev('window.__nb = SM.notebook.open(SM.app); 0')
    await asyncio.sleep(0.4)
    none = await page.ev('__risk()')
    await page.ev('__nb.cells[0].focus()')
    await page.key('x', text='x')
    await asyncio.sleep(0.2)
    r = await page.ev('(async () => { const l = await __leave(); __nb.save("ipynb"); return [l, __saved.splice(0), __risk()]; })()')
    name = await page.ev('__nb.name')
    check('a new notebook is nothing to lose; typed in, it is; saved, it is not', (none, r), ([], [asks(name), [name.replace(' ', '_') + '.ipynb'], []]))
    await page.ev('(() => { __nb.dirty = false; SM.notebook.close(SM.app, __nb); })()')
    r = await page.ev('''(() => { const rep = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [__t.columns.find((c) => c.dataType === 'numeric').id] }, options: {} }, __t, { show: false });
      const out = [SM.app.reports.length, __risk()]; SM.app.closeReport(rep, { record: false }); return out; })()''')
    check('a report is not counted: it is run again from its table', r, [1, []])
    r = await page.ev('''(async () => { const made = [1, 2, 3, 4, 5, 6].map((i) => { const t = new SM.Table({ name: 'T' + i, columns: [{ name: 'v', dataType: 'numeric', values: [i] }] }); SM.app.addTable(t, { show: false }); return t; });
      const l = await __leave(); for (const t of made.slice(1)) SM.app.closeTable(t); return l; })()''')
    check('of six tables four are named, and the rest counted', r, asks('T1', 'T2', 'T3', 'T4', 'T5', 'T6', says='T1, T2, T3, T4 and 2 more'))

    # keeping on again: only what the browser does not keep
    await page.ev('SM.session.setKeeping(true)')
    r = await page.ev('(async () => { __cell(__t, 7); await __flush(); return [SM.app.unsaved().tables.map((t) => t.name), await __leave()]; })()')
    check('keeping on again: two tables that are in no file, both kept and written, nothing asked', r, [['Students', 'T1'], QUIET])
    await page.ev('window.__nb = SM.notebook.open(SM.app); 0')
    await asyncio.sleep(0.4)
    await page.ev('__flush()')
    await page.ev('__nb.cells[0].focus()')
    await page.key('x', text='x')
    await asyncio.sleep(0.2)
    r = await page.ev('(async () => { const late = __late(); const l = await __leave(); const after = [__late(), await __leave()]; __nb.dirty = false; SM.notebook.close(SM.app, __nb); await __flush(); return [late, l, after]; })()')
    check('a notebook typed in a moment ago is asked about, and no longer once it is written', r, [[await page.ev('__nb.name')], KEPT, [[], QUIET]])
    r = await page.ev('''(async () => { window.__slow = 900; __cell(__t, 71); document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
      const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev);
      await new Promise((r) => setTimeout(r, 550));
      const early = [ev.defaultPrevented, __toast(), __late()];
      window.__slow = 0;
      for (let i = 0; i < 80 && !document.querySelector('.sm-toast'); i++) await new Promise((r) => setTimeout(r, 50));
      return [early, __toast(), __late()]; })()''')
    check('a write that takes a second: nothing is said while it is under way, and that the changes are kept once it has ended', r, [[True, None, ['Students']], [KEPT_NOW, False], []])
    r = await page.ev('''(async () => { window.__slow = 900; __cell(__t, 72); document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
      const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev);
      await new Promise((r) => setTimeout(r, 400));
      window.__slow = 0; __cell(__t, 73);                    // (changed again while the first change is being written)
      await new Promise((r) => setTimeout(r, 1300));
      const out = [ev.defaultPrevented, __toast()];
      await __flush(); out.push(__late());
      return out; })()''')
    check('changed again while that write is under way: the changes are not said to be kept, the later one being written only afterwards', r, [True, None, []])
    # the page goes while one of its looks waits for the database: that answer a page that is closed never hears
    r = await page.ev('''(async () => { await __flush(); __cell(__t, 91); __log.length = 0; __trans.length = 0;
      const puts = () => __log.filter((x) => x[0] === 'put').length, trans = () => __trans.map((x) => [x.t.mode, x.told]);
      const look = SM.session.flush(); for (let i = 0; i < 20 && !__trans.length; i++) await null;
      const out = { looking: [puts(), trans()] };
      window.dispatchEvent(new Event('pagehide')); out.going = [puts(), trans()];
      window.dispatchEvent(new Event('pagehide')); out.again = puts();
      out.wrote = await look; out.all = puts(); out.late = __late();
      const part = await __tx('readonly', (v, p) => p.get(`${SM.session.visit}|table|${__t.id}`));
      out.kept = part.columns.find((c) => c.values && c.values[0] === 91) ? 91 : null; return out; })()''')
    check('the page going while one of its looks waits for the database: what there is to write is asked for beside it before the event is over, once, and each question ends by itself',
          r, {'looking': [0, [['readonly', True]]], 'going': [3, [['readonly', True], ['readwrite', True]]], 'again': 3, 'wrote': True, 'all': 3, 'late': [], 'kept': 91})
    r = await page.ev('''(async () => { const n = SM.session.MAX_CELLS + 1; const big = new SM.Table({ name: 'Big', columns: [{ name: 'v', dataType: 'numeric', values: new Array(n).fill(1) }] });
      SM.app.addTable(big, { show: false }); await __flush(); const l = await __leave(); SM.app.markSaved(big); const filed = __risk(); SM.app.closeTable(big); await __flush(); return [l, filed]; })()''', timeout=240)
    check('a table too large to keep is asked about, alone; in a file, it is not', r, [asks('Big'), []])
    await page.ev('document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); window.__full = true; __cell(__t, 8)')
    f = await page.ev('__flush()')
    r = await page.ev('__leave()')
    await page.ev('window.__full = false')
    f2 = await page.ev('__flush()')
    check('a full disk: what could not be written is asked about, and no longer once it is written',
          (f['wrote'], r, f2['wrote'], await page.ev('__leave()')), (False, asks('Students', 'T1'), True, QUIET))
    r = await page.ev('(async () => { window.__full = true; __cell(__t, 81); const late = __late(); const l = await __leave(); window.__full = false; const f = await __flush(); return [late, l, f.wrote, await __leave()]; })()')
    check('a full disk found only as the page goes: asked at once, and whoever stays is told what is not kept', r, [['Students'], asks('Students', 'T1'), True, QUIET])

    # the browser's own question, at a real reload (a browser asks only after a press of the user's)
    await page.ev('(async () => { await SM.session.setKeeping(false); SM.app.showTab(SM.app.homeTab); window.__mark = 1; })()')
    await page.click(700, 20)
    page.dialogs.clear()
    page.accept_dialogs = False
    SAID = 'document.querySelector(".sm-toast") !== null'          # (whoever stays is told something: then the question has been answered)
    await page.ev('document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); 0')
    await page.reload(stays=SAID)
    r = await page.ev('[window.__mark, SM.app.tables.map((t) => t.name), document.querySelector(".sm-toast") ? document.querySelector(".sm-toast").textContent : null]')
    check('a real reload with work that would be lost: the browser asks, once; stayed on, the page is as it was and says what is not saved',
          (page.dialogs, r), ([{'type': 'beforeunload', 'message': ''}], [1, ['Students', 'T1'], NOT_SAVED.format('Students, T1')]))
    page.dialogs.clear()
    page.accept_dialogs = True
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    check('... left, the page is a new one', (page.dialogs, await page.ev('[window.__mark || null, SM.app.tables.length, SM.session.state]')), ([{'type': 'beforeunload', 'message': ''}], [None, 0, 'off']))
    page.dialogs.clear()
    await page.ev('window.__mark = 2; SM.app.openExample("students"); SM.app.showTab(SM.app.homeTab)')
    await page.click(700, 20)
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    check('a real reload with nothing to lose: no question', (page.dialogs, await page.ev('[window.__mark || null, SM.app.tables.length]')), ([], [None, 0]))
    # keeping turned on with nothing open, a table opened, and the page left at once: no work, so no question, and the
    # write begun as the page goes (the first of the visit, on a database that was opened as keeping was turned on) gets through
    await page.ev('(async () => { await SM.session.setKeeping(true); SM.app.openExample("students"); SM.app.showTab(SM.app.homeTab); window.__mark = 3; })()')
    await page.click(700, 20)
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    listed = await listed_again(page)
    check('a table opened a moment before a real reload, as its file has it: no question, and the next page lists the visit, written as the page went',
          (page.dialogs, await page.ev('[window.__mark || null, SM.app.tables.length]'), listed, await page.ev('SM.session.earlier().map((v) => SM.session.what(v))')), ([], [None, 0], True, ['Students (60 × 5)']))
    await page.ev('(async () => { await SM.session.forget(SM.session.earlier()[0].id); window.__t = SM.app.openExample("students"); __cell(__t, 9); await SM.session.flush(); SM.app.showTab(SM.app.homeTab); window.__mark = 3; })()')
    await page.click(700, 20)
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    listed = await listed_again(page)
    check('a real reload with a changed table that the browser has written: no question, and the next page lists the visit',
          (page.dialogs, await page.ev('[window.__mark || null, SM.app.tables.length]'), listed, await page.ev('SM.session.earlier().map((v) => SM.session.what(v))')), ([], [None, 0], True, ['Students (60 × 5)']))

    # a change made a moment before a real reload: asked about, and written while the question stands
    FIRST = '(async () => { const k = (await __kept()).keys.find((x) => /\\|table\\|/.test(x)); if (!k) return null; const part = await __tx("readonly", (v, p) => p.get(k)); return part.columns[0].values[0]; })()'
    await page.ev('''(async () => { await SM.session.forget(SM.session.earlier()[0].id);
      window.__t = new SM.Table({ name: 'Wide', columns: Array.from({ length: 10 }, (_, j) => ({ name: 'c' + j, dataType: 'numeric', values: Array.from({ length: 20000 }, (_, i) => i + j) })) });
      SM.app.addTable(__t, { show: false }); await SM.session.flush(); SM.app.showTab(SM.app.homeTab); window.__mark = 4; })()''')
    await page.click(700, 20)
    page.accept_dialogs = False
    await page.ev('document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); __t.setCell(0, __t.columns[0].id, 4242); 0')
    await page.reload(stays=SAID)
    r = await page.ev('[window.__mark, __toast(), __late()]')
    check('a table of 200,000 cells changed a moment before a real reload: the browser asks; stayed on, the page says that the changes are kept, and they are',
          (page.dialogs, r, await page.ev(FIRST)), ([{'type': 'beforeunload', 'message': ''}], [4, [KEPT_NOW, False], []], 4242))
    page.dialogs.clear()
    page.accept_dialogs = True
    page.dialog_wait = 1          # (the question stands a second, as before a person who answers it at once)
    await page.ev('__t.setCell(0, __t.columns[0].id, 4343); 0')
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    page.dialog_wait = 0
    check('... changed again and left through the question: the change is in the database of the page that comes after',
          (page.dialogs, await page.ev('window.__mark || null'), await page.ev(FIRST)), ([{'type': 'beforeunload', 'message': ''}], None, 4343))
    page.dialogs.clear()

    # what is no work is written as the page goes, with no question: the transaction is told to end before the page is gone
    ROWS = '(async () => { const k = (await __kept()).keys.find((x) => /\\|rows\\|/.test(x)); if (!k) return null; const part = await __tx("readonly", (v, p) => p.get(k)); return [3, 4, 5].map((i) => part.state[i] & 1); })()'
    await page.ev('(async () => { await SM.session.reopen(SM.session.earlier()[0].id); window.__t = SM.app.tables[0]; SM.app.showTab(SM.app.homeTab); window.__mark = 5; })()', timeout=60)
    await page.click(700, 20)
    before = await page.ev(ROWS)
    await page.ev('__t.select([3, 4]); 0')
    await page.reload()
    await started(page)
    await page.ev(LEAVE)
    check('rows selected a moment before a real reload: no question, and the selection is in the database of the page that comes after',
          (before, page.dialogs, await page.ev('window.__mark || null'), await page.ev(ROWS)), ([0, 0, 0], [], None, [1, 1, 0]))

    # looks asked for on top of one another end (a look under way, the page hidden, the page left), and write once
    await page.ev('window.__t = SM.app.openExample("students"); 0')
    try:
        r = await page.ev('''(async () => { __cell(__t, 10); __log.length = 0;
          const all = Promise.all([SM.session.flush(), SM.session.flush(), SM.session.flush()]);
          const got = await Promise.race([all, new Promise((r) => setTimeout(() => r('never'), 4000))]);
          await new Promise((r) => setTimeout(r, 300));
          return { got, records: __log.filter((x) => x[0] === 'put' && x[1] === 'visits').length, tables: __log.filter((x) => x[0] === 'put' && /\\|table\\|/.test(String(x[2]))).length }; })()''', timeout=15)
    except Exception as e:
        r = f'the page stopped answering ({type(e).__name__})'
    check('three looks asked for at once all end, the table written once', r, {'got': [True, True, True], 'records': 1, 'tables': 1})
    check('no script errors, nothing on the console (leaving)', (page.errors, page.console), ([], []))
    await page.close()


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
    await page.ev('''(() => { window.__vis = 'visible'; __log.length = 0; SM.app.tables[0].select([20], 'add'); })()''')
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
          ['Home', 'Work kept in this browser', ['What is kept', 'Opening it again', 'How long', 'Turning it off', 'Leaving the page']])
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
    check('... what was opened is in no file: the tables and the notebook are work that the browser keeps, so nothing is asked on leaving',
          await page.ev('[SM.app.unsaved().tables.length, SM.app.unsaved().notebooks.length, SM.session.atRisk()]'), [3, 1, []])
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
    TAKEN = '__tx("readwrite", (visits, parts) => { const v = SM.session.visit; visits.delete(v); parts.delete(IDBKeyRange.bound(`${v}|`, `${v}|\\uffff`)); })'
    WHOLE = {'wrote': True, 'log': ['put parts V|rows|Students', 'put parts V|table|Students', 'put visits V']}
    await page.ev(f'(async () => {{ await {TAKEN}; SM.app.tables[0].select([4]); }})()')
    f = await page.ev('__flush()')
    check('the visit taken away (another tab\'s tidying): it is written again whole', f, WHOLE)
    r = await page.ev(f'''(async () => {{ await {TAKEN}; SM.app.tables[0].select([5]);
      __log.length = 0; await SM.session.flush({{ now: true }}); const going = __log.map(([op, store, k]) => `${{op}} ${{store}} ${{__key(k)}}`).sort();
      return {{ going, next: await __flush(), then: await __flush() }}; }})()''')
    check('... taken away, and the page out of sight a moment after a change, when there is no time to look: the next look writes the visit whole, and then nothing',
          r, {'going': ['put parts V|rows|Students', 'put visits V'], 'next': WHOLE, 'then': {'wrote': False, 'log': []}})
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
    await page.ev(SIGHT.format('visible') + '; SM.app.tables[0].select([40]); __log.length = 0')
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
    # the same switch in another tab that has the page open
    other = await fresh()
    await until(other, 'SM.session.earlier().length === 1 && __box().rows.length === 1')      # (its list drawn: the box stands still)
    await click_on(other, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, 'SM.session.state === "off"', 10)
    await asyncio.sleep(0.4)
    r = await page.ev('(async () => { SM.app.tables[0].select([12]); return { state: SM.session.state, ticked: __box().ticked, f: await __flush(), kept: await __kept() }; })()')
    check('turned off in another tab, it is off in this one too: the box unticked, and nothing written of what is open here',
          r, {'state': 'off', 'ticked': False, 'f': {'wrote': False, 'log': []}, 'kept': {'visits': [], 'keys': []}})
    await click_on(other, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, '(async () => SM.session.state === "on" && (await __kept()).visits.length === 1)()', 10)
    r = await page.ev('(async () => ({ state: SM.session.state, ticked: __box().ticked, kept: (await __kept()).keys.map(__key).sort() }))()')
    check('... and turned on there, on here, what is open here being kept again', r, {'state': 'on', 'ticked': True, 'kept': ['V|rows|Students', 'V|table|Students']})
    check('no script errors, nothing on the console (off and on)', (page.errors, page.console, other.errors, other.console), ([], [], [], []))
    await other.close()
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
    READ = '''(async () => { const b = SM.app.homeEl.querySelector('.sm-kept'); const t = SM.app.openExample('students'); const wrote = await SM.session.flush();
      const risk = [SM.session.atRisk()]; t.setCell(0, t.columns.find((c) => c.dataType === 'numeric').id, 5); risk.push(SM.session.atRisk());
      const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); risk.push(ev.defaultPrevented);
      const b2 = SM.app.homeEl.querySelector('.sm-kept'); const items = Object.fromEntries(SM.app.menuItems('File').filter((i) => i.label && /Earlier Work|Keep Work/.test(i.label)).map((i) => [i.label, !!i.disabled]));
      return { state: SM.session.state, says: b2.textContent, box: !!b2.querySelector('input'), info: !!b2.querySelector('.info-btn'), wrote, items, tables: SM.app.tables.length, risk }; })()'''
    # (risk: nothing to lose with a table as its source has it; changed, the table, and the browser is asked to ask)
    WANT = {'state': 'unavailable', 'says': SAYS, 'box': False, 'info': True, 'wrote': False, 'items': {'Reopen Earlier Work': True, 'Keep Work in This Browser': True}, 'tables': 1, 'risk': [[], ['Students'], True]}
    p = await without('Object.defineProperty(window, "indexedDB", { value: undefined });')
    check('a browser without a database: Home says that nothing is kept and how to save, the two items of File are off, the page works, and a changed table is asked about', await p.ev(READ), WANT)
    check('... and nothing is said on the console', (p.errors, p.console), ([], []))
    await p.close()
    p = await without('IDBFactory.prototype.open = function () { throw new DOMException("The operation is insecure.", "SecurityError"); };')
    check('a browser that refuses its database (a private window of some): the same', await p.ev(READ), WANT)
    check('... with one line on the console that says why', (p.errors, len(p.console), p.console[0].startswith('smui: the work of this visit is not kept in the browser:') if p.console else None), ([], 1, True))
    await p.close()

    # ---- leaving the page -----------------------------------------------------------------------------------------------------
    await leaving()

    # ---- the end: nothing of the test's left in the browser -----------------------------------------------------------------
    page = await fresh()
    await page.ev('(async () => { await SM.session.setKeeping(false); localStorage.removeItem("smui.keepWork"); })()')
    check('the test leaves nothing kept', await page.ev('__kept()'), {'visits': [], 'keys': []})
    await page.close()


asyncio.run(main())
sys.exit(check.done())
