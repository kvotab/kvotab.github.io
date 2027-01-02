#!/usr/bin/env python3
"""logn.html in a real browser: that what is typed, pressed and chosen reaches the arithmetic, and that what the
arithmetic answers is what the page shows.

The Node tests prove the numbers and the rules, which have no page in them. This proves the wiring, with real keys, a
real mouse and a finger: the metrics and their fields, the data, the distributions, the chart and what is read off it,
copying and saving, what is kept between visits and in a link, the pasted table, the lines for other programs, the
(i) panels, the page at nine sizes, and the page on paper.

The parts are independent of each other. All of them, or those named, so that several can run side by side:

    python3 logn/tests/test-ui.py
    python3 logn/tests/test-ui.py metrics fields

Start the server and the browser first (README.md in this folder), on ports 8813 and 9313 or on others named by
LOGN_HTTP_PORT and LOGN_CDP_PORT. Every run has a browser context of its own, so nothing it keeps meets another run's.
Nothing reaches the real clipboard or a real file: the page is given stand-ins, and what it hands them is what is read.

With LOGN_SHOTS=<folder> the parts `windows` and `phones` save a picture of each size. Exit status is 0 when every check
passes.
"""
import asyncio
import base64
import io
import json
import math
import os
import re
import sys
import time
import urllib.request
import zipfile
from statistics import NormalDist

import websockets

HTTP = int(os.environ.get('LOGN_HTTP_PORT', '8813'))
CDP = int(os.environ.get('LOGN_CDP_PORT', '9313'))
URL = f'http://127.0.0.1:{HTTP}/{os.environ.get("LOGN_PATH", "")}logn.html'
SHOTS = os.environ.get('LOGN_SHOTS')
# Nothing is given a length of time to happen in: the page is asked until the thing is so, for LIMIT seconds at the
# most, ASK seconds between two askings. LOGN_SLOW slows the page's own thread so many times, to try the waits.
LIMIT = float(os.environ.get('LOGN_WAIT', '20'))
ASK = 0.03
SLOW = float(os.environ.get('LOGN_SLOW', '0'))

checks = 0
failures = []
part_name = ''


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {part_name}: {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(f'{part_name}: {label}')
    return ok


def near(label, got, want, rel=6e-5):
    """A number the page shows, a text of five digits, against one worked out here."""
    try:
        value = float(str(got).replace(' %', '').replace('−', '-'))
        ok = abs(value - want) <= rel * abs(want) if want else abs(value) < 1e-12
    except ValueError:
        ok = False
    return check(label, True if ok else got, True if ok else want)


# --- a lognormal, worked out here -------------------------------------------------------------------------------------

Z = NormalDist()


def pct(mu, sigma, p):
    return math.exp(mu + sigma * Z.inv_cdf(p / 100))


def below(mu, sigma, x):
    return Z.cdf((math.log(x) - mu) / sigma)


def stats(mu, sigma):
    v = math.expm1(sigma ** 2)
    cv = math.sqrt(v)
    mean = math.exp(mu + sigma ** 2 / 2)
    return {'mu': mu, 'sigma': sigma, 'mean': mean, 'median': math.exp(mu), 'mode': math.exp(mu - sigma ** 2),
            'sd': mean * cv, 'variance': (mean * cv) ** 2, 'gsd': math.exp(sigma), 'cv': cv,
            'error_factor': math.exp(1.645 * sigma), 'skewness': (math.exp(sigma ** 2) + 2) * cv,
            'kurtosis': math.exp(4 * sigma ** 2) + 2 * math.exp(3 * sigma ** 2) + 3 * math.exp(2 * sigma ** 2) - 6,
            'entropy': mu + 0.5 * math.log(2 * math.pi * math.e * sigma ** 2)}


# --- the browser ------------------------------------------------------------------------------------------------------

# What every document of the test starts with: a clipboard and a way of saving files that keep what they are handed, and
# a count of what is typed.
STANDINS = r"""
(() => {
  window.__clip = { text: null, type: null, refuse: false, calls: 0 };
  window.__saved = [];
  /* what is said at the foot of the window, also when it has gone again: most of it does after four seconds */
  window.__told = [];
  addEventListener('DOMContentLoaded', () => {
    const at = document.getElementById('message');
    if (at) new MutationObserver(() => { if (at.textContent) window.__told.push(at.textContent); }).observe(at, { childList: true });
  });
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  const base64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 9000) s += String.fromCharCode(...b.subarray(i, i + 9000)); return btoa(s); };
  if (C) {
    C.writeText = async (t) => { window.__clip.calls += 1; if (window.__clip.refuse) return no(); window.__clip.text = String(t); window.__clip.type = 'text'; return undefined; };
    C.write = async (items) => {
      window.__clip.calls += 1;
      if (window.__clip.refuse) return no();
      const [type] = items[0].types, blob = await items[0].getType(type);
      window.__clip.text = await base64(blob); window.__clip.type = type;
      return undefined;
    };
    C.readText = no; C.read = no;
  }
  const exec = Document.prototype.execCommand;
  Document.prototype.execCommand = function (command, ...rest) { return /^(copy|cut)$/i.test(command) ? false : exec.call(this, command, ...rest); };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const name = this.download;
    fetch(this.href).then((r) => r.blob()).then(async (blob) => window.__saved.push({ name, type: blob.type, base64: await base64(blob) }));
    return undefined;
  };
  window.__typed = 0;
  document.addEventListener('input', () => { window.__typed += 1; }, true);
})();
"""

READY = ("document.readyState === 'complete' && !!window.KvotInfo && !!window.Plotly"
         " && document.querySelectorAll('#dist-tabs .dist-tab').length > 0"
         " && (!!document.getElementById('chart')._fullLayout || !document.getElementById('chart-empty').hidden)")

KEYS = {'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
        'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None),
        'ArrowDown': (40, 'ArrowDown', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None)}
SHIFT = 8


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.pending = ws, 0, {}
        self.sid = self.tid = self.context = None
        self.errors, self.console, self.boxes = [], [], 0
        self.theme_script = None

    async def call(self, method, params=None, browser=False):
        self.n += 1
        message = {'id': self.n, 'method': method, 'params': params or {}}
        if self.sid and not browser:
            message['sessionId'] = self.sid
        future = asyncio.get_event_loop().create_future()
        self.pending[self.n] = future
        await self.ws.send(json.dumps(message))
        return await asyncio.wait_for(future, 300)

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            method = r.get('method')
            if method == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif method == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'warning', 'assert'):
                self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            elif method == 'Page.javascriptDialogOpening':
                self.boxes += 1
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))
            if r.get('id') in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expression):
        r = (await self.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})).get('result', {})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def settle(self, expression, want=True, limit=None):
        """The page asked until the expression gives what is wanted. What it gave last, for a check to judge."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expression)
            if got == want or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def told(self, text):
        """The text where the page has said it since it was last asked here, though it may have gone again; else what it says."""
        if await self.settle("(() => { const said = window.__told.includes(%s); if (said) window.__told.length = 0; return said; })()" % json.dumps(text)):
            return text
        return await self.ev(MESSAGE)

    async def until(self, expression, will_do, limit=None):
        """The same, until a function says that what it gives will do."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expression)
            if will_do(got) or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    # --- opening ---

    async def size(self, width, height):
        phone = width < 700
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})
        # a page that says nothing of phones, as an empty one, is 980 px wide on them: there is nothing to wait for there
        await self.settle(f"{'!document.querySelector(\"meta[name=viewport]\") || ' if phone else ''}window.innerWidth === {width} && window.innerHeight === {height}")

    async def goto(self, fragment='', ready=READY):
        """The page loaded afresh at an address: by way of about:blank, since an address that differs only after its #
        loads nothing."""
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.settle('location.href', 'about:blank')
        await self.call('Page.navigate', {'url': URL + fragment})
        got = await self.settle(ready, True, 60)
        if got is not True:
            raise RuntimeError(f'the page did not come up: {got!r} {self.errors} {self.console[-3:]}')

    async def fresh(self, fragment='', width=1500, height=950, theme='light', ready=READY):
        """A tab of its own with nothing kept from before, and the page in it."""
        await self.close()
        self.tid = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context}, browser=True))['result']['targetId']
        self.sid = (await self.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}, browser=True))['result']['sessionId']
        for domain in ('Runtime', 'Page', 'Network'):
            await self.call(f'{domain}.enable')
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, {'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        await self.size(width, height)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS})
        await self.call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/resources/css/kvot-info.css'})
        await self.settle("location.pathname.endsWith('.css') && document.readyState === 'complete'")
        await self.ev(f"localStorage.clear(); localStorage.setItem('kvot-theme', '{theme}')")
        await self.goto(fragment, ready)

    async def close(self):
        if self.tid:
            await self.call('Target.closeTarget', {'targetId': self.tid}, browser=True)
        self.tid = self.sid = None

    # --- acting ---

    async def at(self, selector):
        """The middle of an element, waited for until it stands still and is what a press there reaches."""
        spot = ("(() => { const e = document.querySelector(%s); if (!e) return 'not there'; let r = e.getBoundingClientRect(); if (!r.width) return 'not shown';"
                # clear of the header and the footer, which lie over the page; but a menu, a message and the (i) panel stay
                # where they are, and an open menu is shut by the page being scrolled
                " if (!e.closest('.menu, #message, .info-panel')) { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); r = e.getBoundingClientRect();"
                " const top = 60, foot = innerHeight - 50; if (r.top < top) scrollBy(0, r.top - top - 60); else if (r.bottom > foot) scrollBy(0, r.bottom - foot + 60); r = e.getBoundingClientRect(); }"
                " const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);"
                " return hit && (hit === e || e.contains(hit)) ? [x, y] : 'under ' + (hit && (hit.id || hit.className || hit.tagName)); })()" % json.dumps(selector))
        end, was = time.monotonic() + LIMIT, None
        while True:
            got = await self.ev(spot)
            if isinstance(got, list) and got == was:
                return got
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {selector}: {got}')
            was = got
            await asyncio.sleep(ASK)

    async def mouse(self, kind, x, y, **more):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **more})

    async def press(self, selector, times=1):
        x, y = await self.at(selector)
        await self.mouse('mouseMoved', x, y)
        for n in range(1, times + 1):
            await self.mouse('mousePressed', x, y, button='left', clickCount=n)
            await self.mouse('mouseReleased', x, y, button='left', clickCount=n)

    async def double(self, x, y):
        """A double click: its four events sent one after another without waiting for the page in between, since the two
        presses are one only within 300 ms."""
        await self.mouse('mouseMoved', x, y)
        await asyncio.gather(*[self.mouse(kind, x, y, button='left', buttons=int(kind == 'mousePressed'), clickCount=n) for n in (1, 2) for kind in ('mousePressed', 'mouseReleased')])

    async def key(self, name, mods=0, times=1):
        code, where, text = KEYS[name]
        for _ in range(times):
            down = {'type': 'keyDown' if text else 'rawKeyDown', 'key': name, 'code': where, 'windowsVirtualKeyCode': code, 'modifiers': mods}
            if text:
                down['text'] = text
            await self.call('Input.dispatchKeyEvent', down)
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': where, 'windowsVirtualKeyCode': code, 'modifiers': mods})

    async def type(self, text):
        """Typed where the keyboard is, one character after another."""
        for c in text:
            await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': c, 'text': c, 'unmodifiedText': c})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': c})

    async def fill(self, selector, text, leave=False):
        """A field's text typed over what it holds; the field then left, where asked."""
        await self.ev("(() => { const e = document.querySelector(%s); e.focus(); e.select(); })()" % json.dumps(selector))
        if text:
            await self.type(text)
        else:
            await self.ev("document.execCommand('delete')")
        if leave:
            await self.ev('document.activeElement.blur()')

    async def paste(self, selector, text):
        """A text put into a field at once, as a paste does."""
        await self.ev("(() => { const e = document.querySelector(%s); e.focus(); e.select(); })()" % json.dumps(selector))
        await self.call('Input.insertText', {'text': text})

    async def choose(self, selector, value):
        await self.ev("(() => { const e = document.querySelector(%s); e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()"
                      % (json.dumps(selector), json.dumps(value)))

    async def menu(self, button, item):
        """An item of a menu, by its text."""
        await self.press(f'#{button}')
        await self.settle("!!document.querySelector('.menu:popover-open')")
        n = await self.ev("[...document.querySelectorAll('.menu:popover-open .menu-item')].findIndex((e) => e.textContent === %s)" % json.dumps(item))
        await self.ev(f"document.querySelectorAll('.menu:popover-open .menu-item')[{n}].dataset.test = 'this'")
        await self.press('.menu:popover-open .menu-item[data-test="this"]')
        await self.ev("document.querySelectorAll('[data-test]').forEach((e) => { delete e.dataset.test; })")

    async def copied(self, act):
        """What an action puts on the clipboard."""
        await self.ev('window.__clip.text = null')
        await act
        return await self.until('window.__clip.text', lambda text: text is not None)

    async def saved(self, act):
        """The file an action hands the visitor: its name, its type and its bytes."""
        await self.ev('window.__saved.length = 0')
        await act
        got = await self.until('window.__saved[0] || null', lambda file: file is not None)
        return (got['name'], got['type'], base64.b64decode(got['base64'])) if got else ('', '', b'')

    async def printed(self, width, height):
        """How many pages the browser's own printing makes of it, on paper so many inches wide and high."""
        r = await self.call('Page.printToPDF', {'paperWidth': width, 'paperHeight': height, 'printBackground': True})
        return len(re.findall(rb'/Type\s*/Page\b(?!s)', base64.b64decode(r['result']['data'])))

    # --- reading ---

    async def text(self, selector):
        return await self.ev("(document.querySelector(%s) || {}).textContent" % json.dumps(selector))

    async def result(self, key):
        return await self.text(f'#res-{key}')

    async def shown(self, selector):
        return await self.ev("[...document.querySelectorAll(%s)].some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')" % json.dumps(selector))


STATUS = "document.getElementById('input-status').textContent"
MESSAGE = "document.getElementById('message').textContent"
CHOSEN = "[...document.querySelectorAll('#metrics .pill[aria-pressed=true]')].map((e) => e.dataset.id)"
FIELDS = "Object.fromEntries([...document.querySelectorAll('#metric-panels [data-field]')].map((e) => [e.dataset.slot + e.dataset.field, e.value]))"
TABS = "[...document.querySelectorAll('.dist-tab')].map((t) => { const n = t.querySelector('.dist-name'); return n.value === undefined || n.tagName === 'BUTTON' ? n.textContent : '*' + n.value; })"
PARTS = "document.getElementById('chart').data.map((t) => t.meta.letter + ' ' + t.meta.part)"
MENU = "!!document.querySelector('.menu:popover-open')"
FOCUS = "(() => { const e = document.activeElement; return e.id || e.dataset.id || e.dataset.letter || e.className || e.tagName; })()"
ROW = "Object.fromEntries([...document.querySelectorAll('%s .value')].map((v) => [v.querySelector('.value-name').textContent, v.querySelector('.value-number').textContent]))"


async def value(page, key, want, rel=6e-5):
    """A result, waited for until it is the number wanted."""
    def good(text):
        try:
            return abs(float(str(text).replace(' %', '')) - want) <= rel * abs(want)
        except ValueError:
            return False
    return await page.until(f"document.getElementById('res-{key}').textContent", good)


# --- the parts --------------------------------------------------------------------------------------------------------

