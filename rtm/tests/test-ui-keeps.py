#!/usr/bin/env python3
"""rtm.html, the window that lists what the page keeps in the browser, in a real browser: each thing by what it is and how
much there is of it, the way to where it is looked through, one of them forgotten; how long it stays, as the browser has it;
and all of it forgotten at once, after which there is nothing of the page's in the browser: no key, nothing in a store, no
copy of the page. test-store.js has the rule, and sees that it knows of every name the page keeps anything under.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-keeps.py [part ...] [--together N]
"""
import asyncio
import re

from rtm_net import Net
from rtm_parts import A, check, main, shot

ROWS = "[...document.querySelectorAll('#rtmKeepsList tr')].map((r) => [...r.children].map((c) => c.textContent))"
SAID = "document.getElementById('rtmKeepsSaid').textContent"
OPEN = "['rtmKeeps', 'rtmVersions', 'rtmGallery', 'rtmOffline'].filter((id) => document.getElementById(id).open)"
NOTES = "[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim())"
# All that is in the browser of the page's: its keys, how many things there are in each of its stores, the copies, and what gives them.
LEFT = """(async () => { const out = { keys: [], things: {}, copies: await caches.keys(), workers: (await navigator.serviceWorker.getRegistrations()).length };
  for (const box of [localStorage, sessionStorage]) out.keys.push(...Object.keys(box).filter((k) => /^kvot[-.]rtm/.test(k)));
  for (const { name } of await indexedDB.databases()) { const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
    let n = 0; for (const shelf of db.objectStoreNames) n += await new Promise((r) => { const q = db.transaction(shelf).objectStore(shelf).count(); q.onsuccess = () => r(q.result); });
    out.things[name] = n; db.close(); }
  return out; })()"""
HELD = "(async () => { const left = await (%s); return Object.values(left.things).reduce((a, b) => a + b, 0); })()" % LEFT
WATERS = 'id,pH,Na\n' + ''.join(f'KFM{i:02d},7.{i},{5 + i}\n' for i in range(1, 7))
DATABASE = 'SOLUTION_MASTER_SPECIES\nH H+ -1 H 1.008\nEND\n'


def model(name):
    return f'## {name}\n<SETTINGS>\nMODE = batch\nTEND = 10 s\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n'


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def fill(page):
    """Something of each kind there is, but the page's own copy: two texts run, an example in their place, a model and a database kept, a table opened."""
    for name in ('One', 'Two'):
        await A.set_text(page, model(name))
        await A.compiled(page)
        await A.run(page)
    # (A run is kept a moment after it has been drawn, where its text is still the one in the page.)
    await A.need(page, "RtmHistory.openStore().runs().then((r) => r.length === 1)", 'the run kept')
    await page.ev("RtmUI.chooseExample('robertson')")
    await page.ev("RtmLibrary.openStore().put([{ id: 'm1', name: 'Mine', text: %r, at: Date.now(), picture: '' }])" % model('Mine'))
    await page.ev("RtmDatabases.openStore().keep({ name: 'mine.dat', bytes: new TextEncoder().encode(%r) })" % DATABASE)
    await tab(page, 'batch')
    await A.give_files(page, '#rtmPqBatchFile', [['waters.csv', WATERS]])
    await A.need(page, "RtmPqBatch.openStore().kept().then((b) => b.length === 1)", 'the table kept')


async def window(page):
    await tab(page, 'help')
    # On a phone it stands under the list of sections, which is opened first.
    if not await page.ev("document.querySelector('.rtm-help-doors').offsetHeight > 0"):
        await A.press(page, '#rtmHelpTocToggle')
    await A.press(page, '.rtm-help-keeps')
    await A.need(page, "document.querySelectorAll('#rtmKeepsList tr').length > 0", 'the list')


def without_sizes(rows):
    return [[what, re.sub(r'[\d.]+ (bytes?|kB|MB)', 'a size', many), button] for what, many, button in rows]


