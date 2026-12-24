#!/usr/bin/env python3
"""Reference lines on the time charts (rb-reflines.js): a dose limit, a time.

    window   made, changed, put off and taken away in the axes' window, and
             from the chart's menu at the pointer's height; in the unit of an
             axis, whatever prefix it has or another chart's has; what is no
             number; none while no chart is drawn; kept for the next visit
    axes     the axes on auto range take them in, with room for the name, on a
             linear and a log axis, and a zoomed one stays; a value a log axis
             has no place for; other prefixes; panels in different units;
             beside a background's phases; the theme's colours
    exports  the Excel workbook's series and their cells, the Python script
             run with matplotlib, the picture, and the table of lines

Builds its files in the page. Start the server and the browser as in
README.md, then

    python3 rb/tests/test-reflines.py [window | axes | exports]

The Python part needs h5py, numpy and matplotlib in the Python that runs it.
Exit status is 0 when every check passes.
"""
import asyncio
import base64
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

import websockets

from driver import open_page

HERE = os.path.dirname(os.path.abspath(__file__))
failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


# Times 0, 10, 20, 40 and 100 years. /bio/a1 in Bq/year and /dose/a2 in mSv/y,
# groups with a chart each, at most 5 in the total; /geo/flux is a dataset in
# Bq/year with a background to draw it over; /plain has no unit.
HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__make = async (name) => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/ref-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const w = new File(path, 'w');
    const put = (g, key, data, attrs = {}) => {
      const d = g.create_dataset({ name: key, data: Float64Array.from(data), shape: [data.length], dtype: '<d' });
      for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
    };
    const group = (g, unit) => {
      g.create_attribute('IndexLists', ['Radionuclides']);
      g.create_attribute('time_dependent', 'TRUE');
      g.create_attribute('unit', unit);
      put(g, 'Cs-137', [1e-6, 4, 2, 2, 0.5], { unit, time_dependent: 'TRUE' });
      put(g, 'I-129', [1e-6, 1, 3, 1, 0.5], { unit, time_dependent: 'TRUE' });
    };
    try {
      put(w, 'time', [0, 10, 20, 40, 100], { unit: 'years' });
      group(w.create_group('bio').create_group('a1'), 'Bq/year');
      group(w.create_group('dose').create_group('a2'), 'mSv/y');
      const geo = w.create_group('geo');
      put(geo, 'flux', [1, 2, 3, 2, 1], { unit: 'Bq/year', time_dependent: 'TRUE' });
      put(geo, '_phase', [10, 40, 100], { Index: '["Submerged","Shore","Terrestrial"]' });
      put(w, 'plain', [1, 2, 3, 2, 1], { time_dependent: 'TRUE' });
      put(w, 'sample', Array.from({ length: 40 }, (_, i) => i));
    } finally { w.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    window.__bytes = Array.from(bytes);
    await ingestHdf5Buffer(name, bytes.buffer);
    await updateTabs(true);
    await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true');
  };
  const gd = () => document.getElementById('plotlyChart');
  // The chart is still: nothing loading, no snap under way, and the axes as they were a moment ago
  window.__still = async () => {
    await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
    const at = () => JSON.stringify([gd()._fullLayout && Object.entries(gd()._fullLayout).filter(([k]) => /^[xy]axis\d*$/.test(k)).map(([k, a]) => [k, a.type, a.range]), (gd().layout || {}).shapes || 0]);
    for (let i = 0, was = null, same = 0; i < 200 && same < 4; i++) {
      const now = at();
      same = now === was && !_snappingLog ? same + 1 : 0;
      was = now;
      await __wait(50);
    }
  };
  window.__pick = async (paths, mode = 'group') => {
    putSelection({ mode, items: paths.map(path => ({ path, fileKey: 'one.h5' })) });
    await __wait(80);
    await __until(() => mode !== 'none' ? _timeChartOnScreen() : true);
    await __still();
  };
  // The lines on the chart: [axis, value, name], with the axis they are against
  window.__lines = () => ((gd().layout || {}).shapes || []).filter(s => s.name === 'kvot-reference-line')
    .map(s => (s.xref === 'paper' ? [s.yref, s.y0, s.label.text] : [s.xref, s.x0, s.label.text]).map(v => (typeof v === 'string' ? v.replace(/\u00a0$/, '') : Number(v.toPrecision(12)))));
  window.__phases = () => ((gd().layout || {}).shapes || []).filter(s => s.name === BACKGROUND_SHAPE_NAME).length;
  window.__axis = (key = 'yaxis') => { const a = gd()._fullLayout[key]; return [a.type, ...a.range.map(v => Number(Number(v).toPrecision(6)))]; };
  const fill = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__add = async (value, name = '', unit = 0) => {
    if (document.getElementById('presetPanel').hidden) openPresetManager();
    syncReferenceLines();
    const add = document.querySelector('#presetRefs .ref-add');
    fill(add.querySelector('.ref-value'), value);
    add.querySelector('select').value = String(unit);
    fill(add.querySelector('.ref-name'), name);
    add.querySelector('.ref-name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await __still();
  };
  window.__rowsOf = () => [...document.querySelectorAll('#presetRefs .ref-list .ref-row')].map(r => [r.querySelector('[type=checkbox]').checked,
    r.querySelector('.ref-value').value, r.querySelector('.ref-unit').textContent, r.querySelector('.ref-name').value, r.classList.contains('is-elsewhere')]);
  window.__set = async (row, what, value) => {
    const el = document.querySelectorAll('#presetRefs .ref-list .ref-row')[row].querySelector(what);
    if (el.type === 'checkbox') el.checked = value; else el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await __still();
  };
  window.__only = async (lines) => {
    _referenceLines = lines.map((l, i) => ({ id: 't' + i, axis: 'y', unit: 'Bq/year', name: '', on: true, ...l }));
    keepReferenceLines();
    syncReferenceLines();
    await redrawReferenceLines();
    await __still();
  };
  window.__said = [];
  notifyUser = (text) => { __said.push(text); };
  return true;
})()"""


async def start(bws, clean=True):
    tid, page = await open_page(bws, settle=1, next_visit=not clean)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof referenceShapes === 'function' && typeof _steps !== 'undefined'") is True:
            break
        await asyncio.sleep(0.1)
    if clean:
        await page.ev("localStorage.removeItem('kvot-rb-preset-panel')")
    await page.ev(HELPERS)
    await page.ev("__make('one.h5')")
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def window(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\nmade in the axes\' window')
        await ev("openPresetManager()")
        check('no chart: nothing to make a line of', await ev(
            "[document.querySelector('.ref-add').disabled, document.querySelector('.ref-empty').hidden]"), [True, False])
        await ev("__pick(['/bio/a1'])")
        await ev("__until(() => !document.querySelector('.ref-add').disabled)")
        check('a chart: in the units of its axes', await ev(
            "[document.querySelector('.ref-add').disabled, [...document.querySelectorAll('.ref-add option')].map(o => o.textContent)]"),
            [False, ['Bq/year', 'years (time)']])
        await ev("__add('2,5', ' A <b>limit</b> & so ')")
        check('a value with a decimal comma, and Enter: it is on the chart, its name as it is written',
              await ev('__lines()'), [['y', 2.5, 'A &lt;b>limit&lt;/b> &amp; so']])
        check('  as words', await ev("document.querySelector('#plotlyChart .shape-label text').textContent.trim()"), 'A <b>limit</b> & so')
        check('  a row of its own, and the fields are ready for the next', await ev(
            "[__rowsOf(), document.activeElement.id, document.activeElement.value, document.querySelector('.ref-add .ref-name').value]"),
            [[[True, '2.5', 'Bq/year', 'A <b>limit</b> & so', False]], 'refNewValue', '', ''])
        await ev("__add('30', 'Closure', 1)")
        check('a time is a line down the chart', await ev('__lines()[1]'), ['x', 30, 'Closure'])
        await ev("__add('4')")
        check('one with no name goes by its value', await ev('__lines()[2]'), ['y', 4, '4 Bq/year'])

        print('\nwhat is no number')
        await ev("__said.length = 0; __add('3o')")
        await ev("__add('')")
        await ev("__add('1,400')")
        check('is refused, and so is 1,400, which could be either', await ev('[__said, __lines().length]'),
              [['“3o” is not a number.', 'Type the line’s value first.', '“1,400” is not a number.'], 3])
        check('how numbers are read', await ev(
            "['1.4e-5', '1,4e-5', ' 14 000 ', '−3', '2e−3', '0,014', '-1,5', '1,400', '1,4,5', '1.400,5', '12,3456', '', 'x', '1e400'].map(t => String(typedNumber(t)))"),
            ['0.000014', '0.000014', '14000', '-3', '0.002', '0.014', '-1.5', 'NaN', 'NaN', 'NaN', '12.3456', 'NaN', 'NaN', 'Infinity'])

        print('\nchanged where it stands')
        await ev("__set(0, '.ref-value', '1.4e-5')")
        check('another value', await ev('[__lines()[0].slice(0, 2), __rowsOf()[0][1]]'), [['y', 0.000014], '1.4e-5'])
        await ev("__said.length = 0; __set(0, '.ref-value', 'none')")
        check('  not one: as it was', await ev('[__lines()[0].slice(0, 2), __rowsOf()[0][1], __said]'), [['y', 0.000014], '1.4e-5', ['“none” is not a number.']])
        await ev("__set(0, '.ref-name', 'Dose limit')")
        check('another name', await ev('__lines()[0]'), ['y', 0.000014, 'Dose limit'])
        await ev("__set(0, '[type=checkbox]', false)")
        check('put off', await ev("[__lines().map(l => l[2]), __rowsOf()[0][0]]"), [['Closure', '4 Bq/year'], False])
        await ev("__set(0, '[type=checkbox]', true)")
        check('and on', await ev("__lines().map(l => l[2])"), ['Dose limit', 'Closure', '4 Bq/year'])
        await ev("document.querySelectorAll('#presetRefs .ref-remove')[2].click(); __still()")
        check('taken away: the next has the focus', await ev(
            "[__lines().map(l => l[2]), document.activeElement === document.querySelectorAll('#presetRefs .ref-remove')[1]]"), [['Dose limit', 'Closure'], True])

        print('\non other charts')
        await ev("__pick(['/dose/a2'])")
        check('one with an axis in another unit has not the line, and its row says so',
              await ev("[__lines().map(l => l[2]), __rowsOf().map(r => r[4]), document.querySelector('#presetRefs .ref-row').title]"),
              [['Closure'], [True, False], 'Not on this chart, which has no axis in Bq/year'])
        await ev("document.getElementById('yPrefixSelect').value = 'µ'; changeAxisPrefix('y').then(__still)")
        await ev("syncReferenceLines()")
        check('its unit has the axis\'s prefix', await ev("document.querySelector('.ref-add option').textContent"), 'nSv/y')
        await ev("__add('3500', 'In nSv')")
        check('  a value is in it, and stays so', await ev("[__lines().at(-1), __rowsOf().at(-1).slice(1, 4)]"), [['y', 3500, 'In nSv'], ['3500', 'nSv/y', 'In nSv']])
        await ev("document.getElementById('yPrefixSelect').value = ''; changeAxisPrefix('y').then(__still)")
        check('  and on the axis without it, the same height', await ev('__lines().at(-1)'), ['y', 0.0035, 'In nSv'])
        chosen = "(() => { const s = document.querySelector('.ref-add select'); return [[...s.options].map(o => o.textContent), s.selectedOptions[0].textContent]; })()"
        await ev("__pick(['/bio/a1', '/dose/a2'], 'groups')")
        await ev("document.querySelector('.ref-add select').value = '1'; document.getElementById('yPrefixSelect').value = 'k'; changeAxisPrefix('y').then(__still)")
        await ev("syncReferenceLines()")
        check('the unit chosen for the next one stays chosen where the axes get a prefix', await ev(chosen), [['kBq/year', 'Sv/y', 'years (time)'], 'Sv/y'])
        await ev("document.getElementById('yPrefixSelect').value = ''; changeAxisPrefix('y').then(__still)")
        await ev("syncReferenceLines()")
        check('  and where it is taken off', await ev(chosen), [['Bq/year', 'mSv/y', 'years (time)'], 'mSv/y'])
        await ev("__pick(['/dose/a2'])")
        await ev("syncReferenceLines()")
        check('  and in another chart that has it, at another place in the list', await ev(chosen), [['mSv/y', 'years (time)'], 'mSv/y'])
        await ev("__pick(['/bio/a1'])")
        await ev("syncReferenceLines()")
        check('  the first where it is not', await ev(chosen), [['Bq/year', 'years (time)'], 'Bq/year'])

        await ev("__pick(['/plain'], 'single')")
        await ev("__add('2', 'No unit')")
        await ev("__pick(['/bio/a1'])")
        check('one with no unit is for charts with none', await ev("[__lines().map(l => l[2]), __rowsOf().map(r => r[4])]"),
              [['Dose limit', 'Closure'], [False, False, True, True]])

        why = "[document.querySelector('.ref-add').disabled, document.querySelector('.ref-empty').hidden, document.querySelector('.ref-empty').textContent]"
        await ev("window.__kept = _referenceLines.slice(); __only(Array.from({ length: 30 }, (_, i) => ({ value: i + 1 })))")
        check('thirty of them: no more can be made, and it says why', await ev(why), [True, False, 'There are 30, and no more than that: take one away to make another.'])
        await ev("document.querySelector('#presetRefs .ref-remove').click(); __still()")
        check('  one taken away: one can', await ev(why.rsplit(',', 1)[0] + ']'), [False, True])
        await ev("__pick([], 'none')")
        await ev("syncReferenceLines()")
        check('no chart: none can, and it says that with lines there too', await ev(why), [True, False, 'Draw a chart first: a line is made in the unit of one of its axes.'])
        await ev("_referenceLines = __kept; keepReferenceLines(); __pick(['/bio/a1'])")
        await ev("syncReferenceLines(); redrawReferenceLines().then(__still)")

        print('\nfrom the chart\'s menu')
        await ev("closePresetManager(); __set(0, '.ref-value', '1')")
        at = await ev("""(() => { const gd = document.getElementById('plotlyChart'); gd.scrollIntoView({ block: 'center' });
          const r = gd.getBoundingClientRect(), y = gd._fullLayout.yaxis, x = gd._fullLayout.xaxis;
          const h = Math.round(r.top + y._offset + y._length / 3);
          return { x: Math.round(r.left + x._offset + x._length / 2), y: h, value: Number(y.p2d(h - r.top - y._offset).toPrecision(3)) }; })()""")
        for kind in ('mousePressed', 'mouseReleased'):
            await page.send('Input.dispatchMouseEvent', {'type': kind, 'x': at['x'], 'y': at['y'], 'button': 'right', 'clickCount': 1})
        await ev("__until(() => [...document.querySelectorAll('.rb-tree-menu-item')].some(b => b.getClientRects().length && b.textContent.startsWith('Reference line')))")
        await ev("[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.getClientRects().length && b.textContent.startsWith('Reference line')).click(); __wait(200)")
        check('Reference line… opens the window at a new line, its value the height the pointer was at',
              await ev("""(() => { const v = document.activeElement; return [document.getElementById('presetPanel').hidden, v.id, Number(v.value), v.selectionStart === 0 && v.selectionEnd === v.value.length]; })()"""),
              [False, 'refNewValue', at['value'], True])

        print('\nkept for the next visit')
        kept = await ev("localStorage.getItem('rb.referenceLines')")
        check('as they are', [(l['axis'], l['value'], l['unit'], l['name'], l['on']) for l in json.loads(kept)],
              [('y', 1, 'Bq/year', 'Dose limit', True), ('x', 30, 'years', 'Closure', True), ('y', 3500, 'nSv/y', 'In nSv', True), ('y', 2, '', 'No unit', True)])
        logs = [l for l in page.logs if l[0] != 'warning']
        await close(bws, tid)
        tid, page = await start(bws, clean=False)
        ev = page.ev
        await ev("__pick(['/bio/a1'])")
        check('and drawn the next time', await ev('__lines()'), [['y', 1, 'Dose limit'], ['x', 30, 'Closure']])
        await ev("""localStorage.setItem('rb.referenceLines', JSON.stringify([null, 5, { axis: 'z', value: 1, unit: '' }, { axis: 'y', value: '1', unit: 'Bq' },
          { axis: 'y', value: 1 }, { axis: 'y', value: 7, unit: 'Bq', name: 12 }]))""")
        check('what does not read as a line is left out', await ev("readReferenceLines().map(l => [l.axis, l.value, l.unit, l.name, l.on])"), [['y', 7, 'Bq', '12', True]])
        await ev("localStorage.setItem('rb.referenceLines', '{oh')")
        check('  and what does not read at all', await ev("readReferenceLines()"), [])
        await ev("__only([])")
        check('none: nothing is kept', await ev("[localStorage.getItem('rb.referenceLines'), __lines()]"), [None, []])
        check('no errors in the page', logs + [l for l in page.logs if l[0] != 'warning'], [])
    finally:
        await ev("localStorage.removeItem('rb.referenceLines')")
        await close(bws, tid)


async def axes(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\nauto range')
        await ev("__pick(['/bio/a1'])")
        await ev("__only([{ value: 2 }])")
        check('a line among the data moves nothing', await ev('__axis()'), await ev("Plotly.relayout('plotlyChart', { shapes: [] }).then(() => __axis())"))
        await ev("__only([{ value: 8, name: 'High' }])")
        room = await ev("""(() => { const y = document.getElementById('plotlyChart')._fullLayout.yaxis; return [y.autorange, y.range[1] > 8, Math.round(y.d2p(8))]; })()""")
        check('one above it is taken in, with room for its name', room[:2] + [16 <= room[2] <= 26], [True, True, True])
        check('  which is in view', await ev("""(() => { const box = (e) => e.getBoundingClientRect(); const plot = box(document.querySelector('#plotlyChart .nsewdrag'));
          const name = box(document.querySelector('#plotlyChart .shape-label')); return name.height > 5 && name.top >= plot.top && name.right <= plot.right; })()"""))
        check('  and the preset is still Auto range', await ev("document.getElementById('presetSelect').value"), 'default')
        await ev("Plotly.relayout('plotlyChart', { 'yaxis.range': [0, 3] }).then(__still)")
        await ev("__only([{ value: 9 }])")
        check('a zoomed axis stays as it is', await ev("[__axis(), document.getElementById('presetSelect').value]"), [['linear', 0, 3], '__custom__'])
        await ev("applyPresetById('default').then(() => { document.getElementById('presetSelect').value = 'default'; return __still(); })")
        check('Auto range takes the line in again', await ev('__axis()[2] > 9'))

        print('\nthe name of a time')
        beside = """[...document.querySelectorAll('#plotlyChart .shape-label')].map(name => {
          const [box, plot] = [name, document.querySelector('#plotlyChart .nsewdrag')].map(e => e.getBoundingClientRect());
          const axis = document.getElementById('plotlyChart')._fullLayout.xaxis;
          const shape = document.getElementById('plotlyChart').layout.shapes.find(s => s.label && s.label.text.trim() === name.textContent.trim());
          const line = plot.left + axis.l2p(axis.d2l(shape.x0));
          return [name.textContent.trim(), box.left >= line ? 'after it' : box.right <= line ? 'before it' : 'over it', box.left >= plot.left && box.right <= plot.right];
        })"""
        await ev("__only([{ axis: 'x', unit: 'years', value: 20, name: 'The repository closes' }, { axis: 'x', unit: 'years', value: 95, name: 'The end of the ice' }])")
        check('stands after its line, and before one late in the chart', await ev(beside), [['The repository closes', 'after it', True], ['The end of the ice', 'before it', True]])

        print('\non a log axis')
        await ev("__pick(['/bio/a1']); document.querySelector('#yScaleToggle button[data-value=log]').click(); __still()")
        await ev("__only([])")
        check('without a line: the data\'s decades', await ev('__axis()'), ['log', -6, 1])
        await ev("__only([{ value: 2000 }])")
        check('one above it adds decades', await ev('__axis()'), ['log', -6, 4])
        await ev("__only([{ value: 1000 }])")
        check('  one more for a name over the edge', await ev('__axis()'), ['log', -6, 4])
        await ev("__only([{ value: 3e-9 }])")
        check('one below it too', await ev('__axis()'), ['log', -9, 1])
        await ev("__only([{ value: 2e10 }])")
        check('never over twelve in all', await ev('__axis()'), ['log', -2, 11])
        await ev("__only([{ value: 2e12 }])")
        check('  but the data keeps three', await ev('__axis()'), ['log', -2, 13])
        await ev("__only([{ value: 2e20 }])")
        check('  and one out of all proportion is not followed', await ev('__axis()'), ['log', -6, 1])
        await ev("__only([{ value: 0 }, { value: -1 }, { value: 2 }, { axis: 'x', unit: 'years', value: 0 }])")
        check('a value it has no place for is not drawn', await ev('__lines().map(l => l.slice(0, 2))'), [['y', 2], ['x', 0]])
        await ev("document.querySelector('#xScaleToggle button[data-value=log]').click(); __still()")
        check('  nor a time of 0 on a log time axis', await ev('[__lines().map(l => l.slice(0, 2)), __axis("xaxis")]'), [[['y', 2]], ['log', 1, 2]])
        await ev("document.querySelector('#yScaleToggle button[data-value=linear]').click(); __still()")
        check('  and is there again on a linear one', await ev('__lines().map(l => l.slice(0, 2))'), [['y', 0], ['y', -1], ['y', 2]])
        await ev("document.querySelector('#xScaleToggle button[data-value=linear]').click(); __still()")
        check('the ranges as they are worked out', await ev("""[[[1e-3, 5], []], [[1e-3, 5], [1e5]], [[1e-3, 5], [2, 0, -4]], [[0], [3]], [[1e-20, 5], []], [[1e-20, 5], [30]], [[5], [5]]]
          .map(([y, lines]) => logYRangeOfData([{ y }], lines))"""), [[-3, 1], [-3, 6], [-3, 1], None, [-11, 1], [-10, 2], [0, 1]])

        print('\nunits')
        pairs = [('µSv/year', 'Sv/year', -6), ('Sv/y', 'µSv/a', 6), ('mSv/yr', 'mSv/year', 0), ('Bq y-1', 'kBq/year', -3), ('Sv·y^-1', 'Sv/year', 0),
                 ('Sv per year', 'Sv/y', 0), ('Bq/kg', 'Bq/g', None), ('Bq', 'Sv', None), ('kyears', 'years', 3), ('y', 'years', 0), ('ka', 'a', 3),
                 ('m3/year', 'm3/y', 0), ('km3', 'm3', None), ('kg', 'g', 3), ('mol/m3', 'mmol/m3', 3), ('', '-', 0), ('', 'Bq', None), ('ppm', 'ppm', 0),
                 ('Sv/day', 'Sv/year', None), ('μSv/h', 'uSv/h', 0)]
        check('the same quantity, and the prefix between them', await ev(f'{json.dumps(pairs)}.map(([a, b]) => unitShift(a, b))'), [want for *_, want in pairs])

        print('\nprefixes')
        await ev("__pick(['/bio/a1']); __only([{ value: 2000, unit: 'mBq/a', name: 'Two' }, { axis: 'x', unit: 'kyr', value: 0.05, name: 'Fifty' }])")
        check('in the axes\' own units', await ev('__lines()'), [['y', 2, 'Two'], ['x', 50, 'Fifty']])
        await ev("document.getElementById('yPrefixSelect').value = 'm'; changeAxisPrefix('y').then(__still)")
        await ev("document.getElementById('xPrefixSelect').value = 'k'; changeAxisPrefix('x').then(__still)")
        check('in those with a prefix', await ev('__lines()'), [['y', 2000, 'Two'], ['x', 0.05, 'Fifty']])
        await ev("__pick(['/bio/a1'])")
        check('  and drawn so the next time', await ev('__lines()'), [['y', 2000, 'Two'], ['x', 0.05, 'Fifty']])
        await ev("for (const a of ['x', 'y']) document.getElementById(a + 'PrefixSelect').value = ''; changeAxisPrefix('x').then(() => changeAxisPrefix('y')).then(__still)")

        print('\npanels')
        await ev("__pick(['/bio/a1', '/dose/a2'], 'groups')")
        await ev("__only([{ value: 7, name: 'Bq' }, { value: 9000, unit: 'µSv/year', name: 'Sv' }, { axis: 'x', unit: 'years', value: 30, name: 'Then' }])")
        check('a line in the panel in its unit, and a time in all', await ev('__lines()'), [['y', 7, 'Bq'], ['y2', 9, 'Sv'], ['x', 30, 'Then']])
        check('  each axis takes in its own', await ev("[__axis('yaxis')[2] > 7 && __axis('yaxis')[2] < 9, __axis('yaxis2')[2] > 9]"), [True, True])
        await ev("document.querySelector('#yScaleToggle button[data-value=log]').click(); __still()")
        await ev("__only([{ value: 700, name: 'Bq' }, { value: 2, unit: 'Sv/year', name: 'Sv' }])")
        check('  on log axes too', await ev("[__axis('yaxis'), __axis('yaxis2')]"), [['log', -6, 3], ['log', -6, 4]])
        await ev("document.querySelector('#yScaleToggle button[data-value=linear]').click(); __still()")

        print('\nover a background')
        await ev("__pick(['/geo/flux'], 'single'); __only([{ value: 2, name: 'Line' }])")
        await ev("const s = document.getElementById('backgroundSourceSelect'); s.value = [...s.options].find(o => o.value !== '__none__').value; toggleBackgroundOverlay(); __wait(100).then(__still)")
        phases = await ev('__phases()')
        check('the phases and the line', [phases > 0, await ev('__lines().length')], [True, 1])
        await ev("document.querySelector('#xScaleToggle button[data-value=log]').click(); __still()")
        check('  on a log time axis, which has no place for the first', await ev('[__phases(), __lines().length]'), [phases - 1, 1])
        await ev("document.getElementById('xPrefixSelect').value = 'k'; changeAxisPrefix('x').then(__still)")
        check('  with a prefix on it', await ev('[__phases(), __lines().length]'), [phases - 1, 1])
        await ev("__only([])")
        check('  the line away, the phases stay', await ev('[__phases(), __lines().length]'), [phases - 1, 0])
        await ev("document.getElementById('xPrefixSelect').value = ''; changeAxisPrefix('x').then(() => document.querySelector('#xScaleToggle button[data-value=linear]').click()).then(__still)")

        print('\nthe theme')
        await ev("document.documentElement.setAttribute('data-theme', 'light'); __pick(['/bio/a1']); __only([{ value: 2 }])")
        colours = [await ev("(document.getElementById('plotlyChart').layout.shapes || []).map(s => s.line.color).filter(c => c)")]
        await ev("document.documentElement.setAttribute('data-theme', 'dark'); __wait(200).then(__still)")
        colours.append(await ev("(document.getElementById('plotlyChart').layout.shapes || []).map(s => s.line.color).filter(c => c)"))
        check('a colour for each', colours, [['#b3261e'], ['#ff8a80']])

        print('\nlocked axes')
        await ev("Plotly.relayout('plotlyChart', { 'yaxis.range': [0, 3] }).then(__still)")
        await ev("toggleAxesLock(); openReferenceLines({ key: 'yaxis', value: 2.34567 }); __wait(100)")
        check('a line can be made while they are', await ev("[_axesLocked, document.getElementById('refNewValue').value]"), [True, '2.35'])
        await ev("__add('40', 'Far')")
        check('  and moves nothing', await ev('[__axis(), __lines().length]'), [['linear', 0, 3], 2])
        await ev("toggleAxesLock()")
        check('no errors in the page', [l for l in page.logs if l[0] != 'warning'], [])
    finally:
        await ev("localStorage.removeItem('rb.referenceLines')")
        await close(bws, tid)


RECORDER = r"""
import json, runpy, sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