async def load(page):
    await page.fresh()
    check('one distribution, μ = 0 and σ = 1', [await page.ev(TABS), await page.ev(CHOSEN), await page.ev(FIELDS)], [['*A'], ['mu', 'sigma'], {'1mu': '0', '2sigma': '1'}])
    for key, want in stats(0, 1).items():
        near(f'{key} of it', await page.result(key), want)
    row = await page.ev(ROW % '#percentile-values')
    check('five percentiles', list(row), ['P5', 'P25', 'P50', 'P75', 'P95'])
    check('the median marked among them', await page.ev("[...document.querySelectorAll('#percentile-values .is-median .value-name')].map((e) => e.textContent)"), ['P50'])
    for name, got in row.items():
        near(f'{name} of it', got, pct(0, 1, float(name[1:])))
    check('nothing is said of what is right', [await page.ev(STATUS), await page.ev(MESSAGE)], ['', ''])
    check('the comparison, the data and the product are not there', [await page.shown(s) for s in ('#compare-sec', '#data-band', '#product-band', '#legend', '#link-note', '#computed-for', '#share-between', '#chart-settings')], [False] * 8)
    check('what is folded', await page.ev("Object.fromEntries([...document.querySelectorAll('#logn details')].map((d) => [d.id.replace('-details', ''), d.open]))"),
          {'results': True, 'chart': True, 'compare': True, 'code': False, 'table': False, 'equations': False})
    check('and Start again has nothing to do', await page.ev("document.getElementById('start-again').disabled"))
    keys = "Object.keys(localStorage).filter((key) => key.startsWith('logn.'))"
    await page.goto()       # left and opened again: what is to be kept is written at the latest as a page is left
    check('a visit in which nothing is done leaves nothing in the browser', await page.ev(keys), [])
    await page.ev("(() => { const section = document.getElementById('code-details'); section.open = true; section.open = false; })()")
    await page.goto()
    check('nor does a section opened and folded again', await page.ev(keys), [])
    check('the inputs, the results and the chart are in the window together', await page.ev(
        "['#inputs', '#results', '#chart-frame'].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top > 43 && r.bottom < innerHeight - 31; })"))
    wanted = await page.ev("[...document.getElementById('equations').querySelectorAll('td, h3')].length")
    await page.press('#equations-details > summary')
    check('the equations are set', await page.until("document.querySelectorAll('#equations mjx-container').length", lambda n: isinstance(n, int) and n > 30) > 30 and wanted > 30)
    check('without an error in one of them', await page.ev("document.querySelectorAll('mjx-merror, [data-mjx-error]').length"), 0)
    check('the page is described as what it is', await page.ev("[document.title, document.querySelector('meta[name=description]').content === document.querySelector('meta[property=\"og:description\"]').content]"), ['Lognormal Conversions — kvot ab', True])


async def info(page):
    await page.fresh('#A=mean:5,sd:2&B=data:1+2+3+4+5+6+7+8+9&C=product:A*B')
    audit = await page.ev('KvotInfo.audit()')
    check('every (i) has a text, every "Read more" a place, none is inside a summary', [audit['noTopic'], audit['brokenMore'], audit['inSummary']], [[], [], []])
    # each (i) there is opened, and its text measured against its panel
    opened = ("Object.fromEntries([...document.querySelectorAll('[data-info-key] .info-btn')].map((b) => { b.click(); const e = document.querySelector('.info-panel-body');"
              " const got = !e ? 'does not open' : e.scrollWidth > e.clientWidth ? 'wider than the panel' : ''; b.click(); return [b.closest('[data-info-key]').dataset.infoKey, got]; }))")
    slots = await page.ev(opened)
    for letter in ('B', 'C'):
        await page.ev(f"document.querySelector('.dist-name[data-letter={letter}]').click()")
        slots.update(await page.ev(opened))
    for metric in ('mu', 'sigma', 'mean', 'SD', 'GM', 'GSD', 'mode', 'CV', 'error', 'percentile', 'pair', 'minmax'):
        await page.ev(f"document.querySelector('.pill[data-id={metric}]').click()")
        slots.update(await page.ev(opened))
    check('and every text an (i)', audit['topics'], len(slots))
    check('each opens, with its text no wider than its panel', {key: got for key, got in slots.items() if got}, {})
    await page.ev("document.querySelector('.pill[data-id=mu]').click()")
    await page.press('[data-info-key="metric:mu"] .info-btn')
    await page.settle("!!document.querySelector('.info-panel')")
    box = await page.ev("(() => { const r = document.querySelector('.info-panel').getBoundingClientRect(); return [r.top, innerHeight - r.bottom, innerWidth - r.right < 20]; })()")
    check('its panel stands between the header and the footer, at the right', box, [43, 31, True])
    check('with its title', await page.text('.info-panel-title'), 'μ, the mean of ln x')
    await page.key('Escape')
    check('Escape shuts it', await page.settle("!document.querySelector('.info-panel')"))
    await page.press('[data-info-key="sec:chart"] .info-btn')
    chosen = "[...document.querySelectorAll('.info-choices dt.is-current')].map((e) => e.textContent)"
    check('a list of choices marks the ones in force', await page.settle(chosen, ['logarithmic', 'PDF over CDF']), ['logarithmic', 'PDF over CDF'])
    await page.choose('#axis', 'linear')
    await page.choose('#curves', 'plot')
    check('and follows them', await page.settle(chosen, ['linear', 'probability plot']), ['linear', 'probability plot'])
    await page.press('.info-panel-close')
    await page.settle("!document.querySelector('.info-panel')")
    check('the equations are folded', await page.ev("document.getElementById('equations-details').open"), False)
    await page.press('[data-info-key="metric:sigma"] .info-btn')
    await page.press('.info-panel-more')
    check('"Read more" opens them and brings its heading into view', await page.settle(
        "document.getElementById('equations-details').open && (() => { const r = document.getElementById('eq-spread').getBoundingClientRect(); return r.top >= 43 && r.top < innerHeight - 60; })()"))
    await page.key('Escape')
    check('no tooltips but on the buttons that have no text', await page.ev(
        "[...document.querySelectorAll('#logn [title]')].filter((e) => !e.closest('.kvot-fullwin, .kvot-fullwin-home, #chart') && !e.matches('.dot, .dist-close')).map((e) => e.outerHTML.slice(0, 80))"), [])
    check('no control inside a summary', await page.ev(
        "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], button, input, label, select, textarea, [tabindex]')).length"), 0)
    off = ("[...document.querySelectorAll('.kvot-info-sec > details')].filter((d) => { const s = d.querySelector('summary'), b = d.previousElementSibling.querySelector('.info-btn');"
           " if (!s.getClientRects().length) return false; const r = s.getBoundingClientRect(), q = b.getBoundingClientRect();"
           " return Math.abs((q.top + q.bottom) / 2 - (r.top + r.bottom) / 2) > 1 || Math.abs(r.right - q.right - 13) > 1; }).map((d) => d.id)")
    check('the headings\' (i)s are on their line, at its end', await page.settle(off, []), [])


async def metrics(page):
    await page.fresh('#A=mu:1.2,sigma:0.5')
    s = stats(1.2, 0.5)
    fields = lambda want: page.until(FIELDS, lambda got: isinstance(got, dict) and list(got) == want)
    await page.fill('#field-2-sigma', '0,50')
    await page.press('.pill[data-id="GM"]')
    got = await fields(['1GM', '2sigma'])
    near('gm in place of μ starts at the median', got.get('1GM'), s['median'], 1e-9)
    check('σ keeps what is typed, as it was typed', got.get('2sigma'), '0,50')
    check('the change is said', await page.ev(STATUS), 'Now with gm instead of μ: each of them gives the median.')
    near('and nothing has moved', await page.result('mean'), s['mean'])
    check('the mouse is taken to the new field, its number to type over', [await page.ev(FOCUS), await page.ev('getSelection().toString()')], ['field-1-GM', got.get('1GM')])
    await page.press('.pill[data-id="mean"]')
    said = 'Now with the mean instead of σ: two numbers fix a lognormal, and σ was chosen first.'
    check('the two clicked last are the two chosen', [await page.settle(CHOSEN, ['mean', 'GM']), await page.ev(STATUS)], [['mean', 'GM'], said])
    near('still nothing has moved', await page.result('sigma'), 0.5)
    for chain, want in ((('SD', 'mode'), ['mode', 'SD']), (('CV', 'GM'), ['GM', 'CV']), (('percentile', 'error'), ['percentile', 'error'])):
        for metric in chain:
            await page.press(f'.pill[data-id="{metric}"]')
        got = await page.until(CHOSEN, lambda g: isinstance(g, list) and sorted(g) == sorted(want))
        check(f'{chain[0]}, then {chain[1]}: these two', sorted(got), sorted(want))
        for key in ('mu', 'sigma', 'mean', 'sd'):
            near(f'{key} is where it was, given by {" and ".join(chain)}', await page.result(key), s[key])
    await page.press('.pill[data-id="pair"]')
    got = await fields(['1p', '1x', '2p', '2x'])
    check('two percentiles: P5 and P95', [got.get('1p'), got.get('2p')], ['5', '95'])
    near('with the values they have', got.get('1x'), pct(1.2, 0.5, 5), 1e-9)
    near('both of them', got.get('2x'), pct(1.2, 0.5, 95), 1e-9)
    check('and one pill for the two', await page.ev(CHOSEN), ['pair'])
    await page.press('.pill[data-id="minmax"]')
    got = await fields(['1min', '1max', '1p'])
    check('an interval: 90 % of it', got.get('1p'), '90')
    near('from P5', got.get('1min'), pct(1.2, 0.5, 5), 1e-9)
    near('to P95', got.get('1max'), pct(1.2, 0.5, 95), 1e-9)
    near('the same distribution', await page.result('sigma'), 0.5)
    await page.press('.pill[data-id="mu"]')
    got = await fields(['1mu', '2sigma'])
    check('from a whole one to a metric: with the partner it goes with', [await page.ev(CHOSEN), await page.ev(STATUS)], [['mu', 'sigma'], 'The same lognormal, now given by μ and σ.'])
    near('and the number it had', got.get('1mu'), 1.2, 1e-9)
    await page.press('.pill[data-id="mu"]')
    check('a click on a chosen one takes it out', await page.settle(CHOSEN, ['sigma']), ['sigma'])
    check('and there is no distribution', [await page.result('mean'), await page.text('.metric-panel.is-empty')], ['—', 'Choose a second metric above.'])
    check('the chart says what it waits for', await page.text('#chart-empty'), 'The chart is drawn once a distribution is given by two numbers.')
    await page.press('.pill[data-id="mean"]')
    near('the next one starts from the last distribution', (await page.until(FIELDS, lambda g: isinstance(g, dict) and '2mean' in g or '1mean' in g)).get('2mean'), s['mean'], 1e-9)
    await page.press('.pill[data-id="product"]')
    check('a product needs another distribution', await page.told('A product is made of other distributions: add one first.×'), 'A product is made of other distributions: add one first.×')
    check('and the metrics stay', await page.ev(CHOSEN), ['mean', 'sigma'])

    # where the new numbers fit two lognormals, it is the one there was, here the wider
    await page.goto('#A=sigma:2.5,mean:3')
    await page.press('.pill[data-id="percentile"]')
    check('a mean and a percentile in place of σ', await page.settle(CHOSEN, ['mean', 'percentile']), ['mean', 'percentile'])
    near('σ is still what it was', await value(page, 'sigma', 2.5), 2.5)
    check('and that another fits, too, is said', await page.until(STATUS, lambda t: 'Two' in str(t)), 'Two lognormals fit these numbers. This is the one with σ = 2.5.Show σ = 0.78971')

    # the toolbar from the keyboard
    await page.goto('#A=mean:5,sigma:0.5')
    await page.ev("document.querySelector('.pill[data-id=mean]').focus()")
    stops = "document.querySelectorAll('#metrics .pill[tabindex=\"0\"]').length"
    check('one stop of the Tab key', await page.ev(stops), 1)
    await page.key('ArrowRight')
    check('the arrows go along it', await page.ev(FOCUS), 'GM')
    await page.key('ArrowLeft', times=3)
    check('and round its end', await page.ev(FOCUS), 'product')
    await page.key('Home')
    check('Home to the first', await page.ev(FOCUS), 'mu')
    await page.key('End')
    check('End to the last', await page.ev(FOCUS), 'product')
    await page.key('Home')
    await page.key(' ')
    check('the space bar chooses, and the keyboard stays there', [await page.settle(CHOSEN, ['mu', 'sigma']), await page.ev(FOCUS)], [['mu', 'sigma'], 'mu'])
    check('still one stop', await page.ev(stops), 1)


