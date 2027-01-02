#!/usr/bin/env python3
"""The songs of piano.html in a real browser: the list and a song's own page,
a song played at one's own pace, in time and up the ladder, its hard places
by themselves, songs of one's own, and what is sent to somebody else or
moved to another screen.

Started as test-ui.py is, whose first lines say how; page.py is the driver:

    python3 piano/tests/test-ui-songs.py              # every part
    python3 piano/tests/test-ui-songs.py list share   # only these

The clipboard, the printer and the saving of files are stand-ins.
"""
import base64
import json
import os
import re
import tempfile

from page import CUT, FITS, GAP, MIC_STUB, OPEN, SCREENS, SHOTS, SHOWN, check, finish, next_exercise, play_in_time, run, settle, solve, start


def done(ids, **more):
    """What is stored after these lessons, three stars each."""
    return {'v': 1, 'xp': 200, 'days': {'2026-12-01': 40}, 'streak': {'count': 1, 'last': '2026-12-01', 'best': 4},
            'lessons': {i: {'stars': 3, 'times': 1} for i in ids}, 'settings': {'openAll': True}, **more}


async def chip(page, group, value):
    """One of the round choices of a song's page: group 'parts' or 'paces'."""
    await page.click(f'#pn-song-{group} label:has(input[value="{value}"])')


async def song(page, name):
    """A song's page, opened from the list."""
    if await page.ev('PN.inspect().view') == 'song':
        await page.click('[data-on-click="pn:songBack"]')
    await page.click('#pn-tab-songs')
    await page.click(f'.pn-song[data-song="{name}"]')
    await settle(page, "(g => g.view === 'song' && g.songPage.id)(PN.inspect())", name)
    return (await page.state())['songPage']


NOTES = "document.querySelectorAll('#pn-song-sheet .pn-n').length"
# What the page plays from here on is not made, only noted down: [key, when it is to be heard].
NOTED = "(window.__notes = [], PN_SOUND.note = (m, o) => { window.__notes.push([m, performance.now() + ((o || {}).delay || 0) * 1000]); return 0; }, 1)"
DIM = "document.querySelectorAll('#pn-song-sheet .pn-n.is-dim').length"
TITLE = "document.getElementById('pn-song-title').textContent"
BY = "document.getElementById('pn-song-by').textContent"
HOW = "document.getElementById('pn-song-how').textContent"
RAN = "(g => g.view === 'lesson' && !!g.tempo && g.tempo.state !== 'running' && g.tempo.state !== 'ready')(PN.inspect())"


# ── The list, and a song's page ──────────────────────────────────────────────

async def list_suite(page):
    await page.load(store=OPEN)
    await page.ev("PN.test.today('2026-12-10')")
    await page.click('#pn-tab-songs')
    groups = "[...document.querySelectorAll('.pn-songgroup')].map(g => [g.dataset.group, g.querySelectorAll('.pn-song[data-song]').length])"
    counts = await page.js('[PN_SONGS.SONGS.filter(s => s.xmas).length, PN_SONGS.SONGS.filter(s => !s.xmas).length]')
    check('list: at Christmas its songs come first, then the others and one\'s own', await page.js(groups), [['xmas', counts[0]], ['year', counts[1]], ['own', 0]])
    await page.ev("PN.test.today('2027-06-10')")
    check('list: in the summer they do not', [g[0] for g in await page.js(groups)], ['year', 'xmas', 'own'])

    before = await song(page, 'lucia')
    notes = await page.js("PN_SONGS.songNotes(PN_SONGS.songById('lucia')).notes.map(n => [n.i, n.part])")
    check('a song: its page has its name, its maker and every note', [await page.ev(TITLE), await page.ev(BY), await page.ev(NOTES), len(before['notes'])],
          ['Sankta Lucia', 'Napolitansk melodi, 1800-talet', len(notes), len(notes)])
    check('a song: its parts to choose from, and how fast', [await page.texts('#pn-song-parts label'), await page.texts('#pn-song-paces label')],
          [['Hela låten', 'Del 1', 'Del 2', 'Del 3', 'Del 4'], ['Egen takt', 'Lugnt', 'Lagom', 'Fullt tempo', 'Tempotrappan']])
    check('a song: it fills the window', await page.js(f"[{SHOWN}('body > header'), {SHOWN}('.pn-top'), {SHOWN}('#pn-songpage')]"), [False, False, True])
    check('a song: nothing to change or to share in one that is not one\'s own', await page.js(f"[{SHOWN}('#pn-song-edit'), {SHOWN}('#pn-song-share')]"), [False, False])

    second = [i for i, p in notes if p == 1]
    await chip(page, 'parts', '1')
    g = (await page.state())['songPage']
    check('a part: its notes, and the others paler', [g['part'], g['notes'], await page.ev(DIM)], ['1', second, len(notes) - len(second)])
    await page.click('#pn-song-sheet .pn-n .pn-head')
    check('a part: a press on the notes chooses the part they are in', (await page.state())['songPage']['part'], '0')
    check('a part: and the choice says so', await page.ev("document.querySelector('#pn-song-parts input:checked').value"), '0')
    await page.click('#pn-song-sheet .pn-n .pn-head')
    check('a part: pressed once more, the whole song again', [(await page.state())['songPage']['part'], await page.ev(DIM)], ['all', 0])
    await page.ev("[...document.querySelectorAll('#pn-song-sheet .pn-n')].pop().id = 'last-note'")
    await page.click('#last-note .pn-head')
    g = (await page.state())['songPage']
    check('a part: a press on the last line of notes, the part that is there', [len(g['lines']) > 1, g['part']], [True, '3'])
    await page.click('#last-note .pn-head')

    said = []
    for pace in ('own', '60', '80', '100', 'ladder'):
        await chip(page, 'paces', pace)
        said.append(await page.ev(HOW))
    check('how fast: in words what each choice does', said, [
        'Sidan väntar tills du hittar rätt ton.', 'I takt med sidan, 58 slag i minuten.', 'I takt med sidan, 77 slag i minuten.', 'I takt med sidan, 96 slag i minuten.',
        'I takt, gång på gång: ett steg fortare varje gång det går bra.'])

    letters = "document.querySelectorAll('#pn-song-sheet .pn-letter').length"
    sounding = await page.ev("PN_SONGS.sounding(PN_SONGS.songNotes(PN_SONGS.songById('lucia')).notes).length")
    check('letters: under every note to begin with', await page.ev(letters), sounding)
    await page.click('#pn-song-letters')
    check('letters: and none when they are not wanted', await page.ev(letters), 0)
    await page.reload()
    await song(page, 'lucia')
    check('letters: which is kept', [await page.ev(letters), await page.ev("document.getElementById('pn-song-letters').checked")], [0, False])
    # The settings' own choice and this one: the latest made is the one that holds.
    await page.fill('#pn-settings select[name="letters"]', 'always')
    check('letters: always, chosen in the settings after that', await page.ev(letters), sounding)
    await page.click('#pn-song-letters')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('letters: and a song is played as its page has it, whatever the settings say', [await page.ev("document.querySelectorAll('#pn-staff .pn-n').length > 0"), await page.ev("document.querySelectorAll('#pn-staff .pn-letter').length")], [True, 0])
    await page.click('[data-on-click="pn:quit"]')
    await page.fill('#pn-settings select[name="letters"]', 'auto')

    # Listening.
    await page.click('#pn-song-listen')
    lit = "document.querySelectorAll('#pn-song-sheet .pn-n.is-now').length"
    check('listen: the page plays, and the note is marked', [await settle(page, lit, 1), await page.ev("document.getElementById('pn-song-listen').textContent"), await page.ev('PN.inspect().sounding > 0')], [1, 'Stopp', True])
    await page.click('#pn-song-listen')
    check('listen: pressed again, it is quiet at once', [await page.ev("document.getElementById('pn-song-listen').textContent"), await page.ev(lit), await page.ev('PN.inspect().sounding')], ['Lyssna', 0, 0])
    await page.ev('PN.test.hurry(12); PN_SOUND.clearLog()')
    await chip(page, 'parts', '1')
    await page.click('#pn-song-listen')
    await settle(page, 'PN.inspect().songPage.playing', False)
    played = await page.js("PN_SOUND.log().filter(x => x.startsWith('note:')).map(x => Number(x.slice(5)))")
    check('listen: a part alone, to its end', [played, await page.ev("document.getElementById('pn-song-listen').textContent")],
          [await page.js("PN_SONGS.sounding(PN_SONGS.partNotes(PN_SONGS.songById('lucia'), [1])).map(n => n.midi)"), 'Lyssna'])
    await page.ev('PN.test.hurry(1)')
    await page.click('#pn-song-listen')
    await settle(page, lit, 1)
    await page.click('[data-on-click="pn:songBack"]')
    g = await page.state()
    check('listen: leaving the page ends it, and the list is there again', [g['view'], g['tab'], g['sounding'], g['songPage']['playing']], ['home', 'songs', 0, False])
    check('a part: chosen for one song, and not for the next', [(await song(page, name))['part'] for name in ('lucia', 'ode')], ['1', 'all'])

    # As fast as chosen: from one note to the next, a beat each.
    await page.ev(NOTED)
    await song(page, 'noak')
    apart = []
    for pace in ('60', '100'):
        await chip(page, 'paces', pace)
        await page.ev('window.__notes.length = 0')
        await page.click('#pn-song-listen')
        await settle(page, 'window.__notes.length >= 2', True)
        await page.click('#pn-song-listen')
        apart.append(await page.ev('Math.round(window.__notes[1][1] - window.__notes[0][1])'))
    beat = 60000 / await page.ev("PN_SONGS.songById('noak').bpm")
    check(f'listen: as fast as has been chosen ({apart} ms apart)', [abs(apart[0] - beat / 0.6) < 0.2 * beat, abs(apart[1] - beat) < 0.2 * beat], [True, True])

    await page.load(store=dict(OPEN, songs={'lucia': {'stars': 2, 'times': 1, 'best': 0.8, 'top': 60, 'hard': [3], 'key': 1}}))
    await song(page, 'lucia')
    check('a song: places missed in other notes than these are not its hard ones', [await page.js("[...document.querySelectorAll('#pn-song-parts input')].map(e => e.value)"), await page.ev("document.querySelectorAll('#pn-song-sheet .pn-verdict').length")],
          [['all', '0', '1', '2', '3'], 0])
    await chip(page, 'paces', '60')
    await page.key('Escape', 'Escape', 27)
    check('Escape: the way back from a choice just made, too', (await page.state())['view'], 'home')
    await song(page, 'lucia')
    await page.ev("(b => { b.setAttribute('data-on-click', 'pn:song'); b.setAttribute('data-song', 'own-gone'); document.body.append(b); b.click(); b.remove(); })(document.createElement('button'))")
    check('a song: one that is not there any more leads home', (await page.state())['view'], 'home')


