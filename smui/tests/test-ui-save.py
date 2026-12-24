#!/usr/bin/env python3
"""smui.html in a real browser: workbooks written, and read again (smui-xlsx.js).

File > Export > Excel workbook, by the menu: every value of a table comes back
from the workbook as it was, texts that begin with "=" among them (no cell is a
formula), dates before 1900 and with a time, percentages, a missing value; a
note where a text was longer than a cell of Excel holds, another before a large
table is written, and a table with more rows than a sheet has is not written.

Save > Save Report's Tables as Excel, on a report of the test's own: the open
parts on one sheet in their order, headings, tables and notes; all digits in
the cells; a bar column left out; a table that shows its first rows only is
whole; a table sorted on the page is sorted in the workbook; of a closed part
the heading only; a report with no table says so. The same report as a Word document
has the same parts.

The writers themselves are in test-xlsx.js. No Python engine is needed. Start a
server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791,
9291), then

    python3 smui/tests/test-ui-save.py

With SMUI_SHOTS=<folder> it saves the two workbooks there. Exit status 0 when
every check passes.
"""
import asyncio
import base64
import json
import os
import sys

from cdp import BASE, ENGINE, Checks, Hand, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(20); } return null; };
window.__at = (e) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
window.__menu = (name) => __at([...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name));
window.__item = (label) => __at([...document.querySelectorAll('.sm-menu button')].filter((b) => b.querySelector('.sm-label').textContent === label).pop());
window.__toasts = [];
new MutationObserver((l) => { for (const m of l) for (const e of m.addedNodes) if (e.classList && e.classList.contains('sm-toast')) __toasts.push(e.textContent); }).observe(document.body, { childList: true });
// what the page would have saved: the file by the link that is pressed for it
window.__files = [];
(() => {
  const blobs = new Map(), make = URL.createObjectURL, press = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (b) => { const u = make.call(URL, b); blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) { __files.push({ name: this.download, blob: blobs.get(this.href) }); return; } press.call(this); };
})();
window.__file = async (ms) => { await __until(() => __files.length, ms); return __files.length ? __files.pop() : null; };
window.__parts = async (file) => { const z = await JSZip.loadAsync(file.blob); return { sheet: await z.file('xl/worksheets/sheet1.xml').async('string'), names: Object.keys(z.files) }; };
window.__b64 = async (file) => { const u = new Uint8Array(await file.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
window.__shown = (c) => [c.name, c.isNumeric ? 'numeric' : 'character', c.format ? c.format.kind : null, Array.from(c.values, (v) => (typeof v === 'number' && Number.isNaN(v) ? null : v))];
const D = Date.UTC, H = 3600000;
window.__made = () => {
  const t = new SM.Table({ name: 'Wells: 2026', columns: [
    { name: 'well', dataType: 'character', values: ['=1+1', '=HYPERLINK("http://example.invalid","open")', '+ 3', 'å <b>&amp;</b> "q"', null, 'one\ntwo'] },
    { name: '=level (m)', dataType: 'numeric', values: [0.1 + 0.2, -12.5, 1e-9, NaN, 123456.789, 7] },
    { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: [D(2026, 2, 1), D(1850, 6, 1), D(1900, 2, 1), D(1970, 0, 1), NaN, D(2024, 1, 29)] },
    { name: 'taken', dataType: 'numeric', format: { kind: 'datetime' }, values: [D(2026, 2, 1) + 6.5 * H, D(2026, 2, 2), D(1969, 11, 31) + 23 * H, NaN, D(2026, 2, 3) + 1234567, D(2026, 2, 4) + H] },
    { name: 'share', dataType: 'numeric', format: { kind: 'percent' }, values: [0.5, 0.125, 1 / 3, NaN, 0, 1] },
    { name: 'rounded', dataType: 'numeric', format: { kind: 'fixed', digits: 1 }, values: [1.23456, 2, 3, 4, 5, 6] }] });
  SM.app.addTable(t);
  window.__t = t;
};
// a report that needs no engine
SM.platforms.register({ id: 'save-test', label: 'Save Test', render: async (ctx) => {
  if (ctx.opt('empty')) { ctx.outline('Words').add(ctx.note('nothing here')); return; }
  const a = ctx.outline('Response =y');
  a.add(ctx.rt({ columns: [{ key: 'term', label: 'Term', fmt: 'text' }, { key: 'est', label: 'Estimate' }, { key: 'len', label: 'Bar', bar: 'est' }, { key: 'p', label: 'Prob>|t|', fmt: 'p' }, { key: 'share', label: 'Share', fmt: 'pct' }],
    rows: [{ term: '=x', est: 4.123456789, p: 0.0123456, share: 0.98765 }, { term: '12', est: 0.000012345678, p: 3.2e-9, share: 0.5 }, { term: 'z', est: null, p: 0.5, share: null }] }, { caption: 'Parameter Estimates' }), ctx.note('A note, of the table above.'));
  const b = ctx.outline('Summary', { parent: a });
  b.add(ctx.kv([['RSquare', 0.123456789], ['Rows', 1234, 'int'], ['Prob > F', 0.00001, 'p'], ['Method', '=REML', 'text']]), ctx.warn('Mind the gap.'));
  const c = ctx.outline('Long', { parent: a });
  c.add(ctx.rt({ columns: [{ key: 'i', label: 'Row', fmt: 'int' }, { key: 'v', label: 'Value' }], rows: Array.from({ length: 40 }, (_, i) => ({ i: i + 1, v: (i + 1) / 7 })) }, { maxRows: 5 }));
  ctx.outline('Put away', { parent: a, closed: true }).add(ctx.kv([['hidden', 99]]));
} });
window.__report = async (options = {}) => { window.R = SM.app.openReport(SM.platforms.get('save-test'), { roles: {}, options }, __t); let done = 0; R.on('done', () => { done = 1; }); await __until(() => done); await __s(60); };
'''


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.xlsx && SM.importer)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS)
    await page.ev('__made()')


async def keep(page, what, name):
    """The workbook in the folder of SMUI_SHOTS, to look at."""
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(await page.ev(f'__b64({what})')))


async def tables(page, hand):
    ev = page.ev
    await hand.click(await ev("__menu('File')"))
    await asyncio.sleep(0.1)
    await hand.click(await ev("__item('Export')"))
    await asyncio.sleep(0.1)
    await hand.click(await ev("__item('Excel workbook (.xlsx)')"))
    r = await ev('(async () => { window.F = await __file(); return F ? [F.name, F.blob.size > 2000, F.blob.type] : null; })()')
    check('File > Export > Excel workbook: a file with the table\'s name', r, ['Wells_2026.xlsx', True, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    await keep(page, 'F', 'table.xlsx')
    r = await ev('''(async () => { const p = await __parts(F); const [t] = await SM.io.readFile(new File([F.blob], F.name)); window.B = t;
      return [/<f>|<f /.test(p.sheet), p.names.filter((n) => /worksheets\\/sheet/.test(n)).length, t.name, t.nrows, t.columns.map((c) => c.name)]; })()''')
    check('read again: one sheet, no formula in it, the names and the rows', r, [False, 1, 'Wells_2026', 6, ['well', '=level (m)', 'day', 'taken', 'share', 'rounded']])
    want = await ev('__t.columns.map(__shown)')
    got = await ev('B.columns.map(__shown)')
    for w, g in zip(want, got):
        kind = 'fixed' if w[2] == 'fixed' else None
        check(f'... every value of {w[0]!r} as it was{", its kind of format too" if w[2] and not kind else ""}', g, [w[0], w[1], None if kind else w[2], w[3]])

    await ev("__toasts.length = 0; __t.setCell(0, __t.columns[0].id, 'x'.repeat(40000)); __t.setCell(1, __t.columns[0].id, 'y'.repeat(32768)); SM.app.exportTable('xlsx')")
    r = await ev("(async () => { const f = await __file(); const [t] = await SM.io.readFile(new File([f.blob], f.name)); return [t.columns[0].values.slice(0, 2).map((v) => v.length), await __until(() => __toasts[0])]; })()")
    check('texts longer than a cell of Excel holds: cut, and said', r, [[32767, 32767], '2 texts were cut at 32,767 characters, the most a cell of Excel holds'])
    r = await ev('''(async () => { __toasts.length = 0; const n = 130000, t = new SM.Table({ name: 'Large', columns: [0, 1, 2, 3].map((j) => ({ name: 'c' + j, dataType: 'numeric', values: Array.from({ length: n }, (_, i) => i * (j + 1)) })) });
      SM.app.addTable(t); SM.app.exportTable('xlsx'); await new Promise((r) => requestAnimationFrame(r)); const seen = [__toasts.slice(), __files.length];
      const f = await __file(90000); const [b] = await SM.io.readFile(new File([f.blob], f.name)); const same = b.nrows === n && b.columns.every((c, j) => c.values[n - 1] === (n - 1) * (j + 1)); SM.app.closeTable(t); return [...seen, same, await __until(() => __toasts[1]), document.querySelectorAll('.sm-toast').length]; })()''', timeout=150)
    check('a large table: said before the page stands still and when it is written, and written whole', r, [['Writing the workbook…'], 0, True, 'The workbook is written', 1])
    r = await ev('''(async () => { __toasts.length = 0; __files.length = 0; const t = new SM.Table({ name: 'Long', columns: [{ name: 'c', dataType: 'numeric', values: new Array(1048576).fill(1) }] });
      SM.app.addTable(t); SM.app.exportTable('xlsx'); await __until(() => __toasts.length > 1); const r = [__files.length, __toasts.pop()]; SM.app.closeTable(t); return r; })()''', timeout=90)
    check('a table with a row more than a sheet has room for: not written, and said why', r, [0, 'An Excel sheet has room for 1,048,575 rows under the names, and this table has 1,048,576: export it as CSV, or make a subset of it'])


async def reports(page, hand):
    ev = page.ev
    await ev('__report()')
    await hand.click(await ev("__at([...R.bar.querySelectorAll('button')].find((b) => b.textContent === 'Save ▾'))"))
    await asyncio.sleep(0.1)
    await hand.click(await ev("__item(\"Save Report's Tables as Excel\")"))
    r = await ev('(async () => { window.F = await __file(); return F ? F.name : __toasts.pop(); })()')
    check('Save > Save Report\'s Tables as Excel: a file with the report\'s name', r, 'Save_Test.xlsx')
    await keep(page, 'F', 'report.xlsx')
    rows = await ev("(async () => { const w = await SM.io.workbook(await F.blob.arrayBuffer(), F.name); return [w.sheets.length, w.sheets[0].rows.map((r) => r.join(' | ').replace(/( \\| )+$/, ''))]; })()")
    n = rows[1].index('Response =y') if 'Response =y' in rows[1] else -1
    check('one sheet, the report\'s name and its table at the top', [rows[0], n > 0, rows[1][0] == await ev('R.title'), rows[1][1].startswith('Table: Wells: 2026. Made with the User Interface for statsmodels (kvotab.se/smui.html), statsmodels'), ' , ' in rows[1][1], rows[1].count('Save Test')], [1, True, True, True, False, 1])
    check('the parts in their order: headings, a caption, the tables with all digits and no bars, notes; of a closed part the heading', [x for x in rows[1][n:] if x], [
        'Response =y',
        'Parameter Estimates', 'Term | Estimate | Prob>|t| | Share', '=x | 4.123456789 | 0.0123456 | 0.98765', '12 | 0.000012345678 | 3.2e-9 | 0.5', 'z |  | 0.5', 'A note, of the table above.',
        'Summary', 'RSquare | 0.123456789', 'Rows | 1234', 'Prob > F | 0.00001', 'Method | =REML', 'Mind the gap.',
        'Long', 'Row | Value', *[f'{i} | {json.dumps(i / 7) if i % 7 else i // 7}' for i in range(1, 41)],
        'Put away'])
    check('... no formula in it', await ev('__parts(F).then((p) => /<f>|<f /.test(p.sheet))'), False)
    # sorted on the page by a click on a heading: the workbook has it so too
    await hand.click(await ev("__at([...R.content.querySelectorAll('th')].find((t) => t.textContent === 'Prob>|t|'))"))
    r = await ev("(async () => { const b = await R.exportXlsx(); const w = await SM.io.workbook(await b.arrayBuffer(), 'x.xlsx'); __files.length = 0; const a = w.sheets[0].rows.map((r) => r[0]); const i = a.indexOf('Term'); return a.slice(i + 1, i + 4); })()")
    check('a table sorted on the page is sorted in the workbook', r, ['12', '=x', 'z'])
    r = await ev('''(async () => { const z = await JSZip.loadAsync(await SM.docx.report(R)); const x = new DOMParser().parseFromString(await z.file('word/document.xml').async('string'), 'application/xml');
      const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'; const text = (e) => [...e.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('');
      return [x.getElementsByTagName('parsererror').length, [...x.documentElement.firstElementChild.children].map((e) => (e.localName === 'tbl' ? `table of ${e.getElementsByTagNameNS(W, 'tr').length}` : text(e))).filter(Boolean).slice(3)]; })()''')
    check('the same report as a Word document: the same parts', r, [0, ['Response =y', 'Parameter Estimates', 'table of 4', 'A note, of the table above.', 'Summary', 'table of 4', 'Mind the gap.', 'Long', 'table of 7', 'Put away']])
    await ev("__report({ empty: true })")
    r = await ev("(async () => { __toasts.length = 0; __files.length = 0; const b = await R.exportXlsx(); return [b, __files.length, __toasts.pop()]; })()")
    check('a report with no table: said, and nothing written', r, [None, 0, 'This report has no table that is open'])


async def main():
    page = await open_page(f'{BASE}/smui.html')
    if ENGINE == 'webkit':
        await page.ev('document.hasFocus()')
    hand = Hand(page)
    await started(page)
    await tables(page, hand)
    await reports(page, hand)
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()
    return check.done()


sys.exit(asyncio.run(main()))
