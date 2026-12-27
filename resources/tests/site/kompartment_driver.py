"""What several of the Kompartment tests share: windows of the tool in a browser context of their own, driven with real
presses and keys.

    from kompartment_driver import RAN, main

    async def runs(browser):
        page = await browser.open('?model=biosphere.json')
        await page.click("document.querySelector('#run')")
        page.check(await page.wait(RAN), 'the model did not run')

    main(runs)

Each step given to `main` gets a context of its own (`Browser`), which is an incognito window to the browser: nothing
kept by another step, by another test or by a reader is offered in it, and what it keeps goes with it. It may open
several windows in it, which share what the browser keeps for the site as a reader's windows do. So the steps stand on
their own, and three of them run at the same time (SITE_LANES); words on the command line choose steps by name.

Nothing is given a length of time to happen in: `wait` asks the page until the answer is yes, and for LIMIT seconds at
the most; `need` does the same for what a step cannot go on without, and stops the step there, saying what never came
and what the page showed. `click` presses the mouse where the thing is once it has stopped moving, and only where a
press there reaches it. A step that throws is a failure like any other, and what was found before it is still said.

A page that came up without one of its files -- a request the server never answered -- is loaded again, twice at the
most, and the last line says how often.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others.
"""
import asyncio, base64, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
SITE = 'http://127.0.0.1:%d' % HTTP
PAGE = SITE + '/kompartment/index.html'

# The longest anything is waited for, in seconds. No wait takes it unless what it waits for never comes.
LIMIT = float(os.environ.get('SITE_LIMIT', '60'))
# How many steps run at the same time.
LANES = int(os.environ.get('SITE_LANES', '3'))

