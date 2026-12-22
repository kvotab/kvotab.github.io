"""Helper for driving rb.html in headless Chrome."""
import asyncio
import json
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


class Page:
    def __init__(self, ws, send, ev, logs):
        self.ws = ws
        self.send = send
        self.ev = ev
        self.logs = logs


async def open_page(bws, url='http://127.0.0.1:8765/rb.html', settle=6):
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
        r = await asyncio.wait_for(
            send('Runtime.evaluate', {'expression': expr, 'returnByValue': True,
                                      'awaitPromise': True, 'userGesture': user_gesture}),
            timeout)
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
    await send('Page.navigate', {'url': url})
    await asyncio.sleep(settle)
    return tid, Page(ws, send, ev, logs)


async def load_samples(page, names):
    """Load sample .h5 files through the app's own dialog machinery."""
    expr = """(async () => {
      await waitForH5Wasm();
      const { FS, File } = window.h5wasm;
      const names = %s;
      for (const name of names) {
        const resp = await fetch('./rb/tests/fixtures/' + encodeURIComponent(name));
        const buffer = await resp.arrayBuffer();
        loadedFileBuffers[name] = buffer;
        const internalName = `file_${Date.now()}_${Math.random().toString(36).substr(2,9)}.h5`;
        FS.writeFile('/' + internalName, new Uint8Array(buffer));
        if (loadedFiles[name]) { try { loadedFiles[name].close(); } catch(e){} }
        loadedFiles[name] = new File('/' + internalName, 'r');
        fileStates[name] = true;
        if (!fileOrder.includes(name)) fileOrder.push(name);
      }
      await updateTabs(true);
      return fileOrder.slice();
    })()""" % json.dumps(names)
    return await page.ev(expr)
