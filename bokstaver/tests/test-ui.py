#!/usr/bin/env python3
"""bokstaver.html as a child uses it, in a real browser: a pencil that writes
letters the right way, backwards, with a part missing or the pen lifted, and
what the page says and remembers of it.

    python3 resources/tests/serve.py 8878 &
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9378 \\
        --mute-audio --user-data-dir=/some/empty/folder about:blank &
    python3 bokstaver/tests/test-ui.py              # all of it, four parts at a time
    python3 bokstaver/tests/test-ui.py lesson word  # some of it
    python3 bokstaver/tests/test-ui.py --list

In Safari's engine (on a Mac, with Apple's command line tools):

    python3 pylab/tests/webkit.py 9411 &
    BK_CDP_PORT=9411 python3 bokstaver/tests/test-ui.py

BK_TOGETHER says how many parts are run at a time, and driver.py's own
settings hold here as well. Leaves the exit status 1 if anything is not as it
should be.
"""
import asyncio
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import driver  # noqa: E402
from checks import PAD, PARTS, PHONE, SIDE, SMALL, SMALLSIDE, UPRIGHT  # noqa: E402, F401
from checks import at_rest, follow, held_film, home, known, main, me, own_word, part, press_box, row_of, settings as in_settings, skip_film, teach, toast, today, writer  # noqa: E402


# ── The first time ───────────────────────────────────────────────────────────

@part
async def hello(c):
    p = await c.page()
    await p.load()
    c.ok('the first page is seen', await p.seen('#bk-hello'))
    c.ok('nobody is named', await p.seen('#bk-who'), False)
    c.ok('what was saved can be read in at once', await p.seen('#bk-hello-file'))
    c.ok('the home screen is spoken of only where there is one', await p.seen('#bk-hello-tip'), False)
    c.ok('it cannot be begun without a name and a hand', await p.ev("document.getElementById('bk-hello-go').disabled"))
    await p.type('#bk-who-field', '  Åsa  ')
    c.ok('nor with only a name', await p.ev("document.getElementById('bk-hello-go').disabled"))
    await p.press('Vänster')
    c.ok('now it can', await p.ev("document.getElementById('bk-hello-go').disabled"), False)
    await p.press('Kom igång')
    await p.when("!document.getElementById('bk-home').hidden")
    c.ok('the name is seen', await p.text('#bk-who'), 'Åsa')
    c.has('it says what comes first', await p.text('#bk-today'), 'Hej Åsa!', 'Först: Kollen', 'Börja', 'Hoppa över', '0 av 29', 'Dagar med pennan')
    w = await me(p)
    c.ok('and which hand', w['left'])
    await p.reload()
    c.ok('it is remembered', await p.text('#bk-who'), 'Åsa')

    # The tabs, by pressing and by the keyboard.
    for tab, name in (('letters', 'Bokstäver'), ('write', 'Skriv'), ('mine', 'Min handstil'), ('today', 'I dag')):
        await p.press(name, '.bk-tabs button')
        c.ok(f'the tab {name}', await p.js("['today', 'letters', 'write', 'mine'].filter(t => !document.getElementById('bk-' + t).hidden)"), [tab])
    await p.ev("document.getElementById('bk-tab-today').focus()")
    await p.key('ArrowRight')
    c.ok('an arrow goes to the next tab', await p.ev('document.activeElement.id'), 'bk-tab-letters')
    await p.key('ArrowLeft', 2)
    c.ok('and round the end', await p.ev('document.activeElement.id'), 'bk-tab-mine')
    c.ok('one of them can be reached by Tab', await p.count('.bk-tabs [tabindex="0"], .bk-tabs button:not([tabindex])'), 1)

    # In Safari on an iPad it is said that the page can be put on the home screen, where its memory is another.
    q = await c.page(*UPRIGHT)
    await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': "for (const [k, v] of [['standalone', () => window.name === 'app'], ['maxTouchPoints', () => 5]]) Object.defineProperty(Navigator.prototype, k, { get: v, configurable: true })"})
    await q.load()
    c.has('Safari on an iPad', await q.text('#bk-hello-tip'), 'hemskärmen')
    c.ok('it is seen', await q.seen('#bk-hello-tip'))
    await q.click('[aria-label="Inställningar"]')
    c.has('and in the settings', await q.text('#bk-settings'), 'Safari', 'hemskärmen', 'Läs in fil')
    await q.key('Escape')
    await q.ev("window.name = 'app'")
    await q.reload()
    c.ok('from the home screen it is not', await q.seen('#bk-hello-tip'), False)

    # Without the first look.
    await p.press('I dag', '.bk-tabs button')
    await p.press('Hoppa över')
    c.has('the first two letters are planned', await p.text('#bk-today'), 'Dagens pass', 'Nytt: c och o')


# ── The first look at how somebody writes ────────────────────────────────────

@part
async def look(c):
    p = await c.page()
    await p.load({'who': 'Kim'})
    await p.press('Börja', '#bk-today button')
    alphabet = 'coadgqsenmrhbpiltufkjvwxyzåäö'
    asked = await p.stage('p.cells.length')
    c.ok('ten boxes on a sheet', asked, 10)
    chars = await p.js('BK_GLYPHS.SETS.small')
    c.ok('the whole alphabet is asked for', sorted(chars), sorted(alphabet))
    other = {'o': 'back', 'a': 'back', 'n': 'back', 'l': 'back', 'x': 'order'}
    for at in range(0, len(chars), 10):
        sheet = chars[at:at + 10]
        await p.when(f'BK.inspect().stage.pad.cells.length === {len(sheet)} && BK.inspect().stage.pad.cells.every(c => !c.strokes.length)')
        for k, ch in enumerate(sheet):
            await p.write(ch, k, other.get(ch, 'right'))
        c.ok('nothing is said of how it goes', (await p.say()).split(' | ')[0], 'Skriv som du brukar')
        if at == 0:
            # The last stroke can be taken back and made again.
            n = await p.stage('p.cells.reduce((t, c) => t + c.strokes.length, 0)')
            await p.press('Ångra')
            c.ok('a stroke is taken back', await p.stage('p.cells.reduce((t, c) => t + c.strokes.length, 0)'), n - 1)
            await p.ev('BK.inspect().stage.pad.cells[9].strokes = []')
            await p.write(sheet[9], 9, other.get(sheet[9], 'right'))
        await p.press('Klar' if at + 10 >= len(chars) else 'Nästa')
    await p.when("!document.getElementById('bk-done').hidden")
    wrong = sorted(await p.js("[...document.querySelectorAll('.bk-alpha-tile.is-other')].map(e => e.getAttribute('aria-label'))"))
    c.ok('those that went another way are found, and no others', wrong, sorted(f'Lilla {ch}: en annan väg' for ch in other if ch != 'x'))
    c.has('how many went the right way', await p.text('.bk-done-title'), '25 av 29')
    await p.shot('look.png')
    c.has('what will be done about it', await p.text('.bk-done-text'), '4 går en annan väg')
    await p.click('.bk-alpha-tile.is-other', 0)
    await p.when("document.getElementById('bk-look').open")
    c.has('one of them is explained', await p.text('#bk-look'), 'Så skrev du', 'Så går den', 'Öva på')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-look').open")
    w = await me(p)
    c.ok('what goes the right way is half learned', [w['letters'][ch]['level'] for ch in 'cde'], [2, 2, 2])
    c.ok('what does not is to be learned', [w['letters'][ch]['level'] for ch in 'oanl'], [0, 0, 0, 0])
    c.ok('how it was written is kept', all(w['letters'][ch].get('before', {}).get('ink') for ch in alphabet))
    await p.press('Till dagens pass')
    c.has('those come first', await p.text('#bk-today'), 'Dagens pass', 'Nytt: o och a')
    c.has('and are counted', await p.text('#bk-today'), '0 av 29', '25 på väg')

    # Broken off on the first sheet nothing is judged.
    q = await c.page()
    await q.load({'who': 'Lo'})
    await q.press('Börja', '#bk-today button')
    await q.write('c', 0)
    await q.click('.bk-bar button')
    await home(q)
    c.has('and it is offered again', await q.text('#bk-today'), 'Först: Kollen')

    # Another letter than the one that was asked for: that is said of it where it is looked at, too.
    await q.press('Börja', '#bk-today button')
    await q.when('!!BK.inspect().stage')
    for k, ch in enumerate(await q.stage('p.cells.map(c => c.ch)')):
        await q.write('d' if ch == 'a' else ch, k)
    await q.press('Nästa')
    await q.when("BK.inspect().stage.pad.cells.every(c => !c.strokes.length)", 'the next sheet')
    c.ok('a d is no a', (await me(q))['letters']['a']['before']['way'], 'none')
    await q.click('.bk-bar button')
    await home(q)
    await q.press('Min handstil', '.bk-tabs button')
    for ch, kind in (('a', 'other'), ('c', 'good')):
        await q.click(f'.bk-alpha-tile[aria-label^="Lilla {ch}"]')
        await q.when("document.getElementById('bk-look').open")
        c.ok(f'looked at, {ch} is told of as it was judged', await q.ev("document.querySelector('#bk-look .bk-look-text').dataset.kind"), kind)
        await q.key('Escape')
        await q.when("!document.getElementById('bk-look').open")


