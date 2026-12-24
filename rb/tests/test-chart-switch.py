#!/usr/bin/env python3
"""A chart drawn after another kind of chart is the chart it is when drawn first.

The page draws four kinds of chart in the same place: a dataset over time,
several datasets over time, a group's members over time, and the data preview
of a dataset that does not vary over time (a histogram of its values, or each
against its place). A time chart has one row of controls and the preview
another, and each chart keeps what the page needs to draw it again. What one
kind leaves behind must not show in the next:

  - after a preview, a time chart of any of the three kinds has the time
    chart's controls and not the preview's, and the page no longer counts a
    preview as what is on the chart: a change of theme draws a preview again
    from what it kept, and would put it over the time chart;
  - a group's chart has the room for its legend that it has on a page just
    opened, whatever was drawn before it. A dataset's chart has more, for its
    longer names, and the layouts once shared the one object the room was
    written in.

Every time chart goes through renderChart (rb-chart-base.js), which sets the
controls and the page's record; the preview through createPdfHistogram
(rb-chart-preview.js).

The file is built in the page with h5wasm, so nothing binary is committed.
Start the server and the browser as in README.md, then

    python3 rb/tests/test-chart-switch.py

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


# time 1 .. 12. a and b vary over time; v is thirty numbers that do not, which
# the data preview draws; nuc is a group of two radionuclides over time, drawn
# with their total (Show Total is ticked on a page just opened).
BUILD = r"""(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/chart-switch-' + Date.now() + '.h5';
  const n = 12;
  const t = Float64Array.from({ length: n }, (_, i) => i + 1);
  const w = new File(path, 'w');
  const put = (g, name, data, shape, attrs) => {
    const d = g.create_dataset({ name, data: Float64Array.from(data), shape, dtype: '<f8' });
    for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
  };
  try {
    put(w, 'time', t, [n], { unit: 'years' });
    put(w, 'a', Array.from(t, v => 2 * v), [n], { unit: 'Sv/year', time_dependent: 'TRUE' });
    put(w, 'b', Array.from(t, v => 3 * v), [n], { unit: 'Sv/year', time_dependent: 'TRUE' });
    put(w, 'v', Array.from({ length: 30 }, (_, i) => (i * 7) % 11), [30], { unit: 'm' });
    const g = w.create_group('nuc');
    g.create_attribute('IndexLists', ['Radionuclides']);
    g.create_attribute('time_dependent', 'TRUE');
    for (const nuc of ['Cs-137', 'I-129']) put(g, nuc, Array.from(t, v => 5 * v), [n], { unit: 'Bq', time_dependent: 'TRUE' });
  } finally {
    w.close();
  }
  const name = 'chart-switch.h5';
  loadedFileBuffers[name] = FS.readFile(path).slice().buffer;
  loadedFiles[name] = tellsDamage(new File(path, 'r'));
  fileStates[name] = true;
  if (!fileOrder.includes(name)) fileOrder.push(name);
  await updateTabs(true);
  return fileOrder.slice();
})()"""

# What is on the chart: which row of controls shows, whether the page counts
# a preview as drawn, the names of the lines, the room right of the plot.
HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__chart = () => {
    const el = document.getElementById('plotlyChart');
    return {
      timeControls: document.querySelector('#plotlyChartContainer .chart-controls').style.display !== 'none',
      previewControls: document.getElementById('histControls').style.display !== 'none',
      preview: currentPdfHistogram,
      lines: (el.data || []).filter(tr => (tr.type || 'scatter') === 'scatter' && tr.mode !== 'markers').length,
      right: el.layout && el.layout.margin ? el.layout.margin.r : null,
    };
  };
  window.__do = async (fn, ms = 1500) => { await fn(); await __wait(ms); return __chart(); };
  window.__several = () => EventBus.emit('selection:changed', { mode: 'multi', items: [
    { path: '/a', fileKey: 'chart-switch.h5' }, { path: '/b', fileKey: 'chart-switch.h5' }] });
  return true;
})()"""

PREVIEW = {'timeControls': False, 'previewControls': True, 'preview': True}
TIME = {'timeControls': True, 'previewControls': False, 'preview': False}


def controls(got):
    """The part of a chart's state that says which kind of chart the page takes it for."""
    return {k: got[k] for k in ('timeControls', 'previewControls', 'preview')}


async def draw(page, action, ms=1500):
    return await page.ev(f"__do(async () => {{ {action} }}, {ms})")


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'],
                                  max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        theme = await page.ev("document.documentElement.getAttribute('data-theme')")
        try:
            check('the file is built and loaded', await page.ev(BUILD), ['chart-switch.h5'])
            await page.ev(HELPERS)

            group = "findTreeItem('/nuc', { extra: '.group' }).click();"
            preview = "selectDataset('/v');"

            # --- the room for the legend ---------------------------------------
            first = await draw(page, group, 2500)
            check('a group drawn on a page just opened is a time chart', controls(first), TIME)
            check('  of its two members and their total', first['lines'], 3)
            check('  with 150 px right of the plot for its legend', first['right'], 150)
            got = await draw(page, "selectDataset('/a');")
            check('a dataset drawn after it has 200 px there, for its longer names', got['right'], 200)
            got = await draw(page, group, 2500)
            check('  and the group drawn again has the 150 px it had', got['right'], first['right'])

            # --- after a preview -------------------------------------------------
            got = await draw(page, preview)
            check('a dataset that does not vary over time is drawn by the data preview', controls(got), PREVIEW)
            got = await draw(page, "selectDataset('/a');")
            check('a dataset over time drawn after it has the time chart\'s controls', controls(got), TIME)
            check('  and is one line', got['lines'], 1)

            await draw(page, preview)
            got = await draw(page, "__several();")
            check('several datasets over time drawn after a preview have them too', controls(got), TIME)
            check('  and are two lines', got['lines'], 2)
            # A change of theme draws a preview again where the page counts one as drawn
            got = await draw(page, "document.documentElement.setAttribute('data-theme', 'dark');")
            check('  which a change of theme leaves on the chart', (controls(got), got['lines']), (TIME, 2))
            got = await draw(page, "document.documentElement.setAttribute('data-theme', 'light');")
            check('  and the change back', (controls(got), got['lines']), (TIME, 2))

            await draw(page, preview)
            got = await draw(page, group, 2500)
            check('a group drawn after a preview has the time chart\'s controls', controls(got), TIME)
            check('  and its two members and their total', got['lines'], 3)

            got = await draw(page, preview)
            check('the preview drawn after a time chart has its own controls', controls(got), PREVIEW)
            got = await draw(page, "document.documentElement.setAttribute('data-theme', 'dark');")
            check('  and a change of theme draws it again', controls(got), PREVIEW)

            check('no console errors throughout', page.logs[:3], [])
        finally:
            await page.ev("(v => { if (v === null) document.documentElement.removeAttribute('data-theme');"
                          " else document.documentElement.setAttribute('data-theme', v); return true; })(%s)"
                          % json.dumps(theme))
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                       'params': {'targetId': tid}}))
            await bws.recv()

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
