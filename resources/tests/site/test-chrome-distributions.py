"""logn.html holds several distributions at once, and each has to stay its own.

Only the selected distribution has fields on the page, so every other one is
worked out from a store of what was typed into it. What is easy to get wrong
about that store is silent when it is wrong:

  - a distribution must come back exactly as it was left. Rebuilding its input
    from its own result looks harmless and turns a typed 50 into the 50 that
    comes back out of exp(ln(50));

  - taking a metric out and choosing another passes through a moment where one
    metric is chosen and the distribution is undetermined. Treating that as
    "no result" throws away the μ and σ that the newly chosen metric's starting
    value is derived from;

  - one distribution that does not resolve must not take the others off the
    chart, and one that a product is made of must not take the page with it
    when it goes.

What a single distribution draws is written out here, and is what is left when
the others are removed again.

    SITE_HTTP_PORT=8765 SITE_CDP_PORT=9222 python3 resources/tests/site/test-chrome-distributions.py

Needs a static server and a headless Chrome on those ports, which are the ones
it takes where they are not given.
"""
import asyncio
import json
import math
import os
import sys
import urllib.request

import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))

PROBE = r"""(async () => {
  const byId = (id) => document.getElementById(id), out = {};
  /* The page asked until a thing is so. */
  const until = async (what, ask) => {
    const end = performance.now() + 20000;
    for (;;) {
      const got = ask();
      if (got) return got;
      if (performance.now() > end) throw new Error(`waited in vain for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const field = (slot, name) => document.querySelector(`#metric-panels [data-slot="${slot}"][data-field="${name}"]`);
  const type = (element, value) => { element.value = value; element.dispatchEvent(new Event('input', { bubbles: true })); };
  const set = (slot, name, value) => { if (!field(slot, name)) throw new Error(`no ${name} in panel ${slot}`); type(field(slot, name), value); };
  const typed = () => [...document.querySelectorAll('#metric-panels [data-field]')].map((e) => e.value);
  const metric = (id) => document.querySelector(`#metrics .pill[data-id="${id}"]`).click();
  const chosen = () => [...document.querySelectorAll('#metrics .pill[aria-pressed="true"]')].map((e) => e.dataset.id);
  const traces = () => byId('chart').data.map((t) => t.meta);
  const drawn = () => [...new Set(traces().map((t) => t.letter))].join('');
  const parts = () => traces().map((t) => t.part).join(' ');
  const shown = (id) => byId(id).getClientRects().length > 0;
  const result = (id, text) => until(`${id} to be ${text}`, () => byId(`res-${id}`).textContent === text);
  const select = (letter) => document.querySelector(`.dist-name[data-letter="${letter}"]`).click();
  const heads = () => [...document.querySelectorAll('#compare-table .compare-name')].map((e) => e.textContent);
  const tick = (id, on) => { byId(id).checked = on; byId(id).dispatchEvent(new Event('change', { bubbles: true })); };

  await until('the page', () => document.querySelector('.dist-tab') && byId('chart').data && byId('chart').data.length);
  out.boot = { open: byId('chart-details').open, drawn: drawn(), parts: parts(), legend: shown('legend'), comparison: shown('compare-sec'),
               sized: byId('chart').layout.width === byId('chart-frame').clientWidth };

  /* The same percentiles on each of the three axes. */
  const axis = async (value) => { const e = byId('axis'); e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); await until(`the axis ${value}`, () => byId('chart').layout.xaxis.type === (value === 'log' ? 'log' : 'linear') && (value === 'log10') === /log/.test(byId('chart').layout.xaxis.title.text)); return byId('chart').layout.xaxis.range.slice(); };
  out.axes = { log: byId('chart').layout.xaxis.range.slice(), log10: await axis('log10'), linear: await axis('linear') };
  out.axes.again = await axis('log');

  /* A metric taken out and another chosen: the distribution is not forgotten between the two. */
  set(1, 'mu', '1.5'); set(2, 'sigma', '0.7');
  await result('sigma', '0.7');
  metric('sigma');
  await until('one metric', () => chosen().join() === 'mu');
  metric('GSD');
  await until('gsd', () => field(2, 'GSD'));
  out.gsd = Number(field(2, 'GSD').value);
  metric('sigma');
  await until('σ', () => field(2, 'sigma'));
  out.back = typed();

  /* A second on the same two metrics, and a third on two others. */
  byId('dist-add').click();
  await until('B', () => document.querySelectorAll('.dist-tab').length === 2);
  out.copied = typed();
  set(1, 'mu', '3'); set(2, 'sigma', '0.25');
  byId('dist-add').click();
  await until('C', () => document.querySelectorAll('.dist-tab').length === 3);
  metric('mean'); metric('GSD');
  await until('mean and gsd', () => chosen().join() === 'mean,GSD');
  set(1, 'mean', '50'); set(2, 'GSD', '3');
  await until('three curves', () => drawn() === 'ABC');
  await result('mean', '50');
  out.legend = [...document.querySelectorAll('#legend .key')].map((e) => e.textContent);
  out.heads = heads();

  /* Each comes back as it was left. */
  out.left = {};
  for (const letter of ['A', 'B', 'C']) { select(letter); await until(letter, () => byId('computed-for-name').textContent === letter); out.left[letter] = [chosen(), typed()]; }

  /* One that does not resolve leaves the others drawn. */
  set(1, 'mean', '-5');
  field(1, 'mean').dispatchEvent(new Event('focusout', { bubbles: true }));
  await until('C to go', () => drawn() === 'AB');
  out.wrong = { tabs: document.querySelectorAll('.dist-tab.is-wrong').length, says: byId('input-status').textContent };
  set(1, 'mean', '50');
  await until('C again', () => drawn() === 'ABC');

  /* Hidden in the chart, still in the comparison. */
  document.querySelector('.dot[data-letter="B"]').click();
  await until('B hidden', () => drawn() === 'AC');
  out.hidden = heads();
  document.querySelector('.dot[data-letter="B"]').click();
  await until('B again', () => drawn() === 'ABC');

  /* A data set fixes a distribution by itself; what was pasted is kept when it is left for two numbers. */
  metric('data');
  await until('the data field', () => field(1, 'data'));
  out.alone = chosen();
  set(1, 'data', '2 3 4 6 9 13 20 31 48');
  await result('mu', '2.2259');
  out.sigma = byId('res-sigma').textContent;
  metric('mean');
  await until('the mean', () => field(1, 'mean'));
  out.fromData = [chosen(), byId('res-mu').textContent];
  metric('data');
  await until('the data', () => field(1, 'data'));
  out.kept = field(1, 'data').value;

  /* The chart's settings: the data off and on, a band nobody draws, the line. */
  if (!shown('chart-settings')) byId('chart-more').click();
  const has = (part) => traces().some((t) => t.part === part);
  await until('the bars', () => has('data') && has('steps'));
  tick('raw-on', false);
  await until('no bars', () => !has('data') && !has('steps'));
  tick('raw-on', true);
  await until('the bars again', () => has('data') && has('steps'));
  type(byId('band-from'), '0.001');
  out.stale = [await until('a warning', () => shown('chart-warning'))];
  tick('band-on', false);
  await until('no band', () => !has('band') && has('pdf'));
  out.stale.push(shown('chart-warning'), byId('band-from').disabled, byId('band-to').disabled);
  type(byId('band-from'), '5');
  tick('band-on', true);
  await until('the band', () => has('band'));
  tick('line-on', false);
  await until('no line', () => !has('reference') && !has('mark'));
  out.lineOff = byId('line-at').disabled;
  tick('line-on', true);
  await until('the line', () => has('reference'));

  /* A product follows what it is made of, and says so when that goes. */
  byId('dist-add').click();
  await until('D', () => document.querySelectorAll('.dist-tab').length === 4);
  metric('product');
  await until('the product', () => field(1, 'product'));
  set(1, 'product', 'A^2 / B');
  await result('mu', '0');
  select('A');
  await until('A', () => field(1, 'mu'));
  set(1, 'mu', '2');
  const row = (name) => [...document.querySelectorAll('#compare-table tbody tr')].find((r) => r.cells[0].textContent === name);
  out.product = await until('the product to follow', () => row('μ').cells[4].textContent === '1');
  document.querySelector('.dist-close[data-letter="A"]').click();
  await until('A gone', () => document.querySelectorAll('.dist-tab').length === 3);
  out.without = [...document.querySelectorAll('.compare-state')].map((e) => e.textContent).filter(Boolean);
  out.drawnWithout = await until('the rest drawn', () => drawn() === 'BC' && drawn());
  [...document.querySelectorAll('#message .btn')].find((b) => b.textContent === 'Undo').click();
  await until('A back', () => document.querySelectorAll('.dist-tab').length === 4 && drawn() === 'ABCD');
  out.undone = row('μ').cells[4].textContent;

  /* The others removed, what is left is what there was. */
  for (const letter of ['B', 'C', 'D']) { document.querySelector(`.dist-close[data-letter="${letter}"]`).click(); await until(`${letter} gone`, () => !document.querySelector(`.dist-close[data-letter="${letter}"]`)); }
  await until('A alone', () => drawn() === 'A');
  out.end = { drawn: drawn(), parts: parts(), legend: shown('legend'), comparison: shown('compare-sec'), typed: typed() };
  return JSON.stringify(out);
})()"""

