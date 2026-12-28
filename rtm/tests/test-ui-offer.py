#!/usr/bin/env python3
"""rtm.html, the words offered while the model text is typed, in a real browser: the list at the cursor, what the keys do
while it is there and what they are left to do, a word put in and taken back, the mouse and a finger, where the list stands,
and what a screen reader is told. Which words are offered where is test-offer.js's to prove.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-offer.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

TEXT = """## A dye
<SETTINGS>
MODE = batch
TIME_UNIT = day
TEND = 10

<SPECIES>
Ca+2     1e-3   D=1e-9      # what the rock gives
CO3-2    2e-3
HCO3-    1e-3
Calcite  0.1  mineral

<PARAMETERS>
kdoc = 0.05   # measured in 1998

<REACTIONS>
Ca+2 + CO3-2 => Calcite, k = 1

<OUTPUT>
"""
OPEN = "document.getElementById('rtmOffers').matches(':popover-open')"
WORDS = f"({OPEN} ? [...document.querySelectorAll('#rtmOffersList .rtm-offer b')].map((b) => b.textContent) : null)"
CHOSEN = "[...document.querySelectorAll('#rtmOffersList [aria-selected=\"true\"] b')].map((b) => b.textContent)"
# The line the cursor is on, the cursor in it as |.
LINE = """(() => { const t = document.getElementById('rtmText'), v = t.value, p = t.selectionStart;
  return v.slice(v.lastIndexOf('\\n', p - 1) + 1, p) + '|' + v.slice(p, v.indexOf('\\n', p) < 0 ? undefined : v.indexOf('\\n', p)); })()"""
HERE = "document.activeElement === document.getElementById('rtmText')"


async def begin(page, line, after='TEND = 10'):
    """The model with a line of its own after another, the cursor at the end of it: ready to be typed on."""
    text = TEXT.replace(f'{after}\n', f'{after}\n{line}\n')
    await page.ev("RtmUI.showTab('model')")
    await A.set_text(page, text)
    at = text.index(f'{after}\n{line}\n') + len(after) + 1 + len(line)
    await page.ev("document.getElementById('rtmText').blur()")
    await A.select_text(page, at, at)


async def letters(page, text):
    """Typed, a letter at a time."""
    for c in text:
        await A.typed(page, c)


async def part_typing(page):
    await begin(page, '')
    check('nothing is offered before a letter is typed', await page.ev(WORDS), None)
    await letters(page, 'T')
    check('a letter, and the settings that begin with it are offered, but for those that the text has', await page.ev(WORDS), ['TEMPERATURE', 'TRANSPORT_RESISTANCE', 'TRAVEL_TIME'])
    check('  each with what it means', await page.ev("document.querySelector('.rtm-offer span').textContent === RtmWords.SETTINGS.TEMPERATURE[0]"))
    await letters(page, 'r')
    check('  fewer with the next letter', await page.ev(WORDS), ['TRANSPORT_RESISTANCE', 'TRAVEL_TIME'])
    await A.key(page, 'ArrowDown')
    await A.key(page, 'ArrowDown')
    check('the arrow goes down them, the cursor left where it is', [await page.ev(CHOSEN), await page.ev(LINE)], [['TRAVEL_TIME'], 'Tr|'])
    await A.key(page, 'Enter')
    check('  Enter puts the word in, with its =, and the list is gone', [await page.ev(LINE), await page.ev(WORDS), await page.ev(HERE)], ['TRAVEL_TIME = |', None, True])
    await A.undo(page)
    check('  which one undo takes back', await A.settle(page, LINE.replace("+ '|' +", '+'), 'Tr'), 'Tr')
    # Enter, where nothing has been gone to, is a new line.
    await begin(page, '')
    await letters(page, 'PRE')
    check('Enter is a new line until a word has been gone to', await page.ev(WORDS), ['PRESSURE', 'GAS_PRESSURE'])
    await A.key(page, 'Enter')
    check('  the letters left as they are, and the list gone', [await page.ev(LINE), await page.ev(WORDS), 'PRE\n' in await page.ev(A.TEXT)], ['|', None, True])
    # The tab key takes the first; and what comes next is offered at once.
    await begin(page, '', after='<SETTINGS>')
    await letters(page, 'GEO')
    await A.key(page, 'Tab')
    check('Tab puts in the first, and the words that a setting takes are offered at once', [await page.ev(LINE), await page.ev(WORDS), await page.ev(HERE)], ['GEOMETRY = |', ['plane', 'cylinder', 'sphere'], True])
    await letters(page, 's')
    await A.key(page, 'Tab')
    check('  and so to its end', [await page.ev(LINE), await page.ev(WORDS)], ['GEOMETRY = sphere|', None])
    await A.key(page, 'Tab')
    check('  after which Tab goes on to the next thing on the page, as always', await page.ev(HERE), False)
    # In a reaction, and in brackets.
    await begin(page, 'Calcite => C', after='<REACTIONS>')
    await letters(page, 'a')
    check('in an equation the text\'s own species, with what it says of each', await page.ev("[...document.querySelectorAll('.rtm-offer')].map((r) => r.innerText.split(/\\s*\\n\\s*|\\t/).map((x) => x.trim()))"), [['Ca+2', 'what the rock gives'], ['Calcite', '0.1 mineral']])
    await A.key(page, 'Tab')
    await letters(page, ', r = kd')
    await A.key(page, 'Tab')
    await letters(page, '*[')
    check('  after a bracket all of them', await page.ev(WORDS), ['Ca+2', 'CO3-2', 'HCO3-', 'Calcite'])
    await letters(page, 'H')
    await A.key(page, 'Tab')
    check('  and the bracket is closed', await page.ev(LINE), 'Calcite => Ca+2, r = kdoc*[HCO3-]|')
    await A.compiled(page)
    check('  what has been put in is read as what is typed is', await page.ev("RtmUI.state.compiled.reactions !== undefined || RtmUI.state.text === document.getElementById('rtmText').value"))


async def part_aside(page):
    await begin(page, '')
    await letters(page, 'M')
    some = await page.ev(WORDS)
    await A.key(page, 'Escape')
    check('Esc puts the list away', [len(some) > 5, await page.ev(WORDS), await page.ev(LINE)], [True, None, 'M|'])
    await letters(page, 'A')
    check('  and it is back with the next letter', (await page.ev(WORDS))[:2], ['MAX_STEP', 'MATRIX_CELLS'])
    await A.key(page, 'ArrowUp')
    check('the arrow up, no word gone to, goes a line up in the text, and the list is gone', [await A.settle(page, WORDS, None), (await page.ev(LINE)).replace('|', '')], [None, 'TEND = 10'])
    await begin(page, '')
    await letters(page, 'MAX')
    await A.key(page, 'ArrowDown')
    await A.key(page, 'ArrowUp')
    check('  from the first word it goes back to none, the list still there', [await page.ev(CHOSEN), await page.ev(WORDS), await page.ev(LINE)], [[], ['MAX_STEP'], 'MAX|'])
    await A.key(page, 'ArrowLeft')
    check('a move of the cursor puts it away', await A.settle(page, WORDS, None), None)
    await begin(page, '# ')
    await letters(page, 'TE')
    check('nothing is offered in a comment', await page.ev(WORDS), None)
    await begin(page, '')
    await letters(page, 'M')
    await A.press(page, '#rtmUses')
    check('a press elsewhere puts it away', await A.settle(page, WORDS, None), None)
    # Find is open: Esc shuts the list, and the next Esc the bar.
    await begin(page, '')
    await page.ev("document.querySelector('[data-on-click=\"rtm:findToggle\"]').click()")
    await A.need(page, 'RtmUI.state.findOpen', 'Find')
    await begin(page, '')
    await letters(page, 'M')
    await A.key(page, 'Escape')
    one = [await page.ev(WORDS), await page.ev('RtmUI.state.findOpen')]
    await A.key(page, 'Escape')
    check('Esc shuts the list alone, and Find with the next', [one, await page.ev('RtmUI.state.findOpen')], [[None, True], False])
    # What is not typed: a paste, a name changed everywhere, a line taken out.
    await begin(page, '')
    await page.ev("(() => { const t = document.getElementById('rtmText'); t.setRangeText('TE', t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true })); })()")
    check('what is pasted opens no list', await page.ev(WORDS), None)
    await A.key(page, '/', A.CTRL)
    check('  nor does a line taken out', [await page.ev(WORDS), (await page.ev(LINE)).replace('|', '')], [None, '# TE'])
    # The tick over the text.
    await A.press(page, '#rtmOffersOn')
    await begin(page, '')
    await letters(page, 'M')
    check('without the tick at “offer words” nothing is offered', [await page.ev("document.getElementById('rtmOffersOn').checked"), await page.ev(WORDS)], [False, None])
    await A.key(page, ' ', A.CTRL)
    check('  but to one who asks, by Ctrl+Space', len(await page.ev(WORDS)) > 5)
    await A.key(page, 'Escape')
    await A.key(page, 'Escape', A.ALT)
    check('  or by Alt+Esc', len(await page.ev(WORDS)) > 5)
    await A.key(page, 'Escape')
    await begin(page, '')
    await A.key(page, ' ', A.CTRL)
    check('all that may stand there, with no letter typed', [len(await page.ev(WORDS)), (await page.ev(WORDS))[:3]], [await page.ev("Object.keys(RtmWords.SETTINGS).length - 3"), ['CELLS', 'LENGTH', 'GRID']])
    await begin(page, '1', after='kdoc = 0.05   # measured in 1998')
    await A.key(page, ' ', A.CTRL)
    check('  and where there is nothing to choose from, that is said', [await page.ev(WORDS), await page.ev("document.getElementById('rtmOffersSaid').textContent")], [None, 'There is nothing to choose from here.'])
    await A.goto(page)
    check('the tick is as it was left, the next time', [await page.ev("document.getElementById('rtmOffersOn').checked"), await page.ev('RtmUI.state.offers')], [False, False])


async def part_told(page):
    """What a screen reader is told."""
    text = "(() => { const t = document.getElementById('rtmText'); return ['aria-autocomplete', 'aria-controls', 'aria-activedescendant'].map((a) => t.getAttribute(a)); })()"
    await begin(page, '')
    before = await page.ev(text)
    await letters(page, 'TR')
    said = await page.ev("document.getElementById('rtmOffersSaid').textContent")
    check('the text box says that it may have a list, and that there is one', [before, await page.ev(text), said], [['list', None, None], ['list', 'rtmOffersList', None], '3 words to choose from: arrow down.' if said.startswith('3') else '2 words to choose from: arrow down.'])
    await A.key(page, 'ArrowDown')
    check('  the word gone to is the one it points at', [await page.ev(text), await page.ev("(() => { const o = document.getElementById(document.getElementById('rtmText').getAttribute('aria-activedescendant')); return [o.getAttribute('role'), o.getAttribute('aria-selected'), o.parentNode.getAttribute('role'), o.parentNode.id]; })()")],
          [['list', 'rtmOffersList', 'rtmOffer0'], ['option', 'true', 'listbox', 'rtmOffersList']])
    await A.key(page, 'Escape')
    check('  and at none once the list is gone', [await page.ev(text), await page.ev("document.getElementById('rtmOffersSaid').textContent")], [['list', None, None], ''])


BOX = "(() => { const r = document.getElementById('rtmOffers').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()"
SPOT = """(() => { const t = document.getElementById('rtmText'), r = t.getBoundingClientRect(), n = t.value.slice(0, t.selectionStart).split('\\n').length - 1;
  return [r.top + 8 + n * 18 - t.scrollTop, r.left, r.top, r.bottom, innerWidth, innerHeight]; })()"""


async def part_place(page):
    """Where it stands: by the word, whole in the window, and with the text as that is scrolled."""
    await begin(page, '')
    await letters(page, 'TRA')
    [left, top, right, bottom], [line, box, *_, wide, high] = await page.ev(BOX), await page.ev(SPOT)
    check('the list stands under its line, at the word', [abs(top - (line + 18 + 2)) < 2, 0 <= left - box < 14, right <= wide and bottom <= high], [True, True, True])
    # At the word in the line, not at its beginning.
    await A.key(page, 'Escape')
    await begin(page, 'Calcite => Ca+2, r = kdoc*', after='<REACTIONS>')
    await letters(page, '[')
    letter = await page.ev("(() => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(document.getElementById('rtmText')); c.font = `${s.fontSize} ${s.fontFamily}`; return c.measureText('x'.repeat(100)).width / 100; })()")
    left = (await page.ev(BOX))[0]
    check('  after what is before it on the line', abs(left - (box + 10 + 27 * letter - 10)) < 3 or [left, box, letter])
    # A long text, the cursor at the lower edge of the box: the list is over its line.
    await A.key(page, 'Escape')
    many = TEXT.replace('<SPECIES>\n', '<SPECIES>\n' + ''.join(f'X{i}  0\n' for i in range(200)))
    await A.set_text(page, many)
    await A.select_text(page, len(many), len(many))
    await page.ev("document.getElementById('rtmText').scrollTop = 1e6")
    await A.typed(page, 'a = [')
    await letters(page, 'X')
    [left, top, right, bottom], [line, *_, high] = await page.ev(BOX), await page.ev(SPOT)
    seen = await page.ev("(() => { const l = document.getElementById('rtmOffersList'); return [l.children.length, l.scrollHeight > l.clientHeight + 20, l.scrollTop]; })()")
    check('where there is no room under the line it stands over it, and a long list is scrolled in its own box', [bottom <= line if line + 20 + (bottom - top) > high else top > line, top >= 0 and bottom <= high, seen], [True, True, [60, True, 0]])
    for _ in range(20):
        await A.key(page, 'ArrowDown')
    check('  the word gone to is in sight', await page.ev("(() => { const l = document.getElementById('rtmOffersList').getBoundingClientRect(), o = document.querySelector('.rtm-offer[aria-selected=\"true\"]').getBoundingClientRect(); return [document.querySelector('.rtm-offer[aria-selected=\"true\"] b').textContent, o.top >= l.top - 1 && o.bottom <= l.bottom + 1]; })()"), ['X19', True])
    await A.key(page, 'Escape')
    # Scrolled, it goes with its line, and away with it.
    at = many.index('X100  0\n') + len('X100  0')
    await A.set_text(page, many)
    await A.select_text(page, at, at)
    await page.ev("document.getElementById('rtmText').scrollTop = 95 * 18")
    await letters(page, ' m')
    was = (await page.ev(BOX))[1]
    by = await page.ev("(() => { const t = document.getElementById('rtmText'), s = t.scrollTop; t.scrollTop = s - 36; return s - t.scrollTop; })()")
    at = await A.settle(page, f'Math.round({BOX}[1])', round(was + by))
    check('the text scrolled, the list goes with its line', [by > 0, abs(at - (was + by)) <= 1 or await page.ev(OPEN)], [True, True])
    await page.ev("document.getElementById('rtmText').scrollTop = 0")
    check('  and is gone where the line is out of sight', await A.settle(page, WORDS, None), None)
    await shot(page, 'offer-place')


async def part_mouse(page):
    await begin(page, '')
    await letters(page, 'T')
    await A.press(page, '.rtm-offer:nth-child(3)')
    check('a press on a word puts it in, and the keyboard is still in the text', [await A.settle(page, LINE, 'TRAVEL_TIME = |'), await page.ev(HERE), await page.ev(WORDS)], ['TRAVEL_TIME = |', True, None])
    await letters(page, '3')
    check('  so that one can go on typing', await page.ev(LINE), 'TRAVEL_TIME = 3|')


async def part_phone(page):
    """On a phone: a finger, a window of 390 px."""
    await begin(page, '')
    await letters(page, 'T')
    [left, top, right, bottom], [*_, wide, high] = await page.ev(BOX), await page.ev(SPOT)
    rows = await page.ev("[...document.querySelectorAll('.rtm-offer')].map((r) => r.getBoundingClientRect().height)")
    check('on a phone the list is whole in the window, its rows tall enough for a finger, no word on keys', [left >= 0 and right <= wide, top >= 0 and bottom <= high, min(rows) >= 34, await page.ev("getComputedStyle(document.querySelector('.rtm-offers-foot')).display")], [True, True, True, 'none'])
    check('  and the page is no wider for it', await page.ev('document.documentElement.scrollWidth <= innerWidth'))
    await shot(page, 'offer-phone')
    await A.press(page, '.rtm-offer:nth-child(1)')
    check('  a press puts the word in', await A.settle(page, LINE, 'TEMPERATURE = |'), 'TEMPERATURE = |')


part_phone.opens = dict(width=390, height=844, mobile=True)
main({'typing': part_typing, 'aside': part_aside, 'told': part_told, 'place': part_place, 'mouse': part_mouse, 'phone': part_phone})