async def fields(page):
    await page.fresh('#A=mean:5,sd:2')
    s2 = math.log1p(0.16)
    near('σ of a mean of 5 and an sd of 2', await page.result('sigma'), math.sqrt(s2))
    await page.fill('#field-1-mean', '2,5')
    near('a comma is a decimal mark', await value(page, 'mean', 2.5), 2.5)
    check('and the page says how it was read', await page.settle("document.getElementById('hint-1').textContent", 'Read as 2.5.'), 'Read as 2.5.')
    await page.fill('#field-1-mean', '3.5e-2')
    near('an exponent', await value(page, 'mean', 0.035), 0.035)
    check('is said nothing of', await page.ev("document.getElementById('hint-1').textContent"), 'The arithmetic mean, above 0.')
    await page.paste('#field-1-mean', '3×10⁻⁵')
    near('and a power of ten out of a text', await value(page, 'mean', 3e-5), 3e-5)

    # a number on its way
    await page.fill('#field-1-mean', '7')
    await value(page, 'mean', 7)
    await page.ev("(() => { const out = document.getElementById('res-mean'), field = document.getElementById('field-1-mean'); let typed = 0; window.__gone = 0; field.addEventListener('input', () => { typed = performance.now(); }, { once: true });"
                  " new MutationObserver((_, self) => { if (out.textContent === '—') { window.__gone = performance.now() - typed; self.disconnect(); } }).observe(out, { childList: true, characterData: true, subtree: true }); })()")
    await page.fill('#field-1-mean', '0')
    check('the numbers stay for half a second where a 0 can be the start of 0.5', await page.until('window.__gone', lambda ms: ms > 0) > 500)
    await page.fill('#field-1-mean', '7')
    await value(page, 'mean', 7)
    await page.ev("window.__bad = 0; new MutationObserver(() => { if (document.querySelector('[aria-invalid=true], #input-status.is-error')) window.__bad += 1; }).observe(document.getElementById('logn'), { subtree: true, attributes: true, childList: true })")
    await page.fill('#field-1-mean', '2e-')
    await asyncio.sleep(0.8)
    check('half a number is no fault while it is typed', [await page.ev('window.__bad'), await page.ev("document.getElementById('field-1-mean').getAttribute('aria-invalid')")], [0, 'false'])
    await page.ev('document.activeElement.blur()')
    check('but it is when the field is left', await page.settle("document.getElementById('field-1-mean').getAttribute('aria-invalid')", 'true'), 'true')
    check('and why', await page.ev(STATUS), 'The mean: “2e-” is not a number.')
    check('its tab is outlined', await page.ev("document.querySelector('.dist-tab').classList.contains('is-wrong')"))
    await page.fill('#field-1-mean', '0.5')
    near('0, 0. and 0.5 on the way: the number at the end', await value(page, 'mean', 0.5), 0.5)
    check('and all is well', [await page.ev(STATUS), await page.ev("document.getElementById('field-1-mean').getAttribute('aria-invalid')")], ['', 'false'])
    await page.fill('#field-1-mean', '')
    check('an empty field is asked for, without red', await page.settle(STATUS, 'Still to fill in: the mean.'), 'Still to fill in: the mean.')
    check('and there are no numbers', [await page.settle("document.getElementById('res-mean').textContent", '—'), await page.ev("document.getElementById('input-status').className")], ['—', ''])
    await page.fill('#field-1-mean', '-3', leave=True)
    check('a mean below 0 is refused', await page.settle(STATUS, 'The mean must be above 0.'), 'The mean must be above 0.')
    check('in red, at its field', await page.ev("[...document.querySelectorAll('[aria-invalid=true]')].map((e) => e.id)"), ['field-1-mean'])

    # why two numbers have no lognormal, and two that fit two
    await page.goto('#A=mean:5,p95:30')
    message = 'P95 cannot be above 19.34 when the mean is 5.'
    check('a percentile too far out is refused with the limit', await page.settle(STATUS, message), message)
    await page.fill('[data-slot="2"][data-field="x"]', '19.34')
    near('and the limit itself is taken', await value(page, 'sigma', 1.6449, 1e-2), 1.6449, 1e-2)
    await page.fill('[data-slot="2"][data-field="x"]', '12')
    z = Z.inv_cdf(0.95)
    root = math.sqrt(z * z - 2 * math.log(12 / 5))
    near('of two lognormals the narrower is shown', await value(page, 'sigma', z - root), z - root)
    check('and said to be one of two', (await page.until(STATUS, lambda t: 'Two' in str(t))).startswith('Two lognormals fit these numbers. This is the one with σ = 0.66781.'))
    await page.press('#input-status .btn')
    near('the button shows the other', await value(page, 'sigma', z + root), z + root)
    near('with the same mean', await page.result('mean'), 5)
    check('and offers the first', (await page.text('#input-status .btn')), 'Show σ = 0.66781')
    check('with the keyboard on it, where it was', await page.ev("(document.activeElement.closest('#input-status') || {}).id + ': ' + document.activeElement.textContent"), 'input-status: Show σ = 0.66781')

    # the arrow keys
    await page.goto('#A=mu:0,sigma:0.35')
    await page.ev("document.getElementById('field-2-sigma').focus()")
    steps = []
    for key, mods in (('ArrowUp', 0), ('ArrowDown', 0), ('ArrowDown', 0), ('ArrowUp', SHIFT)):
        await page.key(key, mods)
        steps.append(await page.ev("document.getElementById('field-2-sigma').value"))
    check('up and down move the last digit, with Shift ten times as far', steps, ['0.36', '0.35', '0.34', '0.44'])
    near('and the results follow', await value(page, 'sigma', 0.44), 0.44)
    await page.fill('#field-2-sigma', '0.02')
    await page.key('ArrowDown', times=2)
    check('never to 0', await page.ev("document.getElementById('field-2-sigma').value"), '0.009')
    await page.fill('#field-1-mu', '0,5')
    await page.key('ArrowDown', times=6)
    check('μ goes below it, and the comma stays', await page.ev("document.getElementById('field-1-mu').value"), '-0,1')

    # digits, unit, percentiles, shares
    await page.goto('#A=gm:3,gsd:2')
    m, s = math.log(3), math.log(2)
    await page.choose('#digits', '10')
    check('ten digits', await page.settle("document.getElementById('res-mu').textContent", '1.098612289'), '1.098612289')
    await page.choose('#digits', '3')
    check('three', await page.settle("document.getElementById('res-mu').textContent", '1.1'), '1.1')
    await page.choose('#digits', '5')
    await page.fill('#unit', 'mg/L')
    check('the unit is with what has it', await page.settle("[...document.querySelectorAll('#numbers .value')].map((v) => v.querySelector('.value-unit').textContent.trim()).filter(Boolean).join(' ')", 'mg/L mg/L mg/L mg/L (mg/L)²'), 'mg/L mg/L mg/L mg/L (mg/L)²')
    check('and along the chart', await page.settle("document.getElementById('chart').layout.xaxis.title.text", 'mg/L'), 'mg/L')
    await page.fill('#percentiles', '2,5 50 97,5')
    row = await page.until(ROW % '#percentile-values', lambda r: isinstance(r, dict) and list(r) == ['P2.5', 'P50', 'P97.5'])
    check('percentiles of one\'s own, with decimal commas', list(row), ['P2.5', 'P50', 'P97.5'])
    await page.fill('#percentiles', '1 99')
    row = await page.until(ROW % '#percentile-values', lambda r: isinstance(r, dict) and list(r) == ['P1', 'P99'])
    near('P99', row.get('P99'), pct(m, s, 99))
    await page.fill('#percentiles', '1 990')
    check('one that is none is said to be', await page.settle("document.getElementById('percentile-note').textContent", 'A percentile is a number above 0 and below 100.'), 'A percentile is a number above 0 and below 100.')
    check('and the good ones stay', list(await page.ev(ROW % '#percentile-values')), ['P1'])
    await page.fill('#percentiles', '5 50 95')
    await page.fill('#share-a', '2')
    near('the share below 2', await value(page, 'share-below', 100 * below(m, s, 2)), 100 * below(m, s, 2))
    near('and above it', await page.result('share-above'), 100 - 100 * below(m, s, 2))
    check('with one value there is no between', await page.shown('#share-between'), False)
    await page.fill('#share-b', '8')
    near('with two, what lies between', await value(page, 'share-between', 100 * (below(m, s, 8) - below(m, s, 2))), 100 * (below(m, s, 8) - below(m, s, 2)))
    near('and above the second', await page.result('share-above'), 100 - 100 * below(m, s, 8))
    check('both are lines in the chart', await page.settle("(document.getElementById('chart').layout.annotations || []).map((a) => a.text)", ['2', '8']), ['2', '8'])
    await page.fill('#share-b', '1', leave=True)
    check('a second below the first is refused', await page.settle("document.getElementById('share-note').textContent", 'The second value must be above the first.'), 'The second value must be above the first.')
    check('at its field', await page.ev("[...document.querySelectorAll('[aria-invalid=true]')].map((e) => e.id)"), ['share-b'])
    check('and the first is worked out alone, in the chart as well', [await page.shown('#share-between'), await page.ev("(document.getElementById('chart').layout.annotations || []).map((a) => a.text)")], [False, ['2']])
    near('the share above it', await page.result('share-above'), 100 - 100 * below(m, s, 2))


async def data(page):
    values = [2, 3, 4, 6, 9, 13, 20, 31, 48]
    logs = [math.log(v) for v in values]
    mu = sum(logs) / 9
    ss = sum((v - mu) ** 2 for v in logs)
    await page.fresh('#A=gm:3,gsd:2')
    await page.press('.pill[data-id="data"]')
    check('data, chosen, ask for two values', await page.settle(STATUS, 'A fit takes two values above 0, or more.'), 'A fit takes two values above 0, or more.')
    check('and the keyboard is in the field', await page.ev(FOCUS), 'field-1-data')
    await page.paste('#field-1-data', '2 3 4 6 9\n13 20 31 48')
    near('fitted by maximum likelihood: μ', await value(page, 'mu', mu), mu)
    near('and σ', await page.result('sigma'), math.sqrt(ss / 9))
    check('nine values are read', await page.ev("document.getElementById('hint-1').textContent"), '9 values.')
    row = await page.until(ROW % '#data-values', lambda r: isinstance(r, dict) and len(r) > 3)
    check('the band under the results', list(row), ['Values', 'Least', 'Greatest', 'KS distance', 'Anderson–Darling', 'its p-value'])
    sigma = math.sqrt(ss / 9)
    ks = max(max((i + 1) / 9 - below(mu, sigma, v), below(mu, sigma, v) - i / 9) for i, v in enumerate(values))
    near('the KS distance, at both sides of each step', row['KS distance'], ks)
    check('the chart has the bars and the steps', sorted(set(await page.ev(PARTS))), ['A band', 'A cdf', 'A data', 'A mark', 'A reference', 'A steps', 'A tail'])
    check('and says what they are', await page.text('#legend'), 'data')
    await page.choose('[data-field="data_method"]', 'N1')
    near('by the sample sd', await value(page, 'sigma', math.sqrt(ss / 8)), math.sqrt(ss / 8))
    await page.choose('[data-field="data_method"]', 'MOM')
    near('by the moments: the mean is that of the values', await value(page, 'mean', 136 / 9), 136 / 9)
    check('no choice of a comma where there is none', await page.shown('#commas'), False)
    await page.choose('[data-field="data_method"]', 'MLE')
    await page.paste('#field-1-data', '2,5 3,5 4,5')
    check('decimal commas are seen to be', [await page.settle("document.getElementById('hint-1').textContent", '3 values.'), await page.settle("document.getElementById('commas').querySelector('select').value", 'decimal')], ['3 values.', 'decimal'])
    near('and read as such', await page.result('median'), (2.5 * 3.5 * 4.5) ** (1 / 3))
    check('what a comma is can be said', await page.shown('#commas'))
    await page.choose('#commas select', 'separator')
    near('or, where that is said, as parting the values', await value(page, 'median', (2 * 5 * 3 * 5 * 4 * 5) ** (1 / 6)), (2 * 5 * 3 * 5 * 4 * 5) ** (1 / 6))
    await page.paste('#field-1-data', '5 7 0 -2 abc 11')
    left = '3 values. Left out, as they are not above 0: “0” and “-2”. Left out, as they are no numbers: “abc”.'
    check('what is left out is named', await page.settle("document.getElementById('hint-1').textContent", left), left)
    await page.paste('#field-1-data', '2,5 3,5 4,5')
    near('what a comma was in another text is not said of this one', await value(page, 'median', (2.5 * 3.5 * 4.5) ** (1 / 3)), (2.5 * 3.5 * 4.5) ** (1 / 3))
    await page.paste('#field-1-data', '<2 <2 3 4 6 9 13 20 31 48')
    check('values below a limit count', await page.settle("document.getElementById('hint-1').textContent", '10 values, 2 of them below a limit.'), '10 values, 2 of them below a limit.')
    fitted = [float(await page.result('mu')), float(await page.result('sigma'))]

    def likelihood(m, s):
        return sum(-math.log(s) - ((v - m) / s) ** 2 / 2 for v in logs[1:]) + 2 * math.log(below(m, s, 2))
    top = likelihood(*fitted)
    check('at the top of their likelihood', all(likelihood(fitted[0] + a, fitted[1] + b) < top + 1e-9 for a in (-0.01, 0, 0.01) for b in (-0.01, 0, 0.01)))
    check('with no test of a fit that would not hold', list(await page.ev(ROW % '#data-values')), ['Values', 'Below a limit', 'Least', 'Greatest'])
    await page.choose('[data-field="data_method"]', 'MOM')
    check('only maximum likelihood takes them', (await page.until(STATUS, lambda t: 'limit' in str(t))).startswith('Values below a limit (<) can only be fitted by maximum likelihood'))
    await page.choose('[data-field="data_method"]', 'MLE')
    await page.paste('#field-1-data', '4 4 4')
    check('values all the same have no spread', await page.settle(STATUS, 'These values are all the same: there is no spread to fit.'), 'These values are all the same: there is no spread to fit.')
    await page.ev("""(() => { const t = document.getElementById('field-1-data'), d = new DataTransfer(); d.items.add(new File(['value\\n10\\n20\\n40\\n'], 'x.csv', { type: 'text/csv' }));
      for (const type of ['dragover', 'drop']) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); })()""")
    near('a file dropped on the field is read', await value(page, 'median', 20), 20)
    await page.ev("""(() => { const t = document.getElementById('field-1-data'), d = new DataTransfer(); d.items.add(new File([new Uint8Array([80, 75, 3, 4, 0, 0, 1])], 'x.xlsx'));
      t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); })()""")
    check('a workbook is not', await page.told('x.xlsx is no text file: save it as CSV, or copy its cells and paste them.×'), 'x.xlsx is no text file: save it as CSV, or copy its cells and paste them.×')
    await page.press('.pill[data-id="GM"]')
    note = 'The lognormal fitted to the data, now given by gm and gsd. The data are kept under data.'
    check('from the data to numbers', await page.settle(STATUS, note), note)
    near('the median they gave', (await page.ev(FIELDS)).get('1GM'), 20, 1e-9)
    await page.press('.pill[data-id="data"]')
    check('and back: the values are there', await page.settle("document.getElementById('field-1-data').value", 'value\n10\n20\n40\n'), 'value\n10\n20\n40\n')
    await page.goto(f'#A=gm:3,gsd:2&B=data:{"+".join(map(str, values))}')
    table = await page.ev("Object.fromEntries([...document.querySelectorAll('#compare-table tbody tr')].slice(-3).map((r) => [r.cells[0].textContent, [r.cells[1].textContent, r.cells[2].textContent]]))")
    check('the comparison has what a fit is judged by, last', [list(table), table.get('Data, n'), table.get('KS distance', [''])[0]], [['Data, n', 'KS distance', 'Anderson–Darling, p'], ['—', '9'], '—'])
    near('for the one with data', table.get('KS distance', ['', ''])[1], ks)


