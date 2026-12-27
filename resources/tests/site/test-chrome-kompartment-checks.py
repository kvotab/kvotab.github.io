"""Kompartment's checks on a model and its run, in the page.

Eight things a reader does to check a model or read its run, each with the
mouse or the keyboard where a reader would use them:

  - a model edited and then replaced -- an example picked from the list at the
    top, New, a file -- is put aside first: a line above the tabs names it and
    brings it back, as it was, and the list at the top keeps it, under Put
    aside, after a reload; an example as it comes is not put aside, and an edit
    of the new model puts the line away (see kompartment/src/ui/aside.js);
  - a name an equation writes that no block has comes with the names it was
    probably meant to be, as buttons in the problem strip; one writes the name
    in, the problem goes, and one undo takes it back (src/domain/suggest.js);
  - the Jacobian check differences an entry that disagrees again at smaller
    steps before reporting it, and says how many met the generated value then
    (src/sim/jaccheck.js);
  - the Table's peaks mark a curve still rising when the run ends, and say so
    under the table (src/ui/tableviews.js);
  - the optimisation window shows how well the values found are known -- their
    ranges and correlations, a correlation an engine's JSON sent as null as a
    dash -- offers nothing for an answer whose precision is null, and offers to
    work them out for an answer that came without them (src/ui/optdialog.js);
  - Check the run solves the run on show again a hundred times more carefully
    and says whether it holds, names what moved most, can be stopped without
    touching the run on show, and writes the careful setting into the model as
    one edit (src/sim/checkrun.js, src/ui/checkdialog.js);
  - Where it goes draws one nuclide's account over the run -- a flow diagram, a
    stacked chart and a row per route -- answers another nuclide and the
    slider, and reads a model in sub-systems a level up (src/sim/flows.js,
    src/ui/flowsdialog.js);
  - the JSON tab shows a model pasted on one line, a megabyte long, as it is,
    uncoloured, and a line too long to colour keeps the colouring off only
    while it is in view (src/ui/jsoneditor.js);
  - and that the page raised nothing.

Nothing here is given a length of time to happen in. Whatever a step goes on
from -- the model the address names, a tab in front, a button that is only
there once the page's worker has answered, the line of a run that has finished
-- is asked of the page until it is so, which is at once where it is so, and
for LIMIT seconds at the most; what a step cannot go on without stops the step
there, saying what never came and what the page showed. A press of the mouse
is made where the thing is once it has stopped moving, and made again if the
page moved it from under the press: the strip of problems and the lines of a
model put aside and of a draft are all above the tabs. So how busy the machine
is changes how long the test takes and not what it finds.

A file the server never sent is another matter, and no wait brings it: the
page is some 240 files, and one of them missing leaves a page that never
starts. The browser says which requests were not answered; a page that came up
without one is loaded again, twice at the most, with a line at the end saying
how often, and a step that fails later says which were lost since its page
was opened. What a worker of the page asks for is not seen here, so a worker
left without a file shows as the thing it never did.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html' % HTTP

# The longest anything is waited for, in seconds. No wait takes it unless what it waits for never comes.
LIMIT = 60

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'output_points': 11, 'spacing': 'linear',
       'solver': 'ndf', 'rtol': 1e-8, 'abstol': 1e-12, 'time_unit': 'year'}

RAN = "document.querySelector('#run').disabled === false && /step/.test(document.querySelector('#status')?.textContent || '')"

# What the page shows, for the message of a wait that ran out.
WHERE = """(() => { const words = e => (e?.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 90);
  const line = id => { const b = document.querySelector(id); return b && !b.hidden ? words(b) : null; };
  return { page: location.pathname.split('/').pop() + location.search, title: document.title,
           tab: document.querySelector('.tab[aria-selected="true"]')?.dataset.tab ?? null,
           window: document.querySelector('dialog[open]') ? words(document.querySelector('dialog[open]')) : null,
           problems: [...document.querySelectorAll('#error .problem')].map(words),
           aside: line('#aside-offer'), draft: line('#draft-offer') }; })()"""

# Where to press what the expression names. Its place is read until two frames agree, since a line that
# comes or goes above it moves it; it has to be what a press there reaches, and not under a window or a
# line over it; and the page notes whether the press went down on it, asking again what the expression
# names then, a window that draws itself again while it works having made its buttons anew.
PLACE = """(async () => { const find = () => %s;
  let e = find();
  if (!e) return { why: 'it is not there' };
  e.scrollIntoView({block: 'nearest', behavior: 'instant'});
  let b = e.getBoundingClientRect();
  for (let k = 0; k < 40; k++) {
    await new Promise(r => { requestAnimationFrame(r); setTimeout(r, 100); });
    e = find();
    if (!e) return { why: 'it is not there' };
    const n = e.getBoundingClientRect();
    const still = n.x === b.x && n.y === b.y && n.width === b.width && n.height === b.height;
    b = n;
    if (still) break;
  }
  const x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);
  if (!top || !e.contains(top)) {
    return { why: !b.width || !b.height ? 'it is not shown'
      : 'it is under ' + (top ? top.tagName.toLowerCase() + (top.id ? '#' + top.id : '') + (top.classList.length ? '.' + [...top.classList].join('.') : '') : 'nothing') };
  }
  window.__pressed = null;
  addEventListener('mousedown', ev => { const now = find(); window.__pressed = !!now && now.contains(ev.target); },
                   { capture: true, once: true });
  return { x, y }; })()"""


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.session = ws, 0, None
        self.passed, self.failures = 0, []
        # What the page asked for, the requests since it was opened that the server did not answer, and how
        # often a page was loaded again for one.
        self.asked, self.lost, self.again = {}, [], 0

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
            self.heard(reply.get('method'), reply.get('params') or {})

    def heard(self, method, said):
        """What the browser says of the page's requests, kept: one that was given up is not one that was lost."""
        if method == 'Network.requestWillBeSent':
            self.asked[said['requestId']] = said['request']['url']
        elif method == 'Network.loadingFailed' and not said.get('canceled') and said.get('errorText') != 'net::ERR_ABORTED':
            url = self.asked.get(said['requestId'], '?')
            self.lost.append('%s (%s)' % (url.split('/', 3)[-1], said.get('errorText')))

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, seconds=LIMIT):
        """The page asked until the answer is true: at once where it is, and for `seconds` at the most."""
        end = time.monotonic() + seconds
        while True:
            try:
                if await self.ev(expression):
                    return True
            except AssertionError:
                pass
            if time.monotonic() >= end:
                return False
            await asyncio.sleep(0.05)

    async def where(self):
        try:
            page = json.dumps(await self.ev(WHERE), ensure_ascii=False)
        except AssertionError as e:
            page = str(e)
        return page if not self.lost else '%s; not answered by the server: %s' % (page, ', '.join(self.lost[:6]))

    async def need(self, expression, what, seconds=LIMIT):
        """The same for what a step cannot go on without: the step stops there, saying what never came."""
        if not await self.wait(expression, seconds):
            raise AssertionError('%s, in %d s; the page: %s' % (what, seconds, await self.where()))

    async def click(self, expression):
        """A press of the mouse on what the expression names, once it is there to be pressed."""
        end = time.monotonic() + LIMIT
        why, presses = 'it is not there', 0
        while presses < 4 and time.monotonic() < end:
            at = await self.ev(PLACE % expression)
            if not at or 'x' not in at:
                why = (at or {}).get('why', why)
                await asyncio.sleep(0.05)
                continue
            for kind, buttons in (('mouseMoved', 0), ('mousePressed', 1), ('mouseReleased', 0)):
                await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': at['x'], 'y': at['y'],
                               'button': 'left' if kind != 'mouseMoved' else 'none', 'buttons': buttons, 'clickCount': 1})
            presses += 1
            await self.wait('window.__pressed !== null', 2)
            if await self.ev('window.__pressed'):
                return
            why = 'the page moved it from under %d press%s' % (presses, '' if presses == 1 else 'es')
        raise AssertionError('nothing to click: %s (%s); the page: %s' % (expression, why, await self.where()))

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)

    async def open(self, query):
        """The page at an address, once the model the address names is the one in it."""
        # The page's title is the tool's name until a model is in it, and the model's name from then on; the
        # line of a draft, where there is one to offer, is put up in the same turn.
        there = ("location.search === %s && document.readyState === 'complete' && "
                 "!!document.querySelector('#example option') && / \\u2014 Kompartment$/.test(document.title)" % json.dumps(query))
        for load in range(3):
            await self.cmd('Page.navigate', {'url': 'about:blank'})
            await self.need("location.href === 'about:blank'", 'the page before was not left')
            self.asked, self.lost = {}, []
            await self.cmd('Page.navigate', {'url': PAGE + query})
            end = time.monotonic() + LIMIT
            while True:
                try:
                    if await self.ev(there):
                        return
                except AssertionError:
                    pass
                # A file that did not come: this page will not start, however long it is given.
                if self.lost or time.monotonic() >= end:
                    break
                await asyncio.sleep(0.05)
            if not self.lost:
                break
            if load < 2:
                self.again += 1
        raise AssertionError('the page did not open with a model in it, %s; the page: %s' % (
            'loaded three times' if self.lost else 'in %d s' % LIMIT, await self.where()))

    async def tab(self, name):
        await self.click("document.querySelector('.tab[data-tab=\"%s\"]')" % name)
        await self.need("document.querySelector('.tab[data-tab=\"%s\"]').getAttribute('aria-selected') === 'true' && "
                        "document.querySelector('#panel-%s').dataset.active === 'true'" % (name, name),
                        'the %s tab did not come to the front' % name)

    async def json_shown(self):
        """The JSON tab in front with the model's text in its box."""
        await self.tab('model')
        await self.need("(() => { const box = document.querySelector('#json'); return !box.hidden && box.value.length > 10; })()",
                        'the JSON tab did not show the model')

    async def apply(self, change_js=None, model=None):
        """The model edited through the JSON tab, as a reader edits it there."""
        await self.json_shown()
        body = 'box.value = %s;' % json.dumps(json.dumps(model, indent=1)) if model is not None else \
            'const m = JSON.parse(box.value); %s; box.value = JSON.stringify(m, null, 2);' % change_js
        await self.ev("(() => { const box = document.querySelector('#json'); %s "
                      "box.dispatchEvent(new Event('input', {bubbles: true})); return true; })()" % body)
        if not await self.wait("!document.querySelector('#apply').disabled"):
            raise AssertionError('Apply stayed disabled: %r; the page: %s' % (
                await self.ev("document.querySelector('#json-check')?.textContent"), await self.where()))
        await self.click("document.querySelector('#apply')")
        # Taken, the text in the box is the model's again and there is nothing to apply.
        await self.need("document.querySelector('#apply').disabled", 'Apply did not take the text')
        await self.tab('build')

    async def pick(self, value):
        """A choice in the list at the top, once it is the model in the page: the name at the top is another."""
        was = await self.ev("document.querySelector('#title').textContent")
        await self.ev("(() => { const s = document.querySelector('#example'); s.value = %s; "
                      "s.dispatchEvent(new Event('change')); return true; })()" % json.dumps(value))
        await self.need("document.querySelector('#title').textContent !== %s" % json.dumps(was),
                        '%s did not take the place of %s' % (value, was))

    async def run(self):
        await self.click("document.querySelector('#run')")
        return await self.wait(RAN)


