#!/usr/bin/env python3
"""smui.html in a real browser: Find and Replace in a data table (smui-find.js), and Select Duplicate Rows.

Edit > Find… and ctrl/⌘+F with a table in front open a line under the
grid's bar (the grid keeps its place): the text typed is looked for in
every cell as the grid shows it (a rounded number, a date, a value label,
and a labelled value by its stored value too), small and capital letters
alike unless Match case, anywhere in the cell unless Whole cell; missing
cells match nothing. The cells found are counted, with the rows they are
in, and marked; the cursor goes to the first at or after where it stood,
Enter and shift+Enter (and the two buttons) go on and back around the
ends; Select Rows selects every row with a match. With columns selected
only those are looked in. A change of the table is looked through again,
at once when a step is asked for, and leaves the cursor where it is: only
what is typed and the steps move it, the steps from where it stands (a cell
clicked since, a match or not), and the line says which of the matches it
is on only while it is on one. A cell that holds a missing value code is
found by the code. A table of 300,000 rows is searched in
slices, its matches kept to 200,000 cells while every row is counted.
Escape and × close the line and take the marks away. ctrl/⌘+F is left to
the browser in the line itself, in a text field, with a dialog open, and
on a tab that is no table. The line's (i); a phone; the dark theme.

Replace (Edit > Replace…, or Replace ▾ in the line) shows a second line:
Replace changes the cell the cursor is on and goes to the next match (with
the cursor on none it goes to one first), Enter in its box likewise, and
Replace All every cell with a match, in one step of Undo. The text is
replaced at every place in a cell, the whole cell with Whole cell, taken
away by an empty box (a cell left with nothing is missing); what a cell
becomes is stored as if typed: a number, a percent, a date the calendar
has. Left as they are, and counted: a cell that would hold no number or no
date, a formula column's cell (which follows its columns), and a text that
stands in a value label only. A typed hyphen finds a negative number. A
cell whose editor is opened shows its value whole, and left as it is keeps
it, whatever the grid rounds it to; a day the calendar has not got leaves
the cell as it was.

Rows > Row Selection > Select Duplicate Rows: the rows that repeat an
earlier one, in every column or in the selected ones, a missing value like
another, an infinite number like itself only.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-find.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes.
"""
import asyncio
import json
import os
import sys

from cdp import BASE, Checks, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
CTRL, META, SHIFT = 2, 4, 8

HELPERS = r'''
window.__g = () => SM.app.grid;
window.__f = () => SM.app.grid.finder;
// the line as it stands
window.__bar = () => {
  const g = __g(), f = g.finder; if (!f) return null;
  const marks = [...g.rows.querySelectorAll('.sm-cell.is-found')].map((c) => c.textContent);
  return { open: !f.bar.hidden, says: f.count.textContent, none: f.count.classList.contains('is-none'), cursor: [g.cursor.row, g.cursor.col], marks,
    off: [f.prevBtn.disabled, f.nextBtn.disabled, f.selBtn.disabled], q: f.input.value };
};
// type in the line and wait for the search
// (the search starts at the cursor: at the first cell, unless `from` says where, or null leaves it)
window.__find = async (q, { cs = null, whole = null, from = [0, 0] } = {}) => {
  const f = SM.find.open(__g());
  if (from) __g().cursor = { row: from[0], col: from[1] };
  if (cs != null && f.caseBox.checked !== cs) { f.caseBox.checked = cs; f.caseBox.dispatchEvent(new Event('change', { bubbles: true })); }
  if (whole != null && f.wholeBox.checked !== whole) { f.wholeBox.checked = whole; f.wholeBox.dispatchEvent(new Event('change', { bubbles: true })); }
  f.input.value = q; f.input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 180));
  for (let i = 0; i < 600 && f.scanning; i++) await new Promise((r) => setTimeout(r, 20));
  return __bar();
};
window.__settle = async (ms = 320) => { await new Promise((r) => setTimeout(r, ms)); const f = __f(); for (let i = 0; i < 600 && f && f.scanning; i++) await new Promise((r) => setTimeout(r, 20)); return __bar(); };
window.__toast = () => { const t = document.querySelector('.sm-toast'); return t ? t.textContent : null; };
// Replace: what to find and what to put there, the second line shown; then the search is waited for
window.__rep = async (q, put, o = {}) => { const f = SM.find.open(__g()); f.showReplace(true, { focus: false }); f.withInput.value = put; document.querySelectorAll('.sm-toast').forEach((x) => x.remove()); return __find(q, { cs: false, whole: false, ...o }); };
window.__done = async () => { await new Promise((r) => setTimeout(r, 60)); const f = __f(); for (let i = 0; i < 900 && f.scanning; i++) await new Promise((r) => setTimeout(r, 20)); return __bar(); };
// a column's stored values (a missing number as null), and the step Undo would take back
window.__vals = (name) => { const t = SM.app.current; return t.storedValues(t.col(name)).map((v) => (typeof v === 'number' && Number.isNaN(v) ? null : v)); };
window.__undoLabel = () => { const u = SM.app.undoStack; return u.length ? u[u.length - 1].label : null; };
window.__all = async () => { __f().replaceAll(); await __done(); return __toast(); };
window.__only = (name) => { const g = __g(); g.colSel.clear(); if (name) g.colSel.add(SM.app.current.col(name).id); g._layout(); g._render(); SM.app.emit('columnselection', []); };
window.__sel = () => SM.app.current.rowsWith('selected');
// ctrl/⌘+F as the page sees it, on an element: whether the page took it
window.__ctrlF = (on, meta = false) => { const ev = new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: !meta, metaKey: meta, bubbles: true, cancelable: true }); on.dispatchEvent(ev); return ev.defaultPrevented; };
'''

TABLE = r'''(() => {
  const day = (s) => SM.io.parseDate(s);
  const t = new SM.Table({ name: 'Find me', columns: [
    { name: 'name', dataType: 'character', values: ['Anna', 'anna-lisa', 'Bo', '', 'ANNA', 'Cecilia', 'bo', 'Hanna'] },
    { name: 'n', dataType: 'numeric', values: [12, 120, 3.12, NaN, 12, 5, 1200, 0.5] },
    { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: [day('2024-03-12'), day('2024-03-13'), NaN, day('1999-12-31'), day('2024-04-01'), day('2025-01-12'), day('2024-03-31'), day('2001-07-04')] },
    { name: 'grade', dataType: 'numeric', modelingType: 'ordinal', valueLabels: { 1: 'low', 2: 'high' }, values: [1, 2, 1, 2, 1, 2, 1, 3] },
    { name: 'pi', dataType: 'numeric', format: { kind: 'fixed', digits: 2 }, values: [3.14159, 2.71828, 1.41421, 1.73205, 0.57722, 1.61803, 2.50291, 4.6692] },
  ] });
  SM.app.addTable(t);
  return [t.nrows, t.columns.length];
})()'''


