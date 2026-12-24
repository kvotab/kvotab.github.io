#!/usr/bin/env python3
"""A result drawn against the time points of its own top-level group.

A result file has one dataset of time points, /time, for every series in it.
A file that holds the results of several domains, each a top-level group, can
have domains with other time points than the rest: the doses of the biosphere
have a point on each side of a switch, which the releases do not. Such a
domain then has its time points beside /time as /time_<group>
(/time_biosphere), and /time is that of the groups without one
(rb-hdf5.js timePathFor). A series of that group is drawn against them: as a
dataset, in its group's chart, beside series of another group, in the Python
export, in the selection saved as a file, and from a file read lazily. Every
other file, and every other group of such a file, is read as before.

A file can also have no /time at all, only such a group's own, or a time for
each realisation (/time a matrix, a column for each): several of its series
selected together are drawn over those as one alone is, the realisation the
iteration field asks for.

The file is built in the page with h5wasm, so nothing binary is committed.
Start the server and the browser as in README.md, then

    python3 rb/tests/test-domain-time.py [memory | lazy | several]

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import json
import os
import sys
import tempfile
import urllib.request

import h5py
import websockets

from driver import open_page

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


def close(a, b, rel=1e-6):
    """The same numbers, to the float32 precision the chart holds a series in."""
    return len(a) == len(b) and all(abs(x - y) <= rel * max(abs(x), abs(y), 1e-300) for x, y in zip(a, b))


# The releases' time points, and the doses': a point on each side of two switches (the sides half a year apart, where a
# result file has them a millionth of the time apart or less: the page's h5wasm writes this file in single precision)
TIMES = [1.0, 10.0, 100.0, 1000.0, 10000.0, 100000.0]
TIMES_BIO = [1.0, 10.0, 100.0, 1000.0, 1000.5, 10000.0, 10000.5, 100000.0]
RNS = {'Cs-137': 1.0, 'I-129': 0.3}
RELEASE = {rn: [f * (1 + i) for i in range(len(TIMES))] for rn, f in RNS.items()}
# A dose that steps at each switch
DOSE = {rn: [f * 1e-6 * v for v in (1, 2, 3, 4, 40, 50, 5, 6)] for rn, f in RNS.items()}
NAME = {False: 'domain-time.h5', True: 'domain-time-lazy.h5'}

BUILD = r"""(async (lazy, name) => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/domain-time-' + Date.now() + '.h5';
  const t = %(times)s, tb = %(times_bio)s, release = %(release)s, dose = %(dose)s;
  const w = new File(path, 'w');
  const put = (g, name, data, attrs) => {
    const d = g.create_dataset({ name, data: Float64Array.from(data), shape: [data.length], dtype: '<f8' });
    for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
  };
  const nuclides = (g, unit, series) => {
    g.create_attribute('IndexLists', ['Radionuclides']);
    g.create_attribute('time_dependent', 'TRUE');
    g.create_attribute('probabilistic', 'FALSE');
    g.create_attribute('unit', unit);
    for (const [nuc, values] of Object.entries(series)) put(g, nuc, values, {});
  };
  const sum = (series) => Object.values(series)[0].map((_, i) => Object.values(series).reduce((a, v) => a + v[i], 0));
  try {
    put(w, 'time', t, { unit: 'years' });
    put(w, 'time_biosphere', tb, { unit: 'years' });
    for (const domain of ['nearfield', 'farfield']) {
      const sfr = w.create_group(domain).create_group('SFR');
      nuclides(sfr.create_group('release'), 'Bq/year', release);
      put(sfr, 'total', sum(release), { time_dependent: 'TRUE', unit: 'Bq/year' });
    }
    const sfr = w.create_group('biosphere').create_group('SFR');
    nuclides(sfr.create_group('dose'), 'Sv/year', dose);
    put(sfr, 'total', sum(dose), { time_dependent: 'TRUE', unit: 'Sv/year' });
  } finally {
    w.close();
  }
  const bytes = FS.readFile(path).slice();
  FS.unlink(path);
  if (lazy) await ingestHdf5Lazy(new window.File([bytes], name));
  else await ingestHdf5Buffer(name, bytes.buffer);
  await updateTabs(true);
  return { lazy: !!loadedFiles[name].__lazy, files: fileOrder.slice() };
})(%(lazy)s, %(name)s)"""

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  const tree = () => document.getElementById('tree');
  window.__row = (path, kind) => findTreeItem(path, { extra: kind ? '.' + kind : '', root: tree() });
  window.__open = async (paths) => {
    for (const p of paths) {
      const t = __row(p, 'group').querySelector('.tree-toggle');
      if (t.classList.contains('collapsed')) t.click();
      await __wait(700);
    }
    return true;
  };
  window.__click = async (path, kind, ctrl) => {
    __row(path, kind).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: !!ctrl }));
    await __wait(2500);
  };
  // The lines of the chart: their values as the file has them, and the time dataset their recipe reads
  window.__chart = () => (document.getElementById('plotlyChart').data || [])
    .filter(t => !t._isCIBand && !t._isSDOMBand && !t._isSDOMHatch)
    .map(t => ({
      name: t.name,
      x: Array.from(('_fileX' in t ? t._fileX : t.x) || [], Number),
      y: Array.from(('_fileY' in t ? t._fileY : t.y) || [], Number),
      time: t._py && t._py.x && t._py.x.op === 'time' ? (t._py.x.path || '/time') : null,
    }));
  window.__python = () => {
    const s = pyChartScript(document.getElementById('plotlyChart'));
    return s ? s.code.split('\n').filter(l => /= read\(/.test(l)) : null;
  };
  // The selection saved as a file, as the tree's menu saves it
  window.__package = async (name, paths) => {
    const payload = { mode: 'groups', items: paths.map(path => ({ fileKey: name, path })) };
    const plan = await rbPlanFetched(payload);
    const { buffer } = await rbBuildPackage(plan, 1000);
    const bytes = new Uint8Array(buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  return true;
})()"""


