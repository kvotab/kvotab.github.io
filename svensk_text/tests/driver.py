"""What test-ui.py drives svensk_text.html with: headless Chrome over its
DevTools port, real keys and a real mouse.

Every part of the test has a browser context and a window of its own, so that
the parts keep nothing in each other's storage and can run at the same time.
Nothing is given a length of time to happen in: the page is asked until the
thing is so, and a press waits for its target to be there, to stand still and
to be what the pointer reaches.

The page is given stand-ins, so that nothing of the test's leaves it:

- window.__tr, Chrome's built-in translator. It says 'downloadable' until
  create(), reports a download, and answers "SV " and the English, in one
  line as the real one does (it turns line breaks into blanks); or, with
  __tr.recorded, what Google answered for the sample's sentences; or what
  __tr.mt says. __tr.hold makes it keep its answers until __tr.go(), and
  __tr.fail makes it fail. __tr.calls is what it was asked.
- window.__saved, the files saved, as { name, bytes }, bytes in base 64.
- window.__clip, what was copied; __clip.refuse refuses.
"""
import asyncio
import base64
import json
import os
import sys
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('ST_HTTP_PORT', '8851'))
CDP = int(os.environ.get('ST_CDP_PORT', '9351'))
PAGE = f'http://127.0.0.1:{HTTP}/' + os.environ.get('ST_PAGE', 'svensk_text.html')
# At once where a thing is so already, and LIMIT seconds at the most; three times that for a page to load, which
# is what takes longest on a machine at work.
LIMIT = float(os.environ.get('ST_WAIT', '20'))
ASK = 0.03
# To try the waits: the page's own thread slowed so many times (ST_SLOW).
SLOW = float(os.environ.get('ST_SLOW', '0'))

STANDINS = r"""
(() => {
  const T = window.__tr = {
    calls: [], waiting: [], hold: false, fail: '', recorded: false, mt: {}, state: 'downloadable', made: 0,
    go() { T.hold = false; const w = T.waiting; T.waiting = []; for (const f of w) f(); },
  };
  window.Translator = {
    availability: async ({ sourceLanguage, targetLanguage }) => (sourceLanguage === 'en' && targetLanguage === 'sv' ? T.state : 'unavailable'),
    create: async ({ monitor }) => {
      T.made++;
      if (T.state === 'downloadable') {
        const target = new EventTarget();
        if (monitor) monitor(target);
        for (const v of [0, 0.5, 1]) { await Promise.resolve(); const e = new Event('downloadprogress'); e.loaded = v; target.dispatchEvent(e); }
        T.state = 'available';
      }
      return { translate: async t => {
        T.calls.push(t);
        if (T.hold) await new Promise(r => T.waiting.push(r));
        if (T.fail) throw new Error(T.fail);
        const s = t.replace(/\s*\n\s*/g, ' ');
        return T.mt[s] || (T.recorded && ST_CORE.SAMPLE_GOOGLE[s]) || 'SV ' + s;
      } };
    },
  };
  window.__saved = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.hasAttribute('download')) { click.call(this); return; }
    const name = this.download;
    fetch(this.href).then(r => r.arrayBuffer()).then(b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); window.__saved.push({ name, bytes: btoa(s) }); });
  };
  window.__clip = { text: null, refuse: false };
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) C.writeText = async t => { if (window.__clip.refuse) throw new DOMException('Write permission denied.', 'NotAllowedError'); window.__clip.text = String(t); };
})();
"""
NO_TRANSLATOR = "Object.defineProperty(window, 'Translator', { value: undefined, configurable: true, writable: true });"

# key: (the virtual key code, the code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '), 'F2': (113, 'F2', None),
    'ArrowUp': (38, 'ArrowUp', None), 'ArrowDown': (40, 'ArrowDown', None), '/': (191, 'Slash', '/'), '?': (191, 'Slash', '?'),
}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8
# The page asks for Command on a Mac and Ctrl elsewhere; the browser runs where the test runs.
CMD = META if sys.platform == 'darwin' else CTRL


class Never(Exception):
    """Something a part cannot go on without did not come."""


