#!/usr/bin/env python3
"""gronsaker.html left open over the night, asked about a day that it has not
been told, and with two of the same name in the family.

Here is what would write down the wrong thing without anybody noticing: for the
wrong day, for the wrong one of two, or for whoever was ticked last night.

    python3 gronsaker/tests/test-night.py                 every part, about a minute
    python3 gronsaker/tests/test-night.py packet names    only these

Server and browser are those of test-ui.py (README.md), Safari's engine too.
Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import sys
import time
import traceback

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
import driver  # noqa: E402
from driver import eaten, family  # noqa: E402

TOGETHER = int(os.environ.get('GR_TOGETHER', '4'))
EVENING, MORNING = '2027-01-02T21:30:00', '2027-01-03T07:30:00'
SAT, SUN = '2027-01-02', '2027-01-03'

n, failed, PARTS = 0, [], {}


def same(what, got, want):
    global n
    n += 1
    if got != want:
        failed.append(f'{what}\n      got  {json.dumps(got, ensure_ascii=False)}\n      want {json.dumps(want, ensure_ascii=False)}')


def ok(what, so, more=''):
    global n
    n += 1
    if not so:
        failed.append(f'{what}{": " + str(more) if more != "" else ""}')


def part(f):
    PARTS[f.__name__] = f
    return f


# What the page says, as a list of words: the questions, what was read, the buttons of a box.
ASKED = "[...document.querySelectorAll('#gr-add .gr-unknown > p')].map(e => e.textContent)"
CHIPS = "[...document.querySelectorAll('#gr-add .gr-unknown .gr-chip')].map(e => e.textContent)"
READ = "[...document.querySelectorAll('#gr-add .gr-read li')].map(e => e.dataset.say)"
DAY = "(e => e && e.querySelector('b').textContent)(document.querySelector('#gr-add .gr-read-day'))"
FOOT = "[...document.querySelectorAll('dialog[open] .gr-dialog-foot button')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())"
TOASTS = '__said.toasts'
BOX = "!!document.querySelector('dialog[open]')"
TWICE = "(e => e && !e.hidden && e.getClientRects().length ? e.textContent : '')([...document.querySelectorAll('.gr-namesakes')].find(e => e.getClientRects().length))"
ELSAS = 'Två heter Elsa. Med en bokstav till på den ena, som Elsa B, går de att skilja åt.'


async def morning(p, at=MORNING):
    """The phone is taken up again the next day, with the page as it was left."""
    await p.ev(f"__day('{at}'), dispatchEvent(new Event('focus'))")
    await p.when(f"GR.inspect().day === '{at[:10]}'", 'the page is on the new day')


async def write(p, text):
    await p.type('#gr-find', text)
    await p.when(f"document.querySelector('#gr-find').value === {json.dumps(text)} && !!document.querySelector('#gr-add .gr-preview')", f'what ”{text}” is read as')


async def noted(p):
    return await p.all("Object.fromEntries(Object.entries(all.days).map(([d, x]) => [d, Object.fromEntries(Object.entries(x).map(([m, l]) => [m, l.slice().sort().join(' ')]))]))")


# ── Over the night ───────────────────────────────────────────────────────────

@part
async def packet(b):
    """A packet is open from last evening: its button is for everybody and for today."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Pappa', 'Elsa', days=eaten(f'{SAT}: m1 gurka; m2 gurka; m3 gurka'), here=['m3']))
    await p.click('#gr-tab-packets')
    await p.click('.gr-pack[data-pack="morot"]')
    await p.when(BOX)
    same('in the evening it is for the one who is ticked', await p.js(FOOT), ['Skriv upp för Elsa'])
    await morning(p)
    await p.when(f"{FOOT}.join() === 'Skriv upp för alla'", 'in the morning it is for all')
    await p.press('Skriv upp för alla')
    await p.when(f"!!GR.inspect().all.days['{SUN}']")
    same('and is noted for all of them, today', await noted(p), {SAT: {'m1': 'gurka', 'm2': 'gurka', 'm3': 'gurka'}, SUN: {'m1': 'morot', 'm2': 'morot', 'm3': 'morot'}})
    # What was noted last evening is not noted today.
    p = await b.page(beside=p, now=EVENING)
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{SAT}: m1 gurka; m2 gurka')))
    await p.click('#gr-tab-packets')
    await p.click('.gr-pack[data-pack="gurka"]')
    await p.when(BOX)
    same('what all have had is noted', await p.js("[...document.querySelectorAll('dialog[open] .gr-dialog-foot button')].map(e => [e.textContent.trim(), e.disabled])"), [['Uppskrivet', True]])
    await morning(p)
    await p.when(f"{FOOT}.join() === 'Skriv upp för alla'", 'and on a new day it can be noted anew')
    return p


