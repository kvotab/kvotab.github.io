#!/usr/bin/env python3
"""winnetkakort.html in a real browser, played the way a child plays it.

The practice itself, the piles, the settings, the people, the key pad, the
phones, the full window and the sounds. What is around the practice (the day's
cards, the pause, the piles of one's own, the file and so on) is in
test-ui-more.py; driver.py has what the two share, and says how they run.

Start a server on the repository root and headless Chrome, by default on
ports 8847 and 9347 (WK_HTTP_PORT and WK_CDP_PORT for others; check them first
with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use ports too):

    python3 resources/tests/serve.py 8847
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9347 --no-first-run --mute-audio \\
      --user-data-dir=/tmp/wktest --disable-gpu about:blank

    python3 winnetkakort/tests/test-ui.py            # or some parts by name

With WK_SHOTS=<folder> it saves screenshots and the printed cards as a PDF.
Exit status is 0 when every check passes.
"""
import json

from driver import main, swedish

# What of the site's chrome and the page bar is on screen, and where the page starts.
CHROME = """(() => {
  const shown = sel => { const e = document.querySelector(sel); return !!e && e.checkVisibility(); };
  const c = document.querySelector('.content').getBoundingClientRect();
  return { header: shown('body > header'), footer: shown('body > footer'), menu: shown('body > .nav-toggle'),
           brand: shown('.wk-brand'), theme: shown('.wk-top-end > .theme-toggle'), full: shown('#wk-home .wk-fullbtn'),
           top: Math.round(c.top), fills: Math.round(c.height) === innerHeight,
           full_class: document.documentElement.classList.contains('wk-full') };
})()"""

# Whether the practice view fits the screen: the card, the key pad, what scrolls.
FIT = """(() => {
  const b = id => document.getElementById(id).getBoundingClientRect();
  const pad = document.getElementById('wk-numpad');
  const s = document.getElementById('wk-scroll');
  const d = b('wk-deck');
  const middle = e => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2 / 6); };
  return { vh: innerHeight, deck: Math.round(d.bottom), deckTop: Math.round(d.top), deckH: Math.round(d.height),
           ratio: Math.round(d.width / d.height * 100) / 100,
           pad: pad.hidden ? null : Math.round(b('wk-numpad').bottom),
           scroll: s.scrollHeight, sideways: s.scrollWidth - s.clientWidth,
           scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
           oneLine: new Set([...document.getElementById('wk-eq').children].map(middle)).size === 1,
           barRows: new Set([...document.querySelector('.wk-bar').children].filter(e => e.checkVisibility()).map(middle)).size };
})()"""

# What a page gets on a phone once the browser's own bars have taken their
# share: an iPhone 13 in Safari upright and on its side, an iPhone SE (the
# smallest iPhone in use) both ways, and a small Android phone in Chrome.
PHONES = [(390, 664, 'iPhone upright'), (844, 340, 'iPhone on its side'),
          (375, 548, 'iPhone SE upright'), (667, 325, 'iPhone SE on its side'),
          (360, 560, 'small Android upright')]

# Whether a tap can zoom the page, and whether the page itself can move.
STILL = """(() => {
  const css = e => getComputedStyle(e);
  const fields = [...document.querySelectorAll('#wk-home select, input[type=text], textarea')];
  return { smallest: Math.min(...fields.map(f => parseFloat(css(f).fontSize))), fields: fields.length,
           touch: css(document.documentElement).touchAction,
           html: css(document.documentElement).overflow, body: css(document.body).position,
           overscroll: [css(document.documentElement).overscrollBehaviorY, css(document.getElementById('wk-scroll')).overscrollBehaviorY],
           sideways: css(document.getElementById('wk-scroll')).overflowX };
})()"""