THE_TEXT = ['The text in the page, the settings, and what you typed on the PHREEQC and Batch tabs and over a report', 'a size', '']
VERSIONS = ['Earlier versions of your texts', '2 versions', 'Show…']
EARLIER = ['Texts that another took the place of', '1 text', 'Show…']
MINE = ['Your models', '1 model', 'Show…']
RUN = ['The last run, which is drawn again when the page is loaded', 'a size', 'Forget']
TABLE = ['The last table of waters on the Batch tab, and what came out of it', 'a size', 'Forget']
BASE = ['The database mine.dat', 'a size', 'Forget']


async def part_list(page):
    await window(page)
    check('at a first visit there is the text, and nothing else', without_sizes(await A.settle(page, ROWS, None, limit=0) or await page.ev(ROWS)), [THE_TEXT])
    await A.key(page, 'Escape')
    await fill(page)
    await page.ev('window.__old = true')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')
    await window(page)
    check('each thing that is kept, and how much of it', [without_sizes(await page.ev(ROWS)), await page.ev(SAID)],
          [[THE_TEXT, VERSIONS, EARLIER, MINE, RUN, TABLE, BASE], 'All of it is in this browser on this computer, and is sent nowhere.'])
    check('  its buttons say what they are for to who does not see the row', await page.ev("[...document.querySelectorAll('#rtmKeepsList button')].slice(2, 4).map((b) => b.getAttribute('aria-label'))"),
          ['Show: Your models', 'Forget: The last run, which is drawn again when the page is loaded'])
    await shot(page, 'keeps')

    for row, leads in ((1, 'rtmVersions'), (3, 'rtmGallery')):
        await A.press(page, f'#rtmKeepsList tr:nth-child({row + 1}) button')
        check(f'Show… at “{(await page.ev(ROWS))[row][0]}” leads to where they are, and the window makes way', await A.settle(page, OPEN, [leads]), [leads])
        await A.key(page, 'Escape')
        await window(page)
    await A.press(page, '#rtmKeepsList tr:nth-child(4) button')
    check('  the models at the reader\'s own', await A.settle(page, "document.getElementById('rtmGalleryTabMine').getAttribute('aria-selected')", 'true'), 'true')
    await A.key(page, 'Escape')
    await window(page)

    await A.press(page, '#rtmKeepsRuns')
    check('Forget asks once more, by its own word, and nothing has gone', [await page.ev("document.getElementById('rtmKeepsRuns').textContent"), await page.ev('RtmHistory.openStore().runs().then((r) => r.length)')], ['Forget for good', 1])
    await A.press(page, '#rtmKeepsRuns')
    check('  and then the run is gone, and its row', [without_sizes(await A.settle(page, ROWS, None, limit=2) or []), await page.ev('RtmHistory.openStore().runs()'), await page.ev(SAID)],
          [[THE_TEXT, VERSIONS, EARLIER, MINE, TABLE, BASE], [], 'The last run is no longer kept. The one on show stays until the page is closed.'])
    check('  the keyboard is still in the window', await page.ev("document.getElementById('rtmKeeps').contains(document.activeElement)"))
    for ident in ('rtmKeepsBatches', 'rtmKeepsDb0'):
        await A.press(page, f'#{ident}')
        await A.press(page, f'#{ident}')
        await A.need(page, f"!document.getElementById('{ident}')", 'the row gone')
    check('the table and the database too: neither is in the browser, nor among the databases to choose', [without_sizes(await page.ev(ROWS)), await page.ev("Promise.all([RtmPqBatch.openStore().kept(), RtmDatabases.openStore().list()])"),
          await page.ev("[...document.getElementById('rtmPqDb').options].map((o) => o.value)")], [[THE_TEXT, VERSIONS, EARLIER, MINE], [[], []], ['builtin', '__open']])
    await A.press(page, '#rtmKeeps [data-on-click="rtm:winClose"]')
    await A.press(page, '.rtm-help-offline')
    await A.press(page, '#rtmOffline [data-on-click="rtm:keeps"]')
    check('the window of the page\'s own copy leads here too', await A.settle(page, OPEN, ['rtmKeeps']), ['rtmKeeps'])


