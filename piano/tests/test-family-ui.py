#!/usr/bin/env python3
"""piano.html on a family's devices, in a real browser: what is done on one of
them is on the others, and nothing is changed under anybody's hands.

    python3 piano/tests/test-family-ui.py              every part, about a minute
    python3 piano/tests/test-family-ui.py editor tabs  only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Nothing is heard. Exit
status is 0 when every check passes.
"""
import asyncio
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House, Tab  # noqa: E402
from page import KEPT, Page, finish, play_in_time, solve, start, walk  # noqa: E402

c = Checks()
ok, same = c.ok, c.same
Tab.state, Tab.fill = Page.state, Page.fill   # what page.py asks of a page

# In Safari's stand-in a page's sound reaches nobody (pylab/tests/silence.js), and
# has not all that this page asks of it: here is the rest, as silent.
SILENT = """for (const what of ['Oscillator', 'Gain', 'DynamicsCompressor', 'BiquadFilter', 'Analyser', 'PeriodicWave']) {
  AudioContext.prototype[`create${what}`] ||= function () {
    const value = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
    return {
      gain: value(), frequency: value(), Q: value(), threshold: value(), ratio: value(), connect: to => to, disconnect() {}, setPeriodicWave() {}, getFloatTimeDomainData() {},
      start() {}, stop(t) { setTimeout(() => this.onended && this.onended(), Math.max(0, (t || 0) - PN_SOUND.context().currentTime) * 1000); },
    };
  };
}
"""
TODAY = time.strftime('%Y-%m-%d')
VIEW = 'PN.inspect().view'
ASKS = "document.getElementById('pn-ask').open"
QUESTION = "['title', 'text'].map(k => document.getElementById('pn-ask-' + k).textContent)"
TOAST = "(e => e.hidden ? '' : e.textContent)(document.getElementById('pn-toast'))"
SONGS = "[...document.querySelectorAll('[data-group=own] [data-song] .pn-song-title')].map(e => e.textContent)"
STATS = "['streak', 'goal', 'stars'].map(k => document.getElementById('pn-stat-' + k).textContent)"
WHO = "document.querySelector('[data-family] p').textContent"
MSG = "document.getElementById('pn-own-msg').textContent"
TEXT = "document.getElementById('pn-own-text').value"


def song(which, title, text='C D E2'):
    return {'id': f'own-{which}', 'title': title, 'text': text, 'time': 4, 'pickup': 0, 'bpm': 90}


def store(*lessons, own=(), **more):
    """Somebody who has done these lessons today."""
    n = 30 * len(lessons)
    return {'v': 1, 'xp': n, 'days': {TODAY: n}, 'streak': {'count': 1, 'last': TODAY, 'best': 1}, 'lessons': {k: {'stars': 3, 'times': 1} for k in lessons}, 'own': list(own), **more}


def has(kept):
    """This is there already when the page is opened for the first time."""
    return f"localStorage.getItem('piano.v1') || localStorage.setItem('piano.v1', {json.dumps(json.dumps(kept))});"


async def kept(t, what):
    """Something of the store, as it is in the browser."""
    return await t.js(f'(s => {what})({KEPT})')


async def settings(t):
    await t.click('[data-on-click="pn:settings"]')
    await t.when("document.getElementById('pn-settings').open")


async def close(t, dialog='settings'):
    await t.click(f'#pn-{dialog} [data-on-click="pn:close"]')
    await t.when(f"!document.getElementById('pn-{dialog}').open")


async def make(t, who, plays=None):
    """A family, made from the settings; who plays here is asked where something has been done."""
    async def said():
        await t.view('plays')
        await t.press(plays)
    await settings(t)
    link = await t.make(who, said if plays else None)
    await t.shut()
    await close(t)
    await even(t)
    return link


async def join(t, link, who=None, new=None, plays=None):
    await t.join(link, who, new)
    if plays:
        await t.view('plays')
        await t.press(plays)
    await t.shut()


async def even(*tabs):
    """All of them in step, when nothing is in anybody's hands."""
    for t in (*tabs, *tabs):
        await t.when('!PN.busy()')
        await t.now()


async def turn(t, who):
    """Somebody else plays here from now on. What the settings, which are open meanwhile, say of the notes then."""
    await settings(t)
    await t.click('[data-family] button')
    await t.view('family')
    await t.press('Byt vem som spelar')
    await t.press(f'Byt till {who}')
    await t.when(f"{WHO}.includes('Här spelar {who}')")
    said = await t.js("[document.querySelector('#pn-settings [name=names]:checked').value, document.querySelector('.pn-hname').textContent]")
    await t.shut()
    await close(t)
    return said


async def go_home(t):
    """From the screen that ends a song or a lesson, or from a song's page."""
    if await t.ev(f"{VIEW} === 'finish'"):
        await t.click('.pn-finish-btns [data-on-click="pn:home"]')
    if await t.ev(f"{VIEW} === 'song'"):
        await t.click('[data-on-click="pn:songBack"]')
    await t.when(f"{VIEW} === 'home'")


async def to_songs(t):
    await go_home(t)
    await t.click('#pn-tab-songs')


async def open_song(t, which):
    await to_songs(t)
    await t.click(f'.pn-song[data-song="own-{which}"]')
    await t.when(f"{VIEW} === 'song'")


async def write(t, text, title=None):
    """A new song written and saved, or without a title the one whose page is open changed."""
    if title:
        await to_songs(t)
        await t.click('.pn-song-new')
        await t.fill('#pn-own-name', title)
    else:
        await t.click('#pn-song-edit')
    await t.fill('#pn-own-text', text)
    await t.click('#pn-own-save')
    await t.when(f"{VIEW} === 'song' && !document.getElementById('pn-own').open")