async def rounds(page):
    await page.load()

    # --- the home view -------------------------------------------------------
    await page.no_errors('no script errors on load')
    page.check('Utseende is the last of the settings: on a phone its twenty looks are a long way to scroll past',
               await page.ev("[...document.querySelectorAll('#wk-settings legend')].map(l => l.textContent).pop()"), 'Utseende')
    page.check('52 piles in six groups and a seventh for one\'s own, and no "svåra kort" before anything is missed',
               await page.ev("[document.querySelectorAll('.wk-tile').length, document.querySelectorAll('.wk-group').length]"), [52, 7])
    page.check('nothing chosen: Börja öva and Skriv ut are off',
               await page.ev("[document.getElementById('wk-start').disabled, document.getElementById('wk-print-btn').disabled]"), [True, True])
    await page.choose('t7')
    page.check('choosing the 7:ans tabell', await page.text('#wk-selbar-text'), '7:ans tabell · 10 kort')
    page.check('the tile says it is chosen', await page.ev("document.querySelector('[data-set=t7]').getAttribute('aria-pressed')"), 'true')
    page.check('its example is a card from it', await page.text('[data-set=t7] .wk-tile-eg'), '7 · 7 = ?')
    page.check('the settings as they start', await page.text('#wk-settings-sum'), 'Skriv svaret · snabbt inom 5 s · 20 kort per omgång')
    page.check('no horizontal scroll at 1400 px', await page.ev("document.documentElement.scrollWidth - document.documentElement.clientWidth"), 0)
    await page.shot('home.png')

    # --- a clean round: all right, first time ---------------------------------
    await page.start()
    r = await page.round()
    page.check('the round is the ten cards, one at a time', [r['n'], r['i']], [10, 0])
    page.check('the answer is typed straight into the card',
               await page.ev("document.activeElement.id + ' ' + document.getElementById('wk-eq').contains(document.activeElement)"), 'wk-input true')
    page.check('the back, with the answer, is hidden from a screen reader until the card turns',
               await page.ev("[document.getElementById('wk-back').getAttribute('aria-hidden'), document.getElementById('wk-front').getAttribute('aria-hidden')]"),
               ['true', 'false'])
    page.check('the practice view says where we are', await page.text('#wk-round-count'), 'Kort 1 av 10')
    under = await page.js("""[...document.querySelectorAll('#wk-deck > .wk-under')].map(u => {
      const paper = getComputedStyle(u, '::before');
      return [getComputedStyle(u).opacity, paper.backgroundImage.startsWith('linear-gradient'), u.getAttribute('aria-hidden')];
    })""")
    page.check('under the card, two cards of the pile: opaque paper with its band, what shows while the card turns',
               under, [['1', True, 'true'], ['1', True, 'true']])
    bands = await page.js("""(() => {
      const stops = getComputedStyle(document.querySelector('#wk-deck > .wk-under'), '::before').backgroundImage.match(/[\\d.]+px/g) || [];
      return [parseFloat(getComputedStyle(document.getElementById('wk-band-front')).height), parseFloat(stops[stops.length - 1])];
    })()""")
    page.check('the card’s band lines up with theirs', abs(bands[0] - bands[1]) < 0.5 and 24 <= bands[0] <= 34)
    await page.shot('practice.png')
    after = await page.play_card(advance=False)
    page.check('a quick right answer goes to Kan', [after['kan'], after['ova']], [1, 0])
    page.check('the card has turned, and the back is what a screen reader finds',
               await page.ev("[document.getElementById('wk-card').dataset.side, document.getElementById('wk-back').getAttribute('aria-hidden')]"),
               ['back', 'false'])
    page.check('it says so', await page.text('#wk-feedback'), 'Rätt!')
    await page.shot('practice-back.png')
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 1)
    page.check('one of ten done, and the line over the card has come as far', [await page.text('#wk-round-count'), await page.ev("document.getElementById('wk-line').style.width")], ['Kort 2 av 10', '10%'])
    await page.play_round()
    page.check('a pile grows by a slip for each card, up to six', await page.ev("document.querySelectorAll('#wk-pile-kan .wk-pile-stack > span').length"), 6)
    page.check('all ten in Kan', [await page.text('#wk-sum-title'), await page.text('#wk-sum-kan'), await page.text('#wk-sum-ova')],
               ['Alla kort hamnade i Kan-högen!', '10', '0'])
    page.check('the time is the first record for the pile', (await page.text('#wk-sum-time')).endswith('Det är ditt rekord för den här högen.'))
    me = await page.kept()
    page.check('the record is kept', me['best'].get('t7', 0) > 0)
    page.check('each fact is kept: right once, never wrong, on the first step', me['facts']['mul:7:7'] | {'t': 0, 'd': ''},
               {'n': 1, 'w': 0, 's': 1, 't': 0, 'd': '', 'b': 1})
    page.check('never missed and right once is "kan"', await page.ev("WK.inspect().status('mul:7:7')"), 'kan')
    await page.shot('summary.png')
    await page.act('wk:home')
    page.check('the tile shows it', (await page.text('[data-set=t7] .wk-tile-meta')).startswith('10 kort · 10 kan · rekord 0:0'))
    page.check('and its meter is full', await page.ev("document.querySelector('[data-set=t7] .wk-meter-kan').style.width"), '100%')

    # --- the progress grid -----------------------------------------------------
    await page.ev("document.querySelector('[data-grid=ganger]').click()")
    page.check('the times grid: 10 of 100 known, the 7 column',
               await page.ev("[document.getElementById('wk-grid-sum').textContent.slice(0, 18), [...document.querySelectorAll('.wk-cell[data-status=kan]')].map(c => c.dataset.key).join(' ')]"),
               ['Du kan 10 av 100. ', ' '.join(f'mul:{k}:7' for k in range(1, 11))])
    await page.ev("document.querySelector('.wk-cell[data-key=\"mul:6:7\"]').click()")
    page.check('a cell tells its story', await page.ev("document.getElementById('wk-grid-caption').textContent.replace(/\\d+,\\d(?= s$)/, 'T')"),
               '6 · 7 = 42 · kan · övat en gång, inga fel · senast i dag på T s')
    page.check('the minus and division grids are whole',
               [await page.ev("(document.querySelector('[data-grid=minus]').click(), document.querySelectorAll('.wk-cell').length)"),
                await page.ev("(document.querySelector('[data-grid=delat]').click(), document.querySelectorAll('.wk-cell').length)")], [81, 90])

    # --- a wrong answer, and the Öva mer pile ------------------------------------
    await page.start('t3')
    first = (await page.round())['key']
    after = await page.play_card('999', advance=False)
    page.check('a wrong answer goes to Öva mer', [after['kan'], after['ova']], [0, 1])
    page.check('the right answer is shown and Nästa kort waits, focused',
               await page.ev("[document.getElementById('wk-feedback').textContent.startsWith('Inte riktigt – rätt svar är '), document.activeElement.id]"),
               [True, 'wk-next'])
    page.check('the back says what was typed', await page.text('#wk-verdict'), 'Du skrev 999')
    page.check('and under it is a way to think, by that name', await page.ev("(h => [!h.hidden, h.querySelector('.wk-hint-head').textContent, !!h.querySelector('.wk-hint-text')])(document.getElementById('wk-hint'))"), [True, 'Så kan du tänka', True])
    await page.shot('practice-wrong.png')
    # A right answer goes on after 1.1 s, a slow one after 3: a wrong one never does.
    await page.skip(60000)
    page.check('a wrong card does not move on by itself', await page.until("WK.inspect().round.phase !== 'feedback'", True, seconds=1), False)
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 1)
    await page.play_round()
    page.check('the summary lists the card to practise', await page.ev("document.querySelectorAll('.wk-chip').length"), 1)
    page.check('a round with a miss sets no record', (await page.me())['best'].get('t3'), None)
    page.check('missed is "öva mer"', await page.ev(f"WK.inspect().status('{first}')"), 'ova')
    page.check('the first button offers the Öva mer pile', await page.ev("document.activeElement.textContent"), 'Öva på kortet igen')
    await page.act('wk:home')
    page.check('back home, the missed card is in "Mina svåra kort"',
               [await page.ev("document.querySelectorAll('.wk-group').length"), await page.text('[data-set=svara] .wk-tile-meta')], [8, '1 kort'])
    await page.start('svara')
    page.check('"Mina svåra kort" is that card', [(await page.round())['key'], (await page.round())['n']], [first, 1])
    await page.play_round()
    page.check('right once after a miss is "på gång"', await page.ev(f"WK.inspect().status('{first}')"), 'nara')
    await page.act('wk:repeat')
    await page.play_round()
    page.check('twice in a row is "kan"', await page.ev(f"WK.inspect().status('{first}')"), 'kan')

    # --- Öva på de … korten igen -------------------------------------------------
    await page.act('wk:home')
    await page.start('d4')
    await page.play_round(wrong={0, 1})
    page.check('two missed', await page.text('#wk-sum-ova'), '2')
    await page.act('wk:again')
    await page.phase('answer')
    page.check('the next round is just those two, and says so', [(await page.round())['n'], await page.text('#wk-round-title')], [2, 'Öva mer · Delat med 4'])
    await page.play_round()
    page.check('the Öva mer pile is empty', await page.text('#wk-sum-title'), 'Alla kort hamnade i Kan-högen!')
    page.check('two cards in no time are no record for the pile', ['ekord' in await page.text('#wk-sum-time'), (await page.me())['best'].get('d4')], [False, None])
    await page.no_errors('no script errors while practising')


