#!/usr/bin/env python3
"""An evening with Premiär at random, in headless Chrome.

test-ui.py goes the ways that someone has thought of. Here everyone presses,
types and leaves by the numbers of a seed: a big screen, with players at it or
none, and one to four phones, in a room at the tests' own relay. Three presses
in four are what the screen asks for, the fourth is anything that can be
pressed, or a key. Meanwhile the phones' pages are loaded again or closed and
opened, a connection goes, the relay does, so does the internet that the
trailers come over, and so does the big screen's own page. Some trailers are
not there, and some of the music videos may not be played.

Looked at after every press: errors, the page saying that something went
wrong, texts that do not exist, "undefined" and blanks that were not filled
in, anything asked for outside this computer, and that what the page has
together hangs together: the film on show and its picture, the clock, the
pause, every line in the order of its years, whose place is held. Now and then
everybody stops for a moment, and what each phone shows is held against the
game. And at the end nothing more happens to anyone: then all of them have to
come back by what their screens offer, and the game has to come to its end by
what the screens ask for. If it does not, someone has got stuck.

    python3 premiar/tests/test-random.py 1 2 3     # these seeds, about a minute each

It uses the same server and Chrome as test-ui.py (README.md), and PM_HTTP_PORT,
PM_CDP_PORT and PM_RELAY_PORT as that does; PM_SECONDS is how long the evening
goes on before the end (30). With a finding come the last things that the page
did: a seed alone repeats them only as far as the computer's timing does."""

import asyncio
import importlib.util
import json
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pmtest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check

SECONDS = float(os.environ.get('PM_SECONDS', '30'))
NAMES = ['Ada', 'Bo', 'Cecilia', 'Dan']

