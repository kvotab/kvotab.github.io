#!/usr/bin/env python3
"""gronsaker.html on a family's phones, in a real browser: one garden on all of
them, and nothing changes under anybody's thumb.

    python3 gronsaker/tests/test-family-ui.py               every part, about two minutes
    python3 gronsaker/tests/test-family-ui.py story both    only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family link's
own dialog behaves is tried in family/tests/test-ui.py. Exit status is 0 when
every check passes.
"""
import asyncio
import contextlib
import contextvars
import datetime
import functools
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House, page_server  # noqa: E402
from driver import family  # noqa: E402

PAGE, GAME = 'gronsaker.html', 'gronsaker'
c = Checks()
ok, same = c.ok, c.same


class Home(House):
    """A house that shuts its phones behind it: the gardens in them go on moving, and in a browser that was running before the test nobody else shuts them."""

    async def shut(self, contexts=None):
        for t in [t for t in self.tabs.values() if contexts is None or t.ctx in contexts]:
            await t.close()

    async def __aexit__(self, *how):
        with contextlib.suppress(Exception):    # a browser that has gone has none to shut
            await self.shut()
        await super().__aexit__(*how)


def day(n=0):
    """The page's day, so many days from now: it ends at four in the morning."""
    return ((datetime.datetime.now() - datetime.timedelta(hours=4)).date() + datetime.timedelta(days=n)).isoformat()


SORTS = 'gurka tomat morot majs banan apple broccoli blabar'.split()
# Ten days of three sorts for each of three.
WEEKS = {day(-i): {f'm{k + 1}': [SORTS[(i + j + k * (i % 2)) % 8] for j in range(3)] for k in range(3)} for i in range(1, 11)}
OWN = {'id': 'eklotus01', 'name': 'Lotusrot', 'colour': 'vit', 'kind': 'gront'}

KEPT = "JSON.parse(localStorage.getItem('gronsaker.v1'))"
NAMES = 'GR.inspect().all.family.map(m => m.name)'
BEDS = "[...document.querySelectorAll('.gr-plank b')].map(e => e.textContent)"
# What each of them has eaten today, by their names; one of the family's own by its name.
ATE = "(({ all, day }) => all.family.map(m => [m.name, ((all.days[day] || {})[m.id] || []).map(id => (GR_VEG.BY[id] ? id : (GR_STORE.veg(all, id) || {}).name)).sort()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))(GR.inspect())"
POINTS = 'GR_GAME.points(GR.inspect().all)'
HERE_NOW = '(all => all.here.map(id => all.family.find(m => m.id === id).name))(GR.inspect().all)'
QUESTION = "document.getElementById('gr-question').textContent"
GUEST = "(b => [b.hidden ? '' : b.querySelector('p').textContent, [...b.querySelectorAll('button')].map(x => x.textContent.trim())])(document.getElementById('gr-guest'))"
NOBODY = ['', []]
FIELD = "document.getElementById('gr-find').value"
READ = "[...document.querySelectorAll('.gr-read li')].map(e => e.textContent.trim())"
SHOWN = "[...document.querySelectorAll('[data-family-if]')].map(e => !e.hidden)"
TOLD = '(({ all, coming }) => [all.seen.filter(s => s.startsWith("sak:")).map(s => s.slice(4)), coming])(GR.inspect())'
MOST = 'Vem skriver du oftast upp för här?'
# What the first page says of the other phones, and the button that leads to them.
WAY = "[...document.querySelectorAll('.gr-hello-other :is(p, button)')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())"
ELSEWHERE = ['Hämta landet från en annan telefon']
PHONE = dict(w=390, h=664, touch=True)


def ate(**who):
    """The same as ATE gives: ate(Elsa='gurka tomat', Nils='')."""
    return [[name, sorted(sorts.split())] for name, sorts in sorted(who.items())]


def is_open(box):
    return f"document.getElementById('gr-{box}').open"


def seen(sel):
    return f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(sel)}))"


def says(sel):
    """What stands there, without what is hidden."""
    return f"(e => {{ const n = e.cloneNode(true); for (const x of n.querySelectorAll('[hidden]')) x.remove(); return n.textContent.replace(/\\s+/g, ' ').trim(); }})(document.querySelector({json.dumps(sel)}))"


def has(kept, more=''):
    """This garden is there already when the page is opened for the first time."""
    return f"localStorage.getItem('gronsaker.v1') || localStorage.setItem('gronsaker.v1', {json.dumps(json.dumps(kept))});{more}"


# The strip with Ångra goes after seven seconds, and the line with one after ten; here they stay, however slow the computer is.
STAYS = "(later => { window.setTimeout = (f, ms, ...a) => later(f, ms === 7000 || ms === 10000 ? 1e9 : ms, ...a); })(window.setTimeout.bind(window));"
# The last of what is asked before something goes that no press brings back.
COPY = ' Sidan sparar en kopia först, ifall ni ångrar er.'
# All that is in a garden, by the names: it has other ids on each phone.
WHOLE = """(all => { const who = id => all.family.find(m => m.id === id).name, sort = id => GR_STORE.veg(all, id).name;
  return [...all.family.map(m => m.name), ...all.dishes.map(d => `${d.name}: ${d.veg.map(sort).sort()}`), ...Object.entries(all.days).flatMap(([d, x]) => Object.entries(x).flatMap(([w, l]) => l.map(id => `${d} ${who(w)} ${sort(id)}`)))].sort(); })(GR.inspect().all)"""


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

async def soon(t, what, expr, want):
    """What is to come of it: asked for until it is so."""
    try:
        await t.when(f'JSON.stringify({expr}) === JSON.stringify({json.dumps(want)})')
    except TimeoutError:
        pass
    same(what, await t.js(expr), want)


# Where buttons have just changed the page lets a press go. And what has come to the garden is shown when nobody has
# pressed anything for a moment: whoever is on the way to something else waits for that box, and shuts it.
CLEAR = "(thing => { if (thing.open) { thing.close(); return false; } return GR_DOM.settled() && !(GR.inspect().coming.length && !GR.busy() && document.getElementById('gr-given').hidden); })(document.getElementById('gr-new'))"


async def press(t, text=None, sel='.gr button, .gr-dialog[open] button', index=0):
    """The button that says this."""
    await t.when('GR_DOM.settled()' if 'gr-new' in sel else CLEAR)
    await t.click(sel, text, index)


async def veg(t, *ids):
    """One tile after another, where it lies among the usual ones, or in its drawer."""
    for id in ids:
        if not await t.ev(seen(f'.gr-usual .gr-tile[data-veg="{id}"]')):
            drawer = f'.gr-drawer[data-kind="{await t.ev(f"GR_VEG.BY.{id}.kind")}"]'
            if await t.ev(f"document.querySelector({json.dumps(drawer)}).getAttribute('aria-expanded')") == 'false':
                await press(t, None, drawer)
        tile = f':is(.gr-usual, .gr-shelf) .gr-tile[data-veg="{id}"]'
        await t.spot(tile)       # (what is pressed while the page is still on its way there is let go)
        await press(t, None, tile)


async def only(t, who):
    """The next press is for this one alone."""
    await press(t, None, '.gr-bed', (await t.js(NAMES)).index(who))
    await soon(t, f'the next press is for {who}', HERE_NOW, [who])


async def settings(t):
    if not await t.ev(is_open('settings')):
        await press(t, None, '[data-on-click="gr:settings"]')
        await t.when(is_open('settings'))


async def close(t, box='settings'):
    await press(t, None, f'#gr-{box} [data-on-click="gr:close"]')
    await t.when(f'!{is_open(box)}')


async def answer(t, yes, question):
    """The box that asks, and the button that says this."""
    await t.when(is_open('ask'))
    said = await t.ev("document.getElementById('gr-ask-text').textContent")
    same(f'what is asked before ”{yes}”', said, question)
    await press(t, yes, '#gr-ask button')
    await t.when(f"!{is_open('ask')}")


async def drop(t, name, question, yes='Ta bort'):
    """Somebody, or a sort of their own, is taken away in the settings."""
    await press(t, None, f'#gr-settings [aria-label="Ta bort {name}"]')
    await answer(t, yes, question)


async def add(t, name):
    """One more in the family, from the settings."""
    await settings(t)
    await press(t, 'En till i familjen')
    await t.when(is_open('sheet'))
    await t.type(name, '#gr-new-who')
    await press(t, 'Lägg till', '#gr-sheet button')
    await t.when(f'{NAMES}.includes({json.dumps(name)})')


async def now(*tabs):
    """Brings the phones in step at once, one after another. A page waits a moment after a press."""
    for t in tabs:
        await t.when('!GR.link.busy()')
        await t.now()


async def in_hand(t):
    """To this phone it is never two minutes since somebody touched it, however long a computer with too much to do keeps the test waiting: until it is left alone."""
    await t.ev('(idle => { window.__idle = idle; GR_DOM.idle = () => Math.min(idle(), 119000); })(window.__idle || GR_DOM.idle); 1')


