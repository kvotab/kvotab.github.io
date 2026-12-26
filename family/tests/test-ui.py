#!/usr/bin/env python3
"""The family link as people meet it, in headless Chrome: a small test game
(toy.html) on several devices, and the family's own server run by Node.

    python3 family/tests/test-ui.py              every part, about half a minute
    python3 family/tests/test-ui.py join one     only these

It starts what it needs on free ports and stops it again (devices.py, which
also says how to run it in Safari's engine). Needs Google Chrome, Node and
Python's websockets.
"""
import asyncio
import sys

from devices import Checks, House

MANY, ONE = 'family/tests/toy.html', 'family/tests/toy.html'
c = Checks()
ok, same = c.ok, c.same

# What the test game has, by what things are called; the one it begins with, who has done nothing, is left out.
FACTS = "Object.fromEntries(Object.values(store.people).filter(p => p.name !== 'Jag').map(p => [p.name, Object.keys(p.facts).sort().join()]).sort())"
LISTS = "Object.values(store.lists).map(l => l.text).sort()"


async def fact(t, who, name):
    await t.ev(f"doing(s => {{ const p = Object.values(s.people).find(p => p.name === '{who}') || (s.people.p9 = {{ name: '{who}', facts: {{}} }}); p.facts['{name}'] = {{ d: 1, n: 1 }}; }})")