async def part_all(page):
    async with Net() as net:
        await net.goto(page)
        await page.ev("localStorage.setItem('kvot-rtm-offline', 'on'), localStorage.setItem('kvot-theme', 'light')")
        await net.goto(page)
        await fill(page)
        await A.need(page, "(async () => await caches.has('rtm-v1') && !!(await (await caches.open('rtm-v1')).match(location.origin + '/rtm.html')))()", 'the copy of the page', 120)
        await window(page)
        await A.need(page, f"{ROWS}.length > 7", 'every row')
        rows = await page.ev(ROWS)
        check('the page itself is listed with the rest', [rows[-1][0], bool(re.fullmatch(r'[\d.]+ MB', rows[-1][1])), rows[-1][2]], ['The page itself, so that it opens without a network', True, 'Show…'])
        await A.press(page, '#rtmKeepsAll')
        check('Forget everything asks once more, and names the models', [await page.ev("document.getElementById('rtmKeepsAll').textContent"), await page.ev(HELD) > 5], ['Forget it all, your 1 model too', True])
        await A.press(page, '#rtmKeepsAll')
        await A.need(page, 'RtmStore.forgotten && ' + A.WHOLE, 'the page loaded afresh')
        left = await A.settle(page, LEFT, None, limit=3)
        gone = {'keys': [], 'copies': [], 'workers': 0}
        check('and then nothing of the page\'s is in the browser', [{k: left[k] for k in gone}, sum(left['things'].values())], [gone, 0])
        check('  the site\'s own theme is', await page.ev("localStorage.getItem('kvot-theme')"), 'light')
        check('  the page is as it was the first time, and says what was done', [await page.ev('RtmUI.state.text === RTM_DEFAULT_MODEL && !RtmUI.state.aside.length'), await page.ev(NOTES)],
              [True, ['Everything that the page kept in this browser is gone. Close the page now, and nothing of yours is left here. What you do from now on is kept again. Close']])
        await shot(page, 'keeps-gone')
        await asyncio.sleep(4)   # (longer than the copy of the page waits before it is begun)
        # (a picture of the site's: nothing of the page's is loaded with it, and every browser lets it be asked what is kept)
        await page.call('Page.navigate', {'url': f'{net.origin}/resources/images/rtm-icon-192.png'}, session=page.sid)
        await A.settle(page, 'location.pathname', '/resources/images/rtm-icon-192.png')
        left = await page.ev(LEFT)
        check('left at once, the page leaves nothing', [{k: left[k] for k in gone}, sum(left['things'].values())], [gone, 0])
        await net.goto(page)
        check('the next visit is like any other', [await page.ev('RtmStore.forgotten'), await page.ev(NOTES)], [False, []])
        await A.set_text(page, model('After'))
        await A.compiled(page)
        await A.run(page)
        # (written down once the page has a moment; Safari writes nothing down that is begun as the page goes)
        await A.need(page, 'RtmHistory.openStore().runs().then((r) => r.length === 1)', 'the run kept')
        await page.ev('window.__old = true')
        await page.call('Page.reload', {}, session=page.sid)
        await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')
        check('  and what is done is kept', [await page.ev("RtmUI.state.text.split('\\n')[0]"), await A.settle(page, '!!RtmUI.state.result', True)], ['## After', True])