# Whether the browser's database of models put aside holds one of a title: read as another page of the
# site would read it, after whatever the page has asked to be written, and never made where there is none.
ASIDE_KEPT = """(async () => {
  if (!(await indexedDB.databases()).some(d => d.name === 'kompartment.aside')) return false;
  const db = await new Promise(r => { const q = indexedDB.open('kompartment.aside');
    q.onsuccess = () => r(q.result); q.onerror = q.onblocked = () => r(null); });
  if (!db) return false;
  try {
    if (!db.objectStoreNames.length) return false;
    const all = await new Promise(r => { const q = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).getAll();
      q.onsuccess = () => r(q.result); q.onerror = () => r([]); });
    return all.some(e => e.title === %s);
  } finally { db.close(); }
})()"""


async def put_aside(p):
    await p.open('?model=four-compartment.json')
    await p.ev("new Promise(r => { const q = indexedDB.deleteDatabase('kompartment.aside'); "
               "q.onsuccess = q.onerror = q.onblocked = () => r(true); })")
    await p.open('?model=four-compartment.json')
    await p.pick('decay-chain.json')
    p.check(await p.ev("document.querySelector('#aside-offer').hidden"), 'an example as it came was put aside')
    await p.apply("m.name = 'My edited chain'; m.parameters = (m.parameters || []).concat([{name: 'mine', value: 42}])")
    await p.pick('biosphere.json')
    offer = await p.ev("(() => { const b = document.querySelector('#aside-offer'); return b.hidden ? null : b.textContent; })()")
    p.check(offer and 'My edited chain' in offer and 'Repository to well' in offer, 'the line: %r' % offer)
    visible = await p.ev("document.querySelector('#aside-offer').getBoundingClientRect().height > 0")
    p.check(visible, 'the line is not in sight')
    group = await p.ev("[...document.querySelectorAll('#aside-group option')].map(o => o.textContent)")
    p.check(group and len(group) == 1 and group[0].startswith('My edited chain'), 'the list: %r' % group)
    await p.click("[...document.querySelectorAll('#aside-offer button')].find(b => b.textContent === 'Bring it back')")
    back = await p.wait("document.querySelector('#title').textContent.includes('My edited chain')")
    p.check(back, 'not brought back: %r' % await p.ev("document.querySelector('#title').textContent"))
    await p.json_shown()
    mine = await p.ev("(JSON.parse(document.querySelector('#json').value).parameters || []).some(x => x.name === 'mine')")
    await p.tab('build')
    p.check(mine, 'the edit did not come back')
    await p.click("document.querySelector('#new')")
    await p.wait("(() => { const b = document.querySelector('#aside-offer'); return !b.hidden && b.textContent.includes('a new model'); })()")
    offer = await p.ev("(() => { const b = document.querySelector('#aside-offer'); return b.hidden ? null : b.textContent; })()")
    p.check(offer and 'a new model' in offer, 'New did not put it aside: %r' % offer)
    await p.apply("m.name = 'Fresh'")
    p.check(await p.ev("document.querySelector('#aside-offer').hidden"), 'an edit did not put the line away')
    # The page is left only when the browser's database has the model: it is written there behind the
    # page's back, and a page that goes before the write is done takes the write with it.
    await p.wait(ASIDE_KEPT % json.dumps('My edited chain'))
    await p.open('?model=blank')
    # The list has what earlier visits put aside once the database has answered.
    ok = await p.wait("[...document.querySelectorAll('#aside-group option')].some(o => o.textContent.startsWith('My edited chain'))")
    value = await p.ev("[...document.querySelectorAll('#aside-group option')].find(o => o.textContent.startsWith('My edited chain'))?.value")
    p.check(ok and value, 'not kept between visits')
    if value:
        await p.pick(value)
        p.check('My edited chain' in (await p.ev("document.querySelector('#title').textContent") or ''),
                'not brought back from the list')