@part
async def look_on(c):
    """The first look is kept sheet by sheet: one that is broken off goes on where it was, and shows all of it in the end."""
    p = await c.page()
    await p.load({'who': 'Kim'})
    chars = list(await p.js('BK_GLYPHS.SETS.small'))
    await p.press('Börja', '#bk-today button')

    async def sheet(on, back=''):
        await p.when(f"(s => s && s.pad && s.pad.cells.map(c => c.ch).join('') === {json.dumps(''.join(on))} && s.pad.cells.every(c => !c.strokes.length))(BK.inspect().stage)", f'the sheet {on}')
        for k, ch in enumerate(on):
            await p.write(ch, k, 'back' if ch in back else 'right')
    await sheet(chars[:10], back='a')
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells[0].ch === " + json.dumps(chars[10]))
    await p.write(chars[10], 0)
    await p.click('.bk-bar button')
    await home(p)
    c.has('there is a sheet to go on from', await p.text('#bk-today'), 'Fortsätt Kollen', 'Det är 19 bokstäver kvar.', 'Hoppa över resten')
    await p.reload()
    await p.press('Fortsätt', '#bk-today button')
    await sheet(chars[10:20])
    await p.press('Nästa')
    await sheet(chars[20:])
    await p.press('Klar')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('all of them are counted', await p.text('.bk-done-title'), '28 av 29')
    c.ok('and seen, those of the first sitting too', await p.js("[document.querySelectorAll('.bk-alpha-tile').length, [...document.querySelectorAll('.bk-alpha-tile.is-other')].map(e => e.getAttribute('aria-label'))]"), [29, ['Lilla a: en annan väg']])
    await p.press('Till dagens pass')
    c.has('and then the day begins', await p.text('#bk-today'), 'Dagens pass', 'Nytt: a')

    q = await c.page()
    await q.load({'who': 'Lo'})
    await q.ev("(all => { const w = all.writers[0], f = {}; for (const ch of 'coa') f[ch] = { ink: BK_GLYPHS.glyph(ch).strokes.map(r => r.points.map((q, i) => ({ x: q.x, y: q.y, t: i * 8, p: .5 }))), way: ch === 'a' ? 'other' : 'right', kind: '' }; BK_STORE.checked(w, f, BK_STORE.dayOf(), false); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await q.reload()
    await q.press('Hoppa över resten')
    c.has('what it had seen by then counts', await q.text('#bk-today'), 'Dagens pass', 'Nytt: a')


# ── A letter from the beginning to the end ───────────────────────────────────

# How much is seen of the letter beside the boxes: they stand to the right of it.
MODEL = "__painted('--bk-track', 'back', Math.min(...BK.inspect().stage.pad.cells.map(c => c.x)) - 4)"

# The words under the text that have been lit, in the order they were.
LIT = """(() => {
  const lit = window.__lit = []; let was = null;
  new MutationObserver(() => { const e = document.querySelector('#bk-rhythm .is-now'); if (e && e !== was) lit.push(e.textContent); was = e; })
    .observe(document.getElementById('bk-rhythm'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
})()"""


@part
async def lesson(c):
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    c.ok('a tile for every small letter', await p.count('.bk-tile'), 29)
    await p.ev(LIT)
    await p.click('.bk-tile[aria-label^="Lilla a,"]')
    c.ok('the exercise fills the window', await p.seen('#bk-stage') and not await p.seen('#bk-home') and not await p.seen('header'))
    c.ok('the pen shows it first', await p.js('__said.heads[0]'), 'Så skrivs lilla a')
    # Seen to its end it is the writer's turn by itself.
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'", 'the film to end')
    words = await p.js("[...document.querySelectorAll('#bk-rhythm li')].map(e => e.textContent)")
    c.ok('the movements in words', len(words) >= 2)
    c.ok('each lit while the pen makes it, one after another', await p.js('__lit'), words)

    # The wrong way, outside, lifted.
    a = await p.js("__pen('a', 0)")
    await p.stroke(a[0][::-1])
    c.has('begun at the wrong end', await p.say(), 'Börja vid den gröna pricken')
    c.ok('leaves no ink', await p.stage('p.cells[0].strokes.length'), 0)
    n = len(a[0])
    await p.stroke(a[0][:n // 6] + a[0][:n // 6][::-1] + [(a[0][0][0] + 8, a[0][0][1] + 60)])
    c.ok('turned back', (await p.say()).split(' | ')[0], lambda s: s in ('Åt andra hållet', 'Utanför spåret'))
    await p.stroke(a[0][:n // 5] + [(a[0][n // 5][0] - 200, a[0][n // 5][1])])
    c.has('outside the track', await p.say(), 'Utanför spåret')
    await p.stroke(a[0][:n // 2])
    c.has('lifted half way', await p.say(), 'Lyft inte pennan')
    await p.stroke(a[0][n // 2:])
    if len(a) > 1:
        for run in a[1:]:
            await p.stroke(run)
    await p.when("__said.heads.includes('Bra!')", 'the first round to be done')
    # A round with many faults is made once more on the same track, before the help goes.
    await p.when("document.getElementById('bk-say-head').textContent === 'En gång till på samma spår'", 'the same track again')
    await p.write('a')
    c.ok('two rounds more', await follow(p, 'a', 1), 2)
    c.ok('six boxes', await p.stage('p.cells.length'), 6)

    # The third is written backwards: it is shown, and written once more.
    await p.write('a', 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length && /Rätt väg|Precis|Snyggt|satt|Fint|sitter/.test(document.getElementById('bk-say-head').textContent)", 'praise')
    c.ok('the model stands beside the boxes', await p.when(MODEL), lambda n: n > 2000)
    await p.write('a', 1)
    await p.write('a', 2, 'back')
    await p.when("document.getElementById('bk-say').dataset.kind === 'other'", 'what was wrong')
    c.has('it says what', await p.say(), '|')
    c.ok('and it is about the way', len((await p.say()).split(' | ')[1]) > 15)
    await p.when('BK.inspect().stage.pad.cells[2].strokes.length === 0 && !BK.inspect().stage.pad.film', 'it to have been shown')
    await p.write('a', 2)
    await p.write('a', 3)
    # The last two are from memory: the model is covered.
    await p.when(f"BK.inspect().stage.pad.cells[3].strokes.length && {MODEL} === 0", 'the model to be covered')
    await p.write('a', 4)
    await p.when("BK.inspect().stage.pad.cells[4].strokes.length")
    c.ok('and stays so', await p.ev(MODEL), 0)
    await p.write('a', 5)
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")
    c.ok('no button stands in the way', await p.count('#bk-acts button'), 0)
    c.ok('whoever cannot point has buttons with names', await p.js("[...document.querySelectorAll('#bk-tools button')].map(b => b.getAttribute('aria-label'))"), [f'Nummer {i}' for i in range(1, 7)])
    await press_box(p, 4)
    await p.when("/Den tycker sidan också|Bra val/.test(document.getElementById('bk-say-head').textContent)", 'the choice to be taken')
    c.has('it is kept', await p.say(), 'Min handstil')
    c.ok('and that at once, with how it went', await p.js("(q => [q.level, q.good, !!q.best])(BK_STORE.load(localStorage).writers[0].letters.a)"), [1, 3, True])
    c.ok('a ring round the chosen one, and no other', await p.stage("p.cells.map(c => p.c.getImageData(Math.round((c.x + c.w / 2) * p.k), Math.round((c.y + 1.5) * p.k), 1, 1).data[3] > 200)"), [False] * 4 + [True, False])
    await p.press('Vidare')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('how it went', await p.text('#bk-done'), '3 av 4 rätt väg', 'Kommer tillbaka i morgon')
    await p.shot('lesson-done.png')
    w = await me(p)
    d = await today(p)
    c.ok('it is begun, and comes back tomorrow', (w['letters']['a']['level'], w['letters']['a']['due']), (1, d + 1))
    c.ok('the finest is kept', bool(w['letters']['a'].get('best', {}).get('ink')))
    c.ok('a day with the pen', w['days'], [d])
    c.ok('the site is back', await p.seen('header') or await p.seen('.bk-top'))
    label = await p.ev("[...document.querySelectorAll('#bk-done button')].map(b => b.textContent.trim()).find(t => t.startsWith('Nästa'))")
    c.ok('the next of the family is offered', label, 'Nästa: d')
    await p.press('Nästa: d')
    c.ok('and begins', await p.when("__said.heads.includes('Så skrivs lilla d')"))
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")
    c.ok('Escape leaves it', await p.seen('#bk-stage'), False)


@part
async def shown(c):
    """What the buttons of a lesson do: again, slowly, straight on to writing."""
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await held_film(p, 'k')
    await p.press('Långsamt')
    c.ok('the button stays down', await p.ev("[...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.includes('Långsamt')).getAttribute('aria-pressed')"), 'true')
    c.ok('and it goes on showing', await p.stage('!!p.film'))
    await p.ev('__hold(1000)')
    await p.press('Nu jag')
    c.has('one\'s own turn', await p.say(), 'Följ spåret')
    await p.ev('__go()')
    # Shown again in the second round: the pen put down in the middle of it goes on with that round, not from the first.
    await p.write('k')
    await p.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'")
    await p.spot('#bk-acts button', 0, 'Visa')
    await p.ev('__hold()')
    await p.press('Visa')
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)")
    x, y = (await p.js("__pen('k', 0)"))[0][0]
    await p.stroke([(x, y), (x, y + 2)])
    await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
    c.has('the same round goes on', await p.say(), 'Bra! En gång till')
    await p.ev('__go()')
    # Four faults: it is shown once more, slowly, without anybody asking.
    k, n = await p.js("__pen('k', 0)"), await p.js('__said.heads.length')
    for _ in range(4):
        await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
        await p.stroke(k[0][:len(k[0]) // 2] + [(k[0][0][0] + 160, k[0][0][1] + 30)])
    await p.when(f"__said.heads.slice({n}).some(t => t.startsWith('Så skrivs'))", 'it to be shown again after four faults')
    # Putting the pen down stops the film.
    await p.stroke(k[0][:2])
    await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
    c.ok('the pen stops the film', (await p.say()).split(' | ')[0], lambda s: s != 'Så skrivs k')
    await p.press('Skriv själv')
    await p.when("document.getElementById('bk-say-head').textContent === 'Skriv k själv'")
    # Rubbing out, and a stroke taken back while the letter is not finished.
    await p.stroke((await p.js("__pen('k', 0)"))[0])
    await p.press('Sudda')
    c.ok('a stroke is rubbed out', await p.stage('p.cells[0].strokes.length'), 0)
    # Something else than the letter costs nothing and is taken away.
    await p.write('o', 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length === 0 && document.getElementById('bk-say').dataset.kind === 'other'", 'the o to be taken away')
    c.has('it says what it looks like', await p.say(), 'o')
    c.ok('it is not held against anybody', (await me(p))['letters'].get('k'), None)

    # The fourth fault, and "Skriv själv" before the pen has begun to show it: it is not shown over the boxes.
    await p.key('Escape')
    await home(p)
    await p.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(p)
    await p.spot('#bk-acts button', 0, 'Skriv själv')
    await p.ev('__hold()')
    l = (await p.js("__pen('l', 0)"))[0]
    for _ in range(4):
        await p.stroke(l[:len(l) // 2] + [(l[0][0] - 160, l[len(l) // 2][1])])
    await p.press('Skriv själv')
    await p.when("BK.inspect().stage.pad.cells.length === 6", 'the six boxes')
    said = await p.say()
    await p.ev('__hold(3000)')
    await p.ev('__go()')
    await p.ev('new Promise(r => requestAnimationFrame(() => setTimeout(r, 200)))')
    c.ok('on to writing at the fourth fault: the boxes and what is said of them stay', [await p.say(), await p.js("[...document.querySelectorAll('#bk-acts button')].map(b => b.textContent.trim())")], [said, ['Sudda']])


@part
async def rubbed(c):
    """A stroke too many in the last box. Rubbed out, it leaves a whole letter, and that is taken as finished: there is no other box to go on to."""
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(p)
    await p.press('Skriv själv')
    await p.when("BK.inspect().stage.pad.cells.length === 6")
    for k in range(5):
        await p.write('l', k)
        await p.when(f"BK.inspect().stage.pad.cells[{k}].strokes.length")
    await p.spot('#bk-acts button', 0, 'Sudda')
    await p.ev('__hold()')
    await p.write('l', 5)
    x, y = await p.stage('(b => [b.left + p.cells[5].x + p.cells[5].w * .8, b.top + p.cells[5].y + p.cells[5].h * .5])(p.front.getBoundingClientRect())')
    await p.stroke([(x, y), (x + 6, y + 14), (x + 8, y + 24)])
    c.ok('the letter, and a stroke that does not belong to it', await p.stage('p.cells[5].strokes.length'), 2)
    await p.press('Sudda')
    c.ok('the letter is left', await p.stage('p.cells[5].strokes.length'), 1)
    await p.ev('__go()')
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'", 'the last letter to be looked at')


# A press at a place in the window, down and up, as the browser counts it: detail is 2 for the second of two quick ones.
# Made in the page, so that however busy the computer is nothing comes in between. Gives what the button says that got it.
PRESS = """((x, y, detail) => { const b = document.elementFromPoint(x, y).closest('button'), at = { bubbles: true, cancelable: true, clientX: x, clientY: y }; b.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse' })); b.dispatchEvent(new MouseEvent('click', { ...at, detail })); return b.textContent; })"""


@part
async def taps(c):
    """Where a button has come in another's place, a press that was meant for the first one presses nothing."""
    p = await c.page()
    await writer(p, own=['kaffe'])

    async def at_change(x, y):
        """Presses there as soon as the heading is another. Gives what the button said."""
        await p.ev(f"new MutationObserver((_, o) => {{ o.disconnect(); window.__hit = {PRESS}({x}, {y}, 1); }}).observe(document.getElementById('bk-say-head'), {{ subtree: true, childList: true, characterData: true }}); window.__hit = ''")

    await p.press('Bokstäver', '.bk-tabs button')
    for what, second in (('two quick taps', 2), ('two taps a little apart', 1)):
        await held_film(p, 'm')
        x, y = json.loads(await p.spot('#bk-acts button', 0, 'Nu jag'))
        c.ok(f'{what}: another button is there for the second', await p.js(f'[1, {second}].map(n => {PRESS}({x}, {y}, n))'), ['Nu jag', 'Skriv själv'])
        c.has(f'{what}: it is not pressed', await p.say(), 'Följ spåret')
        await p.ev('__go()')
        await p.press('Skriv själv')
        await p.when("document.getElementById('bk-say-head').textContent === 'Skriv m själv'", 'a press that is meant')
        await p.key('Escape')
        await p.when("!document.getElementById('bk-home').hidden")

    # The film comes to its end just as somebody wants to stop it.
    await held_film(p, 'm')
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Nu jag'))
    await at_change(x, y)
    await p.ev('__go()')
    c.ok('the button is another when the film is over', await p.when('__hit'), 'Skriv själv')
    c.has('it is not pressed either', await p.say(), 'Följ spåret')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")

    # Ångra as fast as one likes: it stays the same button.
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    runs = await p.js("__pens('kaffe', 0)")
    for run in runs[:4]:
        await p.stroke(run)
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Ångra'))
    await p.ev("new Promise(ok => setTimeout(ok, 500))")        # by the page's clock: the sheet is no longer new
    await p.ev(f'[1, 2, 3].map(n => {PRESS}({x}, {y}, n))')
    c.ok('three quick presses take back three strokes', await p.stage('p.cells[0].strokes.length'), 1)

    # The word is read by itself just as somebody has reached for Klar.
    for run in runs[1:-1]:
        await p.stroke(run)
    await p.ev('__hold()')
    await p.stroke(runs[-1])
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Klar'))
    await at_change(x, y)
    await p.ev('__go()')
    c.ok('another button is there', await p.when('__hit'), 'Nästa')
    c.ok('the result stays', await p.count('.bk-meter') >= 3 and await p.stage("p.cells[0].strokes.length"), len(runs))
    await p.press('Nästa')
    await p.when("!document.querySelectorAll('#bk-strip .bk-meter').length || document.getElementById('bk-strip').hidden", 'the next one')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")

    # A sheet that is turned is turned once.
    q = await c.page()
    await q.load({'who': 'Lo'})
    await q.press('Börja', '#bk-today button')
    chars = list(await q.js('BK_GLYPHS.SETS.small'))
    for at, second in ((10, 2), (20, 1)):
        x, y = json.loads(await q.spot('#bk-acts button', 0, 'Nästa'))
        await q.ev(f'[1, {second}].map(n => {PRESS}({x}, {y}, n))')
        c.ok('one sheet at a time', await q.stage('p.cells.map(c => c.ch)'), chars[at:at + 10])
    for k in range(3):
        await q.write_asked(k)
    x, y = json.loads(await q.spot('#bk-acts button', 0, 'Ångra'))
    await q.ev("new Promise(ok => setTimeout(ok, 500))")
    await q.ev(f'[1, 2, 3].map(n => {PRESS}({x}, {y}, n))')
    c.ok('Ångra there as well, as fast as one likes', await q.stage('p.cells.every(c => !c.strokes.length)'))


@part
async def marks(c):
    """Dots, rings and bars that are forgotten can still be put there."""
    p = await c.page()
    await writer(p)
    # When the pen was lifted, and when it was said that something is missing, on the page's clock.
    await p.ev("""(() => {
      window.__when = {}; addEventListener('pointerup', () => { __when.up = performance.now(); }, true);
      new MutationObserver(() => { if (document.getElementById('bk-say').dataset.kind === 'other') __when.said = performance.now(); }).observe(document.getElementById('bk-say'), { attributes: true });
    })()""")
    await p.press('Bokstäver', '.bk-tabs button')
    for ch, what in (('i', 'rick'), ('å', 'ing'), ('t', 'värstreck')):
        await p.click(f'.bk-tile[aria-label^="Lilla {ch},"]')
        await skip_film(p)
        await p.press('Skriv själv')
        await p.when(f"document.getElementById('bk-say-head').textContent === 'Skriv {ch} själv'")
        runs = await p.js(f"__pen('{ch}', 0)")
        c.ok(f'{ch} is written in more than one stroke', len(runs) > 1)
        await p.stroke(runs[0])
        for run in runs[1:-1] if ch != 'å' else runs[1:-1]:
            await p.stroke(run)
        await p.when("document.getElementById('bk-say').dataset.kind === 'other'", f'what is missing of {ch}')
        c.has(f'{ch}: it says what is missing', await p.say(), what)
        c.ok(f'{ch}: but not until there has been time to put it there', await p.js('__when.said - __when.up'), lambda ms: ms > (700 if ch == 't' else 2000))
        c.ok(f'{ch}: what is written stays', await p.stage('p.cells[0].strokes.length'), len(runs) - 1)
        await p.stroke(runs[-1])
        await p.when("document.getElementById('bk-say').dataset.kind === 'good'", f'{ch} to be whole')
        await p.key('Escape')
        await p.when("!document.getElementById('bk-home').hidden")


# ── The day's practice ───────────────────────────────────────────────────────

@part
async def day(c):
    p = await c.page()
    d = await writer(p, letters={**known('co', 2, 0), **known('a', 2, 9)}, days=1)
    c.has('the plan', await p.text('#bk-today'), 'Nytt: d och g', 'Repetera: o och c', 'minuter')
    await p.press('Börja', '#bk-today button')
    c.has('first what is to come back', await p.say(), 'Minns handen vägen?')
    asked = await p.stage('p.cells.map(c => c.ch)')
    c.ok('and never the same twice running', all(a != b for a, b in zip(asked, asked[1:])))
    c.ok('three times each', sorted(asked), list('cccooo'))
    for k in range(6):
        await p.write_asked(k)
    for ch in 'dg':
        await p.when(f"document.getElementById('bk-title').textContent === 'Lilla {ch}'", f'the lesson of {ch}')
        await teach(p, ch)
    await p.when("document.getElementById('bk-say-head').textContent === 'Och ett ord'", 'the word')
    word = await p.stage('p.cells[0].text')
    c.ok('a word with a letter of today in it', any(ch in word for ch in 'dgoc'), True)
    await p.write_word(word)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the row to be read')
    await p.press('Klar')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('done for the day', await p.text('#bk-done'), 'Klart för i dag!', 'Nytt bläck: Granskog')
    await p.shot('day-done.png')
    w = await me(p)
    c.ok('the old ones moved on', [w['letters'][ch]['level'] for ch in 'co'], [3, 3])
    c.ok('the new are begun', [w['letters'][ch]['level'] for ch in 'dg'], [1, 1])
    c.ok('the word is counted', w['words'], len(word))
    c.ok('two days', w['days'], [d - 1, d])
    await p.press('Byt till det')
    c.ok('the ink is changed', (await me(p))['ink'], 'gron')
    await p.press('Till startsidan')
    c.has('more can be done, but need not', await p.text('#bk-today'), '2 av 29', '2 dagar med pennan')


@part
async def day_on(c):
    """A pass that is left in the middle goes on where it was, to its end; and a letter that is due waits for nobody but the day."""
    p = await c.page()
    await writer(p, letters=known('co', 2, 0), days=1, dose='lite')
    c.has('a short one', await p.text('#bk-today'), 'Dagens pass', 'Nytt: a.')
    await p.press('Börja', '#bk-today button')
    asked = [await p.write_asked(k) for k in range(5)]
    whole, left = asked[0], asked[1]
    await p.when(f"BK_STORE.load(localStorage).writers[0].letters.{whole}.level === 3", f'{whole} to be done')
    await p.click('.bk-bar button')
    await home(p)
    c.has('what is done and what is left', await p.text('#bk-today'), 'Fortsätt passet', f'Klart: {whole}.', f'Kvar: a, {left} och ett ord.')
    await p.shot('pass-broken-off.png')
    await p.reload()
    await p.press('Fortsätt', '#bk-today button')
    c.ok('only what is left is asked for', await p.stage('p.cells.map(c => c.ch)'), [left] * 3)
    for k in range(3):
        await p.write_asked(k)
    await p.when("document.getElementById('bk-title').textContent === 'Lilla a'", 'the lesson of a')
    await teach(p, 'a')
    await p.when("document.getElementById('bk-say-head').textContent === 'Och ett ord'", 'the word')
    # Left at the very last, the word is what is left.
    await p.click('.bk-bar button')
    await home(p)
    c.has('nothing but the word', await p.text('#bk-today'), 'Kvar: ett ord.')
    await p.press('Fortsätt', '#bk-today button')
    word = await p.stage('p.cells[0].text')
    await p.write_word(word)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the row to be read')
    await p.press('Klar')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('to its end', await p.text('#bk-done'), 'Klart för i dag!')
    await p.press('Till startsidan')
    c.has('done for the day, and more to be had', await p.text('#bk-today'), 'Klart för i dag', 'Du har övat på', 'En runda till')
    c.ok('with the letters as they were written', await p.count('.bk-hero-own svg'), 3)
    await p.shot('day-over.png')
    await p.reload()
    c.has('also when the page is opened again', await p.text('#bk-today'), 'Klart för i dag')
    await p.ev("(now => { const real = Date, jump = 86400000; Date = class extends real { constructor(...a) { if (a.length) super(...a); else super(real.now() + jump); } static now() { return real.now() + jump; } }; })()")
    await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
    await p.when("document.getElementById('bk-today').textContent.includes('Dagens pass')", 'the new day')
    c.has('tomorrow is another', await p.text('#bk-today'), 'Repetera: a')


@part
async def picking(c):
    """Several letters picked out, to be practised together or printed."""
    p = await c.page()
    await writer(p, letters=known('co', 2, 5), days=1)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.press('Välj flera')
    c.ok('nothing can be done with none', await p.js("[...document.querySelectorAll('.bk-picking button')].map(b => [b.textContent.trim(), b.disabled])"), [['Öva', True], ['Skriv ut', True], ['Avbryt', False]])
    for ch in 'oce':
        await p.click(f'.bk-tile[aria-label^="Lilla {ch},"]')
    c.has('in the order they are taught', await p.text('.bk-picking'), 'Valda: c, o och e')
    await p.click('.bk-tile[aria-label^="Lilla e,"]')
    c.ok('one can be let go', await p.js("[...document.querySelectorAll('.bk-tile[aria-pressed=true]')].map(e => e.getAttribute('aria-label')[6])"), ['c', 'o'])
    await p.press('Skriv ut', '.bk-picking button')
    c.ok('they are the ones to print', await p.js("[document.querySelector('.bk-kind input:checked').value, document.getElementById('bk-print-pick').value]"), ['own', 'co'])
    await p.key('Escape')
    await p.press('Öva', '.bk-picking button')
    c.ok('and to practise, in no order', sorted(await p.stage('p.cells.map(c => c.ch)')), list('cccooo'))
    for k in range(6):
        await p.write_asked(k)
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('how it went', await p.text('#bk-done'), 'Klart!', '3 av 3 rätt väg')
    await p.press('Till startsidan')
    await p.press('Bokstäver', '.bk-tabs button')
    c.ok('nothing is picked out any more', await p.count('.bk-picking'), 0)
    await p.press('Välj flera')
    await p.click('.bk-tile[aria-label^="Lilla c,"]')
    await p.press('Avbryt', '.bk-picking button')
    await p.click('.bk-tile[aria-label^="Lilla c,"]')
    c.ok('a tile is the letter again', await p.when("__said.heads.includes('Så skrivs lilla c')"))


# ── Words ────────────────────────────────────────────────────────────────────

@part
async def word(c):
    p = await c.page()
    await writer(p, letters=known('hundkaty', 2), own=['hund'], size='stor')
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    c.ok('one\'s own words are there', await p.ev("document.getElementById('bk-own-field').value"), 'hund')
    await p.ev("(f => { f.value = 'hund!\\n«katt»\\npå taket\\n   \\n???\\nHÉ\\nsol, måne;Ja, det är sant.'; })(document.getElementById('bk-own-field'))")
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    c.ok('lines without letters are left out, words with commas between them are parted, and a sentence is not', (await me(p))['own'], ['hund!', '«katt»', 'på taket', 'HÉ', 'sol', 'måne', 'Ja, det är sant.'])
    c.ok('signs are left out of what is written', await p.stage('p.cells[0].text'), 'hund')
    c.ok('no field is on the page while there is something to write on', await p.js("[...document.querySelectorAll('input, textarea')].filter(e => e.getClientRects().length).length"), 0)

    await p.press('Klar')
    c.has('nothing written yet', await p.say(), 'Alla bokstäver är inte med än')
    await p.write_word('hund')
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read by itself')
    c.has('all went the right way', await p.say(), 'Alla gick rätt väg')
    c.ok('the letters are kept at once', await p.js('BK_STORE.load(localStorage).writers[0].words'), 4)
    c.ok('the measures of a row', await p.js("[...document.querySelectorAll('.bk-meter > span')].map(e => e.textContent)"), lambda t: set(t) <= {'På linjen', 'Lika höga', 'Samma lutning', 'Jämna mellanrum', 'Fart'} and len(t) >= 3)
    c.ok('written as the model they are full', await p.js("[...document.querySelectorAll('.bk-meter[data-n]')].every(e => e.dataset.n === '3')"))

    # Once more beneath, with one letter another way.
    first = await p.stage('p.cells.findIndex(c => !c.shut)')
    await p.press('En gång till')
    c.ok('there is room beneath', await p.stage('p.cells.findIndex(c => !c.shut)'), lambda k: k != first)
    k = await p.stage('p.cells.findIndex(c => !c.shut)')
    c.ok('the first one stays', await p.stage('p.cells[0].strokes.length') > 0)
    await p.write_word('hund', k, {1: 'back'})
    await p.when("document.querySelectorAll('.bk-meter').length", 'the second to be read')
    c.has('one of them did not', await p.say(), '3 av 4 gick rätt väg', 'Lilla u')
    await p.shot('word.png')
    w = await me(p)
    c.ok('it was not as well learned as it seemed', w['letters']['u']['level'], 1)
    # Pointing at a letter shows it.
    x, y = await p.stage(f"(b => {{ const f = p.cells[{k}].f, i = BK_DRAW.set('hund', {{ style: s.style }}).items[0]; return [b.left + f.left + (i.x + 6 + 20) * f.unit, b.top + f.base - 30 * f.unit]; }})(p.front.getBoundingClientRect())")
    await p.ev('__hold()')
    await p.stroke([(x, y), (x + 1, y)])
    await p.when("document.getElementById('bk-say-head').textContent.startsWith('Lilla h: rätt väg')", 'the h to be shown')
    # Once more while it is shown: its ink is pale for as long as the pen goes over it, and then no longer.
    pale = 'p.cells.flatMap(c => c.strokes).filter(r => r.alpha !== undefined).length'
    await p.stroke([(x, y), (x + 1, y)])
    await p.when('!!BK.inspect().stage.pad.film')
    c.ok('pointed at twice it is pale while it is shown', await p.stage(pale), lambda n: n > 0)
    await p.ev('__go()')
    await p.when('!BK.inspect().stage.pad.film')
    c.ok('and then as it was', await p.stage(pale), 0)

    # The next, in invisible ink. One after another, and then round again.
    c.ok('each of one\'s own words has its turn', await p.js("((me, was) => Array.from({ length: 7 }, () => { const t = BK_PLAY.own(me, was); was.push(t); return t; }))({ own: ['en ko', 'bil', '!?', 'Bil', 'hus', 'bil.'] }, [])"), ['en ko', 'bil', 'Bil', 'hus', 'bil.', 'en ko', 'bil'])
    await p.when('!BK.inspect().stage.pad.film')
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells[0].text === 'katt'")
    await p.click('#bk-tools button')
    c.has('the ink is said not to be seen', await p.say(), 'osynligt')
    seen = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; })(BK.inspect().stage.pad.front)"
    runs = await p.js("__pens('katt', 0)")
    for run in runs[:-1]:
        await p.stroke(run)
    c.ok('nor is it, though it is there', (await p.ev(seen), await p.stage('p.cells[0].strokes.length')), (0, len(runs) - 1))
    await p.stroke(runs[-1])
    await p.when("document.querySelectorAll('.bk-meter').length", 'katt to be read')
    c.ok('and is seen afterwards', await p.ev(seen), lambda n: n > 1000)

    # Up and down over the line, and every other letter small: fewer dots, and one word about it.
    await p.press('En gång till')
    k = await p.stage('p.cells.findIndex(c => !c.shut)')
    await p.click('#bk-tools button')
    await p.write_word('katt', k, {0: {'dy': -18}, 1: {'dy': 19, 'size': .8}, 2: {'dy': -17}, 3: {'dy': 18, 'size': .8}})
    await p.when("document.querySelectorAll('.bk-meter').length", 'the uneven row to be read')
    dots = await p.js("Object.fromEntries([...document.querySelectorAll('.bk-meter[data-n]')].map(e => [e.querySelector('span').textContent, +e.dataset.n]))")
    c.ok('a row that is not even has fewer dots', (dots.get('På linjen'), dots.get('Lika höga')), lambda t: None not in t and max(t) < 3)
    c.ok('the number is told as well', await p.js("[...document.querySelectorAll('.bk-meter[data-n]')].every(e => e.getAttribute('aria-label').endsWith(`: ${e.dataset.n} av 3`))"))
    c.ok('as many are filled as are said', await p.js("(e => [1, 2, 3].map(n => { e.dataset.n = n; const c = [...e.querySelectorAll('i')].map(i => getComputedStyle(i).backgroundColor); return c.filter(q => q === c[0]).length; }))(document.querySelector('.bk-meter[data-n]'))"), [1, 2, 3])
    c.has('and it says what to think of', await p.say(), 'Alla gick rätt väg', 'linjen')

    # Letters that hang together cannot be told apart.
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells[0].text === 'på taket'")
    runs = await p.js("__pens('på taket', 0)")
    await p.stroke([q for run in runs for q in run])
    await p.press('Klar')
    c.has('it asks for the pen to be lifted', await p.say(), 'Lyft pennan mellan bokstäverna')
    await p.press('Sudda')
    c.ok('rubbed out, it is not said of the empty paper', [await p.stage('p.cells.filter(c => c.strokes.length).length'), 'Lyft pennan' in await p.say(), 'Klar när du är färdig' in await p.say()], [0, False, True])


# Every row lies on the paper, over what is said at its lower edge, with all that is written on it.
ON_PAPER = """(p => p.cells.every(c => c.y >= 0 && c.y + c.h <= p.h - BK_PLAY.under(p.w) + 1 && c.strokes.every(r => r.pts.every(q => { const x = c.f.left + q.x * c.f.unit; return x >= 0 && x <= p.w; }))))(BK.inspect().stage.pad)"""


@part
async def sentence(c):
    """A sentence is parted between its words, on a phone too, and is as large as was asked for."""
    p = await c.page(*PHONE)
    await writer(p, letters=known('e'), own=['vi cyklar hem i regnet'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    rows = await p.js("BK.inspect().stage.pad.cells.map(c => c.text)")
    c.ok('several rows', len(rows) > 1)
    c.ok('and all the words', ' '.join(rows), 'vi cyklar hem i regnet')
    for k, t in enumerate(rows):
        await p.write_word(t, k)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the rows to be read')
    c.has('all of it', await p.say(), 'Alla gick rätt väg')
    c.ok('letters that are not practised are not held against anybody', (await me(p))['letters'].get('v'), None)
    # The longest there are, on the smallest phone: smaller, rather than with a row below the edge of the paper.
    for text in ('farmor bakar bullar och morfar lagar den gamla cykeln i dag', 'flygande bäckasiner söka hwila på mjuka tuvor'):
        q = await c.page(*SMALL)
        await own_word(q, text)
        c.ok(f'{text}: all of it on the paper', await q.ev(ON_PAPER))
    for k, row in enumerate(await q.stage('p.cells.map(c => c.text)')):
        await q.write_word(row, k)
    await q.when("document.querySelectorAll('.bk-meter').length", 'the long one to be read')
    c.has('and it can be finished', await q.say(), 'Alla gick rätt väg')
    await q.shot('sentence-small.png')
    sizes = {}
    for name in ('Stor', 'Mellan', 'Liten'):
        q = await c.page(*PAD)
        await writer(q, own=['ko'])
        await q.press('Skriv', '.bk-tabs button')
        await q.press(name)
        await q.press('Egna ord')
        await q.press('Börja skriva')
        await q.when("!!BK.inspect().stage")
        sizes[name] = await q.stage('p.cells[0].f.unit')
    c.ok('three sizes', sizes['Stor'] > sizes['Mellan'] > sizes['Liten'])


@part
async def waits(c):
    """A word is read by itself when all of it is there. Somebody may be on the way back to it with the bar of a t, a dot or a full stop."""
    p = await c.page()
    await writer(p, letters=known('tik', 3), own=['titt', 'En sol, en måne.'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    was, runs = await p.say(), await p.js("__pens('titt', 0)")
    for run in runs[:-1]:
        await p.stroke(run)
    await p.ev('new Promise(ok => setTimeout(ok, 6000))')       # by the page's clock: three times as long as it waits when the word is whole
    c.ok('without the bar of the last t nothing is said', [await p.say(), await p.count('.bk-meter')], [was, 0])
    await p.stroke(runs[-1])
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read')
    c.has('with it all is well', await p.say(), 'Alla gick rätt väg')

    # Asked to, it reads what there is: a letter without its bar can still be read, and is told of.
    await p.press('En gång till')
    k = await p.stage('p.cells.findIndex(c => !c.shut)')
    for run in (await p.js(f"__pens('titt', {k})"))[:-1]:
        await p.stroke(run)
    await p.press('Klar')
    c.has('asked, it says what is missing', await p.say(), 'Lilla t')

    # Full stops and commas are not judged for their way, but looked for.
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells.filter(c => !c.shut).map(c => c.text).join(' ') === 'En sol, en måne.'")
    rows = await p.stage('p.cells.filter(c => !c.shut).map(c => [p.cells.indexOf(c), c.text])')

    async def write(signs):
        for at, t in rows:
            for item, run in await p.js(f"(line => line.items.flatMap(i => __pen(i.char, {at}, 'right', {{ dx: i.x + 6 }}).map(r => [i.char, r])))(BK_DRAW.set({json.dumps(t)}, {{ style: BK.inspect().stage.style }}))"):
                if signs or item not in '.,':
                    await p.stroke(run)
    await write(False)
    await p.ev('new Promise(ok => setTimeout(ok, 6000))')
    c.ok('without them it is not finished', await p.count('.bk-meter'), 0)
    await p.press('Klar')
    c.has('what is missing', await p.say(), 'Alla gick rätt väg', 'Titta efter komma och punkt')
    await p.press('En gång till')
    rows = await p.stage('p.cells.filter(c => !c.shut).map(c => [p.cells.indexOf(c), c.text])')
    await write(True)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the sentence to be read by itself')
    c.has('with them', await p.say(), 'Alla gick rätt väg')
    c.lacks('and nothing is missed', await p.say(), 'komma')


@part
async def own_words(c):
    """What has been typed is kept however the box is shut."""
    p = await c.page()
    await writer(p, own=['hund'])
    await p.press('Skriv', '.bk-tabs button')
    stored = 'BK_STORE.load(localStorage).writers[0].own'
    # (a box is shut a moment before the page is told of it)
    await p.ev("window.__shut = 0; document.getElementById('bk-own').addEventListener('close', () => { __shut++; }); 1")
    for n, (how, word) in enumerate((('the cross', 'katt'), ('Esc', 'häst'), ('Spara', 'gris'), ('a press beside it', 'höna'))):
        await p.press('Egna ord')
        await p.when("document.getElementById('bk-own').open")
        c.ok(f'before {how}: what there is stands there', await p.ev("document.getElementById('bk-own-field').value"), '\n'.join(await p.js(stored)))
        await p.ev(f"document.getElementById('bk-own-field').value += '\\n{word}'")
        if how == 'the cross':
            await p.click('#bk-own [aria-label="Stäng"]')
        elif how == 'Esc':
            await p.key('Escape')
        elif how == 'Spara':
            await p.press('Spara', '#bk-own button')
        else:
            await p.ev("(d => d.dispatchEvent(new MouseEvent('click', { bubbles: true })))(document.getElementById('bk-own'))")
        await p.when(f'__shut === {n + 1}', 'the box to be shut')
        c.ok(f'{how}: it is kept', (await p.js(stored))[-1], word)
    text = await p.ev('localStorage.getItem(BK_STORE.KEY)')
    await p.press('Egna ord')
    await p.key('Escape')
    await p.when('__shut === 5', 'the box to be shut')
    c.ok('looked at and nothing more, nothing is another', await p.ev('localStorage.getItem(BK_STORE.KEY)'), text)

    # Something in the field is marked with a mouse that is let go beside the box: that is no press beside it.
    await p.press('Egna ord')
    await p.when("document.getElementById('bk-own').open")
    x, y = await p.js("(r => [r.left + 60, r.top + 20])(document.getElementById('bk-own-field').getBoundingClientRect())")
    await p.stroke([(x, y), (x - 70, y), (8, y)], 'mouse')
    c.ok('the box stays when a text in it is marked', await p.ev("document.getElementById('bk-own').open"))
    await p.stroke([(8, y), (9, y)], 'mouse')
    await p.when('__shut === 6', 'a press beside the box to shut it')


@part
async def same(c):
    """The same sentence, now and then: what it was like is kept, and shown beside the first time."""
    p = await c.page()
    await writer(p, letters=known('jag', 3, 9), days=3)
    c.has('it is asked for every other week', await p.text('#bk-today'), 'Samma mening', 'Skriv en mening nu')

    async def write(how=None):
        await p.press('Skriv meningen')
        await p.when('!!BK.inspect().stage')
        for k, t in enumerate(await p.stage('p.cells.map(c => c.text)')):
            await p.write_word(t, k, how if k == 0 else None)
        await p.when("document.querySelectorAll('.bk-meter').length", 'the sentence to be read')
        said = await p.say()
        await p.press('Klar')
        await p.when("!document.getElementById('bk-done').hidden")
        return said
    c.has('it is judged as any row', await write({1: 'back'}), '39 av 40', 'Lilla a')
    c.has('the first time', await p.text('#bk-done'), 'Nu finns det något att jämföra med', 'om två veckor', '39 av 40')
    got = (await me(p))['same']
    c.ok('what it was like is kept, with its ink', [len(got), got[0]['right'], got[0]['all'], len(got[0]['even']), len(got[0]['page']) > 0], [1, 39, 40, 4, True])
    await p.press('Till startsidan')
    c.lacks('and it is not asked for again', await p.text('#bk-today'), 'Skriv meningen')

    await p.ev("(all => { const w = all.writers[0]; w.same[0].day -= 14; w.days = w.days.map(d => d - 14); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    c.has('two weeks later it is', await p.text('#bk-today'), 'Det är dags att skriva den igen')
    await write()
    c.has('then and now', await p.text('#bk-done'), 'Då och nu', 'Första gången', 'Senast', '39 av 40', '40 av 40')
    c.ok('both as they were written, in the same size', await p.js("(all => [all.length, new Set(all.map(e => e.viewBox.baseVal.width)).size])([...document.querySelectorAll('#bk-done .bk-thenpage svg')])"), [2, 1])
    await p.shot('same-done.png')
    await p.press('Till startsidan')
    await p.press('Min handstil', '.bk-tabs button')
    c.has('and among one\'s own handwriting', await p.text('#bk-mine'), 'Samma mening', 'Första gången', 'Skriv den nu')


@part
async def blank(c):
    """A blank paper stays as it was left, until a new one is taken; and that can be undone."""
    p = await c.page()
    d = await writer(p)
    count = 'p.cells[0].strokes.length'

    async def begin():
        await p.press('Skriv', '.bk-tabs button')
        await p.click('.bk-game', 3)
        await p.when('!!BK.inspect().stage')

    async def put(text):
        for run in await p.js(f'__pens({json.dumps(text)}, 0)'):
            await p.stroke(run)
    await begin()
    acts = "[...document.querySelectorAll('#bk-acts button')].map(b => [b.textContent.trim(), b.disabled])"
    c.ok('nothing to undo, to take away or to save on an empty one', await p.js(acts), [['Ångra', True], ['Nytt papper', True], ['Spara som bild', True], ['Klar', False]])
    await put('hej')
    n = await p.stage(count)
    c.ok('now there is', await p.js(acts), [['Ångra', False], ['Nytt papper', False], ['Spara som bild', False], ['Klar', False]])
    await put('du')
    c.ok('a few strokes make it a day with the pen', (await me(p))['days'], [d])
    n = await p.stage(count)
    await p.press('Spara som bild')
    await p.when('__said.shared.length + __said.saved.length')
    c.has('it can be had as a picture', json.dumps(await p.js('__said')), 'mitt-papper.png')
    # Left by the cross before the page has had the time to put down the last of it, and the page opened anew.
    await p.spot('.bk-bar button')
    await p.ev('__hold()')
    await put('i')
    n = await p.stage(count)
    await p.click('.bk-bar button')
    await p.ev('__go()')
    await home(p)
    await p.reload()
    await begin()
    c.ok('it is there again', await p.stage(count), n)
    await p.press('Ångra')
    c.ok('the last stroke is still the last', await p.stage(count), n - 1)
    await p.spot('#bk-acts button', 0, 'Nytt papper')
    await p.ev('__hold()')      # so that the line, and its button, is there for as long as it takes
    await p.press('Nytt papper')
    c.ok('a new one', await p.stage(count), 0)
    await put('i')
    await p.ev('__hold(1000)')
    await p.press('Ångra', '#bk-toast button')
    await p.ev('__go()')
    c.ok('taken back, with what was written meanwhile', await p.stage(count), n - 1 + 2)
    runs = 'p.cells[0].strokes.map(s => s.pts.length)'
    was = await p.stage(runs)
    await p.press('Ångra')
    c.ok('of all that, the last stroke is the one that was written last', await p.stage(runs), was[:-1])
    await p.press('Nytt papper')
    await p.press('Klar')
    await home(p)
    await begin()
    c.ok('a new one stays new', await p.stage(count), 0)
    await put('hej')
    n = await p.stage(count)

    # A new one is taken and written on, the paper is left, and only then it is undone: both are there.
    await p.spot('#bk-acts button', 0, 'Nytt papper')
    await p.ev('__hold()')
    await p.press('Nytt papper')
    await put('i')
    await p.ev('__hold(1000)')
    await p.press('Klar')
    await home(p)
    await p.ev('__hold(1000)')
    await p.press('Ångra', '#bk-toast button')
    await begin()
    c.ok('undone when the paper has been left, all of it is there', await p.stage(count), n + 2)
    # The same when it has been taken out again.
    await p.ev('__hold(1000)')
    await p.press('Nytt papper')
    await p.ev('__hold(1000)')
    await p.press('Klar')
    await home(p)
    await p.ev('__hold(1000)')
    await begin()
    await put('i')
    await p.ev('__hold(1000)')
    await p.press('Ångra', '#bk-toast button')
    c.ok('and when it has been taken out again', await p.stage(count), n + 4)
    await p.ev('__go()')
    await p.press('Klar')
    await home(p)
    n += 4

    # Somebody else has a paper of their own.
    await p.ev("(all => { all.writers.push(BK_STORE.writer('Lo')); all.now = all.writers[1].id; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    await begin()
    c.ok('nobody sees another\'s', await p.stage(count), 0)
    await put('du')
    await p.press('Klar')
    await home(p)
    await p.click('#bk-who')
    await p.click('#bk-writers li button', 0)
    await p.when("document.getElementById('bk-who').textContent.includes('Kim')")
    await begin()
    c.ok('and nobody\'s is gone because another has written', await p.stage(count), n)


# ── Riddles, and the minute ──────────────────────────────────────────────────

@part
async def riddle(c):
    p = await c.page()
    d = await writer(p, letters=known('abcdefghijklmnopqrstuvwxyzåäö', 3))
    await p.press('Skriv', '.bk-tabs button')
    await p.click('.bk-game', 1)
    await p.when("!!BK.inspect().stage")
    said = await p.say()
    r = await p.js(f"BK_WORDS.RIDDLES.find(r => r.ask === document.getElementById('bk-say-head').textContent)")
    c.has('how long the answer is', said, f"{len(r['answer'])} bokstäver")
    c.ok('a box for each', await p.stage('p.cells.length'), len(r['answer']))
    wrong = next(ch for ch in 'oxlm' if ch != r['answer'][0])
    await p.write(wrong, 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length === 0", 'the wrong letter to go')
    c.has('not that one', await p.say(), 'Inte den bokstaven')
    await p.press('Ledtråd')
    c.has('a hint', await p.say(), r['hint'])
    await p.press('Hjälp med en bokstav')
    second = r['answer'][1]
    back = second in 'aouedgcnmhlbpqrtfkjvwxyzsåäö'
    for k, ch in enumerate(r['answer']):
        await p.write(ch, k, 'back' if k == 1 and back else 'right')
    await p.when("document.getElementById('bk-say-head').textContent.startsWith('Rätt!')", 'the answer')
    c.has('the answer is written out', await p.say(), f"Rätt! Svaret är {r['answer']}.")
    w = await me(p)
    c.ok('it was a day with the pen, and a letter that went another way does not sit as well', [w['days'], w['letters'][second]['level']], [[d], 2 if back else 3])
    await p.press('Nästa gåta')
    await p.when(f"document.getElementById('bk-say-head').textContent !== {json.dumps(r['ask'])} && !document.getElementById('bk-say-head').textContent.startsWith('Rätt!')", 'another riddle')


@part
async def minute(c):
    p = await c.page(fast=2)        # half a minute: time for eight letters also where the computer has much else to do
    d = await writer(p, letters=known('coadgqse', 3), runs=[[1, 3]])
    await p.press('Skriv', '.bk-tabs button')
    c.has('the record so far', await p.text('.bk-games'), 'Ditt rekord: 3')
    await p.click('.bk-game', 0)
    c.has('it says what counts', await p.say(), 'en minut', 'rätt väg räknas')
    await asyncio.sleep(0.4)
    c.ok('the clock waits for the pen', await p.ev("document.querySelector('#bk-steps b').style.width"), '100%')
    n = await p.stage('p.cells.length')
    c.ok('a sheet of 24', n, 24)
    asked = []
    for k in range(8):
        asked.append(await p.write_asked(k, 'back' if k == 5 else 'right'))
    c.ok('no letter again before four others', all(asked[i] not in asked[i + 1:i + 5] for i in range(8)))
    await p.when("+document.getElementById('bk-say-head').textContent >= 7", 'seven to be counted')
    c.has('and one another way', await p.say(), '1 gick en annan väg')
    await p.when("!document.getElementById('bk-done').hidden", 'the minute to end')
    c.has('a record', await p.text('#bk-done'), '7 bokstäver. Nytt rekord!', f'{asked[5]} gick en annan väg', 'Den kommer tillbaka i morgon.')
    w = await me(p)
    c.ok('it is kept', w['runs'], [[1, 3], [d, 7]])
    c.ok('the one that went another way comes back', [w['letters'][asked[5]]['level'], w['letters'][asked[5]]['due'] - d], [2, 1])
    c.ok('the results as pillars', await p.count('.bk-chart span'), 2)
    await p.shot('minute-done.png')


# ── The pencil and the hand ──────────────────────────────────────────────────

@part
async def palm(c):
    p = await c.page(fast=1)
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(p)
    p.kind = 'touch'
    await p.ev("BK_PAD.useFinger(false); BK_PAD.hand.pen = false; localStorage.removeItem('bokstaver.pen')")
    l = (await p.js("__pen('l', 0)"))[0]
    await p.stroke(l[:len(l) // 2])
    c.ok('without a pencil a finger writes', await p.stage('p.cells[0].strokes.length'), 1)
    p.kind = 'pen'
    await p.write('l')
    await p.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'")
    c.ok('a pencil is remembered', await p.ev("BK_PAD.hand.pen && localStorage.getItem('bokstaver.pen')"), '1')
    p.kind = 'touch'
    await p.stroke(l)
    c.ok('after that a hand leaves no ink', await p.stage('p.cells[0].strokes.length'), 0)

    # A palm on a button while the pen writes, and just after.
    at = json.loads(await p.spot('#bk-acts button', 0, 'Visa'))
    p.kind = 'pen'
    await p.stroke(l[:len(l) // 2], up=False)
    await p.tap(*at)
    await asyncio.sleep(0.05)
    c.ok('a palm presses nothing while the pen writes', await p.stage('!!p.film'), False)
    # The page's clock stands still in between: a busy computer may need longer for it than a hand does.
    await p.ev('__hold()')
    await p.pen_up(*l[0])
    await p.tap(*at)
    await p.ev('__go()')
    await asyncio.sleep(0.05)
    c.ok('nor just after', await p.stage('!!p.film'), False)
    await asyncio.sleep(0.5)
    # A pencil held over the glass is not one that writes.
    await p.pen_over(l[0][0], l[0][1] + 5)
    await p.tap(*at)
    await p.when('!!BK.inspect().stage.pad.film', 'a finger to press the button')
    c.ok('a finger does, a moment later', True)
    await skip_film(p)

    # A finger that tries again and again is told why it does not write.
    p.kind = 'touch'
    await p.ev('BK_PAD.hand.last = performance.now() - 9000; __hold()')      # so that the line, and its button, is there for as long as it takes
    for _ in range(3):
        await p.tap(l[0][0], l[0][1])
        await asyncio.sleep(0.02)
    await p.when("!document.getElementById('bk-toast').hidden", 'to be told')
    c.has('it says why', await p.text('#bk-toast'), 'bara pennan')
    await p.ev('__hold(1000)')
    await p.press('Skriv med fingret', '#bk-toast button')
    c.ok('one press, and it is said no more', await p.seen('#bk-toast'), False)
    await p.ev('__go()')
    await p.stroke(l[:len(l) // 2])
    c.ok('and then it writes', await p.stage('p.cells[0].strokes.length'), 1)

    # The same is chosen in the settings.
    for choice, writes in (('Penna', 0), ('Finger eller penna', 1)):
        await p.key('Escape')
        await p.click('[aria-label="Inställningar"]')
        await p.press(choice, '#bk-settings button')
        await p.key('Escape')
        await p.click('.bk-tile[aria-label^="Lilla l,"]')
        await skip_film(p)
        await p.stroke(l[:len(l) // 2])
        c.ok(f'in the settings: {choice}', await p.stage('p.cells[0].strokes.length'), writes)
    # It holds until somebody chooses the other, though the pen is used again and the page opened anew.
    for choice, writes in (('Finger eller penna', 1), ('Penna', 0)):
        if choice == 'Penna':
            await in_settings(p, choice)
            c.has('it says what that means', await p.text('#bk-settings'), 'Bara pennan ger bläck')
            await p.key('Escape')
            await p.click('.bk-tile[aria-label^="Lilla l,"]')
            await skip_film(p)
        else:
            p.kind = 'pen'
            await p.write('l')
            await p.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'", 'the pen to have written as well')
        await p.reload()
        await p.press('Bokstäver', '.bk-tabs button')
        await p.click('.bk-tile[aria-label^="Lilla l,"]')
        await skip_film(p)
        await p.stroke(l[:len(l) // 2], 'touch')
        c.ok(f'the next time: {choice}', await p.stage('p.cells[0].strokes.length'), writes)
        await p.key('Escape')
        await home(p)

    # The very first time nobody knows that there is a pencil, and the hand may lie there before it: then the pencil writes.
    q = await c.page(fast=1)
    await writer(q)
    await q.press('Bokstäver', '.bk-tabs button')
    await q.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(q)
    l = (await q.js("__pen('l', 0)"))[0]
    await q.stroke(l[:len(l) // 3], 'touch', up=False)
    await q.write('l')
    await q.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'", 'the pen to have written, with a hand on the glass')
    c.ok('the pen goes before the hand', await q.stage('p.cells[0].strokes.length'), 0)

    # The page neither moves nor is enlarged under the pen.
    stopped = await q.js("(() => { const f = BK.inspect().stage.pad.front, e = new Event('touchmove', { cancelable: true, bubbles: true }); f.dispatchEvent(e); return [e.defaultPrevented, getComputedStyle(f).touchAction]; })()")
    c.ok('the touch is taken', stopped, [True, 'none'])


@part
async def lifted(c):
    """The pen is lifted where there is no paper any more, or beside it: fingers press as before."""
    down = 'BK_PAD.hand.down'
    # The minute is over while the pen writes, and the paper is taken away under it.
    p = await c.page()
    await writer(p, letters=known('coadgqse', 3))
    await p.press('Skriv', '.bk-tabs button')
    await p.click('.bk-game', 0)
    await p.when('!!BK.inspect().stage')
    await p.write_asked(0)
    run = (await p.js('__pen(BK.inspect().stage.pad.cells[1].ch, 1)'))[0]
    await p.stroke(run, up=False)
    await p.ev('__hold(61000)')
    await p.ev('__go()')
    await p.when("!document.getElementById('bk-done').hidden", 'the minute to end')
    c.ok('the pen is on the glass', await p.ev(down))
    await p.pen_up(*run[-1])
    c.ok('and then it is not', await p.ev(down), False)
    await p.when('!BK_PAD.resting()', 'the hand to have gone')
    await p.tap(*json.loads(await p.spot('#bk-done button', 0, 'Till startsidan')))
    await home(p)

    # Put down where no row is to be written on, and lifted beside the paper.
    q = await c.page(*UPRIGHT)
    await own_word(q, 'hund')
    left, top, right, low = await q.js('(r => [r.left, r.top, r.right, r.bottom])(BK.inspect().stage.pad.front.getBoundingClientRect())')
    x, y = (left + right) / 2, low - 8
    c.ok('there is nothing to write on', await q.stage(f'p.hit({x - left}, {y - top})'), None)
    await q.stroke([(x, y + (top - 20 - y) * k / 8) for k in range(9)])
    c.ok('lifted beside the paper it is lifted', await q.ev(down), False)
    await q.when('!BK_PAD.resting()', 'the hand to have gone')
    await q.tap(*json.loads(await q.spot('#bk-acts button', 0, 'Klar')))
    await q.when("document.getElementById('bk-say-head').textContent === 'Alla bokstäver är inte med än'", 'a finger to press Klar')
    # A browser that never says that it was lifted: nobody waits for that for ever.
    # (Put down and asked about in one: on a busy computer the five seconds may be over before the next question.)
    c.ok('a hand is thought to lie there', await q.js(f"(BK.inspect().stage.pad.front.dispatchEvent(new PointerEvent('pointerdown', {{ clientX: {x}, clientY: {y}, bubbles: true, cancelable: true, pointerId: 73, pointerType: 'pen', isPrimary: true }})), [{down}, BK_PAD.resting()])"), [True, True])
    await q.when('!BK_PAD.resting()', 'a pen that says nothing to be forgotten')


# A palm lies on a button, the pen comes and writes, and then the palm is lifted. Made in the page, so that however busy the computer is nothing
# comes in between; the clock is moved on by hand. Gives whether the button was pressed.
PALM = """((x, y, pts) => {
  const on = document.elementFromPoint(x, y).closest('button'), paper = BK.inspect().stage.pad.front, at = (q, more) => ({ clientX: q[0], clientY: q[1], bubbles: true, cancelable: true, isPrimary: true, ...more });
  const palm = kind => on.dispatchEvent(new PointerEvent(kind, at([x, y], { pointerId: 75, pointerType: 'touch' }))), pen = (kind, q) => paper.dispatchEvent(new PointerEvent(kind, at(q, { pointerId: 76, pointerType: 'pen', pressure: .5, buttons: 1 })));
  let pressed = false;
  on.addEventListener('click', () => { pressed = true; }, { once: true });
  palm('pointerdown'); __hold(300); pen('pointerdown', pts[0]); for (const q of pts) pen('pointermove', q); pen('pointerup', pts[pts.length - 1]); __hold(1000);
  palm('pointerup'); on.dispatchEvent(new MouseEvent('click', at([x, y], { detail: 1 }))); __go();
  return pressed;
})"""


@part
async def taken(c):
    """What the system takes for something else than writing: a stroke in the middle of it, and the palm that lay on the glass before the pen came."""
    # The word is all there when it takes a stroke: it is read by itself as if that had not been.
    q = await c.page(*UPRIGHT)
    await own_word(q, 'hund')
    await q.ev('__hold()')
    await q.write_word('hund')
    x, y = await q.stage('(b => [b.left + p.cells[0].x + p.cells[0].w - 20, b.top + p.cells[0].f.base - 20])(p.front.getBoundingClientRect())')
    n = await q.stage('p.cells[0].strokes.length')
    await q.taken([(x, y), (x + 2, y + 2)])
    c.ok('a touch that the system takes leaves no ink', await q.stage('p.cells[0].strokes.length'), n)
    await q.ev('__go()')
    await q.when("document.querySelectorAll('.bk-meter').length", 'the word to be read by itself')

    # So is a letter in its box; and on the track the dot says where to begin again.
    r = await c.page()
    await writer(r)
    await r.press('Bokstäver', '.bk-tabs button')
    await r.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(r)
    dot = "__painted('--bk-start', 'back')"
    await r.when(dot, 'the dot to begin at')
    l = (await r.js("__pen('l', 0)"))[0]
    await r.taken([l[0], (l[0][0], l[0][1] + 2)])
    await r.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
    c.ok('the dot is there again when a stroke was taken', await r.ev(dot), lambda n: n > 20)
    c.ok('a palm that lay on a button before the pen came presses nothing when it is lifted', await r.ev(f"{PALM}(...{await r.spot('#bk-acts button', 0, 'Visa')}, {json.dumps(l[:5])})"), False)
    await r.when('!BK_PAD.resting()')
    at = json.loads(await r.spot('#bk-acts button', 0, 'Visa'))
    await r.ev('__hold()')      # the film is a short one, and is to be seen
    await r.tap(*at)
    await r.when('!!BK.inspect().stage.pad.film', 'a finger to press it')
    await r.ev('__go()')
    await skip_film(r)
    await r.press('Skriv själv')
    await r.when('BK.inspect().stage.pad.cells.length === 6')
    await r.ev('__hold()')
    await r.write('l')
    x, y = await r.stage('(b => [b.left + p.cells[0].x + p.cells[0].w * .8, b.top + p.cells[0].y + p.cells[0].h * .5])(p.front.getBoundingClientRect())')
    await r.taken([(x, y), (x + 2, y + 2)])
    await r.ev('__go()')
    await r.when("document.getElementById('bk-say').dataset.kind === 'good'", 'the letter to be looked at')


# ── The paper stays where it is ──────────────────────────────────────────────

WATCH = """(() => {
  const pad = document.getElementById('bk-pad'), seen = window.__seen = { tops: [], over: [] };
  const look = () => {
    if (document.getElementById('bk-stage').hidden) return;
    const b = pad.getBoundingClientRect(), top = Math.round(b.top);
    if (seen.tops[seen.tops.length - 1] !== top) seen.tops.push(top);
    for (const e of document.querySelectorAll('#bk-acts button, .bk-bar button:not(.bk-unseen), #bk-say-head, #bk-say-text')) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || (r.bottom > b.top + 0.5 && r.right > b.left && r.left < b.right && !e.closest('.bk-tools')))) seen.over.push(e.textContent.slice(0, 30) + ' ' + [r.left, r.right, r.top, r.bottom].map(Math.round));
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') seen.over.push('cut: ' + e.textContent.slice(0, 30));
    }
  };
  new MutationObserver(look).observe(document.getElementById('bk-stage'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'style', 'data-kind'] });
})()"""


async def steady(c, size, left):
    """A letter is learned while the place of the paper is watched. On the smallest
    screens a sentence may take one line more than the one before: the room that
    was made for it is kept."""
    p = await c.page(*size)
    await writer(p, left=left)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla å,"]')
    await p.ev(WATCH)
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'", 'the film')
    await p.ev('__seen.tops = [Math.round(document.getElementById("bk-pad").getBoundingClientRect().top)]')
    a = await p.js("__pen('å', 0)")
    await p.stroke(a[0][:12] + [(a[0][11][0] - 150, a[0][11][1])])
    await p.stroke(a[0][::-1])
    await follow(p, 'å')
    await p.write('å', 0)
    await p.write('å', 1, 'back')
    await p.when("document.getElementById('bk-say').dataset.kind === 'other'")
    await p.when('BK.inspect().stage.pad.cells[1].strokes.length === 0 && !BK.inspect().stage.pad.film')
    for k in range(1, 6):
        await p.write('å', k)
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")
    await press_box(p, 0)
    await p.when("!!document.querySelector('#bk-acts button')")
    seen = await p.js('__seen')
    name = f'{size[0]} by {size[1]}'
    c.ok(f'{name}: the paper does not move while a letter is learned', seen['tops'], lambda t: len(t) == 1)
    c.ok(f'{name}: nothing lies outside, or over the paper', seen['over'][:3], [])
    c.ok(f'{name}: the paper is the most of the window', (await p.stage('p.h / innerHeight')) > (0.42 if size[1] > 400 else 0.5))
    c.ok(f'{name}: the page cannot be scrolled', await p.js('[document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight + 1]'), [True, True])


@part
async def steady_tablet(c):
    await asyncio.gather(steady(c, PAD, False), steady(c, UPRIGHT, True))


@part
async def steady_phone(c):
    await asyncio.gather(steady(c, PHONE, False), steady(c, SIDE, True), steady(c, SMALL, False), steady(c, SMALLSIDE, False))


@part
async def turned(c):
    """A tablet turned in the middle of a word keeps what is written, in its place."""
    p = await c.page(*UPRIGHT)
    await writer(p, own=['hund'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    for run in (await p.js("__pens('hund', 0)"))[:2]:
        await p.stroke(run)
    was = await p.stage('p.cells[0].strokes.map(s => s.pts.length)')
    await p.size(*PAD)
    await p.when('BK.inspect().stage.pad.w > BK.inspect().stage.pad.h')
    c.ok('the ink is still there', await p.stage('p.cells[0].strokes.map(s => s.pts.length)'), was)
    for run in (await p.js("__pens('hund', 0)"))[2:]:
        await p.stroke(run)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read')
    c.has('and the word can be finished', await p.say(), 'Alla gick rätt väg')
    c.ok('the canvas is as large as its place', await p.js("(c => [c.width, c.height].map((v, i) => Math.abs(v - [c.clientWidth, c.clientHeight][i] * Math.min(3, devicePixelRatio)) < 2))(document.querySelector('#bk-pad canvas'))"), [True, True])

    # On the first page the letters that have written themselves stand in the middle of the paper there is. (Between the lines there is nothing but ink.)
    q = await c.page(*SIDE)
    await q.load()
    middle = """(c => { const w = c.width, d = c.getContext('2d').getImageData(0, Math.round(c.height * .5), w, Math.round(c.height * .08)).data; let a = w, b = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 128) { const x = (i >> 2) % w; a = Math.min(a, x); b = Math.max(b, x); }
      return b - a > w * .5 && Math.abs(a - (w - b)) < w * .06; })(document.getElementById('bk-hello-film'))"""
    await q.when(middle, 'the letters across a wide paper')
    await q.size(*PHONE)
    await q.when(f"(c => Math.abs(c.width - c.clientWidth * Math.min(3, devicePixelRatio)) < 2)(document.getElementById('bk-hello-film')) && {middle}", 'the letters across the narrow one')
    c.ok('the first page is drawn anew when a phone is turned', await q.faults(), [])

    # So is the box where a letter is looked at, and what lies under a box when that is shut.
    def fits(sel):
        return f"(l => l.length > 0 && l.every(c => c.clientWidth && Math.abs(c.width - c.clientWidth * Math.min(3, devicePixelRatio)) < 2))([...document.querySelectorAll({json.dumps(sel)})])"
    await writer(q, letters=known('co', 4))
    await q.click('[aria-label="Inställningar"]')
    await q.size(*SIDE)
    await q.key('Escape')
    await q.when(fits('#bk-today-film'), 'the letters of the day, as wide as their place')
    await q.click('#bk-tab-mine')
    await q.when(fits('.bk-letterpaper'))
    await q.click('.bk-alpha-tile', 2)
    # (While the pen shows it, every picture of the film is as wide as its place. It is over when nothing has changed for a while.)
    await q.when("(async at => { const was = at(); await new Promise(r => setTimeout(r, 1500)); return was === at(); })(() => [...document.querySelectorAll('#bk-look .bk-mini')].map(c => c.toDataURL()).join())", 'the pen to be done')
    await q.size(*PHONE)
    await q.when(fits('#bk-look .bk-mini'), 'the letter that is looked at, as wide as its place')
    await q.click('#bk-look [aria-label="Stäng"]')
    await q.when(fits('.bk-letterpaper'), 'the paper under it, as wide as its place')
    c.ok('and so is all else that is drawn', await q.faults(), [])


async def turn(p, w, h):
    """The tablet is turned, and the paper has followed."""
    await p.size(w, h)
    await p.when(f"(p => (p.w > p.h) === {json.dumps(w > h)} && Math.abs(p.w - innerWidth) < 60 && p.w === p.host.clientWidth && p.h === p.host.clientHeight)(BK.inspect().stage.pad)", f'the paper to be as wide as a window of {w}')


@part
async def turned_rows(c):
    """Turned in the middle of a sentence: the rows are the same ones, and what is written stays on them."""
    texts = 'p.cells.map(c => c.text)'
    for a, b in ((UPRIGHT, PAD), (PAD, UPRIGHT), (PHONE, SIDE)):
        p, name = await c.page(*a), f'{a} to {b}'
        await own_word(p, 'solen skiner och vi går till skogen')
        rows = await p.stage(texts)
        c.ok(f'{name}: several rows', len(rows), lambda n: n > 1)
        await p.write_word(rows[0], 0)
        await turn(p, *b)
        c.ok(f'{name}: they are the same', await p.stage(texts), rows)
        c.ok(f'{name}: and lie on the paper', await p.ev(ON_PAPER))
        await p.shot(f'turned-rows-{b[0]}.png')
        if b == SIDE:       # too small to write on there; but nothing is lost when it is turned back
            await turn(p, *a)
            c.ok(f'{name}, and back: the same', [await p.stage(texts), await p.ev(ON_PAPER)], [rows, True])
        for k, row in enumerate(rows[1:], 1):
            await p.write_word(row, k)
        await p.when("document.querySelectorAll('.bk-meter').length", f'{name}: the sentence to be read')
        c.has(f'{name}: it can be finished', await p.say(), 'Alla gick rätt väg')
        # With nothing on the paper the rows are laid out for the window there is.
        await p.press('En gång till')
        c.ok(f'{name}: a new sheet is laid out anew', await p.stage(texts), await p.stage("BK_PLAY.rows('solen skiner och vi går till skogen', p.w, p.h - BK_PLAY.under(p.w), BK_PLAY.SIZE.mellan).list"))


@part
async def turned_tries(c):
    """Turned at a later try, and when it is looked at: there is always one to write on, and none of the others is lost."""
    open_, ink = 'p.cells.findIndex(c => !c.shut)', 'p.cells.map(c => c.strokes.length)'
    for a, b, size in ((UPRIGHT, PAD, 'stor'), (PHONE, SIDE, 'mellan')):
        p, name = await c.page(*a), f'{a} to {b}, {size}'
        await own_word(p, 'hund', size)
        each = await p.stage('p.cells.length')
        c.ok(f'{name}: room for more than one try', each, lambda n: n > 1)
        for k in range(each - 1):
            await p.write_word('hund', k)
            await p.when("document.querySelectorAll('.bk-meter').length", f'{name}: try {k + 1} to be read')
            await p.press('En gång till')
        c.ok(f'{name}: the last of them is open', await p.stage(open_), each - 1)
        # Before anything is written on it there is nothing there to take back; what was done above stays.
        was = await p.stage(ink)
        await p.press('Ångra')
        c.ok(f'{name}: Ångra leaves the tries before it alone', await p.stage(ink), was)
        await turn(p, *b)
        k = await p.stage(open_)
        c.ok(f'{name}: there is one to write on', [k >= 0, await p.ev(ON_PAPER)], [True, True])
        above = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, Math.max(1, Math.round(%s * BK.inspect().stage.pad.k))).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })(BK.inspect().stage.pad.back)" % 'BK.inspect().stage.pad.cells[0].y'
        c.ok(f'{name}: the word to copy stands over it', await p.ev(above), lambda n: n > 60)
        await p.write_word('hund', k)
        await p.when("document.querySelectorAll('.bk-meter').length", f'{name}: the last try to be read')
        c.has(f'{name}: it is read', await p.say(), 'Alla gick rätt väg')
        await turn(p, *a)
        c.ok(f'{name}, and back: every try is there', await p.stage(ink), lambda l: len(l) == each and all(l))
        # Pointed at where it stands now.
        await p.ev("document.getElementById('bk-say-head').textContent = '-'")
        x, y = await p.stage(f"(b => {{ const f = p.cells[{each - 1}].f, i = BK_DRAW.set('hund', {{ style: s.style }}).items[0]; return [b.left + f.left + (i.x + 6 + 20) * f.unit, b.top + f.base - 30 * f.unit]; }})(p.front.getBoundingClientRect())")
        await p.stroke([(x, y), (x + 1, y)])
        await p.when("document.getElementById('bk-say-head').textContent.startsWith('Lilla h')", f'{name}: the h to be shown')
        await p.press('En gång till')
        c.ok(f'{name}: and then a new sheet', await p.stage(f'[{open_}, p.cells.every(c => !c.strokes.length)]'), [0, True])


@part
async def turned_boxes(c):
    """Turned while the letters stand in boxes, or while the pen shows one: what is written stays in its box, and it goes on."""
    p = await c.page(*UPRIGHT)
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await held_film(p, 'l')
    await p.size(*PAD)
    await p.ev('__go()')
    await p.when('BK.inspect().stage.pad.w > BK.inspect().stage.pad.h')
    await skip_film(p)
    await follow(p, 'l')
    for k in range(3):
        await p.write('l', k)
        await p.when(f'BK.inspect().stage.pad.cells[{k}].strokes.length')
    await p.size(*UPRIGHT)
    await p.when('BK.inspect().stage.pad.w < BK.inspect().stage.pad.h')
    c.ok('each in its box', await p.stage('p.cells.map(c => c.strokes.length)'), [1, 1, 1, 0, 0, 0])
    for k in range(3, 6):
        await p.write('l', k)
        await p.when(f'BK.inspect().stage.pad.cells[{k}].strokes.length')
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")
    await p.size(*PAD)
    await p.when('BK.inspect().stage.pad.w > BK.inspect().stage.pad.h')
    await press_box(p, 5)
    await p.press('Vidare')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('and all of them count', await p.text('#bk-done'), '4 av 4 rätt väg')


@part
async def clear(c):
    """What is said of a row lies under it, never over what was written, in every window."""
    async def one(w, h):
        p = await c.page(w, h)
        await writer(p, own=['kaffe och bulle'], size='stor')
        await p.press('Skriv', '.bk-tabs button')
        await p.press('Egna ord')
        await p.press('Börja skriva')
        await p.when('!!BK.inspect().stage')
        for k, t in await p.stage('p.cells.filter(c => !c.shut).map(c => [p.cells.indexOf(c), c.text])'):
            await p.write_word(t, k)
        await p.when("document.querySelectorAll('.bk-meter').length", 'the row to be read')
        # The lowest that anything is written, and where what is said begins.
        low, top, inside, wide = await p.js("""(({ stage: { pad } }) => {
          const paper = pad.front.getBoundingClientRect(), strip = document.getElementById('bk-strip').getBoundingClientRect(), meters = [...document.querySelectorAll('.bk-meter')].map(e => e.getBoundingClientRect());
          return [Math.max(...pad.cells.flatMap(c => c.strokes.flatMap(s => s.pts.map(q => paper.top + c.f.base + q.y * c.f.unit)))), Math.min(...meters.map(r => r.top)),
            meters.every(r => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.bottom <= strip.bottom + 1), document.documentElement.scrollWidth <= innerWidth];
        })(BK.inspect())""")
        c.ok(f'{w} by {h}: under the writing', round(top - low), lambda px: px >= 0)
        c.ok(f'{w} by {h}: and all of it in the window', [inside, wide], [True, True])
    await asyncio.gather(*[one(*s) for s in ((320, 480), SMALL, PHONE, UPRIGHT, PAD, SIDE, SMALLSIDE)])


# ── Who writes, what is kept, files ──────────────────────────────────────────

@part
async def writers(c):
    p = await c.page()
    await writer(p, 'Kim', known('co', 4))
    await p.click('#bk-who')
    await p.press('En till skrivare')
    c.ok('one can change one\'s mind', await p.seen('#bk-hello-back'))
    await p.type('#bk-who-field', 'Lo')
    await p.press('Höger')
    await p.key('Enter')
    await p.ev("document.getElementById('bk-who-field').focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-who').textContent.includes('Lo')")
    c.has('the new one begins from the beginning', await p.text('#bk-today'), 'Hej Lo!', '0 av 29')
    await p.click('#bk-who')
    c.has('both are there, and nobody is told 0', await p.text('#bk-writers'), 'Kim', '2 bokstäver sitter', 'Lo', 'Inte börjat än')
    await p.click('#bk-writers li button', 0)
    c.has('back to the first', await p.text('#bk-today'), 'Hej Kim!', '2 av 29')

    # Taking somebody away asks first.
    await p.click('[aria-label="Inställningar"]')
    await p.press('Ta bort Kim')
    await p.when("document.getElementById('bk-ask').open")
    await p.press('Behåll')
    c.ok('nothing is gone', len(await p.js('BK.inspect().all.writers')), 2)
    await p.press('Ta bort Kim', '#bk-settings button')
    await p.press('Ta bort Kim', '#bk-ask button')
    await p.when("BK.inspect().all.writers.length === 1")
    c.has('the other one is left', await p.text('#bk-who'), 'Lo')
    await p.reload()
    c.ok('also afterwards', await p.js('BK.inspect().all.writers.map(w => w.who)'), ['Lo'])


@part
async def files(c):
    p = await c.page()
    await writer(p, 'Kim', known('co', 4), days=4)
    await p.click('[aria-label="Inställningar"]')
    await p.press('Spara till fil')
    await p.when('__said.shared.length + __said.saved.length')
    text = await p.ev("BK_STORE.toFile(BK.inspect().all)")
    said = await p.js('__said')
    name = (said['shared'] or said['saved'])[0]
    c.ok('a file with the day in its name', bool(re.search(r'bokstaver-\d{4}-\d\d-\d\d\.json', json.dumps(name))))

    q = await c.page()
    await q.load()
    folder = tempfile.mkdtemp(prefix='bokstaver-')

    async def give(content, called='framsteg.json'):
        path = os.path.join(folder, called)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(content)
        root = (await q.call('DOM.getDocument'))['root']['nodeId']
        node = (await q.call('DOM.querySelector', {'nodeId': root, 'selector': '#bk-file'}))['nodeId']
        await q.call('DOM.setFileInputFiles', {'files': [path], 'nodeId': node})

    await give('hej')
    c.ok('not a file of the page', bool(await toast(q, 'går inte att läsa')))
    await give('{"kind":"annat"}')
    c.ok('of another page', bool(await toast(q, 'ingen fil med framsteg')))
    await give(text)
    await q.when("!document.getElementById('bk-home').hidden")
    c.has('everything is there on the other tablet', await q.text('#bk-today'), 'Hej Kim!', '2 av 29', '4 dagar')
    await q.reload()
    c.has('and stays', await q.text('#bk-today'), 'Hej Kim!')

    # From a device where Kim began anew, and one where thirteen write.
    of = "BK_STORE.toFile({ v: 1, writers: %s.map(who => BK_STORE.writer(who)), now: null })"
    await give(await q.ev(of % "['kim ']"))
    c.ok('the same name is the same child', [bool(await toast(q, 'Inläst: kim.')), await q.js('BK.inspect().all.writers.map(w => w.who)')], [True, ['Kim']])
    await q.ev('__hold()')      # so that the line, and its button, is there for as long as it takes
    await give(await q.ev(of % "Array.from({ length: 13 }, (_, i) => `B${i}`)"))
    c.has('it is said for whom there was no room', await toast(q, 'fick inte plats'), 'Inläst: B0, B1, B2, B3, B4, B5, B6, B7, B8, B9 och B10. B11 och B12 fick inte plats: det finns plats för 12 som skriver.')
    c.ok('Kim is there still, with all that was done', await q.js('(w => [w.who, w.days.length, BK.inspect().all.writers.length])(BK.inspect().me)'), ['Kim', 4, 12])
    await q.ev('__hold(1000)')
    await q.press('Ångra', '#bk-toast button')
    await q.ev('__go()')
    c.ok('and the others go with one press', await q.js('[BK.inspect().all.writers.map(w => w.who), BK.inspect().me.who, BK_STORE.load(localStorage).writers.length]'), [['Kim'], 'Kim', 1])
    os.remove(os.path.join(folder, 'framsteg.json'))
    os.rmdir(folder)


@part
async def settings(c):
    p = await c.page()
    await writer(p)
    await p.click('[aria-label="Inställningar"]')
    raw = await p.ev("BK_STORE.styleOf(BK.inspect().me).slant")
    # Each is kept as it is made: what is read is what is in the browser's memory.
    async def stored(what):
        return await p.js(f"BK_STORE.load(localStorage).writers[0].{what}")
    await p.press('Vänster', '#bk-settings button')
    c.ok('the hand', (await p.ev('BK.inspect().me.left'), await stored('left')), (True, True))
    await p.press('Lutar lite')
    c.ok('a slant is kept', await stored('slant'))
    await p.click('#bk-settings [aria-label="Krokar"] button', 1)
    c.ok('and hooks', await stored('hook'))
    c.ok('a slant and hooks', await p.js('BK_STORE.styleOf(BK.inspect().me)'), lambda s: s['slant'] > raw and s['hook'] is True)
    await p.click('#bk-settings .bk-checks input', 1)
    await p.click('#bk-settings .bk-checks input', 2)
    c.ok('all three sets', (await p.js('BK.inspect().me.sets'), await stored('sets')), (['small', 'big', 'figure'],) * 2)
    for i in (0, 1, 2):
        await p.click('#bk-settings .bk-checks input', i)
    c.ok('one is always left', (await me(p))['sets'], ['figure'])
    await p.click('#bk-settings .bk-checks input', 0)
    await p.key('Escape')
    await p.reload()
    c.ok('kept', await p.js('(({ left, slant, hook, sets }) => ({ left, slant, hook, sets }))(BK.inspect().me)'), {'left': True, 'slant': True, 'hook': True, 'sets': ['small', 'figure']})

    # The model stands on the side the hand does not cover; bars may be drawn from the right.
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla t,"]')
    await skip_film(p)
    await p.press('Skriv själv')
    await p.when("document.getElementById('bk-say-head').textContent === 'Skriv t själv'")
    c.ok('to the right for the left hand', await p.stage('p.cells[5].x + p.cells[5].w < p.w * 0.72'))
    t = await p.js("BK.inspect().stage.glyph('t').strokes.map(q => q.points.filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map(o => [o.x, o.y]))")
    await p.write('t', 0, t[:-1] + [t[-1][::-1]])
    await p.when("document.getElementById('bk-say').dataset.kind", 'the t to be judged')
    c.ok('a bar from the right', await p.ev("document.getElementById('bk-say').dataset.kind"), 'good')


@part
async def called(c):
    """Somebody who is to be called something else, and what is chosen about the practice."""
    p = await c.page()
    await writer(p, letters=known('coadgqse', 2, 0), days=2)
    await p.ev("(all => { all.writers.push(BK_STORE.writer('Lo')); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    await in_settings(p)
    await p.type('#bk-set-who', ' Kimberly ')
    await p.key('Enter')
    c.ok('the name is another, wherever it stands', [await p.text('#bk-who'), await p.text('#bk-settings-body h3'), (await me(p))['who']], ['Kimberly'] * 3)
    c.ok('on the button as well', await p.js("[...document.querySelectorAll('#bk-settings button')].some(b => b.textContent.trim() === 'Ta bort Kimberly')"))
    await p.type('#bk-set-who', 'lo')
    await p.key('Enter')
    await toast(p, 'Det finns redan någon som heter Lo.')
    c.ok('two are never called the same', [await p.ev("document.getElementById('bk-set-who').value"), (await me(p))['who']], ['Kimberly'] * 2)
    await p.type('#bk-set-who', '   ')
    await p.key('Enter')
    c.ok('nor nothing at all', [await p.ev("document.getElementById('bk-set-who').value"), (await me(p))['who']], ['Kimberly'] * 2)
    # Something becomes known that the settings tell of, while the name is being typed: they are not drawn anew under it.
    await p.type('#bk-set-who', 'Kim-Lou')
    await p.ev("window.__field = document.getElementById('bk-set-who'); dispatchEvent(new Event('appinstalled')); 1")
    c.ok('what is being typed stays, and the keyboard with it', await p.js('[__field.isConnected, __field.value, document.activeElement === __field]'), [True, 'Kim-Lou', True])
    await p.key('Enter')
    c.ok('and counts', (await me(p))['who'], 'Kim-Lou')

    plan = "document.getElementById('bk-today').textContent.match(/Repetera: ([^.]*)/)[1].split(/, | och /).length"
    for dose, many in (('Mycket', 8), ('Lite', 3)):
        await p.press(dose, '#bk-settings [aria-label="Hur mycket om dagen"] button')
        c.ok(f'{dose}: so many letters come back', await p.js(plan), many)
    await p.press('Noga', '#bk-settings button')
    w = await me(p)
    c.ok('both are kept', [w['dose'], w['hard']], ['lite', 'noga'])
    await p.key('Escape')
    # The way is judged alike however closely the form is looked at.
    row = "(hard => { const line = BK_DRAW.set('hund'), f = { base: 0, unit: 1, left: 0 }, ink = line.items.flatMap((i, n) => i.g.strokes.map(r => r.points.map((q, k) => ({ x: q.x + i.x, y: q.y + (n % 2 ? 11 : -9), t: k * 9 })))), r = BK_LINE.read(ink, 'hund', { frame: f, hard }); return [r.letters.map(l => l.v.way), r.measures.line.value]; })"
    kind, strict = await p.js(f"{row}(BK_STORE.HARD.snall)"), await p.js(f"{row}(BK_STORE.HARD.noga)")
    c.ok('the way is the same, and the form is not', [kind[0] == strict[0], kind[1] > strict[1]], [True, True])


# The clock on the wall goes to the same time of the next day.
NEXT_DAY = "(() => { const real = Date, jump = 86400000; Date = class extends real { constructor(...a) { if (a.length) super(...a); else super(real.now() + jump); } static now() { return real.now() + jump; } }; })()"


@part
async def night(c):
    """A page left open over night knows that there is a new day, and one in two windows what the other did."""
    p = await c.page()
    d = await writer(p, letters={**known('c', 2, 1), **known('oadgqsenmrhbpiltufkjvwxyzåäö', 3, 9)})
    c.has('done for today', await p.text('#bk-today'), 'Klart för i dag', 'i morgon')
    await p.ev(NEXT_DAY)
    await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
    await p.when("document.getElementById('bk-today').textContent.includes('Repetera: c')", 'the new day')
    c.ok('there is something to do', True)
    # What another window wrote is read; nothing is lost by the older one.
    await p.ev("(all => { all.writers[0].who = 'Kimberly'; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); window.dispatchEvent(new StorageEvent('storage', { key: BK_STORE.KEY })); })(BK_STORE.load(localStorage))")
    c.ok('the other window\'s change', await p.text('#bk-who'), 'Kimberly')

    # It was left with the settings open: the day is another when they are shut.
    q = await c.page()
    await writer(q, letters={**known('c', 2, 1), **known('oadgqsenmrhbpiltufkjvwxyzåäö', 3, 9)})
    await in_settings(q)
    await q.ev(NEXT_DAY)
    await q.ev("document.dispatchEvent(new Event('visibilitychange'))")
    c.has('what lies under a box waits', await q.text('#bk-today'), 'Klart för i dag')
    await q.key('Escape')
    await q.when("document.getElementById('bk-today').textContent.includes('Repetera: c')", 'the new day, when the box is shut')

    # Midnight in the middle of the day's round: what is written after it is written on the new day.
    r = await c.page()
    d = await writer(r, letters={**known('lo', 2, 0), **known('cadgqsenmrhbpitufkjvwxyzåäö', 4, 9)})
    await r.press('Börja')
    await r.when('!!BK.inspect().stage && BK.inspect().stage.pad.cells.length > 1')
    await r.write_asked(0)
    await r.ev(NEXT_DAY)
    for k in range(1, await r.stage('p.cells.length')):
        await r.write_asked(k)
        await r.when(f'!BK.inspect().stage.pad.cells[{k}] || !!BK.inspect().stage.pad.cells[0].text || BK.inspect().stage.pad.cells[{k}].strokes.length')
    await r.when('!!BK.inspect().stage.pad.cells[0].text', 'the word at the end')
    w = await me(r)
    c.ok('the letters are put down on the day they were written', [{ch: w['letters'][ch]['last'] - d for ch in 'lo'}, w['days'][-1] - d], [{'l': 1, 'o': 1}, 1])


# ── One's own handwriting ────────────────────────────────────────────────────

INK = """(chars => { const out = {}; for (const ch of chars) { const g = BK_GLYPHS.glyph(ch); out[ch] = BK_STORE.pack(g.strokes.map(r => r.points.map((q, i) => ({ x: q.x, y: q.y, t: i * 8, p: .5 })))); } return out; })(%s)"""


@part
async def mine(c):
    p = await c.page()
    await p.load()
    ink = await p.js(INK % json.dumps('hejko'))
    d = await today(p)
    best = {ch: {'level': 4, 'due': d + 5, 'last': d, 'good': 5, 'bad': 0, 'best': {'ink': ink[ch], 'stars': 3, 'day': d}, 'before': {'ink': ink[ch], 'way': 'other', 'kind': 'turn', 'day': d - 9}} for ch in 'hejko'}
    await p.load({'who': 'Kim', 'checked': d - 9, 'letters': best, 'days': [d - 2, d - 1, d], 'runs': [[d - 1, 12], [d, 19]]})
    await p.press('Min handstil', '.bk-tabs button')
    c.has('how many are one\'s own', await p.text('#bk-mine'), '5 av 29 bokstäver är dina egna', '5 bokstäver har bytt väg', 'Bästa: 19')
    c.ok('they are marked', await p.count('.bk-alpha-tile.is-own'), 5)
    await p.type('#bk-mytext', 'hej ko')
    await p.when("document.querySelector('.bk-letterpaper').clientHeight > 40")
    c.ok('nothing is lent', await p.text('.bk-letterpaper + p'), '')
    painted = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })(document.querySelector('.bk-letterpaper'))"
    c.ok('it is written out', await p.ev(painted), lambda n: n > 1500)
    await p.type('#bk-mytext', 'hej bil')
    await p.when("document.querySelector('.bk-letterpaper + p').textContent.includes('b i l')", 'the lent ones to be named')
    await p.press('Spara som bild')
    await p.when('__said.shared.length + __said.saved.length')
    c.has('a picture', json.dumps(await p.js('__said')), 'min-handstil.png')
    await p.press('Skriv ut', '#bk-mine button')
    await p.when('__said.printed.length')
    c.ok('on paper', (await p.js('__said.printed[0]'))['kind'], 'own')
    await p.click('.bk-alpha-tile.is-own', 0)
    await p.when("document.getElementById('bk-look').open")
    c.ok('before and now', await p.js("[...document.querySelectorAll('#bk-look .bk-seg button')].map(b => b.textContent)"), ['Förut', 'Finast'])
    await p.key('Escape')
    c.ok('three inks to choose between', await p.count('.bk-ink:not([disabled])'), 5)
    await p.click('.bk-ink:not([disabled])', 1)
    c.ok('the ink is changed', (await me(p))['ink'], 'grafit')
    at = "(e => [e.textContent.trim(), Math.round(e.getBoundingClientRect().top)])([...document.querySelectorAll('.bk-ink:not([disabled])')][2])"
    await p.ev("(e => { e.scrollIntoView({ block: 'center' }); e.focus(); })([...document.querySelectorAll('.bk-ink:not([disabled])')][2])")
    was = await p.js(at)
    await p.key('Enter')
    await p.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
    c.ok('and what was looked at stays where it was', await p.js(at), lambda now: now[0] == was[0] and abs(now[1] - was[1]) <= 1)
    c.ok('with the keyboard on it', await p.ev('document.activeElement.textContent.trim()'), was[0])


@part
async def overview(c):
    """For whoever helps: how often, which letters sit, which go another way and how, and what to ask for."""
    p = await c.page()
    await p.load()
    ink = await p.js(INK % json.dumps('ab'))
    d = await today(p)
    back = [[v for q in range(len(run) // 4 - 1, -1, -1) for v in run[q * 4:q * 4 + 4]] for run in ink['a']]
    letters = {'a': {'level': 1, 'due': d, 'last': d - 1, 'good': 1, 'bad': 3, 'before': {'ink': back, 'way': 'other', 'kind': 'turn', 'day': d - 9}}, 'b': {'level': 4, 'due': d + 5, 'last': d - 1, 'good': 5, 'bad': 0, 'before': {'ink': ink['b'], 'way': 'right', 'kind': '', 'day': d - 9}}}
    await p.load({'who': 'Kim', 'checked': d - 9, 'letters': letters, 'days': [d - 9, d - 2, d - 1]})
    await p.ev("(all => { all.writers.push(BK_STORE.writer('Lo')); localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    await in_settings(p)
    await p.click('[aria-label="Visa översikten"]')
    await p.when("document.getElementById('bk-over').open")
    said = await p.text('#bk-over')
    c.has('what it tells', said, 'Översikt: Kim', '3 dagar de senaste fyra veckorna, 3 sammanlagt', 'Skrev senast i går', '1 av 29 små bokstäver, 1 på väg', 'Lilla a, på väg.', 'De här sitter i handen: b.', 'På väg, men inte att kräva: a.')
    c.ok('it says how the letter goes another way', len(re.search(r'Lilla a, på väg\. (.*?)Att be om', said).group(1)) > 20)
    c.ok('three days are marked', await p.count('.bk-month .is-on'), 3)
    await p.shot('overview.png')
    await p.press('Lo', '#bk-over button')
    c.has('another child', await p.text('#bk-over'), 'Översikt: Lo', 'Inget är skrivet än')
    c.ok('without that child writing here', await p.js('BK.inspect().me.who'), 'Kim')
    await p.press('Kim', '#bk-over button')
    await p.press('Skriv ut', '#bk-over button')
    await p.when('__said.printed.length === 1')
    out = await p.js('__said.printed[0]')
    c.ok('on paper', [out['kind'], 'Lilla a, på väg.' in out['text'], 'Skriv ut' in out['text']], ['report', True, False])
    c.ok('of one paper', sheets(await p.pdf('report.pdf')), 1)
    await p.key('Escape')
    c.ok('Esc shuts it, and the settings are there still', await p.js("['over', 'settings'].map(id => document.getElementById('bk-' + id).open)"), [False, True])


@part
async def diploma(c):
    """All the letters of a set sit for the first time: that is said, and there is a diploma to print then and later."""
    p = await c.page()
    figures = {**known('123456890', 4, 6), **known('7', 2, 0)}
    await writer(p, letters=figures, sets=['figure'], who='Kim', days=3)
    c.has('nothing is said of it before', await p.text('#bk-today'), '9 av 10 siffror')
    await p.press('Börja', '#bk-today button')
    for k in range(3):
        await p.write_asked(k)
    await p.when("document.getElementById('bk-say-head').textContent === 'Och ett tal'", 'the number')
    text = await p.stage('p.cells[0].text')
    await p.write_word(text)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the row to be read')
    await p.press('Klar')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('now they do', await p.text('#bk-done'), 'Nu sitter alla siffror!', 'Skriv ut ett diplom')
    await p.press('Skriv ut ett diplom', '#bk-done button')
    await p.when('__said.printed.length === 1')
    out = await p.js('__said.printed[0]')
    c.ok('the diploma', [out['kind'], 'kan skriva alla siffror rätt väg' in out['text']], ['diploma', True])
    c.ok('of one paper', sheets(await p.pdf('diploma.pdf')), 1)
    await asyncio.sleep(5.2 / driver.FAST)
    await p.press('Till startsidan')
    # A figure that is forgotten again does not take it back.
    await p.ev("(all => { all.writers[0].letters['7'].level = 1; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(BK_STORE.load(localStorage))")
    await p.reload()
    await p.press('Min handstil', '.bk-tabs button')
    c.has('it can be printed later', await p.text('#bk-mine'), 'Alla siffror satt i handen den', 'Skriv ut diplomet')


# ── Paper ────────────────────────────────────────────────────────────────────

def sheets(pdf):
    return len(re.findall(rb'/Type\s*/Page[^s]', pdf))


async def last_paper(p):
    """How far down the last paper is written on, from 0 to 1, as poppler's pdftoppm sees it; None without that."""
    if not shutil.which('pdftoppm'):
        return None
    pdf = await p.pdf()
    n = str(sheets(pdf))
    grey = subprocess.run(['pdftoppm', '-gray', '-r', '24', '-f', n, '-l', n, '-'], input=pdf, capture_output=True, check=True).stdout
    _, w, h, _, dots = grey.split(maxsplit=4) if grey[:2] == b'P5' else (0, 1, 1, 0, b'')
    w, h = int(w), int(h)
    dots = grey[-w * h:]
    return max((y for y in range(h) if min(dots[y * w:(y + 1) * w]) < 225), default=0) / h


@part
async def paper(c):
    p = await c.page()
    await writer(p, letters=known('c', 2, 0))
    c.ok('Cmd-P without having asked for anything prints the page', sheets(await p.pdf()) >= 1)
    await p.press('Bokstäver', '.bk-tabs button')

    async def ask(kind, *more):
        """What is to be printed is pointed out, and sent to the printer. Gives how the page was asked."""
        n = await p.js('__said.printed.length')
        await p.press('Skriv ut', '#bk-letters button')
        await p.click(f'.bk-kind[data-kind={kind}] label')
        for text in more:
            await p.press(text, '#bk-print button')
        await p.press('Skriv ut', '#bk-print .bk-dialog-foot button')
        await p.when(f'__said.printed.length === {n + 1}')
        return await p.js(f'__said.printed[{n}]')

    await p.press('Skriv ut', '#bk-letters button')
    c.ok('what there is to print', await p.js("[...document.querySelectorAll('.bk-kind')].map(e => e.dataset.kind)"), ['today', 'own', 'set', 'empty', 'poster'])
    c.ok('the day\'s letters are ticked', await p.js("[...document.querySelectorAll('.bk-kind input[type=radio]')].map(e => e.checked)"), [True, False, False, False, False])
    c.lacks('nothing about being asked where nobody asks', await p.text('#bk-print'), 'Tillåt')
    await p.key('Escape')
    first = await ask('today')
    c.ok('a sheet for the day', (first['kind'], first['pictures'] > 3), ('sheet', True))
    c.has('it says what to do, and where it comes from', first['text'], 'Börja vid den gröna pricken', 'kvotab.se/bokstaver.html', 'Skriv av orden')
    c.ok('of one paper or two', sheets(await p.pdf('today.pdf')), lambda n: n in (1, 2))
    for k, name in enumerate(('Små', 'Stora', 'Siffror')):
        c.ok(f'a poster: {name}', (await ask('poster', name))['kind'], 'poster')
        c.ok(f'on one paper: {name}', sheets(await p.pdf(f'poster-{k}.pdf')), 1)
    for size in ('Stor', 'Mellan', 'Liten'):
        c.ok(f'lines and nothing else: {size}', (await ask('empty', size))['kind'], 'empty')
        c.ok(f'one paper of them: {size}', sheets(await p.pdf(f'empty-{size}.pdf')), 1)

    # Letters of one's own choice, and nothing before there are any.
    n = await p.js('__said.printed.length')
    await p.press('Skriv ut', '#bk-letters button')
    c.ok('no field before it is asked for', await p.seen('#bk-print-pick'), False)
    await p.click('.bk-kind[data-kind=own] label')
    c.ok('the field is where one writes', await p.ev("document.activeElement.id"), 'bk-print-pick')
    await p.press('Skriv ut', '#bk-print .bk-dialog-foot button')
    c.ok('nothing is printed before there is something to print', (await p.js('__said.printed.length'), await p.ev("document.getElementById('bk-print').open")), (n, True))
    await p.type('#bk-print-pick', 'åäö, Å')
    await p.press('Skriv ut', '#bk-print .bk-dialog-foot button')
    await p.when(f'__said.printed.length === {n + 1}')
    c.ok('those that were asked for', await p.count('#bk-paper .bk-print-block'), 4)

    # No paper with next to nothing on it, however many letters there are.
    for many in (1, 2, 3, 4, 5, 7):
        await p.press('Skriv ut', '#bk-letters button')
        await p.click('.bk-kind[data-kind=own] label')
        await p.type('#bk-print-pick', 'coadgqs'[:many])
        await p.press('Skriv ut', '#bk-print .bk-dialog-foot button')
        await p.when(f"document.querySelectorAll('#bk-paper .bk-print-block').length === {many}")
        c.ok(f'{many} letters: the last paper is written on', await last_paper(p), lambda v: v is None or v > 0.3)
    # An iPad makes its papers after print() has come back, so they stay a while; then the next press puts them away.
    c.ok('the papers stay for the printer', await p.ev("document.documentElement.classList.contains('bk-printing')"))
    await asyncio.sleep(5.2 / driver.FAST)
    await p.press('Stora', '#bk-letters button')
    c.ok('the page is itself again', await p.js("[document.documentElement.classList.contains('bk-printing'), document.getElementById('bk-paper').childNodes.length]"), [False, 0])

    # Safari on an iPad asks back from the second print on, so the box says what to press. Not before the first.
    q = await c.page()
    await writer(q, letters=known('c', 2, 0))
    await q.ev("Object.defineProperty(navigator, 'standalone', { value: false, configurable: true }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true }); 1")
    await q.press('Bokstäver', '.bk-tabs button')
    await q.press('Skriv ut', '#bk-letters button')
    c.lacks('before the first print nothing is said', await q.text('#bk-print'), 'Tillåt')
    await q.press('Skriv ut', '#bk-print .bk-dialog-foot button')
    await q.when('__said.printed.length === 1')
    await q.press('Skriv ut', '#bk-letters button')
    c.has('before the second what to press', await q.text('#bk-print'), 'har blockerats från att skriva ut? Tryck på Tillåt.')
    c.lacks('and nothing stray in the box', await q.text('#bk-print'), 'null', 'undefined')


# ── For everybody ────────────────────────────────────────────────────────────

NAMELESS = """(() => [...document.querySelectorAll('button, a, input, textarea, [role=img], [role=tab], [role=radio]')].filter(e => e.getClientRects().length && !e.closest('header, footer, #menu')).filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && e.labels.length) || (e.querySelector('img') || {}).alt)).map(e => e.outerHTML.slice(0, 90)))()"""
TWICE = "(ids => ids.filter((id, i) => ids.indexOf(id) !== i))([...document.querySelectorAll('[id]')].map(e => e.id))"
SMALL_TARGETS = "[...document.querySelectorAll('#bk button, dialog[open] button')].filter(e => e.getClientRects().length && !e.classList.contains('bk-unseen')).map(e => [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter(q => q[1] < 38 || q[2] < 38)"
CONTRAST = """(() => {
  const rgb = t => (t.match(/[\\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const over = (a, b) => { const k = a[3] === undefined ? 1 : a[3]; return a.slice(0, 3).map((v, i) => v * k + b[i] * (1 - k)); };
  const ground = e => { const list = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n), c = rgb(s.backgroundColor); if (s.backgroundImage !== 'none') return null; if (c.length && c[3] !== 0) { list.push(c); if (c[3] === undefined || c[3] === 1) break; } } return list.reverse().reduce((b, c) => over(c, b), [255, 255, 255]); };
  const bad = [];
  for (const e of document.querySelectorAll('#bk *, dialog[open] *')) {
    if (!e.getClientRects().length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.closest('svg, [disabled], .bk-unseen, [aria-hidden=true]')) continue;
    const s = getComputedStyle(e), g = ground(e); if (!g) continue;
    const c = over(rgb(s.color), g), a = lum(c), b = lum(g), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
    if (r < (big ? 3 : 4.5)) bad.push(e.textContent.trim().slice(0, 24) + ' ' + r.toFixed(2));
  }
  return [...new Set(bad)];
})()"""


@part
async def everybody(c):
    for dark in (False, True):
        p = await c.page(*UPRIGHT)
        await p.dark(dark)
        await p.load()
        ink = await p.js(INK % json.dumps('hej'))
        d = await today(p)
        kim = {'who': 'Kim', 'checked': d - 9, 'letters': {ch: {'level': 3, 'due': d, 'last': d, 'good': 5, 'bad': 0, 'best': {'ink': ink[ch], 'stars': 3, 'day': d}, 'before': {'ink': ink[ch], 'way': 'other', 'kind': 'turn', 'day': d - 9}} for ch in 'hej'}, 'days': [d - 1], 'runs': [[d - 1, 12]]}
        tone = 'dark' if dark else 'light'
        c.ok(f'{tone}: the first page can be read', await p.js(CONTRAST), [])
        await p.load(kim)
        c.ok(f'the theme is {tone}', await p.ev("document.documentElement.dataset.theme"), tone)
        for name in ('I dag', 'Bokstäver', 'Skriv', 'Min handstil'):
            await p.press(name, '.bk-tabs button')
            c.ok(f'{tone}, {name}: everything can be read', await p.js(CONTRAST), [])
            if not dark:
                c.ok(f'{name}: everything has a name', await p.js(NAMELESS), [])
                c.ok(f'{name}: nothing is too small for a finger', await p.js(SMALL_TARGETS), [])
                c.ok(f'{name}: no id twice', await p.js(TWICE), [])
        for how, box_ in (('[aria-label="Inställningar"]', 'bk-settings'), ('[aria-label^="Om sidan"]', 'bk-help'), ('#bk-who', 'bk-writers')):
            await p.click(how)
            await p.when(f"document.getElementById('{box_}').open")
            c.ok(f'{tone}, {box_}: everything can be read', await p.js(CONTRAST), [])
            if not dark:
                c.ok(f'{box_}: everything has a name', await p.js(NAMELESS), [])
                c.ok(f'{box_}: nothing is too small for a finger', [q for q in await p.js(SMALL_TARGETS)], [])
                c.ok(f'{box_}: it fits', await p.js(f"(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('{box_}').getBoundingClientRect())"))
            await p.key('Escape')
            await p.when(f"!document.getElementById('{box_}').open")
        await p.press('I dag', '.bk-tabs button')
        await p.press('Börja', '#bk-today button')
        c.ok(f'{tone}: the exercise can be read', await p.js(CONTRAST), [])
        c.ok(f'{tone}: its paper is {tone}', await p.ev("(c => { const [r, g, b] = (getComputedStyle(c).backgroundColor.match(/[\\d.]+/g) || []).map(Number); return (r + g + b) / 3; })(document.querySelector('.bk-sheet'))"), lambda v: v < 90 if dark else v > 200)


@part
async def large(c):
    """A text one and a half times as large, as a browser may be told to show it: on a phone, too, everything to press is in the window."""
    p = await c.page(*PHONE)
    await writer(p, letters=known('coadgqse', 3), own=['hund'])
    await p.ev("document.documentElement.style.fontSize = '150%'")
    outside = "[...document.querySelectorAll('.bk-top button, .bk-tabs button, #bk-content button')].filter(e => (r => r.width && (r.left < -1 || r.right > innerWidth + 1))(e.getBoundingClientRect())).map(e => e.textContent.trim().slice(0, 30))"
    for tab in ('today', 'letters', 'write', 'mine'):
        await p.ev(f"document.getElementById('bk-tab-{tab}').click()")      # from within the page: it is asked afterwards whether a finger reaches it
        await p.when(f"!document.getElementById('bk-{tab}').hidden")
        c.ok(f'{tab}: nothing outside the window', await p.js(outside), [])
        c.ok(f'{tab}: nor anything to scroll to beside it', await p.ev("(c => c.scrollWidth - c.clientWidth)(document.getElementById('bk-content'))"), lambda n: n <= 1)
    await p.click('#bk-tab-mine')
    await p.shot('large.png')


@part
async def keys(c):
    """Without a pointer: what can be pressed can be reached and pressed."""
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.ev("__hold(); document.querySelector('.bk-tile').focus()")
    await p.key('Enter')
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)")
    await p.ev("[...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.includes('Nu jag')).focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'")
    await p.ev('__go()')
    c.ok('a key presses', True)
    await p.key('Escape')
    await p.press('Bokstäver', '.bk-tabs button')
    await p.ev("[...document.querySelectorAll('#bk-letters button')].find(b => b.textContent.trim() === 'Skriv ut').focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-print').open")
    c.ok('a box takes the focus', await p.ev("document.getElementById('bk-print').contains(document.activeElement)"))
    # What to print is ticked with the arrows, as any row of choices; so is what stands under it.
    await p.ev("document.querySelector('.bk-kind[data-kind=set] input').click()")
    await p.ev("document.querySelector('#bk-print .bk-kind .bk-seg [aria-checked=true]').focus()")
    ticked = "(e => [e.querySelector('[aria-checked=true]').textContent, document.activeElement.textContent, e.querySelectorAll('[aria-checked=true]').length])(document.querySelector('#bk-print .bk-kind .bk-seg'))"
    c.ok('one is ticked', await p.js(ticked), ['Små', 'Små', 1])
    await p.key('ArrowRight')
    c.ok('an arrow ticks the next', await p.js(ticked), ['Stora', 'Stora', 1])
    await p.key('ArrowLeft', 2)
    c.ok('and goes round', await p.js(ticked), ['Siffror', 'Siffror', 1])
    await p.key('Escape')
    c.ok('and gives it back', await p.ev("document.activeElement.textContent.includes('Skriv ut')"))


@part
async def stays(c):
    """The keyboard is never lost: on what is drawn anew it stays, and what is gone hands it on."""
    p = await c.page(touch=False)
    at = "(e => e === document.body ? 'nothing' : e.id || (e.getAttribute('aria-label') || e.textContent).trim())(document.activeElement)"

    async def press(sel, text=None, key='Enter'):
        await p.when(f"BK_DOM.settled() && (b => !!b && (b.focus(), document.activeElement === b))([...document.querySelectorAll({json.dumps(sel)})].find(e => e.getClientRects().length && ({json.dumps(text)} === null || e.textContent.trim() === {json.dumps(text)})))", f'the keyboard on {text or sel}')
        await p.key(key)

    # The first page, from beginning to end without a pointer.
    await p.load()
    await p.ev("document.getElementById('bk-who-field').focus()")
    await p.key('Tab')
    c.ok('from the name to the hand', await p.ev(at), 'Vänster')
    await p.ev("document.getElementById('bk-who-field').focus()")
    await p.call('Input.insertText', {'text': 'Kim'})
    c.ok('an iPad\'s keyboard says that there is more', await p.ev("document.getElementById('bk-who-field').enterKeyHint"), 'next')
    await p.key('Enter')
    c.ok('Return goes on to what is still to be said', await p.ev(at), 'Vilken hand skriver du med?')
    await p.key('ArrowRight', 2)
    c.ok('the arrows choose', [await p.ev(at), await p.count('#bk-hands [aria-checked=true]')], ['Höger', 1])
    await press('#bk-who-field')
    await home(p)
    c.ok('and with that Return begins', [await p.js('[BK.inspect().me.who, BK.inspect().me.left]'), await p.ev(at)], [['Kim', False], 'bk-tab-today'])

    await writer(p, letters=known('co', 4), days=3)
    await p.press('Bokstäver', '.bk-tabs button')
    await press('#bk-letters .bk-seg button', 'Små', 'ArrowRight')
    await p.key('ArrowRight')
    c.ok('from set to set', [await p.ev(at), await p.count('#bk-letters .bk-tile')], ['Siffror', 10])
    await press('#bk-letters button', 'Välj flera')
    c.ok('to the first that can be picked out', await p.ev(at), lambda t: t.startswith('Ettan') or t.startswith('Siffran'))
    await press('.bk-picking button', 'Avbryt')
    c.ok('and back', await p.ev(at), 'Välj flera')

    # An exercise: the buttons change under the keyboard.
    await p.ev('__hold()')
    await press('.bk-tile')
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)")
    await p.ev('__hold(1000)')
    await press('#bk-acts button', 'Långsamt')
    c.ok('the same button', await p.ev(at), 'Långsamt')
    await p.ev('__hold(1000)')
    await press('#bk-acts button', 'Nu jag')
    c.ok('or what comes instead of it', await p.ev(f"document.getElementById('bk-stage').contains(document.activeElement)"))
    await p.ev('__go()')
    await press('[aria-label="Avsluta övningen"]')
    await home(p)
    await p.ev('new Promise(r => requestAnimationFrame(() => setTimeout(r)))')      # (a browser takes the keyboard off what is hidden a moment later)
    c.ok('out of it again', await p.ev(at), 'bk-tab-letters')

    # The ring round what has the keyboard is for whoever uses the keyboard. (Safari shows it to a finger, too, where a box has been opened.)
    ring = "[document.getElementById('bk-settings').contains(document.activeElement), getComputedStyle(document.activeElement).outlineStyle]"
    await in_settings(p)
    c.ok('no ring for whoever points', await p.js(ring), [True, 'none'])
    await p.key('Tab')
    await p.ev("document.querySelector('#bk-settings [aria-label=\"Visa översikten\"]').focus()")
    c.ok('one for whoever does not', await p.js(ring), [True, 'solid'])
    # (What Safari does: the browser goes on wanting its ring while somebody points. An event of the page's own is not one the browser goes by.)
    await p.ev("document.dispatchEvent(new PointerEvent('pointerdown'))")
    c.ok('nor where the browser itself would have drawn one', [await p.ev("document.activeElement.matches(':focus-visible')"), *await p.js(ring)], [True, True, 'none'])
    await p.key('Shift')
    c.ok('and it is back with the next key', await p.js(ring), [True, 'solid'])

    # Settings are drawn anew while a box lies over them.
    await press('[aria-label="Visa översikten"]')
    await p.when("document.getElementById('bk-over').open")
    await p.ev("(b => { b.replaceWith(b.cloneNode(true)); })(document.querySelector('#bk-settings [aria-label=\"Visa översikten\"]'))")
    await press('#bk-over [aria-label="Stäng"]')
    await p.when(f"{at} === 'Visa översikten'", 'the keyboard on what had opened the box')
    c.ok('a box gives it back, too, to what has been drawn anew', True)
    await p.key('Escape')

    # Enter that is held down is one press.
    if p.browser.pencil:
        await p.ev("document.getElementById('bk-tab-letters').focus(); window.__n = 0; document.getElementById('bk-tab-letters').addEventListener('click', () => __n++)")
        for again in (False, True, True):
            await p.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13, 'text': '\r', 'autoRepeat': again})
        await p.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13})
        c.ok('held down, it presses once', await p.ev('__n'), 1)


# A tablet's keyboard, that lies over the window: the browser tells of it by window.visualViewport. __covers(400) is one 400 px high,
# with what is seen moved 30 px down by __covers(400, 30), as Safari does for a field that would have been under it.
GLASS = """(() => {
  const real = window.visualViewport, glass = new EventTarget(), more = {};
  for (const k of ['width', 'height', 'offsetTop', 'offsetLeft', 'pageTop', 'pageLeft', 'scale']) Object.defineProperty(glass, k, { get: () => (k in more ? more[k] : real[k]) });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: glass });
  let all = 0;
  window.__covers = (high, top = 0, scale = 1, less = 0) => {
    all = all || innerHeight;      // (not the window's height yet when this is read)
    Object.assign(more, { height: all - high, offsetTop: top, scale });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => all - less });
    for (const what of ['resize', 'scroll']) glass.dispatchEvent(new Event(what));
  };
})()"""


@part
async def typing(c):
    """What is typed in, and what to press next, are seen above a tablet's own keyboard, which lies over the window."""
    async def one(size, keys):
        w, h = size
        p = await c.page(w, h)
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': GLASS})
        await writer(p, letters=known('hund', 3), own=['hund'])
        where = "((...all) => all.map(s => (r => [Math.round(r.top), Math.round(r.bottom)])(document.querySelector(s).getBoundingClientRect())))"

        async def look(box, field, *more):
            """The box in the middle; then with the keyboard up, twice; and in the middle again."""
            at = where + f"('{box}', '{field}'{''.join(', ' + repr(m) for m in more)})"
            await p.click(field)
            await p.when(f"document.activeElement === document.querySelector('{field}')")
            before = await p.js(at)
            for top in (0, 30):
                await p.ev(f'__covers({keys}, {top})')
                over, under = top, top + h - keys
                (a, b), (f, g), *rest = await p.js(at)
                name = f'{box} at {w} x {h}, {top} px down'
                c.ok(f'{name}: the box is in what is seen', a >= over and b <= under)
                if h - keys < 260:      # next to nothing: the field, and the rest where the finger moves it to
                    c.ok(f'{name}: the field too', f >= over and f + 40 <= under and await p.ev(f"(e => (r => document.elementFromPoint(r.left + 20, r.top + 20) === e)(e.getBoundingClientRect()))(document.querySelector('{field}'))"))
                    c.ok(f'{name}: the rest can be come to', await p.ev(f"(d => {{ d.scrollTop = 1e5; const ok = getComputedStyle(d).overflowY === 'auto' && d.lastElementChild.getBoundingClientRect().bottom <= {under}; d.scrollTop = 0; return ok; }})(document.querySelector('{box}'))"))
                else:
                    c.ok(f'{name}: the field too, or three rows of it', f >= over and min(g, f + 90) <= under)
                    c.ok(f'{name}: and the buttons', all(q >= over and r <= under for q, r in rest))
            await p.ev(f'__covers({keys}, {keys - 60}, 1, {keys - 60})')
            c.ok(f'{box} at {w} x {h}: also where the browser counts the window as so much less high', await p.ev("document.documentElement.className.includes('bk-typing')"))
            await p.ev(f'__covers({keys}, 0, 1.6)')
            c.ok(f'{box} at {w} x {h}: made larger with two fingers it stays where it is', await p.js(at + '[0]'), before[0])
            await p.ev(f'__covers({h - 46})')
            c.ok(f'{box} at {w} x {h}: nor is it put into a strip', await p.js(at + '[0]'), before[0])
            await p.ev(f'__covers({keys}, 0)')
            await p.ev('__covers(0)')
            c.ok(f'{box} at {w} x {h}: with the keyboard gone it is where it was', [await p.js(at + '[0]'), await p.ev('document.documentElement.className')], lambda got: got[0] == before[0] and 'bk-t' not in got[1])

        await p.press('Skriv', '.bk-tabs button')
        await p.press('Egna ord', '#bk-write button')
        await p.when("document.getElementById('bk-own').open")
        (f, g), (a, b), (_, foot) = await p.js(where + "('#bk-own-field', '#bk-own .bk-dialog-body', '#bk-own-go')")
        c.ok(f'at {w} x {h} all of the field is there from the start, three rows or more, and the buttons', [f >= a and g <= b, g - f >= 76, foot <= h], [True] * 3)
        await look('#bk-own', '#bk-own-field', '#bk-own .bk-dialog-head', '#bk-own-keep', '#bk-own-go')
        await p.click('#bk-own [aria-label="Stäng"]')
        await p.press('Bokstäver', '.bk-tabs button')
        await p.press('Skriv ut', '#bk-letters button')
        await p.when("document.getElementById('bk-print').open")
        await p.click('#bk-print input[value="own"]')
        await look('#bk-print', '#bk-print-pick', '#bk-print .bk-dialog-head', '#bk-print-foot button')
        await p.click('#bk-print [aria-label="Stäng"]')
        await in_settings(p)
        await look('#bk-settings', '#bk-set-who', '#bk-settings .bk-dialog-head')
    await asyncio.gather(*(one(*a) for a in ((PAD, 400), (UPRIGHT, 340), (PHONE, 336), (SMALL, 260), (SIDE, 200), (SMALLSIDE, 190), ((750, 280), 150))))


@part
async def undo_keys(c):
    """Cmd-Z and Ctrl-Z take back the last stroke, wherever there is one to take back."""
    p = await c.page()
    await writer(p, letters=known('hund', 3), own=['hund'])
    press = "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', %s: true, bubbles: true, cancelable: true }))"
    strokes = 'p.cells.reduce((n, c) => n + c.strokes.length, 0)'
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when('!!BK.inspect().stage')
    runs = await p.js("__pens('hund', 0)")
    for run in runs[:3]:
        await p.stroke(run)
    c.ok('it is taken by the page', await p.ev(press % 'metaKey'), False)
    c.ok('one stroke', await p.stage(strokes), 2)
    await p.ev(press % 'ctrlKey')
    c.ok('and one more', await p.stage(strokes), 1)
    await p.ev("BK_HELP.open('word'); 1")
    await p.ev(press % 'metaKey')
    c.ok('not behind a box that is open', await p.stage(strokes), 1)
    await p.key('Escape')
    await p.when("!document.getElementById('bk-help').open")
    c.ok('Esc shut the box, and not the exercise', await p.js('!!BK.inspect().stage'))
    await p.key('Escape')
    await home(p)
    c.ok('on the first page the browser has it', await p.ev(press % 'metaKey'), True)
    # In the boxes, where the button is called something else.
    await p.click('#bk-tab-letters')
    await p.click('.bk-tile[aria-label^="Lilla k,"]')
    await skip_film(p)
    await p.press('Skriv själv')
    await p.when("document.getElementById('bk-say-head').textContent === 'Skriv k själv'")
    await p.stroke((await p.js("__pen('k', 0)"))[0])
    await p.ev(press % 'metaKey')
    c.ok('in a box', await p.stage(strokes), 0)


@part
async def topics(c):
    """Help opens at what is going on, and has a way to each of its parts."""
    p = await c.page()
    await writer(p, letters=known('hund', 3), own=['hund'])
    at_top = "(body => (e => e && e.id.replace('bk-h-', ''))([...body.querySelectorAll('section[id]')].find(s => s.getBoundingClientRect().bottom > body.getBoundingClientRect().top + 40)))(document.getElementById('bk-help-body'))"
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when('!!BK.inspect().stage')
    await p.stroke((await p.js("__pens('hund', 0)"))[0])
    await p.click('#bk-stage-help')
    c.ok('on a row, about rows', await p.js(at_top), 'word')
    await p.shot('help-word.png')
    await p.click('#bk-help [aria-label="Stäng"]')
    c.ok('and the row is as it was', await p.stage('p.cells[0].strokes.length'), 1)
    await p.key('Escape')
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla k,"]')
    await p.click('#bk-stage-help')
    c.ok('in a lesson, about lessons', await p.js(at_top), 'letter')
    c.ok('each mark has its picture', await p.js("[...document.querySelectorAll('#bk-help [data-pic]')].map(e => { const c = e.querySelector('canvas'); return !!e.querySelector('.bk-meter') || (!!c && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)); })"), [True] * 6)
    await p.key('Escape')
    await p.key('Escape')
    await home(p)
    await p.click('[aria-label^="Om sidan"]')
    names = await p.js("[...document.querySelectorAll('#bk-toc button')].map(b => b.textContent)")
    c.ok('the contents are the headings', names, await p.js("[...document.querySelectorAll('#bk-help section[id] h3')].map(e => e.textContent)"))
    for name in names[:-1]:
        await p.press(name, '#bk-toc button')
        c.ok(f'to {name}', await p.js(f"(r => r.top >= document.getElementById('bk-help-body').getBoundingClientRect().top - 1 && r.bottom < innerHeight && document.activeElement.textContent === {json.dumps(name)})([...document.querySelectorAll('#bk-help h3')].find(e => e.textContent === {json.dumps(name)}).getBoundingClientRect())"))
        await p.ev("document.getElementById('bk-help-body').scrollTop = 0")


@part
async def private(c):
    """Nothing that is written leaves the page."""
    p = await c.page()
    asked = []
    heard = p.heard

    def listen(r):
        if r['method'] == 'Network.requestWillBeSent':
            asked.append(r['params']['request']['url'])
        heard(r)
    p.heard = listen
    await writer(p, own=['hund'])
    await at_rest(p)
    c.ok('everything comes from the site itself', [u for u in asked if not u.startswith((driver.ORIGIN, 'data:', 'blob:'))], [])
    asked.clear()
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    await p.write_word('hund')
    await p.when("document.querySelectorAll('.bk-meter').length")
    # (what the browser itself may ask for now is the page's description as an app, and its picture)
    c.ok('and nothing is asked for while somebody writes', [u for u in asked if not u.startswith(('data:', 'blob:')) and not re.search(r'webmanifest|bokstaver-icon', u)], [])


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
