#!/usr/bin/env python3
"""cyklar.html in Safari's engine, on macOS.

A page in Safari's engine is a WKWebView (webkit-phone.swift, built here
with swiftc). Nine sections:

guest    The big screen and two phones are Chrome tabs, as in test-ui.py;
         the third phone is in Safari's engine and plays by itself
         (autoplay.js), and so do the two Chrome phones. The Safari phone
         joins as a phone does: the big screen's camera is shown its code.
         They then play a match of three rounds over a WebRTC channel
         between the two browsers. Checked: Safari's engine has what the
         phone needs, the channel opens, the match ends, every phone did
         its part (cards, lines, votes), the lines drawn in WebKit reached
         the big screen, and no page reported an error.

pocket   With phones only: a phone in Safari's engine runs the game. It
         lets a Chrome phone in and then a second phone in Safari's engine,
         each through a code on its screen and its camera (a canvas
         standing in for one, read with jsQR as Safari has no reader of its
         own), and the three play a match that the Safari phone starts and
         moves on: Safari's engine offering the channels, and a channel
         from Safari to Safari.

screen   The big screen in Safari's engine: its camera, read with jsQR,
         lets a Chrome phone in; and so does the phone's link, pasted.

room     A room at the relay (test-ui.py's own, started here): the big
         screen is a Chrome tab; a phone in Safari's engine comes in by the
         room's address, in one step, and another by the letters typed on
         the start screen. A connection cut is found again, and with the
         relay out of reach the phone says that it is looking for the game.

line     One line a turn: the big screen and two phones are Chrome tabs, a
         third phone is in Safari's engine, all in a room at the relay. On
         its turn the phone in Safari's engine shows what one line is, a
         tap there leaves nothing and costs no turn, a line reaches the
         big screen while the finger is down, and the finger lifted ends
         the turn.

kept     The big screen in Safari's engine, with a room at the relay and
         three phones in Chrome. Enter starts the game; its page is loaded
         again in the middle of a turn, asks whether to go on, and the
         phones come back by themselves. A phone is lost, and the game
         stands still until it is back. The picture is drawn once more
         before the votes, and a player's lines stand out. At the end: what
         stood out, the pictures, one of them large, and the arrow keys,
         with which one goes from one to the next. And the sounds, each as
         loud and as long as it should be.

first    A phone in Safari's engine is the first one in, at a big screen in
         Chrome: it does what the buttons there do, shows a face that the
         big screen shows, has the picture drawn once more, sees the lines
         of whoever it chooses, changes its vote, and at the end has the
         pictures, large and to be saved.

practice Practice in Safari's engine alone, played to its end, and the card
         of a phone on its side.

random   An evening at random (test-random.py), two of its phones in
         Safari's engine.

Nothing is heard. Safari's engine has no mute, and takes what a test runs in
the page for a press: so every page is given, before its first press, a way
out for sound that leads nowhere (NOWHERE in test-ui.py).

Same server and Chrome as test-ui.py (ports 8872 and 9372; the relay on
8972). Needs Xcode's command line tools (swiftc). CY_SHOTS=<folder> keeps
the pages' snapshots.

    python3 cyklar/tests/test-webkit.py [section ...]
"""
import asyncio
import base64
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('cytest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(HERE, 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


class Webkit:
    """A page in Safari's engine that does what it is told: webkit-phone run
    with - for its script, asked over its pipes."""

    def __init__(self, proc, name):
        self.proc = proc
        self.name = name
        self.n = 0
        self.pending = {}
        self.lines = []
        self.before = []
        self.ready = asyncio.Event()
        self.task = asyncio.ensure_future(self.pump())

    @classmethod
    async def open(cls, binary, url, png, size, name, store=None, relay=''):
        """The page at url. With store, what the game keeps on the device
        (the language, the settings) is put there first, and the page then
        opened anew: as a device that has been here before. relay is the
        relay the page is told that the site has (none, unless given)."""
        proc = await asyncio.create_subprocess_exec(binary, url, '-', png, size, stdin=asyncio.subprocess.PIPE,
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                                                    env=dict(os.environ, KVOT_RELAY=relay))
        w = cls(proc, name)
        await asyncio.wait_for(w.ready.wait(), 60)
        await w.until("document.readyState === 'complete' && typeof CY === 'object'", 20)
        if store:
            await w.run(f"localStorage.setItem('cyklar.v1', {json.dumps(json.dumps(store))}); window.__old = true; location.reload();")
            await asyncio.sleep(0.3)
            await w.until("!window.__old && document.readyState === 'complete' && typeof CY === 'object'", 20)
        await w.loaded()
        return w

    async def loaded(self):
        """The page has just been loaded: nothing of it is to be heard, and its errors are kept for the end."""
        if await self.js(T.NOWHERE) != 1:
            raise RuntimeError(f'{self.name}: the page could not be made silent')
        await self.run("window.__errors = []; addEventListener('error', (e) => { window.__errors.push(String(e.message)); });"
                       "addEventListener('unhandledrejection', (e) => { window.__errors.push('rejected: ' + String(e.reason)); });")

    async def reload(self):
        """The page loaded again, on the same device."""
        self.before += await self.js('window.__errors')
        await self.run('window.__old = true; location.reload();')
        ok = await self.until("!window.__old && document.readyState === 'complete' && typeof CY === 'object'", 20)
        await self.loaded()
        return ok

    async def errors(self):
        """All the page's errors, those before it was loaded again too."""
        return self.before + await self.js('window.__errors || []')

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
                if line.startswith(('LOG ', 'FAIL', 'TIMEOUT')):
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

    async def state(self):
        return await self.js('CY.inspect()')

    async def key(self, key):
        """A key, as it comes to the page: at whatever has the keyboard, or at none."""
        if key in ('Enter', ' '):
            await self.until(T.SEEN, 2)
        return await self.js(f"((document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', {{ key: {json.dumps(key)}, bubbles: true, cancelable: true }})), 1)")

    async def click(self, selector):
        if selector in T.ENDS:   # (as a person presses it, who has seen the step)
            await self.until(T.SEEN, 2)
        return await self.js(f"(e => e ? (e.click(), true) : false)(document.querySelector({json.dumps(selector)}))")

    async def fill(self, selector, text):
        return await self.js(f"(e => (e.value = {json.dumps(text)}, true))(document.querySelector({json.dumps(selector)}))")

    async def shot(self):
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        for _ in range(50):
            if 'SHOT' in self.lines:
                self.lines.remove('SHOT')
                return
            await asyncio.sleep(0.1)

    async def quit(self):
        if self.proc.returncode is None:
            try:
                self.proc.stdin.write(b'QUIT\n')
                await self.proc.stdin.drain()
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()


def shots_dir():
    return os.environ.get('CY_SHOTS') or tempfile.gettempdir()


async def name_wk(w, name):
    """The player in Safari's engine says who they are."""
    await w.until("CY.inspect().screen === 'profile'", 10)
    await w.fill('#cy-ph-nameinput', name)
    await w.click('#cy-ph-ready')
    return await w.until("CY.inspect().screen === 'wait'", 10)


# ── With phones only: Safari's engine runs the game ──────────────────────────

async def pocket():
    binary = build()
    with open(os.path.join(HERE, 'autoplay.js'), encoding='utf-8') as f:
        auto_src = f.read()
    br = T.Browser()
    await br.start()
    host = guest = None
    try:
        host = await Webkit.open(binary, T.URL, os.path.join(shots_dir(), 'webkit-host.png'), '390x664', 'Safari (runs the game)',
                                 store={'lang': 'en', 'settings': {'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''}})
        check("a phone in Safari's engine that opens the page plainly is asked what it is to be", await host.js("[CY.inspect().role, CY.inspect().screen]"), ['choose', 'start'])
        check('... it has WebRTC, dialogs and channels between tabs, and no reader of codes of its own', await host.js(
            "[typeof RTCPeerConnection, typeof HTMLDialogElement, typeof BroadcastChannel, typeof BarcodeDetector]"), ['function', 'function', 'function', 'undefined'])
        await host.click('#cy-ph-pocket')
        await host.until("CY.inspect().screen === 'profile'", 10)
        await host.click('#cy-ph-back')
        check('a game started there and left again before a name is given: the start page, and no game is left', (await host.until(T.AT_START, 10), await host.js(T.NONE_LEFT)), (True, ['#start', False, None]))
        await host.loaded()
        await host.run(T.CAMERA)
        await host.click('#cy-ph-pocket')
        check('Start a game on this phone: it runs a game and is in it', await host.until("CY.inspect().role === 'pocket' && CY.inspect().connected", 10), True)
        check('... named, it waits for the others', (await name_wk(host, 'Sara'), await host.js("document.getElementById('cy-ph-waittext').textContent")),
              (True, 'Let the others in: at least 3 players are needed.'))
        await host.click('#cy-ph-door')
        check('Let a player in: a code from the game, and the camera on', (
            await host.until("CY.inspect().door.open && CY.inspect().door.url", 15), await host.until("CY.inspect().door.cam === 'on'", 15),
            await host.js("document.getElementById('cy-door').open")), (True, True, True))
        url = await host.js("CY.inspect().door.url")
        # a Chrome phone scans it, and shows its own code to the Safari phone's camera
        ada = await T.phone(br, 'Ada')
        await ada.go(T.URL + '#j=' + url.split('#j=')[1])
        await ada.until("CY.inspect().answer", 15)
        await host.js(f"__cam.show({json.dumps(await ada.js('CY.inspect().answer'))})")
        check("a Chrome phone's code, shown to the camera of the phone in Safari's engine: in contact (Safari offers the channel)",
              await ada.until("CY.inspect().connected && CY.inspect().v", 40), True)
        check('... read with jsQR', await host.js("typeof jsQR"), 'function')
        await host.js("__cam.show(null)")
        await T.named(ada, 'Ada')
        check('... the phone that let it in has a new code for the next', await host.until(f"CY.inspect().door.url && CY.inspect().door.url !== {json.dumps(url)}", 15), True)
        url2 = await host.js("CY.inspect().door.url")
        # a second phone in Safari's engine
        guest = await Webkit.open(binary, T.URL + '#j=' + url2.split('#j=')[1], os.path.join(shots_dir(), 'webkit-guest.png'), '390x664', 'Safari (joins)')
        check("a second phone in Safari's engine scans the next code, and is told to show its own to that phone", (
            await guest.until("CY.inspect().answer", 30), await guest.js("document.getElementById('cy-ph-connlead').textContent")),
            (True, 'Show this code to the phone whose code you scanned.'))
        await host.js(f"__cam.show({json.dumps(await guest.js('CY.inspect().answer'))})")
        check("... shown to the first one's camera: in contact, Safari to Safari", await guest.until("CY.inspect().connected && CY.inspect().v", 40), True)
        await host.js("__cam.show(null)")
        await name_wk(guest, 'Sven')
        check('three in: one in Chrome and two in Safari’s engine', await host.until(
            "CY.inspect().tv.players.map(p => p.name).join() === 'Sara,Ada,Sven'", 10), True)
        await host.click('#cy-door [data-close]')
        check('the code put away: the camera goes off', await host.until("!CY.inspect().door.open && CY.inspect().door.cam === 'off'", 5), True)
        await host.shot()
        # the match: every phone plays by itself; the Safari phone that runs the game starts it and moves it on
        check('the phone that runs the game can start it', await host.until("!document.getElementById('cy-ph-start').disabled", 5), True)
        await host.click('#cy-ph-start')
        await host.until("CY.inspect().tv.phase === 'reveal'", 10)
        plays = [asyncio.ensure_future(w.run(auto_src, 300)) for w in (host, guest)]
        await ada.call('Runtime.evaluate', {'expression': f"(async () => {{ {auto_src} }})().then(r => {{ window.__auto = r; }})", 'awaitPromise': False})
        end = time.monotonic() + 240
        nexted = set()
        thumbs = []
        while time.monotonic() < end:
            s = await host.js("CY.inspect().tv")
            if s['phase'] == 'final':
                break
            if s['phase'] == 'result' and s['round'] not in nexted:
                nexted.add(s['round'])
                await asyncio.sleep(0.6)
                # with no big screen the picture and the points are on the phones
                thumbs.append(await guest.js(
                    "[!document.getElementById('cy-ph-thumb').hidden, " + (T.INKED % json.dumps('cy-ph-thumbc')) + " > 1, "
                    "document.querySelectorAll('#cy-ph-resboard li').length]"))
                await host.click('#cy-ph-next')
            await asyncio.sleep(0.3)
        s = await host.js("CY.inspect().tv")
        check('the match of three rounds ends', (s['phase'], s['round']), ('final', 3))
        check("... the phone in Safari's engine that joined had the picture, drawn, and everyone's points at each result", thumbs, [[True, True, 3]] * 3)
        hist = await host.js("CY.test.tv().m.history.map(h => h.strokes.map(st => [st.id, st.pts.length]))")
        ids = {p['name']: p['id'] for p in s['players']}
        check('... every player drew in every round, and the lines reached the game whole', [
            sorted(pid for pid, n in rnd if n >= 8) == sorted(ids.values()) for rnd in hist], [True] * 3)
        for w, play in zip((host, guest), plays):
            r = json.loads(await asyncio.wait_for(play, 60))
            check(f'... {w.name} ended on the final screen, with no errors', (r.get('screen'), r.get('errors'), await w.js("window.__errors")), ('final', [], []))
        r = await ada.js("window.__auto ? JSON.parse(window.__auto) : null")
        check('... and so did the Chrome phone', ((r or {}).get('screen'), ada.errors), ('final', []))
        check('... the standings and the pictures are on the phones, on the one that runs the game and on the other', [
            (await w.until("CY.inspect().gallery === 3", 8), await w.js("[document.querySelectorAll('#cy-ph-standings li').length, document.querySelectorAll('#cy-ph-gallery canvas').length, document.getElementById('cy-ph-savepics').hidden]")) for w in (host, guest)],
            [(True, [3, 3, False])] * 2)
        await guest.shot()
        # the end of the game: the phone that ran it goes back to the start page, and the others are told
        await host.click('#cy-ph-hostbtn')
        await host.until("document.getElementById('cy-hostsheet').open", 5)
        await host.click('#cy-host-end')
        check('End the game, after the last round: it asks first', (await host.until("document.getElementById('cy-ask').open", 5), await host.js(T.TEXT + "('cy-ask-title')")),
              (True, 'End the game? Its pictures go from all the phones: first save those you want to keep.'))
        told = await host.js('CY.test.missed')
        await host.click('#cy-ask-yes')
        check('... yes: the start page, and no game is left', (await host.until(T.AT_START, 10), await host.js(T.NONE_LEFT)), (True, ['#start', False, None]))
        check('... the others are told, in both engines', [(await p.until("CY.inspect().screen === 'lost'", 6), await p.js(T.OUT)) for p in (guest, ada)],
              [(True, ['The game is gone', 'The game is over, or its page was closed.', ['To the start page']])] * 2)
        check("no text was asked for that does not exist", (told, await guest.js("CY.test.missed")), ([], []))
    finally:
        for w in (host, guest):
            if w:
                await w.quit()
        await br.end()


# ── The big screen in Safari's engine ────────────────────────────────────────

async def screen():
    binary = build()
    br = T.Browser()
    await br.start()
    tv = None
    try:
        tv = await Webkit.open(binary, T.URL, os.path.join(shots_dir(), 'webkit-screen.png'), '1440x900', 'Safari (the big screen)', store={'lang': 'en'})
        check("a wide page in Safari's engine is the big screen, with its code to join by", (
            await tv.js("CY.inspect().role"), await tv.until("CY.inspect().offer", 15), await tv.js("!!document.querySelector('#cy-qr svg')")), ('tv', True, True))
        await tv.run(T.CAMERA)
        await tv.click('#cy-camon')
        check('its camera goes on', await tv.until("CY.inspect().cam === 'on'", 15), True)
        offer = await tv.js("CY.inspect().offer")
        ada = await T.phone(br, 'Ada')
        await ada.go(T.URL + '#j=' + offer)
        await ada.until("CY.inspect().answer", 15)
        await tv.js(f"__cam.show({json.dumps(await ada.js('CY.inspect().answer'))})")
        check("a Chrome phone's code shown to it: read (with jsQR), and the phone is in", (
            await ada.until("CY.inspect().connected && CY.inspect().v", 40), await tv.js("typeof jsQR")), (True, 'function'))
        await tv.js("__cam.show(null)")
        await T.named(ada, 'Ada')
        # a second phone by its link, pasted
        await tv.until(f"CY.inspect().offer !== {json.dumps(offer)}", 15)
        bo = await T.phone(br, 'Bo', touch=True)
        await bo.go(T.URL + '#j=' + await tv.js("CY.inspect().offer"))
        await bo.until("CY.inspect().answer", 15)
        link = await bo.js("CY.inspect().link")
        await tv.fill('#cy-paste', link)
        await tv.js("(document.getElementById('cy-pasteform').requestSubmit(), true)")
        check("a phone's link pasted on the big screen in Safari's engine: the phone is in", await bo.until("CY.inspect().connected && CY.inspect().v", 40), True)
        await T.named(bo, 'Bo', touch=True)
        check('both are in the waiting room', await tv.until("CY.inspect().players.map(p => p.name).join() === 'Ada,Bo'", 10), True)
        await tv.shot()
        check('no errors, and no text asked for that does not exist', (await tv.js("window.__errors"), await tv.js("CY.test.missed"), ada.errors, bo.errors), ([], [], [], []))
    finally:
        if tv:
            await tv.quit()
        await br.end()


# ── A phone in Safari's engine joins a big screen in Chrome ──────────────────

async def guest():
    binary = build()
    with open(os.path.join(HERE, 'autoplay.js'), encoding='utf-8') as f:
        auto_src = f.read()
    with tempfile.NamedTemporaryFile('w', suffix='.js', prefix='cy-auto-', delete=False, encoding='utf-8') as f:
        f.write(f'{T.NOWHERE};\n{auto_src}')
        auto = f.name
    shots = shots_dir()
    br = T.Browser()
    await br.start()
    proc = None
    try:
        tv = await T.big_screen(br, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        await T.camera_on(tv)
        ada = await T.join(br, tv, 'Ada')
        bo = await T.join(br, tv, 'Bo', touch=True)
        offer = await tv.js("CY.inspect().offer")
        png = os.path.join(shots, 'webkit-phone.png')
        proc = await asyncio.create_subprocess_exec(binary, T.URL + '#j=' + offer, auto, png, '390x664',
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        lines = []

        async def reader():
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    return
                line = raw.decode('utf-8', 'replace').rstrip()
                lines.append(line)
                print('   webkit:', line[:160])
                if line.startswith('LOG ANSWER '):
                    await tv.js(f"__cam.show({json.dumps(line[len('LOG ANSWER '):])})")
                elif line == 'LOG CONNECTED':
                    await tv.js("__cam.show(null)")

        task = asyncio.ensure_future(reader())
        joined = await tv.until("CY.inspect().players.some(p => p.name === 'Safari')", 120)
        check("Safari's engine has WebRTC", any(l == 'LOG RTC function' for l in lines), True)
        check('the phone in Safari\'s engine joins the big screen in Chrome', joined, True)
        if not joined:
            return
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for ph in (ada, bo):
            await ph.call('Runtime.evaluate', {'expression': f"(async () => {{ {auto_src} }})().then(r => {{ window.__auto = r; }})", 'awaitPromise': False})
        end = time.monotonic() + 240
        nexted = set()
        while time.monotonic() < end:
            s = await tv.state()
            if s['phase'] == 'final':
                break
            if s['phase'] == 'result' and s['round'] not in nexted:
                nexted.add(s['round'])
                await asyncio.sleep(0.5)
                await ada.click_on('#cy-ph-next')
            await asyncio.sleep(0.3)
        s = await tv.state()
        check('the match of three rounds ends', (s['phase'], s['round']), ('final', 3))
        sid = [p['id'] for p in s['players'] if p['name'] == 'Safari'][0]
        hist = await tv.js("CY.test.tv().m.history.map(h => h.strokes.map(st => [st.id, st.pts.length]))")
        mine = [n for rnd in hist for (pid, n) in rnd if pid == sid]
        check("the lines drawn in Safari's engine reached the big screen, one a round, whole", (len(mine), all(n >= 8 for n in mine)), (3, True))
        await asyncio.wait_for(task, 30)
        await proc.wait()
        result = next((json.loads(l[len('RESULT '):]) for l in lines if l.startswith('RESULT ')), {})
        logs = [l[4:] for l in lines if l.startswith('LOG ')]
        check('... the Safari phone held its card each round, drew, voted, saw each result',
              (sum(l.startswith('CARD') for l in logs), sum(l.startswith('DREW') for l in logs) >= 3,
               sum(l.startswith('VOTED') for l in logs) >= 3, sum(l.startswith('RESULT') for l in logs)), (3, True, True, 3))
        check('... the card showed while held', all('shown true' in l for l in logs if l.startswith('CARD')), True)
        boards = [int(l.split('board ')[1].split('x')[0]) for l in logs if l.startswith('DREW')]
        check('... its board nearly the phone\'s width (360 px or more of 390)', all(b >= 360 for b in boards), True)
        check('... and it ended on the final screen with no errors', (result.get('screen'), result.get('errors')), ('final', []))
        for ph in (ada, bo):
            r = await ph.js("window.__auto ? JSON.parse(window.__auto) : null")
            check(f'{ph.name} (Chrome) played along to the end', (r or {}).get('screen'), 'final')
        for p in (tv, ada, bo):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        if proc and proc.returncode is None:
            proc.kill()
        await br.end()
        os.unlink(auto)


# ── A room at the relay, phones in Safari's engine ───────────────────────────

async def room():
    binary = build()
    relay = T.Relay()
    await relay.start()
    br = T.Browser()
    await br.start()
    w = w2 = None
    back = "CY.test.ph().relay.ws !== window.__ws && CY.inspect().relay === 'open' && CY.inspect().connected && !CY.inspect().away"
    try:
        tv = await T.big_screen(br, relay=T.RELAY)
        code = (await tv.state())['room']
        w = await Webkit.open(binary, T.URL + '#r=' + code, os.path.join(shots_dir(), 'webkit-room.png'), '390x664', 'Safari (by the room\'s code)', relay=T.RELAY)
        check("a phone in Safari's engine that opens the room's address is in, in one step", (
            await w.until("CY.inspect().connected && CY.inspect().v", 20), await w.js("[CY.inspect().role, CY.inspect().relay, CY.inspect().code]")), (True, ['phone', 'open', code]))
        check('... named, it waits', await name_wk(w, 'Sara'), True)
        check('... and the big screen has it', await tv.until("CY.inspect().players.map(p => p.name).join() === 'Sara'", 5), True)
        # another, by the letters typed on the start screen
        w2 = await Webkit.open(binary, T.URL, os.path.join(shots_dir(), 'webkit-room-typed.png'), '390x664', 'Safari (types the code)', relay=T.RELAY)
        check('a phone that opens the page plainly has a field for a game\'s code, in letters that do not make Safari zoom', await w2.js(
            "[CY.inspect().screen, !document.getElementById('cy-ph-codeform').hidden, parseFloat(getComputedStyle(document.getElementById('cy-ph-code')).fontSize) >= 16]"), ['start', True, True])
        await w2.shot()
        await w2.fill('#cy-ph-code', code.lower())
        await w2.click('#cy-ph-codego')
        check('the letters typed there: in', await w2.until("typeof CY === 'object' && CY.inspect().role === 'phone' && CY.inspect().connected && !!CY.inspect().v", 20), True)
        await name_wk(w2, 'Sven')
        check('... two phones in Safari\'s engine in the room', await tv.until("CY.inspect().players.map(p => p.name).join() === 'Sara,Sven'", 5), True)
        # a connection cut, as a network does it
        await tv.js(T.WATCH)
        await tv.js("(window.__fewest = 99, window.__away = [], 1)")
        await w.run("window.__ws = CY.test.ph().relay.ws; window.__ws.close();")
        check('its connection cut: back by itself', await w.until(back, 15), True)
        await asyncio.sleep(0.3)
        check('... as the same player, never gone from the big screen', (await tv.js("__fewest"), await tv.js("__away"), [p['name'] for p in (await tv.state())['players']]), (2, [], ['Sara', 'Sven']))
        check('no errors in Safari\'s engine', (await w.js("window.__errors"), await w2.js("window.__errors || []")), ([], []))
        # the relay out of reach
        relay.stop()
        check('the relay out of reach: the phone says that it is looking for the game, over what it shows', (
            await w.until("CY.inspect().away", 15), await w.js("document.getElementById('cy-ph-awaytext').textContent")), (True, 'No contact with the game. Trying again…'))
        await asyncio.sleep(1.0)
        check('... which covers the phone', await w.js("(r => r.width >= innerWidth - 1 && r.height > innerHeight * 0.8)(document.getElementById('cy-ph-away').getBoundingClientRect())"), True)
        await w.shot()
        check('no errors (the big screen)', tv.errors, [])
    finally:
        for x in (w, w2):
            if x:
                await x.quit()
        await br.end()
        relay.stop()


# ── One line a turn, a phone in Safari's engine ──────────────────────────────

# In the page in Safari's engine: a finger on an element, as pointer events (as autoplay.js makes them).
FINGER = """window.__finger = (sel, type, u, v) => {
  const el = document.querySelector(sel), r = el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: r.left + u * r.width, clientY: r.top + v * r.height,
    bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
};"""


async def line():
    binary = build()
    relay = T.Relay()
    await relay.start()
    br = T.Browser()
    await br.start()
    w = None
    try:
        tv = await T.big_screen(br, relay=T.RELAY, settings={'rounds': 3, 'turns': 1, 'ink': 'line', 'timer': 0, 'cats': None, 'custom': ''})
        code = (await tv.state())['room']
        w = await Webkit.open(binary, T.URL + '#r=' + code, os.path.join(shots_dir(), 'webkit-line.png'), '390x664', 'Safari (one line a turn)', relay=T.RELAY)
        await w.until("CY.inspect().connected && CY.inspect().v", 20)
        await name_wk(w, 'Sara')
        ada = await T.join_room(br, code, 'Ada')
        bo = await T.join_room(br, code, 'Bo', touch=True)
        chrome = {'Ada': (ada, False), 'Bo': (bo, True)}
        await tv.until("CY.inspect().players.filter(p => p.name).length === 3", 6)
        await w.run(FINGER)
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for ph, touch in chrome.values():
            await ph.until("CY.inspect().screen === 'reveal'", 5)
            await T.hold_card(ph, touch)
        await w.until("CY.inspect().screen === 'reveal'", 5)
        await w.run("__finger('#cy-ph-card', 'pointerdown', 0.5, 0.5); __finger('#cy-ph-card', 'pointerup', 0.5, 0.5);")
        await asyncio.sleep(0.1)
        await w.click('#cy-ph-seen')
        check('one line a turn, a phone in Safari\'s engine among the three: the drawing starts', await tv.until("CY.inspect().phase === 'draw'", 6), True)
        s = await tv.state()
        names = {p['id']: p['name'] for p in s['players']}
        for k, pid in enumerate(s['cur']['order']):
            await tv.until(f"CY.inspect().cur.turn === {k}", 5)
            before = await tv.js("CY.inspect().cur.strokes")
            if names[pid] != 'Sara':
                ph, touch = chrome[names[pid]]
                await ph.until("!document.getElementById('cy-ph-tools').hidden", 4)
                await ph.stroke('#cy-ph-board', [(0.2, 0.2 + 0.2 * k), (0.5, 0.3 + 0.2 * k), (0.8, 0.2 + 0.2 * k)], touch=touch)
                check(f'{names[pid]} (Chrome) draws a line: the turn ends', await tv.until(f"CY.inspect().phase === 'vote' || CY.inspect().cur.turn === {k + 1}", 4), True)
                continue
            await w.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 5)
            check('in Safari\'s engine the phone on turn shows what one line is: the words, no ink, no Undo, a way to pass', await w.js(T.LINE_TOOLS),
                  ['Your turn: one line!', True, 'Lift your finger and the turn is over.', False, False, 'Pass'])
            await w.shot()
            await w.run("__finger('#cy-ph-board', 'pointerdown', 0.5, 0.9); __finger('#cy-ph-board', 'pointerup', 0.5, 0.9);")
            await asyncio.sleep(0.4)
            check('... a tap there leaves nothing and costs no turn', (await tv.js("[CY.inspect().cur.strokes, CY.inspect().cur.turn]"), await w.js("CY.inspect().pic.length")), ([before, k], before))
            await w.run("__finger('#cy-ph-board', 'pointerdown', 0.2, 0.6);"
                        "for (let i = 1; i <= 30; i++) { __finger('#cy-ph-board', 'pointermove', 0.2 + 0.6 * (i % 2), 0.6 + i * 0.008); await new Promise((r) => setTimeout(r, 15)); }")
            n = await w.js("CY.inspect().pic.at(-1).n * 2")
            check('... a line many times lots of ink reaches the big screen while the finger is down, the turn still its own',
                  (await tv.until(f"CY.inspect().cur.strokes === {before + 1} && CY.test.tv().m.cur.strokes.at(-1).pts.length === {n}", 4),
                   await tv.js("CY_GAME.strokeInk(CY.test.tv().m.cur.strokes.at(-1).pts) > 6 * CY_GAME.INK.lots * CY_GAME.SIDE"), await tv.js("CY.inspect().cur.turn")), (True, True, k))
            await w.run("__finger('#cy-ph-board', 'pointerup', 0.8, 0.84);")
            check('... the finger lifted ends the turn, and the line stays', (await tv.until(f"CY.inspect().phase === 'vote' || CY.inspect().cur.turn === {k + 1}", 4), await tv.js("CY.inspect().cur.strokes")), (True, before + 1))
            await w.run("__finger('#cy-ph-board', 'pointerdown', 0.3, 0.3); __finger('#cy-ph-board', 'pointermove', 0.6, 0.3); __finger('#cy-ph-board', 'pointerup', 0.6, 0.3);")
            await asyncio.sleep(0.3)
            check('... and it draws no more', await tv.js("CY.inspect().cur.strokes"), before + 1)
        check('three lines, and the votes come, in Safari\'s engine too', (await tv.until("CY.inspect().phase === 'vote'", 5), await tv.js("CY.inspect().cur.strokes"), await w.until("CY.inspect().screen === 'vote' && CY.inspect().pic.length === 3", 5)), (True, 3, True))
        check('no errors in Safari\'s engine', await w.js("window.__errors"), [])
        for p in (tv, ada, bo):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        if w:
            await w.quit()
        await br.end()
        relay.stop()


# ── The big screen in Safari's engine: a game kept, looked at again, and its end ──

async def kept():
    binary = build()
    relay = T.Relay()
    await relay.start()
    br = T.Browser()
    await br.start()
    tv = None
    title = "document.getElementById('cy-pic-title').textContent"
    try:
        tv = await Webkit.open(binary, T.URL, os.path.join(shots_dir(), 'webkit-kept.png'), '1440x900', 'Safari (the big screen)',
                               store={'lang': 'en', 'settings': T.SETTINGS}, relay=T.RELAY)
        await tv.js(T.HEAR)
        await tv.until("CY.inspect().room", 10)
        code = await tv.js("CY.inspect().room")
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False}
        phones = [await T.join_room(br, code, n, touch=touch[n]) for n in touch]
        await tv.until("CY.inspect().players.filter(p => p.name).length === 3", 6)
        await tv.key('Enter')
        check("Enter at the big screen in Safari's engine: the game starts, with a bicycle bell", (await tv.until("CY.inspect().phase === 'reveal'", 4), await tv.js(T.HEARD)), (True, [['bell', True]]))
        await T.deal_in(tv, phones, touch)
        ph_of = T.by_id(await tv.state(), phones)
        ids = await tv.js("CY.inspect().cur.order")
        one = ph_of[ids[0]]
        await one.until("!document.getElementById('cy-ph-tools').hidden", 5)
        await one.stroke('#cy-ph-board', [(0.2, 0.7), (0.5, 0.7), (0.8, 0.7)], touch=touch[one.name])   # (clear of draw_rest's lines)
        check('a line drawn is written down there a moment later', await tv.until(f"({T.KEPT} || {{ match: {{ cur: {{ strokes: [] }} }} }}).match.cur.strokes.length === 1", 5), True)

        # its page loaded again
        was = await tv.js(T.FACTS + "(CY.inspect())")
        check('its page loaded again in the middle of a turn: it asks whether to go on', (await tv.reload(), await tv.until(T.ASKED, 6), await tv.js(T.TEXT + "('cy-back-title')"), await tv.js("CY.inspect().room")), (True, True, 'Go on with the game?', ''))
        await tv.shot()
        await tv.js(T.HEAR)
        await tv.click('#cy-back-go')
        check('... yes: the round as it was, in its room, and the phones back by themselves, with the picture', (
            await tv.until("CY.inspect().phase === 'draw'", 4), await tv.js(T.FACTS + "(CY.inspect())") == was,
            await T.everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away && CY.inspect().screen === 'board' && CY.inspect().pic.length === 1", 12), await tv.js("CY.inspect().room")), (True, True, True, code))
        await T.press(one, '#cy-ph-done', touch)
        await tv.until("CY.inspect().cur.turn === 1", 4)

        # a phone lost, with two left
        gone = ph_of[ids[2]]
        await br.close(gone)
        over = """((e, b) => { const r = e.getBoundingClientRect(), q = b.getBoundingClientRect(), p = document.getElementById('cy-board').getBoundingClientRect();
          return [r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= 0 && r.bottom < p.bottom, document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === b]; })(document.getElementById('cy-stand'), document.getElementById('cy-stand-go'))"""
        check('a phone lost, with two left: the game stands still, and says so over the picture, its buttons within reach', (await tv.until(T.STAND_TV + " !== ''", 14), (await tv.js(T.STAND_TV))[0], await tv.js(over), await tv.js("CY.inspect().paused")), (True, f'Waiting for {gone.name}', [True, True], False))
        await tv.shot()
        back = await T.join_room(br, code, gone.name, again_of=gone, ready=False, touch=touch[gone.name])
        check('... back, and the game goes on by itself', (await tv.until(T.STAND_TV + " === '' && !CY.inspect().awaited.length", 6), await tv.js("CY.inspect().cur.turn")), (True, 1))
        phones = [back if p is gone else p for p in phones]
        ph_of[ids[2]] = back
        await T.draw_rest(tv, phones, touch)

        # the picture once more, and a player's lines
        check('the votes begin: it draws the picture once more, and comes to its end', (await tv.until("CY.inspect().phase === 'vote' && CY.inspect().view.running", 4), await tv.until("!CY.inspect().view.running", 15)), (True, True))
        check('... whole then, line for line', T.strengths(await tv.js(T.STRONG_TV), ids), True)
        await tv.click(f'[id="cy-lines-{ids[1]}"]')
        check('a player pressed: their lines stand out, and theirs alone', T.strengths(await tv.js(T.STRONG_TV), ids[1:2]), True)
        await tv.click(f'[id="cy-lines-{ids[1]}"]')
        cyc = await tv.js("CY.inspect().cur.cyclist")
        for pid, p in ph_of.items():
            await T.vote_for(p, cyc if pid != cyc else next(i for i in ids if i != cyc), touch)
        await tv.until("CY.inspect().phase === 'guess'", 5)
        await tv.click('#cy-skip')
        check('the result: beside the picture', (await tv.until("CY.inspect().phase === 'result'", 4), await tv.js("!!document.querySelector('#cy-turn > #cy-result')")), (True, True))
        heard = [n for n, _ in await tv.js(T.HEARD)]
        check('... the turns, the votes and how it went were heard', (set(heard) >= {'turn', 'vote'}, heard[-1] in ('caught', 'away')), (True, True))
        await tv.key(' ')
        for rnd in (2, 3):
            await tv.until(f"CY.inspect().phase === 'reveal' && CY.inspect().round === {rnd}", 5)
            while await tv.js("CY.inspect().phase") != 'result':
                here = "CY.inspect().phase + ':' + CY.inspect().cur.turn + ':' + CY.inspect().cur.ballot"
                now = await tv.js(here)
                await tv.click('#cy-skip')
                await tv.until(f"{here} !== {json.dumps(now)}", 4)
            await tv.click('#cy-next')

        # the end
        check('the end, with the three pictures and what stood out', (await tv.until("CY.inspect().phase === 'final'", 5), await tv.js("document.querySelectorAll('#cy-over .cy-gallery figure').length"), await tv.js("document.querySelectorAll('#cy-turn .cy-award').length >= 1")), (True, 3, True))
        words = await tv.js("CY.test.tv().m.history.map(h => h.word)")
        await tv.click('#cy-over .cy-gallery figure:nth-of-type(1) .cy-picbtn')
        check('a picture pressed is large', (await tv.until(T.PIC, 3), await tv.js(title), await tv.js("document.getElementById('cy-pic-board').getBoundingClientRect().width > 560")), (True, f'Round 1: {words[0]}', True))
        await tv.shot()
        seen = []
        for k in ('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft'):
            await tv.js("(document.activeElement.blur(), 1)")   # (a button pressed in Safari does not get the keyboard)
            await tv.key(k)
            seen.append(await tv.js(title))
        check('... and the arrow keys go from one to the next, wherever the keyboard is', seen, [f'Round 2: {words[1]}', f'Round 3: {words[2]}', f'Round 3: {words[2]}', f'Round 2: {words[1]}'])
        await tv.click('#cy-pic [data-close]')

        # the sounds
        got = await tv.js(T.SOUNDS)
        check('its sounds, reckoned and not played: seven, each heard and none loud, and over in two seconds', T.as_sounds(got), True)
        print('   (how loud, and how long: ' + ', '.join(f'{n} {top:.2f} {last:.2f} s' for n, top, last in got) + ')')
        check("no errors, and no text asked for that does not exist", (await tv.errors(), await tv.js("CY.test.missed"), [p.errors for p in phones]), ([], [], [[]] * 3))
    finally:
        if tv:
            await tv.quit()
        await br.end()
        relay.stop()


# ── The first phone in, in Safari's engine ───────────────────────────────────

async def first():
    binary = build()
    relay = T.Relay()
    await relay.start()
    br = T.Browser()
    await br.start()
    w = None
    try:
        tv = await T.big_screen(br, relay=T.RELAY, settings=dict(T.SETTINGS, timer=60))
        code = (await tv.state())['room']
        w = await Webkit.open(binary, T.URL + '#r=' + code, os.path.join(shots_dir(), 'webkit-first.png'), '390x664', 'Safari (first in)', relay=T.RELAY)
        await w.until("CY.inspect().connected && CY.inspect().v", 20)
        await w.run(FINGER)
        await w.run(T.SHARING)
        await name_wk(w, 'Sara')
        touch = {'Ada': False, 'Bo': True}
        chrome = [await T.join_room(br, code, n, touch=touch[n]) for n in touch]
        check("the first phone in, in Safari's engine, can start the game", await w.until("!document.getElementById('cy-ph-start').hidden && !document.getElementById('cy-ph-start').disabled", 6), True)
        await w.click('#cy-ph-start')
        await w.until("CY.inspect().screen === 'reveal'", 5)
        for p in chrome:
            await p.until("CY.inspect().screen === 'reveal'", 5)
            await T.hold_card(p, touch[p.name])
        await w.run("__finger('#cy-ph-card', 'pointerdown', 0.5, 0.5); __finger('#cy-ph-card', 'pointerup', 0.5, 0.5);")
        await w.until("!document.getElementById('cy-ph-seen').disabled", 3)
        await w.click('#cy-ph-seen')
        await tv.until("CY.inspect().phase === 'draw'", 5)
        await w.until("CY.inspect().screen === 'board'", 4)

        # what the big screen's buttons do
        await w.click('#cy-ph-hostbtn')
        check("its button at the top has what the big screen's buttons do", (await w.until("document.getElementById('cy-hostsheet').open", 3), await w.js(T.HOST_BUTTONS)), (True, ['Skip this turn', 'Pause', 'Deal new cards', 'Let a player in', 'How to play', 'End the game', 'Leave the game']))
        await w.shot()
        await w.click('#cy-host-pause')
        check('... Pause: the clock on the big screen stands', (await tv.until("CY.inspect().paused", 4), await tv.js("document.getElementById('cy-clock').textContent")), (True, 'Paused'))
        await w.js("(document.getElementById('cy-hostsheet').open || document.getElementById('cy-ph-hostbtn').click(), 1)")
        await w.until("document.getElementById('cy-hostsheet').open && document.getElementById('cy-host-pause').textContent === 'Play on'", 3)
        await w.click('#cy-host-pause')
        check('... Play on: it goes', await tv.until("!CY.inspect().paused", 4), True)
        await w.js("(document.getElementById('cy-hostsheet').close(), 1)")

        # the turns, and a face
        s = await tv.state()
        ph_of = T.by_id(s, chrome)
        ids, me, shown = s['cur']['order'], await w.js("CY.inspect().pid"), None
        for k, pid in enumerate(ids):
            await tv.until(f"CY.inspect().cur.turn === {k}", 5)
            y = 0.2 + 0.3 * k
            if pid == me:
                await w.until("!document.getElementById('cy-ph-tools').hidden", 5)
                await w.run(f"__finger('#cy-ph-board', 'pointerdown', 0.15, {y}); for (const x of [0.4, 0.6, 0.8]) {{ await new Promise((r) => setTimeout(r, 20)); __finger('#cy-ph-board', 'pointermove', x, {y}); }} __finger('#cy-ph-board', 'pointerup', 0.8, {y});")
                await tv.until(f"CY.inspect().cur.strokes === {k + 1}", 4)
                await w.click('#cy-ph-done')
                continue
            p = ph_of[pid]
            await p.until("!document.getElementById('cy-ph-tools').hidden", 5)
            if shown is None:
                await w.until(T.FACES, 4)
                await w.click('.cy-ph-reactbtn:nth-of-type(3)')
                shown = await tv.until(T.REACT_IN % json.dumps(me), 3) and await tv.js(T.REACT_IN % json.dumps(me))
            await p.stroke('#cy-ph-board', [(0.15, y), (0.4, y), (0.6, y), (0.8, y)], touch=touch[p.name])
            await tv.until(f"CY.inspect().cur.strokes === {k + 1}", 4)
            await T.press(p, '#cy-ph-done', touch)
        check('a face pressed there while another draws: the big screen shows it by its name', shown, ['😮', 'Surprise'])

        # the votes
        check('the votes: the picture is on the phone, whole', (await w.until("CY.inspect().screen === 'vote' && !document.getElementById('cy-ph-thumbbox').hidden && CY.inspect().pic.length === 3", 5), T.strengths(await w.js(T.STRONG_PH), ids)), (True, True))
        await w.click('#cy-ph-replay')
        check('... drawn once more at its button, to its end', (await w.until("CY.inspect().view.running", 2), await w.until("!CY.inspect().view.running", 15)), (True, True))
        a, b = [i for i in ids if i != me]
        await w.click(f'[id="cy-vote-{a}"]')
        check('... whoever is chosen has their lines stand out', (await w.until(f"CY.inspect().view.lit === {json.dumps(a)}", 2), T.strengths(await w.js(T.STRONG_PH), [a])), (True, True))
        await w.shot()
        await w.click('#cy-ph-voteok')
        await tv.until(f"CY.inspect().cur.votes[{json.dumps(me)}] === {json.dumps(a)}", 4)
        await w.until("!!document.getElementById('cy-ph-revote')", 4)
        await w.click('#cy-ph-revote')
        await w.until("document.querySelectorAll('.cy-votebtn').length === 2", 3)
        await w.click(f'[id="cy-vote-{b}"]')
        await w.click('#cy-ph-voteok')
        check('a vote given there, and changed: the second one counts', (await tv.until(f"CY.inspect().cur.votes[{json.dumps(me)}] === {json.dumps(b)}", 4), await tv.js("Object.keys(CY.inspect().cur.votes).length")), (True, 1))

        # on to the end, with the big screen's button
        for rnd in (1, 2, 3):
            await tv.until(f"CY.inspect().round === {rnd}", 5)
            while await tv.js("CY.inspect().phase") != 'result':
                here = "CY.inspect().phase + ':' + CY.inspect().cur.turn + ':' + CY.inspect().cur.ballot"
                now = await tv.js(here)
                await tv.click_on('#cy-skip')
                await tv.until(f"{here} !== {json.dumps(now)}", 4)
            await tv.click_on('#cy-next')
        check('the end: the phone has the three pictures', await w.until("CY.inspect().screen === 'final' && CY.inspect().gallery === 3 && document.querySelectorAll('#cy-ph-gallery canvas').length === 3", 8), True)
        check('... line for line', await w.js("CY.test.ph().gallery.map(g => g.strokes.map(s => s.pts.length))"), await tv.js("CY.test.tv().m.history.map(h => h.strokes.map(s => s.pts.length))"))
        await w.click('#cy-ph-gallery figure:nth-of-type(1) .cy-picbtn')
        check('... one pressed is large, within the phone', (await w.until(T.PIC, 3), await w.js("(r => r.width > 300 && r.right <= innerWidth + 0.5 && r.left >= -0.5)(document.getElementById('cy-pic-board').getBoundingClientRect())")), (True, True))
        await w.shot()
        await w.js('__shareTo()')
        await w.click('#cy-pic-save')
        check("... and Save hands it to the phone's own sheet, as a picture", (await w.until('__sent.length === 1', 5), (await w.js('__sent[0].files'))[0][:2]), (True, ['ute-och-cyklar-1.png', 'image/png']))
        check('no errors, and no text asked for that does not exist', (await w.errors(), await w.js("CY.test.missed"), tv.errors, [p.errors for p in chrome]), ([], [], [], [[]] * 2))
    finally:
        if w:
            await w.quit()
        await br.end()
        relay.stop()


# ── Practice, in Safari's engine alone ───────────────────────────────────────

async def practice():
    binary = build()
    w = side = None
    try:
        w = await Webkit.open(binary, T.URL + '#try', os.path.join(shots_dir(), 'webkit-practice.png'), '390x664', 'Safari (practice)', store={'lang': 'sv'})
        await w.js("(CY.test.pace = 0.05, 1)")
        await w.run(FINGER)
        check("practice in Safari's engine: a game with three made-up players, at its cards at once", (await w.until("CY.inspect().role === 'try' && CY.inspect().v && CY.inspect().v.phase === 'reveal'", 10), await w.js("CY.inspect().v.players.map(p => p.name)")), (True, ['Du', 'Kim', 'Robin', 'Alex']))
        await w.js(T.COACHED)
        phase = "CY.inspect().v.phase"
        for n in (1, 2):
            await w.until(f"{phase} === 'reveal' && CY.inspect().v.round === {n}", 8)
            await w.run("__finger('#cy-ph-card', 'pointerdown', 0.5, 0.5); __finger('#cy-ph-card', 'pointerup', 0.5, 0.5);")
            await w.until("!document.getElementById('cy-ph-seen').disabled", 3)
            await w.click('#cy-ph-seen')
            await w.until(f"{phase} === 'draw'", 8)
            for _ in range(400):
                if await w.js(phase) != 'draw':
                    break
                if await w.js("CY.inspect().v.who === CY.inspect().pid && !document.getElementById('cy-ph-tools').hidden"):
                    await w.run("__finger('#cy-ph-board', 'pointerdown', 0.3, 0.7); for (const x of [0.4, 0.5, 0.6]) { await new Promise((r) => setTimeout(r, 20)); __finger('#cy-ph-board', 'pointermove', x, 0.72); } __finger('#cy-ph-board', 'pointerup', 0.6, 0.72);")
                    await w.click('#cy-ph-done')
                await asyncio.sleep(0.05)
            for ballot in (1, 2):
                await w.until(f"{phase} !== 'vote' || (CY.inspect().v.ballot === {ballot} && CY.inspect().screen === 'vote' && !CY.inspect().v.myVote)", 6)
                if await w.js(phase) != 'vote':
                    break
                await w.click('#cy-vote-practice-3')
                await w.click('#cy-ph-voteok')
                await w.until(f"{phase} !== 'vote' || CY.inspect().v.ballot !== {ballot}", 10)
            if n == 2:
                await w.until(f"{phase} === 'guess'", 6)
                await w.fill('#cy-ph-guessinput', 'en båt')
                await w.click('#cy-ph-guessgo')
            await w.until(f"!['vote', 'guess'].includes({phase})", 8)
            if n == 1 and await w.js(phase) == 'judge':
                await w.click('#cy-ph-no')
            await w.until(f"{phase} === 'result' && CY.inspect().screen === 'result'", 8)
            await w.click('#cy-ph-next')
        check('... played to its end, with the pictures of both rounds', (await w.until("CY.inspect().screen === 'final'", 6), await w.until("document.querySelectorAll('#cy-ph-gallery canvas').length === 2", 5)), (True, True))
        said = await w.js('__said')
        check('... and a few words at every step', [k for k in ('reveal,1,0', 'draw,1,true', 'vote,1,1', 'guess,1,0', 'result,1,0', 'reveal,2,0', 'draw,2,true', 'vote,2,1', 'guess,2,0', 'result,2,0', 'final,2,0') if not said.get(k)], [])
        await w.shot()
        check('no errors, and no text asked for that does not exist', (await w.errors(), await w.js("CY.test.missed")), ([], []))

        side = await Webkit.open(binary, T.URL + '#try', os.path.join(shots_dir(), 'webkit-practice-side.png'), '667x325', 'Safari (on its side)', store={'lang': 'en'})
        await side.until("CY.inspect().v && CY.inspect().screen === 'reveal'", 10)
        check('on its side: the round, the card and its button in sight at once', await side.js(T.IN_SIGHT + "('#cy-ph-coach', '#cy-ph-revh', '#cy-ph-card', '#cy-ph-seen')"), [True] * 4)
        await side.shot()
    finally:
        for x in (w, side):
            if x:
                await x.quit()


# ── An evening at random, with two phones in Safari's engine ─────────────────

async def random():
    spec = importlib.util.spec_from_file_location('cyrandom', os.path.join(HERE, 'test-random.py'))
    R = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(R)
    R.T, R.check = T, check   # (counted with the rest)
    binary = build()

    class Visited(Webkit):
        """A page in Safari's engine with a visitor, who is there again when it has been loaded anew."""
        visitor = ''

        async def reload(self):
            await super().reload()
            await self.run(self.visitor)

        async def go(self, url):
            await self.run(f"window.__old = true; history.replaceState(null, '', {json.dumps(url)}); location.reload();")
            await self.until("!window.__old && document.readyState === 'complete' && typeof CY === 'object'", 20)
            await self.there()

        async def there(self):
            """(The page loads itself again too: at Try again, say.)"""
            if await self.js("document.readyState === 'complete' && typeof CY === 'object' && !window.__v"):
                await self.loaded()
                await self.run(self.visitor)

    class Mixed(R.Evening):
        async def come(self, name, again_of=None):
            if name not in ('Bo', 'Cecilia'):
                await super().come(name, again_of)
                return
            if again_of:   # (its page was closed: another device, that knows nothing of the game)
                await again_of.quit()
            w = await Visited.open(binary, T.URL + '#r=' + self.code, os.path.join(shots_dir(), f'webkit-random-{name}.png'), '390x664', name, relay=T.RELAY)
            w.visitor = self.pre(name)
            await w.run(w.visitor)
            self.pages[name] = w
            await self.ask(w, f"(__v.code = {json.dumps(self.code)}, 1)")

        async def shut(self, p):
            await (p.quit() if isinstance(p, Webkit) else super().shut(p))

        async def room(self):
            for p in self.pages.values():
                if isinstance(p, Webkit):
                    try:
                        await p.there()
                    except RuntimeError:
                        pass   # (just being loaded)
            await super().room()

        async def end(self):
            for p in self.pages.values():
                if isinstance(p, Webkit):
                    await p.quit()

    await R.evening(int(os.environ.get('CY_SEED', '2')), Mixed)


async def main():
    which = sys.argv[1:] or ['guest', 'pocket', 'screen', 'room', 'line', 'kept', 'first', 'practice', 'random']
    for name in which:
        print(f'\n== {name}')
        try:
            await globals()[name]()
        except Exception as e:
            import traceback
            traceback.print_exc()
            check(f'{name} ran to its end', repr(e)[:200], None)
        check(f'{name}: no Chrome page asked for a text that does not exist', T.missed[:], [])
        T.missed.clear()
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        print('failed:\n  ' + '\n  '.join(T.failures))
        sys.exit(1)


asyncio.run(main())
