"""Kompartment: finding things -- a word in the Help, the section it names, the highest row of a table, one line of a
chart -- and a header that stays on one row.

Six parts, each with real presses and keys on the bundled landscape example, which has a description for the header
and four nuclides for the chart:
  - the header: from 1,100 px of window up, the model's name, its description and the controls are one row; the
    description is either there with room to be read or not there at all, never a few letters and an ellipsis; and
    the name is whole while the description shows (`.brand` in kompartment/css/app.css);
  - the Help's search (kompartment/src/ui/help.js, helpsearch.js): the document on show has one element a block, which
    is what a place is gone to by; a word typed is looked for in both documents and listed where the contents were,
    with a count that is the number listed; Enter goes to the first place, in view, its words marked; Shift+Enter to
    the one before; a place of the other document shows that document; a row of a table is gone to by words in
    quotes; a search with nothing found says so; Esc empties the box, takes the marks off and gives the contents back;
    `/` puts the keyboard in the box; and the (i) beside the box says the rules and reads on at a heading of the Guide;
  - the Help's links: a section named in the text, of either document, is gone to by a press and by Enter, its heading
    at the top with the keyboard on it; ← is back where the reader was, to the pixel, and → forward again, out of a
    search in one step; another width of the text, by its own control or by the window's edge, keeps the place that
    is being read, and so does another tab; with ⌘ held a link is the browser's; and the address of a section opens
    the tool there, on its own page and in the site's, or says that there is no such section;
  - the Help's contents where they have no column, on a phone and at Full: a button lays them over the text at the
    section being read, one is chosen or Escape puts them away; and the tab's own row keeps the box with its (i) and
    the widths with their name, in one row on a desk and two on a phone;
  - the Table (sortHead in kompartment/src/ui/app.js): in the peaks layout a press on the Peak heading puts the largest
    first, a second the smallest, a third the rows as picked; the heading pressed keeps the keyboard; the names go
    from A to Z; Copy takes the rows as they stand; As picked gives the order up; and a pivot's rows go by a column;
  - the Chart's legend (pickOutLines there, TimeChart.setEmphasis in kompartment/src/ui/chart.js): with the pointer
    over a name the other lines lose most of their ink on the canvas and that line none; the pointer gone, the canvas
    has the ink it had; a press holds the line with the pointer elsewhere and says so, a second lets go; and
    Enter on a name does as a press;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
BASE = 'http://127.0.0.1:%d' % HTTP
PAGE = BASE + '/kompartment/index.html?model=landscape.json&theme=light'

PRELUDE = """window.__errors = [];
addEventListener('error', (e) => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => window.__errors.push('rejected: ' + e.reason));"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
HELP = "document.querySelector('#panel-help')"
BOX = "document.querySelector('#panel-help .help-search')"
HITS = "[...document.querySelectorAll('#panel-help .help-hit')]"
# What is listed: the count line, each document's name and number, and how many places are drawn.
LISTED = """(() => { const h = document.querySelector('#panel-help');
  return { searching: h.classList.contains('is-searching'),
    count: h.querySelector('.help-results-count')?.textContent ?? '',
    docs: [...h.querySelectorAll('.help-results-doc')].map((d) => [d.firstChild.textContent, d.lastChild.textContent]),
    hits: h.querySelectorAll('.help-hit').length, here: [...h.querySelectorAll('.help-hit')].findIndex((b) => b.classList.contains('is-here')),
    none: h.querySelector('.help-results-none')?.textContent ?? '' }; })()"""
# The place gone to: what it is, the words marked in it, and whether it is inside the article's window.
FOUND = """(() => { const h = document.querySelector('#panel-help'); const at = h.querySelector('.help-doc .help-found');
  const body = h.querySelector('.help-doc').getBoundingClientRect();
  if (!at) return { doc: h.dataset.doc, tag: null, marks: [...h.querySelectorAll('.help-doc mark')].map((m) => m.textContent) };
  const b = at.getBoundingClientRect();
  return { doc: h.dataset.doc, tag: at.tagName, text: at.textContent.slice(0, 200),
    marks: [...at.querySelectorAll('mark.help-mark')].map((m) => m.textContent),
    all: h.querySelectorAll('.help-doc mark').length,
    seen: b.bottom > body.top + 2 && b.top < body.bottom - 2 }; })()"""
ROWS = "[...document.querySelectorAll('#table-body tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))"
HEADS = "[...document.querySelectorAll('#table-body th')].map((h) => [h.textContent, h.getAttribute('aria-sort')])"
LAYOUT = "document.querySelector('select[aria-label=\"How the table is laid out\"]')"
LEGEND = "[...document.querySelectorAll('#legend .legend-line')]"
# How much of each legend entry's colour is on the chart's canvases: the pixels within a little of it, each counted by
# how much of itself it is -- the canvas is clear where nothing is drawn, so a line drawn faint is its own colour, thin.
INK = """(() => { const want = [...document.querySelectorAll('#legend .legend-line .series-swatch')]
    .map((s) => getComputedStyle(s).getPropertyValue('--swatch').trim());
  const probe = document.createElement('canvas').getContext('2d');
  const rgb = want.map((c) => { probe.fillStyle = '#000'; probe.fillStyle = c; probe.clearRect(0, 0, 1, 1); probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); });
  const count = rgb.map(() => 0);
  for (const cv of document.querySelectorAll('#panel-chart .chart-stack canvas')) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      for (let k = 0; k < rgb.length; k++) {
        if (Math.abs(d[i] - rgb[k][0]) + Math.abs(d[i + 1] - rgb[k][1]) + Math.abs(d[i + 2] - rgb[k][2]) < 36) count[k] += d[i + 3] / 255;
      }
    }
  }
  return { colours: want, count: count.map(Math.round) }; })()"""


