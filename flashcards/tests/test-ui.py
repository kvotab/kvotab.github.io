#!/usr/bin/env python3
"""flashcards.html in a real browser, used the way a child uses it.

Answers are written, keys pressed and buttons clicked as trusted events, and
what is read out is checked through a stand-in for speech, so that nothing is
heard. Each part has a tab and a storage of its own, runs at the same time as
others, and can be run by itself:

    python3 flashcards/tests/test-ui.py                  all of them
    python3 flashcards/tests/test-ui.py quiz study       these two

driver.py says how to start the server and the browser, and what can be set.
Exit status is 0 when every check passes.
"""
import base64
import datetime
import itertools
import json
import os
import re
import tempfile

import driver
from driver import ORIGIN, SHOTS, URL, day, store

PARTS = {}


def part(f):
    PARTS[f.__name__.replace('_', '-')] = f
    return f


def words(*pairs, name='Vecka 12', lang='en', id='l1'):
    """A list of one's own, as the page keeps it."""
    return {'id': id, 'name': name, 'lang': lang, 'words': [list(p) for p in pairs]}


def fact(box, ago=0, **more):
    """What is kept of a word: its box, and that it was asked so many days ago."""
    return {'n': 1, 'w': 0, 'box': box, 'd': day(ago), **more}


FOUR = (('hund', 'dog'), ('katt', 'cat'), ('fjäril', 'butterfly'), ('snö', 'snow'))
STEPS = "[...document.querySelectorAll('#fc-steps i')].map(i => i.dataset.state).join(' ').trim()"
PILES = "['kan', 'ova'].map(p => Number(document.getElementById(`fc-pile-${p}-n`).textContent))"
PRESSED = "[...document.querySelectorAll('.wk-tile[aria-pressed=true]')].map(t => t.dataset.set)"
OPEN = "FC.inspect().store.profiles.p1.open"


# ── The first view ───────────────────────────────────────────────────────

@part
async def start(p, check):
    """Somebody who has not been here before."""
    await p.load()
    check('Utseende is the last of the settings: on a phone its twenty looks are a long way to scroll past',
          await p.ev("[...document.querySelectorAll('#fc-settings legend')].map(l => l.textContent).pop()"), 'Utseende')
    icons = await p.ev("""(async () => {
      const load = href => new Promise(ok => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = href; });
      const href = sel => (document.querySelector(sel) || {}).href;
      return [[...document.querySelectorAll('link[rel~=icon]')].map(l => l.type),
              await load(href('link[rel=icon][type="image/svg+xml"]')), await load(href('link[rel=icon][type="image/png"]')),
              await load(href('link[rel=apple-touch-icon]')), (document.querySelector('meta[name=apple-mobile-web-app-title]') || {}).content];
    })()""")
    check("its own icon: for the tab the 32 px PNG and then the SVG, 180 x 180 for an iPhone's home screen, named Glosor there",
          [icons[0], icons[1] is not None, *icons[2:]], [['image/png', 'image/svg+xml'], True, [32, 32], [180, 180], 'Glosor'])
    tiles = "[document.querySelectorAll('#fc-groups .wk-tile').length, document.querySelectorAll('#fc-groups .wk-group').length, !!document.getElementById('fc-g-own')]"
    check('English: 35 themes in five groups, and "Mina glosor"', await p.ev(tiles), [35, 5, True])
    check('what the page is is told, and nothing of a week, of words due or of a round to go on with',
          [await p.shown(s) for s in ('#fc-lead', '#fc-today', '[data-set=repetera]', '#fc-open')], [True, False, False, False])
    off = "['fc-start', 'fc-study-btn', 'fc-quiz-btn', 'fc-print-btn'].map(id => document.getElementById(id).disabled)"
    check('nothing chosen: nothing to begin, and nothing to clear', [await p.ev(off), await p.shown('#fc-clear')], [[True] * 4, False])
    check('the settings as they start', await p.text('#fc-settings-sum'), 'Svenska → engelska · Skriv ordet · 20 kort per omgång')
    await p.choose('husdjur')
    check('a theme chosen: what, how many, and how it will be asked', [await p.text('#fc-selbar-text'), await p.text('#fc-selbar-how')],
          ['Djur hemma och på gården · 16 kort', 'Svenska → engelska · Skriv ordet'])
    await p.shot('home.png')
    await p.press('.wk-tile[data-set=farger]')
    check('more than a round takes', [await p.text('#fc-selbar-text'), await p.ev(off)], ['Färger, Djur hemma och på gården · 27 kort · 20 åt gången', [False] * 4])
    await p.press('#fc-selbar-how')
    check('how they are asked is also the way to the settings',
          await p.until("[document.getElementById('fc-settings').open, document.activeElement.parentElement.id]", [True, 'fc-settings']), [True, 'fc-settings'])
    legends = ['Åt vilket håll?', 'Så svarar du', 'Kort per omgång', 'Bilder och ljud', 'Utseende']
    check('which has nothing about Spanish while the words are English', await p.texts('#fc-settings legend'), legends)
    await p.press('#fc-clear')
    check('Rensa: nothing is chosen any more', [await p.text('#fc-selbar-text'), await p.ev(PRESSED), await p.ev(off)],
          ['Välj ett eller flera teman att öva på.', [], [True] * 4])
    await p.press('.fc-lang [data-lang=es]')
    check('Spanish: 36 themes, a grammar of its own, and its settings',
          [await p.ev(tiles), await p.shown('[data-set=genus]'), await p.shown('[data-set=irr1]'), await p.texts('#fc-settings legend')],
          [[36, 5, True], True, False, [*legends[:4], 'Spanska: accenter', 'Spanska: el och la', 'Utseende']])


@part
async def week(p, check):
    """Somebody who comes back: how the week has gone."""
    await p.load(storage=store({'en|till|dog|hund': fact(3)}, days={day(0): 9, day(1): 10, day(2): 20, day(4): 19, day(5): 1}))
    check('how it has gone, and not what the page is', [await p.shown('#fc-today'), await p.shown('#fc-lead')], [True, False])
    dots = "[...document.querySelectorAll('.fc-day')].map(d => d.dataset.level).join('')"
    check('seven days, today the last: greener from ten cards, and ticked from twenty', await p.ev(dots), '0120321')
    names = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']
    today = names[datetime.date.today().weekday()]
    check('each named by its weekday, and in words what it stands for',
          await p.ev("(d => [d.title, d.querySelector('.wk-visually-hidden').textContent, d.children[1].textContent, 'today' in d.dataset])(document.querySelector('.fc-day:last-child'))"),
          [f'{today}: 9 kort', f'{today}: 9 kort', today[0].upper(), True])
    check('today, and the days in a row', await p.text('#fc-today-text'), 'I dag: 9 kort · 3 dagar i rad')
    await p.begin('dagar')
    await p.answer()
    await p.home()
    check('a card answered is a card more', await p.text('#fc-today-text'), 'I dag: 10 kort · 3 dagar i rad')
    await p.load(storage=store({'en|till|dog|hund': fact(3)}, days={day(1): 3, day(2): 3}))
    check("before the first card of the day, yesterday's row still stands", await p.text('#fc-today-text'), 'I dag: inget övat än · 2 dagar i rad')


# The page's clock, a day further on.
TOMORROW = """(() => {
  const Before = Date, ms = 24 * 3600 * 1000;
  window.Date = class extends Before {
    constructor(...a) { if (a.length) super(...a); else super(Before.now() + ms); }
    static now() { return Before.now() + ms; }
  };
  return true;
})()"""


@part
async def overnight(p, check):
    """Left open in the evening, the page is at a new day in the morning."""
    await p.load(storage=store({'en|till|dog|hund': fact(2, 1)}, days={day(0): 9, day(1): 10}))
    text = "document.getElementById('fc-today-text').textContent"
    check('in the evening', [await p.ev(text), await p.shown('[data-set=repetera]')], ['I dag: 9 kort · 2 dagar i rad', False])
    await p.ev("window.__tile = document.querySelector('.wk-tile'); __tile.focus(); document.dispatchEvent(new Event('visibilitychange'))")
    check('looked at again the same day it is not made anew: what has the focus keeps it', await p.ev('__tile === document.activeElement'), True)
    await p.ev(TOMORROW)
    await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
    check('looked at in the morning it has nothing for today yet, and the word that is due', [await p.ev(text), await p.text('[data-set=repetera] .wk-tile-meta')], ['I dag: inget övat än · 2 dagar i rad', '1 ord'])
    await p.ev(TOMORROW)
    check('and a page that has been in front all night comes to it by itself', await p.until(text, 'I dag: inget övat än'), 'I dag: inget övat än')
    before = await p.begin('husdjur')
    await p.ev(TOMORROW)
    await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
    check('but nobody is taken out of a round at midnight', [await p.state('view'), (await p.state())['key'] == before['key']], ['practice', True])


@part
async def progress(p, check):
    """Mina framsteg, and which words are due again when."""
    pairs = (('snö', 'snow'), ('is', 'ice'), ('sol', 'sun'), ('regn', 'rain'), ('vind', 'wind'), ('moln', 'cloud'), ('dimma', 'fog'), ('åska', 'thunder'), ('storm', 'storm'))
    #        missed      nearly, 1 and 2 days ago   known, 6 and 7 days ago   known twice, 20 and 21 days ago   and again, 59 and 60
    stats = (fact(1, 0, w=1), fact(2, 1, w=1), fact(2, 2, w=1), fact(3, 6), fact(3, 7), fact(3, 20, s=1), fact(3, 21, s=1), fact(3, 59, s=2), fact(3, 60, s=2))
    await p.load(storage=store({f'en|till|{x}|{sv}': st for (sv, x), st in zip(pairs, stats)}, lists=[words(*pairs)]))
    check('due: what was missed at once, what is nearly known after two days, what is known after 7, 21 and 60',
          await p.text('[data-set=repetera] .wk-tile-meta'), '5 ord')
    check('the progress in words', await p.text('#fc-progress-sum'),
          'På engelska kan du 6 kort, 2 är på gång och 1 behöver du öva mer på. I dag är det dags att repetera 5.')
    check('and what to practise more', await p.texts('#fc-progress-list .wk-chip'), ['snö → snow'])
    await p.begin('repetera')
    check('they are the round "Dags att repetera"', sorted((await p.state())['keys']),
          sorted(f'en|till|{x}|{sv}' for sv, x in (pairs[0], pairs[2], pairs[4], pairs[6], pairs[8])))
    await p.finish()
    boxes = await p.ev("['snow|snö', 'sun|sol', 'wind|vind', 'fog|dimma', 'storm|storm'].map(k => (s => [s.box, s.s || 0])(FC.inspect().stat(`en|till|${k}`)))")
    check('right again: each a box or a longer wait further on', boxes, [[2, 0], [3, 0], [3, 1], [3, 2], [3, 2]])
    await p.home()
    check('and none is due any more', await p.shown('[data-set=repetera]'), False)


@part
async def search(p, check):
    """Looking for a word or a theme."""
    await p.load()
    found = "[...document.querySelectorAll('.fc-found li')].map(li => [...li.querySelectorAll('.fc-found-word > span[lang], .fc-found-word > b, .fc-found-topic')].map(e => e.textContent).join(' | '))"
    tiles = "[...document.querySelectorAll('#fc-groups .wk-tile')].filter(t => t.checkVisibility()).map(t => t.dataset.set)"
    await p.write('#fc-find', 'hund')
    check('a word: it and its theme, the word itself first', await p.until(f"({found})[0]", 'hund | dog | Djur hemma och på gården'), 'hund | dog | Djur hemma och på gården')
    shown = await p.ev(tiles)
    groups = "[...document.querySelectorAll('#fc-groups .wk-group')].map(g => [g.checkVisibility(), [...g.querySelectorAll('.wk-tile')].some(t => t.checkVisibility())])"
    check('and of the themes those that have it', ['husdjur' in shown, 'farger' in shown, await p.ev(driver.UNHIDDEN)], [True, False, []])
    check('under the headings that have one of them, and no other', [[head == some for head, some in await p.ev(groups)], [True, False] == sorted({some for _, some in await p.ev(groups)}, reverse=True)], [[True] * 5, True])
    await p.press('.fc-found-word')
    check('a press reads it out', await p.until("(s => s && [s.text, s.lang])(window.__spoken[0])", ['dog', 'en-GB']), ['dog', 'en-GB'])
    await p.press('.fc-found-topic')
    check('a press on its theme chooses that, here and below', [await p.ev("FC.inspect().selected"), await p.ev("document.querySelector('.fc-found-topic').getAttribute('aria-pressed')"),
          await p.ev("document.querySelector('.wk-tile[data-set=husdjur]').getAttribute('aria-pressed')")], [['husdjur'], 'true', 'true'])
    await p.write('#fc-find', 'butterfl')
    check('from the English side too, and by its beginning', await p.until(f"({found})[0].split(' | ')[1]", 'butterfly'), 'butterfly')
    await p.write('#fc-find', 'djur')
    check('a theme by its name', {'husdjur', 'vilda'} <= set(await p.ev(tiles)), True)
    await p.write('#fc-find', 'went')
    check('a form of a verb finds the verb', await p.until(f"({found}).some(f => f.includes('go') && f.includes('went'))"), True)
    await p.write('#fc-find', 'zzzz')
    check('nothing found is said, and what to do about it', await p.until("document.getElementById('fc-found-sum').textContent", 'Inget ord och inget tema med ”zzzz”. Skriv in ordet i en egen lista under Mina glosor.'),
          'Inget ord och inget tema med ”zzzz”. Skriv in ordet i en egen lista under Mina glosor.')
    check('with no list and no themes', [await p.shown('#fc-found'), await p.ev(tiles)], [False, []])
    await p.key('Escape')
    check('Escape clears it: every theme is back', [await p.ev("document.getElementById('fc-find').value"), len(await p.ev(tiles)), await p.text('#fc-found-sum')], ['', 35, ''])
    await p.write('#fc-find', 's')
    said = await p.until("(t => /, de 30 första visas/.test(t) && t)(document.getElementById('fc-found-sum').textContent)", 'said')
    check('of very many the first thirty are listed, and all are counted', [bool(re.fullmatch(r'\d{3,} ord, de 30 första visas · \d+ teman', str(said))), len(await p.ev(found))], [True, 30])
    await p.press('.fc-lang [data-lang=es]')
    check('the other language starts with nothing looked for', [await p.ev("document.getElementById('fc-find').value"), await p.shown('#fc-found'), len(await p.ev(tiles))], ['', False, 36])
    for typed in ('raton', 'ratón'):
        await p.write('#fc-find', typed)
        check(f'Spanish is found with its accent and without: {typed}', await p.until(f"({found})[0].split(' | ')[1]", 'el ratón'), 'el ratón')
    await p.load(storage=store(lists=[words(('storhund', 'big dog'), ('min hund', 'my dog'), ('hundkoja', 'kennel'), ('hund', 'doggy'))]))
    await p.write('#fc-find', 'hund')
    own = f"({found}).filter(f => f.endsWith('Vecka 12')).map(f => f.split(' | ')[0])"
    order = ['hund', 'hundkoja', 'min hund', 'storhund']
    check('first the word itself, then what begins with it, a later word of a phrase, and anywhere in a word', await p.until(own, order), order)


# ── A round ──────────────────────────────────────────────────────────────

@part
async def write(p, check):
    """Sixteen words written, every one right."""
    await p.load()
    r = await p.begin('husdjur')
    check('sixteen cards, Swedish on the front, asked "på engelska"',
          [r['n'], r['kind'], await p.text('#fc-ask'), await p.ev("document.getElementById('fc-prompt').lang")], [16, 'word', 'på engelska', 'sv'])
    theme = await p.ev("FC_WORDS.cardsFor(FC_WORDS.topicsFor('en').flatMap(g => g.topics).find(t => t.id === 'husdjur'), 'en', 'till').map(c => c.key)")
    check('the cards of the theme, and not in its order', [sorted(r['keys']) == sorted(theme), r['keys'] != theme], [True, True])
    check('the answer is written on the card, in a field of 16px or more',
          await p.ev("[document.activeElement.id, parseFloat(getComputedStyle(document.activeElement).fontSize) >= 16]"), ['fc-input', True])
    check('the back, with the answer, is hidden from a screen reader until the card turns', await p.ev("document.getElementById('fc-back').getAttribute('aria-hidden')"), 'true')
    check('no loudspeaker on a Swedish front: it would say the answer; and no Spanish letters', [await p.shown('#fc-prompt .fc-say'), await p.shown('#fc-accents')], [False, False])
    check('a step for each card, the first one marked', [await p.ev("document.querySelectorAll('#fc-steps i').length"), await p.ev(STEPS)], [16, 'now'])
    await p.shot('practice.png')
    a = await p.reply()
    check('right: into Kan, and the card turns', [a['kan'], a['side'], a['verdict'], a['feedback'], a['buttons']], [1, 'back', '✓ Rätt', 'Rätt!', ['Nästa kort →']])
    check('but its pile is as it was until it lands there', a['piles'], [0, 0])
    check('and the word is read out', await p.until("(s => s && [s.text, s.lang])(window.__spoken[0])", [a['say'], 'en-GB']), [a['say'], 'en-GB'])
    await p.next_card(1)
    check('it goes on by itself, and the card lies in its pile', [await p.ev(PILES), await p.ev(STEPS), await p.text('#fc-round-count')], [[1, 0], 'kan now', 'Kort 2 av 16'])
    await p.finish()
    check('all sixteen in Kan', [await p.text('#fc-sum-title'), await p.text('#fc-sum-kan')], ['Alla kort hamnade i Kan-högen!', '16'])
    check('and what can be done next', await p.texts('#fc-sum-actions button'), ['Hela högen igen', 'Välj andra ord'])
    check('known the first time: box 3', await p.ev("FC.inspect().stat('en|till|dog|hund').box"), 3)
    await p.home()
    check('the tile shows it', await p.text('[data-set=husdjur] .wk-tile-meta'), '16 ord · 16 kan')
    await p.begin('farger')
    r = await p.until_card(lambda r: r['front'] == 'röd')
    red = "(e => e && getComputedStyle(e).backgroundColor.match(/\\d+/g).map(Number))(document.querySelector('#fc-pic-front .fc-swatch'))"
    colour = await p.ev(red) or [0, 0, 0]
    check('a colour is there to be seen', colour[0] > 2 * max(colour[1:3]), True)
    await p.home()
    await p.begin('husdjur')
    check('an animal has its picture', await p.shown('#fc-pic-front .fc-emoji'), True)
    await p.home()
    await p.begin('husdjur', pics=False)
    check('unless pictures are switched off', await p.shown('#fc-pic-front .fc-emoji'), False)
    await p.press('text=Tips')
    check('but the hint shows it all the same', await p.shown('#fc-hint .fc-emoji'), True)


@part
async def miss(p, check):
    """Not right: nearly, another word, nothing like it, nothing at all."""
    await p.load()
    await p.begin('familj')
    r = await p.until_card(lambda r: len(r['answer']) >= 5 and r['answer'].isalpha())
    right, near = r['answer'], r['answer'][:-1] + ('x' if r['answer'][-1] != 'x' else 'y')
    a = await p.reply(near)
    check('one letter off: nearly, and into Öva mer', [a['ova'], a['feedback']], [1, f'Nästan! Det stavas {right}. Ordet läggs i Öva mer-högen.'])
    check('what was written stands by the right word, the letter marked in both', [a['verdict'], a['typed'], a['right']], [f'Du skrev {near}', [near[-1]], [right[-1]]])
    check('it waits, with Nästa kort in focus', a['focus'], 'fc-next')
    await p.shot('miss.png')
    await p.on()
    a = await p.reply('qqqq')
    check('nothing like it: what it is called', [a['ova'], a['feedback']], [2, f"Inte riktigt – det heter {a['shown']}."])
    await p.on()
    a = await p.reply('dog')
    check('another word the page knows: what that one means', a['feedback'], f"Inte riktigt – det heter {a['shown']}. ”dog” betyder hund.")
    await p.on()
    await p.key('Enter')
    check('nothing written: asked for once more', [await p.text('#fc-feedback'), await p.text('#fc-submit')],
          ['Skriv ditt svar först. Vet du inte? Tryck en gång till, så visas det.', 'Visa svaret'])
    await p.type('x')
    check('something written after all: it is an answer again', [await p.text('#fc-submit'), await p.text('#fc-feedback')], ['Svara', ''])
    await p.key('Backspace')
    await p.key('Enter')
    await p.key('Enter')
    a = await p.said()
    check('nothing twice shows the answer, and it goes to Öva mer', [a['ova'], a['verdict'], a['feedback'], a['buttons']], [4, '', f"Det heter {a['shown']}.", ['Nästa kort →']])
    n = (await p.on())['n']
    await p.finish()
    check('the summary: four to practise, and what was answered', [await p.text('#fc-sum-title'), await p.text('#fc-sum-kan'), await p.text('#fc-sum-ova'),
          sorted(re.sub(r'.*?(\(du svarade .*\))?$', r'\1', t) for t in await p.texts('#fc-sum-list .wk-chip'))],
          ['Högen är slut', str(n - 4), '4', sorted(['', '(du svarade dog)', '(du svarade qqqq)', f'(du svarade {near})'])])
    await p.press('text=Öva på de 4 orden igen')
    await p.phase('answer')
    r = await p.state()
    check('those four again', [r['n'], r['title']], [4, 'Öva mer · Familjen'])
    await p.finish(0)
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    await p.finish()
    check('until all are in Kan', await p.text('#fc-sum-title'), 'Alla kort hamnade i Kan-högen!')
    await p.press('text=Hela högen igen')
    await p.phase('answer')
    check('and the whole pile again when wanted', (await p.state())['n'], n)
    await p.home()
    await p.press('text=＋ Ny lista')
    await p.write('#fc-list-text', 'rymdhund = spacedog\nmånkatt = mooncat')
    await p.press('text=Spara listan')
    await p.begin('l1')
    r = await p.state()
    other, means = ('mooncat', 'månkatt') if r['answer'] == 'spacedog' else ('spacedog', 'rymdhund')
    a = await p.reply(other)
    check("so with the words of a list that was written since", a['feedback'], f"Inte riktigt – det heter {a['shown']}. ”{other}” betyder {means}.")
    await p.load(storage=store(lists=[words(('hur mår du?', 'How are you?'))]))
    await p.begin('l1')
    check('a phrase with a question mark of its own gets no full stop after it', (await p.reply('qqqq'))['feedback'], 'Inte riktigt – det heter How are you?')


@part
async def due(p, check):
    """What was missed is due again at once, until it has been right."""
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.begin('l1')
    await p.finish(0, 1)
    await p.home()
    check('the two that were missed are "Att repetera"', await p.text('[data-set=repetera] .wk-tile-meta'), '2 ord')
    r = await p.begin('repetera')
    check('a round of those two', [r['n'], r['title']], [2, 'Dags att repetera'])
    await p.finish()
    await p.home()
    check('right after a miss: not due again today', await p.shown('[data-set=repetera]'), False)
    await p.ev("""(() => {
      const s = JSON.parse(localStorage.getItem('flashcards.v1'));
      for (const st of Object.values(s.profiles.p1.facts)) if (st.box === 2) st.d = '2020-01-01';
      localStorage.setItem('flashcards.v1', JSON.stringify(s)); return true; })()""")
    await p.reload()
    check('but later on', await p.text('[data-set=repetera] .wk-tile-meta'), '2 ord')


@part
async def some_at_a_time(p, check):
    """A pile larger than a round, taken a round at a time."""
    pairs = [(f'ord{c}', f'word{c}') for c in 'abcdefghijkl']
    await p.load(storage=store({'en|till|worda|orda': fact(3), 'en|till|wordb|ordb': fact(1, w=1)}, lists=[words(*pairs)], settings={'count': 10}))
    r = await p.begin('l1')
    check('ten of twelve, the missed one among them', [r['n'], 'en|till|wordb|ordb' in r['keys']], [10, True])
    first = set(r['keys'])
    await p.finish()
    check('the two that are left come next', await p.texts('#fc-sum-actions button'), ['De 2 kort som är kvar', 'Samma kort igen', 'Välj andra ord'])
    await p.press('text=De 2 kort som är kvar')
    await p.phase('answer')
    r = await p.state()
    check('those two and no other, the known one among them', [r['n'], first & set(r['keys']), 'en|till|worda|orda' in r['keys']], [2, set(), True])
    await p.answer()
    await p.home()
    await p.press('text=Fortsätt')
    await p.phase('answer')
    await p.finish()
    check('left and gone on with: the ten before them are not offered as left', await p.texts('#fc-sum-actions button'), ['Hela högen igen', 'Välj andra ord'])
    await p.load(storage=store(lists=[words(*((f'ord{n}', f'word{n}') for n in range(45)))], settings={'count': 0}))
    r = await p.begin('l1')
    await p.answer()
    await p.answer('qqqq')
    check('of a pile of 45 the steps are three pieces, as long as they are many', [r['n'], await p.ev("[...document.querySelectorAll('#fc-steps i')].map(i => [i.dataset.state, i.style.flexGrow])")],
          [45, [['kan', '1'], ['ova', '1'], ['', '43']]])


@part
async def helped(p, check):
    """The hint, and an answer the page did not have."""
    await p.load(storage=store(lists=[words(('fika', 'coffee break'))]))
    await p.begin('l1')
    await p.press('text=Tips')
    check('the hint: the first letter of each word, and a line for every other letter', await p.text('.fc-hint-letters'), 'c _ _ _ _ _ b _ _ _ _')
    a = await p.reply()
    check('right with it goes to Öva mer', [a['kan'], a['ova'], a['feedback']], [0, 1, 'Rätt! Du tog hjälp av tipset, så ordet läggs i Öva mer-högen den här gången.'])
    await p.on(0)
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    a = await p.reply('coffee time')
    check('a miss can be counted as right', a['buttons'], ['Räkna som rätt', 'Se hur det gick →'])
    before = await p.ev("[FC.inspect().stat('en|till|coffee break|fika').box, FC.inspect().store.profiles.p1.days]")
    await p.press('#fc-count')
    check('and is, all the way: its pile, its step, its box', [await p.text('#fc-feedback'), (await p.state())['kan'], (await p.state())['ova'], await p.ev(STEPS),
          before[0], await p.ev("FC.inspect().stat('en|till|coffee break|fika').box")], ['Räknas som rätt. Ska det vara rätt nästa gång också?', 1, 0, 'kan', 1, 2])
    check('with no card more in the day', await p.ev("FC.inspect().store.profiles.p1.days"), before[1])
    await p.press('text=Lägg till ”coffee time” i listan')
    check("a list of one's own takes the answer in", [await p.text('#fc-feedback'), await p.ev("FC.inspect().store.lists[0].words")],
          ['”coffee time” står nu i listan Vecka 12 och är rätt nästa gång också.', [['fika', 'coffee break|coffee time']]])
    await p.on(0)
    check('the summary has it in Kan', await p.text('#fc-sum-title'), 'Alla kort hamnade i Kan-högen!')
    await p.press('text=Hela högen igen')
    await p.phase('answer')
    a = await p.reply('coffee time')
    check('the next time it is right', [a['kan'], a['feedback']], [1, 'Rätt!'])
    await p.next_card(1)
    await p.home()
    await p.begin('husdjur')
    await p.reply('qqqq')
    await p.press('#fc-count')
    check("a theme of the page's own takes no answers in", [await p.text('#fc-feedback'), await p.shown('#fc-add')], ['Räknas som rätt.', False])
    await p.on()
    await p.press('text=Tips')
    check('nor can a miss be counted as right with the hint to look at', (await p.reply('qqqq'))['buttons'], ['Nästa kort →'])
    await p.load(storage=store({'en|till|dog|hund': fact(3, 8)}, lists=[words(('hund', 'dog'))]))
    await p.begin('l1')
    await p.reply('hound dog')
    await p.press('#fc-count')
    check('counted as right a word goes on from where it was before the miss', await p.ev("(s => [s.box, s.s])(FC.inspect().stat('en|till|dog|hund'))"), [3, 1])


