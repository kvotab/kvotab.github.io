"""Kompartment: what the keyboard comes to can be seen, all of it, and what is drawn has room in the window.

Tab is pressed at every control, forwards and back, and each time the control has to be wholly in sight: not past an edge
of the box it scrolls in, and not under what stays put over that box, as the headings of a table and the foot of a window
do (`keepInSight` in kompartment/src/ui/keyboard.js).

  - at the places that kompartment_places.py goes to, in windows of four sizes: a desk's, a low one, and a phone's upright
    and on its side; which places at which size is in WALKS;
  - what is larger than its room fills it, and a link over two lines is seen where it begins;
  - with a real Tab the drawer that lies over the work in a small window goes as the keyboard leaves it;
  - the settings of a block, a window beside the page, step aside where they lie over what the keyboard comes to behind them,
    and back again as it comes into them, to where they were last put by hand; under a press or a finger they stay where they
    are; and every window is in sight again as the browser's own becomes smaller;
  - in a low window the Chart tab scrolls: the chart does not lie over its legend nor go past the window, by itself, in
    several panels, and as histograms;
  - and on a phone neither the header nor the foot grows as a run begins, nothing makes the page wider than the screen,
    and how far the run has come can be read.

The Tab of the walk is a `keydown` of the page's own and the keyboard given by script, which scrolls as the browser's own
Tab does: a press sent to the browser for each of some thousands of controls takes too long, and Safari's passes over
what is only pressed.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes. `all` on the command line goes to
every place at every size, which takes several times as long.
"""
import re
import sys
from kompartment_driver import IDLE, RAN, SHIFT, main
from kompartment_places import PLACES, Places

SIZES = {'desk': (1360, 860), 'low': (1100, 520), 'phone': (390, 780), 'side': (844, 390)}
#: What is gone to at each size. The windows are the same at a desk as in a low one, but for the room they have.
WALKS = {'desk': ('tabs', 'filled'), 'low': ('tabs', 'windows', 'filled', 'settings_of_a_biosphere'),
         'phone': ('tabs', 'index_lists', 'windows', 'filled', 'answers', 'settings_of_a_biosphere', 'a_table_each'), 'side': ('tabs', 'windows')}

