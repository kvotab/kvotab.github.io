"""The line diagram on the SL boards, in a browser: which trains it draws, where, and that all of it can be read.

The pages run in the made-up world of sl-world.js, whose timetable says where
every train is at any moment, and the drawing is held against it: through half
an hour, a step at a time, on both pages, with the trains' own positions and
without. The rest is what only a page shows: that it is there before anything
has been answered, how it follows the window's width, that nothing is stretched
or out of the panel, colours, the open train's mark, how fast a train is said
to go, which trains can be pressed and with what, and what is read out. The
rules themselves are tried in Node, at every width: test-sl-track.js. What the
board does with a train that is pressed is test-chrome-sl-board.py's.

    python3 resources/tests/site/test-chrome-sl-track.py [part ...]

Ports: see sl_driver.py. About 20 s.
"""
import asyncio
import json
import sys

from sl_driver import Checks, Tab, together

check = Checks()

# A diagram of the test's own in the board's place: the board is stopped, and
# see() asks the world for a moment and draws it, so that nothing depends on
# when the board happens to ask.
MINE = r"""(() => {
  const board = document.getElementById('board').__slBoard, cfg = board.config;
  board.stop();
  const host = document.getElementById('sl-track'), legend = document.getElementById('sl-legend');
  const opened = window.__opened = [];
  const track = KVOT_SL_TRACK.create(host, cfg, legend, (t) => opened.push([t.number, t.line, __sl.localText(+t.scheduled).slice(0, 16)])), sites = cfg.corridor.map((s) => s.siteId);
  const svg = () => host.querySelector('svg');
  const box = (e) => { const r = e.getBoundingClientRect(), o = svg().getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, w: r.width, h: r.height, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top }; };
  const read = () => ({
    width: svg().getBoundingClientRect().width, height: svg().getBoundingClientRect().height, view: svg().getAttribute('viewBox'),
    stops: [...host.querySelectorAll('.sl-stop')].map(box), names: [...host.querySelectorAll('.sl-name')].map((e) => Object.assign(box(e), { text: e.textContent })),
    words: [...host.querySelectorAll('.sl-lane-label, .sl-branch-label')].map((e) => Object.assign(box(e), { text: e.textContent })),
    stub: (() => { const p = host.querySelector('.sl-branch'); if (!p) return null; const [x, y, x2, y2] = p.getAttribute('d').match(/-?[\d.]+/g).map(Number); return { x, y, x2, y2 }; })(),
    chips: [...host.querySelectorAll('.sl-train')].map((g) => { const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(g.style.transform), l = g.querySelector('.sl-train-label');
      return { key: g.dataset.key, number: String(Number(g.dataset.key.slice(8))), line: g.querySelector('.sl-train-line').textContent, cls: g.getAttribute('class'), from: g.dataset.from, x: +m[1], y: +m[2],
        body: box(g.querySelector('.sl-train-body')), label: l.textContent, labelBox: l.textContent ? box(l) : null, title: g.querySelector('title').textContent.replace(/\. Press for its stops\.$/, ''), asks: g.querySelector('title').textContent.endsWith('. Press for its stops.'), opens: g.getAttribute('role') === 'button', forward: g.querySelector('title').textContent.includes(cfg.directionCode === 1 ? 'Södertälje' : 'Uppsala C:') }; }),
    note: document.getElementById('sl-track-note').textContent, legend: legend.textContent.trim().replace(/\s+/g, ' '),
    rails: [...host.querySelectorAll('.sl-band')].map((e) => Number(e.getAttribute('y1'))),
  });
  /* What the stations answer, as the board hands it on; window.__change may alter it. */
  const lists = async (now) => {
    const all = await Promise.all(sites.map(async (id) => { const r = await fetch(`https://transport.integration.sl.se/v1/sites/${id}/departures?transport=TRAIN&forecast=1200`); return r.ok ? (await r.json()).departures.map((d) => KVOT_SL.shape(d, now)) : null; }));
    return window.__change ? window.__change(all) : all;
  };
  /* Where the timetable has every train of these lines at this moment. */
  const truth = () => {
    const now = __sl.now(), out = {};
    const numbers = new Set();
    for (const line of cfg.lines) for (let n = 0; n < 200; n++) numbers.add(String({ 40: 2200, 41: 2600, 43: 2800 }[line] + n));
    for (const number of numbers) {
      const all = __sl.trains(number);
      for (const t of all) {
        const at = now - (__sl.late[number] || 0) * 60000, on = t.stops.filter((s) => sites.includes(s.site));
        if (cfg.oneWay && t.south) continue;
        for (let k = 0; k < on.length; k++) {
          const i = sites.indexOf(on[k].site);
          if (at >= on[k].planned - 30000 && at <= on[k].planned) out[number] = { at: i };
          else if (on[k + 1] && at > on[k].planned && at < on[k + 1].planned - 30000) out[number] = { from: i, to: sites.indexOf(on[k + 1].site), f: (at - on[k].planned) / (on[k + 1].planned - 30000 - on[k].planned) };
        }
        if (out[number]) Object.assign(out[number], { line: t.line, south: t.south });
        else if (at < on[0].planned && on[0].planned - at < 20 * 60000) out[number] = { line: t.line, south: t.south, due: Math.floor((on[0].planned - at) / 1000), first: sites.indexOf(on[0].site) };
      }
    }
    return out;
  };
  window.__mine = { track, cfg, read, truth, host, lists,
    async see(when, { positions = true, stations = true } = {}) {
      if (when) __sl.set(when);
      const now = new Date();
      const track = this.track;
      if (stations) track.takeStations(await lists(now), now);
      if (positions) {
        const r = await fetch(cfg.trainsUrl + '?bbox=' + track.bbox());
        if (r.ok) track.takeFixes((await r.json()).trains, now); else track.fixesFailed(new Error('HTTP ' + r.status));
      }
      track.render(now);
      return read();
    } };
  return true;
})()"""


async def own(tab):
    await tab.until("document.getElementById('board') && document.getElementById('board').__slBoard && document.querySelector('.sl-track svg')", 20, 'the board')
    await tab.js('document.fonts.ready.then(() => 1)')
    await tab.js(MINE)


async def see(tab, when=None, **how):
    return await tab.js('__mine.see(%s, %s)' % (json.dumps(when), json.dumps(how)))


def on_each_other(a, b):
    """Two boxes of words or shapes; the air over and under letters does not count."""
    return a['l'] < b['r'] and b['l'] < a['r'] and a['t'] + 3 < b['b'] and b['t'] + 3 < a['b']


def at_its_train(c):
    """What is written at a train is over it on the upper rail and under it on the lower."""
    says, body = c['labelBox'], c['body']
    return abs(says['x'] - body['x']) <= 15 and 0 <= (body['t'] - says['b'] if c['y'] == 66 else says['t'] - body['b']) < 14


