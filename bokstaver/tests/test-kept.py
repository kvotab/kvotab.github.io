#!/usr/bin/env python3
"""What bokstaver.html keeps, in a real browser, and what it does when something
goes wrong: the copies of earlier days, a text that cannot be read, a browser
that keeps nothing or is full, an exercise that breaks, a file of the page's
that does not come, and a newer version of it.

    python3 bokstaver/tests/test-kept.py           # all of it, four parts at a time
    python3 bokstaver/tests/test-kept.py copies    # some of it

It is run as test-ui.py is, which says how. What is done without a connection
is in test-offline.py.
"""
import asyncio
import json
import os
import re
import sys

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checks import Site, at_rest, days, home, known, main, part, settings, toast, writer  # noqa: E402

WHO = 'BK.inspect().all.writers.map(w => w.who)'
STORED = 'BK_STORE.load(localStorage)'
NOTICE = '#bk-notice'
PAPERS = "Object.keys(localStorage).filter(k => k.startsWith('bokstaver.paper')).sort()"
# The browser's own store keeps the time on the wall, and the page waits for it by its own clock: here they are the same.
REAL = 1


async def copies_of(p):
    """The copies there are, the latest first: why each was made, how many days ago, and who are in it."""
    return json.loads(await p.ev('BK_SAFE.list().then(l => JSON.stringify(l.map(c => [c.why, BK_STORE.dayOf() - c.day, c.who.map(w => w.who)])))'))


async def copied(p, ago=1):
    """The day's copy, as it would have been made so many days ago. (The space makes it another text than the day's own, which may have been made meanwhile.)"""
    await p.ev(f"(async () => {{ const is = BK_STORE.dayOf; BK_STORE.dayOf = () => is() - {ago}; try {{ await BK_SAFE.put(BK.latest(), 'day', JSON.stringify(BK.latest()) + ' '); }} finally {{ BK_STORE.dayOf = is; }} }})()")


async def with_key(p, sel, name):
    """Pressed from the keyboard, which is there again afterwards. (Safari does not put it on a button that is pressed with the mouse.)"""
    await p.when(f"(b => !!b && BK_DOM.settled() && (b.focus(), document.activeElement === b))([...document.querySelectorAll({json.dumps(sel)})].find(b => b.getClientRects().length && [b.getAttribute('aria-label'), b.textContent.trim()].includes({json.dumps(name)})))", f'the keyboard on {name}')
    await p.key('Enter')


async def expected(c, p, what, *words):
    """The page has put a fault in the console, as it should: that one and no other."""
    c.ok(what, [e for e in await p.faults() if not any(w in e for w in words)], [])
    c.ok(f'{what}: and it was told of', len(p.errors) > 0)
    p.errors.clear()


# ── The copies ───────────────────────────────────────────────────────────────

