/* ==========================================================================
   logn.html: WHAT EACH PART OF THE PAGE IS  (for resources/js/kvot-info.js)

   The text of the panel an (i) opens: what a control is, what its choices
   do, when to change it and where it goes wrong.

   The page hands in itself (`page`, logn-ui.js), so a topic that depends on
   what is chosen is worked out when its panel is drawn, and a list of
   choices marks the one in force. The limits and the formulas are those the
   page computes with; logn/tests/test-info.mjs works out the numbers given
   here again.
   ========================================================================== */
(function (root) {
  'use strict';

  const EQ = 'Equations & formulas';
  const more = (id) => ({ label: EQ, id });
  const onOff = (on) => (on ? 'on' : 'off');

  /**
   * The topics, keyed as the slots in logn.html are.
   *
   * @param {Object} page  what logn-ui.js hands its parts
   * @returns {Object<string, Object|function(): Object>}
   */
  function lognInfoTopics(page) {
    const { settings } = page, P = root.LognParts, M = root.LognModel;
    /* A percentile as typed, for a list of facts. */
    const typed = (text) => String(text).trim() || 'empty';

    return {
      /* ---- the distributions and the metrics ------------------------------ */
      'set:dists': () => {
        const hidden = page.dists.filter((dist) => !dist.visible).map(page.name);
        return {
          kicker: 'Page', title: 'Distributions',
          lead: `The page holds up to ${page.limit} lognormal distributions, lettered A to H, each in a colour of its own. The fields and the Computed results are those of the selected one; the chart draws all of them and the Comparison lists them side by side.`,
          facts: [
            ['On the page', `${page.dists.length} of ${page.limit}`],
            ['Selected', page.name(page.active())],
            ['Hidden in the chart', hidden.length ? P.prose(hidden) : 'none'],
          ],
          sections: [{
            heading: 'On each tab',
            list: [
              '**The name** selects the distribution. The selected one’s name is a field: type to rename it, up to 24 characters. Left empty, it goes by its letter.',
              '**The coloured dot** hides the distribution in the chart, or shows it again. One always stays drawn.',
              '**×** removes it. The message at the foot of the window has an Undo.',
              'A red outline means that no lognormal fits what is typed.',
            ],
          }, {
            heading: '+ add',
            text: 'A new distribution starts as a copy of the selected one, so that its curve starts on top of the one it is to be compared with.',
          }, {
            heading: 'Copy link',
            text: [
              'Puts an address on the clipboard that opens the page as it is now: the distributions, what is typed for them, the unit, and the settings of the results and the chart. The pasted table is not in it.',
              'It can be read and changed by hand: `logn.html#A=gm:3,gsd:2,name:Kd&B=mean:5,sd:2&unit=mg/L`. A percentile is `p95:12`, an interval `min:1,max:9,p:90`, an error factor `ef:3`.',
              'What stands after the # is never sent to a server. Data are in the link, value by value: give it only to those who may see them.',
            ],
          }, {
            heading: 'On paper',
            text: 'The browser’s own **Print**, or its Save as PDF, gives what is typed for the selected distribution, its results, the chart, the Comparison and the other sections that are open. At the top stands the address that opens the page like that again.',
          }, {
            heading: 'Kept in this browser',
            text: 'What is on the page is there again at the next visit, in this browser only. A data set of more than about a hundred thousand values is more than the browser keeps: the next visit has the lognormal fitted to it instead, and a line says so. When a link is opened, what was there before is put aside, and a line under the tabs brings it back: the last five pages are kept like that, one after the other. **Start again** clears the distributions, the settings and the pasted table, which can be undone until the next change; the program chosen and the sections that are open stay.',
          }],
        };
      },

      'set:metrics': () => {
        const { metrics } = page.active(), pair = metrics.length === 1 && metrics[0] === 'percentile';
        return {
          kicker: 'Input', title: 'Metrics',
          lead: 'A lognormal distribution has two parameters, so two numbers fix it. Choose the two you have and type them in; everything else is worked out from them.',
          facts: [['Chosen', pair ? 'two percentiles' : metrics.length ? P.prose(metrics.map((id) => P.METRICS[id].pill)) : 'none']],
          sections: [{
            heading: 'How the choice works',
            list: [
              'A third metric takes the place of one of the two: of the one that says the same thing (gm for μ, gsd for σ), and otherwise of the one chosen first. The two clicked last are always the two chosen. A line under the fields says what was changed.',
              'The new field starts at the value the distribution already has, so that changing how it is given moves nothing.',
              'A click on a chosen metric takes it out.',
              '**two percentiles**, **min/max**, **data** and **product** each give a distribution by themselves.',
            ],
          }, {
            heading: 'What goes together',
            text: 'Everything but two metrics that say the same thing: μ with gm, and any two of σ, gsd, CV and the error factor.',
          }, {
            heading: 'Typing numbers',
            list: [
              '`0.35`, `0,35`, `3.5e-4`, `3.5×10⁻⁴`, `12 500` and `12,500.5` are all read. One comma alone is a decimal mark: `1,234` is a little over one. Where the page reads something other than what a program would, the line under the field says what it was read as.',
              'The up and down arrow keys move the last digit typed, and with Shift ten times as far.',
            ],
          }],
        };
      },

      /* ---- one metric panel each ------------------------------------------ */
      'metric:mu': {
        kicker: 'Metric', title: 'μ, the mean of ln x',
        lead: 'The mean of the natural logarithm of the variable. e^μ is the median and the geometric mean.',
        facts: [['Range', 'any number']],
        sections: [{
          text: 'μ goes with the unit of x: the same distribution in g instead of mg has a μ smaller by ln 1000 = 6.91. Adding Δ to μ multiplies the median, the mean, the mode, the sd and every percentile by e^Δ, and leaves σ, gsd, CV and the error factor as they were.',
        }, {
          text: 'Logarithms to base 10 are another scale: a mean of log₁₀ x is multiplied by ln 10 = 2.3026 to give μ, and so is its standard deviation to give σ.',
        }, {
          heading: 'With a second metric',
          list: [
            'The mean must not be below e^μ, nor the mode above it.',
            'The value of a percentile above 50 must not be below e^μ, and that of one below 50 not above it. P50 is the median itself and says nothing of the spread.',
            '**sd**: σ² = ln((1 + √(1 + 4 sd²/e^(2μ)))/2).',
          ],
        }],
        more: more('eq-logspace'),
      },

      'metric:mean': {
        kicker: 'Metric', title: 'Mean',
        lead: 'The arithmetic mean, e^(μ + σ²/2). It is above the median by the factor e^(σ²/2): 1.13 at σ = 0.5, 1.65 at σ = 1, 7.39 at σ = 2.',
        facts: [['Range', 'above 0'], ['Unit', 'that of x']],
        sections: [{
          heading: 'With a second metric',
          list: [
            '**sd**: σ² = ln(1 + sd²/mean²) and μ = ln mean − σ²/2.',
            '**μ** or **gm**: σ = √(2(ln mean − μ)). The mean must not be below the median, e^μ.',
            '**mode**: σ² = ⅔ ln(mean/mode). The mean must not be below the mode.',
            '**σ**, **gsd**, **CV** or **error factor**: μ = ln mean − σ²/2.',
            '**percentile**: σ²/2 − zσ + ln(x/mean) = 0, with z = Φ⁻¹(p/100).',
          ],
        }, {
          heading: 'A mean and a high percentile',
          text: [
            'A mean and a value above it at a percentile above 50 fit two lognormals: a narrow one, with the value out in its tail, and a very wide one, whose own tail has pulled the mean up. A mean of 5 with P95 = 12 gives σ = 0.668 or σ = 2.62. The page shows the narrower one, says so under the fields, and has a button for the other.',
            'Beyond mean · e^(z²/2), 3.87 times the mean for P95, no lognormal fits.',
          ],
        }],
        more: more('eq-central'),
      },

      'metric:GM': {
        kicker: 'Metric', title: 'Geometric mean, gm',
        lead: 'e^μ, which for a lognormal is also the median: half of the distribution lies below it. Entering gm is entering μ = ln gm.',
        facts: [['Range', 'above 0'], ['Unit', 'that of x']],
        sections: [{
          heading: 'With a second metric',
          text: 'What holds for μ: the mean must not be below gm, nor the mode above it; a percentile above 50 must not have a value below gm, nor one below 50 a value above it.',
        }],
        more: more('eq-central'),
      },

      'metric:mode': {
        kicker: 'Metric', title: 'Mode',
        lead: 'The most probable value, where the density of x peaks: e^(μ − σ²). It lies below the median by the factor e^(−σ²).',
        facts: [['Range', 'above 0'], ['Unit', 'that of x']],
        sections: [{
          heading: 'With a second metric',
          list: [
            '**μ** or **gm**: σ = √(μ − ln mode). The mode must not be above e^μ.',
            '**mean**: σ² = ⅔ ln(mean/mode). The mode must not be above the mean.',
            '**σ**, **gsd**, **CV** or **error factor**: μ = ln mode + σ².',
            '**sd**: no formula gives σ, so it is found by iteration; there is always one.',
            '**percentile**: σ² + zσ − ln(x/mode) = 0, with z = Φ⁻¹(p/100). A value below the mode at a percentile below 50 fits two lognormals: the page shows the narrower and has a button for the other. Under mode · e^(−z²/4), 0.51 times the mode for P5, none fits.',
          ],
        }, {
          text: 'On a logarithmic x-axis the curve peaks at the median and not at the mode: what is drawn there is the density of log₁₀ x.',
        }],
        more: more('eq-central'),
      },

      'metric:percentile': {
        kicker: 'Metric', title: 'Percentile',
        lead: 'A point of the distribution: the value that p percent of it lies below, x = e^(μ + zσ), with z = Φ⁻¹(p/100).',
        facts: [['Percentile', 'above 0 and below 100'], ['Its value', 'above 0, in the unit of x']],
        sections: [{
          heading: 'With a second metric',
          list: [
            '**σ**, **gsd**, **CV** or **error factor**: any point will do, μ = ln x − zσ.',
            '**μ** or **gm**: σ = (ln x − μ)/z. P50 is the median, which these already give.',
            '**mean** or **mode**: the (i) of each says when two lognormals fit, and when none does.',
            '**sd**: σ is found by iteration. Above P99.36 up to three lognormals can fit; the page shows the narrowest and has a button for each of the others.',
          ],
        }, {
          text: 'For two points of the same distribution choose **two percentiles**.',
        }],
        more: more('eq-percentile'),
      },

      'metric:pair': {
        kicker: 'Metric', title: 'Two percentiles',
        lead: 'Two points of the distribution, and the lognormal through both: σ = (ln x₂ − ln x₁)/(z₂ − z₁) and μ = ln x₁ − z₁σ, with z = Φ⁻¹(p/100).',
        facts: [['Percentiles', 'above 0 and below 100'], ['Values', 'above 0, in the unit of x']],
        sections: [{
          text: 'The percentiles must differ, and the higher one must have the higher value. For two that leave as much below as above, such as P2.5 and P97.5, **min/max** asks for less.',
        }],
        more: more('eq-percentile'),
      },

      'metric:minmax': {
        kicker: 'Metric', title: 'An interval, min/max',
        lead: 'A least and a greatest value, and how probable it is to be between them. What is left lies half below min and half above max.',
        facts: [['Min and max', 'above 0, min below max'], ['Probability', 'above 0 and below 100 %']],
        sections: [{
          list: [
            '95 % makes min the 2.5th percentile and max the 97.5th; 90 % makes them the 5th and the 95th.',
            'The median is the geometric midpoint, √(min · max), and σ = ln(max/min)/(2z) with z = Φ⁻¹(½ + p/200).',
            'A lognormal has no least or greatest value: some of it always lies outside. The same min and max with a higher probability is a narrower distribution.',
          ],
        }],
        more: more('eq-percentile'),
      },

      'metric:sigma': {
        kicker: 'Metric', title: 'σ, the standard deviation of ln x',
        lead: 'It sets the shape: gsd = e^σ, CV = √(e^(σ²) − 1), error factor = e^(1.645σ). It has no unit, and a change of the unit of x leaves it as it is.',
        facts: [['Range', 'above 0']],
        sections: [{
          heading: 'For a sense of scale',
          list: [
            'σ = 0.1: nearly symmetric, with a CV of 0.10.',
            'σ = 1: 90 % of it lies within a factor 5.2 of the median.',
            'σ = 2.3: one gsd is a factor of 10.',
          ],
        }, {
          text: 'With **sd**: μ = ln sd − σ²/2 − ½ ln(e^(σ²) − 1).',
        }],
        more: more('eq-spread'),
      },

      'metric:SD': {
        kicker: 'Metric', title: 'Standard deviation, sd',
        lead: 'The arithmetic standard deviation, mean · √(e^(σ²) − 1), in the unit of x.',
        facts: [['Range', 'above 0'], ['Unit', 'that of x']],
        sections: [{
          heading: 'With a second metric',
          list: [
            '**mean**: σ² = ln(1 + sd²/mean²) and μ = ln mean − σ²/2.',
            '**μ** or **gm**: σ² = ln((1 + √(1 + 4 sd²/e^(2μ)))/2).',
            '**σ**, **gsd**, **CV** or **error factor**: the mean is sd/√(e^(σ²) − 1).',
            '**mode** or **percentile**: no formula gives σ, so it is found by iteration. Above P99.36 up to three lognormals can fit; the page shows the narrowest and has a button for each of the others.',
          ],
        }, {
          text: 'It is not the standard deviation of ln x, which is σ, nor the geometric one, gsd: the three are often called the same.',
        }],
        more: more('eq-spread'),
      },

      'metric:GSD': {
        kicker: 'Metric', title: 'Geometric standard deviation, gsd',
        lead: 'e^σ, a factor with no unit. From median ÷ gsd to median × gsd lies 68.3 % of the distribution, and from median ÷ gsd² to median × gsd², 95.4 %.',
        facts: [['Range', '1 or more'], ['σ', 'ln gsd']],
        sections: [{ text: 'A gsd of 1 is no spread at all: every percentile is the median.' }],
        more: more('eq-spread'),
      },

      'metric:CV': {
        kicker: 'Metric', title: 'Coefficient of variation, CV',
        lead: 'sd ÷ mean = √(e^(σ²) − 1), with no unit. σ = √(ln(1 + CV²)).',
        facts: [['Range', 'above 0']],
        sections: [{
          text: [
            'Type a fraction or a percentage: `0.3` and `30 %` are the same. `30` without the sign is a CV of 3000 %, σ = 2.61.',
            'A small CV and σ are nearly the same number: a CV of 0.1 is σ = 0.0998.',
          ],
        }],
        more: more('eq-spread'),
      },

      'metric:error': {
        kicker: 'Metric', title: 'Error factor',
        lead: 'e^(1.645σ): from median ÷ EF to median × EF lies 90 % of the distribution, so EF = P95/median.',
        facts: [['Range', '1 or more'], ['σ', 'ln(EF)/1.645']],
        sections: [{
          text: 'The factor is defined with 1.645, which is Φ⁻¹(0.95) = 1.64485 rounded. So EF and P95/median part in the fourth digit: 5.1810 and 5.1803 at σ = 1. An error factor of 1 is no spread.',
        }],
        more: more('eq-spread'),
      },

      'metric:data': () => {
        const method = (page.active().values['data@1'] || {}).data_method || 'MLE';
        return {
          kicker: 'Metric', title: 'Data',
          lead: 'Values to fit a lognormal to: type them, paste a column from a spreadsheet, or drop a text file on the field. Blanks, new lines, semicolons and commas part them.',
          sections: [{
            heading: 'What is read',
            list: [
              'A comma is taken for a decimal mark where something else parts the values, as in `1,5 2,3`, and for a mark of thousands where a point in the list shows that it is one, as in `12,500 950.5`. Where there are commas, a choice under the values says what they were taken for, and changes it.',
              'An ordinary blank parts two values: `12 500` is 12 and 500. The blank that a spreadsheet puts between thousands is another sign, and is read as that. Where marks of thousands were taken out, the line under the values says how one was read.',
              '`<0.1` is a value known only to lie below 0.1, such as a measurement under a detection limit. It counts in the fit as the probability of lying below 0.1; leaving such values out, or putting half the limit in their place, moves the fit.',
              'Numbers that are not above 0 and text are left out, and the line under the values says which.',
            ],
          }, {
            heading: 'Fit by',
            choices: [
              ['maximum likelihood', 'μ and σ are the mean and the standard deviation of ln x, the latter divided by n. The only choice with values below a limit.', method === 'MLE'],
              ['the sample sd, n − 1', 'The same with the sum of squares divided by n − 1, as Excel’s STDEV.S does. σ is larger, by 5 % at n = 10.', method === 'N1'],
              ['mean and variance', 'The lognormal with the mean and the variance (divided by n) of the values themselves, the method of moments. One large value moves it much more than it moves the others.', method === 'MOM'],
            ],
          }, {
            heading: 'How well it fits',
            list: [
              '**KS distance**: the largest distance between the fitted CDF and the steps of the data. μ and σ come from the same values, so the usual tables make the fit look better than it is: read it as a distance.',
              '**Anderson–Darling**: a test of whether ln x is normal, most sensitive in the tails, from 8 values. A p-value below 0.05 says that data like these would be unusual for a lognormal; a high one does not prove that they are one. It is worked out with the sample sd, whatever the fit.',
              '**probability plot**, under Show in the chart: values from a lognormal lie along the straight line.',
              'Neither number is given with values below a limit. The steps of the data are then those of Kaplan and Meier.',
            ],
          }],
        };
      },

      'metric:product': {
        kicker: 'Metric', title: 'A product of other distributions',
        lead: 'Lognormals multiplied, divided and raised to powers give a lognormal. Write it with the letters of the distributions: `A × B`, `1000 × A`, `A × B / C^2`, `sqrt(A × B)`.',
        facts: [['Signs', '× * · for times, / for divided by, ^ for a power'], ['Taken as', 'independent of each other']],
        sections: [{
          list: [
            'μ is the sum of the μ:s, each times its power, plus the logarithm of the number; σ² is the sum of the σ²:s, each times its power squared.',
            '`1000 × A` is A in a unit a thousand times smaller.',
            'The results say how much of σ² each distribution brings: where most of the spread comes from.',
            'A letter twice is the same variable twice: `A × A` is `A^2` and `A × B / B` is `A`. That holds through a product of products.',
            'A number is read as in the other fields: `1 000 × A`, `10⁻³ × A`. A power can be raised: `A²`, `A⁻¹`.',
            'Factors that vary together give another σ, larger or smaller, and the page does not work that out.',
          ],
        }, {
          text: 'A sum or a difference of lognormals is no lognormal, and is refused.',
        }],
        more: more('eq-product'),
      },

      /* ---- the results ----------------------------------------------------- */
      'sec:results': () => ({
        kicker: 'Section', title: 'Computed results',
        lead: `Every statistic of the selected distribution, worked out from its μ and σ.${page.several() ? ' The heading names it, and its colour runs down the left edge.' : ''}`,
        sections: [{
          heading: 'Copying',
          text: 'Press a number to copy it, with 15 significant digits however many are shown. **Copy** at the right end has all of them for a spreadsheet, and the distribution as a sentence for a report. With **Decimal comma** ticked there, copies and files have 1,5 instead of 1.5.',
        }, {
          heading: 'Digits and unit',
          list: [
            '**Digits**: how many significant digits are shown here and in the tables. Numbers from 0.0001 to a million are written out, others as 1.234e+7.',
            '**Unit**: a name for the unit of x, shown with the numbers that have it and along the chart. It converts nothing; to change unit, make a **product** such as `1000 × A`.',
          ],
        }, {
          heading: 'What is shown',
          list: [
            '**Median**: e^μ, also the geometric mean. **Mode**: the most probable value.',
            '**Std dev** and **Variance**: arithmetic, in the unit of x and its square.',
            '**GSD**, **CV** and **Error factor**: the spread as a factor or a fraction, with no unit.',
            '**Skewness** and **Excess kurtosis**: the shape. Both grow very fast with σ: 6.2 and 111 at σ = 1.',
            '**Entropy**: ½(1 + ln 2πσ²) + μ, in nats. Like μ it goes with the unit of x.',
          ],
        }],
        more: more('eq-density'),
      }),

      'set:percentiles': () => ({
        kicker: 'Results', title: 'Percentiles',
        lead: 'The values that these percentages of the distribution lie below. Type the ones wanted, with blanks between: `5 25 50 75 95` or `2.5 50 97.5`.',
        facts: [['Shown', page.percentiles().list.map((p) => `P${page.exact(p)}`).join(' ') || 'none'], ['At most', '20']],
        sections: [{ text: 'The Comparison and Convert a table have the same ones.' }],
        more: more('eq-percentile'),
      }),

      'set:shares': () => {
        const { stats } = page.active().shown;
        return {
          kicker: 'Results', title: 'Share of the distribution',
          lead: 'How much of the distribution lies below a value, above it, or between two: how often a limit is passed, for example. Type a value on the left, or one on each side for what lies between.',
          facts: stats ? [['Below the mean', `${page.number(100 * M.below(stats.mu, stats.sigma, stats.mean))} %`]] : [],
          sections: [{
            text: 'The values are drawn as thin lines in the chart, and the shares are rows of the Comparison. Each share is worked out by itself and not as what is left of 100 %, so that a very small one keeps its digits.',
          }],
          more: more('eq-density'),
        };
      },

      /* ---- the chart --------------------------------------------------------- */
      'sec:chart': () => ({
        kicker: 'Section', title: 'Distribution chart',
        lead: 'Every distribution that is not hidden, on one x-axis.',
        sections: [{
          heading: 'x-axis',
          choices: [
            ['logarithmic', 'Equal steps are equal factors, and a lognormal is a symmetric bell. The numbers along it are x.', settings.axis === 'log'],
            ['log₁₀ x', 'The same picture with the logarithms along the axis: 0 is x = 1, 1 is x = 10, −1 is x = 0.1.', settings.axis === 'log10'],
            ['linear', 'The distribution as it is on its own scale, with its long right tail. Not with the probability plot, which has its straight lines on a logarithmic axis.', settings.axis === 'linear'],
          ],
        }, {
          text: 'On the first two the PDF is that of log₁₀ x, so that the area under it is still the share: it peaks at the median, and its height is not that of the density of x.',
        }, {
          heading: 'Show',
          choices: [
            ['PDF over CDF', 'Two frames on the same x-axis: the density above, the share below x under it.', settings.curves === 'both'],
            ['PDF + CDF', 'Both in one frame, the CDF dotted and with its axis on the right.', settings.curves === 'one'],
            ['PDF', 'The density alone.', settings.curves === 'pdf'],
            ['CDF', 'The share below x alone.', settings.curves === 'cdf'],
            ['probability plot', 'The share below x on a scale that makes a lognormal a straight line. Data that follow one lie along it; where they bend away, they do not.', settings.curves === 'plot'],
          ],
        }, {
          heading: 'Reading it',
          list: [
            'Point at the chart, or put a finger on it, to read the share below x and the density. From the keyboard: Tab to the chart and use the left and right arrows, with Shift for longer steps, Home and End.',
            'Draw a rectangle with the mouse to zoom in; a double click zooms out again.',
            '**Save** has the chart as PNG or SVG, always on white, and the curves as numbers in a CSV file.',
          ],
        }],
      }),

      'set:range': () => ({
        kicker: 'Chart', title: 'Range',
        lead: 'Where the x-axis starts and ends, as percentiles: at the lowest value the first has among the distributions drawn, and at the highest value the second has. Data drawn are always inside.',
        facts: [['Now', `P${typed(settings.min)} to P${typed(settings.max)}`], ['New page', 'P0.1 to P99.9']],
        sections: [{
          text: 'A linear axis starts at 0 where the first percentile is close to it. Its right tail is long: at σ = 1, P99.9 is 22 times the median, and P99 or P95 shows the body of the distribution better.',
        }],
      }),

      'set:band': () => ({
        kicker: 'Chart', title: 'Shaded band',
        lead: 'Shades each PDF between two percentiles, so that the central part stands out from the tails.',
        facts: [['Now', settings.band ? `P${typed(settings.from)} to P${typed(settings.to)}` : 'off'], ['New page', 'P5 to P95']],
        sections: [{ text: 'Both percentiles must lie within the range of the chart. The band belongs to the PDF.' }],
      }),

      'set:line': () => ({
        kicker: 'Chart', title: 'Line',
        lead: 'Marks a percentile of each distribution: a dashed line up to its PDF, and a point on its CDF. P50 is the median.',
        facts: [['Now', settings.line ? `P${typed(settings.at)}` : 'off'], ['New page', 'P50']],
        sections: [{ text: 'It must lie within the range of the chart.' }],
      }),

      'set:raw': () => ({
        kicker: 'Chart', title: 'Data',
        lead: 'Draws the values a distribution was fitted to: as bars behind its PDF, as steps beside its CDF and as points on the probability plot.',
        facts: [['Now', onOff(settings.raw)]],
        sections: [{
          text: 'The bars are as many as the square root of the number of values, but at least 5 and at most 50. Their area is the share of the values, so they stand on the scale of the PDF.',
        }],
      }),

      /* ---- the other sections -------------------------------------------------- */
      'sec:compare': {
        kicker: 'Section', title: 'Comparison',
        lead: 'The distributions side by side, a column for each under its name and colour. Press a name to select that distribution.',
        sections: [{
          text: 'The first row says what each is given by, the others are the results: with the percentiles and the shares asked for there, and how well the data fit where there are any. A line under a name says why a distribution has no numbers, or that it is hidden in the chart.',
        }, {
          heading: 'Export',
          text: 'The table for a spreadsheet, as a CSV file or as an Excel workbook, with 15 significant digits.',
        }],
      },

      'sec:code': {
        kicker: 'Section', title: 'In other programs',
        lead: 'The selected distribution as other programs write it: the density, the share below x, a percentile and random values.',
        sections: [{
          text: 'What they call by the same name is not the same number: the mean is μ in Excel’s LOGNORM.DIST and the arithmetic mean in @RISK’s RiskLognorm; the spread is σ in R and Stan, and a precision, 1/σ², in BUGS and JAGS. The note under the lines says which it is.',
        }, {
          text: 'The numbers have 12 significant digits. The last line is the distribution in words, for a report, with the digits of the results.',
        }],
      },

      'sec:table': {
        kicker: 'Section', title: 'Convert a table',
        lead: 'Many lognormals at once. Paste rows from a spreadsheet, with a heading or without, or drop a CSV or text file: a name, if there is one, and two numbers in each row.',
        sections: [{
          heading: 'The columns',
          list: [
            'A heading such as gm, median, gsd, mean, sd, CV, P5 or 95 % says what its column is; the list over the column says what it was taken for, and changes it. Without headings the first two columns of numbers are taken for the mean and the sd. With headings that say nothing the page knows, nothing is taken for anything: choose two in the lists.',
            'A unit after the name is read past: `Median (mg/L)`, `mean, kg`. `CV (%)` has its numbers in percent. `mean (ln)` and `sd (ln)` are μ and σ; those of log₁₀ x are not, and are left for you to convert.',
            'A title over the headings is left out, and a line of units under them is taken as part of them.',
          ],
        }, {
          heading: 'The numbers',
          text: 'They are read as in the fields, and all of them together: where one has commas between thousands and a point, `12,500` is 12500 in the others, too. **Export** has the given numbers as they were read.',
        }, {
          heading: 'What comes out',
          list: [
            'μ, σ, gm, gsd, mean, sd, mode, CV, the error factor and the percentiles of the results, for each row. A row that no lognormal fits says why.',
            'Where several lognormals fit a row, the narrowest is given and a note says so.',
            '**+ add** makes a row a distribution of the page.',
            '**Export** has every row, also those past the 300 that are shown. At most 20,000 rows are worked out.',
          ],
        }],
      },

      'sec:equations': {
        kicker: 'Section', title: 'Equations & formulas',
        lead: 'The relations between μ and σ and every other way of giving a lognormal.',
        sections: [{
          heading: 'Notation',
          list: [
            'μ and σ: the mean and the standard deviation of ln x.',
            'μ_g and σ_g: the geometric mean and standard deviation, gm and gsd.',
            'μ_a and σ_a: the arithmetic mean and standard deviation, mean and sd.',
            'Φ: the CDF of the standard normal distribution, and Φ⁻¹ its inverse; Φ⁻¹(0.95) = 1.645.',
          ],
        }, {
          text: 'The (i) of a metric has the formula for each metric it can go with.',
        }],
      },
    };
  }

  root.lognInfoTopics = lognInfoTopics;
}(typeof self !== 'undefined' ? self : this));
