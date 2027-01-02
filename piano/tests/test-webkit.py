#!/usr/bin/env python3
"""piano.html in Safari's engine, on macOS.

An iPhone and an iPad have Safari's engine, whatever their browser is called,
and that is what stands on the piano. So the parts of the three browser tests
that ask nothing of Chrome alone are run in it once more: the same checks, of
the same page, at the size that a phone or an iPad gives it. One part more is
this test's own:

    engine   how the piano is heard, in this engine's arithmetic (the notes
             that test-ear.js plays in Node), a song's link made in it and
             read in Node, and the other way, and that the page is silent.

A page in Safari's engine is a WKWebView: webkit-page.swift, built here with
swiftc, holds it in a window off every screen and does what it is told over
its pipes. A press is made by a script, at the place where a finger would be:
what the engine itself does with one - Escape for a dialog, a finger that
scrolls - is not tried. Nor are the microphone and what the page sounds like:
they are test-ui.py's to try, in Chrome.

NO SOUND IS MADE. A script run by the program that holds the page counts as a
press, after which a page may sound, and the engine has no switch for silence
as Chrome has. So a page's way out for sound is shut before any script of its
own has run (START), however the page was come to; and every question put to
the page first asks whether it is shut, and ends the page if it is not.

Same server as test-ui.py (port 8851, PN_HTTP_PORT for another); no Chrome.
Needs Xcode's command line tools (swiftc). PN_SHOTS=<folder> keeps pictures.

    python3 piano/tests/test-webkit.py                   # every part, one after another
    python3 piano/tests/test-webkit.py engine playing    # only these
"""
import asyncio
import base64
import importlib.util
import json
import mimetypes
import os
import subprocess
import sys
import tempfile

import page as P
from page import HERE, SHOTS, SYNTH, Page, check, settle

ROOT = os.path.join(HERE, '..', '..')


