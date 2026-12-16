"""Kompartment's simulation worker solving a timed model's parts apart, its workers taking them one after another.

Once a whole solve of a model has been timed and **auto** splits it, each of its independent parts is a job of its
own and the part workers take them one after another, the largest first, instead of each building its share of the
parts as one model (`planSplit` in kompartment/src/sim/split.js, `solveInTurn` in kompartment/src/worker/sim-worker.js).
Checked on the page's own worker, in this Chrome, nested workers and all, on the biosphere example (four nuclides,
four parts) given two cores and a record of its solves:
  - the run says it was split, its four parts solved apart two at a time, and lists the four parts;
  - its progress carries no clock, which would hold the page's bar at the start until the last part began, and its
    fraction of the work never falls;
  - every series is the one a whole solve makes, within a ten-thousandth of the larger of its peak and the model's
    absolute tolerance;
  - asked for (always), the split keeps a share per core;
  - a realisation replayed is solved apart too, and is the realisation solved whole;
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

# A fresh worker of the page's own, sent one run or replay: its progress, what its `done` says (read as the page reads
# it, `unpackPayload`), and every series of the run it made, asked for as the page asks.
PROBE = r"""
window.__byBlock ??= import(new URL('src/sim/byblock.js', location.href).href);
window.__ask = (msg) => new Promise((resolve) => {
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
      heard.push({ type: 'done', split: payload.stats?.split ?? null, times: payload.splitTimes ?? null,
        replayed: m.replayed ?? null, t: Array.from(payload.t) });
      w.onmessage = (ev2) => {
        if (ev2.data.type !== 'columns') return;
        resolve({ heard, labels: payload.outputs.map((o) => o.label), columns: ev2.data.columns.map((c) => Array.from(c)) });
      };
      w.postMessage({ type: 'columns', id: msg.id, indices: Array.from({ length: n }, (_, k) => k) });
      return;
    }
    heard.push(m.type === 'progress' ? { type: 'progress', fraction: m.fraction, clock: 'at' in m }
      : { type: m.type, message: m.message ?? null });
    if (m.type === 'error') resolve({ heard, labels: [], columns: [] });
  };
  w.postMessage(msg);
});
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

        def with_split(mode):
            m = json.loads(json.dumps(model))
            m['simulation']['split'] = mode
            return m

        def run(project, id, **extra):
            msg = {'type': 'run', 'id': id, 'project': project, 'cores': 2, 'engine': None}
            msg.update(extra)
            return msg

        def done_of(answer):
            return next((m for m in answer['heard'] if m['type'] == 'done'), None)

        def worst(a, b):
            abstol = model['simulation'].get('abstol', 0) or 0
            out = 0.0
            for x_col, y_col in zip(a['columns'], b['columns']):
                finite = [abs(y) for y in y_col if y is not None and y == y]
                scale = max(max(finite, default=0.0), abstol) or 1.0
                for x, y in zip(x_col, y_col):
                    if x is None or y is None:
                        continue
                    out = max(out, abs(x - y) / scale)
            return out

        # The model's record, under the key the worker files it by: a first run says it. Too short to split.
        first = await ev('window.__ask(%s)' % json.dumps(run(with_split('auto'), 1)))
        done_1 = done_of(first)
        key = (done_1 or {}).get('times', {}) and done_1['times'].get('key')
        check(done_1 and key and done_1['split'] and done_1['split'].get('used') is False,
              'the first run: %r' % (((done_1 or {}).get('split'), key),))

        # Timed whole at a minute and in parts at ten seconds, on two cores: the split is measured to pay.
        end = model['simulation']['end_time']
        record = {'wholeMs': 60000, 'splitMs': 10000, 'workers': 2, 'pace': [[100, 0], [10000, end]]}
        timed = {key: record} if key else {}

        # 1. Split, its parts solved apart two at a time.
        apart = await ev('window.__ask(%s)' % json.dumps(run(with_split('auto'), 2, splitTimes=timed)))
        done_a = done_of(apart)
        split = (done_a or {}).get('split') or {}
        check(split.get('used') is True and split.get('apart') is True and split.get('workers') == 2
              and split.get('parts') == 4 and 'each of its 4 parts solved apart, 2 at a time' in split.get('why', ''),
              'not split apart: %r' % ({k: split.get(k) for k in ('used', 'apart', 'workers', 'parts', 'why')},))
        jobs = split.get('jobs') or []
        check(len(jobs) == 4 and sorted(m for j in jobs for m in j['materials']) == sorted(model['nuclides'])
              and all(len(j['materials']) == 1 and j['nsteps'] for j in jobs),
              'the parts listed: %r' % ([(j.get('materials'), j.get('nsteps')) for j in jobs],))
        check(done_a and (done_a.get('times') or {}).get('record', {}).get('workers') == 2,
              'the split was not remembered on two cores: %r' % ((done_a or {}).get('times'),))
        progress = [m for m in apart['heard'] if m['type'] == 'progress']
        # A run this short says where it is once or twice: at most every 80 ms.
        check(progress and not any(m['clock'] for m in progress)
              and all(0 <= m['fraction'] <= 1 for m in progress)
              and all(a['fraction'] <= b['fraction'] for a, b in zip(progress, progress[1:])),
              'its progress: %r' % ([(round(m['fraction'], 3), m['clock']) for m in progress][-6:],))

        # 2. The whole model's series, within the tolerance.
        whole = await ev('window.__ask(%s)' % json.dumps(run(with_split('off'), 3)))
        done_w = done_of(whole)
        check(done_w and done_w['split'] and done_w['split'].get('used') is False, 'the whole run was split')
        if done_a and done_w:
            check(done_a['t'] == done_w['t'] and apart['labels'] == whole['labels'] and len(apart['labels']) >= 40,
                  'not the same run: %d times and %d series against %d and %d'
                  % (len(done_a['t']), len(apart['labels']), len(done_w['t']), len(whole['labels'])))
            off = worst(apart, whole)
            check(off < 1e-4, 'the parts solved apart differ from the whole by %.3g' % off)

        # 3. Asked for, the split keeps a share per core.
        always = await ev('window.__ask(%s)' % json.dumps(run(with_split('on'), 4, splitTimes=timed)))
        done_o = done_of(always)
        on = (done_o or {}).get('split') or {}
        check(on.get('used') is True and not on.get('apart') and on.get('workers') == 2 and len(on.get('jobs') or []) == 2,
              'always: %r' % (({k: on.get(k) for k in ('used', 'apart', 'workers')}, len(on.get('jobs') or [])),))

        # 4. A realisation replayed: apart, and the realisation solved whole.
        def replay(project, id, **extra):
            msg = {'type': 'replay', 'id': id, 'project': project, 'index': 3, 'seed': 5, 'iterations': 8,
                   'latin': True, 'varied': None, 'tornado': None, 'engine': None, 'cores': 2}
            msg.update(extra)
            return msg
        parted = await ev('window.__ask(%s)' % json.dumps(replay(with_split('auto'), 5, splitTimes=timed)))
        alone = await ev('window.__ask(%s)' % json.dumps(replay(with_split('off'), 6)))
        done_p, done_r = done_of(parted), done_of(alone)
        rs = (done_p or {}).get('split') or {}
        check(rs.get('used') is True and rs.get('apart') is True and rs.get('workers') == 2 and len(rs.get('jobs') or []) == 4
              and (done_p.get('replayed') or {}).get('index') == 3,
              'the replay was not split apart: %r' % ({k: rs.get(k) for k in ('used', 'apart', 'workers', 'why')},))
        check(done_r and done_r['split'] and done_r['split'].get('used') is False, 'the replay switched off was split')
        if done_p and done_r:
            off = worst(parted, alone)
            check(done_p['t'] == done_r['t'] and off < 1e-4,
                  'the replay apart differs from it whole by %.3g (%d and %d times)' % (off, len(done_p['t']), len(done_r['t'])))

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
        sys.exit(asyncio.run(main()))
    except Exception as e:
        print('FAIL', e)
        sys.exit(1)
