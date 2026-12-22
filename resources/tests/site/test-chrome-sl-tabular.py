"""Nothing on the SL boards moves sideways as its numbers tick.

The site's face, IBM Plex Sans, has figures of one width, so the clock, the
count of the last two minutes and the minutes hold still by themselves. That
is a property of the font and of nothing done here: another face, a letter
spacing or a cell sized by its content would undo it. (The face before it had a
"1" a third as wide as an "8", and the count jumped by 13 px a second.) The
words beside the live dot grow away from it, and leave it where it is.

Positions are measured on the text, through a Range, not on the elements: the
count's element is as wide as its column, and stood perfectly still while the
digits in it jumped.

Two trains are to leave in the same minute, so that both the large count and a
row's run to the second; every second of a minute and a half is
measured, on both pages, wide and on a phone.

    python3 resources/tests/site/test-chrome-sl-tabular.py

Ports: see sl_driver.py. A few seconds.
"""
import asyncio

from sl_board import board, nothing_wrong
from sl_driver import Checks, together

check = Checks()

MEASURE = r"""window.__log = []; window.__watch = () => {
  const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [Math.round(b.left * 10) / 10, Math.round(b.width * 10) / 10]; };
  const read = (s) => { const e = $1(s); return __on(e) ? { text: e.textContent.trim(), at: box(e) } : null; };
  new MutationObserver(() => __log.push({ clock: read('#sl-clock'), next: read('#sl-next .sl-count-big'), row: read('#sl-rest .sl-row-count'), dot: Math.round($1('#sl-live').getBoundingClientRect().right * 10) / 10 }))
    .observe($1('#sl-clock'), { childList: true, characterData: true, subtree: true });
};"""


def still(places):
    left, width = {p[0] for p in places}, {p[1] for p in places}
    return len(left) == 1 and len(width) == 1, 'left %s, width %s' % (sorted(left), sorted(width))


async def one(page, width):
    """The half-hourly train is half an hour late, and leaves with the next."""
    name = '%s, %d px' % (page[:-5], width)
    at, late = ('2026-12-22T17:54:10', {'2253': 30}) if page == 'uppsala.html' else ('2026-12-22T21:32:10', {'2266': 30})
    async with board(page, at, setup={'late': late}, before=MEASURE, width=width, height=850) as t:
        await t.js('document.fonts.ready.then(() => 1)')
        face = await t.js("getComputedStyle($1('.sl-count-big')).fontFamily.split(',')[0].replace(/\"/g, '') + ' ' + document.fonts.check('700 20px \"IBM Plex Sans\"')")
        check('%s: the site\'s face is there' % name, face == 'IBM Plex Sans true', face)
        await t.js('__watch(); 1')
        await t.live(85)
        log = await t.js('__log')
        for part, what in (('next', 'the large count'), ('row', 'a row\'s count')):
            ran = [x[part] for x in log if x[part] and ':' in x[part]['text']]
            ok, where = still([x['at'] for x in ran])
            check('%s: %s runs to the second and holds still' % (name, what), len({x['text'] for x in ran}) >= 60 and ok, '%d texts, %s' % (len({x['text'] for x in ran}), where))
        ok, where = still([x['clock']['at'] for x in log])
        check('%s: the clock holds still' % name, len({x['clock']['text'] for x in log}) >= 80 and ok, where)
        check('%s: so does the live dot' % name, len({x['dot'] for x in log}) == 1, sorted({x['dot'] for x in log}))
        # What a minute and a half does not come to.
        r = await t.js(r"""(() => { const b = $1('#board').__slBoard; b.stop(); const live = $1('#sl-live'), clock = $1('#sl-clock'), big = $1('#sl-next .sl-count-big');
          const width = (e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().width * 100) / 100; };
          const dots = [], clocks = [], times = [], counts = [];
          for (const said of ['Last answer 23:45', 'Paused — not in view', 'Paused — idle', 'No connection', 'No answer yet', 'Updating…', 'Live']) { live.textContent = said; dots.push(live.getBoundingClientRect().right); clocks.push(clock.getBoundingClientRect().right); }
          for (const time of ['11:11:11', '23:33:33', '00:00:00', '08:58:38', '19:30:00', '04:44:44']) { clock.textContent = time; times.push(width(clock)); }
          for (const n of ['1:11', '0:00', '1:38', '1:44', '0:57']) { big.textContent = n; counts.push(width(big)); }
          return { dots: [...new Set(dots)], clocks: [...new Set(clocks)], times: [...new Set(times)], counts: [...new Set(counts)] }; })()""")
        check('%s: whatever stands beside the dot, it and the clock stay where they are' % name, len(r['dots']) == 1 and len(r['clocks']) == 1, r)
        check('%s: every time of day is as wide as every other, and every count' % name, len(r['times']) == 1 and len(r['counts']) == 1, r)
        nothing_wrong(check, t, name)


if __name__ == '__main__':
    asyncio.run(together(check, *[one(page, width) for page in ('uppsala.html', 'solna.html') for width in (1000, 390)]))
    check.end()
