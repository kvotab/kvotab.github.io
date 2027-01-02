#!/usr/bin/env python3
"""gitarr.html in Safari's engine, on macOS.

An iPhone and an iPad have Safari's engine, whatever their browser is called,
and that is what leans against the guitar's case. So the parts of test-ui.py
that ask nothing of Chrome alone are run in it once more: the same checks, of
the same page, at the same sizes. One part more is this test's own:

    engine   what the ear makes of the same strings here and in Node, the tone
             that the page plays, and that no sound comes out

A page in Safari's engine is a WKWebView: webkit-page.swift, built here with
swiftc, holds it in a window off every screen and does what it is told over
its pipes. A press and a key are events made by a script, at the place where a
finger would be. The microphone, the page's own sounds and the copy for no
network are test-ui.py's to try, in Chrome: here no sound is let out, and a
WKWebView has no service worker.

NO SOUND IS MADE. A script run by the program that holds the page counts as a
press, after which a page may sound, and the engine has no switch for silence
as Chrome has. So a page's way out for sound is shut before any script of its
own has run (START), and every question put to the page first asks whether it
is, and ends the page if it is not.

Same server as test-ui.py (port 8849, GT_HTTP_PORT for another); no Chrome.
Needs Xcode's command line tools (swiftc). GT_SHOTS=<folder> keeps pictures.

    python3 gitarr/tests/test-webkit.py               # every part, three at a time (GT_AT_ONCE)
    python3 gitarr/tests/test-webkit.py engine ring   # only these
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
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('test_ui', os.path.join(HERE, 'test-ui.py'))
UI = importlib.util.module_from_spec(spec)
spec.loader.exec_module(UI)

# In every page, before its own scripts. Its errors are told at once. Its way
# out for sound never opens, though the page is told that it has. No microphone
# is asked for: the system would put a question on somebody's screen.
START = """(() => {
  const say = m => webkit.messageHandlers.test.postMessage(String(m));
  addEventListener('error', e => say(e.message));
  addEventListener('unhandledrejection', e => say(`rejected: ${e.reason}`));
  const log = console.error.bind(console);
  console.error = (...a) => { say(a.map(String).join(' ')); log(...a); };

  const contexts = [], state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  class Shut extends AudioContext {
    constructor(o) {
      super(o);
      super.suspend();
      contexts.push(this);
    }
    get state() { return state.call(this) === 'closed' ? 'closed' : 'running'; }
    async resume() {}
    async suspend() {}
  }
  window.AudioContext = window.webkitAudioContext = Shut;
  window.__shut = () => contexts.every(c => state.call(c) !== 'running');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: async () => { throw new DOMException('no', 'NotAllowedError'); }, enumerateDevices: async () => [] } });

  /* a press at a place in the window, as a finger's comes to the page */
  window.__press = (x, y) => {
    const e = document.elementFromPoint(x, y), how = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
    const touch = Object.assign({ pointerId: 1, isPrimary: true, pointerType: 'touch' }, how);
    e.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1 }, touch)));
    e.dispatchEvent(new PointerEvent('pointerup', touch));
    e.dispatchEvent(new MouseEvent('click', how));
  };
  /* a key, and what a browser does with one: Enter and space press a button,
     a letter is written in a field */
  window.__key = (key, code, mod, times) => {
    const to = document.activeElement || document.body, on = to.closest('button, a'), press = () => on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const o = { key, code, bubbles: true, cancelable: true, altKey: !!(mod & 1), ctrlKey: !!(mod & 2), metaKey: !!(mod & 4) };
    for (let n = 0; n < times; n++) {
      if (!to.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ repeat: n > 0 }, o)))) continue;
      if (on && key === 'Enter') press();
      if (to.matches('input') && to.type === 'text' && key.length === 1 && !mod) to.setRangeText(key, to.selectionStart, to.selectionEnd, 'end');
    }
    if (to.dispatchEvent(new KeyboardEvent('keyup', o)) && on && key === ' ') press();
  };
  /* A computer's window as a phone's screen, and less motion asked for: what
     the styles and matchMedia ask about them is answered yes. A phone's
     scrollbars take no room. Kept for the pages that follow. */
  const like = JSON.parse(sessionStorage.like || '{}'), was = new Map(), thin = document.createElement('style');
  const ASKED = { touch: '(pointer: coarse)', calm: '(prefers-reduced-motion: reduce)' };
  const read = q => Object.keys(ASKED).reduce((t, k) => (like[k] ? t.replace(ASKED[k], '(min-width: 0px)') : t), q);
  const over = rules => {
    for (const r of rules) {
      if (r.media) {
        if (!was.has(r)) was.set(r, r.media.mediaText);
        if (read(was.get(r)) !== r.media.mediaText) r.media.mediaText = read(was.get(r));
      }
      if (r.cssRules) over(r.cssRules);
    }
  };
  const dress = () => {
    thin.textContent = like.touch ? '* { scrollbar-width: none !important; }' : '';
    document.documentElement.append(thin);
    for (const s of document.styleSheets) over(s.cssRules);
  };
  document.addEventListener('DOMContentLoaded', dress);
  window.__like = (what, yes) => {
    like[what] = yes;
    sessionStorage.like = JSON.stringify(like);
    dress();
  };
  const media = window.matchMedia.bind(window);
  window.matchMedia = q => media(read(q));
})();
"""


def build():
    src = os.path.join(HERE, 'webkit-page.swift')
    out = os.path.join(tempfile.gettempdir(), 'gitarr-webkit-page')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        # Under another name first: another run may be building it too.
        new = f'{out}.{os.getpid()}'
        subprocess.run(['swiftc', '-O', src, '-o', new], check=True)
        os.replace(new, out)
    return out


class Left(Exception):
    """A question put to a page that was just being left."""


class Safari(UI.Page):
    """The page in Safari's engine, with the ways of test-ui.py's Page."""

    def __init__(self, part, binary, start):
        super().__init__(None, part)
        self.binary, self.start, self.n, self.waiting = binary, start, 0, {}
        self.told = {w: asyncio.Event() for w in ('READY', 'SIZE', 'SHOT')}

    async def open(self):
        self.proc = await asyncio.create_subprocess_exec(self.binary, f'{UI.ORIGIN}/robots.txt', self.start, limit=2 ** 24,
                                                         stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.pumping = asyncio.create_task(self.pump())
        await asyncio.wait_for(self.told['READY'].wait(), 120)

    async def pump(self):
        while raw := await self.proc.stdout.readline():
            what, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if what == 'VALUE':
                i, _, value = rest.partition(' ')
                fut = self.waiting.pop(i, None)
                if fut and not fut.done():
                    fut.set_result(value)
            elif what in self.told:
                self.told[what].set()
            elif what == 'SAID':
                self.errors.append(rest[:300])
        for fut in self.waiting.values():
            if not fut.done():
                fut.set_exception(RuntimeError('the page is gone'))

    async def tell(self, line, answer=None):
        if answer:
            self.told[answer].clear()
        self.proc.stdin.write(f'{line}\n'.encode())
        await self.proc.stdin.drain()
        if answer:
            await asyncio.wait_for(self.told[answer].wait(), 60)

    async def ask(self, code):
        """The value of a script, run in the page's own scope as in Chrome."""
        self.n += 1
        fut = self.waiting[str(self.n)] = asyncio.get_running_loop().create_future()
        body = f"if (!window.__shut || !window.__shut()) throw new Error('NOT SHUT'); return await (0, eval)({json.dumps(code)});"
        await self.tell(f'EVAL {self.n} {base64.b64encode(body.encode()).decode()}')
        got = await asyncio.wait_for(fut, 180)
        if 'NOT SHUT' in got[:40]:
            self.proc.kill()
            raise RuntimeError('the page could have sounded: ended')
        if got == '!the page was left':
            raise Left
        if got.startswith('!'):
            raise RuntimeError(f'{got[1:300]} in {code[:200]}')
        return got

    async def js(self, expr):
        got = await self.ask(f'(async () => JSON.stringify(await ({expr})))()')
        return None if got == 'null' else json.loads(got)

    async def run(self, code):
        await self.ask(f"{code}\n;'0'")

    async def call(self, method, params=None):
        """What the parts ask of Chrome, done here."""
        if method == 'Emulation.setDeviceMetricsOverride':
            size = [params['width'], params['height']]
            await self.tell(f'SIZE {size[0]} {size[1]}', 'SIZE')
            if await self.until('[innerWidth, innerHeight]', size) != size:
                raise RuntimeError(f'the window did not get the size {size}')
        elif method == 'Page.navigate':
            await self.run(f"window.__old = true; location.href = {json.dumps(params['url'])}")
            end = time.monotonic() + UI.LIMIT
            while time.monotonic() < end:
                try:
                    if await self.js('!window.__old'):
                        return
                except (Left, RuntimeError):
                    pass
                await asyncio.sleep(0.03)
            raise RuntimeError(f"{params['url']} did not open")
        elif method == 'Emulation.setEmulatedMedia':
            await self.run(f"__like('calm', {json.dumps(any(f['value'] == 'reduce' for f in params['features']))})")
        elif method == 'Emulation.setTouchEmulationEnabled':
            await self.run(f"__like('touch', {json.dumps(params['enabled'])})")
        elif method == 'Page.captureScreenshot':
            with tempfile.TemporaryDirectory() as d:
                await self.tell(f'SHOT {d}/shot.png', 'SHOT')
                with open(f'{d}/shot.png', 'rb') as f:
                    return {'data': base64.b64encode(f.read()).decode()}
        else:
            raise RuntimeError(f"{method} is Chrome's")

    async def press(self, x, y):
        await self.run(f'__press({x}, {y})')

    async def key(self, k, modifiers=0, held=0):
        code = {'Enter': 'Enter', ' ': 'Space'}.get(k) or (f'Digit{k}' if k.isdigit() else f'Key{k.upper()}')
        await self.run(f'__key({json.dumps(k)}, {json.dumps(code)}, {modifiers}, {1 + held})')

    async def shot(self, name):
        await super().shot(f'webkit-{name}')

    async def close(self):
        if self.proc.returncode is None:
            try:
                await self.tell('QUIT')
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()


