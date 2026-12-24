#!/usr/bin/env python3
"""What the data preview is drawn against (rb-chart-against.js): Line, Scatter
and the X axis field.

    vectors  a vector as a line: against its file's time points without being
             asked, against another vector of its group or of a group above it,
             or its place; the choice kept for what is selected next; its unit
             in the title; names that are mark-up; log axes, and when they are
             offered
    several  two selected together, one of them what the other is drawn
             against; two files, each against its own time points
    matrix   a matrix by its columns or its rows, by the length of what it is
             against; and one of 70,000 rows, or columns, as a heatmap
    lazy     the same of a file read a piece at a time, whose values come later
    note     series over time selected with others that are not: what is left
             out of the chart is said
    late     a chart overtaken by another selection while it is prepared is
             not drawn over it

Builds its files in the page. Start the server and the browser as in
README.md, then

    python3 rb/tests/test-preview.py [vectors | several | matrix | lazy | note | late]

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
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


# '<d' is 64 bits to h5wasm.
HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__file = async (write) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/preview-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const f = new File(path, 'w');
    const at = (p) => { const n = p.lastIndexOf('/'); return [n > 0 ? f.get(p.slice(0, n)) : f, p.slice(n + 1)]; };
    const say = (node, attrs) => { for (const [k, v] of Object.entries(attrs)) node.create_attribute(k, v); };
    const group = (p, attrs = {}) => { const [g, name] = at(p); g.create_group(name); say(f.get(p), attrs); };
    const set = (p, data, attrs = {}, shape = null) => {
      const [g, name] = at(p);
      g.create_dataset({ name, data: Float64Array.from(data), shape: shape || [data.length], dtype: '<d' });
      say(f.get(p), attrs);
    };
    try { write({ group, set }); f.flush(); } finally { f.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    return bytes.buffer;
  };
  window.__open = async (files, lazy = false) => {
    for (const [name, bytes] of Object.entries(files)) {
      if (lazy) await ingestHdf5Lazy(new File([bytes], name)); else await ingestHdf5Buffer(name, bytes.slice(0));
    }
    await updateTabs(true);
    await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true');
  };
  const drawn = () => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; };
  // Select items, and wait for their panel and their chart
  window.__select = async (...items) => {
    const told = items.map(i => (typeof i === 'string' ? { path: i, fileKey: fileOrder[0] } : i));
    putSelection({ mode: told.length > 1 ? 'multi' : 'single', items: told });
    await __until(() => !document.querySelector('#info .loading') && drawn());
    await __wait(60);
  };
  window.__settled = async () => { await __wait(60); await __until(drawn); };
  window.__draw = async (mode) => { document.querySelector(`#histModeToggle [data-mode="${mode}"]`).click(); await __settled(); };
  window.__against = async (value) => {
    const s = document.getElementById('histXSelect');
    s.value = value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await __settled();
    return s.value;
  };
  window.__press = async (id) => { document.getElementById(id).click(); await __settled(); };
  const shown = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
  // The X axis field: its choices, and the one it stands on; null where it is not shown
  window.__field = () => {
    if (!shown('histXLabel')) return null;
    const s = document.getElementById('histXSelect');
    return [[...s.options].map(o => o.textContent), s.options[s.selectedIndex].textContent];
  };
  const some = (v) => { const a = Array.from(v); return a.length > 6 ? [a.length, ...a.slice(0, 3)] : a; };
  window.__lines = () => document.getElementById('plotlyChart').data
    .filter(t => !/Mean|P5|P50|P95/.test(t.name)).map(t => [t.name, t.mode, some(t.x), some(t.y)]);
  // (Plotly puts a space of no width on either side of a raised figure)
  window.__titles = () => ['xtitle', 'ytitle'].map(c => ((document.querySelector('#plotlyChart .' + c) || {}).textContent || '').replace(/\u200b/g, ''));
  window.__types = () => { const l = document.getElementById('plotlyChart')._fullLayout; return [l.xaxis.type, l.yaxis.type]; };
  // The ticks for log axes: x and y, whether each is there, on, and what it says
  window.__logs = () => [['histLogXLabel', 'histLogX'], ['histLogLabel', 'histLogScale']].map(([l, i]) =>
    (shown(l) ? [document.getElementById(i).checked, document.getElementById(l).textContent.trim()] : null));
  return true;
})()"""