async def a_list(t, name):
    await t.ev(f"doing(s => {{ s.lists['e' + (10 + Math.floor(Math.random() * 1e6))] = {{ name: 'Lista', text: '{name}' }}; }})")


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with House() as house:
        parts = {}

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def nothing():
            """Where there is no server nothing of it shows; where there is one, nobody is asked before somebody joins."""
            a = await house.device(MANY, server=False)
            same('no server: nothing in the settings', await a.section(), '')
            await fact(a, 'Kim', 'x')
            await a.go('#familj=AwoRGB8mLTQ7QklQV15lbMzV')
            same('no server: a link does nothing', [await a.dialog(), await a.ev('location.hash')], ['', '#familj=AwoRGB8mLTQ7QklQV15lbMzV'])
            b = await house.device(MANY)
            ok('a server: it can be chosen in the settings', 'Dela med familjen' in await b.section(), await b.section())
            await fact(b, 'Kim', 'x')
            await b.hide()
            await b.hide(False)
            await b.click('[data-family] button')
            await b.view('start')
            ok('the dialog says that no account is needed', 'Inget konto' in await b.dialog())
            # The second of two quick taps is not for what is there now: looked at in the very moment when the view has changed, and a while after.
            quick = await b.js("""new Promise(go => {
              const all = () => [...document.querySelectorAll('.kvf-body button')], body = document.querySelector('.kvf-body');
              const reached = () => all().map(b => { const r = b.getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return on === b; });
              new MutationObserver((m, o) => { o.disconnect(); const first = reached(); setTimeout(() => go([first, reached()]), 700); }).observe(body, { childList: true });
              all().find(b => b.textContent === 'Skapa en familj').click();
            })""")
            same('a second quick tap reaches nothing, a later one does', quick, [[False, False], [True, True]])
            whose = 'Har någon övat här som ”Jag” räknas det till den personen.'
            ok('nobody is spoken of who is not there', 'Jag' not in await b.dialog(), await b.dialog())
            await b.press('Tillbaka')
            await b.ev('jag = true')
            await b.press('Skapa en familj')
            ok('whoever makes a family is told whose that is which was done without a name', whose in await b.dialog(), await b.dialog())
            await b.shot('make.png')
            await b.press('Tillbaka')
            await b.press('Gå med i en familj')
            await b.press('Tillbaka')
            await b.shut()
            await asyncio.sleep(2.6)   # longer than a change waits before it is shared
            for t, name in ((a, 'no server'), (b, 'no family')):
                same(f'{name}: nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same(f'{name}: nothing is kept', await t.js("(async () => [Object.keys(localStorage).filter(k => k.includes('family')), (await indexedDB.databases()).map(d => d.name)])()"), [[], []])
            await clean(a, b)

        @part
        async def join():
            """A family is made, another device joins by the link, a third one by a code."""
            a = await house.device(MANY)
            await fact(a, 'Kim', 'x')
            await a_list(a, 'hund')
            link = await a.make('Pappa')
            ok('the link is to this page, with the key after #', link.startswith(f'{house.origin}/{MANY}#familj=') and len(link.split('=')[1]) == 24, link)
            await a.shot('invite.png')
            read = await a.js("""(async () => { if (typeof BarcodeDetector === 'undefined') return 'no reader';
              const svg = document.querySelector('.kvf-qr svg').outerHTML, img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg width="600" height="600" ')); await img.decode();
              const k = Object.assign(document.createElement('canvas'), { width: 600, height: 600 }), x = k.getContext('2d'); x.drawImage(img, 0, 0, 600, 600);
              return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(k)).map(q => q.rawValue)[0] || 'nothing read'; })()""")
            ok('the QR code says the same as the link', read in (link, 'no reader'), read)
            b = await house.device(MANY)
            await fact(b, 'Eva', 'y')
            await b.go('#' + link.split('#')[1])
            await b.view('invited')
            same('the key is taken out of the address at once', await b.ev('location.href'), f'{house.origin}/{MANY}')
            asked = [u for u in b.asked if u.startswith(house.family)]
            same('nobody is asked before Join is pressed', asked, [])
            await b.ev('jag = true')
            await b.press('Gå med')
            await b.view('who')
            ok('who is there already can be chosen', 'Pappa' in await b.dialog(), await b.dialog())
            ok('and whoever joins is told whose that is which was done without a name', '”Jag”' in await b.dialog(), await b.dialog())
            await b.shot('who.png')
            await b.type('Kim')
            await b.press('Klar')
            await b.view('told')
            await b.when(f"JSON.stringify({FACTS}) === JSON.stringify({{ Eva: 'y', Kim: 'x' }})", 'both people on the second device')
            same('the list came too', await b.js(LISTS), ['hund'])
            await b.shut()
            await a.now()
            same('and what the second one had is on the first', await a.js(FACTS), {'Kim': 'x', 'Eva': 'y'})
            await a.when("document.querySelector('.kvf-note').textContent.includes('är med i familjen nu')", 'whoever invites sees the device come')
            # By code.
            await a.ev("[...document.querySelectorAll('.kvf-body button')].find(b => b.textContent === 'Visa en kod').focus()")
            await a.key('Enter')
            code = await a.when("(e => e && e.textContent)(document.querySelector('.kvf-shown'))", 'a code')
            ok('the code is ten letters', len(code) == 11 and code[5] == ' ', code)
            await a.view('invite')
            same('whoever goes by the keys is where they were', await a.ev('document.activeElement.textContent'), 'Visa en kod')
            d = await house.device(MANY)
            await d.click('[data-family] button')
            await d.press('Gå med i en familj')
            await d.type('hej')
            await d.press('Gå med')
            await d.when("document.querySelector('.kvf-note').textContent.includes('tio bokstäver')")
            await d.type('BCDFG HJKLM' if code != 'BCDFG HJKLM' else 'BCDFG HJKLN')
            await d.press('Gå med')
            await d.when("document.querySelector('.kvf-note').textContent.includes('finns inte')")
            await d.type(code.lower())
            await d.press('Gå med')
            await d.view('who')
            await d.press('Kim')
            await d.view('told')
            await d.when(f"Object.keys({FACTS}).length === 2")
            same('by a code: everything is there', await d.js(FACTS), {'Kim': 'x', 'Eva': 'y'})
            # The server's own view: ids and locked boxes.
            same('three devices are known', len((await d.js('KVOT_FAMILY.inspect().home.devices'))), 3)
            # The same link once more, a broken one, another family's.
            await d.shut()
            await d.go('#' + link.split('#')[1])
            await d.view('invited')
            await d.press('Gå med')
            await d.when("document.querySelector('.kvf-dialog').textContent.includes('redan med i familjen')")
            await d.press('Stäng', 0)
            await d.go('#familj=' + link.split('=')[1][:-3])
            await d.when("(e => e && e.textContent.includes('inte hel'))(document.querySelector('.kvf-dialog[open]'))")
            await d.press('Stäng', 0)
            await d.go('#familj=AwoRGB8mLTQ7QklQV15lbMzV')
            await d.view('invited')
            await d.press('Gå med')
            await d.when("document.querySelector('.kvf-dialog').textContent.includes('annan familj')")
            await clean(a, b, d)

        @part
        async def sharing():
            """What is done on one device comes to the others: by itself, when the page is hidden, when the network is back."""
            a = await house.device(MANY, before='{ const now = Date.now; let later = 0; Date.now = () => now() + later; window.pass = s => { later += s * 1000; }; }')
            link = await a.make('Pappa')
            await a.shut()
            await a.now()
            b = await house.device(MANY)
            await b.join(link, new='Kim')
            await b.shut()
            await b.now()
            still = '!KVOT_FAMILY.inspect().games.toy.dirty && !KVOT_FAMILY.inspect().games.toy.running && !KVOT_FAMILY.inspect().games.toy.timer'
            await a.ev('pass(30)')
            await fact(a, 'Kim', 'one')
            await a.when(still, 'the change to be shared by itself')
            await b.now()
            same('a change is shared by itself', await b.js(FACTS), {'Kim': 'one'})
            # Somebody who goes on and on is not shared each time, but twice a minute.
            for n in range(3):
                await a.ev(f"doing(s => {{ s.count = {n + 100}; }})")
                await a.when(still, 'the first few to be shared at once')
            puts = await house.puts(a)
            for n in range(6):
                await a.ev(f"pass(4); doing(s => {{ s.look = 'look {n}'; s.count = {n}; }})")
            same('while somebody goes on it waits', [await house.puts(a) - puts, await a.js('KVOT_FAMILY.inspect().games.toy.dirty')], [0, True])
            for n in range(3):
                await a.ev(f'pass(4); doing(s => {{ s.count = 9 + {n}; }})')
            await a.when(still, 'and is shared within half a minute')
            same('then once for all of it', await house.puts(a) - puts, 1)
            await b.now()
            same('and all of it', await b.js('store.count'), 11)
            await fact(b, 'Kim', 'two')
            await b.hide()
            await b.when('!KVOT_FAMILY.inspect().games.toy.dirty && !KVOT_FAMILY.inspect().games.toy.running')
            await a.now()
            same('a page that is hidden shares at once', await a.js(FACTS), {'Kim': 'one,two'})
            await b.hide(False)
            # Without a network.
            await a.offline()
            await a.ev('pass(40)')
            await fact(a, 'Kim', 'three')
            await a.when("KVOT_FAMILY.inspect().games.toy.trouble === 'offline'")
            ok('without contact: it says so', 'Ingen kontakt just nu' in await a.section(), await a.section())
            for _ in range(4):
                await a.now()    # each time in vain, and longer until the next
            await a.offline(False)
            await a.when("['toy', 'familj'].every(id => (g => !g.trouble && !g.dirty)(KVOT_FAMILY.inspect().games[id]))", 'sharing again as soon as the network is back')
            same('with contact again: it says nothing of it', await a.section(), 'Delas med familjen. Familjen …')
            # Two change at the same time.
            await fact(a, 'Kim', 'four')
            await fact(b, 'Kim', 'five')
            await a_list(b, 'katt')
            await asyncio.gather(a.now(), b.now())
            await a.now()
            await b.now()
            both = [await a.js(FACTS), await b.js(FACTS)]
            same('two at the same time: both have all of it', both, [{'Kim': 'five,four,one,three,two'}] * 2)
            # Something taken away is gone on the other one, too.
            await b.ev('doing(s => { s.lists = {}; })')
            await b.now()
            await a.now()
            same('what is taken away is gone', await a.js(LISTS), [])
            # Busy: what is done here is sent, but what is new waits until the hands are off it.
            await a.ev('busy = true; pass(40)')
            await fact(a, 'Kim', 'busy')
            await a.when(still, 'what is done here to be shared')
            await b.now()
            ok('busy: what is done here after some quiet is sent all the same', 'busy' in (await b.js(FACTS))['Kim'], await b.js(FACTS))
            puts = await house.puts(a)
            await fact(a, 'Kim', 'more')
            await a.ev('KVOT_FAMILY.now()')
            same('busy: what follows waits', await house.puts(a), puts)
            await fact(b, 'Kim', 'six')
            await b.now()
            await a.hide()
            await a.hide(False)
            await a.ev('KVOT_FAMILY.now()')
            before = await a.ev('taken')
            ok('busy: nothing is changed under the hands', 'six' not in (await a.js(FACTS))['Kim'])
            await fact(a, 'Kim', 'seven')
            await a.hide()
            await a.when('!KVOT_FAMILY.inspect().games.toy.running')
            await b.now()
            await a.hide(False)
            ok('busy, and the page is hidden: what is new here is sent all the same', 'seven' in (await b.js(FACTS))['Kim'], await b.js(FACTS))
            await a.ev('busy = false')
            await a.when("Object.values(store.people)[0].facts.six", 'what is new when the hands are off')
            same('busy no more: taken in once', await a.ev('taken') - before, 1)
            # Read again: still in step, and nothing more is written.
            await a.reload()
            await a.when('KVOT_FAMILY.inspect().games.toy.at > 0')
            puts = await house.puts(a)
            await a.now()
            await a.now()
            same('nothing new: nothing is sent', await house.puts(a), puts)
            await clean(a, b)

        @part
        async def tabs():
            """Two tabs of one device, one of which does not hear the other."""
            a = await house.device(MANY)
            await fact(a, 'Kim', 'one')
            link = await a.make('Pappa')
            await a.shut()
            await a.now()
            b = await house.device(MANY)
            await b.join(link, 'Pappa')
            await b.shut()
            await b.now()
            d = await house.device(MANY)
            beside = await d.beside()
            await d.join(link, 'Pappa')
            await beside.when(f"KVOT_FAMILY.inspect().home && {FACTS}.Kim === 'one'", 'a tab that was open already is in the family too')
            await d.shut()
            await beside.click('[data-family] button')
            await beside.view('family')
            await d.click('[data-family] button')
            await d.press('Lämna familjen …')
            await d.press('Lämna')
            await d.view('told')
            await beside.when("!KVOT_FAMILY.inspect().home && document.querySelector('[data-family]').textContent.includes('Dela med familjen')", 'and out of it when the other one leaves')
            await beside.view('start')
            await beside.shut()
            old = await a.beside('?deaf')
            await fact(b, 'Kim', 'two')
            await a_list(b, 'mus')
            await b.now()
            await a.now()
            same('the first tab has it', await a.js(FACTS), {'Kim': 'one,two'})
            await fact(old, 'Kim', 'three')      # writes its old copy over what the first one saved
            await old.now()
            await a.reload()
            await a.now()
            await b.now()
            same('an old copy takes nothing away', [await b.js(FACTS), await b.js(LISTS)], [{'Kim': 'one,three,two'}, ['mus']])
            same('and the tab with the old copy has all of it again', await old.js(FACTS), {'Kim': 'one,three,two'})
            # What is known of the family: another tab has changed it, and this one has not heard of that yet.
            await a.ev("(h => { h.people.eva = { name: 'Eva' }; localStorage.setItem('kvot.family.v1', JSON.stringify(h)); })(JSON.parse(localStorage.getItem('kvot.family.v1')))")
            await a.click('[data-family] button')
            await a.press('Lägg till någon')
            await a.type('Bo')
            await a.press('Lägg till')
            await a.view('family')
            same('two tabs that have each added somebody', await a.js("Object.values(KVOT_FAMILY.inspect().home.people).map(p => p.name).sort()"), ['Bo', 'Eva', 'Pappa'])
            await clean(a, b, old, d, beside)

        @part
        async def locks():
            """A tab that has its turn and never gives it back (it sleeps, say): the others wait, and then take it. The page's timers go ten times as fast here."""
            a = await house.device(MANY, before='{ const real = window.setTimeout; window.setTimeout = (f, ms, ...more) => real(f, ms / 10, ...more); }')
            await a.make('Pappa')
            await a.shut()
            await a.now()
            beside = await a.beside()
            await beside.ev("window.held = 'asked'; navigator.locks.request('kvot-family toy', () => { window.held = 'mine'; return new Promise(() => {}); }).catch(e => { window.held = e.name; }); 1")
            await beside.when("window.held === 'mine'")
            puts = await house.puts(a)
            for n in range(3):
                await fact(a, 'Kim', f'x{n}')
                await a.now()
                if await beside.ev("window.held !== 'mine'"):
                    break
            ok('the first two times it waits for its turn, and gives up', n > 0, n)
            await a.when("!KVOT_FAMILY.inspect().games.toy.dirty && !KVOT_FAMILY.inspect().games.toy.running", 'its turn in the end')
            same('it has been taken from the tab that did not give it back', await beside.ev('window.held'), 'AbortError')
            ok('and everything is shared', await house.puts(a) > puts)
            await clean(a, beside)

        @part
        async def one():
            """A game for one: whose it is, and somebody else in their place."""
            a = await house.device(ONE, '?one')
            await a.ev('doing((s, m) => { s.stars.l1 = 3; s.points = 30; s.loud = 9; m.models.house = "Ett hus"; })')
            link = await a.make('Pappa', lambda: plays(a, new='Kim'))
            await a.shut()
            await a.now()
            same('the one who plays is not the one who made it', await a.js("(i => [i.home.people[i.games.toy1.who].name, i.home.people[i.home.me].name])(KVOT_FAMILY.inspect())"), ['Kim', 'Pappa'])
            ok('the settings say who plays', 'Här spelar Kim' in await a.section(), await a.section())
            # A new device where nothing has been done: whoever uses it plays there, without a question.
            b = await house.device(ONE, '?one')
            await b.join(link, 'Kim')
            await b.view('told')
            await b.when('store.points === 30', 'the points on the new device')
            await b.when('shelf.models.house', 'the models, which lie by themselves')
            same('the stars came, the loudness is the device\'s own', await b.js('[store.stars, store.loud]'), [{'l1': 3}, 5])
            await b.shut()
            # Both play: the points are added up.
            await a.ev('doing(s => { s.points += 5; s.stars.l2 = 1; })')
            await b.ev('doing(s => { s.points += 5; s.stars.l2 = 2; })')
            await a.now()
            await b.now()
            await a.now()
            same('points from both are counted, and the best stars', [await a.js('[store.points, store.stars.l2]'), await b.js('[store.points, store.stars.l2]')], [[40, 2]] * 2)
            # A device where something had been done: asked once, when it is opened.
            d = await house.device(ONE, '?one')
            await d.ev('doing(s => { s.points = 7; s.stars.x9 = 1; s.songs.s1 = "En visa"; })')
            await d.join(link, 'Pappa')
            await d.view('plays')
            await d.shot('plays.png')
            await d.press('Pappa')
            await d.view('family')
            await d.shut()
            await d.now()
            same('what was done here is Pappa\'s, and nobody else\'s', [await d.js('store.points'), await a.js('store.points')], [7, 40])
            await a.now()
            same('but a song that Pappa has written is everybody\'s', [await d.js('store.songs'), await a.js('store.songs')], [{'s1': 'En visa'}] * 2)
            # Kim wants to play on that device.
            await d.click('[data-family] button')
            await d.view('family')
            await d.shot('family.png')
            await d.press('Byt vem som spelar')
            await d.press('Byt till Kim')
            await d.when('store.points === 40', 'Kim\'s points')
            await d.view('family')
            same('Kim\'s in the place of Pappa\'s', await d.js('[store.stars, shelf.models, KVOT_FAMILY.inspect().home.people[KVOT_FAMILY.inspect().games.toy1.who].name]'), [{'l1': 3, 'l2': 2}, {'house': 'Ett hus'}, 'Kim'])
            same('and the songs stay, whoever plays', await d.js('store.songs'), {'s1': 'En visa'})
            await a.ev('doing(s => { s.songs.s2 = "En till"; delete s.songs.s1; })')
            await a.now()
            await d.now()
            same('one more song, and one that is removed', await d.js('store.songs'), {'s2': 'En till'})
            await d.ev('doing(s => { s.points += 1; })')
            await d.now()
            await a.now()
            same('and what is done now is Kim\'s', await a.js('store.points'), 41)
            # Without contact nobody can change: what is here would be left behind.
            await d.ev('doing(s => { s.points += 1; })')
            await d.offline()
            await d.press('Byt vem som spelar')
            await d.press('Byt till Pappa')
            await d.when("document.querySelector('.kvf-note').textContent.includes('inte att nå servern')")
            same('without contact: still Kim\'s', await d.js('[store.points, KVOT_FAMILY.inspect().home.people[KVOT_FAMILY.inspect().games.toy1.who].name]'), [42, 'Kim'])
            await d.offline(False)
            await d.press('Byt till Pappa')
            await d.when('store.points === 7', 'Pappa\'s points again')
            same('and none of Kim\'s models', await d.js('shelf.models'), {})
            await a.now()
            same('and Kim\'s last point had been sent', await a.js('store.points'), 42)
            await d.view('family')
            # Another tab, which still has the store of whoever played before: what is done there is theirs.
            deaf = await a.beside('?one&deaf')
            await a.click('[data-family] button')
            await a.press('Byt vem som spelar')
            await a.press('Byt till Pappa')
            await a.when('store.points === 7', 'Pappa in the first tab')
            await a.view('family')
            await deaf.ev('doing(s => { s.points += 1; })')
            await deaf.now()
            await d.now()
            same('what is done in a tab with Kim\'s things is not Pappa\'s', await d.js('store.points'), 7)
            await b.now()
            same('it is Kim\'s', await b.js('store.points'), 43)
            await deaf.close()
            await a.when("store.points === 43 && document.querySelector('.kvf-dialog').textContent.includes('Här spelar Kim.')", 'the first tab says whose the store is that lies there now')
            await a.shut()
            await clean(a, b, d)

            # Joined on another game's page: the game asks when it is opened, if something has been done there.
            for name, done, view in (('done', True, 'plays'), ('new', False, '')):
                f = await house.device(MANY)
                await f.join(link, 'Kim')
                await f.shut()
                if done:
                    await f.ev("localStorage.setItem('toy.one', JSON.stringify({ stars: { q7: 2 }, points: 1 }))")
                await f.go('?one')
                await f.when(f"KVOT_FAMILY.inspect().view === '{view}'" + ('' if done else " && store.points === 43"), f'{name}: {view or "Kim, without a question"}')
                await clean(f)

            # Closed without an answer: not shared, not asked again by itself, but it can be said in the settings.
            e = await house.device(ONE, '?one')
            await e.ev('doing(s => { s.points = 3; })')
            await e.join(link, 'Pappa')
            await e.view('plays')
            await e.shut()
            await e.reload()
            same('asked once only', await e.dialog(), '')
            ok('the settings say what is missing', 'Säg vem som spelar här' in await e.section(), await e.section())
            await e.click('[data-family] button')
            await e.view('plays')
            await e.press('Dela inte Toy härifrån')
            await e.when("!document.querySelector('.kvf-dialog[open]')")
            ok('not shared from here', 'delas inte från den här enheten' in await e.section(), await e.section())
            await e.now()
            same('... and it is not', await e.js('store.points'), 3)
            # This browser forgets, and no other: also when it is just then sharing.
            forget = "(KVOT_FAMILY.stop('toy1'), store = kind.fresh(), shelf = kind.models.fresh(), save())"
            await b.now()
            await b.ev('doing(s => { s.points += 1; })')
            await b.ev(f'window.going = KVOT_FAMILY.now(); setTimeout(() => {{ {forget}; window.forgot = true; }}, 0); 1')
            await b.when('window.forgot && going.then(() => true)', 'forgotten, and the sharing is over')
            await b.now()
            same('this browser has forgotten, and nothing comes back by itself', [await b.js('[store.points, store.stars, store.mark, shelf.models]'), 'delas inte från den här enheten' in await b.section()], [[0, {}, '', {}], True])
            await a.now()
            ok('the others have all of it', await a.ev('store.points >= 42 && store.stars.l1 === 3'), await a.js('store'))
            await b.click('[data-family] button')
            await b.view('family')
            await b.click('.kvf-dialog[open] .kvf-tick')
            await b.when('store.points >= 42 && store.stars.l1 === 3 && shelf.models.house', 'all of it, when it is shared again')
            await b.shut()
            # Kim is removed; a device where Kim plays has not heard of it, and does not put Kim's things there again.
            boxes = "FAM_LOCK.open(FAM_LOCK.readSecret(KVOT_FAMILY.inspect().home.secret)).then(k => fetch(`${window.__kvotFamily}/f/${k.id}`, { method: 'POST', body: `${JSON.stringify({ do: 'look', pass: k.pass })}\\n` })).then(r => r.text()).then(t => Object.keys(JSON.parse(t).boxes).length)"
            await a.now()
            had = await d.js(boxes)
            await d.press('Ta bort', 0)
            await d.view('remove')
            ok('it is Kim who is to be removed', 'Kim' in await d.dialog(), await d.dialog())
            await d.press('Ta bort')
            await d.view('family')
            same('the boxes of the one who is removed go', await d.js(boxes), had - 2)
            await a.ev('doing(s => { s.points += 1; })')
            await a.now()
            await b.now()
            same('and do not come back from where Kim has played', await d.js(boxes), had - 2)
            ok('there the settings ask who plays, and nothing has gone', 'Säg vem som spelar här' in await a.section() and await a.ev('store.points > 42'), await a.section())
            await clean(a, b, d, e)

        async def plays(t, who=None, new=None):
            await t.view('plays')
            if who:
                await t.press(who)
            else:
                await t.type(new)
                await t.press('Lägg till')

        @part
        async def people():
            """Who is in it: added, renamed, removed."""
            a = await house.device(MANY)
            link = await a.make('Pappa')
            await a.press('Tillbaka')
            await a.view('family')
            await a.press('Lägg till någon')
            await a.type('  Kim  ')
            await a.press('Lägg till')
            await a.view('family')
            await a.press('Lägg till någon')
            await a.type('kim')
            await a.press('Lägg till')
            await a.when("document.querySelector('.kvf-note').textContent.includes('redan någon')")
            await a.press('Tillbaka')
            await a.press('Byt namn')
            await a.type('Kim B')
            await a.press('Spara')
            await a.view('family')
            b = await house.device(MANY)
            await b.join(link, 'Kim B')
            await b.shut()
            await b.now()
            names = "Object.values(KVOT_FAMILY.inspect().home.people).map(p => p.name).sort()"
            same('all know who is in it', [await a.js(names), await b.js(names)], [['Kim B', 'Pappa']] * 2)
            await a.now()
            await a.when("[...document.querySelectorAll('.kvf-list li')].length === 4", 'the new device in the open dialog')
            await b.click('[data-family] button')
            await b.press('Ta bort', 1)
            await b.view('remove')
            ok('it says what is removed', 'Pappa' in await b.dialog(), await b.dialog())
            await b.press('Ta bort')
            await b.view('family')
            await a.now()
            same('removed for all', [await a.js(names), await b.js(names)], [['Kim B']] * 2)
            ok('a device whose person is gone can say who uses it', 'Vem använder den här enheten mest?' in await a.dialog(), await a.dialog())
            await a.press('Vem använder den här enheten mest?')
            await a.press('Kim B')
            await a.view('told')
            # A device that has not been seen for half a year is not one of the family's any more.
            await a.shut()
            devices = 'Object.keys(KVOT_FAMILY.inspect().home.devices).length'
            await a.now()
            same('both devices are known', await a.js(devices), 2)
            later = await house.device(MANY, before="{ const D = Date, more = (200 + Number(localStorage.getItem('test.days'))) * 86400e3; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + more); } static now() { return D.now() + more; } }; }")
            await later.join(link, 'Kim B')
            await later.shut()
            await later.now()
            await later.ev("localStorage.setItem('test.days', 1)")
            await later.reload()
            await later.now()
            same('after 200 days only those that have been there since', await later.js(devices), 1)
            await clean(a, b, later)

        @part
        async def leaving():
            """One device leaves; the family is removed; it is made again."""
            a = await house.device(MANY)
            await fact(a, 'Kim', 'one')
            link = await a.make('Pappa')
            await a.shut()
            b, d = await house.device(MANY), await house.device(MANY)
            for t in (b, d):
                await t.join(link, 'Pappa')
                await t.shut()
                await t.now()
            await b.click('[data-family] button')
            await b.press('Lämna familjen …')
            await b.press('Stanna kvar')
            await b.press('Lämna familjen …')
            await b.press('Lämna')
            await b.view('told')
            kept = "new Promise((go, fail) => { const r = indexedDB.open('kvot-family'); r.onerror = fail; r.onsuccess = () => { const q = r.result.transaction('boxes').objectStore('boxes').count(); q.onsuccess = () => { r.result.close(); go(q.result); }; }; })"
            same('left: nothing of the family is kept', await b.js(f"(async () => [localStorage.getItem('kvot.family.v1'), KVOT_FAMILY.inspect().home, await {kept}])()"), [None, None, 0])
            ok('... which was there before', await a.js(kept) > 0)
            same('left: what was done is still there', await b.js(FACTS), {'Kim': 'one'})
            await b.shut()
            asked = len(b.asked)
            await fact(b, 'Kim', 'mine')
            await asyncio.sleep(2.6)    # longer than a change waits before it is shared
            same('left: nobody is asked any more', len(b.asked), asked)
            await a.now()
            same('the others see that it has gone', len(await a.js('KVOT_FAMILY.inspect().home.devices')), 2)
            same('and do not get what is done there', await a.js(FACTS), {'Kim': 'one'})
            # Back again: it is put together, not doubled.
            await b.join(link, 'Pappa')
            await b.now()
            await a.now()
            same('back again', await a.js(FACTS), {'Kim': 'mine,one'})
            await b.shut()
            # The end.
            await a.click('[data-family] button')
            await a.press('Ta bort familjen …')
            await a.view('end')
            await a.press('Ta bort familjen')
            await a.view('told')
            await fact(d, 'Kim', 'later')
            await d.now()
            ok('the others are told', 'borttagen från servern' in await d.section(), await d.section())
            same('and keep what they have', await d.js(FACTS), {'Kim': 'later,one'})
            await d.reload()
            await d.click('[data-family] button')
            ok('it is asked whether there is a new one, and neither button is the one to press', 'Har någon av er skapat en ny familj?' in await d.dialog() and await d.ev("!document.querySelector('.kvf-body .kvf-go')"), await d.dialog())
            await d.press('Skapa den igen')
            await d.view('family')
            await a.shut()
            await a.join(link, 'Pappa')
            await a.now()
            same('made again, with the same link', (await a.js(FACTS))['Kim'].split(',').count('later'), 1)
            await clean(a, b, d)

        @part
        async def earlier():
            """Something that was taken away yesterday is brought back, and before that something that was written and taken away the same day."""
            own = House()
            async with own as h:
                a, b = await h.device(MANY), await h.device(MANY)
                await fact(a, 'Kim', 'one')
                await a_list(a, 'hund')
                link = await a.make('Pappa')
                await b.join(link, 'Pappa')
                await b.shut()
                await b.now()
                await a.press('Tillbaka')
                await a.press('Hämta tillbaka något …')
                await a.when("document.querySelector('.kvf-dialog').textContent.includes('inga tidigare dagar')")
                await b.ev("doing(s => { s.lists = {}; })")
                await b.now()
                await a.now()
                same('somebody has taken it away', await a.js(LISTS), [])
                await a.press('Tillbaka')
                await a.press('Hämta tillbaka något …')
                await a.when("document.querySelectorAll('.kvf-person').length === 1")
                same('today can be chosen', await a.js("[...document.querySelectorAll('.kvf-person')].map(b => b.textContent)"), ['I dag'])
                await a.click('.kvf-person')
                await a.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                same('what was there earlier today is back', await a.js(LISTS), ['hund'])
                await a.shared('toy')
                await a.press('Tillbaka')
                h.test(skew=86400000)   # from here on it is the next day at the server
                await a.ev("doing(s => { s.lists = {}; })")
                await fact(a, 'Kim', 'two')
                await a.now()
                await a.press('Hämta tillbaka något …')
                await a.view('back')
                await a.when("document.querySelectorAll('.kvf-person').length === 1")
                await a.shot('back.png')
                await a.click('.kvf-person')
                await a.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                same('it is back, and nothing else has changed', [await a.js(LISTS), await a.js(FACTS)], [['hund'], {'Kim': 'one,two'}])
                await a.shared('toy')
                await b.now()
                same('and by itself on the others', await b.js(LISTS), ['hund'])
                await a.when("!document.querySelector('.kvf-dialog[aria-busy]')")
                await a.click('.kvf-person')
                await a.when("document.querySelector('.kvf-note').textContent.includes('Inget har försvunnit')")
                # Where there is room for one list only, and another one is there now.
                few = await h.device(MANY, '?few')
                await few.join(link, 'Pappa')
                await few.shut()
                await few.now()
                same('one list is all there is room for', await few.js(LISTS), ['hund'])
                await few.ev("doing(s => { s.lists = { e1: { name: 'Lista', text: 'katt' } }; })")
                await few.now()
                await few.click('[data-family] button')
                await few.press('Hämta tillbaka något …')
                await few.when("document.querySelectorAll('.kvf-person').length === 2")
                await few.click('.kvf-person')
                await few.when("document.querySelector('.kvf-note').textContent.includes('inte plats för allt')")
                same('... and that one stays', await few.js(LISTS), ['katt'])
                await clean(a, b, few)

        @part
        async def trouble():
            """A server that is down, that never answers, that is full; answers that are lost."""
            own = House()
            async with own as h:
                a = await h.device(MANY)
                h.test(down=True)
                await a.click('[data-family] button')
                await a.press('Skapa en familj')
                await a.type('Pappa')
                await a.press('Skapa')
                await a.when("document.querySelector('.kvf-note').textContent.includes('inte att nå servern')")
                same('a server that is down: no family', await a.js('KVOT_FAMILY.inspect().home'), None)
                h.test(down=False)
                await a.press('Skapa')
                await a.view('invite')
                link = await a.ev("document.querySelector('.kvf-link').value")
                await a.shut()
                await a.now()
                b = await h.device(MANY)
                await b.join(link, 'Pappa')
                await b.shut()
                await b.now()
                # Answers that are lost: the box arrived, and it is not counted twice. (Chrome itself asks
                # once more when the first answer is lost, and then the box arrives a second time.)
                for deaf in (1, 2, 3, 2):
                    await a.ev('doing(s => { s.count += 1; })')
                    h.test(deaf=deaf)
                    await a.now()
                    h.test(deaf=0)
                    await b.ev('doing(s => { s.count += 1; })')
                    await b.now()
                    if deaf == 3:
                        same('no answer: it says so', await a.js('KVOT_FAMILY.inspect().games.toy.trouble'), 'offline')
                        await a.now()
                        await a.ev('doing(s => { s.count += 1; })')
                        h.test(deaf=3)
                        await a.now()
                        h.test(deaf=0)
                        await a.when("KVOT_FAMILY.inspect().games.toy.trouble === ''", 'trying again by itself, after five seconds')
                await a.now()
                await b.now()
                same('answers lost: counted once each', [await a.js('store.count'), await b.js('store.count')], [9, 9])
                # What a newer version of the page has written, what nobody can read, and what is more than there is room for.
                box = "FAM_LOCK.open(FAM_LOCK.readSecret(KVOT_FAMILY.inspect().home.secret)).then(async k => { const at = await FAM_LOCK.nameOf(k, 'toy'), ask = async (head, body) => { const line = new TextEncoder().encode(JSON.stringify({ pass: k.pass, box: at, ...head }) + '\\n'), all = new Uint8Array(await (await fetch(`${window.__kvotFamily}/f/${k.id}`, { method: 'POST', body: body ? FAM_LOCK.joined(line, body) : line })).arrayBuffer()), end = all.indexOf(10); return [JSON.parse(new TextDecoder().decode(all.subarray(0, end))), all.subarray(end + 1)]; }; const [{ ver }, was] = await ask({ do: 'get' }); %s })"
                for what, how, words in (
                        ('a newer version', "await ask({ do: 'put', ver }, await FAM_LOCK.lock(k, 'toy', { v: 2, later: 1 })); window.__was = was; return 1", 'nyare version'),
                        ('a box that nobody can read', "await ask({ do: 'put', ver }, new Uint8Array(99).fill(1)); return 1", 'går inte att läsa')):
                    await b.js(box % how)
                    await a.now()
                    ok(f'{what}: it says so', words in await a.section(), await a.section())
                    await a.ev('doing(s => { s.count += 1; })')
                    await a.now()
                    same('... and nothing is written over it', await b.js(box % 'return ver'), await b.js(box % 'return ver'))
                await b.js(box % "await ask({ do: 'put', ver }, window.__was); return 1")
                await a.now()
                await b.now()
                same('when it can be read again, all of it is shared', [await a.js('store.count'), await b.js('store.count'), 'Delas med familjen. Familjen' in await a.section()], [11, 11, True])
                await a.ev("doing(s => { for (let i = 10; i < 34; i++) s.lists['e5' + i] = { name: 'Lista', text: i + Array.from(crypto.getRandomValues(new Uint32Array(15000)), b => b.toString(36)).join('') }; })")
                await a.now()
                ok('more than there is room for: it says so', 'inte plats för mer' in await a.section(), await a.section())
                await a.ev("doing(s => { for (const id of Object.keys(s.lists)) if (id.startsWith('e5')) delete s.lists[id]; s.count += 1; })")
                await a.now()
                await b.now()
                same('and shares again when there is', [await b.js('store.count'), 'Delas med familjen. Familjen' in await a.section()], [12, True])
                # A name that looks like markup is a name.
                await b.click('[data-family] button')
                await b.press('Lägg till någon')
                await b.type('<img src=x>')
                await b.press('Lägg till')
                await b.view('family')
                ok('a name that looks like markup is a name', '<img src=x>' in await b.dialog() and not await b.ev("document.querySelectorAll('.kvf-dialog img').length"), await b.dialog())
                await b.shut()
                # The server forgets everything (another one in its place): the family is gone, and what is here stays.
                h.server.terminate()
                h.server.wait()
                h.start_family()
                await h.until(lambda: h.test(), 'the family server')
                await a.now()
                ok('a server that knows nothing: the family is gone', 'borttagen från servern' in await a.section(), await a.section())
                same('... and what is here stays', await a.js('store.count'), 12)
                await clean(a, b)

        @part
        async def looks():
            """Small windows, the dark theme, English, and the keys alone."""
            phone = await house.device(MANY, w=320, h=568, touch=True)
            await phone.make('Alexandra-Kristina Bergström')
            fits = "(d => ({ wide: d.scrollWidth - d.clientWidth, body: (b => b.scrollWidth - b.clientWidth)(d.querySelector('.kvf-body')), out: [...d.querySelectorAll('*')].filter(e => e.getClientRects().length && (r => r.left < d.getBoundingClientRect().left - 1 || r.right > d.getBoundingClientRect().right + 1)(e.getBoundingClientRect())).map(e => e.className) }))(document.querySelector('.kvf-dialog'))"
            for view in ('invite', 'family', 'leave', 'end', 'add'):
                if view != 'invite':
                    await phone.press({'leave': 'Lämna familjen …', 'end': 'Ta bort familjen …', 'add': 'Lägg till någon', 'family': 'Tillbaka'}[view])
                await phone.view(view)
                same(f'a narrow phone: {view} fits', await phone.js(fits), {'wide': 0, 'body': 0, 'out': []})
                same(f'a narrow phone: {view} has fields that do not make it zoom', await phone.js("[...document.querySelectorAll('.kvf-dialog input[type=text]')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length"), 0)
                small = await phone.js("[...document.querySelectorAll('.kvf-dialog button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 36).map(e => e.textContent)")
                same(f'a narrow phone: {view} can be pressed with a finger', small, [])
                await phone.shot(f'phone-{view}.png')
                if view in ('leave', 'end'):
                    await phone.press({'leave': 'Stanna kvar', 'end': 'Behåll den'}[view])
                    await phone.view('family')
            await phone.size(568, 320, True)
            same('on its side it fits', (await phone.js("(r => [r.top >= 0, r.bottom <= innerHeight])(document.querySelector('.kvf-dialog').getBoundingClientRect())")), [True, True])

            # The keys alone, in English.
            e = await house.device(MANY, '?en')
            ok('in English', 'Share with the family' in await e.section(), await e.section())
            await e.ev("document.querySelector('[data-family] button').focus()")
            await e.key('Enter')
            await e.view('start')
            same('the dialog\'s title has the focus, and no frame is drawn round it', await e.js("[document.activeElement.className, getComputedStyle(document.activeElement).outlineStyle]"), ['kvf-title', 'none'])
            await e.key('Tab')
            same('then what closes it', await e.ev("document.activeElement.getAttribute('aria-label')"), 'Close')
            await e.key('Tab')
            same('then the first button', await e.ev('document.activeElement.textContent'), 'Make a family')
            await e.key('Enter')
            await e.view('make')
            await e.key('Tab', 2)
            await e.call('Input.insertText', {'text': 'Kim'})
            await e.key('Enter')
            await e.view('invite')
            await e.key('Escape')
            await e.when("!document.querySelector('.kvf-dialog[open]')")
            same('the button it was opened by has the focus again', await e.ev('document.activeElement.textContent'), 'The family …')
            await e.key('Enter')
            await e.view('family')
            await e.ev("document.querySelector('[data-family]').replaceChildren(); KVOT_FAMILY.refresh(); 1")
            await e.key('Escape')
            await e.when("!document.querySelector('.kvf-dialog[open]')")
            await e.when("document.activeElement.textContent === 'The family …'", 'the focus on the button in its place, when the page has drawn it anew')
            # What a page does with keys, it does not do while the dialog is open.
            await e.ev("window.__keys = 0; document.addEventListener('keydown', () => { window.__keys++; })")
            await e.key('Enter')
            await e.view('family')
            pressed = await e.ev('window.__keys')
            await e.key('Tab', 3)
            same('the game under it hears no keys', await e.ev('window.__keys'), pressed)
            # Dark: everything that is written can be read.
            for theme in ('light', 'dark'):
                await e.ev(f"document.documentElement.dataset.theme = '{theme}'")
                await e.shot(f'family-{theme}.png')
                weak = await e.js("""(() => {
                  const rgb = s => (s.match(/[\\d.]+/g) || []).map(Number), lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
                  const behind = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length && (c.length < 4 || c[3] > 0)) return c; } return [255, 255, 255]; };
                  return [...document.querySelectorAll('.kvf-dialog *')].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => { const a = lum(rgb(getComputedStyle(e).color)), b = lum(behind(e)); return [e.textContent.slice(0, 30), Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 10) / 10]; }).filter(x => x[1] < 4.5);
                })()""")
                same(f'{theme}: everything can be read', weak, [])
            await clean(phone, e)

        await c.parts(parts, sys.argv[1:])
    c.end()

if __name__ == '__main__':
    asyncio.run(main())