async def dists(page):
    await page.fresh('#A=gm:3,gsd:2&unit=mg/L')
    await page.press('#dist-add')
    check('a new one is a copy of the selected, and is selected', [await page.settle(TABS, ['A', '*B']), await page.ev(FIELDS)], [['A', '*B'], {'1GM': '3', '2GSD': '2'}])
    await page.fill('#field-1-GM', '12')
    near('what is typed is its own', await value(page, 'median', 12), 12)
    await page.fill('.dist-name[data-letter="B"]', 'Release')
    check('it is given a name', [await page.settle(TABS, ['A', '*Release']), await page.text('#computed-for-name')], [['A', '*Release'], 'Release'])
    check('and the results say whose they are', await page.shown('#computed-for'))
    check('the comparison is there', await page.settle("[...document.querySelectorAll('#compare-table .compare-name')].map((e) => e.textContent)", ['A', 'Release']), ['A', 'Release'])
    table = await page.ev("Object.fromEntries([...document.querySelectorAll('#compare-table tbody tr')].map((r) => [r.cells[0].textContent, [...r.cells].slice(1).map((c) => c.textContent)]))")
    for name, key in (('μ', 'mu'), ('σ', 'sigma'), ('Mean mg/L', 'mean'), ('Mode mg/L', 'mode'), ('Std dev mg/L', 'sd'), ('Variance (mg/L)²', 'variance'), ('CV', 'cv')):
        for column, median in enumerate((3, 12)):
            near(f'{name} in it, {"AB"[column]}', table.get(name, ['', ''])[column], stats(math.log(median), math.log(2))[key])
    check('with the percentiles of the results', [k for k in table if k.startswith('P')], ['P5 mg/L', 'P25 mg/L', 'P50 mg/L', 'P75 mg/L', 'P95 mg/L'])
    check('and first what each is given by', [list(table)[0], table.get('Given by')], ['Given by', ['gm = 3, gsd = 2', 'gm = 12, gsd = 2']])
    check('the legend names them', await page.settle("[...document.querySelectorAll('#legend .key')].map((e) => e.textContent)", ['A', 'Release']), ['A', 'Release'])
    colours = await page.ev("[getComputedStyle(document.querySelectorAll('.dist-tab')[0]).getPropertyValue('--dist-colour'), getComputedStyle(document.querySelectorAll('.dist-tab')[1]).getPropertyValue('--dist-colour'), document.getElementById('chart').data.find((t) => t.meta.letter === 'B').line.color, getComputedStyle(document.documentElement).getPropertyValue('--active-colour')]")
    check('a colour each, the same in the tab, the chart and the results', [colours[0] != colours[1], colours[1] == colours[2] == colours[3]], [True, True])
    await page.press('#compare-table .compare-name[data-letter="A"]')
    check('a name in the comparison selects', [await page.settle(TABS, ['*A', 'Release']), await page.ev("document.activeElement.className + document.activeElement.dataset.letter")], [['*A', 'Release'], 'compare-nameA'])
    await page.press('button.dist-name[data-letter="B"]')
    check('so does a tab, and its name can be typed over', [await page.settle(TABS, ['A', '*Release']), await page.ev("document.activeElement.tagName + document.activeElement.value")], [['A', '*Release'], 'INPUTRelease'])
    await page.press('.dot[data-letter="A"]')
    check('the dot hides one', sorted({p[0] for p in await page.until(PARTS, lambda parts: isinstance(parts, list) and not any(p.startswith('A') for p in parts))}), ['B'])
    check('which the comparison says', await page.text('.compare-state'), 'Hidden in the chart.')
    await page.press('.dot[data-letter="B"]')
    check('one always stays', await page.told('One distribution always stays in the chart.×'), 'One distribution always stays in the chart.×')
    await page.press('.dist-close[data-letter="B"]')
    check('also when it was hidden and the other is removed', [await page.settle(TABS, ['*A']), sorted({p[0] for p in await page.until(PARTS, lambda parts: isinstance(parts, list) and any(p.startswith('A') for p in parts))})], [['*A'], ['A']])
    await page.press('#message .btn')
    check('and hidden again with an Undo', [await page.settle(TABS, ['A', '*Release']), await page.ev("document.querySelector('.dist-tab').classList.contains('is-hidden')")], [['A', '*Release'], True])
    await page.press('.dot[data-letter="A"]')
    await page.settle(f"{PARTS}.some((p) => p.startsWith('A'))")

    await page.press('.pill[data-id="sigma"]')
    given = "[...document.querySelectorAll('#compare-table .given td')].map((e) => e.textContent)"
    check('given by a number of ten digits, it is written with those of the results', await page.settle(given, ['gm = 3, gsd = 2', 'gm = 12, σ = 0.69315']), ['gm = 3, gsd = 2', 'gm = 12, σ = 0.69315'])
    await page.press('.pill[data-id="GSD"]')
    await page.settle(given, ['gm = 3, gsd = 2', 'gm = 12, gsd = 2'])

    # a product
    await page.press('#dist-add')
    await page.settle(TABS, ['A', 'Release', '*C'])
    await page.press('.pill[data-id="product"]')
    check('a product starts as that of all the others', await page.settle(FIELDS, {'1product': 'A × B'}), {'1product': 'A × B'})
    near('its median', await value(page, 'median', 36), 36)
    near('and σ', await page.result('sigma'), math.sqrt(2) * math.log(2))
    await page.fill('#field-1-product', '1000*A^2/B')
    near('with powers and numbers', await value(page, 'median', 750), 750)
    row = await page.until(ROW % '#product-values', lambda r: isinstance(r, dict) and any('power' in k for k in r))
    check('where σ² comes from', row, {'A, power 2': '80 %', 'Release, power -1': '20 %'})
    await page.fill('#field-1-product', 'A + B', leave=True)
    check('a sum is refused', await page.settle(STATUS, 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.'), 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.')
    check('and the comparison says so under its name', await page.settle("(document.querySelector('.compare-state.is-error') || {}).textContent", 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.'), 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.')
    await page.fill('#field-1-product', 'A*B')
    await value(page, 'median', 36)
    await page.press('button.dist-name[data-letter="A"]')
    await page.settle(TABS, ['*A', 'Release', 'C'])
    await page.fill('#field-1-GM', '5')
    check('a factor changed changes the product', await page.settle("[...document.querySelectorAll('#compare-table tbody tr')].find((r) => r.cells[0].textContent === 'Median mg/L').cells[3].textContent", '60'), '60')
    check('and the comparison has it as it is typed', await page.ev(given), ['gm = 5, gsd = 2', 'gm = 12, gsd = 2', 'A*B'])

    # removing, and what can be undone
    await page.press('.dist-close[data-letter="B"]')
    check('removed', await page.settle(TABS, ['*A', 'C']), ['*A', 'C'])
    check('what was made of it says so', await page.settle("(document.querySelector('.compare-state.is-error') || {}).textContent", 'There is no distribution B on the page.'), 'There is no distribution B on the page.')
    check('and it can be undone', await page.ev(MESSAGE), 'Release is removed.Undo×')
    await page.press('#message .btn')
    check('Undo brings it back', await page.settle(TABS, ['*A', 'Release', 'C']), ['*A', 'Release', 'C'])
    await page.press('button.dist-name[data-letter="B"]')
    await page.settle(TABS, ['A', '*Release', 'C'])
    await page.press('.dist-close[data-letter="B"]')
    check('the selected one removed: the next is selected', await page.settle(TABS, ['A', '*C']), ['A', '*C'])
    await page.press('.dist-close[data-letter="C"]')
    check('or, after the last, the one before it', await page.settle(TABS, ['*A']), ['*A'])
    await page.goto('#A=gm:5,gsd:2&B=gm:12,gsd:2,name:Release&C=gm:7,gsd:2')
    await page.press('.dist-close[data-letter="A"]')
    await page.settle(TABS, ['*Release', 'C'])
    await page.fill('#field-1-GM', '6')
    check('the next change takes the Undo away', await page.settle(MESSAGE, ''), '')
    await page.press('#dist-add')
    check('the first free letter is used again', await page.settle(TABS, ['Release', 'C', '*A']), ['Release', 'C', '*A'])
    for n in range(4, 9):
        await page.press('#dist-add')
        await page.settle("document.querySelectorAll('.dist-tab').length", n)
    check('eight at most', [await page.ev("document.querySelectorAll('.dist-tab').length"), await page.ev("document.getElementById('dist-add').disabled")], [8, True])
    check('eight curves of the PDF in eight colours', await page.ev("new Set(document.getElementById('chart').data.filter((t) => t.meta.part === 'band').map((t) => t.line.color)).size"), 8)
    await page.press('#start-again')
    check('Start again', [await page.settle(TABS, ['*A']), await page.ev(FIELDS)], [['*A'], {'1mu': '0', '2sigma': '1'}])
    await page.press('#message .btn')
    check('can be undone', await page.settle("document.querySelectorAll('.dist-tab').length", 8), 8)


# Charts of a dozen distributions drawn in the page, narrow and wide, on each kind of axis: those whose labels under the
# axis stand closer than 5 px, are turned, stick out of the chart or are fewer than two.
LABELS = """(async () => {
  const box = document.createElement('div'), bad = [];
  box.style.cssText = 'position:absolute;left:0;top:0;z-index:-1;height:300px';
  document.body.append(box);
  const theme = { paper: '#fff', grid: '#ddd', ink: '#111', quiet: '#555', data: '#888', font: getComputedStyle(document.documentElement).getPropertyValue('--font-sans') };
  for (const width of [250, 795]) for (const axis of ['log', 'log10', 'linear']) for (const [gm, sigma] of [[3e-5, .02], [137, .15], [1.9e5, .3], [3, .55], [2.6e-3, 1.4], [3e7, 3.5]]) {
    box.style.width = `${width}px`;
    const drawn = [{ letter: 'A', name: 'A', colour: '#d77501', mu: Math.log(gm), sigma, data: null }], limits = { min: .1, max: 99.9, band: false, from: 5, to: 95, line: false, at: 50 };
    const { data, layout } = LognChart.build({ drawn, axis, curves: 'cdf', raw: true, limits, marks: [], unit: '', theme, width, height: 300 });
    await Plotly.react(box, data, layout, { staticPlot: true });
    const labels = [...box.querySelectorAll('.xtick text')], frame = box.getBoundingClientRect(), at = labels.map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    if (at.length < 2 || at.some((r, i) => r.left < frame.left || r.right > frame.right || (i && r.left - at[i - 1].right < 5)) || labels.some((e) => /rotate\\((?!0)/.test(e.getAttribute('transform')))) bad.push([width, axis, gm, sigma, ...labels.map((e) => e.textContent)].join(' '));
  }
  Plotly.purge(box);
  box.remove();
  return bad;
})()"""


async def chart(page):
    await page.fresh('#A=gm:3,gsd:2&B=mean:5,sd:2')
    m, s = math.log(3), math.log(2)
    xaxis = "(() => { const { type, range } = document.getElementById('chart')._fullLayout.xaxis; return [type, ...range]; })()"
    got = await page.ev(xaxis)
    said = ' and '.join(f'{name}, median {math.exp(a):.5g}, 90 % from {pct(a, b, 5):.5g} to {pct(a, b, 95):.5g}' for name, a, b in (('A', m, s), ('B', math.log(5) - math.log1p(.16) / 2, math.sqrt(math.log1p(.16)))))
    check('the chart in words, for who does not see it', await page.ev("document.getElementById('chart').getAttribute('aria-label')"), f'PDF and CDF of {said}.')
    check('a logarithmic axis', got[0], 'log')
    near('from the least P0.1', 10 ** got[1], min(pct(m, s, .1), pct(1.5352317, .3852532, .1)), 1e-5)
    near('to the greatest P99.9', 10 ** got[2], max(pct(m, s, 99.9), pct(1.5352317, .3852532, 99.9)), 1e-5)
    await page.choose('#axis', 'log10')
    check('log₁₀ x along a linear one', (await page.until(xaxis, lambda g: g[0] == 'linear'))[0], 'linear')
    check('named so', await page.ev("document.getElementById('chart').layout.xaxis.title.text"), 'log₁₀ x')
    await page.choose('#axis', 'linear')
    check('and x itself, from 0', (await page.until(xaxis, lambda g: g[1] == 0))[1], 0)
    await page.choose('#axis', 'log')
    kinds = "[...new Set(document.getElementById('chart').data.map((t) => t.meta.part))].sort().join(' ')"
    for show, want in (('one', 'band cdf mark reference tail'), ('pdf', 'band reference tail'), ('cdf', 'cdf mark'), ('plot', 'line'), ('both', 'band cdf mark reference tail')):
        await page.choose('#curves', show)
        check(f'Show {show}', await page.settle(kinds, want), want)
    await page.choose('#curves', 'one')
    check('the two in one frame are told apart in the legend', await page.settle("[...document.querySelectorAll('#legend .key')].map((e) => e.textContent).join(' ')", 'A B PDF CDF'), 'A B PDF CDF')
    await page.choose('#curves', 'both')

    # the settings
    await page.press('#chart-more')
    check('the settings open', [await page.shown('#chart-settings'), await page.ev("document.getElementById('chart-more').getAttribute('aria-expanded')")], [True, 'true'])
    await page.fill('#pct-min', '1')
    near('the range is what is typed', 10 ** (await page.until(xaxis, lambda g: abs(10 ** g[1] / pct(m, s, 1) - 1) < 1e-6))[1], pct(m, s, 1), 1e-6)
    await page.fill('#pct-min', '0')
    warning = 'The range goes from a percentile above 0 to a higher one below 100.'
    check('one that is none is refused, and why', await page.settle("document.getElementById('chart-warning').textContent", warning), warning)
    check('at its fields', await page.ev("[...document.querySelectorAll('#chart-settings [aria-invalid=true]')].map((e) => e.id)"), ['pct-min', 'pct-max'])
    near('and is not drawn', 10 ** (await page.ev(xaxis))[1], pct(m, s, 1), 1e-6)
    await page.fill('#unit', 'kg')
    check('while other changes are', await page.settle("document.getElementById('chart').layout.xaxis.title.text", 'kg'), 'kg')
    await page.fill('#pct-min', '10')
    warning = 'The band goes from one percentile to a higher one, both within the range, P10 to P99.9.'
    check('the band must lie within the range', await page.settle("document.getElementById('chart-warning').textContent", warning), warning)
    await page.press('#band-on')
    check('but not when it is off, and its fields are greyed out', [await page.settle("document.getElementById('chart-warning').hidden"), await page.ev("document.getElementById('band-from').disabled")], [True, True])
    check('the PDF is then one piece', await page.settle(kinds, 'cdf mark pdf reference'), 'cdf mark pdf reference')
    await page.fill('#line-at', '95')
    check('the line moves', await page.until("document.getElementById('chart').data.find((t) => t.meta.part === 'reference').x[0]", lambda x: abs(x / pct(m, s, 95) - 1) < 1e-6) > 0)
    await page.press('#line-on')
    check('and goes', await page.settle(kinds, 'cdf pdf'), 'cdf pdf')
    await page.press('#chart-defaults')
    check('Defaults brings all of it back', [await page.settle(kinds, 'band cdf mark reference tail'), await page.ev("['pct-min', 'pct-max', 'band-from', 'band-to', 'line-at'].map((i) => document.getElementById(i).value)")], ['band cdf mark reference tail', ['0.1', '99.9', '5', '95', '50']])
    await page.press('#chart-more')

    # read off at the pointer
    place = ("(() => { document.getElementById('chart-frame').scrollIntoView({ block: 'center' }); const r = document.getElementById('chart').getBoundingClientRect(), { xaxis, _size } = document.getElementById('chart')._fullLayout; return { x: r.left + xaxis._offset, y: r.top + _size.t, w: xaxis._length, h: _size.h }; })()")
    box = await page.ev(place)
    lo, hi = (await page.ev(xaxis))[1:]
    x = box['x'] + 0.6 * box['w']
    await page.mouse('mouseMoved', x, box['y'] + 0.4 * box['h'])
    await page.settle("!document.getElementById('readout').hidden")
    at = 10 ** (lo + 0.6 * (hi - lo))
    lines = await page.ev("[...document.querySelectorAll('.readout-line')].map((e) => [e.querySelector('.readout-name').textContent, e.querySelector('.readout-value').textContent])")
    near('the pointer reads x', (await page.text('.readout-x')).replace('x = ', '').replace(' kg', ''), at, 3e-3)
    check('for each distribution', [name for name, _ in lines], ['A', 'B'])
    near('the share below it', lines[0][1].replace(' % below', ''), 100 * below(m, s, at), 5e-3)
    dots = await page.ev("document.querySelectorAll('.cross-dot').length")
    check('with a dot on every curve', dots, 4)
    check('each curve drawn through all of its points', await page.ev("(() => { const paths = [...document.querySelectorAll('#chart .js-line')].map((e) => e.getAttribute('d').match(/[ML]/g).length).filter((n) => n > 2); return paths.length >= 4 && document.getElementById('chart').data.filter((t) => t.mode === 'lines' && t.x.length > 2).every((t) => paths.includes(t.x.length)); })()"))
    on = await page.ev("(() => { const r = document.getElementById('cross').getBoundingClientRect(); return r.left; })()")
    check('the line at the pointer', abs(on - x) < 1.5)
    inside = "(() => { const r = document.getElementById('readout'), a = r.getBoundingClientRect(), b = document.getElementById('chart-frame').getBoundingClientRect(); return !r.hidden && a.left >= b.left && a.right <= b.right; })()"
    for part in (0.02, 0.98):
        await page.mouse('mouseMoved', box['x'] + part * box['w'], box['y'] + 0.4 * box['h'])
        check(f'the numbers beside it are inside the chart, {part:.0%} along it', await page.settle(inside))
    await page.mouse('mouseMoved', 5, 300)
    check('and away with it', await page.settle("document.getElementById('readout').hidden"))

    # an open menu is not left behind
    await page.press('#save-chart')
    await page.settle(MENU)
    await page.ev('scrollBy(0, scrollY ? -30 : 30)')
    check('a menu is shut by the page being scrolled', await page.settle(MENU, False), False)
    stays = await page.ev("(async () => { scrollBy(0, scrollY ? -30 : 30); document.getElementById('save-chart').click(); for (let k = 0; k < 4; k++) await new Promise((r) => requestAnimationFrame(r)); return !!document.querySelector('.menu:popover-open'); })()")
    check('but not by a scroll from before it was opened', stays)
    await page.key('Escape')
    await page.settle(MENU, False)
    await page.press('#save-chart')
    await page.settle(MENU)
    where = await page.ev("(() => { const r = document.getElementById('chart').getBoundingClientRect(); return [r.left + 0.3 * r.width, r.top + 0.3 * r.height]; })()")
    await page.mouse('mousePressed', *where, button='left', buttons=1, clickCount=1)
    await page.mouse('mouseReleased', *where, button='left', clickCount=1)
    check('and by a press on the chart', await page.settle(MENU, False), False)
    await page.mouse('mouseMoved', 5, 300)
    check('the labels under an axis have room, on a chart of any width', await page.ev(LABELS), [])
    box = await page.ev(place)

    # and from the keyboard
    await page.ev("document.getElementById('chart-frame').focus()")
    await page.key('ArrowRight')
    middle = await page.until("document.getElementById('readout-said').textContent", lambda t: str(t).startswith('x = '))
    near('the arrows begin in the middle', middle.split(' kg')[0].replace('x = ', ''), 10 ** ((lo + hi) / 2), 3e-3)
    await page.key('ArrowRight', SHIFT, times=2)
    near('Shift goes a tenth of the axis', (await page.until("document.getElementById('readout-said').textContent", lambda t: t != middle)).split(' kg')[0].replace('x = ', ''), 10 ** (lo + 0.7 * (hi - lo)), 5e-2)
    await page.key('Home')
    near('Home to its start', (await page.until("document.getElementById('readout-said').textContent", lambda t: abs(float(t.split(' kg')[0].replace('x = ', '')) / 10 ** lo - 1) < 1e-2)).split(' kg')[0].replace('x = ', ''), 10 ** lo, 3e-3)
    await page.key('Escape')
    check('Escape takes it away', await page.settle("document.getElementById('readout').hidden"))

    # zooming
    y = box['y'] + 0.3 * box['h']
    await page.mouse('mouseMoved', box['x'] + 0.3 * box['w'], y)
    await page.mouse('mousePressed', box['x'] + 0.3 * box['w'], y, button='left', buttons=1, clickCount=1)
    for part in (0.4, 0.5, 0.6):
        await page.mouse('mouseMoved', box['x'] + part * box['w'], y + 60, button='left', buttons=1)
    check('nothing is read off while a rectangle is drawn', await page.ev("document.getElementById('readout').hidden"))
    await page.mouse('mouseReleased', box['x'] + 0.6 * box['w'], y + 60, button='left', clickCount=1)
    zoomed = await page.until(xaxis, lambda g: abs(g[1] - (lo + 0.3 * (hi - lo))) < 0.03)
    near('a rectangle zooms in', zoomed[1], lo + 0.3 * (hi - lo), 0.2)
    check('and what is left is labelled for its length', await page.settle("(() => { const a = document.getElementById('chart')._fullLayout.xaxis, w = LognChart.labelsAlong(a.range, a._length).ticktext; return String(a.ticktext) === String(w) && document.querySelectorAll('#chart .xtick text').length === w.length && w.length >= 3; })()"))
    await page.fill('#unit', 'g')
    await page.settle("document.getElementById('chart').layout.xaxis.title.text", 'g')
    check('a change that leaves the axis leaves the zoom', abs((await page.ev(xaxis))[1] - zoomed[1]) < 1e-9)
    for _ in range(6):      # again where the computer was too slow for two presses to be one
        await page.double(x, y)
        got = await page.until(xaxis, lambda g: abs(g[1] - lo) < 1e-6, LIMIT / 6)
        if abs(got[1] - lo) < 1e-6:
            break
    near('a double click zooms out', got[1], lo, 1e-6)

    # nothing to draw, and something again, faster than it is drawn: Plotly's own steps must not meet a chart taken down
    await page.press('.dist-close[data-letter="B"]')
    await page.settle(TABS, ['*A'])
    await page.ev("(() => { const pill = document.querySelector('.pill[data-id=GSD]'); for (let i = 0; i < 12; i++) { const f = document.getElementById('field-2-GSD'); f.value = '2.' + i; f.dispatchEvent(new Event('input', { bubbles: true })); pill.click(); pill.click(); } })()")
    seen = "[document.getElementById('chart-empty').hidden, getComputedStyle(document.getElementById('chart')).visibility]"
    check('taken out and chosen again a dozen times, it is there', await page.settle(seen, [True, 'visible']), [True, 'visible'])
    await page.press('.pill[data-id="GSD"]')
    check('and out of sight with one number', await page.settle(seen, [False, 'hidden']), [False, 'hidden'])
    await page.press('.pill[data-id="GSD"]')
    check('and back with two', await page.settle(seen, [True, 'visible']), [True, 'visible'])

    # the box it is in
    await page.size(1100, 900)
    check('it follows its box', await page.settle("document.getElementById('chart').layout.width === document.getElementById('chart-frame').clientWidth && document.getElementById('chart').layout.width < 640"))
    await page.press('#chart-details > summary')
    await page.settle("document.getElementById('chart-details').open", False)
    await page.fill('#field-1-GM', '30')
    await value(page, 'median', 30)
    await page.press('#chart-details > summary')
    check('folded away it waits, and is drawn as it now is when opened', await page.until(xaxis, lambda g: 10 ** g[2] > 200) is not None and 10 ** (await page.ev(xaxis))[2] > 200)
    await page.ev("document.documentElement.setAttribute('data-theme', 'dark'); document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change'))")
    check('on a dark page it is dark', await page.settle("document.getElementById('chart').layout.paper_bgcolor === getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim() && document.getElementById('chart').data[0].line.color === LognChart.COLOURS.dark[0]"))


async def offline(page):
    """Without the scripts that come from elsewhere."""
    await page.fresh(ready="document.readyState === 'complete'")
    await page.call('Network.setBlockedURLs', {'urls': ['*plot.ly*', '*mathjax*', '*cdnjs*']})
    await page.goto('#A=mean:5,sd:2', ready="document.readyState === 'complete' && !window.Plotly && document.querySelectorAll('.dist-tab').length > 0")
    text = 'The chart is drawn by Plotly, a script that did not load. Everything else on the page works without it.'
    check('without Plotly the chart says why it is not there', await page.settle("document.getElementById('chart-empty').textContent", text), text)
    near('and the numbers are', await page.result('mean'), 5)
    await page.fill('#field-1-mean', '8')
    near('also when they change', await value(page, 'mean', 8), 8)
    await page.press('#save-chart')
    off = "[...document.querySelectorAll('.menu:popover-open .menu-item')].map((e) => e.disabled)"
    check('no picture can be saved, but the curves can', await page.settle(off, [True, True, True, False, False]), [True, True, True, False, False])
    await page.key('Escape')
    await page.press('#dist-add')
    await page.settle(TABS, ['A', '*B'])
    await page.menu('export-comparison', 'Excel')
    said = 'Excel files need a script that did not load. The CSV file has the same numbers.×'
    check('and an Excel file says what it lacks', await page.told(said), said)


async def files(page):
    await page.fresh('#A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2&unit=mg/L&limits=2,8', theme='dark')
    m, s = math.log(3), math.log(2)
    text = await page.copied(page.press('#cards .value:nth-child(1)'))
    near('a number pressed is copied with all its digits', text, m, 1e-14)
    check('and said to be', await page.told(f'μ copied: {text}×'), f'μ copied: {text}×')
    check('fifteen of them', len(text.replace('.', '')), 15)
    text = await page.copied(page.menu('copy-results', 'For a spreadsheet'))
    rows = [line.split('\t') for line in text.split('\n')]
    check('the results for a spreadsheet: a row each, with the unit', [rows[0][0], rows[2][0], rows[2][2], len(rows), {len(r) for r in rows}], ['μ', 'Mean', 'mg/L', 21, {3}])
    near('at full precision', rows[2][1], math.exp(m + s * s / 2), 1e-13)
    near('the shares are there', rows[-3][1], 100 * below(m, s, 2), 1e-12)
    check('in percent', [rows[-3][0], rows[-3][2]], ['Below 2', '%'])
    text = await page.copied(page.menu('copy-results', 'In a sentence'))
    check('and in a sentence', text.startswith('Lognormal distribution with geometric mean 3 mg/L and geometric standard deviation 2 (arithmetic mean 3.8146 mg/L'))
    await page.press('#copy-results')
    await page.settle("!!document.querySelector('.menu:popover-open')")
    ticked = "document.querySelector('.menu:popover-open [role=menuitemcheckbox]').getAttribute('aria-checked')"
    await page.press('.menu:popover-open [role=menuitemcheckbox]')
    check('the decimal comma is ticked, and the menu stays', await page.settle(ticked, 'true'), 'true')
    await page.key('Escape')
    check('Escape shuts the menu', await page.settle("!document.querySelector('.menu:popover-open')"))
    check('a number is then copied with a comma', ',' in await page.copied(page.press('#cards .value:nth-child(1)')))
    name, kind, body = await page.saved(page.menu('export-comparison', 'CSV'))
    lines = body.decode('utf-8-sig').split('\r\n')
    check('the comparison as CSV', [name, body[:3] == b'\xef\xbb\xbf', lines[0].replace('"', ''), len([line for line in lines if line])], ['lognormal-comparison.csv', True, 'Statistic;Kd;B', 23])
    check('what each is given by first in it', lines[1].replace('"', ''), 'Given by;gm = 3, gsd = 2;mean = 5, sd = 2')
    sigma = [line.replace('"', '').split(';') for line in lines if line.replace('"', '').startswith('σ;')][0]
    near('with the decimal comma, and semicolons between', sigma[1].replace(',', '.') if ',' in sigma[1] else sigma[1] + ' has none', s, 1e-14)
    await page.menu('copy-results', 'Decimal comma')
    await page.key('Escape')
    name, kind, body = await page.saved(page.menu('export-comparison', 'Excel'))
    book = zipfile.ZipFile(io.BytesIO(body)) if body[:2] == b'PK' else None
    sheet = book.read('xl/worksheets/sheet1.xml').decode() if book else ''
    check('the comparison as a workbook', [name, 'Statistic' in sheet or 'Statistic' in (book.read('xl/sharedStrings.xml').decode() if book and 'xl/sharedStrings.xml' in book.namelist() else '')], ['lognormal-comparison.xlsx', True])
    check('with numbers as numbers', '<v>1.09861228866811</v>' in sheet or '1.0986122886681' in sheet)
    text = await page.copied(page.menu('export-comparison', 'Copy'))
    check('and for a spreadsheet, the unit in the names', [text.split('\n')[0], text.split('\n')[4].split('\t')[0], text.split('\n')[-1].split('\t')[0]], ['Statistic\tKd\tB', 'Mean, mg/L', 'Above 8, %'])
    name, kind, body = await page.saved(page.menu('save-chart', 'PNG'))
    check('the chart as PNG, twice the size of the drawing', [name, body[:8], int.from_bytes(body[16:20], 'big'), int.from_bytes(body[20:24], 'big')], ['lognormal.png', b'\x89PNG\r\n\x1a\n', 1800, 1120])
    name, kind, body = await page.saved(page.menu('save-chart', 'SVG'))
    svg = body.decode()
    check('as SVG, with a legend and the unit', [name, svg.startswith('<svg'), 'Kd' in svg, 'mg/L' in svg], ['lognormal.svg', True, True, True])
    colours = await page.ev("(() => { const rgb = (c) => { const e = document.createElement('i'); e.style.color = c; return e.style.color; }; return [rgb(LognChart.COLOURS.light[0]), rgb(LognChart.COLOURS.dark[0])]; })()")
    check('on white and in the colours for white, also from a dark page', ['rgb(255, 255, 255)' in svg or '#ffffff' in svg.lower(), *[colour in svg for colour in colours]], [True, True, False])
    await page.menu('save-chart', 'Copy the picture')
    check('or on the clipboard', await page.settle("[window.__clip.type, atob(window.__clip.text).slice(1, 4)]", ['image/png', 'PNG']), ['image/png', 'PNG'])
    name, kind, body = await page.saved(page.menu('save-chart', 'CSV'))
    rows = [line.replace('"', '').split(',') for line in body.decode('utf-8-sig').split('\r\n')]
    check('the curves as numbers', [name, rows[0][:4], len(rows)], ['lognormal-curves.csv', ['x', 'Kd: PDF of x', 'Kd: PDF of log10 x', 'Kd: CDF'], 402])
    x = float(rows[200][0])
    near('the CDF is right', rows[200][3], below(m, s, x), 1e-9)
    near('and the PDF', rows[200][1], math.exp(-((math.log(x) - m) / s) ** 2 / 2) / (x * s * math.sqrt(2 * math.pi)), 1e-9)
    await page.ev('window.__clip.refuse = true')
    await page.press('#cards .value:nth-child(1)')
    check('a browser that refuses is not taken for one that copied', await page.told('The browser did not let the page copy.×'), 'The browser did not let the page copy.×')
    await page.press('#message .message-close')
    await page.settle(MESSAGE, '')
    await page.menu('copy-results', 'In a sentence')
    check('nor from a menu', await page.told('The browser did not let the page copy.×'), 'The browser did not let the page copy.×')
    check('and what is said goes by itself', await page.settle(MESSAGE, ''), '')
    await page.fill('#field-1-GM', '', leave=True)
    await page.settle("document.getElementById('res-mean').textContent", '—')
    await page.press('#copy-results')
    check('with no numbers there is nothing to copy', await page.settle("[...document.querySelectorAll('.menu:popover-open .menu-item')].map((e) => e.disabled)", [True, True, False]), [True, True, False])


async def keep(page):
    await page.fresh('#A=gm:3,gsd:2,name:Kd')
    check('a link is opened', [await page.ev(TABS), await page.ev(FIELDS)], [['*Kd'], {'1GM': '3', '2GSD': '2'}])
    check('with nothing said where nothing was there before', await page.shown('#link-note'), False)
    await page.fill('#field-1-GM', '4')
    check('a change takes the link out of the address', await page.settle('location.hash', ''), '')
    await page.press('#code-details > summary')
    view = "(JSON.parse(localStorage.getItem('logn.view')) || {})"
    await page.settle(f"({view}.open || {{}})['code-details']")
    await page.choose('#program', 'r')
    check('a program chosen is kept', await page.settle(f'{view}.program', 'r'), 'r')
    await page.press('#chart-more')
    check('and that the settings of the chart are open', await page.settle(f'{view}.chartSettings'))
    await page.settle("(JSON.parse(localStorage.getItem('logn.state')) || { dists: [{ values: {} }] }).dists[0].values['GM@1'].GM", '4')
    await page.goto()
    check('the next visit has it all', [await page.ev(TABS), await page.ev(FIELDS), await page.ev("document.getElementById('program').value"), await page.ev("document.getElementById('code-details').open"), await page.shown('#chart-settings')], [['*Kd'], {'1GM': '4', '2GSD': '2'}, 'r', True, True])
    url = await page.copied(page.press('#copy-link'))
    check('the link says what is on the page', url, f'{URL}#A=gm:4,gsd:2,name:Kd')
    check('and is in the address bar', await page.ev('location.href'), url)
    await page.goto('#A=mean:5,sd:2&B=cv:0.3,gm:2&selected=B&unit=kg&digits=7&show=cdf&axis=linear&limits=1,2')
    check('another link', [await page.ev(TABS), await page.ev("['digits', 'unit', 'curves', 'axis', 'share-a', 'share-b'].map((i) => document.getElementById(i).value)")], [['A', '*B'], ['7', 'kg', 'cdf', 'linear', '1', '2']])
    said = 'This is from a link; what was here before it is kept.'
    check('says that what was there is kept', await page.text('#link-text'), said)
    await page.press('#link-back')
    check('and it is brought back', [await page.settle(TABS, ['*Kd']), await page.ev(FIELDS), await page.shown('#link-note')], [['*Kd'], {'1GM': '4', '2GSD': '2'}, False])
    await page.goto('#A=mean:5,sd:2,colour:red&B=gsd:2,sigma:1&frame=3')
    text = await page.text('#link-text')
    check('what is not understood is said', [part in text for part in ('“colour:red”', '“B=gsd:2,sigma:1”', '“frame=3”')], [True, True, True])
    check('and the rest is taken', await page.ev(TABS), ['*A'])
    await page.fill('#field-1-mean', '6')
    await page.settle("!!localStorage.getItem('logn.before')")
    await page.goto()
    check('what was put aside is there at the next visit, too', [await page.ev(FIELDS), await page.text('#link-text')], [{'1mean': '6', '2SD': '2'}, 'What was here before a link was opened is kept.'])
    await page.press('#link-close')
    check('until it is let go', [await page.settle("localStorage.getItem('logn.before')", None), await page.shown('#link-note')], [None, False])
    await page.ev("location.hash = '#A=gm:9,gsd:3'")
    check('an address changed by hand is followed', await page.settle(FIELDS, {'1GM': '9', '2GSD': '3'}), {'1GM': '9', '2GSD': '3'})
    await page.ev("location.hash = '#A=nonsense'")
    check('one that says nothing changes nothing', [await page.told('The link holds no distribution that the page can make.×'), await page.ev(FIELDS)], ['The link holds no distribution that the page can make.×', {'1GM': '9', '2GSD': '3'}])
    await page.goto('#A=mean:5%3Cimg+src=x+onerror=alert(1)%3E,sd:2,name:%3Cb%3EX%3C/b%3E')
    check('nothing of a link is markup', [await page.ev("document.querySelectorAll('#logn img[src=x], #logn .dist-tab b').length"), await page.ev(TABS), page.boxes], [0, ['*<b>X</b>'], 0])
    await page.ev("(() => { window.setTimeout = () => 1; const f = document.getElementById('field-1-mean'); f.value = '8'; f.dispatchEvent(new Event('input', { bubbles: true })); })()")
    await page.goto()       # the moment's wait after a change never comes to its end
    check('what is typed just before the page is left is kept, too', await page.ev(FIELDS), {'1mean': '8', '2SD': '2'})
    await page.press('#start-again')
    await page.settle(TABS, ['*A'])
    await page.settle("localStorage.getItem('logn.state')", None)
    check('a new page keeps nothing', await page.ev("localStorage.getItem('logn.state')"), None)
    check('but the program and what is open stay', [await page.ev("document.getElementById('program').value"), await page.ev("document.getElementById('code-details').open"), await page.shown('#chart-settings')], ['r', True, True])
    await page.press('#message .btn')
    check('brought back with Undo, it is kept again', [await page.settle(TABS, ['*<b>X</b>']), await page.until("(JSON.parse(localStorage.getItem('logn.state')) || { dists: [{}] }).dists[0].name", lambda name: name is not None)], [['*<b>X</b>'], '<b>X</b>'])
    await page.ev("localStorage.setItem('logn.state', '{\"dists\":[{\"letter\":\"A\",\"metrics\":[\"evil\"]}],\"settings\":5}'); localStorage.setItem('logn.view', '[1,2')")
    await page.goto()
    check('and what is kept is not trusted', [await page.ev(TABS), await page.ev(FIELDS)], [['*A'], {'1mu': '0', '2sigma': '1'}])


async def table(page):
    await page.fresh()
    await page.press('#table-details > summary')
    await page.press('#table-example')
    head = "[...document.querySelectorAll('#table-out thead select')].map((e) => e.value)"
    check('the example: its columns are understood', await page.settle(head, ['name', 'GM', 'GSD']), ['name', 'GM', 'GSD'])
    check('with a table there is something to start again from', await page.settle("document.getElementById('start-again').disabled", False), False)
    where = lambda r, title: ("(() => { const t = document.getElementById('table-out'), titles = [...t.rows[1].cells].map((c) => (c.querySelector('.column-title') || c).textContent); const at = titles.lastIndexOf(%s); return t.tBodies[0].rows[%d].cells[at].textContent; })()" % (json.dumps(title), r))
    cell = lambda r, title: page.ev(where(r, title))
    mean = stats(math.log(0.11), math.log(2.5))['mean']
    check('the mean of the first row, with the digits of the results', await cell(0, 'Mean'), f'{mean:.5g}')
    await page.choose('#digits', '3')
    check('and with others when those are changed', await page.settle(where(0, 'Mean'), f'{mean:.3g}'), f'{mean:.3g}')
    await page.choose('#digits', '5')
    near('P95 of the last', await cell(3, 'P95'), pct(math.log(2.4), math.log(1.9), 95))
    check('how many there are', await page.text('#table-state'), '4 rows.')
    await page.paste('#table-text', 'Mean;SD\n5;2\n3;-1\n4;1,5\n;2')
    check('pasted anew, read again', await page.settle(head, ['mean', 'SD']), ['mean', 'SD'])
    near('a comma in it is a decimal mark', await cell(2, 'σ'), math.sqrt(math.log1p((1.5 / 4) ** 2)))
    errors = "[...document.querySelectorAll('.row-error')].map((e) => e.textContent)"
    check('a row that cannot be says why', await page.ev(errors), ['sd must be above 0.', 'A number is missing.'])
    check('and is counted', await page.text('#table-state'), '4 rows, 2 of them not worked out.')
    await page.choose('#table-out thead th:nth-of-type(2) select', 'GSD')
    near('a column said to be something else', await page.until("document.getElementById('table-out').tBodies[0].rows[0].textContent", lambda t: '3.' in str(t)) and await cell(0, 'gsd'), 2)
    await page.paste('#table-text', 'Mean;SD\n5;2\n3;-1\n4;1,5\n;2\n7;2')
    check('and is still said to be when a row is added', [await page.settle("document.getElementById('table-out').tBodies[0].rows.length", 5), await page.ev(head)], [5, ['mean', 'GSD']])
    await page.choose('#table-out thead th:nth-of-type(1) select', 'p')
    check('a percentile, P95 until another is said', await page.settle("(document.querySelector('#table-out thead input') || {}).value", '95'), '95')
    near('worked out with it', await cell(0, 'gm'), 5 / 2 ** Z.inv_cdf(0.95))
    await page.fill('#table-out thead input', '5', leave=True)
    other = 5 / 2 ** Z.inv_cdf(0.05)
    near('and with the other', await page.until(where(0, 'gm'), lambda text: abs(float(text) - other) < 1e-3 * other), other)
    await page.choose('#table-out thead th:nth-of-type(2) select', '')
    check('one column is not enough', await page.settle("document.getElementById('table-state').textContent", 'Choose what two of the columns are.'), 'Choose what two of the columns are.')
    check('and there is nothing to export', await page.shown('#table-end'), False)
    await page.paste('#table-text', 'Element\tMean\tP95\nCs <b>\t5\t12\nSr\t5\t6')
    await page.settle(head, ['name', 'mean', 'p'])
    check('where two fit, the narrowest is given and it is said', await page.settle("document.querySelector('.row-note').textContent", 'Two lognormals fit; this is the narrowest.'), 'Two lognormals fit; this is the narrowest.')
    check('a heading stands as what is under it does: over words to the left, over numbers to the right', await page.ev(
        "(() => { const t = document.getElementById('table-out'), cells = t.tBodies[0].rows[0].cells; return [...t.rows[1].cells].filter((h, i) => getComputedStyle(h).textAlign !== getComputedStyle(cells[i]).textAlign).map((h) => h.textContent); })()"), [])
    await page.press('[data-add="0"]')
    check('a row becomes a distribution of the page', [await page.settle(TABS, ['A', '*Cs <b>']), await page.ev(FIELDS)], [['A', '*Cs <b>'], {'1mean': '5', '2p': '95', '2x': '12'}])
    name, kind, body = await page.saved(page.menu('export-table', 'CSV'))
    lines = [line.replace('"', '') for line in body.decode('utf-8-sig').split('\r\n')]
    check('the table as CSV: what was given and what came out', [name, lines[0].startswith('Name,mean, given,P95, given,μ,σ,gm,gsd,Mean,sd,'), len(lines), lines[1].startswith('Cs <b>,5,12,')], ['lognormal-table.csv', True, 3, True])
    text = await page.copied(page.menu('export-table', 'Copy'))
    near('and for a spreadsheet', text.split('\n')[2].split('\t')[1], 5)
    await page.fill('#percentiles', '10 90')
    check('it has the percentiles of the results', await page.settle("[...document.querySelectorAll('#table-out thead th[scope=col]')].map((e) => e.textContent).filter((t) => /^P\\d+$/.test(t))", ['P10', 'P90']), ['P10', 'P90'])
    await page.choose('#table-out thead th:nth-of-type(2) select', 'GM')
    await page.settle("((JSON.parse(localStorage.getItem('logn.view')) || {}).table || {}).whats", ['name', 'GM', 'p95'])
    await page.goto()
    check('the next visit has the table, its columns as they were said to be', [await page.ev(head), await page.ev("document.getElementById('table-text').value.length > 20")], [['name', 'GM', 'p'], True])
    kept = "((JSON.parse(localStorage.getItem('logn.view')) || {}).table || {}).whats"
    there = "[document.getElementById('table-text').value.length > 20, document.getElementById('table-out').children.length > 0, document.getElementById('start-again').disabled]"
    await page.press('#start-again')
    check('Start again takes the table, too', await page.settle(there, [False, False, True]), [False, False, True])
    check('and out of what is kept', await page.settle(kept, []), [])
    await page.press('#message .btn')
    check('Undo brings it back as it was', [await page.settle(there, [True, True, False]), await page.ev(head), await page.settle(kept, ['name', 'GM', 'p95'])], [[True, True, False], ['name', 'GM', 'p'], ['name', 'GM', 'p95']])
    await page.press('#start-again')
    await page.settle(there, [False, False, True])
    await page.paste('#table-text', 'gm\tgsd\n3\t2')
    check('until another is pasted', [await page.settle(head, ['GM', 'GSD']), await page.ev(MESSAGE)], [['GM', 'GSD'], ''])
    await page.paste('#table-text', 'gm\tgsd\n' + '\n'.join(f'{1 + i}\t2' for i in range(450)))
    said = '450 rows. The first 300 are shown; a copy or a file has them all.'
    check('a long one is cut on the screen', [await page.settle("document.getElementById('table-state').textContent", said), await page.ev("document.querySelectorAll('#table-out tbody tr').length")], [said, 300])
    check('and not in the copy', (await page.copied(page.menu('export-table', 'Copy'))).count('\n'), 450)
    await page.press('#table-clear')
    check('cleared', [await page.settle("document.getElementById('table-out').children.length", 0), await page.ev(FOCUS), await page.text('#table-state')], [0, 'table-text', ''])


async def code(page):
    await page.fresh('#A=gm:3,gsd:2&unit=mg/L')
    await page.press('#code-details > summary')
    lines = "[...document.querySelectorAll('#code-lines code')].map((e) => e.textContent)"
    check('for Excel', (await page.ev(lines))[1], '=LOGNORM.DIST(A1, 1.09861228867, 0.69314718056, TRUE)')
    await page.choose('#program', 'scipy')
    want = ['from scipy.stats import lognorm', 'lognorm(s=0.69314718056, scale=3).pdf(x)']
    check('for SciPy', (await page.until(lines, lambda g: isinstance(g, list) and 'scipy' in g[0]))[:2], want)
    text = await page.copied(page.press('.code-line:nth-child(2) .btn'))
    check('a line copied', text, want[1])
    text = await page.copied(page.press('#copy-code'))
    check('all of them, without the words', [text.split('\n')[:2], len(text.split('\n'))], [want, 5])
    check('the distribution in words', (await page.text('.code-words')).startswith('Lognormal distribution with geometric mean 3 mg/L'))
    await page.menu('copy-results', 'Decimal comma')
    await page.key('Escape')
    await page.choose('#program', 'excel')
    check('a spreadsheet with the decimal comma', (await page.until(lines, lambda g: isinstance(g, list) and 'LOGNORM' in g[0]))[1], '=LOGNORM.DIST(A1; 1,09861228867; 0,69314718056; TRUE)')
    await page.fill('#field-2-GSD', '1')
    check('no spread, no lines', await page.settle("document.getElementById('code-note').textContent", 'With no spread this is no lognormal in any of these programs.'), 'With no spread this is no lognormal in any of these programs.')
    await page.fill('#field-2-GSD', '')
    check('and none before there is a distribution', [await page.settle("document.getElementById('code-note').textContent", 'The lines are written once the distribution is given by two numbers.'), await page.ev("document.getElementById('copy-code').disabled")], ['The lines are written once the distribution is given by two numbers.', True])


async def keyboard(page):
    await page.fresh('#A=gm:3,gsd:2&B=mean:5,sd:2')
    await page.ev("document.querySelector('.dist-name').focus()")
    stops = []
    for _ in range(60):
        await page.key('Tab')
        where = await page.ev("(() => { const e = document.activeElement, o = getComputedStyle(e); return [e === document.body ? 'body' : e.id || e.dataset.id || (e.dataset.letter ? e.className + ' ' + e.dataset.letter : '') || (e.closest('[data-info-key]') || { dataset: {} }).dataset.infoKey || e.textContent.trim().slice(0, 20) || e.tagName, o.outlineStyle !== 'none' && parseFloat(o.outlineWidth) >= 1.5]; })()")
        stops.append(where)
        if where[0] in ('body', 'equations-details') or where[0].startswith('Equations'):
            break
    names = [name for name, _ in stops]
    check('the pills are one stop, the numbers are one', [sum(n in ('mu', 'GM', 'mean', 'sigma', 'GSD') for n in names), 'field-1-GM' in names, 'field-2-GSD' in names], [1, True, True])
    order = [n for n in names if n in ('dist-add', 'copy-link', 'field-1-GM', 'digits', 'percentiles', 'share-a', 'axis', 'chart-frame', 'export-comparison')]
    check('and the order is that of the page', order, ['dist-add', 'copy-link', 'field-1-GM', 'digits', 'percentiles', 'share-a', 'axis', 'chart-frame', 'export-comparison'])
    check('where the keyboard is can be seen at every one', [n for n, seen in stops if not seen and n != 'body'], [])
    await page.ev("document.getElementById('copy-results').focus()")
    await page.key('Enter')
    here = "(() => { const e = document.activeElement; return e.closest('.menu') ? e.textContent : e.id; })()"
    check('a menu opens on its first item', await page.settle(here, 'For a spreadsheet'), 'For a spreadsheet')
    await page.key('ArrowDown', times=2)
    check('the arrows go down it', await page.ev(here), 'Decimal comma')
    await page.key('ArrowDown')
    check('and round', await page.ev(here), 'For a spreadsheet')
    await page.key('Escape')
    check('Escape goes back to the button', await page.settle(here, 'copy-results'), 'copy-results')
    await page.ev("document.querySelector('#numbers .value').focus()")
    text = await page.copied(page.key('Enter'))
    near('Enter on a number copies it', text, math.log(3), 1e-12)
    await page.key('ArrowRight', times=2)
    text = await page.copied(page.key('Enter'))
    near('and the arrows go from one to the next', text, math.exp(math.log(3) + math.log(2) ** 2 / 2), 1e-12)


async def at_sizes(page, sizes):
    """The page as full as it gets, everything in it open, in windows of these sizes."""
    state = '#A=gm:3e6,gsd:2,name:Partition+coefficient+Kd&B=mean:5,sd:2,name:Release&C=mean:5,p95:12&D=data:3+4+5+7+8+12+22+40+60&E=product:A*B&F=gm:1,gsd:2&G=gm:2,gsd:3&H=gm:9,gsd:2&unit=Bq/kg+dry+weight&limits=2,8&selected=C&digits=10'
    wide = ("(() => { const w = document.documentElement.clientWidth, out = [];"
            " if (document.documentElement.scrollWidth > w) out.push('the page scrolls sideways');"
            " for (const e of document.querySelectorAll('#logn *')) { if (!e.getClientRects().length || e.closest('.scroll, #chart, .code-line, .off-screen, .eq-group, .value-label')) continue; const r = e.getBoundingClientRect(); if (r.right > w + 1 || r.left < -1) out.push(e.id || e.className || e.tagName); }"
            " return out.slice(0, 5); })()")
    cut = ("[...document.querySelectorAll('#logn .btn, #logn .pill, #logn .value-number, #logn .panel-title')].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => (e.id || e.textContent).slice(0, 30))")
    for width, height, theme in sizes:
        await page.fresh(state, width, height, theme)
        await page.ev("for (const d of document.querySelectorAll('#logn details')) d.open = true; document.getElementById('table-example').click(); document.getElementById('chart-more').click()")
        await page.settle("document.querySelectorAll('#table-out tbody tr').length", 4)
        name = f'{width} × {height}'
        check(f'{name}: nothing is wider than the window', await page.settle(wide, []), [])
        check(f'{name}: no word is cut', await page.ev(cut), [])
        check(f'{name}: the chart is as wide as its place', await page.settle("document.getElementById('chart').layout.width === document.getElementById('chart-frame').clientWidth"))
        columns = await page.ev("getComputedStyle(document.getElementById('columns')).gridTemplateColumns.split(' ').length")
        check(f'{name}: {"two columns" if width >= 1015 else "one column"}', columns, 2 if width >= 1015 else 1)
        if width < 700:
            small = await page.ev("[...document.querySelectorAll('#logn :is(input[type=text], textarea, select)')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.dataset.field)")
            check(f'{name}: no field small enough for a phone to zoom in on', small, [])
        for button in ('copy-results', 'save-chart', 'export-comparison'):
            await page.press(f'#{button}')
            await page.settle("(() => { const e = document.querySelector('.menu:popover-open'); return !!e && getComputedStyle(e).visibility === 'visible'; })()")
            inside = await page.ev("(() => { const r = document.querySelector('.menu:popover-open').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()")
            check(f'{name}: the menu {button} is inside the window', inside)
            await page.key('Escape')
            await page.settle("!document.querySelector('.menu:popover-open')")
        await page.press('.dist-close[data-letter="H"]')
        await page.settle("!!document.querySelector('.message-box')")
        inside = await page.ev("(() => { const r = document.querySelector('.message-box').getBoundingClientRect(), f = document.querySelector('footer').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= f.top; })()")
        check(f'{name}: a message stands over the footer', inside)
        await page.ev('scrollTo(0, 1e6)')
        check(f'{name}: the last section is clear of the footer', await page.settle("[...document.querySelectorAll('#logn > *')].pop().getBoundingClientRect().bottom <= document.querySelector('footer').getBoundingClientRect().top + 1"))
        if SHOTS:
            await page.ev('scrollTo(0, 0)')
            r = await page.call('Page.captureScreenshot', {'format': 'png'})
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, f'logn-{width}x{height}-{theme}.png'), 'wb') as f:
                f.write(base64.b64decode(r['result']['data']))


