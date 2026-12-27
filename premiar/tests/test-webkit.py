#!/usr/bin/env python3
"""premiar.html in Safari's engine, on macOS.

A page in Safari's engine is a WKWebView: the program of the drawing game's
tests (cyklar/tests/webkit-phone.swift, built here with swiftc), a window off
every screen that does what it is told over its pipes. Six sections:

phone    The big screen is a Chrome tab, as in test-ui.py; a phone in
         Safari's engine joins by its link, starts the game, plays its turn
         (a place, the year, the film placed) and doubts another player's
         film, over a WebRTC channel between the two browsers. Checked: the
         phone's screens hold their buttons, nothing scrolls sideways, and
         no page reported an error.

screen   The big screen in Safari's engine, with a Chrome phone let in by
         its link. The trailer plays, stops before its end, and plays on
         with the answer; the next one plays by itself; the picture keeps
         its shape, with the house around it and the curtain parted, and
         the line and its buttons are on the screen. (Should
         the engine refuse to play before the page has been pressed, the
         page's Play button is tried; test-ui.py tries it with a refusal
         made up.)

music    A game of music videos on the big screen in Safari's engine, with
         test-ui.py's stand-in for YouTube's player (nothing is asked of
         YouTube): the stage with its strip under the picture, the player in
         its shape with nothing of the page's sharing any room with it, out
         of sight when the video is stopped at the time set, and the answer
         under it.

room     A room at the relay (test-ui.py's own, started here): the big
         screen is a Chrome tab; a phone in Safari's engine comes in by the
         room's address, in one step, and another by the letters typed on
         the page opened plainly. The first starts the game; its connection
         cut is found again without the big screen showing it gone, and
         with the relay out of reach it says that it is looking for the
         game.

party    A game for everyone at once with a time to place, the big screen
         and a small phone (375 x 553) both in Safari's engine, in a room at
         the tests' relay. How it is played is chosen on the waiting room's
         card, and the browser's own menus in Settings are as high as the
         buttons beside them. The trailer plays, as silent as it was left;
         when it has stopped the clock runs, on both. The rules opened on
         the phone, its turn, the answer with a card for each player, a
         face. The page loaded again, and the game gone on with, in its room
         with its phone. The end on both.

alone    A game alone on the big screen, begun by one press; the next trailer
         fetched while one plays, and begun at once; the game held from the
         bar, and by the keyboard. A phone that comes in, both in Safari's
         engine, is its remote control: the game held and gone on with, a film
         passed over and the game ended from its menu, and its way back when
         contact is lost for good. Then what is kept is cleared.

No sound is made: the clip's volume is set to nothing before anything plays
(the engine has no switch for it as Chrome has).

Same server and Chrome as test-ui.py (ports 8873 and 9373; the relay on a
free port). Needs Xcode's command line tools (swiftc). PM_SHOTS=<folder> keeps
the pages' snapshots.

    python3 premiar/tests/test-webkit.py [section ...]
"""
import asyncio
import base64
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pmtest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(HERE, '..', '..', 'cyklar', 'tests', 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


def shots_dir():
    return os.environ.get('PM_SHOTS') or tempfile.gettempdir()


class Webkit:
    """A page in Safari's engine that does what it is told: webkit-phone run
    with - for its script, asked over its pipes."""

    def __init__(self, proc, name):
        self.proc = proc
        self.name = name
        self.png = ''
        self.n = 0
        self.pending = {}
        self.lines = []
        self.ready = asyncio.Event()
        self.task = asyncio.ensure_future(self.pump())

    @classmethod
    async def open(cls, binary, url, size, name, store=None, relay=''):
        """The page at url; relay is the relay it is told that the site has (none, unless given)."""
        png = os.path.join(shots_dir(), 'webkit-' + name.replace(' ', '-') + '.png')
        proc = await asyncio.create_subprocess_exec(binary, url, '-', png, size, stdin=asyncio.subprocess.PIPE,
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                                                    env=dict(os.environ, KVOT_RELAY=relay))
        w = cls(proc, name)
        w.png = png
        await asyncio.wait_for(w.ready.wait(), 60)
        await w.until("document.readyState === 'complete' && typeof PM === 'object'", 20)
        w.errors = []
        if store:
            await w.run(f"localStorage.setItem('premiar.v1', {json.dumps(json.dumps(store))});")
            await w.again()
        else:
            await w.listen()
        return w

    async def listen(self):
        await self.run("PM.test.slipMs = 0; window.__errors = []; addEventListener('error', (e) => { if (e.message) window.__errors.push(String(e.message)); });"
                       "addEventListener('unhandledrejection', (e) => { window.__errors.push('rejected: ' + String(e.reason)); });")

    async def again(self):
        """The page loaded again. (What the test had set in it is gone; the errors it had are kept.)"""
        self.errors += await self.js("window.__errors || []")
        await self.run("window.__old = true; location.reload();")
        await asyncio.sleep(0.3)
        await self.until("!window.__old && document.readyState === 'complete' && typeof PM === 'object'", 20)
        await self.listen()

    async def pump(self):
        while True:
            raw = await self.proc.stdout.readline()
            if not raw:
                break
            line = raw.decode('utf-8', 'replace').rstrip()
            if line.startswith('VALUE '):
                _, i, *rest = line.split(' ', 2)
                fut = self.pending.pop(i, None)
                if fut and not fut.done():
                    fut.set_result(rest[0] if rest else 'null')
            elif line == 'READY':
                self.ready.set()
            else:
                self.lines.append(line)
                if line.startswith(('FAIL', 'TIMEOUT')):
                    print(f'   {self.name}:', line[:150])
        for fut in self.pending.values():
            if not fut.done():
                fut.set_exception(RuntimeError(f'{self.name}: the page is gone'))

    async def run(self, body, timeout=30):
        """The body of an async function, run in the page; what it gives back, as text."""
        self.n += 1
        i = str(self.n)
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        self.proc.stdin.write(f'EVAL {i} {base64.b64encode(body.encode("utf-8")).decode("ascii")}\n'.encode('ascii'))
        await self.proc.stdin.drain()
        r = await asyncio.wait_for(fut, timeout)
        if r.startswith('!'):
            raise RuntimeError(f'{self.name}: {r[1:300]}')
        return r

    async def js(self, expr, timeout=30):
        r = await self.run(f'const v = await ({expr}); return JSON.stringify(v === undefined ? null : v);', timeout)
        return json.loads(r)

    async def state(self):
        return await self.js('PM.inspect()')

    async def until(self, expr, timeout=8.0):
        end = time.monotonic() + timeout * T.PATIENCE
        while time.monotonic() < end:
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.1)
        return False

    async def click(self, selector):
        return await self.js(f"(e => e ? (e.click(), true) : false)(document.querySelector({json.dumps(selector)}))")

    async def fill(self, selector, text):
        """A field filled in, and the page told as a keyboard tells it."""
        return await self.js(f"(e => (e.value = {json.dumps(text)}, e.dispatchEvent(new Event('input', {{ bubbles: true }})), true))"
                             f"(document.querySelector({json.dumps(selector)}))")

    async def shown(self, selector):
        return await self.js(f"(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible')(document.querySelector({json.dumps(selector)}))")

    async def text(self, selector):
        return await self.js(f"(e => e ? e.textContent.trim() : null)(document.querySelector({json.dumps(selector)}))")

    async def on_screen(self, selectors):
        """Those of the elements that are not whole on the screen."""
        return await self.js(f"""{json.dumps(selectors)}.filter((s) => {{
          const e = document.querySelector(s);
          if (!e || !e.getClientRects().length) return true;
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          const r = e.getBoundingClientRect();
          return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
        }})""")

    async def shot(self, of=''):
        """A snapshot of the page: under the page's name, and kept under another when it says what it is of."""
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        for _ in range(50):
            if 'SHOT' in self.lines:
                self.lines.remove('SHOT')
                if of:
                    shutil.copy(self.png, self.png[:-4] + '-' + of + '.png')
                return
            await asyncio.sleep(0.1)

    async def ended(self, label):
        """What the page has to say at the end: its errors, and the texts it asked for that do not exist."""
        check(f'{label}: no errors in Safari\'s engine', self.errors + await self.js("window.__errors"), [])
        check(f'{label}: every text it asked for exists', await self.js("PM.test.missed"), [])

    async def quit(self):
        if self.proc.returncode is None:
            try:
                self.proc.stdin.write(b'QUIT\n')
                await self.proc.stdin.drain()
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()


