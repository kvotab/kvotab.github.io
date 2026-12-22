"""What SL says is wrong, on the SL boards, in a browser: where it stands, when it is asked for, and that it can be read.

The pages run in the made-up world of sl-world.js, whose notices are the ones
given here. The parts run side by side, in the browser's virtual time:

  where        a disturbance in a box before the drawing of the line, the rest
               behind one line after it, and what is not told at all
  asked        no more often than SL lets anybody, and again after a refusal
  kept         the last answer serves the next visit and the other board
  opened       a notice that is read stays open, and the keyboard on it
  the station  what the departures say of the station itself, once
  nothing      no notice, no answer: no word
  on every width, in both themes

The rules themselves are tried in Node: test-sl-notices.js.

    python3 resources/tests/site/test-chrome-sl-notices.py [part ...]

Ports: see sl_driver.py. About ten seconds.
"""
import asyncio
import json
import sys

from sl_board import board, nothing_wrong
from sl_driver import Checks, together

check = Checks()

READ = r"""
/* What is in a closed notice has a place on the page and is not seen. */
window.__seen = (e) => !!e && e.checkVisibility();
window.__told = () => {
  const box = $1('.sl-notices-now'), host = $1('#sl-deviations'), quiet = $1('#sl-deviations > details'), y = (e) => e.getBoundingClientRect().top;
  const all = (e) => [...e.querySelectorAll('.sl-notice')].filter(__seen).map((n) => ({ title: __words($1('.sl-notice-title', n) || n), when: __words($1('small', n)), text: __seen($1('.sl-notice-text', n)) ? __words($1('.sl-notice-text', n)) : '',
    opens: n.tagName === 'DETAILS', open: !!n.open, bold: Number(getComputedStyle($1('.sl-notice-title', n) || n).fontWeight) >= 600 }));
  return { box: __on(box) ? all(box) : null, heads: __on(box) ? [...box.querySelectorAll('h2')].map(__words) : [], quiet: __on(quiet) ? __words($1('summary span', quiet)) : null, open: !!quiet.open, later: __on(quiet) ? all(quiet) : [],
    station: __on(host) ? [...host.querySelectorAll(':scope > div p')].filter(__on).map(__words) : [], host: __on(host),
    order: [y($1('#sl-rest')), __on(box) ? y(box) : null, y($1('#sl-track')), __on(host) ? y(host) : null].filter((v) => v !== null) };
};
"""
AREA = {'Uppsala C': 5007, 'Knivsta': 5006, 'Solna': 5031, 'Huddinge': 5161, 'Tumba': 5191}


def notice(n, title, at=(), kind=None, start='2026-12-22T08:00:00+01:00', end='2026-12-22T23:00:00+01:00', weight=5, text='', version=1, link=None):
    return {'version': version, 'created': start, 'deviation_case_id': n, 'publish': {'from': start, 'upto': end}, 'priority': {'importance_level': weight, 'influence_level': 3, 'urgency_level': 1},
            'message_variants': [dict({'header': title, 'details': text, 'scope_alias': 'Pendeltåg 40', 'language': 'sv'}, **({'weblink': link} if link else {}))],
            'scope': {'stop_areas': [{'id': AREA[a], 'name': a, 'type': 'RAILWSTN'} for a in at], 'lines': [{'id': 40, 'designation': '40', 'transport_mode': 'TRAIN'}]},
            **({'categories': [{'group': 'FACILITY', 'type': kind}]} if kind else {})}


FAULT = notice(1, 'Signalfel vid Knivsta', ['Knivsta'], text='Tågen kan bli försenade.\n\nRes gärna\nmed buss 801.', link='https://sl.se/trafiklaget')
SMALL = notice(2, 'Färre vagnar', weight=3, text='Vissa tåg är kortare.', end='2026-12-23T04:30:00+01:00')
LIFT = notice(3, 'Avstängd hiss i Solna', ['Solna'], 'LIFT', end='2027-02-01T12:00:00+01:00', weight=2, text='Solna: Hissen mellan plattformen och gatan är avstängd sedan 2026-12-02 på grund av tekniskt fel.')
AWAY = notice(4, 'Avstängd hiss i Huddinge', ['Huddinge'], 'LIFT', text='Hissen är avstängd.')
WORK = notice(5, 'Inställda nattåg', start='2027-01-12T00:30:00+01:00', end='2027-01-15T04:30:00+01:00', text='Buss ersätter.')
TUMBA = notice(6, 'Växelfel i Tumba', ['Tumba'], text='Tågen vänder i Huddinge.')
ALL = [SMALL, TUMBA, WORK, AWAY, LIFT, FAULT]


