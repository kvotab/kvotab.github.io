#!/usr/bin/env python3
"""bokstaver.html on a family's devices, in a real browser: what is written on
one of them is on the others, nothing changes while somebody writes, and nobody
is gone without a word.

    python3 bokstaver/tests/test-family-ui.py              every part, about half a minute
    python3 bokstaver/tests/test-family-ui.py pencil tabs  only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Exit status is 0 when every
check passes.
"""
import asyncio
import datetime
import functools
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True      # no __pycache__ beside the tests
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House, page_server  # noqa: E402
from driver import PENCIL, STAND_INS  # noqa: E402

PAGE, GAME = 'bokstaver.html', 'bokstaver'
TODAY = (datetime.date.today() - datetime.date(1970, 1, 1)).days
c = Checks()
ok, same = c.ok, c.same

WHO = "BK.inspect().all.writers.map(w => w.who)"
ME = "(w => w ? w.who : '')(BK.inspect().me)"
KEPT = "JSON.parse(localStorage.getItem('bokstaver.v1'))"
STAGE = "!!BK.inspect().stage"
STROKES = "(s => s ? s.pad.cells.reduce((n, q) => n + q.strokes.length, 0) : -1)(BK.inspect().stage)"
READ = "document.querySelectorAll('.bk-meter').length"
CHOICES = "[...document.querySelectorAll('#bk-hello-who button b')].map(e => e.textContent)"
TABLET = dict(w=820, h=1106, touch=True)


def child(who, **more):
    """A writer, as a copy of the page that knows nothing of a family has kept one."""
    return {'id': f'w{who.lower()}', 'who': who, 'left': False, 'slant': False, 'hook': False, 'size': 'mellan', 'sets': ['small'], 'ink': 'bla', 'letters': {}, 'checked': TODAY - 9, 'days': [], 'words': 0, 'runs': [], 'own': [], **more}


def sits(chars, level=3, due=3):
    return {ch: {'level': level, 'due': TODAY + due, 'last': TODAY - 1, 'good': 4, 'bad': 0} for ch in chars}


def has(*children, now=0):
    """These are there already when the page is opened for the first time, and a pencil to write with."""
    kept = {'v': 1, 'writers': children, 'now': children[now]['id'] if children else None}
    return f"localStorage.getItem('bokstaver.v1') || localStorage.setItem('bokstaver.v1', {json.dumps(json.dumps(kept))});" + STAND_INS.replace('FAST', '1', 1)


def of(who, what):
    return f"(w => w && w.{what})(BK.inspect().all.writers.find(w => w.who === {json.dumps(who)}))"


def seen(sel):
    return f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(sel)}))"


def says(sel):
    """What stands there, without what is hidden."""
    return f"(e => {{ const n = e.cloneNode(true); for (const x of n.querySelectorAll('[hidden]')) x.remove(); return n.textContent.replace(/\\s+/g, ' ').trim(); }})(document.querySelector({json.dumps(sel)}))"


def lacking(name):
    """The pages from a server that has not got one of their files."""
    server = page_server()
    usual = server.RequestHandlerClass

    class Lacking(usual.func):
        def do_GET(self):
            return self.send_error(404) if f'/{name}?' in self.path else super().do_GET()
    server.RequestHandlerClass = functools.partial(Lacking, **usual.keywords)
    return server


def scans():
    """The searches for what cannot be read or pressed, from the page's own test."""
    spec = importlib.util.spec_from_file_location('own', os.path.join(HERE, 'test-ui.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# ── What several parts do ────────────────────────────────────────────────────

async def press(t, text, sel='.bk button', index=0):
    """The button that says this. Where buttons have just changed the page lets a press go."""
    await t.when('BK_DOM.settled()')
    await t.click(sel, text, index)


async def tab(t, name):
    await press(t, name, '.bk-tabs button')


async def settings(t):
    if not await t.ev("document.getElementById('bk-settings').open"):
        await t.click('[data-on-click="bk:settings"]')
        await t.when("document.getElementById('bk-settings').open")


async def close(t):
    await t.click('.bk-dialog[open] [data-on-click="bk:close"]')
    await t.when("!document.querySelector('.bk-dialog[open]')")


async def now(t):
    """Brings the device in step at once. A page that has just been scrolled waits for a moment, so its clock goes on that much first."""
    await t.ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))')
    await t.later(2)
    return await t.now()


async def make(t, who):
    await settings(t)
    link = await t.make(who)
    await t.shut()
    await close(t)
    return link


async def join(t, link, **who):
    await t.join(link, **who)
    await t.shared(GAME)
    await t.shut()


async def own_words(t, *words, by='Spara'):
    """The box of one's own words, with these in it."""
    await tab(t, 'Skriv')
    await press(t, 'Egna ord')
    await t.when("document.getElementById('bk-own').open")
    if words:
        await t.ev(f"document.getElementById('bk-own-field').value = {json.dumps(chr(10).join(words))}")
    await press(t, by, '#bk-own button')
    await t.when(f"!document.getElementById('bk-own').open && {STAGE} === {json.dumps(by != 'Spara')}")


async def write(t, word, at=0, how=None):
    """A word on a row, with the pencil."""
    await t.when(f"(s => !!s && !!s.pad.cells[{at}] && s.pad.cells[{at}].text === {json.dumps(word)} && !s.pad.film)(BK.inspect().stage)", f'the row for {word}')
    for run in await t.js(f'__pens({json.dumps(word)}, {at}, {json.dumps(how or {})})'):
        await t.ev(f'{PENCIL}({json.dumps(run)}, true, true)')