# ── A phone in Safari's engine ────────────────────────────────────────────

async def phone():
    binary = build()
    br = await T.Browser().start()
    w = None
    try:
        tv = await T.big_screen(br, settings={'goal': 15, 'tickets': 2, 'doubtSec': 20})
        await T.add_local(tv, 'Bo')
        offer = await tv.js("PM.inspect().offer")
        w = await Webkit.open(binary, T.URL + '#j=' + offer, '390x664', 'safari phone')
        check('Safari\'s engine has what a phone needs', await w.js("[typeof RTCPeerConnection, typeof BroadcastChannel, PM.inspect().role]"), ['function', 'function', 'phone'])
        check('it shows its code', await w.until("PM.inspect().answer && PM.inspect().link", 20))
        await tv.js(f"PM.test.paste({json.dumps(await w.js('PM.inspect().link'))})")
        check('a channel opens between Safari\'s engine and Chrome', await w.until("PM.inspect().connected && PM.inspect().v", 25))
        await w.until("PM.inspect().screen === 'profile'", 10)
        check('the name field does not make Safari zoom', await w.js("parseFloat(getComputedStyle(document.getElementById('pm-ph-nameinput')).fontSize) >= 16"))
        await w.fill('#pm-ph-nameinput', 'Saga')
        await w.click('#pm-ph-ready')
        check('named, it waits', await w.until("PM.inspect().screen === 'wait'", 10))
        check('the waiting room holds its buttons', await w.on_screen(['#pm-ph-start', '#pm-ph-door', '#pm-ph-edit']), [])
        check('the big screen has the player', [[p['name'], p['kind']] for p in (await tv.state())['players']], [['Bo', 'local'], ['Saga', 'phone']])
        await w.click('#pm-ph-start')
        check('the game starts from the phone', await tv.until("PM.inspect().phase === 'watch'", 5))
        ids = {p['name']: p['id'] for p in (await tv.state())['players']}

        async def to_turn_of(want):
            for _ in range(20):
                s = await tv.state()
                if s['phase'] == 'watch' and s['cur']['who'] == ids[want] and not s['cur']['locked'] and len(next(p for p in s['players'] if p['id'] == ids[want])['line']) >= 2:
                    return True
                if s['phase'] == 'watch':
                    tt = await T.turn(tv)
                    if s['cur']['who'] == ids['Saga']:
                        await w.until(f"PM.inspect().v.film === {s['film']} && PM.inspect().v.phase === 'watch'", 5)
                        await w.click(f'#pm-ph-line .pm-slot[data-slot="{tt["right"]}"]')
                        await w.click('#pm-ph-lock')
                    else:
                        await T.place_here(tv, tt['right'])
                    await tv.until("PM.inspect().phase !== 'watch'", 5)
                elif s['phase'] == 'doubt':
                    await tv.click_on('#pm-reveal')
                    await tv.until("PM.inspect().phase === 'reveal'", 3)
                elif s['phase'] == 'reveal':
                    await tv.click_on('#pm-next')
                    await tv.until(f"PM.inspect().film !== {s['film']}", 3)
            return False

        check('the phone\'s turn comes', await to_turn_of('Saga'))
        t0 = await T.turn(tv)
        await w.until(f"PM.inspect().v.film === {t0['s']['film']} && PM.inspect().screen === 'play'", 5)
        check('it says so', await w.text('#pm-ph-playh'), 'Your turn')
        check('its turn holds its buttons', await w.on_screen(['#pm-ph-playh', '#pm-ph-year', '#pm-ph-swap', '#pm-ph-lock']), [])
        check('every place can be scrolled to', await w.on_screen([f'#pm-ph-line .pm-slot[data-slot="{i}"]' for i in range(len(t0['years']) + 1)]), [])
        check('nothing scrolls sideways', await w.js("document.documentElement.scrollWidth <= innerWidth + 1"))
        await w.click(f'#pm-ph-line .pm-slot[data-slot="{t0["right"]}"]')
        check('a place pointed at reaches the big screen', await tv.until(f"PM.inspect().cur.slot === {t0['right']}", 5))
        await w.fill('#pm-ph-year', str(t0['y']))
        check('and the year', await tv.until(f"PM.inspect().cur.year === {t0['y']}", 5))
        await w.shot()
        await w.click('#pm-ph-lock')
        check('the film is placed', await tv.until("PM.inspect().phase === 'doubt'", 5))
        await tv.click_on('#pm-reveal')
        check('right, and a ticket for the year', await w.until("PM.inspect().v.phase === 'reveal' && PM.inspect().v.cur.result.right && PM.inspect().v.cur.result.ticket", 5))
        check('the phone says so', [await w.text('#pm-ph-playh'), await w.text('#pm-ph-answer-year')], ['Right!', str(t0['y'])])
        check('the answer holds its button', await w.on_screen(['#pm-ph-answer', '#pm-ph-next']), [])
        await w.click('#pm-ph-next')
        check('on to the next film from the phone', await tv.until(f"PM.inspect().film === {t0['s']['film'] + 1}", 5))

        # the other player places wrong, and the phone doubts right
        check('the other player\'s turn comes', await to_turn_of('Bo'))
        t1 = await T.turn(tv)
        await T.place_here(tv, t1['wrong'])
        check('the phone is asked whether it doubts', await w.until("PM.inspect().v.phase === 'doubt' && PM.inspect().v.cur.mayDoubt", 5))
        check('doubting holds its buttons', await w.on_screen(['#pm-ph-playh', '#pm-ph-pass', '#pm-ph-doubt', '#pm-ph-clock']), [])
        await w.click(f'#pm-ph-line .pm-slot[data-slot="{t1["right"]}"]')
        await w.click('#pm-ph-doubt')
        check('the doubt brings the answer, and the film', await tv.until(f"PM.inspect().phase === 'reveal' && PM.inspect().cur.result.taker === {json.dumps(ids['Saga'])}", 5))
        check('the phone says so', await w.until("document.getElementById('pm-ph-playlead').textContent.includes('You doubted right')", 5))
        check('no errors at the big screen', tv.errors, [])
        await w.ended('the phone')
    finally:
        if w:
            await w.quit()
        await br.end()


