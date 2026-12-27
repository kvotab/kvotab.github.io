#!/usr/bin/env python3
"""An evening with Tangent at random, in headless Chrome.

test-ui.py and test-ui-more.py go the ways that someone has thought of. Here a
visitor presses, types, slides and leaves by the numbers of a seed, some thirty
times a second: keys, mouse buttons and fingers in the arena, whatever button or
field there is to press, the browser's Back, the window left for another, the
page loaded again, the screen turned or made another size, the theme changed.
The rounds are hurried and now and then won, for the evening to get somewhere,
and with an odd seed something goes wrong in the game itself from time to time.

Looked at after every step: errors, and the page saying that something went
wrong when nothing was made to; "undefined", "NaN" and blanks that were not
filled in; that the card on the screen is the one of what is going on, and no
other; that the ships in the arena are those who play; that no two have one
colour, one button or one place at the edge; that nobody has more points than
the match is played to; that no hidden thing has the keyboard; that nothing
scrolls sideways; that the browser's Back has something to go back to for as
long as a match goes on, and nothing in the waiting room. Back twice in a row
leaves the page: the visitor comes in again by Forward. At the end the page has
to come back to the waiting room by Esc alone, to be the same after a load, and
to be played to the end of a match.

    python3 tangent/tests/test-random.py                # seeds 1 to 6, about a minute
    python3 tangent/tests/test-random.py 7 8            # these seeds

It uses the same server and Chrome as test-ui.py; TG_SECONDS is how long the
evening goes on before its end (30), TG_JOBS how many at a time (six). With a
finding come the last things that were done: a seed alone repeats them only as
far as the computer's timing does.
"""
import asyncio
import importlib.util
import json
import os
import random
import re
import sys
import time

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('tgtest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check

SECONDS = float(os.environ.get('TG_SECONDS', '30'))
JOBS = int(os.environ.get('TG_JOBS', '6'))

# width, height, touched, how far it is turned
SCREENS = {
    'a computer': [(1280, 800, False, None), (900, 640, False, None), (1720, 700, False, None)],
    'an iPad': [(1024, 768, True, 90), (768, 1024, True, 0), (1024, 768, True, 270)],
    'a phone': [(390, 664, True, 0), (844, 340, True, 90)],
}

VISITOR = r"""
(() => {
  const KEY = 'tg-visitor';
  const st = { seed: %(seed)d, touch: %(touch)s, faults: %(faults)s, loads: 0, steps: 0, log: [], bad: [], kinds: {}, modes: {}, mode: 'any' };
  try { Object.assign(st, JSON.parse(sessionStorage.getItem(KEY) || '{}')); } catch (e) { /* a new tab */ }
  st.loads++;
  st.log.push('(the page opens)');
  window.__v = st;
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* none */ } };
  let s = (st.seed * 7919 + st.loads * 104729) >>> 0;
  const rnd = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const $ = (id) => document.getElementById(id);
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  window.addEventListener('error', (e) => bad('an error: ' + (e.message || e)));
  window.addEventListener('unhandledrejection', (e) => bad('a promise: ' + String((e.reason && e.reason.stack) || e.reason).slice(0, 200)));

  const bad = (what) => {
    if (/planted/.test(what) || st.bad.length > 5 || st.bad.some((b) => b.startsWith(what.slice(0, 60)))) return;
    st.bad.push(what + '  | after: ' + st.log.slice(-9).join('; '));
    keep();
  };

  // hands
  const at = (x, y) => document.elementFromPoint(x, y) || document.documentElement;
  const fire = (el, Type, type, o) => el.dispatchEvent(new Type(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window }, o)));
  const KEYS = [['KeyA', 'a'], ['KeyL', 'l'], ['KeyP', 'p'], ['Space', ' '], ['ArrowLeft', 'ArrowLeft'], ['ArrowRight', 'ArrowRight'], ['Digit1', '1'], ['ShiftRight', 'Shift']];
  const down = new Set();
  const keyDown = ([code, key]) => {
    const el = document.activeElement || document.body, on = el.closest('button, a');
    down.add(code + '|' + key);
    const go = fire(el, KeyboardEvent, 'keydown', { code, key });
    if (go && on && key === 'Enter') { fire(el, MouseEvent, 'click', { detail: 0 }); return true; }
    if (go && key === 'Escape') { const d = [...document.querySelectorAll('dialog[open]')].pop(); if (d) d.close(); }
    return go;
  };
  const keyUp = ([code, key]) => {
    const el = document.activeElement || document.body, on = el.closest('button');
    down.delete(code + '|' + key);
    if (fire(el, KeyboardEvent, 'keyup', { code, key }) && on && key === ' ' && el.isConnected) fire(el, MouseEvent, 'click', { detail: 0 });
  };
  const fingers = new Map();
  let nextFinger = 5;
  const touchDown = (x, y) => { const id = nextFinger++, el = at(x, y); fingers.set(id, { el, x, y }); fire(el, PointerEvent, 'pointerdown', { pointerId: id, pointerType: 'touch', isPrimary: fingers.size === 1, clientX: x, clientY: y, button: 0, buttons: 1 }); return id; };
  const touchMove = (id, x, y) => { const f = fingers.get(id); fire(f.el.isConnected ? f.el : document.body, PointerEvent, 'pointermove', { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, buttons: 1 }); f.x = x; f.y = y; };
  const touchUp = (id, cancel) => { const f = fingers.get(id); fingers.delete(id); fire(f.el.isConnected ? f.el : document.body, PointerEvent, cancel ? 'pointercancel' : 'pointerup', { pointerId: id, pointerType: 'touch', clientX: f.x, clientY: f.y, buttons: 0 }); };

  const shown = (e) => !!e && !e.closest('[hidden]') && !e.disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const press = (e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    if (!hit || !(e.contains(hit) || hit.contains(e))) return false;
    const type = st.touch ? 'touch' : 'mouse', o = { pointerId: 2, pointerType: type, isPrimary: true, clientX: x, clientY: y, button: 0 };
    fire(hit, PointerEvent, 'pointerdown', o);
    if (!st.touch) { fire(hit, MouseEvent, 'mousedown', o); if (e.focus) e.focus(); }
    fire(hit, PointerEvent, 'pointerup', o);
    if (!st.touch) fire(hit, MouseEvent, 'mouseup', o);
    if (e.isConnected) fire(e, MouseEvent, 'click', Object.assign({ detail: 1 }, o));
    return true;
  };
  const nameOf = (e) => (e.id || e.getAttribute('aria-label') || e.textContent || e.value || e.tagName).trim().slice(0, 26);
  const NAMES = ['Ada', 'Bo', 'bo', 'Kim', '  ', 'Å', 'Anna-Karin Lång', '<i>Eva</i>', '👩‍👩‍👧 fam', '\u202eabc', 'undefinedd'];
  // left alone: what leads to another page, and what loads this one again (that has a chance of its own)
  const NOT = '[href], #tg-newer-go, #tg-oops-go, #tg-app-go, #tg-fsbtn, #tg-pause-fs, #tg-set-fs, .kvot-fullbtn, .theme-toggle';
  const SELDOM = { 'tg-forgetall': 0.3, 'tg-endmatch': 0.3, 'tg-startover': 0.4, 'tg-learn-stop': 0.3, 'tg-toplayers': 0.5, 'tg-learnbtn': 0.5 };

  const control = () => {
    const box = [...document.querySelectorAll('dialog[open]')].pop() || document;
    const all = [...box.querySelectorAll('.tg button, .tg input, .tg-dialog button, .tg-dialog input, #tg-oops-no')].filter((e) => shown(e) && !e.closest(NOT) && !(e.id in SELDOM && rnd() > SELDOM[e.id]));
    for (let k = 0; k < 5 && all.length; k++) {
      const e = all.splice(Math.floor(rnd() * all.length), 1)[0];
      if (box !== document && rnd() < 0.12) { const x = box.querySelector('[data-close]'); if (x && press(x)) return 'puts away ' + box.id; }
      e.scrollIntoView({ block: 'nearest' });
      if (e.type === 'text') { e.focus(); e.value = pick(NAMES); fire(e, InputEvent, 'input', { data: 'x' }); return 'writes "' + e.value + '"'; }
      if (e.type === 'range') { e.value = Math.floor(rnd() * 101); fire(e, Event, 'input', {}); return 'draws ' + e.id + ' to ' + e.value; }
      if (press(e)) return 'presses ' + nameOf(e);
    }
    return '';
  };

  const deeds = [
    [26, () => { const k = pick(KEYS); keyDown(k); if (rnd() < 0.7) keyUp(k); return 'key ' + k[0] + (down.has(k[0] + '|' + k[1]) ? ' held' : ''); }],
    [8, () => { const [k] = down; if (!k) return ''; keyUp(k.split('|')); return 'lets ' + k + ' go'; }],
    [4, () => { keyDown(['Enter', 'Enter']); keyUp(['Enter', 'Enter']); return 'Enter'; }],
    [2.5, () => { keyDown(['Escape', 'Escape']); keyUp(['Escape', 'Escape']); return 'Esc'; }],
    [st.touch ? 0 : 6, () => { const x = rnd() * innerWidth, y = rnd() * innerHeight, b = Math.floor(rnd() * 5), el = at(x, y); fire(el, MouseEvent, 'mousedown', { clientX: x, clientY: y, button: b }); fire(el, MouseEvent, 'mouseup', { clientX: x, clientY: y, button: b }); return 'mouse button ' + b; }],
    [st.touch ? 22 : 0, () => { const edge = rnd(), u = rnd(), x = edge < 0.3 ? 12 : edge < 0.6 ? innerWidth - 12 : u * innerWidth, y = edge < 0.6 ? u * innerHeight : edge < 0.8 ? 14 : innerHeight - 14; const id = touchDown(x, y); if (rnd() < 0.7) touchUp(id); return 'finger at ' + Math.round(x) + ',' + Math.round(y); }],
    [st.touch ? 10 : 0, () => { const [id] = fingers.keys(); if (!id) return ''; if (rnd() < 0.5) { touchMove(id, rnd() * innerWidth, rnd() * innerHeight); return 'slides a finger'; } touchUp(id, rnd() < 0.1); return 'lifts a finger'; }],
    [30, control],
    [3, () => { const k = pick([1, 1, 4, 12]); TG.test.warp(k); return 'time x' + k; }],
    [8, () => { const i = TG.inspect(); if (i.mode !== 'play' || i.paused || i.sim.phase !== 'play') return ''; const units = i.sim.teamsOn ? 2 : i.sim.ships.length, u = Math.floor(rnd() * units); TG.test.win(u); return 'a round to ' + u; }],
    [1, () => { window.dispatchEvent(new Event('blur')); down.clear(); return 'leaves the window'; }],
    [1, () => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } delete document.visibilityState; return 'another tab, and back'; }],
    [1, () => { TG.test.alone(80); return 'is gone for a while'; }],
    [1, () => { const r = document.documentElement; r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); return 'the other theme'; }],
    [1.2, () => { if (!TG.inspect().back.has) return ''; history.back(); return 'Back'; }],
    [0.5, () => { if (rnd() < 0.2) localStorage.setItem(pick(['tangent.v1', 'tangent.match']), pick(['{', 'null', '[]', '{"v":1}', '"x"', '{"names":3,"last":{}}'])); st.log.push('loads the page again'); keep(); location.reload(); return 'loads the page again'; }],
    [st.faults ? 1 : 0, () => { TG.test.fail(rnd() < 0.7 ? 'step' : 'draw', 1 + Math.floor(rnd() * 3), 'planted'); return 'something goes wrong'; }],
  ];
  const total = deeds.reduce((a, [w]) => a + w, 0);
  const tap = (id) => (shown($(id)) && press($(id)) ? 'presses ' + id : '');
  // what brings the evening on, more often than chance would
  const onward = () => {
    const i = TG.inspect();
    if (document.querySelector('dialog[open]')) return '';
    if (i.mode === 'play') return i.paused ? tap('tg-resume') : '';
    if (i.mode === 'learn') { if (i.learn.done) return tap(pick(['tg-learnt-play', 'tg-learnt-back'])); TG.test.warp(12); return rnd() < 0.3 ? tap('tg-learn-skip') : ''; }
    if (i.mode === 'over') return tap(pick(['tg-again', 'tg-another', 'tg-toplayers']));
    if (!i.players.length) return tap(pick(['tg-goon', 'tg-same', 'tg-solo', 'tg-learnbtn']));
    return i.players.length > 1 ? tap('tg-start') : tap('tg-addbot');
  };
  const one = () => { if (rnd() < 0.18) return onward(); let r = rnd() * total; for (const [w, f] of deeds) { r -= w; if (r <= 0) return f(); } return ''; };

  // What has to hold whatever anyone does.
  const CARD = { lobby: ['tg-lobby'], learn: ['tg-learn'], over: ['tg-over'], play: [] };
  const text = () => {
    const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (e && !e.closest('script, style, noscript, [hidden]') && e.getClientRects().length) out.push(walk.currentNode.data); }
    return out.join(' ');
  };
  const look = async () => {
    const i = TG.inspect();
    st.modes[i.mode + (i.paused ? ' paused' : '') + (i.demo ? ' demo' : '')] = (st.modes[i.mode + (i.paused ? ' paused' : '') + (i.demo ? ' demo' : '')] || 0) + 1;
    if (!$('tg-oops').hidden && !st.faults) bad('the page says: ' + $('tg-oops-text').textContent);
    const want = i.mode === 'play' ? (i.paused ? ['tg-pause'] : []) : i.mode === 'learn' && i.learn.done ? ['tg-learnt'] : CARD[i.mode];
    const cards = ['tg-lobby', 'tg-learn', 'tg-learnt', 'tg-pause', 'tg-over'].filter((id) => shown($(id)));
    if (cards.join() !== want.join()) bad('on the screen: ' + (cards.join() || 'no card') + ', where it is ' + i.mode + (i.paused ? ', paused' : ''));
    if (st.steps %% 5 === 0) {
      const odd = /\bundefined\b|\bNaN\b|\bnull\b|\[object|\{\w{1,12}\}/.exec(text());
      if (odd) bad('on the page: ' + JSON.stringify(text().slice(Math.max(0, odd.index - 30), odd.index + 40)));
    }
    const p = i.players, twice = (list) => list.filter((q, k) => q != null && list.indexOf(q) !== k);
    if (p.length > 8) bad('more than eight players');
    if (twice(p.map((q) => q.colour)).length) bad('two of one colour');
    if (twice(p.flatMap((q) => [q.control, q.control2])).length) bad('one button for two: ' + twice(p.flatMap((q) => [q.control, q.control2])).join());
    if (i.sim && !i.demo && i.mode !== 'learn' && i.sim.ships.length !== p.length) bad(i.sim.ships.length + ' ships for ' + p.length + ' players');
    if (i.mode === 'play' && i.sim.practice) bad('a match that is a practice');
    const seats = p.filter((q) => q.seatAt), room = 2 * i.frame.half - 2;
    seats.forEach((a, k) => seats.slice(k + 1).forEach((b) => { if (Math.hypot(a.seatAt.x - b.seatAt.x, a.seatAt.y - b.seatAt.y) < room - 1) bad('two seats over each other (' + Math.round(Math.hypot(a.seatAt.x - b.seatAt.x, a.seatAt.y - b.seatAt.y)) + ' apart, ' + Math.round(room) + ' needed)'); }));
    if (i.sim && i.mode !== 'lobby' && i.mode !== 'learn' && (p.some((q) => q.score > i.sim.target) || i.sim.teams.some((v) => v > i.sim.target))) bad('more points than the match is to');
    if (i.sim && (!Number.isFinite(i.view.k) || i.sim.ships.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y)))) bad('a ship nowhere');
    if (i.sim && i.sim.ships.some((q) => q.alive && (q.x < -4 || q.y < -4 || q.x > i.sim.w + 4 || q.y > i.sim.h + 4))) bad('a ship outside the arena');
    // (a window that has just been closed lets go of it a moment later)
    const lost = () => { const f = document.activeElement; return f && f !== document.body && !f.getClientRects().length ? f : null; };
    if (lost()) { await frame(); await frame(); if (lost()) bad('the keyboard is on what cannot be seen: ' + nameOf(lost())); }
    if (document.documentElement.scrollWidth > innerWidth + 1) bad('the page scrolls sideways');
    if (st.steps %% 7 === 0) for (const el of document.querySelectorAll('.tg-card, .tg-dialog[open], .tg-learn')) if (shown(el) && el.scrollWidth > el.clientWidth + 1) bad(el.id + ' is wider than it is');
    // (Back takes the entry the page has made in the browser's history and pauses the match; going on makes another)
    if (!i.back.going && i.mode === 'lobby' && i.back.has) bad('the browser\'s Back would do nothing');
    if (!i.back.going && i.mode !== 'lobby' && !i.back.has && !(i.mode === 'play' && i.paused)) bad('the browser\'s Back would throw away what goes on');
  };

  (async () => {
    while (document.readyState !== 'complete' || typeof TG !== 'object' || !TG.inspect().sim) await frame();
    st.log.push('(' + TG.inspect().mode + ')');
    for (;;) {
      await frame();
      if (st.mode === 'still') continue;
      try {
        const did = one();
        if (did) { st.log.push(did); if (st.log.length > 40) st.log.shift(); st.kinds[did.split(' ')[0]] = (st.kinds[did.split(' ')[0]] || 0) + 1; }
        st.steps++;
        if (!$('tg-oops').hidden && st.faults && rnd() < 0.3) $('tg-oops-no').click();
        if (rnd() < 0.5) await frame();
        if (TG.inspect().sim || !st.faults) await look();
        if (st.steps %% 20 === 0) keep();
        // (with errors without end the page has given the game up, and asks to be loaded)
        if (!TG.inspect().sim) { if (!st.faults) bad('there is no game'); st.log.push('loads the page again'); keep(); location.reload(); return; }
      } catch (e) { bad('the visitor: ' + (e.stack || e)); }
    }
  })();
})();
"""


async def evening(seed):
    r = random.Random(seed * 101)
    device = ['a computer', 'an iPad', 'a computer', 'a phone', 'an iPad', 'a computer'][(seed - 1) % 6]
    sizes = SCREENS[device]
    w, h, touch, angle = sizes[0]
    p = await T.open_page('dark' if seed % 3 == 0 else 'light', languages='sv-SE,sv' if seed % 2 else 'en-GB,en')

    async def asked(expr):
        """What the page says; None from one on its way to another, which may never answer."""
        try:
            return await asyncio.wait_for(p.js(expr), 10 * T.SLOW)
        except (RuntimeError, asyncio.TimeoutError):
            return None

    async def in_again():
        """Back twice in a row leaves the page. Forward, as anyone would, and it is there again."""
        await asked("(location.protocol === 'about:' && !(Date.now() - window.__forward < 5000) && (window.__forward = Date.now(), setTimeout(() => history.forward(), 0)), 1)")
        return await asked("typeof __v === 'object' && document.readyState === 'complete' && typeof TG === 'object' && !!TG.inspect().sim")
    try:
        await p.device(w, h, touch=touch, angle=angle)
        await p.before(VISITOR % {'seed': seed, 'touch': json.dumps(touch), 'faults': json.dumps(seed % 2 == 1)})
        await p.call('Page.navigate', {'url': T.URL})
        end = time.monotonic() + SECONDS
        while time.monotonic() < end:
            await asyncio.sleep(0.4 + 2.2 * r.random())
            if r.random() < 0.5:
                w, h, touch, angle = r.choice(sizes)
                try:
                    await asyncio.wait_for(p.device(w, h, touch=touch, angle=angle), 10 * T.SLOW)
                except (RuntimeError, asyncio.TimeoutError):        # (no answer from a page on its way to another)
                    pass
            await in_again()
        # everybody goes home (the page may be on its way to another load of itself)
        v = None
        for _ in range(80):
            if await in_again():
                await asked("(__v.mode = 'still', TG.test.warp(1), TG.test.fail('step', 0), TG.test.fail('draw', 0), document.querySelectorAll('dialog[open]').forEach(d => d.close()), document.getElementById('tg-oops-no').click(), 1)")
                await asyncio.sleep(0.3)        # (what it had just begun)
                v = await asked("__v.mode === 'still' && !!TG.inspect().sim ? __v : null")
            if v:
                break
            await asyncio.sleep(0.2)
        await p.device(w, h, touch=touch, angle=angle)
        await p.ready()
        for _ in range(8):
            if (await p.state())['mode'] == 'lobby':
                break
            before = await p.state()
            if before['mode'] == 'play' and before['paused']:
                await T.end_match(p, touch=touch)
            else:
                await p.escape()
        s = await p.state()
        who = f'seed {seed} ({device}, {v["steps"]} steps, {v["loads"]} loads)'
        check(f'{who}: nothing odd', v['bad'], [])
        check(f'{who}: no errors', [e for e in p.errors if 'planted' not in e], [])
        check(f'{who}: back in the waiting room', s['mode'], 'lobby')
        same = "(s => [s.game, s.balls, s.teams, s.extras, s.speed, s.controls, s.mixed, s.names, s.last, s.best, s.calm, s.volume, s.lang, s.learnt, s.kept])(TG.inspect())"
        await p.until('!TG.inspect().back.going', 5)
        a = await p.js(same)
        await p.js("(sessionStorage.setItem('tg-visitor', JSON.stringify(Object.assign(__v, { mode: 'still' }))), 1)")
        await p.reload()
        check(f'{who}: the same after a load', await p.js(same), a)
        # and a match to its end, whatever is chosen
        await p.js("(TG.inspect().players.length || document.getElementById('tg-solo').click(), 1)")
        won = await p.js("new Promise(r => { const t0 = Date.now(), f = () => { const s = TG.inspect(); if (s.mode === 'over') { TG.test.warp(1); r(true); return; }"
                         " if (Date.now() - t0 > 40000) { r([s.mode, s.paused, s.why, s.game, s.players.length, s.sim.phase, s.sim.round, document.getElementById('tg-note').textContent]); return; }"
                         " TG.test.warp(12); if (s.sim.phase === 'play' && (s.sim.game !== 'ball' || s.sim.balls.some(b => b.live))) TG.test.win(0); requestAnimationFrame(f); }; f(); })")
        check(f'{who}: a match to its end', won, True)
        print(f'   seed {seed}: {v["steps"]} steps, {v["loads"]} loads; seen: {", ".join(f"{k} {n}" for k, n in sorted(v["modes"].items()))}', flush=True)
    finally:
        await T.close_page(p)


async def main():
    seeds = [int(q) for q in sys.argv[1:] if re.fullmatch(r'\d+', q)] or list(range(1, 7))
    T.PARTS = []
    for seed in seeds:
        async def part(seed=seed):
            await evening(seed)
        part.__name__ = f'seed {seed}'
        T.PARTS.append(part)
    T.JOBS = JOBS
    sys.argv = sys.argv[:1]
    await T.main()


if __name__ == '__main__':
    asyncio.run(main())
