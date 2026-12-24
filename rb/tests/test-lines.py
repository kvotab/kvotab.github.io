#!/usr/bin/env python3
"""The chart's lines as a table, under the chart (rb-lines.js).

    numbers  each line's peak and when it is, its value at a time, its share of
             the total and its integral, worked out by hand for a small file:
             over all times and over those in view, with a prefix, on a log
             axis with a time of 0, in panels of different units and with two
             files
    table    its order, a time typed or clicked in the chart, a line hidden in
             the legend, a name gone to, copied and saved with every digit,
             kept open for the next visit, and gone while a preview is shown

Builds its files in the page. Start the server and the browser as in
README.md, then

    python3 rb/tests/test-lines.py [numbers | table]

Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import urllib.request

import websockets

from driver import open_page, load_again

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


# Times 0, 10, 20, 40 and 100 years. In /bio/a1 (Bq/year) Cs-137 is 0 4 2 2 0
# and I-129 0 1 3 1 0, so the Total is 0 5 5 3 0; /bio/a2 has the same in Sv,
# a thousandth of it. By hand, on straight lines: Cs-137's integral is
# 20 + 30 + 40 + 60 = 150, I-129's 5 + 20 + 40 + 30 = 95.
HELPERS = r"""(() => {
  window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.__until = async (is, secs = 30) => {
    for (let i = 0; i < secs * 20; i++) { if (is()) return true; await __wait(50); }
    return false;
  };
  window.__make = async (name, by = 1, time = 'years') => {
    await waitForH5Wasm();
    const { FS, File } = window.h5wasm;
    const path = '/lines-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.h5';
    const w = new File(path, 'w');
    const put = (g, key, data, attrs = {}, shape = [data.length]) => {
      const d = g.create_dataset({ name: key, data: Float64Array.from(data), shape, dtype: '<d' });   // ('<f8' would be 32 bits to h5wasm)
      for (const [k, v] of Object.entries(attrs)) d.create_attribute(k, v);
    };
    const group = (g, unit, scale) => {
      g.create_attribute('IndexLists', ['Radionuclides']);
      g.create_attribute('time_dependent', 'TRUE');
      g.create_attribute('unit', unit);
      put(g, 'Cs-137', [0, 4, 2, 2, 0].map(v => v * scale), { unit, time_dependent: 'TRUE' });
      put(g, 'I-129', [0, 1, 3, 1, 0].map(v => v * scale), { unit, time_dependent: 'TRUE' });
    };
    try {
      put(w, 'time', [0, 10, 20, 40, 100], time ? { unit: time } : {});
      const bio = w.create_group('bio');
      group(bio.create_group('a1'), 'Bq/year', by);
      group(bio.create_group('a2'), 'Sv', by / 1000);
      put(w, 'digits', [0.1, 1 / 3, 0.2, 0.1, 0], { unit: 'Bq/year', time_dependent: 'TRUE' });
      put(w, 'gaps', [0.05, NaN, NaN, 0.4, 0], { unit: 'Bq/year', time_dependent: 'TRUE' });
      put(w, 'runs', [1, 2, 3, 2, 4, 6, 3, 6, 9, 2, 4, 6, 1, 2, 3], { unit: 'Bq/year', time_dependent: 'TRUE', probabilistic: 'TRUE' }, [5, 3]);
      put(w, 'sample', Array.from({ length: 40 }, (_, i) => i));
    } finally { w.close(); }
    const bytes = FS.readFile(path).slice();
    FS.unlink(path);
    await ingestHdf5Buffer(name, bytes.buffer);
    await updateTabs(true);
    await __until(() => !_updateTabsDebounceTimer && document.getElementById('tree').getAttribute('aria-busy') !== 'true');
  };
  window.__drawn = async () => {
    await __until(() => { const l = document.querySelector('.plotly-loading'); return !l || l.style.display === 'none'; });
    await __until(() => _linesRefresh === null);
  };
  window.__pick = async (items, mode) => { putSelection({ mode, items: items.map(([path, fileKey = 'one.h5']) => ({ path, fileKey })) }); await __wait(50); await __drawn(); };
  window.__head = () => [...document.querySelectorAll('#chartLines thead button')].map(b => b.textContent);
  window.__rows = () => document.getElementById('chartLines').hidden ? null : [...document.querySelectorAll('#chartLines tbody tr')].map(r => [...r.children].map(c => c.textContent));
  window.__note = () => document.querySelector('#chartLines .rb-values-note').textContent;
  window.__type = (text) => { const el = document.getElementById('linesTime'); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__view = async (update) => { await Plotly.relayout('plotlyChart', update); await __wait(20); await __drawn(); };
  window.__saved = [];
  saveFileAs = async (blob, name) => { __saved.push([name.replace(/\d+/, 'N'), await blob.text()]); };
  rbCopyText = async (text) => { window.__copied = text; return true; };
  return true;
})()"""


# The table drawn in a place too narrow for it. Safari counts the bar that such a table brings into what is round it only
# at the next layout: until then what follows lay over the bar, and moved away under the first press
LATE = r"""(async () => {
  const lines = document.getElementById('chartLines'), box = lines.querySelector('.rb-values-box'), note = lines.querySelector('.rb-values-note');
  const drawn = () => new Promise(d => requestAnimationFrame(() => requestAnimationFrame(d)));
  const below = () => Math.round(note.getBoundingClientRect().top - box.getBoundingClientRect().top), wide = () => box.scrollWidth > box.clientWidth;
  lines.style.width = '300px'; await drawn();
  toggleLinesTable(); await drawn(); toggleLinesTable(); await drawn();
  const [first, a] = [below(), wide()];
  box.style.paddingBottom = '1px'; void box.offsetHeight; box.style.paddingBottom = ''; await drawn();
  const then = below();
  lines.style.width = ''; await drawn();
  return { wide: [a, wide()], moved: then - first, without: below() - then };
})()"""


async def start(bws):
    tid, page = await open_page(bws, settle=1)
    for _ in range(300):
        if await page.ev("document.readyState === 'complete' && typeof refreshLinesTable === 'function' && typeof _steps !== 'undefined'") is True:
            break
        await asyncio.sleep(0.1)
    await page.ev("localStorage.removeItem('rb.linesTable'); _linesOpen = false")
    await page.ev(HELPERS)
    await page.ev("__make('one.h5')")
    return tid, page


async def close(bws, tid):
    await bws.send(json.dumps({'id': 98, 'method': 'Target.closeTarget', 'params': {'targetId': tid}}))
    await bws.recv()


async def numbers(bws):
    tid, page = await start(bws)
    ev = page.ev
    try:
        print('\nover all times')
        await ev("__pick([['/bio/a1']], 'group')")
        check('no table before it is asked for', await ev('[__rows(), document.getElementById("linesTableBtn").getAttribute("aria-pressed")]'), [None, 'false'])
        await ev("document.getElementById('linesTableBtn').click()")
        check('Table by the controls opens it', await ev("[!!__rows(), document.getElementById('linesTableBtn').getAttribute('aria-pressed')]"), [True, 'true'])
        check('its columns, the units in their heads', await ev('__head()'),
              ['Line', 'Peak (Bq/year)', 'Time of peak (years)', 'At 10 years (Bq/year)', '% of Total', 'Integral (Bq)'])
        check('each line\'s peak, its time, its value and its share at the Total\'s peak, its integral', await ev('__rows()'),
              [['Total', '5', '10', '5', '100', '245'], ['Cs-137', '4', '10', '4', '80', '150'], ['I-129', '3', '20', '1', '20', '95']])
        check('  and what they are of', await ev('__note()'),
              'Over all times. The values are at the Total’s peak: type a time, or click in the chart, for another.')
        await ev("__type('30')")
        check('at a time typed, between two time points: on the straight line there',
              await ev('[__head()[3], __rows().map(r => r.slice(3, 5)), __note()]'),
              ['At 30 years (Bq/year)', [['4', '100'], ['2', '50'], ['2', '50']], 'Over all times.'])
        await ev("__type('250')")
        check('  where there are none, no value', await ev('__rows().map(r => r.slice(3, 5))'), [['–', '–']] * 3)
        await ev("__type('3o')")
        check('  what is no number is marked, and the peak\'s is shown', await ev("[document.getElementById('linesTime').className, __head()[3]]"),
              ['wrong', 'At 10 years (Bq/year)'])
        await ev("__type('')")

        print('\nof the times in view')
        await ev("__view({ 'xaxis.range[0]': 15, 'xaxis.range[1]': 70 })")
        # Total 5 5 3 at 15 20 40 and 1.5 at 70: 25 + 80 + 67.5; Cs-137 3 2 2 1: 12.5 + 40 + 45; I-129 2 3 1 0.5: 12.5 + 40 + 22.5
        check('zoomed: the peaks and the integrals between the ends of the view', await ev('__rows()'),
              [['Total', '5', '15', '5', '100', '172.5'], ['Cs-137', '3', '15', '3', '60', '97.5'], ['I-129', '3', '20', '2', '40', '75']])
        check('  and it says so', (await ev('__note()')).split('. ')[0], 'Over the times in view, 15 to 70 years')
        await ev("__view({ 'xaxis.range[0]': 12, 'xaxis.range[1]': 18 })")
        check('  between two time points', await ev('__rows().map(r => r.slice(0, 3))'), [['Total', '5', '12'], ['Cs-137', '3.6', '12'], ['I-129', '2.6', '18']])
        await ev("__view({ 'xaxis.autorange': true })")
        check('  whole again', (await ev('__note()')).split('. ')[0], 'Over all times')

        print('\non a log axis, and with a prefix')
        await ev("(async () => { document.querySelector('#xScaleToggle [data-value=\"log\"]').click(); await __wait(400); await __drawn(); })()")
        check('a time of 0, which a log axis has no place for, counts when all is in view', await ev('[__rows().map(r => r[5]), __note().split(". ")[0]]'),
              [['245', '150', '95'], 'Over all times'])
        await ev("(async () => { document.querySelector('#xScaleToggle [data-value=\"linear\"]').click(); await __wait(400); await __drawn(); })()")
        prefixes = "(async (y, x) => { for (const [axis, p] of [['y', y], ['x', x]]) { setAxisPrefix(axis, p); await changeAxisPrefix(axis); } await __wait(200); await __drawn(); })"
        asked = "[document.getElementById('linesTime').value, __head()[3], __rows().map(r => r[3])]"
        await ev("__type('30')")
        await ev(prefixes + "('m', 'k')")
        check('a time that was typed is the same time where the axis has a prefix', await ev(asked), ['0.03', 'At 0.03 kyears (mBq/year)', ['4000', '2000', '2000']])
        await ev("__type('')")
        check('in the units the axes show, the integral over the file\'s years', await ev('[__head(), __rows()[1]]'),
              [['Line', 'Peak (mBq/year)', 'Time of peak (kyears)', 'At 0.01 kyears (mBq/year)', '% of Total', 'Integral (mBq)'],
               ['Cs-137', '4000', '0.01', '4000', '80', '150000']])
        await ev("__type(' 0,03 ')")
        await ev(prefixes + "('', '')")
        check('  and where it has none again', await ev(asked), ['30', 'At 30 years (Bq/year)', ['4', '2', '2']])
        await ev("__type('3o')")
        await ev(prefixes + "('', 'k')")
        check('  what is no number stays what it is', await ev("[document.getElementById('linesTime').value, document.getElementById('linesTime').className]"), ['3o', 'wrong'])
        await ev(prefixes + "('', '')")

        print('\nthe time asked for, in another chart')
        await ev("__type('30')")
        await ev("__make('kilo.h5', 1, 'kyears')")
        await ev("__pick([['/bio/a1', 'kilo.h5']], 'group')")
        check('one whose times are in thousands of years: the same time', await ev(asked), ['0.03', 'At 0.03 kyears (Bq/year)', ['0.015', '0.012', '0.003']])
        await ev("__make('none.h5', 1, '')")
        await ev("__pick([['/bio/a1', 'none.h5']], 'group')")
        check('  one that says no unit: the same number', await ev(asked), ['0.03', 'At 0.03 (Bq/year)', ['0.015', '0.012', '0.003']])
        await ev("__type('30')")
        await ev("__pick([['/bio/a1', 'one.h5']], 'group')")
        check('  and back', await ev(asked), ['30', 'At 30 years (Bq/year)', ['4', '2', '2']])
        await ev("__make('days.h5', 1, 'days')")
        await ev("__pick([['/bio/a1', 'days.h5']], 'group')")
        check('  one in days: 30 years are not 30 days, so the field is empty and the values are at the peak', await ev(asked), ['', 'At 10 days (Bq/year)', ['5', '4', '1']])
        await ev("closeFiles(['kilo.h5', 'none.h5', 'days.h5']).then(() => __until(() => document.getElementById('tree').getAttribute('aria-busy') !== 'true'))")

        print('\nseveral in one chart')
        await ev("__pick([['/bio/a1'], ['/bio/a2']], 'groups')")
        got = await ev('[__head(), __rows()]')
        check('groups in different units: a column for the unit', got[0],
              ['Line', 'Unit', 'Peak', 'Time of peak (years)', 'At 10 years', '% of Total', 'Integral'])
        check('  each share of its own total', [[r[0], r[1], r[5]] for r in got[1]],
              [['/bio/a1: Total', 'Bq/year', '100'], ['/bio/a1: Cs-137', 'Bq/year', '80'], ['/bio/a1: I-129', 'Bq/year', '20'],
               ['/bio/a2: Total', 'Sv', '100'], ['/bio/a2: Cs-137', 'Sv', '80'], ['/bio/a2: I-129', 'Sv', '20']])
        await ev("__make('two.h5', 10)")
        await ev("(async () => { document.querySelector('#treeModeContainer button[data-value=\"union\"]').click(); await __wait(100); await __until(() => document.getElementById('tree').getAttribute('aria-busy') !== 'true'); })()")
        await ev("__pick([['/bio/a1', null]], 'group')")
        check('two files: a row for each file\'s line, the share of its own file\'s total', await ev('__rows().map(r => [r[0], r[1], r[4]])'),
              [['Total (two)', '50', '100'], ['Cs-137 (two)', '40', '80'], ['I-129 (two)', '30', '20'], ['Total', '5', '100'], ['Cs-137', '4', '80'], ['I-129', '3', '20']])
        await ev("__pick([['/bio/a1/Cs-137', null], ['/bio/a1/I-129', null]], 'multi')")
        check('datasets selected by themselves have no total to be a share of', await ev("[__head().length, __rows().length, __head().includes('% of Total')]"), [5, 4, False])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await close(bws, tid)


async def table(bws):
    tid, page = await start(bws)
    ev = page.ev
    order = "[...document.querySelectorAll('#chartLines tbody tr')].map(r => r.children[0].textContent)"
    by = lambda key: f"document.querySelector('#chartLines button[data-by=\"{key}\"]').click()"  # noqa: E731
    try:
        await ev("__pick([['/bio/a1']], 'group')")
        await ev('toggleLinesTable()')

        print('\nits order')
        check('the highest peak first', await ev(order), ['Total', 'Cs-137', 'I-129'])
        await ev(by('peakAt'))
        check('by a column: the greatest first', await ev(order), ['I-129', 'Total', 'Cs-137'])
        await ev(by('peakAt'))
        check('  again, the least', await ev(f"[{order}, document.querySelector('[aria-sort]').getAttribute('aria-sort')]"), [['Total', 'Cs-137', 'I-129'], 'ascending'])
        await ev(by('name'))
        check('  by name, from A', await ev(order), ['Cs-137', 'I-129', 'Total'])
        check('  the head pressed keeps the keyboard', await ev("document.activeElement.dataset.by"), 'name')
        check('  also when the table is drawn again, as it is whenever the chart is; and so does a line\'s name',
              await ev("""(async () => {
                const plotDiv = document.getElementById('plotlyChart'), is = () => [document.activeElement.dataset.by || document.activeElement.textContent, document.activeElement.isConnected];
                const again = async () => { const was = document.querySelector('#chartLines thead tr'); await Plotly.relayout(plotDiv, { hovermode: plotDiv.layout.hovermode });
                  await __until(() => document.querySelector('#chartLines thead tr') !== was); };
                await again(); const head = is();
                [...document.querySelectorAll('#chartLines .rb-contents-go')].find(b => b.textContent === 'I-129').focus();
                await again(); const name = is();
                document.activeElement.blur(); await again();
                return [head, name, document.activeElement === document.body]; })()"""), [['name', True], ['I-129', True], True])
        await ev(by('peak'))
        await ev("__pick([['/digits'], ['/gaps']], 'multi')")
        await ev("__type('10')")
        await ev(by('value'))
        orders = [await ev(order)]
        await ev(by('value'))
        orders.append(await ev(order))
        await ev(by('peak'))
        check('a line with no value there is last, whichever way the column goes', [*orders, await ev(order)], [['digits', 'gaps'], ['digits', 'gaps'], ['gaps', 'digits']])
        await ev("__type('')")
        await ev("__pick([['/bio/a1']], 'group')")

        print('\nwith the chart')
        await ev("document.getElementById('plotlyChart').emit('plotly_click', { points: [{ x: 40, y: 1, curveNumber: 1 }] })")
        check('a click in the chart is the time to read at', await ev("[document.getElementById('linesTime').value, __head()[3], __rows()[0][3]]"), ['40', 'At 40 years (Bq/year)', '3'])
        await ev("__type('')")
        at = await ev("[...document.querySelectorAll('#chartLines tbody tr')].map(r => Number(r.dataset.line))")
        await ev(f"document.getElementById('plotlyChart').emit('plotly_hover', {{ points: [{{ x: 40, y: 1, curveNumber: {at[1]} }}] }})")
        check('the pointer on a line marks its row', await ev("[...document.querySelectorAll('#chartLines tr.lit')].map(r => r.children[0].textContent)"), ['Cs-137'])
        await ev("document.getElementById('plotlyChart').emit('plotly_unhover', {})")
        shown = """(() => { const pd = document.getElementById('plotlyChart'); return pd._fullData.map(f => [f.name, pd.querySelector('.scatterlayer .trace' + f.uid).style.opacity]).sort(); })()"""
        await ev("document.querySelectorAll('#chartLines tbody tr')[1].children[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))")
        check('  and on a row, dims the other lines', await ev(shown), [['Cs-137', ''], ['I-129', '0.15'], ['Total', '0.15']])
        await ev("document.querySelector('.rb-lines-table').dispatchEvent(new MouseEvent('mouseleave'))")
        check('  until it leaves', await ev(shown), [['Cs-137', ''], ['I-129', ''], ['Total', '']])
        await ev(f"(async () => {{ await Plotly.restyle('plotlyChart', {{ visible: 'legendonly' }}, [{at[2]}]); await __wait(20); await __drawn(); }})()")
        check('a line hidden in the legend is not in it', await ev(order), ['Total', 'Cs-137'])
        await ev(f"(async () => {{ await Plotly.restyle('plotlyChart', {{ visible: true }}, [{at[2]}]); await __wait(20); await __drawn(); }})()")
        await ev("(async () => { document.getElementById('showMax').click(); await __wait(300); await __drawn(); })()")
        check('the names are the lines\' own, whatever the legend writes after them', await ev(order), ['Total', 'Cs-137', 'I-129'])
        await ev("(async () => { document.getElementById('showMax').click(); await __wait(300); await __drawn(); })()")
        await ev("__pick([['/runs']], 'single')")
        await ev("(async () => { const n = document.getElementById('showIterNum'); n.value = '3'; n.dispatchEvent(new Event('input', { bubbles: true })); await __wait(300); await __drawn(); })()")
        await ev("__type('40')")
        check('one realisation dotted over a mean is no line of it', await ev("[document.getElementById('plotlyChart').data.filter(t => !t._isCIBand && !t._isSDOMBand).map(t => t.name), __rows().map(r => r.slice(0, 4))]"),
              [['runs', 'Iter.\u00a03 – runs'], [['runs', '6', '20', '4']]])
        await ev("__type('')")
        await ev("(async () => { const n = document.getElementById('showIterNum'); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); await __wait(300); await __drawn(); })()")

        print('\ntaken away')
        await ev("__pick([['/digits']], 'single')")
        await ev("[...document.querySelectorAll('#chartLines .info-btn-csv')].forEach(b => b.click())")
        await ev('__until(() => __saved.length && window.__copied)')
        check('copied with every digit, a tab between', await ev('__copied.split("\\n")[1].split("\\t").slice(0, 3)'), ['digits', str(1 / 3), '10'])
        check('saved as a CSV file', await ev('__saved[0]'),
              ['chart_lines_N.csv', 'Line,Peak (Bq/year),Time of peak (years),At 10 years (Bq/year),Integral (Bq)\ndigits,0.3333333333333333,10,0.3333333333333333,%s\n'
               % (await ev('linesTable(document.getElementById("plotlyChart"), null).rows[0].integral'))])
        integral = await ev('linesTable(document.getElementById("plotlyChart"), null).rows[0].integral')
        check('  (its integral)', abs(integral - ((0.1 + 1 / 3) / 2 * 10 + (1 / 3 + 0.2) / 2 * 10 + 0.15 * 20 + 0.05 * 60)) < 1e-12)
        check('an integral\'s unit: a rate\'s without its time, another\'s times it, and never the value\'s own where the time\'s is not known',
              await ev("[['Bq/year', 'years'], ['Sv/y', 'year'], ['Sv', 'years'], ['Sv/year', ''], ['', 'years'], ['', '']].map(([u, t]) => integralUnit(u, t))"),
              ['Bq', 'Sv', 'Sv·years', 'Sv/year·time', 'years', ''])

        print('\ngone to, and kept')
        await ev("__pick([['/bio/a1']], 'group')")
        await ev("[...document.querySelectorAll('#chartLines .rb-contents-go')].find(b => b.textContent === 'I-129').click()")
        await ev("(async () => { await __until(() => selectionNow().mode === 'single'); await __drawn(); })()")
        check('a name goes to its dataset, and the table is of its line', await ev(f'[selectionNow().items[0].path, {order}]'), ['/bio/a1/I-129', ['I-129']])
        await ev("__pick([['/sample']], 'single')")
        check('a preview has no lines: no table', await ev('[currentPdfHistogram === true || !!currentPdfHistogram, __rows()]'), [True, None])
        await ev("__pick([['/bio/a1']], 'group')")
        check('  and there again with the next time chart', await ev(order), ['Total', 'Cs-137', 'I-129'])
        await ev("putSelection({ mode: 'none', items: [] })")
        check('  nor is there one with nothing selected', await ev('__rows()'), None)
        check('that it is open is kept for the next visit', await ev("localStorage.getItem('rb.linesTable')"), '1')
        await ev("__pick([['/bio/a1']], 'group')")
        check('too wide for its place it has a bar, and what follows is where it stays, under the bar', await ev(LATE), {'wide': [True, False], 'moved': 0, 'without': 0})
        await load_again(page, settle=1)
        for _ in range(300):
            if await ev("document.readyState === 'complete' && typeof refreshLinesTable === 'function' && typeof _steps !== 'undefined'") is True:
                break
            await asyncio.sleep(0.1)
        await ev(HELPERS)
        await ev("__make('one.h5')")
        await ev("__pick([['/bio/a1']], 'group')")
        check('  and it is', await ev(order), ['Total', 'Cs-137', 'I-129'])
        await ev('toggleLinesTable()')
        check('  closed, it is not', await ev("[__rows(), localStorage.getItem('rb.linesTable')]"), [None, None])

        check('nothing on the console', page.logs[:3], [])
    finally:
        await ev("localStorage.removeItem('rb.linesTable')")
        await close(bws, tid)


PARTS = {'numbers': numbers, 'table': table}


async def main():
    names = sys.argv[1:] or list(PARTS)
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        for name in names:
            await PARTS[name](bws)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed: ' + ', '.join(failures))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
