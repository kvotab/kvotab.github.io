"""The SL boards' list and all that opens in it, in a browser: what a reader is told, and what can be done.

The pages run in the made-up world of sl-world.js, whose timetable says which
trains go when; what the board shows is held against it, written out a second
time here. Waiting is done in the browser's virtual time (Tab.live), so an hour
of a board's life takes a second or two. The parts run side by side, each in a
browser context of its own:

  all day        the list, at a thousand moments of a day and at both nights the clocks change
  second by second   the last two minutes; and what a quiet minute writes in the page
  what is wrong  refused, unanswered, no network, an old answer
  the others     one of the line's other stations refused, or all of them
  clocks         a device whose clock is wrong, or keeps another country's time
  later trains, another time
  other ways     when the next train is long in coming, or cancelled; SL's messages; the arrows in the head
  the way there  when to leave
  one train      opened, followed through its departure, named by an address, pressed on the diagram
  a reminder     when it comes, what it says, for which trains, out of sight, after a reload
  the screen     kept on, and what that does to the idle pause
  the last answer    shown while the next is awaited
  read aloud, by keyboard, on every width

A train's own panel is sl-trip.js's. Here a stand-in takes its place, which no
script can replace, so that this test holds what the board hands it. Sounds,
notifications, the buzz and the screen lock are stand-ins as well: sl_board.py.

    python3 resources/tests/site/test-chrome-sl-board.py [part ...]

Ports: see sl_driver.py. About a quarter of a minute.
"""
import asyncio
import json
import re
import sys

from sl_board import ARRIVALS, LISTED, board, nothing_wrong, read
from sl_driver import Checks, together

check = Checks()


def quiet(t, name, allowed=()):
    nothing_wrong(check, t, name, allowed)


# ── The list, all day ───────────────────────────────────────────────────────
DAY = r"""(async () => {
  const [from, hours, step] = %s, start = __sl.instant(from), wrong = [], board = $1('#board').__slBoard;
  let moments = 0, trains = 0;
  for (let t = start; t < start + hours * 3600000; t += step * 1000) {
    __sl.set(t);
    await board.refresh();
    /* The planner's answer, which gives the times at the far end, comes a moment after the list. */
    for (let i = 0; i < 40 && document.querySelectorAll('#board .sl-arr-time').length < 3; i++) await new Promise((done) => setTimeout(done));
    const r = __read(), want = __truth().map((x) => __told(x)), got = [];
    if (r.next) got.push({ large: r.next.count, unit: r.next.unit, time: r.next.times.Scheduled + (r.next.times.Expected ? ' → ' + r.next.times.Expected : ''), there: r.next.times['At ' + board.config.toName] || '', badge: r.next.badge });
    for (const x of r.rest) got.push({ count: x.count, time: x.time, there: x.arr.slice(-5), badge: x.badge });
    moments++; trains += got.length;
    const same = got.length === want.length && got.every((g, i) => Object.keys(g).every((k) => g[k] === (i || k !== 'time' ? want[i][k] : want[i][k].replace(' tomorrow', ''))));
    if (!same && wrong.length < 3) wrong.push([__sl.localText(t), got, want]);
    if (!same) wrong.count = (wrong.count || 0) + 1;
  }
  return { moments, trains, wrong: wrong.count || 0, first: wrong };
})()"""


async def all_day(page):
    name = page[:-5]
    late = {'2240': 3, '2241': 7, '2258': 41, '2259': 1, '2267': 12, '2264': 2}
    async with board(page, '2026-12-22T03:50:00', runs=False, setup={'late': late}) as t:
        for what, start, hours, step in (('all day and the night after', '2026-12-22T03:50:00', 25, 97),
                                         ('the night the clocks go forward', '2027-03-27T23:20:00', 7, 131), ('the night they go back', '2026-10-24T23:20:00', 7, 131)):
            r = await t.js(DAY % json.dumps([start, hours, step]))
            check('%s, %s: every train, its time left, its times and how it is doing are the timetable\'s' % (name, what),
                  r['wrong'] == 0 and r['moments'] > 180 and r['trains'] > 2.9 * r['moments'], '%d of %d moments wrong: %s' % (r['wrong'], r['moments'], json.dumps(r['first'], ensure_ascii=False)[:420]))
        quiet(t, name + ' all day')


