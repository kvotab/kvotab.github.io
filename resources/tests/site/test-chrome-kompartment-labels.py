"""Kompartment: what a block says on the diagram stays inside the block.

A block carries its name and a line under it, fitted to the width its outline
has at each line's height (kompartment/src/ui/nodelabels.js). The suite's own
tests hold that to widths worked out from a number of letters; this one holds
it to what the browser draws, on every bundled example:
  - no text crosses its block's outline, measured with the outline's own fill,
    on the slanting sides of a hexagon and a diamond as well;
  - no text is drawn on the mark in a block's corner;
  - a line over index lists that is cut still ends with how many combinations
    there are;
  - a parameter says its value, and its unit where there is room;
  - the two lines are centred on the block;
  - a name in a tile of the Matrix ends its line at a capital, an underscore, a
    dot or an operator, not in the middle of a word, and a word a letter too
    long for the tile is set smaller instead;
  - and the pages raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=%%s.json' % HTTP
HERE = os.path.dirname(os.path.abspath(__file__))
EXAMPLES = sorted(f[:-5] for f in os.listdir(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples')) if f.endswith('.json'))

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# Every text of every block: its box, the outline's reach either side of its
# middle at that height, and the mark in the corner.
TEXTS = r"""[...document.querySelectorAll('.graph-nodes .gnode')].flatMap((g) => {
  const body = g.querySelector('.gnode-body'), owner = body.ownerSVGElement, whole = body.getBBox();
  return [...g.querySelectorAll('.gnode-name, .gnode-sub')].filter((t) => t.textContent).map((t) => {
    const b = t.getBBox(), y = b.y + b.height / 2, mid = b.x + b.width / 2;
    const inside = (x) => { const p = owner.createSVGPoint(); p.x = x; p.y = y; return body.isPointInFill(p); };
    let l = mid, r = mid;
    while (inside(l - 0.5) && mid - l < 900) l -= 0.5;
    while (inside(r + 0.5) && r - mid < 900) r += 0.5;
    let mark = false;
    const glyph = g.querySelector('.gnode-glyph');
    if (glyph) {
      const q = glyph.getBBox(), m = glyph.transform.baseVal.consolidate().matrix;
      mark = b.x < (q.x + q.width) * m.a + m.e && b.x + b.width > q.x * m.a + m.e
        && b.y + 2 < (q.y + q.height) * m.d + m.f && b.y + b.height - 2 > q.y * m.d + m.f;
    }
    return { block: g.dataset.name, kind: [...g.classList].find((c) => /^gnode-/.test(c)).slice(6), line: t.classList.contains('gnode-sub') ? 'sub' : 'name',
      text: t.textContent, over: +Math.max(l - b.x, b.x + b.width - r).toFixed(2), mark, y, height: whole.height };
  });
})"""

# What a tile's line ends with, for each line of it that ends inside a word:
# the letters either side of the break.
BREAKS = r"""[...document.querySelectorAll('.matrix-label, .matrix-rate')].flatMap((e) => {
  const out = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  let before = null;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (let i = 0; i < n.length; i++) {
      const c = n.data[i];
      if (/\s/.test(c)) { before = null; continue; }
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
      const b = r.getBoundingClientRect();
      if (before && b.top > before.top + 4) out.push([e.textContent, before.c, c]);
      before = { c, top: b.top };
    }
  }
  return out;
})"""


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.session = ws, 0, None
        self.passed, self.failures = 0, []

    async def cmd(self, method, params=None, session=True):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session and self.session:
            msg['sessionId'] = self.session
        await self.ws.send(json.dumps(msg))
        while True:
            reply = json.loads(await self.ws.recv())
            if reply.get('id') == mid:
                return reply

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, what, tries=1200, pause=0.05):
        for _ in range(tries):
            try:
                if await self.ev(expression):
                    return
            except AssertionError:
                pass
            await asyncio.sleep(pause)
        raise AssertionError('waited in vain for ' + what)

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)


async def example(p, name):
    """One example's top level, and its Matrix. Its texts, for the checks over all of them."""
    await p.cmd('Page.navigate', {'url': PAGE % name})
    await p.wait("document.title.includes(' — Kompartment') && document.querySelectorAll('.graph-nodes .gnode').length > 0", '%s on the diagram' % name)
    texts = await p.ev(TEXTS)
    for t in texts:
        t['model'] = name
    await p.ev("document.querySelector('.tab[data-tab=matrix]').click()")
    # Its tiles, or that there are none: one example has no compartments.
    await p.wait("document.querySelector('#panel-matrix').getClientRects().length && document.querySelector('#panel-matrix').textContent.trim()", '%s on the Matrix' % name)
    breaks = [[name] + b for b in await p.ev(BREAKS)]
    errors = await p.ev('window.__errors')
    p.check(not errors, '%s raised %r' % (name, errors))
    return texts, breaks