IDLE = "document.querySelector('#run')?.disabled === false && !document.querySelector('#run-progress.is-on')"
RAN = IDLE + " && /step/.test(document.querySelector('#status')?.textContent || '')"
# What the page says at the moment, over its foot: the last of it, and all of it, each by itself.
SAID = "((n) => (!n || n.hidden ? [] : [...n.children].map((one) => one.textContent)))(document.querySelector('#flash'))"
NOTICE = "(%s.at(-1) ?? '')" % SAID
# The last thing it has said, also where its time on the screen is over: a busy computer reads it late.
LAST_SAID = "(document.querySelector('#flash')?.lastElementChild?.textContent ?? '')"

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason + ' ' + (e.reason?.stack ?? '')));"""

# The browser's own dialogs for files, answered by files of the page's own: an origin's private file system gives handles
# that read and write as a chosen file's do, with no dialog to press. `window.__files` is the names asked for so far, and
# a name put in `window.__next` is what the next one chooses; null there closes it.
FILES = """(() => {
  window.__files = [];
  const dir = () => navigator.storage.getDirectory();
  const answer = async (kind, name) => {
    window.__files.push(kind + ' ' + name);
    if ('__next' in window) { const n = window.__next; delete window.__next; if (n === null) throw new DOMException('closed', 'AbortError'); name = n; }
    return (await dir()).getFileHandle(name, { create: kind === 'save' });
  };
  window.showSaveFilePicker = (o = {}) => answer('save', o.suggestedName ?? 'file');
  window.showOpenFilePicker = async () => [await answer('open', 'model.json')];
  window.__read = async (name) => (await (await (await dir()).getFileHandle(name)).getFile()).text();
  window.__write = async (name, text) => { const to = await (await (await dir()).getFileHandle(name, { create: true })).createWritable(); await to.write(text); await to.close(); return true; };
})();"""

# What the page shows, for the message of a wait that ran out.
WHERE = """(() => { const words = e => (e?.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
  const line = id => { const b = document.querySelector(id); return b && !b.hidden ? words(b) : null; };
  return { page: location.pathname.split('/').pop() + location.search, title: document.title,
           tab: document.querySelector('.tab[aria-selected="true"]')?.dataset.tab ?? null,
           run: words(document.querySelector('#run-progress.is-on')) ? 'going, ' + words(document.querySelector('#run-progress')) : words(document.querySelector('#status')) || 'none',
           windows: [...document.querySelectorAll('dialog[open]')].map(words),
           problems: [...document.querySelectorAll('#error .problem')].map(words), notice: line('#flash'),
           aside: line('#aside-offer'), draft: line('#draft-offer'), errors: window.__errors }; })()"""

# Where to press what the expression names: its place once it has stood still for two frames, and only where a press reaches it.
# A link set over two lines has its first one pressed: the middle of the two is beside both.
PLACE = """(async () => { const find = () => %s;
  let e = find();
  if (!e) return { why: 'it is not there' };
  e.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
  let b = e.getBoundingClientRect(), same = 0;
  for (let k = 0; k < 40; k++) {
    await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 100); });
    e = find();
    if (!e) return { why: 'it is not there' };
    const n = e.getBoundingClientRect();
    const still = n.x === b.x && n.y === b.y && n.width === b.width && n.height === b.height;
    b = n;
    // Twice over: a panel's buttons are put in place the frame after what they stand beside.
    same = still ? same + 1 : 0;
    if (same === 2) break;
  }
  const line = [...e.getClientRects()].find((r) => r.width && r.height) ?? b;
  const x = line.x + line.width / 2, y = line.y + line.height / 2, top = document.elementFromPoint(x, y);
  if (!top || !(e.contains(top) || top.closest('label')?.contains(e))) {
    return { why: !b.width || !b.height ? 'it is not shown'
      : 'it is under ' + (top ? top.tagName.toLowerCase() + (top.id ? '#' + top.id : '') + (top.classList.length ? '.' + [...top.classList].join('.') : '') : 'nothing') };
  }
  window.__pressed = null;
  addEventListener('pointerdown', ev => { const now = find(); window.__pressed = !!now && (now.contains(ev.target) || !!ev.target.closest('label')?.contains(now)); },
                   { capture: true, once: true });
  return { x, y }; })()"""

# The keys the tests press, by name: the code and the number a browser gives each.
KEYS = {'Enter': ('Enter', 13, '\r'), 'Escape': ('Escape', 27, None), 'Tab': ('Tab', 9, None), 'ArrowDown': ('ArrowDown', 40, None),
        'ArrowUp': ('ArrowUp', 38, None), 'ArrowLeft': ('ArrowLeft', 37, None), 'ArrowRight': ('ArrowRight', 39, None),
        'Home': ('Home', 36, None), 'End': ('End', 35, None), 'Delete': ('Delete', 46, None), 'Backspace': ('Backspace', 8, None),
        'PageDown': ('PageDown', 34, None), 'PageUp': ('PageUp', 33, None), ' ': ('Space', 32, ' '), 'F1': ('F1', 112, None)}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


class Browser:
    """A context of the browser's of its own, its windows, and what was found."""

    def __init__(self, ws):
        self.ws, self.n, self.context = ws, 0, None
        self.passed, self.failures, self.again, self.pages = 0, [], 0, []

    async def cmd(self, method, params=None, session=None):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        await self.ws.send(json.dumps(msg))
        while True:
            reply = json.loads(await self.ws.recv())
            if reply.get('id') == mid:
                if 'error' in reply:
                    raise AssertionError('%s: %s' % (method, reply['error'].get('message')))
                return reply
            for page in self.pages:
                if page.session == reply.get('sessionId'):
                    page.heard(reply.get('method'), reply.get('params') or {})

    async def open(self, query='', at=PAGE, size=(1440, 900), files=False, prelude='', ready=True):
        """A new window on the tool, once the model its address names is the one in it."""
        # A window rather than a tab: a tab behind another is not drawn, and hears that it is not.
        target = (await self.cmd('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context, 'newWindow': True,
                                                         'width': size[0], 'height': size[1]}))['result']['targetId']
        session = (await self.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        page = Page(self, target, session)
        self.pages.append(page)
        await page.cmd('Page.enable')
        await page.cmd('Runtime.enable')
        await page.cmd('Network.enable')
        await page.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        await page.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS + (FILES if files else '') + prelude})
        await page.size(*size)
        await page.go(query, at, ready)
        return page

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)
        return bool(condition)


