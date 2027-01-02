#!/usr/bin/env python3
"""piano.html in a real browser.

Lessons are walked an exercise at a time: keys are pressed on the screen's
keyboard with the mouse (a trusted click, after which a browser lets a page
use sound), on the computer's keyboard, or handed to the page as heard
(PN.test.hear). Piano notes made in the page by synth.js are played through
the page's real audio path in place of the microphone (PN.test.play), and a
MediaStream is handed to the page by getUserMedia after a trusted click on
the microphone button (why not Chrome's own fake microphone: it never
settles in headless Chrome on macOS; see ../../gitarr/tests/test-ui.py).

Start a server on the repository root and headless Chrome, by default on
ports 8851 and 9351 (PN_HTTP_PORT and PN_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too:

    python3 resources/tests/serve.py 8851
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9351 --no-first-run \\
      --user-data-dir=/tmp/pntest --disable-gpu \\
      --autoplay-policy=no-user-gesture-required --mute-audio about:blank

    python3 piano/tests/test-ui.py              # every part, one after another
    python3 piano/tests/test-ui.py mic phones   # only these

This is the path, the lessons, the settings, the microphone and the screens;
test-ui-songs.py and test-ui-practice.py have the songs and the practice, and
page.py what the three share.

With PN_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
from page import CUT, KEPT, MIC_STUB, OPEN, SCREENS, SHOWN, check, finish, next_exercise, play_in_time, run, settle, solve, start, walk


async def counts(page):
    """How many lessons, songs, Christmas songs and badges there are is for
    piano-songs.js and piano-game.js to say (their own tests pin the numbers):
    here the page is checked against them."""
    return await page.js('[PN_SONGS.ORDER.length, PN_SONGS.SONGS.length, PN_SONGS.SONGS.filter(s => s.xmas).length, PN_GAME.BADGES.length]')


async def main_suite(page):
    await page.load()
    LESSONS, SONGS, XMAS, BADGES = await counts(page)
    g = await page.state()
    check('home: the page opens on the path', [g['view'], g['tab'], await page.ev('document.title')], ['home', 'path', 'Pianoskolan — kvot ab'])
    check('home: there are lessons and songs to show', [LESSONS >= 92, SONGS >= 16, XMAS >= 9], [True, True, True])
    nodes = await page.js("[...document.querySelectorAll('.pn-node')].map(b => [b.dataset.id, b.dataset.state, b.disabled])")
    check('home: every lesson, the first one waiting, the rest locked',
          [len(nodes), nodes[0], sum(1 for n in nodes if n[1] == 'locked' and n[2])], [LESSONS, ['u1-cde', 'current', False], LESSONS - 1])
    check('home: no days, no points, no stars yet',
          await page.js("['streak', 'goal', 'stars'].map(k => document.getElementById('pn-stat-' + k).textContent)"), ['0', '0/40', '0'])
    check('home: a locked lesson does not start', [await page.click('.pn-node[data-id="u1-fg"]'), (await page.state())['view']], [None, 'home'])
    await page.shot('home.png')
    await page.click('#pn-tab-songs')
    check('home: the songs, and a card for an own one',
          await page.js("[document.getElementById('pn-songs').hidden, document.querySelectorAll('.pn-song[data-song]').length, document.querySelectorAll('[data-group=xmas] .pn-song').length, !!document.querySelector('.pn-song-new')]"),
          [False, SONGS, XMAS, True])
    await page.shot('songs.png')
    await page.click('#pn-tab-badges')
    check('home: every badge, none earned',
          await page.js("[document.querySelectorAll('.pn-badge').length, document.querySelectorAll('.pn-badge.is-got').length]"), [BADGES, 0])
    await page.shot('badges.png')
    await page.click('#pn-tab-path')
    check('home: the site lists the page in its menu', await page.ev("[...document.querySelectorAll('#menu [aria-current], #menu a')].some(e => e.textContent.includes('Pianoskolan'))"), True)

    # The first lesson, with the mistakes a beginner makes.
    await start(page, 'u1-cde')
    g = await page.state()
    check('lesson: opens on a card that explains', [g['ex']['type'], g['prompt'], g['go'], g['run']['count']], ['info', 'Här bor C, D och E', 'Fortsätt', 12])
    check('lesson: the site\'s header and footer are out of the way',
          await page.js(f"[{SHOWN}('body > header'), {SHOWN}('body > footer'), {SHOWN}('.pn-top')]"), [False, False, False])
    check('lesson: the keys from C to C, the three it is about lit and named',
          await page.js("[document.querySelectorAll('.pn-white').length, document.querySelectorAll('.pn-black').length,"
                        " [...document.querySelectorAll('.pn-key.is-show')].map(k => k.querySelector('.pn-keyname').textContent).join('')]"), [8, 5, 'CDE'])
    await page.shot('lesson-info.png')
    await solve(page)
    g = await page.state()
    check('find: asks for C with its key lit', [g['ex']['type'], g['prompt'], g['ex']['hint'], await page.ev("document.querySelector('.pn-key.is-hint').dataset.midi")],
          ['find', 'Spela C', True, '60'])
    await page.ev('PN_SOUND.clearLog()')
    await page.click('.pn-key[data-midi="62"]')
    g = await page.state()
    check('find: a wrong key on the screen sounds, and is gently wrong',
          [g['feedback'], g['feedbackState'], g['last'], g['sounds']], ['Det var D. Leta lite till!', 'bad', {'midi': 62, 'source': 'screen', 'answer': 'wrong'}, ['note:62']])
    await page.click('.pn-key[data-midi="60"]')
    g = await page.state()
    check('find: the right key', [g['feedbackState'], g['feedback'].endswith('Det är C.'), g['go'], g['sounds'][-2:]], ['good', True, 'Fortsätt', ['note:60', 'right']])
    check('find: it goes on by itself', await next_exercise(page, 1), True)
    await solve(page)
    await solve(page)
    g = await page.state()
    check('find: then without the lit key, and without names that would give it away',
          [g['ex']['hint'], g['sub'], await page.ev("document.querySelector('.pn-key.is-hint')"), await page.ev("getComputedStyle(document.querySelector('.pn-white .pn-keyname')).visibility")],
          [False, 'Var sitter den?', None, 'hidden'])
    await page.shot('lesson-find.png')
    target = g['ex']['note']
    await page.ev(f'PN.test.hear({target + 1})')
    check('find: one wrong key gives no hint', await page.ev("document.querySelector('.pn-key.is-hint')"), None)
    await page.ev(f'PN.test.hear({target - 1})')
    check('find: the second one lights the key', await page.ev("document.querySelector('.pn-key.is-hint').dataset.midi"), str(target))
    await page.ev(f'PN.test.hear({target})')
    await page.click('#pn-go')
    await next_exercise(page, 4)
    g = await page.state()
    check('find: wrong keys cost one mark, however many', [g['run']['items'], g['run']['right']], [4, 2])
    await solve(page)
    await solve(page)
    g = await page.state()
    check('name: a key is lit and names are offered', [g['ex']['type'], g['ex']['from'], len(g['ex']['choices']), await page.ev("document.querySelectorAll('.pn-choice').length")], ['name', 'key', 3, 3])
    await page.shot('lesson-name.png')
    other = [c for c in g['ex']['choices'] if c != g['ex']['note']][0]
    await page.click(f'.pn-choice[data-midi="{other}"]')
    g2 = await page.state()
    check('name: a wrong name is crossed out', [g2['feedbackState'], await page.ev(f"document.querySelector('.pn-choice[data-midi=\"{other}\"]').disabled")], ['bad', True])
    await page.click(f'.pn-choice[data-midi="{g["ex"]["note"]}"]')
    check('name: the right name', (await page.state())['feedbackState'], 'good')
    await page.click('#pn-go')
    await next_exercise(page, 7)
    await solve(page)
    g = await page.state()
    check('echo: the page plays first', [g['ex']['type'], g['prompt'], g['sub']], ['echo', 'Lyssna och härma', 'Först spelar jag …'])
    await page.ev(f"PN.test.hear({g['ex']['midis'][0]})")
    check('echo: a key played meanwhile does not count', (await page.state())['staff'].count('is-right'), 0)
    await settle(page, 'PN.inspect().alt', 'Lyssna igen')
    g = await page.state()
    check('echo: then it is the pupil\'s turn, the first note marked', [g['sub'], g['staff'][0]], ['… och nu är det din tur!', 'is-now'])
    await page.ev(f"PN.test.hear({g['ex']['midis'][0]})")
    check('echo: a right note turns green and the next is marked', (await page.state())['staff'][:2], ['is-right', 'is-now'])
    await page.shot('lesson-echo.png')
    for m in g['ex']['midis'][1:]:
        await page.ev(f'PN.test.hear({m})')
    g = await page.state()
    check('echo: all of it right', [g['feedbackState'], g['feedback'].endswith('Alla toner rätt.')], ['good', True])
    await page.click('#pn-go')
    await next_exercise(page, 9)
    await solve(page, wrong=1)
    g = await page.state()
    check('play: the last exercise is a little tune from the staff, the next key lit',
          [g['ex']['type'], g['ex']['midis'], g['ex']['hint'], await page.ev("document.querySelector('.pn-key.is-hint').dataset.midi")], ['play', [60, 62, 64, 62, 60], True, '60'])
    check('play: letters under the notes in the first unit', await page.ev("[...document.querySelectorAll('.pn-letter')].map(t => t.textContent).join('')"), 'CDEDC')
    await page.shot('lesson-play.png')
    lit = []
    for m in g['ex']['midis']:
        lit.append(await page.js("[...document.querySelectorAll('.pn-key.is-hint')].map(k => Number(k.dataset.midi))"))
        await page.ev(f'PN.test.hear({m})')
    check('play: and so on to its end, one key at a time', lit, [[m] for m in g['ex']['midis']])
    await page.click('#pn-go')
    await next_exercise(page, g['run']['i'])
    g = await page.state()
    check('finish: the lesson is over, with two stars for 80 % (16 of 20 right the first time)',
          [g['view'], g['finish']['stars'], g['finish']['xp'], round(g['finish']['accuracy'], 2), g['finish']['badges']], ['finish', 2, 25, 0.8, ['first', 'real']])
    check('finish: stored', [g['store']['lessons'], g['store']['xp'], g['store']['streak']['count'], g['next']], [{'u1-cde': {'stars': 2, 'times': 1}}, 25, 1, 'u1-fg'])
    check('finish: says so', await page.js("[document.querySelector('#pn-finish h2').textContent, document.querySelectorAll('#pn-finish .pn-star.is-on').length,"
                                          " [...document.querySelectorAll('#pn-finish .pn-tile-big')].map(e => e.textContent), document.getElementById('pn-next').textContent]"),
          ['Bra jobbat!', 2, ['+25', '80 %', '1'], 'Nästa lektion'])
    await page.shot('finish.png')
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    check('finish: on to the next lesson', [g['run']['id'], g['ex']['type']], ['u1-fg', 'info'])
    await solve(page)

    # Leaving in the middle.
    await page.click('[data-on-click="pn:quit"]')
    check('quit: asks first', await page.js("[document.getElementById('pn-ask').open, document.getElementById('pn-ask-title').textContent]"), [True, 'Avsluta?'])
    await page.click('#pn-ask-no')
    check('quit: staying stays', [(await page.state())['view'], await page.ev("document.getElementById('pn-ask').open")], ['lesson', False])
    await page.click('[data-on-click="pn:quit"]')
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('quit: leaving leaves, and the half lesson is not counted', [g['view'], list(g['store']['lessons'])], ['home', ['u1-cde']])
    nodes = await page.js("[...document.querySelectorAll('.pn-node')].slice(0, 3).map(b => [b.dataset.state, b.querySelectorAll('.pn-star.is-on').length])")
    check('home: the first lesson done with its stars, the second waiting', nodes, [['done', 2], ['current', 0], ['locked', 0]])
    check('home: a day in a row, 25 of 40 points, two stars',
          await page.js("['streak', 'goal', 'stars'].map(k => document.getElementById('pn-stat-' + k).textContent)"), ['1', '25/40', '2'])

    # The computer's keyboard.
    await start(page, 'u1-cde')
    await solve(page)
    await page.key('s', 'KeyS', 83)
    g = await page.state()
    check('keys: S on the keyboard is D', g['last'], {'midi': 62, 'source': 'keys', 'answer': 'wrong'})
    await page.key('a', 'KeyA', 65)
    check('keys: A is C', (await page.state())['last'], {'midi': 60, 'source': 'keys', 'answer': 'right'})
    await page.key('Enter', 'Enter', 13)
    check('keys: Enter goes on', await next_exercise(page, 1), True)
    await page.key('x', 'KeyX', 88)
    check('keys: a key that is no piano key does nothing', (await page.state())['last'], {'midi': 60, 'source': 'keys', 'answer': 'right'})

    # A card with a melody plays it by itself after half a second.
    await page.load(store=OPEN)
    await page.ev("PN.test.hurry(6); document.querySelector('.pn-node[data-id=\"u1-noak1\"]').click(); document.getElementById('pn-alt').click()")
    await settle(page, "PN.inspect().alt === 'Lyssna' && !PN.inspect().sounding", True)
    check('card: its melody asked for before it has begun by itself is played once',
          await page.js("PN.inspect().sounds.filter(x => x.startsWith('note:')).map(x => Number(x.slice(5)))"), await page.js("PN_SONGS.buildLesson('u1-noak1', { seed: 0, own: [] })[0].listen.filter(n => !n.rest).map(n => n.midi)"))


async def tempo_suite(page):
    await page.load(store=OPEN)
    await page.ev('PN.test.hurry(3)')
    g = await walk(page, 'u1-hand', lambda ex: ex['type'] == 'tempo')
    check('tempo: waits for Starta', [g['prompt'], g['go'], g['alt'], g['tempo']['state'], g['tempo']['bpm']], ['Spela i takt', 'Starta', 'Lyssna', 'ready', 228])
    check('tempo: finger numbers over the notes', await page.ev("[...document.querySelectorAll('.pn-finger')].map(t => t.textContent).join('')"), '123454321')
    await page.click('#pn-go')
    g = await page.state()
    check('tempo: a bar is counted in', [g['tempo']['state'], g['tempo']['lead'], g['go'], g['alt']], ['running', 4, None, 'Börja om'])
    count = await settle(page, "document.querySelector('.pn-count').textContent !== ''", True)
    check('tempo: the count shows', count, True)
    await play_in_time(page, skip=[3], late={5: 420})
    await settle(page, 'PN.inspect().tempo.state', 'done')
    g = await page.state()
    check('tempo: seven of nine - one left out, one far too late', [g['feedback'], g['staff'][3], g['staff'][5], g['staff'].count('is-right')],
          ['7 av 9 toner i takt.', 'is-missed', 'is-missed', 7])
    check('tempo: again, or on', [g['go'], g['alt']], ['Fortsätt', 'En gång till'])
    await page.shot('tempo-done.png')
    await page.click('#pn-alt')
    await play_in_time(page)
    await settle(page, 'PN.inspect().tempo.state', 'done')
    g = await page.state()
    check('tempo: the second time all nine', [g['feedback'].endswith('9 av 9 toner i takt.'), g['tempo']['best']['hits']], [True, 9])
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('tempo: the best try is the one that counts', [g['finish']['stars'], g['finish']['accuracy']], [3, 1])

    # Where the fingers stand, on the keys: the thumb is 1 on either hand.
    hands = []
    for lesson in ('u1-hand', 'u15-lhand'):
        await page.ev('PN.test.reload()')
        await start(page, lesson)
        hands.append(await page.js("[...document.querySelectorAll('.pn-key')].map(k => [Number(k.dataset.midi), k.querySelector('.pn-keyfinger').textContent]).filter(k => k[1])"))
    check('fingers: from the thumb up on the right hand, down to it on the left', hands, [[[60, '1'], [62, '2'], [64, '3'], [65, '4'], [67, '5']], [[48, '5'], [50, '4'], [52, '3'], [53, '2'], [55, '1']]])

    # A concert: its stars are the stars of how the song went in time.
    await page.ev('PN.test.reload()')
    g = await walk(page, 'u2-bj5', lambda ex: ex['type'] == 'tempo')
    check('concert: the whole of Bjällerklang at its own tempo', [len(g['ex']['midis']), g['ex']['grade'], g['ex']['bpm']], [51, True, 104])
    await page.click('#pn-go')
    await play_in_time(page, skip=range(4, 50, 5))
    await settle(page, 'PN.inspect().tempo.state', 'done')
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('concert: 41 of 51 is two stars, and the badges of a first Christmas concert',
          [g['finish']['stars'], round(g['finish']['accuracy'], 3), [b for b in g['finish']['badges'] if b in ('concert', 'xmas1', 'perfect')]], [2, 0.804, ['concert', 'xmas1']])
    await page.shot('concert-finish.png')

    await page.ev('PN.test.reload(); PN.test.hurry(5)')
    g = await walk(page, 'u15-ln3')
    check('concert: the badge for one with the left hand', [g['view'], 'left' in g['finish']['badges']], ['finish', True])

    # From the end of one to what went wrong in it: the way back from there is
    # to the lessons, the second time too.
    await page.ev('PN.test.reload()')
    await walk(page, 'u3-bl4', lambda ex: ex['type'] == 'tempo')
    while True:
        g = await page.state()
        if g['view'] != 'lesson':
            break
        if g['ex']['type'] == 'tempo':
            await page.click('#pn-go')
            await play_in_time(page, skip=[1])
            await settle(page, 'PN.inspect().tempo.state', 'done')
            await page.click('#pn-go')
            await next_exercise(page, g['run']['i'])
        else:
            await solve(page)
        g = await page.state()
        if g['view'] == 'finish' and g['finish']['kind'] == 'lesson':
            await page.click('#pn-drill')
            await settle(page, 'PN.inspect().view', 'lesson')
    check('concert: what went wrong, practised by itself', [g['finish']['kind'], await page.texts('#pn-finish .pn-finish-sub'), await page.ev("document.getElementById('pn-next').textContent")], ['drill', ['1 ställe kvar att öva på.'], 'Till lektionerna'])
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.click('[data-on-click="pn:quit"]')
    check('concert: and from there back to the lessons', [(await page.state())[k] for k in ('view', 'tab')], ['home', 'path'])

    # A melody that begins in the middle of a bar is counted in up to there.
    await page.ev("PN.test.reload(); PN.test.hurry(6)")
    await page.click('#pn-tab-songs')
    leads = {}
    for name in ('happy', 'lucia', 'saliga'):
        await page.click(f'.pn-song[data-song="{name}"]')
        await page.click('#pn-song-paces label:has(input[value="100"])')
        await page.click('#pn-song-play')
        await settle(page, 'PN.inspect().tempo && PN.inspect().tempo.state', 'ready')
        g = await page.state()
        leads[name] = g['tempo']['lead']
        await page.click('[data-on-click="pn:quit"]')
        await page.click('[data-on-click="pn:songBack"]')
    check('tempo: counted in up to where the melody begins', leads, {'happy': 2, 'lucia': 3, 'saliga': 4})

    # Loudspeakers that are a quarter of a second late, as those without a
    # wire are: each beat is asked for that much sooner, and so heard with
    # what is on the screen.
    await page.ev("PN.test.reload(); PN.test.hurry(1); PN_SOUND.latency = () => 0.25; window.__ticks = [];"
                  "PN_SOUND.tick = (strong, delay) => { window.__ticks.push([performance.now() + delay * 1000, strong]); }")
    await page.click('#pn-tab-songs')
    await page.click('.pn-song[data-song="noak"]')
    await page.click('#pn-song-paces label:has(input[value="100"])')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().tempo && PN.inspect().tempo.state', 'ready')
    await page.click('#pn-go')
    await settle(page, 'window.__ticks.length >= 7', True)
    off = await page.js("(t => window.__ticks.slice(0, 7).map(([at], k) => Math.round(at + 250 - t.t0 - (k - t.lead) * 60000 / t.bpm)).sort((a, b) => a - b))(PN.inspect().tempo)")
    # A timer may be late on a busy computer, and then its beat is; not most of them.
    check(f'tempo: the beat is asked for as much sooner as the loudspeakers are late ({off} ms off)', abs(off[3]) <= 5, True)
    check('tempo: the first beat of a bar is the strong one', await page.js('window.__ticks.slice(0, 5).map(t => t[1])'), [True, False, False, False, True])


async def days_suite(page):
    await page.load(store=OPEN)
    for day, want in (('2026-12-01', 1), ('2026-12-02', 2), ('2026-12-03', 3), ('2026-12-05', 1)):
        await page.ev(f"PN.test.today('{day}'); PN.test.reload()")
        g = await walk(page, 'u1-cde')
        check(f'days: {day} makes {want} in a row', [g['view'], g['finish']['streak']], ['finish', want])
    g = await page.state()
    check('days: the badge for three days was earned on the third', 'streak3' in g['store']['badges'], True)
    await page.click('[data-on-click="pn:again"]')
    g = await page.state()
    check('finish: the same lesson once more', [g['view'], g['run'] and [g['run'][k] for k in ('kind', 'id', 'i')]], ['lesson', ['lesson', 'u1-cde', 0]])
    await page.click('[data-on-click="pn:quit"]')
    lit = "document.getElementById('pn-stat-streak').classList.contains('is-lit')"
    check('days: the flame burns on a day that has been played', await page.ev(lit), True)
    await page.ev("PN.test.today('2026-12-07'); PN.test.reload()")
    check('days: two days later the count shows as none, and it is out', [await page.ev("document.getElementById('pn-stat-streak').textContent"), await page.ev(lit)], ['0', False])
    await page.click('#pn-tab-badges')
    check('days: the numbers under Märken', await page.js("[...document.querySelectorAll('#pn-badges .pn-tile-big')].map(e => e.textContent)"), ['Nivå 2', '0', '72'])
    check('days: the week shows the day that was played', await page.js("[...document.querySelectorAll('.pn-day')].map(d => d.className.replace('pn-day', '').trim())"),
          ['is-some', 'is-some', 'is-some', '', 'is-some', '', 'is-today'])


async def settings_suite(page):
    await page.load(store=OPEN)
    check('settings: Swedish names to begin with', await page.ev("document.querySelector('.pn-node[data-id=\"u4-hc\"] .pn-node-title').textContent"), 'H och höga C')
    await page.click('[data-on-click="pn:settings"]')
    check('settings: the dialog shows what is set',
          await page.js("(d => [d.open, d.querySelector('input[name=names]:checked').value, d.querySelector('select[name=letters]').value, d.querySelector('select[name=goal]').value, d.querySelector('input[name=sound]').checked])(document.getElementById('pn-settings'))"),
          [True, 'h', 'auto', '40', True])
    await page.shot('settings.png')
    await page.click('#pn-settings input[name="names"][value="b"]')
    await page.ev("(s => { s.value = 'never'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#pn-settings select[name=letters]'))")
    await page.ev("(s => { s.value = '20'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#pn-settings select[name=goal]'))")
    await page.click('#pn-settings input[name="sound"]')
    await page.click('#pn-settings .pn-btn-go')
    check('settings: B for H at once, and the goal',
          await page.js("[document.querySelector('.pn-node[data-id=\"u4-hc\"] .pn-node-title').textContent, document.getElementById('pn-stat-goal').textContent]"), ['B och höga C', '0/20'])
    await page.reload()
    g = await page.state()
    check('settings: kept over a reload', [g['store']['settings'][k] for k in ('names', 'letters', 'goal', 'sound')], ['b', 'never', 20, False])
    g = await walk(page, 'u1-hand', lambda ex: ex['type'] == 'play')
    check('settings: no letters under the notes when never',
          await page.js("[document.querySelectorAll('.pn-letter').length, document.querySelector('.pn-key[data-midi=\"71\"] .pn-keyname').textContent]"), [0, 'B'])
    await page.ev('PN_SOUND.clearLog()')
    await page.click('.pn-key[data-midi="60"]')
    check('settings: with the sound off the page makes none', await page.ev('PN_SOUND.isOn()'), False)
    check('settings: ... and the key still counts', (await page.state())['last']['answer'], 'right')
    await page.ev('PN.test.reload()')
    await page.click('[data-on-click="pn:settings"]')
    await page.click('#pn-settings input[name="openAll"]')
    check('settings: lessons lock again, one at a time', await page.ev("document.querySelectorAll('.pn-node:disabled').length"), (await counts(page))[0] - 1)
    await page.click('[data-on-click="pn:reset"]')
    check('settings: starting over asks first', await page.js("[document.getElementById('pn-ask').open, document.getElementById('pn-ask-yes').textContent]"), [True, 'Börja om'])
    await page.click('#pn-ask-no')
    await page.click('#pn-settings .pn-btn-go')

    # Started over: nothing is left but the way the page is set.
    own = {'id': 'own-a', 'title': 'Min', 'text': 'C D E', 'time': 4, 'pickup': 0, 'bpm': 90}
    await page.load(store={'v': 1, 'xp': 90, 'lessons': {'u1-cde': {'stars': 3, 'times': 1}}, 'songs': {'noak': {'stars': 2, 'times': 1}}, 'own': [own], 'settings': {'openAll': True, 'mic': True, 'names': 'b', 'goal': 20}})
    first = "(u => [u.dataset.unit, u.querySelector('.pn-unit-head').getAttribute('aria-expanded')])(document.querySelector('.pn-unit'))"
    await page.click('.pn-unit .pn-unit-head')
    folded = await page.js(first)
    await page.click('[data-on-click="pn:settings"]')
    await page.click('[data-on-click="pn:reset"]')
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('settings: starting over takes everything away', [folded, g['view'], await page.ev("document.getElementById('pn-settings').open"), [g['store'][k] for k in ('xp', 'lessons', 'songs', 'own', 'badges')], await page.js(first)],
          [['u1', 'false'], 'home', False, [0, {}, {}, [], []], ['u1', 'true']])
    check('settings: ... but how the page is set, with the lessons one at a time and the microphone off', [g['store']['settings'][k] for k in ('names', 'goal', 'openAll', 'mic')], ['b', 20, False, False])


# A held A4 as a piano plays it, through the page's real audio path.
HELD_A = "PN.test.play(PN_SYNTH.melody([[69, 3]], { bpm: 60, lead: 0.3, sr: 48000 }).x, 48000)"
MIC_DEAD = 'Mikrofonen ger inget ljud än. Stäng andra appar som kan använda den, som samtal och videomöten. Sidan fortsätter att lyssna.'
MIC_TAP = 'Ljudet stannade, kanske för ett samtal eller en annan app. Tryck för att lyssna igen.'


def plain(text):
    """Text with the no-break spaces of Swedish numbers as plain ones."""
    return (text or '').replace(' ', ' ').replace(' ', ' ')

# Bjällerklang's first four bars as a piano plays them, in place of the microphone.
MELODY = """(async () => {
  const beats = [1, 1, 2, 1, 1, 2, 1, 1, 1.5, 0.5, 4];
  const sig = PN_SYNTH.melody(PN.inspect().ex.midis.map((m, i) => [m, beats[i]]), Object.assign({ bpm: 104, lead: 0.6, sr: 48000 }, %s));
  return await PN.test.play(sig.x, 48000);
})()"""


async def mic_suite(page):
    await page.load(store=OPEN)
    g = await walk(page, 'u2-bj1', lambda ex: ex['type'] == 'play')
    check('microphone: the exercise is the beginning of Bjällerklang', g['ex']['midis'], [64, 64, 64, 64, 64, 64, 64, 67, 60, 62, 64])
    check('microphone: the sound runs', await page.ev(MELODY % '{}'), 'running')
    ok = await next_exercise(page, g['run']['i'])
    g2 = await page.state()
    check('microphone: a piano playing it is heard, every note, and the page moves on',
          [ok, g2['run']['i'], g2['run']['right'] - g['run']['right'], g2['run']['real'], g2['last']['source']], [True, g['run']['i'] + 1, 11, True, 'mic'])
    await page.shot('mic-after.png')
    # The same on a piano a third of a semitone flat, through a phone.
    await page.ev('PN.test.stopMic()')
    await settle(page, 'PN.inspect().mic.on', False)
    check('microphone: the next exercise is the same notes', g2['ex']['midis'], g['ex']['midis'])
    await page.ev(MELODY % '{ cents: -30, hp: 220, noise: 0.003 }')
    ok = await next_exercise(page, g2['run']['i'])
    g3 = await page.state()
    check('microphone: a flat piano through a phone is followed too', [ok, g3['run']['right'] - g2['run']['right'], g3['mic']['tune'] < -8], [True, 11, True])
    await page.ev('PN.test.stopMic()')
    check('microphone: how the piano is tuned is kept for next time', (await page.state())['store']['tune'] < -8, True)

    # A quiet microphone: an iPad heard a piano some 15 dB quieter than an
    # iPhone did. The same notes about 35 dB down (near -54 dBFS), on a page
    # that knows nothing yet of how loud the piano comes in.
    await page.load(store=OPEN)
    g = await walk(page, 'u2-bj1', lambda ex: ex['type'] == 'play')
    await page.ev("(b => { window.__bar = 0; setInterval(() => { window.__bar = Math.max(window.__bar, parseFloat(b.style.getPropertyValue('--pn-level')) || 0); }, 20); return true; })(document.getElementById('pn-mic2'))")
    check('microphone, quiet: the sound runs', await page.ev(MELODY % '{ amp: 0.005 }'), 'running')
    ok = await next_exercise(page, g['run']['i'])
    g2 = await page.state()
    check('microphone, quiet: every note is heard all the same, and the page moves on', [ok, g2['run']['right'] - g['run']['right']], [True, 11])
    check('microphone, quiet: the bar on the button moves', await page.ev('window.__bar') > 0.3, True)
    await page.ev('PN.test.stopMic()')
    lv = (await page.state())['store']['loudness']
    check('microphone, quiet: how loud the piano comes in is kept for next time', lv is not None and lv['floor'] < 0.001, True)

    # The button, the permission, and leaving the page.
    await page.load(width=390, height=664, mobile=True, store=OPEN)
    await page.ev(MIC_STUB)
    check('microphone: off to begin with', await page.js("[PN.inspect().mic.on, document.getElementById('pn-mic').getAttribute('aria-pressed'), document.querySelector('#pn-mic .pn-miclabel').textContent]"),
          [False, 'false', 'Lyssna på pianot'])
    await page.click('#pn-mic')
    ok = await settle(page, 'PN.inspect().mic.on', True)
    check('microphone: the button opens it', ok, True)
    check('microphone: asked for without echo cancelling, noise suppression or gain control',
          await page.js('window.__gum[0].constraints'), {'audio': {'echoCancellation': False, 'noiseSuppression': False, 'autoGainControl': False}})
    check('microphone: heard in a context of its own, at the rate the microphone gives',
          await page.js('(m => [m.own, m.rate, m.state])(PN.inspect().mic)'), [True, 44100, 'running'])
    check('microphone: its sound comes in', await settle(page, 'PN.inspect().mic.alive', True), True)
    check('microphone: the button says it listens, and it is remembered',
          await page.js(f"[document.getElementById('pn-mic').getAttribute('aria-pressed'), document.querySelector('#pn-mic .pn-miclabel').textContent, {KEPT}.settings.mic]"), ['true', 'Lyssnar', True])
    await page.shot('mic-on-phone.png')
    await page.click('#pn-tab-songs')
    await page.click('.pn-song[data-song="stilla"]')
    await page.click('#pn-song-listen')
    deaf = await page.ev("""(async () => {
      const deaf = () => PN.inspect().mic.deaf;
      for (let k = 0; k < 600 && deaf() < 900; k++) await new Promise(r => setTimeout(r, 10));
      const before = deaf();
      document.getElementById('pn-song-listen').click();
      return [before, deaf()];
    })()""")
    check(f'microphone: deaf while the page itself sounds, and no longer than that ({deaf} ms)', [deaf[0] >= 900, deaf[1] < 700], [True, True])
    # Loudspeakers without a wire: heard later, by as much as the browser says.
    late = await page.js("""(() => {
      Object.defineProperty(AudioContext.prototype, 'outputLatency', { configurable: true, get: () => window.__late });
      return [0.25, 3].map(s => {
        window.__late = 0; PN_SOUND.hush(); window.__late = s;
        const lasts = PN_SOUND.note(60, { dur: 0.1 });
        const deaf = (PN_SOUND.busyUntil() - performance.now()) / 1000 - lasts;
        window.__late = 0; PN_SOUND.hush();
        return [PN_SOUND.busyUntil() - performance.now() < 400, Math.round(deaf * 10) / 10];
      });
    })()""")
    check('microphone: ... and as much longer as the loudspeakers are late, up to a time that can be believed', late, [[True, 0.5], [True, 0.6]])
    await page.ev('delete AudioContext.prototype.outputLatency')
    await page.click('[data-on-click="pn:songBack"]')
    await page.click('#pn-tab-path')
    await start(page, 'u1-cde')
    await solve(page)
    await page.click('.pn-key[data-midi="60"]')
    g = await page.state()
    check('microphone: a key pressed on the screen counts once, though the microphone is on', [g['run']['items'], g['run']['right'], g['last']['source']], [1, 1, 'screen'])
    await page.ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
    check('microphone: page hidden, it closes and the track is stopped', [(await page.state())['mic']['on'], await page.ev('window.__gum[0].track.readyState')], [False, 'ended'])
    await page.ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'))")
    ok = await settle(page, 'PN.inspect().mic.on', True)
    check('microphone: shown again, it opens again by itself', [ok, await page.ev('window.__gum.length')], [True, 2])
    await page.click('#pn-mic2')
    g = await page.state()
    check('microphone: the button in the lesson closes it, and that is remembered too',
          [g['mic']['on'], g['store']['settings']['mic'], await page.ev('window.__gum[1].track.readyState')], [False, False, 'ended'])
    await page.ev('window.__refuse = true')
    await page.click('#pn-mic2')
    await settle(page, 'PN.inspect().mic.error !== null', True)
    g = await page.state()
    check('microphone: refused, the page says what to do and goes on without',
          [g['mic']['on'], g['mic']['error'], await page.ev("document.getElementById('pn-toast').hidden"), g['view']],
          [False, 'Sidan fick inte använda mikrofonen. Tillåt mikrofonen för den här sidan i webbläsarens inställningar och tryck igen.', False, 'lesson'])

    # The microphone test in the settings: what the page hears, live.
    await page.load(width=390, height=664, mobile=True, store=OPEN)
    await page.ev(MIC_STUB)
    await page.click('[data-on-click="pn:settings"]')
    live = "(id => !document.getElementById(id).hidden)"
    check('microphone test: in the settings, offered while the microphone is off',
          await page.js(f"[{live}('pn-mictest-btn'), document.getElementById('pn-mictest-btn').textContent, {live}('pn-mictest-live')]"),
          [True, 'Testa mikrofonen', False])
    await page.click('#pn-mictest-btn')
    ok = await settle(page, f"{live}('pn-mictest-live') && PN.inspect().mic.alive", True)
    check('microphone test: the button opens the microphone, and what it hears is shown', ok, True)
    await settle(page, "document.getElementById('pn-mictest-now').textContent", 'Tyst. Spela en ton på pianot.')
    g = await page.js("['pn-mictest-btn', 'pn-mictest-now', 'pn-mictest-tech'].map(id => document.getElementById(id)).map(e => [!e.hidden, e.textContent])")
    check('microphone test: the button gives way, and a microphone that only hisses is quiet', [g[0][0], g[1][1]], [False, 'Tyst. Spela en ton på pianot.'])
    tech = plain(g[2][1])
    check('microphone test: how the sound comes in, to read out when something is wrong',
          [x in tech for x in ('Mikrofonen: 44 100 Hz', 'lyssnar i 44 100 Hz', 'sidans ljud: ', 'en ton behöver -50 dB')], [True] * 4)
    await page.shot('mictest-quiet.png')
    await page.ev(HELD_A)
    ok = await settle(page, "document.getElementById('pn-mictest-now').textContent", 'Hör A.')
    check("microphone test: a piano's A is heard as A", ok, 'Hör A.')
    level = await page.ev("parseFloat(document.getElementById('pn-mictest-bar').style.getPropertyValue('--pn-level'))")
    mark = await page.ev("parseFloat(document.getElementById('pn-mictest-mark').style.left)")
    check('microphone test: the level passes the mark a note needs', level * 100 > mark > 0, True)
    await page.shot('mictest-a.png')
    await page.ev('PN.test.stopMic()')
    await page.click('#pn-settings .pn-dialog-foot .pn-btn-go')

    # Notes played while a dialog is open are no answers: here the one that
    # asks whether to leave the lesson.
    g = await walk(page, 'u1-cde', lambda ex: ex['type'] == 'find')
    want = g['ex']['note']
    await page.click('[data-on-click="pn:quit"]')
    check('microphone: a note heard while a dialog is open is no answer',
          [await page.ev("document.getElementById('pn-ask').open"), await page.ev(f"PN.test.hear({want}, 'mic')"), (await page.state())['run']['items']],
          [True, None, g['run']['items']])
    await page.click('#pn-ask-no')
    check('microphone: and once it is closed it is', await page.ev(f"PN.test.hear({want}, 'mic')"), 'right')

    # A context that stops - a call, another app - is started again; one
    # that will not start again makes the page ask for a tap.
    check('microphone: left on, a lesson opens it by itself, in its own context', [await settle(page, 'PN.inspect().mic.on', True), (await page.state())['mic']['own']], [True, True])
    await page.ev('PN.test.micContext().suspend()')
    check('microphone: a context that stops is started again',
          await settle(page, "(m => m.on && m.state === 'running')(PN.inspect().mic)", True), True)
    await page.ev('(c => { c.resume = () => new Promise(() => {}); return c.suspend(); })(PN.test.micContext())')
    ok = await settle(page, 'PN.inspect().mic.on', False)
    g = await page.state()
    check('microphone: one that will not start again: the page stops listening and asks for a tap',
          [ok, g['mic']['note'], await page.ev("document.getElementById('pn-toast').textContent")], [False, MIC_TAP, MIC_TAP])

    # A microphone that gives nothing at all: tried once more the other way
    # (in the sounds' context), and then the page says so and listens on,
    # until sound comes. The tap is on the button under the toast above.
    await page.ev('window.__silent = true')
    n = await page.ev('window.__gum.length')
    await page.click('#pn-mic2')
    ok = await settle(page, f"window.__gum.length === {n + 2} && PN.inspect().mic.on", True)
    g = await page.state()
    check('microphone: nothing coming in, it is opened again, in the sounds\' context', [ok, g['mic']['own']], [True, False])
    ok = await settle(page, 'PN.inspect().mic.note', MIC_DEAD)
    g = await page.state()
    check('microphone: and nothing again: the page says so, and listens on',
          [ok, g['mic']['on'], await page.ev("document.getElementById('pn-toast').textContent"),
           await page.js(f"window.__gum.slice({n}).map(x => x.track.readyState)")],
          [MIC_DEAD, True, MIC_DEAD, ['ended', 'live']])
    await page.ev(f'window.__gum[{n + 1}].gain.gain.value = 1')
    check('microphone: sound comes after all: the note goes',
          await settle(page, '(m => m.alive && m.note === null && m.on)(PN.inspect().mic)', True), True)


# Every note of a melody in time: struck late, but within the time it has, and
# told of by the listener, with the moment it was struck, when that time is over.
HEARD_LATE = """(() => {
  const i = PN.inspect().tempo, w = PN_GAME.WINDOW;
  const open = 1000 * Math.max(w.min, Math.min(w.max, w.beats * 60 / i.bpm));
  i.midis.forEach((m, k) => {
    const due = i.t0 + i.times[k] * 1000;
    setTimeout(() => PN.test.hear(m, 'mic', { t: due + open * 0.6 }), due + open + 60 - performance.now());
  });
  return i.midis.length;
})()"""

# What the page sounds goes into its microphone, as from a loudspeaker beside
# it, `gain` times as loud and with the echo of a room, without which a beat is
# over before anybody can take it for a key. The track does not say its rate, so the page listens
# in the context that sounds: from one context to another the sound is broken
# up, and little is heard of it. Before the page's scripts.
LOOP = """(() => {
  const connect = AudioNode.prototype.connect;
  let out = null;
  AudioNode.prototype.connect = function (to, ...more) {
    if (!out && to instanceof AudioDestinationNode && this instanceof DynamicsCompressorNode) {
      out = this.context.createMediaStreamDestination();
      const c = this.context, g = c.createGain(), echo = c.createConvolver();
      const room = c.createBuffer(1, Math.round(c.sampleRate * 0.15), c.sampleRate), d = room.getChannelData(0);
      let x = 1;
      for (let i = 0; i < d.length; i++) {
        x = x * 16807 %% 2147483647;
        d[i] = i ? (x / 1073741824 - 1) * 0.06 * Math.exp(-i / (0.04 * c.sampleRate)) : 1;
      }
      echo.normalize = false;
      echo.buffer = room;
      g.gain.value = %s;
      connect.call(this, echo);
      connect.call(echo, g);
      connect.call(g, out);
    }
    return connect.call(this, to, ...more);
  };
  navigator.mediaDevices.getUserMedia = async () => {
    PN_SOUND.context();
    const track = out.stream.getAudioTracks()[0], own = track.getSettings.bind(track);
    track.getSettings = () => Object.assign(own(), { sampleRate: 0 });
    return out.stream;
  };
})()"""


async def late_suite(page):
    # The listener knows a note an eighth of a second after the key, on a slow
    # device later: what counts is when the key was struck.
    await page.load(store=dict(OPEN, settings={'openAll': True, 'tick': False}))
    await page.ev(MIC_STUB)
    await page.click('#pn-mic')
    await settle(page, 'PN.inspect().mic.on', True)
    g = await walk(page, 'u1-hand', lambda ex: ex['type'] == 'tempo')
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().tempo.state', 'running')
    await page.ev(HEARD_LATE)
    await settle(page, 'PN.inspect().tempo.state', 'done', tries=900)
    g = await page.state()
    check('late: nine notes played late, but in time, and told of when that time is over all count, the last one too', [g['mic']['on'], g['tempo']['best']['hits'], g['tempo']['best']['total']], [True, 9, 9])


async def beat_suite(page):
    # The page hears its own loudspeaker, and nobody plays.
    script = (await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': LOOP % 0.5}))['result']['identifier']
    await page.load(store=OPEN)
    await page.click('#pn-mic')
    await settle(page, 'PN.inspect().mic.on', True)
    await page.click('#pn-tab-songs')
    await page.click('.pn-song-new')
    await page.click('#pn-own-record')
    await settle(page, 'PN.inspect().own.rec !== null', True)
    bar = await settle(page, 'PN.inspect().mic.alive', True)
    await settle(page, 'PN.inspect().own.rec', None, tries=900)
    check("the beat: played in by nobody, the page's own beat in its microphone is no melody", [bar, await page.ev("document.getElementById('pn-own-text').value"), await page.ev("document.getElementById('pn-own-msg').textContent")],
          [True, '', 'Hörde inga toner. Står skärmen nära pianot?'])
    await page.click('#pn-own [data-on-click="pn:close"]')
    await page.click('.pn-song[data-song="noak"]')
    await page.click('#pn-song-paces label:has(input[value="100"])')
    await page.click('#pn-song-parts label:has(input[value="0"])')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().tempo && PN.inspect().tempo.state', 'ready')
    await page.click('#pn-go')
    await settle(page, "PN.inspect().tempo.state === 'done'", True, tries=900)
    g = await page.state()
    check('the beat: nor is it anything played in time, or a real piano', [g['tempo']['heard'], g['tempo']['best']['hits'], g['run']['real']], [0, 0, False])
    await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': script})


# A keyboard with a cable, which the browser lets the page have.
CABLE = """(() => { const input = { onmidimessage: null }; window.__midi = input;
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['a', input]]), onstatechange: null }); })()"""


async def cable_suite(page):
    await page.load(store=OPEN)
    await page.ev(MIC_STUB)
    await page.ev(CABLE)
    await page.click('#pn-mic')
    await settle(page, 'PN.inspect().mic.alive', True)
    await page.click('[data-on-click="pn:settings"]')
    await page.click('#pn-settings [data-on-click="pn:midi"]')
    await settle(page, "typeof window.__midi.onmidimessage", 'function')
    await page.click('#pn-settings .pn-dialog-foot .pn-btn-go')
    await page.click('#pn-tab-songs')
    await page.click('.pn-song-new')
    await page.click('#pn-own-piano')
    await settle(page, 'PN.inspect().own.piano', True)
    # A digital piano: by its cable, and then from its loudspeaker through the
    # page's own listening, a reading every 20 ms.
    wrote = await page.js("""(() => {
      const heard = [];
      const sig = PN_SYNTH.melody([[60, 1], [62, 1], [62, 1]], { bpm: 100, lead: 0.3, sr: 48000 });
      const keys = sig.times.map(n => [n.midi, n.at]);
      for (let end = 4096; end <= sig.x.length; end += 960) {
        while (keys.length && keys[0][1] * 48000 <= end) window.__midi.onmidimessage({ data: [0x90, keys.shift()[0], 90] });
        heard.push(...PN.test.feed(sig.x.subarray(end - 4096, end), 48000, end / 48));
      }
      return [heard, document.getElementById('pn-own-text').value];
    })()""")
    check('cable: a digital piano that the microphone hears too is written once, a note for each key', wrote, [[60, 62, 62], 'C D D '])
    await page.ev("PN.test.stopMic()")
    await page.click('#pn-own [data-on-click="pn:close"]')
    await page.click('#pn-tab-path')
    n = await page.ev('window.__gum.length')
    await start(page, 'u1-cde')
    await solve(page)
    await page.ev('window.__midi.onmidimessage({ data: [0x90, 60, 90] })')
    g = await page.state()
    check('cable: with the keyboard connected a lesson opens no microphone, and hears the keyboard', [g['store']['settings']['mic'], g['mic']['on'], await page.ev('window.__gum.length') - n, g['last']], [True, False, 0, {'midi': 60, 'source': 'midi', 'answer': 'right'}])


LOCK = """Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
  const lock = new EventTarget(); lock.release = async () => { lock.dispatchEvent(new Event('release')); }; return lock; } } }); 1"""
IDLE = 'Mikrofonen stängdes av efter en stund utan pianoljud. Tryck för att lyssna igen.'


async def idle_suite(page):
    # Somebody has walked away from a lesson.
    await page.load(store=OPEN)
    await page.ev(MIC_STUB)
    await page.ev(LOCK)
    await page.click('#pn-mic')
    await settle(page, 'PN.inspect().mic.on', True)
    await start(page, 'u1-cde')
    await solve(page)
    check('nobody there: in a lesson the page listens and the screen is lit', [await settle(page, 'PN.inspect().mic.on', True), await settle(page, 'PN.inspect().awake', True)], [True, True])
    await page.ev('PN.test.idle(300)')
    toast = "(t => (t.hidden ? '' : t.textContent))(document.getElementById('pn-toast'))"
    shut = [await settle(page, 'PN.inspect().mic.on', False), await page.ev('window.__gum[0].track.readyState'), await settle(page, 'PN.inspect().awake', False), await page.ev(toast)]
    check('nobody there: after a while the microphone is closed and the screen may go dark, and the page says so', shut, [False, 'ended', False, IDLE])
    await page.ev('PN.test.idle(600000)')
    await page.ev('new Promise(r => setTimeout(r, 6500))')
    check('nobody there: what it says stays there', await page.ev(toast), IDLE)
    n = await page.ev('window.__gum.length')
    await page.click('.pn-key[data-midi="60"]')
    back = [await settle(page, 'PN.inspect().mic.on', True), await page.ev('window.__gum.length') - n, await settle(page, 'PN.inspect().awake', True), await settle(page, toast, '')]
    check('nobody there: a press opens it again, once, and lights the screen', back, [True, 1, True, ''])
    await page.ev('PN.test.stopMic()')

    # The page put away while the browser asks whether it may listen.
    await page.ev("(ask => { navigator.mediaDevices.getUserMedia = async c => { await new Promise(r => { window.__say = r; }); return ask(c); }; })(navigator.mediaDevices.getUserMedia)")
    n = await page.ev('window.__gum.length')
    await page.click('#pn-mic2')
    await settle(page, 'typeof window.__say', 'function')
    await page.ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); window.__say()")
    await settle(page, f"(window.__gum[{n}] || {{ track: {{}} }}).track.readyState", 'ended')
    g = await page.state()
    check('nobody there: allowed when the page has been put away, the microphone is let go at once', [await page.ev(f'window.__gum[{n}].track.readyState'), g['mic']['on'], g['mic']['starting']], ['ended', False, False])
    await page.ev("window.__say = null; Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'))")
    await settle(page, 'typeof window.__say', 'function')
    await page.ev('window.__say()')
    check('nobody there: and opened when it is looked at again', await settle(page, 'PN.inspect().mic.on', True), True)


# The cards with the longest texts, with notes and without, and the most names
# to choose from: what is seen of each part, and what there is no room for.
CARD = """(() => {
  const seen = e => e && e.checkVisibility() ? e.getBoundingClientRect() : null;
  const card = document.getElementById('pn-card'), staff = document.getElementById('pn-staff');
  const what = [...card.children].map(seen).filter(Boolean);
  const apart = (a, b) => !a || !b || Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 1 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= 1;
  const around = [document.querySelector('#pn-prompt'), document.querySelector('#pn-sub'), staff, document.getElementById('pn-keys'), document.getElementById('pn-go')].filter(e => e && e.textContent).map(seen);
  const s = seen(staff), notes = [...staff.querySelectorAll('.pn-staff:not(.pn-clefpin) .pn-n')].map(seen);
  return { apart: what.every(w => around.every(a => apart(w, a))), room: card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1,
    notes: !s || !staff.querySelector('.is-whole') || notes.every(n => n.left >= s.left && n.right <= s.right), cut: [...card.querySelectorAll('.pn-choice')].filter(e => e.scrollWidth > e.clientWidth + 1).length };
})()"""


async def cards_suite(page):
    for name, (w, h) in SCREENS.items():
        await page.load(width=w, height=h, mobile=True, store=OPEN)
        bad = {}
        for lesson in ('u16-diss', 'u11-laga', 'u15-lcde', 'u3-r1', 'u6-atta', 'u15-lhand', 'u2-bj1'):
            await page.ev(f"document.querySelector('.pn-node[data-id=\"{lesson}\"]').click()")
            await settle(page, 'PN.inspect().view', 'lesson')
            got = await page.js(CARD)
            if got != {'apart': True, 'room': True, 'notes': True, 'cut': 0}:
                bad[lesson] = got
            if lesson == 'u16-diss':
                await page.shot(f'card-{name.replace(" ", "-")}.png')
            await page.ev("document.querySelector('[data-on-click=\"pn:quit\"]').click()")
        check(f'{name}: a card\'s text has room, clear of the notes and the keys, and the notes it is about are all in sight', bad, {})
        g = await walk(page, 'u3-r2', lambda ex: ex['type'] == 'name' and len(ex['choices']) == 4)
        check(f'{name}: four names to choose from, clear of the note and the keys', [len(g['ex']['choices']), await page.js(CARD)], [4, {'apart': True, 'room': True, 'notes': True, 'cut': 0}])


# What of the site's chrome is on screen, and whether the lesson fits it.
FIT = """(() => {
  const shown = s => { const e = document.querySelector(s); return !!e && e.checkVisibility(); };
  const inside = s => { const e = document.querySelector(s); if (!e || !e.checkVisibility()) return null; const b = e.getBoundingClientRect();
    return b.top >= -0.5 && b.left >= -0.5 && b.bottom <= innerHeight + 0.5 && b.right <= innerWidth + 0.5 && b.height > 20; };
  return { header: shown('body > header'), footer: shown('body > footer'), brand: shown('.pn-brand'), theme: shown('.pn-top-end .theme-toggle'),
    wide: document.documentElement.scrollWidth > innerWidth, bar: inside('.pn-lbar .pn-iconbtn') && inside('.pn-lbar .pn-micbtn'), prompt: inside('.pn-prompt'), staff: inside('#pn-staff'),
    card: inside('#pn-card'), keys: inside('#pn-keys'), foot: inside('#pn-foot'),
    staffH: (e => (e ? Math.round(e.getBoundingClientRect().height) : 0))(document.querySelector('.pn-staff')),
    // How large the notes are: from one line of the staff to the next, and the letters under them.
    gap: (l => (l.length === 2 ? Math.round((l[1] - l[0]) * 10) / 10 : 0))([...document.querySelectorAll('.pn-staff > .pn-staffline')].slice(0, 2).map(e => e.getBoundingClientRect().top)),
    letter: (e => (e ? Math.round(e.getBoundingClientRect().height) : 0))(document.querySelector('.pn-letter')),
    centred: (e => { if (!e) return null; const s = e.getBoundingClientRect(), b = e.parentElement.getBoundingClientRect();
      return s.width > b.width || Math.abs((s.left + s.right) - (b.left + b.right)) < 6; })(document.querySelector('.pn-staff')),
    key: Math.round(document.querySelector('.pn-white') ? document.querySelector('.pn-white').getBoundingClientRect().width : 0) };
})()"""


async def phones_suite(page):
    # An iPhone with a notch gives a page the screen less the notch on both
    # sides: 734 of an iPhone 16's 852 points, and 340 of its 393 under
    # Safari's bar.
    for name, w, h in (('iPhone', 390, 664), ('iPhone SE', 375, 548), ('small Android', 360, 560), ('iPhone 16 on its side', 734, 340),
                       ('iPhone 13 on its side', 844, 340), ('SE on its side', 667, 325), ('iPad', 820, 1050)):
        phone = name != 'iPad'
        side = 'on its side' in name
        await page.load(width=w, height=h, mobile=True, store=OPEN, theme='dark' if name == 'iPhone' else 'light')
        f = await page.js(FIT)
        check(f'{name}: home without the site\'s header and footer, with its own mark and theme switch',
              [f['header'], f['footer'], f['brand'], f['theme'], f['wide']], [not phone, not phone, phone, phone, False])
        check(f'{name}: every field is 16px, so that a tap does not zoom',
              await page.ev("[...document.querySelectorAll('select, input[type=text], textarea')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)"), True)
        if name == 'iPhone':
            await page.shot('phone-home.png')
        g = await walk(page, 'u2-bj2', lambda ex: ex['type'] == 'play')
        f = await page.js(FIT)
        check(f'{name}: a melody fits the screen - bar, prompt, notes, keys and foot - and all that is said over it can be read',
              [f['bar'], f['prompt'], f['staff'], f['keys'], f['foot'], f['wide'], await page.js(CUT)], [True, True, True, True, True, False, []])
        # Read from a music stand: a staff's lines at least 13 px apart, 16 on a
        # phone on its side (at 8 they cannot be read from there), the letters
        # as tall as text.
        check(f'{name}: the notes are large enough to read from the piano (lines {f["gap"]}px apart, letters {f["letter"]}px) and the keys to see ({f["key"]}px)',
              [f['gap'] >= (16 if side else 13), f['letter'] >= 16, f['key'] >= 38], [True, True, True])
        if name in ('iPhone', 'iPhone 16 on its side'):
            await page.shot(f'phone-play-{w}.png')
        if side:
            await page.ev('PN.test.hear(60)')
            over = await page.js("(r => [document.getElementById('pn-feedback').textContent, r('#pn-feedback').top >= 0, r('#pn-feedback').bottom <= r('#pn-staff').top + 1, r('#pn-feedback').right <= innerWidth])(s => document.querySelector(s).getBoundingClientRect())")
            check(f'{name}: what the page says back lies over the top row, off the notes', over, ['Det var C. Prova igen!', True, True, True])
            check(f'{name}: the keys and the buttons share the bottom row',
                  await page.js("(r => [Math.abs(r('#pn-keys').top - r('#pn-foot').top) < 1, r('#pn-keys').right <= r('#pn-foot').left, r('#pn-alt').bottom <= innerHeight])(s => document.querySelector(s).getBoundingClientRect())"), [True, True, True])
        await page.tap('.pn-key[data-midi="65"]')
        g2 = await page.state()
        check(f'{name}: a finger on a key plays it', [g2['last'], g2['staff'][0]], [{'midi': 65, 'source': 'screen', 'answer': 'right'}, 'is-right'])
        await page.ev('PN.test.reload()')
        await walk(page, 'u3-r1', lambda ex: ex['type'] == 'name')
        f = await page.js(FIT)
        check(f'{name}: a question with its choices fits too, the note in the middle of its box', [f['card'], f['staff'], f['keys'], f['foot'], f['wide'], f['centred'], await page.js(CUT)], [True, True, True, True, False, True, []])
        if side:
            check(f'{name}: the choices stand beside the note, not over it',
                  await page.js("(r => r('#pn-card').right <= r('#pn-staff').left && Math.abs(r('#pn-card').top - r('#pn-staff').top) < 1)(s => document.querySelector(s).getBoundingClientRect())"), True)
        if name == 'iPhone 16 on its side':
            await page.shot('phone-name-734.png')
        if name == 'iPhone SE':
            await page.shot('phone-name-se.png')
    await page.load(width=1280, height=800, theme='dark', store=OPEN)
    await walk(page, 'u8-lu5', lambda ex: ex['type'] == 'play')
    check('dark: the notes are light on dark paper',
          await page.js("[getComputedStyle(document.querySelector('.pn-head')).fill, getComputedStyle(document.getElementById('pn-staff')).backgroundColor]"),
          ['rgb(228, 232, 236)', 'rgb(21, 26, 32)'])
    check('dark: the keys stay white and black',
          await page.js("[getComputedStyle(document.querySelector('.pn-white')).color, getComputedStyle(document.querySelector('.pn-black')).color]"), ['rgb(43, 50, 58)', 'rgb(238, 241, 244)'])
    check('staff: Sankta Lucia has its sharps, beams and dots', await page.js("[document.querySelectorAll('.pn-sharp').length, document.querySelectorAll('.pn-staff rect.pn-ink').length >= 8, document.querySelectorAll('.pn-staff circle.pn-ink').length >= 4]"),
          [2, True, True])
    await page.shot('dark-lucia.png')


PARTS = {'main': main_suite, 'tempo': tempo_suite, 'days': days_suite, 'settings': settings_suite, 'mic': mic_suite, 'late': late_suite, 'beat': beat_suite, 'cable': cable_suite, 'idle': idle_suite, 'cards': cards_suite, 'phones': phones_suite}
if __name__ == '__main__':
    run(PARTS)
