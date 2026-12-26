"""A visitor who presses, types and goes about sudoku.html at random.

    python3 sudoku/tests/test-visitor.py             # three visits, seeds 1 to 3
    python3 sudoku/tests/test-visitor.py 11 12 13    # these seeds
    SU_STEPS=600 python3 sudoku/tests/test-visitor.py 7

The server and the browser are started as for test-ui-more.py (see
README.md). The other tests do what somebody thought of; this one does what
nobody did. A visit is a seeded choice, step after step, among what can be
pressed, dragged, held or filled in just then: in the uppermost dialog or
the menu when one is open, else in the view. After three steps in four the
page is let come to rest; after the fourth it is not, and that quarter is
what finds things.

After each step: no script error and no promise left alone, no box of the
browser's, none of a program's own words ("NaN", "undefined", "[object",
"null") in what is seen or read out, one view shown and the one the page
says, the puzzle's own digits where they were, nothing wider than the
window. After the visit: every move taken back leaves the board as it
began, what the browser has kept is what the page would read back from it,
and a reload shows the same view and the same board (or home, after a game
that was done).

A finding prints the seed, the step and the last steps before it.
"""
import asyncio
import json
import os
import sys

import websockets  # noqa: F401  (said here, not half way through, when it is missing)

import driver as D
from driver import blank_store, check, listen, need, open_tab, run, until

STEPS = int(os.environ.get('SU_STEPS', '260'))
SIZES = [(1280, 800, False), (390, 664, True), (820, 1106, True), (844, 340, True)]