# ── The big screen in Safari's engine ─────────────────────────────────────

async def screen():
    binary = build()
    br = await T.Browser().start()
    w = None
    try:
        w = await Webkit.open(binary, T.URL, '1280x800', 'safari screen', store={'lang': 'en', 'settings': {'goal': 5, 'tickets': 2, 'clip': 30}})
        await w.js(f"(PM.test.cards = {json.dumps(T.films())}, PM.test.noAsk = true, 1)")
        # no sound, whatever plays
        await w.js("(document.querySelectorAll('video').forEach((v) => { v.volume = 0; }), 1)")
        check('the big screen makes its code in Safari\'s engine', await w.until("PM.inspect().offer", 20))
        offer = await w.js("PM.inspect().offer")
        ph = await T.phone(br, 'Ada')
        await ph.go(T.URL + '#j=' + offer)
        await ph.until("PM.inspect().link", 15)
        await w.js(f"PM.test.paste({json.dumps(await ph.js('PM.inspect().link'))})")
        check('a Chrome phone gets in by its link', await ph.until("PM.inspect().connected && PM.inspect().v", 25))
        await T.named(ph, 'Ada')
        await w.fill('#pm-addplayer', 'Bo')
        await w.js("(document.getElementById('pm-addform').requestSubmit(), 1)")
        check('two players', [p['name'] for p in (await w.state())['players']], ['Ada', 'Bo'])
        check('the waiting room is whole on the screen', await w.on_screen(['#pm-qr', '#pm-plist li:last-child', '#pm-start']), [])
        await w.click('#pm-start')
        check('the game starts', await w.until("PM.inspect().phase === 'watch'", 5))
        await w.until("['playing', 'blocked'].includes(PM.inspect().video.state)", 15)
        if (await w.state())['video']['state'] == 'blocked':
            # the engine will not play sound unasked: with the sound off it may
            check('a trailer refused: the page says so, with a button', [await w.text('#pm-curtain-text'), await w.text('#pm-curtain-btn')],
                  ['The browser wants a press before it plays sound.', 'Play'])
            await w.click('#pm-mutebtn')
            await w.click('#pm-curtain-btn')
        check('the trailer plays', await w.until("PM.inspect().video.state === 'playing' && PM.inspect().video.time > 0.3", 15))
        await w.shot()
        s = await w.state()
        check('twelve of its twenty seconds before the answer', [round(s['video']['duration']), round(s['video']['limit'])], [20, 12])
        st = await w.js("(r => [r.width, r.height])(document.getElementById('pm-stage').getBoundingClientRect())")
        check('the picture has its shape and a fair size', [abs(st[0] / st[1] - 16 / 9) < 0.02, st[0] > 600], [True, True])
        check('the house is around the picture, and the curtain has parted', [await w.js(T.HOUSE), await w.until(T.DRAPES + " === 'parted'", 4)], [T.AROUND, True])
        check('the players, the line and its buttons are on the screen', await w.on_screen(['#pm-score .pm-score-row:last-child', '#pm-turn-head', '#pm-line .pm-slot', '#pm-endbtn']), [])
        check('nothing scrolls sideways', await w.js("document.documentElement.scrollWidth <= innerWidth + 1"))
        await w.js(T.TO_LIMIT)
        check('the trailer stops before its end', await w.until("PM.inspect().video.state === 'held'", 10))
        check('and the curtain is drawn over it', await w.until(T.DRAPES + " === 'drawn'", 4))
        s = await w.state()
        who = next(p for p in s['players'] if p['id'] == s['cur']['who'])
        years = [c['y'] for c in who['line']]
        right = sum(1 for x in years if x <= s['cur']['card']['y'])
        if who['kind'] == 'phone':
            await ph.until(f"PM.inspect().v.film === {s['film']}", 5)
            await ph.tap_on(f'#pm-ph-line .pm-slot[data-slot="{right}"]')
            await ph.tap_on('#pm-ph-lock')
        else:
            await w.click(f'#pm-line .pm-slot[data-slot="{right}"]')
            await w.click('#pm-lock')
        check('a film is placed', await w.until("PM.inspect().phase === 'doubt'", 5))
        # (for the test every press counts; here one on what has been there for less than a minute does not)
        await w.js("(PM.test.slipMs = 60000, 1)")
        await w.click('#pm-reveal')
        check('a press on what has just come up does nothing', (await w.state())['phase'], 'doubt')
        await w.js("(PM.test.slipMs = 0, 1)")
        await w.click('#pm-reveal')
        check('the answer', await w.until("PM.inspect().phase === 'reveal' && PM.inspect().cur.result.right", 5))
        check('is on the picture', [await w.text('#pm-answer-year'), await w.text('#pm-answer-title')], [str(s['cur']['card']['y']), f"Film {s['cur']['card']['y']}"])
        check('and the rest of the trailer plays', await w.until("PM.inspect().video.released && (PM.inspect().video.state === 'ended' || PM.inspect().video.time > 13)", 8))
        await w.shot()
        await w.click('#pm-next')
        check('the next trailer plays by itself', await w.until("PM.inspect().film === 2 && PM.inspect().video.state === 'playing'", 15))
        # the end is asked about by the page itself, not by a box of the browser's (which left Safari's full screen blank)
        await w.js("(PM.test.noAsk = false, window.__boxes = 0, window.confirm = () => { window.__boxes++; return true; }, 1)")
        await w.click('#pm-endbtn')
        check('End the game asks in the page, with its answers on the screen, and by no box of the browser\'s',
              [await w.until("document.getElementById('pm-ask').open", 5), await w.on_screen(['#pm-ask-no', '#pm-ask-yes']), await w.js("__boxes"), (await w.state())['phase'] != 'over'], [True, [], 0, True])
        check('the trailer plays on under the question', (await w.state())['video']['state'], 'playing')
        await w.shot()
        await w.click('#pm-ask-yes')
        check('the end', await w.until("PM.inspect().phase === 'over'", 5))
        check('with its buttons on the screen', await w.on_screen(['#pm-over-head', '#pm-again', '#pm-tolobby']), [])
        check('and paper thrown, falling', await w.js("(b => [b.childElementCount, getComputedStyle(b.firstElementChild).animationName])(document.getElementById('pm-confetti'))"), [44, 'pm-fall'])
        check('no errors on the phone', ph.errors, [])
        await w.ended('the big screen')
    finally:
        if w:
            await w.quit()
        await br.end()


