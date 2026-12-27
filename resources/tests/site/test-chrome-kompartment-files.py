"""Kompartment: the file a model comes from, the one it goes to, and what is kept of one that is in none.

A model is somebody's afternoon, and there are many ways to lose one between a file, a link and a browser that is short of
room. With real files of the browser's own, real presses and pages loaded again:

  - before the first model has come the keys that need one say that it is on its way, and nothing else;
  - a file that cannot be opened is said to be so, and so is a folder; one of which something cannot be drawn takes nothing
    of the model that was open with it: that one is put aside, and comes back;
  - a file whose drive is slow to give it does not open over the model asked for after it;
  - of two files of one name dropped together, the one that is opened is the one that is saved to;
  - a link's model is in the address while it is on the screen as the link has it, and no longer: not once it is edited,
    whether it was saved in between or not, nor once another is opened in its place, on the tool's own page or the site's;
    and a link pasted into the address is opened;
  - ⌘S twice is one question and one file, whatever the first of them asks;
  - a model deleted in the start window is not offered by the line above the tabs;
  - a file that may not be written is not the model's any more, and what failed is said of the model it was about;
  - what is being typed as a page is loaded again is in the draft that is offered;
  - where the browser has no room for what is kept, that is said of every model it is true of, and nothing is said to be
    kept that is not; what fits elsewhere is there at the next visit;
  - a large model brought back is still kept if the page goes at once;
  - a draft goes with the file it was in, and never with that of the model before it;
  - a file written to since is not said to hold the model that is offered from it;
  - an archive is not written over by the bare model, whatever its name ends in;
  - blocks chosen in *Import blocks* go into the model that is open, whatever keys are pressed meanwhile and however long its
    button is held, and another file is asked for from its window when the first was the wrong one;
  - a browser that will keep nothing for the page, and says so by a fault, runs and saves a model all the same;
  - and a distribution whose numbers are written as text is drawn as the same with numbers is.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import os
import tempfile
from kompartment_driver import IDLE, META, NOTICE, RAN, SAID, SHIFT, SITE, main
from kompartment_files import (GATES, HELD, NAME, OFFER, OFFER_BUTTON, SAVE, SHUT, TITLE, WINDOWS, at, call, file_opened,
                               importing, inside, let, offered, said, save, shut, small, words)

FOUR, DECAY = 'four-compartment.json', 'exponential-decay.json'
PROBLEMS = "document.querySelector('#error').textContent"
#: The line above the tabs about a model that was put aside, or null; and what is under *Put aside* in the list at the top.
ASIDE = "((b) => (b.hidden ? null : b.textContent))(document.querySelector('#aside-offer'))"
BACK = "[...document.querySelectorAll('#aside-offer button')].find((b) => b.textContent === 'Bring it back')"
KEPT = "[...document.querySelectorAll('#aside-group option')].map((o) => o.textContent.split(' \\u00b7 ')[0])"
BLANK = "document.querySelector('.graph-blank:not([hidden])')"
ANSWER = "[...document.querySelectorAll('dialog.ask[open] button')].find((b) => b.textContent === %s)"
ASKED = "[...document.querySelectorAll('dialog.ask[open]')].map((d) => d.textContent)"


async def opened(browser, query='?model=%s' % FOUR, **more):
    page = await browser.open(query + '&theme=light', files=True, **more)
    await page.need(IDLE, 'the page is not ready')
    return page


async def put(page, name, text):
    """A file of the browser's own, `text` being what gives its text in the page."""
    await page.ev('(async () => window.__write(%s, %s))()' % (words(name), text))


async def new(page):
    await page.click("document.querySelector('#new')")
    await page.need(BLANK, 'New does not open an empty model')


# --- slow to come ---------------------------------------------------------------------------------------------------------

async def before_the_first_model(browser):
    page = await browser.open('?model=%s&theme=light' % FOUR, files=True, prelude=GATES + "window.__shut('fetch:%s');" % FOUR, ready=False)
    await at(page, 'fetch:%s' % FOUR, 'the example is not asked for')
    await page.need("document.querySelectorAll('#example option').length > 0", 'the page is not wired')
    for what, press in (('⌘K', page.key('k', META)), ('⌘S', page.key('s', META)), ('⇧⌘S', page.key('s', META | SHIFT)),
                        ('a press on the title', page.click("document.querySelector('#title')")), ('Save…', page.click("document.querySelector('#save')"))):
        await page.ev("document.querySelector('#flash').replaceChildren(); true")
        await press
        page.check(await page.wait('/^The model is still on its way/.test(%s)' % NOTICE, 5), '%s before the model has come says %r' % (what, await page.ev(NOTICE)))
        page.check(await page.ev(SHUT) and not await page.ev("window.__files.length + (document.querySelector('#fault-line:not([hidden])') ? 1 : 0)"),
                   '%s before the model has come opens %s, saves %s' % (what, await page.ev(WINDOWS), await page.ev('window.__files')))
    await let(page, 'fetch:%s' % FOUR)
    await page.need(IDLE + " && / \\u2014 Kompartment$/.test(document.title)", 'the model does not come')
    await page.key('k', META)
    page.check(await page.wait("document.querySelector('dialog[open] .cmd-box')", 5), 'with the model here ⌘K does nothing')
    await page.quiet()


