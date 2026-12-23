"""What the SL boards ask of the network, and that they ask nothing while nobody could be looking.

Every request is one somebody's quota pays for, and the trains' positions are
asked every three seconds, so a board left on its own is a board spending money
for nothing. Three separate things stop it - a tab out of sight, the board
scrolled out of the window, a visitor who has gone quiet - and each is a
different mechanism, so each is tried on its own, by counting the requests the
page makes rather than by reading its state. And while somebody is looking: how
often each station is asked, and never all of them at once.

The world is sl-world.js's and the time the browser's own fast time, so an hour
without a touch takes a second.

    python3 resources/tests/site/test-chrome-sl-idle.py

Ports: see sl_driver.py. A few seconds.
"""
import asyncio

from sl_board import board, nothing_wrong, read
from sl_driver import Checks, together

check = Checks()

KIND = r"""window.__kinds = (from, to = Infinity) => { const n = { all: 0 };
  for (const [at, url] of __asked) { if (at < from || at >= to) continue; const s = /sites\/(\d+)\//.exec(url);
    const kind = s ? s[1] : url.includes('workers.dev') ? 'positions' : url.includes('journeyplanner') ? 'planner' : 'notices'; n[kind] = (n[kind] || 0) + 1; n.all++; }
  return n; };"""
# Answers of the stations that take 0.4 s.
LATE = r"""(() => { const fetch = window.fetch; window.fetch = (...a) => fetch(...a).then((r) => (/sites/.test(String(a[0])) ? new Promise((ok) => setTimeout(() => ok(r), 400)) : r)); })();"""
HIDDEN = "(() => { Object.defineProperty(document, 'hidden', { get: () => %s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return document.hidden; })()"


async def asked(t, seconds):
    """What is asked in the next so many seconds."""
    start = await t.js('__sl.now()')
    await t.live(seconds)
    return await t.js('__kinds(%d)' % start)