async def print_suite(page):
    await page.load(store=OPEN)
    await page.click('#pn-tab-songs')
    # On paper: the browser's own Print, or the button.
    await page.ev("window.__printed = 0; window.print = () => { window.__printed++; }")
    pages = {}
    for name in ('lucia', 'juligen', 'stilla'):
        await song(page, name)
        await page.click('[data-on-click="pn:songPrint"]')
        pages[name] = []
        for size in ((8.27, 11.69), (8.5, 11)):
            pdf = await page.call('Page.printToPDF', {'printBackground': False, 'paperWidth': size[0], 'paperHeight': size[1]})
            data = base64.b64decode(pdf['result']['data'])
            pages[name].append(len(re.findall(rb'/Type\s*/Page\b', data)))
            if SHOTS and name == 'stilla':
                os.makedirs(SHOTS, exist_ok=True)
                with open(os.path.join(SHOTS, f'print-{size[1]}.pdf'), 'wb') as f:
                    f.write(data)
    check('print: the button prints, and a song is one page, A4 or American', [await page.ev('window.__printed'), pages], [3, {'lucia': [1, 1], 'juligen': [1, 1], 'stilla': [1, 1]}])
    await page.call('Emulation.setEmulatedMedia', {'media': 'print'})
    check('print: on paper only the song, its name and every note, whatever the letters', await page.js(
        f"[{SHOWN}('.pn'), {SHOWN}('#pn-print'), document.querySelector('#pn-print h1').textContent, document.querySelectorAll('#pn-print .pn-n').length]"),
        [False, True, 'Stilla natt', await page.ev("PN_SONGS.songNotes(PN_SONGS.songById('stilla')).notes.length")])
    wide = await page.js("(p => [...p.querySelectorAll('.pn-staff')].map(e => e.getBoundingClientRect().width / p.clientWidth))(document.querySelector('#pn-print .pn-paper'))")
    check('print: its lines are as wide as the paper, whatever paper that is, and no wider', [0.97 < max(wide) <= 1.001, len(wide) > 2], [True, True])
    await page.call('Emulation.setEmulatedMedia', {'media': ''})
    await page.key('Escape', 'Escape', 27)
    check('print: Escape is the way back, and nothing for the printer is left', [(await page.state())['view'], await page.js("[document.getElementById('pn-print').textContent, document.documentElement.classList.contains('pn-on-paper')]")],
          ['home', ['', False]])
    # The browser's own Print: the song whose page is open, and else none.
    paper = "(window.dispatchEvent(new Event('beforeprint')), [document.querySelectorAll('#pn-print h1').length, document.querySelectorAll('#pn-print .pn-finger').length > 0])"
    at_home = await page.js(paper)
    await song(page, 'noak')
    check('print: from the browser\'s menu too, with its fingers where a song has them, and at home no song', [at_home, await page.js(paper)], [[0, False], [1, True]])


# ── A song played ────────────────────────────────────────────────────────────

async def take(page, **how):
    """What is on screen, played in time to its end."""
    await page.click('#pn-go')
    await settle(page, "PN.inspect().tempo.state", 'running')
    await play_in_time(page, **how)
    await settle(page, RAN, True, tries=1200)


