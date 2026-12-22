"""One train opened on the SL boards, in a browser: its stops, where it is among them, and sending it on.

The pages run in the made-up world of sl-world.js, whose timetable says where
every train is at any moment. A train is opened before it leaves and followed
until it is there, on both pages, by its own positions and without them, and
what the panel says and draws is held against the timetable every quarter of a
minute; an hour of that takes some seconds, in the browser's virtual time. The
other parts:

  what is said   late, another platform, how full, cancelled, what SL says of it
  not known      no answer about the stops, a place that gets old, a train the
                 planner has forgotten, a speed that is none
  sent on        copied, not let copy, a phone's own sheet
  on every width, in both themes

The rules themselves are tried in Node: test-sl-trip.js. That a train opens,
stays open and closes is the board's: test-chrome-sl-board.py.

    python3 resources/tests/site/test-chrome-sl-trip.py [part ...]

Ports: see sl_driver.py. About a quarter of a minute.
"""
import asyncio
import json
import sys

from sl_board import board, nothing_wrong
from sl_driver import Checks, together

check = Checks()

# The panel itself, where the board's test has a stand-in; and what is read of it.
PANEL = r"""
delete window.KVOT_SL_TRIP;
window.__panel = () => {
  const p = $1('.sl-panel .sl-trip'), mid = (e) => { const r = e.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
  if (!__on(p)) return null;
  const at = (s) => $1('.sl-' + s, p), box = at('stops-box'), chip = $1('.sl-stops-train i', p), rail = __on(box) && getComputedStyle(box, '::before');
  return { lead: __words(at('trip-lead')), where: __words(at('trip-where')), facts: __words(at('trip-facts')), told: __words(at('trip-told')),
    send: __words(at('trip-send')), link: __on(at('trip-link')) ? at('trip-link').value : null,
    stops: !rail ? [] : [...box.querySelectorAll('li')].map((li) => Object.assign({ time: __words($1('.sl-stop-time', li)), name: __words($1('.sl-stop-name', li)), plat: __words($1('.sl-stop-plat', li)),
      passed: li.classList.contains('sl-stop-passed'), here: { step: true, none: false }[li.getAttribute('aria-current') ?? 'none'] ?? 'neither' }, mid($1('.sl-stop-dot', li)))),
    train: __on(chip) ? Object.assign({ text: chip.textContent }, mid(chip)) : null,
    rail: rail ? box.getBoundingClientRect().left + parseFloat(rail.left) + parseFloat(rail.width) / 2 : null };
};
/* How the stops look: which are in bold and which in the quiet colour, what the colour of a time that has moved says, how far the times end from the rail's stops, and how far down the rail is quiet. */
window.__look = () => {
  const colour = (name) => { const e = document.createElement('i'); e.style.color = `var(--${name})`; $1('#board').append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const box = $1('.sl-stops-box'), behind = /^linear-gradient\((rgba?\([^)]*\)) ([\d.]+)px, (rgba?\([^)]*\))/.exec(getComputedStyle(box, '::before').backgroundImage), dots = [...box.querySelectorAll('.sl-stop-dot')].map((e) => e.getBoundingClientRect());
  window.__rail = behind && { quiet: behind[1] === colour('tl-rail'), bright: behind[3] === colour('color-kvot-bright'), rows: Number(behind[2]) / (dots[1].top + dots[1].height / 2 - dots[0].top - dots[0].height / 2) };
  const right = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; };
  return [...document.querySelectorAll('.sl-stops li')].map((li) => { const b = $1('.sl-stop-time b', li), c = b && getComputedStyle(b).color; return {
    bold: Number(getComputedStyle($1('.sl-stop-name', li)).fontWeight) >= 600, moved: !b ? '' : c === colour('sl-late') ? 'late' : c === colour('sl-warn') ? 'early' : c, quiet: [$1('.sl-stop-name', li), b || $1('.sl-stop-time', li)].every((e) => getComputedStyle(e).color === colour('text-muted')),
    gap: $1('.sl-stop-dot', li).getBoundingClientRect().left - right($1('.sl-stop-time', li)) }; });
};
/* A train between the board's two ends as the timetable has it, and how late it is: at stop k, or that part of the way on to the next, where it stands for half a minute before it leaves. */
window.__ride = (number) => {
  const cfg = $1('#board').__slBoard.config, now = __sl.now(), late = (__sl.late[number] || 0) * 60000;
  const t = __sl.trains(number).find((x) => Math.abs(x.stops[0].planned - now) < 6 * 3600000), site = (id) => t.stops.findIndex((s) => s.site === id);
  const planned = t.stops.slice(site(cfg.siteId), site(cfg.toSiteId) + 1).map((s) => s.planned), stops = planned.map((s) => s + late), last = stops.length - 1;
  let k = 0;
  while (k < last && now >= stops[k + 1] - 30000) k++;
  let j = 0;
  while (j < last && now >= stops[j + 1]) j++;
  return { now, last, k, f: k === last || now <= stops[k] ? 0 : (now - stops[k]) / (stops[k + 1] - 30000 - stops[k]), byTimes: j === last || now < stops[0] ? j : j + (now - stops[j]) / (stops[j + 1] - stops[j]),
    left: stops[0] - now, goes: stops[last] - now, planned: planned.map(__hm), times: stops.map(__hm) };
};
"""
SOUTH = ['Uppsala C', 'Knivsta', 'Arlanda C', 'Upplands Väsby', 'Rotebro', 'Norrviken', 'Häggvik', 'Sollentuna', 'Helenelund', 'Ulriksdal', 'Solna']


