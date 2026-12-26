#!/usr/bin/env python3
"""One family and all the games that take part in it, in a real browser: what a
parent has done in each of them on a computer, and a child on a tablet.

    python3 family/tests/test-games.py               every part, about a minute
    python3 family/tests/test-games.py tabs leave    only these
    FAM_GAMES=piano,sudoku python3 family/tests/test-games.py    only these games

Each game's own test-family-ui.py tries that game, and test-ui.py the family's
dialog. Here is what only shows when they are several: the family is made in one
game and is there in all of them, who uses the device is said once, and leaving
it in one is leaving it in all. A new game that takes part gets a row in GAMES;
one whose page is not in this copy of the site is left out, which is said.

It starts what it needs on free ports and stops it again (devices.py). Exit
status is 0 when every check passes.
"""
import asyncio
import datetime
import json
import os
import sys

from devices import ROOT, Checks, House

c = Checks()
ok, same = c.ok, c.same


def day(n=0):
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


EPOCH = (datetime.date.today() - datetime.date(1970, 1, 1)).days


# What somebody has done and made in each game, as the page kept it before there was a family: whose it is, the name of
# one thing of theirs, and how much they have done.

def flashcards(who, thing, much):
    facts = {f'en|till|{w}|{w}a': {'n': 1, 'w': 0, 'box': 3, 'd': day()} for w in ('dog', 'cat', 'cow')[:much]}
    return {'flashcards.v1': {'v': 1, 'current': 'p1', 'profiles': {'p1': {'name': who, 'settings': {}, 'facts': facts, 'days': {day(-1): 1}}},
                              'lists': [{'id': 'l1', 'name': thing, 'lang': 'en', 'words': [[thing, 'thing'], ['gris', 'pig']]}]}}


def winnetkakort(who, thing, much):
    facts = {f'mul:{k}:4': {'n': 1, 'step': 1, 't': 2000, 'd': day(-1), 'k': 1} for k in range(1, much + 1)}
    me = {'name': who, 'look': 'kvot', 'settings': {}, 'facts': facts, 'best': {}, 'minute': {}, 'days': {day(-1): {'n': 1, 'k': 1, 't': 2000}}, 'folded': [], 'last': '', 'round': None}
    return {'winnetkakort.v1': {'v': 1, 'current': 'p1', 'profiles': {'p1': me}, 'own': [{'id': 'e1', 'name': thing, 'text': f'7·8\n{thing} = 5'}]}}


def piano(who, thing, much):
    return {'piano.v1': {'v': 1, 'xp': 30 * much, 'days': {day(-1): 30 * much}, 'streak': {'count': 1, 'last': day(-1), 'best': 1}, 'lessons': {f'n{k}': {'stars': 3, 'times': 1} for k in range(1, much + 1)},
                         'own': [{'id': f'own-{thing.lower()}', 'title': thing, 'text': 'C D E2', 'time': 4, 'pickup': 0, 'bpm': 90}]}}


def blockmodellen(who, thing, much):
    model = {'title': thing, 'rows': [{'name': 'Kim', 'bits': 2, 'x': 0, 'mark': 0, 'names': []}], 'rest': None, 'values': {}, 'at': {}, 'answer': None}
    return {'blockmodellen.v1': {'solved': much, 'days': {day(-1): much}, 'streak': {'count': 1, 'last': day(-1), 'best': 3}, 'settings': {'name': who, 'pron': 'hen'}},
            'blockmodellen.rita.v1': {'list': [{'id': 1, 'day': day(-1), 'own': model}], 'open': 1}}


def bokstaver(who, thing, much):
    letters = {ch: {'level': 3, 'due': EPOCH + 3, 'last': EPOCH - 1, 'good': 4, 'bad': 0} for ch in 'abc'[:much]}
    return {'bokstaver.v1': {'v': 1, 'now': 'w1', 'writers': [{'id': 'w1', 'who': who, 'left': False, 'slant': False, 'hook': False, 'size': 'mellan', 'sets': ['small'], 'ink': 'bla', 'letters': letters,
                                                              'checked': EPOCH - 9, 'days': [EPOCH - 1], 'words': 0, 'runs': [], 'own': [thing]}]}}


PUZZLE = '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79'