VISITOR = r"""
(() => {
  const rnd = (() => { let a = __SEED__ >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const any = (l) => l[Math.floor(rnd() * l.length)];
  const log = [], faults = [];
  log.push = (what) => { log[log.length] = what; if (window.__say) window.__say(what); };      // told at once: the page may be left by it
  const fault = (what) => { if (faults.length < 6) faults.push(`${what} (step ${log.length}: ${log.slice(-8).join(' > ')})`); };
  window.addEventListener('error', (e) => { if (e.message) fault(`error: ${e.message} ${(e.error && e.error.stack || '').split('\n')[1] || ''}`); });
  window.addEventListener('unhandledrejection', (e) => fault(`promise: ${e.reason && (e.reason.stack || e.reason)}`.slice(0, 300)));
  for (const box of ['alert', 'confirm', 'prompt']) window[box] = () => { fault(`the browser's own ${box}`); return null; };
  window.print = () => {};

  const seen = (el) => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && el.checkVisibility({ visibilityProperty: true }); };
  const layer = () => {
    const open = [...document.querySelectorAll('dialog[open]')];
    if (open.length) return open[open.length - 1];
    const menu = document.getElementById('su-menu');
    return menu && !menu.hidden ? menu : document.getElementById('su');
  };
  const nameOf = (el) => (el.id ? `#${el.id}` : '') + (el.dataset && el.dataset.d ? `[${el.dataset.d}]` : '') + ' ' + (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 28);
  let id = 1, back = 0;      // back: when the browser's Back was pressed, until it has arrived
  window.addEventListener('popstate', () => { back = 0; }, true);
  function pointer(el, type, x, y, o) {
    el.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, pointerId: id, isPrimary: true, pointerType: __TOUCH__ ? 'touch' : 'mouse', clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }, o)));
  }
  const at = (x, y) => document.elementFromPoint(x, y);
  // a press where the thing is, on whatever lies there
  function press(el, o) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect(), x = r.left + r.width * (0.2 + rnd() * 0.6), y = r.top + r.height * (0.2 + rnd() * 0.6);
    const hit = at(x, y);
    if (!hit) return;
    pointer(hit, 'pointerdown', x, y, o);
    const on = at(x, y) || hit;
    pointer(on, 'pointerup', x, y, o);
    if (hit.isConnected) hit.dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true, composed: true, detail: 1, clientX: x, clientY: y }, o)));
    id++;
  }
  function key(k, o) {
    const code = /^[0-9]$/.test(k) ? `Digit${k}` : /^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : k === ' ' ? 'Space' : k;
    const to = document.activeElement || document.body;
    const e = new KeyboardEvent('keydown', Object.assign({ key: k, code, bubbles: true, cancelable: true, composed: true }, o));
    const open = document.querySelectorAll('dialog[open]');
    to.dispatchEvent(e);
    // what the browser itself does with a key
    if (!e.defaultPrevented && k === 'Escape' && open.length) open[open.length - 1].close();
    if (!e.defaultPrevented && (k === 'Enter' || k === ' ') && to.closest && to.closest('button')) to.closest('button').click();
  }
  const TEXTS = ['', '1', '12', '9999', '10000', '10001', '0', '-3', 'abc', '1e3', '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
    '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79', '5'.repeat(81), '0'.repeat(81), '123', 'Kalle', 'Å'.repeat(60), '<b>x</b>'];
  const NOT = /su-reset-all|su-stats-reset|su-offline-all|su-save-file|su-load-file|su-live|su-print-go|su-homelink|kvot|su-share-send/;
  const wants = (el) => seen(el) && !el.disabled && !NOT.test(`${el.id} ${el.className}`) && el.type !== 'file' && !el.closest('.kvot-fullwin') && !(el.tagName === 'LABEL' && /su-file/.test(el.htmlFor)) && !el.closest('[data-family-if]');

  function step() {
    const top = layer(), here = top.id, p = rnd(), state = SU.inspect();
    // on the board: cells, drags, digits and the keys
    if (here === 'su' && state.view === 'game' && p < 0.62) {
      const cells = [...document.querySelectorAll('#su-board .su-cell')];
      const q = rnd();
      if (q < 0.3) { const c = any(cells); log.push(`cell ${c.dataset.cell}`); press(c, rnd() < 0.08 ? { ctrlKey: true } : null); return; }
      if (q < 0.42) {
        const a = any(cells), b = any(cells), r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect(), x1 = r1.left + r1.width / 2, y1 = r1.top + r1.height / 2, x2 = r2.left + r2.width / 2, y2 = r2.top + r2.height / 2;
        log.push(`drag ${a.dataset.cell}-${b.dataset.cell}`);
        const on = at(x1, y1); if (!on) return;
        pointer(on, 'pointerdown', x1, y1);
        for (let k = 1; k <= 6; k++) pointer(on, 'pointermove', x1 + (x2 - x1) * k / 6, y1 + (y2 - y1) * k / 6);
        pointer(on, rnd() < 0.1 ? 'pointercancel' : 'pointerup', x2, y2);
        id++;
        return;
      }
      if (q < 0.75 && state.game && !state.game.done) {
        // the right digit more often than another, or no game would ever end
        const d = state.sel >= 0 && rnd() < 0.8 && state.game.solution ? state.game.solution[state.sel] : String(1 + Math.floor(rnd() * 9));
        log.push(`digit ${d}`); key(d, rnd() < 0.15 ? { shiftKey: true } : null); return;
      }
      const k = any(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Backspace', 'Delete', 'Home', 'End', 'n', 'c', 'f', 'h', 'p', ' ', 'Enter', 'Escape', 'z', 'y', '?']);
      const mod = k === 'z' || k === 'y' ? { ctrlKey: true, shiftKey: rnd() < 0.3 } : rnd() < 0.1 ? { shiftKey: true } : null;
      log.push(`key ${k === ' ' ? 'space' : k}`); key(k, mod); return;
    }
    // (only while there is a view to go back to, and one press at a time: a browser's Back leaves the page otherwise)
    if (p > 0.97 && state.here.trail.length && !state.going && !(back && performance.now() - back < 2000)) { log.push('back'); back = performance.now(); history.back(); return; }
    if (p > 0.955 && top.tagName === 'DIALOG') { log.push('escape'); key('Escape'); return; }
    if (p > 0.94) { log.push('turned'); const r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return; }
    const fields = [...top.querySelectorAll('input:not([type=file]):not([type=checkbox]), textarea')].filter((el) => wants(el) && !el.readOnly);
    if (fields.length && rnd() < 0.3) {
      const f = any(fields); f.focus(); f.value = any(TEXTS); log.push(`write ${nameOf(f)} "${f.value.slice(0, 12)}"`);
      f.dispatchEvent(new Event('input', { bubbles: true })); if (rnd() < 0.5) key('Enter'); f.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const all = [...top.querySelectorAll('button, input[type=checkbox], .su-cell, summary, [role=slider]')].filter(wants);
    if (!all.length) { log.push('nothing to press'); key('Escape'); return; }
    // the view's cells would drown its buttons
    const cells = all.filter((el) => el.matches('.su-cell, .su-libcell, .su-cal-day, .su-step')), rest = all.filter((el) => !cells.includes(el));
    const el = any(cells.length && (rnd() < 0.3 || !rest.length) ? cells : rest);
    log.push(`press ${nameOf(el)}`);
    press(el);
  }

  const PROGRAM = /\bNaN\b|\bundefined\b|\[object|\bnull\b|\{\w+\}/;
  function look() {
    const state = SU.inspect();
    const views = [...document.querySelectorAll('.su-view')].filter((v) => !v.hidden).map((v) => v.id);
    if (views.length !== 1 || views[0] !== `su-${state.view}`) fault(`views shown: ${views} for ${state.view}`);
    if (!document.getElementById('su-title').textContent.trim()) fault('no title');
    for (const root of [document.getElementById('su'), document.getElementById('su-toast'), document.getElementById('su-menu'), ...document.querySelectorAll('dialog[open]')]) {
      if (!root || !seen(root)) continue;
      const words = root.innerText;
      const bad = PROGRAM.exec(words);
      if (bad) fault(`"${words.slice(Math.max(0, bad.index - 30), bad.index + 30).replace(/\n/g, '/')}" is seen`);
      for (const el of root.querySelectorAll('[aria-label], [title], [placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) if (PROGRAM.test(el.getAttribute(a) || '')) fault(`${a} "${el.getAttribute(a)}"`);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) fault(`the page is ${document.documentElement.scrollWidth} px wide in ${innerWidth}`);
    const view = document.getElementById(views[0]);
    if (view && view.scrollWidth > view.clientWidth + 1) fault(`${view.id} is ${view.scrollWidth} px wide in ${view.clientWidth}`);
    const g = state.game;
    if (g) for (let i = 0; i < 81; i++) if (g.givens[i] !== '.' && g.values[i] !== g.givens[i]) { fault(`the clue in cell ${i} is ${g.values[i]}, was ${g.givens[i]}`); break; }
    if (g && g.done && !g.revealed && g.values !== g.solution) fault('done, but not the solution');
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const rest = () => wait(0).then(() => new Promise((r) => requestAnimationFrame(() => r())));
  // (4 s at most: a puzzle or a lesson may have to be fetched first)
  const comes = async (is) => { for (const end = performance.now() + 4000; !is() && performance.now() < end;) await wait(10); return is(); };
  // the browser's entry is of what is shown, or Back would lead astray
  const entered = () => { const s = SU.inspect(), h = history.state; return !s.going && !!h && h.su === s.view && JSON.stringify(h.trail) === JSON.stringify(s.here.trail); };
  window.__visit = async (n) => {
    const end = performance.now() + 40000;
    for (let k = 0; k < n && faults.length < 6 && performance.now() < end; k++) {
      try { step(); } catch (e) { fault(`the step itself: ${e.stack}`.slice(0, 300)); }
      // (the browser's Back is let arrive: with one of the page's pressed as well it is two steps, and out of the page)
      if (back) { await comes(() => !back); back = 0; }
      if (rnd() < 0.75) {
        await rest();
        if (rnd() < 0.15) { await wait(420); if (!await comes(entered)) fault(`the browser's entry is ${JSON.stringify(history.state)} where ${SU.inspect().view} is shown`); }
      }
      look();
    }
    return { steps: log.length, faults, last: log.slice(-8) };
  };
  // At the end: all that has been done to the board taken back, one move after the other.
  window.__undone = async () => {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    const s = SU.inspect();
    if (!s.game || s.game.done) return true;
    if (s.view !== 'game') return true;
    const close = document.getElementById('su-analysis-close'); if (close && seen(close)) close.click();
    const n = s.game.undo;
    for (let k = 0; k < n; k++) document.getElementById('su-undo').click();
    const e = SU.inspect().game, start = e.undo === 0 && (n >= 500 || n === 300 || e.values === e.givens || window.__carried);
    for (let k = 0; k < n; k++) document.getElementById('su-redo').click();
    const again = SU.inspect().game;
    return start && again.values === s.game.values && JSON.stringify(again.notes) === JSON.stringify(s.game.notes) && again.colours === s.game.colours ? true : `undone ${n}: ${e.undo} left, ${e.values}; again ${again.values} for ${s.game.values}`;
  };
})()
"""