# depth 0 10 … 590, with a flux and a level beside it; /time is as long, and
# what is in /deep/below is as long too, two groups under it. `short` is of
# another length, `minus` goes below zero, `long` has 150 values.
VECTORS = r"""(async () => {
  const n = 60, up = (f, m = n) => Array.from({ length: m }, (_, i) => f(i));
  window.__one = await __file(({ group, set }) => {
    set('/time', up(i => i * 100), { unit: 'years' });
    group('/hole');
    set('/hole/depth', up(i => i * 10), { unit: 'm' });
    set('/hole/flux', up(i => i * i), { unit: 'Bq/year' });
    set('/hole/level', up(i => i + 1));
    set('/hole/minus', up(i => i - 30));
    set('/hole/short', [1, 2, 3]);
    set('/hole/long', up(i => i + 1, 150));
    set('/hole/reach', up(i => 2 * i + 1, 150), { unit: 'm<sup>2</sup>' });
    set('/hole/5" <b>pipe %{x}', up(i => i + 5));
    group('/deep'); group('/deep/below');
    set('/deep/below/other', up(i => 60 - i));
    set('/deep/near', up(i => i / 2));
  });
  await __open({ 'one.h5': __one });
  return fileOrder;
})()"""


async def start(bws):
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof previewAgainst === 'function' && typeof putSelection === 'function'") is True:
            break
        await asyncio.sleep(0.1)
    await page.ev(HELPERS)
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def vectors(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\na vector as a line')
        await ev(VECTORS)
        await ev("__select('/hole/flux')")
        check('it opens as a histogram, with nothing to be drawn against', await ev('[__field(), document.getElementById("plotlyChart").data[0].type]'), [None, 'histogram'])
        await ev("__draw('line')")
        check('as a line it is drawn against the time points of its file', await ev('__lines()'),
              [['flux', 'lines+markers', [60, 0, 100, 200], [60, 0, 1, 4]]])
        check('  with both named, and their units', await ev('__titles()'), ['time (years)', 'flux (Bq/year)'])
        check('  the rest to choose from: of its group by name, of a group above by path; not itself, nor what is of another length',
              await ev('__field()'), [['Element', '/time', '5" <b>pipe %{x}', 'depth', 'level', 'minus'], '/time'])
        await ev("__against('/hole/depth')")
        check('against another of its group', await ev('[__lines(), __titles()]'),
              [[['flux', 'lines+markers', [60, 0, 10, 20], [60, 0, 1, 4]]], ['depth (m)', 'flux (Bq/year)']])
        await ev("__select('/hole/level')")
        check('what is selected next is drawn against it too', await ev('[__lines()[0].slice(2), __titles(), __field()[1]]'),
              [[[60, 0, 10, 20], [60, 1, 2, 3]], ['depth (m)', 'level'], 'depth'])
        await ev("__select('/deep/below/other')")
        check('  and where it is not, against the time points', await ev('[__titles(), __field()]'),
              [['time (years)', 'other'], [['Element', '/time', '/deep/near'], '/time']])
        await ev("__select('/hole/flux')")
        check('  the choice holds when it is there again', await ev('__field()[1]'), 'depth')
        await ev("__against('')")
        check('its place, where that is chosen', await ev('[__lines()[0].slice(2), __titles()]'), [[[60, 1, 2, 3], [60, 0, 1, 4]], ['Element', 'Value (Bq/year)']])
        await ev("__select('/hole/level')")
        check('  for the next as well', await ev('__field()[1]'), 'Element')
        await ev("__select('/hole/short')")
        check('one that nothing is as long as has no choice, and is drawn against its place', await ev('[__field(), __lines()]'),
              [None, [['short', 'lines+markers', [1, 2, 3], [1, 2, 3]]]])

        print('\nas a scatter')
        await ev("_against = { value: null, key: '' }; __select('/hole/flux')")
        await ev("__draw('scatter')")
        check('points against their place until something is chosen', await ev('[__lines()[0].slice(1), __field()[1]]'), [['markers', [60, 1, 2, 3], [60, 0, 1, 4]], 'Element'])
        await ev("__against('/hole/level')")
        check('  and then against that', await ev('[__lines()[0].slice(1), __titles()]'), [['markers', [60, 1, 2, 3], [60, 0, 1, 4]], ['level', 'flux (Bq/year)']])
        await ev("document.getElementById('histIterNum').value = '3'; document.getElementById('histIterNum').dispatchEvent(new Event('input', { bubbles: true })); __settled()")
        check('the element asked for is ringed there, and says both', await ev("document.getElementById('plotlyChart').data.filter(t => /Element/.test(t.name)).map(t => [t.name, [...t.x], [...t.y]])"),
              [['Element 3 (3, 4)', [3], [4]]])
        await ev("document.getElementById('histIterNum').value = ''; __press('histStats')")
        check('  a statistic is a level from the first of what it is against to the last', await ev("(() => { const t = document.getElementById('plotlyChart').data.find(t => /^Mean/.test(t.name)); return [[...t.x], new Set(t.y).size]; })()"), [[1, 60], 1])
        await ev("__press('histStats')")

        print('\nmore than a hundred')
        await ev("__select('/hole/long')")
        await ev("__draw('line')")
        await ev("__against('/hole/reach')")
        check('the points of a long line are not marked; a unit\'s own raised figures are kept', await ev('[__lines()[0].slice(1), __titles()]'),
              [['lines', [150, 1, 3, 5], [150, 1, 2, 3]], ['reach (m2)', 'long']])

        print('\na name that is mark-up')
        name = '5" <b>pipe %{x}'
        await ev(f"__select('/hole/' + {json.dumps(name)})")
        await ev("__against('/hole/depth')")
        check('is shown as it is written: as a title', await ev('__titles()'), ['depth (m)', name])
        await ev("__select('/hole/depth')")
        await ev(f"__against('/hole/' + {json.dumps(name)})")
        check('  as what others are against', await ev('__titles()'), [name, 'depth (m)'])
        tip = await ev("(async () => { Plotly.Fx.hover(document.getElementById('plotlyChart'), [{ curveNumber: 0, pointNumber: 1 }]); await __until(() => document.querySelector('#plotlyChart .hovertext')); return [...document.querySelectorAll('#plotlyChart .hovertext tspan.line')].map(t => t.textContent); })()")
        check('  and in the label at a point', tip, ['Element 2', f'{name}: 6', 'depth: 10'])

        print('\nlog axes')
        await ev("__select('/hole/flux')")
        await ev("__against('/hole/depth')")
        check('offered for both, where nothing is below zero and something above', await ev('__logs()'), [[False, 'Log₁₀ x'], [False, 'Log₁₀ y']])
        await ev("__press('histLogX')")
        check('  the x axis by itself', await ev('__types()'), ['log', 'linear'])
        await ev("__press('histLogScale')")
        check('  and the y axis with it', await ev('__types()'), ['log', 'log'])
        await ev("__select('/hole/minus')")
        check('not for what goes below zero; x keeps its own', await ev('[__logs(), __types()]'), [[[True, 'Log₁₀ x'], None], ['log', 'linear']])
        await ev("__select('/hole/flux')")
        check('  the one it had to give up is not on again by itself', await ev('__types()'), ['log', 'linear'])
        await ev("__against('/hole/minus')")
        check('nor against what goes below zero', await ev('[__logs()[0], __types()[0]]'), [None, 'linear'])
        await ev("__against('')")
        check('against its place there is one scale', await ev('__logs()'), [None, [False, 'Log₁₀ scale']])
        await ev("__draw('histogram')")
        check('a histogram has one only where every value is above zero', await ev('__logs()'), [None, None])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def several(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\ntwo of one group')
        await ev(VECTORS)
        await ev("__select('/hole/flux', '/hole/level')")
        await ev("__draw('line')")
        check('both against the time points', await ev('[__lines(), __titles()]'),
              [[['flux', 'lines+markers', [60, 0, 100, 200], [60, 0, 1, 4]], ['level', 'lines+markers', [60, 0, 100, 200], [60, 1, 2, 3]]], ['time (years)', 'Value']])
        check('  each of the two can be what the other is against, and is not listed twice', await ev('__field()[0]'),
              ['Element', 'flux', 'level', '/time', '5" <b>pipe %{x}', 'depth', 'minus'])
        await ev("__against('1')")
        check('one of them chosen: the other alone is drawn, against it', await ev('[__lines(), __titles()]'),
              [[['flux', 'lines+markers', [60, 1, 2, 3], [60, 0, 1, 4]]], ['level', 'flux (Bq/year)']])
        await ev("__select('/hole/level', '/hole/minus')")
        check('  that holds for those two alone', await ev('[__field()[1], __lines().length]'), ['/time', 2])
        await ev("__select('/hole/flux', '/hole/long')")
        check('two of different length: neither is offered, and each is drawn against what is as long as it', await ev('__field()[0]'),
              ['Element', '/time', '5" <b>pipe %{x}', 'depth', 'level', 'minus', 'reach'])
        await ev("__against('/hole/reach')")
        check('  what the first is too short for is drawn of the second alone', await ev('__lines()'), [['long', 'lines', [150, 1, 3, 5], [150, 1, 2, 3]]])

        print('\none path in two files')
        await ev(r"""(async () => {
          const up = (f, n) => Array.from({ length: n }, (_, i) => f(i));
          window.__two = await __file(({ group, set }) => {
            set('/time', up(i => i * 7, 40), { unit: 'years' });
            group('/hole');
            set('/hole/depth', up(i => i, 40), { unit: 'm' });
            set('/hole/flux', up(i => i + 0.5, 40), { unit: 'Bq/year' });
          });
          await __open({ 'two.h5': __two });
          document.querySelector('#treeModeContainer button[data-value="union"]').click();
          await __wait(200);
          await __until(() => document.getElementById('tree').getAttribute('aria-busy') !== 'true');
          _against = { value: null, key: '' };
          await __select({ path: '/hole/flux', fileKey: null });
        })()""")
        check('each against its own file\'s time points', await ev('[__lines(), __titles()]'),
              [[['flux (one)', 'lines+markers', [60, 0, 100, 200], [60, 0, 1, 4]], ['flux (two)', 'lines+markers', [40, 0, 7, 14], [40, 0.5, 1.5, 2.5]]],
               ['time (years)', 'Value (Bq/year)']])
        await ev("__against('/hole/depth')")
        check('  or its own depths', await ev('__lines().map(l => l[2])'), [[60, 0, 10, 20], [40, 0, 1, 2]])
        await ev("__against('/hole/level')")
        check('  what one of them has not leaves that one out', await ev('__lines().map(l => l[0])'), ['flux (one)'])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


# A matrix of 5 rows and 3 columns, value 10 × row + column; rows and columns
# have something of their length beside them. A square one has one for both.
MATRIX = r"""(async () => {
  const grid = (r, c) => Array.from({ length: r * c }, (_, k) => 10 * (Math.floor(k / c) + 1) + k % c + 1);
  window.__m = await __file(({ group, set }) => {
    group('/m');
    set('/m/wall', grid(5, 3), { unit: 'K' }, [5, 3]);
    set('/m/height', [0, 1, 2, 3, 4], { unit: 'm' });
    set('/m/along', [100, 200, 300], { unit: 'cm' });
    set('/m/square', grid(3, 3), {}, [3, 3]);
    set('/m/seconds', [1, 2, 4, 8, 16, 32]);
  });
  await __open({ 'm.h5': __m });
})()"""


async def matrix(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\na matrix')
        await ev(MATRIX)
        await ev("__select('/m/wall')")
        check('it opens as a heatmap, which is against nothing else', await ev('[__field(), document.getElementById("plotlyChart").data[0].type]'), [None, 'heatmap'])
        await ev("__draw('line')")
        check('as lines, its columns against the rows\' numbers', await ev('[__lines(), __titles()]'),
              [[['Column 1', 'lines+markers', [1, 2, 3, 4, 5], [11, 21, 31, 41, 51]], ['Column 2', 'lines+markers', [1, 2, 3, 4, 5], [12, 22, 32, 42, 52]],
                ['Column 3', 'lines+markers', [1, 2, 3, 4, 5], [13, 23, 33, 43, 53]]], ['Row', 'Value (K)']])
        check('  what is as long as its rows or its columns to choose from', await ev('__field()'), [['Row or column', 'along', 'height'], 'Row or column'])
        await ev("__against('/m/height')")
        check('against what is as long as a column: the columns', await ev('[__lines()[0], __lines().length, __titles()]'),
              [['Column 1', 'lines+markers', [0, 1, 2, 3, 4], [11, 21, 31, 41, 51]], 3, ['height (m)', 'Value (K)']])
        await ev("__against('/m/along')")
        check('against what is as long as a row: the rows', await ev('[__lines()[1], __lines().length, __titles()]'),
              [['Row 2', 'lines+markers', [100, 200, 300], [21, 22, 23]], 5, ['along (cm)', 'Value (K)']])
        await ev("__select('/m/square')")
        check('a square one: its columns', await ev('[__lines()[1], __field()]'), [['Column 2', 'lines+markers', [100, 200, 300], [12, 22, 32]], [['Row or column', 'along'], 'along']])
        # More cells a side than a browser makes a picture of (65,535 in Chrome): 0 in one half and 10 in the other,
        # and the other way about in the last column of the one, the last row of the other.
        await ev("""(async () => { const long = 70000, half = (i, turned) => ((i < long / 2) === turned ? 10 : 0);
            await __open({ 'long.h5': await __file(({ set }) => {
              set('/tall', Float64Array.from({ length: long * 3 }, (_, k) => half(Math.floor(k / 3), k % 3 === 2)), {}, [long, 3]);
              set('/wide', Float64Array.from({ length: long * 3 }, (_, k) => half(k % long, k >= 2 * long)), {}, [3, long]);
            }) }); })()""")
        corners = """(async () => {
            const at = document.querySelector('#plotlyChart .heatmaplayer image'), picture = new Image();
            picture.src = at.getAttribute('href') || at.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
            try { await picture.decode(); } catch (e) { return 'no picture'; }
            const c = document.createElement('canvas'); c.width = c.height = 30;
            const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(picture, 0, 0, 30, 30);
            return [[4, 4], [26, 4], [4, 26], [26, 26]].map(([i, j]) => { const [r, g] = x.getImageData(i, j, 1, 1).data; return r > 200 && g > 200 ? 10 : r > 40 && g < 40 ? 0 : [r, g]; }); })()"""
        for path, what in (('/tall', 'one of 70,000 rows is painted'), ('/wide', '  and one of 70,000 columns')):
            await ev(f"(async () => {{ await __select({{ path: '{path}', fileKey: 'long.h5' }}); await __draw('heatmap'); }})()")
            check(what, await ev(corners), [0, 10, 10, 0])
        await ev("(async () => { await __select({ path: '/tall', fileKey: 'long.h5' }); await Plotly.relayout('plotlyChart', { 'yaxis.range': [35005.5, 34995.5] }); })()")
        check('  zoomed to ten of them, those ten', await ev(corners), [0, 10, 10, 0])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def lazy(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\nread a piece at a time')
        await ev(VECTORS.replace("await __open({ 'one.h5': __one });", "await __open({ 'one.h5': __one }, true);"))
        check('the file is read by the worker', await ev("!!lazyStateOf(loadedFiles['one.h5'])"))
        await ev("__select('/hole/flux')")
        check('the values of others are not fetched before they are asked for', await ev("lazyStateOf(loadedFiles['one.h5']).values.has('/hole/depth')"), False)
        await ev("__draw('line')")
        await ev("__until(() => __titles()[0] === 'time (years)')")
        check('the line is against them when they have come', await ev('[__lines(), __titles()]'),
              [[['flux', 'lines+markers', [60, 0, 100, 200], [60, 0, 1, 4]]], ['time (years)', 'flux (Bq/year)']])
        await ev("__against('/hole/depth')")
        await ev("__until(() => __titles()[0] === 'depth (m)')")
        check('  and against another', await ev('[__lines()[0][2], __field()[1]]'), [[60, 0, 10, 20], 'depth'])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


# Two series over time, a third its file does not mark as one, one value and
# a group whose members draw a chart together.
MIXED = r"""(async () => {
  const up = (f, n = 20) => Array.from({ length: n }, (_, i) => f(i));
  window.__mixed = await __file(({ group, set }) => {
    set('/time', up(i => i), { unit: 'years' });
    group('/out', { time_dependent: 'TRUE', unit: 'Sv/year' });
    set('/out/a', up(i => i + 1));
    set('/out/b', up(i => i + 2));
    group('/in');
    set('/in/flux', up(i => i * 3), { unit: 'Bq/year' });
    set('/in/kd', [0.5]);
    set('/in/words', [1, 2, 3]);
    group('/nuclides', { time_dependent: 'TRUE', unit: 'Bq', IndexLists: 'Radionuclides' });
    for (const n of ['Cs-137', 'I-129']) set('/nuclides/' + n, up(i => i + 1), { unit: 'Bq' });
  });
  await __open({ 'mixed.h5': __mixed });
})()"""


async def note(bws):
    tid, page = await start(bws)
    ev = page.ev
    said = "[document.querySelector('.info-multi-header').textContent.replace(/^\\S+ /, ''), [...document.querySelectorAll('#info .file-data-section')].filter(s => s.querySelector('.rb-not-drawn')).map(s => s.textContent.match(/\\/in\\/\\w+|\\/out\\/\\w+/)[0])]"
    try:
        print('\nseries over time with others')
        await ev(MIXED)
        await ev("__select('/out/a', '/out/b')")
        check('two series: nothing to say', await ev(f'[{said}, __lines().length]'), [['2 datasets selected', []], 2])
        await ev("__select('/out/a', '/in/flux', '/in/words')")
        check('those that are not series are left out, and said to be', await ev(f'[{said}, __lines().map(l => l[0])]'),
              [['3 datasets selected, 2 of them not in the chart', ['/in/flux', '/in/words']], ['a']])
        await ev("__select('/out/a', '/in/kd')")
        check('one value is drawn flat across it, and nothing said', await ev(f'[{said}, document.getElementById("plotlyChart").data.map(t => [t.name, new Set(t.y).size])]'), [['2 datasets selected', []], [['a', 20], ['kd', 1]]])
        await ev("__select('/in/flux', '/in/words')")
        check('without a series over time all are drawn by their values', await ev(f'[{said}, document.getElementById("plotlyChart").data.filter(t => t.type === "histogram").length]'), [['2 datasets selected', []], 2])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def late(bws):
    tid, page = await start(bws)
    ev = page.ev
    chart = "[document.getElementById('plotlyChartContainer').classList.contains('visible'), currentChartData ? currentChartData.traces.map(t => t.name) : null, (() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; })()]"
    try:
        print('\novertaken')
        await ev(MIXED)
        # A group's chart is prepared after a frame has been painted: what is
        # selected before that frame has come is what the page is to show.
        group = "putSelection({ mode: 'group', items: [{ path: '/nuclides', fileKey: 'mixed.h5' }] })"
        await ev(f"(async () => {{ {group}; await __until(() => currentChartData && document.querySelector('.plotly-loading').style.display === 'none'); }})()")
        check('a group draws its members', await ev(f'{chart}[1].filter(n => n !== "Total").sort()'), ['Cs-137', 'I-129'])
        await ev(f"(async () => {{ {group}; putSelection({{ mode: 'single', items: [{{ path: '/out/a', fileKey: 'mixed.h5' }}] }}); await __wait(900); }})()")
        check('a series selected before the group\'s chart is ready is what is drawn', await ev(chart), [True, ['a'], True])
        await ev(f"(async () => {{ {group}; putSelection({{ mode: 'none', items: [] }}); await __wait(900); }})()")
        check('  nothing selected: no chart', await ev(chart), [False, None, True])
        await ev(f"(async () => {{ {group}; putSelection({{ mode: 'single', items: [{{ path: '/in/flux', fileKey: 'mixed.h5' }}] }}); await __wait(900); }})()")
        check('  values that are no series: the preview of those', await ev('[currentPdfHistogram, document.getElementById("plotlyChart").data[0].type, document.getElementById("histControls").style.display]'), [True, 'histogram', ''])
        await ev(f"(async () => {{ putSelection({{ mode: 'single', items: [{{ path: '/out/a', fileKey: 'mixed.h5' }}] }}); {group}; await __wait(900); }})()")
        check('  and the group, where that came last', await ev(f'{chart}[1].filter(n => n !== "Total").sort()'), ['Cs-137', 'I-129'])
        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


PARTS = {'vectors': vectors, 'several': several, 'matrix': matrix, 'lazy': lazy, 'note': note, 'late': late}


async def main():
    parts = sys.argv[1:] or list(PARTS)
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        for part in parts:
            await PARTS[part](bws)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
