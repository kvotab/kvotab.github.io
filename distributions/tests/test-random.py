#!/usr/bin/env python3
"""distributions.html under a visitor who does things at random.

The other tests do what somebody has thought of. This one presses, types,
chooses and goes from tab to tab as the dice fall, in the page or in whatever
window or menu is open, often before the page is done with the last thing: the
orders that nobody thinks of. After every step the page has to be without a
script error, without its banner for one, and without a "NaN" or an "[object"
among its words; it has to come to rest; and at the end it has to come back
as it was when it is loaded again.

    python3 distributions/tests/test-random.py              three visitors, half a minute each
    python3 distributions/tests/test-random.py 41 42 43     these ones: the numbers are the seeds
    DS_SECONDS=120 python3 distributions/tests/test-random.py 7

A visitor does the same things with the same seed, as far as the page gives
the same answers in the same time. What went wrong is printed with the steps
that came before it. Every third seed is on a phone.

Start a server on the repository root and headless Chrome first, on ports
8851 and 9351 unless DS_HTTP_PORT and DS_CDP_PORT say otherwise (README.md has
the commands). Exit status 0 when every check passes.
"""
import json
import os
import sys

import browser

SECONDS = float(os.environ.get('DS_SECONDS', '30'))

# what the page tells of itself, and its pauses made twelve times as short: a visitor who waits for nothing
EARS = """
  window.__wrong = [];
  addEventListener('error', (e) => window.__wrong.push(`error: ${e.message} ${((e.error && e.error.stack) || '').slice(0, 300)}`));
  addEventListener('unhandledrejection', (e) => window.__wrong.push(`rejected: ${String((e.reason && e.reason.stack) || e.reason).slice(0, 300)}`));
  window.print = () => {};
  const pause = window.setTimeout;
  window.setTimeout = (f, ms, ...rest) => pause(f, ms > 30 ? ms / 12 : ms, ...rest);
"""

VISITOR = r"""(async (seed, ms) => {
  /* mulberry32 */
  let a = seed >>> 0;
  const chance = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const one = (list) => list[Math.floor(chance() * list.length)];
  const NUMBERS = ['0', '1', '-1', '2', '3', '5', '10', '12', '50', '95', '99.9', '100', '1000', '0.1', '0.5', '7.25', '-3.2', '1e-5', '1e5', '1,5', '10,000', '−4', '', '', 'abc', '.', '1/3', '∞', '<0.5', '1e400', '-1e-300'];
  const TEXTS = ['', 'x', 'A + B', 'A * 2 + ln(B)', 'A / 0', '1 2 3 4 5 6 7', '1.2\n3.4\n2.2\n<0.5\n7.1\n9\n2.5', '3;4;5;6;7;8;9;10', '1,2 3,4 5,6 7,8', '5 10\n50 20\n95 44', 'P5 = 2, P95 = 9', 'With ünï and <b>'];
  const uppermost = () => [...document.querySelectorAll('dialog[open], :popover-open')].pop();
  const shut = (over) => { if (over.close) over.close(); else over.hidePopover(); };
  const within = (e) => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }) && !e.disabled && !e.closest('[inert]');
  const called = (e) => `${e.id || String(e.className).split(' ')[0] || e.tagName} "${(e.getAttribute('aria-label') || (e.tagName === 'SELECT' ? '' : e.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 32)}"`;
  const tell = (e, ...what) => { for (const type of what) e.dispatchEvent(new Event(type, { bubbles: true })); };
  const key = (more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true, ...more }));

  /* one thing done; what it was, or nothing where there was nothing to do */
  const step = () => {
    const over = uppermost();
    const at = chance();
    if (at < 0.04) { key(); return 'undo'; }
    if (at < 0.06) { key({ shiftKey: true }); return 'redo'; }
    if (at < 0.14) { if (over) shut(over); const tab = one([...document.querySelectorAll('.ds-tabs [role=tab]')].filter(within)); tab.click(); return `the tab ${tab.dataset.tab}`; }
    if (over && at < 0.3) { shut(over); return `${over.id} shut`; }
    /* not the theme and the full window, which are kept outside the page's state, nor a file's box, which is the browser's */
    const e = one([...(over || document.querySelector('.content')).querySelectorAll('button, input:not([type=file]), select, textarea, summary, a[href^="#"], th.sortable')]
      .filter((x) => within(x) && !x.closest('.ds-help-toc, .ds-toc') && !x.matches('.theme-toggle, .ds-fullbtn')));
    if (!e) { if (over) shut(over); return ''; }
    if (e.tagName === 'SELECT') {
      const o = one([...e.options].filter((x) => !x.disabled));
      if (!o) return '';
      e.value = o.value;
      tell(e, 'input', 'change');
      return `${called(e)} = ${o.value}`;
    }
    if (e.tagName === 'TEXTAREA' || e.matches('input[type=text], input[type=search], input[type=number]')) {
      e.focus();
      e.value = one(e.tagName === 'INPUT' && (e.inputMode || e.dataset.signed !== undefined) ? NUMBERS : TEXTS);
      tell(e, 'input');
      if (chance() < 0.8) tell(e, 'change');
      return `${called(e)} = ${JSON.stringify(e.value)}`;
    }
    e.click();
    return called(e);
  };

  /* what no page should say, outside the Help's words and the code it writes */
  const said = () => {
    const out = window.__wrong.splice(0, window.__wrong.length).slice(0, 2);
    const walk = document.createTreeWalker(document.querySelector('.content'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { data, parentElement: p } = walk.currentNode;
      if (/\bNaN\b|\[object |\bnull\b/.test(data) && !p.closest('script, style, code, pre, textarea, option, #pane-help') && p.checkVisibility()) out.push(`it says: ${data.trim().slice(0, 60)}`);
    }
    const banner = document.querySelector('.failure-banner');
    if (banner && banner.checkVisibility()) { out.push(`the banner: ${banner.textContent.trim().slice(0, 120)}`); banner.querySelector('button').click(); }
    return out;
  };

  const wrong = [];
  const last = [];
  let steps = 0;
  for (const end = performance.now() + ms; performance.now() < end && wrong.length < 5;) {
    const what = step();
    if (!what) continue;
    steps += 1;
    last.push(what);
    if (last.length > 8) last.shift();
    /* now and then the next thing comes before the page is done with this one */
    const quiet = chance() < 0.75 ? await window.__settled(30000) : true;
    const found = said();
    if (quiet !== true && !/hardly a frame/.test(quiet)) found.push(`it does not come to rest: ${quiet}`);
    if (found.length) wrong.push(`step ${steps}, ${found.join('; ')}, after ${last.join(' > ')}`);
  }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  await window.__settled(30000);
  return [steps, wrong];
})"""