async def a_slow_drive(browser):
    page = await opened(browser, prelude=GATES)
    await put(page, 'share.json', small('On the share'))
    await file_opened(page, 'share.json')
    await page.need(TITLE + " === 'On the share'", 'the file is not opened')
    await new(page)
    row = "[...document.querySelectorAll('.graph-blank-files button')].find((b) => b.textContent === 'share.json')"
    await page.need(row, 'the file is not offered on the empty diagram')
    for way in ('the note on the empty diagram', 'Open…'):
        await shut(page, 'file:share.json')
        if way == 'Open…':
            await file_opened(page, 'share.json')
        else:
            await page.click(row)
        await at(page, 'file:share.json', 'by %s the file is not asked for' % way)
        await page.pick(DECAY)
        await page.need(TITLE + " === 'Exponential decay'", 'the example is not opened')
        await call(page, 'Worked on meanwhile')
        await page.ev("document.querySelector('#flash').replaceChildren(); true")
        await let(page, 'file:share.json')
        told = await page.wait("%s.some((t) => /^share\\.json was not opened: another model was asked for after it/.test(t))" % SAID, 10)
        page.check(told and await page.ev(NAME) == 'Worked on meanwhile', 'by %s the slow file opens over %r; said: %s' % (way, await page.ev(NAME), await page.ev(SAID)))
        await new(page)
    await page.quiet()


# --- files that are not as they should be ---------------------------------------------------------------------------------