def as_it_was(now, rest):
    """Every line with the ink it had, within a fiftieth: a canvas read twice is not the same to the last bit."""
    return all(abs(n - r) <= 0.02 * r + 2 for n, r in zip(now['count'], rest['count']))


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.session = ws, 0, None
        self.passed, self.failures = 0, []

    async def cmd(self, method, params=None, session=True, limit=120):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session and self.session:
            msg['sessionId'] = self.session
        await self.ws.send(json.dumps(msg))
        end = time.time() + limit
        while True:
            try:
                reply = json.loads(await asyncio.wait_for(self.ws.recv(), timeout=max(0.1, end - time.time())))
            except asyncio.TimeoutError:
                raise AssertionError('no answer to %s (did the tab crash?)' % method)
            if reply.get('id') == mid:
                return reply

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, what, tries=300, pause=0.1):
        for _ in range(tries):
            try:
                if await self.ev(expression):
                    return
            except AssertionError:
                pass
            await asyncio.sleep(pause)
        raise AssertionError('waited in vain for ' + what)

    async def centre(self, expression):
        # A link set over two lines has its first one pressed: the middle of the two is beside both.
        xy = await self.ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({block: 'nearest', behavior: 'instant'});
          const b = [...e.getClientRects()].find((r) => r.width && r.height) ?? e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
        if not xy:
            raise AssertionError('nothing there: ' + expression)
        return xy

    async def move(self, x, y):
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'none', 'buttons': 0})
        await asyncio.sleep(0.25)

    async def over(self, expression):
        xy = await self.centre(expression)
        await self.move(xy[0], xy[1])

    async def click(self, expression):
        xy = await self.centre(expression)
        for kind, buttons in (('mouseMoved', 0), ('mousePressed', 1), ('mouseReleased', 0)):
            await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': xy[0], 'y': xy[1],
                           'button': 'left' if kind != 'mouseMoved' else 'none', 'buttons': buttons, 'clickCount': 1})
        await asyncio.sleep(0.2)

    async def key(self, key, code=None, vk=0, text=None, shift=False):
        base = {'key': key, 'code': code or key, 'windowsVirtualKeyCode': vk, 'modifiers': 8 if shift else 0}
        down = dict(base, type='keyDown')
        if text is not None:
            down['text'] = text
        await self.cmd('Input.dispatchKeyEvent', down)
        await self.cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'))
        await asyncio.sleep(0.25)

    async def enter(self, shift=False):
        await self.key('Enter', vk=13, text='\r', shift=shift)

    async def tab(self, name):
        await self.click("document.querySelector('.tab[data-tab=\"%s\"]')" % name)
        await asyncio.sleep(0.4)

    async def size(self, width, height=900):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})
        await asyncio.sleep(0.3)

    async def look_for(self, words):
        """Words typed into the Help's box, in place of what it held, and the list waited for."""
        await self.click(BOX)
        await self.ev("(() => { %s.select(); return true; })()" % BOX)
        await self.cmd('Input.insertText', {'text': words})
        await self.wait("%s.classList.contains('is-searching') && !!%s.querySelector('.help-results-count')" % (HELP, HELP), 'the places of ' + words)
        await asyncio.sleep(0.5)

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)

    async def open(self, url):
        await self.cmd('Page.navigate', {'url': url})
        await self.wait("document.readyState === 'complete' && !!document.querySelector('#run') && document.querySelector('#title')?.textContent.length > 0",
                        'the page')
        await asyncio.sleep(1.5)


async def header(p):
    await p.open(PAGE)
    measure = """(() => { const head = document.querySelector('#app > header').getBoundingClientRect();
      const brand = document.querySelector('.brand').getBoundingClientRect();
      const about = document.querySelector('.brand-about').getBoundingClientRect();
      const title = document.querySelector('#title'); const sub = document.querySelector('#subtitle');
      const tops = [...document.querySelectorAll('#app > header > *')].map((e) => e.getBoundingClientRect())
        .filter((b) => b.width > 0 && b.height > 0).map((b) => Math.round(b.top));
      return { height: Math.round(head.height), rows: new Set(tops.map((t) => Math.round(t / 12))).size,
        shown: about.top < brand.bottom - 2, width: Math.round(about.width), words: sub.textContent.length,
        whole: title.scrollWidth <= title.clientWidth + 1, name: title.textContent }; })()"""
    seen = {}
    for width in (1500, 1360, 1280, 1180, 1100):
        await p.size(width)
        m = await p.ev(measure)
        seen[width] = m
        p.check(m['words'] > 20 and m['name'], 'at %d the model has no description to show: %r' % (width, m))
        p.check(m['height'] < 62 and m['rows'] == 1, 'at %d the header is %d px high, in %d rows' % (width, m['height'], m['rows']))
        if m['shown']:
            p.check(m['width'] >= 70, 'at %d the description is a sliver of %d px' % (width, m['width']))
            p.check(m['whole'], 'at %d the name is cut while the description shows' % width)
    p.check(seen[1500]['shown'], 'at 1500 the description is not there: %r' % seen[1500])
    p.check(seen[1500]['width'] >= seen[1280]['width'] or not seen[1280]['shown'], 'the description grew as the window narrowed: %r' % seen)
    await p.size(1500)


