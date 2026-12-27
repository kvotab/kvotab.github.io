#!/usr/bin/env python3
"""zoterify.html under a visitor who does things at random.

The other tests do what somebody has thought of. This one opens files, decides
about references, types, chooses, saves and goes from tab to tab as the dice
fall, often before the page is done with the last thing: the orders that nobody
thinks of. A button is pressed as a hand does it, down and then up, and what was
typed in a box counts from when the box is left for the button.

After every step the page has to be without a script error, and without a "NaN",
an "undefined" or an "[object" among its words; it has to come to rest; the
numbers it shows have to be those of the references; what is in view has to be
what it would be if it were drawn anew; the keyboard may not be lost; and nothing
may be taken away from under the hand between down and up. At the end a copy has to pass its check, and the
decisions and the settings have to come back when the page is loaded again.

    python3 zoterify/tests/test-random.py              four visitors, 25 seconds each
    python3 zoterify/tests/test-random.py 41 42 43     these ones: the numbers are the seeds
    ZF_SECONDS=120 python3 zoterify/tests/test-random.py 7

A visitor does the same things with the same seed as far as the page answers in
the same time. What went wrong is printed with the steps that came before it.
Every third seed is on a phone. The server, the browser and the other ZF_ names
are those of test-ui.py (README.md).
"""
import asyncio
import base64
import json
import os
import sys

from asking import READY, fixture
from docx_read import make_docx
from driver import run_parts

SECONDS = float(os.environ.get('ZF_SECONDS', '25'))

# what the page tells of its own faults, no paper, and files that come late
EARS = """
  window.__wrong = [];
  addEventListener('error', (e) => window.__wrong.push(`error: ${e.message} ${((e.error && e.error.stack) || '').slice(0, 300)}`));
  addEventListener('unhandledrejection', (e) => window.__wrong.push(`rejected: ${String((e.reason && e.reason.stack) || e.reason).slice(0, 300)}`));
  window.print = () => {};
  /* every fifth time the bytes of a file come late, as when it is kept online only and has to be fetched */
  const bytes = Blob.prototype.arrayBuffer;
  let asked = 0;
  Blob.prototype.arrayBuffer = async function () { asked += 1; if (asked % 5 === 0) await new Promise((go) => { setTimeout(go, (asked * 7) % 90); }); return bytes.call(this); };
"""

# Beside the fixture, which cites by name and year: one that cites some of the same works, one that cites by numbers, one with
# nothing to convert, and what is no document.
OTHER = make_docx(['The bentonite swells (Smith et al. 2020; Nilsson 2015), as Zzyzx (1999) has it too.', 'It is so in crystalline rock (Stone et al. 2017), and by the measurements of Berg (2011).',
                   'References', 'Berg A, 2011. Measurements in the field. Journal of Rocks 3, 1–9.', 'Nilsson P, 2015. A report. SKB R-15-01.', 'Zzyzx Q, 1999. Not in any library.'], headings=(2,), notes=['See also Nilsson (2015).'])
NUMBERS = make_docx(['Rock is dense [1], and wet [2, 3].', 'It has been said twice [1–3].', 'References', '[1] Smith J, 2020. Bentonite. Applied Clay Science 1, 2–9.', '[2] Nilsson P, 2015. A report. SKB R-15-01.',
                     '[3] Zzyzx Q, 1999. Not in any library.'], headings=(2,))
NOTHING = make_docx(['There is no citation in this one.'])

