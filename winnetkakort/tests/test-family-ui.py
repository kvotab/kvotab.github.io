#!/usr/bin/env python3
"""winnetkakort.html on a family's devices, in a real browser: what is done on
one of them is on the others, and nothing is changed under anybody's hands.

    python3 winnetkakort/tests/test-family-ui.py              every part, about half a minute
    python3 winnetkakort/tests/test-family-ui.py round looks  only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Exit status is 0 when every
check passes.
"""
import asyncio
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House  # noqa: E402
from driver import OWN, day, store, swedish, table  # noqa: E402

PAGE = 'winnetkakort.html'
c = Checks()
ok, same = c.ok, c.same

ELSA = {'facts': table(2, ago=1), 'days': {day(-1): {'n': 10, 'k': 10, 't': 20000}}, 'last': 't2'}
WHO = "[...document.getElementById('wk-who').options].map(o => o.textContent.trim())"
CHOSEN = "(s => s.options[s.selectedIndex].textContent.trim())(document.getElementById('wk-who'))"
PILES = "WK.inspect().store.own.map(o => o.name).sort()"
KNOWN = "Object.fromEntries(Object.values(WK.inspect().store.profiles).map(p => [p.name, Object.keys(p.facts).length]))"
SAID = "(e => e ? e.textContent : '')(document.querySelector('#failureBanner.show .failure-banner-text'))"
PHASE = "(r => r ? r.phase : '')(WK.inspect().round)"


def has(kept):
    """This store is there already when the page is opened for the first time."""
    return f"localStorage.getItem('winnetkakort.v1') || localStorage.setItem('winnetkakort.v1', {json.dumps(json.dumps(kept))});"