class Hub:
    """The browser: one socket, and the tabs on it."""

    def __init__(self, ws):
        self.ws, self.n, self.waiting, self.tabs = ws, 0, {}, {}

    async def call(self, method, params=None, sid=None):
        self.n += 1
        i, msg = self.n, {'id': self.n, 'method': method, 'params': params or {}}
        if sid:
            msg['sessionId'] = sid
        self.waiting[i] = asyncio.get_running_loop().create_future()
        await self.ws.send(json.dumps(msg))
        r = await asyncio.wait_for(self.waiting[i], 120)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"].get("message")}')
        return r.get('result', {})

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                f = self.waiting.pop(r['id'], None)
                if f and not f.done():
                    f.set_result(r)
            elif r.get('sessionId') in self.tabs:
                self.tabs[r['sessionId']].event(r['method'], r['params'])


class Tab:
    """A page in a context of its own, and the checks made on it."""

    def __init__(self, hub, part):
        self.hub, self.part = hub, part
        self.sid = self.ctx = None
        self.errors, self.boxes, self.lines, self.failed, self.checks = [], [], [], [], 0

    # --- the page ---------------------------------------------------------------
    def event(self, method, p):
        if method == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        # An action's handler that throws is caught by the site's dispatcher and only logged.
        elif method == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'assert'):
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in p['args'])[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.boxes.append(p.get('type'))
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))

    async def call(self, method, params=None):
        return await self.hub.call(method, params, self.sid)

    async def open(self, w=1400, h=950, phone=False, scripts=(STANDINS,), url=PAGE, kept=None, theme='light'):
        """A new page. kept: what the browser has in its storage from before, { key: text }."""
        self.ctx = (await self.hub.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        tid = (await self.hub.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.ctx, 'newWindow': True}))['targetId']
        self.sid = (await self.hub.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
        self.hub.tabs[self.sid] = self
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable', 'DOM.enable'):
            await self.call(m)
        await self.size(w, h, phone)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        if SLOW:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        first = {'kvot-theme': theme, **(kept or {})}
        await self.script("if (!sessionStorage.getItem('st-begun')) { sessionStorage.setItem('st-begun', '1'); for (const [k, v] of Object.entries("
                          + json.dumps(first) + ")) localStorage.setItem(k, v); }")
        for s in scripts:
            await self.script(s)
        await self.call('Page.navigate', {'url': url})
        await self.need("document.readyState === 'complete' && (typeof ST === 'undefined' || !!ST.S.p)", 'the page', 3 * LIMIT)

    async def script(self, source):
        return (await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': source}))['identifier']

    async def size(self, w, h, phone=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if phone else 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})

    async def reload(self):
        await self.ev('window.__before = true')
        await self.call('Page.reload')
        await self.need("!window.__before && document.readyState === 'complete' && typeof ST !== 'undefined' && !!ST.S.p", 'the page, loaded again', 3 * LIMIT)

    async def close(self):
        if self.ctx:
            await self.hub.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})
            self.hub.tabs.pop(self.sid, None)
            self.ctx = self.sid = None

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    # --- waiting ------------------------------------------------------------------
    async def settle(self, expr, want, limit=LIMIT):
        """The page asked until the expression gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + limit
        while True:
            got = await self.ev(expr)
            if got == want or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def need(self, expr, what, limit=LIMIT):
        got = await self.settle(expr, True, limit)
        if got is not True:
            raise Never(f'{what} never came ({got!r}); script errors: {self.errors}')

    # --- checks ---------------------------------------------------------------------
    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {self.part}: {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failed.append(f'{self.part}: {label}')

    async def sees(self, label, expr, want=True):
        """A check of what the page comes to."""
        self.check(label, await self.settle(expr, want), want)

    # --- hands ------------------------------------------------------------------------
    async def spot(self, sel, part=None):
        """The middle of a control that is shown, stands still and is what the pointer reaches there. part: 0..1 across it."""
        js = f"""(() => {{ const e = document.querySelector({json.dumps(sel)}); if (!e || !e.getClientRects().length) return null;
          const v = e.getBoundingClientRect(), box = document.querySelector('#st-content'), c = box && box.contains(e) ? box.getBoundingClientRect() : {{ top: 0, bottom: innerHeight }};
          const bring = () => e.scrollIntoView({{ block: 'center', behavior: 'instant' }});
          const look = () => {{ const b = e.getBoundingClientRect(), x = b.x + b.width * {0.5 if part is None else part}, y = b.y + b.height / 2, at = document.elementFromPoint(x, y);
            return at && (at === e || e.contains(at) || at.contains(e)) ? [x, y] : [x, y, at ? at.className || at.tagName : 'nothing']; }};
          if (v.top < c.top || v.bottom > c.bottom) bring();
          // Under the bar that stays over the list: scrolled out from under it, as one would.
          if (look().length > 2) bring();
          return look(); }})()"""
        end, last = time.monotonic() + LIMIT, None
        while time.monotonic() < end:
            got = await self.ev(js)
            if isinstance(got, list) and len(got) == 2 and got == last:
                return got
            last = got
            await asyncio.sleep(ASK)
        raise Never(f'{sel} could not be pressed ({last!r}); script errors: {self.errors}')

    async def click(self, sel, count=1, mods=0, part=None):
        x, y = await self.spot(sel, part)
        await self.mouse('mouseMoved', x, y)
        for k in range(1, count + 1):
            await self.mouse('mousePressed', x, y, button='left', clickCount=k, modifiers=mods)
            await self.mouse('mouseReleased', x, y, button='left', clickCount=k, modifiers=mods)

    async def mouse(self, kind, x, y, **more):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **more})

    async def key(self, key, mods=0):
        vk, code, text = KEYS.get(key) or (ord(key.upper()), 'Key' + key.upper(), key)
        if mods & (CTRL | META):
            text = None
        p = {'key': key, 'code': code, 'modifiers': mods, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk}
        # An editing command of the system's, which a key sent this way does not bring by itself.
        more = {'commands': ['selectAll']} if mods == CMD and key.lower() == 'a' else {}
        await self.call('Input.dispatchKeyEvent', {'type': 'keyDown' if text else 'rawKeyDown', **p, **({'text': text} if text else {}), **more})
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', **p})

    async def type(self, text):
        await self.call('Input.insertText', {'text': text})

    async def write(self, sel, text):
        """A field emptied and written in, by a click and the keyboard."""
        await self.click(sel)
        await self.ev(f"document.querySelector({json.dumps(sel)}).select()")
        await (self.type(text) if text else self.key('Backspace'))

    async def choose(self, sel, value):
        """A choice in a list, or a box ticked or not, as the hand makes it. (Its menu is the system's, which no test reaches.)"""
        await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(sel)}), v = {json.dumps(value)}; if (typeof v === 'boolean') {{ if (e.checked !== v) e.click(); return; }}"
                      " e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); })()")

    async def files(self, sel, *paths):
        root = (await self.call('DOM.getDocument'))['root']['nodeId']
        node = (await self.call('DOM.querySelector', {'nodeId': root, 'selector': sel}))['nodeId']
        await self.call('DOM.setFileInputFiles', {'nodeId': node, 'files': [str(p) for p in paths]})

    async def picture(self, path):
        """For looking at: a picture of the page as it is."""
        with open(path, 'wb') as f:
            f.write(base64.b64decode((await self.call('Page.captureScreenshot', {'format': 'png'}))['data']))