@part
async def fair(p, check):
    """Answers that are right though they are not the ones on the card."""
    async def one(sv, x, text, dir='till', lang='en', **settings):
        await p.load(storage=store(lists=[words((sv, x), lang=lang)], settings={'lang': lang, 'dir': dir, **settings}))
        await p.begin('l1')
        a = await p.reply(text)
        return [a['kan'], a['feedback']]
    check('monday in lower case, and how it is written', await one('måndag', 'Monday', 'monday'), [1, 'Rätt! Det skrivs Monday.'])
    check('American spelling', await one('färg', 'colour', 'color'), [1, 'Rätt! Det går också att skriva colour.'])
    check('a short form', await one('jag är', 'I am', 'I’m'), [1, 'Rätt! Det går också att skriva I am.'])
    check('orange is the fruit and the colour, whichever the card is', await one('apelsin', 'orange', 'orange', 'fran'), [1, 'Rätt! Det betyder också apelsin.'])
    check('a Swedish answer with its article', await one('hund', 'dog', 'en hund', 'fran'), [1, 'Rätt!'])
    check('a word in brackets may be left out', (await one('klok', 'wise (person)', 'wise'))[0], 1)
    check('Spanish without its article, and what that is', await one('hund', 'el perro', 'perro', lang='es'), [1, 'Rätt! Med artikel: el perro.'])
    check('and without its accent', await one('råtta', 'el ratón', 'el raton', lang='es'), [1, 'Rätt! Det stavas el ratón.'])
    check('unless the article must be there', await one('hund', 'el perro', 'perro', lang='es', article='krav'),
          [0, 'Glöm inte artikeln: el perro. Ordet läggs i Öva mer-högen.'])
    check('or the accent', await one('råtta', 'el ratón', 'el raton', lang='es', accents='krav'), [0, 'Nästan! Accenten fattas: el ratón. Ordet läggs i Öva mer-högen.'])


@part
async def other_way(p, check):
    """From English to Swedish, and both ways mixed."""
    await p.load(storage=store(settings={'dir': 'fran'}))
    r = await p.begin('husdjur')
    check('the English word on the front, with its loudspeaker, asked "på svenska"',
          [await p.ev("document.getElementById('fc-prompt').lang"), await p.shown('#fc-prompt .fc-say'), await p.text('#fc-ask'), r['key'].startswith('en|fran|')],
          ['en', True, 'på svenska', True])
    await p.press('#fc-prompt .fc-say')
    await p.press('#fc-prompt .fc-say')
    await p.press('#fc-prompt .fc-say')
    said = await p.until("window.__spoken.length", 3) and await p.spoken()
    check('which reads the word out: once more is slowly, and then as usual again', [[s['text'], s['rate']] for s in said],
          [[r['front'], 0.85], [r['front'], 0.55], [r['front'], 0.85]])
    check('and the field keeps the keyboard', await p.ev("document.activeElement.id"), 'fc-input')
    await p.home()
    r = await p.begin('husdjur', dir='blandat')
    check('mixed: each word once, one way or the other', [r['n'], len({k.split('|')[2] for k in r['keys']}), {k.split('|')[1] for k in r['keys']} <= {'till', 'fran'}], [16, 16, True])
    known = {f'en|{way}|{x}|{sv}': fact(3) for way, pairs in (('till', FOUR[:2]), ('fran', FOUR[2:])) for sv, x in pairs}
    await p.load(storage=store(known, lists=[words(*FOUR)], settings={'dir': 'blandat'}))
    r = await p.begin('l1')
    check('and a word that is known one way the other way', sorted(r['keys']), sorted(f'en|{way}|{x}|{sv}' for way, pairs in (('fran', FOUR[:2]), ('till', FOUR[2:])) for sv, x in pairs))


@part
async def among_four(p, check):
    """Choosing among four."""
    await p.load(storage=store(settings={'mode': 'valj'}, lists=[words(*FOUR[:2])]))
    r = await p.begin('mat')
    check('four options, the answer among them, the first in focus', [len(set(r['options'])), r['answer'] in r['options'], await p.ev("document.activeElement.dataset.i")], [4, True, '0'])
    await p.shot('choose.png')
    at = r['options'].index(r['answer'])
    a = await p.taken(p.key(str(at + 1)))
    check('its number chooses it: right, and marked so', [a['kan'], a['choices'][at], a['choices'].count('')], [1, 'right', 3])
    await p.next_card(1)
    r = await p.state()
    wrong = next(i for i, o in enumerate(r['options']) if o != r['answer'])
    a = await p.taken(p.press(f'.fc-choice[data-i="{wrong}"]'))
    marks = a['choices']
    check('a wrong one goes to Öva mer, and both are marked', [a['ova'], marks[wrong], marks[r['options'].index(r['answer'])], a['verdict']],
          [1, 'wrong', 'right', f"Du valde {r['options'][wrong]}"])
    await p.home()
    r = await p.begin('l1')
    check('a list of two words still gives four to choose from', [len(set(r['options'])), r['answer'] in r['options']], [4, True])
    await p.home()
    await p.begin('mat', mode='skriv')
    await p.finish(0, 1)
    await p.set(mode='valj')
    await p.press('text=Öva på de 2 orden igen')
    await p.phase('answer')
    r = await p.state()
    food = await p.ev("FC_WORDS.cardsFor(FC_WORDS.topicsFor('en').flatMap(g => g.topics).find(t => t.id === 'mat'), 'en', 'till').map(c => c.answer)")
    check('in a round of two words the others are of the same theme all the same', [r['n'], len(set(r['options'])), set(r['options']) <= set(food)], [2, 4, True])


@part
async def turn(p, check):
    """Turning the card over, and judging oneself."""
    await p.load(storage=store(settings={'mode': 'vand'}))
    await p.begin('kropp')
    await p.key(' ')
    await p.phase('judge')
    check('Space turns the card, and the child says which pile', [await p.texts('#fc-actions button'), await p.text('#fc-feedback')], [['← Öva mer', 'Kan →'], 'Kunde du? Lägg kortet i rätt hög.'])
    await p.key('ArrowRight')
    await p.next_card(1)
    await p.key('Enter')
    await p.phase('judge')
    await p.key('ArrowLeft')
    await p.next_card(2)
    r = await p.state()
    check('→ and ← sort it', [r['kan'], r['ova'], r['i']], [1, 1, 2])
    await p.press('#fc-card')
    await p.phase('judge')
    await p.press('#wk-pile-kan')
    await p.next_card(3)
    check('a press on the card turns it, and one on a pile puts it there', (await p.state())['kan'], 2)
    await p.press('text=Tips')
    await p.key(' ')
    await p.phase('judge')
    await p.key('ArrowRight')
    check('with the hint it cannot go to Kan', [(await p.state())['phase'], await p.ev("document.querySelector('.wk-btn-kan').disabled")], ['judge', True])
    await p.press('text=← Öva mer')
    await p.next_card(4)
    r = await p.state()
    check('only to Öva mer', [r['kan'], r['ova']], [2, 2])


# A press, and what it sets the card moving with held still after so many milliseconds: the side seen in the middle of the card,
# and whether that side is on its way in or out. The turn is a transition, the way in and the way out are animations.
SEEN = """((press, turning, ms) => {
  document.querySelector(press).click();
  const card = document.getElementById('fc-card');
  const moves = [card, ...card.children].flatMap(e => e.getAnimations()).filter(a => a instanceof CSSTransition === turning);
  for (const a of moves) { a.pause(); a.currentTime = ms; }
  const r = card.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), side = at && at.closest('.wk-face');
  return moves.length ? [side && side.id, !!side && getComputedStyle(side).opacity < 1] : 'nothing moves';
})"""
LET_GO = "for (const a of document.getAnimations()) if (a.playState === 'paused') a.finish()"


@part
async def moving(p, check):
    """The side of the card that is up is the one that is seen, all the way in, round and out."""
    await p.load()
    await p.set(mode='vand')
    await p.choose('dagar')
    check('a card comes in with its question', await p.ev(f"{SEEN}('#fc-start', false, 110)"), ['fc-front', True])
    check('turned before it is there, it shows its answer', (await p.ev(f"{SEEN}('#fc-actions .wk-btn-go', true, 400)"))[0], 'fc-back')
    await p.ev(LET_GO)
    check('and goes to its pile with that up', await p.ev(f"{SEEN}('.wk-btn-kan', false, 190)"), ['fc-back', True])
    await p.ev(LET_GO)
    await p.next_card(1)
    await p.press('#fc-card')
    await p.phase('judge')
    check('nothing of that is left on the next one', await p.until("[...document.getElementById('fc-card').children].map(e => getComputedStyle(e).opacity).join()", '1,1'), '1,1')
    # It comes nearer as it turns, and is higher meanwhile than the box it lies in.
    await p.load(844, 340, touch=True)
    await p.begin('dagar', mode='vand')
    await p.ev(f"{SEEN}('#fc-flip', true, 80)")
    check('a card that turns at the foot of the screen gives nothing to scroll to', await p.ev("(s => s.scrollHeight - s.clientHeight)(document.getElementById('fc-scroll'))"), 0)


@part
async def listen(p, check):
    """Hearing the word and writing it, or what it means."""
    await p.load(storage=store(settings={'mode': 'lyssna'}, lists=[words(('son', 'son'), ('fjäril', 'butterfly'))]))
    r = await p.begin('l1')
    said = await p.until("(s => s && [s.text, s.lang])(window.__spoken[0])", [r['say'], 'en-GB'])
    check('no word on the front, a loudspeaker, and the word read out at once', [await p.shown('.fc-prompt-text'), await p.shown('.fc-say-big'), said, await p.text('#fc-ask')],
          [False, True, [r['say'], 'en-GB'], 'Skriv ordet du hör'])
    for _ in range(2):
        r = await p.state()
        a = await p.reply('sun' if r['answer'] == 'son' else 'butterfly')
        if r['answer'] == 'son':
            check('a word that sounds the same is heard right', [a['kan'] > r['kan'], a['feedback']], [True, 'Rätt hört! Här skrivs det son.'])
        else:
            check('what is heard is written', [a['kan'] > r['kan'], a['feedback']], [True, 'Rätt!'])
        await p.on(r['i'])
    await p.home()
    await p.begin('l1', dir='fran')
    check('the other way round it is what the word means', await p.text('#fc-ask'), 'Skriv vad ordet betyder')
    await p.until_card(lambda r: r['say'] == 'butterfly')
    a = await p.reply('butterfly')
    check('and the word heard is not that', [a['ova'], a['feedback']], [1, 'Inte riktigt – du hörde butterfly: fjäril.'])
    await p.on()
    await p.finish()
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    a = await p.reply('fjäril')
    check('but what it means is', [a['kan'], a['feedback']], [1, 'Rätt!'])
    await p.next_card(1)
    await p.home()
    await p.begin('husdjur', dir='till')
    await p.press('text=Tips')
    check('the hint shows the picture, which the card does not', [await p.shown('#fc-hint .fc-emoji'), await p.shown('#fc-pic-front .fc-emoji')], [True, False])


@part
async def build(p, check):
    """Putting the letters in order, or the words of a phrase."""
    await p.load(storage=store(settings={'mode': 'bygg'}, lists=[words(('snö', 'snow')), words(('hur mår du?', 'How are you?'), name='Fraser', id='l2'), words(('ett', '1'), name='Siffror', id='l3'),
                                                                               words(('hållbar utveckling', 'sustainable development'), name='Miljö', id='l4'),
                                                                               words(('jag bor i Sverige', 'I live in Sweden'), name='Jag', id='l5')]))
    r = await p.begin('l1')
    b = r['build']
    check('the letters lie mixed, with a place for each', [sorted(b['pieces']), b['placed'], ''.join(b['pieces'][t] for t in b['order']) != 'snow', await p.shown('#fc-input')],
          [['n', 'o', 's', 'w'], [None] * 4, True, False])
    await p.shot('build.png')
    placed = "FC.inspect().round.build.placed"
    where = "[...document.querySelectorAll('.fc-tile')].map(e => Math.round(e.getBoundingClientRect().left))"
    lie = await p.ev(where)
    await p.press('.fc-tile[data-tile="0"]')
    check('a press puts a letter in the first place that is free, and it is used up',
          [await p.ev(placed), await p.ev("document.querySelector('.fc-tile[data-tile=\"0\"]').disabled"), await p.text('.fc-slot[data-slot="0"]')], [[0, None, None, None], True, 's'])
    check('the others lie where they lay', [await p.ev(where), await p.shown('.fc-tile[data-tile="0"]')], [lie, False])
    await p.press('.fc-slot[data-slot="0"]')
    check('a press on its place takes it back', [await p.ev(placed), await p.ev("document.querySelector('.fc-tile[data-tile=\"0\"]').disabled")], [[None] * 4, False])
    for k in 'son':
        await p.key(k)
    check('the keyboard puts them too', await p.ev(placed), [0, 2, 1, None])
    await p.key('Backspace')
    check('and Backspace takes the last one back', await p.ev(placed), [0, 2, None, None])
    await p.key('n')
    await p.key('w')
    got = await p.when("FC.inspect().round.build.wrong.length", "[FC.inspect().round.build.wrong, document.getElementById('fc-feedback').textContent, [...document.querySelectorAll('.fc-slot')].map(s => s.dataset.state)]")
    check('full but wrong: what is right stays', got, [[1, 2], 'Inte riktigt. Det som är rätt ligger kvar – försök igen.', ['filled', 'wrong', 'wrong', 'filled']])
    check('and the rest goes back by itself', await p.until(placed, [0, None, None, 3]), [0, None, None, 3])
    await p.key('n')
    a = await p.taken(p.key('o'))
    check('right at the second try: into Öva mer', [a['kan'], a['ova'], a['feedback'], a['shown']], [0, 1, 'Nu är det rätt! Ordet läggs i Öva mer-högen den här gången.', 'snow'])
    await p.on(0)
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    await p.press('text=Tips')
    check('the hint puts the next letter in its place', [await p.ev(placed), await p.text('#fc-feedback')],
          [[0, None, None, None], '”s” ligger på sin plats. Med tipset hamnar ordet i Öva mer-högen den här gången.'])
    await p.press('text=Tips')
    check('what that costs is said once', [await p.ev(placed), await p.text('#fc-feedback')], [[0, 1, None, None], '”n” ligger på sin plats.'])
    await p.key('o')
    check('and then it is Öva mer', (await p.taken(p.key('w')))['ova'], 1)
    await p.on(0)
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    for k in 'sno':
        await p.key(k)
    a = await p.taken(p.key('w'))
    check('right at once: into Kan, and read out', [a['kan'], a['feedback'], await p.until("window.__spoken.at(-1).text", 'snow')], [1, 'Rätt!', 'snow'])
    await p.next_card(1)
    await p.home()
    r = await p.begin('l2')
    check('a long phrase is built of its words, its question mark given', [r['build']['pieces'], await p.text('.fc-given')], [['How', 'are', 'you'], '?'])
    await p.key('h')
    await p.key('a')
    check('a letter puts the word that begins with it', (await p.taken(p.key('y')))['kan'], 1)
    await p.next_card(1)
    await p.home()
    await p.begin('l2')
    for k in 'how ar':
        await p.key(k)
    check('or all of it, letter by letter', await p.ev(placed), [0, 1, None])
    await p.key('h')
    check('and a letter that does not go on with it puts no other word', await p.ev(placed), [0, 1, None])
    for k in 'e yo':
        await p.key(k)
    await p.home()
    # The first piece lies last: a letter that two of them begin with takes the wrong one.
    await p.ev("(window.__random = Math.random, Math.random = () => 0, 1)")
    r = await p.begin('l4')
    check('a word of very many letters comes in bits, the last of them longer where it does not come out even',
          [r['build']['pieces'], r['build']['order'][-1], await p.ev("document.getElementById('fc-slots').getAttribute('aria-label')")],
          [['su', 'st', 'ai', 'na', 'ble', 'de', 've', 'lo', 'pm', 'ent'], 0, 'Bitarna du har lagt'])
    await p.key('s')
    first = await p.ev(placed)
    await p.key('u')
    check('the second letter tells which of two that begin alike was meant', [first[0], (await p.ev(placed))[:2]], [1, [0, None]])
    for k in 'stainable developm':
        await p.key(k)
    check('and so all of it is put by typing it', await p.ev(placed), [*range(9), None])
    a = await p.taken(p.key('e'))
    check('and is right', [a['kan'], a['shown']], [1, 'sustainable development'])
    await p.next_card(1)
    await p.home()
    await p.begin('l5')
    for k in 'i live in':
        await p.key(k)
    check('a word that another one begins with is known when the next is begun', [(await p.state())['build']['pieces'], await p.ev(placed)], [['I', 'live', 'in', 'Sweden'], [0, 1, 2, None]])
    await p.home()
    await p.ev("(Math.random = window.__random, 1)")
    check('a number has no letters to build with: it is chosen', (await p.begin('l3'))['mode'], 'valj')
    await p.home()
    check('and the forms of a verb are written', (await p.begin('irr1'))['mode'], 'skriv')


@part
async def grammar(p, check):
    """The verbs, el and la, and the Spanish letters."""
    await p.load()
    r = await p.begin('irr1')
    check('an irregular verb: the base form on the front, the two others asked', [r['kind'], await p.text('#fc-ask')], ['forms', 'dåtid och perfekt particip'])
    await p.press('#fc-prompt .fc-say')
    check('its loudspeaker says the base form only', await p.until("(window.__spoken[0] || {}).text", r['front']), r['front'])
    a = await p.reply(r['answer'].replace(' ', ', '))
    check('"went, gone" is right', a['kan'], 1)
    await p.next_card(1)
    await p.home()
    r = await p.begin('plural')
    check('one child, two children', [r['kind'], (await p.reply())['kan']], ['konj', 1])
    await p.next_card(1)
    await p.home()
    await p.press('.fc-lang [data-lang=es]')
    await p.begin('husdjur')
    check('the Spanish letters are there to press', await p.texts('#fc-accents button'), list('áéíóúñü'))
    await p.until_card(lambda r: r['answer'] == 'el ratón')
    await p.type('rat')
    await p.ev("window.__left = 0; document.getElementById('fc-input').addEventListener('blur', () => { window.__left += 1; })")
    await p.press('#fc-accents [data-char="ó"]')
    await p.type('n')
    check('pressing ó puts it where the cursor is, and the field keeps the keyboard all the while', await p.ev("[document.getElementById('fc-input').value, document.activeElement.id, window.__left]"), ['ratón', 'fc-input', 0])
    await p.home()
    r = await p.begin('genus', mode='valj')
    check('el or la: two to choose from, and the noun without its article', [sorted(r['options']), r['front'].split(' ')[0] in ('el', 'la')], [['el', 'la'], False])
    await p.ev("window.__spoken = []")
    await p.press('#fc-prompt .fc-say')
    check('its loudspeaker does not say which', await p.until("(window.__spoken[0] || {}).text", r['front']), r['front'])
    await p.home()
    r = await p.begin('konj1', mode='skriv')
    await p.ev("window.__spoken = []")
    await p.press('#fc-prompt .fc-say')
    check('a verb: the front says the infinitive only', await p.until("(window.__spoken[0] || {}).text", r['front']), r['front'])
    a = await p.reply(f"yo {r['answer']}")
    check('a form may have a pronoun in front', a['kan'], 1)


@part
async def held(p, check):
    """A key held down answers once: the answer stays to be read."""
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.begin('l1')
    await p.type('qqqq')
    await p.key('Enter', repeat=20)
    r = await p.state()
    check('Enter held after a wrong answer', [r['i'], r['phase'], r['ova']], [0, 'feedback', 1])
    await p.key('Enter', repeat=20)
    await p.next_card(1)
    r = await p.state()
    check('the next press goes one card on and no further', [r['i'], r['phase'], await p.text('#fc-feedback')], [1, 'answer', ''])
    await p.home()
    await p.begin('l1', mode='vand')
    await p.key(' ', repeat=20)
    r = await p.state()
    check('Space held turns the card and leaves it turned', [r['i'], r['phase']], [0, 'judge'])
    await p.home()
    await p.ev("[...document.querySelectorAll('button')].find(b => b.textContent === 'Ta bort').focus()")
    await p.key('Enter', repeat=20)
    check('Enter held on Ta bort asks, and takes nothing away', [await p.text('.wk-btn-armed'), await p.ev('FC.inspect().store.lists.length')], ['Tryck igen för att ta bort', 1])
    await p.press('#fc-quiz-btn')
    await p.view('quiz')
    await p.key('Enter', repeat=20)
    check('in a test it goes one field down', await p.ev("document.activeElement.id"), 'fc-quiz-1')


@part
async def twice(p, check):
    """A double click or a double tap is one press: what has come up under the finger meanwhile is not pressed."""
    lists = [words(*FOUR)]
    await p.load(390, 664, touch=True, storage=store(lists=lists, settings={'mode': 'vand'}))
    await p.choose('l1')
    await p.twice('text=Börja öva')
    check('Börja öva: the first card is there, not turned', await p.phase('answer') and await p.ev("[FC.inspect().round.i, document.getElementById('fc-card').dataset.side]"), [0, 'front'])
    await p.twice('text=Vänd kortet')
    r = await p.state()
    check('Vänd kortet: turned, and in no pile', [r['i'], r['phase'], r['kan'] + r['ova']], [0, 'judge', 0])
    for i in range(1, 4):
        await p.press('text=← Öva mer')
        await p.next_card(i)
        await p.press('text=Vänd kortet')
        await p.phase('judge')
    await p.press('text=← Öva mer')
    await p.view('summary')
    await p.twice('text=Öva på de 4 orden igen')
    check('Öva igen: the card that comes where the button was is not turned either', await p.phase('answer') and await p.ev("[FC.inspect().round.i, document.getElementById('fc-card').dataset.side]"), [0, 'front'])
    await p.home()
    await p.set(mode='skriv')
    await p.twice('text=Börja öva')
    await p.phase('answer')
    check('the keyboard stays up for the first card', await p.ev('document.activeElement.id'), 'fc-input')
    await p.twice('text=Svara')
    r = await p.state()
    check('Svara with nothing written asks, and does not give the answer away', [r['i'], r['phase'], await p.text('#fc-submit')], [0, 'answer', 'Visa svaret'])
    await p.type('qqqq')
    await p.twice('#fc-submit')
    r = await p.state()
    check('a wrong answer stays to be read', [r['i'], r['phase'], r['ova']], [0, 'feedback', 1])

    await p.home()
    await p.begin('l1', mode='bygg')
    # Not two of the same letter: the page takes those for one thing.
    pair = await p.ev("""(tiles => tiles.slice(1).map((b, i) => [tiles[i], b]).find(([a, b]) => a.textContent !== b.textContent && a.offsetTop === b.offsetTop)
      .map(e => Number(e.dataset.tile)))([...document.querySelectorAll('.fc-tile')])""")
    await p.beside(*(f'.fc-tile[data-tile="{t}"]' for t in pair))
    check('two letters beside each other are both put down, however fast', await p.until('FC.inspect().round.build.placed.filter(x => x != null)', pair), pair)

    await p.load(storage=store(lists=lists, settings={'lang': 'es'}))
    await p.twice('.wk-tile[data-set=husdjur]')
    check('a theme is chosen, not chosen and left again', await p.state('selected'), ['husdjur'])
    await p.press('text=Titta först')
    await p.twice('text=← Tillbaka')
    await p.view('home')
    check('← Tillbaka does not change the language that is under it', await p.ev("document.documentElement.dataset.fcLang"), 'es')
    await p.press('.fc-lang [data-lang=en]')
    await p.choose('l1')
    await p.twice('text=Ta bort')
    check('Ta bort asks, and the list is still there', [await p.text('.wk-btn-armed'), await p.ev('FC.inspect().store.lists.length')], ['Tryck igen för att ta bort', 1])
    await p.press('text=Förhör')
    await p.view('quiz')
    await p.twice('#fc-quiz-mark')
    check('a test with no answers is not marked at once', [await p.ev("document.getElementById('fc-quiz').dataset.marked"), await p.text('#fc-quiz-mark')], ['false', 'Rätta ändå'])
    await p.home()
    await p.begin('l1', mode='lyssna')
    await p.need('the word read', 'window.__spoken.length', 1)
    await p.twice('#fc-front .fc-say-big')
    check('but a loudspeaker can be pressed as fast as one likes', await p.until('window.__spoken.length', 3), 3)
    await p.home()
    await p.ev("document.getElementById('fc-settings').open = false")
    await p.press('#fc-settings summary')
    await p.press('label:has(input[name=mode][value=vand])')
    check('and a label ticks its box', await p.ev("document.querySelector('input[name=mode]:checked').value"), 'vand')
    # In Firefox the click that a label gives its box is one like the finger's, in the same place.
    await p.ev("""document.querySelector('label:has(input[name=mode][value=bygg])').addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT') return;
      e.preventDefault();
      document.querySelector('input[name=mode][value=bygg]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: e.clientX, clientY: e.clientY }));
    }), 1""")
    await p.press('label:has(input[name=mode][value=bygg])')
    check('in Firefox too', await p.ev("document.querySelector('input[name=mode]:checked').value"), 'bygg')