async def a_folder_dropped(browser):
    page = await opened(browser)
    await call(page, 'An afternoon')
    with tempfile.TemporaryDirectory(prefix='kompartment-files-') as folder:
        os.mkdir(os.path.join(folder, 'My models'))
        with open(os.path.join(folder, 'real.json'), 'w') as f:
            f.write(json.dumps({'name': 'Off the disk', 'compartments': [{'name': 'A', 'initial': '1'}], 'simulation': {'end_time': 10}}))
        for name, seen in (('My models', "/^My models is a folder/.test(%s)" % NOTICE), ('real.json', TITLE + " === 'Off the disk'")):
            data = {'items': [], 'files': [os.path.join(folder, name)], 'dragOperationsMask': 1}
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await page.cmd('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 450, 'data': data})
            page.check(await page.wait(seen, 10), '%s dropped: %r, and %r is open' % (name, await page.ev(NOTICE), await page.ev(TITLE)))
            if name == 'My models':
                page.check(await page.ev(TITLE) == 'An afternoon' and not await page.ev(PROBLEMS), 'the folder leaves %r with %r' % (await page.ev(TITLE), await page.ev(PROBLEMS)))
    await page.quiet()


#: An example with something changed, as the text of a file.
CHANGED = "await (async () => { const m = await (await fetch('/kompartment/examples/%s')).json(); m.name = 'Odd'; %s return JSON.stringify(m); })()"
#: A mistake in what draws the table of inputs, made once, when `__raises` is set.
RAISES = """(() => { for (const how of ['append', 'replaceChildren']) {
  const real = Element.prototype[how];
  Element.prototype[how] = function (...a) {
    if (window.__raises && this.closest?.('#panel-inputs')) { window.__raises = false; window.__raised = true; throw new TypeError('planted in the drawing'); }
    return real.apply(this, a);
  };
} })();"""


async def one_that_is_not_opened(browser):
    page = await opened(browser)
    await call(page, 'An afternoon')
    for what, text in (('a plain number where a list is due', words(json.dumps({'name': 'Odd', 'compartments': [{'name': 'A'}, {'name': 'B'}], 'block_reductions': [{'name': 'Total', 'targets': 5}]}))),
                       ('no model at all', words('{"name": "Odd"')),
                       ('a text where the blocks are due', words(json.dumps({'name': 'Odd', 'compartments': 'A, B'})))):
        await put(page, 'odd.json', text)
        await page.ev("document.querySelector('#error').textContent = ''; true")
        await file_opened(page, 'odd.json')
        if await page.wait('%s === "Odd"' % NAME, 1.5):
            page.check(what.startswith('a plain'), '%s: it is opened' % what)
            await page.click(BACK)
        else:
            page.check(await page.wait('/odd\\.json|problem|could not|not valid/i.test(%s + %s)' % (PROBLEMS, NOTICE), 10), '%s: nothing is said: %r, %r' % (what, await page.ev(PROBLEMS), await page.ev(NOTICE)))
        page.check(await page.wait("%s === 'An afternoon'" % NAME, 5) and await page.ev(SAVE) == 'Save… *', '%s: the model that was open is %s, %s' % (what, await page.ev(NAME), await page.ev(SAVE)))


async def one_that_is_not_drawn(browser):
    page = await opened(browser, '?model=%s&tab=inputs' % FOUR, prelude=RAISES)
    # Numbers left blank or written as text, a list without its indices: gaps, which open and are shown.
    for file, change, holds in (('biosphere.json', "m.parameters[3].entries[1].pdf.params.min = '';", 15), ('biosphere.json', "m.parameters[3].entries[1].pdf.params.min = '0.00001';", 15),
                                ('scenarios.json', 'delete m.index_lists[0].indices;', 1)):
        await call(page, 'An afternoon')
        await put(page, 'odd.json', CHANGED % (file, change))
        await file_opened(page, 'odd.json')
        page.check(await page.wait("%s === 'Odd'" % NAME, 10), '%s: it is not opened: %r' % (change, await page.ev(PROBLEMS)))
        page.check(await page.wait("document.querySelectorAll('#panel-inputs tbody tr').length >= %d" % holds, 5), '%s: the table holds %s rows' % (change, await page.ev("document.querySelectorAll('#panel-inputs tbody tr').length")))
        page.check('An afternoon was put aside' in (await page.ev(ASIDE) or ''), '%s: the line says %s' % (change, await page.ev(ASIDE)))
        await page.click(BACK)
        page.check(await page.wait("%s === 'An afternoon'" % NAME, 5), '%s: the model before it is not back' % change)
    # Whatever it is that cannot be drawn: the model before it is had again, and Undo offers nothing of it over the new one.
    await call(page, 'The whole afternoon')
    await put(page, 'odd.json', CHANGED % ('biosphere.json', ''))
    await page.ev('window.__raises = true')
    await file_opened(page, 'odd.json')
    await page.need('window.__raised', 'nothing raised as the file was drawn')
    page.check(await page.wait("%s.includes('The whole afternoon')" % KEPT, 5), 'the model that was open is not under Put aside: %s' % await page.ev(KEPT))
    page.check(await page.ev("document.querySelector('#undo').disabled"), 'Undo offers %s over a file that could not be drawn' % await page.ev("document.querySelector('#undo').title"))
    page.check(await page.wait("/[Ww]rong|planted|could not/.test(%s + %s + (document.querySelector('#fault-line:not([hidden])')?.textContent ?? ''))" % (PROBLEMS, NOTICE), 5),
               'nothing is said of what could not be drawn')
    await page.ev('window.__errors.length = 0; true')
    await page.reload()
    await page.need(IDLE, 'the page is not ready again')
    page.check(await page.wait("%s.includes('The whole afternoon') || (%s ?? '').includes('The whole afternoon')" % (KEPT, OFFER), 10), 'loaded again, the afternoon is nowhere: %s, %s' % (await page.ev(KEPT), await page.ev(OFFER)))


#: Two files dropped together, from two folders: a made-up drop has no handles of its own, so they are given to it, each
#: item answering with that of its own file, as the browser's do.
DROP = """(async (specs) => {
  const root = await navigator.storage.getDirectory(), files = [], handles = [];
  for (const [folder, name, text] of specs) {
    const handle = await (await root.getDirectoryHandle(folder, { create: true })).getFileHandle(name, { create: true });
    const to = await handle.createWritable(); await to.write(text); await to.close();
    files.push(await handle.getFile()); handles.push(handle);
  }
  const given = new DataTransfer(); for (const f of files) given.items.add(f);
  const items = [...given.items]; items.forEach((it, i) => { it.getAsFileSystemHandle = async () => handles[i]; });
  Object.defineProperty(given, 'items', { value: items });
  const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: given });
  Object.defineProperty(drop, 'dataTransfer', { value: given });
  document.querySelector('#graph').dispatchEvent(drop);
  return true;
})(%s)"""
IN_FOLDER = """(async (folder, name) => { const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder);
  return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()).name; })(%s, %s)"""


async def two_of_one_name(browser):
    page = await opened(browser, '?model=%s' % DECAY)
    model = lambda name: json.dumps({'name': name, 'compartments': [{'name': 'A', 'initial': '1'}], 'simulation': {'end_time': 10}})
    await page.ev(DROP % words([['2025', 'model.json', model('Year 2025')], ['2026', 'model.json', model('Year 2026')]]))
    await page.need("%s === 'Year 2025'" % NAME, 'the first of the two is not opened')
    await call(page, 'Year 2025, changed')
    await save(page)
    page.check(await page.wait("%s === 'Save'" % SAVE, 10) and await page.ev(SHUT), 'it asks: %s, %s' % (await page.ev(WINDOWS), await page.ev(SAVE)))
    holds = [await page.ev(IN_FOLDER % (words(folder), words('model.json'))) for folder in ('2025', '2026')]
    page.check(holds == ['Year 2025, changed', 'Year 2026'], 'the two files hold %s' % holds)
    page.check(await page.ev('window.__files') == [], 'it asked where: %s' % await page.ev('window.__files'))
    await page.quiet()


# --- links ------------------------------------------------------------------------------------------------------------------

LINK = """(async () => { const { encodeModel } = await import('/kompartment/src/io/applink.js');
  const m = await (await fetch('/kompartment/examples/decay-chain.json')).json(); m.name = %s; const code = await encodeModel(m);
  return code.startsWith('#') ? code : '#m=' + code; })()"""


async def a_links_address(browser):
    first = await opened(browser)
    code, other = await first.ev(LINK % words('From the link')), await first.ev(LINK % words('Another link'))
    await first.close()

    async def linked(how):
        page = await browser.open('?theme=light' + code, files=True)
        await page.need("%s === 'From the link'" % NAME, '%s: the link is not opened' % how)
        page.check(await page.ev('location.hash') == code, '%s: the address does not have the model that is on screen' % how)
        return page

    # Saved, and still the link's: edited after that, it is the reader's own.
    page = await linked('saved')
    await save(page, 'mine.json')
    await said(page, 'Saved mine.json', 'the model was not saved')
    page.check(await page.ev('location.hash') == code, 'saved as it is, the model is taken out of the address')
    await call(page, 'My work of the day')
    page.check(await page.wait("location.hash === ''", 5), 'saved and edited, the address goes on holding the old model')
    page.check(await page.wait(HELD % words('My work of the day'), 10), 'the edited model is not kept')
    await page.reload()
    page.check('My work of the day' in (await offered(page, 20) or ''), 'loaded again, the work is not offered: %r, with %s open' % (await page.ev(OFFER), await page.ev(NAME)))
    await page.quiet()
    await page.close()
    # Another in its place.
    page = await linked('another')
    await page.pick(FOUR)
    await page.need("!/From the link/.test(%s)" % NAME, 'the other did not open')
    page.check(await page.wait("location.hash === ''", 5), 'the address goes on holding the link over another model')
    # And a link pasted into the address of a page that is open: the browser changes only what is after the #.
    await call(page, 'What I was at')
    await page.ev('location.hash = %s; true' % words(other))
    page.check(await page.wait("%s === 'Another link'" % NAME, 15), 'a link pasted into the address is not opened: %s' % await page.ev(NAME))
    page.check('What I was at was put aside' in (await page.ev(ASIDE) or ''), 'the model it replaced is not put aside: %s' % await page.ev(ASIDE))
    await page.quiet()
    await page.close()


FRAME = "document.querySelector('#komp-frame')?.contentDocument"


async def on_the_sites_page(browser):
    """The same where the tool stands in the site's own page, whose address is the one a reader has in front of them."""
    first = await opened(browser)
    code, other = await first.ev(LINK % words('From the link')), await first.ev(LINK % words('Another link'))
    await first.close()
    page = await opened(browser)
    # The site's page has a map in its foot: nothing is asked of the network.
    await page.cmd('Network.setBlockedURLs', {'urls': ['https://*']})
    await page.cmd('Page.navigate', {'url': SITE + '/kompartment.html' + code})
    title = FRAME + "?.querySelector('#title')?.textContent"
    await page.need("%s === 'From the link'" % title, 'the tool in the site\'s page does not open the link')
    page.check(await page.ev('location.hash') == code, 'the site\'s address does not have the link')
    await page.ev("%s.querySelector('#title').click(); true" % FRAME)
    await page.need("%s.activeElement?.id === 'model-name'" % FRAME, 'the name did not take the keyboard')
    await page.ev("document.querySelector('#komp-frame').contentWindow.focus(); %s.querySelector('#model-name').select(); true" % FRAME)
    await page.type('My work of the day')
    await page.key('Enter')
    await page.need("%s === 'My work of the day'" % title, 'the name was not taken')
    page.check(await page.wait("location.hash === ''", 5), 'edited, the site\'s address goes on holding the link: %s' % (await page.ev('location.hash'))[:20])
    page.check(await page.wait(HELD % words('My work of the day'), 10), 'the edited model is not kept')
    await page.cmd('Page.reload')
    offer = "((b) => (b && !b.hidden ? b.textContent : ''))(%s?.querySelector('#draft-offer'))" % FRAME
    page.check(await page.wait("%s.includes('My work of the day')" % offer, 20), 'loaded again, the work is not offered, with %s open' % await page.ev(title))
    await page.ev('location.hash = %s; true' % words(other))
    page.check(await page.wait("%s === 'Another link'" % title, 15), 'a link pasted into the site\'s address is not opened: %s' % await page.ev(title))


# --- saving -----------------------------------------------------------------------------------------------------------------

#: The browser's own dialog, up until `__answer(name)` or `__answer(null)`, and a second one refused while it is; and what is
#: sent to the downloads folder.
STAYS = """(() => { let up = null; window.__asked = 0; window.__downloads = [];
  window.__answer = async (name) => { const was = up; up = null; if (!was) return false;
    if (!name) was.no(new DOMException('closed', 'AbortError')); else was.yes(await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true })); return true; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__downloads.push(this.download); return; } click.call(this); };
  addEventListener('DOMContentLoaded', () => { window.showSaveFilePicker = () => { window.__asked += 1;
    return up ? Promise.reject(new DOMException('File picker already active.', 'NotAllowedError')) : new Promise((yes, no) => { up = { yes, no }; }); }; }); })();"""


async def asked_once(browser):
    # The question whether to write over somebody else's.
    page = await opened(browser)
    await put(page, 'a.json', small('First'))
    await file_opened(page, 'a.json')
    await page.need("%s === 'First'" % NAME, 'the file is not opened')
    await call(page, 'Mine')
    await page.ev('new Promise((r) => setTimeout(r, 30))')
    await put(page, 'a.json', small('Somebody else\'s'))
    await save(page)
    await page.need('%s.length === 1' % ASKED, 'it does not ask before it writes over what somebody else wrote')
    asks = (await page.ev(ASKED))[0]
    page.check('a.json has changed since this model was last read from it or saved there' in asks and 'or as another model from this one' in asks, 'it asks: %s' % asks)
    await page.key('s', META)
    await page.key('s', META)
    await page.ev('new Promise((r) => setTimeout(r, 400))')
    page.check(await page.ev('%s.length' % ASKED) == 1, '⌘S again: %s questions, one over the other' % await page.ev('%s.length' % ASKED))
    await page.click(ANSWER % words('Cancel'))
    await said(page, 'a.json was left as it is', 'it is not said that the file was left')
    page.check((await inside(page, 'a.json'))['name'] == 'Somebody else\'s', 'the file was written all the same')
    await save(page)
    await page.need('%s.length === 1' % ASKED, 'it does not ask again')
    await page.click(ANSWER % words('Replace it'))
    await said(page, 'Saved a.json', 'the file was not written')
    page.check((await inside(page, 'a.json'))['name'] == 'Mine' and await page.ev(SAVE) == 'Save', 'the file holds %s' % (await inside(page, 'a.json'))['name'])
    await page.quiet()
    # The browser's dialog for where to put a model that is in no file.
    page = await opened(browser, prelude=STAYS)
    await call(page, 'In no file')
    await page.key('s', META)
    await page.need('window.__asked === 1', 'the browser is not asked where')
    await page.key('s', META)
    await page.ev('new Promise((r) => setTimeout(r, 400))')
    page.check(await page.ev('window.__downloads') == [], '⌘S twice: a copy goes to the downloads folder behind the dialog: %s' % await page.ev('window.__downloads'))
    page.check(await page.ev(SAVE) == 'Save… *' and 'Saved' not in await page.ev(NOTICE), '⌘S twice: %s, %s' % (await page.ev(SAVE), await page.ev(NOTICE)))
    await page.ev('window.__answer(null)')
    await page.ev('new Promise((r) => setTimeout(r, 200))')
    page.check(await page.ev(SAVE) == 'Save… *', 'the dialog closed, the model is taken to be saved')
    await page.key('s', META)
    await page.need('window.__asked >= 2', 'the browser is not asked again')
    await page.need('window.__answer("in.json")', 'no dialog is up')
    await said(page, 'Saved in.json', 'the file chosen is not written')
    page.check((await inside(page, 'in.json'))['name'] == 'In no file' and await page.ev('window.__downloads') == [], 'it went to %s' % await page.ev('window.__downloads'))
    await page.quiet()


async def refused(browser):
    page = await opened(browser, prelude=GATES)
    await put(page, 'a.json', small('First'))
    await file_opened(page, 'a.json')
    await page.need("%s === 'First'" % NAME, 'the file is not opened')
    await call(page, 'Mine')
    # It may not be written, and the dialog that comes instead is closed: the button promises that file no more.
    await page.ev("window.__refuse = 'a.json'; window.__files.length = 0; window.__next = null; true")
    await page.key('s', META)
    page.check(await page.wait("%s === 'Save… *'" % SAVE, 10), 'the button goes on promising a file that may not be written: %s' % await page.ev(SAVE))
    page.check(any('a.json could not be written to' in n for n in await page.ev(SAID)), 'it is not said: %s' % await page.ev(SAID))
    # The same once another model is open: the words are of the one that was to be saved.
    await shut(page, 'begin:a.json')
    await page.ev("window.__next = 'a.json'; true")
    await page.key('s', META)
    await at(page, 'begin:a.json', 'the file is not being written')
    await page.pick(FOUR)
    await page.need("!/Mine/.test(%s)" % NAME, 'the other did not open')
    await let(page, 'begin:a.json')
    page.check(await page.wait('/Could not write a\\.json/.test(%s)' % PROBLEMS, 10), 'the problem does not name the file: %s' % await page.ev(PROBLEMS))
    says = await page.ev(PROBLEMS)
    page.check('“Mine”' in says and 'Put aside' in says and 'Try Save' not in says, 'the problem is told as the open model\'s: %s' % says)


# --- what is kept -----------------------------------------------------------------------------------------------------------

async def deleted(browser):
    page = await opened(browser)
    await call(page, 'Work of today')
    await new(page)
    await page.need('/Work of today was put aside/.test(%s)' % ASIDE, 'the line does not offer the model')
    await page.pick('start')
    await page.click("document.querySelector('dialog[open] .start-drop')")
    await page.click(ANSWER % words('Delete it'))
    await page.need("!document.querySelector('dialog[open] .start-drop')", 'the model is still in the start window')
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    page.check(await page.ev(ASIDE) is None and await page.ev(KEPT) == [], 'a model that was deleted is offered: %s, %s' % (await page.ev(ASIDE), await page.ev(KEPT)))
    # A draft of a window that is gone, likewise.
    other = await opened(browser, '?model=%s' % DECAY)
    await call(other, 'Left in a tab')
    await other.need(HELD % words('Left in a tab'), 'no draft is kept')
    await other.close()
    page = await opened(browser, '?')
    page.check('Left in a tab' in (await offered(page, 20) or ''), 'the draft is not offered')
    await page.pick('start')
    await page.click("document.querySelector('dialog[open] .start-drop')")
    await page.click(ANSWER % words('Delete it'))
    await page.need("!document.querySelector('dialog[open] .start-drop')", 'the draft is still in the start window')
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    page.check(await page.ev(OFFER) is None, 'a draft that was deleted is offered: %s' % await page.ev(OFFER))
    await page.quiet()


async def typed(browser):
    page = await opened(browser)
    await page.click("document.querySelector('#title')")
    await page.need("document.activeElement?.id === 'model-name'", 'the name did not take the keyboard')
    await page.key('a', META)
    await page.type('Typed and not left')
    await page.reload()
    page.check('Typed and not left' in (await offered(page, 20) or ''), 'what was in the box as the page was loaded again is lost: %r' % await page.ev(OFFER))
    await page.click(OFFER_BUTTON % '"Restore"')
    page.check(await page.wait("%s === 'Typed and not left'" % NAME, 10), 'the draft does not bring it back')
    await page.quiet()


#: No room: what is written to the browser's database is taken and then given up, as on a full disk.
FULL = """(() => { const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if (!localStorage.getItem('__full')) return put.apply(this, a);
    const tx = this.transaction, asked = put.apply(this, a);
    Object.defineProperty(tx, 'error', { get: () => new DOMException('full', 'QuotaExceededError'), configurable: true });
    tx.abort();
    return asked;
  }; })();"""
WEIGHTY = "JSON.stringify({ name: %s, _kept: 'x'.repeat(4e6), compartments: [{ name: 'A', initial: '1' }], simulation: { end_time: 10 } })"


async def no_room(browser):
    page = await opened(browser, prelude=FULL)
    await page.ev("localStorage.setItem('__full', '1'); true")
    # A small model is kept beside the database, and is there at the next visit.
    await call(page, 'Work of today')
    await new(page)
    page.check('it is under Put aside' in (await page.ev(ASIDE) or ''), 'the line says %s' % await page.ev(ASIDE))
    await page.reload()
    page.check(await page.wait("%s.includes('Work of today')" % KEPT, 15), 'loaded again, a model said to be put aside is gone: %s' % await page.ev(KEPT))
    # A large one is in this window only, and that is said.
    await put(page, 'a.json', WEIGHTY % words('Model A'))
    await put(page, 'b.json', WEIGHTY % words('Model B'))
    for name, file in (('Model A', 'a.json'), ('Model B', 'b.json')):
        await file_opened(page, file)
        await page.need('%s === %s' % (NAME, words(name)), 'the file is not opened')
        await page.ev("document.querySelector('#flash').replaceChildren(); true")
        await call(page, name + ', an hour of work')
        page.check(await page.wait('%s.some((one) => /not being kept/.test(one))' % SAID, 15), '%s: it is not said that it is not being kept: %s' % (name, await page.ev(SAID)))
    await new(page)
    page.check(await page.wait("/in this window only/.test(%s)" % ASIDE, 10), 'a model that is kept nowhere is said to be kept: %s' % await page.ev(ASIDE))
    await page.quiet()


#: What is under *Put aside* and among the drafts in the browser's database, by title.
STORED = """(async () => { const out = [];
  for (const [name, store] of [['kompartment.aside', 'models'], ['kompartment.drafts', 'about']]) {
    if (!(await indexedDB.databases()).some((d) => d.name === name)) continue;
    const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
    out.push(...await new Promise((r) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => r(q.result.map((e) => name.split('.')[1] + ': ' + (e.title ?? e.meta?.title))); }));
    db.close();
  }
  return out; })()"""


async def large_and_back(browser):
    page = await opened(browser, '?')
    await put(page, 'big.json', "JSON.stringify({ name: 'Assessment', simulation: { end_time: 10 }, compartments: [{ name: 'A', initial: '1' }], _kept: 'x'.repeat(1e7) })")
    await file_opened(page, 'big.json')
    await page.need("%s === 'Assessment'" % NAME, 'the file is not opened')
    await call(page, 'Assessment, a day of work')
    await page.need(HELD % words('Assessment, a day of work'), 'no draft is kept of it')
    await new(page)
    await page.need("(async () => { const s = await %s; return s.includes('aside: Assessment, a day of work') && !s.some((x) => x.startsWith('drafts')); })()" % STORED, 'the model is not put aside in the database')
    # Back, and the page gone a moment after.
    await page.click(BACK)
    await page.need("%s === 'Assessment, a day of work'" % NAME, 'the model is not back')
    await page.reload()
    page.check(await page.wait("%s.includes('Assessment, a day of work') || (%s ?? '').includes('Assessment, a day of work')" % (KEPT, OFFER), 25),
               'loaded again at once, the model is nowhere: %s, %s' % (await page.ev(STORED), await page.ev(OFFER)))


#: Another page's long writing in the database of drafts, for so many milliseconds.
BUSY = """(async (ms) => { const db = await new Promise((r) => { const q = indexedDB.open('kompartment.drafts'); q.onsuccess = () => r(q.result); });
  const tx = db.transaction(['about', 'models'], 'readwrite'), end = performance.now() + ms;
  const spin = () => { tx.objectStore('about').get('x').onsuccess = () => { if (performance.now() < end) spin(); }; }; spin();
  tx.oncomplete = () => { window.__over = true; }; return true; })(%d)"""


async def whose_file(browser):
    """A draft that found its place in localStorage only, with an older one of the same window's in the database."""
    beside = await opened(browser, '?')
    page = await opened(browser)
    await put(page, 'a.json', small('Model A'))
    await file_opened(page, 'a.json')
    await page.need("%s === 'Model A'" % NAME, 'the file is not opened')
    await call(page, 'Model A, a month of work')
    await save(page)
    await said(page, 'Saved a.json', 'the model was not saved')
    await page.need(HELD % words('Model A, a month of work'), 'no draft is kept')
    await beside.ev(BUSY % 3000)
    await new(page)
    await call(page, 'Scratch')
    await page.close()
    await beside.need('window.__over', 'the other page goes on writing')
    third = await opened(browser, '?')
    page = third
    page.check('Scratch' in (await offered(page, 20) or ''), 'the draft is not offered: %s' % await page.ev(OFFER))
    await page.click(OFFER_BUTTON % '"Restore"')
    await page.need("%s === 'Scratch'" % NAME, 'the draft is not restored')
    page.check(await page.ev(SAVE) == 'Save… *', 'a model that was in no file has one: %s' % await page.ev(SAVE))
    await save(page, 'scratch.json')
    await said(page, 'Saved scratch.json', 'it does not ask where: %s' % await page.ev(NOTICE))
    page.check((await inside(page, 'a.json'))['name'] == 'Model A, a month of work', 'the file of the other model holds %s' % (await inside(page, 'a.json'))['name'])
    await page.quiet()


async def written_to_since(browser):
    page = await opened(browser, '?')
    await put(page, 'a.json', small('Version 1'))
    await file_opened(page, 'a.json')
    await page.need("%s === 'Version 1'" % NAME, 'the file is not opened')
    await page.need(HELD % words('Version 1'), 'no draft is kept')
    await page.ev('new Promise((r) => setTimeout(r, 30))')
    await put(page, 'a.json', small('Version 2'))
    await page.reload()
    page.check('Version 1' in (await offered(page, 20) or ''), 'the model is not offered: %s' % await page.ev(OFFER))
    await page.click("document.querySelector('#draft-offer button')")
    await page.need("%s === 'Version 1'" % NAME, 'the model is not opened again')
    page.check(await page.wait('%s.some((one) => /a\\.json has been written to since, and no longer holds the model on screen/.test(one))' % SAID, 10), 'it is not said that the file holds something else: %s' % await page.ev(SAID))
    page.check(await page.wait("%s === 'Save *'" % SAVE, 5), 'the model is taken to be in the file: %s' % await page.ev(SAVE))
    # The way to what the file holds now.
    await page.click("[...document.querySelectorAll('#flash .flash-act')].find((b) => b.textContent === 'Open a.json')")
    page.check(await page.wait("%s === 'Version 2'" % NAME, 10), 'the notice does not open what the file holds')
    await page.quiet()


async def an_archive(browser):
    page = await opened(browser)
    await page.ev("""(async () => { const { zip } = await import('/kompartment/src/io/zip.js'), enc = (t) => new TextEncoder().encode(t);
      const model = await (await fetch('/kompartment/examples/decay-chain.json')).json(); model.name = 'With its notes';
      const bytes = await zip([{ name: 'model.json', bytes: enc(JSON.stringify(model)) }, { name: 'notes.txt', bytes: enc('what the reviewer said') }]);
      const to = await (await (await navigator.storage.getDirectory()).getFileHandle('site.json', { create: true })).createWritable(); await to.write(bytes); await to.close(); return true; })()""")
    await file_opened(page, 'site.json')
    await page.need("%s === 'With its notes'" % NAME, 'an archive that goes by the name of a .json is not opened')
    page.check(await page.ev(SAVE) == 'Save…', 'Save promises to write to the archive: %s' % await page.ev(SAVE))
    await call(page, 'With its notes, changed')
    await save(page, 'other.json')
    await said(page, 'Saved other.json', 'it does not ask where')
    page.check((await page.ev("window.__read('site.json')"))[:2] == 'PK', 'the archive has the bare model written over it')
    await page.quiet()


async def numbers_as_text(browser):
    """Two files that differ in one thing: whether the numbers of a distribution stand as numbers or as text."""
    page = await opened(browser, '?')
    tables = []
    for name, how in (('Numbers', float), ('Text', str)):
        model = {'name': name, 'compartments': [{'name': 'A', 'initial': '1000'}], 'transfers': [{'name': 'Out', 'from': 'A', 'to': None, 'rate': 'k'}],
                 'parameters': [{'name': 'k', 'value': '0.05', 'pdf': {'kind': 'triang', 'params': {'min': how(0.05), 'mode': how(0.2), 'max': how(0.4)}}}],
                 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 11, 'time_unit': 'year', 'iterations': 60, 'seed': 1, 'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-6}}
        await put(page, 'k.json', words(json.dumps(model)))
        await file_opened(page, 'k.json')
        await page.need('%s === %s' % (NAME, words(name)), 'the file is not opened')
        await page.command('Probabilistic…', "document.querySelector('dialog[open] .prob-summary')")
        await page.click("[...document.querySelectorAll('dialog[open] button.primary')].at(-1)")
        await page.need("%s.some((one) => /realisations in/.test(one))" % SAID, 'the sample is not drawn')
        await page.tab('table')
        await page.need("document.querySelectorAll('#table-body table tr').length > 10", 'there is no table of it')
        tables.append(await page.ev("[...document.querySelectorAll('#table-body table tr')].map((r) => [...r.children].map((c) => c.textContent.trim()))"))
        await page.tab('build')
        await page.ev("document.querySelector('#flash').replaceChildren(); true")
    page.check(tables[0] == tables[1], 'numbers written as text give another sample: %s against %s' % (tables[0][-1], tables[1][-1]))
    page.check(len({row[-1] for row in tables[0][1:]}) > 5, 'the sample does not vary: %s' % tables[0][-1])
    await page.quiet()


# --- blocks of another file, and a browser that keeps nothing ---------------------------------------------------------------

#: The button of the window for importing blocks that imports the two of `two_blocks`, and those blocks in the model.
IMPORT_THEM = "[...document.querySelectorAll('dialog[open] button')].find((b) => /^Import 2 blocks/.test(b.textContent.trim()))"
IMPORTED = "['Zeta', 'Eta'].map((n) => !!document.querySelector('#blocklist .trow[data-key=\"b:' + n + '\"]'))"


async def two_blocks(page):
    """The window for importing blocks, on a file of two, which have just been ticked once more."""
    with tempfile.TemporaryDirectory(prefix='kompartment-files-') as folder:
        path = os.path.join(folder, 'other.json')
        with open(path, 'w') as f:
            f.write(json.dumps({'name': 'Other', 'compartments': [{'name': 'Zeta', 'initial': '3'}, {'name': 'Eta', 'initial': '1'}], 'simulation': {'end_time': 10}}))
        await importing(page, path)
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'All')")


async def an_import_held(browser):
    """What the result would be is worked out a moment after a tick, and the window drawn again with it: not under a button that is held."""
    page = await opened(browser)
    await two_blocks(page)
    await page.click(IMPORT_THEM, held=.8)
    await page.need(SHUT, 'the button did nothing: it was held while the window was drawn again')
    page.check(await page.wait(IMPORTED + '.every(Boolean)', 5), 'the blocks imported are in the model: %s' % await page.ev(IMPORTED))
    await page.quiet()


async def undo_behind_an_import(browser):
    page = await opened(browser)
    await call(page, 'Edited name')
    await two_blocks(page)
    # The keyboard is on a button now, where nothing is typed.
    await page.key('z', META)
    await page.wait('false', 0.3)
    page.check(await page.ev(TITLE) == 'Edited name', '⌘Z behind the window goes back to %r' % await page.ev(TITLE))
    await page.click(IMPORT_THEM)
    await page.need(SHUT, 'the window stays')
    page.check(await page.wait(IMPORTED + '.every(Boolean)', 5), 'the blocks imported are in the model: %s' % await page.ev(IMPORTED))
    await page.key('z', META)
    page.check(await page.wait('!%s.some(Boolean)' % IMPORTED, 5) and await page.ev(TITLE) == 'Edited name', 'taken back, the blocks are there: %s' % await page.ev(IMPORTED))
    await page.quiet()


async def another_file(browser):
    """The wrong file picked for an import: the next is asked for from the same window, and nothing of the first comes with it."""
    page = await opened(browser)
    names = "[...document.querySelectorAll('dialog[open] .imp-row')].map((r) => r.title).filter(Boolean)"
    with tempfile.TemporaryDirectory(prefix='kompartment-files-') as folder:
        def donor(name, block):
            path = os.path.join(folder, name)
            with open(path, 'w') as f:
                f.write(json.dumps({'name': name[:-5], 'compartments': [{'name': block, 'initial': '3'}], 'simulation': {'end_time': 10}}))
            return path
        first, second = donor('first.json', 'Zeta'), donor('second.json', 'Eta')
        was = await page.model()
        await importing(page, first)
        page.check(await page.ev(names) == ['Zeta'], 'of the first file the window lists %s' % await page.ev(names))
        await page.click("[...document.querySelectorAll('dialog[open] .imp-foot button')].find((b) => b.textContent.trim() === 'Another file…')")
        await page.need("!document.querySelector('dialog[open]') && !!document.querySelector('#file-picker')", 'another file is not asked for')
        root = (await page.cmd('DOM.getDocument'))['result']['root']['nodeId']
        box = (await page.cmd('DOM.querySelector', {'nodeId': root, 'selector': '#file-picker'}))['result']['nodeId']
        await page.cmd('DOM.setFileInputFiles', {'files': [second], 'nodeId': box})
        page.check(await page.wait("%s.join() === 'Eta'" % names, 10), 'of the second file the window lists %s' % await page.ev(names))
        page.check('second' in await page.ev("document.querySelector('dialog[open]').textContent"), 'the window does not say which file it is of')
        await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => /^Import 1 block/.test(b.textContent.trim()))")
        await page.need(SHUT, 'the window stays')
    now = await page.model()
    page.check([c['name'] for c in now['compartments']] == [c['name'] for c in was['compartments']] + ['Eta'], 'the model has %s' % [c['name'] for c in now['compartments']])
    await page.quiet()