# the state as it counts: no order of the keys, nothing that is empty, not what the page only works with (_…), nor the open tab
STATE = ("return JSON.stringify((function plain(v) { return Array.isArray(v) ? v.map(plain) : v && typeof v === 'object'"
         " ? Object.fromEntries(Object.keys(v).sort().filter((k) => !k.startsWith('_') && k !== 'tab' && v[k] !== null && v[k] !== undefined).map((k) => [k, plain(v[k])])) : v; })(ui.app.state));")

# the page has started, also with every distribution taken away: there is something in the editor's place
STARTED = "document.readyState === 'complete' && !!(document.getElementById('dsEditor') || {}).childElementCount"


def visitor(seed):
    async def part(p):
        if seed % 3 == 0:
            await p.size(390, 844, True)
        await p.load(source=EARS)
        got = await p.ev(f'{VISITOR}({seed}, {SECONDS * 1000})', timeout=SECONDS + 120)
        steps, wrong = got if isinstance(got, list) else [0, [str(got)]]
        p.check(f'visitor {seed}, {steps} steps: nothing goes wrong on the way', wrong, [])
        p.check('  and there were enough of them to say so', steps >= 20, True)
        was = await p.js(STATE)
        await p.call('Page.navigate', {'url': 'about:blank'})
        await p.until("location.href === 'about:blank'")
        await p.call('Page.navigate', {'url': browser.URL})
        started = await p.until(STARTED)
        await p.settled()
        now = await p.js(STATE) if started else 'it does not start'
        i = next((k for k, (x, y) in enumerate(zip(was, now)) if x != y), None)
        p.check('  the page comes back as it was', 'the same' if was == now else [was[max(0, (i or 0) - 60):(i or 0) + 60], now[max(0, (i or 0) - 60):(i or 0) + 60]], 'the same')
    return part


if __name__ == '__main__':
    seeds = [int(s) for s in sys.argv[1:]] or [1, 2, 3]
    sys.argv[1:] = []
    browser.main([(f'visitor {s}', visitor(s)) for s in seeds])