def suite(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), os.path.join(HERE, f'{name}.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


UI, SONGS, PRACTICE = suite('test-ui'), suite('test-ui-songs'), suite('test-ui-practice')

# In every page, before its own scripts. Its errors are told at once. Its way
# out for sound never opens, though the page is told that it has: its time goes
# on, and what it is given to play ends when it should. No microphone is asked
# for: the system would put a question on the screen of whoever sits there.
START = """(() => {
  const say = m => webkit.messageHandlers.test.postMessage(String(m));
  addEventListener('error', e => say(e.message));
  addEventListener('unhandledrejection', e => say(`rejected: ${e.reason}`));
  const log = console.error.bind(console);
  console.error = (...a) => { say(a.map(String).join(' ')); log(...a); };

  const contexts = [], state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  const timed = node => {
    let id = 0;
    node.start = () => {};
    node.stop = t => { clearTimeout(id); id = setTimeout(() => node.dispatchEvent(new Event('ended')), ((t || 0) - node.context.currentTime) * 1000); };
    return node;
  };
  class Shut extends AudioContext {
    constructor(o) {
      super(o);
      super.suspend();
      contexts.push(this);
      Object.defineProperty(this, 'from', { value: performance.now() });
    }
    get state() { return state.call(this) === 'closed' ? 'closed' : 'running'; }
    get currentTime() { return (performance.now() - this.from) / 1000; }
    async resume() {}
    async suspend() {}
    createOscillator() { return timed(super.createOscillator()); }
    createBufferSource() { return timed(super.createBufferSource()); }
  }
  window.AudioContext = window.webkitAudioContext = Shut;
  window.__shut = () => contexts.every(c => state.call(c) !== 'running');
  window.__contexts = () => contexts.length;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new DOMException('no', 'NotAllowedError'); } } });
})();
"""

# A press at a place in the window, as a finger's comes to the page.
PRESS = """((x, y) => {
  const e = document.elementFromPoint(x, y);
  const how = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
  const touch = Object.assign({ pointerId: 1, isPrimary: true, pointerType: 'touch', buttons: 1 }, how);
  e.dispatchEvent(new PointerEvent('pointerdown', touch));
  e.dispatchEvent(new PointerEvent('pointerup', Object.assign(touch, { buttons: 0 })));
  const field = e.closest('input:not([type=radio]):not([type=checkbox]), textarea, select');
  if (field) field.focus();
  e.dispatchEvent(new MouseEvent('click', how));
  return true;
})"""


def build():
    src = os.path.join(HERE, 'webkit-page.swift')
    out = os.path.join(tempfile.gettempdir(), 'piano-webkit-page')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        # Under another name first: another run may be building it too.
        new = f'{out}.{os.getpid()}'
        subprocess.run(['swiftc', '-O', src, '-o', new], check=True)
        os.replace(new, out)
    return out


class Safari(Page):
    """The page in Safari's engine, with the ways of page.py's Page."""
    resizes = False

    @classmethod
    async def open(cls, binary, start, screen, name):
        p = cls(None)
        p.screen, p.name = screen, name
        p.ready, p.taken = asyncio.Event(), asyncio.Event()
        p.proc = await asyncio.create_subprocess_exec(binary, f'{P.ORIGIN}/robots.txt', start, 'x'.join(map(str, P.SCREENS[screen])), limit=2 ** 24,
                                                      stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        p.pumping = asyncio.create_task(p.pump())
        await asyncio.wait_for(p.ready.wait(), 120)
        return p

    async def pump(self):
        while raw := await self.proc.stdout.readline():
            what, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if what == 'VALUE':
                i, _, value = rest.partition(' ')
                fut = self.pending.pop(i, None)
                if fut and not fut.done():
                    fut.set_result(value)
            elif what == 'READY':
                self.ready.set()
            elif what == 'SHOT':
                self.taken.set()
            elif what in ('SAID', 'FAIL'):
                self.errors.append(rest)
        for fut in self.pending.values():
            if not fut.done():
                fut.set_exception(RuntimeError('the page is gone'))

    async def tell(self, line):
        self.proc.stdin.write(f'{line}\n'.encode('utf-8'))
        await self.proc.stdin.drain()

    async def call(self, method, params=None, timeout=120):
        raise RuntimeError(f"{method} is Chrome's")

    async def ev(self, expr):
        """In the page's own scope, a promise waited for: as in Chrome."""
        self.n += 1
        i = str(self.n)
        fut = self.pending[i] = asyncio.get_event_loop().create_future()
        body = ("if (!window.__shut || !window.__shut()) throw new Error('NOT SHUT');"
                f'const v = await (0, eval)({json.dumps(expr)}); return JSON.stringify(v === undefined ? null : v);')
        await self.tell(f'EVAL {i} {base64.b64encode(body.encode("utf-8")).decode("ascii")}')
        r = await asyncio.wait_for(fut, 120)
        if r.startswith('!') and 'NOT SHUT' in r:
            await self.quit()
            raise RuntimeError('the page could have sounded: ended')
        return f'EXCEPTION: {r[1:400]}' if r.startswith('!') else json.loads(r)

    async def click_xy(self, x, y):
        await self.ev(f'{PRESS}({x}, {y})')

    async def tap(self, selector):
        await self.click_xy(*await self.place(selector, 0.8))

    async def key(self, k, code, vk):
        for kind in ('keydown', 'keyup'):
            await self.ev(f'(document.activeElement || document.body).dispatchEvent(new KeyboardEvent({json.dumps(kind)}, {{ key: {json.dumps(k)}, code: {json.dumps(code)}, bubbles: true, cancelable: true }}))')

    async def choose(self, selector, path):
        with open(path, encoding='utf-8') as f:
            text = f.read()
        await self.ev(f"""((e, all) => {{ all.items.add(new File([{json.dumps(text)}], {json.dumps(os.path.basename(path))}, {{ type: {json.dumps(mimetypes.guess_type(path)[0] or '')} }}));
          e.files = all.files; e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.querySelector({json.dumps(selector)}), new DataTransfer())""")

    async def size(self, width=0, height=0, mobile=False):
        """It has the size of its window."""

    async def go(self, address, there):
        await self.ev(f'(window.__old = true, location.href = {json.dumps(address)}, 1)')
        if await settle(self, f'!window.__old && {there}', True, tries=1200) is not True:
            raise RuntimeError(f'{address} did not open')

    async def load(self, width=0, height=0, theme='light', mobile=False, store=None, address=''):
        await self.go(f'{P.ORIGIN}/robots.txt', "document.readyState === 'complete'")
        await self.ev(f"localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                      + (f"localStorage.setItem('piano.v1', {json.dumps(json.dumps(store))});" if store is not None else ''))
        await self.reload(address)

    async def reload(self, address=''):
        if await self.ev('location.pathname') != '/robots.txt':
            await self.go(f'{P.ORIGIN}/robots.txt', "document.readyState === 'complete'")
        await self.go(P.URL + address, "typeof PN !== 'undefined' && document.readyState === 'complete' && document.querySelectorAll('.pn-node').length > 10")

    async def shot(self, name):
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            await asyncio.sleep(0.35)
            self.taken.clear()
            await self.tell(f'SHOT {os.path.abspath(os.path.join(SHOTS, f"webkit-{name}"))}')
            await asyncio.wait_for(self.taken.wait(), 60)

    async def quit(self):
        if self.proc.returncode is None:
            try:
                await self.tell('QUIT')
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()


# ── This engine's own ────────────────────────────────────────────────────────

# The samples as the microphone's analyser would hand them over, a reading
# every 18 ms, as in test-ear.js.
LISTEN = """((notes, how) => {
  const sig = PN_SYNTH.melody(notes, how), size = 4096, out = [];
  for (let at = 0; at + size <= sig.x.length; at += Math.round(0.018 * sig.sr)) out.push(...PN.test.feed(sig.x.slice(at, at + size), sig.sr, (at + size) / sig.sr * 1000));
  return out;
})"""
JINGLE = [[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4]]
SONG = ['Högt & lågt – ”låten”', "C D E F | G2 G2 | A- Bb- C'2. R | C,4", 4, 0, 90]


def node(code, *args):
    """What the page's own rule files say in Node."""
    r = subprocess.run(['node', '-e', code, *args], capture_output=True, text=True, cwd=ROOT, check=True)
    return json.loads(r.stdout)


async def engine_suite(page):
    await page.load(store=P.OPEN)
    for what, how in (('played as loud as a piano is', {'bpm': 104}), ('a third of a semitone flat, through a phone', {'bpm': 104, 'cents': -30, 'hp': 220, 'noise': 0.003, 'sr': 44100})):
        check(f'the piano, {what}: every note', await page.js(f'{LISTEN}({JINGLE}, {json.dumps(how)})'), [m for m, _ in JINGLE])

    # What the page plays: asked for, over in its time, and never heard. The
    # page's own way of opening itself again is as shut as the test's.
    for way in ('come to by the test', 'opened again by itself'):
        if way != 'come to by the test':
            await page.ev('(window.__old = true, location.reload(), 1)')
            await settle(page, "!window.__old && typeof PN !== 'undefined' && document.readyState === 'complete'", True)
        await page.click('#pn-tab-songs')
        await page.click('.pn-song[data-song="noak"]')
        before = await page.ev('__contexts()')
        await page.click('#pn-song-listen')
        check(f'a page {way} asks for its sound', [before, await settle(page, 'PN.inspect().sounding > 0', True), await page.ev('__contexts()')], [0, True, 1])
        await page.click('#pn-song-listen')
        await page.ev('PN_SOUND.note(60, { dur: 0.1 })')
        check('... gets none, and what it plays is over in its time', [await settle(page, 'PN.inspect().sounding', 0), await page.ev('__shut()')], [0, True])

    # A link made here is read there, and one made there is opened here.
    packed = await page.ev(f'PN_WRITE.pack({json.dumps(SONG)})')
    check('a link made in this engine is read in Node', node("require('./piano/js/piano-write.js').unpack(process.argv[1]).then(v => console.log(JSON.stringify(v)))", packed), SONG)
    packed = node("require('./piano/js/piano-write.js').pack(JSON.parse(process.argv[1])).then(v => console.log(JSON.stringify(v)))", json.dumps(SONG))
    await page.load(store=P.OPEN, address=f'#lat={packed}')
    check('... and one made in Node is opened in this one', [await settle(page, "document.getElementById('pn-ask').open", True), await page.ev("document.getElementById('pn-ask-title').textContent")], [True, f'Lägga till ”{SONG[0]}”?'])
    await page.click('#pn-ask-yes')
    check('... taken in, with the address as it was', [await settle(page, 'PN.inspect().view', 'song'), await page.js(f'{P.KEPT}.own.map(s => [s.title, s.text])'), await page.ev('location.href')],
          ['song', [[SONG[0], SONG[1]]], P.URL])


def small(module, name='small'):
    """A part for every small screen, for the one size its window has."""
    async def part(page):
        module.SCREENS = {page.screen: P.SCREENS[page.screen]}
        await module.PARTS[name](page)
    return part


UP, SIDE, PAD = 'iPhone', 'iPhone 16 on its side', 'iPad'
PARTS = {
    'engine': [(engine_suite, SIDE)],
    'small': [(small(m), screen) for m in (SONGS, PRACTICE) for screen in (UP, SIDE, PAD)],
    'main': [(UI.main_suite, PAD)],
    'tempo': [(UI.tempo_suite, SIDE)],
    'days': [(UI.days_suite, UP)],
    'settings': [(UI.settings_suite, UP)],
    'cards': [(small(UI, 'cards'), screen) for screen in ('iPhone SE', SIDE)],
    'list': [(SONGS.list_suite, PAD)],
    'playing': [(SONGS.playing_suite, SIDE)],
    'ladder': [(SONGS.ladder_suite, SIDE)],
    'own': [(SONGS.own_suite, PAD)],
    'share': [(SONGS.share_suite, UP)],
    'home': [(PRACTICE.home_suite, UP)],
    'review': [(PRACTICE.review_suite, SIDE)],
    'hunt': [(PRACTICE.hunt_suite, SIDE)],
    'copy': [(PRACTICE.copy_suite, UP)],
    'notes': [(PRACTICE.notes_suite, SIDE)],
    'back': [(PRACTICE.back_suite, SIDE)],
}


async def main():
    names = sys.argv[1:] or list(PARTS)
    unknown = [n for n in names if n not in PARTS]
    if unknown:
        sys.exit(f'no such part: {", ".join(unknown)} (there are {", ".join(PARTS)})')
    binary = build()
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf-8') as start:
        start.write(START + SYNTH)
        start.flush()
        for n in names:
            for part, screen in PARTS[n]:
                page = await Safari.open(binary, start.name, screen, n)
                try:
                    await part(page)
                except Exception as e:
                    check(f'{n}: runs to its end', f'{type(e).__name__}: {e}', None)
                check(f'{n}: no errors', page.errors, [])
                await page.quit()
    print(f'\n{len(P.done) - len(P.failures)} of {len(P.done)} checks passed')
    if P.failures:
        print('FAILED:\n  ' + '\n  '.join(P.failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