@part
async def dish(b):
    """A dish of last evening is noted on last evening, and the button says so."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Elsa', days=eaten('2027-01-01: m1 gurka; m2 gurka')))
    await p.click('[data-k="dish-tacos"]')
    await p.when(f"{FOOT}.length > 0")
    say = (await p.js(FOOT))[-1]
    ok('in the evening it says how many sorts and for whom', say.endswith(' sorter för alla'), say)
    await morning(p)
    await p.when(f"{FOOT}.pop() === {json.dumps(say + ', i går')}", 'in the morning it says that it is for yesterday')
    await p.click('dialog[open] .gr-dialog-foot button:last-child')
    await p.when(f"!!GR.inspect().all.days['{SAT}']")
    same('and there it is', list((await noted(p)).keys()), ['2027-01-01', SAT])
    return p


@part
async def calendar(b):
    """The calendar and the papers say what day it is when it is another one."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Elsa', days=eaten('2026-12-30: m1 gurka')))
    await p.click('.gr-day-name')
    today = "(e => e && e.dataset.day)(document.querySelector('dialog[open] .gr-date.is-today'))"
    same('the calendar is on today', await p.when(today), SAT)
    await morning(p)
    await p.when(f"{today} === '{SUN}'", 'and on the new day when it has come')
    await p.click(f'dialog[open] .gr-date[data-day="{SAT}"]')
    await p.when(f"GR.inspect().day === '{SAT}' && !{BOX}")
    # A sheet that says nothing of the day is left as it was: what somebody has begun to write in it stands there.
    await p.ev(f"__day('{EVENING}'), dispatchEvent(new Event('focus'))")
    await p.when(f"GR.inspect().day === '{SAT}'")
    await p.click('#gr-tab-today')
    await p.click('.gr-open-settings, [data-on-click="gr:settings"]')
    await p.press('En till i familjen')
    await p.type('#gr-new-who', 'Nisse')
    await p.ev(f"__day('{MORNING}'), dispatchEvent(new Event('focus'))")
    await p.still()
    same('and a name that is half written stays', await p.ev("document.getElementById('gr-new-who').value"), 'Nisse')
    return p


# ── Which day ────────────────────────────────────────────────────────────────

@part
async def whichday(b):
    """"I helgen" is some day: it is asked which, and nothing goes to today meanwhile."""
    p = await b.page(now='2027-01-05T18:00:00')
    await p.load(family('Mamma', 'Elsa', days=eaten('2027-01-05: m1 gurka; m2 gurka')))
    await write(p, 'I helgen åt vi gurka')
    same('it is asked', await p.js(ASKED), ['Vilken dag menar du med ”i helgen”?'])
    same('with the last seven days to press', await p.js("[...document.querySelectorAll('#gr-add [data-when]')].map(e => e.dataset.when)"), ['2027-01-05', '2027-01-04', '2027-01-03', '2027-01-02', '2027-01-01', '2026-12-31', '2026-12-30'])
    same('by their names', (await p.js("[...document.querySelectorAll('#gr-add [data-when]')].map(e => e.textContent)"))[:2], ['I dag', 'I går'])
    same('what was read is there, but it cannot be noted yet', [await p.js(READ), await p.count('#gr-read-go')], [['Gurka till alla'], 0])
    await p.key('Enter')
    same('not with Enter either', await noted(p), {'2027-01-05': {'m1': 'gurka', 'm2': 'gurka'}})
    await p.click('#gr-add [data-when="2027-01-02"]')
    await p.when('!!document.querySelector("#gr-read-go")')
    same('the day stands over it then', await p.js(DAY), 'Lördag 2 januari')
    await p.press('Ändra', '#gr-add .gr-read-day button')
    await p.when(f'{ASKED}.length === 1', 'it can be changed')
    await p.click('#gr-add [data-when="2027-01-03"]')
    await p.click('#gr-read-go')
    await p.when("!!GR.inspect().all.days['2027-01-03']")
    same('and it is noted on that day', (await noted(p)).get('2027-01-03'), {'m1': 'gurka', 'm2': 'gurka'})
    same('the page stays on its own', await p.all('day'), '2027-01-05')
    # Another one than the last seven, in the calendar.
    await write(p, 'I julas åt vi rödkål')
    await p.press('En annan dag')
    await p.when(BOX)
    while not await p.ev("!!document.querySelector('dialog[open] [data-day=\"2026-12-25\"]')"):
        await p.ev("window.__was = document.querySelector('dialog[open] [data-day]').dataset.day")
        await p.click('dialog[open] .gr-choose button')
        await p.when("document.querySelector('dialog[open] [data-day]').dataset.day !== __was")
    await p.click('dialog[open] [data-day="2026-12-25"]')
    await p.when(f'!{BOX} && !!document.querySelector("#gr-read-go")')
    same('also a day in the calendar', await p.js(DAY), 'Fredag 25 december')
    await p.click('#gr-read-go')
    await p.when("!!GR.inspect().all.days['2026-12-25']")
    same('without the page going there', await p.all('day'), '2027-01-05')
    # A day that has not been: nobody has eaten anything then.
    await write(p, 'Den 24 december 2027 åt vi gurka')
    same('a day to come is none', await p.js(ASKED), ['Den dagen har inte varit än. Vilken dag var det?'])
    # A day that is said is not asked about, and neither is what may be a time.
    for text, day in (('I lördags åt vi majs', 'Lördag 2 januari'), ('På annandag jul åt vi majs', 'Lördag 26 december'), ('12.10 åt Elsa majs', None), ('Elsa åt majs. Trevlig helg!', None)):
        await write(p, text)
        same(f'not asked: {text}', [await p.js(ASKED), await p.js(DAY)], [[], day])
    return p


