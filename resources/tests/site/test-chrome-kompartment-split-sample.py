"""Kompartment's simulation worker solving a probabilistic run a realisation at a time, each in the model's parts.

A sample is solved by a pool of workers, each solving whole realisations side by side, as many as the memory of
the tab has room for. Where the memory is what holds the pool back and the model falls apart into independent
parts, the worker solves the realisations one after another instead, each in its parts at once, in workers that
build their part once and keep it (`splitDesignFor` and `runSplitDesign` in kompartment/src/worker/sim-worker.js,
kompartment/src/sim/splitdesign.js). Checked on the page's own worker, in this Chrome, nested workers and all, on
the biosphere example (four nuclides, four parts) told it is large:
  - the pool is said first, held to one by the memory, and then the split, over four cores, with the one the
    memory has room for beside it; the run comes back with its parts and none failed, its bar moving through
    to the end;
  - the sample is the one the same run solved whole on one core makes: the same draws, and every band within
    a ten-thousandth of its peak;
  - a model whose split is switched off, or one the memory does not hold back, is shared over its pool as
    before, and says nothing of parts;
  - a Stop in the middle is answered, no sample comes back after it, and the worker solves the next run in its
    parts as it did the first;
  - one realisation replayed is solved in the model's parts where a run of it would be -- its statistics say so,
    over four cores -- and is the realisation solved whole, every series within a ten-thousandth of the larger of
    its peak and the model's absolute tolerance;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=biosphere.json' % HTTP

PRELUDE = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# A worker of the page's own, sent one run: every message it answers with, until the sample, an error, or -- where
# `stopAt` is given -- a Stop sent once that many realisations are in, and a second and a half after its answer.
PROBE = r"""
window.__worker = null;
window.__bands = {};
window.__probe = (msg, { stopAt = null, fresh = false } = {}) => new Promise((resolve) => {
  if (fresh || !window.__worker) {
    window.__worker?.terminate();
    window.__worker = new Worker(new URL('src/worker/sim-worker.js', location.href), { type: 'module' });
  }
  const w = window.__worker;
  const heard = [];
  let stopped = false;
  const end = () => { w.onmessage = null; resolve(heard); };
  w.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'probabilistic-done') {
      const { payload } = m;
      // Kept here, typed arrays and all, to be compared here.
      window.__bands[msg.id] = payload.bands;
      heard.push({ type: m.type, stats: payload.stats, iterations: payload.iterations,
        outputs: payload.outputs.map((o) => o.label ?? o.name ?? '') });
      if (!stopped) end();
      return;
    }
    heard.push(m.type === 'progress' ? { type: m.type, fraction: m.fraction, realisation: m.realisation, of: m.of }
      : m.type === 'error' ? { type: m.type, message: m.message } : { ...m });
    if (m.type === 'error') end();
    if (m.type === 'cancelled') setTimeout(end, 1500);
    if (stopAt != null && !stopped && m.type === 'progress' && m.realisation >= stopAt) {
      stopped = true;
      w.postMessage({ type: 'cancel' });
    }
  };
  w.postMessage(msg);
});
// One realisation replayed: what the worker answers, and every series of the run it made, asked for as the page asks.
// Its `done` carries the run's outputs a block at a time, read as the page reads them (`unpackPayload`); anything
// thrown reading it ends the probe with it, rather than leaving the promise unsettled.
window.__byBlock ??= import(new URL('src/sim/byblock.js', location.href).href);
window.__replay = (msg) => new Promise((resolve) => {
  window.__worker?.terminate();
  const w = window.__worker = new Worker(new URL('src/worker/sim-worker.js', location.href), { type: 'module' });
  const heard = [];
  w.onmessage = async (ev) => {
    const m = ev.data;
    if (m.type === 'done') {
      let payload;
      try {
        payload = (await window.__byBlock).unpackPayload(m.payload);
      } catch (e) {
        heard.push({ type: 'thrown', message: String(e) });
        resolve({ heard, labels: [], columns: [] });
        return;
      }
      const n = payload.outputs.length;
      heard.push({ type: 'done', split: payload.stats?.split ?? null, replayed: m.replayed, t: Array.from(payload.t) });
      w.onmessage = (ev2) => {
        if (ev2.data.type !== 'columns') return;
        resolve({ heard, labels: payload.outputs.map((o) => o.label), columns: ev2.data.columns.map((c) => Array.from(c)) });
      };
      w.postMessage({ type: 'columns', id: msg.id, indices: Array.from({ length: n }, (_, k) => k) });
      return;
    }
    heard.push(m.type === 'progress' ? { type: 'progress', fraction: m.fraction } : { type: m.type, message: m.message ?? null });
    if (m.type === 'error') resolve({ heard, labels: [], columns: [] });
  };
  w.postMessage(msg);
});
// Every number of two samples' bands, side by side: the largest difference as a share of its band's peak.
window.__bandsWorst = (a, b) => {
  let worst = 0, leaves = 0;
  const walk = (x, y) => {
    if (ArrayBuffer.isView(x) || (Array.isArray(x) && typeof x[0] === 'number')) {
      leaves += 1;
      let peak = 0;
      for (const v of x) if (Number.isFinite(v)) peak = Math.max(peak, Math.abs(v));
      for (let i = 0; i < x.length; i++) {
        if (Number.isNaN(x[i]) && Number.isNaN(y[i])) continue;
        worst = Math.max(worst, Math.abs(x[i] - y[i]) / (peak || 1));
      }
      return;
    }
    if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k], y?.[k]);
  };
  walk(a, b);
  return { worst, leaves };
};
"""

FAILURES = []
PASSED = [0]


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        counter = [0]

        async def cmd(method, params=None, session=None):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await bws.send(json.dumps(message))
            while True:
                reply = json.loads(await bws.recv())
                if reply.get('id') == mid:
                    return reply

        async def ev(expression, timeout=600000):
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': timeout}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
            return result.get('result', {}).get('value')

        async def until(expression, what, tries=150, pause=0.1):
            for _ in range(tries):
                value = await ev(expression)
                if value:
                    return value
                await asyncio.sleep(pause)
            raise AssertionError('waited in vain for ' + what)

        def check(condition, message):
            if condition:
                PASSED[0] += 1
            else:
                FAILURES.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        await cmd('Page.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        await until("document.readyState === 'complete' && !!document.querySelector('#run')", 'the page')
        await ev(PROBE)
        model = await ev("fetch('examples/biosphere.json').then((r) => r.json())")
        check(model and len(model.get('nuclides', [])) == 4, 'the biosphere example did not load')

        # Told it is large: a million states over ten thousand times, which leaves room for one worker of a pool.
        LARGE = {'states': 1000000, 'times': 10000}

        def run(project, **extra):
            msg = {'type': 'probabilistic', 'id': extra.pop('id', 1), 'project': project, 'iterations': 8, 'seed': 5,
                   'latin': True, 'blocks': None, 'varied': None, 'cores': None, 'large': False, 'engine': None}
            msg.update(extra)
            return msg

        split_on = json.loads(json.dumps(model))
        split_on['simulation']['split'] = 'on'

        # 1. Held to one by the memory, and split instead.
        heard = await ev('window.__probe(%s)' % json.dumps(run(split_on, shape=LARGE)))
        pools = [m for m in heard if m['type'] == 'pool']
        done = [m for m in heard if m['type'] == 'probabilistic-done']
        errors = [m for m in heard if m['type'] == 'error']
        check(not errors, 'the split run failed: %r' % errors)
        check(len(pools) == 2 and pools[0].get('why') == 'memory' and pools[0].get('workers') == 1,
              'the pool was not said first, held by the memory: %r' % pools[:1])
        check(len(pools) == 2 and pools[1].get('why') == 'split' and pools[1].get('workers') == 4
              and pools[1].get('pool') == 1 and pools[1].get('iterations') == 8,
              'the split was not said: %r' % pools)
        check(len(done) == 1 and done[0]['stats'].get('parts') == 4 and done[0]['stats'].get('workers') == 4
              and done[0]['stats'].get('failed') == 0 and done[0]['iterations'] == 8,
              'the split run came back as %r' % ([{k: d['stats'].get(k) for k in ('parts', 'workers', 'failed')} for d in done],))
        # Said at most every 80 ms, and these realisations take a few: the bar's first word and its last.
        progress = [m for m in heard if m['type'] == 'progress']
        fractions = [m['fraction'] for m in progress]
        check(len(progress) >= 2 and all(b >= a - 1e-12 for a, b in zip(fractions, fractions[1:]))
              and fractions[-1] == 1 and progress[-1]['realisation'] == 8 and progress[-1]['of'] == 8,
              'the bar went %r' % fractions)
        split_done = done[0] if done else None

        # 2. The same run solved whole, here: the same sample.
        heard = await ev('window.__probe(%s)' % json.dumps(run(split_on, shape=LARGE, workers=1, id=2)))
        whole = [m for m in heard if m['type'] == 'probabilistic-done']
        pools = [m for m in heard if m['type'] == 'pool']
        check(len(pools) == 1 and pools[0].get('why') == 'address', 'one worker asked for was %r' % pools)
        check(len(whole) == 1 and whole[0]['stats'].get('parts') is None, 'the whole run came back as %r' % whole[:1])
        if split_done and whole:
            cmp = await ev('window.__bandsWorst(window.__bands[1], window.__bands[2])')
            check(cmp['leaves'] >= 40 and cmp['worst'] < 1e-4,
                  'the parts differ from the whole by %.3g of a peak over %d bands' % (cmp['worst'], cmp['leaves']))
            check(split_done['outputs'] == whole[0]['outputs'] and len(split_done['outputs']) >= 40,
                  'not the same series: %r against %r' % (split_done['outputs'][:5], whole[0]['outputs'][:5]))
            # And not the same numbers by chance: a band of one run against another's of other draws is off.
            other = await ev('window.__probe(%s).then(() => window.__bandsWorst(window.__bands[1], window.__bands[7]))'
                             % json.dumps(run(split_on, shape=LARGE, workers=1, seed=6, id=7)))
            check(other['worst'] > 1e-2, 'another seed gave the same bands: %.3g' % other['worst'])

        # 3. Switched off, it is the pool's as before.
        off = json.loads(json.dumps(model))
        off['simulation']['split'] = 'off'
        heard = await ev('window.__probe(%s)' % json.dumps(run(off, shape=LARGE, id=3)))
        pools = [m for m in heard if m['type'] == 'pool']
        done = [m for m in heard if m['type'] == 'probabilistic-done']
        check(len(pools) == 1 and pools[0].get('why') == 'memory' and len(done) == 1 and done[0]['stats'].get('parts') is None,
              'a model with its split off: %r' % pools)
        # And with room for a pool, shared over it.
        heard = await ev('window.__probe(%s)' % json.dumps(run(split_on, id=4)))
        pools = [m for m in heard if m['type'] == 'pool']
        done = [m for m in heard if m['type'] == 'probabilistic-done']
        check(len(pools) == 1 and pools[0].get('why') != 'memory' and pools[0].get('why') != 'split'
              and len(done) == 1 and done[0]['stats'].get('parts') is None,
              'a model the memory does not hold back: %r' % pools)

        # 4. Stopped in the middle: answered, no sample after, and the next run is split as the first.
        heard = await ev('window.__probe(%s, { stopAt: 3 })' % json.dumps(run(split_on, shape=LARGE, iterations=400, id=5)))
        types = [m['type'] for m in heard]
        check('cancelled' in types and 'probabilistic-done' not in types and 'error' not in types,
              'a Stop was answered with %r' % sorted(set(types)))
        stopped_at = max([m['realisation'] for m in heard if m['type'] == 'progress'] or [0])
        check(3 <= stopped_at < 400, 'stopped at realisation %r' % stopped_at)
        heard = await ev('window.__probe(%s)' % json.dumps(run(split_on, shape=LARGE, iterations=4, id=6)))
        done = [m for m in heard if m['type'] == 'probabilistic-done']
        check(len(done) == 1 and done[0]['stats'].get('parts') == 4 and done[0]['stats'].get('failed') == 0,
              'after a Stop the next run came back as %r' % ([d['stats'] for d in done] or [m for m in heard if m['type'] == 'error']))

        # 5. One realisation replayed: in its parts, as a run of the model is split, and the realisation solved whole.
        def replay(project, id):
            return {'type': 'replay', 'id': id, 'project': project, 'index': 3, 'seed': 5, 'iterations': 8, 'latin': True,
                    'varied': None, 'tornado': None, 'engine': None}
        parted = await ev('window.__replay(%s)' % json.dumps(replay(split_on, 8)))
        whole = await ev('window.__replay(%s)' % json.dumps(replay(off, 9)))
        done_p = next((m for m in parted['heard'] if m['type'] == 'done'), None)
        done_w = next((m for m in whole['heard'] if m['type'] == 'done'), None)
        check(done_p and done_p['split'] and done_p['split'].get('used') is True and done_p['split'].get('workers') == 4
              and done_p['replayed']['index'] == 3, 'the replay was not split: %r' % ((done_p or {}).get('split'),))
        check(done_w and done_w['split'] and done_w['split'].get('used') is False, 'the replay switched off was split: %r'
              % ((done_w or {}).get('split'),))
        if done_p and done_w:
            check(done_p['t'] == done_w['t'] and parted['labels'] == whole['labels'] and len(parted['labels']) >= 40,
                  'not the same run: %d times and %d series against %d and %d' % (len(done_p['t']), len(parted['labels']),
                                                                                   len(done_w['t']), len(whole['labels'])))
            abstol = model['simulation'].get('abstol', 0) or 0
            worst = 0.0
            for a, b in zip(parted['columns'], whole['columns']):
                finite = [abs(x) for x in b if x is not None and x == x]
                scale = max(max(finite, default=0.0), abstol) or 1.0
                for x, y in zip(a, b):
                    if x is None or y is None:
                        continue
                    worst = max(worst, abs(x - y) / scale)
            check(worst < 1e-4, 'the replay in parts differs from it whole by %.3g' % worst)

        await ev('window.__worker?.terminate(); true')
        errors = await ev('window.__errors')
        check(not errors, 'the page raised %r' % errors)
        await cmd('Target.closeTarget', {'targetId': target})
        for f in FAILURES:
            print('FAIL', f)
        print('%d passed, %d failed' % (PASSED[0], len(FAILURES)))
        return 1 if FAILURES else 0


if __name__ == '__main__':
    try:
        code = asyncio.run(main())
    except Exception as e:  # a step that could not go on: the checks before it, and why it stopped
        for f in FAILURES:
            print('FAIL', f)
        print('FAIL stopped: %s: %s' % (type(e).__name__, e))
        print('%d passed, %d failed' % (PASSED[0], len(FAILURES) + 1))
        code = 1
    sys.exit(code)