async def windows(page):
    await at_sizes(page, ((1500, 950, 'light'), (1280, 800, 'dark'), (1024, 768, 'light'), (820, 1100, 'dark')))


async def phones(page):
    await at_sizes(page, ((640, 900, 'light'), (390, 844, 'dark'), (390, 664, 'light'), (375, 548, 'light'), (280, 653, 'light')))


async def touch(page):
    await page.fresh('#A=gm:3,gsd:2', 390, 844)
    await page.ev("document.getElementById('chart-frame').scrollIntoView({ block: 'center' })")
    r = await page.ev("(() => { const r = document.getElementById('chart').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 3]; })()")
    await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': r[0], 'y': r[1]}]})
    check('a finger put down reads the curve there', await page.settle("!document.getElementById('readout').hidden"))
    first = await page.text('.readout-x')
    await page.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': r[0] + 60, 'y': r[1] + 2}]})
    check('a finger reads the curve, and goes along it', (await page.until("document.querySelector('.readout-x').textContent", lambda t: t != first)) != first)
    await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    check('what it has read stays', await page.shown('#readout'))
    await page.ev("document.getElementById('unit').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }))")
    check('until one goes down elsewhere', await page.settle("document.getElementById('readout').hidden"))
    check('and the page was not zoomed or moved by it', await page.ev("document.getElementById('chart')._fullLayout.dragmode"), False)