#: Every control of the window in front, or of the page, given the keyboard by a Tab: how many there were, and which of
#: them are not wholly in sight, by how many pixels down and across or by what lies over them.
STOPS = r"""(async (back) => {
  const said = (e) => (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28);
  const called = (e) => `${e.closest('[id]')?.id || '-'} ${(e.id && '#' + e.id) || String(e.className?.baseVal ?? e.className).split(' ')[0] || e.tagName} ${said(e)}`.trim();
  const was = document.activeElement, over = [...document.querySelectorAll('dialog[open]')].at(-1) ?? null;
  const lacks = (e) => {
    let r = e.getBoundingClientRect();
    const free = [[0, innerHeight], [0, innerWidth]];
    const within = (i, from, to) => { free[i] = [Math.max(free[i][0], from), Math.min(free[i][1], to)]; };
    if (getComputedStyle(e).position !== 'fixed') for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === 'contents') continue;
      const q = a.getBoundingClientRect();
      if (a !== document.body) {
        if (s.overflowY !== 'visible') within(0, q.top + a.clientTop, q.top + a.clientTop + a.clientHeight);
        if (s.overflowX !== 'visible') within(1, q.left + a.clientLeft, q.left + a.clientLeft + a.clientWidth);
      }
      if (a === over || s.position === 'fixed') break;
    }
    if (r.right - r.left > free[1][1] - free[1][0]) r = e.getClientRects()[0];
    // What is larger than its room is to fill it.
    const by = [[r.top, r.bottom], [r.left, r.right]].map(([from, to], i) => {
      const room = Math.max(0, free[i][1] - free[i][0]), seen = Math.max(0, Math.min(to, free[i][1]) - Math.max(from, free[i][0]));
      return Math.round(Math.min(to - from, room - 1) - seen);
    });
    let n = 0, under = '';
    for (const q of e.getClientRects()) {
      const l = Math.max(q.left, free[1][0]), right = Math.min(q.right, free[1][1]), t = Math.max(q.top, free[0][0]), b = Math.min(q.bottom, free[0][1]);
      if (right - l > 4 && b - t > 4) for (const fx of [0.12, 0.5, 0.88]) for (const fy of [0.15, 0.5, 0.85]) {
        const hit = document.elementFromPoint(l + (right - l) * fx, t + (b - t) * fy);
        // An (i) at the edge of a box stands beside it, a notice goes by itself, and the diagram has its own bar and map on it.
        if (hit && !(hit === e || e.contains(hit) || hit.contains(e) || hit.closest('.info-btn, .panel-tools, #flash') || (e.matches('svg') && e.parentElement.contains(hit)))) { n++; under = String(hit.className?.baseVal ?? hit.className) || hit.tagName; }
      }
    }
    return { by, n, under };
  };
  const bad = (x) => Math.max(...x.by) > 1 || x.n > 0;
  const all = [...(over || document.body).querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')]
    .filter((e) => { const r = e.getBoundingClientRect(); return !e.disabled && e.tabIndex >= 0 && !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true }) && r.width >= 2 && r.height >= 2; });
  const out = [];
  let went = 0;
  for (const e of back ? all.reverse() : all) {
    if (!e.isConnected) continue;
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, shiftKey: back }));
    e.focus();
    if (document.activeElement !== e) continue;
    went += 1;
    let x = lacks(e);
    for (let i = 0; i < 6 && bad(x); i++) { await new Promise((r) => requestAnimationFrame(r)); x = lacks(e); }
    if (bad(x)) out.push(`${called(e)}: ${x.by[0]} down, ${x.by[1]} across${x.n ? `, ${x.n} of 9 under ${x.under}` : ''}`);
  }
  document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }));
  was?.focus?.({ preventScroll: true });
  return { went, out };
})(%s)"""


class Walk(Places):
    #: Of a phone's drawer nothing is drawn while it is shut.
    LEAST = 0.4

    async def look(self, where):
        for back in ('false', 'true'):
            got = await self.page.ev(STOPS % back)
            self.seen += got['went']
            self.page.check(got['went'] and not got['out'], '%s, %s: %s' % (where, 'backwards' if back == 'true' else 'forwards',
                            '; '.join(got['out'][:5]) + (' and %d more' % (len(got['out']) - 5) if len(got['out']) > 5 else '') if got['went'] else 'the keyboard comes to nothing'))


def walks():
    every = 'all' in sys.argv[1:]
    if every:
        sys.argv.remove('all')
    out = []
    for size, places in WALKS.items():
        at = type('Walk', (Walk,), {'SIZE': SIZES[size]})
        out += at.steps(*(PLACES if every else places), named=size + '_%s')
    return out


# --- what lies over the work --------------------------------------------------------------------------------------------

async def the_drawer(browser):
    """The left panel of a phone is a drawer over the work: it goes as the keyboard leaves it, and not before."""
    page = await browser.open('?model=biosphere.json&theme=light', size=SIZES['phone'])
    await page.need(IDLE, 'the page is not ready')
    drawn = "document.querySelector('#sidebar').checkVisibility()"
    if not await page.ev(drawn):
        await page.click("document.querySelector('.pane-toggle')")
    await page.need(drawn, 'the drawer does not open')
    last = "[...document.querySelectorAll('#sidebar :is(button, input, select, summary, a[href], [tabindex=\"0\"])')].filter((e) => !e.disabled && e.tabIndex >= 0 && e.checkVisibility()).at(-1)"
    await page.ev(last + '.focus()')
    await page.key('Tab', SHIFT)
    page.check(await page.ev("document.querySelector('#sidebar').contains(document.activeElement) && %s" % drawn), 'the drawer goes though the keyboard is in it')
    # The button that shuts it, and the tabs, stand over it and are not covered.
    for _ in range(20):
        await page.key('Tab')
        if not await page.ev("!!document.activeElement.closest('#sidebar, .pane-split, .tabs')"):
            break
        page.check(await page.ev(drawn), 'the drawer goes before the keyboard has come to what is under it')
    page.check(await page.wait('!' + drawn, 5), 'the drawer lies over what the keyboard has come to: %s' % await page.ev("document.activeElement?.outerHTML.slice(0, 80)"))
    await page.quiet()


