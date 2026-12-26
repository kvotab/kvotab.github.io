#!/usr/bin/env python3
"""distributions.html in headless Chrome: defining distributions, fitting,
sampling and calculating with them. What was added later (undo, files and
links, marks, mixtures, correlations, the bootstrap and the rest) is in
test-aids.py; browser.py is what the two share.

Nine parts, each in a tab and a storage of its own, three at a time:

  define   The page loads with its two example distributions drawn and no
           script error; every (i) has a topic and no control sits inside a
           <summary>; a parameterisation converts without moving the
           distribution; a bad field is marked and explained; a change of
           family keeps the mean and SD; known values are solved and
           impossible ones refused, and follow the distribution after a detour
           through other numbers; truncation, at values and at percentiles
           (switching to values and back keeps the bounds); visibility,
           adding, duplicating and removing; the Statistics table says
           "undefined" and "∞" where it should.
  fit      A pasted sample is fitted and ranked, its best fit and an empirical
           distribution are added, and the diagnostics draw; the family
           choices are kept per kind, outdated results are dimmed and an
           answer for old data is dropped; a table and a Monte Carlo
           distribution are made, and a Monte Carlo draw stopped with the fits
           is drawn again; a hypergeometric with a million in its population
           draws at once.
  samples  The Calculate tab's numbers are right; the Sample tab draws every
           kind of distribution by itself, a seed brings back the same draws,
           Latin hypercube and Sobol means, the power-of-two note, draws in
           the chart, CSV and Excel files of them, Fit these, and a large
           sample that waits for Draw; a Monte Carlo sum by the Sobol
           sequence; the numbers under the chart with the draws' below them;
           the histograms' bins in the chart and in the Fit tab; the page
           comes back after a reload (the Fit tab's data with their name) and
           starts again on request; and a damaged stored state does not stop
           it (a sampling scheme it does not know is simple random).
  shift    The mean moves, the SD stays, a change of family keeps both, or
           starts from the family's defaults when it cannot have the mean; a
           count takes a whole number only; a geometric mean below the shift
           is refused at once, and a search the values send to ever more
           extreme members stops after two seconds, saying so.
  look     The dark theme reaches the charts; the full window; and a phone has
           no sideways scroll and no field that makes iOS zoom.
  room     Two distributions with names longer than most, on a narrow
           phone, a phone and a small window: nothing is wider than its place,
           the actions stand at the right end of their rows, the names leave
           room for the numbers beside them, and a chart shows as much of a
           name as it has room for.
  reach, reachside, reachphone
           Sixteen distributions, which the column has no room for, in an
           ordinary window, on a phone on its side and on an upright one:
           every field and button of every tab, menu and window can be
           brought into the window by a person's scrolling; the Tab key
           brings each that it goes to wholly in sight, there and back; and
           nothing is where another layout would not have it.

Start a server on the repository root and headless Chrome first, on ports
8851 and 9351 unless DS_HTTP_PORT and DS_CDP_PORT say otherwise (README.md
has the commands). With parts named, only those run. Exit status 0 when every
check passes. With DS_SHOTS=<folder> it saves screenshots as it goes.
"""
import json
import math
import re
import time

from browser import main, near

# Chrome's rule for a control inside a <summary>: the summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")

NORMAL01 = {'slot': 0, 'kind': 'family', 'family': 'normal', 'param': 'mu-sigma', 'values': {'mu-sigma': {'mu': '0', 'sigma': '1'}}}

# in the page: 400 draws of a gamma, k 3 and θ 2, by inverse transform from one stream
GAMMA_DRAWS = """
  const m = await import('./distributions/js/dist.js');
  const r = await import('./distributions/js/rng.js');
  const G = m.makeDistribution({family: 'gamma', params: {k: 3, theta: 2}});
  const rng = r.makeRng(11);
  return Array.from({length: 400}, () => { const u = rng(); return +G.at(u, 1 - u).toPrecision(8); }).join('\\n');"""

TEXT = "(document.getElementById('{}').textContent || '')"