async def slow(page):
    """The hint, the time limit, and what is no answer."""
    await page.load()
    await page.start('sp')
    await page.act('wk:hint')
    page.check('the hint shows a way to think and a picture',
               await page.ev("[!document.getElementById('wk-hint').hidden, !!document.querySelector('#wk-hint svg'), document.querySelector('[data-on-click=\"wk:hint\"]').disabled]"),
               [True, True, True])
    await page.shot('practice-hint.png')
    after = await page.play_card(advance=False)
    page.check('right with the hint goes to Öva mer', [after['kan'], after['ova']], [0, 1])
    page.check('and says why', 'tipset' in await page.text('#wk-feedback'))
    await page.turned()
    await page.key('Enter')
    await page.act('wk:quit')
    page.check('Avsluta goes home', await page.js("[document.getElementById('wk-home').hidden, WK.inspect().round]"), [False, None])
    await page.setting('limit', '3')
    await page.start()
    await page.skip(2000)
    after = await page.play_card(advance=False)
    page.check('two seconds are within a limit of three', [after['kan'], after['ova']], [1, 0])
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 1)
    await page.skip(3300)
    after = await page.play_card(advance=False)
    page.check('right but slower than the limit goes to Öva mer', [after['kan'], after['ova']], [1, 1])
    page.check('and says how long it took', await page.ev("/^Rätt, men det tog 3,\\d sekunder/.test(document.getElementById('wk-feedback').textContent)"))
    page.check('the timer bar is there', await page.ev("document.getElementById('wk-timer').hidden"), False)
    await page.skip(2000)
    page.check('two seconds later the card is still there, to be looked at', await page.until('WK.inspect().round.i', 2, seconds=1), 1)
    await page.skip(1100)
    page.check('and after three it goes on by itself', await page.until('WK.inspect().round.i', 2), 2)
    await page.act('wk:quit')
    await page.setting('limit', '0')
    await page.start()
    page.check('with no time limit there is no timer bar', await page.ev("document.getElementById('wk-timer').hidden"))
    await page.skip(60000)
    after = await page.play_card(advance=False)
    page.check('and a minute is not too long', [after['kan'], after['ova']], [1, 0])
    await page.skip(1100)
    page.check('a right answer goes on by itself after a second', await page.until('WK.inspect().round.i', 1), 1)
    await page.act('wk:quit')
    await page.setting('limit', '5')

    # --- not a number -----------------------------------------------------------
    await page.start('t2')
    await page.ev("document.activeElement.blur()")
    await page.type('4')
    page.check('a digit goes into the answer though the keyboard was on nothing', await page.ev("[document.getElementById('wk-input').value, document.activeElement.id]"), ['4', 'wk-input'])
    await page.key('Backspace')
    await page.type('abc')
    page.check('letters are not typed into the answer', await page.ev("document.getElementById('wk-input').value"), '')
    await page.key('Enter')
    page.check('an empty answer is asked for, not marked', [await page.text('#wk-feedback'), (await page.round())['phase']], ['Skriv ditt svar först.', 'answer'])
    await page.type('1,2,3')
    await page.key('Enter')
    page.check('nor is what is no number', [await page.text('#wk-feedback'), (await page.round())['phase']], ['Det där är inget tal. Skriv svaret med siffror.', 'answer'])
    await page.key('Backspace')
    page.check('and that is said until something else is written', await page.until("document.getElementById('wk-feedback').textContent", ''), '')
    await page.act('wk:quit')
    await page.no_errors()


async def answers(page):
    """Decimals and negatives as typed, a pile larger than a round, the forms and the signs."""
    await page.load()
    await page.setting('count', '0')
    for pile, label in (('bdp', 'decimal comma'), ('neg', 'minus as a hyphen'), ('tiop', 'tenths and hundredths')):
        await page.start(pile)
        await page.play_round()
        page.check(f'{label}: the whole {pile} pile, typed, all right', [await page.text('#wk-sum-kan'), await page.text('#wk-sum-ova')],
                   [str(await page.ev(f"WK_SETS.setById['{pile}'].facts.length")), '0'])
        await page.act('wk:home')
    keyboard = []
    for pile in ('t7', 'neg'):
        await page.start(pile)
        keyboard.append(await page.ev("document.getElementById('wk-input').inputMode"))
    page.check('a phone gets its number keys, and the whole keyboard where a minus may be needed: an iPhone has none among the numbers', keyboard, ['decimal', 'text'])
    while (await page.round())['answer'] >= 0:
        await page.play_card()
    before = (await page.round())['kan']
    after = await page.play_card(swedish((await page.round())['answer']).replace('-', '−'), advance=False)
    page.check('the true minus sign is read too', after['kan'], before + 1)
    await page.act('wk:quit')

    # --- a big pile starts with what needs practice --------------------------------
    await page.ev("""(() => {
      const s = JSON.parse(localStorage.getItem('winnetkakort.v1'));
      for (const k of ['mul:3:4', 'mul:6:8', 'mul:9:7']) s.profiles.p1.facts[k] = { n: 2, w: 2, s: 0, t: 4000, d: '2026-09-30' };
      localStorage.setItem('winnetkakort.v1', JSON.stringify(s)); })()""")
    await page.reload()
    await page.setting('count', '10')
    await page.start('tall')
    keys = await page.js('WK.inspect().keys')
    page.check('ten of the hundred, and the three missed ones are among them', [len(keys), all(k in keys for k in ['mul:3:4', 'mul:6:8', 'mul:9:7'])], [10, True])
    await page.play_round()
    page.check('and all right they are no record: the pile has ninety more', ['ekord' in await page.text('#wk-sum-time'), (await page.me())['best'].get('tall')], [False, None])
    page.check('what comes next is another ten of them', await page.js("[...document.querySelectorAll('#wk-sum-actions button')].map(b => b.textContent)"), ['En omgång till', 'Välj andra kort'])
    await page.act('wk:home')
    await page.setting('count', '20')
    await page.no_errors()