def open_board(page='uppsala.html', at='2026-12-22T17:31:00', setup=None, before='', **how):
    return board(page, at, setup=setup, before=PANEL + before, **how)


async def panel(t):
    return await t.js('__panel()')


OPEN_NEXT = "__press('#sl-next .sl-open')"


def rows_down(p):
    """Where the train is drawn: 2 at the third stop, 2.5 halfway from there to the next; None where it is not."""
    if not p['train']:
        return None
    y, ys = p['train']['y'], [s['y'] for s in p['stops']]
    near = min(range(len(ys)), key=lambda i: abs(ys[i] - y))
    if abs(ys[near] - y) < 0.25:
        return near
    i = near if ys[near] < y else near - 1
    return i + (y - ys[i]) / (ys[min(i + 1, len(ys) - 1)] - ys[i])


# ── From before it leaves until it is there ─────────────────────────────────
async def followed(page, number, late, silent, start, minutes):
    """Every quarter of a minute of one train's ride, against the timetable."""
    name = '%s, %s min late, %s' % (page[:-5], late, 'no position' if silent else 'by its positions')
    names = SOUTH if page == 'uppsala.html' else SOUTH[::-1]
    async with open_board(page, start, setup={'late': {number: late}, 'silent': [number] if silent else []}, width=390, height=900) as t:
        await t.js(OPEN_NEXT)
        await t.live(2)
        p, ride = await panel(t), await t.js('__ride(%s)' % json.dumps(number))
        time = lambda i: ride['planned'][i] + (' ' + ride['times'][i] if late >= 2 else '')
        check('%s: opened, every stop is there in its order, with its times' % name, [(s['name'], s['time']) for s in p['stops']] == [(n, time(i)) for i, n in enumerate(names)], [(s['name'], s['time']) for s in p['stops']])
        check('%s: ... the platform at the two ends and nowhere else' % name, [s['plat'] for s in p['stops']] == ['Pl. 3'] + [''] * 9 + ['Pl. 2' if page == 'uppsala.html' else 'Pl. 1'], [s['plat'] for s in p['stops']])
        check('%s: ... the stops on their rail, one under the other at even steps' % name, all(abs(s['x'] - p['rail']) < 0.6 for s in p['stops'])
              and max(b['y'] - a['y'] for a, b in zip(p['stops'], p['stops'][1:])) - min(b['y'] - a['y'] for a, b in zip(p['stops'], p['stops'][1:])) < 0.6, (p['rail'], [s['x'] for s in p['stops']][:3]))
        look = await t.js('__look()')
        check('%s: ... the two ends in bold, and new times in the colour of a late train' % name, [x['bold'] for x in look] == [True] + [False] * 9 + [True] and {x['moved'] for x in look} == {'late' if late >= 2 else ''}, look)
        off, words, rows, spoken, listed, between, stood, seen = [], [], [], [], [], 0, 0, 0
        for _ in range(minutes * 4):
            await t.live(15)
            p, ride, r = await panel(t), await t.js('__ride(%s)' % json.dumps(number)), await t.js('__read()')
            when, k, f = ride['times'][0] + '%+d s' % (-ride['left'] / 1000), ride['k'], ride['f']
            m = rows_down(p)
            for row in ([r['next']] if r['next'] and r['next']['panel'] else []) + [x for x in r['rest'] if x['panel']]:
                there = row['times'].get('At ' + names[-1]) if 'times' in row else row['arr'][-5:]
                if there != ride['times'][-1]:
                    listed.append((when, there, ride['times'][-1]))
            if ride['left'] > 0:
                # Until it has gone there is nothing of the way behind it.
                # The train is on the rail when it says that it stands at the first stop, and not while it is on its way there.
                if any(s['passed'] or s['here'] for s in p['stops']) or m != (0 if p['where'] == 'The train is at %s.' % names[0] else None) or (silent and p['where']):
                    off.append((when, m, 'before it has left', p['where']))
                continue
            if m is None:
                off.append((when, None, k + f))
                continue
            right = abs(m - ride['byTimes']) < 0.03 if silent else abs(m - k - f) < 0.13 or (m == k and f < 0.25) or (m == k + 1 and f > 0.75)
            if not right or abs(p['train']['x'] - p['rail']) > 0.6 or p['train']['text'] != '40':
                off.append((when, round(m, 2), round(ride['byTimes'] if silent else k + f, 2)))
            at_stop = m == int(m)
            between += not at_stop
            stood += at_stop
            if [s['passed'] for s in p['stops']] != [i < m for i in range(ride['last'] + 1)] or [s['here'] for s in p['stops']] != [at_stop and i == m for i in range(ride['last'] + 1)]:
                rows.append((when, round(m, 2), ''.join('.x'[s['passed']] for s in p['stops'])))
            if 5.2 < m < 5.8:
                look, rail = await t.js('__look()'), await t.js('__rail')
                if [x['quiet'] for x in look] != [s['passed'] for s in p['stops']] or [x['bold'] for x in look] != [False] * 10 + [True] or not (rail and rail['quiet'] and rail['bright'] and abs(rail['rows'] - m) < 0.02):
                    rows.append((when, 'how it looks', rail, m, look))
                seen += 1
            left = [int((ride['goes'] + d) // 60000) for d in (0, 1000)]
            tail = ' %d min late' % late if late >= 2 else ''
            if ride['goes'] > 1000 and m != ride['last']:
                want = {'%s to %s, there %s%s' % ('%d min' % x, names[-1], ride['times'][-1], tail) if x >= 1 else 'Now coming in to %s%s' % (names[-1], tail) for x in left}
            else:
                want = {'At %s since %s%s' % (names[-1], x, tail) for x in ([ride['times'][-1]] if ride['goes'] <= 1000 else [r['clock'][:5], ride['times'][-1]])}
            if p['lead'] not in want:
                words.append((when, p['lead'], want))
            i = int(m)
            place = 'At ' + names[i] if at_stop else 'Between %s and %s' % (names[i], names[i + 1])
            place = place if not silent else 'By SL’s forecast ' + place[0].lower() + place[1:]
            if m != ride['last'] and not (p['where'].startswith(place) and (at_stop or silent or 'km/h' in p['where'])):
                spoken.append((when, p['where'], place))
        check('%s: the train is on the rail where the timetable has it, all the way' % name, not off and between > 60 and (silent or stood > 12), (off[:4], between, stood))
        check('%s: the stops and the rail behind it are quiet, and the stop it is at is the one read out' % name, not rows and seen > 2, (rows[:4], seen))
        check('%s: how long it is still on its way, counted down, and when it is there' % name, not words, words[:3])
        check('%s: where it is, in words' % name, not spoken, spoken[:3])
        check('%s: the list says the same time for the far end while it has the train' % name, not listed, listed[:3])
        if not silent:
            # When the panel is through with the train the board asks no more about it.
            last = await t.js("Math.max(...__asked.filter(([, u]) => u.includes('number=%s')).map(([at]) => at))" % number)
            over = (last - (ride['now'] + ride['goes'])) / 1000
            check('%s: it is followed for two minutes after it has come, and no longer' % name, 110 <= over <= 125, over)
        check('%s: at the end it is there' % name, p['lead'].startswith('At %s since %s' % (names[-1], ride['times'][-1])) and all(s['passed'] for s in p['stops'][:-1]), (p['lead'], p['where']))
        nothing_wrong(check, t, name)


# ── What is said of it ──────────────────────────────────────────────────────
NOTE = 'Kortare tåg än vanligt, gå mot mitten av plattformen.'


async def what_is_said():
    lift = {'id': 'NOPTIS-77', 'type': 'stopInfo', 'properties': {'facilityType': 'LIFT'}, 'infoLinks': [{'title': 'Hissen är avstängd.'}]}
    said = lambda n, text: {'id': 'NOPTIS-%d' % n, 'type': 'lineInfo', 'properties': {}, 'infoLinks': [{'title': text}]}
    notice = {'version': 1, 'deviation_case_id': 501, 'publish': {'from': '2026-12-22T08:00:00+01:00', 'upto': '2026-12-22T23:00:00+01:00'}, 'priority': {'importance_level': 6},
              'message_variants': [{'header': 'Signalfel vid Märsta', 'details': 'Räkna med längre restid.', 'language': 'sv'}], 'scope': {}}
    setup = {'late': {'2253': 7}, 'seats': {'2253': ['FEW_SEATS', 'FEW_SEATS', 'FEW_SEATS', 'STANDING_ONLY'], '2257': 'MANY_SEATS'}, 'short': ['2253'], 'platform': {'2253:9509': '4'},
             'deviations': {'2253': [{'message': NOTE, 'importance_level': 3, 'consequence': 'INFORMATION'}]}, 'notices': [notice],
             'infos': {'2253': [lift, said(1, NOTE), said(501, 'Signalfel vid Märsta'), said(2, 'Toaletten är stängd.'), said(3, 'Toaletten är stängd.')]}, 'cancelled': ['2257']}
    async with open_board(setup=setup) as t:
        await t.js(OPEN_NEXT)
        await t.live(3)
        p = await panel(t)
        check('a platform that is another than planned is named with the one it was', p['stops'][-1]['plat'] == 'Pl. 4 not 2', p['stops'][-1]['plat'])
        check('its number, that it is short, and how full it is expected to be, from where that changes', p['facts'] == 'Train 2253 · short train · few free seats expected, standing room only from Upplands Väsby', p['facts'])
        await t.js("__press('.sl-panel-close')")
        shut = await panel(t)
        await t.js(OPEN_NEXT)
        await t.live(1)
        again = await panel(t)
        check('closed, and opened again: it is all there at once', shut is None and [again[k] for k in ('lead', 'facts', 'told')] == [p[k] for k in ('lead', 'facts', 'told')] and [s['name'] for s in again['stops']] == SOUTH, (shut, again))
        check('what SL says of the train and nowhere else is said, once', p['told'] == 'Toaletten är stängd.', p['told'])
        struck = await t.js("[...document.querySelectorAll('.sl-stops s')].every((s) => getComputedStyle(s).textDecorationLine === 'line-through') && document.querySelectorAll('.sl-stops s').length")
        check('... and the planned times are struck out at every stop', struck == 11, struck)
        await t.live(31 * 60)
        p = await panel(t)
        check('on the way, how full it is from here on', p['facts'] == 'Train 2253 · short train · standing room only expected', (p['facts'], p['where']))
        await t.js("__sl.notices = []; 1")
        await t.live(150)
        p = await panel(t)
        check('what SL has taken away from the notices, and still says of the train, is told of the train', 'Signalfel vid Märsta' in (p['told'] or '') and 'Toaletten' in p['told'], p['told'])
        await t.js("__press('#sl-before .sl-open')")
        await t.live(2)
        p = await panel(t)
        check('another train opened, nothing of the one before is left', [s['time'] for s in p['stops']][0] == '18:26' and 'Train 2257' == p['facts'] and not p['told'] and p['stops'][-1]['plat'] == 'Pl. 2', p)
        lines = await t.js("[...document.querySelectorAll('.sl-stop-time')].every((e) => getComputedStyle(e).textDecorationLine === 'line-through')")
        check('a cancelled one says so, has all its times struck out, and is nowhere', p['lead'] == 'Cancelled' and not p['where'] and p['train'] is None and lines and not any(s['passed'] or s['here'] for s in p['stops']), (p['lead'], p['where'], p['train'], lines))
        for who, words in (('departures', 'the departures'), ('trips', 'the planner')):
            await t.js("__sl.cancelled = []; 1")
            await t.live(130)
            runs = await panel(t)
            await t.js("__sl.cancelled = ['2257:%s']; 1" % who)
            await t.live(130)
            p = await panel(t)
            check('it is cancelled when only %s say%s so, and runs when nobody does' % (words, 's' if who == 'trips' else ''), 'Cancelled' not in runs['lead'] and 'many free seats' in runs['facts'] and p['lead'] == 'Cancelled' and p['facts'] == 'Train 2257', (runs['lead'], runs['facts'], p['lead'], p['facts']))
        nothing_wrong(check, t, 'what is said')
    async with open_board(setup={'late': {'2255': -3}}) as t:
        await t.js(OPEN_NEXT)
        await t.live(3)
        p, look = await panel(t), await t.js('__look()')
        check('a train that is early has its new times too, in another colour', [s['time'] for s in p['stops']][::10] == ['17:56 17:53', '18:44 18:41'] and {x['moved'] for x in look} == {'early'}, ([s['time'] for s in p['stops']], look))
        nothing_wrong(check, t, 'early')
    # An answer is text, whatever is in it.
    bad = '<img src=x onerror="window.__ran=1"><b class="planted">x</b>'
    async with open_board(setup={'platform': {'2255:9509': bad, '2255:6086': bad}, 'infos': {'2255': [said(9, bad)]}, 'late': {'2255': 3}}) as t:
        await t.js("for (const s of [__sl]) { const ask = window.fetch; window.fetch = (...a) => ask(...a).then(async (r) => { const u = String(a[0]); if (!u.includes('journeyplanner')) return r; const j = await r.json(); for (const x of j.journeys) for (const l of x.legs) for (const q of l.stopSequence.slice(1, -1)) q.parent.disassembledName = %s; return new Response(JSON.stringify(j)); }); } 1" % json.dumps(bad))
        await t.js(OPEN_NEXT)
        await t.live(70)
        p = await panel(t)
        check('whatever SL writes is shown as it stands and is never markup', p['stops'][3]['name'] == bad and bad in p['stops'][-1]['plat'] and p['told'] == bad
              and not await t.js("window.__ran || document.querySelector('.planted, #board img')"), (p['stops'][3]['name'], p['stops'][-1]['plat'], p['told']))
        nothing_wrong(check, t, 'markup')


# ── What is not known ───────────────────────────────────────────────────────
async def not_known():
    async with open_board(setup={'hang': ['trips'], 'cancelled': ['2255']}) as t:
        await t.js("__press('#sl-before .sl-open')")
        await t.live(3)
        p = await panel(t)
        check('a cancelled train whose stops have not come is said to be cancelled', p['lead'] == 'Cancelled' and not p['stops'] and p['facts'] == 'Train 2255', p)
        nothing_wrong(check, t, 'cancelled, no answer', ['429', 'AbortError', 'given up'])
    async with open_board(setup={'hang': ['trips']}, before=STANDINS) as t:
        await t.js(OPEN_NEXT)
        await t.live(3)
        p = await panel(t)
        check('while the stops are asked for it says so', p['where'] == 'Asking for its stops…' and not p['stops'] and not p['lead'] and p['facts'] == 'Train 2255', p)
        await t.js("__press('.sl-trip-send')")
        await t.live(3)
        check('... and its address can be copied all the same', await t.js('__copied === location.href && location.hash') == '#train=2255@202612221756', await t.js('__copied'))
        await t.live(15)
        p = await panel(t)
        check('... and after some seconds that nothing has come', p['where'] == 'SL’s journey planner has not told of its stops. The board goes on asking.' and p['send'] == 'Copy link', p)
        await t.js("__sl.hang = []; 1")
        await t.live(150)
        p = await panel(t)
        check('... and it does go on asking', len(p['stops']) == 11 and 'Asking' not in p['where'] and 'not told' not in p['where'], p['where'])
        nothing_wrong(check, t, 'no answer', ['429', 'AbortError', 'given up'])
    async with open_board(at='2026-12-22T17:31:00', setup={}) as t:
        await t.js("location.hash = '#train=2251@202612221656'")
        await t.live(3)
        p = await panel(t)
        speed = p['where'].partition(', ')[2]
        check('a train opened on its way is where it is, with its speed', p['where'].startswith('Between Norrviken and Häggvik, ') and speed.endswith(' km/h.'), p['where'])
        await t.js("__sl.fixes = { 2251: { speed: null } }; 1")
        await t.live(15)
        kept = await panel(t)
        await t.live(38)
        gone = await panel(t)
        check('a position without a speed: the last one stands for half a minute, and no longer', kept['where'] == p['where'] and gone['where'] == 'Between Norrviken and Häggvik.', (p['where'], kept['where'], gone['where']))
        await t.js("__sl.fixes = { 2251: { speed: 1 } }; 1")
        await t.live(75)
        texts = []
        for _ in range(16):
            await t.live(15)
            texts.append((await panel(t))['where'])
        moving = [x for x in texts if x.startswith('Between')]
        check('a train that is placed without its own speed is not said to have one, or to stand still', len(moving) >= 4 and all(x.endswith('.') and 'km/h' not in x and 'still' not in x for x in moving), texts)
        await t.js("__sl.fixes = { 2251: { speed: 0 } }; 1")
        texts = []
        for _ in range(12):
            await t.live(15)
            texts.append((await panel(t))['where'])
        check('one that says it stands, between two stations, does', any(x.startswith('Between') and x.endswith(', standing still.') for x in texts), texts)
        nothing_wrong(check, t, 'speeds')
    async with open_board(at='2026-12-22T17:28:00') as t:
        await t.js("location.hash = '#train=2253@202612221726'")
        await t.live(5)
        first = await panel(t)
        await t.js("(async () => { const [was] = (await (await fetch('https://stub.invalid/?number=2253')).json()).trains; __sl.fixes = { 2253: { lat: was.lat, lon: was.lon, at: __sl.now() } }; })()")
        await t.live(80)
        young = await panel(t)
        await t.live(20)
        old = await panel(t)
        check('a place stands for a minute and a half after its last report, and then the times are gone by', first['where'].startswith('Between Uppsala C and Knivsta, ') and young['where'].startswith('Between') and old['where'].startswith('By SL’s forecast between'), (first['where'], young['where'], old['where']))
        await t.js("__sl.forgotten = ['2253']; __sl.late = { 2253: 5 }; 1")
        await t.live(150)
        p = await panel(t)
        check('what the planner said of the train while it followed it is kept when it no longer does', p['where'].startswith('By SL’s forecast'), p['where'])
        nothing_wrong(check, t, 'a place that gets old')
    async with open_board(at='2026-12-22T17:28:00', setup={'silent': ['2253'], 'forgotten': ['2253']}) as t:
        await t.js("location.hash = '#train=2253@202612221726'")
        await t.live(3)
        p = await panel(t)
        check('a train that nobody follows is placed by the timetable, and that is said', p['where'] == 'By the timetable between Uppsala C and Knivsta.' and p['train'], (p['where'], p['train']))
        await t.live(47 * 60)
        p = await panel(t)
        check('... and is never said to have come', p['lead'] == 'It was due at Solna at 18:14.', p['lead'])
        nothing_wrong(check, t, 'forgotten')


# ── Sent on ─────────────────────────────────────────────────────────────────
STANDINS = r"""
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => { window.__copied = text; return window.__refuse ? Promise.reject(new DOMException('not let', 'NotAllowedError')) : Promise.resolve(); } } });
navigator.share = (what) => { window.__shared = what; return window.__refuse ? Promise.reject(new DOMException('closed', 'AbortError')) : Promise.resolve(); };
"""


async def sent_on():
    async with open_board(before=STANDINS, width=1000) as t:
        await t.js(OPEN_NEXT)
        await t.live(2)
        address = await t.js("location.href")
        await t.js("__press('.sl-trip-send')")
        await t.live(0.05)
        p = await panel(t)
        check('Copy link copies the address of this train, and says so', await t.js('__copied') == address and address.endswith('/uppsala.html#train=2255@202612221756') and p['send'] == 'Link copied', (await t.js('__copied'), p['send']))
        await t.live(3)
        p = await panel(t)
        check('... for a moment', p['send'] == 'Copy link' and p['link'] is None, p['send'])
        await t.js("window.__refuse = true; __press('.sl-trip-send')")
        await t.live(2)
        p = await panel(t)
        check('where it may not be copied the address is there to be copied by hand, chosen', p['link'] == address and await t.js("document.activeElement === $1('.sl-trip-link') && getSelection().toString() === __copied || $1('.sl-trip-link').selectionEnd - $1('.sl-trip-link').selectionStart === __copied.length"), p['link'])
        check('... and that is not called copied', p['send'] == 'Copy link', p['send'])
        check('the sheet a phone has is not used elsewhere', await t.js('window.__shared === undefined'))
        nothing_wrong(check, t, 'copied')
    async with open_board(address.split('/')[-1], before=STANDINS) as t:
        await t.live(2)
        p = await panel(t)
        check('the address opens the page on that train', p and p['facts'] == 'Train 2255' and len(p['stops']) == 11, p)
        nothing_wrong(check, t, 'from the address')
    async with open_board('solna.html', at='2026-12-22T17:31:00', before=STANDINS, width=390) as t:
        await t.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
        await t.js(OPEN_NEXT)
        await t.live(2)
        p = await panel(t)
        await t.js("__press('.sl-trip-send')")
        await t.live(0.05)
        what = await t.js('__shared || null')
        check('on a phone it goes by the phone\'s own sheet, with the train and when it is there in words', p['send'] == 'Send this train' and what == {'title': '17:34 Solna → Uppsala C', 'text': 'The 17:34 from Solna, at Uppsala C 18:22:', 'url': await t.js('location.href')} and await t.js('window.__copied === undefined'), (p['send'], what))
        await t.js("window.__refuse = true; __press('.sl-trip-send')")
        await t.live(1)
        p = await panel(t)
        check('... and closing the sheet is no fault', p['send'] == 'Send this train' and p['link'] is None, p)
        nothing_wrong(check, t, 'by the sheet')
    async with open_board('solna.html', at='2026-12-22T17:31:00', setup={'hang': ['trips']}, before=STANDINS, width=390) as t:
        await t.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
        await t.js(OPEN_NEXT)
        await t.live(2)
        await t.js("__press('.sl-trip-send')")
        await t.live(0.05)
        what = await t.js('__shared || null')
        check('... with less to say while its stops have not come', what == {'title': '17:34 to Uppsala C', 'url': await t.js('location.href')}, what)
        nothing_wrong(check, t, 'by the sheet, no answer', ['AbortError', 'given up'])


# ── On every width ──────────────────────────────────────────────────────────
async def every_width():
    note = 'Tåget består av färre vagnar än vanligt och kan därför vara mycket fullt; gå mot mitten av plattformen.'
    setup = {'late': {'2253': 12, '2252': 12}, 'short': ['2253', '2252'], 'platform': {'2253:9509': '4', '2253:6086': '1', '2252:9509': '4'},
             'seats': {n: ['MANY_SEATS', 'MANY_SEATS', 'FEW_SEATS', 'FEW_SEATS', 'STANDING_ONLY'] for n in ('2253', '2252')},
             'infos': {n: [{'id': 'NOPTIS-3', 'type': 'lineInfo', 'properties': {}, 'infoLinks': [{'title': note}]}] for n in ('2253', '2252')}}

    async def one(page, width, theme):
        name = '%s, %d px, %s' % (page[:-5], width, theme)
        async with open_board(page, '2026-12-22T17:46:00' if page == 'uppsala.html' else '2026-12-22T17:54:00', setup=setup, before=STANDINS + 'window.__refuse = true;', width=width, height=800, theme=theme) as t:
            await t.js("location.hash = '#train=%s'; 1" % ('2253@202612221726' if page == 'uppsala.html' else '2252@202612221734'))
            await t.live(4)
            await t.js("__press('.sl-trip-send')")
            await t.live(1)
            p, look, gaps = await panel(t), await t.seen('.sl-trip'), [x['gap'] for x in await t.js('__look()')]
            check('%s: all %d pieces of text are inside, whole and clear enough' % (name, look['words']), look['words'] > 40 and not look['out'] and not look['cut'] and not look['faint'] and look['scroll'] <= 0, look)
            r = await t.js("""(() => { const b = (s) => $1(s).getBoundingClientRect(), p = b('.sl-trip'), l = $1('.sl-trip-link'), s = b('.sl-trip-send'), box = b('.sl-stops-box');
              return { link: [b('.sl-trip-link').left >= p.left, b('.sl-trip-link').right <= p.right, parseFloat(getComputedStyle(l).fontSize)], send: [s.width, s.height], middle: (box.left + box.right) / 2 - (p.left + p.right) / 2 }; })()""")
            check('%s: the stops stand in the middle, the address has room and letters of 16 px, and a finger can hit the button' % name, abs(r['middle']) < 1 and r['link'] == [True, True, 16] and (width > 560 or r['send'][1] >= 40), r)
            check('%s: two times to a stop, and none of them reaches the rail' % name, len(p['stops'][-1]['time']) == 11 and min(gaps) >= 6, gaps)
            check('%s: the train is on its rail' % name, p['train'] and abs(p['train']['x'] - p['rail']) < 0.6 and p['stops'][0]['y'] < p['train']['y'] < p['stops'][-1]['y'], (p['train'], p['rail']))
            nothing_wrong(check, t, name)
    await asyncio.gather(*[one(page, width, theme) for page, width, theme in (('uppsala.html', 320, 'light'), ('uppsala.html', 390, 'dark'), ('uppsala.html', 1280, 'light'), ('solna.html', 320, 'dark'), ('solna.html', 700, 'dark'), ('solna.html', 390, 'light'))])
    async with open_board('uppsala.html#train=2251@202612221656', before=STANDINS, still=False) as t:
        await t.live(3)
        moves = "getComputedStyle($1('.sl-stops-train')).transitionDuration"
        a = await t.js(moves)
        await t.media(still=True)
        check('the train slides along its rail, and steps for a reader who wants less motion', a == '1s' and await t.js(moves) == '0s', (a, await t.js(moves)))
        # A quiet stretch: what has not changed is not written again.
        await t.js("window.__wrote = []; new MutationObserver((all) => { for (const m of all) __wrote.push((m.target.className || m.target.parentElement.className) + ' ' + m.type); }).observe($1('.sl-trip'), { childList: true, characterData: true, subtree: true, attributes: true }); __sl.silent = true; 1")
        await t.live(20)
        wrote = set(await t.js('__wrote'))
        check('of the stops only what has changed is written again', all(x.split(' ')[0] in ('sl-trip-lead', 'sl-trip-where', 'sl-stops-box', 'sl-stops-train') or 'sl-stop-passed' in x for x in wrote), wrote)


PARTS = {'followed': [lambda: followed('uppsala.html', '2255', 0, False, '2026-12-22T17:52:04', 55), lambda: followed('solna.html', '2254', 4, False, '2026-12-22T18:01:04', 58),
                      lambda: followed('uppsala.html', '2255', 3, True, '2026-12-22T17:57:04', 53), lambda: followed('solna.html', '2254', 0, True, '2026-12-22T18:01:04', 54)],
         'said': [what_is_said], 'unknown': [not_known], 'sent': [sent_on], 'widths': [every_width]}


async def main():
    names = sys.argv[1:] or list(PARTS)
    await together(check, *(part() for name in names for part in PARTS[name]))
    check.end()


asyncio.run(main())