async def left_alone(t):
    """Nobody has touched this phone for two minutes."""
    await t.ev('(now => { performance.now = () => now() + 120000; if (window.__idle) GR_DOM.idle = window.__idle; })(performance.now.bind(performance)); 1')


async def make(t, who='Mamma'):
    """A family for the phones, from the settings. Gives the link."""
    await settings(t)
    link = await t.make(who)
    await t.shared(GAME)
    await t.shut()
    await close(t)
    return link


async def join(t, link, who='Pappa', mostly='Alla'):
    """This phone comes in by the link. mostly: what is answered when it asks whom one notes for."""
    await t.join(link, new=who)
    await t.shared(GAME)
    await t.shut()
    if mostly:
        await t.when(f'{GUEST}[0] === {json.dumps(MOST)}')
        await press(t, mostly, '#gr-guest button')
        await t.when("document.getElementById('gr-guest').hidden")


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with Home() as house:
        parts, opened = {}, contextvars.ContextVar('opened')

        def part(f):
            async def run():
                """The part, and then its phones are shut: those that come after would be slower and slower beside them."""
                opened.set([])
                try:
                    await f()
                finally:
                    await house.shut(opened.get())
            parts[f.__name__] = run
            return f

        async def phone(before='', at='', **more):
            # (The page takes two presses on the same vegetable, one right after the other, for a slip.)
            t = await house.device(PAGE, at, before=STAYS + before, calm=.4, **{**PHONE, **more})
            opened.get().append(t.ctx)
            return t

        async def two(kept, who='Pappa', mostly='Alla'):
            """Two phones with one garden: the one it was made on, and one that has come in."""
            a = await phone(has(kept))
            link = await make(a)
            b = await phone()
            await join(b, link, who, mostly)
            return a, b, link

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            kept = family('Mamma', 'Elsa', 'Nils', days=WEEKS, own=[OWN])
            a, b = await phone(has(kept), server=False), await phone(has(kept))
            for t in (a, b):
                await settings(t)
            same('no server: nothing of it is shown', [set(await a.js(SHOWN)), await a.section()], [{False}, ''])
            same('a server: it is in the settings and in the help', set(await b.js(SHOWN)), {True})
            heads = "[...document.querySelectorAll('#gr-settings h3')].filter(e => !e.hidden).map(e => e.textContent)"
            usual = ['Familjen', 'Allergi? Välj vad som ska vara med', 'Ljud och bild', 'Egna sorter', 'Det som sparas']
            same('there it stands before what is kept', [await a.js(heads), await b.js(heads)], [usual, [*usual[:4], 'Flera telefoner', usual[4]]])
            about = [await t.ev(says('#gr-help')) for t in (a, b)]
            ok('what the help says of where things are kept is true', 'webbläsaren, och skickas ingenstans. Talar' in about[0] and 'Flera telefoner' not in about[0], about[0][-900:])
            ok('where there is a server, too', 'och skickas ingenstans om ni inte väljer att dela det mellan era telefoner. Talar' in about[1] and 'Flera telefoner' in about[1], about[1][-900:])
            for t in (a, b):
                ok('the settings say that all of it is here', 'Allt ligger bara i den här webbläsaren.' in await t.ev(says('#gr-settings-body')))
                await drop(t, 'Nils', 'Allt som Nils har ätit försvinner också.' + COPY, 'Avbryt')
                await drop(t, 'Lotusrot', 'Den försvinner också från dagarna då ni har ätit den.' + COPY, 'Avbryt')
                await press(t, 'Börja om')
                await answer(t, 'Avbryt', 'Familjen, alla dagar och allt som står i landet försvinner.' + COPY)
                same('nobody is asked whom a press is for', [await t.js(GUEST), await t.ev("document.querySelectorAll('#gr-mostly').length")], [NOBODY, 0])
                await close(t)
                await veg(t, 'gurka')
                await soon(t, 'what is noted is noted', ATE, ate(Mamma='gurka', Elsa='gurka', Nils='gurka'))
            first = [await phone(server=False), await phone()]
            same('the first page has a way to the other phones only where there can be any', [await t.ev(seen('.gr-hello-other')) for t in first], [False, True])
            for t in (a, b):
                at = await t.ev('performance.now()')
                await t.when(f'performance.now() - {at} > 2600')   # longer than a change waits before it is shared
                same('nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('and what is kept is as it always was', await t.js(f'Object.keys({KEPT}).sort()'), await t.js('Object.keys(GR_STORE.fresh()).sort()'))
            await settings(b)
            await press(b, 'Börja om')
            await answer(b, 'Ta bort allt', 'Familjen, alla dagar och allt som står i landet försvinner.' + COPY)
            await soon(b, 'a garden that is on no other phone has not been emptied on them', WAY, ELSEWHERE)
            await clean(a, b, *first)
            for name in ('family-sync.js', 'family.js', 'gronsaker-family.js'):
                server = lacking(name)
                d = await phone(has(kept))
                await d.call('Page.navigate', {'url': f'http://127.0.0.1:{server.server_address[1]}/{PAGE}'})
                await d.when(f"location.port === '{server.server_address[1]}' && document.readyState === 'complete' && {BEDS}.length === 3")
                await veg(d, 'gurka')
                await soon(d, f'{name} does not come: the page goes on without it', ATE, ate(Mamma='gurka', Elsa='gurka', Nils='gurka'))
                await settings(d)
                await drop(d, 'Nils', 'Allt som Nils har ätit försvinner också.' + COPY)
                await soon(d, 'and so do the settings', BEDS, ['Mamma', 'Elsa'])
                same('and nothing is said of that', [await d.ev(seen('.failure-banner')), [e for e in d.errors if 'resource-load' not in e]], [False, []])
                server.shutdown()

        @part
        async def story():
            """What it is for: the mother has had the garden for weeks, and the father comes in with a phone of his own and notes what he has eaten."""
            a = await phone(has(family('Mamma', 'Elsa', 'Nils', days=WEEKS, own=[OWN])))
            await settings(a)
            await a.ev("document.querySelector('#gr-settings [data-family]').scrollIntoView({ block: 'center' }); 1")
            await a.shot('story-01-her-settings.png')
            link = await a.make('Mamma')
            await a.shot('story-02-the-code.png')
            await a.shared(GAME)
            await a.shut()
            ok('her settings say that it is shared', 'Delas med familjen.' in await a.section(), await a.section())
            await a.when(f"{says('#gr-settings-body')}.includes('Allt ligger i den här webbläsaren, och delas med era andra telefoner.')", 'and so does what is said of where it is kept')
            await a.shot('story-03-shared.png')
            await close(a)
            # He points the camera of his phone at the code.
            b = await phone(at='#' + link.split('#')[1])
            await b.view('invited')
            await b.shot('story-04-invited.png')
            await b.press('Gå med')
            await b.view('who')
            await b.type('Pappa')
            await b.shot('story-05-who.png')
            await b.press('Klar')
            await b.shared(GAME)
            same('the garden is there at once, and no first page', [await b.ev(seen('#gr-hello')), await b.js(BEDS)], [False, ['Mamma', 'Elsa', 'Nils']])
            await b.shot('story-06-in.png')
            await b.shut()
            same('all her weeks, and what they have watered forth', await b.js(f'[Object.keys(GR.inspect().all.days).length, GR.inspect().all.own.map(o => o.name), {POINTS}]'), await a.js(f'[Object.keys(GR.inspect().all.days).length, ["Lotusrot"], {POINTS}]'))
            same('but it is not told of as if it had come just now', await b.js(f"[{TOLD}[1], !!document.querySelector('dialog[open]')]"), [[], False])
            await soon(b, 'he is not in it: that is said, and he is asked', GUEST, ['Pappa är inte med i landet än.', ['Lägg till Pappa', 'Nej tack']])
            await b.shot('story-07-his-garden.png')
            await press(b, 'Lägg till Pappa')
            await b.when(is_open('sheet'))
            same('his name is there already', await b.ev("document.getElementById('gr-new-who').value"), 'Pappa')
            await b.shot('story-08-adds-himself.png')
            await press(b, 'Lägg till', '#gr-sheet button')
            await soon(b, 'he has a bed', BEDS, ['Mamma', 'Elsa', 'Nils', 'Pappa'])
            await soon(b, 'then it is asked whom he notes for', GUEST, [MOST, ['Pappa', 'Alla']])
            await b.shot('story-09-whom.png')
            await press(b, 'Pappa', '#gr-guest button')
            await soon(b, 'and never again', GUEST, NOBODY)
            await soon(b, 'the page asks about him', QUESTION, 'Vad har Pappa ätit i dag?')
            await b.later(31)   # nothing has been shared for a while
            await veg(b, 'gurka')
            await soon(b, 'a press on his phone is for him alone', ATE, ate(Mamma='', Elsa='', Nils='', Pappa='gurka'))
            await b.shot('story-10-a-cucumber.png')
            await b.shared(GAME)
            # She takes up her phone again.
            await a.hide()
            await a.later(11)
            await a.hide(False)
            await soon(a, 'she sees him in the garden', BEDS, ['Mamma', 'Elsa', 'Nils', 'Pappa'])
            await soon(a, 'and what he has eaten', ATE, ate(Mamma='', Elsa='', Nils='', Pappa='gurka'))
            same('and is asked nothing', await a.js(GUEST), NOBODY)
            await a.shot('story-11-hers.png')
            await veg(a, 'tomat')
            await soon(a, 'a press on hers is for all of them, as it always was', ATE, ate(Mamma='tomat', Elsa='tomat', Nils='tomat', Pappa='gurka tomat'))
            await now(a, b)
            await soon(b, 'he sees that', ATE, ate(Mamma='tomat', Elsa='tomat', Nils='tomat', Pappa='gurka tomat'))
            await veg(b, 'morot')
            await soon(b, 'and his next press is still for him', ATE, ate(Mamma='tomat', Elsa='tomat', Nils='tomat', Pappa='gurka morot tomat'))
            await now(b, a)
            same('it has the same water on both', await a.ev(POINTS), await b.ev(POINTS))
            n = await house.puts(a)
            for t in (a, b, a, b):
                await t.hide()
                await t.later(120)
                await t.hide(False)
                await now(t)
            same('two phones that are only looked at come to rest', await house.puts(a), n)
            await clean(a, b)

        @part
        async def both():
            """Two note at the same time for the same child, before either has heard of the other."""
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            order = "(({ all, day }) => all.days[day][all.family.find(m => m.name === 'Elsa').id])(GR.inspect())"
            await only(a, 'Elsa')
            await only(b, 'Elsa')
            await b.offline()            # (or a slow computer lets one hear of the other before it has noted anything)
            await veg(a, 'gurka', 'morot')
            await veg(b, 'gurka', 'majs')
            await b.offline(False)
            await now(a, b, a)
            for t in (a, b):
                await soon(t, 'all of it is there, and the cucumber once', ATE, ate(Mamma='', Pappa='', Elsa='gurka majs morot'))
            same('what was here keeps its place, and what has come is last', [await a.js(order), await b.js(order)], [['gurka', 'morot', 'majs'], ['gurka', 'majs', 'morot']])
            same('and it grows as much on both', [await a.ev(POINTS), await a.ev("document.querySelectorAll('.gr-plant').length")], [await b.ev(POINTS), 3])
            await press(b, 'Ångra', '.gr-given button')
            await now(b, a)
            for t in (a, b):
                await soon(t, 'Ångra takes back that one, and nothing of the other\'s', ATE, ate(Mamma='', Pappa='', Elsa='gurka morot'))
            await veg(a, 'gurka')
            await now(a, b)
            await soon(b, 'what both had noted is taken back by one of them', ATE, ate(Mamma='', Pappa='', Elsa='morot'))
            same('whoever is chosen is chosen on that phone', [await a.js(HERE_NOW), await b.js(HERE_NOW)], [['Elsa'], ['Elsa']])
            same('the browser keeps what has come', await b.js(f'{KEPT}.days[GR.inspect().day]'), await b.js('GR.inspect().all.days[GR.inspect().day]'))
            await clean(a, b)

        @part
        async def things():
            """What has come to the garden is told once on each phone, wherever it was noted."""
            new = f"[{is_open('new')}, document.getElementById('gr-new-title') ? document.getElementById('gr-new-title').textContent : '']"

            async def told(t, what, name):
                await t.ev('GR_BARS.hide(); 1')       # it waits until the strip has gone
                await soon(t, what, new, [True, name])

            async def shut(t):
                await press(t, 'Titta i landet', '#gr-new button')
            a, b, _ = await two(family('Mamma', 'Pappa', days={day(-1): {'m1': ['gurka', 'tomat', 'morot']}}, seen=['valj', 'sak']))
            same('six drops: nothing has come', [await a.ev(POINTS), await a.js(TOLD), await b.js(TOLD)], [6, [[], []], [[], []]])
            await veg(a, 'majs')
            await veg(b, 'broccoli')
            await now(a, b, a)
            for t in (a, b):
                await told(t, 'what the two have reached together is told on both', 'Vattenkannan')
            await a.shot('things.png')
            for t in (a, b):
                await shut(t)
                await soon(t, 'and then it has been told', f"[{is_open('new')}, ...{TOLD}]", [False, ['vattenkanna'], []])
                await t.reload()
                same('for good', await t.js(TOLD), [['vattenkanna'], []])
            await a.type('Alla åt äpple, banan, blåbär, ärtor, päron, lök, fänkål och spenat', '#gr-find')
            await press(a, 'Skriv upp 8 sorter')
            await told(a, 'what one has reached alone is told there', 'Fjärilarna')
            await now(a, b)
            await told(b, 'and on the other, too', 'Fjärilarna')
            for t in (a, b):
                await shut(t)
            # A phone that has lain in a drawer for weeks.
            await a.ev(f"GR.app.change(() => {{ for (let i = 2; i < 16; i++) for (const {{ id }} of GR_VEG.VEG.slice(5 * i, 5 * i + 5)) GR_STORE.put(GR.app.all, GR_STORE.plus('{day()}', -i), GR.app.all.family[0].id, id); }}); 1")
            come = await a.js(f'GR_GAME.things({POINTS}).map(t => [t.id, t.name])')
            ok('four things or more have come meanwhile', len(come) >= 6, come)
            await now(a, b)
            for _, name in come[-3:]:
                await told(b, 'of many at once the last three are told, one after another', name)
                await shut(b)
            await soon(b, 'and then no more', f"[{is_open('new')}, ...{TOLD}]", [False, [i for i, _ in come], []])
            # A garden of one's own, and the very first that is noted in it.
            d = await phone()
            await d.type('Kim', '#gr-who-0')
            await press(d, 'Börja odla')
            await d.when(seen('#gr-find'))
            await d.type('gurka, tomat, morot, majs och banan', '#gr-find')
            await press(d, 'Skriv upp 5 sorter')
            await told(d, 'what the first notes of all bring is told, too', 'Vattenkannan')
            await clean(a, b, d)

        @part
        async def hands():
            """What comes while somebody is in the middle of something waits, and is there when they are done."""
            a, b, link = await two(family('Mamma', 'Pappa', 'Elsa', 'Nils', days=WEEKS))
            await in_hand(b)
            unknown = "[...document.querySelectorAll('.gr-unknown')].map(e => [e.querySelector('p').textContent, [...e.querySelectorAll('button')].map(b => b.textContent.trim())])"
            who = ['Mamma', 'Pappa', 'Elsa', 'Nils']
            # A sentence.
            text = 'Elsa åt morot, farfar åt broccoli, Johan åt majs'
            await b.type(text, '#gr-find')
            await soon(b, 'two in it are not known here', unknown, [['Vem är ”farfar”?', [*who, 'Någon annan']], ['Ingen i familjen heter ”Johan”. Vem menar du?', [*who, 'Någon annan']]])
            await add(a, 'Farfar')
            await drop(a, 'Nils', 'Allt som Nils har ätit försvinner också. Det gäller på familjens alla enheter.' + COPY)
            await close(a)
            await now(a)
            await b.now()
            same('in the middle of a sentence nothing changes', [await b.js(NAMES), await b.ev(FIELD), await b.js(READ)], [who, text, ['MorotElsa']])
            await left_alone(b)
            await now(b)
            await soon(b, 'when it has been left lying the garden follows', NAMES, ['Mamma', 'Pappa', 'Elsa', 'Farfar'])
            same('what was written stands there, and is read anew', [await b.ev(FIELD), await b.js(READ)], [text, ['MorotElsa', 'BroccoliFarfar']])
            await in_hand(b)
            same('and is asked about with those who are there now', await b.js(unknown), [['Ingen i familjen heter ”Johan”. Vem menar du?', ['Mamma', 'Pappa', 'Elsa', 'Farfar', 'Någon annan']]])
            await press(b, 'Någon annan', '.gr-unknown button')
            await press(b, 'Skriv upp 2 sorter')
            await now(b, a)
            await soon(a, 'it is noted for them', ATE, ate(Mamma='', Pappa='', Elsa='morot', Farfar='broccoli'))
            # A dish.
            await press(b, None, '.gr-chips [data-k^="dish-"]')
            await b.when(is_open('sheet'))
            tiles = await b.js("[...document.querySelectorAll('#gr-sheet .gr-tile.is-on')].map(t => t.dataset.veg)")
            await only(a, 'Mamma')
            await veg(a, 'gurka')
            await now(a)
            await b.now()
            same('nor in the middle of a dish', [await b.ev(is_open('sheet')), await b.js(ATE)], [True, ate(Mamma='', Pappa='', Elsa='morot', Farfar='broccoli')])
            await press(b, None, '#gr-sheet .gr-btn-go')
            await now(b, a)
            dish = ' '.join(tiles)
            want = ate(Mamma=' '.join({'gurka', *tiles}), Pappa=dish, Elsa=' '.join({'morot', *tiles}), Farfar=' '.join({'broccoli', *tiles}))
            for t in (a, b):
                await soon(t, 'then both are there', ATE, want)
            # A name.
            await settings(b)
            field = "document.querySelector('#gr-settings .gr-member:nth-child(3) input')"
            await b.type('Elsa-Ma', '#gr-settings .gr-member:nth-child(3) input')
            await add(a, 'Mormor')
            await close(a)
            await now(a)
            await b.now()
            same('nor while somebody writes a name', [await b.js(NAMES), await b.ev(f'{field} === document.activeElement && {field}.value')], [['Mamma', 'Pappa', 'Elsa', 'Farfar'], 'Elsa-Ma'])
            await b.key('Enter')
            await now(b, a)
            for t in (a, b):
                await soon(t, 'then both are there, too', NAMES, ['Mamma', 'Pappa', 'Elsa-Ma', 'Farfar', 'Mormor'])
            same('in the settings that are open as well', await b.js("[...document.querySelectorAll('#gr-settings .gr-member input')].map(e => e.value)"), ['Mamma', 'Pappa', 'Elsa-Ma', 'Farfar', 'Mormor'])
            await close(b)
            # A finger that is down.
            x, y = await b.spot('.gr-usual .gr-tile[data-veg="tomat"]')
            await add(a, 'Bo')
            await close(a)
            await now(a)
            await b.when('GR_DOM.settled()')
            await b.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await b.when('GR_DOM.idle() > 1600')
            await b.now()
            same('nor while a finger is down', await b.js(NAMES), ['Mamma', 'Pappa', 'Elsa-Ma', 'Farfar', 'Mormor'])
            await b.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await soon(b, 'and it presses what lies under it', "(({ all, day }) => all.family.map(m => GR_STORE.has(all, day, m.id, 'tomat')))(GR.inspect())", [True] * 5)
            await now(b)
            await soon(b, 'then it comes', NAMES, ['Mamma', 'Pappa', 'Elsa-Ma', 'Farfar', 'Mormor', 'Bo'])
            # At a computer a field has the focus still after Enter, but nobody is writing in it any longer.
            d = await phone(w=1180, h=760, touch=False)
            await join(d, link)
            await in_hand(d)
            await settings(d)
            await d.type('Elsa', '#gr-settings .gr-member:nth-child(3) input')
            await settings(a)
            await drop(a, 'Bo', 'Allt som Bo har ätit försvinner också. Det gäller på familjens alla enheter.' + COPY)
            await close(a)
            await now(a)
            await d.now()
            same('a name at a computer: nothing changes under it', await d.js(NAMES), ['Mamma', 'Pappa', 'Elsa-Ma', 'Farfar', 'Mormor', 'Bo'])
            await d.key('Enter')
            await now(d, a)
            for t in (a, d):
                await soon(t, 'with Enter both are there', NAMES, ['Mamma', 'Pappa', 'Elsa', 'Farfar', 'Mormor'])
            await soon(d, 'and in the settings, where the cursor has stayed', "[[...document.querySelectorAll('#gr-settings .gr-member input')].map(e => e.value), document.activeElement.value]", [['Mamma', 'Pappa', 'Elsa', 'Farfar', 'Mormor'], 'Elsa'])
            await clean(a, b, d)

        @part
        async def still():
            """What one looks at stays where it is on the screen, and a box that is open goes on from what has come."""
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            # (Chrome holds on to what one looks at by itself, and Safari does not: the page is to do it.)
            await b.ev("document.getElementById('gr-content').style.overflowAnchor = 'none'; document.querySelector('.gr-chest').scrollIntoView({ block: 'center' }); 1")
            at = "document.querySelector('.gr-chest').getBoundingClientRect().top"
            await b.when(f"(async () => {{ const t = {at}; for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(r)); return t === {at}; }})()")
            before, high = await b.ev(at), await b.ev("document.getElementById('gr-scene').offsetHeight")
            for name in ('Farfar', 'Mormor', 'Bo', 'Ida', 'Olle'):
                await add(a, name)
            await close(a)
            await now(a, b)
            await soon(b, 'eight in the garden', f'{NAMES}.length', 8)
            after = await b.ev(at)
            ok('the drawers stay where they were', abs(after - before) < 2, [before, after, high, await b.ev("document.getElementById('gr-scene').offsetHeight")])
            await b.ev("GR.app.packet('gurka'); 1")
            await b.when(is_open('packet'))
            await only(a, 'Mamma')
            grown = "document.querySelector('.gr-grown p').textContent"
            was = await b.ev(grown)
            await veg(a, 'gurka')
            await now(a, b)
            await b.when(f'{grown} !== {json.dumps(was)}', 'a packet that is open tells of one day more')
            ok('and stays open', await b.ev(is_open('packet')))
            await press(b, None, '#gr-packet [aria-label="Stäng"]')
            await b.when(f"!{is_open('packet')}")
            # A square of the week's card is looked at here, and swapped there.
            week = 'GR_STORE.week(GR_STORE.today()).key'
            n = await b.ev(f"GR_GAME.card(GR.inspect().all, {week}).cells.findIndex(x => !x.by && x.key.startsWith('v:'))")
            square = f'GR.inspect().all.cards[{week}][{n}]'
            for t in (b, a):
                await press(t, 'Lek', '.gr-tabs button')
                await press(t, None, f'#gr-play [data-at="{n}"]')
                await t.when(is_open('packet'))
            was = await a.ev(square)
            await press(a, 'Byt ruta', '#gr-packet button')
            other = await a.ev(square)
            ok('a square is swapped', other != was, [was, other])
            await now(a, b)
            await soon(b, 'on the other phone too', square, other)
            await press(b, 'Byt ruta', '#gr-packet button')
            await b.when(f"!{is_open('packet')}")
            same('and not once more by whoever was looking at the one before', await b.ev(square), other)
            # What they eat most lies in front: other sorts may lie there from one moment to the next.
            front = "[...document.querySelectorAll('.gr-usual [data-veg]')].map(e => e.dataset.veg).join()"
            await press(b, 'Landet', '.gr-tabs button')
            await a.ev("GR.app.change(() => { const { all } = GR.app; for (let i = 1; i < 11; i++) for (const id of ['spenat', 'lok', 'paron', 'arter']) for (const m of all.family) GR_STORE.put(all, GR_STORE.plus(GR_STORE.today(), -i), m.id, id); }); 1")
            await now(a)
            await b.when('!GR.link.busy() && GR_DOM.settled()')
            x, y = await b.spot('.gr-usual .gr-tile')
            was, eaten = await b.ev(front), await b.js(ATE)
            await b.ev('(t => { performance.now = () => t; })(performance.now()); 1')   # the finger is on its way already
            await b.now()
            await b.when(f'{front} !== {json.dumps(was)}', 'other sorts lie in front')
            for kind in ('mousePressed', 'mouseReleased'):
                await b.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            same('a press on its way to one that lay there is not for the one that lies there', await b.js(ATE), eaten)
            await b.ev('delete performance.now; 1')
            await clean(a, b)

        @part
        async def undo():
            """The strip says how it is now, and Ångra puts back what it says and nothing that another phone has changed."""
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            strip = "(s => [s.querySelector('small').textContent, [...s.querySelectorAll('[data-who]')].map(e => e.getAttribute('aria-pressed') === 'true')])(document.getElementById('gr-given'))"
            await veg(b, 'gurka')
            await soon(b, 'it was for all of them', strip, ['till alla', [True] * 3])
            await now(b, a)
            await only(a, 'Elsa')
            await veg(a, 'gurka', 'tomat')
            await now(a, b)
            await soon(b, 'Elsa did not want any: the strip says so', strip, ['till Mamma och Pappa', [True, True, False]])
            await press(b, 'Ångra', '.gr-given button')
            await soon(b, 'Ångra takes it from the two, and the tomato is there', ATE, ate(Mamma='', Pappa='', Elsa='tomat'))
            await veg(b, 'morot')
            await veg(b, 'morot')
            await soon(b, 'given and taken back', ATE, ate(Mamma='', Pappa='', Elsa='tomat'))
            await now(b, a)
            await veg(a, 'morot')
            await now(a, b)
            await soon(b, 'meanwhile Elsa has had a carrot', ATE, ate(Mamma='', Pappa='', Elsa='morot tomat'))
            await press(b, 'Ångra', '.gr-given button')
            await now(b, a)
            for t in (a, b):
                await soon(t, 'to take back what was taken back leaves her hers', ATE, ate(Mamma='morot', Pappa='morot', Elsa='morot tomat'))
            await b.type('Mamma åt banan, Elsa åt majs', '#gr-find')
            await press(b, 'Skriv upp 2 sorter')
            await soon(b, 'two sorts for two of them', strip, ['till Mamma och Elsa', []])
            await now(b, a)
            await veg(a, 'majs')
            await now(a, b)
            await soon(b, 'Elsa did not: the strip says so there, too', strip, ['till Mamma', []])
            # A dish remembers what was in it.
            chip = await b.ev("document.querySelector('.gr-chips [data-k^=\"dish-\"]').dataset.k")
            last = f"((GR.inspect().all.dished['{chip[5:]}'] || {{ veg: [] }}).veg.slice().sort())"
            await press(b, None, f'[data-k="{chip}"]')
            await b.when(is_open('sheet'))
            await press(b, None, '#gr-sheet .gr-btn-go')
            await b.when(f'{last}.length > 0')
            await now(b, a)
            await press(a, 'Välj alla')
            await press(a, None, f'[data-k="{chip}"]')
            await a.when(is_open('sheet'))
            await press(a, None, '#gr-sheet .gr-tile:not(.is-on)')
            await press(a, None, '#gr-sheet .gr-btn-go')
            await a.when(f"!{is_open('sheet')}")
            more = await a.js(last)
            await now(a, b)
            await soon(b, 'one sort more was in the dish on the other phone', last, more)
            await press(b, 'Ångra', '.gr-given button')
            await now(b, a)
            for t in (a, b):
                same('Ångra leaves that as the other has said', await t.js(last), more)
            # The same sort, for one on the one phone and for another on the other.
            eaten = dict(await a.js(ATE))
            await only(b, 'Mamma')
            await veg(b, 'apple')
            await only(a, 'Elsa')
            await veg(a, 'apple')
            await now(b, a, b)
            await soon(b, 'both have it', strip, ['till Mamma och Elsa', [True, False, True]])
            await press(b, 'Ångra', '.gr-given button')
            await now(b, a)
            for t in (a, b):
                await soon(t, 'Ångra takes back what was noted here, and leaves what was noted there', ATE, [[n, sorted([*l, 'apple'] if n == 'Elsa' else l)] for n, l in sorted(eaten.items())])
            await clean(a, b)

        @part
        async def removing():
            """What is taken away goes on all phones, and the question says so; what somebody has noted meanwhile wins."""
            days = {**WEEKS, day(-1): {'m1': ['gurka'], 'm3': ['eklotus01', 'tomat'], 'm4': ['majs']}}
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', 'Nils', days=days, own=[OWN], dishes=[{'id': 'rkwok0001', 'name': 'Fredagswok', 'veg': ['gurka', 'morot']}]))
            all_devices = ' Det gäller på familjens alla enheter.'
            theirs = "(all => [all.family.map(m => m.name), all.own.map(o => o.name), all.dishes.map(d => d.name)])(GR.inspect().all)"
            await settings(a)
            await drop(a, 'Nils', 'Allt som Nils har ätit försvinner också.' + all_devices + COPY)
            await drop(a, 'Lotusrot', 'Den försvinner också från dagarna då ni har ätit den.' + all_devices + COPY)
            await close(a)
            await press(a, 'Fredagswok', '.gr-chips button')
            await press(a, 'Ta bort rätten', '#gr-sheet button')
            await a.when(is_open('ask'))
            await press(a, 'Ta bort', '#gr-ask button')
            await now(a, b)
            await soon(b, 'a person, a sort and a dish that were taken away are gone', theirs, [['Mamma', 'Pappa', 'Elsa'], [], []])
            same('and nothing is left of them in the days', await b.js(f"(d => Object.values(d).flat().sort())(GR.inspect().all.days['{day(-1)}'])"), ['gurka', 'tomat'])
            await settings(a)
            await drop(a, 'Elsa', 'Allt som Elsa har ätit försvinner också.' + all_devices + COPY)
            await close(a)
            await only(b, 'Elsa')
            await veg(b, 'morot')
            await now(a, b, a)
            for t in (a, b):
                await soon(t, 'she was taken away on one phone while somebody noted for her on another: she stays', ATE, ate(Mamma='', Pappa='', Elsa='morot'))
            ok('with all she has eaten before', await a.ev("(all => Object.values(all.days).filter(d => d[all.family.find(m => m.name === 'Elsa').id]).length)(GR.inspect().all)") == 11)
            # Her name stands open in the settings of one phone while she is taken away on the other, where somebody else comes.
            await settings(b)
            await b.type('Elsa-Ma', '#gr-settings .gr-member:nth-child(3) input')
            await settings(a)
            await drop(a, 'Elsa', 'Allt som Elsa har ätit försvinner också.' + all_devices + COPY)
            await add(a, 'Olle')
            await now(a)
            await left_alone(b)
            await now(b)
            await soon(b, 'she has gone while her name was being written', NAMES, ['Mamma', 'Pappa', 'Olle'])
            await b.key('Enter')
            await soon(b, 'the name is given to nobody else, and the settings show who is there', f"[{NAMES}, [...document.querySelectorAll('#gr-settings .gr-member input')].map(e => e.value)]", [['Mamma', 'Pappa', 'Olle']] * 2)
            await press(a, 'Börja om')
            await answer(a, 'Ta bort allt', 'Familjen, alla dagar och allt som står i landet försvinner.' + all_devices + COPY)
            await a.when(seen('#gr-hello'))
            await now(a, b)
            await b.when(seen('#gr-hello'), 'to begin anew is to do so on all phones')
            same('and nothing is left open that was about the old garden', await b.js("[!!document.querySelector('dialog[open]'), document.getElementById('gr-guest').getClientRects().length]"), [False, 0])
            # The same names, written in again on one of them.
            await a.type('Mamma', '#gr-who-0')
            await press(a, 'Börja odla')
            await a.when(seen('#gr-home'))
            await now(a, b)
            await soon(b, 'the new garden comes to both, without the old days', '(all => [all.family.map(m => m.name), Object.keys(all.days)])(GR.inspect().all)', [['Mamma'], []])
            await clean(a, b)

        @part
        async def emptied():
            """The garden is emptied on one phone, and so on all of them, on the very day that they began to share it. Then there are no settings to look in: the first page says how to get it back."""
            whole = WHOLE
            async with Home() as h:
                async def one(kept=''):
                    return await h.device(PAGE, before=STAYS + kept, calm=.4, **PHONE)
                a = await one(has(family('Mamma', 'Pappa', days={d: {k: [*x[k], 'eklotus01'] for k in ('m1', 'm2')} for d, x in [*WEEKS.items()][:2]}, own=[OWN], dishes=[{'id': 'rkwok0001', 'name': 'Fredagswok', 'veg': ['gurka', 'eklotus01']}])))
                link = await make(a)
                b = await one()
                await join(b, link)
                was = await a.js(whole)
                await settings(a)
                await press(a, 'Börja om')
                await answer(a, 'Ta bort allt', 'Familjen, alla dagar och allt som står i landet försvinner. Det gäller på familjens alla enheter.' + COPY)
                await now(a, b)
                gone = ['Landet har tömts på alla telefoner. Var det ett misstag? I en vecka går det att hämta tillbaka.', 'Hämta tillbaka landet']
                for t in (a, b):
                    await soon(t, 'the first page says how to get it back', WAY, gone)
                await b.reload()
                await soon(b, 'the next time, too', WAY, gone)
                await b.shot('emptied.png')
                d = await one()
                await d.join(link, new='Olle')
                await d.shared(GAME)
                await d.shut()
                await soon(d, 'but not on a phone that never had it', WAY, ELSEWHERE)
                await press(b, 'Hämta tillbaka landet')
                await b.view('back')
                await b.click('.kvf-dialog .kvf-person')
                await b.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                await b.shut()
                await b.shared(GAME)
                await now(a, d)
                for t in (a, b, d):
                    await soon(t, 'then all of it is back on all of them', whole, was)
                same('a garden that the browser itself has thrown away has not been emptied by anybody', await d.js(f"(() => {{ localStorage.removeItem('gronsaker.v1'); dispatchEvent(new Event('focus')); return {WAY}; }})()"), ELSEWHERE)
                await now(d)
                await soon(d, 'and comes back by itself', whole, was)
                await clean(a, b, d)

        @part
        async def regret():
            """Ångra, and the page's own copies, where the garden is on several phones: what was taken away comes back on all of them, whole and once."""
            line, enheter = '.gr-toast-act', ' Det gäller på familjens alla enheter.'
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', 'Nils', days=WEEKS, own=[OWN], taste={'m3': {'gurka': 3}}))
            was, order = await a.js(WHOLE), ['Mamma', 'Pappa', 'Elsa', 'Nils']

            async def away(name='Elsa'):
                await settings(a)
                await drop(a, name, f'Allt som {name} har ätit försvinner också.' + enheter + COPY)
            await away()
            await soon(a, 'she is gone', NAMES, ['Mamma', 'Pappa', 'Nils'])
            await press(a, 'Ångra', line)
            await soon(a, 'Ångra at once: all of it is there again', WHOLE, was)
            await now(a, b)
            await soon(b, 'and the other phone has all of it', WHOLE, was)
            # The other phone has heard of it, and noted something meanwhile.
            await away()
            await now(a, b)
            await soon(b, 'she is gone there too', NAMES, ['Mamma', 'Pappa', 'Nils'])
            await veg(b, 'gurka')
            await now(b, a)
            await soon(a, 'what is noted there meanwhile has come', ATE, ate(Mamma='gurka', Pappa='gurka', Nils='gurka'))
            await press(a, 'Ångra', line)
            await now(a, b)
            more = sorted(was + [f'{day()} {who} Gurka' for who in ('Mamma', 'Pappa', 'Nils')])
            for t in (a, b):
                await soon(t, 'Ångra after that: she is back on both with all her days, once, and nothing of the other phone\'s is lost', WHOLE, more)
                same('with what she thinks of the cucumber', await t.js("(all => all.taste[all.family.find(m => m.name === 'Elsa').id])(GR.inspect().all)"), {'gurka': 3})
            ok('each has a bed, on both', sorted(await a.js(BEDS)) == sorted(await b.js(BEDS)) == sorted(order), [await a.js(BEDS), await b.js(BEDS)])
            # From a copy, when the line has gone.
            await away('Nils')
            await now(a, b)
            await a.ev("GR_DOM.toast('annat'); 1")
            await press(a, 'Tidigare kopior')
            await a.when(is_open('sheet'))
            await a.click('#gr-sheet .gr-copy')
            says_it = await a.when("(t => t.startsWith('Innan Nils togs bort') && t)(document.getElementById('gr-sheet-body').textContent)")
            ok('the copy says what it would bring, and that it is for the others too', 'så kommer det här tillbaka: Nils och det som är uppskrivet på' in says_it and 'Inget försvinner. Det kommer till de andra telefonerna också.' in says_it, says_it)
            same('it does not offer to take the place of what all of them have', await a.js("[...document.querySelectorAll('#gr-sheet-body .gr-choice button')].map(e => e.textContent.trim())"), ['Lägg ihop'])
            await press(a, 'Lägg ihop', '#gr-sheet button')
            await now(a, b)
            for t in (a, b):
                await soon(t, 'then he is back on both', WHOLE, more)
            # All of it, and the others have heard of that.
            await settings(a)
            await press(a, 'Börja om')
            await answer(a, 'Ta bort allt', 'Familjen, alla dagar och allt som står i landet försvinner.' + enheter + COPY)
            await now(a, b)
            await b.when(seen('#gr-hello'), 'it is empty there too')
            same('of the copies nothing is said on the first page: the phones have it', await a.ev("document.getElementById('gr-hello-kept').hidden"), True)
            await press(a, 'Ångra', line)
            await now(a, b)
            for t in (a, b):
                await soon(t, 'Ångra after a garden was emptied: all of it is back on both', WHOLE, more)
            await veg(a, 'morot')
            await now(a, b, a)
            await soon(b, 'and they go on together', WHOLE, await a.js(WHOLE))
            await clean(a, b)

        @part
        async def first():
            """The first page of a phone: the garden comes, also when somebody has begun to write there, and by a code as well."""
            a = await phone(has(family('Mamma', 'Elsa', days=WEEKS)))
            link = await make(a)
            await settings(a)
            await a.click('[data-family] button')
            await a.press('Bjud in en enhet …')
            await a.press('Visa en kod')
            await a.when("!!document.querySelector('.kvf-shown')")
            code = await a.ev("document.querySelector('.kvf-shown').textContent")
            b = await phone()
            await b.type('Mo', '#gr-who-0')
            await b.ev('document.activeElement.blur(); 1')
            await b.shot('first-page.png')
            await press(b, 'Hämta landet från en annan telefon')
            await b.press('Gå med i en familj')
            await b.type(code)
            await b.press('Gå med')
            await b.view('who')
            await b.type('Mormor')
            await b.press('Klar')
            await b.shared(GAME)
            same('the garden has come in place of what was begun', [await b.ev(seen('#gr-hello')), await b.js(BEDS)], [False, ['Mamma', 'Elsa']])
            await b.shut()
            await soon(b, 'whoever is not in it is asked', GUEST, ['Mormor är inte med i landet än.', ['Lägg till Mormor', 'Nej tack']])
            await b.reload()
            await soon(b, 'until it has been answered', GUEST, ['Mormor är inte med i landet än.', ['Lägg till Mormor', 'Nej tack']])
            await press(b, 'Nej tack')
            await soon(b, 'a grandmother who only wants to look is in no bed', f'[{GUEST}, {NAMES}]', [NOBODY, ['Mamma', 'Elsa']])
            await b.reload()
            same('and is not asked again', await b.js(GUEST), NOBODY)
            await veg(b, 'gurka')
            await soon(b, 'she can note for them', ATE, ate(Mamma='gurka', Elsa='gurka'))
            # A browser that is in the family by another of the games has no garden before this page is opened.
            await now(b)
            await b.ev("localStorage.removeItem('gronsaker.v1'); 1")
            await b.reload()
            await soon(b, 'the garden comes by itself to a browser that is in the family already', f"[{seen('#gr-hello')}, {ATE}]", [False, ate(Mamma='gurka', Elsa='gurka')])
            await soon(b, 'and there it is asked, too', GUEST, ['Mormor är inte med i landet än.', ['Lägg till Mormor', 'Nej tack']])
            # An animal is being chosen as the link is opened, and nobody says who they are.
            d = await phone()
            await d.type('Pappa', '#gr-who-0')
            await press(d, None, '#gr-hello .gr-member-animal')
            await d.when(is_open('animals'))
            await d.go('#' + link.split('#')[1])
            await d.view('invited')
            await d.press('Gå med')
            await d.view('who')
            await d.shut()
            await d.shared(GAME)
            await soon(d, 'the box of animals has gone with the page it was for', f"[{is_open('animals')}, {BEDS}]", [False, ['Mamma', 'Elsa']])
            same('nobody is asked who has not said their name', await d.js(GUEST), NOBODY)
            await settings(d)
            await d.click('[data-family] button')
            await d.press('Vem använder den här enheten mest?')
            await d.type('Mamma')
            await d.press('Klar')
            await d.shut()
            await close(d)
            await soon(d, 'until they have', GUEST, [MOST, ['Mamma', 'Alla']])
            # Somebody is on the way in, puts the phone down, and is written in on another one.
            e = await phone()
            await join(e, link, 'Olle', mostly=None)
            await press(e, 'Lägg till Olle')
            await e.when(is_open('sheet'))
            await a.shut()
            await add(a, 'Olle')
            await now(a)
            await left_alone(e)
            await now(e)
            await e.when(f"{NAMES}.includes('Olle')")
            await press(e, 'Lägg till', '#gr-sheet button')
            await soon(e, 'then there are not two of them', f'[{NAMES}, {GUEST}]', [['Mamma', 'Elsa', 'Olle'], [MOST, ['Olle', 'Alla']]])
            # The grandmother goes by another name in the garden than the one that she joined with.
            await press(b, 'Lägg till Mormor')
            await b.when(is_open('sheet'))
            await b.type('Stina', '#gr-new-who')
            await press(b, 'Lägg till', '#gr-sheet button')
            await soon(b, 'she is in it by the name that she writes', GUEST, [MOST, ['Stina', 'Alla']])
            await b.reload()
            await soon(b, 'and no stranger to it the next time either', GUEST, [MOST, ['Stina', 'Alla']])
            await press(b, 'Stina')
            await soon(b, 'which is asked until it has been answered', f'[{GUEST}, {HERE_NOW}, {KEPT}.seen.filter(s => s.startsWith("gast"))]', [NOBODY, ['Stina'], []])
            await clean(a, b, d, e)

        @part
        async def gardens():
            """Two who have a garden each: they become one, and nothing of either is lost."""
            a = await phone(has(family('Mamma', 'Elsa', days=WEEKS, taste={'m2': {'gurka': 3}})))
            link = await make(a)
            his = {day(-1): {'m1': ['avokado'], 'm2': ['fankal', 'gurka']}, day(-30): {'m1': ['rabarber']}}
            b = await phone(has(family('Pappa', 'Elsa', days=his, off=['gnotter'], own=[OWN])))
            mine = await b.ev(POINTS)
            await join(b, link, 'Pappa', mostly=None)
            await now(b, a)
            for t in (a, b):
                same('one Elsa, with what she has eaten in both', await t.js(f"(all => [all.family.map(m => m.name).sort(), all.days['{day(-1)}'][all.family.find(m => m.name === 'Elsa').id].slice().sort(), all.off, all.own.map(o => o.name), Object.keys(all.days).length])(GR.inspect().all)"),
                     [['Elsa', 'Mamma', 'Pappa'], sorted({*WEEKS[day(-1)]['m2'], 'fankal', 'gurka'}), ['gnotter'], ['Lotusrot'], 11])
            ok('and more water than either had', await a.ev(POINTS) == await b.ev(POINTS) > mine, [mine, await a.ev(POINTS), await b.ev(POINTS)])
            same('whoever had a garden already is asked nothing', await b.js(GUEST), NOBODY)
            # Ten and four: more than the page lets anybody write in.
            d = await phone(has(family(*[f'Kusin {i}' for i in range(1, 5)], days={day(-2): {f'm{i}': ['lok'] for i in range(1, 5)}})))
            for i in range(1, 8):
                await a.ev(f"GR.app.change(() => {{ GR.app.all.family.push(GR_STORE.member('Gäst {i}', 'katt')); }}, {{ anew: true }}); 1")
            await now(a)
            await join(d, link, 'Kusin 1', mostly=None)
            await now(d, a, b)
            for t in (a, b, d):
                await soon(t, 'fourteen in one garden, and nobody without a bed', f"[{NAMES}.length, {BEDS}.length, {NAMES}.slice().sort().filter(n => n.startsWith('Kusin')).length]", [14, 14, 4])
            await settings(a)
            ok('but nobody is offered to write in one more', not await a.ev("[...document.querySelectorAll('#gr-settings button')].some(b => b.textContent.includes('En till i familjen'))"))
            await close(a)
            for w, h in ((390, 664), (320, 480), (844, 390), (1180, 760)):
                await a.size(w, h, w < 1000)
                await a.when('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')
                same(f'{w} × {h}: the garden of fourteen is no wider than the window', await a.js("[document.documentElement.scrollWidth <= innerWidth, (e => e.scrollWidth <= e.clientWidth)(document.getElementById('gr-content'))]"), [True, True])
                await a.shot(f'fourteen-{w}.png')
            for w, h in ((390, 664), (320, 480)):
                await a.size(w, h, True)
                await veg(a, 'gurka')
                await a.when(seen('.gr-given [data-who]'))
                await a.when("document.getElementById('gr-given').getAnimations().every(x => x.playState === 'finished')")
                same(f'{w} × {h}: nor is the strip with their heads', await a.js("(r => [r.left >= 0, r.right <= innerWidth, r.bottom <= innerHeight])(document.getElementById('gr-given').getBoundingClientRect())"), [True] * 3)
                await a.shot(f'fourteen-strip-{w}.png')
            await clean(a, b, d)

        @part
        async def file():
            """A file that is read in takes nothing away, and what is in it comes to all phones."""
            a, b, link = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            old = {**family('Elsa', 'Farfar', days={day(-40): {'m1': ['kiwi'], 'm2': ['lok']}}), 'kind': 'gronsakslandet', 'mark': 'somebody.else'}
            old['family'] = [{**m, 'id': 'x' + m['id']} for m in old['family']]
            old['days'] = {d: {'x' + k: v for k, v in w.items()} for d, w in old['days'].items()}
            give = f"(async () => {{ const i = document.getElementById('gr-file'), d = new DataTransfer(); d.items.add(new File([{json.dumps(json.dumps(old))}], 'x.json', {{ type: 'application/json' }})); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()"
            await b.ev(give)
            await b.when(is_open('ask'))
            await press(b, 'Lägg ihop', '#gr-ask button')
            await b.when(f'{NAMES}.length === 4')
            await now(b, a)
            theirs = f"(all => [all.family.map(m => m.name).sort(), Object.keys(all.days).length, all.days['{day(-40)}'][all.family.find(m => m.name === 'Elsa').id]])(GR.inspect().all)"
            for t in (a, b):
                await soon(t, 'all there was, and all that was in the file', theirs, [['Elsa', 'Farfar', 'Mamma', 'Pappa'], 11, ['kiwi']])
            # The same file on a phone that is not in the family yet.
            d = await phone()
            await d.ev(give)
            await d.when(f'{BEDS}.length === 2')
            await join(d, link, 'Farfar', mostly=None)
            await now(d, a)
            for t in (a, d):
                await soon(t, 'read in on a first page it takes nothing from the others either', theirs, [['Elsa', 'Farfar', 'Mamma', 'Pappa'], 11, ['kiwi']])
            await clean(a, b, d)

        @part
        async def tabs():
            """Two windows of one phone, and another phone: nothing is lost and nothing comes twice."""
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            other = await a.beside()
            await veg(a, 'gurka')
            await veg(other, 'tomat')
            await veg(b, 'morot')
            await veg(a, 'majs')
            await now(a, other, b, a, other)
            every = 'gurka majs morot tomat'
            for t in (a, other, b):
                await soon(t, 'all of it in every window', ATE, ate(Mamma=every, Pappa=every, Elsa=every))
            same('the windows of one phone have the same store', await a.js('GR.inspect().all'), await other.js('GR.inspect().all'))
            # One of them brings the phones in step while it has not been told of what the other has written: nobody tells a window of what is written in it.
            await veg(b, 'broccoli')
            await now(b)
            await a.ev("(key => { const all = JSON.parse(localStorage.getItem(key)); for (const list of Object.values(all.days[GR.inspect().day])) list.push('blabar'); localStorage.setItem(key, JSON.stringify(all)); return 1; })('gronsaker.v1')")
            await now(a)
            every += ' broccoli blabar'
            await soon(a, 'what a window has not been told of is not written over by it', f"[{ATE}, Object.values({KEPT}.days[GR.inspect().day]).map(l => l.length)]", [ate(Mamma=every, Pappa=every, Elsa=every), [6, 6, 6]])
            # The browser has no room for what one of them writes.
            await other.ev("Storage.prototype.setItem = (put => function (k, v) { if (window.full) throw new Error('full'); return put.call(this, k, v); })(Storage.prototype.setItem); window.full = true; 1")
            await veg(other, 'banan')
            await soon(other, 'what is not kept is said not to be', seen('#gr-refused'), True)
            await veg(a, 'apple')
            every += ' apple banan'
            await soon(other, 'it is not lost when the other window writes', ATE, ate(Mamma=every, Pappa=every, Elsa=every))
            await other.ev('window.full = false; 1')
            await now(other, a, b)
            for t in (a, other, b):
                await soon(t, 'and it goes to all when there is room again', ATE, ate(Mamma=every, Pappa=every, Elsa=every))
            await clean(a, other, b)

        @part
        async def mostly():
            """Whom a press is for to begin with: one's own choice on each phone, and everybody until somebody has made one."""
            a, b, _ = await two(family('Mamma', 'Pappa', 'Elsa', days=WEEKS))
            chips = "[...document.querySelectorAll('#gr-settings [data-k^=\"mostly-\"]')].map(e => [e.textContent.trim(), e.getAttribute('aria-pressed') === 'true'])"
            await settings(b)
            same('it stands in the settings', await b.js(chips), [['Alla', True], ['Mamma', False], ['Pappa', False], ['Elsa', False]])
            await press(b, 'Pappa', '#gr-settings [data-k^="mostly-"]')
            await soon(b, 'and is chosen by a press', chips, [['Alla', False], ['Mamma', False], ['Pappa', True], ['Elsa', False]])
            await b.shot('mostly.png')
            await close(b)
            await veg(b, 'gurka')
            await soon(b, 'then a press is for that one', ATE, ate(Mamma='', Pappa='gurka', Elsa=''))
            await only(b, 'Elsa')
            await veg(b, 'tomat')
            await soon(b, 'another is chosen as ever, by one press', ATE, ate(Mamma='', Pappa='gurka', Elsa='tomat'))
            await b.reload()
            same('a page that was here a moment ago goes on where it was', await b.js(HERE_NOW), ['Elsa'])
            await b.ev("localStorage.setItem('gronsaker.left', String(Date.now() - 31 * 60000)); Storage.prototype.setItem = () => {}; 1")   # it was left half an hour ago
            await b.reload()
            same('one that was left half an hour ago begins with the first one again', [await b.js(HERE_NOW), await b.ev(QUESTION)], [['Pappa'], 'Vad har Pappa ätit i dag?'])
            await only(b, 'Elsa')
            await b.hide()
            await b.later(31 * 60)
            await b.hide(False)
            await soon(b, 'and so does one that has been out of sight for so long', HERE_NOW, ['Pappa'])
            await now(b, a)
            same('it is that phone\'s own', [await a.js('GR.inspect().all.set'), await a.js(HERE_NOW)], [{'sound': False, 'faces': True}, []])
            await settings(b)
            await drop(b, 'Pappa', 'Allt som Pappa har ätit försvinner också. Det gäller på familjens alla enheter.' + COPY)
            await soon(b, 'when that one has left it is everybody again', chips, [['Alla', True], ['Mamma', False], ['Elsa', False]])
            await drop(b, 'Elsa', 'Allt som Elsa har ätit försvinner också. Det gäller på familjens alla enheter.' + COPY)
            await soon(b, 'and one alone never sees it', chips, [])
            await clean(a, b)

        @part
        async def readable():
            """All that has come for several phones, in light and in dark, and on small windows."""
            look = scans()

            async def read(t, tone, what):
                same(f'{tone}, {what}: everything can be read', await t.js(look.CONTRAST), [])
                if tone == 'light':
                    same(f'{what}: everything has a name', await t.js(look.NAMELESS), [])
                    same(f'{what}: no id twice', await t.js(look.TWICE), [])

            async def fits(t, what):
                # (The arrows to other days are narrower on the smallest phone.)
                same(f'{what}: nothing is too small for a finger', [x for x in await t.js(look.SMALL) if not x[0].startswith('Dagen ')], [])
                same(f'{what}: nothing is cut', await t.js(look.CUT), [])
                same(f'{what}: nothing goes out at the side', await t.js("[document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('#gr-content, .gr-dialog[open] .gr-dialog-body')].map(e => e.scrollWidth <= e.clientWidth)].every(Boolean)"), True)
            for tone in ('light', 'dark'):
                theme = f"localStorage.setItem('kvot-theme', '{tone}');"
                a = await phone(has(family('Mamma', 'Elsa', 'Maximilian', days=WEEKS, own=[OWN]), theme))
                link = await make(a)
                b = await phone(theme)
                same(f'the theme is {tone}', await b.ev('document.documentElement.dataset.theme'), tone)
                await read(b, tone, 'the first page')
                await b.shot(f'readable-{tone}-first.png')
                await fits(b, 'the first page')
                await press(b, 'Hämta landet från en annan telefon')
                await b.view('start')
                await read(b, tone, 'the box of the family link')
                await b.shot(f'readable-{tone}-start.png')
                await b.shut()
                await join(b, link, 'Mormor Ingegerd', mostly=None)
                await b.when(f"{GUEST}[0] !== ''")
                for name in ('Veckan', 'Fröpåsar', 'Lek', 'Landet'):
                    await press(b, name, '.gr-tabs button')
                    await read(b, tone, f'what is asked, over {name}')
                    if tone == 'light':
                        await fits(b, f'what is asked, over {name}')
                await b.shot(f'readable-{tone}-guest.png')
                await press(b, 'Lägg till Mormor Ingegerd')
                await b.when(is_open('sheet'))
                await read(b, tone, 'one more')
                await press(b, 'Lägg till', '#gr-sheet button')
                await b.when(f'{GUEST}[0] === {json.dumps(MOST)}')
                await read(b, tone, 'whom one notes for')
                for w, h in ((320, 480), (390, 664), (844, 390), (1180, 760)):
                    await b.size(w, h, w < 1000)
                    await b.when('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')
                    await fits(b, f'{w} × {h}, whom one notes for')
                    await b.shot(f'readable-{tone}-whom-{w}.png')
                    await settings(b)
                    await b.ev("document.querySelector('#gr-settings [data-family]').scrollIntoView({ block: 'start' }); 1")
                    await fits(b, f'{w} × {h}, the settings')
                    await b.shot(f'readable-{tone}-settings-{w}.png')
                    await read(b, tone, f'{w} × {h}, the settings')
                    await close(b)
                await b.size(390, 664, True)
                await press(b, None, '[data-on-click="gr:help"]')
                await b.when(is_open('help'))
                await b.ev("document.querySelectorAll('#gr-help details').forEach(d => { d.open = true; }); 1")
                await read(b, tone, 'the help')
                await b.ev("document.querySelector('#gr-help details[data-family-if]').scrollIntoView({ block: 'start' }); 1")
                await b.shot(f'readable-{tone}-help.png')
                await clean(a, b)

        @part
        async def example():
            """The example is nobody's: nothing that is tried in it goes to the others, and when their garden comes it is over."""
            a, b, _ = await two(family('Mamma', 'Elsa', days=WEEKS, own=[OWN]), mostly=None)
            await now(b, a)
            was, shown, four = await a.js(WHOLE), f"[GR.app.trial, {seen('#gr-trial')}, {seen('#gr-hello')}, {seen('#gr-home')} ? {BEDS} : []]", ['Elsa', 'Nils', 'Mamma', 'Morfar']

            async def look():
                """On a phone that is in the family, by another of the games, and has not heard from the others yet."""
                await b.offline()
                await b.ev("localStorage.removeItem('gronsaker.v1'); dispatchEvent(new Event('focus')); 1")
                await b.when(seen('#gr-hello'))
                await press(b, 'Titta på ett exempel')
                await soon(b, 'the example is there', shown, [True, True, False, four])
                await veg(b, 'gurka')
                same('and nothing of it is kept', await b.js("(all => [all.family, all.days])(JSON.parse(localStorage.getItem('gronsaker.v1')) || GR_STORE.fresh())"), [[], {}])
            await look()
            await b.offline(False)
            await now(b)
            await soon(b, 'their garden comes, and the example is over', shown, [False, False, False, ['Mamma', 'Elsa']])
            await now(b, a)
            for t in (a, b):
                same('with nothing of the example in it', await t.js(WHOLE), was)
            await look()
            await settings(a)
            for who, you in (('Mamma', 'ni ångrar er'), ('Elsa', 'du ångrar dig')):
                await drop(a, who, f'Allt som {who} har ätit försvinner också. Det gäller på familjens alla enheter. Sidan sparar en kopia först, ifall {you}.')
            await now(a)
            await b.offline(False)
            await now(b)
            await soon(b, 'nobody is left in theirs, and what there is has come', f'{KEPT}.own.map(o => o.name)', ['Lotusrot'])
            same('the example goes on', await b.js(shown), [True, True, False, four])
            await press(b, 'Börja med ert eget')
            await soon(b, 'until it is left', shown, [False, False, True, []])
            await now(b, a)
            same('and theirs is as empty as it was', [await t.js(f'[{NAMES}, Object.keys(GR.inspect().all.days), GR.inspect().all.own.map(o => o.name)]') for t in (a, b)], [[[], [], ['Lotusrot']]] * 2)
            await clean(a, b)

        @part
        async def kitchen():
            """No connection: the page of a family starts from its copy, and what is noted goes when there is one again."""
            if not house.chrome:
                return ok('(asked of Chrome alone)', True)
            async with Home() as alone:     # its pages will not be answered
                a = await alone.device(PAGE, before=STAYS + has(family('Mamma', 'Elsa', days=WEEKS)), calm=.4, **PHONE)
                link = await make(a)
                b = await alone.device(PAGE, before=STAYS, calm=.4, **PHONE)
                await join(b, link, 'Pappa', mostly=None)
                await b.when("(async () => { const c = await caches.open('gronsaker-v1'); return !!(await c.match(new URL('./gronsaker.html', location.href).href)); })()", 'the copy is there')
                kept = await b.js("(async () => (await (await caches.open('gronsaker-v1')).keys()).map(r => new URL(r.url).pathname).filter(p => /^\\/(family|cyklar)\\//.test(p)).sort())()")
                same('with what the family link is made of', kept, ['/cyklar/js/cyklar-qr.js', '/family/css/family.css', *[f'/family/js/family{x}.js' for x in ('-lock', '-merge', '-sync', '-words', '')]])
                alone.pages.shutdown()
                alone.pages.server_close()
                alone.test(down=True)
                await b.reload()
                same('the page starts without a connection', [await b.js(BEDS), await b.ev('KVOT_FAMILY.on("gronsaker")')], [['Mamma', 'Elsa'], True])
                await veg(b, 'gurka')
                await b.when("KVOT_FAMILY.inspect().games.gronsaker.trouble === 'offline'")
                same('what is noted is noted, and nothing is said of an error', [await b.js(ATE), await b.ev(seen('.failure-banner')), await b.ev(seen('.gr-refused'))], [ate(Mamma='gurka', Elsa='gurka'), False, False])
                await settings(b)
                ok('but in the settings, for whoever looks', 'Ingen kontakt just nu. Det som är nytt delas så snart det går.' in await b.section(), await b.section())
                alone.test(down=False)
                await b.ev("dispatchEvent(new Event('online')); 1")
                await b.shared(GAME)
                await now(a)
                await soon(a, 'it goes when there is one again', ATE, ate(Mamma='gurka', Elsa='gurka'))
                await clean(a, b)

        await c.parts(parts, sys.argv[1:])
    c.end()


asyncio.run(main())