def scale_of(ds):
    """The path of the dimension scale on a dataset's first dimension."""
    try:
        return ds.dims[0][0].name
    except (IndexError, KeyError, RuntimeError):
        return None


def line(chart, name):
    return next((t for t in chart if t['name'] == name), None) or {'x': [], 'y': [], 'time': None}


async def run(page, lazy):
    name = NAME[lazy]
    how = 'read lazily' if lazy else 'in memory'
    print(f'\nthe file {how}')
    built = await page.ev(BUILD % {'times': json.dumps(TIMES), 'times_bio': json.dumps(TIMES_BIO),
                                   'release': json.dumps(RELEASE), 'dose': json.dumps(DOSE),
                                   'lazy': json.dumps(lazy), 'name': json.dumps(name)})
    check(f'the file is built and loaded, {how}', (built or {}).get('lazy'), lazy)
    await page.ev('__open(["/", "/nearfield", "/nearfield/SFR", "/biosphere", "/biosphere/SFR", "/farfield", "/farfield/SFR"])')

    # --- which time points a path has -----------------------------------------
    paths = ['/biosphere/SFR/total', '/biosphere/SFR/dose', '/biosphere', '/nearfield/SFR/total', '/farfield/SFR/release',
             '/time', '/time_biosphere', '/', '']
    got = await page.ev(f'(() => {{ const f = loadedFiles[{json.dumps(name)}]; '
                        f'return {json.dumps(paths)}.map(p => timePathFor(f, p)).concat([timePathFor(f), timePathFor(f, null)]); }})()')
    check('the biosphere has its own time points, every other path the file\'s',
          got, ['/time_biosphere'] * 3 + ['/time'] * 8)
    got = await page.ev(f'(() => {{ const f = loadedFiles[{json.dumps(name)}]; return [getTimeData(f), '
                        f'getTimeData(f, "/nearfield/SFR/total"), getTimeData(f, "/biosphere/SFR/total"), '
                        f'getTimeUnit(f, "/biosphere/SFR/total"), checkTimeProbabilistic(f, "/biosphere/SFR/total")]; }})()')
    check('  their values and unit', got, [TIMES, TIMES, TIMES_BIO, 'years', False])

    # --- a dataset --------------------------------------------------------------
    await page.ev("__click('/biosphere/SFR/total', 'dataset')")
    c = await page.ev('__chart()')
    t = c[0] if c else {'x': [], 'y': [], 'time': None}
    total_dose = [sum(DOSE[rn][i] for rn in RNS) for i in range(len(TIMES_BIO))]
    check('a dose is drawn against the biosphere\'s time points, all of them',
          (len(c), t['x'], close(t['y'], total_dose)), (1, TIMES_BIO, True))
    check('  and its Python recipe reads them', (t['time'], await page.ev('__python()')),
          ('/time_biosphere', [f'time_biosphere = read("{name}", "/time_biosphere")', f'total = read("{name}", "/biosphere/SFR/total")']))
    await page.ev("__click('/nearfield/SFR/total', 'dataset')")
    c = await page.ev('__chart()')
    t = c[0] if c else {'x': [], 'y': [], 'time': None}
    check('a release is drawn against /time, as before',
          (len(c), t['x'], close(t['y'], [sum(RELEASE[rn][i] for rn in RNS) for i in range(len(TIMES))])), (1, TIMES, True))
    check('  and its Python recipe reads /time', (t['time'], await page.ev('__python()')),
          ('/time', [f'time = read("{name}", "/time")', f'total = read("{name}", "/nearfield/SFR/total")']))

    # --- a dataset of each, in one chart ------------------------------------------
    await page.ev("__click('/biosphere/SFR/total', 'dataset', true)")
    c = await page.ev('__chart()')
    check('the two in one chart, each against its own time points',
          sorted((len(t['x']), t['x'] == TIMES, t['x'] == TIMES_BIO, t['time']) for t in c),
          [(6, True, False, '/time'), (8, False, True, '/time_biosphere')])
    reads = await page.ev('__python()') or []
    check('  the Python export reads both',
          (f'time = read("{name}", "/time")' in reads, f'time_biosphere = read("{name}", "/time_biosphere")' in reads), (True, True))

    # --- a group of radionuclides --------------------------------------------------
    await page.ev("__click('/biosphere/SFR/dose', 'group')")
    c = await page.ev('__chart()')
    check('the group of the doses: the radionuclides and the Total', sorted(t['name'] for t in c), ['Cs-137', 'I-129', 'Total'])
    check('  each against the biosphere\'s time points',
          [(t['x'] == TIMES_BIO, len(t['y'])) for t in c], [(True, 8)] * 3)
    check('  with their values', (close(line(c, 'Cs-137')['y'], DOSE['Cs-137']), close(line(c, 'I-129')['y'], DOSE['I-129']),
                                  close(line(c, 'Total')['y'], total_dose)), (True, True, True))
    reads = await page.ev('__python()') or []
    check('  the Python export reads the biosphere\'s time points and not /time',
          ([r for r in reads if '"/time' in r]), [f'time_biosphere = read("{name}", "/time_biosphere")'])
    await page.ev("__click('/farfield/SFR/release', 'group')")
    c = await page.ev('__chart()')
    check('the group of the releases against /time, as before',
          [(t['x'] == TIMES, len(t['y']), t['time']) for t in c if t['name'] != 'Total'], [(True, 6, '/time')] * 2)
    check('  the Python export reads /time alone', [r for r in (await page.ev('__python()') or []) if '"/time' in r],
          [f'time = read("{name}", "/time")'])

    # --- the selection saved as a file -----------------------------------------------
    b64 = await page.ev(f'__package({json.dumps(name)}, ["/nearfield", "/biosphere"])')
    with tempfile.TemporaryDirectory() as folder:
        saved = os.path.join(folder, 'package.h5')
        with open(saved, 'wb') as f:
            f.write(base64.b64decode(b64 or ''))
        with h5py.File(saved, 'r') as f:
            check('the selection saved as a file has both time datasets',
                  ('time' in f and f['time'][()].tolist(), 'time_biosphere' in f and f['time_biosphere'][()].tolist()),
                  (TIMES, TIMES_BIO))
            check('  each series on the scale of its own time points',
                  [scale_of(f[p]) for p in ('nearfield/SFR/total', 'nearfield/SFR/release/Cs-137',
                                             'biosphere/SFR/total', 'biosphere/SFR/dose/Cs-137')],
                  ['/time', '/time', '/time_biosphere', '/time_biosphere'])
            check('  and the series whole', (f['biosphere/SFR/total'].shape, f['nearfield/SFR/total'].shape), ((8,), (6,)))
    b64 = await page.ev(f'__package({json.dumps(name)}, ["/biosphere"])')
    with tempfile.TemporaryDirectory() as folder:
        saved = os.path.join(folder, 'package.h5')
        with open(saved, 'wb') as f:
            f.write(base64.b64decode(b64 or ''))
        with h5py.File(saved, 'r') as f:
            check('the biosphere alone saved as a file: its time points under their name, no /time',
                  (sorted(k for k in f if k.startswith('time')), scale_of(f['biosphere/SFR/dose/I-129'])),
                  (['time_biosphere'], '/time_biosphere'))