@part
async def left(p, check):
    """A round left before its end, and gone on with."""
    await p.load()
    await p.begin('husdjur')
    await p.answer()
    await p.answer('qqqq')
    await p.answer()
    r = await p.state()
    await p.back()
    await p.view('home')
    check("the browser's Back goes to the start of the page, not away from it", [await p.ev("location.pathname"), await p.text('#fc-open-text')],
          ['/flashcards.html', 'Du har 13 kort kvar i Djur hemma och på gården.'])
    await p.press('text=Fortsätt')
    await p.phase('answer')
    now = await p.state()
    check('gone on with: the same card, the same piles', [now['i'], now['kan'], now['ova'], now['keys'] == r['keys'], await p.ev(PILES), await p.text('#fc-round-count'), await p.notice()],
          [3, 2, 1, True, [2, 1], 'Kort 4 av 16', None])
    await p.answer()
    await p.reload()
    check('a page thrown away and loaded again still has it', await p.text('#fc-open-text'), 'Du har 12 kort kvar i Djur hemma och på gården.')
    await p.press('.fc-lang [data-lang=es]')
    check('from the other language too', await p.text('#fc-open-text'), 'Du har 12 kort kvar i Djur hemma och på gården (engelska).')
    await p.press('text=Fortsätt')
    await p.phase('answer')
    check('where it is gone on with in its own', [await p.ev("FC.inspect().store.profiles.p1.settings.lang"), (await p.state())['i']], ['en', 4])
    await p.finish()
    check('to its end, with the one that was missed before', [await p.text('#fc-sum-kan'), await p.text('#fc-sum-ova'), [t.split(' (')[-1] for t in await p.texts('#fc-sum-list .wk-chip')], await p.ev(OPEN)],
          ['15', '1', ['du svarade qqqq)'], None])
    await p.home()
    check('and then there is nothing to go on with', await p.shown('#fc-open'), False)
    await p.begin('husdjur')
    await p.answer()
    await p.home()
    check('leaving by the page leaves nothing behind for Back to go through, and the keyboard is at the start',
          [await p.until("!!(history.state && history.state.fc)", False), await p.ev("document.activeElement.id")], [False, 'fc-home'])
    await p.press('text=Släpp')
    check('Släpp: let go of', [await p.shown('#fc-open'), await p.ev(OPEN)], [False, None])
    for name, button in (('study', '#fc-study-btn'), ('quiz', '#fc-quiz-btn')):
        await p.press(button)
        await p.view(name)
        await p.back()
        await p.view('home')
        check(f"Back from {name} goes to the start too", await p.ev("location.pathname"), '/flashcards.html')
    gone = {'kind': 'round', 'lang': 'en', 'day': day(), 'title': 'Vecka 11', 'ids': ['l9'], 'cards': [['en|till|x|y', 'l9'], ['en|till|z|w', 'l9']], 'i': 0, 'kan': [], 'ova': []}
    await p.load(storage=store(open=gone))
    await p.press('text=Fortsätt')
    check('words that are gone are said to be', [await p.until("(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent", 'Orden som var kvar finns inte längre.'), await p.shown('#fc-open')],
          ['Orden som var kvar finns inte längre.', False])


@part
async def two_tabs(p, check):
    """The page open twice, as it is after a link with a list: neither tab puts back what the other has changed."""
    lists = 'FC.inspect().store.lists.map(l => l.name)'
    saved = "JSON.parse(localStorage.getItem('flashcards.v1'))"
    # There before the page's own, so that it can be made deaf to what the other tab does, as a tab that is asleep.
    await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': "window.addEventListener('storage', (e) => { if (window.__deaf) e.stopImmediatePropagation(); });"})
    await p.load(storage=json.dumps({'v': 1, 'current': 'p1', 'profiles': {'p1': {'name': 'Kim'}, 'p2': {'name': 'Robin'}}, 'lists': [words(*FOUR)]}))
    await p.begin('frukt')  # none of its words is in the list
    await p.answer()
    async with driver.tab(p.report, beside=p) as q:
        await q.load(fresh=False, hash=f"#glosor={await p.ev("FC_WORDS.encodeShare({ name: 'Från läraren', lang: 'en', words: [['sol', 'sun'], ['måne', 'moon']] })")}")
        await q.press('text=Lägg till i Mina glosor')
        await q.need('the list taken in', lists, ['Vecka 12', 'Från läraren'])
        await q.ev("(s => { s.value = 'p2'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-who'))")
        await q.need('Robin practising in the other tab', f'{saved}.current', 'p2')
        await p.front()
        check('the first tab, in the middle of its round, knows of the list', [await p.until(lists, ['Vecka 12', 'Från läraren']), (await p.state())['i'], await p.state('store.current')],
              [['Vecka 12', 'Från läraren'], 1, 'p1'])
        await p.answer()
        check('and its next answer leaves the list where it is, and is the answer of who practises here', await p.ev(f"(s => [s.lists.map(l => l.name), Object.keys(s.profiles.p1.facts).length, Object.keys(s.profiles.p2.facts).length])({saved})"),
              [['Vecka 12', 'Från läraren'], 2, 0])
        await p.home()
        check('at its start the list is there to choose', await p.shown('.wk-tile[data-set="l2"]'), True)
        check('and the other tab has who it had', [await q.until("Object.keys(FC.inspect().store.profiles.p1.facts).length", 2), await q.state('store.current')], [2, 'p2'])
        await q.front()
        await p.ev('window.__deaf = true')
        await q.choose('l2')
        for _ in range(2):
            await q.press('[data-on-click="fc:deleteList"]')
        await q.need('the list taken away', lists, ['Vecka 12'])
        check('a tab that is told nothing', await p.ev(lists), ['Vecka 12', 'Från läraren'])
        await p.front()
        check('looks again when it is in front', [await p.until(lists, ['Vecka 12']), await p.shown('.wk-tile[data-set="l2"]')], [['Vecka 12'], False])
        # A name is being written for somebody who is taken away in the other tab, or on another of the family's devices.
        who = "Object.values(FC.inspect().store.profiles).map(p => p.name)"
        await p.ev("document.getElementById('fc-settings').open = true")
        for deaf, how in ((False, 'told of it'), (True, 'finding it out by the very press')):
            await p.ev(f'window.__deaf = {json.dumps(deaf)}')
            await p.press('#fc-newperson-btn')
            await p.type('Alex')
            await p.key('Enter')
            await p.press('#fc-rename-btn')
            await q.need('Alex in the other tab', who, ['Kim', 'Robin', 'Alex'])
            await q.ev("(s => { delete s.profiles[Object.keys(s.profiles).find(id => s.profiles[id].name === 'Alex')]; FC.save(); })(FC.store())")
            if not deaf:
                await p.need('the field shut', "document.getElementById('fc-rename').hidden")
            await p.key('Enter')
            check(f'a name written for somebody who has been taken away is not given to the next one: {how}', [await p.ev(who), await p.shown('#fc-called'), await p.shown('#fc-rename-btn')], [['Kim', 'Robin'], False, True])
        await p.ev("(s => { s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-who'))")
        await p.begin('l1')
        await q.ev("(s => { s.lists.push({ id: 'l9', name: 'Nyss', lang: 'en', words: [['nyss', 'just now']] }); FC.save(); })(FC.store())")
        await p.answer()
        check('and before anything is done in it', await p.ev(f'{saved}.lists.map(l => l.name)'), ['Vecka 12', 'Nyss'])
        await q.front()
        await q.ev("(s => { s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-who'))")
        await q.ev("document.getElementById('fc-settings').open = true")
        for _ in range(2):
            await q.press('#fc-remove')
        await q.need('Kim taken away', "Object.values(FC.inspect().store.profiles).map(p => p.name)", ['Robin'])
        await p.front()
        await p.answer()
        check('whoever is in the middle of a round is not taken away', await p.ev(f"(s => [s.profiles[s.current].name, Object.keys(s.profiles.p1.facts).length, Object.keys(s.profiles.p2.facts).length])({saved})"), ['Kim', 4, 0])
        await p.ev("Storage.prototype.setItem = () => { throw new Error('full'); }")
        await p.answer()
        await q.front()
        await q.ev("document.querySelector('.fc-lang [data-lang=es]').click()")
        await p.front()
        await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
        check('what could not be saved is not lost to what the other tab has', await p.ev("Object.keys(FC.inspect().store.profiles.p1.facts).length"), 5)


# ── A test ───────────────────────────────────────────────────────────────

@part
async def quiz(p, check):
    """Förhör: every word on one sheet, and marked when all are written."""
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.choose('l1')
    await p.press('text=Förhör')
    await p.view('quiz')
    q, sheet = await p.state('quiz'), await p.text('#fc-quiz')
    check('a field for each word, the first in focus, and no answer anywhere', [await p.text('#fc-quiz-title'), await p.text('#fc-quiz-meta'), await p.ev("document.querySelectorAll('.fc-quiz-in').length"),
          await p.ev("document.activeElement.id"), [x for _, x in FOUR if x in sheet]], ['Förhör · Vecka 12', '4 ord', 4, 'fc-quiz-0', []])
    given = {'dog': 'dog', 'cat': 'Cat', 'butterfly': 'butterfky', 'snow': ''}
    went = []
    for c in q['cards']:
        if given[c['answer']]:
            await p.type(given[c['answer']])
        await p.key('Enter')
        went.append(await p.ev("document.activeElement.id"))
    check('Enter goes from word to word, and after the last to the button', went, ['fc-quiz-1', 'fc-quiz-2', 'fc-quiz-3', 'fc-quiz-mark'])
    check('nothing is said of an answer until all are marked', [await p.ev("document.querySelectorAll('.fc-quiz-row[data-state]').length"), await p.ev("[...document.querySelectorAll('.fc-quiz-a')].map(e => e.textContent).join('')")], [0, ''])
    empty = next(i for i, c in enumerate(q['cards']) if c['answer'] == 'snow')
    await p.press('#fc-quiz-mark')
    check('a word without an answer is asked about once, and is gone to', [await p.text('#fc-quiz-score'), await p.ev("document.activeElement.id")],
          ['Ett ord har inget svar.', f'fc-quiz-{empty}'])
    await p.type('x')
    check('with an answer the button is as it was', await p.text('#fc-quiz-mark'), 'Rätta')
    await p.key('Backspace')
    await p.press('#fc-quiz-mark')
    await p.press('text=Rätta ändå')
    await p.need('it marked', "document.getElementById('fc-quiz').dataset.marked", 'true')
    rows = await p.ev("[...document.querySelectorAll('.fc-quiz-row')].map(r => [r.dataset.state, r.querySelector('.fc-quiz-a').textContent.replace(/\\s+/g, ' ').trim(), [...r.querySelectorAll('.fc-off')].map(e => e.textContent).join(), r.querySelector('input').readOnly])")
    want = {'dog': ['right', '✓Rätt.', '', True], 'cat': ['right', '✓Rätt.', '', True], 'butterfly': ['wrong', '✗Fel. Rätt svar: butterfly', 'l', True], 'snow': ['empty', '✗Inget svar. Rätt svar: snow', '', True]}
    check('marked: right, wrong with the letter shown, and not answered', rows, [want[c['answer']] for c in q['cards']])
    check('and how it went, at the top, in focus', [await p.text('#fc-quiz-score'), await p.ev("document.activeElement.id"), await p.ev("document.getElementById('fc-scroll').scrollTop")], ['2 av 4 rätt', 'fc-quiz-score', 0])
    check('each answer counts for its box', await p.ev("['dog|hund', 'cat|katt', 'butterfly|fjäril', 'snow|snö'].map(k => FC.inspect().stat(`en|till|${k}`).box)"), [3, 3, 1, 1])
    await p.shot('quiz.png')
    await p.press('text=Öva på de 2 orden')
    await p.phase('answer')
    r = await p.state()
    check('what was missed is a round', [r['title'], sorted(k.split('|')[2] for k in r['keys'])], ['Öva mer · Vecka 12', ['butterfly', 'snow']])
    await p.finish()
    check('after which the words that were right are not offered as left', await p.texts('#fc-sum-actions button'), ['Hela högen igen', 'Välj andra ord'])
    await p.home()
    await p.press('text=Förhör')
    await p.view('quiz')
    for c in (await p.state('quiz'))['cards']:
        await p.type(c['answer'])
        await p.key('Enter')
    await p.key('Enter')
    check('all right', await p.until("document.getElementById('fc-quiz-score').textContent", 'Alla rätt: 4 av 4!'), 'Alla rätt: 4 av 4!')
    await p.press('text=Nytt förhör')
    q = await p.state('quiz')
    check('Nytt förhör: the same words, nothing written', [len(q['cards']), q['typed'], q['results'], await p.ev("document.activeElement.id")], [4, [''] * 4, None, 'fc-quiz-0'])


@part
async def quiz_left(p, check):
    """A test left before it is marked; more words than a test takes; the Spanish letters."""
    await p.load(storage=store(lists=[words(*FOUR), words(('råtta', 'el ratón'), ('hund', 'el perro'), name='Djur', lang='es', id='l2')]))
    await p.choose('l1')
    await p.press('text=Förhör')
    await p.view('quiz')
    first = (await p.state('quiz'))['cards'][0]
    await p.type(first['answer'])
    await p.home()
    check('what is written is kept', await p.text('#fc-open-text'), 'Du har ett förhör kvar, Vecka 12: 1 av 4 ord skrivna.')
    await p.reload()
    await p.press('text=Fortsätt')
    await p.view('quiz')
    q = await p.state('quiz')
    check('and gone on with, at the first word that is not', [q['cards'][0], q['typed'], await p.ev("document.activeElement.id"), await p.ev("document.getElementById('fc-quiz-0').value")],
          [first, [first['answer'], '', '', ''], 'fc-quiz-1', first['answer']])
    check('with nothing said to be gone', [await p.notice(), (await p.ev(OPEN) or {}).get('typed')], [None, [first['answer'], '', '', '']])
    await p.key('ArrowUp')
    up = await p.ev("document.activeElement.id")
    await p.key('ArrowDown')
    check('the arrows go up and down', [up, await p.ev("document.activeElement.id")], ['fc-quiz-0', 'fc-quiz-1'])
    await p.type('dogg')
    await p.reload()
    check('a page thrown away in the middle of a word still has it, and the word', [await p.text('#fc-open-text'), (await p.ev(OPEN))['typed']],
          ['Du har ett förhör kvar, Vecka 12: 2 av 4 ord skrivna.', [first['answer'], 'dogg', '', '']])
    await p.choose('farger', 'husdjur', 'familj')
    await p.press('text=Förhör')
    await p.view('quiz')
    of = await p.ev("['farger', 'husdjur', 'familj'].reduce((n, id) => n + FC_WORDS.topicsFor('en').flatMap(g => g.topics).find(t => t.id === id).words.filter(w => w.en).length, 0)")
    check('at most forty at a time', [await p.text('#fc-quiz-meta'), await p.ev("document.querySelectorAll('.fc-quiz-in').length")], [f'40 av {of} ord', 40])
    await p.home()
    check('a test nothing was written in is not kept, and does not take the place of the one that was left', [await p.text('#fc-open-text'), (await p.ev(OPEN) or {}).get('typed')],
          ['Du har ett förhör kvar, Vecka 12: 2 av 4 ord skrivna.', [first['answer'], 'dogg', '', '']])
    await p.press('.fc-lang [data-lang=es]')
    await p.choose('l2')
    await p.press('text=Förhör')
    await p.view('quiz')
    for at in (1, 0):
        await p.press(f'#fc-quiz-{at}')
        await p.type('rat')
        await p.press('#fc-quiz-accents [data-char="ó"]')
        await p.type('n')
    check('a Spanish letter goes where one is writing', [(await p.state('quiz'))['typed'], await p.ev("document.activeElement.id")], [['ratón', 'ratón'], 'fc-quiz-0'])


# ── Looking at the words first ───────────────────────────────────────────

@part
async def study(p, check):
    """Titta först: reading, covering, listening, choosing."""
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.choose('l1')
    await p.press('text=Titta först')
    await p.view('study')
    rows = "[...document.querySelectorAll('.fc-study-row')].map(r => [r.querySelector('.fc-study-sv').textContent, r.querySelector('.fc-study-x').textContent])"
    check('every word with its translation, and a loudspeaker', [await p.ev(rows), len(await p.texts('.fc-study-row .fc-say'))], [[list(w) for w in FOUR], 4])
    # How many things a row has, whether they are on one line, and the two words in columns as wide as each other.
    columns = """(([pic, sv, x, say]) => {
      const seen = [pic, sv, x, say].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect());
      return [seen.length, new Set(seen.map(r => Math.round((r.top + r.bottom) / 8))).size, Math.round(sv.offsetWidth - x.offsetWidth)]; })(document.querySelector('.fc-study-say').children)"""
    check('side by side, after their pictures', await p.ev(columns), [4, 1, 0])
    await p.press('.fc-study-row[data-i="0"] .fc-study-x')
    await p.press('.fc-study-row[data-i="1"] .fc-study-sv')
    check('a press on either word reads it out', await p.until("window.__spoken.map(s => s.text)", ['dog', 'cat']), ['dog', 'cat'])
    covered = "[...document.querySelectorAll('.fc-study-row')].map(r => r.dataset.covered)"
    seen = "(e => getComputedStyle(e).color !== 'rgba(0, 0, 0, 0)')(document.querySelector('.fc-study-row[data-i=\"0\"] .fc-study-x'))"
    await p.press('text=Täck engelska')
    check('one side covered, to the eye and to a screen reader', [await p.ev(covered), await p.ev(seen), await p.ev("document.querySelector('.fc-study-say').getAttribute('aria-label')")], [['x'] * 4, False, 'hund: visa engelska'])
    await p.shot('study.png')
    await p.press('.fc-study-row[data-i="0"] .fc-study-say')
    check('a press uncovers that word and reads it', [await p.ev(covered), await p.ev(seen), await p.until("window.__spoken.length", 3)], [['', 'x', 'x', 'x'], True, 3])
    await p.press('.fc-study-row[data-i="0"] .fc-study-say')
    check('and once more covers it, in silence', [await p.ev(covered), await p.ev("window.__spoken.length")], [['x'] * 4, 3])
    await p.press('.fc-study-row[data-i="1"] .fc-study-say')
    await p.press('text=Täck svenska')
    check('or the Swedish side, all of it', [await p.ev(covered), await p.ev("document.querySelector('.fc-study-say').getAttribute('aria-label')")], [['sv'] * 4, 'dog: visa svenska'])
    await p.press('text=Visa båda')
    await p.press('text=Välj ord')
    check('Välj ord: all of them ticked', [await p.text('#fc-study-count'), await p.ev("document.querySelectorAll('.fc-study-tick input:checked').length")], ['4 av 4 ord valda', 4])
    await p.press('text=Välj inga')
    check('none chosen: nothing to begin', [await p.text('#fc-study-count'), await p.ev("document.getElementById('fc-study-start').disabled")], ['0 av 4 ord valda', True])
    await p.press('.fc-study-tick input[data-i="0"]')
    await p.press('.fc-study-tick input[data-i="2"]')
    await p.press('text=Öva på de 2 orden')
    await p.phase('answer')
    r = await p.state()
    check('a round of the two that are ticked', sorted(k.split('|')[2] for k in r['keys']), ['butterfly', 'dog'])
    await p.home()
    await p.choose('husdjur')
    await p.press('text=Titta först')
    await p.press('text=Välj ord')
    await p.press('text=Välj inga')
    await p.press('.fc-study-tick input[data-i="0"]')
    await p.press('.fc-study-tick input[data-i="1"]')
    await p.press('text=Spara som egen lista')
    await p.view('home')
    check("or a list of one's own, ready to be named and saved", [await p.text('#fc-editor-title'), await p.ev("document.getElementById('fc-list-text').value")], ['Ny lista', 'hund = dog\nkatt = cat'])
    await p.home() if await p.state('view') != 'home' else None
    await p.press('text=Titta först')
    await p.press('text=Täck orden och börja öva')
    await p.phase('answer')
    check('and from there straight to all of them', (await p.state())['n'], 16)
    await p.load(storage=store(lists=[words(('flaggstång', 'flagpole'), ('yrke', 'trade'))]))
    await p.choose('l1')
    await p.press('text=Titta först')
    check('no room is kept for pictures where no word has one', await p.ev(columns), [3, 1, 0])


@part
async def read_aloud(p, check):
    """Titta först, all of it read out: the Swedish word, a pause, and the other."""
    swedish = "[{ lang: 'sv-SE', name: 'Alva', voiceURI: 'sv1' }, { lang: 'en-GB', name: 'Test English', voiceURI: 'en1' }]"
    await p.load(storage=store(lists=[words(*FOUR[:2])]), voices=swedish)
    await p.choose('l1')
    await p.press('text=Titta först')
    await p.press('text=▶ Läs upp alla')
    check('the row that is read is marked, and the button stops it', [await p.until("document.querySelectorAll('.fc-study-row[data-reading]').length", 1), await p.text('#fc-study-play')], [1, '■ Sluta läsa'])
    check('Swedish and then English, word by word', await p.until("window.__spoken.map(s => `${s.lang} ${s.text}`)", ['sv-SE hund', 'en-GB dog', 'sv-SE katt', 'en-GB cat']),
          ['sv-SE hund', 'en-GB dog', 'sv-SE katt', 'en-GB cat'])
    at = await p.ev("window.__spoken.map(s => s.at)")
    check('with time between them to say it oneself', at[1] - at[0] >= 700 and at[3] - at[2] >= 700, True)
    check('and then it is over', await p.until("document.getElementById('fc-study-play').textContent", '▶ Läs upp alla'), '▶ Läs upp alla')
    await p.press('text=▶ Läs upp alla')
    await p.until("window.__spoken.length", 5)
    await p.press('text=■ Sluta läsa')
    n = await p.ev("window.__spoken.length")
    await p.ev("new Promise(ok => setTimeout(ok, 1500))")
    check('stopped, it is silent', [await p.ev("window.__spoken.length") - n, await p.text('#fc-study-play'), await p.ev("document.querySelectorAll('[data-reading]').length")], [0, '▶ Läs upp alla', 0])
    await p.press('text=Täck engelska')
    await p.press('text=▶ Läs upp alla')
    check('the word that is covered is waited for longer', await p.until(f"(s => s.length === 2 && s[1].at - s[0].at >= 2200)(window.__spoken.slice({n}))", True), True)
    await p.home()
    n = await p.ev("window.__spoken.length")
    await p.ev("new Promise(ok => setTimeout(ok, 1500))")
    check('and so it is when the view is left', await p.ev("window.__spoken.length") - n, 0)


@part
async def study_bar(p, check):
    """The bar of Titta först stays at the top of what scrolls, under the site's header and not behind it."""
    for width, height, touch in ((1100, 700, False), (390, 664, True)):
        await p.load(width, height, touch=touch)
        await p.choose('husdjur')
        await p.press('text=Titta först')
        await p.view('study')
        bar = """(() => { const r = id => document.getElementById(id).getBoundingClientRect();
          return [Math.abs(r('fc-study-bar').top - r('fc-scroll').top) <= 1, document.getElementById('fc-study-bar').dataset.stuck]; })()"""
        check(f'{width} wide: in its place to begin with', await p.until(bar, [False, 'false']), [False, 'false'])
        await p.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')  # drawn there, as before anybody scrolls
        await p.ev("document.getElementById('fc-scroll').scrollTop = 400")
        check(f'{width} wide: scrolled, it is at the top, over a background', await p.until(bar, [True, 'true']), [True, 'true'])
        check(f'{width} wide: its buttons are to be reached', await p.ev("""[...document.querySelectorAll('#fc-study-bar button')].every((b) => {
          const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + 2); return !!at && (b === at || b.contains(at)); })"""), True)


# ── Voices ───────────────────────────────────────────────────────────────

# As a Mac has them: the one like a machine first, and the good one far down.
MAC = """[{ lang: 'en-US', name: 'Fred', voiceURI: 'f' }, { lang: 'en-US', name: 'Samantha', voiceURI: 'sam' }, { lang: 'en-GB', name: 'Daniel', voiceURI: 'dan' },
  { lang: 'es-ES', name: 'Eddy (spanska (Spanien))', voiceURI: 'eloquence.eddy' }, { lang: 'es-MX', name: 'Paulina', voiceURI: 'pau' }, { lang: 'es-ES', name: 'Mónica', voiceURI: 'mon' }]"""


@part
async def voices(p, check):
    """Which voice reads, and choosing another."""
    await p.load(voices=MAC)
    await p.press('#fc-settings summary')
    names = "[...document.getElementById('fc-voice').options].map(o => o.textContent)"
    check('two English voices to choose between, and not the one like a machine', await p.ev(names), ['Den bästa: Daniel (Storbritannien)', 'Daniel (Storbritannien)', 'Samantha (USA)'])
    await p.press('text=Provlyssna')
    await p.press('text=Provlyssna')
    check('Provlyssna: as usual, and once more slowly', await p.until("window.__spoken.map(s => [s.voice, s.rate])", [['Daniel', 0.85], ['Daniel', 0.55]]), [['Daniel', 0.85], ['Daniel', 0.55]])
    await p.ev("(s => { s.value = 'sam'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-voice'))")
    check('another voice is heard as it is chosen', await p.until("window.__spoken.at(-1).voice", 'Samantha'), 'Samantha')
    await p.reload()
    await p.begin('husdjur')
    await p.reply()
    check('and reads from then on', await p.until("(window.__spoken.at(-1) || {}).voice", 'Samantha'), 'Samantha')
    await p.home()
    await p.press('.fc-lang [data-lang=es]')
    await p.begin('husdjur')
    await p.reply()
    check('Spanish: by Mónica, not by Eddy who comes first', await p.until("(s => s && [s.voice, s.lang])(window.__spoken.at(-1))", ['Mónica', 'es-ES']), ['Mónica', 'es-ES'])
    await p.load(voices="[{ lang: 'es-ES', name: 'Eddy (spanska (Spanien))', voiceURI: 'eloquence.eddy' }]", storage=store(settings={'lang': 'es'}))
    await p.begin('husdjur')
    await p.reply()
    check('but he is better than nobody', await p.until("(window.__spoken.at(-1) || {}).lang", 'es-ES'), 'es-ES')
    await p.load(storage=store(lists=[words(('jag heter …', 'my name is …'))]))
    await p.begin('l1')
    a = await p.reply('my name is Kim')
    check('a gap takes any name, and is not read out', [a['feedback'], (await p.until("(window.__spoken[0] || {}).text", 'my name is ') or '').strip()], ['Rätt!', 'my name is'])