async def name_fix(p):
    await p.open('?model=blank')
    await p.apply(model={'name': 'typo', 'simulation': SIM, 'parameters': [{'name': 'Leach_rate', 'value': 0.1}],
                         'compartments': [{'name': 'A', 'initial': '1', 'dydt': '-Leach_rat*A'}]})
    named = "[...document.querySelectorAll('#error .problem')].some(x => x.textContent.includes('Leach_rat'))"
    await p.wait(named)
    row = await p.ev("[...document.querySelectorAll('#error .problem')].find(x => x.textContent.includes('Leach_rat'))?.textContent")
    p.check(row and 'Change to Leach_rate' in row, 'the strip offers no fix: %r' % row)
    await p.click("document.querySelector('#error .problem-fix-btn')")
    p.check(await p.wait('!' + named), 'the fix did not clear the problem')
    await p.click("document.querySelector('#undo')")
    p.check(await p.wait(named), 'one undo did not take the fix back')


async def jacobian(p):
    await p.apply(model={
        'name': 'langmuir at nought', 'simulation': SIM, 'parameters': [{'name': 'k', 'value': 0.1}],
        'compartments': [{'name': 'Big', 'initial': '1e10'}, {'name': 'A', 'initial': '0'}, {'name': 'B', 'initial': '0'}],
        'transfers': [{'name': 'T', 'from': 'A', 'to': 'B', 'rate': 'k',
                       'availability': {'scheme': 'langmuir', 'top': '1e-4', 'bottom': '1e-2'}}]})
    await p.tab('code')
    await p.click("document.querySelector('[data-codeview=\"jacobian\"]')")
    # The button is there once the page's worker has built the model and sent the matrix's pattern: the
    # press waits for it.
    await p.click("[...document.querySelectorAll('#panel-code button')].find(b => b.textContent === 'Check the values')")
    ok = await p.wait("!!document.querySelector('#panel-code .jac-verdict')")
    verdict = await p.ev("document.querySelector('#panel-code .jac-verdict')?.textContent")
    text = await p.ev("document.querySelector('#panel-code').textContent")
    p.check(ok and verdict and verdict.startswith('Agrees'), 'the verdict: %r' % verdict)
    p.check('more differed at the first step and met the generated value' in (text or ''), 'the second look is not said')
    await p.tab('build')