async def help_search(p):
    await p.open(PAGE)
    await p.tab('help')
    await p.wait("%s.dataset.doc === 'guide' && %s.querySelectorAll('.help-doc > *').length > 500" % (HELP, HELP), 'the Guide')
    # One element a block: what a place is gone to by.
    counted = await p.ev("""(async () => { const md = await import('./src/ui/markdown.js'); const out = {};
      for (const [id, file] of [['guide', 'GUIDE.md'], ['internals', 'INTERNALS.md']]) {
        out[id] = md.parseMarkdown(await (await fetch(file)).text()).length; }
      return out; })()""")
    drawn = await p.ev("%s.querySelectorAll('.help-doc > *').length" % HELP)
    p.check(drawn == counted['guide'], 'the Guide is %d blocks and %d elements' % (counted['guide'], drawn))
    p.check(await p.ev("getComputedStyle(%s.querySelector('.help-toc')).display !== 'none' && getComputedStyle(%s.querySelector('.help-results')).display === 'none'"
                       % (HELP, HELP)), 'with nothing looked for, the contents are not on show')

    # A word, in both documents.
    await p.look_for('tornado')
    got = await p.ev(LISTED)
    numbers = [int(n.replace(',', '').replace('\u202f', '').replace('\u00a0', '')) for _, n in got['docs']]
    p.check([d for d, _ in got['docs']] == ['Guide', 'How it works'], 'the documents answering: %r' % got['docs'])
    p.check(got['count'].startswith('%d places' % sum(numbers)) and 'Enter' in got['count'], 'the count line: %r of %r' % (got['count'], numbers))
    p.check(got['hits'] == sum(min(n, 100) for n in numbers) and got['hits'] > 5, '%d places drawn of %r' % (got['hits'], numbers))
    p.check(await p.ev("getComputedStyle(%s.querySelector('.help-toc')).display === 'none' && getComputedStyle(%s.querySelector('.help-results')).display !== 'none'"
                       % (HELP, HELP)), 'the places are not where the contents were')
    first = await p.ev("(() => { const b = %s[0]; return [b.classList.contains('is-heading'), b.querySelector('mark')?.textContent ?? '']; })()" % HITS)
    p.check(first[0] and first[1].lower() == 'tornado', 'the first place is no section named after the word: %r' % first)
    p.check(await p.ev("%s.every((b) => [...b.querySelectorAll('mark')].some((m) => m.textContent.toLowerCase() === 'tornado'))" % HITS),
            'a place listed does not show the word')

    # Enter: the first place, in view, its word marked.
    await p.enter()
    await p.wait("!!%s.querySelector('.help-doc .help-found')" % HELP, 'the first place')
    at = await p.ev(FOUND)
    p.check((await p.ev(LISTED))['here'] == 0, 'Enter did not go to the first place')
    p.check(at['doc'] == 'guide' and at['seen'] and at['marks'] and all(m.lower() == 'tornado' for m in at['marks']) and at['all'] == len(at['marks']),
            'the first place: %r' % at)
    p.check(await p.ev("document.activeElement === %s" % BOX), 'going to a place took the keyboard from the box')
    await p.enter()
    second = await p.ev(FOUND)
    p.check((await p.ev(LISTED))['here'] == 1 and second['seen'] and second['marks'] and second['all'] == len(second['marks']),
            'the second place: %r' % second)
    await p.enter(shift=True)
    back = await p.ev(FOUND)
    p.check((await p.ev(LISTED))['here'] == 0 and back['text'] == at['text'], 'Shift+Enter did not go back to the first place')

    # A place of the other document shows that document, at the place.
    n_guide = min(numbers[0], 100)
    await p.click("%s[%d]" % (HITS, n_guide))
    await p.wait("%s.dataset.doc === 'internals' && !!%s.querySelector('.help-doc .help-found')" % (HELP, HELP), 'the other document')
    other = await p.ev(FOUND)
    p.check(other['doc'] == 'internals' and other['seen'] and other['marks'] and all(m.lower() == 'tornado' for m in other['marks']),
            'a place of How it works: %r' % other)
    p.check(await p.ev("%s.querySelectorAll('.help-doc > *').length" % HELP) == counted['internals'],
            'How it works is %d blocks and another number of elements' % counted['internals'])
    p.check((await p.ev(LISTED))['hits'] == got['hits'], 'the list was lost with the document')
    p.check(await p.ev("%s.querySelector('.help-picker .is-on')?.dataset.doc" % HELP) == 'internals', 'the picker does not say which document is on show')

    # Words in quotes, found in a row of a table, in the Guide again.
    await p.look_for('"over time" "a row per output time"')
    quoted = await p.ev(LISTED)
    p.check(quoted['hits'] >= 1, 'words in quotes are not found: %r' % quoted)
    await p.enter()
    await p.wait("!!%s.querySelector('.help-doc .help-found')" % HELP, 'the place of the words in quotes')
    q = await p.ev(FOUND)
    said = ' '.join(m.lower() for m in q['marks'])
    p.check(q['seen'] and 'over time' in said and 'a row per output time' in said, 'the words in quotes are not marked as they stand: %r' % q)
    await p.look_for('pivot integral')
    rows = await p.ev("%s.filter((b) => !b.classList.contains('is-heading')).map((b) => b.querySelector('.help-hit-where')?.textContent ?? '')" % HITS)
    p.check(len(rows) >= 1 and all(' › ' in r for r in rows), 'a place does not say where it is: %r' % rows)

    # Nothing found is said, with why.
    await p.look_for('zzqqxx nothinglikeit')
    none = await p.ev(LISTED)
    p.check(none['hits'] == 0 and none['count'] == 'Nothing in the Help has that.' and 'Every word' in none['none'], 'nothing found: %r' % none)
    p.check((await p.ev(FOUND))['marks'] == [], 'the marks of the last search are still in the text')

    # Esc: the box empty, the marks off, the contents back, the text whole.
    await p.look_for('tornado')
    await p.enter()
    await p.wait("!!%s.querySelector('.help-doc .help-found')" % HELP, 'a place')
    await p.key('Escape', vk=27)
    await asyncio.sleep(0.4)
    after = await p.ev(LISTED)
    p.check(await p.ev("%s.value" % BOX) == '' and not after['searching'] and after['hits'] == 0, 'Esc did not empty the box: %r' % after)
    p.check(await p.ev("%s.querySelectorAll('.help-doc mark, .help-doc .help-found').length" % HELP) == 0, 'Esc left marks in the text')
    p.check(await p.ev("getComputedStyle(%s.querySelector('.help-toc')).display !== 'none'" % HELP), 'Esc did not give the contents back')
    doc = await p.ev("%s.dataset.doc" % HELP)
    p.check(await p.ev("%s.querySelectorAll('.help-doc > *').length" % HELP) == counted[doc], 'marking and unmarking changed the document’s elements')
    p.check(await p.ev("(() => { let n = 0; const w = document.createTreeWalker(%s.querySelector('.help-doc'), NodeFilter.SHOW_TEXT); "
                       "for (let a = w.nextNode(); a; a = w.nextNode()) if (a.nextSibling?.nodeType === 3) n++; return n; })()" % HELP) == 0,
            'a text was left in pieces where a word had been marked')

    # `/` from anywhere on the tab, and not from a box being typed in.
    await p.ev("document.activeElement?.blur(); true")
    await p.key('/', code='Slash', vk=191, text='/')
    p.check(await p.ev("document.activeElement === %s && %s.value === ''" % (BOX, BOX)), '/ did not put the keyboard in the box, or was typed into it')
    await p.key('/', code='Slash', vk=191, text='/')
    p.check(await p.ev("%s.value" % BOX) == '/', 'a / typed in the box is not typed')
    await p.key('Escape', vk=27)

    # The (i) beside the box, and where it reads on.
    await p.click("%s.querySelector('.help-head .info-btn')" % HELP)
    await p.wait("!!document.querySelector('#info-panel .info-panel-title')", 'the information panel')
    title = await p.ev("document.querySelector('#info-panel .info-panel-title').textContent")
    p.check(title == 'Finding your way in the Help', 'the (i) opens %r' % title)
    p.check(await p.ev("%s.title" % BOX) == '', 'the box has a tooltip as well')
    await p.click("document.querySelector('#info-panel .info-panel-more')")
    await asyncio.sleep(0.8)
    landed = await p.ev("""(() => { const h = document.querySelector('#panel-help'); const at = h.querySelector('.help-doc #reading-it-in-the-help-tab');
      if (!at) return null; const b = at.getBoundingClientRect(); const body = h.querySelector('.help-doc').getBoundingClientRect();
      return [h.dataset.doc, b.top >= body.top - 4 && b.top < body.bottom]; })()""")
    p.check(landed == ['guide', True], 'the (i) reads on at %r' % landed)