def looks():
    """The search for texts that cannot be read, from the test of the looks."""
    spec = importlib.util.spec_from_file_location('looks', os.path.join(HERE, 'test-looks.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.SCAN


async def settings(t):
    if not await t.ev("document.getElementById('wk-settings').open"):
        await t.click('#wk-settings > summary')


async def make(t, who):
    await settings(t)
    link = await t.make(who)
    await t.shut()
    return link


async def write_pile(t, called, text):
    await t.click('#wk-newpile')
    await t.type(called, '#wk-ed-called')
    await t.type(text, '#wk-ed-text')
    await t.click('#wk-ed-save')
    await t.when("!document.querySelector('.wk-box[open]')")


async def start(t, pile):
    await t.click(f'.wk-tile[data-set="{pile}"]')
    await t.click('#wk-start')
    await t.when(f"{PHASE} === 'answer'")


async def play(t, cards=1, answer=None):
    """Answers the cards in front of us, one after another."""
    for _ in range(cards):
        r = await t.js('WK.inspect().round')
        await t.type(swedish(r['answer']) if answer is None else answer, '#wk-input')
        await t.key('Enter')
        await t.when(f"(r => !r || r.phase !== 'answer' || r.i > {r['i']})(WK.inspect().round)")
        after = f"(r => !r || r.phase === 'done' || (r.phase === 'answer' && r.i > {r['i']}))(WK.inspect().round)"
        for _ in range(200):
            if await t.ev(after):
                break
            if await t.ev(f"{PHASE} === 'feedback'"):
                await t.key('Enter')
            await asyncio.sleep(0.05)
        await t.when(after)


async def own(t, called):
    """The number a pile of one's own has on this device."""
    return await t.ev(f"WK.inspect().store.own.find(o => o.name === {json.dumps(called)}).id")


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with House() as house:
        parts = {}

        def device(*a, **more):
            return house.device(*a, calm=0.45, **more)   # the page takes two quick presses for a slip

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            about = "[...document.querySelectorAll('.wk-about p')].filter(e => !e.hidden).map(e => [...e.childNodes].filter(x => !x.hidden).map(x => x.textContent).join('')).join(' ').replace(/\\s+/g, ' ')"
            seen = "[...document.querySelectorAll('[data-family-if]')].map(e => !e.hidden)"
            a = await device(PAGE, server=False, before=has(store(**ELSA)))
            await settings(a)
            same('no server: nothing of it is shown', [set(await a.js(seen)), await a.section()], [{False}, ''])
            ok('and what is said of the progress is true', 'och skickas ingenstans. Men' in await a.ev(about) and 'Familjen' not in await a.ev(about), await a.ev(about))
            b = await device(PAGE, before=has(store(**ELSA)))
            await settings(b)
            same('a server: it is in the settings and in the help', set(await b.js(seen)), {True})
            ok('where the help says so too', 'och skickas ingenstans om du inte väljer det. Men' in await b.ev(about) and 'Under Familjen i Inställningar bjuder' in await b.ev(about), await b.ev(about))
            order = await b.js("[...document.querySelectorAll('#wk-settings legend')].map(e => e.textContent)")
            same('it stands after the progress, and the looks are last', order[-3:], ['Framstegen', 'Familjen', 'Utseende'])
            for t in (a, b):
                await t.click('#wk-reset')
                same('a question about removing says nothing of other devices', await t.ev("document.getElementById('wk-reset').textContent"), 'Tryck igen för att radera allt för Elsa')
                await start(t, 't3')
                await play(t)
                await t.click('[data-on-click="wk:quit"]')
            await asyncio.sleep(2.6)   # longer than a change waits before it is shared
            for t in (a, b):
                same('nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('and the store is as it always was', await t.js("Object.keys(WK.inspect().store).sort()"), ['current', 'own', 'profiles', 'v'])
            await clean(a, b)

        @part
        async def together():
            """A parent writes a pile on a computer, a child practises it on a tablet, and the parent sees how it went."""
            a = await device(PAGE, w=1200, h=900)
            same('nobody has said who this is', await a.js(WHO), ['Jag'])
            link = await make(a, 'Pappa')
            await a.when(f"{CHOSEN} === 'Pappa'", 'the one who made the family is who practises here')
            await write_pile(a, 'Läxa vecka 52', '7·8\n12·13')
            await a.now()
            b = await device(PAGE, w=820, h=1180, touch=True, before=has(store(own=OWN[:1], **ELSA)))
            await b.join(link, new='Elsa')
            await b.shut()
            await b.when(f"JSON.stringify({PILES}) === JSON.stringify(['Läxa vecka 51', 'Läxa vecka 52'])", "both devices' piles on the tablet")
            same('whoever has not practised is no business of the others', await b.js(WHO), ['Elsa'])
            same('and Elsa has what she had', await b.js(KNOWN), {'Elsa': 10})
            await a.now()
            same('the computer has got Elsa', [await a.js(WHO), await a.ev(CHOSEN), await a.js(KNOWN)], [['Elsa', 'Pappa'], 'Pappa', {'Pappa': 0, 'Elsa': 10}])
            same('and her pile', await a.js(PILES), ['Läxa vecka 51', 'Läxa vecka 52'])
            await start(b, await own(b, 'Läxa vecka 52'))
            await play(b, 1)
            await play(b, 1, '999')
            await b.when(f"{PHASE} === 'done'")
            await a.ev("(s => { s.value = [...s.options].find(o => o.textContent.trim() === 'Elsa').value; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('wk-who'))")
            await b.now()
            await a.now()
            same('what she did is there', await a.js(KNOWN), {'Pappa': 0, 'Elsa': 12})
            tile = f"document.querySelector('.wk-tile[data-set=\"{await own(a, 'Läxa vecka 52')}\"]').innerText.replace(/\\s+/g, ' ')"
            ok('and shown on the pile', '2 kort · 1 kan' in await a.ev(tile), await a.ev(tile))
            same('the day has the cards of both', await a.js("(s => s.profiles[s.current].days)(WK.inspect().store)"), await b.js("(s => s.profiles[s.current].days)(WK.inspect().store)"))
            await a.shot('computer.png')
            await b.click('[data-on-click="wk:home"]')
            await b.shot('tablet.png')
            await clean(a, b)

        @part
        async def round():
            """In the middle of a round nothing is changed; one left halfway goes on on the other device."""
            a = await device(PAGE, before=has(store(**ELSA)))
            link = await make(a, 'Pappa')
            b = await device(PAGE, w=390, h=664, touch=True)
            await b.join(link, new='Elsa')
            await b.shut()
            await b.when(f"JSON.stringify({KNOWN}) === '{{\"Elsa\":10}}'", 'Elsa is known by her name')
            await start(b, 't4')
            await play(b, 2)
            before = await b.js('WK.inspect().round')
            await write_pile(a, 'Under tiden', '7·8')
            await a.now()
            await b.now()
            now = await b.js('WK.inspect().round')
            same('in the middle of a card: the same card, and nothing new', [now['key'], now['i'], now['phase'], await b.js(PILES)], [before['key'], 2, 'answer', []])
            await b.click('[data-on-click="wk:quit"]')
            await b.when(f"{PILES}.length === 1", 'the pile comes when she has left the round')
            await b.shared('winnetkakort')
            left = await b.ev("document.getElementById('wk-goon-text').textContent")
            await a.now()
            await a.ev("(s => { s.value = [...s.options].find(o => o.textContent.trim() === 'Elsa').value; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('wk-who'))")
            same('the round is offered on the other device', await a.ev("document.getElementById('wk-goon-text').textContent"), left)
            await a.click('#wk-goon-go')
            await a.when(f"{PHASE} === 'answer'")
            on = await a.js('WK.inspect().round')
            same('with the cards that were left', [on['i'], on['n'], on['kan']], [2, 10, 2])
            await play(a, 8)
            await a.when(f"{PHASE} === 'done'")
            await a.now()
            await b.now()
            same('and when it is done it is offered nowhere', await b.ev("document.getElementById('wk-goon').hidden"), True)
            same('ten cards were done, not more', await b.js(f"(s => s.profiles[s.current].days['{day()}'].n)(WK.inspect().store)"), 10)
            await clean(a, b)

        @part
        async def removing():
            """What is removed goes on all devices, and the question says so."""
            a = await device(PAGE, before=has(store(own=OWN, others=[{'name': 'Kim', 'look': 'kvot', 'settings': {}, 'facts': table(3)}], **ELSA)))
            link = await make(a, 'Pappa')
            b = await device(PAGE, w=820, h=1180, touch=True)
            await b.join(link, new='Elsa')
            await b.shut()
            await b.when(f"{PILES}.length === 2 && Object.keys({KNOWN}).length === 2", 'all of it on the tablet')
            await a.click(f'[data-on-click="wk:dropPile"][data-set="{await own(a, "Djuren")}"]')
            await a.click(f'[data-on-click="wk:dropPile"][data-set="{await own(a, "Djuren")}"]')
            await a.when(f"{SAID}.includes('Högen Djuren är borttagen på familjens alla enheter.')", 'it is said where it went')
            await a.now()
            await b.now()
            same('a pile that is removed is removed', await b.js(PILES), ['Läxa vecka 51'])
            await settings(a)
            await a.click('#wk-reset')
            same('the question says that it goes for all devices', await a.ev("document.getElementById('wk-reset').textContent"), 'Tryck igen för att radera allt för Elsa på familjens alla enheter')
            await a.click('#wk-reset')
            await a.when(f"{KNOWN}.Elsa === 0")
            await a.now()
            await b.now()
            same('to start over is to start over everywhere', await b.js(KNOWN), {'Elsa': 0, 'Kim': 10})
            await a.ev("(s => { s.value = [...s.options].find(o => o.textContent.trim() === 'Kim').value; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('wk-who'))")
            await a.click('#wk-remove')
            same('so does the one about a person', await a.ev("document.getElementById('wk-remove').textContent"), 'Tryck igen för att ta bort Kim på familjens alla enheter')
            await a.click('#wk-remove')
            await a.when(f"!('Kim' in {KNOWN})")
            await a.now()
            await b.now()
            same('and a person who is removed is gone', await b.js(WHO), ['Elsa'])
            await clean(a, b)

        @part
        async def called():
            """Whoever practised before anybody gave a name, beside the one who uses the device, is on that device alone until they are called something."""
            a = await device(PAGE, before=has(store(name='Jag', facts=table(5), others=[{'name': 'Elsa', 'look': 'kvot', 'settings': {}, 'facts': table(2)}])))
            link = await make(a, 'Elsa')
            b = await device(PAGE, w=390, h=844, touch=True)
            await b.join(link, 'Elsa')
            await b.shut()
            await b.when(f"{KNOWN}.Elsa === 10")
            same('whoever has no name yet is no business of the others', [await a.js(KNOWN), await b.js(KNOWN)], [{'Jag': 10, 'Elsa': 10}, {'Elsa': 10}])
            await settings(a)
            await a.click('#wk-rename-btn')
            await a.type('Kim', '#wk-called')
            await write_pile(b, 'Medan det skrivs', '2+2')
            await b.now()
            await a.now()
            same('nothing is changed while a name is being written', [await a.js(PILES), await a.ev("document.getElementById('wk-called').value")], [[], 'Kim'])
            await a.click('[data-on-click="wk:saveName"]')
            await a.when(f"{PILES}.length === 1", 'it comes when it has been')
            await a.now()
            await b.now()
            same('called something, they are there with what they have done', [await b.js(KNOWN), await a.ev(CHOSEN)], [{'Elsa': 10, 'Kim': 10}, 'Kim'])
            await settings(b)
            await b.click('#wk-rename-btn')
            await b.type('Elsa Li', '#wk-called')
            await b.key('Enter')
            await b.now()
            await a.now()
            same('whoever is called something else is the same person on all devices', [await t.js(KNOWN) for t in (a, b)], [{'Kim': 10, 'Elsa Li': 10}] * 2)
            # A field that is left open holds nothing up, and nothing that comes shuts it.
            await a.click('#wk-newperson-btn')
            await a.type('Bo', '#wk-newwho')
            await a.ev('document.activeElement.blur(); 1')
            await write_pile(b, 'Medan det ligger', '3+3')
            await b.now()
            await a.now()
            await a.when(f"{PILES}.length === 2", 'what is new comes though a field for a name is open')
            same('... with what is written in it', await a.ev("(i => i.getClientRects().length ? i.value : 'gone')(document.getElementById('wk-newwho'))"), 'Bo')
            await a.shot('called.png')
            await clean(a, b)

        @part
        async def file():
            """A file from before takes nothing away, and what is in it comes to all."""
            a = await device(PAGE, before=has(store(own=OWN[:1], **ELSA)))
            link = await make(a, 'Pappa')
            b = await device(PAGE)
            await b.join(link, new='Pappa')
            await b.shut()
            await b.when(f"{PILES}.length === 1")
            await write_pile(b, 'Ny', '1+1')
            await b.now()
            await a.now()
            before = {**store(own=OWN[1:], others=[{'name': 'Kim', 'look': 'kvot', 'settings': {}, 'facts': table(3)}], facts=table(5)), 'mark': 'somebody.else'}
            text = await a.ev(f"WK_KEEP.toFile(WK_KEEP.clean({json.dumps(before)}), '{day()}')")
            ok('the file has no mark', 'mark' not in text, text[:200])
            await settings(a)
            await a.ev(f"(async () => {{ const i = document.getElementById('wk-file'), d = new DataTransfer(); d.items.add(new File([{json.dumps(text)}], 'x.json', {{ type: 'application/json' }})); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
            await a.when(f"{PILES}.length === 3")
            await a.now()
            await b.now()
            for t in (a, b):
                same('all there was and all that was in the file', [await t.js(PILES), {k: n for k, n in (await t.js(KNOWN)).items() if n}], [['Djuren', 'Läxa vecka 51', 'Ny'], {'Elsa': 20, 'Kim': 10}])
            await clean(a, b)

        @part
        async def tabs():
            """Two tabs of one device, and another device: nothing is lost and nothing comes twice."""
            a = await device(PAGE, before=has(store(**ELSA)))
            link = await make(a, 'Elsa')
            two = await a.beside()
            b = await device(PAGE)
            await b.join(link, new='Mamma')
            await b.shut()
            await b.when(f"'Elsa' in {KNOWN}")
            await start(a, 't3')
            await play(a, 1)
            await write_pile(two, 'I andra fliken', '2+2')
            await write_pile(b, 'På andra enheten', '3+3')
            await play(a, 1)
            await a.click('[data-on-click="wk:quit"]')
            for t in (a, two, b, a, two, b):
                await t.now()
            for t in (a, two, b):
                same('all of it in every tab', [await t.js(PILES), (await t.js(KNOWN))['Elsa']], [['I andra fliken', 'På andra enheten'], 12])
            same('the tabs have the same store', await a.js('WK.inspect().store'), await two.js('WK.inspect().store'))
            await clean(a, two, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again."""
            a = await device(PAGE, before=has(store(**ELSA)))
            link = await make(a, 'Pappa')
            b = await device(PAGE)
            await b.join(link, new='Elsa')
            await b.shut()
            await b.when(f"'Elsa' in {KNOWN}")
            await b.hide()
            await a.later(31)   # nothing has been shared for a while
            await write_pile(a, 'Medan den låg undan', '7·8')
            await a.shared('winnetkakort')
            await b.later(11)
            tile = "[...document.querySelectorAll('.wk-tile-title')].some(e => e.textContent.includes('Medan den låg undan'))"
            t4 = "document.querySelector('.wk-tile[data-set=\"t4\"]')"
            await b.ev(f"{t4}.scrollIntoView({{ block: 'center' }}); {t4}.click(); {t4}.focus(); 1")
            at = await b.ev(f"{t4}.getBoundingClientRect().top")
            await b.hide(False)
            await b.when(tile, 'the pile is on the page')
            same('what was chosen is chosen still, and has the keyboard', await b.js(f"[{t4}.getAttribute('aria-pressed'), document.activeElement.dataset.set]"), ['true', 't4'])
            now = await b.ev(f"{t4}.getBoundingClientRect().top")
            ok('and what is looked at stays where it was, though a group has come above it', abs(now - at) < 2, [at, now])
            # A button that asks whether it is meant is not to forget that it has asked.
            await settings(b)
            await write_pile(a, 'Under en fråga', '8·8')
            await a.now()
            await b.click('#wk-reset')
            await b.now()
            same('nothing changes while a button asks', [(await b.ev("document.getElementById('wk-reset').textContent"))[:10], len(await b.js(PILES))], ['Tryck igen', 1])
            await b.ev("WK.disarm(document.getElementById('wk-reset'))")
            await b.when(f"{PILES}.length === 2", 'it comes when the button has stopped asking')
            # The pile under a finger is not to be drawn anew: the press would be lost.
            t3 = '.wk-tile[data-set="t3"]'
            x, y = await b.spot(t3)

            async def finger(what):
                await b.call('Input.dispatchMouseEvent', {'type': what, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await b.ev(f"window.__tile = document.querySelector('{t3}'); 1")
            await finger('mousePressed')
            await write_pile(a, 'Under ett finger', '9·8')
            await a.now()
            await b.now()
            same('nothing changes under a finger', [await b.ev('window.__tile.isConnected'), len(await b.js(PILES))], [True, 2])
            await finger('mouseReleased')
            same('... and the press does what it was for', await b.ev(f"document.querySelector('{t3}').getAttribute('aria-pressed')"), 'true')
            await b.when(f"{PILES}.length === 3", 'it comes when the finger has lifted')
            same('... and what was pressed is chosen still', await b.ev(f"document.querySelector('{t3}').getAttribute('aria-pressed')"), 'true')
            await clean(a, b)

        @part
        async def readable():
            """The section and the dialog in all the looks, and on small windows."""
            scan = looks()
            a = await device(PAGE, w=1100, h=900, before=has(store(own=OWN, **ELSA)))
            await settings(a)

            async def read(what):
                texts, fails = await a.js(scan % 'false')
                ok(f'{what}: texts are measured', texts > 20 * 5, texts)
                same(f'{what}: all can be read, in every look', fails, [])
            await read('the settings')
            await a.click('[data-family] button')
            await a.view('start')
            await read('the first view')
            await a.press('Gå med i en familj')
            await a.type('hej')
            await a.press('Gå med')
            await a.when("document.querySelector('.kvf-note').textContent !== ''")
            await read('a code that is wrong')
            await a.press('Tillbaka')
            await a.press('Skapa en familj')
            await a.type('Pappa')
            await a.press('Skapa')
            await a.view('invite')
            await a.press('Visa en kod')
            await a.when("!!document.querySelector('.kvf-shown')")
            await read('the invitation')
            await a.press('Tillbaka')
            await a.view('family')
            await read('the family')
            for look in ('kvot', 'rymden', 'pixel'):
                for w, h in ((320, 568), (667, 325), (375, 548)):
                    await a.size(w, h, True)
                    await a.ev(f"document.documentElement.dataset.look = '{look}'")
                    box = await a.js("(d => { const r = d.getBoundingClientRect(), b = d.querySelector('.kvf-body'); return [r.left >= 0, r.top >= 0, r.right <= innerWidth, r.bottom <= innerHeight, b.scrollWidth <= b.clientWidth, document.documentElement.scrollWidth <= innerWidth]; })(document.querySelector('.kvf-dialog'))")
                    same(f'{look}, {w} × {h}: the dialog is within the window', box, [True] * 6)
                    await a.shot(f'family-{look}-{w}.png')
            await a.shut()
            for look in ('kvot', 'rymden', 'pixel'):
                await a.size(320, 568, True)
                await a.ev(f"document.documentElement.dataset.look = '{look}'; document.querySelector('[data-family]').scrollIntoView({{ block: 'center' }})")
                same(f'{look}: the section fits on the smallest phone', await a.js("(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('*')].every(x => x.getBoundingClientRect().right <= innerWidth))(document.querySelector('[data-family]').closest('fieldset'))"), True)
                await a.shot(f'section-{look}.png')
            await clean(a)

        await c.parts(parts, sys.argv[1:])
    c.end()


asyncio.run(main())