async def playing_suite(page):
    rests = {'id': 'own-r', 'title': 'Med pauser', 'text': 'C R D E | R F G A | G2 C2', 'time': 4, 'pickup': 0, 'bpm': 110}
    dotted = dict(rests, id='own-d', title='Med punkter', text='C- R. D2 | R2. E | F R- G- A G')
    await page.load(store=dict(OPEN, own=[rests, dotted]))
    await page.ev('PN.test.hurry(4)')
    await song(page, 'own-d')
    check('a rest half as long again has its dot, as a note has', await page.js("[...document.querySelectorAll('#pn-song-sheet .pn-n')].filter(n => !n.querySelector('ellipse')).map(n => n.querySelectorAll('circle').length)"), [1, 1, 0])
    await song(page, 'jakob')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    check('own pace: the song from its first note to its last', [g['run']['kind'], g['ex']['type'], g['prompt'], g['ex']['midis']],
          ['song', 'play', 'Broder Jakob', await page.js("PN_SONGS.sounding(PN_SONGS.songNotes(PN_SONGS.songById('jakob')).notes).map(n => n.midi)")])
    await solve(page)
    g = await page.state()
    check('own pace: its stars and points, and the way back to the song', [g['view'], g['finish']['stars'], g['finish']['xp'], g['store']['songs']['jakob']['stars'], await page.ev("document.getElementById('pn-next').textContent")],
          ['finish', 3, 10, 3, 'Till låten'])
    await page.click('#pn-next')
    check('own pace: where its stars show', [(await page.state())['view'], await page.ev(TITLE), await page.ev("document.querySelectorAll('#pn-song-stars .is-on').length"), 'som bäst 100 % rätt' in await page.ev(BY)], ['song', 'Broder Jakob', 3, True])

    # In time, with notes left out.
    await song(page, 'ode')
    await chip(page, 'paces', '80')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    bpm = await page.ev("PN_SONGS.songById('ode').bpm")
    check('in time: at the share of its tempo that was chosen', [g['ex']['type'], g['tempo']['step'], g['tempo']['bpm']], ['tempo', 80, round(bpm * 0.8 * 4)])
    missed = [8, 9, 40]
    await take(page, skip=missed, late={20: 60})
    g = await page.state()
    states = [k for k, x in enumerate(g['staff']) if x == 'is-missed']
    total = len(g['tempo']['midis'])
    check('in time: how many came, and which did not', [f'{total - 3} av {total} toner i takt.' in g['feedback'], states, g['sub']], [True, missed, 'Så gick det, ton för ton.'])
    check('in time: which did not come is kept at once', await page.js("JSON.parse(localStorage.getItem('piano.v1')).songs.ode.hard"), missed)
    check('in time: all of it on a sheet, each sign explained', [await page.ev("document.querySelectorAll('#pn-staff .pn-n').length"), await page.ev("document.querySelectorAll('#pn-staff .pn-verdict').length"),
          [t for t in await page.texts('#pn-after .pn-legend span') if 'kom inte' in t]], [total, 3 + (await page.ev("document.querySelectorAll('#pn-staff .pn-verdict.is-late').length")), ['× kom inte']])
    await page.click('#pn-after [data-on-click="pn:replay"]')
    check('in time: hear yourself, as it was played', [await settle(page, 'PN.inspect().tempo.replaying', True), await page.ev("document.querySelector('#pn-after button').textContent"),
          await settle(page, "document.querySelectorAll('#pn-staff .pn-n.is-now').length", 1)], [True, 'Stopp', 1])
    await page.click('#pn-after [data-on-click="pn:replay"]')
    check('in time: and stop', [await page.ev('PN.inspect().tempo.replaying'), await page.ev('PN.inspect().sounding'), await page.ev("document.querySelector('#pn-after button').textContent")], [False, 0, 'Hör dig själv'])
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('in time: nine in ten at 80 % is kept as that', [g['store']['songs']['ode']['top'], g['store']['songs']['ode']['hard']], [80, missed])
    check('in time: the hard places are offered', await page.ev("document.getElementById('pn-drill').textContent"), 'Öva det svåra (2 ställen)')

    # The hard places: chosen on the page, and one by one.
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'song')
    check('hard places: a cross over the notes that did not come, and a choice of its own',
          [await page.ev("document.querySelectorAll('#pn-song-sheet .pn-verdict.is-missed').length"), (await page.texts('#pn-song-parts label'))[-1], 'klarad i 80 % av tempot' in await page.ev(BY)], [3, '×Det svåra (2)', True])
    await chip(page, 'parts', 'hard')
    check('hard places: they say what will come, and the tempo is theirs', [await page.ev(HOW), await page.ev("[...document.querySelectorAll('#pn-song-paces input')].every(r => r.disabled)")],
          ['Varje svårt ställe för sig: lyssna, härma och spela i takt.', True])
    await page.ev('window.__note = PN_SOUND.note')
    await page.ev(NOTED)
    chosen = (await page.state())['songPage']['notes']
    jump = [k for k in range(1, len(chosen)) if chosen[k] != chosen[k - 1] + 1]
    await page.click('#pn-song-listen')
    await settle(page, f'window.__notes.length > {jump[0]}', True)
    await page.click('#pn-song-listen')
    apart = await page.ev(f'Math.round(window.__notes[{jump[0]}][1] - window.__notes[{jump[0] - 1}][1])')
    beats = await page.ev(f"PN_SONGS.songNotes(PN_SONGS.songById('ode')).notes[{chosen[jump[0] - 1]}].beats")
    beat = 60000 / round(bpm * 0.8 * 4)
    check(f'hard places: heard one after another, a beat of silence between them ({apart} ms)', [len(jump), abs(apart - (beats + 1) * beat) < 0.6 * beat], [1, True])
    await page.ev('PN_SOUND.note = window.__note')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    check('hard places: each heard, copied and played in time', [g['run']['kind'], g['run']['types']], ['drill', ['echo', 'play', 'tempo'] * 2])
    before = g['store']['songs']['ode']
    g = await finish(page)
    check('hard places: all of them right, and none is left', [g['view'], g['finish']['stars'], 'hard' in g['store']['songs']['ode'], await page.ev("document.querySelector('.pn-finish-sub').textContent")],
          ['finish', 3, False, 'Alla svåra ställen satt den här gången.'])
    check('hard places: the song\'s own stars and times are what they were', [g['store']['songs']['ode'][k] for k in ('stars', 'times', 'top')], [before[k] for k in ('stars', 'times', 'top')])

    # Part of a song is no song played.
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'song')
    check('hard places: with none left the whole song is chosen again', [(await page.state())['songPage']['part'], await page.ev("document.querySelector('#pn-song-parts input:checked').value")], ['all', 'all'])
    await chip(page, 'parts', '0')
    await chip(page, 'paces', 'own')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('a part: played by itself', (await page.state())['prompt'], 'Ode till glädjen, del 1')
    await solve(page)
    g = await page.state()
    check('a part: gives points, and leaves the song as it was', [g['view'], g['finish']['xp'], g['store']['songs']['ode']['times']], ['finish', 10, before['times']])
    await page.click('[data-on-click="pn:again"]')
    check('a part: and once more', [await settle(page, 'PN.inspect().view', 'lesson'), (await page.state())['prompt']], ['lesson', 'Ode till glädjen, del 1'])
    await page.click('[data-on-click="pn:quit"]')
    check('a part: left before it is done, straight back to the song', (await page.state())['view'], 'song')

    # A melody with rests in it, and a key tried while the page counts in.
    await page.ev('PN.test.hurry(2)')
    await song(page, 'own-r')
    await chip(page, 'paces', '100')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.place('#pn-go')
    await page.ev("document.getElementById('pn-go').click(); PN.test.hear(60)")
    await play_in_time(page, skip=[1, 4])
    await settle(page, RAN, True, tries=1200)
    g = await page.state()
    check('in time: a key tried before the first note is no part of what was played', g['tempo']['heard'], len(g['tempo']['midis']) - 2)
    crosses = await page.js("[...document.querySelectorAll('#pn-staff .pn-n')].map(n => [n.classList.contains('is-missed'), !!n.querySelector('.pn-verdict.is-missed')])")
    check('in time: the crosses are over the notes that did not come, rests or no rests', [sum(a for a, _ in crosses), [a for a, _ in crosses] == [b for _, b in crosses]], [2, True])
    signs = await page.js("['#pn-staff .pn-verdict', '#pn-after .pn-legend b'].map(q => [...new Set([...document.querySelectorAll(q)].map(e => ['missed', 'early', 'late'].find(k => e.classList.contains(`is-${k}`))))].sort())")
    check('in time: the signs that are on the sheet are explained, and no others', signs[1], signs[0])

    # The cross: what has been played to its end counts as it stands.
    await page.click('[data-on-click="pn:quit"]')
    g = await page.state()
    check('the cross: a song that has been played to its end in time counts, with nothing asked', [g['view'], g['finish']['kind'], g['store']['songs']['own-r']['times']], ['finish', 'song', 1])
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'song')
    # In the middle of another time, there is the time before it.
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await take(page)
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().tempo.state', 'running')
    await settle(page, '(t => performance.now() > t.t0 - 50)(PN.inspect().tempo)', True)
    await page.ev("PN.test.hear(60); document.querySelector('[data-on-click=\"pn:quit\"]').click()")
    asked = await page.js("[document.getElementById('pn-ask').open, document.getElementById('pn-ask-text').textContent]")
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('the cross: in the middle of another time it asks, and the best one before counts', [asked, g['view'], g['finish']['accuracy'], g['store']['songs']['own-r']['times']],
          [[True, 'Varvet du är mitt i räknas inte, men ditt bästa gör det.'], 'finish', 1, 2])
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'song')
    # At one's own pace: asked as soon as a note has been played.
    await chip(page, 'paces', 'own')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await page.ev('PN.test.hear(60)')
    await page.click('[data-on-click="pn:quit"]')
    asked = await page.js("[document.getElementById('pn-ask').open, document.getElementById('pn-ask-text').textContent]")
    await page.click('#pn-ask-yes')
    check('the cross: so it does in the middle of a song at one\'s own pace', [asked, (await page.state())['view']], [[True, 'Låten räknas inte förrän den är klar.'], 'song'])

    # The phone turned in the middle of a song.
    if page.resizes:
        await song(page, 'jakob')
        await chip(page, 'paces', 'own')
        await page.click('#pn-song-play')
        await settle(page, 'PN.inspect().view', 'lesson')
        for m in (await page.state())['ex']['midis'][:20]:
            await page.ev(f'PN.test.hear({m})')
        seen = []
        for size in ((390, 664, True), (734, 340, True), (1280, 800)):
            await page.size(*size)
            seen.append([await settle(page, 'innerWidth', size[0]), await settle(page, "(r => r('.pn-n.is-now').left >= r('').left && r('.pn-n.is-now').right <= r('').right)(s => document.querySelector(`#pn-staff ${s}`).getBoundingClientRect())", True)])
        check('own pace: the phone turned in the middle of it, the note that is next is still in sight', seen, [[w, True] for w in (390, 734, 1280)])