# --- a window over the page ----------------------------------------------------------------------------------------------

#: Where the settings of a block stand, and of what has the keyboard at how many of nine places they lie over it.
BESIDE = """(() => { const d = document.querySelector('dialog.is-floating[open]'), a = document.activeElement, w = d.getBoundingClientRect(), r = a.getBoundingClientRect();
  const l = Math.max(0, r.left), t = Math.max(0, r.top), e = Math.min(innerWidth, r.right), b = Math.min(innerHeight, r.bottom);
  let under = 0;
  for (const x of [.1, .5, .9]) for (const y of [.15, .5, .85]) if (d.contains(document.elementFromPoint(l + (e - l) * x, t + (b - t) * y))) under++;
  return { at: [Math.round(w.left), Math.round(w.top)], inside: d.contains(a), under, large: (e - l) * (b - t) > innerWidth * innerHeight / 4,
           on: a === document.body ? 'nothing' : (a.id || a.className || a.tagName) + ' ' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24) }; })()"""
SETTINGS = "document.querySelector('dialog.is-floating[open]')"
#: The last thing in a window that Tab comes to, given the keyboard.
TO_ITS_END = "(() => { const all = [...%s.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex=\"0\"]')].filter((e) => !e.disabled && e.tabIndex >= 0 && e.checkVisibility()); all.at(-1).focus(); return true; })()" % SETTINGS


async def settings_of(page, name):
    """The settings of a block gone to by its name: it has the keyboard on the diagram, where Enter opens them."""
    await page.need(IDLE, 'the page is not ready')
    await page.command(name, "!document.querySelector('dialog[open]') && !!document.activeElement.closest('svg')")
    await page.key('Enter')
    await page.need('!!' + SETTINGS, 'the settings do not open')


async def beside_the_page(browser):
    """Tab goes on from the settings of a block to the page they lie over, and Enter is to press what can be seen."""
    moved = 0
    for size in ((900, 420), (1100, 620), (390, 844), (844, 390)):
        page = await browser.open('?model=biosphere.json&theme=light', size=size)
        await settings_of(page, 'Geosphere')
        stood = (await page.ev(BESIDE))['at']
        await page.ev(TO_ITS_END)
        for n in range(12):
            await page.key('Tab')
            await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
            got = await page.ev(BESIDE)
            if got['on'] == 'nothing':
                continue            # The end of the page: the next Tab begins at the top of it.
            # What is as large as the diagram is seen for the most part.
            page.check(got['inside'] or got['under'] <= (5 if got['large'] else 0), 'at %d x %d, %d on: the settings lie over what the keyboard has come to: %s' % (size + (n + 1, got)))
            moved += got['at'] != stood
        for _ in range(16):
            if (await page.ev(BESIDE))['inside']:
                break
            await page.key('Tab', SHIFT)
        page.check(await page.wait('((g) => g.inside && g.at[0] === %d && g.at[1] === %d)(%s)' % (*stood, BESIDE), 5), 'at %d x %d the settings do not go back to where they stood, %s: %s' % (size + (stood, await page.ev(BESIDE))))
        await page.quiet()
        await page.close()
    page.check(moved >= 8, 'the settings were in the way of nothing: %d' % moved)


