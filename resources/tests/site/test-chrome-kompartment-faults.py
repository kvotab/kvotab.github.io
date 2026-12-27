"""Kompartment: a mistake in the tool itself is said, and so is a file that is no model; neither costs the work at hand.

What is wrong with a model is listed above the tabs. This is about the rest (kompartment/src/ui/faults.js, faultstrip.js,
kompartment/src/domain/modelshape.js). With real presses, on mistakes planted in the page:

  - a mistake raised by the page brings a line above the tabs that says it was the tool; Details… has a report with the
    version, the browser, the last presses and where in the program it was, and no name of the model's; it can be copied
    and saved; × puts the line away, the same mistake again leaves it away and is counted, and another brings it back;
  - an edit that a mistake stops half-way, a block moved as much as one added, can be taken back from that line: the
    model, the diagram and Undo are as before;
    and neither an edit that was finished nor the date a save writes into the model looks like one that was not;
  - put away with the edit still half done, the line stays away for that one and comes back for the next that is cut short;
    Undo takes the half-done edit back, and nothing else with it; and where a step was made on top of it, the line says
    that Undo takes them back together;
  - a run that stops on a mistake of the tool's says so among the problems, with Details… beside it, and the next run
    takes it away; one that ran out of memory says what needs less;
  - a file that is no model, or no JSON, is refused with the place that is wrong, and the open model, its undo steps and
    its draft are as they were; a link of that kind as well;
  - a key the format has not got is among the warnings, with the key that was probably meant;
  - a file with a number missing in a table opens, and says so where it can be mended: in the strip, on the block's card and
    in its settings, whose box shows the gap as one; so does a parameter nobody gave a value, which is not shown as 0; and
    both are quiet once the number is written, and the model runs;
  - a file with a block of every kind and nothing in them but their names, or null in every setting, shows no word of the
    program's own, `undefined` or `NaN`, on any card, in any settings, on any tab;
  - what an engine or an importer says, `3 block(s) -- check them`, is read with the number told and a dash for a dash: in
    the strip, on the diagram, in the tree, on the card, in the settings, where a name is asked for, in what an Ecolego
    project would hold, held and brought, and of a run that could not start;
  - a word that is none of the choices, a solver nobody has or a block that is gone, stands in its list as the file has it
    and is said before a run; the list of problems leads to the setting; and choosing the first of the list is a change;
  - a distribution that nothing can be drawn from is said, in the strip and where it is edited; the window of a probabilistic
    run counts the inputs that keep the model's value, and has nothing to run where all of them do;
  - a locked block holds: against a value typed in its settings, a new name, a deletion that would reach it and a text
    applied in the JSON tab, each with a word of why; steps back over the lock take it along, and the next edit of
    something else puts nothing back; and the switch of the review is no key that nobody reads;
  - on a phone the line is whole and its buttons can be pressed; and nothing else was raised.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import IDLE, META, NOTICE, RAN, main

LINE = "(() => { const b = document.querySelector('#fault-line'); return b.hidden ? null : b.querySelector('.draft-what').textContent; })()"
BUTTON = "[...document.querySelectorAll('#fault-line button')].find((b) => b.textContent === %s)"
BUTTONS = "[...document.querySelectorAll('#fault-line button')].map((b) => b.textContent)"
WINDOW = "document.querySelector('dialog[open]')"
IN_WINDOW = "[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === %s)"
REPORT = "document.querySelector('dialog[open] pre')?.textContent ?? ''"
PROBLEMS = "[...document.querySelectorAll('#error .problem')].map((p) => p.textContent)"
TITLE = "document.querySelector('#title').textContent"
BLOCKS = "document.querySelectorAll('.graph-host .gnode').length"
CAN_UNDO = "!document.querySelector('#undo').disabled"
HEADING = "document.querySelector('#error .problems-head')?.textContent"
STALE = "document.querySelector('.panel[data-active=true] .stale')?.textContent"
ADD = "document.querySelector('.tree-tab[aria-label=\"Add a compartment\"]')"

# Longer than the page takes to look at the model after a mistake it has met before.
LOOKED = 'new Promise((r) => setTimeout(r, 500))'

# What is planted: a mistake where the page is told to make one. `__raise(words)` raises one from nowhere; `__cut = true`
# makes the next edit throw between changing the model and writing the step down, which is where a mistake in the program
# would leave it half done, and `__same()` raises that very mistake with nothing being edited; a draft is written by the same
# call from a timer, and is no edit. `__answer` is what the next run is answered with instead of being solved.
PLANTED = """(() => {
  window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t); } } });
  window.__raise = (words) => { setTimeout(() => { throw new TypeError(words); }); };
  const real = JSON.stringify;
  JSON.stringify = function (value, ...rest) {
    if (value?.compartments && value.simulation) {
      if (window.__cut === 'same' || window.__cut && window.event) { window.__cut = false; throw new TypeError('planted in an edit'); }
    }
    return real.call(JSON, value, ...rest);
  };
  window.__same = () => { window.__cut = 'same'; setTimeout(() => JSON.stringify({ compartments: [], simulation: {} })); };
  const Real = window.Worker;
  window.Worker = class extends Real {
    postMessage(m, ...rest) {
      if (window.__answer && /^(run|re-evaluate)$/.test(m?.type)) {
        const said = { type: 'error', id: m.id, ...window.__answer };
        window.__answer = null;
        setTimeout(() => this.onmessage({ data: said }));
        return;
      }
      super.postMessage(m, ...rest);
    }
  };
})();"""


async def planted(page, *words):
    """The mistakes planted on purpose taken off the list of what the page raised; true where there is nothing else on it."""
    left = [e for e in await page.ev('window.__errors') if not any(w in e for w in words)]
    return page.check(not left, 'the page raised: %s' % left[:3])


async def said(browser):
    page = await browser.open('?model=biosphere.json&theme=light', files=True, prelude=PLANTED)
    page.check(await page.ev(LINE) is None, 'the line is there before anything went wrong')
    await page.click("document.querySelector('.tab[data-tab=\"matrix\"]')")
    await page.ev("window.__raise('planted one'); true")
    await page.need(LINE, 'a mistake in the page is not said')
    line = await page.ev(LINE)
    page.check(line.startswith('Something went wrong in the tool, not in your model. The model is as you left it.'), 'the line says: %s' % line)
    page.check(await page.ev(BUTTONS) == ['Save…', 'Details…', '×'], 'its buttons are %s' % await page.ev(BUTTONS))
    page.check(await page.ev("document.querySelector('#fault-line').getAttribute('role')") == 'alert', 'it is not told to a screen reader')

    await page.click(BUTTON % '"Details…"')
    await page.need(REPORT, 'Details… shows no report')
    report = await page.ev(REPORT)
    for words in ('Kompartment: a fault in the tool', 'Build:', 'Browser:', 'TypeError: planted one', 'Pressed before it', '.tab[matrix]', ' compartments, '):
        page.check(words in report, 'the report does not have %r: %s' % (words, report[:600]))
    names = await page.ev("fetch('examples/biosphere.json').then((r) => r.json()).then((m) => ['compartments', 'transfers', 'parameters', 'expressions']"
                          ".flatMap((k) => m[k]).map((b) => b.name).filter((n) => n.length > 4))")
    page.check(len(names) > 10 and not [n for n in names if n in report], 'names of the model are in the report: %s' % [n for n in names if n in report][:5])
    page.check('kompartment/index.html?model=biosphere.json' in report, 'the report does not say what was open: %s' % report[:300])
    await page.click(IN_WINDOW % '"Copy"')
    await page.need('window.__copied.length', 'Copy copies nothing')
    page.check(await page.ev('window.__copied[0]') == report, 'what is copied is not the report')
    await page.click(IN_WINDOW % '"Save as text…"')
    await page.need('window.__files.length', 'Save as text… asks for no file')
    page.check(await page.ev('window.__files[0]') == 'save kompartment-fault.txt', 'it offers %s' % await page.ev('window.__files[0]'))
    page.check(await page.wait("(async () => { try { return (await window.__read('kompartment-fault.txt')).includes('planted one'); } catch { return false; } })()"), 'the file does not have the report')
    await page.click(IN_WINDOW % '"Close"')
    await page.need('!' + WINDOW, 'the window does not close')

    await page.click(BUTTON % '"Save…"')
    page.check(await page.wait("/Save/.test(%s?.textContent ?? '')" % WINDOW), 'Save… does not open the Save window')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the Save window does not close')
    await page.click("document.querySelector('.fault-shut')")
    page.check(await page.wait(LINE + ' === null'), '× leaves the line there')
    await page.ev("window.__raise('planted one'); true")
    await page.need("window.__errors.length === 2", 'the second was not raised')
    await page.ev(LOOKED)
    page.check(await page.ev(LINE) is None, 'the same mistake again brings the line back')
    await page.ev("window.__raise('Failed to fetch dynamically imported module: https://x/y.js'); true")
    await page.need(LINE, 'another mistake is not said')
    line = await page.ev(LINE)
    page.check('A file the tool needs did not arrive.' in line and 'Load the page again.' in line, 'a file that did not come is not said as that: %s' % line)
    await page.click(BUTTON % '"Details…"')
    await page.need(REPORT, 'Details… shows no report')
    page.check('2 times, the last at' in await page.ev(REPORT), 'the mistake met twice is not counted')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the report does not close with Escape')
    # A rejection nobody took, and what is not the tool's own.
    await page.ev("document.querySelector('.fault-shut').click(); Promise.reject(new DOMException('closed', 'AbortError')); "
                  "dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' })); true")
    await page.ev('new Promise((r) => setTimeout(r, 200))')
    page.check(await page.ev(LINE) is None, 'a dialog closed, or the browser about itself, is said to be a mistake')
    await page.ev("Promise.reject(new TypeError('planted in a promise')); true")
    page.check(await page.wait(LINE), 'a mistake in a promise is not said')
    await planted(page, 'planted', 'Failed to fetch dynamically', 'AbortError', 'ResizeObserver')


async def cut_short(browser):
    page = await browser.open('?model=biosphere.json&theme=light', files=True, prelude=PLANTED)
    before = await page.model()
    await page.tab('build')
    drawn = await page.ev(BLOCKS)
    page.check(not await page.ev(CAN_UNDO), 'there is something to undo in an example just opened')
    await page.ev('window.__cut = true')
    await page.click(ADD)
    await page.need(LINE, 'an edit that a mistake stops is not said')
    line = await page.ev(LINE)
    page.check('The edit under way was not finished.' in line, 'the line says: %s' % line)
    page.check(await page.ev(BUTTONS) == ['Take the edit back', 'Save…', 'Details…', '×'], 'its buttons are %s' % await page.ev(BUTTONS))
    page.check('planted' not in await page.ev(NOTICE), 'the program’s own words are shown: %s' % await page.ev(NOTICE))
    await page.click(BUTTON % '"Take the edit back"')
    page.check(await page.wait("%s.includes('not finished is taken back')" % NOTICE), 'nothing says it was taken back')
    page.check(await page.ev(BUTTONS) == ['Save…', 'Details…', '×'], 'it is offered again: %s' % await page.ev(BUTTONS))
    page.check(await page.ev(BLOCKS) == drawn, 'the diagram draws %s blocks, not %s' % (await page.ev(BLOCKS), drawn))
    # Nor does a block stay where it was let go of, when it is the move that was stopped: it is drawn before it is written down.
    await page.click("document.querySelector('.fault-shut')")
    node = "[...document.querySelectorAll('.graph-host .gnode')].find((n) => n.textContent.includes('Repository'))"
    apart = "(() => { const [a, b] = [%s, [...document.querySelectorAll('.graph-host .gnode')].find((n) => n.textContent.includes('Well'))].map((n) => n.getBoundingClientRect()); return Math.round(a.y - b.y); })()" % node
    stood = await page.ev(apart)
    await page.ev('window.__cut = true')
    await page.drag(node, (0, 120))
    await page.need(BUTTON % '"Take the edit back"', 'a move that a mistake stops is not said')
    page.check(abs(await page.ev(apart) - stood) > 60, 'the block was not moved')
    await page.click(BUTTON % '"Take the edit back"')
    page.check(await page.wait('%s === %d' % (apart, stood)), 'the block is not drawn where it was: %s, not %s' % (await page.ev(apart), stood))
    page.check(not await page.ev(CAN_UNDO), 'half an edit is a step to undo')
    after = await page.model()
    page.check(after == before, 'the model is not as it was before the edit')
    await page.tab('build')
    # The same edit goes through once nothing stops it, is one step, and is no edit cut short.
    await page.click("document.querySelector('.fault-shut')")
    await page.click(ADD)
    await page.need(CAN_UNDO, 'the edit made again is no step')
    page.check(len((await page.model())['compartments']) == len(before['compartments']) + 1, 'the edit made again added no block, or more than one')
    await page.tab('build')
    await page.ev("window.__raise('planted beside an edit'); true")
    await page.need(LINE, 'a mistake after the edit is not said')
    page.check('Take the edit back' not in await page.ev(BUTTONS), 'a finished edit is said not to be')
    # Nor does a save, which writes its date into the model, leave one looking so.
    await page.click("document.querySelector('.fault-shut')")
    await page.ev('document.activeElement?.blur(); true')
    await page.key('s', 4)
    await page.need("%s.startsWith('Saved ')" % NOTICE, 'the model was not saved')
    await page.ev("window.__raise('planted after a save'); true")
    await page.need(LINE, 'a mistake after the save is not said')
    page.check('Take the edit back' not in await page.ev(BUTTONS), 'the date a save writes into the model is taken for an edit not finished')
    await planted(page, 'planted')


async def let_be(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=PLANTED)
    before = await page.model()
    await page.tab('build')
    away = "document.querySelector('.fault-shut')"
    back = BUTTON % '"Take the edit back"'
    names = "[...document.querySelectorAll('.graph-host .gnode')].map((n) => n.textContent)"
    drawn = await page.ev(names)

    async def cut():
        await page.ev('window.__cut = true')
        await page.click(ADD)
        return await page.wait(back)

    page.check(await cut(), 'an edit that a mistake stops is not said')
    await page.click(away)
    await page.need(LINE + ' === null', '× leaves the line there')
    # The same mistake, raised while nothing is edited: the edit left half done is not said anew.
    raised = await page.ev('window.__errors.length')
    await page.ev('window.__same(); true')
    await page.need("window.__errors.length === %d" % (raised + 1), 'the same mistake was not raised')
    await page.ev(LOOKED)
    page.check(await page.ev(LINE) is None, 'the same mistake brings back what was put away: %s' % await page.ev(LINE))
    page.check(await cut(), 'the next edit it stops is not said')
    await page.click(away)
    await page.need(LINE + ' === null', '× leaves the line there')
    # Undo, though there is no step to undo: both were of the kind that never became one.
    page.check(not await page.ev(CAN_UNDO), 'half an edit is a step to undo')
    await page.key('z', 4)
    page.check(await page.wait("%s.includes('not finished is taken back')" % NOTICE), 'Undo does not say what it took back: %s' % await page.ev(NOTICE))
    page.check(await page.ev(names) == drawn, 'the diagram still has what was taken back')
    page.check(await page.model() == before, 'the model is not as it was')
    await page.tab('build')

    # With a step already there, Undo takes the half-done edit and leaves the step; the next one takes that.
    await page.click(ADD)
    await page.need(CAN_UNDO, 'the edit made is no step')
    one = await page.model()
    await page.tab('build')
    page.check(await cut(), 'an edit stopped after a step is not said')
    await page.key('z', 4)
    await page.need("%s.includes('not finished is taken back')" % NOTICE, 'Undo takes the step and not the edit after it')
    line = await page.ev(LINE)
    page.check('not finished' not in line and not await page.ev(back), 'the line still says: %s' % line)
    page.check(await page.model() == one, 'Undo did not leave the step as it was')
    await page.tab('build')

    # A step made on top of a half-done edit has it in it, and the line says so.
    page.check(await cut(), 'an edit stopped after that is not said')
    await page.click(ADD)
    page.check(await page.wait("(%s ?? '').includes('went into the step after it')" % LINE), 'the line says: %s' % await page.ev(LINE))
    page.check(not await page.ev(back), 'what is part of a step is offered to be taken back by itself')
    await page.click(away)
    page.check(await cut(), 'an edit stopped after such a step is not said')
    await page.click(back)
    await page.need(LINE + "?.includes('The model is as you left it')", 'the line does not follow')
    await page.key('z', 4)
    await page.need("%s.startsWith('Undid')" % NOTICE, 'the step is not undone')
    page.check(await page.model() == one, 'Undo does not take the step and the edit in it back together')
    await planted(page, 'planted')


async def runs(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=PLANTED)
    await page.ev("window.__answer = { name: 'TypeError', message: 'planted in the run', stack: 'at solve (https://x/sim-worker.js:7:7)' }; true")
    await page.click("document.querySelector('#run')")
    await page.need("%s.length" % PROBLEMS, 'a run that a mistake stops says nothing')
    problems = await page.ev(PROBLEMS)
    page.check(len(problems) == 1 and 'The calculation stopped on a mistake in the tool, not in the model: planted in the run' in problems[0], 'the problems are %s' % problems)
    page.check(await page.ev(LINE) is None, 'it is said twice, among the problems and in the line')
    await page.click("document.querySelector('#error .problem-details')")
    await page.need(REPORT, 'Details… beside the problem shows no report')
    report = await page.ev(REPORT)
    page.check('TypeError: planted in the run' in report and 'sim-worker.js:7:7' in report, 'the report does not say where in the worker: %s' % report[-400:])
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the report does not close')
    await page.click("document.querySelector('#run')")
    page.check(await page.wait("!%s.length && %s" % (PROBLEMS, RAN)), 'the next run leaves the last one’s problem there')
    await page.ev("window.__answer = { name: 'RangeError', message: 'Array buffer allocation failed', stack: '' }; true")
    await page.click("document.querySelector('#run')")
    await page.need("%s.length" % PROBLEMS, 'a run without memory says nothing')
    problems = await page.ev(PROBLEMS)
    page.check('The browser had no more memory to give.' in problems[0] and 'fewer output times' in problems[0], 'it says: %s' % problems)
    # What is said of a model stays as it is, with no report offered.
    await page.ev("window.__answer = { name: 'BuildError', message: 'planted about a block', stack: '' }; true")
    await page.click("document.querySelector('#run')")
    await page.need("%s.some((p) => p.includes('planted about a block'))" % PROBLEMS, 'a problem with the model is not said')
    page.check(await page.ev("!document.querySelector('#error .problem-details')"), 'a problem with the model has a report of the tool’s')
    await planted(page)


BROKEN = [
    ('{"name": "x", "transfers": 5}', 'bad.json does not have the form of a model: “transfers” is a number, and should be a list.'),
    ('[1, 2]', 'bad.json does not have the form of a model: the file is a list, and should be a model.'),
    ('{"name": "x", "waste_packages": [{"name": "Cans", "entries": {}}]}',
     '“entries” of the set of waste packages Cans is an object in braces, and should be a list'),
    ('{\n "name": "x",\n "compartments": [,]\n}', 'bad.json is not JSON a browser can read: line 3, '),
    ('', 'bad.json is not JSON a browser can read: line 1, '),
]


async def files(browser):
    page = await browser.open('?model=biosphere.json&theme=light', files=True, prelude=PLANTED)
    title = await page.ev(TITLE)
    # Run, and then edited: the chart says that what it shows is of the model as it was.
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the example does not run')
    await page.click(ADD)
    await page.need(CAN_UNDO, 'the edit made is no step')
    mine = await page.model()
    await page.tab('build')
    for k, (text, want) in enumerate(BROKEN):
        # A name each: a file written over while the page still reads it is another kind of refusal.
        name = 'bad%d.json' % k
        await page.ev("window.__write('%s', %s).then(() => { window.__next = '%s'; return true; })" % (name, json.dumps(text), name))
        await page.click("document.querySelector('#open')")
        await page.need("%s.some((p) => p.includes('%s'))" % (PROBLEMS, name), 'a file that is no model says nothing: %s' % text[:40])
        problems = await page.ev(PROBLEMS)
        page.check(want in problems[0].replace(name, 'bad.json') and 'the model that was open is as it was' in problems[0], '%s: it says %s' % (text[:40], problems))
        page.check(await page.ev("!document.querySelector('#error .problem-details')"), 'a file somebody else made is put down to the tool')
    # And one of another kind, with the file it is about beside what is said of it, and not the program's name for the mistake.
    await page.ev("window.__write('bad.zip', 'PK\\u0003\\u0004 and nothing more').then(() => { window.__next = 'bad.zip'; return true; })")
    await page.click("document.querySelector('#open')")
    page.check(await page.wait("%s[0]?.[1] === 'bad.zip'" % ROWS), 'beside what is said of an archive that is none stands: %s' % await page.ev(ROWS))
    page.check(await page.ev("%s.length === 1 && /ZIP archive.* the model that was open is as it was\\.Dismiss$/.test(%s[0].at(-1))" % (ROWS, ROWS)), 'it says %s' % await page.ev(ROWS))
    # It is no run's, neither over the list nor over the results, which are out of date for the edit; and it can be put away.
    page.check(await page.ev(HEADING) == '1 problem', 'over it stands: %s' % await page.ev(HEADING))
    await page.tab('chart')
    await page.need(STALE, 'the chart does not say that its results are out of date')
    page.check('failed' not in await page.ev(STALE), 'over the results stands: %s' % await page.ev(STALE))
    await page.ev("document.querySelector('#error .problem-away').focus(); true")
    await page.key('Enter')
    page.check(await page.wait("document.querySelector('#error').hidden"), 'Dismiss leaves it there')
    page.check(await page.ev("document.activeElement?.matches('.tab[data-tab=chart]')"), 'the keyboard is lost with it: %s' % await page.ev("document.activeElement?.outerHTML.slice(0, 80)"))
    page.check(await page.ev(TITLE) == title, 'the model in the page is %s' % await page.ev(TITLE))
    page.check(await page.ev("document.querySelector('#aside-offer').hidden"), 'the open model is put aside for a file that did not open')
    page.check(await page.model() == mine, 'the open model was changed by files that did not open')
    await page.tab('build')
    await page.click("document.querySelector('#undo')")
    page.check(await page.wait('!(%s)' % CAN_UNDO), 'the open model’s undo steps are gone')
    # And one that has it opens after them all, with nothing left of the last refusal.
    good = {'name': 'Mended', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'solver': 'ndf', 'rtol': 1e-3, 'abstol': 1e-3},
            'compartments': [{'name': 'A', 'intial': '5'}, {'name': 'B'}], 'transfers': [{'name': 'T', 'from': 'A', 'to': 'B', 'rate': '0.1'}], 'colour_of_the_sky': 1}
    await page.ev("window.__write('good.json', %s).then(() => { window.__next = 'good.json'; return true; })" % json.dumps(json.dumps(good)))
    await page.click("document.querySelector('#open')")
    page.check(await page.wait("%s === 'Mended'" % TITLE), 'the file with the form of a model does not open')
    # A key the format has not got, among the warnings.
    page.check(await page.wait("!%s.some((p) => p.includes('form of a model'))" % PROBLEMS), 'the refusal of the last file is still there')
    await page.need("document.querySelector('#error')?.textContent.includes('warning')", 'no warning is listed for a key nobody reads')
    await page.ev("document.querySelector('#error details:not([open]) summary')?.click(); true")
    text = await page.ev("document.querySelector('#error').textContent")
    page.check('“intial” is not a key a compartment can have, so it is not read. Is it “initial” that is meant?' in text, 'the misspelt key is not named: %s' % text[:400])
    page.check('“colour_of_the_sky” is not a key the model can have, so it is not read.' in text, 'the key nobody knows is not named: %s' % text[:400])
    await planted(page)

    # The JSON tab says the same as it is typed, and Apply waits.
    await page.tab('model')
    await page.ev("(() => { const b = document.querySelector('#json'); b.value = '{\"compartments\": [], \"transfers\": 5}'; b.dispatchEvent(new Event('input', { bubbles: true })); return true; })()")
    page.check(await page.wait("document.querySelector('#json-check').textContent.includes('“transfers” is a number, and should be a list')"),
               'the JSON tab says: %s' % await page.ev("document.querySelector('#json-check').textContent"))
    page.check(await page.ev("document.querySelector('#apply').disabled"), 'Apply takes a text that is no model')


# A table with a number missing, one written as its xs beside its ys, and a parameter nobody gave a value.
GAPS = {'name': 'With gaps', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9},
        'parameters': [{'name': 'share', 'index_lists': [], 'unit': 'kg'}],
        'lookups': [{'name': 'Holed', 'index_lists': [], 'points': [[0, 1], [5, None], [10, 3]]},
                    {'name': 'Beside', 'index_lists': [], 'points': [[0, 5, 10], [1, 2, 4]]}],
        'compartments': [{'name': 'A', 'index_lists': [], 'initial': '5'}, {'name': 'B', 'index_lists': [], 'initial': '0'}],
        'transfers': [{'name': 'T', 'index_lists': [], 'from': 'A', 'to': 'B', 'rate': '0.1 * Holed * Beside * share'}]}
ROWS = "[...document.querySelectorAll('#error .problem')].map((p) => [p.classList.contains('is-warning'), ...[...p.children].map((c) => c.textContent)])"
IN_ROW = "[...document.querySelectorAll('#error .problem-where')].find((b) => b.textContent === '%s')"
IN_TREE = "[...document.querySelectorAll('#blocklist .tsub')].map((s) => [s.parentNode.dataset.key ?? '', s.textContent]).filter(([k]) => /(share|Holed|Beside)$/.test(k)).map(([, s]) => s).sort()"
TABLE = "(() => { const [box, says] = ['.lk-text', '.lk-status'].map((c) => document.querySelector('dialog[open] ' + c)); return box && [box.value, says.textContent, says.classList.contains('is-error')]; })()"
AT_THE_TOP = "[...document.querySelectorAll('dialog[open] .settings-problem')].map((p) => p.textContent)"


async def gaps(browser):
    page = await browser.open('', files=True, prelude=PLANTED)
    await page.ev("window.__write('gaps.json', %s).then(() => { window.__next = 'gaps.json'; return true; })" % json.dumps(json.dumps(GAPS)))
    await page.click("document.querySelector('#open')")
    await page.need("%s === 'With gaps'" % TITLE, 'a file with a gap in a table does not open')
    await page.need("%s.length > 1" % ROWS, 'nothing is said of what is missing')
    holed = [False, 'Holed', 'settings', 'Lookup point 2 is (5, nothing); both parts must be numbers']
    share = [True, 'share', 'value', 'Has no value, so a run takes it as 0. Write one, or 0 if that is what is meant.']
    page.check(await page.ev(ROWS) == [holed, share], 'the strip says: %s' % await page.ev(ROWS))
    page.check(await page.ev(IN_TREE) == ['3 points, 0 to 10', '3 points, 0 to 10', 'no value'], 'the tree says: %s' % await page.ev(IN_TREE))

    async def settings(name):
        """The settings of the block of a row of the strip, by the way there from the strip; what its card says."""
        await page.click(IN_ROW % name)
        await page.need("document.querySelector('#info .info-name')?.textContent === '%s'" % name, 'the card is not the one of %s' % name)
        card = await page.ev("document.querySelector('#info').textContent")
        await page.click("[...document.querySelectorAll('#info button')].find((b) => b.textContent === 'Edit…')")
        await page.need(WINDOW, 'the settings of %s do not open' % name)
        return card

    # The table: a gap where the gap is, said at once, and gone with the number that was missing.
    card = await settings('Holed')
    page.check('settings: Lookup point 2 is (5, nothing)' in card, 'the card of the table says: %s' % card)
    page.check(await page.ev(TABLE) == ['0, 1\n5,\n10, 3', 'Line 2 has 1 value; each line needs an x and a y, as "0, 1".', True],
               'the table’s settings show: %s' % await page.ev(TABLE))
    page.check(await page.ev(AT_THE_TOP) == ['settings: ' + holed[3]], 'the top of its settings says: %s' % await page.ev(AT_THE_TOP))
    await page.click("document.querySelector('dialog[open] .lk-text')")
    await page.key('a', META)
    await page.type('0, 1\n5, 2\n10, 3')
    await page.key('Tab')
    page.check(await page.wait("JSON.stringify(%s) === %s" % (ROWS, json.dumps(json.dumps([share], ensure_ascii=False, separators=(',', ':')), ensure_ascii=False))),
               'with the number written the strip says: %s' % await page.ev(ROWS))
    page.check(await page.ev(AT_THE_TOP) == [] and await page.ev(TABLE + "[1]") == '3 points', 'its settings say: %s, %s' % (await page.ev(AT_THE_TOP), await page.ev(TABLE)))
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the settings do not close')

    # The parameter: shown as one with no value, until it has one.
    card = await settings('share')
    page.check('no value' in card and 'Value0' not in card, 'the card of the parameter says: %s' % card)
    box = "[...document.querySelectorAll('dialog[open] input')].find((i) => i.labels[0]?.textContent === 'Value')"
    page.check(await page.ev(box + "?.value") == '', 'its box shows %s' % await page.ev(box + "?.value"))
    await page.click(box)
    await page.type('0.5')
    await page.key('Tab')
    page.check(await page.wait("document.querySelector('#error').hidden"), 'with a value written the strip says: %s' % await page.ev(ROWS))
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the settings do not close')
    page.check(await page.ev(IN_TREE) == ['0.5', '3 points, 0 to 10', '3 points, 0 to 10'], 'the tree says: %s' % await page.ev(IN_TREE))

    # What was written is what is in the model, the table that had its xs beside its ys is points, and it runs.
    model = await page.model()
    page.check([t['points'] for t in model['lookups']] == [[[0, 1], [5, 2], [10, 3]], [[0, 1], [5, 2], [10, 4]]], 'the tables are %s' % [t['points'] for t in model['lookups']])
    page.check(float(model['parameters'][0]['value']) == 0.5, 'the parameter is %s' % model['parameters'][0])
    await page.click("document.querySelector('#run')")
    page.check(await page.wait("document.querySelector('#error').hidden && %s" % RAN), 'it does not run: %s' % await page.where())
    await planted(page)


# What a block of each kind may leave out, all of it left out; the simulation has its span and no more.
MAY = {'compartments': 'initial dydt unit comment', 'expressions': 'equation unit comment', 'parameters': 'value unit comment', 'lookups': 'points unit interpolation argument',
       'index_reductions': 'target operation', 'block_reductions': 'targets operation', 'min_maxes': 'target operation', 'running_means': 'target window',
       'snapshots': 'target trigger', 'delays': 'target delay', 'triggers': 'first second direction', 'farfields': 'from to method n_f n_m tw pe', 'waste_packages': 'to packages failure',
       'events': 'timing actions rate at', 'functions': 'parameters equation', 'transfers': 'rate multiply_by_donor', 'inflows': 'rate'}
# Words of the program's own in anything the page shows: its text, its boxes, its tooltips and what a screen reader is told.
OWN_WORDS = r"""(() => { const bad = /\bundefined\b|\bnull\b|\bNaN\b|\[object |\bInfinity\b/, out = new Set();
  const see = (what, s) => { const m = bad.exec(s ?? ''); if (m) out.add(what + ': …' + s.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') + '…'); };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement.closest('script, style, template, #panel-code, #panel-model')) see(n.parentElement.className?.baseVal ?? n.parentElement.className, n.data);
  for (const e of document.querySelectorAll('input, textarea:not(#json), select')) { see('the box ' + (e.labels?.[0]?.textContent ?? e.getAttribute('aria-label') ?? e.className), e.value); see('in the box', e.placeholder); }
  for (const e of document.querySelectorAll('[title], [aria-label]')) { see('tooltip', e.getAttribute('title')); see('name', e.getAttribute('aria-label')); }
  return [...out]; })()"""


async def bare(browser, gap=Ellipsis):
    blocks = {}
    for kind, keys in MAY.items():
        blocks[kind] = [dict({'name': 'X_' + kind, 'index_lists': []}, **({} if gap is Ellipsis else {key: gap for key in keys.split()}))]
    blocks['transfers'][0].update({'from': 'A', 'to': 'B'})
    blocks['inflows'][0]['to'] = 'B'
    blocks['compartments'] += [{'name': n, 'index_lists': [], 'initial': '1'} for n in 'AB']
    page = await browser.open('', files=True, prelude=PLANTED)
    text = json.dumps(dict(blocks, name='Bare', nuclides=['Cs-137'], simulation={'start_time': 0, 'end_time': 10}))
    await page.ev("window.__write('bare.json', %s).then(() => { window.__next = 'bare.json'; return true; })" % json.dumps(text))
    await page.click("document.querySelector('#open')")
    await page.need("%s === 'Bare'" % TITLE, 'a file that leaves out what it may does not open')
    await page.need('%s.length' % ROWS, 'nothing is said of what is missing')
    page.check(not [r for r in await page.ev(ROWS) if 'olerance' in str(r) or 'utput points' in str(r)], 'settings a run has defaults for are asked for: %s' % await page.ev(ROWS))
    boxes = await page.ev("['end_time', 'output_points', 'rtol', 'abstol'].map((k) => document.querySelector(`[data-sim=${k}]`)?.value)")
    page.check(boxes == ['10', '250', '0.001', '0.000001'], 'the panel does not show what a run takes for them: %s' % boxes)
    own = {}

    async def read(where):
        for words in await page.ev(OWN_WORDS):
            own.setdefault(words, where)

    await read('the page as it opened')
    rows = await page.ev("[...document.querySelectorAll('#blocklist .trow-block')].map((r) => r.dataset.key)")
    page.check(len(rows) == len(MAY) + 2, 'the tree has %d of the %d blocks' % (len(rows), len(MAY) + 2))
    for key in rows:
        await page.click("[...document.querySelectorAll('#blocklist .trow-block')].find((r) => r.dataset.key === '%s')" % key)
        await page.need("document.querySelector('#info .info-name')?.textContent === '%s'" % key.split(':')[1], 'no card for %s' % key)
        await read('the card of ' + key)
        await page.click("[...document.querySelectorAll('#info button')].find((b) => b.textContent === 'Edit…')")
        await page.need(WINDOW, 'the settings of %s do not open' % key)
        await page.ev("document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }); true")
        await read('the settings of ' + key)
        await page.key('Escape')
        await page.need('!' + WINDOW, 'the settings of %s do not close' % key)
    for tab in ('matrix', 'inputs', 'chart', 'table', 'app'):
        await page.tab(tab)
        await read('the tab ' + tab)
    page.check(not own, 'words of the program’s own: %s' % json.dumps(own, ensure_ascii=False))
    await planted(page)


async def nulls(browser):
    await bare(browser, None)


# A word that is none of the choices, in each of the kinds of list there are.
ODD = {'name': 'Odd words', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-3, 'abstol': 1e-6,
                                           'solver': 'nosuch', 'time_unit': 'week', 'max_order': 9},
       'lookups': [{'name': 'K', 'index_lists': [], 'points': [[0, 1], [10, 2]], 'interpolation': 'smooth'}],
       'compartments': [{'name': 'A', 'index_lists': [], 'initial': '5'}, {'name': 'B', 'index_lists': [], 'initial': '0'}],
       'transfers': [{'name': 'T', 'index_lists': [], 'from': 'Gone', 'to': 'B', 'rate': '0.1 * K'}]}
SET = "[...document.querySelectorAll('#sb-top select[data-sim]')].filter((s) => ['time_unit', 'solver', 'max_order'].includes(s.dataset.sim)).map((s) => [s.dataset.sim, s.selectedOptions[0].textContent, s.classList.contains('is-invalid')])"
IN_LIST = "[...document.querySelectorAll('dialog[open] select')].find((s) => s.labels[0]?.textContent === '%s')"


# Two faults in the engines' own words: one that counts, and one with a dash.
TOLD = {'name': 'Told', 'simulation': GAPS['simulation'], 'index_lists': [{'name': 'Layer', 'indices': ['top', 'low']}],
        'parameters': [{'name': 'none', 'index_lists': [], 'value': 0}], 'expressions': [{'name': 'Twice', 'index_lists': [], 'equation': 'exp(1, 2)'}],
        'compartments': [{'name': 'A', 'index_lists': ['Layer'], 'initial': '5'}, {'name': 'B', 'index_lists': ['Layer'], 'initial': '0'}],
        'transfers': [{'name': 'T', 'index_lists': ['Layer'], 'from': 'A', 'to': 'B', 'rate': '0.1',
                       'entries': [{'index': {'Layer': 'top'}, 'rate': '0.2', 'multiply_by_donor': False}]}]}
# Anything the page says as a program writes it: in its text, its tooltips and what a screen reader is told.
AS_WRITTEN = r"""(() => { const bad = /[a-z]\(s\)|(?<!\S)--(?!\S)/, out = new Set();
  const see = (what, s) => { const m = bad.exec(s ?? ''); if (m) out.add(what + ': …' + s.slice(Math.max(0, m.index - 40), m.index + 20).replace(/\s+/g, ' ') + '…'); };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement.closest('script, style, template, #panel-code, #panel-model')) see(n.parentElement.className?.baseVal ?? n.parentElement.className, n.data);
  for (const e of document.querySelectorAll('[title], [aria-label], [placeholder]')) for (const k of ['title', 'aria-label', 'placeholder']) see(k, e.getAttribute(k));
  return [...out]; })()"""
MARKS = "[...document.querySelectorAll('#blocklist .tmark'), ...document.querySelectorAll('.graph-host .gnode-problem title, .graph-host .gedge-problem')].map((m) => m.title || m.textContent)"


async def as_read(browser):
    page = await browser.open('', files=True, prelude=PLANTED)

    async def opened(name, title):
        await page.ev("window.__next = %s; true" % json.dumps(name))
        await page.click("document.querySelector('#open')")
        await page.need("%s === %s" % (TITLE, json.dumps(title)), '%s does not open' % name)

    async def none_as_written(where):
        page.check(await page.ev(AS_WRITTEN) == [], '%s, the page says: %s' % (where, await page.ev(AS_WRITTEN)))

    async def told(name, what, words):
        """What is wrong with a block, wherever it is said, and its settings open."""
        await page.need("%s.length > 0" % ROWS, 'nothing is said of %s' % name)
        says = '%s: %s' % (what, words)
        page.check(await page.ev(ROWS) == [[False, name, what, words]], 'the strip says: %s' % await page.ev(ROWS))
        page.check(await page.ev(MARKS) == [says, says], 'the marks in the tree and on the diagram say: %s' % await page.ev(MARKS))
        await page.click(IN_ROW % name)
        await page.need("document.querySelector('#info .info-name')?.textContent === '%s'" % name, 'the card is not the one of %s' % name)
        page.check(says in await page.ev("document.querySelector('#info').textContent"), 'its card says: %s' % await page.ev("document.querySelector('#info').textContent"))
        await page.click("[...document.querySelectorAll('#info button')].find((b) => b.textContent === 'Edit…')")
        await page.need(WINDOW, 'the settings of %s do not open' % name)
        page.check(await page.ev(AT_THE_TOP) == [says], 'the top of its settings says: %s' % await page.ev(AT_THE_TOP))
        await none_as_written('at %s' % name)

    await page.ev("window.__write('told.json', %s)" % json.dumps(json.dumps(TOLD)))
    await opened('told.json', 'Told')
    await told('Twice', 'equation', "Function 'exp' takes 1 argument, got 2 (at character 1)")
    page.check(await page.ev("[...document.querySelectorAll('dialog[open] .insp-error')].map((e) => e.textContent)") == ["Function 'exp' takes 1 argument, got 2 (at character 1)"],
               'under the equation stands: %s' % await page.ev("[...document.querySelectorAll('dialog[open] .insp-error')].map((e) => e.textContent)"))
    await page.click("document.querySelector('dialog[open] .eq-field')")
    await page.key('a', META)
    await page.type('1')
    await page.key('Tab')
    await page.need("!%s.some((r) => r.includes('Twice'))" % ROWS, 'the equation written is not taken')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the settings do not close')
    await told('T', 'settings', 'It multiplies its rate by the donor, and top says otherwise. That is one setting for the whole transfer — it makes the rate a coefficient or a flux, '
               'and gives it its unit — so a model that needs both has two transfers between the same compartments: one by the donor and one an absolute flux, each with a zero rate where the other applies.')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the settings do not close')

    # A name refused where it is asked for.
    await page.click("document.querySelector('#blocklist [data-key$=Twice]')", button='right')
    await page.click("[...document.querySelectorAll('.menu-item')].find((b) => b.textContent.startsWith('Move into'))")
    await page.click("[...document.querySelectorAll('.menu-item')].find((b) => b.textContent.startsWith('a new sub-system'))")
    await page.need(WINDOW, 'no name is asked for')
    await page.key('a', META)
    await page.type('a.b')
    await page.key('Enter')
    page.check(await page.wait("document.querySelector('dialog[open] .ask-why')?.textContent.endsWith('and no dots — this makes one level, not a path)')"),
               'the name is refused with: %s' % await page.ev("document.querySelector('dialog[open] .ask-why')?.textContent"))
    await none_as_written('where a name is asked for')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the question does not close')

    # A run that cannot start, with everything else mended.
    await page.apply("delete m.transfers[0].entries; m.compartments[0].initial = '5 / none'")
    await page.need("document.querySelector('#error').hidden", 'the model is not mended')
    await page.click("document.querySelector('#run')")
    await page.need("%s.length > 0" % ROWS, 'nothing is said of a run that cannot start')
    page.check('works out to Infinity — most often a division by a parameter that is zero' in json.dumps(await page.ev(ROWS), ensure_ascii=False), 'a run that cannot start says: %s' % await page.ev(ROWS))
    await none_as_written('after the run')

    # What an Ecolego project would hold of it, held, and brought when it was opened again.
    await page.command('save or export', WINDOW)
    await page.ev("(() => { const s = [...document.querySelectorAll('dialog[open] select')].find((s) => [...s.options].some((o) => o.value === 'eco')); s.value = 'eco'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    page.check(await page.wait("document.querySelector('dialog[open] .ir-counts')?.textContent.startsWith('The project would hold 2 compartments, 1 transfer, 1 parameter, 1 expression, ')"),
               'the Save window says: %s' % await page.ev("document.querySelector('dialog[open] .save-eco')?.textContent"))
    await none_as_written('before an Ecolego project is written')
    await page.click("document.querySelector('dialog[open] .primary')")
    page.check(await page.wait("document.querySelector('#import-report .ir-counts')?.textContent.startsWith('Exported 2 compartments, 1 transfer, 1 parameter, 1 expression, ')"),
               'once it is written the page says: %s' % await page.ev("document.querySelector('#import-report').textContent"))
    await none_as_written('once an Ecolego project is written')
    name = [f.split(' ', 1)[1] for f in await page.ev('window.__files') if f.startswith('save')][-1]
    await page.ev("window.__next = %s; true" % json.dumps(name))
    await page.click("document.querySelector('#open')")
    page.check(await page.wait("document.querySelector('#import-report .ir-counts')?.textContent.startsWith('Imported 2 compartments, 1 transfer, 1 parameter, 1 expression, ')"),
               'once it is opened again the page says: %s' % await page.ev("document.querySelector('#import-report').textContent"))
    await none_as_written('once it is opened again')
    await planted(page)


async def odd(browser):
    page = await browser.open('', files=True, prelude=PLANTED)
    await page.ev("window.__write('odd.json', %s).then(() => { window.__next = 'odd.json'; return true; })" % json.dumps(json.dumps(ODD)))
    await page.click("document.querySelector('#open')")
    await page.need("%s === 'Odd words'" % TITLE, 'a file with odd words in it does not open')
    await page.need('%s.length' % ROWS, 'nothing is said of them')
    page.check(await page.ev(ROWS) == [[False, 'Time unit', '', "'week' is not a time unit (second, minute, hour, day, year)"],
                                       [False, 'Solver', '', "'nosuch' is not a solver this version has: choose another"],
                                       [False, 'Maximum order', '', 'Maximum order must be a whole number from 1 to 5']], 'the strip says: %s' % await page.ev(ROWS))
    page.check(await page.ev(SET) == [['time_unit', 'week', True], ['solver', 'nosuch', True], ['max_order', '9', True]], 'the panel shows: %s' % await page.ev(SET))

    async def choose(sel, value):
        await page.ev("(() => { const s = %s; s.focus(); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % (sel, json.dumps(value)))

    # From the strip to the setting, in the fold as well, and the first of its choices is a choice like any other.
    for what, key, first, left in (('Solver', 'solver', 'ndf', 2), ('Maximum order', 'max_order', '', 1), ('Time unit', 'time_unit', 'year', 0)):
        await page.click(IN_ROW % what)
        field = "document.querySelector('#sb-top select[data-sim=%s]')" % key
        page.check(await page.wait("document.activeElement === %s && %s.checkVisibility()" % (field, field)), 'the strip does not lead to %s: %s' % (what, await page.ev('document.activeElement.outerHTML.slice(0, 80)')))
        page.check(await page.ev("%s.options[1].value" % field) == first, 'the first choice of %s is %s' % (what, await page.ev("%s.options[1].value" % field)))
        await choose(field, first)
        page.check(await page.wait("%s.filter(([, , where]) => where === '').length === %d && !%s.classList.contains('is-invalid')" % (ROWS, left, field)), '%s chosen for %s, and the strip says: %s' % (first or 'auto', what, await page.ev(ROWS)))

    # The blocks: what the file has is what the list shows, and what there is to choose is beside it.
    for name, label, odd_one, value, said in (('T', 'From', 'Gone', 'A', "Unknown source compartment 'Gone'"), ('K', 'Interpolation', 'smooth', 'linear', "'smooth' is not an interpolation rule")):
        page.check(await page.wait("%s.some((r) => r[1] === '%s' && r[3].startsWith(%s))" % (ROWS, name, json.dumps(said))), 'of %s the strip says: %s' % (name, await page.ev(ROWS)))
        await page.click(IN_ROW % name)
        await page.need("document.querySelector('#info .info-name')?.textContent === '%s'" % name, 'the card is not the one of %s' % name)
        await page.click("[...document.querySelectorAll('#info button')].find((b) => b.textContent === 'Edit…')")
        await page.need(WINDOW, 'the settings of %s do not open' % name)
        page.check(await page.ev("%s.selectedOptions[0].textContent" % (IN_LIST % label)) == odd_one, '%s of %s shows %s' % (label, name, await page.ev("%s.selectedOptions[0].textContent" % (IN_LIST % label))))
        await choose(IN_LIST % label, value)
        page.check(await page.wait("![...%s.options].some((o) => o.value === '%s')" % (IN_LIST % label, odd_one)), 'the word that was there is still among the choices of %s' % label)
        await page.key('Escape')
        await page.need('!' + WINDOW, 'the settings of %s do not close' % name)
    model = await page.model()
    page.check([model['simulation'][k] for k in ('solver', 'time_unit')] + [model['transfers'][0]['from'], model['lookups'][0]['interpolation']] == ['ndf', 'year', 'A', 'linear'], 'the model is %s' % model)
    await page.tab('build')
    await page.click("document.querySelector('#run')")
    page.check(await page.wait("document.querySelector('#error').hidden && %s" % RAN), 'it does not run: %s' % await page.where())
    await planted(page)


# A distribution there is not, one with no numbers in it, one that can be drawn from, and a scenario the model has not got.
DRAWN = {'name': 'Drawn', 'scenario': 'Dry', 'simulation': dict(ODD['simulation'], solver='ndf', time_unit='year', max_order=5),
         'index_lists': [{'name': 'Climate', 'for_scenarios': True, 'indices': [{'name': 'Wet'}, {'name': 'Cold'}]}],
         'compartments': [{'name': 'A', 'index_lists': [], 'initial': '5'}],
         'transfers': [{'name': 'T', 'index_lists': [], 'from': 'A', 'to': None, 'rate': 'a + b + c'}],
         'parameters': [{'name': 'a', 'index_lists': [], 'value': 2, 'pdf': {'kind': 'unif', 'params': {'min': 1, 'max': 3}}},
                        {'name': 'b', 'index_lists': [], 'value': 1, 'pdf': {'kind': 'weibull', 'params': {'a': 1}}},
                        {'name': 'c', 'index_lists': [], 'value': 1, 'pdf': {'kind': 'norm', 'params': {}}}]}
SCENARIO = "document.querySelector('#sb-top select[data-sim=scenario]')"
OF_B = "document.querySelector('dialog[open] .insp-pdf')"


async def drawn(browser):
    page = await browser.open('', files=True, prelude=PLANTED)
    await page.ev("window.__write('drawn.json', %s).then(() => { window.__next = 'drawn.json'; return true; })" % json.dumps(json.dumps(DRAWN)))
    await page.click("document.querySelector('#open')")
    await page.need("%s === 'Drawn'" % TITLE, 'a file with a distribution there is not does not open')
    await page.need('%s.length' % ROWS, 'nothing is said of it')
    page.check(await page.ev(ROWS) == [[True, 'b', 'distribution', "Is not sampled: a probabilistic run keeps the model's value, because 'weibull' is not a kind of distribution."],
                                       [True, 'Scenario', '', "The model has no scenario called 'Dry', so a run uses the first it has, 'Wet'."]], 'the strip says: %s' % await page.ev(ROWS))

    # The scenario: the list has the file's word, the strip leads to it, and the one a run takes is a choice like any other.
    page.check(await page.ev("%s.selectedOptions[0].textContent" % SCENARIO) == 'Dry', 'the list shows %s' % await page.ev("%s.selectedOptions[0].textContent" % SCENARIO))
    await page.click(IN_ROW % 'Scenario')
    page.check(await page.wait('document.activeElement === %s' % SCENARIO), 'the strip does not lead to the scenario: %s' % await page.ev('document.activeElement.outerHTML.slice(0, 80)'))
    await page.ev("(() => { const s = %s; s.value = 'Wet'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % SCENARIO)
    page.check(await page.wait("%s.length === 1 && ![...%s.options].some((o) => o.value === 'Dry')" % (ROWS, SCENARIO)), 'Wet chosen, and the strip says: %s' % await page.ev(ROWS))

    async def asked():
        await page.click("document.querySelector('#analyse')")
        await page.click("[...document.querySelectorAll('.menu-panel .menu-item')].find((b) => b.textContent.trim().startsWith('Probabilistic…'))")
        await page.need("document.querySelector('dialog[open] .prob-summary')", 'the window of a probabilistic run does not open')
        said = await page.ev("[document.querySelector('dialog[open] .prob-summary p').textContent, document.querySelector('dialog[open] .prob-undrawn')?.textContent ?? null,"
                             " document.querySelector('dialog[open] .prob-warn')?.textContent ?? null, %s.disabled]" % (IN_WINDOW % '"Run"'))
        return said

    both = '1 value has a distribution that is not filled in, and nothing can be drawn for b, as the list of problems says: they keep the model’s value in every realisation.'
    said = await asked()
    page.check(said == ['1 value drawn per realisation, from 1 uniform.', both, None, False], 'the window says: %s' % said)
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')
    await page.apply('delete m.parameters[0].pdf')
    said = await asked()
    page.check(said == ['No value is drawn from a distribution.', both, 'Nothing varies, so every realisation would be the same run.', True], 'with nothing to draw the window says: %s' % said)
    await page.key('Enter')
    page.check(await page.ev("!!%s && document.querySelector('#run').disabled === false" % WINDOW), 'Enter runs it all the same')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the window does not close')

    # Where it is edited: what the file has is named, and what is put in its place is drawn from.
    await page.click(IN_ROW % 'b')
    await page.need("document.querySelector('#info .info-name')?.textContent === 'b'", 'the card is not the one of b')
    await page.click("[...document.querySelectorAll('#info button')].find((b) => b.textContent === 'Edit…')")
    await page.need(OF_B, 'the settings of b do not open')
    page.check(await page.ev(OF_B + '.textContent') == "Unknown kind 'weibull'", 'its settings say %s' % await page.ev(OF_B + '.textContent'))
    await page.click(OF_B)
    await page.need("document.querySelector('dialog[open] .pdf-kind')", 'its distribution does not open')
    page.check(await page.ev("document.querySelector('dialog[open] .pdf-warn')?.textContent") == "What the model has here cannot be drawn from: 'weibull' is not a kind of distribution. Done puts the one above in its place.",
               'the editor says %s' % await page.ev("document.querySelector('dialog[open] .pdf-warn')?.textContent"))
    for key, value in (('mean', '1'), ('sd', '0.1')):
        await page.click("document.querySelector('dialog[open] [data-pdf=%s]')" % key)
        await page.type(value)
    await page.click(IN_WINDOW % '"Done"')
    page.check(await page.wait("%s?.textContent === 'Normal: mean 1, sd 0.1'" % OF_B), 'its settings then say %s' % await page.ev(OF_B + '?.textContent'))
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the settings of b do not close')
    page.check(await page.wait('!%s.length' % ROWS), 'the strip still says: %s' % await page.ev(ROWS))
    said = await asked()
    page.check(said == ['1 value drawn per realisation, from 1 normal.', '1 value has a distribution that is not filled in: it keeps the model’s value in every realisation.', None, False], 'the window then says: %s' % said)
    await page.key('a', META)
    await page.type('4')
    await page.key('Enter')
    page.check(await page.wait("%s && /4 realisations/.test(document.querySelector('#panel-chart').textContent + document.querySelector('#status').textContent)" % IDLE), 'four realisations are not run: %s' % await page.where())
    await planted(page)


LOCK = "m.simulation.qa = true; m.parameters.find((p) => p.name === 'intake').qa = { status: 'approved', locked: true, history: [] }"


async def locks(browser):
    page = await browser.open('?model=biosphere.json', prelude=PLANTED)

    async def intake():
        model = await page.model()
        found = [p for p in model['parameters'] if p['name'] == 'intake']
        await page.tab('build')
        return [(p['value'], bool(p.get('qa', {}).get('locked'))) for p in found], next(e['equation'] for e in model['expressions'] if e['name'] == 'Dose')

    async def named(name):
        await page.click("document.querySelector('#title')")
        await page.need("document.activeElement?.id === 'model-name'", 'the name did not take the keyboard')
        await page.ev("document.activeElement.select()")
        await page.type(name)
        await page.key('Enter')
        await page.need('%s === %s' % (TITLE, json.dumps(name)), 'the model was not named %s' % name)

    async def said(words):
        return await page.wait("[...document.querySelectorAll('[role=status], .toast, #flash')].some((x) => x.textContent.includes(%s))" % json.dumps(words))

    reads = 'WellConc * intake * doseCoeff'
    # A step back over the lock and over the number before it, and then an edit of something else.
    await page.apply("m.parameters.find((p) => p.name === 'intake').value = 0.7")
    await page.apply(LOCK)
    page.check(await intake() == ([(0.7, True)], reads), 'it is not locked at 0.7: %s' % (await intake(),))
    page.check(await page.ev("!(%s).some((p) => /is not a key/.test(p))" % PROBLEMS), 'the review is said to be a key nobody reads: %s' % await page.ev(PROBLEMS))
    for _ in range(2):
        await page.click("document.querySelector('#undo')")
    page.check(await intake() == ([(0.6, False)], reads), 'two steps back: %s' % (await intake(),))
    await named('Stepped back')
    page.check(await intake() == ([(0.6, False)], reads), 'an edit of the name put a value and a lock back: %s' % (await intake(),))

    # In the text: the locked block is put back, what else was written there stands, and a lock taken off there is off.
    await page.apply(LOCK)
    await page.apply("m.parameters.find((p) => p.name === 'intake').value = 0.9; m.parameters.find((p) => p.name === 'rho').value = 7")
    page.check(await said('intake is locked'), 'nothing is said of the locked block')
    page.check(await intake() == ([(0.6, True)], reads), 'a text changed a locked block: %s' % (await intake(),))
    page.check(next(p['value'] for p in (await page.model())['parameters'] if p['name'] == 'rho') == 7, 'the rest of the text was not taken')

    # Its settings: a value, and then a name.
    await page.tab('inputs')
    await page.click("[...document.querySelectorAll('.inp-block')].find((b) => b.textContent.trim() === 'intake')")
    await page.need(WINDOW, 'its settings did not open')
    box = "[...document.querySelectorAll('dialog[open] input')].find((i) => i.value === %s)"
    for was, typed, words in (('0.6', '5', 'intake is locked'), ('intake', 'eaten', "'intake' is locked, and this would change it")):
        await page.click(box % json.dumps(was))
        await page.ev("document.activeElement.select()")
        await page.type(typed)
        await page.key('Enter')
        page.check(await said(words), '%s typed over %s, and nothing is said' % (typed, was))
        page.check(await page.wait(box % json.dumps(was)), 'the box does not show %s again' % was)
        page.check(await page.wait("document.activeElement === %s" % (box % json.dumps(was))), 'the box with %s lost the keyboard' % was)
    await page.key('Escape')
    page.check(await intake() == ([(0.6, True)], reads), 'its settings changed a locked block: %s' % (await intake(),))

    # A compartment whose transfer is locked: neither goes.
    await page.apply("m.transfers[0].qa = { status: 'approved', locked: true, history: [] }")
    first = "[...document.querySelectorAll('.graph-host .gnode')].find((n) => n.textContent.includes('Repository'))"
    nodes = await page.ev(BLOCKS)
    await page.click(first)
    await page.key('Delete')
    page.check(await said('is locked, and this would change it. Unlock it in its settings first.'), 'the deletion is not refused')
    model = await page.model()
    page.check([len(model['compartments']), len(model['transfers'])] == [4, 4], 'the deletion took something: %s compartments, %s transfers' % (len(model['compartments']), len(model['transfers'])))
    await page.tab('build')
    page.check(await page.ev(BLOCKS) == nodes, 'the diagram has another number of blocks')
    await planted(page)


async def phone(browser):
    page = await browser.open('?model=biosphere.json&theme=dark', files=True, prelude=PLANTED, size=(390, 844))
    await page.size(390, 844, 2, True)
    await page.need("document.documentElement.classList.contains('is-compact')", 'the small layout did not come')
    await page.ev("window.__raise('planted on a phone'); true")
    await page.need(LINE, 'the mistake is not said')
    box = await page.ev("""(() => { const b = document.querySelector('#fault-line').getBoundingClientRect();
      const buttons = [...document.querySelectorAll('#fault-line button')].map((x) => { const r = x.getBoundingClientRect();
        const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { text: x.textContent, inside: r.x >= 0 && r.right <= document.documentElement.clientWidth && r.bottom <= document.documentElement.clientHeight, high: r.height, on: x === at || x.contains(at) }; });
      return { left: b.x, right: document.documentElement.clientWidth - b.right, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, buttons }; })()""")
    page.check(box['left'] >= 0 and box['right'] >= 0 and box['wide'] <= 0, 'the line does not fit the window: %s' % box)
    page.check(len(box['buttons']) == 3 and all(b['inside'] and b['on'] and b['high'] >= 28 for b in box['buttons']), 'its buttons cannot be pressed with a finger: %s' % box['buttons'])
    await page.click(BUTTON % '"Details…"')
    await page.need(REPORT, 'Details… shows no report')
    page.check(await page.ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), 'the report makes the page wider than the phone')
    await page.key('Escape')
    await page.need('!' + WINDOW, 'the report does not close')
    # A file with a long name that is no model: beside what is said of it on two lines, and nothing to sweep sideways.
    name = 'Biosphere assessment of the northern lake, base case, revision 14 (2026-12-25).zip'
    await page.ev("window.__write(%s, 'PK\\u0003\\u0004 and nothing more').then(() => { window.__next = %s; return true; })" % (json.dumps(name), json.dumps(name)))
    await page.ev("document.querySelector('#open').click(); true")
    await page.need("%s.length" % ROWS, 'a file that is none says nothing on a phone')
    wide = await page.ev("(() => { const b = document.querySelector('#error'); return [b.scrollWidth - b.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; })()")
    page.check(max(wide) <= 0, 'what is said of a file with a long name is wider than the phone: %s' % wide)
    page.check(await page.ev("document.querySelector('.problem-away').getBoundingClientRect().height >= 24"), 'Dismiss is too low for a finger')
    await planted(page, 'planted')


main(said, cut_short, let_be, runs, files, gaps, bare, nulls, as_read, odd, drawn, locks, phone)
