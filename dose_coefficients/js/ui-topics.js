/*
  dose_coefficients.html: the (i) panels.

  Each topic: what the setting or tab is, how it enters the calculation, how
  to choose, and where Help says more (kvot-info.js shows them). A topic
  that is a function is read each time its panel opens, so that it can say
  what is chosen now.
*/
import { $, state, part, halfLife, external, ageLabel } from './ui-base.js';
import { OWN_DECAY, DECAY, decayLabel, openedDate } from './ui-decay.js';
import { route, ages, currentCatalog, currentForm, shownSystem } from './ui-settings.js';
import { AGE_LABEL } from './tissues.js';

const SYSTEM_CHOICES = [
  ['ICRP 60', 'The models of Publications 56–71 and the dosimetry of the 1990 Recommendations: the coefficients of Publication 72, compiled in Publication 119 and used in the IAEA Basic Safety Standards. Calculated as DCAL, the ICRP’s software for them, does. External exposure as Federal Guidance Report 12 calculates it.', '60'],
  ['ICRP 103', 'The 2007 Recommendations: Publication 158 (Part 1: hydrogen to radium) and the consultation drafts of Part 2 (lanthanides and actinides) and Part 3 (35 more elements, beryllium to francium), with the respiratory tract of Publication 130, the alimentary tract of Publication 100 and the reference phantoms of Publications 110 and 143. External exposure as Federal Guidance Report 15 (2025) calculates it.', '103'],
];
const ROUTE_TEXT = { ingestion: 'ingestion', inhalation: 'inhalation', injection: 'injection (direct uptake to blood)', external: 'external exposure (dose rate per unit concentration)' };
const sysName = () => `ICRP ${state.system}`;
const TOPICS = {
  'sec:system': () => ({
    kicker: 'Section', title: 'System',
    lead: 'Which generation of the ICRP’s models and dosimetry to calculate with. The two give different numbers for the same intake or exposure, sometimes by a factor of several, so every result says which system it comes from.',
    sections: [
      { choices: SYSTEM_CHOICES.map(([a, b, k]) => [a, b, state.system === k]) },
      { heading: 'What differs between them', list: [
        'Tissue weighting factors: those of Publication 60 (twelve tissues and a remainder of ten, with its splitting rule), or of Publication 103 (fourteen tissues and a remainder of thirteen, on the average of the sexes).',
        'Phantoms: the Cristy–Eckerman stylised phantoms, one per age, or the voxel reference phantoms of Publications 110 and 143, male and female at each age.',
        'Respiratory tract: Publication 66, or its revision in Publication 130; alimentary tract: the ICRP 30 model, or the Human Alimentary Tract Model of Publication 100.',
        'Systemic models and decay data: those of Publications 56–71 with Publication 38, or the revised models of Publication 158 and the OIR series with Publication 107. The decay data can be ENSDF’s instead (the Decay data setting).',
        'External exposure: Federal Guidance Report 12 (the adult hermaphrodite phantom; e with the weighting factors of Publication 60, and the report’s own effective dose equivalent beside it), or Federal Guidance Report 15 (hermaphrodite phantoms of six ages; e with those of Publication 103).',
      ] },
      { heading: 'Which to use', text: 'The ICRP 60 system is still the basis of the IAEA Basic Safety Standards and of many national regulations; the ICRP 103 system is the current one, the one new assessments move to. Switching keeps the last results on their tabs, marked as of the other system until you calculate again.' },
    ],
    more: { label: 'The two systems', id: 'help-systems' },
  }),
  'set:decay': () => {
    const cat = currentCatalog();
    const own = state.system === '60'
      ? 'Publication 38 (1983), as DCAL distributes it: the decay data the ICRP 60 system’s coefficients were calculated with.'
      : 'Publication 107 (2008): the decay data of the ICRP 103 system, with which the ICRP calculates its coefficients.';
    return {
      kicker: 'Setting', title: 'Decay data',
      lead: 'Where the half-lives, the daughters and the radiations of each nuclide come from: the energies and yields per decay from which the doses to the tissues are built, after an intake and in external exposure alike. The models of the body, and the reports’ dose per photon and per electron, do not change with them.',
      facts: [['Chosen', decayLabel(state.decay, state.system)], ['Covered', cat ? `${cat.nuclides.length} radionuclides in the ${sysName()} system` : null]],
      sections: [
        { choices: [[OWN_DECAY[state.system], own, !state.decay],
          ...DECAY.releases.map((r) => [r.label, 'Made on this site from the decay data sets of this release of the Evaluated Nuclear Structure Data File, the way Publication 107 was made from those of 2004.', state.decay === `ensdf:${r.id}`]),
          ...DECAY.opened.map((r) => [`${r.label} (opened ${openedDate(r)})`, 'Opened in this browser and made here by the same program; kept until you choose Forget.', state.decay === `open:${r.key}`])] },
        { heading: 'How ENSDF becomes decay data here', list: [
          'Gamma rays, conversion electrons, alpha groups and beta and capture branches as each decay data set gives them, per decay as its normalisation says.',
          'Beta spectra from Fermi theory, X-rays and Auger electrons from the vacancies that capture and conversion leave, spontaneous fission from the formulas of Publication 107.',
          'Run on the data sets Publication 107 was made from, the same program reproduces its dose coefficients within 1 % for nearly every nuclide.',
        ] },
        { heading: 'Good to know', list: [
          'Nuclides keep the names their system gives them; where ENSDF names a state otherwise, the page pairs them by half-life, and the Decay chain tab gives ENSDF’s name beside.',
          'The ICRP’s published coefficients are of its own decay data, and so are the Federal Guidance Reports’ (Publication 38 for FGR 12, Publication 107 for FGR 15); with ENSDF the results differ from them where the evaluations have changed since.',
          'Open ENSDF… adds any release: a zip as NNDC publishes it, or ENSDF files, read and made into decay data in your browser in some ten seconds, nothing uploaded. It is kept in this browser, here and on the Chart of Nuclides, until Forget; the menus list NNDC’s archive with where to download each release.',
          'The choice is kept for the next visit and goes into the link of a result. The Batch and Radon at home tabs have the same choice of their own.',
        ] },
      ],
      more: { label: 'Decay data', id: 'help-decay' },
    };
  },
  'sec:nuclide': () => ({
    kicker: 'Section', title: 'Radionuclide',
    lead: 'The radionuclide taken into the body, or for external exposure the one in the air, water or soil around it. Taken in, its radioactive progeny formed in the body are followed too and count towards its dose coefficient, which is per becquerel of the parent taken in. Around the body, the coefficient is of the nuclide alone and, beside it, with its progeny in equilibrium, per unit concentration of the parent.',
    facts: [['Covered now', currentCatalog() ? `${currentCatalog().nuclides.length} radionuclides in the ${sysName()} system${state.decay ? ` with ${decayLabel(state.decay, state.system)}` : ''}` : null]],
    sections: [{ heading: 'Before you calculate', list: [
      'The foot of the settings sums up the model that Calculate will solve: the nuclides the decay chain cut-off keeps, the compartments, the transfers and the equations; for external exposure, the progeny in equilibrium and the report.',
      'The Model and Decay chain tabs show the chosen radionuclide’s models and chain at once, before any calculation; for external exposure, the report’s dose per photon and the chain’s activities in equilibrium.',
      'For many radionuclides at once, use the Batch tab.',
    ] }],
    more: route() === 'external' ? { label: 'External exposure', id: 'help-external' } : { label: 'Progeny', id: 'help-progeny' },
  }),
  'set:nuclide': () => ({
    kicker: 'Setting', title: 'Nuclide',
    lead: 'Type a name such as Cs-137, I-131 or Am-242m; the list under the field suggests what the chosen system covers.',
    facts: [['Chosen', state.entry ? `${state.entry.name}${state.entry.T ? `, half-life ${halfLife(state.entry.T)}` : ''}` : null]],
    sections: [
      { heading: 'What is covered', list: [
        'Intakes, ICRP 60: the nuclides of Publication 72, with its decay data (Publication 38).',
        'Intakes, ICRP 103: the nuclides of Publication 107 with half-lives of at least 10 minutes (Publication 158 section 1.4.1), of the elements whose models Publication 158 and the Part 2 and 3 drafts give. Shorter-lived ones are followed as progeny.',
        'External exposure: every radionuclide of the decay data, in both systems (838 of Publication 38 and Ir-193m, 1252 of Publication 107), noble gases and short-lived ones too; a nuclide with no model of the body has that route only.',
      ] },
      { heading: 'Typing', list: [
        'cs137, Cs-137 and Cs 137 all mean Cs-137; a metastable state ends in m: Tc-99m, Am-242m.',
        'The arrow keys move through the suggestions and Enter takes the one they are at; Escape closes the list.',
        'Enter with no suggestion chosen calculates what is typed. / puts the keyboard here from anywhere on the page, and Ctrl+Enter (Command+Enter) calculates from anywhere.',
        'A name the decay data do not have is said so under the field, and a nuclide with external exposure only says why.',
      ] },
    ],
    more: { label: 'The two systems', id: 'help-systems' },
  }),
  'sec:intake': () => ({
    kicker: 'Section', title: 'Intake',
    lead: 'How the radionuclide enters the body and in what chemical or physical form. Together they decide where it deposits or is absorbed, how fast it reaches blood, and so where the dose goes. Or, for external exposure, where it is around the body.',
    sections: [{ heading: 'The routes', list: [
      '**Ingestion**: swallowed; absorbed to blood from the small intestine with the form’s fraction fA (f1 in the ICRP 60 system), the rest passes through the gut.',
      '**Inhalation**: deposited in the respiratory tract according to the aerosol size; absorbed from there at the form’s dissolution rates, or carried up the airways and swallowed.',
      '**Injection** (ICRP 103 system only): straight into blood, as from a wound or through skin that absorbs it at once.',
      '**External**: nothing taken in; the dose rate from the radionuclide in air, water or soil around the body, per unit concentration, as Federal Guidance Reports 12 (ICRP 60) and 15 (ICRP 103) give it. The form is then the geometry.',
    ] }],
    more: route() === 'external' ? { label: 'External exposure', id: 'help-external' } : { label: 'The ICRP 103 system as calculated here', id: 'help-103' },
  }),
  'set:route': () => ({
    kicker: 'Setting', title: 'Route',
    lead: 'Ingestion (swallowed in food or water), inhalation (breathed in as an aerosol, a gas or a vapour), injection (direct uptake to blood), or external exposure to the radionuclide in the air, water or soil around the body.',
    facts: [['Chosen', ROUTE_TEXT[route()]]],
    sections: [
      { heading: 'The models behind them', list: [
        'Ingestion: the Human Alimentary Tract Model of Publication 100 (ICRP 103), or the ICRP 30 gastrointestinal model (ICRP 60).',
        'Inhalation: the respiratory tract model of Publication 130 (ICRP 103) or Publication 66 (ICRP 60); what is cleared from the lungs is swallowed, so an inhalation also gives a dose by way of the gut.',
        'Injection: the activity starts in the systemic model’s blood (for polonium, Plasma 2).',
        'External: the dose per photon and per electron of Federal Guidance Report 15 (ICRP 103 system; the phantoms of six ages) or 12 (ICRP 60; the adult), added up over the nuclide’s radiations. The coefficient is a dose rate per Bq per m³ (per m² on the ground), not a dose per Bq taken in.',
      ] },
      { heading: 'Good to know', list: [
        'Injection is calculated in the ICRP 103 system only. The annex of Publication 158 gives it, for interpreting bioassay data; the ICRP 60 system’s publications give no coefficients for it for members of the public.',
        'External exposure covers every radionuclide of the decay data; the reports give the nuclide alone, and the page adds its progeny in equilibrium beside it.',
        'A route for which the radionuclide has no form is greyed out; pointing at it, or tapping it, says why.',
      ] },
    ],
    more: route() === 'external' ? { label: 'External exposure', id: 'help-external' } : { label: 'The ICRP 103 system as calculated here', id: 'help-103' },
  }),
  'set:form': () => (route() === 'external' ? {
    kicker: 'Setting', title: 'Geometry',
    lead: 'Where the radionuclide is around the person: the air, water or ground, and how deep in the soil. The coefficients are dose rates per unit concentration there.',
    facts: [['Chosen', currentForm()?.label || null], ['Per', currentForm()?.key === 'surface' ? 'Bq per m² of ground' : currentForm() ? 'Bq per m³ of air, water or soil' : null]],
    sections: [
      { heading: 'The geometries', list: [
        'Submersion in air: a semi-infinite cloud over uncontaminated ground (FGR 15 takes half the dose of an infinite cloud).',
        'Immersion in water: an infinite volume of water around the body.',
        state.system === '60' ? 'Ground surface: a smooth plane at the air–ground interface (FGR 12).' : 'Ground surface: the photons from 3 mm deep (0.5 g/cm²) for the ground’s roughness, the electrons from the surface (FGR 15).',
        'Soil to 1, 5 or 15 cm, or infinitely deep: a uniform concentration from the surface down, soil of 1.6 g/cm³.',
      ] },
      { heading: 'Good to know', list: [
        'The person stands on the ground, the dose to the skin taken at 1 m for electrons from the ground; nothing is shielded by buildings or clothes, as in the reports.',
        'The electrons count for the skin only; bremsstrahlung from their slowing down reaches every tissue.',
      ] },
    ],
    more: { label: 'External exposure', id: 'help-external' },
  } : {
    kicker: 'Setting', title: 'Chemical or physical form',
    lead: 'The forms the publications list for the element by this route, each with its absorption. Where the form is unknown the publications recommend a default, marked “(default)”.',
    facts: [['Chosen', currentForm()?.label || null]],
    sections: [
      { heading: 'Inhaled', list: [
        'Type F (fast), M (moderate) or S (slow): the default dissolution rates of Publication 130 (ICRP 103) or 66 (ICRP 60), or the element’s material-specific values where its section gives them.',
        'Gases and vapours (tritiated water, carbon dioxide, elemental iodine, radon…) have their own deposition and absorption, and no aerosol size.',
        'The absorption also sets what material cleared from the lungs gives to blood from the gut: fr × fA in the ICRP 103 system.',
      ] },
      { heading: 'Ingested', list: [
        'fA (ICRP 103) or f1 (ICRP 60): the fraction absorbed to blood. It is often higher for infants; the label shows the adult’s value and the Model tab all ages’.',
      ] },
      { heading: 'Which to choose', text: 'The form of the material in question where it is known; otherwise the default, which the ICRP recommends for the element when the form is unknown. The Model tab lists the chosen form’s absorption parameters and its deposition in the airways.' },
    ],
    more: { label: 'The ICRP 103 system as calculated here', id: 'help-103' },
  }),
  'set:amad': () => ({
    kicker: 'Setting', title: 'Aerosol size',
    lead: 'The activity median aerodynamic diameter (AMAD) of the aerosol, or for the smallest particles the thermodynamic one (AMTD). It decides where in the respiratory tract the particles deposit.',
    facts: [
      ['Chosen', $('dcAmadRow').hidden ? null : $('dcAmad').selectedOptions[0]?.textContent],
      ['Default', '1 µm AMAD, the ICRP’s value for members of the public'],
      ['Workers', '5 µm AMAD, the value of the OIR series'],
      ['Sizes', state.system === '103' ? '0.001–20 µm (AMTD below 0.3 µm)' : '0.3–10 µm'],
    ],
    sections: [{ heading: 'What it changes', list: [
      'Particles of several micrometres deposit mostly in the nose and throat (ET1, ET2) and are swallowed or blown out; smaller ones reach the alveoli (AI), where insoluble material can stay for years.',
      'Nanometre particles deposit by diffusion, both high in the airways and in the alveoli.',
      'For a soluble (Type F) form the size matters less than for Type S, where the alveolar deposit decides the lung dose.',
      'The deposition at each age is listed on the Model tab, under Respiratory tract.',
    ] }],
    more: { label: 'The ICRP 103 system as calculated here', id: 'help-103' },
  }),
  'sec:ages': () => (route() === 'external' ? {
    kicker: 'Section', title: 'Ages',
    lead: 'The ages of the reports’ phantoms: for the ICRP 103 system Federal Guidance Report 15’s newborn, 1, 5, 10 and 15 years and reference adult; for the ICRP 60 system Federal Guidance Report 12’s adult only, the other ages greyed out. Each ticked age is a column of the results.',
    facts: [['Ticked', ages().map((a) => ageLabel(a, true)).join(', ') || 'none']],
    sections: [{ heading: 'How age enters', list: [
      'Each phantom has its own dose per photon: a smaller body shields its organs less, so a child’s dose rate is higher than an adult’s, most for low-energy photons.',
      'The skin’s dose from electrons is the same at every age (FGR 15 Appendix C).',
      'FGR 15’s reference adult takes the adult phantom for the male and the 15-year-old’s for the female.',
    ] }],
    more: { label: 'External exposure', id: 'help-external' },
  } : {
    kicker: 'Section', title: 'Ages at intake',
    lead: 'The six reference ages of the ICRP’s coefficients for members of the public. Each ticked age is a calculation of its own.',
    facts: [
      ['Ticked', ages().map((a) => AGE_LABEL[a]).join(', ') || 'none'],
      ['Commitment period', '50 years for adults; up to age 70 for children'],
      ['The adult', 'takes it in at 20 years; at 25 for the alkaline earths, lead and the actinides (in the ICRP 103 system also yttrium, zirconium, niobium, hafnium, tantalum and francium), whose models change with bone growth until then'],
    ],
    sections: [{ heading: 'Which age stands for whom', list: [
      '3 months: infants in their first year. 1 year: from 1 to 2 years. 5 years: over 2 and up to 7.',
      '10 years: over 7 and up to 12. 15 years: over 12 and up to 17. Adult: over 17 (Publication 158 para 13).',
    ] }, { heading: 'How age enters', list: [
      'The models’ transfer rates change with age and are interpolated linearly between the reference ages, so a child’s model grows up during the commitment period.',
      'The dose per transformation changes as the body grows: in the ICRP 60 system by the weights DCAL gives the phantoms (following growth up to 5 years, linear in age after); in the ICRP 103 system by a monotone cubic spline, in the first year with a weighting that follows the growth curves of Publication 89.',
      'The ages run in parallel, as many at a time as the device has cores to spare; fewer ages finish sooner.',
    ] }],
    more: { label: 'How the calculation is done', id: 'help-numerics' },
  }),
  'sec:calc': {
    kicker: 'Section', title: 'Calculation',
    lead: 'How much of the decay chain to follow, and how precisely to integrate. The defaults reproduce the ICRP’s coefficients to well within their two significant figures; change them to check that a result does not depend on them.',
    facts: [['Decay chain cut-off', '0.01 % by default (ICRP 103 system)'], ['Relative tolerance', '1E-6 by default']],
    sections: [{ heading: 'When to change them', list: [
      'No cut-off, to follow the whole chain as the publications do; or a coarser one, for a quicker look at a long chain.',
      'A looser tolerance (1E-4) for a quicker run, a tighter one (1E-8) to see that a result does not change.',
      'The foot of the settings shows what the cut-off keeps; the Decay chain tab lists what it leaves out.',
    ] },
    { heading: 'External exposure', text: 'Nothing to integrate, and the whole chain taken as far as it is in equilibrium with the parent: the section is hidden while the route is External.' }],
    more: { label: 'How the calculation is done', id: 'help-numerics' },
  },
  'set:cutoff': () => {
    const c = state.described?.info?.cutoffs?.find((x) => String(x.cutoff) === String(Number($('dcCutoff').value)));
    return {
      kicker: 'Setting', title: 'Decay chain cut-off',
      lead: 'ICRP 103 system: progeny are followed down the chain until they carry less than this share of the energy that the chain emits over 100 years after 1 Bq of the parent (alpha energy weighted by 20). Unless none is chosen, the chain is also followed as the ICRP’s own calculations follow it, way by way: a way to a member is followed only if what comes by it, that member’s energy and that of all made through it, is a thousandth of the chain’s over 50 years. Those left out are listed on the Decay chain tab.',
      facts: [
        ['Chosen', `${$('dcCutoff').selectedOptions[0]?.dataset.text || $('dcCutoff').selectedOptions[0]?.textContent || ''}${c && state.entry ? `: ${c.nuclides} nuclides of the chain of ${state.entry.name}` : ''}`],
        ['Default', '0.01 %'],
      ],
      sections: [
        { heading: 'Choosing', list: [
          'none: every member of the chain, also those the ICRP’s calculations do not follow; slowest for the long chains (Th-232, U-238, Ra-226).',
          '0.001 %, 0.01 % or 0.1 %: members that carry so little of the energy are left out, and the coefficient changes by about as much or less.',
          'Each option in the list says how many nuclides it keeps of the chosen radionuclide’s chain.',
        ] },
        { heading: 'ICRP 60 system', text: 'Chains are cut as Publication 72’s coefficients have them: where DCAL’s batch files say, else at 0.1 % of the energy the chain emits in 50 years.' },
        { heading: 'External exposure', text: 'No cut-off: the nuclide alone, and with every member in equilibrium with it.' },
      ],
      more: { label: 'Progeny', id: 'help-progeny' },
    };
  },
  'set:rtol': () => ({
    kicker: 'Setting', title: 'Relative tolerance',
    lead: 'The relative error the integrator keeps each step to: a variable-order backward differentiation method (NDF) with the exact sparse Jacobian, restarted wherever a rate table has a corner.',
    facts: [
      ['Chosen', $('dcRtol').value.toUpperCase()],
      ['1E-6, the default', 'e within 3 parts in 10 million of its value at 1E-8'],
      ['1E-4', 'about 1.4 times faster; e within 0.001 % of its value at 1E-8'],
      ['1E-8', 'about 1.6 times slower than 1E-6; for checking that a result has converged'],
    ],
    sections: [{ heading: 'What it controls', text: 'Every compartment’s activity, and every integral of activity from which the doses are put together, is kept to this relative error at each step. Any of the three is far finer than the two significant figures of the ICRP’s tables: the models themselves are the uncertainty, not the arithmetic.' }],
    more: { label: 'How the calculation is done', id: 'help-numerics' },
  }),
  'tab:coef': () => (external(state.result) ? {
    kicker: 'Tab', title: 'Coefficients',
    lead: 'The effective dose rate per unit concentration, e, at each age: of the nuclide alone, as the Federal Guidance Reports give it, and with its progeny in equilibrium; and the equivalent dose rates of the tissues.',
    sections: [
      { heading: 'Reading the tables', list: [
        'Sv per second (as the reports give them), per hour or per year, per Bq/m³ of air, water or soil, or per Bq/m² of ground.',
        'e from photons · bremsstrahlung · electrons: the parts of the nuclide’s own e; the electrons count through the skin’s weight.',
        'In the ICRP 60 system HE beside e: the effective dose equivalent of ICRP 26 that Federal Guidance Report 12 tabulates.',
        'The switch above the tissues: the nuclide alone, or with its progeny in equilibrium (each member at its activity per Bq of the parent, listed on the Decay chain tab).',
        'Bars (the box above the tissues): each tissue’s share of e at that age, as a bar behind its number, the cell’s width being all of e. Solid for the terms of e, which add up to the whole: each weighted tissue (wT × its dose rate) and the remainder; light for their parts: the remainder’s tissues (equally in the ICRP 103 system, by mass or the splitting rule in the ICRP 60 system), the testes and ovaries of the gonads, the halves of the colon. Pointing at a cell, or tapping it, gives its percentage.',
        'Digits: two by default (the reports print three); three or four for comparing.',
        'When a setting has changed since the calculation, a note says so and the numbers are dimmed until you calculate again.',
      ] },
      { heading: 'Save or copy', list: [
        'An Excel workbook, a CSV file or the clipboard: e and every tissue’s dose rate at every age, alone and with the progeny, in the unit chosen, and what e is made of; the numbers in full, with what they are of.',
        'The link in the menu opens this result again on any device: it carries the choices, and the page calculates.',
      ] },
    ],
    more: { label: 'External exposure', id: 'help-external' },
  } : {
    kicker: 'Tab', title: 'Coefficients',
    lead: 'The committed effective dose per becquerel taken in, e(τ), at each age at intake, and the committed equivalent doses to the tissues that make it up.',
    sections: [
      { heading: 'Reading the tables', list: [
        'e(50) for adults is committed over 50 years; e(70) for children, up to age 70.',
        'The equivalent doses are of the tissues weighted in e, of the remainder’s tissues and of some others; in the ICRP 103 system the average of the sexes, or male or female (the switch above the table).',
        'Bars (the box above the table): each tissue’s share of e at that age, as a bar behind its number, the cell’s width being all of e. Solid for the terms of e, which add up to the whole: each weighted tissue (wT × its dose) and the remainder; light for their parts: each remainder tissue (equally in the ICRP 103 system; by mass, or the splitting rule, in the ICRP 60 system), the gonad taken (ICRP 60) and the halves of the colon. Pointing at a cell, or tapping it, gives its percentage.',
        'Digits: two, as the ICRP prints them; three or four for comparing. The models are not that precise.',
        'When a setting has changed since the calculation, a note says so and the numbers are dimmed until you calculate again.',
      ] },
      { heading: 'Save or copy', list: [
        'An Excel workbook, a CSV file or the clipboard: e and every equivalent dose at every age, and what e is made of by tissue, chain member and source region; the numbers in full, with what they are of.',
        'The link in the menu opens this result again on any device: it carries the choices, and the page calculates.',
      ] },
    ],
    more: { label: 'Checking it', id: 'help-checks' },
  }),
  'tab:retention': {
    kicker: 'Tab', title: 'Retention',
    lead: 'How 1 Bq of the parent behaves after the intake, at one age at intake: where the activity is, how it leaves the body, and how the dose builds up. All per Bq of the parent taken in, with radioactive decay.',
    sections: [
      { heading: 'Activity', list: [
        'Nuclide: the parent or one of its progeny; activities of different nuclides are never added up.',
        'In the body regions (respiratory tract, alimentary tract, urinary bladder, systemic tissues and blood) with their whole-body sum; in its source regions (the fourteen highest); or every member’s whole-body activity side by side.',
        'A model that differs between the sexes (radon) shows the male model’s activities.',
      ] },
      { heading: 'In numbers', list: [
        'Over the charts: when half and nine tenths of the dose have been received, and when the activity in the body is down to a half and a tenth.',
        'At a time you type: the activity in the body, in the lungs and thyroid where the models follow them, and in 24 hours’ urine and faeces, with the part of the dose received by then.',
        'A measurement made at that time gives the intake it tells of and its dose.',
      ] },
      { heading: 'Excretion', text: 'The rate at which the chosen nuclide leaves in urine and in faeces, Bq per day, at each time.' },
      { heading: 'Dose', list: [
        'The committed effective dose received up to each time (the thick line), and under Dose by the curves it is the sum of: by body region, source region or chain member of the activity the dose comes from, or by tissue that receives it (its weighted dose).',
        'The twelve largest are drawn and the rest added up in one more curve.',
      ] },
      { heading: 'Reading the charts', list: [
        'Pointing at a chart, or tapping it, lists the values at that time, largest first, with each part’s share of its total in brackets.',
        'Time axis and Values: logarithmic, or linear, where the time axis ends once 99 % of the dose has been received.',
        'Drag to zoom, double-click to zoom out; the camera above a chart saves it as a picture.',
      ] },
      { heading: 'Save or copy', text: 'The curves as tables, at the calculation’s output times (ten to a decade): the nuclide’s activity everywhere it is, every chain member’s in the whole body and in the excreta, and the dose received with each way it is parted.' },
      { heading: 'External exposure', text: 'Nothing is taken into the body, so there is nothing to retain or excrete and no commitment period: the coefficients are dose rates per unit concentration, and the dose of an exposure is the coefficient times the concentration integrated over the time exposed. The tab says so in place of its charts.' },
    ],
    more: { label: 'Retention, excretion and a measurement', id: 'help-retention' },
  },
  'tab:model': () => (shownSystem()?.first?.external || (!shownSystem() && route() === 'external') ? {
    kicker: 'Tab', title: 'Model',
    lead: 'For external exposure, the report’s own model: the dose rate per photon emitted at each of its energies, from Monte Carlo in its phantoms, and per electron, to the skin, drawn against energy at the age chosen.',
    sections: [
      { heading: 'The chart', list: [
        'e per photon and the skin’s dose per photon at the report’s energies (10 keV to 5 MeV), and the skin’s dose per electron from FGR 12’s DOSFACTER curves.',
        'After a calculation, the nuclide’s photon lines on the e curve: a line’s dose is its yield times the curve at its energy.',
        'Age: the phantom of the curves (FGR 15: newborn to adult; FGR 12: the adult).',
      ] },
      { heading: 'Below', text: 'After a calculation, the photon lines of the nuclide alone that give the most of e: energy, yield per decay, their e and its share. Bremsstrahlung and the electrons, which the lines do not show, make up the rest (the Coefficients tab gives their parts).' },
      { heading: 'Save or copy', text: 'The curves at every age, and the photon lines, as an Excel workbook, a CSV file or on the clipboard.' },
    ],
    more: { label: 'External exposure', id: 'help-external' },
  } : {
    kicker: 'Tab', title: 'Model',
    lead: 'The systemic model of the parent and of each progeny as the calculation uses it, drawn and tabulated, with the respiratory and alimentary tract parameters of the chosen form; after a calculation, the activity and the dose in its boxes over time.',
    sections: [
      { heading: 'Member and age at intake', list: [
        'Member: the parent or a progeny, each with the model the calculation gives it (which, and why, is in Progeny in Help).',
        'Age at intake: the age of the transfer coefficients on the arrows (the table lists them at every reference age) and, when the boxes are filled, the calculation’s age at intake; ages not calculated are then left out.',
      ] },
      { heading: 'Show', list: [
        'Model: the model as it is drawn.',
        'Activity in the body: each box filled from the bottom, as a bucket, to its share of the member’s activity in the whole body at the time on the slider, the share written in the box.',
        'Effective dose: each box filled to its share of the committed effective dose received up to that time, or of its rate then, from the activity in the box: of the member, or of the whole chain (each nuclide in the box of the same name; one formed in a compartment of another member’s model, in that compartment’s box).',
        'Activity and dose are offered after a calculation of the choice on the left; activities of different nuclides are never added up.',
      ] },
      { heading: 'Time', list: [
        'The slider: one of the calculation’s output times, ten to a decade from about a minute and a half after intake.',
        'Run through moves it to the last in about seven seconds; Stop halts it. Another age keeps the time.',
        'Pointing at a box, or tapping it, gives its value per Bq taken in, and for the whole chain each nuclide’s share.',
      ] },
      { heading: 'Not in the drawing', text: 'The respiratory tract (by region: ET, BB, bb, AI and the lymph nodes), the mouth and the oesophagus, and the compartments a progeny is given where it is formed in a part of another member’s model that its own model lacks, are listed under the slider with their shares; with the whole chain, each nuclide’s other places together. With the boxes they make up the whole body.' },
      { heading: 'Pointing', text: 'Pointing at an arrow lights its row of the transfer table and the boxes at its ends, and the other way round; pointing at a box lights the transfers into it (blue) and out of it (red); pointing at a box or an organ lights the others that stand for it. On a phone or tablet a tap does it, and it stays until the next tap, so that the table can be brought into sight.' },
      { heading: 'Layout', text: 'Where the ICRP has a figure of the model (Publication 158, the drafts of Parts 2 and 3), the boxes stand as in it; a model without one takes the figure of a model with nearly the same compartments, where its arrows cross no more boxes than in a layout made for it. What the figure does not show — the parts of the alimentary tract it leaves out, compartments a progeny is given where it is formed — is beside it and below. Any other model, among them those of the ICRP 60 system, is laid out as the ICRP’s figures are: the blood down the middle, soft tissue at the top, bone on the left, the liver and the gut on the right, each other organ on the side where the arrows cross the fewest other boxes; or, where the tissues empty into the excreta rather than back into the blood, the blood on the left, the tissues beside it and the bladder and the gut on the right.' },
      { heading: 'Arrows in', text: 'An arrow from a name outside the boxes brings activity into the drawing, as this calculation has it: the intake where it starts (Inhaled: radon gas into RT-air; Ingested: into the stomach contents; Injected: into blood), and, from the respiratory tract, which the drawing leaves out, what the airways absorb to blood (polonium: Plasma 2) or clear to the gut. What the gut absorbs comes in by the arrow from its contents (polonium: SI contents to Plasma 1; radon: SI contents to Liver). Pointing at an arrow or a box, or tapping it, says which.' },
      { heading: 'Save or copy', list: [
        'The transfer coefficients of every member at every reference age, the compartments with their source regions, and the absorption and deposition of the intake: an Excel workbook, a CSV file or the clipboard.',
        'The drawing as it is on the screen, filled boxes included: a picture (PNG), or SVG, which a drawing program opens and which stays sharp at any size.',
      ] },
    ],
    more: { label: 'Progeny', id: 'help-progeny' },
  }),
  'tab:chain': () => (shownSystem()?.first?.external || (!shownSystem() && route() === 'external') ? {
    kicker: 'Tab', title: 'Decay chain',
    lead: 'For external exposure, the whole decay chain with each member’s activity once in equilibrium with the parent, which is how the coefficients with the progeny count them.',
    sections: [
      { heading: 'The columns', list: [
        'Member: its name opens it on the Chart of Nuclides page, with its levels and radiations.',
        'Produced from: the members it comes from, with the branching fraction.',
        'Electron and photon energy: the mean energy per transformation (Publication 107; Publication 38 in the ICRP 60 system); alpha particles give no external dose.',
        'Bq per Bq: its activity per becquerel of the parent once in equilibrium with it — the branching fraction in secular equilibrium, more where the parent’s half-life is not much longer (transient equilibrium, λi/(λi − λP) at each step); “never” for a member as long-lived as the parent or longer, or formed from one.',
        'After a calculation, e alone: the member’s own effective dose rate; Share: its part of e with the progeny, at the age chosen.',
      ] },
      { heading: 'Good to know', text: 'The note above the table says how long the chain takes to come within 1 % of equilibrium: minutes for Cs-137 and Ba-137m, 1.6 million years for the whole U-238 series. A member never in equilibrium has a dose rate that depends on how long the parent has been there; its own coefficient is the one to add.' },
      { heading: 'Save or copy', text: 'The chain with each member’s activity in equilibrium and its dose rates at every age: an Excel workbook, a CSV file or the clipboard.' },
    ],
    more: { label: 'External exposure', id: 'help-external' },
  } : {
    kicker: 'Tab', title: 'Decay chain',
    lead: 'The members of the decay chain that are followed, how each behaves in the body, and the number of nuclear transformations in each source region over the commitment period.',
    sections: [
      { heading: 'The columns', list: [
        'Member: its name opens it on the Chart of Nuclides page, with its levels and radiations.',
        'Produced from: the members it comes from, with the branching fraction.',
        'Alpha, electron and photon energy: the mean energy per transformation (Publication 107; Publication 38 in the ICRP 60 system).',
        'Transformations per Bq: over the commitment period, after a calculation. Share of e: the part of the effective dose that they give, at the age chosen.',
        'In the body: its own model, the parent’s, decays where it is formed, or a noble gas.',
      ] },
      { heading: 'Below', list: [
        'The number of nuclear transformations in each source region, where the energy is released, and the effective dose they give, wherever in the body it is received.',
        'Press Transformations per Bq or Dose to have the largest of it first. The regions are in words, with the publications’ code beside.',
        'Many transformations need not be much dose: it is their energy, the alpha particles’ weighted by 20, and what lies near that count.',
      ] },
      { heading: 'Save or copy', text: 'Both tables at every age calculated: an Excel workbook, a CSV file or the clipboard.' },
    ],
    more: { label: 'Progeny', id: 'help-progeny' },
  }),
  'tab:batch': {
    kicker: 'Tab', title: 'Batch',
    lead: 'Many calculations in one go, for one system and one route, in one table.',
    sections: [
      { heading: 'What to calculate', list: [
        'Radionuclides: typed or pasted (an element’s symbol stands for all its nuclides), or chosen from the list, which a search, an element, a half-life range and a decay mode narrow down.',
        'All forms of each, or only the default one; for inhalation the aerosol sizes (a gas or vapour has none); the ages at intake; the decay chain cut-off and the tolerance of the tab itself.',
        'Route External: the geometries ticked in place of the forms, and the ages (FGR 12: the adult only); no cut-off or tolerance. Every age of a nuclide in a geometry is one request of milliseconds.',
        'The count above the button says how many calculations that is.',
      ] },
      { heading: 'Running', list: [
        'The calculations run in the page’s workers, as many at a time as the device has cores to spare, after any single calculation you start meanwhile.',
        'The bar shows how far it has come and about how long is left; Stop ends it, keeping what is done. A calculation that fails is noted in its row.',
      ] },
      { heading: 'The table', list: [
        'Under the bar: the effective dose, and the equivalent doses if ticked; ages as columns or a row for each age; the digits. Changing these calculates nothing again.',
        'External exposure: dose rates per Bq/m³ (per Bq/m² on the ground, as the Per column says), with FGR 12’s HE in the ICRP 60 system and every quantity with the progeny in equilibrium as well, if ticked.',
        'A heading sorts by its column: the largest first, pressed again the smallest, and a third time as calculated.',
        'Find in the table shows the rows that have every word typed, in the radionuclide’s name, the form, the aerosol size or the age: cs-137 type s.',
        'A radionuclide’s name opens that row’s own calculation, with all its tabs. The batch stays here.',
      ] },
      { heading: 'Save or copy', text: 'The rows shown by Find, in their order: an Excel workbook (the full values, with a sheet of the settings), a CSV file (six significant figures, one row of headings) or the clipboard.' },
    ],
    more: { label: 'Batch calculations', id: 'help-batch' },
  },
  'fig:parts': () => (external(state.result) ? {
    kicker: 'Figure', title: 'What e is made of',
    lead: 'The effective dose rate at each age as one bar, the whole bar being all of e, cut into the parts it is the sum of.',
    sections: [
      { heading: 'Ways to part it', list: [
        '**Tissue**: each weighted tissue’s dose rate times its weighting factor, and the remainder’s: where the dose is received.',
        '**Radiation**: the nuclide’s photons, the bremsstrahlung of its beta particles, and its electrons, which reach the skin only. For the nuclide alone.',
        '**Chain member**: what each member gives, at its activity in equilibrium. With the progeny.',
      ] },
      { heading: 'Reading it', list: [
        'The six largest parts have a colour each, the same at every age; the others together are grey.',
        'Pointing at a part, or tapping it, gives its share and its dose rate; at the grey one, the largest of those in it.',
      ] },
    ],
    more: { label: 'What e is made of', id: 'help-parts' },
  } : {
    kicker: 'Figure', title: 'What e is made of',
    lead: 'The effective dose at each age as one bar, the whole bar being all of e, cut into the parts it is the sum of.',
    sections: [
      { heading: 'Ways to part it', list: [
        '**Tissue**: each weighted tissue’s equivalent dose times its weighting factor, and the remainder’s: where the dose is received.',
        '**Chain member**: the radionuclide whose transformations give it, the one taken in or one formed from it in the body.',
        '**Source region**: the part of the body the activity is in as it gives off its energy, which need not be the tissue that receives it.',
      ] },
      { heading: 'Reading it', list: [
        'The six largest parts have a colour each, the same at every age; the others together are grey.',
        'Pointing at a part, or tapping it, gives its share and its dose; at the grey one, the largest of those in it. What is saved or copied has every part.',
      ] },
    ],
    more: { label: 'What e is made of', id: 'help-parts' },
  }),
  'set:amount': () => (external(state.result) ? {
    kicker: 'Setting', title: 'The dose of a stay',
    lead: 'A number typed here gives the table of e one more column: the dose at each age of a stay of some length in a concentration, or the concentration that gives a dose in it.',
    sections: [
      { heading: 'How it is worked out', list: [
        'Dose = e × concentration × time. e is the nuclide’s alone or with its progeny in equilibrium, as chosen above the tissues, and enters in full, not as it is rounded in the table.',
        'The concentration is taken as the same all the time, and the person as standing in it unshielded, as the Federal Guidance Reports have it: no walls, no clothes, no decay.',
        'The column is in the unit that suits its largest value, to three figures.',
      ] },
      { heading: 'Typing a number', text: '1200, 1 200, 3.7E4 and 3.7 × 10⁴ are all read. A comma is a decimal mark: 1,5 is one and a half.' },
    ],
    more: { label: 'The dose of an intake or a stay', id: 'help-amount' },
  } : {
    kicker: 'Setting', title: 'The dose of an intake',
    lead: 'A number typed here gives the table of e one more column: the dose at each age of an intake of so many becquerels, or the intake that gives a dose.',
    sections: [
      { heading: 'How it is worked out', list: [
        'Dose = e × intake, and intake = dose / e. e enters in full, not as it is rounded in the table.',
        'The column is in the unit that suits its largest value, to three figures.',
      ] },
      { heading: 'Good to know', list: [
        'The dose is the committed one: all that the intake gives over 50 years, or up to age 70, counted at the time of the intake.',
        'Every age is given the same intake. People of different ages eat, drink and breathe different amounts, so the same food or air gives them different intakes.',
        'For several intakes, add up their doses.',
      ] },
      { heading: 'Typing a number', text: '1200, 1 200, 3.7E4 and 3.7 × 10⁴ are all read. A comma is a decimal mark: 1,5 is one and a half.' },
    ],
    more: { label: 'The dose of an intake or a stay', id: 'help-amount' },
  }),
  'set:measure': {
    kicker: 'Setting', title: 'A time, and a measurement',
    lead: 'What there is in the body and in a day’s excreta at one time after the intake, per becquerel taken in; and, from an activity measured then, the intake that would have left it and the committed effective dose of that intake.',
    sections: [
      { heading: 'What the numbers are', list: [
        'In the body, the lungs or the thyroid: the activity there at that time. The lungs are the bronchi, the bronchioles, the alveoli and the lymph nodes of the chest, as a measurement over the chest has them.',
        '24 hours’ urine or faeces: the activity in all of it, collected over the 24 hours that end at that time, as it is at the end of them. In the first day, since the intake. For the nuclide taken in only.',
        'Intake = measured / the number at that time (Publication 130 para 286), and the dose is that intake times e at this age.',
      ] },
      { heading: 'When it holds', list: [
        'One intake, all at once, at a known time, by the route, in the form and with the aerosol size calculated, and nothing left of earlier intakes.',
        'A person like the ICRP’s reference person. People differ, in their excretion from day to day most of all, so one sample gives no more than the size of an intake.',
        'It is not a dose assessment of a person: that weighs several measurements, their uncertainty and what is known of the exposure.',
      ] },
      { heading: 'How exact', text: 'The numbers are read between the calculation’s output times, ten to a decade. Against the ICRP’s own for workers nine in ten are within 0.1 %, and the worst are 3 % off, where a curve turns from a fast fall to a slow one.' },
    ],
    more: { label: 'Retention, excretion and a measurement', id: 'help-retention' },
  },
  'tab:compare': {
    kicker: 'Tab', title: 'Compare',
    lead: 'Calculations side by side at every age, each with its ratio to one of them, the reference; and below, every tissue at one age.',
    sections: [
      { heading: 'Filling the list', list: [
        'It starts with what the settings on the left ask for. One press adds the same in the other system, its other forms or geometries, the other routes, other aerosol sizes or other decay data.',
        'Or choose anything else on the left, another radionuclide say, and press its Add button here.',
        'The columns that say what a row is are those in which the rows differ; what they share is said once, over the table.',
      ] },
      { heading: 'The reference', list: [
        'The row with the mark; press another’s to make it the reference. The others have their ratio to it under each number.',
        'External exposure is a dose rate per unit concentration and not a dose per intake, so it stands in a table of its own, with a reference of its own. Add has what goes beside each.',
      ] },
      { heading: 'The nearest form in the other system', list: [
        'Inhaled: the same type, F, M or S; a gas or vapour beside the same one. Material with absorption values of its own goes beside Type M, an oxide beside Type S.',
        'Ingested: the same kind of matter, organic or inorganic, where both systems tell them apart, and then the form of which an adult absorbs the most nearly equal fraction.',
        'The two systems list different forms, so look at which one was taken before reading a ratio as the difference between the systems.',
      ] },
      { heading: 'Good to know', list: [
        'A row’s name opens that calculation, with all its tabs.',
        'Save or copy has both tables at every age. The list is kept until the page is closed.',
      ] },
    ],
    more: { label: 'Comparing calculations', id: 'help-compare' },
  },
  'help:search': {
    kicker: 'Help', title: 'Searching the Help',
    lead: 'The box looks through the whole Help as you type. Every heading, paragraph, list item and table row that has all the words is listed in place of the sections, with the words in their sentence.',
    sections: [
      { heading: 'What is found', list: [
        'Part of a word finds the word: retent finds retention. Capitals and accents make no difference.',
        'A radionuclide is found whichever way it is written: K-40 and 40K find the same places.',
        'Several words must all be in one place, in any order. Words between double quotes are looked for as they stand.',
        'Sections named after the words come first, then list items that begin with them, then the rest as they are read. The first 100 places are listed, and all are counted.',
      ] },
      { heading: 'Going to a place', list: [
        'Press one, or Enter for the next and Shift+Enter for the one before. The words are marked where they stand.',
        'Escape empties the box and brings the sections back; / puts the keyboard in it.',
      ] },
    ],
    more: { label: 'Finding something in this Help', id: 'help-find' },
  },
  'tab:risk': {
    kicker: 'Tab', title: 'Risk',
    lead: 'The detriment-adjusted nominal risk coefficients of the selected system (Publication 103 Table 1, Publication 60 Table 3), calculated tissue by tissue from the nominal risks and the lethality, quality-of-life and life-lost factors of the publications’ annexes, beside the values the ICRP printed.',
    sections: [
      { heading: 'How it is calculated', list: [
        'ICRP 103 (Annex A): detriment = R (k + q (1 − k)) l per tissue, from the nominal risk R, the lethality k, the quality-of-life weight q = qmin + (1 − qmin) k and the relative life lost l; heritable effects apart.',
        'ICRP 60 (Annex B): detriment = F (l / l̄) (2 − k), with the mean life lost l̄ of 15 years, and severe hereditary effects.',
        'A printed value that differs from the calculated one by more than its rounding and 1 % is marked; pointing at it, or tapping it, shows the calculated value.',
      ] },
      { heading: 'Applied to the calculated intake or exposure', text: 'Its nominal detriment per becquerel taken in, or for external exposure per second per unit concentration (of the nuclide alone or with its progeny, as the Coefficients tab shows it), two ways: e times the total coefficient, and tissue by tissue from the equivalent doses. Nominal detriment is for radiological protection, not the risk of a person.' },
    ],
    more: { label: 'Risk coefficients', id: 'help-risk' },
  },
  'tab:radon': {
    kicker: 'Tab', title: 'Radon at home',
    lead: 'Effective dose per exposure to radon (or thoron) and its short-lived progeny in a home, by age, as Publication 158 calculates it (Section 32 and Annex C): each progeny nuclide inhaled in each mode of the home aerosol, combined per unit potential alpha energy.',
    sections: [
      { heading: 'The inputs', list: [
        'Unattached fraction fp: the share of the potential alpha energy on clusters of about 1 nm; 0.1 for radon and 0.02 for thoron in homes (Table 32.2).',
        'Nucleation share fpn: the attached part in the nucleation mode (30 nm for radon, 40 nm for thoron; 0.2 and 0.14), the rest in the accumulation mode (200 nm).',
        'Equilibrium factor F (radon): the progeny’s potential alpha energy relative to equilibrium with the gas; 0.4 in homes.',
        'Concentration and hours a year, for an annual dose; 300 Bq per m³ is the upper reference level for homes (Publication 158 para 536), and 7000 hours what the ICRP takes for a year at home.',
        'What you type stays with its gas, whichever decay data are chosen (the hours are the same for both). Reference values puts all of these back in the fields.',
      ] },
      { heading: 'The results', text: 'mSv per mJ h per m³ of potential alpha energy exposure, per WLM, and per Bq h per m³ of the gas or of its equilibrium equivalent concentration; beside them the coefficient the ICRP recommends, 3 mSv per mJ h per m³ for radon and 1 for thoron. The inhalations are calculated once per gas, in parallel on the device’s cores.' },
    ],
    more: { label: 'Radon and thoron at home', id: 'help-radon' },
  },
};
/* An open panel that says what is chosen now follows a change of the settings
   (its scroll stays where it was). */
function refreshInfo() {
  if (typeof KvotInfo === 'undefined' || typeof TOPICS[KvotInfo.current()] !== 'function') return;
  const panel = document.getElementById('kvot-info-panel');
  const body = panel?.querySelector('.info-panel-body');
  const at = [panel?.scrollTop, body?.scrollTop];
  KvotInfo.refresh();
  if (panel) panel.scrollTop = at[0] || 0;
  if (body) body.scrollTop = at[1] || 0;
}
export function topicsFor() {
  const out = {};
  for (const [k, v] of Object.entries(TOPICS)) out[k] = typeof v === 'function' ? v : () => v;
  return out;
}

part({ settings: refreshInfo });