async def put_by_hand(browser):
    """The settings of a block put where somebody wants them, over the half of a tab: a press on the other half does not move
    them away under the hand, and where they step aside for the keyboard it is to that place that they go back."""
    page = await browser.open('?model=biosphere.json&theme=light', size=(1100, 620))
    await settings_of(page, 'Geosphere')
    tab = "document.querySelector('.tab[data-tab=table]')"
    x, y, w, h = await page.ev("(() => { const r = %s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()" % tab)
    left, top = (await page.ev(BESIDE))['at']
    await page.drag(SETTINGS + ".querySelector('.modal-head h2, .modal-head')", (x + w / 2 - left, y - 60 - top))
    put = (await page.ev(BESIDE))['at']
    # By key until now: it is the press that says the next is not.
    await page.ev(SETTINGS + ".querySelector('input, select, button').focus()")
    await page.key('Tab')
    page.check((await page.ev(BESIDE))['inside'] and (await page.ev(BESIDE))['at'] == put, 'a Tab in the settings moves them, or goes out of them: %s' % await page.ev(BESIDE))
    page.check(abs(put[0] - (x + w / 2)) <= 2 and await page.ev('!!document.elementFromPoint(%f, %f).closest("dialog")' % (x + w - 6, y + h / 2)), 'dragged over the half of the tab, the settings stand at %s' % put)
    for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
        await page.mouse(kind, x + 8, y + h / 2, *(() if kind == 'mouseMoved' else ('left', 1)))
    page.check(await page.wait("%s.getAttribute('aria-selected') === 'true'" % tab, 5), 'the half of the tab that shows cannot be pressed')
    await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100))))')
    page.check((await page.ev(BESIDE))['at'] == put, 'under a press the settings went from %s to %s' % (put, (await page.ev(BESIDE))['at']))
    # By key they are in the way there, and step aside; and come back to where they were put.
    await page.key('Tab')
    await page.key('Tab', SHIFT)
    page.check(await page.wait('((g) => !g.inside && g.under === 0 && (g.at[0] !== %d || g.at[1] !== %d))(%s)' % (*put, BESIDE), 5), 'come to by key the tab stays under them: %s' % await page.ev(BESIDE))
    await page.ev(TO_ITS_END)
    page.check(await page.wait('((g) => g.inside && g.at[0] === %d && g.at[1] === %d)(%s)' % (*put, BESIDE), 5), 'with the keyboard in them again they stand at %s, and were put at %s' % ((await page.ev(BESIDE))['at'], put))
    # Taken hold of where they have stepped aside to, they are where the hand leaves them from then on.
    await page.ev(tab + '.focus()')
    await page.key('Tab')
    await page.key('Tab', SHIFT)
    page.check(await page.wait('((g) => !g.inside && g.under === 0 && (g.at[0] !== %d || g.at[1] !== %d))(%s)' % (*put, BESIDE), 5), 'come to by key again the tab is under them: %s' % await page.ev(BESIDE))
    await page.drag(SETTINGS + ".querySelector('.modal-head h2, .modal-head')", (-60, 90))
    now = (await page.ev(BESIDE))['at']
    await page.ev(TO_ITS_END)
    await page.key('Tab', SHIFT)
    await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100))))')
    page.check(now != put and (await page.ev(BESIDE))['at'] == now, 'put at %s, they are at %s as the keyboard comes into them' % (now, (await page.ev(BESIDE))['at']))
    await page.quiet()


#: How far a window goes past each edge of what can be seen: left, top, right, bottom.
PAST = """((d) => { const r = d.getBoundingClientRect(); return [-r.left, -r.top, r.right - document.documentElement.clientWidth, r.bottom - innerHeight].map((n) => Math.max(0, Math.round(n))); })"""