ONE = 'tail band tail cdf reference mark'


async def main():
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    errors = []
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as ws:
        number = 0

        async def call(method, params=None, session=None):
            nonlocal number
            number += 1
            message = {'id': number, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await ws.send(json.dumps(message))
            while True:
                reply = json.loads(await ws.recv())
                if reply.get('method') == 'Runtime.exceptionThrown':
                    errors.append(reply['params']['exceptionDetails'].get('exception', {}).get('description', '')[:300])
                if reply.get('id') == number:
                    return reply

        # a context of its own: what the page keeps is nobody else's, and nobody's is found in it
        context = (await call('Target.createBrowserContext', {'disposeOnDetach': True}))['result']['browserContextId']
        target = (await call('Target.createTarget', {'url': 'about:blank', 'browserContextId': context}))['result']['targetId']
        session = (await call('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        await call('Runtime.enable', None, session)
        await call('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/logn.html'}, session)
        for _ in range(600):
            ready = await call('Runtime.evaluate', {'expression': "document.readyState === 'complete' && location.pathname.endsWith('/logn.html')", 'returnByValue': True}, session)
            if ready['result'].get('result', {}).get('value') is True:
                break
            await asyncio.sleep(0.1)
        reply = (await call('Runtime.evaluate', {'expression': PROBE, 'awaitPromise': True, 'returnByValue': True}, session)).get('result', {})
        await call('Target.disposeBrowserContext', {'browserContextId': context})
        if 'exceptionDetails' in reply:
            print('EXCEPTION', reply['exceptionDetails'].get('exception', {}).get('description', '')[:500])
            sys.exit(1)
        report = json.loads(reply['result']['value'])

    checks, failures = 0, []

    def check(what, got, want=True):
        nonlocal checks
        checks += 1
        if got != want:
            failures.append(f'{what}: {got!r}, not {want!r}')

    def near(what, got, want):
        nonlocal checks
        checks += 1
        if not abs(got - want) <= 1e-9 * max(1, abs(want)):
            failures.append(f'{what}: {got!r}, not {want!r}')

    boot = report['boot']
    check('the chart is open and drawn before anything is touched', [boot['open'], boot['drawn'], boot['parts']], [True, 'A', ONE])
    check('at the width of its frame', boot['sized'])
    check('one distribution has no legend and is no comparison', [boot['legend'], boot['comparison']], [False, False])
    axes = report['axes']
    for at in (0, 1):
        near('log₁₀ x covers what the logarithmic axis covers', axes['log10'][at], axes['log'][at])
        near('and so does the logarithmic axis when it is chosen again', axes['again'][at], axes['log'][at])
    near('a linear axis starts at 0 where the first percentile is near it', axes['linear'][0], 0)
    near('and ends where the others do', math.log10(axes['linear'][1]), axes['log'][1])

    near('gsd, chosen after σ was taken out, starts at e^σ', report['gsd'], math.exp(0.7))
    check('and σ again at what it was', report['back'], ['1.5', '0.7'])
    check('a new distribution starts as a copy of the selected one', report['copied'], ['1.5', '0.7'])
    check('the first comes back as it was left', report['left']['A'], [['mu', 'sigma'], ['1.5', '0.7']])
    check('the second', report['left']['B'], [['mu', 'sigma'], ['3', '0.25']])
    check('the third, on metrics of its own', report['left']['C'], [['mean', 'GSD'], ['50', '3']])
    check('each has its name in the legend', report['legend'][:3], ['A', 'B', 'C'])
    check('and in the comparison', report['heads'], ['A', 'B', 'C'])
    check('one that does not resolve is the one marked, and says why', report['wrong'], {'tabs': 1, 'says': 'The mean must be above 0.'})
    check('one hidden in the chart stays in the comparison', report['hidden'], ['A', 'B', 'C'])

    check('data fix a distribution alone', report['alone'], ['data'])
    check('and are fitted', report['sigma'], '1.0214')
    check('left for a metric, the fit is what that starts from', report['fromData'], [['mean', 'SD'], '2.2259'])
    check('and the values are kept', report['kept'], '2 3 4 6 9 13 20 31 48')
    check('a band outside the range is reported while it is drawn, not when it is off, and its fields are greyed out then', report['stale'], [True, False, True, True])
    check('so is the field of the line', report['lineOff'])

    check('a product follows what it is made of', report['product'])
    check('and says so when that is gone', report['without'], ['There is no distribution A on the page.'])
    check('which leaves the others drawn', report['drawnWithout'], 'BC')
    check('Undo brings both back', report['undone'], '1')
    end = report['end']
    check('the others removed, one distribution draws what it drew', [end['drawn'], end['parts'], end['legend'], end['comparison'], end['typed']], ['A', ONE, False, False, ['2', '0.7']])
    check('no script error', errors, [])

    if failures:
        print('%d of %d checks failed:' % (len(failures), checks))
        for failure in failures:
            print('  - ' + failure)
        sys.exit(1)
    print('%d checks passed: each distribution stays its own.' % checks)

asyncio.run(main())