async def ladder_suite(page):
    await page.load(store=OPEN)
    await page.ev('PN.test.hurry(6)')
    await song(page, 'jama')
    await chip(page, 'paces', 'ladder')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    g = await page.state()
    now = "[...document.querySelectorAll('.pn-steps i')].map(i => i.className)"
    check('ladder: begins on its lowest step', [g['tempo']['step'], await page.js(now)], [60, ['is-now', '', '', '', '']])
    await take(page)
    g = await page.state()
    check('ladder: all right, a step up, which begins by itself', ['Upp till 70 %!' in g['feedback'], g['tempo']['state'], await page.js(now)], [True, 'next', ['is-done', 'is-now', '', '', '']])
    ok = await settle(page, 'PN.inspect().tempo.state', 'running', tries=600)
    g = await page.state()
    check('ladder: ... faster', [ok, g['tempo']['step'], g['tempo']['bpm'] > 0], ['running', 70, True])
    await play_in_time(page, skip=range(0, 40, 2))
    await settle(page, RAN, True, tries=1200)
    check('ladder: half of it gone, a step down', 'Ner till 60 %.' in (await page.state())['feedback'], True)
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('ladder: the best step is the one that counts', [g['store']['songs']['jama']['top'], g['finish']['stars'], await page.ev("document.querySelector('.pn-finish-sub').textContent")], [60, 3, 'Du klarade 60 % av låtens tempo.'])
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('ladder: the next time it begins where it was left', (await page.state())['tempo']['step'], 70)
    # Pressed as soon as it is there: the next step is but a moment away.
    await page.ev("""new MutationObserver((_, me) => { const b = document.querySelector('#pn-after [data-on-click="pn:replay"]');
      if (b) { me.disconnect(); setTimeout(() => b.click()); } }).observe(document.getElementById('pn-after'), { childList: true, subtree: true })""")
    await take(page)
    await settle(page, 'PN.inspect().tempo.replaying', True)
    g = await page.state()
    check('ladder: to hear oneself keeps the next step waiting', [g['tempo']['state'], g['tempo']['replaying'], g['tempo']['step']], ['done', True, 80])
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().tempo.state', 'running')
    await play_in_time(page, skip=[3])
    await settle(page, RAN, True, tries=1200)
    await page.click('#pn-alt')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('ladder: a faster time with a slip counts for more than a slower one without', [g['store']['songs']['jama']['top'], g['finish']['accuracy'] < 1], [80, True])
    await page.click('[data-on-click="pn:again"]')
    await settle(page, 'PN.inspect().view', 'lesson')
    # Nobody plays: it waits.
    hard = g['store']['songs']['jama']['hard']
    await page.click('#pn-go')
    await settle(page, RAN, True, tries=1200)
    g = await page.state()
    check('ladder: with nobody playing it does not go on by itself', [g['tempo']['state'], g['go'], g['alt']], ['done', 'Nästa varv', 'Klar'])
    check('ladder: nor has the song gone wrong then, and there is nothing to hear', [g['store']['songs']['jama']['hard'], await page.ev("document.querySelector('#pn-after button')")], [hard, None])
    # And from 90 to the top.
    await page.load(store=dict(OPEN, songs={'jama': {'stars': 3, 'times': 2, 'top': 90}}))
    await page.ev('PN.test.hurry(6)')
    await page.click('#pn-tab-songs')
    check('ladder: how far a song has gone is in the list', await page.js("[...document.querySelectorAll('.pn-song-top')].map(e => [e.closest('.pn-song').dataset.song, e.textContent])"), [['jama', '90 %']])
    await song(page, 'jama')
    check('ladder: ... and on its page', 'klarad i 90 % av tempot' in await page.ev(BY), True)
    await chip(page, 'paces', 'ladder')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await take(page)
    g = await page.state()
    check('ladder: at the song\'s own tempo it is at its top', [g['tempo']['step'], g['feedback'].startswith('Hela vägen upp!'), g['go']], [100, True, 'Klar'])
    await page.click('#pn-go')
    await settle(page, 'PN.inspect().view', 'finish')
    g = await page.state()
    check('ladder: and there is a badge for it', [g['store']['songs']['jama']['top'], 'ladder' in g['finish']['badges']], [100, True])
    await page.click('#pn-next')
    await settle(page, 'PN.inspect().view', 'song')
    await chip(page, 'parts', '0')
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    check('ladder: a part begins at the bottom, however far the song has gone', (await page.state())['tempo']['step'], 60)


# ── Songs of one's own ───────────────────────────────────────────────────────

TEXT = "document.getElementById('pn-own-text').value"
MSG = "document.getElementById('pn-own-msg').textContent"
SAVE = "document.getElementById('pn-own-save').disabled"
OWN_NOTES = "document.querySelectorAll('#pn-own-staff .pn-n').length"


async def close_own(page, by):
    """The editor closed by a press, and what follows from that done: a
    dialog's `close` comes a moment after it is shut."""
    await page.ev("(e => { window.__closed = false; e.addEventListener('close', () => { window.__closed = true; }, { once: true }); })(document.getElementById('pn-own'))")
    await page.click(by)
    await settle(page, 'window.__closed', True)


