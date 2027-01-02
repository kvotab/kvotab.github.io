"""Helper for driving rb.html in headless Chrome."""
import asyncio
import json
import os
import re
import urllib.request

import websockets


# A request to this machine that gets no answer is asked again. Now and then
# a connection to Chrome's debugging port is left unanswered for seconds (of
# 300 requests in a row on 2026-12-22, three took 0.6, 2.0 and 3.9 s, the
# time of a connection asked for again by the system), and a request with no
# time-out then waits 75 s and ends the test with "Operation timed out": three
# runs of a test ended so that day, with the page working. Every test here
# imports this file, so their own urlopen calls are these too. Only a plain
# GET to this machine is asked again; a request with data, or with a time-out
# of its own, is left as it was written.
_urlopen = urllib.request.urlopen


def _patient_urlopen(url, data=None, timeout=None, **kw):
    local = isinstance(url, str) and url.startswith(('http://127.0.0.1:', 'http://localhost:'))
    if not local or data is not None or timeout is not None:
        return _urlopen(url, data, **({} if timeout is None else {'timeout': timeout}), **kw)
    for attempt in range(8):
        try:
            return _urlopen(url, timeout=4, **kw)
        except OSError as e:
            if attempt == 7 or not isinstance(getattr(e, 'reason', e), TimeoutError):
                raise


urllib.request.urlopen = _patient_urlopen


LEFT_BEHIND = """for (const key of ['rb.referenceLines', 'rb.linesTable', 'rb.compareOf']) {
  try { localStorage.removeItem(key); } catch (e) { /* a page that keeps nothing */ }
}"""


class Page:
    def __init__(self, ws, send, ev, logs):
        self.ws = ws
        self.send = send
        self.ev = ev
        self.logs = logs


