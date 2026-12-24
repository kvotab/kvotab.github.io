/* ==========================================================================
   FARF31.HTML: WHAT THE (i) BUTTONS SAY

   A topic for every (i) of the page, in the shape resources/js/kvot-info.js
   takes them; one that depends on the case is a function, asked each time
   its panel is opened or the page changes. `more` is the place in the Help
   that says the rest.
   ========================================================================== */
(function (F) {
  'use strict';

  const { state, fmt, C } = F;
  const more = (label, id) => ({ label, id });
  const p = () => state.kase.params, s = () => state.kase.settings;

  F.TOPICS = {
    'sec:case': {
      kicker: 'Section', title: 'Case',
      lead: 'Everything the calculation needs: the stream tube, the rock, the nuclides and what enters the tube. Start from an example, from FARF31’s own input files, or from a case saved here.',
      sections: [
        { heading: 'Files that can be dropped or opened', list: ['`in.dat`: the nuclides, their half-lives, which decays into which, which have a release', '`in.par`: the parameters, and Kd (and De) per element', '`in.ts`: what enters the tube', '`casename31.prm`: numerical settings', 'a case `.json` saved by this page', 'a table (`.csv`, `.txt`, `.xlsx`): releases into the tube, or stream tubes for the Variations tab', '`out.ts` or `out.response`: drawn over the run, to compare'] },
        { text: 'Several at once is fine: in.dat is read first, then in.par and in.ts. When one of them cannot be read, the case is left as it was. The files stay in the browser.' },
        { heading: 'Taking a case with you', list: ['**Save case** keeps everything about the case in one file', '**Copy link** gives a web address with the case in it: who opens it gets the case. The case is in the address itself and is not stored anywhere', '**FARF31’s files** writes in.dat, in.par, in.ts and the .prm'] },
      ],
      more: more('Files', 'help-files'),
    },
    'set:example': { kicker: 'Case', title: 'Built-in examples', lead: 'Made-up cases to try the page with. Their parameters are plausible, not taken from any safety assessment. The example takes the place of the case; Undo brings that back.' },
    'set:casename': { kicker: 'Case', title: 'Case name', lead: 'CASENAME in in.dat: one word. The files the page writes are named after it.' },
    'run:auto': {
      kicker: 'Run', title: 'Running, and undoing',
      lead: 'With “as I change” ticked, the case is run again a moment after every change. Without it, the results of the run before stay until Run is pressed, and the page says that they are old.',
      sections: [{ heading: 'Keys', list: ['`⌘ Enter` or `Ctrl Enter`: run', '`⌘ Z` or `Ctrl Z`: undo the last change of the case, a hundred steps back', '`⇧ ⌘ Z` or `Ctrl Y`: do it again'] }],
    },
    'sec:tube': {
      kicker: 'Section', title: 'Stream tube',
      lead: 'The flow path, described by the water’s travel time and a Peclet number instead of lengths and velocities, by how much rock surface the water sees, and, as an option, by sorption on that surface.',
      sections: [{ heading: 'Writing a number', text: 'A field takes a number as you write it: `1e-13`, `1.2e4`, `0,05`, `50 000`. After it there can be a unit other than the field’s own, which is then converted: `100 ka`, `1e-14 m²/s`, `3 cm`.' }],
      more: more('Numbers and units', 'help-numbers'),
    },
    'set:tw': { kicker: 'Stream tube', title: 'Travel time tw', lead: 'The groundwater travel time along the whole tube, in years (TW in in.par).', sections: [{ text: 'A negative value gives an empty output, as in FARF31: in a probabilistic calculation it marks a tube that does not reach the surface.' }] },
    'set:pe': { kicker: 'Stream tube', title: 'Peclet number', lead: 'vL/DL: advection over dispersion along the tube. The dispersion term is (tw/Pe) ∂²c/∂ζ². PECLET in in.par.', facts: [['Typical', '2 to 50'], ['Plug flow', '`inf`, when every nuclide exchanges with the matrix']], sections: [{ text: 'At high Peclet numbers the response to a pulse is a narrow peak at tw; the page’s saddle-point inversion stays accurate there, its alternative fixed Talbot contour does not above about 100.' }] },
    'set:aw': () => ({
      kicker: 'Stream tube', title: 'Flow-wetted surface',
      lead: 'The area of rock the flowing water touches, per volume of flowing water (ASPEC, 1/m). Its product with the travel time, the F-factor, governs how much the rock matrix holds back.',
      facts: [['aw now', `${fmt(C.effectiveAw(state.kase))} 1/m`], ['F-factor now', `${fmt(C.fFactor(state.kase))} a/m`]],
      sections: [{ choices: [
        ['aw', 'Give the surface; F = tw·aw follows, and changes with the travel time.', p().awMode === 'aw'],
        ['F-factor', 'Give F (a/m), as flow calculations usually deliver it; aw = F/tw follows, and in.par gets that.', p().awMode === 'F'],
      ] }],
      more: more('What the inputs mean', 'help-inputs'),
    }),
    'set:ka': () => ({
      kicker: 'Stream tube', title: 'Sorption on the fracture surfaces',
      lead: 'Linear, instantaneous sorption on the fracture walls, per element: Ka is the amount sorbed per m² of wall over the concentration in the water. The nuclide then moves through the flowing water retarded by Rf = 1 + Ka·aw, and decays in both phases; its daughters take up their own equilibrium.',
      facts: [['Unit', 'm (m³ of water per m² of surface)'], ['Set', 'per element, in the nuclide table (Input tab)'], ['In in.par', '`KA_XX`, the page’s own keyword'], ['Now', F.kaSummary()]],
      sections: [{ text: 'FARF31 has no sorption on the fracture surfaces: Ka = 0 (Rf = 1) is its model. An in.par with KA_ lines goes beyond FARF31’s format, so the page writes them only when some Ka is not zero.' }, { text: 'With plug flow (Pe = ∞) every member of a chain must have the same Rf: the chain then arrives, at the earliest, after Rf·tw.' }],
      more: more('The model', 'help-model'),
    }),
    'sec:matrix': { kicker: 'Section', title: 'Rock matrix', lead: 'The stagnant pore water beside the flowing water, reached by diffusion, where the nuclides sorb. R = ε + Kd·ρ is its capacity per volume, relative to water.', more: more('The model', 'help-model') },
    'set:eps': { kicker: 'Rock matrix', title: 'Porosity ε', lead: 'The matrix porosity (EPS): the whole capacity of the rock for a nuclide that does not sorb. A fraction, not a percentage; `0.18 %` is read as 0.0018.' },
    'set:rho': { kicker: 'Rock matrix', title: 'Rock density ρ', lead: 'Bulk density of the rock, kg/m³, which turns Kd into a retardation. FARF31 uses 2700 unless its casename31.prm sets RHOP.' },
    'set:de': () => ({
      kicker: 'Rock matrix', title: 'Effective diffusivity De',
      lead: 'The effective diffusivity of the matrix, in m²/a: per year, as FARF31 has it. Typed with its unit it can be per second: `1e-13 m²/s` becomes 3.16e-6.',
      sections: [{ choices: [
        ['SINGLE', 'One value for every nuclide (DE in in.par).', state.kase.diffusivity === 'SINGLE'],
        ['ELEMENT_SPECIFIC', 'One value per element (DE_XX), set in the nuclide table on the Input tab; the SR 97 extension of FARF31.', state.kase.diffusivity === 'ELEMENT_SPECIFIC'],
      ] }],
    }),
    'set:x0': { kicker: 'Rock matrix', title: 'Penetration depth x0', lead: 'How deep the nuclides can diffuse into the matrix (PENDEP, m): half the distance to the next flowing fracture, or the thickness of an altered layer. Beyond x0 there is no flux.', sections: [{ text: 'A thin matrix fills up: after a time of order x0²R/De it holds the nuclides in equilibrium with the water, and the matrix then acts as a plain retardation, Rf + aw·x0·R in all, on the travel time (Rf = 1 without fracture sorption). The Summary has both figures for every nuclide. Tick “infinitely deep” for the classical unbounded matrix.' }] },
    'sec:chain': () => ({
      kicker: 'Section', title: 'Nuclides',
      lead: 'The nuclides and their decay chains, with Kd, Ka (and De) per element and which of them enter the tube. Edited on the Input tab.',
      facts: [['Nuclides', String(state.kase.nuclides.length)], ['With a release into the tube', String(state.kase.nuclides.filter((n) => n.source).length)]],
      more: more('Nuclides and chains', 'help-nuclides'),
    }),
    'sec:num': { kicker: 'Section', title: 'Numerics and output', lead: 'How the transforms are inverted and where the output is given. The defaults need no attention: a field left empty has the page’s own value, which stands in it in grey.', more: more('Numerical inversion', 'help-inversion') },
    'set:method': () => ({
      kicker: 'Numerics', title: 'Laplace inversion',
      lead: 'How the unit responses are brought back from the Laplace domain.',
      sections: [{ choices: [
        ['saddle-point contour', 'A parabola through the saddle point of e^(st)T(s), trapezoidal rule with step halving. Ten or more digits, also on rising edges and at high Peclet numbers.', s().method === 'parabola'],
        ['Talbot’s fixed contour', 'The fixed-Talbot contour with 28 nodes, scaled out before fronts. Six or seven digits in ordinary cases, fewer above Pe = 100.', s().method === 'talbot'],
        ['de Hoog', 'The Bromwich line with the quotient-difference acceleration: a check more than a method; slower and less accurate far below a peak.', s().method === 'dehoog'],
      ] }, { text: 'FARF31 offers Talbot, BROMEX and the steamroller; a casename31.prm naming one of them sets the nearest here.' }],
      more: more('Numerical inversion', 'help-inversion'),
    }),
    'set:check': { kicker: 'Numerics', title: 'Check against a second method', lead: 'Recomputes a spread of samples of every unit response by another inversion method (de Hoog on the Bromwich line, or the saddle-point method when de Hoog is chosen) and reports the largest relative difference over values above 1e-6 of each peak on the Summary.' },
    'set:allResponses': { kicker: 'Numerics', title: 'Unit responses of every pair', lead: 'Also compute the responses the release does not need, such as the own response of a nuclide that has no release, as FARF31’s out.response lists them. Without it only pairs with a source are computed.' },
    'set:range': { kicker: 'Output', title: 'Output times', lead: 'Leave empty for the automatic range: from where the first response reaches 1e-10 of its peak after its release starts, to where the last has fallen below 1e-9 of its peak after its release ends, as far as 1e12 a; when that limit cuts a release short, the Summary says so.' },
    'set:grid': { kicker: 'Output', title: 'Output grid', lead: 'A logarithmic grid with this many points per decade, plus the release’s breakpoints, refined until linear interpolation between neighbouring points is within RELINT of every midpoint, up to the maximum number of points.', facts: [['Defaults', '20 per decade, RELINT 1e-3, 2500 points'], ['FARF31’s defaults', 'NPMIN 32, NPMAX 128, RELINT 1e-2']] },
    'set:bqmin': { kicker: 'Output', title: 'out.ts from BQMIN', lead: 'When writing out.ts, each nuclide’s block starts where its release first reaches this many Bq/a and ends where it last does, as FARF31 lays out its output. The table and the CSV keep every time.', facts: [['Default', '1e-3 Bq/a (FARF31’s)']] },
    'pane:release': {
      kicker: 'Release', title: 'Release from the stream tube',
      lead: 'The rate at which each nuclide leaves the tube. The daughters include what their parents produce on the way and their own release into the tube.',
      sections: [
        { heading: 'Units', text: 'mol/a, Bq/a, or Sv/a when the nuclides have a factor (Sv/Bq) on the Input tab. The sum of the nuclides can be drawn in Bq/a and Sv/a.' },
        { heading: 'What can be drawn with it', list: ['the releases into the tube, dashed', 'the run before, pale: what the last change did', 'files opened to compare with (an out.ts, a table), as rings; how far they are from the run is said below the chart', 'a line across, such as a limit: type `1e5` or `1e5 the limit`', 'a line down at a time, whose releases are then in the table below'] },
        { text: 'Tick a nuclide in the table below the chart to draw it or not. Drag across the chart to zoom in; **Whole chart** in its corner, or a double-click, goes back. Export has the numbers, the picture and out.ts.' },
      ],
      more: more('The Release tab', 'help-release'),
    },
    'pane:responses': { kicker: 'Unit responses', title: 'Unit response functions', lead: 'The release of nuclide i after a unit pulse (1 mol at t = 0) of nuclide j enters the tube, in 1/a. “U233 ← Am241” is the U-233 that leaves the tube after one mole of Am-241 entered it.', sections: [{ text: 'The colour is that of the nuclide that comes out, the dashes tell which ancestor went in. An out.response opened here is drawn over them as rings.' }, { text: 'The integral of a response is the fraction that leaves the tube; for i = j without decay and a finite matrix it is 1. Every run checks each integral against T(0) from the Laplace domain (or the part of it that has left by the response’s last time), and the status line and the Summary say so when one misses.' }], more: more('Responses, convolution and the output', 'help-convolution') },
    'pane:table': {
      kicker: 'Table', title: 'The release table',
      lead: 'The release of every nuclide at every output time, or at times of your own.',
      sections: [{ heading: 'Times of your own', text: 'A list, `1e4, 2e4, 1e5`, or ranges: `1e3..1e6/5` is five times to the decade, `0..1000:50` every fifty years. The releases are computed at just those times, not read off between others.' }],
      more: more('The Table tab', 'help-table'),
    },
    'pane:compare': {
      kicker: 'Compare', title: 'Runs beside each other',
      lead: 'Keep a run, change the case, and see the two over each other. Up to twelve runs are kept, with their cases, also when the page is closed; numbers from a file (an out.ts, a table) stay until then.',
      sections: [
        { list: ['**rate**: the releases', '**released**: how much has left the tube until then', '**ratio**: each run over the case as it is now'] },
        { text: 'Below the chart: the peaks side by side, and which inputs differ. **Take its case** makes the case of a kept run the page’s case again.' },
      ],
      more: more('Comparing runs', 'help-compare'),
    },
    'pane:vary': {
      kicker: 'Variations', title: 'Many runs of the case',
      lead: 'What the release does when the inputs are other than they are in the case.',
      sections: [
        { choices: [['One input over a range', 'A curve for each value, and the figure chosen against the value.'], ['Each input, up and down', 'Every input divided and multiplied by the same factor, one at a time: the ones that matter most come first.'], ['Random inputs', 'Every run draws its inputs from distributions: the spread of the release, percentiles, and which inputs it follows.'], ['A table of tubes', 'A run for every row of a table, such as the stream tubes of a flow calculation, and their weighted sum.']] },
        { text: 'The case itself is left as it is. **Take** in the list of runs gives it a run’s values.' },
      ],
      more: more('Variations', 'help-vary'),
    },
    'vary:figure': { kicker: 'Variations', title: 'The figure read off each run', lead: 'One number from each run, for one nuclide or the sum: the highest release, when that is, the release at a time you give, or how much has left the tube by the end of the output.', sections: [{ text: 'The releases are computed at 25 times to the decade over the whole range, and the highest release is found by itself. Changing the time is a new round of runs: a short one is made at once, a longer one when Run is pressed.' }], more: more('Variations', 'help-vary') },
    'pane:summary': { kicker: 'Summary', title: 'Summary', lead: 'The case as it was run, with what follows from it (R, Rf, the time in which the matrix fills), the peaks and amounts, what the page has to remark on the run, and the mass balance of every unit response.', sections: [{ text: 'Print gives these pages with the release drawn at their head.' }] },
    'pane:nuclides': () => ({
      kicker: 'Input', title: 'Nuclides',
      lead: 'One row per nuclide. “Decays into the next” makes the next row its daughter (IDAUGH); “Source” means a release of it enters the tube (ISOURC). A row that no row decays into starts a new chain.',
      sections: [
        { text: 'Kd, Ka and De are per element, by the first two characters of the name as FARF31 has it (U238 and U234 are both U2, the Key column): changing one row changes the others with the same key.' },
        { text: 'Ka (m) is the sorption on the fracture surfaces, an option of the page (FARF31 has none); leave it 0 for FARF31’s model.' },
        { text: 'The dose factor (Sv/Bq) is an option too: what a release is multiplied by to be drawn in Sv/a.' },
        { text: 'A half-life of `inf` makes a nuclide stable (the last member of a chain only). Cells copied from a spreadsheet can be pasted into the table, new rows with them; a heading over them says which column is which.' },
      ],
      more: more('Nuclides and chains', 'help-nuclides'),
    }),
    'dlg:chain': { kicker: 'Input', title: 'A nuclide, or its chain', lead: 'Half-lives and chains from ICRP Publication 107. Type a nuclide (`U238`, `Ra-226`, `Be10`); its decay chain follows, without the members that live shorter than the time given.', sections: [{ text: 'The model has chains without branches, so the chain follows the largest branch; a branch that would matter is said. Where the page has a half-life of its own for a nuclide, that is the one used.' }], more: more('Nuclides and chains', 'help-nuclides') },
    'pane:series': { kicker: 'Input', title: 'Release into the stream tube', lead: 'Per source, a series of time (a) and rate. Linear between the points, zero before the first and after the last; a time given twice makes a step.', sections: [{ heading: 'Three ways', list: ['Type or paste pairs, a pair to a line, with blanks or tabs between them; a table with a heading that names the nuclides gives several at once', 'Open a file: in.ts, a CSV, an Excel sheet, or an out.ts from another run', 'Build it from a shape'] }, { text: '**Next tube** takes what leaves this tube as what enters the next one, for a path in several parts.' }], more: more('What enters the tube', 'help-series') },
    'set:shape': { kicker: 'Input', title: 'Shapes', lead: 'A quick series, in the unit chosen above.', sections: [{ choices: [['constant', 'The same rate between two times.'], ['pulse', 'An amount, spread evenly over its duration.'], ['exponential decline', 'A rate that halves in every half-time.'], ['share of an inventory', 'Each year this share of what is left goes into the tube, and what is left decays: a slow leak, such as from a canister.']] }, { text: 'A decline is written as straight pieces, close enough to be within 1e-4 of the curve. “Add to it” sums the shape with the series already there.' }], more: more('What enters the tube', 'help-series') },
    'help:search': { kicker: 'Help', title: 'Searching the Help', lead: 'What is typed is looked for in every paragraph, list item, table row and heading.', sections: [{ list: ['Part of a word finds the word; capitals, accents and small digits make no difference', 'Several words must all be in one place, in any order', 'Words between double quotes are looked for as they stand: `"mass balance"`'] }, { text: 'Press a place in the list, or Enter for the next and Shift Enter for the one before. Esc empties the box.' }] },
  };
}(window.F31));
