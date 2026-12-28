#!/usr/bin/env python3
"""rtm.html, a database of the reader's own kept in the browser: opened from a file it is there for the visit, which file
it is said under each of the three pickers, by its size, its date and a sum of its bytes that Python works out too. The
tick keeps it; at the next visit it is in the pickers and in use again before anything can be asked of PHREEQC, byte for
byte; another file of its name is told from it and takes its place when that is asked for; "Forget it" takes it away. A
browser that keeps nothing, that is full, that has lost it or takes long over it: each is said. What is made with a
database names it with its sum: a model's text, the record of its run, a batch's report, its workbook and its saved input.
test-databases.js proves the store.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-databases.py [part ...] [--together N]
"""
import base64
import hashlib
import json
import re

from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
TONE = "(document.getElementById('rtmStatus').className.match(/warn|error|ok/) || [''])[0]"
PICKERS = ['rtmPqDb', 'rtmPqViewDb', 'rtmPqBatchDb']
DAY = 1777766400000  # 3 May 2026, in UTC
SAID_DAY = '3 May 2026'
HERE = 'It is there until the page is closed.'

# A database of the reader's own: water, sodium, chloride and calcium, and a mineral.
SHORT = """SOLUTION_MASTER_SPECIES
H     H+    -1  H      1.008
H(0)  H2     0  H
H(1)  H+    -1  0
E     e-     0  0      0
O     H2O    0  O      16
O(0)  O2     0  O
O(-2) H2O    0  0
Na    Na+    0  Na     22.99
Cl    Cl-    0  Cl     35.45
Alkalinity H+ -1 1 1
SOLUTION_SPECIES
H+ = H+
e- = e-
H2O = H2O
Na+ = Na+
Cl- = Cl-
H2O = OH- + H+
  log_k -14
2 H2O = O2 + 4 H+ + 4 e-
  log_k -86.08
2 H+ + 2 e- = H2
  log_k -3.15
PHASES
Halite
  NaCl = Na+ + Cl-
  log_k 1.57
END
"""
# The same with a letter that is no UTF-8 in a comment, as older programs write one: its bytes are what is kept.
OWN = ('# Mätt vid 25 °C\n' + SHORT).encode('cp1252')
NEWER = SHORT.replace('log_k 1.57', 'log_k 1.60').encode()
WATER = 'SOLUTION 1\n  temp 25\n  pH 7\n  units mmol/kgw\n  Na 5\n  Cl 5 charge\nEND\n'


def plain(line):
    """A line without the number of PHREEQC's build."""
    return re.sub(r'(PHREEQC 3\.\d+\.\d+)-\d+', r'\1', line)


def summed(data):
    return hashlib.sha256(data).hexdigest()[:12]


def size_said(data):
    n = len(data)
    return f'{n} bytes' if n < 1000 else f'{round(n / 1000)} kB'


def facts(data, day=SAID_DAY):
    return f'{size_said(data)}, of {day}, SHA-256 {summed(data)}'


# Under the picker that is in sight: whether there is anything, the tick, what is said and the button's words.
OWNED = """(() => { const b = [...document.querySelectorAll('.rtm-pq-own')].find((x) => x.offsetParent);
  if (!b) return null; const i = b.querySelector('input'), r = b.querySelector('button');
  return [i.checked, b.querySelector('.rtm-muted').textContent, r ? r.textContent : null]; })()"""
EVERY = "[...document.querySelectorAll('.rtm-pq-own')].map((b) => [b.hidden, b.querySelector('input') ? b.querySelector('input').checked : null, [...b.children].map((e) => e.textContent.trim())])"
LISTED = "%s.map((id) => [document.getElementById(id).value, [...document.getElementById(id).options].map((o) => o.value)])" % json.dumps(PICKERS)
TICK = '#rtmPq .rtm-pq-own input'


async def give(page, name, data, sel='#rtmPqDbFile', day=DAY):
    """A file chosen in a file field, with its name, its bytes and its date; what the status line comes to say of it."""
    since = await page.ev('window.__said.length')
    await page.ev("""(() => { const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(%s), (c) => c.charCodeAt(0))], %s, { lastModified: %d }));
      const box = document.querySelector(%s); box.files = dt.files; box.dispatchEvent(new Event('change', { bubbles: true })); })()"""
                  % (json.dumps(base64.b64encode(data).decode()), json.dumps(name), day, json.dumps(sel)))
    return await said(page, since, name)