REPLACE = r'''(() => {
  const day = (s) => SM.io.parseDate(s);
  const t = new SM.Table({ name: 'Replace me', columns: [
    { name: 'word', dataType: 'character', values: ['cat', 'Cat', 'dog', 'catcat', '', 'concat'] },
    { name: 'n', dataType: 'numeric', values: [12, 120, -5.5, 999, 3.14159, 12] },
    { name: 'pct', dataType: 'numeric', format: { kind: 'percent' }, values: [0.125, 0.5, 0.12, 0.2, 0.3, 0.125] },
    { name: 'day', dataType: 'numeric', format: { kind: 'date' }, values: [day('2024-03-12'), day('2024-03-13'), NaN, day('1999-12-31'), day('2024-04-01'), day('2025-01-12')] },
    { name: 'grade', dataType: 'numeric', modelingType: 'ordinal', valueLabels: { 1: 'low', 2: 'high' }, values: [1, 2, 1, 2, 1, 3] },
    { name: 'code', dataType: 'numeric', missingCodes: [999], values: [1, 999, 2, 999, 3, 4] },
    { name: 'pi', dataType: 'numeric', format: { kind: 'fixed', digits: 2 }, values: [3.14159, 2.71828, 1.41421, 1.73205, 0.57722, 1.61803] },
  ] });
  SM.app.addTable(t);
  SM.formula.apply(t, t.addColumn({ name: 'twice', dataType: 'numeric', values: [] }), ':n * 2');
  return [t.nrows, t.columns.map((c) => c.name), __vals('twice')];
})()'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.5)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(120):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.find)'):
            break
        await asyncio.sleep(0.25)
    await page.ev(HELPERS)


async def click_on(page, expr, modifiers=0):
    xy = await page.ev(f'''(() => {{ const e = {expr}; if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }})()''')
    if not xy:
        return False
    await page.click(*xy, modifiers=modifiers)
    await asyncio.sleep(0.25)
    return True


async def typ(page, text):
    for ch in text:
        code = 'Space' if ch == ' ' else ('Key' + ch.upper()) if ch.isalpha() else ('Digit' + ch) if ch.isdigit() else ''
        await page.key(ch, code=code or None, text=ch)
    await asyncio.sleep(0.1)


async def replacing(page):
    """Replace and Replace All, on a table of its own."""
    r = await page.ev(REPLACE)
    check('a table to replace in, its formula column twice n', r, [6, ['word', 'n', 'pct', 'day', 'grade', 'code', 'pi', 'twice'], [24, 240, -11, 1998, 6.28318, 24]])

    # ---- the second line ---------------------------------------------------------------------------------------------------------
    r = await page.ev('''(async () => { SM.app.menuItems('Edit').find((x) => x.label === 'Replace…').action(); await new Promise((r) => setTimeout(r, 150)); const g = __g(), f = g.finder;
      const a = f.input.getBoundingClientRect(), b = f.rep.getBoundingClientRect(), bar = f.bar.getBoundingClientRect(), gb = g.scroller.getBoundingClientRect();
      return { open: !f.bar.hidden, shown: !f.rep.hidden, toggle: [f.repToggle.textContent, f.repToggle.getAttribute('aria-expanded')], focus: document.activeElement === f.input,
        under: b.top >= a.bottom - 0.5 && b.bottom <= bar.bottom + 0.5, grid: Math.abs(gb.top - bar.bottom) < 1.5, label: f.withInput.getAttribute('aria-label'), has: [...f.rep.querySelectorAll('button')].map((x) => x.textContent), off: [f.repBtn.disabled, f.allBtn.disabled] }; })()''')
    check('Edit > Replace… opens the line with a second line under the first: a box for what to put there, Replace and Replace All (off, nothing being found), the grid under both, the keyboard in the box to find',
          r, {'open': True, 'shown': True, 'toggle': ['Replace ▴', 'true'], 'focus': True, 'under': True, 'grid': True, 'label': 'Replace with', 'has': ['Replace', 'Replace All'], 'off': [True, True]})
    await click_on(page, '__f().repToggle')
    r1 = await page.ev('(() => { const f = __f(); return [f.rep.hidden, f.repToggle.textContent, f.repToggle.getAttribute("aria-expanded"), document.activeElement === f.input]; })()')
    await click_on(page, '__f().repToggle')
    r2 = await page.ev('(() => { const f = __f(); return [f.rep.hidden, f.repToggle.textContent, f.repToggle.getAttribute("aria-expanded"), document.activeElement === f.withInput]; })()')
    check('Replace ▾ hides the second line and shows it again, the keyboard in its box', (r1, r2), ([True, 'Replace ▾', 'false', True], [False, 'Replace ▴', 'true', True]))
    b = await page.ev('__rep("cat", "bird")')
    check('cat is in four cells, the cursor on the first', (b['says'], b['cursor'], await page.ev('[__f().repBtn.disabled, __f().allBtn.disabled]')), ('1 of 4 cells, in 4 rows', [0, 0], [False, False]))
    r = await page.ev('''(async () => { SM.app.menuItems('Edit').find((x) => x.label === 'Replace…').action(); await new Promise((r) => setTimeout(r, 120)); const f = __f(); return [document.activeElement === f.withInput, f.withInput.selectionStart === 0 && f.withInput.selectionEnd === 4]; })()''')
    check('Edit > Replace… with something to find typed already: the keyboard goes to what to put there, selected to type over', r, [True, True])

    # ---- Replace: the cell the cursor is on, and on to the next ---------------------------------------------------------------------
    steps = await page.ev('SM.app.undoStack.length')
    await click_on(page, '__f().repBtn')
    b = await page.ev('__done()')
    check('Replace changes the cell the cursor is on, every place the text stands in it, and goes to the next match',
          (await page.ev('__vals("word")'), b['cursor'], b['says'], await page.ev('[SM.app.undoStack.length, __undoLabel()]')), (['bird', 'Cat', 'dog', 'catcat', None, 'concat'], [1, 0], '1 of 3 cells, in 3 rows', [steps + 1, 'Replace']))
    await page.ev('(() => { const g = __g(); g.cursor = { row: 2, col: 0 }; g.refresh(); })()')
    await click_on(page, '__f().repBtn')
    b = await page.ev('__done()')
    check('with the cursor on no match, Replace goes to the next one and changes nothing', (await page.ev('__vals("word")'), b['cursor'], b['says'], await page.ev('SM.app.undoStack.length')),
          (['bird', 'Cat', 'dog', 'catcat', None, 'concat'], [3, 0], '2 of 3 cells, in 3 rows', steps + 1))
    await page.ev('__f().withInput.focus()')
    await page.key('Enter', code='Enter', text='\r')
    b = await page.ev('__done()')
    check('Enter in the box replaces too: both places in the cell, and on to the next', (await page.ev('__vals("word")'), b['cursor'], b['says']), (['bird', 'Cat', 'dog', 'birdbird', None, 'concat'], [5, 0], '2 of 2 cells, in 2 rows'))
    await click_on(page, '__f().repBtn')
    b = await page.ev('__done()')
    check('at the last match it goes around to the first that is left', (await page.ev('__vals("word")'), b['cursor'], b['says']), (['bird', 'Cat', 'dog', 'birdbird', None, 'conbird'], [1, 0], '1 of 1 cell, in 1 row'))
    r = await page.ev('(async () => { SM.app.undo(); const a = [__vals("word")[5], __toast()]; SM.app.undo(); SM.app.undo(); const b = await __settle(); return [a, __vals("word"), b.says, b.cursor]; })()')
    check('each is a step of Undo, and the line follows the table as it is put back, the cursor where it was', r, [['concat', 'Undid: Replace'], ['cat', 'Cat', 'dog', 'catcat', None, 'concat'], '2 of 4 cells, in 4 rows', [1, 0]])
    r = await page.ev('''(async () => { const f = __f(), g = __g(); g.cursor = { row: 0, col: 0 }; f.input.value = 'dog'; f.replace(); const b = await __done(); const first = [__vals('word')[2], b.cursor, b.says];
      f.replace(); await __done(); const then = __vals('word')[2]; SM.app.undo(); return [first, then]; })()''')
    check('Replace pressed before what was typed is looked for: it is looked for first and the cursor goes to it, and the next press changes it', r, [['dog', [2, 0], '1 of 1 cell, in 1 row'], 'bird'])

    # ---- Replace All ------------------------------------------------------------------------------------------------------------------
    await page.ev('__rep("cat", "bird")')
    steps = await page.ev('SM.app.undoStack.length')
    await click_on(page, '__f().allBtn')
    b = await page.ev('__done()')
    check('Replace All changes every cell with a match and says how many; nothing is found any more, the two buttons are off and the cursor is where it was',
          (await page.ev('__vals("word")'), await page.ev('__toast()'), b['says'], b['none'], b['cursor'], await page.ev('[__f().repBtn.disabled, __f().allBtn.disabled]')),
          (['bird', 'bird', 'dog', 'birdbird', None, 'conbird'], 'Replaced in 4 cells', 'No cell has it', True, [0, 0], [True, True]))
    r = await page.ev('(async () => { const n = SM.app.undoStack.length, label = __undoLabel(); SM.app.undo(); const a = [__vals("word"), __toast()]; SM.app.redo(); const b = __vals("word"); SM.app.undo(); await __done(); return [n, label, a, b, __vals("word")]; })()')
    check('... as one step of Undo, which Redo does again', r, [steps + 1, 'Replace All', [['cat', 'Cat', 'dog', 'catcat', None, 'concat'], 'Undid: Replace All'], ['bird', 'bird', 'dog', 'birdbird', None, 'conbird'], ['cat', 'Cat', 'dog', 'catcat', None, 'concat']])
    r = await page.ev('(async () => { await __rep("Cat", "Lion", { cs: true }); const t = await __all(); const v = __vals("word"); SM.app.undo(); return [t, v]; })()')
    check('Match case: only the cell written so', r, ['Replaced in 1 cell', ['cat', 'Lion', 'dog', 'catcat', None, 'concat']])
    r = await page.ev('(async () => { await __rep("cat", "x", { whole: true }); const t = await __all(); const v = __vals("word"); SM.app.undo(); return [t, v]; })()')
    check('Whole cell: the cells that are the text and nothing else become the new text', r, ['Replaced in 2 cells', ['x', 'x', 'dog', 'catcat', None, 'concat']])
    r = await page.ev('(async () => { await __rep("cat", ""); const t = await __all(); const v = __vals("word"); SM.app.undo(); return [t, v]; })()')
    check('an empty box takes the text away, and a cell left with nothing is missing', r, ['Replaced in 4 cells', [None, None, 'dog', None, None, 'con']])
    r = await page.ev('(async () => { await __rep("dog", "dog"); const n = SM.app.undoStack.length; const t = await __all(); return [t, SM.app.undoStack.length - n]; })()')
    check('the same text put in its own place changes nothing, and is no step', r, ['Nothing replaced: the cells hold that already', 0])

    # ---- numbers, percents, dates: stored as if typed -----------------------------------------------------------------------------------
    b = await page.ev('__rep("12", "13")')
    r = await page.ev('(async () => { const t = await __all(); const fmt = (v) => (v == null ? null : SM.io.formatDate(v)); const out = { toast: t, n: __vals("n"), pct: __vals("pct"), day: __vals("day").map(fmt), twice: __vals("twice") }; SM.app.undo(); await __done(); out.back = [__vals("n"), __vals("pct"), __vals("twice")]; return out; })()')
    check('12 is in nine cells of three columns', b['says'], '1 of 9 cells, in 5 rows')
    check('... replaced with 13: numbers are numbers, a percent a percent, a date a date; a date the calendar has not got is left and counted; the formula column follows',
          r, {'toast': 'Replaced in 8 cells. Left as they are: 1 cell that would hold no date', 'n': [13, 130, -5.5, 999, 3.14159, 13], 'pct': [0.135, 0.5, 0.13, 0.2, 0.3, 0.135],
              'day': ['2024-03-13', '2024-03-13', None, '1999-12-31', '2024-04-01', '2025-01-13'], 'twice': [26, 260, -11, 1998, 6.28318, 26],
              'back': [[12, 120, -5.5, 999, 3.14159, 12], [0.125, 0.5, 0.12, 0.2, 0.3, 0.125], [24, 240, -11, 1998, 6.28318, 24]]})
    await page.ev('__only("n")')
    r = await page.ev('(async () => { const b = await __rep("12", "x"); const n = SM.app.undoStack.length; const t = await __all(); return [b.says, t, __vals("n"), SM.app.undoStack.length - n]; })()')
    check('with a column selected only its cells are looked in; a cell that would hold no number is left, and counted',
          r, ['1 of 3 cells of 1 selected column, in 3 rows', 'Nothing replaced. Left as they are: 3 cells that would hold no number', [12, 120, -5.5, 999, 3.14159, 12], 0])
    r = await page.ev('(async () => { await __rep("12", "7"); const t = await __all(); const out = [t, __vals("n"), __vals("pct")]; SM.app.undo(); return out; })()')
    check('... and Replace All changes the selected column only', r, ['Replaced in 3 cells', [7, 70, -5.5, 999, 3.14159, 7], [0.125, 0.5, 0.12, 0.2, 0.3, 0.125]])
    r = await page.ev('(async () => { await __rep("12", "x", { from: [0, 1] }); const f = __f(); f.replace(); const b = await __done(); return [__toast(), b.cursor, __vals("n")[0]]; })()')
    check('Replace on such a cell says why it is left, and goes on', r, ['n, row 1, is left as it is: it would hold no number', [1, 1], 12])
    await page.ev('__only(null)')
    b = await page.ev('__rep("-5", "5")')
    r = await page.ev('(async () => { const t = await __all(); const out = [t, __vals("n")[2], __vals("twice")[2]]; SM.app.undo(); return out; })()')
    check('a typed hyphen finds the minus sign of a negative number, and the number is replaced in', (b['says'], r), ('1 of 1 cell, in 1 row', ['Replaced in 1 cell', 5.5, 11]))
    b = await page.ev('__rep("999", "", { whole: true })')
    r = await page.ev('(async () => { const t = await __all(); const c = SM.app.current.col("code"); const out = [t, __vals("n"), __vals("code"), (c.coded || []).filter((v) => v !== undefined).length, __vals("twice")[3]]; SM.app.undo(); await __done(); out.push(__vals("code"), __vals("n")[3]); return out; })()')
    check('999 as the whole cell, replaced with nothing: every 999 is missing, a missing value code among them (found by its code), and Undo gives them back',
          (b['says'], r), ('1 of 3 cells, in 2 rows', ['Replaced in 3 cells', [12, 120, -5.5, None, 3.14159, 12], [1, None, 2, None, 3, 4], 0, None, [1, 999, 2, 999, 3, 4], 999]))
    r = await page.ev('(async () => { await __rep("2024", "2023"); const t = await __all(); const d = __vals("day").map((v) => (v == null ? null : SM.io.formatDate(v))); SM.app.undo(); await __rep("2024-03-12", "soon", { whole: true }); return [t, d, await __all()]; })()')
    check('in dates: the year replaced in three of them; a cell that would hold no date is left',
          r, ['Replaced in 3 cells', ['2023-03-12', '2023-03-13', None, '1999-12-31', '2023-04-01', '2025-01-12'], 'Nothing replaced. Left as they are: 1 cell that would hold no date'])
    await page.ev('__only("pi")')
    r = await page.ev('(async () => { const b = await __rep("14", "15"); const t = await __all(); const out = [b.says, t, SM.app.current.col("pi").values.slice(0, 2)]; SM.app.undo(); return out; })()')
    check('a number is worked on as the grid writes it: 3.14 for 3.14159, with 14 replaced by 15, is 3.15, and the other cells keep every digit', r, ['1 of 1 cell of 1 selected column, in 1 row', 'Replaced in 1 cell', [3.15, 2.71828]])
    r = await page.ev('(async () => { await __rep("14", "14"); const n = SM.app.undoStack.length; const t = await __all(); return [t, SM.app.current.col("pi").values.slice(0, 2), SM.app.undoStack.length - n]; })()')
    check('the same text put in its own place in a number written shorter than it is: the cell keeps every digit, and nothing is a step', r, ['Nothing replaced: the cells hold that already', [3.14159, 2.71828], 0])

    # ---- value labels, formula columns ----------------------------------------------------------------------------------------------------
    await page.ev('__only("grade")')
    r = await page.ev('(async () => { const b = await __rep("low", "x"); const t = await __all(); return [b.says, t, __vals("grade")]; })()')
    check('a text that stands in a value label only is found, and left as it is', r, ['1 of 3 cells of 1 selected column, in 3 rows', 'Nothing replaced. Left as they are: 3 cells with the text in a value label only', [1, 2, 1, 2, 1, 3]])
    r = await page.ev('''(async () => { await __rep("2", "1", { whole: true }); const t = await __all(); const g = __g(); g.refresh();
      const shown = [...g.rows.querySelectorAll('.sm-grow')].map((row) => row.querySelector('.sm-cell[data-c="4"]').textContent); const out = [t, __vals("grade"), shown]; SM.app.undo(); return out; })()''')
    check('a labelled value is replaced by its stored value, and the cells show the label of the new one', r, ['Replaced in 2 cells', [1, 1, 1, 1, 1, 3], ['low', 'low', 'low', 'low', 'low', '3']])
    await page.ev('__only("n")')
    r = await page.ev('''(async () => { const c = SM.app.current.col("n"), had = c.valueLabels; c.valueLabels = { 120: '12' };
      const b = await __rep("12", "7", { whole: true }); const t = await __all(); const out = [b.says, t, __vals("n")]; SM.app.undo(); c.valueLabels = had; await __done(); out.push(__vals("n")); return out; })()''')
    check('Whole cell: a cell that is the text by its value label only is left, though the text is a part of its stored value',
          r, ['1 of 3 cells of 1 selected column, in 3 rows', 'Replaced in 2 cells. Left as they are: 1 cell with the text in a value label only', [7, 120, -5.5, 999, 3.14159, 7], [12, 120, -5.5, 999, 3.14159, 12]])
    await page.ev('__only(null)')
    r = await page.ev('(async () => { const b = await __rep("24", "25", { whole: true }); const t = await __all(); const f = __f(); __g().cursor = { row: 0, col: 7 }; document.querySelectorAll(".sm-toast").forEach((x) => x.remove()); f.replace(); await __done(); return [b.says, t, __toast(), __vals("twice")]; })()')
    check('a formula column\'s cells are found, and left to their formula', r, ['1 of 2 cells, in 2 rows', 'Nothing replaced. Left as they are: 2 cells of a formula column', 'twice, row 1, is left as it is: a formula column fills itself', [24, 240, -11, 1998, 6.28318, 24]])
    r = await page.ev('(async () => { await __rep("1", "9"); const t = await __all(); SM.app.undo(); await __done(); return t; })()')
    check('one note counts each kind that is left', r, 'Replaced in 16 cells. Left as they are: 3 cells of a formula column, 4 cells that would hold no date')

    # ---- a cell opened and left as it is -----------------------------------------------------------------------------------------------------
    r = await page.ev('''(() => { const g = __g(), t = SM.app.current; __f().close(); t.setCell(3, t.col('n').id, Infinity);
      const steps = SM.app.undoStack.length; const out = { shown: [], kept: [] };
      for (const [row, name] of [[0, 'pct'], [0, 'pi'], [3, 'n'], [4, 'n'], [0, 'day']]) { g.startEdit(row, t.colIndex(name)); out.shown.push(g.editing.input.value); g.commitEdit(); out.kept.push(t.col(name).values[row]); }
      out.kept[2] = String(out.kept[2]); out.kept[4] = SM.io.formatDate(out.kept[4]); out.steps = SM.app.undoStack.length - steps;
      // (typed over the cell: the first key opens the editor with it)
      const type = (row, name, text) => { g.startEdit(row, t.colIndex(name), text[0]); g.editing.input.value = text; g.commitEdit(); return t.col(name).values[row]; };
      out.typed = [type(1, 'pct', '13%'), type(1, 'pct', '12,5%'), type(2, 'pct', '0.4'), String(type(0, 'n', '−∞')), type(0, 'pi', '3.14'), SM.io.formatDate(type(1, 'day', '2024-02-30')), SM.io.formatDate(type(1, 'day', '2024-02-29'))].map((v) => (typeof v === 'number' && Number.isNaN(v) ? null : v));
      return out; })()''')
    check('a cell whose editor is opened shows its value whole, where the grid rounds it (a percent, two digits, ∞, a date); left as it is it keeps it, and it is no step of Undo',
          (r['shown'], r['kept'], r['steps']), (['12.5%', '3.14159', '∞', '3.14159', '2024-03-12'], [0.125, 3.14159, 'Infinity', 3.14159, '2024-03-12'], 0))
    check('typed: 13% in a percent column is 0.13 (a decimal comma too), a number without the sign is itself, −∞ is the infinity, the digits typed are the number, and a day the calendar has not got leaves the cell as it was',
          r['typed'], [0.13, 0.125, 0.4, '-Infinity', 3.14, '2024-03-13', '2024-02-29'])
    await page.ev('SM.app.closeTable(SM.app.current)')


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)

    # ---- where it is, and how it opens -------------------------------------------------------------------------------------------
    r = await page.ev('(() => { const i = SM.app.menuItems("Edit").find((x) => x.label === "Find…"); return i ? [!!i.disabled, i.key] : null; })()')
    check('Edit has Find…, with its key, off while no table is open', r, [True, 'ctrl F'])
    r = await page.ev('(() => { const all = SM.app.menuItems("Edit").filter((x) => !x.separator).map((x) => x.label); const i = SM.app.menuItems("Edit").find((x) => x.label === "Replace…"); return [all.slice(all.indexOf("Find…")), i ? !!i.disabled : null]; })()')
    check('... and Replace… after it, off as well', r, [['Find…', 'Replace…'], True])
    check('ctrl+F on Home is left to the browser, and opens nothing', await page.ev('[__ctrlF(document.body), document.querySelectorAll(".sm-find:not([hidden])").length]'), [False, 0])
    await page.ev(TABLE)
    r = await page.ev('(() => { const g = __g(); g.scroller.focus(); const w = g.scroller.closest(".sm-gridwrap"); return { grid: Math.round(g.scroller.getBoundingClientRect().height), wrap: Math.round(w.getBoundingClientRect().bottom) }; })()')
    await page.key('f', code='KeyF', modifiers=CTRL)
    await asyncio.sleep(0.3)
    b = await page.ev('''(() => { const g = __g(), f = g.finder, w = g.scroller.closest('.sm-gridwrap'); if (!f) return null;
      const kids = [...w.children].map((e) => e.className.split(' ')[0]); const fb = f.bar.getBoundingClientRect(), gb = g.scroller.getBoundingClientRect();
      return { kids, open: !f.bar.hidden, focus: document.activeElement === f.input, role: f.bar.getAttribute('role'), label: f.input.getAttribute('aria-label'),
        grid: Math.round(gb.height), under: Math.abs(gb.top - fb.bottom) < 1.5, bottom: Math.round(w.getBoundingClientRect().bottom), gridBottom: Math.round(gb.bottom),
        has: [...f.bar.querySelectorAll('button, label')].map((e) => e.getAttribute('aria-label') || e.textContent), info: !!f.bar.querySelector('.kvot-info-slot[data-info-key="grid:find"] .info-btn'), says: f.count.textContent }; })()''')
    check('ctrl+F in the grid opens the line between the grid\'s bar and the grid, the keyboard in its box',
          (b['kids'], b['open'], b['focus'], b['role'], b['label'], b['says']), (['sm-gridbar', 'sm-find', 'sm-grid'], True, True, 'search', 'Find in the table', ''))
    check('... with Previous, Next, Select Rows, Match case, Whole cell, Replace ▾, an (i) and a close button, and the line to replace with not shown',
          (b['has'], b['info'], await page.ev('(() => { const f = __f(); return [f.rep.hidden, f.repToggle.textContent, f.repToggle.getAttribute("aria-expanded"), f.rep.getBoundingClientRect().height]; })()')),
          (['Previous match', 'Next match', 'Select the rows with a match', 'Match case', 'Whole cell', 'Replace: show or hide its line', 'About Find', 'Close Find',
            'Replace in the cell the cursor is on, and go to the next match', 'Replace in every cell with a match'], True, [True, 'Replace ▾', 'false', 0]))
    check('... and the grid keeps its place: it ends where it did, shorter by the line', (b['bottom'] == r['wrap'], b['gridBottom'] == r['wrap'], b['under'], 20 < r['grid'] - b['grid'] < 60), (True, True, True, True))
    audit = json.loads(await page.ev('JSON.stringify(KvotInfo.audit())'))
    check('the (i) has its topic, and its Read more a place in Help', (audit['noTopic'], audit['brokenMore']), ([], []))
    await click_on(page, '__f().bar.querySelector(".info-btn")')
    check('the (i) explains Find', await page.ev('(() => { const p = document.querySelector(".info-panel"); return p && !p.hidden ? [p.querySelector(".info-panel-kicker").textContent, p.querySelector(".info-panel-title").textContent, [...p.querySelectorAll("h3, h4")].map((h) => h.textContent)] : null; })()'),
          ['The grid', 'Find', ['Using it', 'Replacing', 'Choices', 'Where it looks']])
    await page.ev('KvotInfo.close(); __f().input.focus()')

    # ---- typing, the count, the marks, the cursor ---------------------------------------------------------------------------------
    await typ(page, 'anna')
    b = await page.ev('__settle()')
    check('typed with the keys: the cells with it counted, with their rows, each marked, the cursor on the first',
          b, {'open': True, 'says': '1 of 4 cells, in 4 rows', 'none': False, 'cursor': [0, 0], 'marks': ['Anna', 'anna-lisa', 'ANNA', 'Hanna'], 'off': [False, False, False], 'q': 'anna'})
    await shot(page, 'find-01-bar.png')
    await page.key('Enter', code='Enter', text='\r')
    b1 = await page.ev('__bar()')
    await page.key('Enter', code='Enter', text='\r')
    await page.key('Enter', code='Enter', text='\r')
    b3 = await page.ev('__bar()')
    await page.key('Enter', code='Enter', text='\r')
    b4 = await page.ev('__bar()')
    await page.key('Enter', code='Enter', text='\r', modifiers=SHIFT)
    b5 = await page.ev('__bar()')
    check('Enter goes to the next, around the end to the first, and shift+Enter back',
          [(x['says'], x['cursor']) for x in (b1, b3, b4, b5)], [('2 of 4 cells, in 4 rows', [1, 0]), ('4 of 4 cells, in 4 rows', [7, 0]), ('1 of 4 cells, in 4 rows', [0, 0]), ('4 of 4 cells, in 4 rows', [7, 0])])
    await click_on(page, '__f().prevBtn')
    b1 = await page.ev('__bar()')
    await click_on(page, '__f().nextBtn')
    b2 = await page.ev('__bar()')
    check('... and so do the two buttons', [(x['says'], x['cursor']) for x in (b1, b2)], [('3 of 4 cells, in 4 rows', [4, 0]), ('4 of 4 cells, in 4 rows', [7, 0])])
    check('the cursor\'s cell is the grid\'s, shown in its bar', await page.ev('[__g().rows.querySelector(".sm-cell.is-cursor").textContent, __g().rows.querySelector(".sm-cell.is-cursor").classList.contains("is-found")]'), ['Hanna', True])

    # ---- the two choices; what a cell shows -----------------------------------------------------------------------------------
    b = await page.ev('__find("anna", { cs: true })')
    check('Match case: anna is not Anna', (b['says'], b['marks']), ('1 of 2 cells, in 2 rows', ['anna-lisa', 'Hanna']))
    b = await page.ev('__find("anna", { cs: false, whole: true })')
    check('Whole cell: the cell is the text and nothing else', (b['says'], b['marks']), ('1 of 2 cells, in 2 rows', ['Anna', 'ANNA']))
    b = await page.ev('__find("12", { whole: false })')
    check('12 is in 12, 120, 3.12, 1200 and in the dates written with a 12',
          (b['says'], b['marks']), ('1 of 8 cells, in 7 rows', ['12', '2024-03-12', '120', '3.12', '1999-12-31', '12', '2025-01-12', '1200']))
    b = await page.ev('__find("12", { whole: true })')
    check('... and as a whole cell only in the two cells that are 12', (b['says'], b['cursor'], b['marks']), ('1 of 2 cells, in 2 rows', [0, 1], ['12', '12']))
    b = await page.ev('__find("LOW", { whole: false })')
    check('a value label is found as it is shown', (b['says'], b['marks']), ('1 of 4 cells, in 4 rows', ['low', 'low', 'low', 'low']))
    b = await page.ev('__find("2", { whole: true })')
    check('... and a labelled value by the value stored as well', (b['says'], b['marks']), ('1 of 3 cells, in 3 rows', ['high', 'high', 'high']))
    b = await page.ev('__find("2024-03", { whole: false })')
    check('a date as a date', (b['says'], b['marks']), ('1 of 3 cells, in 3 rows', ['2024-03-12', '2024-03-13', '2024-03-31']))
    b = await page.ev('__find("3.14")')
    b2 = await page.ev('__find("3.14159")')
    check('a number as the grid writes it (two decimals shown: 3.14, not 3.14159)', (b['says'], b['marks'], b2['says'], b2['none'], b2['off']), ('1 of 1 cell, in 1 row', ['3.14'], 'No cell has it', True, [True, True, True]))
    missing = await page.ev('[...__g().rows.querySelectorAll(".sm-cell.miss")].map((c) => c.textContent)')
    r = [await page.ev(f'__find({json.dumps(q)})') for q in sorted(set(missing) | {'NaN', 'null'}) if q]
    check('a missing cell matches nothing: not by what stands in it, not by NaN', (len(missing) >= 3, [x['says'] for x in r]), (True, ['No cell has it'] * len(r)))
    b = await page.ev('__find("")')
    check('an empty box finds nothing and says nothing', (b['says'], b['none'], b['marks'], b['off']), ('', False, [], [True, True, True]))

    # ---- from where the cursor stands; Select Rows ---------------------------------------------------------------------------------
    b = await page.ev('__find("anna", { from: [5, 2] })')
    check('the search starts at the cursor: the first match at or after it', (b['says'], b['cursor']), ('4 of 4 cells, in 4 rows', [7, 0]))
    b = await page.ev('__find("bo", { from: [7, 3] })')
    check('... and with none after it, the first from the top', (b['says'], b['cursor']), ('1 of 2 cells, in 2 rows', [2, 0]))
    await page.ev('SM.app.current.select([3])')
    await click_on(page, '__f().selBtn')
    check('Select Rows selects the rows with a match, in place of the selection, and says so', await page.ev('[__sel(), __toast()]'), [[2, 6], 'Selected 2 rows with bo'])

    # ---- only in the selected columns ---------------------------------------------------------------------------------------------
    await page.ev('__find("12")')
    await click_on(page, '__g().head.querySelector(".sm-hcell[data-col=\\"1\\"] .sm-hname")')
    b = await page.ev('__settle()')
    check('with a column selected only it is looked in, and the line says so', (b['says'], b['marks']), ('1 of 5 cells of 1 selected column, in 5 rows', ['12', '120', '3.12', '12', '1200']))
    await click_on(page, '__g().head.querySelector(".sm-hcell[data-col=\\"0\\"] .sm-hname")', modifiers=META)
    b = await page.ev('__settle()')
    b2 = await page.ev('__find("2024")')
    check('... two columns likewise (the click took the cursor off its match: the line says how many, not which), and what is in neither is not found', (b['says'], b2['says'], b2['none']), ('5 cells of 2 selected columns, in 5 rows', 'No cell of 2 selected columns has it', True))
    await page.ev('(() => { const g = __g(); g.colSel.clear(); g._layout(); g._render(); SM.app.emit("columnselection", []); })()')
    b = await page.ev('__settle()')
    check('with the columns let go, every column again, the cursor where it was', (b['says'], b['cursor']), ('4 cells, in 4 rows', [0, 0]))

    # ---- the table changes while the line is open ------------------------------------------------------------------------------------
    b = await page.ev('__find("anna")')
    await page.ev('(() => { const f = __f(); f.step(1); })()')
    r = await page.ev('''(async () => { const t = SM.app.current; t.setCell(2, t.columns[0].id, 'Annabel'); const stale = __bar().says; const b = await __settle(); return [stale, b.says, b.cursor, b.marks]; })()''')
    check('a cell changed is looked through again shortly, the cursor staying on its match', r[1:], ['2 of 5 cells, in 5 rows', [1, 0], ['Anna', 'anna-lisa', 'Annabel', 'ANNA', 'Hanna']])
    # the cursor is the user's: a cell clicked, a change made there, and Next and Previous from it
    await click_on(page, '__g().rows.querySelector(".sm-grow[data-row=\\"5\\"] .sm-cell[data-c=\\"1\\"]")')
    r = await page.ev('''(async () => { const g = __g(), t = SM.app.current, at = __bar(), top = g.scroller.scrollTop; t.setCell(5, t.columns[1].id, 6); const b = await __settle();
      return [at.says, at.cursor, b.says, b.cursor, g.rows.querySelector('.sm-cell.is-cursor').textContent, g.scroller.scrollTop === top]; })()''')
    check('a click on another cell: the line says how many, no longer which; a change made there is looked through again and the cursor stays there',
          r, ['5 cells, in 5 rows', [5, 1], '5 cells, in 5 rows', [5, 1], '6', True])
    r = await page.ev('''(() => { const f = __f(), g = __g(); f.step(1); const next = __bar(); g.cursor = { row: 5, col: 1 }; f.step(-1); const prev = __bar(); return [next.says, next.cursor, prev.says, prev.cursor]; })()''')
    check('from a cell that is no match, Next goes to the first match after it and Previous to the last before it', r, ['5 of 5 cells, in 5 rows', [7, 0], '4 of 5 cells, in 5 rows', [4, 0]])
    r = await page.ev('''(() => { const t = SM.app.current, f = __f(); t.deleteRows([0, 1]); f.step(1); const b = __bar(); return [b.says, b.cursor, t.nrows, SM.app.current.columns[0].values[b.cursor[0]]]; })()''')
    check('rows deleted, and Next pressed at once: the table as it is now is searched first', r, ['3 of 3 cells, in 3 rows', [5, 0], 6, 'Hanna'])
    r = await page.ev('''(() => { const t = SM.app.current, f = __f(); t.deleteRows([5]); f.selectRows(); const says = __bar().says; f.step(1); return [__sel(), says, __toast(), __bar().says, __bar().cursor]; })()''')
    check('... and Select Rows likewise takes the rows of the table as it is, the cursor left alone; Next then goes around to the first match',
          r, [[0, 2], '2 cells, in 2 rows', 'Selected 2 rows with anna', '1 of 2 cells, in 2 rows', [0, 0]])

    # ---- closing -------------------------------------------------------------------------------------------------------------------
    await page.ev('__f().input.focus()')
    await page.key('Escape', code='Escape')
    await asyncio.sleep(0.2)
    r = await page.ev('''(() => { const g = __g(), f = g.finder, w = g.scroller.closest('.sm-gridwrap'); return { hidden: f.bar.hidden, marks: g.rows.querySelectorAll('.sm-cell.is-found').length, focus: document.activeElement === g.scroller, cursor: [g.cursor.row, g.cursor.col], cls: w.classList.contains('has-find') }; })()''')
    check('Escape closes the line: the marks go, the keyboard is the grid\'s, the cursor stays on the match', r, {'hidden': True, 'marks': 0, 'focus': True, 'cursor': [0, 0], 'cls': False})
    await page.key('f', code='KeyF', modifiers=META)
    await asyncio.sleep(0.3)
    b = await page.ev('(() => { const f = __f(); return [!f.bar.hidden, f.input.value, f.input.selectionStart === 0 && f.input.selectionEnd === f.input.value.length, __bar().says]; })()')
    check('⌘+F opens it again with the text it had, selected to type over, and found', b, [True, 'anna', True, '1 of 2 cells, in 2 rows'])
    await click_on(page, '__f().bar.querySelector(".sm-find-x")')
    check('× closes it too', await page.ev('[__f().bar.hidden, __g().rows.querySelectorAll(".sm-cell.is-found").length]'), [True, 0])
    r = await page.ev('''(async () => { SM.app.menuItems('Edit').find((x) => x.label === 'Find…').action(); await new Promise((r) => setTimeout(r, 150)); const f = __f();
      const out = { menu: !f.bar.hidden && document.activeElement === f.input, inLine: __ctrlF(f.input), inLineMeta: __ctrlF(f.input, true) };
      const side = document.querySelector('.sm-side input'); out.inField = __ctrlF(side);
      f.close(); const dlg = SM.paste.open(SM.app); await new Promise((r) => setTimeout(r, 120)); out.dialog = [__ctrlF(document.body), f.bar.hidden]; dlg.close(null);
      out.grid = [__ctrlF(__g().scroller), !f.bar.hidden]; f.close();
      SM.app.showTab(SM.app.homeTab); out.home = [__ctrlF(document.body), f.bar.hidden];
      SM.app.showTab(SM.app.tabOf(SM.app.current));
      return out; })()''')
    check('Edit > Find… opens it; ctrl/⌘+F is the browser\'s in the line itself, in a text field, with a dialog open and on a tab that is no table, and the page\'s in the grid',
          r, {'menu': True, 'inLine': False, 'inLineMeta': False, 'inField': False, 'dialog': [False, True], 'grid': [True, True], 'home': [False, True]})

    # ---- the colours of a found cell, in both themes -----------------------------------------------------------------------------------
    CONTRAST = '''(async () => { await __find('a'); SM.app.current.select([0]); __g().refresh();
      const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const ratio = (a, z) => Math.round(((Math.max(lum(a), lum(z)) + 0.05) / (Math.min(lum(a), lum(z)) + 0.05)) * 10) / 10;
      const probe = (c) => { const p = document.createElement('i'); p.style.color = c; document.body.append(p); const out = getComputedStyle(p).color; p.remove(); return out; };
      const found = [...__g().rows.querySelectorAll('.sm-cell.is-found')], plain = __g().rows.querySelector('.sm-cell:not(.is-found):not(.miss)');
      const fg = (e) => getComputedStyle(e).color, bg = (e) => probe(getComputedStyle(e).backgroundColor);
      const sel = found.find((c) => c.closest('.is-selected')), free = found.find((c) => !c.closest('.is-selected'));
      const ground = probe(getComputedStyle(__g().scroller).backgroundColor);
      const none = __f().count; const was = none.textContent; none.classList.add('is-none'); const noneC = ratio(fg(none), probe(getComputedStyle(__f().bar).backgroundColor)); none.classList.remove('is-none');
      const out = { text: ratio(fg(free), bg(free)), selected: bg(sel) === bg(free), apart: ratio(bg(free), ground) >= 1.25, none: noneC, theme: document.documentElement.dataset.theme || 'light' };
      SM.app.current.select([]); return out; })()'''
    r = await page.ev(CONTRAST)
    check('a found cell (light): its text clear of its ground (4.5 to 1), the ground apart from the grid\'s, the same in a selected row; "No cell has it" clear too',
          (r['text'] >= 4.5, r['selected'], r['apart'], r['none'] >= 4.5), (True, True, True, True))
    await page.ev('document.documentElement.dataset.theme = "dark"')
    await asyncio.sleep(0.2)
    r = await page.ev(CONTRAST)
    check('... and in the dark theme', (r['text'] >= 4.5, r['selected'], r['apart'], r['none'] >= 4.5, r['theme']), (True, True, True, True, 'dark'))
    await shot(page, 'find-02-dark.png')
    await page.ev('document.documentElement.dataset.theme = "light"; __f().close()')

    # ---- a large table: in slices, the matches kept to 200,000 cells ---------------------------------------------------------------------
    r = await page.ev('''(async () => { const n = 300000; const t = new SM.Table({ name: 'Large', columns: [
        { name: 'i', dataType: 'numeric', values: Array.from({ length: n }, (_, i) => i) },
        { name: 'k', dataType: 'character', values: Array.from({ length: n }, (_, i) => 'k' + (i % 7)) },
        { name: 'z', dataType: 'character', values: Array.from({ length: n }, (_, i) => (i % 1000 === 999 ? 'zebra' : 'ok')) }] });
      SM.app.addTable(t); const f = SM.find.open(__g()); f.input.value = 'k'; let ticks = 0; const iv = setInterval(() => { ticks++; }, 5);
      f.scan(); const during = { scanning: f.scanning, says: f.count.textContent, off: [f.prevBtn.disabled, f.selBtn.disabled], stepped: ((at) => { f.step(1); f.selectRows(); return f.at !== at || t.rowsWith('selected').length > 0; })(f.at) };
      const seen = new Set(); while (f.scanning) { seen.add(f.count.textContent); await new Promise((r) => setTimeout(r, 4)); }
      clearInterval(iv);
      const done = { says: f.count.textContent, kept: f.rows.length, total: f.total, rows: f.hitRows.length, cap: SM.find.MAX_MATCHES, drawn: __g().rows.querySelectorAll('.sm-cell').length, marks: __g().rows.querySelectorAll('.sm-cell.is-found').length };
      f.selectRows(); done.selected = t.rowsWith('selected').length; done.toast = __toast();
      f.step(-1); done.last = [f.count.textContent, __g().cursor.row];
      return { during, slices: seen.size >= 2 && [...seen].every((s) => /^Searching… \\d+%$/.test(s)), ticked: ticks > 0, done }; })()''', timeout=120)
    check('300,000 rows: the search goes on in slices, saying how far it is, with the buttons off and the page not held',
          (r['during']['scanning'], bool(__import__('re').fullmatch(r'Searching… \d+%', r['during']['says'])), r['during']['off'], r['during']['stepped'], r['slices'], r['ticked']), (True, True, [True, True], False, True, True))
    d = r['done']
    check('... 599,700 cells have it: the first 200,000 are stepped through (the last of them in row 100,050), every row is counted and Select Rows takes them all',
          (d['says'], d['kept'], d['total'], d['rows'], d['cap'], d['selected'], d['toast'], d['last']),
          ('1 of the first 200,000 of 599,700 cells, in 300,000 rows', 200000, 599700, 300000, 200000, 300000, 'Selected 300,000 rows with k', ['200,000 of the first 200,000 of 599,700 cells, in 300,000 rows', 100049]))
    check('... and only the cells in view are drawn and marked', (d['drawn'] < 400, 0 < d['marks'] <= d['drawn']), (True, True))
    r = await page.ev('''(async () => { const t = SM.app.current, f = __f(); f.showReplace(true, { focus: false }); f.withInput.value = 'q'; const steps = SM.app.undoStack.length;
      const toast = await __all();
      const out = { toast, k: [t.columns[1].values[0], t.columns[1].values[299999]], z: [t.columns[2].values[0], t.columns[2].values[999]], i: t.columns[0].values[5], left: f.total, steps: SM.app.undoStack.length - steps, label: __undoLabel() };
      SM.app.undo(); await __settle();
      out.undone = [t.columns[1].values[0], t.columns[1].values[299999], t.columns[2].values[0], __f().total];
      return out; })()''', timeout=120)
    check('Replace All there changes every one of the 599,700 cells, those past the 200,000 too, in one step that Undo takes back',
          r, {'toast': 'Replaced in 599,700 cells', 'k': ['q0', 'q' + str(299999 % 7)], 'z': ['oq', 'zebra'], 'i': 5, 'left': 0, 'steps': 1, 'label': 'Replace All', 'undone': ['k0', 'k' + str(299999 % 7), 'ok', 599700]})
    b = await page.ev('__find("zebra")')
    await page.key('Enter', code='Enter', text='\r')
    r = await page.ev('(() => { const g = __g(); const first = Number(g.rows.querySelector(".sm-grow .sm-cell").textContent); return [__bar().says, g.cursor, g.scroller.scrollTop > 20000, [...g.rows.querySelectorAll(".sm-cell.is-found")].map((c) => c.textContent)]; })()')
    check('a match far down is brought into view', (b['says'], r[0], r[1], r[2], r[3]), ('1 of 300 cells, in 300 rows', '2 of 300 cells, in 300 rows', {'row': 1999, 'col': 2}, True, ['zebra']))
    await page.ev('__f().close(); SM.app.closeTable(SM.app.current)')

    # ---- a missing value code: found as the grid shows it ---------------------------------------------------------------------------
    r = await page.ev('''(async () => { const t = new SM.Table({ name: 'Codes', columns: [{ name: 'age', dataType: 'numeric', values: [34, 999, 41, 999, 9] }] }); SM.app.addTable(t);
      t.setMissingCodes(t.columns[0].id, [999]); await new Promise((r) => setTimeout(r, 100));
      const shown = [...__g().rows.querySelectorAll('.sm-grow .sm-cell')].map((c) => c.textContent + (c.classList.contains('coded') ? '*' : ''));
      const b = await __find('99'); const dot = await __find('\u2022'); __f().close(); SM.app.closeTable(t);
      return [shown, t.columns[0].values.map((v) => Number.isNaN(v)), b.says, b.cursor, b.marks, dot.says]; })()''')
    check('a cell that holds a missing value code is found by the code, as the grid shows it (and is not found by the mark of a missing cell)',
          r, [['34', '999*', '41', '999*', '9'], [False, True, False, True, False], '1 of 2 cells, in 2 rows', [1, 0], ['999', '999'], 'No cell has it'])

    await replacing(page)

    # ---- Select Duplicate Rows ------------------------------------------------------------------------------------------------------
    r = await page.ev('''(() => { const sub = SM.app.rowsMenuItems().find((i) => i.label === 'Row Selection').submenu().map((i) => i.label || '-'); return sub.slice(0, 6); })()''')
    check('Rows > Row Selection has Select Duplicate Rows, after Select Randomly…', r, ['Select All Rows', 'Invert Row Selection', 'Select Where…', 'Select Randomly…', 'Select Duplicate Rows', '-'])
    DUP = '''(() => { const item = SM.app.rowsMenuItems().find((i) => i.label === 'Row Selection').submenu().find((i) => i.label === 'Select Duplicate Rows');
      document.querySelectorAll('.sm-toast').forEach((x) => x.remove()); item.action(); return [__sel(), __toast()]; })()'''
    await page.ev('''(() => { const t = new SM.Table({ name: 'Twice', columns: [
        { name: 'who', dataType: 'character', values: ['a', 'b', 'a', 'a', 'b', '', '', 'A'] },
        { name: 'n', dataType: 'numeric', values: [1, 2, 1, 2, 2, NaN, NaN, 1] }] }); SM.app.addTable(t); t.select([0, 1]); })()''')
    check('the rows that repeat an earlier one are selected (the first of each is not), a missing value like another, a capital letter not like a small one',
          await page.ev(DUP), [[2, 4, 6], '3 rows repeat an earlier row: selected'])
    await click_on(page, '__g().head.querySelector(".sm-hcell[data-col=\\"1\\"] .sm-hname")')
    check('with a column selected, the rows alike in it', await page.ev(DUP), [[2, 3, 4, 6, 7], '5 rows repeat an earlier row in n: selected'])
    await page.ev('(() => { const g = __g(); g.colSel.clear(); g._layout(); g._render(); SM.app.emit("columnselection", []); const t = SM.app.current; t.deleteRows([2, 4, 6]); })()')
    check('with none, the selection is emptied and it is said', await page.ev(DUP), [[], 'No row repeats an earlier one'])
    await page.ev('(() => { const t = SM.app.current; t.addRows(1); t.setCell(t.nrows - 1, t.columns[0].id, "b"); t.setCell(t.nrows - 1, t.columns[1].id, 2); })()')
    check('one row that repeats: said of one', await page.ev(DUP), [[5], '1 row repeats an earlier row: selected'])
    await page.ev('''(() => { const t = new SM.Table({ name: 'Ends', columns: [{ name: 'x', dataType: 'numeric', values: [Infinity, NaN, Infinity, -Infinity, NaN, 1e308 * 10] }] }); SM.app.addTable(t); })()''')
    check('an infinite number is like itself only: not like a missing value, nor like the infinity of the other sign',
          await page.ev('[String(SM.app.current.columns[0].values[0]), ' + DUP + ']'), ['Infinity', [[2, 4, 5], '3 rows repeat an earlier row: selected']])
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.close()

    # ---- a phone -----------------------------------------------------------------------------------------------------------------
    page = await open_page(BASE + '/smui.html', width=390, height=844)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await page.ev(TABLE)
    await page.ev('__find("anna")')
    r = await page.ev('''(() => { const g = __g(), f = g.finder, fb = f.bar.getBoundingClientRect();
      const inside = [...f.bar.querySelectorAll('input, button, label, .sm-find-count')].filter((e) => !f.rep.contains(e)).every((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left >= 0 && q.right <= innerWidth + 0.5; });
      return { inside, page: document.documentElement.scrollWidth <= innerWidth, font: parseFloat(getComputedStyle(f.input).fontSize) >= 16, grid: g.scroller.getBoundingClientRect().height > 200, says: f.count.textContent, bar: fb.height < 140 }; })()''')
    check('a phone: the line wraps within the screen, its box is typed in without the page zooming (16 px), the grid keeps most of the room',
          r, {'inside': True, 'page': True, 'font': True, 'grid': True, 'says': '1 of 4 cells, in 4 rows', 'bar': True})
    await shot(page, 'find-03-phone.png')
    r = await page.ev('''(() => { const g = __g(), f = g.finder; f.showReplace(true);
      const inside = [...f.bar.querySelectorAll('input, button, label, .sm-find-count')].every((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left >= 0 && q.right <= innerWidth + 0.5; });
      const a = f.input.getBoundingClientRect(), b = f.withInput.getBoundingClientRect();
      return { inside, page: document.documentElement.scrollWidth <= innerWidth, font: parseFloat(getComputedStyle(f.withInput).fontSize) >= 16, under: b.top >= a.bottom, grid: g.scroller.getBoundingClientRect().height > 160, focus: document.activeElement === f.withInput }; })()''')
    check('... and with the line to replace with: both within the screen, its box under the first line and typed in without zooming, the grid still there',
          r, {'inside': True, 'page': True, 'font': True, 'under': True, 'grid': True, 'focus': True})
    await shot(page, 'find-04-phone-replace.png')
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())