async def play(t, in_time=False):
    """The song whose page is open, played right to its end."""
    if in_time:
        await t.click('#pn-song-paces label:has([value="100"])')
    await t.click('#pn-song-play')
    await t.when(f"{VIEW} === 'lesson'")
    await solve(t)
    await t.when(f"{VIEW} === 'finish'")


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with House() as house:
        parts = {}

        def device(w=1100, h=800, touch=False, kept=None, before='', **more):
            return house.device('piano.html', w=w, h=h, touch=touch, before=SILENT + (has(kept) if kept else '') + before, **more)

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            screens = "(h => { let all = ''; for (let e = h.nextElementSibling; e; e = e.nextElementSibling) if (!e.hidden) all += [...e.childNodes].filter(x => !x.hidden).map(x => x.textContent).join('') + ' '; return all.replace(/\\s+/g, ' '); })([...document.querySelectorAll('#pn-help h3')].find(e => e.textContent === 'Flera skärmar'))"
            begin = ['Börja om från början?', 'Alla poäng, stjärnor, märken och egna låtar tas bort. Det går inte att ångra.']
            a = await device(server=False, kept=store('u1-cde'), at='#familj=abc')
            b = await device(kept=store('u1-cde'))
            for t, there in ((a, False), (b, True)):
                same('without a family nothing is asked when the page is opened', [await t.dialog(), await t.ev(ASKS)], ['', False])
                same('it is shown where there is a server, and only there', set(await t.js("[...document.querySelectorAll('[data-family-if]')].map(e => !e.hidden)")), {there})
                said = await t.ev(screens)
                ok('what the help says of other screens is true', ('och skickas ingenstans om du inte väljer det. Under' if there else 'och skickas ingenstans. Under') in said and ('Familjen' in said) == there, said)
                await settings(t)
                shown = await t.js("[...document.querySelectorAll('#pn-settings legend')].filter(e => e.getClientRects().length).map(e => e.textContent)")
                same('the section stands before that for grown-ups', shown[-3:], ['Pianot', 'Familjen', 'För vuxna'] if there else ['Dagens mål', 'Pianot', 'För vuxna'])
                same('and the button that is filled is the one that closes', await t.js("[...document.querySelectorAll('#pn-settings .pn-btn-go')].map(e => e.textContent)"), ['Klar'])
                await t.click('[data-on-click="pn:reset"]')
                same('a question before something goes says nothing of other devices', await t.js(QUESTION), begin)
                await t.click('#pn-ask-no')
                await close(t)
                await start(t, 'u1-fg')
                await solve(t)
                await t.ev('history.back()')
                await t.when(ASKS, 'Back in the middle of a lesson asks, whatever is in the address')
                await t.click('#pn-ask-yes')
                await write(t, 'C D E2', 'Visan')
                await play(t)
            await asyncio.sleep(2.6)   # longer than a change waits before it is shared
            for t in (a, b):
                same('nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('and what is kept is what always was', await t.js("Object.keys(JSON.parse(localStorage.getItem('piano.v1'))).sort()"), sorted(await t.js('Object.keys(PN_GAME.blank())')))
            await clean(a, b)
            # One of the family link's files does not come.
            await a.call('Page.addScriptToEvaluateOnNewDocument', {'source': "Object.defineProperty(window, 'FAM_MERGE', { value: undefined });"})
            await a.call('Page.reload')
            await a.when("document.readyState === 'complete' && typeof FAM_MERGE === 'undefined'")
            await start(a, 'u1-fg')
            await finish(a)
            await go_home(a)
            await settings(a)
            await a.click('[data-on-click="pn:reset"]')
            same('a file of the family link that does not come stops nothing else', [await a.js(STATS), await a.js(QUESTION)], [['1', '70/40', '6'], begin])

        @part
        async def together():
            """A parent writes a song on a computer, a child plays it on a tablet, and the parent sees how it went."""
            a = await device(w=1200, h=900)
            link = await make(a, 'Mamma')
            await write(a, 'C D E2', 'Vaggvisa')
            await even(a)
            b = await device(w=820, h=1180, touch=True, kept=store('u1-cde', own=[song('a', 'Visan')], settings={'names': 'b', 'mic': False, 'sound': False}))
            await join(b, link, new='Elsa', plays='Elsa')
            await b.when(f"{SONGS}.length === 2", 'both songs in the list on the tablet')
            same('what the child had done is there still', await b.js(STATS), ['1', '30/40', '3'])
            await even(a, b)
            same('the songs are the family\'s, in one order; what each has done is not', [await kept(a, 's.own.map(x => x.title)'), await kept(b, 's.own.map(x => x.title)'), await kept(a, 's.xp')], [['Vaggvisa', 'Visan']] * 2 + [0])
            await b.click('#pn-tab-songs')
            await b.click('.pn-song:not(.pn-song-new)[data-song^="own-"]')
            await play(b)
            await even(b)
            await a.click('[data-on-click="pn:songBack"]')
            await a.click('#pn-tab-path')
            await a.click('.pn-unit-head')
            same('somebody else plays: the settings and the help are theirs at once', await turn(a, 'Elsa'), ['b', 'B'])
            same('... and their next lesson is seen, whatever the one before had folded', await a.js("(e => [e.dataset.id, e.checkVisibility()])(document.querySelector('.pn-node[data-state=current]'))"), ['u1-fg', True])
            card = f"[...document.querySelectorAll('[data-group=own] [data-song]')].map(e => e.querySelectorAll('.is-on').length)"
            same('the parent looks at what the child has done: the points, the stars, and how the child calls the notes', [await a.js(STATS), await a.js(card), await kept(a, 's.settings.names')], [['1', '40/40', '3'], [3, 0], 'b'])
            await a.shot('elsa-on-the-computer.png')
            same('whether the page may sound is each device\'s own', [await kept(t, 's.settings.sound') for t in (a, b)], [True, False])
            same('and back again', await turn(a, 'Mamma'), ['h', 'H'])
            same('and then goes on with their own', [await a.js(STATS), await a.js(card), await kept(a, 's.settings.names')], [['0', '0/40', '0'], [0, 0], 'h'])
            await clean(a, b)

        @part
        async def both():
            """The same child on two devices that hear nothing of one another."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan')]))
            link = await make(a, 'Elsa', plays='Elsa')
            b = await device(w=390, h=664, touch=True)
            await join(b, link, who='Elsa')
            await b.when(f"JSON.stringify({STATS}) === '[\"1\",\"30/40\",\"3\"]'", 'the phone goes on where the computer was left')
            same('... and the next lesson is open there', await b.ev("document.querySelector('.pn-node[data-id=\"u1-fg\"]').dataset.state"), 'current')
            for t in (a, b):
                await t.offline()
            await open_song(a, 'a')
            await play(a)
            await open_song(b, 'a')
            await play(b)
            await write(a, 'G A', 'På datorn')
            await write(b, 'E F', 'På mobilen')
            for t in (a, b):
                await t.offline(False)
            await even(a, b)
            for t in (a, b):
                same('each time the song was played counts, and both the songs are there', await kept(t, "[s.xp, s.songs['own-a'].times, s.streak.count, s.own.map(x => x.title).sort()]"), [30 + 10 + 10, 2, 1, ['På datorn', 'På mobilen', 'Visan']])
            await b.reload()
            same('also when the page is opened again', await b.js(STATS), ['1', '50/40', '3'])
            await clean(a, b)

        @part
        async def playing():
            """In the middle of a lesson nothing is changed, and nothing on the screen that ends it."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan')]))
            link = await make(a, 'Elsa', plays='Elsa')
            b = await device(w=820, h=1180, touch=True)
            await join(b, link, who='Elsa')
            await b.when(f'{SONGS}.length === 1')
            await start(b, 'u1-cde')
            await solve(b)
            before = await b.state()
            await write(a, 'G A', 'Under tiden')
            await open_song(a, 'a')
            await play(a)
            await even(a)
            await b.later(3)
            await b.when('PN.busy()')
            await b.now()
            now = await b.state()
            same('in a lesson: the same task, and nothing new', [now[k] for k in ('view', 'run', 'ex', 'prompt')] + [len(now['store']['own']), now['store']['xp']], [before[k] for k in ('view', 'run', 'ex', 'prompt')] + [1, 30])
            await finish(b)
            end = await b.ev("document.getElementById('pn-finish').innerText")
            await b.when(f"{KEPT}.own.length === 2", 'the song comes when the lesson is over')
            await b.shared('piano')
            same('the points of both, and the screen that ends the lesson is left alone', [await kept(b, 's.xp'), await b.ev(VIEW), await b.ev("document.getElementById('pn-finish').innerText")], [30 + 10 + 25, 'finish', end])
            await go_home(b)
            same('at home it is all there', [await b.js(STATS), await b.js(SONGS)], [['1', '65/40', '3'], ['Visan', 'Under tiden']])

            # Everything else that is in somebody's hands.
            async def held(what, begin, end):
                await begin()
                await b.later(3)
                was = [await b.ev('PN.busy()'), await kept(b, 's.settings.goal')]
                goal = 20 if was[1] != 20 else 60
                await a.ev(f"(e => {{ e.value = '{goal}'; e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.querySelector('[name=goal]'))")
                await even(a)
                await b.now()
                same(f'{what}: nothing is taken in', [was[0], await kept(b, 's.settings.goal')], [True, was[1]])
                await end()
                await b.when(f"{KEPT}.settings.goal === {goal}", f'it comes after {what}')
            await open_song(b, 'a')
            await b.ev("document.querySelector('#pn-song-paces [value=\"60\"]').click()")
            await b.ev('PN.test.hurry(.05)')   # a song that lasts, however slow the machine is
            await held('a song that is heard', lambda: b.click('#pn-song-listen'), lambda: b.click('#pn-song-listen'))
            await b.ev('PN.test.hurry(1)')

            async def write_on():
                await b.click('#pn-song-edit')
                for _ in range(2):
                    await b.later(200)
                    await b.key('Tab')
            await held('a song that is written, for minutes, with the keyboard', write_on, lambda: close(b, 'own'))
            same('... and the page of the song is left as it was, what was chosen too', await b.js("[PN.inspect().view, PN.inspect().songPage.pace, document.querySelector('#pn-song-paces input:checked').value]"), ['song', '60', '60'])

            async def ask():
                await go_home(b)
                await settings(b)
                await b.click('[data-on-click="pn:reset"]')
            await held('a question', ask, lambda: b.click('#pn-ask-no'))
            x, y = await b.spot('#pn-settings .pn-btn-go')
            mouse = lambda kind: b.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})   # noqa: E731
            await held('a button that is held down', lambda: mouse('mousePressed'), lambda: mouse('mouseReleased'))
            await b.when('!PN.busy()')
            finger = lambda what: b.js(f"(document.body.dispatchEvent(new PointerEvent('{what}', {{ bubbles: true }})), PN.busy())")   # noqa: E731
            same('... nor between the finger\'s lifting and the click that comes of it', await finger('pointerup'), True)
            await finger('pointerdown')
            await finger('pointercancel')
            await b.when('!PN.busy()', 'a finger that has moved the page holds nothing up')
            # A lesson does while it is played, though nobody presses the screen, and not when somebody has walked away from it.
            await b.click('#pn-tab-path')
            await start(b, 'u1-fg')
            for _ in range(2):
                await b.later(200)
                await b.ev('PN.test.hear(60)')
            await b.later(200)
            same('a lesson that is played at the piano for minutes', await b.js('PN.busy()'), True)
            await solve(b)
            before = await b.state()
            await write(a, 'A G', 'Nästa dag')
            await even(a)
            await b.later(301)
            await b.when(f'{KEPT}.own.length === 3', 'after five minutes it comes all the same')
            now = await b.state()
            same('... and the lesson is where it was left', [now[k] for k in ('view', 'run', 'ex', 'prompt')], [before[k] for k in ('view', 'run', 'ex', 'prompt')])
            await finish(b)
            await even(b, a)
            same('... and counts when it is done', [await kept(t, "[s.xp, s.lessons['u1-fg'].times]") for t in (a, b)], [[95, 1]] * 2)
            await clean(a, b)

        @part
        async def editor():
            """What is written is not changed while it is written, and of a song that two have changed both are kept."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan'), song('b', 'En till')]))
            link = await make(a, 'Mamma', plays='Mamma')
            b = await device(w=820, h=1180, touch=True)
            await join(b, link, new='Elsa')
            await b.when(f'{SONGS}.length === 2')
            await open_song(b, 'a')
            await b.click('#pn-song-edit')
            await b.fill('#pn-own-text', 'C D E F')
            await open_song(a, 'a')
            await write(a, 'G G')
            await even(a)
            await b.later(3)
            await b.now()
            same('what is being written stays as it is', [await b.ev(TEXT), await kept(b, 's.own[0].text')], ['C D E F', 'C D E2'])
            await close(b, 'own')
            await b.when("PN.inspect().songPage.notes.length === 2", 'the page of the song shows what the other has made of it')
            await b.click('#pn-song-edit')
            same('what was left is offered, and that the song is another now is said', [await b.ev(TEXT), await b.ev(MSG)], ['C D E F', 'Här är det du inte hann spara. Någon har ändrat låten sedan dess. Sparar du finns båda kvar.'])
            await b.click('#pn-own-save')
            await b.when(f"{TOAST} === 'Någon hade ändrat låten under tiden. Båda finns kvar.'")
            await even(b, a)
            for t in (a, b):
                same('saved, it is there beside the other', sorted(await kept(t, 's.own.map(x => [x.title, x.text])')), [['En till', 'C D E2'], ['Visan', 'C D E F'], ['Visan (2)', 'G G']])
            await b.click('#pn-song-edit')
            same('what has been saved is offered to nobody', [await b.ev(TEXT), await b.ev(MSG)], ['C D E F', '4 toner, 1 takt.'])
            await close(b, 'own')
            # A song that goes while somebody has a draft of it, and one of a new song.
            await open_song(b, 'b')
            await b.click('#pn-song-edit')
            await b.fill('#pn-own-text', 'A A A')
            await close(b, 'own')
            await to_songs(b)
            await b.click('.pn-song-new')
            await b.fill('#pn-own-name', 'Ny')
            await b.fill('#pn-own-text', 'F F')
            await close(b, 'own')
            await open_song(b, 'b')
            await open_song(a, 'b')
            await a.click('#pn-song-edit')
            await a.click('#pn-own-delete')
            same('before a song goes, the question says that it goes everywhere', await a.js(QUESTION), ['Ta bort låten?', 'Det gäller på familjens alla enheter.'])
            await a.click('#pn-ask-yes')
            await even(a)
            await b.when('!PN.busy()')
            await b.now()
            await b.when(f"{VIEW} === 'home' && {TOAST} === 'Låten har tagits bort.'", 'whoever had its page open is told')
            same('... and its place in the list is empty', [t for t in await b.js(SONGS) if t == 'En till'], [])
            for text in ('F F', 'A A A'):
                await to_songs(b)
                await b.click('.pn-song-new')
                same('what was left of the new one is offered, and then what was left of the one that has gone', [await b.ev(TEXT), await b.ev(MSG)], [text, 'Här är det du inte hann spara.'])
                await b.click('#pn-own-save')
                await b.when(f"{VIEW} === 'song'")
            await to_songs(b)
            await b.click('.pn-song-new')
            same('... once', await b.ev(TEXT), '')
            await close(b, 'own')
            await even(b, a)
            ok('... and is one when it is saved', ['En till', 'A A A'] in await kept(a, 's.own.map(x => [x.title, x.text])'), await kept(a, 's.own'))
            # The notes have got other names since a draft was left: what was B is Bb now.
            await b.ev("[...document.querySelectorAll('[data-group=own] [data-song]')].find(e => e.innerText.includes('En till')).click()")
            await b.click('#pn-song-edit')
            await b.fill('#pn-own-text', 'B A H')
            await close(b, 'own')
            await b.ev("document.querySelector('#pn-settings [name=names][value=b]').click()")
            await b.click('#pn-song-edit')
            same('a draft of a song that nobody has changed says nothing of others', await b.ev(MSG), 'Här är det du inte hann spara.')
            await b.click('#pn-own-save')
            same('a draft means what it meant when it was written', await kept(b, "s.own.find(x => x.title === 'En till').text"), 'Bb A B')
            await even(b, a)
            # Both change one song, and hear of it afterwards.
            for t in (a, b):
                await open_song(t, 'a')
                await t.offline()
            await write(a, 'C C')
            await write(b, 'D D')
            for t in (a, b):
                await t.offline(False)
            await even(a, b)
            same('two who have changed it at the same time: both are kept, on both', [sorted(x for x in await kept(t, 's.own.map(x => x.text)') if x in ('C C', 'D D')) for t in (a, b)], [['C C', 'D D']] * 2)
            await clean(a, b)

        @part
        async def removing():
            """To begin from the beginning goes for the child on every device, and leaves what is the family's."""
            a = await device(kept=store('u1-cde', 'u1-fg', own=[song('a', 'Visan'), song('b', 'Bort')], settings={'names': 'b'}, badges={'first': TODAY}))
            link = await make(a, 'Elsa', plays='Elsa')
            b = await device(w=390, h=664, touch=True)
            await join(b, link, who='Elsa')
            await b.when(f"{STATS}[2] === '6'")
            await start(b, 'u1-fg')
            await finish(b)
            await even(b, a)
            # On the phone a song has gone since, and the computer has not heard of it when all begins anew there.
            await b.ev(f"(s => {{ s.own.pop(); localStorage.setItem('piano.v1', JSON.stringify(s)); }})({KEPT})")
            await even(b)
            await settings(a)
            await a.click('[data-on-click="pn:reset"]')
            same('the question says what goes, what stays, and where', await a.js(QUESTION), ['Börja om från början?', 'De egna låtarna är hela familjens och blir kvar, men alla dina poäng, stjärnor och märken tas bort. Det gäller på familjens alla enheter.'])
            await a.click('#pn-ask-yes')
            await even(a, b)
            same('the screen that ended a lesson offers one that is closed again', [await b.ev(VIEW), await b.ev("document.getElementById('pn-next').textContent")], ['finish', 'Nästa lektion'])
            await b.click('#pn-next')
            same('... and leads home', await b.ev(VIEW), 'home')
            for t in (a, b):
                same('the beginning is the beginning on both, and what had gone has not come back', [await t.js(STATS), await kept(t, '[s.xp, s.badges, s.lessons, s.own.map(x => x.title), s.settings.names]')], [['0', '0/40', '0'], [0, {}, {}, ['Visan'], 'b']])
            await b.reload()
            await even(b, a)
            same('... and stays so', [await b.js(STATS), await a.js(STATS)], [['0', '0/40', '0']] * 2)
            # A device that shares no more begins anew by itself, and takes nothing with it when it shares again.
            await start(b, 'u1-cde')
            await finish(b)
            await even(b, a)
            await settings(a)
            await a.click('[data-family] button')
            await a.view('family')
            await a.click('.kvf-dialog .kvf-tick')
            await a.when("!KVOT_FAMILY.on('piano')")
            await a.shut()
            await a.click('[data-on-click="pn:reset"]')
            same('not shared, the question is the one it always was', (await a.js(QUESTION))[1], 'Alla poäng, stjärnor, märken och egna låtar tas bort. Det går inte att ångra.')
            await a.click('#pn-ask-yes')
            await a.when(f"JSON.stringify({STATS}) === '[\"0\",\"0/40\",\"0\"]'")
            same('... and all of it goes', await kept(a, '[s.xp, s.own.length]'), [0, 0])
            await settings(a)
            await a.click('[data-family] button')
            await a.view('family')
            await a.click('.kvf-dialog .kvf-tick')
            await a.when("KVOT_FAMILY.on('piano')")
            await a.shut()
            await close(a)
            await even(a, b)
            for t in (a, b):
                same('shared again, nothing has gone for the others', await kept(t, '[s.xp, Object.keys(s.lessons), s.own.map(x => x.title)]'), [30, ['u1-cde'], ['Visan']])
            await clean(a, b)

        @part
        async def copies():
            """A link and a file bring what is in them to all, take nothing away, and tell nobody whose they were."""
            keep = "window.__file = null; URL.createObjectURL = b => { window.__file = b; return 'data:,'; };"
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan')]), before=keep)
            link = await make(a, 'Elsa', plays='Elsa')
            b = await device()
            await join(b, link, who='Elsa')
            await b.when(f'{SONGS}.length === 1')
            await settings(a)
            await a.ev("HTMLAnchorElement.prototype.click = () => {}")
            await a.click('[data-on-click="pn:copySave"]')
            await a.when('!!window.__file')
            text = await a.ev('window.__file.text()')
            await a.click('[data-on-click="pn:copyLink"]')
            address = await a.when("document.getElementById('pn-share').open && document.getElementById('pn-share-link').value")
            await close(a, 'share')
            await close(a)
            same('neither the file nor the link has a mark', ['ark"' in text, await a.js(f"PN_WRITE.unpack({json.dumps(address.split('#kopia=')[1])}).then(x => Object.keys(x).filter(k => /mark/i.test(k)))")], [False, []])
            d = await device(at='#' + address.split('#')[1], kept=store('u1-fg'))
            await d.click('#pn-ask-yes')
            same('opened somewhere else the two are put together there', await kept(d, "[s.xp, Object.keys(s.lessons).sort(), s.own.length, 'mark' in s || 'ownMark' in s]"), [30, ['u1-cde', 'u1-fg'], 1, False])
            old = json.dumps({**store('u1-hand', own=[song('q', 'Från förr')]), 'xp': 500, 'mark': 'somebody.else', 'ownMark': '.else'})
            await settings(a)
            await a.ev(f"(async () => {{ const i = document.getElementById('pn-copy-file'), d = new DataTransfer(); d.items.add(new File([{json.dumps(old)}], 'x.json', {{ type: 'application/json' }})); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
            await a.click('#pn-ask-yes')
            await a.when(f'{SONGS}.length === 2')
            await even(a, b)
            for t in (a, b):
                same('what is in a file comes to all, beside what there is', await kept(t, "[s.xp, Object.keys(s.lessons).sort(), s.own.map(x => x.title), s.mark.includes('else')]"), [500, ['u1-cde', 'u1-hand'], ['Visan', 'Från förr'], False])
            await clean(a, b, d)

        @part
        async def tabs():
            """Two tabs of one device do not undo one another."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan', 'C D E F // G A G F'), song('b', 'En till', 'C D E F')]))
            link = await make(a, 'Mamma', plays='Mamma')
            two = await a.beside()
            # A lesson that another tab has saved, and nobody has told this one of.
            behind = "(s => { s.lessons['%s'] = { stars: 1, times: 1 }; localStorage.setItem('piano.v1', JSON.stringify(s)); })(JSON.parse(localStorage.getItem('piano.v1')))"
            b = await device()
            await join(b, link, new='Elsa')
            await start(a, 'u1-fg')
            await solve(a)
            await two.ev('PN.test.play(new Float32Array(4800), 48000); 1')    # the microphone is on in the other tab
            await write(two, 'G A', 'I andra fliken')
            await two.ev("for (const s of ['[name=names][value=b]', '[name=sound]']) document.querySelector(s).click()")
            await finish(a)
            await go_home(a)
            await go_home(two)
            await two.when(f"JSON.stringify({STATS}) === '[\"1\",\"60/40\",\"6\"]'", 'the other tab has seen the lesson')
            await two.ev('PN.test.stopMic()')     # what it has heard of the piano is kept
            for t in (a, two):
                same('all of it is in both', [await t.js(STATS), await t.js(SONGS), await kept(t, 's.settings.names'), await t.ev('PN_SOUND.isOn()')], [['1', '60/40', '6'], ['Visan', 'En till', 'I andra fliken'], 'b', False])
            # A song that is changed, or goes, while it is played in time in the other tab.
            for which, change in (('a', lambda: write(two, 'G F E D C D E F')), ('b', None)):
                await open_song(two, which)
                await open_song(a, which)
                if change:
                    await a.click('#pn-song-parts label:has([value="1"])')
                await a.click('#pn-song-paces label:has([value="100"])')
                await a.click('#pn-song-play')
                await a.click('#pn-go')
                await play_in_time(a, skip=(1,))
                if change:
                    await change()
                else:
                    await two.click('#pn-song-edit')
                    await two.click('#pn-own-delete')
                    await two.click('#pn-ask-yes')
                await a.when("PN.inspect().tempo.state !== 'running'")
                await a.click('#pn-go')
                await a.when(f"{VIEW} === 'finish'")
                same('nothing is marked as missed that is not what was played', await kept(a, f"(s.songs['own-{which}'] || {{}}).hard || null"), None)
                await a.click('.pn-finish-btns [data-on-click="pn:again"]')
                if change:
                    same('once more: the song as it is now, which has no second part', [await a.ev(VIEW), await a.js('PN.inspect().ex.midis')], ['lesson', [67, 65, 64, 62, 60, 62, 64, 65]])
                    await a.click('[data-on-click="pn:quit"]')
                else:
                    same('once more, but the song has gone: home, where it is in the list no more', [await a.ev(VIEW), await a.js(SONGS)], ['home', ['Visan', 'I andra fliken']])
            # ... or while it is heard.
            await open_song(two, 'a')
            await two.click('#pn-song-edit')
            await two.fill('#pn-own-text', 'A A A')
            await open_song(a, 'a')
            await a.click('#pn-song-paces label:has([value="60"])')
            await a.ev('PN.test.hurry(.05)')
            await a.click('#pn-song-listen')
            await two.click('#pn-own-save')
            await a.when("PN.store().own[0].text === 'A A A'")
            await asyncio.sleep(1.2)   # longer than the page waits before it looks again whether it may follow
            same('a song that is heard is heard to its end', await a.js('[PN.inspect().songPage.playing, PN.inspect().songPage.notes.length]'), [True, 8])
            await a.click('#pn-song-listen')
            await a.ev('PN.test.hurry(1)')
            await a.when('PN.inspect().songPage.notes.length === 3', 'and then its page is what it is now')
            await even(a, two, b)
            same('the other device has it all', [await b.js(SONGS), await kept(b, 's.xp')], [['Visan', 'I andra fliken'], 0])
            # Somebody else plays here from now on: whoever sat in a lesson in the other tab is not to have it counted as the other's.
            points = await kept(a, 's.xp')
            await go_home(a)
            await a.click('#pn-tab-path')
            await start(a, 'u1-cde')
            await solve(a)
            await a.click('[data-on-click="pn:quit"]')
            await a.when(ASKS)
            await to_songs(two)
            await turn(two, 'Elsa')
            await a.when(f"{VIEW} === 'home' && {STATS}[2] === '0'", 'the other tab goes home, and is Elsa\'s too')
            same('... and asks nothing more of the one before', await a.ev(ASKS), False)
            await turn(two, 'Mamma')
            await even(two, a)
            for t in (a, two):
                await t.when(f"{STATS}[2] === '6'")
                same('and nothing has been lost, nor counted for anybody else', await kept(t, '[s.xp, s.own.length]'), [points, 2])
            await write(b, 'C C', 'Från den andra')
            await even(b)
            await a.when('!PN.busy()')
            await a.ev(behind % 'u1-hand')
            await a.now()
            same('what comes from another device does not undo what another tab has saved', await kept(a, "[!!s.lessons['u1-hand'], s.own.length]"), [True, 3])
            await clean(a, two, b)
            # A tab that lay still in the browser's memory, or behind others.
            d = await device(server=False, kept=store('u1-cde'))
            await d.ev("document.querySelector('.pn-node[data-id=u1-fg]').focus(); 1")
            await d.ev(f"{behind % 'u1-fg'}; dispatchEvent(new PageTransitionEvent('pageshow', {{ persisted: true }}))")
            await d.when(f"{STATS}[2] === '4'", 'brought back by Back, the page shows it')
            same('... and the keyboard is on the same lesson, which is done now', await d.ev('document.activeElement.dataset.id'), 'u1-fg')
            await d.hide()
            await d.ev(behind % 'u1-hand')
            await d.hide(False)
            await d.when(f"{STATS}[2] === '5'", 'looked at again, too')
            await d.ev(behind % 'u1-noak')
            await d.ev("document.querySelector('[name=goal]').value = '20'; document.querySelector('[name=goal]').dispatchEvent(new Event('change', { bubbles: true }))")
            same('and it is not undone by what is chosen here, nor the other way', [await kept(d, '[Object.keys(s.lessons).length, s.settings.goal]'), await d.ev("document.querySelector('[name=goal]').value")], [[4, 20], '20'])
            await d.ev(behind % 'u1-mera')
            await write(d, 'C D', 'Här')
            same('... nor by what is written here', await kept(d, '[Object.keys(s.lessons).length, s.own.length]'), [5, 1])
            await d.ev('PN.test.play(new Float32Array(4800), 48000); 1')
            await d.ev(f"{behind % 'u1-till'}; PN.test.stopMic()")
            same('... nor by what the microphone has heard of the piano', await kept(d, 'Object.keys(s.lessons).length'), 6)
            # A browser that has no room left, for this tab.
            three = await d.beside()
            await d.ev("window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }")
            await write(d, 'C D', 'Ryms inte')
            await write(three, 'E F', 'I den andra')
            await d.click('[data-on-click="pn:songBack"]')
            await d.when(f"{SONGS}.length === 3", 'what could not be saved is still there, beside what the other tab has saved')
            await d.ev('Storage.prototype.setItem = window.__set')
            await write(d, 'G A', 'Ryms igen')
            same('and is saved when there is room', sorted(await kept(d, 's.own.map(x => x.title)')), ['Här', 'I den andra', 'Ryms igen', 'Ryms inte'])
            await clean(three)
            # Somebody else plays here, and more has been saved, before this tab has had the time to look.
            saved = "(more => { const s = Object.assign(JSON.parse(localStorage.getItem('piano.v1')), more); window.__set.call(localStorage, 'piano.v1', JSON.stringify(s)); dispatchEvent(new Event('storage')); })"
            await d.ev(f"{saved}({{ mark: 'mamma.1' }})")
            await go_home(d)
            await d.click('#pn-tab-path')
            await start(d, 'u1-cde')
            await d.ev(f"for (const mark of ['elsa.1', 'elsa.2']) {saved}({{ mark }})")
            await d.when(f"{VIEW} === 'home'", 'the lesson of the one before is over')
            await start(d, 'u1-cde')
            await d.ev(f"{saved}({{ mark: 'elsa.3' }})")
            same('... and that of the next one goes on, whatever comes', await d.ev(f'new Promise(r => setTimeout(() => r({VIEW}), 50))'), 'lesson')
            await d.click('[data-on-click="pn:quit"]')
            await d.ev("Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }")
            await write(d, 'A A', 'Elsas')
            await d.ev(f"{saved}({{ mark: 'mamma.2', own: [] }})")
            await d.when(f"{VIEW} === 'home'")
            same('what could not be saved for the one is not given to the other', await d.js(SONGS), [])

        @part
        async def turned():
            """A tab has slept while another said that somebody else plays here: what is done in it before it has been told is not counted as theirs."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan', 'C D E F'), song('b', 'Bort')], settings={'names': 'h', 'openAll': True}))
            link = await make(a, 'Elsa', plays='Elsa')
            b = await device()
            await join(b, link, new='Bo')
            await b.when(f'{SONGS}.length === 2')
            await write(b, 'G A', 'Bos')
            await go_home(b)
            await b.click('#pn-tab-path')
            await start(b, 'u1-cde')
            await finish(b)
            await go_home(b)
            address = '#kopia=' + await b.ev(f"PN_WRITE.pack({json.dumps(store('u1-hand'))})")
            sent = '#lat=' + await b.ev(f"PN_WRITE.pack({json.dumps(['Ur en länk', 'C D E2', 4, 0, 90])})")
            await even(b, a)
            two = await a.beside()
            SLEEP = """(() => {
              const { getItem: get } = Storage.prototype;
              let was = null;
              window.sleep = () => { was = { ...localStorage }; };
              window.wake = () => { was = null; };
              Storage.prototype.getItem = function (k) { return !was ? get.call(this, k) : k in was ? was[k] : null; };
              addEventListener('storage', e => { if (was) e.stopImmediatePropagation(); }, true);
              for (const what of ['pointerdown', 'keydown']) addEventListener(what, wake, true);
            })();"""
            ALL = "(s => Object.assign(s, { mark: 0, ownMark: 0 }))(JSON.parse(localStorage.getItem('piano.v1')))"

            async def slept(what, begin, end, songs=None, here={}):
                """Begun while Elsa plays, and done when Bo does; songs: what the family's songs are called after it, where it is they that it changes; here: what it makes of the device's own."""
                t = await house.tab(a.ctx, 'piano.html', '', dict(a.how, before=a.how['before'] + SLEEP))
                await begin(t)
                await t.offline()
                hers = await two.js(ALL)
                await t.ev('sleep(); 1')
                await turn(two, 'Bo')
                his = await two.js(ALL)
                for s in (hers, his):
                    s.update(here, settings={**s['settings'], **here.get('settings', {})})
                await end(t)
                await t.when(f"{VIEW} === 'home' && !{ASKS} && {KEPT}.lessons['u1-cde'].times === 1 && !{KEPT}.lessons['u1-hand']", f'{what}: the tab is at home, with what is his')
                same(f'{what}: and nothing is said of it', await t.ev(TOAST), '')
                now = await two.js(ALL)
                if songs is None:
                    same(f'{what}: nothing of it is with what is his', now, his)
                else:
                    same(f'{what}: it is there, and else it is all as it was', [[x['title'] for x in now['own']], {**now, 'own': 0, 'badges': 0}], [songs, {**his, 'own': 0, 'badges': 0}])
                await turn(two, 'Elsa')
                now = await two.js(ALL)
                same(f'{what}: and she has all that was hers', now, {**hers, 'own': now['own']})
                if songs is not None:
                    same('... and the songs', [x['title'] for x in now['own']], songs)
                await clean(t)
                await t.close()

            async def reads(t):
                await walk(t, 'u3-r1', until=lambda ex: ex['type'] == 'name' and ex['from'] == 'staff')

            async def nearly(t):
                await start(t, 'u1-fg')
                while (await t.js('(r => r.count - r.i)(PN.inspect().run)')) > 1:
                    await solve(t)

            async def ends(t):
                """Heard, and the page goes on at once: what was the last of the lesson is counted."""
                await t.ev("(g => { g.ex.midis ? g.ex.midis.forEach(m => PN.test.hear(m)) : PN.test.hear(g.ex.note); wake(); document.getElementById('pn-go').click(); })(PN.inspect())")

            async def in_time(t):
                await open_song(t, 'a')
                await t.click('#pn-song-paces label:has([value="100"])')
                await t.click('#pn-song-play')
                await t.when("PN.inspect().ex.type === 'tempo'")

            async def misses(t):
                await t.click('#pn-go')
                await play_in_time(t, skip=(1,))

            async def asks(t):
                await settings(t)
                await t.click('[data-on-click="pn:reset"]')

            async def listens(t):
                await t.ev("(s => { s.settings.mic = true; Object.assign(s, { tune: 12.34, loudness: { floor: .002, typical: .05 } }); PN.save(); PN.test.play(new Float32Array(4800), 48000); })(PN.store()); 1")

            async def writes(t):
                await to_songs(t)
                await t.click('.pn-song-new')
                await t.fill('#pn-own-name', 'I sista stund')
                await t.fill('#pn-own-text', 'E F G')

            async def removes(t):
                await open_song(t, 'b')
                await t.click('#pn-song-edit')
                await t.click('#pn-own-delete')
            await slept('a note that is read', reads, lambda t: t.ev("(n => { wake(); document.querySelector(`.pn-choice[data-midi=\"${n}\"]`).click(); })(PN.inspect().ex.note)"))
            await slept('the end of a lesson', nearly, ends)
            await slept('a song in time, with a note missed', in_time, misses)
            await slept('how much is to be done in a day', settings, lambda t: t.ev("(e => { wake(); e.value = '60'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name=goal]'))"))
            await slept('the sounds, which are the device\'s', settings, lambda t: t.click('label:has([name=sound])'), here={'settings': {'sound': False}})
            # A page that is not in a lesson stops listening by itself when no sound comes for a while, as here on a machine at work: then it listens again.
            await slept('what the microphone has heard of the piano', listens, lambda t: t.ev("(() => { if (!PN.inspect().mic.on) PN.test.play(new Float32Array(4800), 48000); wake(); document.getElementById('pn-mic').click(); })()"), here={'tune': 12.3, 'settings': {'mic': False}})
            await slept('to begin from the beginning', asks, lambda t: t.click('#pn-ask-yes'))
            await slept('the names of the notes in a song', lambda t: open_song(t, 'a'), lambda t: t.click('label:has(#pn-song-letters)'))
            await slept('what a link brings', lambda t: t.go(address), lambda t: t.click('#pn-ask-yes'))
            await slept('a song that is written', writes, lambda t: t.click('#pn-own-save'), songs=['Visan', 'Bort', 'Bos', 'I sista stund'])
            await slept('a song that is taken away', removes, lambda t: t.click('#pn-ask-yes'), songs=['Visan', 'Bos', 'I sista stund'])
            await slept('a song out of a link', lambda t: t.go(sent), lambda t: t.click('#pn-ask-yes'), songs=['Visan', 'Bos', 'I sista stund', 'Ur en länk'])
            await clean(a, two, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again, and leaves what is looked at where it is."""
            half = 'C D E F | G2 G2 | ' * 12
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan', f'{half}// {half}')]))
            link = await make(a, 'Mamma', plays='Mamma')
            b = await device(w=820, h=700, touch=True)
            await join(b, link, new='Elsa')
            await b.when(f'{SONGS}.length === 1')
            await b.click('#pn-tab-songs')
            new = "document.querySelector('.pn-song-new')"
            await b.ev(f"{new}.scrollIntoView({{ block: 'end' }}); {new}.focus(); 1")
            at = await b.ev(f'{new}.getBoundingClientRect().top')
            await b.hide()
            await a.later(31)   # nothing has been shared for a while
            for n in range(4):
                await write(a, 'C D', f'Ny {n}')
            await a.shared('piano')
            await b.later(11)
            await b.hide(False)
            await b.when(f'{SONGS}.length === 5', 'the songs are on the page')
            now = await b.js(f'[{new}.getBoundingClientRect().top, document.activeElement === {new}]')
            ok('what is looked at stays where it was, though songs have come above it, and has the keyboard still', abs(now[0] - at) < 2 and now[1], [at, now])
            await b.ev("document.querySelector('.pn-content').scrollTop = 20; 1")
            await write(a, 'C D', 'Ny 4')
            await even(a)
            await b.later(3)
            await b.now()
            await b.when(f'{SONGS}.length === 6')
            same('... also when what has the keyboard is out of sight', await b.js(f"[document.querySelector('.pn-content').scrollTop, document.activeElement === {new}]"), [20, True])
            # The page of a song: what has come does not move it, and is there.
            await open_song(b, 'a')
            pace = "document.querySelector('#pn-song-paces [value=ladder]')"
            await b.ev(f"document.querySelector('#pn-song-parts [value=\"1\"]').click(); {pace}.click(); {pace}.focus(); 1")
            await b.when("(e => { const was = e.scrollTop; e.scrollTop = 60; return was === 60; })(document.getElementById('pn-song-sheet'))", 'scrolled, and left so by the page')
            await open_song(a, 'a')
            await write(a, f'{half}// {half}C4')
            await even(a)
            await b.later(3)
            await b.now()
            await b.when('PN.inspect().songPage.notes.length === 73', 'the note that was added is on the page')
            same('the page of a song stays where it was, and so does what was chosen', await b.js(f"(p => [document.getElementById('pn-song-sheet').scrollTop, p.part, p.pace, {pace}.checked, document.activeElement === {pace}])(PN.inspect().songPage)"), [60, '1', 'ladder', True, True])
            # The path. A unit that has been done somewhere else is folded, and the next ones open: b looks at one further down, d at the end of the first.
            d = await device(w=390, h=664, touch=True)
            await join(d, link, who='Elsa')
            await go_home(b)
            await b.click('#pn-tab-path')
            unit = "document.querySelectorAll('.pn-unit-head')"
            await b.ev(f"{unit}[7].click(); {unit}[7].scrollIntoView({{ block: 'center' }}); {unit}[0].focus({{ preventScroll: true }}); 1")
            await d.ev("document.querySelector('.pn-node[data-id=u1-noak2]').scrollIntoView({ block: 'start' }); 1")
            at = [await b.ev(f'{unit}[7].getBoundingClientRect().top'), await d.ev(f'{unit}[1].getBoundingClientRect().top')]
            e = await device(kept=store('u1-cde', 'u1-fg', 'u1-hand', 'u1-noak1', 'u1-noak2'))
            await join(e, link, who='Elsa', plays='Elsa')
            await even(e)
            for t in (b, d):
                await t.later(3)
                await t.now()
                await t.when(f"{STATS}[2] === '15' && {unit}[0].getAttribute('aria-expanded') === 'false'", 'the lessons that were done on the other device')
            now = [await b.ev(f'{unit}[7].getBoundingClientRect().top'), await d.ev(f'{unit}[1].getBoundingClientRect().top')]
            ok('what is looked at on the path stays where it was', all(abs(x - y) < 2 for x, y in zip(at, now)), [at, now])
            same('... with what was unfolded, and what has the keyboard', await b.js(f"[{unit}[7].getAttribute('aria-expanded'), document.activeElement === {unit}[0]]"), ['true', True])
            # The badges: one that has been won says less, and is not as high as before.
            await d.click('#pn-tab-badges')
            ninth = "document.querySelector('.pn-badgegrid').children[8]"
            await d.ev(f'{ninth}.scrollIntoView(); 1')
            at = await d.ev(f'{ninth}.getBoundingClientRect().top')
            await e.ev(f"(s => {{ for (const b of PN_GAME.BADGES.slice(0, 6)) s.badges[b.id] = '{TODAY}'; localStorage.setItem('piano.v1', JSON.stringify(s)); }})({KEPT})")
            await even(e)
            await d.later(3)
            await d.now()
            await d.when("document.querySelectorAll('.pn-badge.is-got').length >= 6", 'the badges that were won on the other device')
            now = await d.ev(f'{ninth}.getBoundingClientRect().top')
            ok('the badge that is looked at stays where it was', abs(now - at) < 2, [at, now])
            await clean(a, b, d, e)

        @part
        async def links():
            """An invitation, or a song, opened in the middle of a lesson; and the browser's Back."""
            a = await device()
            link = await make(a, 'Mamma')
            b = await device(kept=store('u1-cde'))
            await start(b, 'u1-fg')
            await solve(b)
            entries = await b.ev('history.length')
            await b.go('#' + link.split('#')[1])
            await b.view('invited')
            same('the key is not left in the address', await b.ev("location.href.includes('familj')"), False)
            await b.press('Inte nu')
            await b.ev('history.back()')
            await b.when(ASKS, 'Back in the lesson asks')
            same('... whether to leave the lesson, as ever', (await b.js(QUESTION))[0], 'Avsluta?')
            await b.click('#pn-ask-no')
            same('and the lesson goes on', [await b.ev(VIEW), await b.ev('PN.inspect().run.i'), await b.ev('history.length') - entries <= 1], ['lesson', 1, True])
            for what, sent, asks in (('lat', "['Skickad', 'C D E', 4, 0, 90]", 'Lägga till ”Skickad”?'), ('kopia', '{ v: 1, xp: 5 }', 'Föra ihop med kopian?')):
                packed = await b.ev(f'PN_WRITE.pack({sent})')
                await b.go(f'#{what}={packed}')
                await b.when(f"{ASKS} && {QUESTION}[0] === '{asks}'")
                await b.click('#pn-ask-no')
                await (b.ev('history.back()') if what == 'lat' else b.click('[data-on-click="pn:quit"]'))
                await b.when(f"{ASKS} && {QUESTION}[0] === 'Avsluta?'", f'after a link with #{what} too')
                await b.click('#pn-ask-no' if what == 'lat' else '#pn-ask-yes')
            await b.when(f"{VIEW} === 'home' && history.state", 'home, by the page\'s own button, which is a step back too')
            same('... and nothing is asked once more', [await b.ev(ASKS), await b.dialog(), await b.ev('location.hash')], [False, '', ''])
            # Joined in the middle of a lesson: that is finished first.
            await start(b, 'u1-fg')
            await solve(b)
            await join(b, link, new='Elsa', plays='Elsa')
            same('whoever joins in the middle of a lesson is still in it', [await b.ev(VIEW), await b.ev('PN.inspect().run.i')], ['lesson', 1])
            await finish(b)
            await even(b, a)
            await turn(a, 'Elsa')
            same('and it counts', [await a.js(STATS), await b.ev(VIEW)], [['1', '60/40', '6'], 'finish'])
            await clean(a, b)

        @part
        async def persons():
            """Whose is what lies here? Asked once, by the page itself."""
            a = await device(kept=store('u1-cde', own=[song('a', 'Visan')]))
            # The family has been made in another game: this page has not been open since.
            await a.go('', page='family/tests/toy.html')
            link = await a.make('Pappa')
            await a.shut()
            await a.go('')
            await a.view('plays')
            ok('somebody has played here before the family was made: whose it is is asked', 'Vem spelar Pianoskolan här?' in await a.dialog(), await a.dialog())
            await a.shot('whose.png')
            await a.type('Elsa')
            await a.press('Lägg till')
            await a.view('family')
            await a.shut()
            b = await device()
            await join(b, link, who='Pappa')
            await b.when(f'{SONGS}.length === 1')
            same('whoever plays on another device has what is their own, and the songs', [await b.js(STATS), await b.js(SONGS)], [['0', '0/40', '0'], ['Visan']])
            await turn(b, 'Elsa')
            same('Elsa\'s are where Elsa plays', await b.js(STATS), ['1', '30/40', '3'])
            d = await device(kept=store('u1-cde'))
            await d.join(link, 'Pappa')
            await d.view('plays')
            await d.press('Dela inte Pianoskolan härifrån')
            await d.when("!KVOT_FAMILY.on('piano')")
            await d.reload()
            same('a device where it is not to be shared goes on by itself, and is not asked again', [await d.dialog(), await d.js(STATS), await kept(d, "'mark' in s")], ['', ['1', '30/40', '3'], False])
            await clean(a, b, d)

        @part
        async def readable():
            """The section and the dialog, in light and in dark, and on small windows."""
            scan = """(() => {
              const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
              const rgba = css => { g.clearRect(0, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
              const lum = c => { const [r, gg, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * gg + .0722 * b; };
              const box = document.querySelector('.kvf-dialog[open]') || document.querySelector('.pn-family'), fails = [];
              let texts = 0;
              for (const e of [box, ...box.querySelectorAll('*')]) {
                const words = e.matches('input[type=text]') ? e.value : [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim();
                if (!words || !e.checkVisibility() || e.closest('[aria-hidden=true]')) continue;
                let b = e;
                while (rgba(getComputedStyle(b).backgroundColor)[3] < 255) b = b.parentElement;
                const [x, y] = [getComputedStyle(e).color, getComputedStyle(b).backgroundColor].map(s => lum(rgba(s))).sort((p, q) => q - p);
                texts++;
                if ((x + .05) / (y + .05) < 4.5) fails.push(`${words.slice(0, 30)}: ${((x + .05) / (y + .05)).toFixed(2)}`);
              }
              return [texts, fails];
            })()"""
            within = "(e => { const r = e.getBoundingClientRect(), b = e.querySelector('.kvf-body') || e; return [r.left >= 0, r.right <= innerWidth, b.scrollWidth <= b.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth]; })(document.querySelector('.kvf-dialog[open]') || document.querySelector('.pn-family'))"

            async def look(t, name, least):
                # A colour on its way to the other theme's is neither.
                await t.ev("document.head.append(Object.assign(document.createElement('style'), { textContent: '* { transition: none !important; }' })); 1")
                for theme in ('light', 'dark'):
                    await t.ev(f"document.documentElement.setAttribute('data-theme', '{theme}'); if (!document.querySelector('.kvf-dialog[open]')) document.querySelector('.pn-family').scrollIntoView({{ block: 'center' }}); 1")
                    texts, fails = await t.js(scan)
                    ok(f'{name}, {theme}: there is something to read', texts >= least, texts)
                    same(f'{name}, {theme}: all of it can be read', fails, [])
                    await t.shot(f'{name}-{theme}.png')
                same(f'{name}: nothing is wider than the window', await t.js(within), [True] * 4)
            for size, w, h, touch in (('computer', 1100, 800, False), ('phone', 375, 548, True), ('phone on its side', 667, 325, True)):
                t = await device(w=w, h=h, touch=touch)
                await settings(t)
                await look(t, f'{size}, before', 2)
                await t.click('[data-family] button')
                await t.view('start')
                await look(t, f'{size}, start', 5)
                await t.press('Skapa en familj')
                sizes = await t.js("[...document.querySelectorAll('.kvf-dialog input')].map(e => parseFloat(getComputedStyle(e).fontSize))")
                ok(f'{size}: the phone does not enlarge the page for a field', min(sizes) >= 16, sizes)
                await t.type('Mamma')
                await t.press('Skapa')
                await t.view('invite')
                await look(t, f'{size}, invitation', 6)
                await t.shut()
                await look(t, f'{size}, after', 2)
                same(f'{size}: the button is large enough for a finger', await t.ev("document.querySelector('.pn-family button').getBoundingClientRect().height >= 42"), True)
                await clean(t)

        await c.parts(parts, sys.argv[1:])
    c.end()


asyncio.run(main())