async def a_smaller_room(browser):
    """A phone turned on its side, the browser's window pulled in: the buttons of what is open are not left under its edge."""
    page = await browser.open('?model=biosphere.json&theme=light')
    await settings_of(page, 'Geosphere')
    head = SETTINGS + ".querySelector('.modal-head h2, .modal-head')"
    whole = '((past) => past.every((n) => n === 0))(%s(%s))' % (PAST, SETTINGS)
    page.check(await page.ev(whole), 'the settings open past an edge')
    await page.drag(head, (250, 60))
    page.check(await page.ev(whole), 'the settings were dragged past an edge')
    await page.size(900, 420)
    page.check(await page.wait(whole, 5), 'in a window made smaller the settings go past its edge: %s' % await page.ev('%s(%s)' % (PAST, SETTINGS)))
    await page.size(1360, 860)
    # Put partly off the screen by somebody, it is left so, and by no more than it was.
    await page.drag(head, (900, 0))
    off = await page.ev('%s(%s)' % (PAST, SETTINGS))
    page.check(off[2] > 100, 'the settings could not be dragged past the right edge: %s' % off)
    await page.size(1100, 620)
    page.check(await page.wait('((past) => past[2] > 40 && past[2] <= %d && !past[3])(%s(%s))' % (off[2], PAST, SETTINGS), 5), 'half off the screen, %s, and in a smaller window %s' % (off, await page.ev('%s(%s)' % (PAST, SETTINGS))))
    await page.quiet()
    await page.close()
    page = await browser.open('?model=biosphere.json&theme=light', size=(390, 844))
    await page.need(IDLE, 'the page is not ready')
    await page.command('Probabilistic…', "!!document.querySelector('dialog[open] .prob-summary')")
    front = "[...document.querySelectorAll('dialog[open]')].at(-1)"
    page.check(await page.ev('%s(%s)' % (PAST, front)) == [0, 0, 0, 0], 'on a phone the window opens past an edge')
    await page.size(844, 390)
    run = "[...%s.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Run')" % front
    page.check(await page.wait('((past) => past.every((n) => n === 0))(%s(%s))' % (PAST, front), 5), 'on a phone that is turned the window goes past an edge: %s' % await page.ev('%s(%s)' % (PAST, front)))
    page.check(await page.ev("((b) => { b.focus(); const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })(%s)" % run), 'its Run cannot be brought in from under the edge')
    await page.quiet()


# --- what has room ------------------------------------------------------------------------------------------------------

#: The chart, or what stands in its place, and the legend: whether one lies over the other, and how far the tab's contents
#: go past the window without a way to scroll to them.
CHART = r"""(() => { const box = (s) => { const e = document.querySelector(s); if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return r.height > 1 ? r : null; };
  const chart = box('#panel-chart .chart-stack') ?? box('#panel-chart .hist-view'), legend = box('#legend'), panel = document.querySelector('#panel-chart');
  return { chart: chart && [Math.round(chart.top), Math.round(chart.bottom)], legend: legend && [Math.round(legend.top), Math.round(legend.bottom)],
           over: chart && legend ? Math.round(chart.bottom - legend.top) : 0, lost: Math.max(0, panel.getBoundingClientRect().bottom - innerHeight),
           rest: panel.scrollHeight - panel.clientHeight, scrolls: /auto|scroll/.test(getComputedStyle(panel).overflowY) }; })()"""