async def said(page, since, starts):
    """The first thing the status line says, after the `since` it had said, that begins so."""
    found = "window.__said.slice(%d).find((s) => s.startsWith(%s)) || null" % (since, json.dumps(starts))
    await A.until(page, f'({found}) !== null')
    return await page.ev(found) or f'(only {await page.ev(f"window.__said.slice({since})")})'


async def doing(page, press, starts):
    """What the status line comes to say of a press."""
    since = await page.ev('window.__said.length')
    await A.press(page, press)
    return await said(page, since, starts)


async def choose(page, ident, value):
    """An entry of a picker chosen, as the browser tells the page of it."""
    await page.ev("((s) => { s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById(%s))" % (json.dumps(value), json.dumps(ident)))


async def panel(page):
    """The panel "A water from PHREEQC" open, over the model text."""
    await tab(page, 'model')
    if not await page.ev("!document.getElementById('rtmPq').hidden"):
        await A.press(page, '#rtmPqToggle')
    await A.need(page, "!!document.querySelector('#rtmPqDb').offsetParent", 'the panel of a water from PHREEQC')


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')


async def part_kept(page):
    """Ticked, and there again."""
    await A.compiled(page)
    await panel(page)
    check('with phreeqc.dat in use there is nothing to keep', [b[0] for b in await page.ev(EVERY)], [True, True, True])
    got = await give(page, 'mine.dat', OWN)
    check('one opened from a file is there for the visit', plain(got), 'mine.dat is loaded: 8 aqueous species and 1 phase, for this visit. PHREEQC 3.8.6.')
    want = [False, f'{facts(OWN)}. {HERE}', None]
    check('under the list: not ticked, and which file it is, by its size, its date and the sum that Python has of its bytes', await A.settle(page, OWNED, want), want)
    await shot(page, 'databases-opened')
    check('  under all three pickers', [b[1:] for b in await page.ev(EVERY)], [[False, ['Keep it in this browser', f'{facts(OWN)}. {HERE}']]] * 3)
    got = await doing(page, TICK, 'mine.dat')
    check('ticked, it is kept, and that is said', [got, await page.ev(TONE)], [f'mine.dat is kept in this browser, and is there at the next visit: {facts(OWN)}.', 'ok'])
    want = [True, f'{facts(OWN)}.', 'Forget it']
    check('  and the way to be rid of it is beside it', await A.settle(page, OWNED, want), want)
    await shot(page, 'databases-kept')

    await A.goto(page)
    check('at the next visit it is in use again before the page is given to the reader', [await page.ev('RtmUI.pqDatabase() && RtmUI.pqDatabase().name'), await page.ev(LISTED)],
          ['mine.dat', [['mine.dat', ['builtin', 'mine.dat', '__open']]] * 3])
    check('  byte for byte, the letters of an older program among them', [await page.ev('RtmUI.pqDatabase().text') == OWN.decode('cp1252'), (await page.ev('RtmUI.pqDatabase().sum'))[:12]], [True, summed(OWN)])
    await panel(page)
    check('  ticked under the list, with which file it is', await A.settle(page, OWNED, want), want)
    check('  and nothing is said of a database that has gone', await page.ev("/was the database last time/.test(document.body.textContent)"), False)

    # What is made with it says so.
    await A.fill(page, '#rtmPqWater', WATER)
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqWrite')
    check('a model is written with it', (await said(page, since, 'Compiled'))[:9], 'Compiled:')
    line = f'# Database: mine.dat, SHA-256 {summed(OWN)}.'
    check('  whose text names it with its sum', [x for x in (await page.ev(A.TEXT)).split('\n') if x.startswith('# Database')], [line])
    await A.run(page)
    rows = "Object.fromEntries(RtmUI.runRecord())"
    check('  and the record of its run', await page.ev(f"({rows}).Database"), f'mine.dat, SHA-256 {summed(OWN)}: PHREEQC wrote the text with it')

    await tab(page, 'batch')
    check('on the Batch tab it is under the picker as well', await A.settle(page, OWNED, want), want)
    await shot(page, 'databases-batch')
    await tab(page, 'phreeqc')
    check('  and on the PHREEQC tab', await A.settle(page, OWNED, want), want)
    await shot(page, 'databases-phreeqc')