def sudoku(who, thing, much):
    going = {'id': f'own:{PUZZLE}', 'kind': 'own', 'level': 2, 'title': thing, 'givens': PUZZLE, 'values': PUZZLE.replace('53.', '534', 1), 'elapsed': 5000, 'started': 1, 'at': 2}
    solved = [{'at': EPOCH * 86400000 - k, 'kind': 'lib', 'level': 2, 'n': k, 'secs': 100, 'mistakes': 0, 'hints': 0} for k in range(1, much + 1)]
    return {'sudoku.v1': {'settings': {'lang': 'sv'}, 'games': {going['id']: going}, 'history': solved, 'stats': {'2': {'solved': much, 'time': 100000 * much, 'best': 100000, 'clean': much}}, 'savedAt': 1}}


def gronsaker(who, thing, much):
    dish = {'id': f'rk{thing.lower():0<11}', 'name': thing, 'veg': ['gurka']}
    return {'gronsaker.v1': {'family': [{'id': 'm1', 'name': who, 'animal': 'rav', 'goal': 5}], 'seen': ['valj'], 'days': {day(-1): {'m1': ['gurka', 'tomat', 'morot'][:much]}}, 'dishes': [dish]}}


# kept: as above. one: a game for one, where whoever plays has it to themselves; common: but for its things.
# did: what each has done, by their names; or, in a game for one, how much whoever plays has done. things: what they are called.
# plain: what the browser is to have where nobody has done anything yet, for a page that would not be in Swedish without it.
GAMES = {
    'flashcards': {'kept': flashcards, 'one': False, 'did': "Object.fromEntries(Object.values(FC.inspect().store.profiles).map(p => [p.name, Object.keys(p.facts).length]))", 'things': "FC.inspect().store.lists.map(l => l.name)"},
    'winnetkakort': {'kept': winnetkakort, 'one': False, 'did': "Object.fromEntries(Object.values(WK.inspect().store.profiles).map(p => [p.name, Object.keys(p.facts).length]))", 'things': "WK.inspect().store.own.map(o => o.name)"},
    'piano': {'kept': piano, 'one': True, 'common': True, 'did': "Object.keys(JSON.parse(localStorage.getItem('piano.v1')).lessons).length", 'things': "JSON.parse(localStorage.getItem('piano.v1')).own.map(o => o.title)"},
    'blockmodellen': {'kept': blockmodellen, 'one': True, 'did': "BM.inspect().store.solved", 'things': "BM.inspect().shelf.list.map(e => e.own.title).filter(Boolean)"},
    'sudoku': {'kept': sudoku, 'one': True, 'plain': {'sudoku.v1': {'settings': {'lang': 'sv'}}}, 'did': "SU.test.store().stats[2].solved", 'things': "Object.values(SU.test.store().games).map(g => g.title)"},
    'bokstaver': {'kept': bokstaver, 'one': False, 'did': "Object.fromEntries(BK.inspect().all.writers.map(w => [w.who, Object.keys(w.letters).length]))", 'things': "BK.inspect().all.writers.flatMap(w => w.own)"},
    'gronsaker': {'kept': gronsaker, 'one': False, 'did': "(({ family, days }) => Object.fromEntries(family.map(m => [m.name, Object.values(days).flatMap(d => d[m.id] || []).length])))(GR.inspect().all)", 'things': "GR.inspect().all.dishes.map(d => d.name)"},
}
if os.environ.get('FAM_GAMES'):
    GAMES = {g: GAMES[g] for g in os.environ['FAM_GAMES'].split(',')}
for g in [g for g in GAMES if not os.path.exists(os.path.join(ROOT, f'{g}.html'))]:
    print(f'{g}.html is not here: left out', flush=True)
    del GAMES[g]
MANY, ONE = [g for g in GAMES if not GAMES[g]['one']], [g for g in GAMES if GAMES[g]['one']]
# What the game's settings say of the family. Some games make their settings when somebody opens them.
SECTION = """(() => {
  if (!document.querySelector('[data-family]')) (document.querySelector('[data-on-click$=":settings"], #su-setbtn') || document.body).click();
  const e = document.querySelector('[data-family]');
  return e ? e.textContent.replace(/\\s+/g, ' ').trim() : '';
})()"""
SAID = "(e => e ? e.textContent : '')(document.querySelector('#failureBanner.show .failure-banner-text'))"


