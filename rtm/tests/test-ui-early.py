#!/usr/bin/env python3
"""rtm.html before all of it is there, in a real browser: what cannot be used yet is greyed and inert, so that no press on
it and nothing typed in it can be lost, and the status line says that the page is loading; it can be used as soon as its
last script has run, and what is pressed then is done. A file that is long on its way is named, one that never comes or
comes empty is said over the page, and the page never stands greyed without a word.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-early.py [part ...] [--together N]
"""
import asyncio
import json

from rtm_between import Between
from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
WAITS = "document.documentElement.classList.contains('rtm-loading')"
DRAWN = "!!document.getElementById('rtmTend') && document.getElementById('rtmTend').getClientRects().length > 0"
BOX = "(() => { const b = document.getElementById('rtmMissing'); return b ? [b.querySelector('b').textContent, b.querySelector('span').textContent, b.querySelector('button').textContent] : null; })()"
# What a pointer reaches in the middle of each: true where it is the thing itself, or something in it.
REACHED = """%s.map((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && (hit === e || e.contains(hit)); })"""
CONTROLS = ['#rtmRun', '#rtmGalleryGo', '#rtmTend', '.rtm-tabs button[data-tab="model"]', '#rtmFull', '#rtmLogT']


async def go(page):
    """The page on its way, not waited for."""
    await page.call('Page.navigate', {'url': A.URL}, session=page.sid)


async def at(page, sel):
    return await page.ev("(() => { const r = document.querySelector(%s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()" % json.dumps(sel))


async def part_held(page):
    """The page drawn and one of its last scripts still on its way."""
    async with Between(page, {'rtm-ui-tune.js': 'hold'}) as between:
        await go(page)
        await A.need(page, DRAWN, 'the page\'s first drawing')
        check('the file that is held back has been asked for', await between.asked('rtm-ui-tune.js'))
        check('while a script is on its way the status line says that the page is loading', await page.ev(STATUS), 'Loading the page…')
        grey = "[...document.querySelectorAll('.rtm [inert]')].filter((e) => e.getClientRects().length).map((e) => getComputedStyle(e).opacity)"
        check('the settings, the buttons, the tabs and what is under them look like controls that are switched off', await A.settle(page, f'[...new Set({grey})]', ['0.5']), ['0.5'])
        check('  the status line does not', await page.ev("(() => { let e = document.getElementById('rtmStatus'), o = 1; for (; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; })()"), 1)
        await shot(page, 'early-held')
        check('a pointer reaches none of them', await page.ev(REACHED % json.dumps(CONTROLS)), [False] * len(CONTROLS))
        for sel in CONTROLS:
            await A.mouse(page, await at(page, sel), 'mouseMoved', 'mousePressed', 'mouseReleased')
        await A.typed(page, '500')
        check('so that a press does nothing, and what is typed goes nowhere where it would be wiped', await page.ev(
            "[document.getElementById('rtmTend').value, document.querySelector('.rtm-tabs button.active').dataset.tab, document.documentElement.classList.contains('rtm-full'), document.activeElement === document.body]"),
            ['', 'time', False, True])
        for _ in range(12):
            await A.key(page, 'Tab')
        check('nor does the keyboard', await page.ev("!document.activeElement.closest('.rtm')"), True)
        await between.let_go('rtm-ui-tune.js')
        check('the script come, the page is whole and nothing in it is greyed or inert', [await A.until(page, A.WHOLE), await page.ev(f"[{WAITS}, document.querySelectorAll('.rtm [inert]').length]")], [True, [False, 0]])
        check('  its first press is a press', await page.ev(REACHED % json.dumps(CONTROLS)), [True] * len(CONTROLS))
        await A.fill(page, '#rtmTend', '5e4')
        await page.ev('document.activeElement.blur()')
        said = await A.run(page)
        check('  and what is typed and pressed is done', [said[:5], await page.ev("RtmUI.state.ran.solver.tend")], ['Done ', 5e4])
        check('nothing is said of the wait any more', await page.ev(BOX), None)


