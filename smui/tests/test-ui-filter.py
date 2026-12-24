#!/usr/bin/env python3
"""smui.html in a real browser: the filters, with real mouse, touch and key events (smui-report.js, smui-panels.js).

Rows > Data Filter, on a table of the test's own: a level pressed changes in
its place and keeps the keyboard; ctrl/⌘ and shift; the arrows and the space
bar; limits typed one after the other with Tab, a text that is no number, all
the digits of a limit; the limits of dates, of dates with a time of day (a day
as the upper limit is the whole of it) and of percentages; one level found
among many by a part of its name, all that are found by Enter, and the levels
past the two hundredth. The table changed under it: a level typed into a cell,
a column renamed, a column deleted and brought back by Undo, a limit half
typed. Closing it.

A report's Local Data Filter, on an analysis that ends when the test says so:
a press under way as it ends is taken, what is being typed stays, and the
panel is the one it was; rows excluded; a chosen level that no row has any
more; Undo; the keyboard after a column is added, after Clear and after
remove. The Column Switcher. A phone: a tap adds a level or takes it away, and
the report begins below its filter.

What the filters do to the numbers of a report is in test-ui-core.py. No
Python engine is needed. Start a server on the repository root and headless
Chrome (the recipe is in ../../rb/tests/README.md) on SMUI_HTTP_PORT and
SMUI_CDP_PORT (defaults 8791, 9291), then

    python3 smui/tests/test-ui-filter.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import json
import os
import sys

from cdp import BASE, ENGINE, Checks, Hand, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
META, SHIFT = Hand.META, Hand.SHIFT

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(20); } return null; };
window.T = () => SM.app.current;
window.__at = (e) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
window.__menu = (name) => __at([...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name));
window.__item = (label) => __at([...document.querySelectorAll('.sm-menu button')].filter((b) => b.querySelector('.sm-label').textContent === label).pop());
window.P = () => SM.app.panels.pFilter;        // the Data Filter
window.L = () => R.filterHost;                 // a report's
window.__button = (host, text) => [...host.querySelectorAll('button')].find((b) => b.textContent.startsWith(text) || b.getAttribute('aria-label') === text);
window.__level = (host, name) => [...host.querySelectorAll('.sm-filter-level')].find((b) => b.firstChild.textContent === name);
window.__names = (bs) => [...bs].map((b) => b.firstChild.textContent);
window.__on = (host) => __names(host.querySelectorAll('.sm-filter-levels .is-on'));
window.__count = (host) => host.querySelector('.sm-filter-count').textContent;
window.__field = (host, label) => host.querySelector(`input[aria-label="${label}"]`);
window.__limits = (host, col) => ['from', 'to'].map((k) => __field(host, `${col} ${k}`).value);
window.__says = (host) => [...host.querySelectorAll('.sm-filter-says')].map((e) => e.textContent).filter(Boolean);
window.__cols = (host) => [...host.querySelectorAll('.sm-filter-col .sm-colname')].map((e) => e.textContent);
window.__who = () => { const e = document.activeElement; if (!e || e === document.body) return 'nothing'; if (e.matches('.sm-filter-level')) return `level ${(e.querySelector('.sm-count') ? e.firstChild : e).textContent}`;
  if (e.classList.contains('sm-reportbody')) return 'report'; if (e.closest('.sm-grid')) return 'grid'; return e.getAttribute('aria-label') || e.textContent || e.tagName; };
window.__made = () => {
  const n = 240, of = (f) => Array.from({ length: n }, (_, i) => f(i));
  const t = new SM.Table({ name: 'Wells', columns: [
    { name: 'well', dataType: 'character', values: of((i) => `${['North', 'South', 'East', 'West'][i % 4]} ${String(1 + i % 60).padStart(2, '0')}`) },
    { name: 'kind', dataType: 'character', values: of((i) => ['rock', 'soil', 'clay', null][i % 4]) },
    { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: of((i) => Date.UTC(2026, 0, 1 + i)) },
    { name: 'taken', dataType: 'numeric', format: { kind: 'datetime' }, values: of((i) => Date.UTC(2026, 0, 1, 6, 30) + i * 5 * 3600000) },
    { name: 'share', dataType: 'numeric', format: { kind: 'percent' }, values: of((i) => i / 240) },
    { name: 'level', dataType: 'numeric', values: of((i) => -50 + i / 2) },
    { name: 'depth', dataType: 'numeric', values: of((i) => +(1234.56789 + i).toFixed(5)) }] });
  SM.app.addTable(t);
  window.__t = t;
};
// an analysis that needs no engine; while __hold is on it goes on when __go is called
window.__slow = () => SM.platforms.register({ id: 'filter-slow-test', label: 'Slow Test', render: async (ctx) => {
  if (window.__hold) await new Promise((go) => { window.__go = () => { window.__go = null; go(); }; });
  ctx.outline('Lines').add(...Array.from({ length: 60 }, (_, k) => SM.util.el('p', { text: `line ${k}` })));
} });
window.__report = async (filter, more = {}) => { window.__hold = false; window.R = SM.app.openReport(SM.platforms.get('filter-slow-test'), { roles: { y: [__t.col('level').id] }, options: {}, filter, ...more }, __t); window.__runs = 0;
  R.on('done', () => { window.__runs++; }); await __until(() => __runs); await __s(60); };
window.__ended = async (n) => { await __until(() => __runs >= n); await __s(40); return __runs; };
'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.3)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.importer)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS)
    await page.ev('__made()')


class Panel:
    """One of the two filters, worked by hand. host: P() or L()."""

    def __init__(self, page, hand, host):
        self.page, self.hand, self.host = page, hand, host
        self.ev = page.ev

    async def press(self, what, mods=0):
        await self.hand.click(await self.ev(f'__at(__button({self.host}, {json.dumps(what)}))'), mods)

    async def level(self, name, mods=0):
        await self.hand.click(await self.ev(f'__at(__level({self.host}, {json.dumps(name)}))'), mods)

    async def add(self, column):
        await self.press('Add Filter Columns')
        await asyncio.sleep(0.08)
        await self.hand.click(await self.ev(f'__item({json.dumps(column)})'))
        await asyncio.sleep(0.08)

    async def into(self, label):
        """The keyboard into a field, whose text is chosen."""
        await self.ev(f'(() => {{ const i = __field({self.host}, {json.dumps(label)}); i.scrollIntoView({{ block: "nearest" }}); i.focus(); i.select(); }})()')

    async def limit(self, label, text, key='Enter'):
        await self.into(label)
        await self.hand.type(text)
        await self.hand.key(key)
        await asyncio.sleep(0.04)

    async def state(self):
        return await self.ev(f'[__on({self.host}), __count({self.host})]')


async def data_filter(page, hand):
    ev = page.ev
    p = Panel(page, hand, 'P()')
    selected = 'T().counts().selected'
    await hand.click(await ev("__menu('Rows')"))
    await asyncio.sleep(0.08)
    await hand.click(await ev("__item('Data Filter')"))
    check('Rows > Data Filter: the panel', await ev('[P().hidden, __count(P()), __cols(P())]'), [False, '240 matching rows of 240', []])
    for c in ('well', 'kind', 'day', 'taken', 'share', 'level', 'depth'):
        await p.add(c)
    await p.press('Add Filter Columns')
    await asyncio.sleep(0.08)
    r = await ev("[[...document.querySelectorAll('.sm-menu button')].map((b) => [b.querySelector('.sm-label').textContent, b.disabled]), __cols(P()).length]")
    await hand.key('Escape')
    r.append(await ev("document.querySelectorAll('.sm-menu').length"))
    check('every column in it: the menu says so, and Escape shuts it though it has nothing to choose', r, [[['Every column is in the filter', True]], 7, 0])
    for c in ('well', 'kind', 'day', 'taken', 'share', 'level', 'depth'):
        await p.press(f'Remove the {c} filter')

    # ---- levels: the mouse
    await p.add('kind')
    await ev("window.__b = __level(P(), 'rock')")
    await p.level('rock')
    check('a level pressed: its rows', [*await p.state(), await ev(selected)], [['rock'], '60 matching rows of 240', 60])
    check('... changed in its place, not drawn anew', await ev("[__b.isConnected, __b.getAttribute('aria-pressed')]"), [True, 'true'])
    check('... told to a screen reader: the count, and what the buttons are', await ev("[P().querySelector('.sm-filter-count').getAttribute('role'), __b.parentElement.getAttribute('role'), __b.parentElement.getAttribute('aria-label')]"), ['status', 'group', 'kind levels'])
    if ENGINE == 'chrome':            # (Safari gives no button the keyboard for a click)
        check('... and it has the keyboard', await ev('__who()'), 'level rock')
    await p.level('soil', META)
    a = await p.state()
    await p.level('clay', SHIFT)
    b = await p.state()
    await p.level('rock')
    await p.level('rock')
    check('⌘ adds one, shift sweeps from the one clicked last; a click alone, and once more to let it go', [a, b, await p.state()],
          [[['rock', 'soil'], '120 matching rows of 240'], [['clay', 'rock', 'soil'], '180 matching rows of 240'], [[], '240 matching rows of 240']])

    # ---- levels: the keyboard
    check('the levels are one stop of the Tab key', await ev("[...P().querySelectorAll('.sm-filter-level')].map((b) => b.tabIndex).sort()"), [-1, -1, 0])
    await ev("__level(P(), 'clay').focus()")
    r = []
    for key, mods in ((' ', 0), ('ArrowRight', 0), ('ArrowDown', 0), (' ', 0), ('ArrowRight', 0), ('Home', 0), (' ', 0), ('End', 0), (' ', SHIFT), ('ArrowUp', 0), ('Enter', 0)):
        await hand.key(key, mods, code='Space' if key == ' ' else None, vk=32 if key == ' ' else 0)
        await asyncio.sleep(0.02)
        r.append(f"{await ev('__who()')}: {' '.join(await ev('__on(P())'))}")
    check('the arrows, Home and End go from level to level; the space bar and Enter add one or take it away; with shift, a sweep', r, [
        'level clay: clay', 'level rock: clay', 'level soil: clay', 'level soil: clay soil', 'level soil: clay soil',
        'level clay: clay soil', 'level clay: soil', 'level soil: soil', 'level soil: clay rock soil', 'level rock: clay rock soil', 'level rock: clay soil'])
    await p.press('Clear')

    # ---- limits
    await p.add('level')
    await p.into('level from')
    await hand.type('0')
    await hand.key('Tab')
    await hand.type('20')
    await hand.key('Tab')
    await asyncio.sleep(0.05)
    check('a lower limit, Tab, an upper limit: both are taken', await ev(f"[__limits(P(), 'level'), __count(P()), {selected}]"), [['0', '20'], '41 matching rows of 240', 41])
    await p.limit('level to', '12,5')
    check('Enter: a decimal comma; the keyboard stays in the field', await ev("[__limits(P(), 'level'), __count(P()), __who()]"), [['0', '12.5'], '26 matching rows of 240', 'level to'])
    await p.limit('level from', 'ten')
    r = [await ev("[__field(P(), 'level from').value, __field(P(), 'level from').getAttribute('aria-invalid'), __says(P()), __count(P())]")]
    await hand.key('Escape')
    r.append(await ev("[__limits(P(), 'level'), __field(P(), 'level from').getAttribute('aria-invalid'), __says(P())]"))
    check('a text that is no number: it is said, and nothing changes; Escape puts the limit back', r,
          [['ten', 'true', ['“ten” is no number. The filter is as it was.'], '26 matching rows of 240'], [['0', '12.5'], None, []]])
    await p.limit('level from', '-1000')
    await p.into('level from')
    await hand.key('Backspace', vk=8)
    await hand.key('Tab')
    check('... and an empty field is no limit', await ev("[__limits(P(), 'level'), __count(P())]"), [['', '12.5'], '126 matching rows of 240'])
    await p.press('Clear')
    await p.add('depth')
    await p.limit('depth from', '1240.56789')
    check('a limit keeps all its digits', await ev("[__limits(P(), 'depth'), __count(P())]"), [['1240.56789', ''], '234 matching rows of 240'])
    check('a phone\'s number pad is asked for where no value is below nought: it has no minus sign', await ev("['level', 'depth'].map((c) => __field(P(), `${c} to`).getAttribute('inputmode'))"), [None, 'decimal'])
    for c in ('level', 'depth'):
        await p.press(f'Remove the {c} filter')

    # ---- dates, times of day, percentages
    await p.add('day')
    r = await ev("[[...P().querySelectorAll('.sm-filter-range input')].map((i) => i.placeholder), P().querySelector('.sm-filter-range ~ .sm-ob-note').textContent]")
    check('a column of dates: its range in dates', r, [['2026-01-01', '2026-08-28'], 'The data run from 2026-01-01 to 2026-08-28; empty means no limit.'])
    await p.limit('day from', '2026-03-01', 'Tab')
    await hand.type('10 Mar 2026')
    await hand.key('Tab')
    await asyncio.sleep(0.05)
    check('... and its limits, both days within them', await ev(f"[__limits(P(), 'day'), __count(P()), {selected}]"), [['2026-03-01', '2026-03-10'], '10 matching rows of 240', 10])
    await p.limit('day to', '01/02/2026')
    check('... a date that can be read in two ways is not guessed', await ev('[__says(P()), __count(P())]'),
          [['“01/02/2026” is no date that can be read in one way only: write 2025-12-31. The filter is as it was.'], '10 matching rows of 240'])
    await shot(page, 'filter-01-dates.png')
    await p.press('Remove the day filter')
    await p.add('taken')
    await p.limit('taken to', '2026-01-03')
    a = await ev("[__limits(P(), 'taken'), __count(P())]")
    await hand.key('Enter')
    b = await ev("[__limits(P(), 'taken'), __count(P())]")
    await p.limit('taken to', '2026-01-02 12:30')
    check('dates with a time of day: a day as the upper limit is the whole of it, and a time is a time', [a, b, await ev("[__limits(P(), 'taken'), __count(P())]")],
          [[['', '2026-01-03 23:59:59'], '14 matching rows of 240'], [['', '2026-01-03 23:59:59'], '14 matching rows of 240'], [['', '2026-01-02 12:30:00'], '7 matching rows of 240']])
    check('... there is room for them', await ev("['from', 'to'].map((k) => { const i = __field(P(), `taken ${k}`); i.value = i.value || i.placeholder; const fits = i.scrollWidth <= i.clientWidth; if (k === 'from') i.value = ''; return fits; })"), [True, True])
    await p.press('Remove the taken filter')
    await p.add('share')
    await p.limit('share from', '25%', 'Tab')
    await hand.type('50%')
    await hand.key('Enter')
    check('percentages', await ev("[__limits(P(), 'share'), __count(P())]"), [['25%', '50%'], '61 matching rows of 240'])
    await p.press('Remove the share filter')

    # ---- many levels
    await p.add('well')
    await p.level('East 11')
    await p.into('Find a level of well')
    await hand.type('th 0')
    r = [await ev("[__names(P().querySelectorAll('.sm-filter-levels')[1].children), __on(P())]")]
    check('a level looked for by a part of its name: those that have it, beside the one chosen already', r, [[['East 11', 'North 01', 'North 05', 'North 09', 'South 02', 'South 06'], ['East 11']]])
    await shot(page, 'filter-02-find.png')
    await hand.key('Enter')
    check('... Enter chooses all that were found', [*await p.state(), await ev('__who()')], [['North 01', 'North 05', 'North 09', 'South 02', 'South 06'], '20 matching rows of 240', 'Find a level of well'])
    await hand.key('ArrowDown')
    await hand.key(' ', code='Space', vk=32)
    check('... the down arrow goes to them', [await ev('__who()'), await ev('__on(P()).length')], ['level North 01', 4])
    await p.level('North 05')
    await p.level('South 02', SHIFT)
    check('... shift sweeps over those that are shown', await p.state(), [['North 05', 'North 09', 'South 02'], '12 matching rows of 240'])
    await p.into('Find a level of well')
    await hand.type('nowhere')
    check('... none that has it', await ev("[__says(P()), __names(P().querySelectorAll('.sm-filter-levels')[1].children).length]"), [['No level has “nowhere”.'], 3])
    await p.press('Clear')
    check('Clear: every level again, and nothing looked for', await ev("[__on(P()), __field(P(), 'Find a level of well').value, P().querySelectorAll('.sm-filter-levels')[1].children.length, __count(P())]"), [[], '', 60, '240 matching rows of 240'])
    await p.press('Remove the well filter')

    # ---- the table changes under it
    await p.level('rock')
    await hand.click(await ev("__at(P().querySelector('[data-at=\"mode:include\"]'))"))
    check('Include: the other rows are excluded', await ev('T().counts().excluded'), 180)
    await hand.click(await ev("__at(SM.app.grid.rows.querySelector('.sm-grow[data-row=\"0\"] .sm-cell[data-c=\"1\"]'))"))
    await hand.type('gneiss')
    await hand.key('Enter')
    check('a new level typed into a cell is there to be chosen, and the counts are right', await ev("[__names(P().querySelectorAll('.sm-filter-level')), __count(P()), __on(P()), __who()]"),
          [['clay', 'gneiss', 'rock', 'soil'], '59 matching rows of 240', ['rock'], 'grid'])
    await ev("T().renameColumn('kind', 'ground')")
    check('a column renamed', await ev('__cols(P())'), ['ground'])
    await ev("SM.app.deleteColumns([T().col('ground')])")
    r = [await ev('[__cols(P()), __count(P()), T().counts().excluded]')]
    await ev('SM.app.undo()')
    r.append(await ev('[__cols(P()), __on(P()), __count(P()), T().counts().excluded]'))
    check('a column deleted takes its condition with it, and no row is excluded by it; Undo brings them all back', r, [[[], '240 matching rows of 240', 0], [['ground'], ['rock'], '59 matching rows of 240', 180]])
    await p.add('depth')
    again = "(() => { T().setCell(5, 'level', 3); T()._changed('data'); })()"
    await p.into('depth to')
    await hand.type('12')
    await ev(again)
    r = [await ev("[__field(P(), 'depth to').value, __who(), __count(P())]")]
    await hand.type('39.5')
    await hand.key('Tab')
    await asyncio.sleep(0.05)
    r.append(await ev("[__limits(P(), 'depth'), __count(P())]"))
    check('a limit half typed as the table changes is no limit yet: its text and the keyboard stay, and the rest of it goes on', r, [['12', 'depth to', '59 matching rows of 240'], [['', '1239.5'], '1 matching row of 240']])
    await p.into('depth to')
    await hand.type('1250')
    await ev(again)
    await hand.key('Tab')
    await asyncio.sleep(0.05)
    check('... and one typed whole is taken when the field is left', await ev("[__limits(P(), 'depth'), __count(P())]"), [['', '1250'], '3 matching rows of 240'])
    await ev("window.__b = P().querySelector('.sm-dialog-x')")
    check('the × is a plain one, as a dialog\'s', await ev('[getComputedStyle(__b).borderTopWidth, getComputedStyle(__b).backgroundColor]'), ['0px', 'rgba(0, 0, 0, 0)'])
    await hand.click(await ev('__at(__b)'))
    check('... closed by it: no row is excluded, and the grid has the keyboard', await ev('[P().hidden, T().counts().excluded, __who()]'), [True, 0, 'grid'])

    # ---- more levels than are shown
    await ev('''(() => { const n = 3000; SM.app.addTable(new SM.Table({ name: 'Many', columns: [{ name: 'id', dataType: 'character', values: Array.from({ length: n }, (_, i) => `s${String(1 + i % 1000).padStart(4, '0')}`) }] })); SM.app.toggleDataFilter(true); })()''')
    await p.add('id')
    r = [await ev("[P().querySelectorAll('.sm-filter-level').length, __says(P())]")]
    await p.into('Find a level of id')
    await hand.type('S0950')
    await p.level('s0950')
    r.append(await ev('[__on(P()), __count(P())]'))
    await p.into('Find a level of id')
    await hand.key('Backspace', vk=8)
    r.append(await ev("[P().querySelectorAll('.sm-filter-level').length, __on(P())]"))
    check('a thousand levels: two hundred are shown, it says how the others are found, and one of them is found and stays in sight', r,
          [[200, ['… 800 more levels: type a part of the name to find one.']], [['s0950'], '3 matching rows of 3000'], [201, ['s0950']]])
    r = await ev('''(async () => { SM.app.addTable(new SM.Table({ name: 'Long', columns: [{ name: 'g', dataType: 'character', values: Array.from({ length: 200010 }, (_, i) => 'ab'[i % 2]) }, { name: 'i', dataType: 'numeric', values: Array.from({ length: 200010 }, (_, i) => i) }] })); SM.app.toggleDataFilter(true);
      T().dataFilter.entries.push({ col: T().col('g').id, levels: [] }); SM.app.panels.renderDataFilter(); T().setCell(0, 'g', 'c'); T()._changed('data');
      const at = __names(P().querySelectorAll('.sm-filter-level')); await __until(() => __level(P(), 'c'), 5000); return [at, [...P().querySelectorAll('.sm-filter-level')].map((b) => b.textContent)]; })()''')
    check('a table of two hundred thousand rows is counted again a moment after a change, not between two cells typed', r, [['a', 'b'], ['a100004', 'b100005', 'c1']])
    r = await ev('''(async () => { const t = T(), other = SM.app.tables[0], front = (x) => SM.app.showTab(SM.app.tabOf(x)), out = [], says = () => out.push([t.counts().excluded, __cols(P()).length]);
      t.dataFilter.entries[0].levels = ['a']; t.dataFilter.include = true; SM.app.panels.renderDataFilter(); SM.app.panels._applyDataFilter(); says();
      SM.app.deleteColumns([t.col('g')]); front(other); out.push(t.counts().excluded); front(t); says();
      SM.app.undo(); await __until(() => __cols(P()).length, 5000); says();
      front(other); t.removeColumn('g'); front(t); says(); return out; })()''')
    check('a column deleted just before another table is looked at, or while it is: its condition leaves out no row of the first', r, [[100006, 1], 0, [0, 0], [100006, 1], [0, 0]])
    for _ in range(2):
        await ev("SM.app.toggleDataFilter(false); SM.app.closeTable(T()); __until(() => document.querySelector('.sm-dialog') || T() === __t, 500).then(() => { const d = document.querySelector('.sm-dialog .primary'); if (d) d.click(); return __s(60); })")


async def local_filter(page, hand):
    ev = page.ev
    p = Panel(page, hand, 'L()')
    await ev('__slow()')
    await ev("__report([{ col: __t.col('ground').id, levels: [] }, { col: __t.col('level').id, lo: null, hi: null }])")
    check('a report with a Local Data Filter', await ev('[__cols(L()), __count(L()), R.noteEl.textContent.includes("filtered")]'), [['ground', 'level'], '240 matching rows of 240', True])

    # ---- an analysis that ends while the filter is being worked
    await ev("window.__hold = true; window.__runs = 0; window.__b = __level(L(), 'soil')")
    await p.level('rock')
    await ev('__until(() => window.__go)')
    at = await ev('__at(__b)')
    await hand._m('mouseMoved', *at)
    await hand._m('mousePressed', *at, 1, 1, META)
    await ev('__go(); __hold = false; __ended(1)')
    await hand._m('mouseReleased', *at, 1, 0, META)
    await ev('__ended(2)')
    check('a level pressed as the analysis ends is taken', [*await p.state(), await ev('__b.isConnected')], [['rock', 'soil'], '119 matching rows of 240', True])
    await ev('window.__hold = true; window.__runs = 0')
    await p.level('rock')
    await ev('__until(() => window.__go)')
    await p.into('level from')
    await hand.type('1')
    await ev("window.__b = document.activeElement; __go(); __hold = false; __ended(1)")
    r = [await ev('[__b.isConnected, __b.value, __who()]')]
    await hand.type('0')
    await hand.key('Tab')
    await ev('__ended(2)')
    r.append(await ev("[__limits(L(), 'level'), __on(L()), __count(L()), __who()]"))
    check('... and what is being typed stays, with the keyboard; Tab goes on to the next limit, and is there when the next analysis has ended', r,
          [[True, '1', 'level from'], [['10', ''], ['rock'], '30 matching rows of 240', 'level to']])
    await ev('window.__b = L().firstChild; window.__runs = 0; void R.run(); __ended(1)')
    check('Redo leaves the panel as it is', await ev('__b.isConnected'), True)

    # ---- the rows of the table
    await ev("__level(L(), 'rock').focus(); __t.setState(Array.from({ length: 200 }, (_, i) => i), 'excluded', true)")
    check('rows excluded in the table: the counts follow, and the keyboard stays', await ev("[__count(L()), [...L().querySelectorAll('.sm-filter-level')].map((b) => b.textContent), __who()]"), ['10 matching rows of 40', ['clay10', 'rock10', 'soil10'], 'level rock'])
    await ev("__t.setState(Array.from({ length: 240 }, (_, i) => i).filter((i) => i % 4 === 0), 'excluded', true)")
    check('a chosen level that no row has any more stays in sight', await ev("[__count(L()), [...L().querySelectorAll('.sm-filter-level')].map((b) => b.textContent), __on(L())]"), ['0 matching rows of 30', ['clay10', 'rock0', 'soil10'], ['rock']])
    await ev("__t.setState(Array.from({ length: 240 }, (_, i) => i), 'excluded', false); window.__runs = 0; void R.run(); __ended(1)")

    # ---- Undo
    await ev('window.__runs = 0')
    await p.level('clay')
    await ev('__ended(1)')
    r = [await p.state()]
    await ev('SM.app.undo(); __ended(2)')
    r.append([*await p.state(), await ev("__limits(L(), 'level')")])
    check('Undo puts the filter back', r, [[['clay'], '30 matching rows of 240'], [['rock'], '30 matching rows of 240', ['10', '']]])

    # ---- where the keyboard goes when all is drawn anew
    await ev("__button(L(), 'Add Filter Columns').focus()")
    await hand.key('Enter')
    await asyncio.sleep(0.08)
    r = [await ev("[...document.querySelectorAll('.sm-menu .sm-label')].map((e) => e.textContent)")]
    await hand.key('d')
    await hand.key('d')
    await hand.key('Enter')
    await asyncio.sleep(0.08)
    r.append(await ev('[__cols(L()), __who()]'))
    await ev("__button(L(), 'Clear').focus()")
    await hand.key(' ', code='Space', vk=32)
    r.append(await ev('[__on(L()), __limits(L(), "level"), __who()]'))
    await ev("__button(L(), 'Remove the depth filter').focus()")
    await hand.key('Enter')
    r.append(await ev('[__cols(L()), __who()]'))
    check('a column added with the keyboard: it is in the new column; after Clear it is where it was, after remove at Add Filter Columns', r,
          [['well', 'day', 'taken', 'share', 'depth'], [['ground', 'level', 'depth'], 'depth from'], [[], ['', ''], 'Clear'], [['ground', 'level'], 'Add Filter Columns ▾']])
    await p.press('Close the Local Data Filter')
    check('closed by its ×: the report has the keyboard', await ev('[L().hidden, R.spec.filter, __who()]'), [True, None, 'report'])
    await ev('SM.app.closeReport(R)')

    # ---- nothing is kept of a table that is closed
    r = await ev('''(async () => { const t = new SM.Table({ name: 'Gone', columns: [{ name: 'x', dataType: 'numeric', values: [1, 2] }] }), f = [{ col: t.col('x').id, lo: null, hi: null }], host = document.createElement('div');
      const has = WeakMap.prototype.get, seen = []; WeakMap.prototype.get = function (k) { const v = has.call(this, k); if (k === host) seen.push(!!v); return v; };
      try { SM.report.renderFilter(host, t, f, { title: 'F', onChange: () => {} }); SM.report.renderFilter(host, t, f, { title: 'F', onChange: () => {} }); SM.report.renderFilter(host); const n = host.childNodes.length; SM.report.renderFilter(host, t, f, { title: 'F', onChange: () => {} }); return [seen, n]; } finally { WeakMap.prototype.get = has; } })()''')
    check('a filter that is closed keeps nothing of its table', r, [[False, True, False], 0])

    # ---- the Column Switcher
    await ev("__report(null, { switcher: { role: 'y', index: 0, list: ['level', 'depth', 'share'].map((c) => __t.col(c).id) } })")
    sw = "[...R.switchHost.querySelectorAll('.sm-filter-level')]"
    r = [await ev(f'{sw}.map((b) => [b.textContent, b.tabIndex, b.classList.contains("is-on")])')]
    await ev(f'window.__b = {sw}[0]; __b.focus()')
    await hand.key('ArrowRight')
    await hand.key('Enter')
    await ev('window.__runs = 0; __ended(1)')
    r.append(await ev(f'[__who(), __b.isConnected, {sw}.map((b) => b.getAttribute("aria-pressed")), __t.col(R.spec.roles.y[0]).name]'))
    check('the Column Switcher: the arrows go along it, and a column chosen keeps the keyboard', r,
          [[['level', 0, True], ['depth', -1, False], ['share', -1, False]], ['level depth', True, ['false', 'true', 'false'], 'depth']])
    await ev("document.querySelector('.sm-switcher .sm-dialog-x').focus()")
    await hand.key('Enter')
    check('... closed: the report has it', await ev('[R.switchHost.hidden, __who()]'), [True, 'report'])
    await ev('SM.app.closeReport(R)')


async def phone(page):
    ev = page.ev

    async def tap(name):
        x, y = await ev(f'__at(__level(L(), {json.dumps(name)}))')
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}, session=page.sid)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)
        await asyncio.sleep(0.1)

    await ev('__slow()')
    await ev("__report([{ col: __t.col('kind').id, levels: [] }, { col: __t.col('well').id, levels: [] }, { col: __t.col('taken').id, lo: null, hi: null }])")
    r = []
    for name in ('rock', 'soil', 'clay', 'soil'):
        await tap(name)
        r.append(' '.join(await ev('__on(L())')))
    check('a tap adds a level or takes it away: more than one can be chosen without a key', r, ['rock', 'rock soil', 'clay rock soil', 'clay rock'])
    if ENGINE == 'chrome':
        check('... and that is what it says there', await ev("L().querySelector('.sm-filter-col .sm-ob-note').textContent"), 'Tap the levels to keep; tap one again to let it go.')
        await ev("__report([{ col: __t.col('depth').id, lo: null, hi: null }])")
        check('an iPhone gets its whole keyboard for a number of any kind (its pad of digits has no minus sign), and the pad for a count',
              [await ev("__field(L(), 'depth to').getAttribute('inputmode')"), await ev("(() => { const i = SM.util.el('input', { inputmode: 'numeric' }); return i.getAttribute('inputmode'); })()")], [None, 'numeric'])
        await ev("SM.app.closeReport(R); window.R = SM.app.reports[0]; SM.app.showTab(SM.app.tabOf(R)); __s(60)")
    await ev('R.body.scrollTop = 0')
    r = await ev('''(() => { const f = L().getBoundingClientRect(), c = R.content.getBoundingClientRect(); return [f.height > innerHeight * 0.6, c.top >= f.bottom, document.documentElement.scrollWidth <= innerWidth, L().scrollWidth <= L().clientWidth,
      [...L().querySelectorAll('input')].map((i) => getComputedStyle(i).fontSize)]; })()''')
    check('the report begins below its filter, however tall it is; nothing is wider than the screen; no field is written so small that the page would zoom', r, [True, True, True, True, ['16px'] * 3])
    await shot(page, 'filter-03-phone.png')


async def main():
    page = await open_page(BASE + '/smui.html', width=1500, height=1000)
    await started(page)
    hand = Hand(page)
    await data_filter(page, hand)
    await local_filter(page, hand)
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=page.sid)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    if ENGINE == 'chrome':
        await page.call('Emulation.setUserAgentOverride', {'userAgent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 'platform': 'iPhone'}, session=page.sid)
    await page.call('Page.reload', {}, session=page.sid)
    await asyncio.sleep(0.5)
    await started(page)
    await phone(page)
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())
