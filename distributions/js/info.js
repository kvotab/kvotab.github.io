/* ==========================================================================
   distributions.html: WHAT EACH (i) SAYS  (for resources/js/kvot-info.js)

   The text of the panel an (i) opens: what a control or section is, what
   its choices do, and where the Help says more. A topic that depends on the
   page (the selected family, its parameterisations) is a function, worked
   out when the panel is drawn, so that it marks the choice in force.
   Inline markup is `code` and **bold** only.
   ========================================================================== */

import { familyById, parameterisationsOf, KNOWN, fixedKeys, FAMILIES } from './families.js';
import { EMPIRICAL_METHODS, BIN_RULES, BANDWIDTH_RULES } from './empirical.js';
import { CRITERIA } from './fit.js';
import { KNOWN_TIME_MS } from './solve.js';
import { EXPRESSION_FUNCTIONS } from './expr.js';
import { MC_MAX } from './mc.js';
import { SCHEMES, SAMPLE_MAX, SAMPLE_TOTAL_MAX, SEQUENCE_DIMENSIONS, LETTERS } from './sampling.js';
import { FIT_AUTO_MAX } from './fitpanel.js';
import { FIT_ROWS } from './pointpanel.js';
import { FILE_MAX_MB } from './datafile.js';
import { SAMPLE_AUTO_MAX } from './samplepanel.js';
import { BOOT_MIN, BOOT_MAX } from './bootstrap.js';
import { KINDS, NOTE_MAX, PCTS_MAX } from './state.js';

const more = (label, id) => ({ label, id });

/* what is said wherever a list of percentiles is typed */
const LISTED = 'with commas or spaces between them. Where semicolons stand between them, a comma is a decimal mark: `2,5; 97,5`.';