async def own_suite(page):
    # Somebody who has played a concert, but none of the Christmas songs'.
    await page.load(store=done(['u14-od4']))
    await page.ev(MIC_STUB)
    await page.click('#pn-tab-songs')
    await page.click('.pn-song-new')
    check('own: the editor opens, with nothing to save yet and nothing to take away',
          await page.js(f"[document.getElementById('pn-own').open, {SAVE}, {SHOWN}('#pn-own-delete'), {SHOWN}('#pn-own-staff')]"), [True, True, False, False])
    await page.fill('#pn-own-text', 'c d e2 | h b a2 | zz')
    check('own: what is not a note is pointed out', await page.js(f'[{MSG}, {SAVE}]'), ['Förstår inte: zz', True])
    await page.fill('#pn-own-text', 'c d e2 | h b a2')
    check('own: the melody is counted and drawn, and needs a name', await page.js(f'[{MSG}, {OWN_NOTES}, {SAVE}]'), ['6 toner, 2 takter. Ge låten ett namn för att spara den.', 6, True])
    await page.fill('#pn-own-name', 'Min låt')
    check('own: named, it can be saved', await page.js(f'[{MSG}, {SAVE}]'), ['6 toner, 2 takter.', False])
    await page.fill('#pn-own-text', "c d e2 | c'''")
    check('own: a note the page cannot hear is refused', [(await page.ev(MSG)).startswith('En ton ligger utanför'), await page.ev(SAVE)], [True, True])

    # The keys, the lengths, the rest and the way back.
    await page.fill('#pn-own-text', '')
    await page.click('.pn-own-keys .pn-key[data-midi="60"]')
    await page.click('#pn-own-lengths label:nth-child(4)')
    await page.click('.pn-own-keys .pn-key[data-midi="71"]')
    await page.click('#pn-own-lengths label:nth-child(2)')
    await page.click('[data-on-click="pn:ownRest"]')
    check('own: written with the keys, each with the length chosen, and a rest that fills the bar', await page.ev(TEXT), 'C H2 R | ')
    await page.click('[data-on-click="pn:ownErase"]')
    check('own: the last of it taken out again, and the bar line with it', await page.ev(TEXT), 'C H2 ')
    await page.click('#pn-own-staff .pn-n .pn-head')
    await page.click('.pn-own-keys .pn-key[data-midi="62"]')
    check('own: a press on a note, and the next goes in after it, marked', [await page.ev(TEXT), await page.ev("[...document.querySelectorAll('#pn-own-staff .pn-n')].findIndex(n => n.classList.contains('is-now'))")], ['C D H2 ', 1])
    shown = "(k => [k[0], k[k.length - 1], ...['down', 'up'].map(b => document.getElementById(`pn-own-${b}`).disabled)])([...document.querySelectorAll('.pn-own-keys .pn-key')].map(k => Number(k.dataset.midi)).sort((a, b) => a - b))"
    keys = [await page.js(shown)]
    await page.click('#pn-own-down')
    keys.append(await page.js(shown))
    for _ in range(3):
        if not (await page.js(shown))[3]:
            await page.click('#pn-own-up')
    keys.append(await page.js(shown))
    check('own: an octave down, and up again, to the highest key that the page can hear', keys, [[60, 84, False, False], [48, 72, True, False], [65, 89, False, True]])
    if page.resizes:
        await page.size(390, 664, True)
        await settle(page, f'{shown}[1] - {shown}[0]', 12)
        await page.click('#pn-own-up')
        narrow = await page.js(shown)
        await page.size()
        check('own: one octave where there is no room for two, and two again when there is', [narrow, await settle(page, f'JSON.stringify({shown})', '[65,89,false,true]')], [[72, 84, False, False], '[65,89,false,true]'])
    await page.click('#pn-own-down')
    check('own: from there down it is from C to C again', await page.js(shown), [60, 84, False, False])

    # Typed in the middle of the text, and the keyboard's cursor is still in it.
    await page.ev("(t => { t.focus(); t.value = 'C D E'; t.setSelectionRange(1, 1); t.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('pn-own-text'))")
    await page.click('.pn-own-keys .pn-key[data-midi="65"]')
    check('own: the next note goes in where the cursor is, and the cursor stands after it', [await page.ev(TEXT), await page.js("(t => [document.activeElement === t, t.value.slice(0, t.selectionStart).trim()])(document.getElementById('pn-own-text'))")], ['C F D E', [True, 'C F']])

    # Heard from the page.
    await page.click('#pn-own-listen')
    check('own: the page plays it, the note marked', [await settle(page, 'PN.inspect().own.playing', True), await settle(page, "document.querySelectorAll('#pn-own-staff .pn-n.is-now').length", 1), await page.ev("document.getElementById('pn-own-listen').textContent")], [True, 1, 'Stopp'])
    await page.click('.pn-own-keys .pn-key[data-midi="60"]')
    check('own: a key pressed meanwhile writes nothing', await page.ev(TEXT), 'C F D E')
    await page.click('#pn-own-listen')
    check('own: and stops', [await page.ev('PN.inspect().own.playing'), await page.ev('PN.inspect().sounding')], [False, 0])
    # Closed in the middle of a melody that would go on for a minute.
    await page.fill('#pn-own-text', 'C4 | ' * 24)
    await page.click('#pn-own-listen')
    await settle(page, 'PN.inspect().sounding > 0', True)
    await close_own(page, '#pn-own [data-on-click="pn:close"]')
    g = await page.state()
    check('own: closed while it plays, it is quiet', [g['own']['playing'], g['sounding']], [False, 0])
    await page.click('.pn-song-new')

    # Played on the piano, a note at a time.
    await page.fill('#pn-own-text', '')
    await page.click('#pn-own-piano')
    check('own: the piano writes: the page listens', [await settle(page, 'PN.inspect().own.piano', True), (await page.state())['mic']['on']], [True, True])
    # In one go: a string that swells does so at once, or it is another note.
    struck, swelled = await page.js(f"[() => [64, 64, 65, 67].forEach(m => PN.test.hear(m, 'mic')), () => PN.test.hear(67, 'mic', {{ again: true }})].map(f => {{ f(); return {TEXT}; }})")
    check('own: a note at a time, and the same note twice', struck, 'E E F G | ')
    check('own: a string that swells is not struck again', swelled, 'E E F G | ')
    await page.click('#pn-own-record')
    await page.ev("PN.test.hear(60, 'mic')")
    asks = await page.ev("document.getElementById('pn-ask').open")
    await page.click('#pn-ask-no')
    check('own: nor is anything written while the page asks', [asks, await page.ev(TEXT), await page.ev('PN.inspect().own.rec')], [True, 'E E F G | ', None])
    await page.click('#pn-own-piano')
    await page.ev("PN.test.hear(60, 'mic')")
    check('own: switched off, it writes no more', await page.ev(TEXT), 'E E F G | ')

    # Played in to the beat. First by nobody, and then from an upbeat.
    await page.ev('PN.test.hurry(4)')
    await page.fill('#pn-own-text', '')
    await page.click('#pn-own-record')
    await settle(page, 'PN.inspect().own.rec !== null', True)
    held = await page.js("['listen', 'piano'].map(b => document.getElementById(`pn-own-${b}`).disabled)")
    await settle(page, 'PN.inspect().own.rec', None)
    check('own: with nothing heard in four bars it stops, and says so', [held, await page.ev('PN.inspect().own.rec'), await page.ev(MSG)], [[True, True], None, 'Hörde inga toner. Står skärmen nära pianot?'])
    await page.click('#pn-own-record')
    await settle(page, 'PN.inspect().own.rec !== null', True)
    await page.ev("""(() => { const r = PN.inspect().own.rec;
      [[67, -1], [60, 0], [64, 1], [67, 2]].forEach(([m, beat]) => { const t = r.t0 + beat * r.beat; setTimeout(() => PN.test.hear(m, 'mic', { t }), t - performance.now() + 5); }); })()""")
    # Two bars of silence after the last note, and no longer.
    silent = await page.ev("""(async () => { const r = PN.inspect().own.rec;
      while (PN.inspect().own.rec) await new Promise(f => setTimeout(f, 10));
      return Math.round((performance.now() - r.t0 - 2 * r.beat) / (4 * r.beat) * 10) / 10; })()""")
    check(f'own: a melody that begins on the upbeat, written so after two silent bars ({silent})', [await page.ev(TEXT), await page.ev("document.getElementById('pn-own-pickup').value"), 2 <= silent < 4], ['G | C E G2', '1', True])
    await page.fill('#pn-own-pickup', '0')

    # What is there is asked about first.
    await page.click('#pn-own-record')
    check('own: played in, it takes the place of what is written: asked first', await page.js("[document.getElementById('pn-ask').open, document.getElementById('pn-ask-yes').textContent]"), [True, 'Spela in'])
    await page.click('#pn-ask-yes')
    await settle(page, 'PN.inspect().own.rec !== null', True)
    await page.ev("""(() => {
      const r = PN.inspect().own.rec;
      [[60, 0], [62, 1], [64, 2], [65, 3], [67, 4], [67, 6], [69, 8], [69, 8.5], [67, 9]].forEach(([m, beat], k) => {
        const t = r.t0 + (beat + (k % 2 ? 0.06 : -0.05)) * r.beat;
        setTimeout(() => PN.test.hear(m, 'mic', { t }), t - performance.now() + 5);
      });
    })()""")
    check('own: it counts in, and then the player\'s notes', [(await settle(page, f"/^Räkna in: \\d$/.test({MSG})", True)), await settle(page, f"/^Spela! \\d+ ton/.test({MSG})", True)], [True, True])
    await settle(page, 'PN.inspect().own.rec', None, tries=600)
    check('own: after two silent bars it is written down, with the lengths', [await page.ev(TEXT), (await page.ev(MSG)).startswith('9 toner. Lyssna')], ['C D E F | G2 G2 | A- A- G3', True])
    await page.ev('PN.test.stopMic(); PN.test.hurry(1)')

    # Text marked with the mouse, and the button let go beside the dialog.
    await page.ev("document.getElementById('pn-own').dispatchEvent(new MouseEvent('click', { bubbles: true }))")
    stays = await page.ev("document.getElementById('pn-own').open")
    await page.ev("(t => t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))(document.getElementById('pn-own-text')); document.getElementById('pn-own').dispatchEvent(new MouseEvent('click', { bubbles: true }))")
    check('own: a press that began in a field and ends beside the dialog does not close it', [stays, await page.ev("document.getElementById('pn-own').open")], [True, True])
    await page.ev("(d => { d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); d.dispatchEvent(new MouseEvent('click', { bubbles: true })); })(document.getElementById('pn-own'))")
    check('own: one that began there too does', await settle(page, "document.getElementById('pn-own').open", False), False)
    await page.click('.pn-song-new')

    # Closed without saving, and opened again.
    await close_own(page, '#pn-own [data-on-click="pn:close"]')
    await page.click('.pn-song-new')
    check('own: closed without saving, it is there the next time', [await page.ev(TEXT), await page.ev(MSG)], ['C D E F | G2 G2 | A- A- G3', 'Här är det du inte hann spara.'])
    await close_own(page, '#pn-own-save')
    g = await page.state()
    check('own: saved, with its badge, and its page open', [g['view'], len(g['store']['own']), 'own' in g['store']['badges'], await page.ev(TITLE), g['own']['open'], g['own']['drafts']], ['song', 1, True, 'Min låt', False, 0])
    check('own: no badge for a Christmas song that was none', 'xmas1' in g['store']['badges'], False)
    own = g['store']['own'][0]
    check('own: stored as written, H as B', [own['text'], own['time'], own['pickup'], own['bpm']], ['C D E F | G2 G2 | A- A- G3', 4, 0, 90])
    await page.click('#pn-song-play')
    await settle(page, 'PN.inspect().view', 'lesson')
    await solve(page)
    g = await page.state()
    check('own: played, it has stars like any other', [g['finish']['kind'], g['store']['songs'][own['id']]['stars']], ['song', 3])
    await page.click('#pn-next')
    await page.click('#pn-song-edit')
    check('own: opened to be changed, it reads as it was typed', [await page.ev(TEXT), await page.ev("document.getElementById('pn-own-name').value"), await page.ev(f"{SHOWN}('#pn-own-delete')")], ['C D E F | G2 G2 | A- A- G3', 'Min låt', True])
    await page.click('.pn-own-keys .pn-key[data-midi="60"]')
    check('own: and a note more goes in at its end', (await page.ev(TEXT)).strip(), 'C D E F | G2 G2 | A- A- G3 | C')
    await page.fill('#pn-own-text', 'c d e f | h2 b2')
    await page.fill('#pn-own-name', 'Min låt ')
    await close_own(page, '#pn-own-save')
    g = await page.state()
    check('own: changed, it is the same song, and nothing is left unsaved', [[s['id'] == own['id'] for s in g['store']['own']], g['store']['own'][0]['title'], g['store']['own'][0]['text'], await page.ev(NOTES), g['own']['drafts']],
          [[True], 'Min låt', 'C D E F | B2 Bb2', 6, 0])
    await page.reload()
    await song(page, own['id'])
    check('own: and is there over a reload', await page.ev(TITLE), 'Min låt')
    await page.click('#pn-song-edit')
    await page.click('#pn-own-delete')
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('own: taken away, after a question, and its stars with it', [g['view'], g['tab'], g['store']['own'], own['id'] in g['store']['songs'], await page.ev("document.getElementById('pn-own').open")], ['home', 'songs', [], False, False])

    # No room for one more.
    many = [{'id': f'own-{k}', 'title': f'Låt {k}', 'text': 'C D E', 'time': 4, 'pickup': 0, 'bpm': 90 if k else 100} for k in range(await page.ev('PN_GAME.MOST_OWN'))]
    await page.load(store=dict(OPEN, own=many))
    await page.click('#pn-tab-songs')
    await page.click('.pn-song-new')
    check('own: with no room for one more the page says so', [await page.ev("document.getElementById('pn-own').open"), (await page.ev("document.getElementById('pn-toast').textContent")).startswith(f'Det finns redan {len(many)} egna låtar.')], [False, True])
    await song(page, 'own-0')
    await page.click('#pn-song-edit')
    check('own: a song at a tempo that is no choice here has the middle one', await page.ev("document.getElementById('pn-own-bpm').value"), '90')