class NoAnswer(dict):
    """What comes of an element, which is an empty object here and so false: a check that something is not there would
    pass whether it is or not. Whether it is there is asked of the page, with `!!`."""

    def __bool__(self):
        raise AssertionError('the page answered with an element, or an empty object, and whether it is there is not to be told from that')


class Page:
    def __init__(self, browser, target, session):
        self.browser, self.target, self.session = browser, target, session
        # What the page asked for, and the requests since it was opened that the server did not answer.
        self.asked, self.lost = {}, []

    async def cmd(self, method, params=None):
        return await self.browser.cmd(method, params, self.session)

    def heard(self, method, said):
        if method == 'Network.requestWillBeSent':
            self.asked[said['requestId']] = said['request']['url']
        elif method == 'Network.loadingFailed' and not said.get('canceled') and said.get('errorText') != 'net::ERR_ABORTED':
            self.lost.append('%s (%s)' % (self.asked.get(said['requestId'], '?').split('/', 3)[-1], said.get('errorText')))

    def check(self, condition, message):
        return self.browser.check(condition, message)

    async def send(self, method, params=None):
        """The same without waiting for the answer, from a page that will not be there to give one."""
        self.browser.n += 1
        await self.browser.ws.send(json.dumps({'id': self.browser.n, 'method': method, 'params': params or {}, 'sessionId': self.session}))

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:600])
        value = result.get('result', {}).get('value')
        return NoAnswer() if value == {} else value

    async def wait(self, expression, seconds=LIMIT):
        """The page asked until the answer is true: at once where it is, and for `seconds` at the most."""
        end = time.monotonic() + seconds
        while True:
            try:
                # Waited for where it is a promise, which is true of itself.
                if await self.ev('(async () => !!(await (%s)))()' % expression):
                    return True
            except AssertionError:
                pass
            if time.monotonic() >= end:
                return False
            await asyncio.sleep(0.04)

    async def where(self):
        try:
            page = json.dumps(await self.ev(WHERE), ensure_ascii=False)
        except AssertionError as e:
            page = str(e)
        return page if not self.lost else '%s; not answered by the server: %s' % (page, ', '.join(self.lost[:6]))

    async def need(self, expression, what, seconds=LIMIT):
        """The same for what a step cannot go on without: the test stops there, saying what never came."""
        if not await self.wait(expression, seconds):
            raise AssertionError('%s, in %d s; the page: %s' % (what, seconds, await self.where()))

    async def size(self, width, height, scale=1, touch=False):
        """The window's size. What is too wide for a phone makes its `innerWidth` wider with it, and its `innerHeight` higher:
        whether something fits is asked of the root element's `clientWidth` and `clientHeight`."""
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': scale, 'mobile': touch})
        await self.cmd('Emulation.setTouchEmulationEnabled', {'enabled': touch})

    async def go(self, query='', at=PAGE, ready=True):
        """The window at an address. `ready` false where the page is not the tool, or is not to start."""
        started = ("document.readyState === 'complete' && document.querySelectorAll('#example option').length > 0 && "
                   "/ \\u2014 Kompartment$/.test(document.title)")
        for load in range(3):
            self.asked, self.lost = {}, []
            await self.cmd('Page.navigate', {'url': at + query})
            if not ready:
                await self.need("document.readyState === 'complete' && location.href !== 'about:blank'", 'the page did not load')
                return
            end = time.monotonic() + LIMIT
            while time.monotonic() < end and not self.lost:
                if await self.wait(started, 0.5):
                    return
            if not self.lost:
                break
            self.browser.again += 1
        raise AssertionError('the page did not open with a model in it; the page: %s' % await self.where())

    async def reload(self):
        """Loaded again, as ⌘R does: the window keeps what is the window's."""
        await self.ev("window.__old = true")
        await self.cmd('Page.reload')
        await self.need("!window.__old && document.readyState === 'complete' && document.querySelectorAll('#example option').length > 0"
                        " && / \\u2014 Kompartment$/.test(document.title)", 'the page did not come back')

    async def close(self):
        """The window closed, as ⌘W does it: the page is told it is going."""
        await self.browser.cmd('Target.closeTarget', {'targetId': self.target})
        self.browser.pages.remove(self)

    async def at(self, expression):
        """Where to press what the expression names, once it is there to be pressed."""
        end = time.monotonic() + LIMIT
        why = 'it is not there'
        while time.monotonic() < end:
            place = await self.ev(PLACE % expression)
            if place and 'x' in place:
                return place['x'], place['y']
            why = (place or {}).get('why', why)
            await asyncio.sleep(0.05)
        raise AssertionError('nothing to press: %s (%s); the page: %s' % (expression, why, await self.where()))

    async def mouse(self, kind, x, y, button='none', clicks=0, **more):
        await self.cmd('Input.dispatchMouseEvent', dict({'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': clicks,
                                                         'buttons': {'left': 1, 'right': 2}.get(button, 0) if kind != 'mouseReleased' else 0}, **more))

    async def click(self, expression, button='left', clicks=1, mods=0, held=0):
        """A press of the mouse on what the expression names, made again if the page moved it from under the press. A person
        holds the button down for a tenth of a second or so (`held`): what is drawn anew meanwhile is not pressed."""
        for _ in range(4):
            x, y = await self.at(expression)
            await self.mouse('mouseMoved', x, y)
            for k in range(1, clicks + 1):
                await self.mouse('mousePressed', x, y, button, k, modifiers=mods)
                await asyncio.sleep(held)
                await self.mouse('mouseReleased', x, y, button, k, modifiers=mods)
            await self.wait('window.__pressed !== null', 2)
            if await self.ev('window.__pressed'):
                return
        raise AssertionError('the page moved it from under every press: %s; the page: %s' % (expression, await self.where()))

    async def drag(self, start, by, steps=8):
        """What the expression names, taken hold of and moved."""
        x, y = await self.at(start)
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y, 'left', 1)
        for k in range(1, steps + 1):
            await self.mouse('mouseMoved', x + by[0] * k / steps, y + by[1] * k / steps, 'left')
        await self.mouse('mouseReleased', x + by[0], y + by[1], 'left', 1)

    async def key(self, name, mods=0):
        """One key pressed and let go: a name of KEYS, or a letter, a digit or a sign."""
        if name in KEYS:
            code, number, text = KEYS[name]
        else:
            code, number, text = ('Key' + name.upper() if name.isalpha() else 'Digit' + name if name.isdigit() else name), ord(name.upper()), name
        down = {'type': 'keyDown', 'key': name, 'code': code, 'windowsVirtualKeyCode': number, 'modifiers': mods}
        if text and not mods & (CTRL | META | ALT):
            down['text'] = text
        # On a Mac it is the menu that marks everything, and a browser with no window has none.
        if name == 'a' and mods == META:
            down['commands'] = ['selectAll']
        await self.cmd('Input.dispatchKeyEvent', down)
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': code, 'windowsVirtualKeyCode': number, 'modifiers': mods})

    async def type(self, text):
        """Text into the box that has the keyboard, as typed."""
        await self.cmd('Input.insertText', {'text': text})

    async def tab(self, name):
        await self.click("document.querySelector('.tab[data-tab=\"%s\"]')" % name)
        await self.need("document.querySelector('#panel-%s').dataset.active === 'true'" % name, 'the %s tab did not come to the front' % name)

    async def command(self, words, there):
        """A window opened by its name, from the box every command is in."""
        await self.key('k', META)
        await self.need("!!document.querySelector('dialog[open] input')", 'the command box did not open')
        await self.type(words)
        await self.need("/%s/i.test(document.querySelector('dialog[open] .is-on, dialog[open] [aria-selected=true]')?.textContent ?? '')" % words.split()[0],
                        'the box does not find %r' % words)
        await self.key('Enter')
        await self.need(there, '%r opens no window' % words)

    async def pick(self, value):
        """A choice in the list at the top."""
        await self.ev("(() => { const s = document.querySelector('#example'); s.value = %s; "
                      "s.dispatchEvent(new Event('change')); return true; })()" % json.dumps(value))

    async def model(self):
        """The model in the page, as the JSON tab has it."""
        await self.tab('model')
        await self.need("(() => { const b = document.querySelector('#json'); return !b.hidden && b.value.length > 10; })()", 'the JSON tab did not show the model')
        return json.loads(await self.ev("document.querySelector('#json').value"))

    async def apply(self, change):
        """The model edited through the JSON tab: `change` is JavaScript on `m`."""
        await self.model()
        await self.ev("(() => { const b = document.querySelector('#json'); const m = JSON.parse(b.value); %s; "
                      "b.value = JSON.stringify(m, null, 2); b.dispatchEvent(new Event('input', {bubbles: true})); return true; })()" % change)
        await self.need("!document.querySelector('#apply').disabled", 'Apply stayed disabled')
        await self.click("document.querySelector('#apply')")
        await self.need("document.querySelector('#apply').disabled", 'Apply did not take the text')
        await self.tab('build')

    async def shot(self, path):
        """A picture of the window, for a look at what a test sees."""
        reply = await self.cmd('Page.captureScreenshot', {'format': 'png'})
        with open(path, 'wb') as f:
            f.write(base64.b64decode(reply['result']['data']))

    async def quiet(self):
        """What the page raised, none of which any test expects."""
        self.check(await self.ev('window.__errors.length') == 0, 'the page raised: %s' % await self.ev('window.__errors'))