async def music():
    binary = build()
    w = None
    try:
        w = await Webkit.open(binary, T.URL, '1280x800', 'safari music',
                              store={'lang': 'en', 'settings': {'what': 'music', 'goal': 5, 'tickets': 2, 'clip': 30}})
        await w.run(T.TUBE + '\nreturn "1";')
        await w.js(f"(PM.test.cards = {json.dumps(T.songs())}, PM.test.noAsk = true, PM.test.YT = window.__YT, 1)")
        await w.fill('#pm-addplayer', 'Bo')
        await w.js("(document.getElementById('pm-addform').requestSubmit(), 1)")
        check('the waiting room says it is a game of music videos, with the terms to read',
              [await w.text('#pm-setsum'), await w.js("!document.getElementById('pm-yt-terms').hidden && document.getElementById('pm-yt-terms').getClientRects().length > 0")],
              ['First to 5 songs · 2 tickets each · The best known', True])
        await w.click('#pm-start')
        check('a game of songs starts in Safari\'s engine', await w.until("PM.inspect().phase === 'watch'", 5))
        check('the video plays in the player', await w.until("PM.inspect().video.state === 'playing' && PM.inspect().video.kind === 'yt'", 10))
        r = await w.js("(r => [r.width, r.height])(document.querySelector('#pm-ytbox iframe').getBoundingClientRect())")
        check('the player has the shape of a screen and a fair size', [abs(r[0] / r[1] - 16 / 9) < 0.02, r[0] > 600], [True, True])
        check('it is seen, with nothing lying on it', [await w.js(T.PLAYER_SEEN), await w.js(T.ON_TOP)], [True, 'the player'])
        check('the stage is dressed for music, its house around it, and nothing of the page\'s shares any room with the player',
              [await w.js("document.documentElement.dataset.pmWhat"), await w.js(T.HOUSE), await w.js(T.DRAPES), await w.js(T.ON_PLAYER)], ['music', T.AROUND, 'away', []])
        check('the page\'s buttons are under it', await w.js(T.OVERLAP + "('#pm-ctl', '#pm-ytbox iframe')"), False)
        check('the stage, the line and its buttons are on the screen', await w.on_screen(['#pm-stage', '#pm-playbtn', '#pm-turn-head', '#pm-line .pm-slot', '#pm-endbtn']), [])
        check('nothing scrolls sideways', await w.js("document.documentElement.scrollWidth <= innerWidth + 1"))
        await w.shot()
        await w.js("(__yt.players[0].t = 29.7, 1)")
        check('the video stops at the time set, the player out of sight', [await w.until("PM.inspect().video.state === 'held'", 5), await w.js(T.PLAYER_SEEN),
              await w.text('#pm-curtain-text')], [True, False, 'Where does it belong?'])
        s = await w.state()
        years = [c['y'] for c in s['players'][0]['line']]
        right = sum(1 for x in years if x <= s['cur']['card']['y'])
        await w.click(f'#pm-line .pm-slot[data-slot="{right}"]')
        await w.click('#pm-lock')
        check('the song is placed, and the answer says who sings', [await w.until("PM.inspect().phase === 'reveal'", 5), await w.text('#pm-answer-year'), await w.text('#pm-answer-sv')],
              [True, str(s['cur']['card']['y']), f"Singer {int(s['cur']['card']['id'][2:])}"])
        check('the video plays on, in sight', [await w.until("PM.inspect().video.state === 'playing'", 5), await w.js(T.PLAYER_SEEN)], [True, True])
        check('the answer is under the player, beside the buttons', [await w.js(T.OVERLAP + "('#pm-answer', '#pm-ytbox iframe')"),
              await w.js(T.OVERLAP + "('#pm-answer', '#pm-ctl')"), await w.on_screen(['#pm-answer', '#pm-ctl', '#pm-next'])], [False, False, []])
        check('with the answer shown, nothing is on the player', await w.js(T.ON_PLAYER), [])
        await w.shot()
        await w.click('#pm-next')
        check('the next song plays by itself', await w.until("PM.inspect().film === 2 && PM.inspect().video.state === 'playing'", 10))
        await w.ended('the big screen, music')
    finally:
        if w:
            await w.quit()