#: What a browser has raised where a page may keep nothing at all: asking for the database is a fault already.
KEEPS_NOTHING = """for (const what of ['indexedDB', 'localStorage', 'sessionStorage']) Object.defineProperty(window, what, { configurable: true,
  get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });"""


async def a_browser_that_keeps_nothing(browser):
    page = await opened(browser, prelude=KEEPS_NOTHING)
    page.check(await page.ev("(() => { try { return !window.indexedDB; } catch { return true; } })()"), 'the browser of the test keeps things')
    await page.key('Enter', META)
    page.check(await page.wait(RAN, 30), 'the model does not run')
    await call(page, 'Kept in a file')
    await save(page, 'kept.json')
    page.check(await page.wait("window.__files.length > 0 && !document.querySelector('#save').classList.contains('is-unsaved')", 10) and (await inside(page, 'kept.json'))['name'] == 'Kept in a file', 'the model is not saved: %s' % await page.ev(SAVE))
    await new(page)
    page.check(await page.ev("!document.querySelector('#fault-line:not([hidden])')"), 'the tool speaks of a fault: %s' % await page.ev("document.querySelector('#fault-line')?.textContent"))
    await page.quiet()


main(before_the_first_model, a_slow_drive, one_that_is_not_opened, a_folder_dropped, one_that_is_not_drawn, two_of_one_name, a_links_address,
     on_the_sites_page, asked_once, refused, deleted, typed, no_room, large_and_back, whose_file, written_to_since, an_archive, numbers_as_text,
     another_file, an_import_held, undo_behind_an_import, a_browser_that_keeps_nothing)