# ── Two of one name, and one letter ──────────────────────────────────────────

@part
async def names(b):
    """Two are called Elsa: which one, every time; and how they are told apart."""
    p = await b.page(now=EVENING)
    await p.load(family('Elsa', 'Mamma', 'Elsa'))
    await write(p, 'Elsa åt gurka och mamma majs')
    same('which one', [await p.js(ASKED), await p.js(CHIPS)], [['Vem är ”Elsa”?'], ['Elsa (räv)', 'Elsa (kanin)']])
    await p.click('#gr-add .gr-unknown .gr-chip', text='Elsa (kanin)')
    await p.click('#gr-read-go')
    await p.when(f"!!GR.inspect().all.days['{SAT}']")
    same('she had it', await noted(p), {SAT: {'m3': 'gurka', 'm2': 'majs'}})
    await write(p, 'Elsas lunch: tomat')
    same('and the next time it is asked again', await p.js(ASKED), ['Vem är ”Elsa”?'])
    # Where their names stand it is said what can be done about it.
    await p.key('Escape')
    await p.click('.gr-open-settings, [data-on-click="gr:settings"]')
    await p.when(BOX)
    same('in the settings', await p.js(TWICE), ELSAS)
    await p.type('#gr-set-m3', 'Elsa B')
    await p.when(f"{TWICE} === ''", 'until one of them has a letter more')
    await p.key('Enter')
    await p.press('En till i familjen')
    await p.type('#gr-new-who', 'mamma')
    await p.when(f"{TWICE} === 'Två heter mamma. Med en bokstav till på den ena, som mamma B, går de att skilja åt.'", 'and for one who is added')
    await p.type('#gr-new-who', 'Moster')
    await p.when(f"{TWICE} === ''")
    await p.press('Lägg till')
    await p.when('GR.inspect().all.family.length === 4')
    same('they are four', await p.all('all.family.map(m => m.name)'), ['Elsa', 'Mamma', 'Elsa B', 'Moster'])
    # The first time, too, and it is no more than said.
    q = await b.page(now=EVENING)
    await q.load()
    await q.type('#gr-who-0', 'Elsa')
    same('one Elsa is as it should be', await q.js(TWICE), '')
    await q.type('#gr-who-1', 'elsa')
    await q.when(f"{TWICE}.startsWith('Två heter elsa.')", 'the first page says it')
    await q.press('Börja odla')
    await q.when('GR.inspect().all.family.length === 2')
    same('and lets them be called so', q.errors, [])
    await q.close()
    return p