# Whoever sits at a page. mode: any (what the screen asks for, or anything at all), play (only what it asks for), still.
VISITOR = r"""
(() => {
  if (window !== top) return;   // (the frame that stands in for YouTube's player)
  const KEY = 'pm-visitor';
  const st = { seed: %(seed)d, name: %(name)s, locals: %(locals)d, code: '', mode: 'any', loads: 0, steps: 0, log: [], bad: [], kinds: {}, screens: {} };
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

  // nothing leaves the page: no other tab is opened, nothing handed to the system's own sheet or its clipboard
  window.open = () => null;
  try { navigator.canShare = () => false; navigator.share = async () => {}; } catch (e) { /* it has none */ }
  try { navigator.clipboard.writeText = async () => {}; } catch (e) { /* it has none */ }

  const WORDS = ['1999', '20', '', '  ', 'abcd', '<b>x</b>', 'null point', '1984; A film; https://youtu.be/abcdefghijk\n1991; Another; https://youtu.be/bcdefghijkl', '1984 Singer - Song https://youtu.be/cdefghijklm', '#a=xyz', '7'];
  const PEOPLE = ['Ada', 'Bo', 'Bo', 'Kim', 'Kima', 'Å', 'Anna-Karin Lång', '<i>Eva</i>', '🎬', ' Dan '];
  const KEYS = [' ', 'p', 'm', '?', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Enter'];
  // what is left alone: what leads to another page, or makes one of these pages into the other kind, and what is the site's
  const NOT = 'a[href], #pm-code, #pm-codego, [data-way="big"], .theme-toggle, .kvot-fullwin, .kvot-fullbtn, #kvot-fullbtn';
  // what is pressed more seldom than the rest, or no evening would get far
  const SELDOM = { 'pm-ask-yes': 0.35, 'pm-endbtn': 0.3, 'pm-tolobby': 0.4, 'pm-clear-yes': 0.3, 'pm-waybtn': 0.2, 'pm-back-new': 0.25, 'pm-out-yes': 0.3, 'pm-ph-m-leave': 0.3, 'pm-ph-ask-yes': 0.4,
    'pm-ph-r-end': 0.3, 'pm-ph-r-lobby': 0.4, 'pm-pausebtn': 0.6, 'pm-setbtn': 0.5 };

  const shown = (e) => !!e && !e.hidden && !e.disabled && e.getClientRects().length > 0;
  const hit = (e) => {
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.width < 1 || r.height < 1 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    const at = document.elementFromPoint(x, y);
    return !!at && (e.contains(at) || (!!at.closest('label') && at.closest('label').contains(e)));
  };
  const press = (e) => { if (e.isConnected) e.click(); };
  const tap = (id) => { if (!shown($(id)) || !hit($(id))) return ''; press($(id)); return id; };
  const told = (e, ...types) => types.forEach((type) => e.dispatchEvent(new Event(type, { bubbles: true })));
  const write = (e, text) => { e.focus(); e.value = text; told(e, 'input'); return `writes "${text}" in ${e.id}`; };
  const nameOf = (e) => e.id || (e.closest('[id]') ? e.closest('[id]').id + ' > ' : '') + (e.getAttribute('aria-label') || e.textContent || e.value || e.tagName).trim().slice(0, 24);
  const over = () => [...document.querySelectorAll('dialog[open]')].pop();
  const slots = (id) => [...document.querySelectorAll(`#${id} .pm-slot`)].filter((e) => shown(e) && hit(e));

  const anything = () => {
    const big = PM.inspect().role === 'tv';
    if (big && rnd() < 0.15) {
      const key = pick(KEYS);
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      return 'the key ' + (key === ' ' ? 'space' : key);
    }
    const box = over() || $(big ? 'pm-tv' : 'pm-ph');
    const all = [...box.querySelectorAll('button, input, select, textarea, summary')].filter((e) => shown(e) && !e.closest(NOT) && !(e.id in SELDOM && rnd() > SELDOM[e.id]));
    for (let k = 0; k < 6 && all.length; k++) {
      const e = all.splice(Math.floor(rnd() * all.length), 1)[0];
      if (!hit(e)) continue;
      if (e.matches('select')) { e.value = pick([...e.options]).value; told(e, 'input', 'change'); return `chooses ${e.value} in ${e.id}`; }
      if (e.matches('input[type="range"]')) { e.value = String(Math.floor(rnd() * 21) * 5); told(e, 'input', 'change'); return `moves ${e.id}`; }
      if (e.matches('textarea, input:not([type]), input[type="text"]')) return e.readOnly ? '' : write(e, pick(/player|name/.test(e.id) ? PEOPLE : WORDS));
      press(e);
      return 'presses ' + nameOf(e);
    }
    return '';
  };

  const asked = () => {
    const i = PM.inspect(), d = over();
    if (shown($('pm-oops-no'))) return tap('pm-oops-no');
    if (i.role === 'tv') {
      const game = PM.test.tv();
      if (d && d.id === 'pm-back') return tap('pm-back-go');
      if (d && d.id === 'pm-paused') return st.mode === 'play' || rnd() < 0.4 ? tap('pm-goon') : '';
      if (d) { press(d.querySelector('[data-close]')); return 'puts away ' + d.id; }
      if (i.phase === 'lobby') {
        if (i.way === 'direct' && shown($('pm-waybtn'))) return tap('pm-waybtn');
        const here = i.players.filter((p) => p.kind === 'local').length;
        if (here < st.locals && shown($('pm-addplayer'))) { write($('pm-addplayer'), pick(['Eve', 'Fritz', 'Gun', 'Hugo'])); return tap('pm-addgo'); }
        return tap('pm-start');
      }
      if (i.phase === 'over') return st.mode === 'any' && rnd() < 0.5 ? tap('pm-again') : '';
      if (shown($('pm-rejoin-close')) && rnd() < 0.5) return tap('pm-rejoin-close');
      // (no doubt takes longer here than a few seconds)
      if (game.clock && game.clock.left > 3000) game.clock.left = 3000;
      if (shown($('pm-curtain-btn')) && ['blocked', 'offline'].includes(i.video.state)) return tap('pm-curtain-btn');
      if (shown($('pm-curtain-other')) && rnd() < 0.5) return tap('pm-curtain-other');
      if (i.phase === 'reveal') return tap('pm-next');
      if (i.phase === 'doubt') {
        const armed = slots('pm-line');
        if (i.armed && armed.length) { press(pick(armed)); return 'doubts, at the screen'; }
        const who = [...document.querySelectorAll('.pm-doubtbtn')].filter(shown);
        if (who.length && rnd() < 0.3) { press(pick(who)); return 'a player at the screen doubts'; }
        return st.mode === 'play' || rnd() < 0.1 ? tap('pm-reveal') : '';
      }
      if (!i.here) return rnd() < 0.03 ? tap('pm-takeover') : '';
      const free = slots('pm-line');
      if (free.length && ($('pm-lock').disabled || rnd() < 0.2)) { press(pick(free)); return 'points at a place, at the screen'; }
      return tap('pm-lock');
    }
    const v = i.v;
    if (d) { press(d.querySelector('[data-close]')); return 'puts away ' + d.id; }
    if (i.screen === 'code') { if (!st.code) return ''; write($('pm-ph-code'), st.code); return tap('pm-ph-codego'); }
    if (i.screen === 'lost' || i.screen === 'refused' || i.screen === 'bad') return tap('pm-ph-retry') || tap('pm-ph-comein') || (() => { const b = [...document.querySelectorAll('[data-way="code"]')].find(shown); if (b) press(b); return b ? 'types a code' : ''; })();
    if (i.screen === 'connect' || i.away || !v) return '';
    if (i.screen === 'profile') { if (!$('pm-ph-nameinput').value.trim()) return write($('pm-ph-nameinput'), st.name); return tap('pm-ph-ready'); }
    if (i.screen === 'wait') return tap('pm-ph-start');
    if (i.screen === 'over') return st.mode === 'any' && rnd() < 0.3 ? tap('pm-ph-again') : '';
    if (i.screen !== 'play') return '';
    if (i.paused) return st.mode === 'play' || rnd() < 0.2 ? tap('pm-ph-goon') : '';
    const free = slots('pm-ph-line');
    if ($('pm-ph-lock').getClientRects().length) {
      if (free.length && ($('pm-ph-lock').disabled || rnd() < 0.2)) { press(pick(free)); return 'points at a place'; }
      if (shown($('pm-ph-year')) && rnd() < 0.3) write($('pm-ph-year'), String(1950 + Math.floor(rnd() * 70)));
      return tap('pm-ph-lock');
    }
    if (shown($('pm-ph-pass'))) {
      if (rnd() < 0.6 || !free.length) return tap('pm-ph-pass');
      press(pick(free));
      return tap('pm-ph-doubt');
    }
    if (shown($('pm-ph-next'))) return tap('pm-ph-next');
    if (shown($('pm-ph-reveal')) && rnd() < 0.2) return tap('pm-ph-reveal');
    if (free.length && rnd() < 0.2) { press(pick(free)); return 'points out a place for the team'; }
    return '';
  };

  // What has to hold whatever anyone does.
  const look = () => {
    const bad = (what) => { if (st.bad.length < 5 && !st.bad.some((b) => b.startsWith(what))) st.bad.push(what + '  | after: ' + st.log.slice(-9).join('; ')); };
    if (!$('pm-oops').hidden) bad('the page says: ' + $('pm-oops-text').textContent);
    const text = document.body.innerText;
    const odd = /\bundefined\b|\bNaN\b|\bnull\b(?! point)|\[object|\{\w{1,12}\}/.exec(text);
    if (odd) bad('on the page: ' + JSON.stringify(text.slice(Math.max(0, odd.index - 30), odd.index + 40)));
    if (PM.test.missed.length) bad('no such text: ' + PM.test.missed.join());
    const out = performance.getEntriesByType('resource').find((r) => !r.name.startsWith(location.origin) && !/^(data|blob):/.test(r.name));
    if (out) bad('asks for something outside: ' + out.name.slice(0, 120));
    for (const e of window.__errors || []) bad('an error: ' + e);   // (where the test cannot be told of them)
    const i = PM.inspect();
    if (i.role !== 'tv') {
      if (!$('pm-ph-paused').hidden && i.screen !== 'play') bad('says that the game is paused, on the screen ' + i.screen);
      if (i.screen === 'play' && !$('pm-ph-playh').textContent) bad('a turn of which nothing is said');
      if ([...document.querySelectorAll('.pm-ph-screen')].filter((e) => !e.hidden).length !== 1) bad('not one screen');
      return;
    }
    const tv = PM.test.tv(), m = tv.m, film = PM.test.film(), c = m.cur;
    const on = m.phase !== 'lobby' && m.phase !== 'over';
    const ids = m.players.map((p) => p.id);
    if ([...tv.links.keys(), ...tv.held.keys()].some((id) => !ids.includes(id))) bad('has a link or a place of one who is no player');
    if ([...tv.held.keys()].some((id) => tv.links.has(id))) bad('holds the place of one who is in contact');
    if ([$('pm-lobby'), $('pm-game'), $('pm-over')].map((e) => !e.hidden).join() !== [m.phase === 'lobby', on, m.phase === 'over'].join()) bad('another screen than the game is at');
    if (tv.paused !== $('pm-paused').open || (tv.paused && !on)) bad('a pause that is not one');
    if (!!tv.clock !== (m.phase === 'doubt' || (m.phase === 'watch' && m.settings.placeSec > 0))) bad('a clock, or none, in ' + m.phase);
    if (on ? film.id !== c.card.id : film.id != null) bad('another film on show than the one to place');
    if (!$('pm-video-next').paused || !$('pm-video-next').hidden) bad('the trailer that waits its turn plays, or is seen');
    if (tv.paused && film.card && !film.card.v && film.state === 'playing' && !$('pm-video').paused) bad('plays on in a pause');
    if (!on && !$('pm-video').paused) bad('plays, and there is no game');
    if (on && film.state === 'idle') bad('a film on show that is not');
    for (const line of m.team ? [m.team.line] : m.players.map((p) => p.line)) if (!PM_GAME.sorted(line)) bad('a line out of order');
    if (tv.solo && !on && m.phase !== 'over') bad('alone, in the waiting room');
    if (document.documentElement.classList.contains('pm-playing') !== (m.phase !== 'lobby')) bad('dressed for another screen');
  };

  const step = async () => {
    try {
      if (st.mode !== 'still') {
        const did = st.mode === 'any' && rnd() < 0.25 ? anything() : asked();
        if (did) { st.steps++; st.kinds[did.replace(/"[^"]*"/g, '')] = 1; st.log.push(did); st.log = st.log.slice(-40); }
      }
      // (Chrome tells of a dialog that it is closed with the next frame, which a busy computer draws late)
      await new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 1000); });
      const i = PM.inspect();
      st.screens[i.role === 'tv' ? i.phase : i.screen] = 1;
      look();
    } catch (e) { st.bad.push('the visitor itself: ' + String(e.stack).slice(0, 300)); }
    keep();
    const big = PM.inspect().role === 'tv';
    setTimeout(step, st.mode === 'any' ? (big ? 150 + rnd() * 600 : 30 + rnd() * rnd() * 600) : 80);
  };

  // (before the page has asked for any film: only what the test's own server has is played)
  addEventListener('DOMContentLoaded', () => {
    Object.assign(PM.test, { cards: %(cards)s, slowMs: 2500, aheadMs: 2500, stallMs: 1500, slipMs: null, YT: window.__YT || null });
    // (a trailer to its end in a few seconds)
    for (const id of ['pm-video', 'pm-video-next']) if ($(id)) $(id).defaultPlaybackRate = 5;
  });
  // (what does not come has been given up by then)
  const begin = () => { if (typeof PM === 'object' && PM.test && (PM.test.tv().m || PM.inspect().role !== 'tv')) setTimeout(step, 100); else setTimeout(begin, 100); };
  if (document.readyState === 'complete') begin();
  else addEventListener('load', begin);
})();
"""

