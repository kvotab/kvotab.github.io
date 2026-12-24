#!/usr/bin/env python3
"""The colours lines have by their names, and what a dark chart draws them in.

The colours are for white paper (NAMED_LINE_STYLES in rb-chart-axes.js). On the
dark theme's plot Tc-99's navy stood off it by 1.1:1 and C-14's blue by 2:1:
there a line that stands off by less than 3:1 is drawn lighter, just far
enough and in its own hue, and black in the text's colour.

    table    every colour of the table: which are moved, how far, in what hue,
             that no two become one, and that each has its own again for the
             light theme and the exports
    chart    a group of nuclides with their bands and one realisation, drawn
             in the dark theme, in the light one and in the dark one again;
             several datasets, whose colours are not the table's; what the
             Excel workbook and the Python script say of them

The contrasts are worked out here, not by the page. Builds its file in the
page. Start the server and the browser as in README.md, then

    python3 rb/tests/test-line-colours.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import math
import re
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
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


PLOT = '#151a20'   # the dark theme's plot


def rgb(css):
    if css.startswith('#'):
        return tuple(int(css[i:i + 2], 16) for i in (1, 3, 5))
    return tuple(int(v) for v in re.findall(r'\d+', css)[:3])


def hexa(css):
    return '#%02X%02X%02X' % rgb(css)


def light(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def contrast(a, b):
    p, q = (sum(k * light(v) for k, v in zip((0.2126, 0.7152, 0.0722), rgb(c))) + 0.05 for c in (a, b))
    return max(p, q) / min(p, q)


def hue(css):
    """OKLab's hue, in degrees."""
    r, g, b = (light(v) for v in rgb(css))
    l = math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m = math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return math.degrees(math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
                                   1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s)) % 360


HELPERS = r"""(async () => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__drawn = async () => {
    await __wait(50);
    await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
    await __wait(300);
  };
  window.__theme = async (name) => { document.documentElement.setAttribute('data-theme', name); await __wait(500); await __drawn(); };
  window.__of = (name) => (document.getElementById('plotlyChart').data || []).filter(t => t.name === name).map(t => t.line.color)[0];
  // A band's fill, or a dotted line's colour, by the line it is of
  window.__bands = () => { const data = document.getElementById('plotlyChart').data;
    return data.filter(t => t._isCIBand && t.fillcolor).map(t => [(data.find(l => l._bandKey === t._bandOf) || {}).name, t.fillcolor]).filter(([name]) => name); };
  window.__iteration = () => document.getElementById('plotlyChart').data.filter(t => t._isIterTrace).map(t => [t.name.split('\u2013 ')[1], t.line.color]);
  // The chart as a Python script, and the XML of the charts of its Excel workbook
  window.__exports = async () => {
    const make = URL.createObjectURL;
    let blob = null;
    URL.createObjectURL = (b) => { if (b instanceof Blob) blob = b; return make.call(URL, b); };
    try { await downloadChartDataAsExcel(); await __until(() => blob); } finally { URL.createObjectURL = make; }
    const zip = await JSZip.loadAsync(blob);
    const charts = Object.keys(zip.files).filter(name => /^xl\/charts\/chart\d+\.xml$/.test(name));
    return [pyChartScript(document.getElementById('plotlyChart')).code, (await Promise.all(charts.map(name => zip.file(name).async('string')))).join('')];
  };
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/colours-' + Date.now() + '.h5';
  const w = new File(path, 'w');
  try {
    const put = (g, name, data, shape) => g.create_dataset({ name, data: Float64Array.from(data), shape, dtype: '<d' });
    put(w, 'time', [0, 10, 20, 40], [4]).create_attribute('unit', 'years');
    const group = (name, probabilistic) => { const g = w.create_group(name);
      for (const [k, v] of Object.entries({ time_dependent: 'TRUE', probabilistic, unit: 'Bq/year' })) g.create_attribute(k, v); return g; };
    const doses = group('doses', 'TRUE');
    doses.create_attribute('IndexLists', ['Radionuclides']);
    ['C-14', 'H-3', 'Tc-99', 'Ra-226', 'Cs-137', 'Sn-126'].forEach((name, i) => put(doses, name, Array.from({ length: 12 }, (_, k) => (i + 1) * (k + 1)), [4, 3]));
    const several = group('several', 'FALSE');
    for (let i = 0; i < 13; i++) put(several, 'line ' + i, [i, i + 1, i + 2, i + 3], [4]);
  } finally { w.close(); }
  const bytes = FS.readFile(path).slice();
  FS.unlink(path);
  await ingestHdf5Buffer('colours.h5', bytes.buffer);
  await updateTabs(true);
  await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true');
  window.__pick = async (paths, mode) => { putSelection({ mode, items: paths.map(path => ({ path, fileKey: 'colours.h5' })) }); await __drawn(); };
  return true;
})()"""


