#!/usr/bin/env python3
"""The path, the practice and the ways back of piano.html in a real browser:
units folded and unfolded, the day's repetition, the note hunt, the copying
game, how well each note is known, the browser's Back, and what is to be
quiet, awake or connected when.

Started as test-ui.py is, whose first lines say how; page.py is the driver:

    python3 piano/tests/test-ui-practice.py             # every part
    python3 piano/tests/test-ui-practice.py hunt back   # only these
"""
from page import CUT, FITS, GAP, KEPT, OPEN, SCREENS, SHOWN, check, finish, run, settle, solve, start, walk

TODAY = '2026-12-22'


def learnt(before, right):
    """How well a note is known after an answer, by piano-train.js's rule."""
    if before is None:
        return 0.7 if right else 0.2
    return round(before + ((1 if right else 0) - before) / 3, 3)


async def lessons(page, *units):
    """The lessons of these units."""
    return await page.js(f"PN_SONGS.ORDER.filter(e => {list(units)}.includes(e.unit.id)).map(e => e.id)")


def after(ids, **more):
    """What is stored after these lessons, three stars each."""
    return {'v': 1, 'xp': 300, 'days': {'2026-12-21': 40}, 'streak': {'count': 3, 'last': '2026-12-21', 'best': 3},
            'lessons': {i: {'stars': 3, 'times': 1} for i in ids}, 'settings': {}, **more}


async def home(page, *units, **more):
    """The page as somebody has it who has done these units."""
    await page.load()
    ids = await lessons(page, *units) if units else []
    await page.load(store=after(ids, **more))
    await page.ev(f"PN.test.today('{TODAY}')")
    return ids


async def hide(page, hidden, first=''):
    """The page put away, or shown again; at once after what `first` does."""
    await page.ev(f"{first}; Object.defineProperty(document, 'hidden', {{ configurable: true, get: () => {'true' if hidden else 'false'} }});"
                  f"Object.defineProperty(document, 'visibilityState', {{ configurable: true, get: () => '{'hidden' if hidden else 'visible'}' }}); document.dispatchEvent(new Event('visibilitychange'))")


UNITS = "[...document.querySelectorAll('.pn-unit')].map(u => [u.dataset.unit, u.querySelector('.pn-unit-head').getAttribute('aria-expanded') === 'true', u.querySelector('.pn-lessons').checkVisibility()])"
IN_SIGHT = "(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })(document.querySelector('.pn-node[data-state=current]'))"


# ── The path ─────────────────────────────────────────────────────────────────