async def part_going_on(page):
    """All of it forgotten, and the reader goes on at once: that is kept."""
    await A.set_text(page, model('Before'))
    await A.compiled(page)
    await window(page)
    await A.press(page, '#rtmKeepsAll')
    check('without a model of one\'s own it asks so', await page.ev("document.getElementById('rtmKeepsAll').textContent"), 'Forget it all for good')
    await A.press(page, '#rtmKeepsAll')
    await A.need(page, 'RtmStore.forgotten && ' + A.WHOLE, 'the page loaded afresh')
    await tab(page, 'model')
    await A.set_text(page, model('Going on'))
    await A.compiled(page)
    await page.ev('window.__old = true')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')
    check('what is written after it is kept, and what was before is not', await page.ev("[RtmUI.state.text.split('\\n')[0], RtmUI.state.aside.map((a) => a.title)]"), ['## Going on', []])


async def part_phone(page):
    await fill(page)
    await window(page)
    await A.need(page, f"{ROWS}.length > 6", 'every row')
    await shot(page, 'keeps-phone')
    room = await page.ev("""(() => { const box = document.getElementById('rtmKeeps'); const b = box.getBoundingClientRect(); const body = box.querySelector('.rtm-win-body');
      return [b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, body.scrollWidth <= body.clientWidth, [...box.querySelectorAll('button:not([hidden])')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= b.right && r.left >= b.left; })]; })()""")
    check('on a phone the window is within the screen, and its buttons within the window', room, [True, True, True])
    check('  the way to it does not lie over another', await page.ev("""(() => { const [a, b] = ['.rtm-help-offline', '.rtm-help-keeps'].map((s) => document.querySelector(s).getBoundingClientRect());
      return a.right <= b.left || a.bottom <= b.top; })()"""))


# A browser as the test has it: whose it is, whether it has promised to keep things, whether it does when asked, how often it has been.
BROWSER = """(() => { const is = window.__is = { promised: false, gives: true, asked: 0 };
  const say = (name, value) => Object.defineProperty(navigator, name, { configurable: true, get: () => value });
  say('storage', { persisted: async () => is.promised, persist: async () => { is.asked += 1; is.promised = is.gives; return is.gives; }, estimate: async () => ({}) });
  window.__of = (vendor, agent) => { say('vendor', vendor); say('userAgent', agent); }; })()"""
CHROME, FIREFOX, SAFARI = ('Google Inc.', 'Chrome/159'), ('', 'Firefox/162'), ('Apple Computer, Inc.', 'Safari/605')
HOW = "document.getElementById('rtmKeepsHow').textContent"
CAN_ASK = "document.getElementById('rtmKeepsAsk').offsetHeight > 0"
SURE = 'Save as a file what you want to be sure of.'
ROOM = 'The browser may clear it when the computer runs short of room. '


async def visit(page, of):
    """The page loaded again, in such a browser."""
    await A.goto(page)
    await page.ev(BROWSER)
    await page.ev('__of(%r, %r)' % of)


async def keep_model(page, name):
    """The model in the page kept among one's own, as by its button."""
    await A.set_text(page, model(name))
    await A.compiled(page)
    await tab(page, 'model')
    await page.ev("RtmUI.openGallery('mine')")
    await A.need(page, "document.getElementById('rtmMineKeep').offsetHeight > 0 && !document.getElementById('rtmMineKeep').disabled", 'the window with one\'s own models')
    await A.press(page, '#rtmMineKeep')
    await A.need(page, "RtmUI.state.mine.some((m) => m.name === %r)" % name, f'the model {name} kept')
    await page.ev("document.getElementById('rtmGallery').close()")