async def forms(page):
    await page.load()
    await page.setting('form', 'saknat')
    await page.setting('signs', 'kryss')
    page.check('× in the tiles once chosen', await page.text('[data-set=t7] .wk-tile-eg'), '7 × 7 = ?')
    await page.start('t6')
    seen, misplaced = set(), []
    page.check('× on the card too', await page.text('#wk-eq .wk-sym'), '×')
    for _ in range(10):
        r = await page.round()
        seen.add(r['form'])
        where = await page.ev("[...document.getElementById('wk-eq').children].findIndex(e => e.id === 'wk-input')")
        if where != {'a': 0, 'b': 2}.get(r['form']):
            misplaced.append((r['key'], r['form'], where))
        await page.play_card()
    page.check('"Saknat tal": never the plain result', seen <= {'a', 'b'})
    page.check('"Saknat tal": the box stands where the missing number is', misplaced, [])

    # --- turn the card over (Vänd kortet) ---------------------------------------------
    await page.need("!document.getElementById('wk-summary').hidden")
    await page.act('wk:home')
    await page.setting('form', 'vanlig')
    await page.setting('signs', 'punkt')
    await page.setting('mode', 'vand')
    await page.start('t5')
    page.check('no answer box, a question mark', await page.ev("[!!document.getElementById('wk-input'), document.querySelector('#wk-eq .wk-blank-q').textContent]"), [False, '?'])
    await page.key(' ')
    await page.flipped()
    page.check('Space turns the card; the child says which pile',
               await page.ev("[document.getElementById('wk-card').dataset.side, [...document.querySelectorAll('#wk-actions button')].map(b => b.textContent).join(' | ')]"),
               ['back', '← Öva mer | Kan →'])
    await page.shot('flip-judge.png')
    for n, press in enumerate(('ArrowRight', 'ArrowLeft', 'k', 'ö')):
        await page.key(press)
        await page.need('WK.inspect().round.i', n + 1)
        await page.phase('answer')
        await page.key('Enter' if n else ' ')
        await page.flipped()
    r = await page.round()
    page.check('→, ← , K and Ö sort the cards', [r['kan'], r['ova'], r['i']], [2, 2, 4])
    await page.key('ArrowRight')
    await page.need('WK.inspect().round.i', 5)
    await page.phase('answer')
    await page.click('#wk-deck')
    await page.flipped()
    await page.click('#wk-pile-kan')
    await page.need('WK.inspect().round.i', 6)
    await page.phase('answer')
    page.check('a press on the card turns it, and one on a pile puts it there', [(await page.round())[k] for k in ('kan', 'ova')], [4, 2])
    await page.key('t')
    await page.act('wk:flip')
    await page.flipped()
    page.check('with the hint, Kan is off', await page.ev("document.querySelector('[data-kan=\"1\"]').disabled"))
    await page.key('ArrowRight')
    await page.click('#wk-pile-kan')
    page.check('and neither → nor the pile puts it there', [(await page.round())[k] for k in ('phase', 'kan')], ['judge', 4])
    await page.click('#wk-pile-ova')
    page.check('the other pile takes it', [await page.until('WK.inspect().round.i', 7), (await page.round())['ova']], [7, 3])
    for n in range(7, 10):
        await page.need('WK.inspect().round.i', n)
        await page.phase('answer')
        await page.key(' ')
        await page.flipped()
        await page.key('ArrowRight')
    await page.need("!document.getElementById('wk-summary').hidden")
    page.check('nor does it tell of seconds, only of the hint', await page.js("[...document.querySelectorAll('.wk-chip')].map(c => (c.querySelector('.wk-chip-typed') || { textContent: '' }).textContent)"), ['', '', '(med tips)'])
    page.check('Vänd kortet keeps no time and no record', [await page.text('#wk-sum-time'), (await page.me())['best']], ['', {'t6': (await page.me())['best']['t6']}])
    await page.no_errors()


async def pad(page):
    await page.load()
    await page.setting('pad', 'pa')
    await page.start('neg')
    page.check('the key pad, and no system keyboard over it',
               await page.ev("[!document.getElementById('wk-numpad').hidden, document.querySelectorAll('#wk-numpad button').length, document.getElementById('wk-input').inputMode]"),
               [True, 14, 'none'])
    ans = (await page.round())['answer']
    for ch in swedish(abs(ans)):
        await page.click(f"#wk-numpad [data-key=\"{'comma' if ch == ',' else ch}\"]")
    if ans < 0:
        await page.click('#wk-numpad [data-key=minus]')
    page.check('the keys write the answer, the minus key in front', await page.ev("document.getElementById('wk-input').value"), ('−' if ans < 0 else '') + swedish(abs(ans)))
    page.check('and leave the keyboard in it', await page.ev("document.activeElement.id"), 'wk-input')
    await page.click('#wk-numpad [data-key=ok]')
    await page.phase('feedback')
    page.check('OK answers', (await page.round())['kan'], 1)
    since = await page.ev('performance.now()')
    await page.click('#wk-numpad [data-key=ok]')
    await page.need('WK.inspect().round.i', 1)
    page.check('and once more goes on, sooner than the page does by itself', await page.ev('performance.now()') - since < 500)  # by its own clock
    await page.phase('answer')
    for name in ('comma', '5', 'comma', '7', 'minus', 'back'):
        await page.click(f'#wk-numpad [data-key="{name}"]')
    page.check('a comma first is 0, there is one comma, and Sudda takes the last', await page.ev("document.getElementById('wk-input').value"), '−0,5')
    await page.click('#wk-numpad [data-key=minus]')
    page.check('the minus key again takes the sign away', await page.ev("document.getElementById('wk-input').value"), '0,5')
    await page.act('wk:quit')
    await page.setting('mode', 'vand')
    await page.start('neg')
    page.check('a card that is turned over has no use for the keys', await page.ev("document.getElementById('wk-numpad').hidden"), True)
    await page.act('wk:quit')
    await page.setting('pad', 'av')

    # --- settings are kept -------------------------------------------------------------
    await page.reload()
    page.check('the settings outlive the page', await page.ev("document.querySelector('input[name=mode]:checked').value"), 'vand')
    await page.no_errors()