# ── A room at the relay, phones in Safari's engine ────────────────────────

async def room():
    binary = build()
    relay = T.Relay()
    await relay.start()
    br = await T.Browser(relay=relay.address).start()
    w = w2 = None
    back = "PM.test.ph().relay.ws !== window.__ws && PM.inspect().relay === 'open' && PM.inspect().connected && !PM.inspect().away"
    try:
        tv = await T.big_screen(br, settings={'goal': 15, 'tickets': 2, 'doubtSec': 20})
        code = (await tv.state())['room']
        w = await Webkit.open(binary, T.URL + '#r=' + code, '390x664', 'safari phone by the code', relay=relay.address)
        check('a phone in Safari\'s engine that opens the room\'s address is in, in one step',
              [await w.until("PM.inspect().connected && PM.inspect().v", 20), await w.js("[PM.inspect().role, PM.inspect().relay, PM.inspect().code, PM.inspect().answer]")], [True, ['phone', 'open', code, '']])
        await w.until("PM.inspect().screen === 'profile'", 10)
        await w.fill('#pm-ph-nameinput', 'Saga')
        await w.click('#pm-ph-ready')
        check('named, it waits', await w.until("PM.inspect().screen === 'wait'", 10))
        # another, by the letters typed on the page opened plainly
        w2 = await Webkit.open(binary, T.URL, '390x664', 'safari phone types the code', relay=relay.address)
        check('the page opened plainly on a phone has the field for a game\'s code first, in letters that do not make Safari zoom', await w2.js(
            "[PM.inspect().role, !document.getElementById('pm-codeform').hidden, document.getElementById('pm-codeform').getBoundingClientRect().bottom <= document.getElementById('pm-join').getBoundingClientRect().top + 1,"
            " parseFloat(getComputedStyle(document.getElementById('pm-code')).fontSize) >= 16]"), ['tv', True, True, True])
        await w2.shot()
        await w2.fill('#pm-code', code.lower())
        await w2.click('#pm-codego')
        check('the letters typed there: in', await w2.until("typeof PM === 'object' && PM.inspect().role === 'phone' && PM.inspect().connected && !!PM.inspect().v", 20))
        await w2.until("PM.inspect().screen === 'profile'", 10)
        await w2.fill('#pm-ph-nameinput', 'Sven')
        await w2.click('#pm-ph-ready')
        check('two phones in Safari\'s engine in the room', await tv.until("PM.inspect().players.map(p => p.name).join() === 'Saga,Sven'", 8))
        # its door: the room's code, on the screen
        await w.click('#pm-ph-door')
        await w.until("PM.inspect().door.open", 5)
        check('Let a player in shows the room\'s code and letters, whole on the screen', [(await w.state())['door']['room'], await w.on_screen(['#pm-door-qr', '#pm-door-code', '#pm-door [data-close]'])], [code, []])
        await w.click('#pm-door [data-close]')
        # the game, started from the phone
        await w.click('#pm-ph-start')
        check('the game starts from the phone', await tv.until("PM.inspect().phase === 'watch'", 5))
        await w.until("PM.inspect().screen === 'play'", 5)
        await tv.js(T.WATCH)
        await w.run("window.__ws = PM.test.ph().relay.ws; window.__ws.close();")
        check('its connection cut during the game: back by itself', await w.until(back, 15))
        await asyncio.sleep(0.3)
        check('the big screen never showed it out of contact', [await tv.js("__away"), (await w.state())['screen'], all(p['online'] for p in (await tv.state())['players'])], [[], 'play', True])
        await w.ended('the phone by the code')
        # the relay out of reach
        relay.stop()
        check('the relay out of reach: the phone says that it is looking for the game, over what it shows', [await w.until("PM.inspect().away", 15), await w.text('#pm-ph-awaytext')], [True, 'No contact with the game. Trying again…'])
        await asyncio.sleep(1.0)
        check('which covers what the phone shows', await w.js("((r, b) => Math.abs(r.width - b.width) < 1 && Math.abs(r.height - b.height) < 1)(document.getElementById('pm-ph-away').getBoundingClientRect(), document.getElementById('pm-ph-body').getBoundingClientRect())"))
        await w.shot()
        check('no errors (the big screen)', tv.errors, [])
    finally:
        for x in (w, w2):
            if x:
                await x.quit()
        await br.end()
        relay.stop()


