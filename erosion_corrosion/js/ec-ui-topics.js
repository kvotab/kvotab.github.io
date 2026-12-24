/* ==========================================================================
   EROSION_CORROSION.HTML: WHAT THE (i) BUTTONS SAY

   kvot-info.js draws the button and the panel; this is what stands in it.
   The parameters' topics come from the engine's catalogue (ECModel.PARAMS:
   desc, info, optionInfo, unit, default, names), so a parameter added there
   has its (i) with no change here. A topic that tells a present value is a
   function, asked each time the panel is drawn.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, C, M, HS, H, R, state, fmt, count, numberText } = F;

  const more = (label, id) => ({ label, id });
  const paras = (x) => [].concat(x ?? []).filter(Boolean);
  /** The choices of a select of the page as a topic lists them, the chosen one marked; `what` explains each by its value. */
  const choices = (id, what) => Array.from($(id).options).filter((o) => what[o.value]).map((o) => [o.textContent, what[o.value], o.value === $(id).value]);
  const run = () => state.run;

  /* ----------------------------------------------------------------------
     The parameters
     ---------------------------------------------------------------------- */

  const FOR_GROUP = {
    rejection: more('Rejection', 'help-rejection'), buffer: more('Time to advective conditions', 'help-advective'), corrosion: more('Corrosion and the failure table', 'help-corrosion'),
    diffusive: more('The distributions', 'help-plots'),
  };
  const FOR_PARAM = {
    okFlagFiltering: more('Corrosion and the failure table', 'help-corrosion'), hCan: more('The distributions', 'help-plots'), nCanisters: more('Rejection', 'help-rejection'), pessAperture: more('Parameters', 'help-params'),
    rDepHole: more('Flow at the hole', 'help-flow'), dWater: more('Flow at the hole', 'help-flow'), w: more('Flow at the hole', 'help-flow'), flowConcFact: more('Flow at the hole', 'help-flow'),
  };

  function paramTopic(d) {
    const g = M.GROUPS.find((x) => x.id === d.group);
    const v = state.kase.params[d.key];
    const extra = paras(d.info);
    const lead = d.desc || extra.shift() || '';
    const sections = extra.length ? [{ text: extra }] : [];
    if (d.type === 'select') sections.push({ heading: 'Choices', choices: d.options.map(([val, label]) => [label, (d.optionInfo || {})[val] || '', v === val]) });
    const why = C.idle(state.kase, d.key);
    return {
      kicker: g.label, title: d.label, lead,
      facts: [
        ['Unit', d.type === 'number' || d.type === 'int' ? (d.unit === '−' ? '− (dimensionless)' : d.unit) : ''], ['Default', C.valueText(d.key, d.def)],
        ['Now', `${C.valueText(d.key, v)}${v !== d.def ? ' (changed)' : ''}${why ? `; ${why}` : ''}`], ['Name in Excel', d.xl ? `\`${d.xl}\`` : 'none'], ['Name in Python', d.py ? `\`${d.py}\`` : 'none'],
      ],
      sections, more: FOR_PARAM[d.key] || FOR_GROUP[d.group] || more('Parameters', 'help-params'),
    };
  }

  function groupTopic(g) {
    const items = M.PARAMS.filter((d) => d.group === g.id);
    const n = C.changed(state.kase).filter((d) => d.group === g.id).length;
    const extra = paras(g.info);
    const lead = g.about || extra.shift() || '';
    return { kicker: 'Section', title: g.label, lead, facts: [['Parameters', String(items.length)], ['Changed from the default', n ? String(n) : 'none']], sections: extra.length ? [{ text: extra }] : [], more: FOR_GROUP[g.id] || more('Parameters', 'help-params') };
  }

  /* ----------------------------------------------------------------------
     The data
     ---------------------------------------------------------------------- */

  const SULPHIDE = {
    HSForsmark: 'Forsmark groundwater, 46 values: 40 sulphide analyses and 6 below the detection limit, set to 10^−6.9 M. The PSAR base case, to the workbook’s digits.',
    HSLaxemar: 'Laxemar groundwater, 51 values: the distribution of the review version of the sulphide report, as the workbook holds it.',
    HSTest: 'The workbook’s table of ten values for the code test.',
    generic: 'A lognormal distribution drawn as the middles of equal shares, in place of the workbook’s one-point HSGeneric table. Its form and parameters appear under the list.',
    custom: 'Values of your own, typed or pasted under the list.',
  };

  /** The topic of one parameter of the generated distribution. */
  const drawn = (title, key, unit, lead, source, text) => () => ({
    kicker: 'Sulphide', title, lead, facts: [['Unit', unit], ['Default', numberText(HS.GENERIC_DEFAULTS[key])], ['Now', numberText(state.kase.hs.generic[key])], ['In the sources', source]],
    sections: text ? [{ text }] : [], more: more('Sulphide', 'help-sulphide'),
  });
  const LOGNORMAL = 'The mean and the standard deviation give those of the normal under it: σ² = ln(1 + (s.d./mean)²) and μ = ln(mean) − σ²/2.';

  /* ----------------------------------------------------------------------
     The tabs
     ---------------------------------------------------------------------- */

  const COUNT = {
    corrected: 'Each row counts 1/n of a canister, n the number of sulphide values, scaled by the canisters to normalise to over the accepted holes: the bars add up to the corrected mean of the Summary.',
    uncorrected: 'Each row counts 1/n of a canister: the bars add up to the mean number of failed canisters.',
    rows: 'Each row counts one: the bars add up to the rows of the failure table, which grow with the length of the sulphide table.',
  };
  const BY = {
    hs: 'The decade of the sulphide value behind each row: which part of the distribution the failures at each time come from. Over more than five decades the lowest are one.',
    hsq: 'The sulphide values that fail a canister, highest first, in as many groups as Divisions says, each giving the same share of the failures. A group cannot split a value: where single values give more than their share there are fewer groups, and the table under the chart says so.',
    hsp: 'The place of the value in the sulphide table, cut at the percentiles chosen: how probable the values are that give the failures. A value’s percentile is the share of the table below it, so with n values the highest lies at 100·(n − 1)/n, and a short table leaves its highest groups empty.',
    canister: 'The eight canisters with the largest part of the failures on their own, the rest together in grey.',
    none: 'One colour for every row.',
  };
  const DISTRIBUTION = {
    tAdv: 'The time to advective conditions of the accepted holes with a flowing fracture. The line is the assessment time.',
    tFail: 'When each accepted hole with a flowing fracture would have its canister corroded through, if it met the highest value of the sulphide table: also after the assessment time, which is the line.',
    erosion: 'The rate of the buffer loss model that is chosen. The lines: the loss that gives advection over the assessment time, and over the dilute part of it.',
    corrAdv: 'With the buffer eroded, at the fixed sulphide concentration. The lines: the copper thickness in 1,000,000 and in 100,000 years.',
    corrDiff: 'Through an intact buffer at the fixed sulphide concentration, with and without spalling (TR-10-66, equation 4-19a). The lines: the rate limited by diffusion in the buffer alone, and the copper thickness in 1,000,000 years.',
    qeq: 'The hydro model’s equivalent flow rate for an intact buffer, with and without the addition for a thermally spalled zone (TR-10-66, equations 4-9 to 4-12). The line is qlim.',
    velocity: 'v = U0·w/δ in the fracture that crosses the hole.',
    gradient: 'i = v·δ/T in the fracture that crosses the hole, with T from the transmissivity law chosen.',
    aperture: 'TRAPP as read from the hydro data.',
    tw: 'The advective travel time to the surface, of all holes and of those in the failure table: what the radionuclides of a failed canister meet.',
    f: 'The flow-related transport resistance, likewise.',
    hs: 'The sulphide table itself. The line is the lowest concentration that fails any canister in time.',
  };
  const FILTER = {
    all: 'Every hole of the realisation.', accepted: 'Not rejected by any criterion.', rejected: 'Rejected by at least one criterion; the column Rejected by names them.', flowing: 'A fracture crosses the hole and the water in it moves.',
    advective: 'tAdv before the assessment time.', failing: 'At least one sulphide value fails the canister in time, and the hole is not left out.', skipped: 'Left out of the failure table: rejected, unable to fail in time, or without a path to the surface.',
    edge: 'Not rejected by EFPC, two rows from a hole that is, on a fracture of the same length and aperture.',
  };

  function shares() {
    const by = state.hist.by;
    const what = by === 'hsp' ? 'percentile' : by === 'hsq' ? 'equal' : 'decade';
    const group = what === 'decade' ? 'decade' : 'group';
    return {
      kicker: 'Histogram', title: { percentile: 'The sulphide table by percentile', equal: 'The sulphide values in equal shares', decade: 'The sulphide decades' }[what],
      lead: { percentile: 'The sulphide table cut at the percentiles chosen, highest first.', equal: 'The sulphide values that fail a canister, in groups that each give the same share of the failures, highest first; under them the values that fail none.', decade: 'The sulphide table in decades of concentration, highest first.' }[what],
      sections: [
        { heading: 'Columns', list: [
          ...(what === 'percentile' ? ['`Percentiles`: the group, from its lower percentile to its upper one.'] : []),
          `\`[HS⁻]\`: ${what === 'decade' ? 'the decade, from 10^k to 10^(k+1) mol/L.' : 'the lowest and the highest value of the group, or its one value.'}`,
          `\`Values\` and \`Share of the values\`: how many of the values lie in the ${group}.`, `\`Share of the failures\`: the ${group}’s part of the bars, when they count failed canisters.`,
          '`Failed, corrected`: that part itself; the column adds up to the corrected mean.', `\`Rows\` and \`Canisters\`: the rows of the failure table with a value of the ${group}, and the canisters they are of. A canister that fails for a value fails for every higher one too.`,
        ] },
        { text: `The two shares side by side say how few of the values give the failures: a ${group} with a hundredth of the values can give most of them, and the bulk of the values none.` },
      ],
      more: more('The histogram', 'help-histogram'),
    };
  }

  const TOPICS = {
    'sec:case': () => ({
      kicker: 'The case', title: 'Cases',
      lead: 'Everything in this column but the hydro data is the case: the parameters, the sulphide, which particle is used, the size of the layout, the inflow list.',
      facts: [['Changed parameters', String(C.changed(state.kase).length || 'none')]],
      sections: [
        { heading: 'Its name', text: 'What the results, the files and the runs that are kept are called by. Without one the page describes the case: its buffer model, its sulphide and what else is changed.' },
        { heading: 'The menu', list: [
          '**Save case** makes a file of all settings with the names of the hydro files, not their data. **Open case…**, or dropping the file on the page, brings it back. It can also be the results of a run, an Excel file of the Python port, of the Excel model or of this page: the case is read out of it.',
          '**Copy link** copies an address that opens the page with these settings. The settings are in the address itself; nothing is stored anywhere. Hydro data are not in it.',
          '**PSAR settings** and **SR-Site settings** set every parameter as in that assessment. The sulphide, the hydro data and what belongs to them stay.',
        ] },
        { heading: 'A step back', text: 'The arrows beside Run undo a change of the case and do it again, a hundred steps back: also a case that was opened, or settings put back to their defaults.' },
      ],
      more: more('Cases, undo and links', 'help-cases'),
    }),
    'sec:hydro': () => ({
      kicker: 'Section', title: 'Hydro data',
      lead: 'The table of deposition holes from the hydrogeological modelling. Each table is a realisation, and all of them are evaluated with the same settings.',
      facts: [['Realisations', state.hydro.length ? String(state.hydro.length) : 'none loaded'], ['Holes', state.hydro.length ? fmt(state.hydro.reduce((a, h) => a + h.table.n, 0)) : '']],
      sections: [
        { heading: 'What is read', text: 'ConnectFlow tables as CSV or PTB, DarcyTools tables with particles or for the near field, Excel files with such tables on their sheets, and zip files of any of them. The content decides, not the name. A file can be dropped anywhere on the page.' },
        { heading: 'The list', text: 'A press on a line shows what was read. The lines under the list say what is doubtful in the data, in the colour of the accent, and what is merely good to know. The × takes a realisation out.' },
        { heading: 'More', text: '**Save as CSV** saves what was read, to be read again as the same; several realisations go into one zip file, which the page opens too. **Made-up layout** loads three realisations that are nobody’s, to try the page with.' },
        { heading: 'Where the data are', text: 'In this page and nowhere else. They are gone when it is closed; the settings are kept in the browser.' },
      ],
      more: more('Hydro data', 'help-hydro'),
    }),
    'set:particles': () => ({
      kicker: 'Hydro data', title: 'Particle of a hole',
      lead: 'A DarcyTools table has several particles released at each hole, each with its own path to the surface. The model takes one travel time tw, one transport resistance F and one OKFLAG a hole: this says from which.',
      facts: [['Default', H.PARTICLES[0][1]], ['Now', C.particlesText(state.kase.particles)]],
      sections: [
        { heading: 'Choices', choices: H.PARTICLES.map(([v, label]) => [label, {
          first: 'As the Python port does unless told otherwise. A hole whose first particle is lost counts as having no path to the surface, though another particle may have found one.',
          'first-valid': 'The first in the file that reached the surface.', min: 'Of those that reached the surface, the one that meets the least resistance on its way.', median: 'The median of tw and of F, each for itself, over the particles that reached the surface.', mean: 'The mean of tw and of F, each for itself, over the particles that reached the surface.',
        }[v], state.kase.particles === v]) },
        { text: 'It decides the F and tw of the failure table, and, with OKFLAG filtering on, which holes are left out. The flow at the hole and the time to failure do not hang on it.' },
      ],
      more: more('DarcyTools tables', 'help-darcytools'),
    }),
    'set:totalHoles': () => ({
      kicker: 'Hydro data', title: 'Holes in the layout',
      lead: 'How many deposition holes the whole layout has. A DarcyTools table lists only the holes with particles, and the normalisation counts every hole.',
      facts: [['Now', state.kase.totalHoles || 'as in the file']],
      sections: [{ text: ['The table is filled up with empty holes to this number. Left empty, the number is the one the file gives above its table (`Total DHs`), and where it gives none, the holes there are. A number smaller than the holes of the file is not used.', 'ConnectFlow tables list every hole, and are not touched by this.'] }],
      more: more('DarcyTools tables', 'help-darcytools'),
    }),
    'set:inflow': () => ({
      kicker: 'Rejection of deposition holes', title: 'Inflow list',
      lead: 'The holes to reject for high inflow to the open repository (R-09-19), as a list of their IDs.',
      facts: [['Loaded', state.kase.inflow ? `${state.kase.inflow.name}, ${count(state.kase.inflow.ids.length, 'ID')}` : 'none'], ['High inflow filtering', state.kase.params.highFlowFiltering ? 'on' : 'off']],
      sections: [{ text: ['A text file, one ID a line or separated by commas, semicolons or blanks. Lines that begin with `#` are skipped. A line of an ID and a 0 or a 1 is a flag: 1 rejects the hole, 0 does not.', 'The same IDs count in every realisation. The list belongs to the case: it is saved with it.'] }],
      more: more('A list of holes to reject', 'help-inflow'),
    }),
    'sec:hs': () => {
      let d = null;
      try { d = HS.describe(C.sulphide(state.kase).values); } catch (e) { d = null; }
      return {
        kicker: 'Section', title: 'Sulphide',
        lead: 'The distribution of the sulphide concentration in the water at the holes. Every accepted hole meets every value of the table, and each value that fails the canister in time is one row of the failure table.',
        facts: [['Distribution', C.sulphideName(state.kase)], ['Values', d ? fmt(d.n) : 'none'], ['Highest', d ? `${fmt(d.max, 3)} M` : ''], ['Mean', d ? `${fmt(d.mean, 3)} M` : ''], ['Lowest', d ? `${fmt(d.min, 3)} M` : '']],
        sections: [{ text: 'The mean number of failed canisters is the rows over the number of values: a hole gives the share of the distribution that fails it. A hole fails only for the values above its HSmin, so it is the high end of the distribution that decides the result.' }],
        more: more('Sulphide', 'help-sulphide'),
      };
    },
    'set:hsTable': () => ({
      kicker: 'Sulphide', title: 'Distribution of [HS⁻]', lead: 'Which table of sulphide concentrations the holes meet.',
      facts: [['Default', 'HSForsmark'], ['Now', C.sulphideName(state.kase)], ['Name in Excel', '`HSTabName`'], ['Name in Python', '`hs_tab_name`']],
      sections: [
        { heading: 'Choices', choices: choices('ecHsTable', SULPHIDE) },
        { heading: 'Values from a file', text: '**Open values…** reads a CSV, text or Excel file: every column of numbers in it is a series, named by its heading, and the series join the list. A unit in the heading, such as [mg/L], is understood; without one the page asks.' },
        { text: 'The highest value comes first, and the j-th failure time of a hole is that of the j-th highest value, as in the workbook and the Python port. The Python port’s HSForsmark is rounded to six digits, which moves its failure times by about a millionth.' },
      ],
      more: more('Sulphide', 'help-sulphide'),
    }),
    'set:hsUnit': { kicker: 'Sulphide', title: 'Unit of the file’s values', lead: 'The headings of the file do not say what unit its values are in. This does; the page keeps them in mol/L.', sections: [{ text: 'The line under it, with the highest and the mean value, shows whether it is the right one: sulphide in deep groundwater is mostly between 10^−7 and 10^−4 M. Milligrams are of sulphide counted as sulphur.' }], more: more('Sulphide', 'help-sulphide') },
    'set:hsKind': () => ({
      kicker: 'Sulphide', title: 'Form', lead: 'Which kind of lognormal distribution is generated.', facts: [['Default', 'shifted lognormal']],
      sections: [
        { heading: 'Choices', choices: choices('ecHsKind', { 'shifted-lognormal': 'A lognormal of the given mean and standard deviation, plus the shift: `_gen_hs_generic` of the Python port 2.4.', 'log10-normal': 'log10 [HS⁻] is normal with mean μ and standard deviation σ: `10^RiskNormal(−5.79757, 0.63849)` of the @Risk workbook.' }) },
        { text: 'Both are drawn as the quantiles at the middle of n equal shares, (k − ½)/n, so that the same parameters always give the same table. The Python port draws random numbers from a fixed seed and the workbook samples a Latin hypercube: both come near these.' },
      ],
      more: more('Sulphide', 'help-sulphide'),
    }),
    'set:hsMean': drawn('Mean', 'mean', 'M', 'The mean of the lognormal, before the shift is added.', '`hs_generic_mean` of the Python port 2.4', LOGNORMAL),
    'set:hsStd': drawn('Standard deviation', 'std', 'M', 'The standard deviation of the lognormal.', '`hs_generic_std` of the Python port 2.4', LOGNORMAL),
    'set:hsShift': drawn('Shift', 'shift', 'M', 'A concentration that is added to every value: the lowest the distribution can have.', '`hs_generic_shift` of the Python port 2.4', ''),
    'set:hsMu': drawn('μ', 'mu10', 'of log10 M', 'The mean of log10 [HS⁻], with [HS⁻] in mol/L.', 'the first argument of `RiskNormal` in the @Risk workbook', ''),
    'set:hsSigma': drawn('σ', 'sigma10', 'of log10 M', 'The standard deviation of log10 [HS⁻].', 'the second argument of `RiskNormal` in the @Risk workbook', ''),
    'set:hsN': drawn('Number of values', 'n', '', 'How many quantiles are drawn: the length of the generated table, up to 200,000.', '`hs_generic_n` of the Python port 2.4, 10,000 there', 'More of them resolve the high end better, where the failures come from. The table of failure times grows with it.'),
    'set:hsCustom': () => {
      const c = HS.parseCustom(state.kase.hs.customText, state.kase.hs.customUnit);
      return {
        kicker: 'Sulphide', title: 'Own list', lead: 'A table of sulphide concentrations of your own, in the unit beside it.', facts: [['Values read', fmt(c.values.length)], ['Left out', c.dropped ? String(c.dropped) : 'none']],
        sections: [{ text: 'With blanks, new lines, commas or semicolons between them; a column copied from Excel will do. A comma inside a number without a point, as in `1,2e-5`, is a decimal comma. What is no positive number is left out, and the line under the box says how many. The order does not matter.' }], more: more('Sulphide', 'help-sulphide'),
      };
    },
    'find:params': {
      kicker: 'The case', title: 'Finding a parameter', lead: 'Words of a parameter’s name or description, or its name in the workbook or the Python port: `MBuffAdv`, `flow_conc_fact`, “dilute”.',
      sections: [
        { heading: 'The ticks', list: ['**changed only** shows the parameters that are not at their defaults.', '**names in Excel and Python** writes under each what it is called there.'] },
        { heading: 'Fields', text: 'A number can have a unit after it, when it is not the one beside the name: `47 mm`, `1 Ma`, `0.5 L/d`. A decimal comma will do. The arrow ↺ puts a changed parameter back to its default. One that makes no difference to the case as it is says so.' },
      ],
      more: more('Numbers and units', 'help-numbers'),
    },
    'set:autoRun': () => ({
      kicker: 'Run', title: 'Run as I change', lead: 'With this on, the case is run a moment after anything in it is changed. Off, the results stay those of the run before, with a line above them that says so, until Run is pressed.',
      facts: [['Default', 'on'], ['Now', state.auto ? 'on' : 'off'], ['The last run took', run() ? `${fmt(Math.max(1, Math.round(run().ms)))} ms` : '']],
      sections: [{ text: 'Cmd+Enter, or Ctrl+Enter, runs too. Data that are opened, and cases, are run at once either way.' }, { heading: 'Undo', text: 'The arrows take the last change of the case back, and do it again; Cmd+Z and Shift+Cmd+Z, or Ctrl+Z and Ctrl+Y.' }],
      more: more('Cases, undo and links', 'help-cases'),
    }),

    'pane:summary': {
      kicker: 'Tab', title: 'Summary', lead: 'What the run comes to: the figures that matter most, how the holes fall away on the way to a failed canister, which criteria reject, and every key output of the workbook’s sheet “Info”.',
      sections: [
        { heading: 'From the holes to the failures', text: 'Each line is what is left of the one above it. With several realisations it is the mean, with the least and the most beside it.' },
        { heading: 'Corrected', text: 'The rejected holes are not used, and the canisters go into the accepted ones. So the numbers are scaled by the canisters to normalise to over the accepted holes, 6,000 canisters unless the parameter says otherwise.' },
        { heading: 'Keep this run', text: 'Puts the run beside others on the Compare tab.' },
        { heading: 'Export', list: ['**All results** is an Excel file with everything of the run: the settings, the key outputs, the failure table, the steps from the positions to the failures, the numbers against time, every hole of each realisation, and the sulphide table.', '**Key outputs** is their table as CSV, a column for each realisation.'] },
      ],
      more: more('What happens to each hole', 'help-holes'),
    },
    'pane:failures': () => ({
      kicker: 'Tab', title: 'Failure times', lead: 'A row for each hole and sulphide value that fails the canister within the assessment time: the workbook’s sheet “InputTrptCalcs”, which the radionuclide transport calculations start from.',
      facts: [['Rows', run() ? fmt(run().out.table.length) : 'not run yet']],
      sections: [
        { heading: 'Columns', list: [
          '`Index`: the row, by hole and then by falling sulphide.', '`tFail` = `tAdv` + `tCorr`: the time to advective conditions and the time to corrode through.', '`[HS⁻]` and `HS #`: the sulphide value, and its place in the table, highest first.',
          '`F`, `tw` and `q`: the transport resistance and travel time from the hydro data, and the flow through the eroded hole.', '`Edge`: the hole is an EFPC edge position.',
        ] },
        { text: 'A press on a heading sorts by it, another turns the order. A press on a hole’s ID opens the hole.' },
        { heading: 'Export', list: ['**This table** is the rows as they are chosen and sorted here, all of them and in full precision, as CSV.', '**All results**, an Excel file, has them twice: on the sheet Failure Data as the Python port writes them, in the columns Index, ID, DFN, tFail, F, tw and q, for what reads that; and on Failure Times with everything that is shown here.'] },
      ],
      more: more('Corrosion and the failure table', 'help-corrosion'),
    }),
    'pane:histogram': () => {
      const v = run() && F.histogramHas() ? F.histogramView() : null;
      return {
        kicker: 'Tab', title: 'Histogram', lead: 'When the canisters fail: the failure table as bars over time, with the sulphide values and the canisters behind them.',
        facts: [['Rows in the failure table', v ? fmt(v.h.nRows) : ''], ['Canisters that fail', v ? fmt(v.h.canisters.length) : ''], ['The bars add up to', v ? fmt(v.h.total, v.h.count === 'rows' ? undefined : 4) : '']],
        sections: [
          { heading: 'What a bar counts', text: ['A hole that fails for m of the n sulphide values has m rows, and each stands for 1/n of a canister: the chance that the hole meets that value. A longer sulphide table gives a canister more rows, not taller bars.', 'With several realisations a bar is the mean over them; one that counts rows has the rows of all of them.'] },
          { heading: 'Count', choices: choices('ecHistCount', COUNT) }, { heading: 'Colour by', choices: choices('ecHistBy', BY) },
          { heading: 'Time and bins', text: 'On the log axis the bins are equal in log time, counted from the assessment time; on the linear axis equal in time from 0. The last bin ends at the assessment time.' },
          { heading: 'Under the bars', list: [
            '**Failure time against [HS⁻]**: a curve for each canister that fails, from the highest value of the table down to its HSmin, where it meets the assessment time. At high concentrations it turns up towards tAdv, since the buffer has to go first.',
            '**The share of the sulphide values** at or above each concentration, with a dot for each canister at its HSmin: the share there is its chance of failing.',
          ] },
          { heading: 'The legend', text: 'Each name has its colour’s share of the bars. A press hides it, a double press shows it alone.' },
        ],
        more: more('The histogram', 'help-histogram'),
      };
    },
    'pane:decades': shares,
    'pane:canisters': {
      kicker: 'Histogram', title: 'The canisters that fail', lead: 'A row for each canister with rows in the failure table, however many sulphide values fail it.',
      sections: [{ heading: 'Columns', list: [
        '`Share of [HS⁻] values`: the part of the sulphide table that fails it in time, which is its chance of failing.', '`Failed, corrected`: its part of the corrected mean. The column adds up to that.', '`Earliest failure` and `Latest failure`: at the highest value, and at the lowest that fails it in time.',
        '`HSmin`: the concentration that fails it exactly at the assessment time.', '`tAdv` and `Qeq`: when its buffer is gone, and the equivalent flow rate after that.', '`Edge`: an EFPC edge position.',
      ] }, { text: 'A press on a heading sorts by it, one on an ID opens the hole.' }],
      more: more('The histogram', 'help-histogram'),
    },
    'pane:time': {
      kicker: 'Tab', title: 'Against time', lead: 'How the failures and the advective positions add up from closure to the assessment time. Every step is where it happens.',
      sections: [
        { heading: 'The three charts', list: ['**Failed canisters, corrected mean**: the failure times before t over the number of sulphide values, scaled to the canisters.', '**Canisters that fail at the highest sulphide**: the holes that would have failed by then if each met the highest value; not scaled.', '**Advective positions**: the holes whose buffer is gone by then.'] },
        { text: 'With several realisations the thick line is their mean, and **each realisation** draws them as thin lines behind it. What is said at the pointer has the least and the most too.' },
        { heading: 'At the times', text: 'The table under the charts has the numbers at the decades up to the assessment time, or at times of your own: `1e5 2e5`, `200 ka`, or steps, `1e5..1e6:1e5`.' },
      ],
      more: more('Corrosion and the failure table', 'help-corrosion'),
    },
    'pane:distributions': () => ({
      kicker: 'Tab', title: 'Distributions', lead: 'How a quantity is spread over the deposition holes: the share of them that are below each value.',
      sections: [
        { heading: 'Show', choices: choices('ecDistWhich', DISTRIBUTION) },
        { heading: 'Reading it', text: ['The shares are of all the holes. A hole that no flowing fracture crosses has a flow and a rate of 0, and the curve starts at the share of those. Where there is a dashed line too, it is the same after rejection: the rejected holes have 0 as well. In both of them so does a hole in a deformation zone (FPC = 2), as in the workbook.', 'Of the time to advective conditions and the failure time it is the other way: a hole that never comes to that is not below any time, and the curve ends at the share of those that do. Of the travel time and the transport resistance the shares are of the holes that have one.', '**share at or above** turns it round, and with **log share** the few holes at the high end show. With several realisations their holes are pooled, or one of them is shown.'] },
        { heading: 'The table', text: 'Under the chart: how many holes have a value; the least of those values, the most, the median and the 5 and 95 % between them; and how many lie beyond each line of the chart, or before it where it is a time.' },
      ],
      more: more('The distributions', 'help-plots'),
    }),
    'pane:holes': () => ({
      kicker: 'Tab', title: 'Holes', lead: 'Every hole of a realisation, in a table or on a map, and one of them at a time from its flow to its failure.',
      sections: [
        { heading: 'Table', text: 'All numbers the calculation has of each hole: the workbook’s sheet “Calc”. A press on a heading sorts by it, one on an ID opens the hole.' },
        { heading: 'Show', choices: choices('ecHoleFilter', FILTER) },
        { heading: 'Map', text: 'The holes where they are, when the data have coordinates. The colour is what becomes of each, and the list under the map counts them and draws each kind or not; or it is one of their numbers. A press on a hole opens it.' },
        { heading: 'One hole', text: 'The calculation step by step, with every number and what it is compared with, and the copper that is left against time for some of the sulphide values. **Previous** and **Next** go through the holes of the table, as it is filtered and sorted. The hole that comes up first is the one with the largest chance of failing.' },
      ],
      more: more('What happens to each hole', 'help-holes'),
    }),
    'pane:compare': {
      kicker: 'Tab', title: 'Compare', lead: 'Runs beside each other. **Keep this run** puts the run shown among those kept; the run of the case as it is now always stands with them.',
      sections: [
        { heading: 'Key outputs', text: 'One of the outputs for every run: the dot is the mean over the realisations, the line goes from the least to the most.' }, { heading: 'Against time', text: 'The corrected mean of failed canisters of the runs that are ticked, eight at most.' },
        { heading: 'The lists', text: 'The first has the outputs, the second the settings that are not the same in all of the runs. A run can be given another name; **Take its case** makes its settings the case again. The hydro data have to be loaded for that.' },
        { heading: 'Open results…', text: 'Workbooks with the results of runs, as the Excel model, the Python port and this page write them, many at a time; they can also be dropped on the page. When the run that is shown has the same settings, sulphide and hydro data, the failure times of the two are held against each other, hole by hole, and the line under the table says how far they agree.' },
        { heading: 'What is kept', text: 'The settings and the results, in this browser, up to forty runs. The hydro data are not kept.' },
        { heading: 'Export', text: '**Cases and results** is an Excel file of three sheets: the cases with their settings; their results, with the least, the mean and the most; and the corrected mean against time. Each of the three is there as CSV as well.' },
      ],
      more: more('Comparing runs', 'help-compare'),
    },
    'pane:vary': {
      kicker: 'Tab', title: 'Variations', lead: 'The case run many times with something changed, to see what the answer hangs on.',
      sections: [
        { heading: 'What is varied', list: ['**One input** over several values: a list, `0.25 0.5 1`, or steps, `1..5:0.5` for every half and `1e-6..1e-4/4` for four to the decade. A second input gives a line for each of its values.', '**Each in turn**: every uncertain number, one at a time, lower and higher.', '**Usual variants**: a criterion off, a pessimistic assumption, another model, thinner copper.'] },
        { text: 'The settings on the left stay as they are. The runs are of the case as it was when Run was pressed.' },
      ],
      more: more('Variations', 'help-vary'),
    },
    'vary:figure': {
      kicker: 'Variations', title: 'What came out', lead: 'One key output of all the runs in the chart, and all of them in the table under it.',
      sections: [
        { heading: 'One input', text: 'The dots are the runs, each the mean over the realisations; with one line the band goes from the least to the most. The dotted line is the value the input has in the case.' },
        { heading: 'Each in turn', text: 'A bar goes from the answer of the case to that with the input lower or higher; at its end stands what the input was. The longest are on top.' },
        { heading: 'Usual variants', text: 'A dot for each, and the dotted line at the case.' },
        { heading: 'The table', text: '**Take it** makes the case of that run the case of the page.' },
      ],
      more: more('Variations', 'help-vary'),
    },
    'help:search': { kicker: 'Help', title: 'Finding in the Help', lead: 'Two letters or more: the places that have all the words, the headings first. A word finds longer ones that begin with it.', sections: [{ text: 'Enter goes to the next place, Shift+Enter to the one before, Esc empties the field.' }] },
  };
  for (const g of M.GROUPS) TOPICS[`sec:${g.id}`] = () => groupTopic(g);
  for (const d of M.PARAMS) TOPICS[`p:${d.key}`] = () => paramTopic(d);

  F.TOPICS = TOPICS;
}(window.EC));