async def people(page):
    await page.load()
    await page.start('t7')
    await page.play_round()
    await page.act('wk:home')
    mine = await page.text('[data-set=t7] .wk-tile-meta')
    await page.click('#wk-newperson-btn')
    await page.key('Enter')
    page.check('without a name nobody is added', await page.ev("[document.getElementById('wk-who').options.length, document.activeElement.id]"), [1, 'wk-newwho'])
    await page.type(' Anna  Lo ')
    await page.key('Enter')
    page.check('a new person, chosen at once, starts from nothing',
               [await page.ev("document.getElementById('wk-who').selectedOptions[0].textContent"), await page.text('[data-set=t7] .wk-tile-meta')], ['Anna Lo', '10 kort'])
    page.check('and the box for the name is gone, the keyboard on who it is', await page.ev("[document.getElementById('wk-newperson').hidden, document.activeElement.id]"), [True, 'wk-who'])
    await page.ev("document.querySelector('#wk-settings input[name=sound]').click()")
    who = "(id => {{ const s = document.getElementById('wk-who'); s.value = id; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})('{}')"
    await page.ev(who.format('p1'))
    page.check('the first one keeps their progress, and is who is remembered now', [await page.text('[data-set=t7] .wk-tile-meta'), '10 kan' in mine, (await page.kept())['name']], [mine, True, 'Jag'])
    said = [await page.js(SOUND)]
    await page.ev(who.format('p2'))
    page.check('the loudspeaker is as each has it', [*said, await page.js(SOUND)], [['false', 'false'], ['true', 'true']])
    await page.reload()
    page.check('who practises is remembered', await page.ev("document.getElementById('wk-who').selectedOptions[0].textContent"), 'Anna Lo')

    # --- another name --------------------------------------------------------------------
    await page.ev("document.getElementById('wk-settings').open = true")
    chosen = "document.getElementById('wk-who').selectedOptions[0].textContent"
    at = "[document.getElementById('wk-rename').hidden, document.getElementById('wk-rename-btn').hidden, document.activeElement.id]"
    await page.click('#wk-rename-btn')
    page.check('a name is changed where the button for it was, and is there to be written over',
               await page.js("(i => [i.value, i.selectionStart, i.selectionEnd])(document.getElementById('wk-called'))") + await page.js(at), ['Anna Lo', 0, 7, False, True, 'wk-called'])
    await page.type('Bo')
    await page.key('Escape')
    page.check('Escape leaves it as it was', [await page.js(at), await page.ev(chosen)], [[True, False, 'wk-rename-btn'], 'Anna Lo'])
    await page.click('#wk-rename-btn')
    await page.type(' ')
    await page.key('Enter')
    page.check('nobody is without a name', [await page.js(at), await page.ev(chosen)], [[False, True, 'wk-called'], 'Anna Lo'])
    await page.type(' Anna  Li ')
    await page.key('Enter')
    page.check('the new one is in the list, on the buttons and in what is kept', [await page.js(at), await page.ev(chosen), await page.text('#wk-rename-btn'), await page.text('#wk-remove'), (await page.kept())['name']],
               [[True, False, 'wk-rename-btn'], 'Anna Li', 'Byt namn på Anna Li', 'Ta bort Anna Li', 'Anna Li'])
    await page.click('#wk-rename-btn')
    await page.type('Bo')
    await page.ev(who.format('p1'))
    page.check('one that is being written is not given to whoever is chosen instead', [(await page.js(at))[:2], await page.js("Object.values(WK.inspect().store.profiles).map(p => p.name)")], [[True, False], ['Jag', 'Anna Li']])
    await page.ev(who.format('p2'))
    await page.ev("document.getElementById('wk-remove').click()")
    page.check('removing asks first', [await page.text('#wk-remove'), await page.ev("document.getElementById('wk-who').options.length")], ['Tryck igen för att ta bort Anna Li', 2])
    await page.ev("document.getElementById('wk-remove').click()")
    page.check('then removes', await page.ev("[document.getElementById('wk-who').options.length, document.getElementById('wk-remove').hidden]"), [1, True])

    # --- printing ------------------------------------------------------------------------
    await page.choose('t7', 'tio')
    await page.ev("window.print = () => { window.__printed = (window.__printed || 0) + 1; }")
    await page.click('#wk-print-btn')
    page.check('Skriv ut asks what to print, cards to begin with', await page.ev("[document.getElementById('wk-printbox').open, document.querySelector('input[name=paper]:checked').value, window.__printed || 0]"), [True, 'kort', 0])
    await page.click('#wk-print-go')
    page.check('and then asks the browser to print', await page.ev("[window.__printed, document.getElementById('wk-printbox').open]"), [1, False])
    sheets = await page.js("""[...document.querySelectorAll('#wk-print .wk-sheet')].map(s => [s.dataset.side, s.querySelectorAll('.wk-pc:not(.wk-pc-empty)').length])""")
    page.check('21 cards: two sheets, front and back', sheets, [['front', 18], ['back', 18], ['front', 3], ['back', 3]])
    row = await page.js("""[
      [...document.querySelectorAll('#wk-print .wk-sheet')[0].querySelectorAll('.wk-pc-eq')].slice(0, 3).map(e => e.textContent),
      [...document.querySelectorAll('#wk-print .wk-sheet')[1].querySelectorAll('.wk-pc-ans')].slice(0, 3).map(e => e.textContent)]""")
    # Tiokompisar come first, in pile order: 0 + ? = 10, 1 + ? = 10, 2 + ? = 10.
    page.check('the first row on the front, and its answers mirrored behind it', row, [['0+=10', '1+=10', '2+=10'], ['8', '9', '10']])
    await page.media(media='print')
    page.check('printing shows only the cards',
               await page.ev("[getComputedStyle(document.getElementById('wk-print')).display, getComputedStyle(document.querySelector('.content')).display, getComputedStyle(document.querySelector('header')).display]"),
               ['block', 'none', 'none'])
    page.check('four A4 pages, and no more from an iPhone', await page.sheets('cards.pdf'), [4, 4, 4])
    page.check('the cards are in the middle of the paper, so that a back is right behind its front',
               await page.js("[...document.querySelectorAll('#wk-print .wk-sheet-grid')].map(g => { const all = [...g.children].map(c => c.getBoundingClientRect()); return Math.abs(Math.min(...all.map(r => r.left)) + Math.max(...all.map(r => r.right)) - document.documentElement.clientWidth) <= 1; })"), [True] * 4)
    # An iPhone leaves out an upright line that is less than a whole pixel; only there can it be seen, so here the rule is read.
    page.check('one line to cut along between two cards, a whole pixel wide',
               await page.js("""[(([a, b]) => Math.round(a.right - b.left))([...document.querySelectorAll('#wk-print .wk-pc')].slice(0, 2).map(c => c.getBoundingClientRect())),
                 [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(m => m.media && m.media.mediaText === 'print').flatMap(m => [...m.cssRules]).find(r => r.selectorText === '.wk-pc').style.borderWidth]"""), [1, '1px'])
    await page.media()

    # --- reset -------------------------------------------------------------------------------
    await page.setting('limit', '8')
    await page.ev("document.querySelector('#wk-looks [data-look=natt]').click()")
    await page.ev("document.getElementById('wk-reset').click()")
    await page.skip(5000)
    page.check('after five seconds the first press is forgotten', await page.until("document.getElementById('wk-reset').textContent", 'Nollställ framstegen för Jag'), 'Nollställ framstegen för Jag')
    await page.ev("document.getElementById('wk-reset').click()")
    page.check('starting over asks first', [await page.text('#wk-reset'), len((await page.me())['facts'])], ['Tryck igen för att radera allt för Jag', 10])
    await page.ev("document.getElementById('wk-reset').click()")
    page.check('reset, after asking, clears the progress', [len((await page.me())['facts']), await page.text('[data-set=t7] .wk-tile-meta')], [0, '10 kort'])
    page.check('and not the settings nor the look', [(await page.me())['settings']['limit'], (await page.me())['look'], (await page.me())['name']], [8, 'natt', 'Jag'])
    await page.no_errors('no script errors with people, paper and a new start')


