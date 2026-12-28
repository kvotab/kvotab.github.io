/* ==========================================================================
   RTM.HTML: WHAT THE WORDS OF A MODEL TEXT MEAN

   A sentence for every word of the model language -- its sections, its
   settings and the words a setting may take, what a species line or a
   reaction may carry, the functions of a rate law -- in plain words, for the
   line under the text (rtm-ui-run.js) when the cursor is on it:

     wordAt(text, start, end)   what stands at the cursor: { kind, name,
                                says, help, valueAt, value }, or null
     WORDS, KEYS                by section, the words that mean something on
                                their own and those that take a value: what
                                the page colours (rtm-ui-text.js)

   Each entry is [what it means, where the Help says more]; a setting's has a
   third, the values it may take, each with its own sentence, in the order
   they are offered. {unit} and {units} in a sentence stand for the model's
   time unit, s and seconds.

   What each word does is the model's (rtm-model.js) and the Help's to say in
   full; rtm/tests/test-words.js checks, in Node, that no word the model
   reads is without its sentence, and that each `help` is a heading of the
   page.

   One global, RtmWords.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'));
  root.RtmWords = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel) {
  'use strict';

  const SECTIONS = {
    SETTINGS: ['how the model is set up: a stirred water or a column, how finely it is cut, how long it runs', 'help-settings'],
    SPECIES: ['what there is in the model: each by its name, how much of it at the start, and what it may do', 'help-species-section'],
    REACTIONS: ['what turns into what, and how fast: an equation, then its rate', 'help-reactions-section'],
    INITIAL: ['what the column holds at the start, cell by cell, where it is not the same all along it', 'help-initial-section'],
    INFLOW: ['the water that comes in at the left end, where it changes as the run goes on', 'help-inflow-section'],
    PARAMETERS: ['named numbers for the rates to use, the same everywhere or one for each cell', 'help-parameters-section'],
    EQUILIBRIUM: ['what is in balance with what: an equation, then where its balance lies', 'help-equilibrium-section'],
    PHASES: ['solids and gases a rate may ask the saturation of, with SI( ) and SR( ); nothing is held at them', 'help-phases'],
    SIT: ['how each two ions act on each other in a salt water, read with ACTIVITY = sit', 'help-sit-section'],
    GAS_PAIRS: ['how each two gases act on each other, where they are real ones', 'help-gas-pairs-section'],
    SOLID_SOLUTIONS: ['minerals that mix into one solid', 'help-solid-solutions-section'],
    PITZER: ['how ions act on each other in a brine, read with ACTIVITY = pitzer', 'help-pitzer-section'],
    LLNL: ['the activity model of hot waters, its numbers at each temperature, read with ACTIVITY = llnl', 'help-llnl-section'],
    VOLUMES: ['how much room each takes, by which the pressure moves its balance', 'help-volumes-section'],
    CONDUCTANCE: ['what the water’s conductance, density and viscosity are worked out from', 'help-conductance-section'],
    OUTPUT: ['quantities of your own, worked out from the run for the charts', 'help-output-section'],
    DATA: ['what was measured: drawn as points beside the run, and what Fit fits to', 'help-data-section'],
    TABLE: ['numbers in columns, read between the rows: at a place as name(x), at a time as name(t)', 'help-table-section'],
  };

  /** What may lie beyond an end of the column, `left=` or `right=` being what the water there holds. */
  const END = (key) => ({
    dirichlet: `a large water that stays as each species’ ${key} has it`,
    reservoir: `a water that begins as each species’ ${key} has it and reacts, but is not changed by the column`,
    neumann: 'a wall, which nothing crosses',
    robin: `water flowing in with each species’ ${key} in it, and nothing else crosses`,
    free: 'an open end, where the flow takes out what is there',
  });
  const ROCK = 'help-matrix';

  const SETTINGS = {
    MODE: ['a stirred water, or a column that things move along', 'help-settings', {
      batch: 'one well-mixed water, with no distances in it',
      transport: 'a column of cells in a row' }],
    CELLS: ['how many cells the column is cut into: more of them are more exact, and slower', 'help-settings'],
    LENGTH: ['how long the column is, in metres; in a cylinder or a sphere, how thick, from INNER_RADIUS outwards', 'help-settings'],
    GRID: ['how wide each cell is', 'help-settings', {
      linear: 'all alike',
      log: 'thin at the left end and each wider than the one before it, for what happens at a surface',
      powerlaw: 'widening along the column by a power, GRID_POWER',
      faces: 'as FACES gives them' }],
    GRID_RATIO: ['how many times wider the last cell is than the first, with GRID = log', 'help-settings'],
    GRID_POWER: ['how the cells widen, with GRID = powerlaw: above 1 they are thinnest at the left end, below 1 at the right', 'help-settings'],
    FACES: ['where each cell begins and ends, in metres from the left end', 'help-settings'],
    SURFACE_LAYER: ['how thick the first cell is, in metres; the others share the rest of the column', 'help-a-surface'],
    GEOMETRY: ['what the column is cut out of, by which its cells may hold more and more outwards', 'help-settings', {
      plane: 'a slab or a pipe, as wide at one end as at the other',
      cylinder: 'what lies round a rod or a hole, or the rod itself, counted to each metre of its length',
      sphere: 'what lies round a ball, or a grain itself, counted for the whole of it' }],
    INNER_RADIUS: ['how far from the middle the column begins, in metres, in a cylinder or a sphere; 0 is a solid one', 'help-settings'],
    DIFFUSION: ['whether what is dissolved spreads by itself, from where there is more of it to where there is less', 'help-settings', {
      0: 'it does not',
      1: 'it does',
      'nernst-planck': 'it does, the ions together, so that their charges stay balanced' }],
    DIFFUSION_GRADIENT: ['what makes a species spread', 'help-nernst-planck', {
      concentration: 'a difference in its concentration',
      activity: 'a difference in its activity, as PHREEQC’s multicomponent diffusion has it' }],
    ADVECTION: ['whether the water flows and carries along what is in it', 'help-settings', { 0: 'it does not', 1: 'it does' }],
    ADVECTION_SCHEME: ['how the flow is reckoned from cell to cell', 'help-solves', {
      upwind: 'each cell takes in what the one before it holds, which is safe but smears a sharp front',
      limited: 'keeps a sharp front sharper, for a little more work' }],
    VELOCITY: ['how much water flows through, in m/{unit}, to the left below 0; divided by POROSITY it is how fast the water moves', 'help-settings'],
    POROSITY: ['how much of the column is water, 0.3 for 30 %, or a parameter given by cell; the less, the faster the same flow goes', 'help-settings'],
    LEFT: ['what lies beyond the left end', 'help-ends', END('left=')],
    RIGHT: ['what lies beyond the right end', 'help-ends', { ...END('right='), 'semi-infinite': 'the column goes on beyond it' }],
    EXTRA_CELLS: ['how many cells stand for the column beyond its end, with RIGHT = semi-infinite', 'help-ends'],
    TEND: ['how long the run is, in {units}, or with a unit of its own after the number, 30 d', 'help-settings'],
    MAX_STEP: ['the longest step in time the solver may take, in {units}; 0 leaves it to the solver', 'help-settings'],
    METHOD: ['which solver the model is run with, where none is chosen under Solver; without this line, NDF', 'help-solver', {
      ndf: 'the page’s own, made for reactions some of which are very much faster than others',
      bdf: 'the same with the plain BDF formulas, which are a little less exact',
      auto: 'begins with a quick method, and goes over to the NDF where that one will not do',
      ros23: 'many plain steps with nothing to search for in them; steady where something changes at once',
      dp45: 'quick, for reactions none of which is much faster than the others',
      fbdf: 'a port from Julia: for a large column, or where the NDF does not get through',
      'fbdf-gmres': 'the same port, for a column too large for the others',
      qndf: 'a port from Julia of the formulas the NDF has, to compare it with',
      qbdf: 'a port from Julia of the plain BDF formulas, to compare with',
      kencarp4: 'a port from Julia: something between the NDF and RadauIIA5',
      radauiia5: 'a port from Julia, the most exact in each step: for when two others disagree',
      rodas5p: 'a port from Julia with nothing to search for in its steps: for a run that will not get past something',
      rosenbrock23: 'a port from Julia of the method ros23, to compare with',
      trbdf2: 'a port from Julia, quick where little is asked of it',
      tsit5: 'a port from Julia, quick, for reactions none of which is much faster than the others',
      vern7: 'the same as tsit5, for small tolerances',
      defaultodealgorithm: 'a port from Julia that chooses among the others as the run goes' }, ['ndf', 'auto', 'ros23', 'dp45', 'fbdf', 'radauiia5', 'rodas5p', 'tsit5']],
    RTOL: ['how large a share of an amount a step may be wrong by, where the panel says nothing; without this line, 1e-6', 'help-solver-settings'],
    ATOL: ['how large an amount a step may be wrong by, where the panel says nothing; without this line, 1e-20', 'help-solver-settings'],
    TIME_UNIT: ['the unit that every time and every rate in the text is in; it changes no number', 'help-time-unit'],
    CLOCK: ['what the clock counts where that is not time, such as an acid added', 'help-time-unit'],
    CONC_UNIT: ['the unit the concentrations are in, for the page to write; it changes no number', 'help-settings'],
    EQUILIBRATE: ['when the balances of <EQUILIBRIUM> hold', 'help-equilibrium-section', {
      0: 'the start is taken as it is written',
      1: 'the start is put in balance before the run',
      always: 'at the start, and all through the run' }],
    MINERALS: ['how a mineral comes and goes, with EQUILIBRATE = always', 'help-minerals', {
      events: 'the run stops where one forms or is used up, and goes on from there',
      complementarity: 'by one equation that holds with it and without it, so that the run never stops for it' }],
    ACTIVITY: ['whether the ions of a salt water get in each other’s way, and by which model', 'help-activity', {
      none: 'they do not, and each counts as its concentration',
      davies: 'by each ion’s charge alone, for fresh and brackish water',
      'debye-huckel': 'by each ion’s charge and its size, a= and b= on its line',
      sit: 'by the pairs of <SIT>, for salt water',
      pitzer: 'by the parameters of <PITZER>, for brines',
      llnl: 'by the tables of <LLNL>, for hot water' }],
    TEMPERATURE: ['how warm it is, in °C; it moves every balance that has a dH or an analytic', 'help-temperature'],
    GAS_VOLUME: ['a gas shut in with the water: how many litres of it there are to each kilogram of water', 'help-gas'],
    GAS_PRESSURE: ['a gas that may bubble out of the water: the pressure it does so at, in atm', 'help-gas'],
    PRESSURE: ['the water’s pressure, in atm', 'help-pressure'],
    EVAPORATION: ['how fast the water goes, as a share of what there was at the start in each {unit}; below 0, water is added', 'help-evaporation'],
    MATRIX_CELLS: ['how many layers the rock beside the water is cut into', ROCK],
    MATRIX_DEPTH: ['how deep into the rock beside the water the model goes, in metres', ROCK],
    MATRIX_FIRST: ['how thick the rock’s first layer is, in metres', ROCK],
    MATRIX_GRID: ['how the rock’s layers grow with the depth', ROCK, {
      matched: 'so that what the rock takes up is as exact diffusion has it',
      reference: 'as FARFCOMP lays them out' }],
    MATRIX_POROSITY: ['how much of the rock is water, 0.0018 for 0.18 %', ROCK],
    MATRIX_DENSITY: ['how heavy the rock is, in kg/m³', ROCK],
    WETTED_SURFACE: ['how much rock wall each cubic metre of the flowing water touches, in m²', ROCK],
    APERTURE: ['how wide the crack is that the water flows in, in metres', ROCK],
    TRANSPORT_RESISTANCE: ['how much rock the water meets on its way: the wall it touches times how long it takes, called F', ROCK],
    TRAVEL_TIME: ['how long the water takes through the column; it sets the flow', 'help-settings'],
    PECLET: ['how sharp what flows stays on its way: the lower, the more it is smeared', ROCK],
  };
  // A value written another way, and the ones whose names say what they are: a unit.
  const SAME = { cauchy: 'robin', outflow: 'free', cylindrical: 'cylinder', radial: 'cylinder', spherical: 'sphere', 'debye-hückel': 'debye-huckel', start: '1', yes: '1', true: '1', on: '1', no: '0', false: '0', off: '0' };

  const BIND = 'help-surface';
  const REAL_GAS = 'help-gas';
  /** Words that mean something on their own, by section, in lower case. */
  const WORDS = {
    SPECIES: {
      fixed: ['held at this amount all through, however much of it is used', 'help-species-section'],
      immobile: ['stays where it is, whatever flows or spreads', 'help-species-section'],
      mineral: ['a solid: it stays where it is, and what dissolves of it is in the water', 'help-minerals'],
      dissolve_only: ['may dissolve, but there is never more of it than at the start', 'help-minerals'],
      precipitate_only: ['may form, but what there was at the start never dissolves', 'help-minerals'],
      force_equality: ['kept in balance whatever that takes, less than none of it too', 'help-minerals'],
      exchanger: ['the places on a clay or a resin where ions sit, and trade places', 'help-exchange'],
      exchange: ['an ion sitting on the exchanger', 'help-exchange'],
      surface: ['on the surface of a solid: a bare place, or one with something bound to it', BIND],
      potential: ['the electric potential of a surface, which draws some ions to it and keeps others off', BIND],
      electron: ['the electron that oxidation and reduction hand on; pe= is where it starts', 'help-redox'],
      gas: ['in the gas beside the water, not in the water', REAL_GAS],
      drummond: ['its activity is by Drummond’s formula for CO2, with ACTIVITY = llnl', 'help-llnl'],
      activity_water: ['a form of water itself, such as heavy water', 'help-activity'],
    },
    INITIAL: {
      all: ['every cell', 'help-initial-section'],
      matrix: ['the rock beside the water', 'help-initial-section'],
      left: ['the reservoir at the left end', 'help-initial-section'],
      right: ['the reservoir at the right end', 'help-initial-section'],
      fixed: ['held at this in these cells, and only there', 'help-initial-section'],
    },
    INFLOW: { t: ['the times the water changes at', 'help-inflow-section'] },
    PARAMETERS: {
      all: ['every cell', 'help-parameters-section'],
      matrix: ['in the rock beside the water, and not in the flowing water', ROCK],
      fracture: ['in the flowing water, and not in the rock beside it', ROCK],
    },
    REACTIONS: {
      water: ['what is dissolved alone', ROCK],
      inventory: ['all of it, what sits on the rock too', ROCK],
    },
    PITZER: {
      b0: ['how two ions of opposite sign act on each other', 'help-pitzer'],
      b1: ['the same, for what fades as the water gets saltier', 'help-pitzer'],
      b2: ['the same, for ions of two charges and more', 'help-pitzer'],
      c0: ['the same, for what grows as the water gets saltier', 'help-pitzer'],
      theta: ['how two ions of the same sign act on each other', 'help-pitzer'],
      psi: ['how three ions act on each other', 'help-pitzer'],
      lamda: ['how one without a charge acts on another species', 'help-pitzer'],
      lambda: ['how one without a charge acts on another species', 'help-pitzer'],
      zeta: ['how one without a charge acts on two ions of opposite sign', 'help-pitzer'],
      mu: ['how two without a charge act on a third species', 'help-pitzer'],
      eta: ['how one without a charge acts on two other species', 'help-pitzer'],
      alphas: ['how soon B1 and B2 of a pair fade as the water gets saltier', 'help-pitzer'],
      aphi: ['how strongly charges pull on each other, in place of what is worked out', 'help-pitzer'],
      macinnes: ['whether the coefficients are counted from chloride as it is in potassium chloride', 'help-pitzer'],
      etheta: ['whether ions of the same sign and unlike charge act on each other by more than THETA', 'help-pitzer'],
      yes: ['it is so', 'help-pitzer'],
      no: ['it is not', 'help-pitzer'],
      true: ['it is so', 'help-pitzer'],
      false: ['it is not', 'help-pitzer'],
    },
    LLNL: {
      temperatures: ['the temperatures the lines below are for, in °C', 'help-llnl'],
      dh_a: ['Debye and Hückel’s A at each of the temperatures', 'help-llnl'],
      dh_b: ['Debye and Hückel’s B at each of the temperatures', 'help-llnl'],
      bdot: ['the term for saltier water at each of the temperatures', 'help-llnl'],
      co2: ['Drummond’s five numbers for the activity of CO2', 'help-llnl'],
    },
    VOLUMES: { millero: ['the room it takes, by Millero’s six numbers', 'help-pressure'] },
    CONDUCTANCE: {
      gfw: ['how much a mole of it weighs, in grams', 'help-conductance-section'],
      dw: ['how fast it spreads in pure water at 25 °C, in m²/s, then how that goes with warmth and salt', 'help-conductance-section'],
      viscosity: ['how it thickens the water, or thins it', 'help-conductance-section'],
      vm: ['the room it takes, as <VOLUMES> gives one', 'help-conductance-section'],
    },
    DATA: {
      time: ['when each row was measured, in {units}', 'help-data-section'],
      distance: ['how far along the column each row was measured, in metres', 'help-data-section'],
      radius: ['how far from the middle of a cylinder or a sphere each row was measured, in metres', 'help-data-section'],
      depth: ['how deep into the rock each row was measured, in metres', 'help-data-section'],
    },
    TABLE: {
      log: ['read between its rows by the logarithm of the values, for what dies away', 'help-table-section'],
      loglog: ['read between its rows by the logarithm of both columns, for what follows a power', 'help-table-section'],
    },
  };

  const BALANCE = {
    k: ['where the balance lies: the larger, the more there is of the right side', 'help-equilibrium-section'],
    logk: ['where the balance lies, as a power of ten: the higher, the more there is of the right side', 'help-equilibrium-section'],
    dh: ['how the balance moves with the temperature: the heat the reaction takes up, in kJ/mol', 'help-temperature'],
    analytic: ['how the balance moves with the temperature, by up to six numbers in place of logK and dH', 'help-temperature'],
  };
  /** Names that mean something where they take a value, `name = ...`, by section, in lower case. */
  const KEYS = {
    SPECIES: {
      d: ['how fast it spreads by itself in the water, in m²/{unit}: a number, or a parameter given by cell', 'help-species-section'],
      dm: ['how fast it spreads in the rock beside the water, in m²/{unit}; without it, it never enters the rock', ROCK],
      de: ['how fast it spreads in the rock beside the water, in m²/{unit}; without it, it never enters the rock', ROCK],
      kd: ['how strongly the rock holds it, in m³/kg', ROCK],
      kdf: ['how strongly the wall of the crack holds it, in m³/m²', ROCK],
      rm: ['how much of it the rock has, in its water and on it, for what is in that water', ROCK],
      left: ['how much of it the water at the left end holds', 'help-ends'],
      right: ['how much of it the water at the right end holds', 'help-ends'],
      r: ['how many times slower everything goes for it: 4 where a quarter of it is dissolved and the rest sits still', 'help-species-section'],
      mass: ['how many times slower everything goes for it: 4 where a quarter of it is dissolved and the rest sits still', 'help-species-section'],
      z: ['its charge, where its name does not say it', 'help-activity'],
      a: ['its size among other ions, in ångström', 'help-activity'],
      b: ['its own term for saltier water', 'help-activity'],
      pe: ['how oxidising the water is at the start: high with oxygen in it, low without', 'help-redox'],
      sites: ['how many places for ions there are; with per=, for each mole of that mineral', BIND],
      per: ['the mineral that its places, or its area, go with', BIND],
      area: ['how much surface each gram of the solid has, in m²; with per=, each mole of the mineral', BIND],
      grams: ['how many grams of the solid there are to each kilogram of water', BIND],
      c0: ['how much charge fits between the surface’s first plane and its second, in F/m²', BIND],
      c1: ['how much charge fits between the surface’s second plane and its third, in F/m²', BIND],
      dz0: ['how much charge it puts on the surface’s first plane', BIND],
      dz1: ['how much charge it puts on the surface’s second plane', BIND],
      dz2: ['how much charge it puts on the surface’s third plane', BIND],
      tc: ['the gas’s critical temperature, in kelvin', REAL_GAS],
      pc: ['the gas’s critical pressure, in atm', REAL_GAS],
      omega: ['the gas’s acentric factor, how far its molecules are from round', REAL_GAS],
      vm: ['how much room a mole of the solid takes up, in cm³: for the volume of the minerals, on the charts', 'help-minerals'],
    },
    REACTIONS: {
      k: ['how fast it goes: the rate is k times how much there is of each on the left', 'help-reactions-section'],
      kf: ['how fast it goes from left to right', 'help-reactions-section'],
      kb: ['how fast it goes back, from right to left', 'help-reactions-section'],
      r: ['its rate, written out: [A] is how much there is of A', 'help-reactions-section'],
      rb: ['the rate it goes back by, written out', 'help-reactions-section'],
      on: ['what the rate counts, water or inventory', ROCK],
    },
    EQUILIBRIUM: {
      ...BALANCE,
      kf: ['how fast it is pulled back into balance, where it is not held there exactly', 'help-equilibrium-section'],
    },
    PHASES: {
      k: ['how soluble it is: the smaller, the less', 'help-phases'],
      logk: ['how soluble it is, as a power of ten: the lower, the less', 'help-phases'],
      dh: ['how its solubility moves with the temperature: the heat it takes up as it dissolves, in kJ/mol', 'help-temperature'],
      analytic: ['how its solubility moves with the temperature, by up to six numbers in place of logK and dH', 'help-temperature'],
    },
    SIT: { eps1: ['how that goes with how salt the water is', 'help-sit'] },
    SOLID_SOLUTIONS: {
      a0: ['how unlike the two are: 0 where they mix as if they were one', 'help-solid-solutions'],
      a1: ['how lopsided that is between the two', 'help-solid-solutions'],
      g0: ['how unlike the two are, in kJ/mol: 0 where they mix as if they were one', 'help-solid-solutions'],
      g1: ['how lopsided that is between the two, in kJ/mol', 'help-solid-solutions'],
      tc: ['the temperature those are for, in °C', 'help-solid-solutions'],
    },
    OUTPUT: { unit: ['the unit it is in, for the charts to write', 'help-output-section'] },
    DATA: {
      cell: ['which cell it was measured in, counted from 0', 'help-data-section'],
      layer: ['which layer of the rock behind that cell', 'help-data-section'],
      at: ['when it was measured, in {units}; the end of the run where nothing is said', 'help-data-section'],
      ph: ['the pH it was measured at', 'help-data-section'],
    },
  };

  const CELL = {
    x: ['how far along the column the middle of the cell is, in metres', 'help-expressions'],
    w: ['how wide the cell is, in metres', 'help-expressions'],
    xl: ['where the cell begins, in metres from the left end', 'help-expressions'],
    xr: ['where the cell ends, in metres from the left end', 'help-expressions'],
    i: ['the number of the cell, from 0', 'help-expressions'],
  };
  const WATER = {
    tk: ['the temperature, in kelvin', 'help-reactions-section'],
    tc: ['the temperature, in °C', 'help-reactions-section'],
    i: ['how salt the water is: its ionic strength', 'help-reactions-section'],
    t: ['the clock: how long the run has gone, in {units}', 'help-expressions'],
  };
  /** Names an expression may read, by section, in lower case; each as it has to be written. */
  const READS = {
    REACTIONS: WATER,
    OUTPUT: { ...WATER, x: CELL.x },
    PARAMETERS: CELL,
    INITIAL: CELL,
  };

  /** Functions, in lower case but for SI and SR, which are the page's own and written so. */
  const FUNCTIONS = {
    SI: ['how far the water is from balance with it, as a power of ten: above 0 it may form, below 0 it dissolves', 'help-reactions-section'],
    SR: ['how far the water is from balance with it: 1 in balance, more and it may form, less and it dissolves', 'help-reactions-section'],
    exp: ['e to the power of what is in the brackets', 'help-expressions'],
    log: ['the natural logarithm', 'help-expressions'],
    ln: ['the natural logarithm', 'help-expressions'],
    log10: ['the logarithm to base ten', 'help-expressions'],
    sqrt: ['the square root', 'help-expressions'],
    abs: ['the size of it, without its sign', 'help-expressions'],
    sign: ['1 above zero, −1 below', 'help-expressions'],
    step: ['1 where it is above zero, 0 elsewhere', 'help-expressions'],
    ramp: ['itself where it is above zero, 0 elsewhere', 'help-expressions'],
    min: ['the smaller of the two', 'help-expressions'],
    max: ['the larger of the two', 'help-expressions'],
    pow: ['the first to the power of the second', 'help-expressions'],
    interp: ['a table read at a place or a time, between its rows', 'help-table-section'],
  };

  /** Cells given by where they are, in metres: a part of the column, 0-0.35m, and one place, 0.2m, in <PARAMETERS> and <INITIAL>. */
  const PLACES = {
    PARAMETERS: { part: ['the cells whose middle lies between these two places, in metres along the column', 'help-parameters-section'],
      place: ['the cell at this place, in metres along the column', 'help-parameters-section'] },
    INITIAL: { part: ['the cells whose middle lies between these two places, in metres along the column', 'help-initial-section'],
      place: ['the cell at this place, in metres along the column', 'help-initial-section'] },
  };
  const METRES = /^(\s*[^\s,;]+[\s,;]+)((?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(m?-(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)?m)(?=[\s,;]|$)/;

  const IN_EXPRESSIONS = new Set(['REACTIONS', 'PARAMETERS', 'INITIAL', 'OUTPUT', 'DATA']);

  /** The line a place in a text is on, as the compiler reads it: { from, code, section, header }, its section that of the heading above it. */
  function lineAt(text, pos) {
    const from = pos ? text.lastIndexOf('\n', pos - 1) + 1 : 0;
    let n = 0;
    for (let i = text.indexOf('\n'); i >= 0 && i < from; i = text.indexOf('\n', i + 1)) n += 1;
    const { code, section, header } = theModel().textLines(text)[n];
    return { from, code, section, header: !!header };
  }

  /** The value of a setting's line: what it is written as, its sentence, and the other values offered in its place, `offered` where they are not all of them. */
  function valueOf(word, of, offered = Object.keys(of)) {
    const own = String(word).toLowerCase();
    const key = of[own] !== undefined ? own : SAME[own];
    if (key === undefined || of[key] === undefined) return null;
    return { word, says: of[key], others: offered.filter((k) => k !== key) };
  }

  /**
   * What stands at a place of the text: the caret on a word or against it,
   * or a selection that is the word. { kind, name, says, help }, kind being
   * section, setting, key, word, read or function; of a setting and a key,
   * where in the text its value begins, valueAt, the caret on a number that
   * is a key's being on the key; and of a setting that takes a word, value:
   * { word, says, start, end, others } -- the value its line has, whichever
   * of the two the caret is on, where in the text it is, and the others it
   * might have. Null where the word means nothing on its own: a name, a
   * number, a comment.
   */
  function wordAt(text, start, end) {
    const s = String(text);
    if (!(start >= 0) || !(end >= start)) return null;
    const { from, code, section, header } = lineAt(s, start);
    const a = start - from;
    const b = end - from;
    if (b > code.length) return null;
    const say = (kind, name, entry) => (entry ? { kind, name, says: entry[0], help: entry[1], value: null } : null);
    // The word there: letters and digits, and in a setting's value the hyphens of nernst-planck.
    const at = (re) => {
      for (const m of code.matchAll(re)) {
        const p = m.index;
        const q = p + m[0].length;
        if (a === b ? p <= a && a <= q : p === a && q === b) return { word: m[0], start: p, end: q };
      }
      return null;
    };
    if (section === 'SETTINGS' && !header) {
      const m = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*?)\s*$/.exec(code);
      const entry = m && SETTINGS[m[2].toUpperCase()];
      if (!entry) return null;
      const p = from + m[1].length + m[2].length + m[3].length;
      const out = { ...say('setting', m[2].toUpperCase(), entry), valueAt: p };
      const value = entry[2] && valueOf(m[4], entry[2], entry[3]);
      if (value) out.value = { ...value, start: p, end: p + m[4].length };
      return out;
    }
    const w = at(/[A-Za-z_][A-Za-z0-9_]*/g);
    if (header) {
      // <TABLE name log>: the word after the name; the name itself is a name.
      const more = section === 'TABLE' && w && w.word.toUpperCase() !== 'TABLE';
      return more ? say('word', w.word, WORDS.TABLE[w.word.toLowerCase()]) : say('section', `<${section}>`, SECTIONS[section]);
    }
    // The cells a line is of, given in metres, wherever in them the caret is.
    if (PLACES[section]) {
      const m = METRES.exec(code);
      if (m && a >= m[1].length && b <= m[1].length + m[2].length) return say('word', m[2], PLACES[section][m[3] ? 'part' : 'place']);
    }
    // A key and the number it is given, wherever in the two the caret is.
    if (KEYS[section]) {
      for (const m of code.matchAll(/(^|[\s,;])([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g)) {
        const p = m.index + m[1].length;
        const entry = KEYS[section][m[2].toLowerCase()];
        if (entry && a >= p && b <= p + m[0].length - m[1].length) return { ...say('key', m[2], entry), valueAt: from + p + m[2].length + m[3].length };
      }
    }
    if (!w) return null;
    const lower = w.word.toLowerCase();
    const before = code.slice(0, w.start);
    const after = code.slice(w.end);
    // What stands in [ ] and { } is a name.
    if ((before.match(/[[{]/g) || []).length > (before.match(/[\]}]/g) || []).length) return null;
    const own = (table) => (table && Object.prototype.hasOwnProperty.call(table, lower) ? table[lower] : null);
    // A word of the language stands free of what is before it, where the g of CO2(g) and the e of e- do not.
    const free = /(?:^|[\s,;])$/.test(before);
    if (/^\s*=(?![=>])/.test(after)) {
      const key = free ? say('key', w.word, own(KEYS[section])) : null;
      return key && { ...key, valueAt: from + w.end + /^\s*=\s*/.exec(after)[0].length };
    }
    if (/^\s*\(/.test(after)) {
      if (/[A-Za-z0-9_.]$/.test(before) || !IN_EXPRESSIONS.has(section)) return null;
      const fn = Object.prototype.hasOwnProperty.call(FUNCTIONS, w.word) ? FUNCTIONS[w.word] : own(FUNCTIONS);
      return say('function', `${w.word}( )`, fn);
    }
    const word = free && /^(?:[\s,;]|$)/.test(after) ? own(WORDS[section]) : null;
    // The first word of a species' line is its name, whatever it is.
    if (word) return section === 'SPECIES' && !before.trim() ? null : say('word', w.word, word);
    // Read in an expression: past the name the line begins with, and in a reaction past its equation, after `r =`.
    const read = own(READS[section]);
    if (!read || !before.trim() || /[A-Za-z0-9_.)\]}]$/.test(before) || /^[+-]?[A-Za-z0-9_]*[+-](?:\s|$|,)/.test(after)) return null;
    if (section === 'REACTIONS' && !before.replace(/<=>|=>|<=/g, '').includes('=')) return null;
    // As it has to be written: TK, TC and I in capitals; in a parameter i is the cell's number.
    const written = { tk: 'TK', tc: 'TC', i: READS[section] === CELL ? 'i' : 'I' }[lower] || lower;
    return w.word === written ? say('read', w.word, read) : null;
  }

  return { SECTIONS, SETTINGS, SAME, WORDS, KEYS, READS, FUNCTIONS, PLACES, wordAt };
}));