VISITOR = r"""(async (seed, ms, given) => {
  /* mulberry32 */
  let a = seed >>> 0;
  const chance = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const one = (list) => list[Math.floor(chance() * list.length)];
  const $ = (id) => document.getElementById(id);
  const state = ZFPage.getState();
  const file = (name) => new File([Uint8Array.from(atob(given[name]), (c) => c.charCodeAt(0))], name.replace(/^.*\//, ''));
  const SETS = [['fixture.docx'], ['fixture.docx', 'fixture-wal.sqlite', 'fixture-wal.sqlite-wal'], ['other.docx'], ['numbers.docx'], ['nothing.docx'], ['fixture-wal.sqlite'], ['fixture-wal.sqlite-wal'],
    ['fixture-wal.sqlite', 'fixture-wal.sqlite-wal'], ['notes.txt'], ['broken.docx'], ['other.docx', 'numbers.docx'], ['example.sqlite']];
  const TEXTS = ['', ' ', 'smith', 'nilsson 2015', 'jones copper', 'zzyzx', 'a', 'R-15-01', '¶ 1', '<b>&amp;', '((', 'No such words at all'];
  const NAMES = ['', 'Data report: SKB TR-10-52', 'Data report: SKB TR-10-52\nMain report: SKB TR-11-01', 'no colon', ': nothing', 'SR-Site: Smith 2020\n\n\nX: ', 'A: B'];
  const KEYS = ['1', '2', '3', '0', 't', 'x', 'u', '/', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Escape', 'Enter', 'Home', 'End'];

  const turn = () => new Promise((go) => { setTimeout(go); });
  const taken = []; // each time files were given, till the page is done with them
  const give = (files) => { taken.push(ZFPage.addFiles(files)); };
  const uppermost = () => [...document.querySelectorAll('dialog[open]')].pop() || (!$('zfExportMenu').hidden && $('zfExportMenu')) || null;
  const within = (e) => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }) && !e.disabled && !e.closest('[inert]');
  const PRESSED = 'button, input:not([type=file]), select, textarea, summary, [role=button], a[href^="#"]';
  const called = (e) => `${e.id || e.dataset.onClick || String(e.className).split(' ')[0] || e.tagName} "${(e.getAttribute('aria-label') || (e.tagName === 'SELECT' ? '' : e.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
  const tell = (e, type, more = {}) => e.dispatchEvent(new (more.key ? KeyboardEvent : /^pointer/.test(type) ? PointerEvent : /^mouse/.test(type) ? MouseEvent : Event)(type, { bubbles: true, cancelable: true, ...more }));
  const wrong = [];
  const last = [];
  const fault = (what) => wrong.push(`step ${steps}: ${what}, after ${last.join(' > ')}`);

  /* what was typed in a box counts from when it is left */
  let typed = null;
  const leave = (to) => { if (typed && typed !== to) { const box = typed; typed = null; if (box.isConnected) tell(box, 'change'); } };

  /* a press as a hand makes it: down, the keyboard to it, a while, up. What was under the hand has to be there still. */
  const press = async (e) => {
    e.scrollIntoView({ block: 'nearest' });
    const at = { pointerId: 1, button: 0, clientX: 5, clientY: 5 };
    const now = () => [state.doc, state.db, state.run, state.saved, state.tab];
    const was = now(); // (what has been opened or analysed meanwhile takes the place of what was there)
    tell(e, 'pointerdown', at);
    tell(e, 'mousedown', at);
    leave(e);
    e.focus({ preventScroll: true });
    if (chance() < 0.4) for (let k = 0; k < 4; k++) await turn();
    const there = e.isConnected && e.getClientRects().length > 0;
    tell(e, 'pointerup', at);
    tell(e, 'mouseup', at);
    if (there) e.click(); else if (now().every((v, k) => v === was[k])) fault(`${called(e)} was taken away from under the hand`);
  };
  const key = (name, more = {}) => { if (name === 'Enter') leave(null); return tell(document.activeElement || document.body, 'keydown', { key: name, ...more }); };

  /* one thing done; what it was, or nothing where there was nothing to do */
  const step = async () => {
    const over = uppermost();
    const dice = chance();
    Object.assign(__picks, { file: one(['', 'docs/fixture.docx', 'docs/other.docx', 'docs/notes.txt']), folder: one(['', 'lib', 'docs']), save: one(['', 'copies/a.docx', 'copies/b.docx', 'docs/fixture.docx']) });
    if (over && dice < 0.2) { if (over.close) over.close(); else key('Escape'); return `${over.id} shut`; }
    if (!over) {
      if (dice < 0.05) { const again = chance() < 0.4; document.body.focus(); tell(document.body, 'keydown', { key: 'z', ctrlKey: true, shiftKey: again }); return again ? 'Ctrl-Shift-Z' : 'Ctrl-Z'; }
      if (dice < 0.08) { key('Enter', { ctrlKey: true }); return 'Ctrl-Enter'; }
      if (dice < 0.11) { key('s', { ctrlKey: true }); return 'Ctrl-S'; }
      if (dice < 0.16) { const names = one(SETS); give(names.map(file)); return `given ${names.join(', ')}`; }
      if (dice < 0.18) { window.dispatchEvent(new Event('focus')); return 'back from another program'; }
      if (dice < 0.2) { const name = one(['fixture.docx', 'other.docx']); await __disk.put('docs/fixture.docx', given[name]); return `${name} written to the disk as fixture.docx`; }
      if (dice < 0.22) { const { saved } = state; if (!saved) return ''; give([new File([saved.bytes], saved.fileName)]); return `the copy ${saved.fileName} opened`; }
      if (dice < 0.24) { const kept = [...__saved].reverse().find((f) => /_decisions\.json$/.test(f.name)); if (!kept) return ''; give([new File([kept.blob], kept.name)]); return `${kept.name} opened`; }
      if (dice < 0.4 && document.activeElement.closest('.zf-item, .zf-m')) { const k = one(KEYS); const e = document.activeElement; key(k); return `the key ${k} on ${called(e)}`; }
      if (dice < 0.5 && !state.run && within($('zfAnalyse'))) { await press($('zfAnalyse')); return 'Analyse'; }
      if (dice < 0.58) { const tab = one([...document.querySelectorAll('.zf-tabs [role=tab]')].filter(within)); await press(tab); return `the tab ${tab.dataset.tab}`; }
    }
    /* not the theme and the full window, which are the site's; more often in the work area than in the settings */
    const from = over || (chance() < 0.7 ? document.querySelector('.zf-pane:not([hidden])') : document.querySelector('.zf-side'));
    const e = one([...from.querySelectorAll(PRESSED)].filter((x) => within(x) && !(x.classList.contains('kvot-info-btn') && chance() < 0.9)));
    if (!e) return '';
    if (e.tagName === 'SELECT') {
      const o = one([...e.options].filter((x) => !x.disabled));
      if (!o) return '';
      leave(e);
      e.focus({ preventScroll: true });
      e.value = o.value;
      tell(e, 'change');
      return `${called(e)} = ${o.value}`;
    }
    if (e.type === 'range') { leave(e); e.value = one(['0', '1', '2']); tell(e, 'input'); tell(e, 'change'); return `${called(e)} = ${e.value}`; }
    if (e.tagName === 'TEXTAREA' || e.matches('input[type=text], input[type=search]')) {
      leave(e);
      e.focus({ preventScroll: true });
      e.value = one(e.tagName === 'TEXTAREA' ? NAMES : TEXTS);
      tell(e, 'input');
      typed = e;
      return `${called(e)} = ${JSON.stringify(e.value)}`;
    }
    const name = called(e);
    await press(e);
    return name;
  };

  /* at rest: nothing at work, nor said to be, and nothing that waits to be drawn or kept */
  const rest = async () => {
    const end = performance.now() + 60000;
    for (let quiet = 0; quiet < 6;) {
      await turn();
      quiet = state.busy || /…$/.test($('zfStatus').textContent) ? 0 : quiet + 1;
      if (performance.now() > end) { fault(`it does not come to rest; it says "${$('zfStatus').textContent}"`); return; }
    }
  };

  /* what the pane in view shows, without what is of the hand: the keyboard's stop, and what a search found */
  const shown = () => {
    const pane = document.querySelector('.zf-pane:not([hidden])').cloneNode(true);
    for (const e of pane.querySelectorAll('.zf-found')) e.replaceChildren();
    for (const e of pane.querySelectorAll('[tabindex]')) e.removeAttribute('tabindex');
    return pane.innerHTML;
  };

  /* what no page should say, and what has to be so at rest */
  let had = ''; // what had the keyboard; from the first on something has
  const look = () => {
    for (const w of __wrong.splice(0, __wrong.length).slice(0, 2)) fault(w);
    const walk = document.createTreeWalker(document.querySelector('.content'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { data, parentElement: p } = walk.currentNode;
      if (/\bNaN\b|\[object |\bnull\b|\bundefined\b/.test(data) && !p.closest('script, style, code, pre, textarea, #zfPane-help') && p.checkVisibility()) fault(`it says "${data.trim().slice(0, 80)}"`);
    }
    if (!$('zfProgressTrack').hidden) fault('the bar of what is done is there, and nothing is at work');
    const has = document.activeElement === document.body ? '' : called(document.activeElement);
    if (had && !has) fault(`nobody has the keyboard, which ${had} had`);
    had = has;
    const tabs = Object.fromEntries([...document.querySelectorAll('.zf-tabs button')].map((b) => [b.dataset.tab, Number((b.querySelector('.zf-count') || { textContent: '0' }).textContent.replace(/\D/g, ''))]));
    const { run } = state;
    if (run) {
      const of = {};
      for (const w of run.works.values()) { const s = ZFPage.statusOf(w.at[0]); of[s] = (of[s] || 0) + 1; }
      const sum = (...names) => names.reduce((n, s) => n + (of[s] || 0), 0);
      const want = [sum('ambiguous', 'year', 'possible', 'none', 'dismissed', 'unlinked'), sum('matched', 'chosen', 'picked'), run.parsed.refs.length];
      const got = [tabs.review, tabs.linked, tabs.all];
      if (String(got) !== String(want)) fault(`the tabs say ${got}, and it is ${want}`);
      const both = state.book.keysRead('aside').filter((k) => run.works.has(k));
      if (both.length) fault(`it was said not to be a citation, and is one: ${both}`);
    } else if (tabs.review || tabs.linked || tabs.all) fault('there is no analysis, and the tabs have numbers');
    if (state.saved && state.saved.faults.length) { fault(`a copy did not pass its check: ${state.saved.faults.join('; ')}`); state.saved = null; }
  };
  const drawnAnew = () => {
    const { tab } = state;
    if (tab === 'help') return;
    const was = shown();
    $('zfReview').replaceChildren();
    ZFUi.renderAll();
    const now = shown();
    if (now === was) return;
    const i = [...now].findIndex((c, k) => c !== was[k]);
    fault(`the tab ${tab} is not as it is when it is drawn anew: ...${was.slice(Math.max(0, i - 60), i + 100)}... and then ...${now.slice(Math.max(0, i - 60), i + 100)}...`);
  };

  let steps = 0;
  await rest();
  for (const end = performance.now() + ms; performance.now() < end && wrong.length < 5;) {
    const what = await step();
    if (!what) continue;
    steps += 1;
    last.push(what);
    if (last.length > 10) last.shift();
    /* now and then the next thing comes before the page is done with this one */
    if (chance() < 0.25) continue;
    await rest();
    look();
    if (chance() < 0.3) drawnAnew();
  }
  leave(null);
  await Promise.all(taken);
  await rest();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  return [steps, wrong];
})"""

