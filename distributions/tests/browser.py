"""What the two browser tests of distributions.html, test-ui.py and test-aids.py, share.

A test is a list of parts, each a function that is given a page. A part has a
browser context to itself: a tab and a storage of its own, the page loaded in
it with nothing kept from before. No part sees another's, so they run side by
side, DS_AT_ONCE at a time (three), and any of them can be run by name.

Nothing is given a length of time to happen in. The page tells when it is
done: its short timers (a pause after typing, the saving of the page) and the
jobs its workers have been given are counted by the stand-ins below, and
settled() waits until there are none and two frames have been drawn. What
comes later than that is waited for by what it changes (until), for DS_WAIT
seconds at the most (60).

Nothing reaches the real clipboard or a real file: the page is given
stand-ins, and what it hands them is what is read (window.__clip,
window.__saved). A box of the browser's own is counted and shut.

    DS_HTTP_PORT, DS_CDP_PORT   the server's and Chrome's ports (8851, 9351)
    DS_PATH                     the folder the page is in on that server, for a copy of it ('')
    DS_AT_ONCE                  parts side by side
    DS_WAIT                     seconds a thing is waited for at the most
    DS_SHOTS                    a folder for screenshots
    DS_SLOW                     the page's own thread slowed so many times
"""
import asyncio
import base64
import json
import os
import sys
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('DS_HTTP_PORT', '8851'))
CDP = int(os.environ.get('DS_CDP_PORT', '9351'))
URL = f"http://127.0.0.1:{HTTP}/{os.environ.get('DS_PATH', '')}distributions.html"
AT_ONCE = int(os.environ.get('DS_AT_ONCE', '3'))
LIMIT = float(os.environ.get('DS_WAIT', '60'))
SHOTS = os.environ.get('DS_SHOTS')
SLOW = float(os.environ.get('DS_SLOW', '0'))
ASK = 0.05

STANDINS = r"""
(() => {
  /* what the page has still to do: its timers of up to two seconds, and its workers' jobs */
  const set = window.setTimeout;
  const clear = window.clearTimeout;
  const live = new Set();
  const late = window.__late = new Set();
  let jobs = 0;
  window.setTimeout = function (f, ms, ...rest) {
    const id = set.call(window, (...a) => { live.delete(id); late.delete(id); if (typeof f === 'function') f(...a); }, ms, ...rest);
    (ms > 2000 ? late : live).add(id);
    return id;
  };
  window.clearTimeout = function (id) { live.delete(id); late.delete(id); clear.call(window, id); };
  const W = window.Worker;
  window.__sent = [];
  window.Worker = class extends W {
    constructor(...a) {
      super(...a);
      this.owed = 0;
      this.addEventListener('message', (e) => { if (e.data && (e.data.type === 'result' || e.data.type === 'error')) { this.owed -= 1; jobs -= 1; } });
    }
    postMessage(...a) { this.owed += 1; jobs += 1; window.__sent.push(a[0] && a[0].type); return super.postMessage(...a); }
    terminate() { jobs -= this.owed; this.owed = 0; return super.terminate(); }
  };
  window.__settled = async (limit) => {
    const end = performance.now() + limit;
    for (let quiet = 0; quiet < 2;) {
      await new Promise((r) => requestAnimationFrame(r));
      quiet = live.size + jobs ? 0 : quiet + 1;
      if (performance.now() > end) return `still ${live.size} timers and ${jobs} jobs`;
    }
    return true;
  };

  /* what is there only for a moment: start() is run, and then() the moment the element's text is what is looked for,
     before anything else happens; its answer, or false if that never comes */
  window.__when = (sel, what, start, then = () => true) => new Promise((done) => {
    const look = () => {
      const e = document.querySelector(sel);
      if (!e || !what.test(e.textContent)) return;
      eye.disconnect();
      clear.call(window, end);
      done(then());
    };
    const eye = new MutationObserver(look);
    const end = set.call(window, () => { eye.disconnect(); done(false); }, 60000);
    eye.observe(document, { childList: true, subtree: true, characterData: true });
    start();
  });

  /* the clipboard: its text, or the picture's kind and size */
  window.__clip = { text: null, kind: '', calls: 0, refuse: false };
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  if (C) {
    C.write = async function (items) {
      window.__clip.calls += 1;
      if (window.__clip.refuse) return no();
      const kind = items[0].types[0];
      const blob = await items[0].getType(kind);
      window.__clip.kind = kind;
      window.__clip.blob = blob;
      window.__clip.text = kind === 'text/plain' ? await blob.text() : null;
      return undefined;
    };
    C.writeText = async function (t) {
      window.__clip.calls += 1;
      if (window.__clip.refuse) return no();
      window.__clip.kind = 'text/plain';
      window.__clip.text = String(t);
      return undefined;
    };
    C.readText = no;
    C.read = no;
  }

  /* the files saved: their names and what is in them */
  window.__saved = [];
  const blobs = new Map();
  const make = URL.createObjectURL;
  URL.createObjectURL = function (b) { const u = make.call(URL, b); blobs.set(u, b); return u; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) { window.__saved.push({ name: this.download, blob: blobs.get(this.href) || null }); return undefined; }
    return click.call(this);
  };
  window.__savedText = async (name) => {
    const f = [...window.__saved].reverse().find((s) => s.name === name);
    return f && f.blob ? f.blob.text() : null;
  };

  /* the page's own module, by the address its <script> has: another address would be another page beside it */
  window.__page = () => import(document.querySelector('script[type=module][src*="distributions/js/ui.js"]').src);
})();
"""