async def storage(page):
    """Storage that is not ours, and the dark page."""
    await page.load(storage='{not json')
    page.check('broken storage: the page starts afresh', await page.ev("[document.querySelectorAll('.wk-tile').length, WK.inspect().store.current]"), [52, 'p1'])
    hostile = {'v': 1, 'current': 'p1', 'settings': {'mode': 'hack', 'limit': 7},
               'profiles': {'p1': {'name': '<img src=x onerror="window.__pwned=1">', 'facts': {'__proto__': {'n': 5}, 'mul:2:2': {'n': 'x'}}},
                            'evil': {'name': 'x'}},
               'own': [{'id': 'e1', 'name': '<img src=x onerror="window.__pwned=1">', 'text': '<img src=x onerror="window.__pwned=1"> = 4\n7 · 8'},
                       {'id': 'x', 'name': 'nej', 'text': '1+1'}]}
    await page.load(storage=hostile)
    page.check('a name from storage is text, never markup, and at most 30 characters',
               await page.ev("[document.getElementById('wk-who').options[0].textContent, !!document.querySelector('#wk-home img:not([src*=logotype])'), !!window.__pwned]"),
               ['<img src=x onerror="window.__pwned=1">'[:30], False, False])
    page.check('so is a pile\'s name', [await page.text('[data-set=e1] .wk-tile-title'), await page.ev("WK.inspect().store.own.length")], ['<img src=x onerror="window.__pwned=1">', 1])
    settings = (await page.me())['settings']
    page.check('unknown settings and ids are dropped', [settings['mode'], settings['limit'], await page.ev("Object.keys(WK.inspect().store.profiles).join()")], ['skriv', 5, 'p1'])
    page.check('and a fact key cannot reach the prototype', await page.ev("({}).n === undefined && WK.inspect().status('mul:2:2')"), 'none')
    await page.start('e1')
    seen = []
    for _ in range(2):
        seen.append(await page.ev("document.getElementById('wk-eq').querySelectorAll('img').length + document.getElementById('wk-eq-back').querySelectorAll('img').length"))
        await page.play_card()
    page.check('and a question of one\'s own is text on its card too', [seen, await page.ev('!!window.__pwned')], [[0, 0], False])
    await page.no_errors('no script errors with hostile storage')

    await page.load(theme='dark')
    page.check('dark: the pile colours change with the theme', await page.ev("getComputedStyle(document.body).getPropertyValue('--wk-green').trim()"), '#46592f')
    await page.shot('home-dark.png')