# ── Everyone at once, against the clock, and a game gone on with ──────────

async def party():
    binary = build()
    relay = T.Relay()
    await relay.start()
    w = ph = None
    try:
        # the sound was turned down to nothing at the last visit: the page itself keeps this one silent
        w = await Webkit.open(binary, T.URL, '1280x800', 'safari party', relay=relay.address,
                              store={'lang': 'en', 'volume': 0, 'settings': {'way': 'all', 'goal': 5, 'tickets': 2, 'placeSec': 15, 'clip': 30}})
        await w.js(f"(PM.test.cards = {json.dumps(T.films())}, PM.test.noAsk = true, 1)")
        await w.js("(navigator.clipboard ? Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async (s) => { window.__copied = s; } }) : 0, 1)")
        check('a room in Safari\'s engine', await w.until("PM.inspect().relay === 'open' && PM.inspect().room", 15))
        code = (await w.state())['room']
        await w.fill('#pm-addplayer', 'Bo')
        await w.js("(document.getElementById('pm-addform').requestSubmit(), 1)")
        ph = await Webkit.open(binary, T.URL + '#r=' + code, '375x553', 'safari small phone', relay=relay.address)
        await ph.until("PM.inspect().screen === 'profile'", 20)
        await ph.fill('#pm-ph-nameinput', 'Saga')
        await ph.click('#pm-ph-ready')
        check('a player at the screen and one on a phone', await w.until("PM.inspect().players.map((p) => p.name).join() === 'Bo,Saga'", 10))
        check('how it is played is chosen on the waiting room\'s card', [await w.js("document.querySelector('#pm-pick-way input:checked').value"), await w.on_screen(['#pm-pick-what', '#pm-pick-way', '#pm-start'])], ['all', []])

        # the settings: the browser's own menus, and all of it within reach
        await w.click('#pm-setbtn')
        check('the settings', [await w.js("document.getElementById('pm-settings').open"), await w.on_screen(['#pm-set-way', '#pm-set-place', '#pm-set-years select', '#pm-set-clip', '#pm-set-lang', '#pm-settings [data-close]'])], [True, []])
        check('the browser\'s menus are as high as the buttons beside them', await w.js("[...document.querySelectorAll('#pm-set-years select, #pm-set-pool label')].map((e) => Math.round(e.getBoundingClientRect().height))"), [40, 40, 40, 40])
        check('nothing in them is wider than the window they are in', await w.js("""(() => { const d = document.getElementById('pm-settings'), b = d.getBoundingClientRect();
          return [...d.querySelectorAll('fieldset, label, select, button, p')].filter((e) => e.getClientRects().length && (e.getBoundingClientRect().right > b.right + 1 || e.getBoundingClientRect().left < b.left - 1)).map((e) => e.id || e.textContent.trim()); })()"""), [])
        await w.js("document.querySelector('#pm-settings .pm-dialog-body').scrollTop = 0")
        await w.shot('settings')
        await w.click('#pm-settings [data-close]')

        # everyone at once
        await w.click('#pm-start')
        check('everyone has the film to place', await w.until("PM.inspect().phase === 'watch' && PM.inspect().cur.picks.length === 2", 5))
        check('the trailer plays by itself, silent as it was left, and the button and the slider say so',
              [await w.until("PM.inspect().video.state === 'playing' && PM.inspect().video.time > 0.2", 15), await w.js(T.LOUD)], [True, [0, 0, True, '0', 'true']])
        check('the slider is there, for on a computer the page can set how loud it is', await w.on_screen(['#pm-vol', '#pm-mutebtn']), [])
        check('the clock is there, and stands still while the trailer plays', [await w.js(T.CLOCK), await w.js(T.CLOCK_SAYS), await T.stands(w)], [['place', 15000, False], [True, '15', 'The time left to place it', 'false'], True])
        check('the phone has the film too', [await ph.until("PM.inspect().v.phase === 'watch' && PM.inspect().screen === 'play'", 5), await ph.text('#pm-ph-playh')], [True, 'Everyone’s turn'])
        # the rules, on the phone, while it plays
        await ph.click('#pm-ph-helpbtn')
        check('the rules open on the phone, and can be closed', [await ph.js("document.getElementById('pm-help').open"), await ph.on_screen(['#pm-help [data-close]'])], [True, []])
        await ph.click('#pm-help [data-close]')
        await w.js(T.TO_LIMIT)
        check('the picture has stopped, and it runs on both', [await w.until("PM.inspect().clock.runs && PM.inspect().clock.left < 14500", 10), await ph.until("PM.inspect().clock === 'place' && Number(document.querySelector('#pm-ph-clock .pm-clock-secs').textContent) < 15", 5)], [True, True])
        await w.js(T.ENOUGH)
        ids = {p['name']: p['id'] for p in (await w.state())['players']}
        ts, tb = await T.turn(w, ids['Saga']), await T.turn(w, ids['Bo'])
        check('the small phone holds what the turn needs, with the clock', await ph.on_screen(['#pm-ph-playh', '#pm-ph-clock', '#pm-ph-year', '#pm-ph-lock']), [])
        check('and every place can be scrolled to', await ph.on_screen([f'#pm-ph-line .pm-slot[data-slot="{i}"]' for i in range(len(ts['years']) + 1)]), [])
        check('nothing scrolls sideways', [await p.js("document.documentElement.scrollWidth <= innerWidth + 1") for p in (w, ph)], [True, True])
        await ph.click(f'#pm-ph-line .pm-slot[data-slot="{ts["right"]}"]')
        await ph.shot('turn')
        await w.shot('turn')
        await ph.click('#pm-ph-lock')
        check('placed on the phone, and ticked on the big screen', await w.until("!!document.querySelector('#pm-score .pm-score-tick')", 5))
        await w.click(f'#pm-line .pm-slot[data-slot="{tb["wrong"]}"]')
        await w.click('#pm-lock')
        check('when all have placed, the answer: a card for each', [await w.until("PM.inspect().phase === 'reveal'", 5), sorted(c[:2] for c in await w.js(T.CARDS))], [True, [['Bo', 'wrong'], ['Saga', 'right']]])
        check('the cards and the buttons are on the screen', await w.on_screen(['#pm-everyone .pm-every:last-child', '#pm-next']), [])
        await w.shot('answer')
        check('the phone says so', [await ph.until("PM.inspect().v.phase === 'reveal'", 5), await ph.text('#pm-ph-playh')], [True, 'Right!'])
        # a face
        await ph.click('#pm-ph-react button:nth-child(1)')
        check('a face pressed on the phone is on the big screen, by the name', await w.until("(e => !!e && e.closest('.pm-score-row').querySelector('.pm-score-name').textContent === 'Saga')(document.querySelector('#pm-score .pm-react'))", 5))
        check('and gone after a moment', await w.until("!document.querySelector('#pm-score .pm-react')", 6))

        # loaded again in the middle of it
        await w.click('#pm-next')
        await w.until("PM.inspect().phase === 'watch' && PM.inspect().film === 2", 5)
        await w.until("PM.inspect().video.state === 'playing'", 15)
        was = await w.js(T.SAME)
        check('the browser is not made to ask before a kept game is left', await w.js(T.ASKS), False)
        await w.again()
        check('loaded again: the page asks whether to go on, with the keyboard on "Go on"', [await w.until("document.getElementById('pm-back').open", 8), await w.js("document.activeElement.id"), await w.on_screen(['#pm-back-text', '#pm-back-list li:last-child', '#pm-back-go', '#pm-back-new'])],
              [True, 'pm-back-go', []])
        await w.shot('asks')
        await w.click('#pm-back-go')
        check('the game is as it was', [await w.until("PM.inspect().phase === 'watch'", 5), await w.js(T.SAME) == was], [True, True])
        check('in its room, with the phone back by itself', [await w.until("PM.inspect().relay === 'open'", 8), (await w.state())['room'], await ph.until("PM.inspect().connected && !PM.inspect().away", 12)], [True, code, True])
        check('and the trailer plays, silent still', [await w.until("PM.inspect().video.state === 'playing'", 15), await w.js(T.LOUD)], [True, [0, 0, True, '0', 'true']])

        # the end
        await w.js("(PM.test.noAsk = true, 1)")
        check('played to its end', await w.js(T.PLAY + '(12, true)'), 'over')
        check('the end, with its buttons on the screen', [await w.until("document.getElementById('pm-over').getClientRects().length > 0", 5), await w.on_screen(['#pm-over-head', '#pm-over-pick', '#pm-again', '#pm-tolobby'])], [True, []])
        await w.js("(document.getElementById('pm-over-shown').click(), 1)")
        shown = await w.js(T.SHOWN)
        check('what was shown: every film, with its year', [len(shown) == len((await w.state())['log']), all(r[1] == f'Film {r[0]}' for r in shown), await w.shown('#pm-over-list')], [True, True, False])
        await w.shot('shown')
        check('the phone\'s own end: its films, and what its player did', [await ph.until("PM.inspect().screen === 'over'", 5), await ph.js("document.querySelectorAll('#pm-ph-overline .pm-card-year').length") == len(next(p for p in (await w.state())['players'] if p['name'] == 'Saga')['line']),
              await ph.on_screen(['#pm-ph-overh', '#pm-ph-overreact', '#pm-ph-overline .pm-card-film:last-child'])], [True, True, []])
        await ph.shot()
        await w.ended('the big screen')
        await ph.ended('the phone')
    finally:
        for x in (w, ph):
            if x:
                await x.quit()
        relay.stop()


