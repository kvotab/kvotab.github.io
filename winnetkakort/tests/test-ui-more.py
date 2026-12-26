#!/usr/bin/env python3
"""winnetkakort.html in a real browser: what is around the practice.

The day's cards and the goal, the pause, two tabs, a round gone on with, a
minute, a card that turns by itself, piles of one's own and the links to them,
what is printed, the file with the progress, the tables and the calendar, and
the card that stays where it is on a phone. The practice itself is in
test-ui.py; driver.py has what the two share, and says how they run:

    python3 winnetkakort/tests/test-ui-more.py             # or some parts by name

Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import re
import tempfile
import zlib

from driver import IPHONE, KEYBOARD, ON_AN_IPHONE, OWN, URL, count, day, main, rec, store, swedish, table

MESSAGE = '#failureBanner.show .failure-banner-text'  # what notifyUser says
SEEN = "(sel => {{ const e = document.querySelector(sel); return !!e && e.checkVisibility({{ visibilityProperty: true }}); }})('{}')"


# Which pile has the badge "Nästa".
NEXT = "(b => b ? b.closest('.wk-tile').dataset.set : '')(document.querySelector('.wk-tile-next'))"
LEVELS = "[...document.querySelectorAll('#wk-goal .wk-day')].map(d => +d.dataset.level)"
BUTTONS = "[...document.querySelectorAll('#wk-sum-actions button')].map(b => b.textContent)"


async def buttons(page, scope):
    """The buttons there that are on show, the one in colour with a star."""
    return await page.js(f"[...document.querySelectorAll('{scope} button')].filter(b => b.getClientRects().length).map(b => b.textContent + (b.classList.contains('wk-btn-go') ? '*' : ''))")


async def person(page, i):
    await page.ev(f"(s => {{ s.value = '{i}'; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.getElementById('wk-who'))")


# ── The day ─────────────────────────────────────────────────────────────────

async def today(page):
    await page.load()
    page.check('nobody has practised: no day yet, and what a Winnetka card is', [await page.ev(SEEN.format('#wk-today')), await page.ev(SEEN.format('#wk-lead')), await page.ev(NEXT)], [False, True, ''])

    # Two missed and one on its way in the tens, the twos due since yesterday, and the fives begun on next.
    facts = {**table(2, ago=3), **table(10, ago=1), 'mul:3:10': rec('ova', 1), 'mul:4:10': rec('ova', 1), 'mul:5:10': rec('nara', 1)}
    days = {day(-1): {'n': 12, 'k': 10, 't': 1}, day(-2): {'n': 25, 'k': 20, 't': 1}, day(-3): {'n': 10, 'k': 10, 't': 1}, day(-5): {'n': 4, 'k': 4, 't': 1}}
    await page.load(storage=store(facts=facts, days=days, last='t5'))
    page.check('whoever has practised gets the day, and not the introduction', [await page.ev(SEEN.format('#wk-today')), await page.ev(SEEN.format('#wk-lead'))], [True, False])
    page.check('what the day has: the missed, those on their way, the due and new ones up to a round', await page.text('#wk-day-text'),
               '20 kort: 2 svåra, 1 på gång, 10 att repetera och 7 nya ur 5:ans tabell.')
    page.check('the last seven days, today last, by how much was done', await page.js(LEVELS), [0, 1, 0, 2, 3, 2, 0])
    page.check('how far today has come, and the days in a row', await page.text('#wk-goal .wk-goal-text'), 'I dag: 0 av 20 kort · 3 dagar i rad')
    page.check('the dots are said in words too', (await page.ev("document.querySelector('#wk-goal .wk-week').getAttribute('aria-label')")).count(' 25') == 1)
    page.check('one button, in colour', await buttons(page, '#wk-today'), ['Öva dagens kort*'])
    page.check('the pile to go on with says so', await page.ev(NEXT), 't5')
    page.check('the hard ones and those that are due are piles of their own', [await page.text(f'.wk-tile[data-set={i}] .wk-tile-meta') for i in ('svara', 'repetera')], ['2 kort', '10 kort'])
    await page.shot('today.png')
    for count, said in (('-1', '20 kort: 2 svåra, 1 på gång, 10 att repetera och 7 nya'), ('0', '20 kort: 2 svåra, 1 på gång, 10 att repetera och 7 nya'), ('10', '10 kort: 2 svåra, 1 på gång, 5 att repetera och 2 nya'), ('20', '20 kort: 2 svåra, 1 på gång, 10 att repetera och 7 nya')):
        await page.setting('count', count)
        page.check(f'the day is as large as a round, and twenty where a round is {"a minute" if count == "-1" else "a whole pile" if count == "0" else count}', await page.text('#wk-day-text'), f'{said} ur 5:ans tabell.')

    await page.click('#wk-day-go')
    await page.phase('answer')
    keys = await page.js('WK.inspect().keys')
    fives = [k for k in keys if k.endswith(':5') and k != 'mul:5:10']
    page.check('the round is those cards', [len(keys), len(set(keys)), {'mul:3:10', 'mul:4:10', 'mul:5:10', *table(2)} <= set(keys), len(fives)], [20, 20, True, 7])
    page.check('and is called that', await page.text('#wk-round-title'), 'Dagens kort')
    k, n = (await page.round())['key'].split(':')[1:]
    page.check('each card is from its own pile', (await page.text('#wk-band-front')) in (f'{n}:ans tabell', f'{k}:ans tabell'))
    await page.play_round()
    page.check('the goal is reached, and today is in the row', await page.text('#wk-sum-goal .wk-goal-text'), 'I dag: 20 kort – målet är nått! · 4 dagar i rad')
    page.check('today has its tick', (await page.js("[...document.querySelectorAll('#wk-sum-goal .wk-day')].map(d => +d.dataset.level)"))[-1], 3)
    page.check('what is new: the one on its way and the seven', await page.text('#wk-sum-new'), '8 kort till sitter.')
    page.check('gathered cards set no record', 'ekord' in await page.text('#wk-sum-time'), False)
    page.check('and there is more for whoever wants it', await page.js(BUTTONS), ['Öva lite till', 'Välj andra kort'])
    await page.act('wk:home')
    page.check('back home the day has three left', [await page.text('#wk-day-text'), await buttons(page, '#wk-today')], ['3 kort: 3 nya ur 5:ans tabell.', ['Öva lite till*']])
    page.check('the cards missed yesterday rest until tomorrow', await page.js("['mul:3:10', 'mul:4:10'].map(k => WK.inspect().status(k))"), ['nara', 'nara'])

    # Everything there is, known today.
    await page.ev("""(() => { const p = WK.profile(); for (const s of WK_SETS.allSets) for (const f of s.facts) p.facts[f.key] = WK_PLAN.nextRecord(undefined, true, 900, WK.today()); WK.save(); WK_HOME.render(); })()""")
    page.check('nothing to do: it says so, with no button', [await page.text('#wk-day-text'), await buttons(page, '#wk-today'), await page.ev(NEXT)],
               ['Allt du har övat på sitter, och inget behöver repeteras i dag.', [], ''])
    await page.ev(f"WK.profile().facts['mul:3:7'] = {json.dumps(rec('ova', 1))}; WK.save(); WK_HOME.render()")
    await page.act('wk:day')
    await page.play_round()
    page.check('the last card there was for today: no more is offered', await page.js(BUTTONS), ['Välj andra kort'])
    await page.load(storage=store(facts={'mul:3:7': rec('ova', 1)}, last='t7'))
    page.check('one of a kind is said as one', await page.text('#wk-day-text'), '10 kort: 1 svårt och 9 nya ur 7:ans tabell.')
    await page.no_errors()


async def choose(page):
    """What is chosen, and the bar at the foot."""
    await page.load()
    bar = "[document.getElementById('wk-selbar-text').textContent, ...['wk-start', 'wk-print-btn'].map(id => document.getElementById(id).disabled), document.getElementById('wk-clear').hidden]"
    page.check('nothing is chosen: what to do, and nothing to begin, print or clear', await page.js(bar), ['Välj en eller flera högar att öva på.', True, True, True])
    await page.click('.wk-tile[data-set=t2]')
    page.check('a pile, and how many cards', await page.js(bar), ['2:ans tabell · 10 kort', False, False, False])
    await page.click('.wk-tile[data-set=t15]')
    page.check('two that share cards: each card once, and how many at a time', (await page.js(bar))[0], '2:ans tabell, Tabell 1–5 blandat · 50 kort · 20 åt gången')
    await page.click('.wk-tile[data-set=t2]')
    page.check('pressed again it is let go', (await page.js(bar))[0], 'Tabell 1–5 blandat · 50 kort · 20 åt gången')
    await page.choose('t7', 't3', 'lp', 'sm')
    page.check('more than three are counted', (await page.js(bar))[0], '4 högar · 101 kort · 20 åt gången')
    await page.click('#wk-clear')
    page.check('Rensa lets them all go', [(await page.js(bar))[0], await page.ev("document.querySelectorAll('.wk-tile[aria-pressed=true]').length")], ['Välj en eller flera högar att öva på.', 0])

    # The pile of hard cards is gone when the last of them has been right.
    await page.load(storage=store(facts={'mul:3:7': rec('ova', 1)}))
    await page.start('svara')
    await page.play_round()
    await page.act('wk:home')
    page.check('a pile that is no more is not chosen either', await page.js(bar), ['Välj en eller flera högar att öva på.', True, True, True])
    await page.no_errors()


async def goal(page):
    await page.load(storage=store(facts=table(2), days={day(0): {'n': 12, 'k': 12, 't': 30000}}))
    line = '#wk-goal .wk-goal-text'
    page.check('a day begun: how far to the goal; one day is no row', await page.text(line), 'I dag: 12 av 20 kort')
    page.check('the ring has come as far', await page.ev("document.querySelector('#wk-goal .wk-day-now .wk-day-dot').style.getPropertyValue('--part')"), '60%')
    await page.setting('goal', '10')
    page.check('a smaller goal is reached at once', [await page.text(line), (await page.js(LEVELS))[-1]], ['I dag: 12 kort – målet är nått!', 3])
    await page.setting('goal', '40')
    page.check('a larger one is not', [await page.text(line), (await page.js(LEVELS))[-1]], ['I dag: 12 av 40 kort', 2])
    await page.setting('goal', '0')
    page.check('without a goal it only counts', await page.text(line), 'I dag: 12 kort')
    await page.reload()
    page.check('and that is kept', [await page.text(line), (await page.me())['settings']['goal']], ['I dag: 12 kort', 0])
    await page.no_errors()


async def path(page):
    """The pile to go on with, and the star."""
    known = {**table(2), **table(10), **table(5)}
    await page.load(storage=store(facts=known, last='sp'))
    page.check('it stays at the pile one was at last, whatever is known of others', await page.ev(NEXT), 'sp')
    await page.load(storage=store(facts={**known, **table(4), 'mul:1:4': rec('ova'), 'mul:2:4': rec('nara')}, last='t4', best={'t2': 21400}))
    page.check('and until all of it is known', await page.ev(NEXT), 't4')
    page.check('a tile tells how many are known, and shows those on their way', [await page.text('.wk-tile[data-set=t4] .wk-tile-meta'), await page.js("[...document.querySelectorAll('.wk-tile[data-set=t4] .wk-meter span')].map(s => s.style.width)")], ['10 kort · 8 kan', ['80%', '10%']])
    page.check('a pile that sits has a star, one that does not has none',
               await page.js("['t2', 't4'].map(id => !!document.querySelector(`.wk-tile[data-set=${id}] .wk-tile-star`))"), [True, False])
    page.check('how much of the group is known, each card counted once', await page.text('#wk-g-ganger ~ .wk-group-sum'), '38 av 120 kan')
    page.check('only one pile is next', await page.ev("document.querySelectorAll('.wk-tile-next').length"), 1)
    await page.start('t4')
    await page.play_round()
    page.check('with one card only on its way no other pile is offered yet', await page.js(BUTTONS), ['Hela högen igen', 'Välj andra kort'])
    await page.act('wk:repeat')
    await page.play_round()
    page.check('all of it known: so it says, and offers the next on the path', [await page.text('#wk-sum-new'), await page.js(BUTTONS)],
               ['Nu sitter hela högen: 4:ans tabell!', ['Nästa hög: 3:ans tabell →', 'Hela högen igen', 'Välj andra kort']])
    await page.key('Enter')
    await page.phase('answer')
    page.check('Enter begins it', [await page.text('#wk-round-title'), (await page.round())['n']], ['3:ans tabell', 10])
    await page.play_card()
    await page.act('wk:quit')
    page.check('and it is where one is', await page.ev(NEXT), 't3')
    await page.no_errors()


# ── The pause ───────────────────────────────────────────────────────────────

PAUSED = "[WK.inspect().round.paused, getComputedStyle(document.getElementById('wk-deck')).visibility, document.getElementById('wk-paused').checkVisibility(), document.activeElement.id, document.getElementById('wk-pause').getAttribute('aria-pressed')]"
ON, OFF = [True, 'hidden', True, 'wk-resume', 'true'], [False, 'visible', False, 'wk-input', 'false']


async def away(page, gone):
    """The page out of sight, as when the phone is locked, or in sight again."""
    await page.ev("(gone => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => gone }); document.dispatchEvent(new Event('visibilitychange')); })(%s)" % json.dumps(gone))


async def pause(page):
    await page.load()
    await page.start('t7')
    page.check('a round begins with the clock running', await page.js(PAUSED), OFF)
    await page.type('4')
    await page.skip(2000)
    await page.key('Escape')
    page.check('Esc hides the card, stops the clock and puts the keyboard on Fortsätt', await page.js(PAUSED), ON)
    clock = (await page.round())['clock']
    await page.skip(600000)
    page.check('ten minutes later the clock is where it was', (await page.round())['clock'], clock)
    await page.type('9')
    page.check('nothing is typed meanwhile', await page.ev("document.getElementById('wk-input').value"), '4')
    await page.shot('paused.png')
    await page.key('Enter')
    page.check('Enter goes on, the keyboard back in the answer', await page.js(PAUSED), OFF)
    page.check('and what was typed is there', await page.ev("document.getElementById('wk-input').value"), '4')
    await page.key('Backspace')
    after = await page.play_card(advance=False)
    page.check('the card was never slow', [after['kan'], 2000 <= after['respMs'] < 4000], [1, True])

    # A right answer is on its way to its pile when the pause comes.
    await page.key('p')
    await page.skip(60000)
    page.check('P pauses too, and the card stays', [(await page.round())['paused'], await page.until('WK.inspect().round.i', 1, seconds=1)], [True, 0])
    await page.key('p')
    await page.skip(400)
    page.check('P again, and it goes on by itself', await page.until('WK.inspect().round.i', 1), 1)
    await page.phase('answer')
    await page.click('#wk-pause')
    page.check('the button does the same', await page.js(PAUSED), ON)
    await page.click('#wk-pause')
    page.check('both ways', await page.js(PAUSED), OFF)

    # Another app, another tab.
    await away(page, True)
    page.check('out of sight it pauses by itself', (await page.round())['paused'])
    await page.skip(60000)
    await away(page, False)
    page.check('and waits, in sight again, until somebody is there', await page.js(PAUSED), ON)
    await page.click('#wk-resume')
    after = await page.play_card(advance=False)
    page.check('the minute away is not counted', [after['kan'], after['respMs'] < 6000], [2, True])
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 2)

    # A wrong card, which waits: the keyboard comes back to Nästa kort.
    await page.play_card('999', advance=False)
    await page.turned()
    await page.key('Escape')
    await page.ev("document.getElementById('wk-next').click()")
    page.check('paused, a card waits even for its button', [(await page.round())[x] for x in ('phase', 'i')], ['feedback', 2])
    await page.key('Escape')
    page.check('after a miss the keyboard is back on Nästa kort', await page.ev("document.activeElement.id"), 'wk-next')
    await page.ev("document.activeElement.blur()")
    await page.turned()
    await page.key('Enter')
    page.check('and Enter goes on with the keyboard on nothing at all', await page.until('WK.inspect().round.i', 3), 3)
    await page.act('wk:quit')

    await page.setting('mode', 'vand')
    await page.start()
    await page.key('Escape')
    await page.key(' ')
    r = await page.round()
    page.check('Space goes on and does not turn the card', [r['paused'], r['phase']], [False, 'answer'])
    await page.key('Escape')
    await page.ev("document.activeElement.blur()")
    await page.key(' ')
    r = await page.round()
    page.check('so it does with the keyboard on nothing at all', [r['paused'], r['phase']], [False, 'answer'])
    await page.key(' ')
    await page.flipped()
    await page.key('Escape')
    await page.key('k')
    await page.ev("document.querySelector('.wk-btn-kan').click()")
    page.check('paused, neither K nor the button puts a card away', [(await page.round())[x] for x in ('phase', 'kan')], ['judge', 0])
    await page.key('Escape')
    await page.key('k')
    page.check('and then it does', await page.until('WK.inspect().round.kan', 1), 1)
    await page.no_errors()


# ── Two tabs ────────────────────────────────────────────────────────────────

FACTS = "Object.keys(WK.inspect().store.profiles.{}.facts).length"


async def tabs(page):
    await page.load(storage=store(others=[{'name': 'Otto'}]))
    other = await page.beside()
    try:
        await other.size(1200, 800)
        await other.go()
        await page.start('t2')
        for _ in range(3):
            await page.play_card()
        page.check('what is answered in one tab is there in the other', await other.until(FACTS.format('p1'), 3), 3)
        await person(other, 'p2')
        await other.start('t3')
        for _ in range(2):
            await other.play_card()
        page.check("and the other way, without either's being lost", [await page.until(FACTS.format('p2'), 2), await page.ev(FACTS.format('p1'))], [2, 3])
        await page.play_card()
        page.check('each goes on as whoever practises there', [await other.until(FACTS.format('p1'), 4), await other.ev(FACTS.format('p2')), await page.ev('WK.inspect().store.current'), await other.ev('WK.inspect().store.current')], [4, 2, 'p1', 'p2'])
        await other.act('wk:quit')
        await other.setting('limit', '12')
        page.check('a setting there is for the one who is there', [await page.until("WK.inspect().store.profiles.p2.settings.limit", 12), (await page.me())['settings']['limit']], [12, 5])
        await person(other, 'p1')
        await other.setting('pad', 'pa')
        await page.need("WK.inspect().store.profiles.p1.settings.pad", 'pa')
        await page.play_card()
        page.check('the key pad, chosen there in the middle of a round, comes with the next one',
                   await page.js("[document.getElementById('wk-numpad').hidden, document.getElementById('wk-input').inputMode, !!document.querySelector('#wk-actions .wk-btn-go')]"), [True, 'decimal', True])
        await other.ev("document.querySelector('#wk-looks [data-look=natt]').click()")
        page.check('nor is a look, and it is seen in the middle of a card', [await page.until("document.documentElement.dataset.look", 'natt'), (await page.round())['phase']], ['natt', 'answer'])
        await other.ev("document.getElementById('wk-remove').click(); document.getElementById('wk-remove').click()")
        page.check('somebody removed there: the round here is let go, and nothing is put on anybody else',
                   [await page.until(SEEN.format('#wk-home')), await page.js('WK.inspect().round'), await page.ev('WK.inspect().store.current'), await page.ev(FACTS.format('p2'))], [True, None, 'p2', 2])
        await other.ev("document.getElementById('wk-newwho').value = 'Kim'; document.querySelector('[data-on-click=\"wk:addPerson\"]').click()")
        await page.need("document.getElementById('wk-who').options.length", 2)
        await person(page, await other.ev('WK.inspect().store.current'))
        await page.ev("document.getElementById('wk-settings').open = true; document.getElementById('wk-rename-btn').click(); document.getElementById('wk-called').value = 'Kaj'")
        await other.setting('limit', '8')
        page.check('a name that is being written stays while something else is changed there', [await page.until("WK.inspect().store.profiles[WK.inspect().store.current].settings.limit", 8), await page.js("[document.getElementById('wk-rename').hidden, document.getElementById('wk-called').value]")], [8, [False, 'Kaj']])
        await other.ev("document.getElementById('wk-remove').click(); document.getElementById('wk-remove').click()")
        page.check('and when they are removed there it is nobody else who gets it', [await page.until("document.getElementById('wk-rename').hidden"), await page.js("Object.values(WK.inspect().store.profiles).map(p => p.name)")], [True, ['Otto']])
        page.check('no script errors in the other tab', other.errors, [])
    finally:
        await other.close()
    # A pile taken away while its cards are asked.
    await page.load(storage=store(own=OWN))
    other = await page.beside()
    try:
        await other.size(1200, 800)
        await other.go()
        await page.start('e2')
        await other.ev("(b => { b.click(); b.click(); })(document.querySelector('[data-set=e2][data-on-click=\"wk:dropPile\"]'))")
        await page.need('WK.inspect().store.own.length', 1)
        await page.play_round()
        page.check('a pile removed there: the round with it goes on to its end', [await page.text('#wk-sum-kan'), await page.js(BUTTONS)], ['2', ['Hela högen igen', 'Välj andra kort']])
        page.check('and leaves no record of it', (await page.me())['best'], {})
    finally:
        await other.close()
    await page.no_errors()


async def memory(page):
    """Where nothing can be stored, and coming back into view."""
    await page.load(storage=store(facts=table(2)))
    await page.ev("""(set => { Storage.prototype.setItem = function (k, v) { if (k === 'winnetkakort.v1') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; })(Storage.prototype.setItem)""")
    await page.start('t3')
    await page.play_card()
    page.check('progress that cannot be stored: it is said', await page.text(MESSAGE), 'Framstegen kan inte sparas i den här webbläsaren. De finns kvar tills du stänger sidan.')
    await away(page, True)
    await away(page, False)
    await page.key('Enter')  # goes on: coming back paused it
    page.check('and what is in memory stays when the tab is come back to', await page.ev(FACTS.format('p1')), 11)
    await page.ev("document.getElementById('failureBanner').classList.remove('show')")
    await page.play_card()
    page.check('it is said once', [await page.text(MESSAGE), await page.ev(FACTS.format('p1'))], [None, 12])
    await page.ev("(get => { Storage.prototype.getItem = function (k) { return k === 'winnetkakort.v1' ? '{\"profiles\":{\"p1\":{\"name\":\"Elsa\"}}}' : get.call(this, k); }; })(Storage.prototype.getItem)")
    await away(page, True)
    await away(page, False)
    page.check('and it stays even where another tab has stored something', await page.ev(FACTS.format('p1')), 12)

    await page.load(storage=store(facts=table(2)))
    await page.ev("document.querySelector('.wk-tile[data-set=t2]').focus()")
    await away(page, True)
    await away(page, False)
    page.check('nothing new: the view is not drawn again, the keyboard stays where it was', await page.ev("document.activeElement.dataset.set"), 't2')
    await page.ev(f"localStorage.setItem('winnetkakort.v1', {json.dumps(json.dumps(store(facts=table(3))))}); window.dispatchEvent(new PageTransitionEvent('pageshow', {{ persisted: true }}))")
    page.check('a page the browser kept while another was looked at reads what is new', await page.js("['t2', 't3'].map(id => document.querySelector(`.wk-tile[data-set=${id}] .wk-tile-meta`).textContent)"), ['10 kort', '10 kort · 10 kan'])
    await page.ev("window.__real = Date; Date = class extends window.__real { constructor(...a) { super(...(a.length ? a : [window.__real.now() + 86400000])); } static now() { return window.__real.now() + 86400000; } }")
    await away(page, True)
    await away(page, False)
    page.check('the next morning it is', await page.ev("document.querySelector('#wk-goal .wk-day-now').title.split(':')[0] === WK_PLAN.dayName(WK_PLAN.dayOf(new Date()))"))
    await page.no_errors()


# ── A round gone on with ────────────────────────────────────────────────────

async def later(page):
    await page.load()
    await page.start('t7')
    await page.act('wk:quit')
    page.check('left before a card is answered: nothing to go on with, and no pile is next', [await page.ev(SEEN.format('#wk-today')), (await page.me())['round'], await page.ev(NEXT)], [False, None, ''])
    await page.start('t7')
    keys = await page.js('WK.inspect().keys')
    await page.play_card('999')
    await page.play_card('998')
    await page.play_card()
    before = await page.round()
    await page.act('wk:quit')
    page.check('left in the middle: how much is left, and of what', await page.text('#wk-goon-text'), 'Du har 7 kort kvar i 7:ans tabell.')
    page.check('what is begun is in colour, before what is new', await buttons(page, '#wk-today'), ['Fortsätt*', 'Släpp', 'Öva dagens kort'])
    await page.reload()
    page.check('a reload later it is there', await page.text('#wk-goon-text'), 'Du har 7 kort kvar i 7:ans tabell.')
    await page.click('#wk-goon-go')
    await page.phase('answer')
    r = await page.round()
    page.check('it goes on where it was: the card, the piles and the time', [*(r[k] for k in ('i', 'n', 'kan', 'ova', 'kind')), abs(r['respMs'] - before['respMs']) <= 3], [3, 10, 1, 2, 'hog', True])  # each card's time is kept in whole milliseconds
    page.check('in the order it had', await page.js('WK.inspect().keys'), keys)
    page.check('under its name', [await page.text('#wk-round-title'), await page.text('#wk-round-count')], ['7:ans tabell', 'Kort 4 av 10'])
    await page.play_round()
    page.check('the end of it has all of it', [await page.text('#wk-sum-kan'), await page.text('#wk-sum-ova'), await page.text('#wk-sum-new')], ['8', '2', '8 kort till sitter: nu kan du 8 av 10 i 7:ans tabell.'])
    page.check('what was typed before it was left too', sorted(re.findall(r'\((.*?)\)', await page.text('#wk-sum-list'))), ['du skrev 998', 'du skrev 999'])
    page.check('and nothing is left to go on with', (await page.me())['round'], None)

    await page.act('wk:again')
    await page.phase('answer')
    await page.play_card()
    await page.act('wk:quit')
    page.check('a round of the missed is gone on with as that', await page.text('#wk-goon-text'), 'Du har 1 kort kvar i Öva mer · 7:ans tabell.')
    await page.start('t3')
    await page.act('wk:quit')
    page.check('another pile only looked at leaves it', await page.text('#wk-goon-text'), 'Du har 1 kort kvar i Öva mer · 7:ans tabell.')
    await page.act('wk:letGo')
    page.check('Släpp lets it go, and the day has the colour', [await page.ev(SEEN.format('#wk-goon')), await buttons(page, '#wk-today'), (await page.me())['round'], await page.ev('document.activeElement.id')],
               [False, ['Öva dagens kort*'], None, 'wk-day-go'])

    # What was pressed to go on is not there when the round is over: the keyboard is in the view all the same.
    await page.start('t4')
    await page.play_card()
    await page.act('wk:quit')
    await page.ev("document.getElementById('wk-goon-go').focus()")
    await page.key('Enter')
    await page.phase('answer')
    await page.play_round()
    await page.act('wk:home')
    page.check('back from it the keyboard is in the view', await page.ev('document.activeElement.id'), 'wk-home')

    # A clean pile in two sittings is a record, with the time of both.
    await page.start('t2')
    await page.skip(3000)
    for _ in range(3):
        await page.play_card()
    await page.act('wk:quit')
    await page.act('wk:goOn')
    await page.phase('answer')
    await page.play_round()
    best = (await page.me())['best'].get('t2', 0)
    page.check('all right in two sittings is a record, with the time of both', [(await page.text('#wk-sum-time')).endswith('Det är ditt rekord för den här högen.'), 3000 <= best < 8000], [True, True])

    round_ = {'d': day(-1), 'kind': 'hog', 'ids': ['t7'], 'mode': 'skriv', 'news': 0, 'done': [['mul:1:7', 'c', 1, 900, '', 0]], 'left': ['mul:2:7']}
    await page.load(storage=store(facts={'mul:1:7': rec(ago=1)}, round=round_))
    page.check("yesterday's is not offered", await page.ev(SEEN.format('#wk-goon')), False)
    await page.load(storage=store(facts={'mul:1:7': rec()}, round={**round_, 'd': day(), 'ids': ['e9']}))
    page.check('nor one with a pile that is gone', await page.ev(SEEN.format('#wk-goon')), False)
    await page.load(storage=store(own=OWN, facts={'mul:1:7': rec()}, round={**round_, 'd': day(), 'ids': ['e2'], 'left': ['egen:hur många ben har en katt?=4']}))
    page.check('nor one with none of its cards left in the pile', await page.ev(SEEN.format('#wk-goon')), False)
    await page.load(storage=store(facts={'mul:1:7': rec()}, round={**round_, 'd': day(), 'ids': ['e9', 't7']}))
    page.check('with one of two piles gone it is a round of the other', await page.text('#wk-goon-text'), 'Du har 1 kort kvar i 7:ans tabell.')
    await page.load(storage=store(facts={'mul:1:7': rec()}, round={**round_, 'd': day(), 'done': [['mul:1:7', 'c', 1, 75000, '', 0]]}))
    await page.act('wk:goOn')
    await page.phase('answer')
    page.check('the clock goes on from where it stood', await page.ev("['1:15', '1:16'].includes(document.getElementById('wk-round-time').textContent)"))
    await page.no_errors()


async def altered(page):
    """A pile of one's own that is another when a round of it is gone on with."""
    own = [{'id': 'e1', 'name': 'Läxa', 'text': '7 · 8\n7 · ? = 56\n3 + 4'}]
    facts = {'mul:7:8': rec(), 'add:3:4': rec()}
    begun = {'d': day(), 'kind': 'hog', 'ids': ['e1'], 'mode': 'skriv', 'news': 0, 'done': [['add:3:4', 'c', 1, 900, '', 0]], 'left': ['mul:7:8', 'mul:7:8']}
    best = "[document.getElementById('wk-sum-time').textContent.includes('ekord'), Object.keys(WK.inspect().store.profiles.p1.best)]"

    async def rest():
        """The cards left, by what they ask for; then the end of the round."""
        await page.act('wk:goOn')
        asked = []
        for _ in range((await page.round())['n'] - (await page.round())['i']):
            await page.phase('answer')
            r = await page.round()
            asked.append(f"{r['key']} {r['form']}")
            await page.play_card()
        await page.need("!document.getElementById('wk-summary').hidden")
        return sorted(asked)

    await page.load(storage=store(own=own, facts=facts, round=begun))
    page.check('7 · 8 and 7 · ? = 56 are two cards, and each is asked', await rest(), ['mul:7:8 b', 'mul:7:8 c'])
    page.check('the whole of the pile: a record', await page.js(best), [True, ['e1']])
    await page.load(storage=store(own=own, facts=facts, round={**begun, 'done': [['mul:7:8', 'b', 1, 900, '', 0]], 'left': ['add:3:4', 'mul:7:8']}))
    page.check('the one that is done is not asked again', await rest(), ['add:3:4 c', 'mul:7:8 c'])

    await page.load(storage=store(own=[{**own[0], 'name': 'Läxan'}], facts=facts, round=begun))
    page.check('another name since: the round has it too', await page.text('#wk-goon-text'), 'Du har 2 kort kvar i Läxan.')
    await rest()
    page.check('and it is a record all the same', await page.js(best), [True, ['e1']])
    await page.load(storage=store(own=own, facts=facts, round=begun))
    await page.click('[data-set=e1][data-on-click="wk:editPile"]')
    await page.paste('\n9 · 9')
    await page.click('#wk-ed-save')
    page.check('another card since: it is what was begun that is gone on with', [await page.text('#wk-goon-text'), await rest()], ['Du har 2 kort kvar i Läxa.', ['mul:7:8 b', 'mul:7:8 c']])
    page.check('and no record for the pile it is now', await page.js(best), [False, []])
    await page.load(storage=store(own=[{**own[0], 'text': '9 · 9'}], facts=facts, round={**begun, 'left': ['mul:7:8']}))
    page.check('a card taken out of it that the page has too is asked all the same', await rest(), ['mul:7:8 c'])

    # The next pile gets the number of the one that is gone.
    await page.load(storage=store(own=own, facts=facts, round=begun))
    for _ in range(2):
        await page.click('[data-set=e1][data-on-click="wk:dropPile"]')
    await page.click('#wk-newpile')
    await page.type('Ny läxa')
    await page.click('#wk-ed-text')
    await page.paste('7 · 8\n6 · 9')
    await page.click('#wk-ed-save')
    page.check('a pile written after one is removed is not taken for it', await page.js("[WK.inspect().store.own.map(o => o.id + ' ' + o.name), !document.getElementById('wk-goon').hidden]"), [['e1 Ny läxa'], False])
    await page.no_errors()


# ── A minute ────────────────────────────────────────────────────────────────

async def end_minute(page):
    """Use up all but three seconds of the minute with this card, and let the
    clock end it; which card it was, a slow one."""
    slow = (await page.round())['key']
    await page.skip((await page.round())['left'] - 3000)
    await page.play_card(advance=False)
    await page.turned()
    await page.key('Enter')
    await page.phase('answer')
    await page.skip(3000)
    page.check('the clock ends it by itself, with a card up', await page.until("!document.getElementById('wk-summary').hidden"), True)
    return slow


async def minute(page):
    round_ = {'d': day(), 'kind': 'hog', 'ids': ['t7'], 'mode': 'skriv', 'news': 0, 'done': [['mul:1:7', 'c', 1, 900, '', 0]], 'left': ['mul:2:7', 'mul:3:7']}
    await page.load(storage=store(facts={'mul:1:7': rec()}, round=round_))
    await page.setting('count', '-1')
    page.check('the settings line says so', await page.text('#wk-settings-sum'), 'Skriv svaret · snabbt inom 5 s · en minut')
    await page.choose('t2')
    page.check('and the bar at the foot', await page.text('#wk-selbar-text'), '2:ans tabell · 10 kort · en minut')
    await page.start()
    page.check('a minute on the clock, nothing right yet, and no tips', [await page.text('#wk-round-count'), await page.text('#wk-round-time'), 'Tips' in await page.text('#wk-actions')], ['0 rätt', '1:00', False])
    await page.key('t')
    page.check('nor by the T key', await page.ev("document.getElementById('wk-hint').hidden"))
    for i in range(22):
        if i == 4:
            missed = {(await page.round())['key']}
        await page.play_card('999' if i == 4 else None)
    keys = await page.js('WK.inspect().keys')
    page.check('it goes round the pile, all of it each time', [len(set(keys[i:i + 10])) for i in (0, 10, 20)], [10, 10, 10])
    page.check('and never the same card twice running', [i for i in range(1, len(keys)) if keys[i] == keys[i - 1]], [])
    page.check('the right ones are counted', await page.text('#wk-round-count'), '21 rätt')
    missed.add((await page.round())['key'])
    await page.skip(6000)
    i = (await page.play_card(advance=False))['i']
    since = await page.ev('performance.now()')
    await page.skip(700)
    page.check('a right one that was slow counts, and is no wait either', [await page.until('WK.inspect().round.i', i + 1), await page.text('#wk-round-count'), await page.ev('performance.now()') - since < 2500], [i + 1, '22 rätt', True])  # by the page's own clock
    await page.phase('answer')
    await page.skip((await page.round())['left'] - 15000)
    page.check('the clock goes down', await page.until("['0:14', '0:15'].includes(document.getElementById('wk-round-time').textContent)"))
    page.check('and the line with it: three quarters gone', await page.until("Math.abs(parseFloat(document.getElementById('wk-line').style.width) - 75) < 3"))
    missed.add(await end_minute(page))
    again = 'Öva på kortet igen' if len(missed) == 1 else f'Öva på de {len(missed)} korten igen'
    page.check('how many right', [await page.text('#wk-sum-title'), await page.text('#wk-sum-ova')], ['23 rätt på en minut', '3'])
    page.check('how many cards, and the record', re.sub(r'\d+,\d', 'T', await page.text('#wk-sum-time')), '24 kort, i snitt T s per kort. Det är ditt rekord på en minut för den här högen.')
    page.check('another minute is offered', await page.js(BUTTONS), [again, 'En minut till', 'Välj andra kort'])
    page.check('the round begun before it is still there', len(((await page.me())['round'] or {}).get('left', [])), 2)
    await page.act('wk:again')
    await page.phase('answer')
    page.check('the missed ones again are a round like any other', (await page.round())['kind'], 'igen')
    await page.act('wk:quit')
    await page.start('t2')
    await page.play_card()
    await page.key('Escape')
    await page.skip(90000)
    page.check('a minute that is paused does not run out', [await page.until("!document.getElementById('wk-summary').hidden", seconds=1), (await page.round())['left'] > 50000], [False, True])
    await page.key('Escape')
    await page.skip((await page.round())['left'])
    page.check('gone on with, it ends by itself', await page.until("!document.getElementById('wk-summary').hidden"))
    page.check('fewer right: the record is told, and stays', [(await page.text('#wk-sum-time')).endswith('Rekordet är 23.'), (await page.me())['minute']], [True, {'t2': 23}])
    await page.act('wk:home')
    page.check('the tile has it', (await page.text('.wk-tile[data-set=t2] .wk-tile-meta')).endswith(' · 23 på en minut'))
    page.check('and the round begun before can be gone on with', await page.text('#wk-goon-text'), 'Du har 2 kort kvar i 7:ans tabell.')

    # The day's cards are gone through once, whatever a round is.
    await page.act('wk:day')
    await page.phase('answer')
    page.check("the day's cards are no minute", [(await page.round())['kind'], (await page.text('#wk-round-count')).split(' ')[0]], ['hog', 'Kort'])
    await page.act('wk:quit')

    # Cards that leave the pile as they are answered: the minute goes on with those it began with.
    await page.load(storage=store(settings={'count': -1, 'limit': 0}, facts={**table(2), 'mul:3:2': rec('ova'), 'mul:4:2': rec('ova')}))
    await page.start('svara')
    for _ in range(5):
        await page.play_card()
    page.check('a minute with two hard cards goes on after both have been right', [(await page.round())['i'], sorted(set(await page.js('WK.inspect().keys')))], [5, ['mul:3:2', 'mul:4:2']])
    for _ in range(4):  # the two come in turn, so one of them is missed twice
        await page.play_card('999' if (await page.round())['key'] == 'mul:3:2' else None)
    await end_minute(page)
    page.check('a card missed twice is one card to practise', [await page.text('#wk-sum-ova'), (await page.js(BUTTONS))[0]], ['2', 'Öva på kortet igen'])
    page.check('and no record is set with gathered cards', ['ekord' in await page.text('#wk-sum-time'), (await page.me())['minute']], [False, {}])
    await page.act('wk:repeat')
    await page.phase('answer')
    page.check('another minute with them, though they are hard no more', [(await page.round())['kind'], await page.text('#wk-round-title')], ['minut', 'Mina svåra kort'])
    await page.act('wk:quit')
    await page.start('t2', 't3')
    await page.play_card()
    await end_minute(page)
    page.check('nor with two piles: a record is one pile\'s', ['ekord' in await page.text('#wk-sum-time'), (await page.me())['minute']], [False, {}])
    await page.act('wk:home')
    await page.setting('mode', 'vand')
    await page.start('t2')
    await page.skip(5000)
    await page.key(' ')
    await page.flipped()
    await page.skip(20000)
    page.check('a card that is turned has used what it used, and no more', await page.until("['0:54', '0:55'].includes(document.getElementById('wk-round-time').textContent)"))
    await page.key('k')
    page.check('Vänd kortet for a minute: the ones known are counted', await page.until("document.getElementById('wk-round-count').textContent", '1 rätt'), '1 rätt')
    page.check('and the time until the card was turned, not what it took to say how it went', 5000 <= (await page.round())['respMs'] < 9000)
    await page.phase('answer')
    await page.key(' ')
    await page.flipped()
    await page.key('ö')
    await page.need('WK.inspect().round.i', 2)
    page.check('and not those one did not know', await page.text('#wk-round-count'), '1 rätt')

    # The record is one to beat.
    await page.load(storage=store(settings={'count': -1}, facts=table(2), minute={'t2': 1}))
    await page.start('t2')
    for right, said in ((1, 'Rekordet är 1.'), (2, 'Nytt rekord! Förra var 1.')):
        for _ in range(right):
            await page.play_card()
        await page.skip((await page.round())['left'])
        await page.need("!document.getElementById('wk-summary').hidden")
        page.check(f'{right} right where the record is one', [(await page.text('#wk-sum-time')).endswith(said), (await page.me())['minute']], [True, {'t2': right}])
        await page.act('wk:repeat')
        await page.phase('answer')
    await page.no_errors()


# ── The card that turns by itself ───────────────────────────────────────────

async def by_itself(page):
    async def turn():
        """A right answer, without Enter, and the next card."""
        r = await page.round()
        await page.type(swedish(r['answer']))
        await page.phase('feedback')
        await page.key('Enter')
        await page.need(f"(r => r.i > {r['i']} && r.phase === 'answer')(WK.inspect().round)")

    await page.load()
    turned = "WK.inspect().round.phase"
    await page.ev("document.getElementById('wk-settings').open = true")
    page.check('only for answers that are written', [await page.ev(SEEN.format('#wk-direkt')), await page.ev("(document.querySelector('input[name=mode][value=vand]').click(), " + SEEN.format('#wk-direkt') + ")")], [True, False])
    await page.hidden('the settings, with Vänd kortet')
    await page.setting('mode', 'skriv')
    await page.click('#wk-direkt input')
    page.check('it is kept', (await page.me())['settings']['direkt'])
    await page.start('t7')
    while (await page.round())['answer'] < 10:
        await turn()
    r = await page.round()
    answer = str(r['answer'])
    await page.type(answer[0])
    page.check('one digit of two: it waits', await page.ev(turned), 'answer')
    await page.key('Backspace')
    await page.type(answer)
    page.check('the last digit turns the card, without Enter', [await page.until(turned, 'feedback'), (await page.round())['kan']], ['feedback', r['kan'] + 1])
    await page.key('Enter')
    await page.need('WK.inspect().round.i', r['i'] + 1)
    await page.phase('answer')
    while (await page.round())['answer'] < 10:
        await turn()
    r = await page.round()
    await page.type('99')
    page.check('a wrong one turns it as well', [await page.until(turned, 'feedback'), (await page.round())['ova']], ['feedback', r['ova'] + 1])
    await page.act('wk:quit')

    await page.start('t10')
    while (await page.round())['answer'] != 100:
        await turn()
    await page.type('10')
    page.check('two digits of three: it waits', await page.ev(turned), 'answer')
    await page.act('wk:quit')
    await page.setting('count', '0')
    await page.start('tiop')
    while float((await page.round())['answer']).is_integer():
        await turn()
    text = swedish((await page.round())['answer'])
    for ch in text[:-1]:
        await page.type(ch)
    page.check('a comma is no digit', await page.ev(turned), 'answer')
    await page.type(text[-1])
    page.check('and the last decimal turns it', [await page.until(turned, 'feedback'), (await page.text('#wk-verdict'))], ['feedback', '✓ Rätt'])
    await page.act('wk:quit')
    await page.start('neg')
    await page.type('123456')
    page.check('where the answer may be below zero it waits for Enter: the sign can come last', await page.ev(turned), 'answer')
    await page.act('wk:quit')
    await page.setting('pad', 'pa')
    await page.start('t2')
    for ch in str((await page.round())['answer']):
        await page.click(f'#wk-numpad [data-key="{ch}"]')
    page.check('the key pad does it too', [await page.until(turned, 'feedback'), (await page.round())['kan']], ['feedback', 1])
    await page.no_errors()


# ── Piles of one's own ──────────────────────────────────────────────────────

async def own(page):
    await page.load()
    page.check('the group for them is last while it is empty', await page.ev("[...document.querySelectorAll('.wk-fold')].pop().textContent"), 'Mina högar')
    await page.click('#wk-newpile')
    page.check('a box to write in, nothing to save yet', await page.js("[document.getElementById('wk-editor').open, document.activeElement.id, document.getElementById('wk-ed-title').textContent, document.getElementById('wk-ed-count').textContent, document.getElementById('wk-ed-save').disabled]"),
               [True, 'wk-ed-called', 'Ny hög', 'Inga kort än.', True])
    await page.type('Läxa vecka 51')
    await page.click('#wk-ed-text')
    await page.paste('7 · 8\n45+38\n25 % av 80\nHur många ben har en spindel? = 8\n7 x\n5 · 5 = 26\n6-7 · 8-9')
    page.check('the cards as they were understood, the same one once', await page.js("[document.getElementById('wk-ed-count').textContent, [...document.querySelectorAll('#wk-ed-cards li')].map(l => l.textContent)]"),
               ['7 kort', ['7 · 8 = 56', '45 + 38 = 83', '25\u00a0% av 80 = 20', 'Hur många ben har en spindel? 8', '6 · 8 = 48', '6 · 9 = 54', '7 · 9 = 63']])
    page.check('and the lines that were not, by number and why', await page.js("[...document.querySelectorAll('#wk-ed-errors li')].map(l => l.textContent)"),
               ['Rad 5, ”7 x”, behöver ett = och ett svar.', 'Rad 6, ”5 · 5 = 26”, blir 25, inte 26.'])
    await page.shot('editor.png')
    await page.key('Escape')
    page.check('Esc does not throw it away: it says how', [await page.ev("document.getElementById('wk-editor').open"), await page.ev(SEEN.format('#wk-ed-leave'))], [True, True])
    await page.key('Escape')
    await page.key('Escape')
    page.check('nor the second time, nor the third', await page.js("[document.getElementById('wk-editor').open, document.getElementById('wk-ed-called').value]"), [True, 'Läxa vecka 51'])
    # A phone's way back can be held once only.
    await page.ev("document.getElementById('wk-editor').requestClose(); document.getElementById('wk-editor').close()")
    await page.click('#wk-newpile')
    page.check('closed all the same, by a phone, it is all there when the box is opened again',
               await page.js("[document.getElementById('wk-ed-called').value, document.getElementById('wk-ed-text').value.split('\\n').length, document.getElementById('wk-ed-count').textContent, document.getElementById('wk-ed-leave').hidden]"), ['Läxa vecka 51', 7, '7 kort', True])
    await page.click('#wk-editor .wk-btn-quiet')
    page.check('Avbryt does', [await page.ev("document.getElementById('wk-editor').open"), await page.ev('WK.inspect().store.own.length')], [False, 0])
    await page.click('#wk-newpile')
    page.check('and the next time the box is empty', await page.js("['called', 'text'].map(x => document.getElementById('wk-ed-' + x).value)"), ['', ''])
    await page.key('Escape')
    page.check('Esc closes an untouched box', await page.ev("document.getElementById('wk-editor').open"), False)

    await page.click('#wk-newpile')
    await page.type('Läxan')
    await page.click('#wk-ed-text')
    await page.paste('7 · 8\nHur många ben har en spindel? = 8')
    await page.click('#wk-ed-save')
    page.check('saved: first among the groups, chosen, with the keyboard on it',
               [await page.ev("document.querySelector('.wk-fold').textContent"), await page.text('#wk-selbar-text'), await page.ev("document.activeElement.dataset.set"), await page.js('WK.inspect().store.own')],
               ['Mina högar', 'Läxan · 2 kort', 'e1', [{'id': 'e1', 'name': 'Läxan', 'text': '7 · 8\nHur många ben har en spindel? = 8'}]])
    await page.click('#wk-start')
    tips = {}
    for _ in range(2):
        await page.phase('answer')
        r = await page.round()
        tips[r['key'].split(':')[0]] = await page.ev("document.querySelector('[data-on-click=\"wk:hint\"]').disabled")
        if r['key'].startswith('egen'):
            await page.key('t')
            page.check('T gives no tip where there is none, and costs nothing', await page.ev("document.getElementById('wk-hint').hidden"))
            page.check('the card has the question as it was written, and the pile over it', [await page.text('#wk-eq'), await page.text('#wk-band-front')], ['Hur många ben har en spindel?', 'Läxan'])
        await page.play_card()
    page.check('a card that is the page\'s own too has its tip, one of one\'s own has none', tips, {'mul': False, 'egen': True})
    page.check('both in Kan', [await page.text('#wk-sum-kan'), await page.ev("WK.inspect().status('mul:7:8')")], ['2', 'kan'])
    await page.act('wk:home')
    page.check('7 · 8 counts in the table as well', await page.ev("(document.querySelector('[data-grid=ganger]').click(), document.querySelector('.wk-cell[data-key=\"mul:7:8\"]').dataset.status)"), 'kan')
    page.check('the pile has its record and its star', [' · rekord 0:0' in await page.text('.wk-tile[data-set=e1] .wk-tile-meta'), await page.ev("!!document.querySelector('.wk-tile[data-set=e1] .wk-tile-star')")], [True, True])
    page.check('a pile of one\'s own is no step on the way: the page\'s own with the card answered last is', await page.ev(NEXT), 't8')

    edit = '[data-set=e1][data-on-click="wk:editPile"]'
    await page.click(edit)
    page.check('Ändra opens it, the keyboard after the last line', await page.js("[document.getElementById('wk-ed-title').textContent, document.activeElement.id, document.getElementById('wk-ed-text').selectionStart]"), ['Ändra högen', 'wk-ed-text', 39])
    await page.click('#wk-ed-called')
    await page.type('!')
    await page.click('#wk-ed-save')
    page.check('another name: the record stays', [await page.text('.wk-tile[data-set=e1] .wk-tile-title'), list((await page.me())['best'])], ['Läxan! ★', ['e1']])
    await page.click(edit)
    await page.ev("document.getElementById('wk-ed-text').select()")
    await page.paste('Hur många ben har en spindel? = 8\n7 · 8')
    await page.click('#wk-ed-save')
    page.check('nor does another order cost it', [(await page.me())['best'].keys() == {'e1'}, await page.ev("WK.store().own[0].text.split('\\n')[1]")], [True, '7 · 8'])
    await page.click(edit)
    await page.paste('\n8 · 7')
    await page.click('#wk-ed-save')
    page.check('other cards: it was for those there were', [(await page.text('.wk-tile[data-set=e1] .wk-tile-meta')), (await page.me())['best']], ['3 kort · 2 kan', {}])
    await page.setting('signs', 'kryss')
    await page.click(edit)
    page.check('the cards in the box have the signs one has chosen', await page.text('#wk-ed-cards li:nth-child(2)'), '7 × 8 = 56')
    await page.key('Escape')
    shut = "document.getElementById('wk-editor').requestClose(); document.getElementById('wk-editor').close()"
    name = "document.getElementById('wk-ed-called').value"
    await page.click('#wk-newpile')
    await page.type('Ny')
    await page.ev("document.getElementById('wk-editor').requestClose()")
    page.check('a phone\'s way back is held the first time', [await page.ev("document.getElementById('wk-editor').open"), await page.ev(SEEN.format('#wk-ed-leave'))], [True, True])
    await page.type('a')
    page.check('and that is said until something more is written', await page.ev(SEEN.format('#wk-ed-leave')), False)
    await page.ev(shut)
    await page.click('#wk-newpile')
    page.check('closed by a phone after others have been saved, what was begun is there again', await page.ev(name), 'Nya')
    await page.click('#wk-ed-text')
    await page.paste('1-9 · 6-7\n<i>7</i>')
    page.check('of many cards the first dozen, and how many more', await page.js("(c => [document.getElementById('wk-ed-count').textContent, c.length, c.pop().textContent])([...document.querySelectorAll('#wk-ed-cards li')])"), ['18 kort', 13, 'och 6 till'])
    page.check('and a line that is markup is a line', await page.ev("(e => [e.querySelectorAll('i').length, e.textContent.includes('”<i>7</i>”')])(document.getElementById('wk-ed-errors'))"), [0, True])
    await page.ev(shut)
    await page.click(edit)
    page.check('and is not what another pile is opened with', await page.ev(name), 'Läxan!')
    await page.key('Escape')

    drop = '[data-set=e1][data-on-click="wk:dropPile"]'
    await page.ev("WK.store().profiles.p1.best.e1 = 9000; WK.save()")
    await page.click(drop)
    page.check('Ta bort asks first', [await page.text(drop), await page.ev('WK.inspect().store.own.length')], ['Tryck igen', 1])
    await page.click(drop)
    page.check('then it is gone, and not what was learnt', [await page.ev('WK.inspect().store.own.length'), await page.ev("WK.inspect().status('mul:7:8')"), (await page.me())['best'], await page.text(MESSAGE)],
               [0, 'kan', {}, 'Högen Läxan! är borttagen. Det ni har lärt er finns kvar.'])
    page.check('and the keyboard is on the button for a new one', await page.ev('document.activeElement.id'), 'wk-newpile')
    await page.no_errors()


async def piles(page):
    """The piles of one's own beside the page's: whose they are, how many, and one's place."""
    await page.load(storage=store(own=OWN, facts={**table(2), 'mul:1:4': rec('ova')}, last='t4', others=[{'name': 'Otto'}]))
    await page.start('e2')
    await page.play_card('99', advance=False)
    page.check('a miss on a card that has no tip: the answer, and no empty box for the way to think', [(await page.text('#wk-feedback')).startswith('Inte riktigt'), await page.ev("document.getElementById('wk-hint').hidden")], [True, True])
    await page.act('wk:quit')
    page.check('a pile of one\'s own does not lose the place among the page\'s', await page.ev(NEXT), 't4')
    page.check('and can be gone on with', await page.text('#wk-goon-text'), 'Du har 1 kort kvar i Djuren.')
    await person(page, 'p2')
    page.check('everybody here has them', await page.js("[...document.querySelectorAll('.wk-owntile .wk-tile-title')].map(t => t.textContent)"), ['Läxa vecka 51', 'Djuren'])
    await page.load(storage=store(own=[{'id': f'e{i}', 'name': f'Hög {i}', 'text': f'{i} + 1'} for i in range(1, 41)]))
    await page.click('#wk-newpile')
    page.check('forty is as many as there is room for', [await page.ev("document.getElementById('wk-editor').open"), await page.text(MESSAGE)], [False, 'Det får plats 40 egna högar. Ta bort någon för att göra en ny.'])
    await page.no_errors()


async def link(page):
    long = {'id': 'e3', 'name': 'Lång', 'text': '\n'.join(f'Fråga nummer {i}: hur många är de? = {i}' for i in range(1, 81))}
    await page.load(storage=store(own=[*OWN, long]))
    await page.ev("window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => window.__no ? Promise.reject(new Error('no')) : (window.__copied.push(t), Promise.resolve()) } })")
    share = '[data-set=e1][data-on-click="wk:sharePile"]'
    await page.click(share)
    await page.need('window.__copied.length', 1)
    address = await page.ev('window.__copied[0]')
    page.check('Dela copies a link with the pile after the #', [address.split('#hog=')[0], len(address) < 200, await page.text(MESSAGE)], [URL, True, 'Länken till Läxa vecka 51 är kopierad. Klistra in den i ett meddelande.'])
    await page.click('[data-set=e3][data-on-click="wk:sharePile"]')
    await page.need('window.__copied.length', 2)
    page.check('of a long one it says so', await page.until(f"/^Länken till Lång är kopierad\\. .*\\. Den är lång, \\d\\s\\d{{3}} tecken, och kan bli avkortad i vissa appar\\.$/.test(document.querySelector('{MESSAGE}').textContent)"))
    await page.ev('window.__no = true')
    await page.click(share)
    await page.need("document.getElementById('wk-linkbox').open")
    page.check('where that may not be done the link is there to copy, all of it marked', await page.js("(i => [i.value, i.selectionEnd - i.selectionStart, document.activeElement === i])(document.getElementById('wk-link'))"), [address, len(address), True])
    await page.click('#wk-linkbox .wk-btn')
    await page.size(390, 700, True)
    await page.ev("navigator.share = o => { window.__shared = o; return Promise.resolve(); }")
    await page.click(share)
    page.check('a phone has its own way to send things on', await page.until("window.__shared && window.__shared.url + ' ' + window.__shared.title", f'{address} Winnetkakort: Läxa vecka 51'), f'{address} Winnetkakort: Läxa vecka 51')
    await page.ev("navigator.share = () => { window.__asked = true; return Promise.reject(new DOMException('', window.__why)); }; window.__why = 'AbortError'")
    await page.click(share)
    await page.need('window.__asked')
    page.check('closed again without anybody chosen, nothing more comes of it', await page.until("document.getElementById('wk-linkbox').open", seconds=1), False)
    await page.ev("window.__why = 'NotAllowedError'")
    await page.click(share)
    page.check('where it cannot be used there is the link', await page.until("document.getElementById('wk-linkbox').open"))

    # In somebody else's browser.
    await page.load(address=address)
    page.check('the link offers the pile, by its name and size', [await page.ev(SEEN.format('#wk-offer')), await page.text('#wk-offer-text'), await page.ev('WK.inspect().store.own.length')], [True, 'Någon har delat en hög med dig: ”Läxa vecka 51”, 4 kort.', 0])
    page.check('and is not left in the address', await page.ev('location.href'), URL)
    await page.act('wk:offerNo')
    page.check('Nej tack leaves it', [await page.ev(SEEN.format('#wk-offer')), await page.ev('WK.inspect().store.own.length')], [False, 0])
    await page.ev(f"location.hash = {json.dumps(address.split('#')[1])}")
    await page.need(SEEN.format('#wk-offer'))
    await page.click('#wk-offer .wk-btn-go')
    page.check('Lägg till takes it, chosen and with the keyboard on it', [await page.js('WK.inspect().store.own'), await page.text('#wk-selbar-text'), await page.ev('document.activeElement.dataset.set')],
               [[OWN[0]], 'Läxa vecka 51 · 4 kort', 'e1'])
    await page.choose('t2')
    await page.ev(f"location.hash = {json.dumps(address.split('#')[1])}")
    page.check('the same link again: the pile is here already, and chosen', [await page.until("document.getElementById('wk-selbar-text').textContent", 'Läxa vecka 51 · 4 kort'), await page.ev(SEEN.format('#wk-offer')), await page.ev('WK.inspect().store.own.length')],
               ['Läxa vecka 51 · 4 kort', False, 1])
    await page.ev(f"location.hash = {json.dumps(address.split('#')[1][:-9])}")
    page.check('a link cut short says so', await page.until(f"(e => e && e.textContent.slice(0, 41))(document.querySelector('{MESSAGE}'))", 'Länken till högen gick inte att läsa. Den'), 'Länken till högen gick inte att läsa. Den')
    page.check('and nothing is added', [await page.ev(SEEN.format('#wk-offer')), await page.ev('WK.inspect().store.own.length')], [False, 1])
    code = await page.ev("WK_OWN.encode({ name: '<img src=x onerror=\"window.__pwned=1\">', text: '<img src=x onerror=\"window.__pwned=1\"> = 3' })")
    await page.ev(f"location.hash = 'hog={code}'")
    await page.need(SEEN.format('#wk-offer'))
    await page.click('#wk-offer .wk-btn-go')
    page.check('a name with markup in it is text', await page.js("[document.querySelectorAll('#wk-home img:not([src*=logotype])').length, !!window.__pwned, WK.inspect().store.own.length]"), [0, False, 2])

    # The group for them closed, and no room.
    await page.load(storage=store(folded=['egna']), address=address)
    await page.click('#wk-offer .wk-btn-go')
    page.check('a pile that is taken is seen, though its group was closed', [await page.ev(SEEN.format('.wk-tile[data-set=e1]')), (await page.me())['folded']], [True, []])
    await page.load(storage=store(own=[{'id': f'e{i}', 'name': f'Hög {i}', 'text': f'{i} + 1'} for i in range(1, 41)]), address=address)
    await page.click('#wk-offer .wk-btn-go')
    page.check('with forty there is no room, and it says so', [await page.text(MESSAGE), await page.ev('WK.inspect().store.own.length')], ['Det får plats 40 egna högar. Ta bort någon och öppna länken igen.', 40])
    await page.no_errors()


# ── Paper ───────────────────────────────────────────────────────────────────

def begins(pdf):
    """How far down the first paper the page begins, in millimetres: Chrome moves everything on it that far."""
    for packed in re.findall(rb'stream\r?\n(.*?)\r?\nendstream', pdf, re.S):
        try:
            moved = re.match(rb'([\d.]+) 0 0 -[\d.]+ 0 [\d.]+ cm\s+q\s+[\d.]+ 0 0 [\d.]+ [\d.]+ ([\d.]+) cm', zlib.decompress(packed))
        except zlib.error:
            continue
        if moved:
            return round(float(moved[1]) * float(moved[2]) / 72 * 25.4)


# The longest that can be written: a question in one word, and a name in the widest letters.
LONG = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunte'
LONG_PILE = [{'id': 'e1', 'name': 'W' * 40, 'text': f'{LONG} = 123\n7·8'}]
# What has a word of more than twelve letters that is out of its place at either side: the card, the box or the window.
OUTSIDE = """(() => {
  const out = [], all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (all.nextNode()) {
    const text = all.currentNode, e = text.parentElement, r = new Range();
    if (!/\\S{13}/.test(text.data) || !e.checkVisibility() || getComputedStyle(e).textOverflow === 'ellipsis') continue;
    r.selectNodeContents(text);
    const is = r.getBoundingClientRect(), place = e.closest('.wk-face, .wk-tile, dialog, .wk-pc, .wk-ws li, .wk-ws, .wk-dip-frame, body').getBoundingClientRect();
    if (is.left < place.left - 1 || is.right > place.right + 1) out.push(e.className || e.tagName);
  }
  return out;
})()"""


async def paper(page):
    await page.load(storage=store(own=OWN, facts={**table(2), 'mul:3:4': rec('ova'), 'mul:7:4': rec()}, best={'t2': 21400}))
    await page.ev("window.print = () => { window.__printed = (window.__printed || 0) + 1; }")

    async def printed(kind, *ids):
        await page.choose(*ids)
        await page.click('#wk-print-btn')
        if kind:
            await page.click(f'#wk-printbox label:has([value={kind}])')
        await page.click('#wk-print-go')

    await page.choose('t4')
    await page.click('#wk-print-btn')
    page.check('what there is to print, and how much', [await page.text('#wk-print-cards'), await page.text('#wk-print-sheet')],
               ['10 kort på 1 ark, med svaret på baksidan. Skriv ut dubbelsidigt och vänd längs långsidan.', 'En sida med 48 uppgifter och en med facit. Det du behöver öva mest på kommer med först.'])
    page.check('no diploma for a pile that does not sit', await page.ev(SEEN.format('#wk-print-dip-row')), False)
    await page.key('Escape')
    await printed('blad', 't4')
    page.check('it prints once', await page.ev('window.__printed'), 1)
    sheet = await page.js("""[...document.querySelectorAll('#wk-print .wk-ws')].map(s => [s.querySelector('h2').textContent, [...s.querySelectorAll('.wk-ws-eq')].map(e => e.textContent)])""")
    page.check('a page of problems and its key', [[h, len(q)] for h, q in sheet], [['4:ans tabell', 48], ['Facit', 48]])
    page.check('the same problems in the same order, with their answers', [a for q, a in zip(sheet[0][1], sheet[1][1]) if not re.fullmatch(re.escape(q) + r'\d+', a)], [])
    page.check('every card of the pile is there, over and over', [len(set(sheet[0][1][i:i + 10])) for i in (0, 10, 20, 30)], [10, 10, 10, 10])
    page.check('with the name of whoever practises', await page.text('#wk-print .wk-ws-fields b'), 'Elsa')
    await page.media(media='print')
    page.check('on two sheets, from an iPhone too', await page.sheets('problems.pdf'), [2, 2, 2])
    large = "[...document.querySelectorAll('#wk-print .wk-sheet')].map(s => s.getBoundingClientRect()).map(r => [r.width, r.height].map(n => Math.round(n / 96 * 25.4)))"
    page.check('each as large as a sheet of cards', await page.js(large), [[189, 258]] * 2)
    top = begins(await page.pdf())
    widest = await page.js("""[...document.querySelectorAll('#wk-print .wk-ws-eq')].filter(e => e.getBoundingClientRect().height > 40 || e.scrollWidth > e.parentElement.clientWidth).length""")
    page.check('each problem on its own line, inside its column', widest, 0)
    await page.media()

    # More than there is room for: what needs practice comes along.
    await printed('blad', 'tall')
    asked = await page.js("[...document.querySelectorAll('#wk-print .wk-ws:not(.wk-ws-key) .wk-ws-eq')].map(e => e.textContent)")
    page.check('of a hundred cards the forty-eight most needed: the missed one, and none that is known', [len(asked), '3·4=' in asked, [q for q in asked if q.endswith('·2=')]], [48, True, []])
    await printed('blad', 'e2')
    page.check('questions in words have the width they need', await page.js("[document.querySelectorAll('#wk-print .wk-ws:not(.wk-ws-key) li').length, document.querySelector('#wk-print .wk-ws').style.getPropertyValue('--cols').trim()]"), [28, '2'])

    await page.choose('t2')
    await page.click('#wk-print-btn')
    page.check('a pile that sits has a diploma', [await page.ev(SEEN.format('#wk-print-dip-row')), await page.text('#wk-print-dip')], [True, '2:ans tabell sitter: varje kort snabbt och rätt.'])
    await page.click('#wk-printbox label:has([value=diplom])')
    await page.click('#wk-print-go')
    words = await page.text('#wk-print')
    page.check('whose, what, how fast and when', [w in words for w in ('Diplom', 'Elsa', '2:ans tabell', 'Alla 10 korten sitter', 'Rekord: 0:21', await page.ev("WK_PLAN.dayName(WK.today()).split(' ').slice(1).join(' ')"))], [True] * 6)
    await page.media(media='print')
    page.check('on one sheet, from an iPhone too', await page.sheets('diploma.pdf'), [1, 1, 1])
    page.check('as large as they are', await page.js(large), [[189, 258]])
    page.check('in the middle of it, where the problems begin at the top', [top, begins(await page.pdf())], [10, 18])
    await page.media()
    await page.choose('t2', 't4')
    await page.click('#wk-print-btn')
    page.check('for two piles there is none, and the choice falls back', await page.js(f"[{SEEN.format('#wk-print-dip-row')}, document.querySelector('input[name=paper]:checked').value]"), [False, 'kort'])
    await page.click('#wk-print-go')
    page.check('the cards again', await page.ev("document.querySelectorAll('#wk-print .wk-pc:not(.wk-pc-empty)').length"), 40)
    await page.load(storage=store(name='Jag', facts=table(2)))
    await page.ev("window.print = () => {}")
    named = "[...document.querySelectorAll('#wk-print .wk-ws, #wk-print .wk-dip')].some(e => /Jag/.test(e.textContent))"
    await printed('blad', 't2')
    problems = await page.js(f"[document.querySelectorAll('#wk-print .wk-ws').length, {named}]")
    await printed('diplom', 't2')
    page.check('whoever has given no name writes it there', [problems, await page.js(f"[document.querySelectorAll('#wk-print .wk-dip').length, {named}]")], [[2, False], [1, False]])

    await page.load(storage=store(name='W' * 30, own=LONG_PILE, facts={f'egen:{LONG.lower()}=123': rec(), 'mul:7:8': rec()}))
    await page.ev("window.print = () => {}")
    for kind, where in (('kort', 'the cards, on both sides'), ('blad', 'the problems and their key'), ('diplom', 'the diploma')):
        await printed(kind, 'e1')
        await page.media(media='print')
        page.check(f'{where}: a word longer than its place is broken, not cut off', [await page.ev("/W{40}/.test(document.getElementById('wk-print').textContent)"), await page.js(OUTSIDE)], [True, []])
        await page.media()
    await page.no_errors()


# Of these, those that are seen.
AMONG = "[...document.querySelectorAll({})].filter(e => e.checkVisibility({{ visibilityProperty: true }})).length"


async def command(page):
    """The browser's own print command: the page itself, until a sheet of cards has been made."""
    facts = {**table(2, ago=3), 'mul:3:4': rec('ova', 1), 'mul:5:4': rec('nara', 1)}
    await page.load(theme='dark', storage=store(own=OWN, facts=facts, days={day(-i): {'n': 9 * i, 'k': i, 't': 1} for i in range(1, 5)}, last='t2'))
    await page.ev("window.print = () => {}")
    await page.media(media='print')
    page.check('on paper is what there is to read', [await page.ev(AMONG.format(json.dumps(which))) for which in ('.wk-title', '#wk-today', '.wk-group', '.wk-tile', '.wk-cell')],
               [1, 1, 8, 56, 100])
    page.check('and nothing that is only there to be pressed', await page.ev(AMONG.format(json.dumps('header, footer, nav, .wk-btn, .wk-top-end, .wk-selbar, details, dialog, #wk-print'))), 0)
    page.check('all of it, not what the window has room for, and from the top of the paper', await page.js("(s => [s.scrollHeight === s.clientHeight, s.clientHeight > 2 * innerHeight, s.getBoundingClientRect().top])(document.getElementById('wk-scroll'))"), [True, True, 0])
    page.check('no group and no table on two papers, so seven of them, and no tile where a group is longer than that',
               [count(await page.pdf('page.pdf')), await page.js("['.wk-group', '.wk-panel', '.wk-tile'].map(s => getComputedStyle(document.querySelector(s)).breakInside)")], [7, ['avoid'] * 3])
    page.check('the colours that say something are printed whatever the browser does with backgrounds, and no others', await page.js("""[...document.querySelectorAll('.wk-cell, .wk-legend .wk-dot, .wk-day-dot, .wk-meter span, .wk-tile-band, .wk-tile-next, .wk-tab, .wk-tile')]
      .filter(e => e.checkVisibility()).filter(e => (getComputedStyle(e).webkitPrintColorAdjust === 'exact') !== !e.matches('.wk-tile, [data-status=none], [data-level="0"], [aria-selected=false]')).map(e => e.outerHTML.slice(0, 80))"""), [])
    page.check('ink on white in the dark theme too', await page.js("[document.body, document.querySelector('.wk-tile'), document.querySelector('.wk-title')].map(e => getComputedStyle(e)).map((s, i) => i < 2 ? s.backgroundColor : s.color)"),
               ['rgb(255, 255, 255)', 'rgb(255, 255, 255)', 'rgb(22, 27, 34)'])
    page.check('nothing on its way to another colour, and no glow in the look that has one', await page.js("""(() => {
      document.documentElement.dataset.look = 'rymden';
      const all = [...document.querySelectorAll('.wk-scroll *')].map(e => getComputedStyle(e)).filter(s => s.textShadow !== 'none' || s.transitionProperty !== 'none');
      document.documentElement.dataset.look = 'kvot';
      return all.length; })()"""), 0)
    await page.ev(ON_AN_IPHONE % IPHONE[0])
    laid = []
    for width in (622, 642):  # the two papers, as Safari lays a page out for them
        await page.size(width, 880)
        laid.append(await page.js("[...document.querySelectorAll('.wk-group, .wk-panel, .wk-tile')].filter(e => e.checkVisibility()).map(e => Object.values(e.getBoundingClientRect().toJSON()).map(Math.round).join(' '))"))
    page.check('an iPhone lays it out the same whichever paper it counts with, or the last of them could be missing', [len(laid[0]), [a for a, b in zip(*laid) if a != b]], [66, []])
    await page.ev("document.getElementById('iphone').remove()")
    await page.size(1400, 900)
    await page.media()

    # A sheet that has been made is printed alone, until the next press.
    either = "['wk-scroll', 'wk-print'].map(id => (e => !!e && e.checkVisibility())(document.getElementById(id)))"
    await page.choose('t2')
    await page.click('#wk-print-btn')
    await page.click('#wk-print-go')
    await page.click('.wk-group-desc')
    await page.skip(4000)  # a phone may not have made its papers yet
    await page.click('.wk-group-desc')
    await page.key('ArrowDown')
    await page.media(media='print')
    page.check('a sheet that has been made is printed alone, whatever is pressed at once', [await page.js(either), count(await page.pdf())], [[False, True], 2])
    await page.media()
    await page.skip(1000)
    await page.click('.wk-group-desc')
    await page.media(media='print')
    page.check('and after a later press the page again', [await page.js(either), count(await page.pdf())], [[True, False], 7])
    await page.media()
    await page.ev("window.print = () => window.__skip(6000)")  # a computer, which waits until its dialog is closed
    await page.click('#wk-print-btn')
    await page.click('#wk-print-go')
    was = await page.ev("!!document.getElementById('wk-print')")
    await page.key('ArrowDown')
    page.check('or after a key, and at once where the dialog has been up for a while', [was, await page.ev("!!document.getElementById('wk-print')")], [True, False])

    # In the middle of a round.
    sides = "[...document.querySelectorAll('.wk-front, .wk-back')].map(e => [e.checkVisibility(), getComputedStyle(e).transform])"
    await page.setting('mode', 'vand')
    await page.start('t2')
    await page.phase('answer')
    await page.media(media='print')
    page.check('a card has its question on paper, and not the answer', [await page.js(sides), count(await page.pdf())], [[[True, 'none'], [False, 'none']], 1])
    await page.media()
    await page.key(' ')
    await page.flipped()
    await page.media(media='print')
    page.check('and once turned its answer, the right way round', await page.js(f"[{sides}, getComputedStyle(document.querySelector('.wk-card')).transform]"), [[[False, 'none'], [True, 'none']], 'none'])
    await page.media()
    await page.no_errors()


# ── The file ────────────────────────────────────────────────────────────────

async def keepfile(page):
    facts = {**table(2, ago=1), 'egen:hur många ben har en myra?=6': rec()}
    await page.load(storage=store(own=OWN, facts=facts, best={'t2': 21400, 'e2': 5000}, days={day(-1): {'n': 11, 'k': 11, 't': 22000}}, look='havet', last='t2', settings={'limit': 8}, others=[{'name': 'Otto'}]))
    # A computer can have the phone's way of sending a file too: there the file is saved all the same.
    await page.ev("""HTMLAnchorElement.prototype.click = function () { window.__saved = [this.download, this.href]; }; document.getElementById('wk-settings').open = true;
      navigator.canShare = () => true; navigator.share = () => Promise.reject(new DOMException('', 'AbortError'));""")
    await page.click('[data-on-click="wk:fileSave"]')
    name, text = await page.ev('window.__saved[0]'), await page.ev('fetch(window.__saved[1]).then(r => r.text())')
    page.check('a file with its day in its name', name, f'winnetkakort-{day()}.json')
    page.check('with everybody and the piles of one\'s own', [[p['name'] for p in json.loads(text)['people']], len(json.loads(text)['own'])], [['Elsa', 'Otto'], 2])
    with tempfile.TemporaryDirectory() as folder:
        def write(filename, content):
            with open(os.path.join(folder, filename), 'w', encoding='utf-8') as f:
                f.write(content)
            return os.path.join(folder, filename)

        async def give(path):
            await page.ev("document.querySelector('.failure-banner')?.classList.remove('show')")
            await page.file('#wk-file', path)
            await page.need(f"!!document.querySelector('{MESSAGE}')")
            return await page.text(MESSAGE)

        path = write(name, text)
        await page.load()
        page.check('in another browser: who came, and how many piles', await give(path), 'Filen är läst: Elsa (ny här), Otto (ny här), 2 egna högar.')
        me = await page.kept()
        page.check('with everything: the cards, the records, the days, the look, the settings',
                   [me['name'], me['facts'] == facts, me['best'], list(me['days']), await page.ev('document.documentElement.dataset.look'), me['settings']['limit'], await page.ev("document.getElementById('wk-who').options.length")],
                   ['Elsa', True, {'t2': 21400, 'e2': 5000}, [day(-1)], 'havet', 8, 2])
        page.check('and it is drawn, with the table of what was practised last', ['10 kan' in await page.text('.wk-tile[data-set=t2] .wk-tile-meta'), await page.ev(SEEN.format('#wk-today')), await page.text('.wk-tabs [aria-selected=true]')], [True, True, 'Gånger'])
        page.check('read twice there is nothing new', await give(path), 'Filen är läst: Elsa (inget nytt), Otto (inget nytt).')
        await page.choose('e1')
        for _ in range(2):
            await page.click('[data-set=e1][data-on-click="wk:dropPile"]')
        page.check('a pile that was removed is back with the file, and not chosen because it was', [await give(path), await page.ev("document.querySelectorAll('.wk-owntile').length"), await page.ev("document.querySelectorAll('.wk-tile[aria-pressed=true]').length")],
                   ['Filen är läst: Elsa (inget nytt), Otto (inget nytt), 1 egen hög.', 2, 0])
        await page.start('t2')
        await page.play_card('999')
        await page.act('wk:quit')
        missed = await page.js("Object.keys((s => s.profiles[s.current].facts)(WK.inspect().store)).filter(k => WK.inspect().status(k) === 'ova')")
        page.check('an older file does not undo what is newer', [await give(path), await page.js(f"{json.dumps(missed)}.map(k => WK.inspect().status(k))")], ['Filen är läst: Elsa (inget nytt), Otto (inget nytt).', ['ova']])
        page.check('some other file is not read', await give(write('ord.json', '{"file":"glosor","people":[]}')), 'ord.json är ingen fil med framsteg från Winnetkakort.')
        page.check('nor is what is no file of ours at all', await give(write('bild.json', 'PNG?')), 'bild.json är ingen fil med framsteg från Winnetkakort.')
        await page.ev("window.__text = File.prototype.text; File.prototype.text = () => Promise.reject(new DOMException('', 'NotReadableError'))")
        page.check('one that is not there to be read, as in a cloud, is said to be so', await give(path), f'{name} gick inte att läsa. Ligger filen i molnet behöver den laddas ner först.')
        await page.ev('File.prototype.text = window.__text')
        page.check('and the same file can be chosen again', await give(path), 'Filen är läst: Elsa (inget nytt), Otto (inget nytt).')
    # A phone shares it.
    await page.size(390, 700, True)
    await page.ev("navigator.canShare = o => o.files.length === 1; navigator.share = o => { window.__sent = o.files[0].name; return Promise.resolve(); }; window.__saved = null; document.getElementById('wk-settings').open = true")
    await page.click('[data-on-click="wk:fileSave"]')
    page.check('on a phone the file goes to its own way of sending', await page.until('window.__sent', f'winnetkakort-{day()}.json'), f'winnetkakort-{day()}.json')
    await page.no_errors()


# ── Mina framsteg ───────────────────────────────────────────────────────────

AT = "document.activeElement.dataset.key"


async def tables(page):
    await page.load(storage=store(facts={**table(7), 'mul:6:7': {**rec('ova', 5, 4), 'w': 3}, 'mul:8:7': rec(ago=2)}, last='t7'))
    page.check('the table of the pile one is at is on show', await page.ev("document.querySelector('.wk-tabs [aria-selected=true]').textContent"), 'Gånger')
    page.check('it is one stop of the Tab key', await page.ev("document.querySelectorAll('#wk-grid [tabindex=\"0\"]').length"), 1)
    await page.ev("document.querySelector('#wk-grid [tabindex=\"0\"]').focus()")
    seen = []
    for k in ('ArrowRight', 'ArrowDown', 'ArrowDown', 'End', 'ArrowRight', 'Home', 'ArrowLeft', 'ArrowUp'):
        await page.key(k)
        seen.append(await page.ev(AT))
    page.check('walked with the arrows, Home and End, and not past its edges', seen, ['mul:1:2', 'mul:2:2', 'mul:3:2', 'mul:3:10', 'mul:3:10', 'mul:3:1', 'mul:3:1', 'mul:2:1'])
    page.check('still one stop, the one walked to', await page.js("[...document.querySelectorAll('#wk-grid [tabindex=\"0\"]')].map(b => b.dataset.key)"), ['mul:2:1'])
    await page.key('Enter')
    page.check('Enter tells about it', await page.text('#wk-grid-caption'), '2 · 1 = 2 · inte övat än')
    await page.click('.wk-cell[data-key="mul:6:7"]')
    page.check('a card missed: how often, and when', await page.text('#wk-grid-caption'), '6 · 7 = 42 · öva mer · övat 4 gånger, 3 gånger i Öva mer · senast för 5 dagar sedan på 2,0 s')
    await page.click('.wk-cell[data-key="mul:8:7"]')
    page.check('one that is due says so', (await page.text('#wk-grid-caption')).endswith('senast för 2 dagar sedan på 2,0 s · dags att repetera'))
    page.check('it alone is pressed, and is where the Tab key comes', await page.js("['[aria-pressed=true]', '[tabindex=\"0\"]'].map(x => [...document.querySelectorAll('#wk-grid .wk-cell' + x)].map(b => b.dataset.key))"), [['mul:8:7'], ['mul:8:7']])
    page.check('what a square is, for a screen reader', await page.ev("document.querySelector('.wk-cell[data-key=\"mul:6:7\"]').getAttribute('aria-label')"), '6 · 7 = 42, öva mer')
    page.check('how many are left, and a button for them', [await page.text('#wk-grid-sum'), await page.text('#wk-grid-go')], ['Du kan 9 av 100. Raden gånger kolumnen: 6 · 7 står i rad 6 och kolumn 7.', 'Öva på de 91 du inte kan än'])
    await page.click('#wk-grid-go')
    await page.phase('answer')
    keys = await page.js('WK.inspect().keys')
    page.check('it asks for those: a round, the missed one first of all', [len(keys), 'mul:6:7' in keys, [k for k in keys if k in table(7) and k != 'mul:6:7']], [20, True, []])
    await page.act('wk:quit')
    await page.ev("document.getElementById('wk-tab-ganger').focus()")
    seen = []
    for k in ('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End'):
        await page.key(k)
        seen.append(await page.ev("document.activeElement.textContent + (document.activeElement.getAttribute('aria-selected') === 'true' ? '' : '?')"))
    page.check('the tabs are walked too, round the ends', seen, ['Delat', 'Dagar', 'Plus', 'Dagar', 'Plus', 'Dagar'])
    page.check('and are one stop', await page.ev("document.querySelectorAll('.wk-tabs [tabindex=\"0\"]').length"), 1)
    square = "(r => [r.querySelector('th').textContent, r.cells[7].textContent, r.cells[7].firstChild.getAttribute('aria-label')])([...document.querySelectorAll('#wk-grid tbody tr')].find(r => r.querySelector('th').textContent.endsWith('{}')))"
    said = []
    for tab, row in (('plus', 8), ('minus', 8), ('ganger', 6), ('delat', 6)):
        await page.ev(f"document.getElementById('wk-tab-{tab}').click()")
        said.append(await page.js(square.format(row)))
    page.check('in each table a square is where its line says', said, [['8', '15', '8 + 7 = 15, inte övat än'], ['− 8', '15', '15 − 8 = 7, inte övat än'], ['6', '42', '6 · 7 = 42, öva mer'], ['/ 6', '42', '42 / 6 = 7, inte övat än']])
    await page.ev("document.getElementById('wk-tab-dagar').click()")
    page.check('no button for the days', await page.ev(SEEN.format('#wk-grid-go')), False)

    # The signs one has chosen; and another person is at another table.
    await page.load(storage=store(facts={**table(7), 'mul:3:7': rec('ova')}, last='t7', others=[{'name': 'Otto', 'facts': {'div:15:5': rec()}}]))
    await page.setting('signs', 'kryss')
    page.check('the table has them too', [await page.text('.wk-grid-corner'), '6 × 7 står i rad 6' in await page.text('#wk-grid-sum')], ['×', True])
    await person(page, 'p2')
    page.check('whoever is chosen next has their own table on show, that of the card answered last', [await page.ev("document.querySelector('.wk-tabs [aria-selected=true]').textContent"), await page.text('.wk-grid-corner')], ['Delat', '/'])

    # The last card of a table.
    await page.load(storage=store(facts={f'mul:{a}:{b}': rec() for a in range(1, 11) for b in range(1, 11) if (a, b) != (6, 7)}, last='t7'))
    page.check('one that is left is said as one', await page.text('#wk-grid-go'), 'Öva på det du inte kan än')
    await page.click('#wk-grid-go')
    await page.phase('answer')
    page.check('and it is the whole round', await page.js('WK.inspect().keys'), ['mul:6:7'])
    await page.play_round()
    await page.act('wk:home')
    page.check('with none left there is no button', [(await page.text('#wk-grid-sum')).split('.')[0], await page.ev(SEEN.format('#wk-grid-go'))], ['Du kan 100 av 100', False])
    await page.no_errors()


async def calendar(page):
    days = {day(): {'n': 25, 'k': 20, 't': 90000}, day(-1): {'n': 11, 'k': 9, 't': 20000}, day(-9): {'n': 3, 'k': 3, 't': 5000}, day(-400): {'n': 1000, 'k': 9, 't': 1}}
    await page.load(storage=store(facts=table(2), days=days))
    await page.click('#wk-tab-dagar')
    cells = await page.js("[...document.querySelectorAll('.wk-cal .wk-cell')].map(c => [c.dataset.key, +c.dataset.level, c.textContent])")
    page.check('six weeks up to today', [cells[-1][0], len(cells) in range(36, 43), await page.ev("document.querySelectorAll('.wk-cal tbody tr').length")], [day(), True, 6])
    page.check('each square its day of the month', [c for c in cells if c[2] != str(int(c[0][8:]))], [])
    page.check('coloured by how much', [[k, n] for k, n, _ in cells if n], [[day(-9), 1], [day(-1), 2], [day(), 3]])
    page.check('and in all', await page.text('#wk-grid-sum'), 'Du har övat 4 dagar och svarat på 1\u00a0039 kort. Längsta raden: 2 dagar med minst 10 kort.')
    page.check('the keyboard comes to today', await page.ev("document.querySelector('#wk-grid [tabindex=\"0\"]').dataset.key"), day())
    await page.ev("document.querySelector('#wk-grid [tabindex=\"0\"]').focus()")
    await page.key('Home')
    monday = await page.ev(AT)
    await page.key('End')
    page.check('Home is Monday, and End the last day there has been', [await page.ev(f"WK_PLAN.weekday('{monday}')"), await page.ev(AT)], [0, day()])
    said = f"[...document.querySelectorAll('.wk-cal .wk-cell')].filter(c => {json.dumps([day(), day(-1), day(-9), day(-2)])}.includes(c.dataset.key)).map(c => c.getAttribute('aria-label').split(', ').slice(1).join(', '))"
    page.check('a screen reader hears how much', await page.js(said), ['3 kort, några kort', '0 kort, inget övat', '11 kort, en övningsdag', '25 kort, målet nått'])
    await page.click(f'.wk-cell[data-key="{day()}"]')
    page.check('a day tells what was done', (await page.text('#wk-grid-caption')).split(': ')[1], '25 kort, 20 i Kan-högen, 2 minuter att svara')
    await page.click(f'.wk-cell[data-key="{day(-2)}"]')
    page.check('or that nothing was', (await page.text('#wk-grid-caption')).split(': ')[1], 'inget övat')
    page.check('its own signs explained', await page.js("[...document.querySelectorAll('#wk-legend-days li')].filter(l => l.getClientRects().length).map(l => l.textContent.trim())"), ['Inget övat', 'Några kort', 'Minst 10 kort', 'Målet nått'])
    await page.setting('goal', '0')
    page.check('without a goal there is one fewer', await page.js("[...document.querySelectorAll('#wk-legend-days li')].filter(l => l.getClientRects().length).map(l => l.textContent.trim())"), ['Inget övat', 'Några kort', 'Minst 10 kort'])
    page.check('and nothing is said of one', await page.js(said), ['3 kort, några kort', '0 kort, inget övat', '11 kort, en övningsdag', '25 kort, en övningsdag'])
    await page.click('#wk-tab-plus')
    page.check('back at a table, its own signs again', await page.js("[document.getElementById('wk-legend-days').hidden, document.getElementById('wk-legend-cards').hidden]"), [True, False])
    for days, said in (({}, 'Här syns de dagar du övar.'), ({day(): {'n': 12, 'k': 9, 't': 20000}}, 'Du har övat en dag och svarat på 12 kort.')):
        await page.load(storage=store(facts=table(2), days=days))
        await page.click('#wk-tab-dagar')
        page.check(f'{len(days)} days of practice', await page.text('#wk-grid-sum'), said)
    await page.no_errors()


# ── The first view ──────────────────────────────────────────────────────────

async def folding(page):
    await page.load(storage=store(facts=table(2), others=[{'name': 'Otto'}]))
    fold = '.wk-fold[data-group=inom10]'
    await page.ev(f"document.querySelector('{fold}').focus()")
    await page.key('Enter')
    page.check('a group is closed by its name', await page.js(f"[document.querySelector('{fold}').getAttribute('aria-expanded'), {SEEN.format('.wk-tile[data-set=tio]')}, {SEEN.format('.wk-tile[data-set=ti]')}]"), ['false', False, True])
    await page.reload()
    page.check('and stays closed', await page.js(f"[document.querySelector('{fold}').getAttribute('aria-expanded'), {SEEN.format('.wk-tile[data-set=tio]')}]"), ['false', False])
    await person(page, 'p2')
    page.check('for the one who closed it', await page.ev(SEEN.format('.wk-tile[data-set=tio]')), True)
    await person(page, 'p1')
    await page.click(fold)
    page.check('and is opened the same way', [await page.ev(SEEN.format('.wk-tile[data-set=tio]')), (await page.me())['folded']], [True, []])

    # Coming back from a round: the same place, and the keyboard on what was pressed.
    await page.choose('d7')
    begin = "(document.getElementById('wk-scroll').scrollTop = 1500, document.getElementById('wk-start').focus(), document.getElementById('wk-start').click())"
    await page.ev(begin)
    await page.phase('answer')
    await page.act('wk:quit')
    page.check('after a round the list is where it was, the keyboard on Börja öva', await page.js("[Math.abs(document.getElementById('wk-scroll').scrollTop - 1500) < 30, document.activeElement.id]"), [True, 'wk-start'])
    await page.ev(begin)
    await page.phase('answer')
    await page.play_round()
    await page.act('wk:home')
    page.check('and after a whole one too', await page.js("[Math.abs(document.getElementById('wk-scroll').scrollTop - 1500) < 80, document.activeElement.id]"), [True, 'wk-start'])
    overlap = """[...document.querySelectorAll('.wk-tile')].filter(t => { const r = document.createRange(); r.selectNodeContents(t.querySelector('.wk-tile-title')); const tick = t.querySelector('.wk-tile-tick').getBoundingClientRect();
      return [...r.getClientRects()].some(b => b.right > tick.left - 1 && b.top < tick.bottom && b.bottom > tick.top); }).map(t => t.dataset.set)"""
    page.check('no name runs in under its tick', await page.js(overlap), [])
    await page.size(375, 667, True)
    page.check('on a phone either', await page.js(overlap), [])
    lines = """(t => {
      const r = new Range(), out = [];
      let y = null;
      for (let i = 0; i < t.length; i++) {
        r.setStart(t, i); r.setEnd(t, i + 1);
        const top = Math.round([...r.getClientRects()].pop().top);  // Safari's first letter of a line has a place at the end of the one before it too
        if (top !== y) out.push('');
        y = top;
        out[out.length - 1] += t.data[i];
      }
      return out;
    })(document.querySelector('.wk-tile[data-set=hk] .wk-tile-title').firstChild)"""
    page.check('and one of a single long word is divided as the word is', await page.js(lines), ['Hundrakom', 'pisar'])

    await page.size(390, 300, True)
    await page.ev(begin)
    await page.phase('answer')
    page.check('in a window too low for it the practice begins at its top, however far down the list was', await page.js("(s => [s.scrollHeight > s.clientHeight, s.scrollTop])(document.getElementById('wk-scroll'))"), [True, 0])
    await page.no_errors()


# The card held still in the middle of its moving: the side that is seen in the
# middle of it, and whether that side is fading.
HELD = """((press, turning, ms) => {
  document.querySelector(press).click();
  const card = document.getElementById('wk-card'), moves = [card, ...card.children].flatMap(e => e.getAnimations()).filter(a => (a instanceof CSSTransition) === turning);
  for (const a of moves) { a.pause(); a.currentTime = ms; }
  const r = card.getBoundingClientRect(), side = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.wk-face');
  return [moves.length > 0, side && side.id, !!side && getComputedStyle(side).opacity < 1];
})"""
LET_GO = "for (const a of document.getAnimations()) if (a.playState === 'paused') a.finish()"


async def moving(page):
    """The side of the card that is up is the one that is seen: as it comes, as it turns and all the way to its pile."""
    await page.load()
    await page.choose('t7')
    page.check('a card comes in with its question', await page.js(f"{HELD}('#wk-start', false, 110)"), [True, 'wk-front', True])
    await page.ev("document.getElementById('wk-input').value = '99'")
    page.check('answered before it has come, it turns to its answer', (await page.js(f"{HELD}('#wk-actions .wk-btn-go', true, 400)"))[:2], [True, 'wk-back'])
    await page.ev(LET_GO)
    await page.turned()
    page.check('and leaves with it', await page.js(f"{HELD}('#wk-next', false, 190)"), [True, 'wk-back', True])
    await page.ev(LET_GO)
    await page.need('WK.inspect().round.i', 1)
    await page.play_card('99', advance=False)
    await page.rest()
    page.check('nothing of that is left on the next one', await page.ev("[...document.getElementById('wk-card').children].map(e => getComputedStyle(e).opacity).join()"), '1,1')
    await page.no_errors()


async def after(page):
    """What is said when a round is over."""
    await page.load()
    await page.start('t3')
    first = await page.round()
    await page.play_card('999')
    await page.act('wk:hint')
    second = await page.round()
    await page.play_card()
    third = await page.round()
    await page.skip(6000)
    await page.play_card()
    await page.play_round()
    chips = await page.js("[...document.querySelectorAll('.wk-chip')].map(c => c.textContent)")
    eq = "WK_SETS.plainText(WK_SETS.statement(WK_SETS.factByKey['{}']).tokens)"
    page.check('each card to practise, and why it is there', [re.sub(r'6,\d s', '6 s', c) for c in chips],
               [f"{await page.ev(eq.format(first['key']))} (du skrev 999)", f"{await page.ev(eq.format(second['key']))} (med tips)", f"{await page.ev(eq.format(third['key']))} (6 s)"])
    time = await page.text('#wk-sum-time')
    m = re.fullmatch(r'Tid att svara: (\d+):(\d\d), i snitt (\d+),(\d) s per kort\. Klarar du hela högen rätt på första försöket sparas tiden som rekord\.', time)
    page.check('the time, and for each card', bool(m) and abs((int(m[1]) * 60 + int(m[2])) / 10 - float(f'{m[3]}.{m[4]}')) < 0.15)
    page.check('how far the pile has come', await page.text('#wk-sum-new'), '7 kort till sitter: nu kan du 7 av 10 i 3:ans tabell.')
    page.check('what to do next is on the screen, before the list', await page.js("(a => [a.getBoundingClientRect().bottom < innerHeight, !!(a.compareDocumentPosition(document.getElementById('wk-sum-list')) & 4)])(document.getElementById('wk-sum-actions'))"), [True, True])
    page.check('no rain on a pile with misses', await page.ev("document.getElementById('wk-rain').childElementCount"), 0)
    await page.act('wk:again')
    await page.play_round()
    page.check('nor on three cards', [await page.text('#wk-sum-title'), await page.ev("document.getElementById('wk-rain').childElementCount")], ['Alla kort hamnade i Kan-högen!', 0])
    page.check('right once after a miss, none of them sits yet: nothing is said', await page.text('#wk-sum-new'), '')
    await page.act('wk:home')
    await page.start('t2')
    await page.play_round()
    page.check('all in Kan: it rains', await page.ev("document.getElementById('wk-rain').childElementCount"), 24)
    page.check('and the pile sits', await page.text('#wk-sum-new'), 'Nu sitter hela högen: 2:ans tabell!')
    page.check('over everything, in the way of nothing', await page.ev("getComputedStyle(document.getElementById('wk-rain')).pointerEvents"), 'none')
    await page.skip(4400)
    page.check('and stops', await page.until("document.getElementById('wk-rain').childElementCount", 0), 0)
    await page.media(('prefers-reduced-motion', 'reduce'))
    await page.act('wk:repeat')
    await page.play_round()
    page.check('never for whoever wants no motion', await page.ev("document.getElementById('wk-rain').childElementCount"), 0)
    page.check('and nothing is new about a pile that was known before', await page.text('#wk-sum-new'), '')

    # Two cards, both missed: the round of those missed is the whole pile, and is no try at its record.
    await page.load(storage=store(own=OWN))
    await page.start('e2')
    await page.play_round(wrong=(0, 1))
    record = "[(s => s.profiles[s.current].best.e2 || 0)(WK.inspect().store) > 0, /rekord/i.test(document.getElementById('wk-sum-time').textContent)]"
    page.check('a small pile with nothing right: how to get a record', await page.js(record), [False, True])
    await page.act('wk:again')
    await page.play_round()
    page.check('the same cards again and all right: their answers were just seen, so no record', [(await page.round())['kind'], await page.js(record)], ['igen', [False, False]])
    await page.act('wk:home')
    await page.start('e2')
    await page.play_round()
    page.check('and the next time it is one', await page.js(record), [True, True])
    await page.no_errors()


# ── Phones ──────────────────────────────────────────────────────────────────

# On the page: with the tip open on half of a shared screen the keys are scrolled to.
DECK = "(r => [r.left, r.top + document.getElementById('wk-scroll').scrollTop, r.width].map(Math.round))(document.getElementById('wk-deck').getBoundingClientRect())"
BELOW = """(b => { const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [r.bottom <= innerHeight, r.height >= 44, b.contains(hit)]; })(document.getElementById('wk-next'))"""


async def still(page):
    """The card stays where it is when it has turned, and the button to go on is on the screen."""
    for width, height in ((390, 664), (375, 548), (360, 560), (412, 400), (360, 360), (667, 325), (750, 280), (844, 340), (820, 1100)):
        await page.load(width, height, mobile=True)
        moved, unseen = [], []
        for hint in (False, True):
            await page.start('t8')
            at = await page.js(DECK)
            if hint:
                await page.act('wk:hint')
            for ch in '99':
                await page.tap(f'#wk-numpad [data-key="{ch}"]')
            before = await page.js(DECK)
            await page.tap('#wk-numpad [data-key=ok]')
            await page.phase('feedback')
            now = await page.js(DECK)
            await page.rest()
            if not hint and now != at or hint and now not in (at, before):
                moved.append([hint, at, before, now])
            seen = await page.js(BELOW)
            if seen != [True, True, True]:
                unseen.append([hint, seen])
            page.check(f'{width} × {height}{", the tip open" if hint else ""}: a miss tells the answer and a way to think, and nothing scrolls',
                       await page.js(f"[{SEEN.format('#wk-feedback')}, {SEEN.format('#wk-hint .wk-hint-text')}, (s => s.scrollHeight - s.clientHeight)(document.getElementById('wk-scroll'))]"), [True, True, 0])
            if not hint:
                await page.hidden(f'{width} × {height}, after a miss')
                await page.shot(f'miss-{width}.png')
            await page.turned()
            await page.tap('#wk-next')
            await page.need('WK.inspect().round.i', 1)
            await page.phase('answer')
            if await page.js(DECK) != at:
                moved.append(['the next card', at, await page.js(DECK)])
            await page.act('wk:quit')
        page.check(f'{width} × {height}: the card stays where it is', moved, [])
        page.check(f'{width} × {height}: Nästa kort is there to be pressed', unseen, [])
    # As where somebody has large letters in their browser.
    await page.load(390, 664, mobile=True)
    await page.start('t8')
    at = await page.js(DECK)
    for key in ('9', '9', 'ok'):
        await page.tap(f'#wk-numpad [data-key="{key}"]')
    await page.phase('feedback')
    await page.ev("document.querySelector('#wk-hint .wk-hint-text').textContent = 'Räkna först tiorna och sedan entalen. '.repeat(20)")
    await page.rest()
    page.check('a tip there is no room for is scrolled, and pushes away neither the card nor the button',
               [await page.js(DECK), await page.js(BELOW), await page.js("(h => { h.scrollTop = 9999; const end = h.scrollTop > 0; h.scrollTop = 0; return end; })(document.getElementById('wk-hint'))")], [at, [True] * 3, True])
    await page.no_errors()


async def unseen(page):
    """No press takes a card away before what it says can be seen: not a second tap on the same place, nor a key held down."""
    at = "(r => r && [r.phase, r.i, r.kan, r.ova])(WK.inspect().round)"
    await page.load(390, 664, mobile=True)
    await page.start('t7')
    for key in '99':
        await page.tap(f'#wk-numpad [data-key="{key}"]')
    x, y = await page.spot('#wk-numpad [data-key=ok]')
    await page.finger(x, y)
    await page.phase('feedback')
    await page.finger(x, y)
    page.check('OK tapped twice: the second tap is on Nästa kort, and the miss is there all the same', [await page.ev(f'document.elementFromPoint({x}, {y}).id'), await page.js(at)], ['wk-next', ['feedback', 0, 0, 1]])
    await page.turned()
    await page.finger(x, y)
    page.check('once the card has turned, a tap there goes on', await page.until('WK.inspect().round.i', 1), 1)
    await page.phase('answer')
    await page.type(swedish((await page.round())['answer']))
    await page.turned()
    await page.finger(x, y)
    await page.phase('feedback')
    await page.key('Enter')
    page.check('and a right answer waits for nothing', (await page.round())['phase'], 'moving')
    await page.act('wk:quit')

    await page.setting('mode', 'vand')
    await page.start('t7')
    await page.turned()  # the page's clock is past the time a turn takes: that no card has been turned is not what stops the second tap
    x, y = await page.spot('#wk-flip')
    await page.finger(x, y)
    await page.phase('judge')
    await page.finger(x, y)
    page.check('Vänd kortet tapped twice: the second tap is on Kan, and the card is not put there unseen', [await page.ev(f'document.elementFromPoint({x}, {y}).dataset.kan'), await page.js(at)], ['1', ['judge', 0, 0, 0]])
    await page.turned()
    await page.finger(x, y)
    page.check('and then it is', await page.until('WK.inspect().round.kan', 1), 1)
    await page.phase('answer')
    await page.key(' ')
    await page.phase('judge')
    await page.key('ArrowRight')
    page.check('nor by one key after another', await page.js(at), ['judge', 1, 1, 0])

    await page.load()
    await page.choose('t7')
    await page.ev("document.getElementById('wk-start').focus()")
    await page.key('Enter', held=2)
    await page.phase('answer')
    page.check('Enter held down begins the round, and answers nothing', [await page.text('#wk-feedback'), await page.js(at)], ['', ['answer', 0, 0, 0]])
    await page.type('99')
    await page.key('Enter', held=3)
    page.check('it answers, and the miss is there for as long as it is held', await page.js(at), ['feedback', 0, 0, 1])
    await page.turned()
    await page.key('Enter')
    page.check('the next press goes on', await page.until('WK.inspect().round.i', 1), 1)
    await page.phase('answer')
    await page.act('wk:hint')
    await page.type(swedish((await page.round())['answer']))
    for key in ('Enter', 'Enter', ' '):
        await page.key(key)
    page.check('right with the tip is told in the same way, where the keyboard is still in the answer', [await page.js(at), await page.ev('document.activeElement.id')], [['feedback', 1, 0, 2], 'wk-input'])
    await page.turned()
    await page.key(' ')
    page.check('and then Space goes on too', await page.until('WK.inspect().round.i', 2), 2)
    await page.phase('answer')
    await page.type('99')
    for _ in range(3):
        await page.key('Enter')
    page.check('and pressed three times it does not go on from a miss, with the keyboard on Nästa kort', [await page.js(at), await page.ev('document.activeElement.id')], [['feedback', 2, 0, 3], 'wk-next'])
    await page.key('Escape', held=1)
    page.check('Esc held down is one pause', (await page.round())['paused'], True)
    await page.act('wk:quit')
    await page.click('#wk-newpile')
    await page.click('#wk-ed-text')
    await page.key('Enter', held=2)
    page.check('only where lines are written does Enter repeat', await page.ev("document.getElementById('wk-ed-text').value"), '\n\n\n')
    await page.no_errors()


async def twice(page):
    """The second of two quick taps is not for what the first one has put in its place."""
    left = {'d': day(), 'kind': 'hog', 'ids': ['t4'], 'mode': 'skriv', 'news': 0, 'done': [['mul:3:4', 'c', 0, 900, '999', 0]], 'left': ['mul:2:4', 'mul:5:4']}
    storage = store(own=OWN, facts={**table(2), 'mul:3:4': rec('ova')}, others=[{'name': 'Otto'}], round=left)
    has = "(s => [Object.keys(s.profiles).length, s.own.length, Object.keys((s.profiles.p1 || { facts: {} }).facts).length])(WK.inspect().store)"
    # What a press has reached; a link is not followed.
    reached = """window.__reached = []; addEventListener('click', e => {
      const on = e.target.closest('button, a');
      if (on) __reached.push(on.id || on.dataset.onClick || on.className);
      if (on && on.matches('a')) e.preventDefault();
    });"""

    async def two(selector, by=page.finger, more=1):
        """Two quick ones, or more, not quite in the same place; what is under the second."""
        x, y = await page.spot(selector)
        await page.apart(x, y)
        await by(x, y)
        under = await page.ev(f"(e => e.id || e.dataset.onClick || e.className)((e => e.closest('button, a') || e)(document.elementFromPoint({x}, {y})))")
        for _ in range(more):
            await page.skip(300)
            await by(x + 6, y + 6)
        return under

    await page.load(390, 664, mobile=True, storage=storage)
    await page.ev(reached)
    page.check('Släpp: the day’s round comes in its place, and does not begin', [await two('[data-on-click="wk:letGo"]'), await page.ev('!!WK.inspect().round'), await page.js('__reached')], ['wk-day-go', False, ['wk:letGo']])
    await page.start('t3')
    await page.phase('answer')
    await page.ev('__reached.length = 0')
    page.check('Avsluta: the kvot mark comes in its place, and does not lead away, however many they are', [await two('#wk-practice [data-on-click="wk:quit"]', more=3), await page.js('__reached')], ['wk-homelink', ['wk:quit']])
    await page.tap('#wk-home .wk-homelink')
    page.check('but it does a while later', await page.js('__reached'), ['wk:quit', 'wk-homelink'])
    await page.start('t3')
    await page.phase('answer')
    await page.ev('__reached.length = 0')
    await page.tap('#wk-practice [data-on-click="wk:quit"]')
    await page.finger(*await page.spot('.wk-tile[data-set="t5"]'))
    page.check('a quick one somewhere else is meant', await page.js('__reached'), ['wk:quit', 'wk:toggle'])

    for name, selector, after in (('the progress', '#wk-reset', [2, 2, 0]), ('a pile', '[data-set="e1"][data-on-click="wk:dropPile"]', [2, 1, 11]), ('the person', '#wk-remove', [1, 2, 0])):
        await page.load(390, 664, mobile=True, storage=storage)
        await page.ev("document.getElementById('wk-settings').open = true")
        await two(selector)
        asks = [await page.js(has), (await page.text(selector)).startswith('Tryck igen')]
        await page.tap(selector)
        page.check(f'{name} is not removed before the question can be read, and then it is', [asks, await page.js(has)], [[[2, 2, 11], True], after])
    await page.load(1300, 850, storage=storage)
    await page.ev("document.getElementById('wk-settings').open = true")
    await two('#wk-remove', page.mouse)
    page.check('nor by a double click', [await page.js(has), (await page.text('#wk-remove')).startswith('Tryck igen')], [[2, 2, 11], True])

    await page.load(390, 664, mobile=True, storage=storage)
    await page.ev(reached + 'window.print = () => {}')
    await page.choose('t2')
    await page.click('#wk-print-btn')
    await page.ev('__reached.length = 0')
    await two('#wk-print-go')
    page.check('Skriv ut prints, and presses nothing on the page behind the box', [await page.js('__reached'), await page.ev("!document.querySelector('dialog[open]')")], [['wk-print-go'], True])
    for name, behind, state in (('a choice', 'label:has([name=mode][value=vand])', 'WK.inspect().store.profiles.p1.settings.mode || null'), ('a heading', '#wk-settings > summary', "document.getElementById('wk-settings').open")):
        await page.ev("document.getElementById('wk-settings').open = true")
        await page.ev("document.getElementById('wk-print-btn').click()")
        x, y = await page.spot('[data-on-click="wk:printClose"]')
        # the page behind the box is put so that this lies under the button
        await page.ev(f"(r => {{ document.getElementById('wk-scroll').scrollTop += r.top + r.height / 2 - {y}; }})(document.querySelector('{behind}').getBoundingClientRect())")
        was = await page.js(state)
        await two('[data-on-click="wk:printClose"]')
        page.check(f'nor does Avbryt press {name} behind it', [await page.ev(f"!!document.elementFromPoint({x}, {y}).closest('{behind}')"), await page.ev("!document.querySelector('dialog[open]')"), await page.js(state) == was], [True, True, True])

    # What is still there and says the same is pressed twice.
    await page.start('t3')
    await page.phase('answer')
    await two('#wk-numpad [data-key="1"]')
    (left_, y), (right, _) = await page.js("['1', '2'].map(k => document.querySelector(`#wk-numpad [data-key=\"${k}\"]`).getBoundingClientRect()).map((r, i) => [i ? r.left + 6 : r.right - 6, r.top + r.height / 2])")
    await page.finger(left_, y)
    await page.finger(right, y)
    page.check('a digit twice is two, and so are two keys beside each other', [await page.ev("document.getElementById('wk-input').value"), right - left_ < 30], ['1112', True])
    await page.act('wk:quit')
    await page.choose()
    await two('.wk-tile[data-set="t5"]')
    page.check('a pile chosen and let go again is not chosen', await page.ev("document.querySelectorAll('.wk-tile[aria-pressed=true]').length"), 0)
    await page.no_errors()


# Every tip there is, one after the other in the box under the card.
EVERY_TIP = """((head, look) => {
  const S = WK_SETS, D = WK_DRAW, box = document.getElementById('wk-hint'), was = box.innerHTML, seen = new Set();
  for (const set of S.allSets) for (const fact of set.facts) for (const form of fact.forms || ['text']) {
    const h = S.hint(fact, form), html = head + (h.text ? `<p class="wk-hint-text">${kvotEscapeHtml(D.withSigns(h.text, 'punkt'))}</p>` : '') + D.picHtml(h.pic);
    if (seen.has(html)) continue;
    seen.add(html);
    box.innerHTML = html;
    look(box, fact.key, form);
  }
  box.innerHTML = was;
  return seen.size;
})"""

# In the box it has after a miss.
AFTER_A_MISS = """(() => {
  const scroll = document.getElementById('wk-scroll'), deck = document.getElementById('wk-deck'), next = document.getElementById('wk-next');
  const at = r => [r.left, r.top, r.width].map(Math.round).join(), was = at(deck.getBoundingClientRect()), bad = [];
  let cuts = 0, lowest = 1000;
  const n = EVERY_TIP('<p class="wk-hint-head">Så kan du tänka</p>', (box, key, form) => {
    const pic = box.querySelector('.wk-pic'), cut = box.scrollHeight - box.clientHeight, over = scroll.scrollHeight - scroll.clientHeight, low = next.getBoundingClientRect().bottom > innerHeight;
    if (pic) lowest = Math.min(lowest, Math.round(pic.getBoundingClientRect().height));
    if (cut > 0) cuts++;
    if (over > 0 || low || at(deck.getBoundingClientRect()) !== was || cut > MAY_BE_CUT) bad.push([key, form, cut, over, low]);
  });
  return [n, bad.slice(0, 5), cuts, lowest, getComputedStyle(document.getElementById('wk-hint')).overflowY];
})()""".replace('EVERY_TIP', EVERY_TIP)

# Beside the keys, while the card is to be answered on a phone on its side: how many of them push a key out of sight or
# leave the page something to scroll, that no key is too low for a finger and no picture to be made out, and the most of
# a tip there is no room for.
WITH_KEYS = """(() => {
  const scroll = document.getElementById('wk-scroll'), keys = [...document.querySelectorAll('#wk-numpad button')].map(k => [k, k.getBoundingClientRect.bind(k)]);
  let out = 0, lowest = 1000, most = 0;
  EVERY_TIP('', box => {
    const pic = box.querySelector('.wk-pic');
    if (pic) lowest = Math.min(lowest, pic.getBoundingClientRect().height);
    if (scroll.scrollHeight > scroll.clientHeight || keys.some(([, at]) => at().bottom > innerHeight)) out++;
    lowest = Math.min(lowest, ...keys.map(([, at]) => at().height));
    most = Math.max(most, box.scrollHeight - box.clientHeight);
  });
  return [out, lowest >= 28, most];
})()""".replace('EVERY_TIP', EVERY_TIP)


async def tips(page):
    """No tip is too long for the place it has on a phone after a miss, where the card is not to move."""
    async def every(width, height, look='kvot', may='0'):
        await page.load(width, height, mobile=True, storage=store(look=look))
        await page.start('t8')
        await page.play_card('99', advance=False)
        await page.rest()
        return await page.js(AFTER_A_MISS.replace('MAY_BE_CUT', may))

    for width, height in ((320, 568), (375, 548), (390, 664), (412, 730), (667, 325), (750, 280), (844, 340)):
        n, bad, *_ = await every(width, height)
        page.check(f'{width} × {height}: each of the {n} tips is seen whole after a miss, with the button to go on below it', [n > 1500, bad], [True, []])
    for look in ('kontrast', 'hjalte', 'pixel'):
        page.check(f'{look}, whose letters are among the widest: so is each on the smallest of them, upright and on its side', [(await every(*size, look))[1] for size in ((320, 568), (667, 325))], [[], []])
    for width, height, look, scrolled in ((750, 280, 'kvot', 0), (844, 340, 'kvot', 0), (667, 288, 'kvot', 12), (750, 280, 'pixel', 12)):
        await page.load(width, height, mobile=True, storage=store(look=look))
        await page.start('t8')
        await page.act('wk:hint')
        out, high, most = await page.js(WITH_KEYS)
        page.check(f'{width} × {height}, {look}: with the tip open, whichever it is, all the keys are there; {"all of it is seen" if not scrolled else "less than a line of the longest has to be scrolled to"}', [out, high, most <= scrolled], [0, True, True])
    n, bad, cuts, lowest, over = await every(568, 232, may='Infinity')
    page.check('on a phone too small for them all the box scrolls, the card and the button stay where they are, and no picture is too low to be made out', [bad, cuts > 0, lowest, over], [[], True, 28, 'auto'])
    await page.no_errors()


# With every way to think the piles have in the box under the card: that the
# card never gets too low to be read, how many cannot be scrolled to in full,
# and that there is little to scroll. And where a phone's keyboard is up: what
# is asked, the place for the answer and the button, on the screen as they are.
LOWEST = """(() => {
  const scroll = document.getElementById('wk-scroll'), deck = document.getElementById('wk-deck');
  let lowest = 1000, lost = 0, most = 0;
  const n = EVERY_TIP('', box => {
    most = Math.max(most, scroll.scrollHeight - scroll.clientHeight);
    lowest = Math.min(lowest, Math.round(deck.getBoundingClientRect().height));
    if (box.getBoundingClientRect().bottom - scroll.getBoundingClientRect().top + scroll.scrollTop > scroll.scrollHeight + 0.5) lost++;
  });
  return [n > 1500, lowest >= 100, lost, most <= 100];
})()""".replace('EVERY_TIP', EVERY_TIP)
IN_SIGHT = """['#wk-eq', '#wk-input', '#wk-actions .wk-btn-go'].map(s => {
  const e = document.querySelector(s), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.top >= 0 && r.bottom <= Math.min(innerHeight, visualViewport.height) && r.width > 20 && (e.contains(hit) || !!hit && hit.contains(e));
})"""


# The middle of the line the cursor is on, in the box where a pile is written.
WRITTEN = """(t => {
  const c = getComputedStyle(t), r = t.getBoundingClientRect(), line = t.value.slice(0, t.selectionStart).split('\\n').length;
  const y = r.top + parseFloat(c.borderTopWidth) + parseFloat(c.paddingTop) + (line - 0.5) * parseFloat(c.lineHeight) - t.scrollTop;
  return y > 0 && y < innerHeight && document.elementFromPoint(r.left + 30, y) === t;
})(document.getElementById('wk-ed-text'))"""


async def keyboard(page):
    """An upright phone with the key pad chosen away. Its own keyboard makes the page lower, so that it is wider than it is high, or lies over it."""
    await page.load(390, 664, mobile=True)
    # What Safari goes by: it offers one's contacts above the keyboard, whatever autocomplete says.
    page.check('no field is called a name', await page.js("""(all => [all.length, all.filter(says => /name|namn/i.test(says))])([...document.querySelectorAll('input:not([type=radio], [type=checkbox], [type=file]), textarea')]
      .map(e => [e.id, e.name, e.placeholder, e.getAttribute('aria-label'), ...[...e.labels].map(l => l.firstChild.textContent)].join(' ')))"""), [6, []])
    for width, full, left in ((320, 568, 280), (375, 549, 303), (390, 664, 350), (360, 560, 270), (412, 780, 480)):
        await page.load(width, full, mobile=True, storage=store(settings={'pad': 'av'}))
        await page.start('t8')
        await page.act('wk:hint')
        whole = await page.js(LOWEST)
        await page.act('wk:quit')
        await page.start('t8')
        await page.shape(width, left)
        asked = await page.js(IN_SIGHT)
        await page.act('wk:hint')
        page.check(f'{width} × {full}, and {left} high with the keyboard up: the card is in sight, whatever the tip', [asked, await page.js(IN_SIGHT), whole, await page.js(LOWEST)], [[True] * 3, [True] * 3, [True, True, 0, True], [True, True, 0, True]])
        await page.type('99')
        await page.key('Enter')
        await page.phase('feedback')
        page.check(f'{width} × {left}: and is answered from there', [await page.ev("document.getElementById('wk-deck').getBoundingClientRect().height >= 100"), await page.text('#wk-verdict')], [True, 'Du skrev 99'])
        await page.act('wk:quit')
        await page.shape(width, full)
        await page.click('#wk-newpile')
        await page.need("document.getElementById('wk-editor').open")
        await page.shape(width, left)
        await page.click('#wk-ed-text')
        hidden = []
        for line in range(1, 8):  # the rows the box has
            await page.paste(f'{line} · 8')
            if not await page.until(WRITTEN):
                hidden.append(line)
            await page.key('Enter')
        page.check(f'{width} × {left}: each line that is written in the pile box is in sight', hidden, [])
        await page.click('#wk-editor .wk-btn-quiet')
    await page.load(412, 400, mobile=True)
    await page.start('t8')
    asked = await page.js("(c => [c.scrollHeight - c.clientHeight, document.getElementById('wk-deck').getBoundingClientRect().height >= 100])(document.getElementById('wk-scroll'))")
    await page.act('wk:hint')
    page.check('412 × 400, half of a screen that two apps share, with the key pad: all of it in sight, and the card whatever the tip', [asked, await page.js(LOWEST)], [[0, True], [True, True, 0, True]])

    for width, full, left in ((320, 568, 280), (390, 699, 395), (430, 780, 470)):
        await page.load(width, full, mobile=True, storage=store(settings={'pad': 'av'}))
        await page.start('t8')
        at = await page.js(DECK)
        await page.covered(left)
        asked = await page.js(IN_SIGHT)
        await page.act('wk:hint')
        page.check(f'{width} × {full}, the keyboard over the page and {left} of it seen: the same', [asked, await page.js(IN_SIGHT), await page.js(LOWEST)], [[True] * 3, [True] * 3, [True, True, 0, True]])
        await page.act('wk:quit')
        await page.start('t8')
        await page.type(swedish((await page.round())['answer']))
        await page.tap('#wk-actions .wk-btn-go')
        await page.phase('feedback')
        page.check(f'{width} × {full}: the keyboard is there for the next card too, Svara does not take the focus from the field', await page.ev('document.activeElement.id'), 'wk-input')
        await page.act('wk:quit')
        await page.start('t8')
        await page.covered(full)
        page.check(f'{width} × {full}: and as before when the keyboard has gone', await page.js(DECK), at)
        await page.covered(full / 2, zoom=2)
        page.check(f'{width} × {full}: two fingers that make it all larger move nothing', await page.js(DECK), at)
    await page.no_errors()


# What is on the card: whether all of it is within the card's edge, and that within the window; that nothing is on top of
# something else, and all on one line; that the field is high enough, and there to be pressed; and how much there is to scroll.
STRIP = """(() => {
  const words = new Range(), note = document.getElementById('wk-note'), field = document.getElementById('wk-input'), r = field.getBoundingClientRect(), middle = b => (b.top + b.bottom) / 2;
  words.selectNodeContents(note);
  const all = [...[...document.querySelectorAll('#wk-eq > *')].map(e => e.getBoundingClientRect()), ...(note.textContent ? [words.getBoundingClientRect()] : [])];
  const within = (a, b) => a.width > 0 && a.left >= b.left - 0.5 && a.top >= b.top - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5, paper = document.querySelector('#wk-front .wk-paper').getBoundingClientRect();
  return [within(paper, new DOMRect(0, 0, innerWidth, Math.max(46, Math.min(innerHeight, visualViewport.height)))) && all.every(b => within(b, paper)), all.every((b, i) => (!i || b.left >= all[i - 1].right - 1) && Math.abs(middle(b) - middle(r)) < 5), r.height >= 26,
    document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === field, (s => s.scrollHeight - s.clientHeight)(document.getElementById('wk-scroll'))].join();
})()"""
GOOD = 'true,true,true,true,0'


async def strip(page):
    """The same phones on their side, where the keyboard leaves a strip: 46 px on an iPhone, 9 as Safari counts with a row of tabs."""
    long = [{'id': 'e1', 'name': 'Myror', 'text': 'Hur många ben har två spindlar och tre myror tillsammans nu? = 34'}]
    for width, full, left in ((568, 270, 60), (667, 325, 49), (750, 340, 46)):
        await page.load(width, full, mobile=True, storage=store(settings={'pad': 'av'}, own=long, look='pixel'))
        for card in ("['t8']", "['e1']", "['bdp'], { facts: WK.factsOf(['bdp']).filter(f => f.note).slice(0, 1) }"):
            await page.ev(f'WK_ROUND.start({card})')
            await page.shape(width, left)
            if (seen := await page.until(STRIP, GOOD)) != GOOD:
                break
        page.check(f'{width} × {full}, and {left} high with the keyboard up: the question and the answer in one row, however long', [seen, card[:6]], [GOOD, "['bdp'"])
        await page.type('99')
        await page.key('Enter')
        await page.phase('feedback')
        kept = await page.ev("document.activeElement.id === 'wk-input'")
        await page.shape(width, full)
        await page.rest()
        page.check(f'{width} × {full}: a miss lets the keyboard go, and is told', [kept, await page.text('#wk-verdict'), (await page.js(BELOW))[::2]], [False, 'Du skrev 99', [True, True]])
        await page.act('wk:quit')
    await page.start('t8')
    await page.shape(750, 46)
    await page.key('Escape')
    page.check('paused with that little left, the button to go on is in sight', await page.ev("(r => r.top >= 0 && r.height > 30 && (r.top + r.bottom) / 2 < innerHeight)(document.getElementById('wk-pause').getBoundingClientRect())"), True)
    await page.act('wk:pause')
    page.check('and the question is there again', await page.until(STRIP, GOOD), GOOD)
    await page.shape(750, 280)
    for left in (46, 9):
        await page.covered(left)
        page.check(f'750 × 280, the keyboard over the page and {left} of it seen, as Safari counts: the same strip', await page.until(STRIP, GOOD), GOOD)
    await page.ev("window.__to = []; window.scrollTo = (...a) => window.__to.push(a.join())")
    await page.covered(46, up=30)
    page.check('and where the page has been moved up to show the field it is put back', await page.js('window.__to'), ['0,0'])
    await page.covered(280)  # the keyboard goes before the phone is another: that tells the page too, whenever it comes
    await page.size(844, 340, mobile=True)
    await page.need('innerHeight', 340)
    await page.covered(340)
    at = await page.js(DECK)
    await page.ev('window.__to = []')
    await page.covered(170, zoom=2, up=40)
    page.check('two fingers that make it all larger move nothing, nor is the page put back then', [await page.js(DECK), await page.js('window.__to')], [at, []])
    await page.covered(340)
    await page.act('wk:quit')
    await page.click('#wk-newpile')
    await page.need("document.getElementById('wk-editor').open")
    page.check('nor where a pile is written, which has to be moved up', await page.js(f'(n => {{ {KEYBOARD % (46, 1, 60)}; return window.__to.length - n; }})(window.__to.length)'), 0)
    await page.no_errors()


# A question with its unit on a second line: that it is, and that the line is close under the first. "Öva mer", where it
# takes two: that they have one middle. And that the piles stand clear of the cards.
BESIDE = """(() => {
  const at = s => document.querySelector(s).getBoundingClientRect(), all = [...document.querySelectorAll('#wk-eq > *')].map(e => e.getBoundingClientRect()), last = all[all.length - 1], words = new Range();
  words.selectNodeContents(document.querySelector('#wk-pile-ova .wk-pile-label'));
  const lines = [...words.getClientRects()].map(r => Math.round((r.left + r.right) / 2)), cards = [at('#wk-deck'), ...[...document.querySelectorAll('.wk-under')].map(e => e.getBoundingClientRect())];
  return [[last.top > all[0].bottom - 4, last.top - at('#wk-input').bottom < 16], lines.length, Math.max(...lines) - Math.min(...lines) <= 1,
    at('#wk-pile-ova .wk-pile-stack').right <= Math.min(...cards.map(c => c.left)), at('#wk-pile-kan .wk-pile-stack').left >= Math.max(...cards.map(c => c.right))];
})()"""

# How far what is said under a question is from the question, and from the time bar at the foot of the card.
CLEAR = """(() => {
  const words = new Range(), at = s => document.querySelector(s).getBoundingClientRect();
  words.selectNodeContents(document.getElementById('wk-note'));
  const said = words.getBoundingClientRect(), asked = Math.max(...[...document.querySelectorAll('#wk-eq > *')].map(e => e.getBoundingClientRect().bottom));
  return [said.height > 10, said.top - asked >= 0, at('#wk-timer').top - said.bottom >= 2, at('#wk-timer').height > 0];
})()"""


async def narrow(page):
    """Nothing wider than the window, and the boxes inside it, down to 320 px."""
    facts = {**table(2, ago=3), 'mul:3:10': rec('ova', 1)}
    days = {day(-i): {'n': 5 * i, 'k': i, 't': 1} for i in range(7)}
    round_ = {'d': day(), 'kind': 'hog', 'ids': ['volvikt'], 'mode': 'skriv', 'news': 0, 'done': [['mul:1:7', 'c', 1, 900, '', 0]], 'left': ['mul:2:7', 'mul:3:7']}
    wide = """(s => [s.scrollWidth - s.clientWidth, [...document.querySelectorAll('#wk-home *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 0.5; }).slice(0, 3).map(e => e.id || e.className)])(document.getElementById('wk-scroll'))"""
    columns = """(w => {
      const wide = [...w.querySelector('tr:last-child').children].slice(1).map(c => c.getBoundingClientRect().width);
      return [w.scrollWidth - w.clientWidth, Math.max(...wide) - Math.min(...wide) < 1, Math.min(...wide) >= 22];
    })(document.querySelector('.wk-grid-wrap'))"""
    for width, height in ((320, 568), (360, 560), (390, 664), (680, 900), (1024, 700)):
        await page.load(width, height, mobile=width < 700, storage=store(own=OWN, facts=facts, days=days, last='t10', round=round_))
        await page.ev("for (const d of document.querySelectorAll('details')) d.open = true")
        page.check(f'{width} px: the first view, everything open, is no wider than the window', await page.js(wide), [0, []])
        await page.hidden(f'{width} px')
        over = {}
        for tab in ('plus', 'minus', 'ganger', 'delat', 'dagar'):
            await page.ev(f"document.getElementById('wk-tab-{tab}').click()")
            over[tab] = await page.js(columns)
        page.check(f'{width} px: each table is seen whole, and so is the calendar, their columns as wide as each other and wide enough to press', over, dict.fromkeys(over, [0, True, True]))
        page.check(f'{width} px: which is no wider either', await page.js(wide), [0, []])
        out = []
        for name, press in (('wk-editor', '#wk-newpile'), ('wk-printbox', '#wk-print-btn')):
            await page.choose('t2')
            await page.click(press)
            await page.need(f"document.getElementById('{name}').open")
            if name == 'wk-editor':
                await page.click('#wk-ed-text')
                await page.paste('6-9 · 2-9\n' + '7 x\n' * 8)
                await page.ev("document.querySelector('.wk-ed-how').open = true")
            box = await page.js(f"(b => [b.left >= 0, b.right <= innerWidth, b.top >= 0, b.bottom <= innerHeight])(document.getElementById('{name}').getBoundingClientRect())")
            button = await page.js(f"(b => {{ const r = b.getBoundingClientRect(); return [r.bottom <= innerHeight, b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))]; }})(document.querySelector('#{name} .wk-btn-go'))")
            if box != [True] * 4 or button != [True, True]:
                out.append([name, box, button])
            await page.click(f'#{name} .wk-btn-quiet')
        page.check(f'{width} px: the boxes are inside it, their buttons in sight however long they are', out, [])
        await page.start('t2')
        await page.play_round(wrong=(2,))
        page.check(f'{width} px: nor is what is said after a round wider, with its two piles', await page.js(wide.replace('#wk-home *', '#wk-summary :not(.wk-drop)')), [0, []])
    for width, height in ((320, 568), (412, 400), (750, 280), (1400, 900)):
        await page.load(width, height, mobile=width < 1000)
        await page.ev("WK_ROUND.start(['bdp'], { facts: WK.factsOf(['bdp']).filter(f => f.note).slice(0, 1) })")
        await page.phase('answer')
        await page.rest()
        page.check(f'{width} × {height}: what is said under a question has nothing over it, neither the question nor the time bar', await page.js(CLEAR), [True] * 4)
    for width, height in ((320, 568), (390, 664), (412, 400), (667, 288)):
        beside = height in (400, 288)
        await page.load(width, height, mobile=True, storage=store(look='kontrast' if beside else 'kvot'))
        await page.ev("WK_ROUND.start(['tid'], { facts: [WK_SETS.factByKey['u:120sekunder:minuter']] })")
        await page.phase('answer')
        await page.rest()
        close, *piles = await page.js(BESIDE)
        page.check(f'{width} × {height}: the unit is on a line of its own, close under its question', close, [True, True])
        if beside:
            page.check(f'{width} × {height}, in wide letters: "Öva mer" is centred on two lines, and the piles are clear of the cards', piles, [2, True, True, True])
    await page.no_errors()


async def words(page):
    """One word longer than its place, in a pile of one's own and in a name: broken, not cut off."""
    await page.load(320, 568, mobile=True, storage=store(name='W' * 30, own=LONG_PILE))
    await page.ev("document.getElementById('wk-settings').open = true")
    await page.choose('e1')
    page.check('on the first view: the tile, the bar, the settings of whoever has such a name', await page.js(OUTSIDE), [])
    await page.act('wk:editPile')
    page.check('in the box where it is written', [await page.text('#wk-ed-cards li'), await page.js(OUTSIDE)], [f'{LONG} = 123', []])
    await page.click('#wk-editor .wk-btn-quiet')
    await page.start('e1')
    for _ in range(2):
        await page.phase('answer')
        if (await page.round())['key'].startswith('egen'):
            page.check('on the card', await page.js(OUTSIDE), [])
            await page.play_card('5', advance=False)
            await page.phase('feedback')
            await page.rest()
            page.check('and after a miss', await page.js(OUTSIDE), [])
            await page.turned()
            await page.key('Enter')
        else:
            await page.play_card()
    await page.need("!document.getElementById('wk-summary').hidden")
    page.check('after the round', [await page.ev("/Donau/.test(document.getElementById('wk-summary').textContent)"), await page.js(OUTSIDE)], [True, []])
    code = await page.ev("WK_OWN.encode(WK.store().own[0])")
    await page.load(320, 568, mobile=True, address=f'{URL}#hog={code}')
    page.check('in what is said of a pile that somebody has shared', [await page.ev("/W{40}/.test(document.getElementById('wk-offer').textContent)"), await page.js(OUTSIDE)], [True, []])
    await page.no_errors()


# ── From before ─────────────────────────────────────────────────────────────

async def older(page):
    """Progress kept when the settings were one set for everybody and a card had no step."""
    old = {'v': 1, 'current': 'p2', 'settings': {'mode': 'vand', 'limit': 8, 'count': 10, 'form': 'saknat', 'signs': 'kryss', 'pad': 'av', 'sound': False},
           'profiles': {'p1': {'name': 'Anna', 'look': 'rymden', 'facts': {'mul:7:8': {'n': 5, 'w': 2, 's': 3, 't': 2100, 'd': day(-30)}}, 'best': {'t7': 41000}},
                        'p2': {'name': 'Bo', 'look': 'kvot', 'facts': {'add:8:7': {'n': 1, 'w': 0, 's': 1, 't': 900, 'd': day()}}, 'best': {}}}}
    await page.load(storage=old)
    page.check('whoever practised is still there, with the settings they had', [await page.ev("document.getElementById('wk-who').selectedOptions[0].textContent"), await page.text('#wk-settings-sum')], ['Bo', 'Vänd kortet · snabbt inom 8 s · 10 kort per omgång'])
    page.check('the signs too', await page.text('.wk-tile[data-set=t7] .wk-tile-eg'), '7 × 7 = ?')
    page.check('and the pile they were at, from their cards', await page.ev(NEXT), 'dub20')
    await person(page, 'p1')
    page.check('the other one as well: the look, the record and the card', [await page.ev('document.documentElement.dataset.look'), (await page.text('.wk-tile[data-set=t7] .wk-tile-meta')), await page.text('#wk-settings-sum')],
               ['rymden', '10 kort · rekord 0:41', 'Vänd kortet · snabbt inom 8 s · 10 kort per omgång · Rymden 🚀'])
    page.check('a card known a month ago is due', (await page.text('#wk-day-text')).split(' att repetera')[0], '10 kort: 1')
    await page.setting('mode', 'skriv')
    await person(page, 'p2')
    page.check('from now on each has their own', [(await page.me())['settings']['mode'], await page.ev('WK.inspect().store.profiles.p1.settings.mode'), await page.ev("'settings' in WK.inspect().store")], ['vand', 'skriv', False])
    await page.no_errors()


PARTS = [today, choose, goal, path, pause, tabs, memory, later, altered, minute, by_itself, own, piles, link, paper, command, keepfile, tables, calendar, folding, moving, after, still, unseen, twice, tips, keyboard, strip, narrow, words, older]

if __name__ == '__main__':
    main(PARTS)
