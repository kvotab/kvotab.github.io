#!/usr/bin/env python3
"""sudoku.html on a family's devices, in a real browser: what somebody has done
in it on one of them is on the others, and nothing is changed under anybody's
hands.

    python3 sudoku/tests/test-family-ui.py                 every part
    python3 sudoku/tests/test-family-ui.py boards tabs     only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Exit status is 0 when every
check passes.
"""
import asyncio
import datetime
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import KEYS, Checks, House, page_server  # noqa: E402
from driver import P1, S1  # noqa: E402

KEYS.update({**{d: (f'Digit{d}', 48 + int(d), d) for d in '123456789'}, 'z': ('KeyZ', 90, None)})
PAGE = 'sudoku.html'
c = Checks()
ok, same = c.ok, c.same


def day(n=0):
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


def noon(n):
    """Noon of that day, as the page writes a moment."""
    return int(datetime.datetime.combine(datetime.date.today() + datetime.timedelta(days=n), datetime.time(12)).timestamp() * 1000)


def puzzle(n):
    """A puzzle and its solution; another one for each number: the digits have changed places."""
    turned = str.maketrans('123456789', '123456789'[n:] + '123456789'[:n])
    return P1.translate(turned), S1.translate(turned)


def begun(n, digits, days=-1):
    """That puzzle left half done, so many days ago and with so many digits in it."""
    givens, solution = puzzle(n)
    mine = [i for i, d in enumerate(givens) if d == '0'][:digits]
    values = ''.join(solution[i] if i in mine else d for i, d in enumerate(givens))
    return {'id': own(n), 'kind': 'own', 'level': 2, 'givens': givens, 'values': values, 'elapsed': 60000 * digits, 'started': noon(days) - 60000 * digits, 'at': noon(days)}


def own(n):
    """What the page calls that puzzle when it has been typed in."""
    return 'own:' + puzzle(n)[0].replace('0', '.')


def solved(n, days, secs, **more):
    """A puzzle of the library solved, so many days ago."""
    return {'at': noon(days), 'kind': 'lib', 'level': 2, 'n': n, 'secs': secs, 'started': noon(days) - secs * 1000, **more}


KIM = {'settings': {'mistakes': 'show', 'coords': True}, 'games': {own(0): begun(0, 3), own(1): begun(1, 6, -2)}, 'current': own(0),
       'solved': {'2': 'Bw=='}, 'times': {'2:1': 300, '2:2': 280, '2:3': 310}, 'stats': {'2': {'solved': 3, 'time': 890000, 'best': 280000, 'clean': 2}},
       'daily': {day(-1): {'easy': 310}}, 'training': {'hiddenSingle': {'done': 4, 'clean': 3, 'next': 4, 'play': 1}}, 'asked': {'nakedSingle': 3},
       'history': [solved(1, -3, 300), solved(2, -2, 280, hints=1), solved(3, -1, 310, kind='daily', date=day(-1), tier='easy')]}

KEPT = "JSON.parse(localStorage.getItem('sudoku.v1') || '{}')"
GAME, VIEW = 'SU.inspect().game', 'SU.inspect().view'
OWN = '(g => [...g.values].filter((v, i) => v !== \'.\' && v !== g.givens[i]).length)'                   # how many digits somebody has put in a game
DIGITS = f'{OWN}({GAME})'
GAMES = f'Object.values({KEPT}.games).map({OWN}).sort((a, b) => a - b)'                               # and in each of those that are kept
OFFERED = ("[...document.querySelectorAll('.su-continue-text span:first-of-type, .su-going-text b')].filter(e => e.getClientRects().length)"
           ".map(e => `${e.textContent}, ${e.nextElementSibling.textContent.split(' · ')[0]}`)")
COUNTED = "['su-stats-sub', 'su-daily-sub'].map(id => document.getElementById(id).textContent)"
QUESTION = "document.getElementById('su-ask-text').textContent"
TOAST = "(e => (e.hidden ? '' : e.textContent))(document.getElementById('su-toast'))"
ELSEWHERE = 'Spelet är redan löst på en annan enhet eller i en annan flik. Det räknas inte en gång till.'
ALSO = 'Pusslet har också spelats på en annan enhet eller i en annan flik. Det spelet finns kvar bland de påbörjade.'
EVERYWHERE = ' Det gäller på familjens alla enheter.'
# Another tab, that has just saved each time this one looks and each time something is pressed here, and that this one has not been told of.
OTHER = """(() => {
  const { getItem: get, setItem: set } = Storage.prototype, KEY = 'sudoku.v1';
  const other = window.other = { on: false, saves: 0, save() {
    const s = JSON.parse(get.call(localStorage, KEY));
    s.training.annan.done += 1; s.games['own:annan'].mistakes += 1;
    set.call(localStorage, KEY, JSON.stringify(s));
    other.saves += 1;
  } };
  Storage.prototype.getItem = function (key) { if (key === KEY && other.on) other.save(); return get.call(this, key); };
  for (const what of ['pointerdown', 'click', 'keydown', 'change', 'popstate']) addEventListener(what, () => { if (other.on) other.save(); }, true);
})();"""
# A tab that hears nothing of what the others do from sleep() on, until somebody presses something in it. Its clocks
# stand still as well, as those of a tab that sleeps do: what they were to do is done once it has heard the press.
SLEEP = """(() => {
  const { getItem: get } = Storage.prototype, { setTimeout: later, setInterval: every, clearTimeout: never } = window, due = new Map();
  let was = null;
  window.sleep = () => { was = { ...localStorage }; };
  window.wake = () => { if (was) later(() => { for (const [id, f] of due) { due.delete(id); f(); } }); was = null; };
  const clock = set => (f, ms, ...a) => { const id = set(() => { if (was) due.set(id, () => f(...a)); else f(...a); }, ms); return id; };
  window.setTimeout = clock(later);
  window.setInterval = clock(every);
  window.clearTimeout = window.clearInterval = id => { due.delete(id); never(id); };
  Storage.prototype.getItem = function (k) { return !was ? get.call(this, k) : k in was ? was[k] : null; };
  addEventListener('storage', e => { if (was) e.stopImmediatePropagation(); }, true);
  for (const what of ['pointerdown', 'keydown']) addEventListener(what, wake, true);
})();"""
# The words in an element that cannot be read against what is behind them, and how many were looked at.
FAINT = """(root => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = s => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = s; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
  const light = c => { const [r, g, b] = c.map(v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const bad = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = 0;
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement, words = walk.currentNode.data.trim();
    if (!words || !e.getClientRects().length || e.closest(':disabled')) continue;
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), layers = [];
    for (let x = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c[3]) layers.unshift(c); if (c[3] === 1) break; }
    const back = layers.reduce((b, c) => over(c, b), [255, 255, 255]), [x, y] = [light(over(rgba(s.color), back)), light(back)].sort((p, q) => q - p);
    const ratio = (x + .05) / (y + .05);
    n += 1;
    if (ratio < (size >= 24 || (size >= 18.6 && s.fontWeight >= 700) ? 3 : 4.5)) bad.push([words.slice(0, 40), Number(ratio.toFixed(2))]);
  }
  return { n, bad };
})"""
# What the page keeps a moment after a move is not kept from hold() on, until release().
HOLD = """(() => {
  const set = window.setTimeout;
  let held = null;
  window.hold = () => { held = []; };
  window.release = () => { const those = held; held = null; those.forEach(f => f()); };
  window.setTimeout = (f, ms, ...more) => (held && ms === 250 ? -held.push(() => f(...more)) : set(f, ms, ...more));
})();"""
# A page that does not look by itself, now and then, for what the others have done.
STILL = "(set => { window.setInterval = (f, ms, ...more) => (ms === 20000 ? 1 : set(f, ms, ...more)); })(window.setInterval);"
# A file that is saved is kept here, as it would have been written.
SAVED = """(() => {
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function () { if (!this.download) return click.call(this); fetch(this.href).then(r => r.text()).then(text => { window.saved = text; }); };
})();"""


def has(kept=None):
    """This has been done here when the page is opened for the first time. In Swedish: the family's dialog is pressed by its Swedish words."""
    kept = {**(kept or {}), 'settings': {**(kept or {}).get('settings', {}), 'lang': 'sv'}}
    return f"localStorage.getItem('sudoku.v1') || localStorage.setItem('sudoku.v1', {json.dumps(json.dumps(kept))});"


# ── In the page ──────────────────────────────────────────────────────────────

async def home(t):
    """Back, for as long as there is something behind."""
    at = '(s => `${s.view} ${!!s.practice}`)(SU.inspect())'
    while await t.ev(VIEW) != 'home':
        was = await t.ev(at)
        await t.click('#su-back, #su-back2')
        await t.when(f'{at} !== {json.dumps(was)} && !SU.inspect().going')


async def menu(t, act):
    await t.click('#su-menubtn, #su-menubtn2')
    await t.click(f'#su-menu [data-act="{act}"]')


async def settings(t):
    if not await t.ev("document.getElementById('su-settings').open"):
        if await t.ev(VIEW) == 'game':
            await menu(t, 'settings')
        else:
            await t.click('#su-setbtn')


async def close(t):
    await t.click('.su-dialog[open] [data-close]')
    await t.when("!document.querySelector('dialog[open]')")


async def choose(t, key, value):
    """A setting, chosen in the settings."""
    await settings(t)
    await t.click(f'#su-settings [data-set="{key}"][data-value="{value}"]')
    await t.when(f'SU.inspect().settings.{key} === {json.dumps(value)}')
    await close(t)