async def part_other(page):
    """Another file of the same name."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await doing(page, TICK, 'mine.dat is kept')
    got = await give(page, 'mine.dat', OWN)
    check('the same file opened once more is the one that is kept', [plain(got), (await page.ev(OWNED))[0]],
          ['mine.dat is loaded: 8 aqueous species and 1 phase; this browser keeps it. PHREEQC 3.8.6.', True])
    await give(page, 'mine.dat', NEWER, day=DAY + 86400000)
    new = facts(NEWER, '4 May 2026')
    want = [False, f'{new}. Another file of this name is kept, {facts(OWN)}: ticked, this one takes its place.', None]
    check('another file of its name is told from it, by the sum', await A.settle(page, OWNED, want), want)
    await shot(page, 'databases-other')
    await A.goto(page)
    check('  and not ticked, the next visit has the one that is kept', (await page.ev('RtmUI.pqDatabase().sum'))[:12], summed(OWN))
    await panel(page)
    await give(page, 'mine.dat', NEWER, day=DAY + 86400000)
    await doing(page, TICK, 'mine.dat is kept')
    await A.goto(page)
    check('ticked, it takes its place', [(await page.ev('RtmUI.pqDatabase().sum'))[:12], await page.ev('RtmUI.pq.kept.map((d) => d.name)')], [summed(NEWER), ['mine.dat']])
    check('  and the bytes of the one before are gone', await page.ev("RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).all('bytes').then((all) => all.length)"), 1)


async def part_forget(page):
    """Taken away again, by its button and by the tick; and the database of a visit that kept nothing."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await doing(page, TICK, 'mine.dat is kept')
    await A.need(page, "!!document.querySelector('#rtmPq .rtm-pq-own button')", 'the button Forget it')
    got = await doing(page, '#rtmPq .rtm-pq-own button', 'mine.dat')
    check('“Forget it” takes it away, and it stays for the visit', [got, await A.settle(page, OWNED, [False, f'{facts(OWN)}. {HERE}', None]), await page.ev('RtmUI.pqDatabase().name')],
          [f'mine.dat is no longer kept in this browser. {HERE}', [False, f'{facts(OWN)}. {HERE}', None], 'mine.dat'])
    check('  its bytes too', await page.ev("RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).all('bytes').then((all) => all.length)"), 0)
    await doing(page, TICK, 'mine.dat is kept')
    got = await doing(page, TICK, 'mine.dat is no')
    check('  and so does the tick, cleared', got, f'mine.dat is no longer kept in this browser. {HERE}')
    await A.goto(page)
    check('at the next visit phreeqc.dat is in use', [await page.ev('RtmUI.pqDatabase()'), await page.ev(LISTED)], [None, [['builtin', ['builtin', '__open']]] * 3])
    await panel(page)
    check('  and which one was is said, with what would have kept it', await page.ev("document.getElementById('rtmPqReport').textContent.trim()"),
          'mine.dat was the database last time, opened from a file for that visit alone: phreeqc.dat is in use until it is opened again. “Keep it in this browser”, under Database, has it there the next time.')
    await shot(page, 'databases-gone')


async def part_chosen(page):
    """Two kept, and phreeqc.dat in use: each is in the list, and read when it is chosen, by hand or by key."""
    await A.compiled(page)
    await panel(page)
    for name, data in (('b.dat', NEWER), ('a.dat', OWN)):
        await give(page, name, data)
        await doing(page, TICK, f'{name} is kept')
    await choose(page, 'rtmPqDb', 'builtin')
    await A.goto(page)
    check('both are in the lists at the next visit, and phreeqc.dat is in use', await A.settle(page, LISTED, [['builtin', ['builtin', 'a.dat', 'b.dat', '__open']]] * 3), [['builtin', ['builtin', 'a.dat', 'b.dat', '__open']]] * 3)
    check('  neither read yet', await page.ev('RtmUI.pq.opened.size'), 0)
    await panel(page)
    await choose(page, 'rtmPqDb', 'b.dat')
    want = [True, f'{facts(NEWER)}.', 'Forget it']
    check('one chosen is read and in use, in every picker', [await A.settle(page, OWNED, want), [v for v, _ in await page.ev(LISTED)]], [want, ['b.dat'] * 3])
    # Lost by the browser between two visits: what is in use stays, and the list has it no more.
    await page.ev("RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).all('about').then((all) => RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).remove('bytes', [all.find((d) => d.name === 'a.dat').sum]))")
    since = await page.ev('window.__said.length')
    await choose(page, 'rtmPqDb', 'a.dat')
    got = await said(page, since, 'a.dat')
    check('one that the browser has lost is said, and what is in use stays', [got, [v for v, _ in await page.ev(LISTED)], await page.ev(TONE)],
          ['a.dat could not be read: this browser does not give it back. b.dat stays the one in use; open a.dat from its file.', ['b.dat'] * 3, 'error'])
    # The one last used lost: the page starts with phreeqc.dat, and says why.
    await page.ev("RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).all('about').then((all) => RtmStore.open('kvot-rtm-databases', ['about', 'bytes']).remove('bytes', all.map((d) => d.sum)))")
    await A.goto(page)
    await panel(page)
    check('the one last used lost: the page starts with phreeqc.dat, and says why', [await page.ev('RtmUI.pqDatabase()'), await page.ev("document.getElementById('rtmPqReport').textContent.trim()")],
          [None, 'b.dat was the database last time, and this browser, which keeps it, does not give it back: phreeqc.dat is in use until it is opened again.'])