async def rising(p):
    await p.apply(model={
        'name': 'rising', 'simulation': SIM, 'parameters': [{'name': 'k', 'value': 0.1}],
        'compartments': [{'name': 'Source', 'initial': '100'}, {'name': 'Sink', 'initial': '0'}, {'name': 'Mid', 'initial': '0'}],
        'transfers': [{'name': 'T1', 'from': 'Source', 'to': 'Mid', 'rate': '2'},
                      {'name': 'T2', 'from': 'Mid', 'to': 'Sink', 'rate': 'k'}]})
    p.check(await p.run(), 'the run did not finish')
    await p.tab('table')
    await p.need("!!document.querySelector('select[aria-label=\"How the table is laid out\"]')", 'the Table has no layouts to choose from')
    await p.ev("(() => { const s = document.querySelector('select[aria-label=\"How the table is laid out\"]'); "
               "s.value = 'peaks'; s.dispatchEvent(new Event('change')); return true; })()")
    await p.wait("document.querySelectorAll('.table-peaks tbody tr').length >= 3")
    rows = await p.ev("[...document.querySelectorAll('.table-peaks tbody tr')].map(r => [r.className, r.textContent])")
    marked = [r for r in (rows or []) if 'is-rising' in r[0]]
    p.check(any('Sink' in r[1] and 'still rising' in r[1] for r in marked), 'the sink is not marked: %r' % rows)
    p.check(not any(r[1].startswith('Mid') for r in marked), 'Mid, which peaks inside the run, is marked')
    note = await p.ev("document.querySelector('.peak-rising-note')?.textContent")
    p.check(note and 'still rising' in note, 'no line under the table')
    await p.tab('build')