async def part_long(page):
    await visit(page, CHROME)
    await window(page)
    await A.need(page, CAN_ASK, 'the button that asks the browser')
    check('how long it stays: a browser that has promised nothing may clear it when it is short of room, and can be asked', await page.ev(HOW), ROOM + SURE)
    await shot(page, 'keeps-long')
    await page.ev('__is.gives = false')
    await A.press(page, '#rtmKeepsAsk')
    await A.need(page, f"!({CAN_ASK})", 'the answer')
    await A.frames(page, 3)          # (Firefox takes the keyboard from what is hidden a moment later.)
    check('  asked, and no promise given: that is said, with what makes one likelier; and the keyboard is in the window still',
          [await page.ev(HOW), await page.ev('__is.asked'), await page.ev("document.getElementById('rtmKeeps').contains(document.activeElement)")],
          [f'{ROOM}It has not promised otherwise: it does so more readily for a page that is opened often, or has a bookmark. {SURE}', 1, True])
    await page.ev("document.getElementById('rtmKeeps').close(); __is.gives = true")
    await window(page)
    await A.need(page, CAN_ASK, 'the button again')
    await A.press(page, '#rtmKeepsAsk')
    await A.need(page, f"!({CAN_ASK})", 'the answer')
    PROMISED = 'The browser has promised to keep it until you forget it here, or clear the browser’s own data.'
    check('  asked again another time, and promised', [await page.ev(HOW), await page.ev('__is.asked')], [PROMISED, 2])
    await page.ev("document.getElementById('rtmKeeps').close()")
    # What the reader chooses to keep: the browser is asked by itself, once a visit.
    await visit(page, CHROME)
    await keep_model(page, 'One')
    await A.need(page, '__is.asked === 1', 'the browser asked as a model was kept')
    await page.ev('__is.promised = false')
    await keep_model(page, 'Two')
    await A.run(page)
    await A.press(page, '#rtmKeep')
    await A.need(page, "RtmHistory.openStore().beside([]).then((all) => all.length === 1)", 'the run kept')
    check('a model kept, or a run: the browser is asked for its promise, once a visit', await page.ev('__is.asked'), 1)
    check('  and nothing is said of it', await page.ev(NOTES), [])
    await visit(page, FIREFOX)
    await keep_model(page, 'Three')
    check('in Firefox, which puts the question to the reader, only the button in the window asks', await page.ev('__is.asked'), 0)
    # Safari clears by the calendar: said once, as something is kept.
    await visit(page, SAFARI)
    await window(page)
    await A.need(page, f"{HOW} !== ''", 'what is said of it')
    await A.frames(page, 3)
    check('in Safari: the seven days, what to do, and no promise to ask for', [await page.ev(HOW), await page.ev(CAN_ASK)],
          [f'Safari forgets it when you have not opened the page for seven days on which you used Safari. {SURE} The page made an app is left alone, but begins with nothing in it: “Without a network…”, in the Help, says how that is done.', False])
    await page.ev("document.getElementById('rtmKeeps').close()")
    await keep_model(page, 'Four')
    TOLD = f'Safari forgets what a page keeps, your models and the runs you have kept too, when you have not opened the page for seven days on which you used Safari. {SURE} Save everything… What is kept here… Close'
    check('  told of over the page as a model is kept', await A.settle(page, NOTES, [TOLD]), [TOLD])
    await A.press(page, '#rtmNotices [data-on-click="rtm:keeps"]')
    check('    with the way to the window', await A.settle(page, OPEN, ['rtmKeeps']), ['rtmKeeps'])
    await page.ev("document.getElementById('rtmKeeps').close()")
    await A.press(page, '#rtmNotices [data-on-click="rtm:noNotice"]')
    await A.need(page, f"{NOTES}.length === 0", 'the notice put away')
    await keep_model(page, 'Five')
    await A.frames(page, 5)
    again = await page.ev(NOTES)
    await visit(page, SAFARI)
    await keep_model(page, 'Six')
    await A.frames(page, 5)
    check('    once, and not at the next visit', [again, await page.ev(NOTES)], [[], []])


# (With formulas=True the harness keeps no choice of its own in the browser.)
part_all.opens = dict(wait=False, formulas=True)
part_phone.opens = dict(width=390, height=844, mobile=True)

main({k[5:]: v for k, v in globals().items() if k.startswith('part_')})
