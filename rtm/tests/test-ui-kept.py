#!/usr/bin/env python3
"""rtm.html, that nothing is lost and nothing hangs, in a real browser: the page whose chart library, script or worker
does not come; a worker that breaks down in a run and in a compile; a compile that takes long, stopped, and left in the
middle; a start that fails on what the last visit left; the last run drawn again; the earlier versions of the text; two
tabs of one visitor. test-history.js proves the rules of what is kept, which have no page in them.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-kept.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, main, shot

NOTES = "[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((p) => p.textContent)"
STATUS = A.STATUS
TEXT = A.TEXT
FIRST = "RtmUI.state.text.split('\\n')[0]"
# What is said, without the time of day in it.
CLOCKLESS = "%s.replace(/\\d\\d:\\d\\d/, 'hh:mm')"


def model(name, k='0.3'):
    return f'## {name}\n<SETTINGS>\nMODE = batch\nTEND = 10 s\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = {k}\n'


# Every worker the page makes is kept, so that one can be broken as a browser breaks it; and a compile held back, where
# the store has a number of milliseconds for it, so that it takes as long as one of ten thousand cells. Where the store
# says so, the worker's script is one that is not there: the browser does not let the test keep a worker's own from it.
WORKERS = r"""(() => { window.__workers = []; const Own = window.Worker; if (!Own) return;
  window.Worker = class extends Own {
    constructor(src, ...a) { super(localStorage.getItem('test-noworker') ? 'rtm/js/no-such-file.js' : src, ...a); window.__workers.push(this); }
    postMessage(m, t) {
      if (m && m.type === 'compile') (window.__compiles = window.__compiles || []).push(m.text);
      const wait = m && m.type === 'compile' ? Number(localStorage.getItem('test-delay') || 0) : 0;
      if (wait) setTimeout(() => super.postMessage(m, t), wait); else super.postMessage(m, t);
    } }; })()"""
BREAK = ("window.__workers.at(-1).dispatchEvent(new ErrorEvent('error', "
         "{ message: 'Uncaught RangeError: Array buffer allocation failed', cancelable: true }))")


async def blocked(page, *what):
    await page.call('Network.setBlockedURLs', {'urls': list(what)}, session=page.sid)


async def again(page, whole=True):
    """The page loaded again in its tab, told from the page as it was by a mark."""
    await page.ev('window.__old = true')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, '!window.__old' + (' && ' + A.WHOLE if whole else ''), 'the page loaded again')


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def part_charts(page):
    # Nothing that draws a chart comes, from either place.
    await blocked(page, '*plotly*')
    await A.goto(page)
    said = 'There are no charts: what draws them could not be fetched. The model can be written, run and saved as numbers meanwhile. Try again'
    check('without the chart library the page starts, and says so over the tab', await A.settle(page, NOTES, [said]), [said])
    done = await A.run(page)
    check('  a model runs all the same, and its numbers are there',
          [done[:7], await A.until(page, "document.querySelectorAll('#rtmTimeEvery tr').length > 10")], ['Done in', True])
    await blocked(page)
    await A.press(page, '#rtmNotices [data-on-click="rtm:libAgain"]')
    check('  Try again: the library is there, and the run on show is drawn',
          [await A.until(page, "!!document.querySelector('#rtmChartTime .main-svg')"), await A.settle(page, NOTES, [])], [True, []])
    # The page's own copy missing, and the makers' there.
    await blocked(page, '*vendors/js/plotly*')
    await A.goto(page)
    check('the page\'s own copy missing, the makers\' is taken', [await A.until(page, 'RtmUI.Plotly.there'), await page.ev(NOTES)], [True, []])
    # The site's own note of each file that did not come is on the console, and is meant to be.
    page.console[:] = [c for c in page.console if not (c.startswith('[resource-load]') and 'plotly' in c)]


part_charts.opens = dict(width=1400, height=900)


async def part_missing(page):
    line = "(document.getElementById('rtmMissing') || { textContent: '' }).textContent.replace(/\\s+/g, ' ')"
    check('with every file there, no line says that one is missing', await page.ev(line), '')
    for name in ('rtm-ui-core.js', 'rtm-model.js', 'rtm-examples.js', 'rtm.css', 'site.js'):
        await blocked(page, f'*{name}*')
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await A.settle(page, 'location.href', 'about:blank')
        await page.call('Page.navigate', {'url': A.URL}, session=page.sid)
        await A.until(page, line + " !== ''")
        check(f'a page without its {name} says that a part of it did not come', name in await page.ev(line), True)
    # What a page without a script of its own throws is not what is looked at here.
    page.errors.clear()
    page.console.clear()


async def part_worker(page):
    await tab(page, 'model')
    n = 'window.__workers.length'
    before = await page.ev(n)
    # A run that would go on for a minute: an oscillator's steps are short.
    await A.set_text(page, '<SETTINGS>\nMODE = batch\nTEND = 1e6\n<SPECIES>\nX 1\nY 1\nA 1 fixed\nB 3 fixed\n<REACTIONS>\n'
                           'A => X, k = 1\n2 X + Y => 3 X, k = 1\nB + X => Y, k = 1\nX => , k = 1\n')
    await A.compiled(page)
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmRun')
    await A.need(page, 'RtmUI.state.running', 'the run')
    await page.ev(BREAK)
    check('a worker that breaks down in a run: the run is over, and is told why', await A.said_since(page, since),
          'The run failed: the background worker broke down in the middle of it (RangeError: Array buffer allocation failed). A new one is started for the next.')
    check('  Run can be pressed again, Stop cannot', await page.ev("[document.getElementById('rtmRun').disabled, document.getElementById('rtmStop').disabled]"), [False, True])
    await A.set_text(page, model('One'))
    await A.compiled(page)
    check('  the next run has a worker of its own', [(await A.run(page))[:7], await page.ev(n) > before], ['Done in', True])
    # In the middle of a compile, which is asked again without a word.
    await page.ev("""(() => { const w = window.__workers.at(-1), own = w.postMessage.bind(w);
      w.postMessage = (m, t) => { if (m.type !== 'compile') { own(m, t); return; } window.__cut = true; setTimeout(() => { %s; }, 5); }; })()""" % BREAK)
    await A.set_text(page, model('Two'))
    status = await A.compiled(page)
    check('one that breaks down in a compile: the text is compiled by the next, without a word', [await page.ev('!!window.__cut'), status[:9]], [True, 'Compiled:'])


part_worker.opens = dict(source=WORKERS)


async def part_inline(page):
    # The worker's script cannot be fetched: the page does the work itself, until there is a network again.
    await page.ev("localStorage.setItem('test-noworker', '1')")
    await again(page)
    check('a worker that does not come up, nor when it is started once more: the page does the work itself',
          [await page.ev('window.__workers.length'), await page.ev('RtmUI.worksInline()'), (await A.run(page))[:7]], [2, True, 'Done in'])
    told = [s for s in await page.ev('window.__said') if s.startswith('The background worker does not start.')]
    check('  and says what that means: no moving bar, and no Stop', [len(told), 'Stop cannot be heard' in ''.join(told)], [1, True])
    await page.ev("localStorage.removeItem('test-noworker'); window.dispatchEvent(new Event('online'))")
    check('  with the network back the next run is the worker\'s again', [(await A.run(page))[:7], await page.ev('RtmUI.worksInline()')], ['Done in', False])


part_inline.opens = dict(source=WORKERS)


async def part_slow(page):
    mark = "localStorage.getItem('kvot-rtm-compiling-v1') !== null"
    await page.ev("localStorage.setItem('test-delay', '600000')")
    await tab(page, 'model')
    await A.set_text(page, model('Slow'))
    await A.need(page, "/^Compiling/.test(%s)" % STATUS, 'word of a slow compile')
    check('a compile that takes long says so, can be stopped, and is noted in the browser',
          await page.ev(f"[document.getElementById('rtmStop').disabled, {mark}]"), [False, True])
    # Left in the middle of it: the next visit does not walk into the same.
    await again(page, whole=False)
    await A.until(page, NOTES + '.length > 0')
    notes = await page.ev(NOTES)
    check('the page left in the middle of it opens on the text, uncompiled, and says why',
          [len(notes), notes[0][:77] if notes else '', await page.ev(FIRST), await page.ev(STATUS)],
          [1, 'The page went down, or was left, while it compiled this model the last time: ', '## Slow', 'The model is not compiled.'])
    await shot(page, 'kept-went')
    await A.press(page, '#rtmNotices [data-on-click="rtm:compileNow"]')
    await A.need(page, "/^Compiling/.test(%s)" % STATUS, 'word of the compile asked for')
    await A.press(page, '#rtmStop')
    check('Stop ends a compile, and says what that leaves', [await page.ev(STATUS), await page.ev(mark)],
          ['Stopped: the model is not compiled. It is when the text is changed, or by Run.', False])
    # Run pressed in the middle of the compile: the same one is waited for, and the run follows.
    await page.ev("localStorage.setItem('test-delay', '2000')")
    await A.set_text(page, model('Slow', '0.5'))
    await A.need(page, "/^Compiling/.test(%s)" % STATUS, 'word of a slow compile')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmRun')
    said = await A.said_since(page, since)
    check('Run pressed in the middle of one: it is run when that is done, and compiled once',
          [(said or '')[:7], await page.ev("window.__said.includes('Compiling the model, which is run as soon as that is done…')"),
           await page.ev("window.__compiles.filter((t) => t.includes('k = 0.5')).length")], ['Done in', True, 1])
    # And stopped meanwhile: nothing runs.
    await A.set_text(page, model('Slow', '0.6'))
    await A.need(page, "/^Compiling/.test(%s)" % STATUS, 'word of a slow compile')
    await A.press(page, '#rtmRun')
    await A.press(page, '#rtmStop')
    await page.ev("localStorage.removeItem('test-delay')")
    check('  stopped before it was done, it is not run', [(await page.ev(STATUS))[:8], await page.ev('RtmUI.state.running'), 'k = 0.5' in await page.ev('RtmUI.state.ran.text')], ['Stopped:', False, True])
    check('  Run compiles it and runs it', [(await A.run(page))[:7], 'k = 0.6' in await page.ev('RtmUI.state.ran.text')], ['Done in', True])


part_slow.opens = dict(source=WORKERS)


# What the last visit left is a thing the page cannot start with, whatever it is.
FAULT = """{ const g = Document.prototype.getElementById; Document.prototype.getElementById = function (id) {
  if (id === 'rtmGradScale' && Object.keys(JSON.parse(localStorage.getItem('kvot-rtm-v1') || '{}')).length > 8) throw new Error('planted');
  return g.call(this, id); }; }"""


async def part_start(page):
    await A.set_text(page, model('Mine'))
    await A.compiled(page)
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': FAULT}, session=page.sid)
    await again(page, whole=False)
    want = 'The page could not start as you left it: planted. Your model text is kept. Start with the text alone'
    check('a start that fails on what was kept says so', await A.settle(page, NOTES, [want]), [want])
    page.errors.clear()
    page.console.clear()
    await page.ev('window.__old = true')
    await A.press(page, '#rtmNotices [data-on-click="rtm:startAfresh"]')
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page started afresh')
    check('  and starts with the text alone', [await page.ev(FIRST), await page.ev(NOTES), (await page.ev(STATUS))[:9]], ['## Mine', [], 'Compiled:'])


ROWS = "[...document.querySelectorAll('.rtm-version-row')].map((r) => [r.getAttribute('aria-current') === 'true', r.querySelector('.rtm-version-why').textContent])"
LOOK = "document.getElementById('rtmVersionsLook').innerText"
OPEN = "document.getElementById('rtmVersions').open && document.querySelectorAll('.rtm-version-row').length > 0"
# How many runs, and versions, the browser has of the page's own.
KEPT = """new Promise((done) => { const q = indexedDB.open('kvot-rtm-history'); q.onerror = () => done(null); q.onsuccess = () => {
  const db = q.result; const t = db.transaction(['runs', 'versions']); const out = [];
  for (const s of ['runs', 'versions']) { const r = t.objectStore(s).count(); r.onsuccess = () => out.push(r.result); }
  t.oncomplete = () => { db.close(); done(out); }; }; })"""


async def part_run(page):
    await tab(page, 'model')
    await A.set_text(page, model('One'))
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    last = "[...RtmUI.state.result.states.slice(-2)].map((v) => v.toPrecision(12))"
    was = await page.ev(last)
    check('the run is in the browser\'s own database a moment after it', await A.settle(page, KEPT, [1, 1]), [1, 1])
    await again(page)
    await A.need(page, '!!RtmUI.state.result', 'the last run')
    said = CLOCKLESS % STATUS
    check('the page loaded again: the last run is there with its numbers, drawn, and the status line says when it is from',
          [await page.ev(last), await A.until(page, "!!document.querySelector('#rtmChartTime .main-svg')"),
           (await page.ev(said)).endswith('Ready to run. The run of today hh:mm is drawn as it was.'), await page.ev(NOTES)], [was, True, True, []])
    # Another number: the run is of the text before.
    await A.set_text(page, model('One', '0.7'))
    await A.compiled(page)
    old = ['This is the run of today hh:mm, of the text before it was changed. Run it as it is now What has changed']
    check('the text changed: the run on the charts is said to be of the text before',
          await A.settle(page, NOTES + ".map((n) => %s)" % (CLOCKLESS % 'n'), old), old)
    await A.set_text(page, model('One', '0.7') + '# a word more\n\n')
    await A.compiled(page)
    await A.set_text(page, model('One') + '\n# a remark, and a blank line\n')
    await A.compiled(page)
    check('  a remark and a blank line are no change of it', await A.settle(page, NOTES, []), [])
    await A.set_text(page, model('One', '0.7'))
    await A.compiled(page)
    await A.press(page, '#rtmNotices [data-on-click="rtm:versionsOfRun"]')
    await A.need(page, OPEN, 'the window of the versions')
    check('What has changed: the text of the run is chosen, and the change told line by line',
          [(await page.ev(ROWS))[0], 'k = 0.3' in await page.ev(LOOK), 'k = 0.7' in await page.ev(LOOK), ': 1 line changed.' in await page.ev(LOOK)],
          [[True, 'run'], True, True, True])
    await A.press(page, '#rtmVersionsBack')
    await A.compiled(page)
    check('Put it back: the text as it was run, and the run of it again', [await page.ev(TEXT) == model('One'), await A.settle(page, NOTES, [])], [True, []])
    await A.press(page, '#rtmRun')
    await A.need(page, '!RtmUI.state.running', 'the run')


async def part_versions(page):
    await tab(page, 'model')
    for name in ('One', 'Two', 'Three'):
        await A.set_text(page, model(name))
        await A.compiled(page)
        await A.run(page)
    await A.set_text(page, model('Four'))
    await A.compiled(page)
    check('each text that is run is a version', await A.settle(page, KEPT + '.then((k) => k[1])', 3), 3)
    # By way of the window of the models: an example takes the place of a text of one's own, which is then among the earlier texts there.
    await page.ev("RtmUI.chooseExample('robertson')")
    await A.press(page, '[data-on-click="rtm:gallery"]')
    await A.press(page, '#rtmGalleryTabMine')
    await A.press(page, '.rtm-gallery-earlier-head [data-on-click="rtm:versions"]')
    await A.need(page, OPEN, 'the window of the versions')
    check('the window of the models leads to it, and gives it its place', await page.ev("document.getElementById('rtmGallery').open"), False)
    titles = "[...document.querySelectorAll('.rtm-version-title')].map((t) => t.textContent)"
    check('they are listed, the latest first and chosen, with the keyboard in the list',
          [await page.ev(titles), [r[0] for r in await page.ev(ROWS)], await page.ev("document.activeElement.classList.contains('rtm-version-row')")],
          [['Four', 'Three', 'Two', 'One'], [True, False, False, False], True])
    for _ in range(3):
        await A.key(page, 'ArrowDown')
    check('the arrow keys go down the list', [[r[0] for r in await page.ev(ROWS)], '## One' in await page.ev(LOOK)], [[False, False, False, True], True])
    await A.press(page, '#rtmVersions [data-how="whole"]')
    check('The whole text: the version as it was', await page.ev(LOOK + '.trim()') == model('One').strip(), True)
    await A.press(page, '#rtmVersionsCopy')
    check('Copy: its text on the clipboard, and said', [await A.settle(page, 'window.__clip.text', model('One')) == model('One'), await page.ev("document.getElementById('rtmVersionsSaid').textContent")],
          [True, 'Its text is on the clipboard.'])
    await shot(page, 'kept-versions')
    await A.press(page, '#rtmVersionsBack')
    await A.compiled(page)
    check('Put it back: the text is the version\'s',
          [await page.ev(TEXT) == model('One'), await A.settle(page, KEPT + '.then((k) => k[1])', 4)], [True, 4])
    await A.press(page, '[data-on-click="rtm:versions"]')
    await A.need(page, OPEN, 'the window of the versions')
    word = "document.getElementById('rtmVersionsForget').textContent"
    await A.press(page, '#rtmVersionsForget')
    check('Forget them all asks once more, by its own words', [await page.ev(word), await page.ev(KEPT + '.then((k) => k[1])')], ['Forget 4 versions for good', 4])
    await A.press(page, '#rtmVersionsForget')
    check('  and then they are gone, the runs kept with them', [await A.settle(page, KEPT, [0, 0]), await A.settle(page, "document.getElementById('rtmVersionsNone').hidden", False)], [[0, 0], False])
    await shot(page, 'kept-none')
    await A.key(page, 'Escape')
    check('Escape shuts the window, and the text is untouched', [await page.ev("document.getElementById('rtmVersions').open"), await page.ev(TEXT) == model('One')], [False, True])


async def part_tabs(page):
    other = await page.second()
    await A.set_text(page, model('In the first'))
    await A.compiled(page)
    await A.run(page)
    await A.settle(page, KEPT, [1, 1])
    await A.set_text(other, model('In the second', '0.9'))
    await A.compiled(other)
    await A.run(other)
    check('two tabs, a model in each: both runs and both texts are kept', await A.settle(other, KEPT, [2, 2]), [2, 2])
    await again(page)
    await again(other)
    for p in (page, other):
        await A.need(p, '!!RtmUI.state.result', 'the last run')
    k = "RtmUI.state.ran.text.match(/k = (\\S+)/)[1]"
    check('each loaded again has its own text and its own run',
          [await page.ev(FIRST), await page.ev(k), await other.ev(FIRST), await other.ev(k)], ['## In the first', '0.3', '## In the second', '0.9'])
    third = await page.second()
    check('a third begins with what the last of them left', await third.ev(FIRST), '## In the second')


async def part_nostore(page):
    # A browser that keeps nothing: a store that opens and takes nothing.
    want = 'This browser lets the page keep nothing: the model goes when the page is closed. Save it as a file. Save… Close'
    await A.set_text(page, model('Unkept'))
    await A.compiled(page)
    check('a browser that keeps nothing: said, with the way to save the text', await A.settle(page, NOTES, [want]), [want])
    await A.press(page, '#rtmNotices [data-on-click="rtm:saveFile"]')
    check('  Save… hands the text over', await A.until(page, "window.__saved.length === 1 && window.__saved[0].text === " + json.dumps(model('Unkept'))), True)
    check('  and a run is made as ever', (await A.run(page))[:7], 'Done in')


part_nostore.opens = dict(source="""(() => { const no = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  Storage.prototype.setItem = no; IDBFactory.prototype.open = no; })()""")


async def part_leaving(page):
    # Long work: the browser asks before the page is left. What it is told, without its box.
    asks = "(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()"
    check('a page at rest is left without a question', await page.ev(asks), False)
    await A.set_text(page, '<SETTINGS>\nMODE = batch\nTEND = 1e7\n<SPECIES>\nX 1\nY 1\nA 1 fixed\nB 3 fixed\n<REACTIONS>\n'
                           'A => X, k = 1\n2 X + Y => 3 X, k = 1\nB + X => Y, k = 1\nX => , k = 1\n')
    await A.compiled(page)
    await A.press(page, '#rtmRun')
    await A.need(page, 'RtmUI.busyFor() > 0', 'the run')
    # Ten seconds on, by the page's own clock.
    await page.ev("(() => { const now = Date.now; Date.now = () => now() + 11000; })()")
    check('one in the middle of a long run is asked about', await page.ev(asks), True)
    await A.press(page, '#rtmStop')
    check('  and no more once it is stopped', await page.ev(asks), False)


async def part_phone(page):
    for name in ('One', 'Two'):
        await A.set_text(page, model(name))
        await A.compiled(page)
        await A.run(page)
    await A.set_text(page, model('Two', '0.9'))
    await A.compiled(page)
    within = """(() => { const d = document.querySelector('dialog[open]'), r = d.getBoundingClientRect();
      return [r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, d.scrollWidth <= d.clientWidth,
        [...d.querySelectorAll('button')].every((b) => { const s = b.getBoundingClientRect(); return !s.width || (s.left >= r.left && s.right <= r.right + 0.5); })]; })()"""
    await page.ev("document.querySelector('[data-on-click=\"rtm:versions\"]').click()")
    await A.need(page, OPEN, 'the window of the versions')
    check('on a phone the window of the versions is within the screen, its buttons too', await page.ev(within), [True, True, True])
    await shot(page, 'kept-phone-versions')
    await page.ev("document.getElementById('rtmVersions').close()")
    await page.ev("document.querySelector('#rtmStatus [data-on-click=\"rtm:aboutRun\"], [data-on-click=\"rtm:aboutRun\"]')?.click() ?? RtmUI.openWindow('rtmRunAbout')")
    await A.settle(page, "document.getElementById('rtmRunAbout').open", True)
    check('  and so is About this run', await page.ev(within), [True, True, True])
    await shot(page, 'kept-phone-about')


part_phone.opens = dict(width=390, height=664, mobile=True, theme='light')

main({'charts': part_charts, 'missing': part_missing, 'worker': part_worker, 'inline': part_inline, 'slow': part_slow, 'start': part_start,
      'run': part_run, 'versions': part_versions, 'tabs': part_tabs, 'nostore': part_nostore, 'leaving': part_leaving, 'phone': part_phone})