async def precision(p):
    shown = json.loads(await p.ev("""(async () => {
      const { openOptimiseDialog } = await import('/kompartment/src/ui/optdialog.js');
      // What the window shows is asked for until it is so, and read as it stands where it never is. The
      // window draws an answer as it is handed it, so none of these waits; six of them that all ran out
      // would still be inside the time the page is given for the whole of this.
      const until = async (so) => { for (const end = Date.now() + WAIT_MS; !so() && Date.now() < end;) await new Promise(r => setTimeout(r, 20)); };
      const marked = () => document.querySelectorAll('.opt-corr td.is-strong').length;
      const cells = () => [...document.querySelectorAll('.opt-corr tbody td.mono')].map(td => td.textContent);
      const offer = () => [...document.querySelectorAll('.opt-precision button')].find(b => b.textContent === 'How well are they known?');
      let asked = null;
      const d = openOptimiseDialog({ outputs: [{ key: 'A', name: 'A' }],
        variables: [{ key: 'k', name: 'k', value: 0.2 }, { key: 'A0', name: 'A0', value: 3 }], times: [0, 1, 2],
        setup: { targets: [{ output: 'A', when: 'end', value: 1, scale: 'log', weight: 1 }],
                 variables: [{ key: 'k', lower: 0.001, upper: 2, space: 'linear' }, { key: 'A0', lower: 0.1, upper: 100, space: 'log' }],
                 method: 'lm', maxEvals: 300 },
        onRun() {}, onStop() {}, onApply() {}, onTry() {}, onPrecision: (setup, result) => { asked = result; } });
      await until(() => [...document.querySelectorAll('.pdf-foot button')].some(b => b.textContent === 'Optimise'));
      [...document.querySelectorAll('.pdf-foot button')].find(b => b.textContent === 'Optimise')?.click();
      const base = { ok: true, matched: false, method: 'lm', reason: 'converged', evals: 40, ms: 1200, objective: 0.003,
        values: [{ key: 'k', was: 0.2, value: 0.31, lower: 0.001, upper: 2, pinned: null },
                 { key: 'A0', was: 3, value: 5.2, lower: 0.1, upper: 100, pinned: null }],
        targets: [{ output: 'A', want: 1, got: 1.02, scale: 'log' }] };
      d.finished({ ...base, precision: { targets: 5, free: 2, dof: 3, spread: 0.04, t: 3.18, level: 0.95, reason: null, runs: 4,
        values: [{ key: 'k', se: 0.01, low: 0.28, high: 0.34, factor: null, held: null },
                 { key: 'A0', se: 0.4, low: 4.4, high: 6.1, factor: 1.18, held: null }],
        correlations: { keys: ['k', 'A0'], matrix: [[1, 0.93], [0.93, 1]] } } });
      await until(() => document.querySelectorAll('.opt-ranges tbody tr').length === 2 && marked() === 2);
      const ranges = [...document.querySelectorAll('.opt-ranges tbody tr')].map(r => r.textContent);
      const strong = marked();
      // From an engine, through JSON: a number that was not finite comes as null,
      // and an answer it could not judge has a precision of null and no button.
      d.finished({ ...base, precision: { targets: 2, free: 2, dof: 0, spread: null, t: null, level: 0.95,
        reason: 'no spare targets', runs: 4,
        values: [{ key: 'k', se: null, low: null, high: null, factor: null, held: null },
                 { key: 'A0', se: null, low: null, high: null, factor: null, held: null }],
        correlations: { keys: ['k', 'A0'], matrix: [[1, null], [null, 1]] } } });
      await until(() => cells().length === 4 && !marked());
      const nulls = cells();
      d.finished({ ...base, precision: null });
      await until(() => !cells().length && !document.querySelector('.opt-ranges'));
      const judged = !!document.querySelector('.opt-precision button') || !!document.querySelector('.opt-ranges');
      d.finished({ ...base });
      await until(() => !!offer());
      const button = offer();
      button?.click();
      await until(() => !!asked);
      d.handle.close();
      return JSON.stringify({ ranges, strong, nulls, judged, button: !!button, asked: !!asked });
    })()""".replace('WAIT_MS', str(LIMIT * 150))))
    p.check(len(shown['ranges']) == 2 and '0.28 to 0.34' in shown['ranges'][0] and '× 1.18' in shown['ranges'][1],
            'the ranges: %r' % shown['ranges'])
    p.check(shown['strong'] == 2, 'a correlation of 0.93 is not marked')
    p.check(shown['nulls'] == ['1', '\u2014', '\u2014', '1'], 'a correlation sent as null: %r' % shown['nulls'])
    p.check(not shown['judged'], 'an answer whose precision is null is offered ranges or the button')
    p.check(shown['button'] and shown['asked'], 'an answer without its precision is not offered it')