async def paper(page):
    """The page for as long as printing takes, how many pages that makes, and that the screen is as it was."""
    screen = {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, {'name': 'prefers-reduced-motion', 'value': 'reduce'}]}
    link = f'#A=gm:3,gsd:2,name:Kd&B=data:{"+".join(str(100 + 7 * n) for n in range(38))},name:Release&C=product:A*B,name:Dose&selected=B&unit=mg/L&limits=2,8'
    await page.fresh(link, theme='dark')
    await page.ev("for (const d of document.querySelectorAll('#logn details')) d.open = true; document.getElementById('table-example').click(); document.getElementById('chart-more').click()")
    await page.settle("document.querySelectorAll('#table-out tbody tr').length", 4)
    await page.until("document.querySelectorAll('#equations mjx-container').length", lambda n: isinstance(n, int) and n > 30)
    await page.press('#cards .value:nth-child(1)')
    await page.settle("!!document.querySelector('.message-box')")
    await page.press('[data-info-key="sec:results"] .info-btn')
    await page.settle("!!document.querySelector('.info-panel')")
    await page.ev("document.getElementById('copy-results').focus({ preventScroll: true })")
    how = ("(() => { const html = document.documentElement, chart = document.getElementById('chart'); return { theme: html.getAttribute('data-theme'), class: html.className, keyboard: document.activeElement.id,"
           " chart: [chart.layout.width, chart.layout.height, chart.layout.xaxis.tickfont.color], small: [...document.querySelectorAll('#logn :is(textarea, .scroll)')].map((e) => e.style.cssText).join(''),"
           " names: [...document.querySelectorAll('.compare-name')].map((e) => e.tagName), head: !!document.getElementById('paper-head') }; })()")
    before = await page.ev(how)
    await page.call('Emulation.setEmulatedMedia', {'features': [screen['features'][0], {'name': 'prefers-reduced-motion', 'value': 'no-preference'}]})
    fading = await page.ev("(() => { dispatchEvent(new Event('beforeprint')); return document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.effect.target.id || a.effect.target.tagName); })()")
    check('it has its colours at once, and no field fades to them: Safari does not wait', fading, [])
    await page.call('Emulation.setEmulatedMedia', {'media': 'print', **screen})
    during = await page.ev(how)
    check('printed, it is in the light theme, and the chart too', [before['theme'], during['theme'], before['chart'][2] != during['chart'][2]], ['dark', 'light', True])
    check('its address stands at the top', await page.text('#paper-head'), f'Lognormal Conversions {URL}{link}')
    left = "[...document.querySelectorAll('body > header, body > footer, .nav-toggle, .kvot-fullwin, .info-panel, .message-box, .info-btn, #logn button:not(.value), #dist-bar, #link-note, #metrics, #digits, #axis, #chart-settings, #percentiles, #table-text')].filter((e) => e.getClientRects().length).map((e) => e.id || e.className)"
    check('nothing that only a screen has a use for', await page.ev(left), [])
    check('the data all of them, on two lines', await page.ev("(() => { const e = document.querySelector('#metric-panels textarea'), line = parseFloat(getComputedStyle(e).lineHeight) || 1.2 * parseFloat(getComputedStyle(e).fontSize); return [e.scrollHeight <= e.offsetHeight, e.scrollHeight > 1.5 * line, e.offsetHeight < 3 * line]; })()"), [True, True, True])
    wide = ("(() => { const out = [], page = document.getElementById('logn').getBoundingClientRect(), edge = page.right + 1; if (page.width > 700) out.push('the page');"      # A4 has 703 px within the margins
            " for (const e of document.querySelectorAll('#logn *')) if (e.getClientRects().length && !e.closest('svg, .off-screen, mjx-assistive-mml') && e.getBoundingClientRect().right > edge) out.push(e.id || e.className || e.tagName); return out.slice(0, 5); })()")
    check('nothing wider than the paper', await page.ev(wide), [])
    check('a wide table in smaller type, and not zoomed, which Safari does by half', await page.ev("(() => { const box = document.querySelector('#table-out').closest('.scroll'); return [getComputedStyle(box).zoom, parseFloat(getComputedStyle(box.querySelector('td')).fontSize) < 9, box.querySelector('table').offsetWidth > 0.9 * box.clientWidth, box.querySelector('select').offsetHeight < 14]; })()"), ['1', True, True, True])
    titles = ("(() => { const box = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, frame = box(document.getElementById('chart-frame'));"
              " const all = [...document.querySelectorAll('#chart :is(.xtitle, .ytitle, .y2title)')], numbers = [...document.querySelectorAll('#chart :is(.xtick, .ytick, .y2tick) text')].map(box);"
              " return [all.length, all.map((e) => [e.textContent, box(e)]).filter(([, r]) => r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom || numbers.some((n) => hit(r, n))).map(([text]) => text)]; })()")
    check('the titles of the axes beside their numbers', await page.ev(titles), [3, []])
    check('no section is parted that has room on a page, so no heading stands alone', await page.ev("[...document.querySelectorAll('#inputs, #logn .kvot-info-sec, #logn tr')].filter((e) => e.getClientRects().length && getComputedStyle(e).breakInside !== 'avoid').map((e) => e.id || e.className)"), [])
    check('names in the comparison as text, which a heading repeated on the next page can have', during['names'], ['SPAN'] * 3)
    # in this order, as the browsers do it: a button that is not on paper cannot have the keyboard while it is paper
    await page.call('Emulation.setEmulatedMedia', {'media': '', **screen})
    await page.ev("dispatchEvent(new Event('afterprint'))")
    check('and then the page is as it was', await page.settle(how, before), before)
    await page.press('.info-panel-close')
    await page.press('#compare-table .compare-name[data-letter="A"]')
    check('a name in the comparison selects as before', await page.settle(TABS, ['*Kd', 'Release', 'Dose']), ['*Kd', 'Release', 'Dose'])

    # the same tab from here on, with another address and another size: a page opened anew costs more than all of this
    await page.ev("for (const id of ['code', 'table', 'equations']) document.getElementById(id + '-details').open = false; document.getElementById('chart-more').click(); location.hash = '#A=gm:3,gsd:2&unit=mg/L&limits=2,8'")
    await page.settle(TABS, ['*A'])
    how = "[document.documentElement.getAttribute('data-theme'), document.documentElement.className, document.getElementById('chart').layout.width === document.getElementById('chart-frame').clientWidth, scrollY, document.activeElement.id]"
    for name, width, height in (('a window', 1500, 950), ('a phone', 390, 844)):
        await page.size(width, height)
        await page.settle("document.getElementById('chart').layout.width === document.getElementById('chart-frame').clientWidth")
        await page.ev("scrollTo(0, 40); document.getElementById('dist-add').focus({ preventScroll: true })")
        before = await page.ev(how)
        check(f'two numbers, their results and their chart are one page, printed from {name}: A4, Letter, A5', [await page.printed(8.27, 11.69), await page.printed(8.5, 11), await page.printed(5.83, 8.27)], [1, 1, 1])
        check('and the screen is as it was, down to where it was scrolled and where the keyboard was', [before, await page.settle(how, before)], [['dark', '', True, 40, 'dist-add']] * 2)
    await page.ev("dispatchEvent(new Event('beforeprint'))")
    check('a section that is folded is not on paper', await page.shown('#equations-details'), False)
    await page.ev("dispatchEvent(new Event('afterprint'))")
    await page.ev("location.hash = '#A=data:%s'" % '+'.join(str(n) for n in range(1, 121)))
    await page.settle(CHOSEN, ['data'])
    await page.ev("dispatchEvent(new Event('beforeprint'))")
    check('an address nobody would read is left out for the page\'s own', await page.text('#paper-head'), f'Lognormal Conversions {URL}')
    check('nor is a share there that is not asked for', [await page.shown('#share-band'), await page.shown('#percentile-values')], [False, True])
    await page.ev("dispatchEvent(new Event('afterprint'))")
    await page.fill('#share-a', '30')
    await page.settle("!!document.querySelector('#share-values.is-asked')")
    await page.ev("dispatchEvent(new Event('beforeprint'))")
    check('one asked for is, and an empty field beside it says nothing', [await page.shown('#share-band'), await page.ev("getComputedStyle(document.getElementById('share-b'), '::placeholder').color")], [True, 'rgba(0, 0, 0, 0)'])
    await page.ev("dispatchEvent(new Event('afterprint'))")