async def define(p):
    # ---- the first visit -------------------------------------------------------------------
    await p.load()
    await p.shot('load')
    p.check('no script error at load', p.errors, [])
    p.check('two example distributions', await p.ev("document.querySelectorAll('#dsList .ds-item').length"), 2)
    p.check('the density chart draws both (a curve each)', await p.ev("document.getElementById('dsPlotTop').data.filter((t) => t.showlegend !== false && t.visible !== 'legendonly').length"), 2)
    p.check('the cumulative chart below draws too', await p.ev("!!document.getElementById('dsPlotBottom').data && !document.getElementById('dsPlotBottom').hidden"), True)
    a = await p.ev('KvotInfo.audit()')
    p.check('every (i) slot has a topic', a['noTopic'], [])
    p.check('every Read more has its Help heading', a['brokenMore'], [])
    p.check('no (i) inside a summary', a['inSummary'], [])
    p.check('no control inside a summary', await p.ev(NO_CONTROL_IN_SUMMARY), '')
    p.check('the example lognormal has median 10', near(await p.stat('median'), 10, 1e-12))

    # ---- a parameterisation converts without moving anything ----------------------------------
    await p.set('#dsParam', 'mean-sd')
    p.check('mean-sd shows the mean of GM 10, GSD 2', near(await p.value('[data-path="values.mean-sd.mean"]'), 10 * math.exp(math.log(2) ** 2 / 2), 1e-10))
    p.check('and the median is still 10', near(await p.stat('median'), 10, 1e-10))
    await p.set('#dsParam', 'gm-gsd')
    p.check('back to GM and GSD: 10', await p.value('[data-path="values.gm-gsd.gm"]'), '10')

    # ---- a bad field ----------------------------------------------------------------------------
    gsd = '[data-path="values.gm-gsd.gsd"]'
    await p.set(gsd, '0.5')
    p.check('a GSD below 1 is marked', await p.ev(f"document.querySelector('{gsd}').getAttribute('aria-invalid')"), 'true')
    p.check('and explained', await p.error(), 'Geometric SD must be greater than 1.')
    p.check('and the list shows it', await p.ev("document.querySelector('#dsList .ds-item.active').classList.contains('invalid')"))
    await p.set(gsd, '2')
    p.check('fixed again', await p.error(), '')

    # ---- a change of family keeps the mean and SD ------------------------------------------------
    m0 = await p.stat('mean')
    s0 = await p.stat('sd')
    await p.set('#dsFamily', 'weibull')
    p.check('the Weibull starts at the same mean', near(await p.stat('mean'), m0, 1e-8))
    p.check('and the same SD', near(await p.stat('sd'), s0, 1e-8))

    # ---- known values -------------------------------------------------------------------------------
    first, second = '[data-path="known.0.value"]', '[data-path="known.1.value"]'
    await p.set('#dsParam', 'known')
    p.check('known values start with the median and the 95th percentile', await p.ev("[...document.querySelectorAll('#dsKnown .ds-known-row select')].map((s) => s.value).join(',')"), 'median,q')
    await p.set(first, '4')
    await p.set(second, '20')
    p.check('solved: the median is 4', near(await p.stat('median'), 4, 1e-9))
    p.check('and the 95th percentile 20', near(await p.of('D.quantile(0.95)'), 20, 1e-9))
    await p.set(second, '3')
    p.check('a 95th percentile below the median is refused', 'No Weibull distribution has exactly these values.' in await p.error())
    await p.set(second, '20')
    await p.shot('known')
    # after a detour through other numbers the rows take the distribution as it is
    await p.set('#dsParam', 'shape-scale')
    await p.set('[data-path="values.shape-scale.k"]', '3')
    med = await p.stat('median')
    await p.set('#dsParam', 'known')
    p.check('back on known values after a change, the distribution has not moved', near(await p.stat('median'), med, 1e-9))
    p.check('and the rows show its median, not the 4 typed before', near(await p.value(first), med, 1e-9))
    p.check('with no error', await p.error(), '')

    # ---- truncation ----------------------------------------------------------------------------------
    lo, hi = '[data-path="trunc.lo"]', '[data-path="trunc.hi"]'

    async def by(what):
        await p.tick(f'input[name=dsTruncBy][value={what}]')

    await p.ev("document.getElementById('dsTruncBox').open = true")
    await p.set(lo, '2')
    await p.set(hi, '10')
    p.check('the truncation says how much it keeps', (await p.text('#dsTruncNote') or '').startswith('The bounds hold'))
    p.check('the truncated median is inside the bounds', 2 < (await p.stat('median') or 0) < 10)
    await p.set(lo, '')
    await p.set(hi, '')
    # bounds as percentiles: the quartiles of the distribution before truncation
    quart = await p.of('[D.quantile(0.25), D.quantile(0.5), D.quantile(0.75)]')
    await by('percentile')
    p.check('the bounds can be percentiles', await p.text('#dsTruncBox .ds-field span'), 'Lower percentile (%)')
    await p.set(lo, '25')
    await p.set(hi, '75')
    note = await p.text('#dsTruncNote') or ''
    p.check('the note gives the values the percentiles cut at', note.startswith('The bounds are ') and note.endswith('they hold 50 % of the distribution before truncation.'))
    p.check('cut at the quartiles, the median stays where it was', near(await p.stat('median'), quart[1], 1e-9))
    await by('value')
    p.check('switched to values, the bounds are the quartiles', near(await p.value(lo), quart[0], 1e-10) and near(await p.value(hi), quart[2], 1e-10))
    await by('percentile')
    p.check('and back to percentiles, 25 and 75', [await p.value(lo), await p.value(hi)], ['25', '75'])
    await p.set(lo, '75')
    p.check('a lower percentile above the upper one is refused', 'below the upper one' in await p.error())
    await p.set(lo, '')
    await p.set(hi, '')
    await by('value')

    # ---- visibility, adding, duplicating, removing ------------------------------------------------------
    await p.do('toggleVisible', 1)
    p.check('the dot hides B in the chart', await p.ev("document.getElementById('dsPlotTop').data.filter((t) => t.visible === 'legendonly').length"), 1)
    await p.do('toggleVisible', 1)
    await p.do('add')
    await p.do('duplicate')
    p.check('add and duplicate give C and D', await p.letters(), 'ABCD')
    await p.do('remove', 1)
    p.check('removing B leaves C and D as they were', await p.letters(), 'ACD')
    await p.do('add')
    p.check('the next one takes the free B', await p.text('#dsList .ds-item.active .ds-letter'), 'B')

    # ---- moments that do not exist ------------------------------------------------------------------------
    await p.set('#dsFamily', 'cauchy')
    await p.do('add')
    await p.set('#dsFamily', 'pareto')
    await p.set('[data-path="values.scale-shape.xm"]', '1')
    await p.set('[data-path="values.scale-shape.alpha"]', '3')
    await p.tab('stats')
    heads, *rows = await p.table('#dsStatsTable')
    row = {r[0]: r for r in rows}
    cauchy = next(i for i, h in enumerate(heads) if 'Cauchy' in h)
    pareto = next(i for i, h in enumerate(heads) if 'Pareto' in h)
    p.check('a Cauchy mean is undefined', row['Mean'][cauchy], 'undefined')
    p.check('a Pareto with α = 3 has an infinite skewness', row['Skewness'][pareto], '∞')
    p.check('and a finite variance', row['Variance'][pareto], '0.75')
    await p.shot('stats')