async def the_pace(page, home, others):
    name = page[:-5]
    async with board(page, before=KIND, first=0) as t:
        first = await t.js('__kinds(0)')
        check('%s: the first round asks every station of the line, the positions and nobody twice' % name,
              all(first.get(s) == 1 for s in [home] + others) and first.get('positions') == 1, first)
        await t.live(60)
        n = await asked(t, 300)
        check('%s: its own station every ten seconds' % name, 29 <= n[home] <= 31, n)
        check('%s: each of the others every thirty' % name, all(9 <= n[s] <= 11 for s in others), n)
        check('%s: %d departure requests a minute, no more' % (name, 6 + 2 * len(others)), sum(n[s] for s in [home] + others) <= 5 * (6 + 2 * len(others)) + 2, n)
        check('%s: the positions every three seconds' % name, 98 <= n['positions'] <= 102, n)
        check('%s: the planner once a minute, and when the list changes' % name, 4 <= n['planner'] <= 8, n)
        together_ = await t.js("(() => { const at = {}; for (const [ms, url] of __asked.slice(12)) if (/sites/.test(url)) { const s = Math.round(ms / 1000); at[s] = (at[s] || 0) + 1; } return Math.max(...Object.values(at)); })()")
        check('%s: after the first round its own and a third of the others at a time, no more' % name, together_ <= 1 + (len(others) + 2) // 3, together_)
        check('%s: as far ahead as SL goes, so that the last train of an evening has the first of a morning after it' % name, await t.js("__asked.every(([, u]) => !/sites/.test(u) || u.includes('transport=TRAIN&forecast=1200'))"))
        # What tells a board that it is looked at again. The page's own load and focus events come on top of the first round.
        for _ in range(12):
            k = await t.js("__count('sites/%s/')" % home)
            await t.live(1)
            if await t.js("__count('sites/%s/')" % home) > k:
                break
        TOLD = "(() => { const n = __asked.length; window.dispatchEvent(new Event('%s')); return __asked.length - n; })()"
        k = [await t.js(TOLD % e) for e in ('pageshow', 'focus', 'online')]
        check('%s: coming to the window while it is up to date asks nothing' % name, k == [0, 0, 0], k)
        k = []
        for e in ('pageshow', 'focus', 'online'):
            await t.js('__sl.set(__sl.now() + 10 * 60000)')
            k.append(await t.js(TOLD % e))
            await t.live(1.5)
        check('%s: ten minutes later each of them asks for everything, there and then: the stations, the positions and the notices' % name, k == [3 + len(others)] * 3, k)
        # A lid shut, a phone in a pocket: the timers have not run, but the time has.
        n = await t.js('__sl.set(__sl.now() + 10 * 60000), __sl.now()')
        await t.live(1.5)
        late = await t.js('__kinds(%d)' % n)
        check('%s: woken after ten minutes it asks every station at once' % name, all(late.get(s) == 1 for s in [home] + others), late)
        nothing_wrong(check, t, name)


async def out_of_sight():
    async with board(before=KIND) as t:
        await t.live(20)
        await t.js(HIDDEN % 'true')
        r, n = await read(t), await asked(t, 600)
        check('out of sight, nothing is asked', n['all'] == 0, n)
        check('... and the board says that it has paused, and why', r['live'] == 'Paused — not in view' and await t.js("$1('#board').classList.contains('sl-paused')"), r['live'])
        await t.js(HIDDEN % 'false')
        n = await asked(t, 1)
        r = await read(t)
        check('seen again it asks everything at once', all(n.get(s) == 1 for s in ('9509', '9117', '9508', '1080', '9507', 'positions')) and r['live'] == 'Live' and not await t.js("$1('#board').classList.contains('sl-paused')"), (n, r['live']))
        nothing_wrong(check, t, 'out of sight')
    # One of the others refused, and to be asked again soon: not while nobody looks.
    async with board(before=KIND, setup={'fail': {'departures:9507': 9999}}, first=0) as t:
        await t.live(3)
        before = await t.js('__kinds(0)')
        await t.js(HIDDEN % 'true')
        n = await asked(t, 1)
        await t.js(HIDDEN % 'false')
        soon = await asked(t, 3.4)
        check('a station that was refused is asked again two seconds after the board is seen again, and not before', before['9507'] == 2 and n['all'] == 0 and soon.get('9507') == 1, (before, n, soon))
        await t.js(HIDDEN % 'true')
        n = await asked(t, 600)
        check('... and not for as long as it is out of sight', n['all'] == 0, n)
        await t.js(HIDDEN % 'false')
        n = await asked(t, 4)
        check('... after which every station is asked at once, and that one two seconds later again', n['9507'] == 2 and n['9508'] == 1, n)
        await t.js("$1('#board').__slBoard.stop(); 1")
        n = await asked(t, 600)
        check('... but not by a board that is stopped', n['all'] == 0, n)
        nothing_wrong(check, t, 'out of sight, one refused', ['429'])
    # The refusals come when the board is out of sight already.
    async with board(before=KIND + LATE, setup={'fail': {'departures:9507': 9999, 'departures:1080': 9999}}, first=0) as t:
        await t.live(.2)
        await t.js(HIDDEN % 'true')
        n = await asked(t, 600)
        check('refused when it is out of sight already, a station is not asked again', n['all'] == 0, n)
        async def out():
            """Until one of the two is asked on its own; the answer takes 0.4 s, so the question is out then."""
            both = "__count('sites/1080/') + __count('sites/9507/')"
            await t.live(.5)
            k = await t.js(both)
            for _ in range(60):
                await t.live(.1)
                if await t.js(both) > k:
                    return
            raise RuntimeError('neither was asked again')

        await t.js(HIDDEN % 'false')
        await out()
        await t.js(HIDDEN % 'true')
        n = await asked(t, 600)
        check('... nor the next one, when the question that is out comes back', n['all'] == 0, n)
        # Out of sight and back while a question is out: what was going on goes on once, not twice.
        await t.js(HIDDEN % 'false')
        await out()
        start = await t.js('__sl.now()')
        await t.js(HIDDEN % 'true')
        await t.js(HIDDEN % 'false')
        await t.live(62)
        n = await t.js("""(() => { const now = __asked.filter(([at]) => at > %d), rounds = new Set(now.filter(([, u]) => u.includes('sites/9509/')).map(([at]) => at));
          return now.filter(([at, u]) => /sites\\/(1080|9507)/.test(u) && !rounds.has(at)).map(([at]) => Math.round((at - %d) / 100) / 10); })()""" % (start, start))
        check('out of sight for a moment while a question is out, the board goes on with one row of questions, not two', 4 <= len(n) <= 6, n)
        nothing_wrong(check, t, 'out of sight, two refused', ['429'])


async def noticed(t, paused):
    """Until the browser has told the board that it is in the window again, or out of it. It tells of
    that when it next draws, which on a machine at work is not at once."""
    for _ in range(100):
        if await t.js("$1('#board').__slBoard.paused") == paused:
            return
        await t.live(0.02)
        await asyncio.sleep(0.03)


async def scrolled_away():
    async with board(before=KIND, height=700) as t:
        await t.live(20)
        await t.js("document.querySelector('.content').insertAdjacentHTML('beforeend', '<div style=\"height:4000px\"></div>'); document.querySelector('.content').scrollTop = 3500; window.scrollTo(0, 3500); 1")
        await noticed(t, 'not in view')
        check('the test has scrolled the board away', await t.js("$1('#board').getBoundingClientRect().bottom") < -200, await t.js("$1('#board').getBoundingClientRect().bottom"))
        n, r = await asked(t, 600), await read(t)
        check('scrolled out of the window, nothing is asked', n['all'] == 0 and r['live'] == 'Paused — not in view', (n, r['live']))
        start = await t.js("document.querySelector('.content').scrollTop = 0; window.scrollTo(0, 0); __sl.now()")
        await noticed(t, None)
        await t.live(1)
        n = await t.js('__kinds(%d)' % start)
        check('scrolled back it asks at once', n.get('9509') == 1 and n.get('positions', 0) >= 1 and (await read(t))['live'] == 'Live', n)
        nothing_wrong(check, t, 'scrolled away')


async def left_alone():
    async with board(before=KIND, idle=True) as t:
        await t.live(14 * 60)
        before = await read(t)
        n = await asked(t, 50)
        check('a quarter of an hour without a touch it still asks', before['paused'] is None and n['9509'] >= 4, (before['live'], n))
        await t.live(30)
        r, n = await read(t), await asked(t, 3600)
        check('after that it stops, and says so', r['live'] == 'Paused — idle' and n['all'] == 0, (r['live'], n))
        await t.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 400, 'y': 300, 'button': 'none', 'clickCount': 0})
        n = await asked(t, 1)
        r = await read(t)
        check('the mouse moved over it starts it again, at once', n.get('9509') == 1 and r['live'] == 'Live' and r['next']['times']['Scheduled'] == '22:04', (n, r['live'], r['next']))
        for what in ('pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'):
            await t.live(16 * 60)
            paused = (await read(t))['paused']
            await t.js("window.dispatchEvent(new Event('%s')); 1" % what)
            n = await asked(t, 1)
            check('... and so does a %s' % what, paused == 'idle' and n.get('9509') == 1, (paused, n))
        # Left alone with a reminder set, it is waited for.
        await t.js("__press('#sl-rest .sl-open'); __press('.sl-panel-remind')")
        await t.live(16 * 60)
        paused = (await read(t))['paused']
        n = await asked(t, 5 * 60)
        check('left alone with a reminder set, its own station alone is asked, once a minute', paused == 'idle' and n['all'] == n.get('9509') and 4 <= n['all'] <= 6, (paused, n))
        # Its question of that minute gets no answer, and in those seconds somebody comes back.
        await t.js("__sl.hang = ['departures']; 1")
        for _ in range(70):
            n = await asked(t, 1)
            if n['all']:
                break
        await t.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 420, 'y': 320, 'button': 'none', 'clickCount': 0})
        back = await asked(t, 1)
        check('... and the board, woken while that question is out, asks it no second time', n['all'] == 1 and (await read(t))['paused'] is None and '9509' not in back and back['all'] >= 5, (n, back))
        await t.js('__sl.hang = []; 1')
        await t.live(20)
        check('... and is live again as soon as it is answered', (await read(t))['live'] == 'Live', (await read(t))['live'])
        nothing_wrong(check, t, 'left alone')
    async with board(before=KIND) as t:
        await t.live(3 * 3600)
        n = await asked(t, 60)
        check('a page that is meant to run unattended (idleMs 0) goes on', n['9509'] == 6 and (await read(t))['live'] == 'Live', n)