def clock(minute, second=0):
    return '2026-12-22T%02d:%02d:%02d' % (17 + minute // 60, minute % 60, second)


async def half_an_hour(page, width, silent):
    """Every line 40 train where the timetable has it, all through half an hour."""
    late = {'2253': 6, '2252': 4}
    async with Tab(page, width, 800, setup={'at': clock(0), 'silent': True if silent else [], 'late': late}) as t:
        await own(t)
        # The minutes before, for what the diagram remembers of trains that have left a station's list.
        for minute in range(-24, 0, 4):
            await see(t, clock(60 + minute).replace('T17', 'T16') if minute < 0 else clock(minute))
        want = 'forecast' if silent else 'position'
        wrong, missing, ghosts, sides, seen, words, places, told, unlike = [], [], [], [], 0, [], [], 0, []
        # A train is on Solna's short stretch for 13 minutes, on Uppsala's for 28.
        pace = 75 if page == 'uppsala.html' else 20
        for step in range(1800 // pace + 1):
            when = clock(step * pace // 60, step * pace % 60)
            r = await see(t, when)
            truth = await t.js('__mine.truth()')
            chips = {c['number']: c for c in r['chips']}
            for number, where in truth.items():
                if where['line'] != '40' or 'due' in where:
                    continue
                c = chips.get(number)
                if not c:
                    missing.append((when, number, where))
                    continue
                seen += 1
                xs = [s['x'] for s in r['stops']]
                x = xs[where['at']] if 'at' in where else xs[where['from']] + (xs[where['to']] - xs[where['from']]) * where['f']
                lane = [o['x'] for o in r['chips'] if o['number'] != number and abs(o['y'] - c['y']) < 2]
                pushed = any(abs(o - c['x']) < 29 for o in lane)
                if abs(c['x'] - x) > (32 if pushed else max(3, width / 200)):
                    wrong.append((when, number, round(c['x'], 1), round(x, 1)))
                if page == 'uppsala.html' and (c['y'] < 80) != where['south']:
                    sides.append((when, number, c['y']))
                if c['from'] != want:
                    unlike.append((when, number, c['from'], where))
                if late.get(number) and not (c['label'].startswith('+%d min' % late[number]) and 'sl-late' in c['cls']):
                    words.append((when, number, c['label']))
                names, says = [n['text'] for n in r['names']], c['title'].split(': ', 1)[1]
                if 'at' in where and 'leaves' not in says:
                    told += 1
                    if not says.startswith('at %s, ' % names[where['at']]) or 'standing' in says or 'km/h' in says or (number not in late and c['label'] != '0 km/h'):
                        places.append((when, number, c['title'], c['label']))
                elif 'from' in where and .3 < where['f'] < .7:
                    told += 1
                    if not says.startswith('between %s and %s, ' % (names[where['from']], names[where['to']])) or 'km/h' not in says:
                        places.append((when, number, c['title'], c['label']))
            for number, c in chips.items():
                if c['line'] == '40' and number not in truth and 'sl-train-approaching' not in c['cls']:
                    # A minute at the last stop is allowed for.
                    if min(abs(c['x'] - s['x']) for s in r['stops']) > 3:
                        ghosts.append((when, number, c['x']))
        what = '%s, %d px, %s' % (page[:-5], width, 'estimated' if silent else 'reported')
        check('%s: %d places of line 40 trains are where the timetable has them' % (what, seen), seen >= 25 and not wrong, wrong[:4])
        check('%s: none is missing, and none is drawn that is not there' % what, not missing and not ghosts, (missing[:3], ghosts[:3]))
        check('%s: a late one says by how much' % what, not words, words[:4])
        check('%s: at a station it is said to be there, and has 0 km/h under it; on its way, between which two' % what, told >= 10 and not places, (told, places[:4]))
        if page == 'uppsala.html':
            check('%s: southbound above, northbound below' % what, not sides, sides[:4])
        check('%s: and every one of them is known from %s, all the way' % (what, 'the forecasts' if silent else 'its own position'), not unlike, (len(unlike), unlike[:4]))
        check('%s: no error in the page' % what, not t.errors(), t.errors()[:3])


FRESH = r"""(async (from) => {
  const { cfg, host, truth, read, lists } = __mine, home = cfg.corridor.findIndex((s) => s.siteId === cfg.siteId), last = cfg.corridor.length - 1, out = { seen: 0, wrong: [], missing: [], pressed: 0, times: [] };
  for (let second = 20; second < 1800; second += 30) {
    __sl.set(__sl.instant(from) + second * 1000);
    const told = [], track = KVOT_SL_TRACK.create(host, cfg, null, (t) => told.push([t.number, +t.scheduled])), now = new Date();
    track.takeStations(await lists(now), now);
    track.render(now);
    const r = read(), when = __sl.localText(+now).slice(11);
    for (const [number, w] of Object.entries(truth())) {
      /* No station lists a train that is on its last leg: it can only be remembered. */
      if (w.line !== '40' || 'due' in w || [w.to, w.at].some((i) => i !== undefined && !w.south && i === 0 && cfg.corridor[0].terminus)) continue;
      const c = r.chips.find((x) => x.number === number), xs = r.stops.map((s) => s.x), x = 'at' in w ? xs[w.at] : xs[w.from] + (xs[w.to] - xs[w.from]) * w.f;
      if (!c) { out.missing.push([when, number, w]); continue; }
      out.seen++;
      const near = r.chips.some((o) => o !== c && Math.abs(o.y - c.y) < 2 && Math.abs(o.x - c.x) < 29);
      if (Math.abs(c.x - x) > (near ? 32 : 6)) out.wrong.push([when, number, c.x, x]);
    }
    for (const g of host.querySelectorAll('[role=button]')) g.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    for (const [number, scheduled] of told) {
      out.pressed++;
      if (!__sl.trains(number).some((t) => t.stops.some((s) => s.site === cfg.siteId && s.planned === scheduled) && Math.abs(scheduled - now) < 3 * 3600000)) out.times.push([when, number, __sl.localText(scheduled)]);
    }
  }
  return out;
})('%s')"""


async def just_opened(page):
    """Opened at any time in half an hour, with nothing remembered and no positions: what the stations' lists alone can tell."""
    async with Tab(page, 1280, 800, setup={'at': clock(0), 'silent': True}) as t:
        await own(t)
        r = await t.js(FRESH % clock(0))
        name = page[:-5]
        check('%s: opened at any of 60 times, %d trains are where the timetable has them, those too that had passed a station before' % (name, r['seen']), r['seen'] >= 20 and not r['wrong'] and not r['missing'], (r['wrong'][:4], r['missing'][:4]))
        check('%s: and each that can be pressed is told with when it was to leave here (%d)' % (name, r['pressed']), r['pressed'] >= 60 and not r['times'], r['times'][:5])
        check('%s, opened at any minute: no error in the page' % name, not t.errors(), t.errors()[:3])


async def answers():
    """What the stations and the Worker may answer besides the plain case."""
    async with Tab('uppsala.html', 1280, 800, setup={'at': clock(30), 'late': {}}) as t:
        await own(t)
        plain = await see(t, clock(30))
        await t.js("window.__change = (all) => { const d = all[1].find((x) => x.line === '40'); all[1].push(Object.assign({}, d, { journeyId: null }), Object.assign({}, d, { journeyId: '2026122299998', line: '' }), Object.assign({}, d, { journeyId: '2026122204401', number: '4401', line: '44' })); return all; }; 1")
        r = await see(t, clock(30, 1))
        check('a departure with no number, one with no line and one of a line that is not drawn here are left out', [c['key'] for c in r['chips']] == [c['key'] for c in plain['chips']] and len(r['chips']) >= 2, [c['key'] for c in r['chips']])
        box, stations = [float(v) for v in (await t.js('__mine.track.bbox()')).split(',')], await t.js('__mine.cfg.corridor.map((s) => [s.lat, s.lon])')
        margin = [min(a for a, _ in stations) - box[0], min(b for _, b in stations) - box[1], box[2] - max(a for a, _ in stations), box[3] - max(b for _, b in stations)]
        check('positions are asked for along the whole line, and not much beyond', all(.008 < m < .02 for m in margin), (box, margin))

        # A train is believed to be where it says, so long as that is on this line.
        async def says(off, end=False):
            await t.js("""(() => { const [a, b] = __mine.cfg.corridor, kx = 111.32 * Math.cos(a.lat * Math.PI / 180), ky = 110.57, dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky, len = Math.hypot(dx, dy), off = %f;
              const [x, y] = %s ? [-dx / len * off, -dy / len * off] : [dx / 2 - dy / len * off, dy / 2 + dx / len * off];
              __sl.fixes = { 2253: { lat: a.lat + y / ky, lon: a.lon + x / kx } }; return 1; })()""" % (off, 'true' if end else 'false'))
            r = await see(t, clock(30, 30))
            return next(((c['from'], round((c['x'] - r['stops'][0]['x']) / (r['stops'][1]['x'] - r['stops'][0]['x']), 2)) for c in r['chips'] if c['number'] == '2253'), None)
        await t.js('window.__change = null; 1')
        check('a position 2 km to either side of the line, as far as the rails bend from it, is on it, halfway', [await says(2), await says(-2)] == [('position', .5)] * 2, (await says(2), await says(-2)))
        check('... one 3 km off is on other rails, and the place is estimated', (await says(3))[0] == (await says(-3))[0] == 'forecast', (await says(3), await says(-3)))
        check('... and past the end of the line there is less to give: 600 m is at the station, 900 m is not on it', [(await says(.6, True)), (await says(.9, True))[0]] == [('position', 0), 'forecast'], (await says(.6, True), await says(.9, True)))

        # The front of a train is some way from the middle of the platform.
        await t.js("__sl.fixes = { 2253: { lat: 59.7252 + 0.0024, lon: 17.7872 - 0.0025, speed: 0 } }; 1")
        c = next(c for c in (await see(t, clock(35, 40)))['chips'] if c['number'] == '2253')
        check('a train that stands 300 m short of where the station is drawn is at the station', c['from'] == 'position' and c['title'] == 'Line 40 to Södertälje centrum: at Knivsta, on time', (c['from'], c['title']))

        # One that has come to the end of the line, where nothing lists it any more.
        await t.js('__sl.fixes = {}; __sl.silent = []; 1')
        # Northbound trains leave Knivsta at :12 and :42 and are in Uppsala at :22 and :52.
        for minute in (38, 41, 46, 51):
            await see(t, clock(minute))
        r = await see(t, clock(55))
        there = [c for c in r['chips'] if c['line'] == '40' and not c['forward'] and abs(c['x'] - r['stops'][0]['x']) < 2]
        check('a train that has come to its last station stands there for as long as it says so', len(there) == 1 and there[0]['title'] == 'Line 40 to Uppsala C: at Uppsala C' and there[0]['label'] == '0 km/h', [(c['title'], c['label']) for c in r['chips']])
        await t.js('__sl.silent = true; 1')
        r = await see(t, clock(55, 10))
        check('... and without its word for it is gone a minute after it was due', not [c for c in r['chips'] if c['number'] == (there[0]['number'] if there else '')], [(c['title'], c['label']) for c in r['chips']])

        # The station the list is about did not answer: it alone knows when a train that has left was to leave.
        await t.js("__sl.silent = []; __sl.fail = { 'departures:6086': 1 }; __sl.set('%s'); __mine.track = KVOT_SL_TRACK.create(__mine.host, __mine.cfg, document.getElementById('sl-legend'), (t) => __opened.push([t.number])); 1" % clock(30))
        look = "(() => { const g = [...document.querySelectorAll('.sl-train')].find((e) => e.dataset.key.endsWith('2253')); return g && ['role', 'tabindex', 'aria-hidden', 'aria-label'].map((a) => g.getAttribute(a)); })()"
        await see(t)
        first = await t.js(look)
        await see(t, clock(30, 5))
        then = await t.js(look)
        check('a train the board cannot tell the time of is only drawn, and is a button when it can', first == ['presentation', None, 'true', None] and then == ['button', '0', None, 'Stops of the train to Södertälje centrum, between Uppsala C and Knivsta'], (first, then))
        check('answers: no error in the page', not t.errors(), t.errors()[:3])

    async with Tab('solna.html', 1280, 800, setup={'at': clock(20), 'silent': True}) as t:
        await own(t)
        # A 40 between Stockholm City and Odenplan: which one that is, the world says.
        at = await t.js("(() => { for (let s = 0; s < 1800; s += 10) { __sl.set(__sl.instant('%s') + s * 1000); const w = Object.entries(__mine.truth()).find(([, w]) => w.line === '40' && w.from === 0 && w.f > .4 && w.f < .6); if (w) return [__sl.localText(__sl.now()), w[0], __sl.localText(__sl.now() - 180000)]; } })()" % clock(20))
        await see(t, at[2])
        r = await see(t, at[0])
        c = next(c for c in r['chips'] if c['number'] == at[1])
        check('between two stations 1.6 km apart it goes at what its times say', c['label'].startswith('~') and 30 <= int(c['label'].strip('~').split()[0]) <= 45, c['label'])
        await t.js("window.__change = (all) => { all.forEach((list, k) => (list || []).forEach((d) => { if (d.number === '%s') { d.delayMin = k === 2 ? 5 : 0; if (k) d.expected = new Date(+d.expected + 150000); } })); return all; }; 1" % at[1])
        r = await see(t, at[0])
        c = next(c for c in r['chips'] if c['number'] == at[1])
        check('a train is as late as it is here, whatever the other stations say', c['label'] == '+5 min' and ', 5 min late' in c['title'], (c['label'], c['title']))
        check('... and where its times mean a long stop on the way, no walking pace is made of them', 'km/h' not in c['title'], c['title'])


async def junction():
    """A line 41 train at Upplands Väsby: on the stub to Märsta, on the right side of the station in time."""
    async with Tab('uppsala.html', 1280, 800, setup={'at': clock(20)}) as t:
        await own(t)
        # Northbound 41s are at Upplands Väsby at :04, :19, :34, :49, southbound ones at :13, :28, :43, :58.
        path = []
        for second in range(-240, 211, 30):
            m, s = divmod(34 * 60 + second, 60)
            r = await see(t, clock(m, s))
            path.append((second, next(((c['x'], c['y'], c['from'], c['title']) for c in r['chips'] if c['line'] == '41' and 'Märsta' in c['title']), None)))
        stub, x3 = r['stub'], r['stops'][3]['x']
        before = [p for s, p in path if s < 0 and p]
        check('a 41 to Märsta is not on the Märsta stub before it has called', not [p for p in before if p[2] == 'junction'], before)
        after = [(s, p) for s, p in path if 0 < s <= 150]
        check('after it has called it goes out along the stub', len(after) == 5 and all(p and p[2] == 'junction' for _, p in after)
              and all(b[1][0] < a[1][0] and b[1][1] > a[1][1] for a, b in zip(after, after[1:])), after)
        check('... to its end', after and abs(after[-1][1][0] - stub['x2']) < 1 and abs(after[-1][1][1] - stub['y2']) < 1, (after[-1:], stub))
        check('... and is gone', all(p is None for s, p in path if s > 150), [p for s, p in path if s > 150])
        check('it is never on the way to Arlanda C', not [p for _, p in path if p and p[0] < x3 - 15 and p[2] != 'junction'], path)
        check('and says which way it goes', 'leaving the line at Upplands Väsby' in after[0][1][3], after[0][1][3])
        path = []
        for second in range(-210, 61, 30):
            m, s = divmod(28 * 60 + second, 60)
            r = await see(t, clock(m, s))
            path.append((second, next(((c['x'], c['y'], c['from'], c['title']) for c in r['chips'] if c['line'] == '41' and 'Södertälje' in c['title']), None)))
        coming = [(s, p) for s, p in path if -150 <= s < 0]
        check('a 41 from Märsta comes in along it', all(p and p[2] == 'junction' for _, p in coming) and all(b[1][0] > a[1][0] for a, b in zip(coming, coming[1:]))
              and all(p is None for s, p in path if s < -150), path)
        check('... and is on the southbound rail once it has called', all(p and abs(p[1] - 66) < 1 and abs(p[0] - x3) < 6 for s, p in path if 0 <= s <= 30), path)
        # A late one on the stub: what is written at it stands beside it, on the station's side.
        await t.js("__sl.late = Object.fromEntries(Array.from({ length: 200 }, (_, n) => [2600 + n, 5])); 1")
        r = await see(t, clock(31, 30))
        c = next((c for c in r['chips'] if c['line'] == '41' and c['from'] == 'junction'), None)
        check('a late one on the stub has its minutes beside it, on the side of the station', c and c['label'] == '+5 min' and c['labelBox']['l'] >= c['body']['r'] and c['labelBox']['l'] - c['body']['r'] < 12, c and (c['label'], c['body'], c['labelBox']))

    # Line 43 leaves Stockholm City at :02 and :32 and Odenplan at :05 and :35, and is at Sundbyberg, 2.2 km from Solna, five minutes later.
    for answers in (True, False):
        async with Tab('solna.html', 1280, 800, setup={'at': clock(20)}) as t:
            await own(t)
            await t.js('window.__change = %s; 1' % ('null' if answers else '(all) => { all[1] = null; return all; }'))
            path = []
            for second in range(-240, 331, 15):
                m, s = divmod(35 * 60 + second, 60)
                r = await see(t, clock(m, s))
                path.append((second, next(((c['x'], c['y'], c['from'], c['title'].split(': ')[1]) for c in r['chips'] if c['line'] == '43' and 'approaching' not in c['cls']), None)))
            stub, x1 = r['stub'], r['stops'][1]['x']
            what = 'a 43' if answers else 'a 43 that Odenplan has said nothing of'
            check('%s is followed to Odenplan' % what, all(p and p[2] == 'position' and p[0] < x1 + 3 for s, p in path if -180 <= s <= 0) and dict(path)[0][3].split(',')[0] == 'at Odenplan', [x for x in path if -60 <= x[0] <= 30])
            check('... and is never on the way to Solna', not [p for _, p in path if p and p[2] != 'junction' and (p[0] > x1 + (r['stops'][2]['x'] - x1) * .15 or 'Solna' in p[3])], [x for x in path if x[0] > 0])
            out = [(s, p) for s, p in path if s > 0 and p]
            if answers:
                check('... but out along its stub, and gone at the end of it', [s for s, _ in out] == list(range(15, 151, 15)) and all(p[2] == 'junction' and p[3].startswith('leaving the line at Odenplan') for _, p in out)
                      and all(b[1][0] > a[1][0] and b[1][1] > a[1][1] for a, b in zip(out, out[1:])) and abs(out[-1][1][0] - stub['x2']) < 1 and abs(out[-1][1][1] - stub['y2']) < 1, (out, stub))
            else:
                check('... but gone when it has left there', len(out) <= 3 and all(p[3].split(',')[0] == 'at Odenplan' for _, p in out), out)
                # The front of a train is some way past the middle of the platform.
                await t.js("__sl.fixes = Object.fromEntries(Array.from({ length: 200 }, (_, n) => [2800 + n, { lat: 59.3434 + 0.0011, lon: 18.0459 - 0.0018, speed: 0 }])); 1")
                c = next((c for c in (await see(t, clock(34, 50)))['chips'] if c['line'] == '43' and c['from'] == 'position'), None)
                check('... which one that stands 150 m past the middle of the platform has not', c and c['title'] == 'Line 43 to Bålsta: at Odenplan', c and c['title'])
            check('the junction at Odenplan: no error in the page', not t.errors(), t.errors()[:3])


async def waiting():
    async with Tab('solna.html', 390, 700, setup={'at': clock(25), 'silent': True}) as t:
        await own(t)
        r = await see(t, clock(25, 40))
        queue = sorted((c for c in r['chips'] if 'approaching' in c['cls']), key=lambda c: -c['x'])
        truth = await t.js('__mine.truth()')
        due = sorted((v['due'], k) for k, v in truth.items() if v.get('first') == 0 and 'due' in v)
        check('on a phone two trains wait to come in, the first nearest the platform', [c['number'] for c in queue] == [k for _, k in due[:2]], ([c['title'] for c in queue], due))
        check('... with their minutes counted down', [c['label'] for c in queue] == ['%d min' % (d // 60) if d >= 60 else 'now' for d, _ in due[:2]], ([c['label'] for c in queue], due))
        check('... and said in words', [c['title'].split(': ')[1] for c in queue] == ['due at %s %s, on time' % (r['names'][0]['text'], 'in %d min' % (d // 60) if d >= 60 else 'now') for d, _ in due[:2]], [c['title'] for c in queue])
        check('... short of the platform', all(c['body']['r'] < r['stops'][0]['l'] for c in queue))
        check('the key names them while they are there', r['legend'] == 'on time late not here yet', r['legend'])
    async with Tab('uppsala.html', 390, 700, setup={'at': clock(20), 'late': {'2253': 9}}) as t:
        await own(t)
        r = await see(t, clock(29, 10))
        c = next((c for c in r['chips'] if c['number'] == '2253'), None)
        check('the next train stands at its terminus with the minutes until it leaves', c and c['label'] == '5 min' and abs(c['x'] - r['stops'][0]['x']) < 1 and c['title'].startswith('Line 40 to Södertälje centrum: at Uppsala C, leaves in 5 min, 9 min late'), c)
        await t.js("__sl.fixes = { 2253: { speed: 7 } }; 1")
        c = next((c for c in (await see(t))['chips'] if c['number'] == '2253'), None)
        check('... and no speed is told of it there, whatever its position says', c and c['label'] == '5 min' and c['title'].endswith('leaves in 5 min, 9 min late'), c)
        color = await t.js("getComputedStyle([...document.querySelectorAll('.sl-train')].find((g) => g.dataset.key.endsWith('2253')).querySelector('.sl-train-label')).fill")
        muted = await t.js("(() => { const p = document.createElement('p'); p.style.color = 'var(--text-muted)'; document.body.appendChild(p); return getComputedStyle(p).color; })()")
        check('... in grey: red minutes are minutes late', color == muted, (color, muted))
        await t.js("__sl.cancelled = ['2253']")
        r = await see(t)
        c = next((c for c in r['chips'] if c['number'] == '2253'), None)
        check('cancelled, it has no minutes, and the key says what it is', c and c['label'] == '' and 'cancelled' in r['legend'] and c['title'].endswith('cancelled'), (c, r['legend']))


async def sources():
    async with Tab('uppsala.html', 1280, 800, setup={'at': clock(10)}) as t:
        await own(t)
        r = await see(t, clock(10))
        check('the sentence read out has every train in it', len(r['chips']) >= 2 and r['note'].startswith('%d trains on this stretch. ' % len(r['chips'])) and all(c['title'] + '.' in r['note'] for c in r['chips']), r['note'])
        check('... and says that the trains report it', r['note'].endswith('The positions are reported by the trains themselves.'), r['note'])
        reported = [c['number'] for c in r['chips'] if c['from'] == 'position' and 'leaves' not in c['title']]
        await t.js("window.__first = [...document.querySelectorAll('.sl-train')].find((g) => g.dataset.from === 'position')")
        await t.js("__sl.fail.positions = 1")
        r = await see(t, clock(11))
        now = {c['number']: c['from'] for c in r['chips']}
        check('for a minute after the last answer the last positions stand', reported and all(now[n] == 'position' for n in reported), (reported, now))
        await t.js("__sl.fail.positions = 1")
        r = await see(t, clock(11, 40))
        check('then the places are estimated, and it says so', r['chips'] and all(c['from'] != 'position' for c in r['chips']) and "Live positions are unavailable, so these are estimated from SL's forecasts." in r['note'], r['note'])
        check('a train keeps its chip when its position is lost', await t.js("document.contains(window.__first)"))
        await t.js("__sl.others = [{ number: '9999', lat: 59.7, lon: 17.84, speed: 90, bearing: 150, ageSec: 3 }]")
        r = await see(t, clock(11, 50))
        check('a train that is on no departure board is left out', not [c for c in r['chips'] if '9999' in c['key'] or c['line'] == ''], [c['key'] for c in r['chips']])
        some = [c['number'] for c in r['chips'] if c['from'] == 'position' and 'leaves' not in c['title']]
        await t.js('__sl.silent = %s; 1' % json.dumps(some[:1]))
        r = await see(t, clock(11, 55))
        placed = [c for c in r['chips'] if 'leaves' not in c['title'] and 'approaching' not in c['cls']]
        live = [c for c in placed if c['from'] == 'position']
        check('where only some report theirs, it says how many', len(some) >= 2 and 0 < len(live) < len(placed) and r['note'].endswith(" %d of %d positions %s reported by the train itself, the rest estimated from SL's forecasts." % (len(live), len(placed), 'is' if len(live) == 1 else 'are')), r['note'])
        await t.js('__sl.silent = true; 1')
        r = await see(t, clock(11, 58))
        check('an answer with no train in it is an answer: estimated, and not called unavailable', r['note'].endswith(" The positions are estimated from SL's forecasts."), r['note'])
        await t.js('__sl.silent = []; __sl.fail.departures = 100')
        n = len(r['chips'])
        r = await see(t, clock(12))
        check('no answer from any station: the trains go on by what is remembered', len(r['chips']) >= n - 1 and r['chips'], (n, len(r['chips'])))
        await t.js("__sl.fail = {}; __sl.set('2026-12-22T03:00:00')")
        r = await see(t)
        check('at night: no train, and a sentence for it', r['chips'] == [] and r['note'] == 'No train on this stretch right now.', (len(r['chips']), r['note']))


async def shape(page):
    """The drawing at three widths: true shapes, all inside, readable in both themes."""
    async with Tab(page, 1280, 900, setup={'at': clock(31, 20), 'late': {'2253': 7, '2252': 3}}) as t:
        await own(t)
        shapes = {}
        for width in (1280, 390, 320):
            await t.size(width, 760)
            r = await see(t)
            shapes[width] = {(round(c['body']['w']), round(c['body']['h'])) for c in r['chips']} | {(round(s['w']), round(s['h'])) for s in r['stops']}
            panel = await t.js("document.querySelector('.sl-board').getBoundingClientRect().width")
            flat = r['names'] + r['words'] + [c['labelBox'] for c in r['chips'] if c['labelBox']] + [c['body'] for c in r['chips']]
            check('%s at %d: all of it is inside the panel' % (page, width), all(b['l'] >= 0 and b['r'] <= r['width'] + 0.5 and b['t'] >= -1 and b['b'] <= r['height'] + 1 for b in flat) and r['width'] <= panel, [b for b in flat if b['l'] < 0 or b['r'] > r['width']])
            check('%s at %d: names and words keep off the panel\'s edge' % (page, width), all(b['l'] >= 5 and b['r'] <= r['width'] - 5 for b in r['names'] + r['words']), [(b['text'], b['l'], b['r']) for b in r['names'] + r['words']])
            said, others = [c for c in r['chips'] if c['label']], [c['body'] for c in r['chips']] + r['stops'] + r['names'] + r['words']
            astray = [(c['number'], c['label'], c['labelBox'], c['body']) for c in said if c['from'] != 'junction' and not at_its_train(c)]
            over = [(c['number'], c['label'], b) for c in said for b in others if on_each_other(c['labelBox'], b)]
            check('%s at %d: what is written at a train is right over it or under it, and on nothing else' % (page, width), len(said) >= 2 and not astray and not over, (astray, over))
            hit = [(a['text'], b['text']) for i, a in enumerate(r['names'] + r['words']) for b in (r['names'] + r['words'])[i + 1:] if on_each_other(a, b)]
            check('%s at %d: no word touches another, as the browser sets them' % (page, width), not hit, hit)
            check('%s at %d: one unit is one pixel, across and down' % (page, width), r['view'] == '0 0 %d %d' % (round(r['width']), round(r['height'])), (r['view'], r['width'], r['height']))
        check('%s: chips and stops are the same size at every width' % page, len({tuple(sorted(s)) for s in shapes.values()}) == 1, shapes)
        await t.size(1280, 760)
        r = await see(t)
        check('%s: %s, every train on one, and where the lines lead' % (page, 'two rails' if page == 'uppsala.html' else 'one rail'), r['rails'] == ([66, 102] if page == 'uppsala.html' else [66]) and all(c['y'] in r['rails'] or c['from'] == 'junction' for c in r['chips'])
              and [w['text'] for w in r['words']] == (['41 Märsta', 'to Solna →', '← to Uppsala C'] if page == 'uppsala.html' else ['43 → Bålsta', 'to Uppsala C →']), (r['rails'], [w['text'] for w in r['words']]))
        old = "document.querySelector('.sl-band').__old"
        await t.js(old + ' = 1; 1')
        await t.js("document.fonts.dispatchEvent(new Event('loadingdone')); 1")
        check('%s: when the faces have come its words are measured and set again' % page, await t.js('!' + old))
        # The width changes while the board is stopped: nothing calls render, and
        # the drawing follows by itself.
        await t.size(700, 760)
        await t.until("document.querySelector('.sl-track-svg').getAttribute('viewBox').startsWith('0 0 ' + Math.round(document.querySelector('.sl-track-svg').getBoundingClientRect().width) + ' ')", 5, 'the drawing to follow the width')
        a = await t.js('__mine.read()')
        b = await see(t)
        check('%s: at a new width it is drawn again at once, trains and all' % page, [(c['key'], c['x']) for c in a['chips']] == [(c['key'], c['x']) for c in b['chips']] and a['chips'], (a['view'], [c['x'] for c in a['chips']], [c['x'] for c in b['chips']]))
        low = []
        for theme in ('light', 'dark'):
            await t.js("document.documentElement.setAttribute('data-theme', '%s')" % theme)
            low += await t.js(r"""(() => {
              const rgb = (c) => c.match(/[\d.]+/g).map(Number), lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
              const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + .05) / (y + .05); };
              const panel = getComputedStyle(document.querySelector('.sl-board')).backgroundColor, out = [];
              const test = (what, fg, bg, least) => { const r = ratio(fg, bg); if (r < least) out.push(`%s ${what} ${r.toFixed(2)}`); };
              for (const e of document.querySelectorAll('.sl-name, .sl-lane-label, .sl-branch-label, .sl-train-label')) test(e.textContent, getComputedStyle(e).fill, panel, 4.5);
              const seen = document.querySelector('.sl-train');
              for (const [line, more] of [['40', ''], ['41', ''], ['43', ''], ['other', ''], ['40', ' sl-train-approaching'], ['41', ' sl-train-approaching']]) {
                const g = seen.cloneNode(true); g.setAttribute('class', `sl-train sl-line-${line} sl-ontime${more}`); seen.parentNode.appendChild(g);
                test('number on a ' + line + more, getComputedStyle(g.querySelector('.sl-train-line')).fill, getComputedStyle(g.querySelector('.sl-train-body')).fill, 4.5);
                g.remove();
              }
              return out; })()""" % theme)
        check('%s: every word and number has contrast enough, light and dark' % page, not low, low)
        # What a reader goes by: the colour of a ring, and the key to it.
        looks = await t.js(r"""(() => {
          const hue = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return Math.max(r, g, b) - Math.min(r, g, b) < 40 ? 'grey' : g > r ? 'green' : r > 2.2 * g ? 'red' : 'amber'; };
          const seen = document.querySelector('.sl-train'), legend = document.querySelector('.sl-legend'), out = {};
          for (const [name, cls, ring] of [['on time', 'sl-line-40 sl-ontime', 'sl-ontime'], ['late', 'sl-line-40 sl-late', 'sl-late'], ['early', 'sl-line-40 sl-early', ''], ['cancelled', 'sl-line-40 sl-cancel', 'sl-cancel'], ['not here yet', 'sl-line-41 sl-ontime sl-train-approaching', 'sl-key-approaching']]) {
            const g = seen.cloneNode(true), k = document.createElement('i');
            g.setAttribute('class', 'sl-train ' + cls); seen.parentNode.append(g); k.className = 'sl-key-ring ' + ring; legend.append(k);
            const c = getComputedStyle(g.querySelector('.sl-train-body')), key = getComputedStyle(k);
            out[name] = [hue(c.stroke), c.strokeDasharray === 'none' ? 'whole' : 'dashed', c.filter === 'none' ? 'quiet' : 'glows', Number(getComputedStyle(g).opacity) < 0.5 ? 'faint' : 'clear', ring ? `${hue(key.borderTopColor)} ${key.borderTopStyle}` : ''];
            g.remove(); k.remove();
          }
          return out; })()""")
        check('%s: a ring is green on time, red when late, amber when early; dashed for a train that does not run or is not here yet; and the key says the same' % page, looks == {
            'on time': ['green', 'whole', 'glows', 'clear', 'green solid'], 'late': ['red', 'whole', 'glows', 'clear', 'red solid'], 'early': ['amber', 'whole', 'glows', 'clear', ''],
            'cancelled': ['red', 'dashed', 'quiet', 'faint', 'red dashed'], 'not here yet': ['grey', 'dashed', 'quiet', 'clear', 'grey dashed']}, looks)
        home = await t.js(r"""[...document.querySelectorAll('.sl-stations > g')].filter((g) => g.querySelector('.sl-stop')).map((g) => { const s = getComputedStyle(g.querySelector('.sl-stop')), n = getComputedStyle(g.querySelector('.sl-name'));
          return [g.querySelector('.sl-name').textContent, parseFloat(s.strokeWidth) > 2.2 && Number(n.fontWeight) >= 600, s.fill !== 'none']; })""")
        check('%s: the board\'s own station stands out from the others, and every stop covers the rails under it' % page, [n for n, strong, _ in home if strong] == [page[:-5].capitalize() + (' C' if page == 'uppsala.html' else '')] and len(home) >= 4 and all(f for _, _, f in home), home)
        check('%s: no error in the page' % page, not t.errors(), t.errors()[:3])


async def hidden():
    """A drawing made where it is not to be seen: nothing goes wrong, and it is there when it is shown."""
    async with Tab('uppsala.html', 390, 800, setup={'at': clock(10)}) as t:
        await own(t)
        await t.js("""(async () => { const { host, cfg, lists } = __mine; host.style.display = 'none'; const now = new Date();
          __mine.track = KVOT_SL_TRACK.create(host, cfg, document.getElementById('sl-legend'), () => {}); __mine.track.takeStations(await lists(now), now); __mine.track.render(now); return 1; })()""")
        check('a drawing that is not to be seen is not drawn', await t.js("document.querySelectorAll('.sl-train, .sl-stop').length") == 0)
        await t.js("__mine.host.style.display = ''; 1")
        await t.until("document.querySelectorAll('.sl-stop').length === 4 && document.querySelectorAll('.sl-train').length >= 2", 5, 'the drawing when it is shown')
        check('... and is, trains and all, as soon as it is shown', not t.errors(), t.errors()[:3])


async def marked():
    async with Tab('uppsala.html', 1000, 800, setup={'at': clock(10)}) as t:
        await own(t)
        r = await see(t, clock(10))
        number = r['chips'][0]['number']
        mark = "[...document.querySelectorAll('.sl-train')].filter((g) => getComputedStyle(g.querySelector('.sl-train-mark')).display !== 'none').map((g) => String(Number(g.dataset.key.slice(8))))"
        check('no train is marked by itself', await t.js(mark) == [])
        await t.js("__mine.track.mark(%s)" % json.dumps(number))
        check('the open train is, at once', await t.js(mark) == [number], await t.js(mark))
        await see(t, clock(10, 30))
        check('and stays so as it moves', await t.js(mark) == [number])
        await t.js("__mine.track.mark(Number(%s))" % number)
        check('the number may be a number', await t.js(mark) == [number])
        await t.js("__mine.track.mark(null)")
        check('closed, it is not', await t.js(mark) == [])


async def speeds():
    """What is said of a train's pace: a third of the positions have none, and 1 is said of a train placed without its own."""
    async with Tab('uppsala.html', 1280, 800, setup={'at': clock(31), 'fixes': {}}) as t:
        await own(t)

        async def pace(when, fix):
            await t.js('__sl.fixes = { 2253: %s }; 1' % json.dumps(fix))
            r = await see(t, when)
            c = next(c for c in r['chips'] if c['number'] == '2253')
            return c['label'], c['title']
        r = await see(t, clock(30))
        c = next(c for c in r['chips'] if c['number'] == '2253')
        own_pace = int(c['label'].split()[0])
        check('a train that says how fast it goes has that under it', c['label'] == '%d km/h' % own_pace and ', %d km/h' % own_pace in c['title'] and 80 < own_pace < 130, c['label'])
        label, title = await pace(clock(30, 10), {'speed': 1})
        check('one position without it: the last one told stands for half a minute', label == '%d km/h' % own_pace and 'about' not in title, (label, title))
        label, title = await pace(clock(31), {'speed': 1})
        say = int(label.strip('~').split()[0])
        check('... and then the pace its times give, marked as about that', label == '~%d km/h' % say and ', about %d km/h' % say in title and 80 < say < 130, (label, title))
        label, title = await pace(clock(31, 40), {'speed': None})
        check('no speed at all is the same', label.startswith('~') and 'about' in title, (label, title))
        for number in (0, 2, -1):
            label, title = await pace(clock(32, 10 + number), {'speed': number})
            check('a speed of %d is a train that stands' % number, label == '0 km/h' and title.endswith('between Uppsala C and Knivsta, standing still, on time'), (label, title))
        # On its way to Knivsta, the pace its times give is said between the stations and not at one.
        for what, fix in (('a train that does not say how fast it goes', {'speed': None}), ('a train without a position', {'number': '1'})):
            told = [(minute, second, *(await pace(clock(minute, second), fix))) for minute in range(35, 42) for second in range(0, 60, 10)]
            at, between = [[x for x in told if (', ' + word in x[3] or ': ' + word in x[3])] for word in ('at Knivsta', 'between ')]
            rolls = [x for x in at if x[2] == '' and x[3].endswith(': at Knivsta, on time')]
            check('%s: no speed is made up for it at a station' % what, rolls and all(x in rolls or x[2] == '0 km/h' for x in at), at)
            check('... and between two it has the pace its times give' if 'say' in what else '... nor is it left out on the way', len(between) >= 12 and all(x[2].startswith('~') and ', about ' in x[3] for x in between), between)
        label, title = await pace(clock(35, 20), {'number': '2253'})
        check('one that says how fast it comes in to a station has that under it', title.endswith(': at Knivsta, %s, on time' % label) and label.split()[0].isdigit() and int(label.split()[0]) > 25, (label, title))
        check('speeds: no error in the page', not t.errors(), t.errors()[:3])


MIDDLE = "(() => { const g = [...document.querySelectorAll('.sl-train')].find((e) => e.dataset.key.endsWith('%s')); g.scrollIntoView({ block: 'center' }); const c = g.querySelector('.sl-train-body').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; })()"


async def pressed():
    """Which trains can be pressed, and with what: the board's own line in its own direction, one that had left before the page was opened too."""
    for page, number, other in (('uppsala.html', '2253', '2250'), ('solna.html', '2252', None)):
        name = page[:-5]
        async with Tab(page, 390, 800, setup={'at': clock(37)}) as t:
            await own(t)
            r = await see(t, clock(37))
            can, every = {c['number'] for c in r['chips'] if c['opens']}, r['chips']
            check('%s: every train of line 40 in the board\'s direction can be pressed, and no other' % name, number in can and can == {c['number'] for c in every if c['line'] == '40' and c['forward']} and len(can) < len(every) and can == {c['number'] for c in every if c['asks']}, (sorted(can), [(c['line'], c['number'], c['asks']) for c in every]))
            where = await t.js(MIDDLE % number)
            await t.press(*where)
            left = await t.js("(() => { const x = __sl.trains('%s').map((t) => t.stops.find((s) => s.site === __mine.cfg.siteId).planned).sort((a, b) => Math.abs(a - __sl.now()) - Math.abs(b - __sl.now()))[0]; return __sl.localText(x).slice(0, 16); })()" % number)
            check('%s: pressed, it is told with its number, its line and when it was to leave here, though it had left before the page was opened' % name, await t.js('__opened') == [[number, '40', left]], (await t.js('__opened'), left))
            await t.js('__opened.length = 0')
            # A finger that comes down beside it, and one that comes down nowhere near.
            await t.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
            await t.press(where[0] - 2, where[1] + 22, touch=True)
            await t.until('__opened.length', 5, 'the finger beside the train')
            check('%s: a finger beside it is taken for it' % name, await t.js('__opened.map(([n]) => n)') == [number], await t.js('__opened'))
            await t.js('__opened.length = 0')
            bare = await t.js("(() => { const b = document.querySelector('.sl-track-svg').getBoundingClientRect(), all = __mine.read().chips.filter((c) => c.opens); for (let x = 6; x < b.width - 6; x += 4) if (all.every((c) => Math.hypot(c.x - x, c.y - (b.height - 6)) > 40)) return [b.left + x, b.bottom - 6]; })()")
            await t.press(*bare)
            check('%s: a press on the bare line opens nothing' % name, await t.js('__opened') == [], await t.js('__opened'))
            if other:
                await t.press(*await t.js(MIDDLE % other))
                check('%s: nor does one on a train going the other way' % name, await t.js('__opened') == [], await t.js('__opened'))
            stops = await t.js("[...document.querySelectorAll('#sl-track [tabindex]')].map((g) => [String(Number(g.dataset.key.slice(8))), g.getAttribute('role'), g.getAttribute('aria-label'), g.tabIndex, g.getAttribute('aria-hidden')])")
            check('%s: they are the only stops of the Tab key in the drawing, each a button with a name' % name, {x[0] for x in stops} == can and all(x[1] == 'button' and x[2].startswith('Stops of the train to ') and x[3] == 0 and x[4] is None for x in stops), stops)
            first = await t.js("(() => { const g = document.querySelector('#sl-track [tabindex]'); g.focus(); return String(Number(g.dataset.key.slice(8))); })()")
            await t.js("window.__kept = []; addEventListener('keydown', (e) => __kept.push([e.key, e.defaultPrevented])); 1")
            await t.key('Enter', vk=13)
            await t.key(' ', 'Space', vk=32)
            check('%s: Enter and the space bar press the one the keyboard is on, and do nothing else' % name, await t.js('__opened.map(([n]) => n)') == [first] * 2 and await t.js('__kept') == [['Enter', True], [' ', True]], (await t.js('__opened'), await t.js('__kept')))
            look = "(() => { const g = document.querySelector('#sl-track [tabindex]'), s = (e) => { const c = getComputedStyle(e); return [c.stroke, c.strokeWidth, c.outlineStyle, c.display]; }; return [g, ...g.children].map(s); })()"
            ring = await t.js(look)
            await t.js('document.activeElement.blur()')
            check('%s: and it is seen which that is' % name, ring != await t.js(look) and await t.js("(() => { const g = document.querySelector('#sl-track [tabindex]'); g.focus(); return [getComputedStyle(g).cursor, getComputedStyle(g.querySelector('.sl-train-mark')).display]; })()") == ['pointer', 'inline'], ring)
            await t.js('document.activeElement.blur()')
            await t.js("document.querySelector('#sl-track [tabindex]').focus()")
            key = await t.js('document.activeElement.dataset.key')
            await see(t, clock(37, 20))
            check('%s: a train keeps the keyboard as it moves' % name, key and await t.js('document.activeElement.dataset.key') == key, key)
            check('%s: what cannot be pressed is left to the sentence that is read out' % name, await t.js("[...document.querySelectorAll('.sl-train:not([tabindex])')].every((g) => g.getAttribute('aria-hidden') === 'true' && !g.hasAttribute('aria-label')) && document.querySelector('.sl-stations').getAttribute('aria-hidden') === 'true'"))
            check('%s, pressed: no error in the page' % name, not t.errors(), t.errors()[:3])


async def on_the_board():
    """The board's own diagram, with nothing of the test's in between."""
    async with Tab('uppsala.html', 390, 700, setup={'at': clock(10), 'hang': ['departures']}) as t:
        await t.until("document.querySelector('.sl-track svg .sl-stop')", 20, 'the diagram')
        a = await t.js("(() => { const s = document.querySelector('.sl-track-svg').getBoundingClientRect(); return { h: s.height, names: [...document.querySelectorAll('.sl-name')].map((e) => e.textContent), chips: document.querySelectorAll('.sl-train').length }; })()")
        check('before anything has been answered the line and its stations are there', a['names'] == ['Uppsala C', 'Knivsta', 'Arlanda C', 'Upplands Väsby'] and a['chips'] == 0, a)
        await t.js("document.fonts.dispatchEvent(new Event('loadingdone')); 1")
        check('... and may be measured again before there is a train', await t.js("document.querySelectorAll('.sl-stop').length") == 4 and not t.errors(), t.errors()[:3])
    async with Tab('uppsala.html', 390, 700, setup={'at': clock(10)}, still=False) as t:
        await t.until("document.querySelectorAll('.sl-train').length >= 2", 20, 'trains')
        h = await t.js("document.querySelector('.sl-track-svg').getBoundingClientRect().height")
        check('... in the room it has afterwards too', h == a['h'], (a['h'], h))
        # Drawn again when the faces have come, the trains step to their places, and only then slide.
        check('a train slides to its new place', await t.until("getComputedStyle(document.querySelector('.sl-train')).transitionDuration === '1s'", 10, 'a train that slides'))
        await t.js("(() => { const h = document.querySelector('.sl-track'); window.__step = null; new MutationObserver(() => { if (!window.__step && h.classList.contains('sl-track-still')) window.__step = getComputedStyle(h.querySelector('.sl-train')).transitionDuration; }).observe(h, { attributes: true }); })(); 1")
        await t.size(700, 700)
        check('... and steps to it where it is the drawing that has changed its width', await t.until('window.__step', 10, 'the drawing at its new width') == '0s', await t.js('window.__step'))
        await t.media(still=True)
        check('... but steps for a reader who wants less motion', await t.js("getComputedStyle(document.querySelector('.sl-train')).transitionDuration") == '0s')
        check('the drawing is a group with a name, and what is read of it are its sentence and its buttons', await t.js("document.querySelector('.sl-track-svg').getAttribute('role') === 'presentation' && document.querySelector('.sl-track').getAttribute('role') === 'group' && !!document.querySelector('.sl-track').getAttribute('aria-label')"))
        check('no error in the page', not t.errors(), t.errors()[:3])


PARTS = {'hour': [lambda p=p, w=w, s=s: half_an_hour(p, w, s) for p, w in (('uppsala.html', 1280), ('solna.html', 1280), ('uppsala.html', 390)) for s in (False, True)],
         'opened': [lambda: just_opened('uppsala.html'), lambda: just_opened('solna.html')], 'answers': [answers], 'hidden': [hidden],
         'junction': [junction], 'waiting': [waiting], 'sources': [sources], 'shape': [lambda: shape('uppsala.html'), lambda: shape('solna.html')], 'marked': [marked],
         'speeds': [speeds], 'pressed': [pressed], 'board': [on_the_board]}


async def main():
    names = sys.argv[1:] or list(PARTS)
    await together(check, *(part() for name in names for part in PARTS[name]))
    check.end()


asyncio.run(main())