# ── Sent, and moved ──────────────────────────────────────────────────────────

LINK = "document.getElementById('pn-share-link').value"
TOAST = "(t => (t.hidden ? '' : t.textContent))(document.getElementById('pn-toast'))"
ASK = "[document.getElementById('pn-ask').open, document.getElementById('pn-ask-title').textContent]"
CLIPBOARD = """(() => { window.__copied = []; window.__refuse = false;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { if (window.__refuse) throw new Error('no'); window.__copied.push(t); } } }); })()"""


async def share_suite(page):
    mine = {'id': 'own-abc', 'title': 'Åsa & <b>Öst</b>', 'text': "C D E F | Bb2 B2 | C'4", 'time': 4, 'pickup': 0, 'bpm': 110}
    await page.load(store=dict(OPEN, own=[mine]))
    await page.ev(CLIPBOARD)
    await song(page, 'own-abc')
    await page.click('#pn-song-share')
    await settle(page, "document.getElementById('pn-share').open", True)
    link = await page.ev(LINK)
    check('share: a link with the song in it', [link.split('#')[0], link.split('#')[1].startswith('lat='), len(link) < 260], [await page.ev("location.href.split('#')[0]"), True, True])
    await page.click('[data-on-click="pn:shareCopy"]')
    check('share: copied', [await settle(page, "document.getElementById('pn-share-state').textContent", 'Länken är kopierad.'), await page.js('window.__copied')], ['Länken är kopierad.', [link]])
    await page.ev("window.__refuse = true; document.execCommand = () => false")
    await page.click('[data-on-click="pn:shareCopy"]')
    check('share: where it cannot be, the page says what to do', await settle(page, "document.getElementById('pn-share-state').textContent", 'Det gick inte att kopiera. Markera länken och kopiera den själv.'), 'Det gick inte att kopiera. Markera länken och kopiera den själv.')

    # Sent by the device's own way, where there is one.
    said = {}
    for way, does in (('none', 'undefined'), ('sent', 'async d => { window.__sent = d; }'), ('changed one\'s mind', "async () => { throw new DOMException('', 'AbortError'); }"), ('refused', "async () => { throw new Error('no'); }")):
        await page.ev(f"document.getElementById('pn-share').close(); Object.defineProperty(navigator, 'share', {{ configurable: true, value: {does} }}); document.getElementById('pn-song-share').click()")
        await settle(page, "document.getElementById('pn-share').open", True)
        said[way] = [await page.shown('#pn-share-send'), await page.ev("(async () => { const b = document.getElementById('pn-share-send'); if (!b.hidden) b.click(); await new Promise(r => setTimeout(r, 0)); return document.getElementById('pn-share-state').textContent; })()")]
    check('share: sent as the device sends things, where it can', [said, await page.js('window.__sent')],
          [{'none': [False, ''], 'sent': [True, ''], 'changed one\'s mind': [True, ''], 'refused': [True, 'Det gick inte att dela. Kopiera länken i stället.']}, {'title': mine['title'], 'url': link}])

    # Opened by somebody else.
    hash_ = '#' + link.split('#')[1]
    await page.load(store=OPEN, address=hash_)
    await settle(page, "document.getElementById('pn-ask').open", True)
    check('share: opened, the page asks before it takes the song in, its name as it is written', [await page.js(ASK), await page.ev('location.hash')], [[True, 'Lägga till ”Åsa & <b>Öst</b>”?'], ''])
    await page.click('#pn-ask-no')
    check('share: no is no', (await page.state())['store']['own'], [])
    await page.reload(hash_)
    await settle(page, "document.getElementById('pn-ask').open", True)
    await page.click('#pn-ask-yes')
    g = await page.state()
    got = g['store']['own'][0]
    check('share: yes, and it is one\'s own, its page open', [g['view'], await page.ev(TITLE), {k: got[k] for k in ('title', 'text', 'time', 'pickup', 'bpm')}], ['song', mine['title'], {k: mine[k] for k in ('title', 'text', 'time', 'pickup', 'bpm')}])
    check('share: with the badge for an own song', 'own' in g['store']['badges'], True)
    await page.reload(hash_)
    check('share: opened once more, the song that is there is shown and nothing is asked', [await settle(page, 'PN.inspect().view', 'song'), await page.ev("document.getElementById('pn-ask').open"), len((await page.state())['store']['own'])], ['song', False, 1])
    await page.click('[data-on-click="pn:songBack"]')
    check('share: and the way back from it is to the songs', [(await page.state())[k] for k in ('view', 'tab')], ['home', 'songs'])
    full = [{'id': f'own-{k}', 'title': f'Låt {k}', 'text': 'C D E', 'time': 4, 'pickup': 0, 'bpm': 90} for k in range(await page.ev('PN_GAME.MOST_OWN'))]
    await page.load(store=dict(OPEN, own=full), address=hash_)
    said = await settle(page, f"{TOAST}.startsWith('Det finns redan {len(full)} egna låtar.')", True)
    check('share: with no room for one more the page says so, and asks nothing', [said, await page.ev("document.getElementById('pn-ask').open"), len((await page.state())['store']['own'])], [True, False, len(full)])

    # Opened in the middle of a lesson, in the same tab.
    await page.load(store=OPEN)
    await start(page, 'u1-cde')
    await solve(page)
    await page.ev(f'location.hash = {json.dumps(hash_)}')
    await settle(page, ASK, [True, 'Lägga till ”Åsa & <b>Öst</b>”?'])
    await page.click('#pn-ask-no')
    g = await page.state()
    check('share: a link opened in the middle of a lesson: no, and the lesson goes on', [g['view'], g['run']['i'], g['store']['own']], ['lesson', 1, []])
    await page.ev(f'location.hash = {json.dumps(hash_)}')
    await settle(page, ASK, [True, 'Lägga till ”Åsa & <b>Öst</b>”?'])
    await page.click('#pn-ask-yes')
    await settle(page, 'PN.inspect().view', 'song')
    await page.ev(f"PN.test.hear({g['ex']['note']})")
    g = await page.state()
    check('... yes, and the song is there with nothing left of the lesson', [g['view'], g['run'], g['ex'], g['sounding'], len(g['store']['own'])], ['song', None, None, 0, 1])

    # What is no song.
    bad = {}
    for name, address in (('cut short', hash_[:-9]), ('a letter changed', hash_[:20] + ('A' if hash_[20] != 'A' else 'B') + hash_[21:]), ('nothing', '#lat=')):
        await page.load(store=OPEN, address=address)
        bad[name] = [await settle(page, f"{TOAST}.startsWith('Länken är inte hel.')", True), len((await page.state())['store']['own'])]
    check('share: a damaged link is said to be that', bad, {k: [True, 0] for k in bad})
    for value in ([1, 2], {'a': 1}, ['Tom', '', 4, 0, 90], ['Fel', 'xyz qq', 4, 0, 90], ['Halvt fel', 'C D xyz', 4, 0, 90], [' ', 'C D E', 4, 0, 90], ['För hög', "C''' D'''", 4, 0, 90], None):
        packed = await page.ev(f"PN_WRITE.pack({json.dumps(value)})")
        await page.load(store=OPEN, address=f'#lat={packed}')
        ok = [await settle(page, f"{TOAST} !== ''", True), await page.ev(TOAST), len((await page.state())['store']['own'])]
        check(f'share: a link that holds no song: {json.dumps(value, ensure_ascii=False)}', ok, [True, 'I länken finns ingen låt som sidan kan läsa.', 0])

    # Everything, to another screen.
    a = done(['u1-cde', 'u1-fg'], songs={'noak': {'stars': 2, 'times': 3, 'best': 0.8}}, own=[mine], at='u1-fg')
    b = done(['u1-cde'], xp=500, songs={'noak': {'stars': 3, 'times': 1, 'best': 0.97, 'top': 70}}, days={'2026-12-02': 25})
    await page.load(store=a)
    await page.click('[data-on-click="pn:settings"]')
    await page.click('#pn-settings [data-on-click="pn:copyLink"]')
    await settle(page, "document.getElementById('pn-share').open", True)
    copy = '#' + (await page.ev(LINK)).split('#')[1]
    await page.load(store=b, address=copy)
    await settle(page, "document.getElementById('pn-ask').open", True)
    check('copy: the link to one\'s other screen says what is in it', [await page.ev("document.getElementById('pn-ask-title').textContent"), '2 klara lektioner, 200 poäng och 1 egen låt' in await page.ev("document.getElementById('pn-ask-text').textContent")], ['Föra ihop med kopian?', True])
    await page.click('#pn-ask-yes')
    g = await page.state()
    check('copy: joined, the better of each', [sorted(g['store']['lessons']), g['store']['xp'], g['store']['songs']['noak'], len(g['store']['own']), g['store']['days']],
          [['u1-cde', 'u1-fg'], 500, {'stars': 3, 'times': 3, 'best': 0.97, 'top': 70}, 1, {'2026-12-01': 40, '2026-12-02': 25}])
    check('copy: with the badges that the two together have earned', {'first', 'three', 'own'} <= set(g['store']['badges']), True)

    # The same as a file.
    await page.load(store=a)
    await page.ev("window.__file = null; URL.createObjectURL = b => { window.__file = b; return 'blob:none'; }; HTMLAnchorElement.prototype.click = function () { window.__name = this.download; };")
    await page.ev("PN.test.today('2026-12-22')")
    await page.click('[data-on-click="pn:settings"]')
    await page.click('#pn-settings [data-on-click="pn:copySave"]')
    saved = json.loads(await page.ev('window.__file.text()'))
    check('file: all of it, in a file with the day in its name', [await page.ev('window.__name'), sorted(saved['lessons']), len(saved['own']), await page.ev("document.getElementById('pn-copy-state').textContent")],
          ['pianoskolan-2026-12-22.json', ['u1-cde', 'u1-fg'], 1, 'Sparad som pianoskolan-2026-12-22.json.'])
    await page.load(store=b)
    await page.click('[data-on-click="pn:settings"]')
    with tempfile.TemporaryDirectory() as folder:
        async def opened(name, text):
            path = os.path.join(folder, name)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(text)
            await page.choose('#pn-copy-file', path)
        state = "document.getElementById('pn-copy-state').textContent"
        for name, text in (('a.txt', 'hej'), ('b.json', '{"v": 7}'), ('c.json', '[]'), ('d.json', json.dumps(saved) + ' ' * 2000000)):
            await opened(name, text)
            check(f'file: {text[:9].strip()} ({len(text)} characters) is no copy, and the page says so', await settle(page, state, 'Det där är ingen kopia från Pianoskolan.'), 'Det där är ingen kopia från Pianoskolan.')
            await page.ev("document.getElementById('pn-copy-state').textContent = ''")
        check('file: the same one can be chosen again', await page.ev("document.getElementById('pn-copy-file').value"), '')
        await opened('kopia.json', json.dumps(saved))
        await settle(page, "document.getElementById('pn-ask').open", True)
        await page.click('#pn-ask-yes')
    g = await page.state()
    check('file: opened, it is joined with what is here', [sorted(g['store']['lessons']), g['store']['xp'], len(g['store']['own']), await page.ev("document.getElementById('pn-settings').open"), await page.ev(TOAST)],
          [['u1-cde', 'u1-fg'], 500, 1, False, 'Klart! Nu finns allt från kopian här.'])


