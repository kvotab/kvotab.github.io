#!/usr/bin/env python3
"""karaoke.html in Safari's engine, on macOS.

A page in Safari's engine is a WKWebView: the program of the drawing game's
tests (cyklar/tests/webkit-phone.swift, built here with swiftc), a window off
every screen that does what it is told over its pipes. Five sections:

song     A video's song on a phone's screen, with test-ui.py's stand-ins for
         YouTube's player and the lyrics database: its words found and
         filled by a time for each word, the wait before the singing and the
         way past it, a line gone to and in the middle of its box whatever
         the browser scrolls, the bar with its map and its tip, lines
         repeated, every control on the screen; a link to it packed and
         read there, and one that was packed elsewhere opened; tonight's
         list; and the worklet that moves a music file's key, given a tone
         and rendered to memory, where nothing sounds. Run by default.

file     A music file, made in the page (tones, as test-ui.py's are), is
         handed to the page's own field for one. Checked: Safari's engine
         has what the page needs, reads the file, and the song is on the
         stage with its name, its length and its words (the lyrics database
         is test-ui.py's stand-in); the music is kept in the browser's
         database; the layout of a phone holds; the singer's dialog opens
         with its two models to choose between and, with test-ui.py's
         stand-in for the work, the song has its slider, and its music
         without the singer is written as a WAV file; and no page
         reported an error. Run by default.

guests   A guest's phone in Safari's engine at a page in Safari's engine: the
         room opened, the phone in by its code, a song put on the list and
         taken back, the page of the phone within its screen; and the
         words' undoing. The relay is run on this machine (node). Run by
         default.

mended   Two faults of January 2027 that are Safari's in particular: the
         page left by a link while it keeps a music file (Safari keeps a
         page that is left, and what it was writing with it, and the next
         page then got no answer from the database), and come back to; and
         the keyboard after a time is written in the editor. Run by
         default.

real     The voice told from the music by the real thing, in Safari's
         engine: the worker, the trained models and their engines from
         their own hosts (Spleeter's 94 MB, then Demucs's 203 MB, from
         huggingface.co and cdn.jsdelivr.net); it says whether Demucs ran
         on the graphics processor there or in WebAssembly. It asks the
         network, so it runs by name only.

No sound is made. Safari lets a page make none before somebody has pressed
something on it, but a script run in a page of this engine by the program
that holds it counts as a press: left to itself the page would play, aloud
(the engine has no switch for silence as Chrome has). So before anything
else the page is given a way out for its sound that never opens (QUIET), and
its volume is set to nothing; a section that finds the page sounding stops
at once. The page then says "Press play to start", as Safari's would before
a press, which is checked; what is heard when a song plays is test-ui.py's
to check, in Chrome.

Same server as test-ui.py (port 8876, KA_HTTP_PORT for another); no Chrome.
Needs Xcode's command line tools (swiftc). KA_SHOTS=<folder> keeps the
pages' snapshots.

    python3 karaoke/tests/test-webkit.py [section ...]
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
spec = importlib.util.spec_from_file_location('katest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
check = T.check

# A WAV made in the page: secs of tones [[hz, how loud of 1]] (44.1 kHz, one channel, 16 bits), as a File with a name.
WAV = r"""((name, secs, tones) => {
  const n = 44100 * secs, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b);
  const str = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, 2 * n, true);
  let seed = 1;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const [hz, a] of tones) {
      if (hz) s += a * Math.sin(2 * Math.PI * hz * i / 44100);
      else { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; s += a * (seed / 2147483648 - 1); }      // 0 Hz: noise
    }
    v.setInt16(44 + 2 * i, Math.round(32767 * s), true);
  }
  return new File([b], name, { type: 'audio/wav' });
})"""
# The sound's way out, never open: a page in this engine makes no sound in a test. Run before the page makes its
# own way out (which it does when the first music file is opened).
QUIET = r"""
(() => {
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const AC = window[name];
    if (!AC) continue;
    window[name] = class extends AC {
      constructor(o) { super(o); this.suspend(); }
      resume() { return new Promise(() => {}); }
    };
  }
  window.__quiet = true;
})();
"""
# A link to Lamplight with words of somebody's own, packed by the page's own code in Node: seven lines, deflated.
LINK = ('v=vWORDS00001&w=d.Tc69DcIwFATgVZ6ufkKIX5ENkEKHaKIUBqwE_OIg20mDGIOaJtR0LOCFGAGZiu503xV3hUWGXDUXOVV1AEMhw7bWlCtnPBiCrCgmM0Z-7jxd4pNMfBu_b91RB_o87i-UXExW'
        'jPZQUxc0xcFRMqtCSDadMna6IW8UeYnDwaifn8j0cRD5bZaMta20JSXiUzMbj-aMlBYLxqZ1VWspvnvt_g8kX44ZzZ8rkYCyvH0B.aedd0407')
LINES = [[24, 'Ljus på köksbordet \U0001F56F'], [29, 'och ute är det natt'], [33, 'Vem ska släcka det i kväll'], [37, 'Ingen alls'], [40.5, ''], [66, 'Morgon över köksbordet'], [70, 'morgon överallt']]
# A tone (hertz) through the worklet that moves the key, rendered to memory and never played: how loud it is where it was and where it is
# to be (ratio times as high), a second after it has begun, and by how many samples what comes out is late.
SHIFT = r"""((hz, ratio) => (async () => {
  const ctx = new OfflineAudioContext(2, 44100 * 3, 44100), tone = ctx.createBuffer(1, 44100 * 3, 44100), d = tone.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.25 * Math.sin(2 * Math.PI * hz * i / 44100);
  await ctx.audioWorklet.addModule('./karaoke/js/karaoke-shift.js');
  await ctx.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('echo', class extends AudioWorkletProcessor { constructor() { super(); this.port.onmessage = (e) => this.port.postMessage(e.data); } process() { return true; } })"));
  const node = new AudioWorkletNode(ctx, 'ka-shift', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }), echo = new AudioWorkletNode(ctx, 'echo'), src = ctx.createBufferSource();
  const said = (n) => new Promise((r) => { n.port.onmessage = (e) => r(e.data); }), late = said(node), back = said(echo);
  node.port.postMessage({ flush: true, ratio });
  echo.port.postMessage('read');
  await back;      // the sound's side reads what it is told in order: when this has come back the worklet knows its ratio, before anything is rendered
  src.buffer = tone; src.connect(node); node.connect(ctx.destination); src.start();
  const { delay } = await late, out = await ctx.startRendering();
  const loud = (f, ch) => { const x = out.getChannelData(ch); let s = 0, c = 0; for (let i = 0; i < 44100; i++) { const a = 2 * Math.PI * f * i / 44100; s += x[44100 + i] * Math.sin(a); c += x[44100 + i] * Math.cos(a); } return Math.round(2 * Math.hypot(s, c) / 44100 * 1000) / 1000; };
  return [delay, [0, 1].map((ch) => [loud(hz, ch), loud(hz * ratio, ch)])];
})())"""
# The file handed to the page's own field for a music file, as a chosen one is.
OPEN = "((f) => { const dt = new DataTransfer(); dt.items.add(f); const i = document.getElementById('ka-audiofile'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })"


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(HERE, '..', '..', 'cyklar', 'tests', 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


def shots_dir():
    return os.environ.get('KA_SHOTS') or tempfile.gettempdir()


class Webkit:
    """A page in Safari's engine that does what it is told: webkit-phone run
    with - for its script, asked over its pipes."""

    def __init__(self, proc, name):
        self.proc = proc
        self.name = name
        self.n = 0
        self.pending = {}
        self.lines = []
        self.ready = asyncio.Event()
        self.task = asyncio.ensure_future(self.pump())

    @classmethod
    async def open(cls, binary, url, size, name):
        png = os.path.join(shots_dir(), 'webkit-' + name.replace(' ', '-') + '.png')
        proc = await asyncio.create_subprocess_exec(binary, url, '-', png, size, stdin=asyncio.subprocess.PIPE,
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        w = cls(proc, name)
        await asyncio.wait_for(w.ready.wait(), 60)
        await w.until("document.readyState === 'complete' && typeof KA === 'object'", 20)
        await w.run("window.__errors = []; addEventListener('error', (e) => { if (e.message) window.__errors.push(String(e.message)); });"
                    "addEventListener('unhandledrejection', (e) => { window.__errors.push('rejected: ' + String(e.reason)); });")
        return w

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
        return await self.js('KA.inspect()')

    async def until(self, expr, timeout=8.0):
        end = time.monotonic() + timeout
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

    async def text(self, selector):
        return await self.js(f"(e => e ? e.textContent.replace(/\\s+/g, ' ').trim() : null)(document.querySelector({json.dumps(selector)}))")

    async def shown(self, selector):
        return await self.js(f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(selector)}))")

    async def off_screen(self, selectors):
        """Those of the elements that are not whole on the screen (after scrolling to each)."""
        return await self.js(f"""{json.dumps(selectors)}.filter((s) => {{
          const e = document.querySelector(s);
          if (!e || !e.getClientRects().length) return true;
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          const r = e.getBoundingClientRect();
          return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
        }})""")

    async def shot(self):
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        for _ in range(50):
            if 'SHOT' in self.lines:
                self.lines.remove('SHOT')
                return
            await asyncio.sleep(0.1)

    async def ended(self, label):
        """What the page has to say at the end: its errors, and the texts it asked for that do not exist."""
        check(f'{label}: no errors in Safari\'s engine', await self.js("window.__errors"), [])
        check(f'{label}: every text it asked for exists', await self.js("KA.test.missed"), [])

    async def quit(self):
        if self.proc.returncode is None:
            try:
                self.proc.stdin.write(b'QUIT\n')
                await self.proc.stdin.drain()
                await asyncio.wait_for(self.proc.wait(), 5)
            except Exception:
                self.proc.kill()


async def stand_ins(w, split=True):
    """A page that is already open is made silent, and handed test-ui.py's stand-ins: the network, and (split) the work of telling the voice."""
    await w.run(QUIET + T.BOXES + T.NET + (T.SPLIT if split else '') + "\nKA.test.fetch = __net.fetch; KA.test.blockMs = 300;" + ("KA.test.split = window.__kaTest.split;" if split else '') + '\nreturn "1";')
    await w.js(T.SLIDE + "('ka-vol', 0)")
    if not await w.js("window.__quiet === true && KA.inspect().vol === 0"):
        raise RuntimeError(f'{w.name}: the page could not be made silent')