async def write_boxes(t, n):
    """The letters that the boxes ask for, one after another."""
    for k in range(n):
        ch = await t.when(f"(s => !!s && !!s.pad.cells[{k}] && !s.pad.film && s.pad.cells.slice(0, {k}).every(q => q.strokes.length) && s.pad.cells[{k}].ch)(BK.inspect().stage)", f'box {k}')
        for run in await t.js(f'__pen({json.dumps(ch)}, {k})'):
            await t.ev(f'{PENCIL}({json.dumps(run)}, true, true)')


async def leave(t):
    """Out of the exercise."""
    await t.click('[data-on-click="bk:quit"]')
    await t.when(f'!{STAGE}')


async def remove(t, who, meanwhile=''):
    """Whoever writes here is taken away. Gives what was asked first; before it is answered another tab does something (another())."""
    await settings(t)
    await press(t, f'Ta bort {who}', '#bk-settings button')
    await t.when("document.getElementById('bk-ask').open")
    asked = await t.ev(says('#bk-ask-text'))
    if meanwhile:
        await t.ev(another(meanwhile))
    await press(t, f'Ta bort {who}', '#bk-ask button')
    await t.when(f"!{WHO}.includes({json.dumps(who)})")
    return asked


def another(change):
    """Another tab has changed the store `all` a moment ago, and this one has not been told as yet."""
    return f"(all => {{ {change}; localStorage.setItem('bokstaver.v1', JSON.stringify(all)); }})({KEPT})"