def open_board(page='uppsala.html', at='2026-12-22T17:31:00', notices=(), setup=None, before='', **how):
    return board(page, at, setup=dict({'notices': list(notices)}, **(setup or {})), before=READ + before, **how)


async def told(t):
    return await t.js('__told()')


async def where(page):
    name = page[:-5]
    async with open_board(page, notices=ALL, width=390) as t:
        await t.live(1)
        r = await told(t)
        check('%s: what disturbs the trains stands in a box, the weightiest first and in bold' % name, r['heads'] == ['SL about line 40'] and [(n['title'], n['when'], n['bold']) for n in r['box']] == [('Signalfel vid Knivsta', 'until 23:00', True), ('Färre vagnar', 'until tomorrow 04:30', False)], (r['heads'], r['box']))
        check('%s: ... between the list and the drawing of the line' % name, len(r['order']) == 4 and r['order'] == sorted(r['order']), r['order'])
        check('%s: the rest is one line after it' % name, r['quiet'] == 'Line 40: a lift closed at Solna, a planned change from 12 January, a notice about another part of the line' and not r['open'] and not r['later'], (r['quiet'], r['later']))
        await t.js("$1('#sl-deviations summary').scrollIntoView({ block: 'center' }); 1")
        await t.press(*await t.js("(() => { const b = $1('#sl-deviations summary').getBoundingClientRect(); return [b.left + b.width * 0.6, b.top + b.height / 2]; })()"))
        await t.live(1)
        r = await told(t)
        check('%s: ... that opens on them' % name, r['open'] and [(n['title'], n['when']) for n in r['later']] == [('Avstängd hiss i Solna', 'until 1 February'), ('Inställda nattåg', 'from 12 January 00:30 to 15 January 04:30'), ('Växelfel i Tumba', 'until 23:00')], r['later'])
        check('%s: a lift at another station is not told of' % name, 'hiss i Huddinge' not in await t.js("$1('#board').textContent"))
        await t.js("$1('.sl-notices-now summary').focus()")
        await t.key('Enter', vk=13)
        await t.live(1)
        r = await told(t)
        parts = await t.js("[...$1('.sl-notices-now .sl-notice-text').children].map((p) => [p.tagName, p.innerText])")
        check('%s: a notice opens by the keyboard, in its own paragraphs and lines, with SL\'s own link' % name, r['box'][0]['open'] and not r['box'][1]['open'] and parts == [['P', 'Tågen kan bli försenade.'], ['P', 'Res gärna\nmed buss 801.'], ['P', 'Läs mer på sl.se']], parts)
        link = await t.js("(() => { const a = $1('.sl-notices-now a'); return [a.href, a.target, a.rel]; })()")
        turned = await t.js("[...document.querySelectorAll('.sl-notices-now .sl-notice-turn')].map((e) => getComputedStyle(e).transform)")
        check('%s: ... its arrow turned down, the other\'s not' % name, turned[0] == 'none' and turned[1].startswith('matrix('), turned)
        check('%s: ... that opens in a tab of its own' % name, link == ['https://sl.se/trafiklaget', '_blank', 'noopener noreferrer'], link)
        frame = await t.js("[$1('.sl-notices-now'), $1('#sl-deviations')].map((e) => { const c = getComputedStyle(e); return parseFloat(c.borderTopWidth) > 0 || c.backgroundColor !== 'rgba(0, 0, 0, 0)'; })")
        check('%s: what disturbs is in a frame, the line for the rest in none' % name, frame == [True, False], frame)
        check('%s: Swedish is said to be Swedish' % name, await t.js("[...document.querySelectorAll('.sl-notice-title, .sl-notice-text')].every((e) => e.lang === 'sv') && !$1('.sl-notices-now small').closest('[lang=sv]')"))
        nothing_wrong(check, t, name + ', where')