@part
async def copies(c):
    """A day with the pen leaves a copy, and from that everything can be had back; which can be undone."""
    p = await c.page(fast=REAL)
    await writer(p, letters=known('co', 4), days=3)
    await at_rest(p)
    c.ok('whoever only looks leaves no copy', await copies_of(p), [])
    await settings(p)
    await days(p)
    c.has('before the first one it says when there will be one', await p.text('#bk-days'), 'Inga än.', 'varje dag som någon skriver')
    c.ok('and there is nothing to take away', await p.count('#bk-days .bk-dialog-foot'), 0)
    await p.key('Escape')
    c.ok('the settings are still there', await p.js("['days', 'settings'].map(id => document.getElementById('bk-' + id).open)"), [False, True])

    await copied(p)
    await p.press('Lutar lite', '#bk-settings button')
    await p.when("BK_SAFE.list().then(l => l.length === 2)", 'the copy of the day')
    c.ok('a copy a day', await copies_of(p), [['day', 0, ['Kim']], ['day', 1, ['Kim']]])
    await days(p)
    c.has('what is in them is said', await p.text('#bk-days'), 'I dag', 'I går', 'Kim: 2 bokstäver sitter, 3 dagar')
    await p.click('#bk-days [aria-label="Hämta tillbaka: I går"]')
    await toast(p, 'Allt är som det var: i går.')
    c.ok('it is as it was', await p.js(f'[BK.inspect().me.slant, {STORED}.writers[0].slant, BK.inspect().me.who]'), [False, False, 'Kim'])
    c.ok('and one is back at the page', await p.js("document.querySelectorAll('dialog[open]').length"), 0)
    c.ok('how it stood before that is kept as well', [q[:2] for q in await copies_of(p)].count(['before', 0]), 1)
    await p.press('Ångra', '#bk-toast button')
    await toast(p, 'Ångrat.')
    c.ok('which can be undone', await p.js(f'[BK.inspect().me.slant, {STORED}.writers[0].slant]'), [True, True])
    await p.reload()
    c.ok('and stays so', await p.js('BK.inspect().me.slant'), True)

    # Two quick presses fetch it once: the second would leave nothing to undo.
    await settings(p)
    await days(p)
    was = len(await copies_of(p))
    await p.ev("(b => { b.click(); b.click(); })(document.querySelector('#bk-days [aria-label=\"Hämta tillbaka: I går\"]')); 1")
    await toast(p, 'Allt är som det var: i går.')
    c.ok('pressed twice it is fetched once', [len(await copies_of(p)) - was, await p.js('BK.inspect().me.slant')], [1, False])
    await p.press('Ångra', '#bk-toast button')
    await toast(p, 'Ångrat.')
    c.ok('and that is undone', await p.js('BK.inspect().me.slant'), True)
    # Another window has taken one of them away since the list was drawn.
    await settings(p)
    await days(p)
    await p.ev("new Promise((yes, no) => { const q = indexedDB.open('bokstaver-copies', 1); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('copies', 'readwrite'); t.objectStore('copies').delete(`day|${BK_STORE.dayOf() - 1}`); t.oncomplete = () => { q.result.close(); yes(1); }; }; })")
    await p.click('#bk-days [aria-label="Hämta tillbaka: I går"]')
    await toast(p, 'Den kopian finns inte kvar.')
    await p.when("!document.querySelector('#bk-days [aria-label=\"Hämta tillbaka: I går\"]')", 'the list drawn anew')
    c.ok('one that has gone is not in the list any more, and nothing is changed', [await p.js('BK.inspect().me.slant'), await p.js("document.getElementById('bk-days').open")], [True, True])
    await copied(p)
    await p.key('Escape')
    await p.key('Escape')

    await settings(p)
    await days(p)
    c.has('the one from before a change says so, and when', await p.text('#bk-days ul'), 'före en ändring')
    for answer, left in (('Behåll', 4), ('Ta bort kopiorna', 0)):
        await p.press('Ta bort alla kopior', '#bk-days button')
        await p.press(answer, '#bk-ask button')
        await p.when(f"document.querySelectorAll('#bk-days li').length === {left}", f'{left} copies')
        c.ok(f'{answer}: {left} are left', len(await copies_of(p)), left)
    c.ok('what has been done is there still', await p.js(f'{STORED}.writers.length'), 1)

    # A browser that is slow to give them, or will not: the box is there all the same.
    q = await c.page()
    await writer(q)
    await at_rest(q)
    await q.ev('window.__list = BK_SAFE.list; BK_SAFE.list = () => new Promise((yes, no) => { window.__give = yes; window.__no = no; }); 1')
    await settings(q, 'Tidigare dagar')
    await q.when("document.getElementById('bk-days').open")
    c.has('it takes its time', await q.text('#bk-days'), 'Ett ögonblick')
    await q.ev("__no(new Error('none')); 1")
    await q.when("!document.getElementById('bk-days').textContent.includes('Ett ögonblick')")
    c.has('it has none', await q.text('#bk-days'), 'kan inte lägga undan några kopior', 'Spara till fil')
    await q.key('Escape')
    await q.press('Tidigare dagar', '#bk-settings button')
    await q.when("document.getElementById('bk-days').open")
    await q.key('Escape')
    await q.ev('__give([]); 1')
    await q.ev('new Promise(ok => setTimeout(ok, 200))')
    c.ok('shut before they came it stays shut', await q.js("document.getElementById('bk-days').open"), False)


# A browser that has the copies open, and does not say so until it is told to (__tell). What the page gives up waiting for is in __let.
LATE = """(() => {
  const open = IDBFactory.prototype.open, debug = console.debug, due = [], list = window.__let = [];
  let told = false;
  localStorage.setItem('kvotDebug', '1');
  console.debug = (...a) => { list.push(a.join(' ')); debug.apply(console, a); };
  IDBFactory.prototype.open = function (name) {
    const r = open.apply(this, arguments);
    if (name !== 'bokstaver-copies') return r;
    let f = null;
    Object.defineProperty(r, 'onsuccess', { get: () => f, set: g => { f = g; } });
    r.addEventListener('success', e => { if (told) f.call(r, e); else due.push(() => f.call(r, e)); });
    return r;
  };
  window.__tell = () => { told = true; for (const go of due.splice(0)) go(); };
})()"""