# ── A game alone, held, and a phone as its remote control ─────────────────

async def alone():
    binary = build()
    relay = T.Relay()
    await relay.start()
    w = ph = None
    try:
        # (as silent as it was left)
        w = await Webkit.open(binary, T.URL, '1280x800', 'safari alone', relay=relay.address, store={'lang': 'en', 'volume': 0, 'settings': {'way': 'turns', 'goal': 10, 'tickets': 2, 'clip': 60}})
        await w.js(f"(PM.test.cards = {json.dumps(T.own_addresses())}, PM.test.holdClock = true, 1)")
        await w.until("PM.inspect().relay === 'open' && PM.inspect().room", 15)
        code = (await w.state())['room']
        check('the waiting room with nobody in it offers a game alone', await w.on_screen(['#pm-alone', '#pm-start']), [])
        await w.shot('waiting')
        await w.click('#pm-alone')
        check('one press, and a trailer plays', await w.until("PM.inspect().phase === 'watch' && PM.inspect().video.state === 'playing' && PM.inspect().video.time > 0.2", 15))
        check('silent as it was left', await w.js(T.LOUD), [0, 0, True, '0', 'true'])
        check('for a line of one\'s own', [(await w.state())['settings']['way'], await w.text('#pm-turn-head')], ['team', 'Your line'])
        check('the next trailer is fetched meanwhile, unseen and unheard', [await w.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 15), await w.js("((v) => [v.paused, v.muted, v.getClientRects().length])(document.getElementById('pm-video-next'))")], [True, [True, True, 0]])
        pre = (await w.state())['video']['pre']
        check('and is the one that is drawn, and plays', [await T.next_film(w), (await w.state())['cur']['card']['id'] == pre, await w.until("PM.inspect().video.state === 'playing'", 10)], [True, True, True])

        # held
        await w.click('#pm-pausebtn')
        check('held from the bar', [await w.until("PM.inspect().paused && PM.inspect().video.state === 'paused'", 5), await w.js("document.getElementById('pm-paused').open"), await w.on_screen(['#pm-goon']), await w.js('document.activeElement.id')], [True, True, [], 'pm-goon'])
        at = (await w.state())['video']['time']
        check('the picture stands still', await w.js(T.LATER.format('PM.inspect().video.time')), at)
        await w.shot('held')
        await w.click('#pm-goon')
        check('and plays on', await w.until(f"!PM.inspect().paused && PM.inspect().video.state === 'playing' && PM.inspect().video.time > {at}", 8))

        # a phone comes in
        ph = await Webkit.open(binary, T.URL + '#r=' + code, '390x664', 'safari remote control', relay=relay.address)
        await ph.until("PM.inspect().screen === 'profile'", 20)
        await ph.fill('#pm-ph-nameinput', 'Saga')
        await ph.click('#pm-ph-ready')
        check('a phone comes in, and is the remote control', [await w.until("PM.inspect().players.length === 2", 10), await ph.until("PM.inspect().screen === 'play' && PM.inspect().vip", 8)], [True, True])
        await ph.click('#pm-ph-menubtn')
        check('its menu, with every button of it within reach', [await ph.until("document.getElementById('pm-ph-menu').open", 3), await ph.on_screen(['#pm-ph-r-' + k for k in ('pause', 'again', 'quiet', 'mute', 'loud', 'skip', 'end')])], [True, []])
        await ph.shot('menu')
        await ph.click('#pm-ph-r-pause')
        check('held from the phone, which says so', [await w.until("PM.inspect().paused", 5), await ph.until("PM.inspect().paused && !document.getElementById('pm-ph-paused').hidden", 5), await ph.on_screen(['#pm-ph-goon'])], [True, True, []])
        await ph.shot('held')
        # contact lost for good meanwhile
        await ph.run("PM.test.ph().relay.onGone('gone');")
        check('contact lost for good in the pause: the way back is there', [await ph.until("PM.inspect().screen === 'lost'", 5), await ph.on_screen(['#pm-ph-retry']), await ph.shown('#pm-ph-paused')], [True, [], False])
        await ph.run("setTimeout(() => document.getElementById('pm-ph-retry').click(), 50);")
        check('and leads back', await ph.until("typeof PM === 'object' && PM.inspect().connected && PM.inspect().screen === 'play' && PM.inspect().paused", 20))
        await ph.listen()
        await ph.click('#pm-ph-goon')
        check('gone on with from the phone', await w.until("!PM.inspect().paused && PM.inspect().video.state === 'playing'", 8))
        was = (await w.state())['cur']['card']['id']
        await ph.click('#pm-ph-menubtn')
        await ph.click('#pm-ph-r-skip')
        await ph.until("!document.getElementById('pm-ph-menuask').hidden", 5)
        check('a film is passed over after a question', [await ph.text('#pm-ph-askh'), await ph.on_screen(['#pm-ph-ask-no', '#pm-ph-ask-yes'])], ['Skip this film?', []])
        await ph.click('#pm-ph-ask-yes')
        check('another plays', await w.until(f"PM.inspect().cur.card.id !== {json.dumps(was)} && PM.inspect().video.state === 'playing'", 10))
        await ph.until("!document.querySelector('dialog[open]')", 3)
        await ph.click('#pm-ph-menubtn')
        await ph.click('#pm-ph-r-end')
        await ph.until("!document.getElementById('pm-ph-menuask').hidden", 5)
        await ph.click('#pm-ph-ask-yes')
        check('ended from the phone', [await w.until("PM.inspect().phase === 'over'", 5), await ph.until("PM.inspect().screen === 'over'", 5)], [True, True])

        # what is kept, cleared
        await w.click('#pm-tolobby')
        check('the waiting room, with the two who have played together', [await w.until("PM.inspect().phase === 'lobby'", 5), (await w.state())['settings']['way'], len((await w.state())['players'])], [True, 'team', 2])
        await w.click('#pm-setbtn')
        await w.click('#pm-clearbtn')
        check('clearing asks first', [await w.until("document.getElementById('pm-clearask').open", 3), await w.on_screen(['#pm-clear-no', '#pm-clear-yes'])], [True, []])
        await w.shot('clearing')
        await w.click('#pm-clear-yes')
        check('and nothing is kept, the sound as low as it was', [await w.js("Object.keys(localStorage).filter((k) => k.startsWith('premiar'))"), (await w.state())['video']['volume']], [[], 0])
        await w.ended('the big screen')
        await ph.ended('the phone')
    finally:
        for x in (w, ph):
            if x:
                await x.quit()
        relay.stop()


async def main():
    which = sys.argv[1:] or ['phone', 'screen', 'music', 'room', 'party', 'alone']
    for name in which:
        print(f'\n== {name}')
        try:
            await globals()[name]()
        except Exception as e:
            traceback.print_exc()
            check(f'{name} ran to its end', repr(e)[:200], None)
        check(f'{name}: no Chrome page asked for a text that does not exist', T.missed[:], [])
        T.missed.clear()
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        print('failed:\n  ' + '\n  '.join(T.failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