async def asked():
    times = "__asked.filter(([, u]) => u.includes('deviations.integration')).map(([at]) => Math.round((at - __first) / 1000))"
    async with open_board(notices=[FAULT], before='') as t:
        await t.js("window.__first = __asked.find(([, u]) => u.includes('deviations.integration'))[0]")
        await t.live(20 * 60)
        at = await t.js(times)
        gaps = [b - a for a, b in zip(at, at[1:])]
        check('SL is asked at the start and then every two minutes, never twice within one', at[0] == 0 and len(at) in (10, 11) and all(118 <= g <= 135 for g in gaps), gaps)
        url = await t.js("__asked.find(([, u]) => u.includes('deviations.integration'))[1]")
        check('... for the notices of this line, those to come with them', url == 'https://deviations.integration.sl.se/v1/messages?future=true&line=40&transport_mode=TRAIN', url)
        await t.js("__sl.fail.notices = 1; __asked.length = 0; __first = __sl.now()")
        await t.live(6 * 60)
        at = await t.js(times)
        gaps = [b - a for a, b in zip(at, at[1:])]
        check('refused, it asks again after a minute, and the box stands meanwhile', len(gaps) >= 2 and 58 <= gaps[0] <= 75 and all(g >= 118 for g in gaps[1:]) and (await told(t))['box'], gaps)
        await t.js("__sl.fail.notices = 1000; 1")
        await t.live(27 * 60)
        before = (await told(t))['box']
        await t.live(5 * 60)
        r = await told(t)
        check('half an hour without an answer, and what was wrong then is not said to be so now', before and r['box'] is None, (before, r['box']))
        nothing_wrong(check, t, 'asked', ['429'])
    # An empty list is what SL's departures service gives now and then in place of a refusal.
    async with open_board(notices=[FAULT]) as t:
        await t.live(1)
        await t.js("__sl.empty.notices = 1; __asked.length = 0; __first = __sl.now()")
        boxes = []
        for _ in range(40):
            await t.live(10)
            boxes.append(bool((await told(t))['box']))
        at = await t.js(times)
        check('an empty answer after one with notices is asked about again in a minute, and the box stands', all(boxes) and len(at) >= 3 and 58 <= at[1] - at[0] <= 75 and at[2] - at[1] >= 118, (boxes, at))
        await t.js("__sl.notices = []; __asked.length = 0; __first = __sl.now()")
        boxes = []
        for _ in range(40):
            await t.live(10)
            boxes.append(bool((await told(t))['box']))
        at = await t.js(times)
        gone = 10 * (boxes.index(False) + 1) if False in boxes else None
        check('... and when it is empty again it is over', gone is not None and at[1] <= gone <= at[1] + 20 and not any(boxes[boxes.index(False):]) and at[1] - at[0] <= 75 and all(b - a >= 118 for a, b in zip(at[1:], at[2:])), (gone, at))
        nothing_wrong(check, t, 'an empty answer')


async def kept():
    async with open_board(notices=ALL) as t:
        await t.live(2)
        have = await t.js("localStorage.getItem('kvot.sl.notices')")
    async with open_board('solna.html', at='2026-12-22T17:32:00', setup={'hang': ['notices']}, storage={'kvot.sl.notices': have}) as t:
        await t.live(1)
        r = await told(t)
        check('the other board shows the last answer at once', r['box'] and len(r['box']) == 2 and r['quiet'], r['box'])
        n = await t.js("__count('deviations.integration')")
        await t.live(45)
        check('... and does not ask before its two minutes are over', n == 0 and await t.js("__count('deviations.integration')") == 0, n)
        await t.live(60)
        check('... but then', await t.js("__count('deviations.integration')") == 1, await t.js("__count('deviations.integration')"))
        nothing_wrong(check, t, 'kept', ['given up', 'AbortError'])
    for what, at, held in (('older than half an hour', '2026-12-22T18:02:00', have), ('of a time to come', '2026-12-22T17:20:00', have), ('that is none', '2026-12-22T17:32:00', '{"at":'), ('of another kind', '2026-12-22T17:32:00', '{"at":%d,"answer":{"x":1}}' % json.loads(have)['at'])):
        async with open_board('solna.html', at=at, setup={'hang': ['notices']}, storage={'kvot.sl.notices': held}) as t:
            await t.live(2)
            r = await told(t)
            check('one %s is not used: SL is asked at once' % what, r['box'] is None and not r['host'] and await t.js("__count('deviations.integration')") == 1, (r['box'], await t.js("__count('deviations.integration')")))
            nothing_wrong(check, t, 'kept, ' + what, ['given up', 'AbortError'])