async def answer(t, label):
    """The page's question is answered."""
    await t.click('#su-ask-foot button', label)
    await t.when("!document.getElementById('su-ask').open")


async def go_on(t):
    """The game that was on the board last."""
    await t.click('#su-continue button')
    await t.when(f'{VIEW} === "game"')


async def other_game(t, n):
    """That one of the others left half done."""
    await t.click(f'.su-going-open[data-id="{own(n)}"]')
    await t.when(f'{VIEW} === "game" && {GAME}.id === {json.dumps(own(n))}')


async def first_game(t):
    """Whatever is offered first."""
    await t.click('#su-continue button, .su-going-open')
    await t.when(f'{VIEW} === "game"')


async def library(t, n, level=2):
    """A puzzle of the library, by its link."""
    await t.go(f'#lib={level}-{n}')
    await t.when(f'{VIEW} === "game" && {GAME} && {GAME}.n === {n} && {GAME}.level === {level}')


async def put(t, i, d):
    await t.click(f'#su-board .su-cell[data-cell="{i}"]')
    await t.when(f'SU.inspect().sel === {i}')
    await t.key(d)
    await t.when(f'{GAME}.values[{i}] === {json.dumps(d)}')


async def fill(t, n, last=False):
    """So many digits more, all of them right: in the first empty cells, or in the last."""
    for _ in range(n):
        await put(t, *await t.js(f"(g => {{ const at = [...g.values].map((v, i) => (v === '.' ? i : -1)).filter(i => i >= 0), i = at[{'at.length - 1' if last else 0}]; return [i, g.solution[i]]; }})({GAME})"))


async def finish(t):
    """The rest of the digits, the last of them by hand."""
    i = await t.ev('SU.test.fillButOne()')
    await put(t, i, await t.ev(f'{GAME}.solution[{i}]'))
    await t.when("document.getElementById('su-solved').open")


async def card_home(t):
    """From the card at the end of a game."""
    await t.click('#su-solved-home')
    await t.when(f'{VIEW} === "home" && !SU.inspect().going')


async def solve(t, n, level=2):
    """A puzzle of the library is solved, and home again."""
    await library(t, n, level)
    await finish(t)
    await card_home(t)


async def practice(t):
    """The next position of a lesson. The example's words push the button aside when they come: a press aimed before that would land beside it."""
    await t.click('#su-tile-train')
    await t.click('.su-lessoncard[data-lesson="xWing"]')
    await t.when("!document.getElementById('su-lesson-step').disabled", 'the example has come')
    await t.click('#su-lesson-practise')
    await t.when('SU.inspect().practice && !SU.inspect().practice.solved')


async def practise(t, check=True):
    """The right answer to it."""
    await practice(t)
    for i, d in (await t.js('SU.test.practiceAnswer()'))[0]['elim']:
        await t.click(f'#su-lesson-boardhost .su-cell[data-cell="{i}"]')
        await t.when(f'SU.inspect().practice.sel === {i}')
        await t.click(f'#su-practice-pad [data-d="{d}"]')
    if check:
        await t.click('#su-practice-check')
        await t.when('SU.inspect().practice.solved')


async def put_away(t, n):
    """One of the games left half done is put away: the question."""
    await t.click(f'.su-going-item:has([data-id="{own(n)}"]) .su-going-away')
    await t.when("document.getElementById('su-ask').open")


async def load(t, text):
    """A file with progress is chosen."""
    await settings(t)
    await t.ev(f"(e => {{ const files = new DataTransfer(); files.items.add(new File([{json.dumps(text)}], 'sudoku.json', {{ type: 'application/json' }})); e.files = files.files; e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.getElementById('su-progress-file')); 1")
    await t.when("document.getElementById('su-ask').open")


async def save(t):
    """All of it, as a file."""
    await settings(t)
    await t.ev('window.saved = null; 1')
    await t.click('#su-save-file')
    text = await t.when('window.saved')
    await close(t)
    return text


async def counts(t):
    """All that is counted, as it is kept."""
    return await t.js(f"(s => ({{ solved: Object.fromEntries(Object.entries(s.stats).map(([lv, x]) => [lv, [x.solved, x.clean]])), history: s.history.length, days: s.daily, puzzles: Object.keys(s.times).sort() }}))({KEPT})")


# ── In the family ────────────────────────────────────────────────────────────

async def make(t, who, plays=None):
    """A family is made. Where something has been done already it is asked whose that is."""
    async def whose():
        await t.view('plays')
        await t.press(plays)
    await settings(t)
    link = await t.make(who, then=whose if plays else None)
    await t.shut()
    await close(t)
    await t.now()                   # it has all been sent before anybody else joins
    return link


async def join(t, link, who=None, new=None, plays=None):
    await t.join(link, who, new)
    if plays:
        await t.view('plays')
        await t.press(plays)
        await t.view('family')
    await t.shared('sudoku')        # with the dialog open, and before the next press: a finger on the page holds it up
    await t.shut()


async def turn(t, who, first=False):
    """Somebody else plays here from now on, said in the settings of this tab."""
    await settings(t)
    await t.click('[data-family] button')
    await t.view('family')
    if first:
        await t.press('Lägg till någon')
        await t.type(who)
        await t.press('Lägg till')
        await t.view('family')
    await t.press('Byt vem som spelar')
    await t.press(f'Byt till {who}')
    await t.when(f"document.querySelector('[data-family]').textContent.includes('Här spelar {who}.')")
    await t.view('family')
    await t.shut()
    await close(t)


async def step(*tabs):
    for t in tabs:
        await t.now()


async def told(t, other):
    """Until what this tab has kept can be read in another one of the same device, also in one that sleeps. In Safari's engine each has a copy of its own, and what the other has written comes to it a moment later."""
    text = "localStorage['sudoku.v1']"
    for _ in range(2000):
        if await t.ev(text) == await other.ev(text):
            return
        await asyncio.sleep(0.03)
    raise TimeoutError('what one tab has kept never came to the other')


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