# ── On a phone ───────────────────────────────────────────────────────────────

# Whether the line that a note of the song's sheet stands on is all in sight.
ON_SHEET = """(s => { const box = document.getElementById('pn-song-sheet'), n = typeof s === 'number' ? box.querySelectorAll('.pn-n')[s] : box.querySelector(s); if (!n) return false;
  const b = box.getBoundingClientRect(), l = n.closest('svg').getBoundingClientRect(); return l.top >= b.top - 1 && l.bottom <= b.bottom + 1; })"""
# The sheet stands still: a smooth scroll goes on through whatever is done to it.
STILL = """(async e => { const a = e.scrollTop; for (let k = 0; k < 4; k++) await new Promise(requestAnimationFrame);
  return e.scrollTop === a; })(document.getElementById('pn-song-sheet'))"""
# Scrolled by hand until the line in the middle is at the top: its first note.
BY_HAND = """(e => { const all = [...e.querySelectorAll('svg')], m = all[Math.floor(all.length / 2)];
  e.dispatchEvent(new WheelEvent('wheel')); e.scrollTop += m.getBoundingClientRect().top - e.getBoundingClientRect().top - 6;
  return [...e.querySelectorAll('.pn-n')].findIndex(n => m.contains(n)); })(document.getElementById('pn-song-sheet'))"""


def drawn(expr):
    """What is so when the sheet has been drawn anew, should its box have
    another size than it had."""
    return f'new Promise(r => {{ let k = 5; (function next() {{ if (k--) requestAnimationFrame(next); else r({expr}); }})(); }})'