# Two files: one whose only time points are its group's own, and one with a time for each of three realisations, of which
# the second and the third end earlier (their times stop rising)
SEVERAL = r"""(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const make = async (name, fill) => {
    const path = '/several-' + Date.now() + '-' + name;
    const w = new File(path, 'w');
    const put = (g, name, data, shape, attrs = {}) => {
      const d = g.create_dataset({ name, data: Float64Array.from(data), shape, dtype: '<d' });
      for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
    };
    fill(w, put);
    w.close();
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    await ingestHdf5Buffer(name, bytes.buffer);
  };
  await make('own.h5', (w, put) => {
    put(w, 'time_bio', [0, 5, 10], [3], { unit: 'years' });
    const g = w.create_group('bio');
    put(g, 'a', [1, 2, 3], [3], { time_dependent: 'TRUE', unit: 'Bq' });
    put(g, 'b', [4, 5, 6], [3], { time_dependent: 'TRUE', unit: 'Bq' });
  });
  await make('each.h5', (w, put) => {
    put(w, 'time', [0, 0, 0,  10, 11, 12,  20, 22, 0,  30, 0, 0], [4, 3], { unit: 'years', probabilistic: 'TRUE' });
    const g = w.create_group('out');
    const run = { time_dependent: 'TRUE', probabilistic: 'TRUE', unit: 'Bq' };
    put(g, 'a', [1, 2, 3,  4, 5, 6,  7, 8, 0,  10, 0, 0], [4, 3], run);
    put(g, 'b', [10, 20, 30,  40, 50, 60,  70, 80, 0,  100, 0, 0], [4, 3], run);
  });
  await updateTabs(true);
  return fileOrder.slice();
})()"""