async def main():
    async with House() as house:
        parts = {}

        def part(f):
            parts[f.__name__] = f
            return f

        async def device(kept=None, more='', at=house, **how):
            """The page takes the second of two quick presses for a slip: hence the calm."""
            return await at.device(PAGE, before=has(kept) + more, calm=.45, **how)

        async def pair(kept=KIM, at=house, more='', **how):
            """Two devices where Kim plays, in step."""
            a = await device(kept, more, at)
            link = await make(a, 'Kim', plays='Kim' if kept else None)
            b = await device(None, more, at, **how)
            await join(b, link, 'Kim')
            await b.now()
            return a, b, link

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            helps = "[...document.querySelectorAll('#su-help-parts p')].filter(e => e.getClientRects().length).map(e => e.textContent).join(' ')"
            headings = "[...document.querySelectorAll('#su-settings .su-sec-title')].filter(e => e.getClientRects().length).map(e => e.textContent)"
            sections = "[...document.querySelectorAll('#su-settings-nav button')].filter(e => e.getClientRects().length).map(e => e.textContent)"
            a, b = await device(KIM, SAVED, server=False), await device(KIM, SAVED)
            for t in (a, b):
                same('what had been done is there', [await t.js(COUNTED), len(await t.js(OFFERED))], [['3 lösta', '1 dag i rad'], 2])
                await t.hide()
                await t.hide(False)
                same('what the page has saved itself is no news to it, and is not saved again',
                     await t.js("(async (row, text) => { dispatchEvent(new Event('pageshow')); await new Promise(f => setTimeout(f)); document.dispatchEvent(new Event('visibilitychange')); return [row.isConnected, localStorage.getItem('sudoku.v1') === text]; })(document.querySelector('.su-level'), localStorage.getItem('sudoku.v1'))"), [True, True])
                # A page that comes back out of the browser's history has not been told of what was done meanwhile.
                await t.ev(f"localStorage.setItem('sudoku.v1', JSON.stringify(Object.assign({KEPT}, {{ stats: {{ 2: {{ solved: 33 }} }} }}))); dispatchEvent(new PageTransitionEvent('pageshow', {{ persisted: true }})); 1")
                await t.when(f"{COUNTED}[0] === '33 lösta'", 'what was done meanwhile')
                await t.click('#su-helpbtn')
            told = [await t.ev(helps) for t in (a, b)]
            ok('no server: the help says where things are kept, and nothing of a family', 'sparas i den här webbläsaren' in told[0] and 'Familjen' not in told[0], told[0][-900:])
            ok('a server: it says of the family, too', 'sparas i den här webbläsaren' in told[1] and 'Under Inställningar › Familjen bjuder du in de andra' in told[1], told[1][-900:])
            for t in (a, b):
                await close(t)
                await settings(t)
            names = [await t.js(headings) for t in (a, b)]
            same('in the settings it stands before what is of this device and its files', [names[0], names[1][-4:]], [[n for n in names[1] if n != 'Familjen'], ['Familjen', *names[0][-3:]]])
            same('...and so do the names of the sections beside them', [await t.js(sections) for t in (a, b)], names)
            same('with a way in', [await a.section(), await b.section()], ['', (await b.section()) or 'nothing'])
            for t in (a, b):
                await t.click('#su-reset-all')
                same('the questions are as they were: to forget everything', await t.ev(QUESTION), 'Inställningar, spel, statistik och träning tas bort ur den här webbläsaren.')
                await answer(t, 'Nej')
                text = await save(t)
                await load(t, text)
                ok('to read a file', (await t.ev(QUESTION)).endswith('Det som den här webbläsaren har sparat av sidan ersätts av filens.'), await t.ev(QUESTION))
                await answer(t, 'Avbryt')
                await close(t)
                await put_away(t, 1)
                same('to put a game away', await t.ev(QUESTION), 'Ditt pussel: dess siffror, anteckningar och tid glöms.')
                await answer(t, 'Nej')
                await go_on(t)
                await fill(t, 1)
                await menu(t, 'restart')
                same('to begin a puzzle anew', await t.ev(QUESTION), 'Dina siffror, anteckningar och färger försvinner; tiden börjar om.')
                await answer(t, 'Nej')
                await home(t)
                await t.click('#su-tile-stats')
                await t.click('#su-stats-reset')
                same('and to begin the statistics anew', await t.ev(QUESTION), 'Lösta pussel, tider och svit glöms. Påbörjade spel finns kvar.')
                await answer(t, 'Ja')
                await home(t)
                same('which it does', await t.js(COUNTED), ['Inget löst än', 'Tre nya pussel varje dag'])
                same('nothing is waiting to be sent', await t.js("(g => [g.shares, g.timer, g.running])(KVOT_FAMILY.inspect().games.sudoku)"), [False, False, False])
                same('and nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('what is kept is what always was', sorted((await t.js(KEPT)).keys()),
                     ['asked', 'current', 'daily', 'dailyLate', 'draft', 'games', 'history', 'mine', 'savedAt', 'seen', 'settings', 'solved', 'stats', 'times', 'training'])
            await clean(a, b)

        @part
        async def together():
            """Kim has played on a tablet; a parent makes a family on a computer, and Kim goes on there."""
            a = await device(w=1200, h=900)
            link = await make(a, 'Pappa')
            b = await device(KIM, w=820, h=1180, touch=True)
            await join(b, link, new='Kim', plays='Kim')
            await a.now()
            await settings(a)
            same('it says who plays here', await a.section(), 'Delas med familjen. Här spelar Pappa. Familjen …')
            await close(a)
            same('and what Kim has done is not the parent\'s', [await a.js(COUNTED), await a.js(OFFERED)], [['Inget löst än', 'Tre nya pussel varje dag'], []])
            await turn(a, 'Kim')
            same('Kim sits down at the computer: the games and what has been solved are there', [await a.js(COUNTED), await a.js(OFFERED)],
                 [['3 lösta', '1 dag i rad'], ['Ditt pussel, 6 % klart', 'Ditt pussel, 12 % klart']])
            await a.shot('home.png')
            same('the habits go along, what goes with the screen does not', [await t.js('(s => [s.mistakes, s.coords])(SU.inspect().settings)') for t in (a, b)], [['show', False], ['show', True]])
            await other_game(a, 0)
            await fill(a, 2)
            await choose(a, 'mistakes', 'never')
            await choose(a, 'side', 'left')
            await go_on(b)
            await step(a, b)
            same('gone on with there, it is on the board of the tablet, too', [await b.js(DIGITS), await b.ev(TOAST)], [5, 'Fortsätter där du var.'])
            same('there is nothing to undo that was done on another device', await b.js(f'{GAME}.undo'), 0)
            same('and the choice is made there, too, but not on which side the keys stand', await b.js('(s => [s.mistakes, s.side])(SU.inspect().settings)'), ['never', 'right'])
            await fill(b, 1)
            await step(b, a)
            same('and the other way round', await a.js(DIGITS), 6)
            same('a computer that stands where it was still has its Undo to where they parted', await a.js(f'{GAME}.undo'), 0)
            at = await a.js(f'{KEPT}.games[{json.dumps(own(0))}].at')
            await a.hide()
            await a.hide(False)
            await a.later(3600)
            await step(a, b)
            same('a page that only lies open has not played', await b.js(f'{KEPT}.games[{json.dumps(own(0))}].at'), at)
            await finish(a)
            await card_home(a)
            await home(b)
            await step(a, b)
            same('solved on the one, it is counted on the other, and not offered any more', [await b.js(COUNTED), await b.js(OFFERED)], [['4 lösta', '1 dag i rad'], ['Ditt pussel, 12 % klart']])
            await b.click('#su-tile-train')
            await b.when(f'{VIEW} === "train"')
            same('what has been practised goes along', await a.js(f"[{KEPT}.training.hiddenSingle.done, {KEPT}.asked.nakedSingle]"), [4, 3])
            await b.shot('train.png')
            await clean(a, b)

        @part
        async def boards():
            """Two devices without contact: each goes on with the same puzzle, and each solves others."""
            a, b, _ = await pair()
            for t, last in ((a, False), (b, True)):
                await t.offline()
                if t is b:
                    await other_game(t, 0)
                else:
                    await go_on(t)
                await fill(t, 2, last)
            for t in (a, b):
                await t.offline(False)
                await step(t)
            said = [await b.ev(TOAST)]
            await fill(a, 1)                # before it has heard of the other one
            mine, theirs = [await t.js(f'{GAME}.values') for t in (a, b)]
            await step(a)
            same('it is said, on both, that there is another game of it', [await a.ev(TOAST), *said], [ALSO, ALSO])
            await step(b)
            same('each has the board it played on', [await t.js(f'{GAME}.values') for t in (a, b)], [mine, theirs])
            same('with what can be undone on it', [await t.js(f'{GAME}.undo') for t in (a, b)], [3, 2])
            await fill(b, 1, True)
            await step(b, a)
            same('and goes on with it without the other', [await t.js(DIGITS) for t in (a, b)], [6, 6])
            for t in (a, b):
                same('both are kept, on both, and nothing else of it', await t.js(GAMES), [6, 6, 6])
                await home(t)
                same('and both are offered', await t.js(OFFERED), ['Ditt pussel, 12 % klart'] * 3)
            await a.reload()
            await go_on(a)
            same('the one played here is still the one that is gone on with', await a.js(f'{GAME}.values'), mine)

            # The lists on the other one are drawn anew: the keyboard is still on what it was on.
            on = "(e => [e.className, (e.parentElement.querySelector('.su-going-open') || e).dataset.id])(document.activeElement)"
            its, away = await b.js(f'{GAME}.id'), f'.su-going-open[data-id="{own(1)}"] + .su-going-away'
            await b.ev(f'document.querySelector({json.dumps(away)}).focus(); 1')
            await fill(a, 1)
            await step(a, b)
            same('three with the same name: the keyboard is on the × of the same one', await b.js(on), ['su-iconbtn su-going-away', own(1)])
            await b.ev("document.querySelector('#su-continue button').focus(); 1")
            await home(a)
            await a.click(f'.su-going-open[data-id="{its}"]')
            await a.when(f'{VIEW} === "game"')
            await fill(a, 1)
            await step(a, b)
            same('and on the button to go on, though the game has got further', [(await b.js(OFFERED))[0], (await b.js(on))[0]], ['Ditt pussel, 14 % klart', 'su-continue'])
            await home(a)

            was = await counts(a)
            for t, n in ((a, 40), (b, 50)):
                await t.offline()
                await solve(t, n)
                await t.click('#su-tile-daily')
                await t.click(f'.su-daily-card[data-tier="{"easy" if t is a else "hard"}"]')
                await t.when(f"{VIEW} === 'game' && {GAME}.kind === 'daily'")
                await finish(t)
                await card_home(t)
                await home(t)
            for t in (a, b):
                await t.offline(False)
            await step(a, b, a, b)
            all_ = [await counts(t) for t in (a, b)]
            same('both have all of it', all_[0], all_[1])
            same('and nothing twice', [all_[0]['solved'], all_[0]['history'], sorted(all_[0]['days'][day()]), {'2:1', '2:2', '2:3', '2:40', '2:50'} - {*all_[0]['puzzles']}], [{'2': [6, 5], '4': [1, 1]}, was['history'] + 4, ['easy', 'hard'], set()])
            same('so it says at home', [await t.js(COUNTED) for t in (a, b)], [['7 lösta', '2 dagar i rad']] * 2)
            n = await house.puts(a)
            await step(a, b, a, b)
            same('then there is rest', await house.puts(a), n)
            await clean(a, b)

        @part
        async def elsewhere():
            """Solved on the one device while it is on the board of the other."""
            a, b, _ = await pair()
            await other_game(b, 0)
            await fill(b, 1)
            await step(b, a)
            await go_on(a)
            await finish(a)
            await card_home(a)
            await step(a, b)
            same('the board stays as it is, and it is said', [await b.js(f'[{DIGITS}, {GAME}.over, {GAME}.done]'), await b.ev(TOAST)], [[4, True, False], ELSEWHERE])
            await b.key('z', modifiers=2)
            same('it can be gone on with', await b.js(DIGITS), 3)
            await fill(b, 2)
            await b.hide()
            await b.hide(False)
            same('but is no game left half done', [await b.js(GAMES), await a.js(GAMES)], [[6], [6]])
            await finish(b)
            ok('at its end the card says why it is not counted', (await b.ev("document.getElementById('su-solved-what').textContent")).endswith(' ' + ELSEWHERE))
            await b.shot('solved-elsewhere.png')
            await step(b, a)
            same('and it is not', [await counts(t) for t in (a, b)], [{**(await counts(a)), 'solved': {'2': [4, 3]}, 'history': 4}] * 2)
            await card_home(b)
            same('nor is it offered', [await b.js(OFFERED), await b.js(COUNTED)], [['Ditt pussel, 12 % klart'], ['4 lösta', '1 dag i rad']])

            # The same puzzle from its start is another attempt.
            await b.ev('history.go(2); 1')      # forward to it, over the entry that the family's link has made
            await b.when(f'{VIEW} === "game"')
            await menu(b, 'restart')
            same('to begin it anew is asked for all devices', await b.ev(QUESTION), 'Dina siffror, anteckningar och färger försvinner; tiden börjar om.' + EVERYWHERE)
            await answer(b, 'Ja')
            await fill(b, 2)
            await step(b, a)
            same('begun anew it is a game like the others', await a.js(OFFERED), ['Ditt pussel, 4 % klart', 'Ditt pussel, 12 % klart'])
            await other_game(a, 0)
            await finish(a)
            await card_home(a)
            await home(b)
            await step(a, b)
            same('and is counted when it is solved', [await t.js(COUNTED) for t in (a, b)], [['5 lösta', '1 dag i rad']] * 2)
            same('and gone from the board where nobody looked at it', [await b.js(GAME), await b.js(OFFERED)], [None, ['Ditt pussel, 12 % klart']])

            # Begun anew on the one while the other holds a digit, and then puts in the last one.
            await library(a, 60)
            await fill(a, 1)
            await step(a, b)
            await library(b, 60)
            i = await b.ev('SU.test.fillButOne()')
            await step(b, a)
            same('a board that is looked at goes on as it was left on the other device', await a.js(f"{GAME}.values.split('.').length"), 2)
            await b.click('#su-board .su-cell[data-cell="0"]')
            await b.key('Escape')
            await b.click(f"#su-pad [data-d=\"{await b.ev(f'{GAME}.solution[{i}]')}\"]")
            await b.when('SU.inspect().lock > 0')
            await menu(a, 'restart')
            await answer(a, 'Ja')
            await fill(a, 3)
            await a.now()
            two = await b.beside()
            await two.now()
            await b.when(f"Object.values({KEPT}.games).some(g => g.n === 60 && {OWN}(g) === 3)", 'the other tab has taken it in')
            await b.click(f'#su-board .su-cell[data-cell="{i}"]')
            await b.when("document.getElementById('su-solved').open", 'the last digit is put in')
            await card_home(b)
            await step(b, a, b)
            same('the one is solved, and what was begun anew is not gone with it', [[await t.js(GAMES), (await counts(t))['solved']] for t in (a, b)], [[[3, 6], {'2': [6, 5]}]] * 2)
            await clean(a, b, two)

        @part
        async def away():
            """A game is put away on the one device."""
            a, b, _ = await pair()
            await other_game(b, 0)
            await home(b)
            await put_away(a, 1)
            same('the question says where it goes', await a.ev(QUESTION), 'Ditt pussel: dess siffror, anteckningar och tid glöms.' + EVERYWHERE)
            await answer(a, 'Lägg undan')
            await step(a, b)
            same('it is gone on the other, too', [await t.js(OFFERED) for t in (a, b)], [['Ditt pussel, 6 % klart']] * 2)
            await library(a, 15)
            await fill(a, 1)
            await home(a)
            await put_away(a, 0)
            await answer(a, 'Lägg undan')
            await step(a, b)
            same('also when it is the one on the board there, but nobody looks at it', [await b.js(GAME), len(await b.js(OFFERED))], [None, 1])
            await b.click('#su-continue button, .su-going-open')
            await b.when(f'{VIEW} === "game"')
            await library(a, 16)
            await fill(a, 1)
            await home(a)
            await a.click('.su-going-away')
            await answer(a, 'Lägg undan')
            await step(a, b)
            same('while somebody looks at it the board stays', [await b.js(DIGITS), await b.js(GAMES)], [1, [1]])
            await b.hide()
            await b.hide(False)
            same('and does not come back by itself', await b.js(f'Object.values({KEPT}.games).map(g => g.n)'), [16])
            await fill(b, 1)
            await b.hide()
            await b.hide(False)
            await step(b, a)
            same('but when it is gone on with', sorted(await a.js(f'Object.values({KEPT}.games).map(g => [g.n, {OWN}(g)])')), [[15, 2], [16, 1]])
            await clean(a, b)

        @part
        async def anew():
            """The statistics from the beginning; what is solved meanwhile is not lost."""
            a, b, _ = await pair()
            await b.offline()
            await a.click('#su-tile-stats')
            await a.click('#su-stats-reset')
            same('the question says where it goes', await a.ev(QUESTION), 'Lösta pussel, tider och svit glöms. Påbörjade spel finns kvar.' + EVERYWHERE)
            await answer(a, 'Ja')
            await home(a)
            await solve(b, 70)
            same('without contact the other one has gone on counting', (await b.js(COUNTED))[0], '4 lösta')
            await b.offline(False)
            await step(a, b, a)
            for t in (a, b):
                same('there is what has been solved since, and nothing else', await counts(t), {'solved': {'2': [1, 1]}, 'history': 1, 'days': {}, 'puzzles': ['2:70']})
                same('and the games left half done, and the training', [await t.js(GAMES), await t.js(f'{KEPT}.training.hiddenSingle.done')], [[3, 6], 4])
            await a.click('#su-tile-library')
            await a.click('#su-lib-levels [data-level="2"]')
            await a.when("!!document.querySelector('#su-lib-grid .is-solved')")
            same('so says the library', await a.js("[...document.querySelectorAll('#su-lib-grid .is-solved')].map(e => e.dataset.n)"), ['70'])
            await clean(a, b)

        @part
        async def file():
            """A file with progress, where there is a family."""
            a, b, _ = await pair(more=SAVED)
            old = await device({'stats': {'5': {'solved': 1, 'time': 900000, 'best': 900000, 'clean': 1}}, 'solved': {'5': 'AQ=='}, 'times': {'5:1': 900}, 'history': [solved(1, -9, 900, level=5)],
                                'daily': {day(-2): {'hard': 700}}, 'games': {own(2): begun(2, 4, -9)}}, SAVED, server=False)
            text, theirs = await save(a), await save(old)
            ok('whose it is is not in it', '"games"' in text and 'mark' not in json.loads(text)['store'], text[:200])
            await solve(a, 80)
            await step(a, b)
            await load(b, text)
            ok('the question says that the family loses nothing', (await b.ev(QUESTION)).endswith('ersätts av filens. Det som familjen har försvinner inte: de två läggs ihop.'), await b.ev(QUESTION))
            await answer(b, 'Läs in')
            await step(b, a, b)
            want = {'solved': {'2': [4, 3]}, 'history': 4, 'days': {day(-1): {'easy': 310}}, 'puzzles': ['2:1', '2:2', '2:3', '2:80']}
            for t in (a, b):
                same('an old file of one\'s own: nothing is gone, and nothing counted twice', [await counts(t), await t.js(GAMES)], [want, [3, 6]])
            await load(b, theirs)
            await answer(b, 'Läs in')
            await step(b, a, b)
            for t in (a, b):
                same('one from elsewhere: what is in it comes to all', [await counts(t), await t.js(GAMES)],
                     [{'solved': {'2': [4, 3], '5': [1, 1]}, 'history': 5, 'days': {day(-2): {'hard': 700}, day(-1): {'easy': 310}}, 'puzzles': [*want['puzzles'], '5:1']}, [3, 4, 6]])
            await clean(a, b, old)

        @part
        async def forget():
            """To forget everything is said of this browser, and is no word about what the family has."""
            a, b, _ = await pair()
            await other_game(b, 0)
            await fill(b, 1)
            await settings(b)
            await b.click('#su-reset-all')
            same('the question says so', await b.ev(QUESTION), 'Inställningar, spel, statistik och träning tas bort ur den här webbläsaren, och Sudoku delas inte längre från den. Familjens andra enheter behåller det de har.')
            await answer(b, 'Ja')
            await b.when(f'{VIEW} === "home"')
            await b.when("!document.querySelector('dialog[open]')")
            same('nothing is left here', [await b.js(OFFERED), await b.js(f'(s => [s.games, s.stats, s.history, s.training, s.mark])({KEPT})')], [[], [{}, {}, [], {}, None]])
            await b.reload()
            await choose(b, 'lang', 'sv')
            await settings(b)
            same('it is not shared from here', await b.section(), 'Sudoku delas inte från den här enheten. Familjen …')
            await close(b)
            await solve(b, 90)
            await step(b, a)
            same('the others have what they had', [(await counts(a))['history'], await a.js(COUNTED), sorted(await a.js(GAMES))[-1]], [3, ['3 lösta', '1 dag i rad'], 6])
            await settings(b)
            await b.click('[data-family] button')
            await b.view('family')
            await b.click('.kvf-dialog .kvf-tick')
            await b.shared('sudoku')
            await b.shut()
            await close(b)
            await step(a)
            for t in (a, b):
                same('shared again: what the family has comes back, and what has been done meanwhile goes to it', [await t.js(COUNTED), (await counts(t))['puzzles'], len(await t.js(GAMES))], [['4 lösta', '1 dag i rad'], ['2:1', '2:2', '2:3', '2:90'], 2])
            await clean(a, b)

        @part
        async def tabs():
            """Two tabs of one device, and another device: nothing is lost and nothing comes twice."""
            a, b, _ = await pair(more=HOLD)
            two = await a.beside()
            await go_on(a)
            await other_game(two, 1)
            for t in (a, two):
                await t.ev('hold(); 1')
                await fill(t, 1)
            for t, other in ((a, two), (two, a)):
                await t.ev('release(); 1')
                await told(t, other)
            same('two games at the same time: each has its digit', await a.js(GAMES), [4, 7])
            await home(two)
            await other_game(two, 0)
            same('the game of the one tab is gone on with in the other', await two.js(DIGITS), 4)
            for t, last in ((a, False), (two, True)):
                await t.ev('hold(); 1')
                await fill(t, 2, last)
            mine, theirs = [await t.js(f'{GAME}.values') for t in (a, two)]
            for t, other in ((a, two), (two, a)):
                await t.ev('release(); 1')
                await told(t, other)
            same('one game in both at the same time: each has the board it plays on', [await t.js(f'{GAME}.values') for t in (a, two)], [mine, theirs])
            await a.when(f'{TOAST} === {json.dumps(ALSO)}', 'it is said that there is another game of it')
            same('and both are kept', await a.js(GAMES), [6, 6, 7])
            for t, other in ((a, two), (two, a)):
                await fill(t, 1)
                await t.hide()
                await t.hide(False)
                await told(t, other)
            await step(a, b)
            same('and go on, each for itself, here and on the other device', [await t.js(GAMES) for t in (a, two, b)], [[7, 7, 7]] * 3)

            await home(two)
            await solve(b, 25)
            await step(b, a)
            await two.when(f"{COUNTED}[0] === '4 lösta'", 'what comes from another device is in all the tabs')
            await a.key('z', modifiers=2)
            await a.hide()
            await a.hide(False)
            await step(a, b)
            same('and stays when this one goes on', [(await counts(t))['history'] for t in (a, two, b)], [4, 4, 4])

            # It is asked about in the one tab, and gone on with in the other.
            await home(a)
            await other_game(two, 1)
            await put_away(a, 1)
            await fill(two, 1)
            await two.hide()
            await told(two, a)
            await answer(a, 'Lägg undan')
            same('a game that is played in the one tab while the other asks whether it is to go stays', await a.js(f'{OWN}({KEPT}.games[{json.dumps(own(1))}])'), 8)
            await put_away(a, 1)
            await answer(a, 'Lägg undan')
            await told(a, two)
            await two.hide(False)
            await two.hide()
            same('put away in the one it is not kept by the other, which has it on its board', [await two.js(DIGITS), await two.js(f'{own(1)!r} in {KEPT}.games')], [8, False])
            await two.hide(False)
            await home(two)
            same('where it is not offered any more', len(await two.js(OFFERED)), 2)

            # The one tab hears that the board of the other has been put beside one from another device, before the last digit on it is kept.
            await step(a, b)
            await first_game(two)
            await b.click(f'[data-id="{await two.ev(f"{GAME}.id")}"]')
            await b.when(f'{VIEW} === "game"')
            await two.offline()
            await fill(two, 1)
            await two.hide()
            await two.hide(False)
            await fill(b, 1, True)
            await b.now()
            await two.ev('hold(); 1')
            await fill(two, 1)
            await a.now()
            await told(a, two)
            await two.ev('release(); 1')
            await two.offline(False)
            await step(a, b)
            kept = f'Object.values({KEPT}.games).map(g => g.values).sort()'
            same('the digit goes where its board is now, and nothing is left behind it', [len(await a.js(kept)), await two.ev(f'{kept}.includes({GAME}.values)'), await b.js(kept) == await a.js(kept)], [3, True, True])
            await home(two)

            # Everything is forgotten in the one tab, with a game on the board of the other.
            await first_game(two)
            await fill(two, 1)
            await settings(a)
            await a.click('#su-reset-all')
            await answer(a, 'Ja')
            await a.when("!document.querySelector('dialog[open]')")
            await told(a, two)
            await two.hide()
            await two.hide(False)
            same('to forget everything is to forget it in all the tabs', await two.js(f'(s => [s.games, s.stats, s.history])({KEPT})'), [{}, {}, []])
            await clean(a, two, b)

        @part
        async def unheard():
            """Two tabs that keep something at the same time: what is done in the one comes out as if there were no other, and of the other's nothing goes."""
            kept = {**KIM, 'training': {**KIM['training'], 'annan': {'done': 0}}, 'games': {**KIM['games'], 'own:annan': {**begun(3, 5, -4), 'id': 'own:annan', 'mistakes': 0}}}
            a, b = await device(kept, OTHER, server=False), await device(kept, server=False)
            for t in (a, b):
                await t.ev('if (window.other) other.on = true; 1')
                for key, value in (('mistakes', 'never'), ('hintStyle', 'all'), ('side', 'left'), ('mistakes', 'clash')):
                    await choose(t, key, value)
                await settings(t)
                for key in ('peers', 'shade', 'timer'):
                    await t.click(f'#su-settings .su-check:has([data-set="{key}"])')
                await close(t)
                # a game with a little of everything in it
                await go_on(t)
                await fill(t, 2)
                await t.click('#su-notes')
                for d in '12':
                    await t.click(f'#su-pad [data-d="{d}"]')
                await t.click('#su-board .su-cell[data-cell="80"]')
                await t.click('#su-notes')
                await menu(t, 'save')
                await fill(t, 2)
                await t.key('z', modifiers=2)
                await t.click('#su-redo')
                await menu(t, 'back')
                await menu(t, 'check')
                await t.click('#su-fillnotes')
                await t.click('#su-hintbtn')
                await t.click('#su-hint-apply')
                await t.click('#su-colour')
                await t.click('#su-swatches .su-swatch[data-k="2"]')
                await t.click('#su-board .su-cell[data-cell="40"]')
                await t.click('#su-swatches .su-swatch[data-k="2"]')
                await t.click('#su-colour')
                await t.click('#su-analysis')
                await t.click('#su-analysis-close')
                await menu(t, 'restart')
                await answer(t, 'Ja')
                await fill(t, 4)
                await home(t)
                await put_away(t, 1)
                await answer(t, 'Lägg undan')
                # solved, the next one, and one of the day's
                await library(t, 15)
                await finish(t)
                await t.click('#su-solved-next')
                await t.when(f'!!{GAME} && {GAME}.n === 16')
                await fill(t, 1)
                await home(t)
                await t.click('#su-tile-daily')
                await t.click('.su-daily-card[data-tier="easy"]')
                await t.when(f"{VIEW} === 'game' && {GAME}.kind === 'daily'")
                await finish(t)
                await card_home(t)
                await home(t)
                await library(t, 17, 4)
                await menu(t, 'singles')
                await menu(t, 'solve')
                await answer(t, 'Ja')
                await t.when("document.getElementById('su-solved').open")
                await card_home(t)
                # a lesson
                await practise(t)
                await t.click('#su-practice-next')
                await t.when('SU.inspect().practice && !SU.inspect().practice.solved')
                await home(t)
                await t.click('#su-tile-train')
                await t.click('.su-lessoncard[data-lesson="xWing"]')
                await t.click('#su-lesson-play')
                await t.when(f"{VIEW} === 'game' && !!{GAME} && {GAME}.id !== {json.dumps(own(0))}")
                await fill(t, 1)
                await home(t)
                # one typed in, and one that is being typed in
                await t.click('#su-tile-create')
                for d in puzzle(4)[0]:
                    await t.key(d if d != '0' else ' ')
                await t.click('#su-create-play')
                await t.when(f"{VIEW} === 'game' && {GAME}.id === {json.dumps(own(4))}")
                await fill(t, 1)
                await home(t)
                await t.click('#su-tile-create')
                await t.key('7')
                await t.when("SU.inspect().create.values.startsWith('7')")
                await t.hide()
                await t.hide(False)
                await home(t)
                await t.ev('if (window.other) other.on = false; 1')

            async def there(t):
                """All that is kept but the times; and what the other tab has done."""
                s = await t.js(KEPT)
                theirs = [s['training']['annan'].pop('done'), s['games'].pop('own:annan')['mistakes']]
                s.pop('savedAt')
                s['times'] = sorted(s['times'])
                s['stats'] = {lv: [x['solved'], x['clean']] for lv, x in s['stats'].items()}
                for d in ('daily', 'dailyLate'):
                    s[d] = {k: sorted(x) for k, x in s[d].items()}
                for x in [*s['games'].values(), *s['history'], *s['mine'].values()]:
                    for k in ('at', 'started', 'elapsed', 'secs'):
                        x.pop(k, None)
                    if 'pace' in x:
                        x['pace'] = x['pace'][1::2]      # (the digits, without the second each came at)
                return theirs, s
            (theirs, mine), (_, alone) = await there(a), await there(b)
            saves = await a.js('other.saves')
            same('all that the other tab has done is there', theirs, [saves, saves])
            ok('and that is a good deal', saves > 300, saves)
            for what in alone:
                same(f'{what}: as if there were no other tab', mine[what], alone[what])
            same('it is a good deal, too', [alone['stats'], len(alone['history']), len(alone['games']), alone['draft'][0], sorted(alone['training'])], [{'2': [5, 4]}, 5, 4, '7', ['annan', 'hiddenSingle', 'xWing']])

            # The family link looks and writes, too.
            d = await device(kept, OTHER)
            await d.ev('other.on = true; 1')
            await make(d, 'Kim', plays='Kim')
            await go_on(d)
            await fill(d, 2)
            await d.now()
            await d.ev('other.on = false; 1')
            await d.now()
            saves = await d.js('other.saves')
            same('nor does the family link undo what another tab has just done', (await there(d))[0], [saves, saves])
            ok('and that is a good deal, too', saves > 30, saves)
            await clean(a, b, d)

        @part
        async def hands():
            """Whatever somebody is in the middle of stays as it is; then what is new comes."""
            a, b, _ = await pair()
            chosen = 'SU.inspect().settings.mistakes'

            async def another(there=b):
                """Something is chosen on the other device, and is heard of there; what it was, and what it is."""
                was = await b.js(chosen)
                more = {'show': 'clash', 'clash': 'never', 'never': 'show'}[was]
                await choose(a, 'mistakes', more)
                await step(a, there)
                return was, more

            async def waits(what, done):
                was, more = await another()
                same(f'{what}: nothing is changed', await b.js(chosen), was)
                await done()
                await b.now()
                same(f'{what}, and then: it comes', await b.js(chosen), more)

            async def takes_a_digit():
                if await b.ev('SU.inspect().sel >= 0'):
                    await b.key('Escape')
                await b.click('#su-pad [data-d="4"]')
                await b.when('SU.inspect().lock === 4')
            x, y = await b.spot('.su-h2')

            async def finger(what):
                await b.call('Input.dispatchMouseEvent', {'type': what, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await finger('mousePressed')
            await waits('a finger on the page', lambda: finger('mouseReleased'))
            two = await b.beside()
            x, y = await b.spot(f'.su-going-open[data-id="{own(0)}"]')
            await finger('mousePressed')
            await another(two)
            await told(two, b)
            await finger('mouseReleased')
            await b.when(f'{VIEW} === "game"', 'what a finger is on is pressed, also when another tab takes something in meanwhile')
            await clean(two)
            await two.close()
            await b.click('#su-menubtn, #su-menubtn2')
            await waits('the menu', lambda: b.key('Escape'))
            await takes_a_digit()
            await waits('a digit in the hand', lambda: b.click('#su-pad [data-d="4"]'))
            await b.click('#su-colour')
            await b.click('#su-swatches [data-k="2"]')
            await b.when('SU.inspect().brush === 2')

            async def laid_down():
                await b.click('#su-swatches [data-k="2"]')
                await b.click('#su-colour')
            await waits('a colour in the hand', laid_down)
            for i in (2, 3):
                x, y = await b.spot(f'#su-board .su-cell[data-cell="{i}"]')
                for what in ('mousePressed', 'mouseReleased'):
                    await b.call('Input.dispatchMouseEvent', {'type': what, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'modifiers': 4})     # with ⌘: Ctrl is the other button on a Mac
            await b.when('SU.inspect().picks.length === 2')
            await waits('several cells picked', lambda: b.key('Escape'))
            await b.click('#su-hintbtn')
            await waits('a hint', lambda: b.click('#su-hint-close'))
            await b.click('#su-analysis')
            await waits('the solution path', lambda: b.click('#su-analysis-close'))
            await menu(b, 'restart')
            await waits('a question', lambda: answer(b, 'Nej'))
            await menu(b, 'help')
            await waits('the help', lambda: close(b))

            # The same game is on both boards, and it is gone on with on the other one.
            await other_game(a, 0) if await a.ev(f"!!document.querySelector('.su-going-open[data-id=\"{own(0)}\"]')") else await go_on(a)
            await takes_a_digit()
            await fill(a, 2)
            await step(a, b)
            same('a board does not change under a digit in the hand', await b.js(f'[{DIGITS}, SU.inspect().lock]'), [3, 4])
            await settings(b)
            await b.now()
            same('nobody\'s hands are on it under the settings: it goes on, and the digit is still held', await b.js(f'[{DIGITS}, SU.inspect().lock]'), [5, 4])
            await close(b)
            await fill(a, 1)
            await step(a, b)
            same('held again', await b.js(DIGITS), 5)
            await b.later(121)
            await b.now()
            same('a page that nobody has touched for two minutes holds nothing up', await b.js(f'[{DIGITS}, SU.inspect().lock]'), [6, 4])
            await b.click('#su-pad [data-d="4"]')
            await b.click('#su-hintbtn')
            await b.click('#su-hint-more')
            held = await b.js('[SU.inspect().hint, SU.inspect().game.undo]')
            await b.later(-7200)        # its clock is put right
            _, more = await another()
            same('and what is open over the board stays when it is the same board', [await b.js(chosen), await b.js('[SU.inspect().hint, SU.inspect().game.undo]')], [more, held])
            await b.click('#su-hint-close')

            # Another tab of the same device is in nobody's hands, and takes in what this one waits with.
            two = await b.beside()
            await takes_a_digit()
            await fill(a, 1)
            await step(a, two)
            await told(two, b)
            same('nor does a board change under a digit in the hand when another tab takes it in', [await two.js(f'Math.max(...{GAMES})'), await b.js(DIGITS)], [7, 6])
            await b.click('#su-pad [data-d="4"]')
            await b.when(f'{DIGITS} === 7', 'but when the digit has been let go')
            await clean(two)
            await two.close()

            # Not on a board.
            await home(b)
            await practice(b)
            await waits('a practice', lambda: b.click('#su-practice-show'))
            await home(b)
            await b.click('#su-tile-create')
            await b.key('5')
            await waits('a puzzle that is being typed in', lambda: b.click('#su-create-clear'))
            await home(b)
            await b.click('#su-tile-import')
            await b.ev(f"SU.test.review('{P1}')")
            await waits('a picture that has been read', lambda: b.click('#su-review-again'))
            await clean(a, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again."""
            a, b, _ = await pair(h=620)
            cell = "document.querySelector('#su-lib-grid [data-n=\"90\"]')"
            await b.click('#su-tile-library')
            await b.click('#su-lib-levels [data-level="2"]')
            await b.when(f"!!{cell} && !!document.querySelector('#su-lib-grid .is-solved')")
            await b.ev(f"{cell}.scrollIntoView({{ block: 'center' }}); {cell}.focus({{ preventScroll: true }}); 1")
            at = await b.js(f'{cell}.getBoundingClientRect().top')
            ok('it is far down', await b.js("document.getElementById('su-library').scrollTop") > 200)
            await b.hide()
            await a.later(31)       # nothing has been shared for a while
            await solve(a, 90)
            await a.shared('sudoku')
            await b.later(11)
            await b.hide(False)
            await b.when(f"{cell}.classList.contains('is-solved')", 'the puzzle that was solved is marked')
            same('what is looked at stays where it was, and so does the keyboard', [abs(await b.js(f'{cell}.getBoundingClientRect().top') - at) < 2, await b.js(f'document.activeElement === {cell}')], [True, True])

            # The settings are open, further down.
            await home(b)
            await settings(b)
            there = "document.querySelector('#su-settings [data-set=\"newFrom\"][data-value=\"any\"]')"
            await b.ev(f"{there}.scrollIntoView({{ block: 'center' }}); {there}.focus({{ preventScroll: true }}); 1")
            at = await b.js(f'{there}.getBoundingClientRect().top')
            same('it is not chosen', await b.js(f'{there}.getAttribute("aria-checked")'), 'false')
            await choose(a, 'newFrom', 'any')
            await step(a, b)
            same('the settings show what is chosen on the other device', await b.js(f'{there}.getAttribute("aria-checked")'), 'true')
            same('where they were, with the keyboard where it was', [abs(await b.js(f'{there}.getBoundingClientRect().top') - at) < 2, await b.js(f'document.activeElement === {there}')], [True, True])
            await close(b)

            # The page lies behind another tab, which hears of it first.
            two = await b.beside()
            await other_game(b, 0)
            await b.hide()
            await other_game(a, 0)
            await finish(a)
            await a.now()
            await two.now()
            await b.when(f'{GAME}.over', 'the tab behind has been told')
            same('nothing is said while nobody can read it', await b.ev(TOAST), '')
            await b.hide(False)
            same('but when the page is looked at', await b.ev(TOAST), ELSEWHERE)
            await clean(a, b, two)

            # What is only this device's own is no news to the others: what is has to wait when much has been sent.
            await card_home(a)
            await a.ev("window.told = 0; (f => { KVOT_FAMILY.changed = id => { told += 1; return f(id); }; })(KVOT_FAMILY.changed); 1")
            await choose(a, 'side', 'left')
            await a.click('#su-tile-create')
            for d in '123':
                await a.key(d)
            await a.when(f"{KEPT}.draft.startsWith('123')")
            same('the others are not told of a puzzle that is being typed in, or of the side the keys are on', await a.js('told'), 0)
            await home(a)
            await choose(a, 'mistakes', 'never')
            ok('but of a habit', await a.js('told') > 0)

            # The page has been in sight all the time, but in nobody's hands.
            a, b, _ = await pair(more=STILL)
            await go_on(a)
            await other_game(b, 0)
            for t in (a, b):
                await t.now()
                await t.shared('sudoku')
                await t.later(3600)
            await fill(a, 2)
            await a.now()
            await b.click('#su-board .su-cell[data-cell="80"]')
            await b.when(f'{DIGITS} === 5', 'the first touch in an hour brings what has been done elsewhere')
            await fill(b, 1)
            await step(b, a)
            same('and it is one game that is gone on with', [await t.js(GAMES) for t in (a, b)], [[6, 6]] * 2)
            await clean(a, b)

        @part
        async def person():
            """Somebody else plays here now, and then Kim again."""
            a = await device(KIM)
            await make(a, 'Kim', plays='Kim')
            await go_on(a)
            await fill(a, 1)
            await a.click('#su-hintbtn')
            await turn(a, 'Bo', first=True)
            same('Bo begins from the beginning', [await a.js(VIEW), await a.js(COUNTED), await a.js(OFFERED), await a.js(f'{KEPT}.training')], ['home', ['Inget löst än', 'Tre nya pussel varje dag'], [], {}])
            same('with what goes with the screen as the device has it', await a.js('(s => [s.mistakes, s.coords, s.lang])(SU.inspect().settings)'), ['clash', True, 'sv'])
            await solve(a, 15)
            await library(a, 16)
            await fill(a, 2)
            await turn(a, 'Kim')
            same('Kim has what was Kim\'s', [await a.js(COUNTED), await a.js(OFFERED), await a.js(f'{KEPT}.training.hiddenSingle.done'), await a.js('SU.inspect().settings.mistakes')],
                 [['3 lösta', '1 dag i rad'], ['Ditt pussel, 8 % klart', 'Ditt pussel, 12 % klart'], 4, 'show'])
            await turn(a, 'Bo')
            same('and Bo what is Bo\'s', [await a.js(COUNTED), await a.js(OFFERED)], [['1 löst', 'Tre nya pussel varje dag'], ['Lätt nr 16, 4 % klart']])
            await a.ev('history.forward(); 1')
            await a.when(f'{VIEW} === "game"')
            same('a board that the browser goes back to is Bo\'s own', await a.js(f'[{GAME}.n, {DIGITS}]'), [16, 2])
            await turn(a, 'Kim')
            await clean(a)

        @part
        async def turned():
            """One tab says that somebody else plays here, and another is in the middle of something: nothing of it is counted as theirs."""
            a = await device(KIM, SAVED)
            await make(a, 'Kim', plays='Kim')
            two = await a.beside()
            everything = f'SU_FAMILY.out(SU_RECORD.sound({KEPT}))'
            await go_on(a)
            await fill(a, 1)
            await a.click('#su-hintbtn')
            await turn(two, 'Bo', first=True)
            await a.when(f"{VIEW} === 'home'", 'the game is left when somebody else plays here')
            same('which is said, and nothing of it is left', [await a.ev(TOAST), await a.js(GAME), await a.js(OFFERED)], ['Nu spelar någon annan här.', None, []])
            await solve(a, 15)
            await library(a, 16)
            await fill(a, 2)
            await settings(a)
            await turn(two, 'Kim')
            await a.when(f"{VIEW} === 'home'")
            same('Kim has what was Kim\'s, with the last digit', [await a.js(COUNTED), await a.js(GAMES)], [['3 lösta', '1 dag i rad'], [4, 6]])
            await close(a)
            await turn(two, 'Bo')
            bo = await two.js(everything)
            same('and Bo what is Bo\'s', [len(bo['done']['history']), await two.js(GAMES)], [1, [2]])
            await turn(two, 'Kim')
            text = await save(two)

            # A tab that has slept meanwhile, and in which something is pressed before it has been told: what is done is nobody's, and the tab sees it then.
            async def slept(what, begin, end, stays=False):
                t = await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP))
                await begin(t)
                await t.hide()
                await t.hide(False)
                await t.offline()
                await told(t, two)
                hers = await two.js(everything)
                await t.ev('sleep(); 1')
                await turn(two, 'Bo')
                await told(two, t)
                await end(t)
                await t.when(f"(s => s.view === 'home' && !s.game)(SU.inspect()) && {OFFERED}[0] === 'Lätt nr 16, 4 % klart'", f'{what}: the tab shows what is Bo\'s')
                same(f'{what}: and has let go of what it had open', await t.js("[...document.querySelectorAll('dialog[open]')].map(d => d.id)"), ['su-settings'] if stays else [])
                await t.hide()
                await told(t, two)
                same(f'{what}: nothing of it is with what is Bo\'s', await two.js(everything), bo)
                await turn(two, 'Kim')
                same(f'{what}: and Kim has all that was Kim\'s', await two.js(everything), hers)
                await clean(t)
                await t.close()

            async def picked(t):
                await first_game(t)
                i = await t.js(f"{GAME}.values.indexOf('.')")
                await t.click(f'#su-board .su-cell[data-cell="{i}"]')

            async def placed(t):
                await first_game(t)
                await fill(t, 1)

            async def last(t):
                await library(t, 33)
                i = await t.ev('SU.test.fillButOne()')
                await t.click(f'#su-board .su-cell[data-cell="{i}"]')
                t.last = await t.ev(f'{GAME}.solution[{i}]')

            async def over(t):
                await library(t, 34)
                await finish(t)

            async def asked(t, what):
                await first_game(t)
                await menu(t, what)
                await t.when("document.getElementById('su-ask').open")

            async def opened(t):
                await first_game(t)
                await t.click('#su-menubtn, #su-menubtn2')

            async def statistics(t):
                await t.click('#su-tile-stats')
                await t.click('#su-stats-reset')

            async def forgets(t):
                await settings(t)
                await t.click('#su-reset-all')

            async def practises(t):
                await practise(t, check=False)

            async def typed(t):
                await t.click('#su-tile-create')
                for d in puzzle(5)[0]:
                    await t.key(d if d != '0' else ' ')
                await t.when("!document.getElementById('su-create-play').disabled")

            async def nothing(t):
                pass

            async def linked(t):
                """A game that is under way comes by a link, further on."""
                await library(t, 70)
                await fill(t, 1)
                await t.hide()
                await t.hide(False)
                at = await t.js("(async g => { const values = [...g.values], i = values.lastIndexOf('.'); values[i] = g.solution[i]; return SU_RECORD.packPosition({ level: 2, n: 70, secs: 600, givens: [...g.givens].map(Number).map(d => d || 0), values: values.map(Number).map(d => d || 0) }); })(SU.inspect().game)")
                await t.go(f'#g={at}')
                await t.when("document.getElementById('su-ask').open")

            # What lies open in a tab that is awake goes by itself: nothing is pressed there.
            for what, begin in (('a question', lambda t: asked(t, 'restart')), ('the card of a solved puzzle', over)):
                await begin(a)
                await turn(two, 'Bo')
                await a.when(f"{VIEW} === 'home'", f'{what}: the tab is told')
                same(f'{what} that lies open goes when somebody else plays here', await a.js("[...document.querySelectorAll('dialog[open]')].map(d => d.id)"), [])
                await turn(two, 'Kim')
                await told(two, a)

            await slept('a digit', picked, lambda t: t.key('7'))
            await slept('Undo', placed, lambda t: t.key('z', modifiers=2))
            await slept('a hint', picked, lambda t: t.click('#su-hintbtn'))
            await slept('the last digit', last, lambda t: t.key(t.last))
            await slept('the next puzzle after a solved one', over, lambda t: t.click('#su-solved-next'))
            await slept('a new start', lambda t: asked(t, 'restart'), lambda t: t.click('#su-ask-foot button', 'Ja'))
            await slept('the solution', lambda t: asked(t, 'solve'), lambda t: t.click('#su-ask-foot button', 'Ja'))
            await slept('a save point', opened, lambda t: t.click('#su-menu [data-act="save"]'))
            await slept('a game put away', lambda t: put_away(t, 1), lambda t: t.click('#su-ask-foot button', 'Lägg undan'))
            await slept('the game that is offered', nothing, lambda t: t.click('#su-continue button, .su-going-open'))
            await slept('a new game', nothing, lambda t: t.click('.su-level[data-level="2"]'))
            await slept('the statistics begun anew', statistics, lambda t: t.click('#su-ask-foot button', 'Ja'))
            await slept('everything forgotten', forgets, lambda t: t.click('#su-ask-foot button', 'Ja'), stays=True)
            await slept('a file', lambda t: load(t, text), lambda t: t.click('#su-ask-foot button', 'Läs in'), stays=True)
            await slept('what a link brings', linked, lambda t: t.click('#su-ask-foot button', 'Det i länken'))
            await slept('a habit', settings, lambda t: t.click('#su-settings [data-set="mistakes"][data-value="never"]'), stays=True)
            await slept('a practice', practises, lambda t: t.click('#su-practice-check'))
            await slept('a puzzle typed in', typed, lambda t: t.click('#su-create-play'))
            # Told twice before it has come to it: that Bo is the one, and at once that Bo has done something.
            await slept('two things at a time', picked, lambda t: t.ev("""(() => {
              wake();
              const k = 'sudoku.v1';
              for (const more of ['', ' ']) { localStorage.setItem(k, localStorage.getItem(k) + more); dispatchEvent(new Event('storage')); }
              return 1;
            })()"""))

            # But what goes with the screen is the device's.
            t = await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP))
            await settings(t)
            await t.offline()
            await t.ev('sleep(); 1')
            await turn(two, 'Bo')
            await told(two, t)
            await t.click('#su-settings [data-set="side"][data-value="left"]')
            await t.when(f"{OFFERED}[0] === 'Lätt nr 16, 4 % klart'")
            await told(t, two)
            same('on which side the keys stand is as it is chosen, whoever plays', await two.js(f'[{KEPT}.settings.side, {KEPT}.history.length]'), ['left', 1])
            await turn(two, 'Kim')
            same('for Kim, too', await two.js(f'{KEPT}.settings.side'), 'left')

            # Also when the page hears of it while the button is down; but what is somebody's own is not chosen for somebody else.
            async def held(sel, who, there):
                await t.when(f'!({there})', 'the tab shows who played until now')
                await t.ev('sleep(); 1')
                await turn(two, who)
                await told(two, t)
                x, y = await t.spot(f'#su-settings {sel}')
                await asyncio.sleep(t.how['calm'])
                await t.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
                await t.ev("dispatchEvent(new Event('storage')); 1")
                await t.when(there, 'the tab shows who plays now')
                await asyncio.sleep(0.3)
                await t.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
                await asyncio.sleep(0.3)
                await told(t, two)
            bos = f"{OFFERED}[0] === 'Lätt nr 16, 4 % klart'"
            rule = await two.js(f'{KEPT}.settings.mistakes')
            await held('[data-set="side"][data-value="right"]', 'Bo', bos)
            same('it is chosen also when the page hears of somebody else while it is pressed', await two.js(f'{KEPT}.settings.side'), 'right')
            same('and the settings show it', await t.js("[...document.querySelectorAll('#su-settings [data-set=\"side\"]')].map(b => b.getAttribute('aria-checked'))"), ['true', 'false'])
            other = 'never' if rule != 'never' else 'clash'
            await held(f'[data-set="mistakes"][data-value="{other}"]', 'Kim', f'!({bos})')
            same('but a habit that is pressed just then is not chosen for who plays now', await two.js(f'{KEPT}.settings.mistakes'), rule)
            await clean(a, two, t)

        @part
        async def unmarked():
            """Tabs from before there was a family, which hear of it only when more has been done in another one."""
            a = await device(KIM)

            async def asleep(t):
                await go_on(t)
                i = await t.js(f"{GAME}.values.indexOf('.')")
                await t.click(f'#su-board .su-cell[data-cell="{i}"]')
                t.next = i, await t.ev(f'{GAME}.solution[{i}]')
                await t.hide()
                await t.hide(False)
                await t.offline()
                await t.ev('sleep(); 1')
            one, two = [await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP)) for _ in range(2)]
            await asleep(one)
            await asleep(two)
            await make(a, 'Kim', plays='Kim')
            await solve(a, 15)
            await told(a, one)
            await one.key(one.next[1])
            await one.when(f'{GAME}.values[{one.next[0]}] === {one.next[1]!r}')
            await one.hide()
            await told(one, a)
            same('the same player goes on in one of them: with what has been done since', [await one.ev(TOAST), await a.js(COUNTED), await a.js(GAMES)], ['', ['4 lösta', '1 dag i rad'], [4, 6]])
            await turn(a, 'Bo', first=True)
            await told(a, two)
            await two.key(two.next[1])
            await two.when(f"{VIEW} === 'home'", 'the other one hears that there is a family, and at once that somebody else plays')
            await two.hide()
            await told(two, a)
            same('what is pressed there is not done to what is Bo\'s', [await a.js(GAMES), await a.js(COUNTED)], [[], ['Inget löst än', 'Tre nya pussel varje dag']])
            await turn(a, 'Kim')
            same('and Kim has what was Kim\'s', [await a.js(COUNTED), await a.js(GAMES)], [['4 lösta', '1 dag i rad'], [4, 6]])
            await clean(a, one, two)

        @part
        async def address():
            """The family's link, opened in a page that is open already or as its address."""
            a = await device()
            link = await make(a, 'Pappa')
            at = '#' + link.split('#')[1]
            b = await device(KIM)
            await other_game(b, 1)
            await settings(b)
            await b.go(at)
            await b.view('invited')
            shown = "[SU.inspect().view, SU.inspect().game && SU.inspect().game.id, location.hash, [...document.querySelectorAll('dialog[open]')].map(d => d.className)]"
            same('it is asked about over the game, and is not left in the address', await b.js(shown), ['game', own(1), '', ['kvf-dialog']])
            await b.press('Inte nu')
            await b.when("!document.querySelector('dialog[open]')")
            await fill(b, 1)
            for _ in range(3):
                if await b.ev(VIEW) == 'home':
                    break
                await b.ev('history.back(); 1')
                await b.when(f"!SU.inspect().going && !document.querySelector('.su-dialog[open]')")
                await b.when('new Promise(f => requestAnimationFrame(() => setTimeout(() => f(true), 50)))')
            same('Back goes from the game home, and asks nothing', await b.js(shown), ['home', own(1), '', []])
            await library(b, 15)
            same('a puzzle\'s link is still a puzzle\'s', await b.js(f'[{GAME}.n, location.hash]'), [15, ''])
            d = await house.device(PAGE, at, before=has(KIM), calm=.45)
            await d.view('invited')
            same('as the address of a page that is opened it is asked about, too', await d.js(shown), ['home', own(0), '', ['kvf-dialog']])
            await d.press('Gå med')
            await d.view('who')
            await d.press('Pappa')
            await d.view('plays')
            await d.press('Pappa')
            await d.view('family')
            await d.shared('sudoku')
            await d.shut()
            await a.now()
            same('and what has been done here goes along', await a.js(COUNTED), ['3 lösta', '1 dag i rad'])
            await clean(a, b, d)

        @part
        async def offline():
            """No connection, in a family: the page comes up from its own copy and is played in, and what is done goes when there is one."""
            if not house.chrome:
                return      # Safari's stand-in has no service worker
            async with House() as other:
                a, b, _ = await pair(at=other)
                await a.when('!!navigator.serviceWorker.controller', 'the page is in the hands of its worker')
                await a.ev('SU.test.warm()')
                other.pages.shutdown()
                other.pages.server_close()
                other.test(down=True)
                await a.reload()
                same('it comes up as it was', [await a.js(COUNTED), len(await a.js(OFFERED))], [['3 lösta', '1 dag i rad'], 2])
                await go_on(a)
                await fill(a, 2)
                await a.now()
                await settings(a)
                same('it is said that there is no contact', await a.section(), 'Delas med familjen. Här spelar Kim. Ingen kontakt just nu. Det som är nytt delas så snart det går. Familjen …')
                await close(a)
                await finish(a)
                await card_home(a)
                same('a game is played to its end', await a.js(COUNTED), ['4 lösta', '1 dag i rad'])
                other.test(down=False)
                await a.ev("dispatchEvent(new Event('online')); 1")
                await a.shared('sudoku')
                await b.now()
                same('and then it is on the other device', [await b.js(COUNTED), len(await b.js(OFFERED))], [['4 lösta', '1 dag i rad'], 1])
                await clean(a, b)

        @part
        async def earlier():
            """What was there yesterday and has gone since is brought back, and what has been done since stays."""
            async with House() as other:
                a, b, _ = await pair(at=other)
                await solve(a, 44)
                await step(a, b)
                other.test(skew=86400000)
                await put_away(a, 1)
                await answer(a, 'Lägg undan')
                await a.click('#su-tile-stats')
                await a.click('#su-stats-reset')
                await answer(a, 'Ja')
                await home(a)
                await solve(a, 45)
                await step(a, b)
                same('a game and the statistics are gone', [await b.js(COUNTED), await b.js(GAMES)], [['1 löst', 'Tre nya pussel varje dag'], [3]])
                await settings(a)
                await a.click('[data-family] button')
                await a.press('Hämta tillbaka något …')
                await a.when("document.querySelectorAll('.kvf-person').length === 2")
                await a.click('.kvf-person', index=1)   # yesterday: today has the statistics, but not the game that was gone already
                await a.when("document.querySelector('.kvf-note').textContent.includes('är tillbaka')")
                await a.shared('sudoku')
                await a.shut()
                await close(a)
                await b.now()
                for t in (a, b):
                    same('they are back, with what has been solved since', [await t.js(COUNTED), await t.js(GAMES), {'2:1', '2:2', '2:3', '2:44', '2:45'} - {*(await counts(t))['puzzles']}], [['5 lösta', '1 dag i rad'], [3, 6], set()])
                await clean(a, b)

        @part
        async def readable():
            """The section and the dialog in light and dark, and on small windows."""
            a = await device(KIM, w=1100, h=900)
            await a.ev("document.head.append(Object.assign(document.createElement('style'), { textContent: '*, *::before, *::after { transition: none !important; }' })); 1")

            async def read(what, sel):
                for theme in ('light', 'dark'):
                    await a.ev(f"document.documentElement.setAttribute('data-theme', '{theme}'); 1")
                    got = await a.js(f"{FAINT}(document.querySelector({json.dumps(sel)}))")
                    ok(f'{what}, {theme}: there are words', got['n'] > 1, got['n'])
                    same(f'{what}, {theme}: all of them can be read', got['bad'], [])
                    await a.shot(f"{what.replace(' ', '-')}-{theme}.png")
            await settings(a)
            await a.ev("document.querySelector('[data-family]').scrollIntoView({ block: 'center' }); 1")
            await read('the section', '#su-settings section[data-family-if]')
            await a.click('[data-family] button')
            await a.view('start')
            await read('the first view', '.kvf-dialog')
            await a.press('Skapa en familj')
            await a.type('Kim')
            await a.press('Skapa')
            await a.view('plays')
            await read('who plays here', '.kvf-dialog')
            await a.press('Kim')
            await a.view('invite')
            await a.press('Tillbaka')
            await a.view('family')
            await read('the family', '.kvf-dialog')
            for w, h in ((320, 568), (667, 325), (390, 664)):
                await a.size(w, h, True)
                box = await a.js("(d => { const r = d.getBoundingClientRect(), b = d.querySelector('.kvf-body'); return [r.left >= 0, r.top >= 0, r.right <= innerWidth, r.bottom <= innerHeight, b.scrollWidth <= b.clientWidth, document.documentElement.scrollWidth <= innerWidth]; })(document.querySelector('.kvf-dialog'))")
                same(f'{w} × {h}: the dialog is within the window', box, [True] * 6)
            await a.shut()
            for w, h in ((320, 568), (390, 664)):
                await a.size(w, h, True)
                await a.ev("document.querySelector('[data-family]').scrollIntoView({ block: 'center' }); 1")
                same(f'{w} × {h}: so is the section', await a.js("(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('*')].every(x => x.getBoundingClientRect().right <= innerWidth))(document.querySelector('#su-settings section[data-family-if]'))"), True)
                same(f'{w} × {h}: a finger can press its button', await a.js("document.querySelector('[data-family] button').getBoundingClientRect().height >= 40"), True)
                await a.shot(f'section-{w}.png')
            await close(a)
            await a.click('#su-helpbtn')
            await a.ev("[...document.querySelectorAll('#su-help [data-family-if]')].pop().scrollIntoView({ block: 'center' }); 1")
            await a.shot('help.png')
            await clean(a)

        await c.parts(parts, sys.argv[1:])
        c.end()


if __name__ == '__main__':
    asyncio.run(main())
