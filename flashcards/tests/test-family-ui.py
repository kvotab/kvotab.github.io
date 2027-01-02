#!/usr/bin/env python3
"""flashcards.html on a family's devices, in a real browser: a list that is
written on one of them is on the others, and is seen there; and nothing is
changed under anybody's hands.

    python3 flashcards/tests/test-family-ui.py                every part, about two minutes
    python3 flashcards/tests/test-family-ui.py editor tabs    only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Nothing is read aloud: the
speech is driver.py's stand-in. Exit status is 0 when every check passes.
"""
import asyncio
import functools
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House, page_server  # noqa: E402
from driver import SPEECH, UNHIDDEN, VOICES, day  # noqa: E402

PAGE = 'flashcards.html'
c = Checks()
ok, same = c.ok, c.same

LISTS = "FC.inspect().store.lists.map(l => l.name)"
WORDS = "Object.fromEntries(FC.inspect().store.lists.map(l => [l.name, l.words.map(w => w.join('=')).join(' ')]))"
KNOWN = "Object.fromEntries(Object.values(FC.inspect().store.profiles).map(p => [p.name, Object.keys(p.facts).length]))"
WHO = "[...document.getElementById('fc-who').options].map(o => o.textContent)"
CHOSEN = "(s => s.options[s.selectedIndex].textContent)(document.getElementById('fc-who'))"
MINE = "[...document.querySelectorAll('#fc-groups-own .fc-own .wk-tile')].map(e => ['title', 'meta'].map(x => e.querySelector(`.wk-tile-${x}`).textContent).join(': '))"
SAID = "(e => e ? e.textContent : '')(document.querySelector('#failureBanner.show .failure-banner-text'))"
UNDER = "(r => [...document.querySelectorAll('.wk :is(button, select, summary)')].filter(e => { const u = e.getBoundingClientRect(); return u.width && u.left < r.right && u.right > r.left && u.top < r.bottom && u.bottom > r.top; }).map(e => e.textContent.trim()))(document.querySelector('.failure-banner').getBoundingClientRect())"
# What the page says is where the site puts it: the same without the page's own styles.
USUAL = """(e => { const css = [...document.styleSheets].find(s => (s.href || '').includes('/flashcards.css')), at = () => JSON.stringify(e.getBoundingClientRect());
  const here = at(); css.disabled = true; const site = at(); css.disabled = false; return here === site || [here, site]; })(document.getElementById('failureBanner'))"""
QUIET = "document.getElementById('failureBanner') && document.getElementById('failureBanner').classList.remove('show')"
PHASE = "(FC.inspect().round || {}).phase"
LEFT = "(e => e.hidden ? '' : document.getElementById('fc-open-text').textContent)(document.getElementById('fc-open'))"

# Nothing glides, as for whoever has asked for less motion: a press that is aimed at what is on its way lands beside it.
# A tab that is asleep is told nothing of what another tab saves: window.__deaf.
DEAF = "window.addEventListener('storage', e => { if (window.__deaf) e.stopImmediatePropagation(); }, true);"
CALM = "(into => { Element.prototype.scrollIntoView = function (how) { into.call(this, how && how.behavior ? { ...how, behavior: 'auto' } : how); }; })(Element.prototype.scrollIntoView);"


# ── What is there already ────────────────────────────────────────────────

def fact(box=3, ago=0, **more):
    return {'n': 1, 'w': 0 if box == 3 else 1, 'box': box, 'd': day(ago), **more}


def person(called, facts=None, **more):
    return {'name': called, 'settings': {}, 'facts': facts or {}, 'days': {day(1): len(facts)} if facts else {}, **more}


def words(called, text, id='l1', lang='en', **more):
    return {'id': id, 'name': called, 'lang': lang, 'words': [w.split('=') for w in text.split()], **more}


def has(*people, lists=()):
    """This is kept already when the page is opened for the first time."""
    kept = {'v': 1, 'current': 'p1', 'profiles': {f'p{i + 1}': p for i, p in enumerate(people)}, 'lists': list(lists)}
    return f"localStorage.getItem('flashcards.v1') || localStorage.setItem('flashcards.v1', {json.dumps(json.dumps(kept))});"


ELSA = person('Elsa', {'en|till|dog|hund': fact(), 'en|till|cat|katt': fact(2)})
OLD = words('Vecka 51', 'ko=cow gris=pig')


# ── What somebody does ───────────────────────────────────────────────────

async def settings(t):
    if not await t.ev("document.getElementById('fc-settings').open"):
        await t.click('#fc-settings > summary')


async def make(t, who):
    await settings(t)
    link = await t.make(who)
    await t.shut()
    return link


async def join(t, link, **who):
    """The device is in the family, and all that was there is here."""
    await t.join(link, **who)
    await t.shared('flashcards')
    await t.shut()


async def write(t, called, text, lang=None):
    """A list of one's own, as anybody writes one."""
    await t.click('.fc-newlist')
    await t.type(called, '#fc-list-title')
    await t.type(text.replace(' ', '\n'), '#fc-list-text')
    if lang:
        await t.click(f'#fc-editor input[name=listlang][value={lang}]')
    await t.click('#fc-list-save')
    await t.when("document.getElementById('fc-editor').hidden")


async def number(t, called):
    """The number a list has on this device."""
    return await t.ev(f"(FC.inspect().store.lists.find(l => l.name === {json.dumps(called)}) || {{}}).id")


async def choose(t, *called):
    """These lists, or themes by their ids, and no others."""
    if await t.ev("!document.getElementById('fc-clear').hidden"):
        await t.click('#fc-clear')
    for x in called:
        x = await number(t, x) or x
        await t.click(f'.wk-tile[data-set="{x}"]')
        await t.when(f"FC.inspect().selected.includes('{x}')")


async def practise(t, who):
    """Somebody else practises here."""
    await t.ev(f"(s => {{ s.value = [...s.options].find(o => o.textContent === {json.dumps(who)}).value; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.getElementById('fc-who'))")


async def start(t, *called):
    await choose(t, *called)
    await t.click('#fc-start')
    await t.when(f"{PHASE} === 'answer'")


async def answer(t, text=None):
    """An answer to the card, the right one if none is given; the card as it was."""
    r = await t.js('FC.inspect().round')
    await t.type(r['answer'] if text is None else text, '#fc-input')
    await t.key('Enter')
    return r


async def play(t, cards=1, text=None):
    """So many cards answered, and on to the next one or to the end."""
    for _ in range(cards):
        i = (await answer(t, text))['i']
        gone = f"(r => !r || r.phase === 'done' || (r.phase === 'answer' && r.i > {i}))(FC.inspect().round)"
        await t.when(f"{gone} || {PHASE} === 'feedback'")
        await t.ev(f"(r => {{ if (r && r.phase === 'feedback' && r.i === {i}) document.getElementById('fc-next').click(); }})(FC.inspect().round)")
        await t.when(gone)


async def leave(t, view='practice'):
    await t.click(f'#fc-{view} [data-on-click="fc:quit"]')
    await t.when("FC.inspect().view === 'home'")


async def drop(t, called):
    """A list taken away: the button asks once. What it asked."""
    await choose(t, called)
    button = f'[data-on-click="fc:deleteList"][data-list="{await number(t, called)}"]'
    await t.click(button)
    asked = await t.ev(f"document.querySelector('{button}').textContent")
    await t.click(button)
    await t.when(f"!{LISTS}.includes({json.dumps(called)})")
    return asked


def lacking(name):
    """The pages from a server that has not got one of their files."""
    server = page_server()
    usual = server.RequestHandlerClass

    class Lacking(usual.func):
        def do_GET(self):
            return self.send_error(404) if f'/{name}?' in self.path else super().do_GET()
    server.RequestHandlerClass = functools.partial(Lacking, **usual.keywords)
    return server


async def quiet(t):
    """What the page has said is read, and shut."""
    await t.ev(QUIET)


async def step(*tabs):
    """Each of them in step, one after another, as soon as nobody's hands are on it."""
    for t in tabs:
        await t.when('!FC.busy()')
        await t.now()