async def fit(p):
    await p.load()
    count = "document.querySelectorAll('#dsList .ds-item').length"
    results = "document.getElementById('dsFitResults')"
    state = TEXT.format('dsFitState')
    data = await p.js(GAMMA_DRAWS)

    # ---- fitting ------------------------------------------------------------------------------------------------
    await p.tab('fit')
    await p.set('#dsFitText', data)
    fits_shown = "document.querySelectorAll('#dsFitTable tbody tr').length"
    p.check('a pasted sample is fitted by itself, the ten best shown', [await p.ev(f"!{results}.hidden"), await p.ev(fits_shown)], [True, 10])
    p.check('400 values read', await p.text('#dsFitParse'), '400 values read.')
    p.check('the gamma ranks in the top five by AIC', 'Gamma (MLE)' in [r[2] for r in (await p.table('#dsFitTable'))[1:6]])
    p.check('standard errors are shown', '±' in (await p.table('#dsFitTable'))[1][3])
    await p.set('#dsFitCriterion', 'ks')
    p.check('ranking by K–S marks its column', await p.text('#dsFitTable th.sorted'), 'K–S D (p)')
    few = await p.table('#dsFitTable')
    await p.do('fitAllFits')
    await p.do('fitMeasures')
    whole = await p.table('#dsFitTable')
    p.check('all of them, and all the measures, when they are asked for', [len(few[0]), len(whole) > 25, whole[0][4:-2]], [len(whole[0]) - 5, True, ['Log L', 'AIC', 'AICc', 'BIC', 'Δ', 'Weight', 'K–S D (p)', 'A² (p)', 'W²']])
    p.check('  those that could not be fitted at the end, with the reason', all(r[-2].startswith('Not fitted: ') for r in whole[1:] if not r[1]) and whole[-1][1] == '')
    await p.do('fitAllFits')
    await p.do('fitMeasures')
    p.check('  and the ten best again', await p.table('#dsFitTable'), few)
    await p.tick('input[name=dsFitPlot][value=qq]')
    p.check('the Q–Q plot draws three fits and the diagonal', await p.ev("document.getElementById('dsFitPlot').data.length"), 4)
    n0 = await p.ev(count)
    await p.do('fitAddBest')
    p.check('the best fit is added', await p.ev(count), n0 + 1)
    p.check('with its data', await p.js('return ui.app.activeDist().data.length;'), 400)
    await p.ev("document.querySelector('[data-on-click=\"ds:fitEmpirical\"][data-method=\"kde\"]').click()")
    await p.settled()
    p.check('a kernel density of the data is added', (await p.desc()).startswith('n = 400'))
    await p.set('#dsEmpMethod', 'histogram')
    p.check('its method can change to a histogram', 'Bins' in (await p.text('#dsEditorFacts') or ''))
    await p.shot('fit')

    # a CSV of the fits, caught on its way out
    await p.do('fitCsv')
    p.check('the fits save as CSV', (await p.saved('distribution-fits.csv') or '').lstrip('﻿').startswith('"Rank","Family"'))

    # the families chosen are kept for each kind apart
    weibull = '#dsFitFamilies input[data-family="weibull"]'
    await p.tick(weibull, False)
    await p.tick('input[name=dsFitKind][value=discrete]')
    chosen = (await p.text('#dsFitFamiliesCount') or '').split(' of ')
    p.check('a continuous family left out leaves every discrete one chosen', len(chosen) == 2 and chosen[0] == chosen[1])
    await p.tick('input[name=dsFitKind][value=auto]')
    p.check('and the continuous choice is still there', await p.ev(f"document.querySelector('{weibull}').checked"), False)
    await p.tick(weibull)

    # results that no longer belong to the data are dimmed until the next fit replaces them
    await p.put('#dsFitText', data + '\n7.5')
    p.check('changed data dim the old results at once', await p.ev(f"{results}.classList.contains('stale') && {results}.inert && !{results}.hidden"))
    await p.settled()
    p.check('and the new fit replaces them', await p.ev(f"!{results}.classList.contains('stale') && !{results}.inert && /fits? in/.test({state})"))
    p.check('of 401 values', await p.text('#dsFitParse'), '401 values read.')
    # an answer for data that changed while it ran is dropped: changed the moment the fit has started
    started = await p.when('#dsFitState', '^Fitting', p.setting('#dsFitText', data), p.setting('#dsFitText', data + '\n9.25\n0.75') + ' return true;')
    await p.settled()
    ok = started and await p.ev(f"!{results}.hidden && !{results}.classList.contains('stale') && /fits? in/.test({state})")
    n1 = await p.ev(count)
    await p.do('fitAddBest')
    p.check('the fit on screen is of the data in the box (402 values)', ok and await p.js('return ui.app.activeDist().data.length;') == 402)
    await p.ev("document.querySelector('#dsList .ds-item.active .ds-remove').click()")
    await p.settled()
    p.check('(and that fit removed again)', await p.ev(count), n1)
    # too many to fit by themselves: the results go, and the page says how to fit them
    await p.set('#dsFitText', '\n'.join(str(1 + i % 97 + i / 1e5) for i in range(20001)))
    p.check('20,001 values: no results left from other data', await p.ev(f'{results}.hidden'))
    p.check('and the page says how to fit them', 'press Fit and rank' in await p.ev(state))
    await p.set('#dsFitText', '')
    p.check('no data: no results and no message', await p.ev(f"{results}.hidden && {state} === ''"))

    # ---- a table and a Monte Carlo distribution ---------------------------------------------------------------------
    await p.do('add')
    await p.set('#dsFamily', 'kind:table')
    await p.set('#dsTableText', '0 0\n1 0.5\n3 1')
    p.check('a cumulative table has the mean of its pieces', near(await p.stat('mean'), 1.25, 1e-12))
    await p.set('#dsTableText', '0 0\n1 0.7\n2 0.6\n3 1')
    p.check('a decreasing F is refused', await p.error(), 'F(x) must not decrease as x grows.')
    await p.set('#dsTableText', '0 0\n1 0.5\n3 1')
    await p.tab('calc')
    await p.set('#dsCalcMcExpr', 'A + 1')
    await p.do('mcAdd')
    p.check('a Monte Carlo distribution is drawn', (await p.desc()).startswith('n = 10,000'))
    a_mean = await p.stat('mean', 'A')
    p.check('A + 1 has the mean of A plus one', abs((await p.stat('mean') or 0) - (a_mean + 1)) < 0.05 * abs(a_mean + 1))
    await p.set('#dsMcExpr', 'A * B * Q')
    p.check('an unknown letter is refused', 'There is no distribution “Q”' in await p.error())
    await p.set('#dsMcExpr', 'A + 1')
    # a Monte Carlo draw stopped together with the fits is drawn again
    stopped = await p.when('#dsList .ds-item.active .ds-item-desc', 'drawing', p.setting('[data-path="mc.n"]', '400000'), 'ui.app.stopJobs(); return true;')
    await p.settled()
    p.check('a Monte Carlo draw stopped with the fits is drawn again', stopped and (await p.desc()).startswith('n = 400,000'))
    await p.set('[data-path="mc.n"]', '10000')

    # a hypergeometric with a million in its population: every curve at once
    await p.tab('chart')
    await p.do('add')
    await p.set('#dsFamily', 'hypergeometric')
    await p.set('#dsBottom', 'hazard')
    for key, v in (('N', '1000000'), ('K', '400000'), ('n', '200000')):
        await p.set(f'[data-path="values.N-K-n.{key}"]', v)
    long = "(document.getElementById('{}').data || []).some((t) => (t.x || []).length > 1000)"
    p.check('a hypergeometric with N = 10^6 draws its probabilities and hazard at once', await p.ev(f"{long.format('dsPlotBottom')} && {long.format('dsPlotTop')}"))
    p.check('its median is 80,000', near(await p.stat('median'), 80000, 1e-12))
    await p.set('#dsBottom', 'cdf')
    p.check('and its cumulative curve', await p.ev("(document.getElementById('dsPlotBottom').data || []).some((t) => (t.x || []).length > 1000 && t.line && t.line.shape === 'hv')"))


