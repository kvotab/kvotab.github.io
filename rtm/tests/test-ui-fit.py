#!/usr/bin/env python3
"""rtm.html, what the Fit tab says of a fit, in a real browser: how near the run came to what was measured, in words, and how
near it was before; a number that nothing measured depends on, two that cannot be told apart, and one that was started a
million times off, each told of under the numbers and in the status line; several columns measured, a line of a table each; the
fits of a visit side by side, what their texts had that differs, and one of them shown again; the same in the files saved of
it; and on a phone. The rules are rtm-near.js's (test-near.js); how a fit is made is test-ui.py's and test-model.js's to prove.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-fit.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

DATA = '<DATA>\ntime  Dye\n0     1.02e-5\n1     7.8e-6\n2     6.4e-6\n4     3.9e-6\n6     2.6e-6\n8     1.55e-6\n12    6.6e-7\n'


def dye(reactions, parameters='', more=''):
    """A dye measured seven times in twelve hours, and how it is thought to fade."""
    head = '## A dye that fades in the light\n<SETTINGS>\nTIME_UNIT = hour\nTEND = 12\n\n<SPECIES>\nDye   1.02e-5\n'
    return head + more + (f'\n<PARAMETERS>\n{parameters}\n' if parameters else '') + f'\n<REACTIONS>\n{reactions}\n\n' + DATA


SAID = "[...document.querySelectorAll('#rtmFitResult > p')].map((p) => [p.className, p.textContent])"
NUMBERS = "[...document.querySelector('#rtmFitResult table').tBodies[0].rows].map((r) => [...r.cells].map((c) => c.textContent))"
VISIT = "[...document.querySelectorAll('.rtm-fit-visit tbody tr')].map((r) => [...r.cells].slice(1).map((c) => c.innerText))"
STATUS = "document.getElementById('rtmStatus').textContent"


async def fit(page, text, numbers=None):
    """The text put in, the numbers chosen on the Fit tab -- [what, from] each --, and fitted."""
    if text is not None:
        await A.set_text(page, text)
        await A.compiled(page)
    # (On a phone the tab lies outside the strip that is to be seen.)
    await page.ev("document.querySelector('.rtm-tabs button[data-tab=\"fit\"]').click()")
    while numbers and await page.ev("document.querySelectorAll('#rtmFitParams select').length") > len(numbers):
        await A.press(page, '.rtm-fit-x')
    for i, (what, start) in enumerate(numbers or []):
        if i >= await page.ev("document.querySelectorAll('#rtmFitParams select').length"):
            await A.press(page, '#rtmFitAdd')
        # What is chosen starts from the text's own value; then what is typed over it.
        for tag, value in (('select', what), ('input', start)):
            await page.ev(f"(() => {{ const e = document.querySelectorAll('#rtmFitParams {tag}')[{i}]; e.value = {json.dumps(value)};"
                          " e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await again(page)


async def again(page):
    before = await page.ev("RtmUI.state.fitsMade.length ? RtmUI.state.fitsMade[RtmUI.state.fitsMade.length - 1].id : 0")
    await A.press(page, '#rtmFitGo')
    await A.need(page, f"!RtmUI.state.fitBusy && RtmUI.state.fitsMade.length > 0 && RtmUI.state.fitsMade[RtmUI.state.fitsMade.length - 1].id !== {json.dumps(before)}", 'the fit')


async def part_words(page):
    await fit(page, dye('Dye => , k = 0.1      # a guess'))
    said = await page.ev(SAID)
    check('how near the run is to what was measured is told first, and how near it was before; then, more quietly, how the fit went',
          [said[0], said[1][0], said[1][1].split(':')[0], len(said)],
          [['', 'The measurements typically lie 2.9 % off the fitted run, at the most 3.9 % (4.00 h). Before the fit it was a factor of 2.2.'], 'rtm-muted', 'The misfit', 2])
    status = await page.ev(STATUS)
    check('the status line has it in fewer words', [status.split('. ', 1)[1].split('runs. ')[-1], await page.ev("document.getElementById('rtmStatus').className.includes('ok')")],
          ['The measurements typically lie 2.9 % off the run, and before the fit a factor of 2.2.', True])
    check('one fit is not listed beside others', await page.ev(VISIT), [])
    # The files saved of it say the same.
    await ex(page, "window.__saved.length = 0; document.querySelector('[data-pane=\"fit\"][data-as=\"html\"]').click();")
    await A.need(page, "window.__saved.length === 1", 'the page saved')
    page_text = await page.ev("window.__saved[0].text")
    check('the page saved of it has how near it came', 'The measurements typically lie 2.9 % off the fitted run' in page_text, True)


async def part_doubts(page):
    # Nothing measured has anything to do with Z.
    await fit(page, dye('Dye => , k = kd\nZ => , k = kz', 'kd all 0.1\nkz all 1', 'Z     1\n'), [('parameter:kd', '0.1'), ('parameter:kz', '1')])
    idle = 'kz changes nothing that was measured, and so nothing here can tell what it is. Leave it as it is, or measure something that it moves.'
    check('a number that nothing measured depends on: told of in a line of its own, and in the status line',
          [[s for s in await page.ev(SAID) if 'rtm-notice' in s[0]], idle in await page.ev(STATUS), await page.ev("document.getElementById('rtmStatus').className.includes('warn')")],
          [[['rtm-notice warn', idle]], True, True])
    rows = await page.ev(NUMBERS)
    check('  it stands where it stood, and how sure it is is not known', [rows[1][:4], rows[0][2], rows[0][3][:6]], [['kz', '1', '1', 'not determined'], '0.2309', '× or ÷'])
    await fit(page, dye('Dye => , k = kd*kz', 'kd all 0.1\nkz all 1'), [('parameter:kd', '0.1'), ('parameter:kz', '1')])
    rows = await page.ev(NUMBERS)
    said = [s[1] for s in await page.ev(SAID) if 'rtm-notice' in s[0]]
    check('two that are one to the measurements: neither is given an error, and why', [[r[3] for r in rows], len(said), said[0].split(': ')[0]],
          [['not determined', 'not determined'], 1, 'The measurements cannot tell kd and kz apart (correlation −1.000)'])
    check('  the curve keeps its band', await page.ev("(document.getElementById('rtmChartFit').data || []).filter((t) => t.legendgroup === 'band').length"), 2)
    await shot(page, 'fit-doubts')
    # A guess a hundred million times too small: the fit used to stay there.
    await fit(page, dye('Dye => , k = kd', 'kd all 0.1'), [('parameter:kd', '1e-9')])
    rows = await page.ev(NUMBERS)
    said = [s for s in await page.ev(SAID) if 'rtm-notice' in s[0]]
    check('one started a hundred million times too small is looked for, and found; told, but not as anything wrong',
          [len(rows), rows[0][1:3], [s[0] for s in said], said[0][1].split('.')[0], await page.ev("document.getElementById('rtmStatus').className.includes('ok')")],
          [1, ['1.000e-9', '0.2309'], ['rtm-notice'], 'At 1e-9, where it was to start from, kd changes nothing that was measured', True])


async def part_several(page):
    text = '\n'.join(['<SETTINGS>', 'TIME_UNIT = hour', 'TEND = 12', '', '<SPECIES>', 'A  1e-3', 'B  0', '', '<PARAMETERS>', 'k1 all 0.1', '', '<REACTIONS>', 'A => B, k = k1', '',
                      '<DATA>', 'time  A        B', '2     6.5e-4   3.6e-4', '5     3.8e-4   6.2e-4', '9     1.6e-4   8.5e-4', ''])
    await fit(page, text, [('parameter:k1', '0.1')])
    near = await page.ev("[...document.querySelectorAll('#rtmFitResult table')[1].rows].map((r) => [...r.cells].map((c) => c.textContent))")
    check('several columns measured: a line each, with how far off it typically is, what it was before, and where it is furthest off',
          [near[0], [r[:2] for r in near[1:]], all('%' in r[2] and r[3] for r in near[1:]), [r[4].split(' (')[1] for r in near[1:]]],
          [['Measured', 'points', 'typically off the fitted run', 'before the fit', 'furthest off, the run being'], [['A', '3'], ['B', '3']], True, ['5.00 h)', '2.00 h)']])
    status = await page.ev(STATUS)
    check('  and all of them in the status line', [w in status for w in ('typically lie off the fitted run: A by ', ', B by ', ' before the fit)')], [True, True, True])


async def part_visit(page):
    await fit(page, dye('Dye => , k = 0.1      # a guess'))
    await fit(page, dye('2 Dye => , k = 1e4'))
    rows = await page.ev(VISIT)
    check('another kind of reaction fitted: the two stand side by side, the last first, and what the other text had',
          rows, [['Dye 36 %', 'k of 2 Dye =>: 30360', '', 'shown'], ['Dye 2.9 %', 'k of Dye =>: 0.2309', 'Dye => , k = 0.1', 'Show']])
    await A.press(page, '.rtm-fit-visit button')
    await A.need(page, f"{NUMBERS}[0][2] === '0.2309'", 'the first of them shown')
    check('  the first shown again: its numbers, its curve, and that it is of the text before it was changed',
          [(await page.ev(VISIT))[1][3], await page.ev("document.querySelector('#rtmNotices').innerText.split(',')[1].split('.')[0].trim()"), (await page.ev(SAID))[0][1][:39].strip()],
          ['shown', 'from the text before it was changed', 'The measurements typically lie 2.9 % of'])
    curve = "(() => { const t = document.getElementById('rtmChartFit').data.find((d) => d.mode === 'lines' && d.legendgroup !== 'band'); return t.y[t.y.length - 1]; })()"
    check('  the curve is its own', abs(await page.ev(curve) / 6.4e-7 - 1) < 0.02, True)
    for _ in range(6):
        await again(page)
    check('no more than six are kept', len(await page.ev(VISIT)), 6)
    await shot(page, 'fit-visit')


async def part_phone(page):
    await fit(page, dye('Dye => , k = 0.1'))
    await fit(page, dye('2 Dye => , k = 1e4'))
    fits = await page.ev("""(() => { const b = document.getElementById('rtmFitResult'), r = b.getBoundingClientRect();
      return [r.left >= 0 && r.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth, [...b.querySelectorAll('p')].every((p) => p.getBoundingClientRect().right <= innerWidth)]; })()""")
    check('on a phone the words are as wide as the screen, and the tables move under the finger', fits, [True, True, True])
    await shot(page, 'fit-phone')
part_phone.opens = dict(width=390, height=844, mobile=True)


main({'words': part_words, 'doubts': part_doubts, 'several': part_several, 'visit': part_visit, 'phone': part_phone})
