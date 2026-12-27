"""Kompartment: what takes its time, and what is done meanwhile.

A file is written, another is read, a run ends and its answer is on its way: each takes as long as it takes, and the page
can be used all the while. What comes is then of the model, the run and the moment it was asked of, and not of what is
open when it gets there:

  - what is in a file is the model as it was when Save was pressed, whatever has been opened or changed since, and with
    its results it is that model's run; the next Save of another model does not write there; and a file that is refused
    in the end asks where to put the model it was about;
  - a save that is asked for while another is being written to the same file is written when that one is over;
  - a model that was replaced while it was being written is, when it is brought back, before the end of it or after, the
    one in that file, and is saved there again without a question;
  - of the models asked for, the last one is open, in whatever order they come; a file that was overtaken is said to be;
  - a run of any kind that is going when another model is opened is stopped, and that is said: nothing of it is shown over
    the model that is open, which can be run at once;
  - a file that brings its run is not solved first, where runs start by themselves;
  - an answer that opens a window does not open it over somebody who types, drags or reads a menu, nor over another window:
    it is said, with a button that shows it, and it is among the analyses from then on, as of the model before the latest
    edits where there have been any;
  - a window that was closed while its answer was on its way stays closed;
  - a run at a value of a sweep that is asked for while a run is going is made when that one is over, and one that cannot
    be made is not said to have been;
  - a window that asks for the model's parameters first is about the model as it is when it opens, or does not open;
  - a report, an export, a picture, a map and a data file are of the model they were asked for, or go nowhere;
  - and what is said of two things at once is there to be read: the first stays, with the second under it.

Each wait is made with a gate (GATES): the page's files, its requests and its workers go through as ever, until a gate is
shut by its name, and what comes to it then stands there until it is opened. So nothing here goes by how long a thing takes.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import os
from kompartment_driver import IDLE, META, NOTICE, RAN, SAID, main
from kompartment_files import GATES, NAME, SAVE, SHUT, WINDOWS, at, call, file_opened, inside, let, said, save, shut, small, words

HERE = os.path.dirname(os.path.abspath(__file__))
SHOW = "document.querySelector('#flash .flash-act')"
ON = "((a) => (a?.id ? '#' + a.id : a?.className || a?.tagName || 'nothing'))(document.activeElement)"
#: The names over the chart: what is drawn on it.
DRAWN = "[...document.querySelectorAll('#legend .legend-item')].map((n) => n.textContent.trim())"
PRIMARY = "[...document.querySelectorAll('dialog[open] button.primary')].at(-1)"
FOUR, DECAY, CHAIN, WELL, LAND = 'four-compartment.json', 'exponential-decay.json', 'decay-chain.json', 'biosphere.json', 'landscape.json'


def called(file):
    """The name of an example."""
    with open(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples', file), encoding='utf-8') as f:
        return json.load(f)['name']


async def opened(browser, model=DECAY, **more):
    page = await browser.open('?model=%s&theme=light' % model, files=True, prelude=GATES, **more)
    await page.need(IDLE, 'the page is not ready')
    return page


async def another(page, file):
    """Another model opened, from the list at the top."""
    await page.pick(file)
    await page.need('%s === %s' % (NAME, words(called(file))), 'the other model did not open')


# --- files --------------------------------------------------------------------------------------------------------------

async def written_and_left(browser):
    """Another model opened while the first is being written to its file."""
    page = await opened(browser)
    await call(page, 'Model A')
    await shut(page, 'write:a.json')
    await save(page, 'a.json')
    await at(page, 'write:a.json', 'the file is not being written')
    await another(page, FOUR)
    await let(page, 'write:a.json')
    notice = await said(page, 'Saved a.json', 'it is not said that the file was written')
    page.check(notice.endswith('It holds “Model A”, which was open when it was saved.'), 'the notice does not say which model is in it: %s' % notice)
    page.check((await inside(page, 'a.json'))['name'] == 'Model A', 'the file holds %s' % (await inside(page, 'a.json'))['name'])
    page.check(await page.ev(SAVE) == 'Save…', 'the file is taken for the one of the model that was opened since: %s' % await page.ev(SAVE))
    # The model on screen has no file: the next Save asks where, and the first is left as it is.
    await call(page, 'Model B')
    await save(page, 'b.json')
    await said(page, 'Saved b.json', 'the second model was not saved')
    page.check(await page.ev('window.__files') == ['save model-b.json'], 'it did not ask where: %s' % await page.ev('window.__files'))
    page.check([(await inside(page, n))['name'] for n in ('a.json', 'b.json')] == ['Model A', 'Model B'], 'the files do not hold their own models')
    page.check(await page.ev(SAVE) == 'Save', 'the model saved last has not its file: %s' % await page.ev(SAVE))
    await page.quiet()


BACK = "[...document.querySelectorAll('#aside-offer button')].find((b) => b.textContent === 'Bring it back')"
#: The window comes to the front, which is when the page looks at the file its model is in.
TO_THE_FRONT = "document.dispatchEvent(new Event('visibilitychange')), true"


async def brought_back(browser):
    """A model that was replaced while it was being written to its file, and is back."""
    page = await opened(browser)

    async def in_its_file(name, when):
        """The model on screen is known to be in a.json: nothing says otherwise, and the next save goes there unasked."""
        page.check(await page.wait("%s === 'Save'" % SAVE, 5), '%s: the button says %s' % (when, await page.ev(SAVE)))
        await page.ev(TO_THE_FRONT)
        await page.ev('new Promise((r) => setTimeout(r, 300))')
        notices = await page.ev(SAID)
        page.check(not any('written to since' in n for n in notices), '%s: the file is said to be somebody else\'s: %s' % (when, notices))
        await call(page, name)
        page.check(await page.ev(SAVE) == 'Save *', '%s: a change is not seen: %s' % (when, await page.ev(SAVE)))
        await save(page)
        page.check(await page.wait("(async () => JSON.parse(await window.__read('a.json')).name === %s)()" % words(name), 10),
                   '%s: the next save is not in the file: %s, %s' % (when, await page.ev(WINDOWS), await page.ev(NOTICE)))
        page.check(await page.ev('window.__files') == [] and await page.ev(SHUT), '%s: the next save asks: %s, %s' % (when, await page.ev('window.__files'), await page.ev(WINDOWS)))
        await page.need("%s === 'Save'" % SAVE, 'the save is not over')

    # Back after the end of it.
    await call(page, 'Model A')
    await shut(page, 'write:a.json')
    await save(page, 'a.json')
    await at(page, 'write:a.json', 'the file is not being written')
    await another(page, FOUR)
    await let(page, 'write:a.json')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    await page.click(BACK)
    await page.need("%s === 'Model A'" % NAME, 'the model is not back')
    await in_its_file('Model A, second', 'back after the end')

    # Back before the end of it.
    await call(page, 'Model A, third')
    await shut(page, 'write:a.json')
    await save(page)
    await at(page, 'write:a.json', 'the file is not being written')
    await another(page, FOUR)
    await page.click(BACK)
    await page.need("%s === 'Model A, third'" % NAME, 'the model is not back')
    await let(page, 'write:a.json')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    await in_its_file('Model A, fourth', 'back before the end')

    # Two saves of it on their way.
    await call(page, 'Model A, fifth')
    await shut(page, 'write:a.json')
    await save(page)
    await at(page, 'write:a.json', 'the file is not being written')
    await save(page)
    # One at a time: of two writers of a file, the one that is closed last has the say, and that need not be the second.
    page.check(not await page.wait("window.__at('write:a.json', 2)", 1), 'the second save is written while the first one is')
    await another(page, FOUR)
    await let(page, 'write:a.json')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    await page.click(BACK)
    await page.need("%s === 'Model A, fifth'" % NAME, 'the model is not back')
    await in_its_file('Model A, sixth', 'back after two saves')

    # A change made after Save was pressed is in no file, whichever way the model comes back.
    await shut(page, 'write:a.json')
    await call(page, 'Pressed')
    await save(page)
    await at(page, 'write:a.json', 'the file is not being written')
    await call(page, 'Changed since')
    await another(page, FOUR)
    await page.click(BACK)
    await page.need("%s === 'Changed since'" % NAME, 'the model is not back')
    await let(page, 'write:a.json')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    page.check((await inside(page, 'a.json'))['name'] == 'Pressed', 'the file holds %s' % (await inside(page, 'a.json'))['name'])
    page.check(await page.ev(SAVE) == 'Save *', 'the change made since is taken to be in the file: %s' % await page.ev(SAVE))
    await page.quiet()


async def place_chosen_late(browser):
    """A slow file, asked for first, that is here while the dialog for where to save the model on screen is up."""
    page = await opened(browser)
    await call(page, 'Model A')
    await page.ev("window.__write('slow.json', %s)" % small('Slow one'))
    await shut(page, 'read:slow.json', 'pick')
    await file_opened(page, 'slow.json')
    await at(page, 'read:slow.json', 'the file is not being read')
    await save(page, 'a.json')
    await at(page, 'pick', 'nothing asks where to save')
    await let(page, 'read:slow.json')
    await page.need("%s === 'Slow one'" % NAME, 'the slow file did not open')
    await let(page, 'pick')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    page.check((await inside(page, 'a.json'))['name'] == 'Model A', 'the file holds %s' % (await inside(page, 'a.json'))['name'])
    # And the one on screen goes back to where it came from.
    await call(page, 'Slow, changed')
    await save(page)
    await said(page, 'Saved slow.json', 'the model on screen was not saved')
    page.check(await page.ev('window.__files') == [], 'it asked where: %s' % await page.ev('window.__files'))
    page.check([(await inside(page, n))['name'] for n in ('a.json', 'slow.json')] == ['Model A', 'Slow, changed'], 'the files do not hold their own models')
    await page.quiet()


async def refused_late(browser):
    """A file that turns out not to be writable when another model, with a file of its own, is open."""
    page = await opened(browser)
    await page.ev("window.__write('a.json', %s)" % small('Model A'))
    await page.ev("window.__write('b.json', %s)" % small('Model B'))
    await file_opened(page, 'a.json')
    await page.need("%s === 'Model A'" % NAME, 'the file did not open')
    await call(page, 'Model A, changed')
    await shut(page, 'begin:a.json')
    await page.ev("window.__refuse = 'a.json'")
    await save(page)
    await at(page, 'begin:a.json', 'the file is not being written')
    await file_opened(page, 'b.json')
    await page.need("%s === 'Model B'" % NAME, 'the other file did not open')
    await page.ev("window.__files.length = 0; window.__next = 'c.json'; true")
    await let(page, 'begin:a.json')
    await said(page, 'Saved c.json', 'the model was not saved in another place')
    page.check(await page.ev('window.__files') == ['save model-a-changed.json'], 'it asked for %s' % await page.ev('window.__files'))
    page.check((await inside(page, 'c.json'))['name'] == 'Model A, changed', 'the file holds %s' % (await inside(page, 'c.json'))['name'])
    # The model on screen has its own file as before.
    page.check(await page.ev(SAVE) == 'Save', 'the model on screen has lost its file: %s' % await page.ev(SAVE))
    await call(page, 'Model B, changed')
    await save(page)
    await said(page, 'Saved b.json', 'the model on screen was not saved')
    page.check(await page.ev('window.__files') == [] and (await inside(page, 'b.json'))['name'] == 'Model B, changed',
               'it was saved to another place: %s' % await page.ev('window.__files'))
    await page.quiet()


async def changed_while_written(browser):
    page = await opened(browser)
    await call(page, 'Before')
    await shut(page, 'write:a.json')
    await save(page, 'a.json')
    await at(page, 'write:a.json', 'the file is not being written')
    await call(page, 'After')
    # Saved again before the first is written, which is no other program's doing.
    await let(page, 'write:a.json')
    await said(page, 'Saved a.json', 'it is not said that the file was written')
    page.check((await inside(page, 'a.json'))['name'] == 'Before', 'the file holds %s' % (await inside(page, 'a.json'))['name'])
    page.check(await page.ev(SAVE) == 'Save *', 'the change made meanwhile is taken to be in the file: %s' % await page.ev(SAVE))
    await shut(page, 'write:a.json')
    await save(page)
    await at(page, 'write:a.json', 'the file is not being written again')
    await call(page, 'Later still')
    await page.key('s', META)
    await let(page, 'write:a.json')
    await page.need("(async () => JSON.parse(await window.__read('a.json')).name === 'Later still')()", 'the second of two saves is not in the file')
    page.check(await page.wait("%s === 'Save'" % SAVE, 5) and await page.ev(SHUT), 'the second of two saves asks: %s, %s' % (await page.ev(SAVE), await page.ev(WINDOWS)))
    page.check(await page.ev('window.__files') == [], 'it asked where: %s' % await page.ev('window.__files'))
    await page.quiet()


#: What an archive holds: the model's name and half-life, and when the last of its results is.
ARCHIVE = """(async (name) => { const { unzip } = await import('/kompartment/src/io/zip.js');
  const dir = await navigator.storage.getDirectory(), file = await (await dir.getFileHandle(name)).getFile();
  const parts = await unzip(await file.arrayBuffer()), text = (b) => new TextDecoder().decode(b);
  const model = JSON.parse(text([...parts].find(([n]) => !n.includes('/') && n.endsWith('.json'))[1]));
  const meta = JSON.parse(text(parts.get('results/meta.json')));
  return { name: model.name, end: model.simulation.end_time, log: (meta.log ?? []).join(' ') }; })(%s)"""
SAVE_KIND = "[...document.querySelectorAll('dialog[open] .save-kind')].find((b) => b.querySelector('.save-kind-name').textContent === %s)"


async def with_its_results(browser):
    """The model with its run, and both changed while the run is being fetched from its worker."""
    page = await opened(browser)
    await call(page, 'Model A')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await shut(page, 'said:dataset')
    await page.ev("window.__files.length = 0; window.__next = 'r.zip'; true")
    await page.click("document.querySelector('#save')")
    await page.click(SAVE_KIND % words('Model with results'))
    await page.click(PRIMARY)
    await at(page, 'said:dataset', 'the run is not fetched')
    await another(page, FOUR)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the other model did not run')
    await let(page, 'said:dataset')
    notice = await said(page, 'Saved r.zip', 'it is not said that the archive was written')
    page.check('It holds “Model A”' in notice, 'the notice does not say which model is in it: %s' % notice)
    got = await page.ev(ARCHIVE % words('r.zip'))
    page.check(got['name'] == 'Model A' and 'Model A' in got['log'], 'the archive holds %s, with the log %s' % (got['name'], got['log'][:200]))
    page.check(await page.ev(SAVE) == 'Save…', 'the archive is taken for the file of the model on screen: %s' % await page.ev(SAVE))
    # Opened where runs start by themselves, it is the run in it that is shown, and nothing is solved.
    await page.click("document.querySelector('#autorun')")
    await page.need("document.querySelector('#autorun').checked && %s" % IDLE, 'auto-run is not on')
    await page.ev('window.__sent.length = 0; true')
    await file_opened(page, 'r.zip')
    await page.need("%s === 'Model A' && %s" % (NAME, RAN), 'the archive did not open with its run')
    asked = [t for t in await page.ev('window.__sent') if t in ('run', 're-evaluate', 'open-dataset', 'open-file')]
    page.check(asked == ['open-dataset'], 'of its worker it was asked: %s' % asked)
    await page.quiet()


async def changed_while_fetched(browser):
    """The model with its run, edited while the run is on its way; and with its sample, edited and run again."""
    page = await opened(browser, WELL)
    await call(page, 'Before')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    end = (await page.model())['simulation']['end_time']
    longer = 'm.simulation.end_time = %s' % (2 * end)
    await page.tab('build')

    async def asked_for(name):
        await page.ev("window.__files.length = 0; window.__next = %s; true" % words(name))
        await page.click("document.querySelector('#save')")
        await page.click(SAVE_KIND % words('Model with results'))
    await shut(page, 'said:dataset')
    await asked_for('r.zip')
    await page.click(PRIMARY)
    await at(page, 'said:dataset', 'the run is not fetched')
    await call(page, 'After')
    await page.apply(longer)
    await let(page, 'said:dataset')
    await said(page, 'Saved r.zip', 'it is not said that the archive was written')
    got = await page.ev(ARCHIVE % words('r.zip'))
    page.check((got['name'], got['end']) == ('Before', end), 'the archive holds the model as it was changed since: %s' % got)
    page.check((await page.model())['simulation']['end_time'] == 2 * end, 'the change is gone from the model on screen')
    await page.tab('build')
    # A run and a sample of it. The sample is on its way when the model is changed and run once more: its run is gone then,
    # and the new one is not put beside the model as it was.
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run again')
    await page.command('Probabilistic', "document.querySelector('dialog[open] .prob-summary')")
    await page.key('a', META)
    await page.type('20')
    await page.key('Enter')
    await page.need("%s && %s && /realisations in/.test(%s)" % (SHUT, IDLE, NOTICE), 'there is no sample')
    await shut(page, 'said:sample-entries')
    await asked_for('s.zip')
    tick = "document.querySelector('dialog[open] .save-sample input')"
    if not await page.ev(tick + '.checked'):
        await page.click(tick)
    await page.click(PRIMARY)
    await at(page, 'said:sample-entries', 'the sample is not fetched')
    await page.apply('m.simulation.end_time = %s' % (3 * end))
    await page.click("document.querySelector('#run')")
    await page.need("%s && !document.querySelector('#dirty').classList.contains('is-on')" % RAN, 'the changed model did not run')
    await let(page, 'said:sample-entries')
    page.check(await page.wait("/Run it again and save from that/.test(document.querySelector('#error').textContent)", 10),
               'it is not said that the run is gone: %s, %s' % (await page.ev(NOTICE), await page.ev("document.querySelector('#error').textContent")))
    page.check(await page.ev('window.__files') == [], 'it is saved all the same: %s' % await page.ev('window.__files'))
    await page.quiet()


# --- opening ------------------------------------------------------------------------------------------------------------

#: A project file with the run that was stored in it, made as the unit tests make theirs.
STORED = """(async (name) => { const f = await import('/kompartment/test/eco-fixture.js');
  const zip = await f.makeZip([{ name: 'model.xml', text: f.STORED_MODEL_XML }, ...f.storedRunFiles({ version: 6 })]);
  const dir = await navigator.storage.getDirectory(), to = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await to.write(zip); await to.close(); return true; })(%s)"""


async def with_a_stored_run(browser):
    """A project file, whose run is read once its model is open: the bar at the foot goes with the last of it."""
    page = await opened(browser)
    await page.ev(STORED % words('stored.eas'))
    await file_opened(page, 'stored.eas')
    await page.need("/stored.eas/.test(document.querySelector('#import-report').textContent) && /beside this tool/.test(document.querySelector('#import-report').textContent)",
                    'the stored run is not said to be there')
    page.check(await page.wait("%s && !document.querySelector('#progress-pct').textContent" % IDLE, 5),
               'the bar is up still: %s' % await page.ev("document.querySelector('#progress-pct').textContent"))
    await page.quiet()


async def last_asked(browser):
    page = await opened(browser)
    await page.ev("window.__write('slow.json', %s)" % small('Slow one'))
    await page.ev("window.__write('quick.json', %s)" % small('Quick one'))
    await shut(page, 'read:slow.json')
    await file_opened(page, 'slow.json')
    await at(page, 'read:slow.json', 'the file is not being read')
    await file_opened(page, 'quick.json')
    await page.need("%s === 'Quick one'" % NAME, 'the quick file did not open')
    # Worked in meanwhile, with the keyboard in a box.
    await call(page, 'My quick one')
    await page.click("document.querySelector('#model-description')")
    await page.type('half a sen')
    await let(page, 'read:slow.json')
    await said(page, 'slow.json was not opened: another model was asked for after it.', 'the slow file is not said to have been overtaken')
    page.check(await page.ev(NAME) == 'My quick one', 'the model on screen is %s' % await page.ev(NAME))
    await page.type('tence')
    page.check(await page.ev("document.querySelector('#model-description').value") == 'half a sentence', 'what was being typed is %s' % await page.ev("document.querySelector('#model-description').value"))
    page.check(await page.ev(IDLE), 'the bar of the opening is up still')
    # Examples, as the list is gone through with the arrow keys: nothing is said, and the last one is there.
    await shut(page, 'fetch:' + CHAIN)
    await page.pick(CHAIN)
    await at(page, 'fetch:' + CHAIN, 'the example is not being fetched')
    await another(page, FOUR)
    await page.ev("document.querySelector('#flash').hidden = true")
    await let(page, 'fetch:' + CHAIN)
    # New takes no time at all.
    await shut(page, 'fetch:' + DECAY)
    await page.pick(DECAY)
    await at(page, 'fetch:' + DECAY, 'the example is not being fetched')
    page.check(await page.ev(NAME) == called(FOUR), 'the model on screen is %s' % await page.ev(NAME))
    page.check(await page.ev("document.querySelector('#flash').hidden"), 'an example gone past is a notice: %s' % await page.ev(NOTICE))
    await page.click("document.querySelector('#new')")
    await page.need('%s !== %s' % (NAME, words(called(FOUR))), 'New does nothing')
    fresh = await page.ev(NAME)
    await let(page, 'fetch:' + DECAY)
    # The same file asked for once more, and read: by then the page has done what it does with its own.
    await page.ev("(async () => (await (await fetch('examples/%s')).json()).name)()" % DECAY)
    page.check(await page.ev(NAME) == fresh, 'the example came over the new model: %s' % await page.ev(NAME))
    await page.quiet()


async def a_draft_passed_by(browser):
    """What a window that is gone was working on, asked for just before another model."""
    first = await opened(browser)
    await call(first, 'Left behind')
    await first.close()
    page = await opened(browser)
    left = "[...document.querySelectorAll('#aside-group option')].find((o) => o.textContent.startsWith('Left behind'))"
    await page.need('!!%s' % left, 'what the other window was working on is not offered')
    value = await page.ev(left + '.value')
    await shut(page, 'db:models')
    await page.pick(value)
    await at(page, 'db:models', 'the draft is not read')
    await another(page, FOUR)
    await let(page, 'db:models')
    page.check(not await page.wait("%s === 'Left behind'" % NAME, 1), 'the draft came over the model that was asked for after it')
    page.check(await page.ev('!!%s' % left), 'the draft is not offered any more')
    page.check(await page.ev(IDLE), 'the bar of the opening is up still')
    await page.pick(value)
    page.check(await page.wait("%s === 'Left behind'" % NAME, 10), 'the draft cannot be had after that: %s' % await page.ev(NAME))
    await page.quiet()


#: What is asked for, the message its answer is, and what a press of the button needs first.
ANALYSES = [('Probabilistic', 'probabilistic-done'), ('Tornado', 'tornado'), ('Global sensitivity', 'gsa'), ('Parameter sweep', 'sweep'), ('Sensitivity, dy/dp', 'local-sensitivity')]


async def ask(page, analysis, runs=20):
    """An analysis asked for in its window, small enough to be over at once."""
    await page.command(analysis, "!document.querySelector('.commandbox[open]') && !!%s" % PRIMARY)
    if analysis == 'Probabilistic':
        await page.key('a', META)
        await page.type(str(runs))
    if analysis == 'Sensitivity, dy/dp':
        await page.click("document.querySelector('dialog[open] .prob-item.is-pick input[type=checkbox]')")
    await page.ev("window.__asked_in = document.querySelector('dialog[open]'); true")
    await page.click(PRIMARY)
    await page.need("!window.__asked_in.open || !window.__asked_in.isConnected", 'the window of %s does not close' % analysis)


async def a_run_that_is_left(browser):
    """Another model opened as a run of each kind comes to its end: stopped, said to be, and nothing of it shown."""
    page = await opened(browser, WELL)
    for analysis, kind in [('a run', 'done')] + ANALYSES:
        await shut(page, 'said:' + kind)
        if kind == 'done':
            await page.click("document.querySelector('#run')")
        else:
            await ask(page, analysis)
        await at(page, 'said:' + kind, '%s does not come to its end' % analysis)
        await page.ev("(() => { const s = document.querySelector('#example'); s.value = %s; s.dispatchEvent(new Event('change')); return true; })()" % words(DECAY))
        await page.need('%s === %s' % (NAME, words(called(DECAY))), 'the other model did not open')
        page.check(await page.wait(IDLE, 5), '%s: the page is in the run of the model that was left' % analysis)
        page.check(await page.ev(NOTICE) == 'The run of “%s” was stopped: another model has been opened.' % called(WELL), '%s: it says: %s' % (analysis, await page.ev(NOTICE)))
        await let(page, 'said:' + kind)
        # The model on screen is run, by which time what was held has long been here.
        await page.click("document.querySelector('#run')")
        await page.need(RAN, '%s: the model on screen cannot be run' % analysis)
        await page.tab('chart')
        await page.need('%s.length > 0' % DRAWN, 'its run is not drawn')
        drawn = await page.ev(DRAWN)
        page.check(len(drawn) == 1, '%s: the chart has %s' % (analysis, drawn))
        page.check(await page.ev(SHUT), '%s: its window is over the other model: %s' % (analysis, await page.ev(WINDOWS)))
        await another(page, WELL)
    await page.quiet()


# --- answers ------------------------------------------------------------------------------------------------------------

DESCRIPTION = "document.querySelector('#model-description')"
#: What the title of each one's answer begins with.
RESULT = {'Tornado': 'Tornado', 'Global sensitivity': 'Morris', 'Parameter sweep': 'Well [I-129] against', 'Sensitivity, dy/dp': 'Sensitivity'}


async def held(page, analysis, kind):
    await shut(page, 'said:' + kind)
    await ask(page, analysis)
    await at(page, 'said:' + kind, '%s does not come to its end' % analysis)


async def of_a_sweep(page, nth):
    """The answer of the sweep had again, one of its rows pressed, and the model run at its value, which is given back."""
    await page.command('Parameter sweep result', "!document.querySelector('.commandbox[open]') && !!document.querySelector('dialog[open] .sweep-table tbody tr')")
    row = "document.querySelectorAll('dialog[open] .sweep-table tbody tr')[%d]" % nth
    await page.click(row + ".querySelector('td')")
    value = await page.ev(row + ".querySelector('th .mono').textContent")
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Run at this value')")
    await page.need(SHUT, 'the answer of the sweep stays open')
    return value


async def at_a_value(browser):
    """Two values of a sweep asked for after each other, the second while the first is being run; and one of a model that cannot run."""
    page = await opened(browser, DECAY)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await ask(page, 'Parameter sweep')
    await page.need("!!document.querySelector('dialog[open] .sweep-table tbody tr')", 'there is no sweep')
    await close_front(page)
    kind = "document.querySelector('#chart-what').textContent"
    await page.tab('chart')
    await shut(page, 'said:done')
    first = await of_a_sweep(page, 0)
    page.check((await said(page, 'Run at ', 'it is not said what is run')).startswith('Run at k = %s. ' % first), 'the first is said to be %r' % await page.ev(NOTICE))
    await at(page, 'said:done', 'the first run does not come to its end')
    second = await of_a_sweep(page, 9)
    notice = await said(page, 'Run at k = %s' % second, 'nothing is said of the second')
    page.check(notice.startswith('Run at k = %s when the run that is going is over.' % second), 'of a run that has not begun is said %r' % notice)
    await let(page, 'said:done')
    page.check(await page.wait("%s && %s.includes('k = %s')" % (IDLE, kind, second), 15), 'asked for last was k = %s, and the chart says %r' % (second, await page.ev(kind)))
    # Of a model that has a mistake since, the mistake is said, and nothing else.
    await page.apply("m.compartments[0].initial = 'y0 * nothing'")
    await page.tab('chart')
    before = await page.ev(kind)
    await page.ev('window.__sent.length = 0')
    await of_a_sweep(page, 4)
    await said(page, 'The model has a problem', 'it is not said that the model cannot be run')
    page.check(not any(one.startswith('Run at') for one in await page.ev(SAID)), 'and it is said to have been run: %s' % await page.ev(SAID))
    page.check(not {'run', 're-evaluate'} & set(await page.ev('window.__sent')), 'the worker was sent %s' % await page.ev('window.__sent'))
    page.check(await page.ev(kind) == before, 'the run on show is said to be another: %r, before %r' % (await page.ev(kind), before))
    await page.quiet()


async def close_front(page):
    await page.key('Escape')
    await page.need(SHUT, 'Escape does not close the window')


async def not_over_the_hands(browser):
    """An answer that comes while somebody types: said, and shown when it is asked for."""
    page = await opened(browser, WELL)
    # The section of the left panel that the description is in.
    await call(page, called(WELL))
    for analysis, kind in ANALYSES[1:]:
        await held(page, analysis, kind)
        await page.click(DESCRIPTION)
        await page.key('a', META)
        await page.type('half a sen')
        await let(page, 'said:' + kind)
        await page.need('!!%s' % SHOW, '%s: its answer is not said' % analysis)
        page.check(await page.ev(SHUT), '%s: its window opens over the hands: %s' % (analysis, await page.ev(WINDOWS)))
        await page.type('tence')
        page.check(await page.ev(ON) == '#model-description' and await page.ev(DESCRIPTION + '.value') == 'half a sentence',
                   '%s: the keyboard is on %s, and the text is %r' % (analysis, await page.ev(ON), await page.ev(DESCRIPTION + '.value')))
        await page.click(SHOW)
        page.check(await page.wait('((w) => w.length === 1 && w[0].startsWith(%s))(%s)' % (words(RESULT[analysis]), WINDOWS), 10), '%s: the button shows %s' % (analysis, await page.ev(WINDOWS)))
        page.check(await page.ev("document.querySelector('#flash').hidden"), '%s: the notice is up still' % analysis)
        # Told of the edit that the description is.
        await close_front(page)
        page.check(await page.wait("%s === '#model-description'" % ON, 5), '%s: with its window closed the keyboard is on %s' % (analysis, await page.ev(ON)))
        await page.key('z', META)
        await page.click("document.querySelector('.tab[aria-selected=\"true\"]')")
    # Nobody is busy: the window is there at once.
    await held(page, 'Tornado', 'tornado')
    await let(page, 'said:tornado')
    page.check(await page.wait("((w) => w.length === 1 && w[0].startsWith('Tornado'))(%s)" % WINDOWS, 10), 'its window does not open where nothing is in the way: %s' % await page.ev(WINDOWS))
    page.check(await page.ev('!%s' % SHOW), 'and there is a button for it as well')
    await close_front(page)
    await page.quiet()


async def nor_between(browser):
    """Nor over a window, a menu, or something that is being dragged."""
    page = await opened(browser, WELL)
    # A window, and the button used with the keyboard.
    await held(page, 'Tornado', 'tornado')
    await page.command('About Kompartment', "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
    before = await page.ev(WINDOWS)
    await let(page, 'said:tornado')
    await page.need('!!%s' % SHOW, 'the answer is not said over a window')
    page.check(await page.ev(WINDOWS) == before, 'its window opens over another: %s' % await page.ev(WINDOWS))
    page.check(await page.ev("(() => { const b = %s; const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; })()" % SHOW), 'its button cannot be pressed over the window')
    await page.ev(SHOW + '.focus()')
    await page.key('Enter')
    page.check(await page.wait("%s.some((w) => w.startsWith('Tornado'))" % WINDOWS, 10), 'the button does not show it: %s' % await page.ev(WINDOWS))
    for _ in range(2):
        await page.key('Escape')
    await page.need(SHUT, 'the windows do not close')
    # A menu.
    await held(page, 'Tornado', 'tornado')
    await page.click("document.querySelector('#analyse')")
    await page.need("!!document.querySelector('.menu-item')", 'the menu does not open')
    await let(page, 'said:tornado')
    await page.need('!!%s' % SHOW, 'the answer is not said while a menu is open')
    page.check(await page.ev(SHUT) and await page.ev("!!document.querySelector('.menu-item')"), 'the menu gave way to %s' % await page.ev(WINDOWS))
    await page.key('Escape')
    # A block on its way across the diagram.
    await page.tab('build')
    await held(page, 'Tornado', 'tornado')
    x, y = await page.at("document.querySelector('.graph-nodes .gnode[data-name=Well]')")
    await page.mouse('mouseMoved', x, y)
    await page.mouse('mousePressed', x, y, 'left', 1)
    await page.mouse('mouseMoved', x + 30, y + 20, 'left')
    await let(page, 'said:tornado')
    await page.need('!!%s' % SHOW, 'the answer is not said while a block is dragged')
    page.check(await page.ev(SHUT), 'its window opens over what is being dragged')
    await page.mouse('mouseReleased', x + 30, y + 20, 'left', 1)
    # Where a block is drawn changes no number of the answer. An edit that may is said.
    await page.apply('m.simulation.end_time = 5000')
    await page.command('Tornado result', "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
    page.check('before the latest edits' in await page.ev("document.querySelector('dialog[open]').textContent"), 'an answer of the model before an edit is not said to be')
    await close_front(page)
    await page.quiet()


async def had_again(browser):
    """Every answer among the analyses, once there is one, and the window it is in the same as the first time."""
    page = await opened(browser, WELL)
    waits = "[...document.querySelectorAll('.menu-item')].filter((b) => /result…/.test(b.textContent)).map((b) => b.disabled || b.getAttribute('aria-disabled') === 'true')"
    await page.click("document.querySelector('#analyse')")
    await page.need("!!document.querySelector('.menu-item')", 'the menu does not open')
    page.check(await page.ev(waits) == [True] * 4, 'with nothing asked for there are answers to show: %s' % await page.ev(waits))
    await page.key('Escape')
    for analysis, _ in ANALYSES[1:]:
        await ask(page, analysis)
        await page.need('((w) => w.length === 1 && w[0].startsWith(%s))(%s)' % (words(RESULT[analysis]), WINDOWS), '%s: its window does not open' % analysis)
        first = await page.ev("document.querySelector('dialog[open] table')?.textContent ?? ''")
        await close_front(page)
        await page.ev('window.__sent.length = 0; true')
        await page.command(analysis + ' result', "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
        page.check(await page.wait('((w) => w.length === 1 && w[0].startsWith(%s))(%s)' % (words(RESULT[analysis]), WINDOWS), 10), '%s: asked for again it is %s' % (analysis, await page.ev(WINDOWS)))
        page.check(await page.wait("(document.querySelector('dialog[open] table')?.textContent ?? '') === %s" % words(first), 10), '%s: it has another table than the first time' % analysis)
        page.check(not set(await page.ev('window.__sent')) & {'tornado', 'gsa', 'sweep', 'local-sensitivity', 'run'}, '%s: it was run again: %s' % (analysis, await page.ev('window.__sent')))
        await close_front(page)
    await page.quiet()


async def closed_meanwhile(browser):
    """A window that was closed while its answer was on its way."""
    page = await opened(browser, WELL)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await ask(page, 'Probabilistic')
    await page.need("/realisations in/.test(%s) && %s" % (NOTICE, IDLE), 'there is no sample')
    for name, kind, title in (('Distribution summary', 'prob-summary', 'Distribution'), ('What drove it', 'sensitivity', 'What drove')):
        await page.command(name, "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
        await page.need("document.querySelectorAll('dialog[open] select').length > 0", '%s has no list' % name)
        await shut(page, 'said:' + kind)
        page.check(await page.ev("""(() => { const s = [...document.querySelectorAll('dialog[open] select')].find((s) => s.options.length > 3 && !s.disabled);
          s.selectedIndex = (s.selectedIndex + 1) %% s.options.length; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()""" % ()), 'no other to choose')
        await at(page, 'said:' + kind, '%s asks nothing of the worker' % name)
        await close_front(page)
        await let(page, 'said:' + kind)
        # Another window, by which time it would have been back.
        await page.command('Run log', "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
        page.check(await page.ev('%s.length' % WINDOWS) == 1 and not (await page.ev(WINDOWS))[0].startswith(title), '%s: it is back: %s' % (name, await page.ev(WINDOWS)))
        await close_front(page)
        # Asked for and on its way, with another window opened in front of where it would come.
        await shut(page, 'said:' + kind)
        await page.command(name, 'window.__at(%s)' % words('said:' + kind))
        await page.command('Run log', "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
        await let(page, 'said:' + kind)
        await page.need('!!%s' % SHOW, '%s: its answer is not said over a window' % name)
        page.check(await page.ev('%s.length' % WINDOWS) == 1, '%s: it comes over another window: %s' % (name, await page.ev(WINDOWS)))
        await page.click(SHOW)
        page.check(await page.wait('%s.some((w) => w.startsWith(%s))' % (WINDOWS, words(title)), 10), '%s: the button does not show it: %s' % (name, await page.ev(WINDOWS)))
        for _ in range(2):
            await page.key('Escape')
        await page.need(SHUT, 'the windows do not close')
    await page.quiet()


async def parameters_first(browser):
    """The windows that ask the worker for the model's parameters before they open."""
    page = await opened(browser, WELL)
    for name, more in (('Optimise', 'Add parameters…'), ('Parameter sweep…', None)):
        await shut(page, 'said:variables')
        await page.command(name, "window.__at('said:variables')")
        await page.apply('m.parameters.push({ name: %s, value: 2 })' % words('added' + str(len(name))))
        await let(page, 'said:variables')
        page.check(await page.wait('((w) => w.length === 1 && w[0].startsWith(%s))(%s)' % (words(name.rstrip('…')), WINDOWS), 10), '%s: after an edit there is %s' % (name, await page.ev(WINDOWS)))
        if more:
            await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === %s)" % words(more))
        page.check(await page.wait("[...document.querySelectorAll('dialog[open]')].at(-1).textContent.includes('added%d')" % len(name), 5),
                   '%s: it has the parameters from before the edit' % name)
        if more:
            await page.key('Escape')
            await page.need('%s.length === 1' % WINDOWS, 'Escape does not close the chooser')
        await close_front(page)
        await shut(page, 'said:variables')
        await page.command(name, "window.__at('said:variables')")
        await another(page, DECAY)
        await let(page, 'said:variables')
        # The same window, of the model that is open: one, and with its own parameters.
        await page.command(name, "!document.querySelector('.commandbox[open]') && !%s" % SHUT)
        page.check(await page.ev('%s.length' % WINDOWS) == 1, '%s: there are %s' % (name, await page.ev(WINDOWS)))
        page.check('soilLeach' not in await page.ev("document.querySelector('dialog[open]').textContent"), '%s: it has the parameters of the model that was left' % name)
        await close_front(page)
        await another(page, WELL)
    await page.quiet()


# --- what is made of a model --------------------------------------------------------------------------------------------

async def made_of_the_model(browser):
    """A report and an export, and another model opened while the run is asked for its series."""
    page = await opened(browser, WELL)
    # A limit is drawn for a series that is not on the chart, which the report has to ask for.
    limited = "m.references = [{ name: 'A limit', kind: 'limit', of: 'Soil', value: 1 }]"
    for kind, start in (('Report', 'The report on “%s” was not written: another model has been opened.' % called(WELL)), ('Results', 'Not exported')):
        await page.apply(limited)
        await page.click("document.querySelector('#run')")
        await page.need(RAN, 'the model did not run')
        await shut(page, 'said:columns')
        await page.ev('window.__files.length = 0; true')
        await page.click("document.querySelector('#save')")
        await page.click(SAVE_KIND % words(kind))
        if kind == 'Results':
            # Every block, over to the side of what goes in the file.
            await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === '»')")
        await page.click(PRIMARY)
        await at(page, 'said:columns', '%s: the run is not asked for its series' % kind)
        await another(page, DECAY)
        await let(page, 'said:columns')
        await said(page, start, '%s: it is not said that it was not made' % kind)
        page.check(await page.ev('window.__files') == [], '%s: it was made all the same: %s' % (kind, await page.ev('window.__files')))
        page.check(await page.ev("document.querySelectorAll('#error .problem').length") == 0, '%s: it is a problem of the model on screen: %s' % (kind, await page.ev("document.querySelector('#error').textContent")))
        await another(page, WELL)
    await page.quiet()