# one of every kind to sample: A normal, B with no mean, C with no skewness, D with data, E empirical, F a table,
# G a Monte Carlo of A, H a mixture of A and D
EVERY_KIND = {'v': 1, 'active': 'a', 'dists': [
    {**NORMAL01, 'id': 'a'},
    {'slot': 1, 'kind': 'family', 'family': 'cauchy'},
    {'slot': 2, 'kind': 'family', 'family': 'pareto', 'param': 'scale-shape', 'values': {'scale-shape': {'xm': '1', 'alpha': '3'}}},
    {'slot': 3, 'kind': 'family', 'family': 'gamma', 'data': [2.1, 3.4, 5.5, 1.2, 4.4, 2.9, 7.1, 3.3], 'dataLabel': 'eight values'},
    {'slot': 4, 'kind': 'empirical', 'emp': {'method': 'histogram'}, 'data': [2.1, 3.4, 5.5, 1.2, 4.4, 2.9, 7.1, 3.3, 3.8, 4.1]},
    {'slot': 5, 'kind': 'table', 'table': {'mode': 'cdf', 'text': '0 0\n1 0.5\n3 1'}},
    {'slot': 6, 'kind': 'mc', 'mc': {'expr': 'A + 1'}},
    {'slot': 7, 'kind': 'mix', 'mix': {'weights': {'A': '3', 'D': '1'}}},
]}