async def several(page):
    print('\nseveral at once')
    check('the two files are loaded', await page.ev(SEVERAL), ['own.h5', 'each.h5'])
    ready = "await (async () => { for (let i = 0; i < 200 && !(currentChartData && document.querySelector('.plotly-loading').style.display === 'none'); i++) await __wait(50); await __wait(200); })();"
    pick = ("(async (items) => { currentChartData = null; putSelection({ mode: items.length > 1 ? 'multi' : 'single', items }); %s"
            " return [__chart().map(t => [t.name, t.x, t.y, t.time]), document.getElementById('plotlyChart').layout.xaxis.title.text]; })" % ready)
    items = lambda f, *paths: json.dumps([{'fileKey': f, 'path': p} for p in paths])  # noqa: E731
    check('of a file with no /time but the group\'s own: over those, not a preview of their values',
          await page.ev(f"{pick}({items('own.h5', '/bio/a', '/bio/b')})"),
          [[['a', [0, 5, 10], [1, 2, 3], '/time_bio'], ['b', [0, 5, 10], [4, 5, 6], '/time_bio']], 'Time (years)'])
    # (their recipe reads a column of the times, not the whole of them)
    lines = {k: [['a', x, y, None], ['b', x, [10 * v for v in y], None]]
             for k, x, y in ((1, [0, 10, 20, 30], [1, 4, 7, 10]), (2, [0, 11, 22], [2, 5, 8]), (3, [0, 12], [3, 6]))}
    got = await page.ev(f"{pick}({items('each.h5', '/out/a', '/out/b')})")
    check('of one with a time for each realisation: the first, over its own times', got[0], lines[1])
    check('  the iteration field is there and goes to the last, and no band is offered', await page.ev(
        "[...['showIterNum', 'showCI', 'showSDOM'].map(id => document.getElementById(id).checkVisibility()), Number(document.getElementById('showIterNum').max)]"),
        [True, False, False, 3])
    for k in (2, 3, 1):
        await page.ev("(async (k) => { const n = document.getElementById('showIterNum'); n.value = k; n.dispatchEvent(new Event('input', { bubbles: true })); await __wait(700); })(%d)" % k)
        check(f'  realisation {k}', await page.ev('__chart().map(t => [t.name, t.x, t.y, t.time])'), lines[k])
    reads = await page.ev("pyChartScript(document.getElementById('plotlyChart')).code.split('\\n').filter(l => /^(time|a|b)\\w* = /.test(l))")
    check('  the Python that draws it reads the times once and a column of each', [len([r for r in reads or [] if '"/time"' in r]), len(reads or []) >= 3], [1, True])


async def main():
    parts = sys.argv[1:] or ['memory', 'lazy', 'several']
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    # The file in memory, then read lazily: a page of its own each
    for part in parts:
        lazy = part == 'lazy'
        async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
            tid, page = await open_page(bws, settle=7)
            try:
                await page.ev(HELPERS)
                await (several(page) if part == 'several' else run(page, lazy))
                errors = [m for kind, m in page.logs if kind in ('error', 'exception') and 'favicon' not in m.lower()]
                check('no errors in the console', errors, [])
                warned = [m for kind, m in page.logs if 'before it was loaded' in m]
                check('nothing was read before it was loaded', warned, [])
            finally:
                await bws.send(json.dumps({'id': 99, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    print(f'\n{checks - len(failures)} of {checks} checks pass')
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