async def made_of_the_run(browser):
    """An export, and the model run again before the run it is of has given its series."""
    page = await opened(browser, WELL)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await shut(page, 'said:columns')
    await page.ev('window.__files.length = 0; true')
    await page.click("document.querySelector('#save')")
    await page.click(SAVE_KIND % words('Results'))
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === '»')")
    await page.click(PRIMARY)
    await at(page, 'said:columns', 'the run is not asked for its series')
    await page.need(SHUT, 'the window of the export does not close')
    await page.click("document.querySelector('#run')")
    await said(page, 'Not exported', 'it is not said that it was not made')
    await let(page, 'said:columns')
    await page.need(RAN, 'the model did not run again')
    page.check(await page.ev('window.__files') == [], 'it was made of a run that is gone: %s' % await page.ev('window.__files'))
    await page.quiet()


#: A model that keeps a list of values in a file, `lists.h5`, and that file, held by the page.
LISTED = {'name': 'With a list', 'data_file': {'path': 'lists.h5'}, 'simulation': {'end_time': 10},
          'parameters': [{'name': 'k', 'value': 0.1, 'pdf': {'kind': 'pg', 'values': {'h5': '/lists/k'}, 'inorder': True, 'pos': 0}}],
          'compartments': [{'name': 'A', 'initial': '1'}], 'transfers': [{'name': 'Out', 'from': 'A', 'to': None, 'rate': 'k'}]}