@part
async def no_voice(p, check):
    """A browser that cannot read the language out."""
    await p.load(voices='[]', storage=store(settings={'mode': 'lyssna'}))
    await p.press('#fc-settings summary')
    check('no listening, a word on why, no voices to choose from', [await p.ev("document.querySelector('input[name=mode][value=lyssna]').disabled"), await p.shown('#fc-speech-help'), await p.shown('#fc-voice-row')],
          [True, True, False])
    check('and the bar says what is done instead', await p.text('#fc-selbar-how'), 'Svenska → engelska · Skriv ordet')
    r = await p.begin('husdjur')
    check('which is writing', r['mode'], 'skriv')
    await p.reply()
    check('without a loudspeaker on the back', await p.shown('#fc-say-back'), False)
    await p.next_card(1)
    await p.home()
    await p.press('text=Titta först')
    check('nor in Titta först', [await p.shown('.fc-study-row .fc-say'), await p.shown('#fc-study-play'), 'höra' in await p.text('#fc-study-lead')], [False, False, False])
    await p.home()
    await p.ev(f"window.__voices = {driver.VOICES}; speechSynthesis.dispatchEvent(new Event('voiceschanged'))")
    check('voices that come later on are taken in', [await p.ev("document.querySelector('input[name=mode][value=lyssna]').disabled"), await p.shown('#fc-speech-help'), await p.text('#fc-selbar-how')],
          [False, False, 'Svenska → engelska · Lyssna och skriv'])


# ── Lists of one's own ───────────────────────────────────────────────────

@part
async def lists(p, check):
    """Writing a list, changing it, taking it away."""
    await p.load(storage=store({'en|till|dog|hund': fact(3)}))
    await p.press('text=＋ Ny lista')
    check('the editor opens under Mina glosor, the name in focus', [await p.shown('#fc-editor'), await p.ev("document.getElementById('fc-groups-own').nextElementSibling.id"), await p.ev("document.activeElement.id")],
          [True, 'fc-editor', 'fc-list-title'])
    heights = await p.ev("['.fc-photo-pick', '#fc-list-save'].map(s => Math.round(document.querySelector(`#fc-editor ${s}`).getBoundingClientRect().height))")
    check('the button for a picture is as high as the others', heights[0] == heights[1], True)
    await p.type('Vecka 12')
    await p.write('#fc-list-text', 'hund 🐶 = dog\nsvamp - mushroom\nbara ett ord\nstor = big, large')
    check('it counts the words, and says which line has no pair', await p.text('#fc-list-status'), '3 ord · rad 3 har inget = eller - mellan orden: ”bara ett ord”')
    check('and asks what a comma means', await p.text('#fc-list-commas-text'), 'Räcker det att svara med ett av orden i ”big, large”? Då ska det stå snedstreck mellan dem.')
    await p.press('text=Ja, byt kommatecknen mot snedstreck')
    check('either of them: a slash', [(await p.ev("document.getElementById('fc-list-text').value")).split('\n')[3], await p.shown('#fc-list-commas')], ['stor = big / large', False])
    await p.shot('editor.png')
    await p.press('text=Spara listan')
    check('saved: a tile of its own, chosen, and the editor closed', [await p.ev(PRESSED), await p.text('[data-set=l1] .wk-tile-title'), await p.shown('#fc-editor'), await p.notice()], [['l1'], 'Vecka 12', False, 'Listan Vecka 12 är sparad: 3 ord.'])
    check("hund = dog of one's own is the word of Djur, known already", await p.text('[data-set=l1] .wk-tile-meta'), '3 ord · 1 kan')
    await p.press('#fc-start')
    await p.phase('answer')
    await p.until_card(lambda r: r['key'] == 'en|till|dog|hund')
    check('with the picture its line had', await p.text('#fc-pic-front'), '🐶')
    await p.home()
    await p.press('text=Ändra')
    check('Ändra brings it back as text', [await p.text('#fc-editor-title'), await p.ev("document.getElementById('fc-list-text').value")], ['Ändra Vecka 12', 'hund 🐶 = dog\nsvamp = mushroom\nstor = big / large'])
    await p.write('#fc-list-title', 'Vecka 13')
    await p.press('text=Spara listan')
    check('another name, and still the same list', await p.ev("FC.inspect().store.lists.map(l => [l.id, l.name, l.words.length])"), [['l1', 'Vecka 13', 3]])
    await p.press('text=Ta bort')
    check('taking it away asks for a second press', [await p.text('.wk-btn-armed'), await p.ev("FC.inspect().store.lists.length")], ['Tryck igen för att ta bort', 1])
    await p.press('text=Tryck igen för att ta bort')
    check('and then it is gone', [await p.ev("FC.inspect().store.lists.length"), await p.shown('[data-set=l1]'), await p.notice()], [0, False, 'Listan Vecka 13 är borttagen.'])
    await p.load(storage=store(lists=[words(('hund', 'dog') if n > 1 else ('kvastskaft', 'broomstick'), name=f'Vecka {n}', id=f'l{n}') for n in range(1, 9)]))
    own = '#fc-groups-own .wk-tile-title'
    check('of many lists the five newest are shown', await p.texts(own), [f'Vecka {n}' for n in (8, 7, 6, 5, 4)])
    await p.write('#fc-find', 'kvast')
    await p.press('.fc-found-topic')
    check('and one that a search has found, once it is chosen', [await p.texts(own), await p.ev(PRESSED), len(await p.texts('.fc-found-topic'))], [[f'Vecka {n}' for n in (8, 7, 6, 5, 4, 1)], ['l1'], 1])
    await p.press('text=Visa alla 8 listor')
    check('and all of them when asked for', await p.texts(own), [f'Vecka {n}' for n in range(8, 0, -1)])


@part
async def draft(p, check):
    """What is being written is kept while it is written."""
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.press('text=＋ Ny lista')
    await p.type('Vecka 51')
    await p.write('#fc-list-text', 'snö = snow\ntomte')
    await p.need('it kept', "(FC.inspect().store.draft || {}).text", 'snö = snow\ntomte')
    await p.reload()
    check('a page thrown away and loaded again has it', [await p.shown('#fc-editor'), await p.text('#fc-editor-title'), await p.ev("['fc-list-title', 'fc-list-text'].map(id => document.getElementById(id).value)")],
          [True, 'Ny lista (inte sparad än)', ['Vecka 51', 'snö = snow\ntomte']])
    there = "['fc-editor-title', 'fc-list-title', 'fc-list-text'].map(id => (e => e.value === undefined ? e.textContent : e.value)(document.getElementById(id)))"
    still = ['Ny lista (inte sparad än)', 'Vecka 51', 'snö = snow\ntomte']
    await p.press('text=＋ Ny lista')
    check('＋ Ny lista once more shows it, and throws nothing away', [await p.ev(there), await p.ev('document.activeElement.id'), await p.notice()], [still, 'fc-list-title', None])
    await p.choose('l1')
    await p.press('text=Ändra')
    why = 'Listan du skriver på är inte sparad än. Spara den eller tryck på Avbryt, och försök sedan igen.'
    check('neither does another list that is to be changed, and it is said why', [await p.ev(there), await p.notice()], [still, why])
    await p.ev("document.getElementById('failureBanner').classList.remove('show')")
    await p.press('text=Titta först')
    await p.press('text=Välj ord')
    await p.press('text=Spara som egen lista')
    await p.view('home')
    check('nor one to be made of the words in Titta först', [await p.ev(there), await p.notice()], [still, why])
    await p.press('.fc-lang [data-lang=es]')
    check('and so has the page in the other language, which the list is for then', [await p.ev("document.getElementById('fc-list-text').value"), await p.ev("document.querySelector('input[name=listlang]:checked').value")], ['snö = snow\ntomte', 'es'])
    await p.press('#fc-editor [data-on-click="fc:closeEditor"]')
    check('Avbryt: gone', [await p.shown('#fc-editor'), await p.ev("FC.inspect().store.draft")], [False, None])
    await p.reload()
    check('for good', await p.shown('#fc-editor'), False)
    await p.press('text=＋ Ny lista')
    check('and the next one begins empty', await p.ev(there), ['Ny lista', '', ''])
    example = "[document.getElementById('fc-list-text').placeholder, ...document.querySelectorAll('#fc-editor .wk-help i')].map(e => e.textContent || e)"
    check('with an example in the language it is for', await p.ev(example), ['hund = el perro\nkatt = el gato\nmamma = la mamá / la madre', 'la mamá / la madre', 'hund 🐶 = el perro'])
    await p.press('input[name=listlang][value=en]')
    check('and in the other one, when it is for that', await p.ev(example), ['hund = dog\nkatt = cat\nmamma = mum / mom', 'mum / mom', 'hund 🐶 = dog'])


PASTE = """(text => {
  const box = document.getElementById('fc-list-text');
  box.focus();
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const e = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
  box.dispatchEvent(e);
  return e.defaultPrevented;
})"""


@part
async def paste(p, check):
    """A list pasted in, as a teacher wrote it."""
    await p.load()
    editor = "['fc-list-text', 'fc-list-title'].map(id => document.getElementById(id).value)"
    await p.press('text=＋ Ny lista')
    check('text that needs nothing done is pasted by the browser', await p.ev(f"{PASTE}('katt = cat')"), False)
    homework = 'Läxa i engelska åk 6 v 42: ord från texten\nLär dig orden:\n1 svarade – replied\n2. nickade – nodded\n3) klaga – complain\n4 20 = twenty'
    check('an assignment is taken in hand', await p.ev(f'{PASTE}({json.dumps(homework)})'), True)
    check('without its heading, instructions and numbers, named by its week', [await p.ev(editor), await p.text('#fc-list-status')], [['svarade – replied\nnickade – nodded\nklaga – complain\n20 = twenty', 'Vecka 42'], '4 ord'])
    await p.press('#fc-editor [data-on-click="fc:closeEditor"]')
    await p.press('text=＋ Ny lista')
    check('a list whose first words are weeks needs nothing done', await p.ev(f"{PASTE}({json.dumps('vecka 5 = week 5' + chr(10) + 'vecka 6 = week 6' + chr(10) + 'hund = dog')})"), False)
    await p.ev(f'{PASTE}({json.dumps("Läxa i engelska v 41" + chr(10) + "1 amazing - fantastisk" + chr(10) + "2 a champion - mästare" + chr(10) + "3 pleasant - trevlig")})')
    check('English first is turned, and the page says so', [await p.ev(editor), (await p.notice() or '').split(',')[0]], [['fantastisk = amazing\nmästare = a champion\ntrevlig = pleasant', 'Vecka 41'], 'Engelska stod först'])
    await p.press('text=Byt plats på orden')
    check('Byt plats på orden turns it back', (await p.ev(editor))[0], 'amazing = fantastisk\na champion = mästare\npleasant = trevlig')
    await p.write('#fc-list-text', '1. dog = hund\n2. cat = katt\n3. cow = ko')
    await p.press('text=Byt plats på orden')
    check('a numbered list typed in the box is turned without its numbers', (await p.ev(editor))[0], 'hund = dog\nkatt = cat\nko = cow')


# A QR code read back: the picture as a camera would have it, for a browser that can read one.
READ_QR = """(async () => {
  if (!('BarcodeDetector' in window)) return null;
  const svg = document.querySelector('.fc-qr svg').cloneNode(true);
  svg.setAttribute('width', 900); svg.setAttribute('height', 900);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 900;
  canvas.getContext('2d').drawImage(img, 0, 0, 900, 900);
  try { return ((await new BarcodeDetector({ formats: ['qr_code'] }).detect(canvas))[0] || {}).rawValue || ''; } catch (e) { return null; }
})()"""


LISTS = "FC.inspect().store.lists.map(l => [l.name, l.words.length])"
STILL = ' Det du skriver på är kvar, men inte sparat än.'


@part
async def share(p, check):
    """A list in a link: made here, opened by somebody else."""
    long = [words(*((f'ord{n} ord ord', f'word{n} word word') for n in range(many)), name=name, id=id) for many, name, id in ((200, 'Lång', 'l2'), (30, 'Halvlång', 'l3'))]
    await p.load(storage=store(lists=[words(*FOUR), *long]))
    await p.ev("(navigator.clipboard.writeText = async (text) => { window.__copied = text; }, 1)")
    await p.choose('l1')
    await p.press('text=Dela')
    await p.need('the link', "!!document.querySelector('.fc-share input')")
    link = await p.ev("document.querySelector('.fc-share input').value")
    check('Dela gives a link with the list in it, copied', [link.startswith(f'{ORIGIN}/flashcards.html#glosor='), await p.ev('window.__copied'), await p.text('.fc-share p')],
          [True, link, 'Länken är kopierad – klistra in den där du vill dela listan.'])
    check('and as a code for a camera', [await p.shown('.fc-qr svg'), await p.ev("document.querySelector('.fc-qr svg').getAttribute('aria-label')")], [True, 'QR-kod till listan Vecka 12'])
    code = "(d => { d.innerHTML = CY_QR.svg(CY_QR.encode(%s, { level: 'L' }), { border: 4, dark: '#000', light: '#fff', label: 'QR-kod till listan Vecka 12' }); return d.innerHTML; })(document.createElement('div'))"
    check('which is the code of the link', await p.ev(f"document.querySelector('.fc-qr').innerHTML === {code % json.dumps(link)}"), True)
    read = await p.ev(READ_QR)
    if read is None:
        print('      share: this browser reads no QR codes, so the code was not read back')
    else:
        check('and can be read', read, link)
    await p.shot('share.png')
    await p.press('text=Dela')
    check('Dela once more puts it away', await p.shown('.fc-share'), False)
    for id, what in (('l2', 'a list too long for a code says so'), ('l3', 'as does one whose code would be too fine for a camera')):
        await p.choose(id)
        await p.press('text=Dela')
        said = "(document.querySelector('.fc-share:not([hidden]) .wk-help') || {}).textContent"
        check(what, [await p.until(said, 'Listan är för lång för en QR-kod: skicka länken i stället.'), await p.shown('.fc-share:not([hidden]) svg')], ['Listan är för lång för en QR-kod: skicka länken i stället.', False])
        await p.press('text=Dela')

    await p.load(hash=link.split('.html')[1])
    offer = 'Någon har delat glosorna ”Vecka 12”: 4 ord på engelska.'
    check('the link offers the list, and adds nothing unasked', [await p.text('#fc-import-text'), await p.ev("FC.inspect().store.lists.length"), await p.shown('#fc-import-replace')], [offer, 0, False])
    await p.press('#fc-import summary')
    check('which can be looked at first', await p.texts('#fc-import-words li'), [f'{sv} – {x}' for sv, x in FOUR])
    await p.press('text=Lägg till i Mina glosor')
    check('Lägg till: it is theirs, chosen, and gone from the address', [await p.ev("FC.inspect().store.lists.length"), await p.ev(PRESSED), await p.ev("location.hash"), await p.shown('#fc-import')], [1, ['l1'], '', False])
    await p.begin('l1')
    await p.answer()
    await p.ev(f"location.hash = {json.dumps(link.split('#')[1])}")
    await p.view('home')
    check('a link opened in a page that is open already is offered as well, and the round is kept', [await p.until("document.getElementById('fc-import').hidden", False), await p.text('#fc-import-text'), await p.text('#fc-open-text')],
          [False, offer, 'Du har 3 kort kvar i Vecka 12.'])
    await p.press('text=Lägg till i Mina glosor')
    check('a list that is there already is not added twice', [await p.ev("FC.inspect().store.lists.length"), await p.notice()], [1, 'Listan Vecka 12 fanns redan.'])
    await p.load(storage=store(lists=[words(('hund', 'dog'))]), hash=link.split('.html')[1])
    await p.press('text=Byt ut min lista Vecka 12')
    await p.press('text=Tryck igen för att byta ut Vecka 12')
    check('one of the same name can take its place', [await p.ev("FC.inspect().store.lists.map(l => [l.id, l.words.length])"), await p.notice(), await p.ev("location.hash")], [[['l1', 4]], 'Listan Vecka 12 är utbytt: 4 ord.', ''])

    # The same, while a word is being put in and another changed in that list.
    await p.load(storage=store(lists=[words(('hund', 'dog'), ('ko', 'cov'))]))
    await p.choose('l1')
    await p.press('text=Ändra')
    await p.write('#fc-list-text', 'hund = dog\nko = cow\nis = ice')
    await p.ev(f"location.hash = {json.dumps(link.split('#')[1])}")
    await p.press('text=Byt ut min lista Vecka 12')
    await p.press('text=Tryck igen för att byta ut Vecka 12')
    box = "[!document.getElementById('fc-editor').hidden, document.getElementById('fc-list-text').value]"
    check('what is being written in it is not lost, and that is said', [await p.ev(box), await p.ev(LISTS), await p.notice()],
          [[True, 'hund = dog\nko = cow\nis = ice'], [['Vecka 12', 4]], f'Listan Vecka 12 är utbytt: 4 ord.{STILL}'])
    await p.press('text=Spara listan')
    got = await p.ev("FC.inspect().store.lists.map(l => l.words)")
    check('saved, the list has what came and what was written', [len(got), [pair for pair in [*map(list, FOUR), ['is', 'ice']] if pair not in got[0]]], [1, []])
    await p.load(storage=store(lists=[words(('hund', 'dog'))]), hash=link.split('.html')[1])
    await p.choose('l1')
    await p.press('text=Ändra')
    await p.press('text=Byt ut min lista Vecka 12')
    await p.press('text=Tryck igen för att byta ut Vecka 12')
    check('an editor nobody has written in is shut, for it holds the old words', [(await p.ev(box))[0], await p.notice()], [False, 'Listan Vecka 12 är utbytt: 4 ord.'])

    # The longest list there can be, in letters that take the most room in an address.
    rows = [[f'{n}{side}'.ljust(80, '€') for side in 'ab'] for n in range(200)]
    await p.load(storage=store(lists=[words(*rows, name='€' * 40)]))
    await p.ev("(navigator.clipboard.writeText = async (text) => { window.__copied = text; }, 1)")
    await p.choose('l1')
    await p.press('text=Dela')
    await p.need('its link', "!!document.querySelector('.fc-share input')")
    far = await p.ev('window.__copied')
    await p.load(hash=far.split('.html')[1])
    await p.press('text=Lägg till i Mina glosor')
    check('the longest list there can be comes whole through its link', [len(far) > 60000, await p.ev("FC.inspect().store.lists[0].words") == rows], [True, True])

    await p.load(hash=link.split('.html')[1])
    await p.press('text=Nej tack')
    check('Nej tack: nothing', [await p.ev("FC.inspect().store.lists.length"), await p.shown('#fc-import'), await p.ev("location.hash")], [0, False, ''])


@part
async def hostile_link(p, check):
    """A link somebody has made to do harm, or that is broken."""
    await p.load()
    made = await p.ev("""(() => {
      const json = JSON.stringify({ n: '<img src=x onerror="window.__pwned=1">', l: 'es', w: [['<b>fet</b>', '<script>window.__pwned=1</script>']] });
      const bytes = new TextEncoder().encode(json); let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
      return '#glosor=' + btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); })()""")
    await p.load(hash=made)
    await p.press('text=Lägg till i Mina glosor')
    await p.press('text=Dela')
    await p.until("!!document.querySelector('.fc-share input')")
    await p.press('text=Titta först')
    await p.view('study')
    study = await p.text('.fc-study-sv')
    await p.home()
    check('a hostile list is text wherever it is shown', [await p.text('[data-set=l1] .wk-tile-title'), study, await p.ev("document.querySelectorAll('main img[src=x], .wk-tile b, .fc-study-row b, main script').length"), await p.ev("!!window.__pwned"), await p.ev("FC.inspect().store.lists[0].lang")],
          ['<img src=x onerror="window.__pwned=1">', '<b>fet</b>', 0, False, 'es'])
    await p.load(hash='#glosor=aGVq')
    check('a link with no list in it says so, and is dropped', [await p.shown('#fc-import'), await p.ev("location.hash"), await p.notice()], [False, '', 'Länken innehöll ingen lista som gick att läsa.'])


# Where the keyboard is: the id of what has the focus, or which tile, button or choice it is; BODY when it is nowhere.
FOCUS = "(e => e === document.body ? 'BODY' : e.id || e.dataset.set || (e.dataset.i !== undefined ? `no ${e.dataset.i}` : e.textContent.replace(/\\s+/g, ' ').trim()))(document.activeElement)"


async def by_key(p, selector, key='Enter'):
    """A button pressed by somebody who has no mouse. Gives back where the keyboard is then."""
    await p.need(f'{selector} to press', f"(e => !!e && !e.disabled && e.checkVisibility())({driver.FIND}({json.dumps(selector)}))")
    await p.ev(f"{driver.FIND}({json.dumps(selector)}).focus()")
    await p.key(key)
    return await p.ev(FOCUS)


@part
async def both_forms(p, check):
    """A Spanish list with "niño/a" in it, as a schoolbook writes it: written, practised and shared."""
    await p.load(storage=store(settings={'lang': 'es'}))
    await p.press('text=＋ Ny lista')
    await p.write('#fc-list-text', 'barn = el/la niño/a\ntrött = cansado/-a\njag är trött = estoy cansado/a\nstudent = el/la estudiante')
    check('every line is a pair', await p.text('#fc-list-status'), '4 ord')
    await p.press('text=Spara listan')
    kept = [['barn', 'el niño|la niña'], ['trött', 'cansado|cansada'], ['jag är trött', 'estoy cansado|estoy cansada'], ['student', 'el estudiante|la estudiante']]
    check('kept as the words that are meant', await p.ev("FC.inspect().store.lists[0].words"), kept)
    await p.set(mode='skriv', dir='till')
    for typed in ({'barn': 'la niña', 'trött': 'cansada', 'jag är trött': 'estoy cansada', 'student': 'la estudiante'},
                  {'barn': 'el/la niño/a', 'trött': 'cansado/a', 'jag är trött': 'estoy cansado/a', 'student': 'el/la estudiante'}):
        await p.begin('l1')
        told = {}
        for _ in kept:
            r = await p.state()
            said = await p.reply(typed[r['front']])
            told[r['front']] = [said['shown'], said['verdict']]
            await p.on(r['i'])
        check('either is right, and so are both as the book writes them', told, {sv: [x.split('|')[0], '✓ Rätt'] for sv, x in kept})
        await p.view('summary')
        await p.home()
    await p.press('text=Ändra')
    check('in the editor both are written out', (await p.ev("document.getElementById('fc-list-text').value")).split('\n')[0], 'barn = el niño / la niña')
    await p.press('#fc-editor [data-on-click="fc:closeEditor"]')

    # A list that was saved with the ending for an answer, and a card of it that is known.
    await p.load(storage=store({'es|till|nino|barn': fact(3)}, [words(('barn', 'niño|a'), lang='es')], {'lang': 'es', 'mode': 'skriv'}))
    check('a list that is here already is put right, and what is known of it is still known',
          await p.ev("[FC.inspect().store.lists[0].words[0][1], FC.inspect().status('es|till|nino|barn')]"), ['niño|niña', 'kan'])


@part
async def odd_words(p, check):
    """Lists with words that have a slash, a sign, a picture or how they are pronounced in them."""
    rows = [('fart', 'km/h'), ('halv', '1/2'), ('utropstecken', '!'), ('hund', 'dog [dɒg]'), ('mamma', '|mom'), ('katt', '🐱')]
    await p.load(storage=store(lists=[words(*rows)]))
    await p.begin('l1')
    asked = {}
    for _ in rows:
        r = await p.state()
        front, typed = await p.text('#fc-prompt .fc-prompt-text'), {'utropstecken': '!', 'hund': 'dog', '🐱': 'katt'}.get(r['front'])
        said = await p.reply(typed or r['answer'])
        asked[front] = [said['shown'], said['verdict'], said['feedback']]
        await p.on(r['i'])
    check('each can be answered right, whole, and the word is asked of its picture', asked,
          {front: [shown, '✓ Rätt', 'Rätt!'] for front, shown in (('fart', 'km/h'), ('halv', '1/2'), ('utropstecken', '!'), ('hund', 'dog [dɒg]'), ('mamma', 'mom'), ('🐱', 'katt'))})
    await p.view('summary')
    await p.home()
    await p.begin('l1', dir='fran')
    keys = (await p.state())['keys']
    check('the other way round too: from the picture to the word, and once', [len(keys), sum('|katt' in k for k in keys)], [6, 1])
    await p.home()
    await p.press('text=Ändra')
    check('in the editor they are as they were written, without the slash that had nothing before it', await p.ev("document.getElementById('fc-list-text').value"),
          'fart = km/h\nhalv = 1/2\nutropstecken = !\nhund = dog [dɒg]\nmamma = mom\nkatt = 🐱')
    await p.write('#fc-list-text', 'EU:s flagga - the EU flag\nfart = km/h\nhund = dog; hound\nmamma = /')
    check('what is read of them while they are written', await p.text('#fc-list-status'), '3 ord · rad 4 saknar ett av orden: ”mamma = /”')
    await p.press('text=Spara listan')
    check('and kept', await p.ev("FC.inspect().store.lists[0].words"), [['EU:s flagga', 'the EU flag'], ['fart', 'km/h'], ['hund', 'dog|hound']])
    await p.set(dir='till', mode='skriv')
    await p.press('#fc-start')
    await p.phase('answer')
    await p.until_card(lambda r: r['front'] == 'fart')
    await p.reply('mph')
    await p.press('#fc-count')
    await p.press('#fc-add')
    check('an answer added to a list', await p.ev("FC.inspect().store.lists[0].words[1]"), ['fart', 'km/h|mph'])
    await p.load(storage=store(lists=[words(('i dag', 'today'), ('stor', 'big'), ('liten', 'small'), ('snö', 'snow'))], settings={'dir': 'fran', 'count': 0}))
    await p.begin('tid')
    await p.until_card(lambda r: r['front'] == 'today')
    said = await p.reply('idag')
    check('idag is as right as i dag', [said['verdict'], said['feedback']], ['✓ Rätt', 'Rätt!'])


@part
async def tips(p, check):
    """Tips tells the beginning of an answer and never all of it, and the keyboard goes on from there."""
    hint = "document.querySelector('#fc-hint:not([hidden]) .fc-hint-letters')?.textContent.replace(/\\u00a0/g, ' ')"
    await p.load()
    await p.begin('tal', dir='fran', count=0)
    await p.until_card(lambda r: r['front'] == 'sixty')
    await p.press('text=Tips')
    check('a number in figures: the beginning of its word', [await p.ev(hint), await p.ev(FOCUS)], ['s _ _ _ _ _', 'fc-input'])
    await p.home()
    await p.load(storage=store(settings={'lang': 'es'}))
    await p.begin('klockan')
    await p.until_card(lambda r: r['answer'] == '¿qué hora es?')
    await p.press('text=Tips')
    check('a question in Spanish: the letter after its sign', await p.ev(hint), '¿ q _ _   h _ _ _   e _ ?')
    await p.shot('tip-sign.png')
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.begin('l1', mode='valj')
    check('among four: the keyboard goes on to the first of them', await by_key(p, 'text=Tips'), 'no 0')
    await p.home()
    await p.begin('l1', mode='vand')
    check('a card to turn: to the button that turns it', await by_key(p, 'text=Tips'), 'fc-flip')
    await p.key('Enter')
    await p.phase('judge')