def beside_it(tid):
    """What else is open in the browser, for a page that does not answer.

    A tab made after it, by another test in the same browser, puts it out of
    view, and Chrome holds back the timers of such a page: on a busy machine
    for minutes. (Emulation.setFocusEmulationEnabled makes it say that it is
    in view, and holds them back all the same.)
    """
    try:
        others = [x['url'] for x in json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list')) if x['type'] == 'page' and x['id'] != tid]
    except (OSError, ValueError):
        return ', and neither does the browser'
    return f'; beside it in this browser, where a newer tab puts it out of view: {", ".join(others[:5])}' if others else ''


async def open_page(bws, url='http://127.0.0.1:8765/rb.html', settle=6, next_visit=False):
    await bws.send(json.dumps({'id': 1, 'method': 'Target.createTarget', 'params': {'url': 'about:blank'}}))
    tid = json.loads(await bws.recv())['result']['targetId']
    lst = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list'))
    ws_url = [x['webSocketDebuggerUrl'] for x in lst if x['id'] == tid][0]
    ws = await websockets.connect(ws_url, max_size=200 * 1024 * 1024)

    j = [0]
    logs = []

    def grab(r):
        m = r.get('method')
        if m == 'Runtime.consoleAPICalled' and r['params']['type'] in ('error', 'warning'):
            parts = []
            for a in r['params']['args']:
                if 'value' in a:
                    parts.append(str(a['value'])[:200])
                else:
                    parts.append(str(a.get('description', '?'))[:200])
            logs.append((r['params']['type'], ' '.join(parts)))
        elif m == 'Runtime.exceptionThrown':
            d = r['params']['exceptionDetails']
            logs.append(('exception', (d.get('exception', {}).get('description') or d.get('text', ''))[:300]))

    async def send(method, params=None):
        j[0] += 1
        await ws.send(json.dumps({'id': j[0], 'method': method, 'params': params or {}}))
        while True:
            r = json.loads(await ws.recv())
            if r.get('id') == j[0]:
                return r
            grab(r)

    async def ev(expr, timeout=120, user_gesture=False):
        """Evaluate in the page.

        `user_gesture` marks the evaluation as one, which is what a click
        really is and what the browser requires before it will let a page open
        a tab. Without it `window.open` returns null and any handoff that goes
        through a second tab fails in a way that looks like the other tab
        being broken.
        """
        try:
            r = await asyncio.wait_for(
                send('Runtime.evaluate', {'expression': expr, 'returnByValue': True,
                                          'awaitPromise': True, 'userGesture': user_gesture}),
                timeout)
        except asyncio.TimeoutError:
            raise TimeoutError(f'the page gave no answer in {timeout} s{beside_it(tid)}') from None
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return res.get('result', {}).get('value')

    await send('Runtime.enable')
    await send('Page.enable')
    await send('Log.enable')
    await send('DOM.enable')
    await send('Network.enable')
    await send('Network.setCacheDisabled', {'cacheDisabled': True})
    # A desktop viewport, whatever window the browser was started with. Some
    # checks point the mouse at the middle of the chart, and Chrome 153's
    # default headless window, 756 x 469, puts that below the viewport, where a
    # pointer event reaches nothing: test-axes.py then failed all five of its
    # tooltip checks with the page working as it should.
    await send('Emulation.setDeviceMetricsOverride',
               {'width': 1400, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False})
    # The page begins without what a test that was stopped half way has left in
    # the browser: its reference lines would be in every chart, with a column
    # each in the table under it. For this first load alone: a test that loads
    # the page again, or opens it as its reader's next visit, looks for them.
    clean = None if next_visit else await send('Page.addScriptToEvaluateOnNewDocument', {'source': LEFT_BEHIND})
    await send('Page.navigate', {'url': url})
    await asyncio.sleep(settle)
    await loaded(ev)
    if clean:
        await send('Page.removeScriptToEvaluateOnNewDocument', {'identifier': clean['result']['identifier']})
    return tid, Page(ws, send, ev, logs)


async def loaded(ev):
    """Until the page is there, a minute at most.

    On a computer busy with other work the seconds that a test gives it are not
    always enough: after seven, one page had only been asked for, and every
    check then failed.
    """
    for _ in range(240):
        if await ev("document.readyState === 'complete' && location.href !== 'about:blank' && !window.__pageBefore") is True:
            return
        await asyncio.sleep(0.25)


async def load_again(page, settle=6):
    """The page loaded once more, as its reader's next visit loads it."""
    await page.ev('window.__pageBefore = true')
    await page.send('Page.reload', {})
    await asyncio.sleep(settle)
    await loaded(page.ev)


def copies_apart(one, other, but=()):
    """The functions and constants that two scripts, by their paths from the site's folder, both have and that are not
    the same in them, word for word: a worker cannot share the page's scripts, so it has copies of some of them.

    but  the names of those that are to be apart
    """
    site = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')

    def parts(path):
        with open(os.path.join(site, path), encoding='utf-8') as f:
            text = f.read()
        found = {m[1]: m[0] for m in re.finditer(r'^const (\w+) = .*?;$', text, re.M | re.S)}
        found.update((m[1], m[0]) for m in re.finditer(r'^(?:async )?function (\w+)\(.*?^\}$', text, re.M | re.S))
        return found
    a, b = parts(one), parts(other)
    both = sorted((a.keys() & b.keys()) - set(but))
    assert len(both) > 10, f'{one} and {other} have only {both} in common'
    return [name for name in both if a[name] != b[name]]


def damaged(kind):
    """The bytes of fixtures/whole.h5 damaged in one of the ways of fixtures/damage.json (make-damaged.py says which there are)."""
    fixtures = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
    with open(os.path.join(fixtures, 'whole.h5'), 'rb') as f:
        data = bytearray(f.read())
    with open(os.path.join(fixtures, 'damage.json')) as f:
        spoiled = json.load(f)[kind]
    for at, there in spoiled:
        there = bytes.fromhex(there)
        data[at:at + len(there)] = there
    return bytes(data)


async def load_samples(page, names):
    """Files of fixtures/ opened, as the page opens the bytes it is given."""
    expr = """(async () => {
      for (const name of %s) {
        const resp = await fetch('./rb/tests/fixtures/' + encodeURIComponent(name));
        await ingestHdf5Buffer(name, await resp.arrayBuffer());
      }
      await updateTabs(true);
      return fileOrder.slice();
    })()""" % json.dumps(names)
    return await page.ev(expr)