# ── Second by second ────────────────────────────────────────────────────────
async def second_by_second():
    async with board(at='2026-12-22T20:59:00') as t:
        await t.js("window.__log = []; new MutationObserver(() => { const r = __read(); __log.push([r.clock, r.next.count, r.next.unit, r.next.times.Scheduled]); }).observe($1('#sl-clock'), { childList: true, characterData: true, subtree: true }); window.__nodes = [$1('#sl-next .sl-hero'), ...document.querySelectorAll('#sl-rest > li')]; 1")
        await t.live(6 * 60)
        log = await t.js('__log')
        left = lambda clock: 21 * 3600 + 4 * 60 - sum(int(v) * f for v, f in zip(clock.split(':'), (3600, 60, 1)))
        gone = [i for i, x in enumerate(log) if x[3] != '21:04']
        ticks = [x for x in log if x[3] == '21:04' and 31 < left(x[0]) < 120]
        # The page paints within the second its clock shows: the time left is that second's, or one less.
        wrong = [x for x in ticks if x[1] not in ['%d:%02d' % divmod(left(x[0]) - k, 60) for k in (0, 1)] or x[2] != 'min:sec']
        check('under two minutes it counts to the second', len(ticks) >= 85 and not wrong, '%d ticks, %s' % (len(ticks), wrong[:3]))
        minutes = [x for x in log if x[3] == '21:04' and left(x[0]) > 121]
        check('before that in whole minutes that are left, never rounded up', len(minutes) > 150 and all(x[1] == str((left(x[0]) - k) // 60) for x in minutes for k in (0,) if left(x[0]) % 60 != 0), minutes[:3])
        stands = [x for x in log if x[3] == '21:04' and x[1] == 'Now']
        check('at the platform it says so, and once it has gone the next one stands there within 20 s',
              stands and stands[0][2] == 'at the platform' and gone and -20 <= left(log[gone[0]][0]) <= 0 and log[gone[0]][3] == '21:34', (stands[:1], log[gone[0]] if gone else None))
        check('a train goes on being the same line of the page as the list moves up',
              await t.js("__nodes[0] === $1('#sl-next .sl-hero') && __nodes[2] === $1('#sl-rest > li') && !document.contains(__nodes[1])"))
        # A quiet minute, by what is written in the page.
        await t.js("""window.__wrote = {}; new MutationObserver((all) => { for (const m of all) { const e = m.target.nodeType === 3 ? m.target.parentElement : m.target, at = e && (e.closest('#sl-clock, .sl-count-big, .sl-row-count, #sl-track, #sl-live') || e);
          const name = at ? at.id || at.className.baseVal || at.className : '?'; __wrote[name] = (__wrote[name] || 0) + 1; } }).observe($1('#board'), { childList: true, characterData: true, subtree: true, attributes: true }); 1""")
        await t.live(60)
        wrote = await t.js('__wrote')
        check('a quiet minute writes the clock, the minutes and the diagram, and nothing else',
              set(wrote) <= {'sl-clock', 'sl-count-big', 'sl-row-count', 'sl-track'} and 58 <= wrote.get('sl-clock', 0) <= 62, wrote)
        quiet(t, 'second by second')


# ── What is wrong ───────────────────────────────────────────────────────────
def gaps(times):
    return [round((b - a) / 1000, 1) for a, b in zip(times, times[1:])]


async def asked_at(t, what):
    return await t.js('__asked.filter(([, u]) => u.includes(%s)).map(([at]) => at)' % json.dumps(what))


async def refused():
    record = "window.__log = []; setInterval(() => { if (window.$1 && $1('#board') && $1('#board').__slBoard) { const r = __read(); __log.push([r.live, r.empty, r.old, r.next && r.next.times.Scheduled]); } }, 500);"
    async with board(setup={'fail': {'departures:9509': 1}}, before=record, first=0) as t:
        await t.live(6)
        log = await t.js('__log')
        check('one refusal at the start is made good within seconds, without a word of it',
              log[-1][0] == 'Live' and log[-1][3] == '21:04' and all(x[1] in ('', 'Fetching departures…') and not x[2] for x in log), log[:8])
        quiet(t, 'refused once', ['429'])
    async with board(setup={'fail': {'departures:9509': 7}}, before=record, first=0) as t:
        await t.live(1)
        first = await read(t)
        await t.live(3)
        r = await read(t)
        check('refused twice, it says what is the matter and that it asks again',
              first['empty'] == 'Fetching departures…' and r['empty'] == 'SL’s service is too busy to answer. The board asks again in a moment.' and r['live'] == 'No answer yet' and r['next'] is None, (first['empty'], r['empty'], r['live']))
        await t.live(200)
        waits = gaps(await asked_at(t, 'sites/9509/'))[:7]
        right = [2, 4, 8, 16, 32, 60, 60]
        check('it asks again after 2, 4, 8, 16, 32 and then 60 seconds, a little more or less', len(waits) == 7 and all(0.85 * w - 0.1 <= g <= 1.15 * w + 0.1 for g, w in zip(waits, right)), waits)
        r = await read(t)
        check('and is all there when it is answered', r['live'] == 'Live' and r['next'] and not r['empty'], r['live'])
        quiet(t, 'refused for long', ['429'])


async def no_answer():
    async with board(setup={'hang': ['departures']}, first=0) as t:
        await t.live(20)
        times = await asked_at(t, 'sites/9509/')
        check('a question without an answer is given up after 12 s and asked again', len(times) == 2 and 13 <= gaps(times)[0] <= 15, gaps(times))
        await t.live(12)
        r = await read(t)
        check('... and that is said', r['empty'].startswith('SL’s service did not answer. ') and r['live'] == 'No answer yet', (r['empty'], r['live']))
        await t.js('__sl.hang = []')
        await t.live(40)
        r = await read(t)
        check('... until there is one', r['live'] == 'Live' and r['next'] is not None, r['live'])
        quiet(t, 'no answer')


async def old_answer():
    async with board(before="window.__log = [];") as t:
        await t.live(30)
        await t.js("__sl.fail = { 'departures:9509': 999 }; setInterval(() => { const r = __read(); __log.push([__sl.now(), r.live, r.old, r.next && r.next.count]); }, 1000); window.__from = __sl.now(); 1")
        await t.live(170)
        log = await t.js('__log.map(([at, ...x]) => [(at - __from) / 1000, ...x])')
        live = max(x[0] for x in log if x[1] == 'Live')
        old = min([x[0] for x in log if x[2]] or [999])
        check('while SL refuses, "Live" ends after half a minute', 20 <= live <= 32, live)
        check('... then the corner says when it last answered', all(re.fullmatch('Last answer 20:3[67]', x[1]) for x in log if x[0] > live + 1), [x[1] for x in log if x[0] > live][:2])
        check('... and after a minute and a half the list says from when it is', 80 <= old <= 92 and re.fullmatch('These times are from 20:3[67]\\. SL’s service is too busy to answer\\. The board asks again in a moment\\.', log[-1][2]), (old, log[-1][2]))
        check('... while the minutes go on counting', [log[0][3], log[-1][3]] == ['27', '24'], (log[0][3], log[-1][3]))
        await t.js('__sl.fail = {}')
        await t.live(62)
        r = await read(t)
        check('... and all of that is gone when it answers', r['live'] == 'Live' and not r['old'], (r['live'], r['old']))
        # Another station's refusals are the diagram's affair.
        await t.js("__sl.fail = { 'departures:9117': 999, 'departures:9508': 999 }")
        await t.live(120)
        r = await read(t)
        check('other stations\' refusals leave the list alone', r['live'] == 'Live' and not r['old'] and r['next'], r['live'])
        last = await t.js('__handed[__handed.length - 1][1].map((l) => l && l.length)')
        check('... and the diagram is told nothing of a station that has not answered for a minute and a half', last[1] is None and last[3] is None and last[0] and last[2] and last[4], last)
        quiet(t, 'an old answer', ['429'])


async def empty_answers():
    """SL with too much to do: HTTP 200 and a list of nothing, the trains there again a moment later."""
    record = "window.__log = []; setInterval(() => { if (window.$1 && $1('#board') && $1('#board').__slBoard) { const r = __read(); __log.push([r.live, r.empty, r.old, r.next && r.next.times.Scheduled]); } }, 500);"
    nothing = 'SL’s service answered without any trains. The board asks again in a moment.'

    async def at_the_start():
        async with board(setup={'empty': {'departures:9509': 1}}, before=record, first=0) as t:
            await t.live(6)
            log = await t.js('__log')
            check('a first answer without a train in it is no answer: seconds later they are there, and nothing false was said',
                  log[-1][0] == 'Live' and log[-1][3] == '21:04' and all(x[1] in ('', 'Fetching departures…') and (x[0] != 'Live' or x[3]) and not x[2] for x in log), log[:8])
            quiet(t, 'an empty answer at the start')

    async def on_the_way():
        async with board(before=record) as t:
            await t.live(15)
            await t.js("__press('#sl-rest .sl-open'); __press('.sl-panel-remind'); __log.length = 0; window.__from = __asked.length; window.__h = __handed.length; __sl.empty = { 'departures:9509': 5, 'departures:9117': 1, 'departures:9508': 1 }; 1")
            await t.live(70)
            log, r = await t.js('__log'), await read(t)
            check('on a board with trains to come, empty answers take none of them away', all(x[3] == '21:04' and not x[1] for x in log) and [x['time'] for x in r['rest']][:2] == ['21:34', '22:04'], (log[-1], r['rest'][:2]))
            check('... nor the train that is open, nor its reminder', r['rest'][0]['open'] and r['rest'][0]['panel'] and r['strip'].startswith('Reminder at 21:24'), (r['rest'][0], r['strip']))
            waits = gaps(await t.js("__asked.slice(__from).filter(([, u]) => u.includes('sites/9509/')).map(([at]) => at)"))[:5]
            check('... and it asks again as after a refusal, after 2, 4, 8, 16 and 32 seconds', len(waits) >= 4 and all(0.85 * w - 0.1 <= g <= 1.15 * w + 0.1 for g, w in zip(waits, [2, 4, 8, 16, 32])), waits)
            check('... not calling it live for more than half a minute', 20 <= sum(x[0] == 'Live' for x in log) / 2 <= 45 and any(x[0].startswith('Last answer') for x in log), [x[0] for x in log][::16])
            handed = await t.js('__handed.slice(__h).map(([, lists]) => lists.map((l) => l && l.length))')
            check('... and the diagram goes on with what the stations said before', len(handed) > 3 and all(n for lists in handed for n in lists), handed[:4])
            await t.live(40)
            check('... until SL has them again', (await read(t))['live'] == 'Live', (await read(t))['live'])
            await t.js("__sl.empty = { 'departures:9509': 9999 }; 1")
            await t.live(180)
            r = await read(t)
            check('if it goes on, the list says from when it is, and why', re.fullmatch('These times are from 20:3[789]\\. ' + re.escape(nothing), r['old']) and r['next']['times']['Scheduled'] == '21:04', (r['old'], r['next']))
            # The reminder has come and gone by then; what is left is the train itself.
            await t.live(100 * 60)
            r = await read(t)
            check('... until the last train it knew has gone: then there are none', r['next'] is None and r['empty'] == 'No trains to Uppsala C found.' and not r['old'], (r['next'], r['empty'], r['old']))
            # Five in a row are worth a line on the console.
            quiet(t, 'empty answers', ['a list of nothing'])

    async def a_day_without():
        async with board(setup={'empty': {'departures:9509': 9999}}, first=0) as t:
            await t.live(4)
            r = await read(t)
            check('nothing known and empty answers: what SL said, and that it is asked again', r['empty'] == nothing and r['live'] == 'No answer yet', (r['empty'], r['live']))
            await t.live(16)
            check('... for as long as it may be a slip', (await read(t))['empty'] == nothing, (await read(t))['empty'])
            await t.live(20)
            r = await read(t)
            check('... and after half a minute it is believed: a day without trains', r['empty'] == 'No trains to Uppsala C found.' and r['live'] == 'Live', (r['empty'], r['live']))
            await t.live(60)
            times = await asked_at(t, 'sites/9509/')
            check('... which is asked about at the usual pace', all(9 <= g <= 11 for g in gaps(times)[-4:]) and (await read(t))['empty'] == 'No trains to Uppsala C found.', gaps(times))
            await t.js('__sl.empty = {}; 1')
            await t.live(12)
            check('... and is over with the first train', (await read(t))['next'] is not None and (await read(t))['live'] == 'Live', (await read(t))['live'])
            await t.js("__sl.empty = { 'departures:9509': 1 }; 1")
            await t.live(10)
            check('... after which an empty answer is a slip again', (await read(t))['next'] is not None and not (await read(t))['empty'])
            quiet(t, 'a day without trains')

    async def kept_from_before():
        async with board(runs=False) as t:
            await t.js(HIDE % 'true')
            text = await t.js("localStorage.getItem('kvot.sl.last.9509')")
        async with board(at='2026-12-22T20:43:00', storage={'kvot.sl.last.9509': text}, setup={'empty': {'departures:9509': 9999}}, first=0) as t:
            await t.live(60)
            r = await read(t)
            check('trains known from the visit before stand against empty answers too', r['next'] and r['next']['times']['Scheduled'] == '21:04' and not r['empty'] and r['old'].startswith('These times are from 20:36. ' + nothing), (r['next'], r['empty'], r['old']))
            quiet(t, 'kept from before', ['a list of nothing'])
    await asyncio.gather(at_the_start(), on_the_way(), a_day_without(), kept_from_before())


async def others_refused():
    """A station further along the line that SL refuses: a train that only it lists is not on the diagram until it has answered."""
    EVEN = 'Math.random = () => .9;\n'      # what is a little more or less is then always 1.12 times
    SLOW = r"""(() => { const fetch = window.fetch; window.__out = []; let n = 0;
      window.fetch = (...a) => { const s = /sites\/(\d+)/.exec(String(a[0])); if (!s) return fetch(...a); __out.push([__sl.now(), s[1], ++n]);
        return fetch(...a).then((r) => new Promise((ok) => setTimeout(() => { n--; ok(r); }, 400))); }; })();"""
    trains = "Object.fromEntries([...document.querySelectorAll('.sl-train')].map((g) => [String(Number(g.dataset.key.slice(8))), g.querySelector('title').textContent]))"

    async def after(t, began, site):
        return [round((ms - began) / 1000, 2) for ms in await asked_at(t, 'sites/%s/' % site)]

    async def besides_its_turns(t, began, site):
        """When a station was asked on its own, not in a round with the board's own station."""
        rounds = set(await after(t, began, '9509'))
        return [s for s in await after(t, began, site) if s not in rounds]

    async def once(page, at, site, how):
        what = '%s, %s %s once' % (page[:-5], site, {'fail': 'refused', 'empty': 'answering with an empty list'}[how])
        async with board(page, at, setup={how: {'departures:' + site: 1}}, first=0) as t:
            began = await t.js('__sl.now()')
            await t.live(1)
            before = await t.js(trains)
            await t.live(1.6)
            now = await t.js(trains)
            came = [now[n] for n in now if n not in before]
            if page == 'uppsala.html':
                check(what + ': the train that only this station lists is on the diagram after two seconds', len(came) == 1 and 'between Arlanda C and Knivsta' in came[0], (came, before))
            await t.live(59.4)
            times = await after(t, began, site)
            check(what + ': it is asked again after two seconds, and then in its turn', len(times) == 4 and 1.6 <= times[1] <= 2.4 and [round(s / 10) for s in times[2:]] == [1, 4], times)
            await t.js("__sl.%s = { 'departures:%s': 1 }; 1" % (how, site))
            await t.live(45)
            times = (await after(t, began, site))[4:]
            check('... and so when it happens later on', len(times) == 3 and round(times[0] / 10) == 7 and 1.6 <= times[1] - times[0] <= 2.4 and round(times[2] / 10) == 10, times)
            quiet(t, what, ['429'])

    async def all_of_them():
        async with board(setup={'fail': {'departures:' + s: 1 for s in ('1080', '9117', '9508', '9507')}}, before=SLOW, first=0) as t:
            began = await t.js('__sl.now()')
            await t.live(6)
            out = [(round((ms - began) / 1000, 2), s, n) for ms, s, n in await t.js('__out')]
            again = out[5:]
            check('all four refused at the start: they are asked again one at a time, and the next as soon as one has answered',
                  [s for _, s, _ in again] == ['1080', '9117', '9508', '9507'] and all(n == 1 for *_, n in again) and 2 <= again[0][0] <= 2.8 and again[3][0] - again[0][0] <= 1.4, out)
            handed = await t.js('__handed[__handed.length - 1][1].map((l) => l && l.length)')
            check('... and in four and a half seconds the diagram has them all', again and again[-1][0] + .4 < 4.5 and all(handed), (again[-1:], handed))
            quiet(t, 'all four refused', ['429'])

    async def for_long():
        async with board(setup={'fail': {'departures:9507': 9999}}, before=EVEN, first=0) as t:
            began = await t.js('__sl.now()')
            await t.live(125)
            again = await besides_its_turns(t, began, '9507')
            waits, right = [round(b - a, 1) for a, b in zip([0] + again, again)], [1.12 * s for s in (2, 4, 8, 16, 30, 30)]
            check('a station that goes on being refused is asked again after 2, 4, 8, 16 and then every 30 seconds', len(waits) == 6 and all(abs(a - b) < .15 for a, b in zip(waits, right)), waits)
            turns = [s for s in await after(t, began, '9507') if s not in again]
            check('... besides its turns, which stay what they were', [round(s / 10) for s in turns] == [0, 1, 4, 7, 10], turns)
            await t.js('__sl.fail = {}; 1')
            await t.live(35)
            n = len(await besides_its_turns(t, began, '9507'))
            await t.live(300)
            check('... and once it has answered, in its turn alone', len(await besides_its_turns(t, began, '9507')) == n and (await t.js('__handed[__handed.length - 1][1][4]')), (n, await besides_its_turns(t, began, '9507')))
            quiet(t, 'refused for long, one of the others', ['429'])

    async def answered_in_its_turn():
        async with board(setup={'fail': {'departures:9507': 3}}, before=EVEN, first=0) as t:
            began = await t.js('__sl.now()')
            await t.live(45)
            times = await after(t, began, '9507')
            check('one that answers in its turn before it would be asked again is not asked again', len(times) == 5 and all(abs(a - b) < .6 for a, b in zip(times, (0, 2.2, 6.7, 10, 40))), times)

    async def two_for_long():
        """Whoever is asked again and refused again goes to the end of the row."""
        async with board(setup={'fail': {'departures:1080': 9999, 'departures:9117': 1, 'departures:9507': 9999}}, before=EVEN, first=0) as t:
            began = await t.js('__sl.now()')
            await t.live(300)
            row = sorted([(at, s) for s in ('1080', '9117', '9507') for at in await besides_its_turns(t, began, s)])
            check('one that is refused for ever does not keep the next one waiting', [s for _, s in row][:3] == ['1080', '9117', '9507'] and row[1][0] < 7, row[:4])
            names = [s for _, s in row][2:]
            check('... and two that are take turns', len(names) >= 8 and all(a != b for a, b in zip(names, names[1:])), row)
            quiet(t, 'two refused for long', ['429'])

    async def everything():
        async with board(setup={'fail': {'departures': 9999}}, first=0) as t:
            await t.live(30)
            soon = await t.js("__count('/departures')")
            await t.live(270)
            n = await t.js("__count('/departures')")
            check('refused everywhere for five minutes it asks no more than a board that is answered', soon <= 18 and n <= 5 * 14, (soon, n))
            quiet(t, 'refused everywhere', ['429', 'sl-board:refresh'])

    await asyncio.gather(once('uppsala.html', '2026-12-22T17:37:30', '6092', 'fail'), once('solna.html', '2026-12-22T20:36:00', '9507', 'fail'), once('uppsala.html', '2026-12-22T17:37:30', '6092', 'empty'),
                         all_of_them(), for_long(), answered_in_its_turn(), two_for_long(), everything())


async def overdue():
    """A train whose time has come while SL does not answer: it may still stand there."""
    async with board(at='2026-12-22T21:02:30') as t:
        await t.live(30)
        await t.js("__sl.fail = { 'departures:9509': 999 }")
        await t.live(105)
        r = await read(t)
        check('a train whose time has come stays on the list for a minute and a half while SL does not answer', r['next']['times']['Scheduled'] == '21:04' and r['next']['count'] == 'Now', (r['clock'], r['next']))
        await t.live(55)
        r = await read(t)
        check('... and then the next one stands there', r['next']['times']['Scheduled'] == '21:34', (r['clock'], r['next']))
        quiet(t, 'overdue', ['429'])


async def handed_on():
    """2266 stands at Helenelund, the last of the line's stations, from 21:08:30 to 21:09."""
    async with board(at='2026-12-22T21:07:00') as t:
        await t.live(150)
        r = await t.js("""(() => { const at = __asked.filter(([, u]) => u.includes('sites/9507/')).map(([ms]) => ms), stands = { new: 0, old: 0 };
          for (const [now, lists] of __handed) { const age = now - Math.max(...at.filter((ms) => ms <= now)); if (lists[4] && lists[4].some(([n, s]) => n === '2266' && s === 'ATSTOP')) stands[age < 15000 ? 'new' : 'old']++; }
          return stands; })()""")
        check('a train that stood at a station is not said to stand there after 15 s', r['new'] >= 1 and r['old'] == 0, r)


async def no_network():
    async with board(before="Object.defineProperty(navigator, 'onLine', { get: () => !window.__noNetwork, configurable: true }); window.__noNetwork = true;", first=0) as t:
        await t.live(1)
        r = await read(t)
        check('without a network it says so at once', r['live'] == 'No connection' and r['empty'] == 'There is no network connection. The board goes on by itself when there is.', (r['live'], r['empty']))
        await t.live(50)
        before = await t.js('__asked.length')
        await t.js("window.__noNetwork = false; window.dispatchEvent(new Event('online')); 1")
        await t.live(1)
        r = await read(t)
        check('... and asks at once when there is one', r['live'] == 'Live' and r['next'] is not None and await t.js('__asked.length') > before, r['live'])
        # Five failures in a row are put in the site's log.
        quiet(t, 'no network', ['sl-board:refresh'])


# ── Clocks ──────────────────────────────────────────────────────────────────
WRONG = r"""(() => { const W = Date, off = %d; function D(...a) { return new.target ? (a.length ? new W(...a) : new W(W.now() + off)) : String(new W(W.now() + off)); }
  D.prototype = W.prototype; D.now = () => W.now() + off; D.parse = W.parse; D.UTC = W.UTC; window.Date = D; })();"""


async def clocks():
    async def one(name, off, note, zone=None):
        async with board(before=WRONG % off if off else '', zone=zone) as t:
            await t.live(31)
            r = await read(t)
            true = await t.js('__sl.localText(__sl.now()).slice(11)')
            near = lambda a, b: abs(sum(int(v) * f for v, f in zip(a.split(':'), (3600, 60, 1))) - sum(int(v) * f for v, f in zip(b.split(':'), (3600, 60, 1)))) <= 2
            check('%s: the time and the minutes are the true ones' % name, near(r['clock'], true) and r['next']['count'] == '27' and r['next']['times']['At Uppsala C'] == '21:52', (r['clock'], true, r['next']))
            check('%s: %s' % (name, 'the board says that' if note else 'nothing to say'), r['note'] == note, r['note'])
            quiet(t, name)
    await asyncio.gather(
        one('a clock that is right', 0, ''),
        one('a clock 5 min ahead', 5 * 60000, 'This device’s clock is 5 min ahead. The times here are right.'),
        one('a clock 3 min behind', -3 * 60000, 'This device’s clock is 3 min behind. The times here are right.'),
        one('a clock 20 s ahead', 20000, 'This device’s clock is 20 seconds ahead. The times here are right.'),
        one('a device in New York', 0, 'All times are Swedish time: it is 20:36 in Sweden.', 'America/New_York'))


# ── Later trains ────────────────────────────────────────────────────────────
TIMES = "[__read().next].concat(__read().rest).filter(Boolean).map((x) => (x.time || x.times.Scheduled).slice(0, 5))"


async def later_trains():
    async with board() as t:
        check('it starts with the next three', await t.js(TIMES) == ['21:04', '21:34', '22:04'], await t.js(TIMES))
        for n, more in ((6, 'three later ones'), (9, 'three more'), (12, 'and past the end of the day')):
            await t.js("__press('#sl-later')")
            await t.until(TIMES + '.length === %d' % n, 10, '%d trains' % n)
            want = await t.js('__truth(%d).map((x) => __hm(x.planned))' % n)
            check('Later trains brings %s, in order and none twice' % more, await t.js(TIMES) == want and len(set(want)) == n, (await t.js(TIMES), want))
        r = await read(t)
        check('... each with its time at the far end and its day', all(re.fullmatch('at Uppsala C \\d\\d:\\d\\d', x['arr']) for x in r['rest']) and r['rest'][-1]['time'] == '05:34 tomorrow', (r['rest'][-1]['arr'], r['rest'][-1]['time']))
        await t.live(31 * 60)
        want = await t.js('__truth(12).map((x) => __hm(x.planned))')
        check('as many later ones are there when the first has gone', await t.js(TIMES) == want, (await t.js(TIMES), want))
        await t.js("__press('#sl-fewer')")
        r = await read(t)
        check('Fewer takes them away, and leaves the keyboard on Later trains', len(r['rest']) == 2 and 'sl-later' in await t.js('document.activeElement.id') and not await t.js("__on($1('#sl-fewer'))"), len(r['rest']))
        await t.js("__sl.fail = { trips: 3 }; __press('#sl-later')")
        await t.live(5)
        r = await read(t)
        check('a planner that does not answer is told of', r['more'] == 'The journey planner did not answer. Press again to try once more.' and len(r['rest']) == 2, r['more'])
        await t.js("__press('#sl-later')")
        await t.live(1)
        r = await read(t)
        check('... and pressing again asks again', not r['more'] and len(r['rest']) == 5, (r['more'], len(r['rest'])))
        await t.js("__press('#sl-fewer'); window.__noTrips = true; __press('#sl-later')")
        await t.live(1)
        r = await read(t)
        n = await t.js("__count('itd_time=')")
        await t.live(120)
        check('where there are none, it says so and does not go on asking', r['more'] == 'No later trains found.' and await t.js("__count('itd_time=')") - n <= 3, (r['more'], n, await t.js("__count('itd_time=')")))
        quiet(t, 'later trains', ['429'])
    # A planner that counts from a few minutes before the time it is asked for has the last one listed in its answer.
    early = r"""const asks = window.fetch; window.fetch = (url, how) => asks(String(url).replace(/itd_time=(\d\d)(\d\d)/, (_, h, m) => `itd_time=${h}${String(Math.max(0, m - 5)).padStart(2, '0')}`), how);"""
    async with board(before=early) as t:
        await t.js("__press('#sl-later')")
        await t.live(3)
        want = await t.js('__truth(6).map((x) => __hm(x.planned))')
        check('one that the list has already is not listed twice', await t.js(TIMES) == want, await t.js(TIMES))
        for _ in range(12):
            await t.js("__on($1('#sl-later')) && __press('#sl-later')")
            await t.live(1)
        n = len(await t.js(TIMES))
        check('thirty later ones at the most', n == 33 and not await t.js("__on($1('#sl-later'))"), n)
        quiet(t, 'many later trains')


# ── Another time ────────────────────────────────────────────────────────────
QUESTION = "(() => { const q = new URL(__asked.filter(([, u]) => u.includes('journeyplanner')).pop()[1]).searchParams; return [q.get('itd_date'), q.get('itd_time'), q.get('itd_trip_date_time_dep_arr'), q.get('max_changes')]; })()"
SET = "(() => { const e = $1('.sl-when-%s'); e.value = '%s'; e.dispatchEvent(new Event('%s', { bubbles: true })); return e.value; })()"


async def another_time():
    async with board() as t:
        clocks_ = '__read().when.map((x) => x.count)'
        await t.js("__press('#sl-when-button')")
        await t.live(1)
        r = await read(t)
        check('Another time opens an hour from now, on the quarter', await t.js(QUESTION) == ['20261222', '2145', None, '0'] and await t.js("$1('.sl-when-time').value") == '21:45', await t.js(QUESTION))
        check('... with the three trains from then on: when, how long, when there', [(x['count'], x['time'], x['arr']) for x in r['when']] == [('22:04', '48 min', 'at Uppsala C 22:52'), ('22:34', '48 min', 'at Uppsala C 23:22'), ('23:04', '48 min', 'at Uppsala C 23:52')], r['when'])
        days = await t.js("[...$1('.sl-when-day').options].map((o) => o.textContent)")
        check('... and two weeks to choose from', len(days) == 14 and days[:4] == ['Today', 'Tomorrow', 'Thursday 24 December', 'Friday 25 December'] and days[-1] == 'Monday 4 January', days)
        await t.js(SET % ('how', 'arrive', 'change'))
        await t.js(SET % ('day', '1', 'change'))
        n = await t.js("__count('journeyplanner')")
        await t.js(SET % ('time', '08:00', 'input'))
        await t.live(0.2)
        await t.js(SET % ('time', '08:30', 'input'))
        await t.live(1)
        check('to be there by 08:30 tomorrow is asked as that, once for a time typed in two goes', await t.js(QUESTION) == ['20261223', '0830', 'arr', '0'] and not await t.js("__count('itd_time=0800')") and await t.js("__count('journeyplanner')") - n <= 2, await t.js(QUESTION))
        r = await read(t)
        check('... and the last of its trains is the last that is there by then', [x['count'] for x in r['when']] == ['06:34', '07:04', '07:34'] and r['when'][-1]['arr'].endswith('08:22'), r['when'])
        await t.js("__press('.sl-when-earlier')")
        await t.live(1)
        check('Earlier puts three before them', await t.js(clocks_) == ['05:04', '05:34', '06:04', '06:34', '07:04', '07:34'], await t.js(clocks_))
        await t.js("__press('.sl-when-later')")
        await t.live(1)
        check('Later three after them', await t.js(clocks_) == ['05:04', '05:34', '06:04', '06:34', '07:04', '07:34', '08:04', '08:34', '09:04'], await t.js(clocks_))
        check('the board above goes on as before', await t.js(TIMES) == ['21:04', '21:34', '22:04'], await t.js(TIMES))
        check('the time and what it is are kept for the next visit', json.loads(await t.js("localStorage.getItem('kvot.sl.when.9509') || 'null'")) == {'how': 'arrive', 'time': '08:30'}, await t.js("localStorage.getItem('kvot.sl.when.9509')"))
        await t.js("__press($1('#sl-when ol .sl-open'))")
        await t.live(1)
        r = await read(t)
        check('a train there opens where it stands', r['when'][0]['panel'] and r['hash'] == '#train=2202@202612230504' and not r['next']['panel'], (r['hash'], [x['panel'] for x in r['when']]))
        await t.js(SET % ('day', '2', 'change'))
        await t.live(1)
        r = await read(t)
        check('... and closes when the list is another', not r['hash'] and not any(x['panel'] for x in r['when']) and len(r['when']) == 3, r['hash'])
        await t.js("$1('.sl-when-close').focus(); $1('.sl-when-close').click()")
        r = await read(t)
        check('the cross closes it and gives the keyboard back to its button', not r['when'] and await t.js('document.activeElement.id') == 'sl-when-button' and await t.js("$1('#sl-when-button').getAttribute('aria-expanded')") == 'false', r['focus'])
        await t.js("__press('#sl-when-button')")
        await t.live(1)
        check('opened again it is where it was left, on the first day that is still to come', await t.js("[$1('.sl-when-how').value, $1('.sl-when-time').value, $1('.sl-when-day').value]") == ['arrive', '08:30', '1'], await t.js("[$1('.sl-when-how').value, $1('.sl-when-time').value, $1('.sl-when-day').value]"))
        await t.js("$1('.sl-when-time').focus()")
        await t.key('Escape', vk=27)
        check('Escape closes it too', await t.js("$1('#sl-when').hidden && document.activeElement.id === 'sl-when-button'"))
        await t.js("__sl.fail = { trips: 3 }; __press('#sl-when-button')")
        await t.live(5)
        r = await read(t)
        check('a planner that does not answer is told of', r['whenSaid'] == 'The journey planner did not answer.' and await t.js("__on($1('.sl-when-again')) && !__on($1('.sl-when-later'))"), r['whenSaid'])
        await t.js("__press('.sl-when-again')")
        await t.live(1)
        r = await read(t)
        check('... and Ask again asks the same again', not r['whenSaid'] and len(r['when']) == 3 and await t.js(QUESTION) == ['20261223', '0830', 'arr', '0'], r['whenSaid'])
        # The first question is refused once, so that its answer comes a second after the second one's.
        listed_ = "[...new Set([...document.querySelectorAll('#sl-when ol .sl-open')].filter(__on).map((b) => b.slKey.split('@')[1].slice(0, 8)))].join()"
        await t.js("__sl.fail = { trips: 1 }")
        await t.js(SET % ('day', '1', 'change'))
        await t.js(SET % ('day', '2', 'change'))
        await t.live(0.4)
        first = await t.js(listed_)
        await t.live(6)
        check('an answer to a question that has been changed since is let go', first == await t.js(listed_) == '20261224' and await t.js("$1('#sl-when').classList.contains('sl-when-asking')") is False, (first, await t.js(listed_)))
        await t.js('window.__noTrips = true')
        await t.js(SET % ('day', '5', 'change'))
        await t.live(1)
        r = await read(t)
        check('a day without trains says so', r['whenSaid'] == 'No direct trains found then.' and not r['when'], r['whenSaid'])
        quiet(t, 'another time', ['429'])
    async with board(at='2026-12-22T23:50:00', storage={'kvot.sl.when.9509': '{"how":"leave","time":"08:00"}'}) as t:
        await t.js("__press('#sl-when-button')")
        await t.live(1)
        before = await t.js("[$1('.sl-when-day').selectedOptions[0].textContent, $1('.sl-when-day').value, __read().when.map((x) => x.time)]")
        await t.live(12 * 60)
        after = await t.js("[$1('.sl-when-day').selectedOptions[0].textContent, $1('.sl-when-day').value, __read().when.map((x) => x.time)]")
        check('left open over midnight, tomorrow becomes today and stays the day that was chosen', before == ['Tomorrow', '1', ['48 min'] * 3] and after == ['Today', '0', ['48 min'] * 3], (before, after))
        quiet(t, 'another time over midnight')


# ── Other ways ──────────────────────────────────────────────────────────────
def way(*legs):
    """A trip of the planner's with changes: (class, name, from, leaves, to, arrives), winter time."""
    utc = lambda hhmm: '2026-12-%02dT%02d:%s:00Z' % ((23, int(hhmm[:2]) - 1, hhmm[3:]) if int(hhmm[:2]) else (22, 23, hhmm[3:]))
    return {'legs': [{'transportation': {'disassembledName': name, 'product': {'class': kind}},
                      'origin': {'parent': {'disassembledName': a}, 'departureTimePlanned': utc(t0)},
                      'destination': {'parent': {'disassembledName': b}, 'arrivalTimePlanned': utc(t1)}} for kind, name, a, t0, b, t1 in legs]}


async def other_ways():
    buses = [way((5, '595', 'Solna station', '01:40', 'Haga norra', '01:48'), (5, '593', 'Haga norra', '02:00', 'Uppsala C', '03:19')),
             way((5, '595', 'Solna station', '02:44', 'Haga norra', '02:52'), (5, '593', 'Haga norra', '03:00', 'Uppsala C', '04:19')),
             way((5, '595', 'Solna station', '04:20', 'Haga norra', '04:28'), (5, '593', 'Haga norra', '04:40', 'Uppsala C', '05:55'))]
    async with board(at='2026-12-23T00:50:00', setup={'ways': buses}) as t:
        await t.live(60)
        r = await read(t)
        check('with a direct train within the hour no other way is asked for or shown', not r['ways'] and await t.js("__count('max_changes=3')") == 0, r['ways'])
        await t.live(16 * 60)
        r = await read(t)
        check('with none for hours, the ways that are there sooner', r['next']['count'] == '04:34' and r['ways'] == ['01:40 → 03:19 bus 595 to Haga norra, then bus 593', '02:44 → 04:19 bus 595 to Haga norra, then bus 593'], (r['next']['count'], r['ways']))
        n = await t.js("__count('max_changes=3')")
        await t.live(35 * 60)
        r = await read(t)
        check('... each until it has gone, asked for every five minutes', [w[:5] for w in r['ways']] == ['02:44'] and 6 <= await t.js("__count('max_changes=3')") - n <= 8, (r['ways'], n, await t.js("__count('max_changes=3')")))
        await t.live(112 * 60)
        r = await read(t)
        check('... and none when the train is near', not r['ways'] and r['next']['count'].isdigit(), (r['ways'], r['next']['count']))
        quiet(t, 'other ways')
    async with board(at='2026-12-22T20:36:00', setup={'cancelled': ['2266'], 'ways': [way((2, '14', 'Solna centrum', '20:45', 'Stockholm City', '20:55'), (0, '40', 'Stockholm City', '20:58', 'Uppsala C', '21:50'))]}) as t:
        # 2266 is the 21:04; the next that runs goes in 58 minutes.
        await t.until(LISTED, 20, 'the list')
        await t.live(3)
        r = await read(t)
        check('a cancelled train is told of above the next that runs, in a line', len(r['before']) == 1 and r['before'][0]['off'] and r['before'][0]['time'] == '21:04' and r['before'][0]['badge'] == 'Cancelled' and r['next']['times']['Scheduled'] == '21:34' and len(r['rest']) == 1, (r['before'], r['next']))
        check('... it has no time at the far end', r['before'][0]['arr'] == '', r['before'][0]['arr'])
        check('... and other ways are looked for from half an hour', await t.js("__count('max_changes=3')") == 1, await t.js("__count('max_changes=3')"))
        quiet(t, 'a cancelled train')


# ── What SL says of a train, and of the station ─────────────────────────────
async def messages():
    say = lambda *what: [{'message': m, 'importance_level': 3, 'consequence': 'INFORMATION'} for m in what]
    lift, short = 'Hissen är ur funktion.', 'Kort tåg.'
    async with board(setup={'deviations': {n: say(lift, short) if n == '2268' else say(lift) for n in ('2266', '2268', '2270')}}) as t:
        r = await read(t)
        check('what every train carries is the station\'s, and stands on none of them', r['next']['dev'] == '' and r['rest'][1]['dev'] == '' and lift in await t.js("$1('#board').textContent"), (r['next']['dev'], r['rest'][1]['dev']))
        check('... what one alone carries stands on that one', r['rest'][0]['dev'] == short, r['rest'][0]['dev'])
        quiet(t, 'messages')


async def the_head():
    for page, other, words in (('solna.html', 'uppsala.html', 'The other way: Uppsala C to Solna'), ('uppsala.html', 'solna.html', 'The other way: Solna to Uppsala C')):
        async with board(page, width=390, height=844, setup={'hang': ['departures']}) as t:
            check('%s: the arrows lead to the other way' % page[:-5], await t.js("[$1('.sl-swap').href.split('/').pop(), $1('.sl-swap').getAttribute('aria-label')]") == [other, words])
            check('%s: a reader is told that the list is being fetched' % page[:-5], await t.js("$1('#sl-body').getAttribute('aria-busy')") == 'true')
            await t.js('__sl.hang = []')
            await t.live(16)
            check('... and when it is there', await t.js("$1('#sl-body').getAttribute('aria-busy')") == 'false')
            await t.js("__press('#sl-gear'); $1('#sl-dark').click()")
            check('on a phone the colours are chosen in the settings', await t.js("document.documentElement.getAttribute('data-theme') + $1('#sl-dark').checked") == 'darktrue' and await t.js("localStorage.getItem('kvot-theme')") == 'dark')
            await t.js("$1('#sl-dark').click()")
            check('... and back', await t.js("document.documentElement.getAttribute('data-theme')") == 'light')
            quiet(t, 'the head')
    async with board(width=390, height=844, runs=False, storage={'kvot-theme': 'dark'}) as t:
        await t.js("__press('#sl-gear')")
        check('... which show the ones there are', await t.js("document.documentElement.getAttribute('data-theme') + $1('#sl-dark').checked") == 'darktrue')


# ── The way there ───────────────────────────────────────────────────────────
async def the_way_there():
    async with board() as t:
        r = await read(t)
        check('of when to leave nothing is said until the way is told', 'Leave by' not in r['next']['times'] and not any('leave' in x['time'] for x in r['rest']))
        await t.js("__press('#sl-gear')")
        check('the settings open under the head', await t.js("__on($1('#sl-settings')) && $1('#sl-gear').getAttribute('aria-expanded') === 'true'"))
        await t.js("(() => { const s = $1('#sl-walk'); s.value = '8'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()")
        r = await read(t)
        check('eight minutes from the station: when to leave for the next train, and for each after it', r['next']['times'].get('Leave by') == '20:56 in 19 min' and [x['time'] for x in r['rest']] == ['21:34 leave 21:26', '22:04 leave 21:56'], (r['next']['times'], [x['time'] for x in r['rest']]))
        await t.live(20 * 60 + 5)
        r = await read(t)
        check('... now', r['next']['times'].get('Leave by') == '20:56 now', r['next']['times'])
        await t.live(3 * 60)
        r = await read(t)
        check('... and what is too late is said to be', r['next']['times'].get('Leave by') == '20:56 3 min ago', r['next']['times'])
        check('it is kept for this station', await t.js("localStorage.getItem('kvot.sl.walk.9509')") == '8' and await t.js("localStorage.getItem('kvot.sl.walk.6086')") is None)
        await t.js("$1('#sl-walk').focus()")
        await t.key('Escape', vk=27)
        check('Escape in the settings closes them', await t.js("!__on($1('#sl-settings')) && document.activeElement.id === 'sl-gear'"))
        await t.js("__press('#sl-gear'); (() => { const s = $1('#sl-walk'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()")
        r = await read(t)
        check('taken away again, nothing is left of it', 'Leave by' not in r['next']['times'] and await t.js("localStorage.getItem('kvot.sl.walk.9509')") is None)
        quiet(t, 'the way there')
    async with board(storage={'kvot.sl.walk.9509': '33', 'kvot.sl.walk.6086': 'x'}, setup={'late': {'2266': 9}}) as t:
        r = await read(t)
        await t.js("__press('#sl-gear')")
        check('told on an earlier visit it is there at once, by the forecast of a late train', r['next']['times'].get('Leave by') == '20:40 in 3 min' and await t.js("$1('#sl-walk').value") == '33', (r['next']['times'], await t.js("$1('#sl-walk').value")))
    async with board('uppsala.html', storage={'kvot.sl.walk.9509': '8', 'kvot.sl.walk.6086': 'x'}) as t:
        check('and the other station has its own', 'Leave by' not in (await read(t))['next']['times'])


# ── One train ───────────────────────────────────────────────────────────────
async def one_train():
    async with board(at='2026-12-22T20:50:00', setup={'late': {'2268': 3}}) as t:
        # Pressed in the middle of its line, not on the arrow.
        at = await t.js("(() => { const r = $1('#sl-rest > li .sl-row').getBoundingClientRect(); return [r.left + r.width * 0.4, r.top + r.height / 2]; })()")
        await t.press(*at)
        await t.live(3)
        r = await read(t)
        p = await t.js('__trip.paints[__trip.paints.length - 1]')
        check('... and is no step to go back over', await t.js('history.length') == 2, await t.js('history.length'))
        check('a train is opened by pressing its line anywhere', r['rest'][0]['open'] and r['rest'][0]['panel'] and not r['next']['open'], [x['open'] for x in r['rest']])
        check('its panel is given the train, its ride and its address', p['number'] == p['leg'] == '2268' and p['to'] == 'Uppsala C' and p['link'].endswith('/solna.html#train=2268@202612222134') and r['hash'] == '#train=2268@202612222134', p)
        n = await t.js('__trip.paints.length')
        await t.live(20)
        check('... and painted every second', await t.js('__trip.paints.length') - n >= 20, await t.js('__trip.paints.length') - n)
        await t.js("$1('.sl-panel-close').focus()")
        await t.live(15 * 60)
        r = await read(t)
        check('it moves up with its train when the one before has gone, and the keyboard with it', r['next']['panel'] and r['next']['open'] and r['next']['times']['Scheduled'] == '21:34' and r['focus'].endswith('sl-panel-close'), (r['next'], r['focus']))
        await t.live(23 * 60)
        check('once it has set out its panel is given its place', await t.js('__trip.paints[__trip.paints.length - 1].fix') == '2268' and await t.js("__asked.some(([, u]) => u.includes('number=2268'))"), await t.js('__trip.paints[__trip.paints.length - 1]'))
        check('the diagram marks it', await t.js("!!$1('.sl-train-marked') && $1('.sl-train-marked').dataset.key.endsWith('2268')"))
        await t.live(10 * 60)
        r = await read(t)
        check('gone, it stands above the next train under its own name', r['apart'] == '21:34 to Uppsala C' and not r['next']['panel'] and r['next']['times']['Scheduled'] == '22:04' and r['hash'] == '#train=2268@202612222134', (r['apart'], r['next']['times']))
        async def alone(seconds):
            """What is asked about it by itself, its place and its stops."""
            n = await t.js("[__count('number=2268'), __count('journeyplanner')]")
            await t.live(seconds)
            m = await t.js("[__count('number=2268'), __count('journeyplanner')]")
            return [b - a for a, b in zip(n, m)]
        got = await alone(60)
        check('... still with its place, which the drawing\'s own question brings as long as it is on it', await t.js('__trip.paints[__trip.paints.length - 1].fix') == '2268' and got[0] == 0, got)
        await t.live(5 * 60)
        got = await alone(120)
        check('... and past that a question of its own, every ten seconds, and one a minute for its stops', await t.js('__trip.paints[__trip.paints.length - 1].fix') == '2268' and 11 <= got[0] <= 13 and 3 <= got[1] <= 5, got)
        await t.js('__trip.over = true')
        await t.live(5)
        got = await alone(120)
        check('... until it is there: then nothing more is asked about it', got[0] == 0 and got[1] <= 3 and (await read(t))['apart'], got)
        clears = await t.js('__trip.clears')
        await t.js("$1('.sl-panel-close').click()")
        r = await read(t)
        check('closed, its panel, its address and its mark are gone', r['apart'] is None and not r['hash'] and not await t.js("!!$1('.sl-panel')") and not await t.js("!!$1('.sl-train-marked')") and await t.js('__trip.clears') > clears, (r['apart'], r['hash']))
        await t.js("__trip.over = false; __press('#sl-next .sl-open')")
        await t.live(1)
        clears = await t.js('__trip.clears')
        await t.js("__press('#sl-rest .sl-open')")
        await t.live(1)
        r = await read(t)
        check('one is open at a time, and the panel is emptied of the one before', not r['next']['open'] and r['rest'][0]['open'] and await t.js("document.querySelectorAll('.sl-panel').length") == 1 and await t.js('__trip.clears') == clears + 1, r['next']['open'])
        await t.js("$1('.sl-panel-close').focus()")
        await t.key('Escape', vk=27)
        r = await read(t)
        check('Escape closes it, and the keyboard is back on its line', not r['rest'][0]['open'] and await t.js("document.activeElement === $1('#sl-rest .sl-open')"), r['focus'])
        await t.js("$1('#sl-rest .sl-open').click(); $1('#sl-rest .sl-open').click()")
        r = await read(t)
        check('pressed twice it is closed again', not r['rest'][0]['open'] and not r['hash'])
        await t.js("$1('#sl-rest .sl-open').focus(); window.__of = document.activeElement.getAttribute('aria-label')")
        await t.live(31 * 60)
        check('a line that has the keyboard keeps it as its train moves up', await t.js("document.activeElement === $1('#sl-next .sl-open') && document.activeElement.getAttribute('aria-label') === __of"), await t.js('[__of, document.activeElement.outerHTML.slice(0, 160)]'))
        quiet(t, 'one train')


async def by_address():
    async def one(name, address, at, setup=None, seconds=3):
        async with board('solna.html' + address, at, setup=setup) as t:
            await t.live(seconds)
            yield_ = await read(t)
            yield_['paint'] = await t.js('__trip.paints[__trip.paints.length - 1] || null')
            if name == 'no such train' and yield_['strip']:
                await t.js("__press('#sl-strip-button')")
                yield_['then'] = await read(t)
            if name == 'one to come':
                await t.js("location.hash = '#train=2270@202612222204'")
                await t.live(1)
                yield_['then'] = await read(t)
            quiet(t, 'an address of ' + name, ['429'])
            return yield_
    listed, gone, later, none, nonsense, refused_ = await asyncio.gather(
        one('one to come', '#train=2268@202612222134', '2026-12-22T21:10:00'),
        one('one that has gone', '#train=2266@202612222104', '2026-12-22T21:20:00'),
        one('one on another day', '#train=2202@202612230504', '2026-12-22T21:20:00'),
        one('no such train', '#train=2999@202612222111', '2026-12-22T21:20:00'),
        one('nonsense', '#train=<b>x</b>', '2026-12-22T21:20:00'),
        one('a train while the planner refuses', '#train=2266@202612222104', '2026-12-22T21:20:00', {'fail': {'trips': 99}}, 8))
    check('an address opens its train in the list', listed['next']['panel'] and listed['next']['times']['Scheduled'] == '21:34' and listed['paint']['number'] == '2268', listed['next'])
    check('... and another address typed over it the other one', listed['then']['rest'][0]['panel'] and not listed['then']['next']['panel'], listed['then']['rest'])
    check('one that has left is found and stands above the list', gone['apart'] == '21:04 to Uppsala C' and gone['paint']['leg'] == '2266' and gone['paint']['fix'] == '2266', (gone['apart'], gone['paint']))
    check('one on another day with its day', later['apart'] == '05:04 to Uppsala C tomorrow', later['apart'])
    check('one that is not there is said not to be', none['strip'] == 'The train in the link, the 21:11, was not found.' and none['apart'] is None, (none['strip'], none['apart']))
    then = none.get('then', none)
    check('... and OK takes that and the address away', not then['strip'] and not then['hash'], then['hash'])
    check('nonsense opens nothing and says nothing', nonsense['apart'] is None and not nonsense['strip'] and nonsense['next'], nonsense['strip'])
    check('a planner that does not answer about it is told of', refused_['strip'] == 'The journey planner did not answer about the train in the link.', refused_['strip'])


CHIP = """(() => { const g = [...document.querySelectorAll('.sl-train')].find((e) => e.dataset.key.endsWith('%s')); return g || null; })()"""


async def on_the_diagram():
    """2266 leaves Solna at 21:04 and is on the drawing until 21:09; 2268 is on it from 21:27."""
    async def middle(t, number):
        return await t.js("(() => { const g = %s, b = g.querySelector('.sl-train-body').getBoundingClientRect(); g.scrollIntoView({ block: 'center' }); const c = g.querySelector('.sl-train-body').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; })()" % (CHIP % number))
    async with board(at='2026-12-22T21:06:30') as t:
        await t.live(3)
        await t.press(*await middle(t, '2266'))
        await t.live(1)
        r = await read(t)
        check('a train that has left is opened from the diagram, above the list', r['apart'] == '21:04 to Uppsala C' and r['hash'] == '#train=2266@202612222104', (r['apart'], r['hash'], r['strip']))
        check('... with the keyboard in its panel', r['focus'].endswith('sl-panel-close'), r['focus'])
        await t.press(*await middle(t, '2266'))
        await t.live(1)
        check('pressed again it stays open', (await read(t))['apart'] == '21:04 to Uppsala C')
        await t.js("$1('.sl-panel-close').click()")
        check('closed, the keyboard is on the train in the diagram again', await t.js("document.activeElement === %s" % (CHIP % '2266')), await t.js("document.activeElement.outerHTML.slice(0, 90)"))
        await t.key('Enter', vk=13)
        await t.live(1)
        check('Enter opens it as well', (await read(t))['apart'] == '21:04 to Uppsala C')
        await t.js("$1('.sl-panel-close').click(); __sl.fail = { trips: 3 }")
        await t.press(*await middle(t, '2266'))
        await t.live(0.05)
        check('it is marked at once, before the planner has answered', await t.js("!!$1('.sl-train-marked') && $1('.sl-train-marked').dataset.key.endsWith('2266')"))
        await t.live(6)
        r = await read(t)
        check('a planner that does not answer about it is told of, and the mark is gone', r['strip'] == 'The journey planner did not answer about that train.' and r['apart'] is None and not await t.js("!!$1('.sl-train-marked')"), (r['strip'], r['apart']))
        await t.js("__press('#sl-strip-button'); window.__noTrips = true")
        await t.press(*await middle(t, '2266'))
        await t.live(1)
        r = await read(t)
        check('one that the planner does not know is said not to be found', r['strip'] == 'That train was not found.', r['strip'])
        # The first answer to come is not always the last one asked for.
        await t.js("__press('#sl-strip-button'); window.__noTrips = false; __sl.fail = { trips: 2 }")
        await t.press(*await middle(t, '2266'))
        await t.live(0.1)
        await t.js("__press('#sl-next .sl-open')")
        await t.live(8)
        r = await read(t)
        check('a train opened while another is looked for stays open', r['apart'] is None and r['next']['panel'] and r['hash'] == '#train=2268@202612222134', (r['apart'], r['hash']))
        await t.js("$1('.sl-panel-close').click()")
        await t.live(23 * 60)
        await t.press(*await middle(t, '2268'))
        await t.live(1)
        r = await read(t)
        check('one that is listed is opened in the list', r['next']['panel'] and r['apart'] is None and r['next']['times']['Scheduled'] == '21:34', (r['next'], r['apart']))
        quiet(t, 'on the diagram', ['429'])
    # Without a panel to open there is nothing to press.
    async with board(at='2026-12-22T21:06:30', before="Object.defineProperty(window, 'KVOT_SL_TRIP', { value: undefined, configurable: true, writable: false });") as t:
        await t.live(3)
        check('without the script of the opened train nothing is offered', await t.js("!document.querySelector('.sl-train[role=button]') && ![...document.querySelectorAll('.sl-open')].some(__on)"))
        quiet(t, 'without a panel')


async def brought_into_view():
    """In a window lower than the board, what is opened is where it can be seen."""
    # The site's header and footer lie over the edges of the window, where they are shown.
    seen = """(() => { const b = $1('%s').getBoundingClientRect(), over = (s) => { const e = document.querySelector(s); return getComputedStyle(e).display === 'none' ? null : e.getBoundingClientRect(); };
      const top = (over('header') || { bottom: 0 }).bottom, foot = (over('footer') || { top: innerHeight }).top; return [b.height > 20 && b.top >= top && b.bottom <= foot, b.top, b.bottom, top, foot]; })()"""

    async def one(width, height):
        async with board(width=width, height=height) as t:
            top = "$1('.content').scrollTop = 0; scrollTo(0, 0);"
            await t.js(top + "$1('#sl-rest > li:nth-child(2) .sl-open').click()")
            await t.live(1)
            r = await t.js(seen % '.sl-panel')
            check('%d by %d: a train opened low in the window is brought into view, clear of what lies over it' % (width, height), r[0], r)
            await t.js("$1('.sl-panel-close').click(); %s $1('#sl-when-button').click()" % top)
            await t.live(2)
            r = await t.js(seen % '#sl-when')
            check('... and so are the trains of another time, when they are there', r[0] and len((await read(t))['when']) == 3, r)
            quiet(t, 'brought into view')
    await asyncio.gather(one(1000, 420), one(390, 480))


# ── A reminder ──────────────────────────────────────────────────────────────
REMIND = "__press('#sl-next .sl-open'); __press('.sl-panel-remind')"
HIDE = "(() => { Object.defineProperty(document, 'hidden', { get: () => %s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return document.hidden; })()"


async def a_reminder():
    async with board() as t:
        title = await t.js('document.title')
        await t.js("__press('#sl-next .sl-open')")
        check('an open train offers a reminder ten minutes before it goes', await t.js("__words($1('.sl-panel-remind'))") == 'Remind me at 20:54', await t.js("__words($1('.sl-panel-remind'))"))
        await t.js("__press('.sl-panel-remind')")
        r = await read(t)
        check('set, it stands over the list, and the browser is asked for its notifications once', r['strip'] == 'Reminder at 20:54 for the 21:04' and await t.js("__words($1('.sl-panel-remind'))") == 'Take the reminder off' and await t.js('__heard.asked') == 1 and await t.js("$1('.sl-panel-remind').getAttribute('aria-pressed')") == 'true', r['strip'])
        check('... with what it takes', await t.js("__words($1('.sl-panel-hint'))") == 'It comes if this page is left open; on a phone the page also has to stay on the screen.')
        await t.live(17 * 60 + 25)
        check('it does not come early', await t.js('__heard.notes.length + __heard.tones + __heard.buzz') == 0, await t.js('__heard'))
        await t.live(10)
        r, heard = await read(t), await t.js('__heard')
        check('it comes by a notification, a sound and a buzz, once', [n[:2] for n in heard['notes']] == [['The 21:04 goes in 10 min', 'To Uppsala C, platform 3.']] and heard['tones'] == 4 and heard['buzz'] == 1, heard)
        check('... on the page and in the tab\'s title', r['strip'].startswith('The 21:04 goes in 10 min') and r['title'] == 'The 21:04 goes in 10 min' and await t.js("$1('#sl-strip').classList.contains('sl-strip-due')"), (r['strip'], r['title']))
        await t.live(120)
        r = await read(t)
        check('... where its minutes go on being right, without a second signal', r['strip'].startswith('The 21:04 goes in 8 min') and await t.js('__heard.notes.length') == 1, r['strip'])
        await t.js("__press('#sl-strip-button')")
        r = await read(t)
        check('OK puts it away', not r['strip'] and r['title'] == title, (r['strip'], r['title']))
        quiet(t, 'a reminder')


async def when_reminded():
    """Which trains a reminder is offered for, and what becomes of one that nobody answers."""
    async with board(at='2026-12-22T20:55:00', setup={'cancelled': ['2268']}) as t:
        await t.js("__press('#sl-next .sl-open')")
        check('for a train that is to be left for now none is offered', not await t.js("__on($1('.sl-panel-remind'))"))
        await t.js("__press('#sl-rest > li:nth-child(1) .sl-open')")
        check('... nor for one that is cancelled', (await read(t))['rest'][0]['off'] and not await t.js("__on($1('.sl-panel-remind'))"))
        await t.js("__press('#sl-rest > li:nth-child(2) .sl-open')")
        check('... but for the one after it', await t.js("__words($1('.sl-panel-remind'))") == 'Remind me at 21:54', await t.js("__words($1('.sl-panel-remind'))"))
        await t.js("__press('#sl-later'); __press('#sl-when-button')")
        await t.live(1)
        await t.js(SET % ('day', '1', 'change'))
        await t.live(1)
        await t.js("__press('#sl-when ol .sl-open')")
        check('... and not for one a day ahead', (await read(t))['when'][0]['panel'] and not await t.js("__on($1('.sl-panel-remind'))"))
        title = await t.js('document.title')
        await t.js("__press('#sl-rest > li:nth-child(2) .sl-open'); __press('.sl-panel-remind')")
        await t.live(58 * 60 + 40)
        r = await read(t)
        check('one that has come stands there until its train goes', r['strip'].startswith('The 22:04 goes in 10 min') and r['title'].startswith('The 22:04'), r['strip'])
        await t.live(12 * 60)
        r = await read(t)
        check('... and is put away by itself after that', not r['strip'] and r['title'] == title, (r['strip'], r['title']))
        quiet(t, 'when reminded')


async def reminded_of_another_time():
    """For a train found at another time, whose list is put away long before."""
    async with board() as t:
        await t.js("__press('#sl-when-button')")
        await t.live(1)
        await t.js("__press('#sl-when ol > li:nth-child(2) .sl-open'); __press('.sl-panel-remind'); __press('.sl-when-close')")
        await t.live(60)
        r = await read(t)
        check('a reminder for a train of another time stands when its list is closed', r['strip'] == 'Reminder at 22:24 for the 22:34' and not await t.js('__heard.notes'), (r['strip'], await t.js('__heard.notes')))
        await t.js("__sl.late['2272'] = 4")
        await t.live(113 * 60)
        notes = await t.js('__heard.notes.map((n) => [n[0], __hm(n[2])])')
        check('... and comes when that train, listed by then and late, is to be left for', len(notes) == 1 and notes[0][0] == 'The 22:34 goes in 10 min' and notes[0][1] in ('22:27', '22:28'), notes)
        quiet(t, 'reminded of another time')


async def reminded(name, act, want, minutes, setup=None, storage=None, answer='granted', allowed=()):
    """A reminder for the 21:04 while something happens; what is heard, and when."""
    async with board(setup=setup, storage=storage) as t:
        await t.js("__heard.answer = %s; %s" % (json.dumps(answer), REMIND))
        await t.js('window.__from = __sl.now(); 1')
        if act:
            await t.live(60)
            await t.js(act)
        await t.live(minutes * 60)
        heard, r = await t.js('__heard'), await read(t)
        notes = [[n[0], n[1], await t.js('__hm(%d) + __sl.localText(%d).slice(16)' % (n[2], n[2]))] for n in heard['notes']]
        check('a reminder, %s' % name, want(notes, heard, r), (notes, heard['tones'], heard['buzz'], r['strip']))
        quiet(t, 'a reminder, ' + name, allowed)


async def reminders():
    near = lambda at, want: abs(sum(int(v) * f for v, f in zip(at.split(':'), (3600, 60, 1))) - sum(int(v) * f for v, f in zip(want.split(':'), (3600, 60, 1)))) <= 11
    await asyncio.gather(
        reminded('with the way there told, comes when it is time to leave', None,
                 lambda n, h, r: len(n) == 1 and n[0][:2] == ['Time to leave for the 21:04', 'It goes in 8 min. To Uppsala C, platform 3.'] and near(n[0][2], '20:55:30'), 25, storage={'kvot.sl.walk.9509': '8'}),
        reminded('moves with a train that is late', "__sl.late['2266'] = 6",
                 lambda n, h, r: len(n) == 1 and n[0][:2] == ['The 21:04 goes in 10 min', 'To Uppsala C, platform 3, now expected 21:10.'] and near(n[0][2], '20:59:30'), 26),
        reminded('of a train that is cancelled, comes at once and names the next', "__sl.cancelled = ['2266']",
                 lambda n, h, r: len(n) == 1 and n[0][:2] == ['The 21:04 is cancelled', 'Next to Uppsala C: 21:34.'] and near(n[0][2], '20:37:05') and r['strip'].startswith('The 21:04 is cancelled'), 3),
        reminded('refused its notifications, still sounds and stands on the page', None,
                 lambda n, h, r: not n and h['tones'] == 4 and h['buzz'] == 1 and r['strip'].startswith('The 21:04 goes in '), 19, answer='denied'),
        reminded('on a phone, whose browser has notifications and gives a page none, sounds and stands on the page', "__heard.phone = true",
                 lambda n, h, r: not n and h['tones'] == 4 and h['buzz'] == 1 and r['strip'].startswith('The 21:04 goes in '), 19),
        reminded('out of sight, still comes in time', HIDE % 'true',
                 lambda n, h, r: len(n) == 1 and near(n[0][2], '20:53:30') and r['title'].startswith('The 21:04 goes in 1'), 20),
        reminded('while SL does not answer, goes by what was last known', "__sl.fail = { 'departures:9509': 999 }",
                 lambda n, h, r: len(n) == 1 and n[0][0] == 'The 21:04 goes in 10 min', 19, allowed=['429']),
        reminded('taken off, does not come', "$1('.sl-panel-remind').click()", lambda n, h, r: not n and not h['tones'] and not r['strip'], 25))


async def out_of_sight():
    async with board() as t:
        await t.js(REMIND)
        await t.live(30)
        await t.js(HIDE % 'true')
        n = await t.js('__asked.length')
        await t.live(10 * 60)
        asked = await t.js('__asked.slice(%d).map(([, u]) => u)' % n)
        check('out of sight with a reminder set, the home station alone is asked, once a minute', 9 <= len(asked) <= 11 and all('sites/9509/' in u for u in asked), (len(asked), asked[:3]))
        await t.js("$1('#sl-strip-button').click()")
        n = await t.js('__asked.length')
        await t.live(10 * 60)
        check('... and nothing at all once it is taken off', await t.js('__asked.length') == n, await t.js('__asked.length') - n)


async def after_a_reload():
    async with board(runs=False) as t:
        await t.js(REMIND)
        # The page is let go of and fetched again, half an hour later in its world; its last answer is too old to be used.
        kept = "sessionStorage.getItem('kvot.sl.remind.9509')"
        check('a reminder is kept in the tab', await t.js(kept) == '2266@202612222104', await t.js(kept))
        await t.js("location.reload()")
        await asyncio.sleep(0.3)
        await t.until(ARRIVALS + " && !$1('#sl-strip').hidden", 20, 'the list again')
        r = await read(t)
        check('... and there after a reload, with the train that was open', r['strip'] == 'Reminder at 20:54 for the 21:04' and r['next']['panel'], (r['strip'], r['next']['panel']))
        await t.js("localStorage.removeItem('kvot.sl.last.9509'); window.addEventListener('pagehide', () => localStorage.removeItem('kvot.sl.last.9509')); location.reload()")
        await asyncio.sleep(0.3)
        await t.until(ARRIVALS + " && !$1('#sl-strip').hidden", 20, 'the list again')
        r = await read(t)
        check('... also where the last answer was not kept', r['strip'] == 'Reminder at 20:54 for the 21:04', r['strip'])
        await t.js("__press('.sl-panel-remind')")
        check('taken off, it is not kept', await t.js(kept) is None)
        quiet(t, 'after a reload')


# ── The screen ──────────────────────────────────────────────────────────────
async def the_screen():
    async with board(idle=True) as t:
        await t.js("__press('#sl-gear'); $1('#sl-awake').click()")
        check('Keep the screen on asks for it', await t.js('__heard.locks') == 1 and await t.js("localStorage.getItem('kvot.sl.awake')") == '1')
        await t.live(40 * 60)
        r = await read(t)
        check('... and the board is then not paused for want of a touch', r['paused'] is None and r['live'] == 'Live', r['live'])
        await t.js(HIDE % 'true')
        await t.js('__heard.lock.release()')
        await t.live(60)
        n = await t.js('__heard.locks')
        await t.js(HIDE % 'false')
        await t.live(1)
        check('the browser lets go of it out of sight; back in view it is asked for again', n == 1 and await t.js('__heard.locks') == 2, (n, await t.js('__heard.locks')))
        await t.js("$1('#sl-awake').click()")
        check('taken away, it is let go', await t.js('__heard.lock') is None and await t.js("localStorage.getItem('kvot.sl.awake')") is None)
        await t.live(16 * 60)
        check('... and the board pauses again when nobody touches it', (await read(t))['paused'] == 'idle')
        quiet(t, 'the screen')
    async with board(storage={'kvot.sl.awake': '1'}, before='__heard.refuse = true;') as t:
        for _ in range(20):
            await t.js("window.dispatchEvent(new Event('pointermove')); 1")
        await t.live(1)
        once = await t.js('__heard.refused')
        await t.live(31)
        await t.js("window.dispatchEvent(new Event('pointermove')); 1")
        await t.live(1)
        check('kept from an earlier visit it is asked for at once; a refusal is not taken up at every touch', once == 1 and await t.js('__heard.refused') == 2, (once, await t.js('__heard.refused')))
        check('... and the choice stands', await t.js("(() => { __press('#sl-gear'); return $1('#sl-awake').checked; })()"))
        quiet(t, 'a refused screen lock')
    async with board(before="delete navigator.wakeLock; Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true });") as t:
        check('a browser that cannot is not offered it', await t.js("(() => { __press('#sl-gear'); return !__on($1('#sl-awake')); })()"))


# ── The last answer ─────────────────────────────────────────────────────────
async def the_last_answer():
    async with board(runs=False, setup={'late': {'2268': 4}}) as t:
        await t.js(HIDE % 'true')
        kept = json.loads(await t.js("localStorage.getItem('kvot.sl.last.9509') || 'null'")) or {'at': 0, 'answer': {'departures': []}}
        check('left, the page keeps its last answer, of this board\'s trains only', [d['destination'] for d in kept['answer']['departures']] == ['Uppsala C'] * 3 and kept['at'] == await t.js('__sl.now()'), kept['answer']['departures'][:1])
        # Some browsers only say that the page goes, not that it is out of sight.
        await t.js("localStorage.removeItem('kvot.sl.last.9509'); window.dispatchEvent(new Event('pagehide')); 1")
        check('... also when all it is told is that it goes', await t.js("!!localStorage.getItem('kvot.sl.last.9509')"))
    text = json.dumps(kept)
    async with board(at='2026-12-22T20:43:00', storage={'kvot.sl.last.9509': text}, setup={'hang': ['departures']}, first=0) as t:
        r = await read(t)
        check('opened again before SL has answered, it shows them, and from when they are', r['next'] and r['next']['count'] == '21' and r['live'] in ('Updating…', 'Last answer 20:36') and r['rest'][0]['time'] == '21:34 → 21:38', (r['live'], r['next']))
        await t.live(16)
        r = await read(t)
        check('... and that is said over the list while there is no answer', r['old'].startswith('These times are from 20:36.') and r['live'] == 'Last answer 20:36', (r['old'], r['live']))
        await t.js('__sl.hang = []')
        await t.live(40)
        r = await read(t)
        check('... until there is one', r['live'] == 'Live' and not r['old'], r['live'])
    for what, at, stored in (('older than ten minutes', '2026-12-22T20:47:00', text), ('from tomorrow', '2026-12-22T20:30:00', text), ('that is no answer', '2026-12-22T20:43:00', '{"at":1e99,"answer":'), ('of another shape', '2026-12-22T20:43:00', json.dumps({'at': kept['at'], 'answer': 7}))):
        async with board(at=at, storage={'kvot.sl.last.9509': stored}, setup={'hang': ['departures']}, first=0) as t:
            r = await read(t)
            check('an answer %s is not shown' % what, r['next'] is None and r['empty'] == 'Fetching departures…', r['next'])
            quiet(t, 'an answer ' + what)


# ── Read aloud, and by keyboard ─────────────────────────────────────────────
async def read_aloud():
    async with board(at='2026-12-22T20:55:30') as t:
        await t.js("window.__log = [$1('#sl-said').textContent]; new MutationObserver(() => __log.push($1('#sl-said').textContent)).observe($1('#sl-said'), { childList: true, characterData: true, subtree: true }); 1")
        await t.live(5 * 60)
        await t.js("__sl.late['2266'] = 4")
        await t.live(60)
        await t.live(8 * 60)
        log = await t.js('__log')
        check('read aloud is what is new: the next train, that it is late, and the one after it', log == [
            'Next train: 21:04 to Uppsala C, platform 3, in 8 min.', 'Next train: 21:04 to Uppsala C, now expected 21:08, platform 3, in 7 min.', 'Next train: 21:34 to Uppsala C, platform 3, in 25 min.'], log)
        labels = await t.js("[...document.querySelectorAll('#board button, #board select, #board input, #board a')].filter(__on).map((e) => (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.textContent).trim())")
        check('every control has a name', all(labels), labels)
        check('... the lines the train they open', 'Stops of the 21:34 to Uppsala C' in labels, labels)
        quiet(t, 'read aloud')


async def by_keyboard():
    async with board(runs=False) as t:
        await t.js("__press('#sl-gear'); document.activeElement.blur(); $1('.sl-head a, .sl-head button').focus()")
        seen, rings = [], []
        for _ in range(20):
            r = await t.js("""(() => { const e = document.activeElement; if (!e.closest('#board')) return null; const ring = (s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
              return [e.id || (e.getAttribute('class') || e.localName).split(' ').pop(), !!e.closest('#sl-track') || ring(getComputedStyle(e)) || ring(getComputedStyle(e, '::after'))]; })()""")
            if not r:
                break
            seen.append(r[0]), rings.append(r)
            await t.key('Tab', vk=9)
        check('the Tab key goes through everything there is, in the order it is read', seen[:9] == ['sl-swap', 'sl-gear', 'sl-walk', 'sl-awake', 'sl-open', 'sl-open', 'sl-open', 'sl-later', 'sl-when-button'], seen)
        check('... and shows where it is', all(r[1] for r in rings[1:]), [r for r in rings if not r[1]])
        await t.js("$1('#sl-rest .sl-open').focus()")
        await t.key('Enter', vk=13)
        r = await read(t)
        check('Enter opens the train', r['rest'][0]['open'] and r['rest'][0]['panel'], r['rest'][0])
        quiet(t, 'by keyboard')


# ── On every width ──────────────────────────────────────────────────────────
LOOK = r"""(() => {
  const vw = innerWidth, out = [], small = [], over = [], faint = [];
  const name = (e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') || e.id} "${e.textContent.trim().slice(0, 24)}"`;
  for (const e of document.querySelectorAll('.sl-wrap *')) {
    if (!__on(e) || e.closest('.sl-sr') || e.closest('.sl-track svg')) continue;
    const b = e.getBoundingClientRect();
    if (b.left < -0.5 || b.right > vw + 0.5) out.push(name(e));
  }
  /* The words of a row, piece by piece: none on another, none cut off. */
  const pieces = (row) => { const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT), all = []; while (w.nextNode()) { const n = w.currentNode; if (!n.data.trim() || !__on(n.parentElement)) continue; const r = document.createRange(); r.selectNodeContents(n);
    /* What an ellipsis takes away is not there to be read, nor to stand on anything. */
    const cell = n.parentElement.closest('.sl-row-dest'), end = cell ? cell.getBoundingClientRect().right : Infinity;
    for (const b of r.getClientRects()) if (b.width > 0 && b.left < end) all.push({ b: { left: b.left, right: Math.min(b.right, end), top: b.top, bottom: b.bottom, height: b.height }, t: n.data.trim(), e: n.parentElement, n }); } return all; };
  /* "at Uppsala C" is one line, above its time or before it. */
  const arrow = document.querySelector('.sl-hero .sl-open'), sign = document.querySelector('.sl-hero .sl-line');
  if (__on(arrow)) { const a = arrow.getBoundingClientRect(), l = sign.getBoundingClientRect(), mid = (a.top + a.bottom) / 2; if (mid < l.top || mid > l.bottom) over.push('the next train\'s arrow stands on a line of its own'); }
  for (const e of document.querySelectorAll('.sl-row-arr small')) if (__on(e) && e.getClientRects().length > 1) over.push(`"${e.textContent}" is broken in two`);
  for (const row of document.querySelectorAll('.sl-row, .sl-hero, .sl-head, .sl-strip, .sl-more, .sl-when-form, .sl-panel-bar')) {
    if (!__on(row)) continue;
    const all = pieces(row), box = row.getBoundingClientRect();
    /* A line of text is as tall as its face allows; its letters are the middle of that. */
    const top = (b) => b.top + 0.2 * b.height, foot = (b) => b.bottom - 0.2 * b.height;
    all.forEach((p, i) => {
      if (p.b.right > box.right + 1 || p.b.left < box.left - 1) over.push(`"${p.t}" leaves its line`);
      const cell = p.e.closest('.sl-row-dest');
      if (cell && p.e === cell && cell.scrollWidth > cell.clientWidth + 1) over.push(`"${p.t}" is cut off`);
      const own = p.e.closest('.sl-row-arr');
      if (own && p.b.right > own.getBoundingClientRect().right + 1) over.push(`"${p.t}" runs out of its column`);
      for (const q of all.slice(i + 1)) if (p.n !== q.n && p.b.right - q.b.left > 1 && q.b.right - p.b.left > 1 && foot(p.b) - top(q.b) > 1 && foot(q.b) - top(p.b) > 1) over.push(`"${p.t}" on "${q.t}"`);
    });
  }
  if (vw < 600) for (const e of document.querySelectorAll('#board button, #board select, #board input[type=time]')) {
    if (!__on(e)) continue;
    /* What a finger has to hit: the button, or the whole line it stands for. */
    const t = e.classList.contains('sl-open') ? e.closest('.sl-row, .sl-hero') : e, b = t.getBoundingClientRect();
    if (b.width < 40 || b.height < 40) small.push(`${name(e)} ${Math.round(b.width)}×${Math.round(b.height)}`);
    if (/SELECT|INPUT/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16) small.push(name(e) + ' has letters under 16 px');
  }
  /* Contrast of the words with what is behind them. */
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; };
  const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (e) => { const stack = []; for (let p = e; p; p = p.parentElement) stack.push(parse(getComputedStyle(p).backgroundColor)); let c = [255, 255, 255]; for (const [r, g, b, a] of stack.reverse()) c = [r, g, b].map((v, i) => v * a + c[i] * (1 - a)); return c; };
  let words = 0;
  for (const { t, e } of pieces(document.querySelector('#board'))) {
    if (e.closest('svg, option')) continue;
    words++;
    const back = behind(e), col = parse(getComputedStyle(e).color), fore = col.slice(0, 3).map((v, i) => v * col[3] + back[i] * (1 - col[3]));
    const [a, b] = [lum(fore), lum(back)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    /* A sign that is not read out is a drawing: 3:1. */
    if (ratio < (e.closest('[aria-hidden]') ? 3 : 4.5)) faint.push(`"${t.slice(0, 24)}" ${ratio.toFixed(2)}`);
  }
  const board = document.querySelector('#board').getBoundingClientRect();
  return { out, over: [...new Set(over)], small, faint: [...new Set(faint)], words, scroll: document.scrollingElement.scrollWidth - vw, board: [board.left, board.right, board.top, board.height], vw, vh: innerHeight };
})()"""


FRAME = """(() => {
  const shown = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, c = $1('.content').getBoundingClientRect(), b = $1('#board').getBoundingClientRect();
  return { site: ['header', 'footer', '.nav-toggle', '#menu', '#kvotmap'].filter(shown), intro: shown('.sl-intro'), round: parseFloat(getComputedStyle($1('#board')).borderTopLeftRadius), beside: [b.left, innerWidth - b.right], content: [c.top, c.height, innerHeight] };
})()"""


async def every_width():
    """Everything open at once, and everything unusual: late, cancelled, another platform, tomorrow, a message."""
    note = [{'message': 'Kortare tåg än vanligt, gå mot mitten av plattformen.', 'importance_level': 3, 'consequence': 'INFORMATION'}]
    setup = {'late': {'2280': 12, '2282': 2}, 'cancelled': ['2278'], 'platform': {'2280:9509': '4', '2281:6086': '4'}, 'deviations': {'2280': note, '2281': note}}
    late = dict(setup, late={'2281': 12, '2283': 2}, cancelled=['2279'])

    async def one(page, width, height, theme):
        async with board(page, '2026-12-22T23:41:00', runs=False, setup=late if page == 'uppsala.html' else setup, width=width, height=height, theme=theme, storage={'kvot.sl.walk.9509': '8', 'kvot.sl.walk.6086': '8'}) as t:
            await t.until(LISTED + " && document.querySelectorAll('#sl-rest .sl-arr-time').length", 20, 'the list')
            f = await t.js(FRAME)
            if width < 600:
                check('%s, %d px: nothing of the site is around the board, whose corners are the window\'s' % (page[:-5], width), f['site'] == [] and not f['intro'] and f['round'] == 0 and f['content'][0] == 0 and f['content'][1] == f['content'][2], f)
            else:
                check('%s, %d px: the site\'s header and footer, the introduction, and the board in its frame' % (page[:-5], width), {'header', 'footer', '.nav-toggle'} <= set(f['site']) and f['intro'] and f['round'] > 0 and min(f['beside']) > 0, f)
            for plain in (True, False):
                if not plain:
                    await t.js("__press('#sl-gear'); __press('#sl-later'); __press('#sl-when-button'); __press('#sl-next .sl-open'); __press('.sl-panel-remind'); 1")
                    await t.until("document.querySelectorAll('#sl-when ol > li').length === 3 && document.querySelectorAll('#sl-rest > li').length >= 4", 10, 'all that opens')
                await t.js('document.fonts.ready.then(() => new Promise((d) => setTimeout(d, 250)))')
                r = await t.js(LOOK)
                name = '%s, %d px, %s, %s' % (page[:-5], width, theme, 'as it opens' if plain else 'all open')
                # On the narrowest phones the longest name there is ends in an ellipsis.
                over = [x for x in r['over'] if width > 320 or x != '"Södertälje centrum" is cut off']
                check('%s: nothing sticks out, is cut off or stands on another word' % name, not r['out'] and not over and r['scroll'] <= 0, (r['out'][:3], over[:4], r['scroll']))
                check('%s: all of %d words can be read, 4.5:1 or more' % (name, r['words']), r['words'] > (18 if plain else 60) and not r['faint'], r['faint'][:6])
                if width < 600:
                    check('%s: whatever is pressed is 40 px or more' % name, not r['small'], r['small'][:5])
                    check('%s: the board is the page' % name, r['board'][0] == 0 and r['board'][1] == r['vw'] and (r['board'][2] == 0 or not plain) and r['board'][3] >= r['vh'] - 60, r['board'])
            quiet(t, name)
    await asyncio.gather(*[one(page, w, h, theme) for page in ('solna.html', 'uppsala.html') for w, h, theme in ((320, 568, 'light'), (360, 720, 'light'), (390, 1100, 'dark'), (620, 800, 'light'), (765, 900, 'dark'), (1280, 900, 'light'))])


PARTS = {'day': [lambda: all_day('solna.html'), lambda: all_day('uppsala.html')], 'seconds': [second_by_second], 'wrong': [refused, no_answer, old_answer, empty_answers, overdue, handed_on, no_network], 'others': [others_refused],
         'clocks': [clocks], 'later': [later_trains], 'when': [another_time], 'ways': [other_ways, messages, the_head], 'walk': [the_way_there], 'train': [one_train, by_address, on_the_diagram, brought_into_view],
         'reminder': [a_reminder, when_reminded, reminded_of_another_time, reminders, out_of_sight, after_a_reload], 'screen': [the_screen], 'last': [the_last_answer], 'read': [read_aloud, by_keyboard], 'width': [every_width]}

if __name__ == '__main__':
    chosen = sys.argv[1:] or list(PARTS)
    asyncio.run(together(check, *[part() for name in chosen for part in PARTS[name]]))
    check.end()