@part
async def overfull(p, check):
    """A list of more words than there is room for."""
    await p.load()
    await p.press('text=＋ Ny lista')
    await p.type('Hela boken')
    lines = [f'ord{n} = word{n}' for n in range(1, 214)]
    await p.write('#fc-list-text', '\n'.join(lines))
    check('it says how many have no room, and from which line', await p.text('#fc-list-status'),
          '200 ord · 13 ord får inte plats, från rad 201: en lista har högst 200. Lägg dem i en lista till.')
    await p.shot('overfull.png')
    await p.press('text=Spara listan')
    box = "(e => [e.value.split('\\n').length, e.value.slice(e.selectionStart, e.selectionEnd)])(document.getElementById('fc-list-text'))"
    check('it is not saved without them, and is told why', [await p.ev("FC.inspect().store.lists.length"), await p.shown('#fc-editor'), (await p.notice() or '').split(':')[0]], [0, True, 'Listan är inte sparad'])
    check('and they are marked in the box, to be cut out', [await p.ev(box), await p.ev(FOCUS)], [[213, '\n'.join(lines[200:])], 'fc-list-text'])
    await p.key('Backspace')
    await p.need('them gone', "document.getElementById('fc-list-text').value.trim().split('\\n').length", 200)
    check('then there is room', await p.text('#fc-list-status'), '200 ord')
    await p.press('text=Spara listan')
    check('and it is saved', await p.ev("FC.inspect().store.lists.map(l => l.words.length)"), [200])


@part
async def offer_waits(p, check):
    """A list in a link that is not answered at once."""
    await p.load()
    link = await p.ev("'#glosor=' + FC_WORDS.encodeShare({ name: 'Vecka 12', lang: 'en', words: [['hund', 'dog'], ['katt', 'cat']] })")
    small = {'width': 844, 'height': 390, 'touch': True}  # a phone on its side
    await p.load(hash=link, **small)
    check('it is offered', await p.shown('#fc-import'))
    await p.begin('husdjur')
    low = "(r => r.bottom <= innerHeight && r.top >= 0)(document.getElementById('fc-input').getBoundingClientRect())"
    check('a round begun without an answer to it has the page to itself, the field in sight', [await p.shown('#fc-import'), await p.ev(low)], [False, True])
    await p.shot('offer-in-a-round.png')
    await p.home()
    check('and it is there again when one comes back', [await p.shown('#fc-import'), await p.text('#fc-import-text')], [True, 'Någon har delat glosorna ”Vecka 12”: 2 ord på engelska.'])
    for button, view in (('text=Titta först', 'study'), ('text=Förhör', 'quiz')):
        await p.load(hash=link)
        await p.choose('husdjur')
        await p.press(button)
        await p.view(view)
        check(f'nor is it in the way in {view}', await p.shown('#fc-import'), False)
    for after in ('.', ')', '%20', '%2C', '.)'):
        await p.load(hash=link + after)
        check(f'a link that {after} has come along with is read all the same', await p.text('#fc-import-text'), 'Någon har delat glosorna ”Vecka 12”: 2 ord på engelska.')
    for broken in ('#glosor=', '#glosor=.', link[:40]):
        await p.load(hash=broken)
        check(f'one with no list left in it says so: {broken}', [await p.shown('#fc-import'), await p.ev('location.hash'), await p.notice()], [False, '', 'Länken innehöll ingen lista som gick att läsa.'])


@part
async def keys_go_on(p, check):
    """What is pressed is gone afterwards, or cannot be pressed again: the keyboard goes on from where that leads."""
    weeks = [words(*FOUR, name=f'Vecka {n}', id=f'l{n}') for n in range(1, 9)]
    await p.load(storage=store(lists=weeks))
    await p.choose('husdjur')
    check('Rensa: to the tile that was chosen last', await by_key(p, '#fc-clear'), 'husdjur')
    check('Visa alla listor: to the first that was not there', await by_key(p, 'text=Visa alla 8 listor'), 'l3')
    await p.choose('l7')
    await by_key(p, 'text=Ändra')
    check('Avbryt: back to Ändra', [await by_key(p, '#fc-editor [data-on-click="fc:closeEditor"]'), await p.shown('#fc-editor')], ['Ändra', False])
    await by_key(p, 'text=＋ Ny lista')
    check('and to Ny lista', await by_key(p, '#fc-editor [data-on-click="fc:closeEditor"]'), '＋ Ny lista')
    await by_key(p, 'text=＋ Ny lista')
    await p.type('Vecka 9')
    await p.write('#fc-list-text', 'stor = big, large')
    check('Ja, byt kommatecknen: to Spara listan', await by_key(p, 'text=Ja, byt kommatecknen mot snedstreck'), 'fc-list-save')
    await p.key('Enter')
    check('Spara listan: to its tile', [await p.ev(FOCUS), await p.shown('#fc-editor')], ['l9', False])
    await p.choose('l7')
    await by_key(p, 'text=Ta bort')
    check('Ta bort: to the list after it', [await by_key(p, 'text=Tryck igen för att ta bort'), await p.ev("FC.inspect().store.lists.length")], ['l6', 8])
    await p.choose('husdjur')
    check('Titta först: to the words', [await by_key(p, '#fc-study-btn'), await p.ev("FC.inspect().view")], ['fc-study-title', 'study'])
    await p.home()
    await p.load(storage=store(lists=[words(*FOUR)]))
    await p.choose('l1')
    await by_key(p, 'text=Ta bort')
    check('the only list taken away: to Ny lista', await by_key(p, 'text=Tryck igen för att ta bort'), '＋ Ny lista')
    link = await p.ev("'#glosor=' + FC_WORDS.encodeShare({ name: 'Vecka 12', lang: 'en', words: [['hund', 'dog']] })")
    for button, goes in (('text=Lägg till i Mina glosor', 'l1'), ('text=Nej tack', 'fc-home')):
        await p.load(hash=link)
        check(f'{button[5:]}: to {goes}', await by_key(p, button), goes)
    await p.load(storage=store(lists=[words(('hund', 'hound'))]), hash=link)
    await by_key(p, '#fc-import-replace')
    check('Byt ut min lista: to its tile', await by_key(p, '#fc-import-replace'), 'l1')
    two = json.loads(store())
    two['profiles']['p2'] = {**two['profiles']['p1'], 'name': 'Bo'}
    await p.load(storage=json.dumps(two))
    await p.ev("document.getElementById('fc-settings').open = true")
    await by_key(p, '#fc-remove')
    check('Ta bort somebody, and one is left: to Vem övar?', [await by_key(p, '#fc-remove'), await p.shown('#fc-remove')], ['fc-who', False])


@part
async def persons(p, check):
    """Titta först with verbs in six persons, and with pictures of one's own."""
    await p.load(storage=store(settings={'lang': 'es'}), voices="[...%s, { lang: 'sv-SE', name: 'Test Svenska', voiceURI: 'sv1' }]" % driver.VOICES)
    await p.choose('konj1')
    await p.press('text=Titta först')
    rows = "[...document.querySelectorAll('.fc-study-row')].slice(0, 6).map(r => [r.querySelector('.fc-study-sv').textContent, r.querySelector('.fc-study-x').textContent])"
    ser = list(zip(('jag', 'du', 'han / hon', 'vi', 'ni', 'de'), ('yo soy', 'tú eres', 'él es', 'nosotros somos', 'vosotros sois', 'ellos son')))
    check('each row says which person it is', await p.ev(rows), [[f'vara ({who})', x] for who, x in ser])
    await p.press('text=Täck spanska')
    await p.shot('study-persons.png')
    await p.press('text=▶ Läs upp alla')
    check('and so it is read out', await p.until("window.__spoken.slice(0, 2).map(s => s.text)", ['jag, vara', 'yo soy']), ['jag, vara', 'yo soy'])
    await p.press('text=■ Sluta läsa')
    await p.load(storage=store(lists=[words(('pirat 🏴‍☠️', 'pirate'), ('hund', 'dog'), ('mamma|mor', 'mum 🦸'))]))
    await p.choose('l1')
    await p.press('text=Titta först')
    await p.press('text=Välj ord')
    await p.press('text=Spara som egen lista')
    await p.view('home')
    check("a list made of a list keeps the pictures that were its own, and a theme's needs none", await p.ev("document.getElementById('fc-list-text').value"), 'pirat 🏴‍☠️ = pirate\nhund = dog\nmamma / mor 🦸 = mum')
    await p.press('text=Spara listan')
    await p.choose('l2')
    await p.press('text=Titta först')
    check('so the words have them still', await p.ev("[...document.querySelectorAll('.fc-study-pic')].map(e => e.textContent)"), ['🏴‍☠️', '🐶', '🦸'])


# ── Who practises, and what is kept ──────────────────────────────────────

@part
async def people(p, check):
    """Several who practise in one browser."""
    await p.load(storage=store({'en|till|dog|hund': fact(3)}, settings={'mode': 'valj', 'look': 'natt'}, days={day(0): 5, day(1): 5}))
    await p.press('#fc-settings summary')
    check('one alone cannot be taken away', [await p.shown('#fc-remove'), await p.text('#fc-rename-btn')], [False, 'Byt namn på Kim'])
    called = """[...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]), textarea')]
      .filter(e => /name|namn/i.test([e.id, e.name, e.placeholder, e.ariaLabel, ...[...e.labels].map(l => l.textContent)].join())).map(e => e.id)"""
    check('no field is called a name: Safari would offer to fill in a contact', await p.ev(called), [])
    await p.press('text=+ Ny')
    await p.key('Escape')
    check('Escape: nobody new', [await p.shown('#fc-newperson'), await p.ev("document.activeElement.id")], [False, 'fc-newperson-btn'])
    await p.press('text=+ Ny')
    await p.type('Alva')
    await p.key('Enter')
    who = "(s => [s.options[s.selectedIndex].textContent, s.options.length])(document.getElementById('fc-who'))"
    check('somebody new, with nothing practised and settings and a look of their own', [await p.ev(who), await p.ev("FC.inspect().status('en|till|dog|hund')"), await p.text('#fc-settings-sum'), await p.ev("document.documentElement.dataset.look || 'kvot'")],
          [['Alva', 2], 'none', 'Svenska → engelska · Skriv ordet · 20 kort per omgång', 'kvot'])
    await p.press('text=Byt namn på Alva')
    check('the name to change is there to write over', await p.ev("[document.activeElement.id, document.activeElement.value]"), ['fc-called', 'Alva'])
    await p.type('Alva N')
    await p.key('Enter')
    check('and is changed', [await p.ev(who), await p.text('#fc-rename-btn')], [['Alva N', 2], 'Byt namn på Alva N'])
    await p.ev("(s => { s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-who'))")
    check('back to the first: their progress, their settings, their look', [await p.ev("FC.inspect().status('en|till|dog|hund')"), await p.ev("FC.inspect().store.profiles.p1.settings.mode"), await p.ev("document.documentElement.dataset.look")], ['kan', 'valj', 'natt'])
    await p.reload()
    check('and it is they who practise the next time too', await p.ev(who), ['Kim', 2])
    await p.press('#fc-settings summary')
    await p.press('text=Nollställ framstegen för Kim')
    check('starting over asks for a second press', [await p.text('#fc-reset'), await p.ev("FC.inspect().status('en|till|dog|hund')")], ['Tryck igen för att radera allt för Kim', 'kan'])
    await p.press('#fc-reset')
    check('and then all is gone, but the settings', [await p.ev("FC.inspect().status('en|till|dog|hund')"), await p.shown('#fc-today'), await p.ev("FC.inspect().store.profiles.p1.settings.mode"), await p.notice()], ['none', False, 'valj', 'Framstegen för Kim är raderade.'])
    r = await p.begin('dagar')
    await p.taken(p.key(str(r['options'].index(r['answer']) + 1)))
    await p.home()
    check('the days as well', await p.text('#fc-today-text'), 'I dag: 1 kort')
    await p.press('text=Ta bort Kim')
    await p.press('text=Tryck igen för att ta bort Kim')
    check('so does taking somebody away', [await p.ev(who), await p.shown('#fc-remove'), await p.notice()], [['Alva N', 1], False, 'Kim är borttagen.'])


@part
async def file(p, check):
    """Everything saved to a file, and read in on another computer."""
    await p.load(storage=store({'en|till|dog|hund': fact(3)}, lists=[words(*FOUR)], name='Alva'))
    await p.ev("""(() => {
      const make = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (b) => { window.__blob = b; return make(b); };
      HTMLAnchorElement.prototype.click = function () { window.__saved = this.download; };
      return 1; })()""")
    await p.press('#fc-settings summary')
    await p.press('text=Spara till en fil')
    check('a file named by its day', await p.ev("window.__saved"), f'glosor-{day()}.json')
    text = await p.ev("window.__blob.text()")
    with tempfile.TemporaryDirectory() as folder:
        saved, other = os.path.join(folder, 'glosor.json'), os.path.join(folder, 'other.json')
        with open(saved, 'w', encoding='utf-8') as f:
            f.write(text)
        with open(other, 'w', encoding='utf-8') as f:
            f.write('{"hello": 1}')
        there = store({'en|till|cat|katt': fact(1, w=1)}, name='Kim')
        await p.load(storage=there)
        await p.press('#fc-settings summary')
        await p.files('#fc-copy-file', other)
        check('some other file is said to be one', [await p.until("(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent", 'Det där är ingen fil som är sparad från Glosor.'), await p.shown('#fc-copy-found')],
              ['Det där är ingen fil som är sparad från Glosor.', False])
        await p.press('text=＋ Ny lista')
        await p.write('#fc-list-text', 'is = ice')
        await p.files('#fc-copy-file', saved)
        months = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december']
        now = datetime.date.today()
        what = f'Filen är från den {now.day} {months[now.month - 1]} {now.year} och har Alva (1 ord) och 1 egen lista.'
        check('what is in it is told before anything is done', [await p.until("document.getElementById('fc-copy-text').textContent", what), await p.ev("Object.keys(FC.inspect().store.profiles).length")], [what, 1])
        await p.shot('file.png')
        await p.press('text=Lägg ihop med det som finns här')
        names = "Object.values(FC.inspect().store.profiles).map(x => [x.name, Object.keys(x.facts).join()])"
        check('put together: both are there, and the list', [await p.ev(names), await p.ev("FC.inspect().store.lists.map(l => l.name)"), await p.notice()],
              [[['Kim', 'en|till|cat|katt'], ['Alva', 'en|till|dog|hund']], ['Vecka 12'], 'Filen är inläst: 1 person och 1 lista till.'])
        check('the keyboard is where a file is chosen', await p.ev(FOCUS), 'fc-copy-file')
        await p.files('#fc-copy-file', saved)
        check('and so it is when nothing is to be done with one', await by_key(p, '#fc-copy-found [data-on-click="fc:copyNo"]'), 'fc-copy-file')
        writing = "[!document.getElementById('fc-editor').hidden, (FC.inspect().store.draft || {}).text]"
        check('and a list that is being written can be written on', await p.until(writing, [True, 'is = ice']), [True, 'is = ice'])
        await p.load(storage=there)
        await p.press('text=＋ Ny lista')
        await p.write('#fc-list-text', 'is = ice')
        await p.need('it kept', writing, [True, 'is = ice'])
        await p.press('#fc-settings summary')
        await p.files('#fc-copy-file', saved)
        await p.press('text=Byt ut allt')
        check('to put all of it in its place asks for a second press', [await p.text('#fc-copy-replace'), (await p.ev(names))[0][0]], ['Tryck igen: allt som finns här försvinner', 'Kim'])
        await p.press('#fc-copy-replace')
        check('and then what was here is gone, but for the list that is being written', [await p.ev(names), await p.notice(), await p.ev(writing)],
              [[['Alva', 'en|till|dog|hund']], f'Allt är utbytt mot det som finns i filen.{STILL}', [True, 'is = ice']])
        await p.reload()
        check('for good, and that list is kept too', [await p.ev(names), await p.until(writing, [True, 'is = ice'])], [[['Alva', 'en|till|dog|hund']], [True, 'is = ice']])
        await p.press('text=Spara listan')
        check('and can be saved, beside those of the file', await p.ev(LISTS), [['Vecka 12', 4], ['Min lista', 1]])

        # Words being written in a list that is here: the file has the same list, or another with its number.
        for name, title, after in (('Vecka 12', 'Ändra Vecka 12', [['Vecka 12', 5]]), ('Djur', 'Ny lista (inte sparad än)', [['Vecka 12', 4], ['Djur', 2]])):
            mine = FOUR if name == 'Vecka 12' else (('ko', 'cow'),)
            await p.load(storage=store(lists=[words(*mine, name=name)]))
            await p.choose('l1')
            await p.press('text=Ändra')
            await p.write('#fc-list-text', '\n'.join(f'{sv} = {x}' for sv, x in (*mine, ('is', 'ice'))))
            await p.ev("document.getElementById('fc-settings').open = true")  # the editor may still be scrolling into view
            await p.files('#fc-copy-file', saved)
            await p.press('text=Byt ut allt')
            await p.press('#fc-copy-replace')
            check(f'what is written in {name} is kept, and the page says in which list', [await p.text('#fc-editor-title'), (await p.ev(writing))[0], (await p.notice() or '').endswith(STILL)], [title, True, True])
            await p.press('text=Spara listan')
            check('and saving it takes nothing from the lists of the file', await p.ev(LISTS), after)
        await p.load(storage=store(lists=[words(('ko', 'cow'), name='Djur')]))
        await p.choose('l1')
        await p.press('text=Ändra')
        await p.ev("document.getElementById('fc-settings').open = true")  # the editor may still be scrolling into view
        await p.files('#fc-copy-file', saved)
        await p.press('text=Byt ut allt')
        await p.press('#fc-copy-replace')
        check('an editor nobody has written in is shut', [await p.ev(writing), await p.notice()], [[False, None], 'Allt är utbytt mot det som finns i filen.'])


@part
async def storage(p, check):
    """Storage that is broken, or not the page's own."""
    await p.load(storage='{not json')
    check('broken: the page starts afresh', await p.ev("[document.querySelectorAll('#fc-groups .wk-tile').length, FC.inspect().store.current]"), [35, 'p1'])
    bad = {'v': 1, 'current': 'p1', 'profiles': {'p1': {'name': '<b>x</b>', 'settings': {'lang': 'fr', 'mode': 'hack', 'count': 7},
           'facts': {'__proto__': {'n': 3, 'box': 3}, 'en|till|dog|hund': {'n': 'x'}}, 'open': {'kind': 'round', 'lang': 'en', 'cards': 7}, 'days': {'x': 3}}, 'evil': {'name': 'y'}},
           'lists': [{'id': 'l1', 'name': 'ok', 'lang': 'en', 'words': [['a', 'b'], [1, 2]]}, {'id': 'x', 'lang': 'en', 'words': [['a', 'b']]}, {'id': 'l2', 'lang': 'de', 'words': [['a', 'b']]}]}
    await p.load(storage=json.dumps(bad))
    check('unknown settings, people and lists are dropped; the good list keeps its good word',
          await p.ev("(s => [s.profiles.p1.settings.lang, s.profiles.p1.settings.mode, s.profiles.p1.settings.count, Object.keys(s.profiles).join(), s.lists.map(l => l.id + ':' + l.words.length).join(), s.profiles.p1.open])(FC.inspect().store)"),
          ['en', 'skriv', 20, 'p1', 'l1:1', None])
    check('a name is text', await p.ev("[document.getElementById('fc-who').options[0].textContent, !!document.querySelector('#fc-who b')]"), ['<b>x</b>', False])
    check('and a key cannot reach the prototype', await p.ev("[({}).n === undefined, FC.inspect().status('en|till|dog|hund')]"), [True, 'none'])
    await p.load()
    await p.ev("Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }")
    await p.begin('husdjur')
    await p.answer()
    full = 'Framstegen kan inte sparas i den här webbläsaren. De finns kvar tills du stänger sidan.'
    warned = "(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent"
    check('a browser that can keep nothing: that is said', await p.until(warned, full), full)
    await p.ev("document.querySelector('#failureBanner .failure-banner-text').textContent = ''")
    await p.answer()
    await p.home()
    check('once, and the page goes on with what it has', [await p.ev(warned) or '', await p.text('#fc-today-text'), await p.text('#fc-open-text')], ['', 'I dag: 2 kort', 'Du har 14 kort kvar i Djur hemma och på gården.'])


# ── On paper ─────────────────────────────────────────────────────────────

async def on_paper(p, how, pages=True):
    """What is printed, as the browser would print it: a PDF, and how many pages of which sizes that is. Or only the sheet made."""
    await p.ev("window.__printed = 0; window.print = () => { window.__printed += 1; }")
    await p.press('text=Skriv ut …')
    await p.press(f'[data-print="{how}"]')
    await p.need('it printed', 'window.__printed', 1)
    if not pages:
        return None
    pdf = base64.b64decode((await p.call('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': False}))['data'])
    if SHOTS:
        with open(os.path.join(SHOTS, f'{how}.pdf'), 'wb') as f:
            f.write(pdf)
    sizes = {tuple(round(float(x)) for x in m.split()[2:]) for m in re.findall(r'/MediaBox\s*\[([^\]]*)\]', pdf.decode('latin-1'))}
    return pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages'), sizes


A4 = {(595, 842)}
# What a printed card has no room for.
CUT_OFF = """[...document.querySelectorAll('#wk-print .wk-pc:not(.wk-pc-empty)')].flatMap((card) => {
  const box = card.getBoundingClientRect(), top = card.querySelector('.wk-pc-band').getBoundingClientRect().bottom;
  return [...card.children].slice(1).filter(e => (r => r.top < top - 1 || r.bottom > box.bottom + 1 || e.scrollWidth > e.clientWidth + 1)(e.getBoundingClientRect())).map(e => e.textContent);
})"""


@part
async def printing(p, check):
    """Cards to cut out, a list to fold, a test to write on."""
    await p.load()
    await p.choose('farger', 'husdjur')
    await p.press('text=Skriv ut …')
    check('three things to print', [await p.text('#fc-printbox-what'), await p.texts('#fc-printbox b')], ['Färger och Djur hemma och på gården · 27 ord', ['Kort att klippa ut', 'Ordlista att vika', 'Förhör på papper']])
    await p.press('#fc-printbox [data-on-click="fc:closePrint"]')
    pages = await on_paper(p, 'kort')
    sheets = await p.ev("[...document.querySelectorAll('#wk-print .wk-sheet')].map(s => [s.dataset.side, s.querySelectorAll('.wk-pc:not(.wk-pc-empty)').length])")
    check('27 cards: two sheets, front and back', sheets, [['front', 18], ['back', 18], ['front', 9], ['back', 9]])
    row = await p.ev("""[[...document.querySelectorAll('#wk-print .wk-sheet')[0].querySelectorAll('.wk-pc-eq')].slice(0, 3).map(e => e.textContent),
      [...document.querySelectorAll('#wk-print .wk-sheet')[1].querySelectorAll('.wk-pc-ans')].slice(0, 3).map(e => e.textContent)]""")
    check('Swedish on the front, and behind each, mirrored, the English', row, [['röd', 'blå', 'gul'], ['yellow', 'blue', 'red']])
    check('four A4 pages', pages, (4, A4))
    pages = await on_paper(p, 'lista')
    check('the list: each word on a row, on A4', [await p.ev("document.querySelectorAll('.fc-paper-list tbody tr').length"), await p.ev("[...document.querySelectorAll('.fc-paper-list tbody tr:first-child td')].map(e => e.textContent)"), pages[1]], [27, ['röd', 'red'], A4])
    pages = await on_paper(p, 'prov')
    asked = await p.ev("[...document.querySelectorAll('.fc-paper-test li span')].map(e => e.textContent)")
    key = await p.ev("[...document.querySelectorAll('.fc-paper-key li')].map(li => [li.querySelector('span').textContent, li.querySelector('b').textContent])")
    check('the test: every word once, on two sheets, and the answers on one of their own in the same order', [len(asked), len(set(asked)), [k for k, _ in key] == asked, dict(key)['röd'], pages], [27, 27, True, 'red', (3, A4)])
    await p.press('#fc-settings summary')
    await p.press('#fc-looks [data-look=rymden]')
    await on_paper(p, 'lista')
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    ink = await p.ev("['h1', 'td'].map(s => getComputedStyle(document.querySelector(`#wk-print ${s}`)).color)")
    check('black on paper from a dark look too', ink, ['rgb(0, 0, 0)'] * 2)
    thin = await p.ev("""(() => {
      const px = w => parseFloat(w) * (w.endsWith('mm') ? 96 / 25.4 : 1), out = [];
      for (const sheet of document.styleSheets) for (const media of sheet.cssRules) if (media.media && media.media.mediaText === 'print') for (const rule of media.cssRules) {
        if (rule.selectorText && rule.selectorText.includes('.fc-')) for (const k of rule.style) if (/^border-\\w+-width$/.test(k)) out.push([rule.selectorText, px(rule.style.getPropertyValue(k))]);
      }
      return [out.length > 3, out.filter(([, w]) => w < 1)]; })()""")
    check('and no line thinner than a pixel, which an iPhone leaves out', thin, [True, []])
    await p.call('Emulation.setEmulatedMedia', {'media': ''})

    await p.load(storage=store(lists=[words(('hund', '🐶'), ('🐱', 'cat'), ('fart', 'km/h'), ('mamma', 'mum|mom'))]))
    await p.choose('l1', 'fraser')
    await on_paper(p, 'lista', pages=False)
    listed = dict(await p.ev("[...document.querySelectorAll('.fc-paper-list tbody tr')].map(tr => [...tr.children].map(td => td.textContent))"))
    check('the list has the Swedish to the left where a word is asked from its picture too, and every right answer once, written one way',
          [listed.get(k) for k in ('hund', '🐱', 'fart', 'mamma', 'jag är tolv år', 'förlåt')],
          ['🐶', 'cat', 'km/h', 'mum / mom', "I'm twelve / I am twelve / I'm twelve years old / I am twelve years old", "sorry / I'm sorry / I am sorry"])

    # As long as a list takes them, one with a picture.
    long = (('Hur mår du i dag, min vän? Jag hoppas att allt är bra med dig och med familjen!', 'How are you feeling today, my friend? I hope that all is well with you and yours'),
            ('🎂 Ha den äran på födelsedagen, kära mormor och morfar, från oss alla här hemma', 'Happy birthday, dear grandmother and grandfather, from all of us here at home now'))
    await p.load(storage=store(lists=[words(*long)]))
    await p.choose('l1', 'irr2')
    await on_paper(p, 'kort')
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    check('whole sentences have room on their cards, as have verbs', [await p.ev("document.querySelectorAll('#wk-print .wk-pc:not(.wk-pc-empty)').length > 40"), await p.ev(CUT_OFF)], [True, []])
    await p.ev("document.getElementById('wk-print').style.setProperty('--wk-row', '38mm')")
    check('and on the lower ones that an iPhone prints', [await p.ev("Math.round(document.querySelector('#wk-print .wk-pc').getBoundingClientRect().height / 96 * 25.4)"), await p.ev(CUT_OFF)], [38, []])
    await p.call('Emulation.setEmulatedMedia', {'media': ''})