@part
async def late(c):
    """A browser that does not answer in time as the page begins has its copies all the same: nobody is told that it can have none, and nothing goes without a copy unasked."""
    p = await c.page()
    await writer(p, letters=known('co', 4), days=3)
    await at_rest(p)
    await copied(p)
    await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': LATE})
    await p.reload()
    await p.when("__let.some(t => t.includes('the copies] ignored: no answer'))", 'the page to give up waiting')
    await settings(p)
    await days(p)
    c.has('they cannot be read just now', await p.text('#bk-days'), 'går inte att läsa just nu', 'Spara till fil')
    await p.ev('__tell(); 1')
    await p.key('Escape')
    await days(p)
    c.has('and then they can', await p.text('#bk-days'), 'I går', 'Kim: ')
    await p.key('Escape')
    await p.ev("BK_SAFE.put = () => Promise.reject(new Error('no room')); 1")
    await p.press('Ta bort Kim', '#bk-settings button')
    c.has('a copy is promised', await p.text('#bk-ask'), 'finns en kopia under Tidigare dagar')
    await p.press('Ta bort Kim', '#bk-ask button')
    await p.when("document.getElementById('bk-ask').open && document.getElementById('bk-ask-title').textContent === 'Det blev ingen kopia'", 'to be asked once more, when there can be none')
    await p.press('Avbryt', '#bk-ask button')
    await p.when("!document.getElementById('bk-ask').open")
    c.ok('Kim is there still', await p.js(f'{STORED}.writers.map(w => w.who)'), ['Kim'])