# Six strings one after the other, all left ringing, some cents out: every
# reading of the ear, at a phone's rate.
RINGING = """((E, S) => {
  const sr = 48000, x = new Float32Array(6 * sr), r = S.rng(3), out = [];
  for (let k = 0; k < x.length; k++) x[k] = 1e-4 * S.gauss(r);
  [40, 45, 50, 55, 59, 64].forEach((m, i) => S.add(x, sr, { f0: 440 * Math.pow(2, (m - 69 + (7 * i - 20) / 100) / 12), at: 0.3 + 0.9 * i, amp: 0.2, tau1: 2.5, B: 8e-5, seed: i + 1 }));
  const ear = E.createEar(sr, {});
  for (let end = ear.need; end <= x.length; end += 1440) { const h = ear.hear(x.subarray(end - ear.need, end), 1000 * end / sr, null).hit; out.push(h && [h.i, h.cents]); }
  return out;
})"""


async def engine(page):
    """The ear and the tone in this engine, and the silence."""
    check = page.check
    await page.load(390, 664, mobile=True)
    here = await page.js(f'{RINGING}(GT_EAR, GT_SYNTH)')
    code = f"console.log(JSON.stringify({RINGING}(require('./gitarr/js/gitarr-ear.js'), require('./gitarr/tests/synth.js'))))"
    there = json.loads(subprocess.run(['node', '-e', code], capture_output=True, text=True, cwd=UI.ROOT, check=True).stdout)
    heard = [h[0] for h in there if h]
    check('six strings, all left ringing: each is heard', [i for k, i in enumerate(heard) if k == 0 or heard[k - 1] != i], list(range(6)))
    off = [abs(a[1] - b[1]) for a, b in zip(here, there) if a and b]
    check('…and every reading is what it is in Node', [[a and a[0] for a in here] == [b and b[0] for b in there], max(off) < 1e-6], [True, True])

    await page.run('T.spy()')
    await page.click('.gt-key[data-i="1"]')
    await page.click('#gt-tone')
    g = await page.gt()
    check('the A picked and Hör tonen pressed: the page plays an A', [g['sounding'] and g['sounding']['i'], round(await page.js('T.pitch(0)'), 1)], [1, 45])
    check('…through a way out that is shut', [await page.js('T.contexts.length'), await page.js('__shut()')], [1, True])
    await page.click('#gt-tone')
    check('pressed again: it is over, and its context is closed', [(await page.gt())['sounding'], await page.until("T.contexts.every(c => c.state === 'closed')")], [None, True])
    await page.click('#gt-start')
    check('no microphone allowed: said so', [await page.until("GT.inspect().error !== null"), (await page.gt())['msg'][:36]], [True, 'Sidan fick inte använda mikrofonen. T'[:36]])


