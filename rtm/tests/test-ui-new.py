#!/usr/bin/env python3
"""rtm.html's window "New model", in a real browser: the ways to begin, each with its questions and the text they come to;
an answer that is none; every model put in the page and run as it stands; the text that was there put aside; the window by
the keyboard and on a phone. test-templates.js proves the texts themselves, without a page.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-new.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, main, shot

OPEN = "document.getElementById('rtmNew').open"
KINDS = "[...document.querySelectorAll('#rtmNewKinds input')].map((r) => r.value)"
CHOSEN = "(document.querySelector('#rtmNewKinds input:checked') || {}).value"
ASKED = "[...document.querySelectorAll('#rtmNewAsks label')].map((l) => l.textContent)"
MADE = "document.getElementById('rtmNewText').textContent"
SAID = "document.getElementById('rtmNewSaid').textContent"
FAULTS = "[...document.querySelectorAll('.rtm-new-fault')].map((f) => f.textContent).filter(Boolean)"
WARNED = "RtmUI.state.problems.map((p) => p.text || p.said)"
ALL = ['beaker', 'column', 'mineral', 'slab', 'microbes', 'crack', 'phreeqc', 'empty']


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def opened(page):
    await tab(page, 'model')
    await A.press(page, '.rtm-pane[data-pane="model"] [data-on-click="rtm:new"]')
    await A.need(page, OPEN, 'the window')


async def kind(page, which):
    await A.press(page, f'#rtmNewKinds label:has(input[value="{which}"])')
    await A.need(page, f"{CHOSEN} === '{which}'", f'{which} chosen')


async def choose(page, sel, value):
    await page.ev("(() => { const s = document.querySelector(%s); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); })()"
                  % (json.dumps(sel), json.dumps(value)))


async def part_window(page):
    await opened(page)
    check('New… on the Model tab opens a window with the ways to begin, the first of them chosen',
          await page.ev(f"[{KINDS}, {CHOSEN}, document.activeElement.value]"), [ALL, 'beaker', 'beaker'])
    check('  each with a name, a sentence and a drawing', await page.ev(
        "[...document.querySelectorAll('.rtm-new-kind')].every((k) => k.querySelector('.rtm-new-name').textContent && k.querySelector('.rtm-new-says').textContent"
        " && k.querySelector('svg').childElementCount > 0 && k.offsetHeight > 0)"))
    same = "RtmTemplates.make('beaker', %s).text"
    check('the text its answers make stands beside them, and is that of rtm-templates.js', await page.ev(f"{MADE} === {same % '{}'}"))
    check('  coloured as the page colours a model', await page.ev("document.querySelectorAll('#rtmNewText .hl-sec').length"), 3)
    await A.fill(page, '#rtmNew-half', '20')
    await choose(page, '#rtmNew-half + select', 'minutes')
    await A.fill(page, '#rtmNew-from', 'Iodine')
    want = "{ from: 'Iodine', half: '20', 'half.unit': 'minutes' }"
    check('it follows what is typed, and the unit chosen', [await page.ev(f"{MADE} === {same % want}"), 'TIME_UNIT = minute' in await page.ev(MADE)], [True, True])
    # --- an answer that is none ---
    before = await page.ev(MADE)
    await A.press(page, '#rtmNew-half')
    await page.ev("document.getElementById('rtmNew-half').select()")
    await A.typed(page, '-3')
    check('an answer that is none: nothing is said while it is typed, and the text waits as it was',
          await page.ev(f"[{FAULTS}, {MADE} === {json.dumps(before)}, {SAID}]"), [[], True, 'The text waits for an answer it can use.'])
    await A.press(page, '#rtmNew-start')
    check('  it is said once the box is left, and the box is marked', await A.settle(page, f"[{FAULTS}, document.getElementById('rtmNew-half').getAttribute('aria-invalid')]",
                                                                                   [['It has to be above 0.'], 'true']), [['It has to be above 0.'], 'true'])
    was = await page.ev('RtmUI.state.text')
    await A.press(page, '#rtmNewRun')
    check('  it is not put in the page: the box has the keyboard, what is in it selected',
          await page.ev(f"[{OPEN}, RtmUI.state.text === {json.dumps(was)}, document.activeElement.id, String(document.activeElement.selectionStart) + document.activeElement.selectionEnd]"),
          [True, True, 'rtmNew-half', '02'])
    await A.typed(page, '1,5')
    check('  and right again it says nothing, a decimal comma read as one', await page.ev(f"[{FAULTS}, {SAID}, {MADE}.includes('k = 0.462098')]"), [[], '', True])
    # --- the others ---
    await kind(page, 'slab')
    check('another chosen has questions of its own', await page.ev(f"[{ASKED}.length, document.getElementById('rtmNewName').textContent, {MADE}.includes('LEFT = dirichlet')]"),
          [5, 'Diffusion into a slab', True])
    await choose(page, '#rtmNew-layers', 'two')
    check('  and a choice among them changes the text', await page.ev(f"{MADE}.includes('Diffusion through two layers')"))
    await shot(page, 'new-slab')
    await kind(page, 'beaker')
    check('the answers given to the first are there still', await page.ev("[document.getElementById('rtmNew-from').value, document.getElementById('rtmNew-half').value]"), ['Iodine', '1,5'])
    await A.key(page, 'Escape')
    check('Escape shuts it, and the page has the text it had', await A.settle(page, f"[{OPEN}, RtmUI.state.text === {json.dumps(was)}]", [False, True]), [False, True])


async def part_each(page):
    names = await page.ev("RtmTemplates.TEMPLATES.map((t) => [t.id, t.name, t.asks.length])")
    for ident, name, asks in names:
        await opened(page)
        await kind(page, ident)
        await A.need(page, f"document.getElementById('rtmNewName').textContent === {json.dumps(name)}", name)
        since = await page.ev('window.__said.length')
        await A.press(page, '#rtmNewRun')
        if not asks:
            await A.compiled(page)
            check('An empty text is put in the page, with the keyboard in it', await A.settle(page, "[RtmUI.state.tab, document.activeElement.id, RtmUI.state.text.split('\\n')[0]]",
                                                                                           ['model', 'rtmText', '## My model']), ['model', 'rtmText', '## My model'])
            continue
        done = await A.said_since(page, since) or ''
        got = await page.ev(f"""(() => {{ const w = RtmTemplates.make({json.dumps(ident)}), s = RtmUI.state;
          return [s.text === w.text, s.tab === w.view.tab, JSON.stringify(s.picked) === JSON.stringify(w.view.picked), {WARNED}]; }})()""")
        check(f'{name}, as it stands: put in the page, run, and shown where it draws what it says it draws', [done[:7]] + got, ['Done in', True, True, True, []])
        chart = 'rtmChartTime' if await page.ev("RtmUI.state.tab === 'time'") else 'rtmChartProfile'
        check('  with a curve for each', await A.settle(page, f"document.querySelectorAll('#{chart} .scatterlayer .trace').length > 0", True), True)
        await shot(page, f'new-{ident}')
    await tab(page, 'model')
    line = "document.getElementById('rtmExampleAbout').textContent"
    await opened(page)
    await kind(page, 'column')
    await A.press(page, '#rtmNewPut')
    await A.compiled(page)
    check('Put it in the page: on the Model tab, not run, with a line that says what it is',
          [await page.ev(f"[{OPEN}, RtmUI.state.tab, RtmUI.state.running, RtmUI.state.modelName]"), (await page.ev(line))[:54]],
          [[False, 'model', False, 'column.rtm'], 'A column water flows through, written from your answer'])


async def part_aside(page):
    mine = '## Of my own\n<SETTINGS>\nMODE = batch\nTEND = 3\n\n<SPECIES>\nQ 1\n\n<REACTIONS>\nQ => , k = 1\n'
    await tab(page, 'model')
    await A.set_text(page, mine)
    await A.compiled(page)
    await opened(page)
    await A.press(page, '#rtmNewPut')
    await A.compiled(page)
    check('the text that was there is put aside, and offered back', await page.ev("[document.getElementById('rtmAsideNote').hidden, document.getElementById('rtmAsideText').textContent]"),
          [False, 'Your earlier text, “Of my own”, was put aside.'])
    await A.press(page, '#rtmBringBack')
    await A.compiled(page)
    check('  brought back, it is as it was', await page.ev(A.TEXT), mine)
    await opened(page)
    await A.press(page, '#rtmNewPut')
    await A.compiled(page)
    await A.set_text(page, (await page.ev(A.TEXT)).replace('TEND = 5', 'TEND = 6'))
    await A.compiled(page)
    want = '1 line changed since “A stirred beaker” was written from your answers.'
    check('what is changed in a new model is told from what the answers made', await A.settle(page, "document.getElementById('rtmChangesSaid').textContent", want), want)


async def part_phreeqc(page):
    await opened(page)
    await kind(page, 'phreeqc')
    check('A water from PHREEQC says what it needs, and shows no text', await page.ev(
        "['rtmNewAsks', 'rtmNewGives', 'rtmNewNeeds', 'rtmNewPut'].map((id) => document.getElementById(id).offsetHeight > 0)"), [False, False, True, False])
    await shot(page, 'new-phreeqc')
    await A.press(page, '#rtmNewRun')
    want = [False, 'model', False, 'rtmPqWater']
    got = "[%s, RtmUI.state.tab, document.getElementById('rtmPq').hidden, document.activeElement.id]" % OPEN
    check('  its button opens the panel, with the keyboard where the water is written', await A.settle(page, got, want), want)
    await opened(page)
    await A.press(page, '#rtmNewRun')
    check('  and a panel that is open stays open', await A.settle(page, got, want), want)


async def part_start(page):
    check('where nothing has been run, the first card is New model', await A.settle(
        page, "document.querySelector('#rtmStartCards .rtm-card').textContent.startsWith('New model')", True), True)
    await A.press(page, '#rtmStartCards .rtm-card')
    check('  and opens the window', await A.until(page, OPEN), True)
    await A.press(page, '#rtmNew .rtm-gallery-close')
    check('  whose cross shuts it', await A.settle(page, OPEN, False), False)
    await A.press(page, '#rtmStartAll')
    await A.need(page, "document.getElementById('rtmGallery').open", 'the gallery')
    await A.press(page, '#rtmGallery [data-on-click="rtm:new"]')
    check('from the gallery too, which shuts', await A.settle(page, f"[{OPEN}, document.getElementById('rtmGallery').open]", [True, False]), [True, False])


async def part_keys(page):
    await tab(page, 'model')
    await page.ev("document.querySelector('.rtm-pane[data-pane=\"model\"] [data-on-click=\"rtm:new\"]').focus()")
    await A.key(page, 'Enter')
    await A.need(page, OPEN, 'the window')
    await A.key(page, 'ArrowDown')
    check('the arrows go through the list', await A.settle(page, f"[{CHOSEN}, document.getElementById('rtmNewName').textContent]", ['column', 'A column water flows through']),
          ['column', 'A column water flows through'])
    await A.key(page, 'Tab')
    check('  Tab goes to the first question', await page.ev('document.activeElement.id'), 'rtmNew-length')
    since = await page.ev('window.__said.length')
    await A.key(page, 'Enter')
    done = await A.said_since(page, since) or ''
    want = [False, 'profile', 'profile']
    check('Enter in a box puts it in the page and runs it, and the keyboard goes on from the tab that is shown',
          [done[:7], await A.settle(page, f"[{OPEN}, RtmUI.state.tab, document.activeElement.dataset.tab || '']", want)], ['Done in', want])


async def part_phone(page):
    await opened(page)
    box = await page.ev("(() => { const r = document.getElementById('rtmNew').getBoundingClientRect(); return [r.left, r.top, r.width, Math.round(r.height)]; })()")
    check('on a phone the window is the whole screen', box, [0, 0, 390, 664])
    check('  with nothing that goes out over its side', await page.ev("(() => { const b = document.querySelector('.rtm-new-body'); return b.scrollWidth <= b.clientWidth; })()"))
    await shot(page, 'new-phone-list')
    await kind(page, 'slab')
    check('  and what is chosen brings its questions into view', await A.settle(
        page, "(() => { const r = document.getElementById('rtmNewName').getBoundingClientRect(); return r.top > 0 && r.top < 160; })()", True), True)
    await shot(page, 'new-phone-asks')


part_phone.opens = dict(width=390, height=664, mobile=True)


async def part_dark(page):
    await opened(page)
    await shot(page, 'new-dark')
    await kind(page, 'crack')
    await shot(page, 'new-dark-crack')
    check('in the dark theme the same', await page.ev(f"[{OPEN}, {CHOSEN}]"), [True, 'crack'])


part_dark.opens = dict(theme='dark')

if __name__ == '__main__':
    main({'window': part_window, 'each': part_each, 'aside': part_aside, 'phreeqc': part_phreeqc, 'start': part_start, 'keys': part_keys,
          'phone': part_phone, 'dark': part_dark})