async def window(page):
    """The full window."""
    await page.load()
    chrome = await page.js(CHROME)
    page.check('desktop: the site header and footer, and the full-window button',
               [chrome[k] for k in ('header', 'footer', 'menu', 'full', 'brand', 'theme', 'top')], [True, True, True, True, False, False, 43])
    button = "document.querySelector('#wk-home .wk-fullbtn')"
    page.check('the button says what it does', await page.ev(f"[{button}.getAttribute('aria-label'), {button}.getAttribute('aria-pressed'), {button}.title]"),
               ['Helt fönster', 'false', 'Helt fönster: sidan utan sajtens sidhuvud och sidfot'])
    await page.ev(f"{button}.click()")
    chrome = await page.js(CHROME)
    page.check('the full window: no site header, footer or menu, and the page fills the window',
               [chrome[k] for k in ('header', 'footer', 'menu', 'top', 'fills')], [False, False, False, 0, True])
    page.check('the page bar takes over: the kvot mark, the title and the theme switch', [chrome['brand'], chrome['theme'], chrome['full']], [True, True, True])
    page.check('the button shows it is on, and offers the way back',
               await page.ev(f"[{button}.getAttribute('aria-pressed'), {button}.title, localStorage.getItem('winnetkakort.full')]"),
               ['true', 'Visa sajtens sidhuvud och sidfot igen', '1'])
    page.check('the mark goes to the home page', await page.ev(
        "[new URL(document.querySelector('.wk-homelink').href).pathname, document.querySelector('.wk-homelink img').alt]"), ['/index.html', 'kvot ab: startsidan'])
    theme = "document.querySelector('.wk-top-end > .theme-toggle')"
    await page.ev(f"{theme}.click()")
    page.check('the theme switch in the page bar works like the footer’s', await page.ev(f"[document.documentElement.dataset.theme, {theme}.textContent]"), ['dark', '☀️'])
    await page.ev(f"{theme}.click()")
    page.check('and back', await page.ev(f"[document.documentElement.dataset.theme, {theme}.textContent]"), ['light', '🌙'])
    await page.shot('desktop-full.png')
    await page.reload()
    chrome = await page.js(CHROME)
    page.check('the full window outlives the page, set in its head before the first paint',
               [chrome['full_class'], chrome['header'], chrome['top'], await page.ev(f"{button}.getAttribute('aria-pressed')")], [True, False, 0, 'true'])
    await page.start('t2')
    bar = "document.querySelector('.wk-bar .wk-fullbtn')"
    page.check('practising, the button is at the end of the bar', await page.ev(f"[{bar}.checkVisibility(), {bar}.getAttribute('aria-pressed')]"), [True, 'true'])
    await page.ev(f"{bar}.click()")
    chrome = await page.js(CHROME)
    page.check('and brings the header and footer back, for both buttons',
               [chrome['header'], chrome['footer'], chrome['top'], await page.ev(f"[{bar}, {button}].map(b => b.getAttribute('aria-pressed')).join()"),
                await page.ev("localStorage.getItem('winnetkakort.full')")], [True, True, 43, 'false,false', '0'])
    page.check('the round goes on meanwhile', (await page.round())['phase'], 'answer')
    await page.no_errors()


async def phone(page, width, height, name):
    """Never the header and footer, and everything on the screen."""
    await page.load(width, height, mobile=True)
    chrome = await page.js(CHROME)
    page.check(f'{name}: no site header, footer or menu, and no full-window button either',
               [chrome[k] for k in ('header', 'footer', 'menu', 'full', 'top', 'fills')], [False, False, False, False, 0, True])
    page.check(f'{name}: the kvot mark, the title and the theme switch instead', [chrome['brand'], chrome['theme']], [True, True])
    still = await page.js(STILL)
    page.check(f'{name}: no tap can zoom the page (fields 16px, no double-tap zoom), and the page itself cannot move',
               [still['smallest'] >= 16, still['fields'], still['touch'], still['html'], still['body'], still['overscroll'], still['sideways']],
               [True, 6, 'manipulation', 'hidden', 'fixed', ['none', 'contain'], 'hidden'])
    page.check(f'{name}: no horizontal scroll on the home view',
               await page.ev("[document.documentElement.scrollWidth - document.documentElement.clientWidth, (s => s.scrollWidth - s.clientWidth)(document.getElementById('wk-scroll'))]"),
               [0, 0])
    await page.start('t8')
    fit = await page.js(FIT)
    page.check(f'{name}: the key pad comes by itself on a touch screen', fit['pad'] is not None)
    page.check(f'{name}: the card and the key pad fit the screen, with nothing to scroll either way',
               [fit['deck'] <= fit['vh'], (fit['pad'] or 9999) <= fit['vh'], fit['scroll'] <= fit['vh'], fit['sideways'], fit['scrollX']], [True, True, True, 0, 0])
    page.check(f'{name}: the card is 3:2 and of a good size', [fit['ratio'], fit['deckH'] >= 150], [1.5, True])
    page.check(f'{name}: the card’s sum is on one line, and the bar over it one row', [fit['oneLine'], fit['barRows']], [True, 1])
    await page.act('wk:hint')
    hinted = await page.js(FIT)
    page.check(f'{name}: with the hint open the card and the pad still fit, the card at most a little smaller',
               [hinted['pad'] <= hinted['vh'], hinted['scroll'] <= hinted['vh'], hinted['sideways'], hinted['ratio'], hinted['oneLine'],
                fit['deckH'] * 0.7 <= hinted['deckH'] <= fit['deckH']], [True, True, 0, 1.5, True, True])
    await page.shot(f"{name.replace(' ', '-')}.png")
    for ch in swedish((await page.round())['answer']):
        await page.tap(f'#wk-numpad [data-key="{ch}"]')
    await page.tap('#wk-numpad [data-key=ok]')
    page.check(f'{name}: and a finger answers it', await page.until("[WK.inspect().round.phase, WK.inspect().round.ova].join()", 'feedback,1'), 'feedback,1')


async def phones(page):
    for p in PHONES[:2]:
        await phone(page, *p)
    await page.load(820, 1180, mobile=True)
    chrome = await page.js(CHROME)
    page.check('a tablet keeps the header and footer, and the button', [chrome['header'], chrome['footer'], chrome['full']], [True, True, True])
    await page.no_errors()


async def small(page):
    """The smallest phones."""
    for p in PHONES[2:]:
        await phone(page, *p)
    await page.no_errors()


async def motion(page):
    await page.load()
    await page.start('t8')
    await page.media(('prefers-reduced-motion', 'reduce'))
    await page.play_card(advance=False)
    await page.key('Enter')
    page.check('reduced motion: the next card comes at once', (await page.round())['i'], 1)
    page.check('and does not come in from below', await page.ev("document.getElementById('wk-card').getAnimations().length"), 0)
    await page.no_errors()