async def clean(*tabs):
    """At the end of a part: there is rest, and nothing has gone wrong."""
    if await tabs[0].ev('!!KVOT_FAMILY.inspect().home'):
        await step(*tabs, *tabs)
        sent = await tabs[0].house.puts(tabs[0])
        await step(*tabs)
        same('when nobody does anything more, nothing more is sent', await tabs[0].house.puts(tabs[0]), sent)
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)
        same('what is hidden is not on the screen', await t.js(UNHIDDEN), [])


async def main():
    async with House() as house:
        parts = {}

        def device(*a, before='', at=house, **more):
            return at.device(PAGE, *a, calm=0.55, before=CALM + SPEECH % VOICES + before, **more)   # the page takes two quick presses for a slip

        def part(f):
            parts[f.__name__] = f
            return f

        async def two(who='Elsa', **more):
            """A computer where a parent sits, and a tablet where a child practises."""
            a = await device(w=1200, h=900, before=has(person('Pappa', {'en|till|x|y': fact()}), lists=[OLD]))
            link = await make(a, 'Pappa')
            b = await device(w=820, h=1180, touch=True, before=has(ELSA), **more)
            await join(b, link, new=who)
            await b.when(f"{LISTS}.length === 1", 'the list on the tablet')
            await step(a)
            await quiet(b)
            await quiet(a)
            return a, b, link

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            about = "[...document.querySelectorAll('.wk-about-body p, .fc-copy .wk-help')].filter(e => !e.closest('[hidden]')).map(e => [...e.childNodes].filter(x => !x.hidden).map(x => x.textContent).join('')).join(' ').replace(/\\s+/g, ' ')"
            seen = "[...document.querySelectorAll('[data-family-if]')].map(e => !e.hidden)"
            a = await device(w=390, h=664, touch=True, server=False, before=has(ELSA, person('Kim'), lists=[OLD]))
            await settings(a)
            said = await a.ev(about)
            same('no server: nothing of it is shown', [set(await a.js(seen)), await a.section(), 'amilj' in await a.ev("document.getElementById('fc-settings').innerText")], [{False}, '', False])
            ok('and what is said of where it is kept is true', 'sparas i den här webbläsaren, och skickas ingenstans. Men' in said and 'Familjens enheter' not in said, said)
            b = await device(before=has(ELSA, person('Kim'), lists=[OLD]))
            await settings(b)
            said = await b.ev(about)
            same('a server: it is in the settings and in the help', set(await b.js(seen)), {True})
            ok('where the help says so too, and what it is for', 'och skickas ingenstans om du inte väljer det. Men' in said and 'Vill du skriva in glosorna åt någon som övar på en annan enhet?' in said, said)
            same('it stands before the file, with a heading of its own', await b.js("[...document.querySelectorAll('#fc-settings .fc-copy')].map(e => e.innerText.trim().split('\\n')[0].slice(0, 24))"), ['Familjens enheter', 'Framstegen och listorna '])
            for t in (a, b):
                same('a question about removing says nothing of other devices', await drop(t, 'Vecka 51'), 'Tryck igen för att ta bort')
                same('nor does what is said afterwards', await t.ev(SAID), 'Listan Vecka 51 är borttagen.')
                same('which is where every page of the site has it', await t.js(USUAL), True)
                await settings(t)
                await t.click('#fc-reset')
                same('nor the one about starting over', await t.ev("document.getElementById('fc-reset').textContent"), 'Tryck igen för att radera allt för Elsa')
                await start(t, 'dagar')
                await play(t)
                await leave(t)
            await asyncio.sleep(2.6)   # longer than a change waits before it is shared
            for t in (a, b):
                same('nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('and the store has what it always had', await t.js("Object.keys(FC.inspect().store).sort()"), ['current', 'draft', 'lists', 'profiles', 'v'])
            await clean(a, b)
            for name in ('family-sync.js', 'family.js', 'flashcards-family.js'):
                server = lacking(name)
                d = await device(before=has(ELSA, lists=[OLD]))
                await d.call('Page.navigate', {'url': f'http://127.0.0.1:{server.server_address[1]}/{PAGE}'})
                await d.when(f"location.port === '{server.server_address[1]}' && document.readyState === 'complete' && FC.inspect().view === 'home'")
                said = await d.ev(SAID)
                await start(d, 'Vecka 51')
                await play(d)
                await leave(d)
                same(f'{name} does not come: the page goes on without it, and says nothing of that', [said, await d.ev("Object.keys(FC.store().profiles.p1.facts).length"), [e for e in d.errors if 'resource-load' not in e]], ['', 3, []])
                server.shutdown()

        @part
        async def together():
            """A parent writes a list on a computer, a child practises it on a tablet, and the parent sees how it went."""
            a = await device(w=1200, h=900)
            same('nobody has said who this is', await a.js(WHO), ['Jag'])
            link = await make(a, 'Pappa')
            await a.when(f"{CHOSEN} === 'Pappa'", 'the one who made the family is who practises here')
            await write(a, 'Vecka 52', 'snö=snow is=ice')
            await step(a)
            b = await device(w=820, h=1180, touch=True, before=has(ELSA, lists=[OLD]))
            await b.join(link, new='Elsa')
            await b.shared('flashcards')
            same('while the family\'s dialog is open nothing is said over it', await b.ev(SAID), '')
            await b.shut()
            same('the list is on the tablet, and it is said', await b.when(SAID), 'Ny lista från familjen: Vecka 52.')
            same('what is said lies over nothing that is pressed', await b.js(UNDER), [])
            await b.shot('news-tablet.png')
            same('whoever has not practised is no business of the others', await b.js(WHO), ['Elsa'])
            await step(a)
            same('the computer has got Elsa, with what she knows, and her list', [await a.js(WHO), await a.ev(CHOSEN), await a.js(KNOWN), await a.ev(SAID)], [['Elsa', 'Pappa'], 'Pappa', {'Pappa': 0, 'Elsa': 2}, 'Ny lista från familjen: Vecka 51.'])
            # And from now on, by itself: the tablet lies there with the page open.
            await quiet(b)
            await write(a, 'Vecka 1', 'sol=sun måne=moon hund=dog')
            await step(a, b)
            same('one more, and nobody has pressed anything', await b.when(SAID), 'Ny lista från familjen: Vecka 1.')
            same('it is the first among one\'s own, and it can be seen how much of it is known', await b.js(MINE), ['Vecka 1: 3 ord · 1 kan', 'Vecka 52: 2 ord', 'Vecka 51: 2 ord'])
            await b.reload()
            same('it is told once', [await b.ev(SAID), await b.js(LISTS)], ['', ['Vecka 51', 'Vecka 52', 'Vecka 1']])
            await start(b, 'Vecka 1')
            await play(b, 2)
            await play(b, 1, 'qqqq')
            await b.when("FC.inspect().view === 'summary'")
            await step(b)
            await practise(a, 'Elsa')
            await step(a)
            same('what she did is there', [await a.js(KNOWN), (await a.js(MINE))[0]], [{'Pappa': 0, 'Elsa': 4}, 'Vecka 1: 3 ord · 2 kan'])
            same('and her day', await a.ev("document.getElementById('fc-today-text').textContent"), 'I dag: 3 kort · 2 dagar i rad')
            same('nothing is said of that', 'framsteg' in await a.ev(SAID), False)
            await a.shot('computer.png')
            # The clock of the tablet has been ahead when a list was made there.
            await b.click('#fc-sum-actions [data-on-click="fc:home"]')
            await b.ev(f"(s => {{ s.lists.find(l => l.name === 'Vecka 51').day = '{day(-300)}'; FC.save(); }})(FC.store())")
            await step(b, a)
            await write(a, 'Vecka 2', 'ny=new')
            await step(a, b)
            same('the last one written is the first, all the same', [(await t.js(MINE))[:2] for t in (a, b)], [['Vecka 2: 1 ord', 'Vecka 51: 2 ord']] * 2)
            await clean(a, b)

        @part
        async def endings():
            """A Spanish list with "niño/a" in it, kept since an ending was taken for an answer: the same list on both, put right, and then there is rest."""
            old = words('Familjen', 'barn=niño|a syskon=hermano|a', lang='es')
            a = await device(before=has(person('Pappa', {'es|till|nino|barn': fact()}), lists=[old]))
            link = await make(a, 'Pappa')
            b = await device(w=820, h=1180, touch=True, before=has(ELSA, lists=[old]))
            await join(b, link, new='Elsa')
            await step(a, b, a)
            whole = [['barn', 'niño|niña'], ['syskon', 'hermano|hermana']]
            same('one list on both, with the words that are meant', [await t.js('FC.inspect().store.lists.map(l => [l.name, l.words])') for t in (a, b)], [[['Familjen', whole]]] * 2)
            same('and the card that was known is known', await a.ev("FC.inspect().store.profiles.p1.facts['es|till|nino|barn'].box"), 3)
            await clean(a, b)

        @part
        async def languages():
            """Lists in the language that is not on the screen are said to be so, and many are told in one line."""
            a = await device(before=has(person('Pappa', {'en|till|x|y': fact()}), lists=[words(f'L{i}', f'ord{i}=word{i}', f'l{i}', lang='es' if i % 3 == 0 else 'en') for i in range(1, 31)]))
            link = await make(a, 'Pappa')
            b = await device(w=390, h=664, touch=True)
            await join(b, link, new='Elsa')
            same('thirty lists are one line', await b.when(SAID), '30 nya listor från familjen. 10 av dem finns under Spanska.')
            same('and take no more room than lists do', [len(await b.js(MINE)), await b.ev("document.querySelector('.fc-alllists').textContent")], [5, 'Visa alla 20 listor'])
            same('and what can be done with them is said', await b.ev("document.getElementById('fc-list-rows').textContent"), 'Välj en lista för att öva på den, eller för att ändra, dela eller ta bort den.')
            box = await b.js("(r => [r.left >= 0, r.right <= innerWidth, r.height < 80])(document.querySelector('.failure-banner').getBoundingClientRect())")
            same('on a phone it is within the window, and over nothing that is pressed: not the language that it speaks of either', [box, await b.js(UNDER)], [[True] * 3, []])
            await b.shot('news-phone.png')
            said = []
            for add in ([('Uno', 'uno=ett', 'es')], [('Dos', 'dos=två', 'es'), ('Two', 'two=dva', 'en')], [('Tres', 'tres=tre', 'es'), ('Cuatro', 'cuatro=fyra', 'es')], [('A', 'a=1', 'en'), ('B', 'b=2', 'en'), ('C', 'c=3', 'en')]):
                await quiet(b)
                await a.ev(f"(async lists => {{ const s = FC.store(); for (const [name, w, lang] of lists) s.lists.push({{ id: FC_STORE.nextListId(s), name, lang, words: [w.split('=')], day: '{day()}' }}); FC.save(); }})({json.dumps(add)})")
                await step(a, b)
                said.append(await b.when(SAID))
            same('by name, as long as they are few, and where each is found', said, [
                'Ny lista från familjen: Uno. Den finns under Spanska.', 'Nya listor från familjen: Dos och Two. Dos finns under Spanska.',
                'Nya listor från familjen: Tres och Cuatro. De finns under Spanska.', 'Nya listor från familjen: A, B och C.'])
            await clean(a, b)

        @part
        async def in_a_round():
            """In the middle of a round nothing is changed; one that is left goes on on the other device."""
            a, b, _ = await two()
            await start(b, 'dagar')
            await play(b, 2)
            before = await b.js('FC.inspect().round')
            await write(a, 'Under tiden', 'nu=now')
            await step(a)
            await b.now()
            now = await b.js('FC.inspect().round')
            same('in the middle of a card: the same card, nothing new, and nothing said', [now['key'], now['i'], now['phase'], await b.js(LISTS), await b.ev(SAID)], [before['key'], 2, 'answer', ['Vecka 51'], ''])
            await leave(b)
            same('the list comes when she has left the round', await b.when(SAID), 'Ny lista från familjen: Under tiden.')
            await step(b)
            left = await b.ev(LEFT)
            ok('what is left is offered', 'Du har 5 kort kvar i ' in left, left)
            await step(a)
            await practise(a, 'Elsa')
            same('on the other device too', await a.ev(LEFT), left)
            await a.click('#fc-resume')
            await a.when(f"{PHASE} === 'answer'")
            on = await a.js('FC.inspect().round')
            same('from where she was', [on['i'], on['n']], [2, 7])
            await play(a, 5)
            await a.when("FC.inspect().view === 'summary'")
            await step(a, b)
            same('and when it is done it is offered nowhere', await b.ev(LEFT), '')
            same('seven cards were done, not more', await b.js(f"(s => s.profiles[s.current].days['{day()}'])(FC.inspect().store)"), 7)
            await clean(a, b)

        @part
        async def in_a_test():
            """The same in a test: what is written stands, and goes along."""
            a, b, _ = await two()
            await choose(b, 'Vecka 51')
            await b.click('#fc-quiz-btn')
            await b.when("FC.inspect().view === 'quiz'")
            sheet = await b.js('FC.inspect().quiz')
            await b.type(sheet['cards'][0]['answer'], '#fc-quiz-0')
            # Somebody on the computer puts one more word into that list.
            await choose(a, 'Vecka 51')
            await a.click('[data-on-click="fc:editList"]')
            await a.type('ko=cow\ngris=pig\nhäst=horse', '#fc-list-text')
            await a.click('#fc-list-save')
            await step(a)
            await b.now()
            same('in the middle of a test: the same sheet, with what was written, and the keyboard in it',
                 await b.js("[document.querySelectorAll('.fc-quiz-row').length, document.getElementById('fc-quiz-0').value, document.activeElement.id, FC.inspect().store.lists[0].words.length]"), [2, sheet['cards'][0]['answer'], 'fc-quiz-0', 2])
            await leave(b, 'quiz')
            await step(b)
            await b.when("FC.inspect().store.lists[0].words.length === 3", 'the word more')
            same('a list with a word more is not a new list', await b.ev(SAID), '')
            await step(b, a)
            await practise(a, 'Elsa')
            same('the test is offered on the other device', await a.ev(LEFT), 'Du har ett förhör kvar, Vecka 51: 1 av 2 ord skrivna.')
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            same('with what she had written', await a.js("[...document.querySelectorAll('.fc-quiz-in')].map(e => e.value)"), [sheet['cards'][0]['answer'], ''])
            await a.type(sheet['cards'][1]['answer'], '#fc-quiz-1')
            await a.click('#fc-quiz-mark')
            await a.when("document.getElementById('fc-quiz-score').textContent.startsWith('Alla rätt')")
            await step(a, b)
            same('marked there it is offered nowhere, and the words are known here', [await b.ev(LEFT), await b.js(MINE)], ['', ['Vecka 51: 3 ord · 2 kan']])
            await clean(a, b)

        @part
        async def one_test():
            """One test gone on with on two devices: what is written on either stays, and the sheet that lay there meanwhile has it."""
            a, b, _ = await two()
            await write(a, 'Fyra', 'ett=one två=two tre=three fyra=four')
            await step(a, b)
            await quiet(b)
            await practise(a, 'Elsa')
            on_paper = "[...document.querySelectorAll('.fc-quiz-in')].map(e => e.value)"
            await choose(b, 'Fyra')
            await b.click('#fc-quiz-btn')
            await b.when("FC.inspect().view === 'quiz'")
            cards = (await b.js('FC.inspect().quiz'))['cards']
            right = [c['answer'] for c in cards]
            await b.type(right[0], '#fc-quiz-0')
            await b.hide()   # the tablet is put away with the sheet on it
            await b.shared('flashcards')
            await step(a)
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            await a.type(right[1], '#fc-quiz-1')
            await a.type(right[2], '#fc-quiz-2')
            await leave(a, 'quiz')
            await step(a)
            await b.later(121)
            await b.hide(False)
            await step(b)
            await b.hide()
            await b.shared('flashcards')
            await step(a)
            same('taken up and put away again it takes nothing from what was written on the computer', await a.ev(LEFT), 'Du har ett förhör kvar, Fyra: 3 av 4 ord skrivna.')
            await b.hide(False)
            same('which is on its sheet too', await b.js(on_paper), [*right[:3], ''])
            # Both write, and neither hears of the other.
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            await a.type('qqqq', '#fc-quiz-0')
            await b.type(right[3], '#fc-quiz-3')
            await leave(b, 'quiz')
            await step(b)
            await leave(a, 'quiz')
            await step(a, b)
            await b.click('#fc-resume')
            await b.when("FC.inspect().view === 'quiz'")
            same('what each of them has written is there', await b.js(on_paper), ['qqqq', *right[1:]])
            # Two sheets of it lie open: what is written on one is on the other as it is marked.
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            await a.type(right[0], '#fc-quiz-0')
            await a.type('something else', '#fc-quiz-1')
            await a.hide()
            await a.shared('flashcards')
            await b.type(right[1][:1], '#fc-quiz-1')
            await b.later(121)
            await step(b)
            same('but not over a word that is being written', await b.js(on_paper), [right[0], right[1][:1], *right[2:]])
            await b.type(right[1], '#fc-quiz-1')
            await b.click('#fc-quiz-mark')
            same('the sheet is marked with what was put right on the other', await b.when("(t => t.startsWith('Alla rätt') && t)(document.getElementById('fc-quiz-score').textContent)"), 'Alla rätt: 4 av 4!')
            await b.click('#fc-quiz [data-on-click="fc:home"]')
            left = await begin_days(b)
            await a.later(121)
            await a.hide(False)
            await step(a)
            same('the other sheet is put away then, and why is said', [await a.when(SAID), await a.ev('FC.inspect().view')], ['Förhöret är redan gjort.', 'home'])
            same('what is left is what has been begun since, and each word of the test has been asked once', [await a.ev(LEFT), await a.js(f"{json.dumps([c['key'] for c in cards])}.map(k => FC.inspect().stat(k).n)")], [left, [1] * 4])
            # A test of words that have been practised on the other device since, card by card, is not done.
            await choose(a, 'Vecka 51')
            await a.click('#fc-quiz-btn')
            await a.when("FC.inspect().view === 'quiz'")
            await a.type('qqqq', '#fc-quiz-0')
            await a.hide()
            await a.shared('flashcards')
            await step(b)
            await start(b, 'Vecka 51')
            await play(b, 2)
            await b.when("FC.inspect().view === 'summary'")
            await b.click('#fc-sum-actions [data-on-click="fc:home"]')
            await step(b)
            await a.later(121)
            await a.hide(False)
            await step(a)
            same('with the same words practised elsewhere it lies there as it was', [await a.ev('FC.inspect().view'), await a.js(on_paper)], ['quiz', ['qqqq', '']])
            await leave(a, 'quiz')
            await step(a, b)
            same('and can be gone on with on both', [await t.ev(LEFT) for t in (a, b)], ['Du har ett förhör kvar, Vecka 51: 1 av 2 ord skrivna.'] * 2)
            # It is marked here after something else has been begun there.
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            left = await begin_days(b)
            await a.later(121)
            await step(a)
            await a.click('#fc-quiz-mark', 'Rätta')
            await a.ev('document.activeElement.blur(); 1')
            await a.click('#fc-quiz-mark', 'Rätta ändå')
            await a.when("document.getElementById('fc-quiz').dataset.marked === 'true'")
            await a.click('#fc-quiz [data-on-click="fc:home"]')
            await step(a, b)
            same('that stays to go on with', [await t.ev(LEFT) for t in (a, b)], [left] * 2)
            await clean(a, b)

        @part
        async def put_right():
            """A word of the list is put right while a test of it lies on the tablet: it is the same test all the same."""
            a, b, _ = await two()
            await write(a, 'Fyra', 'ett=one två=two tre=three fyra=four')
            await step(a, b)
            await quiet(b)
            await practise(a, 'Elsa')
            await choose(b, 'Fyra')
            await b.click('#fc-quiz-btn')
            await b.when("FC.inspect().view === 'quiz'")
            first = (await b.js('FC.inspect().quiz.cards[0]'))['answer']
            await b.type('det första', '#fc-quiz-0')
            await b.type('det andra', '#fc-quiz-1')
            await b.hide()
            await b.shared('flashcards')
            await step(a)
            await choose(a, 'Fyra')
            await a.click('[data-on-click="fc:editList"]')
            await a.type((await a.ev("document.getElementById('fc-list-text').value")).replace(first, f'{first}s'), '#fc-list-text')
            await a.click('#fc-list-save')
            await a.click('#fc-resume')
            await a.when("FC.inspect().view === 'quiz'")
            on_paper = "[...document.querySelectorAll('.fc-quiz-in')].map(e => e.value)"
            same('on the computer it is without that word', await a.js(on_paper), ['det andra', '', ''])
            await a.type('det tredje', '#fc-quiz-1')
            await leave(a, 'quiz')
            await step(a)
            await b.later(121)
            await b.hide(False)
            await step(b)
            same('what is written on the computer is on the tablet\'s sheet, by its word, and what was written there stands', await b.js(on_paper), ['det första', 'det andra', 'det tredje', ''])
            await leave(b, 'quiz')
            await step(b, a)
            same('when that sheet is left it takes nothing from the test', [await t.ev(LEFT) for t in (a, b)], ['Du har ett förhör kvar, Fyra: 2 av 3 ord skrivna.'] * 2)
            await clean(a, b)

        async def begin_days(t):
            """A round of the days of the week is begun, and left after one card. What is offered then."""
            await start(t, 'dagar')
            await play(t)
            await leave(t)
            await step(t)
            left = await t.ev(LEFT)
            ok('a round has been begun', 'Du har 6 kort kvar i ' in left, left)
            return left

        @part
        async def one_round():
            """One round gone on with on two devices: where its card has lain meanwhile it does not go back."""
            a, b, _ = await two()
            await write(a, 'Fyra', 'ett=one två=two tre=three fyra=four')
            await step(a, b)
            await quiet(b)
            await practise(a, 'Elsa')
            await start(b, 'Fyra')
            await play(b)
            await b.hide()
            await b.shared('flashcards')
            await step(a)
            await a.click('#fc-resume')
            await a.when(f"{PHASE} === 'answer'")
            await play(a, 2)
            await leave(a)
            await step(a)
            await b.later(121)
            await b.hide(False)
            await step(b)
            same('the card that lay there does so still', (await b.js('FC.inspect().round'))['i'], 1)
            await play(b)
            await leave(b)
            same('there is as little left as where most was done', await b.ev(LEFT), 'Du har 1 kort kvar i Fyra.')
            await step(b, a)
            same('on the other device too, and all the answers count', [await a.ev(LEFT), await a.js(f"(s => s.profiles[s.current].days['{day()}'])(FC.inspect().store)")], ['Du har 1 kort kvar i Fyra.', 4])
            await a.click('#fc-resume')
            await a.when(f"{PHASE} === 'answer'")
            await play(a)
            await a.when("FC.inspect().view === 'summary'")
            await step(a, b)
            same('and when that is done it is offered nowhere', await b.ev(LEFT), '')
            await clean(a, b)

        @part
        async def left_lying():
            """A round that nobody has touched for two minutes holds nothing up, and can be gone on with all the same."""
            a, b, _ = await two()
            await practise(a, 'Elsa')
            await start(b, 'Vecka 51')
            r = await answer(b, 'qqqq')
            await b.when(f"{PHASE} === 'feedback'")
            face = "['fc-front', 'fc-answer', 'fc-verdict', 'fc-actions', 'fc-steps'].map(id => (document.getElementById(id) || {}).innerHTML)"
            before = await b.js(face)
            # The same word on the other device meanwhile, and a list.
            await start(a, 'Vecka 51')
            while (await a.js('FC.inspect().round'))['key'] != r['key']:
                await play(a)
            await play(a)
            await a.when(f"{PHASE} === 'answer' || FC.inspect().view === 'summary'")
            await a.click('#fc-practice:not([hidden]) [data-on-click="fc:quit"], #fc-summary:not([hidden]) [data-on-click="fc:home"]')
            await write(a, 'Medan den låg', 'natt=night')
            await step(a)
            await b.now()
            same('not yet', len(await b.js(LISTS)), 1)
            await b.later(121)
            await b.now()
            same('the list has come, and nothing on the screen has changed or is said', [await b.js(LISTS), await b.js(face) == before, await b.ev(SAID)], [['Vecka 51', 'Medan den låg'], True, ''])
            stat = f"(s => s && [s.n, s.w, s.box])(FC.inspect().stat({json.dumps(r['key'])}))"
            same('the word has been asked twice by now, and missed once', await b.js(stat), [2, 1, 1])
            await b.click('#fc-actions button', 'Räkna som rätt')
            same('"Räkna som rätt" takes back this miss and nothing else', await b.js(stat), [2, 0, 3])
            await b.click('#fc-next')
            await b.when(f"{PHASE} === 'answer'")
            await play(b)
            await b.when("FC.inspect().view === 'summary'")
            await b.click('#fc-sum-actions [data-on-click="fc:home"]')
            same('at home it is said', await b.when(SAID), 'Ny lista från familjen: Medan den låg.')
            await step(b, a)
            same('and the others have what was done', await a.js(stat), [2, 0, 3])
            await clean(a, b)

        @part
        async def gone():
            """Whoever practises is taken away on another device: what they do meanwhile is not lost."""
            a, b, _ = await two()
            await write(a, 'Kvar', 'ett=one')
            await step(a)
            for t in (a,):
                await practise(t, 'Elsa')
                await settings(t)
                await t.click('#fc-remove')
                same('the question says that it goes for all devices', await t.ev("document.getElementById('fc-remove').textContent"), 'Tryck igen för att ta bort Elsa på familjens alla enheter')
                await t.click('#fc-remove')
                await t.when(f"{SAID} === 'Elsa är borttagen på familjens alla enheter.'", 'it is said where she went')
            await start(b, 'dagar')
            await play(b, 1)
            await step(a)
            await b.now()
            same('she goes on with her round', [await b.ev(PHASE), await b.ev(CHOSEN)], ['answer', 'Elsa'])
            await leave(b)
            await step(b, a)
            same('and is back with all that she has done', [await a.js(KNOWN), await b.js(KNOWN)], [{'Pappa': 1, 'Elsa': 3}] * 2)
            # And when she has done nothing since.
            await practise(a, 'Elsa')
            await settings(a)
            await b.ev("(s => { WK_SOUND.setOn = on => { window.__sound = on; }; s.profiles[s.current].settings.sound = true; FC.save(); })(FC.store())")   # so that nothing is heard
            await step(b)
            await b.click('#fc-resume')
            await b.when(f"{PHASE} === 'answer'")
            await a.click('#fc-remove')
            await a.click('#fc-remove')
            await step(a)
            await b.later(121)
            await b.now()
            await b.when("FC.inspect().view === 'home'", 'the round of somebody who is gone is left')
            same('somebody who has done nothing since is gone, and nobody has got her round', [await b.js(WHO), await b.js(KNOWN), await b.ev(LEFT), await b.js("FC.inspect().round")], [['Pappa'], {'Pappa': 1}, '', None])
            same('nor what she had chosen, nor her sounds', await b.js("[FC.inspect().selected, window.__sound, document.querySelector('#fc-home .wk-soundbtn').getAttribute('aria-pressed')]"), [[], False, 'false'])
            await step(b, a)
            same('here as there', await a.js(WHO), ['Pappa'])
            await clean(a, b)

        @part
        async def list_gone():
            """A list is taken away while somebody is at it: the words that are before them are there to the end."""
            numbers = 'ett=one två=two tre=three fyra=four fem=five sex=six sju=seven åtta=eight nio=nine tio=ten elva=eleven tolv=twelve'
            a = await device(before=has(person('Pappa', {'en|till|x|y': fact()}), lists=[OLD, words('Siffror', numbers, 'l2'), words('Långt', ' '.join(f'ord{i}=word{i}' for i in range(45)), 'l3'), words('Delad', 'del=part', 'l4')]))
            link = await make(a, 'Pappa')
            b = await device(w=820, h=1180, touch=True, before=has({**ELSA, 'settings': {'count': 10}}))
            await join(b, link, new='Elsa')
            title = "document.getElementById('fc-round-title').textContent"

            async def gone(called):
                """Taken away on the computer, and she has not touched the tablet for a while."""
                await drop(a, called)
                await step(a)
                await b.later(121)
                await b.now()
                await b.when(f"!{LISTS}.includes({json.dumps(called)})")
            await choose(b, 'Vecka 51')
            await b.click('#fc-study-btn')
            await gone('Vecka 51')
            await b.click('#fc-study-start')
            await b.when(f"{PHASE} === 'answer'")
            same('from what is looked at a round can be begun', [await b.ev(title), await b.js('FC.inspect().round.n')], ['Vecka 51', 2])
            await play(b, 1, 'qqqq')
            await play(b)
            await b.when("FC.inspect().view === 'summary'")
            await b.click('#fc-sum-actions [data-on-click="fc:again"]')
            await b.when(f"{PHASE} === 'answer'")
            same('and the word that was missed can be practised more', [await b.ev(title), await b.js('FC.inspect().round.n')], ['Öva mer · Vecka 51', 1])
            await play(b)
            await b.when("FC.inspect().view === 'summary'")
            await b.click('#fc-sum-actions [data-on-click="fc:repeat"]')
            await b.when(f"{PHASE} === 'answer'")
            same('or all of them again', [await b.ev(title), await b.js('FC.inspect().round.n')], ['Vecka 51', 2])
            await leave(b)
            await choose(b, 'Långt')
            await b.click('#fc-quiz-btn')
            sheet = await b.js('FC.inspect().quiz')
            await gone('Långt')
            await b.type(sheet['cards'][0]['answer'], '#fc-quiz-0')
            await b.click('#fc-quiz-mark', 'Rätta')
            await b.ev('document.activeElement.blur(); 1')   # the first empty field: Safari's engine scrolls to it a moment later, and the press lands beside
            await b.click('#fc-quiz-mark', 'Rätta ändå')
            await b.when("document.getElementById('fc-quiz-score').textContent === '1 av 40 rätt'", 'the test is marked')
            await b.click('[data-on-click="fc:quizAgain"]')
            await b.when('FC_QUIZ.going()')
            same('a test can be written to its end, and once more', await b.js("[document.getElementById('fc-quiz-title').textContent, FC.inspect().quiz.cards.length, FC.inspect().quiz.typed.join('')]"), ['Förhör · Långt', 40, ''])
            await leave(b, 'quiz')
            await start(b, 'Siffror')
            await play(b, 10)
            await b.when("FC.inspect().view === 'summary'")
            await gone('Siffror')
            await b.click('#fc-sum-actions [data-on-click="fc:more-cards"]')
            same('those that had not come yet are not there any more, and that is said', [await b.when(SAID), await b.ev('FC.inspect().view')], ['Orden som var kvar finns inte längre.', 'home'])
            # What is shown of a list, and its code for another phone, is of the list as it is.
            await choose(b, 'Delad')
            await b.click('[data-on-click="fc:shareList"]')
            await b.when("!!document.querySelector('.fc-share:not([hidden]) svg')")
            await choose(a, 'Delad')
            await a.click('[data-on-click="fc:editList"]')
            await a.type('Delad av alla', '#fc-list-title')
            await a.click('#fc-list-save')
            await step(a)
            await b.later(3)
            await b.now()
            same('a list that has got another name is not shown by the old one, nor is its code', await b.js("[document.querySelector('.fc-lists-name').innerText.trim(), !!document.querySelector('.fc-share:not([hidden])')]"), ['Delad av alla 1 ord', False])
            # The browser thinks about it before it copies a link.
            await b.ev("navigator.clipboard.writeText = () => new Promise(done => { window.__copied = done; }); 1")
            await b.click('[data-on-click="fc:shareList"]')
            await b.when('!!window.__copied')
            await gone('Delad av alla')
            await b.ev('window.__copied(); 1')
            same('nothing is left of it', [await b.js(LISTS), await b.js("[FC.inspect().selected, document.querySelectorAll('.fc-share').length]")], [[], [[], 0]])
            await clean(a, b)

        @part
        async def hands():
            """Nothing is changed while something is held down, read aloud or waits for an answer; then what is new comes."""
            a, b, _ = await two()

            async def waits(what, meanwhile, done, then=''):
                n = len(await b.js(LISTS))
                await b.later(30)   # not just now, and not long ago
                await write(a, f'Lista {n}', f'ord{n}=word{n}')
                await step(a)
                await b.now()
                same(f'{what}: nothing is changed', [await b.ev(meanwhile), len(await b.js(LISTS)), await b.ev(SAID)], [True, n, ''])
                await done()
                await step(b)
                await b.when(f"{LISTS}.length === {n + 1}", f'{what}, and then: it comes')
                if then:
                    same(f'{what}: it is as it was left', await b.ev(then), True)
                if await b.ev("FC.inspect().view !== 'home'"):
                    await b.click('#fc-study [data-on-click="fc:home"]')
                await b.when(SAID)
                await quiet(b)
            tile = '.wk-tile[data-set="dagar"]'
            x, y = await b.spot(tile)

            async def finger(what):
                await b.call('Input.dispatchMouseEvent', {'type': what, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await b.ev(f"window.__tile = document.querySelector('{tile}'); 1")
            await finger('mousePressed')
            await waits('a finger on a theme', 'window.__tile.isConnected', lambda: finger('mouseReleased'), "FC.inspect().selected.join() === 'dagar'")
            await choose(b, 'yrken')
            await b.click('#fc-study-btn')
            await b.click('#fc-study-play')
            await waits('words that are read aloud', 'FC_STUDY.reading()', lambda: b.click('#fc-study-play'))
            await b.ev("(state => { FC_PHOTO.state = () => ({ ...state(), reading: !!window.__photo }); window.__photo = true; })(FC_PHOTO.state)")
            await waits('a photo that is being read', 'window.__photo', lambda: b.ev('window.__photo = false; 1'))
            await b.click('#fc-print-btn')
            await waits('the question of what to print', "document.getElementById('fc-printbox').open", lambda: b.click('#fc-printbox [data-on-click="fc:closePrint"]'))
            await b.click('#fc-newperson-btn')
            await b.type('Ma', '#fc-newwho')
            await waits('a name that is being written', "document.getElementById('fc-newwho').value === 'Ma'", lambda: b.key('Escape'))
            await b.type('kat', '#fc-find')
            await write(a, 'Till sist', 'sist=last')
            await step(a)
            await b.when("(document.activeElement.value === 'kat')")
            await b.call('Input.insertText', {'text': 't'})
            await b.now()
            same('nor in the moment after a letter', await b.js(f"[document.getElementById('fc-find').value, {LISTS}.includes('Till sist')]"), ['katt', False])
            await step(b)
            await b.when(f"{LISTS}.includes('Till sist')", 'a moment later it comes')
            await clean(a, b)

        @part
        async def editor():
            """What is being written stands; what two have done to one list is put together."""
            a, b, _ = await two()
            await b.click('.fc-newlist')
            await b.type('Egen', '#fc-list-title')
            await b.type('ett=one\ntv', '#fc-list-text')
            await b.ev("document.getElementById('fc-list-text').setSelectionRange(4, 4)")
            await write(a, 'Vecka 52', 'snö=snow')
            await step(a)
            await b.later(3)
            top = await b.ev("document.getElementById('fc-list-text').getBoundingClientRect().top")
            await b.now()
            await b.when(f"{LISTS}.length === 2", 'the list, though one is being written')
            same('what is written stands, with the keyboard and the caret in it', await b.js("(e => [e.value, document.activeElement === e, e.selectionStart, document.getElementById('fc-list-title').value])(document.getElementById('fc-list-text'))"), ['ett=one\ntv', True, 4, 'Egen'])
            now = await b.ev("document.getElementById('fc-list-text').getBoundingClientRect().top")
            ok('and where it was, though a tile has come above it', abs(now - top) < 2, [top, now])
            await b.type('ett=one\ntvå=two', '#fc-list-text')
            await b.click('#fc-list-save')
            await b.when("document.getElementById('fc-editor').hidden")
            # The next one is begun at once, and does not hold up the one that is saved.
            await b.click('.fc-newlist')
            await b.type('sen=late', '#fc-list-text')
            await step(b, a)
            same('a list that is saved is with the others while the next one is written', await a.js(LISTS), ['Vecka 51', 'Vecka 52', 'Egen'])
            await b.type('sen=late\ntidig=early', '#fc-list-text')
            await b.when("FC.inspect().store.draft.text.includes('tidig')", 'it is kept')
            same('what is being written is nobody else\'s business: nothing is sent for it, which the list would have to wait for when it is saved',
                 await b.js("(g => [g.dirty, g.timer])(KVOT_FAMILY.inspect().games.flashcards)"), [False, False])
            await b.click('#fc-editor [data-on-click="fc:closeEditor"]')
            # Both change one list.
            await choose(b, 'Vecka 51')
            await b.click('[data-on-click="fc:editList"]')
            await b.type('ko=cow\ngris=pig\nfår=sheep', '#fc-list-text')
            await choose(a, 'Vecka 51')
            await a.click('[data-on-click="fc:editList"]')
            await a.type('Djuren', '#fc-list-title')
            await a.type('ko=cow / bull\ngris=pig', '#fc-list-text')
            await a.click('#fc-list-save')
            await step(a)
            await b.later(3)
            await b.now()
            await b.when(f"{LISTS}.includes('Djuren')")
            await b.click('#fc-list-save')
            await b.when(f"{SAID} === 'Listan Djuren är sparad: 3 ord.'", 'what is saved is what both have done')
            await step(b, a)
            for t in (a, b):
                same('one list, with what both have done to it', await t.js(WORDS), {'Djuren': 'ko=cow|bull gris=pig får=sheep', 'Vecka 52': 'snö=snow', 'Egen': 'ett=one två=two'})
            # The same when the page has been thrown away meanwhile, as a phone does.
            await choose(b, 'Djuren')
            await b.click('[data-on-click="fc:editList"]')
            await b.type('ko=cow / bull\ngris=pig\nfår=sheep\nhund=dog', '#fc-list-text')
            await b.when("((FC.inspect().store.draft || {}).text || '').includes('hund')", 'it is kept')
            await choose(a, 'Djuren')
            await a.click('[data-on-click="fc:editList"]')
            await a.type('ko=cow / bull\nfår=sheep\nkatt=cat', '#fc-list-text')
            await a.click('#fc-list-save')
            await step(a)
            await b.later(3)
            await b.now()
            await b.when(f"{WORDS}['Djuren'].includes('katt')")
            await b.reload()
            await b.click('#fc-list-save')
            await step(b, a)
            for t in (a, b):
                same('and when what was being written is taken up again', (await t.js(WORDS))['Djuren'], 'ko=cow|bull får=sheep hund=dog katt=cat')
            # The list is taken away while it is being changed.
            await choose(b, 'Djuren')
            await b.click('[data-on-click="fc:editList"]')
            await b.type('ko=cow\nget=goat', '#fc-list-text')
            await b.when("(FC.inspect().store.draft || {}).text === 'ko=cow\\nget=goat'", 'it is kept')
            same('the question says that it goes for all devices', await drop(a, 'Djuren'), 'Tryck igen för att ta bort på familjens alla enheter')
            same('and so does the answer', await a.ev(SAID), 'Listan Djuren är borttagen på familjens alla enheter.')
            await step(a)
            await b.later(3)
            await b.now()
            await b.when(f"!{LISTS}.includes('Djuren')")
            await b.reload()
            await b.click('#fc-list-save')
            await b.when(f"{LISTS}.includes('Djuren')")
            await step(b, a)
            same('what was being written is not lost: it is a list of its own', (await a.js(WORDS))['Djuren'], 'ko=cow get=goat')
            await clean(a, b)

        @part
        async def starting_over():
            """To begin anew is to begin anew everywhere, and the question says so."""
            a, b, _ = await two()
            await b.ev("document.getElementById('fc-settings').open = true")
            await b.click('#fc-reset')
            same('the question', await b.ev("document.getElementById('fc-reset').textContent"), 'Tryck igen för att radera allt för Elsa på familjens alla enheter')
            await b.shot('question.png')
            await b.click('#fc-reset')
            await b.when(f"{SAID} === 'Framstegen för Elsa är raderade på familjens alla enheter.'", 'the answer')
            await step(b, a)
            same('begun anew on both', [await t.js(KNOWN) for t in (a, b)], [{'Pappa': 1, 'Elsa': 0}] * 2)
            await start(b, 'Vecka 51')
            await play(b)
            await leave(b)
            await step(b, a)
            same('and counted from there', await a.js("Object.values(FC.inspect().store.profiles).find(p => p.name === 'Elsa').days"), {day(): 1})
            await clean(a, b)

        @part
        async def file():
            """A file takes nothing from the others, and what is in it comes to all."""
            a, b, _ = await two()
            kept = {'v': 1, 'current': 'p1', 'mark': 'somebody.else', 'profiles': {'p1': person('Elsa', {'en|till|dog|hund': fact(2), 'en|till|sun|sol': fact()}), 'p2': person('Kim', {'en|till|dog|hund': fact()})}, 'lists': [words('Ur filen', 'bok=book', 'l9')]}
            text = json.dumps({'glosor': 1, 'saved': day(3), 'store': kept})
            read = f"(async () => {{ const i = document.getElementById('fc-copy-file'), d = new DataTransfer(); d.items.add(new File([{json.dumps(text)}], 'x.json', {{ type: 'application/json' }})); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()"
            ok('a file of the page has no mark', 'mark' not in await b.ev(f"FC_STORE.backup(FC.inspect().store, '{day()}')"))
            await settings(b)
            await b.ev(read)
            await b.when("!document.getElementById('fc-copy-found').hidden")
            await write(a, 'Under en fråga', 'vad=what')
            await step(a)
            await b.now()
            same('nothing changes while the page asks what to do with it', await b.js(LISTS), ['Vecka 51'])
            await b.click('[data-on-click="fc:copyMerge"]')
            await step(b)
            await b.when(f"{LISTS}.length === 3", 'all of it')
            await step(b, a)
            for t in (a, b):
                same('all there was and all that was in the file', [sorted(await t.js(LISTS)), await t.js(KNOWN)], [['Under en fråga', 'Ur filen', 'Vecka 51'], {'Pappa': 1, 'Elsa': 3, 'Kim': 1}])
            same('nothing is counted twice for it', await a.js("(p => [p.facts['en|till|dog|hund'].n, Object.values(p.days)])(Object.values(FC.inspect().store.profiles).find(p => p.name === 'Elsa'))"), [1, [2]])
            await b.ev(read)
            await b.click('#fc-copy-replace')
            same('"Byt ut allt" says what goes: what the others have does not', await b.ev("document.getElementById('fc-copy-replace').textContent"), 'Tryck igen: det som bara finns här försvinner')
            await b.click('#fc-copy-replace')
            same('and that it comes back', await b.when(f"{SAID}.startsWith('Allt') && {SAID}"), 'Allt är utbytt mot det som finns i filen. Det som finns på familjens andra enheter läggs till igen.')
            await step(b, a)
            for t in (a, b):
                same('so it does', [sorted(await t.js(LISTS)), await t.js(KNOWN)], [['Under en fråga', 'Ur filen', 'Vecka 51'], {'Pappa': 1, 'Elsa': 3, 'Kim': 1}])
            await clean(a, b)

        @part
        async def tabs():
            """Two tabs of one device, and another device: nothing is lost, nothing comes twice, and it is said once."""
            a = await device(before=DEAF + has(ELSA))
            link = await make(a, 'Elsa')
            two = await a.beside()
            b = await device()
            await join(b, link, new='Mamma')
            await b.when(f"'Elsa' in {KNOWN}")
            await start(a, 'dagar')
            await play(a, 1)
            await write(two, 'I andra fliken', 'två=two')
            await quiet(two)
            await write(b, 'På andra enheten', 'tre=three')
            await play(a, 1)
            await leave(a)
            await step(a, two, b, a, two, b)
            for t in (a, two, b):
                same('all of it in every tab', [sorted(await t.js(LISTS)), (await t.js(KNOWN))['Elsa']], [['I andra fliken', 'På andra enheten'], 4])
            same('the tabs have the same store', await a.js('FC.inspect().store'), await two.js('FC.inspect().store'))
            same('one of them has said that there is a list', sorted([await a.ev(SAID), await two.ev(SAID)]), ['', 'Ny lista från familjen: På andra enheten.'])
            # The one tab shares what the other wrote a moment ago, before it has been told of it.
            await a.ev('window.__deaf = true')
            await two.ev(f"(s => {{ s.lists.push({{ id: 'l654321', name: 'Nyss', lang: 'en', words: [['nyss', 'just now']], day: '{day()}' }}); FC.save(); }})(FC.store())")
            await step(a, b)
            same('it goes by what the browser has', ['Nyss' in await t.js(LISTS) for t in (a, two, b)], [True] * 3)
            await a.ev('window.__deaf = false')
            # A test lies in both, and is marked in the one: the press by which the other finds that out does nothing else.
            await a.click('.fc-lang [data-lang=es]')
            await write(a, 'Dos', 'ko=vaca gris=cerdo')
            for press, begun in ((lambda: a.key('Enter'), ''), (lambda: a.click('#fc-quiz-accents button'), ''), (lambda: a.key('Enter'), 'do')):
                await choose(a, 'Dos')
                await a.click('#fc-quiz-btn')
                await a.when("FC.inspect().view === 'quiz'")
                await a.type('uno', '#fc-quiz-0')
                await a.click('#fc-quiz-1')
                await two.click('#fc-resume')
                await two.when("FC.inspect().view === 'quiz'")
                await two.type('dos', '#fc-quiz-1')
                await a.ev('window.__deaf = true')
                if begun:
                    await a.type(begun, '#fc-quiz-1')
                await two.click('#fc-quiz-mark')
                await two.click('#fc-quiz [data-on-click="fc:home"]')
                await press()
                if begun:
                    same('one that something has been written in since stays', [await a.js("[FC.inspect().view, FC.inspect().quiz.typed]"), await a.ev(SAID)], [['quiz', ['uno', 'do']], ''])
                    await leave(a, 'quiz')
                else:
                    same('a test that the other tab has marked is put away, and that is all', [await a.when(SAID), await a.ev('FC.inspect().view')], ['Förhöret är redan gjort.', 'home'])
                await a.ev('window.__deaf = false')
                await quiet(a)
            await a.click('.fc-lang [data-lang=en]')
            # A tab that nobody sees says nothing, for it would be said to nobody.
            await start(a, 'dagar')
            await two.hide()
            for t in (a, two):
                await quiet(t)
            await write(b, 'Medan ingen såg', 'fyra=four')
            await step(b)
            await a.later(121)
            await a.now()
            await two.when(f"{LISTS}.includes('Medan ingen såg')", 'the list, in the other tab too')
            await leave(a)
            same('it is said where somebody is', [await a.when(SAID), await two.ev(SAID)], ['Ny lista från familjen: Medan ingen såg.', ''])
            await clean(a, two, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again, and what is looked at stays."""
            a, b, _ = await two()
            await b.hide()
            await a.later(31)   # nothing has been shared for a while
            await write(a, 'Medan den låg undan', 'natt=night')
            await a.shared('flashcards')
            await b.later(11)
            tile = ".wk-tile[data-set=\"farger\"]"
            await b.ev(f"(e => {{ e.scrollIntoView({{ block: 'center' }}); e.click(); e.focus(); }})(document.querySelector('{tile}'))")
            at = await b.ev(f"document.querySelector('{tile}').getBoundingClientRect().top")
            await b.hide(False)
            await b.when(f"{LISTS}.length === 2", 'the list')
            same('and it is said', await b.when(SAID), 'Ny lista från familjen: Medan den låg undan.')
            same('what was chosen is chosen still, and has the keyboard', await b.js(f"[document.querySelector('{tile}').getAttribute('aria-pressed'), document.activeElement.dataset.set]"), ['true', 'farger'])
            now = await b.ev(f"document.querySelector('{tile}').getBoundingClientRect().top")
            ok('and what is looked at stays where it was, though a tile has come above it', abs(now - at) < 2, [at, now])
            # A code that somebody holds a phone up to, a search and a list of voices are not shut.
            await b.ev("document.getElementById('fc-scroll').scrollTop = 0")
            await choose(b, 'Vecka 51')
            await b.click('[data-on-click="fc:shareList"]')
            await b.when("!!document.querySelector('.fc-share:not([hidden]) svg')")
            await b.type('kat', '#fc-find')
            await b.when("document.querySelectorAll('.fc-found li').length > 0")
            found = await b.js("[document.querySelectorAll('.fc-found li').length, document.getElementById('fc-find').value]")
            await b.ev("window.__option = document.querySelector('#fc-voice option'); 1")
            await write(a, 'Medan den delades', 'dag=day')
            await step(a)
            await b.later(3)
            await b.now()
            await b.when(f"{LISTS}.length === 3")
            same('nor is what somebody has opened or looked for', await b.js("[!!document.querySelector('.fc-share:not([hidden]) svg'), document.querySelectorAll('.fc-found li').length, document.getElementById('fc-find').value, document.activeElement.id, window.__option === document.querySelector('#fc-voice option')]"), [True, *found, 'fc-find', True])
            # A button that asks whether it is meant is not to forget that it has asked, and a field is not to be shut.
            await settings(b)
            await b.click('#fc-rename-btn')
            await b.type('Elsa L', '#fc-called')
            await write(a, 'Under en fråga', 'vad=what')
            await step(a)
            await b.later(3)
            await b.now()
            same('nothing changes while a field waits for a name', [await b.js("[document.getElementById('fc-called').value, document.activeElement.id]"), len(await b.js(LISTS))], [['Elsa L', 'fc-called'], 3])
            await b.key('Enter')
            await step(b)
            await b.when(f"{LISTS}.length === 4", 'it comes when it has got one')
            await write(a, 'Under en fråga till', 'var=where')
            await step(a)
            await b.click('#fc-reset')
            await b.later(3)
            await b.now()
            same('nor while a button asks', [(await b.ev("document.getElementById('fc-reset').textContent"))[:10], len(await b.js(LISTS))], ['Tryck igen', 4])
            await b.when(f"{LISTS}.length === 5", 'it comes when the button has stopped asking')
            # A list that came in a link is offered for as long as it takes, and goes by what there is here by now.
            offered = "['fc-import', 'fc-import-replace'].map(id => !document.getElementById(id).hidden)"
            await b.ev("location.hash = `glosor=${FC_WORDS.encodeShare({ name: 'Vecka 2', lang: 'en', words: [['snö', 'snow']] })}`")
            await b.when("!document.getElementById('fc-import').hidden")
            same('a list from a link is offered', await b.js(offered), [True, False])
            await write(a, 'Vecka 2', 'snö=snow is=ice')
            await step(a)
            await b.later(3)
            await b.now()
            await b.when(f"{LISTS}.length === 6")
            same('it still is, and in place of the one of that name that has come meanwhile', await b.js(offered), [True, True])
            await clean(a, b)

        @part
        async def earlier():
            """A list that was taken away yesterday is brought back: it is no news to whoever does it. So is one that was written today and taken away today."""
            async with House() as other:
                a = await device(at=other, before=has(person('Pappa', {'en|till|x|y': fact()}), lists=[OLD]))
                link = await make(a, 'Pappa')
                b = await device(at=other)
                await join(b, link, new='Elsa')
                await step(a, b)
                other.test(skew=86400000)
                await drop(a, 'Vecka 51')
                await write(a, 'Ny', 'ny=new')
                await step(a, b)
                same('it is gone', await b.js(LISTS), ['Ny'])
                await quiet(a)
                await quiet(b)
                await settings(a)
                await a.click('[data-family] button')
                await a.press('Hämta tillbaka något …')
                await a.when("document.querySelectorAll('.kvf-person').length === 1")
                await a.click('.kvf-person')
                await a.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                await a.shared('flashcards')
                await a.shut()
                same('it is back, and nothing is said of a new list', [await a.js(LISTS), await a.ev(SAID)], [['Vecka 51', 'Ny'], ''])
                await b.now()
                same('on the other device too', await b.js(LISTS), ['Vecka 51', 'Ny'])
                await quiet(b)
                await write(b, 'Läxa', 'sol=sun')
                await step(b, a)
                await quiet(a)
                await drop(a, 'Läxa')
                await step(a, b)
                same('written on the one and taken away on the other', await b.js(LISTS), ['Vecka 51', 'Ny'])
                await quiet(b)
                await settings(b)
                await b.click('[data-family] button')
                await b.press('Hämta tillbaka något …')
                await b.when("document.querySelectorAll('.kvf-person').length === 2")
                await b.click('.kvf-person')
                await b.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                await b.shared('flashcards')
                await b.shut()
                await a.now()
                same('it is back on both', [sorted(await t.js(LISTS)) for t in (a, b)], [['Läxa', 'Ny', 'Vecka 51']] * 2)
                await clean(a, b)

        @part
        async def readable():
            """The section and the dialog in all the looks, and on small windows."""
            spec = importlib.util.spec_from_file_location('ui', os.path.join(HERE, 'test-ui.py'))
            ui = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(ui)
            faint = ui.FAINT.replace("document.querySelector('main')", "document.querySelector('dialog[open]') || document.querySelector('main')")
            ok('what is looked at is the dialog when there is one', faint != ui.FAINT)
            a = await device(w=1100, h=900, before=has(ELSA, lists=[OLD]))
            await a.ev("(e => { e.textContent = '*, *::before, *::after { transition: none !important; }'; document.head.append(e); })(document.createElement('style'))")
            looks = await a.js('CARD_LOOKS.ids')
            same('twenty looks', len(looks), 20)

            async def read(what):
                bad = {}
                for look in [*looks, 'dark']:
                    await a.ev(f"document.documentElement.dataset.look = '{'kvot' if look == 'dark' else look}'; document.documentElement.setAttribute('data-theme', '{'dark' if look == 'dark' else 'light'}')")
                    got = await a.js(faint)
                    if got:
                        bad[look] = got
                await a.ev("document.documentElement.dataset.look = 'kvot'; document.documentElement.setAttribute('data-theme', 'light')")
                same(f'{what}: every word can be read, in every look', bad, {})
            await settings(a)
            await read('the settings')
            await a.click('[data-family] button')
            await a.view('start')
            await read('the first view')
            await a.press('Skapa en familj')
            ok('a phone does not zoom in on the field', await a.ev("parseFloat(getComputedStyle(document.querySelector('.kvf-dialog[open] input')).fontSize) >= 16"))
            await a.type('Pappa')
            await a.press('Skapa')
            await a.view('invite')
            await read('the invitation')
            await a.press('Tillbaka')
            await a.view('family')
            await read('the family')
            for look in ('kvot', 'rymden', 'pixel'):
                for w, h in ((320, 568), (667, 325)):
                    await a.size(w, h, True)
                    await a.ev(f"document.documentElement.dataset.look = '{look}'")
                    box = await a.js("(d => { const r = d.getBoundingClientRect(), b = d.querySelector('.kvf-body'); return [r.left >= 0, r.top >= 0, r.right <= innerWidth, r.bottom <= innerHeight, b.scrollWidth <= b.clientWidth, document.documentElement.scrollWidth <= innerWidth]; })(document.querySelector('.kvf-dialog'))")
                    same(f'{look}, {w} × {h}: the dialog is within the window', box, [True] * 6)
            await a.shut()
            within = "(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('*')].filter(x => x.getClientRects().length).every(x => x.getBoundingClientRect().right <= innerWidth))(document.getElementById('fc-settings'))"
            for look in ('kvot', 'rymden', 'pixel'):
                await a.size(320, 568, True)
                await a.ev(f"document.documentElement.dataset.look = '{look}'; document.querySelector('[data-family]').scrollIntoView({{ block: 'center' }})")
                same(f'{look}: the section fits on the smallest phone', await a.js(within), True)
                await a.shot(f'section-{look}.png')
                await a.click('#fc-reset')
                same(f'{look}: so does the longest question', await a.js(within), True)
                await a.shot(f'question-{look}.png')
                await a.ev("(b => { clearTimeout(b._disarm); b.dataset.armed = ''; b.textContent = b.dataset.before; b.classList.remove('wk-btn-armed'); })(document.getElementById('fc-reset'))")
            for theme in ('light', 'dark'):
                await a.size(900, 760)
                await a.ev(f"document.documentElement.dataset.look = 'kvot'; document.documentElement.setAttribute('data-theme', '{theme}'); document.querySelector('[data-family]').scrollIntoView({{ block: 'center' }})")
                await a.shot(f'section-{theme}.png')
            await clean(a)

        await c.parts(parts, sys.argv[1:])
    c.end()


if __name__ == '__main__':
    asyncio.run(main())