async def samples(p):
    await p.load(state=EVERY_KIND)
    table = "document.getElementById('dsSampleTable')"
    drawn = f"!/drawing|not drawn/.test({table}.innerText) && {table}.querySelectorAll('tbody tr').length > 5"

    # ---- the Calculate tab -----------------------------------------------------------------------------------------------
    await p.tab('calc')
    await p.set('#dsCalcX', '1.959963984540054')
    p.check('P(X ≤ 1.96) of N(0, 1) is 0.975', (await p.table('#dsCalcProbTable'))[1][1], '0.975')
    await p.set('#dsCalcT', '1')
    p.check('E[X | X > 1] of N(0, 1) is φ(1)/S(1)', near((await p.table('#dsCalcTailTable'))[1][2], 1.5251352761609809, 1e-5))
    await p.shot('calc')

    # ---- samples --------------------------------------------------------------------------------------------------------
    async def mean_of_a():
        return await p.ev(f"(() => {{ const c = {table}.tBodies[0].rows[1].cells[1]; return [parseFloat(c.firstChild.textContent), parseFloat(c.lastChild.textContent)]; }})()")

    async def draws_of_a():
        return await p.ev(f'{table}.tBodies[0].rows[0].cells[1].textContent')

    await p.tab('sample')
    p.check('the Sample tab draws every distribution by itself', await p.ev(drawn))
    p.check('a column for each distribution', await p.ev(f'{table}.tHead.rows[0].cells.length - 1'), 8)
    p.check('1,000 draws of A', await draws_of_a(), '1,000')
    first = "document.querySelector('#dsSamplePreview tbody tr').cells[1].textContent"
    f1 = await p.ev(first)
    await p.set('#dsSampleSeed', '2')
    f2 = await p.ev(first)
    await p.set('#dsSampleSeed', '1')
    p.check('another seed draws others, and the seed again the same draws', f2 != f1 and await p.ev(first) == f1)
    await p.set('#dsSampleScheme', 'lhs')
    m = await mean_of_a()
    p.check('a Latin hypercube of N(0, 1): mean within 0.002 of 0', abs(m[0]) < 0.002 and m[1] == 0)
    await p.set('#dsSampleScheme', 'sobol')
    p.check('a Sobol sample of 1,000 notes that a power of two is balanced', 'power of two' in (await p.text('#dsSampleNote') or ''))
    await p.set('#dsSampleN', '1024')
    p.check('and 1,024 draws need no note', await p.ev(f"document.getElementById('dsSampleNote').hidden && {drawn}") and await draws_of_a() == '1,024')
    p.check('a Sobol sample of N(0, 1): mean within 0.002 of 0', abs((await mean_of_a())[0]) < 0.002)
    p.check('the K–S row gives D and its p-value', bool(re.match(r'^[0-9.e−-]+ \([0-9.]+\)$', (await p.table('#dsSampleTable'))[-1][1])))
    await p.tick('#dsSampleShow')
    p.check('show in the chart ticks the chart\'s samples box', await p.ev("document.getElementById('dsShowSamples').checked"))
    await p.tab('chart')
    p.check('the chart draws the samples, dotted', await p.ev("document.getElementById('dsPlotTop').data.some((t) => t.name === 'sample' && t.line && t.line.dash === 'dot')"))
    p.check('and beside the cumulative curves', await p.ev("document.getElementById('dsPlotBottom').data.some((t) => t.name === 'sample')"))
    await p.tick('#dsShowSamples', False)
    p.check('the chart\'s box takes them away again', await p.ev("document.getElementById('dsPlotTop').data.some((t) => t.name === 'sample')"), False)
    await p.tab('sample')
    await p.do('sampleCsv')
    lines = (await p.saved('samples-sobol-n1024-seed1.csv') or '').lstrip('\ufeff').strip().split('\n')
    p.check('the draws save as CSV: the names, then 1,024 rows', len(lines) == 1025 and lines[0].startswith('"A: '))
    await p.do('sampleExcel')
    book = 'samples-sobol-n1024-seed1.xlsx'
    p.check('and as an Excel workbook: a header and 1,024 rows', await p.until(f"window.__saved.some((s) => s.name === '{book}')") and await p.ev(f"""(async () => {{
      const zip = await JSZip.loadAsync(window.__saved.find((s) => s.name === '{book}').blob);
      return ((await zip.file('xl/worksheets/sheet1.xml').async('string')).match(/<row /g) || []).length; }})()"""), 1025)
    await p.ev("(() => { const s = document.getElementById('dsSampleFitWhich'); s.value = s.options[0].value; })()")
    await p.do('sampleToFit')
    p.check('Fit these takes a sample to the Fit tab', [await p.ev("document.querySelector('.ds-tabs .active').dataset.tab"), (await p.text('#dsFitParse')).startswith('1,024 draws of A'), (await p.text('#dsFitParse')).endswith('): 1,024 values read.')], ['fit', True, True])
    await p.tab('sample')
    await p.do('sampleNone')
    await p.ev("document.querySelectorAll('#dsSampleWhich input')[0].click()")
    await p.ev("document.querySelectorAll('#dsSampleWhich input')[1].click()")
    await p.set('#dsSampleScheme', 'random')
    await p.set('#dsSampleN', '150000')
    p.check('300,000 draws wait for Draw', 'press Draw' in (await p.text('#dsSampleNote') or ''))
    await p.do('sampleDraw')
    p.check('and Draw takes them', await p.ev(drawn) and await draws_of_a() == '150,000')
    await p.shot('sample')
    await p.set('#dsSampleN', '1000')
    await p.do('sampleAll')

    # ---- a Monte Carlo sum by the Sobol sequence ------------------------------------------------------------------------
    # what the engine itself draws for A * 2 + 1 with seed 1, by Sobol and at random
    means = await p.js("""const mc = await import('./distributions/js/mc.js'); const spec = ui.app.derived(ui.items()[0].key).spec;
      const m = (scheme) => { const r = mc.runMonteCarlo({ A: spec }, 'A * 2 + 1', 10000, 1, scheme); return r.values.reduce((x, y) => x + y, 0) / r.values.length; };
      return [m('sobol'), m('random')];""")
    await p.tab('calc')
    await p.set('#dsCalcMcExpr', 'A * 2 + 1')
    await p.set('#dsCalcMcScheme', 'sobol')
    await p.do('mcAdd')
    p.check('a Monte Carlo expression drawn by the Sobol sequence', (await p.desc()).startswith('n = 10,000') and await p.value('#dsMcScheme') == 'sobol')
    got = await p.stat('mean')
    p.check('its draws are the Sobol draws, not random ones', near(got, means[0], 1e-12) and not near(got, means[1], 1e-6))

    # ---- the numbers under the chart, with the draws' -------------------------------------------------------------------
    await p.tab('chart')
    below = "document.getElementById('dsBelowTable')"
    shown = await p.js('return ui.items().filter((it) => it.visible && it.D).length;')
    p.check('under the chart, a row for each distribution it shows', [shown, await p.ev(f'{below}.tBodies[0].rows.length')], [9, 9])
    p.check('the selected one in bold', await p.text('#dsBelowTable tr.active th'), await p.js('return ui.app.fullName(ui.app.activeDist());'))
    await p.tick('#dsShowSamples')
    rows = await p.ev(f"[...{below}.tBodies[0].rows].map((r) => r.classList.contains('ds-below-draws'))")
    p.check('with samples shown, a row for each one\'s draws, below its own', rows, [False, True] * 9)
    p.check('which says how many and how', bool(re.match(r'^its 1,000 draws \(', await p.text('#dsBelowTable tr.ds-below-draws th') or '')))

    # ---- the histograms' bins ------------------------------------------------------------------------------------------------
    filled = "document.getElementById('dsPlotTop').data.filter((t) => t.name === 'sample' && t.fill === 'tozeroy')"
    await p.set('#dsBins', 'count')
    await p.set('#dsBinsValue', '10')
    p.check('ten bins: each histogram a stepped line of 22 points', await p.ev(f'{filled}.length > 5 && {filled}.every((t) => t.x.length === 22)'))
    await p.set('#dsBins', 'width')
    await p.set('#dsBinsValue', '2')
    p.check('a width of 2: the edges at its multiples', await p.ev(f'{filled}.length > 5 && {filled}.every((t) => Math.abs(t.x[0] / 2 - Math.round(t.x[0] / 2)) < 1e-9)'))
    await p.set('#dsBins', 'fd')
    await p.tick('#dsShowSamples', False)
    await p.tab('fit')
    await p.tick('input[name=dsFitPlot][value=pdf]')
    await p.set('#dsFitBins', 'count')
    await p.set('#dsFitBinsValue', '8')
    p.check('the Fit tab\'s histogram has bins of its own: eight, 18 points', await p.ev("(document.getElementById('dsFitPlot').data.find((t) => t.name === 'data' && t.fill === 'tozeroy') || {x: []}).x.length"), 18)
    await p.set('#dsFitBins', 'fd')

    # ---- a reload, and starting again -------------------------------------------------------------------------------------
    names = await p.names()
    label = await p.js('return ui.app.state.fit.fileLabel;')
    await p.load()
    p.check('a reload brings the distributions back', [len(names.split(' | ')), await p.names()], [9, names])
    p.check('and the name of the Fit tab\'s data (the draws handed to it)', bool(label) and await p.js('return ui.app.state.fit.fileLabel;') == label)
    p.check('no script error after the reload', p.errors, [])
    await p.tab('help')
    await p.ev("document.querySelector('#pane-help [data-on-click=\"ds:reset\"]').click()")
    await p.settled()
    p.check('start again leaves the two examples', await p.letters(), 'AB')
    p.check('the Help lists every family', await p.ev("document.querySelectorAll('#dsHelpFamilies .ds-fam').length"), 38)

    # a damaged stored state is repaired, not left to stop the page
    before = len(p.errors)
    await p.load(state={
        'v': 1, 'active': 99, 'tab': 'nope', 'sideWidth': 'wide', 'chart': 'x',
        'stats': {'digits': 1e9, 'percentiles': {}},
        'fit': {'families': ['gamma'], 'kind': 42, 'text': 5, 'column': -3, 'plot': {}, 'mle': 'yes'},
        'calc': {'x': {}, 'cover': 95, 'shade': 'no', 'cx': 4, 'mcScheme': 'bogus'},
        'sample': {'n': {}, 'scheme': 'bogus', 'seed': [], 'skip': 'x'},
        'dists': [
            {'slot': 0, 'id': 7, 'kind': 'family', 'family': 'nonexistent', 'values': 5, 'known': 'abc', 'trunc': 7, 'name': {}, 'mc': [], 'emp': None, 'data': 'x'},
            {'slot': 1, 'kind': 'mc', 'mc': {'expr': {'a': 1}, 'n': [], 'seed': None, 'scheme': 'nope'}},
            {'slot': 1, 'kind': 'family', 'family': 'gamma'},
            'not a distribution',
        ]})
    p.check('a damaged stored state does not stop the page', p.errors[before:], [])
    p.check('its two distributions with a place are repaired', await p.letters(), 'AB')
    p.check('the unknown family is a normal', 'Normal' in (await p.text('#dsList .ds-item .ds-item-name') or ''))
    p.check('the settings are their defaults', [await p.value('#dsDigits'), await p.value('#dsCalcX'), await p.value('#dsTop')], ['5', '', 'pdf'])
    p.check('a scheme unknown to the page is simple random, in the Sample tab, the calculator and a Monte Carlo distribution',
            await p.js("const s = ui.app.state; return [s.sample.scheme, s.calc.mcScheme, s.dists.find((d) => d.kind === 'mc').mc.scheme, document.getElementById('dsSampleScheme').value, document.getElementById('dsCalcMcScheme').value];"),
            ['random'] * 5)
    p.check('and the chart draws', await p.ev("!!document.getElementById('dsPlotTop').data"))