LISTS = """(async () => { const { group, dataset, put, writeHDF5 } = await import('/kompartment/src/io/hdf5.js');
  const root = group(); put(root, ['lists', 'k'], dataset(Float64Array.from({ length: 12 }, (_, i) => 0.1 + i / 100)));
  window.__lists = new File([writeHDF5(root)], 'lists.h5'); return true; })()"""
LISTS_CHOSEN = """(() => { const box = document.querySelector('#file-picker'), dt = new DataTransfer(); dt.items.add(window.__lists);
  box.files = dt.files; box.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"""
#: The same file read and taken apart as the page does it, begun after the page has.
LISTS_READ = """(async () => { const { readDataFile } = await import('/kompartment/src/io/datalinks.js');
  return (await readDataFile(new Uint8Array(await window.__lists.arrayBuffer()), { name: 'lists.h5' })).datasets.size; })()"""


async def a_file_for_another(browser):
    """The file that a model keeps its lists in, chosen for it, and read when another is open."""
    page = await opened(browser)
    await page.ev(LISTS)
    await page.ev("window.__write('listed.json', %s)" % words(json.dumps(LISTED)))

    async def chosen():
        await file_opened(page, 'listed.json')
        await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Open without it')")
        await page.need("%s === 'With a list'" % NAME, 'the model with a list did not open')
        await page.click("document.querySelector('#title')")
        await page.click("document.querySelector('.sb-datafile-choose')")
        await page.need("!!document.querySelector('#file-picker')", 'no file is asked for')
        await page.ev(LISTS_CHOSEN)
    await shut(page, 'read:lists.h5')
    await chosen()
    await at(page, 'read:lists.h5', 'the file is not being read')
    await another(page, FOUR)
    await let(page, 'read:lists.h5')
    page.check(await page.ev(LISTS_READ) == 1, 'the file does not hold its list')
    page.check(await page.ev(SHUT), 'the model on screen is asked about it: %s' % await page.ev(WINDOWS))
    page.check(not any('lists.h5:' in one or 'data file now' in one for one in await page.ev(SAID)), 'it is said to be read for the model on screen: %s' % await page.ev(SAID))
    page.check('data_file' not in await page.model(), 'the model on screen was given a data file')
    await page.tab('build')
    # For the model it was chosen for it is taken.
    await chosen()
    page.check(await page.wait('%s.some((one) => one.startsWith("lists.h5: the model"))' % SAID, 10), 'the model does not get its file: %s' % await page.ev(SAID))
    await page.quiet()


