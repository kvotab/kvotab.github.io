#!/usr/bin/env python3
"""The bands of the degradation states, drawn in the colours of their names.

A result file says which degradation state the barriers are in over time: a
dataset in /IndexLists holds the time each span ends, and its Index attribute
the state of each span, the first one named twice since the first span starts
at zero (laid out as test-axes.py's `_phase`). Chosen as the chart's
background, each span is a band in the colour that NAMED_LINE_STYLES
(rb-chart-axes.js) gives its name, at an opacity of 0.24. A name the table
does not have gets a colour made from the name.

The physical degradation states were named Intact, Moderately degraded,
Severely degraded and Completely degraded. Newer files name them by time
period, TP1 to TP4, and those got colours made from their names, which did
not show which state came first. They now have the colours of the four older
names, in order, so a file of either kind is drawn alike. The states run from
pale to dark as the concrete degrades, and No barrier, which can follow the
four, is the darkest: a band darker than the one before it at each step, as
the report's strips are. (Until 15 December 2026 they ran from dark to pale,
and No barrier was white, which drew no band on a light page.) A name the
table does not have, TP5, still gets a colour of its own: that is the control,
which shows that the check can tell a named colour from one made from a name.

The file is built in the page with h5wasm. Index is written as h5py writes a
list of names, an array of strings.

Start the server and the browser as in README.md, then

    python3 rb/tests/test-state-bands.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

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


# The colours of the bands: the table's, at an opacity of 0.24.
INTACT = 'rgba(220,230,242,0.24)'
MODERATELY = 'rgba(185,205,229,0.24)'
SEVERELY = 'rgba(149,179,216,0.24)'
COMPLETELY = 'rgba(79,129,189,0.24)'
NO_BARRIER = 'rgba(54,95,146,0.24)'

# (dataset in /IndexLists, its Name, the end of each span, the state of each span)
SOURCES = [
    ('_physical_degradation_states_', 'Physical degradation states',
     [0, 1000, 20000, 50000, 100000], ['TP1', 'TP1', 'TP2', 'TP3', 'TP4']),
    ('_older_names_', 'Physical degradation states, older names',
     [0, 1000, 20000, 50000, 100000],
     ['Intact', 'Intact', 'Moderately degraded', 'Severely degraded', 'Completely degraded']),
    ('_then_no_barrier_', 'Physical degradation states, then no barrier',
     [0, 1000, 20000, 50000, 55600, 100000], ['TP1', 'TP1', 'TP2', 'TP3', 'TP4', 'No barrier']),
    ('_not_in_the_table_', 'A state the table does not name',
     [0, 1000, 100000], ['TP1', 'TP1', 'TP5']),
]

# A point inside each span of the four states.
FOUR = {500: INTACT, 10000: MODERATELY, 30000: SEVERELY, 70000: COMPLETELY}


def luminance(rgba, page=255):
    """The relative luminance of a band's colour as drawn over a page of this grey."""
    *rgb, alpha = (float(v) for v in rgba[rgba.index('(') + 1:-1].split(','))
    lin = [(c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
           for c in ((alpha * v + (1 - alpha) * page) / 255 for v in rgb)]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

BUILD = """(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/state-bands-' + Date.now() + '.h5';
  const n = 101;
  const t = Float64Array.from({ length: n }, (_, i) => i * 1000);
  const w = new File(path, 'w');
  try {
    w.create_dataset({ name: 'time', data: t, shape: [n], dtype: '<f8' }).create_attribute('unit', 'years');
    const d = w.create_group('repository').create_dataset({
      name: 'release', data: Float64Array.from(t, v => 1 + v / 1000), shape: [n], dtype: '<f8' });
    d.create_attribute('unit', 'Bq/year');
    d.create_attribute('time_dependent', 'True');
    const lists = w.create_group('IndexLists');
    for (const [key, name, ends, states] of %s) {
      const s = lists.create_dataset({ name: key, data: Float64Array.from(ends), shape: [ends.length], dtype: '<f8' });
      s.create_attribute('Name', name);
      s.create_attribute('time_dependent', 'False');
      s.create_attribute('Index', states);
    }
  } finally {
    w.close();
  }
  const name = 'states.h5';
  loadedFileBuffers[name] = FS.readFile(path).slice().buffer;
  loadedFiles[name] = tellsDamage(new File(path, 'r'));
  fileStates[name] = true;
  if (!fileOrder.includes(name)) fileOrder.push(name);
  await updateTabs(true);
  return fileOrder.slice();
})()""" % json.dumps(SOURCES)

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__options = () => [...document.getElementById('backgroundSourceSelect').options].map(o => o.textContent);
  window.__choose = async (key) => {
    const sel = document.getElementById('backgroundSourceSelect');
    const value = [...sel.options].map(o => o.value).find(v => v.endsWith('/' + key));
    if (!value) return null;
    sel.value = value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await __wait(1500);
    return value;
  };
  window.__bands = () => (document.getElementById('plotlyChart').layout.shapes || [])
    .filter(s => s.name === BACKGROUND_SHAPE_NAME)
    .map(s => [Number(s.x0), Number(s.x1), s.fillcolor]);
  window.__colours = (xs) => Object.fromEntries(xs.map(x => {
    const band = __bands().find(([x0, x1]) => x0 <= x && x < x1);
    return [x, band ? band[2] : null];
  }));
  return true;
})()"""

# Where x (in years) is on screen, if it is on the axis at all.
WHERE = """((x) => {
  const pd = document.getElementById('plotlyChart');
  const xa = pd._fullLayout.xaxis, ya = pd._fullLayout.yaxis;
  const r = pd.getBoundingClientRect();
  const lin = xa.type === 'log' ? Math.log10(x) : x;
  if (lin < Math.min(...xa.range) || lin > Math.max(...xa.range)) return null;
  return [r.left + xa._offset + xa.l2p(lin), r.top + ya._offset + ya._length / 2];
})(%s)"""

TIP = """(() => {
  const t = document.getElementById('backgroundOverlayTooltip');
  return t && t.style.display !== 'none' ? t.textContent : null;
})()"""


async def tooltip_at(page, x):
    at = await page.ev(WHERE % json.dumps(x))
    if at is None:
        return 'off the axis'
    for dx in (-4, 0):
        await page.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at[0] + dx, 'y': at[1]})
    await asyncio.sleep(0.05)
    return await page.ev(TIP)


async def colours(page, key, xs):
    """The colour of the band at each of xs, with the background `key` chosen."""
    chosen = await page.ev('__choose(%s)' % json.dumps(key))
    if not chosen:
        return f'{key} is not offered'
    got = await page.ev('__colours(%s)' % json.dumps(list(xs)))
    return {int(x): c for x, c in got.items()}


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'],
                                  max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        try:
            check('the file built and loaded', await page.ev(BUILD), ['states.h5'])
            await page.ev(HELPERS)
            await page.ev("""(async () => {
              selectDataset('/repository/release');
              await __wait(1500);
              const b = document.querySelector('#xScaleToggle button[data-value=linear]');
              if (!b.classList.contains('active')) { b.click(); await __wait(1500); }
            })()""")
            offered = await page.ev('__options()')
            check('the background list offers the four by their names',
                  [name for _, name, _, _ in SOURCES if name not in offered], [])

            tp = await colours(page, '_physical_degradation_states_', FOUR)
            check('TP1-TP4: drawn in the colours of the four older names, in order', tp, FOUR)
            tp_bands = await page.ev('__bands()')
            check('  the time axis is linear', await page.ev(
                "document.getElementById('plotlyChart')._fullLayout.xaxis.type"), 'linear')
            check('  a band names its state as the file does', [await tooltip_at(page, x) for x in (500, 30000, 70000)],
                  ['TP1', 'TP3', 'TP4'])

            older = await colours(page, '_older_names_', FOUR)
            check('the older names: the same colours', older, FOUR)
            check('  band for band the same as TP1-TP4', await page.ev('__bands()'), tp_bands)

            then = await colours(page, '_then_no_barrier_', [*FOUR, 52000, 70000])
            check('TP1-TP4, then No barrier: No barrier the darkest', then,
                  {**FOUR, 52000: COMPLETELY, 70000: NO_BARRIER})
            ramp = [then.get(x) for x in (500, 10000, 30000, 52000, 70000)] if isinstance(then, dict) else []
            check('  each band darker than the one before it, on a light page',
                  len(ramp) == 5 and all(luminance(a) > luminance(b) for a, b in zip(ramp, ramp[1:])), True)

            other = await colours(page, '_not_in_the_table_', [500, 50000])
            check('control: TP1 named, TP5 not in the table', other.get(500) if isinstance(other, dict) else other, INTACT)
            check('  TP5 gets a colour made from its name',
                  str(other.get(50000) if isinstance(other, dict) else other).startswith('hsla('), True)

            check('no console errors throughout', page.logs[:3], [])
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                       'params': {'targetId': tid}}))

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