async def shift(p):
    await p.load(state={'v': 1, 'dists': [NORMAL01, {'slot': 1, 'kind': 'family', 'family': 'gamma'}]})
    moved = '[data-path="shift"]'

    async def shifted(by):
        await p.ev("document.getElementById('dsShiftBox').open = true")
        await p.set(moved, by)

    async def another(family):
        await p.do('add')
        await p.set('#dsFamily', family)

    async def gone():
        await p.ev("document.querySelector('#dsList .ds-item.active .ds-remove').click()")
        await p.settled()

    m0 = await p.stat('mean')
    s0 = await p.stat('sd')
    await shifted('5')
    p.check('a shift of 5 moves the mean by 5', near(await p.stat('mean'), m0 + 5, 1e-12))
    p.check('and leaves the SD as it was', near(await p.stat('sd'), s0, 1e-12))
    p.check('the list says it is shifted', 'shifted by 5' in await p.desc())
    # a family that can have the mean (0 before the shift) and the SD: a gamma cannot, and starts from its
    # defaults (below)
    await p.set('#dsFamily', 'logistic')
    p.check('a change of family keeps the shift, the mean and the SD', await p.value(moved) == '5' and near(await p.stat('mean'), m0 + 5, 1e-8) and near(await p.stat('sd'), s0, 1e-8))
    await p.tab('stats')
    p.check('the Statistics tab has a row for the shift', [r[1] for r in await p.table('#dsStatsTable') if r[0] == 'Shift'], ['5'])
    await p.tab('chart')
    await another('poisson')
    await shifted('0.5')
    p.check('a count refuses a shift that is not whole', 'whole number' in await p.error())
    await shifted('-1')
    got = await p.of('[D.support[0], D.params.lambda, D.stats().mean]')
    p.check('and takes a whole one: Poisson(λ) − 1 starts at −1, its mean λ − 1', await p.error() == '' and got[0] == -1 and near(got[2], got[1] - 1, 1e-12))
    await gone()
    # a family that cannot have the mean (0 before the shift) starts from its defaults, the shift kept: the gamma
    # with the mean and SD was a spike at the shift. The new distribution is made N(0, 1) here, as what Add makes
    # depends on what the page holds
    await another('normal')
    await p.set('[data-path="values.mu-sigma.mu"]', '0')
    await p.set('[data-path="values.mu-sigma.sigma"]', '1')
    await shifted('5')
    await p.set('#dsFamily', 'gamma')
    p.check('a family that cannot have the mean starts from its defaults, the shift kept', [await p.of('[D.params.k, D.params.theta, D.stats().mean]'), await p.value(moved)], [[2, 1, 7], '5'])
    await gone()

    # known values of a shifted family: a GM below the shift is refused at once, as no member lies there; a GM just
    # above it is reached by members ever more extreme, a search of 20 seconds that ends past the largest double,
    # which stops after two and says so
    async def known_gm_gsd(family, gsd):
        await another(family)
        await shifted('1.5')
        await p.set('#dsParam', 'known')
        await p.set('[data-path="known.0.prop"]', 'gm')
        await p.set('[data-path="known.1.prop"]', 'gsd')
        await p.set('[data-path="known.1.value"]', gsd)

    # how long the page itself takes, from the number typed to its answer (the browser may be busy with other parts)
    async def answer(gm):
        took = await p.js(f"""const t0 = performance.now(); const e = document.querySelector('[data-path="known.0.value"]');
          e.value = '{gm}'; e.dispatchEvent(new Event('input', {{ bubbles: true }})); ui.app.refresh(); return performance.now() - t0;""")
        await p.settled()
        return took

    await known_gm_gsd('invgamma', '2')
    took = await answer('0.8')
    p.check('a GM below the shift is refused at once, saying why', await p.error(), 'The geometric mean must be above 1.5: every inverse gamma distribution lies above 0, and the shift moves it by 1.5.')
    p.check('  with no search', took < 1500)
    await gone()
    await known_gm_gsd('gamma', '2.2')
    took = await answer('1.501')
    p.check('a search the values send to extreme members stops after two seconds and says so, with the nearest member',
            (await p.error()).startswith('No gamma distribution with these values was found within 2 seconds. The nearest'))
    p.check('in seconds, not the 20 the whole search takes', took < 10000)