# The game as it stands, and as a phone has it.
GAME = """((g, m) => [m.phase, m.round, m.film, g.paused, m.players.filter((p) => p.name).map((p) => p.name + ' ' + PM_GAME.lineOf(m, p.id).length).sort().join(), m.cur && m.cur.slot != null ? m.cur.slot : -1])(PM.test.tv(), PM.test.tv().m)"""
PHONE = """((i) => (i.connected && !i.lost && !i.gone && !i.away && i.v ? [i.v.phase, i.v.round, i.v.film, i.paused, i.v.players.filter((p) => p.name).map((p) => p.name + ' ' + p.count).sort().join(), i.v.way !== 'all' && i.v.cur && i.v.cur.slot != null ? i.v.cur.slot : -1] : null))(PM.inspect())"""


class Evening:
    def __init__(self, seed, relay, br):
        self.seed, self.relay, self.br = seed, relay, br
        self.rnd = random.Random(seed)
        self.music = seed % 4 == 2
        self.locals, self.n = [(0, 4), (2, 2), (1, 3), (3, 1)][seed % 4]
        self.pages = {}                 # name -> its page; 'tv' for the big screen
        self.story = []
        self.t0 = time.monotonic()

    def told(self, what):
        self.story.append(f'{time.monotonic() - self.t0:.1f} s {what}')

    def cards(self):
        """The films of the evening: some trailers are not there."""
        if self.music:
            return T.songs()
        gone = random.Random(self.seed).sample(range(60), 6)
        return [dict(c, u=f'{T.ORIGIN}/premiar/tests/none-{i}.mp4' if i in gone else c['u'] + f'?n={i}') for i, c in enumerate(T.films())]

    def pre(self, name):
        cards = self.cards() if name == 'tv' else None
        return VISITOR % {'seed': self.seed * 100 + self.rnd.randrange(100), 'name': json.dumps(name), 'locals': self.locals, 'cards': json.dumps(cards)}

    @property
    def game(self):
        return self.pages['tv']

    def phones(self):
        return [p for n, p in self.pages.items() if n != 'tv']

    async def mode(self, how):
        for p in self.pages.values():
            await self.ask(p, f"(__v.mode = '{how}', __v.code = {json.dumps(self.code)}, 1)")
        await self.pressed()

    async def pressed(self):
        """A hand at the big screen: the visitor's presses are a script's, and no browser plays sound after those alone."""
        try:
            await self.game.call('Runtime.evaluate', {'expression': '1', 'userGesture': True})
        except Exception:
            pass   # (it is just being loaded: the next time, then)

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
        way = r.choice(['turns', 'turns', 'all', 'team'])
        settings = {'what': 'music' if self.music else 'films', 'way': way, 'goal': 5, 'tickets': r.choice([0, 1, 2, 3]), 'misses': r.choice([1, 3, 5]), 'placeSec': r.choice([0, 0, 15]), 'doubtSec': 8, 'clip': r.choice([30, 0])}
        kept = "\ntry { if (!localStorage.getItem('premiar.v1')) localStorage.setItem('premiar.v1', %s); } catch (e) {}\n" % json.dumps(json.dumps({'lang': r.choice(['sv', 'en']), 'settings': settings}))
        self.told(json.dumps(settings))
        tube = T.TUBE + "\n__yt.how = { v03: 'error', v09: 'block', v15: 'silent', v21: 'error', v27: 'block' };\n" if self.music else ''
        self.pages['tv'] = tv = await self.br.page(1280, 800, 'tv')
        await tv.device(1280, 800, dpr=1)
        await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': T.CAMERA + tube + kept + self.pre('tv')})
        await tv.go(T.URL)
        await tv.until('PM.inspect().room', 12)
        self.code = await tv.js('PM.inspect().room')
        for n in NAMES[:self.n]:
            await self.come(n)

    async def come(self, name, again_of=None):
        ph = await T.phone(self.br, name, again_of=again_of)
        await ph.call('Page.addScriptToEvaluateOnNewDocument', {'source': T.CAMERA + self.pre(name)})
        self.pages[name] = ph
        await ph.go(T.URL + '#r=' + self.code)
        await self.ask(ph, f'(__v.code = {json.dumps(self.code)}, 1)')

    async def shut(self, p):
        await self.br.close(p)

    async def offline(self, seconds):
        await T.network(self.game, True)
        await asyncio.sleep(seconds)
        await T.network(self.game, False)

    async def happens(self):
        """Something to somebody's device."""
        r = self.rnd
        n = r.choice([n for n in self.pages if n != 'tv'])
        p = self.pages[n]
        what = r.choices(['cut', 'load', 'close', 'server', 'own', 'game', 'net', 'code'], [5, 3, 3, 1.5, 1.5, 2, 1.5, 0.7])[0]
        if what == 'cut':
            self.told(f'{n} loses contact')
            await self.ask(p, '(PM.test.ph().relay && PM.test.ph().relay.ws && PM.test.ph().relay.ws.close(), 1)')
        elif what == 'load':
            self.told(f'{n} loads the page again')
            await p.call('Page.reload')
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
            self.told('the big screen loses contact with the relay')
            await self.ask(self.game, '(PM.test.tv().relay && PM.test.tv().relay.ws && PM.test.tv().relay.ws.close(), 1)')
        elif what == 'game':
            self.told('the big screen is loaded again')
            await self.game.call('Page.reload')
            await self.ask(self.game, '(PM.inspect().role, 1)')
        elif what == 'net':
            gone = r.choice([1, 3, 6])
            self.told(f'the big screen has no internet for {gone} s')
            await self.offline(gone)
        elif what == 'code':
            self.told(f'{n} opens a code that no game has')
            await p.go(T.URL + '#r=' + next(c for c in ('BCDF', 'GHJK') if c != self.code))
            await p.call('Page.reload')

    async def room(self):
        """The room's letters may be new ones: after an evening begun afresh, say."""
        self.code = await self.ask(self.game, 'PM.inspect().room') or self.code

    async def agree(self, seconds):
        """Everybody still: what each phone in contact shows is what the game says. Gives back what does not."""
        end = time.monotonic() + seconds * T.PATIENCE
        while True:
            game = await self.ask(self.game, GAME)
            seen = {n: await self.ask(p, PHONE) for n, p in self.pages.items() if n != 'tv'}
            # (where all place at once each has a place of their own)
            off = {n: v for n, v in seen.items() if v is not None and v != game}
            if not off or time.monotonic() > end:
                return [game, off] if off else None
            await asyncio.sleep(0.25)

    async def end(self):
        """(Of pages that are not of this browser.)"""

    async def found(self):
        out = []
        for n, p in self.pages.items():
            for b in await self.ask(p, '__v.bad', []):
                out.append(f'{n}: {b}')
            for e in (p.errors if isinstance(p.errors, list) else await p.errors()):
                if 'failed to load' not in e:   # (a trailer that is not there, or none without the internet)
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
        links = f'PM.test.tv().links.size === {len(self.phones())} && !PM.test.tv().held.size'
        end = time.monotonic() + 20 * T.PATIENCE
        while time.monotonic() < end:
            await self.room()
            await self.mode('play')
            if await self.ask(self.game, links):
                break
            await asyncio.sleep(0.5)
        everyone = await self.ask(self.game, links)
        # (the next right film, or wrong one, is the last)
        short = "((m) => { if (m.phase !== 'lobby') { if (m.team) m.settings.misses = m.team.misses + 1; else m.settings.goal = Math.max(2, ...m.players.map((p) => p.line.length)); } return m.phase; })(PM.test.tv().m)"
        end = time.monotonic() + 25 * T.PATIENCE
        while time.monotonic() < end and await self.ask(self.game, short) != 'over':
            await self.room()
            await asyncio.sleep(0.4)
        phase = await self.ask(self.game, 'PM.test.tv().m.phase')
        await self.mode('still')
        same = await self.agree(5)
        return everyone, phase, same