async def _step(step, address, lanes):
    """One step in a context of its own. What it found, and how often a page was loaded again."""
    async with lanes, websockets.connect(address, max_size=None) as ws:
        browser = Browser(ws)
        browser.context = (await browser.cmd('Target.createBrowserContext'))['result']['browserContextId']
        began = time.monotonic()
        try:
            await step(browser)
        except Exception as error:  # noqa: BLE001 -- whatever stopped it is what was found
            browser.failures.append('%s stopped: %s: %s' % (step.__name__, type(error).__name__, error))
        finally:
            for page in list(browser.pages):
                await browser.cmd('Target.closeTarget', {'targetId': page.target})
            await browser.cmd('Target.disposeBrowserContext', {'browserContextId': browser.context})
        print('  %-24s %2d of %2d in %.0f s' % (step.__name__, browser.passed, browser.passed + len(browser.failures), time.monotonic() - began), flush=True)
        return browser


async def _run(steps):
    address = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))['webSocketDebuggerUrl']
    lanes = asyncio.Semaphore(LANES)
    found = await asyncio.gather(*(_step(step, address, lanes) for step in steps))
    for browser in found:
        for f in browser.failures:
            print('FAIL', f)
    passed, failed, again = (sum(n) for n in zip(*((b.passed, len(b.failures), b.again) for b in found)))
    print('%d/%d checks passed%s' % (passed, passed + failed, ', a page loaded again %d times for a file that did not come' % again if again else ''))
    return 1 if failed else 0


def main(*steps):
    words = sys.argv[1:]
    chosen = [s for s in steps if not words or any(w in s.__name__ for w in words)]
    if not chosen:
        sys.exit('no step is called %s; there are %s' % (' or '.join(words), ', '.join(s.__name__ for s in steps)))
    sys.exit(asyncio.run(_run(chosen)))
