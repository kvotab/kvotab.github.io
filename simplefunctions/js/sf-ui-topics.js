/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: WHAT THE (I) BUTTONS SAY

   One text to each: every section and setting of the panel and every tab.
   resources/js/kvot-info.js puts the buttons where the page has a
   .kvot-info-slot and shows the text at the right; it takes plain text, with
   `code` and **bold**. A topic whose text hangs on what is set is a function.

   `more` names the part of the Help that says the rest, by its id.
   ========================================================================== */
/* global SFCase */
(function (ui) {
  'use strict';

  const { state, count, many } = ui;
  const more = (label, id) => ({ label, id });

  /* ---------------------------------------------------------------------
     The panel
     --------------------------------------------------------------------- */
  ui.addTopics({
    'sec:water': {
      kicker: 'Section', title: 'Groundwater',
      lead: 'The waters the realisations draw from. One row is one water; every realisation takes one, and all elements of that realisation see the same water.',
      sections: [
        { heading: 'Columns', list: ['`pH`, taken as −log [H⁺]', '`Ca`, `Cl`, `Na`, `SO4`: totals', '`HCO3-`: the free ion. An alkalinity or a total inorganic carbon is worked out to it', '`IS`: the ionic strength. Worked out from the ions where the table has none', '`Mg`, `K`, `Si`: where there are any', '`Eh` and `Fe`: for Version A'] },
        { heading: 'Units', text: 'mol/kg, mmol/L, mg/L, meq/L and others are read from the headings, or from a row of units under them. Where something has to be guessed, a box shows what each column was taken for before the table is used.' },
        { heading: 'Files', text: 'CSV or text, an Excel workbook, or cells pasted from a spreadsheet. A file can be dropped anywhere on the page. It stays in the browser.' },
      ],
      more: more('Groundwater tables', 'help-water'),
    },
    'set:example': {
      kicker: 'Groundwater', title: 'Built-in examples',
      lead: 'Published waters to begin with, from TR-10-61.',
      sections: [{ choices: [
        ['Waters in the tool’s range', 'Six of the reference waters below: those with an ionic strength up to 0.2 mol/kg and a pH between 6 and 11.', state.example === 'tr1061range'],
        ['Reference waters', 'The 12 of table A-1: Forsmark, Laxemar, Äspö, Finnsjön, Gideå, Grimsel, the most saline of Laxemar and of Olkiluoto, cement pore water, the Baltic, the ocean, and the most saline upconing under a glacier. The more reducing Eh where two are given, and 1e-20 for silicon, which the table does not have.', state.example === 'tr1061'],
        ['Example water', 'The one of table 3-1: pH 6, Eh −143 mV, I 0.19. With Version A it gives the solubilities and the controlling solids of table 3-2.', state.example === 'tr1061ex'],
      ] }],
      more: more('The built-in waters', 'help-examples'),
    },
    'set:addMg': {
      kicker: 'Groundwater', title: 'Add Mg to Ca',
      lead: 'The Simple Functions have no magnesium. SR-Site added it to the calcium, and so does this page while the box is ticked.',
      sections: [{ text: 'Magnesium then binds sulphate and carbonate as calcium does. Untick it for a table whose calcium has the magnesium in it already, or to see what the magnesium does. In the strength worked out from the ions and in the charge balance it counts either way.' }],
      more: more('Columns and units', 'help-columns'),
    },
    'set:version': () => ({
      kicker: 'Groundwater', title: 'Redox and iron',
      lead: 'Where the redox state and the free Fe(II) of the water come from.',
      sections: [{ choices: [
        ['Version B: magnetite/goethite', 'The water has reacted with the corrosion products of the insert. pO₂ is that of the magnetite/goethite boundary at the pH of the water, about 10⁻⁸³ bar, the Eh follows, and [Fe²⁺] is what goethite allows. As in SR-Site and the PSAR. Eh and iron in the table are not used.', state.options.version === 'B'],
        ['Version A: from the table', 'The water as it was sampled: pO₂ from its Eh, and [Fe²⁺] from its total iron. Every water has to have both.', state.options.version === 'A'],
      ] }, { heading: 'Keep in mind', text: 'In Version B log [Fe²⁺] is about 12 − 2 pH: 0.01 mol/kg at pH 7 and 0.1 at pH 6.5. Such a water would precipitate siderite, and its iron takes sulphate into complexes. The One water tab shows [Fe²⁺] and how far siderite is oversaturated.' }],
      more: more('The water: free ligands and the redox state', 'help-ligands'),
    }),

    'sec:sampling': {
      kicker: 'Section', title: 'Sampling',
      lead: 'How many realisations, which water each of them takes, and whether the equilibrium constants are drawn within their uncertainties.',
      sections: [{ text: 'A constant with an uncertainty is drawn from a normal distribution about its value, with ΔlogK/2 as the standard deviation, independently of the others. Each constant has its own stream of random numbers, by its name and the seed: to change one leaves the draws of all the others as they were, so that two runs can be compared realisation by realisation.' }],
      more: more('The sampling', 'help-sampling'),
    },
    'set:n': {
      kicker: 'Sampling', title: 'Realisations',
      lead: 'How many times the whole calculation is done, each time with a water and a set of constants of its own.',
      facts: [['SR-Site and the PSAR', '6,916'], ['At the most', count(SFCase.MAX_N)]],
      sections: [{ text: 'Seven thousand take a fraction of a second. How well a percentile is known from them can be read on the Summary tab, by its **95 % limits**. Of a long run the constants of the first 26,000 realisations are kept, for the sensitivities.' }],
      more: more('Percentiles and how well they are known', 'help-percentiles'),
    },
    'set:seed': {
      kicker: 'Sampling', title: 'Seed',
      lead: 'Any whole number. The same seed, data and settings give the same realisations, here and in any other browser.',
      sections: [{ text: 'To see how much of a result is chance, run again with another seed. The random numbers are not those of @Risk: the distributions agree with SR-Site’s and the PSAR’s, the single realisations do not.' }],
    },
    'set:draw': () => ({
      kicker: 'Sampling', title: 'Groundwater draw', lead: 'Which water of the table each realisation takes.',
      sections: [{ choices: [
        ['At random, with replacement', 'Any water, any number of times, as in the SR-Site workbooks. With the Latin hypercube the draws are spread evenly over the table.', state.run.draw === 'randrep'],
        ['At random, without replacement', 'Each water once at the most, in random order. There have to be as many waters as realisations.', state.run.draw === 'randnorep'],
        ['In table order', 'The first, the second and so on, and round again: with as many realisations as waters, each of them once.', state.run.draw === 'inorder'],
        ['One water only', 'The same in every realisation. The spread is then that of the constants alone.', state.run.draw === 'fixed'],
      ] }],
      more: more('The sampling', 'help-sampling'),
    }),
    'set:lhs': {
      kicker: 'Sampling', title: 'Latin hypercube',
      lead: 'The range of each constant is cut into as many equally likely parts as there are realisations, and one value is drawn from each part, in random order. @Risk samples so.',
      sections: [{ text: 'Percentiles near the middle are then steadier than from plain random draws. Unticked, every draw is by itself.' }],
    },
    'set:varyTD': {
      kicker: 'Sampling', title: 'Sample the equilibrium constants',
      lead: 'Unticked, every constant has its nominal value and the spread comes from the groundwater alone.',
      sections: [{ text: '**Split the variability** on the Summary tab does both halves at once: the groundwater alone, and the constants alone in one water.' }],
      more: more('Groundwater or constants', 'help-split'),
    },

    'sec:data': () => {
      const plan = ui.plan();
      const n = ui.edits().length;
      return {
        kicker: 'Section', title: 'Thermodynamic data',
        lead: 'The reactions, constants and uncertainties, and the solids each element may form. They are SR-Site’s unless changed on the Data tab.',
        facts: [['Elements', String(state.data.elements.length)], ['Constants with an uncertainty', plan ? String(plan.params.filter((p, i) => plan.sigma[i] > 0).length) : '–'], ['Changed', n ? many(n, 'entry', 'entries') : 'nothing']],
        sections: [{ text: '**Save** writes the data to a file, your changes with them, and **Open** reads such a file. What you change is also kept in this browser until you go back to SR-Site’s.' },
          { heading: 'The five boxes', text: 'The SR-Site workbooks were written by hand and differ from their own reactions in a few places. With no box ticked the page calculates as they did; each box puts one of these right.' }],
        more: more('The thermodynamic data', 'help-data'),
      };
    },
    'set:reactionTerms': {
      kicker: 'Thermodynamic data', title: 'Every term from the reactions',
      lead: 'The workbooks have each activity term and each dependence on a ligand written out by hand. Four of them are not what their reaction gives. Ticked, all four are taken from the reactions.',
      sections: [{ list: ['SmOHCO₃(s): the H⁺ is left out of the activity term, 0.10 log units at I = 0.1', 'NiCO₃·5.5H₂O(s): the 5.5 H₂O are left out, 0.03 log units', 'PaO₂OH(aq): +2 q₀ where the reaction gives 0, 0.01 log units', '(UO₂)₂CO₃(OH)₃⁻: [CO₃²⁻] to the third power for its one carbonate'] }],
      more: more('Where the SR-Site workbooks differ', 'help-srsite'),
    },
    'set:poly': {
      kicker: 'Thermodynamic data', title: 'Count a polynuclear complex by its metal atoms',
      lead: 'A complex of two or three uranium atoms adds to the total uranium once in the workbooks. Ticked, it adds two or three times over.',
      sections: [{ text: 'Under the reducing conditions of Version B there is next to nothing of these complexes and the difference cannot be seen.' }],
      more: more('Where the SR-Site workbooks differ', 'help-srsite'),
    },
    'set:raoh': {
      kicker: 'Thermodynamic data', title: 'Sample Ra(OH)⁺ once',
      lead: 'The workbooks draw this constant as a normal distribution within a normal distribution within a normal distribution, which is one with √3 times the spread. Ticked, it is drawn once, as all others are.',
      sections: [{ text: 'There is so little Ra(OH)⁺ in any groundwater that the solubility of radium does not change.' }],
      more: more('Where the SR-Site workbooks differ', 'help-srsite'),
    },
    'set:eh': {
      kicker: 'Thermodynamic data', title: 'Eh with RT ln10/F = 0.05916 V',
      lead: 'The workbooks take 0.059 V for RT ln10/F when they work out the Eh of the magnetite/goethite boundary, and 59.16 mV when they turn it back into pe. That puts log pO₂ some 0.08 off. Ticked, both are 0.05916 V.',
      sections: [{ text: 'It has no effect in Version A, where the Eh is the table’s.' }],
      more: more('Where the SR-Site workbooks differ', 'help-srsite'),
    },
    'set:analogue': {
      kicker: 'Thermodynamic data', title: 'Cm drawn with the Am numbers',
      lead: 'The curium constants are the americium constants, taken over by analogy, but the workbooks draw them apart: in one realisation americium may have a high constant and curium a low one for what is a single uncertain number. Ticked, each curium constant takes the random numbers of the americium constant of the same reaction.',
      sections: [{ text: 'The distribution of either element stays as it is. What changes is how the two go together, which matters where a transport calculation samples both. In one water their rank correlation is then between 0.2 and 1, by the water, and about 0 without: americium has a solid that curium has not, NaAm(CO₃)₂·5H₂O(s). **Between elements** on the Sensitivity tab shows it.' }],
      more: more('Where the SR-Site workbooks differ', 'help-srsite'),
    },

    'sec:output': {
      kicker: 'Section', title: 'Output',
      lead: 'How the solubilities are shown and written. The calculation is in mol/kg of water whichever unit is chosen; a cubic metre of water is taken for 1000 kg.',
    },
    'set:limit': {
      kicker: 'Output', title: '“Not solubility limited” above',
      lead: 'Where a solubility comes out above this, the concentration will be decided by how much of the element there is and not by a solid. The workbooks said “No solubility limited” above 0.01 mol/kg.',
      facts: [['In the workbooks', '0.01 mol/kg']],
      sections: [{ text: 'The value itself stays in the results, as it did there. The Summary has a column with the share of the realisations above the limit where there are any.' }],
      more: more('One element', 'help-element'),
    },
    'set:decimal': {
      kicker: 'Output', title: 'Decimal mark in CSV and copies',
      lead: 'How numbers are written in the CSV files and in what is copied for a spreadsheet. An Excel set to a language with a decimal comma, such as Swedish, takes 0.5 for a text or a date.',
      sections: [{ text: 'With the comma the cells of a CSV file are parted by semicolons. Excel files hold numbers and need no choice. Files that are opened here are read either way.' }],
    },

    'side:case': {
      kicker: 'Case', title: 'A case, saved or handed on',
      lead: 'Everything a run is made from: the settings, the groundwater and what is changed in the thermodynamic data. Not the results, which the same case gives again.',
      sections: [
        { heading: 'To a file', text: 'Whatever there is in it. Open it here, or drop it on the page, and it runs.' },
        { heading: 'As a link', text: 'The case is in the address itself, after the #, which a browser does not send to the server. One or two hundred waters fit; a longer table is left out and only named, and the page says so.' },
        { heading: 'Without doing anything', text: 'This browser keeps the settings and the changes in the data between visits. Your own groundwater table it keeps until this tab is closed, and runs and references until the page is left.' },
      ],
      more: more('What is kept, and where', 'help-kept'),
    },
  });

  /* ---------------------------------------------------------------------
     The tabs
     --------------------------------------------------------------------- */
  ui.addTopics({
    'pane:summary': {
      kicker: 'Summary', title: 'The run, element by element',
      lead: 'For each element its range on one axis for them all, the percentiles, and the solids that control it with how often each does.',
      sections: [
        { heading: 'Reading a line', list: ['The bar: the thick part is P25 to P75, the thinner P5 to P95, the line the least to the largest, the mark P50.', 'The solid that controls is the one with the lowest solubility in that realisation.', 'A heading sorts by its column. A press on an element shows its distribution.'] },
        { heading: '95 % limits', text: 'How well a percentile is known from this many realisations: another run of the same size would put it between the two in 95 of 100. Plain random draws are assumed; with the Latin hypercube the middle ones are known better than that.' },
        { heading: 'Split the variability', text: 'Runs twice more, the groundwater alone and the constants alone in the water of the One water tab, and sets the three spreads side by side: whether to work on the groundwater or on the constants to know an element better.' },
        { heading: 'Keep this run', text: 'Lays it aside to compare later ones with, on the Compare tab and in the charts of Distributions.' },
      ],
      more: more('What each tab shows', 'help-output'),
    },
    'pane:dist': {
      kicker: 'Distributions', title: 'Distributions of the solubility',
      lead: 'The realisations of one element, or of all of them on one axis.',
      sections: [
        { heading: 'By controlling solid', text: 'The histogram in the colours of the solids. Where two solids far apart take turns, as for uranium in some waters, there are two humps, and one distribution fitted to both describes neither.' },
        { heading: 'Fitted distribution', text: 'A normal and a skew-normal distribution of log₁₀ S, by maximum likelihood. The skew-normal is taken where its Akaike criterion is the lower by more than 2. How far its curve is from the run’s is said under the chart. **Export** writes the fits of all elements.' },
        { heading: 'Reading off', text: 'Under the chart: the share above a solubility that you type, and a percentile with its 95 % limits.' },
        { heading: 'Beside it', text: 'Runs that are kept and a reference that is open are drawn as lines over the same bins.' },
      ],
      more: more('What each tab shows', 'help-output'),
    },
    'pane:sens': {
      kicker: 'Sensitivity', title: 'What the solubilities follow',
      lead: 'Spearman’s rank correlation of log S with every constant that was sampled and every property of the water that was drawn. Near 1 or −1 the solubility goes up or down with that input and hardly with anything else; near 0 it does not follow it.',
      sections: [
        { heading: 'One element', text: 'The inputs in order of strength. A press on one shows the realisations against it, and a press on a point shows that realisation on the One water tab.' },
        { heading: 'All elements', text: 'The properties of the water as a coloured table, and the four strongest constants of each element.' },
        { heading: 'Between elements', text: 'How the solubilities go together. A transport calculation that draws each element by itself loses this.' },
        { heading: 'Keep in mind', text: 'The properties of the water follow each other: a saline water has more of everything. Their correlations can therefore not be added up. Those of the constants nearly can when the water is one and the same.' },
      ],
      more: more('Rank correlations', 'help-rank'),
    },
    'pane:samples': {
      kicker: 'Samples', title: 'The realisations',
      lead: 'Every realisation with the water it drew, sorted by any column. A press on its number shows its water and its constants on the One water tab.',
      sections: [{ heading: 'Files', list: ['**CSV** and **Excel**: the water, the solubility of every element and the solid that controls.', '**MATLAB, CSOL**: a struct array `CSOL(1×N)` with one field to an element, in mol/kg, as the files of SR-Site and the PSAR are laid out. Those also had 1e17 for the elements that no solid limits; the second of the two entries writes them too.', '**JSON**: to open here later as a reference.', '**Sampled constants**: log K° of each realisation, for a sensitivity analysis of your own.'] }],
      more: more('What each tab shows', 'help-output'),
    },
    'pane:compare': {
      kicker: 'Compare', title: 'The run beside another',
      lead: 'P5, P50 and P95 of both, element by element, how far they are apart, and what was set otherwise.',
      sections: [
        { heading: 'A run that is kept', text: 'Keep the run, change something, run again. Up to eight are kept while the page is open, three of them in the charts at a time. **Take its settings** puts the options and the sampling of a kept run back in the panel.' },
        { heading: 'A reference', list: ['MATLAB: SR-Site’s and the PSAR’s `CSOL`, a struct of vectors, or vectors named after the elements', 'HDF5: one dataset to an element', 'CSV or Excel: one column to an element', 'JSON: results written on the Samples tab'] },
        { heading: 'KS distance and p', text: 'The distance is the most the two cumulative curves are apart, and p how often two samples of one distribution would be that far apart by chance. At 0.05 or more they can be the same.' },
      ],
      more: more('Comparing', 'help-compare'),
    },
    'pane:water': {
      kicker: 'One water', title: 'One water, looked at closely',
      lead: 'All that is calculated for one composition: the redox state and the free ions, the solubility of every element with the solid that controls it, and one element taken apart into its solids, its species and the constants its uncertainty comes from.',
      sections: [
        { heading: 'Trying things', text: 'Change any number of the water. A column then says how much higher each element comes out than in the table’s water. The Sweep tab starts from the water as it stands here.' },
        { heading: '± 2σ', text: 'From how log S moves with each constant times that constant’s uncertainty, the controlling solid held. The same confidence as ΔlogK has. TR-10-61 gives values 2.3 times smaller; the Help says why.' },
        { heading: 'The next, above by', text: 'The solid that would control if the first were not there, and how many log units higher it lies: how far the constants or the water have to move before it takes over.' },
        { heading: 'A realisation', text: 'Come here from Samples or from a point on the Sensitivity tab and the constants are those of that realisation, with the difference to the nominal ones in a column.' },
      ],
      more: more('The uncertainty in one water', 'help-linear'),
    },
    'pane:sweep': {
      kicker: 'Sweep', title: 'The solubility against the water',
      lead: 'One property of the water is given other values and all else in it stays as it is on the One water tab. The constants are the nominal ones.',
      sections: [
        { choices: [
          ['One element', 'Every solid, and S as the thick line along the lowest of them. Under the chart, where one solid gives way to another.'],
          ['All elements', 'Each small, in the colours of the solids that control.'],
          ['Species', 'What the element is in solution, as shares or as concentrations.'],
          ['Map', 'Over two properties at once: which solid controls where, with lines of equal S. The dots are the waters of the table.'],
        ] },
        { heading: 'Keep in mind', text: 'The ionic strength and the other ions do not follow what is swept. A solid drawn dotted is not used in the minimum, as Zr(OH)₄(am, fresh) in SR-Site’s data.' },
      ],
      more: more('What each tab shows', 'help-output'),
    },
    'pane:table': {
      kicker: 'Groundwater', title: 'The waters of the table',
      lead: 'Every water with what can be said of it before it is used: whether its charges balance, whether the ionic strength it states is that of its ions, how near it is to calcite and siderite, and whether it is in the range the tool was built for.',
      sections: [
        { heading: 'Which waters are drawn from', text: 'Filter by name, by group or by the tool’s range, and press **Draw only from these**. The rest of the table stays.' },
        { heading: 'Chart', text: 'Any two quantities against each other, the solubility of an element too. A press on a point shows that water on the One water tab.' },
        { heading: 'Columns and units', text: 'What each column was taken for, to change after the table was read.' },
      ],
      more: more('What is looked at in a water', 'help-checks'),
    },
    'pane:data': {
      kicker: 'Data', title: 'The thermodynamic data',
      lead: 'Every reaction of one element, or of the water’s own ions, with its constant log K° at I = 0 and 25 °C and its uncertainty ΔlogK, about a 95 % range. All of it can be changed.',
      sections: [
        { heading: 'Writing a reaction', list: ['A species: made from the master species of the element on the left, the species alone on the right.', 'A solid: the solid on the left, the master species on the right.', 'With them `H+`, `H2O`, `O2(g)`, `CO3-2`, `SO4-2`, `Cl-`, `Ca+2`, `Na+`, `Fe+2` and `H4SiO4`.', 'The sign of a charge comes first, `Th+4`, `Fe(OH)4-`; terms are parted by “ + ” with blanks; a number stands before the formula, `0.25 O2(g)`.'] },
        { heading: 'What follows from it', text: 'The activity term and what the concentration goes as are worked out from the reaction, and it is checked that atoms and charges balance. A new entry is calculated with from when it is whole.' },
        { heading: 'Your changes', text: 'Marked in the fields and listed over the table, each to put back by itself. Undo and Redo go through all steps.' },
      ],
      more: more('The thermodynamic data', 'help-data'),
    },
    'help:search': {
      kicker: 'Help', title: 'Finding something in the Help',
      lead: 'Type a word, or several: the places that have them all are listed, those in headings first, with the words marked in the text.',
      sections: [
        { heading: 'How it looks', list: ['A part of a word finds the whole: `solub` finds solubility.', 'Words in “quotation marks” are looked for as they stand, one after the other.', 'Capitals, accents and small digits make no difference: `hco3` finds the ion.'] },
        { heading: 'Keys', list: ['Enter: the next place. With Shift, the one before.', 'Down and Up: through the list.', 'Escape: empties the box and shows the sections again.'] },
      ],
    },
  });

  /** For the tests: that every topic can be made, whatever is set. */
  ui.topicTitles = () => Object.fromEntries(Object.entries(ui.topics).map(([k, t]) => [k, (typeof t === 'function' ? t() : t).title]));
}(window.SFUI));