# What the page has kept, read back as the page itself would read it, is the same.
SOUND = """(() => { const s = localStorage.getItem('sudoku.v1'); if (!s) return true; const o = JSON.parse(s), r = SU_RECORD.sound(o);
  const plain = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  for (const k of Object.keys(r)) if (plain(r[k]) !== plain(o[k])) return `${k}: ${plain(o[k]).slice(0, 160)} is read back as ${plain(r[k]).slice(0, 160)}`;
  return true; })()"""


def visit(number):
    async def part(page):
        w, h, touch = SIZES[number % len(SIZES)]
        store = blank_store(settings={'lang': 'sv' if number % 2 else 'en', 'mistakes': ['show', 'clash', 'never'][number % 3], 'notesStart': 'all' if number % 5 == 0 else 'empty',
                                      'hintStyle': 'all' if number % 4 == 1 else 'steps'})
        await open_tab(page, w, h, touch, store)
        await listen(page)
        await page.ev("askToInstall(['no', 'dismissed', 'no', 'accepted'])")
        await page.ev(VISITOR.replace('__SEED__', str(number)).replace('__TOUCH__', 'true' if touch else 'false'))
        got = await page.ev(f'__visit({STEPS})')
        if not isinstance(got, dict):
            got = {'steps': len(page.said), 'faults': [f'the page was left for {await page.ev("location.href")} (step {len(page.said)}: {" > ".join(page.said[-12:])})']}
            check(f'visit {number} ({w} x {h}): {got["steps"]} steps, and nothing found', got['faults'], [])
            return
        check(f'visit {number} ({w} x {h}): {got["steps"]} steps, and nothing found', got['faults'], [])
        check(f'visit {number}: at least sixty steps were taken', got['steps'] >= 60)
        check(f'visit {number}: every move taken back, and done again', await page.ev('__undone()'))
        await page.ev("(window.dispatchEvent(new Event('pagehide')), true)")
        check(f'visit {number}: what is kept is what is read back', await page.ev(SOUND))
        before = await page.ev('SU.inspect()')
        await page.ev('(window.__old = true)')
        await page.call('Page.reload', {}, session=page.sid)
        await need(page, f'!window.__old && {D.READY}', 'the page after a reload')
        # (a game that is over and done is shown until the page is left; then its entry leads home)
        ended = before['view'] == 'game' and bool(before['game']['done'])
        view = 'home' if ended else before['view']
        await until(page, f"SU.inspect().view === {json.dumps(view)}")
        after = await page.ev('SU.inspect()')
        check(f'visit {number}: a reload shows ' + ('home after a game that was done' if ended else 'the same view') + ', in the same language', [after['view'], after['lang']], [view, before['lang']])
        if before['view'] == 'game' and before['game'] and not before['game']['done']:
            keys = ['id', 'values', 'notes', 'colours', 'marks', 'hints', 'mistakes']
            check(f'visit {number}: and the same board', {k: after['game'][k] for k in keys} if after['game'] else None, {k: before['game'][k] for k in keys})
    return part


if __name__ == '__main__':
    seeds = [int(a) for a in sys.argv[1:] if a.lstrip('-').isdigit()] or [1, 2, 3]
    sys.argv = sys.argv[:1]
    asyncio.run(run({f'visit-{n}': visit(n) for n in seeds}))
