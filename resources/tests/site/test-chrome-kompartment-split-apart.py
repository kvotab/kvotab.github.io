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
  - run again in the same worker, the model starts its parts while it is built, on the division the last run took
    (`partsAhead`), on all its workers but one, which starts once it is built, and its series are the same to the
    bit; where the plan then does not split it, the parts
    started ahead are let go, no worker of theirs is left, and the next run starts none; where it divides the model
    otherwise -- a decay pair added, which nothing read before the build shows -- they are let go, and the run is
    the same to the bit as in a fresh worker; and the far-field example, whose parts take the whole model's layers
    when they come, sent from inside its build, is the same to the bit started ahead;
  - a split that worked leaves its division for the browser to keep, in numbers under a short name, and a run not
    split says to let it go; a model's first run in a fresh worker -- a page opened again, or after a Stop -- sent
    the divisions the browser keeps, starts its parts on its own (`keptDivision`), and is the same to the bit;
    another model's, or one that makes no sense, is not taken; and a model divided otherwise under the same name
    lets them go, is the same to the bit as without, and leaves its own;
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

# A fresh worker of the page's own, or the one it has (`keep`), sent one run or replay: its progress, what its `done`
# says (read as the page reads it, `unpackPayload`), and every series of the run it made, asked for as the page asks,
# with a digest of their bits.
PROBE = r"""
window.__byBlock ??= import(new URL('src/sim/byblock.js', location.href).href);
window.__ask = (msg, keep = false) => new Promise((resolve) => {
  if (!keep || !window.__worker) {
    window.__worker?.terminate();
    window.__worker = new Worker(new URL('src/worker/sim-worker.js', location.href), { type: 'module' });
  }
  const w = window.__worker;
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
        division: payload.division ?? null, replayed: m.replayed ?? null, t: Array.from(payload.t) });
      w.onmessage = async (ev2) => {
        if (ev2.data.type !== 'columns') return;
        const cols = ev2.data.columns;
        const all = new Uint8Array(cols.reduce((s, c) => s + c.byteLength, 0));
        let at = 0;
        for (const c of cols) { all.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), at); at += c.byteLength; }
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', all)), (b) => b.toString(16).padStart(2, '0')).join('');
        resolve({ heard, labels: payload.outputs.map((o) => o.label), columns: cols.map((c) => Array.from(c)), digest });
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
        events = []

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
                if 'method' in reply:
                    events.append(reply)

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
              and split.get('parts') == 4 and 'each of its 4 parts solved apart, on 2 cores' in split.get('why', ''),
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

        # 5. Run again in the same worker, a model starts its parts while it is built, on the division the last run
        # took, and keeps them where its plan divides it so again: the same series, to the bit.
        # The example with Tc-99 given Se-79 for a daughter, which puts the two in one part -- three in all, though
        # nothing read of a model before it is built has changed: its record, under its own key, and its series as a
        # fresh worker solves it.
        # Started ahead on one of the two workers, the other held back until the model is built, and both at work.
        AHEAD = {'started': 1, 'workers': 2}
        coupled = with_split('auto')
        coupled['chains'] = [['Tc-99', 'Se-79', 1]]
        c_first = await ev('window.__ask(%s)' % json.dumps(run(coupled, 16)))
        c_key = ((done_of(c_first) or {}).get('times') or {}).get('key')
        c_timed = {c_key: record} if c_key else {}
        c_ref = await ev('window.__ask(%s)' % json.dumps(run(coupled, 17, splitTimes=c_timed)))
        await cmd('Target.setAutoAttach', {'autoAttach': True, 'waitForDebuggerOnStart': False, 'flatten': True}, session)
        events.clear()
        once = await ev('window.__ask(%s)' % json.dumps(run(with_split('auto'), 7, splitTimes=timed)))
        twice = await ev('window.__ask(%s, true)' % json.dumps(run(with_split('auto'), 8, splitTimes=timed)))
        s1 = (done_of(once) or {}).get('split') or {}
        s2 = (done_of(twice) or {}).get('split') or {}
        check(s1.get('used') is True and s1.get('apart') is True and not s1.get('ahead'),
              'the first run in a worker: %r' % ({k: s1.get(k) for k in ('used', 'apart', 'ahead')},))
        check(s2.get('used') is True and s2.get('apart') is True and s2.get('ahead') == AHEAD and s2.get('parts') == 4
              and len(s2.get('jobs') or []) == 4,
              'run again, its parts were not started ahead: %r' % ({k: s2.get(k) for k in ('used', 'apart', 'ahead', 'parts', 'why')},))
        check(once.get('digest') and once.get('digest') == twice.get('digest') and once['labels'] == twice['labels'],
              'started ahead, the run is not the same to the bit')
        # Not split -- a page with no record of it, and too short -- the parts started ahead are let go: no worker of theirs
        # is left.
        short = await ev('window.__ask(%s, true)' % json.dumps(run(with_split('auto'), 9, splitTimes={})))
        s3 = (done_of(short) or {}).get('split') or {}
        check(s3.get('used') is False and not s3.get('ahead'), 'not split: %r' % ({k: s3.get(k) for k in ('used', 'ahead', 'why')},))
        await ev('new Promise((r) => setTimeout(r, 300))')
        page_workers = [e['params']['sessionId'] for e in events if e.get('method') == 'Target.attachedToTarget'
                        and e.get('sessionId') == session and e['params']['targetInfo'].get('type') == 'worker']
        check(page_workers, 'the page’s worker was not seen')
        if page_workers:
            coordinator = page_workers[-1]
            before = len(events)
            await cmd('Target.setAutoAttach', {'autoAttach': True, 'waitForDebuggerOnStart': False, 'flatten': True}, coordinator)
            await ev('new Promise((r) => setTimeout(r, 300))')
            mine = [e for e in events[before:] if e.get('sessionId') == coordinator]
            alive = {e['params']['sessionId'] for e in mine if e.get('method') == 'Target.attachedToTarget'}
            alive -= {e['params'].get('sessionId') for e in mine if e.get('method') == 'Target.detachedFromTarget'}
            check(not alive, '%d worker(s) of parts started ahead were left' % len(alive))
        # And what was not split leaves no division for the next run to start on.
        thrice = await ev('window.__ask(%s, true)' % json.dumps(run(with_split('auto'), 10, splitTimes=timed)))
        s4 = (done_of(thrice) or {}).get('split') or {}
        check(s4.get('used') is True and not s4.get('ahead'), 'parts were started on a division the last run did not take: %r'
              % ({k: s4.get(k) for k in ('used', 'ahead')},))
        check(thrice.get('digest') == once.get('digest'), 'run a third time, the run is not the same to the bit')
        # The model divided otherwise, run next in the same worker: the four parts started on the last division are let
        # go, it is solved in its own three, the same to the bit as in a fresh worker, and the run after it starts those
        # three ahead.
        coupled_kept = await ev('window.__ask(%s, true)' % json.dumps(run(coupled, 18, splitTimes=c_timed)))
        coupled_again = await ev('window.__ask(%s, true)' % json.dumps(run(coupled, 19, splitTimes=c_timed)))
        c1 = (done_of(coupled_kept) or {}).get('split') or {}
        c2 = (done_of(coupled_again) or {}).get('split') or {}
        check(c1.get('used') is True and c1.get('apart') is True and c1.get('parts') == 3 and not c1.get('ahead'),
              'divided otherwise, the parts started ahead were kept: %r' % ({k: c1.get(k) for k in ('used', 'apart', 'parts', 'ahead', 'why')},))
        check(c2.get('used') is True and c2.get('ahead') == AHEAD and c2.get('parts') == 3,
              'the run after it did not start its three parts ahead: %r' % ({k: c2.get(k) for k in ('used', 'parts', 'ahead', 'why')},))
        check(c_ref.get('digest') and c_ref['digest'] == coupled_kept.get('digest') == coupled_again.get('digest')
              and c_ref['labels'] == coupled_kept['labels'],
              'divided otherwise, the run is not the same to the bit as in a fresh worker')
        # 6. A far-field path's layers, sent after: the far-field example run again in the same worker, its parts
        # started ahead, holds the whole model's layers, and its series are the same to the bit.
        ff = await ev("fetch('examples/farfield.json').then((r) => r.json())")
        # With I-129 beside its U-238 chain, as test/run.js has it, and Cl-36 too: three parts, the chain and the two
        # tracers, these started once the whole model is built, and a path whose layers a part lays out otherwise
        # unless it is handed the whole model's. On an output grid, which a split needs.
        ff['nuclides'] = ff['nuclides'] + ['I-129', 'Cl-36']
        ff['simulation'] = dict(ff['simulation'], spacing='log', split='auto')
        ff['simulation'].pop('output_times', None)
        ff['expressions'] = []
        ff['compartments'][0]['entries'] = (ff['compartments'][0].get('entries') or []) + [
            {'index': {'Radionuclides': n}, 'initial': '1e12'} for n in ('I-129', 'Cl-36')]
        next(q for q in ff['parameters'] if q['name'] == 'Kd_matrix')['entries'].extend(
            {'index': {'Radionuclides': n}, 'value': 0} for n in ('I-129', 'Cl-36'))
        ff_first = await ev('window.__ask(%s)' % json.dumps(run(ff, 11)))
        ff_key = ((done_of(ff_first) or {}).get('times') or {}).get('key')
        ff_timed = {ff_key: dict(record, pace=[[100, 0], [10000, ff['simulation']['end_time']]])} if ff_key else {}
        ff_once = await ev('window.__ask(%s)' % json.dumps(run(ff, 12, splitTimes=ff_timed)))
        ff_twice = await ev('window.__ask(%s, true)' % json.dumps(run(ff, 13, splitTimes=ff_timed)))
        f1 = (done_of(ff_once) or {}).get('split') or {}
        f2 = (done_of(ff_twice) or {}).get('split') or {}
        check(f1.get('used') is True and f1.get('apart') is True and f1.get('parts') == 3 and not f1.get('ahead')
              and f2.get('used') is True and f2.get('apart') is True and f2.get('ahead') == AHEAD,
              'the far-field example: %r' % ([{k: f.get(k) for k in ('used', 'apart', 'ahead', 'parts', 'why')} for f in (f1, f2)],))
        check(ff_once.get('digest') and ff_once.get('digest') == ff_twice.get('digest'),
              'the far-field example, its parts started ahead, is not the same to the bit')

        # 7. The division a split that worked leaves, which the page keeps for the browser (src/ui/splittimes.js) and
        # sends with every run: a model's first run in a fresh worker -- a page opened again, or after a Stop -- starts
        # its parts on it, and is the same to the bit.
        AHEAD_KEPT = dict(AHEAD, kept=True)
        given = (done_of(once) or {}).get('division') or {}
        name, kept = given.get('name'), given.get('kept') or {}
        check(name and kept.get('workers') == 2 and len(kept.get('jobs') or []) == 4
              and sorted(i for j in kept['jobs'] for i in j) == [0, 1, 2, 3]
              and all(isinstance(n, int) and n > 0 for n in kept.get('states') or [None]),
              'the division a split that worked leaves: %r' % (given,))
        check((done_of(short) or {}).get('division') == {'name': name, 'kept': None},
              'a run not split does not let go of the division kept: %r' % ((done_of(short) or {}).get('division'),))
        divisions = {name: kept} if name else {}
        fresh = await ev('window.__ask(%s)' % json.dumps(run(with_split('auto'), 20, splitTimes=timed, divisions=divisions)))
        k1 = (done_of(fresh) or {}).get('split') or {}
        check(k1.get('used') is True and k1.get('apart') is True and k1.get('ahead') == AHEAD_KEPT and k1.get('parts') == 4,
              'a first run in a fresh worker did not start its parts on the division kept: %r'
              % ({k: k1.get(k) for k in ('used', 'apart', 'ahead', 'parts', 'why')},))
        check(fresh.get('digest') and fresh.get('digest') == once.get('digest'),
              'started on the division kept, the run is not the same to the bit')
        # Another model's division is not taken, nor one that cannot be this model's.
        other = await ev('window.__ask(%s)' % json.dumps(run(with_split('auto'), 21, splitTimes=timed, divisions={
            'x%s' % name: kept, name: {'jobs': [[0, 9]], 'states': [1], 'workers': 1}})))
        k2 = (done_of(other) or {}).get('split') or {}
        check(k2.get('used') is True and not k2.get('ahead') and other.get('digest') == once.get('digest'),
              'another model’s division, or one that makes no sense, was taken: %r' % ({k: k2.get(k) for k in ('used', 'ahead')},))
        # The model divided otherwise under the same name: the four parts started on the biosphere's division are let
        # go, it is solved in its own three, the same to the bit as in a fresh worker, and leaves its own division.
        c_fresh = await ev('window.__ask(%s)' % json.dumps(run(coupled, 22, splitTimes=c_timed, divisions=divisions)))
        k3 = (done_of(c_fresh) or {}).get('split') or {}
        c_div = (done_of(c_fresh) or {}).get('division') or {}
        check(k3.get('used') is True and k3.get('parts') == 3 and not k3.get('ahead') and c_fresh.get('digest') == c_ref.get('digest')
              and c_div.get('name') == name and len((c_div.get('kept') or {}).get('jobs') or []) == 3,
              'divided otherwise under the same name: %r' % (({k: k3.get(k) for k in ('used', 'parts', 'ahead')}, c_div),))
        # And the far-field example, its layers sent from inside the build to parts started on the division kept.
        ff_given = (done_of(ff_once) or {}).get('division') or {}
        ff_fresh = await ev('window.__ask(%s)' % json.dumps(run(ff, 23, splitTimes=ff_timed, divisions={
            ff_given.get('name') or '-': ff_given.get('kept')})))
        k4 = (done_of(ff_fresh) or {}).get('split') or {}
        check(k4.get('used') is True and k4.get('ahead') == AHEAD_KEPT and ff_fresh.get('digest') == ff_once.get('digest'),
              'the far-field example, started in a fresh worker on the division kept: %r'
              % ({k: k4.get(k) for k in ('used', 'ahead', 'parts', 'why')},))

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