PARTS = {'engine': engine, **{n: UI.PARTS[n] for n in ('look', 'tune', 'choose', 'tunings', 'ring', 'keys', 'settings', 'help', 'refused', 'phones', 'tablets', 'small')}}


async def main(names):
    unknown = [n for n in names if n not in PARTS]
    if unknown:
        sys.exit(f'no part called {", ".join(unknown)}; there are {", ".join(PARTS)}')
    binary, gate = build(), asyncio.Semaphore(UI.AT_ONCE)
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf-8') as start:
        start.write(START + UI.SYNTH)
        start.flush()

        async def one(name):
            async with gate:
                page, began = Safari(name, binary, start.name), time.monotonic()
                try:
                    await page.open()
                    await PARTS[name](page)
                    page.check('no errors in the page', page.errors, [])
                except Exception:
                    page.check('ran to its end', traceback.format_exc(limit=3), 'no exception')
                await page.close()
                print(f'── {name} ({time.monotonic() - began:.0f} s)\n' + '\n'.join(page.lines) + '\n', flush=True)
                return page

        pages = await asyncio.gather(*[one(n) for n in (names or PARTS)])
    checks, failures = sum(p.checks for p in pages), [f for p in pages for f in p.failures]
    print(f'{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED:\n  ' + '\n  '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:]))