# A browser that keeps nothing, as one does in some private windows: the page's stores are not opened.
REFUSE = """(() => { const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function (name, ...rest) {
  if (window.__refuse !== false) throw new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError');
  return open.call(this, name, ...rest); }; })();"""
# One that is full: nothing more is written, and what is there can be read.
FULL = """(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (x) {
  if (window.__full && this.transaction.db.name === 'kvot-rtm-databases') throw new DOMException('Encountered full disk while opening backing store.', 'QuotaExceededError');
  return put.call(this, x); }; })();"""


async def part_refused(page):
    """Storage that is refused."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    got = await doing(page, TICK, 'mine.dat could')
    check('a browser that keeps nothing: said, and the tick is not on', [got, await page.ev(TONE), await A.settle(page, OWNED, [False, f'{facts(OWN)}. {HERE}', None]), await page.ev('RtmUI.pqDatabase().name')],
          [f'mine.dat could not be kept: this browser lets the page keep nothing, as in a private window. {HERE}', 'error', [False, f'{facts(OWN)}. {HERE}', None], 'mine.dat'])
    await shot(page, 'databases-refused')

part_refused.opens = dict(source=REFUSE)


async def part_full(page):
    """Storage that is full."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await page.ev('window.__full = true')
    got = await doing(page, TICK, 'mine.dat could')
    check('a browser that is full: said, and the tick is not on', [got, await page.ev(TONE), await A.settle(page, OWNED, [False, f'{facts(OWN)}. {HERE}', None])],
          [f'mine.dat could not be kept: this browser has no more room for what the page keeps. {HERE}', 'error', [False, f'{facts(OWN)}. {HERE}', None]])
    await page.ev('window.__full = false')
    await doing(page, TICK, 'mine.dat is kept')
    await page.ev('window.__full = true')
    await give(page, 'mine.dat', NEWER)
    got = await doing(page, TICK, 'mine.dat could')
    check('  nor does a newer file of the name take the place of the one kept', [got, await A.settle(page, f'({OWNED})[0]', False)],
          [f'mine.dat could not be kept: this browser has no more room for what the page keeps. {HERE}', False])
    await A.goto(page)
    check('  which the next visit has', (await page.ev('RtmUI.pqDatabase().sum'))[:12], summed(OWN))

part_full.opens = dict(source=FULL)


# A browser that takes its time over what the page asks of the databases kept: until window.__open, or five times as long as the page waits.
LATE = """(() => { const open = IDBFactory.prototype.open; window.__held = [];
  IDBFactory.prototype.open = function (name, ...rest) {
    if (name !== 'kvot-rtm-databases' || !sessionStorage.getItem('late')) return open.call(this, name, ...rest);
    const stand = {};
    window.__held.push(() => { const real = open.call(this, name, ...rest);
      for (const on of ['onupgradeneeded', 'onsuccess', 'onerror']) real[on] = (ev) => { stand.result = real.result; stand.error = real.error; if (stand[on]) stand[on](ev); }; });
    return stand; }; })();"""