async def group(url, names):
    """Some of the examples, one after the other in a tab of their own."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws)
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}, session=False))['result']['sessionId']
        await p.cmd('Page.enable')
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS})
        await p.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False})
        got = [await example(p, name) for name in names]
        await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
        return p, [t for texts, _ in got for t in texts], [b for _, breaks in got for b in breaks]


async def run(url):
    # Four tabs side by side, each with its own share.
    parts = await asyncio.gather(*(group(url, EXAMPLES[i::4]) for i in range(4)))
    p = parts[0][0]
    for other, _, _ in parts[1:]:
        p.passed += other.passed
        p.failures += other.failures
    texts = [t for _, part, _ in parts for t in part]
    breaks = [b for _, _, part in parts for b in part]

    say = lambda rows: '; '.join('%s in %s: %r' % (t['block'], t['model'], t['text']) for t in rows[:6])
    p.check(len(EXAMPLES) >= 20 and len(texts) > 250, '%d examples and %d texts is not all of them' % (len(EXAMPLES), len(texts)))
    over = [t for t in texts if t['over'] > 0.5]
    p.check(not over, '%d texts cross their outline: %s' % (len(over), say(over)))
    mark = [t for t in texts if t['mark']]
    p.check(not mark, '%d texts are drawn on a corner’s mark: %s' % (len(mark), say(mark)))

    # The second lines: the ones over lists, the values, and the cut.
    subs = [t for t in texts if t['line'] == 'sub']
    lists = [t for t in subs if 'Radionu' in t['text'] or ' x Object' in t['text']]
    lost = [t for t in lists if not t['text'].endswith(')')]
    p.check(len(lists) > 30 and not lost, 'of %d lines over lists, %d lost their count: %s' % (len(lists), len(lost), say(lost)))
    values = {(t['model'], t['block']): t['text'] for t in subs if t['kind'] == 'parameter'}
    for key, want in ((('waste-packages', 'matrix_rate'), '1e-7 1/year'), (('waste-packages', 'canister_life'), '50000 year'),
                      (('lorenz', 'beta'), '2.66666666667')):
        p.check(values.get(key) == want, '%s in %s says %r, not %r' % (key[1], key[0], values.get(key), want))
    names = {t['text'] for t in texts if t['line'] == 'name'}
    for want in ('Well_concentration', 'Total_concentration', 'Mean_dose_after', 'Year_below_limit', 'Dose_a_century_ago', 't_first_failure'):
        p.check(want in names, '%s is not said whole: %s' % (want, sorted(n for n in names if n[:4] == want[:4])))

    # The two lines of one block, about its middle (a cylinder's is under its lid).
    pairs = {}
    for t in texts:
        pairs.setdefault((t['model'], t['block']), {})[t['line']] = t
    off = [(k, round((v['name']['y'] + v['sub']['y']) / 2 - v['sub']['height'] / 2, 1)) for k, v in pairs.items()
           if len(v) == 2 and abs((v['name']['y'] + v['sub']['y']) / 2 - v['sub']['height'] / 2) > 3]
    moved = {'Well_concentration', 'Total_concentration', 'Mean_dose_after', 'Year_below_limit', 'Dose_a_century_ago'}
    p.check(len(pairs) > 100 and {k[1] for k, _ in off} <= moved, 'not centred: %r' % [o for o in off if o[0][1] not in moved][:6])

    bad = [b for b in breaks if not (b[2] in '_.*/+-,^([' or b[3].isupper())]
    p.check(len(breaks) > 5 and not bad, 'of %d lines ended inside a name, %d end in a word: %r' % (len(breaks), len(bad), bad[:6]))
    return p


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    p = await run(version['webSocketDebuggerUrl'])
    print('%d/%d checks passed' % (p.passed, p.passed + len(p.failures)))
    for f in p.failures:
        print('  FAIL', f)
    sys.exit(1 if p.failures else 0)


asyncio.run(main())