async def stopped():
    async with board(before=KIND) as t:
        await t.live(20)
        await t.js("$1('#board').__slBoard.stop(); 1")
        n = await asked(t, 600)
        check('stopped, a board asks nothing', n['all'] == 0, n)
        for e in ('pointermove', 'focus', 'online', 'pageshow'):
            await t.js("window.dispatchEvent(new Event('%s')); 1" % e)
        n = await asked(t, 60)
        check('... whatever happens in the page', n['all'] == 0, n)
        await t.js("(() => { const el = $1('#board'), cfg = el.__slBoard.config; KVOT_SL.mountBoard(el, cfg); __mount(); KVOT_SL.mountBoard(el, cfg); __mount(); return 1; })()")
        await t.live(35)
        n = await asked(t, 60)
        check('mounted twice on one element there is one board', n['9509'] == 6 and n['positions'] == 20, n)
        await t.js("$1('#board').__slBoard.stop(); 1")
        n = await asked(t, 60)
        check('... and nothing left of the first', n['all'] == 0, n)
        nothing_wrong(check, t, 'stopped')


async def without_positions():
    """A page without the Worker: on forecasts alone, and with nothing asked for the positions."""
    async with board(before=KIND + "window.__config.trainsUrl = null;") as t:
        await t.live(60)
        n, r = await t.js('__kinds(0)'), await read(t)
        check('without the positions\' address none are asked for, and the board is whole', 'positions' not in n and r['live'] == 'Live' and r['next']['times']['At Uppsala C'] == '21:52', (n, r['live']))
        nothing_wrong(check, t, 'without positions')
    async with board(before=KIND + "window.__config.trainsUrl = null;", storage={'kvot-sl-trains': 'https://stub.invalid/trains'}) as t:
        n = await t.js("__asked.filter(([, u]) => u.startsWith('https://stub.invalid/trains?bbox=')).length")
        check('... unless the browser keeps one, for trying another Worker', n == 1, n)


if __name__ == '__main__':
    asyncio.run(together(check, the_pace('solna.html', '9509', ['1080', '9117', '9508', '9507']), the_pace('uppsala.html', '6086', ['6092', '9511', '9502']),
                         out_of_sight(), scrolled_away(), left_alone(), stopped(), without_positions()))
    check.end()
