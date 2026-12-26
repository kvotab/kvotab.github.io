#!/usr/bin/env python3
"""An evening with Ute och cyklar at random, in headless Chrome.

test-ui.py goes the ways that someone has thought of. Here everyone presses,
draws, types and leaves by the numbers of a seed: a big screen and four phones
(with an odd seed five phones, one of which runs the game), in a room at the
tests' own relay. Three presses in four are what the screen asks for, the
fourth is anything that can be pressed. Meanwhile the phones' pages are loaded
again or closed and opened, a connection goes, the relay does, and so does the
page that runs the game. A phone that runs it may end it altogether, and starts
another.

Looked at after every press: errors, the page saying that something went
wrong, texts that do not exist, "undefined" and blanks that were not filled
in, and that what the game keeps of who is in contact, whose place is held
and what its clock waits for hangs together. Now and then everybody stops for
a moment, and what each phone shows is held against the game. And at the end
nothing more happens to anyone: then all of them have to come back by what
their screens offer, and the game has to come to its end by what the screens
ask for. If it does not, someone has got stuck.

    python3 cyklar/tests/test-random.py 1 2 3     # these seeds, about a minute each

It uses the same server and Chrome as test-ui.py (README.md), and CY_HTTP_PORT,
CY_CDP_PORT and CY_RELAY_PORT as that does; CY_SECONDS is how long the evening
goes on before the end (30). With a finding come the last things that the page
did: a seed alone repeats them only as far as the computer's timing does."""