# a field given a value as a person's typing leaves it, or a choice made in a list
SET = ("(sel, v) => { const e = document.querySelector(sel); if (!e) throw new Error('no ' + sel);"
       " e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }")

# where the page keeps its state
KEPT = 'kvot-distributions'

# name: (virtual key code, code, text)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), 'Backspace': (8, 'Backspace', None),
    '/': (191, 'Slash', '/'), 'a': (65, 'KeyA', 'a'), 'z': (90, 'KeyZ', 'z'), 'y': (89, 'KeyY', 'y'),
}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


def near(a, b, rel=1e-6):
    try:
        return abs(float(a) - float(b)) <= rel * max(abs(float(b)), 1e-300)
    except (TypeError, ValueError):
        return False


class Page:
    """One tab, in a browser context of its own."""

    def __init__(self, ws, name):
        self.ws = ws
        self.name = name
        self.n = 0
        self.pending = {}
        self.sid = None
        self.errors = []
        self.dialogs = 0
        self.scripts = []
        self.lines = []
        self.checks = 0
        self.failures = []

    # ---- the browser ----------------------------------------------------------------------
    async def call(self, method, params=None, session=True, timeout=180):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session and self.sid:
            msg['sessionId'] = self.sid
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, timeout)

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            m = r.get('method')
            if m == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:400])
            elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') == 'error':
                self.errors.append('console: ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:400])
            elif m == 'Page.javascriptDialogOpening':
                self.dialogs += 1
                asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': True}))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr, timeout=180):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True}, timeout=timeout)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return res.get('result', {}).get('value')

    async def js(self, body, timeout=180):
        """The body of an async function run in the page; `ui` in it is the page's own module."""
        return await self.ev(f'(async () => {{ const ui = await window.__page(); {body} }})()', timeout)

    async def when(self, sel, pattern, start, then='return true;'):
        """What is there only for a moment: `start` is run in the page, and `then` the moment the element's text has the
        pattern; what `then` gives, or False if the text never has it."""
        return await self.js(f'return window.__when({json.dumps(sel)}, new RegExp({json.dumps(pattern)}), () => {{ {start} }}, () => {{ {then} }});')

    # ---- waiting --------------------------------------------------------------------------
    async def until(self, expr, timeout=None):
        """Asked until the expression is true: at once where it is. True, or what it gave last."""
        end = time.monotonic() + (LIMIT if timeout is None else timeout)
        while True:
            got = await self.ev(expr)
            if got is True or time.monotonic() >= end:
                return got is True
            await asyncio.sleep(ASK)

    async def settled(self, timeout=None):
        """Until the page has nothing more to do. A page still at something after that is a failure of its own."""
        limit = LIMIT if timeout is None else timeout
        got = await self.ev(f'window.__settled({limit * 1000})', timeout=limit + 30)
        if got is not True:
            self.check('the page comes to rest', got, True)
        return got is True

    # ---- the page -------------------------------------------------------------------------
    async def size(self, w, h, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        if await self.ev('typeof window.__settled') == 'function':
            await self.settled()

    async def on_new_document(self, source):
        """What every document starts with, after the stand-ins, in the place of what was given before."""
        for s in self.scripts:
            await self.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': s})
        r = await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + source})
        self.scripts = [r['result']['identifier']]

    READY = ("document.readyState === 'complete' && !!document.querySelector('#dsList .ds-item')"
             " && (!!document.getElementById('dsPlotTop').data || !!document.querySelector('.ds-tabs .active:not([data-tab=chart])'))")

    async def load(self, theme='light', frag='', source='', state=None):
        """The page loaded, by way of about:blank, as an address that differs only after its # loads nothing;
        with what its storage holds, or with a state put there first."""
        kept = f"localStorage.setItem({json.dumps(KEPT)}, {json.dumps(json.dumps(state))});" if state is not None else ''
        await self.on_new_document(f"try{{localStorage.setItem('kvot-theme', {json.dumps(theme)});{kept}}}catch(e){{}};" + source)
        for _ in range(2):
            await self.call('Page.navigate', {'url': 'about:blank'})
            await self.until("location.href === 'about:blank'", 20)
            await self.call('Page.navigate', {'url': URL + frag})
            if await self.until(self.READY, min(LIMIT, 40)):
                await self.settled()
                return True
        self.check('the page comes up', await self.ev('document.readyState'), 'complete, with its distributions')
        return False

    async def tab(self, name):
        await self.ev(f"document.querySelector('.ds-tabs [data-tab=\"{name}\"]').click()")
        await self.settled()

    async def do(self, action, i=0):
        """A press on the i-th control with the action, as a script gives it."""
        got = await self.ev(f"(() => {{ const e = document.querySelectorAll('[data-on-click=\"ds:{action}\"]')[{i}]; if (!e) return 'no ' + {json.dumps(action)}; e.click(); return true; }})()")
        if got is not True:
            self.check(f'the control {action}', got, True)
        await self.settled()

    async def put(self, sel, value):
        """A field filled in, or a choice made in a list, and nothing waited for."""
        got = await self.ev(f'({SET})({json.dumps(sel)}, {json.dumps(value)})')
        if isinstance(got, str) and got.startswith('EXCEPTION'):
            self.check(f'the field {sel}', got, None)

    def setting(self, sel, value):
        """The same as part of a script."""
        return f'({SET})({json.dumps(sel)}, {json.dumps(value)});'

    async def set(self, sel, value):
        """The same, and what follows from it."""
        await self.put(sel, value)
        await self.settled()

    async def tick(self, sel, on=True):
        """A box ticked or not, or a radio button chosen, by a click where it is not so already."""
        await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); if (e.checked !== {json.dumps(on)}) e.click(); }})()")
        await self.settled()

    async def text(self, sel):
        return await self.ev(f"(document.querySelector({json.dumps(sel)}) || {{}}).textContent")

    async def value(self, sel):
        return await self.ev(f"(document.querySelector({json.dumps(sel)}) || {{}}).value")

    async def letters(self):
        """The letters in the list, in its order."""
        return await self.ev("[...document.querySelectorAll('#dsList .ds-letter')].map((e) => e.textContent).join('')")

    async def names(self):
        return await self.ev("[...document.querySelectorAll('#dsList .ds-item-name')].map((e) => e.textContent).join(' | ')")

    async def desc(self):
        """The line under the selected distribution's name in the list."""
        return await self.text('#dsList .ds-item.active .ds-item-desc') or ''

    async def error(self):
        """What the editor says is wrong, or '' for nothing."""
        return await self.ev("(() => { const e = document.getElementById('dsEditorError'); return e && !e.hidden ? e.textContent : ''; })()")

    async def of(self, expr, letter=''):
        """An expression of D, a distribution as the page's engine has it: the selected one, or the one of a letter."""
        which = f"x.letter === {json.dumps(letter)}" if letter else 'x.key === ui.app.state.active'
        return await self.js(f'const it = ui.items().find((x) => {which}); const D = it && it.D; return D ? {expr} : null;')

    async def stat(self, key, letter=''):
        return await self.of(f'D.stats()[{json.dumps(key)}]', letter)

    async def table(self, sel):
        """A table's cells, as text."""
        return await self.ev(f"[...document.querySelector({json.dumps(sel)}).rows].map((r) => [...r.cells].map((c) => c.textContent))")

    async def saved(self, name):
        """The text of a file the page has saved."""
        return await self.ev(f'window.__savedText({json.dumps(name)})')

    # ---- a real mouse and real keys -------------------------------------------------------
    async def press(self, sel, dx=0.5, dy=0.5):
        """The mouse pressed on the middle of an element, once it stands still there with nothing over it."""
        find = f"""(async () => {{
          const e = document.querySelector({json.dumps(sel)});
          if (!e) return 'none';
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          const at = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width * {dx}, r.top + r.height * {dy}]; }};
          for (let i = 0, was = at(); i < 120; i++) {{
            await new Promise((r) => requestAnimationFrame(r));
            const now = at();
            const over = document.elementFromPoint(now[0], now[1]);
            if (Math.abs(now[0] - was[0]) < 0.1 && Math.abs(now[1] - was[1]) < 0.1 && over && (over === e || e.contains(over) || over.contains(e))) return now;
            was = now;
          }}
          return 'covered';
        }})()"""
        at = await self.ev(find)
        if not isinstance(at, list):
            self.check(f'a press on {sel}', at, 'a place to press')
            return
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'clickCount': 1})
        await self.settled()

    async def key(self, name, mods=0, times=1):
        code, where, text = KEYS[name]
        for _ in range(times):
            down = {'type': 'keyDown' if text and not mods & (CTRL | META | ALT) else 'rawKeyDown', 'key': name, 'code': where,
                    'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code, 'modifiers': mods}
            if text and not mods & (CTRL | META | ALT):
                down['text'] = text
            await self.call('Input.dispatchKeyEvent', down)
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': where, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code, 'modifiers': mods})
        await self.settled()

    async def type(self, text):
        """Typed where the keyboard is, a character at a time."""
        for c in text:
            await self.call('Input.insertText', {'text': c})
        await self.settled()

    # ---- what it holds --------------------------------------------------------------------
    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(r['result']['data']))

    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failures.append(label)
        return ok


