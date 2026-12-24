#!/usr/bin/env python3
"""smui.html in a real browser: the bar above a report, and its tables copied (smui-report.js, smui-rtcopy.js).

Contents: the outline boxes with those inside others set in; one chosen is
opened with those it is in, scrolled to and given the keyboard; Open All and
Close All; submenus in a report of a great many boxes; no such button where
there is one box only. Boxes opened and closed by their triangles, one after
another, leave no failure banner. Redo > Duplicate Report: the same analysis
in a report of its own, numbered, and changed without changing the first;
Rename Report: on the tab, at the head, kept in a project, let go by an empty
name, no step of Undo. A report scrolled while it is being made, or while it
runs again, stays where it was scrolled to.

Copy Table, by a right click on any table of a report: a table and a text on
the clipboard, with the digits shown and plain minus signs; Copy Table As with
all digits, with true minus signs, as Markdown and as LaTeX; a list of two
columns; a crosstab, whose stacked numbers get rows and names of their own; an
Effect Summary, whose bars are left out; stepwise's ticked boxes; a table that
shows its first rows only is copied whole; texts that look like markup stay
texts; a clipboard that refuses is told of. Make into Data Table, under a
name that no other table has. The (i); the dark theme; a phone, where the
fields of a dialog are written large enough not to zoom the page and none
reaches past the screen.

The forms themselves are in test-rtcopy.js. The clipboard is the test's own:
nothing reaches the computer's.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-reportbar.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import json
import os
import sys

from cdp import BASE, Checks, Hand, open_page, wait_engine

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(40); } return null; };
window.T = () => SM.app.current;
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__made = () => {
  const rng = SM.util.rng('bar'), n = 144, c = { group: [], answer: [], site: [], x: [], y: [], z: [] };
  for (let i = 0; i < n; i++) {
    c.group.push('abc'[i % 3]); c.answer.push(rng.u() < 0.5 ? 'yes' : '<b>no</b>'); c.site.push(`site ${String(1 + (i % 12)).padStart(2, '0')}`);
    c.x.push(+rng.normal(-2, 3).toFixed(3)); c.y.push(+(2 * c.x[i] - 3 + 4 * rng.normal()).toFixed(4)); c.z.push(+rng.normal(3, 2).toFixed(3));
  }
  const t = new SM.Table({ name: 'Trial', columns: Object.entries(c).map(([name, values]) => ({ name, dataType: typeof values[0] === 'string' ? 'character' : 'numeric', values })) });
  SM.app.addTable(t);
  window.__t = t;
  return [t.nrows, t.columns.length];
};
window.__open = async (id, roles, options = {}, more = {}) => {
  const ids = Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, v.map((c) => __t.col(c).id)]));
  const rep = SM.app.openReport(SM.platforms.get(id), { roles: ids, options, ...more }, __t);
  await Promise.race([new Promise((r) => rep.on('done', r)), __s(60000)]);
  await __s(120);
  window.R = rep;
  return rep.title;
};
window.__effects = (...names) => ({ effects: names.map((n) => ({ cols: [__t.col(n).id] })) });
// the boxes: + open, - closed, two blanks a level
window.__boxes = () => R.outlines().map((x) => `${'  '.repeat(x.depth)}${x.o.isOpen ? '+' : '-'} ${x.title}`);
window.__menus = () => [...document.querySelectorAll('.sm-menu')].map((m) => [...m.querySelectorAll(':scope > button')].map((b) => b.querySelector('.sm-label').textContent + (b.disabled ? ' (off)' : '')));
window.__item = (label, nth = 0) => __mid([...[...document.querySelectorAll('.sm-menu')].pop().querySelectorAll(':scope > button')].filter((b) => b.querySelector('.sm-label').textContent === label)[nth]);
window.__toast = () => { const t = [...document.querySelectorAll('.sm-toast')].pop(); return t ? t.textContent : null; };
window.__quiet = () => document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
window.__tabs = () => SM.app.tabs.map((t) => t.title);
window.__front = () => SM.app.activeTab.title;
// the test's own clipboard
window.__clip = null; window.__refuse = false;
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
  write: async (items) => { if (__refuse) throw new DOMException('no', 'NotAllowedError'); const out = {}; for (const it of items) for (const ty of it.types) out[ty] = await (await it.getType(ty)).text(); window.__clip = out; },
  writeText: async (text) => { if (__refuse) throw new DOMException('no', 'NotAllowedError'); window.__clip = { 'text/plain': text }; },
} });
window.__table = (k) => [...R.content.querySelectorAll('table')][k];
'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.4)
        await page.shot(os.path.join(SHOTS, name))


async def started(page, engine=True):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.rtcopy && SM.platforms.get("circular"))'):
            break
        await asyncio.sleep(0.2)
    if engine:
        check('the engine starts', await wait_engine(page), 'ready')
    await page.ev(HELPERS)


async def copied(page, hand, table, *path):
    """The items `path` of the menu that a right click on a table opens; what is on the clipboard then."""
    await page.ev('window.__clip = null; __quiet()')
    await page.ev(f'{table}.scrollIntoView({{ block: "center" }})')
    await hand.click(await page.ev(f'__mid({table}.querySelector("tbody td"), 0.5, 0.5)'), button='right')
    for label in path:
        await asyncio.sleep(0.12)
        at = await page.ev(f'__item({json.dumps(label)})')
        if not at:
            return f'no {label} in {await page.ev("__menus()")}'
        await hand.click(at)
    await page.ev('__until(() => window.__clip || __toast(), 3000)')
    return await page.ev('window.__clip')


async def contents(page, hand):
    ev = page.ev
    check('a report of three columns', await ev("__open('distribution', { y: ['x', 'y', 'group'] })", timeout=150), 'Distributions')
    r = await ev('[...R.bar.querySelectorAll("button")].filter((b) => b.offsetParent && b.textContent).map((b) => b.textContent)')
    check('the buttons above it', r, ['Redo ▾', 'Python code', 'Save ▾', 'Contents ▾'])
    await hand.click(await ev('__mid(R.partsBtn)'))
    await asyncio.sleep(0.1)
    names = ['Distributions', 'x', 'Quantiles', 'Summary Statistics', 'y', 'Quantiles', 'Summary Statistics', 'group', 'Frequencies']
    check('Contents lists its boxes', (await ev('__menus()'))[0], ['Open All (off)', 'Close All', *names])
    lefts = await ev('[...document.querySelectorAll(".sm-menu > button .sm-label")].slice(2).map((e) => Math.round(e.getBoundingClientRect().left))')
    check('... those inside others set in', [lefts[1] > lefts[0], lefts[2] > lefts[1], lefts[4] == lefts[1], lefts[8] == lefts[2]], [True] * 4)
    await shot(page, 'bar-01-contents.png')
    await hand.click(await ev('__item("Frequencies")'))
    check('one chosen is scrolled to, and has the keyboard', await ev('''(async () => { const o = R.outlines()[8].o; await __until(() => { const a = o.head.getBoundingClientRect(), b = R.body.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom; }, 3000);
      const a = o.head.getBoundingClientRect(), b = R.body.getBoundingClientRect(); return [a.top >= b.top - 1 && a.bottom <= b.bottom, R.body.scrollTop > 300, document.activeElement === o.toggleBtn, document.querySelectorAll('.sm-menu').length]; })()'''), [True, True, True, 0])
    await hand.click(await ev('__mid(R.partsBtn)'))
    await hand.click(await ev('__item("Close All")'))
    closed = ['+ Distributions', '  - x', '    - Quantiles', '    - Summary Statistics', '  - y', '    - Quantiles', '    - Summary Statistics', '  - group', '    - Frequencies']
    check('Close All closes every box but the outermost', await ev('__boxes()'), closed)
    await hand.click(await ev('__mid(R.partsBtn)'))
    await asyncio.sleep(0.05)
    check('... and is not to be chosen then', (await ev('__menus()'))[0][:2], ['Open All', 'Close All (off)'])
    await hand.click(await ev('__item("Quantiles", 1)'))
    await asyncio.sleep(0.1)
    now = list(closed)
    now[4], now[5] = '  + y', '    + Quantiles'
    check('a closed one is opened, with the one it is in', await ev('__boxes()'), now)
    await hand.click(await ev('__mid(R.partsBtn)'))
    await hand.click(await ev('__item("Open All")'))
    check('Open All opens them all', await ev('__boxes().every((b) => b.trim()[0] === "+")'), True)

    # every box closed and opened again by its own triangle
    await ev('window.__banner = []; new MutationObserver(() => { const b = document.querySelector(".failure-banner"); if (b && b.textContent) __banner.push(b.textContent); }).observe(document.body, { childList: true, subtree: true, attributes: true })')
    n = await ev('R.outlines().length')
    for want in (False, True):
        for k in (range(1, n) if want else range(n - 1, 0, -1)):
            at = await ev(f'(() => {{ const b = R.outlines()[{k}].o.toggleBtn; b.scrollIntoView({{ block: "center" }}); return __mid(b); }})()')
            await hand.click(at)
            await asyncio.sleep(0.05)
    check('boxes closed and opened one after another: no failure banner, nothing on the console', [await ev('__boxes().every((b) => b.trim()[0] === "+")'), await ev('__s(400).then(() => __banner.slice(0, 1))'), page.console], [True, [], []])
    r = await ev('''(() => { const b = R.content.querySelector('.kvot-summary-tools'), s = b.parentElement.querySelector('.kvot-summary-room'); const p = b.getBoundingClientRect(), q = s.getBoundingClientRect(); return [p.width > 50, Math.abs(p.left - q.left) < 1.5, Math.abs(p.top - q.top) < 1.5]; })()''')
    check('... and the buttons of each code block are at their place on its line', r, [True, True, True])

    # a report drawn again: the lines of its code blocks have their height before the browser has laid them out, so that the
    # reader's place, which is put back as the report is drawn, is the same place a moment later
    r = await ev('''(async () => { const heads = () => [...R.content.querySelectorAll('.sm-ob-head')], top = (h) => Math.round(h.getBoundingClientRect().top);
      R.body.scrollTop = 500; await __s(300);
      const k = heads().findIndex((h) => top(h) > R.body.getBoundingClientRect().top + 60), was = top(heads()[k]), codes = R.content.querySelectorAll('.sm-code').length;
      const done = new Promise((r) => R.on('done', r)); R.run(); await done;
      const tall = R.content.offsetHeight; for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r));
      return [codes > 3, R.content.offsetHeight - tall, top(heads()[k]) - was]; })()''')
    check('a report drawn again is at once as tall as it stays, and what the reader has in front of them stays where it was', r, [True, 0, 0])


async def duplicates(page, hand):
    ev = page.ev

    async def redo(label):
        await hand.click(await ev('__mid([...R.bar.querySelectorAll("button")].find((b) => b.textContent === "Redo ▾"))'))
        await asyncio.sleep(0.1)
        await hand.click(await ev(f'__item({json.dumps(label)})'))

    await ev('window.A = R')
    await redo('Duplicate Report')
    r = await ev('''(async () => { const b = await __until(() => SM.app.reports.find((x) => x !== A && x.content.querySelector('table')), 60000); window.R = b; await __s(200); return [__tabs(), __front(), b.content.querySelector('.sm-ob-head').textContent.trim(), __boxes().length, b.spec === A.spec, b.spec.roles === A.spec.roles]; })()''', timeout=90)
    check('Duplicate Report opens the same analysis beside it, numbered, in front', r, [['Home', 'Trial', 'Distributions', 'Distributions (2)'], 'Distributions (2)', 'Distributions (2)', 9, False, False])
    r = await ev('''(async () => { R.spec.options['x:quantiles'] = false; const n0 = A.content.querySelectorAll('table').length; const again = new Promise((r) => R.on('done', r)); R.run(); await again; return [A.spec.options['x:quantiles'] === undefined, A.content.querySelectorAll('table').length === n0, A.title]; })()''', timeout=90)
    check('... and a change of it is no change of the first, nor is its number', r, [True, True, 'Distributions'])

    steps = await ev('SM.app.undoStack.length')
    await redo('Rename Report…')
    await asyncio.sleep(0.25)
    r = await ev('(() => { const d = document.querySelector(".sm-dialog"); const i = d && d.querySelector("input[type=text], input:not([type])"); return d ? [d.querySelector("h2").textContent, i.value, document.activeElement === i] : null; })()')
    check('Rename Report asks for the name, the one it has filled in', r, ['Rename Report', 'Distributions (2)', True])
    await hand.key('a', hand.META, 'selectAll')
    await hand.type('Lengths, May')
    await hand.key('Enter')
    r = await ev('''(async () => { await __until(() => __front() === 'Lengths, May' && R.content.querySelector('.sm-ob-head')?.textContent.trim() === 'Lengths, May', 20000); return [__tabs(), R.content.querySelector('.sm-ob-head').textContent.trim(), SM.app.undoStack.length]; })()''', timeout=40)
    check('... which stands on its tab and at its head, and is no step of Undo', r, [['Home', 'Trial', 'Distributions', 'Lengths, May'], 'Lengths, May', steps])
    # (what the page would save is taken before it reaches the disk)
    r = await ev('''(async () => { const got = [], click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) got.push([this.download, fetch(this.href).then((x) => x.text())]); else click.call(this); };
      R.saveMenu().find((i) => i.label.startsWith('Save Python Script')).action(); SM.app.saveProject(); await __s(150); HTMLAnchorElement.prototype.click = click;
      const project = JSON.parse(await got[1][1]); return [got.map((x) => x[0]), project.reports.map((x) => x.spec.options.reportName || null)]; })()''')
    check('... names the files saved from the report, and is kept in a project', r, [['Lengths_May.py', 'smui-project.json'], [None, 'Lengths, May']])
    await redo('Duplicate Report')
    r = await ev('(async () => { await __until(() => __front() === "Lengths, May (2)", 20000); await __s(300); const b = SM.app.reports[SM.app.reports.length - 1]; SM.app.closeReport(b); return b.title; })()', timeout=40)
    check('a duplicate of a report with its own name takes that name, numbered', r, 'Lengths, May (2)')
    await ev('SM.app.showTab(SM.app.tabOf(R))')
    await redo('Rename Report…')
    await asyncio.sleep(0.25)
    await hand.key('a', hand.META, 'selectAll')
    await hand.key('Backspace', vk=8)
    await hand.key('Enter')
    r = await ev('(async () => { await __until(() => __front() !== "Lengths, May", 20000); return [__front(), R.spec.options.reportName === undefined]; })()', timeout=40)
    check('an empty name: called after its analysis again', r, ['Distributions (2)', True])
    await ev('SM.app.closeReport(R); window.R = A; SM.app.showTab(SM.app.tabOf(A))')

    check('a report of twelve groups', await ev("__open('distribution', { y: ['x'], by: ['site'] })", timeout=150), 'Distribution')
    await page.away()
    r = await ev('(() => { R.partsBtn.click(); const m = __menus()[0]; return [R.outlines().length, m.length, m.slice(0, 5)]; })()')
    check('... has a submenu for each group, not one long list', [r[0] > 30, r[1] < 20], [True, True])
    r = await ev('''(async () => { const b = [...document.querySelectorAll('.sm-menu > button')].find((x) => x.classList.contains('sm-sub') && /site 11/.test(x.textContent)); if (!b) return __menus()[0]; b.click(); await __s(120); const sub = __menus()[1]; const m = [...document.querySelectorAll('.sm-menu')][1]; m.querySelector('button').click();
      const o = R.outlines().find((x) => /site 11/.test(x.title)).o; await __until(() => { const a = o.head.getBoundingClientRect(), c = R.body.getBoundingClientRect(); return a.top >= c.top - 1 && a.bottom <= c.bottom; }, 3000); const a = o.head.getBoundingClientRect(), c = R.body.getBoundingClientRect(); return [sub.length > 1, a.top >= c.top - 1 && a.bottom <= c.bottom]; })()''')
    check('... whose first item is the group\'s own box', r, [True, True])
    await ev('SM.app.closeReport(R)')
    r = await ev("(async () => { const title = await __open('bivariate', { y: ['y'], x: ['x'] }); const out = [title, R.outlines().length, R.partsBtn.hidden, R.partsBtn.offsetParent === null]; SM.app.closeReport(R); window.R = A; SM.app.showTab(SM.app.tabOf(A)); return out; })()", timeout=90)
    check('a report of one box has no Contents', r, ['Bivariate Fit of y By x', 1, True, True])


async def copying(page, hand):
    ev = page.ev
    # an ordinary table: the quantiles of x
    shown = await ev('[...__table(0).tBodies[0].rows].map((r) => [...r.cells].map((c) => c.textContent).join("\\t").replace(/−/g, "-")).join("\\n")')
    r = await copied(page, hand, '__table(0)', 'Copy Table')
    check('Copy Table: the text, with the digits shown and plain minus signs', [r['text/plain'], '-' in shown, '−' in r['text/plain'], await ev('__toast()')], ['\t\tValue\n' + shown, True, False, 'Table copied'])
    h = await ev('''(() => { const d = new DOMParser().parseFromString(__clip['text/html'], 'text/html'), t = d.querySelector('table'); return [t.rows.length, [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.trim()).join('\\t')).slice(1).join('\\n'), t.rows[1].cells[2].style.textAlign, t.tHead.rows[0].cells[2].style.borderTop !== '', /−/.test(t.textContent)]; })()''')
    check('... and the table, for a document or a spreadsheet', h, [12, shown, 'right', True, False])
    r = await copied(page, hand, '__table(0)', 'Copy Table As', 'With All Digits')
    want = await ev('__table(0)._rt.rows.map((x) => String(x[__table(0)._rt.columns[2].key]))')
    check('... As > With All Digits: every number whole', [r['text/plain'].split('\n')[k + 1].split('\t')[2] for k in range(11)], want)
    r = await copied(page, hand, '__table(0)', 'Copy Table As', 'With True Minus Signs (−)')
    check('... As > With True Minus Signs: in the table for a document, and plain in the text', ['−' in r['text/html'], '>-' in r['text/html'], '−' in r['text/plain']], [True, False, False])
    r = await copied(page, hand, '__table(0)', 'Copy Table As', 'Markdown')
    check('... As > Markdown', [r['text/plain'].split('\n')[1], len(r['text/plain'].strip().split('\n')), 'text/html' in r], ['| :-- | :-- | --: |', 13, False])
    r = await copied(page, hand, '__table(0)', 'Copy Table As', 'LaTeX')
    check('... As > LaTeX', [r['text/plain'].split('\n')[0], '100.0\\%' in r['text/plain']], ['\\begin{tabular}{llr}', True])
    r = await copied(page, hand, '__table(1)', 'Copy Table')
    check('a list of names and values', [x.split('\t')[0] for x in r['text/plain'].split('\n')], ['Mean', 'Std Dev', 'Std Err Mean', 'Upper 95% Mean', 'Lower 95% Mean', 'N'])

    # refused, and markup
    await ev("window.__refuse = true; document.execCommand = () => false; __quiet()")
    await copied(page, hand, '__table(0)', 'Copy Table')
    check('a clipboard that refuses is told of', await ev('__until(() => __toast(), 3000)'), 'Copying was refused by the browser')
    await ev('window.__refuse = false; delete document.execCommand')

    # made into data tables
    for want in ('Quantiles', 'Quantiles 2'):
        await ev('SM.app.showTab(SM.app.tabOf(R))')
        await copied(page, hand, '__table(0)', 'Make into Data Table')
        r = await ev('__until(() => SM.app.activeTab.title.startsWith("Quantiles"), 3000).then(() => [T().name, T().nrows, T().columns[2].isNumeric, T().columns[2].values[0] === R.content.querySelector("table")._rt.rows[0][R.content.querySelector("table")._rt.columns[2].key]])')
        check(f'Make into Data Table: {want}, its numbers whole', r, [want, 11, True, True])

    # a table that shows its first rows only
    await ev('''(() => { SM.app.showTab(SM.app.tabOf(R)); const t = SM.report.rt({ columns: [{ key: 'n', label: 'n', fmt: 'int' }, { key: 'w', label: 'word', fmt: 'text' }], rows: Array.from({ length: 12 }, (_, i) => ({ n: i + 1, w: `w${i + 1}` })) }, { maxRows: 5 }); t.id = 'long'; R.content.append(t); })()''')
    r = await copied(page, hand, 'document.getElementById("long")', 'Copy Table')
    check('a table that shows five of its twelve rows is copied whole', [await ev('document.getElementById("long").tBodies[0].rows.length'), r['text/plain'].split('\n')[0], len(r['text/plain'].split('\n')), r['text/plain'].split('\n')[-1]], [6, 'n\tword', 13, '12\tw12'])
    await ev('document.getElementById("long").remove()')

    # a crosstab: the tables that a platform draws itself
    await ev("__open('bivariate', { y: ['answer'], x: ['group'] })", timeout=90)
    r = await copied(page, hand, '__table(0)', 'Copy Table')
    lines = r['text/plain'].split('\n')
    check('a crosstab: a row for each number that its cells stack, with its name', [lines[0], [x.split('\t')[:2] for x in lines[1:5]], lines[5].split('\t')[:2], lines[-1].split('\t')[:2], {len(x.split('\t')) for x in lines}],
          ['\t\t<b>no</b>\tyes\tTotal', [['a', 'Count'], ['', 'Total %'], ['', 'Col %'], ['', 'Row %']], ['b', 'Count'], ['', 'Total %'], {5}])
    check('... its counts add up', [sum(int(x.split('\t')[k]) for x in lines if x.split('\t')[1] == 'Count' and x.split('\t')[0] in 'abc') == int(lines[-2].split('\t')[k]) for k in (2, 3, 4)], [True] * 3)
    check('... a level that looks like markup is a text', ['&lt;b&gt;no&lt;/b&gt;' in r['text/html'], '<b>no' in r['text/html']], [True, False])
    await copied(page, hand, '__table(0)', 'Make into Data Table')
    r = await ev('__until(() => T() !== __t, 3000).then(() => [T().name, T().columns.map((c) => c.name), [...T().columns[0].values].slice(0, 6), [...T().columns[1].values].slice(0, 5), T().columns[4].isNumeric])')
    check('... and as a data table has the level on each of its rows', r, ['group by answer', ['Column 1', 'Column 2', '<b>no</b>', 'yes', 'Total'], ['a', 'a', 'a', 'a', 'b', 'b'], ['Count', 'Total %', 'Col %', 'Row %', 'Count'], True])
    await ev('SM.app.closeTable(T()); SM.app.closeReport(R)')

    await ev("__open('fitmodel', { y: ['z'] }, { personality: 'standard' }, __effects('x', 'group', 'answer'))", timeout=90)
    r = await copied(page, hand, 'R.content.querySelector(".sm-fm-esum")', 'Copy Table')
    check('an Effect Summary: its bars left out', [r['text/plain'].split('\n')[0], len(r['text/plain'].split('\n')), sorted(x.split('\t')[0] for x in r['text/plain'].split('\n')[1:])], ['Source\tLogWorth\tPValue', 4, ['answer', 'group', 'x']])
    await copied(page, hand, 'R.content.querySelector(".sm-fm-esum")', 'Make into Data Table')
    r = await ev('__until(() => T() !== __t, 3000).then(() => [T().name, T().columns.map((c) => [c.name, c.dataType])])')
    check('... as a data table its p-values are numbers', r, ['Effect Summary', [['Source', 'character'], ['LogWorth', 'numeric'], ['PValue', 'numeric']]])
    await ev('SM.app.closeTable(T()); SM.app.closeReport(R)')
    await ev("__open('fitmodel', { y: ['y'] }, { personality: 'stepwise' }, __effects('x', 'group', 'z'))", timeout=90)
    a = await copied(page, hand, 'R.content.querySelector(".sm-fm-swtable")', 'Copy Table')
    await ev('(async () => { const again = new Promise((r) => R.on("done", r)); R.content.querySelector(".sm-fm-swtable input[aria-label^=Entered]").click(); await again; await __s(150); })()', timeout=90)
    b = await copied(page, hand, 'R.content.querySelector(".sm-fm-swtable")', 'Copy Table')
    check('stepwise: a ticked box is a ✓, and boxes with none ticked are left out', [a['text/plain'].split('\n')[0].split('\t')[0], b['text/plain'].split('\n')[0].split('\t')[:2], [x.split('\t')[0] for x in b['text/plain'].split('\n')[1:]]], ['Parameter', ['Entered', 'Parameter'], ['', '✓', '', '']])
    await ev('SM.app.closeReport(R)')


async def reading(page):
    """A report read while the rest of it is worked out: an analysis of the test's own, of three parts, that goes on when it is told to."""
    r = await page.ev('''(async () => {
      SM.platforms.register({ id: 'bar-slow-test', label: 'Slow Test', render: async (ctx) => {
        for (let part = 1; part <= 3; part++) {
          ctx.outline(`Part ${part}`).add(...Array.from({ length: 80 }, (_, k) => SM.util.el('p', { text: `line ${k}` })));
          await new Promise((go) => { window.__at = { part, go }; });
        }
      } });
      const at = (part) => __until(() => window.__at && __at.part === part), on = (part) => { const { go } = __at; window.__at = null; go(); return part ? at(part) : null; };
      const done = () => new Promise((r) => R.on('done', r));
      window.R = SM.app.openReport(SM.platforms.get('bar-slow-test'), { roles: {}, options: {} }, __t);
      const b = R.body, out = [[], []];
      let end = done();
      await at(1); b.scrollTop = 250; await on(2); await __s(80); out[0].push(b.scrollTop); b.scrollTop = 1500; await on(3); on(); await end; await __s(80); out[0].push(b.scrollTop);
      end = done(); window.__at = null; void R.run();
      await at(1); b.scrollTop = 700; await on(2); await on(3); out[1].push(b.classList.contains('is-running'), R.outlines().length); on(); await end; await __s(80); out[1].push(b.scrollTop);
      SM.app.closeReport(R);
      return out; })()''')
    check('a report scrolled while it is being made: the view stays where it is as the rest comes, and when that is all', r[0], [250, 1500])
    check('... and scrolled while it runs again, the last one in sight until then', r[1], [True, 4, 700])


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)
    hand = Hand(page)
    check('the table of the test', await page.ev('__made()'), [144, 6])
    await contents(page, hand)
    await duplicates(page, hand)
    await copying(page, hand)
    await reading(page)
    await page.ev("window.R = SM.app.reports[0]; SM.app.showTab(SM.app.tabOf(R)); R.bar.querySelector('.kvot-info-slot button').click()")
    r = await page.ev('''__until(() => { const h = [...document.querySelectorAll('.info-panel h2, .info-panel h3')].find((x) => x.textContent === 'Working with a report'); return h && h.offsetParent; }, 3000).then((x) => !!x)''')
    check('the (i) at the right end of the bar', r, True)
    await shot(page, 'bar-02-info.png')
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a phone: the bar, Contents, and the fields of the dialogs ----------------------------------------
    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await page.ev('__made()')
    await page.ev("__open('distribution', { y: ['x', 'group'] })", timeout=150)
    r = await page.ev('''(async () => { const inside = (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
      const bar = [...R.bar.querySelectorAll('button')].filter((b) => b.offsetParent).every(inside); R.partsBtn.click(); await __s(150); const m = document.querySelector('.sm-menu'); const menu = inside(m); SM.ui.closeMenus(0);
      const mb = document.querySelector('.sm-menubar'); return [bar, menu, document.documentElement.scrollWidth <= innerWidth, mb.scrollWidth > mb.clientWidth, mb.offsetHeight - mb.clientHeight <= 1]; })()''')
    check('a phone, the dark theme: the bar\'s buttons and Contents within the screen; the menu bar goes on to the side, with no scroll bar under its names', r, [True] * 5)
    await shot(page, 'bar-03-phone.png')
    r = await page.ev('''(async () => { const small = [], wide = [];
      const see = (where) => { const d = [...document.querySelectorAll('.sm-dialog')].pop(); if (!d) { small.push(`${where}: no dialog`); return; }
        for (const e of d.querySelectorAll('input, select, textarea')) if (e.getClientRects().length && !/checkbox|radio|range|color|file/.test(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16) { small.push(`${where}: ${e.tagName} ${e.className}`); break; }
        const b = d.querySelector('.sm-dialog-body'); if (b.scrollWidth > b.clientWidth + 1) wide.push(`${where}: ${b.scrollWidth} in ${b.clientWidth}`); };
      const shut = async () => { document.querySelectorAll('.sm-dialog').forEach((d) => { const b = [...d.querySelectorAll('button')].find((q) => /^(Cancel|Close)$/.test(q.textContent.trim())) || d.querySelector('.sm-dialog-x'); if (b) b.click(); }); await __s(40); };
      const all = SM.platforms.all().filter((q) => q.launch && q.menu && !q.hidden);
      for (const p of all) { SM.launch.open({ platform: p, table: __t, onOK: () => {} }); await __s(40); see(p.id); await shut(); }
      SM.app.columnInfo(__t.columns[3]); await __s(80); see('Column Info'); await shut();
      return [all.length > 50, small, wide]; })()''', timeout=100)
    check('every launch dialog, and Column Info: no field written smaller than 16 px, which would zoom the page, and none wider than the screen', r, [True, [], []])
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())