async def check_run(p):
    await p.open('?model=decay-chain.json')
    await p.apply("m.simulation.rtol = 1e-3; m.simulation.abstol = 1e-6")
    p.check(await p.run(), 'the run did not finish')
    # Pressed as a script presses it: the button is in the Simulation
    # section, which starts folded away.
    await p.ev("document.querySelector('.sb-check').click(), true")
    ok = await p.wait("!!document.querySelector('.check-run-verdict')")
    verdict = await p.ev("document.querySelector('.check-run-verdict')?.textContent")
    rows = await p.ev("[...document.querySelectorAll('.check-run-table tbody tr')].map(r => r.textContent)")
    p.check(ok and verdict and ('nearly holds' in verdict or 'does not hold' in verdict), 'the verdict: %r' % verdict)
    p.check(rows and any('Waste [' in r for r in rows), 'the states that moved: %r' % rows)
    await p.click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find(b => b.textContent === 'Close')")
    await p.need("!document.querySelector('dialog[open]')", 'the window did not close')
    # As many steps as a run may have, nearly, so that a check of it is still going when Stop is pressed,
    # however late that comes.
    await p.apply("m.simulation.max_step = 1.2")
    p.check(await p.run(), 'the run in short steps did not finish')
    await p.ev("document.querySelector('.sb-check').click(), true")
    await p.click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find(b => b.textContent === 'Stop')")
    # What the press came to, whichever it is: the line that says it stopped, or the verdict of a check
    # that was not stopped.
    await p.wait("!!document.querySelector('dialog[open] .prob-warn') || !!document.querySelector('.check-run-verdict')")
    stopped = await p.ev("document.querySelector('dialog[open] .prob-warn')?.textContent")
    p.check(stopped and stopped.startswith('Stopped') and await p.ev("!document.querySelector('.check-run-verdict')"),
            'Stop: %r' % stopped)
    await p.click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find(b => b.textContent === 'Close')")
    await p.need("!document.querySelector('dialog[open]')", 'the window did not close')
    await p.tab('table')
    p.check(await p.wait("document.querySelectorAll('#table-body td').length > 10"), 'the run on show no longer answers')
    await p.apply("delete m.simulation.max_step")
    p.check(await p.run(), 'the run with steps of its own did not finish')
    await p.tab('build')
    await p.ev("document.querySelector('.sb-check').click(), true")
    # The button is there once the check has its verdict: the press waits for it.
    await p.click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find(b => b.textContent === 'Run with the careful setting')")
    # The edit is made and the run begun in the press itself, so the run that RAN then tells of is that one.
    await p.wait("document.querySelector('#undo').title.includes('Tolerances a hundred times tighter')")
    await p.wait(RAN)
    undo = await p.ev("document.querySelector('#undo').title")
    p.check('Tolerances a hundred times tighter' in (undo or ''), 'not one named edit: %r' % undo)