async def help_links(p):
    at_top = """(() => { const h = document.querySelector('#panel-help'); const body = h.querySelector('.help-doc'); const top = body.getBoundingClientRect().top;
      const b = [...body.children].find((n) => n.getBoundingClientRect().bottom > top + 1);
      return { doc: h.dataset.doc, text: b.textContent.slice(0, 60), by: Math.round(b.getBoundingClientRect().top - top), high: b.getBoundingClientRect().height,
        keys: document.activeElement === b, back: !h.querySelector('.help-steps button').disabled, ahead: !h.querySelector('.help-steps button + button').disabled }; })()"""
    link = "[...document.querySelectorAll('#panel-help .help-doc a')].find((a) => a.textContent === %r && a.closest(%r))"
    contents = "[...document.querySelectorAll('#panel-help .help-toc a')].find((a) => a.textContent === %r)"
    step = "document.querySelectorAll('#panel-help .help-steps button')[%d]"

    async def there(text, what, doc='guide', by=8):
        await p.wait("(() => { const a = %s; return a.doc === %s && a.text.startsWith(%s) && Math.abs(a.by) <= %d; })()"
                     % (at_top, json.dumps(doc), json.dumps(text), by), what)
        return await p.ev(at_top)

    def same(a, b):
        # A block that is part of the way out of view has the same share of it out, however high it is.
        share = lambda s: s['by'] / s['high'] if s['by'] < 0 else 0
        return a['doc'] == b['doc'] and a['text'] == b['text'] and abs(share(a) - share(b)) * a['high'] <= 2 and (b['by'] < 0 or abs(a['by'] - b['by']) <= 2)

    async def press(what):
        await p.ev("(() => { const n = %s; n.scrollIntoView({ block: 'center' }); return true; })()" % what)
        was = await p.ev(at_top)
        await p.click(what)
        return was

    await p.open(PAGE)
    await p.tab('help')
    await p.wait("document.querySelectorAll('#panel-help .help-toc a').length > 100", 'the contents')
    now = await p.ev(at_top)
    p.check(not now['back'] and not now['ahead'], 'an arrow is offered before anything has been left: %r' % now)
    # The contents, then a name in the text; the heading has the keyboard, and its place the top.
    await press(contents % 'The keys')
    now = await there('The keys', 'the section chosen in the contents')
    p.check(now['keys'] and now['back'] and not now['ahead'], 'after the contents: %r' % now)
    left = await press(link % ('the command box', 'table'))
    now = await there('The command box', 'the section named in the text')
    p.check(now['keys'] and now['back'], 'after a link: %r' % now)
    # Back to the pixel, forward, and back again with the text at another width.
    await p.click(step % 0)
    now = await there(left['text'], 'back where the link was', by=2000)
    p.check(abs(now['by'] - left['by']) <= 2 and now['ahead'], 'back at %r, and was at %r' % (now, left))
    # By key, as a press gives a button the keyboard in some browsers only.
    await p.ev('(%s).focus()' % (step % 1))
    await p.enter()
    now = await there('The command box', 'forward again')
    p.check(not now['ahead'] and await p.ev("document.activeElement === %s" % (step % 0)), 'at the end of the way the other arrow has not the keyboard')
    await p.click("[...document.querySelectorAll('#panel-help .help-widths button')].find((b) => b.textContent === 'Wide')")
    await p.click(step % 0)
    now = await there(left['text'], 'back at another width', by=2000)
    p.check(same(now, left), 'at another width back at %r, and was at %r' % (now, left))
    # By key, and what is pressed with a key held is the browser's.
    a = link % ('the command box', 'table')
    await p.ev("(() => { window.__left = null; addEventListener('click', (ev) => { if (ev.metaKey) { window.__left = !ev.defaultPrevented; ev.preventDefault(); } }); "
               "%s.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true })); return true; })()" % a)
    p.check(await p.ev('window.__left') is True, 'a link pressed with ⌘ is not left to the browser')
    p.check((await p.ev(at_top))['text'] == left['text'], 'a link pressed with ⌘ is followed here as well')
    await p.ev("%s.focus()" % a)
    await p.enter()
    await there('The command box', 'a link followed by Enter')
    # The other document, a name in italics in it, and the way back to the first.
    left = await press(link % ('INTERNALS.md', 'p'))
    await p.wait("document.querySelector('#panel-help').dataset.doc === 'internals' && document.querySelectorAll('#panel-help .help-toc a').length > 100", 'the other document')
    await press(link % ('The start window', 'em'))
    now = await there('The start window', 'the section named in italics', doc='internals')
    p.check(now['keys'], 'after a name in italics: %r' % now)
    await p.click(step % 0)
    await p.wait("(%s).text !== 'The start window'" % at_top, 'back in How it works')
    await p.click(step % 0)
    now = await there(left['text'], 'back in the Guide', by=2000)
    p.check(abs(now['by'] - left['by']) <= 2, 'back in the Guide at %r, and was at %r' % (now, left))
    # Three places of a search are one step.
    await p.look_for('tornado')
    for k in range(3):
        await p.enter()
        await p.wait('(%s).here === %d' % (LISTED, k), 'place %d of the search' % (k + 1))
    await p.click(step % 0)
    now = await there(left['text'], 'out of the search', by=2000)
    p.check(abs(now['by'] - left['by']) <= 2, 'out of the search at %r, and was at %r' % (now, left))

    # Another width is the same place: by the Width control, by the window's edge, there and back, and from another tab.
    # In the midst of a paragraph, which is more lines or fewer then.
    await p.ev("(() => { const body = document.querySelector('#panel-help .help-doc'), all = [...body.children]; "
               "const b = all.find((n, k) => k > all.length / 2 && n.tagName === 'P' && n.offsetHeight > 150); "
               "body.scrollTop += b.getBoundingClientRect().top - body.getBoundingClientRect().top + 0.6 * b.offsetHeight; return true; })()")
    await asyncio.sleep(0.3)
    left = await p.ev(at_top)

    async def still(what):
        # The page is told of another width a moment after it.
        for _ in range(50):
            now = await p.ev(at_top)
            if same(now, left):
                break
            await asyncio.sleep(0.1)
        p.check(same(now, left), '%s: at %r, and was at %r' % (what, now, left))

    for width in ('Full', 'Narrow', 'Normal'):
        await p.click("[...document.querySelectorAll('#panel-help .help-widths button')].find((b) => b.textContent === '%s')" % width)
        await asyncio.sleep(0.3)
        await still('at the width %s' % width)
    for wide in (1100, 860, 700, 1360):
        await p.size(wide)
    await still('after the window was made narrow and wide again')
    # As an edge that is drawn along does it, a little at a time: nothing adds up.
    along = list(range(640, 440, -1))
    along += along[::-1]
    for k in range(0, len(along), 50):       # (all of it at once is longer than an answer is waited for, on a busy computer)
        await p.ev("""(async () => { const body = document.querySelector('#panel-help .help-doc');
          for (const w of %s) { body.style.maxWidth = w + 'px'; await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); }); }
          return true; })()""" % along[k:k + 50])
    await p.ev("document.querySelector('#panel-help .help-doc').style.maxWidth = ''; true")
    await still('after an edge was drawn in and out')
    # A fraction of a pixel is other lines too: the width of 78 characters is one.
    for wide in ('639px', '639.4px', ''):
        await p.ev("document.querySelector('#panel-help .help-doc').style.maxWidth = '%s'; true" % wide)
        await still('at %s' % (wide or 'its own width again'))
    await p.tab('build')
    await p.tab('help')
    await still('back from another tab')
    await p.tab('build')
    await p.size(900)
    await p.tab('help')
    await still('back from another tab, in a narrower window')
    await p.size(1360)
    await still('and in the wider one again')

    # The address of a section, on the tool's own page and in the site's.
    await p.open(BASE + '/kompartment/index.html?tab=help#the-keys')
    await there('The keys', 'the section in the address')
    await p.open(BASE + '/kompartment/index.html?tab=help&doc=internals#finding-a-word-in-the-help')
    await there('Finding a word in the Help', 'the section of How it works in the address', doc='internals')
    await p.open(BASE + '/kompartment/index.html?tab=help#no-such-section')
    await p.wait("/no section with the name/.test(document.querySelector('#flash').textContent)", 'that there is no such section')
    await p.cmd('Page.navigate', {'url': BASE + '/kompartment.html?tab=help#the-keys'})
    await p.wait("(() => { const d = document.querySelector('#komp-frame')?.contentDocument; const h = d?.querySelector('#panel-help .help-doc #the-keys'); if (!h) return false; "
                 "const by = h.getBoundingClientRect().top - h.parentElement.getBoundingClientRect().top; return d.querySelector('#panel-help').dataset.doc === 'guide' && by >= 0 && by <= 8; })()",
                 'the section in the address of the site’s page')


