#!/usr/bin/env python3
"""bokstaver.html with somebody who does things at random.

The other tests go the ways that somebody has thought of. Here a visitor
writes, scribbles, presses, types and leaves by the numbers of a seed, often
before the page is done with the last thing; and meanwhile the tablet is
turned, the page is loaded again or left and come back to, another window
writes in the same store, the browser stops keeping things and begins again,
and a night goes by. One in three begins as somebody new, one as somebody who
has written for weeks, and one with a store that has been broken by hand
(test-hostile.js).

After every step: no error, nothing that says so to the visitor, no
"undefined" or "NaN" among the words; one part of the page to be seen, all of
it within the window; every button with a name, those of an exercise where they
can be reached; and what is kept is sound. And at the end nothing more happens
at random: then the visitor does what the page asks for, and has to come to the
end of the day's pass. Whoever does not has got stuck.

    python3 bokstaver/tests/test-random.py                three visitors, half a minute each
    python3 bokstaver/tests/test-random.py 41 42 43       these: the numbers are the seeds
    BK_SECONDS=120 python3 bokstaver/tests/test-random.py 7

What went wrong is printed with the steps that came before it. A seed gives the
same things to do, as far as the page answers in the same time.

Start the server and the browser as test-ui.py says (ports 8878 and 9378, or
BK_HTTP_PORT and BK_CDP_PORT). Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import random
import subprocess
import sys
import time

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
import driver
from checks import PAD, PHONE, SIDE, SMALL, SMALLSIDE, UPRIGHT, Checks

HERE = os.path.dirname(os.path.abspath(__file__))
SECONDS = float(os.environ.get('BK_SECONDS', '30'))
GO_ON = 45          # seconds at the most for the day's pass, by somebody who does what the page says

VISITOR = r"""
(() => {
  const PEN = """ + driver.PENCIL + r""";
  window.__wrong = [];
  addEventListener('error', e => __wrong.push(`error: ${e.message} ${((e.error && e.error.stack) || '').slice(0, 400)}`));
  addEventListener('unhandledrejection', e => __wrong.push(`rejected: ${String((e.reason && e.reason.stack) || e.reason).slice(0, 400)}`));
  window.open = () => null;

  const $ = id => document.getElementById('bk-' + id), sleep = ms => new Promise(ok => setTimeout(ok, ms * __fast));    // ms on the wall
  const stage = () => BK.inspect().stage, all = (sel, from = document) => [...from.querySelectorAll(sel)];
  const shown = e => !!e && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true }) && !e.disabled && !e.closest('[inert]');
  const called = e => `"${(e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.textContent || e.value || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  const top = () => all('dialog[open]').pop();
  const letters = () => new Map(Object.values(BK_GLYPHS.SETS).flat().map(ch => [BK_SAY.cap(BK_SAY.theOne(ch)), ch]));
  const press = e => { if (e) e.click(); return e ? called(e) : ''; };

  let a = 0;
  const chance = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const one = list => list[Math.floor(chance() * list.length)];

  // ── What is done ─────────────────────────────────────────────────────────

  /** Box or row k written, in one of the ways a letter can be written. */
  function write(k, how) {
    const p = stage().pad, c = p.cells[k], box = p.front.getBoundingClientRect(), ch = c.ch || letters().get($('title').textContent);
    let runs;
    if (how !== 'scribble' && c.text) runs = __pens(c.text, k, how === 'right' ? {} : { [Math.floor(chance() * c.text.length)]: how });
    else if (how !== 'scribble' && ch) runs = __pen(ch, k, how);
    else runs = Array.from({ length: 1 + Math.floor(chance() * 4) }, () => { let x = c.x + chance() * c.w, y = c.y + chance() * c.h; return Array.from({ length: 2 + Math.floor(chance() * 30) }, () => { x = Math.max(c.x + 1, Math.min(c.x + c.w - 1, x + (chance() - .5) * 60)); y = Math.max(c.y + 1, Math.min(c.y + c.h - 1, y + (chance() - .5) * 60)); return [box.left + x, box.top + y]; }); });
    if (how !== 'right' && chance() < .2) runs = runs.slice(0, 1 + Math.floor(chance() * runs.length));
    for (const r of runs) { if (!stage() || stage().pad !== p) break; PEN(r, true, true); }
    return `writes ${JSON.stringify(c.text || ch || '?')} in ${k} (${how})`;
  }
  const HOWS = ['right', 'right', 'back', 'order', 'lift', 'scribble'];
  const WORDS = ['hund', 'katt, ko, gris', 'Vi ses i morgon!', 'å', '12 + 7', '  ', 'x'.repeat(70), '<b>fet</b>', 'ß∂ 🚲', 'en\ntvå\ntre', 'JAG'];
  const NAMES = ['Kim', 'kim ', 'Åsa-Li', '', '<i>Bo</i>', '🚲', 'Någon med ett namn som är alldeles för långt'];
  /** The file that somebody reads in. */
  HTMLInputElement.prototype.click = (was => function () {
    if (this.type !== 'file') return was.call(this);
    const mine = localStorage.getItem(BK_STORE.KEY) || '{}', text = one([mine.replace('{', '{"kind":"kvot-bokstaver",'), mine, 'x', '', mine.slice(0, 99), JSON.stringify({ kind: 'kvot-bokstaver', writers: [{ who: 'Någon annan', days: [20000, 20001] }] })]);
    const d = new DataTransfer(); d.items.add(new File([text], 'fil.json', { type: 'application/json' }));
    this.files = d.files; this.dispatchEvent(new Event('change', { bubbles: true }));
  })(HTMLInputElement.prototype.click);

  // What leads away from the page, or to another server, and what the browser has to ask its owner about.
  const NOT = 'a[href]:not([href^="#"]), input[type="file"], .kvot-fw, [data-family] *, #bk-hello-family, #bk-hello-file *';
  // What is pressed more seldom than the rest, or nobody would get far.
  const SELDOM = /^"(Ta bort|Gå ur|Hoppa över|Stäng)/;
  const controls = from => all('button, input, textarea, summary, a[href^="#"]', from).filter(e => shown(e) && !e.closest(NOT) && !(SELDOM.test(called(e)) && chance() < .7));

  function use(e) {
    if (!e) return '';
    if (e.matches('textarea, input[type="text"]')) {
      e.focus();
      e.value = one(e.matches('textarea') ? WORDS : NAMES);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      if (chance() < .8) e.dispatchEvent(new Event('change', { bubbles: true }));
      if (chance() < .5) e.blur();
      return `types ${JSON.stringify(e.value.slice(0, 20))} in ${called(e)}`;
    }
    return 'presses ' + press(e);
  }
  const key = (k, more) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  function escape() { const d = top(); if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return 'shuts ' + d.id; } key('Escape'); return 'Escape'; }

  /** One thing done; what it was. */
  function step() {
    const at = chance(), d = top();
    if (at < .03) return escape();
    if (d) return at < .12 ? escape() : use(one(controls(d)));
    const toast = all('button', $('toast')).filter(shown);
    if (toast.length && at < .15) return use(toast[0]);
    if (stage()) {
      const p = stage().pad;
      if (at < .06) { key('z', { ctrlKey: true }); return 'Ctrl-Z'; }
      if (at < .2 || !p) return use(one(controls($('stage'))));
      const own = p.cells.map((c, k) => k).filter(k => !p.cells[k].shut), next = own.find(k => !p.cells[k].strokes.length);
      if (!own.length) return '';
      return at < .75 && next !== undefined ? write(next, 'right') : write(one(own), one(HOWS));
    }
    return use(one(controls(document.body)));
  }

  /** What the page asks for, and nothing else. */
  function asked() {
    const d = top();
    if (d) return escape();
    const s = stage(), go = from => all('.bk-btn-go', from).find(shown);
    if (s) {
      const p = s.pad;
      if (!p || p.film) return press(all('#bk-acts button').find(b => shown(b) && b.textContent.trim() === 'Nu jag'));
      const pick = all('#bk-tools .bk-unseen');
      if (pick.length) return press(one(pick));
      if (!all('.bk-meter').some(shown)) {
        // The letter along its track is one box and no letter of its own: there one writes on, whatever stands there.
        if (p.cells.length === 1 && !p.cells[0].text && !p.cells[0].ch && letters().has($('title').textContent)) return write(0, 'right');
        // A row that could not be read is rubbed out, as the page says.
        if ($('say').dataset.kind === 'other' && p.cells.some(c => c.text && !c.shut && c.strokes.length)) return press(all('#bk-acts button').find(b => b.textContent.trim() === 'Sudda'));
        const k = p.cells.findIndex(c => !c.shut && !c.strokes.length);
        if (k >= 0) return write(k, 'right');
      }
      return press(go($('acts')));
    }
    if (!$('done').hidden) return $('done').textContent.includes('Klart för i dag!') ? 'done' : press(all('button', $('done')).find(b => shown(b) && /^Till (startsidan|dagens pass)$/.test(b.textContent.trim())));
    if (!$('hello').hidden) {
      const who = all('#bk-hello-who button').find(shown);
      if (who) return press(who);
      const f = $('who-field');
      if (!f.value.trim()) { f.value = 'Kim'; f.dispatchEvent(new Event('input', { bubbles: true })); return 'types a name'; }
      if (!all('#bk-hands [aria-checked="true"]').length) return press(all('#bk-hands button')[0]);
      return press($('hello-go'));
    }
    if ($('today').hidden) return press($('tab-today'));
    if ($('today').textContent.includes('Klart för i dag')) return 'done';
    return press(go($('today')));
  }

  // ── What has to hold ─────────────────────────────────────────────────────

  const plain = v => (Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, plain(v[k])])) : v === 0 ? 0 : v);
  function look() {
    const bad = window.__wrong.splice(0).slice(0, 2);
    if (!$('toast').hidden && /gick snett|oväntat/.test($('toast').textContent)) { bad.push('it says: ' + $('toast').textContent); BK_DOM.hush(); }
    if (!$('oops').hidden) bad.push('the page says that it is not whole');
    const parts = ['hello', 'home', 'done'].filter(id => !$(id).hidden);
    if (parts.length !== 1) bad.push(`it shows ${parts.join(' and ') || 'nothing'}`);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const { data, parentElement: e } = walk.currentNode; if (/\bNaN\b|\[object |\bnull\b|\bundefined\b/.test(data) && !e.closest('script, style') && e.checkVisibility()) bad.push(`it says: ${data.trim().slice(0, 70)}`); }
    for (const e of [document.getElementById('bk-content'), ...all('dialog[open] .bk-dialog-body')]) if (e.scrollWidth > e.clientWidth + 1) bad.push(`${e.id || e.closest('dialog').id} is wider than its place by ${e.scrollWidth - e.clientWidth}`);
    for (const e of all('button, input, textarea').filter(shown)) if (!(e.getAttribute('aria-label') || e.textContent.trim() || e.title || (e.labels && e.labels.length))) bad.push(`a ${e.tagName} without a name: ${e.outerHTML.slice(0, 80)}`);
    if (stage()) for (const e of all('#bk-acts button, #bk-stage .bk-bar button, #bk-tools button:not(.bk-unseen)').filter(shown)) { const r = e.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`${called(e)} lies outside the window`); }
    const kept = localStorage.getItem(BK_STORE.KEY);
    if (kept && kept !== sessionStorage.getItem('broken')) try {
      const raw = JSON.parse(kept), was = JSON.stringify(plain(raw)), is = JSON.stringify(plain(BK_STORE.sound(raw)));
      if (was !== is) { let i = 0; while (was[i] === is[i]) i++; bad.push(`what is kept is not sound: ${was.slice(Math.max(0, i - 40), i + 60)} / ${is.slice(Math.max(0, i - 40), i + 60)}`); }
    } catch (e) { bad.push('what is kept cannot be read: ' + e.message); }
    return bad;
  }

  const last = [];
  const told = (bad, n) => `step ${n}: ${bad.join('; ')}\n         after ${last.join(' > ')}`;
  /** At random for so many ms. Gives how many steps there were, and what went wrong. */
  window.__visit = async (seed, ms) => {
    a = seed >>> 0;
    const wrong = [];
    let n = 0;
    for (const end = Date.now() + ms; Date.now() < end && wrong.length < 3;) {
      const what = step();
      if (what) { n++; last.push(what); if (last.length > 9) last.shift(); }
      await sleep(chance() < .7 ? 5 : chance() < .8 ? 60 : 300);
      const bad = look();
      if (bad.length) wrong.push(told(bad, n));
    }
    return [n, wrong];
  };
  /** Out of whatever is open, and then what the page asks for, until the day's pass is over. */
  window.__goOn = async ms => {
    const wrong = [];
    for (let k = 0; k < 9 && (top() || stage()); k++) { last.push(escape()); await sleep(25); }
    if (top() || stage()) return [false, ['there is no way out of what is open']];
    for (const end = Date.now() + ms; Date.now() < end && !wrong.length;) {
      const what = asked();
      if (what === 'done') return [true, []];
      if (what) { last.push(what); if (last.length > 9) last.shift(); }
      await sleep(25);
      const bad = look();
      if (bad.length) wrong.push(told(bad, 0));
    }
    const s = stage(), paper = s && s.pad ? s.pad.cells.map(c => `${c.text || c.ch || '-'}${c.shut ? ' shut' : ''}: ${c.strokes.map(r => r.pts.length).join('+') || 0}`).join(', ') : 'no paper';
    return [false, wrong.length ? wrong : [`never done with the day, in a window of ${innerWidth} by ${innerHeight}; it says ${JSON.stringify([s ? $('say').textContent : 'no stage', all('h2').filter(shown).map(e => e.textContent).slice(0, 3)])}; on the paper ${paper}\n         after ${last.join(' > ')}`]];
  };
})();
"""

WRITTEN = "(t => { try { return JSON.parse(t).writers.map(w => [w.id, w.days.length, Object.keys(w.letters).length, w.words]); } catch (e) { return []; } })(localStorage.getItem(BK_STORE.KEY))"


def store(kind, seed):
    return subprocess.run(['node', os.path.join(HERE, 'test-hostile.js'), kind, str(seed)], capture_output=True, check=True, text=True).stdout


async def world(p, rnd):
    """Something that happens round the visitor."""
    what = rnd.choice(['turned', 'turned', 'again', 'again', 'left', 'theme', 'another', 'gone', 'full', 'night', 'hidden'])
    if what == 'turned':
        w, h = rnd.choice([PAD, UPRIGHT, PHONE, SIDE, SMALL, SMALLSIDE, (600, 800)])
        await p.size(w, h)
        return f'{w} by {h}'
    if what in ('again', 'left'):
        was = await p.js(WRITTEN)
        if what == 'left':
            await p.call('Page.navigate', {'url': 'about:blank'})
            await p.when("location.href === 'about:blank' && document.readyState === 'complete'")
            await p.call('Page.navigate', {'url': driver.URL})
            await p.ready()
        else:
            await p.reload()
        now = await p.js(WRITTEN)
        # (what was put down is there: the page is not left in the middle of anything that only it knows)
        if was and any(not any(m[0] == n[0] and n[1] >= m[1] and n[2] >= m[2] and n[3] >= m[3] for n in now) for m in was):
            raise AssertionError(f'loaded again something is gone: {was} became {now}')
        return 'loads the page again' if what == 'again' else 'leaves and comes back'
    if what == 'theme':
        await p.ev("document.documentElement.setAttribute('data-theme', document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark')")
    elif what in ('another', 'gone'):
        # The same page in another window has written something down, or taken somebody away.
        await p.ev("""(gone => { const S = BK_STORE, all = S.load(localStorage); if (!all.writers.length) return; const w = all.writers[0];
          if (gone) all.writers.splice(0, 1); else { S.mark(w, 'e', 6, 6, S.dayOf()); w.words += 3; }
          S.save(localStorage, S.sound(all)); dispatchEvent(new StorageEvent('storage', { key: S.KEY })); })(%s)""" % json.dumps(what == 'gone'))
    elif what == 'full':
        # It keeps nothing for a while.
        await p.ev("""(() => { if (window.__put) { Storage.prototype.setItem = __put; window.__put = null; return; } window.__put = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; })()""")
    elif what == 'night':
        await p.ev("(now => { const real = Date, jump = 86400000; Date = class extends real { constructor(...a) { if (a.length) super(...a); else super(real.now() + jump); } static now() { return real.now() + jump; } }; document.dispatchEvent(new Event('visibilitychange')); })()")
    elif what == 'hidden':
        await p.ev("(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); })()")
    return what


async def visitor(browser, seed):
    rnd, c, t0 = random.Random(seed), Checks(f'visitor {seed}', browser), time.time()
    steps, wrong, done = 0, [], False
    try:
        p = await c.page(*rnd.choice([PAD, PAD, UPRIGHT, PHONE, SIDE]), fast=12)
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': VISITOR.replace('(() => {', "document.addEventListener('DOMContentLoaded', () => {", 1)[:-len('})();\n')] + '});\n'})
        await p.load()
        if seed % 3:
            text = store('--whole' if seed % 3 == 1 else '--one', seed)
            # (what is broken lies there as it is until the page has something to put down)
            await p.ev(f"(t => {{ localStorage.setItem(BK_STORE.KEY, t); sessionStorage.setItem('broken', t); }})({json.dumps(text)})")
            await p.reload()
        end = time.time() + SECONDS
        while time.time() < end and not wrong:
            n, wrong = await p.ev(f'__visit({rnd.getrandbits(32)}, {rnd.randint(1200, 3500)})')
            steps += n
            if not wrong:
                what = await world(p, rnd)
                wrong = [f'after {what}: {b}' for b in (await p.js('(e => e.splice(0))(window.__wrong)') or [])]
        if not wrong:
            # Room for everything again, and the day's pass to its end.
            await p.ev("(() => { if (window.__put) { Storage.prototype.setItem = __put; window.__put = null; } })()")
            done, wrong = await p.ev(f'__goOn({GO_ON * 1000})')
    except Exception as e:  # noqa: BLE001: whatever stops a visitor is what was found
        wrong = wrong + [f'stopped: {type(e).__name__}: {e}']
    if wrong and c.pages and driver.SHOTS:
        await c.pages[-1].shot(f'visitor-{seed}.png')
    if seed % 3 == 2 and c.pages:
        await c.pages[0].faults('reading what is kept')      # a store torn in two: that is to be told of
    c.ok('nothing goes wrong on the way', wrong, [])
    c.ok('there were enough steps to say so', steps > 25)
    c.ok('the day comes to its end', done or bool(wrong))
    if done:
        # (on the way it may be otherwise: somebody who is taken away in another window while they write is put back with the next letter)
        c.ok('whoever writes is among those who write', await p.ev('BK.inspect().all.writers.includes(BK.inspect().me)'))
        c.ok('and has today among the days with the pen', await p.ev('BK_STORE.load(localStorage).writers.find(w => w.id === BK.inspect().me.id).days.includes(BK_STORE.dayOf())'))
    await c.end()
    print(f"{'ok  ' if not c.bad else 'FAIL'}  visitor {seed}: {steps} steps, {time.time() - t0:.0f} s", flush=True)
    for b in c.bad:
        print('      ' + b, flush=True)
    return len(c.bad)


async def main():
    seeds = [int(a) for a in sys.argv[1:] if a.lstrip('-').isdigit()] or [1, 2, 3]
    browser = await driver.Browser().open()
    line = asyncio.Semaphore(int(os.environ.get('BK_TOGETHER', '3')))

    async def one(seed):
        async with line:
            return await visitor(browser, seed)
    bad = sum(await asyncio.gather(*[one(s) for s in seeds]))
    await browser.close()
    print('the page stands it' if not bad else f'{bad} not as they should be')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