async def flows(p):
    await p.open('?model=biosphere.json')
    p.check(await p.run(), 'the run did not finish')
    await p.ev("document.querySelector('.sb-flows').click(), true")
    ok = await p.wait("!!document.querySelector('.flows-svg')")
    first = await p.ev("document.querySelector('.flows-summary')?.textContent")
    p.check(ok and first and 'has decayed' in first and 'has left the model' in first, 'the summary: %r' % first)
    rows = await p.ev("[...document.querySelectorAll('.flows-routes tbody tr')].map(r => r.textContent)")
    p.check(len(rows) >= 6 and any(r.startswith('Release') for r in rows), 'the routes: %r' % rows[:3])
    await p.ev("(() => { const s = document.querySelector('.flows-bar select'); s.value = 'I-129'; "
               "s.dispatchEvent(new Event('change')); return true; })()")
    SUMMARY = "(document.querySelector('.flows-summary')?.textContent || '')"
    ok = await p.wait("document.querySelector('.flows-bar select')?.value === 'I-129' && !!document.querySelector('.flows-svg') && "
                      "%s !== '' && %s !== %s" % (SUMMARY, SUMMARY, json.dumps(first or '')))
    second = await p.ev("document.querySelector('.flows-summary')?.textContent")
    p.check(ok and second != first, 'another nuclide was not drawn')
    await p.ev("(() => { const r = document.querySelector('.flows-slider input'); r.value = String(Math.floor(r.max / 2)); "
               "r.dispatchEvent(new Event('input')); return true; })()")
    await p.wait("%s !== '' && %s !== %s" % (SUMMARY, SUMMARY, json.dumps(second or '')))
    third = await p.ev("document.querySelector('.flows-summary')?.textContent")
    p.check(third and third != second, 'the slider did not redraw')
    await p.click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find(b => b.textContent === 'Close')")
    await p.need("!document.querySelector('dialog[open]')", 'the window did not close')
    # A model in sub-systems is read a level up: a box per sub-system, offered
    # with how many boxes each level leaves.
    await p.apply(model={
        'name': 'nested', 'simulation': dict(SIM, output_points=101),
        'systems': ['Near', 'Near.Vault', 'Far'],
        'compartments': [{'name': 'Waste', 'initial': '100', 'system': 'Near.Vault'},
                         {'name': 'Water', 'initial': '0', 'system': 'Near.Vault'},
                         {'name': 'Rock', 'initial': '0', 'system': 'Far'}],
        'transfers': [{'name': 'Leach', 'from': 'Near.Vault.Waste', 'to': 'Near.Vault.Water', 'rate': '0.3'},
                      {'name': 'Escape', 'from': 'Near.Vault.Water', 'to': 'Far.Rock', 'rate': '0.2'},
                      {'name': 'Out', 'from': 'Far.Rock', 'rate': '0.1'}]})
    p.check(await p.run(), 'the nested model did not run')
    await p.ev("document.querySelector('.sb-flows').click(), true")
    await p.wait("!!document.querySelector('.flows-svg')")
    levels = await p.ev("[...document.querySelectorAll('.flows-bar select[aria-label=\"What the diagram shows a box for\"] option')]"
                        ".map(o => [o.value, o.textContent])")
    p.check(levels and [v for v, _ in levels] == ['', '1'] and 'top-level sub-systems (2)' in levels[1][1],
            'the levels offered: %r' % levels)
    await p.ev("(() => { const s = document.querySelector('.flows-bar select[aria-label=\"What the diagram shows a box for\"]'); "
               "s.value = ''; s.dispatchEvent(new Event('change')); return true; })()")
    ROUTES = "[...document.querySelectorAll('.flows-routes tbody tr')].map(r => r.textContent)"
    # A box for each compartment: the route inside the sub-system is one of them.
    await p.wait("%s.some(r => r.startsWith('Leach'))" % ROUTES)
    each = await p.ev("[...document.querySelectorAll('.flows-routes tbody tr')].map(r => r.textContent)")
    await p.ev("(() => { const s = document.querySelector('.flows-bar select[aria-label=\"What the diagram shows a box for\"]'); "
               "s.value = '1'; s.dispatchEvent(new Event('change')); return true; })()")
    # A level up it is none, and the routes that are left are drawn.
    await p.wait("(() => { const rows = %s; return rows.length > 0 && !rows.some(r => r.startsWith('Leach')); })()" % ROUTES)
    top = await p.ev("[...document.querySelectorAll('.flows-routes tbody tr')].map(r => r.textContent)")
    p.check(any(r.startswith('Leach') for r in each) and not any(r.startswith('Leach') for r in top)
            and any(r.startswith('Escape') and 'Near' in r and 'Far' in r for r in top),
            'a level up, the route inside a sub-system is not one: %r / %r' % (each, top))


