#!/usr/bin/env python3
"""Several groups selected together, each one a group that draws a chart of
its own, drawn as one chart with a panel each.

Ctrl-click (Cmd on a Mac) on such a group adds it to the groups selected, and
again takes it out. Each panel is drawn as that group's own chart would be, in
the same colour and dash for a member, and one time axis runs under all of
them. The legend lists each line once and shows or hides it in every panel.

Panels whose groups share a unit share a y axis, so what sets the y axis --
lin/log, a preset, auto range on log -- sets them all. A group in another unit
keeps an axis of its own. Show Max and Show Ratio would write one number per
panel into the one legend entry, so they are not offered. A CI band goes in
the panel of the line it belongs to. A folder that draws no chart of its own
is left to the plain click.

While no files are combined, "Same chart" draws the groups in one chart
instead, the way intersect and union draw files: the first group's lines as
its own chart draws them, the others' at half the width and named with what
tells them apart, and Show Ratio across two groups as across two files. With
files combined it is not offered, since a thin line already means the other
file there.

The file is built in the page with h5wasm, so nothing binary is committed.
Start the server and the browser as in README.md, then

    python3 rb/tests/test-groups.py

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


# /bio/areaA and /bio/areaB in Bq, B with three realisations; /dose in Sv/year;
# /plain has no IndexLists, so it draws no chart of its own.
BUILD = r"""(async () => {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = '/groups-' + Date.now() + '.h5';
  const n = 12;
  const t = Float64Array.from({ length: n }, (_, i) => Math.pow(10, 4 * i / (n - 1)));
  const w = new File(path, 'w');
  const put = (g, name, data, shape, attrs) => {
    const d = g.create_dataset({ name, data: Float64Array.from(data), shape, dtype: '<f8' });
    for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
  };
  const nuclides = (g, unit, scale, runs) => {
    g.create_attribute('IndexLists', ['Radionuclides']);
    g.create_attribute('time_dependent', 'TRUE');
    g.create_attribute('unit', unit);
    for (const [nuc, f] of [['Cs-137', 1], ['I-129', 0.3]]) {
      const series = Array.from(t, v => scale * f * v / 1e4);
      if (runs) put(g, nuc, series.flatMap(v => [0.5 * v, v, 2 * v]), [n, 3],
                    { unit, time_dependent: 'TRUE', probabilistic: 'TRUE', n_iter: 3 });
      else put(g, nuc, series, [n], { unit, time_dependent: 'TRUE' });
    }
  };
  try {
    w.create_attribute('n_iter', 3);
    put(w, 'time', t, [n], { unit: 'years' });
    const bio = w.create_group('bio');
    nuclides(bio.create_group('areaA'), 'Bq', 100, false);
    nuclides(bio.create_group('areaB'), 'Bq', 10, true);
    nuclides(w.create_group('dose'), 'Sv/year', 1e-6, false);
    put(w.create_group('plain'), 'x', t, [n], { time_dependent: 'TRUE' });
  } finally {
    w.close();
  }
  const name = 'groups.h5';
  loadedFileBuffers[name] = FS.readFile(path).slice().buffer;
  loadedFiles[name] = tellsDamage(new File(path, 'r'));
  fileStates[name] = true;
  if (!fileOrder.includes(name)) fileOrder.push(name);
  await updateTabs(true);
  return fileOrder.slice();
})()"""

HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__row = (path) => findTreeItem(path, { extra: '.group', root: document.getElementById('tree') });
  // A click as the tree gets one, with or without Ctrl.
  window.__click = async (path, ctrl) => {
    __row(path).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: !!ctrl }));
    await __wait(2500);
  };
  window.__chart = () => {
    const pd = document.getElementById('plotlyChart');
    const fl = pd._fullLayout || {};
    const shown = (id) => document.getElementById(id).style.display !== 'none';
    const axes = Object.keys(fl).filter(k => /^[xy]axis\d*$/.test(k)).sort();
    return {
      visible: document.getElementById('plotlyChartContainer').classList.contains('visible'),
      axes: Object.fromEntries(axes.map(k => [k, {
        type: fl[k].type, matches: fl[k].matches || null, labels: fl[k].showticklabels,
        range: (fl[k].range || []).map(v => Math.round(v * 1000) / 1000),
        domain: (fl[k].domain || []).map(v => Math.round(v * 1000) / 1000),
        title: (fl[k].title && fl[k].title.text) || ''
      }])),
      traces: (pd.data || []).map(t => ({
        name: t.name, x: t.xaxis || 'x', y: t.yaxis || 'y', color: (t.line || {}).color || null,
        dash: (t.line || {}).dash || null, width: (t.line || {}).width || null,
        legend: t.showlegend !== false, group: t.legendgroup || null,
        band: !!(t._isCIBand), exportName: t._exportName || null
      })),
      labels: (pd.layout.annotations || []).map(a => a.text),
      toggles: { max: shown('showMaxLabel'), ratio: shown('showRatioLabel'), total: shown('showTotalLabel'),
                 ci: shown('showCILabel'), overlay: shown('overlayGroupsLabel') },
      marked: [...document.querySelectorAll('#tree .tree-item.group.expanded')].map(r => r.getAttribute('data-path')),
      header: (document.querySelector('#info .info-multi-header') || {}).textContent || null,
      status: (() => { const e = document.getElementById('legendStatus'); return e.style.display === 'none' ? null : e.textContent; })(),
      // `selectedGroups` is new with this feature; without it the checks fail, not the script.
      selected: { path: selectedDatasetPath, isGroup: selectedIsRadionuclidesGroup,
                  groups: (typeof selectedGroups === 'undefined' ? [] : selectedGroups).map(g => g.path) }
    };
  };
  return true;
})()"""