async def home_suite(page):
    ids = await home(page, 'u1', 'u2')
    g = await page.state()
    units = await page.js(UNITS)
    next_unit = await page.ev(f"PN_SONGS.lessonById({g['next']!r}).unit.id")
    # with u1 and u2 done, u17 and u3 are neither finished nor locked
    check('path: the units with something to do are open, the finished and the locked ones are folded', [[u for u, wide, seen in units if wide and seen], next_unit, len(units) > 10], [['u17', 'u3'], 'u3', True])
    check('path: that lesson is in sight', await page.ev(IN_SIGHT), True)
    head = '.pn-unit[data-unit="u1"] .pn-unit-head'
    check('path: a folded unit says how much of it is done, and its stars', [await page.ev(f"document.querySelector('{head} .pn-unit-count').textContent"), await page.ev(f"document.querySelector('{head} .pn-unit-stars').textContent")],
          [f"{sum(1 for i in ids if i.startswith('u1-'))}/{sum(1 for i in ids if i.startswith('u1-'))}", str(3 * sum(1 for i in ids if i.startswith('u1-')))])
    await page.click(head)
    check('path: a press on its heading unfolds it', dict((u, wide) for u, wide, _ in await page.js(UNITS))['u1'], True)
    await start(page, 'u1-cde')
    await page.click('[data-on-click="pn:quit"]')
    check('path: and it stays so', dict((u, wide) for u, wide, _ in await page.js(UNITS))['u1'], True)
    await page.click(head)
    check('path: pressed again, it is folded', dict((u, seen) for u, _, seen in await page.js(UNITS))['u1'], False)
    locked = await page.js("[...document.querySelectorAll('.pn-unit.is-locked')].map(u => u.dataset.unit)")
    subs = await page.js("[...document.querySelectorAll('.pn-unit.is-locked .pn-unit-sub')].map(e => e.textContent)")
    needs = await page.js(f"{locked}.map(id => PN_SONGS.UNITS.find(u => u.id === id).needs).map(n => [PN_SONGS.UNITS.find(u => u.id === n), PN_SONGS.lessonById(n)])"
                          ".map(([unit, one]) => unit ? `Öppnas efter ”${unit.title}”` : `Öppnas efter ”${PN_SONGS.fillNames(one.lesson.title, 'h')}” i ”${one.unit.title}”`)")
    check('path: a locked unit says what opens it', [len(locked) > 3, subs], [True, needs])
    check('path: be it a whole unit or one lesson of it', [dict(zip(locked, subs)).get(u) for u in ('u18', 'u20')], ['Öppnas efter ”Läsa noter”', 'Öppnas efter ”C-durskalan” i ”Upp till höga C”'])

    # What is next: on with the unit under way, or else what the season asks for.
    got = []
    for at, day in (('u15-lcde', '2026-12-10'), (None, '2026-12-10'), (None, '2026-06-10')):
        await page.load(store=after(await lessons(page, 'u1', 'u3') + ['u15-lcde', 'u2-bj1'], at=at))
        await page.ev(f"PN.test.today('{day}')")
        got.append([(await page.state())['next'], await page.ev("document.querySelector('.pn-node[data-state=current]').dataset.id")])
    check('path: the lesson to do next, in a unit that is begun, before Christmas and in the summer', got, [['u15-lfg'] * 2, ['u2-bj2'] * 2, ['u17-sm1'] * 2])

    # Outside Christmas its songs wait, folded away, with what is taught beside them done.
    got = []
    for day in ('2026-12-10', '2027-03-10'):
        await page.load(store=after(await lessons(page, 'u1', 'u17', 'u3', 'u18', 'u19', 'u14', 'u15') + ['u4-hc', 'u4-skala'], at='u4-skala'))
        await page.ev(f"PN.test.today('{day}')")
        wide = {u: w for u, w, _ in await page.js(UNITS)}
        got.append([(await page.state())['next'], wide['u2'], wide['u4'], wide['u20'], wide['u5']])
    check('path: when the keys are learnt, the Christmas song before Christmas, and in the spring one for the spring, the Christmas ones folded',
          got, [['u4-sa1', True, True, True, True], ['u20-bv1', False, False, True, True]])
    await home(page, 'u1', 'u2')

    # The row of tabs, by keyboard.
    await page.ev("document.getElementById('pn-tab-path').focus()")
    went = []
    for key, vk in (('ArrowRight', 39), ('ArrowRight', 39), ('End', 35), ('ArrowRight', 39), ('ArrowLeft', 37), ('Home', 36)):
        await page.key(key, key, vk)
        went.append((await page.state())['tab'])
    check('tabs: the arrows, Home and End go along them, round the ends', went, ['practice', 'songs', 'badges', 'path', 'badges', 'path'])
    check('tabs: one stop of the Tab key, on the open one', await page.js("[...document.querySelectorAll('.pn-tabs [role=tab]')].map(t => [t.tabIndex, t.getAttribute('aria-selected')])"), [[0, 'true'], [-1, 'false'], [-1, 'false'], [-1, 'false']])
    await page.size(1280, 400)
    await page.ev("document.getElementById('pn-tab-songs').click(); document.getElementById('pn-tab-path').click()")
    check('tabs: the lesson to do next is in sight again on the path', [await page.ev(IN_SIGHT), await page.ev("document.querySelector('.pn-content').scrollTop > 0")], [True, True])

    # Where a tab was left.
    await page.size(1280, 600)
    await page.click('#pn-tab-songs')
    await page.click('.pn-song[data-song="elise"]')
    await settle(page, 'PN.inspect().view', 'song')
    await page.click('[data-on-click="pn:songBack"]')
    place = await page.ev("document.querySelector('.pn-content').scrollTop")
    check('places: back from a song, the list stands where it was left', place > 60, True)
    place = await page.ev("(e => { e.scrollTop -= 40; return e.scrollTop; })(document.querySelector('.pn-content'))")
    # element.click(): the driver's own press scrolls up to the row of tabs.
    await page.ev("document.getElementById('pn-tab-badges').click()")
    check('places: another tab begins at its top', await page.ev("document.querySelector('.pn-content').scrollTop"), 0)
    await page.ev("document.getElementById('pn-tab-songs').click()")
    check('places: and the list still stands where it was', await page.ev("document.querySelector('.pn-content').scrollTop"), place)

    # A fresh page has nothing to repeat, and one song's lessons after another.
    await page.load()
    check('path: with nothing done there is nothing to repeat', await page.ev("document.querySelector('.pn-review')"), None)
    await page.click('#pn-tab-practice')
    check('practice: and the repetition waits for the first lesson, while the games are open', await page.js("[...document.querySelectorAll('.pn-train button')].map(b => b.disabled)"), [True, False, False, False])


# ── The day's repetition ─────────────────────────────────────────────────────