@part
async def printed_page(p, check):
    """The browser's own command: the page as it is, without what is only there to be pressed, and not the sheet that was made last."""
    # What can be pressed or written in, but for the themes, the words, a test's fields and who practises.
    pressed = """[...document.querySelectorAll('button, input, select, textarea, a, summary, .fc-say')]
      .filter(e => e.checkVisibility() && !e.matches('.wk-homelink, .wk-tile, .fc-study-say, .fc-quiz-in, #fc-who')).map(e => e.id || e.className || e.textContent)"""

    async def on_a_page(of):
        """How much of it there is on paper, what is there to be pressed, and how many papers it takes."""
        await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
        got = [await p.ev(f"[...document.querySelectorAll({json.dumps(of)})].filter(e => e.checkVisibility()).length"), await p.ev(pressed)]
        await p.call('Emulation.setEmulatedMedia', {'media': ''})
        pdf = base64.b64decode((await p.call('Page.printToPDF', {'preferCSSPageSize': True}))['data'])
        return [*got, pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages')]

    async def only_on_the_screen(what):
        shown = [await p.shown(what)]
        await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
        shown.append(await p.shown(what))
        await p.call('Emulation.setEmulatedMedia', {'media': ''})
        return shown

    many = words(*[(f'ord nummer {i}', f'word number {i}') for i in range(22)], name='Tjugotvå', id='l2')
    await p.load(storage=store(lists=[words(*FOUR), many], days={day(0): 9}, facts={'en|till|cat|katt': fact(1, w=1)}))
    await p.choose('husdjur')
    # The room that is kept for a phone's keyboard lying over the page: none on paper, where a view is longer than the window.
    room = "[getComputedStyle(document.documentElement).getPropertyValue('--fc-under'), getComputedStyle(document.querySelector('.wk')).paddingBottom]"
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    await p.ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))')
    check('what goes on over the window is not taken to be behind a keyboard', await p.ev(room), ['0px', '0px'])
    await p.ev("document.documentElement.style.setProperty('--fc-under', '300px')")
    check('and one that is up leaves no hole in the paper', await p.ev(room), ['300px', '0px'])
    await p.call('Emulation.setEmulatedMedia', {'media': ''})
    await p.ev("document.documentElement.style.setProperty('--fc-under', '0px')")
    check('the first view: the themes and the lists', await on_a_page('.wk-tile'), [await p.ev("document.querySelectorAll('.wk-tile').length"), [], 4])
    check('but not the names of the lists once more, where their buttons were', await only_on_the_screen('#fc-list-rows'), [True, False])
    sheets = "document.querySelectorAll('#wk-print').length"
    await p.ev(f"window.__at = []; window.print = () => {{ window.__at.push([{sheets}, performance.now()]); }}")
    for _ in range(2):  # and nothing pressed between them
        await p.ev("['#fc-print-btn', '[data-print=lista]'].forEach(b => document.querySelector(b).click())")
    check('a sheet that is made is there alone', await p.ev('window.__at.map(a => a[0])'), [1, 1])
    for how in ('a press', 'a key'):
        await p.ev("window.__at = []; document.getElementById('fc-print-btn').click()")
        await p.twice('[data-print=lista]')
        check(f'printed by a double click: once, and the sheet is there still ({how})', [await p.ev('window.__at.map(a => a[0])'), await p.ev(sheets)], [[1], 1])
        for wait, there in ((2, 1), (5, 0)):
            await p.need(f'{wait} seconds gone', f'performance.now() - window.__at[0][1] > {wait * 1000}')
            await (p.press('.wk-tile[data-set=l1]') if how == 'a press' else p.key('Tab'))
            check(f'{how} after {wait} seconds: ' + ('a phone may still be reading it' if there else 'it is gone'), await p.ev(sheets), there)
    await p.choose('l2')
    await p.press('text=Titta först')
    await p.view('study')
    check('Titta först: twenty-two words on one paper', await on_a_page('.fc-study-x'), [22, [], 1])
    check('without what is said about choosing them', await only_on_the_screen('#fc-study-lead'), [True, False])
    await p.press('text=Täck engelska')
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    check('and what is covered is not on it', len(await p.texts('.fc-study-sv')) - len(await p.texts('.fc-study-x')), 22)
    await p.call('Emulation.setEmulatedMedia', {'media': ''})
    await p.home()
    await p.choose('husdjur')
    await p.press('text=Förhör')
    await p.view('quiz')
    check('a test: its words and their fields', await on_a_page('.fc-quiz-in'), [16, [], 1])
    await p.home()
    await p.press('#fc-start')
    await p.phase('answer')
    check('a round: the card, and no answer', await on_a_page('#fc-prompt, #fc-answer, #fc-prompt-back'), [1, ['fc-input'], 1])
    await p.answer('qqqq', go_on=False)
    await p.phase('feedback')
    await p.need('the card turned', "document.getElementById('fc-card').dataset.side", 'back')
    check('turned: its back alone', await on_a_page('#fc-prompt, #fc-answer, #fc-prompt-back'), [2, [], 1])


# ── Sound effects ────────────────────────────────────────────────────────

@part
async def sounds(p, check):
    """The sounds are Winnetkakort's: which is played when, and that off is off."""
    pressed = "[...document.querySelectorAll('.wk-soundbtn')].map(b => b.getAttribute('aria-pressed'))"
    log, box = 'FC.inspect().sounds', "document.querySelector('#fc-settings input[name=sound]').checked"
    await p.load(storage=store(lists=[words(('häst', 'horse'), ('fågel', 'bird'), *FOUR[2:])]))
    check('off to begin with, with no audio made', [await p.ev('WK_SOUND.names.length'), await p.ev(pressed), await p.ev(box), await p.ev('FC.inspect().audio')], [9, ['false', 'false'], False, 'none'])
    await p.begin('l1')
    at = await p.ev('performance.now()')
    await p.reply()
    await p.until('window.__spoken.length', 1)
    check('off: no sound at all, and the word is read out as the card turns', [await p.ev(log), await p.ev('FC.inspect().audio'), await p.ev(f'window.__spoken[0].at - {at} < 3000')], [[], 'none', True])
    await p.on(0)
    await p.press('#fc-practice .wk-soundbtn')
    check("the practice bar's loudspeaker switches them on: both buttons, the setting, this person", [await p.ev(pressed), await p.ev(box), await p.ev('FC.inspect().store.profiles.p1.settings.sound')], [['true', 'true'], True, True])
    check('switching on plays the chime, and the audio runs', [await p.ev(log), await p.until('FC.inspect().audio', 'running')], [['right'], 'running'])
    await p.press('#fc-input')
    await p.ev("window.__spoken = []; document.getElementById('fc-input').addEventListener('keydown', () => { window.__answered = performance.now(); }, { capture: true, once: true })")
    await p.reply()
    check('right: the swish as the card turns, and the chime', (await p.ev(log))[-2:], ['flip', 'right'])
    await p.until('window.__spoken.length', 1)
    check('and the word is read out after the chime, not on top of it', await p.ev('window.__spoken[0].at - window.__answered >= 600'), True)
    await p.next_card(2)
    check('then the tap as it lands in its pile', (await p.ev(log))[-1], 'land')
    await p.reply((await p.state())['answer'][:-1] + 'x')
    check('nearly right: the softer note', (await p.ev(log))[-1], 'okay')
    await p.on()
    await p.reply('qqqq')
    check('a wrong word: the soft uh-oh', (await p.ev(log))[-1], 'wrong')
    await p.on()
    await p.view('summary')
    check('a pile with words to practise: the short fanfare', (await p.ev(log))[-1], 'done')
    await p.press('text=Öva på de 2 orden igen')
    await p.phase('answer')
    await p.press('text=Tips')
    check('the hint makes its small bubble', (await p.ev(log))[-1], 'hint')
    await p.reply()
    check('right with it: the softer note', (await p.ev(log))[-1], 'okay')
    await p.next_card(1)
    await p.finish()
    await p.press('text=Öva på ordet igen')
    await p.phase('answer')
    await p.finish()
    check('every word in Kan: the bright fanfare', (await p.ev(log))[-1], 'allKan')
    await p.home()
    r = await p.begin('l1', mode='valj')
    await p.taken(p.key(str(r['options'].index(r['answer']) + 1)))
    check('choosing the right one: the swish and the chime', (await p.ev(log))[-2:], ['flip', 'right'])
    await p.home()
    await p.begin('l1', mode='vand')
    await p.key(' ')
    await p.phase('judge')
    check('turning the card over: the swish', (await p.ev(log))[-1], 'flip')
    await p.key('ArrowRight')
    await p.next_card(1)
    check('then Kan: the chime and the tap', (await p.ev(log))[-3:], ['flip', 'right', 'land'])


@part
async def sounds_each(p, check):
    """Each person has the sounds on or off, and a reload keeps that."""
    pressed = "[...document.querySelectorAll('.wk-soundbtn')].map(b => b.getAttribute('aria-pressed'))"
    await p.load(storage=store(settings={'sound': True}, lists=[words(*FOUR)]))
    check('on since before: waiting for the first press', [await p.ev(pressed), await p.ev('FC.inspect().audio')], [['true', 'true'], 'none'])
    await p.begin('l1')
    check('which starts them', await p.until('FC.inspect().audio', 'running'), 'running')
    await p.home()
    await p.press('text=+ Ny')
    await p.type('Alva')
    await p.key('Enter')
    check('somebody new has them off', [await p.ev(pressed), await p.until('FC.inspect().audio', 'suspended')], [['false', 'false'], 'suspended'])
    await p.ev("(s => { s.value = 'p1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('fc-who'))")
    check('and the first one still on', [await p.ev(pressed), await p.until('FC.inspect().audio', 'running')], [['true', 'true'], 'running'])
    await p.press('#fc-settings summary')
    await p.press('#fc-settings input[name=sound]')
    check('the setting switches them off, and the audio sleeps', [await p.ev(pressed), await p.until('FC.inspect().audio', 'suspended')], [['false', 'false'], 'suspended'])
    before = await p.ev('FC.inspect().sounds')
    await p.begin('l1')
    await p.reply()
    check('and off is silent', await p.ev('FC.inspect().sounds'), before)


# ── The window ───────────────────────────────────────────────────────────

CHROME = """(() => {
  const shown = sel => { const e = document.querySelector(sel); return !!e && e.checkVisibility(); };
  const c = document.querySelector('.content').getBoundingClientRect();
  return { header: shown('body > header'), footer: shown('body > footer'), brand: shown('.wk-brand'),
           theme: shown('.wk-top-end > .theme-toggle'), full: shown('#fc-home .wk-fullbtn'),
           top: Math.round(c.top), fills: Math.round(c.height) === innerHeight };
})()"""


@part
async def full_window(p, check):
    """The full window, and a page that moves as little as possible."""
    await p.load()
    await p.press('#fc-home .wk-fullbtn')
    want = {'header': False, 'footer': False, 'brand': True, 'theme': True, 'full': True, 'top': 0, 'fills': True}
    check("without the site's header and footer, the page's own bar instead", await p.ev(CHROME), want)
    await p.reload()
    check('remembered', await p.ev(CHROME), want)
    await p.press('#fc-home .wk-fullbtn')
    check('and back', (await p.ev(CHROME))['header'], True)
    await p.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
    await p.begin('dagar')
    await p.reply()
    await p.next_card(1)
    check('for somebody who wants less motion the cards still go to their piles', [await p.ev(PILES), await p.ev('document.getAnimations().filter(a => a.playState === "running" && a.effect.getComputedTiming().duration > 1).length')], [[1, 0], 0])


# ── Phones ───────────────────────────────────────────────────────────────

FIT = """(() => {
  const s = document.getElementById('fc-scroll');
  const [d, box] = ['fc-deck', 'fc-deck'].map((id, i) => { const e = document.getElementById(id); return (i ? e.parentElement : e).getBoundingClientRect(); });
  const bottoms = ['fc-actions', 'fc-choices', 'fc-accents', 'fc-input', 'fc-tiles'].map(id => document.getElementById(id))
    .filter(e => e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().bottom));
  return { answers: Math.max(...bottoms) <= innerHeight, deck: Math.round(d.bottom) <= innerHeight, scroll: s.scrollHeight - s.clientHeight,
           sideways: s.scrollWidth - s.clientWidth, wide: Math.abs(d.width - box.width) < 1,
           shape: d.height <= d.width * (innerHeight <= 520 && innerWidth > innerHeight ? .8 : .67) + 1 && d.height >= 100 };
})()"""
FITS = {'answers': True, 'deck': True, 'scroll': 0, 'sideways': 0, 'wide': True, 'shape': True}

# What sticks out of the page, or of the panel it is in.
OUTSIDE = """(() => {
  const s = document.getElementById('fc-scroll'), wide = s.getBoundingClientRect().left + s.clientWidth, out = [];
  for (const e of s.querySelectorAll('main *')) {
    if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.wk-visually-hidden, .wk-deck, option, svg')) continue;
    const r = e.getBoundingClientRect(), box = e.closest('.wk-panel');
    const right = box && box !== e ? Math.min(wide, box.getBoundingClientRect().right) : wide;
    if (r.width && (r.right > right + 1 || r.left < -1)) out.push(`${e.id || e.className || e.tagName} ${Math.round(r.right)}>${Math.round(right)}`);
  }
  return out.slice(0, 6);
})()"""


def busy(**more):
    """A page with much on it: a list being written, a round to go on with, a list with a long name."""
    facts = {'en|till|dog|hund': fact(3, 8), 'en|till|cat|katt': fact(1, w=1), 'en|till|butterfly|fjäril': fact(2, 1, w=1)}
    text = json.loads(store(facts, [words(*FOUR), words(*FOUR, name='Oregelbundna verb och annat till på fredag', id='l2')], days={day(n): 7 * n for n in range(6)}, **more))
    text['draft'] = {'list': '', 'lang': 'en', 'name': 'Vecka 51', 'text': 'snö = snow\ntomte = Santa\nstrumpa = sock, stocking'}
    text['profiles']['p1']['open'] = {'kind': 'round', 'lang': 'en', 'day': day(), 'title': 'Djur hemma och på gården', 'ids': ['husdjur'],
                                      'cards': [['en|till|dog|hund', 'husdjur'], ['en|till|cat|katt', 'husdjur']], 'i': 1, 'kan': [0], 'ova': []}
    return json.dumps(text)


async def everything_open(p):
    await p.ev("""(() => {
      for (const id of ['fc-settings', 'fc-about']) document.getElementById(id).open = true;
      document.querySelector('.wk-tile[data-set=l2]').click();
      document.querySelector('[data-on-click="fc:shareList"]').click();
      const find = document.getElementById('fc-find');
      find.value = 'hu';
      find.dispatchEvent(new Event('input', { bubbles: true }));
      return 1; })()""")
    await p.until("!!document.querySelector('.fc-share:not([hidden]) svg')")


# The words on this side of the card that the small loudspeaker or the field lies over.
COVERED = """(() => {
  const face = document.getElementById(document.getElementById('fc-card').dataset.side === 'back' ? 'fc-back' : 'fc-front').querySelector('.fc-face');
  const out = [], range = document.createRange();
  for (const [name, over] of [['loudspeaker', '.fc-say:not(.fc-say-big)'], ['field', '.fc-input']]) {
    const on = [...face.querySelectorAll(over)].find(e => e.checkVisibility());
    if (!on) continue;
    const s = on.getBoundingClientRect(), walk = document.createTreeWalker(face, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode());) {
      if (on.contains(t) || !t.data.trim() || !t.parentElement.checkVisibility()) continue;
      range.selectNodeContents(t);
      // What ends in three dots is not seen beyond its own box.
      const ends = getComputedStyle(t.parentElement).textOverflow === 'ellipsis' ? t.parentElement.getBoundingClientRect().right : Infinity;
      if ([...range.getClientRects()].some(r => Math.min(r.right, s.right, ends) - Math.max(r.left, s.left) > 3 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 3)) out.push(`the ${name} over ${t.data.trim().slice(0, 20)}`);
    }
  }
  return out;
})"""

# Whether a text has lines that its place is not high enough for: more than the tails of its letters.
LOWER = '(e => e.matches(".fc-prompt, .fc-answer, .wk-verdict") && e.scrollHeight > e.clientHeight + 1 + parseFloat(getComputedStyle(e).fontSize) / 4)'

# What is not to be seen of these, in the part of the window that is left: outside it, under something, or cut off by the card.
UNSEEN = """((ids, room) => {
  const LOW = LOWER;
  const out = [], card = document.getElementById('fc-card').dataset.side === 'back' ? 'fc-back' : 'fc-front';
  const inside = (r, b) => r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  // With a line of a small phone left and the tip in it, a small text may end in three dots.
  const shortened = e => (innerWidth < 600 || (innerWidth < 700 && !document.getElementById('fc-hint').hidden)) && getComputedStyle(e).textOverflow === 'ellipsis';
  for (const id of ids) {
    const e = document.getElementById(id), r = e.getBoundingClientRect();
    if (!r.width || !e.checkVisibility({ visibilityProperty: true })) { out.push(`${id} is not there`); continue; }
    if (!inside(r, { left: 0, top: 0, right: innerWidth, bottom: room })) { out.push(`${id} outside`); continue; }
    // The middle of what it says: beside a short word the box itself has more room for the loudspeaker than for the word.
    const css = getComputedStyle(e), at = document.elementFromPoint((r.left + parseFloat(css.paddingLeft) + r.right - parseFloat(css.paddingRight)) / 2, (r.top + r.bottom) / 2);
    if (!at || !(e.contains(at) || at.contains(e))) out.push(`${id} under ${at && (at.id || at.className)}`);
  }
  const face = document.getElementById(card).querySelector('.fc-face'), box = face.getBoundingClientRect();
  for (const e of face.children) {
    const r = e.getBoundingClientRect();
    if (r.width && r.height && (!inside(r, box) || (e.scrollWidth > e.clientWidth + 1 && !shortened(e)) || LOW(e))) out.push(`${e.id || e.className} cut off`);
    if (e.matches('.fc-answerbox') && r.width && r.width < 56) out.push(`a field ${Math.round(r.width)} px wide`);
    if (r.width && e.matches('.fc-prompt, .fc-answer') && parseFloat(getComputedStyle(e).fontSize) < 10) out.push(`${e.id} in ${getComputedStyle(e).fontSize}`);
  }
  return [...out, ...COVERED()];
})""".replace('COVERED', COVERED).replace('LOWER', LOWER)
DECK = "(r => [r.left, r.top, r.width, r.height].map(Math.round))(document.getElementById('fc-deck').getBoundingClientRect())"


async def with_the_keyboard(p, check, says, over, *rounds):
    """Answers written with the keyboard of a phone up, which leaves this much of the window. (An iPhone on its side with
    several tabs open says that nothing is left, and a line of 42 px is.)"""
    room = says or 42
    left = f'{room} px left' + (' above the keyboard' if over else '')
    for mode, pile, lang in rounds:
        await p.tap(f'.fc-lang [data-lang={lang}]')
        await p.begin(pile, mode=mode)
        whole = await p.ev(DECK)
        await p.keyboard(says, over)
        asked = ['fc-prompt', 'fc-ask', 'fc-input', *(['fc-accents'] if lang == 'es' else []), 'fc-submit']
        check(f'{left}, {mode} {pile}: the word, the field and what answers are all in sight', await p.until(f'{UNSEEN}({json.dumps(asked)}, {room})', []), [])
        large = f"(([x, y, w, h]) => w * h / (innerWidth * {room}) > .29 || `${{w}} by ${{h}}`)({DECK})"
        check('and the card has about a third of the room or more', await p.until(large), True)
        if mode == 'lyssna':
            loud = "(r => Math.min(r.width, r.height) >= 34 || `${r.width} by ${r.height}`)(document.querySelector('#fc-front .fc-say-big').getBoundingClientRect())"
            check('with a loudspeaker as large as a finger wants it', await p.until(loud), True)
        await p.shot(f'keys-{p.size[0]}-{room}-{mode}-{pile}.png')
        await p.tap('text=Tips')
        # On the shortest phones on their side the tip takes the room of the Spanish letters.
        tip = [i for i in asked if i != 'fc-accents' or room >= (150 if p.size[0] == 568 else 100) or p.size[0] > 760] + ['fc-hint']
        check('the tip too, over nothing', await p.until(f'{UNSEEN}({json.dumps(tip)}, {room})', []), [])
        if p.size[0] < p.size[1]:
            alone = "document.getElementById('fc-hint').dataset.len !== 'xl' || !document.getElementById('wk-pile-ova').checkVisibility()"
            check('and a long one has the line to itself', await p.ev(alone), True)
        await p.shot(f'keys-{p.size[0]}-{room}-{mode}-{pile}-tip.png')
        await p.answer('qqqq', go_on=False)
        await p.phase('feedback')
        # In a single line there is room for what stands on the card, not for what is said beside it.
        told = ['fc-prompt-back', 'fc-answer', 'fc-verdict', *(['fc-feedback'] if room >= 100 else []), 'fc-next']
        check('a miss: the right answer, what is said about it and the way on', await p.until(f'{UNSEEN}({json.dumps(told)}, {room})', []), [])
        check('and the tip has gone', await p.shown('#fc-hint'), False)
        await p.shot(f'keys-{p.size[0]}-{room}-{mode}-{pile}-miss.png')
        await p.on()
        check('the next card is as whole, the field still in use', [await p.until(f'{UNSEEN}({json.dumps(asked)}, {room})', []), await p.ev('document.activeElement.id')], [[], 'fc-input'])
        await p.keyboard(None, over)
        check('with the keyboard gone the card is what it was', await p.until(DECK, whole), whole)
        await p.home()


# Windows of phones: an iPhone and an iPhone SE upright and on their side, as Safari leaves them room, a small Android, and the
# first iPhone SE. The last is laid out as a larger phone with its keyboard up.
PHONES = {(390, 664): '', (844, 340): '', (375, 548): '', (667, 325): '', (360, 560): '', (320, 454): 'upright', (568, 232): 'side'}
# What a phone's keyboard leaves of these windows, and whether it lies over the page, as on an iPhone, or makes it lower, as on
# an Android: an iPhone SE (a little less than its 314, and 49), a larger one with one tab open and with several (46 and nothing,
# as Safari says), older ones, an Android in several sizes, and a tablet on its side.
ROOMS = {(390, 664): ((340, True), (420, False)), (844, 340): ((130, False), (70, False)), (750, 280): ((46, True), (0, True)),
         (375, 548): ((303, True), (290, False)), (667, 325): ((49, True), (179, False)), (360, 560): ((300, False), (250, False)),
         (320, 454): ((230, True), (250, False)), (568, 232): ((60, False), (120, True), (0, True)), (1024, 668): ((300, True), (280, False))}


def phone(width, height):
    async def on_a_phone(p, check):
        await p.load(width, height, touch=True, storage=busy(), voices=MAC)
        chrome = await p.ev(CHROME)
        check('no site header or footer, the page bar instead', [chrome[k] for k in ('header', 'footer', 'brand', 'full', 'fills')], [False, False, True, False, True])
        still = await p.ev("""(() => {
          const css = e => getComputedStyle(e);
          const fields = [...document.querySelectorAll('select, input[type=text], input[type=search], textarea')];
          return [Math.min(...fields.map(f => parseFloat(css(f).fontSize))) >= 16, css(document.documentElement).touchAction, css(document.documentElement).overflow, css(document.body).position]; })()""")
        check('no field under 16px, no zoom on a double tap, and the page cannot move', still, [True, 'manipulation', 'hidden', 'fixed'])
        await everything_open(p)
        check('nothing sticks out, with all of it open', [await p.ev(OUTSIDE), await p.ev("(s => s.scrollWidth - s.clientWidth)(document.getElementById('fc-scroll'))"), await p.ev(driver.UNHIDDEN)], [[], 0, []])
        await p.shot(f'phone-{width}-home.png')

        await p.load(width, height, touch=True, storage=store(lists=[words(*FOUR), words(('hur mår du i dag?', 'How are you feeling today?'), name='Fras', id='l2')]))
        await p.choose('husdjur')
        rows = "new Set([...document.querySelectorAll('.wk-selbar-buttons > .wk-btn')].filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().top))).size"
        menu = "[...document.querySelectorAll('#fc-more .wk-btn')].filter(b => b.checkVisibility()).map(b => b.textContent)"
        check('the bar at the foot has one row of buttons, the others behind the three dots', [await p.ev(rows), await p.ev(menu)], [1, []])
        await p.tap('#fc-more-btn')
        inside = "[...document.querySelectorAll('#fc-more .wk-btn')].every(b => (r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(b.getBoundingClientRect()))"
        check('which open them, inside the window', [await p.ev(menu), await p.ev(inside)], [['Rensa', 'Skriv ut …', 'Förhör'], True])
        await p.key('Escape')
        check('and Escape puts them away', await p.ev(menu), [])
        await p.tap('#fc-more-btn')
        await p.need('them open', f'({menu}).length', 3)
        await p.tap('#fc-selbar-text')
        check('as does a press beside them', await p.until(menu, []), [])

        for mode, pile, lang in (('skriv', 'husdjur', 'en'), ('valj', 'mat', 'en'), ('bygg', 'l2', 'en'), ('vand', 'kropp', 'en'), ('skriv', 'frukt', 'es')):
            await p.tap(f'.fc-lang [data-lang={lang}]')
            await p.begin(pile, mode=mode)
            check(f'{mode} {lang}: the card and what answers it fit, and nothing scrolls', await p.until(FIT, FITS), FITS)
            check('laid out as for a phone without its keyboard', await p.ev("[document.documentElement.dataset.fcLow || '', ...['data-fc-keys', 'data-fc-least'].map(a => document.documentElement.hasAttribute(a))]"), [PHONES[width, height], False, height < 240])
            await p.shot(f'phone-{width}-{mode}-{lang}.png')
            if mode == 'skriv' and lang == 'en':
                check('the name of the theme is whole in the bar, or on the card alone', await p.ev("(t => [getComputedStyle(t).visibility, t.scrollHeight <= t.clientHeight + 1 || t.clientWidth])(document.getElementById('fc-round-title'))")
                      if width > 350 else await p.ev("[getComputedStyle(document.getElementById('fc-round-title')).visibility, document.querySelector('#fc-front .wk-band').textContent]"),
                      ['visible', True] if width > 350 else ['hidden', 'Djur hemma och på gården'])
                await p.answer('qqqq', go_on=False)
                await p.phase('feedback')
                check('a miss is shown without scrolling too', await p.until(f'(({FIT.rstrip()}))', FITS), FITS)
                await p.type('x')
                await p.ev("(f => { f.value += 'y'; f.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: 'y', bubbles: true })); })(document.getElementById('fc-input'))")
                check('and the field keeps the keyboard up, and what was answered', await p.ev("[document.activeElement.id, document.activeElement.value]"), ['fc-input', 'qqqq'])
                await p.on()
            await p.home()

        await p.tap('.fc-lang [data-lang=en]')
        await p.choose('l1')
        await p.tap('#fc-more-btn')
        await p.tap('text=Förhör')
        await p.view('quiz')
        await p.type('qqqq')
        await p.key('Enter')
        await p.tap('#fc-quiz-mark')
        await p.tap('#fc-quiz-mark')
        await p.need('it marked', "document.getElementById('fc-quiz').dataset.marked", 'true')
        check('a test, marked: nothing sticks out', [await p.ev(OUTSIDE), await p.ev("(s => s.scrollWidth - s.clientWidth)(document.getElementById('fc-scroll'))")], [[], 0])
        await p.shot(f'phone-{width}-quiz.png')
        await p.home()
        await p.tap('text=Titta först')
        await p.tap('text=Välj ord')
        check('nor does it in Titta först', await p.ev(OUTSIDE), [])
        await p.shot(f'phone-{width}-study.png')
        await p.home()
        await p.begin('l2', mode='vand')
        await p.tap('text=Vänd kortet')
        await p.tap('text=← Öva mer')
        await p.view('summary')
        check('nor in the summary of a round', [await p.ev(OUTSIDE), await p.ev("(s => s.scrollWidth - s.clientWidth)(document.getElementById('fc-scroll'))")], [[], 0])
        await p.shot(f'phone-{width}-summary.png')
    return on_a_phone