async def part_late(page):
    """A browser that is slow to give it: the page does not wait for ever, and does not change what is in use under the reader's hands."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await doing(page, TICK, 'mine.dat is kept')
    await page.ev("sessionStorage.setItem('late', '1')")
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, "typeof RtmUI !== 'undefined' && !!window.__held && window.__held.length > 0", 'the page asking for what is kept')
    check('while it waits the page is not given to the reader', await page.ev("!!document.querySelector('.rtm [inert]')"), True)
    await page.ev("window.__held.splice(0).forEach((go) => go())")
    await A.need(page, "!document.querySelector('.rtm [inert]')", 'the page')
    check('  and with it, it begins with it', await page.ev('RtmUI.pqDatabase().name'), 'mine.dat')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, "typeof RtmUI !== 'undefined' && !!window.__held && window.__held.length > 0", 'the page asking again')
    await A.need(page, "!document.querySelector('.rtm [inert]')", 'the page, without what is kept')
    check('after some seconds the page begins without it, and says so', [await page.ev('RtmUI.pqDatabase()'), await page.ev("document.getElementById('rtmPqReport').textContent.trim()")],
          [None, 'mine.dat was the database last time, opened from a file for that visit alone: phreeqc.dat is in use until it is opened again. “Keep it in this browser”, under Database, has it there the next time.'])
    await page.ev("window.__held.splice(0).forEach((go) => go())")
    check('  what comes late is in the list, and phreeqc.dat stays in use', await A.settle(page, LISTED, [['builtin', ['builtin', 'mine.dat', '__open']]] * 3), [['builtin', ['builtin', 'mine.dat', '__open']]] * 3)

part_late.opens = dict(source=LATE)

TABLE = 'id,Na\nKFM01,5\nKFM02,8\n'
INPUT = 'SOLUTION 1\n  temp 25\n  pH 7\n  units mmol/kgw\n  Na {Na}\n  Cl {Na} charge\nSELECTED_OUTPUT\n  -reset false\n  -pH true\n  -saturation_indices Halite\nEND\n'


async def part_records(page):
    """A batch names it, in its report and its saved input; and an input saved with another file of the name says so."""
    await A.compiled(page)
    await tab(page, 'batch')
    await give(page, 'mine.dat', OWN)
    await A.give_files(page, '#rtmPqBatchFile', [['waters.csv', TABLE]])
    await A.need(page, 'RtmUI.pq.batchTable && RtmUI.pq.batchTable.rows.length === 2', 'the table')
    await A.fill(page, '#rtmPqBatchText', INPUT)
    got = await doing(page, '#rtmPqBatchGo', '2 of 2')
    check('a batch is run with it', plain(got).split(' in ')[0], '2 of 2 rows run through PHREEQC 3.8.6 with mine.dat')
    named = f'mine.dat, SHA-256 {summed(OWN)}'
    await page.ev('window.__saved.length = 0')
    await page.ev("document.querySelector('[data-on-click=\"rtm:pqBatchReport\"]').click()")
    await A.need(page, "window.__saved.some((f) => /_batch_report\\.html$/.test(f.name))", 'the report')
    html = await page.ev("window.__saved.find((f) => /_batch_report\\.html$/.test(f.name)).text")
    check('  its report names it with its sum, among what was run and at its foot', [f'<dt>Database</dt><dd>{named}</dd>' in html, f'PHREEQC 3.8.6 with {named}' in plain(html)], [True, True])
    await page.ev('window.__saved.length = 0')
    await page.ev("document.querySelector('[data-on-click=\"rtm:pqBatchSaveInput\"]').click()")
    await A.need(page, "window.__saved.length > 0", 'the input as a file')
    text = await page.ev('window.__saved[0].text')
    check('  and its input, saved', [x for x in text.split('\n') if x.startswith('# Database')], [f'# Database: {named}'])
    # Opened again with it, with another file of its name, and with phreeqc.dat.
    since = await page.ev('window.__said.length')
    await A.give_files(page, '#rtmPqBatchInputFile', [['again.txt', text]])
    got = await said(page, since, 'again.txt')
    check('opened again with it in use there is nothing to say', got, 'again.txt opened: the input.')
    await give(page, 'mine.dat', NEWER)
    since = await page.ev('window.__said.length')
    await A.give_files(page, '#rtmPqBatchInputFile', [['again.txt', text]])
    got = await said(page, since, 'again.txt')
    check('  with another file of its name, that is said', got.split('.', 2)[2].strip(), f'It was saved for another mine.dat than the one in use, that with the SHA-256 {summed(OWN)}; have it open before running.')
    # A row of the batch is run again only with the database it was run with.
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchOut tr.rtm-pq-batch-pick')
    check('  and a row of the batch is not run again with it', await said(page, since, 'The batch ran'), f'The batch ran with {named}: choose it again to look at one of its waters.')
    await choose(page, 'rtmPqBatchDb', 'builtin')
    since = await page.ev('window.__said.length')
    await A.give_files(page, '#rtmPqBatchInputFile', [['again.txt', text]])
    got = await said(page, since, 'again.txt')
    check('  with phreeqc.dat, which it was saved for', got.split('.', 2)[2].strip(), f'It was saved for the database {named}; have it open before running.')


async def part_dropped(page):
    """Dropped on the page, or out of a .zip: its bytes and its date go with it."""
    await A.compiled(page)
    await panel(page)
    since = await page.ev('window.__said.length')
    await page.ev("""(() => { const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(%s), (c) => c.charCodeAt(0))], 'mine.dat', { lastModified: %d }));
      document.querySelector('.rtm-tabs').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); })()""" % (json.dumps(base64.b64encode(OWN).decode()), DAY))
    await said(page, since, 'mine.dat is loaded')
    want = [False, f'{facts(OWN)}. {HERE}', None]
    check('dropped on the page: the same file, by its sum and date', await A.settle(page, OWNED, want), want)


async def part_keys(page):
    """By the keyboard alone, the focus staying where it was."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await A.need(page, f"!!document.querySelector('{TICK}')", 'the tick')
    await page.ev("document.getElementById('rtmPqDb').focus()")
    await A.key(page, 'Tab')
    check('the tick is next after the list', await page.ev(f"document.activeElement === document.querySelector('{TICK}')"), True)
    since = await page.ev('window.__said.length')
    await A.key(page, ' ')
    await said(page, since, 'mine.dat is kept')
    await A.need(page, "!!document.querySelector('#rtmPq .rtm-pq-own button')", 'the button Forget it')
    check('  Space ticks it, and the focus is where it was', await page.ev(f"document.activeElement === document.querySelector('{TICK}')"), True)
    await A.key(page, 'Tab')
    since = await page.ev('window.__said.length')
    await A.key(page, 'Enter')
    await said(page, since, 'mine.dat is no')
    check('  and Enter on “Forget it” takes it away', await A.settle(page, f'({OWNED})[0]', False), False)