#: A small picture as a file, handed to what the function names: a box for files, or a part of the page it is dropped on.
PICTURE = """(async (name, to) => { const c = document.createElement('canvas'); c.width = 40; c.height = 30;
  const g = c.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 40, 30);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png')), dt = new DataTransfer();
  dt.items.add(new File([blob], name, { type: 'image/png' }));
  const at = document.querySelector(to);
  if (at.type === 'file') { at.files = dt.files; at.dispatchEvent(new Event('change', { bubbles: true })); return true; }
  const r = at.getBoundingClientRect(), where = { clientX: r.x + r.width / 2, clientY: r.y + 20, dataTransfer: dt, bubbles: true, cancelable: true };
  at.dispatchEvent(new DragEvent('dragover', where)); at.dispatchEvent(new DragEvent('drop', where)); return true; })(%s, %s)"""
GRID, MAP_FILE = '#panel-app .appd-grid', '#panel-app .scene-map-file'
SCENE = "document.querySelector('#panel-app .appd-scene-tab[data-scene=%s]')"


async def pictures(browser):
    """A picture for an app and a map for a scene, and something else in front before they have been read."""
    page = await opened(browser, LAND)

    async def held_picture(name, to):
        await shut(page, 'read:' + name)
        await page.ev(PICTURE % (words(name), words(to)))
        await at(page, 'read:' + name, 'the picture is not being read')

    async def has(pictures, maps):
        """Of the model on screen: how many pictures its app has, and which of its scenes have a map."""
        m = await page.model()
        got = [json.dumps(m['app']).count('data:image'), [s['name'] for s in m['scenes'] if s.get('map')]]
        page.check(got == [pictures, maps], 'the model has pictures and maps: %s, and not %s' % (got, [pictures, maps]))
        await page.tab('app')

    async def to_the_scene(name):
        await page.click(SCENE % words(name))
        await page.need("!!document.querySelector('%s')" % MAP_FILE, 'the scene has no place for a map')

    async def to_a_page():
        await page.tab('app')
        await page.click("document.querySelector('#panel-app .appd-pages:not(.appd-scenes) .appd-page')")
        await page.need("!!document.querySelector('%s')" % GRID, 'the App tab has no page to put anything on')
    await to_a_page()
    await held_picture('plan.png', GRID)
    await let(page, 'read:plan.png')
    await page.need("!!document.querySelector('%s .appd-item img')" % GRID, 'a picture that is dropped does not get there')
    await has(1, ['On the map'])
    # A map goes under the scene it was chosen for, though another is in front by then.
    await to_the_scene('Landscape')
    await held_picture('map.png', MAP_FILE)
    await to_the_scene('On the map')
    await let(page, 'read:map.png')
    await page.need("/map/i.test(document.querySelector('#undo').title)", 'the map was not put anywhere')
    await has(1, ['Landscape', 'On the map'])
    # And nothing goes into a model that has been opened since.
    for to in (GRID, MAP_FILE):
        await to_a_page()
        if to == MAP_FILE:
            await to_the_scene('Landscape')
        await held_picture('late.png', to)
        await another(page, WELL)
        await let(page, 'read:late.png')
        # A picture of its own, by which time the other has been read.
        await to_a_page()
        await held_picture('own.png', GRID)
        await let(page, 'read:own.png')
        await page.need("!!document.querySelector('%s .appd-item img')" % GRID, 'a picture that is dropped does not get there')
        await has(1, [])
        await page.click("document.querySelector('#undo')")
        page.check(await page.ev("document.querySelector('#undo').disabled"), 'there is an edit besides the picture of its own: %s' % await page.ev("document.querySelector('#undo').title"))
        await another(page, LAND)
    # Nor into the same model opened anew, which has a scene by that name.
    await to_a_page()
    await to_the_scene('Landscape')
    await held_picture('late.png', MAP_FILE)
    await call(page, 'Changed')
    await another(page, LAND)
    await let(page, 'read:late.png')
    await to_a_page()
    await held_picture('own.png', GRID)
    await let(page, 'read:own.png')
    await page.need("!!document.querySelector('%s .appd-item img')" % GRID, 'a picture that is dropped does not get there')
    await has(1, ['On the map'])
    await page.quiet()