# the decisions as they are kept, and the settings
KEPT = "(() => { const s = ZFPage.getState(); return [s.book.entries().map((e) => JSON.stringify(e, Object.keys(e).sort())).sort(), JSON.stringify(s.settings, Object.keys(s.settings).sort())]; })()"


def visitor(seed):
    async def part(p):
        if seed % 3 == 0:
            await p.size(390, 844, True)
        given = {'fixture.docx': fixture('fixture.docx'), 'other.docx': OTHER, 'numbers.docx': NUMBERS, 'nothing.docx': NOTHING, 'notes.txt': b'Notes of mine.', 'broken.docx': fixture('fixture.docx')[:4000],
                 'fixture-wal.sqlite': fixture('fixture-wal.sqlite'), 'fixture-wal.sqlite-wal': fixture('fixture-wal.sqlite-wal'), 'example.sqlite': fixture('../../example/example.sqlite')}
        for path, name in (('docs/fixture.docx', 'fixture.docx'), ('docs/other.docx', 'other.docx'), ('docs/notes.txt', 'notes.txt'), ('lib/zotero.sqlite', 'fixture-wal.sqlite'), ('lib/zotero.sqlite-wal', 'fixture-wal.sqlite-wal')):
            await p.put(path, given[name])
        files = json.dumps({name: base64.b64encode(data).decode() for name, data in given.items()})
        got = await p.ev(f'{VISITOR}({seed}, {SECONDS * 1000}, {files})')
        steps, wrong = got if isinstance(got, list) else [0, [str(got)]]
        p.check(f'visitor {seed}, {steps} steps: nothing goes wrong on the way', wrong, [])
        p.check('  and there were enough of them to say so', steps >= 2 * SECONDS, True)
        p.took()  # (the console's faults are among those, with the steps before them)

        # What the page has at the end, saved; and the same when it is opened again.
        await p.give(('fixture.docx', given['fixture.docx']), *((n, given[n]) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
        await p.need(READY, 'the two files')
        await p.ev('ZFPage.analyse()')
        await p.ev('ZFUi.keepDecisions()')  # (as the next decision would: those of the open document may have been forgotten in the box)
        await p.ev('ZFPage.save()')
        faults, said = await p.ev('[ZFPage.getState().saved && ZFPage.getState().saved.faults, document.getElementById("zfStatus").textContent]')
        p.check('  a copy saved at the end passes its check, if there is anything to write', faults == [] or said == 'Nothing is resolved yet, so there is nothing to write.' or [faults, said])
        keeps = await p.ev('ZFPage.getState().settings.keep')
        if keeps:
            await p.settle('ZFPage.getState().unkept.size', 0)
        was = await p.ev(KEPT)
        await p.reload()
        await p.give(('fixture.docx', given['fixture.docx']), *((n, given[n]) for n in ('fixture-wal.sqlite', 'fixture-wal.sqlite-wal')))
        await p.need(READY, 'the two files, again')
        await p.ev('ZFPage.analyse()')
        now = await p.ev(KEPT)
        p.check('  the settings come back as they were', now[1], was[1])
        p.check(f'  and the decisions{"" if keeps else ", which were not to be kept, do not"}', now[0], was[0] if keeps else [])
    return part


if __name__ == '__main__':
    seeds = [int(s) for s in sys.argv[1:]] or [1, 2, 3, 4]
    parts = {f'visitor {s}': visitor(s) for s in seeds}
    sys.exit(asyncio.run(run_parts(parts, [], {name: EARS for name in parts})))