export function infoTopics(app) {
  const active = () => app.activeDist();
  const continuous = FAMILIES.filter((f) => f.kind === 'continuous').length;
  const discrete = FAMILIES.filter((f) => f.kind === 'discrete').length;

  return {
    /* ---- the column ---- */
    'sec:dists': () => {
      const ds = app.state.dists;
      const hidden = ds.filter((d) => !d.visible).map((d) => app.fullName(d));
      return {
        kicker: 'Section', title: 'Distributions',
        lead: 'Every distribution on the page, each with its letter, colour and name. The charts draw them together, the Statistics tab lists them side by side, and the Monte Carlo expressions name them by their letters. A set that has been given a title has it here, with the first lines of its notes under it.',
        facts: [['On the page', `${ds.length} of ${LETTERS.length}`], ['Selected', active() ? app.fullName(active()) : '—'], ['Hidden in the charts', hidden.length ? hidden.join(', ') : 'none']],
        sections: [{
          heading: 'On each row',
          list: [
            '**The dot** hides the distribution in the charts, or shows it again. It stays in the tables. A click on its name in a chart’s legend does the same.',
            '**The name** selects the distribution for the editor below. The line under it says what it is, or why it is not defined.',
            '**×** removes it. The words that come at the foot of the page then have an **Undo**.',
          ],
        }, {
          heading: 'The buttons',
          list: [
            '**+ Add** adds a normal distribution with the mean and standard deviation of the selected one; change its family in the editor.',
            '**Duplicate** copies the selected distribution: the quick way to see what changing one number does.',
            '**File** opens a saved set or a worked example; gives the set a title and notes; saves it whole, with its data and settings, or copies a link that carries it; makes a report to print or to send; shows the distributions as code for Python or Kompartment; and starts again.',
            '**The two arrows** take back the last change to the distributions, or make it again: up to a hundred steps. What is typed into one field is one step.',
          ],
        }, {
          text: 'Letters and colours go to the first free place, so removing B leaves C as it was. The first eight colours are distinct for colour-blind readers too; the ninth to sixteenth repeat them with dashed lines.',
        }],
        more: more('Files, links and code', 'help-file'),
      };
    },

    'sec:editor': () => {
      const d = active();
      return {
        kicker: 'Section', title: 'The selected distribution',
        lead: 'Everything that defines the selected distribution: its name, its family or kind, the numbers that fix it, and a truncation. Changes take effect as you type; a red field or a message says what is wrong.',
        facts: d ? [['Editing', app.fullName(d)]] : [],
        sections: [{
          list: [
            '**↑** and **↓** in a number change its last figure by one, with Shift by ten.',
            '**Facts** under the fields give the support, the mean and SD and the median of the distribution as it now is.',
            '**Shift** moves it along x, and **Truncation** limits it to an interval.',
            '**Note** has room for where it comes from and what it is for.',
            'A fitted distribution carries its data, which the charts draw behind it; **Remove the data** drops them. A line says how it was fitted, and what the fit gave once its parameters have been changed.',
          ],
        }],
        more: more('Parameterisations', 'help-params'),
      };
    },

    'set:label': {
      kicker: 'Setting', title: 'Label',
      lead: 'What the distribution is called in the list, the legends, the tables and the files, after its letter. Left empty, the family (or kind) is used. The letter stays the same whatever the label, and is what a Monte Carlo expression uses.',
    },

    'set:family': () => {
      const d = active();
      const fam = d && d.kind === 'family' ? familyById(d.family) : null;
      return {
        kicker: 'Setting', title: 'Family',
        lead: `The family of the distribution: ${continuous} continuous families, grouped by what they describe, and ${discrete} discrete ones for counts. Under **No family** are the other kinds: an empirical distribution made from data, a table typed in, a mixture of other distributions by weights, and a Monte Carlo expression of them.`,
        facts: [['Now', fam ? fam.label : d ? KINDS.find(([k]) => k === d.kind)[1] : '—']],
        sections: [{
          text: '**Browse…** shows every family as a small picture, with where its values lie and what it is for, and searches all of it: “waiting”, “above 0”, “extreme”.',
        }, {
          text: 'Choosing another family starts it at the same mean and standard deviation as the distribution had, when the new family can have them (a family of one parameter takes the mean alone, one of three the median as well), and at its defaults when it cannot, or when the only member with them is a spike with a long tail: a gamma with the mean and SD of a normal centred near 0 has nearly all its values next to 0. Choosing **Empirical** starts it with 200 percentiles of the distribution as it was.',
        }, fam ? { heading: fam.label, text: fam.blurb } : {}],
        more: more('The families', 'help-families'),
      };
    },

    'set:param': () => {
      const d = active();
      const fam = d && d.kind === 'family' ? familyById(d.family) : null;
      const pars = fam ? parameterisationsOf(fam) : [];
      const fixed = fam ? fixedKeys(fam) : [];
      return {
        kicker: 'Setting', title: 'Given by',
        lead: 'The numbers the distribution is given by. Choosing another way converts the distribution as it is into the new numbers, so it does not move until one of them is changed.',
        sections: [
          { heading: 'For this family', choices: pars.map((p) => [p.label, p.id === KNOWN ? 'As many values of the distribution as it has free parameters, solved for.' : p.fields.map((f) => f.label).join(', '), d && p.id === d.param]) },
          {
            heading: 'Known values',
            list: [
              'Each row is a property (mean, median, mode, standard deviation, variance, coefficient of variation, a percentile, geometric mean or geometric SD) and its value; a percentile takes its level in per cent.',
              'The parameters are searched for until every value is met to about twelve significant figures. When no member of the family has the values, the distribution is not drawn until they are possible, and the message names the nearest member and the values it has.',
              'A mean, median, mode, percentile or geometric mean outside where every member of the family lies (above 0 for a gamma, between the ends for a beta, moved by any shift) is refused at once, and the message says where they lie.',
              `A search is given ${KNOWN_TIME_MS / 1000} seconds: one that has not met the values by then stops and says so, again with the nearest member it found.`,
              ...(fixed.length ? [`This family keeps ${fixed.join(', ')} as given while it solves.`] : []),
            ],
          },
        ],
        more: more('Known values', 'help-known'),
      };
    },

    'set:trunc': () => {
      const d = active();
      const by = d && d.trunc && d.trunc.by === 'percentile' ? 'percentile' : 'value';
      return {
        kicker: 'Setting', title: 'Truncation',
        lead: 'Limits the distribution to an interval: X given lower ≤ X ≤ upper, its density raised so that it again integrates to one. Leave a bound empty for none.',
        sections: [{
          heading: 'Bounds as',
          choices: [
            ['values', 'The bounds are values of x.', by === 'value'],
            ['percentiles', 'The bounds are percentiles of the distribution before truncation, in per cent: 5 and 95 keep the middle 90 % of a continuous distribution. A percentile of 0 or 100 is no bound. Switching between the two keeps the bounds where they are.', by === 'percentile'],
          ],
        }, {
          list: [
            'The line under the bounds gives the probability the interval held before truncation, and with percentiles the values they cut at.',
            'The statistics of a truncated family are worked out numerically. Data joined by lines, a histogram and a cumulative table keep their formulas between the bounds.',
            'For a discrete distribution the bounds are included; for one on whole numbers they are rounded inwards (a lower bound of 2.5 starts at 3). A percentile bound is the smallest value whose cumulative probability reaches the percentile, and it is kept.',
            'A bound where the distribution has no probability at all is refused.',
          ],
        }],
        more: more('Truncation', 'help-trunc'),
      };
    },

    'set:empMethod': () => {
      const d = active();
      return {
        kicker: 'Setting', title: 'Method',
        lead: 'How the data become a distribution, without a family.',
        sections: [{ choices: EMPIRICAL_METHODS.map(([k, label]) => [label.split(' (')[0], {
          interpolated: 'Straight lines between the sorted values on the cumulative curve. Its percentiles are the usual sample percentiles (type 7), and it stays between the smallest and the largest value.',
          kde: 'A normal kernel on every value: smooth, and reaching a little beyond the data.',
          histogram: 'Equal-width bins, with the probability of each spread evenly over it.',
          ecdf: 'The sample itself: probability 1/n on each value, a discrete distribution.',
        }[k], d && d.emp && d.emp.method === k]) }],
        more: more('Empirical distributions', 'help-empirical'),
      };
    },

    'set:bandwidth': () => {
      const d = active();
      return {
        kicker: 'Setting', title: 'Bandwidth',
        lead: 'The standard deviation h of the normal kernel on each value. A small h follows the data closely and is bumpy; a large one is smooth and spreads the distribution.',
        sections: [{ choices: [...BANDWIDTH_RULES, ['given', 'Given: the h you type']].map(([k, label]) => [label.split(':')[0], label.includes(':') ? label.split(': ')[1] : label, d && d.emp && d.emp.bw === k]) },
          { text: '**In ln x** puts the kernels on the logarithms of positive data: the distribution then has no probability below zero, and h is in units of ln x.' }],
        more: more('Empirical distributions', 'help-empirical'),
      };
    },

    'set:bins': () => {
      const d = active();
      return {
        kicker: 'Setting', title: 'Bins',
        lead: 'How many bins of equal width the histogram has, from the smallest value to the largest.',
        sections: [{ choices: [...BIN_RULES, ['count', 'A number of bins: the count you type']].map(([k, label]) => [label.split(':')[0], label.split(': ')[1] || '', d && d.emp && d.emp.bins === k]) }],
        more: more('Empirical distributions', 'help-empirical'),
      };
    },

    'set:empData': {
      kicker: 'Setting', title: 'Data',
      lead: `The values the distribution is made from, separated by spaces, commas, semicolons or new lines. With **decimal comma** ticked a comma is part of a number (1,5) and only the others separate. The line under the box says how many values were read and what was left out. Up to ${app.showDataMax.toLocaleString('en')} values are shown here; a larger set is kept but not shown, and pasting replaces it.`,
      sections: [{ list: [
        '**Fit these** hands the values to the Fit tab, in place of what is there, to see which families describe them.',
        'The other way, the Fit tab’s **Or no family** buttons make an empirical distribution from the data entered there, file and column included.',
      ] }],
      more: more('Empirical distributions', 'help-empirical'),
    },
    'set:famData': {
      kicker: 'Setting', title: 'The data of a fit',
      lead: 'The values this distribution was fitted to. They stay with it, also when its parameters are changed, and are drawn behind the curves when **data** is ticked in the chart.',
      sections: [{ list: [
        '**Fit these** hands them to the Fit tab, in place of what is there: its table and its charts for these values once more.',
        '**Remove the data** leaves the distribution as it is, without them.',
      ] }],
      more: more('Fitting to data', 'help-fit'),
    },

    'set:tableMode': () => ({
      kicker: 'Setting', title: 'Table',
      lead: 'A distribution written down by hand.',
      sections: [{ choices: [
        ['Cumulative', 'Values with their cumulative probabilities F(x), joined by straight lines: the way percentiles from an expert are often recorded. F starts at 0, ends at 1 and never decreases.', active() && active().table.mode === 'cdf'],
        ['Probabilities', 'Values with their probabilities: a discrete distribution. Probabilities that do not add up to one are scaled, and a note says so.', active() && active().table.mode === 'pmf'],
      ] }],
      more: more('Tables', 'help-tables'),
    }),

    'set:tableRows': {
      kicker: 'Setting', title: 'Rows',
      lead: 'One pair of numbers per line: the value, then its cumulative probability or its probability. The pair may be separated by spaces, a tab, a comma or a semicolon; with **decimal comma** ticked, 0,25 is a quarter and one of the others stands between the two. A line without exactly two numbers is left out, and the message says how many were.',
      more: more('Tables', 'help-tables'),
    },

    'set:mcExpr': {
      kicker: 'Setting', title: 'Expression',
      lead: 'What is drawn: an expression of the distributions’ letters, evaluated draw by draw, such as `A * B`, `exp(A) / (1 + B^2)` or `max(A, B, C)`.',
      sections: [{
        list: [
          'Numbers, the letters, `+ - * / ^` (or `**`), parentheses, `pi` and `e`.',
          `The functions ${EXPRESSION_FUNCTIONS.join(', ')}.`,
          'Each distribution is drawn from a stream of its own, by the sampling scheme chosen below, so the same seed gives the same draws. They are independent, unless the Sample tab asks for **rank correlations** between them.',
          `Up to ${MC_MAX.toLocaleString('en')} draws. Draws that give no finite number (a logarithm of zero, a division by zero) are left out and counted.`,
          'The result is redrawn whenever a distribution it uses changes. An expression cannot use itself, directly or through another.',
        ],
      }],
      more: more('Monte Carlo of an expression', 'help-mc'),
    },

    'set:mcScheme': () => {
      const d = active();
      const cur = d && d.mc ? d.mc.scheme : 'random';
      return {
        kicker: 'Setting', title: 'Sampling scheme',
        lead: 'How the letters are drawn: the uniform numbers each distribution’s draws come from. The schemes are those of the Sample tab; a simple random or Latin hypercube draw of a letter is the Sample tab’s draw of it with the same seed.',
        sections: [{
          choices: SCHEMES.map(([k, label]) => [label, {
            random: 'Independent draws: the result wanders from its exact value by about its SD/√n.',
            lhs: 'One draw of each letter in each of n equal strata of its probability, in random order: the tails of every input are drawn in proportion.',
            'lhs-centred': 'The same at the middle of each stratum.',
            sobol: 'A low-discrepancy sequence across the letters (A the first dimension, B the second, …), scrambled with the seed: the draws of the letters together fill their joint probabilities evenly, so a mean or a percentile of the result settles far faster than with random draws. Balanced when n is a power of two.',
            halton: 'Another low-discrepancy sequence, a prime base for each letter, its digits scrambled with the seed.',
          }[k], cur === k]),
        }],
        more: more('Monte Carlo of an expression', 'help-mc'),
      };
    },

    'set:mix': {
      kicker: 'Setting', title: 'Weights',
      lead: 'A mixture takes its value from one of the distributions given a weight here, each as often as its weight says. Leave the others empty.',
      sections: [{ list: [
        'The weights are taken in proportion: 0.7 and 0.3, 70 and 30, or 7 and 3 are the same. The share each comes to stands beside it.',
        'The parts are all continuous or all discrete, and the mixture follows them when they change. Hide them by their dots to see it alone.',
        'It is not the sum of the distributions: that is a **Monte Carlo** of `A + B`.',
        'A mixture can be shifted and truncated, and can be a part of another mixture or a letter in an expression.',
      ] }],
      more: more('Mixtures', 'help-mixture'),
    },

    'set:mcInputs': {
      kicker: 'Result', title: 'Which input matters',
      lead: 'The rank correlation of the result with each distribution of the expression, the strongest first. The bar goes to the right when the result rises with it and to the left when it falls.',
      sections: [{ list: [
        'Near 1 or −1 the result follows that distribution: knowing it better narrows the result. Near 0 it hardly depends on it.',
        'It is Spearman’s, worked out from the draws (the first 100,000 of them), so it sees any steady rise or fall, straight or not, but not one that turns: A² for an A around 0 shows none.',
        'With rank correlations asked for in the Sample tab, a distribution also gets the influence of those it goes with.',
      ] }],
      more: more('Monte Carlo of an expression', 'help-mc'),
    },

    'set:shift': {
      kicker: 'Setting', title: 'Shift',
      lead: 'A number added to every value: X + shift, the whole distribution moved along x. Leave it empty for none.',
      sections: [{ list: [
        'The mean, the median, the mode and every percentile move by the shift; the SD, the skewness, the kurtosis and the entropy stay as they are. The geometric mean and SD are worked out again.',
        'A distribution on whole numbers takes a whole-number shift, so that it stays on whole numbers.',
        'The shift comes before the truncation: the bounds are values of the shifted distribution.',
        'Known values describe the shifted distribution: a shift of 100 and a mean of 105 give the family a mean of 5.',
        'A fitted distribution has no shift; one added afterwards moves the curve away from its data.',
      ] }],
      more: more('Shift', 'help-shift'),
    },

    'set:note': {
      kicker: 'Setting', title: 'Note',
      lead: 'Words of your own on the distribution: a source, an assumption, a date, what it is for.',
      sections: [{ list: [
        `Up to ${NOTE_MAX.toLocaleString('en')} characters, kept with the distribution. They go with it into a saved file and into a link, and stand with it in the report.`,
        'What is said of the whole set goes under **Title and notes…** in the File menu.',
      ] }],
      more: more('Titles, notes and reports', 'help-report'),
    },

    'set:mcMethod': {
      kicker: 'Setting', title: 'The draws as',
      lead: 'How the draws become a distribution: the same four methods as an empirical distribution. Kernel density gives a smooth curve; interpolated keeps the draws’ own percentiles exactly.',
      sections: [{ text: '**Fit these** hands the draws to the Fit tab, in place of what is there, to see which family describes the result.' }],
      more: more('Monte Carlo of an expression', 'help-mc'),
    },

    /* ---- the chart ---- */
    'tab:chart': () => {
      const c = app.state.chart;
      const axis = (log) => (log ? 'log' : 'linear');
      const labels = { pdf: 'density / probability', cdf: 'cumulative probability', sf: 'exceedance probability', quantile: 'quantile function', hazard: 'hazard rate', none: 'nothing' };
      return {
        kicker: 'Tab', title: 'Chart',
        lead: 'Every visible distribution drawn together, in one chart and, if chosen, a second one below.',
        facts: [['Above', labels[c.top]], ['Below', labels[c.bottom]], ['Axes', `${axis(c.logx)} x, ${axis(c.logy)} y${c.bottom !== 'none' && c.logyBelow !== c.logy ? `, ${axis(c.logyBelow)} y below` : ''}`]],
        sections: [{
          choices: [
            ['Density / probability', 'The density of a continuous distribution; the probability of each value of a discrete one, drawn as stems.'],
            ['Cumulative probability', 'F(x) = P(X ≤ x).'],
            ['Exceedance probability', '1 − F(x) = P(X > x); with log y, the way to read a tail.'],
            ['Quantile function', 'The value at each cumulative probability: the inverse of F.'],
            ['Hazard rate', 'f(x)/(1 − F(x)): the rate of an event at x, given that it has not happened before.'],
          ],
        }, {
          list: [
            '**data** draws the data a fitted (or empirical) distribution carries: a histogram behind its density, steps beside its cumulative curve.',
            '**samples** draws each distribution’s draws from the Sample tab the same way, with dotted outlines.',
            '**Marks** puts the mean, the median, the mode or percentiles on the curves, and shades an interval under the selected one’s density.',
            'Pointing at a chart lists the value of every curve at that x. Clicking a name in the legend hides or shows that distribution.',
            'A **drag across a chart** shows the part of x it was drawn over, in both charts; a double click, or **all** beside the boxes, shows all of it again.',
            'Of data with limits among them (“<0.5”) the steps have the limits in them; the histogram has the values that are known, as shares of them all.',
            'Under the chart are the mean, SD, median, mode and 5th and 95th percentiles of every distribution it shows, the selected one in bold, and with **samples** ticked those of each one’s draws below it.',
          ],
        }, {
          heading: 'Export',
          list: [
            '**Copy as a picture** puts both charts on the clipboard as one picture, on white whatever theme the page has.',
            '**Save as a picture** is the same as a PNG file, at twice its size on the page; **Save as a drawing** as an SVG file, sharp at any size.',
            '**Save the curves’ values** writes both charts as an Excel workbook or as CSV: the distribution, x (or p for the quantile function) and the value, one row per point drawn.',
          ],
        }],
        more: more('The chart', 'help-chart'),
      };
    },

    'set:range': {
      kicker: 'Setting', title: 'The axes and the histograms',
      lead: 'How the charts are drawn. Along x they are the same for both; the y-axis of each can be logarithmic by itself.',
      sections: [{ list: [
        '**x from percentile … to**: the x-axis covers every visible distribution from its lowest to its highest percentile given here (0.1 and 99.9 unless changed), and the data drawn with them. Values typed into **or values** replace either end.',
        '**log x** draws the density per decade, x·f(x)·ln 10, so that areas on the logarithmic axis are still probabilities. **log y** is for the upper chart and **log y below** for the lower: the way to read a tail, best where the lower chart is the exceedance probability.',
        '**bins** sets the histograms: a rule (Freedman–Diaconis, the default, Scott, Sturges, square root, Rice), a number of bins, or a bin width (in decades on a log x-axis, the edges at its multiples, so that histograms side by side share them).',
        '**x is** names the x-axis: what the quantity is, and its unit. It is in the pictures and the CSV of **Export** too.',
      ] }],
      more: more('The chart', 'help-chart'),
    },

    'set:marks': {
      kicker: 'Setting', title: 'Marks on the curves',
      lead: 'Points and an area drawn on the curves, in both charts.',
      sections: [{ list: [
        '**Mean, median, mode, percentiles**: each ticked is marked on every curve, at its height there, with its name at the selected distribution’s. A mean that is infinite has no mark.',
        `**percentiles** takes up to ${PCTS_MAX}, ${LISTED}`,
        '**shade from … to** fills the area between two values under the selected distribution’s density: the probability of lying between them. An empty end is no end. The first time, it takes the middle half of the distribution.',
        'While something is shaded, the table under the chart has a column with that probability, P(a ≤ X ≤ b), for every distribution. The Calculate tab’s **Shade a to b in the chart** sets the same two values.',
      ] }],
      more: more('The chart', 'help-chart'),
    },

    /* ---- statistics ---- */
    'tab:stats': {
      kicker: 'Tab', title: 'Statistics',
      lead: 'Every distribution side by side: what it is, where it lies (mean, median, mode, geometric mean), how spread it is (SD, variance, CV, geometric SD, interquartile range, median absolute deviation), its shape (skewness, excess kurtosis, entropy) and its percentiles.',
      sections: [{
        list: [
          'A moment shown as **∞** is infinite: one tail makes it so while the moments below it are finite. **undefined** means both tails do, or a lower moment is already infinite. A distribution of a single value has no skewness or kurtosis.',
          'Excess kurtosis is zero for a normal distribution. Entropy is the differential entropy, in nats, for a continuous distribution.',
          'A distribution that carries data also gets its number of values, how many of them are limits, its log-likelihood and K–S D against them.',
          `**Percentiles** takes any list, ${LISTED}`,
          '**Significant digits** round the table. **Export** copies it, to paste into a spreadsheet, or saves it as Excel or CSV, all with every digit.',
        ],
      }],
      more: more('Statistics', 'help-stats'),
    },

    /* ---- fit ---- */
    'fit:from': () => ({
      kicker: 'Fit', title: 'What the families are fitted to',
      lead: 'Two ways to a family that describes a quantity: from its values, or from what is known of it as percentiles.',
      sections: [{ choices: [
        ['values', 'Data: measurements, counts or draws. The fits are ranked by a criterion and tested against the data.', app.state.fit.from !== 'percentiles'],
        ['percentiles', 'A few percentiles and nothing else, as from a table in a report or an expert’s judgement: “5 % are below 2, half below 10, 95 % below 40”.', app.state.fit.from === 'percentiles'],
      ] }, { text: 'What is typed for one is kept while the other is shown.' }],
      more: more('Fitting to data', 'help-fit'),
    }),

    'fit:points': {
      kicker: 'Fit', title: 'Percentiles',
      lead: 'Every continuous family is brought as near the percentiles as it can come, and they are listed nearest first.',
      sections: [{ list: [
        'A line for each: the percentile in per cent, then the value, with a space, a tab, a comma or a semicolon between them. With **decimal comma** ticked a comma is part of a number.',
        '**Off by** is the root mean square difference between the probabilities given and the family’s own at the same values, in percentage points.',
        'A family needs at least as many percentiles as it has free parameters, and with exactly as many it usually goes through them all: one more tells the families apart.',
        'The columns after it are the family’s values at the percentiles given. The fits ticked in the first column are drawn against them, up to eight.',
        `The table begins with the ${FIT_ROWS} nearest; the words under it show all of them. What **Export** saves has everything.`,
        '**Add** puts the family among the distributions, with the parameters found.',
      ] }],
      more: more('From percentiles', 'help-points'),
    },

    'fit:data': {
      kicker: 'Fit', title: 'Data',
      lead: 'The values to fit: typed, pasted, or from a file, by **Open a file…** or dropped anywhere on the page.',
      sections: [{
        heading: 'What can be read',
        list: [
          `Text and CSV files, Excel workbooks (.xlsx, .xlsm) and what is copied from a spreadsheet, up to ${FILE_MAX_MB} MB. A workbook with several sheets offers a choice of **Sheet**.`,
          'Numbers may be separated by spaces, tabs, commas, semicolons or new lines. Text that is not a number is skipped and counted.',
          'A table of several columns offers a choice of **Column**, by the names over them. The page begins with the first that is mostly numbers and does not only count the rows.',
          'With **decimal comma** a comma is part of a number (1,5) and only the other characters separate. The line under the box says when the commas look like decimal marks.',
          'A value known only as a limit is written `<0.5` or `>100`, and counts as one.',
        ],
      }, {
        heading: 'The buttons',
        list: [
          '**Example** puts a made-up sample in the box, and **Clear** empties it. What was there can be put back from the words at the foot of the page.',
          'The figures under the box describe the data; SD is the sample SD, with n − 1.',
        ],
      }],
      more: more('Data files', 'help-files'),
    },

    'fit:limits': () => ({
      kicker: 'Fit', title: 'Limits',
      lead: 'Some of the values are known only to lie below or above something, such as a detection limit: `<0.5`, `>100`. What the fits make of them:',
      sections: [{ choices: [
        ['count as limits', 'A limit counts by the probability the family has of lying there. Nothing is made up, and nothing that is known is thrown away.', app.state.fit.limits === 'limits'],
        ['as half the limit', 'A value below 0.5 counts as 0.25: a common habit, which gives the data a spread they do not have. A value above a limit counts as the limit.', app.state.fit.limits === 'half'],
        ['left out', 'Only the values that are known count, which makes what lies low look higher than it is.', app.state.fit.limits === 'none'],
      ] }, { list: [
        'Where limits count, the fits are by maximum likelihood; the method of moments has no use for them. The standard errors allow for them.',
        'The steps of the cumulative plot are the Kaplan–Meier estimate (Turnbull’s, where some limits are below and some above), and K–S D is the largest gap to them where the data say something.',
        'Anderson–Darling, Cramér–von Mises, chi-square and the samples of **How sure a fit is** need every value, and are left out.',
      ] }],
      more: more('Limits', 'help-limits'),
    }),

    'fit:settings': () => {
      const f = app.state.fit;
      return {
        kicker: 'Fit', title: 'Fit',
        lead: `Which families are fitted, how, and how the fits are ranked. The fits are redone by themselves when the data or these settings change; **Fit and rank** starts them for more than ${FIT_AUTO_MAX.toLocaleString('en')} values.`,
        sections: [{
          heading: 'Families',
          choices: [
            ['by the data', 'Discrete families when every value is a whole number of zero or more, continuous ones otherwise.', f.kind === 'auto'],
            ['continuous', 'Densities, for measured quantities.', f.kind === 'continuous'],
            ['discrete', 'Probabilities, for counts.', f.kind === 'discrete'],
          ],
          text: 'A continuous and a discrete fit cannot be ranked together: one likelihood is a density, the other a probability. **Which families** narrows the list; a family that cannot take the data says why.',
        }, {
          heading: 'Method',
          choices: [
            ['maximum likelihood', 'The parameters under which the data are the most probable.', f.mle],
            ['method of moments', 'The parameters whose mean and variance (and skewness, for three; the kurtosis for the Student t) are the sample’s.', f.mom],
          ],
        }, {
          heading: 'Rank by',
          choices: CRITERIA.map(([k, label]) => [label, {
            aic: 'Akaike’s information criterion, 2k − 2 ln L. Smaller is better.',
            aicc: 'AIC with the correction for a small sample.',
            bic: 'The Bayesian information criterion, k ln n − 2 ln L, which charges more for parameters.',
            ks: 'The largest gap between the empirical and the fitted CDF.',
            ad: 'Anderson–Darling: squared gaps weighted towards the tails.',
            cvm: 'Cramér–von Mises: squared gaps, unweighted.',
            chi2p: 'Pearson’s chi-square p-value over cells of expected count five or more (discrete only). Larger is better.',
            logL: 'The log-likelihood itself. Larger is better, but it never charges for parameters.',
          }[k], f.criterion === k]),
        }, {
          heading: 'Binomial trials n',
          text: 'For the binomial and the beta-binomial: the number of trials behind each count, when it is known. Left empty, the binomial’s n is estimated and the beta-binomial is not fitted.',
        }],
        more: more('Fitting to data', 'help-fit'),
      };
    },

    'fit:results': {
      kicker: 'Fit', title: 'The fits, best first',
      lead: 'The families fitted, scored on the same data and sorted by the criterion chosen; a click on a column’s heading sorts by it.',
      sections: [{
        list: [
          `The table begins with the ${FIT_ROWS} best and the measures most used. The words under it show all the fits, and all the measures. What **Export** saves has everything.`,
          '**Parameters** with ± their standard errors, from the curvature of the log-likelihood at its maximum, where the family is regular.',
          '**Δ** is the difference from the best by the chosen criterion; **Weight** the Akaike weight exp(−Δ/2), normalised over the fits of the same method.',
          '**K–S D** and **A²** carry in brackets the p-value for a distribution chosen before the data were seen. A fitted one gets one that is too large, so they rank and do not test; **How sure a fit is**, under the plot, gives ones that do.',
          'For a discrete fit, **χ²** gives the statistic, its degrees of freedom (reduced by the parameters fitted) and its p-value.',
          '**Add** puts the fit into the list of distributions with its data; **Add the best** adds the first row.',
          'A family that could not be fitted is listed last, with the reason.',
        ],
      }],
      more: more('Ranking the fits', 'help-criteria'),
    },

    'fit:plot': {
      kicker: 'Fit', title: 'The fits against the data',
      lead: 'The fits ticked in the table’s first column (the three best to begin with, up to eight) against the data.',
      sections: [{
        choices: [
          ['Density', 'Over a histogram of the data (or, for counts, the frequency of each value).'],
          ['Cumulative', 'Over the empirical cumulative curve. Where some values are limits the curve has them in it: it begins at the smallest limit, with the share of the data below it.'],
          ['P–P', 'The fitted probability of each value against its empirical probability. On the diagonal is a perfect fit.'],
          ['Q–Q', 'The sorted data against the fitted quantiles. A curve leaving the diagonal at the ends is a tail the fit gets wrong.'],
        ],
      }, {
        list: [
          '**bins** sets the histogram of the density plot: a rule (Freedman–Diaconis, Scott, Sturges, square root, Rice), a number of bins, or a bin width (in decades on a log x-axis, the edges at its multiples).',
          'A drag across the plot enlarges a part of it, and a double click shows all of it again. **Export** at the top of the tab copies or saves the plot.',
        ],
      }],
      more: more('Ranking the fits', 'help-criteria'),
    },

    'fit:boot': {
      kicker: 'Fit', title: 'How sure a fit is',
      lead: 'The parametric bootstrap: one fit is taken as true, samples as large as the data are drawn from it, and each is fitted again in the same way.',
      sections: [{ choices: [
        ['p by the samples', 'The share of the samples that lie as far from their own fits as the data do from theirs. A small one says that the data are not like values from the family; a large one finds nothing against it. It allows for the parameters having been fitted to the same data, which **p by the table** does not.'],
        ['Standard error', 'The spread (SD) of the samples’ parameters and percentiles.'],
        ['95 % interval', 'The middle 95 % of them: how far another sample of this size could have moved the fit, were the family the right one.'],
        ['The band', 'In the **Cumulative** plot, the middle 95 % of the samples’ curves about the fit, which is drawn there after a run.'],
      ] }, { list: [
        `**samples**: from ${BOOT_MIN} to ${BOOT_MAX.toLocaleString('en')}; 999 gives p to about 0.01. The same seed gives the same result.`,
        'A run takes from a second to some minutes, by the size of the data and the family. It is thrown away when the data or the settings of the fit change.',
      ] }],
      more: more('How sure a fit is', 'help-boot'),
    },

    'fit:empirical': {
      kicker: 'Fit', title: 'Or no family',
      lead: 'The data as a distribution of their own, added to the list: interpolated between the sorted values, a kernel density, a histogram, or the empirical CDF itself.',
      more: more('Empirical distributions', 'help-empirical'),
    },

    /* ---- calculate ---- */
    'calc:prob': {
      kicker: 'Calculate', title: 'Probabilities',
      lead: 'For every distribution: P(X ≤ x), P(X > x), P(a < X ≤ b), the density (or probability) at x and the hazard rate at x.',
      sections: [{ list: ['The numbers start at the median and the quartiles of the selected distribution.', 'With **a** or **b** left empty the interval has no end on that side.', '**Shade a to b in the chart** opens the Chart tab with that area filled under the selected distribution’s density; the table there gives the probability of it for all of them.', 'For a discrete distribution the probability between is of the values above a and up to b.'] }],
      more: more('Calculations', 'help-calc'),
    },

    'calc:quant': {
      kicker: 'Calculate', title: 'Percentiles and intervals',
      lead: 'The values at the percentiles listed, and two intervals that hold the probability given.',
      sections: [{ choices: [
        ['central', 'The same probability left out on each side: from the (100 − c)/2 to the (100 + c)/2 percentile.'],
        ['shortest', 'The narrowest interval holding the probability: for a skewed distribution it moves towards the mode, and for a unimodal one it is the highest-density interval. Where the central one is as narrow as any, that one is given.'],
      ] }, { text: `Up to ${PCTS_MAX} percentiles, ${LISTED}` }],
      more: more('Calculations', 'help-calc'),
    },

    'calc:tail': {
      kicker: 'Calculate', title: 'Tails and expectations',
      lead: 'Means of parts of the distribution.',
      sections: [{ choices: [
        ['E[X | X > t]', 'The mean of the values above the threshold.'],
        ['E[X | X ≤ t]', 'The mean of the values up to it.'],
        ['E[(X − t)⁺]', 'The expected excess over the threshold, counting zero below it.'],
        ['value at level', 'The percentile at the level: the value at risk.'],
        ['mean beyond it', 'The mean of the values from that percentile up: the expected shortfall, or tail value at risk.'],
      ] }, { text: 'A mean that the tail makes infinite (a Pareto with α ≤ 1) is shown as ∞.' }],
      more: more('Calculations', 'help-calc'),
    },

    'calc:compare': {
      kicker: 'Calculate', title: 'Two distributions',
      lead: 'How two distributions differ.',
      sections: [{ choices: [
        ['P(X > Y)', 'The probability that a draw of X exceeds a draw of Y, drawn independently. Where the two can be equal, between discrete distributions or where both have tied values, P(X = Y) has a row of its own.'],
        ['Overlap', 'The area under the lower of the two densities (or the sum of the lower probabilities): 1 for the same distribution, 0 for two apart.'],
        ['K–S', 'The largest gap between the two cumulative curves.'],
        ['Wasserstein', 'The area between the cumulative curves: how far, on average, probability must be moved to turn one into the other.'],
        ['Hellinger', '√(1 − ∫√(f g)), from 0 (the same) to 1 (no overlap).'],
        ['Kullback–Leibler', 'The information lost when one is used for the other; not symmetric, and infinite when the second has no probability somewhere the first has some, or a tail that falls too fast for the first’s.'],
      ] }, { text: 'The overlap, Hellinger and Kullback–Leibler compare a density with a density or a probability with a probability; between a continuous and a discrete distribution they are shown as —.' }],
      more: more('Calculations', 'help-calc'),
    },

    'tab:sample': () => {
      const sm = app.state.sample;
      return {
        kicker: 'Tab', title: 'Sample',
        lead: 'n draws of each chosen distribution, by inverse transform: a number u between 0 and 1 becomes the value at probability u. The scheme decides the u’s; the seed makes the draws the same every time.',
        sections: [{
          heading: 'Scheme',
          choices: [
            [SCHEMES[0][1], 'Independent draws: what a Monte Carlo simulation takes. Its mean wanders from the distribution’s by about SD/√n.', sm.scheme === 'random'],
            [SCHEMES[1][1], 'One draw from each of n equally probable strata, at a random place in it, the strata in random order: the sample covers the whole distribution, tails included, and its mean is much closer to the distribution’s.', sm.scheme === 'lhs'],
            [SCHEMES[2][1], 'The same at the middle of each stratum: the sample is the n quantiles at (i − ½)/n, in random order. Nothing is random but the order.', sm.scheme === 'lhs-centred'],
            [SCHEMES[3][1], 'A low-discrepancy sequence (Joe and Kuo’s direction numbers), scrambled at random so that the seed matters. It fills the probabilities more evenly than random draws do, in every distribution and between them; it is balanced when n is a power of two.', sm.scheme === 'sobol'],
            [SCHEMES[4][1], 'A low-discrepancy sequence in a prime base for each distribution (2 for A, 3 for B, …), its digits scrambled at random.', sm.scheme === 'halton'],
          ],
        }, {
          list: [
            `**Draws of each**: from 1 to ${SAMPLE_MAX.toLocaleString('en')} for each distribution, ${SAMPLE_TOTAL_MAX.toLocaleString('en')} in all. Up to ${SAMPLE_AUTO_MAX.toLocaleString('en')} in all they are drawn by themselves when anything changes; above that, **Draw** takes them.`,
            '**Seed**: any whole number. Each distribution draws from a stream of its own made from the seed and its letter, so its draws do not change when another distribution is added, changed or left out. A sample is the same draws a Monte Carlo expression with that seed and scheme takes.',
            `In the two sequences the letter is also the dimension, ${LETTERS[0]} the first, so draws of several distributions taken together fill the space of their probabilities evenly; they have ${SEQUENCE_DIMENSIONS} dimensions, for the letters ${LETTERS[0]} to ${LETTERS[SEQUENCE_DIMENSIONS - 1]}.`,
            'The draws of different distributions are independent of each other, unless **Rank correlations** asks for more.',
            '**show in the chart** draws them there: a histogram behind each density, steps beside each cumulative curve (the chart’s **samples** box is the same setting).',
            'The table sets each statistic of the draws over the distribution’s own, below it. K–S D is the largest gap between the draws’ cumulative curve and the distribution’s, with its p-value: a low-discrepancy or Latin hypercube sample has a smaller D than a random one would, and so a p-value near 1.',
          ],
        }],
        more: more('Samples', 'help-sample'),
      };
    },

    'sample:corr': {
      kicker: 'Sample', title: 'Rank correlations',
      lead: 'Makes the draws of two distributions go together: 1 when the highest of one always comes with the highest of the other, −1 when it comes with the lowest, 0 when neither says anything of the other.',
      sections: [{ list: [
        'It is Spearman’s: the correlation of the ranks, so it means the same for a normal and for a very skewed distribution.',
        'The draws of each distribution stay the same ones; only which of them stand in the same row changes. The means, the percentiles and a Latin hypercube’s evenness are as they were.',
        'It holds for this tab’s draws and for every **Monte Carlo** of an expression: a sum of two that go together spreads more than one of two that do not.',
        'Beside each pair stands what its draws came out with: close to what was asked for, and closer with more draws.',
        'Pairs that contradict one another (A with B, B with C, A against C) are moved to the nearest that can all hold, and a line says what each got.',
        'A pair without a number counts as uncorrelated. Where that is what stands in the way of the others, the line says which number would let them hold.',
      ] }],
      more: more('Rank correlations', 'help-corr'),
    },

    'sample:out': {
      kicker: 'Sample', title: 'Saving the draws',
      lead: 'The draws as they were drawn, a column for each distribution, its name in the first row.',
      sections: [{ list: [
        '**Export** at the top of the tab copies them, a tab between columns, to paste into a spreadsheet; saves them as CSV with every digit; or saves an Excel workbook with the draws and a sheet of the settings and each distribution’s exact mean and SD.',
        '**Fit these** hands one distribution’s draws to the Fit tab: a way to see how well a sample of that size pins down its own family.',
      ] }],
      more: more('Samples', 'help-sample'),
    },

    'calc:mc': {
      kicker: 'Calculate', title: 'Monte Carlo of an expression',
      lead: 'An expression of the distributions’ letters, drawn many times, becomes a distribution of its own in the list, which is redrawn whenever a distribution it uses changes.',
      sections: [{ list: [
        'For example `A * B` for a product of two quantities, `A + B + C` for a sum, `max(A, B)` for the larger.',
        'The seed fixes the draws, and the scheme decides how evenly they cover each distribution: Latin hypercube, Sobol and Halton cover them far more evenly than simple random draws. The distributions are independent, unless the Sample tab asks for **rank correlations** between them.',
        'The expression, the number of draws and the seed can be changed afterwards in the distribution’s editor, which also shows which input matters most.',
      ] }],
      more: more('Monte Carlo of an expression', 'help-mc'),
    },
  };
}