# --- what is said of it -------------------------------------------------------------------------------------------------

async def said_at_once(browser):
    page = await opened(browser, WELL)
    refused = 'Use letters, digits and underscore; do not start with a digit.'
    row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'soilLeach')"
    name = "[...document.querySelectorAll('dialog[open] input')].find((i) => i.value === 'soilLeach')"
    await page.click(row, clicks=2)
    await page.need('!!%s' % name, 'the settings of the block do not open')

    async def saved_again(what):
        """Saved, and told of: what is said last came after this was asked for."""
        await page.ev("window.__line = document.querySelector('#flash').lastElementChild; true")
        await save(page, what)
        await page.need("((n) => !n.hidden && n.lastElementChild !== window.__line && n.lastElementChild.textContent.startsWith('Saved '))(document.querySelector('#flash'))", 'the model was not saved')

    async def saved_with_a_name(typed):
        await page.click(name)
        await page.key('a', META)
        await page.type(typed)
        await saved_again('a.json')
    await saved_with_a_name('9 lives')
    page.check(await page.ev(SAID) == [refused, 'Saved a.json.'], 'of a name that was refused and a model that was saved it says: %s' % await page.ev(SAID))
    over = await page.ev("[...document.querySelectorAll('#flash > *')].map((n) => { const r = n.getBoundingClientRect(); return [r.top, r.bottom, getComputedStyle(n).backgroundImage !== 'none' || !/rgba|transparent/.test(getComputedStyle(n).backgroundColor)]; })")
    page.check(over[0][1] <= over[1][0] and all(solid for _, _, solid in over), 'one lies over the other, or what is behind shows through: %s' % over)
    # Pressed, one goes, and the other stays.
    await page.click("document.querySelector('#flash').children[0]")
    page.check(await page.ev(SAID) == ['Saved a.json.'], 'with the first one pressed there is: %s' % await page.ev(SAID))
    # What was there when something else is done has been seen.
    await saved_with_a_name('10 lives')
    await page.key('z', META)
    await saved_with_a_name('soilLeach')
    page.check(await page.ev(SAID) == ['Saved a.json.'], 'what was there before stays through what is done after it: %s' % await page.ev(SAID))
    await page.key('Escape')
    # A model opened over a run, which has something to say of its own.
    await page.ev("window.__write('b.json', %s)" % small('Model B'))
    await file_opened(page, 'b.json')
    await page.need("%s === 'Model B'" % NAME, 'the file did not open')
    await call(page, 'Model B, changed')
    await page.pick(WELL)
    await page.need("document.querySelectorAll('#aside-group option').length > 0", 'the model that was left is not kept')
    await shut(page, 'said:done')
    await page.click("document.querySelector('#run')")
    await at(page, 'said:done', 'the run does not come to its end')
    await page.pick(await page.ev("document.querySelector('#aside-group option').value"))
    await page.need("%s === 'Model B, changed'" % NAME, 'the model that was put aside did not open')
    got = await page.ev(SAID)
    page.check(len(got) == 2 and got[0] == 'The run of “%s” was stopped: another model has been opened.' % called(WELL) and 'Model B, changed' in got[1], 'it says: %s' % got)
    # One with something to press stays while somebody types and saves, and with the keyboard on it.
    await another(page, WELL)
    await held(page, 'Tornado', 'tornado')
    await call(page, called(WELL))
    await page.click(DESCRIPTION)
    await page.type('More of it. ')
    await let(page, 'said:tornado')
    await page.need('!!%s' % SHOW, 'the answer is not said')
    await page.type('And more. ')
    await saved_again('c.json')
    got = await page.ev(SAID)
    page.check(len(got) == 2 and got[0].startswith('Tornado: ') and got[0].endswith('Show it'), 'of an answer and a file it says: %s' % got)
    await page.ev(SHOW + '.focus()')
    await saved_again(None)
    page.check(await page.ev("document.activeElement === %s" % SHOW), 'another notice takes the keyboard off the button: it is on %s' % await page.ev(ON))
    await page.key('Enter')
    page.check(await page.wait("%s.some((w) => w.startsWith('Tornado'))" % WINDOWS, 10), 'the button does not show it: %s' % await page.ev(WINDOWS))
    page.check(await page.ev(SAID) == ['Saved c.json.'], 'and there is: %s' % await page.ev(SAID))
    await close_front(page)
    page.check(await page.ev(ON) == '#model-description', 'afterwards the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


async def said_of_a_sample(browser):
    """Correlations that cannot hold together: what became of them is in what is said of the sample, on a phone too."""
    page = await opened(browser, WELL)
    await page.apply("m.simulation.correlations = [{ a: 'intake', b: 'soilLeach', r: 0.9 }, { a: 'soilLeach', b: 'rho', r: 0.9 }, { a: 'intake', b: 'rho', r: -0.9 }]")
    await ask(page, 'Probabilistic')
    await page.need("%s.some((one) => /realisations in/.test(one))" % SAID, 'there is no sample')
    page.check(any('cannot all hold at once' in one for one in await page.ev(SAID)), 'what became of the correlations is not said: %s' % await page.ev(SAID))
    await page.size(390, 780)
    wide = await page.ev("(() => { const r = document.querySelector('#flash').lastElementChild.getBoundingClientRect(); return [r.left, r.width, innerWidth]; })()")
    page.check(wide[0] >= 0 and wide[0] + wide[1] <= wide[2] and wide[1] > 0.8 * wide[2], 'on a phone it has not the width: %s' % wide)
    await page.quiet()


main(written_and_left, brought_back, place_chosen_late, refused_late, changed_while_written, with_its_results, changed_while_fetched, last_asked,
     with_a_stored_run, a_draft_passed_by,
     a_run_that_is_left, at_a_value, not_over_the_hands, nor_between, had_again, closed_meanwhile, parameters_first, made_of_the_model,
     made_of_the_run, a_file_for_another, pictures, said_at_once, said_of_a_sample)