async def marks(page):
    """Numbers with marks of thousands, powers and blanks in them, and headings: what would be a wrong number without a word."""
    hint = "document.getElementById('hint-1').textContent"
    await page.fresh('#A=gm:3,gsd:2')
    await page.press('.pill[data-id="data"]')
    await page.paste('#field-1-data', '12,500\n950.5\n3,100')
    near('commas between thousands, where a point says that they are', await value(page, 'median', (12500 * 950.5 * 3100) ** (1 / 3)), (12500 * 950.5 * 3100) ** (1 / 3))
    check('which is said, and can be changed', [await page.ev(hint), await page.ev("document.querySelector('#commas select').value")], ['3 values. “12,500” is read as 12500.', 'thousands'])
    await page.paste('#field-1-data', '1,234\n2,345')
    near('with nothing that says so a comma is a decimal mark', await value(page, 'median', (1.234 * 2.345) ** 0.5), (1.234 * 2.345) ** 0.5)
    await page.choose('#commas select', 'thousands')
    near('and the visitor can say that it is not', await value(page, 'median', (1234 * 2345) ** 0.5), (1234 * 2345) ** 0.5)
    await page.paste('#field-1-data', '1\u00a0234,5\n2\u00a0345,6')
    check('which does not make a number of what it does not fit', await page.settle(hint, '0 values. Left out, as they are no numbers: “1234,5” and “2345,6”.'), '0 values. Left out, as they are no numbers: “1234,5” and “2345,6”.')
    await page.choose('#commas select', 'decimal')
    near('blanks between thousands, as a spreadsheet has them', await value(page, 'median', (1234.5 * 2345.6) ** 0.5), (1234.5 * 2345.6) ** 0.5)
    await page.paste('#field-1-data', '3 × 10⁻⁵\n4 × 10⁻⁵')
    near('powers of ten with blanks in them', await value(page, 'median', 12 ** 0.5 * 1e-5), 12 ** 0.5 * 1e-5)

    await page.goto('#A=gm:3,gsd:2&B=product:A')
    await page.press('button.dist-name[data-letter="B"]')
    for text, want, said in (('1 000 × A', 3000, 'Read as 1000.'), ('1,000.5 × A', 3001.5, 'Read as 1000.5.'), ('10⁻³ × A⁻¹', 1 / 3000, None), ('1,000 × A', 3, 'Read as 1.')):
        await page.paste('#field-1-product', text)
        near(f'the product {text}', await value(page, 'median', want), want)
        if said:
            check('and how its number was read', await page.settle(hint, said), said)

    await page.goto('#A=gm:5,gsd:2&B=gm:12,gsd:2&C=product:A*B')
    await page.press('.dist-close[data-letter="B"]')
    await page.settle(TABS, ['*A', 'C'])
    await page.press('#dist-add')
    check('a new one does not take the letter a product still names', await page.settle(TABS, ['A', 'C', '*D']), ['A', 'C', '*D'])
    check('so the product still says what it lacks', await page.text('.compare-state.is-error'), 'There is no distribution B on the page.')
    for n in range(4, 8):
        await page.press('#dist-add')
        await page.settle("document.querySelectorAll('.dist-tab').length", n)
    await page.press('#dist-add')
    said = 'The distribution is added as B, which C is made from.×'
    # the message first: it goes by itself after four seconds
    check('but where no other is left, and says so', [await page.told(said), await page.settle("document.querySelectorAll('.dist-tab').length", 8)], [said, 8])

    await page.goto()
    await page.press('#table-details > summary')
    head = "[...document.querySelectorAll('#table-out thead select')].map((e) => e.value)"
    state = "document.getElementById('table-state').textContent"
    row = "[...document.getElementById('table-out').tBodies[0].rows[%d].cells].slice(%d).map((c) => c.textContent)"
    await page.paste('#table-text', 'Table 3. Kd, soils\nElement\tGM\tCV (%)\n\tL/kg\t\nCs\t12,500\t30\nSr\t950.5\t45')
    check('a title over a table, units under its headings, a CV in percent', [await page.settle(head, ['name', 'GM', 'CV%']), await page.ev(state)], [['name', 'GM', 'CV%'], '2 rows. The line above the headings is left out.'])
    got = await page.ev(row % (0, 4))
    near('thousands are thousands', got[2], 12500)
    near('and 30 is 30 %', got[7], 0.3)
    text = await page.copied(page.menu('export-table', 'Copy'))
    check('what was given is in the copy as it was read', text.split('\n')[1].split('\t')[:3], ['Cs', '12500', '30'])
    await page.press('.dist-close[data-letter="D"]')
    await page.press('[data-add="0"]')
    check('and in the fields of a row taken up', await page.settle(FIELDS, {'1GM': '12500', '2CV': '30 %'}), {'1GM': '12500', '2CV': '30 %'})
    await page.paste('#table-text', 'Element\tKd\terr\nCs\t3\t2')
    said = 'The headings do not say what the columns are: choose two.'
    check('headings that say nothing: nothing is taken for the mean', [await page.settle(state, said), await page.ev(head)], [said, ['name', '', '']])
    await page.paste('#table-text', 'Element\tmean (log10)\tSD (log10)\nCs\t3\t2')
    check('nor are those of a logarithm to base 10', [await page.settle("document.querySelectorAll('.column-title')[1].textContent", 'mean (log10)'), await page.ev(head)], ['mean (log10)', ['name', '', '']])