async def evening(seed, kind=Evening):
    relay = T.Relay()
    await relay.start()
    br = T.Browser(relay=relay.address)
    await br.start()
    e = kind(seed, relay, br)
    try:
        await e.begin()
        found = await e.play()
        did = [await e.ask(p, '[__v.steps, Object.keys(__v.kinds), Object.keys(__v.screens)]', [0, [], []]) for p in e.pages.values()]
        check(f'evening {seed}, {e.n} phones and {e.locals} at the screen, {"songs" if e.music else "films"}: nothing amiss in {sum(d[0] for d in did)} presses', found, [])
        print(f'      (of {len({k for d in did for k in d[1]})} kinds; {len(e.story) - 1} things happened to the devices; the screens: {" ".join(sorted({k for d in did for k in d[2] if k}))})')
        everyone, phase, same = await e.finish()
        check(f'evening {seed}: then all are in again, the game comes to its end, and it is the same on every phone', (everyone, phase, same), (True, 'over', None))
        after = [f for f in await e.found() if f not in found]
        check(f'evening {seed}: ... nothing amiss in that', after, [])
        if found or after or (everyone, phase, same) != (True, 'over', None):
            print('      what happened:\n        ' + '\n        '.join(e.story))
            for n, p in e.pages.items():
                print(f'      {n}: ' + json.dumps(await e.ask(p, '[(i => [i.role, i.screen || i.phase, i.connected, i.lost, i.relay, i.video])(PM.inspect()), __v.log.slice(-14)]'), ensure_ascii=False))
            print('      the game: ' + json.dumps(await e.ask(e.game, '(t => ({ links: [...t.links.keys()].map(i => (t.m.players.find(p => p.id === i) || {}).name), held: [...t.held.keys()], paused: t.paused, room: t.room, way: t.way, relay: t.relay && t.relay.state, solo: t.solo, players: t.m.players.map(p => [p.id, p.name, p.kind, p.online]) }))(PM.test.tv())'), ensure_ascii=False))
    finally:
        T.missed.clear()   # (told of above)
        await e.end()
        await br.end()
        relay.stop()


async def main():
    for seed in [int(a) for a in sys.argv[1:]] or [1, 2, 3]:
        try:
            await evening(seed)
        except Exception as e:
            check(f'evening {seed} ran to its end', repr(e)[:300], None)
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
