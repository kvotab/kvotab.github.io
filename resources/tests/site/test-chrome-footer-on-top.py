"""The site's footer stays on top of the page above it.

The footer is fixed over the bottom of the window (kvot.css), and the page
scrolls under it. A page's own layers - a map, a table's sticky header row, a
resize handle - have z-indexes of their own, and with none on the footer they
passed over it: proj.html's map covered the footer in a window too short to
show the map above it.

Every page of the repository's root that links kvot.css is opened in a window
short enough to scroll, at a desktop width and a phone's, and scrolled from
top to bottom. At each step the element on top at five points along the
middle of the footer must be the footer or inside it. Most pages scroll
inside a box of their own that ends above the footer, so nothing of theirs
reaches it when they open; a map or a filled table later may. So a layer of
the page's own is put in its content as well, reaching under the footer with
a z-index one below the footer's (at most 9, as the page's maps, sticky
table heads and handles have), and the footer must be on top of it too. A
page whose footer is not shown (a full window) is passed over and named.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others, and FOOTER_PAGES a comma-separated list of pages. Exit status is 0
when every check passes.
"""
import asyncio, glob, json, os, sys, time, urllib.request, websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

WINDOWS = [(1100, 480), (390, 664)]
POINTS = (0.05, 0.25, 0.5, 0.75, 0.95)


def pages():
    if os.environ.get('FOOTER_PAGES'):
        return [p.strip() for p in os.environ['FOOTER_PAGES'].split(',') if p.strip()]
    found = []
    for path in sorted(glob.glob(os.path.join(ROOT, '*.html'))):
        with open(path, encoding='utf-8', errors='replace') as f:
            if 'resources/css/kvot.css' in f.read():
                found.append(os.path.basename(path))
    return found


# Where the page can scroll to, and the footer's middle line; null when no
# footer is shown.
MEASURE = """JSON.stringify((() => {
  const f = document.querySelector('body > footer');
  if (!f || !f.checkVisibility() || f.getBoundingClientRect().height < 4) return null;
  const se = document.scrollingElement;
  const r = f.getBoundingClientRect();
  return { y: Math.round(r.top + r.height / 2), max: se.scrollHeight - se.clientHeight, step: Math.max(1, Math.round(innerHeight / 2)) };
})())"""

# What is on top at points along the footer, the page scrolled to a place.
PROBE = """JSON.stringify(((top, y, xs) => {
  document.scrollingElement.scrollTop = top;
  const describe = e => {
    if (!e) return 'nothing';
    let name = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
    for (let a = e; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.zIndex !== 'auto' && s.position !== 'static') return name + ' (in ' + a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + ', z-index ' + s.zIndex + ', ' + s.position + ')';
    }
    return name;
  };
  return xs.map(x => {
    const e = document.elementFromPoint(Math.round(x * innerWidth), y);
    return e && e.closest('body > footer') ? null : describe(e);
  });
})(%d, %d, %s))"""

# The same, with a layer of the page's own laid under the footer: in its
# content, one z-index below the footer's (at most 9).
UNDER = """JSON.stringify(((y, xs) => {
  const f = document.querySelector('body > footer');
  const own = parseInt(getComputedStyle(f).zIndex, 10);
  const z = Number.isNaN(own) ? 9 : Math.max(0, Math.min(9, own - 1));
  const host = document.querySelector('main') || document.querySelector('.content') || document.body;
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:' + (innerHeight - y + 20) + 'px;z-index:' + z;
  host.appendChild(layer);
  const hits = xs.map(x => {
    const e = document.elementFromPoint(Math.round(x * innerWidth), y);
    return e && e.closest('body > footer') ? null : e === layer ? 'a layer of the page at z-index ' + z : (e ? e.tagName : 'nothing');
  });
  layer.remove();
  return hits;
})(%d, %s))"""

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


async def main():
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=64 * 1024 * 1024) as ws:
        n = 0
        pending = {}
        sid = None

        async def pump():
            async for raw in ws:
                r = json.loads(raw)
                if 'id' in r and r['id'] in pending:
                    pending.pop(r['id']).set_result(r)

        async def call(method, params=None):
            nonlocal n
            n += 1
            msg = {'id': n, 'method': method, 'params': params or {}}
            if sid and not method.startswith('Target.'):
                msg['sessionId'] = sid
            fut = asyncio.get_event_loop().create_future()
            pending[n] = fut
            await ws.send(json.dumps(msg))
            return await asyncio.wait_for(fut, 60)

        async def value(expression):
            r = await call('Runtime.evaluate', {'expression': expression, 'returnByValue': True})
            v = r.get('result', {}).get('result', {}).get('value')
            return json.loads(v) if isinstance(v, str) else v

        asyncio.create_task(pump())
        tid = (await call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        sid = (await call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
        await call('Page.enable')
        await call('Network.enable')
        await call('Network.setCacheDisabled', {'cacheDisabled': True})
        unshown = []
        try:
            for page in pages():
                for width, height in WINDOWS:
                    where = f'{page} at {width}x{height}'
                    await call('Emulation.setDeviceMetricsOverride',
                               {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': width < 600})
                    await call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/{page}?nocache={int(time.time() * 1000)}'})
                    for _ in range(150):
                        if await value("document.readyState === 'complete' && !!document.querySelector('body > footer .footer-center')"):
                            break
                        await asyncio.sleep(0.1)
                    await asyncio.sleep(1.0)  # fonts, maps and whatever the page lays out late
                    m = await value(MEASURE)
                    if m is None:
                        unshown.append(where)
                        continue
                    covered = []
                    tops = list(range(0, m['max'], m['step'])) + [m['max']]
                    for top in tops:
                        got = await value(PROBE % (top, m['y'], json.dumps(POINTS)))
                        for x, what in zip(POINTS, got):
                            if what:
                                covered.append(f'scrolled {top}px, at {round(x * width)}px: {what}')
                    check(f'{where}: the footer is on top of the page ({len(tops)} places)', covered[:4], [])
                    await value('document.scrollingElement.scrollTop = 0')
                    under = await value(UNDER % (m['y'], json.dumps(POINTS)))
                    check(f'{where}: ... and of a layer of the page laid under it', sorted({u for u in under if u}), [])
        finally:
            await call('Target.closeTarget', {'targetId': tid})
    if unshown:
        print('no footer shown, passed over: ' + ', '.join(unshown))
    print(f'\n{checks - len(failures)} of {checks} checks passed.')
    sys.exit(1 if failures else 0)


asyncio.run(main())