@part
async def letters(b):
    """"E: gurka" is somebody whose name begins with E: asked once where there are two."""
    p = await b.page(now=EVENING)
    await p.load(family('Elsa', 'Ebba', 'Nils'))
    await write(p, 'E: gurka, N: majs')
    same('which of the two', [await p.js(ASKED), await p.js(CHIPS), await p.js(READ)], [['Vem är ”E”?'], ['Elsa', 'Ebba'], ['Majs till Nils']])
    await p.click('#gr-add .gr-unknown .gr-chip', text='Ebba')
    await p.when(f'{READ}.length === 2')
    same('then it is read', [await p.js(READ), await p.all('all.calls')], [['Gurka till Ebba', 'Majs till Nils'], {'e': ['m2']}])
    await write(p, 'E: tomat')
    same('and the next time it is known, and said', [await p.js(ASKED), await p.js(READ), await p.text('#gr-add .gr-called')], [[], ['Tomat till Ebba'], '”E” är Ebba.Ändra'])
    await p.press('Ändra', '#gr-add .gr-called button')
    await p.when(f'{ASKED}.length === 1', 'it can be changed')
    return p


@part
async def some(b):
    """"Vi två" are some of the family, and others the next time: asked in every text, and not remembered."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
    for who, name, sort in ((('Elsa', 'Nils'), 'Elsa och Nils', 'Gurka'), (('Mamma', 'Elsa'), 'Mamma och Elsa', 'Tomat')):
        await write(p, f'Vi två åt {sort.lower()}')
        same('it is asked who they are', [await p.js(ASKED), await p.js(READ)], [['Vilka är ”vi två”?'], []])
        for one in who:
            await p.click('#gr-add .gr-unknown .gr-person', text=one)
        await p.press('Klar', '#gr-add .gr-unknown button')
        await p.when(f'{READ}.length === 1')
        same('and then it is theirs', [await p.js(ASKED), await p.js(READ)], [[], [f'{sort} till {name}']])
        await p.click('#gr-read-go')
        await p.when("document.querySelector('#gr-find').value === ''")
    same('noted for those two each time', (await noted(p)).get(SAT), {'m1': 'tomat', 'm3': 'gurka tomat', 'm4': 'gurka'})
    same('and nothing of it is remembered', await p.all('all.calls'), {})
    return p


# ── Small things ─────────────────────────────────────────────────────────────

@part
async def already(b):
    """A sort of their own that is one of the page's is noted, and not only said to be there."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{SAT}: m1 gurka')))
    for want in ({'m1': 'gurka', 'm2': 'gurka'}, {'m1': 'gurka', 'm2': 'gurka'}):
        await p.drawer('gront')
        await p.click('.gr-shelf .gr-tile-add')
        await p.type('#gr-own-field', 'Gurka')
        await p.press('Spara och skriv upp')
        await p.when(f'!{BOX}')
        same('it is noted for those who lacked it, and taken from nobody', (await noted(p)).get(SAT), want)
    same('and what is said is so', await p.js(TOASTS), ['Gurka finns redan.', 'Gurka finns redan. Det är uppskrivet.'])
    return p


@part
async def shopping(b):
    """A list to buy by, as long as there is something on it: not when all of it has been left out since, though its packets are there."""
    p = await b.page(now=EVENING)
    view = "[...document.querySelectorAll('.gr-packpart > .gr-row button')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())"
    for off, want in (([], ['Dela som inköpslista', 'Skriv ut listan']), (['mango'], [])):
        await p.load(family('Mamma', 'Elsa', wish=['mango'], off=off, days=eaten(f'{SAT}: m1 mango')))
        await p.click('#gr-tab-packets')
        await p.click('[data-view="wish"]')
        await p.when("document.querySelector('[data-view=\"wish\"]').getAttribute('aria-pressed') === 'true'")
        same('its packet is there', await p.js("!!document.querySelector('.gr-pack[data-pack=\"mango\"]')"), True)
        same(f'wished for, and left out: {off}', await p.js(view), want)
    return p


