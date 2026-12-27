"""Kompartment: verifying the installation, and About Kompartment.

That the problems hold, and that a fault in what solves them is told, is in kompartment/test/verification.js, which
solves them in Node. Here they are solved in the browser, in the worker the page starts for it, and the two windows
(kompartment/src/ui/verifydialog.js, aboutdialog.js) are gone through with real presses and keys:

  - the window opens from the command box, from the foot of the Help tab and from About; Enter verifies; it says which
    problem it is at and fills the outcomes in as they come; the model in the page and its results are left as they were;
  - every problem opens to its equations, its source and what was compared, with the mouse and from the keyboard;
  - what is kept is shown when the window opens again; one that did not hold is named, and its name goes to it; one that
    was left out is not counted; one of another build is out of date; something else in its place is passed over;
  - the record is written as a Word document, a web page and LaTeX, each with every problem in it;
  - each problem opens as a model with nothing wrong in it, and the exact values are on the chart when it has been run;
  - Stop, Escape and a worker that does not start end it, what was known before stands, and what comes late is not heard;
  - About says the build, the last verification and whose work is in the tool; the licences open in it; the citation and
    the details are copied, with nothing in them of what the model says;
  - on a phone, upright and on its side, all of it can be reached and nothing is wider than the window.

The clipboard and the files are the test's own: nothing is read from or written to the ones of the computer it runs on.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import base64
import io
import json
import re
import zipfile
from kompartment_driver import IDLE, NOTICE, RAN, main

WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
SHUT = "!document.querySelector('dialog[open]')"
VERIFYING = "!!document.querySelector('dialog[open] .verify-table')"
ABOUT = "!!document.querySelector('dialog[open] .about-facts')"
VERDICT = "document.querySelector('dialog[open] .jac-verdict')"
STATUS = "document.querySelector('dialog[open] .verify-status').textContent"
MAIN = "document.querySelector('#verify-main')"
FOCUS = "(document.activeElement?.id || document.activeElement?.textContent || document.activeElement?.tagName)"
KEPT = "localStorage.getItem('kompartment.verified.browser')"
#: The rows of the list: the problem, its outcome, its largest difference and what it is let differ.
ROWS = """[...document.querySelectorAll('dialog[open] .verify-row')].map((r) => ({ title: r.querySelector('.verify-press').textContent,
  cells: [...r.querySelectorAll('td')].map((c) => c.textContent), open: r.querySelector('.verify-press').getAttribute('aria-expanded'),
  under: !r.nextElementSibling.hidden && r.nextElementSibling.id === r.querySelector('.verify-press').getAttribute('aria-controls') }))"""
#: The problems as the page has them.
PROBLEMS = "import('/kompartment/src/domain/verification.js').then((m) => m.PROBLEMS.map((p) => ({ id: p.id, title: p.title, forms: p.forms?.().length ?? 0, source: p.source })))"
#: What is wider than its place where it cannot be scrolled to, and what lies beside the window.
WIDER = """(() => { const w = %s, edge = w.getBoundingClientRect();
  return [...w.querySelectorAll('*')].filter((n) => { const b = n.getBoundingClientRect(); if (!b.width || !b.height || n.closest('math, svg, .verify-scroll, pre')) return false;
    return b.left < edge.left - 1 || b.right > edge.right + 1; }).map((n) => (n.className || n.tagName) + ' ' + Math.round(n.getBoundingClientRect().right - edge.right)).slice(0, 6); })()""" % WINDOW
#: What the page would put on the clipboard is kept here instead.
CLIPBOARD = "Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText: async (t) => { window.__copied = t; } }) });"
#: The worker's messages let through until so many of a verification's have come, and the rest kept back; and the workers that were ended.
HELD = """window.__after = null; window.__held = []; window.__ended = 0; window.__workers = [];
{ const W = window.Worker; window.Worker = class extends W {
  constructor(...o) { super(...o); window.__workers.push(this); }
  set onmessage(f) { super.onmessage = (ev) => { if (window.__after !== null && String(ev.data?.type).startsWith('verify') && window.__after-- <= 0) window.__held.push(() => f(ev)); else f(ev); }; }
  terminate() { window.__ended += 1; super.terminate(); } }; }"""


def button(text, where=WINDOW):
    return "[...%s.querySelectorAll('button')].find((b) => !b.hidden && b.getClientRects().length && b.textContent.trim() === %s)" % (where, json.dumps(text))


def press(title):
    """The press of a problem in the list."""
    return "[...document.querySelectorAll('dialog[open] .verify-press')].find((b) => b.textContent === %s)" % json.dumps(title)


def item(label):
    return "[...document.querySelectorAll('.menu-panel .menu-item')].find((b) => b.textContent.trim().startsWith(%s))" % json.dumps(label)


async def verify(page, name='Verify'):
    await page.click(button(name))
    await page.need("!!%s && %s.textContent === 'Verify again'" % (VERDICT, MAIN), 'there is no verdict', 60)


async def verified(browser, prelude='', **more):
    """A window with an outcome in it."""
    page = await browser.open('?model=biosphere.json&theme=light', prelude=CLIPBOARD + prelude, **more)
    await page.command('verify', VERIFYING)
    await verify(page)
    return page


async def whole(browser):
    """From the command box to the verdict, with the keyboard alone."""
    page = await browser.open('?model=biosphere.json&theme=light')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    before = [await page.ev("document.querySelector('#status').textContent"), await page.ev("document.querySelector('#undo')?.disabled ?? null")]
    was = await page.model()
    await page.tab('build')
    problems = await page.ev(PROBLEMS)
    await page.command('verify', VERIFYING)

    rows = await page.ev(ROWS)
    page.check([r['title'] for r in rows] == [p['title'] for p in problems] and len(rows) == 22, 'the problems listed: %r' % [r['title'] for r in rows])
    page.check(all(not any(r['cells']) and r['open'] == 'false' for r in rows), 'an outcome before anything is solved: %r' % rows[:3])
    says = await page.ev(STATUS)
    page.check('whose answers are known without the tool' in says and 'second' in says, 'what is said before: %r' % says)
    page.check(await page.ev(FOCUS) == 'verify-main', 'the keyboard begins on %r' % await page.ev(FOCUS))
    page.check(await page.ev(KEPT) is None, 'an outcome is kept before there is one')

    # What is said on the way, from every change of the window.
    await page.ev("""(() => { window.__said = []; window.__bars = []; window.__solving = new Set();
      const look = () => { const b = document.querySelector('.verify-busy'); if (b && b.textContent !== window.__said.at(-1)) { window.__said.push(b.textContent); window.__bars.push(parseFloat(document.querySelector('.verify-status .jac-bar-fill').style.width)); }
        for (const s of document.querySelectorAll('.verify-solving')) window.__solving.add(s.closest('tr').querySelector('.verify-press').textContent); };
      new MutationObserver(look).observe(document.querySelector('dialog[open]'), { subtree: true, childList: true, characterData: true }); return true; })()""")
    await page.key('Enter')
    await page.need("!!%s" % VERDICT, 'Enter does not verify', 60)
    verdict = await page.ev(VERDICT + '.textContent')
    page.check(verdict.startswith('All 22 problems held.') and await page.ev(VERDICT + ".classList.contains('is-ok')"), 'the verdict: %r' % verdict)
    page.check(re.search(r'Solved by (Chrome|Safari|Firefox) [\d.]+ in [\d.]+ m?s, a moment ago \(', verdict), 'who solved them, and when: %r' % verdict)
    rows = await page.ev(ROWS)
    page.check(all(r['cells'][0] == '✓ held' and r['cells'][2] and r['cells'][3] for r in rows), 'the outcomes: %r' % [r for r in rows if r['cells'][0] != '✓ held'])
    said, bars, solving = await page.ev('window.__said'), await page.ev('window.__bars'), await page.ev('[...window.__solving]')
    at = [int(m[1]) for m in (re.match(r'Solving (\d+) of 22: (.+)$', s) for s in said) if m]
    page.check(len(at) >= 5 and at == sorted(at) and len(set(at)) == len(at), 'how far it has come: %r' % said)
    page.check(bars == sorted(bars) and bars[-1] > 60, 'the bar: %r' % bars)
    page.check(len(solving) >= 5, 'the rows that were said to be solved now: %r' % solving)
    page.check(await page.ev(FOCUS) == 'verify-main' and await page.ev(MAIN + '.textContent') == 'Verify again', 'the keyboard is on %r after it' % await page.ev(FOCUS))
    kept = json.loads(await page.ev(KEPT) or 'null')
    page.check(kept and [p['id'] for p in kept['problems']] == [p['id'] for p in problems] and all(p['held'] for p in kept['problems']), 'what is kept of it')

    await page.key('Escape')
    await page.need(SHUT, 'Escape does not close the window')
    page.check(before == [await page.ev("document.querySelector('#status').textContent"), await page.ev("document.querySelector('#undo')?.disabled ?? null")], 'the run on show is not the one it was')
    page.check(await page.model() == was, 'the model is not the one it was')

    # Opened again it shows the last outcome, with every problem's.
    await page.tab('build')
    await page.command('verify', VERIFYING)
    page.check((await page.ev(VERDICT + '.textContent')).startswith('All 22 problems held.') and not await page.ev("!!document.querySelector('.verify-old')"), 'opened again: %r' % await page.ev(STATUS))
    page.check(all(r['cells'][0] == '✓ held' for r in await page.ev(ROWS)), 'the outcomes, opened again')
    await page.quiet()


async def opened(browser):
    """Every problem opened, with the mouse and from the keyboard."""
    page = await verified(browser)
    for p in await page.ev(PROBLEMS):
        await page.click(press(p['title']))
        await page.need(press(p['title']) + ".getAttribute('aria-expanded') === 'true'", '%s does not open' % p['title'])
        its = await page.ev("""(() => { const d = document.getElementById('verify-%s'), box = d.querySelector('.verify-detail').getBoundingClientRect();
          return { hidden: d.hidden, forms: [...d.querySelectorAll('.verify-detail > .math-eq')].filter((n) => n.querySelector('math') && n.getBoundingClientRect().height > 10).length,
            named: %s.getAttribute('aria-controls') === d.id, wide: [...d.querySelectorAll('.verify-detail > *')].filter((n) => n.getBoundingClientRect().right > box.right + 1).map((n) => n.className),
            lines: d.querySelectorAll('.verify-lines tbody tr').length, empty: [...d.querySelectorAll('.verify-lines tbody td')].filter((c) => !c.textContent.trim()).length,
            text: d.textContent, end: d.querySelector('.verify-end').textContent }; })()""" % (p['id'], press(p['title'])))
        page.check(not its['hidden'] and its['named'] and p['source'] in its['text'] and its['forms'] == p['forms'], '%s: its equations and its source: %d of %d, %r' % (p['id'], its['forms'], p['forms'], its['text'][-200:]))
        page.check(its['lines'] >= 1 and not its['empty'], '%s: %d lines, %d places empty' % (p['id'], its['lines'], its['empty']))
        page.check(not its['wide'], '%s: wider than the window: %r' % (p['id'], its['wide']))
        await page.click(press(p['title']))
        page.check(await page.wait("document.getElementById('verify-%s').hidden" % p['id']), '%s does not close' % p['title'])

    # From the keyboard: the presses are buttons, one after the other.
    first, second = [p['title'] for p in await page.ev(PROBLEMS)][:2]
    await page.ev(press(first) + '.focus()')
    await page.key('Enter')
    page.check(await page.wait("!document.getElementById('verify-decay').hidden") and await page.ev(FOCUS) == first, 'Enter on a problem, and the keyboard on %r' % await page.ev(FOCUS))
    await page.key('Tab')
    page.check(await page.ev(FOCUS) in ('Open as a model', 'What was compared'), 'Tab into it comes to %r' % await page.ev(FOCUS))
    await page.key('Tab')
    page.check(await page.ev(FOCUS) == second, 'and then to %r' % await page.ev(FOCUS))
    await page.key('Escape')
    page.check(await page.wait(SHUT), 'Escape in the list')
    await page.quiet()


async def told(browser):
    """One that did not hold, one left out, one of another build; and something else where the outcome is kept."""
    page = await verified(browser)
    await page.click(button('Close'))
    await page.need(SHUT, 'Close does not close the window')
    await page.ev("""(() => { const o = JSON.parse(%s), of = (id) => o.problems.find((p) => p.id === id);
      const s = of('solvers'); s.held = false; s.lines[2] = { ...s.lines[2], held: false, worst: 0.031 };
      s.lines[4] = { ...s.lines[4], held: false, worst: { number: 'Infinity' }, at: null, got: { number: 'NaN' }, exact: { number: 'NaN' }, points: 0, error: 'Too many steps.' }; s.worst = s.lines[4];
      const r = of('rock'); r.held = null; r.error = 'There is no such path on this engine.'; r.lines = []; r.worst = null;
      o.build = '2026-11-02'; localStorage.setItem('kompartment.verified.browser', JSON.stringify(o)); return true; })()""" % KEPT)
    await page.command('verify', VERIFYING)
    verdict = await page.ev(VERDICT + '.textContent')
    page.check(verdict.startswith('1 of 21 problems did not hold.') and await page.ev(VERDICT + ".classList.contains('is-bad')"), 'the verdict: %r' % verdict)
    page.check('Rely on no result' in verdict and 'One was left out' in verdict, 'what else it says: %r' % verdict)
    page.check('That was build 2026-11-02' in verdict and 'verify again' in verdict, 'one of another build: %r' % verdict)
    rows = {r['title']: r['cells'] for r in await page.ev(ROWS)}
    page.check(sorted(c[0] for c in rows.values() if c[0] != '✓ held') == ['– left out', '✗ did not hold'], 'the outcomes: %r' % [c for c in rows.values() if c[0] != '✓ held'])

    name = next(title for title, c in rows.items() if c[0] == '✗ did not hold')
    await page.click(VERDICT + ".querySelector('.link-btn')")
    page.check(await page.wait("!document.getElementById('verify-solvers').hidden") and await page.ev(FOCUS) == name, 'its name goes to %r' % await page.ev(FOCUS))
    seen = await page.ev("(() => { const l = document.querySelector('.verify-list').getBoundingClientRect(), b = %s.getBoundingClientRect(); return b.top >= l.top && b.bottom <= l.bottom; })()" % press(name))
    page.check(seen, 'and it is not in sight')
    wrong = await page.ev("[...document.querySelectorAll('#verify-solvers .verify-lines .is-wrong')].map((r) => r.textContent)")
    page.check(len(wrong) == 2 and all(w.startswith('✗') for w in wrong) and 'Too many steps.' in wrong[1], 'the lines that did not: %r' % wrong)
    left = next(title for title, c in rows.items() if c[0] == '– left out')
    await page.click(press(left))
    page.check(await page.wait("document.getElementById('verify-rock').textContent.includes('Left out: There is no such path on this engine.')"), 'why it was left out')

    # Done again, all of it is as it should be, and what was open is open.
    await verify(page, 'Verify again')
    verdict = await page.ev(VERDICT + '.textContent')
    page.check(verdict.startswith('All 22 problems held.') and 'That was' not in verdict, 'done again: %r' % verdict)
    page.check(await page.ev("!document.getElementById('verify-solvers').hidden && !document.querySelector('#verify-solvers .is-wrong')"), 'what was open is shut, or as it was')

    for text in ('not an outcome', '{}', '{"problems": 5}', '[]'):
        await page.click(button('Close'))
        await page.need(SHUT, 'Close does not close the window')
        await page.ev("localStorage.setItem('kompartment.verified.browser', %s)" % json.dumps(text))
        await page.command('verify', VERIFYING)
        page.check(await page.ev(MAIN + '.textContent') == 'Verify' and not await page.ev('!!' + VERDICT), 'with %s kept in its place: %r' % (text, await page.ev(STATUS)))
    await page.quiet()


async def record(browser):
    """The record in its three forms, and a dialog for the file that is closed."""
    page = await verified(browser, files=True)
    titles = [p['title'] for p in await page.ev(PROBLEMS)]

    async def saved(label, name):
        await page.click(button('Save the record ▾'))
        await page.click(item(label))
        await page.need("%s.includes(%s)" % (NOTICE, json.dumps(name)), 'nothing is said of the %s' % label)
        page.check((await page.ev(NOTICE)).startswith('The record is written'), 'what is said of the %s: %r' % (label, await page.ev(NOTICE)))
        return base64.b64decode(await page.ev("""(async () => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle(%s)).getFile();
          const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); })()""" % json.dumps(name)))

    word = zipfile.ZipFile(io.BytesIO(await saved('Word document', 'kompartment-verification.docx'))).read('word/document.xml').decode()
    plain = re.sub(r'<[^>]+>', '', word)
    page.check(all(t.replace('&', '&amp;') in plain for t in titles) and 'All 22 problems held.' in plain, 'the Word document lacks %r' % [t for t in titles if t not in plain])
    page.check(word.count('<m:oMath>') >= 20 and word.count('<w:tbl>') >= 23, 'its equations and tables: %d and %d' % (word.count('<m:oMath>'), word.count('<w:tbl>')))
    web = (await saved('Web page', 'kompartment-verification.html')).decode()
    page.check(all(t in web for t in titles) and '<math' in web and web.lstrip().lower().startswith('<!doctype html>'), 'the web page')
    packed = zipfile.ZipFile(io.BytesIO(await saved('LaTeX', 'kompartment-verification.zip')))
    page.check(packed.namelist() == ['kompartment-verification.tex'], 'what is in the LaTeX: %r' % packed.namelist())
    tex = packed.read(packed.namelist()[0]).decode()
    page.check('\\begin{document}' in tex and '\\end{document}' in tex and tex.count('\\begin{equation}') + tex.count('\\begin{equation*}') + tex.count('\\[') >= 20, 'the LaTeX')
    page.check(await page.ev('!!%s && %s' % (VERDICT, VERIFYING)), 'the window is gone, or its verdict')

    asked = await page.ev('window.__files.length')
    await page.ev("(() => { document.querySelector('#flash').hidden = true; window.__next = null; return true; })()")
    await page.click(button('Save the record ▾'))
    await page.click(item('LaTeX'))
    await page.need('window.__files.length === %d' % (asked + 1), 'the dialog for the file was not asked for')
    page.check(not await page.wait(NOTICE + " !== ''", 0.5), 'a dialog that was closed: %r' % await page.ev(NOTICE))
    await page.quiet()


async def as_models(browser):
    """Each problem opened as a model; and one of them run, with the exact values on its chart."""
    page = await browser.open('?model=biosphere.json&theme=light')
    problems = await page.ev(PROBLEMS)
    await page.apply("m.name = 'A model of mine'")
    aside = "[...document.querySelectorAll('#example option')].filter((o) => /^aside:|A model of mine/.test(o.value + o.textContent)).map((o) => o.textContent)"
    for n, p in enumerate(problems):
        await page.command('verify', VERIFYING)
        await page.click(press(p['title']))
        await page.click(button('Open as a model'))
        page.check(await page.wait("document.title.startsWith(%s) && %s" % (json.dumps(p['title']), SHUT)), '%s opens as %r' % (p['title'], await page.ev('document.title')))
        page.check(await page.wait(IDLE) and await page.ev("[...document.querySelectorAll('#error .problem')].map((e) => e.textContent)") == [], '%s has something wrong with it: %r'
                   % (p['id'], await page.ev("document.querySelector('#error').textContent")))
        if n == 0:
            page.check('Run it' in await page.ev(NOTICE), 'what is said of it: %r' % await page.ev(NOTICE))
            page.check(await page.wait("/A model of mine/.test(document.querySelector('#aside-offer:not([hidden])')?.textContent ?? '')"), 'the model that was open is not put aside')
    # A problem as it comes is one press away, and takes no place in the list of what was put aside.
    page.check(len(await page.ev(aside)) == 1, 'put aside after %d problems: %r' % (len(problems), await page.ev(aside)))
    await page.command('verify', VERIFYING)
    chosen = next(p for p in problems if p['id'] == 'growth')
    await page.click(press(chosen['title']))
    await page.click(button('Open as a model'))
    await page.need("document.title.startsWith(%s) && %s" % (json.dumps(chosen['title']), SHUT), 'it does not open')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'it does not run')
    await page.tab('chart')
    legend = "[...document.querySelectorAll('#legend > *')].filter((e) => !e.hidden && e.getClientRects().length).map((e) => e.textContent.trim())"
    page.check(await page.wait("(%s).some((t) => /exact/i.test(t))" % legend), 'the exact values are not on the chart: %r' % await page.ev(legend))
    model = await page.model()
    data = [r for r in model['references'] if r['kind'] == 'data']
    page.check(data and all(len(r['points']) > 10 for r in data), 'its points: %r' % [(r['name'], len(r.get('points', []))) for r in data])
    await page.quiet()


async def stopped(browser):
    """Stop, Escape, and a worker that does not start."""
    page = await verified(browser, prelude=HELD)
    before = await page.ev(KEPT)
    await page.ev("(() => { window.__ended = 0; window.__after = 13; return true; })()")
    await page.click(button('Verify again'))
    # All that is left of it is held back: each problem's beginning and end, and the outcome.
    await page.need("window.__held.length === 45 - 13 && /^Solving 7 of 22/.test(document.querySelector('.verify-busy')?.textContent ?? '')", 'it is not under way')
    page.check(await page.ev(MAIN + '.textContent') == 'Stop' and not await page.ev('!!' + button('Save the record ▾')), 'the buttons while it goes')
    rows = await page.ev(ROWS)
    page.check([r['cells'][0] for r in rows[:8]] == ['✓ held'] * 6 + ['solving…', ''], 'the outcomes on the way: %r' % [r['cells'][0] for r in rows[:8]])
    # From the keyboard, which is then on what it was on; a press of the mouse gives a button none in Safari.
    await page.ev(MAIN + '.focus()')
    await page.key('Enter')
    await page.need(MAIN + ".textContent === 'Verify again'", 'Stop does not stop it')
    said = await page.ev(STATUS)
    page.check(said.startswith('Stopped.') and 'All 22 problems held.' in said, 'what is said: %r' % said)
    page.check(await page.ev('window.__ended') == 1 and await page.ev(FOCUS) == 'verify-main', 'the worker, and the keyboard on %r' % await page.ev(FOCUS))
    # What it had sent already, heard after the press.
    await page.ev("(() => { window.__after = null; for (const f of window.__held.splice(0)) f(); return true; })()")
    page.check(await page.ev(STATUS) == said and await page.ev(KEPT) == before, 'what comes late is heard: %r' % await page.ev(STATUS))

    # Closed while it goes: nothing goes on behind the window, and nothing of it is kept.
    await page.ev("(() => { window.__ended = 0; window.__after = 5; return true; })()")
    await page.click(button('Verify again'))
    await page.need("window.__held.length > 0", 'it is not under way')
    await page.key('Escape')
    await page.need(SHUT, 'Escape does not close the window')
    page.check(await page.wait('window.__ended === 1') and await page.ev(KEPT) == before, 'it goes on behind the window')
    await page.ev("(() => { window.__after = null; for (const f of window.__held.splice(0)) f(); return true; })()")
    await page.command('verify', VERIFYING)
    page.check((await page.ev(STATUS)).startswith('All 22 problems held.'), 'opened after that: %r' % await page.ev(STATUS))

    # A worker that fails: why, and the last outcome under it.
    await page.ev("(() => { window.__after = 0; return true; })()")
    await page.click(button('Verify again'))
    await page.need("window.__held.length > 0", 'it is not under way')
    await page.ev("(() => { window.__workers.at(-1).dispatchEvent(new ErrorEvent('error', { message: 'out of memory' })); return true; })()")
    page.check(await page.wait("%s.startsWith('The problems could not be solved: out of memory.')" % STATUS), 'a worker that fails: %r' % await page.ev(STATUS))
    page.check(await page.ev(MAIN + '.textContent') == 'Verify again', 'and it cannot be tried again')
    await page.ev("(() => { window.__after = null; window.__held = []; return true; })()")
    await verify(page, 'Verify again')
    page.check((await page.ev(STATUS)).startswith('All 22 problems held.'), 'tried again: %r' % await page.ev(STATUS))
    await page.quiet()


async def about(browser):
    """About Kompartment, from the foot of the Help tab."""
    page = await browser.open('?model=biosphere.json&theme=light', prelude=CLIPBOARD)
    model = await page.model()
    await page.tab('help')
    foot = "document.querySelector('.help-foot')"
    await page.need('!!%s' % button('About Kompartment…', foot), 'the Help tab has no way to it')
    build = await page.ev("document.querySelector('.build-stamp').textContent.replace('Build ', '')")
    await page.click(button('About Kompartment…', foot))
    await page.need(ABOUT, 'it opens no window')
    facts = await page.ev("Object.fromEntries([...document.querySelectorAll('.about-facts dt')].map((t) => [t.textContent, t.nextElementSibling.textContent]))")
    page.check(facts['Build'] == build and re.fullmatch(r'\d{4}-\d\d-\d\d', build), 'the build: %r, %r' % (facts, build))
    page.check('Kvot AB' in facts['Licence'] and facts['Verified'].startswith('Not yet in this browser.') and re.match(r'(Chrome|Safari|Firefox) [\d.]+ on \w+', facts['This browser']), 'the facts: %r' % facts)

    await page.click(button('Copy'))
    page.check(await page.wait("window.__copied === 'Kvot AB (%s). Kompartment, build %s [Computer program]. https://kvotab.se/kompartment.html'" % (build[:4], build)), 'the citation: %r' % await page.ev('window.__copied'))
    page.check(await page.wait("%s.trim() === 'Copied the citation.'" % NOTICE), 'what is said of it: %r' % await page.ev(NOTICE))

    # The licences, each opened and shut.
    terms = "[...document.querySelectorAll('.about-modal .link-btn')]"
    count = await page.ev(terms + '.length')
    page.check(count == 5, '%d licences' % count)
    for k in range(count):
        await page.click('%s[%d]' % (terms, k))
        text = "[...document.querySelectorAll('.about-notice')].filter((n) => n.getClientRects().length).map((n) => n.textContent)"
        page.check(await page.wait("(%s).length === 1 && /Permission is hereby granted/.test((%s)[0])" % (text, text)), 'licence %d: %r' % (k, await page.ev(text)))
        page.check(await page.ev('%s[%d].getAttribute("aria-expanded")' % (terms, k)) == 'true' and await page.ev(WIDER) == [], 'licence %d is wider than the window: %r' % (k, await page.ev(WIDER)))
        await page.click('%s[%d]' % (terms, k))
        page.check(await page.wait("(%s).length === 0" % text), 'licence %d does not close' % k)

    # On to the verification, which is what the window says when it is opened again.
    await page.click(button('Verify the installation…'))
    await page.need(VERIFYING + " && !document.querySelector('.about-facts')", 'the verification does not open in its place')
    await verify(page)
    await page.click(button('Close'))
    await page.command('licence', ABOUT)
    says = await page.ev("document.querySelector('.about-verified').textContent")
    page.check(says.strip().startswith('✓ All 22 problems held.') and 'Solved by the browser, a moment ago' in says, 'what it says of it: %r' % says)

    await page.click(button('Copy the details'))
    await page.need("/^Build: /.test(window.__copied)", 'the details are not copied')
    details = await page.ev('window.__copied')
    page.check(all(re.search('^%s: ' % k, details, re.M) for k in ('Build', 'Browser', 'Machine', 'Model', 'Engines', 'Verified')) and 'Verified: All 22 problems held.' in details, 'the details: %r' % details)
    names = [b['name'] for kind in ('compartments', 'transfers', 'expressions', 'parameters') for b in model.get(kind, [])] + [i['name'] for x in model['index_lists'] for i in x['indices']]
    page.check(len(names) > 15 and not [n for n in names if len(n) > 3 and re.search(r'\b%s\b' % re.escape(n), details)], 'something of the model in them: %r' % details)

    # A notice that does not come says so.
    await page.ev("(() => { const f = window.fetch; window.fetch = (u, ...o) => (/LICENSE/.test(String(u)) ? Promise.resolve(new Response('', { status: 404 })) : f(u, ...o)); return true; })()")
    await page.click(terms + '[0]')
    page.check(await page.wait("/Could not read LICENSE: the server answered 404/.test(document.querySelector('.about-notice').textContent)"), 'a notice that is not there')
    await page.key('Escape')
    page.check(await page.wait(SHUT), 'Escape does not close it')

    await page.tab('help')
    await page.click(button('Verify the installation…', foot))
    page.check(await page.wait(VERIFYING), 'the foot of the Help tab does not open the verification')
    await page.quiet()


async def _phone(browser, width, height):
    page = await browser.open('?model=biosphere.json&theme=light', size=(width, height), prelude=CLIPBOARD)
    await page.size(width, height, 2, True)
    await page.ev("(() => { %s.click(); return true; })()" % "document.querySelector('.tab[data-tab=\"help\"]')")
    foot = "document.querySelector('.help-foot')"
    await page.need('!!%s' % button('Verify the installation…', foot), 'the foot of the Help tab')
    page.check(await page.ev(foot + '.getBoundingClientRect().height') < 70, 'the foot of the Help tab is %d high' % await page.ev(foot + '.getBoundingClientRect().height'))
    await page.click(button('Verify the installation…', foot))
    await page.need(VERIFYING, 'the verification does not open')
    await verify(page)
    page.check(await page.ev(WIDER) == [], 'wider than the window: %r' % await page.ev(WIDER))
    page.check(await page.ev("document.querySelector('.verify-row > th').getBoundingClientRect().width / document.querySelector('.verify-list').clientWidth") > 0.4, 'the names of the problems have no room')
    inside = "(() => { const b = %s.getBoundingClientRect(); return b.width > 0 && b.left >= 0 && b.right <= document.documentElement.clientWidth && b.top >= 0 && b.bottom <= document.documentElement.clientHeight; })()"
    for name in ('Save the record ▾', 'Close', 'Verify again'):
        await page.ev("(() => { %s.scrollIntoView({ block: 'nearest' }); return true; })()" % button(name))
        page.check(await page.wait(inside % button(name), 2), '%s is out of reach' % name)
    for title in [p['title'] for p in await page.ev(PROBLEMS) if p['id'] in ('chain-activity', 'rock', 'functions')]:
        await page.click(press(title))
        await page.need(press(title) + ".getAttribute('aria-expanded') === 'true'", '%s does not open' % title)
        page.check(await page.ev(WIDER) == [], '%s, open: wider than the window: %r' % (title, await page.ev(WIDER)))
        cut = "[...document.querySelectorAll('.verify-detail > .math-eq')].filter((n) => n.getClientRects().length && [...n.querySelectorAll('math')].some((m) => m.getBoundingClientRect().right > n.getBoundingClientRect().right + 1)).length"
        page.check(await page.ev(cut) == 0, '%s: an equation goes out of the window' % title)
        await page.click(press(title))
    await page.ev("(() => { %s.scrollIntoView({ block: 'nearest' }); return true; })()" % button('Close'))
    await page.click(button('Close'))
    await page.need(SHUT, 'Close does not close the window')
    await page.click(button('About Kompartment…', foot))
    await page.need(ABOUT, 'About does not open')
    page.check(await page.ev(WIDER) == [], 'About is wider than the window: %r' % await page.ev(WIDER))
    for name in ('Copy the details', 'Close', 'Verify the installation…'):
        await page.ev("(() => { %s.scrollIntoView({ block: 'nearest' }); return true; })()" % button(name))
        page.check(await page.wait(inside % button(name), 2), '%s in About is out of reach' % name)
    page.check(await page.ev('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'the page can be pushed to the side')
    await page.quiet()


async def on_a_phone(browser):
    await _phone(browser, 390, 844)


async def on_its_side(browser):
    await _phone(browser, 844, 390)


main(whole, opened, told, record, as_models, stopped, about, on_a_phone, on_its_side)
