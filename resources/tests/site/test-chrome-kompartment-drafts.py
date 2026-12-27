"""Kompartment: work that is in no file yet is not lost, and Save does what it says.

Every window keeps a draft of the model in it in the browser's own database (kompartment/src/ui/autosave.js), and the
button beside it says whether there is anything to save. With real presses and keys:

  - a first visit, an example as it comes, one edited back to what it was and New as it comes offer nothing after a reload;
  - a model edited and loaded again a moment later is offered back in one line, and Restore brings it back with the edit
    and with the mark on Save; the edit was younger than the pause the draft waits for;
  - an edit applied in the JSON tab is in the draft and on the Save button, and leaves Run owing a run;
  - two windows keep a draft each: neither writes over the other's, and neither offers the other's while it is open;
  - a window closed with unsaved changes is offered in the next one that opens, once, and stays in the list at the top;
    one that crashed is as well; Discard lets it go;
  - a model of nine megabytes, which no draft in localStorage could hold, comes back after a reload; its draft waits longer
    for a pause, and is written all the same while somebody goes on changing it;
  - a draft that an earlier version of the tool left in localStorage is offered, restored and taken out of there;
  - a block moved is a change to save, and undoing the move is not;
  - *Save to* in the Save window writes to the file the model is in, without asking; a file opened is one to save back to;
  - a file somebody else has written to meanwhile is not written over unasked;
  - a model restored goes on being saved in its file; one that is in its file as it stands is offered with other words;
  - ?model=draft opens what the window was working on; and the page raised nothing;
  - a page left for another, at once or in the middle of writing its draft, leaves nothing standing in the database, which
    would keep every other page waiting in Safari: the next is offered the draft and writes its own, and the page gone
    back to writes what it was in the middle of;
  - a model that another has just taken the place of is there after a reload, though the browser had not written it yet:
    in the list at the top, where a large one is as the draft it had, and the window is offered what it had last;
  - a database that never answers keeps neither ?model=draft nor a small model's draft waiting, and a large model is said
    not to be kept;
  - and a draft that cannot be made is said to be a mistake in the tool, and leaves the one from before it.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import time
from kompartment_driver import IDLE, META, NOTICE, main
from kompartment_files import DRAFTS, HELD, OFFER, OFFER_BUTTON, TITLE, offered

BUTTONS = "[...document.querySelectorAll('#draft-offer button')].map((b) => b.textContent)"
SAVE = "(() => { const b = document.querySelector('#save'); return { label: b.textContent, unsaved: b.classList.contains('is-unsaved'), says: b.title }; })()"
UNSAVED = "document.querySelector('#save').classList.contains('is-unsaved')"
KEPT = "[...document.querySelectorAll('#aside-group option')].map((o) => o.textContent.split(' \\u00b7 ')[0])"
# What the page was in the middle of in the browser's database as it was left, written down after everything the page does
# then: what it has neither taken back nor told to finish. While `__long` is set a write goes on until one of them happens,
# as that of a large model does for a while.
STANDING = """(() => {
  const asked = [], begin = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (stores, mode, ...more) {
    const tx = begin.call(this, stores, mode, ...more), is = { what: (mode || 'readonly') + ' ' + stores, over: false };
    asked.push(is);
    for (const how of ['abort', 'commit']) if (tx[how]) { const does = tx[how]; tx[how] = () => { is.over = true; does.call(tx); }; }
    for (const how of ['complete', 'abort']) tx.addEventListener(how, () => { is.over = true; });
    if (window.__long && mode === 'readwrite') {
      const on = () => { if (window.__long && !is.over) tx.objectStore([].concat(stores)[0]).get('?').onsuccess = on; };
      on();
      window.__writing = true;
    }
    return tx;
  };
  addEventListener('pageshow', (ev) => { window.__kept = ev.persisted; });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sessionStorage.setItem('__standing', JSON.stringify(asked.filter((a) => !a.over).map((a) => a.what)));
  });
})();"""
STOOD = "(() => { const s = sessionStorage.getItem('__standing'); sessionStorage.removeItem('__standing'); return s; })()"
# A database that opens and then answers nothing, which is how one is found that another page keeps waiting.
SILENT = """(() => { const never = () => ({}), store = { get: never, getAll: never, put: never, delete: never, clear: never };
  IDBDatabase.prototype.transaction = () => ({ objectStore: () => store, abort() {}, commit() {}, addEventListener() {} }); })();"""

# A mistake where the model is written out from a timer, which is how a draft is: one, once `__fails` is set.
FAILS = """(() => { const real = JSON.stringify;
  JSON.stringify = function (value, ...rest) {
    if (window.__fails && !window.event && value?.compartments && value.simulation) { window.__fails = false; throw new TypeError('planted in a draft'); }
    return real.call(JSON, value, ...rest);
  }; })();"""


async def named(page, name):
    """The model given a name in the left panel, as a reader names one."""
    await page.click("document.querySelector('#title')")
    await page.need("document.activeElement?.id === 'model-name'", 'the name did not take the keyboard')
    await page.ev("document.activeElement.select()")
    await page.type(name)
    await page.key('Enter')
    await page.need('%s === %s' % (TITLE, json.dumps(name)), 'the model was not named %s' % name)


async def nothing_offered(page):
    """Nothing is, once the look at what is kept is over: it is asked as the page starts, and the list is drawn after it."""
    await page.ev("new Promise((r) => setTimeout(r, 700))")
    return await page.ev(OFFER)


async def first_visits(browser):
    page = await browser.open()
    page.check(await nothing_offered(page) is None, 'a first visit is offered something')
    await page.reload()
    page.check(await nothing_offered(page) is None, 'an empty new model is offered back: %s' % await page.ev(OFFER))
    await page.pick('decay-chain.json')
    await page.need(TITLE + " !== 'New model'", 'the example did not open')
    await page.ev("new Promise((r) => setTimeout(r, 1500))")
    await page.reload()
    page.check(await nothing_offered(page) is None, 'an example as it comes is offered back: %s' % await page.ev(OFFER))
    page.check(await page.ev(DRAFTS) == [], 'drafts are kept of models that need none: %s' % await page.ev(DRAFTS))
    # Edited and edited back it is the example again: a draft there is, and it is the model on the screen.
    await page.go('?model=four-compartment.json')
    was = await page.ev(TITLE)
    await named(page, 'For a moment')
    await page.need(HELD % '"For a moment"', 'the edit is not in the draft')
    await named(page, was)
    await page.need(HELD % json.dumps(was), 'the edit back is not in the draft')
    await page.reload()
    page.check(await nothing_offered(page) is None, 'the model on the screen is offered: %s' % await page.ev(OFFER))
    await page.quiet()


async def reloaded(browser):
    page = await browser.open('?model=four-compartment.json')
    await named(page, 'Loaded again at once')
    # At once: the draft waits a second for the typing to stop.
    await page.reload()
    line = await offered(page)
    page.check(line and 'This tab was working on Loaded again at once' in line and 'not saved to a file' in line, 'the line: %r' % line)
    page.check(await page.ev(BUTTONS) == ['Restore', 'Discard'], 'its buttons: %s' % await page.ev(BUTTONS))
    page.check('Loaded again at once' in await page.ev(KEPT), 'the list at the top is without it: %s' % await page.ev(KEPT))
    # It lines up with what is under it.
    edges = await page.ev("(() => { const a = document.querySelector('#draft-offer').getBoundingClientRect(), b = document.querySelector('.tabs').getBoundingClientRect(); return [a.left - b.left, b.right - a.right]; })()")
    page.check(all(4 <= e <= 24 for e in edges), 'the line does not keep the margins of the panels: %s' % edges)
    await page.click(OFFER_BUTTON % '"Restore"')
    await page.need(TITLE + " === 'Loaded again at once'", 'it was not restored')
    page.check(await page.ev(OFFER) is None, 'the line stands after it was answered')
    page.check(await page.ev(UNSAVED), 'a model restored unsaved has no mark on Save')
    page.check('changes that are in no file' in await page.ev(NOTICE), 'the notice: %r' % await page.ev(NOTICE))
    page.check('Loaded again at once' not in await page.ev(KEPT), 'it is still in the list once it is back')
    # Restored, it is this window's draft, and the one it came from is gone.
    await page.wait('(async () => (await %s).length === 1)()' % DRAFTS)
    page.check([d['title'] for d in await page.ev(DRAFTS)] == ['Loaded again at once'], 'the drafts kept: %s' % await page.ev(DRAFTS))
    page.check(await page.ev("Object.keys(localStorage).filter((k) => k.startsWith('ecolego.draft')).length") == 0,
               'the copy written on the way out was left in localStorage')

    # The JSON tab edits the model as anything else does.
    await page.click("document.querySelector('#run')")
    await page.need(IDLE + " && !document.querySelector('#dirty').classList.contains('is-on')", 'the model did not run')
    await page.apply("m.name = 'Edited as text'; m.parameters = (m.parameters || []).concat([{ name: 'mine', value: 42 }])")
    page.check(await page.ev("document.querySelector('#dirty').classList.contains('is-on')"), 'the text applied leaves Run with nothing owing')
    page.check(await page.ev(UNSAVED), 'the text applied is not a change to save')
    await page.need(HELD % '"Edited as text"', 'the text applied is not in the draft')
    await page.reload()
    page.check('Edited as text' in (await offered(page) or ''), 'the text applied is not offered back')
    # Discarded, it is gone, and not offered by the next page.
    await page.click(OFFER_BUTTON % '"Discard"')
    await page.need(OFFER + ' === null', 'the line stands')
    await page.wait('(async () => (await %s).length === 0)()' % DRAFTS)
    page.check(await page.ev(DRAFTS) == [] and await page.ev(KEPT) == [], 'what was discarded is kept: %s' % await page.ev(DRAFTS))
    await page.reload()
    page.check(await nothing_offered(page) is None, 'what was discarded is offered again')
    await page.quiet()


async def two_windows(browser):
    one = await browser.open('?model=four-compartment.json')
    await named(one, 'Window one')
    two = await browser.open('?model=decay-chain.json')
    await named(two, 'Window two')
    await one.need(HELD % '"Window one"', 'the first window keeps no draft')
    await two.need(HELD % '"Window two"', 'the second window keeps no draft')
    one.check(sorted(d['title'] for d in await one.ev(DRAFTS)) == ['Window one', 'Window two'], 'one draft is written over the other: %s' % await one.ev(DRAFTS))
    three = await browser.open()
    three.check(await nothing_offered(three) is None, 'a window that is open is offered in another: %s' % await three.ev(OFFER))
    three.check(await three.ev(KEPT) == [], 'a window that is open is in the list of another: %s' % await three.ev(KEPT))
    await three.close()
    # Loaded again, each is offered its own.
    await two.reload()
    line = await offered(two)
    two.check(line and 'Window two' in line, 'the second window is offered %r' % line)
    await two.click(OFFER_BUTTON % '"Restore"')
    await two.need(TITLE + " === 'Window two'", 'the second window did not get its own back')
    await two.need(HELD % '"Window two"', 'the second window keeps no draft of what it restored')

    # Closed, it is offered in the next window that opens, and in no other.
    await two.close()
    four = await browser.open()
    line = await offered(four)
    four.check(line and line.startswith('Another tab was working on Window two') and 'not saved to a file' in line, 'the next window is offered %r' % line)
    five = await browser.open()
    five.check(await nothing_offered(five) is None, 'it is offered by every window in turn: %s' % await five.ev(OFFER))
    five.check(await five.ev(KEPT) == ['Window two'], 'the list at the top of the next: %s' % await five.ev(KEPT))
    # From the list, it is brought back too.
    await five.pick(await five.ev("document.querySelector('#aside-group option').value"))
    await five.need(TITLE + " === 'Window two'", 'the list did not bring it back')
    five.check(await five.ev(UNSAVED), 'brought back from the list it has no mark on Save')
    five.check(any(c.get('name') for c in (await five.model())['compartments']), 'it came back empty')
    for page in (four, five):
        await page.quiet()
        await page.close()


async def crashed(browser):
    one = await browser.open('?model=four-compartment.json')
    await named(one, 'Window one')
    await one.need(HELD % '"Window one"', 'the window keeps no draft')
    two = await browser.open('?model=decay-chain.json')
    await named(two, 'Window two')
    await two.need(HELD % '"Window two"', 'the second window keeps no draft')
    # A window that crashed told nobody anything. What it had written down is offered, once the browser has seen that it
    # is gone, which takes it a second.
    await one.send('Page.navigate', {'url': 'chrome://crash'})
    await two.need("(async () => (await navigator.locks.query()).held.length === 1)()", 'the lock of a window that crashed is still held')
    await one.close()
    await two.close()
    three = await browser.open()
    line = await offered(three)
    three.check(line and line.startswith('Another tab was working on Window') and '1 more like it is under Put aside' in line, 'after a crash the next window is offered %r' % line)
    three.check(sorted(await three.ev(KEPT)) == ['Window one', 'Window two'], 'the list at the top after a crash: %s' % await three.ev(KEPT))
    first = line.split(' working on ')[1].split(' a moment')[0]
    await three.click(OFFER_BUTTON % '"Discard"')
    await three.need(OFFER + ' === null', 'the line stands')
    three.check(await three.ev(KEPT) == [{'Window one': 'Window two', 'Window two': 'Window one'}[first]], 'Discard took more than the one: %s' % await three.ev(KEPT))
    await three.quiet()


#: Nine megabytes: three times what a draft in localStorage may be.
LARGE = "m.name = 'Nine megabytes'; m.parameters = Array.from({ length: 30000 }, (_, k) => ({ name: 'p' + k, value: k, comment: 'x'.repeat(260) }))"


async def changed_all_the_time(browser):
    # A small model, which is changed at once: of one that takes a second or two to draw, the drawing is the pause.
    page = await browser.open('?model=exponential-decay.json')
    held, k, began = [], 0, time.monotonic()
    while not held and time.monotonic() - began < 20:
        k += 1
        await named(page, 'Changed %d' % k)
        held = [d['title'] for d in await page.ev(DRAFTS) if d['title'].startswith('Changed')]
    page.check(held, 'after %d changes in %d s without a pause the draft has none of them: %s' % (k, time.monotonic() - began, await page.ev(DRAFTS)))
    await page.quiet()


async def large(browser):
    page = await browser.open('?model=blank')
    await page.apply(LARGE)
    await page.need(HELD % '"Nine megabytes"', 'a model of nine megabytes is not kept')
    held = [d for d in await page.ev(DRAFTS) if d['title'] == 'Nine megabytes'][0]
    page.check(held['bytes'] > 9e6, 'the draft is %d characters' % held['bytes'])
    page.check('not being kept' not in await page.ev(NOTICE), 'the page says that it is not kept: %s' % await page.ev(NOTICE))
    await page.reload()
    line = await offered(page)
    page.check(line and 'Nine megabytes' in line, 'after a reload the line is %r' % line)
    await page.click(OFFER_BUTTON % '"Restore"')
    await page.need(TITLE + " === 'Nine megabytes'", 'it was not restored')
    # It is this window's draft now, and as large as it was.
    await page.need('(async () => { const d = await %s; return d.length === 1 && d[0].bytes === %d; })()' % (DRAFTS, held['bytes']), 'it did not come back whole')
    await page.quiet()


async def from_before(browser):
    page = await browser.open()
    await page.ev("localStorage.setItem('ecolego.draft.v1', JSON.stringify({ at: Date.now() - 7200000, meta: { label: 'old.json', name: 'From before', edited: true, example: null, blank: false }, "
                  "raw: { name: 'From before', compartments: [{ name: 'Kept', initial: '1' }] } }))")
    await page.reload()
    line = await offered(page)
    page.check(line and 'old.json' in line and '2 hours ago' in line, 'a draft of an earlier version: %r' % line)
    page.check(await page.wait("localStorage.getItem('ecolego.draft.v1') === null", 5), 'it was left in localStorage')
    await page.click(OFFER_BUTTON % '"Restore"')
    await page.need(TITLE + " === 'From before'", 'it was not restored')
    page.check((await page.model())['compartments'][0]['name'] == 'Kept', 'it came back without its blocks')
    await page.quiet()


async def saving(browser):
    page = await browser.open('?model=four-compartment.json', files=True)
    page.check(not await page.ev(UNSAVED), 'an example just opened has something to save')
    # A block moved on the canvas.
    await page.drag("document.querySelector('#graph svg [data-name]')", (60, 40))
    await page.need("!document.querySelector('#undo').disabled", 'the block did not move')
    page.check(await page.ev(UNSAVED), 'a block moved is not a change to save')
    await page.key('z', META)
    await page.need("document.querySelector('#undo').disabled", 'the move was not undone')
    page.check(not await page.ev(UNSAVED), 'the move taken back is still a change to save')
    # Saved, to a file it asks for; then to that one.
    await named(page, 'Saved model')
    await page.ev("document.activeElement.blur()")
    await page.key('s', META)
    await page.need("window.__files.length === 1 && !%s" % UNSAVED, 'the model was not saved')
    file = (await page.ev('window.__files[0]')).split(' ', 1)[1]
    says = await page.ev(SAVE)
    page.check(says['label'] == 'Save' and file in says['says'], 'the button after a save: %s' % says)
    page.check(await page.ev("document.querySelector('#example').selectedOptions[0].textContent") == file, 'the list at the top does not name the file')
    await named(page, 'Saved twice')
    page.check(await page.ev(UNSAVED), 'a change after a save has no mark')
    await page.click("document.querySelector('#save')")
    button = "[...document.querySelectorAll('dialog button.primary')].find((b) => b.textContent.startsWith('Save to'))"
    await page.need(button, 'the Save window has no Save to')
    page.check(await page.ev(button + '.textContent') == 'Save to ' + file, 'the button: %r' % await page.ev(button + '.textContent'))
    await page.click(button)
    await page.need('!%s' % UNSAVED, 'Save to did not save')
    page.check(await page.ev('window.__files.length') == 1, 'Save to asked where: %s' % await page.ev('window.__files'))
    page.check(json.loads(await page.ev("window.__read(%s)" % json.dumps(file)))['name'] == 'Saved twice', 'the file does not have the change')

    # Somebody else writes to the file.
    await page.ev("new Promise((r) => setTimeout(r, 30))")
    await page.ev("window.__write(%s, JSON.stringify({ name: 'Somebody else' }))" % json.dumps(file))
    await named(page, 'Mine')
    await page.ev("document.activeElement.blur()")
    await page.key('s', META)
    await page.need("document.querySelector('dialog.ask')", 'it wrote over the file without asking')
    asks = await page.ev("document.querySelector('dialog.ask').textContent")
    page.check(file in asks and 'has changed since' in asks and 'another window or program' in asks, 'the question: %r' % asks)
    await page.click("[...document.querySelectorAll('dialog.ask button')].find((b) => b.textContent === 'Cancel')")
    await page.need("!document.querySelector('dialog[open]')", 'the question stands')
    page.check(json.loads(await page.ev("window.__read(%s)" % json.dumps(file)))['name'] == 'Somebody else', 'refused, it wrote over the file')
    page.check(await page.ev(UNSAVED), 'refused, there is nothing left to save')
    await page.key('s', META)
    await page.click("[...document.querySelectorAll('dialog.ask button')].find((b) => b.textContent === 'Replace it')")
    await page.need('!%s' % UNSAVED, 'Replace it did not save')
    page.check(json.loads(await page.ev("window.__read(%s)" % json.dumps(file)))['name'] == 'Mine', 'Replace it did not replace it')
    await named(page, 'Mine still')
    await page.ev("document.activeElement.blur()")
    await page.key('s', META)
    await page.need('!%s' % UNSAVED, 'the save after it did not go through')
    page.check(not await page.ev("!!document.querySelector('dialog[open]')"), 'it asks again about its own writing')

    # Loaded again: nothing is unsaved, and the file is still the model's.
    await page.wait('(async () => (await %s).some((d) => d.title === "Mine still" && d.unsaved === false))()' % DRAFTS)
    await page.reload()
    line = await offered(page)
    page.check(line and line.startswith('This tab had Mine still open') and 'Everything in it is saved' in line, 'a model in its file: %r' % line)
    page.check(await page.ev(BUTTONS) == ['Open it again', 'Dismiss'], 'its buttons: %s' % await page.ev(BUTTONS))
    await page.click(OFFER_BUTTON % '"Open it again"')
    await page.need(TITLE + " === 'Mine still'", 'it was not opened again')
    says = await page.ev(SAVE)
    page.check(says['label'] == 'Save' and not says['unsaved'] and file in says['says'], 'opened again, the button: %s' % says)
    await named(page, 'Back in its file')
    await page.ev("document.activeElement.blur()")
    await page.key('s', META)
    await page.need('!%s' % UNSAVED, 'it was not saved in its file')
    page.check(await page.ev('window.__files.length') == 0, 'it asked where: %s' % await page.ev('window.__files'))
    page.check(json.loads(await page.ev("window.__read(%s)" % json.dumps(file)))['name'] == 'Back in its file', 'the file does not have the change')

    # A file opened is one to save back to.
    await page.ev("window.__write('opened.json', JSON.stringify({ name: 'Opened', compartments: [{ name: 'A', initial: '1' }] })).then(() => { window.__next = 'opened.json'; })")
    await page.click("document.querySelector('#open')")
    await page.need(TITLE + " === 'Opened'", 'the file did not open')
    says = await page.ev(SAVE)
    page.check(says['label'] == 'Save' and not says['unsaved'] and 'opened.json' in says['says'], 'a file just opened: %s' % says)
    await named(page, 'Opened and changed')
    await page.ev("document.activeElement.blur()")
    await page.key('s', META)
    await page.need('!%s' % UNSAVED, 'it was not saved')
    page.check(json.loads(await page.ev("window.__read('opened.json')"))['name'] == 'Opened and changed', 'the file opened does not have the change')
    page.check(await page.ev('window.__files') == ['open model.json'], 'it asked where: %s' % await page.ev('window.__files'))

    # ?model=draft is the model itself, not an offer of it.
    await named(page, 'Carried over')
    await page.go('?model=draft')
    await page.need(TITLE + " === 'Carried over'", '?model=draft did not open what the window was working on')
    page.check(await page.ev(OFFER) is None and await page.ev(UNSAVED), 'carried over: offered %r, unsaved %s' % (await page.ev(OFFER), await page.ev(UNSAVED)))
    await page.quiet()


async def left_for_another(browser):
    page = await browser.open('?model=four-compartment.json', prelude=STANDING)

    async def goes_on(query, was, own):
        """The window at another address: the page before left nothing standing, is offered, and this one keeps its own."""
        await page.go(query)
        stood = await page.ev(STOOD)
        page.check(stood == '[]', '%s: as the page went, this stood in the database: %s' % (was, stood))
        line = await offered(page, 10)
        page.check(line and was in line, '%s: the next page offers %r' % (was, line))
        await page.click(OFFER_BUTTON % '"Discard"')
        await page.need(OFFER + ' === null', 'the line stands')
        await named(page, own)
        page.check(await page.wait(HELD % json.dumps(own), 15), '%s: the next page keeps no draft of its own: %s' % (was, await page.ev(DRAFTS)))

    # Within the second that the draft waits for the typing to stop.
    await named(page, 'Left at once')
    await goes_on('?model=decay-chain.json', 'Left at once', 'After the first')
    # In the middle of writing it.
    await page.ev('window.__long = true')
    await named(page, 'In the middle')
    await page.need('window.__writing', 'the draft is not being written')
    await goes_on('?model=exponential-decay.json', 'In the middle', 'After the second')
    # Gone back to, the page is as it was where the browser has kept it, and what was taken back is written. Where it has
    # not, the page is loaded, and there is nothing left to offer.
    await page.ev('setTimeout(() => history.back(), 0), true')
    await page.need("location.search === '?model=decay-chain.json' && window.__kept !== undefined && document.querySelectorAll('#example option').length > 0", 'the page before is not gone back to')
    if await page.ev('window.__kept'):
        await page.ev('window.__long = false')
        page.check(await page.wait(HELD % '"In the middle"', 15), 'gone back to, the page does not write what it was in the middle of: %s' % await page.ev(DRAFTS))
    else:
        page.check(await nothing_offered(page) is not None, 'loaded again, the page offers nothing of the page after it')
    await page.quiet()


async def replaced_and_left(browser):
    """Another model in the place of one that is in no file, and the window loaded again while that one is being written."""
    many = "m.parameters = Array.from({ length: 15000 }, (_, k) => ({ name: 'p' + k, value: k, comment: 'x'.repeat(260) }))"
    for name, change in (('Put aside', ''), ('Put aside, large', many)):
        page = await browser.open('?model=four-compartment.json', prelude=STANDING)
        if change:
            await page.apply(change)
        await named(page, name)
        await page.need(HELD % json.dumps(name), 'the edit is not in the draft')
        await page.ev('window.__long = true')
        await page.click("document.querySelector('#new')")
        await page.need("window.__writing && document.title.startsWith('New model')", 'the new model does not open, or the one it replaced is not being put aside')
        await named(page, 'The next')
        await page.reload()
        stood = await page.ev(STOOD)
        page.check(stood == '[]', '%s: as the page went, this stood in the database: %s' % (name, stood))
        line = await offered(page, 10)
        page.check(line and 'The next' in line, '%s: after the reload the line is %r' % (name, line))
        page.check(await page.wait('%s.includes(%s)' % (KEPT, json.dumps(name)), 10), '%s: after the reload the list at the top has %s' % (name, await page.ev(KEPT)))
        if change:
            await page.pick(await page.ev("[...document.querySelectorAll('#aside-group option')].find((o) => o.textContent.startsWith(%s)).value" % json.dumps(name)))
            await page.need('%s === %s' % (TITLE, json.dumps(name)), 'it was not restored')
            held = "(async () => (await %s).filter((d) => d.title === %s).map((d) => d.bytes))()" % (DRAFTS, json.dumps(name))
            page.check(await page.wait("(async () => { const d = await %s; return d.length === 1 && d[0] > 4e6; })()" % held, 20), 'it is not back whole: %s' % await page.ev(DRAFTS))
        else:
            page.check(await page.wait("Object.keys(localStorage).every((k) => !k.startsWith('kompartment.aside.'))", 10), '%s: it stays beside the database, which has it' % name)
            await page.reload()
            page.check(await page.wait('%s.includes(%s)' % (KEPT, json.dumps(name)), 10), '%s: at the visit after that the list has %s' % (name, await page.ev(KEPT)))
        await page.quiet()
        await page.close()


async def no_answer(browser):
    page = await browser.open('?model=four-compartment.json')
    await named(page, 'Carried over')
    await page.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': SILENT})
    await page.go('?model=draft')
    page.check(await page.wait(TITLE + " === 'Carried over'", 20), '?model=draft waits for a database that never answers: %s' % await page.where())
    # A small model has localStorage to be kept in, and a large one nowhere: that is said.
    await named(page, 'Kept elsewhere')
    elsewhere = "Object.keys(localStorage).some((k) => k.startsWith('ecolego.draft') && localStorage[k].includes('Kept elsewhere'))"
    page.check(await page.wait(elsewhere, 20), 'a small model is not kept elsewhere')
    page.check('not being kept' not in await page.ev(NOTICE), 'a small model is said not to be kept: %r' % await page.ev(NOTICE))
    await page.apply("m.comment = 'x'.repeat(4e6)")
    page.check(await page.wait('/not being kept.*gives no answer/.test(%s)' % NOTICE, 20), 'a large model that is kept nowhere: %r' % await page.ev(NOTICE))
    page.check(not await page.ev(elsewhere), 'the model as it was before stands for it, to be offered back')
    await page.quiet()


async def not_made(browser):
    """A draft that cannot be made: that is said to be the tool's mistake, and the one from before it stays."""
    page = await browser.open('?model=four-compartment.json', prelude=FAILS)
    await named(page, 'Kept')
    await page.need(HELD % '"Kept"', 'the edit is not in the draft')
    await page.ev('window.__fails = true')
    await named(page, 'Not kept')
    await page.need("!document.querySelector('#fault-line').hidden", 'nothing is said of a draft that is not made')
    page.check([d['title'] for d in await page.ev(DRAFTS)] == ['Kept'], 'the draft from before is not there: %s' % await page.ev(DRAFTS))
    await named(page, 'Kept again')
    page.check(await page.wait(HELD % '"Kept again"', 10), 'the next edit is not in the draft: %s' % await page.ev(DRAFTS))
    raised = await page.ev('window.__errors')
    page.check(len(raised) == 1 and 'planted in a draft' in raised[0], 'the page raised: %s' % raised)


main(first_visits, reloaded, two_windows, crashed, large, changed_all_the_time, from_before, saving, left_for_another, replaced_and_left, no_answer, not_made)