# The fullest cards there are: an answer in two lines over what was written, and a word with what it means beside the longest tip.
FULLEST = (('en', 'en|fran|backpack|ryggsäck / skolväska', 'skola'), ('es', 'es|genus|mochila', 'genus'), ('en', 'en|form|understand', 'irr2'), ('es', 'es|konj|estar|5', 'konj1'))
# And the longest words over what they mean, in several and in one, and one with a picture whose answer wants the Spanish letters.
LONG_ONES = (('es', 'es|genus|conductor de autobus', 'genus'), ('es', 'es|genus|Nochebuena', 'genus'), ('es', 'es|till|fresa|jordgubbe', 'frukt'))


# Sentences of one's own, longer than any tip the page has: in one line of a phone all of the first one's tip is in sight, and those
# of the others, as long as a list takes, begin there and can be scrolled. The last has long words, and a tip of many lines.
SENTENCES = (('vi ska till biblioteket efter skolan på fredag', 'We are going to the library after school on Friday.'),
             ('skulle du vilja vara snäll och öppna ett av fönstren i klassrummet en stund?', 'Would you be so kind as to open one of the windows in the classroom for a while?'),
             ('att förstå något vackert kräver ibland utomordentlig koncentration', 'Understanding something beautiful sometimes demands extraordinary concentration.'))
# As long, to choose from: of many short words, and of a few long ones.
FOUR_LONG = (SENTENCES[1], ('jag vet inte om det är en katt eller en hund som han har i bilen nu på morgonen', 'I do not know if it is a cat or a dog that he has in the car or on the bus now.'),
             ('min lillasyster och jag ska hälsa på alla våra kusiner på sommarlovet', 'My little sister and I are off to see all of our cousins in the summer holidays.'),
             ('jag vill ha ett glas ovanligt dyrt mineralvatten från andra länder', 'I would like a glass of extraordinarily expensive international mineral water.'))
# Neither a few words nor a sentence: four of 27 letters, and four of some 40.
HALF_LONG = {'l8': (('ett annat slags väder', 'a different kind of weather'), ('på väg hem från skolan', 'on the way home from school'),
                    ('han glömde sin vinterjacka', 'he forgot his winter jacket'), ('min farmors gamla trädgård', "my grandmother's old garden")),
             'l9': (('vi äter oftast frukost före soluppgången', 'we usually have breakfast before sunrise'), ('mina morföräldrar bor på landet', 'my grandparents live in the countryside'),
                    ('hon lånade en intressant biblioteksbok', 'she borrowed an interesting library book'), ('ingen kom ihåg gårdagens läxa', "nobody remembered yesterday's homework"))}
MISSPELT = 'Would you be so kinnd as too open one of the wimdows in the classsroom for a wil'
TIP_SEEN = """((room) => {
  const tip = document.querySelector('#fc-hint .wk-hint-text'), range = document.createRange(), foot = Math.min(room, tip.parentElement.getBoundingClientRect().bottom);
  const at = (i) => { range.setStart(tip.firstChild, i); range.setEnd(tip.firstChild, i + 1); return range.getBoundingClientRect(); };
  const all = tip.scrollHeight <= tip.clientHeight + 1, first = at(0).top;
  tip.scrollTop = 1e6;
  const last = at(tip.firstChild.length - 1).bottom;
  tip.scrollTop = 0;
  return [all, first > -1 && last < foot + 1 || [first, last, foot].map(Math.round)];
})"""


# In a test: whether the field that is written in is within what is seen, and over the letters, which are right above the keyboard
# or, when that leaves a line and no more, after the last word.
WRITTEN_IN = """((seen) => {
  const at = e => e.getBoundingClientRect(), field = at(document.activeElement), letters = at(document.getElementById('fc-quiz-accents'));
  const last = at([...document.querySelectorAll('.fc-quiz-row')].pop());
  const right = field.top > -1 && field.bottom < seen + 1 && (seen < 100 ? letters.top >= last.bottom : letters.top >= field.bottom && letters.bottom < seen + 1);
  return right || `${document.activeElement.id} at ${Math.round(field.top)} to ${Math.round(field.bottom)}, the letters at ${Math.round(letters.top)} to ${Math.round(letters.bottom)}`;
})"""


def keys_up(width, height):
    async def on_a_phone(p, check):
        # Words of three letters and of twelve, the line under a verb, a question of one's own, and Spanish with its letters.
        lists = [words(('hur mår du i dag, min vän?', 'How are you feeling today, my friend?'), ('sköldpadda', 'turtle'), name='Fras', id='l2'),
                 words(('shorts', 'los pantalones cortos'), ('Grattis!', '¡Feliz cumpleaños a todos!'), name='Långa', id='l3', lang='es')]
        await p.load(width, height, touch=True, storage=store(lists=lists))
        for room, over in ROOMS[width, height]:
            await with_the_keyboard(p, check, room, over, ('skriv', 'husdjur', 'en'), ('skriv', 'l2', 'en'), ('skriv', 'irr1', 'en'), ('skriv', 'frukt', 'es'),
                                    ('skriv', 'konj1', 'es'), ('skriv', 'l3', 'es'), ('lyssna', 'l2', 'en'), ('lyssna', 'l3', 'es'))
            await p.choose('frukt')
            await p.tap('#fc-find')
            await p.keyboard(room, over)
            check('while a theme is looked for the bar at the foot gives way', await p.until("document.querySelector('.wk-selbar').checkVisibility()", False), False)
            check('and the line one writes in is in sight', await p.until(f"(r => r.top > -1 && r.bottom < {room or 42} + 1 || r.top)(document.activeElement.getBoundingClientRect())", True), True)
            # Safari may take back a scroll that comes in the same picture as another.
            await p.ev("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
            await p.ev("document.getElementById('fc-scroll').scrollTop += 600")
            on = await p.ev("document.getElementById('fc-scroll').scrollTop")
            await p.keyboard(None, over)
            check('without the keyboard the bar is there again, and one is where one was', [await p.until("document.querySelector('.wk-selbar').checkVisibility()", True),
                  await p.ev("[document.activeElement.id, document.getElementById('fc-scroll').scrollTop]")], [True, ['fc-find', on]])
            if await p.shown('#fc-more-btn'):
                await p.tap('#fc-more-btn')
            await p.tap('text=Förhör')
            await p.view('quiz')
            await p.keyboard(room, over)
            of = await p.ev("document.querySelectorAll('.fc-quiz-in').length")
            for key in [''] + ['Enter'] * (of - 1) + ['ArrowUp'] * (of - 1):
                if key:
                    await p.key(key)
                seen = await p.until(f'{WRITTEN_IN}({room or 42})', True)
                if seen is not True:
                    break
            check(f'{room or 42} px left: down a Spanish test and up again, each field is in sight, and the letters under it if there is room', [seen, of > 9], [True, True])
            end = "(document.getElementById('fc-scroll').scrollTop = 1e6, (r => r.bottom > 0 && r.bottom <= %d || r.bottom)(document.getElementById('fc-quiz-mark').getBoundingClientRect()))" % (room or 42)
            check('the end of a test can be scrolled up above the keyboard', await p.until(end), True)
            await p.keyboard(None, over)
            check('and has no empty room under it afterwards', await p.until("getComputedStyle(document.querySelector('.fc-body .wk')).paddingBottom", '0px'), '0px')
            await p.home()
            if room == 0:
                for look in ('pixel', 'hjalte'):  # the cards with the thickest edges
                    await p.load(width, height, touch=True, storage=store(lists=lists, settings={'look': look}))
                    await with_the_keyboard(p, check, room, over, ('skriv', 'konj1', 'es'))
        for room, over in ROOMS[width, height]:
            # The widest letters and the highest, where there is a single line.
            looks = ('kvot', 'pixel', 'hjalte') if (room or 42) < 50 else ('kvot',)
            for (lang, key, topic), look in [*itertools.product(FULLEST, looks), *((card, 'kvot') for card in LONG_ONES)]:
                await p.load(width, height, touch=True, storage=one_card('skriv', lang, key, topic, look))
                await p.tap('text=Fortsätt')
                await p.need('the field in use', 'document.activeElement.id', 'fc-input')
                await p.keyboard(room, over)
                check(f'{room or 42} px left, {key.split("|")[2]}, {look}: all of it is in sight',
                      await p.until(f"{UNSEEN}(['fc-prompt', 'fc-ask', 'fc-input', 'fc-submit'], {room or 42})", []), [])
                await p.tap('text=Tips')
                await p.need('the tip', "!document.getElementById('fc-hint').hidden")
                check('and there is room for the tip too',
                      await p.until(f"{UNSEEN}(['fc-prompt', 'fc-ask', 'fc-input', 'fc-hint', 'fc-submit'], {room or 42})", []), [])
                await p.answer('qqqq qqqq', go_on=False)
                await p.phase('feedback')
                check('and after a miss too', await p.until(f"{UNSEEN}(['fc-prompt-back', 'fc-answer', 'fc-verdict', 'fc-next'], {room or 42})", []), [])
                await p.keyboard(None, over)
            for pair in SENTENCES:
                def seen(*ids):  # of eighty letters over eighty others some are as small as they have to be
                    return f"{UNSEEN}({json.dumps(ids)}, {room or 42}).filter(what => !what.endsWith('px'))"
                await p.load(width, height, touch=True, storage=store(lists=[words(pair)]))
                await p.begin('l1', mode='skriv')
                await p.keyboard(room, over)
                check(f'{room or 42} px left, a sentence of {len(pair[1])} letters: all of it is in sight', await p.until(seen('fc-prompt', 'fc-ask', 'fc-input', 'fc-submit'), []), [])
                await p.tap('text=Tips')
                await p.need('the tip', "!document.getElementById('fc-hint').hidden")
                check('with its tip', await p.until(seen('fc-prompt', 'fc-ask', 'fc-input', 'fc-hint', 'fc-submit'), []), [])
                at_once = pair is SENTENCES[0] or (pair is SENTENCES[1] and width > height and (room or 42) >= 100)  # more letters, or longer words, are scrolled to
                check('from its first letter to its last', [await p.until(f'{TIP_SEEN}({room or 42})[1]', True), not at_once or await p.ev(f'{TIP_SEEN}({room or 42})[0]')], [True, True])
                await p.answer(MISSPELT[:len(pair[1])] if pair is not SENTENCES[2] else pair[1].replace('beau', 'bau').replace('traord', 'trord'), go_on=False)
                await p.phase('feedback')
                check('and with what was written instead, and the button', await p.until(seen('fc-prompt-back', 'fc-answer', 'fc-verdict', 'fc-next'), []), [])
                await p.keyboard(None, over)
    return on_a_phone


@part
async def viewport(p, check):
    """The keyboard of an Android makes the page lower. That of an iPhone lies over it, whatever flashcards.html asks for."""
    asks = "document.querySelector('meta[name=viewport]').content"
    await p.load(390, 664, touch=True)
    check('an Android is asked to make the page lower', await p.ev(asks), 'width=device-width, initial-scale=1, interactive-widget=resizes-content')
    iphone = await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': "CSS.supports = (s => (...a) => a.join() === '-webkit-touch-callout,none' || s.apply(CSS, a))(CSS.supports)"})
    await p.load(390, 664, touch=True)
    check('an iPhone is not', await p.ev(asks), 'width=device-width, initial-scale=1')
    await p.call('Page.removeScriptToEvaluateOnNewDocument', iphone)
    kept = "['--fc-vh', '--fc-above', '--fc-under'].map(n => document.documentElement.style.getPropertyValue(n))"
    await p.load(390, 664, touch=True)
    await p.keyboard(340, True)
    up = await p.ev(kept)
    await p.keyboard(None, True)
    await p.call('Input.synthesizePinchGesture', {'x': 195, 'y': 600, 'scaleFactor': 2, 'gestureSourceType': 'touch'})
    zoomed = [await p.until('visualViewport.scale > 1.9 && visualViewport.pageTop > 200', True), await p.ev(kept)]
    check('a keyboard over the page hides so much of it, zooming in with two fingers nothing', [up, zoomed], [['340px', '0px', '324px'], [True, ['', '0px', '0px']]])


@part
async def shifted(p, check):
    """Safari moves the whole page up to show a field. In a round it has its place in what is seen, so the page goes back."""
    shift = """(px) => {
      let y = px;
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
      window.scrollTo = (x, to) => { y = to; };
      visualViewport.dispatchEvent(new Event('scroll'));
      return y; }"""
    for width, height in ((375, 303), (1180, 312), (820, 757)):
        await p.load(width, height, touch=True, storage=store(lists=[words(*FOUR)]))
        await p.press('.fc-newlist')
        here = await p.ev(f'({shift})(23)')
        await p.press('text=Avbryt')
        await p.begin('l1')
        check(f'{width} by {height}: put back in a round, left where a list is written', [await p.ev(f'({shift})(23)'), here], [0, 23])


@part
async def turned(p, check):
    """A phone turned while a line is written, the keyboard over the page: the line is still in sight. And the keyboard does
    not cut short the way to a new list."""
    await p.load(390, 664, touch=True, storage=store(lists=[words(*FOUR, name=f'Vecka {n}', id=f'l{n}') for n in range(9)]))
    for field, opens in (('fc-find', None), ('fc-list-title', '.fc-newlist'), ('fc-quiz-9', None)):
        if field == 'fc-quiz-9':
            await p.press('text=Avbryt')
            await p.choose('husdjur')
            await p.tap('#fc-more-btn')
            await p.tap('text=Förhör')
            await p.view('quiz')
        await p.tap(opens or f'#{field}')
        await p.need(f'{field} in use', 'document.activeElement.id', field)
        seen = []
        for size, room, edge in (((390, 664), 340, 4), ((750, 280), 46, -1), ((390, 664), 340, 4)):
            await p.window(*size)
            await p.keyboard(room, True)
            seen.append(await p.until(f"(r => r.top > {edge} && r.bottom < {room - edge} || [r.top, r.bottom].map(Math.round))(document.activeElement.getBoundingClientRect())", True))
        check(f'{field}: upright, on its side, and upright again, and not at the very edge', seen, [True] * 3)
        await p.keyboard(None, True)
    # The keyboard comes up while the page is on its way to a list that was just opened.
    await p.press('text=← Avsluta')
    await p.window(320, 568)
    await p.tap('.fc-newlist')
    await p.keyboard(243, True)
    at_the_top = "(r => r.top > 0 && r.bottom < 80 || [r.top, r.bottom].map(Math.round))(document.getElementById('fc-editor-title').getBoundingClientRect())"
    check('a new list is opened at the top, whatever the keyboard does', await p.until(at_the_top, True), True)
    await p.type('Vecka 51')
    await p.key('Enter')
    # What the box is for, in two lines on so narrow a phone, and its first line.
    words_seen = "((label, box) => label.top > 0 && box.top + 40 < 243 || [label.top, box.top].map(Math.round))(...['label[for=fc-list-text]', '#fc-list-text'].map(s => document.querySelector(s).getBoundingClientRect()))"
    check('Enter after its title leads on to its words, over the keyboard', [await p.until('document.activeElement.id', 'fc-list-text'), await p.until(words_seen, True)], ['fc-list-text', True])


# The words that are on two lines, in what is shown of these elements.
BROKEN = """((...roots) => roots.flatMap((root) => {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange(), out = [];
  for (let t; (t = walk.nextNode());) for (const m of t.data.matchAll(/[\\p{L}'’]{2,}/gu)) {
    range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
    if (new Set([...range.getClientRects()].filter(r => r.width).map(r => Math.round(r.top))).size > 1) out.push(m[0]);
  }
  return out;
}))"""

# What is wrong with the card and what is round it: cut off on either side of the card, a word broken in two, too small for a
# finger, out of the window, a pile under the cards or its name in two, the tip there with the answer.
AMISS = """((small, FIT) => {
  const LOW = LOWER;
  const cut = ['fc-front', 'fc-back'].flatMap((id) => {
    const face = document.getElementById(id).querySelector('.fc-face'), box = face.getBoundingClientRect();
    return [...face.children].filter(e => (r => r.width && r.height && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1 || e.scrollWidth > e.clientWidth + 1 || LOW(e)))(e.getBoundingClientRect()))
      .map(e => `${e.id || e.className} cut off`);
  });
  const broken = BROKEN(...['fc-prompt', 'fc-prompt-back', 'fc-answer', 'fc-choices', 'fc-hint'].map(id => document.getElementById(id))).map(word => `${word} broken in two`);
  const buttons = [...document.querySelectorAll('#fc-front .fc-say-big, #fc-accents button, #fc-tiles button, .fc-choice, #fc-actions button')]
    .filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => [b.textContent, b.getBoundingClientRect()]);
  const little = buttons.filter(([, r]) => r.width < small || r.height < small).map(([text, r]) => `${text} only ${Math.round(r.width)} by ${Math.round(r.height)}`);
  const beside = buttons.filter(([, r]) => r.left < 8 || r.right > innerWidth - 8).map(([text]) => `${text} at the edge`);
  const wider = [...document.querySelectorAll('.fc-choice, .fc-tile, #fc-actions button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => `${b.textContent} wider than its button`);
  const out = Object.entries({ answers: true, deck: true, scroll: 0, sideways: 0, wide: true }).filter(([k, v]) => FIT[k] !== v).map(([k]) => `${k}: ${FIT[k]}`);
  const box = e => e.getBoundingClientRect(), under = box(document.querySelector('.wk-under')), clear = document.documentElement.dataset.fcLow ? 0 : 3;
  // The places to build on have edges, which are to be seen under them.
  const slots = document.getElementById('fc-slots'), air = slots.checkVisibility() && box(slots.closest('.fc-face')).bottom - box(slots.closest('.fc-answerbox')).bottom;
  const edge = air !== false && air < .5 ? [`the places to build on ${air.toFixed(1)} px from the edge`] : [];
  const piles = [...document.querySelectorAll('.wk-pile')].filter(e => e.checkVisibility({ visibilityProperty: true })).flatMap((e) => {
    const r = box(e.querySelector('.wk-pile-stack')), name = box(e.querySelector('.wk-pile-label'));
    return [...(name.height > 30 ? [`${e.id}: its name in two`] : []),
            ...(r.left < under.right + clear && r.right > under.left - clear && r.top < under.bottom + clear && r.bottom > under.top - clear ? [`${e.id} under the cards`] : [])];
  });
  const tip = document.getElementById('fc-card').dataset.side === 'back' && document.getElementById('fc-hint').checkVisibility() ? ['the tip still there'] : [];
  const stuck = document.getElementById('fc-practice').dataset.phase !== 'answer' && ![...document.querySelectorAll('#fc-actions button')].some(b => b.checkVisibility({ visibilityProperty: true })) ? ['no button to go on with'] : [];
  // The card, and the field on it, are not what gives way until next to nothing is left of them.
  const high = box(document.querySelector('.wk-deck')).height, field = document.getElementById('fc-input'), wide = field.checkVisibility() ? field.offsetWidth : Infinity;
  const thin = [...(high < .2 * innerHeight ? [`the card only ${Math.round(high)} px high`] : []), ...(wide < 110 ? [`the field only ${wide} px wide`] : [])];
  const told = document.getElementById('fc-feedback');
  const side = document.querySelector('#fc-practice .wk-side'), rolls = side.scrollHeight > side.clientHeight + 1 ? [`${side.scrollHeight - side.clientHeight} px of what answers it to be scrolled to`] : [];
  // It may be cut after three lines, but not squeezed to fewer.
  const three = 3 * parseFloat(getComputedStyle(told).lineHeight), said = getComputedStyle(told).overflowY === 'visible' ? told.scrollHeight : Math.min(told.scrollHeight, three);
  const over = said > told.clientHeight + 1 ? [getComputedStyle(told).position === 'absolute' ? [] : [`what is said has ${told.clientHeight} px, and wants ${Math.round(said)}`]].flat() : [];
  return [...cut, ...edge, ...broken, ...little, ...beside, ...wider, ...out, ...piles, ...tip, ...stuck, ...thin, ...rolls, ...over, ...COVERED()];
})""".replace('BROKEN', BROKEN).replace('COVERED', COVERED).replace('LOWER', LOWER)

# Every way to answer, with words short and long, a sentence as long as a list takes, a line under them, and the Spanish letters.
WAYS = (('skriv', 'husdjur', 'en'), ('skriv', 'irr1', 'en'), ('valj', 'mat', 'en'), ('valj', 'l2', 'en'), ('bygg', 'l2', 'en'), ('bygg', 'l3', 'en'), ('bygg', 'l4', 'en'),
        ('bygg', 'l6', 'en'), ('bygg', 'l7', 'en'), ('vand', 'kropp', 'en'), ('vand', 'l2', 'en'), ('lyssna', 'l2', 'en'), ('skriv', 'l5', 'en'), ('valj', 'l5', 'en'), ('skriv', 'frukt', 'es'),
        ('skriv', 'konj1', 'es'))
# And the longest there are, which a round seldom draws: a verb with a long tip, letters in two rows, the rule for el and la.
LONGEST = (('skriv', 'en', 'en|till|eight oclock in the morning|åtta på morgonen', 'klockan'), ('valj', 'en', 'en|form|understand', 'irr2'),
           ('bygg', 'en', 'en|till|great britain|storbritannien', 'lander'), ('bygg', 'es', 'es|till|pantalones cortos|shorts', 'klader'),
           ('bygg', 'es', 'es|fran|lapiz|blyertspenna', 'skola'), ('valj', 'es', 'es|till|seis menos cuarto|kvart i sex', 'klockan'), ('skriv', 'es', 'es|genus|hockey sobre hielo', 'genus'))


def one_card(mode, lang, key, topic, look='kvot'):
    """What the page would have kept of a round of one card that nobody has answered."""
    left = {'kind': 'round', 'lang': lang, 'day': day(), 'title': 'Ett kort', 'ids': [], 'cards': [[key, topic]], 'i': 0, 'kan': [], 'ova': []}
    return store(settings={'mode': mode, 'lang': lang, 'look': look}, open=left)


# Up to 3:2, and 5:4 on a phone on its side, where the place beside the column is higher than wide.
LARGE = """((deck, place) => { const most = innerHeight <= 520 && innerWidth > innerHeight ? .8 : .667;
  return deck.height > Math.min(place.height, place.width * most) - 2 || [deck, place].map(r => [r.width, r.height].map(Math.round)); })(
  ...['.wk-deck', '.wk-deckbox'].map(s => document.querySelector('#fc-practice ' + s).getBoundingClientRect()))"""


# Whether the card has a quarter at least of the height that it shares with what answers.
QUARTER = "document.getElementById('fc-deck').offsetHeight >= document.getElementById('fc-practice').clientHeight / 4"


def ways(width, height):
    amiss = f'({AMISS})(34, {FIT.rstrip()})'

    async def through(p, check, mode, what, long=False):
        """The card that is asked, with its tip, and answered."""
        check(f'{mode} {what}: nothing is cut off, broken or out of sight, and what is pressed is as large as a finger wants it', await p.until(amiss, []), [])
        await p.shot(f'way-{width}x{height}-{mode}-{what}.png')
        if mode != 'bygg':
            go = "Math.round(document.getElementById('fc-actions').getBoundingClientRect().top)"
            before = await p.ev(go)
            await p.press('text=Tips')
            await p.need('the tip', "!document.getElementById('fc-hint').hidden")
            check('nor with the tip', await p.until(amiss, []), [])
            if what in HALF_LONG:
                check('and the card has a quarter of the height', await p.until(QUARTER, True), True)
            # Beside the card there is no line kept for it, nor for that of a sentence, and one of a phrase is on a single line where there is width for it.
            if (not long and what != 'l5' and (height > 520 or width < height)) or (what in HALF_LONG and width >= 900):
                check('which moves no button', await p.until(go, before), before)
            await p.shot(f'way-{width}x{height}-{mode}-{what}-tip.png')
        if mode in ('skriv', 'lyssna'):
            await p.answer(MISSPELT if what == 'l5' else 'qqqq qqqq', go_on=False)
        elif mode == 'valj':
            r = await p.state()
            await p.press(f'.fc-choice[data-i="{next(i for i, o in enumerate(r["options"]) if o != r["answer"])}"]')
        elif mode == 'bygg':
            for i in range(len((await p.state())['build']['pieces']) - 1):
                await p.press('text=Tips')
                if not i:
                    check('nor with the first tip, and what is said about it', [await p.until(amiss, []), 'ligger på sin plats' in await p.text('#fc-feedback')], [[], True])
            check('nor with all but one in its place', await p.until(amiss, []), [])
            check('in letters that can be read', await p.ev("['fc-prompt', 'fc-slots'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)).filter(px => px < 9)"), [])
            await p.press('text=Tips')
        else:
            await p.press('#fc-card')
        await p.need('the card turned', "document.getElementById('fc-card').dataset.side", 'back')
        check('nor when it is answered', await p.until(amiss, []), [])
        if mode == 'valj':
            said = f"Inte riktigt – det heter {'very ' * 15}good. ”{'really ' * 10}bad” betyder {'verkligen ' * 7}dålig."  # 80 signs each: the most a list takes
            await p.ev(f"(document.getElementById('fc-feedback').textContent = {json.dumps(said)}, 1)")
            check('nor with much to say about a miss', await p.until(amiss, []), [])
        await p.shot(f'way-{width}x{height}-{mode}-{what}-after.png')

    async def every_way(p, check):
        lists = [words(('hur mår du i dag?', 'How are you feeling today?'), name='Fras', id='l2'), words(('mor- och farföräldrar', 'grandparents'), name='Ord', id='l3'),
                 words(SENTENCES[1], name='Mening', id='l4'), words(*FOUR_LONG, name='Meningar', id='l5'),
                 words(('miljöskydd', 'environmental protection'), name='Miljö', id='l6'), words(('självständighet', 'självständighetsförklaringen'), name='Långt', id='l7')]
        await p.load(width, height, touch=width < 1200, storage=store(lists=lists))
        for mode, pile, lang in WAYS:
            await p.press(f'.fc-lang [data-lang={lang}]')
            await p.begin(pile, mode=mode)
            if pile == 'l5':  # the one of the four with the longest words: its tip has the most lines
                await p.until_card(lambda r: 'mineral' in r['answer'])
            check(f'{mode} {pile}: the card is as large as its place lets it be', await p.until(LARGE, True), True)
            await through(p, check, mode, pile)
            await p.home()
        await p.load(width, height, touch=width < 1200, storage=store(lists=[words(*pairs, name='Halvlånga', id=id) for id, pairs in HALF_LONG.items()]))
        for mode, pile in (('valj', 'l8'), ('valj', 'l9'), ('bygg', 'l9')):
            await p.begin(pile, mode=mode)
            await through(p, check, mode, pile, long=True)
            await p.home()
        if width >= 1400:
            await p.begin('husdjur', mode='skriv')
            check('room on the screen is room for the card', await p.until(DECK + '[2]', 580), 580)
        for mode, lang, key, topic in LONGEST:
            await p.load(width, height, touch=width < 1200, storage=one_card(mode, lang, key, topic))
            await p.press('text=Fortsätt')
            await p.phase('answer')
            await through(p, check, mode, key.split('|')[2], long=True)
    return every_way


@part
async def fits(p, check):
    """A word that a card has no room for is made smaller, before it is broken in two, and the next one is as large as ever."""
    long = 'flaggstångsknoppsputsmedelsburk'
    pairs = (('hund', 'dog'), (long, 'polish'), ('katt', 'cat'), ((long * 3)[:80], 'more polish'), (f'{long}slocksförpackning', 'packaging'))  # eighty letters are the most a list takes
    size = "parseFloat(getComputedStyle(document.getElementById('fc-prompt')).fontSize)"
    # On how many lines the word is, and whether all of it is on the card.
    seen = """(() => { const text = document.querySelector('#fc-prompt .fc-prompt-text'), range = document.createRange();
      range.selectNodeContents(text);
      const all = [...range.getClientRects()], box = text.closest('.fc-face').getBoundingClientRect();
      return [new Set(all.map(r => Math.round(r.top))).size, all.every(r => r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom)]; })()"""

    def left(i, some=pairs[:4]):
        return store(lists=[words(*some)], settings={'mode': 'vand'}, open={'kind': 'round', 'lang': 'en', 'day': day(), 'title': 'Några kort', 'ids': ['l1'],
                     'cards': [[f'en|till|{x}|{sv}', 'l1'] for sv, x in some], 'i': i, 'kan': [], 'ova': [[k, None] for k in range(i)]})
    await p.load(1400, 900, storage=left(0))
    await p.press('text=Fortsätt')
    cards = []
    for i in range(4):
        await p.next_card(i)
        cards.append([await p.ev(size), *await p.ev(seen), (await p.ev(DECK))[2]])
        await p.press('text=Vänd kortet')
        await p.press('text=← Öva mer')
    check('on cards of one size a long word is on one line, smaller for it, and the short one after it as large as the first',
          [[c[1:] for c in cards[:3]], cards[1][0] < cards[0][0], cards[2][0] == cards[0][0]], [[[1, True, 580]] * 3, True, True])
    check('a word of eighty letters is broken, and all of it is on the card', [cards[3][1] > 1, cards[3][2]], [True, True])
    await p.view('summary')

    await p.load(1400, 900, storage=left(0, pairs[4:]))
    await p.press('text=Fortsätt')
    await p.phase('answer')
    large, own = await p.ev(size), await p.ev("document.getElementById('fc-prompt').style.fontSize !== ''")
    await p.window(568, 232)
    check('it gets smaller as the window does', [own, await p.until(seen, [1, True])], [True, [1, True]])
    await p.window(1400, 900)
    check('and larger with it again', await p.until(size, large), large)

    # What sticks out for another reason is no reason to make the word small.
    await p.load(1400, 900, storage=left(2))
    await p.press('text=Fortsätt')
    await p.phase('answer')
    large = await p.ev(size)
    await p.ev("(document.querySelector('#fc-front .fc-face').insertAdjacentHTML('beforeend', '<p style=\"position: absolute; top: 3000px\">far away</p>'), 1)")
    drawn = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))'  # and so measured
    await p.window(1400, 700)
    await p.ev(drawn)
    await p.window(1400, 900)
    await p.ev(drawn)
    check('a word is as large as ever where a smaller one would help nothing', await p.ev(size), large)

    # A font that is asked for when the second card needs it, with letters wider than those it stands there in till then.
    await p.load(1400, 900, storage=left(0))
    await p.press('text=Fortsätt')
    await p.phase('answer')
    await p.ev("""(document.head.insertAdjacentHTML('beforeend', `<style>
      @font-face { font-family: Late; src: url(vendors/font/ibm-plex-sans/IBMPlexSans-Regular-Latin1.woff2?late); size-adjust: 125%; }
      #fc-prompt[data-len="xl"] .fc-prompt-text { font-family: Late, sans-serif; }</style>`), 1)""")
    await p.press('text=Vänd kortet')
    await p.press('text=← Öva mer')
    await p.next_card(1)
    check('measured again when its font comes late', [await p.until("document.fonts.check('20px Late')", True), await p.until(seen, [1, True])], [True, [1, True]])

    # One that takes its time, made up: what it changes comes long after the card has come to rest.
    await p.load(1400, 900, storage=left(1))
    await p.ev("""(() => {
      let status = 'loading', come;
      const ready = new Promise(done => { come = done; });
      window.__fonts = document.fonts;  // held, or Safari's engine forgets what has been made up
      Object.defineProperties(document.fonts, { status: { get: () => status }, ready: { get: () => ready } });
      window.__come = () => { status = 'loaded'; come(); };
      return 1; })()""")
    await p.press('text=Fortsätt')
    await p.next_card(1)
    await p.ev(drawn)
    await p.ev("(document.head.insertAdjacentHTML('beforeend', '<style>#fc-prompt .fc-prompt-text { letter-spacing: .25em; }</style>'), 1)")
    await p.ev(drawn)
    before = await p.ev(seen)
    await p.ev('(__come(), 1)')
    check('however late', [before, await p.until(seen, [1, True])], [[1, False], [1, True]])

    # Words that fall in place one at a time take more room than their empty places, on a card that keeps its size.
    # The tiles lie in the same order every time: on how many rows, and so how high the card is, depends on it.
    await p.load(667, 325, touch=True, storage=store(lists=[words(('ett glas vatten', 'I would like a glass of extraordinarily expensive international mineral water'))]))
    await p.ev('(Math.random = () => .5, 1)')
    b = (await p.begin('l1', mode='bygg'))['build']
    wrong = []
    for t in range(len(b['pieces']) - 1):
        await p.tap(f'.fc-tile[data-tile="{t}"]')
        await p.need('it in its place', f'FC.inspect().round.build.placed.filter(x => x != null).length', t + 1)
        wrong += await p.ev(f'({AMISS})(34, {FIT.rstrip()})')
    check('built of long words: nothing is cut off as they fall in place', wrong, [])

    # A long word to build has small places for its letters. The one that is asked is as large as ever.
    places = """(() => { const places = [...document.querySelectorAll('.fc-slot')].map(e => e.getBoundingClientRect());
      return [places.length, new Set(places.map(r => Math.round(r.top))).size, places.every(r => r.left > 0 && r.right < innerWidth), ...['fc-prompt', 'fc-slots'].map(id => document.getElementById(id).style.fontSize)]; })()"""
    await p.load(375, 548, touch=True, storage=one_card('bygg', 'en', 'en|fran|great britain|storbritannien', 'lander'))
    await p.press('text=Fortsätt')
    await p.phase('answer')
    check('fourteen letters to build are on one line, under a word as large as ever', await p.ev(places), [14, 1, True, '', ''])
    await p.load(390, 664, touch=True, storage=store(lists=[words(('självständighet', 'självständighetsförklaringen'))]))
    await p.begin('l1', mode='bygg')
    check('and the fourteen bits of a word of twenty-eight on two, as large as those of a phrase', await p.ev(places), [14, 2, True, '', ''])

    await p.load(1400, 900, storage=one_card('skriv', 'es', 'es|genus|perro', 'genus'))
    await p.press('text=Fortsätt')
    await p.phase('answer')
    check('for el or la there are no letters with accents to press', await p.shown('#fc-accents'), False)