MUCH = {'Pappa': 1, 'Elsa': 3}
MADE = {'Pappa': 'Datorns', 'Elsa': 'Plattans'}


def before(who=None):
    """This is in the browser already when the first of the pages is opened: what this one has done, or nobody anything."""
    kept = {k: v for g in GAMES.values() for k, v in (g['kept'](who, MADE[who], MUCH[who]) if who else g.get('plain', {})).items()}
    return ''.join(f'localStorage.getItem({json.dumps(k)}) || localStorage.setItem({json.dumps(k)}, {json.dumps(json.dumps(v))});' for k, v in kept.items())


async def has(t, g):
    """What has been done in the game here, and the things there are."""
    return await t.js(f"[{GAMES[g]['did']}, ({GAMES[g]['things']}).sort()]")


def wants(g, me, *others):
    """What is to be there where this one plays, and these are in the family too and have played."""
    it, all_ = GAMES[g], [me, *others]
    return [MUCH[me] if it['one'] else {who: MUCH[who] for who in sorted(all_)}, sorted(MADE[who] for who in (all_ if not it['one'] or it.get('common') else [me]))]


async def settings(t):
    """The family's dialog, wherever the game has its button."""
    await t.when(SECTION, 'the family in the settings')
    await t.ev("document.querySelector('[data-family] button').click()")


async def make(t, who, plays=False):
    await settings(t)
    await t.press('Skapa en familj')
    await t.type(who)
    await t.press('Skapa')
    if plays:
        await t.view('plays')
        await t.press(who)
    await t.view('invite')
    link = await t.ev("document.querySelector('.kvf-link').value")
    await t.shut()
    return link


async def visit(t, g, asked=None):
    """Another of the games on the same device. With `asked`, whoever has played here is asked for, and is that one."""
    await t.go('', page=f'{g}.html')
    if asked:
        await t.view('plays')
        await t.press(asked)
        await t.shut()
    await t.shared(g)


async def turn(t, who):
    """Somebody else plays here from now on."""
    await settings(t)
    await t.view('family')
    await t.press('Byt vem som spelar')
    await t.press(f'Byt till {who}')
    await t.when(f"{SECTION}.includes('Här spelar {who}')")
    await t.view('family')
    await t.shut()


async def clean(*tabs):
    for t in tabs:
        same(f'{t.page}: nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same(f'{t.page}: no box of the browser\'s own', t.boxes, 0)
        same(f'{t.page}: and nothing is said of a fault', await t.ev(SAID), '')