async def small_suite(page):
    mine = {'id': 'own-abc', 'title': 'En egen låt med ett ganska långt namn', 'text': "C D E F | G2 G2 | A- A- A- A- G2 | R2 C'2", 'time': 4, 'pickup': 0, 'bpm': 90}
    await page.load()
    marked = {'stars': 2, 'times': 3, 'best': 0.8, 'top': 60, 'hard': [3, 30], 'key': await page.ev("PN_SONGS.hash(PN_SONGS.songById('lucia').text)")}
    for name, (w, h) in SCREENS.items():
        phone = name != 'iPad'
        await page.load(width=w, height=h, mobile=True, store=dict(OPEN, own=[mine], songs={'lucia': marked}))
        await page.click('#pn-tab-songs')
        check(f'{name}: the list of songs is no wider than the screen', [(await page.js(f"{FITS}('.pn-tabs')"))[1], await page.js("[...document.querySelectorAll('.pn-song')].filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.height < 44; }).map(e => e.textContent)")], [[], []])
        await song(page, 'lucia')
        gap = await page.ev(f"{GAP}('#pn-song-sheet')")
        fits = await page.js(f"{FITS}('.pn-sbar .pn-iconbtn', '#pn-song-title', '#pn-song-sheet', '#pn-song-parts', '#pn-song-paces label', '#pn-song-how', '#pn-song-listen', '#pn-song-play', '#pn-song-letters')")
        check(f'{name}: a song\'s page has its notes, its choices and its buttons on one screen', fits, [[], []])
        check(f'{name}: and notes of a size to read and to press on (lines {gap}px apart)', gap >= (7 if phone else 9), True)
        check(f'{name}: whose letters two quick presses do not select', await page.ev("getComputedStyle(document.querySelector('#pn-song-sheet .pn-letter')).webkitUserSelect"), 'none')
        if not phone:
            check(f'{name}: with the paces in one row', await page.ev("new Set([...document.querySelectorAll('#pn-song-paces label')].map(e => e.offsetTop)).size"), 1)
        # A sheet higher than its box follows what is chosen, and what is
        # played - under all that a song's page may have to say.
        await chip(page, 'parts', '3')
        chosen = [await settle(page, f"{ON_SHEET}('.pn-n:not(.is-dim)')", True), await settle(page, STILL, True)]
        await chip(page, 'paces', 'ladder')
        chosen.append(await page.ev(drawn(f"{ON_SHEET}('.pn-n:not(.is-dim)')")))
        await page.ev("document.getElementById('pn-song-sheet').scrollTop = 0")
        await page.click('#pn-song-listen')
        played = await settle(page, f"PN.inspect().songPage.playing && {ON_SHEET}('.pn-n.is-now')", True)
        await page.click('#pn-song-listen')
        check(f'{name}: the part that is chosen is in sight, a line of notes at least, and so when there is more to say under it, and the line that is played', [chosen, played], [[True] * 3, True])
        await chip(page, 'parts', 'all')
        await settle(page, STILL, True)
        await page.ev("(e => { e.dispatchEvent(new WheelEvent('wheel')); e.scrollTop = 0; })(document.getElementById('pn-song-sheet'))")
        await chip(page, 'paces', 'own')
        check(f'{name}: ... until it is scrolled by hand, and then what is at its top stays there', await page.ev(drawn(f"{ON_SHEET}('.pn-n')")), True)
        first = await page.ev(BY_HAND)
        kept = [await page.ev(f'{ON_SHEET}({first})')]
        for pace in ('ladder', 'own'):
            await chip(page, 'paces', pace)
            kept.append(await page.ev(drawn(f'{ON_SHEET}({first})')))
        check(f'{name}: ... and so does a line in the middle, scrolled to by hand', kept, [True] * 3)
        kept = []
        for _ in range(2):
            await page.ev("document.getElementById('pn-song-letters').click()")
            kept.append(await page.ev(drawn(f'{ON_SHEET}({first})')))
        check(f'{name}: ... without its letters too, and with them again', kept, [True] * 2)
        # Lower lines may not let the sheet go as far: it is to come back all the same.
        was = []
        for where in (None, 'e.scrollHeight'):
            went = "(e => e.scrollTop)(document.getElementById('pn-song-sheet'))"
            if where:
                await page.ev(f"(e => {{ e.dispatchEvent(new WheelEvent('wheel')); e.scrollTop = {where}; }})(document.getElementById('pn-song-sheet'))")
            before = await page.ev(went)
            for _ in range(2):
                await page.ev("document.getElementById('pn-song-letters').click()")
            was.append(abs(await page.ev(drawn(went)) - before) <= 1)
        check(f'{name}: ... at the very place it was, in the middle and at the end', was, [True] * 2)
        names = await page.js(f"[...PN_SONGS.SONGS, {{ title: 'En egen låt med ett ganska långt namn', by: 'Egen låt' }}].flatMap(s => {{ for (const [id, text] of [['title', s.title], ['by', s.by]]) document.getElementById(`pn-song-${{id}}`).textContent = text; return {CUT}; }})")
        check(f'{name}: every song\'s name, and whose it is, to be read', names, [])
        # The line over the notes says what to do, and all of it is to be read.
        cut = []
        for pace in ('own', '80', 'ladder'):
            await song(page, 'wewish')
            await chip(page, 'paces', pace)
            await page.click('#pn-song-play')
            await settle(page, 'PN.inspect().view', 'lesson')
            cut.append(await page.js(CUT))
            await page.click('[data-on-click="pn:quit"]')
            await settle(page, 'PN.inspect().view', 'song')
        check(f'{name}: nothing said over the notes is cut off, in one\'s own time, in time and on the ladder', cut, [[], [], []])
        await song(page, 'own-abc')
        check(f'{name}: so has a song of one\'s own, with the buttons to change and to share it',
              await page.js(f"{FITS}('#pn-song-title', '#pn-song-sheet', '#pn-song-paces label', '#pn-song-edit', '#pn-song-share', '#pn-song-play')"), [[], []])
        await page.click('#pn-song-share')
        await settle(page, "document.getElementById('pn-share').open", True)
        check(f'{name}: the link\'s dialog', await page.js(f"{FITS}('#pn-share', '#pn-share-link', '#pn-share [data-on-click=\"pn:shareCopy\"]')"), [[], []])
        await page.click('#pn-share [data-on-click="pn:close"]')
        await page.click('#pn-song-edit')
        await settle(page, "document.getElementById('pn-own').open", True)
        fits = await page.js(f"{FITS}('#pn-own', '#pn-own-name', '.pn-ownrow')")
        key = await page.ev("document.querySelector('.pn-own-keys .pn-white').getBoundingClientRect().width")
        check(f'{name}: the editor is no wider than the screen', fits, [[], []])
        check(f'{name}: and its keys wide enough for a finger ({key:.0f}px)', key >= 32, True)
        check(f'{name}: and the boxes to choose in high enough', await page.js("[...document.querySelectorAll('#pn-own select')].map(e => e.getBoundingClientRect().height >= 40)"), [True] * 3)
        # With the notes in sight that are being written, on the keys that write them.
        await page.ev("document.querySelector('.pn-own-keys').scrollIntoView({ block: 'center' })")
        seen = await page.js(f"{FITS}('.pn-own-keys', '#pn-own-lengths label')")
        check(f'{name}: the keys and the lengths are in sight together', seen, [[], []])

    if page.resizes:
        # Lower still, as inside another app: a line of notes all the same, and
        # the two buttons. The rest is scrolled to.
        await page.load(width=360, height=524, mobile=True, store=dict(OPEN, songs={'lucia': marked}))
        await song(page, 'lucia')
        await chip(page, 'paces', 'ladder')
        await chip(page, 'parts', '3')
        check('the lowest phone: a line of notes, and the buttons', [await settle(page, f"{ON_SHEET}('.pn-n:not(.is-dim)')", True), await page.js(f"{FITS}('#pn-song-listen', '#pn-song-play')")], [True, [[], []]])
        await page.shot('song-lowest.png')
        await page.click('#pn-song-letters')
        check('the lowest phone: and what is under them is reached', await page.ev("document.getElementById('pn-song-letters').checked"), False)

        # A computer whose scrollbars take room of their own, in a low window.
        await page.load(width=734, height=340, store=OPEN)
        await page.ev("document.head.insertAdjacentHTML('beforeend', '<style>#pn-song-sheet::-webkit-scrollbar { width: 15px; }</style>')")
        await song(page, 'lucia')
        check('beside a scrollbar the notes are as wide as the room that is left', await page.js("(e => [e.offsetWidth - e.clientWidth >= 15, e.scrollWidth - e.clientWidth])(document.getElementById('pn-song-sheet'))"), [True, 0])


PARTS = {'list': list_suite, 'print': print_suite, 'playing': playing_suite, 'ladder': ladder_suite, 'own': own_suite, 'share': share_suite, 'small': small_suite}
if __name__ == '__main__':
    run(PARTS)