async def silent(w):
    """The page makes no sound; one that does is stopped at once."""
    s = await w.state()
    if s['sounding'] or s['play'] == 'playing':
        await w.quit()
        raise RuntimeError(f'{w.name}: the page was playing, and was stopped')
    return True


# ── A music file in Safari's engine ─────────────────────────────────────────

async def file():
    w = None
    try:
        w = await Webkit.open(build(), T.URL, '390x664', 'safari file')
        check('Safari\'s engine has what a music file needs', await w.js(
            "[typeof (window.AudioContext || window.webkitAudioContext), typeof (window.OfflineAudioContext || window.webkitOfflineAudioContext), typeof indexedDB, typeof Worker, typeof DataTransfer, typeof (crypto && crypto.subtle && crypto.subtle.digest)]"),
            ['function', 'function', 'object', 'function', 'function', 'function'])
        await stand_ins(w)
        check('the foyer has the button for a music file, on the screen', [await w.text('#ka-openmusic'), await w.off_screen(['#ka-openmusic', '.ka-musicrow .ka-note'])], ['Open a music file…', []])
        await w.js(OPEN + '(' + WAV + f"('The Larks - Morning Train.wav', 60, [[{T.MUSIC_HZ}, 0.25], [{T.VOICE_HZ}, 0.25]]))")
        await w.until("KA.inspect().view === 'stage'", 20)
        await silent(w)
        ok = await w.until("KA.inspect().play === 'blocked'", 5)
        await w.until("KA.inspect().words === 'ok'", 8)
        s = await w.state()
        check('a music file is read, and is a song on the stage: its name, its length, its words', [ok, s['view'], s['file'], s['name'], s['by'], round(s['dur'], 3), s['words'], s['fail']],
              [True, 'stage', True, 'Morning Train', 'The Larks', 60.0, 'ok', 0])
        check('with no way out for its sound, as in Safari before a press, the page says so: nothing sounds', [s['play'], s['sounding'], s['vol'], await w.shown('#ka-blocked'), await w.text('#ka-blocked')], ['blocked', False, 0, True, 'Press play to start.'])
        await w.until("KA.inspect().kept.length === 1", 5)
        check('its music is kept in the browser\'s database', [[k['file'] for k in (await w.state())['kept']]], [[44 + 2 * 60 * 44100]])
        strip = await w.js("(r => [Math.round(r.height), r.left >= 0, r.right <= innerWidth])(document.getElementById('ka-screen').getBoundingClientRect())")
        check('the phone\'s layout: the strip in the video\'s place, nothing wider than the screen, the words under it with room', [strip, await w.shown('#ka-deck'), await w.shown('#ka-ytbox'), await w.text('#ka-deck-name'),
              await w.js("document.documentElement.scrollWidth <= innerWidth + 1"), await w.js("Math.round(document.getElementById('ka-words').getBoundingClientRect().height) >= 250"),
              await w.js("document.getElementById('ka-words').getBoundingClientRect().top >= document.getElementById('ka-screen').getBoundingClientRect().bottom - 0.5")],
              [[96, True, True], True, False, 'Morning Train', True, True, True])
        check('every control is on the screen', await w.off_screen(['#ka-playbtn', '#ka-againbtn', '#ka-seek', '#ka-vol', '#ka-singerbtn', '#ka-sooner', '#ka-later', '#ka-syncbtn', '#ka-sizebtn', '#ka-editbtn']), [])
        await w.shot()
        await w.click('#ka-singerbtn')
        check('the singer\'s dialog opens, within the screen', [await w.until("document.getElementById('ka-singerdlg').open", 3),
              await w.js("(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.getElementById('ka-singerdlg').getBoundingClientRect())"),
              await w.off_screen(['#ka-singer-go', '#ka-singer-pair'])], [True, True, []])
        check('it has the two models to choose between, each a row on the screen with a button of the page\'s own drawing, Spleeter chosen',
              [await w.js("[...document.querySelectorAll('#ka-singer-models input')].map(i => [i.value, i.checked, Math.round(i.getBoundingClientRect().width), getComputedStyle(i).appearance])"),
               await w.off_screen(['#ka-singer-models .ka-model:nth-of-type(1)', '#ka-singer-models .ka-model:nth-of-type(2) strong', '#ka-singer-models input[value="demucs"]']),
               await w.js("[...document.querySelectorAll('#ka-singer-models .ka-model')].map(l => { const b = document.querySelector('#ka-singerdlg .ka-dialog-body').getBoundingClientRect(), r = l.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right + 0.5 && l.scrollWidth <= l.clientWidth + 1; })")],
              [[['spleeter', True, 18, 'none'], ['demucs', False, 18, 'none']], [], [True, True]])
        await w.click('#ka-singer-models input[value="demucs"]')
        check('Demucs chosen at a press is marked and kept', [await w.js("[...document.querySelectorAll('#ka-singer-models input')].map(i => i.checked)"), (await w.state())['choice'],
              await w.js("getComputedStyle(document.querySelector('.ka-model:has(input:checked)')).backgroundColor !== getComputedStyle(document.querySelector('.ka-model:not(:has(input:checked))')).backgroundColor")], [[False, True], 'demucs', True])
        await w.click('#ka-singer-go')
        ok = await w.until("KA.inspect().hasVoice", 10)
        await w.until("KA.inspect().kept[0].voice > 0", 5)
        s = await w.state()
        check('with the voice told from the music (the stand-in\'s, asked as Demucs) the song has its two tracks, and the voice is kept', [ok, await w.js("__split.models"), s['voice'], s['model'], s['singer'], s['tracks'], [k['voice'] for k in s['kept']], await w.text('#ka-say')],
              [True, ['demucs'], 'split', 'demucs', 0, 2, [4 * 60 * 44100], 'The singer can be turned down now.'])
        check('the dialog says which model did it, and the offer to do it again with the other is on the screen', [await w.text('#ka-singer-donetext'), await w.text('#ka-singer-again'), await w.off_screen(['#ka-singer-again', '#ka-singer-remove'])],
              ['The singer’s voice has been told from the music by Demucs: the slider beside the volume turns it down, or up.', 'Do it again with Spleeter', []])
        # the music without the singer, as a file (handed to the test where a browser would write it to the disk)
        await w.js("(KA.test.onSave = (name, file) => { window.__savedWav = [name, file]; }, 1)")
        await w.click('#ka-singer-save')
        ok = await w.until("!!window.__savedWav", 5)
        check('the music without the singer is written as a WAV file there too: called after the song, as long as it, two channels of 16 bits at 44.1 kHz, with what the stand-in left of the music in it (half) and nothing of the singer; its button is on the screen',
              [ok, await w.text('#ka-singer-save'), await w.off_screen(['#ka-singer-save']), await w.js("""(async () => {
                const [name, f] = window.__savedWav;
                const d = new DataView(await f.arrayBuffer());
                const word = (at) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
                const loud = (hz) => {
                  let s = 0, c = 0;
                  for (let i = 0; i < 44100; i++) { const x = d.getInt16(44 + 4 * i, true) / 32768, a = 2 * Math.PI * hz * i / 44100; s += x * Math.sin(a); c += x * Math.cos(a); }
                  return Math.round(2 * Math.hypot(s, c) / 44100 * 1000) / 1000;
                };
                return [name, f.type, f.size, word(0), word(8), d.getUint16(20, true), d.getUint16(22, true), d.getUint32(24, true), d.getUint16(34, true), d.getUint32(40, true), loud(%d), loud(%d)];
              })()""" % (T.MUSIC_HZ, T.VOICE_HZ))],
              [True, 'Save the music without the singer', [], ['The Larks - Morning Train (instrumental).wav', 'audio/wav', 44 + 4 * 60 * 44100, 'RIFF', 'WAVE', 1, 2, 44100, 16, 4 * 60 * 44100, 0.125, 0]])
        await w.shot()
        await silent(w)
        await w.click('#ka-singerdlg [data-close]')
        check('and its slider, on the screen', [await w.shown('#ka-singerbox'), await w.shown('#ka-singerbtn'), await w.text('#ka-singerval'), await w.off_screen(['#ka-singerlevel', '#ka-singermore'])], [True, False, 'Singer 0 %', []])
        check('no box of the browser\'s own was shown', await w.js("__boxes"), 0)
        await w.ended('a music file')
    finally:
        if w:
            await w.quit()