async def main():
    async with House() as house:
        parts = {}

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def around():
            """A family is made in one game, and a tablet joins in another one; then each of them goes through all the games."""
            first, second = MANY[0], MANY[1 % len(MANY)]
            a = await house.device(f'{first}.html', w=1200, h=900, before=before('Pappa'))
            link = await make(a, 'Pappa')
            await a.shared(first)
            for g in GAMES:
                await visit(a, g, 'Pappa' if g in ONE else None)
                same(f'{g}: the computer has what it had', await has(a, g), wants(g, 'Pappa'))
            b = await house.device(f'{second}.html', w=820, h=1180, touch=True, before=before('Elsa'))
            await b.join(link, new='Elsa')
            await b.shared(second)
            await b.shut()
            for g in GAMES:
                await visit(b, g, 'Elsa' if g in ONE else None)
                same(f'{g}: the tablet has what both had', await has(b, g), wants(g, 'Elsa', 'Pappa'))
            for g in GAMES:
                await visit(a, g)
                same(f'{g}: and so has the computer, and nobody is asked for once more', [await has(a, g), await a.dialog()], [wants(g, 'Pappa', 'Elsa'), ''])
                if g in ONE:
                    ok(f'{g}: the settings say who plays', 'Här spelar Pappa' in await a.ev(SECTION), await a.ev(SECTION))
                    await turn(a, 'Elsa')
                    same(f'{g}: Elsa has hers on the computer too', await has(a, g), wants(g, 'Elsa', 'Pappa'))
            for g in ONE:
                await visit(b, g)
                ok(f'{g}: and who plays on the computer is no matter of the tablet\'s', 'Här spelar Elsa' in await b.ev(SECTION), await b.ev(SECTION))
            same('the family is two people and two devices, whatever was played', await a.js('(h => [Object.values(h.people).map(p => p.name).sort(), Object.keys(h.devices).length])(KVOT_FAMILY.inspect().home)'), [['Elsa', 'Pappa'], 2])
            await clean(a, b)

        @part
        async def tabs():
            """All the games lie open at once in one browser, as they may on a tablet. What is said in one of them holds in all."""
            tab = {}
            for g in GAMES:
                tab[g] = await (next(iter(tab.values())).beside(page=f'{g}.html') if tab else house.device(f'{g}.html', before=before('Pappa')))
            first = tab[ONE[0] if ONE else MANY[0]]
            link = await make(first, 'Pappa', plays=bool(ONE))
            for g in MANY:
                await tab[g].shared(g)
            for g in ONE[1:]:
                same(f'{g}: whose it is has not been said, and it is not shared', await tab[g].js(f"KVOT_FAMILY.inspect().games['{g}'].shares"), False)
                ok(f'{g}: ... which the settings say', 'Säg vem som spelar här' in await tab[g].ev(SECTION), await tab[g].ev(SECTION))
                await settings(tab[g])
                await tab[g].view('plays')
                await tab[g].press('Pappa')
                await tab[g].view('family')
                await tab[g].shut()
                await tab[g].shared(g)
            # A device where nobody has done anything: it is all there, game by game.
            b = await house.device(f'{MANY[0] if MANY else ONE[0]}.html', w=390, h=664, touch=True, before=before())
            await b.join(link, 'Pappa')
            await b.when("KVOT_FAMILY.inspect().view === 'told'")
            await b.shut()
            for g in GAMES:
                await visit(b, g)
                same(f'{g}: what lay in a tab that nobody touched has come', await has(b, g), wants(g, 'Pappa'))
            # Another name, given in one of the games.
            await settings(b)
            await b.view('family')
            await b.press('Byt namn')
            await b.type('Mamma')
            await b.press('Spara')
            await b.view('family')
            await b.shut()
            for g in GAMES:
                await tab[g].now()
                await tab[g].when("Object.values(KVOT_FAMILY.inspect().home.people).map(p => p.name).join() === 'Mamma'", f'{g}: the new name')
                if g in ONE:
                    await tab[g].when(f"{SECTION}.includes('Här spelar Mamma')", f'{g}: ... and the settings say it')
            # The computer leaves, in one of them.
            await settings(first)
            await first.view('family')
            await first.press('Lämna familjen …')
            await first.press('Lämna')
            await first.view('told')
            for g in GAMES:
                await tab[g].when(f"!KVOT_FAMILY.inspect().home && {SECTION}.includes('Dela med familjen')", f'{g}: this browser is in no family')
                same(f'{g}: and what is there stays', await has(tab[g], g), wants(g, 'Pappa'))
            await clean(b, *tab.values())

        @part
        async def ended():
            """The family is removed, in one of the games: it is over in all of them, and everybody keeps what they have."""
            a = await house.device(f'{MANY[-1] if MANY else ONE[0]}.html', before=before('Pappa'))
            link = await make(a, 'Pappa', plays=not MANY)
            for g in GAMES:
                await visit(a, g, 'Pappa' if g in ONE and (MANY or g != ONE[0]) else None)
            b = await house.device(f'{ONE[-1] if ONE else MANY[0]}.html', w=820, h=1180, touch=True, before=before())
            await b.join(link, 'Pappa')
            await b.shut()
            for g in GAMES:
                await visit(b, g)
            await settings(a)
            await a.press('Ta bort familjen …')
            await a.view('end')
            await a.press('Ta bort familjen')
            await a.view('told')
            for g in GAMES:
                await b.go('', page=f'{g}.html')
                await b.when(f"{SECTION}.includes('borttagen från servern')", f'{g}: the family is gone')
                same(f'{g}: and what was there is there', await has(b, g), wants(g, 'Pappa'))
                await a.go('', page=f'{g}.html')
                same(f'{g}: also on the computer', [await has(a, g), await a.js('KVOT_FAMILY.inspect().home')], [wants(g, 'Pappa'), None])
            await clean(a, b)

        await c.parts(parts, sys.argv[1:], at_once=2)
    c.end()


if __name__ == '__main__':
    asyncio.run(main())