SOUND = "[...document.querySelectorAll('.wk-soundbtn')].map(b => b.getAttribute('aria-pressed'))"
SOUNDS = 'WK.inspect().sounds'


async def levels(page):
    """Every sound rendered silently, offline, and measured: nobody has to listen."""
    await page.load()
    levels = json.loads(await page.ev("""(async () => { const out = {}; for (const n of WK_SOUND.names) {
      const m = await WK_SOUND.measure(n); out[n] = [m.peak, m.rms, m.seconds]; } return JSON.stringify(out); })()"""))
    page.check('nine sounds', sorted(levels), sorted(['flip', 'land', 'right', 'okay', 'wrong', 'hint', 'done', 'allKan', 'record']))
    page.check('each one audible and never clipping (peak between 0.08 and 0.9), and short (at most 1.3 s)',
               [n for n, (peak, rms, sec) in levels.items() if not (0.08 < peak < 0.9 and 0.03 < sec < 1.3)], [])
    page.check('wrong is gentler than right: quieter at its peak and on average',
               [levels['wrong'][0] < levels['right'][0], levels['wrong'][1] < levels['right'][1]], [True, True])
    page.check('the card’s own sounds and the hint are quieter than the chime', [n for n in ('flip', 'land', 'hint', 'okay') if levels[n][0] >= levels['right'][0]], [])
    page.check('the fanfares grow: done, then all in Kan, then a record',
               levels['done'][0] < levels['allKan'][0] < levels['record'][0] and levels['done'][2] < levels['allKan'][2] < levels['record'][2])


async def sound(page):
    async def last(n):
        return (await page.ev(SOUNDS))[-n:]

    async def setting_on():
        return (await page.kept())['settings']['sound']

    await page.load()
    page.check('sounds are off to begin with: both loudspeakers say so, and no audio is even made',
               [await page.js(SOUND), await page.ev("document.querySelector('#wk-settings input[name=sound]').checked"), await page.ev("WK.inspect().audio")],
               [['false', 'false'], False, 'none'])
    await page.start('t6')
    await page.play_card()
    page.check('and a card answered makes no sound', [await page.ev(SOUNDS), await page.ev("WK.inspect().audio")], [[], 'none'])
    await page.click('.wk-bar .wk-soundbtn')
    page.check('the loudspeaker in the practice bar switches them on, for both buttons and the setting, and remembers it',
               [await page.js(SOUND), await page.ev("document.querySelector('#wk-settings input[name=sound]').checked"), await setting_on()], [['true', 'true'], True, True])
    page.check('switching on plays the chime, so the child hears what on sounds like, and the audio runs',
               [await page.ev(SOUNDS), await page.until("WK.inspect().audio", 'running')], [['right'], 'running'])
    await page.play_card(advance=False)
    page.check('a right answer: the card swishes as it turns, and chimes', await last(2), ['flip', 'right'])
    await page.key('Enter')
    await page.need(f'{SOUNDS}.length', 4)
    page.check('and taps as it lands in its pile', await last(1), ['land'])
    await page.play_card('999', advance=False)
    page.check('a wrong answer: a soft uh-oh', await last(1), ['wrong'])
    await page.turned()
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 3)
    await page.act('wk:hint')
    page.check('the hint makes its small bubble', await last(1), ['hint'])
    await page.play_card(advance=False)
    page.check('right with the hint: the softer note, not the chime', await last(1), ['okay'])
    await page.turned()
    await page.key('Enter')
    await page.need('WK.inspect().round.i', 4)
    await page.play_round()
    page.check('a finished pile with cards to practise: the short fanfare', await last(1), ['done'])
    await page.act('wk:home')
    await page.start('t10')
    await page.play_round()
    page.check('every card in Kan, and the first time through: the record fanfare', await last(1), ['record'])
    await page.act('wk:repeat')
    await page.skip(3000)
    await page.play_round()
    page.check('all in Kan but no new record: the bright fanfare', await last(1), ['allKan'])
    await page.act('wk:home')
    await page.setting('mode', 'vand')
    await page.start('t2')
    # The log keeps the last 60 sounds, so the new ones are read from its end.
    await page.key(' ')
    await page.flipped()
    page.check('turning the card over: the swish', await last(1), ['flip'])
    await page.key('ArrowRight')
    await page.need('WK.inspect().round.i', 1)
    page.check('then "Kan": the chime and the tap', await last(3), ['flip', 'right', 'land'])
    await page.act('wk:quit')
    await page.setting('mode', 'skriv')
    await page.reload()
    page.check('after a reload the sounds are still on, and wait for the first tap before any audio is made',
               [await page.js(SOUND), await page.ev("WK.inspect().audio")], [['true', 'true'], 'none'])
    await page.choose('t2')
    await page.click('#wk-start')
    await page.phase('answer')
    page.check('that tap starts it', await page.until("WK.inspect().audio", 'running'), 'running')
    await page.act('wk:quit')
    await page.ev("document.getElementById('wk-settings').open = true")
    await page.click('#wk-settings input[name=sound]')
    page.check('the setting switches them off again, both loudspeakers with it, and the audio is put to sleep',
               [await page.js(SOUND), await setting_on(), await page.until("WK.inspect().audio", 'suspended')], [['false', 'false'], False, 'suspended'])
    before = await page.ev(SOUNDS)
    await page.start()
    await page.play_card(advance=False)
    page.check('and off is silent', await page.ev(SOUNDS), before)
    await page.load(390, 664, mobile=True)
    await page.start('t3')
    page.check('on a phone the loudspeaker stays in the practice bar, where the full-window button goes',
               await page.ev("[document.querySelector('.wk-bar .wk-soundbtn').checkVisibility(), document.querySelector('.wk-bar .wk-fullbtn').checkVisibility()]"), [True, False])
    await page.no_errors('no script errors at the end')


PARTS = [rounds, slow, answers, forms, pad, people, storage, window, phones, small, motion, levels, sound]

if __name__ == '__main__':
    main(PARTS)