async def look(p):
    # ---- the dark theme reaches the charts ---------------------------------------------------------------------------------
    await p.load(theme='dark')
    p.check('the chart is drawn on the dark background', await p.ev("document.getElementById('dsPlotTop').layout.paper_bgcolor"),
            await p.ev("getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim()"))
    p.check('in the dark steps of the palette', await p.ev("document.getElementById('dsPlotTop').data.find((t) => t.showlegend !== false).line.color"), '#3987e5')
    await p.shot('dark')

    # ---- the full window -----------------------------------------------------------------------------------------------------
    # The four corners at the right end of the tabs: the page without the site's header and footer, the kvot mark at the
    # tabs' left going home and the light/dark switch beside the button; kept in kvot.distributions.full, and put on by the
    # page's head before the first paint.
    full = """(() => { const b = document.getElementById('dsFull'), c = document.querySelector('.content').getBoundingClientRect(),
      shown = (q) => getComputedStyle(document.querySelector(q)).display !== 'none';
      return { on: document.documentElement.classList.contains('ds-full'),
        header: getComputedStyle(document.querySelector('body > header')).display, footer: getComputedStyle(document.querySelector('body > footer')).display,
        mark: shown('.ds-tabbar .ds-homelink'), theme: shown('.ds-tabbar .theme-toggle'),
        corners: [...b.querySelectorAll('path')].map((q) => getComputedStyle(q).display), pressed: b.getAttribute('aria-pressed'),
        key: localStorage.getItem('kvot.distributions.full'), top: Math.round(c.top), fills: Math.round(c.bottom) === innerHeight,
        inTablist: !!document.querySelector('.ds-tabs #dsFull, .ds-tabs .theme-toggle, .ds-tabs .ds-homelink') }; })()"""
    await p.load()
    s = await p.ev(full)
    p.check('the page starts with the site\'s header and footer, the mark and the switch hidden',
            (s['on'], s['header'], s['footer'], s['mark'], s['theme'], s['corners'], s['pressed']), (False, 'grid', 'block', False, False, ['inline', 'none'], 'false'))
    p.check('  the buttons are outside the tablist, which holds only the tabs', s['inTablist'], False)
    await p.do('full')
    s = await p.ev(full)
    p.check('the four corners make the full window: no header or footer, the page from the top of the window to its foot',
            (s['on'], s['header'], s['footer'], s['top'], s['fills'], s['pressed'], s['key']), (True, 'none', 'none', 0, True, 'true', '1'))
    p.check('  the kvot mark at the left of the tabs, the light/dark switch beside the button, which points in',
            (s['mark'], s['theme'], s['corners']), (True, True, ['none', 'inline']))
    p.check('  the mark goes home', await p.ev("document.querySelector('.ds-tabbar .ds-homelink').getAttribute('href')"), './index.html')
    await p.press('.ds-tabbar .theme-toggle')
    p.check('  the switch switches light and dark', await p.ev("document.documentElement.getAttribute('data-theme')"), 'dark')
    await p.press('.ds-tabbar .theme-toggle')
    # the next visit, in the full window before the page's script runs (the parser runs a microtask checkpoint before it
    # inserts a script, so this record is made while ui.js has not run: the button is not marked pressed yet)
    await p.load(source="""new MutationObserver((records, observer) => {
      if (window.dsEarly || !document.querySelector('script[type=module][src*="distributions/js/ui.js"]')) return;
      const h = document.querySelector('body > header'), b = document.getElementById('dsFull');
      window.dsEarly = { full: document.documentElement.classList.contains('ds-full'), header: h ? getComputedStyle(h).display : null,
        top: Math.round(document.querySelector('.content').getBoundingClientRect().top),
        corners: [...b.querySelectorAll('path')].map((q) => getComputedStyle(q).display), pressed: b.getAttribute('aria-pressed') };
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });""")
    p.check('the next visit is in the full window before the page\'s script runs: no header while it loads',
            await p.ev('window.dsEarly || null'), {'full': True, 'header': 'none', 'top': 0, 'corners': ['none', 'inline'], 'pressed': 'false'})
    p.check('  and once it has run, its button is pressed', (await p.ev(full))['pressed'], 'true')
    await p.size(390, 664, mobile=True)
    p.check('phone, full window: the mark at the left of the bar, the buttons at its right, the tabs between, nothing sideways',
            await p.ev("""(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), end = r('.ds-tabend'),
              mark = r('.ds-homelink'), tabs = r('.ds-tabs');
              return [Math.round(end.right) <= innerWidth, mark.right <= tabs.left + 0.5, end.left >= tabs.right - 0.5,
                document.documentElement.scrollWidth <= innerWidth + 1]; })()"""), [True, True, True, True])
    await p.size(1440, 900)
    await p.do('full')
    s = await p.ev(full)
    p.check('the button again: the header and footer are back, and remembered so', (s['on'], s['header'], s['footer'], s['key']), (False, 'grid', 'block', '0'))

    # ---- a phone ------------------------------------------------------------------------------------------------------------
    await p.size(390, 664, mobile=True)
    await p.load()
    sideways = 'document.documentElement.scrollWidth > document.documentElement.clientWidth'

    # iOS zooms into a text field or a select under 16px, not into a box or a radio button: whether there are any to
    # look at, and those that are too small, the ones not shown just now (the bins, the schemes) among them
    async def small(inside):
        return await p.ev(f"""(() => {{ const all = [...document.querySelectorAll('{inside} :is(input:not([type=checkbox], [type=radio], [type=file]), select, textarea)')];
          return [all.length > 3, all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.dataset.path || e.name).join(', ')]; }})()""")

    for name, words in (('chart', 'the chart'), ('dists', 'the distributions'), ('sample', 'the samples'), ('fit', 'the fits'), ('calc', 'the calculations')):
        await p.tab(name)
        p.check(f'phone, {words}: no sideways scroll', await p.ev(sideways), False)
        p.check('  and no field under 16px (iOS zoom)', await small('#dsEditor' if name == 'dists' else f'#pane-{name}'), [True, ''])
    await p.shot('phone')


