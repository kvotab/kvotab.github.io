#!/usr/bin/env python3
"""Makes rtm/images/examples/<id>.webp: the small picture on each example's card in the gallery.

Each is the example's own chart, drawn by the page: a headless Chrome opens rtm.html, chooses the example, runs it,
waits until the tab it opens on has drawn what it draws, and has the page make the picture (smallPicture in
rtm/js/rtm-ui-export.js: the lines and the colours, without the numbers and the words, on nothing).

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \\
        --remote-debugging-port=9222 --user-data-dir=/tmp/rtm-pictures about:blank
    python3 rtm/scripts/gen-example-pictures.py [id ...]

The ports are RTM_HTTP_PORT and RTM_CDP_PORT, as for the tests. With no id, every example's picture is made, and a picture
of an example that is no longer there is named, not deleted. An example whose picture is missing has a card without one.
"""
import asyncio
import base64
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / 'rtm/images/examples'
HTTP = int(os.environ.get('RTM_HTTP_PORT', '8765'))
CDP = int(os.environ.get('RTM_CDP_PORT', '9222'))
PAGE = f'http://127.0.0.1:{HTTP}/rtm.html'
TABS = 3

# The chart of the tab in sight, once nothing is being worked out: how much is drawn in it, which stands still when it is done.
DRAWN = """(() => { const s = RtmUI.state;
  if (s.running || s.swBusy || s.dgBusy || s.fitBusy || s.unBusy || s.dgBoundsAsked || s.dgLadderAsked) return '';
  const pane = document.querySelector('.rtm-pane:not([hidden])');
  const plot = [...pane.querySelectorAll('.js-plotly-plot')].find((p) => p.offsetHeight && p.data && p.data.length);
  if (!plot) return '';
  window.__small = plot;
  return `${plot.id} ${plot.data.length} ${JSON.stringify([plot.data, plot.layout], (k, x) => (ArrayBuffer.isView(x) ? Array.from(x) : x)).length}`; })()"""


async def main():
    version = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200_000_000) as ws:
        waiting, count = {}, 0

        async def call(method, params=None, session=None):
            nonlocal count
            count += 1
            i = count
            answer = waiting[i] = asyncio.get_event_loop().create_future()
            await ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}, **({'sessionId': session} if session else {})}))
            try:
                return await asyncio.wait_for(answer, 60)
            finally:
                del waiting[i]

        async def pump():
            async for raw in ws:
                r = json.loads(raw)
                if r.get('id') in waiting and not waiting[r['id']].done():
                    waiting[r['id']].set_result(r)
        asyncio.create_task(pump())

        async def picture(example, view):
            """One example's picture, from a page of its own: '' where it was made, else what was in the way."""
            tab = (await call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
            sid = (await call('Target.attachToTarget', {'targetId': tab, 'flatten': True}))['result']['sessionId']

            async def ev(js):
                r = (await call('Runtime.evaluate', {'expression': js, 'returnByValue': True, 'awaitPromise': True}, sid)).get('result', {})
                if 'exceptionDetails' in r:
                    raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails'].get('text')))[:300])
                return r.get('result', {}).get('value')

            async def until(js, limit=90):
                end = time.monotonic() + limit
                while time.monotonic() < end:
                    if await ev(js):
                        return True
                    await asyncio.sleep(0.1)
                return False
            try:
                for m in ('Runtime.enable', 'Page.enable'):
                    await call(m, session=sid)
                await call('Emulation.setFocusEmulationEnabled', {'enabled': True}, sid)
                await call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]}, sid)
                await call('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, sid)
                # Nothing kept from another example's visit is read, and nothing is left for the next.
                await call('Page.addScriptToEvaluateOnNewDocument', {'source': (
                    "for (const k of ['kvot-rtm-v1', 'kvot-rtm-aside-v1', 'kvot-rtm-opened-v1', 'kvot-rtm-phreeqc-v1', 'kvot-theme', 'kvot.rtm.formulas'])"
                    " localStorage.removeItem(k); Storage.prototype.setItem = () => {};")}, sid)
                await call('Page.navigate', {'url': PAGE}, sid)
                if not await until("document.readyState === 'complete' && typeof RtmUI !== 'undefined'"
                                   " && RtmUI.state.compiledText === document.getElementById('rtmText').value"):
                    return 'the page did not come up'
                await ev("(() => { document.querySelector('.rtm-tabs [data-tab=\"model\"]').click();"
                         " const s = document.getElementById('rtmExample'); s.value = %s;"
                         " s.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('rtmRun').click(); })()"
                         % json.dumps(example))
                if not await until("document.querySelector('.rtm-tabs button.active').dataset.tab === %s" % json.dumps(view), 240):
                    return 'its tab did not open: ' + str(await ev("document.getElementById('rtmStatus').textContent"))
                last, since, end = '', time.monotonic(), time.monotonic() + 120
                while time.monotonic() < end:
                    now = await ev(DRAWN)
                    if not now or now != last:
                        last, since = now, time.monotonic()
                    elif time.monotonic() - since > 2:
                        break
                    await asyncio.sleep(0.2)
                else:
                    return 'its chart did not come to rest'
                url = await ev("RtmUI.smallPicture(window.__small)")
                head, _, body = (url or '').partition(',')
                if head != 'data:image/webp;base64':
                    return f'no picture: {head[:60]!r}'
                (OUT / f'{example}.webp').write_bytes(base64.b64decode(body))
                return ''
            except (RuntimeError, asyncio.TimeoutError) as e:
                return f'{type(e).__name__}: {e}'
            finally:
                await call('Target.closeTarget', {'targetId': tab})

        source = (ROOT / 'rtm/js/rtm-examples.js').read_text(encoding='utf-8')
        body = source[source.index('const RTM_EXAMPLES = ') + len('const RTM_EXAMPLES = '):source.index('\n];') + 2]
        examples = json.loads(body)
        want = sys.argv[1:]
        unknown = [w for w in want if w not in {e['id'] for e in examples}]
        if unknown:
            sys.exit('no such example: ' + ', '.join(unknown))
        OUT.mkdir(parents=True, exist_ok=True)
        todo = [e for e in examples if not want or e['id'] in want]
        failed = []

        async def worker():
            while todo:
                e = todo.pop(0)
                said = await picture(e['id'], (e.get('view') or {}).get('tab', 'time'))
                if said:
                    failed.append(e['id'])
                size = (OUT / f"{e['id']}.webp").stat().st_size if not said else 0
                print(f"{e['id']}: {said or f'{size / 1024:.1f} kB'}", flush=True)
        await asyncio.gather(*(worker() for _ in range(TABS)))
        extra = sorted({p.stem for p in OUT.glob('*.webp')} - {e['id'] for e in examples})
        if extra:
            print('pictures of no example any more:', ', '.join(extra))
        print(f"{len(list(OUT.glob('*.webp')))} pictures, {sum(p.stat().st_size for p in OUT.glob('*.webp')) / 1024:.0f} kB in all")
        if failed:
            sys.exit('no picture made for ' + ', '.join(failed))


asyncio.run(main())