async def the_chart_in_a_low_window(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await page.tab('chart')

    async def look(what):
        for size in ((1360, 860), (900, 860), (1360, 560), (1100, 520), (1360, 440), (1200, 400), (844, 390)):
            await page.size(*size)
            await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
            got = await page.ev(CHART)
            # Where there is room for a chart the tab does not scroll: what there is more of scrolls in the chart's own place.
            page.check(got['chart'] and got['over'] <= 0 and got['lost'] <= 1 and (got['rest'] <= 1 or (got['scrolls'] and size[1] < 800)), '%s at %d x %d: %s' % ((what,) + size + (got,)))
        await page.size(1360, 860)
    await look('one chart')
    # More blocks, each in a panel of its own.
    for block in ('Repository', 'Geosphere', 'Soil', 'Well', 'Release', 'Migration', 'WellConc', 'Dose'):
        tick = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')" % block
        if await page.ev(tick + ".getAttribute('aria-pressed') !== 'true'"):
            await page.click(tick)
    await page.click("[...document.querySelectorAll('#panel-chart button')].find((b) => b.textContent.trim() === 'Panels')")
    await page.need("document.querySelector('#panel-chart .chart-stack').dataset.panels === '8'", 'not every block has a panel of its own')
    await look('panels')
    await page.key('k', 4)
    await page.need("document.querySelector('.commandbox[open] .cmd-box') === document.activeElement", 'the command box does not open')
    await page.type('Probabilistic')
    await page.need("/^Probabilistic/.test(document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-label')?.textContent ?? '')", 'the analysis is not found')
    await page.key('Enter')
    await page.need("!!document.querySelector('dialog[open] .prob-summary')", 'the analysis does not open')
    await page.type('30')
    await page.key('Enter')
    await page.need("!document.querySelector('dialog[open]') && " + IDLE, 'there is no sample')
    await page.ev("(() => { const s = document.querySelector('#chart-mode'); s.value = 'dist'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    await page.need("document.querySelector('.hist-view .hist-one')?.checkVisibility()", 'there are no histograms')
    await look('histograms in one')
    await page.ev("(() => { const s = [...document.querySelectorAll('.hist-view select')].find((s) => [...s.options].some((o) => o.text === 'one panel each')); s.value = [...s.options].find((o) => o.text === 'one panel each').value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    await page.need("document.querySelectorAll('.hist-view .hist-panel').length >= 8", 'the histograms have no panels of their own')
    await look('histograms')
    await page.quiet()


#: The heights of the header and the foot, and how wide the page is against the screen: as they are, and in every picture
#: the page draws while a run goes, each once; what is said of the run, and the least part of it that is seen.
FRAME = """(() => { const h = (s) => Math.round(document.querySelector(s).getBoundingClientRect().height);
  return { header: h('#app > header'), foot: h('#app > footer'), wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth }; })()"""
WATCH = """(() => { window.__drawn = { frames: 0, said: '', left: 0, seen: 1, all: [] };
  const look = () => {
    if (document.querySelector('#run-progress.is-on')) {
      const it = %s, d = window.__drawn, count = document.querySelector('#progress-pct'), said = count.textContent;
      d.frames += 1;
      // How long is left is said once there is something to go by, and takes the most room of all.
      if (/left/.test(document.querySelector('#run-clock').textContent)) d.left += 1;
      if (said.length > d.said.length) d.said = said;
      if (said) d.seen = Math.min(d.seen, count.clientWidth / count.scrollWidth);
      if (!d.all.some((x) => JSON.stringify(x) === JSON.stringify(it))) d.all.push(it);
    }
    requestAnimationFrame(look);
  };
  look(); return true; })()""" % FRAME


async def a_run_on_a_phone(browser):
    """What a run has to say of itself takes no line of its own, and pushes nothing past the edge of the screen."""
    for wide in (320, 390, 430):
        page = await browser.open('?model=biosphere.json&theme=light', size=(wide, 780))
        await page.need(IDLE, 'the page is not ready')
        before = await page.ev(FRAME)
        await page.ev(WATCH)
        # A sample: of all runs it has the most to say in the foot.
        await page.key('k', 4)
        await page.need("document.querySelector('.commandbox[open] .cmd-box') === document.activeElement", 'the command box does not open')
        await page.type('Probabilistic')
        await page.need("/^Probabilistic/.test(document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-label')?.textContent ?? '')", 'the analysis is not found')
        await page.key('Enter')
        await page.need("!!document.querySelector('dialog[open] .prob-summary')", 'the analysis does not open')
        await page.key('a', 4)
        await page.type('2000')
        await page.key('Enter')
        await page.need("!document.querySelector('dialog[open]') && (window.__drawn.left >= 5 || (window.__drawn.frames && %s))" % IDLE, 'the sample does not begin')
        going = await page.ev('window.__drawn')
        page.check(re.search('[0-9]', going['said']), 'at %d: how far the run has come is not said' % wide)
        # All of it, or all but the last of it, which is how many cores are at work: that gives way first.
        page.check(going['seen'] >= (0.85 if wide >= 390 else 0.6), 'at %d: %.0f %% is seen of "%s"' % (wide, 100 * going['seen'], going['said']))
        page.check(going['all'] == [before] and before['wide'] <= 0, 'at %d: %s while a run goes, and %s before it' % (wide, going['all'], before))
        if await page.ev("!!document.querySelector('#run-progress.is-on')"):
            await page.click("document.querySelector('#cancel')")
        await page.need(IDLE, 'Stop does not stop it')
        await page.quiet()
        await page.close()


main(*walks(), the_drawer, beside_the_page, put_by_hand, a_smaller_room, the_chart_in_a_low_window, a_run_on_a_phone)