# ---- little room ---------------------------------------------------------------------------------------------------------
async def room(p):
    name = 'Concentration of dissolved organic carbon in the deepest boreholes in the '  # longer still than one can be typed
    dists = [{**NORMAL01, 'id': i, 'slot': k, 'name': name + season} for k, (i, season) in enumerate((('A', 'summer'), ('B', 'winter')))]
    named = [f'{d["id"]}: {d["name"]}' for d in dists]
    # what is wider than its place: the page, and what is open in it
    wider = "[document.querySelector('.content'), ...document.querySelectorAll('.ds-pane:not([hidden])')].map((e) => Math.max(0, e.scrollWidth - e.clientWidth))"
    # the rows whose actions are not at their right end
    adrift = """[...document.querySelectorAll('.ds-end')].filter((e) => e.getClientRects().length && Math.abs(e.parentElement.getBoundingClientRect().right
      - parseFloat(getComputedStyle(e.parentElement).paddingRight) - e.getBoundingClientRect().right) > 1).map((e) => e.textContent.trim())"""
    # what part of its table's room the column with the names takes: it stays in place, and the numbers scroll beside it
    taken = """Math.max(0, ...[...document.querySelectorAll('.ds-table-wrap')].filter((w) => w.getClientRects().length && w.querySelector('tbody .ds-named'))
      .map((w) => w.querySelector('tbody .ds-named').closest('th').getBoundingClientRect().width / w.clientWidth))"""
    inside = "(sel) => { const c = document.getElementById('dsPlotTop').getBoundingClientRect(); return [...document.querySelectorAll('#dsPlotTop ' + sel)].map((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= c.left - 1 && r.right <= c.right + 1; }); }"
    for width, height, mobile in ((320, 568, True), (390, 844, True), (1100, 760, False)):
        await p.size(width, height, mobile)
        await p.load(state={'v': 1, 'active': 'A', 'about': {'title': name + 'whole year'}, 'dists': dists})
        got = {}
        for tab in (['dists'] if mobile else []) + ['chart', 'stats', 'sample', 'fit', 'calc']:
            await p.tab(tab)
            if tab == 'fit':
                await p.do('fitExample')
                await p.until("!!document.querySelector('#dsFitTable tbody tr')")
                await p.settled()
            got[tab] = [sum(await p.ev(wider)), await p.ev(adrift), await p.ev(taken) < 0.65]
        p.check(f'{width} wide, long names: nothing is wider than its place, the actions stand at the right end, the names leave room for the numbers', got, {tab: [0, [], True] for tab in got})
        heads = await p.ev("[...document.querySelectorAll('#dsStatsTable thead th')].map((e) => e.textContent)")
        p.check('  a table has them in full', heads, ['Statistic', *named])

        if mobile:
            # the tables of fits drawn sideways, to the last column
            stays = """(() => { const t = document.getElementById('%s'); const w = t.closest('.ds-table-wrap'); t.querySelector('tbody th').scrollIntoView({ block: 'center' }); w.scrollLeft = 1e4;
              const all = w.getBoundingClientRect(); const name = t.querySelector('tbody th'); const n = name.getBoundingClientRect(); const add = t.querySelector('tbody td:last-child').getBoundingClientRect();
              return [w.scrollLeft > 50, Math.abs(n.left - all.left) < 2, name.contains(document.elementFromPoint(n.left + 8, n.top + n.height / 2)), Math.abs(add.right - all.right) < 2]; })()"""
            await p.tab('fit')
            got = [await p.ev(stays % 'dsFitTable')]
            await p.ev("document.querySelector('input[name=dsFitFrom][value=percentiles]').click()")
            await p.do('pointsExample')
            await p.until("!!document.querySelector('#dsPointsTable tbody tr')")
            await p.settled()
            got.append(await p.ev(stays % 'dsPointsTable'))
            p.check('  the names of the fits stay when their tables are drawn sideways, and so does Add', got, [[True] * 4] * 2)

        await p.tab('chart')
        texts = await p.ev("[...document.querySelectorAll('#dsPlotTop .legendtext')].map((e) => e.textContent)")
        p.check('  a chart too, or as much of them as it has room for', [all(n.startswith(t[:-1]) and t.endswith('…') and len(t) > 25 for t, n in zip(texts, named)) if mobile else texts == named, await p.ev(f'({inside})(".legendtext")')], [True, [True, True]])
        x, y = await p.ev("(() => { const r = document.querySelector('#dsPlotTop .nsewdrag').getBoundingClientRect(); return [r.left + r.width * 0.4, r.top + r.height * 0.6]; })()")
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        there = await p.until("document.querySelectorAll('#dsPlotTop .hoverlayer .legendtext').length > 1", 10)
        p.check('  and so has the box under the pointer, which is all in the chart', [there, await p.ev(f'({inside})(".hoverlayer .bg")')], [True, [True]])


# ---- 7. everything within reach -------------------------------------------------------------
def reach(width, height, mobile):
    async def part(p):
        dists = [{**NORMAL01, 'id': letter, 'slot': k} for k, letter in enumerate('ABCDEFGHIJKLMNOP')]
        await p.size(width, height, mobile)
        await p.load(state={'v': 1, 'active': 'A', 'about': {'title': 'Sixteen', 'text': 'Of all there can be'}, 'dists': dists})
        got = {}
        stops = {}
        moves = {}
        for tab in (['dists'] if width < 760 else []) + ['chart', 'stats', 'sample', 'fit', 'calc', 'help', 'stats', 'calc']:
            await p.tab(tab)
            if tab == 'fit':
                await p.do('fitExample')
                await p.until("!!document.querySelector('#dsFitTable tbody tr')")
                await p.settled()
            moves[tab] = moves.get(tab) or [v for v in [await p.late()] if v != [True, []]]
            if tab in got:      # a second time only for that: what is made anew then is of the size that it had
                continue
            got[tab] = await p.beyond()
            stops[tab] = await p.stops()
            for menu in await p.ev("[...document.querySelectorAll('[popovertarget]')].filter((b) => b.getClientRects().length && !b.disabled).map((b) => b.getAttribute('popovertarget'))"):
                if menu not in got:
                    await p.press(f'[popovertarget={menu}]')
                    got[menu] = await p.beyond() if await p.until(f"document.getElementById('{menu}').matches(':popover-open')", 10) else 'does not open'
                    await p.ev(f"document.getElementById('{menu}').hidePopover()")
        for action, window in (('about', 'dsAbout'), ('examples', 'dsExamples'), ('code', 'dsCode'), ('report', 'dsReport'), ('pick', 'dsPicker')):
            await p.do(action)
            got[window] = await p.beyond() if await p.until(f"document.getElementById('{window}').open", 10) else 'does not open'
            stops[window] = await p.stops()
            await p.ev(f"document.getElementById('{window}').close()")
        p.check(f'{width} × {height}, sixteen distributions: everything there is to press or fill in can be scrolled to by hand', {k: v for k, v in got.items() if v}, {})
        p.check('  in six tabs, six menus and five windows', len(got), 18 if width < 760 else 17)
        p.check('  what the keyboard comes to is wholly in sight, there and back', {k: v[1] if isinstance(v, list) else v for k, v in stops.items() if not isinstance(v, list) or v[1]}, {})
        p.check('  in the same tabs and windows, at hundreds of stops', [len(stops), sum(v[0] for v in stops.values() if isinstance(v, list)) > 500], [12 if width < 760 else 11, True])
        p.check('  and another layout moves nothing', {k: v for k, v in moves.items() if v}, {})
        if width > 1000:
            await p.tab('fit')
            of_two = "const to = [...document.querySelectorAll('#dsFitTable th.sortable')].pop(), end = document.querySelector('#dsFitTable tbody td:last-child')"
            behind = await p.ev(f"(() => {{ {of_two}; to.closest('.ds-table-wrap').scrollLeft = 0; to.previousElementSibling.focus(); return to.getBoundingClientRect().right > end.getBoundingClientRect().left + 20; }})()")
            await p.key('Tab')
            p.check('  a real Tab key too brings out a heading that is half behind the last column', [behind, await p.until(f"(() => {{ {of_two}; return to === document.activeElement && to.getBoundingClientRect().right <= end.getBoundingClientRect().left + 1; }})()", 10)], [True, True])
    return part


if __name__ == '__main__':
    main([('define', define), ('fit', fit), ('samples', samples), ('shift', shift), ('look', look), ('room', room),
          ('reach', reach(1280, 720, False)), ('reachside', reach(844, 390, True)), ('reachphone', reach(390, 844, True))])
