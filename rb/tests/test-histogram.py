"""What a histogram shows of values with a long tail, the density drawn over a
sample, and the powers of ten beside the colours of a matrix
(rb-chart-preview.js, computePdfOverlay in pdf-sampler.js).

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-histogram.py [part …]

The parts:
    tail      the axis of values some of which are far from the others: the
              bulk of them, how many are left out, and a way to see them all;
              of values that fill their axis, all of them; and not a million
              bars of those whose squares are no numbers, or nearly all the same
    density   the curve of a distribution against scipy's, as high and as wide
              as it is however skewed, and its area
    powers    a colour bar of logarithms, named by the values

What is right is worked out here with numpy and scipy, from the values the
file was written with.
"""
import asyncio
import json
import sys
import tempfile

import h5py
import numpy as np
from scipy import stats

from page import Browser, check, report

PARTS = ('tail', 'density', 'powers')

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__said = () => { const n = document.getElementById('chartLeftOut'); return __shown(n) ? n.textContent : ''; };
window.__drawn = (name) => { const l = document.querySelector('.plotly-loading'), n = document.querySelector('#chartTitle .chart-name');
  return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading') && !!document.getElementById('plotlyChart')._fullLayout && currentPdfHistogram && n && n.textContent === name; };
window.__axis = () => { const { range, autorange } = document.getElementById('plotlyChart')._fullLayout.xaxis; return { range: range.slice(), all: !!autorange }; };
/* The bars of a histogram as they are drawn: where each begins, how wide it is, and how high */
window.__bars = (k = 0) => { const gd = document.getElementById('plotlyChart'), t = gd._fullData.filter(t => t.type === 'histogram')[k];
  return gd.calcdata.find(c => c[0].trace === t).filter(b => b.s > 0).map(b => [b.ph0 !== undefined ? b.p0 : b.p - b.w / 2, b.p1 - b.p0, b.s]); };
window.__curve = () => { const t = document.getElementById('plotlyChart').data.find(t => /^PDF/.test(t.name)); return t ? [t.x, t.y] : null; };
window.__press = (id) => document.getElementById(id).click();
"""

RNG = np.random.default_rng(20261226)
VALUES = {
    'normal': RNG.normal(5, 1, 1000),
    'even': RNG.uniform(-3, 8, 500),
    'heavy': np.exp(RNG.normal(0, np.log(10), 1000)),
    'both_ways': RNG.standard_cauchy(2000),
    'whole': np.round(np.exp(RNG.normal(3, 1.4, 3000))).astype('i4'),
    'gap': np.append(RNG.normal(0, 1, 999), 1e6),
    'gone': np.append(np.exp(RNG.normal(0, np.log(30), 999)), np.nan),
    'tiny': RNG.uniform(1, 2, 1000) * 1e-200,
    'great': RNG.normal(0, 1, 4000) * 1e300,
    'same': np.append(np.zeros(199999), 3.5),
}
# The distributions, as a file writes them and as scipy has them; `least` is where the density has no value below
SPECS = {
    'narrow': ({'type': 'logn', 'gm': 0.08, 'gsd': 2.2}, stats.lognorm(np.log(2.2), scale=0.08)),
    'skewed': ({'type': 'logn', 'gm': 0.08, 'gsd': 10}, stats.lognorm(np.log(10), scale=0.08)),
    'very_skewed': ({'type': 'logn', 'gm': 3e-7, 'gsd': 40}, stats.lognorm(np.log(40), scale=3e-7)),
    'triangle': ({'type': 'triang', 'a': 0.2, 'b': 0.5, 'm': 0.35}, stats.triang(0.5, 0.2, 0.3)),
    'even_logs': ({'type': 'logu', 'a': 0.001, 'b': 20}, stats.loguniform(0.001, 20)),
    'bell': ({'type': 'norm', 'mean': 4, 'std': 0.5}, stats.norm(4, 0.5)),
    'from_below_zero': ({'type': 'logn', 'gm': 0.08, 'gsd': 10, 'shift': -1}, stats.lognorm(np.log(10), loc=-1, scale=0.08)),
    'waiting': ({'type': 'exp', 'mean': 30}, stats.expon(scale=30)),
}


def files_of(where):
    with h5py.File(f'{where}/v.h5', 'w') as f:
        for name, values in VALUES.items():
            f[name] = values
        for name, (spec, _) in SPECS.items():
            f.create_dataset(f'p/{name}', data=[float(_.median())]).attrs['pdf'] = json.dumps(spec)
        f['wide'] = np.outer(10.0 ** np.arange(0, 4), [1.0, 2.0, 5.0])
        f['close'] = np.array([[2.4, 2.5], [2.6, 2.7]])
        f['far'] = 10.0 ** np.arange(-11.0, 13.0).reshape(4, 6)


async def shown(page, path):
    await page.ev(f"putSelection({{ mode: 'single', items: [{{ path: {json.dumps('/' + path)}, fileKey: 'v.h5' }}] }})")
    await page.until(f"__drawn({json.dumps(path.split('/')[-1])})", path)


def near(got, want, part=1e-9):
    return bool(np.allclose(got, want, rtol=part, atol=0))


def seen_of(values):
    """What a histogram of values with a long tail shows of its axis, and how many of them that leaves out."""
    ordered = np.sort(values[np.isfinite(values)])
    lo, hi = (ordered[int(np.floor(part * (len(ordered) - 1) + 0.5))] for part in (0.01, 0.99))
    room = (hi - lo) * 0.03
    return [lo - room, hi + room], int(np.sum((ordered < lo - room) | (ordered > hi + room)))


async def of_tail(page):
    print('\nvalues that fill their axis')
    for name in ('normal', 'even'):
        await shown(page, name)
        axis = await page.ev('__axis()')
        check(f'{name}: all of them, and nothing to say', [axis['all'], axis['range'][0] <= VALUES[name].min() and axis['range'][1] >= VALUES[name].max(), await page.ev('__said()')], [True, True, ''])

    print('\nvalues that are hard to divide')
    for name, few in (('tiny', 5), ('great', 5), ('same', 2)):
        await shown(page, name)
        axis, bars = await page.ev('__axis()'), await page.ev('__bars()')
        check(f'{name}: all of them, in as many bars as are seen', [axis['range'][0] <= VALUES[name].min() and axis['range'][1] >= VALUES[name].max(), few <= len(bars) <= 60,
                                                                     (await page.ev("document.querySelectorAll('#plotlyChart .bars path').length")) <= 60, near(sum(w * h for _, w, h in bars), 1, 1e-6), await page.ev('__said()')], [True, True, True, True, ''])

    print('\nvalues with a long tail')
    for name in ('heavy', 'both_ways', 'whole', 'gap', 'gone'):
        await shown(page, name)
        values = VALUES[name][np.isfinite(VALUES[name])]
        want, out = seen_of(VALUES[name])
        axis = await page.ev('__axis()')
        check(f'{name}: the axis has the bulk of them', [axis['all'], near(axis['range'], want, 1e-6)], [False, True])
        logs = values.min() > 0
        ends = ', or choose Log scale.' if logs else '.'
        check('  and how many it leaves out is said', await page.ev('__said()'), f'{out} of {len(values):,} values lie outside the axis: double-click the chart to see them all{ends}')
        bars = np.array(await page.ev('__bars()'))
        within = bars[(bars[:, 0] + bars[:, 1] > want[0]) & (bars[:, 0] < want[1])]
        check('  the bars are of one width, enough of them in view to see a shape', [near(bars[:, 1], bars[0, 1], 1e-6), len(within) >= 15], [True, True])
        if name == 'gap':   # (the farthest value is at 1,000,000 of the others' standard deviation: bars as wide as theirs would be millions)
            check('  the bars end where the bulk does, each as high as it is among all of the values', [near(np.sum(bars[:, 1] * bars[:, 2]), np.mean((values >= bars[0, 0]) & (values < bars[-1, 0] + bars[-1, 1])), 1e-6), bool(bars[-1, 0] < 10)], [True, True])
        else:
            check('  and all of the values are in them', [near(np.sum(bars[:, 1] * bars[:, 2]), 1, 1e-6), bool(bars[0, 0] <= values.min()), bool(bars[-1, 0] + bars[-1, 1] >= values.max())], [True, True, True])
        if name == 'whole':
            check('  of whole numbers each bar stands over them', [bool(np.allclose(bars[:, 0] % 1, 0.5)), bool(np.allclose(bars[:, 1] % 1, 0))], [True, True])

    print('\nseeing them all')
    await shown(page, 'heavy')
    where = await page.ev("(() => { const r = document.querySelector('#plotlyChart .nsewdrag').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    await page.click(where, count=2)
    await page.until('__axis().all', 'the whole axis')
    axis = await page.ev('__axis()')
    check('a double-click has them all, and what was said is not said', [axis['range'][1] >= VALUES['heavy'].max(), await page.ev('__said()')], [True, ''])
    await asyncio.sleep(0.4)   # (Plotly takes a third press within its double-click for one of the same)
    await page.click(where, count=2)
    await page.until('!__axis().all', 'the bulk')
    check('  and another the bulk of them, and says so', (await page.ev('__said()')).split(':')[0], f'{seen_of(VALUES["heavy"])[1]} of 1,000 values lie outside the axis')
    await page.click('#histLogScale')
    await page.until("__drawn('heavy') && document.getElementById('plotlyChart')._fullLayout.xaxis.title.text.startsWith('log')", 'on a log scale')
    axis = await page.ev('__axis()')
    check('on a log scale all of them are on the axis', [axis['range'][0] <= np.log10(VALUES['heavy'].min()), axis['range'][1] >= np.log10(VALUES['heavy'].max()), await page.ev('__said()')], [True, True, ''])
    await page.click('#histLogScale')
    await page.until("__drawn('heavy') && !document.getElementById('plotlyChart')._fullLayout.xaxis.title.text.startsWith('log')", 'on a linear scale')

    await asyncio.sleep(0.4)
    await shown(page, 'gap')
    await page.click(where, count=2)
    await page.until('__axis().all && __bars().length === 2', 'bars for all of them')
    bars = await page.ev('__bars()')
    check('of values with one very far out there is then a bar for that one too', [bars[0][0] <= VALUES['gap'].min(), bars[-1][0] <= 1e6 <= bars[-1][0] + bars[-1][1], near(sum(w * h for _, w, h in bars), 1, 1e-6)], [True, True, True])
    await asyncio.sleep(0.4)
    await page.click(where, count=2)
    await page.until('!__axis().all && __bars().length > 15', 'the bars of the bulk')
    check('  and the bars of the bulk are there again after it', near((await page.ev('__axis()'))['range'], seen_of(VALUES['gap'])[0], 1e-6))

    print('\none that is marked')
    await shown(page, 'heavy')
    at = int(np.argmax(VALUES['heavy'])) + 1
    await page.click('#histIterNum')
    await page.type(str(at))
    await page.until(f"document.getElementById('plotlyChart').data.some(t => (t.name || '').startsWith('Iteration {at} ') || (t.name || '').startsWith('Element {at} '))", 'the mark')
    await page.until("__drawn('heavy')", 'the chart')
    axis = await page.ev('__axis()')
    check('it is in view, however far out it lies', [axis['all'], axis['range'][1] >= VALUES['heavy'].max()], [False, True])


async def of_density(page):
    print('\nthe density over a sample')
    for name, (spec, truth) in SPECS.items():
        await shown(page, f'p/{name}')
        await page.until('__curve()', 'the curve')
        x, y = (np.array(v) for v in await page.ev('__curve()'))
        check(f'{name}: the curve is where scipy has it', [bool(np.all(np.diff(x) > 0)), near(y, truth.pdf(x), 1e-3)], [True, True])
        fine = truth.ppf(np.linspace(1e-6, 1 - 1e-6, 20001))
        top = truth.pdf(np.geomspace(fine[0], fine[-1], 200001) if fine[0] > 0 else np.linspace(fine[0], fine[-1], 200001)).max()
        check('  as high as it goes, and what lies under it is 1', [y.max() >= 0.99 * top, abs(np.sum((y[1:] + y[:-1]) / 2 * np.diff(x)) - 1) < 0.01], [True, True])
        # Between two of its points the curve is a straight line: how far that is from the density where most of the probability is
        middle = truth.ppf(np.linspace(0.02, 0.98, 400))
        check('  and even: nowhere a hundredth of its height off', bool(np.max(np.abs(np.interp(middle, x, y) - truth.pdf(middle))) < 0.01 * top), True)
        samples = np.array(await page.ev("document.getElementById('plotlyChart').data.find(t => t.type === 'histogram').x"))
        lo, hi = (await page.ev('__axis()'))['range']
        check('  the axis is that of the values, not of the curve\'s far ends', [hi <= samples.max() + 0.05 * (samples.max() - samples.min()), lo >= samples.min() - 0.05 * (samples.max() - samples.min())], [True, True])


async def of_powers(page):
    print('\na matrix in the colours of its logarithms')
    bar = "(() => { const t = document.getElementById('plotlyChart').data[0]; return [t.colorbar.title.text, t.colorbar.tickvals || null, t.colorbar.ticktext || null]; })()"
    await shown(page, 'wide')
    if not await page.ev("document.getElementById('histLogScale').checked"):
        await page.click('#histLogScale')
        await page.until("__drawn('wide') && document.getElementById('plotlyChart').data[0].customdata", 'its logarithms')
    check('the powers of ten between the least and the greatest', await page.ev(bar), ['wide', [0, 1, 2, 3], ['1', '10', '10<sup>2</sup>', '10<sup>3</sup>']])
    check('  its cells have the colours of the logarithms, and say the values', await page.ev("(() => { const t = document.getElementById('plotlyChart').data[0]; return [t.z[2].map(v => +v.toFixed(3)), t.customdata[2], t.hovertemplate.includes('customdata')]; })()"),
          [[2, 2.301, 2.699], [100, 200, 500], True])
    await shown(page, 'far')
    got = await page.ev(bar)
    check('of many powers one in every few, evenly, and 1 among them', [len(got[1]) <= 9, {round(b - a, 6) for a, b in zip(got[1], got[1][1:])}, got[2][0], '1' in got[2]], [True, {3}, '10<sup>\u22129</sup>', True])
    await shown(page, 'close')
    check('where there is none between them, the two ends', await page.ev(bar), ['close', [np.log10(2.4), np.log10(2.7)], ['2.4', '2.7']])
    check('with room for one, 2 and 5 times it as well', await page.ev('decadeTicks(Math.log10(0.3), Math.log10(3)).ticktext'), ['0.5', '1', '2'])
    check('of nothing, nothing', await page.ev('[decadeTicks(Infinity, -Infinity), decadeTicks(2, 2)]'), [{}, {'tickvals': [2], 'ticktext': ['100']}])
    await page.click('#histLogScale')
    await page.until("__drawn('close') && !document.getElementById('plotlyChart').data[0].customdata", 'its values')
    check('without logarithms the bar has ticks of Plotly\'s own', (await page.ev(bar))[1:], [None, None])


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        files_of(folder)
        async with Browser() as browser:
            for part, run in (('tail', of_tail), ('density', of_density), ('powers', of_powers)):
                if part not in asked:
                    continue
                page = await browser.page('/rb.html', before=WITHIN)
                await page.ev('waitForH5Wasm().then(() => true)')
                await page.drop([f'{folder}/v.h5'])
                await page.until("document.querySelectorAll('#tree .tree-item.root-node').length === 1", 'the file open')
                await run(page)
                check('nothing on the console', page.logs, [])
                await page.close()
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