@part
async def gone(c):
    """Somebody is taken away: that can be undone at once, and from a copy when it is too late for that."""
    p = await c.page(fast=REAL)
    await writer(p, letters=known('co', 4), days=3)
    await p.ev("(all => { all.writers.push(Object.assign(BK_STORE.writer('Lo'), { days: [BK_STORE.dayOf() - 1] })); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    await at_rest(p)
    kim, lo = await p.js(f'{STORED}.writers.map(w => w.id)')
    for who in (kim, lo):
        await p.ev(f"BK_KEPT.paper({json.dumps(who)}).set([{{ pts: [{{ x: 10, y: -90, t: 0 }}, {{ x: 10, y: 0, t: 90 }}], ink: 'bla' }}])")
    both = sorted(f'bokstaver.paper.{who}' for who in (kim, lo))
    c.ok('each has a blank paper', await p.js(PAPERS), both)

    async def remove(who):
        await settings(p, f'Ta bort {who}')
        said = await p.text('#bk-ask')
        await p.press(f'Ta bort {who}', '#bk-ask button')
        await toast(p, f'{who} är borttagen.')
        return said
    c.has('it says how it can be had back', await remove('Kim'), 'Ta bort Kim?', 'Tidigare dagar')
    c.ok('the other one is left, and writes', await p.js(f'[{WHO}, BK.inspect().me.who, {STORED}.writers.length]'), [['Lo'], 'Lo', 1])
    c.ok('the blank paper went along, and the other one\'s did not', await p.js(PAPERS), [f'bokstaver.paper.{lo}'])
    await p.press('Ångra', '#bk-toast button')
    await toast(p, 'Kim är tillbaka.')
    c.ok('with all that was there', await p.js('(w => [w.who, w.days.length, BK_STORE.learnedAll(w)])(BK.inspect().me)'), ['Kim', 3, 2])
    c.ok('and is kept', sorted(await p.js(f'{STORED}.writers.map(w => w.who)')), ['Kim', 'Lo'])
    c.ok('the paper as well', [await p.js(PAPERS), await p.js(f'BK_KEPT.paper({json.dumps(kim)}).get().length')], [both, 1])

    await remove('Kim')
    await p.reload()
    await settings(p)
    await days(p)
    # The latest with Kim in it. (The copy of the day is made a moment after whatever is done: on a busy computer there is one already, without.)
    await p.click('#bk-days .bk-copies button', await p.js("[...document.querySelectorAll('#bk-days .bk-copies li')].findIndex(e => e.textContent.includes('Kim: '))"))
    await toast(p, 'Allt är som det var')
    c.ok('from the copy', sorted(await p.js(WHO)), ['Kim', 'Lo'])

    # A copy has been promised, and there can be none: nothing goes before somebody has said so.
    await p.ev("window.__put = BK_SAFE.put; BK_SAFE.put = () => Promise.reject(new Error('no room')); 1")
    who = await p.js('BK.inspect().me.who')
    for answer, left in (('Avbryt', 2), ('Ta bort ändå', 1)):
        await settings(p, f'Ta bort {who}')
        await p.press(f'Ta bort {who}', '#bk-ask button')
        await p.when("document.getElementById('bk-ask').open && document.getElementById('bk-ask-title').textContent === 'Det blev ingen kopia'", 'to be asked once more')
        await p.press(answer, '#bk-ask button')
        await p.when(f'{WHO}.length === {left}', f'{left} left')
        await p.when("!document.getElementById('bk-ask').open")
        c.ok(f'no copy, {answer}: {left} are left', len(await p.js(f'{STORED}.writers')), left)
        await p.key('Escape')
    await p.press('Ångra', '#bk-toast button')
    await toast(p, f'{who} är tillbaka.')
    await p.ev('BK_SAFE.put = __put; 1')
    await p.faults('a copy before a change')

    # Nobody has said who writes here, and a file is read in: undone, nobody has said it still.
    q = await c.page()
    await writer(q, 'Lo')
    await q.ev("(all => { all.now = null; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await q.reload()
    await q.ev('__hold()')
    await q.ev("(t => { const d = new DataTransfer(), e = document.getElementById('bk-file'); d.items.add(new File([t], 'kim.json', { type: 'application/json' })); e.files = d.files; e.dispatchEvent(new Event('change', { bubbles: true })); })(BK_STORE.toFile({ v: 1, writers: [BK_STORE.writer('Kim')], now: null }))")
    await toast(q, 'Inläst: Kim.')
    c.ok('a file of one child is that child\'s', await q.js(f'[BK.inspect().me.who, {WHO}]'), ['Kim', ['Lo', 'Kim']])
    await q.ev('__hold(1000)')
    await q.press('Ångra', '#bk-toast button')
    await q.ev('__go()')
    c.ok('undone, the page asks who it is', [await q.js(f'[BK.inspect().me, {WHO}]'), await q.text('#bk-hello-title')], [[None, ['Lo']], 'Vem skriver?'])

    # When the last one goes the page begins anew, and says where they are.
    for _ in range(2):
        await remove(await p.js('BK.inspect().me.who'))
    c.ok('the first page', await p.seen('#bk-hello'))
    await days(p, '#bk-hello button')
    await p.click('#bk-days .bk-copies button', 0)
    await home(p)
    c.ok('somebody is there again', len(await p.js(WHO)) > 0)


@part
async def put_away(c):
    """A tablet that is put away right after something was written has the day's copy all the same."""
    p = await c.page(fast=REAL)
    await writer(p, letters=known('co', 4), days=3)
    await at_rest(p)
    c.ok('no copy before anything is done', await copies_of(p), [])
    await p.ev("window.__away = false; Object.defineProperty(document, 'hidden', { get: () => __away, configurable: true }); 1")
    await settings(p)
    await p.spot('#bk-settings button', 0, 'Lutar lite')
    # The page's clock stands still from here: the copy that is made when there is time, some seconds later, does not come.
    await p.ev('__hold()')
    await p.press('Lutar lite', '#bk-settings button')
    c.ok('nor in the same moment: it is made when there is time', await copies_of(p), [])
    await p.ev("__away = true; document.dispatchEvent(new Event('visibilitychange')); 1")
    await p.when("BK_SAFE.list().then(l => l.length === 1)", 'the copy of a page that is put away')
    await p.ev('__go()')
    c.ok('it has what was done last', await p.ev('BK_SAFE.list().then(l => BK_SAFE.get(l[0].key)).then(s => s.writers[0].slant)'), True)

    # All of them are to go while one is on its way. The browser will not: it says so, and the one on its way comes.
    away = "__away = {}; document.dispatchEvent(new Event('visibilitychange')); 1"

    async def written_and_cleared(choice):
        await p.ev(away.format('false'))
        await p.press(choice, '#bk-settings button')
        await days(p)
        await p.press('Ta bort alla kopior', '#bk-days button')
        await p.press('Ta bort kopiorna', '#bk-ask button')
    await p.ev("__hold(); window.__clear = BK_SAFE.clear; BK_SAFE.clear = () => Promise.reject(new Error('no answer')); 1")
    await written_and_cleared('Raka')
    await toast(p, 'Kopiorna gick inte att ta bort.')
    c.ok('what could not be taken away is there still', [await p.count('#bk-days li'), len(await copies_of(p))], [1, 1])
    await expected(c, p, 'and it is told as a fault', 'taking the copies away')
    await p.ev(away.format('true'))
    await p.when('BK_SAFE.list().then(l => BK_SAFE.get(l[0].key)).then(s => s.writers[0].slant === false)', 'the copy that was on its way')
    await p.ev('BK_SAFE.clear = __clear; 1')
    await p.key('Escape')
    # They go: the one on its way does not come either. The next that is written makes one.
    await written_and_cleared('Lutar lite')
    await p.when("!document.querySelector('#bk-days li')", 'no copies')
    await p.ev(away.format('true'))
    c.ok('taken away, none comes of itself', await copies_of(p), [])
    await p.ev(away.format('false'))
    await p.key('Escape')
    await p.press('Raka', '#bk-settings button')
    await p.ev(away.format('true'))
    await p.when("BK_SAFE.list().then(l => l.length === 1)", 'the copy of what is written after that')
    await p.ev('__go()')


@part
async def from_help(c):
    """Help names the copies and the overview, and is there still when they have been looked at."""
    opened = "['help', 'days', 'over'].filter(id => document.getElementById('bk-' + id).open)"
    p = await c.page(fast=REAL)
    await writer(p, letters=known('co', 4), days=3)
    await copied(p)
    await settings(p, 'Lutar lite')
    await p.key('Escape')
    await with_key(p, '#bk-top button', 'Om sidan, och för vuxna')
    await days(p, '#bk-help button')
    c.ok('the copies lie over it', await p.js(opened), ['help', 'days'])
    await p.key('Escape')
    c.ok('and shut they leave it there', await p.js(opened), ['help'])
    await with_key(p, '#bk-help button', 'Översikten')
    c.has('so does the overview', await p.text('#bk-over'), 'Översikt: Kim')
    await p.key('Escape')
    c.ok('it is there still', await p.js(opened), ['help'])
    c.ok('and the keyboard is where it was', await p.ev('document.activeElement.textContent'), 'Översikten')
    await days(p, '#bk-help button')
    await p.click('#bk-days [aria-label="Hämta tillbaka: I går"]')
    await toast(p, 'Allt är som det var: i går.')
    c.ok('what is had back is shown on the page itself', [await p.js(opened), await p.seen('#bk-home'), await p.js('BK.inspect().me.slant')], [[], True, False])
    c.ok('and the keyboard is where Help was opened', await p.ev("document.activeElement.getAttribute('aria-label')"), 'Om sidan, och för vuxna')


@part
async def of_two(c):
    """A file of two children, on a device where nobody writes: both are there, and the page asks who it is."""
    p = await c.page()
    await p.load()
    await p.ev("""(t => { const d = new DataTransfer(), e = document.getElementById('bk-file'); d.items.add(new File([t], 'de.json', { type: 'application/json' })); e.files = d.files; e.dispatchEvent(new Event('change', { bubbles: true })); })
      (BK_STORE.toFile({ v: 1, writers: ['Kim', 'Lo'].map(w => Object.assign(BK_STORE.writer(w), { days: [BK_STORE.dayOf() - 1] })), now: null }))""")
    await toast(p, 'Inläst: Kim och Lo.')
    c.ok('it asks who writes', await p.text('#bk-hello-title'), 'Vem skriver?')
    c.ok('and has both', await p.js("[...document.querySelectorAll('#bk-hello-who b')].map(e => e.textContent)"), ['Kim', 'Lo'])
    await p.click('#bk-hello-who button', 1)
    await home(p)
    c.has('whoever is pointed out goes on', await p.text('#bk-today'), 'Hej Lo!')
    await p.reload()
    c.ok('and is it the next time, too', await p.js('BK.inspect().me.who'), 'Lo')


# ── What cannot be read, and what is not kept ────────────────────────────────

@part
async def damaged(c):
    """What was kept is cut short: it is put aside, and a copy or a file takes its place."""
    p = await c.page()
    await writer(p, letters=known('co', 4), days=3)
    await copied(p)
    half = await p.ev("(t => { const half = t.slice(0, t.length >> 1); localStorage.setItem(BK_STORE.KEY, half); return half; })(localStorage.getItem(BK_STORE.KEY))")
    await p.reload()
    c.has('it says so', await p.text(NOTICE), 'Det som var sparat gick inte att läsa.', 'Tidigare dagar', 'Läs in fil')
    c.ok('it begins with the first page', await p.seen('#bk-hello'))
    await expected(c, p, 'a text that cannot be read', 'reading what is kept')
    c.ok('the text itself is put aside', await p.ev("localStorage.getItem('bokstaver.v1.damaged')"), half)
    await days(p, f'{NOTICE} button')
    await p.click('#bk-days .bk-copies button', 0)
    await home(p)
    c.ok('it is back', await p.js(f'(w => [w.who, w.days.length, BK_STORE.learnedAll(w)])({STORED}.writers[0])'), ['Kim', 3, 2])
    c.ok('and nothing more is said of it', await p.seen(NOTICE), False)
    await p.reload()
    c.ok('nor the next time', [await p.seen(NOTICE), await p.js('BK.inspect().me.who')], [False, 'Kim'])

    # Somebody who does not want to hear of it, and begins anew.
    await p.ev("localStorage.setItem(BK_STORE.KEY, 'nonsense')")
    await p.reload()
    await p.press('Stäng', f'{NOTICE} button')
    c.ok('it can be shut', await p.seen(NOTICE), False)
    await p.type('#bk-who-field', 'Mio')
    await p.press('Höger')
    await p.press('Kom igång')
    await home(p)
    c.ok('and the page is used as if it were new', await p.js(f'{STORED}.writers.map(w => w.who)'), ['Mio'])
    await expected(c, p, 'nonsense', 'reading what is kept')


# A browser that has room for so many characters, the page's own, and one that has none at all.
ROOM = """(room => {
  const set = Storage.prototype.setItem;
  window.__room = n => { room = n; };
  Storage.prototype.setItem = function (k, v) {
    let used = 0;
    for (let i = 0; i < localStorage.length; i++) { const q = localStorage.key(i); if (q !== k) used += q.length + localStorage.getItem(q).length; }
    if (used + k.length + String(v).length > room) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    set.call(this, k, v);
  };
})(%s)"""


@part
async def refused(c):
    """A browser that keeps nothing says so, and why, until it does."""
    p = await c.page()
    await writer(p, letters=known('co', 4))
    await p.ev(ROOM % 0)
    await settings(p, 'Lutar lite')
    c.has('a private window', await p.text(NOTICE), 'Det som görs nu sparas inte.', 'sparar inget här', 'privat')
    c.ok('what was chosen counts all the same', await p.js(f'[BK.inspect().me.slant, {STORED}.writers[0].slant]'), [True, False])
    await p.key('Escape')
    await p.press('Spara till fil', f'{NOTICE} button')
    await p.when('__said.shared.length + __said.saved.length')
    c.ok('it can be had as a file', bool(re.search(r'bokstaver-\d{4}-\d\d-\d\d\.json', json.dumps(await p.js('__said')))))
    c.ok('it goes on being said', await p.seen(NOTICE))
    await p.ev('__room(1e9)')
    await settings(p, 'Raka')
    c.ok('until it is kept', [await p.seen(NOTICE), await p.js(f'{STORED}.writers[0].slant')], [False, False])
    await p.key('Escape')

    # Full: that is another reason, and another sentence.
    used = await p.js("Object.entries({ ...localStorage }).reduce((n, [k, v]) => n + k.length + v.length, 0)")
    await p.ev(f'__room({used + 20})')
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.ev("document.getElementById('bk-own-field').value = Array.from({ length: 9 }, (_, i) => `en ganska lång mening nummer ${i}`).join('\\n')")
    await p.press('Spara', '#bk-own button')
    c.has('no room', await p.text(NOTICE), 'inte plats för mer')
    c.ok('nothing is lost meanwhile', await p.js('BK.inspect().me.own.length'), 9)

    # What can be done without gives its room: a blank paper, and a text that was put aside.
    q = await c.page()
    await writer(q, letters=known('co', 4))
    await q.ev("localStorage.setItem('bokstaver.v1.damaged', 'x'.repeat(4000)); for (const k of ['', '.' + BK.inspect().me.id, '.another']) localStorage.setItem('bokstaver.paper' + k, JSON.stringify({ who: BK.inspect().me.id, ink: [Array(1400).fill(1)] })); 1")
    used = await q.js("Object.entries({ ...localStorage }).reduce((n, [k, v]) => n + k.length + v.length, 0)")
    await q.ev(ROOM % (used + 20))
    await q.press('Skriv', '.bk-tabs button')
    await q.press('Egna ord')
    await q.ev("document.getElementById('bk-own-field').value = Array.from({ length: 9 }, (_, i) => `en ganska lång mening nummer ${i}`).join('\\n')")
    await q.press('Spara', '#bk-own button')
    c.ok('room is made', await q.js(f"[{STORED}.writers[0].own.length, localStorage.getItem('bokstaver.v1.damaged'), {PAPERS}]"), [9, None, []])
    c.ok('and nothing need be said', await q.seen(NOTICE), False)


@part
async def papers(c):
    """Everybody has a blank paper of their own. There was a single one on the device when the page first came out: that one is its writer's."""
    p = await c.page()
    await writer(p, 'Kim')
    await p.ev("(all => { all.writers.push(BK_STORE.writer('Lo')); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    kim, lo = await p.js(f'{STORED}.writers.map(w => w.id)')
    await p.ev(f"localStorage.setItem('bokstaver.paper', JSON.stringify({{ who: {json.dumps(lo)}, ink: BK_STORE.pack([[{{ x: 10, y: -90, t: 0 }}, {{ x: 10, y: -40, t: 90 }}, {{ x: 12, y: 0, t: 180 }}]]), by: ['gron'] }})); 1")      # as it was put down then
    await p.reload()

    async def written(who):
        """Somebody takes out their paper, writes an i on it and puts it away: the inks that were there, and what the device has afterwards."""
        if who not in await p.text('#bk-who'):
            await p.click('#bk-who')
            await p.click('#bk-writers li button', ['Kim', 'Lo'].index(who))
            await p.when(f"document.getElementById('bk-who').textContent.includes({json.dumps(who)})", f'{who} to write')
        await p.press('Skriv', '.bk-tabs button')
        await p.click('.bk-game', 3)
        await p.when('!!BK.inspect().stage')
        inks = await p.stage('p.cells[0].strokes.map(r => r.ink)')
        for run in await p.js("__pens('i', 0)"):
            await p.stroke(run)
        await p.press('Klar')
        await home(p)
        return [inks, await p.js(PAPERS)]
    old, kims, los = 'bokstaver.paper', f'bokstaver.paper.{kim}', f'bokstaver.paper.{lo}'
    c.ok('Kim begins on an empty one, and leaves the other alone', await written('Kim'), [[], [old, kims]])
    c.ok('Lo finds what there was, and has it under a name of its own from then on', await written('Lo'), [['gron'], sorted([kims, los])])
    c.ok('Kim\'s is as it was left', await written('Kim'), [['bla', 'bla'], sorted([kims, los])])
    c.ok('and so is Lo\'s', await written('Lo'), [['gron', 'bla', 'bla'], sorted([kims, los])])
    # What is no paper is nobody's, and stands in nobody's way.
    for text in ('{"who":', 'null', '[]', json.dumps({'who': kim, 'ink': 'rubbish'}), json.dumps({'who': kim, 'ink': [['x'], 7, None]})):
        await p.ev(f'localStorage.setItem({json.dumps(kims)}, {json.dumps(text)}); 1')
        c.ok(f'a damaged one is an empty one: {text}', await p.js(f'BK_KEPT.paper({json.dumps(kim)}).get().length'), 0)
    c.ok('that can be written on again', await written('Kim'), [[], sorted([kims, los])])


# ── What nobody had foreseen ─────────────────────────────────────────────────

@part
async def broken(c):
    """An exercise that breaks, and something that is pressed: the page says so and goes on."""
    p = await c.page()
    await writer(p, letters=known('hund', 3), own=['hund'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when('!!BK.inspect().stage')
    await p.write_word('hund')
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read')
    await p.ev("BK_PLAY.own = null; BK_DRAW.wrap = () => { throw new Error('planted'); }; 1")
    await p.press('Nästa')
    await toast(p, 'Övningen avbröts av något oväntat. Det du hann skriva är sparat.')
    c.ok('one is back at the page', await p.js("[!!BK.inspect().stage, document.getElementById('bk-home').hidden]"), [False, False])
    c.ok('and what was written counts', await p.js(f'{STORED}.writers[0].words'), 4)
    await expected(c, p, 'an exercise', 'planted')

    await p.ev("BK_MINE.view = () => { throw new Error('planted'); }; 1")
    await p.spot('.bk-tabs button', 0, 'Min handstil')
    await p.ev('__hold()')      # so that the line, and its button, is there for as long as it takes
    await p.press('Min handstil', '.bk-tabs button')
    await toast(p, 'Något gick snett.')
    await expected(c, p, 'something that is pressed', 'planted')
    await p.ev('window.__old = true; __hold(1000)')
    await p.press('Ladda om', '#bk-toast button')
    await p.when('typeof __old === "undefined"')
    await p.ready()
    await p.press('Min handstil', '.bk-tabs button')
    c.has('loaded again it is whole', await p.text('#bk-mine'), 'Min handstil')

    # A press that finds the page being drawn anew under it, because something has become known, is a press all the same.
    await settings(p)
    x, y = json.loads(await p.spot('#bk-settings [aria-label="Hand"] button', 0, 'Vänster'))
    for kind in ('mousePressed', 'mouseReleased'):
        await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        if kind == 'mousePressed':
            await p.ev("dispatchEvent(new Event('appinstalled')); document.querySelector('#bk-settings [aria-label=\"Hand\"]').dataset.was = 'here'; 1")
    c.ok('it counts', await p.js('BK.inspect().me.left'), True)
    await p.when("!document.querySelector('#bk-settings [data-was]')", 'and the settings are drawn anew afterwards')


@part
async def lacking(c):
    """One of the page's files does not come: it says so, or does as well without. Each of them in turn."""
    p = await c.page()
    await p.load()
    parts = await p.js("[...document.querySelectorAll('script[src], link[rel=\"stylesheet\"]')].map(e => e.getAttribute('src') || e.getAttribute('href'))")
    own = [s for s in parts if '/bokstaver/' in s and 'bokstaver-family' not in s]
    c.ok('there are many', len(own) > 20)
    fine, line = [], asyncio.Semaphore(4)

    async def left(q):
        """Done with the page while its site is there: what it goes on asking for would find nobody."""
        await q.call('Page.navigate', {'url': 'about:blank'})
        q.errors.clear()

    async def without(src):
        async with line, Site() as site:
            site.other[src[2:].split('?')[0]] = None
            q = await c.page()
            # (the worker, which would go on fetching by itself, has its own test)
            await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'delete Navigator.prototype.serviceWorker;'})
            await q.call('Page.navigate', {'url': site.origin + '/bokstaver.html'})
            how = await q.when("document.readyState === 'complete' && (!document.getElementById('bk-oops').hidden ? 'says so' : !document.getElementById('bk-hello').hidden && document.getElementById('bk-hands').children.length ? 'does without' : '')", f'the page without {src}')
            q.errors.clear()
            if src in own or 'kvot-actions' in src or 'kvot.css' in src:
                c.ok(f'without {src}', how, 'says so')
                c.ok(f'without {src}: nothing else is there to press', await q.seen('#bk-hello') or await q.seen('#bk-home'), False)
            else:
                fine.append(src)
                c.ok(f'without {src}', how, 'does without')
            if src == own[3]:
                site.other.clear()
                await q.press('Ladda om sidan', '#bk-oops button')
                await q.ready()
                c.ok('loaded again it is whole', [await q.seen('#bk-oops'), await q.seen('#bk-hello')], [False, True])
            await left(q)
    await asyncio.gather(*[without(s) for s in parts])
    c.ok('the site\'s own and the family\'s can be done without', len(fine) > 6)

    # Without the script that failures are told by, a failure is still put right.
    async with Site() as site:
        site.other['resources/js/kvot-errors.js'] = None
        q = await c.page()
        q.url = site.origin + '/bokstaver.html'
        await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': "delete Navigator.prototype.serviceWorker; Object.defineProperty(window, 'indexedDB', { value: undefined });"})
        await writer(q, letters=known('hund', 3))
        await q.press('Bokstäver', '.bk-tabs button')
        await q.ev("BK_LESSON.learn = () => { throw new Error('planted'); }; 1")
        await q.click('.bk-tile[aria-label^="Lilla h,"]')
        await toast(q, 'Övningen avbröts av något oväntat.')
        c.ok('nor is it stuck without the site\'s script for failures', await q.js("[typeof kvotTrace, !!BK.inspect().stage, document.getElementById('bk-home').hidden]"), ['undefined', False, False])
        await expected(c, q, 'without the script for failures', 'planted', 'kvot-errors', 'net::ERR', 'Failed to load')
        await left(q)


# ── A newer version ──────────────────────────────────────────────────────────

@part
async def newer(c):
    """A tablet that has had the page open for long hears that there is a newer one, and nobody hears it for nothing."""
    p = await c.page()
    await writer(p, letters=known('co', 4))
    look = "BK_KEPT.ago(2 * 3600e3); document.dispatchEvent(new Event('visibilitychange')); 1"
    await p.ev("window.__asked = 0; window.__page = t => t; const get = window.fetch; window.fetch = async (u, o) => { if (!/bokstaver\\.html/.test(String(u))) return get(u, o); __asked++; const r = await get(u, o); return new Response(__page(await r.text()), { status: r.status }); }; 1")
    await p.ev("document.dispatchEvent(new Event('visibilitychange')); 1")
    c.ok('not asked for at every look', await p.js('__asked'), 0)
    await p.ev(look)
    await p.when('__asked === 1')
    await p.ev('new Promise(ok => setTimeout(ok, 500))')
    c.ok('the same version: nothing is said', await p.seen(NOTICE), False)
    await p.ev("__page = t => t.replace(/(bokstaver-play\\.js\\?v=)\\w+/, '$1another'); 1")
    await p.ev(look)
    await p.when("!document.getElementById('bk-notice').hidden", 'the news')
    c.has('it says so', await p.text(NOTICE), 'nyare version', 'Ladda om', 'Stäng')
    await p.press('Stäng', f'{NOTICE} button')
    c.ok('and need not be heeded', await p.seen(NOTICE), False)

    # In the middle of an exercise nothing is asked, and a server in trouble has no newer version.
    n = await p.js('__asked')
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla c,"]')
    await p.when('!!BK.inspect().stage')
    await p.ev(look)
    c.ok('not while somebody writes', await p.js('__asked'), n)
    await p.key('Escape')
    await p.ev("window.fetch = async () => new Response('<h1>Bad gateway</h1>', { status: 502 }); 1")
    await p.ev(look)
    await p.ev('new Promise(ok => setTimeout(ok, 500))')
    c.ok('a server in trouble', await p.seen(NOTICE), False)


if __name__ == '__main__':
    sys.exit(asyncio.run(main('what is kept is kept, and what goes wrong is told')))