async def _part(name, body, gate):
    async with gate:
        t0 = time.monotonic()
        info = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30))
        ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=2 ** 28)
        page = Page(ws, name)
        pump = asyncio.ensure_future(page.pump())
        context = None
        try:
            context = (await page.call('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
            tid = (await page.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': context}, session=False))['result']['targetId']
            page.sid = (await page.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}, session=False))['result']['sessionId']
            for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
                await page.call(m)
            await page.call('Network.setCacheDisabled', {'cacheDisabled': True})
            # in front and with the keyboard, whatever other windows the browser has: frames are drawn, and focus moves
            await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
            if SLOW:
                await page.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
            await page.size(1440, 900)
            await body(page)
            page.check('no script error in this part', page.errors, [])
            page.check('nor a box of the browser\'s own', page.dialogs, 0)
        except Exception as e:  # noqa: BLE001 -- a part that breaks off is a failure, and the others go on
            page.check('the part runs to its end', f'{type(e).__name__}: {e}', None)
        finally:
            try:
                if context:
                    await page.call('Target.disposeBrowserContext', {'browserContextId': context}, session=False, timeout=30)
            except Exception:  # noqa: BLE001
                pass
            pump.cancel()
            await ws.close()
        page.took = time.monotonic() - t0
        return page


async def _all(parts):
    gate = asyncio.Semaphore(max(1, AT_ONCE))
    running = [asyncio.ensure_future(_part(name, body, gate)) for name, body in parts]
    pages = []
    for job in running:                 # printed in the list's order, whichever ends first
        page = await job
        print(f'---- {page.name} ({page.took:.0f} s)')
        print('\n'.join(page.lines), flush=True)
        pages.append(page)
    return pages


def main(parts):
    """The parts named on the command line, or all of them; the exit status says whether every check passed."""
    known = dict(parts)
    names = sys.argv[1:] or list(known)
    wrong = [n for n in names if n not in known]
    if wrong:
        sys.exit(f'No part named {", ".join(wrong)}. There are {", ".join(known)}.')
    pages = asyncio.run(_all([(n, known[n]) for n in names]))
    checks = sum(p.checks for p in pages)
    failed = [f'{p.name}: {label}' for p in pages for label in p.failures]
    print(f'\n{checks - len(failed)} of {checks} checks passed')
    for f in failed:
        print(f'  failed: {f}')
    sys.exit(1 if failed else 0)