async def review_suite(page):
    skill = {'t60': {'s': 0.95, 'n': 9, 'day': '2026-12-21'}, 't62': {'s': 0.95, 'n': 9, 'day': '2026-12-21'}, 't64': {'s': 0.9, 'n': 9, 'day': '2026-12-21'}, 't65': {'s': 0.1, 'n': 9, 'day': '2026-12-21'}}
    await home(page, 'u1', 'u2', 'u3', skill=skill, songs={'noak': {'stars': 2, 'times': 1, 'best': 0.8}})
    check('repetition: its card stands before the lesson that is next', await page.ev("document.querySelector('.pn-node[data-state=current]').closest('li').previousElementSibling.textContent.startsWith('Dagens repetition')"), True)
    await page.click('.pn-review')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    check('repetition: notes to find and to name, a tune by ear and a piece of a song', [g['run']['kind'], sorted(set(g['run']['types'])), g['run']['types'][-2:]], ['review', ['echo', 'find', 'name', 'play'], ['echo', 'play']])
    check('repetition: a few minutes of it', 8 <= g['run']['count'] <= 12, True)
    check('repetition: first the notes that go worst, from the staff and with no help', [g['ex']['type'], g['ex']['staff'], g['ex']['hint'], g['ex']['letters']], ['find', True, False, False])
    seen, known = [], []
    slips = {'find', 'name'}               # one of each kind goes wrong first
    for _ in range(20):
        g = await page.state()
        if g['view'] != 'lesson':
            break
        kind, note = g['ex']['type'], g['ex']['note']
        if kind == 'find':
            seen.append(note)
        wrong = 1 if kind in slips and note != 65 else 0
        if wrong:
            slips.remove(kind)
        await solve(page, wrong=wrong)
        if kind in ('find', 'name'):
            was, now = ((x['store']['skill'].get(f't{note}') or {}).get('s') for x in (g, await page.state()))
            known.append((kind, note, wrong, now is not None and abs(now - learnt(was, not wrong)) < 0.002))
    g = await page.state()
    check(f'repetition: each note asked for is known a little better, or worse where it went wrong ({len(known)})', [slips, len(known) >= 7, [k for k in known if not k[3]]], [set(), True, []])
    check('repetition: ... five of them: those never asked for, and the one that went wrong', [len(seen), {65, 67, 69} <= set(seen)], [5, True])
    check('repetition: done, twenty points and the way back', [g['view'], g['finish']['kind'], g['finish']['xp'], await page.ev("document.querySelector('#pn-finish h2').textContent"), await page.ev("document.getElementById('pn-next').textContent")],
          ['finish', 'review', 20, 'Repetitionen är klar!', 'Till lektionerna'])
    check('repetition: a day in a row, and the note is known a little better', [g['store']['streak']['count'], g['store']['skill']['t65']['s'] > 0.1, g['store']['review']], [4, True, {'last': TODAY, 'times': 1}])
    await page.click('#pn-next')
    check('repetition: its card is gone for the day', await page.ev("document.querySelector('.pn-review')"), None)
    await page.click('#pn-tab-practice')
    check('repetition: it can be done again all the same', [await page.ev("document.querySelector('[data-game=review] p').textContent"), await page.ev("document.querySelector('[data-game=review] button').disabled")], ['Klar för i dag. Den går bra att göra en gång till.', False])
    await page.click('[data-game="review"] button')
    await settle(page, 'PN.inspect().view', 'lesson')
    await solve(page)
    await page.click('[data-on-click="pn:quit"]')
    check('repetition: left in the middle, it asks first', [await page.ev("document.getElementById('pn-ask').open"), await page.ev("document.getElementById('pn-ask-text').textContent")], [True, 'Repetitionen räknas inte förrän den är klar.'])
    await page.click('#pn-ask-no')
    g = await finish(page)
    check('repetition: a second time the same day gives fewer points', [g['finish']['xp'], await page.ev("document.getElementById('pn-next').textContent")], [8, 'Till träningen'])
    await page.click('#pn-next')
    check('repetition: and leads back to the practice', (await page.state())['tab'], 'practice')
    await page.ev("PN.test.today('2026-12-23')")
    check('repetition: the next day its card is back', await page.ev("document.querySelectorAll('.pn-review').length"), 1)

    # A note with its key lit and its letter under it says nothing of the kind.
    await page.load(store=OPEN)
    g = await walk(page, 'u3-r1', lambda ex: ex['type'] == 'find')
    await solve(page)
    check('notes: one that was shown is not one that was known', [g['ex']['staff'], g['ex']['hint'], (await page.state())['store']['skill']], [True, True, {}])


# ── The note hunt ────────────────────────────────────────────────────────────

GAME = 'PN.inspect().game'