async def opened():
    async with open_board(at='2026-12-22T23:50:00', notices=[SMALL, LIFT, WORK, dict(SMALL, deviation_case_id=7, priority={'importance_level': 1})]) as t:
        await t.live(1)
        await t.js("$1('.sl-notices-now summary').click(); $1('#sl-deviations summary').click()")
        await t.live(1)
        await t.js("$1('#sl-deviations .sl-notice summary').click(); $1('.sl-notices-now summary').focus(); window.__was = [$1('.sl-notices-now .sl-notice'), $1('#sl-deviations .sl-notice')]; 1")
        await t.live(1)
        at_keys = "(() => { const e = document.activeElement, d = e.closest('details'); return d && [e.tagName, d.dataset.id]; })()"
        same = "[$1('.sl-notices-now .sl-notice'), $1('#sl-deviations .sl-notice')].map((e, i) => e === __was[i])"
        a = await told(t)
        await t.live(15 * 60)
        b = await told(t)
        check('at midnight "tomorrow" is gone from the words', a['box'][0]['when'] == 'until tomorrow 04:30' and b['box'][0]['when'] == 'until 04:30', (a['box'][0]['when'], b['box'][0]['when']))
        check('... what was open is open still', [n['open'] for n in b['box']] == [True, False] and b['open'] and b['later'][0]['open'] and not b['later'][1]['open'], (b['box'], b['later']))
        check('... the keyboard is where it was, on the notice written again', await t.js(at_keys) == ['SUMMARY', '2'] and await t.js(same) == [False, True], (await t.js(at_keys), await t.js(same)))
        await t.js("$1('#sl-deviations [data-id=\"3\"] summary').focus()")
        await t.js("__sl.notices = [Object.assign({}, __sl.notices[0], { version: 2, message_variants: [{ header: 'Färre vagnar', details: 'Nu bara två tåg.', language: 'sv' }] }), ...__sl.notices.slice(1), %s]; 1" % json.dumps(dict(FAULT, publish={'from': '2026-12-22T08:00:00+01:00', 'upto': None})))
        await t.live(150)
        c = await told(t)
        check('a new text, and another notice before it: it is the same one that is open', [(n['title'], n['open']) for n in c['box']] == [('Signalfel vid Knivsta', False), ('Färre vagnar', True), ('Färre vagnar', False)] and c['box'][1]['text'] == 'Nu bara två tåg.', c['box'])
        check('... and a notice written again takes the keyboard from no other', await t.js(at_keys) == ['SUMMARY', '3'], await t.js(at_keys))
        n = await t.js("window.__wrote = 0; new MutationObserver((all) => { __wrote += all.length; }).observe($1('.sl-notices-now'), { childList: true, characterData: true, subtree: true, attributes: true }); 1")
        await t.live(70)
        check('nothing is written while nothing is new', await t.js('__wrote') == 0, await t.js('__wrote'))
        nothing_wrong(check, t, 'opened')


async def no_more_to_say():
    async with open_board(notices=[notice(1, 'Tåget står i Knivsta', ['Knivsta'], weight=5), notice(2, 'Färre vagnar', weight=4), notice(3, 'Kort varsel', weight=3, link='https://sl.se/x')]) as t:
        await t.live(1)
        r = await told(t)
        check('a notice of which SL says no more is not one to open, and its weight shows all the same', [(n['title'], n['opens'], n['bold']) for n in r['box']] == [('Tåget står i Knivsta', False, True), ('Färre vagnar', False, False), ('Kort varsel', True, False)], r['box'])
        nothing_wrong(check, t, 'no more to say')


async def the_station():
    said = lambda text, level: {'message': text, 'importance_level': level, 'consequence': 'INFORMATION'}
    async with open_board(notices=[LIFT, FAULT], setup={'stopDeviations': [said('Solna: Hissen mellan plattformen och gatan är avstängd på grund av tekniskt fel.', 7), said('Biljettautomaten vid norra ingången är trasig just nu.', 2), said('Plattformen är delvis avstängd, följ skyltarna på plats.', 7)]}) as t:
        await t.live(1)
        r = await told(t)
        check('what the departures say of the station and matters is in the box, under the station\'s name', r['heads'] == ['At Uppsala C', 'SL about line 40'] and r['box'][0]['title'] == 'Plattformen är delvis avstängd, följ skyltarna på plats.' and r['box'][0]['bold'], (r['heads'], r['box']))
        check('... what matters less is after the drawing', r['station'] == ['Biljettautomaten vid norra ingången är trasig just nu.'], r['station'])
        check('... and what a notice says already is not said again', await t.js("($1('#board').textContent.match(/Hissen mellan/g) || []).length") == 1 and r['quiet'] == 'Line 40: a lift closed at Solna', r['quiet'])
        nothing_wrong(check, t, 'the station')
    async with open_board(notices=[], setup={'stopDeviations': [said('Biljettautomaten vid norra ingången är trasig just nu.', 2)]}) as t:
        await t.live(1)
        r = await told(t)
        check('... alone it stands by itself, with no word of the line', r['station'] == ['Biljettautomaten vid norra ingången är trasig just nu.'] and r['box'] is None and r['quiet'] is None and await t.js("$1('#sl-deviations').innerText.trim().toLowerCase().split(/\\n+/)") == ['at uppsala c', 'biljettautomaten vid norra ingången är trasig just nu.'], (r, await t.js("$1('#sl-deviations').innerText")))
        nothing_wrong(check, t, 'the station alone')