async def clean(*tabs):
    for t in tabs:
        await t.ev('1')      # (Safari's engine tells of an error with its next answer)
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with House() as house:
        parts = {}

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            shown = "[...document.querySelectorAll('[data-family-if]')].map(e => !e.hidden)"
            a = await house.device(PAGE, server=False, before=has(child('Kim', own=['hund'])), **TABLET)
            b = await house.device(PAGE, before=has(child('Kim', own=['hund'])), **TABLET)
            for t in (a, b):
                await settings(t)
            same('no server: nothing of it is shown', [set(await a.js(shown)), await a.section()], [{False}, ''])
            same('a server: it is in the settings, the help and the box of words', set(await b.js(shown)), {True})
            # (what is said of the page as an app comes when the page has been kept for use without a connection)
            heads = "[...document.querySelectorAll('#bk-settings h3')].filter(e => !e.hidden && e.textContent !== 'Som app').map(e => e.textContent)"
            own = ['Kim', 'Övningarna', 'Bokstävernas form', 'För vuxna']
            same('it stands before what has been done', [await a.js(heads), await b.js(heads)], [[*own, 'Det som är gjort'], [*own, 'Familjen', 'Det som är gjort']])
            about = [await t.ev(says('#bk-help')) for t in (a, b)]
            ok('what is said of where things are kept is true', 'och skickas ingenstans. Mer om det' in about[0] and 'Familjen' not in about[0], about[0][-1900:])
            ok('where there is a server, too', 'och skickas ingenstans om du inte väljer det. Mer om det' in about[1] and 'Under Familjen i Inställningar bjuder' in about[1], about[1][-2600:])
            for t in (a, b):
                await press(t, 'Ta bort Kim', '#bk-settings button')
                await t.when("document.getElementById('bk-ask').open")
                same('a question about removing says nothing of other devices', await t.ev(says('#bk-ask-text')), 'Alla bokstäver, dagar och bläck försvinner. Ångrar du dig finns en kopia under Tidigare dagar.')
                await press(t, 'Behåll', '#bk-ask button')
                await close(t)
                await tab(t, 'Skriv')
                await press(t, 'Egna ord')
                same('words can be put in beforehand', await t.js("[...document.querySelectorAll('#bk-own .bk-dialog-foot button')].filter(e => e.getClientRects().length).map(e => e.textContent)"), ['Spara', 'Börja skriva'])
                await close(t)
                await own_words(t, by='Börja skriva')
                await write(t, 'hund')
                await t.when(READ)
                await leave(t)
            await asyncio.sleep(2.6)   # longer than a change waits before it is shared
            for t in (a, b):
                same('nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('and the store is as it always was', await t.js(f"[Object.keys({KEPT}).sort(), {KEPT}.writers[0].words]"), [['now', 'v', 'writers'], 4])
            await clean(a, b)
            for name in ('family-sync.js', 'family.js', 'bokstaver-family.js'):
                server = lacking(name)
                d = await house.device(PAGE, before=has(child('Kim', own=['hund'])), **TABLET)
                await d.call('Page.navigate', {'url': f'http://127.0.0.1:{server.server_address[1]}/{PAGE}'})
                await d.when(f"location.port === '{server.server_address[1]}' && document.readyState === 'complete' && {ME} === 'Kim'")
                await own_words(d, by='Börja skriva')
                await write(d, 'hund')
                await d.when(READ)
                await leave(d)
                same(f'{name} does not come: the page goes on without it, and says nothing of that', [await d.js(f'{KEPT}.writers[0].words'), await d.ev(seen('.failure-banner')), [e for e in d.errors if 'resource-load' not in e]], [4, False, []])
                server.shutdown()

        @part
        async def together():
            """A parent puts in words by the computer, and a child writes them on the tablet."""
            a = await house.device(PAGE, w=1200, h=900)
            await a.click('#bk-hello-family')
            await a.press('Skapa en familj')
            await a.type('Pappa')
            await a.press('Skapa')
            await a.view('invite')
            link = await a.ev("document.querySelector('.kvf-link').value")
            await a.shut()
            await a.when("document.getElementById('bk-who-field').value === 'Pappa'", 'whoever has said who they are need not say it twice')
            await a.type('Kim', '#bk-who-field')
            await press(a, 'Höger')
            await press(a, 'Kom igång')
            await a.when(f"{ME} === 'Kim'")
            await press(a, 'Hoppa över')
            await own_words(a, 'hund', 'min katt')
            await tab(a, 'I dag')
            await now(a)

            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Kim')
            same('on the tablet Kim is known by the name, and is not asked again', [await b.js(WHO), await b.ev(ME), await b.ev(seen('#bk-today'))], [['Kim'], 'Kim', True])
            await b.shot('tablet.png')
            await own_words(b, by='Börja skriva')
            await write(b, 'hund')
            await b.when(READ)
            await leave(b)
            same('the words are there to write', await b.js(of('Kim', 'own')), ['hund', 'min katt'])
            await now(b)
            await now(a)
            ok('and the parent sees that they have been written', '1 dag med pennan' in await a.ev(says('#bk-today')), await a.ev(says('#bk-today')))
            same('with all the letters', await a.js(of('Kim', 'words')), 4)
            await a.shot('computer.png')

            # Both at the same time: the word of the one and the choice of the other.
            await own_words(b, by='Börja skriva')
            await write(b, 'hund')
            await b.when(READ)
            await own_words(a, 'min katt', 'skolan')
            await settings(a)
            await press(a, 'Lutar lite', '#bk-settings button')
            await close(a)
            await now(a)
            await leave(b)
            await now(b)
            await now(a)
            both = "(w => [w.own, w.words, w.slant])(BK.inspect().me)"
            same('nothing of either is lost, and nothing comes twice', [await a.js(both), await b.js(both)], [[['min katt', 'skolan'], 8, True]] * 2)
            for _ in range(2):
                puts = await house.puts(a)
                for t in (a, b):
                    await now(t)
            same('and then nothing goes to and fro', await house.puts(a), puts)
            await clean(a, b)

        @part
        async def pencil():
            """While somebody writes nothing is changed, and all is kept."""
            a = await house.device(PAGE, before=has(child('Kim', own=['hund'])))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Kim')
            await own_words(b, by='Börja skriva')
            await own_words(a, 'hund', 'katt')
            await now(a)
            await write(b, 'hund')
            await b.when(READ)
            strokes = await b.ev(STROKES)
            same('what is written is kept at once, and not only when it is over', await b.js(f"{KEPT}.writers[0].words"), 4)
            for _ in range(100):
                await now(a)
                if await a.js(of('Kim', 'words')):
                    break
                await asyncio.sleep(.3)
            same('it goes to the others while the pencil is still in the hand', await a.js(of('Kim', 'words')), 4)
            await now(b)
            same('and nothing is changed for that', [await b.ev(STROKES) == strokes, await b.js(of('Kim', 'own'))], [True, ['hund']])
            await leave(b)
            await b.when(f"{of('Kim', 'own')}.length === 2", 'the word that came meanwhile, when it is over')
            await b.shared(GAME)

            # A tablet that was put away in the middle does not wait for ever.
            await own_words(b, by='Börja skriva')
            await own_words(a, 'hund', 'katt', 'bil')
            await now(a)
            await now(b)
            before = await b.js(f"{KEPT}.writers[0].own.length")
            await b.later(121)
            await now(b)
            same('what is new comes when nobody has touched it for two minutes, and the paper stays', [before, await b.js(f"{KEPT}.writers[0].own.length"), await b.ev(STAGE)], [2, 3, True])
            await write(b, 'hund')
            await b.when(READ)
            await leave(b)
            same('and whoever goes on goes on', await b.js(f"[{KEPT}.writers[0].words, {KEPT}.writers[0].own]"), [8, ['hund', 'katt', 'bil']])

            # A box that somebody types in, and a word that comes meanwhile.
            await tab(b, 'Skriv')
            await press(b, 'Egna ord')
            await b.ev("document.getElementById('bk-own-field').value += '\\nmin egen'")
            await own_words(a, 'hund', 'bil', 'fisk')
            await now(a)
            await now(b)
            same('the box stays as it is', await b.ev("document.getElementById('bk-own-field').value"), 'hund\nkatt\nbil\nmin egen')
            await press(b, 'Spara', '#bk-own button')
            await now(b)
            await b.when(f"{of('Kim', 'own')}.includes('fisk')")
            await b.shared(GAME)
            await now(a)
            words = [await t.js(of('Kim', 'own')) for t in (a, b)]
            same('and what both have done is there', [sorted(words[0]), words[0] == words[1]], [['bil', 'fisk', 'hund', 'min egen'], True])
            await press(b, 'Egna ord')
            await b.when("document.getElementById('bk-own').open")
            await own_words(a, *[w for w in words[0] if w != 'bil'], 'gurka')
            await now(a)
            await b.later(121)
            await now(b)
            same('so also when it has been open so long that the word is in the store before it is shut', await b.js(f"[{of('Kim', 'own')}.includes('gurka'), document.getElementById('bk-own-field').value.includes('gurka')]"), [True, False])
            await press(b, 'Spara', '#bk-own button')
            same('it is there afterwards, and what was taken away there does not come back', sorted(await b.js(f'{KEPT}.writers[0].own')), ['fisk', 'gurka', 'hund', 'min egen'])

            # In Min handstil.
            await tab(b, 'Min handstil')
            await b.type('hej', '#bk-mytext')
            await settings(a)
            await press(a, 'Vänster', '#bk-settings button')
            await now(a)
            await now(b)
            same('nor is anything changed while somebody types', [await b.ev("document.getElementById('bk-mytext').value"), await b.ev("document.activeElement.id"), await b.js(of('Kim', 'left'))], ['hej', 'bk-mytext', False])
            await b.ev("document.activeElement.blur()")
            await b.when(f"{of('Kim', 'left')} === true", 'what waited')

            # A clock that is put back is not waited for.
            await tab(b, 'Skriv')
            await press(b, 'Egna ord')
            await b.when("document.getElementById('bk-own').open")
            await b.later(-3600)
            await press(a, 'Höger', '#bk-settings button')
            await now(a)
            await now(b)
            same('nor does it wait for a clock that has been put back', await b.js(of('Kim', 'left')), False)
            await clean(a, b)

        @part
        async def day():
            """The day's practice on the tablet, while the same letter is practised on another device."""
            a = await house.device(PAGE, before=has(child('Kim', sets=['figure'], letters={**sits('023456789', due=9), **sits('17', due=0)}, days=[TODAY - 1])))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Kim')
            await press(b, 'Börja', '#bk-today button')
            same('what is due on the one is due on the other', sorted(await b.js("BK.inspect().stage.pad.cells.map(q => q.ch)")), ['1', '1', '1', '7', '7', '7'])
            await a.ev("(all => { BK_STORE.mark(all.writers[0], '1', 1, 3, BK_STORE.dayOf()); BK.save(); })(BK.latest())")
            await now(a)
            await write_boxes(b, 6)
            await b.when("document.getElementById('bk-say-head').textContent === 'Och ett tal'", 'the number that comes last')
            how = "Object.fromEntries(Object.entries({}.letters).filter(([ch]) => '17'.includes(ch)).map(([ch, q]) => [ch, [q.level, q.due - BK_STORE.dayOf(), q.good, q.bad]]))"
            same('a letter that is finished is kept before the rest is', await b.js(how.replace('{}', f'{KEPT}.writers[0]')), {'1': [4, 8, 7, 0], '7': [4, 8, 7, 0]})
            word = await b.js('BK.inspect().stage.pad.cells[0].text')
            await write(b, word)
            await b.when(READ)
            await press(b, 'Klar', '#bk-acts button')
            await b.when(seen('#bk-done'))
            await now(b)
            same('the card that says how it went stays while something comes', [await b.ev(seen('#bk-done')), 'Klart för i dag!' in await b.ev(says('#bk-done'))], [True, True])
            await now(a)
            both = [await t.js(how.replace('{}', 'BK.inspect().me')) for t in (a, b)]
            same('what went worse brings the letter back sooner, and all that was written is counted', both, [{'1': [1, 1, 8, 2], '7': [4, 8, 7, 0]}] * 2)
            same('and it was one day', await a.js(of('Kim', 'days')), [TODAY - 1, TODAY])
            await press(b, 'Till startsidan', '#bk-done button')
            ok('the first page has it all', '2 dagar med pennan' in await b.ev(says('#bk-today')), await b.ev(says('#bk-today')))
            await clean(a, b)

        @part
        async def choose():
            """A new device, where nobody has said who writes."""
            a = await house.device(PAGE, before=has(child('Kim', letters=sits('co')), child('Lo', left=True), now=1))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, **TABLET)
            same('with nobody there the first page is as it was', [await b.ev(says('#bk-hello-title')), await b.ev(says('#bk-who-label')), await b.js(CHOICES), await b.ev(seen('#bk-hello-away'))], ['Lär handen vägen', 'Vad heter du?', [], False])
            await join(b, link, new='Mamma')
            await b.when(f"{CHOICES}.length === 2", 'those who write already')
            same('it asks who it is, and not for a name alone', [await b.ev(says('#bk-hello-title')), await b.ev(says('#bk-who-label')), await b.js(CHOICES), await b.ev(ME)], ['Vem skriver?', 'Är du någon annan? Vad heter du?', ['Kim', 'Lo'], ''])
            far = await b.ev(says('#bk-hello-who'))
            ok('and how far they have come', '2 bokstäver sitter' in far and 'Inte börjat än' in far, far)
            await b.shot('choose.png')
            await b.click('#bk-hello-who button', index=0)
            await b.when(f"{ME} === 'Kim'")
            ok('one press, and Kim goes on', 'Hej Kim!' in await b.ev(says('#bk-today')), await b.ev(says('#bk-today')))
            await b.reload()
            await now(b)
            await now(a)
            same('that is said for this device alone', [await b.ev(ME), await a.ev(ME)], ['Kim', 'Lo'])

            d = await house.device(PAGE, **TABLET)
            await join(d, link, who='Mamma')
            await d.when(f"{CHOICES}.length === 2")
            await d.type(' kim ', '#bk-who-field')
            await press(d, 'Vänster')
            await press(d, 'Kom igång')
            await d.when(f"{ME} === 'Kim'")
            await now(d)
            await now(a)
            same('whoever types a name that is there is no second one', [await d.js(WHO), await a.js(WHO), await a.js(of('Kim', 'left'))], [['Kim', 'Lo'], ['Kim', 'Lo'], True])

            # Somebody has begun to say who they are, when it turns out that Kim uses the device.
            e = await house.device(PAGE, **TABLET)
            await e.type('Eva', '#bk-who-field')
            await press(e, 'Höger')
            await join(e, link, new='Kim')
            await e.when(f"{CHOICES}.length === 2")
            same('nobody else is chosen for them, and what they have filled in stays', [await e.ev(ME), await e.ev("document.getElementById('bk-who-field').value"), await e.ev("document.getElementById('bk-hello-go').disabled")], ['', 'Eva', False])
            await press(e, 'Kom igång')
            await e.when(f"{ME} === 'Eva'")
            await remove(e, 'Eva')
            await now(e)
            for t in (a, d):
                await now(t)

            # One more is asked for by the one who writes, and meanwhile ten others come. A thirteenth is not taken in to be lost.
            await d.click('[data-on-click="bk:writers"]')
            await press(d, 'En till skrivare', '#bk-writers button')
            await d.type('Trettonde', '#bk-who-field')
            await press(d, 'Höger')
            await a.ev(f"(all => {{ for (let i = 3; i <= 12; i++) all.writers.push(BK_STORE.writer(`Barn ${{i}}`)); BK.save(); }})(BK.latest())")
            await now(a)
            await now(d)
            same('twelve on both', [len(await a.js(WHO)), len(await d.js(WHO))], [12, 12])
            await press(d, 'Kom igång')
            await d.when(f"{seen('#bk-toast')}")
            same('there is no room for a thirteenth, and the page says so', [await d.ev(says('#bk-toast')), len(await d.js(WHO)), await d.ev(ME)], ['Det finns plats för 12 som skriver. Ta bort någon under Inställningar först.', 12, 'Kim'])
            await clean(a, b, d, e)

        @part
        async def gone():
            """Whoever is taken away on one device is not another child on the next."""
            a = await house.device(PAGE, before=has(child('Kim', letters=sits('co'), own=['hund']), child('Lo', own=['hund']), child('Bo')))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Kim')
            same('Kim writes here', await b.ev(ME), 'Kim')
            await tab(b, 'Min handstil')
            await b.click('#bk-mine .bk-alpha-tile')
            await b.when("document.getElementById('bk-look').open")
            await b.later(121)   # one of Kim's letters is looked at, and the tablet left there
            asked = await remove(a, 'Kim')
            same('the question says where it goes', asked, 'Alla bokstäver, dagar och bläck försvinner. Det gäller på familjens alla enheter.')
            await now(a)
            await now(b)
            same('nobody writes in Kim\'s place before it has been said who', [await b.ev(ME), await b.js(f'{KEPT}.now'), await b.js(CHOICES)], ['', '', ['Lo', 'Bo']])
            same('and the page says why', [await b.ev(seen('#bk-hello-away')), await b.ev(says('#bk-hello-away'))], [True, 'Kim är borttagen. Blev det fel går allt att hämta tillbaka under Familjen.'])
            same('what was open about Kim is shut', await b.js("[...document.querySelectorAll('.bk-dialog[open]')].map(d => d.id)"), [])
            same('the name is there to begin again with, and nobody is made of it before that is said', [await b.ev("document.getElementById('bk-who-field').value"), await b.js(f'{KEPT}.writers.map(w => w.who)')], ['Kim', ['Lo', 'Bo']])
            await b.shot('gone.png')
            await b.reload()
            same('it asks still when the page is opened again', [await b.ev(ME), await b.js(CHOICES)], ['', ['Lo', 'Bo']])
            await b.type('', '#bk-who-field')
            await b.click('#bk-hello-family')
            await b.shut()
            await now(b)   # and the page has heard that the dialog is shut
            same('a name that has been taken out of the field stays out', await b.ev("document.getElementById('bk-who-field').value"), '')
            await b.click('#bk-hello-who button', index=0)
            await b.when(f"{ME} === 'Lo'")

            # In the middle of a word.
            await own_words(b, by='Börja skriva')
            await a.when(f"{ME} === 'Lo'")
            await remove(a, 'Lo')
            await now(a)
            await write(b, 'hund')
            await b.when(READ)
            await leave(b)
            await now(b)
            await now(a)
            same('what somebody does is theirs, whatever was done elsewhere meanwhile', [await b.ev(ME), sorted(await b.js(WHO)), sorted(await a.js(WHO)), await a.js(of('Lo', 'words'))], ['Lo', ['Bo', 'Lo'], ['Bo', 'Lo'], 4])

            # A list that was drawn before.
            await b.click('[data-on-click="bk:writers"]')
            await b.when("document.getElementById('bk-writers').open")
            await b.ev(another("all.writers = all.writers.filter(w => w.who !== 'Bo')"))
            await b.click('#bk-writers li button', index=[i for i, w in enumerate(await b.js("[...document.querySelectorAll('#bk-writers li b')].map(e => e.textContent)")) if w == 'Bo'][0])
            await b.when(seen('#bk-toast'))
            same('an old button chooses nobody who is not there', [await b.ev(says('#bk-toast')), await b.ev(ME), await b.js(f'{KEPT}.writers.map(w => w.who)')], ['Bo är borttagen.', 'Lo', ['Lo']])
            await clean(a, b)

        @part
        async def earlier():
            """Whoever was taken away by mistake is brought back, from where the page says that it can be done."""
            async with House() as other:   # where the family's server goes on to the next day
                a = await other.device(PAGE, before=has(child('Kim', letters=sits('co'), own=['hund']), child('Lo'), now=1))
                link = await make(a, 'Pappa')
                b = await other.device(PAGE, before=has(), **TABLET)
                await join(b, link, new='Kim')
                other.test(skew=86400000)
                await a.click('[data-on-click="bk:writers"]')
                await a.click('#bk-writers li button', index=0)
                await a.when(f"{ME} === 'Kim'")
                await remove(a, 'Kim')
                await settings(a)
                await press(a, 'Lutar lite', '#bk-settings button')
                await now(a)
                await now(b)
                same('Kim is gone', [await b.ev(ME), await b.js(CHOICES), await b.ev("document.getElementById('bk-who-field').value")], ['', ['Lo'], 'Kim'])
                await b.click('#bk-hello-family')
                await b.press('Hämta tillbaka något …')
                await b.when("document.querySelectorAll('.kvf-person').length === 1")
                await b.click('.kvf-person')
                await b.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                await b.shared(GAME)
                await b.shut()
                same('and is there again, to be chosen by a press', [await b.js(CHOICES), await b.ev(seen('#bk-hello-away')), await b.ev("document.getElementById('bk-who-field').value")], [['Lo', 'Kim'], False, ''])
                await b.click('#bk-hello-who button', index=1)
                await b.when(f"{ME} === 'Kim'")
                await now(a)
                same('with all that was there, on both, and nothing that was done since has gone for it', [await t.js(f"[{of('Kim', 'own')}, Object.keys({of('Kim', 'letters')}).sort(), {of('Lo', 'slant')}]") for t in (a, b)], [[['hund'], ['c', 'o'], True]] * 2)
                await clean(a, b)

        @part
        async def tabs():
            """Two tabs of one browser, which is in no family."""
            one = await house.device(PAGE, server=False, before=has(child('Kim', own=['hund']), child('Lo')), **TABLET)
            two = await one.beside()
            await one.ev(another("all.writers[0].ink = 'grafit'"))   # a tab that sleeps is not told of it
            await one.hide()
            await one.hide(False)
            await one.when(f"{of('Kim', 'ink')} === 'grafit'", 'what was done while it slept')
            await own_words(one, by='Börja skriva')
            await own_words(two, 'hund', 'katt', by='Börja skriva')
            await leave(two)
            await settings(two)
            await press(two, 'Lutar lite', '#bk-settings button')
            await close(two)
            await write(one, 'hund')
            await one.when(READ)
            kim = f"(w => [w.words, w.own, w.slant])({KEPT}.writers.find(w => w.who === 'Kim'))"
            same('what the one does in the middle of a word is not undone by the other', await one.js(kim), [4, ['hund', 'katt'], True])
            await two.when(f"{of('Kim', 'words')} === 4", 'the other tab to have heard of it')
            await settings(two)
            await press(two, 'Vänster', '#bk-settings button')
            await close(two)
            await leave(one)
            await one.when(f"{of('Kim', 'left')} === true", 'what the other did last, when the exercise is over and nothing more was written')
            await own_words(one, by='Börja skriva')
            await write(one, 'hund')
            await one.when(READ)
            await two.when(f"{of('Kim', 'words')} === 8")
            await remove(two, 'Kim')
            await press(one, 'Nästa', '#bk-acts button')
            await write(one, 'katt')
            await one.when(READ)
            await leave(one)
            same('nor is anybody gone who goes on writing', [await one.js(kim), await one.ev(ME), await two.ev(ME)], [[12, ['hund', 'katt'], True], 'Kim', 'Lo'])
            await two.when(f"{WHO}.includes('Kim')")
            await remove(two, 'Lo', meanwhile="all.writers.find(w => w.who === 'Kim').words = 15")
            await two.when(f"{ME} === 'Kim'")
            same('what is done before a question is answered stays', await two.js(kim), [15, ['hund', 'katt'], True])
            await own_words(one, by='Börja skriva')
            await remove(two, 'Kim')
            await two.type('Kim', '#bk-who-field')
            await press(two, 'Vänster')
            await press(two, 'Kom igång')
            await write(one, 'hund')
            await one.when(READ)
            await leave(one)
            same('nor is anybody there twice who has begun again meanwhile', await one.js(f'{KEPT}.writers.map(w => [w.who, w.words, w.left])'), [['Kim', 4, True]])
            await two.when(f"{of('Kim', 'words')} === 4")
            await remove(two, 'Kim')
            await one.when(seen('#bk-hello'))
            same('with nobody left both are where it begins', [await one.ev(ME), await two.ev(ME), await one.ev(says('#bk-hello-title')), await one.ev(says('#bk-hello-away'))], ['', '', 'Lär handen vägen', 'Kim är borttagen.'])
            await two.type('Kim', '#bk-who-field')
            await press(two, 'Höger')
            await press(two, 'Kom igång')
            await one.when(f"{CHOICES}.length === 1", 'whoever has begun in the other tab')
            await one.type('Kim', '#bk-who-field')
            await press(one, 'Vänster')
            await one.ev(another("all.writers[0].words = 5"))
            await press(one, 'Kom igång')
            await one.when(f"{ME} === 'Kim'")
            same('and is not made once more', await one.js(f'{KEPT}.writers.map(w => [w.who, w.words])'), [['Kim', 5]])
            await clean(one, two)

        @part
        async def copies():
            """A copy of an earlier day (Tidigare dagar), on a device of a family: what was there comes back, and nothing that the others have done goes for it."""
            a = await house.device(PAGE, before=has(child('Kim', letters=sits('co'), own=['hund'], days=[TODAY - 2]), child('Lo', days=[TODAY - 2])))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Lo')
            # The day's copy of yesterday. (The space makes it another text than the day's own, which may have been made meanwhile: the same one is not put aside twice.)
            await b.ev("(async () => { const is = BK_STORE.dayOf; BK_STORE.dayOf = () => is() - 1; try { await BK_SAFE.put(BK.latest(), 'day', JSON.stringify(BK.latest()) + ' '); } finally { BK_STORE.dayOf = is; } })()")
            await remove(a, 'Kim')
            await settings(a)
            await press(a, 'Lutar lite', '#bk-settings button')
            await now(a)
            await now(b)
            same('Kim is gone on both', [await b.js(WHO), await b.js(of('Lo', 'slant'))], [['Lo'], True])
            await settings(b)
            await press(b, 'Tidigare dagar', '#bk-settings button')
            await b.when("document.getElementById('bk-days').open")
            await b.click('#bk-days [aria-label="Hämta tillbaka: I går"]')
            await b.when(f"{WHO}.length === 2", 'what the copy has')
            same('it says what it has done, and there is nothing to undo', await b.ev(says('#bk-toast')), 'Det som fanns i kopian är tillbaka.')
            await now(b)
            await now(a)
            same('Kim is there again on both, and what was done since stays', [await t.js(f"[{WHO}.sort(), {of('Kim', 'own')}, {of('Lo', 'slant')}]") for t in (a, b)], [[['Kim', 'Lo'], ['hund'], True]] * 2)
            await clean(a, b)

        @part
        async def refused():
            """A browser that keeps nothing: a private window, or no room."""
            a = await house.device(PAGE, server=False, before=has(child('Kim', own=['hund'])), **TABLET)
            await a.ev("window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; 1")
            await own_words(a, by='Börja skriva')
            await write(a, 'hund')
            await a.when(READ)
            await leave(a)
            told = await a.ev(says('#bk-notice'))
            ok('it is said that nothing is kept, and goes on being said', 'Det som görs nu sparas inte. Webbläsaren sparar inget här' in told, told)
            same('and the page goes on with what has been done', await a.js(f"[{of('Kim', 'words')}, {KEPT}.writers[0].words]"), [4, 0])
            await a.ev("Storage.prototype.setItem = window.__set; 1")
            await a.ev(another("all.writers[0].own.push('katt'); all.writers.push({ ...all.writers[0], id: 'wlo', who: 'Lo' })") + "; dispatchEvent(new StorageEvent('storage', { key: 'bokstaver.v1' }))")
            same('when another tab has written nothing goes that is only here', await a.js(f"[{WHO}, {of('Kim', 'words')}, {of('Kim', 'own')}]"), [['Kim', 'Lo'], 4, ['hund', 'katt']])
            await settings(a)
            await press(a, 'Lutar lite', '#bk-settings button')
            same('and it is kept as soon as it can be', await a.js(f"(w => [w.words, w.own, w.slant])({KEPT}.writers[0])"), [4, ['hund', 'katt'], True])
            same('and no longer said', await a.ev(seen('#bk-notice')), False)
            await clean(a)

        @part
        async def shares():
            """Two tabs, where the one that shares is not the one that has written."""
            one = await house.device(PAGE, before=has(child('Kim', own=['hund'])), **TABLET)
            link = await make(one, 'Kim')
            two = await one.beside()
            b = await house.device(PAGE)
            await join(b, link, new='Pappa')
            await b.click('#bk-hello-who button')
            await own_words(one, by='Börja skriva')
            await write(one, 'hund')
            await one.when(READ)
            await own_words(b, 'hund', 'katt')
            for t in (b, two, b):
                await now(t)
            same('what has been written in the one is shared by the other', await b.js(of('Kim', 'words')), 4)
            await press(one, 'En gång till', '#bk-acts button')
            await write(one, 'hund', 1)
            await one.when(READ)
            await leave(one)
            for t in (one, b, two, one, b):
                await now(t)
            same('and nothing is lost or counted twice', [await t.js("(w => [w.words, w.own])(BK.latest().writers[0])") for t in (one, two, b)], [[8, ['hund', 'katt']]] * 3)
            await two.ev(another('all.writers[0].words += 50'))
            for t in (two, b):
                await now(t)
            same('nor does it wait to be told of what the browser has', await b.js(of('Kim', 'words')), 58)
            await clean(one, two, b)

        @part
        async def file():
            """A file from another device takes nothing away and makes nobody twice."""
            a = await house.device(PAGE, before=has(child('Kim', letters=sits('co'), days=[TODAY - 2, TODAY - 1], words=40, runs=[[TODAY - 1, 12]], own=['hund'])))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, before=has(), **TABLET)
            await join(b, link, new='Kim')
            await own_words(b, by='Börja skriva')
            await write(b, 'hund')
            await b.when(READ)
            await leave(b)
            text = await b.ev('BK_STORE.toFile(BK.latest())')
            ok('the file does not say that it is shared', 'mark' not in json.loads(text) and json.loads(text)['writers'][0]['id'] != 'wkim', text[:200])
            await now(b)
            await own_words(a, 'hund', 'katt')
            await now(a)
            await settings(a)
            await a.ev(another('all.writers[0].words += 100'))
            await a.ev(f"(async () => {{ const i = document.getElementById('bk-file'), d = new DataTransfer(); d.items.add(new File([{json.dumps(text)}], 'x.json', {{ type: 'application/json' }})); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
            await a.when(f"{seen('#bk-toast')}")
            same('it says what it has read', await a.ev(says('#bk-toast')), 'Inläst: Kim.')
            await now(a)
            await now(b)
            await now(a)
            has_ = "(w => [w.words, w.own, w.days.length, w.runs.length, Object.keys(w.letters).sort().join('')])(BK.inspect().me)"
            same('all there was and all that was in the file, once', [[await t.js(WHO), await t.js(has_)] for t in (a, b)], [[['Kim'], [144, ['hund', 'katt'], 3, 1, 'co']]] * 2)
            await clean(a, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again, and what is looked at stays."""
            a = await house.device(PAGE, before=has(child('Kim', letters=sits('co')), child('Lo')))
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, w=820, h=600, touch=True)
            await join(b, link, new='Kim')
            await tab(b, 'Bokstäver')
            await press(b, 'Stora', '#bk-letters button')
            tile = "document.querySelector('.bk-tile[aria-label^=\"Stora K,\"]')"
            await b.ev(f"{tile}.scrollIntoView({{ block: 'center' }}); {tile}.focus(); 1")
            at = await b.ev(f"{tile}.getBoundingClientRect().top")
            await b.hide()
            await a.later(31)   # nothing has been shared for a while
            await settings(a)
            await press(a, 'Lutar lite', '#bk-settings button')
            await a.shared(GAME)
            await b.later(11)
            old = await b.ev(f"window.__tile = {tile}, 1")
            await b.hide(False)
            await b.when(f"{of('Kim', 'slant')} === true && {tile} !== window.__tile", 'the letters to lean')
            same('the letters that were chosen are there still, and the keyboard is where it was', [old, await b.ev(f"document.activeElement === {tile}"), abs(await b.ev(f"{tile}.getBoundingClientRect().top") - at) < 2], [1, True, True])
            await press(a, 'Raka', '#bk-settings button')
            await now(a)
            moved = "(async e => { e.scrollTop -= 60; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); await KVOT_FAMILY.now(); return BK.inspect().me.slant; })(document.getElementById('bk-content'))"
            same('nothing is drawn anew while the letters are scrolled', await b.js(moved), True)
            await b.when(f"{of('Kim', 'slant')} === false", 'what waited for that')
            # The settings, while somebody looks at them.
            await settings(b)
            await b.ev("(e => { e.scrollIntoView({ block: 'center' }); e.focus(); })(document.querySelector('#bk-settings [aria-label=\"Krokar\"] [aria-checked=true]'))")
            await a.click('#bk-settings .bk-checks input', index=1)
            await now(a)
            await now(b)
            same('a tick that is set on the other device is set', await b.js("[...document.querySelectorAll('#bk-settings .bk-checks input')].map(e => e.checked)"), [True, True, False])
            same('and whoever goes by the keys is where they were', await b.js("[document.activeElement.textContent, document.activeElement.parentElement.getAttribute('aria-label')]"), ['Nej', 'Krokar'])
            await press(b, 'Vänster', '#bk-settings button')
            await close(b)
            await now(b)
            await now(a)
            same('what is chosen in them goes the other way', [await a.js(of('Kim', 'left')), await a.ev("document.querySelector('#bk-settings [aria-label=\"Hand\"] [aria-checked=true]').textContent")], [True, 'Vänster'])
            await clean(a, b)

        @part
        async def readable():
            """What has been added can be read and pressed: by day, by night and on small windows."""
            own = scans()
            a = await house.device(PAGE, before=has(child('Kim'), child('Lo')))
            link = await make(a, 'Pappa')
            for tone in ('light', 'dark'):
                b = await house.device(PAGE, before=f"localStorage.setItem('kvot-theme', '{tone}');", **TABLET)

                async def read(what):
                    same(f'{tone}, {what}: all can be read', await b.js(own.CONTRAST), [])
                    same(f'{tone}, {what}: all has a name, nothing is too small, no id twice', [await b.js(own.NAMELESS), await b.js(own.SMALL_TARGETS), await b.js(own.TWICE)], [[], [], []])
                await read('the first page')
                await settings(b)
                await read('the settings before anybody has written')
                await b.shot(f'before-{tone}.png')
                await close(b)
                await join(b, link, **({'new': 'Mamma'} if tone == 'light' else {'who': 'Mamma'}))
                await b.when(f"{CHOICES}.length === 2")
                await read('who writes')
                await b.shot(f'choose-{tone}.png')
                for w, h in ((390, 664), (320, 568), (667, 331)):
                    await b.size(w, h, True)
                    same(f'{tone}, {w} × {h}: the first page fits', await b.js("(e => [...e.querySelectorAll('button, input, p, h2')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > e.getBoundingClientRect().right).map(x => x.textContent))(document.getElementById('bk-hello'))"), [])
                    await b.shot(f'choose-{tone}-{w}.png')
                await b.click('#bk-hello-who button', index=0)
                await b.when(f"{ME} === 'Kim'")
                await settings(b)
                await b.when("document.querySelector('[data-family]').textContent.includes('Delas med familjen')")
                await read('the settings')
                for w, h in ((390, 664), (320, 568), (820, 1106)):
                    await b.size(w, h, True)
                    await b.ev("document.querySelector('[data-family]').scrollIntoView({ block: 'center' })")
                    same(f'{tone}, {w} × {h}: the section fits', await b.js("(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('*')].every(x => x.getBoundingClientRect().right <= innerWidth))(document.querySelector('[data-family]'))"), True)
                    await b.shot(f'settings-{tone}-{w}.png')
                await close(b)
                await tab(b, 'Skriv')
                await press(b, 'Egna ord')
                await b.when("document.getElementById('bk-own').open")
                await read('the box of words')
                await b.shot(f'words-{tone}.png')
                await clean(b)
            await clean(a)

        await c.parts(parts, sys.argv[1:])
    c.end()


asyncio.run(main())