async def hunt_suite(page):
    await home(page, 'u1', 'u2', 'u3', 'u15')
    await page.click('#pn-tab-practice')
    check('hunt: a staff each for the clefs that are known', await page.texts('[data-game="chase"] button'), ['G-klaven', 'Basklaven'])
    await page.click('[data-game="chase"] button[data-clef="treble"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    first = await page.js(GAME)
    check('hunt: the minute is not begun', [first['begun'], first['left'], (await page.state())['sub']], [False, 60, 'Klockan startar när du spelar den första noten.'])
    await page.ev(f"PN.test.hear({first['want'] + 1})")
    check('hunt: nor by a wrong key', (await page.js(GAME))['begun'], False)
    await page.ev(f"PN.test.hear({first['want'] - 1})")
    check('hunt: two wrong ones light the right one', await page.ev("document.querySelector('.pn-key.is-hint').dataset.midi"), str(first['want']))
    await page.ev(f"PN.test.hear({first['want']})")
    g = await page.js(GAME)
    check('hunt: the first right note begins it', [g['begun'], g['found'], await page.ev("document.querySelector('.pn-key.is-hint')")], [True, 1, None])
    # What the answers make of how well each note is known: the first went wrong.
    known = {f"t{first['want']}": learnt(None, False)}
    skill = f'Object.fromEntries(Object.entries({KEPT}.skill).map(([k, v]) => [k, v.s]))'
    check('hunt: a note that went wrong first is not one that is known', await page.js(skill), known)
    for _ in range(7):
        key = f"t{await page.ev(f'{GAME}.want')}"
        await page.ev(f'PN.test.hear({GAME}.want)')
        known[key] = learnt(known.get(key), True)
    now = await page.js(skill)
    check('hunt: and those after it are', [sorted(now), [k for k in now if abs(now[k] - known[k]) > 0.002]], [sorted(known), []])
    g = await page.state()
    check('hunt: how many, and how long is left', [g['game']['found'], g['staff'][:9]], [8, ['is-right'] * 8 + ['is-now']])
    check('hunt: it is said in words', await settle(page, "/^8 noter · (5\\d|60) sekunder kvar$/.test(PN.inspect().sub)", True), True)
    check('hunt: and the bar at the top fills with the minute', await settle(page, "Number(document.getElementById('pn-progress').getAttribute('aria-valuenow')) > 0", True), True)
    check('hunt: the notes have moved on, and the clef still stands at their left', [await page.ev("document.querySelector('.pn-clefpin').classList.contains('is-on')"),
          await page.ev("(r => r('.pn-clefpin').left - r('#pn-staff').left < 3 && Math.abs(r('.pn-clefpin .pn-staffline').top - r('#pn-staff .pn-staff:not(.pn-clefpin) .pn-staffline').top) < 0.6)(s => document.querySelector(s).getBoundingClientRect())")], [True, True])
    await page.click('[data-on-click="pn:quit"]')
    check('hunt: the cross asks first once the minute is begun', await page.js("[PN.inspect().view, document.getElementById('pn-ask').open, document.getElementById('pn-ask-text').textContent]"), ['lesson', True, 'Spelet räknas inte förrän det är slut.'])
    # While the question is there the clock stands still, and then it goes on.
    left = await page.ev(f'{GAME}.left')
    await page.ev('new Promise(r => setTimeout(r, 1500))')
    stood = await page.ev(f'{GAME}.left')
    await page.click('#pn-ask-no')
    check('hunt: ... the clock stands still meanwhile, and goes on after it', [round(left - stood, 1) <= 0.3, await settle(page, f'{GAME}.left < {stood} - 0.5', True)], [True, True])
    await hide(page, True)
    left = await page.ev(f'{GAME}.left')
    await page.ev('new Promise(r => setTimeout(r, 1500))')
    stood = await page.ev(f'{GAME}.left')
    await hide(page, False)
    check('hunt: and so when the page is put away', [round(left - stood, 1) <= 0.3, await settle(page, f'{GAME}.left < {stood} - 0.5', True)], [True, True])
    await page.click('[data-on-click="pn:quit"]')
    await page.click('#pn-ask-yes')
    check('hunt: left before the time is out, it does not count', [(await page.state())['view'], (await page.state())['store']['best']], ['home', {}])

    await page.ev('PN.test.hurry(40)')
    await page.click('[data-game="chase"] button[data-clef="treble"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    for _ in range(5):
        await page.ev(f'PN.test.hear({GAME}.want)')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('hunt: the time is out: a record', [g['finish']['kind'], g['finish']['score'], g['finish']['record'], g['store']['best'], await page.ev("document.querySelector('#pn-finish h2').textContent")], ['game', 5, True, {'chase': 5}, 'Nytt rekord!'])
    record = [g['finish']['accuracy'], await page.ev("document.querySelectorAll('#pn-finish .pn-confetti').length")]
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.ev(f'PN.test.hear({GAME}.want + 1)')
    for _ in range(3):
        await page.ev(f'PN.test.hear({GAME}.want)')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('hunt: confetti for a record, and the share that was right at once', [record, [round(g['finish']['accuracy'], 2), await page.ev("document.querySelectorAll('#pn-finish .pn-confetti').length")]], [[1, 1], [0.67, 0]])
    check('hunt: fewer the next time, and the record stands beside it', [g['finish']['score'], g['finish']['record'], await page.js("[...document.querySelectorAll('#pn-finish .pn-tile')].slice(0, 2).map(t => t.textContent)")], [3, False, ['3noter', '5rekord']])
    await page.click('#pn-next')
    check('hunt: back to the practice, where the record is', [(await page.state())['tab'], await page.ev("document.querySelector('[data-game=chase] .pn-record').textContent")], ['practice', 'Rekord: G-klaven 5'])

    await page.click('[data-game="chase"] button[data-clef="bass"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    check('hunt: in the bass clef, on the keys of the left hand', [g['ex']['clef'], g['keys'], max(g['ex']['midis']) <= 60, await page.ev("document.querySelectorAll('#pn-staff .pn-clef-f').length > 0")], ['bass', {'lo': 48, 'hi': 60}, True, True])
    await page.ev(f'PN.test.hear({GAME}.want)')
    await settle(page, 'PN.inspect().view', 'finish')
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('hunt: and once more, in the same clef', (await page.state())['ex']['clef'], 'bass')


# ── The copying game ─────────────────────────────────────────────────────────

async def copy_suite(page):
    await home(page, 'u1', 'u2')
    await page.ev('PN.test.hurry(5)')
    await page.click('#pn-tab-practice')
    await page.click('[data-game="copy"] button[data-lights="yes"]')
    await settle(page, f'{GAME}.turn', True)
    g = await page.js(GAME)
    check('copying: one note to begin with, three hearts', [g['round'], g['hearts'], len(g['midis']), await page.ev("document.querySelectorAll('.pn-hearts .is-on').length")], [1, 3, 1, 3])
    for n in (1, 2, 3):
        g = await page.js(GAME)
        for m in g['midis']:
            await page.ev(f'PN.test.hear({m})')
        await settle(page, f'{GAME}.round === {n + 1} && {GAME}.turn', True)
    g2 = await page.js(GAME)
    check('copying: right, and it grows by a note at its end', [g2['round'], g2['midis'][:3], g2['best']], [4, g['midis'], 3])
    check('copying: the number and the word say so', [await page.ev("document.querySelector('.pn-copy .pn-bigname').textContent"), await page.ev("document.querySelector('.pn-copyunit').textContent")], ['4', 'toner'])
    await page.ev(f"PN.test.hear({g2['midis'][0] + 1}); PN.test.hear({g2['midis'][0] + 2})")
    g = await page.state()
    check('copying: a wrong note costs a heart, and the right one is shown', [g['game']['hearts'], g['feedbackState'], await page.ev("document.querySelector('.pn-key.is-hint').dataset.midi")], [2, 'bad', str(g2['midis'][0])])
    check('copying: how many hearts are left, in words too', await page.ev("document.querySelector('.pn-hearts').getAttribute('aria-label')"), '2 hjärtan kvar')
    check('copying: then the same is played once more', [await settle(page, f'{GAME}.turn', True), (await page.js(GAME))['midis']], [True, g2['midis']])
    await page.click('#pn-alt')
    check('copying: and again when asked for', [await page.ev(f'{GAME}.turn'), await settle(page, f'{GAME}.turn', True), (await page.js(GAME))['hearts']], [False, True, 2])
    for _ in range(2):
        await settle(page, f'{GAME}.turn', True)
        await page.ev(f"PN.test.hear({g2['midis'][0] + 1})")
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('copying: with no heart left it is over, and three in a row are kept', [g['finish']['score'], g['store']['best']], [3, {'copy': 3}])
    check('copying: every note that was right counts: one, two and three', g['store']['notes'], 6)

    await page.click('#pn-next')
    check('copying: the record stands on the practice', await page.ev("document.querySelector('[data-game=copy] .pn-record').textContent"), 'Rekord: med ljus 3')
    await page.ev("window.__lit = 0; new MutationObserver(l => { for (const m of l) if (m.target.classList && m.target.classList.contains('is-down')) window.__lit++; }).observe(document.getElementById('pn-keys'), { subtree: true, attributes: true, attributeFilter: ['class'] })")
    await page.click('[data-game="copy"] button[data-lights="no"]')
    await settle(page, f'{GAME}.turn', True)
    g = await page.state()
    check('by ear: two notes, the first key marked and none lit', [g['game']['round'], await page.js("[...document.querySelectorAll('.pn-key.is-show')].map(k => Number(k.dataset.midi))"), await page.ev('window.__lit'), g['sub']],
          [2, [g['game']['midis'][0]], 0, 'Din tur! Den första tangenten är markerad.'])
    for m in g['game']['midis']:
        await page.ev(f'PN.test.hear({m})')
    await settle(page, f'{GAME}.round', 3)
    # Put away and left while the page plays.
    await page.ev('PN.test.hurry(1)')
    await settle(page, "PN.inspect().sub === 'Lyssna …' && PN.inspect().sounding > 0", True)
    await hide(page, True)
    g = await page.state()
    check('by ear: put away while it plays, it is quiet, and then the player\'s turn', [g['sounding'], g['game']['turn'], g['alt']], [0, True, 'Lyssna igen'])
    await hide(page, False)
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().sounding > 0', True)
    check('by ear: left while it plays, it is quiet at once', await page.js("(document.querySelector('[data-on-click=\"pn:quit\"]').click(), document.getElementById('pn-ask-yes').click(), [PN.inspect().view, PN.inspect().sounding])"), ['home', 0])
    await page.ev('PN.test.hurry(5)')
    await page.click('[data-game="copy"] button[data-lights="no"]')
    for _ in range(3):
        await settle(page, f'{GAME}.turn', True)
        await page.ev(f'PN.test.hear({GAME}.midis[0] + 1)')
    await settle(page, 'PN.inspect().view', 'finish')
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('by ear: and once more is by ear too', (await page.js(GAME))['round'], 2)


# ── How well each note is known ──────────────────────────────────────────────

async def notes_suite(page):
    skill = {'t60': {'s': 0.95, 'n': 9, 'day': '2026-12-21'}, 't62': {'s': 0.55, 'n': 9, 'day': '2026-12-21'}, 't64': {'s': 0.1, 'n': 9, 'day': '2026-12-21'}, 't67': {'s': 0.35, 'n': 9, 'day': '2026-12-21'}, 'b48': {'s': 0.9, 'n': 3, 'day': '2026-12-21'}}
    await home(page, 'u1', 'u2', 'u3', 'u15', skill=skill)
    await page.click('#pn-tab-practice')
    rows = await page.js("[...document.querySelectorAll('.pn-notesbox')].map(b => [...b.querySelectorAll('.pn-n')].map(g => [g.querySelector('.pn-letter').textContent, ['is-strong', 'is-fair', 'is-weak'].find(c => g.classList.contains(c)) || '', g.querySelectorAll('.pn-verdict').length]))")
    check('your notes: on a staff for each clef, coloured by how well they are known, the weak one with a sign', [rows[0][:5], rows[1][:2]], [[['C', 'is-strong', 0], ['D', 'is-fair', 0], ['E', 'is-weak', 1], ['F', '', 0], ['G', 'is-weak', 1]], [['C', 'is-strong', 0], ['D', '', 0]]])
    # Down among them, away and back: where the tab was left, though its
    # staves are drawn anew.
    await page.size(734, 340, True)
    await page.ev("document.querySelector('.pn-content').scrollTop = 1e6")
    left = await page.ev("Math.round(document.querySelector('.pn-content').scrollTop)")
    await page.ev("document.querySelector('[data-game=chase] button').click()")
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.click('[data-on-click="pn:quit"]')
    check('your notes: back from a game, the practice stands where it was left', [left > 300, await page.ev("Math.round(document.querySelector('.pn-content').scrollTop)")], [True, left])
    # ... and the same when the staves were drawn while another tab was open.
    await page.ev("document.getElementById('pn-tab-path').click()")
    await page.ev("document.querySelector('.pn-review').click()")
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.click('[data-on-click="pn:quit"]')
    check('your notes: and after something else on the path',
          await page.ev("(() => { document.getElementById('pn-tab-practice').click(); return Math.round(document.querySelector('.pn-content').scrollTop); })()"), left)
    await page.size()
    check('your notes: as many as have been read', [len(r) for r in rows], await page.js("(t => ['treble', 'bass'].map(c => t.read.filter(e => e.clef === c).length))(PN_SONGS.taught(id => !!PN.inspect().store.lessons[id]))"))
    await page.ev('PN_SOUND.clearLog()')
    await page.click('.pn-notesbox .pn-n:nth-of-type(2) .pn-head')
    check('your notes: a press on one plays it', await page.js("PN_SOUND.log()"), ['note:62'])
    await page.ev("PN.test.today('2027-03-22')")
    faded = await page.js("['is-strong', 'is-fair', 'is-weak'].map(c => document.querySelectorAll(`.pn-notesbox .pn-n.${c}`).length)")
    check('your notes: not played for three months, none of them is sure any more', [faded[0], sum(faded)], [0, len(skill)])


# ── The browser's Back ───────────────────────────────────────────────────────

# Whether the page has a place of its own in the browser's history.
PLACE = '!!(history.state && history.state.pn)'


async def back_suite(page):
    await page.load(store=OPEN)
    here = await page.ev('location.href')

    async def back():
        await page.ev('history.back()')

    await page.click('#pn-tab-songs')
    await page.click('.pn-song[data-song="noak"]')
    check('back: away from home the page has a place of its own in the browser', await page.js('history.state'), {'pn': True})
    await back()
    check('back: from a song to the list', [await settle(page, 'PN.inspect().view', 'home'), (await page.state())['tab'], await page.ev('location.href')], ['home', 'songs', here])
    check('back: ... and nothing is left behind', await page.ev(PLACE), False)

    await page.click('.pn-song[data-song="noak"]')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await back()
    check('back: from what is played to its song', await settle(page, 'PN.inspect().view', 'song'), 'song')
    await page.click('[data-on-click="pn:songBack"]')
    check('back: the page\'s own way home takes the place away', [await settle(page, PLACE, False), (await page.state())['view']], [False, 'home'])
    # Home and away again before the browser has taken its step back.
    await page.click('.pn-song[data-song="noak"]')
    await page.ev("document.querySelector('[data-on-click=\"pn:songBack\"]').click(); document.querySelector('.pn-song[data-song=\"noak\"]').click()")
    await settle(page, PLACE, False, tries=20)
    check('back: home and away again at once, there is a place again', [await settle(page, PLACE, True), (await page.state())['view']], [True, 'song'])
    # The end of a song leads back to it, by any way.
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await finish(page)
    await page.key('Escape', 'Escape', 27)
    check('Escape: from the end of a song to its page', [(await page.state())['view'], (await page.state())['songPage']['id']], ['song', 'noak'])
    await page.click('[data-on-click="pn:songBack"]')
    await settle(page, PLACE, False)

    # In the middle of a lesson it asks, and staying stays.
    await page.click('#pn-tab-path')
    await start(page, 'u1-cde')
    await solve(page)
    await back()
    check('back: in the middle of a lesson the page asks, and does not leave', [await settle(page, "document.getElementById('pn-ask').open", True), (await page.state())['view'], await page.ev('location.href')], [True, 'lesson', here])
    await page.click('#pn-ask-no')
    await back()
    check('back: and asks again the next time', await settle(page, "document.getElementById('pn-ask').open", True), True)
    await back()
    check('back: with the question open, it is the question that goes', [await settle(page, "document.getElementById('pn-ask').open", False), (await page.state())['view']], [False, 'lesson'])
    await back()
    await settle(page, "document.getElementById('pn-ask').open", True)
    await page.click('#pn-ask-yes')
    check('back: yes, and it is home', [await settle(page, 'PN.inspect().view', 'home'), await settle(page, PLACE, False)], ['home', False])

    # Escape, and a lesson that is over.
    await start(page, 'u1-cde')
    await page.key('Escape', 'Escape', 27)
    check('Escape: out of a lesson that is not begun', (await page.state())['view'], 'home')
    await settle(page, PLACE, False)
    await start(page, 'u1-cde')
    await solve(page)
    asks = "document.getElementById('pn-ask').open"
    seen = []
    for _ in range(2):
        await page.key('Escape', 'Escape', 27)
        seen.append(await page.ev(asks))
    check('Escape: in the middle of one it asks, and once more is no', [seen, (await page.state())['view']], [[True, False], 'lesson'])
    before = (await page.state())['last']
    await page.key('Escape', 'Escape', 27)
    await page.key('a', 'KeyA', 65)
    check('keys: letters are no piano while the question is open', [await page.ev(asks), (await page.state())['last']], [True, before])
    await page.click('#pn-ask-yes')
    await settle(page, PLACE, False)
    await start(page, 'u1-cde')
    await finish(page)
    await back()
    check('back: from the end of a lesson home', await settle(page, 'PN.inspect().view', 'home'), 'home')

    # Opened again in the middle of a lesson.
    await start(page, 'u1-cde')
    await page.ev('window.__old = true; location.reload()')
    await settle(page, "typeof PN !== 'undefined' && !window.__old && document.readyState === 'complete' && document.querySelectorAll('.pn-node').length > 10", True)
    check('back: the page opened again in a lesson is home, with no place left behind', [await settle(page, PLACE, False), (await page.state())['view'], await page.ev('location.href')], [False, 'home', here])
    await start(page, 'u1-cde')
    check('back: and the next lesson has its own', await page.js('history.state'), {'pn': True})


# ── Quiet, awake, connected ──────────────────────────────────────────────────

LOCKS = """(() => { window.__locks = []; window.__waiting = [];
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    if (window.__slow) await new Promise(r => { window.__waiting.push(r); });
    const lock = new EventTarget(); lock.released = false;
    lock.release = async () => { if (!lock.released) { lock.released = true; lock.dispatchEvent(new Event('release')); } };
    window.__locks.push(lock); return lock; } } }); })()"""

MIDI = """(() => { const input = { onmidimessage: null }; window.__midi = input; window.__asked = 0;
  navigator.requestMIDIAccess = async () => { window.__asked++; return { inputs: new Map([['a', input]]), onstatechange: null }; };
  const query = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = async d => (d.name === 'midi' ? { state: window.__granted || 'granted' } : query(d)); })()"""


async def quiet_suite(page):
    await page.load(store=OPEN)
    await page.ev(LOCKS)
    g = await walk(page, 'u2-bj1', lambda ex: ex['type'] == 'play')
    first = g['ex']['midis'][0]

    # Listening in the middle of a melody: what was played stays played.
    await page.ev(f'PN.test.hear({first})')
    await page.click('#pn-alt')
    await settle(page, "document.querySelectorAll('#pn-staff .is-now').length", 1)
    check('listen: the page plays, and the button stops it', [(await page.state())['alt'], (await page.state())['sounding'] > 0], ['Stopp', True])
    check('listen: a key played meanwhile is no answer', await page.ev(f"PN.test.hear({g['ex']['midis'][1]})"), None)
    await page.click('#pn-alt')
    g = await page.state()
    check('listen: pressed again it is quiet, and what was played is still played', [g['alt'], g['sounding'], g['staff'][:3]], ['Lyssna', 0, ['is-right', 'is-now', '']])
    await page.click('#pn-alt')
    await page.click('#pn-alt')
    await page.ev(f"PN.test.hear({g['ex']['midis'][1]})")
    check('listen: twice over, the next note still counts', (await page.state())['staff'][:3], ['is-right', 'is-right', 'is-now'])

    # The page put away while it plays.
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().sounding > 0', True)
    check('awake: the screen is kept from sleeping in a lesson', [await page.ev('window.__locks.length'), (await page.state())['awake']], [1, True])
    await hide(page, True)
    await page.ev('window.__locks[0].release()')        # as a browser does with a hidden page's
    g = await page.state()
    check('hidden: the page falls silent, and waits where it was', [g['sounding'], g['alt'], g['staff'][:3], g['awake']], [0, 'Lyssna', ['is-right', 'is-right', 'is-now'], False])
    await hide(page, False)
    check('awake: shown again, the screen is kept awake again', [await settle(page, 'window.__locks.length', 2), await settle(page, 'PN.inspect().awake', True)], [2, True])
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().sounding > 0', True)
    await page.click('[data-on-click="pn:quit"]')
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('quiet: a lesson that is left sounds no more, and the screen may sleep', [g['view'], g['sounding'], g['awake'], await page.ev('window.__locks[1].released')], ['home', 0, False, True])

    # A melody to copy: put away while the page plays it, and left then.
    await walk(page, 'u2-bj1', lambda ex: ex['type'] == 'echo')
    await settle(page, 'PN.inspect().sounding > 0', True)
    await hide(page, True)
    g = await page.state()
    check('hidden: so does a melody to copy, and then it is the pupil\'s turn', [g['sounding'], g['alt'], g['sub']], [0, 'Lyssna igen', '… och nu är det din tur!'])
    await hide(page, False)
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().sounding > 0', True)
    check('quiet: and left while it plays, it sounds no more', await page.js("(document.querySelector('[data-on-click=\"pn:quit\"]').click(), document.getElementById('pn-ask-yes').click(), [PN.inspect().view, PN.inspect().sounding])"), ['home', 0])
    locks = await page.ev('window.__locks.length')

    # Granted when the lesson has been left already.
    await page.ev('window.__slow = true')
    await start(page, 'u2-bj1')
    await page.click('[data-on-click="pn:quit"]')
    await page.ev('window.__waiting.splice(0).forEach(give => give())')
    check('awake: asked for too late, it is given back', [await settle(page, 'window.__locks.length', locks + 1), await settle(page, f'window.__locks[{locks}].released', True), (await page.state())['awake']], [locks + 1, True, False])
    for _ in range(2):
        await start(page, 'u2-bj1')
        if not await page.ev('window.__waiting.length > 1'):
            await page.click('[data-on-click="pn:quit"]')
    await page.ev('window.__waiting.splice(0).forEach(give => give()); window.__slow = false')
    held = 'window.__locks.filter(l => !l.released).length'
    check('awake: asked for twice before it is given, one is kept', [await settle(page, 'window.__locks.length', locks + 3), await settle(page, held, 1), (await page.state())['awake']], [locks + 3, 1, True])
    await page.click('[data-on-click="pn:quit"]')
    check('awake: ... and none once the lesson is left', await settle(page, held, 0), 0)

    # A song's page, and the editor: put away, they are quiet and stay so.
    await page.click('#pn-tab-songs')
    await page.click('.pn-song[data-song="noak"]')
    await page.click('#pn-song-listen')
    await settle(page, 'PN.inspect().sounding > 0', True)
    await hide(page, True)
    g = await page.state()
    check('hidden: so does the song that was being listened to', [g['songPage']['playing'], g['sounding']], [False, 0])
    await hide(page, False)
    await page.click('[data-on-click="pn:songBack"]')
    await page.click('.pn-song-new')
    await page.fill('#pn-own-text', 'C D E F G A')
    await page.click('#pn-own-listen')
    await settle(page, 'PN.inspect().sounding > 0', True)
    await hide(page, True)
    g = await page.state()
    check('hidden: and the melody in the editor', [g['own']['playing'], g['sounding'], await page.ev("document.getElementById('pn-own-listen').textContent")], [False, 0, 'Lyssna'])
    await hide(page, False)
    await page.click('#pn-own [data-on-click="pn:close"]')
    await page.click('#pn-tab-path')
    await page.ev("PN_SOUND.effect('fanfare')")
    ringing = await page.ev('PN.inspect().sounding')
    await hide(page, True)
    check('hidden: and whatever else there was to hear', [ringing > 0, await page.ev('PN.inspect().sounding')], [True, 0])
    await hide(page, False)

    # What the page goes on with by itself waits for somebody to be there.
    i = "PN.inspect().run.i"
    for what, away, back in (('the page is put away', lambda first: hide(page, True, first), lambda: hide(page, False)),
                             ('a question is open', lambda first: page.ev(f"{first}; document.querySelector('[data-on-click=\"pn:quit\"]').click()"), lambda: page.click('#pn-ask-no'))):
        await page.ev('PN.test.reload()')
        g = await walk(page, 'u1-cde', lambda ex: ex['type'] == 'find')
        await away(f"PN.test.hear({g['ex']['note']})")
        await page.ev('new Promise(r => setTimeout(r, 2000))')
        stood = await page.ev(i)
        await back()
        check(f'waiting: the next exercise does not come while {what}, and does after', [stood - g['run']['i'], await settle(page, i, g['run']['i'] + 1)], [0, g['run']['i'] + 1])
    await page.ev('PN.test.reload()')
    await hide(page, True, "document.querySelector('.pn-node[data-id=\"u1-noak1\"]').click()")
    await page.ev('new Promise(r => setTimeout(r, 1200))')
    quiet = await page.ev('PN.inspect().sounding')
    await hide(page, False)
    check('waiting: nor does a card begin to play out of sight', [quiet, await settle(page, 'PN.inspect().sounding > 0', True)], [0, True])
    await page.ev('PN.test.reload()')

    # In time: a page put away begins again from the start.
    await page.ev('PN.test.hurry(2)')
    await walk(page, 'u1-hand', lambda ex: ex['type'] == 'tempo')
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().tempo.state', 'running')
    await hide(page, True)
    await hide(page, False)
    check('hidden: a melody in time waits to be begun again', [(await page.state())['tempo']['state'], (await page.state())['go']], ['ready', 'Starta'])
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().tempo.state', 'running')
    await page.ev("PN.test.hear(60); document.querySelector('[data-on-click=\"pn:quit\"]').click()")
    check('waiting: and so under a question', [await page.ev("document.getElementById('pn-ask').open"), (await page.state())['tempo']['state']], [True, 'ready'])
    await page.click('#pn-ask-no')
    await page.ev('PN.test.reload()')

    # A keyboard with a cable.
    await page.ev(MIDI)
    await page.click('[data-on-click="pn:settings"]')
    await page.click('#pn-settings [data-on-click="pn:midi"]')
    check('MIDI: a keyboard is found, and remembered', [await settle(page, "document.getElementById('pn-midi-state').textContent", 'En klaviatur ansluten.'), (await page.state())['store']['settings']['midi']], ['En klaviatur ansluten.', True])
    await page.click('#pn-settings .pn-dialog-foot .pn-btn-go')
    heard = []
    for data in ([0x90, 64, 90], [0x80, 60, 64], [0x90, 62, 0], [0xB0, 65, 127], [0x95, 69, 40]):
        await page.ev(f'window.__midi.onmidimessage({{ data: {data} }})')
        heard.append((await page.state())['last'])
    check('MIDI: a key down on it is a key played, on any channel; not one let go, in either way, nor the pedal', heard, [{'midi': m, 'source': 'midi', 'answer': None} for m in (64, 64, 64, 64, 69)])
    # The next visit, with the stand-in there before the page's scripts.
    script = (await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': MIDI}))['result']['identifier']
    await page.reload()
    check('MIDI: on the next visit it is there by itself', [await settle(page, 'window.__asked', 1), await settle(page, "typeof window.__midi.onmidimessage", 'function')], [1, 'function'])
    await page.load()
    await page.click('[data-on-click="pn:settings"]')
    check('MIDI: nor looked for on a page that has had none', await page.ev('window.__asked'), 0)
    await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': script})
    await page.load(store=dict(OPEN, settings={'openAll': True, 'midi': True}))
    script = (await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': MIDI + "; window.__granted = 'prompt'"}))['result']['identifier']
    await page.reload()
    await page.click('[data-on-click="pn:settings"]')
    check('MIDI: but nobody is asked anything', await page.ev('window.__asked'), 0)
    await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': script})


# ── On a phone ───────────────────────────────────────────────────────────────

async def small_suite(page):
    await page.load()
    store = after(await lessons(page, 'u1', 'u2', 'u3', 'u15'), best={'chase': 12, 'chaseBass': 7, 'copy': 5, 'ear': 4}, skill={'t60': {'s': 0.9, 'n': 9, 'day': '2026-12-21'}, 't62': {'s': 0.1, 'n': 9, 'day': '2026-12-21'}})
    for name, (w, h) in SCREENS.items():
        least = 16 if 'on its side' in name else 13
        await page.load(width=w, height=h, mobile=True, store=store)
        await page.ev(f"PN.test.today('{TODAY}')")
        check(f'{name}: the path is no wider than the screen, the repetition\'s card in sight with the lesson that is next', await page.js(f"{FITS}('.pn-review', '.pn-node[data-state=current]')"), [[], []])
        await page.click('#pn-tab-practice')
        check(f'{name}: nor is the practice', [(await page.js(f"{FITS}('.pn-tabs')"))[1], await page.ev("[...document.querySelectorAll('.pn-train button, .pn-notesbox')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 36; })")], [[], True])
        await page.click('[data-game="chase"] button[data-clef="treble"]')
        await settle(page, 'PN.inspect().view', 'lesson')
        gap = await page.ev(f"{GAP}('#pn-staff')")
        check(f'{name}: the hunt fits, its notes as large as a lesson\'s ({gap}px)', [await page.js(f"{FITS}('.pn-lbar .pn-iconbtn', '.pn-lbar .pn-micbtn', '.pn-progress', '.pn-prompt', '#pn-sub', '#pn-staff', '#pn-keys')"), await page.js(CUT), gap >= least], [[[], []], [], True])
        await page.click('[data-on-click="pn:quit"]')
        await page.click('[data-game="copy"] button[data-lights="yes"]')
        await settle(page, f'{GAME}.turn', True)
        check(f'{name}: and the copying game, with its hearts', [await page.js(f"{FITS}('.pn-lbar .pn-iconbtn', '.pn-lbar .pn-micbtn', '.pn-progress', '.pn-prompt', '#pn-card', '.pn-hearts', '#pn-keys', '#pn-alt')"), await page.js(CUT)], [[[], []], []])
        await page.ev('PN.test.reload()')


PARTS = {'home': home_suite, 'review': review_suite, 'hunt': hunt_suite, 'copy': copy_suite, 'notes': notes_suite, 'back': back_suite, 'quiet': quiet_suite, 'small': small_suite}
if __name__ == '__main__':
    run(PARTS)