import asyncio
import importlib.util
import json
import os
import random
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('cytest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check

SECONDS = float(os.environ.get('CY_SECONDS', '30'))
NAMES = ['Ada', 'Bo', 'Cecilia', 'Dan', 'Eve']

# Whoever sits at a page. mode: any (what the screen asks for, or anything at all), play (only what it asks for), still.
VISITOR = r"""
(() => {
  const KEY = 'cy-visitor';
  const st = { seed: %(seed)d, name: %(name)s, host: %(host)s, code: '', mode: 'any', loads: 0, steps: 0, log: [], bad: [], kinds: {}, screens: {} };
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
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id);

  // nothing leaves the page: no file is saved, no other tab opened, nothing handed to the system's own sheet
  HTMLAnchorElement.prototype.click = function () { st.log.push('(a file: ' + this.download + ')'); };
  window.open = () => null;
  try { navigator.canShare = () => false; navigator.share = async () => {}; } catch (e) { /* it has none */ }

  const WORDS = ['en båt', 'cat', 'Å', 'a very long guess that goes on and on', '  ', '<b>x</b>', '🚲 cykel', 'null point', 'x / y', '7'];
  const PEOPLE = ['Ada', 'Bo', 'Bo', 'Kim', 'Kima', 'Å', 'Anna-Karin Lång', '<i>Eva</i>', '🚲', ' Dan '];
  // what is left alone: what leads to another page than the game's, and the theme and the full window, which are the site's
  const NOT = 'a[href], input[type="file"], #cy-trybtn, #cy-herebtn, #cy-ph-try, #cy-ph-pocket, #cy-ph-astv, #cy-ph-goon, .kvot-fw, [data-theme-toggle], .kvot-theme';
  // what is pressed more seldom than the rest, or no evening would get far
  const SELDOM = { 'cy-ask-yes': 0.35, 'cy-end': 0.2, 'cy-host-end': 0.2, 'cy-newplayers': 0.3, 'cy-ph-newplayers': 0.3, 'cy-skip': 0.3, 'cy-host-skip': 0.3, 'cy-ph-tostart': 0.2, 'cy-host-leave': 0.4, 'cy-waybtn': 0.15, 'cy-back-new': 0.2,
    'cy-ph-giveup': 0.2, 'cy-ph-back': 0.2, 'cy-ph-close': 0.3 };

  const shown = (e) => !!e && !e.hidden && !e.disabled && e.getClientRects().length > 0;
  const hit = (e) => {
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    const at = document.elementFromPoint(x, y);
    return !!at && (e.contains(at) || (!!at.closest('label') && at.closest('label').contains(e)));
  };
  const point = (e, type, u, w) => {
    const r = e.getBoundingClientRect();
    e.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: r.left + u * r.width, clientY: r.top + w * r.height, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
  };
  const press = (e) => { point(e, 'pointerdown', 0.5, 0.5); point(e, 'pointerup', 0.5, 0.5); if (e.isConnected) e.click(); };
  const tap = (id) => { if (!shown($(id)) || !hit($(id))) return ''; press($(id)); return id; };
  const draw = async (e) => {
    let x = 0.1 + 0.8 * rnd(), y = 0.1 + 0.8 * rnd();
    point(e, 'pointerdown', x, y);
    for (let k = Math.floor(rnd() * 9); k > 0; k--) {
      if (rnd() < 0.5) await sleep(rnd() * 25);
      x = Math.min(0.98, Math.max(0.02, x + (rnd() - 0.5) * 0.3));
      y = Math.min(0.98, Math.max(0.02, y + (rnd() - 0.5) * 0.3));
      point(e, 'pointermove', x, y);
    }
    point(e, rnd() < 0.05 ? 'pointercancel' : 'pointerup', x, y);
    return 'draws on ' + e.id;
  };
  const write = (e, text) => { e.focus(); e.value = text; e.dispatchEvent(new Event('input', { bubbles: true })); return `writes "${text}" in ${e.id}`; };
  const nameOf = (e) => e.id || (e.closest('[id]') ? e.closest('[id]').id + ' > ' : '') + (e.getAttribute('aria-label') || e.textContent || e.value || e.tagName).trim().slice(0, 24);
  const over = () => [...document.querySelectorAll('dialog[open]')].pop();

  const anything = async () => {
    const box = over() || document.querySelector(CY.inspect().role === 'tv' ? '.cy-content' : '#cy-ph');
    const all = [...box.querySelectorAll('button, input, textarea, summary, canvas')].filter((e) => shown(e) && !e.closest(NOT) && !(e.id in SELDOM && rnd() > SELDOM[e.id]));
    for (let k = 0; k < 6 && all.length; k++) {
      const e = all.splice(Math.floor(rnd() * all.length), 1)[0];
      if (!hit(e)) continue;
      if (e.matches('canvas')) return draw(e);
      if (e.matches('textarea, input:not([type]), input[type="text"]')) return e.readOnly ? '' : write(e, pick(e.id === 'cy-ph-nameinput' ? PEOPLE : WORDS));
      press(e);
      return 'presses ' + nameOf(e);
    }
    return '';
  };

  const asked = async () => {
    const i = CY.inspect(), d = over();
    if (shown($('cy-oops-no'))) return tap('cy-oops-no');
    // (a pause is someone's, and so is the end of it)
    const game = CY.test.tv();
    const clock = !!game.m && !!game.m.cur && game.m.cur.deadline != null && !game.backPause;
    if (clock && (st.mode === 'play' ? game.paused : rnd() < (game.paused ? 0.12 : 0.06))) {
      if (i.role === 'tv') { if (!d) return tap('cy-pausebtn'); }
      else if (shown($('cy-host-pause'))) return tap('cy-host-pause');
      else if (!d) return tap('cy-ph-hostbtn');
    }
    if (d && d.id === 'cy-back') return tap('cy-back-go');
    if (d) { const x = d.querySelector('[data-close]') || $('cy-ask-no'); press(x); return 'puts away ' + d.id; }
    if (i.role === 'tv') return tap('cy-start') || tap('cy-next') || (st.mode === 'any' ? tap('cy-again') : '');
    const v = i.v;
    if (i.screen === 'start' && st.host) return tap('cy-ph-goon') || tap('cy-ph-pocket');
    if (i.screen === 'start') { if (!st.code || !shown($('cy-ph-code'))) return ''; write($('cy-ph-code'), st.code); return tap('cy-ph-codego'); }
    if (i.screen === 'lost' || i.screen === 'bad') return tap('cy-ph-retry') || tap('cy-ph-tostart');
    if (i.screen === 'connect' || i.away || !v) return '';
    if (i.screen === 'profile') { if (!$('cy-ph-nameinput').value.trim()) return write($('cy-ph-nameinput'), st.name); return tap('cy-ph-ready'); }
    if (i.screen === 'wait') {
      if (shown($('cy-ph-wordform')) && !(v.mine || []).length) { write($('cy-ph-wcat'), pick(['Animals', 'Food'])); write($('cy-ph-wword'), 'w' + Math.floor(rnd() * 1e6)); return tap('cy-ph-wadd'); }
      return tap('cy-ph-start');
    }
    if (i.screen === 'reveal') {
      if ((v.seen || []).includes(i.pid)) return '';
      point($('cy-ph-card'), 'pointerdown', 0.5, 0.5); await sleep(20); point($('cy-ph-card'), 'pointerup', 0.5, 0.5);
      return tap('cy-ph-seen');
    }
    if (i.screen === 'board') {
      if (v.phase !== 'draw' || v.who !== i.pid || !shown($('cy-ph-done'))) return '';
      if (rnd() < 0.7) { await draw($('cy-ph-board')); await sleep(30); }
      if (rnd() < 0.2 && shown($('cy-ph-undo'))) tap('cy-ph-undo');
      return tap('cy-ph-done');
    }
    if (i.screen === 'vote') {
      if (v.myVote) return '';
      const b = [...document.querySelectorAll('#cy-ph-votes .cy-votebtn')];
      if (!b.length) return '';
      press(pick(b)); await sleep(20);
      return tap('cy-ph-voteok');
    }
    if (i.screen === 'guess') { if (!shown($('cy-ph-guessform'))) return ''; if (rnd() < 0.2) return tap('cy-ph-noidea'); write($('cy-ph-guessinput'), pick(WORDS)); return tap('cy-ph-guessgo'); }
    if (i.screen === 'judge') return tap(rnd() < 0.5 ? 'cy-ph-yes' : 'cy-ph-no');
    if (i.screen === 'result') return tap('cy-ph-next');
    if (i.screen === 'final') return st.mode === 'any' ? tap('cy-ph-again') : '';
    return '';
  };

  // What has to hold whatever anyone does.
  const look = () => {
    const bad = (what) => { if (st.bad.length < 5 && !st.bad.some((b) => b.startsWith(what))) st.bad.push(what + '  | after: ' + st.log.slice(-9).join('; ')); };
    if (!$('cy-oops').hidden) bad('the page says: ' + $('cy-oops-text').textContent);
    const text = document.body.innerText;
    const odd = /\bundefined\b|\bNaN\b|\bnull\b(?! point)|\[object|\{\w{1,12}\}/.exec(text);
    if (odd) bad('on the page: ' + JSON.stringify(text.slice(Math.max(0, odd.index - 30), odd.index + 40)));
    if (CY.test.missed.length) bad('no such text: ' + CY.test.missed.join());
    for (const e of window.__errors || []) bad('an error: ' + e);   // (where the test cannot be told of them)
    const tv = CY.test.tv(), m = tv.m;
    if (!m) return;
    const ids = m.players.map((p) => p.id);
    if ([...tv.awaited].some((id) => !tv.held.has(id))) bad('waits for one whose place is not held');
    if ([...tv.held.keys()].some((id) => tv.links.has(id))) bad('holds the place of one who is in contact');
    if ([...tv.held].some(([id, h]) => !h.timer && !tv.awaited.has(id))) bad('holds a place for ever');
    if ([...tv.links.keys(), ...tv.held.keys()].some((id) => !ids.includes(id))) bad('has a link or a place of one who is no player');
    if (tv.standAt && !(tv.awaited.size && underWay(m))) bad('says that it stands still, and for no one');
    if (tv.paused && (!m.cur || m.cur.deadline == null)) bad('a pause and no clock');
    if (tv.backPause && !tv.awaited.size && !tv.held.has(m.cur.who)) bad('its clock waits for no one');
    if (underWay(m) && !m.cur) bad('a round that is not there');
  };
  const underWay = (m) => m.phase !== 'lobby' && m.phase !== 'final';

  const step = async () => {
    try {
      if (st.mode !== 'still') {
        const did = await (st.mode === 'any' && rnd() < 0.25 ? anything() : asked());
        if (did) { st.steps++; st.kinds[did.replace(/"[^"]*"/g, '')] = 1; st.log.push(did); st.log = st.log.slice(-40); }
      }
      const i = CY.inspect();
      st.screens[i.role === 'tv' ? i.phase : i.screen] = 1;
      look();
    } catch (e) { st.bad.push('the visitor itself: ' + String(e.stack).slice(0, 300)); }
    keep();
    const big = CY.inspect().role === 'tv';
    setTimeout(step, st.mode === 'any' ? (big ? 300 + rnd() * 900 : 30 + rnd() * rnd() * 600) : 80);
  };
  const begin = () => { CY.test.holds = 60; CY.test.stand = 300; setTimeout(step, 200); };
  if (document.readyState === 'complete') begin();
  else addEventListener('load', begin);
})();
"""

# The game as it stands, and as a phone has it.
GAME = """((m, t) => [m.phase, m.round, m.phase === 'draw' ? m.cur.turn : -1, m.players.filter((p) => p.name).map((p) => p.name + ' ' + p.score).sort().join(), m.cur && m.phase !== 'reveal' ? m.cur.strokes.length : 0])(CY.test.tv().m)"""
PHONE = """((i) => (i.connected && !i.lost && !i.away && i.v ? [i.v.phase, i.v.round || 0, i.v.phase === 'draw' ? i.v.turn : -1, i.v.players.filter((p) => p.name).map((p) => p.name + ' ' + p.score).sort().join(), ['lobby', 'reveal'].includes(i.v.phase) ? 0 : i.pic.length] : null))(CY.inspect())"""


class Evening:
    def __init__(self, seed, relay, br):
        self.seed, self.relay, self.br = seed, relay, br
        self.rnd = random.Random(seed)
        self.alone = seed % 2 == 1      # with no big screen: the first phone runs the game
        self.pages = {}                 # name -> its page; 'tv' for the big screen
        self.story = []
        self.t0 = time.monotonic()

    def told(self, what):
        self.story.append(f'{time.monotonic() - self.t0:.1f} s {what}')

    def pre(self, name):
        return VISITOR % {'seed': self.seed * 100 + self.rnd.randrange(100), 'name': json.dumps(name), 'host': json.dumps(self.alone and name == 'Ada')}

    @property
    def game(self):
        return self.pages['Ada' if self.alone else 'tv']

    def phones(self):
        return [p for n, p in self.pages.items() if n != 'tv']

    async def mode(self, how):
        for p in self.pages.values():
            await self.ask(p, f"(__v.mode = '{how}', __v.code = {json.dumps(self.code)}, 1)")

    async def ask(self, p, expr, default=None):
        """What a page answers; the default from one that is just being loaded."""
        for _ in range(40):
            try:
                return await p.js(expr)
            except Exception:
                await asyncio.sleep(0.1)
        return default

    async def begin(self):
        r = self.rnd
        settings = {'rounds': 3, 'turns': r.choice([1, 2]), 'ink': r.choice(['little', 'some', 'line']), 'timer': r.choice([0, 20]), 'think': r.choice([0, 30]),
                    'cats': None, 'custom': '', 'easy': r.random() < 0.5, 'source': r.choice(['game', 'game', 'players'])}
        kept = "\ntry { if (!localStorage.getItem('cyklar.v1')) localStorage.setItem('cyklar.v1', %s); } catch (e) {}\n" % json.dumps(json.dumps({'lang': r.choice(['sv', 'en']), 'settings': settings}))
        self.told(json.dumps(settings))
        if self.alone:
            ada = await T.phone(self.br, 'Ada', touch=True, relay=T.RELAY, pre=kept + self.pre('Ada'))
            await ada.go(T.URL + '#p')
            self.pages['Ada'] = ada
            await ada.until("CY.inspect().tv && CY.inspect().tv.room", 12)
            self.code = await ada.js("CY.inspect().tv.room")
        else:
            tv = await self.br.page(1280, 800, 'tv')
            await tv.device(1280, 800, dpr=1)
            await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': T.relay_named(T.RELAY) + T.CAMERA + kept + self.pre('tv')})
            await tv.go(T.URL)
            self.pages['tv'] = tv
            await tv.until("CY.inspect().room", 12)
            self.code = await tv.js("CY.inspect().room")
        for n in NAMES[1 if self.alone else 0:]:
            if n != 'Eve' or self.alone:
                await self.come(n)

    async def come(self, name, again_of=None):
        ph = await T.phone(self.br, name, touch=True, again_of=again_of, relay=T.RELAY, pre=self.pre(name))
        self.pages[name] = ph
        await ph.go(T.URL + '#r=' + self.code)
        await self.ask(ph, f"(__v.code = {json.dumps(self.code)}, 1)")

    async def shut(self, p):
        await self.br.close(p)

    async def happens(self):
        """Something to somebody's device."""
        r = self.rnd
        others = [n for n in self.pages if self.pages[n] is not self.game]
        n = r.choice(others)
        p = self.pages[n]
        what = r.choices(['cut', 'load', 'close', 'server', 'own', 'game', 'code'], [5, 3, 3, 1.5, 1.5, 1.5, 0.5])[0]
        if what == 'cut':
            self.told(f'{n} loses contact')
            await self.ask(p, "(CY.test.ph().relay && CY.test.ph().relay.ws && CY.test.ph().relay.ws.close(), 1)")
        elif what == 'load':
            self.told(f'{n} loads the page again')
            await p.reload()
        elif what == 'close':
            gone = r.choice([0, 1, 4, 10])
            self.told(f'{n} closes the page, and opens it {gone} s later')
            await self.shut(p)
            await asyncio.sleep(gone)
            await self.come(n, again_of=p)
        elif what == 'server':
            gone = r.choice([0.5, 3, 7])
            self.told(f'the relay is gone for {gone} s')
            self.relay.stop()
            await asyncio.sleep(gone)
            await self.relay.start()
        elif what == 'own':
            self.told('the game loses contact with the relay')
            await self.ask(self.game, "(CY.test.tv().relay && CY.test.tv().relay.ws && CY.test.tv().relay.ws.close(), 1)")
        elif what == 'game':
            self.told('the page that runs the game is loaded again')
            await self.game.reload()
            await self.ask(self.game, "(CY.inspect().role, 1)")
        elif what == 'code':
            self.told(f'{n} opens the page plainly, and types the code')
            await p.go(T.URL + '#start')

    async def room(self):
        """The room's letters may be new ones: after an evening begun afresh, say."""
        e = 'CY.inspect().tv.room' if self.alone else 'CY.inspect().room'
        self.code = await self.ask(self.game, e) or self.code

    async def agree(self, seconds):
        """Everybody still: what each phone in contact shows is what the game says. Gives back what does not."""
        end = time.monotonic() + seconds * T.PATIENCE
        while True:
            game = await self.ask(self.game, GAME)
            seen = {n: await self.ask(p, PHONE) for n, p in self.pages.items() if n != 'tv'}
            off = {n: v for n, v in seen.items() if v is not None and v != game}
            if not off or time.monotonic() > end:
                return [game, off] if off else None
            await asyncio.sleep(0.25)

    async def end(self):
        """(Of pages that are not of this browser: test-webkit.py has some.)"""

    async def found(self):
        out = []
        for n, p in self.pages.items():
            for b in await self.ask(p, '__v.bad', []):
                out.append(f'{n}: {b}')
            for e in (p.errors if isinstance(p.errors, list) else await p.errors()):
                out.append(f'{n}: an error: {e}')
        return out

    async def play(self):
        """The evening itself. Gives back what was found."""
        end = time.monotonic() + SECONDS
        off = []
        while time.monotonic() < end and not off:
            await asyncio.sleep(self.rnd.uniform(0.5, 4))
            await self.happens()
            await self.room()
            if self.rnd.random() < 0.3:
                await self.mode('still')
                d = await self.agree(5)
                if d:
                    off.append('not the same on the phones: ' + json.dumps(d, ensure_ascii=False))
                await self.mode('any')
        return off + await self.found()

    async def finish(self):
        """Nothing more happens to anyone: everyone is in again, and the game comes to its end."""
        await self.mode('play')
        n = len(self.phones())
        links = f"CY.test.tv().links.size === {n} && !CY.test.tv().awaited.size"
        end = time.monotonic() + 20 * T.PATIENCE
        while time.monotonic() < end:
            await self.room()
            await self.mode('play')
            if await self.ask(self.game, links):
                break
            await asyncio.sleep(0.5)
        everyone = await self.ask(self.game, links)
        # (the rounds that are left are given up)
        short = "(m => { if (m.phase !== 'lobby') m.settings.rounds = m.round; return m.phase; })(CY.test.tv().m)"
        end = time.monotonic() + 25 * T.PATIENCE
        while time.monotonic() < end and await self.ask(self.game, short) != 'final':
            await self.room()
            await asyncio.sleep(0.4)
        phase = await self.ask(self.game, 'CY.test.tv().m.phase')
        await self.mode('still')
        same = await self.agree(5)
        return everyone, phase, same


async def evening(seed, kind=Evening):
    relay = T.Relay()
    await relay.start()
    br = T.Browser()
    await br.start()
    e = kind(seed, relay, br)
    try:
        await e.begin()
        found = await e.play()
        did = [await e.ask(p, '[__v.steps, Object.keys(__v.kinds), Object.keys(__v.screens)]', [0, [], []]) for p in e.pages.values()]
        check(f'evening {seed}, {"phones only" if e.alone else "a big screen"}: nothing amiss in {sum(d[0] for d in did)} presses', found, [])
        print(f'      (of {len({k for d in did for k in d[1]})} kinds; {len(e.story) - 1} things happened to the devices; the screens: {" ".join(sorted({k for d in did for k in d[2] if k}))})')
        everyone, phase, same = await e.finish()
        ok = check(f'evening {seed}: then all are in again, the game comes to its end, and it is the same on every phone', (everyone, phase, same), (True, 'final', None))
        after = [f for f in await e.found() if f not in found]
        check(f'evening {seed}: ... nothing amiss in that', after, [])
        if found or after or (everyone, phase, same) != (True, 'final', None):
            print('      what happened:\n        ' + '\n        '.join(e.story))
            for n, p in e.pages.items():
                print(f'      {n}: ' + json.dumps(await e.ask(p, "[(i => [i.role, i.screen || i.phase, i.connected, i.lost, i.relay])(CY.inspect()), __v.log.slice(-14)]"), ensure_ascii=False))
            print('      the game: ' + json.dumps(await e.ask(e.game, "(t => ({ links: [...t.links.keys()].map(i => (t.m.players.find(p => p.id === i) || {}).name), held: [...t.held.keys()], awaited: [...t.awaited], paused: t.paused, room: t.room, way: t.way, relay: t.relay && t.relay.state, players: t.m.players.map(p => [p.id, p.name, p.online, p.out, p.late]) }))(CY.test.tv())"), ensure_ascii=False))
    finally:
        T.missed.clear()   # (told of above)
        await e.end()
        await br.end()
        relay.stop()


async def main():
    seeds = [int(a) for a in sys.argv[1:] if re.fullmatch(r'\d+', a)] or [1, 2, 3, 4]
    for seed in seeds:
        try:
            await evening(seed)
        except Exception as e:  # one that dies counts as a failure, and the rest still run
            check(f'evening {seed} ran to its end', repr(e)[:300], None)
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