def show(*_a, **_k):
    fig = plt.gcf()
    fig.canvas.draw()
    out = []
    for ax in fig.axes:
        mine = [l for l in ax.lines if matplotlib.colors.to_hex(l.get_color()) == "#b3261e"]
        out.append({
            "lines": [[[float(v) for v in l.get_xdata()], [float(v) for v in l.get_ydata()]] for l in mine],
            "names": [[t.get_text(), list(map(float, t.xy))] for t in ax.texts if t.get_color() == "#B3261E"],
        })
    json.dump(out, open(sys.argv[2], "w"))

plt.show = show
runpy.run_path(sys.argv[1], run_name="__main__")
"""


def run_python(code, name, content):
    """The script run beside the file it reads: each axes' reference lines and their names."""
    with tempfile.TemporaryDirectory(prefix='rb-reflines-') as work:
        for file, data in ((name, content), ('chart.py', code.encode()), ('recorder.py', RECORDER.encode())):
            with open(os.path.join(work, file), 'wb') as f:
                f.write(data)
        r = subprocess.run([sys.executable, 'recorder.py', 'chart.py', 'out.json'], cwd=work, capture_output=True, text=True, timeout=300)
        if r.returncode:
            return 'failed: ' + r.stderr[-600:]
        with open(os.path.join(work, 'out.json')) as f:
            return json.load(f)