# ── A video's song in Safari's engine ───────────────────────────────────────

async def moved(w, t):
    """The video, which stands still, is at t, the page has drawn that, and the lines have slid to their places."""
    await w.js(f"(__yt.players[0].pauseVideo(), __yt.players[0].t = {t}, 1)")
    ok = await w.until(f"KA.inspect().time === {t} && KA.inspect().goal === -1", 5)
    await w.js("(s => (s.value = s.value > 500 ? 0 : 1000, 1))(document.getElementById('ka-seek'))")      # the bar, put elsewhere: the page puts it right as it draws
    ok = await w.until(f"Number(document.getElementById('ka-seek').value) === Math.round({t} / KA.inspect().dur * 1000)", 5) and ok
    if not (await w.until(T.AT_REST, 5) and ok):
        raise RuntimeError(f'{w.name}: the page has not drawn {t} s')


async def song():
    w = None
    try:
        w = await Webkit.open(build(), T.URL, '390x664', 'safari song')
        check('Safari\'s engine has what a song and its link are made with', await w.js("[typeof CompressionStream, typeof AudioWorkletNode, 'wakeLock' in navigator, CSS.supports('overflow', 'clip'), typeof HTMLElement.prototype.showPopover]"),
              ['function', 'function', True, True, 'function'])
        await stand_ins(w)
        await w.run(T.TUBE + '\nKA.test.YT = window.__YT; return "1";')
        await w.js(f"(q => {{ q.value = 'https://youtu.be/{T.WORDS}'; q.form.requestSubmit(); return 1; }})(document.getElementById('ka-q'))")
        ok = await w.until("KA.inspect().words === 'ok' && KA.inspect().play === 'playing'", 10)
        await moved(w, 3)
        s = await w.state()
        check('a video\'s song, its words timed one by one: before the singing what is to be sung, how long it is until then, and a way past it; under the bar where there is singing',
              [ok, s['timedBy'], s['byWord'], await w.js("[...document.querySelectorAll('.ka-line-card.is-focus span')].map(e => e.textContent)"), await w.text('#ka-wait-time'), await w.shown('#ka-skip'), await w.js(T.MAP)],
              [True, 'word', True, ['Lamplight', 'The Larks', ''], '0:21', True, [['', 30, 20], ['', 82.5, 10]]])
        await w.shot()
        await w.click('#ka-skip')
        a = [(await w.state())['time'], await w.js("document.querySelector('.ka-line.is-focus').dataset.count")]
        fills = []
        for t in (24.3, 25.35, 27.7):
            await moved(w, t)
            fills.append(await w.js(T.FILLED))
        check('the way past it goes to the count-in, and each word fills by its own time', [a, fills], [[21, '3'], [[0, [50]], [1, [50]], [3, [50]]]])
        await w.click('.ka-line:nth-child(5)')
        s = await w.state()
        a = [s['time'], await w.until(T.AT_REST, 5), await w.js("[...document.querySelectorAll('.ka-line.is-focus .ka-w')].map(e => e.textContent).join(' ')")]
        await w.js("(document.querySelector('.ka-line:last-child').scrollIntoView({ block: 'nearest' }), 1)")
        check('a line pressed is gone to, and stays in the middle though the browser brings another into sight', [a, await w.js(T.AT_REST)], [[36.4, True, 'Nobody at all'], True])
        await w.js("(s => { s.value = 420; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-seek'))")
        a = [await w.js(T.TIP), await w.js("(t => t.left >= 0 && t.right <= innerWidth)(document.getElementById('ka-seektip').getBoundingClientRect())")]
        await w.js("(document.getElementById('ka-seek').dispatchEvent(new Event('change', { bubbles: true })), 1)")
        check('the bar held says what is sung there, on the screen; let go, the song goes there', [a, await w.js(T.TIP), round((await w.state())['time'], 1)], [['0:33 Who will put it out tonight', True], None, 33.6])
        await w.click('#ka-repeatbtn')
        await w.click('#ka-repeatbtn')
        check('and a line is repeated', [(await w.state())['loop'], await w.text('#ka-repeatbtn')], [[3, 3], 'Stop repeating'])
        await w.shot()
        await w.click('#ka-repeatbtn')
        check('every control is on the screen, and nothing is wider than it', [await w.off_screen(['#ka-playbtn', '#ka-seek', '#ka-vol', '#ka-voice-off', '#ka-tempodown', '#ka-tempoval', '#ka-tempoup', '#ka-repeatbtn', '#ka-sooner', '#ka-later', '#ka-syncbtn', '#ka-sizebtn', '#ka-listbtn', '#ka-editbtn']),
              await w.js("document.documentElement.scrollWidth <= innerWidth + 1")], [[], True])

        # links
        check('a link to the song is packed and read again there: the words by their number; words that somebody has changed line by line, deflated',
              await w.js(r"""(async () => {
                const by = await KA_LINK.pack(KA.song()), a = await KA_LINK.read('#' + by);
                const own = KA_MODEL.song(JSON.parse(JSON.stringify(KA.song())));
                own.lines.forEach((l, i) => { l.text = l.text && 'Ljus på köksbordet \u{1F56F} ' + i; });
                const packed = await KA_LINK.pack(own), b = await KA_LINK.read('#' + packed);
                return [a.v, a.number, /&w=d\./.test(packed), b.song.lines.length === own.lines.length && b.song.lines.every((l, i) => l.t === own.lines[i].t && l.text === own.lines[i].text)];
              })()"""), [T.WORDS, 42, True, True])
        await w.js(f"(location.hash = {json.dumps('#' + LINK)}, 1)")
        a = [await w.until("document.getElementById('ka-ask').open", 5), await w.text('#ka-ask-title')]
        await w.click('#ka-ask-yes')
        await w.until("KA.song().lines.length === 7", 3)
        check('one packed elsewhere, opened there: the page asks, since the song is in the list with other words, and takes them', [a, await w.js("KA.song().lines.map(l => [l.t, l.text])"), await w.js('location.hash')],
              [[True, 'Other words to Lamplight'], LINES, '#v=' + T.WORDS])
        await w.shot()

        # tonight's list
        await w.click('#ka-songsbtn')
        await w.click('#ka-minelist [data-add]')
        await w.js("(i => { i.value = 'Anna'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.querySelector('.ka-turn-who'))")
        a = [await w.js(T.TURNS), await w.off_screen(['.ka-turn-who', '.ka-turn-go', '#ka-turns [data-turn="off"]', '#ka-qadd'])]
        await w.shot()
        await w.click('.ka-turn-go')
        await w.until("KA.inspect().view === 'stage'", 5)
        check('tonight\'s list: a song put on it with a name, on the screen, and its turn taken', [a, (await w.state())['who'], await w.text('#ka-now'), len((await w.state())['tonight'])], [[[['Anna', 'Lamplight', 'The Larks']], []], 'Anna', 'Anna: Lamplight · The Larks', 0])

        # a music file's key
        up = 2 ** (3 / 12)
        late, sides = await w.js(SHIFT + f"(440, {up})", 60)
        check('the worklet that moves the key, in Safari\'s sound: a tone three semitones higher, as loud as it was, on both sides, and nothing left where it was', [0 < late < 11025, [[x < 0.005, abs(y - 0.25) < 0.005] for x, y in sides]], [True, [[True, True]] * 2])
        check('no box of the browser\'s own was shown', await w.js("__boxes"), 0)
        await w.ended('a video\'s song')
    finally:
        if w:
            await w.quit()