@part
async def edge(b):
    """The packet's broad edge is the packet: a press there does not shut it, and one beside it does."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Elsa'))
    await p.click('#gr-tab-packets')
    for name, place, stays in (('on the edge', 5, True), ('beside it', -12, False)):
        if not await p.ev(BOX):
            await p.click('.gr-pack[data-pack="gurka"]')
        x, y = json.loads(await p.when("""(async () => { const d = document.querySelector('dialog[open]'), at = () => { const r = d.getBoundingClientRect(); return [r.left + r.width / 2, r.top]; }; if (!d || !GR_DOM.settled()) return null;
          const a = at(); for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r)); const b = at(); return Math.abs(a[1] - b[1]) < .5 ? JSON.stringify(b) : null; })()"""))
        await p.push(x, y + place)
        if stays:
            await p.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        else:
            await p.when(f'!{BOX}', 'it is shut')
        same(f'a press {name}', await p.ev(BOX), stays)
    return p


@part
async def readable(b):
    """The months of a packet, the drawers of the narrowest phone, the squares of a printed card."""
    p = await b.page(now=EVENING)
    await p.load(family('Mamma', 'Elsa'))
    contrast = """(e => { const c = getComputedStyle(e), of = s => s.match(/[\\d.]+/g).slice(0, 3).map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0), a = of(c.color), b = of(c.backgroundColor);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); })"""
    await p.click('#gr-tab-packets')
    await p.click('.gr-pack[data-pack="gurka"]')
    await p.when("!!document.querySelector('dialog[open] .gr-months .is-fresh')")
    for kind in ('is-fresh', 'is-kept'):
        x = await p.ev(f"(e => e ? {contrast}(e) : 9)(document.querySelector('dialog[open] .gr-months .{kind}'))")
        ok(f'the letters of a month that {kind} can be read', x >= 4.5, x)
    await p.key('Escape')
    await p.click('#gr-tab-today')
    for w in (320, 340, 359, 360, 390):
        await p.size(w, 640)
        await p.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        small = await p.js("""[...document.querySelectorAll('.gr-drawer')].map(d => { const s = d.querySelector('.gr-drawer-front > span'), f = d.querySelector('.gr-drawer-front').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(s);
          const q = [...r.getClientRects()], z = parseFloat(getComputedStyle(s).fontSize); return [s.textContent.replace(/\\u00AD/g, ''), z, Math.min(...q.map(x => x.left)) - f.left, f.right - Math.max(...q.map(x => x.right))]; }).filter(([, z, l, r]) => z < 11.4 || l < 2 || r < 2)""")
        same(f'what stands on the drawers is large enough and inside them, {w} wide', small, [])
    if b.kind in ('WebKit', 'Firefox'):
        return p
    await p.size(390, 664)
    await p.ev("GR_PAPER.print.bingo()")
    await p.when("!!document.querySelector('#gr-paper .gr-squares')")
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    wide = await p.js("[...document.querySelectorAll('#gr-paper .gr-squares > div')].map(e => Math.round(e.getBoundingClientRect().width))")
    ok('a printed card has sixteen squares, all as wide', len(wide) == 16 and max(wide) - min(wide) <= 1 and min(wide) > 50, wide)
    same('and its pictures are inside them', await p.js("[...document.querySelectorAll('#gr-paper .gr-squares > div')].filter(e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('img, svg, b')].some(x => { const q = x.getBoundingClientRect(); return q.width && (q.left < r.left - .5 || q.right > r.right + .5); }); }).map(e => e.textContent)"), [])
    return p


# ── All of it ────────────────────────────────────────────────────────────────

async def main():
    wanted = sys.argv[1:] or list(PARTS)
    for name in wanted:
        if name not in PARTS:
            raise SystemExit(f'there is no part {name}; there are {" ".join(PARTS)}')
    b = await driver.Browser().open()
    gate = asyncio.Semaphore(TOGETHER)

    async def run(name):
        async with gate:
            began, was = time.time(), len(failed)
            try:
                p = await PARTS[name](b)
                same(f'{name}: no error in the page', p.errors, [])
                same(f'{name}: and no box of the browser\'s own', p.boxes, 0)
            except Exception as e:      # noqa: BLE001
                failed.append(f'{name} stopped: {e}' + ('' if isinstance(e, (TimeoutError, RuntimeError)) else '\n' + traceback.format_exc()))
            for f in failed[was:]:
                print('  FAILED', f)
            print(f'{name}: {time.time() - began:.0f} s', flush=True)
    await asyncio.gather(*(run(name) for name in wanted))
    for p in list(b.pages.values()):
        try:
            await p.close()
        except (RuntimeError, TimeoutError):
            pass
    await b.close()
    print(f'{"FAILED: " + str(len(failed)) + " of " if failed else "ok: "}{n} checks, {len(wanted)} parts, {b.kind}')
    sys.exit(1 if failed else 0)


asyncio.run(main())