# The JSON tab as it is drawn: whether the box is coloured, the copy's rows, whether they are the lines in view, and
# the box's own ink (transparent where the copy shows the text).
JSON_LOOK = """(async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = document.querySelector('#json'), code = document.querySelector('.json-hl code');
  const lines = box.value.split('\\n'), first = Math.max(0, Math.floor((box.scrollTop - 10) / 18) - 2);
  return { length: box.value.length, lines: lines.length, coloured: document.querySelector('#json-box').classList.contains('is-coloured'),
           rows: code.children.length, names: code.querySelectorAll('.jh-key').length,
           same: [...code.children].every((r, i) => r.textContent === lines[first + i] + '\\n'), ink: getComputedStyle(box).color }; })()"""
JSON_PASTE = """(() => { const box = document.querySelector('#json'); let m = JSON.parse(box.value); %s
  box.value = %s; box.scrollTop = 0; box.dispatchEvent(new Event('input', {bubbles: true})); return true; })()"""


async def one_line(p):
    await p.open('?model=four-compartment.json')
    await p.json_shown()
    # Thirty thousand parameters more, written on one line: a megabyte of some three hundred thousand tokens, on
    # which the paint threw "Maximum call stack size exceeded" and showed what the box had held before.
    await p.ev(JSON_PASTE % ("m.parameters = (m.parameters || []).concat(Array.from({length: 30000}, "
                             "(_, i) => ({name: 'pasted' + i, value: i})));", 'JSON.stringify(m)'))
    one = await p.ev(JSON_LOOK)
    p.check(one['length'] > 1e6 and one['lines'] == 1 and not one['coloured'] and one['rows'] == 0
            and one['ink'] != 'rgba(0, 0, 0, 0)', 'a model on one line is not shown as it is: %r' % one)
    # The model written out with a line too long to colour at its top: the box's own text there, and the
    # colouring back where that line is out of view.
    await p.ev(JSON_PASTE % ("m = Object.assign({description: ''}, m); m.description = 'A long description. '.repeat(1500);",
                             'JSON.stringify(m, null, 2)'))
    top = await p.ev(JSON_LOOK)
    await p.ev("(() => { const box = document.querySelector('#json'); box.scrollTop = box.scrollHeight; "
               "box.dispatchEvent(new Event('scroll')); return true; })()")
    end = await p.ev(JSON_LOOK)
    p.check(top['lines'] > 100 and not top['coloured'] and top['rows'] == 0, 'a line too long to colour is coloured: %r' % top)
    p.check(end['coloured'] and end['rows'] > 20 and end['names'] > 0 and end['same'] and end['ink'] == 'rgba(0, 0, 0, 0)',
            'out of its view the colouring is not back: %r' % end)


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as ws:
        p = Page(ws)
        # A browser context of its own: what other tests have left in the browser's databases -- drafts, and the
        # few models that are kept aside -- is not in it, and what this one leaves goes with it.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'browserContextId': own}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True},
                                 session=False))['result']['sessionId']
        # Without Page.enable the script below is taken and never run: window.__errors was never there, and
        # "the page raised nothing" passed whatever the page raised.
        await p.cmd('Page.enable')
        await p.cmd('Network.enable')
        await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS})
        await p.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False})
        try:
            for step in (put_aside, name_fix, jacobian, rising, precision, check_run, flows, one_line):
                try:
                    await step(p)
                except AssertionError as e:
                    p.failures.append('%s: %s' % (step.__name__, e))
                errors = await p.ev('window.__errors')
                p.check(not errors, '%s: the page raised %r' % (step.__name__, errors))
        finally:
            await p.cmd('Target.closeTarget', {'targetId': target}, session=False)
            await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
    total = p.passed + len(p.failures)
    for f in p.failures:
        print('FAIL', f)
    if p.again:
        print('(a page was loaded again %d time%s: the server had not sent every file of it)' % (p.again, '' if p.again == 1 else 's'))
    print('%d/%d checks passed' % (p.passed, total))
    return 0 if not p.failures else 1


sys.exit(asyncio.run(main()))