async def help_contents(p):
    button = "document.querySelector('#panel-help .help-list')"
    state = """(() => { const h = document.querySelector('#panel-help'); const shown = (s) => { const n = h.querySelector(s); return !!n && n.offsetParent !== null; };
      const mid = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; };
      const parts = [...h.querySelector('.help-head').children].filter((n) => n.offsetParent !== null);
      const rows = []; for (const y of parts.map(mid).sort((a, b) => a - b)) if (!rows.length || y - rows.at(-1) > 12) rows.push(y);
      const toc = h.querySelector('.help-toc'), body = h.querySelector('.help-doc'), on = document.activeElement;
      const t = toc.getBoundingClientRect(), b = body.getBoundingClientRect();
      return { button: shown('.help-list'), contents: shown('.help-toc'), text: shown('.help-doc'), rows: rows.length, over: shown('.help-toc') && t.right > b.left + 20,
        seen: shown('.help-toc') && toc.contains(document.elementFromPoint(t.left + t.width / 2, t.top + 40)), says: h.querySelector('.help-list').getAttribute('aria-expanded'),
        at: toc.contains(on) ? on.textContent : on === h.querySelector('.help-list') ? 'the button' : on.tagName + ' ' + on.textContent.slice(0, 40),
        with_i: Math.abs(mid(h.querySelector('.help-search')) - mid(h.querySelector('.help-head .info-btn'))) < 3, measure: shown('.help-measure'), wide: h.scrollWidth <= h.clientWidth }; })()"""

    async def becomes(want, what):
        await p.wait('(() => { const s = %s, w = %s; return Object.keys(w).every((k) => s[k] === w[k]); })()' % (state, json.dumps(want)), what)

    for width in (360, 390):
        await p.size(width, 780)
        await p.open(BASE + '/kompartment/index.html?tab=help#the-keys')
        await becomes({'button': True, 'contents': False, 'at': 'H2 The keys'}, 'the Help on a phone')
        now = await p.ev(state)
        p.check(now['rows'] == 2 and now['with_i'] and not now['measure'] and now['wide'], 'the top of the Help at %d pixels: %r' % (width, now))
    await p.click(button)
    await becomes({'contents': True, 'seen': True, 'says': 'true', 'at': 'The keys'}, 'the contents over the text, at the section being read')
    await p.key('Escape', vk=27)
    await becomes({'contents': False, 'says': 'false', 'at': 'the button'}, 'the contents away by Escape')
    await p.click(button)
    await p.click("[...document.querySelectorAll('#panel-help .help-toc a')].find((a) => a.textContent === 'Notices')")
    await becomes({'contents': False, 'says': 'false', 'at': 'H3 Notices'}, 'the section chosen, and the contents away')
    await p.click("document.querySelector('#panel-help .help-steps button')")
    await p.wait("(() => { const h = document.querySelector('#the-keys'), by = h.getBoundingClientRect().top - h.parentElement.getBoundingClientRect().top; return by >= 0 && by <= 8; })()", 'back where the contents were opened')
    # Back with the contents open is to the text as well.
    await p.click(button)
    await becomes({'contents': True}, 'the contents again')
    await p.click("document.querySelector('#panel-help .help-steps button + button')")
    await becomes({'contents': False, 'says': 'false'}, 'the contents away by an arrow')
    await p.click(button)
    await p.look_for('tornado')
    await becomes({'button': False, 'contents': False}, 'neither the contents nor their button beside the places of a search')
    await p.key('Escape', vk=27)
    await becomes({'button': True, 'contents': False}, 'the button back without a search')

    # At a desk they have a column, and the row of the tab is one, for either document; at Full the button is there.
    await p.size(1280)
    await p.open(BASE + '/kompartment/index.html?tab=help')
    await becomes({'button': False, 'contents': True, 'over': False}, 'the contents in their column')
    for doc in ('guide', 'internals'):
        await p.click("document.querySelector('#panel-help .help-picker [data-doc=%s]')" % doc)
        await p.wait("document.querySelector('#panel-help').dataset.doc === '%s'" % doc, 'the other document')
        now = await p.ev(state)
        p.check(now['rows'] == 1 and now['with_i'] and now['measure'], 'the top of the Help at 1280 pixels, %s: %r' % (doc, now))
    width = "[...document.querySelectorAll('#panel-help .help-widths button')].find((b) => b.textContent === '%s')"
    await p.click(width % 'Full')
    await becomes({'button': True, 'contents': False}, 'no contents at Full')
    await p.click(button)
    await becomes({'contents': True, 'seen': True, 'over': True, 'text': True}, 'the contents over the text at Full')
    await p.click("document.querySelector('#panel-help .help-doc')")
    await becomes({'contents': False}, 'the contents away by a press on the text')
    await p.click(button)
    await p.ev("(() => { [...document.querySelectorAll('#panel-help .help-toc a')].at(-1).focus(); return true; })()")
    await p.key('Tab', vk=9)
    now = await p.ev(state)
    # At its first link, or at the text itself where the browser stops at what scrolls.
    p.check(not now['contents'] and now['at'].split(' ')[0] in ('A', 'ARTICLE'), 'after a Tab out of the contents over the text: %r' % now)
    await p.click(button)
    await p.click(width % 'Normal')
    await becomes({'button': False, 'contents': True, 'over': False}, 'the column back')
    await p.click(width % 'Full')
    await becomes({'button': True, 'contents': False}, 'at Full again the contents are not left open')
    await p.click(width % 'Normal')