async def work(page):
    """What a visitor has done is not lost: to a large data set, to a second link, to the Example, to a message."""
    stored = "(JSON.parse(localStorage.getItem('logn.state')) || { dists: [] })"
    await page.fresh('#A=gm:3,gsd:2,name:Kd')
    await page.fill('#field-1-GM', '4')
    await page.press('#dist-add')
    await page.settle(TABS, ['Kd', '*B'])
    await page.press('.pill[data-id="data"]')
    # two hundred thousand values: more than is kept
    await page.ev("(() => { const t = document.getElementById('field-1-data'); t.value = Array.from({ length: 200000 }, (_, i) => (1 + (i * 7919 % 1000) / 100).toFixed(2)).join('\\n') + '\\n'.repeat(60000) + '5'; t.dispatchEvent(new Event('input', { bubbles: true })); })()")
    said = '200,001 values. They are more than the browser keeps: the next visit has the lognormal fitted to them.'
    check('more values than are kept: that is said with them', await page.settle("document.getElementById('hint-1').textContent", said), said)
    mu, sigma = await page.result('mu'), await page.result('sigma')
    check('the rest is kept', await page.settle(f"{stored}.dists.map((d) => d.metrics.join())", ['GM,GSD', 'mu,sigma']), ['GM,GSD', 'mu,sigma'])
    await page.goto()
    check('the next visit has the other distribution, and the one that was fitted', [await page.ev(TABS), [await page.result('mu'), await page.result('sigma')]], [['Kd', '*B'], [mu, sigma]])
    said = 'The data of B were more than the browser keeps: it is given by the lognormal that was fitted to them.'
    check('and says what became of the data', await page.text('#link-text'), said)
    await page.press('#link-close')
    check('until that is shut', await page.settle("document.getElementById('link-note').hidden"))

    # links, one after another
    await page.goto('#A=mean:5,sd:2')
    await page.fill('#field-1-mean', '6')
    await page.settle("(JSON.parse(localStorage.getItem('logn.before')) || []).length", 1)
    await page.goto('#A=mode:7,sd:2')
    await page.press('#link-back')
    check('a second link does not take away what was there before the first: the last comes back', [await page.settle(FIELDS, {'1mean': '6', '2SD': '2'}), await page.text('#link-text')], [{'1mean': '6', '2SD': '2'}, 'What was here before a link was opened is kept.'])
    await page.press('#link-back')
    check('and then the first', [await page.settle(TABS, ['Kd', '*B']), await page.shown('#link-note')], [['Kd', '*B'], False])
    await page.press('#message .btn')
    check('which can be undone', [await page.settle(FIELDS, {'1mean': '6', '2SD': '2'}), await page.shown('#link-back')], [{'1mean': '6', '2SD': '2'}, True])
    await page.press('#link-close')
    check('what is let go can be had again', [await page.settle("document.getElementById('link-note').hidden"), await page.ev(MESSAGE)], [True, 'What was here before is no longer kept.Undo×'])
    await page.press('#message .btn')
    await page.press('#link-back')
    check('whole', await page.settle(TABS, ['Kd', '*B']), ['Kd', '*B'])
    await page.ev("location.hash = '#A=gm:8,gsd:2'")
    await page.settle(FIELDS, {'1GM': '8', '2GSD': '2'})
    await page.ev("location.hash = '#A=gm:9,gsd:2'")
    await page.settle(FIELDS, {'1GM': '9', '2GSD': '2'})
    await page.press('#link-back')
    check('a link only looked at is not put aside itself', await page.settle(TABS, ['Kd', '*B']), ['Kd', '*B'])

    # the page's own link
    await page.goto('#A=gm:3,gsd:2')
    await page.fill('#field-1-GM', '3,50')
    await page.menu('copy-results', 'Decimal comma')
    await page.key('Escape')
    await page.copied(page.press('#copy-link'))
    await page.settle(f"{stored}.dists[0].values['GM@1'].GM", '3,50')
    await page.ev('localStorage.removeItem("logn.before")')
    await page.goto('#A=gm:3.5,gsd:2')
    check('its own link opened again is the page as it was, and no stranger’s', [await page.ev(FIELDS), await page.shown('#link-note')], [{'1GM': '3,50', '2GSD': '2'}, False])
    await page.goto('#A=gm:7,gsd:2')
    check('and another’s does not change how the visitor has numbers written', [await page.ev("document.querySelector('#res-median').textContent"), ',' in await page.copied(page.press('#cards .value:nth-child(1)'))], ['7', True])

    # the pasted table, and the message
    await page.ev("document.getElementById('table-details').open = true")
    text = "document.getElementById('table-text').value"
    await page.paste('#table-text', 'Mine\t3\t2')
    await page.settle("document.querySelectorAll('#table-out tbody tr').length", 1)
    await page.press('#table-example')
    check('the Example over a table of one’s own can be undone', await page.settle(MESSAGE, 'The example is in the place of your rows.Undo×'), 'The example is in the place of your rows.Undo×')
    boxes, at = "document.querySelectorAll('#message .message-box').length", "(({ left, top }) => [left, top])(document.querySelector('#message .btn').getBoundingClientRect())"
    alone = await page.ev(at)
    await page.press('#cards .value:nth-child(1)')
    await page.settle(boxes, 2)
    check('also when something has been copied since', [await page.ev("document.querySelector('#message .btn').textContent"), 'copied' in await page.ev(MESSAGE)], ['Undo', True])
    two = await page.ev(at)
    await page.settle(boxes, 1)
    check('and the Undo stays where it is as the other message comes and goes', [two, await page.ev(at)], [alone, alone])
    await page.press('#message .btn')
    check('and the rows are back', await page.settle(text, 'Mine\t3\t2'), 'Mine\t3\t2')
    await page.press('#table-clear')
    await page.settle(text, '')
    await page.press('#message .btn')
    check('so can Clear', [await page.settle(text, 'Mine\t3\t2'), await page.settle("document.querySelectorAll('#table-out tbody tr').length", 1)], ['Mine\t3\t2', 1])

    # a file dropped beside the field
    got = await page.ev("""(() => { const d = new DataTransfer(); d.items.add(new File(['1 2'], 'x.txt')); const at = document.getElementById('results');
      return ['dragover', 'drop'].map((type) => !at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d }))); })()""")
    check('a file dropped beside a field does not take the page away', got, [True, True])


async def steady(page):
    """A press that ends a field's change reaches what it was on, and the keyboard is not thrown to the top of the page."""
    async def pressed(act, selector):
        """A field changed as it is left, by the press itself."""
        await act()
        x, y = await page.at(selector)
        await page.mouse('mouseMoved', x, y)
        await page.mouse('mousePressed', x, y, button='left', clickCount=1)
        await page.mouse('mouseReleased', x, y, button='left', clickCount=1)
    await page.fresh('#A=gm:3,gsd:2&B=mean:5,sd:2&limits=1,2')
    await page.ev("document.getElementById('code-details').open = true")
    await page.copied(page.press('.code-line:nth-child(2) .btn'))
    await page.ev("window.__clip.text = null")
    await pressed(lambda: page.fill('#share-a', '1.5'), '.code-line:nth-child(2) .btn')
    check('the first press on Copy after a field', (await page.until('window.__clip.text', lambda t: t is not None) or '').startswith('=LOGNORM.DIST'))
    await page.fill('#percentiles', '10 90')
    await pressed(lambda: page.fill('#share-a', '1.7'), '#compare-table .compare-name[data-letter="B"]')
    check('on a name in the comparison', await page.settle(TABS, ['A', '*B']), ['A', '*B'])
    await page.fill('#share-b', '3')
    await page.key('Tab')
    here = await page.ev(FOCUS)
    await page.fill('#share-b', '4')
    await page.ev("document.querySelector('#compare-table .compare-name[data-letter=\"A\"]').focus()")
    await page.key('Enter')
    check('Enter there keeps the keyboard there', [await page.settle(TABS, ['*A', 'B']), await page.ev("document.activeElement.className + document.activeElement.dataset.letter")], [['*A', 'B'], 'compare-nameA'])
    check('Tab from a field that was changed goes on', here not in ('BODY', ''), True)

    await page.ev("document.getElementById('table-details').open = true")
    await page.paste('#table-text', 'Kd\tP5\tP95\nCs\t1\t10\nSr\t2\t9')
    await page.settle("document.querySelectorAll('#table-out tbody tr').length", 2)
    await pressed(lambda: page.fill('#table-out thead input', '10'), '[data-add="1"]')
    check('on “+ add” after a percentile of the table', [await page.settle(TABS, ['A', 'B', '*Sr']), (await page.ev(FIELDS)).get('1p')], [['A', 'B', '*Sr'], '10'])
    await page.ev("document.querySelector('#table-out thead input').focus()")
    await page.fill('#table-out thead input', '20')
    await page.key('Tab')
    check('and the Tab key goes to the next column', await page.ev("document.activeElement.tagName + document.activeElement.dataset.column"), 'SELECT2')

    # what is pressed by the keyboard and then gone
    await page.goto('#A=gm:3,gsd:2&B=mean:5,sd:2&C=gm:1,gsd:3')
    enter = lambda selector: page.ev("document.querySelector(%s).focus()" % json.dumps(selector))
    where = "(() => { const e = document.activeElement; return [e.className || e.id || e.tagName, e.dataset.letter || e.textContent]; })()"
    await enter('.dist-close[data-letter="B"]')
    await page.key('Enter')
    await page.settle(TABS, ['*A', 'C'])
    check('a tab shut from the keyboard: on to the next one’s ×', await page.ev(where), ['dist-close', 'C'])
    await page.key('Enter')
    await page.settle(TABS, ['*A'])
    check('the last that can be: to + add', await page.ev(FOCUS), 'dist-add')
    await enter('#message .btn')
    await page.key('Enter')
    await page.settle(TABS, ['*A', 'C'])
    check('Undo gives it back', await page.ev(FOCUS), 'dist-add')
    await enter('#start-again')
    await page.key('Enter')
    await page.settle("document.getElementById('start-again').disabled")
    check('Start again, which is then greyed', await page.settle(FOCUS, 'copy-link'), 'copy-link')
    await enter('#digits')
    await enter('#message .message-close')
    await page.key('Enter')
    check('a message shut: back to where it was', [await page.settle(MESSAGE, ''), await page.ev(FOCUS)], ['', 'digits'])
    await enter('#copy-results')
    await page.key('Enter')
    await page.settle(MENU)
    await page.key('Tab')
    check('Tab shuts an open menu and goes on from its button', [await page.settle(MENU, False), await page.ev("document.activeElement.closest('.menu') === null && document.activeElement !== document.body")], [False, True])


async def small(page):
    """What was wrong in a corner each."""
    await page.fresh('#A=gm:3,gsd:2&limits=1.2345678,5')
    names = "[...document.querySelectorAll('#percentile-values .value-name')].map((e) => e.textContent)"
    await page.fill('#percentiles', '99.99999 0.00001')
    check('a percentile is called what it was typed as', await page.settle(names, ['P99.99999', 'P0.00001']), ['P99.99999', 'P0.00001'])
    text = await page.copied(page.menu('copy-results', 'For a spreadsheet'))
    check('and a value, in what is copied', [line.split('\t')[0] for line in text.split('\n')][-3:], ['Below 1.2345678', '1.2345678 to 5', 'Above 5'])
    check('and on the chart', await page.ev("document.getElementById('chart').layout.annotations.map((a) => a.text).filter((t) => t.startsWith('1.2') || t === '5')"), ['1.2345678', '5'])

    await page.choose('#axis', 'linear')
    await page.choose('#curves', 'plot')
    axis = "[document.getElementById('axis').value, document.querySelector('#axis [value=linear]').disabled]"
    check('the probability plot has no linear axis, and the list says which it has', await page.settle(axis, ['log', True]), ['log', True])
    await page.choose('#curves', 'pdf')
    check('the one that was chosen is there again with the others', [await page.settle(axis, ['linear', False]), await page.settle("document.getElementById('chart').layout.xaxis.type", 'linear')], [['linear', False], 'linear'])

    await page.goto('#A=mu:0,sigma:19')
    near('the sd where the variance is past what a number can be', (await page.result('sd')).replace('e+', 'e'), 6.0299e156)
    await page.ev("document.getElementById('code-details').open = true")
    check('and the lines for other programs are there', await page.ev("document.querySelectorAll('#code-lines code').length > 3"))
    await page.fill('#field-2-sigma', '240')
    await page.choose('#program', 'kompartment')
    said = 'The numbers of this distribution are too large or too small for these programs.'
    check('with more spread than that they say why they are not', await page.settle("document.getElementById('code-note').textContent", said), said)
    await page.choose('#program', 'excel')
    words = "(document.querySelector('.code-words') || {}).textContent"
    check('and the words leave out what is no number', await page.settle(words, 'Lognormal distribution with geometric mean 1 and geometric standard deviation 1.7009e+104 (μ = 0 and σ = 240 for the natural logarithm).'), 'Lognormal distribution with geometric mean 1 and geometric standard deviation 1.7009e+104 (μ = 0 and σ = 240 for the natural logarithm).')
    check('and the axis still goes from low to high', await page.ev("(() => { const [a, b] = document.getElementById('chart').layout.xaxis.range; return a < b; })()"))

    await page.goto('#A=gm:3,p1.5e-7:0.01')
    strange = "document.getElementById('link-text').textContent.includes('Not understood')"
    check('a very small percentile in a link', [await page.ev(FIELDS), await page.ev(strange)], [{'1GM': '3', '2p': '1.5e-7', '2x': '0.01'}, False])
    await page.goto('#A=gm%3A3%2Cgsd%3A2&unit=(mSv/year+per+Bq/kg)')
    check('a link whose marks were written with %', [await page.ev(FIELDS), await page.ev(strange)], [{'1GM': '3', '2GSD': '2'}, False])
    face = '\U0001f600'
    await page.ev("document.getElementById('table-details').open = true")
    await page.paste('#table-text', f'{"n" * 23}{face}\t3\t2\n=1+1\x01\t3\t2\n"two\nlines"\t3\t2')
    await page.settle("document.querySelectorAll('#table-out tbody tr').length", 3)
    check('a line break in a cell makes no row of its own', await page.ev("document.getElementById('table-out').tBodies[0].rows[2].cells[1].textContent"), 'two lines')
    name, kind, body = await page.saved(page.menu('export-table', 'Excel'))
    book = zipfile.ZipFile(io.BytesIO(body))
    sheet = book.read('xl/worksheets/sheet1.xml').decode()
    strings = book.read('xl/sharedStrings.xml').decode()
    check('a name that begins with = is a name in the workbook, and no sign stops Excel', ['<f>' in sheet, '=1+1<' in strings, '\x01' in strings, face in strings], [False, True, False, True])
    await page.press('[data-add="0"]')
    url = await page.copied(page.press('#copy-link'))
    check('a name is not cut through a sign, which no link can hold', [url is not None, await page.ev("document.querySelector('input.dist-name').value")], [True, 'n' * 23])

    drop = """(async (bytes) => { const t = document.getElementById('table-text'), d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'x.csv'));
      t.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); })(%s)"""
    for name, encoding in (('as Windows programs write it', 'windows-1252'), ('in UTF-16, as Excel does', 'utf-16')):
        await page.ev(drop % list('Ämne;gm;gsd\nKväve;3;2'.encode(encoding)))
        check(f'a file {name}', await page.settle("document.getElementById('table-text').value", 'Ämne;gm;gsd\nKväve;3;2'), 'Ämne;gm;gsd\nKväve;3;2')
        await page.ev("document.getElementById('table-clear').click()")


async def missing(page):
    """A part of the page that does not come is said, and not left as fields that do nothing."""
    up = "document.readyState === 'complete'"
    short = "!document.getElementById('logn-short').hidden"
    await page.fresh()
    check('nothing is said of a page that is whole', await page.ev(short), False)
    for part in ('logn-number.js', 'logn-ui-paper.js', 'logn.css', 'kvot-info.js'):
        await page.call('Network.setBlockedURLs', {'urls': [f'*{part}*']})
        await page.goto('#A=gm:3,gsd:2', ready=up)
        check(f'without {part}', await page.settle(short))
    page.errors.clear()
    await page.call('Network.setBlockedURLs', {'urls': []})
    await page.press('#logn-again')
    check('and loaded again it is whole', await page.settle(f'{READY} && !({short})', True, 60))


PARTS_OF_TEST = [load, info, metrics, fields, data, marks, dists, chart, offline, files, keep, work, table, code, keyboard, steady, small, missing, windows, phones, touch, paper]


async def main():
    global part_name
    names = sys.argv[1:] or [part.__name__ for part in PARTS_OF_TEST]
    known = {part.__name__: part for part in PARTS_OF_TEST}
    wrong = [name for name in names if name not in known]
    if wrong:
        print(f'no part {", ".join(wrong)}; there are {", ".join(known)}')
        return 2
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=60))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=256 * 1024 * 1024) as ws:
        page = Page(ws)
        pump = asyncio.create_task(page.pump())
        page.context = (await page.call('Target.createBrowserContext', {'disposeOnDetach': True}, browser=True))['result']['browserContextId']
        for name in names:
            part_name, began = name, time.monotonic()
            page.errors.clear(), page.console.clear()
            page.boxes = 0
            try:
                await known[name](page)
            except Exception as error:      # a part that cannot go on: its failure is said, and the next one runs
                check(f'the part went to its end ({type(error).__name__}: {str(error)[:200]})', False)
            blocked = name in ('offline', 'missing')    # their scripts are kept from them on purpose
            check('no script error', page.errors, [])
            check('nothing in the console', [] if blocked else page.console, [])
            check('no box of the browser\'s own', page.boxes, 0)
            print(f'      {name}: {time.monotonic() - began:.1f} s')
        await page.close()
        await page.call('Target.disposeBrowserContext', {'browserContextId': page.context}, browser=True)
        pump.cancel()
    print(f'\n{checks - len(failures)} of {checks} checks passed' + (f'; failed: {"; ".join(failures)}' if failures else ''))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