async def part_first(page):
    """Run pressed the moment the page can be used, while its text is still being compiled."""
    async with Between(page, {}) as between:
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
          new MutationObserver((seen, me) => { if (document.documentElement.classList.contains('rtm-loading')) window.__was = true;
            else if (window.__was) { me.disconnect(); window.__status = document.getElementById('rtmStatus').textContent; document.getElementById('rtmRun').click(); } })
            .observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });"""}, session=page.sid)
        await go(page)
        await A.until(page, "typeof RtmUI !== 'undefined' && !!RtmUI.state.result")
        check('Run pressed at the first moment that it can be is a run of the model', [await page.ev('window.__was'), (await page.ev(STATUS))[:5]], [True, 'Done '])
        check('  the page asked for all its files', await between.asked('rtm-ui.js'))


async def part_slow(page):
    """A file that takes long: named, and no more said of it once it has come."""
    async with Between(page, {'rtm-model.js': 'hold'}) as between:
        await go(page)
        await A.need(page, DRAWN, 'the page\'s first drawing')
        check('nothing is said over the page at first', await page.ev(BOX), None)
        want = ['This page is not loaded yet: it is waiting for rtm-model.js.', 'On a slow connection that can take a while.', 'Load the page again']
        check('after a quarter of a minute with nothing new, what it is waiting for, and a way to begin again', await A.settle(page, BOX, want), want)
        check('  in the status line too', await page.ev(STATUS), 'Loading the page… It is waiting for rtm-model.js.')
        await shot(page, 'early-slow')
        await between.let_go('rtm-model.js')
        check('it comes after all: the page starts, and that is no longer said', [await A.until(page, A.WHOLE), await page.ev(BOX), (await page.ev(STATUS))[:9]], [True, None, 'Compiled:'])


async def part_missing(page):
    """The last script never had, and one before it."""
    for name in ('rtm-ui.js', 'rtm-ui-panel.js'):
        async with Between(page, {f'/{name}': 'none'}):
            await go(page)
            want = ['Part of this page did not come, so it does not work as it should.', f'Missing: {name}. Is there a network?', 'Load the page again']
            check(f'{name} that does not come is said over the page', await A.settle(page, BOX, want), want)
            await A.until(page, "document.readyState === 'complete'")
            check('  the status line says so too, not that the page is loading', await page.ev(f"[{STATUS}, document.getElementById('rtmStatus').className]"),
                  ['The page is not loaded whole: what is missing is said at the top of it.', 'rtm-status error'])
            check('  and nothing that would not work can be pressed', await page.ev(REACHED % json.dumps(CONTROLS)), [False] * len(CONTROLS))
            check('  the page does not blame what it kept from the last visit', await page.ev("document.getElementById('rtmNotices').textContent"), '')
            await shot(page, 'early-missing')
    page.errors.clear()
    page.console.clear()
    await A.press(page, '#rtmMissing button')
    check('Load the page again, with the network back, and it is whole', [await A.until(page, A.WHOLE), await page.ev(BOX), await page.ev(WAITS)], [True, None, False])


async def part_empty(page):
    """Files that come with nothing in them, as from a server in trouble; and one that is wrong in itself."""
    async with Between(page, {'/rtm-ui-core.js': 'empty'}):
        await go(page)
        want = ['Part of this page did not come, so it does not work as it should.', 'Missing: rtm-ui-core.js. Is there a network?', 'Load the page again']
        check('a script that comes empty is missing as much', await A.settle(page, BOX, want), want)
    page.errors.clear()
    page.console.clear()
    # The last visit's text such that the page cannot start with it: what can be used is there, for the way out.
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': "Object.defineProperty(window, 'KvotInfo', { get() { return { setup() { throw new Error('planted'); } }; }, set() {}, configurable: true });"}, session=page.sid)
    await go(page)
    notice = "document.getElementById('rtmNotices').textContent"
    await A.until(page, notice + ".includes('could not start')")
    check('a start that goes wrong says so, with a way out that can be pressed', [await page.ev(notice), await page.ev(f"[{WAITS}, document.querySelectorAll('.rtm [inert]').length, {BOX}]")],
          ['The page could not start as you left it: planted. Your model text is kept. Start with the text alone', [False, 0, None]])
    page.errors.clear()
    page.console.clear()


async def part_phone(page):
    async with Between(page, {'rtm-ui-tune.js': 'hold'}) as between:
        await go(page)
        await A.need(page, DRAWN, 'the page\'s first drawing')
        await asyncio.sleep(0.6)     # what is greyed is greyed a moment after it is first drawn
        await shot(page, 'early-phone')
        check('at 390 px the page keeps inside the window as it comes', await page.ev('document.documentElement.scrollWidth <= innerWidth'))
        y = await page.ev("(() => { const s = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return [document.scrollingElement.scrollHeight > innerHeight, s.length]; })()")
        print('      what scrolls:', y)
        await between.let_go('rtm-ui-tune.js')
        await A.until(page, A.WHOLE)


for part in (part_held, part_first, part_slow, part_missing, part_empty):
    part.opens = dict(wait=False)
part_missing.opens = dict(wait=False, theme='light')
part_phone.opens = dict(wait=False, width=390, height=844, mobile=True)

main({'held': part_held, 'first': part_first, 'slow': part_slow, 'missing': part_missing, 'empty': part_empty, 'phone': part_phone})