# ── The guests' phones, and the editor's undoing ────────────────────────────

async def guests():
    port = T.a_port()
    relay = subprocess.Popen(['node', os.path.join(T.ROOT, 'cyklar', 'tests', 'relay-local.mjs'), str(port)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    relay.stdout.readline()
    at = f"window.__kvotRelay = 'ws://127.0.0.1:{port}'; return '1';"
    w = g = None
    write = "((s, v) => { const i = document.querySelector(s); i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })"
    try:
        w = await Webkit.open(build(), T.URL, '834x1112', 'safari party')
        await stand_ins(w)
        await w.run(T.TUBE + '\nKA.test.YT = window.__YT; return "1";')
        await w.run(at)
        await w.js(f"(location.hash = '#v={T.LARKS}', 1)")
        await w.until("KA.inspect().words === 'ok'", 10)
        await w.click('#ka-editbtn')
        first = await w.js(T.TEXTS_NOW)
        await w.js(write + "('#ka-rows .ka-row-text', 'Something else')")
        a = (await w.js(T.TEXTS_NOW))[0]
        await w.js("(document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true })), 1)")
        check('a line changed is had back by Cmd-Z, with the keyboard in it', [a, await w.js(T.TEXTS_NOW) == first, await w.js(T.WHERE)], ['Something else', True, [0, 'text']])
        await w.click('#ka-histredo')
        check('and done again by its button', (await w.js(T.TEXTS_NOW))[0], 'Something else')
        await w.click('#ka-songsbtn')
        await w.run('KA.inspect(); document.getElementById("ka-langbtn").click(); document.getElementById("ka-langbtn").click(); return "1";')      # the button for the phones is drawn now that there is a relay
        await w.click('#ka-phonesbtn')
        check('the room is open, with its square', [await w.until("KA.inspect().room && KA.inspect().room.state === 'open'", 15), await w.shown('#ka-qr svg')], [True, True])
        code = (await w.state())['room']['code']
        await w.shot()

        g = await Webkit.open(build(), T.URL, '390x664', 'safari guest')
        await stand_ins(g)
        await g.run(at)
        await g.js(f"(location.hash = '#r={code}', 1)")
        check('a phone comes in', [await g.until("!!KA.inspect().guest && KA.inspect().guest.state === 'open' && !document.getElementById('ka-guest-in').hidden", 15), await w.until("KA.inspect().room.phones === 1", 5)], [True, True])
        await g.js(write + "('#ka-guest-who', 'Anna')")
        await g.click('#ka-minelist .ka-song-go')
        check('its song is on the list', [await w.until("KA.inspect().tonight.length === 1", 8), (await w.state())['tonight'][0][:2], await g.until("document.querySelectorAll('#ka-guest-list li').length === 1", 5), await g.text('#ka-guest-now')], [True, ['Anna', 'Morning Train'], True, 'You are next: Morning Train'])
        check('the phone’s page is within its screen', [await g.off_screen(['#ka-guest-who', '#ka-q', '#ka-qgo', '#ka-guest-leave', '#ka-guest-list li', '#ka-minelist .ka-song-go']), await g.js("document.documentElement.scrollWidth <= innerWidth + 1")], [[], True])
        await g.shot()
        await g.click('#ka-guest-list [data-off]')
        check('and is taken back', await w.until("KA.inspect().tonight.length === 0", 8))
        await w.click('#ka-room-close')
        check('the room closed, the phone is told', await g.until("KA.inspect().guest.state === 'gone'", 10))
        await w.ended('the page that plays')
        await g.ended('the guest’s page')
    finally:
        relay.terminate()
        for x in (w, g):
            if x:
                await x.quit()


# ── The voice told from the music by the real thing, in Safari's engine ─────

# ── Two faults that were Safari's in particular ─────────────────────────────

# What the page writes of a music file is under way until the page goes, once: as where the disk is slow, or the file long.
SLOW_PUT = """{ let once = false; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) {
  const r = put.apply(this, a), store = this;
  if (store.name === 'audio' && !once) { once = true; window.__writing = true; (function more() { try { store.get('nothing').onsuccess = more; } catch (e) { window.__writing = false; } })(); }
  return r; }; }
addEventListener('pagehide', (e) => { sessionStorage.setItem('left', JSON.stringify([e.persisted, window.__writing === true])); });
return "1";"""
# Another page asks the same database for something: what it is told, or nothing in five seconds.
ASKED = """Promise.race([new Promise((r) => setTimeout(() => r('no answer'), 5000)), new Promise((done) => {
  const q = indexedDB.open('karaoke', 1); q.onerror = () => done('error');
  q.onsuccess = () => { const t = q.result.transaction(['audio', 'meta'], 'readwrite').objectStore('meta').getAllKeys(); t.onsuccess = () => done(t.result.length); t.onerror = () => done('error'); }; })])"""


async def mended():
    w = None
    try:
        w = await Webkit.open(build(), T.URL, '1100x800', 'safari left')
        await stand_ins(w)
        await w.run(SLOW_PUT)
        await w.js(OPEN + '(' + WAV + f"('The Larks - Morning Train.wav', 5, [[{T.MUSIC_HZ}, 0.25]]))")
        await w.until("window.__writing === true", 20)
        await w.run(f"setTimeout(() => {{ location.href = '{T.URL}?next'; }}, 20); return '1';")
        await w.until("location.search === '?next' && document.readyState === 'complete' && typeof KA === 'object'", 20)
        check('the page left by a link while it keeps a music file: Safari keeps it, and the next page has its answer from the database all the same', [await w.js("JSON.parse(sessionStorage.getItem('left'))"), await w.js(ASKED, 20)], [[True, True], 0])
        await w.js("(setTimeout(() => history.back(), 20), 1)")
        await w.until("location.search === '' && !!window.__quiet", 15)
        check('back at the first, which was kept as it stood: the file is written after all', [await w.until("KA.inspect().kept.length === 1 && KA.inspect().kept[0].file > 0", 10), (await w.state())['view'], await w.js(ASKED, 20)], [True, 'stage', 1])
        await silent(w)
        await w.ended('a page left and come back to')
        await w.quit()

        w = await Webkit.open(build(), T.URL, '1100x800', 'safari editor')
        await stand_ins(w)
        await w.js("(localStorage.setItem('karaoke.v2', " + json.dumps(json.dumps({'old': True, 'songs': [T.a_file_song('file-0123456789abcdef')]})) + "), window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage, key: 'karaoke.v2', newValue: localStorage.getItem('karaoke.v2') })), 1)")
        await w.until("!!document.querySelector('#ka-minelist .ka-song-go')", 5)
        await w.click('#ka-minelist .ka-song-go')
        await w.until("KA.inspect().view === 'stage' && KA.inspect().words === 'ok'", 8)
        await w.click('#ka-editbtn')
        # written as with the keys (the field tells of it as it is left), and the keyboard goes on to the words beside it
        goes = """((n, time, to) => { const field = (k, c) => document.querySelector(`#ka-rows .ka-row:nth-child(${k}) ${c}`), a = field(n, '.ka-row-t'), b = field(to, '.ka-row-text'), says = b.value;
          a.focus(); a.select(); document.execCommand('insertText', false, time); b.focus();
          const on = document.activeElement; return [on === b && b.isConnected, on.value === says, [...document.querySelectorAll('.ka-row-text')].map((e) => e.value).join() === KA.song().lines.map((l) => l.text).join()]; })"""
        check('a time written in the editor, and on to the words of the same line: the keyboard is there', [await w.js(goes + "(2, '0:08.2', 2)"), await w.js("KA.song().lines[1].t")], [[True, True, True], 8.2])
        check('and where the line goes to another place by it, whether its own words are gone on to or another line’s', [await w.js(goes + "(2, '0:12', 2)"), await w.js(goes + "(1, '0:13', 4)")], [[True, True, True], [True, True, True]])
        await w.ended('the editor')
    finally:
        if w:
            await w.quit()


async def real():
    w = None
    try:
        w = await Webkit.open(build(), T.URL, '1280x800', 'safari real')
        await stand_ins(w, split=False)
        await w.js(OPEN + '(' + WAV + f"('Night Noise.wav', 12, [[0, 0.2], [{T.VOICE_HZ}, 0.2]]))")
        await w.until("KA.inspect().view === 'stage'", 20)
        await silent(w)
        await w.until("KA.inspect().play === 'blocked'", 5)
        check('the song is on the stage', [(await w.state())['name'], round((await w.state())['dur'], 2)], ['Night Noise', 12.0])
        await w.click('#ka-singerbtn')
        await w.click('#ka-singer-go')
        t0 = time.monotonic()
        seen = set()
        while time.monotonic() - t0 < 900:
            s = await w.state()
            seen.add(s['split']['phase'])
            if s['hasVoice'] or s['split']['error']:
                break
            await asyncio.sleep(0.5)
        took = time.monotonic() - t0
        s = await w.state()
        await silent(w)
        check(f'the model is fetched, checked and run in Safari\'s engine: the voice is told from the music ({took:.0f} s with the fetching)', [s['split']['error'], await w.text('#ka-singernote'), s['voice'], s['hasVoice'], s['tracks'], 'work' in seen],
              ['', '', 'split', True, 2, True])
        await w.until("KA.inspect().kept.length && KA.inspect().kept[0].voice > 0", 5)
        check('and kept with the song', [[k['voice'] for k in (await w.state())['kept']], (await w.state())['model']], [[4 * 12 * 44100], 'spleeter'])
        await w.shot()
        # the same song again, with Demucs
        check('the dialog offers Demucs', await w.text('#ka-singer-again'), 'Do it again with Demucs')
        await w.click('#ka-singer-again')
        t0 = time.monotonic()
        seen, engines = set(), set()
        while time.monotonic() - t0 < 1800:
            s = await w.state()
            seen.add(s['split']['phase'])
            engines.add(s['split']['engine'])
            if (not s['split']['on']) and (s['model'] == 'demucs' or s['split']['error']):
                break
            await asyncio.sleep(0.5)
        took = time.monotonic() - t0
        s = await w.state()
        await silent(w)
        engine = s['split']['engine']
        print(f'   (Demucs ran on {engine!r} in Safari\'s engine: {took:.0f} s with the fetching, for 12 s of music)')
        check('Demucs is fetched, checked and run in Safari\'s engine, on the graphics processor or in WebAssembly: the voice is the song\'s now, told by Demucs',
              [s['split']['error'], await w.text('#ka-singernote'), s['voice'], s['model'], s['hasVoice'], s['tracks'], 'work' in seen, engine in ('webgpu', 'wasm'), await w.text('#ka-singer-again')],
              ['', '', 'split', 'demucs', True, 2, True, True, 'Do it again with Spleeter'])
        await w.shot()
        await w.ended('the real thing')
    finally:
        if w:
            await w.quit()


async def main():
    which = sys.argv[1:] or ['song', 'file', 'guests', 'mended']
    for name in which:
        if name not in ('song', 'file', 'guests', 'mended', 'real'):
            sys.exit(f'no section {name}: song, file, guests, mended, real')
    for name in which:
        print(f'\n== {name}')
        try:
            await globals()[name]()
        except Exception as e:
            traceback.print_exc()
            check(f'{name} ran to its end', repr(e)[:200], None)
    print(f'\n{T.checks - len(T.failures)}/{T.checks} checks passed')
    if T.failures:
        print('failed:\n  ' + '\n  '.join(T.failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