async def nothing():
    async with open_board(notices=[AWAY]) as t:
        await t.live(3)
        r = await told(t)
        check('nothing wrong here: no box and no line', r['box'] is None and not r['host'], r)
        nothing_wrong(check, t, 'nothing')
    async with open_board(notices=ALL, setup={'fail': {'notices': 100}}) as t:
        await t.live(5 * 60)
        r = await told(t)
        check('no answer: no box and no line, and the list is as it is', r['box'] is None and not r['host'] and (await t.js('__read()'))['next'], r)
        nothing_wrong(check, t, 'no answer', ['429'])
    bad = '<img src=x onerror="window.__ran=1"><b class="planted">x</b>'
    other = '<i class="planted">Plattformen</i> är delvis avstängd, <img src=y onerror="window.__ran=2">'
    async with open_board(notices=[notice(8, bad, text=bad + '\n\n' + bad, link='https://sl.se/"><b class="planted">'), notice('9"><b class="planted">', bad, start='2027-01-12T00:30:00+01:00', end=None)], setup={'stopDeviations': [{'message': other, 'importance_level': 7}]}) as t:
        await t.live(1)
        await t.js("[...document.querySelectorAll('.sl-notices summary')].forEach((s) => s.click())")
        await t.live(1)
        r = await told(t)
        check('whatever SL writes is shown as it stands and is never markup', len(r['box']) == 2 and r['box'][0]['title'] == other and r['box'][1]['title'] == bad and r['box'][1]['text'].startswith(bad) and r['later'][0]['title'] == bad
              and not await t.js("window.__ran || document.querySelector('.planted, #board img')"), (r['box'], r['later']))
        nothing_wrong(check, t, 'markup')


async def every_width():
    long = [notice(1, 'Stora förseningar och inställda tåg på sträckan Uppsala C–Upplands Väsby efter ett signalfel vid Knivsta', weight=7, end='2026-12-26T18:00:00+01:00', text='Räkna med längre restid. Mer på https://sl.se/trafiklaget/ettväldigtlångtordsominteharnågotställeattbrytasvidochdärförmåstedelas.', link='https://sl.se/x'), LIFT, WORK, TUMBA]

    async def one(page, width, theme):
        name = '%s, %d px, %s' % (page[:-5], width, theme)
        async with open_board(page, notices=long, setup={'stopDeviations': [{'message': 'Plattformen är delvis avstängd, följ skyltarna på plats.', 'importance_level': 7}, {'message': 'Biljettautomaten är trasig.', 'importance_level': 2}]}, width=width, height=800, theme=theme) as t:
            await t.live(1)
            for state in ('closed', 'open'):
                if state == 'open':
                    await t.js("[...document.querySelectorAll('.sl-notices summary')].forEach((s) => s.click())")
                    await t.live(1)
                look = await t.seen('.sl-notices')
                check('%s, %s: all %d pieces of text are inside, whole and clear enough' % (name, state, look['words']), look['words'] > (6 if state == 'closed' else 14) and not look['out'] and not look['cut'] and not look['faint'] and look['scroll'] <= 0, look)
            low = await t.js("[...document.querySelectorAll('.sl-notices summary')].filter(__on).map((e) => Math.round(e.getBoundingClientRect().height))")
            check('%s: a finger can hit each of them' % name, width > 560 or min(low) >= 40, low)
            nothing_wrong(check, t, name)
    await asyncio.gather(*[one(*x) for x in (('uppsala.html', 320, 'light'), ('uppsala.html', 390, 'dark'), ('solna.html', 390, 'light'), ('solna.html', 320, 'dark'), ('uppsala.html', 1280, 'dark'), ('solna.html', 700, 'light'))])
    async with open_board(notices=[FAULT], still=False) as t:
        turn = "getComputedStyle($1('.sl-notice-turn')).transitionDuration"
        a = await t.js(turn)
        await t.media(still=True)
        check('the arrow turns, and is turned at once for a reader who wants less motion', a == '0.2s' and await t.js(turn) == '0s', (a, await t.js(turn)))


PARTS = {'where': [lambda: where('uppsala.html'), lambda: where('solna.html')], 'asked': [asked], 'kept': [kept], 'opened': [opened, no_more_to_say], 'station': [the_station], 'nothing': [nothing], 'widths': [every_width]}


async def main():
    names = sys.argv[1:] or list(PARTS)
    await together(check, *(part() for name in names for part in PARTS[name]))
    check.end()


asyncio.run(main())