WITHIN = ("[document.documentElement.scrollWidth <= innerWidth, Math.max(...[...document.querySelectorAll('.rtm-pq-own > *')].filter((e) => e.offsetParent)"
          ".map((e) => e.getBoundingClientRect().right)) <= innerWidth]")


async def part_phone(page):
    """On a telephone."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await A.need(page, f"!!document.querySelector('{TICK}')", 'the tick')
    await doing(page, TICK, 'mine.dat is kept')
    await A.need(page, "!!document.querySelector('#rtmPq .rtm-pq-own button')", 'the button Forget it')
    check('nothing sticks out at the side', await page.ev(WITHIN), [True, True])
    for name in ('phreeqc', 'batch'):
        await tab(page, name)
        await A.need(page, f'!!({OWNED})', 'the tick under the picker of the tab')
        check(f'  nor on the {name} tab', await page.ev(WITHIN), [True, True])
    await page.ev("document.querySelector('#rtmPq .rtm-pq-own').scrollIntoView({ block: 'center' })")
    await shot(page, 'databases-phone')

part_phone.opens = dict(width=390, height=844, mobile=True)


async def part_light(page):
    """In the light theme, to be looked at."""
    await A.compiled(page)
    await panel(page)
    await give(page, 'mine.dat', OWN)
    await A.need(page, f"!!document.querySelector('{TICK}')", 'the tick')
    await doing(page, TICK, 'mine.dat is kept')
    check('what is said under the list can be read on its ground', await page.ev("""(() => {
      const rgb = (c) => c.match(/[\\d.]+/g).map(Number);
      const light = ([r, g, b]) => [r, g, b].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
      const e = document.querySelector('#rtmPq .rtm-pq-own .rtm-muted');
      let ground = e; while (rgb(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
      const [a, b] = [light(rgb(getComputedStyle(e).color)), light(rgb(getComputedStyle(ground).backgroundColor))].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05) >= 4.5; })()"""), True)
    await shot(page, 'databases-light')

part_light.opens = dict(theme='light')


main({'kept': part_kept, 'other': part_other, 'forget': part_forget, 'chosen': part_chosen, 'refused': part_refused, 'full': part_full, 'late': part_late,
      'records': part_records, 'dropped': part_dropped, 'keys': part_keys, 'phone': part_phone, 'light': part_light})