async def table_order(p):
    await p.open(PAGE)
    await p.click("document.querySelector('#run')")
    await p.wait(IDLE + " && /step/.test(document.querySelector('#status')?.textContent || '')", 'the run')
    await p.tab('table')
    await p.ev("(() => { const s = %s; s.value = 'peaks'; s.dispatchEvent(new Event('change')); return true; })()" % LAYOUT)
    await p.wait("document.querySelectorAll('#table-body .th-sort').length >= 5", 'the peaks')
    picked = await p.ev(ROWS)
    heads = await p.ev(HEADS)
    col = next(k for k, h in enumerate(heads) if h[0].startswith('Peak'))
    p.check(len(picked) >= 4 and all(h[1] == 'none' for h in heads), 'the peaks as picked: %r' % heads)
    p.check(await p.ev("[...document.querySelectorAll('#table-body .th-sort')].every((b) => !b.title)"), 'a heading has a tooltip')
    num = lambda rows: [float(r[col]) for r in rows]

    await p.click("document.querySelectorAll('#table-body .th-sort')[%d]" % col)
    down = await p.ev(ROWS)
    p.check(num(down) == sorted(num(picked), reverse=True) and num(down) != num(picked), 'the largest first: %r' % num(down))
    p.check(sorted(map(tuple, down)) == sorted(map(tuple, picked)), 'a row was changed by being moved')
    p.check((await p.ev(HEADS))[col][1] == 'descending', 'the heading does not say which way')
    note = await p.ev("document.querySelector('.table-sorted')?.textContent ?? ''")
    p.check('largest first' in note and heads[col][0] in note and 'turns them round' in note, 'the line under the table: %r' % note)
    p.check(await p.ev("document.activeElement === document.querySelectorAll('#table-body .th-sort')[%d]" % col), 'the heading pressed lost the keyboard')

    # The same heading again, by the keyboard: the other way, then as picked.
    await p.enter()
    up = await p.ev(ROWS)
    p.check(num(up) == sorted(num(picked)) and (await p.ev(HEADS))[col][1] == 'ascending', 'the smallest first: %r' % num(up))
    note = await p.ev("document.querySelector('.table-sorted')?.textContent ?? ''")
    p.check('smallest first' in note and 'gives them back as picked' in note, 'the line under the table, turned round: %r' % note)
    await p.enter()
    p.check(await p.ev(ROWS) == picked and (await p.ev(HEADS))[col][1] == 'none', 'a third press does not give the rows back as picked')
    p.check(await p.ev("!document.querySelector('.table-sorted')"), 'as picked, the line under the table still says an order')

    # Names from A to Z, and what Copy takes.
    await p.click("document.querySelectorAll('#table-body .th-sort')[0]")
    az = await p.ev(ROWS)
    names = [r[0] for r in az]
    p.check(names == sorted(names, key=str.lower) and names != [r[0] for r in picked], 'names from A to Z: %r' % names)
    await p.ev("window.__copied = null; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; true")
    await p.click("[...document.querySelectorAll('#table-settings button')].find((b) => b.textContent.trim() === 'Copy')")
    await p.wait("window.__copied !== null", 'the copy')
    copied = [line.split('\t')[0] for line in (await p.ev('window.__copied')).split('\n')[1:] if line]
    p.check(copied == [n.replace(' still rising', '') for n in names], 'Copy took the rows in another order: %r' % copied)
    await p.click("document.querySelector('.table-sorted button')")
    p.check(await p.ev(ROWS) == picked and all(h[1] == 'none' for h in await p.ev(HEADS)), 'As picked did not give the order up')

    # A pivot's rows by a column of numbers.
    await p.ev("(() => { const s = %s; s.value = 'pivot'; s.dispatchEvent(new Event('change')); return true; })()" % LAYOUT)
    await p.wait("document.querySelectorAll('#table-body .th-sort').length >= 2", 'the pivot')
    before = await p.ev(ROWS)
    await p.click("document.querySelectorAll('#table-body .th-sort')[1]")
    after = await p.ev(ROWS)
    cells = [float(r[1]) for r in after if r[1] not in ('', '—', '-')]
    p.check(len(before) >= 2 and cells == sorted(cells, reverse=True) and sorted(map(tuple, after)) == sorted(map(tuple, before)),
            'a pivot’s rows by a column: %r' % after)
    p.check((await p.ev(HEADS))[1][1] == 'descending', 'the pivot’s heading does not say which way')