def A(c, axis, field):
    # An axis the chart does not have reads as nothing, and fails the check.
    return c['axes'].get(axis, {}).get(field)


def legend(c):
    return [t['name'] for t in c['traces'] if t['legend'] and not t['band']]


async def main():
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'],
                                  max_size=200 * 1024 * 1024) as bws:
        tid, page = await open_page(bws, settle=7)
        try:
            check('the file is built and loaded', await page.ev(BUILD), ['groups.h5'])
            await page.ev(HELPERS)
            await page.ev("(async () => { __row('/').querySelector('.tree-toggle').click(); await __wait(400);"
                          " __row('/bio').querySelector('.tree-toggle').click(); await __wait(600); })()")

            await page.ev("__click('/bio/areaA', false)")
            one = await page.ev('__chart()')
            check('one group is its own chart, as before', ('yaxis2' in one['axes'], one['labels']), (False, []))
            colours = {t['name']: (t['color'], t['dash']) for t in one['traces']}

            # --- two groups -------------------------------------------------
            await page.ev("__click('/bio/areaB', true)")
            c = await page.ev('__chart()')
            check('Ctrl-click on a second group gives a panel each, named, in the order picked',
                  c['labels'], ['/bio/areaA', '/bio/areaB'])
            check('  both are marked in the tree, and the panel says two groups',
                  (sorted(c['marked']), c['header']), (['/bio/areaA', '/bio/areaB'], '📊 2 groups selected'))
            check('  each group\'s lines are in its own panel',
                  sorted({(t['y'], t['name']) for t in c['traces']}),
                  sorted({('y', 'Cs-137'), ('y', 'I-129'), ('y', 'Total'), ('y2', 'Cs-137'), ('y2', 'I-129'), ('y2', 'Total')}))
            check('  drawn in the colour and dash its own chart gives it',
                  all((t['color'], t['dash']) == colours[t['name']] for t in c['traces'] if t['name'] in colours), True)
            check('  one time axis: the second follows the first, and only the bottom one is labelled',
                  (A(c, 'xaxis2', 'matches'), A(c, 'xaxis', 'labels'), A(c, 'xaxis2', 'labels')), ('x', False, True))
            check('  one y scale, since both are in Bq', (A(c, 'yaxis2', 'matches'), A(c, 'yaxis', 'title')), ('y', 'Bq'))
            top, bottom = A(c, 'yaxis', 'domain') or [0, 0], A(c, 'yaxis2', 'domain') or [1, 1]
            check('  the first panel above the second, apart', top[0] > bottom[1], True)
            check('  the legend lists each line once', sorted(legend(c)), ['Cs-137', 'I-129', 'Total'])
            check('  and does not count the copies as lines it has hidden', c['status'], None)
            check('  and a line and its twin in the other panel are one legend group',
                  all(t['group'] == t['name'] for t in c['traces']), True)
            check('  Show Max and Show Ratio are not offered, Show Total is',
                  (c['toggles']['max'], c['toggles']['ratio'], c['toggles']['total']), (False, False, True))
            check('  an export says which panel a line is from',
                  '/bio/areaB: Cs-137' in [t['exportName'] for t in c['traces']], True)

            # --- or in one chart, thick and thin -----------------------------
            check('with no files combined, Same chart is offered', c['toggles']['overlay'], True)
            await page.ev("(async () => { overlayGroups.click(); await __wait(2500); })()")
            c = await page.ev('__chart()')
            check('Same chart draws both groups on one pair of axes', ('yaxis2' in c['axes'], c['labels']), (False, []))
            check('  whose title names neither group alone', A(c, 'yaxis', 'title'), 'Value (Bq)')
            names = [t['name'] for t in c['traces']]
            check('  the first group\'s lines named as its own chart names them, the second\'s with what tells it apart',
                  sorted(names), sorted(['Total', 'Cs-137', 'I-129', 'Total (areaB)', 'Cs-137 (areaB)', 'I-129 (areaB)']))
            width = {t['name']: t['width'] for t in c['traces']}
            check('  the second group\'s lines half as wide as the first\'s',
                  [width[f'{k} (areaB)'] * 2 == width[k] for k in ('Total', 'Cs-137', 'I-129')], [True] * 3)
            check('  in the colour and dash of the member',
                  all((t['color'], t['dash']) == colours[t['name'].split(' (')[0]] for t in c['traces']), True)
            check('  Show Ratio is offered for two groups, Show Max too',
                  (c['toggles']['ratio'], c['toggles']['max'], c['toggles']['overlay']), (True, True, True))
            await page.ev("(async () => { showRatio.click(); await __wait(2500); })()")
            c = await page.ev('__chart()')
            # areaA peaks at 100 and 30 Bq, total 130; areaB's mean at 11.67 and 3.5, total 15.17.
            check('  Show Ratio puts the first group\'s maximum over the second\'s in the thick line\'s name',
                  sorted(legend(c)), ['Cs-137 (8.57)', 'I-129 (8.57)', 'Total (8.57)'])
            check('  and takes the thin lines out of the legend, drawn still, and Show Max away',
                  (len(c['traces']), c['toggles']['max']), (6, False))
            await page.ev("(async () => { showRatio.click(); await __wait(2000); overlayGroups.click(); await __wait(2500); })()")
            c = await page.ev('__chart()')
            check('unticked, the groups are panels again', c['labels'], ['/bio/areaA', '/bio/areaB'])

            await page.ev("(async () => { showCI.click(); await __wait(1200); })()")
            c = await page.ev('__chart()')
            bands = [t for t in c['traces'] if t['band']]
            check('a CI band goes in the panel of the line it belongs to',
                  (len(bands) > 0, {(t['x'], t['y']) for t in bands}), (True, {('x2', 'y2')}))
            await page.ev("(async () => { showCI.click(); await __wait(800); showCI.click(); showCI.click(); await __wait(1200); })()")
            c = await page.ev('__chart()')
            check('  taken away again, and then ticked and unticked at once, there is none',
                  (sum(1 for t in c['traces'] if t['band']), await page.ev("[showCI.checked, [...document.querySelectorAll('.plotly-loading')].some(e => e.checkVisibility())]")), (0, [False, False]))
            await page.ev("(async () => { showCI.click(); showCI.click(); showCI.click(); await __wait(1500); })()")
            c = await page.ev('__chart()')
            check('  and ticked, unticked and ticked, the band is there once', sum(1 for t in c['traces'] if t['band']), len(bands))
            await page.ev("(async () => { showCI.click(); await __wait(800); })()")

            await page.ev("(async () => { document.querySelector('#yScaleToggle button[data-value=log]').click(); await __wait(1500); })()")
            c = await page.ev('__chart()')
            check('log y turns every panel to log', (A(c, 'yaxis', 'type'), A(c, 'yaxis2', 'type')), ('log', 'log'))
            check('  on whole decades, shared', A(c, 'yaxis', 'range') == [round(v) for v in (A(c, 'yaxis', 'range') or [0.5])], True)

            await page.ev("(async () => { await Plotly.relayout('plotlyChart', { 'xaxis.range': [1, 2] }); await __wait(800); })()")
            c = await page.ev('__chart()')
            check('zoomed, the dynamic legend still lists a line once', len(legend(c)) == len(set(legend(c))), True)
            await page.ev("(async () => { await applyPresetById('default'); await __wait(800); })()")

            # --- a third, in another unit -----------------------------------
            await page.ev("__click('/dose', true)")
            c = await page.ev('__chart()')
            check('a group in another unit is a third panel with a y axis of its own',
                  (c['labels'], A(c, 'yaxis3', 'matches'), A(c, 'yaxis3', 'title')),
                  (['/bio/areaA', '/bio/areaB', '/dose'], None, 'Sv/year'))
            check('  while the two in Bq go on sharing theirs',
                  (A(c, 'yaxis2', 'matches'), A(c, 'yaxis2', 'range') == A(c, 'yaxis', 'range')), ('y', True))
            check('  auto range fits it on its own, twelve decades below the others\' top at most',
                  (A(c, 'yaxis3', 'type'), (A(c, 'yaxis3', 'range') or [0, 0])[1] < (A(c, 'yaxis', 'range') or [0, 0])[1] - 3),
                  ('log', True))

            await page.ev("__click('/bio/areaA', true)")
            c = await page.ev('__chart()')
            check('Ctrl-click on a selected group takes it out again', c['labels'], ['/bio/areaB', '/dose'])

            # --- the legend lists what is in view, in any panel, on its own axes -----
            zoom = "(async (range) => { await Plotly.relayout('plotlyChart', range); await __wait(800); return [__chart().traces.filter(t => t.legend).map(t => t.name).sort(), __chart().status]; })"
            # (areaB's Total ends at 15.2 Bq and its Cs-137 at 11.7: a window of its panel from 12.6 to 20 Bq holds one line of three)
            got = await page.ev(zoom + "({ 'yaxis.range': [1.1, 1.3] })")
            check('one panel zoomed to one of its lines: the others are listed still, being in view in the panel in sieverts',
                  got, [['Cs-137', 'I-129', 'Total'], None])
            # (each of the three has a point below this and the next one above it)
            got = await page.ev(zoom + "({ 'yaxis2.range': [-9.05, -8.92] })")
            check('  and in view they are where they only pass through, from one time point to the next', got, [['Cs-137', 'I-129', 'Total'], None])
            got = await page.ev(zoom + "({ 'yaxis2.range': [-5.5, -5] })")
            check('  and are not when that one has none of them in view either', got, [['Total'], 'Showing 1/3 traces'])
            got = await page.ev(zoom + "({ 'yaxis.autorange': true, 'yaxis2.autorange': true })")
            check('  back on auto range all are listed', got, [['Cs-137', 'I-129', 'Total'], None])

            await page.ev("__click('/plain', true)")
            c = await page.ev('__chart()')
            check('a folder without a chart of its own is selected as a plain click would',
                  (c['selected']['path'], c['selected']['groups'], c['marked']), ('/plain', [], ['/plain']))

            await page.ev("__click('/bio/areaB', true)")
            await page.ev("__click('/dose', true)")
            c = await page.ev('__chart()')
            check('Ctrl-clicks start a selection of groups again from there', c['labels'], ['/bio/areaB', '/dose'])
            await page.ev("__click('/bio/areaA', false)")
            c = await page.ev('__chart()')
            check('a plain click on a group is that group\'s chart alone',
                  ('yaxis2' in c['axes'], c['labels'], c['selected']['groups']), (False, [], []))

            # (areaA's I-129 ends at 30 Bq)
            check('zoomed along y alone, its legend lists the lines in view', await page.ev(zoom + "({ 'yaxis.range': [1.9, 2.3] })"),
                  [['Cs-137', 'Total'], 'Showing 2/3 traces'])
            await page.ev(zoom + "({ 'yaxis.autorange': true })")
            # (its time points are at 10^1.82 and 10^2.18 years there, and in areaA the three are at 0.6 to 3.3 Bq)
            check('zoomed to a time between two time points, where none of its lines has a point, all are listed still',
                  await page.ev(zoom + "({ 'xaxis.range': [1.9, 2.1] })"), [['Cs-137', 'I-129', 'Total'], None])
            await page.ev(zoom + "({ 'xaxis.autorange': true })")
            check('  a line is where it is drawn: by logarithms on a log axis, with a gap at 0 and at what is no number, a point alone when it has no line', await page.ev("""(() => {
              const log = (...ends) => ({ log: true, ends }), lin = (...ends) => ({ log: false, ends });
              const line = (x, y, mode) => ({ x, y, mode });
              return [
                // from (1, 1) to (100, 100): at 10 it is at 10 by logarithms and straight as a rule, both ways
                [lineCrosses(line([1, 100], [1, 100]), log(0.9, 1.1), log(0.9, 1.1)), lineCrosses(line([1, 100], [1, 100]), lin(9, 11), lin(9, 11))],
                // from (1, 1) to (100, 10000): at 10 it is at 100 by logarithms, and at 910 where the axes are straight
                [lineCrosses(line([1, 100], [1, 1e4]), log(0.95, 1.05), log(1.8, 2.2)), lineCrosses(line([1, 100], [1, 1e4]), log(0.95, 1.05), log(2.9, 3)),
                 lineCrosses(line([1, 100], [1, 1e4]), lin(9.9, 10.1), lin(890, 930)), lineCrosses(line([1, 100], [1, 1e4]), lin(9.9, 10.1), lin(60, 160))],
                // down as well as up, and straight up at one time
                [lineCrosses(line([0, 10], [10, 0]), lin(4, 6), lin(4.9, 5.1)), lineCrosses(line([5, 5], [0, 10]), lin(4, 6), lin(4.9, 5.1)), lineCrosses(line([5, 5], [0, 10]), lin(6, 7), lin(4.9, 5.1))],
                // gaps
                [lineCrosses(line([0, 10], [0, 10]), lin(4, 6), log(0, 1)), lineCrosses(line([0, 5, 10], [4, NaN, 6]), lin(4, 6), lin(0, 10)), lineCrosses(line([0, 5, 10], [4, null, 6]), lin(4, 6), lin(0, 10))],
                // points
                [lineCrosses(line([0, 10], [0, 10], 'markers'), lin(4, 6), lin(0, 10)), lineCrosses(line([0, 5, 10], [0, 5, 10], 'markers'), lin(4, 6), lin(0, 10)), lineCrosses(line([0, 10], [0, 10], 'lines+markers'), lin(4, 6), lin(0, 10))],
                [lineCrosses({}, lin(0, 1), lin(0, 1)), lineCrosses(line([5], [5]), lin(0, 10), lin(0, 10))],
              ];
            })()"""), [[True, True], [True, False, True, False], [True, True, False], [False, False, False], [False, True, True], [False, True]])
            await page.ev("(async () => { document.querySelector('#yScaleToggle button[data-value=linear]').click(); await __wait(800); })()")

            # --- with files combined ------------------------------------------
            check('a second file loads', await page.ev(BUILD.replace("const name = 'groups.h5';", "const name = 'groups-b.h5';")),
                  ['groups.h5', 'groups-b.h5'])
            await page.ev("""(async () => {
              document.querySelector('#treeModeContainer button[data-value="union"]').click();
              await __wait(3500);
              for (const p of ['/', '/bio']) {
                const t = __row(p).querySelector('.tree-toggle');
                if (t.classList.contains('collapsed')) t.click();
                await __wait(700);
              }
              if (!overlayGroups.checked) overlayGroups.checked = true;   // asked for, and not given
            })()""")
            # (the group selected before stays selected, now in both files)
            check('the group that was selected is so in the union', await page.ev('selectionNow()'),
                  {'mode': 'group', 'items': [{'path': '/bio/areaA', 'fileKey': None}]})
            await page.ev("__click('/bio/areaB', true)")
            c = await page.ev('__chart()')
            check('in the union the groups are panels, and Same chart is not offered, ticked or not',
                  (c['labels'], c['toggles']['overlay']), (['/bio/areaA', '/bio/areaB'], False))
            thin = [t for t in c['traces'] if t['y'] == 'y' and t['name'] != (t['name'].split(' (')[0])]
            check('  since in each panel the second file is the thin line', len(thin) > 0 and all(
                t['width'] * 2 == width[t['name'].split(' (')[0]] for t in thin), True)

            # --- Pathways and Exposed groups draw as Repositories do ----------
            # They drew nothing at all until 2026-09-28: the index lists a
            # group chart is drawn for (checkGroupForRadionuclides) had neither
            # name. Their lines have styles of their own (NAMED_LINE_STYLES).
            await page.ev(r"""(async () => {
              document.querySelector('#treeModeContainer button[data-value=separated]').click();
              await __wait(1500);
              const { FS, File } = window.h5wasm;
              const path = '/lists-' + Date.now() + '.h5';
              const t = Float64Array.from({ length: 12 }, (_, i) => Math.pow(10, 4 * i / 11));
              const w = new File(path, 'w');
              const list = (name, index, members) => {
                const g = w.create_group(name);
                g.create_attribute('IndexLists', [index]);
                g.create_attribute('time_dependent', 'TRUE');
                g.create_attribute('unit', 'Sv/year');
                members.forEach((m, k) => g.create_dataset({ name: m, data: Float64Array.from(t, v => (k + 1) * v / 1e10), shape: [12], dtype: '<f8' })
                  .create_attribute('unit', 'Sv/year'));
              };
              try {
                w.create_dataset({ name: 'time', data: t, shape: [12], dtype: '<f8' }).create_attribute('unit', 'years');
                list('pathways', 'Pathways', ['ext', 'ing_water', 'ing_milk']);
                list('exposed', 'Exposed groups', ['garden_plot', 'drilled_well']);
              } finally {
                w.close();
              }
              loadedFileBuffers['lists.h5'] = FS.readFile(path).slice().buffer;
              loadedFiles['lists.h5'] = tellsDamage(new File(path, 'r'));
              fileStates['lists.h5'] = true;
              if (!fileOrder.includes('lists.h5')) fileOrder.push('lists.h5');
              await updateTabs(true);
              await __wait(1500);
            })()""", timeout=120)
            lines = "(document.getElementById('plotlyChart').data || []).filter(t => t.name !== 'Total').map(t => [t.name, t.line.color, t.line.dash, t.line.width])"
            await page.ev("__click('/pathways')")
            check('a Pathways group draws a chart of its pathways, in their colours', sorted(await page.ev(lines) or []), [
                ['ext', 'rgb(255,211,158)', 'solid', 2], ['ing_milk', 'rgb(154,154,154)', 'solid', 2],
                ['ing_water', 'rgb(0,169,212)', 'solid', 2]])
            await page.ev("__click('/exposed')")
            check('an Exposed groups group too; the drilled well is a deeper blue than the garden plot, thicker',
                  sorted(await page.ev(lines) or []),
                  [['drilled_well', 'rgb(60,90,230)', 'solid', 3], ['garden_plot', 'rgb(0,191,255)', 'solid', 2]])

            check('no console errors throughout', page.logs[:3], [])
        finally:
            await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget',
                                       'params': {'targetId': tid}}))
            await bws.recv()

    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