@part
async def room(p, check):
    """What answers is as large as there is room for beside the card, the tip and what is said about the answer. In another window that is another size."""
    amiss = f'({AMISS})(34, {FIT.rstrip()})'
    size = "parseFloat(getComputedStyle(document.querySelector('.fc-choices:not([hidden]) .fc-choice, .fc-tiles:not([hidden]) .fc-tile')).fontSize)"
    now = "[document.getElementById('fc-practice').dataset.phase, document.getElementById('fc-hint').hidden, document.getElementById('fc-hint').textContent, document.getElementById('fc-feedback').style.minHeight]"
    lists = [words(*pairs, name='Halvlånga', id=id) for id, pairs in HALF_LONG.items()] + [words(*FOUR_LONG, name='Meningar', id='l5')]
    mixed = [words(SENTENCES[1], *FOUR[:3], name='En lång', id='l6'), words(FOUR[0], *FOUR_LONG[1:], name='Tre långa', id='l7')]
    await p.load(390, 664, touch=True, storage=store(lists=lists + mixed))
    await p.begin('l5', mode='bygg')
    left = [await p.ev(now)]
    await p.home()
    await p.begin('l5', mode='valj')
    left.append(await p.ev(now))
    large = await p.ev(size)
    check('nothing is left of what was tried', left, [['answer', True, '', '']] * 2)
    await p.window(667, 325)
    check('four sentences on a phone that is turned are smaller, and nothing is out of sight', [await p.until(amiss, []), await p.ev(size) < large], [[], True])
    await p.press('text=Tips')
    await p.need('the tip', "!document.getElementById('fc-hint').hidden")
    check('nor with the tip', await p.until(amiss, []), [])
    tip = await p.ev(now)
    await p.window(320, 454)
    check('which is still there on a smaller one, upright, where the card has a quarter of the height',
          [await p.until(amiss, []), await p.until(QUARTER, True), await p.ev(now) == tip], [[], True, True])
    await p.window(390, 664)
    check('and as large as at first in the first window', await p.until(size, large), large)
    r = await p.state()
    await p.press(f'.fc-choice[data-i="{next(i for i, o in enumerate(r["options"]) if o != r["answer"])}"]')
    await p.phase('feedback')
    said = await p.text('#fc-feedback')
    await p.window(568, 232)
    check('turned when it is answered, all is there too', [await p.until(amiss, []), (await p.ev(now))[0], await p.text('#fc-feedback') == said], [[], 'feedback', True])
    await p.window(390, 664)
    check('and on the first again', [await p.until(amiss, []), await p.until(f'{size} >= {large}', True)], [[], True])
    await p.window(667, 325)
    await p.on(r['i'])
    check('the next card is measured too, before it is seen', [await p.ev(size) < large, await p.until(amiss, [])], [True, []])
    # With the tip there and its button gone, on the lowest, there is still to be room for the button that comes when it is answered:
    # more than the tip took, where that is of a short word among long ones. And that of a long one takes more than what is said later.
    drawn = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))'  # and so measured
    wrong = []
    for pile, asked in (('l8', ''), ('l9', ''), ('l5', ''), ('l6', 'Would'), ('l7', 'dog')):
        await p.home()
        await p.window(568, 240)
        await p.begin(pile, mode='valj')
        await p.until_card(lambda r: asked in r['answer'])
        await p.press('text=Tips')
        await p.need('the tip', "!document.getElementById('fc-hint').hidden")
        await p.ev(drawn)
        wrong += await p.until(amiss, [])
        await p.window(568, 232)
        await p.ev(drawn)
        wrong += await p.until(amiss, [])
        r = await p.state()
        await p.press(f'.fc-choice[data-i="{next(i for i, o in enumerate(r["options"]) if o != r["answer"])}"]')
        await p.phase('feedback')
        wrong += await p.until(amiss, [])
    check('measured with the tip there: nothing is out of sight when it is answered either', wrong, [])
    await p.home()
    await p.window(320, 454)
    await p.begin('l6', mode='valj')
    await p.until_card(lambda r: 'Would' in r['answer'])
    await p.press('text=Tips')
    await p.need('the tip', "!document.getElementById('fc-hint').hidden")
    check('over one long answer among short ones the card keeps a quarter of the height too', [await p.until(QUARTER, True), await p.until(amiss, [])], [True, []])

    # In the smallest windows all that is over the four gives way for their letters. In one order: how many lines they take goes by that too.
    small = []
    for window, least in (((568, 232), (15, 12.6, 10.9)), ((320, 454), (14.5, 13, 10.9)), ((320, 568), (15, 14.5, 11.5)), ((375, 548), (15, 14.5, 12.6))):
        await p.load(*window, touch=True, storage=store(lists=lists))
        await p.ev('(Math.random = () => .5, 1)')
        for pile, px in zip(('l8', 'l9', 'l5'), least):
            await p.begin(pile, mode='valj')
            got = await p.ev(size)
            p.report.note(f'{window} {pile}: {got} px')
            small += [f'{window} {pile}: {got} px'] if got < px else []
            await p.home()
    check('and the letters of the four are not smaller than they have to be', small, [])

    # The words of the four are whole: smaller for it where they lie two by two, or as large as ever one over the other.
    long_ones = [words(('fotbollstränare', 'football coach'), ('trädgårdsarbete', 'gardening'), ('barnvagnspromenad', 'a walk with the pram'), ('sommarstugan', 'the summer house'), name='Långa', id='l1'),
                 words(('miljöskyddsinspektör', 'environmental inspector'), ('sjuksköterskestuderande', 'student nurse'), ('bostadsrättsförening', 'housing cooperative'),
                       ('arbetsförmedlingen', 'the employment office'), name='Längre', id='l2'),
                 words((('flaggstångsknopp' * 5)[:80], 'far too long'), ('hund', 'dog'), ('katt', 'cat'), ('snö', 'snow'), name='Allt för långt', id='l3')]
    beside = "getComputedStyle(document.getElementById('fc-choices')).gridTemplateColumns.split(' ').length"
    seen = []
    for window in ((390, 664), (320, 568), (320, 454), (667, 325)):
        await p.load(*window, touch=True, storage=store(lists=long_ones, settings={'mode': 'valj', 'dir': 'fran'}))
        for id in ('l1', 'l2'):
            await p.begin(id, mode='valj')
            seen.append([await p.until(amiss, []), await p.ev(size) >= (10.8 if window[0] == 320 else 13.6)])
            if window == (390, 664):
                seen.append([await p.ev(beside), await p.ev(size)])
            await p.home()
    check('the words of the four are whole: two by two, or one over the other', seen, [[[], True], [2, 16], [[], True], [1, 16]] + [[[], True]] * 6)
    await p.load(390, 664, touch=True, storage=store(lists=long_ones, settings={'mode': 'valj', 'dir': 'fran'}))
    await p.begin('l3', mode='valj')
    check('one that no line has room for is broken, and as large as the others',
          [[x for x in await p.ev(amiss) if 'broken in two' not in x], await p.ev(beside), await p.ev(size)], [[], 2, 16])

    # What there is room for is not made small, few letters or many.
    await p.load(1400, 900, storage=store(lists=lists))
    sizes = []
    for pile in ('mat', 'l8', 'l5'):
        await p.begin(pile, mode='valj')
        sizes.append(await p.ev(size))
        await p.home()
    check('on a large window all are as large as one word', [sizes, sizes[0] > 16], [[sizes[0]] * 3, True])
    await p.load(844, 340, touch=True, storage=store())
    await p.begin('mat', mode='valj')
    beside_it = await p.ev(size)
    await p.ev("(document.querySelector('#fc-practice .wk-side').insertAdjacentHTML('beforeend', '<p style=\"position: absolute; top: 3000px\">far away</p>'), document.querySelector('#fc-practice .wk-side').style.position = 'relative', 1)")
    await p.window(844, 330)
    await p.ev(drawn)
    check('nor where smaller ones would help nothing', [await p.ev("(s => s.scrollHeight > 2000)(document.querySelector('#fc-practice .wk-side'))"), await p.ev(size)], [True, beside_it])

    # The tiles of a phrase go on more rows in some orders than in others.
    await p.load(568, 232, touch=True, storage=store(lists=lists))
    wrong = []
    for n in (0, .3, .5, .7, .99):
        await p.ev(f'(Math.random = () => {n}, 1)')
        await p.begin('l9', mode='bygg')
        wrong += await p.until(amiss, [])
        await p.home()
    check('a phrase to build has room in whatever order its words lie', wrong, [])
    # Words drawn by lot, whose places come to end right at the edge of the card.
    await p.load(568, 232, touch=True, storage=store(lists=[words(('en av eftermiddag tillsammans frukost farmor sommar och på sommar frukost',
                                                                  'grandmother sometimes the often a international summer in together always'))]))
    await p.begin('l1', mode='bygg')
    check('and the places for them have air to the edge of the card', await p.until(amiss, []), [])

    # A font that takes its time, made up: wider letters come long after the card.
    await p.load(667, 325, touch=True, storage=store(lists=lists))
    await p.ev("""(() => {
      let status = 'loading', come;
      const ready = new Promise(done => { come = done; });
      window.__fonts = document.fonts;  // held, or Safari's engine forgets what has been made up
      Object.defineProperties(document.fonts, { status: { get: () => status }, ready: { get: () => ready } });
      window.__come = () => { status = 'loaded'; come(); };
      return 1; })()""")
    await p.begin('l9', mode='valj')
    before = await p.until(amiss, [])
    await p.ev(drawn)  # the view that has opened is measured
    await p.ev("(document.head.insertAdjacentHTML('beforeend', '<style>.fc-choice { letter-spacing: .5em; }</style>'), 1)")
    await p.ev(drawn)
    wide, out = await p.ev(size), await p.ev(amiss)
    await p.ev('(__come(), 1)')
    check('measured again when a font comes late', [before, len(out) > 0, await p.until(f'{size} < {wide}', True), await p.until(amiss, [])], [[], True, True, []])


for size in PHONES:
    PARTS['phone-{}x{}'.format(*size)] = phone(*size)
for size in ROOMS:
    PARTS['keys-{}x{}'.format(*size)] = keys_up(*size)
# The phones, a small one with the page on its home screen and a larger one on its side with Safari's bars, a tablet either way up, small laptops and a large window.
for size in (*PHONES, (320, 568), (750, 280), (768, 928), (1024, 668), (1280, 600), (1366, 641), (1440, 790), (1400, 900)):
    PARTS['ways-{}x{}'.format(*size)] = ways(*size)


@part
async def wide(p, check):
    """The same on a tablet and in a window: nothing sticks out."""
    for width, height, touch in ((744, 1000, True), (1100, 800, False)):
        await p.load(width, height, touch=touch, storage=busy(), voices=MAC)
        await everything_open(p)
        check(f'{width} wide, with all of it open', await p.ev(OUTSIDE), [])
        await p.shot(f'wide-{width}.png')
    for width in (360, 1280):
        for lang in ('en', 'es'):
            await p.load(width, 800, touch=width < 700, storage=store(settings={'lang': lang}))
            names = await p.ev("[...document.querySelectorAll('.wk-tile-title')].length")
            check(f'{width} wide, {lang}: no theme has its name broken in two', [await p.ev(f"{BROKEN}(...document.querySelectorAll('.wk-tile-title'))"), names > 30], [[], True])


@part
async def narrow(p, check):
    """Every theme on the narrowest phone, in Titta först and as a test: no word is broken in two."""
    for lang in ('en', 'es'):
        await p.load(320, 568, touch=True, storage=store(settings={'lang': lang}))
        broken, themes = await p.ev("""(async () => {
          const press = selector => document.querySelector(selector).click(), out = [], ids = [...document.querySelectorAll('.wk-tile[data-set]')].map(e => e.dataset.set);
          const broken = (what, id) => out.push(...BROKEN(document.getElementById(id)).map(word => `${word} in ${what}`));
          history.pushState = () => {};  // Safari lets a page do it a hundred times in ten seconds
          for (const id of ids) {
            press('#fc-clear'); press(`.wk-tile[data-set=${id}]`);
            press('#fc-study-btn'); broken('Titta först', 'fc-study-list');
            press('#fc-study-pick'); broken('Välj ord', 'fc-study-list');
            press('#fc-study [data-on-click="fc:home"]'); press('#fc-quiz-btn'); broken('Förhör', 'fc-quiz-list');
            press('#fc-quiz [data-on-click="fc:quit"]');
          }
          return [out, ids.length]; })()""".replace('BROKEN', BROKEN))
        check(f'{lang}: the words of every theme are whole, side by side, with boxes to tick, and on the sheet', [broken, themes > 30], [[], True])


# ── The looks ────────────────────────────────────────────────────────────

# Every word on the screen against what is behind it: WCAG's contrast, from the computed colours.
FAINT = """(() => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const seen = {};
  const rgba = css => seen[css] || (seen[css] = (() => { g.clearRect(0, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 1, 1); const [r, v, b, a] = g.getImageData(0, 0, 1, 1).data; return [r, v, b, a / 255]; })());
  const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const linear = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const light = c => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
  const behind = (e) => {
    const layers = [];
    for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) layers.push(c); if (c[3] > .99) break; }
    let c = rgba(getComputedStyle(document.documentElement).backgroundColor);
    if (c[3] < .99) c = [255, 255, 255, 1];
    while (layers.length) c = over(layers.pop(), c);
    return c;
  };
  const faint = {};
  const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode());) {
    const e = t.parentElement;
    if (!t.textContent.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.wk-look, [disabled], option')) continue;
    const s = getComputedStyle(e), ink = rgba(s.color);
    if (!ink[3] || /^[\\p{Extended_Pictographic}\\uFE0F\\u200D\\s]+$/u.test(t.textContent)) continue;
    const bg = behind(e), [x, y] = [light(over(ink, bg)), light(bg)].sort((a, b) => b - a), ratio = (x + .05) / (y + .05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && s.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) faint[`${e.id || e.className || e.tagName} in ${e.parentElement.id || e.parentElement.className}`] = `${Math.round(ratio * 100) / 100} ${t.textContent.trim().slice(0, 20)}`;
  }
  return faint;
})()"""


def looks(first, step, theme='light'):
    async def in_these_looks(p, check):
        await p.load(1100, 800, theme=theme, storage=busy())
        there = await p.ev('CARD_LOOKS.ids')
        check('twenty looks', len(there), 20)
        for look in there[first::step]:
            async def read(where):
                await p.ev("Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => 0)))")
                check(f'{look}{" in the dark" if theme == "dark" else ""}, {where}: every word can be read', await p.ev(FAINT), {})
                await p.shot(f'look-{look}{"-dark" if theme == "dark" else ""}-{where}.png')
            click = "document.querySelector({}).click()"
            await p.ev("document.getElementById('fc-settings').open = true")
            await p.ev(click.format(json.dumps(f'#fc-looks [data-look={look}]')))
            check(f'{look} is on', await p.ev("document.documentElement.dataset.look || 'kvot'"), look)
            await everything_open(p)
            await read('all open')
            await p.ev("document.getElementById('fc-settings').open = false; (e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('fc-find'))")
            await p.ev("document.getElementById('fc-clear').click(); document.querySelector('.wk-tile[data-set=husdjur]').click()")
            await p.ev(click.format("'#fc-study-btn'"))
            await p.ev(click.format("'[data-cover=x]'"))
            await read('Titta först')
            await p.ev(click.format("'#fc-study [data-on-click=\"fc:home\"]'"))
            await p.view('home')
            await p.set(mode='skriv')
            await p.ev(click.format("'#fc-start'"))
            await p.phase('answer')
            r = await p.state()
            await p.type(r['answer'][:-1] + 'x')
            await read('writing')
            await p.key('Enter')
            await p.phase('feedback')
            await read('a miss')
            await p.ev(click.format("'#fc-practice [data-on-click=\"fc:quit\"]'"))
            await p.view('home')
            await p.set(mode='bygg')
            await p.ev(click.format("'#fc-start'"))
            await p.phase('answer')
            b = (await p.state())['build']
            wrong = next(t for t in b['order'] if b['pieces'][t] != b['pieces'][0])
            await p.ev(click.format(json.dumps(f'.fc-tile[data-tile="{wrong}"]')))
            await read('building')
            await p.ev(click.format("'#fc-practice [data-on-click=\"fc:quit\"]'"))
            await p.view('home')
            await p.ev(click.format("'#fc-quiz-btn'"))
            await p.view('quiz')
            for i, c in enumerate((await p.state('quiz'))['cards'][:4]):
                await p.type(c['answer'] if i % 2 else c['answer'][:-1] + 'x')
                await p.key('Enter')
            await p.ev("document.getElementById('fc-quiz-mark').click(); document.getElementById('fc-quiz-mark').click()")
            await read('a test marked')
            await p.ev(click.format("'#fc-quiz [data-on-click=\"fc:quit\"]'"))
            await p.view('home')
    return in_these_looks


for n in range(5):
    PARTS[f'looks-{n + 1}'] = looks(n, 5)
PARTS['looks-dark'] = looks(0, 20, 'dark')


if __name__ == '__main__':
    driver.run(PARTS)