async def legend(p):
    await p.open(PAGE)
    await p.click("document.querySelector('#run')")
    await p.wait(IDLE + " && /step/.test(document.querySelector('#status')?.textContent || '')", 'the run')
    await p.tab('chart')
    await p.wait("%s.length >= 3" % LEGEND, 'the legend')
    await p.move(700, 110)
    await asyncio.sleep(0.4)
    # Chrome draws a canvas by other means once its pixels have been read a few times, and the two means do not smooth
    # an edge alike: read a few times and drawn again before anything is compared, so that every reading is of one kind.
    for _ in range(4):
        await p.ev(INK)
    await p.over("%s[0]" % LEGEND)
    await p.move(700, 110)
    await asyncio.sleep(0.4)
    said = await p.ev("%s.map((b) => [b.textContent, b.getAttribute('aria-pressed'), b.title])" % LEGEND)
    p.check(all(s[1] == 'false' and not s[2] for s in said), 'the entries at rest: %r' % said)
    rest = await p.ev(INK)
    # Two entries with colours of their own, neither the total's ink, which the axes are in too.
    names = [s[0] for s in said]
    own = [k for k, c in enumerate(rest['colours']) if rest['colours'].count(c) == 1 and names[k] != 'Total' and rest['count'][k] > 150]
    p.check(len(own) >= 2, 'no two lines with colours of their own to tell apart: %r' % rest)
    a, b = own[0], own[1]

    # The pointer over a name: that line keeps its ink, the other loses most of it.
    await p.over("%s[%d]" % (LEGEND, a))
    over = await p.ev(INK)
    p.check(over['count'][a] >= 0.8 * rest['count'][a], '%s lost its ink when picked out: %d of %d' % (names[a], over['count'][a], rest['count'][a]))
    p.check(over['count'][b] <= 0.3 * rest['count'][b], '%s kept its ink beside the line picked out: %d of %d' % (names[b], over['count'][b], rest['count'][b]))
    await p.over("%s[%d]" % (LEGEND, b))
    other = await p.ev(INK)
    p.check(other['count'][b] >= 0.8 * rest['count'][b] and other['count'][a] <= 0.3 * rest['count'][a],
            'the pointer over another name: %r against %r' % (other['count'], rest['count']))
    # Gone, the chart is as it was.
    await p.move(700, 110)
    gone = await p.ev(INK)
    p.check(as_it_was(gone, rest), 'the pointer gone, the chart is not as it was: %r against %r' % (gone['count'], rest['count']))

    # A press holds it, with the pointer elsewhere, and says so; another name
    # under the pointer goes before it; a second press lets go.
    await p.click("%s[%d]" % (LEGEND, a))
    await p.move(700, 110)
    held = await p.ev(INK)
    pressed = await p.ev("%s.map((b) => b.getAttribute('aria-pressed'))" % LEGEND)
    p.check(held['count'][b] <= 0.3 * rest['count'][b] and held['count'][a] >= 0.8 * rest['count'][a], 'a press does not hold the line: %r' % held['count'])
    p.check(pressed.count('true') == 1 and pressed[a] == 'true', 'the entry held does not say so: %r' % pressed)
    await p.over("%s[%d]" % (LEGEND, b))
    passing = await p.ev(INK)
    p.check(passing['count'][b] >= 0.8 * rest['count'][b] and passing['count'][a] <= 0.3 * rest['count'][a], 'the name under the pointer does not go before the one held')
    await p.move(700, 110)
    p.check(as_it_was(await p.ev(INK), held), 'the pointer gone, the line held is not picked out again')
    await p.click("%s[%d]" % (LEGEND, a))
    await p.move(700, 110)
    p.check(as_it_was(await p.ev(INK), rest) and 'true' not in await p.ev("%s.map((b) => b.getAttribute('aria-pressed'))" % LEGEND),
            'a second press does not let go')

    # By the keyboard.
    await p.ev("(() => { %s[%d].focus(); return true; })()" % (LEGEND, b))
    await p.enter()
    keyed = await p.ev(INK)
    p.check(keyed['count'][a] <= 0.3 * rest['count'][a] and (await p.ev("%s[%d].getAttribute('aria-pressed')" % (LEGEND, b))) == 'true',
            'Enter on a name does not hold its line')
    await p.enter()
    p.check(as_it_was(await p.ev(INK), rest), 'Enter again does not let go')


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as ws:
        p = Page(ws)
        only = sys.argv[1:]
        try:
            for step in (header, help_search, help_links, help_contents, table_order, legend):
                if only and step.__name__ not in only:
                    continue
                # A tab of its own for each part: nothing of the one before in it.
                # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
                own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
                target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False))['result']['targetId']
                p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True},
                                         session=False))['result']['sessionId']
                try:
                    await p.cmd('Page.enable')
                    await p.cmd('Network.enable')
                    await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
                    await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE})
                    await p.size(1500)
                    try:
                        await step(p)
                    except AssertionError as e:
                        p.failures.append('%s: %s' % (step.__name__, e))
                    errors = await p.ev('window.__errors')
                    p.check(not errors, '%s: the page raised %r' % (step.__name__, errors))
                finally:
                    await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
                    p.session = None
        finally:
            p.session = None
    total = p.passed + len(p.failures)
    for f in p.failures:
        print('FAIL', f)
    print('%d/%d checks passed' % (p.passed, total))
    return 0 if not p.failures else 1


sys.exit(asyncio.run(main()))