async def exports(bws):
    spec = importlib.util.spec_from_file_location('test_excel', os.path.join(HERE, 'test-excel.py'))
    excel = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(excel)
    tid, page = await start(bws)
    ev = page.ev
    try:
        content = bytes(await ev('__bytes'))
        await ev(excel.HELPERS)
        print('\nthe workbook')
        await ev("__pick(['/bio/a1'])")
        await ev("__only([{ value: 2000, unit: 'mBq/a', name: 'Limit <1>' }, { axis: 'x', unit: 'years', value: 30, name: 'Closure' }])")
        got = await ev('__export()')
        book = excel.Book(got['b64'])
        info = excel.chart_info(book, book.charts[0])
        last = [s for s in info['series'] if s['name'] in ('Limit <1>', 'Closure')]
        view = await ev("[__axis('xaxis').slice(1), __axis('yaxis').slice(1)]")
        check('two series after the lines, from side to side and from foot to top',
              [[s['name'], [round(v, 5) for v in s['xVal']['cells']], [round(v, 5) for v in s['yVal']['cells']]] for s in last],
              [['Limit <1>', [round(v, 5) for v in view[0]], [2, 2]], ['Closure', [30, 30], [round(v, 5) for v in view[1]]]])
        check('  the last drawn', [s['name'] for s in info['series']][-2:], ['Limit <1>', 'Closure'])
        check('  in the legend, dashed', [[s['name'] in info['legend'], s['dash']] for s in last], [[True, 'lgDash']] * 2)
        check('  every series drawn from the cells it points at', excel.refs_hold_the_cache(info), [])
        cells = book.cells['Data']
        row = next(k for k, v in cells.items() if v == 'Reference line')
        col, r = ''.join(c for c in row if c.isalpha()), int(''.join(c for c in row if c.isdigit()))
        after = [chr(ord(col) + i) for i in range(5)]
        check('the Data sheet says what they are', [[cells.get(f'{c}{r + 2 + i}') for c in after[:3]] for i in (0, 2)],
              [['Limit <1>', 2000, 'mBq/a'], ['Closure', 30, 'years']])
        check('  and so do the lines over it', [v for v in cells.values() if isinstance(v, str) and v.startswith('Reference lines')],
              ['Reference lines: Limit <1>, 2000 mBq/a; Closure, 30 years.'])
        await ev("document.querySelectorAll('#xScaleToggle button[data-value=log], #yScaleToggle button[data-value=log]').forEach(b => b.click()); __still()")
        await ev("__only([{ value: 2 }, { value: 0 }])")
        logged = excel.Book((await ev('__export()'))['b64'])
        info = excel.chart_info(logged, logged.charts[0])
        check('on log axes only what they can draw', [[s['name'], s['yVal']['cells']] for s in info['series'] if 'Bq/year' in s['name']], [['2 Bq/year', [2, 2]]])
        check('  and nothing Excel would warn of', excel.nothing_undrawable_on_log(info), [])
        await ev("document.querySelectorAll('#xScaleToggle button[data-value=linear], #yScaleToggle button[data-value=linear]').forEach(b => b.click()); __still()")
        await ev("__pick(['/bio/a1', '/dose/a2'], 'groups'); __only([{ value: 7, name: 'Bq' }, { value: 9000, unit: 'µSv/year', name: 'Sv' }, { axis: 'x', unit: 'years', value: 30, name: 'Then' }])")
        panels = excel.Book((await ev('__export()'))['b64'])
        check('a panel has its own, and the time is in each', [[s['name'] for s in excel.chart_info(panels, c)['series']][-2:] for c in panels.charts], [['Bq', 'Then'], ['Sv', 'Then']])
        script = await ev("pyChartScript(document.getElementById('plotlyChart')).code")

        print('\nthe script, run')
        drawn = run_python(script, 'one.h5', content)
        check('panels: each line where the page has it, and a time\'s name once',
              [[d['lines'][0][1], d['lines'][1][0], [n[0] for n in d['names']]] for d in drawn] if isinstance(drawn, list) else drawn,
              [[[7, 7], [30, 30], ['Bq', 'Then']], [[9, 9], [30, 30], ['Sv', '']]])
        await ev("__pick(['/bio/a1']); __only([{ value: 2, name: 'It\\'s $5 \"or\" \\\\so' }]); document.getElementById('yPrefixSelect').value = 'm'; changeAxisPrefix('y').then(__still)")
        drawn = run_python(await ev("pyChartScript(document.getElementById('plotlyChart')).code"), 'one.h5', content)
        check('  with a prefix: in the file\'s unit, and any name', [drawn[0]['lines'][0][1], drawn[0]['names']] if isinstance(drawn, list) else drawn,
              [[2, 2], [['It\'s \\$5 "or" \\so', [1, 2]]]])
        await ev("document.getElementById('yPrefixSelect').value = ''; changeAxisPrefix('y').then(__still)")
        await ev("__only([])")
        check('without any, the script says nothing of them', await ev("/reference/i.test(pyChartScript(document.getElementById('plotlyChart')).code)"), False)

        print('\nthe picture and the table')
        await ev("__only([{ value: 8, name: 'Limit' }, { value: 0, name: 'Nought' }, { axis: 'x', unit: 'years', value: 30, name: 'Closure' }])")
        svg = await ev("chartPicture(document.getElementById('plotlyChart'), 'svg').then(u => decodeURIComponent(u))")
        check('the picture has them, by name', ['Limit' in svg, 'Closure' in svg, '#b3261e' in svg or 'rgb(179, 38, 30)' in svg or 'rgb(255, 138, 128)' in svg], [True, True, True])
        await ev("document.getElementById('linesTableBtn').click(); __wait(200)")
        check('the table says how near each peak is', await ev(
            "[...document.querySelectorAll('#chartLines tr')].map(r => [0, 3].map(i => r.children[i].textContent))"),
            [['Line', 'Peak, % of Limit'], ['Total', '62.5'], ['Cs-137', '50'], ['I-129', '37.5']])
        await ev("__only([{ value: 5, name: 'Lower' }]); __until(() => _linesRefresh === null)")
        check('  and follows them', await ev("[...document.querySelectorAll('#chartLines tr')].map(r => r.children[3].textContent)"),
              ['Peak, % of Lower', '100', '80', '60'])
        check('no errors in the page', [l for l in page.logs if l[0] != 'warning'], [])
    finally:
        await ev("localStorage.removeItem('rb.referenceLines'); localStorage.removeItem('rb.linesTable')")
        await close(bws, tid)


async def main():
    parts = {'window': window, 'axes': axes, 'exports': exports}
    wanted = [p for p in sys.argv[1:] if p in parts] or list(parts)
    b = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))['webSocketDebuggerUrl']
    async with websockets.connect(b, max_size=200 * 1024 * 1024) as bws:
        for part in wanted:
            await parts[part](bws)
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    if failures:
        print('failed:', *failures, sep='\n  ')
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