KEYS['Backspace'] = (8, 'Backspace', None)


async def play(parts, names, at_once=4):
    """The parts named, or all of them, at_once at a time; their lines are printed part by part. Returns the exit status."""
    unknown = [n for n in names if n not in parts]
    if unknown:
        print(f'No part {", ".join(unknown)}. There are: {", ".join(parts)}')
        return 2
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30))
    checks, failed, took, begun = 0, [], {}, time.monotonic()
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024) as ws:
        hub = Hub(ws)
        pump = asyncio.create_task(hub.pump())
        room = asyncio.Semaphore(at_once)

        async def one(name):
            async with room:
                t, at = Tab(hub, name), time.monotonic()
                try:
                    await parts[name](t)
                except Exception as e:                                           # the part stops here, as a failed check that says why
                    t.check(f'gets to its end ({type(e).__name__}: {e})', False)
                finally:
                    try:
                        await t.close()
                    except Exception:
                        pass
                took[name] = time.monotonic() - at
                return t
        for done in asyncio.as_completed([one(n) for n in (names or parts)]):
            t = await done
            print('\n'.join(t.lines), flush=True)
            checks += t.checks
            failed += t.failed
        pump.cancel()
    print('\n' + ' · '.join(f'{name} {s:.0f} s' for name, s in sorted(took.items(), key=lambda x: -x[1])))
    print(f'{checks} checks, {len(failed)} failed, {time.monotonic() - begun:.0f} s')
    if failed:
        print('FAILED:\n  ' + '\n  '.join(failed))
    return 1 if failed else 0