async def table(page):
    ev = page.ev
    print('\nthe table')
    own = await ev('Object.fromEntries(Object.entries(NAMED_LINE_STYLES).map(([name, s]) => [name, s.color]))')
    drawn = await ev('Object.fromEntries(Object.entries(NAMED_LINE_STYLES).map(([name, s]) => [name, chartLineColor(s.color, true)]))')
    check('there is one', len(own) > 90)
    dim = sorted(n for n, c in own.items() if contrast(c, PLOT) < 3)
    check('what stands off the dark plot by less than 3:1, and no other, has another colour there',
          sorted(n for n in own if rgb(own[n]) != rgb(drawn[n])), dim)
    check('  C-14, H-3, Tc-99, Ra-226, Th-230 and the Total among it', {'C-14', 'H-3', 'Tc-99', 'Ra-226', 'Th-230', 'Total'} <= set(dim))
    check('  each stands off it by 3:1 then', [n for n in own if contrast(drawn[n], PLOT) < 3], [])
    black = [n for n in dim if rgb(own[n]) == (0, 0, 0)]
    check('  and by no more than it takes', [(n, round(contrast(drawn[n], PLOT), 2)) for n in dim if n not in black and contrast(drawn[n], PLOT) > 3.1], [])
    turned = {n: abs((hue(own[n]) - hue(drawn[n]) + 180) % 360 - 180) for n in dim if n not in black}
    check('  in its own hue', {n: round(d) for n, d in turned.items() if d > 12}, {})
    check('  black in the colour of the text', {drawn[n] for n in black}, {'rgb(228, 232, 236)'})
    check('no two colours have become one', len({rgb(c) for c in drawn.values()}), len({rgb(c) for c in own.values()}))
    back = await ev('Object.fromEntries(Object.entries(NAMED_LINE_STYLES).map(([name, s]) => [name, lightThemeColor(chartLineColor(s.color, true))]))')
    check('each has its own again for the light theme', [n for n in own if rgb(back[n]) != rgb(own[n])], [])
    check('in the light theme all are as they are', await ev('Object.values(NAMED_LINE_STYLES).filter(s => chartLineColor(s.color, false) !== s.color).length'), 0)
    check('a band keeps its opacity, there and back; what is no colour is left alone', await ev(
        "[chartLineColor('rgba(0, 0, 255, 0.2)', true), lightThemeColor(chartLineColor('rgba(0, 0, 255, 0.2)', true)), chartLineColor('hsl(9 9% 9%)', true), chartLineColor(null, true), chartLineColor('rgba(255, 255, 255, 0)', true)]"),
        [drawn['C-14'].replace('rgb', 'rgba').replace(')', ', 0.2)'), 'rgba(0, 0, 255, 0.2)', 'hsl(9 9% 9%)', None, 'rgba(255, 255, 255, 0)'])
    return own, drawn


async def chart(page, own, drawn):
    ev = page.ev
    print('\non a chart')
    names = ['C-14', 'H-3', 'Tc-99', 'Ra-226', 'Cs-137', 'Sn-126']
    lines = f'Object.fromEntries({json.dumps(names)}.map(n => [n, __of(n)]))'
    asked = {n: rgb(drawn[n]) for n in names}
    mine = {n: rgb(own[n]) for n in names}
    seen = lambda got: {n: rgb(c) for n, c in got.items()}  # noqa: E731
    await ev("__theme('dark')")
    await ev("__pick(['/doses'], 'group')")
    check('the dark theme: each line in the colour for it', seen(await ev(lines)), asked)
    await ev("(async () => { document.getElementById('showCI').click(); await __wait(400); const n = document.getElementById('showIterNum'); n.value = '2'; n.dispatchEvent(new Event('input', { bubbles: true })); await __drawn(); })()")
    bands = dict(await ev('__bands()'))
    check('  its band and one realisation of it too', [{n: rgb(bands.get(n, '#000')) for n in names}, seen(dict(await ev('__iteration()')))], [asked, asked])
    text, book = await ev('__exports()')
    check('  the Python script has the table\'s own, and none of the dark theme\'s',
          [[n for n in names if f'"{hexa(own[n])}"' not in text], [n for n in names if drawn[n] != own[n] and hexa(drawn[n]) in text]], [[], []])
    check('  and so has the Excel workbook', [[n for n in names if hexa(own[n])[1:] not in book], [n for n in names if drawn[n] != own[n] and hexa(drawn[n])[1:] in book]], [[], []])
    await ev("__theme('light')")
    bands = dict(await ev('__bands()'))
    check('the light theme: its own again, the bands and the realisation too',
          [seen(await ev(lines)), {n: rgb(bands.get(n, '#111')) for n in names}, seen(dict(await ev('__iteration()')))], [mine, mine, mine])
    await ev("__theme('dark')")
    check('and the dark one once more', seen(await ev(lines)), asked)

    await ev("__pick(Array.from({ length: 13 }, (_, i) => '/several/line ' + i), 'multi')")
    got = await ev("Array.from({ length: 13 }, (_, i) => __of('line ' + i))")
    check('several datasets, in colours of their own: each stands off the dark plot', [i for i, c in enumerate(got) if contrast(c, PLOT) < 3], [])
    await ev("__theme('light')")
    check('  and in the light theme they are as they were', await ev("[7, 12].map(i => __of('line ' + i))"), ['rgb(52, 73, 94)', 'rgb(142, 68, 173)'])


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=1)
        try:
            for _ in range(300):
                if await page.ev("document.readyState === 'complete' && typeof chartLineColor === 'function' && typeof _steps !== 'undefined'") is True:
                    break
                await asyncio.sleep(0.1)
            was = await page.ev("document.documentElement.getAttribute('data-theme')")
            await page.ev(HELPERS)
            await chart(page, *await table(page))
            check('nothing on the console', page.logs[:3], [])
            await page.ev(f"document.documentElement.setAttribute('data-theme', {json.dumps(was or 'light')})")
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
            await bws.recv()
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
